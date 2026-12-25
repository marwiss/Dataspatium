// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The choices for a detailed plan's sheet in Exportera (PLAN 26 f): the paper (A3, A2 or A1, else chosen by the plan's size),
 * the scale (else the largest that fits), the document's status (Samrådshandling, Granskningshandling, Antagandehandling) and
 * the day it was drawn up, with a preview of the first sheet as it will be exported. Under *Fler alternativ* (F518 a, F519 a): the
 * designations' size (after the sheet and the scale, smaller or larger), the part shown (the whole plan or the plan map's view in
 * Bearbeta), the base map (the datasets over the plan or none), the background map (none or the one shown in Bearbeta, toned
 * down), the sheet's orientation and the frame's crosses and values. The preview is the sheet's own SVG (io/export-kinds
 * planSheet) shown as a picture, drawn again shortly after a choice changes. Nothing is fetched but the background map, when
 * the person chose it (after the consent for background maps), and the map of the overview sheet, one of the sheets that may follow the
 * plan map (viz/plan-extra), which are previewed under it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/plan-sheet-form', ['ui/base', 'viz/plan-sheet'], (base, sheets) => {
    const { h, t, i18n } = base;
    /** The document statuses of a plan map (Boverket's guidance on the plan process). */
    const STATUSES = ['samrad', 'granskning', 'antagande'];
    /** How long after a choice the preview is drawn again (ms). */
    const WAIT = 300;

    /**
     * The fields and the preview. `choice` is changed in place, so that the export reads it.
     * @param {string} id the plan's dataset id
     * @param {{paper?: string, scale?: number, status?: string, date?: string, text?: string, view?: string, ground?: string,
     *   basemap?: string, orientation?: string, grid?: boolean, extra?: string[]}} choice
     * @returns {{el: HTMLElement, dispose: () => void}}
     */
    function create(id, choice) {
      const select = (label, options, value, set, attrs = {}) => {
        const sel = /** @type {any} */ (h('dm-select', Object.assign({ label }, attrs)));
        sel.options = options; sel.value = value;
        sel.addEventListener('change', () => { set(sel.value); later(); });
        return sel;
      };
      const paper = select(t('plan.sheet.form.paper'), [{ value: '', label: t('plan.sheet.form.auto') }].concat(['A3', 'A2', 'A1'].map((p) => ({ value: p, label: p }))),
        choice.paper || '', (v) => { choice.paper = v || undefined; }, { 'data-sheet-paper': '' });
      const scale = select(t('plan.sheet.form.scale'), [{ value: '', label: t('plan.sheet.form.auto') }].concat(sheets.CHOICES.map((s) => ({ value: String(s), label: '1:' + i18n.formatNumber(s) }))),
        choice.scale ? String(choice.scale) : '', (v) => { choice.scale = Number(v) || undefined; }, { 'data-sheet-scale': '' });
      const status = select(t('plan.sheet.form.status'), [{ value: '', label: t('plan.sheet.form.status.none') }].concat(STATUSES.map((s) => ({ value: t('plan.sheet.form.status.' + s), label: t('plan.sheet.form.status.' + s) }))),
        choice.status || '', (v) => { choice.status = v || undefined; }, { 'data-sheet-status': '' });
      const date = /** @type {any} */ (h('dm-input', { label: t('plan.sheet.form.date'), type: 'date', help: t('plan.sheet.form.date.help'), value: choice.date || '', 'data-sheet-date': '' }));
      date.addEventListener('change', () => { choice.date = /^\d{4}-\d{2}-\d{2}$/.test(date.value) ? date.value : undefined; later(); });
      // Fler alternativ (F518 a, F519 a): each select's first option is the default, which leaves the choice unset.
      const opt = (key, values) => values.map((v) => ({ value: v, label: t(`plan.sheet.form.${key}.${v}`) }));
      const text = select(t('plan.sheet.form.text'), opt('text', ['auto', 'smaller', 'larger']), choice.text || 'auto',
        (v) => { choice.text = v === 'auto' ? undefined : v; }, { 'data-sheet-text': '', help: t('plan.sheet.form.text.help') });
      const view = select(t('plan.sheet.form.view'), opt('view', ['plan', 'map']), choice.view || 'plan',
        (v) => { choice.view = v === 'plan' ? undefined : v; }, { 'data-sheet-view': '', help: t('plan.sheet.form.view.help') });
      const ground = select(t('plan.sheet.form.ground'), opt('ground', ['shown', 'none']), choice.ground || 'shown',
        (v) => { choice.ground = v === 'shown' ? undefined : v; }, { 'data-sheet-ground': '' });
      const basemap = select(t('plan.sheet.form.basemap'), opt('basemap', ['none', 'shown']), choice.basemap || 'none',
        (v) => { choice.basemap = v === 'none' ? undefined : v; }, { 'data-sheet-basemap': '', help: t('plan.sheet.form.basemap.help') });
      const orientation = select(t('plan.sheet.form.orientation'), opt('orientation', ['landscape', 'portrait']), choice.orientation || 'landscape',
        (v) => { choice.orientation = v === 'landscape' ? undefined : v; }, { 'data-sheet-orientation': '' });
      const grid = /** @type {any} */ (h('dm-switch', { label: t('plan.sheet.form.grid'), 'data-sheet-grid': '' }));
      grid.checked = choice.grid !== false;
      grid.addEventListener('change', () => { choice.grid = grid.checked ? undefined : false; later(); });
      // The sheets after the plan map (P-437).
      const extras = ['overview', 'base', 'illustration'].map((k) => {
        const sw = /** @type {any} */ (h('dm-switch', { label: t('plan.extra.' + k), help: t(`plan.extra.${k}.help`), 'data-sheet-extra': k }));
        sw.checked = (choice.extra || []).includes(k);
        sw.addEventListener('change', () => { const on = new Set(choice.extra || []); if (sw.checked) on.add(k); else on.delete(k); choice.extra = on.size ? Array.from(on) : undefined; later(); });
        return sw;
      });
      const more = h('details', { class: 'dm-more', 'data-sheet-more': '' }, h('summary', { text: t('common.more') }),
        h('div', { class: 'dm-form-grid' }, text, view, ground, basemap, orientation, grid), h('div', { class: 'dm-stack-sm' }, h('strong', { class: 'dm-small', text: t('plan.extra.title') }), extras));
      const img = /** @type {HTMLImageElement} */ (h('img', { class: 'dm-sheet-preview', alt: t('plan.sheet.form.preview'), 'data-sheet-preview': '' }));
      const others = h('div', { class: 'dm-stack-sm', 'data-sheet-previews': '' });
      const about = h('p', { class: 'dm-help dm-small', 'data-sheet-about': '' });
      let urls = /** @type {string[]} */ ([]); let timer = 0; let turn = 0; let gone = false;
      async function draw() {
        const mine = ++turn;
        try {
          const kinds = await D.ensure(['export'], () => D.require('io/export-kinds'));
          const sheet = await kinds.planSheet(id, choice);
          if (gone || mine !== turn) return;
          const next = sheet.pages.map((p) => URL.createObjectURL(new Blob([p], { type: 'image/svg+xml' })));
          drop(); urls = next; img.src = urls[0];
          base.replace(others, urls.slice(1).map((u, i) => h('img', { class: 'dm-sheet-preview', alt: t('plan.sheet.form.preview.n', { n: i + 2 }), src: u })));
          about.textContent = t('plan.sheet.form.about', { paper: sheet.paper, scale: i18n.formatNumber(sheet.scale), n: sheet.pages.length }) + (sheet.skipped || []).map((x) => ' ' + t('plan.extra.skipped.' + x.why)).join('');
        } catch (err) {
          D.log('export', err);
          if (!gone && mine === turn) about.textContent = String((err && err.message) || err);
        }
      }
      function drop() { for (const u of urls) URL.revokeObjectURL(u); urls = []; }
      function later() { clearTimeout(timer); timer = setTimeout(draw, WAIT); }
      draw();
      const el = h('div', { class: 'dm-stack', 'data-sheet-form': '' },
        h('div', { class: 'dm-form-grid' }, paper, scale, status, date),
        more,
        h('div', { class: 'dm-stack-sm' }, img, others, about));
      return { el, dispose: () => { gone = true; clearTimeout(timer); drop(); } };
    }
    return { create, STATUSES };
  });
})();
