// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Terrängens färg (Väg 20): the model's ground in the 3D view by its height, its slope or how far it lies over or under another
 * surface: another terrain of the model, or a dataset of the workspace that gives ground (data/terrain-source). Only the view changes:
 * the choice is kept per model until the app is closed, and nothing is written. The difference is worked out in a worker.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/terrain-color', ['ui/base', 'ui/i18n', 'viz/cloud-colors', 'viz/terrain-color', 'data/ifc-step', 'data/terrain-source', 'data/road-masses', 'platform/worker-parts', 'analysis/tin-checks'], ({ h, replace }, i18n, cloudColors, tint, ifcStep, source, masses, workerParts, tin) => {
    const { t } = i18n;
    const fmt = (n, d = 1) => i18n.formatNumber(Number(n) || 0, { maximumFractionDigits: d });
    /** @type {Map<string, {way: string, other: string}>} */ const kept = new Map();
    /** The most corners and triangles another dataset's surface is taken with, and the square it is made of when it has none. */
    const MOST = 200000; const MOST_TRIANGLES = 400000; const CELL = 1;

    /** The other surface's height at each corner, in the worker; NaN where it has none. The heights are read by data/road-masses `groundOf`. */
    function dataspatiumTerrainOther(input) {
      var at = /** @type {any} */ (globalThis).dataspatiumGroundOf(input.other);
      return input.points.map(function (p) { var out = new Float64Array(p.length / 3); for (var i = 0; i < out.length; i++) { var z = at(p[i * 3], p[i * 3 + 1]); out[i] = z === null ? NaN : z; } return out; });
    }
    /** @param {Array<{points: ArrayLike<number>}>} terrains @param {Array<{points: ArrayLike<number>, triangles: ArrayLike<number>}>} other @returns {Promise<Float64Array[]>} */
    function heights(terrains, other) {
      const input = { points: terrains.map((x) => Float64Array.from(x.points)), other: other.map((x) => ({ points: Float64Array.from(x.points), triangles: Uint32Array.from(x.triangles) })) };
      return workerParts.compute('terrain-difference', `self.dataspatiumGroundOf = (${masses.groundOf.toString()});\n${dataspatiumTerrainOther.toString()}`, 'dataspatiumTerrainOther', input, input.points.map((p) => p.buffer).concat(input.other.flatMap((x) => [x.points.buffer, x.triangles.buffer])));
    }
    /** terrain-source's answer as flat triangles. @param {any} args */
    function flatOf(args) {
      if (!args.grid) return { points: args.points.flat(), triangles: args.triangles.flat() };
      const { origin, step, rows } = args.grid; const points = []; const triangles = []; const nx = rows[0].length; const at = new Int32Array(nx * rows.length).fill(-1);
      rows.forEach((row, j) => row.forEach((z, i) => { if (z === null) return; at[j * nx + i] = points.length / 3; points.push(origin[0] + i * step, origin[1] + j * step, z); }));
      for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < nx; i++) { const [a, b, c, d] = [at[j * nx + i], at[j * nx + i + 1], at[(j + 1) * nx + i + 1], at[(j + 1) * nx + i]]; if (a >= 0 && b >= 0 && c >= 0) triangles.push(a, b, c); if (a >= 0 && c >= 0 && d >= 0) triangles.push(a, c, d); }
      return { points, triangles };
    }

    /**
     * @param {{handle: () => any, model: () => any, file: () => ({key: string, bytes: () => Promise<Uint8Array|null>}|null), datasets: () => any[], failed: (err: any) => void}} o
     *   file: the model's file as the view shows it
     */
    function create(o) {
      const el = h('div', { class: 'dm-stack-xs', 'data-terrain-color': '' });
      let turn = 0; let busy = false; let said = /** @type {any} */ (null); let read = /** @type {{key: string, terrains: any[]}|null} */ (null);
      const choice = () => { const id = (o.model() || {}).id || ''; let c = kept.get(id); if (!c) { c = { way: 'own', other: '' }; kept.set(id, c); } return c; };
      const any = () => { const hd = o.handle(); const ds = o.model(); return !!(hd && hd.setTerrain && tin.offered(ds)); };
      const others = () => (read && read.terrains.length > 1 ? read.terrains.map((x) => ({ value: 't:' + x.id, label: x.name || '#' + x.id })) : [])
        .concat(source.candidates(o.datasets(), (o.model() || {}).id || null).map((x) => ({ value: 'd:' + x.id, label: x.name })));
      async function terrains() {
        const file = o.file(); if (!file) return [];
        if (!read || read.key !== file.key) { const bytes = await file.bytes(); read = { key: file.key, terrains: bytes ? (await ifcStep.grounds(bytes)).terrains : [] }; }
        return read.terrains;
      }
      /** The surface to compare with, in the model's coordinates, and what to say of it. @param {any[]} own @param {string} which */
      async function surfaceOf(own, which) {
        if (which.startsWith('t:')) return { list: own.filter((x) => 't:' + x.id === which), notes: [] };
        const record = (o.datasets() || []).find((x) => 'd:' + x.id === which); if (!record) return null;
        const place = await D.ensure(['kontrollera'], () => D.require('data/plan-check')).then((m) => m.placeOf(o.model().id));
        const box = [Infinity, Infinity, -Infinity, -Infinity];
        for (const x of own) for (let i = 0; i < x.points.length; i += 3) { box[0] = Math.min(box[0], x.points[i]); box[1] = Math.min(box[1], x.points[i + 1]); box[2] = Math.max(box[2], x.points[i]); box[3] = Math.max(box[3], x.points[i + 1]); }
        const cell = Math.max(CELL, Math.ceil(Math.sqrt((box[2] - box[0] + 4) * (box[3] - box[1] + 4) / (MOST * 0.8))));
        const got = await source.terrainFrom(record, { place, cell, area: [box[0] - 2, box[1] - 2, box[2] + 2, box[3] + 2], most: MOST, mostTriangles: MOST_TRIANGLES });
        return { list: [flatOf(got.args)], notes: got.notes };
      }

      /** Colours the ground as chosen; a newer choice or drawing stops the one at work. */
      async function apply() {
        const hd = o.handle(); const mine = ++turn; const c = Object.assign({}, choice()); const stop = () => mine !== turn || o.handle() !== hd; if (!any()) return;
        said = null; busy = c.way !== 'own'; draw();
        try {
          if (c.way === 'own') { hd.setTerrain(null); return; }
          const all = await terrains(); if (stop()) return;
          if (!all.length) { hd.setTerrain(null); said = { text: t('terraincolor.none') }; return; }
          let list = all; let other; let notes = [];
          if (c.way === 'diff') {
            if (!others().some((x) => x.value === c.other)) { hd.setTerrain(null); said = { text: t(others().length ? 'terraincolor.choose' : 'terraincolor.nothing') }; return; }
            const got = await surfaceOf(all, c.other); if (stop()) return;
            if (!got || !got.list.length) { hd.setTerrain(null); return; }
            list = all.filter((x) => 't:' + x.id !== c.other); other = await heights(list, got.list); notes = got.notes; if (stop()) return;
          }
          const paint = await tint.paintOf(list, c.way, c.way === 'diff' ? tint.DIFF : cloudColors.RAMP, { other, stop });
          if (!paint || stop()) return;
          hd.setTerrain(paint); said = { way: c.way, paint, notes };
        } catch (err) { if (!stop()) { hd.setTerrain(null); if (err && err.key) said = { text: t(err.key, err.params) }; else throw err; } } finally { if (mine === turn) { busy = false; draw(); } }
      }
      const go = () => { apply().catch(o.failed); };
      const swatch = (c) => { const x = h('span', { class: 'dm-legend-swatch' }); x.style.background = `rgb(${c.join(',')})`; return x; };
      function legendOf() {
        if (!said || !said.paint) return null;
        const { way, paint } = said; const row = (colors, text) => h('li', { class: 'dm-small' }, ...colors.map(swatch), h('span', { text }));
        const words = (v) => (way === 'slope' ? fmt(v * 100) + ' %' : (way === 'diff' && v > 0 ? '+' : '') + fmt(v, 2) + ' m');
        // The scale leaves the outermost two per cent out: where the ground goes on past an end, that is said (G690). A slope says it always.
        const most = paint.most || paint.ends; const past = paint.ends && way !== 'slope' ? [paint.ends[0] - most[0] > 0.005, most[1] - paint.ends[1] > 0.005] : [false, false];
        const end = (k) => (past[k] ? t(way === 'diff' ? 'terraincolor.more' : k ? 'terraincolor.higher' : 'terraincolor.lower', { v: words(paint.ends[k]) }) : words(paint.ends[k]));
        return h('ul', { class: 'dm-model-issues-legend dm-row-wrap', 'data-terrain-color-legend': way },
          paint.ends ? row(way === 'diff' ? tint.DIFF : cloudColors.RAMP, t('terraincolor.ends.' + way, { low: end(0), high: end(1) })) : null,
          paint.unknown ? row([tint.NONE], t(way === 'diff' ? 'terraincolor.unknown' : 'terraincolor.upright', { p: fmt(Math.max(0.1, paint.unknown * 100)) })) : null);
      }
      function draw() {
        el.hidden = !any(); if (el.hidden) { replace(el); return; }
        const c = choice(); const list = c.way === 'diff' ? others() : [];
        const sel = /** @type {any} */ (h('dm-select', { label: t('terraincolor.label'), title: t('terraincolor.tip'), 'data-terrain-color-way': '' }));
        sel.options = tint.WAYS.map((w) => ({ value: w, label: t('terraincolor.' + w) })); sel.value = c.way;
        sel.addEventListener('change', () => { c.way = sel.value; go(); });
        const against = list.length ? /** @type {any} */ (h('dm-select', { label: t('terraincolor.other'), 'data-terrain-color-other': '' })) : null;
        if (against) { against.options = [{ value: '', label: t('terraincolor.other.none') }].concat(list); against.value = list.some((x) => x.value === c.other) ? c.other : ''; against.addEventListener('change', () => { c.other = against.value; go(); }); }
        const back = ['[data-terrain-color-way]', '[data-terrain-color-other]'].find((q) => { const x = el.querySelector(q); return x && x.contains(document.activeElement); });
        const small = (text, at = {}) => h('p', { class: 'dm-help dm-xs', ...at, text });
        replace(el, sel, against, legendOf(), busy ? small(t('terraincolor.busy'), { role: 'status' }) : null, said && said.text ? small(said.text, { 'data-terrain-color-said': '' }) : null,
          said && said.paint && said.way === 'diff' ? small(t('terraincolor.corners')) : null, ...((said && said.notes) || []).map((x) => small(t(x.key, x.params))));
        if (back) { const x = /** @type {any} */ (el.querySelector(back)); if (x) x.focus(); }
      }
      return { el, apply, draw, /** Whether the view has ground to colour. */ any, /** A new drawing: its ground begins in its own colours. */ attach: () => { if (choice().way !== 'own') go(); else { turn++; said = null; draw(); } } };
    }
    return { create, heights, flatOf };
  });
})();
