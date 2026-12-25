// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Vattnets väg (Väg 28; analysis/runoff-core, runoff, ui/analysis/runoff-panel) on made-up surfaces with a known answer: a
 * plane, a funnel, a ridge and a valley; hollows that are filled or not; level ground told of instead of guessed; areas that add up to
 * the whole surface; 200 000 triangles while the page goes on; the ground of an IfcSite, also as faces in IFC2X3; and the tool itself.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, d = 1e-6) => Math.abs(a - b) <= d;
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 40)); } };
  const E = 674000; const N = 6580000;
  /** A surface of n × n squares of `step` metres, two triangles in each. */
  function surface(n, step, z, at = [E, N]) {
    const points = []; const triangles = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) points.push(at[0] + i * step, at[1] + j * step, z(i * step, j * step));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; triangles.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1); }
    return { points, triangles };
  }
  const load = () => D.ensure(['draw', 'analysera'], () => ({ core: D.require('analysis/runoff-core'), runoff: D.require('analysis/runoff') }));
  const adds = (b) => near(b.sums.low + b.sums.edge + b.sums.flat + b.sums.lost, b.total, 1e-6 * b.total);

  test('runoff: a place at a hair below nought is written 0, not −0 (P-2609)', async (assert) => {
    await load(); const { n } = D.require('ui/analysis/flow-parts');
    assert.deepEqual([n(-0.004, 1), n(-0, 0), n(-0.26, 1) === n(-0.3, 1), n(null)], [n(0, 1), n(0), true, '–']); assert.ok(n(-0.3, 1) !== n(0.3, 1));
  });

  test('runoff: a plane, a funnel, a ridge and a valley give the ways and areas known (Väg 28)', async (assert) => {
    const { core } = await load(); const of = (z, o = {}) => core.create(Object.assign({ width: 100 }, surface(10, 5, z), o)); const at = (w, x, y) => w.at(E + x, N + y);
    const plane = of((_x, y) => 0.1 * y); const south = at(plane, 23, 31);
    assert.ok(south.ends === 'edge' && near(south.end[0], E + 23) && near(south.end[1], N) && near(south.length, 31) && near(south.drop, 3.1), JSON.stringify(south.end)); assert.ok(adds(plane.build) && near(plane.build.total, 2500) && near(plane.build.sums.edge, 2500));
    const slant = at(of((x, y) => 0.1 * y + 0.03 * x), 23, 31); assert.ok(near(slant.end[0] - E, 23 - 31 * 0.3) && near(slant.length, 31 * Math.hypot(1, 0.3)), 'straight down the slope');
    const funnel = of((x, y) => Math.hypot(x - 25, y - 25) * 0.2); assert.deepEqual([funnel.build.basins.length, funnel.build.sums.low], [1, 2500]);
    for (const [x, y] of [[3, 4], [41, 30], [25, 49]]) { const w = at(funnel, x, y); assert.ok(w.ends === 'low' && near(w.end[0], E + 25) && near(w.end[1], N + 25) && near(w.basin.area, 2500), `from ${x}, ${y}`); assert.ok(w.path.every((p, i) => !i || p[2] <= w.path[i - 1][2] + 1e-9), 'never upwards'); }
    const ridge = of((x) => 10 - Math.abs(x - 25) * 0.2); assert.ok(near(at(ridge, 23, 31).end[0], E) && near(at(ridge, 27, 31).end[0], E + 50) && adds(ridge.build), 'each side its own way');
    const valley = of((x, y) => Math.abs(x - 25) * 0.2 + y * 0.02); for (const x of [3, 47]) { const w = at(valley, x, 31); assert.ok(near(w.end[0], E + 25) && near(w.end[1], N) && w.basin.area > 2400, 'down to the bottom and along it'); }
    assert.equal(at(plane, -1, 5), null, 'outside the ground');
    return 'ok';
  });

  test('runoff: hollows are filled up to the limit, and level ground is told of instead of guessed (Väg 28)', async (assert) => {
    const { core } = await load(); const of = (z, fill) => core.create(Object.assign({ width: 100, fill }, surface(10, 5, z))); const at = (w, x, y) => w.at(E + x, N + y);
    const two = (x, y) => Math.min(Math.hypot(x - 15, y - 25) * 0.2, Math.hypot(x - 35, y - 25) * 0.2 + 0.5);
    const open = of(two, 0); assert.deepEqual([open.build.basins.length, at(open, 36, 30).end[0] - E, open.build.basins.map((b) => Math.round(b.deep * 10) / 10)], [2, 35, [2, 1.5]]); assert.ok(adds(open.build));
    const some = of(two, 1.7); const over = at(some, 36, 30); assert.deepEqual([some.build.basins.length, over.end[0] - E, over.basin.area, over.path.filter((p) => p[3]).length], [1, 15, 2500, 1], 'the shallower one runs over into the other');
    assert.equal(at(of(two, 50), 16, 30).ends, 'edge', 'both filled: over the edge');
    for (const fill of [0, 5]) { const flat = of(() => 5, fill); const w = at(flat, 23, 31); assert.deepEqual([w.ends, w.length, flat.build.sums.flat], ['flat', 0, 2500], 'level ground'); }
    const shelf = at(of((x) => (x < 20 ? 2 + (20 - x) * 0.1 : x > 30 ? 2 - (x - 30) * 0.1 : 2), 1), 3, 31); assert.ok(shelf.ends === 'flat' && near(shelf.end[0], E + 20), 'a shelf with many ways off it');
    const step = (x, y) => (x >= 30 && x <= 40 && y >= 20 && y <= 30 ? 3 : Math.abs(y - 25) * 0.3 + x * 0.1); const crossed = at(of(step, 0.1), 48, 31); assert.ok(crossed.ends === 'edge' && near(crossed.end[1], N + 25) && crossed.basin.crossed === 1, 'a level piece with one place to go is crossed');
    assert.equal(at(of((x, y) => Math.max(0, Math.hypot(x - 25, y - 25) - 12) * 0.2, 0.1), 3, 31).ends, 'low', 'a level bottom with higher ground round it is a low point');
    return 'ok';
  });

  test('runoff: 200 000 triangles are worked out in the worker while the page goes on (Väg 28)', async (assert) => {
    const { runoff } = await load(); const s = surface(316, 2, (x, y) => 20 * Math.sin(x / 80) * Math.cos(y / 70) + y * 0.01 + Math.sin(x * 3.1 + y * 1.7) * 0.05);
    let ticks = 0; const beat = setInterval(() => { ticks++; }, 10); const t0 = performance.now();
    try { const w = await runoff.open(s, { fill: 0.2 }); const ms = Math.round(performance.now() - t0); assert.ok(adds(w.build) && w.build.triangles === 199712 && ticks >= 3, `${ticks} ticks in ${ms} ms`); const way = await w.at(E + 300, N + 300); assert.ok(way.ends === 'low' && way.basin.area > 100000); w.close(); return `${ms} ms`; } finally { clearInterval(beat); runoff.stop(); }
  }, 60000);

  const real = (v) => (Number.isInteger(v) ? v + '.' : String(Math.round(v * 1e6) / 1e6)); const triples = (flat, each) => Array.from({ length: flat.length / 3 }, (_x, k) => '(' + flat.slice(k * 3, k * 3 + 3).map(each).join(',') + ')');
  /** A file whose ground is the shape of its IfcSite: a face set in IFC4, faces in IFC2X3. */
  function siteFile(s, old) {
    const G = (n) => '0xScRe4drECQ4DMSqUj' + String(n).padStart(3, '0'); const lines = ["#1=IFCPROJECT('" + G(1) + "',#90,'Mark',$,$,$,$,(#5),#3);", '#2=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#3=IFCUNITASSIGNMENT((#2));', '#4=IFCCARTESIANPOINT((0.,0.,0.));', "#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#6,$);", '#6=IFCAXIS2PLACEMENT3D(#4,$,$);', '#8=IFCLOCALPLACEMENT($,#6);',
      '#90=IFCOWNERHISTORY(#91,#95,$,.ADDED.,$,$,$,0);', '#91=IFCPERSONANDORGANIZATION(#92,#93,$);', "#92=IFCPERSON($,'-',$,$,$,$,$,$);", "#93=IFCORGANIZATION($,'-',$,$,$);", "#95=IFCAPPLICATION(#93,'1','Test','Test');",
      "#9=IFCSITE('" + G(9) + "',#90,'Tomten',$,$,#8,#11,$,.ELEMENT.,$,$,$,$,$);", "#10=IFCRELAGGREGATES('" + G(10) + "',#90,$,$,#1,(#9));", '#11=IFCPRODUCTDEFINITIONSHAPE($,$,(#12));', "#12=IFCSHAPEREPRESENTATION(#5,'Body','" + (old ? 'SurfaceModel' : 'Tessellation') + "',(#13));"];
    if (old) { let at = 1000; const corner = triples(s.points, real).map((p) => { lines.push(`#${++at}=IFCCARTESIANPOINT(${p});`); return at; }); const faces = triples(s.triangles, (v) => '#' + corner[v]).map((p) => { lines.push(`#${++at}=IFCPOLYLOOP(${p});`, `#${at + 1}=IFCFACEOUTERBOUND(#${at},.T.);`, `#${at + 2}=IFCFACE((#${at + 1}));`); at += 2; return '#' + at; }); lines.push('#13=IFCSHELLBASEDSURFACEMODEL((#14));', `#14=IFCOPENSHELL((${faces.join(',')}));`); }
    else lines.push(`#13=IFCTRIANGULATEDFACESET(#14,$,.F.,(${triples(s.triangles, (v) => String(v + 1)).join(',')}),$);`, `#14=IFCCARTESIANPOINTLIST3D((${triples(s.points, real).join(',')}));`);
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('mark.ifc','2026-01-01T00:00:00',(''),(''),'','','');", `FILE_SCHEMA(('${old ? 'IFC2X3' : 'IFC4'}'));`, 'ENDSEC;', 'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
  }

  test('runoff: the ground an IfcSite holds itself is read, apart from the terrains that can be formed (Väg 28)', async (assert) => {
    const step = D.require('data/ifc-step'); const s = surface(3, 5, (x, y) => 0.1 * y + 0.02 * x, [0, 0]);
    for (const old of [false, true]) {
      const bytes = new TextEncoder().encode(siteFile(s, old)); const apart = /** @type {any} */ (await step.terrains(bytes)); assert.deepEqual([apart.terrains.length, apart.unread, apart.sites.length], [0, 0, 1], 'no element that a tool could form');
      const [g] = (await step.grounds(bytes)).terrains; assert.deepEqual([g.id, g.name, g.triangles.length], [9, 'Tomten', 54]); assert.ok(near(Math.max(...g.points), 15) && g.poly === undefined, old ? 'faces' : 'a face set');
    }
    const odd = await step.grounds(new TextEncoder().encode(siteFile(s, true).replace('IFCSHELLBASEDSURFACEMODEL((#14))', 'IFCFACETEDBREP(#14)'))); assert.deepEqual([odd.terrains.length, odd.unread], [0, 1], 'another kind of shape is counted, never guessed');
    return 'ok';
  });

  test('runoff: the way and its ground become a line and a zone that the change set takes (P-1962)', async (assert) => {
    const { runoff } = await load(); await D.ensure(['draw']); const steps = D.require('analysis/runoff-steps'); const writeTools = D.require('ai/write-tools'); const names = { way: 'Vägen', zone: 'Zonen', wayKind: 'Vattnets väg', zoneKind: 'Avrinningsområde', schema: 'IFC4X3' };
    const pic = (/** @type {number} */ w, /** @type {number} */ v, /** @type {(c: number, r: number) => boolean} */ f) => ({ width: w, height: v, step: 0.5, x0: 100, y1: 200, whose: Int32Array.from({ length: w * v }, (_x, k) => (f(k % w, Math.floor(k / w)) ? 0 : 1)) });
    const box = steps.outlineOf(pic(100, 60, (c, k) => c >= 10 && c < 50 && k >= 20 && k < 40), 0); assert.deepEqual([box.area, box.outline.map(String).sort()], [200, ['105,180', '105,190', '125,180', '125,190']]);
    const disc = steps.outlineOf(pic(400, 400, (c, k) => Math.hypot(c - 200, k - 200) < 180), 0); assert.ok(disc.outline.length <= steps.MOST && near(disc.area, Math.PI * 90 * 90, 60) && !steps.crosses(disc.outline), String(disc.area));
    const touch = steps.outlineOf(pic(30, 30, (c, k) => (c < 10 && k < 10) || (c >= 10 && c < 20 && k >= 10 && k < 20) || (c >= 20 && k < 15) || (c >= 10 && k >= 14 && k < 16)), 0); assert.ok(touch && !steps.crosses(touch.outline), 'what touches itself at a corner'); assert.equal(steps.outlineOf(pic(5, 5, () => false), 0), null);
    assert.ok(steps.crosses([[0, 0], [2, 2], [2, 0], [0, 2]]) && !steps.crosses([[0, 0], [2, 0], [2, 2], [0, 2]]));
    // The funnel: all of it leads to its tip.
    const s = surface(10, 5, (x, y) => Math.hypot(x - 25, y - 25) * 0.2); const w = await runoff.open(s, { fill: 0.1 });
    try {
      const way = await w.at(E + 5, N + 40); const out = steps.stepsOf(way, w.build, s, names); const [line, zone] = out.steps; assert.deepEqual([out.steps.map((x) => x.tool), out.why], [['create_line', 'create_spatial'], '']);
      assert.ok(near(out.area, 2500, 15) && near(zone.args.elevation, way.end[2], 1e-3) && near(zone.args.height, Math.hypot(25, 25) * 0.2, 0.05) && line.args.points.length > 1, JSON.stringify(zone.args));
      const cs = writeTools.create('m'); for (const x of out.steps) assert.ok(!writeTools.call(cs, x.tool, x.args).error, x.tool); assert.deepEqual(cs.ops.map((x) => [x.tool, x.object_type]), [['create_line', 'Vattnets väg'], ['create_spatial', 'Avrinningsområde']]);
      assert.deepEqual([steps.stepsOf(way, w.build, s, Object.assign({}, names, { schema: 'IFC2X3' }))].map((x) => [x.steps.length, x.why, x.area]), [[1, 'schema', null]]);
      const long = Object.assign({}, way, { path: Array.from({ length: 3000 }, (_x, i) => [E + i * 0.01, N + Math.sin(i / 50), 5 - i * 0.001, 0]) }); const cut = steps.stepsOf(long, w.build, s, names).steps[0].args.points; assert.ok(cut.length <= steps.MOST && near(cut[cut.length - 1][0], E + 29.99, 1e-3), 'a long way with fewer points, to its end');
    } finally { w.close(); }
    return 'ok';
  }, 30000);

  test('runoff: the tool shows the way from a press and from figures, lists the places and saves them (Väg 28)', async (assert) => {
    const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets'); await load(); const tool = D.require('ui/analysis/runoff-panel'); const made = []; const saved = /** @type {any[]} */ ([]);
    const host = document.createElement('div'); host.style.cssText = 'position:fixed; left:0; top:0; width:900px; height:900px; overflow:auto; z-index:9000; background:white;'; document.body.append(host);
    const q = (x) => /** @type {any} */ (host.querySelector(x)); const press = (x) => { const b = q(x); (b.querySelector('button') || b).click(); }; const change = (x, v) => { const el = q(x); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    try {
      const ds = await D.require('io/import').run(new File([siteFile(surface(10, 5, (x, y) => Math.hypot(x - 25, y - 25) * 0.2, [0, 0]), false)], 'mark.ifc'), { format: 'model' }, null, 'Tratten'); made.push(ds.id);
      const facts = await datasets.get(ds.id); assert.ok(facts.model.siteShape, 'the model says that its site has a shape'); assert.ok(D.require('analysis/tin-checks').offered(facts), 'so its ground can be checked too');
      // The funnel's tip lies 1.05 m under the plane of the corners round it, so the check of spikes finds it at its limit of 1 m, and nothing at 1.5 m.
      const failed = (r) => r.checks.filter((c) => c.status === 'fail').map((c) => c.id); const tin = D.require('analysis/tin-checks'); const checked = await tin.run(ds.id); assert.deepEqual([checked.terrains.length, checked.terrains[0].namn, failed(checked)], [1, 'Tomten', ['T01']]);
      const [tip] = checked.found.T01; assert.ok(near(tip.at[0], 25) && near(tip.at[1], 25) && near(tip.off, -1.046, 1e-3), JSON.stringify(tip)); assert.deepEqual(failed(await tin.run(ds.id, { spike: 1.5 })), []);
      const ctx = { ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast } }; const show = (id) => tool.show(ctx, id, host, { isCurrent: () => true, save: (x) => saved.push(x) });
      await show(facts); assert.ok(q('[data-runoff-method]') && q('[data-runoff-sums]').getAttribute('data-runoff-sums') === '2500,0,0,2500', host.textContent || '');
      const map = q('[data-runoff-map]'); const r = map.getBoundingClientRect(); map.dispatchEvent(new MouseEvent('click', { clientX: r.left + r.width * 0.1, clientY: r.top + r.height * 0.2, bubbles: true }));
      await waitFor(() => q('[data-runoff-ends="low"]'), 8000, 'the way'); assert.equal(q('[data-runoff-ends]').getAttribute('data-runoff-area'), '2500'); assert.ok(near(Number(q('[data-runoff-x]').value), 5, 1) && near(Number(q('[data-runoff-y]').value), 40, 1), 'the place pressed');
      press('[data-runoff-save-way]'); const rows = saved[0].rows; assert.ok(rows.length > 2 && near(rows[rows.length - 1][1], 25, 1e-3) && rows[rows.length - 1][0] > 20, 'the way as a table');
      const openIn = D.require('data/open-in'); const opened = openIn.open; let handed = /** @type {any} */ (null); openIn.open = (/** @type {any} */ _c, /** @type {string} */ id, /** @type {any} */ o) => { handed = { id, o: o.openModelAi }; };
      try { press('[data-runoff-write]'); } finally { openIn.open = opened; } assert.deepEqual([handed.id, handed.o.mode, handed.o.steps.map((/** @type {any} */ x) => x.tool)], [ds.id, 'change', ['create_line', 'create_spatial']], 'to Ändringar'); assert.ok(handed.o.steps[1].args.name.includes(t('runoff.write.zone.kind')) && !/runoff\.|undefined|NaN/.test(JSON.stringify(handed)), JSON.stringify(handed).slice(0, 400));
      change('[data-runoff-x]', '49'); q('[data-runoff-y]').value = '99'; press('[data-runoff-show]'); await waitFor(() => q('[data-runoff-outside]'), 5000, 'outside');
      press('[data-runoff-place="0"]'); await waitFor(() => q('[data-runoff-ends="low"]'), 5000, 'the place itself'); press('[data-runoff-save]'); assert.deepEqual([saved[1].rows.length, saved[1].rows[0][0]], [1, t('runoff.kind.low')]); assert.ok(saved.every((x) => x.columns.every((c, i) => c.type === (x.rows.every((r) => r[i] === null || typeof r[i] === 'number') ? 'number' : 'text'))), 'the columns keep the types of their values');
      change('[data-runoff-fill]', '50'); await waitFor(() => q('[data-runoff-sums="0,2500,0,2500"]'), 10000, 'filled to the brim'); assert.ok(!/runoff\.|undefined|NaN/.test(host.textContent || ''), host.textContent || '');
      const bare = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Utan mark'); made.push(bare.id); await show(await datasets.get(bare.id)); assert.ok(q('[data-runoff-none]'), 'a model without ground says so');
      return 'ok';
    } finally { host.remove(); D.require('analysis/runoff').stop(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);
})();
