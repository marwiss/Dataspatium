// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the sight along a road (P-1945; analysis/sight-core, line-sight, ui/kinds/sight-card, viz/line-strip): over a crest and past a
 * wall in a curve the sight is what the formula gives, both ways; the need follows VGU's figures by speed and gradient; at a crossing a
 * building hides the traffic; what cannot be told is not passed; and the card finds a file's wall, draws it and colours the road in 3D.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, d = 0.1) => Math.abs(a - b) <= d;
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 40)); } };
  const load = () => D.ensure(['kontrollera', 'road', 'draw', 'lines'], () => ({ core: D.require('analysis/sight-core'), sight: D.require('analysis/line-sight'), alignment: D.require('data/alignment'), strip: D.require('viz/line-strip') }));
  const line = (n, of) => { const a = { x: [], y: [], z: [], d: [] }; for (let i = 0; i <= n; i++) { const p = of(i); a.x.push(p[0]); a.y.push(p[1]); a.z.push(p[2]); a.d.push(i); } return a; };
  const base = { left: 3.5, right: 3.5, eye: 1.1, object: 0.35 };
  function box(x0, x1, y0, y1, z0, z1) {
    const pos = []; for (const z of [z0, z1]) for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) pos.push(x, y, z);
    return { pos, ix: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] };
  }

  test('sight: over a crest and past a wall in a curve it is what the formula gives, both ways (P-1945)', async (assert) => {
    const { core } = await load(); const R = 3000; const crest = line(1000, (d) => [d, 0, -((d - 500) ** 2) / (2 * R)]);
    for (const [eye, object] of [[1.1, 0.35], [2.05, 0.2]]) {
      const got = core.compute({ ...base, items: [], line: crest, eye, object, looks: [{ d: 400, dir: 1, most: 400 }, { d: 600, dir: -1, most: 400 }] }); const said = Math.sqrt(2 * R) * (Math.sqrt(eye) + Math.sqrt(object));
      for (const x of got) assert.ok(x.by === -1 && near(x.sight, said, 0.2), `${x.sight} ${said}`);
    }
    // A curve to the left with the radius 200 m and a wall 5 m inside the line: the chord that touches the wall.
    const r = 200; const curve = line(600, (d) => [r * Math.sin(d / r), r - r * Math.cos(d / r), 0]); const wall = { id: 7, pos: /** @type {number[]} */ ([]), ix: /** @type {number[]} */ ([]) };
    for (let i = 0; i <= 600; i++) { const p = [(r - 5) * Math.sin(i / r), r - (r - 5) * Math.cos(i / r)]; wall.pos.push(...p, 0, ...p, 3); if (i) { const k = 2 * i; wall.ix.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
    const got = core.compute({ ...base, items: [wall], line: curve, looks: [{ d: 100, dir: 1, most: 300 }, { d: 400, dir: -1, most: 300 }, { d: 100, dir: 1, off: -1.75, most: 300 }, { d: 590, dir: 1, most: 300 }] });
    const chord = (/** @type {number} */ at) => 2 * r * Math.acos((r - 5) / at); assert.deepEqual(got.map((x) => x.by), [7, 7, 7, -2]); assert.ok(near(got[0].sight, chord(r), 0.2) && near(got[1].sight, chord(r), 0.2) && near(got[2].sight, chord(r + 1.75), 0.3), JSON.stringify(got)); assert.ok(near(got[3].sight, 10), 'to the end of the line');
    assert.equal(core.compute({ ...base, items: [Object.assign({}, wall, { pos: wall.pos.map((v, i) => (i % 3 === 2 ? Math.min(v, 0.3) : v)) })], line: curve, looks: [{ d: 100, dir: 1, most: 200 }] })[0].by, 0, 'a kerb hides nothing');
    return 'ok';
  });

  test('sight: the need follows the speed, the gradient and what is seen, and where VGU has no figure there is none (P-1945)', async (assert) => {
    const { sight } = await load(); const of = (kind, speed, slope = 0, more = {}) => sight.needOf(Object.assign({ kind, speed, back: 5 }, more), slope);
    assert.deepEqual([of('car', 80), of('car', 80, -8), of('car', 80, -5), of('car', 80, 12), of('car', 30)], [107, 123, 116, 97, null]); assert.deepEqual([of('rebuilt', 80), of('rebuilt', 110), of('target', 80), of('target', 120)], [93, 194, 132, 274]);
    assert.deepEqual([of('bus', 70, -6), of('overtake', 100), of('overtake', 90), of('crossing', 70), of('crossing', 70, 0, { back: 12 }), of('own', 50, 0, { need: 33 })], [155, 900, null, 167, 193, 33]);
    assert.deepEqual([sight.acceptedOf({ kind: 'crossing', speed: 70, back: 5 }), sight.acceptedOf({ kind: 'crossing', speed: 70, back: 12 }), sight.acceptedOf({ kind: 'car', speed: 70 })], [127, null, null]);
    assert.deepEqual([sight.heightsOf('car'), sight.heightsOf('bus'), sight.heightsOf('overtake'), sight.heightsOf('own')], [{ eye: 1.1, object: 0.2 }, { eye: 2.05, object: 0.2 }, { eye: 1.1, object: 0.6 }, null]); assert.ok(sight.sourceOf('overtake').includes('TRV 2024:148 2.0') && !sight.sourceOf('car').includes('2024:148'));
    const s = { d: [0, 100, 200], z: [0, 4, 0], x: [], y: [] }; assert.deepEqual([sight.slopeAt(s, 0, 1, 100), sight.slopeAt(s, 100, 1, 50), sight.slopeAt(s, 200, -1, 100)].map((v) => Math.round(v * 100) / 100), [4, -4, 4], 'the way that is driven');
    // Nothing told is not passed: the line ends before the need, or there is no figure.
    const info = { choices: { kind: 'car', speed: 80, back: 5 }, line: { id: 1, guid: 'g', name: 'L' }, rows: new Map() }; const eye = (o) => Object.assign({ d: 0, station: 0, dir: 1, from: '', slope: 0, need: 107, sight: 50, by: -2 }, o);
    const r = sight.resultOf([eye({}), eye({ d: 10, dir: -1, sight: 200, by: 0 })], info); assert.deepEqual([Object.fromEntries(r.checks.map((c) => [c.id, c.status])), r.untold], [{ S01: 'unread', S02: 'pass' }, 1]); assert.ok(sight.resultOf([eye({ need: null })], info).none);
    return 'ok';
  });

  test('sight: the stopping sights follow from the base values: reaction, braking friction and the bus\'s braking (P-2045)', async (assert) => {
    const { sight } = await load();
    // TRV 2024:148 version 2.0: friction 0.55·e^(−0.0057·V), braked in steps of 1 km/h (3.1.4), and 2 s in the country (table 3.15).
    const stop = (v, slope) => { let s = v / 3.6 * 2; for (let x = v; x > 0; x--) s += ((x / 3.6) ** 2 - ((x - 1) / 3.6) ** 2) / (2 * 9.82 * (0.55 * Math.exp(-0.0057 * (x - 0.5)) + slope / 100)); return s; };
    for (let v = 40; v <= 120; v += 10) for (let slope = -8; slope <= 8; slope += 2) { const got = sight.needOf({ kind: 'car', speed: v }, slope); assert.ok(near(got, stop(v, slope), 1.3), `${v} km/h, ${slope} %: ${got} against ${stop(v, slope)}`); }
    // A bus with standing passengers: 1.5 s and 1.5 m/s² (tables 3.11 and 3.15); the requirement is rounded to 5 m.
    for (let v = 30; v <= 90; v += 10) { const got = sight.needOf({ kind: 'bus', speed: v }); const said = v / 3.6 * 1.5 + (v / 3.6) ** 2 / 3; assert.ok(near(got, said, 5), `${v} km/h: ${got} against ${said}`); }
    return 'ok';
  });

  test('sight: at a crossing a building hides those who come from one side (P-1945)', async (assert) => {
    const { core, sight, alignment } = await load(); const straight = (x, y, direction, length) => alignment.lineOf({ horizontal: [{ type: 'LINE', length, x, y, direction, k0: 0, k1: 0, centre: null }], vertical: [{ type: 'CONSTANTGRADIENT', from: 0, length, height: 0, g0: 0, g1: 0 }], cant: [], gauge: null, frame: null, referents: [] });
    const main = straight(0, 0, 0, 400); const side = straight(200, -100, Math.PI / 2, 200); const at = sight.meeting(main, side); assert.ok(near(at.d, 200) && near(at.side, 100), JSON.stringify(at));
    assert.ok(near(sight.meeting(main, straight(200, -100, Math.PI / 2, 95)).d, 200), 'a side road that ends at the edge'); assert.equal(sight.meeting(main, straight(200, -100, Math.PI / 2, 60)), null);
    const o = Object.assign({}, sight.DEFAULTS, { kind: 'crossing', speed: 70, eye: 1.1, object: 0.6 }); const looks = sight.looksAt(main, side, at, o, 190); assert.equal(looks.length, 4); assert.ok(near(Math.abs(looks[0].at[1]), 8.5, 0.26), '5 m outside the edge');
    const got = core.compute({ items: [Object.assign({ id: 5 }, box(150, 190, -20, -6, 0, 6))], line: sight.sampled(main), looks, left: 3.5, right: 3.5, eye: 1.1, object: 0.6 }).map((x, i) => [looks[i].from, looks[i].dir, x.by, Math.round(x.sight)]);
    const short = got.filter((x) => x[2] === 5); assert.equal(short.length, 1, JSON.stringify(got)); assert.deepEqual(short[0].slice(0, 2), ['right', -1]); assert.ok(near(short[0][3], 27, 1), 'past the corner of the building: ' + short[0][3]);
    // The lines saved in the model (P-2150): the driver from the right of the line, who looks along +y, has the building to his left.
    const raw = core.compute({ items: [Object.assign({ id: 5 }, box(150, 190, -20, -6, 0, 6))], line: sight.sampled(main), looks, left: 3.5, right: 3.5, eye: 1.1, object: 0.6 }); const seen = looks.map((w, i) => Object.assign({ from: w.from, dir: w.dir, eye: w.at, across: w.across }, raw[i]));
    const views = sight.viewsOf({ seen, choices: o, line: { id: 77 } }); assert.deepEqual(views.map((v) => [v.from, v.line.points.length, v.line.element, v.line.object_type]), [['left', 3, 77, 'LineOfSight'], ['right', 3, 77, 'LineOfSight']]);
    const right = views[1]; const p = right.properties; assert.ok(right.line.points[0][0] < 200 && right.line.points[2][0] > 380 && right.line.points[1][1] < 0, JSON.stringify(right.line.points)); assert.ok(near(p.RoadVisibleDistanceLeft, 27, 1) && near(p.RoadVisibleDistanceRight, 190, 0.1) && p.SetbackDistance === o.back, JSON.stringify(p));
    const said = (q) => Math.atan2(Math.abs(q[0] - 200), q[1] - right.line.points[1][1]) * 180 / Math.PI; assert.ok(near(p.VisibleAngleLeft, said(right.line.points[0]), 0.1) && near(p.VisibleAngleRight, said(right.line.points[2]), 0.1), JSON.stringify(p));
    return 'ok';
  });

  test('sight: a long road keeps the distance chosen between the eyes, and what must be wider is told (P-2171)', async (assert) => {
    const { sight } = await load(); const cards = D.require('ui/kinds/sight-card'); assert.ok(cards);
    assert.deepEqual([sight.everyOf(30000, { every: 10 }), sight.everyOf(100000, { every: 10 }), sight.everyOf(30000, { every: 1 })], [10, 10, 3]);
    assert.equal(sight.looksAlong({ d: Float64Array.from([0, 30000]) }, Object.assign({}, sight.DEFAULTS), 300).length, 2 * 3001);
    const { masses } = await D.ensure(['road', 'bearbeta'], () => ({ masses: D.require('data/road-masses') })); const line = { length: 30000, at: (/** @type {number} */ d) => ({ x: d, y: 0, z: 10, heading: 0 }), station: (/** @type {number} */ d) => d };
    const got = await masses.massesOf(line, () => 11, { layers: [{ outline: [[2, -0.5], [-2, -0.5], [-2, 0], [2, 0]] }], side: 0 }); assert.deepEqual([got.sections.length, Math.round(got.cut)], [6001, 180000]); return 'ok';
  });

  /** The road of the fixture (from (-4, -4) along x) with a wall across it at x = 16. */
  function file() {
    const G = (n) => '1cLeArAnCeQ4DMSqUj' + String(n).padStart(4, '0');
    const wall = [`#900=IFCWALL('${G(900)}',$,'Mur',$,$,#901,#904,$,.SOLIDWALL.);`, '#901=IFCLOCALPLACEMENT($,#902);', '#902=IFCAXIS2PLACEMENT3D(#903,$,$);', '#903=IFCCARTESIANPOINT((16.,-4.,10.));', '#904=IFCPRODUCTDEFINITIONSHAPE($,$,(#905));', "#905=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(#906));", '#906=IFCEXTRUDEDAREASOLID(#907,$,#8,4.);', '#907=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,0.5,9.);', `#908=IFCRELCONTAINEDINSPATIALSTRUCTURE('${G(908)}',$,$,$,(#900),#18);`];
    return D.require('tests/fixtures/road-fixture').text(1).replace('\nENDSEC;\nEND-ISO', '\n' + wall.join('\n') + '\nENDSEC;\nEND-ISO');
  }

  test('sight: the card finds a file\'s wall both ways, draws the sight, makes the table and the issues, and colours the road in 3D (P-1945)', async (assert) => {
    const { sight, strip } = await load(); const datasets = D.require('data/datasets'); const made = [];
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    const sender = await D.ensure(['share'], () => D.require('ui/share/defect-send')); const sent = sender.open; let asked; let shell; let ds;
    try {
      ds = await D.require('io/import').run(new File([file()], 'vagen.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Väg'); made.push(ds.id); const before = (await datasets.get(ds.id)).updatedAt;
      const both = await sight.run(ds.id, { kind: 'own', need: 20, ground: true }); assert.deepEqual([both.looked, both.noground], [2, false], 'the ground and the wall');
      // Without a ground in the model the sight may be too long, which is said (G752).
      const bare = await D.require('io/import').run(new File([file().replace(/IFCGEOGRAPHICELEMENT\(([^;]*),\.TERRAIN\.\)/g, 'IFCBUILDINGELEMENTPROXY($1,.NOTDEFINED.)')], 'utan mark.ifc'), { format: 'model' }, null, 'Utan mark'); made.push(bare.id);
      assert.deepEqual([(await sight.run(bare.id, { kind: 'own', need: 20, ground: true })).noground, (await sight.run(bare.id, { kind: 'own', need: 20, ground: false })).noground], [true, false]);
      await assert.throws(() => sight.run(ds.id, { kind: 'crossing' }));
      history.replaceState(null, '', location.pathname + location.search);
      shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'sight'); const press = (q) => { const b = card.querySelector(q); (b.querySelector('button') || b).click(); }; const field = (q) => card.querySelector(`[data-sight-field="${q}"]`);
      const choose = async (q, value) => { const el = field(q); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
      await choose('speed', '30'); assert.ok(card.textContent.includes(D.t('sight.speed.none')), 'no figure for 30 km/h');
      await choose('kind', 'own'); await waitFor(() => field('need'), 3000, 'the own distance'); await choose('need', '20'); const ground = field('ground'); ground.checked = false; ground.dispatchEvent(new Event('change', { bubbles: true }));
      press('[data-sight-run]'); await waitFor(() => card.querySelector('[data-sight-counts], [data-sight-error]'), 30000, 'the result'); assert.ok(!card.querySelector('[data-sight-error]'), card.textContent);
      assert.deepEqual(Array.from(card.querySelectorAll('[data-sight-check]')).map((x) => [x.getAttribute('data-sight-check'), x.getAttribute('data-sight-count')]), [['S01', '1'], ['S02', '1']], card.textContent); assert.ok(card.querySelector('[data-sight-check="S01"] [data-sight-example="900"]'), 'the wall hides it');
      assert.equal(card.querySelectorAll('[data-sight-diagram]').length, 2); assert.ok(card.querySelector('[data-sight-diagram] .dm-sketch-short'), 'the short stretch is filled'); assert.ok(card.querySelector('[data-sight-untold]'), 'the ends of the line'); assert.ok(!/sight\.|undefined|NaN/.test(card.textContent), card.textContent);
      const dialog = shell.ctx.ui.dialog; asked = dialog.prompt; dialog.prompt = async () => 'Sikten'; press('[data-sight-table]'); const table = await waitFor(async () => (await datasets.list()).find((x) => x.name === 'Sikten'), 8000, 'the table'); made.push(table.id); assert.equal(table.rowCount, 18, 'every ten metres of 85, both ways');
      let got = /** @type {any} */ (null); sender.open = async (_ctx, _ds, o) => { got = o; }; press('[data-sight-send]'); await waitFor(() => got, 8000, 'the issues'); assert.deepEqual(got.defects.map((d) => [d.code, d.examples[0].id]).sort(), [['S01', 900], ['S02', 900]]);
      press('[data-sight-show="1"]'); await waitFor(() => root.querySelector('canvas[data-model-line-strip]'), 30000, 'the strip in 3D'); const legend = await waitFor(() => root.querySelector('[data-line-strip]'), 10000, 'what the colours mean'); assert.ok(!/sight\./.test(legend.textContent), legend.textContent);
      const part = /** @type {any} */ (legend.closest('[data-model-inspector-section="line-strip"]')); assert.ok(part && !part.hasAttribute('closed') && part.textContent.includes(D.t('sight.strip', { way: D.t('sight.way.ahead') })), 'the colours are explained in an open section of their own');
      const away = legend.querySelector('[data-line-strip-away]'); (away.querySelector('button') || away).click(); await waitFor(() => !root.querySelector('canvas[data-model-line-strip]') && !root.querySelector('[data-line-strip]'), 8000, 'the strip taken away');
      // The card made anew has what was chosen (G754), and over a model without a ground it warns (G752).
      const cards = D.require('ui/kinds/sight-card'); const again = cards.create(shell.ctx, await datasets.get(ds.id)); assert.deepEqual([again.choices.kind, Number(again.choices.need), again.choices.ground], ['own', 20, false]);
      const lone = cards.create(shell.ctx, await datasets.get(bare.id)); root.append(lone.el); Object.assign(lone.choices, { kind: 'own', need: 20 }); await lone.run(); const warned = await waitFor(() => lone.el.querySelector('[data-sight-noground]'), 30000, 'the warning'); assert.equal(warned.textContent, D.t('sight.noground')); assert.ok(warned.classList.contains('dm-warn'));
      assert.equal((await datasets.get(ds.id)).updatedAt, before, 'the model is as it was');
      return 'ok';
    } finally { sender.open = sent; if (asked) shell.ctx.ui.dialog.prompt = asked; if (ds) strip.keep(ds.id, null); root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 120000);

  test('sight: with Python the sight lines of a crossing are saved in the model as IfcAnnotation with IFC\'s own properties (P-2150)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { sight } = await load(); const datasets = D.require('data/datasets'); const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); let ds = /** @type {any} */ (null);
    try {
      ds = await D.require('io/import').run(new File([await D.require('tests/fixtures/junction-fixture').text(0)], 'korsning.ifc'), { format: 'model' }, null, 'Siktlinjer'); await D.require('data/python-bridge').bridge.start();
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      const card = D.require('ui/kinds/sight-card').create(shell.ctx, await datasets.get(ds.id)); root.append(card.el); Object.assign(card.choices, { kind: 'crossing', speed: 40, eye: 1.1, object: 0.6, ground: false, parts: false }); await card.run();
      const go = await waitFor(() => card.el.querySelector('[data-sight-save]'), 30000, 'the button: ' + card.el.textContent); (go.querySelector('button') || go).click();
      const said = await waitFor(() => card.el.querySelector('[data-sight-saved], [data-sight-saveerror]'), 300000, 'saved'); assert.ok(said.hasAttribute('data-sight-saved'), said.textContent); const n = Number(said.getAttribute('data-sight-saved')); assert.ok(n >= 1 && !/sight\.|\{/.test(said.textContent), said.textContent);
      const file = new TextDecoder().decode((await D.require('data/model').original(ds.id)).bytes); assert.equal((file.match(/=IFCANNOTATION\([^;]*'LineOfSight'[^;]*\);/g) || []).length, n); assert.equal((file.match(/=IFCPROPERTYSET\([^;]*'Pset_AnnotationLineOfSight'/g) || []).length, n);
      assert.ok(/=IFCPROPERTYSINGLEVALUE\('RoadVisibleDistance(Left|Right)',\$,IFCPOSITIVELENGTHMEASURE\(/.test(file)); assert.ok(/=IFCPROPERTYSINGLEVALUE\('VisibleAngle(Left|Right)',\$,IFCPOSITIVEPLANEANGLEMEASURE\(/.test(file)); assert.ok(/=IFCPROPERTYSINGLEVALUE\('SetbackDistance',\$,IFCPOSITIVELENGTHMEASURE\(5\.\)/.test(file));
      assert.ok(sight.offered(await datasets.get(ds.id))); return 'ok';
    } finally { root.remove(); if (ds) await datasets.remove(ds.id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 600000);
})();
