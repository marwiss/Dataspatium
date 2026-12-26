// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Mät* in the plan's 3D view (PLAN 30 a, M3): a point's height with the plan's highest heights there, the rise between two points
 * (height difference, distance on the plan and in space, slope), the ground's profile along a line, and the heights in an area with
 * the ground's mean level along its edge; for each building checked against the plan, the ground's mean level beside it. Points are
 * clicked in the 3D view (viz/plan-3d pointAt), on the ground, a volume or a building. The heights are the terrain model's at the
 * points themselves (the same source as the ground, read on the person's press of *Mark ur höjdmodellen*), so the tools wait for it;
 * a point on a volume or a building has the height of the place clicked. The numbers come from the measuring kernel (data/measure),
 * and each result says what it rests on and what a person must judge: the terrain model is the ground as it is, not the finished
 * ground after building, and pits, ramps and stairs beside a facade are not told apart.
 *
 * PLAN 9 b: a click near a corner or an edge of a volume or a building is drawn to it (viz/plan-3d snapOf; Alt measures where the
 * click is), and the point's line says so. The profile is drawn as a line over the distance, with the height under the pointer, and
 * *Spara som datamängd och diagram* saves it as viz/profile does a profile along a line: a derived dataset (linje, avstand_m,
 * hojd_m, ost, nord in SWEREF 99 TM) and a saved line chart over it, which opens in Visualisera.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-measure-3d', ['ui/base', 'ui/basic', 'data/measure', 'viz/profile', 'data/geo'], (base, basic, measure, profile, geo) => {
    const { h, t, i18n } = base;
    /** The modes in their order, with the clicks each needs before it measures (0: as many as the person likes, then Klar). */
    const MODES = [
      { id: 'point', icon: 'map-pin', clicks: 1 },
      { id: 'rise', icon: 'trending-up', clicks: 2 },
      { id: 'profile', icon: 'chart-line', clicks: 0, least: 2 },
      { id: 'area', icon: 'square-dashed', clicks: 0, least: 3 },
    ];
    /** At most this many points are read along a line or round an edge, and inside an area. */
    const MAX_ALONG = 300;
    const MAX_INSIDE = 400;
    /** The profile's picture: its size in the SVG's own units, and the margin round the line. */
    const CHART_W = 300;
    const CHART_H = 110;
    const CHART_PAD = 6;
    const SVG = 'http://www.w3.org/2000/svg';

    /**
     * The 3D measuring tool of one plan view.
     * @param {any} ctx the mode's context (ui)
     * @param {{handle: () => any, grid: () => any, name?: () => string, origin?: () => string[], source?: () => {own: boolean, name: string}, changed?: () => void, hintLine?: boolean}} api the 3D view's handle, the plan's
     *   grid code and its name (`source`: whether the ground is read from a terrain of the workspace, as for a plan of another country, and
     *   that terrain's name), what hears that measuring started, stopped or moved a step, and whether the view's hint line says what to do next
     */
    function create(ctx, api) {
      const { ui } = ctx;
      const tx = measure.texts(i18n.formatNumber);
      const st = { mode: '', points: /** @type {any[]} */ ([]), result: /** @type {any} */ (null), busy: false, seq: 0 };
      let el = /** @type {HTMLElement|null} */ (null);
      const planCrs = () => (api.grid ? api.grid() : 3006);
      /** The ground's source: its name, its height system and the Swedish rule are said only where they hold (G653). */
      const source = () => (api.source ? api.source() : { own: false, name: '' });
      const said = (key, more = {}) => { const from = source(); return t(from.own ? key + '.own' : key, Object.assign({ name: from.name, crs: geo.crsText(planCrs()) }, more)); };
      const m2 = (v) => i18n.formatNumber(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' m';
      const signed = (v) => i18n.formatNumber(v, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' }) + ' m';
      const one = (v) => i18n.formatNumber(v, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      const ready = () => { const hd = api.handle(); return !!hd && hd.base !== null; };

      /** A point's height over the height system's zero: the terrain model's on the ground, else the place clicked. */
      async function heightsOf(points) {
        const hd = api.handle();
        const onGround = points.map((p) => p.on === 'ground');
        const got = onGround.some(Boolean) ? await hd.heightsAt(points.filter((_p, i) => onGround[i]).map((p) => p.ll)) : [];
        let k = 0;
        return points.map((p, i) => (onGround[i] ? (got ? got[k++] : null) : hd.base + p.local[2]));
      }
      /** The scene's place of a point in degrees at a height over the system's zero. */
      const toScene = (ll, z) => { const hd = api.handle(); const p = hd.grid.toLocal(ll); return [p[0], p[1], Number.isFinite(z) ? z - hd.base : hd.groundAt(p[0], p[1])]; };
      const nameOf = (row) => (row ? String(row.beteckning || row.formulering || row.objektid || '') : '');

      /** Measure what the points clicked give, in the mode at work. */
      async function compute() {
        const hd = api.handle();
        const pts = st.points.slice(); const mode = st.mode; const my = ++st.seq;
        st.busy = true; showResult();
        try {
          let r = null;
          if (mode === 'point') {
            const p = pts[0];
            const [z] = await heightsOf([p]);
            const ground = p.on === 'ground' ? z : (await hd.heightsAt([p.ll]) || [null])[0];
            r = { kind: 'point', on: p.on, snap: p.snap || null, name: nameOf(p.row), z, ground, allowed: hd.allowedAt(p.local[0], p.local[1]), coords: measure.measure({ kind: 'point', coords: p.ll, planCrs: planCrs() }) };
            hd.setMarks([{ points: [p.local] }]);
          } else if (mode === 'rise') {
            const zs = await heightsOf(pts);
            r = Object.assign({ kind: 'rise', from: zs[0], to: zs[1] }, Number.isFinite(zs[0]) && Number.isFinite(zs[1]) ? measure.rise({ ll: pts[0].ll, z: zs[0] }, { ll: pts[1].ll, z: zs[1] }, planCrs()) : { missing: true });
            hd.setMarks([{ points: pts.map((p) => p.local) }]);
          } else if (mode === 'profile') {
            const line = measure.stations(pts.map((p) => p.ll), 1, { planCrs: planCrs(), max: MAX_ALONG });
            const hs = await hd.heightsAt(line.stations.map((s) => s.ll));
            r = Object.assign({ kind: 'profile', step: line.step, grid: line.grid, stations: line.stations.map((s, i) => ({ at: s.at, ll: s.ll, z: hs && Number.isFinite(hs[i]) ? hs[i] : null })) },
              measure.profileOf(line, hs || []) || { missing: true });
            hd.setMarks([{ points: line.stations.map((s, i) => toScene(s.ll, hs ? hs[i] : null)) }]);
          } else if (mode === 'area') {
            r = await areaOf(pts.map((p) => p.ll), '');
            hd.setMarks([{ points: pts.map((p) => p.local), closed: true }]);
          }
          if (my !== st.seq) return;
          st.result = r;
        } catch (err) {
          D.log('plan-measure-3d', err);
          if (my === st.seq) ui.toast.show(String((err && err.message) || err), { kind: 'error' });
        } finally { if (my === st.seq) { st.busy = false; showResult(); } }
      }
      /** The heights in an area and the ground's mean level along its edge. @param {number[][]} ring [lon, lat] @param {string} name */
      async function areaOf(ring, name) {
        const hd = api.handle();
        const inside = measure.pointsInside([ring.concat([ring[0]])], MAX_INSIDE, planCrs());
        const edge = measure.stations(ring, 1, { ring: true, planCrs: planCrs(), max: MAX_ALONG });
        const hs = await hd.heightsAt(inside.points.concat(edge.stations.map((s) => s.ll))) || [];
        const n = inside.points.length;
        return { kind: 'area', name, area: measure.measure({ kind: 'area', coords: [ring.concat([ring[0]])], planCrs: planCrs() }), spacing: inside.spacing, step: edge.step,
          inside: measure.heightStats(hs.slice(0, n)), level: measure.levelOf(edge, hs.slice(n)), grid: edge.grid };
      }
      /** The ground's mean level beside a building checked against the plan. @param {{name: string, ring: number[][]}} b */
      async function building(b) {
        stopTools();
        const ring = b.ring.slice(0, b.ring.length > 1 && b.ring[0][0] === b.ring[b.ring.length - 1][0] && b.ring[0][1] === b.ring[b.ring.length - 1][1] ? -1 : undefined);
        const my = ++st.seq;
        st.mode = ''; st.points = []; st.busy = true; render();
        try {
          const r = await areaOf(ring, b.name || t('measure3d.building.unnamed'));
          if (my !== st.seq) return;
          r.kind = 'building';
          st.result = r;
          api.handle().setMarks([{ points: ring.map((ll) => toScene(ll, null)), closed: true }]);
        } catch (err) {
          D.log('plan-measure-3d', err);
          if (my === st.seq) ui.toast.show(String((err && err.message) || err), { kind: 'error' });
        } finally { if (my === st.seq) { st.busy = false; showResult(); } }
      }

      /** The result's rows as label and value. @param {any} r @returns {{label: string, value: string}[]} */
      function rows(r) {
        if (!r) return [];
        const hv = (v) => (Number.isFinite(v) ? m2(v) : t('measure3d.none'));
        if (r.kind === 'point') {
          const sys = r.coords.planLabel;
          return [r.on === 'ground' ? null : { label: t('measure3d.at.' + r.on + (r.snap ? '.' + r.snap : ''), { name: r.name }), value: hv(r.z) },
            { label: t('measure3d.ground'), value: hv(r.ground) },
            ...r.allowed.map((a) => ({ label: t('measure3d.allowed', { name: nameOf(a.row) }),
              value: a.height !== null && a.top !== null ? t('measure3d.allowed.both', { height: m2(a.height), top: m2(a.top) }) : a.top !== null ? m2(a.top) : m2(a.height) })),
            { label: t('measure.north', { system: sys }), value: tx.coord(r.coords.plan[1]) }, { label: t('measure.east', { system: sys }), value: tx.coord(r.coords.plan[0]) }].filter(Boolean);
        }
        if (r.kind === 'rise') {
          if (r.missing) return [{ label: t('measure3d.vertical'), value: t('measure3d.none') }];
          return [{ label: t('measure3d.vertical'), value: signed(r.vertical) }, { label: t('measure3d.horizontal'), value: tx.length(r.horizontal, true) },
            { label: t('measure3d.distance'), value: tx.length(r.distance, true) },
            r.slope === null ? null : { label: t('measure3d.slope'), value: t('measure3d.slope.value', { percent: one(r.slope), degrees: one(r.degrees) }) },
            { label: t('measure3d.heights'), value: `${m2(r.from)} → ${m2(r.to)}` }].filter(Boolean);
        }
        if (r.kind === 'profile') {
          if (r.missing) return [{ label: t('measure3d.length'), value: t('measure3d.none') }];
          return [{ label: t('measure3d.length'), value: tx.length(r.length, true) }, { label: t('measure3d.start.height'), value: hv(r.start) }, { label: t('measure3d.end'), value: hv(r.end) },
            { label: t('measure3d.min'), value: m2(r.min) }, { label: t('measure3d.max'), value: m2(r.max) },
            { label: t('measure3d.climb'), value: m2(r.climb) }, { label: t('measure3d.fall'), value: m2(r.fall) },
            { label: t('measure3d.steepest'), value: t('measure3d.steepest.value', { percent: one(Math.abs(r.steepest)), at: tx.length(r.steepestAt) }) }];
        }
        if (r.kind === 'area' || r.kind === 'building') {
          const out = [r.area ? { label: t('measure.area'), value: tx.area(r.area.area) } : null];
          if (r.inside) out.push({ label: t('measure3d.min'), value: m2(r.inside.min) }, { label: t('measure3d.max'), value: m2(r.inside.max) }, { label: t('measure3d.mean'), value: m2(r.inside.mean) });
          if (r.level) out.push({ label: t('measure3d.level'), value: m2(r.level.mean) }, r.level.corners === null ? null : { label: t('measure3d.corners'), value: m2(r.level.corners) });
          if (!r.inside && !r.level) out.push({ label: t('measure3d.mean'), value: t('measure3d.none') });
          return out.filter(Boolean);
        }
        return [];
      }
      /** What a result rests on, and what a person must judge. @param {any} r @returns {string[]} */
      function notes(r) {
        if (!r) return [];
        const out = [];
        if (r.kind === 'profile' && !r.missing) out.push(t('measure3d.profile.basis', { step: tx.length(r.step, true), n: r.n }));
        if ((r.kind === 'area' || r.kind === 'building') && r.level) {
          out.push(said('measure3d.level.basis', { step: tx.length(r.step, true) }));
          if (r.level.spread) out.push(t('measure3d.level.spread', { d: m2(Math.abs(r.level.corners - r.level.mean)) }));
        }
        const missing = r.kind === 'profile' ? r.missing === true ? 0 : r.missing : (r.inside ? r.inside.missing : 0) + (r.level ? r.level.missing : 0);
        if (missing) out.push(t('measure3d.missing', { n: missing }));
        out.push(said('measure3d.basis'));
        return out;
      }
      /**
       * The profile as a line over the distance (PLAN 9 b): the heights known, the lowest and highest at the left, and the distance and
       * height under the pointer below it. Null with fewer than two heights. @param {any} r @returns {HTMLElement|null}
       */
      function chartOf(r) {
        const pts = (r.points || []).filter((p) => Number.isFinite(p.z));
        if (pts.length < 2) return null;
        const len = r.length || pts[pts.length - 1].at || 1;
        const lo = r.min; const hi = r.max > r.min ? r.max : r.min + 1;
        const X = (at) => CHART_PAD + (at / len) * (CHART_W - 2 * CHART_PAD);
        const Y = (z) => CHART_H - CHART_PAD - ((z - lo) / (hi - lo)) * (CHART_H - 2 * CHART_PAD);
        const el = (name, attrs) => { const e = document.createElementNS(SVG, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); return e; };
        const svg = el('svg', { viewBox: `0 0 ${CHART_W} ${CHART_H}`, class: 'dm-measure3d-chart', role: 'img', 'data-measure3d-chart': String(pts.length),
          'aria-label': t('measure3d.chart.label', { length: tx.length(len, true), min: m2(r.min), max: m2(r.max) }) });
        svg.append(el('line', { x1: CHART_PAD, y1: CHART_H - CHART_PAD, x2: CHART_W - CHART_PAD, y2: CHART_H - CHART_PAD, class: 'dm-measure3d-axis' }),
          el('polyline', { points: pts.map((p) => `${X(p.at).toFixed(2)},${Y(p.z).toFixed(2)}`).join(' '), class: 'dm-measure3d-line' }));
        const cursor = el('line', { x1: 0, y1: CHART_PAD, x2: 0, y2: CHART_H - CHART_PAD, class: 'dm-measure3d-cursor', visibility: 'hidden' });
        const dot = el('circle', { r: 3, class: 'dm-measure3d-dot', visibility: 'hidden' });
        svg.append(cursor, dot);
        const at = h('p', { class: 'dm-help dm-small', 'data-measure3d-chart-at': '', text: t('measure3d.chart.hint') });
        const show = (ev) => {
          const box = svg.getBoundingClientRect();
          const u = ((ev.clientX - box.left) / (box.width || 1)) * CHART_W;
          const want = ((u - CHART_PAD) / (CHART_W - 2 * CHART_PAD)) * len;
          let p = pts[0];
          for (const q of pts) if (Math.abs(q.at - want) < Math.abs(p.at - want)) p = q;
          for (const k of ['x1', 'x2']) cursor.setAttribute(k, X(p.at).toFixed(2));
          dot.setAttribute('cx', X(p.at).toFixed(2)); dot.setAttribute('cy', Y(p.z).toFixed(2));
          cursor.setAttribute('visibility', 'visible'); dot.setAttribute('visibility', 'visible');
          at.textContent = t('measure3d.chart.at', { at: tx.length(p.at, true), z: m2(p.z) });
        };
        svg.addEventListener('pointermove', show);
        svg.addEventListener('pointerleave', () => { cursor.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); at.textContent = t('measure3d.chart.hint'); });
        const wrap = h('div', { class: 'dm-stack-sm' });
        wrap.append(svg, at);
        return wrap;
      }
      /**
       * *Spara som datamängd och diagram* (PLAN 9 b): the profile's points as a derived dataset and a saved line chart (viz/profile),
       * the chart opened in Visualisera from the message. Points without a height keep an empty height. @returns {Promise<any>}
       */
      async function saveProfile() {
        const r = st.result;
        if (!r || r.kind !== 'profile' || r.missing === true || !r.stations) return null;
        const name = t('measure3d.profile.name', { name: (api.name && api.name()) || t('measure3d.title') });
        const line = t('measure3d.profile.line');
        const rows = r.stations.map((s) => { const p = measure.toPlanGrid(s.ll, source().own ? planCrs() : 3006); return [line, s.at, s.z, p[0], p[1]]; });
        try {
          const made = await profile.save(name, rows, { measured: '3d', step: r.step, fetchedAt: new Date().toISOString(), read: api.origin ? api.origin() : [] }, 1, source().own ? t('profile.axis.height.own') : undefined);
          const msg = t('measure3d.profile.saved', { name: made.dataset.name, n: rows.length });
          const { shell, store } = ctx;
          if (shell && shell.log) shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok', action: shell && store ? { label: t('measure3d.profile.open'), onClick: () => { store.set({ selectedId: made.dataset.id, openChartId: made.chart.id }); shell.activate('visualisera'); } } : undefined });
          return made;
        } catch (err) {
          D.log('plan-measure-3d', err);
          ui.toast.show(String((err && err.message) || err), { kind: 'error' });
          return null;
        }
      }
      /** The result as text, a row per line and the notes last. */
      function text() { return rows(st.result).map((r) => `${r.label}: ${r.value}`).concat(notes(st.result)).join('\n'); }
      async function copy() {
        try { await navigator.clipboard.writeText(text()); ui.toast.show(t('measure.copied'), { kind: 'ok' }); } catch (_e) { ui.toast.show(text(), { timeout: 9000 }); }
      }

      /** The block's lower part: the hint, the clicks so far, or the result. */
      function showResult() {
        if (!el) return;
        const out = el.querySelector('[data-measure3d-out]');
        if (!out) return;
        const def = MODES.find((m) => m.id === st.mode);
        const parts = [];
        if (!ready()) parts.push(h('p', { class: 'dm-help dm-small', 'data-measure3d-terrain': '', text: said('measure3d.terrain.first') }));
        else if (st.busy) parts.push(h('p', { class: 'dm-help dm-small', 'data-measure3d-busy': '', text: t('measure3d.busy') }));
        else if (st.result) {
          const kv = /** @type {any} */ (h('dm-kv', { 'data-measure3d-result': st.result.kind }));
          kv.items = rows(st.result);
          if (st.result.kind === 'building') parts.push(h('p', { class: 'dm-label', text: t('measure3d.building.title', { name: st.result.name }) }));
          const chart = st.result.kind === 'profile' && !st.result.missing ? chartOf(st.result) : null;
          parts.push(kv, chart || '', ...notes(st.result).map((n, i) => h('p', { class: 'dm-help dm-small', 'data-measure3d-note': String(i), text: n })),
            h('div', { class: 'dm-row-wrap' },
              chart ? basic.button({ label: t('measure3d.profile.save'), icon: 'table', size: 'sm', title: said('measure3d.profile.save.hint'), 'data-measure3d-save': '', onClick: () => saveProfile() }) : '',
              basic.button({ label: t('common.copy'), icon: 'copy', size: 'sm', title: t('measure.copy.hint'), 'data-measure3d-copy': '', onClick: copy }),
              basic.button({ label: t('measure.clear'), icon: 'x', size: 'sm', title: t('measure.clear.hint'), 'data-measure3d-clear': '', onClick: clear })));
        } else if (def) {
          // In a view with a hint line, what to do next stands there (`hint`).
          if (!api.hintLine) parts.push(h('p', { class: 'dm-help dm-small', 'data-measure3d-hint': '', text: t('measure3d.mode.' + def.id + '.hint') }),
            h('p', { class: 'dm-help dm-xs', 'data-measure3d-snap': '', text: t('measure3d.snap.hint') }));
          if (!def.clicks && st.points.length) {
            const last = st.points[st.points.length - 1];
            parts.push(h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help dm-small', 'data-measure3d-count': String(st.points.length), text: t('measure3d.points', { n: st.points.length }) + (last && last.snap ? ' · ' + t('measure3d.snapped.' + last.snap) : '') }),
              basic.button({ label: t('measure3d.done'), icon: 'check', size: 'sm', variant: 'primary', title: t('measure3d.done.hint'), 'data-measure3d-done': '', disabled: st.points.length < def.least, onClick: () => compute() })));
          }
        } else if (!api.hintLine) parts.push(h('p', { class: 'dm-help dm-small', 'data-measure3d-hint': '', text: t('measure3d.start') }));
        base.replace(out, ...parts);
        if (api.changed) api.changed();
      }
      /** What to do next while measuring: the mode's step and the snapping, or how to start. @returns {string} */
      function hint() {
        const def = MODES.find((m) => m.id === st.mode);
        return def ? t('measure3d.mode.' + def.id + '.hint') + ' ' + t('measure3d.snap.hint') : t('measure3d.start');
      }
      /** A click in the 3D view while a mode is at work. @param {any} pt */
      function onPoint(pt) {
        const def = MODES.find((m) => m.id === st.mode);
        if (!def || st.busy) return;
        if (st.result) { st.result = null; st.points = []; }
        st.points.push(pt);
        const hd = api.handle();
        hd.setMarks([{ points: st.points.map((p) => p.local), closed: st.mode === 'area' && st.points.length > 2 }]);
        if (def.clicks && st.points.length >= def.clicks) compute();
        else showResult();
      }
      /** Start a mode: the view's clicks measure instead of choosing. @param {string} mode */
      function start(mode) {
        const hd = api.handle();
        if (!hd || !ready()) return;
        st.seq++; st.mode = mode; st.points = []; st.result = null; st.busy = false;
        hd.setMarks([]);
        hd.measure(onPoint);
        render();
        if (api.changed) api.changed();
      }
      /** The clicks back to choosing areas. */
      function stopTools() { const hd = api.handle(); if (hd) hd.measure(null); }
      /** Stop measuring: the result and what is drawn stay. */
      function stop() { stopTools(); st.mode = ''; render(); if (api.changed) api.changed(); }
      /** *Rensa*: the points, the result and what is drawn away; the mode stays. */
      function clear() { st.seq++; st.points = []; st.result = null; st.busy = false; const hd = api.handle(); if (hd) hd.setMarks([]); showResult(); }
      /** Esc: the last point, then the mode; false when nothing was at work. */
      function escape() {
        if (st.points.length && !st.result) { st.points.pop(); const hd = api.handle(); if (hd) hd.setMarks([{ points: st.points.map((p) => p.local) }]); showResult(); return true; }
        if (st.mode) { stop(); return true; }
        return false;
      }

      /** The modes' buttons, the buildings' and the result, built again in place. */
      function render() {
        if (!el) return;
        const hd = api.handle();
        const on = ready();
        const modes = h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': t('measure3d.title') }, MODES.map((m) => basic.button({
          label: t('measure3d.mode.' + m.id), icon: m.icon, size: 'sm', pressed: String(st.mode === m.id), title: t('measure3d.mode.' + m.id + '.hint'), 'data-measure3d-mode': m.id,
          disabled: !on, onClick: () => (st.mode === m.id ? stop() : start(m.id)),
        })));
        const list = hd && hd.buildings ? hd.buildings() : [];
        const buildings = list.length ? h('div', { class: 'dm-row-wrap', 'data-measure3d-buildings': '' }, list.map((b, i) => basic.button({
          label: t('measure3d.building', { name: b.name || t('measure3d.building.unnamed') }), icon: 'building-2', size: 'sm', variant: 'ghost', title: said('measure3d.building.hint'),
          'data-measure3d-building': String(i), disabled: !on, onClick: () => building(b) }))) : null;
        base.replace(el, modes, buildings, h('div', { class: 'dm-stack-sm', 'data-measure3d-out': '' }));
        showResult();
      }
      /** The block for the inspector, the same element each time the inspector is built. @returns {HTMLElement} */
      function block() {
        if (!el) { el = h('div', { class: 'dm-stack-sm', 'data-plan-measure-3d': '' }); render(); }
        return el;
      }
      /** A new 3D view, or the terrain read: what was measured is gone, and the tools follow the terrain. */
      function viewDrawn() { stopTools(); st.seq++; st.mode = ''; st.points = []; st.result = null; st.busy = false; render(); }
      function destroy() { stopTools(); el = null; }

      return { block, start, stop, clear, escape, viewDrawn, destroy, compute, building, text, saveProfile, hint, get mode() { return st.mode; }, get result() { return st.result; }, get busy() { return st.busy; } };
    }

    return { create, MODES, MAX_ALONG, MAX_INSIDE };
  });
})();
