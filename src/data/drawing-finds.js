// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What *Bygg delar* knows of a drawing's finds beside the recognition itself (data/drawing-parts), shared by its panel
 * (ui/bearbeta/drawing-parts) and by the command read_drawing_parts (data/commands-underlays, P-2819): the measures a plan does not
 * say, what the storey has already, which of the file's drawings lies where, the types the sizes get, and the finds in words.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/drawing-finds', ['data/drawing-parts', 'data/underlays', 'ui/i18n'], (parts, underlays, i18n) => {
    const t = (key, params) => D.t(key, params); const say = (key, params) => t('model.plan.parts.' + key, params);
    /** The measures, with the roles that need them and the values they start with (metres). */
    const MEASURES = { wallHeight: { roles: ['wall', 'column'], value: 3 }, doorHeight: { roles: ['wall', 'door'], value: 2.1 }, windowHeight: { roles: ['window'], value: 1.2 }, sill: { roles: ['window'], value: 0.9 }, slabThickness: { roles: ['slab'], value: 0.25 }, stairRise: { roles: ['stair'], value: 3 } };
    const mm = (v) => i18n.formatNumber(Math.round(v * 1000));
    const metres = (v) => i18n.formatNumber(Math.round(v * 100) / 100);

    /**
     * What the storey has already, so that a drawing built twice gives nothing twice: its walls with their thickness, and its other
     * parts' outlines, with those the change set has drafted on it.
     * @param {any} plan the storey of data/ifc-step's `plan` @param {any[]} ops the change set's steps @param {string} storey
     * @param {(p: number[]) => number[]} back from the storey's plane to the one shown
     */
    function existingOf(plan, ops, storey, back) {
      const out = { walls: /** @type {any[]} */ ([]), columns: /** @type {any[]} */ ([]), slabs: /** @type {any[]} */ ([]), roofs: /** @type {any[]} */ ([]), holes: ((plan && plan.floorVoids) || []).map((x) => x.ring.map(back)), ramps: /** @type {any[]} */ ([]), rails: /** @type {any[]} */ ([]), spaces: /** @type {any[]} */ ([]), stairs: /** @type {any[]} */ ([]), tags: /** @type {string[]} */ ([]), openings: /** @type {any[]} */ ([]) };
      const rings = new Map();
      for (const x of (plan && plan.outlines) || []) {
        const ring = x.rings && x.rings[0]; if (!ring) continue;
        if (/Wall/.test(x.type)) { if (!rings.has(x.id)) rings.set(x.id, []); rings.get(x.id).push(...ring); }
        // A railing is drawn in pieces, and lies where all of them do.
        if (/Railing/.test(x.type)) { out.rails.push(x.rings.flat().map(back)); continue; }
        const list = /Column/.test(x.type) ? out.columns : /Slab|Roof/.test(x.type) && x.over ? out.roofs : /Slab/.test(x.type) ? out.slabs : /Space/.test(x.type) ? out.spaces : /Stair/.test(x.type) ? out.stairs : /Ramp/.test(x.type) ? out.ramps : null;
        if (list) list.push(ring.map(back));
      }
      for (const x of (plan && plan.axes) || []) {
        if (!/Wall/.test(x.type) || !x.pts || x.pts.length < 2) continue;
        const a = x.pts[0]; const b = x.pts[x.pts.length - 1]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const off = (rings.get(x.id) || []).map((p) => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l);
        out.walls.push({ id: x.id, pts: x.pts.map(back), t: off.length ? Math.max(...off) - Math.min(...off) : 0.2 });
      }
      for (const x of (plan && plan.grids) || []) if (x.tag) out.tags.push(String(x.tag));
      const middle = (a, u, w) => back([a[0] + u[0] * w / 2, a[1] + u[1] * w / 2]);
      for (const x of (plan && plan.fills) || []) if (x.origin) out.openings.push({ at: middle(x.origin, [Math.cos(x.angle || 0), Math.sin(x.angle || 0)], x.width || 0) });
      const box = (p, r) => [[p[0] - r, p[1] - r], [p[0] + r, p[1] - r], [p[0] + r, p[1] + r], [p[0] - r, p[1] + r]].map(back);
      const drafted = new Map(); const stairs = new Set(); const floors = new Set(((plan && plan.outlines) || []).filter((x) => /Slab/.test(x.type)).map((x) => x.id));
      for (const op of D.require('ai/many-steps').each(ops)) {
        if (op.tool === 'create_grid' && op.container === storey) for (const x of (op.u_axes || []).concat(op.v_axes || [])) out.tags.push(String(x.tag));
        if (op.tool === 'create_opening' && drafted.has(op.wall_id)) {
          const w = drafted.get(op.wall_id); const l = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) || 1; const u = [(w.end[0] - w.start[0]) / l, (w.end[1] - w.start[1]) / l];
          out.openings.push({ at: middle([w.start[0] + u[0] * op.offset, w.start[1] + u[1] * op.offset], u, Number(op.width || op.diameter) || 0.9) });
        }
        if (op.tool === 'create_element' && op.ifc_class === 'IfcStair' && op.storey === storey) stairs.add(op.ref);
        if (op.tool === 'create_element' && /^IfcStair/.test(op.ifc_class) && op.at && op.stair && (op.storey === storey || stairs.has(op.part_of))) {
          // Its first flight's middle, or a spiral's centre, which a drawing read again has too.
          const st = op.stair; const a = (Number(op.rotation) || 0) * Math.PI / 180; const l = st.end || st.spiral ? 0 : ((st.first || st.risers || 2) - 1) * (st.tread_length || 0.27) / 2;
          out.stairs.push(box(st.end ? [(op.at[0] + st.end[0]) / 2, (op.at[1] + st.end[1]) / 2] : [op.at[0] + Math.cos(a) * l, op.at[1] + Math.sin(a) * l], 0.1));
        }
        if (op.tool === 'create_slab_opening' && op.outline && floors.has(op.slab_id)) out.holes.push(op.outline.map(back));
        if (op.storey !== storey) continue;
        if (op.tool === 'create_element' && op.ifc_class === 'IfcRamp' && op.at && op.ramp) { const a = (Number(op.rotation) || 0) * Math.PI / 180; const l = (op.ramp.length || 0) / 2; out.ramps.push(box([op.at[0] + Math.cos(a) * l, op.at[1] + Math.sin(a) * l], 0.1)); }
        if (op.tool === 'create_element' && op.ifc_class === 'IfcRailing' && op.railing && op.railing.path) out.rails.push(op.railing.path.map(back));
        if (op.tool === 'create_roof' && op.outline) out.roofs.push(op.outline.map(back));
        if (op.tool === 'create_wall' && op.start && op.end) { drafted.set(op.ref, op); out.walls.push({ id: op.ref, pts: parts.axisOf(op).map(back), t: op.thickness || 0.2 }); }
        if (op.tool === 'create_slab' && op.ref) floors.add(op.ref); if (op.tool === 'create_slab' && op.outline) out.slabs.push(D.require('data/arc-outline').chords(op.outline).map(back));
        if (op.tool === 'create_element' && op.ifc_class === 'IfcColumn') { const o = op.shape && op.shape.outline; if (op.at) out.columns.push(box(op.at, 0.05)); else if (o) out.columns.push(o.map(back)); }
        if (op.tool === 'create_spaces') for (const x of op.rooms || []) if (x.at) out.spaces.push(box(x.at, 0.05));
      }
      return out;
    }
    /**
     * The grids of the building besides a storey's own, those the change set drafts among them: their lines in the plane shown, and a name no grid has.
     * @param {Array<{key: string, plan: any}>} storeys @param {any[]} ops @param {string} key the storey the parts go to @param {any} shown the plan whose plane the lines are given in @param {string} base
     * @returns {{lines: any[], name: string}}
     */
    function gridsBeside(storeys, ops, key, shown, base) {
      const names = new Set(); const plans = [];
      for (const x of storeys) {
        const drafted = (ops || []).filter((op) => op && op.tool === 'create_grid' && op.container === x.key); for (const g of (x.plan.grids || [])) names.add(g.name); for (const op of drafted) names.add(op.name);
        if (x.key !== key) plans.push(Object.assign({}, x.plan, { grids: (x.plan.grids || []).concat(drafted.flatMap((op) => (op.u_axes || []).concat(op.v_axes || []).filter((a) => a.start && a.end).map((a) => ({ tag: a.tag, pts: [a.start, a.end] })))) }));
      }
      let name = base; for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
      return { lines: shown ? D.require('data/page-storeys').axesOf(plans, shown) : [], name };
    }
    /** A storey's height to the next one above, when that is a storey's height; else 3 m. @param {any} plan data/ifc-step's storey @param {any[]} plans every storey's @param {boolean} [exact] to the millimetre, as a stair needs it */
    function heightOf(plan, plans, exact = false) {
      const z = (p) => (p && p.elevation !== null && p.elevation !== undefined ? Number(p.elevation) : NaN);
      const own = z(plan); const up = plans.map(z).filter((v) => v > own + 0.5).sort((a, b) => a - b)[0] - own;
      return up >= 2 && up <= 8 ? Math.round(up * (exact ? 1000 : 100)) / (exact ? 1000 : 100) : MEASURES.wallHeight.value;
    }
    /**
     * Which of the file's drawings lies where the model has it, in the underlay as it is: noted when it was moved there, else the plan
     * nearest the storey's parts; -1 for none. @param {any[]} drawings data/drawings-apart's @param {any} item the underlay @param {any} plan the storey's
     */
    function lying(drawings, item, plan) {
      const list = drawings || []; if (list[item.drawing] && list[item.drawing].offset) return item.drawing;
      const pts = ((plan && plan.outlines) || []).flatMap((x) => (x.rings && x.rings[0]) || []); const { to } = underlays.transformOf(item);
      let best = -1; let near = Infinity;
      const mid = [0, 1].map((k) => { let lo = Infinity; let hi = -Infinity; for (const p of pts) { lo = Math.min(lo, p[k]); hi = Math.max(hi, p[k]); } return (lo + hi) / 2; });
      list.forEach((d, i) => {
        if (!d.offset || d.kind === 'other') return;
        const at = to([(d.box[0] + d.box[2]) / 2, (d.box[1] + d.box[3]) / 2]); const far = pts.length ? Math.hypot(at[0] - mid[0], at[1] - mid[1]) : Math.hypot(d.offset[0], d.offset[1]);
        if (far < near) { near = far; best = i; }
      });
      return best;
    }
    /** Where the underlay's origin goes for a drawing of the file to lie where the model has it; null when the file does not say. @param {any[]} drawings @param {any} item @param {any} plan @param {number} i @returns {{origin: number[], moved: boolean}|null} */
    function laid(drawings, item, plan, i) {
      const d = (drawings || [])[i]; const was = d && d.offset ? lying(drawings, item, plan) : -1;
      if (was < 0) return null;
      const { to } = underlays.transformOf(item); const a = to(drawings[was].offset); const b = to(d.offset); const by = [a[0] - b[0], a[1] - b[1]];
      return { origin: [item.origin[0] + by[0], item.origin[1] + by[1]], moved: Math.hypot(by[0], by[1]) >= 1e-6 };
    }
    /** The name of the type a door or a window gets that the model has no type for. @param {any} x @param {Record<string, number>} measures */
    const typeName = (x, measures) => say('type.name.' + x.kind, { w: String(Math.round(x.width * 1000)), h: String(Math.round((x.height || measures[x.kind + 'Height']) * 1000)) }) + (x.operation ? ', ' + say('op.' + x.operation) : '');
    /** The type of each size: the one chosen before, the model's own that fits, and for a door or a window without one a new. @param {any} finds @param {(kind: string) => any[]} typesOf the model's types of a kind @param {Record<string, string>} chosen @param {Record<string, number>} measures */
    function chosenTypes(finds, typesOf, chosen, measures) {
      const out = {}; const sizes = finds ? parts.sizesOf(finds) : { walls: [], fills: [] };
      for (const x of sizes.walls.concat(sizes.fills)) {
        const list = typesOf(x.kind); const kept = chosen[x.key];
        if (kept === '' || kept === 'new' || list.some((y) => y.ref === kept)) { out[x.key] = kept; continue; }
        const named = x.kind === 'wall' ? null : list.find((y) => y.name === typeName(x, measures));
        out[x.key] = named ? named.ref : parts.typeFor(x, list) || (x.kind === 'wall' ? '' : 'new');
      }
      return out;
    }
    /** A find in words. @param {any} x */
    function labelOf(x) {
      const op = x.operation ? ', ' + say('op.' + x.operation) : '';
      switch (x.kind) {
        case 'wall': return say(x.through ? 'find.wall.bent' : 'find.wall', { t: mm(x.t), l: metres(x.length) });
        case 'column': return say('find.column.' + x.profile, { x: mm(x.x || 0), y: mm(x.y || 0), d: mm(2 * (x.radius || 0)) });
        case 'axis': return say('find.axis', { tag: x.tag });
        case 'space': return `${[x.number, x.name].filter(Boolean).join(' ') || t('model.edit.space.name.default')}, ${metres(x.area)} m²`;
        case 'stair': return say('find.stair', { n: x.n, w: mm(x.width), g: mm(x.going) }) + (x.spiral ? ', ' + say('find.stair.spiral', { a: Math.round((x.n - 1) * x.spiral.step * 180 / Math.PI), side: say('find.stair.' + (x.spiral.dir > 0 ? 'left' : 'right')) }) : '') + x.turns.map((q) => ', ' + say('find.stair.' + (q.winders ? 'winding' : q.type), { side: q.side ? say('find.stair.' + q.side) : '' })).join('');
        case 'ramp': return say('find.ramp', { w: mm(x.width), l: metres(x.length) }) + (x.rise ? ', ' + say('find.ramp.rise', { h: mm(x.rise) }) : '');
        case 'railing': return say('find.railing', { l: metres(x.length), h: mm(x.height) });
        case 'slab': case 'hole': case 'deck': case 'canopy': return `${say('find.' + x.kind)}, ${metres(parts.areaOf(x.ring))} m²`;
        default: return say('find.' + x.kind, { w: mm(x.width) }) + op;
      }
    }
    /** What is told of a find that is no doubt about it: a column outside the outer walls, and the words that stand there. @param {any} x @returns {string[]} */
    const signed = (z) => (z < 0 ? '−' : '+') + metres(Math.abs(z)); const aboutOf = (x) => (x.outside ? [say(x.said ? 'about.outside.said' : 'about.outside', { text: x.said || '' })] : x.said ? [say('about.said', { text: x.said })] : []).concat(x.level && x.kind === 'space' ? [say('about.level', { h: signed(x.level) })] : [], x.holes ? [say('about.holes', { a: metres(x.holes) })] : [], x.outdoor ? [say('about.outdoor')] : [], x.kind === 'wall' && x.base ? [say('about.base', { h: signed(x.base) })] : [], x.parapet ? [say('about.parapet')] : [], x.kind === 'hole' && x.signs ? [say('about.signs', { list: x.signs.map((w) => say('sign.' + w)).join(', ') })] : []);
    return { gridsBeside, aboutOf, MEASURES, existingOf, heightOf, lying, laid, typeName, chosenTypes, labelOf };
  });
})();
