// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The events of the building's diary in time (P-2001), the latest first under their years, shown by type or for what is chosen alone. A document
 * that lies in the app is opened or saved from its row; one on a server is a link that the person follows; one that is only named says so.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/log-timeline', ['ui/base', 'ui/basic', 'ui/overlays', 'data/log-events', 'data/log-files', 'platform/files'], (base, basic, overlays, logEvents, logFiles, files) => {
    const { h, t, i18n, replace } = base;
    /** The most events drawn at once. */ const MOST = 500; const COLUMNS = ['day', 'kind', 'name', 'what', 'documents'];
    const PICTURE = /^image\/(png|jpeg|gif|webp|avif|bmp)$/i;

    /** A file of the diary: a picture is shown, and everything can be saved. @param {string} id the model's dataset @param {{sum: string, name: string}} doc */
    async function openFile(id, doc) {
      const f = await logFiles.get(id, doc.sum); if (!f) { overlays.toast.show(t('logbook.files.gone', { name: doc.name || doc.sum.slice(0, 12) }), { kind: 'warn' }); return false; }
      const blob = new Blob([/** @type {any} */ (f.bytes)], { type: f.type || 'application/octet-stream' });
      if (!PICTURE.test(f.type)) { files.download(blob, f.name); return true; }
      const url = URL.createObjectURL(blob);
      try {
        const save = await overlays.dialog.open({ title: f.name, size: 'lg', body: h('img', { src: url, alt: f.name, class: 'dm-log-picture' }), actions: [{ label: t('logbook.files.save'), value: true }, { label: t('common.close'), value: false, primary: true }] });
        if (save) files.download(blob, f.name);
      } finally { URL.revokeObjectURL(url); }
      return true;
    }
    /** An event's documents, each in the way it can be reached. @param {any} e @param {string} id the model's dataset */
    const documentsEl = (e, id) => h('div', { class: 'dm-row-wrap' }, e.documents.map((d) => {
      const name = d.name || d.identification || d.location;
      if (d.sum) return h('button', { type: 'button', class: 'dm-gantt-label', 'data-tip': t('logbook.files.open.tip'), 'data-log-file': d.sum, onClick: () => { openFile(id, d).catch((err) => overlays.toast.show(String((err && err.message) || err), { kind: 'error' })); }, text: name });
      return /^https?:/i.test(d.location) ? h('a', { href: d.location, target: '_blank', rel: 'noopener noreferrer', text: name }) : h('span', { text: name });
    }));
    const days = (e) => (e.from ? `${e.from} – ${e.day}` : e.day);

    /** @param {{choose: (e: any, ids: number[]) => void, picked: () => number[], datasetId: () => string}} o */
    function create(o) {
      const s = { list: /** @type {any[]} */ ([]), kind: '', own: false, event: '' }; const el = h('div', { class: 'dm-stack-sm', 'data-log-timeline': '' });
      const onWhat = (e) => (e.elements.length === 1 && e.elements[0].name ? e.elements[0].name : e.elements.length ? t('logbook.event.elements', { n: e.elements.length }) : '');
      function pick(e) { s.event = e.guid; for (const row of el.querySelectorAll('[data-logbook-event]')) row.setAttribute('aria-current', String(row.getAttribute('data-logbook-event') === e.guid)); o.choose(e, e.elements.map((x) => x.id)); }
      const rowOf = (e) => h('tr', { 'data-logbook-event': e.guid, 'aria-current': String(s.event === e.guid) }, h('td', { text: days(e) }), h('td', { text: logEvents.kindText(e.kind) }),
        h('td', { 'data-tip': e.about || null }, h('button', { type: 'button', class: 'dm-gantt-label', 'data-tip': t('logbook.event.pick.tip'), onClick: () => pick(e), text: e.name || '#' + e.id }), e.approval && e.approval.status ? h('span', { class: 'dm-muted', text: ` ${e.approval.status}` }) : null),
        h('td', { text: onWhat(e) }), h('td', null, documentsEl(e, o.datasetId())));
      const shown = () => { const on = s.own ? new Set(o.picked().map(Number)) : null; return s.list.filter((e) => (!s.kind || (e.kind || '-') === s.kind) && (!on || e.elements.some((x) => on.has(x.id)))); };
      function render() {
        const kinds = Array.from(new Set(s.list.map((e) => e.kind || '-'))).sort(); if (s.kind && !kinds.includes(s.kind)) s.kind = '';
        const list = shown(); const own = /** @type {any} */ (h('dm-switch', { label: t('logbook.filter.own'), title: t('logbook.filter.own.tip'), 'data-logbook-own': '' })); own.checked = s.own; own.addEventListener('change', () => { s.own = !!own.checked; render(); });
        const rows = []; let year = '';
        for (const e of list.slice(0, MOST)) { const y = e.day.slice(0, 4) || t('logbook.event.undated'); if (y !== year) rows.push(h('tr', { 'data-logbook-year': y }, h('th', { scope: 'rowgroup', colspan: String(COLUMNS.length), text: y }))); year = y; rows.push(rowOf(e)); }
        replace(el, s.list.length > 1 ? h('div', { class: 'dm-row-wrap' }, basic.select(t('logbook.event.col.kind'), [{ value: '', label: t('logbook.filter.all') }].concat(kinds.map((k) => ({ value: k, label: logEvents.kindText(k === '-' ? '' : k) }))), s.kind, (v) => { s.kind = v; render(); }, { inline: '', title: t('logbook.filter.kind.tip'), 'data-logbook-kind': '' }), own) : null,
          list.length ? h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table dm-costs', 'data-logbook-events': String(list.length) }, h('thead', null, h('tr', null, COLUMNS.map((k) => h('th', { scope: 'col', text: t('logbook.event.col.' + k) })))), h('tbody', null, rows))) : h('p', { class: 'dm-help dm-small', 'data-logbook-filtered': '', text: t('logbook.filter.none') }),
          list.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('logbook.event.more', { n: list.length - MOST }) }) : null);
      }
      return { el, state: s, show: (/** @type {any[]} */ list) => { s.list = list; render(); }, follow: () => { if (s.own) render(); }, destroy: () => el.remove() };
    }
    return { MOST, days, documentsEl, openFile, create };
  });
})();
