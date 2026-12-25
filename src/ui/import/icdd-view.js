// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a linked container (ICDD, io/importers/icdd) holds, before anything of it is taken in (P-1168): its name, what it lacks, and its
 * documents with a button that opens each by the reader of its own format. An external document is an address in text, never followed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/import/icdd-view', ['ui/base', 'io/importers/icdd'], (base, icdd) => {
    const { h, t, i18n } = base; const MOST = 200;
    /** @param {any} box a container as io/importers/icdd reads it @returns {HTMLElement} */
    function facts(box) {
      const kv = /** @type {any} */ (h('dm-kv')); const n = (/** @type {number} */ v) => i18n.formatNumber(v);
      kv.items = [box.description ? { label: t('icddfile.about'), value: box.description } : null, { label: t('icddfile.documents'), value: n(box.documents.length) }, { label: t('icddfile.links'), value: n(box.links.length) }].filter(Boolean);
      return h('div', { class: 'dm-stack-sm', 'data-import-icdd': '' }, h('div', { class: 'dm-card' }, kv), box.notes.map((/** @type {any} */ x) => h('p', { class: x.key === 'extra' ? 'dm-help dm-small' : 'dm-warn dm-small', 'data-icdd-note': x.key, text: t('icddfile.note.' + x.key, x.params) })));
    }
    /**
     * The documents, each with Öppna, and one button for all of them. @param {any} ui @param {File} file the container @param {any} box
     * @param {{open: (file: File) => any, several: (files: File[]) => any, failed: (err: any) => void}} on
     */
    function documents(ui, file, box, on) {
      const there = box.documents.flatMap((/** @type {any} */ d) => (d.entry ? [d.entry] : d.inside).map((/** @type {any} */ entry) => ({ d, entry }))); let busy = false;
      /** The files as they lie; refused when they are more than may be unpacked at once. @param {Array<{d: any, entry: any}>} some */
      const unpack = async (some) => { const out = []; let total = 0; const most = D.require('io/archive').limits.total; for (const x of some) { if ((total += x.entry.size) > most) throw new Error(t('icddfile.err.total', { max: most / 1048576 })); out.push(await icdd.documentFile(file, x.d, x.entry)); } return out; };
      const once = async (/** @type {() => Promise<any>} */ run) => { if (busy) return; busy = true; try { await run(); } catch (err) { on.failed(err); } finally { busy = false; } };
      const row = (/** @type {any} */ d) => h('div', { class: 'dm-card dm-sort-row', 'data-icdd-document': d.file || d.name }, ui.icon(d.kind === 'external' ? 'link' : d.kind === 'folder' ? 'folder' : 'file-text', 18),
        h('div', { class: 'dm-list-main' }, h('strong', { class: 'dm-truncate', text: d.name }),
          h('span', { class: 'dm-list-sub', text: [d.file !== d.name ? d.file : '', d.kind === 'external' ? d.address : d.entry ? i18n.formatBytes(d.entry.size) : d.inside.length ? t('icddfile.inside', { n: d.inside.length }) : '', d.checked ? t('icddfile.sum.' + d.checked) : ''].filter(Boolean).join(' · ') }),
          d.kind !== 'external' && !d.entry && !d.inside.length ? h('span', { class: 'dm-warn dm-small', text: t('icddfile.gone.long') }) : null),
        d.entry || d.inside.length ? ui.button({ label: t('icddfile.open'), icon: 'folder-open', size: 'sm', title: t(d.entry ? 'icddfile.open.tip' : 'icddfile.open.folder.tip'), 'data-icdd-open': '', onClick: () => once(async () => { const got = await unpack(d.entry ? [{ d, entry: d.entry }] : d.inside.map((/** @type {any} */ entry) => ({ d, entry }))); return got.length === 1 ? on.open(got[0]) : on.several(got); }) }) : null);
      return h('div', { class: 'dm-stack-sm', 'data-icdd-documents': String(box.documents.length) }, h('h3', { text: t('icddfile.documents') }), box.documents.slice(0, MOST).map(row),
        box.documents.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('icddfile.more', { n: i18n.formatNumber(box.documents.length - MOST) }) }) : null,
        there.length > 1 ? h('div', { class: 'dm-row' }, ui.button({ label: t('icddfile.several'), icon: 'layers', title: t('icddfile.several.tip'), 'data-icdd-several': '', onClick: () => once(async () => on.several(await unpack(there))) })) : null);
    }
    return { facts, documents };
  });
})();
