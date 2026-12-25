// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Bygg's Kök och badrum (P-430), one of ui/bearbeta/build-tools' tools. A kitchen is a row along a wall between two clicks: a fridge
 * and freezer, a dishwasher, a sink and a cooker as chosen, base units that fill what is left, a worktop over them and wall units above,
 * kept together in an assembly; in a corner it goes on along the next wall from a corner unit, and with an island units stand before
 * the row, a wheelchair's turning circle from it to begin with. A bathroom is a row the same way: a shower or a bath in the corner where the row begins, a toilet, a
 * washbasin and a washing machine as chosen, the free length shared between them. While a row is drawn the tool looks for a place in
 * front of it for a wheelchair's turning circle, free of the storey's walls and what stands there, also what waits in Ändringar; a
 * shower level with the floor is free ground: 1.30 m across within a dwelling and
 * 1.50 m elsewhere, the measures Boverket's rules set (BFS 2024:12). A toilet, a washbasin, a shower, a bath or a washing machine is one element: a click where the middle
 * of its back stands and one the way it faces. Each has IFC's own class and type (IfcFurniture, IfcSanitaryTerminal,
 * IfcElectricAppliance) and a plain body of its outer size; the sizes to start from are common ones to change, not a standard's, and
 * the free space in front of each is for Möbelkontroll and the person to judge. A piece gets a type of its size (IfcSanitaryTerminalType
 * and so on, define_type_from_element), which the next of the same size takes, also one the file has already, unless the person chooses not to.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/fitout-tool', ['ui/base', 'ui/basic', 'data/draft-moves', 'data/port-uses'], (base, basic, moves, portUses) => {
    const { h, t, i18n } = base;
    const RAD = Math.PI / 180;
    /** The single elements: class, type and the size to start from (width along the wall, depth from it, height, underside), metres. */
    const SINGLE = {
      toilet: { cls: 'IfcSanitaryTerminal', type: 'TOILETPAN', width: 0.36, depth: 0.65, height: 0.42, z: 0, round: true },
      basin: { cls: 'IfcSanitaryTerminal', type: 'WASHHANDBASIN', width: 0.6, depth: 0.45, height: 0.15, z: 0.72 },
      shower: { cls: 'IfcSanitaryTerminal', type: 'SHOWER', width: 0.9, depth: 0.9, height: 0.03, z: 0 },
      bath: { cls: 'IfcSanitaryTerminal', type: 'BATH', width: 1.6, depth: 0.7, height: 0.55, z: 0 },
      washer: { cls: 'IfcElectricAppliance', type: 'WASHINGMACHINE', width: 0.6, depth: 0.6, height: 0.85, z: 0 },
    };
    const WHAT = ['kitchen', 'bathroom', ...Object.keys(SINGLE)];
    /** The turning circle of a wheelchair (m across): within a dwelling and elsewhere (BFS 2024:12). */
    const TURN = { home: 1.3, other: 1.5 };
    /** The least gap between the pieces of a bathroom, and what stands in the way of the circle, below this height over the storey. */
    const GAP = 0.1; const LOW = 1.5;
    const OBSTACLE = /^Ifc(Wall|CurtainWall|Column|Plate|Stair|Railing|SanitaryTerminal|ElectricAppliance|Furniture|FurnishingElement|SystemFurnitureElement)/i;
    /** What a kitchen may have, each as wide as a unit. */
    const PARTS = ['fridge', 'dishwasher', 'sink', 'cooker'];
    /** What a kitchen's rows may be. */
    const FORMS = ['row', 'corner', 'island'];
    /** A shower's floor no higher than this (m) is level with the room's: a wheelchair turns on it. */
    const LEVEL = 0.03;
    /** A gap narrower than this along the wall is left without a unit, and the slab of the worktop. */
    const NARROW = 0.15; const TOP = 0.04;
    const tidy = (v) => Math.round(v * 1e6) / 1e6 + 0;
    const defaults = () => ({ what: 'kitchen', name: '', side: 'left', unit: 0.6, depth: 0.6, height: 0.9, fridge: true, fridgeHeight: 2, dishwasher: true, sink: true, cooker: true, wall: true, wallZ: 1.45, wallHeight: 0.7, wallDepth: 0.35, wet: 'shower', washer: false, turn: 'home', types: true, ports: true,
      form: 'row', leg: 1.8, gap: 1.3, islandLength: 1.8, islandDepth: 0.9, single: Object.fromEntries(Object.entries(SINGLE).map(([k, x]) => [k, { width: x.width, depth: x.depth, height: x.height, z: x.z }])) });

    /**
     * The row along a wall of a length, from its start: what stands where. Units as wide as the choice or less fill what the
     * appliances leave, first between the sink and the cooker, where one works, then beside them.
     * @param {number} length @param {any} o @returns {Array<{kind: string, from: number, width: number}>|{needs: number}} needs: metres too few
     */
    function rowOf(length, o) {
      const own = PARTS.filter((k) => o[k]); const left = tidy(length - own.length * o.unit);
      if (left < -1e-6) return { needs: tidy(own.length * o.unit) };
      const n = left < NARROW ? 0 : Math.ceil(left / o.unit - 1e-6); const width = n ? left / n : 0;
      const slots = [0, 0, 0];
      for (let i = 0; i < n; i++) slots[[1, 1, 0, 2][i % 4]] += 1;
      const units = (/** @type {number} */ k) => Array.from({ length: slots[k] }, () => 'unit');
      const has = (/** @type {string} */ k) => (o[k] ? [k] : []);
      let from = 0;
      return [...has('fridge'), ...units(0), ...has('dishwasher'), ...has('sink'), ...units(1), ...has('cooker'), ...units(2)].map((kind) => {
        const w = kind === 'unit' ? width : o.unit; const out = { kind, from: tidy(from), width: tidy(w) }; from += w; return out;
      });
    }
    /**
     * The bathroom's row along a wall of a length, from its start: the shower or the bath in the corner, then the toilet, the basin and
     * the washing machine, the free length shared after each (before the first too when nothing stands in the corner).
     * @param {number} length @param {any} o @returns {Array<{kind: string, from: number, width: number}>|{needs: number}} needs: metres too few
     */
    function bathOf(length, o) {
      const kinds = [...(o.wet === 'none' ? [] : [o.wet]), 'toilet', 'basin', ...(o.washer ? ['washer'] : [])];
      const gaps = kinds.length + (o.wet === 'none' ? 1 : 0); const sum = kinds.reduce((w, k) => w + o.single[k].width, 0);
      const gap = (length - sum) / gaps;
      if (gap < GAP - 1e-6) return { needs: tidy(sum + gaps * GAP) };
      let from = o.wet === 'none' ? gap : 0;
      return kinds.map((kind) => { const width = o.single[kind].width; const out = { kind, from: tidy(from), width }; from += width + gap; return out; });
    }
    /** Whether a point lies within a ring. @param {number[]} p @param {number[][]} ring */
    const within = (p, ring) => ring.reduce((is, a, i) => { const b = ring[(i + 1) % ring.length]; return (a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) ? !is : is; }, false);
    /** How far a point lies from a ring's edge. @param {number[]} p @param {number[][]} ring */
    const apart = (p, ring) => ring.reduce((least, a, i) => {
      const b = ring[(i + 1) % ring.length]; const d = [b[0] - a[0], b[1] - a[1]]; const l2 = d[0] * d[0] + d[1] * d[1];
      const f = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2)) : 0;
      return Math.min(least, Math.hypot(p[0] - a[0] - f * d[0], p[1] - a[1] - f * d[1]));
    }, Infinity);
    /** Whether the way from a to b crosses a ring. */
    const crosses = (a, b, ring) => ring.some((c, i) => {
      const d = ring[(i + 1) % ring.length]; const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
    });
    /**
     * Where a turning circle stands free before a row: its middle in the row's own directions (along it, out from the wall), the nearest
     * to the row and to its middle, or null. @param {number} length @param {number} depth how far out the row reaches
     * @param {number} across the circle's diameter @param {(d: number, out: number) => number[]} at the row's place in the plane
     * @param {number[][][]} pieces the row's own, from above @param {number[][][]} others the walls and what else stands there
     */
    function turnOf(length, depth, across, at, pieces, others) {
      const r = across / 2; const n = Math.max(1, Math.round(length / 0.05)); const steps = Math.ceil((depth + 0.3) / 0.05);
      const along = Array.from({ length: n + 1 }, (_x, i) => (length * i) / n).sort((a, b) => Math.abs(a - length / 2) - Math.abs(b - length / 2));
      const near = others.filter((ring) => apart(at(length / 2, depth), ring) < length + depth + across * 2 || within(at(length / 2, depth), ring));
      for (let k = 0; k <= steps; k++) {
        for (const d of along) {
          const out = r + 0.05 * k; const p = at(d, out);
          if (pieces.concat(near).some((ring) => within(p, ring) || apart(p, ring) < r - 1e-3)) continue;
          // Not in the room on the other side of a wall.
          if (near.some((ring) => crosses(at(d, 0.02), p, ring))) continue;
          return p;
        }
      }
      return null;
    }
    /** What stands on the storey seen from above: the plan's outlines low enough to be in the way, and the walls drawn since. @param {any} plan @param {any[]} ops @param {string|null} storey @param {any[]} types */
    function obstaclesOf(plan, ops, storey, types) {
      const out = ((plan && plan.outlines) || []).filter((x) => OBSTACLE.test(x.type) && !(Number(x.from) > LOW)).map((x) => (x.rings || [])[0]).filter((ring) => ring && ring.length >= 3);
      for (const op of ops) {
        if (!op || op.tool !== 'create_wall' || (op.storey || null) !== storey || op.through || !op.start || !op.end) continue;
        const type = op.type ? types.find((x) => String(x.ref) === String(op.type)) || {} : {}; const w = (Number(op.thickness || type.thickness) || 0.2) / 2;
        const l = Math.hypot(op.end[0] - op.start[0], op.end[1] - op.start[1]) || 1; const n = [(-(op.end[1] - op.start[1]) / l) * w, ((op.end[0] - op.start[0]) / l) * w];
        out.push([[op.start[0] + n[0], op.start[1] + n[1]], [op.end[0] + n[0], op.end[1] + n[1]], [op.end[0] - n[0], op.end[1] - n[1]], [op.start[0] - n[0], op.start[1] - n[1]]]);
      }
      return out.concat(waitingOf(ops, storey, types));
    }
    /** The size a type of this tool has in its name (`typed`), or null. */
    const sizeOf = moves.sizeOf;
    /**
     * The fittings and the furniture that the change set makes on a storey, from above, where its steps leave them (data/draft-moves).
     * A shower level with the floor is left out.
     * @param {any[]} ops @param {string|null} storey @param {any[]} types @returns {number[][][]}
     */
    function waitingOf(ops, storey, types) {
      return moves.settled(ops, types).filter((op) => op.tool === 'create_element' && op.shape && !op.shape.path && op.shape.along !== 'x' && OBSTACLE.test(op.ifc_class || '') && (op.storey || null) === storey && !(op.z > LOW)
        && !(op.predefined_type === 'SHOWER' && op.shape.depth <= LEVEL + 1e-9)).map((op) => {
        const s = op.shape;
        if (s.profile === 'polygon') return s.outline;
        const [x, y] = s.radius && !s.x ? [s.radius, s.radius] : [s.x / 2, s.y / 2]; const [c, d] = [Math.cos((op.rotation || 0) * RAD), Math.sin((op.rotation || 0) * RAD)]; const at = op.at || [0, 0];
        return [[-x, -y], [x, -y], [x, y], [-x, y]].map((p) => [at[0] + p[0] * c - p[1] * d, at[1] + p[0] * d + p[1] * c]);
      });
    }
    /** The row's directions: a place `d` along it and `out` from the wall. @param {number[]} a @param {number[]} b @param {string} side */
    function placer(a, b, side) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const way = side === 'left' ? 1 : -1;
      return (/** @type {number} */ d, /** @type {number} */ out) => [tidy(a[0] + u[0] * d - u[1] * out * way), tidy(a[1] + u[1] * d + u[0] * out * way)];
    }
    /** The row's pieces from above. @param {any[]} list @param {any} o @param {(d: number, out: number) => number[]} at */
    const ringsOf = (list, o, at, depth = o.depth) => list.map((x) => { const out = o.what === 'bathroom' ? o.single[x.kind].depth : depth; return [at(x.from, 0), at(x.from, out), at(x.from + x.width, out), at(x.from + x.width, 0)]; });

    /** One box of the row as create_element's args. */
    const element = (storey, cls, type, own, name, place, shape) => ({ tool: 'create_element', args: { storey, ifc_class: cls, predefined_type: type, object_type: own, type: null, name, at: place.at, z: place.z, rotation: place.rotation, shape, stair: null, part_of: null, host: null } });
    const box = (x, y, depth) => ({ profile: 'rectangle', x: tidy(x), y: tidy(y), radius: null, outline: null, depth: tidy(depth), along: 'z' });

    /**
     * The kitchen's rows: one along the wall, in a corner a second one along the next wall from a corner unit at the second click, or an
     * island of units before the row. Each runs from a to b with the room on the same side, `list` its units, `wall` whether
     * wall units hang over it. @param {number[]} a @param {number[]} b @param {any} o @returns {Array<{a: number[], b: number[], depth: number, wall: boolean, list: any[]}>|{needs: number, of?: string}}
     */
    function legsOf(a, b, o) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const at = placer(a, b, o.side); const corner = o.form === 'corner';
      const list = rowOf(tidy(corner ? l - o.depth : l), o);
      if (!Array.isArray(list)) return { needs: tidy(list.needs + (corner ? o.depth : 0)) };
      const units = (/** @type {number} */ length) => /** @type {any[]} */ (rowOf(tidy(length), Object.assign({}, o, Object.fromEntries(PARTS.map((k) => [k, false])))));
      const out = [{ a, b, depth: o.depth, wall: o.wall, list }];
      if (corner) {
        if (o.leg < o.depth + NARROW - 1e-6) return { needs: tidy(o.depth + NARROW), of: 'leg' };
        list.push({ kind: 'corner', from: tidy(l - o.depth), width: o.depth });
        out.push({ a: at(l, o.depth), b: at(l, o.leg), depth: o.depth, wall: o.wall, list: units(o.leg - o.depth) });
      } else if (o.form === 'island') {
        if (o.islandLength < NARROW - 1e-6) return { needs: NARROW, of: 'island' };
        const out2 = o.depth + o.gap;
        out.push({ a: at((l - o.islandLength) / 2, out2), b: at((l + o.islandLength) / 2, out2), depth: o.islandDepth, wall: false, list: units(o.islandLength) });
      }
      return out;
    }
    /** A kitchen's steps from a to b along the wall, or {needs}. @param {number[]} a @param {number[]} b @param {any} o @param {string|null} storey */
    function kitchen(a, b, o, storey) {
      const legs = legsOf(a, b, o);
      if (!Array.isArray(legs)) return legs;
      const word = (k) => t('model.edit.fitout.part.' + k); const steps = []; const under = o.height - TOP;
      for (const leg of legs) {
        const at = placer(leg.a, leg.b, o.side); const rotation = tidy((Math.atan2(leg.b[1] - leg.a[1], leg.b[0] - leg.a[0]) / RAD + 360) % 360);
        /** @param {string} k the word @param {string} cls @param {string|null} type null: the furniture's own type, by its word */
        const put = (k, cls, type, x, z, depth, height) => steps.push(element(storey, cls, type || 'USERDEFINED', type ? null : word(k), word(k), { at: at(x.from + x.width / 2, depth / 2), z: tidy(z), rotation }, box(x.width, depth, height)));
        for (const x of leg.list) {
          if (x.kind === 'fridge') put('fridge', 'IfcElectricAppliance', 'FRIDGE_FREEZER', x, 0, leg.depth, o.fridgeHeight);
          else if (x.kind === 'cooker') put('cooker', 'IfcElectricAppliance', 'ELECTRICCOOKER', x, 0, leg.depth, o.height);
          else if (x.kind === 'dishwasher') put('dishwasher', 'IfcElectricAppliance', 'DISHWASHER', x, 0, leg.depth, under);
          else { put(x.kind === 'corner' ? 'corner' : 'unit', 'IfcFurniture', null, x, 0, leg.depth, under); if (x.kind === 'sink') put('sink', 'IfcSanitaryTerminal', 'SINK', x, under, leg.depth, TOP); }
          if (leg.wall && !['fridge', 'cooker', 'corner'].includes(x.kind)) put('wall', 'IfcFurniture', null, x, o.wallZ, o.wallDepth, o.wallHeight);
        }
        // The worktop in one piece over each run of units and the dishwasher; the sink and the cooker have tops of their own.
        let run = /** @type {any} */ (null);
        const lay = () => { if (run) put('top', 'IfcFurniture', null, run, under, leg.depth, TOP); run = null; };
        for (const x of leg.list) if (!['unit', 'dishwasher', 'corner'].includes(x.kind)) lay(); else if (run) run.width = tidy(run.width + x.width); else run = { from: x.from, width: x.width };
        lay();
      }
      if (steps.length > 1) { const n = steps.length; steps.push({ tool: 'create_assembly', args: /** @type {any} */ ((/** @type {string[]} */ refs) => ({ ids: refs.slice(0, n), name: o.name.trim() || t('model.edit.fitout.what.kitchen'), predefined_type: 'USERDEFINED', object_type: t('model.edit.fitout.what.kitchen'), type_name: null })) }); }
      return { steps };
    }
    /** The corners of a single element from above, in the storey's plane: its back's middle at a, facing b. */
    function ringOf(a, b, z, round) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const f = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const w = z.width / 2;
      const at = (x, y) => [tidy(a[0] + f[1] * x + f[0] * y), tidy(a[1] - f[0] * x + f[1] * y)];
      if (!round || z.depth <= w) return [at(-w, 0), at(w, 0), at(w, z.depth), at(-w, z.depth)];
      return [at(-w, 0), at(w, 0), ...Array.from({ length: 13 }, (_x, i) => at(w * Math.cos(i * Math.PI / 12), z.depth - w + w * Math.sin(i * Math.PI / 12)))];
    }
    /** A single element's step. @param {number[]} a @param {number[]} b @param {any} o @param {string|null} storey */
    function single(a, b, o, storey) {
      const x = SINGLE[o.what]; const z = o.single[o.what]; const name = o.name.trim() || t('model.edit.fitout.what.' + o.what);
      const word = t('model.edit.fitout.what.' + o.what);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const f = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const rotation = tidy(((Math.atan2(f[1], f[0]) / RAD - 90) % 360 + 360) % 360);
      if (x.round) {
        const step = element(storey, x.cls, x.type, null, name, { at: null, z: z.z, rotation: 0 }, { profile: 'polygon', x: null, y: null, radius: null, outline: ringOf(a, b, z, true), depth: z.height, along: 'z' });
        return { steps: [{ tool: step.tool, word, args: Object.assign(step.args, { place: { at: [tidy(a[0]), tidy(a[1])], rotation, ring: ringOf([0, 0], [0, 1], z, true), size: [z.width, z.depth, z.height], word } }) }] };
      }
      return { steps: [Object.assign(element(storey, x.cls, x.type, null, name, { at: [tidy(a[0] + f[0] * z.depth / 2), tidy(a[1] + f[1] * z.depth / 2)], z: z.z, rotation }, box(z.width, z.depth, z.height)), { word })] };
    }

    /** A bathroom's steps from a to b along the wall, or {needs}. @param {number[]} a @param {number[]} b @param {any} o @param {string|null} storey */
    function bathroom(a, b, o, storey) {
      const list = bathOf(Math.hypot(b[0] - a[0], b[1] - a[1]), o);
      if (!Array.isArray(list)) return list;
      const at = placer(a, b, o.side); const word = t('model.edit.fitout.what.bathroom');
      const steps = list.flatMap((x) => { const d = x.from + x.width / 2; return single(at(d, 0), at(d, 1), Object.assign({}, o, { what: x.kind, name: '' }), storey).steps; });
      const n = steps.length;
      steps.push(/** @type {any} */ ({ tool: 'create_assembly', args: (/** @type {string[]} */ refs) => ({ ids: refs.slice(0, n), name: o.name.trim() || word, predefined_type: 'USERDEFINED', object_type: word, type_name: null }) }));
      return { steps };
    }
    /**
     * The same steps with a type for each piece of a size: the first becomes one (define_type_from_element, which takes its shape and
     * its kind) and the next of the same size take it, also one that the change set has already. A worktop is cut to its place and has
     * none. A toilet, whose outline is drawn where it stands, is drawn at the storey's origin and moved, so that its type's own origin is
     * the middle of its back. @param {any[]} steps @param {any[]} ops the change set's steps @param {Array<{ref: string, name: string|null, cls: string}>} [own] the file's types with a shape
     */
    function typed(steps, ops, own = []) {
      const known = new Map(own.filter((x) => x.name && sizeOf(x.name)).map((x) => [`${x.cls}|${x.name}`, () => x.ref]));
      for (const [name, ref] of ops.filter((op) => op && op.tool === 'define_type_from_element' && op.ref && op.name)
        .map((op) => [`${(ops.find((x) => x && x.ref === op.id) || {}).ifc_class}|${op.name}`, () => op.ref])) known.set(/** @type {string} */ (name), /** @type {any} */ (ref));
      const out = []; const where = [];
      for (const step of steps) {
        if (step.tool !== 'create_element') { out.push({ tool: step.tool, args: (/** @type {string[]} */ refs) => step.args(where.map((i) => refs[i])) }); continue; }
        const { place, ...args } = step.args; const size = place ? place.size : args.shape.radius ? [2 * args.shape.radius, 2 * args.shape.radius, args.shape.depth] : [args.shape.x, args.shape.y, args.shape.depth];
        const word = place ? place.word : args.predefined_type === 'USERDEFINED' ? args.object_type : args.name;
        where.push(out.length);
        if (args.name === t('model.edit.fitout.part.top')) { out.push({ tool: 'create_element', args }); continue; }
        const name = `${step.word || word} ${size.map((v) => Math.round(v * 1000)).join(' × ')} mm`; const key = `${args.ifc_class}|${name}`; const has = known.get(key);
        if (has) {
          const from = place ? { at: place.at, rotation: place.rotation } : {};
          out.push({ tool: 'create_element', args: (/** @type {string[]} */ refs) => Object.assign({}, args, from, { shape: null, predefined_type: null, object_type: null, type: has(refs) }) }); continue;
        }
        const i = out.length;
        out.push({ tool: 'create_element', args: place ? Object.assign({}, args, { shape: Object.assign({}, args.shape, { outline: place.ring }) }) : args });
        out.push({ tool: 'define_type_from_element', args: (/** @type {string[]} */ refs) => ({ id: refs[i], name }) });
        known.set(key, (/** @type {string[]} */ refs) => refs[i + 1]);
        if (place && place.rotation) out.push({ tool: 'rotate_elements', args: (/** @type {string[]} */ refs) => ({ ids: [refs[i]], angle: place.rotation, about: [0, 0] }) });
        if (place) out.push({ tool: 'transform_elements', args: (/** @type {string[]} */ refs) => ({ ids: [refs[i]], dx: place.at[0], dy: place.at[1], dz: 0 }) });
      }
      return out;
    }
    /**
     * The steps with the ports of what installations connect to after them (data/port-uses), for the elements, which come first.
     * @param {any[]} steps @param {{flip?: boolean, typed?: boolean, ceiling?: boolean}} [o] flip: they face their own -y; typed: `typed` makes them, so a toilet lies in its type's own frame
     */
    function ported(steps, o = {}) {
      return steps.concat(steps.flatMap((step, i) => {
        if (step.tool !== 'create_element') return [];
        const { place, ...args } = step.args; let list = portUses.forElement(args, o);
        if (place) {
          const [c, s] = [Math.cos(place.rotation * RAD), Math.sin(place.rotation * RAD)]; const [width, depth, height] = place.size;
          list = portUses.stepsOf(portUses.usesOf(args.ifc_class, args.predefined_type), { width, depth, height, back: 0, front: depth, put: o.typed ? undefined : (/** @type {number[]} */ p) => [place.at[0] + p[0] * c - p[1] * s, place.at[1] + p[0] * s + p[1] * c, p[2]] });
        }
        return list.map((port) => ({ tool: 'create_port', args: (/** @type {string[]} */ refs) => Object.assign({ element: refs[i] }, port) }));
      }));
    }
    /**
     * What waits for the model's types to be read, in the order it was placed: a new type with the name of one the file has would stop it all in the core (P-1305).
     * What was placed on a storey or in a model that is no longer the one shown is let go. @param {any} kit what the tool takes from model-tools
     */
    function reader(kit) {
      let queue = /** @type {Array<{run: () => any, on: string}>} */ ([]); let busy = false; const { options } = kit;
      const here = () => JSON.stringify([options.datasetId ? options.datasetId() : '', kit.storey && kit.storey() && kit.keyOf ? kit.keyOf(kit.storey()) : '']);
      const then = () => { busy = false; const all = queue; queue = []; for (const x of all) if (x.on === here()) x.run(); kit.render(); };
      return {
        waiting: () => queue.length > 0,
        /** Runs at once when all is read, else later. @param {() => boolean} run @returns {boolean} what it gives, or true for one that waits */
        put(run) {
          const reading = options.modelRead ? options.modelRead() : null; if (!reading && !queue.length) return run();
          queue.push({ run, on: here() }); if (!busy) { busy = true; Promise.resolve(reading).then(then, then); }
          return true;
        },
      };
    }
    /** The steps as they are, without what `typed` reads of them. @param {any[]} steps */
    const plain = (steps) => steps.map((x) => { if (typeof x.args === 'function') return x; const { place: _place, ...args } = x.args; return { tool: x.tool, args }; });

    /**
     * @param {{s: any, addAll: (list: any[]) => boolean, options: any, storeyArg: () => string|null, num: Function, textField: Function, render: () => void, storey?: () => any, keyOf?: (x: any) => string, inPlane?: (plan: any) => any}} kit what the
     *   tool takes from model-tools
     */
    function create(kit) {
      const o = defaults(); const read = reader(kit); const row = () => o.what === 'kitchen' || o.what === 'bathroom'; const bath = () => o.what === 'bathroom';
      const fmt = (v) => i18n.formatNumber(v, { maximumFractionDigits: 2 });
      const tooShort = (/** @type {number} */ m, /** @type {string|undefined} */ of) => t(of ? 'model.edit.fitout.err.' + of : bath() ? 'model.edit.fitout.err.short.bath' : 'model.edit.fitout.err.short', { m: fmt(m) });
      const later = () => D.require('ai/many-steps').each((kit.options.pending || kit.options.ops || (() => []))());
      /** The storey's walls and what else stands there. */
      function standing() {
        const { planOf, types } = kit.options; const read = planOf && kit.storey && kit.storey() ? planOf(kit.keyOf(kit.storey())) : null;
        return obstaclesOf(read && kit.inPlane ? kit.inPlane(read) : read, later(), kit.storeyArg(), (types ? types() : []).concat(kit.options.pieceTypes ? kit.options.pieceTypes() : []));
      }
      /** The turning circle where it is free before the row, or the words that none is. @param {any[]} list @param {number} l @param {(d: number, out: number) => number[]} at */
      function turning(list, l, at, more = []) {
        const across = TURN[o.turn];
        if (!across) return [];
        const level = (/** @type {any} */ x) => x.kind === 'shower' && o.single.shower.height <= LEVEL + 1e-9;
        const pieces = ringsOf(list.filter((x) => !level(x)), o, at).concat(more); const depth = Math.max(...list.map((x) => (bath() ? (level(x) ? 0 : o.single[x.kind].depth) : o.depth)));
        const c = turnOf(l, depth, across, at, pieces, standing());
        if (!c) { const p = at(l / 2, depth + across / 2); return [{ pts: [p, p], at: p, label: t('model.edit.fitout.turn.no', { m: i18n.formatNumber(across, { minimumFractionDigits: 2 }) }) }]; }
        return [{ pts: Array.from({ length: 37 }, (_x, i) => [tidy(c[0] + (across / 2) * Math.cos((i * Math.PI) / 18)), tidy(c[1] + (across / 2) * Math.sin((i * Math.PI) / 18))]), at: c, label: t('model.edit.fitout.turn.yes', { m: i18n.formatNumber(across, { minimumFractionDigits: 2 }) }) }];
      }
      /** The two clicks: the steps, or the reason why not. @param {number[]} a @param {number[]} b @returns {boolean} */
      function place(a, b) {
        // IFC2X3 names an appliance only by its type, which the core does not make here.
        if (/^IFC2X3/i.test(kit.options.schema ? kit.options.schema() : '')) { kit.s.error = t('model.edit.fitout.err.schema'); return false; }
        const got = (bath() ? bathroom : row() ? kitchen : single)(a, b, o, kit.storeyArg());
        if ('needs' in got) { kit.s.error = tooShort(got.needs, got.of); return false; }
        if (!got.steps.length) return false;
        const steps = o.ports ? ported(got.steps, { flip: o.what === 'kitchen' && o.side === 'right', typed: o.types }) : got.steps;
        return o.types ? read.put(() => kit.addAll(typed(steps, later(), kit.options.pieceTypes ? kit.options.pieceTypes() : []))) : kit.addAll(plain(steps));
      }
      /** What will stand there, from above. @param {number[]} a @param {number[]} b */
      function sketch(a, b) {
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!(l > 0)) return [];
        if (!row()) { const ring = ringOf(a, b, o.single[o.what], !!SINGLE[o.what].round); return [{ pts: ring.concat([ring[0]]) }]; }
        const legs = bath() ? null : legsOf(a, b, o); const list = /** @type {any} */ (legs ? (Array.isArray(legs) ? legs[0].list : legs) : bathOf(l, o)); const at = placer(a, b, o.side);
        const middle = at(l / 2, o.depth + 0.3);
        if (!Array.isArray(list)) return [{ pts: [at(0, 0), at(0, o.depth)], at: middle, label: tooShort(list.needs, list.of) }];
        if (bath()) return ringsOf(list, o, at).map((ring) => ({ pts: ring })).concat(/** @type {any} */ (turning(list, l, at)));
        const more = /** @type {any[]} */ (legs).slice(1).flatMap((leg) => ringsOf(leg.list, o, placer(leg.a, leg.b, o.side), leg.depth));
        return ringsOf(list, o, at).concat(more).map((ring, i) => Object.assign({ pts: ring }, i ? {} : { at: middle, label: t('model.edit.fitout.units', { n: /** @type {any[]} */ (legs).flatMap((leg) => leg.list).filter((y) => y.kind === 'unit' || y.kind === 'corner').length, m: fmt(/** @type {any[]} */ (legs).reduce((sum, leg, k) => sum + (k ? Math.hypot(leg.b[0] - leg.a[0], leg.b[1] - leg.a[1]) + (o.form === 'corner' ? o.depth : 0) : l), 0)) }) })).concat(/** @type {any} */ (turning(list, l, at, more)));
      }
      const attr = (key, more) => Object.assign({ title: t(`model.edit.fitout.${key}.tip`), 'data-model-tools-build': 'fitout.' + key }, more || {});
      const num = (key, own, more, zero) => kit.num(t('model.edit.fitout.' + key), own[key], attr(key, more), (v) => { own[key] = v; kit.render(); }, zero);
      const choose = (key, list) => basic.select(t('model.edit.fitout.' + key), list.map((v) => ({ value: v, label: t(`model.edit.fitout.${key}.${v}`) })), o[key], (v) => { o[key] = v; kit.render(); }, Object.assign({ inline: '' }, attr(key)));
      const yes = (key) => { const el = /** @type {any} */ (h('dm-switch', Object.assign({ label: t('model.edit.fitout.' + key) }, attr(key)))); el.checked = o[key]; el.addEventListener('change', () => { o[key] = !!el.checked; kit.render(); }); return el; };
      function fields() {
        const what = choose('what', WHAT);
        if (!row()) { const own = o.single[o.what]; return [what, num('width', own, { step: '0.05' }), num('depth', own, { step: '0.05' }), num('height', own, { step: '0.05' }), num('z', own, { step: '0.05' }, 'signed')]; }
        const turn = choose('turn', ['home', 'other', 'none']);
        if (bath()) return [what, choose('side', ['left', 'right']), choose('wet', ['shower', 'bath', 'none']), yes('washer'), turn];
        const own = o.form === 'corner' ? ['leg'] : o.form === 'island' ? ['gap', 'islandLength', 'islandDepth'] : [];
        return [what, choose('form', FORMS), choose('side', ['left', 'right']), ...own.map((k) => num(k, o, { step: '0.1' })), num('unit', o, { step: '0.1' }), num('depth', o, { step: '0.05' }), num('height', o, { step: '0.05' }), ...PARTS.map(yes), yes('wall'), turn];
      }
      const more = () => [yes('types'), yes('ports'), ...(row() && !bath() ? [...(o.fridge ? [num('fridgeHeight', o, { step: '0.05' })] : []), ...(o.wall ? ['wallZ', 'wallHeight', 'wallDepth'].map((k) => num(k, o, { step: '0.05' })) : [])] : []),
        kit.textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-build': 'fitout.name' })];
      const step = () => read.waiting() && !kit.s.base ? 'model.edit.fitout.reading' : `model.edit.fitout.${bath() ? 'bathroom' : row() ? 'row' : 'single'}.${kit.s.base ? 'second' : 'first'}`;
      const choices = (/** @type {(key: string, value: any) => string} */ say) => [t('model.edit.fitout.what.' + o.what), row() ? t('model.edit.fitout.side.' + o.side) : say('model.edit.fitout.width', o.single[o.what].width)];
      return { state: o, place, sketch, fields, more, step, choices };
    }
    return { SINGLE, PARTS, FORMS, TURN, defaults, rowOf, legsOf, waitingOf, bathOf, turnOf, obstaclesOf, typed, ported, reader, plain, kitchen, bathroom, single, ringOf, create };
  });
})();
