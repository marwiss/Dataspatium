// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Exakt inmatning* in *Mät* (P-418), and what is measured as a table. A point is given by N and E in the plan's or the map's grid,
 * by the difference in north and east from the last one, or by length and direction from it. The length and direction are taken in
 * the grid that measures (data/measure `gridFor`), so that 25 m written is 25 m measured, also far from the middle of SWEREF 99 TM.
 * The table has a row per corner: its coordinates, and the length and direction to the next.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/measure-exact', ['ui/base', 'ui/basic', 'data/measure', 'data/geo'], (base, basic, measure, geo) => {
    const { h, t } = base;
    /** A number written with a comma or a point, or NaN. @param {any} v */
    const numberOf = (v) => { const s = String(v === null || v === undefined ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace('\u2212', '-').replace(',', '.'); return s && /^[-+]?\d*\.?\d+$/.test(s) ? Number(s) : NaN; };
    const NO_GRID = 'plan.edit.exact.err.grid';

    /** The point N, E of a grid in WGS 84. @param {number} n @param {number} e @param {any} crs @returns {number[]} */
    function pointAt(n, e, crs) {
      const g = geo.toWgs84({ type: 'Point', coordinates: [e, n] }, crs);
      if (!g) throw new Error(t(NO_GRID));
      return g.coordinates;
    }
    /** The point so far north and east of another in a grid. @param {number[]} ll @param {number} dn @param {number} de @param {any} crs @returns {number[]} */
    function offset(ll, dn, de, crs) {
      const p = geo.fromWgs84(ll[0], ll[1], crs);
      if (!p) throw new Error(t(NO_GRID));
      return pointAt(p[1] + dn, p[0] + de, crs);
    }
    /** The point at a length and a direction (degrees clockwise from grid north) in the grid that measures there. @param {number[]} ll @param {number} length @param {number} direction @param {any} crs @returns {number[]} */
    function polar(ll, length, direction, crs) {
      const { zone } = measure.gridFor(crs, ll[0], ll[1]);
      const [e, n] = geo.tmFromWgs84(ll[0], ll[1], zone);
      const b = (direction * Math.PI) / 180;
      return geo.tmToWgs84(e + length * Math.sin(b), n + length * Math.cos(b), zone);
    }

    const COLUMNS = [{ name: 'punkt', type: 'number' }, { name: 'n_m', type: 'number' }, { name: 'e_m', type: 'number' }, { name: 'langd_m', type: 'number' }, { name: 'riktning_grader', type: 'number' }];
    /** A measured line's or area's corners as rows. @param {any} geometry GeoJSON in WGS 84 @param {any} crs the grid of the coordinates @returns {any[][]} */
    function tableOf(geometry, crs) {
      const area = geometry.type === 'Polygon';
      const pts = area ? geometry.coordinates[0] : geometry.coordinates;
      const r = measure.measure({ kind: 'line', coords: pts, planCrs: crs });
      const round = (v, k) => (Number.isFinite(v) ? Math.round(v * k) / k : null);
      const rows = pts.map((ll, i) => {
        const p = measure.toPlanGrid(ll, crs) || [];
        return [i + 1, round(p[1], 1000), round(p[0], 1000), round(r.segments[i], 1000), round(r.directions[i], 10000)];
      });
      return area ? rows.slice(0, -1) : rows;
    }

    /**
     * The fields. @param {any} ctx @param {{grid: () => any, mode: () => string, last: () => number[]|null, add: (ll: number[]) => void, finish: () => void}} api
     *   the coordinates' grid, the mode at work, the last corner in WGS 84, what a new one is given to, and how the shape is ended
     */
    function create(ctx, api) {
      const values = /** @type {Record<string, string>} */ ({}); let open = false;
      const el = h('div', { class: 'dm-stack-sm', 'data-measure-exact': '' });
      const guard = (fn) => () => { try { fn(); } catch (err) { ctx.ui.toast.show(String((err && err.message) || err), { kind: 'warn' }); } };
      function rows() {
        const els = /** @type {Record<string, any>} */ ({});
        const field = (name) => {
          const f = els[name] = /** @type {any} */ (h('dm-input', { label: t('plan.edit.exact.' + name), inputmode: 'decimal', 'data-measure-exact-field': name, value: values[name] || '' }));
          f.addEventListener('input', () => { values[name] = f.value; f.error = ''; });
          return f;
        };
        const row = (id, icon, a, b, make) => {
          const run = guard(() => {
            const v = [a, b].map((n) => { const x = numberOf(els[n].value); els[n].error = Number.isFinite(x) ? '' : t('plan.edit.exact.err.' + (/^[ne]$/.test(n) ? 'number' : n === 'direction' ? 'direction' : 'length')); return x; });
            if (v.every(Number.isFinite)) api.add(make(v[0], v[1]));
          });
          const out = h('div', { class: 'dm-row-wrap' }, field(a), field(b), basic.button({ label: t('plan.edit.exact.' + id), icon, size: 'sm', title: t('plan.edit.exact.' + id + '.hint'), ['data-measure-exact-' + id]: '', onClick: run }));
          for (const n of [a, b]) els[n].addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); run(); } });
          return out;
        };
        const last = () => { const ll = api.last(); if (!ll) throw new Error(t('plan.edit.exact.err.first')); return ll; };
        const shape = ['line', 'area', 'angle'].includes(api.mode());
        return [row('point', 'map-pin', 'n', 'e', (n, e) => pointAt(n, e, api.grid())),
          shape ? row('polar', 'trending-up', 'length', 'direction', (length, direction) => polar(last(), length, direction, api.grid())) : null,
          shape ? row('relative', 'move', 'dn', 'de', (dn, de) => offset(last(), dn, de, api.grid())) : null,
          api.mode() === 'line' || api.mode() === 'area' ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('measure.exact.finish'), icon: 'check', size: 'sm', title: t('measure.exact.finish.hint'), 'data-measure-exact-finish': '', onClick: guard(api.finish) })) : null,
          h('p', { class: 'dm-help dm-small', text: t(shape ? 'measure.exact.grid' : 'measure.exact.grid.point', { crs: geo.crsLabel(api.grid()) }) })];
      }
      /** Written again when a mode starts or stops: nothing without a mode. */
      function render() {
        if (!api.mode()) { el.replaceChildren(); return; }
        const toggle = basic.button({ label: t('plan.edit.exact'), icon: 'ruler', size: 'sm', title: t('measure.exact.hint'), pressed: String(open), 'data-measure-exact-toggle': '', onClick: () => { open = !open; render(); } });
        base.replace(el, h('div', { class: 'dm-row-wrap' }, toggle), .../** @type {any[]} */ (open ? rows().filter(Boolean) : []));
      }
      return { el, render };
    }
    return { COLUMNS, numberOf, pointAt, offset, polar, tableOf, create };
  });
})();
