// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Körspår (P-1961): the way each unit goes against what geometry says of a circle, the area swept, what stands in it, and the dialog. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = () => D.ensure(['road'], () => ({ swept: D.require('analysis/swept-path'), vehicles: D.require('data/design-vehicles'), shell: D.require('data/building-shell') }));
  async function turfOf() { const g = /** @type {any} */ (globalThis); if (!g.turf) await D.assets.loadVendorScript('vendor/turf/turf.min.js'); return g.turf; }
  const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
  /** A round of a circle about the origin, against the clock. @param {number} r @param {number} turns */
  const round = (r, turns) => Array.from({ length: Math.round(turns * 400) + 1 }, (_x, i) => [r * Math.cos(i / 400 * 2 * Math.PI), r * Math.sin(i / 400 * 2 * Math.PI)]);
  /** A tractor and its semi-trailer, of made-up measures. */
  const SEMI = [{ base: 4, front: 1.4, rear: 1, width: 2.55, hitch: -0.5 }, { base: 8, front: 1.6, rear: 3, width: 2.55 }];
  const box = (id, x0, x1, y0, y1, z0, z1) => { const pos = []; for (const z of [z0, z1]) for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) pos.push(x, y, z); return { id, pos, ix: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] }; };

  test('swept path: round a circle each axle settles on the radius geometry gives, and the wheels on their angle (P-1961)', async (assert) => {
    const { swept } = await load(); const steps = swept.drive(round(15, 2), SEMI); const end = steps[steps.length - 1]; const r = (p) => Math.hypot(p[0], p[1]);
    const axle = Math.sqrt(15 ** 2 - 4 ** 2); const pin = Math.hypot(axle, 0.5); const trailer = Math.sqrt(pin ** 2 - 8 ** 2);
    assert.ok(near(r(end.units[0].axle), axle), `${r(end.units[0].axle)} against ${axle}`); assert.ok(near(r(end.units[1].at), pin), 'the coupling'); assert.ok(near(r(end.units[1].axle), trailer), `${r(end.units[1].axle)} against ${trailer}`);
    assert.ok(near(end.steer, Math.asin(4 / 15), 0.02), 'to the left: ' + end.steer);
    const right = swept.drive(round(15, 2).map(([x, y]) => [x, -y]), SEMI); assert.ok(near(right[right.length - 1].steer, -end.steer, 1e-9) && near(right[right.length - 1].units[1].bend, -end.units[1].bend, 1e-9), 'to the right as to the left');
    const straight = swept.drive([[0, 0], [30, 0]], SEMI); assert.equal(swept.mostOf(straight).steer.angle, 0); assert.ok(near(straight[straight.length - 1].units[1].axle[0], 30 - 3.5 - 8, 1e-9));
    return 'ok';
  });

  test('swept path: the area holds the vehicle at every step, leaves an island free, and a part in it is found by its height (P-1961)', async (assert) => {
    const { swept } = await load(); const turf = await turfOf(); const [E, N] = [674000, 6580000]; const inside = (p, r) => { let is = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = [r[i], r[j]]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) is = !is; } return is; };
    const way = [[E - 40, N]].concat(Array.from({ length: 95 }, (_x, i) => [E + 15 * Math.sin(i / 60), N + 15 - 15 * Math.cos(i / 60)])); const steps = swept.drive(way, SEMI);
    const rings = await swept.areaOf(turf, steps, { margin: 0.05 }); assert.equal(rings.length, 1); assert.ok(rings[0].length <= 500, 'corners: ' + rings[0].length);
    assert.ok(steps.every((s) => s.units.every((u) => u.body.every((p) => inside(p, rings[0])))), 'every corner of every body');
    // Straight ahead it is the vehicle's length and the way, as wide as the vehicle.
    const ahead = await swept.areaOf(turf, swept.drive([[0, 0], [30, 0]], [{ base: 5, front: 1, rear: 2, width: 2.5 }])); assert.ok(near(swept.sizeOf(ahead[0]), 38 * 2.5, 0.01), String(swept.sizeOf(ahead[0])));
    const about = await swept.areaOf(turf, swept.drive(round(15, 1), SEMI)); assert.ok(about.length > 1 && !about.some((r) => inside([0, 0], r)), 'the island in the middle is none of it');
    const level = [[0, 0, 10], [40, 0, 10]]; const area = await swept.areaOf(turf, swept.drive(level, SEMI));
    const items = [box(1, 20, 20.2, 1, 1.2, 9, 12), box(2, 20, 20.2, 1.5, 2, 9, 12), box(3, 20, 21, -1, 1, 9, 10.1), box(4, 20, 21, -5, 5, 15, 16), box(5, 20, 20.2, -9, 9, 9, 11), box(6, -20, 60, -20, 20, 11, 11.2)];
    assert.deepEqual(await swept.hitsOf(items, area, level, { low: 0.2, high: 4.5 }), [1, 5, 6], 'a post in the way, not one beside, a kerb, a roof over it; a wall across and a slab through');
    assert.deepEqual(await swept.areaOf(turf, steps, { stopped: () => true }), [], 'stopped, it is none');
    // What is drawn lies on the road beside it, else on the terrain, else on the storey: the post by a road ten metres up is found.
    const road = { length: 40, at: (d) => ({ x: d, y: 0, z: 10 }) }; const nearest = (_l, q) => ({ at: Math.min(40, Math.max(0, q[0])), left: q[1] }); const drawn = [[0, 0, 0], [40, 0, 0], [40, 90, 0], [40, 300, 0]];
    const on = swept.laidOn(drawn, { lines: [{ name: 'Infart', line: road }], nearest, ground: (_x, y) => (y < 100 ? 7 : null), floor: 0 }); assert.deepEqual([on.way.map((p) => p[2]), on.lines, on.ground, on.level], [[10, 10, 7, 0], ['Infart'], true, true]);
    const flat = drawn.slice(0, 2); assert.deepEqual([await swept.hitsOf(items, area, flat, { low: 0.2, high: 4.5 }), await swept.hitsOf(items, area, on.way.slice(0, 2), { low: 0.2, high: 4.5 })], [[], [1, 5, 6]]);
    return 'ok';
  });

  test('swept path: a vehicle\'s measures as units, the first that is missing named, the last one kept (P-1961)', async (assert) => {
    const { vehicles } = await load(); const KEY = 'dataspatium.swept-vehicle'; const was = localStorage.getItem(KEY);
    try {
      const own = { base: '4', front: '1,4', rear: '1', width: '2,55' }; const v = (form, more = {}) => ({ form, name: '', height: '', most: '', values: Object.assign({}, own, more) }); const pulled = { 'trailer.base': '8', 'trailer.front': '1,6', 'trailer.rear': '3', 'trailer.width': '2,55' };
      assert.deepEqual(vehicles.unitsOf(v('rigid')), { units: [{ base: 4, front: 1.4, rear: 1, width: 2.55, hitch: 0 }], wrong: '' });
      assert.equal(vehicles.unitsOf(v('semi')).wrong, 'pin'); assert.equal(vehicles.unitsOf(v('semi', Object.assign({ pin: '4' }, pulled))).wrong, 'pin'); assert.equal(vehicles.unitsOf(v('rigid', { base: 'fyra' })).wrong, 'base'); assert.equal(vehicles.unitsOf(v('rigid', { width: '0' })).wrong, 'width');
      assert.equal(vehicles.unitsOf(v('semi', Object.assign({ pin: '0,5' }, pulled))).units[0].hitch, -0.5); assert.deepEqual(vehicles.unitsOf(v('trailer', Object.assign({ hook: '1,2', bar: '3' }, pulled))).units.map((u) => [u.base, u.width, u.hitch]), [[4, 2.55, 1.2], [3, 0, 0], [8, 2.55, 0]]);
      vehicles.keep(v('semi', { pin: '0,5' })); assert.equal(vehicles.last().values.pin, '0,5'); assert.equal(vehicles.last().form, 'semi');
      localStorage.setItem(KEY, '{"form":"constructor","values":{"base":7}}'); assert.deepEqual([vehicles.last().form, vehicles.last().values], ['rigid', {}]);
    } finally { if (was === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, was); }
    return 'ok';
  });

  test('swept path: the 19 design vehicles add up to the length the source gives, turn as it says, and say what it lacks (P-2045)', async (assert) => {
    const { swept, vehicles } = await load(); const { STANDARDS, FORMS } = vehicles; const EMPTY = () => ({ form: 'rigid', name: '', height: '', most: '', standard: '', values: {} });
    // The lengths of figures 3.6 to 3.23; the ones left out lack a measure that the length needs.
    const LENGTH = { P: 4.9, Ph: 13.3, Lbm: 7, Los: 9.4, Lbn: 12, Bf: 13, Bb: 15, Bbsa: 15, Bl: 18, Lps: 16, Ls: 24, Ts: 13.3, S: 19.8, Lmod: 25.25, Lmodf: 34.5, Lspec: 19, Lu: 14.3, Ldrift: 10.95 };
    const LACKS = { Ls: ['hook', 'bar', 'trailer.front'], Ts: ['rear', 'trailer.gap'], S: ['rear', 'trailer.gap'], Lmod: ['hook', 'bar', 'trailer.front'], Lmodf: ['trailer.front', 'trailer.rear'], Lspec: ['trailer.front'], Mc: ['base', 'front', 'rear'] };
    assert.equal(STANDARDS.length, 19); assert.equal(new Set(STANDARDS.map((x) => x.code)).size, 19);
    for (const x of STANDARDS) {
      const v = vehicles.choose(EMPTY(), x.code); const at = vehicles.standingOf(v); assert.deepEqual([at.changed, at.filled, at.missing], [[], [], LACKS[x.code] || []], x.code); assert.ok(Object.keys(x.m).every((k) => FORMS[x.form].includes(k)), x.code); const got = vehicles.unitsOf(v); assert.equal(!got.wrong, !LACKS[x.code], x.code);
      const m = x.m; const own = m.front + m.base + (m.nose || 0); const behind = m['trailer.base'] + m['trailer.rear'];
      const long = { rigid: () => own + m.rear, nose: () => own + m.rear, semi: () => own - m.pin + behind, trailer: () => own + x.together + behind, cart: () => own + m.hook + behind, rearsteer: () => own + m.hook + behind, double: () => own + m.hook + m.bar + m['trailer.base'] + m['trailer.hook'] + m['second.base'] + m['second.rear'] }[x.form]();
      if (LENGTH[x.code]) assert.ok(near(long, LENGTH[x.code], 0.101), `${x.code}: ${long} against ${LENGTH[x.code]}`);
      // A vehicle without a joint, its wheels turned as table 3.4 says: its outermost corner goes about the turning radius of the figure.
      if (x.most === 42.5) { const [u] = got.units; const axle = u.base / Math.tan(x.most * Math.PI / 180); const out = Math.max(Math.hypot(axle + u.width / 2, u.base + u.front), u.nose ? Math.hypot(axle + u.nose.width / 2, u.base + u.nose.front) : 0); assert.ok(near(out, x.turn, 0.9), `${x.code}: ${out} against ${x.turn}`); }
    }
    const v = vehicles.choose(EMPTY(), 'Lbn'); assert.equal(v.name, 'Lbn'); v.values.rear = '3,40'; assert.deepEqual(vehicles.standingOf(v).changed, [], 'the same however it is written'); v.values.rear = '3,5'; v.most = ''; assert.deepEqual(vehicles.standingOf(v).changed, ['rear', 'most']);
    vehicles.choose(v, ''); assert.deepEqual([v.name, v.standard, v.values.base, vehicles.standingOf(v)], ['', '', '6', null]); return 'ok';
  });

  test('swept path: what is carried in front is swept too, and a vehicle that steers behind keeps its front axle on the line (P-2045)', async (assert) => {
    const { swept, vehicles } = await load(); const turf = await turfOf(); const made = (code, more = {}) => { const v = vehicles.choose({ values: {} }, code); Object.assign(v.values, more); return vehicles.unitsOf(v).units; };
    const plough = swept.drive([[0, 0], [30, 0]], made('Ldrift')); const [ring] = await swept.areaOf(turf, plough); const wide = ring.filter((p) => p[0] > 2).map((p) => p[1]); assert.ok(near(Math.max(...wide), 1.85) && near(Math.min(...wide), -1.85), 'the blade'); assert.ok(near(Math.max(...ring.map((p) => p[0])), 32.85)); assert.deepEqual(swept.mostOf(plough).bends, [], 'and it is no joint');
    const steps = swept.drive(round(15, 2), made('S', { rear: '0,5', 'trailer.gap': '3' })); const end = steps[steps.length - 200]; const r = (p) => Math.hypot(p[0], p[1]); const hook = Math.hypot(15, 4.4);
    assert.ok(near(r(end.units[0].axle), 15, 0.01) && near(r(end.units[1].at), hook, 0.05), `${r(end.units[1].at)} against ${hook}`); assert.ok(near(r(end.units[1].axle), Math.sqrt(hook ** 2 - 8.35 ** 2), 0.05)); assert.ok(near(end.steer, Math.atan(3.6 / 15), 0.02), 'the rear wheels: ' + end.steer);
    // The rear end swings out of the curve, which no vehicle steered in front does.
    assert.ok(Math.max(...end.units[0].body.map(r)) > 17.3, 'farther out than its front corner'); assert.ok(Math.hypot(15 + 1.95, 2.3) < 17.2); const long = swept.drive(round(20, 1), made('Lmodf', { 'trailer.front': '1,6', 'trailer.rear': '0' })); assert.equal(long[0].units.length, 4); assert.equal(swept.mostOf(long).bends.length, 3); return 'ok';
  });

  test('swept path: a missing measure keeps its capital in German inside the sentence', async (assert) => {
    await load(); const i18n = D.require('ui/i18n'); const before = i18n.language(); await i18n.loadLanguage('de'); const { list } = D.require('ui/bearbeta/vehicle-choice');
    try {
      i18n.setLanguage('de', { persist: false }); assert.equal(list(['trailer.front']), 'Überhang vorn am Anhänger');
      i18n.setLanguage('sv', { persist: false }); assert.equal(list(['trailer.front']), i18n.t('swept.trailer.front').replace(' (m)', '').toLowerCase());
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('swept path: a design vehicle is chosen, its source said, and its measures are the person\'s own once changed (P-2045)', async (assert) => {
    await load(); const { t } = D.require('ui/i18n'); const KEY = 'dataspatium.swept-vehicle'; const was = localStorage.getItem(KEY); localStorage.removeItem(KEY); let f = /** @type {any} */ (null);
    try {
      f = D.require('ui/bearbeta/swept-path-form').create({ way: [[0, 0, 0], [40, 0, 0], [45, 1, 0]], schema: 'IFC4X3_ADD2' }); document.body.appendChild(f.node); await f.first; const q = (sel) => f.node.querySelector(sel); const set = async (key, value) => { const el = q(`[data-swept-field="${key}"]`); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); await f.draw(); };
      await set('standard', 'Lbn'); assert.equal(f.vehicle.values.base, '6'); assert.ok(q('[data-vehicle-source]').textContent.includes('TRV 2024:148 2.0') && q('[data-vehicle-source]').textContent.includes('3.10') && q('[data-vehicle-source]').textContent.includes('2027-01-01'), q('[data-swept-standard]').textContent);
      assert.ok(q('[data-swept-vehicle]').textContent.includes('Lbn') && q('[data-swept-vehicle]').textContent.includes('TRV 2024:148 2.0')); assert.ok(f.result().name.includes('TRV 2024:148 2.0'), f.result().name); assert.ok(!q('[data-vehicle-changed]'));
      await set('base', '6,2'); assert.ok(q('[data-vehicle-changed]')); assert.ok(!f.result().name.includes('TRV'), f.result().name);
      for (const x of D.require('data/design-vehicles').STANDARDS) { await set('standard', x.code); assert.ok(!/swept\.|junction\.|\{\w+\}|undefined/.test(f.node.textContent), x.code + ': ' + f.node.textContent); assert.equal(q('[data-swept-error]').hidden, true, x.code + ': ' + q('[data-swept-error]').textContent); }
      await set('standard', 'Lspec'); assert.ok(q('[data-vehicle-missing]').textContent.includes(t('swept.trailer.front').replace(' (m)', '').toLowerCase())); assert.equal(q('[data-swept-wait]').textContent, t('swept.wait.missing', { code: 'Lspec', list: t('swept.trailer.front').replace(' (m)', '').toLowerCase() }), 'which measure, not that a vehicle is to be chosen (P-2294)'); await set('trailer.front', '1'); assert.ok(q('[data-vehicle-added]') && f.state.answer && q('[data-swept-vehicle]').textContent.includes('Lspec')); assert.equal(D.require('data/design-vehicles').last().standard, 'Lspec');
    } finally { if (f) f.node.remove(); if (was === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, was); }
    return 'ok';
  });

  test('swept path: the area can be saved only when the measures are enough to drive with, and the marks over the drawing lie under the fields (P-2356)', async (assert) => {
    await load(); const KEY = 'dataspatium.swept-vehicle'; const was = localStorage.getItem(KEY); localStorage.removeItem(KEY);
    const until = async (get, what) => { for (let i = 0; i < 400; i++) { const x = get(); if (x) return x; await new Promise((r) => setTimeout(r, 20)); } throw new Error('waited for ' + what); };
    let dialog = /** @type {any} */ (null); const pane = document.createElement('div'); pane.className = 'dm-model-pane'; const host = document.createElement('div'); host.className = 'dm-model-host'; pane.append(host);
    try {
      const saved = /** @type {any[]} */ ([]); const closed = D.require('ui/bearbeta/swept-path-form').open({ way: [[0, 0, 0], [40, 0, 0]], schema: 'IFC4X3_ADD2', save: async (x) => { saved.push(x); return ''; } });
      const form = await until(() => document.querySelector('dialog[open] [data-swept-form]'), 'the dialog'); dialog = form.closest('dialog'); const save = dialog.querySelector('[data-swept-save]'); const set = (key, value) => { const el = form.querySelector(`[data-swept-field="${key}"]`); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
      set('base', ''); await until(() => save.hasAttribute('disabled') && form.querySelector('[data-swept-wait]'), 'the button waiting'); set('standard', 'Lbn'); await until(() => !save.hasAttribute('disabled') && form.querySelector('[data-swept-size]'), 'the button'); set('base', ''); await until(() => save.hasAttribute('disabled'), 'that it waits again');
      set('standard', 'Lbn'); await until(() => !save.hasAttribute('disabled') && form.querySelector('[data-swept-size]'), 'the area again'); save.querySelector('button').click(); assert.equal(await closed, true); assert.equal(saved.length, 1);
      document.body.append(pane); assert.equal(getComputedStyle(host).isolation, 'isolate');
    } finally { pane.remove(); if (dialog && dialog.open) dialog.close(); if (was === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, was); }
    return 'ok';
  }, 30000);

  test('swept path: the ground is driven on and stands in nobody\'s way, while a tree does, though both are IfcGeographicElement (P-2540)', async (assert) => {
    const { swept } = await load(); const clearance = D.require('analysis/line-clearance'); const G = (n) => '2sWePtGrOuNdTrEe' + String(n).padStart(6, '0');
    const shape = (at, pts, faces) => [`#${at + 3}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${at + 4}));`, `#${at + 4}=IFCSHAPEREPRESENTATION(#12,'Body','Tessellation',(#${at + 5}));`, `#${at + 5}=IFCTRIANGULATEDFACESET(#${at + 6},$,.F.,(${faces.map((f) => `(${f.map((i) => i + 1).join(',')})`).join(',')}),$);`, `#${at + 6}=IFCCARTESIANPOINTLIST3D((${pts.map((p) => `(${p.map((v) => v.toFixed(3)).join(',')})`).join(',')}));`];
    // Ground that rises a metre across the way, and a trunk in the middle of it.
    const land = shape(900, [[0, -10, 10], [40, -10, 10], [40, 10, 13], [0, 10, 13]], [[0, 1, 2], [0, 2, 3]]); const trunk = box(0, 20, 20.4, -0.2, 0.2, 10, 18); const corners = Array.from({ length: 8 }, (_x, i) => Array.from(trunk.pos.slice(i * 3, i * 3 + 3))); const tris = Array.from({ length: trunk.ix.length / 3 }, (_x, i) => Array.from(trunk.ix.slice(i * 3, i * 3 + 3)));
    const more = [`#900=IFCGEOGRAPHICELEMENT('${G(1)}',$,'Mark',$,$,$,#903,$,.TERRAIN.);`, ...land, `#920=IFCGEOGRAPHICELEMENT('${G(2)}',$,'Lind',$,'VEGETATION',$,#923,$,.USERDEFINED.);`, ...shape(920, corners, tris)];
    const bytes = new TextEncoder().encode(D.require('tests/fixtures/road-fixture').text(1).replace('\nENDSEC;\nEND-ISO', '\n' + more.join('\n') + '\nENDSEC;\nEND-ISO'));
    const names = { 900: 'Mark', 920: 'Lind' }; const rowsOf = async (ids) => ids.map((id) => ({ id, typ: 'IfcGeographicElement', namn: names[id] || 'Vägens mark' }));
    const raw = await D.ensure(['draw'], () => D.require('engines/ifc')); const seen = (await raw.bodies(bytes, ['IFCGEOGRAPHICELEMENT'])).map((b) => Number(b.id)); raw.release(); assert.ok(seen.includes(900) && seen.includes(920), 'both have a body: ' + seen);
    const items = await clearance.standing(bytes, ['IfcGeographicElement', 'IfcSite', 'IfcAlignment'], rowsOf); assert.deepEqual(items.map((x) => [Number(x.id), x.namn]), [[920, 'Lind']]);
    const way = [[2, 0, 11.4], [38, 0, 11.4]]; const area = [[[2, -1.5], [38, -1.5], [38, 1.5], [2, 1.5], [2, -1.5]]];
    assert.deepEqual(await swept.hitsOf(items, area, way, { low: 0.05, high: 4 }), [920]); assert.deepEqual(await clearance.standing(bytes, ['IfcSite'], rowsOf), []);
    return 'ok';
  }, 60000);

  test('swept path: the tool\'s dialog asks for the measures, draws the path, names what is in the way and saves the area as a clearance (P-1961)', async (assert) => {
    await load(); await D.ensure(['bearbeta', 'ai-tools', 'draw']); const { t } = D.require('ui/i18n'); const KEY = 'dataspatium.swept-vehicle'; const was = localStorage.getItem(KEY); localStorage.removeItem(KEY);
    const w = D.require('ai/write-tools'); const cs = w.create('swept-path'); const form = D.require('ui/bearbeta/swept-path-form'); const tools = D.require('ui/bearbeta/model-tools'); const opened = form.open; let given = /** @type {any} */ (null);
    const view = { rayIfc: (x, y) => ({ origin: [x, y, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, typeOf: () => '', select() {}, setSketch() {}, setTool() {} };
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 2 }], types: () => [], ops: () => cs.ops, schema: () => 'IFC4X3_ADD2', add: (name, args) => w.call(cs, name, args), standing: async () => [Object.assign({ typ: 'IfcColumn', namn: 'Stolpen' }, box(7, 20, 20.3, 1, 1.3, 2, 5))] });
    document.body.appendChild(bar.el); let f = /** @type {any} */ (null);
    try {
      form.open = async (o) => { given = o; return false; };
      bar.use('swept'); for (const [x, y] of [[0, 0], [40, 0], [40, 30], [40, 30]]) bar.tool.click(x, y, {});
      const until = async (get, what) => { for (let i = 0; i < 400; i++) { const x = get(); if (x) return x; await new Promise((r) => setTimeout(r, 20)); } throw new Error('waited for ' + what); };
      await until(() => given, 'the way'); assert.ok(near(given.way[0][2], 2) && near(given.way[given.way.length - 1][1], 30, 1e-6), 'on the storey'); assert.deepEqual([given.heights.lines, given.heights.ground, given.heights.level], [[], false, true]);
      f = form.create(given); document.body.appendChild(f.node); await f.first; const q = (sel) => f.node.querySelector(sel); const set = (key, value) => { const el = q(`[data-swept-field="${key}"]`); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
      assert.ok(q('[data-swept-wait]') && q('[data-swept-error]').hidden, 'it waits for the measures and scolds nobody'); await assert.throws(() => f.result());
      for (const [k, v] of Object.entries({ base: '5', front: '1', rear: '2', width: '2,5' })) set(k, v);
      await until(() => q('[data-swept-area]') && f.state.answer, 'the path'); assert.ok(q('[data-swept-height]').textContent.includes(t('swept.on.level'))); assert.ok(Number(q('[data-swept-steer]').getAttribute('data-swept-steer')) > 10); await assert.throws(() => f.result());
      set('most', '5'); set('height', '3,5'); await until(() => q('[data-swept-over]'), 'that the wheels cannot turn so far'); await until(() => f.state.answer, 'the path again');
      await f.tried(); assert.equal(q('[data-swept-hits]').getAttribute('data-swept-hits'), '1', q('[data-swept-met]').textContent); assert.ok(q('[data-swept-hit="7"]').textContent.includes('Stolpen'));
      assert.ok(!/swept\.|\{\w+\}/.test(f.node.textContent), f.node.textContent); for (const el of f.node.querySelectorAll('[data-swept-field]')) assert.ok(el.getAttribute('title') || el.querySelector('[data-tip]') || el.getAttribute('data-tip'), el.getAttribute('data-swept-field') + ' has a tip');
      assert.equal(await given.save(f.result()), ''); const op = cs.ops[cs.ops.length - 1]; assert.deepEqual([cs.ops.length, op.tool, op.ifc_class, op.predefined_type, op.z, op.shape.depth], [1, 'create_element', 'IfcVirtualElement', 'CLEARANCE', 0, 3.5]);
      assert.ok(op.shape.outline.length > 8 && op.shape.outline.length <= 500 && op.shape.outline.some((p) => p[0] > 40), 'in the storey\'s plane'); assert.ok(op.name.includes(t('swept.form.rigid')), op.name);
      set('form', 'semi'); await until(() => q('[data-swept-group="trailer"]') && !q('[data-swept-error]').hidden, 'what the trailer lacks'); assert.ok(q('[data-swept-error]').textContent.includes(t('swept.pin')));
    } finally { form.open = opened; if (f) f.node.remove(); bar.destroy(); bar.el.remove(); if (was === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, was); }
    return 'ok';
  }, 60000);
})();
