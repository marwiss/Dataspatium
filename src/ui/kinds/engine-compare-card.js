// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Jämför motorerna* in Kontrollera for an IFC model (F561 a), while web-ifc and IFClite are both in the app: on a press
 * it makes the model's geometry with each engine (engines/ifc; IFClite is fetched after consent the first time) and shows the time,
 * the elements, the triangles and the engine's memory side by side, and the elements where they differ: drawn by one engine only,
 * in another box (more than 2 mm apart in the model's own coordinates) or with another area or volume (more than 1 %). The card
 * goes when web-ifc goes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/engine-compare-card', ['ui/base', 'engines/ifc-said', 'data/model', 'ui/kinds/check-memory', 'ui/consent-way'], (base, ifc, model, memory, consentWay) => {
    const { h, t, i18n, replace } = base;
    /** Elements named per list. */
    const SHOWN = 10;
    /** A box this far off, in metres, and an area or volume this share off, count as a difference. */
    const BOX = 0.002;
    const SHARE = 0.01;

    /** A point of the view in the model's own coordinates: the coordination's move undone, then (x, y, z) → (x, -z, y). */
    function toModel(m, p) {
      const w = m && m.length === 16 ? [p[0] - m[12], p[1] - m[13], p[2] - m[14]] : p;
      return [w[0], -w[2], w[1]];
    }
    /** The box of a stats row in the model's coordinates, as [min, max]. */
    function boxOf(m, row) {
      const a = toModel(m, row[3]); const b = toModel(m, row[4]);
      return [[0, 1, 2].map((k) => Math.min(a[k], b[k])), [0, 1, 2].map((k) => Math.max(a[k], b[k]))];
    }
    const triangles = (r) => r.batches.reduce((n, b) => n + b.index.length / 3, 0);
    /**
     * Two engines' meshes of one file compared element by element.
     * @param {any} a the first engine's `meshes` result @param {any} b the second's
     * @returns {{same: number, onlyA: number[], onlyB: number[], moved: Array<{id: number, off: number}>, measured: Array<{id: number, area: number[], volume: number[]}>, triangles: number[], elements: number[]}}
     */
    function compare(a, b) {
      const sa = new Map(a.stats.map((s) => [s[0], s])); const sb = new Map(b.stats.map((s) => [s[0], s]));
      const onlyA = []; const onlyB = []; const moved = []; const measured = []; let same = 0;
      for (const [id, s] of sa) {
        const o = sb.get(id);
        if (!o) { onlyA.push(id); continue; }
        const [la, ha] = boxOf(a.coordination, s); const [lb, hb] = boxOf(b.coordination, o);
        const off = Math.max(...[0, 1, 2].map((k) => Math.max(Math.abs(la[k] - lb[k]), Math.abs(ha[k] - hb[k]))));
        const apart = (x, y) => Math.abs(x - y) > SHARE * Math.max(Math.abs(x), Math.abs(y), 1e-9);
        let differs = false;
        if (off > BOX) { moved.push({ id, off }); differs = true; }
        if (apart(s[1], o[1]) || apart(s[2], o[2])) { measured.push({ id, area: [s[1], o[1]], volume: [s[2], o[2]] }); differs = true; }
        if (!differs) same++;
      }
      for (const id of sb.keys()) if (!sa.has(id)) onlyB.push(id);
      moved.sort((x, y) => y.off - x.off);
      return { same, onlyA: onlyA.sort((x, y) => x - y), onlyB: onlyB.sort((x, y) => x - y), moved, measured, triangles: [triangles(a), triangles(b)], elements: [sa.size, sb.size] };
    }

    /** @param {any} ctx @param {any} ds the model dataset */
    function card(ctx, ds) {
      const { ui } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'engine-compare' });
      const st = { busy: false, error: '', result: /** @type {any} */ (null), runs: /** @type {any[]} */ ([]) };
      async function run() {
        if (st.busy) return;
        st.busy = true; st.error = ''; st.result = null; draw();
        try {
          const file = await model.original(ds.id);
          if (!file) throw new Error(t('model.err.nofile'));
          st.runs = [];
          for (const name of ifc.ENGINES) {
            const t0 = performance.now();
            const out = await ifc.meshes(file.bytes, { engine: name });
            st.runs.push({ name, ms: performance.now() - t0, out });
            ifc.release();
          }
          st.result = compare(st.runs[0].out, st.runs[1].out);
          st.runs = st.runs.map((x) => ({ name: x.name, ms: x.ms, out: { memory: x.out.memory } }));
          memo.keep();
        } catch (err) { st.error = String((err && err.message) || err); }
        st.busy = false; draw();
      }
      function section(key, items, kind) {
        if (!items.length) return null;
        return h('div', { class: 'dm-stack-xs', 'data-engine-compare-section': key },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('enginecompare.' + key) }), h('dm-badge', { text: String(items.length), kind })),
          h('ul', { class: 'dm-stack-xs' }, items.slice(0, SHOWN), items.length > SHOWN ? h('li', { class: 'dm-help dm-xs', text: '…' }) : null));
      }
      function draw() {
        const r = st.result;
        let body = null;
        if (r) {
          const name = (n) => (n === 'ifclite' ? 'IFClite' : 'web-ifc');
          const cell = (v) => h('td', { class: 'dm-num', text: v });
          const row = (key, values) => h('tr', null, h('th', { scope: 'row', text: t('enginecompare.' + key) }), values.map(cell));
          const mem = (run) => (run.out.memory ? i18n.formatBytes(run.out.memory) : '–');
          const diffs = r.onlyA.length + r.onlyB.length + new Set(r.moved.map((x) => x.id).concat(r.measured.map((x) => x.id))).size;
          body = [
            h('table', { class: 'dm-table dm-small', 'data-engine-compare-table': '' },
              h('thead', null, h('tr', null, h('th', { text: '' }), st.runs.map((x) => h('th', { class: 'dm-num', text: name(x.name) })))),
              h('tbody', null,
                row('time', st.runs.map((x) => i18n.formatNumber(Math.round(x.ms)) + ' ms')),
                row('elements', r.elements.map((n) => i18n.formatNumber(n))),
                row('triangles', r.triangles.map((n) => i18n.formatNumber(n))),
                row('memory', st.runs.map(mem)))),
            h('p', { class: 'dm-small', 'data-engine-compare-diffs': String(diffs), text: diffs ? t('enginecompare.diff', { n: diffs }) : t('enginecompare.same', { n: r.same }) }),
            section('onlyA', r.onlyA.map((id) => h('li', { class: 'dm-small', text: '#' + id })), 'warn'),
            section('onlyB', r.onlyB.map((id) => h('li', { class: 'dm-small', text: '#' + id })), 'warn'),
            section('moved', r.moved.map((x) => h('li', { class: 'dm-small', text: t('enginecompare.moved.row', { id: x.id, mm: i18n.formatNumber(Math.round(x.off * 1000)) }) })), 'warn'),
            section('measured', r.measured.map((x) => h('li', { class: 'dm-small', text: t('enginecompare.measured.row', { id: x.id, a: i18n.formatNumber(x.area[0], { maximumFractionDigits: 3 }), b: i18n.formatNumber(x.area[1], { maximumFractionDigits: 3 }), c: i18n.formatNumber(x.volume[0], { maximumFractionDigits: 3 }), d: i18n.formatNumber(x.volume[1], { maximumFractionDigits: 3 }) }) })), 'warn'),
          ];
        }
        replace(el,
          h('h3', { text: t('enginecompare.title') }),
          h('p', { class: 'dm-help', text: t('enginecompare.help') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('enginecompare.run'), icon: 'columns-3', size: 'sm', loading: st.busy, title: t('enginecompare.run.hint'), 'data-engine-compare-run': '', onClick: run })),
          st.error ? h('p', { class: 'dm-error dm-small', 'data-engine-compare-error': '', text: st.error }) : null, consentWay.button(st.error, run),
          body);
      }
      draw();
      const memo = memory.of(el, ds, 'engine-compare', { run, error: () => st.error, get: () => (st.result ? { result: st.result, runs: st.runs } : null), set: (v) => { if (!st.busy) { Object.assign(st, v); draw(); } },
        found: (v) => memory.counted(v.result.onlyA.length + v.result.onlyB.length + new Set(v.result.moved.concat(v.result.measured).map((x) => x.id)).size, { tried: v.result.elements[0] + v.result.elements[1] }) });
      return el;
    }
    return { card, compare };
  });
})();
