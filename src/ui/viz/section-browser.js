// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tvärsektioner längs linje in the drawings' form (P-1939): the model cut square to one of its lines, looked through station by
 * station, and kept as drawings one at a time or as a series. Looking writes nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/section-browser', ['ui/base', 'ui/basic', 'ui/fields', 'ui/overlays', 'data/cross-sections'], (base, basic, forms, overlays, cross) => {
    const { h, t, i18n, replace } = base;
    /** How long after the last move the picture is drawn (ms). */
    const WAIT = 200;
    const fmt = (/** @type {number} */ v) => i18n.formatNumber(v, { maximumFractionDigits: 2 });
    /**
     * @param {{lines: Array<{name: string, guid: string, id: number, line: any}>, sheet: (d: any, signal: AbortSignal) => Promise<string>}} o sheet: the drawing's sheet as SVG
     */
    function create(o) {
      const s = { line: o.lines[0], d: 0, step: cross.DEFAULTS.step, from: 0, to: 0, w: Object.assign({}, cross.DEFAULTS, { depth: 0 }), url: '', gone: false, shown: '' };
      let timer = 0; let work = /** @type {AbortController|null} */ (null);
      const img = /** @type {HTMLImageElement} */ (h('img', { class: 'dm-sheet-preview', alt: t('across.picture'), 'data-across-picture': '' })); const told = h('p', { class: 'dm-small', role: 'status', 'data-across-told': '' });
      const slider = /** @type {any} */ (h('dm-input', { type: 'range', min: '0', step: 'any', 'aria-label': t('across.slider'), title: t('across.slider.tip'), 'data-across-slider': '' })); const fields = h('div', { class: 'dm-row-wrap' });
      const now = () => cross.at(s.line, s.d, s.w);
      async function draw() {
        if (work) work.abort(); const own = work = new AbortController(); const d = now(); if (!d) return;
        try {
          const svg = await o.sheet(d, own.signal); if (s.gone || own !== work) return;
          if (s.url) URL.revokeObjectURL(s.url); s.url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); img.src = s.url; s.shown = d.across.station;
        } catch (err) { if (s.gone || own !== work || (err && /** @type {any} */ (err).name === 'AbortError')) return; told.textContent = String((err && /** @type {any} */ (err).message) || err); }
      }
      /** The words at once, the picture when the slider rests. */
      function moved() { const p = s.line.line.at(s.d); told.textContent = t('across.at', { station: cross.say(p.station), d: fmt(s.d) }); slider.value = String(s.d); clearTimeout(timer); timer = window.setTimeout(() => { void draw(); }, WAIT); }
      const go = (/** @type {number} */ d) => { s.d = Math.max(0, Math.min(s.line.line.length, d)); moved(); };
      /** To the next even step, whichever way. @param {1|-1} way */
      const jump = (way) => go(way > 0 ? (Math.floor(s.d / s.step + 1e-6) + 1) * s.step : (Math.ceil(s.d / s.step - 1e-6) - 1) * s.step);
      slider.addEventListener('input', () => go(Number(slider.value)));
      const number = (/** @type {string} */ key, /** @type {() => number} */ get, /** @type {(v: number) => void} */ set, /** @type {number} */ least, /** @type {() => number} */ most, /** @type {() => void} */ then) => {
        return forms.ranged(h('dm-input', { type: 'number', step: 'any', min: String(least), label: t('across.' + key), title: t(`across.${key}.tip`), 'data-across-field': key }), { least, most, get, set, then });
      };
      function start() { const l = s.line.line.length; s.d = Math.min(s.d, l); s.from = 0; s.to = Math.floor(l * 100) / 100; slider.setAttribute('max', String(l)); fill(); moved(); }
      function fill() {
        const wide = (/** @type {'left'|'right'|'down'|'up'|'depth'} */ key, most = 200) => number(key, () => s.w[key], (v) => { s.w[key] = v; }, key === 'depth' ? 0 : 0.5, () => most, moved);
        replace(fields, o.lines.length > 1 ? basic.select(t('across.line'), o.lines.map((x, i) => ({ value: String(i), label: x.name })), String(o.lines.indexOf(s.line)), (v) => { s.line = o.lines[Number(v)]; start(); }, { title: t('across.line.tip'), 'data-across-field': 'line' }) : null,
          wide('left'), wide('right'), wide('down'), wide('up'), wide('depth', 1000), number('step', () => s.step, (v) => { s.step = v; count(); }, 0.5, () => 1000, count), number('from', () => s.from, (v) => { s.from = v; }, 0, () => s.line.line.length, count), number('to', () => s.to, (v) => { s.to = v; }, 0, () => s.line.line.length, count));
        count();
      }
      const many = h('p', { class: 'dm-help dm-small', role: 'status', 'data-across-count': '' });
      const series = () => cross.distances(s.from, s.to, s.step);
      function count() {
        const end = fields.querySelector('[data-across-field="to"]'); const turned = t('across.turned'); if (end && (!end.error || end.error === turned)) end.error = s.to < s.from ? turned : '';
        const n = series().length; many.textContent = n > cross.MOST ? t('across.many', { most: cross.MOST }) : t('across.count', { n });
      }
      const node = h('div', { class: 'dm-stack-sm', 'data-across': '' }, h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('across.back'), icon: 'chevron-left', size: 'sm', title: t('across.back.tip'), 'data-across-back': '', onClick: () => jump(-1) }), basic.button({ label: t('across.next'), icon: 'chevron-right', size: 'sm', title: t('across.next.tip'), 'data-across-next': '', onClick: () => jump(1) }), told), slider, img, fields, many, h('p', { class: 'dm-help dm-xs', text: t('across.about') }));
      start();
      return { node, state: s, go, jump, now, /** The series as drawings; empty when it has too many. */ series: () => { const all = series(); return all.length > cross.MOST ? [] : all.map((d) => cross.at(s.line, d, s.w)).filter(Boolean); }, dispose: () => { s.gone = true; clearTimeout(timer); if (work) work.abort(); if (s.url) URL.revokeObjectURL(s.url); } };
    }
    /** Looks through the sections. @param {Parameters<typeof create>[0]} o @returns {Promise<any[]>} the drawings to keep, none when it was only looked at */
    async function open(o) {
      const f = create(o);
      try {
        const got = await overlays.dialog.open({ title: t('across.title'), size: 'lg', body: f.node, actions: [{ label: t('common.close'), value: 'none' }, { label: t('across.keep'), value: 'one' }, { label: t('across.keep.all'), variant: 'primary', value: 'all', primary: true, check: () => f.series().length > 0 }] });
        return got === 'one' ? [f.now()].filter(Boolean) : got === 'all' ? f.series() : [];
      } finally { f.dispose(); }
    }
    /** The button that opens it. @param {{id: string, sheet: (d: any, signal: AbortSignal) => Promise<string>, add: (list: any[]) => void, say: (text: string) => void}} form @returns {HTMLElement} */
    function button(form) {
      const el = /** @type {any} */ (basic.button({ label: t('across.title'), icon: 'route', size: 'sm', title: t('across.tip'), 'data-drawing-across': '', onClick: async () => {
        el.loading = true;
        try {
          const reading = await D.ensure(['road'], () => D.require('data/road-reading')); const lines = (await reading.linesOf(await reading.sourceOf(form.id))).filter((/** @type {any} */ x) => x.line && x.line.length > 0); el.loading = false;
          if (!lines.length) { form.say(t('across.none')); return; }
          const list = await open({ lines, sheet: form.sheet }); if (list.length) form.add(list);
        } catch (err) { form.say(String((err && /** @type {any} */ (err).message) || err)); } finally { el.loading = false; }
      } }));
      return el;
    }
    return { create, open, button };
  });
})();
