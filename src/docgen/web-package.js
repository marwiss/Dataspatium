// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The form of a package of finished web pages (P-1260): a folder of plain files with a list of them, paket.json, so that any web server
 * can show it as it is and a server that receives it (Dataregium) can look it over without knowing what it is about. The list says what
 * the package is of (`kind`: oversiktsplan, later detaljplan and byggnad), whose, which version, the lasting addresses it answers, the
 * hosts its pages fetch pictures from, the content policy that goes with it and every file with its type, size and SHA-256. A version is
 * never changed once it is out: a new one is a new folder. The form is written down in .claude/plans/underlag/planwebb.md.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/web-package', ['platform/storage/zip', 'platform/page-policy', 'platform/turns'], (zip, pagePolicy, turns) => {
    const FORMAT = 'dataspatium-web/1'; const LIST = 'paket.json';
    /** The sorts of files a package may hold, by their endings; a page of any other sort is refused. */
    const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json', geojson: 'application/geo+json', txt: 'text/plain; charset=utf-8', png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
      pdf: 'application/pdf', gpkg: 'application/geopackage+sqlite3', ifc: 'application/x-step', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      odt: 'application/vnd.oasis.opendocument.text' };
    const MAX_FILES = 5000; const MAX_BYTES = 1024 * 1024 * 1024;
    /** A path within the package: small letters, figures, hyphens, at most three folders, nothing that points out of it. */
    const PATH = /^(?:[a-z0-9][a-z0-9-]{0,63}\/){0,3}[a-z0-9][a-z0-9._-]{0,99}$/;
    const typeOf = (path) => { const m = /\.([a-z0-9]+)$/.exec(path); return (m && TYPES[m[1]]) || ''; };
    const sha256 = (bytes) => D.require('platform/digest').sha256Hex(bytes);

    /** A name that works as a file or a folder in an address. @param {string} name @param {string} [fallback] */
    const slug = (name, fallback = 'plan') => String(name || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || fallback;
    /**
     * The policy of the package's pages: scripts and styles from its own files only, pictures from them and the named hosts, no forms and
     * nothing fetched by script. `file:` lets the same pages open from a folder; a server's own header leaves it out.
     * @param {string[]} hosts @param {boolean} [folder] @returns {string}
     */
    function policy(hosts, folder) {
      const own = folder ? "'self' file:" : "'self'"; const out = hosts.length ? ' ' + hosts.join(' ') : '';
      return `default-src 'none'; script-src ${own}; style-src ${own}; img-src ${own} data: blob:${out}; base-uri 'none'; form-action 'none'`;
    }
    /** The hosts of addresses or address templates, as a policy names them. @param {string[]} addresses @returns {string[]} */
    const hostsOf = (addresses) => /** @type {string[]} */ (Array.from(new Set(addresses.map((a) => pagePolicy.hostOf(a)).filter(Boolean))));
    /**
     * The list of a package's files. @param {Record<string, Uint8Array>} entries @param {{kind: string, id: string, title: string, language: string, publisher: string,
     *   version: {slug: string, label: string, stage: string, from?: string, till?: string, made: string}, index: boolean, hosts: string[], links: Record<string, any>}} about
     */
    async function listOf(entries, about) {
      const files = [];
      for (const path of Object.keys(entries).sort()) files.push({ path, type: typeOf(path), size: entries[path].byteLength, sha256: await sha256(entries[path]) });
      return Object.assign({ format: FORMAT, start: 'index.html' }, about, { policy: policy(about.hosts), files });
    }
    /**
     * What is wrong with a package, each as {code, path}; [] for one that may be shown. The same questions a server is to ask.
     * @param {Record<string, Uint8Array>} entries with paket.json @returns {Promise<Array<{code: string, path: string}>>}
     */
    async function check(entries) {
      const wrong = []; const bad = (code, path = '') => wrong.push({ code, path }); let list;
      try { list = JSON.parse(new TextDecoder().decode(entries[LIST])); } catch (_e) { return [{ code: 'list', path: LIST }]; }
      if (!list || list.format !== FORMAT || !Array.isArray(list.files)) return [{ code: 'format', path: LIST }];
      const said = new Map(list.files.map((f) => [String(f && f.path), f])); let bytes = 0;
      if (!said.has(String(list.start))) bad('start', String(list.start));
      if (list.files.length > MAX_FILES) bad('many');
      for (const path of Object.keys(entries)) if (path !== LIST && !said.has(path)) bad('extra', path);
      for (const [path, f] of said) {
        if (!PATH.test(path) || path === LIST || /\.\./.test(path)) { bad('path', path); continue; }
        if (!typeOf(path) || typeOf(path) !== f.type) bad('type', path);
        const own = Object.prototype.hasOwnProperty.call(entries, path) ? entries[path] : null;
        if (!own) { bad('missing', path); continue; }
        bytes += own.byteLength;
        if (own.byteLength !== f.size || await sha256(own) !== f.sha256) bad('changed', path);
      }
      if (bytes > MAX_BYTES) bad('large');
      for (const h of Array.isArray(list.hosts) ? list.hosts : ['']) if (pagePolicy.hostOf(h) !== h) bad('host', String(h));
      return wrong;
    }
    /** The package as a ZIP with its files at the top. @param {Record<string, Uint8Array>} entries @param {any} about @returns {Promise<{blob: Blob, list: any}>} */
    async function pack(entries, about) {
      const list = await listOf(entries, about); await turns.next(); const all = Object.assign({}, entries, { [LIST]: new TextEncoder().encode(JSON.stringify(list, null, 1) + '\n') });
      await turns.next(); const wrong = await check(all); await turns.next();
      if (wrong.length) throw new Error('web package: ' + wrong.map((w) => `${w.code} ${w.path}`).join(', '));
      return { blob: await zip.createZip(all, { level: 6 }), list };
    }
    return { FORMAT, LIST, TYPES, slug, policy, hostsOf, listOf, check, pack };
  });
})();
