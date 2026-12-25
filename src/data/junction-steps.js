// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A junction's or a roundabout's geometry (data/junction) as the steps that write it (Väg 30, P-1964), in IFC's own words: an IfcRoadPart
 * INTERSECTION or ROUNDABOUT, each mouth's courses under a surface of triangles (create_surface_layer) in one pavement, the kerbs round the
 * corners, an IfcReferent INTERSECTION on each line (mark_junction), and for a roundabout its circle as an IfcAlignment, the ring and
 * its kerbs swept along it as any road's, and its island as a CENTRALISLAND. A traffic island in a mouth is a TRAFFICISLAND that stands on the courses. What is swept along the lines already is cut where the
 * junction lies. Pure functions; metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/junction-steps', ['data/junction', 'data/split-along', 'data/alignment-draft'], (junction, splits, drafts) => {
    const tidy = (/** @type {number} */ v, n = 6) => Number(v.toFixed(n)) + 0;
    /** What stands along a road's side and stops at a mouth. */
    const EDGE = ['IFCKERB', 'IFCRAILING', 'IFCWALL'];
    /** The markings that the core never cuts in two (its SYMBOLS). */
    const WHOLE = ['SYMBOLMARKING', 'TAG', 'MARK'];

    /**
     * What is swept along lines, in the file and after the steps, and not a part of a pavement there: that is cut as one.
     * @param {any[]} ops @param {Array<{id: number, line: number, from: number, to: number, kind: string, left: number}>} file data/ifc-details' `sweptall`
     * @returns {Array<{id: any, line: any, from: number, to: number|null, kind: string, left: number}>} to null: to the line's end
     */
    function runsOf(ops, file) {
      const kinds = new Map(file.map((x) => [String(x.id), { kind: x.kind, left: x.left }])); const gone = new Set();
      for (const op of ops) {
        if (op.tool === 'create_element' && op.shape && op.shape.alignment && op.ref) kinds.set(String(op.ref), { kind: String(op.ifc_class).toUpperCase(), left: Number(op.shape.alignment.offset_lateral) || 0 });
        else if (op.tool === 'create_pavement' && op.ref) { kinds.set(String(op.ref), { kind: 'IFCPAVEMENT', left: 0 }); for (const id of op.ids) gone.add(String(id)); }
        else if (op.tool === 'split_along') for (const ref of op.refs || []) { const was = kinds.get(String(op.id)); if (was) kinds.set(String(ref), was); }
        else if (op.tool === 'delete_elements') for (const id of op.ids) gone.add(String(id));
      }
      const all = splits.after(ops, new Map(file.map((x) => [String(x.id), { line: x.line, from: x.from, to: x.to }])));
      return Array.from(all, ([id, r]) => Object.assign({ id: /^\d+$/.test(id) ? Number(id) : id }, r, kinds.get(id) || { kind: '', left: 0 })).filter((r) => !gone.has(String(r.id)));
    }
    /** The stretches of the lines the junction takes: {line, from, to, side} with side 1 or -1 where only what stands on that side goes. @param {any} got @param {any} o stepsOf's */
    function stretchesOf(got, o) {
      if (got.kind === 'roundabout') return o.lines.map((/** @type {any} */ x) => { const reach = (/** @type {number} */ out) => { const m = got.mouths.find((/** @type {any} */ y) => y.arm.line === x.line && y.arm.out === out); return m ? m.end : got.outer; }; return { x, from: Math.max(0, x.at - reach(-1)), to: Math.min(x.line.length, x.at + reach(1)), side: 0 }; });
      const [main, side] = o.lines; const reach = (/** @type {number} */ out) => { const m = got.mouths.find((/** @type {any} */ y) => y.arm.out === out); return m ? m.end : main.width / 2; };
      return [{ x: side, from: Math.max(0, side.at - reach(-1)), to: Math.min(side.line.length, side.at + reach(1)), side: 0 }].concat(got.mouths.map((/** @type {any} */ m) => ({ x: main, from: m.from, to: m.to, side: m.way })));
    }
    /** What is cut away: the runs of each stretch. @param {any} got @param {any} o @param {any[]} runs */
    const cutsOf = (got, o, runs) => stretchesOf(got, o).map((/** @type {any} */ s) => ({ from: s.from, to: s.to, runs: runs.filter((r) => s.x.names.includes(String(r.line)) && (!s.side || (EDGE.includes(r.kind) && Math.sign(r.left) === s.side))).map((r) => ({ id: r.id, from: r.from, to: r.to === null ? s.x.line.length : r.to })).filter((r) => Math.min(s.to, r.to) - Math.max(s.from, r.from) >= 0.01) }));

    /** The points of faces, however deep they lie. @param {any} x @returns {number[][]} */
    const pointsOf = (x) => (Array.isArray(x) ? (typeof x[0] === 'number' ? [x] : x.flatMap(pointsOf)) : []);
    /**
     * The road markings there are, in the file and after the steps, each with all it goes with: what it lies on, the pavement that is
     * a part of, and the parts a cut has made of them. @param {any[]} ops @param {any[]} things data/ifc-details' `followers`, one a line
     * @returns {Array<{id: string, name: string, kind: string, hosts: Set<string>, points: number[][]}>}
     */
    function marksOf(ops, things) {
      const out = /** @type {Map<string, any>} */ (new Map()); const whole = new Map();
      const lie = (/** @type {any} */ id, /** @type {string} */ name, /** @type {any} */ kind, /** @type {any} */ on, /** @type {any} */ faces) => { const up = whole.get(String(on)); out.set(String(id), { id: String(id), name, kind: String(kind || '').toUpperCase(), hosts: new Set(up ? [String(on), up] : [String(on)]), points: pointsOf(faces || []) }); };
      for (const x of things) { for (const p of x.pavements || []) for (const c of p.courses) whole.set(String(c), String(p.id)); for (const f of x.features || []) lie(f.id, f.name, f.kind, f.on, f.faces); }
      const joins = (/** @type {any[]} */ from, /** @type {any[]} */ to) => { for (const m of out.values()) if (from.some((x) => m.hosts.has(String(x)))) for (const x of to) m.hosts.add(String(x)); };
      for (const op of ops) {
        if (op.tool === 'create_surface_feature' && op.ref) lie(op.ref, op.name || '', op.kind, op.element, op.faces);
        else if (op.tool === 'edit_surface_feature' && op.faces && out.has(String(op.id))) out.get(String(op.id)).points = pointsOf(op.faces);
        else if (op.tool === 'create_pavement' && op.ref) { for (const id of op.ids) whole.set(String(id), String(op.ref)); joins(op.ids, [op.ref]); }
        else if (op.tool === 'split_along') joins([op.id], op.refs || []);
        else if (op.tool === 'delete_elements') for (const id of op.ids) out.delete(String(id));
      }
      return Array.from(out.values());
    }
    /**
     * What becomes of the markings that lie both in the junction and outside it (split_along): a line is cut where the road is and stays on the road
     * that remains, but a symbol goes whole with the part its middle lies on. @param {any} got @param {any} o stepsOf's @param {any[]} runs @param {any[]} marks marksOf's
     * @returns {Array<{id: string, name: string, whole: boolean}>} the lines that are cut, and with whole the symbols that go though they reach outside
     */
    function crossedOf(got, o, runs, marks) {
      const out = new Map(); const ways = stretchesOf(got, o); const cuts = cutsOf(got, o, runs);
      cuts.forEach((/** @type {any} */ c, /** @type {number} */ i) => {
        if (!c.runs.length) return;
        for (const m of marks) {
          const mine = c.runs.filter((/** @type {any} */ r) => m.hosts.has(String(r.id))); if (!mine.length || !m.points.length || out.has(m.id)) continue;
          let [low, high] = [Infinity, -Infinity]; for (const p of m.points) { const { at } = drafts.nearest(ways[i].x.line, p); low = Math.min(low, at); high = Math.max(high, at); }
          const mid = (low + high) / 2; const whole = WHOLE.includes(m.kind); if (Math.max(0, c.from - low) + Math.max(0, high - c.to) <= 0.05) continue;
          if (mine.some((/** @type {any} */ r) => { const [a, b] = [Math.max(c.from, r.from), Math.min(c.to, r.to)]; return whole ? mid >= a && mid <= b : Math.min(high, b) - Math.max(low, a) > 0.05; })) out.set(m.id, { id: m.id, name: m.name, whole });
        }
      });
      return Array.from(out.values());
    }

    const element = (/** @type {any} */ storey, /** @type {string} */ cls, /** @type {string|null} */ type, /** @type {string} */ name, /** @type {any} */ outline, /** @type {any} */ alignment) => ({ storey, ifc_class: cls, predefined_type: type, object_type: null, type: null, name, at: null, z: null, rotation: null,
      shape: { profile: 'polygon', x: null, y: null, radius: null, outline, depth: null, along: null, alignment: Object.assign({ from: null, to: null, offset_lateral: null, offset_vertical: null, follow: 'profile' }, alignment) }, stair: null, part_of: null, host: null });

    /**
     * @param {any} got junctionOf's or roundaboutOf's, with `kind` junction or roundabout
     * @param {{name: string, road: any, roadName: string, lines: Array<{ref: any, names: string[], line: any, at: number, width: number}>, layers: Array<{key: string, thick: number, name: string, material: string, colour: string, category: string|null, styled: boolean}>,
     *   ring?: Array<{layer: string, outline: number[][]}>, kerb: {width: number, up: number, height: number}|null, island?: {up: number}|null, pavement: string, slope?: number, runs: any[]|null, words: Record<string, string>}} o road: the IfcRoad it lies in, null to make one; runs: runsOf's, null to leave what is there; slope: how far out the sides of the layers beside a mouth go for each metre down, 0 or none for plumb; a mouth's own `slope` goes before it
     * @returns {Array<{tool: string, args: any}>} a step's args may be a function of the refs of the steps before it, and of the step's just before it when that made several (a cut)
     */
    function stepsOf(got, o) {
      const steps = /** @type {any[]} */ ([]); const put = (/** @type {string} */ tool, /** @type {any} */ args) => { steps.push({ tool, args }); return steps.length - 1; };
      const spatial = (/** @type {any} */ more) => Object.assign({ long_name: null, description: null, object_type: null, usage_type: null, at: null, elevation: null, rotation: null }, more);
      const round = got.kind === 'roundabout'; const w = o.words;
      const road = o.road === null ? put('create_spatial', spatial({ ifc_class: 'IfcRoad', parent: null, name: o.roadName, predefined_type: null })) : -1;
      const part = put('create_spatial', (/** @type {any[]} */ refs) => spatial({ ifc_class: 'IfcRoadPart', parent: road < 0 ? o.road : refs[road], name: o.name, predefined_type: round ? 'ROUNDABOUT' : 'INTERSECTION', usage_type: 'REGION' }));
      const layer = (/** @type {number} */ home, /** @type {string} */ cls, /** @type {string|null} */ type, /** @type {string} */ name, /** @type {any} */ surface, /** @type {number} */ thick, /** @type {number|null} */ length, /** @type {any} */ under = null) => put('create_surface_layer', (/** @type {any[]} */ refs) => Object.assign({ storey: refs[home], ifc_class: cls, predefined_type: type, object_type: null, name, surface, thickness: tidy(thick), length: length === null ? null : tidy(length, 3), description: null }, under ? { underside: under.points } : {}));
      const of = /** @type {Record<string, number[]>} */ ({}); const kerbs = /** @type {number[]} */ ([]); const low = /** @type {number[]} */ ([]);
      const paved = (/** @type {number[]} */ ids, /** @type {string} */ name) => put('create_pavement', (/** @type {any[]} */ refs) => ({ ids: ids.map((i) => refs[i]), name, kind: o.pavement, object_type: null, description: null }));
      got.mouths.forEach((/** @type {any} */ m, /** @type {number} */ i) => {
        const name = got.mouths.length > 1 ? `${w.mouth} ${i + 1}` : w.mouth; const slope = (m.slope === undefined ? o.slope : m.slope) || 0; let down = 0; const ids = [];
        for (const y of o.layers) { const at = (/** @type {number} */ deep) => m.below(deep, slope); const id = layer(part, 'IfcCourse', 'PAVEMENT', `${name}, ${y.name}`, at(down), y.thick, null, slope ? at(down + y.thick) : null); down += y.thick; ids.push(id); (of[y.key] = of[y.key] || []).push(id); }
        if (ids.length) paved(ids, name);
        if (o.kerb) for (const k of [0, 1]) { const band = junction.kerbOf(m, k, o.kerb.width, o.kerb.up); kerbs.push(layer(part, 'IfcKerb', null, w.kerb, band.surface, o.kerb.height, band.length)); }
        if (m.island && o.island) {
          const { up } = o.island; const drawn = junction.islandOf(m, up, o.kerb ? o.kerb.width : 0); const named = got.mouths.length > 1 ? `${w.traffic} ${i + 1}` : w.traffic; const home = put('create_spatial', (/** @type {any[]} */ refs) => spatial({ ifc_class: 'IfcRoadPart', parent: refs[part], name: named, predefined_type: 'TRAFFICISLAND', usage_type: 'REGION' }));
          for (const band of drawn.kerbs) (o.kerb && o.kerb.up === up ? kerbs : low).push(layer(home, 'IfcKerb', null, w.kerb, band.surface, up, band.length)); layer(home, 'IfcEarthworksFill', null, w.paving, { points: drawn.fill.points, triangles: drawn.fill.triangles }, up, null);
        }
      });
      if (round) {
        // The circle begins in the middle of a mouth, so that no kerb between two mouths goes over its start.
        const first = got.mouths[0].angle; const long = 2 * Math.PI * got.middle; const ring = junction.circleOf(got, first);
        const circle = put('create_alignment', { name: o.name + ', ' + w.circle, description: null, start: ring.start, direction: ring.direction,
          horizontal: [{ type: 'arc', length: tidy(long), start_radius: tidy(got.middle), end_radius: null }], start_height: got.z, vertical: [{ type: 'gradient', length: null, start_gradient: 0 }], cant: null, rail_head_distance: null, start_station: 0 });
        const along = (/** @type {string} */ cls, /** @type {string|null} */ type, /** @type {string} */ name, /** @type {number[][]} */ outline, /** @type {any} */ more) => put('create_element', (/** @type {any[]} */ refs) => element(refs[part], cls, type, name, outline, Object.assign({ id: refs[circle] }, more)));
        const ids = (o.ring || []).map((y) => { const id = along('IfcCourse', 'PAVEMENT', `${w.ring}, ${(o.layers.find((x) => x.key === y.layer) || { name: y.layer }).name}`, y.outline, {}); (of[y.layer] = of[y.layer] || []).push(id); return id; }); if (ids.length) paved(ids, w.ring);
        const island = put('create_spatial', (/** @type {any[]} */ refs) => spatial({ ifc_class: 'IfcRoadPart', parent: refs[part], name: w.island, predefined_type: 'CENTRALISLAND', usage_type: 'REGION' }));
        const down = o.layers.reduce((s, y) => s + y.thick, 0); const inside = got.z + got.fall * got.ring / 2; let radius = got.inner; let top = inside;
        if (o.kerb) {
          const { width, up, height } = o.kerb; const half = width / 2; const outline = [[-half, -height], [half, -height], [half, 0], [-half, 0]].map((p) => p.map((v) => tidy(v))); radius -= width; top += up;
          kerbs.push(put('create_element', (/** @type {any[]} */ refs) => element(refs[island], 'IfcKerb', null, w.kerb, outline, { id: refs[circle], offset_lateral: tidy(got.ring / 2 + half), offset_vertical: tidy(got.fall * got.ring / 2 + up) })));
          const turn = (/** @type {number} */ a) => tidy((((a - first) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) * got.middle);
          got.mouths.forEach((/** @type {any} */ m, /** @type {number} */ i) => { const next = got.mouths[(i + 1) % got.mouths.length]; kerbs.push(along('IfcKerb', null, w.kerb, outline, { from: turn(m.to), to: turn(next.from), offset_lateral: tidy(-got.ring / 2 - half), offset_vertical: tidy(-got.fall * got.ring / 2 + up) })); });
        }
        if (radius > 0.1) layer(island, 'IfcEarthworksFill', null, w.fill, junction.discOf(got.centre, radius, top, first), Math.max(0.1, down + top - inside), null);
      }
      for (const [list, up] of /** @type {Array<[number[], number]>} */ ([[kerbs, o.kerb ? o.kerb.up : 0], [low, o.island ? o.island.up : 0]])) if (list.length) put('set_properties', (/** @type {any[]} */ refs) => ({ ids: list.map((i) => refs[i]), pset: 'Pset_KerbCommon', properties: [{ name: 'Upstand', value: up }] }));
      for (const y of o.layers) { put('assign', (/** @type {any[]} */ refs) => ({ ids: of[y.key].map((i) => refs[i]), storey: null, material: y.material, category: y.category })); if (!y.styled) put('set_material_style', { material: y.material, surface: { colour: y.colour } }); }
      put('mark_junction', (/** @type {any[]} */ refs) => ({ part: refs[part], lines: o.lines.map((x) => ({ alignment: x.ref, distance: tidy(Math.max(0, Math.min(x.line.length, x.at)), 3) })) }));
      if (o.runs) for (const c of cutsOf(got, o, o.runs)) steps.push(...junction.cutSteps(c.runs, c.from, c.to));
      return steps;
    }
    return { runsOf, stretchesOf, cutsOf, marksOf, crossedOf, stepsOf };
  });
})();
