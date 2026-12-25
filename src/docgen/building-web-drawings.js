// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The drawings on a building's website (P-1476): a plan of each storey cut 1.2 m above its floor, the four elevations and two sections,
 * as SVG whose lines are grouped by the part they belong to, so that a part chosen in 3D is marked in them. They are made of the parts
 * that the website shows and of nothing else: what was left out of the page is in no drawing either. The kernels are those of the
 * model's own sheets (data/photo-plans the cut, data/hidden-lines what is seen beyond it); there is no frame, no title block and no
 * name of a person. Each drawing says how it lies in the scene, so that a press in it finds the part there (docgen/web-scene `ray`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/building-web-drawings', ['data/photo-plans', 'data/hidden-lines', 'data/drawing-view', 'platform/text', 'platform/turns'], (plans, hiddenLines, views, text, turns) => {
    const esc = text.escapeHtml;
    /** What is ground and not building: it hides what lies under it, but the drawing is framed about the building. */
    const GROUND = /^Ifc(Site|Geographic|Geotechnic|Geomodel|Geoslice|SolidStratum|WaterStratum|VoidStratum|Earthworks)/;
    /** The room round a drawing and the height of its letters, in metres. */
    const EDGE = 0.8; const LETTER = 0.24;
    /** A drawing whose text is longer than this is left out: a page is to open on a telephone. */
    const LONG = 4e6;
    const mm = (v) => Math.round(v * 1000) || 0;

    /** Lines as path data in millimetres, down the page; one that goes on where the last ended is not begun anew. @param {number[]} s */
    function linesPath(s) {
      let d = ''; let x = NaN; let y = NaN;
      for (let i = 0; i + 3 < s.length; i += 4) { const [a, b, c, e] = [mm(s[i]), -mm(s[i + 1]), mm(s[i + 2]), -mm(s[i + 3])]; d += (a === x && b === y ? 'L' : `M${a} ${b}L`) + `${c} ${e}`; x = c; y = e; }
      return d;
    }
    /** @param {number[][][]} rings */
    const ringsPath = (rings) => rings.map((r) => 'M' + r.map((p) => `${mm(p[0])} ${-mm(p[1])}`).join('L') + 'Z').join('');

    /**
     * @param {{parts: any[], levels: Array<{name: string, floor: number}>, rooms: any[], north: any}} content docgen/building-web's, its places near the origin
     * @param {{cuts: boolean, w: (key: string, params?: any) => string, slug: (name: string) => string, solve?: any}} o cuts: plans and sections too, not only elevations
     * @returns {Promise<{list: Array<{key: string, title: string, svg: string, place: number[][], level: number|null}>, left: string[]}>} place: where the drawing's zero is on the plane it is cut in, its right, its up and
     *   the way it looks, in the scene; left: the drawings that could not be made
     */
    async function make(content, o) {
      const pace = turns.pace(); const parts = content.parts; const batches = []; const byElement = new Map(); const boxes = [];
      for (let i = 0; i < parts.length; i++) { const p = parts[i]; if (pace.due()) await pace.rest(); const list = []; for (const x of p.pieces) { list.push(batches.length, 0, x.index.length); batches.push({ positions: x.pos, index: x.index }); } byElement.set(i, list); const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const x of p.pieces) for (let k = 0; k < x.pos.length; k++) { const a = k % 3; if (x.pos[k] < b[a]) b[a] = x.pos[k]; if (x.pos[k] > b[a + 3]) b[a + 3] = x.pos[k]; } boxes.push(b); }
      const meshes = { batches, byElement }; const solid = parts.map((_p, i) => i).filter((i) => !parts[i].room); const built = solid.filter((i) => !GROUND.test(parts[i].cls)); const same = (x, y, z) => [x, y, z]; await pace.rest();
      if (!built.length) return { list: [], left: [] };
      const box = [0, 1, 2, 3, 4, 5].map((k) => (k < 3 ? Math.min : Math.max)(...built.map((i) => boxes[i][k])));
      const own = await views.turnOf(meshes, built.filter((i) => /^Ifc(Wall|CurtainWall)/.test(parts[i].cls)), same); const list = []; const left = [];

      /**
       * One drawing. @param {string} key @param {string} title @param {{to: (p: number[]) => number[], place: number[][]}} view to: a place as right, up and depth
       * @param {number|null} near how deep it is cut @param {number|undefined} far @param {number[]} ids @param {{level?: number, labels?: string}} [more]
       */
      async function draw(key, title, view, near, far, ids, more = {}) {
        await pace.rest();
        const frame = [Infinity, Infinity, -Infinity, -Infinity]; const take = (u, v) => { frame[0] = Math.min(frame[0], u); frame[1] = Math.min(frame[1], v); frame[2] = Math.max(frame[2], u); frame[3] = Math.max(frame[3], v); };
        const clip = Object.assign({}, near === null ? {} : { near }, far === undefined ? {} : { far }, o.solve ? { solve: o.solve } : {}); const side = (x, y, z) => { const q = view.to([x, y, z]); return [q[0], q[2], q[1]]; };
        let seen = await hiddenLines.run(meshes, ids, '-y', side, clip); if (seen.why) seen = await hiddenLines.run(meshes, ids.filter((i) => !GROUND.test(parts[i].cls)), '-y', side, clip);
        if (seen.why && near === null) { left.push(title); return; }
        if (seen.why) left.push(title);
        const group = (i, cls, d) => (d ? `<g data-del="${i}"><path class="${cls}" d="${d}"/></g>` : ''); const out = /** @type {string[]} */ ([]); await pace.rest();
        for (const e of seen.elements || []) { if (pace.due()) await pace.rest(); const ground = GROUND.test(parts[e.id].cls); if (!ground) for (let k = 0; k + 1 < e.edges.length; k += 2) take(e.edges[k], e.edges[k + 1]); out.push(group(e.id, ground ? 'mark' : 'linje', linesPath(e.edges))); }
        if (near !== null) for (const i of ids) {
          if (pace.due()) await pace.rest();
          const b = boxes[i]; const reach = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => view.to([b[c & 1 ? 3 : 0], b[c & 2 ? 4 : 1], b[c & 4 ? 5 : 2]])[2]); if (Math.min(...reach) > near || Math.max(...reach) < near) continue;
          const got = plans.sectionOf(meshes, [i], near, (x, y, z) => view.to([x, y, z]), true).segments; if (!got.length) continue;
          const ground = GROUND.test(parts[i].cls); if (!ground) for (let k = 0; k + 1 < got.length; k += 2) take(got[k], got[k + 1]);
          const rings = ground ? [] : D.require('viz/model-sheets').ringsOf(got); out.push(rings.length ? group(i, 'snitt', ringsPath(rings)) : group(i, ground ? 'mark' : 'linje', linesPath(got)));
        }
        if (!(frame[2] > frame[0])) return;
        await pace.rest(); if (out.reduce((n, x) => n + x.length, 0) > LONG) { left.push(title); return; }
        const [x0, y0, x1, y1] = [frame[0] - EDGE, frame[1] - EDGE - 1, frame[2] + EDGE, frame[3] + EDGE]; const long = x1 - x0 > 30 ? 10 : x1 - x0 > 12 ? 5 : 2; const foot = -mm(frame[1] - EDGE - 0.2);
        const bar = `<path class="linje" d="M${mm(frame[0])} ${foot - 120}V${foot}H${mm(frame[0] + long)}V${foot - 120}"/><text x="${mm(frame[0] + long + 0.15)}" y="${foot}" font-size="${mm(LETTER * 1.2)}">${long} m</text>`;
        // On paper a small building's drawings stand three to a sheet, and the plan of a large one has a sheet of its own, so that its rooms can be read.
        const deep = y1 - y0; const size = deep <= 12 ? '' : deep > 18 && more.level !== undefined ? 'stor' : 'mellan';
        const svg = `<svg xmlns="http://www.w3.org/2000/svg"${size ? ` class="${size}"` : ''} viewBox="${mm(x0)} ${-mm(y1)} ${mm(x1 - x0)} ${mm(y1 - y0)}" role="img" aria-label="${esc(title)}" data-ritning="${list.length}">${out.join('')}${more.labels || ''}${bar}</svg>`;
        // A press starts where the drawing is cut, or before the whole building.
        const start = near === null ? -1000 : near; list.push({ key, title, svg, place: [view.place[3].map((v) => v * start)].concat(view.place.slice(1)), level: more.level === undefined ? null : more.level });
      }

      const keys = new Set(); const free = (key) => { let k = key; for (let n = 2; keys.has(k); n++) k = `${key}-${n}`; keys.add(k); return k; };
      if (o.cuts) {
        const flat = views.plan({ turn: own }); const [r, l] = [flat.right, flat.look]; const down = { to: (p) => [p[0] * r[0] + p[1] * r[1], p[0] * l[0] + p[1] * l[1], -p[2]], place: [[0, 0, 0], [r[0], r[1], 0], [l[0], l[1], 0], [0, 0, -1]] };
        for (let i = 0; i < content.levels.length; i++) {
          const level = content.levels[i]; if (!parts.some((p) => p.level === i && !p.room && !GROUND.test(p.cls))) continue;
          const labels = content.rooms.filter((x) => x.level === i).map((x) => { const at = down.to([x.at[0], x.at[1], 0]); return `<g data-del="${x.part}"><text text-anchor="middle" x="${mm(at[0])}" y="${-mm(at[1])}" font-size="${mm(LETTER)}">${esc(x.name)}<tspan x="${mm(at[0])}" dy="${mm(LETTER * 1.25)}">${esc(x.area)}</tspan></text></g>`; }).join('');
          const cut = level.floor + plans.CUT; await draw(free('plan-' + o.slug(level.name || 'plan')), o.w('drawing.plan', { name: level.name || o.w('nolevel') }), down, -cut, -(level.floor - 0.05), built.filter((x) => boxes[x][2] <= cut && boxes[x][5] >= level.floor - 0.05), { level: i, labels });
        }
      }
      const upright = (view) => ({ to: (p) => view.project(p), place: [[0, 0, 0], [view.right[0], view.right[1], 0], [0, 0, 1], [view.look[0], view.look[1], 0]] });
      const words = { n: 'north', e: 'east', s: 'south', w: 'west' };
      for (const side of ['-y', '+x', '+y', '-x']) { const view = views.elevation({ side, turn: own }); const to = views.compassOf(view, content.north); await draw(free('fasad-' + words[to]), o.w('drawing.elevation.' + to), upright(view), null, undefined, solid); }
      if (o.cuts) {
        const middle = [(box[0] + box[3]) / 2 + 0.013, (box[1] + box[4]) / 2 + 0.017];
        for (const [axis, name] of [['y', 'a'], ['x', 'b']]) { const s = views.section({ axis, turn: own }, own, middle); await draw(free('sektion-' + name), o.w('drawing.section', { name: name.toUpperCase() }), upright(s.view), s.near, undefined, solid); }
      }
      return { list, left: Array.from(new Set(left)) };
    }
    return { GROUND, make, linesPath, ringsPath };
  });
})();
