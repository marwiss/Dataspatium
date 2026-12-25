// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Växel under Väg och spår (Väg 26, IFC 4.3): a click where the turnout's front joint lies on a straight track and one on the side and
 * the way that its diverging track goes. It becomes what IFC has for it: the diverging track's own line (IfcAlignment), rails, stock
 * rails and blades swept along the two lines (IfcRail), the frog (IfcTrackElement FROG), sleepers as long as both tracks need, and one
 * IfcElementAssembly TURNOUTPANEL of them, with check rails (CHECKRAIL) where the frog is fixed. A scissors crossover is four turnouts and the crossing
 * between two parallel tracks, made in the same way as one assembly; a slip crossing lies where two tracks cross and takes the click there, and the single one a click on
 * the side of its curve. The measures are in data/turnout. What `line-tools` lends it: its fields and lines.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/turnout-tool', ['ui/base', 'ui/basic', 'data/turnout', 'ui/bearbeta/sleeper-tool'], (base, basic, turnout, sleeperTool) => {
    const { h, t } = base;
    /** From a track's middle to a rail's on standard gauge, and the gauge (m). */
    const HALF = 0.75; const GAUGE = 1.435;
    /** The thinnest that a blade is drawn (m): at its tip it lies this far into the stock rail. */
    const THIN = 0.005;
    /** A check rail as it is drawn, a block above the stock rail's foot (m): the app's own simplification. */
    const GUARD = { width: 0.05, height: 0.1 };
    /** How near where two tracks cross the click has to be (m). */
    const REACH = 20;
    const STATE = () => ({ line: '', model: turnout.MODELS[0].id, spacing: 0.6, length: 2.5, width: 0.3, height: 0.2, under: 0.18, material: 'concrete', stem: true, check: true, checklength: '', name: '' });

    /** @param {any} kit build-tools' @param {any} lent line-tools': st, lines, lineNow, pickLine, attr, label, num, choose, note, old, blocked, nearest, typed, free, curve, flat, world, tidy, fmt, rail (the rail's outline and height) */
    function create(kit, lent) {
      const { s } = kit; const o = lent.st.turnout; const { tidy, fmt, rail } = lent;
      let from = /** @type {number|null} */ (null);
      const say = (/** @type {string} */ key, /** @type {any} */ more) => { s.error = t('model.edit.turnout.' + key, more); return null; };
      const near = (/** @type {any} */ x, /** @type {number[]} */ q) => tidy(lent.nearest(x.line, lent.world(q)).at, 2);
      /** Which way along the line (`way`) and to which side seen that way (`hand`, 1 left) a point lies from the front joint. @param {any} x @param {number} d @param {number[]} q */
      function towards(x, d, q) {
        const a = x.line.at(Math.max(0, d - 0.5)); const b = x.line.at(Math.min(x.line.length, d + 0.5)); const at = x.line.at(d); const p = lent.world(q);
        const [ux, uy] = [b.x - a.x, b.y - a.y]; const way = (p[0] - at.x) * ux + (p[1] - at.y) * uy < 0 ? -1 : 1; const left = ux * (p[1] - at.y) - uy * (p[0] - at.x) < 0 ? -1 : 1;
        return { way, hand: way * left };
      }
      /** The turnout's own frame on the line, or null with what stands in the way said. @param {any} x @param {number} all its length along the track @param {number} d @param {number} way */
      function stand(x, all, d, way) {
        const end = d + way * all;
        if (end < -1e-6 || end > x.line.length + 1e-6) return say('short', { need: fmt(tidy(all, 1)), have: fmt(tidy(way > 0 ? x.line.length - d : d, 1)) });
        const got = turnout.stand(x.line, d, way, all); if (!('error' in got)) return got;
        if (got.error === 'flat') { s.error = t('core.err.line.flat', { name: x.name }); return null; } return say(got.error);
      }
      /** A blade's outline where its rail's middle lies `gap` from the stock rail's: what is left of the rail beside the stock rail, which lies at `out` (1 left). @param {number} gap @param {number} out */
      const bladeOf = (gap, out) => rail.outline.map(([x, y]) => { const half = Math.abs(x); return [tidy(x * out > 0 ? out * Math.min(half, Math.max(gap - half, THIN - half)) : x), y]; });

      /** The turnout's name: the one typed ('' when a line has it already), else the first number that is free. */
      function nameOf() {
        const had = new Set(lent.lines().map((/** @type {any} */ x) => x.name)); const free = (/** @type {string} */ v) => !had.has(t('model.edit.turnout.branch', { name: v })); const typed = o.name.trim();
        if (typed) return free(typed) ? typed : '';
        for (let i = 1; ; i++) { const v = `${t('model.edit.turnout.one')} ${i}`; if (free(v)) return v; }
      }
      const frameAt = (/** @type {any} */ at, /** @type {number} */ hand, /** @type {number} */ px, /** @type {number} */ py) => [tidy(at.a.x + at.u[0] * px - at.u[1] * hand * py), tidy(at.a.y + at.u[1] * px + at.u[0] * hand * py)];
      /** A track of its own in the plane of the main track: it falls with it. @param {string} name @param {any} at the main track's frame @param {number[]} start @param {any[]} horizontal @param {number} z @param {number} slope */
      const lineStep = (name, at, start, horizontal, z, slope) => ({ tool: 'create_alignment', args: { name, description: null, start, direction: Math.atan2(at.u[1], at.u[0]) * 180 / Math.PI,
        horizontal, start_height: tidy(z), vertical: [{ type: 'gradient', length: null, start_gradient: slope, end_gradient: null }], cant: null, rail_head_distance: null, start_station: null } });
      const arcOf = (/** @type {number} */ length, /** @type {number} */ radius) => ({ type: 'arc', length, start_radius: radius, end_radius: radius }); const straightOf = (/** @type {number} */ length) => ({ type: 'line', length, start_radius: null, end_radius: null });

      /**
       * What is drawn along the lines of a turnout. A track is {ref: the line's id once the steps before are made, at: a distance from the front joint as one along the line, side: 1 when the side that the turnout goes to is the line's left, whole: the length of a
       * line of the turnout's own}. @param {any[]} steps @param {string} name @param {any} [m] the turnout's model, for its blades, frog and check rails
       */
      function drawer(steps, name, m = null) {
        const made = /** @type {number[]} */ ([]); const storey = kit.storeyArg();
        const part = (/** @type {string} */ key) => t('model.edit.turnout.part', { name, part: t('model.edit.turnout.part.' + key) });
        const element = (/** @type {string} */ cls, /** @type {string} */ type, /** @type {string} */ key, /** @type {(refs: any[]) => any} */ shape) => { made.push(steps.length); steps.push({ tool: 'create_element', args: (/** @type {any[]} */ refs) => ({ storey, ifc_class: cls, predefined_type: type, object_type: null, type: null, name: part(key), at: null, z: null, rotation: null, shape: shape(refs), stair: null, part_of: null, host: null }) }); };
        const shapeOf = (/** @type {any} */ outline, /** @type {any} */ alignment) => ({ profile: 'polygon', x: null, y: null, radius: null, outline, depth: null, along: null, alignment: Object.assign({ offset_vertical: null, follow: 'profile' }, alignment) });
        /** A rail beside a track's middle, `y` towards the side the turnout goes to. */
        const run = (/** @type {any} */ on, /** @type {number} */ y, /** @type {number} */ a, /** @type {number} */ c, /** @type {string} */ type, /** @type {string} */ key, outline = rail.outline) => {
          const [low, high] = [Math.min(on.at(a), on.at(c)), Math.max(on.at(a), on.at(c))];
          if (high - low > 0.01) element('IfcRail', type, key, (refs) => shapeOf(outline, { id: on.ref(refs), from: low, to: on.whole && high >= on.whole - 1e-6 ? null : high, offset_lateral: tidy(on.side * y) }));
        };
        /** One of changing sections, given from the front joint. */
        const varying = (/** @type {any} */ on, /** @type {Array<{at: number, outline: number[][]}>} */ list, /** @type {number|null} */ y, /** @type {string} */ cls, /** @type {string} */ type, /** @type {string} */ key) => {
          const sections = list.map((v) => ({ distance: on.at(v.at), outline: v.outline })).sort((p, q) => p.distance - q.distance);
          element(cls, type, key, (refs) => shapeOf(null, { id: on.ref(refs), from: null, to: null, offset_lateral: y === null ? null : on.side * y, sections }));
        };
        /** A block of its sections across a track: a frog or a bent check rail. */
        const block = (/** @type {any} */ on, /** @type {any[]} */ sections, /** @type {number} */ height, /** @type {string} */ cls, /** @type {string} */ type, /** @type {string} */ key) => varying(on, sections.map((v) => { const [l, r] = [on.side * v.low, on.side * v.high].sort((p, q) => p - q).map((p) => tidy(p)); return { at: v.x, outline: [[l, -height], [r, -height], [r, 0], [l, 0]] }; }), null, cls, type, key);
        const frogOf = (/** @type {any} */ on, /** @type {any[]} */ sections, /** @type {string} */ key) => block(on, sections, rail.height, 'IfcTrackElement', 'FROG', key);
        const bentOf = (/** @type {any} */ on, /** @type {any[]} */ sections) => block(on, sections, GUARD.height, 'IfcRail', 'CHECKRAIL', 'check.obtuse');
        /** A check rail beside the rail across from a frog, its face `flange` from the running edge and its ends bent out from there. @param {any} on @param {number} y the rail's side @param {string} key @param {{from: number, to: number}} where how far it goes unless a length is typed @param {{flange: number, past: number, flare: number}} by */
        const check = (on, y, key, where, by) => {
          const middle = (where.from + where.to) / 2; const long = Number(lent.typed(o.checklength)); const half = long > 0 ? long / 2 : (where.to - where.from) / 2; const end = Math.min(by.past, half / 2); const w = GUARD.width / 2;
          varying(on, [[-half, by.flare], [end - half, 0], [half - end, 0], [half, by.flare]].map(([v, out]) => ({ at: middle + v, outline: [[-w, -GUARD.height], [w, -GUARD.height], [w, 0], [-w, 0]].map((p) => [tidy(p[0] - on.side * y * out), p[1]]) })), y * (GAUGE / 2 - by.flange - w), 'IfcRail', 'CHECKRAIL', key);
        };
        if (!m) return { made, run, varying, frogOf, bentOf, check };
        const b = turnout.branch(m); const frog = /** @type {any} */ (turnout.frog(m, HALF, rail.width)); const checks = /** @type {any} */ (turnout.checks(m, GAUGE / 2, HALF, rail.width));
        const heel = m.tip + m.tongue; const places = Array.from({ length: 13 }, (_v, i) => m.tip + m.tongue * i / 12);
        /** How far the diverging track's rail at `y` has gone from the main track's at a distance. */
        const gap = (/** @type {number} */ y, /** @type {number} */ v) => { const p = b.at(v); return p.y + y * Math.cos(p.heading) - y; };
        /** The blades and the rails after them up to the frog, and the frog. */
        const front = (/** @type {any} */ onMain, /** @type {any} */ onBranch) => {
          if (o.stem) {
            varying(onMain, places.map((v) => ({ at: v, outline: bladeOf(gap(HALF, v), onMain.side) })), HALF, 'IfcRail', 'BLADE', 'blade');
            run(onMain, HALF, heel, frog.main.from, 'RAIL', 'closure');
          }
          varying(onBranch, places.map((v) => ({ at: v, outline: bladeOf(gap(-HALF, v), -onBranch.side) })), -HALF, 'IfcRail', 'BLADE', 'blade.branch');
          run(onBranch, -HALF, heel, frog.branch.from, 'RAIL', 'closure.branch');
          frogOf(onMain, turnout.frogSections(m, HALF, rail.width), 'frog');
        };
        return { made, run, varying, frogOf, bentOf, check, frog, front, checks };
      }
      const checked = (/** @type {any} */ m) => o.check && turnout.movable(m) !== true;

      /**
       * The sleepers, the assembly of all and its properties. One sleeper of each length gets a type, and its copies are laid by it.
       * @param {any[]} steps @param {number[]} made the parts' own steps @param {string} name @param {string} type @param {any[]} properties @param {number} step the spacing
       * @param {Array<{length: number, count: number, ref: any, line: any, distance: number, lateral: number}>} rows ref and line: the line each row lies along; distance: its first along it
       */
      function finish(steps, made, name, type, properties, step, rows) {
        const first = steps.length; const plain = t('model.edit.sleepers.one');
        // Each stands where its row begins, as far to the side as the row, so that the plan shows it there before the preview.
        const spots = rows.map((r) => { const p = r.line.at(r.distance); const [c, z] = [Math.cos(p.heading), Math.sin(p.heading)]; const [px, py] = [p.x - z * r.lateral, p.y + c * r.lateral]; const q = kit.fromModel([px, py, p.flat || 0]); const n = kit.fromModel([px + c, py + z, p.flat || 0]); return { length: r.length, at: [tidy(q[0]), tidy(q[1])], turn: tidy(Math.atan2(n[1] - q[1], n[0] - q[0]) * 180 / Math.PI) }; });
        const same = (/** @type {number} */ a, /** @type {number} */ c) => Math.abs(a - c) < 1e-9; const own = rows.map((r, i) => rows.findIndex((y) => same(y.length, r.length)) === i); const laid = sleeperTool.ones(kit, o, plain, spots.filter((_y, i) => own[i]), first); steps.push(...laid.steps);
        const at = /** @type {number[]} */ ([]); let k = 0; rows.forEach((_r, i) => { if (own[i]) at[i] = laid.at[k++]; });
        // The other rows of a length are made by the type that its first row has.
        const more = rows.map((_r, i) => i).filter((i) => !own[i]); const lengths = rows.filter((_r, i) => own[i]).map((r) => r.length);
        for (const i of more) {
          const kind = laid.types[lengths.findIndex((v) => same(v, rows[i].length))]; at[i] = steps.length;
          steps.push({ tool: 'create_element', args: (/** @type {any[]} */ refs) => ({ storey: kit.storeyArg(), ifc_class: 'IfcTrackElement', predefined_type: null, object_type: null, type: typeof kind === 'number' ? refs[kind] : kind.ref, name: plain, at: spots[i].at, z: 0, rotation: spots[i].turn, shape: null }) });
        }
        // The assembly before the rows, so that the copies become parts of it too: a part keeps its place along the line there.
        const all = made.concat(at); steps.push({ tool: 'create_assembly', args: (/** @type {any[]} */ refs) => ({ ids: all.map((i) => refs[i]), name, predefined_type: 'TURNOUTPANEL', object_type: null, type_name: type, storey: null }) });
        const panel = steps.length - 1;
        steps.push({ tool: 'set_properties', args: (/** @type {any[]} */ refs) => ({ ids: [refs[panel]], pset: 'Pset_ElementAssemblyTypeTurnoutPanel', properties }) });
        rows.forEach((r, i) => {
          const place = { alignment: r.ref, distance: r.distance, station: null, offset_lateral: tidy(r.lateral) || null, offset_vertical: tidy(-o.under - o.height), rotation: null, follow: 'profile' };
          steps.push(r.count > 1 ? { tool: 'array_along', args: (/** @type {any[]} */ refs) => Object.assign({ id: refs[at[i]], count: r.count, spacing: step }, place) } : { tool: 'place_along', args: (/** @type {any[]} */ refs) => Object.assign({ ids: [refs[at[i]]], spacing: null }, place) });
        });
        return steps;
      }
      const facts = (/** @type {any} */ m, /** @type {any} */ more) => Object.entries(Object.assign({ TurnoutCurvedRadius: m.r, TypeOfCurvedTurnout: 'STRAIGHT', TrackGaugeLength: GAUGE }, more, m.speed ? { MaximumSpeedLimitOfDivergingLine: tidy(m.speed / 3.6, 4) } : {})).map(([key, value]) => ({ name: key, value }));
      /** A main track's distances from a front joint at `d` on it, `way` along it. @param {any} x @param {number} d @param {number} way @param {number} side */
      const along = (x, d, way, side) => ({ ref: () => x.ref, at: (/** @type {number} */ v) => Math.min(x.line.length, Math.max(0, tidy(d + way * v))), side });

      /** All the steps of a turnout. @param {any} x one of line-tools' lines @param {number} d the front joint's distance @param {number} way @param {number} hand */
      function lay(x, d, way, hand) {
        const pair = turnout.scissorsOf(o.model); const kind = turnout.slipOf(o.model); const m = pair ? pair.model : turnout.of(o.model); if (!m && !kind) return null;
        if (!(o.spacing >= 0.1)) { s.error = t('model.edit.sleepers.close'); return null; }
        if (kind) return slip(x, kind, d, way);
        if (pair) return scissors(x, pair, d, way, hand);
        const at = stand(x, turnout.reach(m), d, way);
        if (!at || !turnout.frog(m, HALF, rail.width)) return null;
        if (!nameOf()) return say('taken', { name: o.name.trim() });
        const b = turnout.branch(m); const end = b.at(b.length); const name = nameOf();
        // The first step is the diverging track's line.
        const steps = /** @type {any[]} */ ([lineStep(t('model.edit.turnout.branch', { name }), at, frameAt(at, hand, 0, 0), [arcOf(b.arc, hand * b.radius), ...(b.straight ? [straightOf(b.straight)] : [])], at.a.z, at.slope * end.x / b.length)]);
        /** On the main track a turnout that opens against the line has its distances and its sides turned. */
        const onMain = along(x, d, way, way * hand); const onBranch = { ref: (/** @type {any[]} */ refs) => refs[0], at: (/** @type {number} */ v) => tidy(v), side: hand, whole: b.length };
        const draw = drawer(steps, name, m); const { frog } = draw;
        if (o.stem) draw.run(onMain, -HALF, 0, at.all, 'STOCKRAIL', 'stock');
        draw.run(onBranch, HALF, 0, b.length, 'STOCKRAIL', 'stock.branch'); draw.front(onMain, onBranch);
        if (o.stem) draw.run(onMain, HALF, frog.main.to, at.all, 'RAIL', 'after');
        draw.run(onBranch, -HALF, frog.branch.to, b.length, 'RAIL', 'after.branch');
        if (checked(m)) { draw.check(onMain, -1, 'check', draw.checks.main, turnout.CHECK); draw.check(onBranch, 1, 'check.branch', draw.checks.branch, turnout.CHECK); }
        const plan = turnout.sleepers(m, o.spacing, o.length);
        return finish(steps, draw.made, name, m.name, facts(m, { BranchLineDirection: hand > 0 ? 'LEFTDEVIATION' : 'RIGHTDEVIATION' }), plan.step,
          plan.rows.map((r) => ({ length: r.length, count: r.count, ref: x.ref, line: x.line, distance: Math.min(onMain.at(r.from), onMain.at(r.from + (r.count - 1) * plan.step)), lateral: onMain.side * (r.length - o.length) / 2 })));
      }
      /** The other track of a scissors crossover: the line that lies `APART` from this one all the way on that side, just as high. @param {any} x @param {any} at @param {number} hand */
      function beside(x, at, hand) {
        for (const y of lent.lines()) {
          if (!y.line || String(y.ref) === String(x.ref)) continue;
          const [a, c] = [0, at.all].map((v) => { const p = frameAt(at, hand, v, turnout.APART); const n = lent.nearest(y.line, p); const q = y.line.at(n.at); return { at: n.at, far: Math.hypot(q.x - p[0], q.y - p[1]) }; });
          if (a.far > 0.01 || c.far > 0.01) continue;
          const way = c.at < a.at ? -1 : 1; const got = turnout.stand(y.line, a.at, way, at.all); if ('error' in got) return say(got.error);
          if (Math.abs(got.a.z - at.a.z) > 0.005 || Math.abs(got.slope - at.slope) * at.all > 0.005) return say('level', { name: y.name });
          return { x: y, d: a.at, way, at: got };
        }
        return say('apart', { apart: fmt(turnout.APART) });
      }
      /** All the steps of a scissors crossover: four turnouts, two in each track, and the crossing between them. @param {any} x @param {any} pair data/turnout's @param {number} d @param {number} way @param {number} hand */
      function scissors(x, pair, d, way, hand) {
        const m = pair.model; const c = turnout.crossover(m, turnout.APART, HALF, rail.width); if (!c) return null;
        const at = stand(x, c.all, d, way); if (!at) return null; const other = beside(x, at, hand); if (!other) return null;
        if (!nameOf()) return say('taken', { name: o.name.trim() });
        const name = nameOf(); const slope = at.slope * c.all / c.length; const course = (/** @type {number} */ turn) => [arcOf(c.bend, turn * c.radius), straightOf(c.straight), arcOf(c.bend, -turn * c.radius)];
        // The two crossing tracks' lines, one from each track.
        const steps = /** @type {any[]} */ ([lineStep(t('model.edit.turnout.branch', { name }), at, frameAt(at, hand, 0, 0), course(hand), at.a.z, slope), lineStep(t('model.edit.turnout.branch.other', { name }), at, frameAt(at, hand, 0, turnout.APART), course(-hand), other.at.a.z, slope)]);
        const draw = drawer(steps, name, m); const { frog } = draw; const near = way * hand; const far = -other.way * hand;
        const cross = (/** @type {number} */ i, /** @type {boolean} */ back, /** @type {number} */ side) => ({ ref: (/** @type {any[]} */ refs) => refs[i], at: (/** @type {number} */ v) => Math.max(0, tidy(back ? c.length - v : v)), side, whole: c.length });
        const here = along(x, d, way, near); const there = along(other.x, other.d, other.way, far);
        const ends = [[here, cross(0, false, hand)], [along(x, d + way * c.all, -way, near), cross(1, true, hand)], [there, cross(1, false, -hand)], [along(other.x, other.d + other.way * c.all, -other.way, far), cross(0, true, -hand)]];
        if (o.stem) for (const on of [here, there]) { draw.run(on, -HALF, 0, c.all, 'STOCKRAIL', 'stock'); draw.run(on, HALF, frog.main.to, c.all - frog.main.to, 'RAIL', 'between'); }
        for (const [onMain, onBranch] of ends) {
          draw.front(onMain, onBranch); if (checked(m)) draw.check(onMain, -1, 'check', draw.checks.main, turnout.CHECK);
          draw.run(onBranch, HALF, 0, c.acute.from, 'STOCKRAIL', 'stock.branch'); draw.run(onBranch, HALF, c.acute.to, c.obtuse.from, 'RAIL', 'between.branch'); draw.run(onBranch, HALF, c.obtuse.to, c.home.from, 'RAIL', 'between.branch');
        }
        // The crossing between the tracks: two frogs side by side in its middle and one at each end.
        const turned = (/** @type {any[]} */ list, /** @type {boolean} */ back, /** @type {boolean} */ over) => list.map((v) => ({ x: back ? c.all - v.x : v.x, low: over ? turnout.APART - v.high : v.low, high: over ? turnout.APART - v.low : v.high }));
        draw.frogOf(here, c.acute.sections, 'frog.acute'); draw.frogOf(here, turned(c.acute.sections, true, false), 'frog.acute'); draw.frogOf(here, c.obtuse.sections, 'frog.obtuse'); draw.frogOf(here, turned(c.obtuse.sections, false, true), 'frog.obtuse');
        if (checked(m)) for (const v of turnout.innerGuards(c, m, turnout.APART, GAUGE / 2, pair.inner, GUARD.width)) draw.bentOf(here, v);
        const plan = turnout.through(c, turnout.APART, o.spacing, o.length);
        return finish(steps, draw.made, name, pair.name, facts(m, { TypeOfTurnout: 'SCISSOR_CROSSOVER' }), plan.step, plan.rows.map((r) => {
          const on = r.on === 'other' ? there : here; const y = r.on === 'other' ? other.x : x;
          return { length: r.length, count: r.count, ref: y.ref, line: y.line, distance: Math.min(on.at(r.from), on.at(r.from + (r.count - 1) * plan.step)), lateral: on.side * (r.length - o.length) / 2 };
        }));
      }
      /** Where another track crosses this one near a place, nearest first: {x, d: along this one, e: along the other, way: 1 when it goes the same way, else -1, angle: from this one to it, the way it goes, to the left}, or null. @param {any} x @param {number} d */
      function crossing(x, d) {
        const out = /** @type {any[]} */ ([]);
        for (const y of lent.lines()) {
          if (!y.line || String(y.ref) === String(x.ref)) continue;
          let on = d; let e = 0; let angle = 0; let far = Infinity;
          // From the nearest place on the one to where the tangents there meet, until it stands still.
          for (let i = 0; i < 8; i++) {
            const p = x.line.at(on); if (!i) e = lent.nearest(y.line, [p.x, p.y]).at; const q = y.line.at(e); angle = q.heading - p.heading; const sin = Math.sin(angle); if (Math.abs(sin) < 0.01) { far = Infinity; break; }
            const [dx, dy] = [q.x - p.x, q.y - p.y]; far = Math.hypot(dx, dy); if (far < 1e-7) break; on = Math.min(x.line.length, Math.max(0, on + (dx * Math.sin(q.heading) - dy * Math.cos(q.heading)) / sin)); e = Math.min(y.line.length, Math.max(0, e + (dx * Math.sin(p.heading) - dy * Math.cos(p.heading)) / sin));
          }
          if (far > 0.001) continue; const way = Math.cos(angle) < 0 ? -1 : 1; out.push({ x: y, d: on, e, way, angle: Math.atan(Math.tan(angle)) });
        }
        out.sort((a, b) => Math.abs(a.d - d) - Math.abs(b.d - d)); return out.length && Math.abs(out[0].d - d) < REACH ? out[0] : null;
      }
      /** The slip crossing as the two tracks cross: with the angle they have, which is the model's but for a rounding, so that the curves meet both. @param {any} kind @param {any} at crossing's */
      const slipFor = (kind, at) => turnout.slip(Object.assign({}, kind, { n: 1 / Math.tan(Math.abs(at.angle)) }), HALF, rail.width, GUARD.width);
      /** All the steps of a slip crossing: two tracks' rails broken at the four frogs, and one curve or two between them, each a line of its own. @param {any} x @param {any} kind one of data/turnout's SLIPS @param {number} d near where the tracks cross @param {number} side 1 when the single curve goes to the line's left */
      function slip(x, kind, d, side) {
        const at = crossing(x, d); if (!at) return say('slip.none'); const degrees = (/** @type {number} */ v) => fmt(tidy(v * 180 / Math.PI, 2));
        if (Math.abs(Math.abs(at.angle) - Math.atan(1 / kind.n)) > 0.0005) return say('slip.angle', { have: degrees(Math.abs(at.angle)), need: degrees(Math.atan(1 / kind.n)), n: kind.n });
        // The first curve leaves this track before the crossing, on the side that the other one goes to.
        const hand = Math.sign(at.angle); const way = kind.double ? 1 : side * hand; const long = 2 * kind.l5; const here = stand(x, long, at.d - way * kind.l5, way); if (!here) return null; const wayOther = way * at.way; const there = stand(at.x, long, at.e - wayOther * kind.l5, wayOther); if (!there) return null;
        // Both lie in one plane that is level across each: as high in the middle and just as steep.
        const c = slipFor(kind, at); if (Math.abs(x.line.at(at.d).z - at.x.line.at(at.e).z) > 0.005 || Math.abs(there.slope - here.slope * Math.cos(c.angle)) * kind.l5 > 0.005) return say('slip.level', { name: at.x.name });
        if (!nameOf()) return say('taken', { name: o.name.trim() });
        const name = nameOf(); const on = [along(x, at.d, way, way * hand), along(at.x, at.e, wayOther, -wayOther * hand)]; const steps = /** @type {any[]} */ ([]);
        // Each curve from one track to the other; seen from the middle the second one is the first turned half round.
        const curves = (kind.double ? [1, -1] : [1]).map((k, i) => {
          const from = x.line.at(on[0].at(-k * c.tangent)); const to = at.x.line.at(on[1].at(k * c.tangent)); steps.push(lineStep(t('model.edit.turnout.' + (i ? 'branch.other' : 'branch'), { name }), Object.assign({}, here, { u: here.u.map((v) => k * v) }), [tidy(from.x), tidy(from.y)], [arcOf(c.arc, hand * kind.r)], from.z, (to.z - from.z) / c.arc));
          return { ref: (/** @type {any[]} */ refs) => refs[i], at: (/** @type {number} */ v) => Math.min(c.arc, Math.max(0, tidy(v))), side: hand, whole: c.arc };
        });
        const draw = drawer(steps, name); const places = Array.from({ length: 13 }, (_v, i) => kind.tongue * i / 12); const T = c.tangent; const L = kind.l5; const flip = (/** @type {any[]} */ list) => list.map((v) => ({ x: -v.x, low: -v.high, high: -v.low }));
        /** How far the curve's rail at `y` has gone from the track's at a distance from where it leaves it. */
        const gap = (/** @type {number} */ y, /** @type {number} */ v) => { const p = c.at(v); return p.y + y * Math.cos(p.heading) - y; };
        on.forEach((track, i) => {
          const { acute, obtuse } = i ? c.other : c; const key = i ? '.other' : '';
          for (const k of [1, -1]) {
            // A curve on this side leaves this track where its own rail becomes a blade; the first lies on this track's side and on the other's opposite one.
            const curved = kind.double || k === (i ? -1 : 1);
            if (curved) {
              draw.run(track, k * HALF, -k * L, -k * T, 'STOCKRAIL', 'stock' + key); draw.varying(track, places.map((v) => ({ at: k * (v - T), outline: bladeOf(gap(HALF, v), k * track.side) })), k * HALF, 'IfcRail', 'BLADE', 'blade' + key); draw.run(track, k * HALF, k * (kind.tongue - T), k * obtuse.from, 'RAIL', 'closure' + key);
            } else draw.run(track, k * HALF, -k * L, k * obtuse.from, 'RAIL', 'between' + key);
            draw.run(track, k * HALF, k * obtuse.to, k * acute.from, 'RAIL', 'between' + key); draw.run(track, k * HALF, k * acute.to, k * L, 'RAIL', 'after' + key);
            if (o.check) { const half = (c.acute.to - c.acute.from) / 2 + kind.past; draw.check(track, -k, 'check' + key, { from: k * c.edge - half, to: k * c.edge + half }, kind); }
          }
        });
        for (const curve of curves) {
          draw.run(curve, HALF, 0, c.arc, 'STOCKRAIL', 'stock.branch'); const heel = c.arc - kind.tongue;
          for (const over of [false, true]) draw.varying(curve, places.map((v) => ({ at: over ? c.arc - v : v, outline: bladeOf(gap(-HALF, v), -hand) })), -HALF, 'IfcRail', 'BLADE', 'blade.branch');
          draw.run(curve, -HALF, kind.tongue, heel, 'RAIL', 'closure.branch');
        }
        for (const [list, key] of [[c.acute.sections, 'frog.acute'], [c.obtuse.sections, 'frog.obtuse']]) { draw.frogOf(on[0], list, key); draw.frogOf(on[0], flip(list), key); }
        if (o.check) { draw.bentOf(on[0], c.guard); draw.bentOf(on[0], flip(c.guard)); }
        const plan = turnout.slipSleepers(kind, o.spacing, o.length);
        return finish(steps, draw.made, name, kind.name, facts(kind, { TypeOfTurnout: kind.double ? 'DOUBLE_SLIP_CROSSING' : 'SINGLE_SLIP_CROSSING' }), plan.step,
          plan.rows.map((r) => ({ length: r.length, count: r.count, ref: x.ref, line: x.line, distance: Math.min(on[0].at(r.from), on[0].at(r.from + (r.count - 1) * plan.step)), lateral: on[0].side * r.side * (r.length - o.length) / 2 })));
      }
      /** Which side of the line a point lies on: 1 left. @param {any} x @param {number[]} q */
      const sideOf = (x, q) => (lent.nearest(x.line, lent.world(q)).left < 0 ? -1 : 1);
      const names = (/** @type {string} */ id) => { const pair = turnout.scissorsOf(id) || turnout.slipOf(id); if (pair) return pair.name; const m = /** @type {any} */ (turnout.of(id)); return t('model.edit.turnout.laid.' + m.laid, { name: m.name }); };
      return {
        place(/** @type {number[]} */ q) {
          const x = lent.lineNow(o);
          if (lent.blocked()) return;
          if (!x) { s.error = t('model.edit.alignment.none'); return; }
          const kind = turnout.slipOf(o.model);
          if (from === null && !(kind && kind.double)) { from = near(x, q); return; }
          if (kind) { const steps = lay(x, from === null ? near(x, q) : from, sideOf(x, q), 0); if (steps && kit.addAll(steps)) from = null; return; }
          const { way, hand } = towards(x, from, q); const steps = lay(x, from, way, hand);
          if (steps && kit.addAll(steps)) from = null;
        },
        sketch() {
          const x = lent.lineNow(o); const pair = turnout.scissorsOf(o.model); const m = pair ? pair.model : turnout.of(o.model);
          const kind = turnout.slipOf(o.model); if (!x || (!m && !kind)) return [];
          const out = /** @type {any[]} */ ([{ pts: lent.curve(x.line), high: true }]);
          if (!s.hover) return out;
          if (from === null) { const p = lent.flat(x.line.at(near(x, s.hover))); out.push({ pts: [p, s.hover], at: p, label: names(o.model) }); return out; }
          if (kind) {
            const at = crossing(x, from); if (!at) return out; const c = slipFor(kind, at); const p = x.line.at(at.d); const k = sideOf(x, s.hover) * Math.sign(at.angle); const [ux, uy] = [k * Math.cos(p.heading), k * Math.sin(p.heading)]; const hand = Math.sign(at.angle);
            const pts = Array.from({ length: 33 }, (_v, i) => { const q = c.at(c.arc * i / 32); const v = q.x - c.tangent; return lent.flat(Object.assign({}, p, { x: p.x + ux * v - uy * hand * q.y, y: p.y + uy * v + ux * hand * q.y })); });
            out.push({ pts, high: true, at: pts[16], label: t('model.edit.turnout.sketch', { name: kind.name, length: fmt(tidy(2 * kind.l5, 1)) }) }); return out;
          }
          const { way, hand } = towards(x, from, s.hover); const a = x.line.at(from); const next = x.line.at(from + way * 0.5 > x.line.length || from + way * 0.5 < 0 ? from - way * 0.5 : from + way * 0.5); const turn = from + way * 0.5 > x.line.length || from + way * 0.5 < 0 ? -1 : 1;
          const l = Math.hypot(next.x - a.x, next.y - a.y) || 1; const [ux, uy] = [turn * (next.x - a.x) / l, turn * (next.y - a.y) / l]; const c = pair ? turnout.crossover(m, turnout.APART, HALF, rail.width) : null; const b = c || turnout.branch(m);
          const drawn = (/** @type {boolean} */ over) => Array.from({ length: 33 }, (_v, i) => { const p = b.at(b.length * i / 32); const y = over ? turnout.APART - p.y : p.y; return lent.flat(Object.assign({}, a, { x: a.x + ux * p.x - uy * hand * y, y: a.y + uy * p.x + ux * hand * y })); });
          const pts = drawn(false); if (c) out.push({ pts: drawn(true), high: true });
          out.push({ pts, high: true, at: pts[c ? 8 : 16], label: t('model.edit.turnout.sketch', { name: pair ? pair.name : m.name, length: fmt(tidy(c ? c.all : turnout.reach(m), 1)) }) });
          return out;
        },
        fields() {
          const { label, attr, choose, num, note } = lent; const kind = turnout.slipOf(o.model); const pair = turnout.scissorsOf(o.model); const m = pair ? pair.model : turnout.of(o.model); const c = pair ? turnout.crossover(pair.model, turnout.APART, HALF, rail.width) : null;
          if (lent.old()) return lent.old();
          const stem = /** @type {any} */ (h('dm-switch', Object.assign({ label: label('stem') }, attr('stem')))); stem.checked = o.stem; stem.addEventListener('change', () => { o.stem = !!stem.checked; kit.render(); });
          const check = kind || (m && turnout.movable(m) !== true) ? /** @type {any} */ (h('dm-switch', Object.assign({ label: label('check') }, attr('check')))) : null; if (check) { check.checked = o.check; check.addEventListener('change', () => { o.check = !!check.checked; kit.render(); }); }
          return [lent.pickLine(), choose('model', turnout.MODELS.map((v) => v.id).concat(turnout.SCISSORS.map((v) => v.id), turnout.SLIPS.map((v) => v.id)), names), kind ? null : stem, check, check && o.check ? lent.free('checklength') : null, num('spacing', { step: '0.05' }), num('length', { step: '0.1' }), num('width', { step: '0.01' }), num('height', { step: '0.01' }), num('under', { step: '0.01' }, true),
            choose('material', Object.keys(sleeperTool.MATERIALS), (v) => t('model.edit.sleepers.material.' + v)), kit.textField(label('name'), o, 'name', attr('name')),
            kind ? note('about', t('model.edit.turnout.about.slip', { length: fmt(tidy(2 * kind.l5, 1)), degrees: fmt(tidy(Math.atan(1 / kind.n) * 180 / Math.PI, 4)) })) : c ? note('about', t('model.edit.turnout.about.scissors', { length: fmt(tidy(c.all, 1)), apart: fmt(turnout.APART) })) : m ? note('about', t('model.edit.turnout.about', { length: fmt(tidy(turnout.reach(m), 1)) })) : null, m && turnout.movable(m) === null ? note('movable', t('model.edit.turnout.movable')) : null, m && m.rough ? note('rough', t('model.edit.turnout.rough')) : null, m && m.waiver ? note('waiver', t('model.edit.turnout.waiver')) : null, kind ? note('waiver', t('model.edit.turnout.waiver.slip')) : null].filter(Boolean);
        },
        step: () => { const kind = turnout.slipOf(o.model); return 'model.edit.turnout.' + (kind ? (kind.double ? 'slip.only' : from === null ? 'slip.first' : 'slip.second') : from === null ? 'first' : 'second'); },
        choices: () => [o.model ? names(o.model) : ''].filter(Boolean),
        leave() { from = null; },
      };
    }
    return { create, STATE, HALF };
  });
})();
