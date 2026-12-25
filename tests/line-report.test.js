// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The line report (data/line-report, P-1937): a gap of 5 mm and a break of 0.1 gon are found, a whole line of straights, arcs and
 * transition curves has no findings, steps and holes in profile and cant, the drawn curve against the elements, and the card with its
 * tables. Made-up lines only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = async () => D.ensure(['road'], () => ({ alignment: D.require('data/alignment'), report: D.require('data/line-report') }));
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ timeoutMs, /** @type {string} */ label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }
  const PARTS = [{ type: 'LINE', length: 100 }, { type: 'CLOTHOID', length: 60, k1: 1 / 300 }, { type: 'CIRCULARARC', length: 90, k0: 1 / 300, k1: 1 / 300 }, { type: 'BLOSSCURVE', length: 60, k0: 1 / 300, k1: 0 }, { type: 'LINE', length: 40 }];
  /** A line whose elements meet, written as a file has them: coordinates in tenths of a millimetre. @param {any} alignment @param {(plan: any[]) => void} [spoil] @param {any} [more] */
  function lineOf(alignment, spoil, more = {}) {
    let at = { x: 1000, y: 2000, heading: 0.3 }; const r = (/** @type {number} */ v) => Math.round(v * 1e4) / 1e4;
    const horizontal = PARTS.map((s) => { const g = Object.assign({ k0: 0, k1: 0, centre: null }, s, { x: r(at.x), y: r(at.y), direction: at.heading }); at = alignment.inPlan(g, g.length); return g; });
    if (spoil) spoil(horizontal);
    const a = Object.assign({ horizontal, vertical: [], cant: [], gauge: null, frame: null, referents: [{ at: 0, station: 1000, falling: false }], shared: null }, more); return { a, line: alignment.lineOf(a) };
  }

  test('line report: a gap of 5 mm and a break of 0.1 gon are found where they are, and a whole line has no findings (P-1937)', async (assert) => {
    const { alignment, report } = await load(); const limits = report.LIMITS; const of = (/** @type {any} */ x, drawn = null, l = limits) => report.reportOf(x.a, x.line, drawn, l); const said = (/** @type {any} */ r) => r.finds.map((/** @type {any} */ f) => [f.check, Math.round(f.distance), Math.round(f.station)]);
    const whole = of(lineOf(alignment)); assert.deepEqual(said(whole), []); assert.deepEqual([whole.elements.length, whole.joints.length], [5, 4]); assert.ok(whole.gap < 1e-3 && whole.turn < 1e-9, `${whole.gap} ${whole.turn}`);
    assert.deepEqual([Math.round(whole.elements[2].start), whole.elements[2].begins, whole.elements[2].ends, whole.elements[0].start], [300, 1160, 1250, null]);
    const apart = of(lineOf(alignment, (p) => { for (const g of p.slice(2)) g.y += 0.005; })); assert.deepEqual(said(apart), [['L01', 160, 1160]]); assert.ok(Math.abs(apart.gap - 0.005) < 2e-4, String(apart.gap));
    assert.deepEqual(said(of(lineOf(alignment, (p) => { for (const g of p.slice(2)) g.y += 0.005; }), null, { gap: 0.01, angle: 0.01 })), [], 'within a wider tolerance');
    const bent = of(lineOf(alignment, (p) => { p[4].direction += 0.1 * report.GON; })); assert.deepEqual(said(bent), [['L02', 310, 1310]]); assert.ok(Math.abs(bent.turn / report.GON - 0.1) < 1e-6, String(bent.turn));
    return 'ok';
  });

  test('line report: steps, breaks and holes in the profile and the cant, and a drawn curve that says otherwise (P-1937)', async (assert) => {
    const { alignment, report } = await load(); const v = (/** @type {number} */ from, /** @type {number} */ length, /** @type {number} */ height, /** @type {number} */ g0, g1 = g0) => ({ from, length, height, g0, g1, type: g0 === g1 ? 'CONSTANTGRADIENT' : 'PARABOLICARC' });
    const c = (/** @type {number} */ from, /** @type {number} */ length, /** @type {number} */ r0, /** @type {number} */ r1) => ({ from, length, left0: 0, left1: 0, right0: r0, right1: r1, type: 'LINEARTRANSITION' }); const checks = (/** @type {any} */ x, drawn = /** @type {any} */ (null)) => report.reportOf(x.a, x.line, drawn, report.LIMITS).finds.map((/** @type {any} */ f) => [f.check, f.part || '', Math.round(f.distance)]);
    const good = [v(0, 100, 10, 0.02), v(100, 100, 12, 0.02, -0.01), v(200, 150, 12.5, -0.01)]; const cant = [c(0, 100, 0, 0), c(100, 60, 0, 0.1), c(160, 190, 0.1, 0.1)];
    assert.deepEqual(checks(lineOf(alignment, undefined, { vertical: good, cant })), []);
    assert.deepEqual(checks(lineOf(alignment, undefined, { vertical: [good[0], v(100, 250, 12.02, -0.01)] })), [['L03', '', 100], ['L04', '', 100]], 'a step and a break where the curve should be');
    assert.deepEqual(checks(lineOf(alignment, undefined, { vertical: [good[0], v(110, 200, 12.2, 0.02)], cant: [cant[0], c(100, 250, 0.05, 0.05)] })), [['L06', '', 100], ['L05', 'profile', 110], ['L05', 'profile', 350]], 'ten metres missing, forty at the end, and a rail that jumps');
    const x = lineOf(alignment, undefined, { vertical: good }); const drawn = { plan: x.a.horizontal.map((/** @type {any} */ g) => ({ x: g.x, y: g.y, direction: g.direction, length: g.length })).concat({ x: 0, y: 0, direction: 0, length: 0 }), profile: good.map((g) => ({ x: g.from, y: g.height, direction: Math.atan(g.g0), length: 100 })) };
    assert.deepEqual(checks(x, drawn), [], 'the curve as the elements say'); drawn.plan[2].y += 0.01; drawn.plan[4].length = 41; assert.deepEqual(checks(x, drawn), [['L07', 'plan', 160], ['L07', 'plan', 310]]); x.line.profile.push(Object.assign({}, x.line.profile[x.line.profile.length - 1], { from: x.line.length, length: 1e-6 })); assert.ok(!checks(x, drawn).some((/** @type {any} */ f) => f[1] === 'profile' && f[0] === 'L07'), 'an ending element of a micron is drawn as none'); x.line.profile.pop();
    drawn.plan.pop(); drawn.plan.pop(); assert.deepEqual(checks(x, drawn), [['L07', 'plan', 0]], 'one segment short');
    assert.ok(!report.reportOf(x.a, x.line, null, report.LIMITS).drawn, 'nothing drawn to compare with');
    // The drawn cant (P-2146): the middle lifted by the mean of the rails, and the up leaning by their difference over the gauge.
    const canted = lineOf(alignment, undefined, { cant: [c(0, 200, 0, 0), c(200, 40, 0, 0.06), c(240, 160, 0.06, 0.06)] }); canted.a.gauge = 1.5; const curve = (/** @type {number} */ d, /** @type {number} */ mid, /** @type {number} */ over) => ({ x: d, y: mid, direction: 0, length: 40, lean: Math.asin(over / 1.5) });
    const with_ = (/** @type {any[]|null} */ cant) => report.reportOf(canted.a, canted.line, { plan: null, profile: null, cant }, report.LIMITS); const l07 = (/** @type {any[]} */ cant) => with_(cant).finds.filter((/** @type {any} */ y) => y.check === 'L07').map((/** @type {any} */ y) => [y.distance, y.aside ? 'aside' : y.count ? 'count' : Math.round(y.size * 1000)]);
    const right = [curve(0, 0, 0), curve(200, 0, 0), curve(240, 0.03, 0.06)]; assert.deepEqual([l07(right), with_(right).canted, with_(null).canted], [[], true, false]); assert.deepEqual(l07([right[0], right[1], curve(240, 0.03, 0.02)]), [[240, -40]], 'leans too little'); assert.deepEqual(l07([right[0], right[1], curve(240, 0, 0.06)]), [[240, -30]], 'not lifted');
    assert.deepEqual(l07([right[0], right[1], Object.assign(curve(240, 0.03, 0.06), { lean: 1.52 })]), [[240, 'aside']], 'an up that lies along the sleeper'); assert.deepEqual(l07(right.slice(0, 2)), [[0, 'count']]);
    return 'ok';
  });

  test('line report: a road\'s edges are no lines left untried, and a line that could not be read is named without undoing the others (G750)', async (assert) => {
    const { report } = await load(); const datasets = D.require('data/datasets'); const reading = await D.ensure(['road'], () => D.require('data/road-reading')); await D.ensure(['import']); const real = reading.linesOf; let id = '';
    try {
      id = (await D.require('io/import').run(new File([D.require('tests/fixtures/road-fixture').text(1)], 'kanter.ifc'), { format: 'model' }, null, 'Kanter')).id;
      const with_ = async (/** @type {any[]} */ more, none = false) => { reading.linesOf = async (/** @type {any} */ src) => (none ? [] : await real(src)).concat(more); return report.run(id); };
      const edge = { id: 9001, guid: '', name: 'Kant', line: null, a: { edge: { side: 'left', line: 'Infart' } } }; const lost = { id: 9002, guid: '', name: 'Oläst', line: null, a: { edge: null } };
      const edges = await with_([edge]); assert.deepEqual([edges.unread, edges.checks.filter((/** @type {any} */ c) => c.status !== 'pass').length], [[], 0], 'the line is tried');
      const part = await with_([lost]); assert.deepEqual([part.unread.map((/** @type {any} */ u) => u.name), part.checks.filter((/** @type {any} */ c) => c.status !== 'pass').length], [['Oläst'], 0]);
      const none = await with_([lost], true); assert.ok(none.checks.every((/** @type {any} */ c) => c.status === 'unread'), 'with no line read nothing has passed');
    } finally { reading.linesOf = real; if (id) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('line report: the card in Kontrollera lists the findings of a file with their stations and gives the elements and the joints as tables (P-1937)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]); const good = D.require('tests/fixtures/road-fixture').text(1); await load(); await D.ensure(['import']);
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      const read = async (/** @type {string} */ text, /** @type {string} */ name) => { const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds; };
      const whole = await D.require('data/line-report').run((await read(good, 'Hel')).id); assert.deepEqual(whole.checks.filter((/** @type {any} */ c) => c.status !== 'pass').map((/** @type {any} */ c) => c.id), [], JSON.stringify(whole.lines.map((/** @type {any} */ x) => x.finds))); assert.deepEqual([whole.unread, whole.lines.length, whole.lines[0].name], [[], 1, 'Infart']);
      // A length told as a parameter: an angle on the bend's circle, metres on the line; and the curve on the layout in place of the line (P-2146), as other programs write.
      const angled = good.replace('IFCLENGTHMEASURE(40.),#78', 'IFCPARAMETERVALUE(40.),#78').replace('IFCLENGTHMEASURE(45.),#86', 'IFCPARAMETERVALUE(0.642857142857143),#86'); assert.ok(!angled.includes('IFCLENGTHMEASURE(45.),#86') && !angled.includes('IFCLENGTHMEASURE(40.),#78'));
      const plan = async (/** @type {string} */ text, /** @type {string} */ name) => { const r = await D.require('data/line-report').run((await read(text, name)).id); return [r.lines[0].drawn, r.lines[0].finds.map((/** @type {any} */ f) => [f.check, f.part, Math.round(f.longer)])]; };
      assert.deepEqual(await plan(angled, 'Vinkel'), [true, []]); assert.deepEqual(await plan(angled.replace('0.642857142857143', '0.5'), 'Kort'), [true, [['L07', 'plan', -10]]]);
      const shape = /** @type {any} */ (/^(#\d+=IFCALIGNMENT\(.*),(#\d+),(\.\w+\.|\$)\);/m.exec(good)); const moved = good.replace(shape[0], `${shape[1]},$,${shape[3]});`).replace(/^(#57=IFCALIGNMENTHORIZONTAL\(.*),\$\);/m, `$1,${shape[2]});`); assert.ok(moved.includes(`,${shape[2]});`)); assert.deepEqual(await plan(moved, 'Flyttad'), [true, []]);
      // A made-up cant whose curve hangs on the layout (IfcAlignmentCant), its parameters told as lengths of its line: 40 m that rise to 60 mm, then 60 mm.
      const cantOf = (/** @type {string} */ up) => good.replace(/ENDSEC;(\s*END-ISO)/, [
        "#9101=IFCALIGNMENTCANT('0Rales00000000000009101',$,'Infart cant',$,$,$,#9120,1.5);", "#9102=IFCRELNESTS('0Rales00000000000009102',$,$,$,#46,(#9101));",
        "#9103=IFCALIGNMENTCANTSEGMENT($,$,0.,40.,0.,0.,0.,0.06,.LINEARTRANSITION.);", "#9104=IFCALIGNMENTCANTSEGMENT($,$,40.,45.,0.,0.,0.06,0.06,.CONSTANTCANT.);",
        "#9105=IFCALIGNMENTSEGMENT('0Rales00000000000009105',$,$,$,$,$,$,#9103);", "#9106=IFCALIGNMENTSEGMENT('0Rales00000000000009106',$,$,$,$,$,$,#9104);", "#9107=IFCRELNESTS('0Rales00000000000009107',$,$,$,#9101,(#9105,#9106));",
        '#9110=IFCDIRECTION((1.,0.,0.));', '#9111=IFCDIRECTION((0.,0.,1.));', `#9112=IFCDIRECTION((${up}));`, '#9113=IFCCARTESIANPOINT((0.,0.,0.));', '#9114=IFCCARTESIANPOINT((40.,0.03,0.));',
        '#9115=IFCAXIS2PLACEMENT3D(#9113,#9111,#9110);', '#9116=IFCAXIS2PLACEMENT3D(#9114,#9112,#9110);', '#9117=IFCCURVESEGMENT(.CONTSAMEGRADIENTSAMECURVATURE.,#9115,IFCPARAMETERVALUE(0.),IFCPARAMETERVALUE(40.),#78);',
        '#9118=IFCCURVESEGMENT(.CONTSAMEGRADIENTSAMECURVATURE.,#9116,IFCPARAMETERVALUE(0.),IFCPARAMETERVALUE(45.),#78);', '#9119=IFCSEGMENTEDREFERENCECURVE((#9117,#9118),.F.,#116,$);', "#9121=IFCSHAPEREPRESENTATION(#9122,'Axis','Curve3D',(#9119));", '#9120=IFCPRODUCTDEFINITIONSHAPE($,$,(#9121));',
        "#9122=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#9115,$);", 'ENDSEC;$1'].join('\n'));
      const canted = async (/** @type {string} */ up, /** @type {string} */ name) => { const r = await D.require('data/line-report').run((await read(cantOf(up), name)).id); return [r.lines[0].canted, r.unread, r.lines[0].finds.filter((/** @type {any} */ f) => f.check === 'L07').map((/** @type {any} */ f) => [f.part, Math.round(f.distance), f.aside ? 'aside' : Math.round(f.size * 1000)])]; };
      assert.deepEqual(await canted('0.,0.04,0.99919968', 'Ral'), [true, [], []]); assert.deepEqual(await canted('0.,0.99919968,0.04', 'Slipern'), [true, [], [['cant', 40, 'aside']]]); assert.deepEqual(await canted('0.,0.,1.', 'Plan ral'), [true, [], [['cant', 40, -60]]]);
      const spoiled = good.replace(/^#62=IFCCARTESIANPOINT\(\((-?[\d.]+),(-?[\d.]+)/m, (_m, x, y) => `#62=IFCCARTESIANPOINT((${x},${(Number(y) + 0.005).toFixed(3)}`); assert.ok(spoiled !== good, 'the second element moved 5 mm');
      const ds = await read(spoiled, 'Glapp'); history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset'); shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'line-report'); const press = (/** @type {string} */ q) => { const b = card.querySelector(q); (b.querySelector('button') || b).click(); };
      press('[data-line-report-run]'); await waitFor(() => card.querySelector('[data-line-report-counts], [data-line-report-error]'), 30000, 'the result'); assert.ok(!card.querySelector('[data-line-report-error]'), card.textContent);
      const found = Array.from(card.querySelectorAll('[data-line-report-check]')).map((x) => /** @type {Element} */ (x).getAttribute('data-line-report-check')); assert.ok(found.includes('L01') && found.includes('L07') && !found.includes('L02'), found.join()); assert.ok(/0\/040/.test(card.querySelector('[data-line-report-check="L01"]').textContent), card.querySelector('[data-line-report-check="L01"]').textContent);
      assert.ok(!/road\.report\.|align\.type\.|undefined|NaN/.test(card.textContent), card.textContent);
      const asked = shell.ctx.ui.dialog.prompt; let name = ''; const offered = /** @type {string[]} */ ([]); shell.ctx.ui.dialog.prompt = async (/** @type {string} */ _text, /** @type {any} */ o) => { offered.push(o.value); return name; };
      try { for (const [q, called, rows] of /** @type {Array<[string, string, number]>} */ ([['[data-line-report-elements]', 'Elementen', 3], ['[data-line-report-joints]', 'Skarvarna', 1]])) { name = called; press(q); const d = await waitFor(async () => (await datasets.list()).find((/** @type {any} */ y) => y.name === called), 10000, called); made.push(d.id); assert.equal(d.rowCount, rows, called); }
        assert.ok(offered[0].includes(D.t('road.report.elements.name')) && offered[1].includes(D.t('road.report.joints.name')), 'a table is named by what it holds, not by its button (G751): ' + offered.join()); } finally { shell.ctx.ui.dialog.prompt = asked; }
      return 'ok';
    } finally { root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);
})();
