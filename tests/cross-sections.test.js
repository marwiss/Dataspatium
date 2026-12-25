// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tvärsektioner längs linje (P-1939): where the cuts lie, what is read of the surface, the drawing of a road's model and the dialog. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const waitFor = async (/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('waited for ' + what); await new Promise((r) => setTimeout(r, 30)); } };
  const near = (a, b, tol = 0.002) => Math.abs(a - b) <= tol;
  const load = () => D.ensure(['bearbeta', 'road', 'visualisera'], () => ({ cross: D.require('data/cross-sections'), views: D.require('data/drawing-view'), alignment: D.require('data/alignment'), marks: D.require('viz/cross-marks') }));
  const bend = (alignment) => alignment.lineOf({ horizontal: [{ type: 'LINE', length: 40, x: 0, y: 0, direction: 0, k0: 0, k1: 0, centre: null }, { type: 'CIRCULARARC', length: 60, x: 40, y: 0, direction: 0, k0: 0.02, k1: 0.02, centre: null }], vertical: [{ type: 'CONSTANTGRADIENT', from: 0, length: 100, height: 10, g0: 0.05, g1: 0.05, radius: null }], cant: [], referents: [], gauge: null, placement: null });

  test('cross sections: each is square to the line in a curve too, the line\'s left on the drawing\'s left, and a series has both its ends (P-1939)', async (assert) => {
    const { cross, views, alignment } = await load(); const item = { name: 'Väg', line: bend(alignment) };
    for (const d of [0, 20, 40, 65, 100]) {
      const x = cross.at(item, d, { left: 10, right: 6 }); const p = item.line.at(d); const [a, b] = x.line; assert.ok(near((b[0] - a[0]) * Math.cos(p.heading) + (b[1] - a[1]) * Math.sin(p.heading), 0, 0.01), 'square at ' + d); assert.ok(near(Math.hypot(b[0] - a[0], b[1] - a[1]), 16));
      const { view } = views.section(x); assert.ok(near(view.look[0], Math.cos(p.heading), 1e-3) && near(view.look[1], Math.sin(p.heading), 1e-3), 'it looks ahead');
      const left = view.project([p.x - Math.sin(p.heading) * 10, p.y + Math.cos(p.heading) * 10, 0])[0]; assert.ok(near(left, x.crop[0], 0.01) && x.crop[2] > x.crop[0], 'the left of the line is the least'); assert.ok(near(x.crop[1], p.z - 5) && near(x.crop[3], p.z + 8));
    }
    assert.deepEqual(cross.distances(0, 100, 20), [0, 20, 40, 60, 80, 100]); assert.deepEqual(cross.distances(5, 30, 10), [5, 15, 25]); assert.deepEqual([cross.distances(0, 10, 0), cross.distances(9, 3, 1)], [[], []]); assert.ok(cross.distances(0, 1e6, 1).length > cross.MOST);
    return 'ok';
  });

  test('cross sections: the surface is followed from the line to its edges, over two lanes and not down the side of a layer (P-1939)', async (assert) => {
    const { marks } = await load(); const ring = (pts) => ({ segments: pts.flatMap((p, i) => [...p, ...pts[(i + 1) % pts.length]]) });
    const left = ring([[7, 9.925], [10, 10], [10, 9.95], [6.95, 9.875]]); const right = ring([[10, 10], [13.5, 9.9125], [13.6, 9.86], [10, 9.95]]); const under = ring([[6.95, 9.875], [10, 9.95], [13.6, 9.86], [14, 9.6], [6.5, 9.6]]);
    const got = marks.surfaceOf([under, left, right], 10); assert.ok(near(got.height, 10) && near(got.left.width, 3) && near(got.right.width, 3.5), JSON.stringify(got)); assert.ok(near(got.left.fall, -0.025, 1e-4) && near(got.right.fall, -0.025, 1e-4));
    assert.equal(marks.surfaceOf([left], 20), null); const one = marks.surfaceOf([left], 10); assert.equal(one.right.width, 0);
    return 'ok';
  });

  test('cross sections: a body is cut also where the engine has parted it just there, one that only ends there is not, and the line\'s ends are inside the road (G761)', async (assert) => {
    const { cross, alignment } = await load(); const plans = D.require('data/photo-plans');
    // The upper side of a layer 6 m wide, made in pieces of 10 m: the triangles have sides in the plane at 10 m.
    const pos = []; const index = []; for (const y of [0, 10, 20]) for (const [x, z] of [[-3, 0.925], [0, 1], [3, 0.925]]) pos.push(x, y, z); for (const r of [0, 3]) for (const a of [r, r + 1]) index.push(a, a + 1, a + 4, a, a + 4, a + 3);
    const meshes = { batches: [{ positions: pos, index }], byElement: new Map([[7, [0, 0, index.length]]]) }; const cut = (at) => plans.sectionOf(meshes, [7], at, (x, y, z) => [x, z, y], true).segments; const wide = (q) => { const x = q.filter((_, i) => i % 2 === 0); return [Math.min(...x), Math.max(...x)]; };
    assert.deepEqual([wide(cut(10)), wide(cut(5)), cut(10).length], [[-3, 3], [-3, 3], 8]); assert.deepEqual([cut(0), cut(20)], [[], []], 'where it only begins and ends');
    const item = { name: 'Väg', line: bend(alignment) }; const [a, b] = [cross.at(item, 0), cross.at(item, item.line.length)]; assert.ok(a.line[0][0] > 0 && a.line[0][0] < 0.01, 'the first cut is inside the road: ' + a.line[0][0]);
    const end = item.line.at(item.line.length); const past = (b.line[0][0] - end.x) * Math.cos(end.heading) + (b.line[0][1] - end.y) * Math.sin(end.heading); assert.ok(past < 0 && past > -0.01, 'and the last: ' + past); assert.deepEqual(a.across.point.slice(0, 2), [0, 0]);
    return 'ok';
  });

  test('cross sections: the definition keeps the line and the station, without a mark on the plans, and one without a point is a plain section (P-1939)', async (assert) => {
    const { cross, alignment } = await load(); const m = D.require('data/model-drawings'); const x = cross.at({ name: 'Väg 1', line: bend(alignment) }, 20); const read = (d) => m.normalise({ drawings: [d] }, ['Plan 1']).drawings[0];
    assert.deepEqual(read(x), x); assert.equal(m.titleOf(read(x)), D.t('drawing.across', { station: '0/020', line: 'Väg 1' })); assert.ok(!('across' in read({ ...x, across: { line: 'Väg', station: '0/020' } }))); assert.ok(!('across' in read({ ...x, line: undefined })));
    return 'ok';
  });

  test('cross sections: a road\'s model is cut with its layers, its ground and its width, the dialog goes from station to station, and a series goes in the list (P-1939)', async (assert) => {
    const { cross } = await load(); const datasets = D.require('data/datasets'); const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const reading = D.require('data/road-reading'); const store = D.require('data/model-drawings'); const formMod = D.require('ui/viz/drawing-form'); const { t } = D.require('ui/i18n');
    const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/road-fixture').text(1)], 'vagen.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Väg'); const host = document.createElement('div'); host.style.cssText = 'position:fixed; left:0; top:0; width:600px; z-index:1;'; let form = /** @type {any} */ (null);
    try {
      const [item] = await reading.linesOf(await reading.sourceOf(ds.id)); const x = cross.at(item, 20); const got = await sheets.sheetsOf(await datasets.get(ds.id), { drawings: [x, { kind: 'plan', storey: 'Plan 1' }] }); const sheet = got.sheets[0];
      assert.equal(sheet.facts.cut, 3, 'three layers'); assert.ok(sheet.facts.across.surface && near(sheet.facts.across.surface.left.width, 3, 0.01) && near(sheet.facts.across.surface.right.width, 3, 0.01), JSON.stringify(sheet.facts.across)); assert.ok(sheet.facts.across.surface.left.fall < 0); assert.ok(near(sheet.facts.across.z, item.line.at(20).z)); assert.ok(sheet.facts.ground && sheet.facts.ground.lines.length, 'the ground');
      const svg = D.require('viz/plan-sheet').build(sheet).pages[0].replace(/[\u00a0\u202f]/g, ' '); assert.ok(svg.includes('0/020') && svg.toUpperCase().includes(t('across.heading').toUpperCase()) && />3 000</.test(svg), 'its words and the width on each side'); assert.ok(svg.includes(t('drawing.ground.line', { level: '' }).split(':')[0]) && !svg.includes(t('drawing.ground.one', { level: '' }).split(':')[0]), 'the ground at the line, as there is no house'); assert.ok(sheet.ifc && sheet.ifc.target_view === 'SECTION_VIEW');
      const between = (await sheets.sheetsOf(await datasets.get(ds.id), { drawings: [cross.at(item, 21.3)] })).sheets[0].facts; assert.ok(between.cut === 3 && near(between.across.surface.left.width, 3, 0.01) && near(between.across.surface.right.width, 3, 0.01), 'the line itself is not cut: ' + between.cut);
      if (got.sheets[1]) assert.deepEqual(got.sheets[1].facts.marks.sections, [], 'no mark on the plan');
      await store.write(ds.id, { drawings: [x] }); const state = { index: 0 }; form = formMod.create(ds.id, state, {}); host.append(form.preview, form.side); document.body.append(host);
      const find = (/** @type {string} */ q) => /** @type {any} */ (document.querySelector(q)); const press = (/** @type {string} */ q) => { const b = find(q); (b.querySelector('button') || b).click(); };
      await waitFor(() => find('[data-drawing-across]'), 30000, 'the button'); assert.ok(!find('[data-drawing-letter]'), 'a cross section has no letter'); press('[data-drawing-across]');
      await waitFor(() => find('dialog[open] [data-across]'), 15000, 'the dialog'); await waitFor(() => find('[data-across-picture]').getAttribute('src'), 30000, 'the picture');
      const told = () => find('[data-across-told]').textContent; assert.ok(told().includes('0/000'), told()); press('[data-across-next]'); assert.ok(told().includes('0/020'), told()); press('[data-across-next]'); press('[data-across-back]'); assert.ok(told().includes('0/020'), told());
      const to = find('[data-across-field="to"]'); to.value = '40'; to.dispatchEvent(new Event('change', { bubbles: true })); assert.equal(find('[data-across-count]').textContent, t('across.count', { n: 3 }));
      const type = (/** @type {string} */ key, /** @type {string} */ v) => { const el = find(`[data-across-field="${key}"]`); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); return el.error; }; assert.ok(/20/.test(type('step', '0')), 'a step of nought is not taken (G762)'); assert.equal(find('[data-across-count]').textContent, t('across.count', { n: 3 })); assert.equal(type('step', '20'), '');
      type('from', '50'); assert.equal(find('[data-across-field="to"]').error, t('across.turned')); type('from', '0'); assert.equal(find('[data-across-field="to"]').error, '');
      assert.ok(!/across\.|\{\w+\}/.test(find('[data-across]').textContent)); find('dialog[open] dm-button[variant="primary"] button').click();
      const kept = await waitFor(async () => { const l = (await store.read(ds.id)).drawings; return l.length === 4 && l; }, 15000, 'the series'); assert.deepEqual(kept.slice(1).map((d) => d.across.station), ['0/000', '0/020', '0/040']); assert.equal(state.index, 1);
      return 'ok';
    } finally { if (form) form.dispose(); host.remove(); await datasets.remove(ds.id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 180000);

  /** A small building or none, with a body beside and over it that is nothing built: a clearance, a border and a zone. @param {{free?: boolean, storeys?: string[], road?: boolean}} o */
  const cleared = (o) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'fritt.ifc', storeys: o.storeys || ['Plan 1'] }); const ids = [];
    const part = (cls, name, at, size, rest) => m.add(`${cls}('${m.G()}',$,'${name}',$,$,#${m.place(...at)},#${m.box(...size)},${rest})`);
    ids.push(part('IFCWALL', 'V1', [3, 0, 0], [6, 0.2, 2.8, true], '$,.STANDARD.'), part('IFCWALL', 'V2', [3, 4, 0], [6, 0.2, 2.8, true], '$,.STANDARD.'), part('IFCSLAB', 'B1', [3, 2, 2.8], [6, 4.2, 0.2], '$,.FLOOR.'));
    m.contain(m.storeys[0] || m.building, ids); m.quantities([ids[0]], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 3.3] });
    if (o.free) {
      const free = [part('IFCVIRTUALELEMENT', 'Fritt utrymme', [6, 2, 0.1], [12, 9, 4.5], '$,.CLEARANCE.'), part('IFCVIRTUALELEMENT', 'Fritt rum', [-3, 2, 0.1], [4, 9, 4.5], '$,$')]; m.contain(m.storeys[0] || m.building, free);
      m.quantities([free[0]], 'BaseQuantities', { NetVolume: ['VOLUME', 486] });
      const zone = part('IFCSPATIALZONE', 'Zon', [3, 9, 0.1], [2, 12, 5], '$,.CONSTRUCTION.'); m.aggregate(m.site, [zone]);
    }
    return m.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))");
  };
  const loadText = (text, name) => D.require('io/import').run(new File([text], name + '.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, name);

  test('drawings: a space kept free and a zone are not cut or measured as something built, and are still drawn (P-2450)', async (assert) => {
    const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const datasets = D.require('data/datasets'); const made = []; const wrong = /** @type {string[]} */ ([]);
    try {
      for (const storeys of [['Plan 1'], []]) {
        const [with_, bare] = [await loadText(cleared({ free: true, storeys }), 'Fritt'), await loadText(cleared({ storeys }), 'Utan')]; made.push(with_.id, bare.id);
        const plan = storeys[0] || D.t('photo.storey.whole'); const definition = { drawings: [{ kind: 'plan', storey: plan, cut: 1 }, { kind: 'section', id: 'A', axis: 'x' }, { kind: 'section', id: 'B', axis: 'y' }, { kind: 'elevation', side: 'front' }, { kind: 'elevation', side: 'left' }] };
        const [mine, permit, none] = [(await sheets.sheetsOf(await datasets.get(with_.id), definition)).sheets, (await sheets.sheetsOf(await datasets.get(with_.id), definition, undefined, { permit: true })).sheets, (await sheets.sheetsOf(await datasets.get(bare.id), definition)).sheets];
        const measures = (/** @type {any} */ x) => ['scale', 'width', 'depth', 'height', 'at'].map((k) => (typeof x.facts[k] === 'number' ? Math.round(x.facts[k] * 1000) / 1000 : x.facts[k])).join(' '); const pages = (/** @type {any} */ x) => D.require('viz/plan-sheet').build(x).pages[0].replace(/[\u00a0\u202f]/g, ' ');
        const numbers = (/** @type {any} */ x) => Array.from(pages(x).matchAll(/>(\d[\d ]*)</g), (m) => m[1]).sort().join('|'); const dashes = (/** @type {any} */ x) => (pages(x).match(/stroke-dasharray="1.5[ ,]1"/g) || []).length;
        if (none.length !== 5 || mine.length !== 5) wrong.push(`${none.length} and ${mine.length} sheets`);
        none.forEach((/** @type {any} */ o, /** @type {number} */ i) => {
          const what = `${plan} ${definition.drawings[i].kind} ${i}`;
          for (const [who, x] of [['the working drawing', mine[i]], ['the permit', permit[i]]]) { if (measures(x) !== measures(o)) wrong.push(`${what}, ${who}: ${measures(x)}, without ${measures(o)}`); if (numbers(x) !== numbers(o)) wrong.push(`${what}, ${who}, written: ${numbers(x)}, without ${numbers(o)}`); }
          if (permit[i].facts.cut !== o.facts.cut) wrong.push(`${what}: ${permit[i].facts.cut} cut in the permit, ${o.facts.cut} without`);
          if (dashes(mine[i]) <= dashes(o)) wrong.push(`${what}: the space is not drawn`);
        });
        const plans = D.require('data/model-plans'); const [a, b] = [await plans.plansFor(with_), await plans.plansFor(bare)]; if (JSON.stringify(a.storeys) !== JSON.stringify(b.storeys)) wrong.push(`${plan}, the phone's plan: ${JSON.stringify(a.storeys).slice(0, 300)}, without ${JSON.stringify(b.storeys).slice(0, 300)}`);
      }
      assert.deepEqual(wrong, [], wrong.join('\n')); return 'ok';
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 180000);

  test('cross sections: a space kept free over the road changes neither its width nor what is cut (P-2450)', async (assert) => {
    const { cross } = await load(); const datasets = D.require('data/datasets'); const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const reading = D.require('data/road-reading'); const made = [];
    const road = D.require('tests/fixtures/road-fixture').text(1); const next = Math.max(...Array.from(road.matchAll(/^#(\d+)=/gm), (m) => Number(m[1]))) + 1; const n = (/** @type {number} */ k) => '#' + (next + k);
    // 5 m to each side of the first straight, from under its layers to 5 m over them.
    const lines = [`${n(0)}=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,40.,10.);`, `${n(1)}=IFCEXTRUDEDAREASOLID(${n(0)},#10,#8,8.);`, `${n(2)}=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(${n(1)}));`, `${n(3)}=IFCPRODUCTDEFINITIONSHAPE($,$,(${n(2)}));`,
      `${n(4)}=IFCCARTESIANPOINT((16.,-4.,8.));`, `${n(5)}=IFCAXIS2PLACEMENT3D(${n(4)},$,$);`, `${n(6)}=IFCLOCALPLACEMENT($,${n(5)});`, `${n(7)}=IFCVIRTUALELEMENT('0Fritt0000000000000001',$,'Fritt utrymme',$,$,${n(6)},${n(3)},$,.CLEARANCE.);`, `${n(8)}=IFCRELCONTAINEDINSPATIALSTRUCTURE('0Fritt0000000000000002',$,$,$,(${n(7)}),#14);`];
    try {
      const facts = [];
      for (const text of [road, road.replace(/ENDSEC;\s*END-ISO/, () => lines.join('\n') + '\nENDSEC;\nEND-ISO')]) {
        const ds = await loadText(text, 'Vägen'); made.push(ds.id); const [item] = await reading.linesOf(await reading.sourceOf(ds.id)); const definition = { drawings: [cross.at(item, 20)] }; const [mine] = (await sheets.sheetsOf(await datasets.get(ds.id), definition)).sheets; const [permit] = (await sheets.sheetsOf(await datasets.get(ds.id), definition, undefined, { permit: true })).sheets;
        const ground = (mine.facts.ground && mine.facts.ground.lines) || []; const elements = await D.require('data/model-drawings').elementsOf(ds.id); facts.push({ surface: mine.facts.across.surface, chain: mine.facts.across.chain, width: mine.facts.width, height: mine.facts.height, cut: permit.facts.cut, ground, parts: elements.size, drawn: mine.facts.cut });
      }
      const [bare, free] = facts; assert.equal(free.drawn, bare.drawn + 1, 'the space is still drawn'); for (const x of facts) delete (/** @type {any} */ (x)).drawn; assert.deepEqual(free, bare); assert.equal(bare.cut, 3); return 'ok';
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 180000);

  test('quantities, areas, clashes, climate and the passport: a space kept free is no part, whatever measures it has (P-2450)', async (assert) => {
    const datasets = D.require('data/datasets'); await D.ensure(['kontrollera', 'analysera', 'draw', 'share'], () => null); const got = []; const made = [];
    try {
      for (const free of [false, true]) {
        const ds = await loadText(cleared({ free }), free ? 'Med' : 'Utan'); made.push(ds.id); const analysis = D.require('analysis/model'); const quantities = D.require('analysis/element-quantities');
        const climate = await D.require('analysis/climate').gather(ds.id); const passport = await D.require('analysis/material-passport').gather(ds.id); const areas = await D.require('analysis/areas').areasOf(ds.id);
        got.push({ list: (await analysis.quantityList(ds.id)).rows, shape: (await analysis.fromGeometry(ds.id, { category: 'byggdel' })).rows, takeoff: (await quantities.takeoff(ds.id, { groups: ['typ'], category: 'byggdel' })).rows, clash: (await D.require('analysis/clash').idsOf(ds.id)).length, climate: [climate.elements.length, climate.posts.length], passport: [passport.elements.length, passport.rows.length], areas });
      }
      assert.deepEqual(got[1], got[0]); assert.equal(got[0].clash, 3); return 'ok';
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 180000);
})();
