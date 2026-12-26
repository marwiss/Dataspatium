// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The tools of ui/bearbeta/model-tools for forms the core has had since 1.57.0 (P-672), shown, snapped for and undone as its own:
 *
 * - Hörn och fogar (join_walls): two walls clicked meet in a mitre, butt or tee joint, or are let apart again. The
 *   ends nearest each other are moved to the corner, or in plan the end of each wall nearest its click (P-436). With walls marked
 *   every corner where two of them meet is joined, each numbered in the plan and with a choice of its own (core 1.64.0).
 *   Rundat (ui/bearbeta/corner-round) cuts them back and puts a curved wall between them, on the radius given.
 * - Beskär (clip_elements): the elements clicked (the marked, when the one clicked is among them) are clipped by the slab, the roof
 *   or another element clicked next; what lies under it, over it or outside it stays. The clipping is taken off with a button.
 * - Markhöjd (edit_element's heights): a click on the ground raises or lowers it there, or gives it a height.
 * - Reparera (ui/bearbeta/repair-tool): the repairs of models other programs wrote.
 * - Byggdelar ur volym (ui/bearbeta/volume-tool, P-128): a simple volume as a building with storeys, walls, slabs and a roof.
 * - Since core 1.60.0 (P-713), and only where the catalogue has them: Flytta öppning (move_opening), a door, a window or an opening
 *   clicked and then its place in a wall; Vänd dörr (flip_fill), each click turning the door or the window, with a button that makes the
 *   marked doors windows and the marked windows doors (swap_fill, core 1.67.0, P-843); and Passa in ytskikt
 *   (update_coverings), a room or a covering clicked, whose flooring and ceiling follow the room as it is now.
 * - Since core 1.62.0 (P-753), in ui/bearbeta/run-tools: Rördelar, Regelstomme and Byglar.
 * - Since core 1.92.0, in ui/bearbeta/insulate-tool: Isolera (P-1603) and Betjäningsutrymme (P-1604).
 * - Since core 1.134.0, in ui/bearbeta/layer-parts-tool: Bygg upp i delar and back to layers (P-2643).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/form-tools', ['ui/base', 'ui/basic', 'ui/bearbeta/repair-tool', 'ui/bearbeta/volume-tool', 'ui/bearbeta/symbol-tool', 'ui/bearbeta/run-tools', 'ai/model-ops', 'ui/bearbeta/corner-round', 'ui/bearbeta/insulate-tool', 'ui/bearbeta/layer-parts-tool'], (base, basic, repairTool, volumeTool, symbolTool, runTools, catalogue, cornerRound, insulateTool, partsTool) => {
    const { t, h } = base;
    /** The tools whose operation came later than the others', and those of them the catalogue lacks. */
    const NEWER = { reseat: 'move_opening', turn: 'flip_fill', refit: 'update_coverings', symbols: 'create_plan_symbols', ...runTools.NEWER, ...insulateTool.NEWER, ...partsTool.NEWER };
    const MISSING = Object.keys(NEWER).filter((name) => !catalogue.OPERATIONS[NEWER[name]]);
    const ICONS = Object.fromEntries(Object.entries({ join: 'git-branch', clip: 'octagon-x', ground: 'map-pin', repair: 'check', volumeparts: 'list-checks', reseat: 'log-in', turn: 'door-open', refit: 'paint-roller', symbols: 'images', ...runTools.ICONS, ...insulateTool.ICONS, ...partsTool.ICONS }).filter(([name]) => !MISSING.includes(name)));
    const TOOLS = Object.keys(ICONS);
    /** Vänd dörr's ways, and where Passa in ytskikt hangs a ceiling. */
    const FLIPS = ['side', 'hand', 'both']; const LEVELS = ['keep', 'height', 'slab'];
    /** How a door may open here. */ const OPERATIONS = ((catalogue.ENUMS || {}).door_operations || ['SINGLE_SWING_LEFT', 'SINGLE_SWING_RIGHT']).filter((/** @type {string} */ v) => v !== 'NOTDEFINED');
    /** The joints of two walls, and what stays of an element clipped (inside: only what lies inside the other goes). */
    const JOINTS = ['mitre', 'butt', 'tee', 'round', 'none']; const THROUGH = ['first', 'second']; const ENDS = ['near', 'click']; const KEEPS = ['below', 'above', 'inside'];
    /** What a corner of several walls may have of its own, the most corners that are listed, and how near two ends meet there (metres). */
    const CORNER = ['as', 'first', 'second', 'mitre', 'none']; const CORNERS = 12; const NEAR = 0.15;
    /** Markhöjd's ways: so much up or down from the ground there, or to a height in the project. */
    const GROUND_BY = ['lift', 'level'];
    const tidy = (v) => Math.round(v * 1e6) / 1e6;

    /**
     * @param {{s: any, add: (name: string, args: any) => boolean, render: () => void, num: Function, marked: () => any[], letGo: (view: any) => void,
     *   planPoint: (view: any, x: number, y: number) => number[]|null, world: (q: number[]) => number[], datasetId?: () => string|null,
     *   addAll?: (list: any[]) => boolean, volume?: (id: any) => Promise<ArrayLike<number>|null>, textField?: Function,
     *   levels?: () => any[], shapeOf?: (id: any) => Promise<any>, optionalNumber?: Function, wallAt?: (view: any, x: number, y: number) => any, openingOf?: (id: any) => Promise<{width: number}|null>}} kit what these tools take from model-tools
     */
    function create(kit) {
      const { s } = kit;
      const st = { join: 'mitre', through: 'first', radius: 1, ends: 'near', end: /** @type {string|null} */ (null), keep: 'below', by: 'lift', lift: 0.5, level: 0, corners: /** @type {Record<string, string>} */ ({}), flip: 'side', operation: 'SINGLE_SWING_LEFT', ceiling: 'keep', height: 2.4, offset: '', sill: '', swapSill: '0.9' };
      /** The opening Flytta öppning has, read when it is clicked. @type {Promise<{width: number}|null>} */ let opening = Promise.resolve(null);
      const repairs = repairTool.create(kit);
      const volumes = volumeTool.create(kit);
      const symbols = symbolTool.create(kit);
      const runs = runTools.create(kit); const insulating = insulateTool.create(kit); const building = partsTool.create(kit);
      const is = (name) => TOOLS.includes(name);
      const at = (view, x, y) => (view && view.pickAt ? view.pickAt(x, y) : null);
      /** The elements a click takes: the marked when the one clicked is among them, else it alone. @param {any} id */
      function groupOf(id) { const marked = kit.marked(); return marked.length > 1 && marked.some((m) => String(m) === String(id)) ? marked.slice() : [id]; }

      /** The end of a wall nearest a click, for join_walls' ends; null where the plan does not know its axis. */
      function endAt(view, id, x, y) {
        const axis = view.axisOf ? view.axisOf(id) : null; const p = axis && axis.length > 1 ? kit.planPoint(view, x, y) : null;
        if (!p) return null;
        const far = (q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
        return far(axis[0]) <= far(axis[axis.length - 1]) ? 'start' : 'end';
      }
      /** The corners where two of the walls marked meet end to end, as the plan read has their axes: {key, ids, names, at}. */
      function cornersNow() {
        if (s.tool !== 'join' || s.picked !== null || !['mitre', 'butt', 'round'].includes(st.join) || !kit.axes) return [];
        const marked = kit.marked();
        if (marked.length < 2) return [];
        const walls = [];
        const drawn = kit.outlines ? kit.outlines() : [];
        // How thick a straight wall is: its outline across its axis.
        const thick = (w) => {
          const o = w.bent || w.pts.length > 2 ? null : drawn.find((x) => x.id === w.id); if (!o) return 0;
          const [a, b] = w.pts; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const off = o.rings.flat().map((q) => ((q[1] - a[1]) * (b[0] - a[0]) - (q[0] - a[0]) * (b[1] - a[1])) / l);
          return off.length ? Math.max(...off) - Math.min(...off) : 0;
        };
        for (const w of kit.axes()) { const id = /^IfcWall/i.test(w.type) && w.pts.length > 1 ? marked.find((m) => String(m) === String(w.id) || String(m) === String(w.guid)) : undefined; if (id !== undefined) walls.push({ id, name: w.name || '#' + w.id, pts: w.pts, thick: thick(w) }); }
        const out = [];
        const away = (pts, k) => { const [a, b] = k ? [pts[pts.length - 1], pts[pts.length - 2]] : [pts[0], pts[1]]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
        for (const [i, a] of walls.entries()) for (const b of walls.slice(i + 1)) {
          let best = /** @type {any} */ (null);
          for (const k of [0, 1]) for (const m of [0, 1]) { const p = a.pts[k ? a.pts.length - 1 : 0]; const q = b.pts[m ? b.pts.length - 1 : 0]; const gap = Math.hypot(p[0] - q[0], p[1] - q[1]); if (!best || gap < best.gap) best = { gap, k, m, at: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] }; }
          const [u, v] = [away(a.pts, best.k), away(b.pts, best.m)];
          // As the core finds them (corners_of): ends within half the thicker wall and 5 cm, and two in line have no corner.
          const near = Math.max(a.thick, b.thick) / 2 + 0.05;
          if (best.gap <= Math.max(near, NEAR) && Math.abs(u[0] * v[0] + u[1] * v[1]) < 0.98) out.push({ key: `${a.id}|${b.id}`, ids: [a.id, b.id], names: a.name === b.name ? [`${a.name} #${a.id}`, `${b.name} #${b.id}`] : [a.name, b.name], at: best.at });
        }
        return out;
      }
      /** join_walls' corners: those with a choice of their own. */
      function ownCorners() {
        const out = cornersNow().map((c) => { const v = st.corners[c.key] || 'as'; return v === 'as' ? null : v === 'mitre' || v === 'none' ? { walls: c.ids, join: v, through: null } : { walls: c.ids, join: 'butt', through: c.ids[v === 'first' ? 0 : 1] }; }).filter(Boolean);
        return out.length ? out : null;
      }
      /** Joins every corner of the walls, `group` in the order they run through at in a butt joint. */
      function joinAll(view, group) {
        const corners = ownCorners();
        if (kit.add('join_walls', { ids: group, join: st.join, ends: null, corners })) { st.corners = {}; kit.letGo(view); }
      }
      /** Rundat (P-973, ui/bearbeta/corner-round). */
      const rounding = cornerRound.create(kit, st); const { round } = rounding;
      /** The corners' numbers in the plan. */
      const sketch = () => (s.tool === 'join' ? cornersNow().slice(0, CORNERS).map((c, i) => ({ pts: [c.at, c.at], at: c.at, label: String(i + 1) })) : []);
      function cornerFields(view) {
        const list = cornersNow();
        // Three or more with no corner: join_walls has nothing to join there either.
        if (st.join === 'round') return (s.picked === null ? rounding.fields() : []).concat(list.length ? [basic.button({ label: t('model.edit.join.round.go'), icon: 'check', size: 'sm', title: t('model.edit.join.round.go.tip'), 'data-model-tools-form': 'join.go', onClick: () => { void round(view, list.map((c) => c.ids)); } })] : []);
        if (!list.length) return s.tool === 'join' && s.picked === null && kit.axes && ['mitre', 'butt'].includes(st.join) && kit.marked().length > 2 ? [h('p', { class: 'dm-help dm-xs', 'data-model-tools-form': 'join.nocorner', text: t('model.edit.join.nocorner') })] : [];
        return [...list.slice(0, CORNERS).map((c, i) => basic.select(t('model.edit.join.corner', { n: i + 1 }), CORNER.map((v) => ({ value: v, label: t('model.edit.join.corner.' + v, { name: c.names[v === 'second' ? 1 : 0] }) })), st.corners[c.key] || 'as',
          (v) => { st.corners[c.key] = v; kit.render(); }, { inline: '', title: t('model.edit.join.corner.tip', { a: c.names[0], b: c.names[1] }), 'data-model-tools-corner-of': String(i) })),
        basic.button({ label: t('model.edit.join.go'), icon: 'check', size: 'sm', title: t('model.edit.join.go.tip'), 'data-model-tools-form': 'join.go', onClick: () => { s.error = ''; const all = kit.marked().slice(); joinAll(view, swapped() ? all.reverse() : all); kit.render(); } })];
      }
      /**
       * What is chosen taken by Flytta öppning, which then asks for its place, and by Passa in ytskikt and Regelstomme,
       * which act on it at once and go on; Vänd dörr waits for its buttons; false for another tool. @param {any[]} ids
       */
      function take(ids) {
        // How it is to be turned, or made the other, is chosen first: its buttons act on what is marked (G390).
        if (s.tool === 'turn') return true;
        if (s.tool === 'refit') { fit(ids.slice()); return true; }
        if (s.tool === 'framing') { runs.click({}, ids[0], 0, 0); return true; }
        if (s.tool === 'insulate') return insulating.take(ids, kit.view ? kit.view() : null);
        if (partsTool.is(s.tool)) return building.take();
        if (s.tool !== 'reseat') return false;
        opening = Promise.resolve(kit.openingOf ? kit.openingOf(ids[0]) : null).catch(() => null);
        s.picked = ids[0]; s.group = [ids[0]];
        return true;
      }
      /** A click of one of these tools. @param {any} view @param {number} x @param {number} y */
      function click(view, x, y) {
        if (s.tool === 'reseat' && s.picked !== null) { s.error = ''; void reseat(view, x, y); return; }
        if (s.tool === 'refit') { s.error = ''; refit(view, x, y); return; }
        // What cuts lies over the point clicked, though the plan draws only its edges.
        let id = at(view, x, y) || (s.tool === 'clip' && s.picked !== null && kit.above ? kit.above(view, x, y) : null);
        if (s.tool === 'ground' && kit.terrains) {
          const list = kit.terrains();
          if (!id && !list.length) { s.error = t('model.edit.ground.none'); return; }
          // A plan draws no terrain, so what is clicked there is the only one there is.
          if (!view.snapIn3d && list.length && !list.some((/** @type {any} */ tr) => String(tr.id) === String(id))) { if (list.length > 1) { s.error = t('model.edit.ground.many'); return; } id = list[0].id; }
        }
        if (!id) { s.error = kit.missed ? kit.missed(view, x, y) : ''; return; }
        s.error = '';
        if (s.tool === 'repair') { repairs.click(view, id); return; }
        if (s.tool === 'symbols') { symbols.click(view, id); return; }
        if (runTools.is(s.tool)) { runs.click(view, id, x, y); return; }
        if (insulateTool.is(s.tool)) { insulating.click(view, id, x, y); return; }
        if (partsTool.is(s.tool)) { building.click(view, id); return; }
        if (s.tool === 'volumeparts') { volumes.click(view, id); return; }
        if (s.tool === 'ground') { ground(view, x, y, id); return; }
        if (s.tool === 'turn') { const ids = only(view, groupOf(id), FILL); if (ids.length) kit.add('flip_fill', { ids, flip: st.flip }); else s.error = t('model.edit.turn.pick'); return; }
        if (s.tool === 'join' && s.picked === null && st.join !== 'tee') {
          // The walls marked, one of them clicked: every corner where two of them meet, in one step.
          // The one clicked first in the list: it runs through at its own corners in a butt joint; last: the others run through at them.
          const all = groupOf(id).filter((g) => String(g) !== String(id)); const group = swapped() ? all.concat([id]) : [id].concat(all);
          if (group.length > 1 && st.join === 'round') { const pairs = cornersNow().map((c) => c.ids); if (pairs.length) void round(view, pairs); else s.error = t('model.edit.join.nocorner'); return; }
          if (group.length > 1) { joinAll(view, group); return; }
        }
        const byClick = s.tool === 'join' && !['none', 'round'].includes(st.join) && st.ends === 'click';
        if (byClick && !view.axisOf) { s.error = t('model.edit.join.ends.plan'); return; }
        if (s.picked === null) {
          st.end = byClick ? endAt(view, id, x, y) : null;
          if (s.tool === 'reseat') {
            if (!only(view, [id], FILL).length) { s.error = t('model.edit.reseat.pick'); return; }
            opening = Promise.resolve(kit.openingOf ? kit.openingOf(id) : null).catch(() => null);
          }
          s.picked = id; s.group = s.tool === 'clip' ? groupOf(id) : [id];
          if (view.select) view.select(s.group);
          return;
        }
        if (s.tool === 'join') {
          if (String(id) === String(s.picked)) return;
          if (st.join === 'round') { void round(view, [[s.picked, id]]); return; }
          // The second wall ends against the first in a tee, so the first clicked is the one that ends there.
          // The core lets the first of ids run through in a butt joint, so the one that is to do so goes first, with its end.
          const turn = (pair) => (swapped() ? pair.reverse() : pair);
          if (kit.add('join_walls', { ids: turn([s.picked, id]), join: st.join, ends: byClick ? turn([st.end, st.join === 'tee' ? null : endAt(view, id, x, y)]) : null })) kit.letGo(view);
        } else if (!s.group.some((g) => String(g) === String(id)) && kit.add('clip_elements', { ids: s.group.slice(), by: id, keep: st.keep === 'inside' ? null : st.keep, remove: null })) kit.letGo(view);
      }
      /** Whether the wall clicked last is the one that runs through a butt joint. */
      const swapped = () => st.join === 'butt' && st.through === 'second';
      const FILL = /^Ifc(Door|Window|Opening)/; const ROOM = /^Ifc(Space|Covering)/; const LAID = /^Ifc(Wall|Slab)/;
      /** The elements of the classes a tool takes, where the view knows their classes. */
      const only = (view, ids, re) => (view.typeOf ? ids.filter((id) => re.test(String(view.typeOf(id) || ''))) : ids);
      const typed = (v) => { const x = String(v === undefined || v === null ? '' : v).replace(/\s/g, '').replace(',', '.'); return x === '' ? null : Number(x); };
      /** Flytta öppning's second click: the place in the wall, the opening's middle at the click or its start where it is typed. */
      async function reseat(view, x, y) {
        const id = s.picked; const wall = kit.wallAt ? kit.wallAt(view, x, y) : null;
        if (!wall) return;
        const own = await opening;
        // Something else was begun while the opening was read.
        if (s.tool !== 'reseat' || s.picked !== id) return;
        let offset = typed(st.offset);
        if (offset === null && !(own && own.width > 0)) s.error = t('model.edit.reseat.offset.needed');
        else if (offset === null && own && wall.length < own.width) s.error = t('model.edit.opening.narrow');
        else {
          if (offset === null) offset = Math.min(wall.length - own.width, Math.max(0, Math.round((wall.k - own.width / 2) / (s.grid > 0 ? s.grid : 0.1)) * (s.grid > 0 ? s.grid : 0.1)));
          if (kit.add('move_opening', { id, wall_id: wall.ref, offset: tidy(offset), sill: typed(st.sill) }, own)) kit.letGo(view);
        }
        kit.render();
      }
      /** Passa in ytskikt: the marked, or the covering or the room clicked, a room also where nothing of it is drawn, or else the wall, whose cladding it is, or the slab with its insulation and membranes (core 1.78.0). */
      function refit(view, x, y) {
        const hit = at(view, x, y); const taken = hit ? only(view, groupOf(hit), ROOM) : [];
        const room = !taken.length && view.spaceAt ? view.spaceAt(x, y) : null;
        const ids = taken.length ? taken : room !== null && room !== undefined ? [room] : hit && view.typeOf ? only(view, groupOf(hit), LAID) : [];
        if (!ids.length) { s.error = t('model.edit.refit.pick'); return; }
        fit(ids);
      }
      const fit = (ids) => kit.add('update_coverings', { ids, height: st.ceiling === 'height' ? st.height : null, under_slab: st.ceiling === 'slab' ? true : null });
      /** Markhöjd's click: the point on the ground, in the project's plan, at its new height. */
      function ground(view, x, y, id) {
        const hit = view.snapIn3d ? view.snapIn3d(x, y, { snap: false }) : null;
        if (st.by === 'lift' && !hit) { s.error = t('model.edit.ground.in3d'); return; }
        const q = hit ? hit.at : (() => { const p = kit.planPoint(view, x, y); return p ? kit.world(p) : null; })();
        if (q) kit.add('edit_element', { id, heights: [[tidy(q[0]), tidy(q[1]), tidy(st.by === 'lift' ? q[2] + st.lift : st.level)]] });
      }
      /** The marked doors and windows, what one is ('' where the view does not know) and what they are together ('' for both). @param {any} view */
      function markedFills(view) {
        const typeOf = (id) => String(view && view.typeOf ? view.typeOf(id) || '' : '');
        const ids = kit.marked().filter((id) => !(view && view.typeOf) || /^Ifc(Door|Window)/i.test(typeOf(id)));
        const kindOf = (id) => (/^IfcDoor/i.test(typeOf(id)) ? 'door' : /^IfcWindow/i.test(typeOf(id)) ? 'window' : '');
        const kinds = new Set(ids.map(kindOf));
        return { ids, kindOf, kind: kinds.size === 1 ? [...kinds][0] : '' };
      }
      /** The marked doors and windows, else those the tool was started with. */
      const turning = (view) => { const { ids } = markedFills(view); return ids.length || s.ctx === null || s.ctx === undefined ? ids : [].concat(s.ctx); };
      /** Vänd: the marked doors and windows turned as chosen. @param {any} view */
      function turnMarked(view) { const ids = turning(view); s.error = ''; if (ids.length) kit.add('flip_fill', { ids, flip: st.flip }); kit.render(); }
      /** The other kind's own name, when it has the name its kind is given by itself, with or without a number (G391). @param {any} id @param {string} kind @param {string} to */
      async function newName(id, kind, to) {
        const step = (kit.ops ? kit.ops() : []).find((/** @type {any} */ op) => op.ref === id);
        const now = String((step ? step.name || t('model.name.' + kind) : kit.nameOf ? await kit.nameOf(id) : '') || '').trim(); const own = kind ? t('model.name.' + kind) : '';
        const rest = own && now.startsWith(own) ? now.slice(own.length) : null;
        return rest !== null && /^(\s+\d+)?$/.test(rest) ? t('model.name.' + to) + rest : null;
      }
      /** Gör om till fönster and Gör om till dörr: every marked door and window becomes the other, a step each. */
      async function swapMarked(view) {
        const { ids, kindOf } = markedFills(view); s.error = '';
        const sill = typed(st.swapSill);
        if (!ids.length) s.error = t('model.edit.turn.swap.pick');
        else if (sill !== null && !Number.isFinite(sill)) s.error = t('model.edit.turn.swap.sill.wrong');
        else if (kit.addAll) {
          const names = new Map(); for (const id of ids) { const kind = kindOf(id); if (kind) names.set(id, await newName(id, kind, kind === 'door' ? 'window' : 'door').catch(() => null)); }
          if (s.tool !== 'turn') return;
          kit.addAll(ids.map((id) => { const to = { door: 'window', window: 'door' }[kindOf(id)] || null; return { tool: 'swap_fill', args: { id, fill: to, type: null, width: null, height: null, sill: kindOf(id) === 'door' ? sill : null, side: null, name: names.get(id) || null } }; }));
        }
        kit.render();
      }
      /** Ange öppningssätt: how every marked door opens, a step each (core 1.103.0). @param {any} view */
      function openMarked(view) {
        const { ids, kindOf } = markedFills(view); s.error = '';
        const doors = ids.filter((/** @type {any} */ id) => kindOf(id) === 'door');
        if (!doors.length) s.error = t('model.edit.turn.pick');
        else if (kit.addAll) kit.addAll(doors.map((/** @type {any} */ id) => ({ tool: 'swap_fill', args: { id, fill: null, type: null, width: null, height: null, sill: null, side: null, name: null, operation: st.operation } })));
        kit.render();
      }
      const oldSchema = () => /^IFC2X3/i.test(String(kit.schema ? kit.schema() || '' : ''));
      /** Beskär's Ta bort beskärningen, on the elements taken or marked. */
      function unclip(view) {
        const ids = s.group.length ? s.group.slice() : kit.marked();
        if (!ids.length) { s.error = t('model.edit.clip.pick'); kit.render(); return; }
        if (kit.add('clip_elements', { ids, by: null, keep: null, remove: true })) kit.letGo(view);
        kit.render();
      }

      const attr = (key, more) => Object.assign({ title: t(`model.edit.${key}.tip`), 'data-model-tools-form': key }, more || {});
      const choose = (key, field, values) => basic.select(t('model.edit.' + key), values.map((v) => ({ value: v, label: t(`model.edit.${key}.${v}`) })), st[field], (v) => { st[field] = v; kit.render(); }, Object.assign({ inline: '' }, attr(key)));
      /** The tool's options. @param {any} view @returns {any[]} */
      function fields(view) {
        if (s.tool === 'repair') return repairs.fields(view);
        if (s.tool === 'volumeparts') return volumes.fields(view);
        if (s.tool === 'symbols') return symbols.fields(view);
        if (runTools.is(s.tool)) return runs.fields();
        if (insulateTool.is(s.tool)) return insulating.fields();
        if (partsTool.is(s.tool)) return building.fields();
        if (s.tool === 'join') return [choose('join.kind', 'join', JOINTS), ...(st.join === 'butt' ? [choose('join.through', 'through', THROUGH)] : []), ...(st.join === 'round' ? [kit.num(t('model.edit.join.radius'), st.radius, attr('join.radius', { step: '0.1' }), (v) => { st.radius = v; })] : []), ...(['none', 'round'].includes(st.join) ? [] : [choose('join.ends', 'ends', ENDS)]), ...cornerFields(view)];
        if (s.tool === 'clip') return [choose('clip.keep', 'keep', KEEPS), basic.button({ label: t('model.edit.clip.remove'), icon: 'undo-2', size: 'sm', title: t('model.edit.clip.remove.tip'), 'data-model-tools-form': 'clip.remove', onClick: () => unclip(view) })];
        if (s.tool === 'turn') {
          const kind = catalogue.OPERATIONS.swap_fill && kit.addAll ? markedFills(view) : null;
          return [choose('turn.flip', 'flip', FLIPS), turning(view).length ? basic.button({ label: t('model.edit.turn.go'), icon: 'check', size: 'sm', title: t('model.edit.turn.go.tip'), 'data-model-tools-form': 'turn.go', onClick: () => turnMarked(view) }) : null, kind && kind.kind === 'door' ? kit.optionalNumber(t('model.edit.turn.swap.sill'), st, 'swapSill', attr('turn.swap.sill')) : null,
            kind ? basic.button({ label: t('model.edit.turn.swap' + (kind.kind ? '.' + kind.kind : '')), icon: 'refresh-cw', size: 'sm', title: t('model.edit.turn.swap.tip'), 'data-model-tools-form': 'turn.swap', onClick: () => { void swapMarked(view); } }) : null,
            ...(kind && kind.kind === 'door' && !oldSchema() ? [basic.select(t('model.edit.opening.operation'), OPERATIONS.map((/** @type {string} */ v) => ({ value: v, label: t('model.typemaker.operation.' + v) })), st.operation, (v) => { st.operation = v; }, Object.assign({ inline: '' }, attr('turn.operation'))),
              basic.button({ label: t('model.edit.turn.operation.go'), icon: 'check', size: 'sm', title: t('model.edit.turn.operation.go.tip'), 'data-model-tools-form': 'turn.operation.go', onClick: () => openMarked(view) })] : [])].filter(Boolean);
        }
        if (s.tool === 'refit') return [choose('refit.ceiling', 'ceiling', LEVELS), st.ceiling === 'height' ? kit.num(t('model.edit.refit.height'), st.height, attr('refit.height'), (v) => { st.height = v; }) : null].filter(Boolean);
        if (s.tool === 'reseat') return ['offset', 'sill'].map((k) => kit.optionalNumber(t('model.edit.reseat.' + k), st, k, attr('reseat.' + k)));
        const key = st.by === 'lift' ? 'lift' : 'level';
        return [choose('ground.by', 'by', GROUND_BY), kit.num(t('model.edit.ground.' + key), st[key], attr('ground.' + key), (v) => { st[key] = v; }, 'signed')];
      }
      /** The options used seldom, under Fler alternativ. */
      const more = () => (runTools.is(s.tool) ? runs.more() : []);
      /** The key of what to click next. */
      const step = () => (runTools.is(s.tool) ? runs.step() : insulateTool.is(s.tool) ? insulating.step() : partsTool.is(s.tool) ? building.step() : s.tool === 'repair' ? repairs.step() : s.tool === 'volumeparts' ? volumes.step() : s.tool === 'symbols' ? symbols.step() : ['ground', 'turn', 'refit'].includes(s.tool) ? `model.edit.${s.tool}.pick` : `model.edit.${s.tool}.${s.picked === null ? 'pick' : 'second'}`);
      /** The choices made, for the line at the bottom of the view. */
      const choices = () => (runTools.is(s.tool) ? runs.choices() : insulateTool.is(s.tool) ? insulating.choices() : partsTool.is(s.tool) ? building.choices() : s.tool === 'repair' ? repairs.choices() : s.tool === 'volumeparts' ? volumes.choices() : s.tool === 'symbols' ? symbols.choices() : s.tool === 'reseat' ? [] : s.tool === 'turn' ? [t('model.edit.turn.flip.' + st.flip)] : s.tool === 'refit' ? [t('model.edit.refit.ceiling.' + st.ceiling)] : [t(s.tool === 'join' ? 'model.edit.join.kind.' + st.join : s.tool === 'clip' ? 'model.edit.clip.keep.' + st.keep : 'model.edit.ground.by.' + st.by)]);
      return { state: Object.assign(st, runs.state, insulating.state, building.state), is, click, take, fields, more, step, choices, sketch };
    }

    /**
     * A wall's arc from its height (the most the axis leaves the straight line between its ends, positive to the left), as the point in
     * its middle, and back: the height of the arc through a point. @param {number[]} a @param {number[]} b @param {number} height
     */
    function throughOf(a, b, height) {
      const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1;
      return [tidy((a[0] + b[0]) / 2 - dy / l * height), tidy((a[1] + b[1]) / 2 + dx / l * height)];
    }
    /** @param {number[]} a @param {number[]} b @param {number[]} p a point of the arc between a and b @returns {number} 0 on the line */
    function heightOf(a, b, p) {
      const u = [b[0] - a[0], b[1] - a[1]]; const l = Math.hypot(u[0], u[1]); const v = [p[0] - a[0], p[1] - a[1]]; const w = [p[0] - b[0], p[1] - b[1]];
      const cross = u[0] * v[1] - u[1] * v[0];
      if (!(l > 0) || Math.abs(cross) < 1e-9) return 0;
      // The inscribed angle over the chord is the same from every point of the arc; from its middle it gives the height.
      const angle = Math.atan2(Math.abs(v[0] * w[1] - v[1] * w[0]), v[0] * w[0] + v[1] * w[1]);
      return tidy(Math.sign(cross) * l / 2 / Math.tan(angle / 2));
    }
    /** The quarter turns that wind after the first one (stair.more_turns, core 1.153.0), as many winding steps in each as in it. */
    const MORE = ['', 'left', 'right', 'left left', 'left right', 'right left', 'right right'];
    const moreTurns = (v, winders) => v.split(' ').filter(Boolean).map((turn) => ({ turn, first: null, winders }));
    const moreOptions = () => MORE.map((v) => ({ value: v, label: v ? v.split(' ').map((x) => t('model.edit.stair.more.' + x)).join(', ') : t('model.edit.stair.more.none') }));
    return { moreTurns, moreOptions, TOOLS, ICONS, MISSING, JOINTS, KEEPS, create, throughOf, heightOf };
  });
})();
