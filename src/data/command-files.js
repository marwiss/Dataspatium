// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Files in and out for the commands (import_file and fetch_file, F822 a). In: a file's content, a text or a web address, read as
 * Inhämta reads it. What it holds is data only: a chart, a notebook, a flow or a shared package is added by the person in the app, never by a
 * command. Out: the content of a file that a command has made, after the review before sharing. A file made of a dataset alone (an
 * export) is written anew from the copy when the person takes personal data out there; of any other the person sees what its
 * datasets hold and says whether it goes. A dataset changed since then makes the file one nobody has reviewed, so it is made again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/command-files', ['data/datasets'], (datasets) => {
    const t = (k, p) => D.t(k, p);
    /** The most that is handed out or taken in as a command's text: base64 is a third longer, and the bridge holds it in memory. */
    const MAX_BYTES = 64 * 1024 * 1024;

    /** @param {string} text base64 @returns {Uint8Array} */
    function fromBase64(text) {
      let raw; try { raw = atob(String(text).replace(/\s+/g, '')); } catch (_e) { throw new Error(t('commands.err.base64')); }
      const out = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
      return out;
    }
    /** @param {Blob} blob @returns {Promise<string>} */
    const toBase64 = (blob) => new Promise((resolve, reject) => {
      const r = new FileReader(); r.onerror = () => reject(r.error); r.onload = () => resolve(String(r.result).replace(/^[^,]*,/, '')); r.readAsDataURL(blob);
    });
    const megabytes = () => String(MAX_BYTES / 1024 / 1024);

    /**
     * A file, a text or an address as new datasets. @param {{name?: string, address?: string, text?: string, content_base64?: string}} a exactly one of the last three
     * @param {{signal?: AbortSignal}} [ctx] @returns {Promise<{datasets: any[], notes?: string[], skipped?: string[]}>}
     */
    async function bring(a, ctx = {}) {
      const given = ['address', 'text', 'content_base64'].filter((k) => a[k] !== undefined);
      if (given.length !== 1) throw new Error(t('commands.err.import.one'));
      if (String(a.text || a.content_base64 || '').length > MAX_BYTES * 4 / 3 + 4) throw new Error(t('commands.err.file.size', { max: megabytes() }));
      const importer = D.require('io/import'); const urlImport = D.require('io/url-import');
      await importer.ready();
      const bare = String(a.name || '').split(/[\\/]/).pop() || '';
      let file; const address = a.address ? String(a.address).trim() : '';
      if (address) {
        if (!/^https?:\/\//i.test(address)) throw new Error(t('url.err.scheme'));
        // An address in a command is one a program or an AI may have written, so its host is asked about by itself (F102 a).
        const got = await urlImport.fetchFile(address, { perHost: true });
        file = bare ? new File([got], bare, { type: got.type }) : got;
      } else file = new File([a.text !== undefined ? String(a.text) : fromBase64(String(a.content_base64))], bare || t('import.paste.file'));
      if (ctx.signal && ctx.signal.aborted) throw new Error(t('commands.err.cancelled'));
      if (!file.size) throw new Error(t('commands.err.import.empty'));
      if (await importer.zipKind(file) === 'bundle' || await urlImport.configText(file)) throw new Error(t('commands.err.import.own'));
      // A text that is none of the known formats is a document, as in Klistra in.
      if (a.text !== undefined && !/\.[a-z0-9]+$/i.test(file.name)) { file = await importer.recognise(file); if (!importer.recognisedAs(file)) file = new File([file], file.name + '.txt', { type: 'text/plain' }); }
      const sorted = await importer.sortFiles([file]);
      const groups = sorted.groups.filter((/** @type {any} */ g) => g.importer !== 'own');
      if (!groups.length) throw new Error(t(sorted.groups.length ? 'commands.err.import.own' : 'commands.err.import.unknown', { name: file.name }));
      // One file can become several datasets (the layers of a GeoPackage), so what is made is heard of.
      /** @type {string[]} */ const ids = []; const failed = []; const notes = [];
      const stop = datasets.subscribe((/** @type {string} */ type, /** @type {any} */ meta) => { if (type === 'created' && meta && meta.id) ids.push(meta.id); });
      try {
        for (const r of await importer.runSorted(groups)) {
          if (r.error) failed.push(`${r.group.files[0].name}: ${r.error}`);
          if (r.meta && r.meta.id && !ids.includes(r.meta.id)) ids.push(r.meta.id);
          if (r.meta && r.meta.importNotes) notes.push(...r.meta.importNotes.map((/** @type {any} */ n) => n.text));
        }
      } finally { stop(); }
      const made = (await Promise.all(ids.map((id) => datasets.get(id)))).filter(Boolean);
      if (!made.length) throw new Error(failed[0] || t('commands.err.import.unknown', { name: file.name }));
      if (address) {
        // It remembers where it came from, as in Inhämta: Uppdatera and a proposal on GitHub go to the same file.
        const from = await urlImport.sourceOf(address, new Uint8Array(await file.arrayBuffer()));
        for (const m of made) await datasets.updateMeta(m.id, { source: Object.assign({}, m.source || {}, from) });
      }
      const skipped = sorted.skipped.map((/** @type {any} */ f) => f.name);
      return Object.assign({ datasets: made.map((m) => ({ id: m.id, name: m.name, kind: m.kind || 'table', rows: m.rowCount || 0 })) }, notes.length || failed.length ? { notes: notes.concat(failed) } : {}, skipped.length ? { skipped } : {});
    }

    /**
     * What a file is made of, for the review when it is handed out. @param {string[]} ids the datasets known to be in it
     * @param {{format?: string, all?: boolean, chosen?: any}} [how] format: the export's, when the file is one dataset's; chosen: the part and the paper it was asked for with (io/export-choice); all: nothing but those datasets is in it
     * @returns {Promise<{of: Array<{id: string, at: string}>, format: string, all: boolean}>}
     */
    async function origin(ids, how = {}) {
      // What waits to be saved is written first: until then a changed dataset has its old `updatedAt`.
      await datasets.flushSaves().catch((/** @type {any} */ err) => D.log('commands', err));
      const metas = await Promise.all(Array.from(new Set(ids.filter(Boolean))).map((id) => datasets.get(id)));
      return { of: metas.filter(Boolean).map((m) => ({ id: m.id, at: String(m.updatedAt || '') })), format: how.format || '', all: !!(how.all || how.format), ...(how.chosen ? { chosen: how.chosen } : {}) };
    }

    /**
     * A kept file's content after the review before sharing; an error marked `refused` when the person stops it there.
     * @param {string} name @param {{blob: Blob, made?: {of: Array<{id: string, at: string}>, format: string, all: boolean}|{reviewed: true}|null}} kept @param {{signal?: AbortSignal}} [ctx]
     * @returns {Promise<{name: string, type: string, size: number, encoding: string, content: string, changed_in_review?: boolean}>}
     */
    async function handOut(name, kept, ctx = {}) {
      const fits = (/** @type {Blob} */ blob) => { if (blob.size > MAX_BYTES) throw new Error(t('commands.err.file.size', { max: megabytes() })); };
      fits(kept.blob);
      // What the person has reviewed as it was made, a package, is not asked about twice; the command itself is approved each time.
      const made = kept.made && !kept.made.reviewed ? kept.made : null; const done = !!(kept.made && kept.made.reviewed);
      if (made) await datasets.flushSaves();
      for (const o of (made && made.of) || []) { const now = await datasets.get(o.id); if (!now || String(now.updatedAt || '') !== o.at) throw new Error(t('commands.err.file.old', { name })); }
      const out = done ? { name, blob: kept.blob, changed: false } : await reviewed(name, kept.blob, made);
      if (ctx.signal && ctx.signal.aborted) throw new Error(t('commands.err.cancelled'));
      fits(out.blob);
      const type = out.blob.type || 'application/octet-stream'; const text = await asText(out.blob);
      return Object.assign({ name: out.name, type, size: out.blob.size, encoding: text === null ? 'base64' : 'utf-8', content: text === null ? await toBase64(out.blob) : text }, out.changed ? { changed_in_review: true } : {});
    }
    /** The file as text when it is text byte for byte (UTF-8, a byte order mark kept), else null. @param {Blob} blob */
    async function asText(blob) {
      try { const s = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await blob.arrayBuffer()); return s.includes('\u0000') ? null : s; } catch (_e) { return null; }
    }
    /** @param {string} name @param {Blob} blob @param {any} made @returns {Promise<{name: string, blob: Blob, changed: boolean}>} */
    async function reviewed(name, blob, made) {
      const [review, scan, dialog, list] = await D.ensure(['share', 'export'], async () => [D.require('ui/share/review'), D.require('data/share-scan'), D.require('ui/overlays').dialog, await datasets.list()]);
      const ctx = { store: { get: () => ({ datasets: list, trash: [] }) }, ui: { dialog } };
      const no = () => Object.assign(new Error(t('commands.err.review')), { refused: true });
      const ids = made ? made.of.map((/** @type {any} */ o) => o.id) : [];
      if (!made || !made.format || ids.length !== 1) {
        if (!(await review.warn(ctx, ids, { files: made && made.all ? [] : [name] }))) throw no();
        return { name, blob, changed: false };
      }
      const answer = await review.review(ctx, ids, {});
      if (!answer) throw no();
      const tr = answer.transform[ids[0]] || {};
      if (!scan.changes(tr)) return { name, blob, changed: false };
      const ds = await datasets.get(ids[0]);
      // The selection's file is a model file of its own, cleaned as one; the selection itself may be another by now.
      const out = made.format === 'model-selection' ? await scan.exportCopy(ds, 'model-original', tr, { model: { bytes: new Uint8Array(await blob.arrayBuffer()), name } }) : await scan.exportCopy(ds, made.format, tr, made.chosen || {});
      return { name: out.filename, blob: out.blob, changed: true };
    }
    return { bring, handOut, origin, fromBase64, MAX_BYTES };
  });
})();
