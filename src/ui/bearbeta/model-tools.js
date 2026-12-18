// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Modelling with the mouse in the 3D view of an IFC model (AD, B-107), or on a storey in plan (viz/ol-storey, phase 2 a): create
 * walls, move, copy, turn and mirror elements (the marked ones, when the one clicked is among them; fas 4), drag a wall's end in plan,
 * split, merge, flip, align and extend walls and put footings under them (K1, PLAN.md item 15 b) and delete one, with snapping to the grid, to the points already drawn, to the corners of the
 * element under the pointer in 3D and in plan to the ends, crossings and middles of the axes and outlines, the foot of a
 * perpendicular and a point on a line (phase 2 c), and Shift to keep a line at a multiple of 45°. Every click becomes a step of the same change set the AI fills (ai/write-tools: create_wall,
 * transform_elements, copy_elements, rotate_elements, mirror_elements, edit_element, split_wall, merge_walls, align_walls, extend_walls, create_footings, delete_elements), shown, previewed, approved or proposed in the panel Ändra med AI, so a change made by hand
 * and one made by the AI are the same thing in the model, in the recipe and on the server.
 *
 * Coordinates: the 3D view gives a ray in the model's own coordinates (viz/model-draw `rayIfc`); it meets the storey's plane at
 * the storey's height, and the point is turned into the storey's plane (its origin and the angle of its X axis, data/ifc-step's
 * `frame`), where the write tools take x and y.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/model-tools', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, i18n, replace } = base;
    /** The tools, in the order of their buttons. */
    const TOOLS = ['wall', 'slab', 'door', 'window', 'move', 'copy', 'rotate', 'mirror', 'ends', 'split', 'merge', 'flip', 'align', 'extend', 'footing', 'delete', 'measure'];
    /** The wall tools (K1, PLAN.md item 15 b): they take walls by clicks, and Dela then a point on the wall. */
    const WALLS = ['split', 'merge', 'flip', 'align', 'extend', 'footing'];
    /** The tools that take elements and then points (fas 4): pick, then the points of the move, the copy, the turn or the line. */
    const TRANSFORMS = ['move', 'copy', 'rotate', 'mirror'];
    /** The tools whose points snap and can be given exactly once an element is picked (or straight away). */
    const POINTED = ['wall', 'slab', 'measure', 'move', 'copy', 'rotate', 'mirror', 'ends', 'split'];
    /** Each tool's icon, from the app's icon bundle. */
    const ICONS = { wall: 'ruler', slab: 'square-dashed', door: 'panel-left', window: 'square', move: 'arrow-right-left', copy: 'copy', rotate: 'rotate-cw', mirror: 'align-center-vertical', ends: 'grip-vertical', split: 'scissors', merge: 'combine', flip: 'arrow-up-down', align: 'columns-3', extend: 'arrow-up', footing: 'rows-3', delete: 'trash-2', measure: 'scan-line' };
    /** A door's and a window's size and sill to start from, in metres (the write tools' defaults for a door). */
    const OPENINGS = { door: { width: 0.9, height: 2.1, sill: 0 }, window: { width: 1.2, height: 1.2, sill: 0.9 } };
    /** The tools that create an element, and the IFC class each creates (phase 2 g): Klassifikation goes on that element. */
    const CLASSES = { wall: 'IfcWall', slab: 'IfcSlab', door: 'IfcDoor', window: 'IfcWindow' };
    /** The statuses of renovation in IFC's common sets (Pset_*Common.Status): the catalogue's, through the write tools. */
    const statuses = () => (D.has('ai/write-tools') ? D.require('ai/write-tools').STATUSES : []);
    /** How near (metres) a point must be to snap to a point drawn or a corner of an element. */
    const REACH = 0.25;
    /** The grid steps to choose from, in metres. */
    const GRIDS = [0.05, 0.1, 0.5, 1];

    /** The storey's plane: its origin in the world and the angle of its X axis; a storey without one lies at its elevation. */
    function frameOf(storey) {
      const f = storey && storey.frame;
      if (f && Array.isArray(f.origin) && f.origin.length === 3) return { origin: f.origin.map(Number), angle: Number(f.angle) || 0 };
      return { origin: [0, 0, storey && Number.isFinite(storey.elevation) ? storey.elevation : 0], angle: 0 };
    }
    /** A point of the world [x, y, z] in a storey's plane [x, y]. */
    function toStorey(frame, p) {
      const dx = p[0] - frame.origin[0]; const dy = p[1] - frame.origin[1];
      const cos = Math.cos(frame.angle); const sin = Math.sin(frame.angle);
      return [cos * dx + sin * dy, -sin * dx + cos * dy];
    }
    /** A point of a storey's plane [x, y] in the world [x, y, z], at z metres above the storey. */
    function fromStorey(frame, q, z = 0) {
      const cos = Math.cos(frame.angle); const sin = Math.sin(frame.angle);
      return [frame.origin[0] + cos * q[0] - sin * q[1], frame.origin[1] + sin * q[0] + cos * q[1], frame.origin[2] + z];
    }
    /** Where a ray {origin, direction} meets the horizontal plane at height z; null when it runs along it or away from it. */
    function onPlane(ray, z) {
      const dz = ray.direction[2];
      if (!ray || Math.abs(dz) < 1e-9) return null;
      const k = (z - ray.origin[2]) / dz;
      if (!(k > 0)) return null;
      return [ray.origin[0] + k * ray.direction[0], ray.origin[1] + k * ray.direction[1], z];
    }
    const round = (v, step) => Math.round(v / step) * step;
    /** A number written with a decimal comma or point and spaces between the thousands; NaN when it is none. */
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return x && /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(x) ? Number(x) : NaN; };
    const tidy = (v) => Math.round(v * 1e6) / 1e6;
    /**
     * The angle (degrees, counter-clockwise, in (-180, 180], to a hundredth) that turns the line from a centre through one point to
     * the line through another (Vrid, fas 4); 0 when either point is the centre. @param {number[]} c @param {number[]} a @param {number[]} b
     */
    function turnOf(c, a, b) {
      if ((a[0] === c[0] && a[1] === c[1]) || (b[0] === c[0] && b[1] === c[1])) return 0;
      let d = (Math.atan2(b[1] - c[1], b[0] - c[0]) - Math.atan2(a[1] - c[1], a[0] - c[0])) * 180 / Math.PI;
      while (d <= -180) d += 360;
      while (d > 180) d -= 360;
      return Math.round(d * 100) / 100;
    }
    /** The order the targets of the plan view win in (viz/ol-storey `snapNear`): an end, a crossing, a middle, a foot, on a line. */
    const RANK = { end: 0, cross: 1, mid: 2, perp: 3, on: 4 };
    /** The targets that win over the 45° Shift keeps: the points themselves, not the points found along a line. */
    const FIRM = new Set(['end', 'cross', 'mid']);
    /**
     * Where a point of a storey's plane snaps: to a point near it (drawn, or a corner of an element), else to a target the plan
     * gives (an end, a crossing, a middle, the foot of a perpendicular, a point on a line; with Shift only the first three), else,
     * with `from` and `ortho`, along a multiple of 45° from `from` at a length on the grid, else to the grid.
     * @param {number[]} q @param {{grid: number, points?: number[][], targets?: Array<{at: number[], kind: string}>, from?: number[]|null, ortho?: boolean}} o
     * @returns {{at: number[], kind: string}}
     */
    function snap(q, o) {
      let best = REACH * REACH; let near = null;
      for (const p of o.points || []) { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d <= best) { best = d; near = p; } }
      if (near) return { at: [tidy(near[0]), tidy(near[1])], kind: 'point' };
      const dist = (p) => Math.hypot(p[0] - q[0], p[1] - q[1]);
      const targets = (o.targets || []).filter((x) => x && RANK[x.kind] !== undefined && dist(x.at) <= REACH && (!(o.from && o.ortho) || FIRM.has(x.kind)))
        .sort((a, b) => RANK[a.kind] - RANK[b.kind] || dist(a.at) - dist(b.at));
      if (targets.length) return { at: [tidy(targets[0].at[0]), tidy(targets[0].at[1])], kind: targets[0].kind };
      const grid = o.grid > 0 ? o.grid : 0.1;
      if (o.from && o.ortho) {
        const dx = q[0] - o.from[0]; const dy = q[1] - o.from[1];
        const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const length = round(Math.hypot(dx, dy), grid);
        return { at: [tidy(o.from[0] + length * Math.cos(angle)), tidy(o.from[1] + length * Math.sin(angle))], kind: 'angle' };
      }
      return { at: [tidy(round(q[0], grid)), tidy(round(q[1], grid))], kind: 'grid' };
    }

    /**
     * The modelling tools for one model view, in a bar over the AI panel.
     * @param {{handle: () => any, storeys: () => any[], add: (name: string, args: any) => any, onChange?: () => void, onStorey?: (name: string) => void, types?: () => Array<{ref: string, kind: string, name: string|null, width?: number|null}>, datasetId?: () => string|null, marked?: () => Array<number|string>, onFetch?: () => void}} options
     *   handle: the view's handle now (viz/model-draw in 3D, viz/ol-storey in plan), storeys: the model's storeys, add: puts a step in
     *   the change set and answers write-tools' result, onStorey: the storey chosen in the bar (the plan view follows it), types: the
     *   types the change set defines, as {ref, kind, name, width} (Typ offers those of the tool's kind)
     */
    function create(options) {
      const s = { tool: '', storey: '', grid: 0.1, snapped: '', outline: /** @type {number[][]} */ ([]), slabThickness: 0.25, bottom: 0, types: { wall: '', slab: '', door: '', window: '', footing: '' }, openings: JSON.parse(JSON.stringify(OPENINGS)), cls: { system: '', code: '', name: '' }, clsOpen: false, typesOpen: false, templatesOpen: false, makerOpen: false, storeyOpen: false, newStorey: { name: '', elevation: 0 }, props: { load_bearing: '', status: '', partition: '' }, propsOpen: false, measure: /** @type {number[][]} */ ([]), kept: /** @type {number[][][]} */ ([]), made: /** @type {Array<{description: string, start: number[]|null, end: number[]|null}>} */ ([]), exact: false, exactValues: /** @type {Record<string, string>} */ ({}), thickness: 0.2, height: 3, side: 'right', footing: { width: 0.6, depth: 0.4 }, chain: /** @type {number[][]} */ ([]), drawn: /** @type {number[][]} */ ([]), picked: /** @type {number|null} */ (null), group: /** @type {Array<number|string>} */ ([]), ref: /** @type {number[]|null} */ (null), axis: /** @type {number[][]|null} */ (null), end: '', base: /** @type {number[]|null} */ (null), hover: /** @type {number[]|null} */ (null), error: '' };
      const el = h('div', { class: 'dm-stack-sm', 'data-model-tools': '' });
      const storeys = () => (options.storeys() || []).filter((x) => x && x.name);
      const storey = () => storeys().find((x) => x.name === s.storey) || storeys()[0] || null;
      const frame = () => frameOf(storey());

      /** The point of the storey's plane under a point of the canvas, snapped; null when the plane is not under it. */
      function pointAt(x, y, ev) {
        const view = options.handle();
        if (!view || !view.rayIfc) return null;
        const f = frame();
        const hit = onPlane(view.rayIfc(x, y), f.origin[2]);
        if (!hit) return null;
        const points = s.drawn.concat(s.chain, s.measure, s.outline);
        const from = lastPoint();
        const targets = [];
        if (view.snapNear) {
          // In plan: the ends, crossings and middles of the axes and outlines near the pointer, a foot from the last point, a line.
          const near = view.snapNear(hit, REACH, from ? fromStorey(f, from) : null);
          if (near) targets.push({ at: toStorey(f, near.at), kind: near.kind });
        } else {
          // In 3D: the corner of the element under the pointer counts as a point to snap to.
          const id = view.pickAt ? view.pickAt(x, y) : null;
          const corner = id && view.cornerNear ? view.cornerNear(id, hit, REACH) : null;
          if (corner) points.push(toStorey(f, corner));
        }
        const out = snap(toStorey(f, hit), { grid: s.grid, points, targets, from, ortho: !!(ev && ev.shiftKey) });
        showSnap(out.kind);
        return out.at;
      }
      /** What the last point snapped to, under the tools while one is chosen. @param {string} kind */
      function showSnap(kind) {
        s.snapped = kind || '';
        const line = el.querySelector('[data-model-tools-snap]');
        if (!line) return;
        line.setAttribute('data-model-tools-snap', s.snapped);
        line.textContent = s.snapped ? t('model.edit.snap.' + s.snapped) : '';
      }
      /** The sketch over the model: the chain of walls, the line to the pointer and the handles. */
      function drawSketch() {
        const view = options.handle();
        if (!view || !view.setSketch) return;
        const f = frame();
        const w = (q) => fromStorey(f, q, 0.01);
        const lines = []; const handles = [];
        if (s.chain.length) {
          lines.push(s.chain.map(w));
          if (s.hover) lines.push([w(s.chain[s.chain.length - 1]), w(s.hover)]);
          for (const q of s.chain) handles.push(w(q));
        }
        if (s.ref && s.base) { handles.push(w(s.ref)); lines.push([w(s.base), w(s.ref)]); }  // Vrid: the line turned from
        if (s.axis) for (const q of [s.axis[0], s.axis[s.axis.length - 1]]) handles.push(w(q));  // Ändpunkter: the wall's ends
        if (s.base) {
          handles.push(w(s.base));
          if (s.hover && s.tool === 'mirror') { const d = [s.hover[0] - s.base[0], s.hover[1] - s.base[1]]; lines.push([w([s.base[0] - d[0], s.base[1] - d[1]]), w([s.hover[0] + d[0], s.hover[1] + d[1]])]); }
          else if (s.hover) lines.push([w(s.base), w(s.hover)]);
        }
        if (s.outline.length) {
          lines.push(s.outline.map(w));
          if (s.hover) lines.push([w(s.outline[s.outline.length - 1]), w(s.hover), w(s.outline[0])]);
          for (const q of s.outline) handles.push(w(q));
        }
        // Measurements finished with Klar stay drawn, in the model's own coordinates, until another tool is chosen.
        for (const chain of s.kept) { lines.push(chain.map((p) => [p[0], p[1], p[2] + 0.01])); for (const p of chain) handles.push([p[0], p[1], p[2] + 0.01]); }
        if (s.measure.length) {
          lines.push(s.measure.map(w));
          if (s.hover) lines.push([w(s.measure[s.measure.length - 1]), w(s.hover)]);
          for (const q of s.measure) handles.push(w(q));
        }
        if (s.hover) handles.push(w(s.hover));
        view.setSketch({ lines, handles });
        showMeasure();
      }
      /**
       * Mät (phase 2 h): the last stretch (to the pointer while it moves), the chain's length with it, and the stretch's ΔX and ΔY in
       * the storey's plane; nothing goes into the change set. @returns {{segment: number, total: number, dx: number, dy: number}|null}
       */
      function measured() {
        const pts = s.hover && s.measure.length ? s.measure.concat([s.hover]) : s.measure;
        if (pts.length < 2) return null;
        let total = 0;
        for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        const a = pts[pts.length - 2]; const b = pts[pts.length - 1];
        return { segment: Math.hypot(b[0] - a[0], b[1] - a[1]), total, dx: b[0] - a[0], dy: b[1] - a[1] };
      }
      const mm = (v) => i18n.formatNumber(Math.round(v * 1000) / 1000);
      /** The measurement under the tools, without drawing the bar anew. */
      function showMeasure() {
        const line = el.querySelector('[data-model-tools-measure]');
        if (!line) return;
        const m = measured();
        // The last point's distance to the nearest grid line (stomlinje), where the plan has a grid.
        const view = options.handle();
        const p = s.hover || s.measure[s.measure.length - 1];
        const g = p && view && view.gridNear ? view.gridNear(fromStorey(frame(), p)) : null;
        line.textContent = [m ? t('model.edit.measure.result', { segment: mm(m.segment), total: mm(m.total), dx: mm(m.dx), dy: mm(m.dy) }) : '',
          g ? t('model.edit.measure.grid', { distance: mm(g.distance), tag: g.tag || '–' }) : ''].filter(Boolean).join(' · ');
      }
      /**
       * A step in the change set; an error the write tools give is shown in the bar. An element created gets the class given under
       * Klassifikation in a step of its own right after, IFC's own classification (set_classification), which Ångra steg takes back
       * with it.
       */
      function add(name, args) {
        const out = options.add(name, args) || {};
        s.error = out.error ? String(out.error) : '';
        if (!out.error && out.description) s.made.push({ description: String(out.description), start: name === 'create_wall' ? args.start : null, end: name === 'create_wall' ? args.end : null });
        if (!out.error && out.ref && /^create_/.test(name) && CLASSES[s.tool] && s.cls.system.trim() && s.cls.name.trim()) {
          const c = options.add('set_classification', { ids: [out.ref], system: s.cls.system.trim(), code: s.cls.code.trim() || null, name: s.cls.name.trim() }) || {};
          if (c.error) s.error = String(c.error);
          else if (c.description) s.made.push({ description: String(c.description), start: null, end: null, classifies: true });
        }
        if (options.onChange) options.onChange();
        return !out.error;
      }
      /**
       * Ångra steg (phase 2 f): the last step of the change set goes, whoever made it. When it was a wall of the chain being drawn,
       * the chain goes back to that wall's start, so the next click draws it anew.
       */
      function undo() {
        const out = options.add('manage_changeset', { action: 'remove_last' }) || {};
        if (out.error) { s.error = String(out.error); render(); return; }
        if (!out.removed) { s.error = t('model.edit.undo.none'); render(); return; }
        s.error = '';
        const top = s.made[s.made.length - 1];
        let mine = null;
        if (top && top.description === out.removed) {
          mine = s.made.pop();
          if (mine.classifies) {
            // The class went; the element it was given with goes too.
            const again = options.add('manage_changeset', { action: 'remove_last' }) || {};
            const made = s.made[s.made.length - 1];
            mine = !again.error && made && made.description === again.removed ? s.made.pop() : null;
          }
        }
        const last = s.chain[s.chain.length - 1];
        if (mine && mine.end && last && last[0] === mine.end[0] && last[1] === mine.end[1]) {
          s.chain.pop();
          const i = s.drawn.findIndex((p) => p === mine.start);
          if (i >= 0) s.drawn.splice(i, 1);
          if (!s.chain.length) s.chain.push(mine.start);
        }
        if (options.onChange) options.onChange();
        drawSketch();
        render();
      }
      const tool = {
        /** @param {number} x @param {number} y @param {MouseEvent} ev */
        click(x, y, ev) {
          const view = options.handle();
          if (s.tool === 'delete') {
            const id = view && view.pickAt ? view.pickAt(x, y) : null;
            if (id) add('delete_elements', { ids: [id], confirm: true });
            render();
            return;
          }
          if (TRANSFORMS.includes(s.tool) && s.picked === null) {
            const id = view && view.pickAt ? view.pickAt(x, y) : null;
            if (id) {
              // The marked elements go together when the one clicked is among them; else the one clicked alone.
              const marked = options.marked ? options.marked() || [] : [];
              s.picked = id;
              s.group = marked.length > 1 && marked.some((m) => String(m) === String(id)) ? marked.slice() : [id];
              if (view.select) view.select(s.group);
            }
            render();
            return;
          }
          if (s.tool === 'ends' && s.picked === null) {
            if (!view || !view.axisOf) { s.error = t('model.edit.ends.plan'); render(); return; }
            const id = view.pickAt ? view.pickAt(x, y) : null;
            const axis = id ? view.axisOf(id) : null;
            if (!axis || axis.length < 2) { s.error = id ? t('model.edit.ends.nowall') : ''; render(); return; }
            s.picked = id; s.axis = axis.map((q) => q.slice(0, 2)); s.error = '';
            if (view.select) view.select([id]);
            drawSketch(); render();
            return;
          }
          if (WALLS.includes(s.tool) && !(s.tool === 'split' && s.picked !== null)) { wallClick(view, x, y); drawSketch(); render(); return; }
          if (s.tool === 'door' || s.tool === 'window') { opening(view, x, y); render(); return; }
          const q = pointAt(x, y, ev);
          if (!q) return;
          place(q);
        },
        /** @param {number} x @param {number} y @param {MouseEvent} ev */
        move(x, y, ev) { s.hover = pointAt(x, y, ev); drawSketch(); },
        /** Esc ends the chain of walls or lets go of the element to move; Ctrl+Z takes the last step back. @param {KeyboardEvent} ev */
        key(ev) {
          if (ev.key === 'Escape') { ev.preventDefault(); if (s.tool === 'measure') s.measure = []; finish(); }
          else if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && String(ev.key).toLowerCase() === 'z') { ev.preventDefault(); undo(); }
        },
      };
      /**
       * A point of the storey's plane, from a click or given exactly: the next corner of the chain of walls (a wall from the last), or
       * the point to move from and then to. @param {number[]} q
       */
      function place(q) {
        const view = options.handle();
        if (s.tool === 'wall') {
          const last = s.chain[s.chain.length - 1];
          if (last && (last[0] !== q[0] || last[1] !== q[1])) {
            const type = s.types.wall;
            const args = Object.assign({ storey: storey() ? storey().name : null, start: last, end: q, thickness: type ? null : s.thickness, height: s.height, base: s.bottom || null, type: type || null }, propsArgs(true));
            if (!add('create_wall', args)) { render(); return; }
            s.drawn.push(last);
          }
          if (!last || last[0] !== q[0] || last[1] !== q[1]) s.chain.push(q);
        } else if (s.tool === 'measure') {
          s.measure.push(q);
        } else if (s.tool === 'slab') {
          // The first corner again closes the outline and makes the slab.
          const first = s.outline[0];
          if (first && s.outline.length >= 3 && first[0] === q[0] && first[1] === q[1]) {
            const type = s.types.slab;
            if (add('create_slab', Object.assign({ storey: storey() ? storey().name : null, outline: s.outline.slice(), thickness: type ? null : s.slabThickness, type: type || null }, propsArgs(false)))) s.drawn.push(...s.outline);
            s.outline = [];
          } else {
            const last = s.outline[s.outline.length - 1];
            if (!last || last[0] !== q[0] || last[1] !== q[1]) s.outline.push(q);
          }
        } else if (TRANSFORMS.includes(s.tool)) {
          if (s.picked === null) return;
          const ids = s.group.length ? s.group.slice() : [s.picked];
          if (!s.base) s.base = q;
          else if (s.tool === 'rotate' && !s.ref) { if (q[0] !== s.base[0] || q[1] !== s.base[1]) s.ref = q; }
          else {
            if (s.tool === 'move' || s.tool === 'copy') {
              const d = [q[0] - s.base[0], q[1] - s.base[1]];
              if (d[0] || d[1] || s.tool === 'copy') add(s.tool === 'move' ? 'transform_elements' : 'copy_elements', { ids, dx: tidy(d[0]), dy: tidy(d[1]), dz: 0 });
            } else if (s.tool === 'rotate') {
              const angle = turnOf(s.base, /** @type {number[]} */ (s.ref), q);
              if (angle) add('rotate_elements', { ids, angle, about: s.base });
            } else if (q[0] !== s.base[0] || q[1] !== s.base[1]) {
              add('mirror_elements', { ids, start: s.base, end: q });
            }
            letGo(view);
          }
        } else if (s.tool === 'split') {
          // Dela: the point's place along the wall, from its start.
          if (s.picked === null || !s.axis) return;
          const a = s.axis[0]; const b = s.axis[s.axis.length - 1];
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const at = l ? ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / l : 0;
          if (at > 0 && at < l) add('split_wall', { id: s.picked, at: tidy(at) });
          else s.error = t('model.edit.split.outside');
          letGo(view);
        } else if (s.tool === 'ends') {
          if (s.picked === null || !s.axis) return;
          if (!s.end) {
            // The end nearer the click is the one to drag.
            const a = s.axis[0]; const b = s.axis[s.axis.length - 1];
            s.end = Math.hypot(q[0] - a[0], q[1] - a[1]) <= Math.hypot(q[0] - b[0], q[1] - b[1]) ? 'start' : 'end';
            s.base = s.end === 'start' ? a : b;
          } else {
            if (q[0] !== s.base[0] || q[1] !== s.base[1]) add('edit_element', { id: s.picked, [s.end]: q });
            letGo(view);
          }
        }
        drawSketch();
        render();
      }
      /**
       * A click of a wall tool (K1): Grundsula and Vänd act on the wall clicked (Grundsula on the marked ones when it is among them);
       * Dela takes the wall and then a point on it; Slå ihop the wall that stays and then the other; Justera the wall to align with
       * and then the walls to move; Förläng the walls and then the slab above them. The core checks what was clicked.
       * @param {any} view @param {number} x @param {number} y
       */
      function wallClick(view, x, y) {
        const id = view && view.pickAt ? view.pickAt(x, y) : null;
        if (!id) return;
        s.error = '';
        const marked = options.marked ? options.marked() || [] : [];
        const group = marked.length > 1 && marked.some((m) => String(m) === String(id)) ? marked.slice() : [id];
        if (s.tool === 'footing') { const type = s.types.footing || null; add('create_footings', { ids: group, width: type ? null : s.footing.width, depth: type ? null : s.footing.depth, name: null, type }); return; }
        if (s.tool === 'flip' || s.tool === 'split') {
          // Vänd is a mirror across the wall's own axis, so that it runs the other way with its layers on the other side.
          if (!view.axisOf) { s.error = t('model.edit.walls.plan'); return; }
          const axis = view.axisOf(id);
          if (!axis || axis.length < 2) { s.error = t('model.edit.walls.nowall'); return; }
          const ends = [axis[0].slice(0, 2), axis[axis.length - 1].slice(0, 2)];
          if (s.tool === 'flip') { add('mirror_elements', { ids: [id], start: ends[0], end: ends[1] }); return; }
          s.picked = id; s.axis = ends;
          if (view.select) view.select([id]);
          return;
        }
        if (s.picked === null) {
          s.picked = id; s.group = s.tool === 'extend' ? group : [id];
          if (view.select) view.select(s.group);
          return;
        }
        if (s.tool === 'merge') add('merge_walls', { ids: [s.picked, id] });
        else if (s.tool === 'align') {
          const ids = group.filter((x) => String(x) !== String(s.picked));
          if (ids.length) add('align_walls', { ids, to: s.picked, side: s.side });
        } else if (s.tool === 'extend') add('extend_walls', { ids: s.group.slice(), to: id });
        letGo(view);
      }
      /** The line under the wall tools: what to click next. */
      function wallHint() {
        if (s.tool === 'footing' || s.tool === 'flip') return `model.edit.${s.tool}.pick`;
        return s.picked === null ? `model.edit.${s.tool}.pick` : `model.edit.${s.tool}.second`;
      }
      /** Lets go of the elements picked and the points given for them. @param {any} view */
      function letGo(view) {
        s.picked = null; s.group = []; s.base = null; s.ref = null; s.axis = null; s.end = '';
        if (view && view.select) view.select([]);
      }
      /** The last point given: the end of the chain of walls, or the point to move, copy, turn or mirror from. */
      function lastPoint() { return s.tool === 'wall' ? s.chain[s.chain.length - 1] || null : TRANSFORMS.includes(s.tool) || s.tool === 'ends' ? s.base : s.tool === 'measure' ? s.measure[s.measure.length - 1] || null : s.tool === 'slab' ? s.outline[s.outline.length - 1] || null : null; }
      /**
       * Exakt inmatning (phase 2 d): a point as X and Y in the storey's plane, or as a length and an angle from the last point,
       * counter-clockwise from the storey's X axis; Enter in a field gives it. The values stay while the bar is drawn again.
       */
      function exactRow() {
        const field = (name) => {
          const input = /** @type {any} */ (h('dm-input', { label: t('model.edit.exact.' + name), inputmode: 'decimal', inline: '', 'data-model-tools-exact-field': name, value: s.exactValues[name] || '' }));
          input.addEventListener('input', () => { s.exactValues[name] = input.value; input.error = ''; });
          return input;
        };
        const els = { x: field('x'), y: field('y'), length: field('length'), angle: field('angle') };
        /** The numbers of fields, or null with the faulty ones marked. */
        const read = (...names) => {
          const out = names.map((n) => numberOf(els[n].value));
          names.forEach((n, i) => { els[n].error = Number.isFinite(out[i]) ? '' : t('model.edit.exact.err.number'); });
          return out.every(Number.isFinite) ? out : null;
        };
        const point = () => { const v = read('x', 'y'); if (v) place([tidy(v[0]), tidy(v[1])]); };
        const polar = () => {
          const v = read('length', 'angle');
          if (!v) return;
          const from = lastPoint();
          if (!from) { s.error = t('model.edit.exact.err.first'); render(); return; }
          const a = (v[1] * Math.PI) / 180;
          place([tidy(from[0] + v[0] * Math.cos(a)), tidy(from[1] + v[0] * Math.sin(a))]);
        };
        const enter = (fn) => (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); fn(); } };
        els.x.addEventListener('keydown', enter(point)); els.y.addEventListener('keydown', enter(point));
        els.length.addEventListener('keydown', enter(polar)); els.angle.addEventListener('keydown', enter(polar));
        return h('div', { class: 'dm-stack-sm', 'data-model-tools-exact': '' },
          h('div', { class: 'dm-row-wrap' }, els.x, els.y, basic.button({ label: t('model.edit.exact.point'), icon: 'map-pin', size: 'sm', title: t('model.edit.exact.point.tip'), 'data-model-tools-exact-point': '', onClick: point })),
          h('div', { class: 'dm-row-wrap' }, els.length, els.angle, basic.button({ label: t('model.edit.exact.polar'), icon: 'trending-up', size: 'sm', title: t('model.edit.exact.polar.tip'), 'data-model-tools-exact-polar': '', onClick: polar })),
          h('p', { class: 'dm-help dm-xs', text: t('model.edit.exact.plane') }));
      }
      /**
       * Dörr or Fönster (phase 2 e): a click on a wall in plan, the model's (by its axis) or one drafted in the change set (by its
       * ref), cuts an opening there, centred on the click along the wall and on the grid, filled with a door or a window of the size
       * given. The 3D view has no axes, so there the tool asks for the plan.
       * @param {any} view @param {number} x @param {number} y
       */
      function opening(view, x, y) {
        if (!view || !view.axisOf) { s.error = t('model.edit.opening.plan'); return; }
        const id = view.pickAt ? view.pickAt(x, y) : null;
        const drafted = id ? null : view.draftAt ? view.draftAt(x, y) : null;
        const axis = id ? view.axisOf(id) : drafted ? drafted.pts : null;
        if (!axis || axis.length < 2) { s.error = t('model.edit.opening.nowall'); return; }
        const f = frame();
        const hit = onPlane(view.rayIfc(x, y), f.origin[2]);
        if (!hit) return;
        const q = toStorey(f, hit);
        const a = axis[0]; const b = axis[axis.length - 1];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        // A door or window type gives the size; the sill is the tool's.
        const typed = typesOf(s.tool).find((x) => x.ref === s.types[s.tool]) || null;
        const o = s.openings[s.tool];
        const width = typed && typed.width > 0 ? typed.width : o.width;
        if (!(length >= width)) { s.error = t('model.edit.opening.narrow'); return; }
        const k = ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / length;
        const offset = Math.min(length - width, Math.max(0, round(k - width / 2, s.grid > 0 ? s.grid : 0.1)));
        add('create_opening', Object.assign({ wall_id: id || drafted.ref, offset: tidy(offset), sill: o.sill, fill: s.tool }, typed ? { type: typed.ref, width: null, height: null } : { width: o.width, height: o.height }));
      }
      /** Ends the chain of walls, or lets go of the element to move; the tool stays chosen. A measurement is kept, drawn. */
      function finish() {
        if (s.chain.length) s.drawn.push(s.chain[s.chain.length - 1]);
        if (s.measure.length >= 2) { const f = frame(); s.kept.push(s.measure.map((q) => fromStorey(f, q))); }
        s.chain = []; s.picked = null; s.group = []; s.ref = null; s.axis = null; s.end = ''; s.base = null; s.hover = null; s.snapped = ''; s.measure = []; s.outline = [];
        const view = options.handle();
        if (view && view.setSketch) { if (s.kept.length) drawSketch(); else view.setSketch(null); }
        render();
      }
      /**
       * The measurements as stretches in the model's own coordinates (Z up, metres), those kept and the one being taken, for a saved
       * view (BCF lines, PLAN 25 T1). @returns {Array<{start: number[], end: number[]}>}
       */
      function measureLines() {
        const f = frame();
        const chains = s.kept.concat(s.measure.length >= 2 ? [s.measure.map((q) => fromStorey(f, q))] : []);
        const out = [];
        for (const chain of chains) for (let i = 1; i < chain.length; i++) out.push({ start: chain[i - 1].slice(), end: chain[i].slice() });
        return out;
      }
      /** Chooses a tool, or none ('') to give the clicks back to the selection. @param {string} name */
      function use(name) {
        const next = TOOLS.includes(name) && name !== s.tool ? name : '';
        finish();
        if (next !== 'measure') s.kept = [];
        s.tool = next; s.error = '';
        const view = options.handle();
        if (view && view.setTool) view.setTool(next ? tool : null);
        render();
      }
      /** Gives the 3D view the tool again after it was drawn anew (a preview, a filter). */
      function attach() { const view = options.handle(); if (view && view.setTool) view.setTool(s.tool ? tool : null); drawSketch(); }
      /** A number field in metres: above zero, from zero with zero true, or of either sign with zero 'signed' (a wall's base). */
      const num = (label, value, attr, onSet, zero = /** @type {boolean|string} */ (false)) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, type: 'number', step: '0.05', value: String(value), inline: '' }, zero === 'signed' ? {} : { min: zero ? '0' : '0.01' }, attr)));
        input.addEventListener('change', () => { const v = Number(input.value); if (Number.isFinite(v) && (zero === 'signed' || v > 0 || (zero && v === 0))) onSet(v); });
        return input;
      };
      /**
       * Egenskaper of a wall or a slab created (ahead of the inspector in phase 3 a): load-bearing and status, which the core writes in IFC's own common set
       * (Pset_WallCommon, Pset_SlabCommon), and for a wall partition (PredefinedType PARTITIONING, not load-bearing); none given
       * is left out. @param {boolean} wall
       */
      function propsArgs(wall) {
        const out = {};
        if (s.props.load_bearing) out.load_bearing = s.props.load_bearing === 'true';
        if (s.props.status) out.status = s.props.status;
        if (wall && s.props.partition === 'true') out.partition = true;
        return out;
      }
      /** The selects of Egenskaper for the tool. */
      const propsRow = () => {
        const choose = (key, opts) => basic.select(t('model.edit.props.' + key), opts, s.props[key], (v) => { s.props[key] = v; }, { inline: '', 'data-model-tools-prop': key });
        const unset = { value: '', label: t('model.edit.props.unset') };
        return h('div', { class: 'dm-row-wrap' },
          choose('load_bearing', [unset, { value: 'true', label: t('model.edit.props.yes') }, { value: 'false', label: t('model.edit.props.no') }]),
          choose('status', [unset].concat(statuses().map((v) => ({ value: v, label: t('model.edit.props.status.' + v) })))),
          s.tool === 'wall' ? choose('partition', [{ value: '', label: t('model.edit.props.no') }, { value: 'true', label: t('model.edit.props.yes') }]) : null);
      };
      /** A text field of Klassificering. @param {'system'|'code'|'name'} key */
      const clsField = (key) => {
        const input = /** @type {any} */ (h('dm-input', { label: t('model.edit.class.' + key), value: s.cls[key], inline: '', 'data-model-tools-class': key }));
        // Only the line naming the class changes, so the focus stays in the fields.
        input.addEventListener('change', () => { s.cls[key] = String(input.value || ''); const line = el.querySelector('[data-model-tools-creates]'); if (line) line.textContent = createsText(); });
        return input;
      };
      /** What the tool creates: its IFC class and, when given, the class it gets. */
      const createsText = () => {
        const name = [s.cls.code.trim(), s.cls.name.trim()].filter(Boolean).join(' ');
        return s.cls.system.trim() && s.cls.name.trim() ? t('model.edit.class.with', { cls: CLASSES[s.tool], name, system: s.cls.system.trim() }) : t('model.edit.class.creates', { cls: CLASSES[s.tool] });
      };
      /** Typer (fas 4): the panel of the libraries' types, made the first time it opens and kept, since it reads the files. */
      let types = null;
      function typesPanel() {
        if (!D.has('ui/bearbeta/type-library-panel')) return null;
        if (!types) types = D.require('ui/bearbeta/type-library-panel').create({ datasetId: options.datasetId, marked: () => (options.marked ? options.marked() : []), types: options.types, onFetch: options.onFetch, add: (name, args) => add(name, args) });
        else types.render();
        return types.el;
      }
      /**
       * Ny typ (K1, F574 a): a type of the change set made by hand (ui/bearbeta/type-maker), made the first time it opens and kept; the
       * type made is chosen under Typ for its tool.
       */
      let maker = null;
      function makerPanel() {
        if (!D.has('ui/bearbeta/type-maker')) return null;
        if (!maker) {
          maker = D.require('ui/bearbeta/type-maker').create({ kind: () => (s.tool === 'footing' || CLASSES[s.tool] ? s.tool : 'wall'),
            add: (name, args) => { const out = options.add(name, args) || {}; if (!out.error && options.onChange) options.onChange(); return out; },
            onMade: (kind, ref) => { if (kind in s.types) s.types[kind] = ref; render(); } });
        } else maker.render();
        return maker.el;
      }
      /**
       * Egenskapsmallar: property set templates of the project's own (ui/bearbeta/pset-template-panel, define_pset_template), made
       * the first time it opens and kept; the model's templates are read again each time it opens.
       */
      let templates = null;
      function templatesPanel() {
        if (!D.has('ui/bearbeta/pset-template-panel')) return null;
        if (!templates) {
          templates = D.require('ui/bearbeta/pset-template-panel').create({ datasetId: options.datasetId,
            add: (name, args) => { const out = options.add(name, args) || {}; if (!out.error && options.onChange) options.onChange(); return out; } });
        } else templates.render();
        return templates.el;
      }
      /**
       * Ny våning (K1, F574 a): a storey of the change set (create_storeys_and_grid), named and at an elevation in metres; the tools
       * model on it at once, since the storeys list the change set's own after the model's.
       */
      function addStorey() {
        const name = s.newStorey.name.trim();
        if (!name) { s.error = t('model.edit.storey.noname'); render(); return; }
        if (storeys().some((x) => x.name === name)) { s.error = t('model.edit.storey.twin', { name }); render(); return; }
        if (add('create_storeys_and_grid', { storeys: [{ name, elevation: s.newStorey.elevation }], grid: null })) {
          finish(); s.storey = name; s.storeyOpen = false; s.newStorey = { name: '', elevation: 0 };
        }
        render();
      }
      const storeyRow = () => {
        const name = /** @type {any} */ (h('dm-input', { label: t('model.edit.storey.name'), value: s.newStorey.name, inline: '', 'data-model-tools-storey-name': '' }));
        name.addEventListener('change', () => { s.newStorey.name = String(name.value || ''); });
        return h('div', { class: 'dm-stack-sm', 'data-model-tools-storey-form': '' }, h('h4', { text: t('model.edit.storey.new') }), h('div', { class: 'dm-row-wrap' }, name,
          num(t('model.edit.storey.elevation'), s.newStorey.elevation, { 'data-model-tools-storey-elevation': '', title: t('model.edit.storey.elevation.tip') }, (v) => { s.newStorey.elevation = v; }, 'signed'),
          basic.button({ label: t('model.edit.storey.add'), icon: 'plus', size: 'sm', title: t('model.edit.storey.add.tip'), 'data-model-tools-storey-add': '', onClick: addStorey })));
      };
      /** The change set's types of a kind (define_type steps), for Typ: wall, slab, door or window. @param {string} kind */
      const typesOf = (kind) => (options.types ? options.types() : []).filter((x) => x && x.kind === kind && x.ref);
      /** A type under Typ: a type of the change set with its ref, a type of the model (`model`, its ref a GlobalId) by its name. @param {any} x */
      const typeLabel = (x) => (x.model ? x.name || x.ref : x.name ? `${x.name} (${x.ref})` : x.ref);
      /** The name of a chosen type whose step left the change set, by tool: once approved, the model's type of that name is chosen. */
      const lost = /** @type {Record<string, string>} */ ({});
      /** The name of the type chosen for each tool, as long as it is listed. */
      const named = /** @type {Record<string, string>} */ ({});
      /** The footing types whose rectangle gives the footings their width and depth (or a library's, which the wheel checks). */
      const footingTypes = () => typesOf('footing').filter((x) => x.profile === 'rectangle' || x.profile === undefined);
      function render() {
        const list = storeys();
        if (!s.storey && list.length) s.storey = list[0].name;
        for (const kind of Object.keys(s.types)) {
          const list = typesOf(kind);
          const chosen = list.find((x) => x.ref === s.types[kind]);
          if (chosen) { if (chosen.name) named[kind] = chosen.name; continue; }
          // Its step was taken back, or approved: then the model's type of the same name takes its place once the model is read.
          if (s.types[kind]) { if (named[kind]) lost[kind] = named[kind]; s.types[kind] = ''; }
          const same = lost[kind] ? list.find((x) => x.model && x.name === lost[kind]) : null;
          if (same) { s.types[kind] = same.ref; delete lost[kind]; }
        }
        const typed = CLASSES[s.tool] ? s.types[s.tool] : '';
        const hint = s.tool === 'wall' ? (s.chain.length ? 'model.edit.wall.next' : 'model.edit.wall.first') : s.tool === 'move' || s.tool === 'copy' ? (s.picked === null ? `model.edit.${s.tool}.pick` : s.base ? 'model.edit.move.to' : 'model.edit.move.from') : s.tool === 'rotate' ? (s.picked === null ? 'model.edit.rotate.pick' : !s.base ? 'model.edit.rotate.centre' : !s.ref ? 'model.edit.rotate.from' : 'model.edit.rotate.to') : s.tool === 'mirror' ? (s.picked === null ? 'model.edit.mirror.pick' : s.base ? 'model.edit.mirror.second' : 'model.edit.mirror.first') : s.tool === 'ends' ? (s.picked === null ? 'model.edit.ends.pick' : s.end ? 'model.edit.ends.to' : 'model.edit.ends.which') : WALLS.includes(s.tool) ? wallHint() : s.tool === 'delete' ? 'model.edit.delete.pick' : s.tool === 'measure' ? (s.measure.length ? 'model.edit.measure.next' : 'model.edit.measure.first') : s.tool === 'slab' ? (s.outline.length >= 3 ? 'model.edit.slab.close' : s.outline.length ? 'model.edit.slab.next' : 'model.edit.slab.first') : s.tool === 'door' || s.tool === 'window' ? 'model.edit.opening.pick' : 'model.edit.none';
        replace(el,
          h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': t('model.edit.tools') },
            TOOLS.map((name) => basic.button({ label: t('model.edit.tool.' + name), icon: ICONS[name], size: 'sm', pressed: String(s.tool === name), title: t('model.edit.tool.' + name + '.tip'), 'data-model-tool': name, onClick: () => use(name) })),
            POINTED.includes(s.tool) ? basic.button({ label: t('model.edit.exact'), icon: 'ruler', size: 'sm', variant: 'ghost', pressed: String(s.exact), title: t('model.edit.exact.tip'), 'data-model-tools-exact-toggle': '', onClick: () => { s.exact = !s.exact; render(); } }) : null,
            s.tool === 'wall' || s.tool === 'slab' ? basic.button({ label: t('model.edit.props'), icon: 'list', size: 'sm', variant: 'ghost', pressed: String(s.propsOpen), title: t('model.edit.props.tip'), 'data-model-tools-props-toggle': '', onClick: () => { s.propsOpen = !s.propsOpen; render(); } }) : null,
            options.types ? basic.button({ label: t('model.typemaker.open'), icon: 'layers', size: 'sm', variant: 'ghost', pressed: String(s.makerOpen), title: t('model.typemaker.open.tip'), 'data-model-tools-maker-toggle': '', onClick: () => { s.makerOpen = !s.makerOpen; render(); } }) : null,
            options.datasetId ? basic.button({ label: t('model.types.open'), icon: 'package', size: 'sm', variant: 'ghost', pressed: String(s.typesOpen), title: t('model.types.open.tip'), 'data-model-tools-types-toggle': '', onClick: () => { s.typesOpen = !s.typesOpen; render(); } }) : null,
            basic.button({ label: t('model.psettemplate.open'), icon: 'list-checks', size: 'sm', variant: 'ghost', pressed: String(s.templatesOpen), title: t('model.psettemplate.open.tip'), 'data-model-tools-templates-toggle': '',
              onClick: () => { s.templatesOpen = !s.templatesOpen; if (s.templatesOpen && templates) void templates.load(); render(); } }),
            CLASSES[s.tool] ? basic.button({ label: t('model.edit.class'), icon: 'tag', size: 'sm', variant: 'ghost', pressed: String(s.clsOpen), title: t('model.edit.class.tip'), 'data-model-tools-class-toggle': '', onClick: () => { s.clsOpen = !s.clsOpen; render(); } }) : null,
            basic.button({ label: t('model.edit.undo'), icon: 'rotate-ccw', size: 'sm', variant: 'ghost', title: t('model.edit.undo.tip'), 'data-model-tools-undo': '', onClick: undo }),
            s.chain.length || s.picked !== null || s.measure.length || s.outline.length ? basic.button({ label: t('model.edit.finish'), icon: 'check', size: 'sm', variant: 'ghost', title: t('model.edit.finish.tip'), 'data-model-tools-finish': '', onClick: finish }) : null),
          list.length ? h('div', { class: 'dm-row-wrap' },
            basic.select(t('model.edit.storey'), list.map((x) => ({ value: x.name, label: x.planned ? t('model.edit.storey.planned', { name: x.name }) : x.name })), s.storey, (v) => { finish(); s.storey = v; render(); if (options.onStorey && !(storey() || {}).planned) options.onStorey(v); }, { inline: '', 'data-model-tools-storey': '' }),
            basic.button({ icon: 'plus', size: 'sm', variant: 'ghost', pressed: String(s.storeyOpen), title: t('model.edit.storey.new.tip'), 'aria-label': t('model.edit.storey.new.tip'), 'data-model-tools-storey-new': '', onClick: () => { s.storeyOpen = !s.storeyOpen; render(); } }),
            basic.select(t('model.edit.grid'), GRIDS.map((g) => ({ value: String(g), label: i18n.formatNumber(g) + ' m' })), String(s.grid), (v) => { s.grid = Number(v) || 0.1; }, { inline: '', 'data-model-tools-grid': '' }),
            CLASSES[s.tool] && typesOf(s.tool).length ? basic.select(t('model.edit.type'), [{ value: '', label: t('model.edit.type.none') }].concat(typesOf(s.tool).map((x) => ({ value: x.ref, label: typeLabel(x) }))), typed, (v) => { s.types[s.tool] = v; delete lost[s.tool]; render(); }, { inline: '', 'data-model-tools-type': '' }) : null,
            s.tool === 'wall' && !typed ? num(t('model.edit.thickness'), s.thickness, { 'data-model-tools-thickness': '' }, (v) => { s.thickness = v; }) : null,
            s.tool === 'slab' && !typed ? num(t('model.edit.thickness'), s.slabThickness, { 'data-model-tools-slab-thickness': '' }, (v) => { s.slabThickness = v; }) : null,
            ...(s.tool === 'door' || s.tool === 'window' ? (typed ? ['sill'] : ['width', 'height', 'sill']).map((key) => num(t('model.edit.opening.' + key), s.openings[s.tool][key], { 'data-model-tools-opening': key }, (v) => { s.openings[s.tool][key] = v; }, key === 'sill')) : []),
            s.tool === 'wall' ? num(t('model.edit.height'), s.height, { 'data-model-tools-height': '' }, (v) => { s.height = v; }) : null,
            s.tool === 'wall' ? num(t('model.edit.base'), s.bottom, { 'data-model-tools-base': '', title: t('model.edit.base.tip') }, (v) => { s.bottom = v; }, 'signed') : null,
            s.tool === 'align' ? basic.select(t('model.edit.align.side'), ['left', 'centre', 'right'].map((v) => ({ value: v, label: t('model.edit.align.side.' + v) })), s.side, (v) => { s.side = v; }, { inline: '', 'data-model-tools-side': '' }) : null,
            s.tool === 'footing' && footingTypes().length ? basic.select(t('model.edit.type'), [{ value: '', label: t('model.edit.type.none') }].concat(footingTypes().map((x) => ({ value: x.ref, label: typeLabel(x) }))), s.types.footing, (v) => { s.types.footing = v; delete lost.footing; render(); }, { inline: '', 'data-model-tools-type': '' }) : null,
            ...(s.tool === 'footing' && !s.types.footing ? ['width', 'depth'].map((key) => num(t('model.edit.footing.' + key), s.footing[key], { 'data-model-tools-footing': key }, (v) => { s.footing[key] = v; })) : [])) : h('div', { class: 'dm-row-wrap' }, h('p', { class: 'dm-help dm-xs', text: t('model.edit.nostorey') }),
            basic.button({ label: t('model.edit.storey.new'), icon: 'plus', size: 'sm', variant: 'ghost', pressed: String(s.storeyOpen), title: t('model.edit.storey.new.tip'), 'data-model-tools-storey-new': '', onClick: () => { s.storeyOpen = !s.storeyOpen; render(); } })),
          s.storeyOpen ? storeyRow() : null,
          s.makerOpen ? makerPanel() : null,
          (s.tool === 'wall' || s.tool === 'slab') && s.propsOpen ? propsRow() : null,
          CLASSES[s.tool] && s.clsOpen ? h('div', { class: 'dm-row-wrap' }, clsField('system'), clsField('code'), clsField('name')) : null,
          s.typesOpen ? typesPanel() : null,
          s.templatesOpen ? templatesPanel() : null,
          s.exact && POINTED.includes(s.tool) && (!(TRANSFORMS.includes(s.tool) || s.tool === 'ends' || s.tool === 'split') || s.picked !== null) ? exactRow() : null,
          h('p', { class: 'dm-help dm-xs', 'data-model-tools-hint': s.tool || 'none', text: t(hint) }),
          CLASSES[s.tool] ? h('p', { class: 'dm-help dm-xs', 'data-model-tools-creates': CLASSES[s.tool], text: createsText() }) : null,
          POINTED.includes(s.tool) ? h('p', { class: 'dm-help dm-xs', 'data-model-tools-snap': s.snapped, text: s.snapped ? t('model.edit.snap.' + s.snapped) : '' }) : null,
          s.tool === 'measure' ? h('p', { class: 'dm-small', 'data-model-tools-measure': '', 'aria-live': 'polite' }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-model-tools-error': '', text: s.error }) : null);
        showMeasure();
      }
      /** Models on the storey given (the one the plan view shows); the chain drawn on another storey ends. @param {string} name */
      function setStorey(name) { if (!name || name === s.storey) return; finish(); s.storey = name; render(); }
      function destroy() { const view = options.handle(); if (view && view.setTool) view.setTool(null); }
      render();
      return { el, state: s, use, finish, attach, destroy, tool, render, setStorey, undo, measureLines };
    }
    /**
     * The model's storeys and then the change set's own (create_storeys_and_grid steps), marked planned, so that the tools model on
     * a storey the change set makes before it is approved (K1, F574 a).
     * @param {any[]} list the model's storeys @param {any[]} ops the change set's steps @returns {any[]}
     */
    function withPlanned(list, ops) {
      const out = list.slice();
      for (const op of ops || []) {
        if (!op || op.tool !== 'create_storeys_and_grid') continue;
        for (const x of op.storeys || []) if (x && x.name && !out.some((y) => y && y.name === x.name)) out.push({ name: x.name, elevation: Number(x.elevation) || 0, planned: true });
      }
      return out;
    }

    return { create, withPlanned, snap, onPlane, frameOf, toStorey, fromStorey, turnOf, TOOLS, REACH, RANK, CLASSES };
  });
})();
