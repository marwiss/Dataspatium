// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Skriv ut in Tidplan (P-962): the schedule as it is shown, on sheets with a title block (viz/gantt-sheet). The first sheet is seen
 * here, and the PDF is saved on the computer when the person presses Spara PDF.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/gantt-sheet-form', ['ui/base', 'ui/basic', 'platform/files'], (base, basic, files) => {
    const { h, t, i18n, replace } = base;
    /** @param {{model: () => any, schedule: () => number, name: () => string, shown: () => any}} o shown: what the chart shows (folded, path, base, critical) */
    function create(o) {
      const s = { gone: false, busy: true, error: '', paper: 'A3', sheet: /** @type {any} */ (null) }; let turn = 0; let url = '';
      const el = h('div', { class: 'dm-stack-xs', 'data-gantt-sheet': '' });
      const kit = () => D.ensure(['draw', 'pdf'], () => D.require('viz/gantt-sheet'));
      const drop = () => { if (url) URL.revokeObjectURL(url); url = ''; };
      async function make() {
        const my = ++turn; s.busy = true; s.error = ''; render();
        try { const sheets = await kit(); const got = await sheets.sheetsOf(o.model(), o.schedule(), Object.assign({ name: o.name(), paper: s.paper }, o.shown())); if (my !== turn || s.gone) return; s.sheet = got; drop(); if (got) url = URL.createObjectURL(new Blob([got.pages[0]], { type: 'image/svg+xml' })); } catch (err) { if (my !== turn || s.gone) return; s.sheet = null; s.error = String((err && err.message) || err); }
        s.busy = false; render();
      }
      /** The PDF of the sheets seen. @returns {Promise<Blob|null>} */
      async function save() {
        if (s.busy || !s.sheet) return null;
        s.busy = true; s.error = ''; render(); let blob = null;
        try { blob = await (await kit()).toPdf(s.sheet); if (!s.gone) files.download(blob, files.safeName(`${o.name()} ${s.sheet.title}`, 'pdf')); } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; render(); return blob;
      }
      function render() {
        if (s.gone) return;
        const got = s.sheet;
        replace(el, h('div', { class: 'dm-row-wrap' },
          basic.select(t('ganttsheet.paper'), ['A3', 'A2', 'A1'].map((v) => ({ value: v, label: v })), s.paper, (v) => { s.paper = v; void make(); }, { inline: '', title: t('ganttsheet.paper.tip'), 'data-gantt-sheet-paper': '' }),
          got ? h('span', { class: 'dm-small', role: 'status', 'data-gantt-sheet-pages': String(got.pages.length), text: t('ganttsheet.pages', { n: got.pages.length }) }) : null,
          basic.button({ label: t('ganttsheet.save'), icon: 'download', size: 'sm', loading: s.busy, disabled: got ? null : '', title: t('ganttsheet.save.tip'), 'data-gantt-sheet-save': '', onClick: () => { void save(); } })),
        got && got.left ? h('p', { class: 'dm-help dm-small', text: t('ganttsheet.left', { n: i18n.formatNumber(got.left) }) }) : null,
        got && url ? h('img', { class: 'dm-film', src: url, alt: t('ganttsheet.preview', { name: got.title }), 'data-gantt-sheet-preview': '' }) : null,
        h('p', { class: 'dm-error dm-small', role: 'alert', 'data-gantt-sheet-error': '', hidden: s.error ? null : true, text: s.error }));
      }
      render(); const ready = make();
      return { el, state: s, ready, save, refresh: make, compare: make, render, destroy: () => { s.gone = true; turn++; drop(); el.remove(); } };
    }
    return { create };
  });
})();
