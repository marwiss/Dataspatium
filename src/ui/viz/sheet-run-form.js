// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Blad längs linje … in the drawings' form (P-1956): the line, the scale, the paper and the overlap, how many sheets that makes, and a profile to each when wanted. Puts drawings in the list; writes nothing in the model. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/sheet-run-form', ['ui/base', 'ui/basic', 'ui/fields', 'ui/overlays', 'data/model-drawings'], (base, basic, fields, overlays, drawings) => {
    const { h, t, i18n } = base;
    /** @param {{lines: any[], ground: ((x: number, y: number) => number|null)|null, storey: string}} o @returns {{node: HTMLElement, made: () => any}} */
    function create(o) {
      const run = D.require('data/sheet-run'); const parts = D.require('viz/model-sheet-parts'); const s = Object.assign({ line: 0 }, run.DEFAULTS); const count = h('p', { class: 'dm-small', role: 'status', 'data-run-count': '' });
      /** The part of the paper a cropped plan fills, clear of its declaration. */
      const paper = () => { const f = parts.frameOf(s.paper, 'landscape'); const m = 2 * parts.marginOf(1000, true); return { w: f.w - 2 * parts.FREE_SIDES - m, h: f.h - parts.FREE_BELOW - m }; };
      const made = () => run.of(o.lines[s.line], paper(), s, o.ground, o.storey);
      /** A sheet gives at most a third of its length to the overlap; a larger one takes that, and the field says so. */
      const most = () => Math.floor(paper().w * s.scale / 3000); const roomFor = () => { if (s.overlap > most()) over.setAttribute('help', t('sheetrun.overlap.less', { m: i18n.formatNumber(most()) })); else over.removeAttribute('help'); };
      const tell = () => { roomFor(); const got = run.split(o.lines[s.line].line, { w: paper().w * s.scale / 1000, h: paper().h * s.scale / 1000 }, s.overlap); count.textContent = got.left > 0.01 ? t('sheetrun.many', { most: run.MOST }) : t('sheetrun.count', { n: got.sheets.length }); };
      const over = /** @type {any} */ (h('dm-input', { type: 'number', min: '0', step: '1', label: t('sheetrun.overlap'), title: t('sheetrun.overlap.tip'), 'data-run-field': 'overlap' }));
      fields.ranged(over, { least: 0, most, get: () => Math.min(s.overlap, most()), set: (v) => { s.overlap = v; }, then: () => tell() });
      const profiles = /** @type {any} */ (h('dm-switch', { label: t('sheetrun.profiles'), title: t('sheetrun.profiles.tip'), 'data-run-field': 'profiles' })); profiles.addEventListener('change', () => { s.profiles = !!profiles.checked; });
      const node = h('div', { class: 'dm-stack-sm', 'data-sheet-run': '' }, h('div', { class: 'dm-form-grid' }, basic.select(t('across.line'), o.lines.map((x, i) => ({ value: String(i), label: x.name })), '0', (v) => { s.line = Number(v); tell(); }, { title: t('sheetrun.line.tip'), 'data-run-field': 'line' }),
        basic.select(t('sheetrun.scale'), run.SCALES.map((/** @type {number} */ v) => ({ value: String(v), label: '1:' + i18n.formatNumber(v) })), String(s.scale), (v) => { s.scale = Number(v); tell(); }, { title: t('sheetrun.scale.tip'), 'data-run-field': 'scale' }),
        basic.select(t('ganttsheet.paper'), drawings.PAPERS.map((v) => ({ value: v, label: v })), s.paper, (v) => { s.paper = v; tell(); }, { title: t('sheetrun.paper.tip'), 'data-run-field': 'paper' }), over), profiles, count, h('p', { class: 'dm-help dm-xs', text: t('sheetrun.about') }));
      tell(); return { node, made };
    }
    /** The button that opens it. @param {{id: string, storey: () => string, add: (list: any[]) => void, say: (text: string) => void}} form @returns {HTMLElement} */
    function button(form) {
      const el = /** @type {any} */ (basic.button({ label: t('sheetrun.open'), icon: 'layers', size: 'sm', title: t('sheetrun.tip'), 'data-drawing-run': '', onClick: async () => {
        el.loading = true;
        try {
          const reading = await D.ensure(['kontrollera'], () => D.require('data/road-reading')); const src = await reading.sourceOf(form.id); const lines = (await reading.linesOf(src)).filter((/** @type {any} */ x) => x.line && x.line.length > 0); if (!lines.length) { form.say(t('across.none')); return; } const ground = await reading.groundOf(src); el.loading = false;
          const f = create({ lines, ground, storey: form.storey() }); const got = await overlays.dialog.open({ title: t('sheetrun.title'), body: f.node, actions: [{ label: t('common.cancel'), value: '' }, { label: t('sheetrun.make'), variant: 'primary', primary: true, value: 'make', check: () => f.made().left < 0.01 }] }); if (got === 'make') form.add(f.made().drawings);
        } catch (err) { form.say(String((err && /** @type {any} */ (err).message) || err)); } finally { el.loading = false; }
      } })); return el;
    }
    return { create, button };
  });
})();
