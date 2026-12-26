// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Rakt framifrån (P-921): a straight, upright wall seen face-on, in a dialog of Ändra. Its openings, doors and windows are dragged in
 * the drawing or written in a table, new ones are added, of a door or window type too, its own are taken away and its top edge is
 * dragged; what differs comes back as the steps edit_element, create_opening and delete_elements. Recesses are shown, a top edge cut
 * under a roof follows it, also with another height (core 1.118.0) until the cut is taken off, and steps of the change set that say the wall's measures or its openings' are counted in (P-1106). Along the wall all is held as the core counts it, from the wall's own placement; up it is held from the
 * wall's base, and `low`, how high the base lies over the placement, is added in the steps. In metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/wall-front', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/bearbeta/wall-dims-tool'], (base, basic, overlays, wallDims) => {
    const { h, t, i18n, replace } = base;
    const NS = 'http://www.w3.org/2000/svg';
    /** The drawing's width and the most height of the wall in it, and the room round the wall, in its own units. */
    const WIDE = 800; const HIGH = 340; const ROOM = 34;
    /** What a drag is rounded to, in metres. */
    const STEP = 0.05;
    /** Two sizes nearer each other than this are the same. */
    const SAME = 0.0005;
    /** What a new opening is, by what fills it ('' an empty one). */
    const NEW = { door: { width: 0.9, height: 2.1, sill: 0 }, window: { width: 1.2, height: 1.2, sill: 0.9 }, '': { width: 1, height: 2.1, sill: 0 } };
    const KEYS = /** @type {const} */ (['offset', 'width', 'height', 'sill']);
    /** What a waiting step may change of an opening and of the wall for them still to be known, and the steps that change neither. */
    const HOLE_KEYS = new Set([...KEYS, 'diameter', 'name', 'tag']); const WALL_KEYS = new Set(['name', 'tag', 'thickness', 'type', 'height', 'uncut']);
    const HARMLESS = /^(assign|set_properties|set_quantities|set_classification|remove_psets|remove_properties|remove_classification|define_pset_template)$/;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e4) / 1e4 + 0;
    const fmt = (/** @type {number} */ v) => i18n.formatNumber(v, { maximumFractionDigits: 3, useGrouping: false });
    const numberOf = (/** @type {any} */ v) => { const x = String(v === null || v === undefined ? '' : v).replace(/\s/g, '').replace(',', '.').replace('−', '-'); return x === '' ? NaN : Number(x); };
    const differs = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) > SAME;

    /**
     * The wall as it is drawn. @param {any} plan the plan of its storey (data/ifc-step) @param {any} p what get_parameters read of it
     * @returns {any} `no` why it is not: plan, form
     */
    function read(plan, p) {
      if (!p || p.through || p.slant || !Array.isArray(p.start) || !(Number(p.height) > 0)) return { no: 'form' };
      const body = plan && plan.outlines.find((/** @type {any} */ x) => String(x.id) === String(p.id));
      if (!body || !body.seat) return { no: 'plan' };
      const a = body.seat.origin; const u = [Math.cos(body.seat.angle), Math.sin(body.seat.angle)]; const n = [-u[1], u[0]];
      const span = (/** @type {number[][]} */ ring, /** @type {number[]} */ v) => { const k = ring.map((q) => (q[0] - a[0]) * v[0] + (q[1] - a[1]) * v[1]); return [Math.min(...k), Math.max(...k)]; };
      const along = span(body.rings.flat(), u); const across = span(body.rings.flat(), n); const foot = Number(p.base) || 0;
      const fills = (plan.fills || []).map((/** @type {any} */ f) => ({ f, k: span([f.origin], u)[0], d: span([f.origin], n)[0] })).filter((/** @type {any} */ x) => x.d > across[0] - 0.1 && x.d < across[1] + 0.1);
      const holes = (plan.voids || []).concat((plan.recesses || []).map((/** @type {any} */ v) => Object.assign({ recess: true }, v))).filter((/** @type {any} */ v) => String(v.wall) === String(p.id)).map((/** @type {any} */ v) => {
        const [from, to] = span(v.ring, u); const inIt = v.recess ? null : fills.find((/** @type {any} */ x) => x.f.void === v.id) || fills.find((/** @type {any} */ x) => (x.f.void === undefined || x.f.void === null) && x.k > from - 0.05 && x.k < to + 0.05);
        return { id: v.id, names: [v.id, v.guid].filter(Boolean).map(String), fill: inIt ? [inIt.f.id, inIt.f.guid].filter(Boolean).map(String) : [], kind: v.recess ? 'recess' : inIt ? (/door/i.test(inIt.f.type) ? 'door' : 'window') : '', name: inIt ? inIt.f.name || '' : '', offset: tidy(from), width: tidy(to - from), sill: tidy(v.low - foot), height: tidy(v.high - v.low), round: !!v.round };
      }).sort((/** @type {any} */ x, /** @type {any} */ y) => x.offset - y.offset || x.sill - y.sill);
      // The edge under a roof, as lines along the wall by the lower of its two faces.
      const cuts = (body.cuts || []).map((/** @type {any} */ c) => { const z = (/** @type {number} */ d) => c.at[2] + (c.up[0] * c.at[0] - c.up[1] * (d - c.at[1])) / c.up[2] - (foot - a[2]); return { z: Math.min(z(across[0]), z(across[1])), high: Math.max(z(across[0]), z(across[1])), slope: -c.up[0] / c.up[2] }; });
      // Seen from outside, where the outside is known: the wall runs to the right for who stands to the right of the wall.
      return { no: '', id: p.id, guid: body.guid || null, name: p.name || body.name || '', from: tidy(along[0]), to: tidy(along[1]), height: tidy(Number(p.height)), low: tidy(foot - a[2]), holes, cuts, flip: wallDims.outerOf(plan, { id: p.id, a, u, n, along, across }) > 0 };
    }

    /** The height of the wall's edge at a place along it: its own height, or under a roof where it is cut and lower. @param {any} wall @param {number} height @param {number} k */
    const topAt = (wall, height, k) => Math.min(height, ...(wall.cuts || []).map((/** @type {any} */ c) => c.z + c.slope * k));
    /** The most height the roof's cut leaves the wall, by the higher of its faces, or the height it has; Infinity for one that is not cut. @param {any} wall */
    function mostOf(wall) {
      const cuts = wall.cuts || []; if (!cuts.length) return Infinity; const ks = [wall.from, wall.to];
      cuts.forEach((/** @type {any} */ p, /** @type {number} */ i) => cuts.slice(0, i).forEach((/** @type {any} */ q) => { const k = (q.high - p.high) / (p.slope - q.slope); if (k > wall.from && k < wall.to) ks.push(k); }));
      return Math.max(wall.height, ...ks.map((k) => Math.min(...cuts.map((/** @type {any} */ c) => c.high + c.slope * k))));
    }
    /** The edge as points [k, z] from the wall's one end to the other. @param {any} wall @param {number} height */
    function edgeOf(wall, height) {
      const lines = (wall.cuts || []).concat({ z: height, slope: 0 }); const ks = [wall.from, wall.to];
      for (const [i, p] of lines.entries()) for (const q of lines.slice(i + 1)) { const k = Math.abs(p.slope - q.slope) > 1e-9 ? (q.z - p.z) / (p.slope - q.slope) : NaN; if (k > wall.from + SAME && k < wall.to - SAME) ks.push(k); }
      const pts = ks.sort((x, y) => x - y).map((k) => [k, topAt(wall, height, k)]);
      // Only where it bends.
      return pts.filter((p, i) => i === 0 || i === pts.length - 1 || Math.abs((p[1] - pts[i - 1][1]) * (pts[i + 1][0] - p[0]) - (pts[i + 1][1] - p[1]) * (p[0] - pts[i - 1][0])) > 1e-6).map((p) => p.map(tidy));
    }

    const given = (/** @type {any} */ v) => v !== undefined && v !== null && v !== '';
    /**
     * The wall as it is with the steps that wait in the change set, when these say no more than its height and its openings' measures;
     * null where one says something else of it (it is moved, cut or taken away), or has a measure only the core knows. An opening a step
     * makes is known by the step's ref. @param {any[]} ops @param {any} wall read's
     */
    function waiting(ops, wall) {
      const own = new Set([wall.id, wall.guid].filter(given).map(String)); let now = Object.assign({}, wall, { holes: wall.holes.map((/** @type {any} */ x) => Object.assign({}, x)) });
      for (const op of ops || []) {
        if (!op || HARMLESS.test(String(op.tool))) continue;
        const said = new Set(['id', 'ids', 'wall_id', 'wall_ids', 'to'].flatMap((key) => (given(op[key]) ? [].concat(op[key]) : [])).map(String));
        const wallToo = [...said].some((x) => own.has(x)); const mine = now.holes.filter((/** @type {any} */ x) => x.names.concat(x.fill).some((/** @type {string} */ n) => said.has(n)));
        if (!wallToo && !mine.length) continue;
        const keys = Object.keys(op).filter((k) => !['tool', 'id', 'ref', 'note'].includes(k) && given(op[k]));
        if (op.tool === 'edit_element' && wallToo && keys.every((k) => WALL_KEYS.has(k))) { if (given(op.height)) now = Object.assign(now, { height: op.height }); if (op.uncut) now = Object.assign(now, { cuts: [] }); continue; }
        if (op.tool === 'edit_element' && !wallToo && keys.every((k) => HOLE_KEYS.has(k))) { for (const x of mine) {
            // A round one grows about its middle, as the core has it.
            if (given(op.diameter)) { const by = (x.width - op.diameter) / 2; Object.assign(x, { offset: tidy(x.offset + by), sill: tidy(x.sill + by), width: tidy(op.diameter), height: tidy(op.diameter) }); }
            for (const k of KEYS) if (given(op[k])) x[k] = tidy(k === 'sill' ? op.sill - wall.low : op[k]);
          } continue; }
        if (op.tool === 'create_opening' && op.ref && (given(op.diameter) || (given(op.width) && given(op.height)))) {
          const [width, height] = given(op.diameter) ? [op.diameter, op.diameter] : [op.width, op.height];
          now.holes.push({ id: op.ref, names: op.fill ? [] : [String(op.ref)], fill: op.fill ? [String(op.ref)] : [], drafted: true, kind: given(op.depth) ? 'recess' : op.fill || '', name: op.name || '', offset: tidy(Number(op.offset) || 0), width, sill: tidy((Number(op.sill) || 0) - wall.low), height, round: given(op.diameter) }); continue;
        }
        if (op.tool === 'delete_elements' && !wallToo) {
          // The opening takes its door or window with it; a door or a window alone leaves the opening.
          now.holes = now.holes.filter((/** @type {any} */ x) => !x.names.some((/** @type {string} */ n) => said.has(n)));
          const bare = now.holes.filter((/** @type {any} */ x) => mine.includes(x));
          if (bare.some((/** @type {any} */ x) => x.drafted)) return null;
          for (const x of bare) Object.assign(x, { kind: '', name: '', fill: [] });
          continue;
        }
        return null;
      }
      return now;
    }

    /**
     * What is wrong with the wall as it is now, as a text's key and the opening's place in the list; null when nothing is. What stands as
     * it was read is not judged against another that does. @param {any} wall read's @param {{height: number, holes: any[]}} st
     * @returns {{key: string, i: number, j?: number}|null}
     */
    function wrongOf(wall, st) {
      if (!(st.height > 0)) return { key: 'height', i: -1 };
      if (st.height > mostOf(wall) + SAME) return { key: 'cut', i: -1 };
      const was = (/** @type {any} */ x) => wall.holes.find((/** @type {any} */ y) => y.id === x.id);
      const still = (/** @type {any} */ x) => { const y = x.id === null ? null : was(x); return !!y && KEYS.every((k) => !differs(x[k], y[k])); };
      for (const [i, x] of st.holes.entries()) {
        if (KEYS.some((k) => !Number.isFinite(x[k])) || !(x.width > 0) || !(x.height > 0)) return { key: 'number', i };
        const beyond = x.offset < wall.from - SAME || x.offset + x.width > wall.to + SAME || x.sill < -SAME; const over = x.sill + x.height > Math.min(topAt(wall, st.height, x.offset), topAt(wall, st.height, x.offset + x.width)) + SAME;
        if (beyond && !still(x)) return { key: 'beyond', i };
        if (over && (!still(x) || differs(st.height, wall.height))) return { key: 'over', i };
        const j = st.holes.findIndex((y, k) => k < i && !(still(x) && still(y)) && x.offset < y.offset + y.width - SAME && y.offset < x.offset + x.width - SAME && x.sill < y.sill + y.height - SAME && y.sill < x.sill + x.height - SAME);
        if (j >= 0) return { key: 'meet', i, j };
      }
      return null;
    }

    /** The steps from the wall as read to the wall as it is now; a higher wall is raised before its openings move, a lower one after.
     *  What is taken away goes first, so that there is room for what comes.
     *  @param {any} wall @param {{height: number, holes: any[], uncut?: boolean}} st uncut: the roof's cut is taken off @returns {Array<{tool: string, args: any}>} */
    function stepsOf(wall, st) {
      const gone = wall.holes.filter((/** @type {any} */ x) => !st.holes.some((y) => y.id === x.id)).map((/** @type {any} */ x) => x.id);
      const away = /** @type {any[]} */ (gone.length ? [{ tool: 'delete_elements', args: { ids: gone, confirm: true } }] : []); const steps = /** @type {any[]} */ ([]); const up = differs(st.height, wall.height) || st.uncut ? [{ tool: 'edit_element', args: Object.assign({ id: wall.id }, differs(st.height, wall.height) ? { height: tidy(st.height) } : {}, st.uncut ? { uncut: true } : {}) }] : [];
      for (const x of st.holes) {
        // One of a type has the type's measures, which the core reads from it.
        if (x.id === null) { steps.push({ tool: 'create_opening', args: Object.assign({ wall_id: wall.id, offset: tidy(x.offset), sill: tidy(x.sill + wall.low) }, x.type ? { width: null, height: null, fill: x.kind, type: x.type } : { width: tidy(x.width), height: tidy(x.height), fill: x.kind || null }) }); continue; }
        const was = wall.holes.find((/** @type {any} */ y) => y.id === x.id); const edit = /** @type {any} */ ({});
        for (const k of KEYS) if (differs(x[k], was[k])) edit[k] = tidy(k === 'sill' ? x.sill + wall.low : x[k]);
        // A round one has one size, and its place is said with it, or it would grow about its middle.
        if (x.round && (edit.width || edit.height)) { delete edit.width; delete edit.height; Object.assign(edit, { diameter: tidy(x.width), offset: tidy(x.offset), sill: tidy(x.sill + wall.low) }); }
        if (Object.keys(edit).length) steps.push({ tool: 'edit_element', args: Object.assign({ id: x.id }, edit) });
      }
      return away.concat(st.height > wall.height || st.uncut ? up.concat(steps) : steps.concat(up));
    }

    /** Where along the wall a new opening goes: as near the middle as it is free; null where it is not. @param {any} wall @param {any[]} holes @param {{width: number, height: number, sill: number}} size */
    function placeFor(wall, holes, size) {
      const middle = (wall.from + wall.to - size.width) / 2; const free = (/** @type {number} */ k) => k >= wall.from - 1e-9 && k + size.width <= wall.to + 1e-9
        && !holes.some((x) => k < x.offset + x.width - SAME && x.offset < k + size.width - SAME && size.sill < x.sill + x.height - SAME && x.sill < size.sill + size.height - SAME);
      const beside = (/** @type {number} */ gap) => holes.flatMap((x) => [x.offset + x.width + gap, x.offset - gap - size.width]).filter(free).sort((x, y) => Math.abs(x - middle) - Math.abs(y - middle));
      // A decimetre from what stands there, and close to it only where there is no more room.
      const found = [middle].filter(free).concat(beside(0.1), beside(0));
      return found.length ? tidy(found[0]) : null;
    }

    /**
     * @param {any} wall read's or waiting's @param {number} [height] the height written in Ändra
     * @param {Array<{ref: string, kind: string, name: string|null, width?: number|null, height?: number|null}>} [types] the types of the model and the change set
     * @returns {{node: HTMLElement, state: any, result: () => Array<{tool: string, args: any}>, say: (text: string) => void, grab: (what: number|'top'|null, x: number, y: number) => void, drag: (x: number, y: number) => void, drop: () => void, at: (k: number, z: number) => number[]}}
     *   result throws an error to show; grab, drag and drop take places in the drawing, and at gives the place of a point of the wall
     */
    function create(wall, height, types = []) {
      const read = wall; /** @type {boolean} */ let uncut = false;
      const typesOf = (/** @type {string} */ kind) => (kind === 'door' || kind === 'window' ? types.filter((x) => x && x.kind === kind && x.ref) : []);
      const st = { height: height && height > 0 ? height : wall.height, holes: wall.holes.map((/** @type {any} */ x) => Object.assign({}, x)), flip: wall.flip, chosen: -1 };
      const long = wall.to - wall.from;
      /** What is written in a field and not taken in yet: a drag that begins there and then takes it first (G312). @type {(() => void)|null} */ let written = null;
      let held = /** @type {any} */ (null); let scale = 1; let high = 0;
      const tip = (/** @type {string} */ key) => ({ title: t(`wallfront.${key}.tip`), 'data-wall-front': key });
      const svg = document.createElementNS(NS, 'svg'); const table = h('div', { class: 'dm-control-scroll' }); const tools = h('div', { class: 'dm-row-wrap' });
      const errorEl = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-wall-front-error': '', hidden: true });
      for (const [k, v] of Object.entries({ class: 'dm-sketch dm-sketch-wide', role: 'img', 'aria-label': t('wallfront.sketch') })) svg.setAttribute(k, v);
      const make = (/** @type {string} */ tag, /** @type {any} */ attrs, /** @type {string} */ text = '') => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); if (text) el.textContent = text; svg.append(el); return el; };
      const r1 = (/** @type {number} */ v) => Number(v.toFixed(1));
      const at = (/** @type {number} */ k, /** @type {number} */ z) => [r1(ROOM + (st.flip ? wall.to - k : k - wall.from) * scale), r1(high - ROOM - z * scale)];
      const back = (/** @type {number} */ x, /** @type {number} */ y) => { const d = (x - ROOM) / scale; return [st.flip ? wall.to - d : wall.from + d, (high - ROOM - y) / scale]; };
      /** An opening's distance from the wall's end on the left as it is seen, and back. @param {any} x */
      const leftOf = (x) => tidy(st.flip ? wall.to - x.offset - x.width : x.offset - wall.from);
      const setLeft = (/** @type {any} */ x, /** @type {number} */ v) => { x.offset = tidy(st.flip ? wall.to - v - x.width : wall.from + v); };
      const nameOf = (/** @type {any} */ x, /** @type {number} */ i) => `${i + 1}. ${t('wallfront.kind.' + (x.kind || 'open'))}`;

      function say(/** @type {string} */ text) { errorEl.textContent = text; errorEl.hidden = !text; }
      function told() {
        const no = wrongOf(wall, st);
        return no ? t('wallfront.err.' + no.key, { most: no.key === 'cut' ? fmt(Math.floor(mostOf(wall) * 1000) / 1000) : '', name: no.i < 0 ? '' : nameOf(st.holes[no.i], no.i), other: no.j === undefined ? '' : nameOf(st.holes[no.j], no.j) }) : '';
      }
      function draw() {
        const edge = edgeOf(wall, st.height > 0 ? st.height : wall.height);
        const tall = Math.max(0.1, ...edge.map((p) => p[1]), ...st.holes.map((/** @type {any} */ x) => x.sill + x.height).filter(Number.isFinite));
        // The scale stays while something is dragged, so that it follows the pointer.
        if (!held) { scale = Math.min((WIDE - 2 * ROOM) / long, HIGH / tall); high = r1(tall * scale + 2 * ROOM); svg.setAttribute('viewBox', `0 0 ${r1(long * scale + 2 * ROOM)} ${high}`); }
        svg.replaceChildren();
        const box = (/** @type {number} */ k0, /** @type {number} */ z0, /** @type {number} */ k1, /** @type {number} */ z1, /** @type {any} */ more) => { const [p, q] = [at(k0, z0), at(k1, z1)]; return make('rect', Object.assign({ x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), width: r1(Math.abs(p[0] - q[0])), height: r1(Math.abs(p[1] - q[1])) }, more)); };
        const oval = (/** @type {number} */ k0, /** @type {number} */ z0, /** @type {number} */ k1, /** @type {number} */ z1, /** @type {any} */ more) => { const c = at((k0 + k1) / 2, (z0 + z1) / 2); return make('circle', Object.assign({ cx: c[0], cy: c[1], r: r1((k1 - k0) / 2 * scale) }, more)); };
        const line = edge.map((p) => at(p[0], p[1]).join()).join(' ');
        make('polygon', { points: `${at(wall.from, 0).join()} ${line} ${at(wall.to, 0).join()}`, class: 'dm-sketch-body' });
        make('polyline', { points: line, class: 'dm-sketch-line dm-sketch-pull', 'data-wall-front-part': 'top' });
        for (const [i, x] of st.holes.entries()) {
          if (!KEYS.every((k) => Number.isFinite(x[k])) || !(x.width > 0) || !(x.height > 0)) continue;
          (x.round ? oval : box)(x.offset, x.sill, x.offset + x.width, x.sill + x.height, { class: 'dm-sketch-hole' + (x.kind === 'recess' ? ' is-recess' : '') + (i === st.chosen ? ' is-chosen' : ''), 'data-wall-front-part': i });
          const mid = at(x.offset + x.width / 2, x.sill + x.height / 2); make('text', { x: mid[0], y: mid[1], class: 'dm-sketch-text' }, String(i + 1));
        }
        const low = at((wall.from + wall.to) / 2, 0); make('text', { x: low[0], y: r1(low[1] + ROOM * 0.6), class: 'dm-sketch-text' }, t('wallfront.length', { v: fmt(long) }));
        say(told());
      }
      /** The type of a new door or window; null where there is none to choose. */
      function kindOf(/** @type {any} */ x, /** @type {number} */ i) {
        const list = x.id === null ? typesOf(x.kind) : [];
        if (!list.length) return null;
        return basic.select(t('wallfront.type', { name: nameOf(x, i) }), [{ value: '', label: t('wallfront.type.none') }].concat(list.map((y) => ({ value: y.ref, label: y.name || y.ref }))), x.type || '', (/** @type {string} */ v) => {
          const y = list.find((/** @type {any} */ z) => z.ref === v); const left = leftOf(x);
          x.type = v || null; x.sized = !!(y && Number(y.width) > 0 && Number(y.height) > 0);
          const size = y ? (x.sized ? { width: Number(y.width), height: Number(y.height) } : {}) : { width: NEW[/** @type {'door'} */ (x.kind)].width, height: NEW[/** @type {'door'} */ (x.kind)].height };
          Object.assign(x, size); setLeft(x, left); st.chosen = i; all();
        }, { inline: '', title: t('wallfront.type.tip'), 'data-wall-front-type': String(i) });
      }
      function fill() {
        const cell = (/** @type {any} */ x, /** @type {number} */ i, /** @type {string} */ key) => {
          const now = key === 'left' ? leftOf(x) : x[key];
          const input = /** @type {any} */ (h('dm-input', { inputmode: 'decimal', value: Number.isFinite(now) ? fmt(now) : '', inline: '', 'aria-label': `${t('wallfront.' + key)}, ${nameOf(x, i)}`, title: t(x.type && (key === 'width' || key === 'height') ? 'wallfront.typed.tip' : `wallfront.${key}.tip`), 'data-wall-front-cell': `${key}.${i}` }));
          // A type's own measure; one the list of types does not say is the core's to read.
          if (x.type && (key === 'width' || key === 'height')) { input.setAttribute('disabled', ''); if (!x.sized) input.value = ''; }
          const take = () => {
            written = null; const v = numberOf(input.value); const left = leftOf(x); st.chosen = i;
            if (key === 'left') setLeft(x, v); else x[key] = v;
            // A round one is as high as it is wide.
            if (x.round && (key === 'width' || key === 'height')) { x.width = v; x.height = v; if (Number.isFinite(v) && Number.isFinite(left)) setLeft(x, left); all(); return; }
            // A new width goes to the right, as it is seen.
            if (key === 'width') { if (Number.isFinite(v) && Number.isFinite(left)) setLeft(x, left); }
            draw();
          };
          input.addEventListener('input', () => { written = take; }); input.addEventListener('change', take);
          return input;
        };
        replace(table, st.holes.length ? h('table', { class: 'dm-columns-table' }, h('thead', null, h('tr', null, ['what', 'left', 'sill', 'width', 'height'].map((k) => h('th', { scope: 'col', text: t('wallfront.' + k) })), h('th', { scope: 'col', text: '' }))),
          h('tbody', null, st.holes.map((/** @type {any} */ x, /** @type {number} */ i) => h('tr', null, h('td', { title: x.name || null }, nameOf(x, i), kindOf(x, i)), ['left', 'sill', 'width', 'height'].map((k) => h('td', null, cell(x, i, k))),
            h('td', null, !x.drafted ? basic.button({ label: t('wallfront.remove', { name: nameOf(x, i) }), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t(x.id === null ? 'wallfront.remove.tip' : x.kind === 'door' || x.kind === 'window' ? 'wallfront.remove.filled.tip' : 'wallfront.remove.own.tip'), 'data-wall-front': 'remove.' + i, onClick: () => { st.holes.splice(i, 1); st.chosen = -1; all(); } }) : null))))) : h('p', { class: 'dm-help dm-small', text: t('wallfront.empty') }));
        const tallInput = /** @type {any} */ (h('dm-input', Object.assign({ label: t('wallfront.wall'), inputmode: 'decimal', value: st.height > 0 ? fmt(st.height) : '', inline: '' }, tip('wall'))));
        const takeTall = () => { written = null; st.height = numberOf(tallInput.value); draw(); };
        tallInput.addEventListener('input', () => { written = takeTall; }); tallInput.addEventListener('change', takeTall);
        const adds = /** @type {Array<['door'|'window'|'', string, string]>} */ ([['door', 'door', 'panel-left'], ['window', 'window', 'square'], ['', 'open', 'plus']]);
        replace(tools, tallInput, ...adds.map(([kind, key, icon]) => basic.button(Object.assign({ label: t('wallfront.add.' + key), icon, size: 'sm', onClick: () => add(kind) }, tip('add.' + key)))),
          basic.button(Object.assign({ label: t('wallfront.flip'), icon: 'align-center-vertical', size: 'sm', onClick: () => { st.flip = !st.flip; all(); } }, tip('flip'))),
          ...(read.cuts && read.cuts.length ? [basic.button(Object.assign({ label: t('wallfront.uncut'), icon: 'scissors', size: 'sm', pressed: String(uncut), onClick: () => { settle(); uncut = !uncut; wall = uncut ? Object.assign({}, read, { cuts: [] }) : read; all(); } }, tip('uncut')))] : []));
      }
      const all = () => { fill(); draw(); };
      function add(/** @type {'door'|'window'|''} */ kind) {
        const size = NEW[kind]; const offset = placeFor(wall, st.holes, size);
        if (offset === null) { say(t('wallfront.err.room')); return; }
        st.holes.push(Object.assign({ id: null, kind, name: '', offset }, size)); st.chosen = st.holes.length - 1; all();
      }

      function grab(/** @type {number|'top'|null} */ what, /** @type {number} */ x, /** @type {number} */ y) {
        settle(); const p = back(x, y); const hole = typeof what === 'number' ? st.holes[what] : null;
        held = what === 'top' ? { top: true } : hole ? { hole, dk: p[0] - hole.offset, dz: p[1] - hole.sill } : null; st.chosen = hole ? Number(what) : -1; draw();
      }
      /** What is written and not taken in goes in, and the fields say the wall as it is then. */
      function settle() { if (written) { written(); all(); } }
      function drag(/** @type {number} */ x, /** @type {number} */ y) {
        if (!held) return;
        const [k, z] = back(x, y); const round = (/** @type {number} */ v) => Math.round(v / STEP) * STEP; const within = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => tidy(Math.max(lo, Math.min(hi, v)));
        if (held.top) st.height = Math.max(STEP, tidy(Math.min(round(z), mostOf(wall))));
        else {
          const { hole } = held; const left = st.flip ? wall.to - (k - held.dk) - hole.width : k - held.dk - wall.from;
          setLeft(hole, within(round(left), 0, Math.max(0, long - hole.width)));
          // A door stands on its sill; what else there is goes up and down too.
          if (hole.kind !== 'door') hole.sill = within(round(z - held.dz), 0, Math.max(0, st.height - hole.height));
        }
        draw();
      }
      function drop() { if (held) { held = null; all(); } }
      const place = (/** @type {PointerEvent} */ ev) => { const b = svg.getBoundingClientRect(); const v = svg.viewBox.baseVal; return b.width > 0 ? [(ev.clientX - b.left) / b.width * v.width, (ev.clientY - b.top) / b.height * v.height] : [0, 0]; };
      svg.addEventListener('pointerdown', (ev) => {
        const on = /** @type {Element} */ (ev.target).getAttribute('data-wall-front-part'); settle(); const [x, y] = place(ev);
        grab(on === null ? null : on === 'top' ? 'top' : Number(on), x, y);
        if (held) { ev.preventDefault(); svg.setPointerCapture(ev.pointerId); }
      });
      svg.addEventListener('pointermove', (ev) => { if (held) { const [x, y] = place(ev); drag(x, y); } });
      svg.addEventListener('pointerup', drop); svg.addEventListener('pointercancel', drop);
      all();
      const node = h('div', { class: 'dm-stack-sm', 'data-wall-front-form': '' }, h('p', { class: 'dm-help dm-small', text: t('wallfront.intro') }), wall.cuts && wall.cuts.length ? h('p', { class: 'dm-help dm-small', 'data-wall-front-cut': '', text: t('wallfront.cut') }) : null, tools, svg, errorEl, table);
      const result = () => { const no = told(); if (no) throw new Error(no); const steps = stepsOf(wall, Object.assign({}, st, { uncut })); if (!steps.length) throw new Error(t('element.edit.err.none')); return steps; };
      return { node, state: st, result, say, grab, drag, drop, at };
    }

    /** Asks for the wall's changes; null when it is left. @param {any} wall read's or waiting's @param {number} [height] @param {any[]} [types] @returns {Promise<Array<{tool: string, args: any}>|null>} */
    async function open(wall, height, types) {
      const f = create(wall, height, types);
      const check = () => { try { f.result(); return true; } catch (err) { f.say(String((err && err.message) || err)); return false; } };
      const ok = await overlays.dialog.open({ title: t('wallfront.title', { name: wall.name || t('walldims.wall') }), size: 'lg', body: f.node, actions: [{ label: t('common.cancel'), value: false }, { label: t('element.edit.add'), variant: 'primary', value: true, primary: true, check }] });
      return ok ? f.result() : null;
    }
    return { read, waiting, edgeOf, wrongOf, stepsOf, placeFor, create, open };
  });
})();
