// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** What the model's LandXML file will hold, seen before it is written (P-1090): its lines, the system they are in and what is left out, and of a road the layers' edges and the cross sections when they are asked for (P-1958). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/landxml-list', ['ui/base'], (base) => {
    const { h, t, i18n, replace } = base;
    /** What was ticked, by the model, while the page is open. @type {Map<string, {edges: boolean, sections: boolean}>} */
    const states = new Map();
    /** What was ticked for a model, as options of the export. @param {any} ds */
    const options = (ds) => Object.assign({}, states.get(ds.id) || { edges: false, sections: false });
    /** @param {any} ds the model's record */
    function create(ds) {
      const el = h('div', { class: 'dm-stack-xs', 'data-landxml-list': '' }, h('dm-progress', { indeterminate: true, label: t('landxml.out.reading') }));
      const tick = (/** @type {'edges'|'sections'} */ key) => { const b = /** @type {any} */ (h('dm-switch', { label: t('landxml.out.' + key), title: t('landxml.out.' + key + '.tip'), 'data-landxml-out': key })); b.checked = options(ds)[key]; b.addEventListener('change', () => { states.set(ds.id, Object.assign(options(ds), { [key]: b.checked })); draw(key); }); return b; };
      let turn = 0;
      const draw = (last = '') => D.ensure(['lines'], () => D.require('io/exporters/landxml')).then(async (kit) => {
        const own = ++turn; const o = options(ds); const got = await kit.plan(ds.id, o); if (own !== turn) return; const r = got.road; const n = (/** @type {number} */ v) => i18n.formatNumber(v); const p = (text, more) => h('p', Object.assign({ class: 'dm-help dm-small', text }, more || {}));
        replace(el, p(got.crs ? t('landxml.out.crs', { crs: got.crs }) : t('landxml.out.local'), { 'data-landxml-crs': got.crs }),
          got.scale !== 1 ? p(t('landxml.out.scale', { k: i18n.formatNumber(got.scale, { maximumFractionDigits: 8 }) }), { 'data-landxml-scale': '' }) : null,
          got.lines.map((x) => h('div', { 'data-landxml-line': x.name }, h('p', { class: 'dm-small', text: x.name }), x.left.length ? h('ul', { class: 'dm-list dm-xs' }, kit.wordsOf(x.left).map((text) => h('li', { text }))) : null)),
          r.layers && got.count ? h('div', { class: 'dm-stack-xs', 'data-landxml-road': String(r.layers) }, tick('edges'), o.edges ? p(t('landxml.out.edges.made', { n: r.edges, faces: n(r.faces) }), { 'data-landxml-edges': String(r.edges) }) : null, tick('sections'), o.sections ? p(t('landxml.out.sections.made', { n: r.sections }), { 'data-landxml-sections': String(r.sections) }) : null,
            got.left.length ? h('ul', { class: 'dm-list dm-xs', 'data-landxml-road-left': '' }, kit.wordsOf(got.left).map((text) => h('li', { text }))) : null) : null,
          p(t(!got.count ? 'landxml.err.none' : o.edges || o.sections ? 'landxml.out.road' : 'landxml.out.only')));
        const again = /** @type {any} */ (last ? el.querySelector(`[data-landxml-out="${last}"] input`) : null); if (again) again.focus();
      }).catch((err) => replace(el, h('p', { class: 'dm-error dm-small', role: 'alert', text: String((err && err.message) || err) })));
      draw(); return el;
    }
    return { create, options };
  });
})();
