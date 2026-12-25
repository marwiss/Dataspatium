// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of the turnout (Väg 26): its measures (data/turnout) and the steps that Växel makes on a straight track (ui/bearbeta/turnout-tool). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['ai', 'bearbeta', 'step'], () => null);
  const near = (/** @type {any} */ assert, /** @type {number} */ got, /** @type {number} */ want, /** @type {number} */ by, /** @type {string} */ what) => assert.ok(Math.abs(got - want) <= by, `${what}: ${got}, not ${want}`);

  test('turnout: the diverging track comes where the handbook has it, and the frog where the rails cross', async (assert) => {
    await ready(); const T = D.require('data/turnout');
    assert.equal(new Set(T.MODELS.map((/** @type {any} */ m) => m.id)).size, T.MODELS.length, 'each model has an id of its own');
    for (const m of T.MODELS) {
      const b = T.branch(m); const end = b.at(b.length);
      if (!m.rough) near(assert, b.radius, m.r, m.r * 0.0005, m.id + ' radius');
      // The rear joint: l5 past the point where the diverging track's tangent meets the main track.
      const rear = b.at(b.length - m.last); near(assert, rear.x, m.l4 + m.l5 * Math.cos(b.angle), 0.002, m.id + ' x'); near(assert, rear.y, m.l5 * Math.sin(b.angle), 0.002, m.id + ' y');
      near(assert, end.y, 2.55, 0.05, m.id + ' tracks apart at the last long sleeper');
      const f = T.frog(m, 0.75, 0.15); assert.ok(f && f.main.from < f.main.at && f.main.at < f.main.to && f.main.from > m.tip + m.tongue && f.main.to < T.reach(m), m.id + ' frog');
      const s = T.sleepers(m, 0.6, 2.5); const last = s.rows[s.rows.length - 1];
      near(assert, last.from + (last.count - 1) * s.step, T.reach(m), 1e-6, m.id + ' last sleeper'); near(assert, s.rows[0].from, s.step / 2, 1e-9, m.id + ' first sleeper'); near(assert, s.step, 0.6, 0.02, m.id + ' spacing');
      assert.equal(s.rows.reduce((/** @type {number} */ n, /** @type {any} */ r) => n + r.count, 0), s.count); assert.ok(s.rows.every((/** @type {any} */ r, /** @type {number} */ i) => !i || r.length > s.rows[i - 1].length), m.id + ' longer and longer');
    }
    return 'ok';
  }, 60000);

  /** A track along x and the tool on it. @param {any} more of the line's */
  function setUp(more = {}) {
    const w = D.require('ai/write-tools'); const cs = w.create('turnout');
    const track = Object.assign({ name: 'Spår 1', description: null, start: [100, 50], direction: 0, horizontal: [{ type: 'line', length: 120, start_radius: null, end_radius: null }], start_height: 5, vertical: [{ type: 'gradient', length: null, start_gradient: 0.01, end_gradient: null }], cant: null, rail_head_distance: null, start_station: null }, more);
    const first = w.call(cs, 'create_alignment', track); if (first.error) throw new Error(first.error);
    const s = /** @type {any} */ ({ tool: 'turnout', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const none = () => document.createElement('span');
    const add = (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); if (out.error) s.error = `${name}: ${out.error}`; return !out.error; };
    const addAll = (/** @type {any[]} */ list) => { const refs = /** @type {any[]} */ ([]); return list.every((x) => { const ok = add(x.tool, typeof x.args === 'function' ? x.args(refs) : x.args); if (ok) { const op = cs.ops[cs.ops.length - 1]; refs.push(op.ref || null); } return ok; }); };
    const kit = { s, options: { schema: () => 'IFC4X3_ADD2', ops: () => cs.ops, marked: () => [] }, add, addAll, storeyArg: () => 'Plan 1', render() {}, toModel: (/** @type {number[]} */ p) => p, fromModel: (/** @type {number[]} */ p) => p, num: none, optionalNumber: none, textField: none };
    const lines = D.require('ui/bearbeta/line-tools').create(kit); return { cs, s, tool: lines.turnout, o: lines.state.turnout, of: (/** @type {string} */ name) => cs.ops.filter((/** @type {any} */ x) => x.tool === name) };
  }

  test('turnout: two clicks make its line, rails, blades, frog and sleepers one assembly', async (assert) => {
    await ready(); const { cs, s, tool, o, of } = setUp();
    tool.place([110, 50]); assert.equal(cs.ops.length, 1, 'one click only begins'); s.hover = [120, 52]; const drawn = tool.sketch(); assert.ok(drawn.length === 2 && drawn[1].pts[32][1] > 52, 'the diverging track is drawn before the second click'); s.hover = null;
    tool.place([120, 52]); assert.equal(s.error, '');
    const [, branch] = of('create_alignment'); assert.deepEqual([branch.start, branch.direction, branch.start_height], [[110, 50], 0, 5.1]); assert.ok(branch.horizontal[0].start_radius > 208 && branch.horizontal[0].start_radius < 209, 'to the left');
    const all = of('create_element'); const rails = all.filter((/** @type {any} */ x) => x.ifc_class === 'IfcRail'); assert.deepEqual(rails.map((/** @type {any} */ x) => x.predefined_type), ['STOCKRAIL', 'STOCKRAIL', 'BLADE', 'RAIL', 'BLADE', 'RAIL', 'RAIL', 'RAIL', 'CHECKRAIL', 'CHECKRAIL']);
    assert.deepEqual(rails.map((/** @type {any} */ x) => [x.shape.alignment.id, x.shape.alignment.offset_lateral]), [['new-1', -0.75], ['new-2', 0.75], ['new-1', 0.75], ['new-1', 0.75], ['new-2', -0.75], ['new-2', -0.75], ['new-1', 0.75], ['new-2', -0.75], ['new-1', -0.6515], ['new-2', 0.6515]]);
    // A check rail's face lies 41 mm from the running edge of the stock rail across from the frog, and it reaches past the frog at both ends.
    const guard = rails[8].shape.alignment.sections; const point = all.find((/** @type {any} */ x) => x.predefined_type === 'FROG').shape.alignment.sections; near(assert, 0.7175 - (0.6515 + 0.025), 0.041, 1e-9, 'flangeway'); near(assert, guard[3].distance - guard[0].distance, point[4].distance - point[0].distance + 1, 0.01, 'length'); assert.ok(guard[0].distance < point[0].distance && guard[3].distance > point[4].distance - 0.2, JSON.stringify(guard.map((/** @type {any} */ y) => y.distance)));
    // Its ends are bent out from the stock rail, which lies to the right here: 50 mm in half a metre (P-2342).
    assert.deepEqual(guard.map((/** @type {any} */ y) => y.outline[0][0]), [0.025, -0.025, -0.025, 0.025]); near(assert, guard[1].distance - guard[0].distance, 0.5, 1e-6, 'the bent end'); assert.equal(rails[9].shape.alignment.sections[0].outline[0][0], -0.075, 'the other the other way');
    // A blade widens from its tip until it is a whole rail, and only on the side of the stock rail.
    const wide = (/** @type {any} */ y) => { const low = Math.min(...y.outline.map((/** @type {number[]} */ p) => p[1])); const xs = y.outline.filter((/** @type {number[]} */ p) => p[1] === low).map((/** @type {number[]} */ p) => p[0]); return [Math.min(...xs), Math.max(...xs)]; }; const blade = rails[2].shape.alignment.sections; const [a, b] = [wide(blade[0]), wide(blade[blade.length - 1])];
    assert.ok(a[0] === -0.075 && a[1] === -0.07 && b[0] === -0.075 && b[1] === 0.075, JSON.stringify([a, b]));
    assert.equal(all.filter((/** @type {any} */ x) => x.predefined_type === 'FROG').length, 1);
    const sleepers = all.filter((/** @type {any} */ x) => x.predefined_type === 'SLEEPER').length; const copies = of('array_along').reduce((/** @type {number} */ n, /** @type {any} */ x) => n + x.refs.length, 0); assert.equal(sleepers + copies, 58);
    const [panel] = of('create_assembly'); assert.deepEqual([panel.predefined_type, panel.type_name, panel.ids.length, new Set(panel.ids).size], ['TURNOUTPANEL', 'EV-60E-208-1:9', 11 + sleepers, 11 + sleepers]);
    assert.ok(cs.ops.indexOf(panel) < cs.ops.findIndex((/** @type {any} */ x) => x.tool === 'array_along'), 'the copies become parts of it');
    const [set] = of('set_properties').filter((/** @type {any} */ x) => x.pset !== 'Pset_TrackElementTypeSleeper'); assert.deepEqual([set.ids[0], set.properties.BranchLineDirection, set.properties.MaximumSpeedLimitOfDivergingLine], [panel.ref, 'LEFTDEVIATION', 11.1111]);
    const kinds = of('set_properties').find((/** @type {any} */ x) => x.pset === 'Pset_TrackElementTypeSleeper'); assert.deepEqual([kinds.ids, kinds.properties], [of('define_type_from_element').map((/** @type {any} */ x) => x.ref), { SleeperType: 'CONCRETESLEEPER' }], 'every type of sleeper says what it is');
    assert.ok(cs.ops.length < 200, String(cs.ops.length));
    const { t } = D.require('ui/i18n'); o.name = `${t('model.edit.turnout.one')} 1`; tool.place([170, 50]); tool.place([180, 52]); assert.equal(s.error, t('model.edit.turnout.taken', { name: o.name })); tool.leave(); o.name = ''; s.error = ''; o.checklength = '3,2';
    // Against the line and with the rails there already: the sides are turned on the main track, and its rails are left out.
    const n = cs.ops.length; o.stem = false; tool.place([210, 50]); tool.place([200, 52]); assert.equal(s.error, ''); const later = cs.ops.slice(n);
    const line = later[0]; near(assert, Math.abs(line.direction), 180, 1e-6, 'the way'); near(assert, line.vertical[0].start_gradient, -0.01, 0.0001, 'the fall'); assert.ok(line.horizontal[0].start_radius < 0, 'to the right');
    const more = later.filter((/** @type {any} */ x) => x.ifc_class === 'IfcRail' && x.predefined_type !== 'CHECKRAIL'); assert.deepEqual([more.length, new Set(more.map((/** @type {any} */ x) => x.shape.alignment.id)).size, more[0].shape.alignment.offset_lateral], [4, 1, -0.75]);
    assert.deepEqual(later.filter((/** @type {any} */ x) => x.predefined_type === 'CHECKRAIL').map((/** @type {any} */ x) => Number((x.shape.alignment.sections[3].distance - x.shape.alignment.sections[0].distance).toFixed(4))), [3.2, 3.2], 'as long as it is written');
    const frog = later.find((/** @type {any} */ x) => x.predefined_type === 'FROG').shape.alignment.sections; assert.ok(frog[0].distance < frog[4].distance && frog.every((/** @type {any} */ y) => y.outline[0][0] > 0.5), 'the frog lies to the left of the line');
    assert.ok(later.filter((/** @type {any} */ x) => x.tool === 'array_along').every((/** @type {any} */ x) => x.offset_lateral === null || x.offset_lateral > 0), 'and so do the long sleepers');
    const D2 = /** @type {any} */ (globalThis).DUMP; if (D2) D2(cs.ops);
    return 'ok';
  }, 60000);

  test('turnout: a scissors crossover is as long as its four turnouts, and its rails are broken where they cross', async (assert) => {
    await ready(); const T = D.require('data/turnout');
    for (const x of T.SCISSORS) {
      const c = T.crossover(x.model, T.APART, 0.75, 0.15); near(assert, c.all, 2 * x.model.l4 + 4.5 * x.model.n, 1e-9, x.id); const end = c.at(c.length); assert.ok(Math.abs(end.x - c.all) < 1e-6 && Math.abs(end.y - 4.5) < 1e-6 && Math.abs(end.heading) < 1e-9, x.id + ' ends on the other track');
      const middle = c.at(c.length / 2); assert.ok(Math.abs(middle.x - c.all / 2) < 1e-6 && Math.abs(middle.y - 2.25) < 1e-6, x.id + ' crosses in the middle'); near(assert, c.rail(c.acute.at).y, 2.25, 1e-6, x.id + ' acute'); near(assert, c.rail(c.obtuse.at).x, c.all / 2, 1e-6, x.id + ' obtuse');
      assert.ok(0 < c.acute.from && c.acute.to < c.obtuse.from && c.obtuse.to < c.home.from && c.home.to < c.length, x.id + ' in turn'); near(assert, c.rail((c.home.from + c.home.to) / 2).y, 3.75, 0.02, x.id + ' the frog in the other track');
      const s = T.through(c, 4.5, 0.6, 2.5); const sum = (/** @type {string} */ on) => s.rows.filter((/** @type {any} */ r) => r.on === on).reduce((/** @type {number} */ n, /** @type {any} */ r) => n + r.count, 0); assert.deepEqual([sum('this') + sum('both'), sum('other')], [s.count, sum('this')]); assert.ok(s.rows.every((/** @type {any} */ r) => (r.on === 'both' ? r.length === 7 : 2 * r.length < 7)), x.id + ' the sleepers do not meet');
    }
    // The bent check rails lie inside of the two frogs in the middle, their faces the flangeway from both running edges there and their ends farther off.
    for (const x of T.SCISSORS) {
      const c = T.crossover(x.model, T.APART, 0.75, 0.15); const { angle } = T.branch(x.model); const [over, under] = T.innerGuards(c, x.model, T.APART, 0.7175, x.inner, 0.05); assert.equal(over.length, 5);
      const face = (/** @type {any} */ v) => 2.25 + 0.7175 / Math.cos(angle) - Math.abs(v.x - c.all / 2) * Math.tan(angle) - v.high; for (const i of [1, 2, 3]) near(assert, face(over[i]) * Math.cos(angle), x.inner, 1e-9, x.id + ' flangeway'); for (const i of [0, 4]) near(assert, face(over[i]) * Math.cos(angle), x.inner + 0.05, 0.001, x.id + ' end');
      near(assert, over[2].low + under[2].high, 4.5, 1e-9, x.id + ' one like the other'); assert.ok(over[0].low > under[0].high, 'they do not meet');
    }
    assert.deepEqual(T.MODELS.filter((/** @type {any} */ m) => T.movable(m) === true).length, T.MODELS.filter((/** @type {any} */ m) => /^EVR-/.test(m.name)).length);
    return 'ok';
  }, 60000);

  test('turnout: a scissors crossover between two parallel tracks is one assembly of four turnouts and a crossing', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const w = D.require('ai/write-tools');
    // The other track is drawn the other way, and the crossover to the right of the line that is clicked.
    const other = (/** @type {number} */ y, /** @type {number} */ z = 6.2) => ({ name: 'Spår 2', description: null, start: [220, y], direction: 180, horizontal: [{ type: 'line', length: 120, start_radius: null, end_radius: null }], start_height: z, vertical: [{ type: 'gradient', length: null, start_gradient: -0.01, end_gradient: null }], cant: null, rail_head_distance: null, start_station: null });
    for (const [y, z, words] of /** @type {Array<[number, number, string]>} */ ([[45.6, 6.2, t('model.edit.turnout.apart', { apart: D.require('ui/i18n').formatNumber(4.5) })], [45.5, 6.3, t('model.edit.turnout.level', { name: 'Spår 2' })]])) {
      const { cs, s, tool, o } = setUp(); w.call(cs, 'create_alignment', other(y, z)); o.model = 'KRYSSVX-60E-208-1:9'; tool.place([110, 50]); tool.place([120, 48]); assert.equal(s.error, words); assert.equal(cs.ops.length, 2);
    }
    const { cs, s, tool, o, of } = setUp(); w.call(cs, 'create_alignment', other(45.5)); o.model = 'KRYSSVX-60E-208-1:9'; tool.place([110, 50]); s.hover = [120, 48]; assert.equal(tool.sketch().length, 3, 'both crossing tracks are drawn'); s.hover = null; tool.place([120, 48]); assert.equal(s.error, '');
    const [, , p, q] = of('create_alignment'); assert.deepEqual([p.start, q.start, p.start_height, q.start_height], [[110, 50], [110, 45.5], 5.1, 5.1]); assert.ok(p.horizontal[0].start_radius < 0 && p.horizontal[2].start_radius > 0 && q.horizontal[0].start_radius > 0 && p.horizontal.length === 3, 'one to the right and back, the other to the left');
    const all = of('create_element'); const count = (/** @type {string} */ type) => all.filter((/** @type {any} */ x) => x.predefined_type === type).length; assert.deepEqual(['STOCKRAIL', 'BLADE', 'RAIL', 'CHECKRAIL', 'FROG'].map(count), [6, 8, 18, 6, 8]);
    // Every frog lies where rails of two tracks meet, and its sections are given across the line that was clicked.
    const drawn = new Map(D.require('ui/bearbeta/line-tools').linesOf([], cs.ops).map((/** @type {any} */ x) => [String(x.ref), x.line])); const place = (/** @type {any} */ a, /** @type {number} */ d, /** @type {number} */ left) => { const c = drawn.get(String(a.id)).at(d); return [c.x - Math.sin(c.heading) * left, c.y + Math.cos(c.heading) * left]; };
    const frogs = all.filter((/** @type {any} */ x) => x.predefined_type === 'FROG').map((/** @type {any} */ x) => { const a = x.shape.alignment; const y = a.sections[2]; return place(a, y.distance, (y.outline[0][0] + y.outline[1][0]) / 2).map((v) => Number(v.toFixed(1))); }).sort((/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] - b[0] || a[1] - b[1]);
    for (const want of [[135, 46.25], [135, 49.25], [135, 47.75], [141.8, 47], [141.8, 48.5], [148.55, 46.25], [148.55, 47.75], [148.55, 49.25]]) assert.equal(frogs.filter((/** @type {number[]} */ f) => Math.hypot(f[0] - want[0], f[1] - want[1]) < 0.15).length, 1, `a frog at ${want} among ${JSON.stringify(frogs)}`);
    // Whatever rail ends in the crossing does so at a frog.
    const ends = all.filter((/** @type {any} */ x) => x.predefined_type === 'RAIL' || x.predefined_type === 'STOCKRAIL').flatMap((/** @type {any} */ x) => { const a = x.shape.alignment; const line = drawn.get(String(a.id)); return [a.from, a.to === null ? line.length : a.to].map((d) => place(a, d, a.offset_lateral)); }).filter((/** @type {number[]} */ e) => e[0] > 132 && e[0] < 152);
    const sides = all.filter((/** @type {any} */ x) => x.predefined_type === 'FROG').flatMap((/** @type {any} */ x) => { const a = x.shape.alignment; return [a.sections[0], a.sections[4]].flatMap((y) => [y.outline[0][0] + 0.075, y.outline[1][0] - 0.075].map((v) => place(a, y.distance, v))); });
    assert.equal(ends.length, 32); for (const e of ends) assert.ok(sides.some((/** @type {number[]} */ f) => Math.hypot(e[0] - f[0], e[1] - f[1]) < 0.02), `a rail ends in the air at ${e}`);
    const sleepers = all.filter((/** @type {any} */ x) => x.ifc_class === 'IfcTrackElement' && x.predefined_type !== 'FROG').length; const [panel] = of('create_assembly'); assert.deepEqual([panel.type_name, panel.ids.length, new Set(panel.ids).size, of('define_type_from_element').length], ['KRYSSVX-60E-208-1:9', 46 + sleepers, 46 + sleepers, 10]);
    const [set] = of('set_properties').filter((/** @type {any} */ x) => x.pset !== 'Pset_TrackElementTypeSleeper'); assert.equal(set.properties.TypeOfTurnout, 'SCISSOR_CROSSOVER'); assert.ok(cs.ops.length < 200, String(cs.ops.length));
    return 'ok';
  }, 60000);

  /** The assembly laid as data/ifc-details reads one, with its lines as they are in the file and after more steps. @param {any} cs */
  function read(cs) {
    const { linesOf } = D.require('ui/bearbeta/line-tools'); const before = cs.ops.slice(); const names = linesOf([], before).map((/** @type {any} */ x) => String(x.ref)); const of = (/** @type {string} */ ref) => names.indexOf(String(ref)) + 1;
    const runs = before.filter((/** @type {any} */ x) => x.tool === 'create_element' && x.shape && x.shape.alignment).map((/** @type {any} */ x) => { const a = x.shape.alignment; const list = (a.sections || []).map((/** @type {any} */ y) => y.distance); const line = linesOf([], before)[of(a.id) - 1].line; return { cls: x.ifc_class.toUpperCase(), kind: x.predefined_type, line: of(a.id), from: list.length ? Math.min(...list) : a.from, to: list.length ? Math.max(...list) : a.to === null ? line.length : a.to }; });
    const at = (/** @type {any[]} */ steps, base = before) => { const [was, now] = [linesOf([], base), linesOf([], base.concat(steps))]; return (/** @type {number} */ n) => (now[n - 1] ? { ref: now[n - 1].ref, was: was[n - 1].line, now: now[n - 1].line, draft: now[n - 1].draft } : null); };
    const off = (/** @type {number} */ id, steps = /** @type {any[]} */ ([]), base = before) => D.require('data/turnout-redraw').off({ runs }, at(steps, base), id);
    const whole = (/** @type {number} */ id, /** @type {any[]} */ steps) => { const lineAt = at(steps); const { ref, was, now } = /** @type {any} */ (lineAt(id)); return D.require('data/road-redraw').plan({ ref, was, now, before: [], events: [], id, lineAt, things: { swept: [], left: [], placed: [], features: [], pavements: [], junctions: [], turnouts: [{ id: 70, name: 'Växel 1', at: 10, runs }] } }); };
    return { off, whole, before, step: (/** @type {string} */ ref, /** @type {any} */ more) => Object.assign({ tool: 'edit_alignment', id: ref }, more), line: (/** @type {number} */ n, /** @type {any[]} */ steps) => linesOf([], before.concat(steps))[n - 1].line };
  }
  const SLIP = Math.atan(1 / 9) * 180 / Math.PI;
  /** A second track that crosses the first 60 m along it, at the slip crossing's angle. @param {any} more @param {number} [turn] degrees */
  const across = (more = {}, turn = SLIP) => { const a = turn * Math.PI / 180; const fall = 0.01 * Math.cos(a); return Object.assign({ name: 'Spår 2', description: null, start: [160 - 60 * Math.cos(a), 50 - 60 * Math.sin(a)], direction: turn, horizontal: [{ type: 'line', length: 120, start_radius: null, end_radius: null }], start_height: 5.6 - 60 * fall, vertical: [{ type: 'gradient', length: null, start_gradient: fall, end_gradient: null }], cant: null, rail_head_distance: null, start_station: null }, more); };
  /** The same track the other way round. */
  const back = () => { const x = across(); const a = SLIP * Math.PI / 180; const [dx, dy] = [120 * Math.cos(a), 120 * Math.sin(a)]; const fall = x.vertical[0].start_gradient; return Object.assign(x, { start: [x.start[0] + dx, x.start[1] + dy], direction: SLIP - 180, start_height: x.start_height + 120 * fall, vertical: [{ type: 'gradient', length: null, start_gradient: -fall, end_gradient: null }] }); };

  test('turnout: a slip crossing\'s curves meet both tracks, and its rails end at the frogs and the blades (P-2342)', async (assert) => {
    await ready(); const { t, formatNumber } = D.require('ui/i18n'); const T = D.require('data/turnout'); const w = D.require('ai/write-tools');
    const c = T.slip(T.SLIPS[0], 0.75, 0.15, 0.05); const end = c.at(c.arc); near(assert, end.x - c.tangent, c.tangent * Math.cos(c.angle), 1e-9, 'x'); near(assert, end.y, c.tangent * Math.sin(c.angle), 1e-9, 'y'); near(assert, T.SLIPS[0].l5 - c.tangent, 6.9, 0.1, 'the straight after the curve, L3 of the handbook');
    for (const [model, second, click, curves, kinds] of /** @type {Array<[string, any, number[][], number, number[]]>} */ ([['DKV-S54-190-1:9', across(), [[158, 50]], 2, [6, 8, 14, 6, 4]], ['EKV-S54-190-1:9', across(), [[158, 50], [155, 53]], 1, [3, 4, 13, 6, 4]], ['EKV-S54-190-1:9', back(), [[162, 50], [155, 47]], 1, [3, 4, 13, 6, 4]]])) {
      const { cs, s, tool, o, of } = setUp(); w.call(cs, 'create_alignment', second); o.model = model; assert.ok(t(tool.step()) !== tool.step()); click.forEach((p, i) => { if (i) { s.hover = p; assert.equal(tool.sketch().length, 2, 'the curve is drawn before the second click'); s.hover = null; } tool.place(p); }); assert.equal(s.error, '');
      const lines = of('create_alignment'); assert.equal(lines.length, 2 + curves); const { linesOf } = D.require('ui/bearbeta/line-tools'); const drawn = linesOf([], cs.ops); const by = new Map(drawn.map((/** @type {any} */ x) => [String(x.ref), x.line])); const nearest = D.require('data/alignment-draft').nearest;
      // Each curve begins on one track and ends on the other, the same way and as high.
      const which = drawn.slice(2).map(({ line }) => [0, line.length].map((d) => { const p = line.at(d); const at = [0, 1].filter((i) => { const n = nearest(drawn[i].line, [p.x, p.y]); const q = drawn[i].line.at(n.at); return Math.hypot(q.x - p.x, q.y - p.y) < 0.002 && Math.abs(Math.sin(q.heading - p.heading)) < 1e-5 && Math.abs(q.z - p.z) < 0.002; }); assert.equal(at.length, 1, `${model}: an end on ${at.length} tracks`); return at[0]; })); assert.deepEqual(which, Array.from({ length: curves }, () => [0, 1]));
      const all = of('create_element'); assert.deepEqual(['STOCKRAIL', 'BLADE', 'RAIL', 'CHECKRAIL', 'FROG'].map((k) => all.filter((/** @type {any} */ x) => x.predefined_type === k).length), kinds, model);
      const place = (/** @type {any} */ a, /** @type {number} */ d, /** @type {number} */ left) => { const q = by.get(String(a.id)).at(d); return [q.x - Math.sin(q.heading) * left, q.y + Math.cos(q.heading) * left]; }; const far = (/** @type {number[]} */ p, /** @type {number[]} */ q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
      const frogs = all.filter((/** @type {any} */ x) => x.predefined_type === 'FROG').flatMap((/** @type {any} */ x) => { const a = x.shape.alignment; return [a.sections[0], a.sections[4]].flatMap((y) => [y.outline[0][0] + 0.075, y.outline[1][0] - 0.075].map((v) => place(a, y.distance, v))); });
      const long = all.filter((/** @type {any} */ x) => /^(RAIL|STOCKRAIL|BLADE)$/.test(x.predefined_type)); const others = long.map((/** @type {any} */ x) => { const a = x.shape.alignment; const line = by.get(String(a.id)); const list = (a.sections || []).map((/** @type {any} */ y) => y.distance); return (list.length ? [Math.min(...list), Math.max(...list)] : [a.from, a.to === null ? line.length : a.to]).map((d) => place(a, d, a.offset_lateral)); });
      let open = 0; others.forEach((/** @type {number[][]} */ e, /** @type {number} */ i) => e.forEach((p) => { if (long[i].predefined_type === 'BLADE' || frogs.some((f) => far(p, f) < 0.02) || others.some((/** @type {number[][]} */ y, /** @type {number} */ j) => j !== i && y.some((q) => far(p, q) < 0.02))) return; open++; assert.ok(Math.abs(far(p, [160, 50]) - 17.5) < 0.1, `${model}: a rail ends in the air at ${p}`); })); assert.equal(open, 8, 'both rails of both tracks go on at each end');
      const [panel] = of('create_assembly'); assert.deepEqual([panel.predefined_type, panel.type_name], ['TURNOUTPANEL', model]); const set = of('set_properties').find((/** @type {any} */ x) => x.ids[0] === panel.ref); assert.equal(set.properties.TypeOfTurnout, curves === 2 ? 'DOUBLE_SLIP_CROSSING' : 'SINGLE_SLIP_CROSSING');
      const kinked = all.filter((/** @type {any} */ x) => x.predefined_type === 'CHECKRAIL' && x.shape.alignment.sections.length === 5); assert.equal(kinked.length, 2, 'one bent check rail at each frog in the middle'); for (const x of kinked) near(assert, 0.7175 - Math.max(...x.shape.alignment.sections.map((/** @type {any} */ y) => Math.max(...y.outline.map((/** @type {number[]} */ p) => Math.abs(p[0]))))), 0.053, 1e-6, 'flangeway');
      const sleepers = all.filter((/** @type {any} */ x) => x.ifc_class === 'IfcTrackElement' && x.predefined_type !== 'FROG').length; assert.equal(sleepers + of('array_along').reduce((/** @type {number} */ n, /** @type {any} */ x) => n + x.refs.length, 0), 58); assert.ok(cs.ops.length < 200, `${model}: ${cs.ops.length} steps`);
      if (model[0] === 'E') { const line = drawn[2].line; const p = line.at(line.length / 2); assert.equal(p.y > 50, click[1][1] > 50, 'the curve on the side that was clicked'); }
    }
    const refused = (/** @type {any} */ second, /** @type {number[]} */ at, /** @type {string} */ words) => { const { cs, s, tool, o } = setUp(); if (second) w.call(cs, 'create_alignment', second); const n = cs.ops.length; o.model = 'DKV-S54-190-1:9'; tool.place(at); assert.equal(s.error, words); assert.equal(cs.ops.length, n); };
    refused(null, [160, 50], t('model.edit.turnout.slip.none')); refused(across(), [120, 50], t('model.edit.turnout.slip.none')); refused(across({}, 7), [160, 50], t('model.edit.turnout.slip.angle', { have: formatNumber(7), need: formatNumber(6.34), n: 9 }));
    refused(across({ start_height: 5.2 }), [160, 50], t('model.edit.turnout.slip.level', { name: 'Spår 2' })); refused(across({ horizontal: [{ type: 'line', length: 70, start_radius: null, end_radius: null }] }), [160, 50], t('model.edit.turnout.short', { need: formatNumber(35), have: formatNumber(27.5) }));
    return 'ok';
  }, 60000);

  test('turnout: a scissors crossover and a slip crossing follow when both their tracks are moved alike (P-2342)', async (assert) => {
    await ready(); const w = D.require('ai/write-tools'); const beside = { name: 'Spår 2', description: null, start: [220, 54.5], direction: 180, horizontal: [{ type: 'line', length: 120, start_radius: null, end_radius: null }], start_height: 6.2, vertical: [{ type: 'gradient', length: null, start_gradient: -0.01, end_gradient: null }], cant: null, rail_head_distance: null, start_station: null };
    for (const [model, second, clicks, stem] of /** @type {Array<[string, any, number[][], boolean]>} */ ([['KRYSSVX-60E-208-1:9', beside, [[110, 50], [120, 52]], true], ['KRYSSVX-60E-300-1:9', beside, [[110, 50], [120, 52]], false], ['DKV-S54-190-1:9', across(), [[160, 50]], true], ['EKV-S54-190-1:9', across(), [[160, 50], [150, 48]], true], ['EKV-S54-190-1:9', back(), [[160, 50], [150, 53]], true]])) {
      const { cs, s, tool, o } = setUp(); w.call(cs, 'create_alignment', second); o.model = model; o.stem = stem; for (const p of clicks) tool.place(p); assert.equal(s.error, ''); const { off, whole, step, line, before } = read(cs); const refs = D.require('ui/bearbeta/line-tools').linesOf([], before).map((/** @type {any} */ x) => x.ref);
      assert.equal(off(1), null, model + ' lies right'); assert.equal(off(2), null);
      // Both tracks turned 30 degrees round the origin, moved and raised.
      const turned = (/** @type {any} */ x) => { const a = Math.PI / 6; const [px, py] = x.start; return { start: [px * Math.cos(a) - py * Math.sin(a) + 7, px * Math.sin(a) + py * Math.cos(a) - 3], direction: x.direction + 30, start_height: x.start_height + 2 }; }; const [first, other] = [step(refs[0], turned({ start: [100, 50], direction: 0, start_height: 5 })), step(refs[1], turned(second))];
      assert.equal(/** @type {any} */ (off(1, [first])).why, 'turnout.tracks', model + ': one track alone'); const got = /** @type {any} */ (off(1, [first, other])); assert.ok(got && got.args, `${model}: ${got && got.why}`); assert.equal(got.main, 1); assert.equal(1 + got.more.length, refs.length - 2, 'every curve');
      const moves = [got.args, ...got.more].map((x) => Object.assign({ tool: 'edit_alignment' }, x)); for (const x of moves) { const n = refs.indexOf(x.id) + 1; const [p, q] = [line(n, []), line(n, moves)]; for (const d of [0, p.length / 2, p.length]) { const [a, b] = [p.at(d), q.at(d)]; const want = turned({ start: [a.x, a.y], direction: 0, start_height: a.z }); near(assert, Math.hypot(b.x - want.start[0], b.y - want.start[1]), 0, 0.003, `${model} at ${d}`); near(assert, b.z, want.start_height, 0.003, `${model} height`); } }
      assert.equal(off(1, [first, other, ...moves]), null, model + ' lies right again');
      // One track changed and saved, and then the other: the one that still meets the curves tells where they belong.
      const later = /** @type {any} */ (off(2, [other], before.concat(first))); assert.ok(later && later.args, `${model} in two rounds: ${later && later.why}`); near(assert, later.args.start[0], got.args.start[0], 0.003, 'the same place'); near(assert, later.args.start[1], got.args.start[1], 0.003, 'the same place');
      // Steeper both, and one bent in the turnout.
      const curved = step(refs[0], { horizontal: [{ type: 'line', length: 62, start_radius: null, end_radius: null }, { type: 'arc', length: 58, start_radius: 500, end_radius: 500 }] }); assert.equal(/** @type {any} */ (off(1, [curved])).why, 'turnout.curved'); assert.equal(/** @type {any} */ (off(2, [curved])).why, 'turnout.tracks', 'what is wrong with the other track is said so'); assert.equal(/** @type {any} */ (off(1, [step(refs[1], { start_height: second.start_height + 0.1 })])).why, 'turnout.tracks', 'as high as each other');
      // The redraw after the line takes every curve as a step, and names the turnout once.
      const told = whole(1, [first, other]); assert.deepEqual([told.steps.map((/** @type {any} */ x) => [x.tool, x.args.id]), told.follows, told.stays], [moves.map((x) => ['edit_alignment', x.id]), [{ kind: 'turnout', name: 'Växel 1', id: 70 }], []]); assert.deepEqual(whole(1, [first]).stays.map((/** @type {any} */ x) => x.why), ['turnout.tracks']);
      for (const x of [first, other, ...moves]) { const { tool: name, ...args } = x; const out = w.call(cs, name, args); assert.ok(!out.error, `${model}: ${out.error}`); }
    }
    return 'ok';
  }, 60000);

  test('turnout: a track that cannot take one is refused with the reason and nothing made', async (assert) => {
    await ready(); const { t, formatNumber } = D.require('ui/i18n');
    const refused = (/** @type {any} */ more, /** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {string} */ words) => { const { cs, s, tool } = setUp(more); tool.place(a); tool.place(b); assert.equal(s.error, words); assert.equal(cs.ops.length, 1); };
    refused({}, [200, 50], [210, 52], t('model.edit.turnout.short', { need: formatNumber(34.7), have: formatNumber(20) }));
    refused({ horizontal: [{ type: 'line', length: 20, start_radius: null, end_radius: null }, { type: 'arc', length: 100, start_radius: 500, end_radius: 500 }] }, [105, 50], [115, 52], t('model.edit.turnout.curved'));
    refused({ vertical: [{ type: 'gradient', length: 20, start_gradient: 0, end_gradient: null }, { type: 'gradient', length: null, start_gradient: 0.01, end_gradient: null }] }, [105, 50], [115, 52], t('model.edit.turnout.bent'));
    refused({ cant: [{ type: 'constant', length: null, left: [0, 0], right: [0.05, 0.05] }], rail_head_distance: 1.5 }, [105, 50], [115, 52], t('model.edit.turnout.canted'));
    return 'ok';
  }, 60000);

  test('turnout: with Python the scissors crossovers, the slip crossings and a turnout with check rails are in the file as they were laid (P-2208, P-2342)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); await D.ensure(['engines', 'model-new', 'draw', 'import'], () => null); const { bridge } = D.require('data/python-bridge'); await bridge.start(); const w = D.require('ai/write-tools'); const step = D.require('data/ifc-step');
    const draw = (/** @type {string} */ model, /** @type {number[]} */ a, /** @type {number[]} */ b) => { const { cs, s, tool, o } = setUp(); w.call(cs, 'create_alignment', /-S54-/.test(model) ? across() : { name: 'Spår 2', description: null, start: [100, 54.5], direction: 0, horizontal: [{ type: 'line', length: 120, start_radius: null, end_radius: null }], start_height: 5, vertical: [{ type: 'gradient', length: null, start_gradient: 0.01, end_gradient: null }], cant: null, rail_head_distance: null, start_station: null });
      o.model = model; tool.place(a); if (b.length) tool.place(b); assert.equal(s.error, ''); return cs; };
    // They take more steps than one change set holds, so each is tried in a file of its own.
    const kindsOf = (/** @type {any} */ x) => ['STOCKRAIL', 'BLADE', 'RAIL', 'CHECKRAIL', 'FROG'].map((k) => x.runs.filter((/** @type {any} */ r) => r.kind === k).length); const said = /** @type {string[]} */ ([]);
    const empty = (await bridge.runIfcNewModel('IFC4X3_ADD2', { project: 'P', site: 'Tomten', building: 'Hus', storey: 'Plan 1', elevation: 0 }, { fileName: 'v.ifc' })).bytes; const ds = await D.require('io/import').run(new File([empty], 'vaxel.ifc'), { format: 'model' }, null, 'Växlarna');
    try {
      for (const [model, a, b, tracks, kinds] of /** @type {Array<[string, number[], number[], number, number[]]>} */ ([['KRYSSVX-60E-208-1:9', [110, 50], [120, 52], 4, [6, 8, 18, 6, 8]], ['KRYSSVX-60E-300-1:9', [110, 50], [120, 52], 4, [6, 8, 18, 6, 8]], ['KRYSSVX-60E-760-1:15', [101, 50], [110, 52], 4, [6, 8, 18, 6, 8]], ['DKV-S54-190-1:9', [160, 50], [], 4, [6, 8, 14, 6, 4]], ['EKV-S54-190-1:9', [160, 50], [155, 48], 3, [3, 4, 13, 6, 4]], ['EV-60E-208-1:9-straight', [215, 50], [205, 48], 2, [2, 2, 4, 2, 1]]])) {
        const cs = draw(model, a, b); const from = performance.now(); const out = await D.require('data/ifc-ops').previewChangeset(ds.id, w.toWheel(cs), { changesetId: cs.id }); said.push(`${model}: ${cs.ops.length} steps, ${((performance.now() - from) / 1000).toFixed(1)} s`); assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
        const bytes = typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : out.bytes; const key = `vaxel:${model}:${bytes.length}`; const ask = (/** @type {string} */ what, /** @type {any} */ id) => step.details(what, key, async () => bytes, id); const { alignments } = await ask('alignments', undefined); assert.equal(alignments.length, Math.max(3, tracks));
        const main = alignments.find((/** @type {any} */ x) => x.name === 'Spår 1'); const { turnouts } = await ask('followers', main.id); assert.equal(turnouts.length, 1); const [one] = turnouts; assert.deepEqual([new Set(one.runs.map((/** @type {any} */ r) => r.line)).size, kindsOf(one)], [tracks, kinds]);
        const drafts = D.require('data/alignment-draft'); const by = new Map(alignments.map((/** @type {any} */ x) => { const draft = drafts.draftOf(x); return [x.id, { ref: x.guid, was: drafts.lineOf(draft), now: drafts.lineOf(draft), draft }]; })); const got = D.require('data/turnout-redraw').off(one, (/** @type {number} */ id) => by.get(id) || null, main.id);
        assert.equal(got, null, `${model}: a turnout laid lies right: ${JSON.stringify(got)}`);
      }
      return said.join('; ');
    } finally { await D.require('data/datasets').remove(ds.id).catch(() => {}); }
  }, 900000);
})();
