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
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-measure-3d', ['ui/base', 'ui/basic', 'data/measure'], (base, basic, measure) => {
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

    /**
     * The 3D measuring tool of one plan view.
     * @param {any} ctx the mode's context (ui)
     * @param {{handle: () => any, grid: () => any}} api the 3D view's handle and the plan's grid code
     */
    function create(ctx, api) {
      const { ui } = ctx;
      const tx = measure.texts(i18n.formatNumber);
      const st = { mode: '', points: /** @type {any[]} */ ([]), result: /** @type {any} */ (null), busy: false, seq: 0 };
      let el = /** @type {HTMLElement|null} */ (null);
      const planCrs = () => (api.grid ? api.grid() : 3006);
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
            r = { kind: 'point', on: p.on, name: nameOf(p.row), z, ground, allowed: hd.allowedAt(p.local[0], p.local[1]), coords: measure.measure({ kind: 'point', coords: p.ll, planCrs: planCrs() }) };
            hd.setMarks([{ points: [p.local] }]);
          } else if (mode === 'rise') {
            const zs = await heightsOf(pts);
            r = Object.assign({ kind: 'rise', from: zs[0], to: zs[1] }, Number.isFinite(zs[0]) && Number.isFinite(zs[1]) ? measure.rise({ ll: pts[0].ll, z: zs[0] }, { ll: pts[1].ll, z: zs[1] }, planCrs()) : { missing: true });
            hd.setMarks([{ points: pts.map((p) => p.local) }]);
          } else if (mode === 'profile') {
            const line = measure.stations(pts.map((p) => p.ll), 1, { planCrs: planCrs(), max: MAX_ALONG });
            const hs = await hd.heightsAt(line.stations.map((s) => s.ll));
            r = Object.assign({ kind: 'profile', step: line.step, grid: line.grid }, measure.profileOf(line, hs || []) || { missing: true });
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
          return [r.on === 'ground' ? null : { label: t('measure3d.at.' + r.on, { name: r.name }), value: hv(r.z) },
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
          out.push(t('measure3d.level.basis', { step: tx.length(r.step, true) }));
          if (r.level.spread) out.push(t('measure3d.level.spread', { d: m2(Math.abs(r.level.corners - r.level.mean)) }));
        }
        const missing = r.kind === 'profile' ? r.missing === true ? 0 : r.missing : (r.inside ? r.inside.missing : 0) + (r.level ? r.level.missing : 0);
        if (missing) out.push(t('measure3d.missing', { n: missing }));
        out.push(t('measure3d.basis'));
        return out;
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
        if (!ready()) parts.push(h('p', { class: 'dm-help dm-small', 'data-measure3d-terrain': '', text: t('measure3d.terrain.first') }));
        else if (st.busy) parts.push(h('p', { class: 'dm-help dm-small', 'data-measure3d-busy': '', text: t('measure3d.busy') }));
        else if (st.result) {
          const kv = /** @type {any} */ (h('dm-kv', { 'data-measure3d-result': st.result.kind }));
          kv.items = rows(st.result);
          if (st.result.kind === 'building') parts.push(h('p', { class: 'dm-label', text: t('measure3d.building.title', { name: st.result.name }) }));
          parts.push(kv, ...notes(st.result).map((n, i) => h('p', { class: 'dm-help dm-small', 'data-measure3d-note': String(i), text: n })),
            h('div', { class: 'dm-row-wrap' },
              basic.button({ label: t('common.copy'), icon: 'copy', size: 'sm', title: t('measure.copy.hint'), 'data-measure3d-copy': '', onClick: copy }),
              basic.button({ label: t('measure.clear'), icon: 'x', size: 'sm', title: t('measure.clear.hint'), 'data-measure3d-clear': '', onClick: clear })));
        } else if (def) {
          parts.push(h('p', { class: 'dm-help dm-small', 'data-measure3d-hint': '', text: t('measure3d.mode.' + def.id + '.hint') }));
          if (!def.clicks && st.points.length) {
            parts.push(h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help dm-small', 'data-measure3d-count': String(st.points.length), text: t('measure3d.points', { n: st.points.length }) }),
              basic.button({ label: t('measure3d.done'), icon: 'check', size: 'sm', variant: 'primary', title: t('measure3d.done.hint'), 'data-measure3d-done': '', disabled: st.points.length < def.least, onClick: () => compute() })));
          }
        } else parts.push(h('p', { class: 'dm-help dm-small', 'data-measure3d-hint': '', text: t('measure3d.start') }));
        out.replaceChildren(...parts);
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
      }
      /** The clicks back to choosing areas. */
      function stopTools() { const hd = api.handle(); if (hd) hd.measure(null); }
      /** Stop measuring: the result and what is drawn stay. */
      function stop() { stopTools(); st.mode = ''; render(); }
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
          label: t('measure3d.mode.' + m.id), icon: m.icon, size: 'sm', 'aria-pressed': st.mode === m.id ? 'true' : 'false', title: t('measure3d.mode.' + m.id + '.hint'), 'data-measure3d-mode': m.id,
          disabled: !on, onClick: () => (st.mode === m.id ? stop() : start(m.id)),
        })));
        const list = hd && hd.buildings ? hd.buildings() : [];
        const buildings = list.length ? h('div', { class: 'dm-row-wrap', 'data-measure3d-buildings': '' }, list.map((b, i) => basic.button({
          label: t('measure3d.building', { name: b.name || t('measure3d.building.unnamed') }), icon: 'building-2', size: 'sm', variant: 'ghost', title: t('measure3d.building.hint'),
          'data-measure3d-building': String(i), disabled: !on, onClick: () => building(b) }))) : null;
        el.replaceChildren(modes, buildings || '', h('div', { class: 'dm-stack-sm', 'data-measure3d-out': '' }));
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

      return { block, start, stop, clear, escape, viewDrawn, destroy, compute, building, text, get mode() { return st.mode; }, get result() { return st.result; }, get busy() { return st.busy; } };
    }

    return { create, MODES, MAX_ALONG, MAX_INSIDE };
  });
})();
