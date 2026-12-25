// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Punkternas färg (P-1097): the points of the clouds in the 3D view, the model's own and those linked beside it, coloured by their
 * height, intensity, class or scan, or by one colour of the person's (viz/cloud-colors), without reading a file again. Only the view
 * changes: the choice is kept per model until the app is closed, and nothing is written.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/cloud-color', ['ui/base', 'ui/i18n', 'viz/cloud-colors', 'data/federation'], ({ h, replace }, i18n, colors, fed) => {
    const { t } = i18n;
    /** @type {Map<string, {way: string, color: string}>} */ const kept = new Map();
    const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const hexOf = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');

    /**
     * @param {{handle: () => any, model: () => any, metaOf: (slot: number) => any, failed: (err: any) => void}} o metaOf: the dataset of a
     *   file in the view, by its slot (0 the model itself)
     */
    function create(o) {
      const el = h('div', { class: 'dm-stack-xs', 'data-cloud-color': '' });
      let turn = 0; let ends = /** @type {[number, number]|null} */ (null); let busy = false;
      const choice = () => { const id = (o.model() || {}).id || ''; let c = kept.get(id); if (!c) { c = { way: 'own', color: hexOf(colors.CLASS_COLORS[9]) }; kept.set(id, c); } return c; };
      /** Whether an element is a scan of an E57 file rather than a class. */
      const scan = (id) => { const m = o.metaOf(fed.split(id).slot); return !!(m && m.model && m.model.format === 'e57'); };
      const codeOf = (id) => fed.split(id).id - 1;
      const colorOf = (id) => colors.ofClass(codeOf(id), scan(id));
      const meshes = () => { const hd = o.handle(); return hd && hd.meshes ? hd.meshes : null; };
      /** The way chosen, or the points' own where the drawn clouds do not have it. */
      const wayNow = (m) => (colors.ways(m).includes(choice().way) ? choice().way : 'own');

      /** Colours the drawn clouds as chosen; a newer choice or drawing stops the one at work. */
      async function apply() {
        const hd = o.handle(); const m = meshes(); const mine = ++turn; if (!m) return;
        const way = wayNow(m); const c = choice(); const stop = () => mine !== turn || o.handle() !== hd;
        ends = colors.endsOf(m, way); busy = way !== 'own'; draw();
        for (const no of colors.clouds(m)) {
          // The scanners' numbers have no common scale, so each cloud has the whole range of greys; the heights are one ramp.
          const made = await colors.colorsOf(m, no, way, { ends: way === 'intensity' ? colors.endsOf(m, way, no) : ends, color: rgbOf(c.color), colorOf, stop });
          if (stop()) return;
          hd.setPointColors(no, made);
        }
        busy = false; draw();
      }
      const go = () => { apply().catch(o.failed); };
      const swatch = (c) => { const s = h('span', { class: 'dm-legend-swatch' }); s.style.background = `rgb(${c.join(',')})`; return s; };
      const legend = (items) => h('ul', { class: 'dm-model-issues-legend dm-row-wrap', 'data-cloud-color-legend': '' }, items.map(([c, text]) => h('li', { class: 'dm-small' }, ...c.map(swatch), h('span', { text }))));
      function legendOf(m, way) {
        if (way === 'class') {
          const ids = Array.from(new Set(colors.clouds(m).flatMap((no) => colors.elementsOf(m, no)))).sort((a, b) => a - b); const said = new Map();
          for (const id of ids) { const c = codeOf(id); const text = scan(id) ? t('cloud.scan', { n: c + 1 }) : t(c <= 18 ? 'las.class.' + c : 'las.class.other', { code: c }); if (!said.has(text)) said.set(text, [[colorOf(id)], text]); }
          return legend(Array.from(said.values()).slice(0, 20));
        }
        if (way !== 'height' || !ends) return null;
        // The heights in the file's own system where the model is the cloud itself; beside a model the ramp is enough.
        const meta = o.model(); const own = meta && meta.model && meta.model.points; const base = own && Array.isArray(meta.model.origin) ? Number(meta.model.origin[2]) || 0 : 0;
        const said = (v) => i18n.formatNumber(Math.round((v + base) * 10) / 10) + ' m';
        return legend([[colors.RAMP, own ? t('cloudcolor.ends', { low: said(ends[0]), high: said(ends[1]) }) : t('cloudcolor.lowhigh')]]);
      }
      function draw() {
        const m = meshes(); const list = m ? colors.ways(m) : []; el.hidden = !list.length; if (!m || !list.length) { replace(el); return; }
        const c = choice(); const way = wayNow(m); const by = ((o.model() || {}).model || {}).colorBy;
        const sel = /** @type {any} */ (h('dm-select', { label: t('cloudcolor.label'), title: t('cloudcolor.tip'), 'data-cloud-color-way': '' }));
        sel.options = list.map((w) => ({ value: w, label: w === 'own' && by ? t('cloudcolor.own.by', { by: t('las.colorBy.' + by) }) : t('cloudcolor.' + w) })); sel.value = way;
        sel.addEventListener('change', () => { c.way = sel.value; go(); });
        const one = way === 'one' ? /** @type {any} */ (h('dm-input', { type: 'color', label: t('cloudcolor.color'), title: t('cloudcolor.color.tip'), value: c.color, 'data-cloud-color-one': '' })) : null;
        if (one) one.addEventListener('change', () => { if (/^#[0-9a-f]{6}$/i.test(one.value)) { c.color = one.value; go(); } });
        const back = ['[data-cloud-color-way]', '[data-cloud-color-one]'].find((q) => { const x = el.querySelector(q); return x && x.contains(document.activeElement); });
        replace(el, sel, one, legendOf(m, way), busy ? h('p', { class: 'dm-help dm-xs', role: 'status', text: t('cloudcolor.busy') }) : null);
        if (back) { const x = /** @type {any} */ (el.querySelector(back)); if (x) x.focus(); }
      }
      return { el, apply, draw, /** Whether a cloud is drawn, so that the choice has something to colour. */ any: () => { const m = meshes(); return !!m && colors.clouds(m).length > 0; },
        /** A new drawing: its points begin in their own colours. */ attach: () => { if (choice().way !== 'own') go(); else { turn++; draw(); } } };
    }
    return { create };
  });
})();
