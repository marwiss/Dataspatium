// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An IFC5 model's version as an archive (P-841): a ZIP that can be read without this app and without a database.
 *
 * - `layers/` and `changes/`: the files that the versions are made of, byte for byte as they came or were sent;
 * - `version-<n>.ifcx`: what the layers say together in the version, as one file, and `version-<n>.ifc` when it could be written;
 * - `contents.json`: the versions with their checksums, chain and time, and each file's checksum and size;
 * - `signature.jws` and `keys.json`: the server's signature over the chain, when the version is shared and signed;
 * - `README.txt`: how it is read and tried.
 *
 * What a person wrote about a version is left out, and so are the names of the files that were read, since either may name somebody and
 * an archive cannot be changed afterwards. The chain (each version's checksum over the one before and the change's own) ties the
 * versions together; the two files that are worked out are only tied to the list of contents.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifcx-archive', ['data/ifcx-store', 'platform/storage/zip'], (store, zip) => {
    const FORM = 'dataspatium-ifcx-archive/1'; const KIND = 'ifcx_version';
    const [CONTENTS, SIGNATURE, KEYS] = ['contents.json', 'signature.jws', 'keys.json'];
    /** What an archive may unpack to, in bytes and in files. */
    const MOST = 1024 * 1024 * 1024; const FILES = 20000;
    const NONE = '0'.repeat(64);
    const sumOf = (bytes) => D.require('platform/digest').sha256Hex(bytes);
    const link = (before, change) => sumOf(new TextEncoder().encode(`${before}\n${change}\n`));
    const safe = (name) => String(name).replace(/\.ifcx$/i, '').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60) || 'layer';

    /**
     * @param {string} id @param {number} n the version
     * @param {{ifc?: Uint8Array|null, signature?: {jws: string, keys: any}|null}} [more] the version as IFC 4.3, and the server's signature with the keys it is tried with
     * @returns {Promise<Blob>}
     */
    async function write(id, n, more = {}) {
      const model = await store.asFile(id, n);
      const versions = (await store.receipts(id)).filter((v) => v.version <= n); const from = await store.firstOf(id); const layers = await store.layers(id);
      /** @type {Record<string, any>} */ const files = {}; const list = []; const width = String(n).length;
      const put = async (path, content) => { const bytes = content instanceof Uint8Array ? content : new Uint8Array(await content.arrayBuffer()); files[path] = bytes; list.push({ path, sha256: await sumOf(bytes), size: bytes.byteLength }); return path; };
      const changes = [];
      for (const v of versions) {
        // One of a layer that is not seen has its place in the chain, and nothing else.
        if (v.hidden) { changes.push({ version: v.version, hidden: true, change: v.change, chain: v.chain }); continue; }
        const got = await store.changeFile(id, v.change);
        if (!got) throw new Error(D.t('ifcxgraph.archive.err.gone', { n: v.version }));
        const path = await put(v.base === null ? `layers/${String(v.version).padStart(width, '0')}-${safe(v.layer)}.ifcx` : `changes/${String(v.version).padStart(width, '0')}.json`, new Uint8Array(got.bytes));
        changes.push({ version: v.version, layer: v.layer, base: v.base, change: v.change, chain: v.chain, author: v.base === null ? null : v.author, received_at: v.received_at, file: path });
      }
      const merged = await put(`version-${n}.ifcx`, model);
      const ifc = more.ifc ? await put(`version-${n}.ifc`, more.ifc) : null;
      const last = versions[versions.length - 1];
      files[CONTENTS] = JSON.stringify({ form: FORM, version: n, chain: last.chain, first: from, written_at: new Date().toISOString(), layers: layers.filter((l) => versions.some((v) => v.layer === l.id)).map((l) => ({ id: l.id, on: !l.off })), versions: changes, model: { ifcx: merged, ifc }, files: list }, null, 1);
      files['README.txt'] = D.t('ifcxgraph.archive.readme', { n });
      if (more.signature) { files[SIGNATURE] = more.signature.jws; files[KEYS] = JSON.stringify(more.signature.keys, null, 1); }
      return zip.createZip(files);
    }

    /**
     * Try an archive: that each file is there and is what the list says, that nothing else lies beside them, that the versions follow on
     * each other up to the one it is of, and the signature. The signature counts as valid only by `keys` from the server itself; by the
     * keys in the archive it is told apart (`own`), since whoever makes an archive can put keys in it.
     * @param {Blob|Uint8Array} file @param {{keys?: any, server?: string}} [more]
     * @returns {Promise<{ok: boolean, version: number, chain: string, versions: number, first: number, faults: Array<{reason: 'missing'|'changed'|'extra'|'chain'|'order', path?: string, version?: number}>, signature: {state: 'none'|'valid'|'own'|'invalid'|'unknown-key'|'unsupported', reason?: string, server?: string, signedAt?: string}}>}
     */
    async function check(file, more = {}) {
      const no = (key) => new Error(D.t('ifcxgraph.archive.err.' + key));
      let size = 0; let count = 0; let over = false; let entries;
      try { entries = await zip.readZip(file, { filter: (e) => { size += e.originalSize; count++; over = over || size > MOST || count > FILES; return !over; } }); } catch (_err) { throw no('form'); }
      if (over) throw no('size');
      const has = (path) => Object.prototype.hasOwnProperty.call(entries, path);
      let doc = null;
      try { doc = has(CONTENTS) ? JSON.parse(zip.text(entries[CONTENTS])) : null; } catch (_err) { /* told below */ }
      const hex = (x) => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
      if (!doc || doc.form !== FORM || !Array.isArray(doc.files) || !Array.isArray(doc.versions) || !doc.versions.length || !Number.isInteger(doc.version) || !Number.isInteger(doc.first) || !hex(doc.chain)
        || !doc.files.every((f) => f && typeof f.path === 'string' && hex(f.sha256)) || !doc.versions.every((v) => v && Number.isInteger(v.version) && hex(v.chain) && (v.hidden === true ? hex(v.change) || (v.change === '' && v.version <= doc.first) : hex(v.change) && typeof v.file === 'string'))) throw no('form');
      const faults = []; const sums = new Map();
      for (const f of doc.files) {
        if (!has(f.path)) { faults.push({ reason: 'missing', path: f.path }); continue; }
        const sum = await sumOf(entries[f.path]); sums.set(f.path, sum);
        if (sum !== f.sha256) faults.push({ reason: 'changed', path: f.path });
      }
      const known = new Set([CONTENTS, SIGNATURE, KEYS, 'README.txt'].concat(doc.files.map((f) => f.path)));
      for (const path of Object.keys(entries)) if (!known.has(path) && !path.endsWith('/')) faults.push({ reason: 'extra', path });
      // The versions before `first` are joined: from there the chain goes on, and what lies before it can only be taken at its word.
      let before = doc.first === 1 ? { version: 0, chain: NONE } : null;
      for (const v of doc.versions) {
        const bytes = sums.get(v.file);
        if (v.hidden !== true && (bytes === undefined ? !doc.files.some((f) => f.path === v.file) : bytes !== v.change && !faults.some((f) => f.path === v.file))) faults.push({ reason: 'changed', path: v.file });
        if (before && v.version !== before.version + 1) faults.push({ reason: 'order', version: v.version });
        else if (before && await link(before.chain, v.change) !== v.chain) faults.push({ reason: 'chain', version: v.version });
        if (before || v.version >= doc.first) before = v;
      }
      const last = doc.versions[doc.versions.length - 1];
      if (last.version !== doc.version || last.chain !== doc.chain) faults.push({ reason: 'order', version: doc.version });
      /** @type {any} */ let signature = { state: 'none' };
      if (has(SIGNATURE)) {
        const jws = await D.ensure(['cde'], () => D.require('api/jws'));
        let own = null; try { own = has(KEYS) ? JSON.parse(zip.text(entries[KEYS])) : null; } catch (_err) { /* no keys */ }
        const said = await jws.verify(entries[SIGNATURE], more.keys || own, { kind: KIND, server: more.server, fields: { version: doc.version, chain: doc.chain } });
        const p = said.payload || {};
        signature = { state: said.state === 'valid' && !more.keys ? 'own' : said.state, reason: said.reason, server: typeof p.server === 'string' ? p.server : '', signedAt: typeof p.signed_at === 'string' ? p.signed_at : '' };
      }
      return { ok: !faults.length && signature.state !== 'invalid', version: doc.version, chain: doc.chain, versions: doc.versions.length, first: doc.first, faults, signature };
    }
    return { FORM, KIND, write, check };
  });
})();
