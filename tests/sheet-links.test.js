// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the linked models on a drawing (P-952; viz/sheet-links, `linked` of data/model-drawings, ui/viz/drawing-linked): a file as the
 * model itself, thin in grey or not at all, on a plan, a section and an elevation, and the choice in the form.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const h = D.require('ui/base').h;
  const PLAN = { kind: 'plan', storey: 'Plan 1' };
  const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };
  /** Another discipline's file: a column in the house's kitchen and a shed two metres east of it. */
  function other() {
    const f = D.require('tests/fixtures/small-ifc').start({ name: 'stomme.ifc' });
    const column = f.add(`IFCCOLUMN('${f.G()}',$,'Pelare 1',$,$,#${f.place(3, 4)},#${f.box(0.4, 0.4, 2.5)},'P1',.COLUMN.)`); const shed = f.add(`IFCBUILDINGELEMENTPROXY('${f.G()}',$,'Bod',$,$,#${f.place(13.5, 4)},#${f.box(3, 3, 2.5)},'B1',$)`);
    f.contain(f.storeys[0], [column, shed]); return f.file();
  }
  async function withLinked(name, fn) {
    const datasets = D.require('data/datasets'); const run = (file, as) => D.require('io/import').run(file, { format: 'model' }, null, as); const made = [];
    try {
      const house = await run(D.require('tests/fixtures/drawing-house').ifcFile({}), name); made.push(house.id); const frame = await run(other(), name + ' stomme'); made.push(frame.id);
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); await D.require('data/model-links').write(house.id, [frame.id]);
      return await fn({ house, frame, sheets, ds: await datasets.get(house.id) });
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }

  test('sheet links P-952: the definition keeps how a linked model is drawn, and what reaches outside widens the sheet, not the ground', async (assert) => {
    const m = D.require('data/model-drawings'); const read = (linked) => m.normalise({ drawings: [{ ...PLAN, linked }] }, ['Plan 1']).drawings[0].linked;
    assert.deepEqual(read({ a: 'full', b: 'grey', c: 'none', d: 1 }), { a: 'full', b: 'grey' }); assert.equal(read({ c: 'none' }), undefined);
    const s = await D.ensure(['kontrollera'], () => D.require('viz/sheet-links')); const V = { n: 1, box: [-1, 2, 90, 4], files: [], missing: [], grey: () => false };
    assert.deepEqual(s.spillOf(V, [0, 0, 10, 8], null), [1, 0, s.FAR, 0]); assert.equal(s.spillOf(V, [0, 0, 10, 8], [0, 0, 1, 1]), null, 'not of a part'); assert.equal(s.spillOf(null, [0, 0, 1, 1], null), null);
    assert.deepEqual(s.wider([5, 5, 5, 5], [1, 0, 5, 0], 100), [13, 5, 53, 5]); assert.equal(s.windowOf(null, [0, 0, 1, 1]), null);
  });

  test('sheet links P-952: a linked model on the plan, the section and the elevation, as the model or in grey, its measures and IFC the model\'s own', async (assert) => {
    await withLinked('Länkhuset', async ({ frame, ds, sheets }) => {
      const kinds = [PLAN, { kind: 'section', id: 'A', axis: 'y', at: 4.1 }, { kind: 'elevation', side: '-y' }]; const all = (how) => kinds.map((d) => (how ? { ...d, linked: { [frame.id]: how } } : d));
      const make = async (how) => (await sheets.sheetsOf(ds, { drawings: all(how) })).sheets; const none = await make(''); const grey = await make('grey'); const full = await make('full');
      const planSheet = D.require('viz/plan-sheet'); const page = (o) => planSheet.build(o).pages[0]; const GREY = /#8a8a8a/i;
      none.forEach((o, i) => { assert.ok(!o.facts.linked && !GREY.test(page(o)), 'none ' + i); });
      grey.forEach((o, i) => {
        assert.ok(o.facts.linked.n >= 1 && GREY.test(page(o)) && page(o).includes('Länkhuset stomme'), i + ': ' + JSON.stringify(o.facts.linked)); assert.deepEqual([o.facts.scale, o.facts.width, o.site.focus], [none[i].facts.scale, none[i].facts.width, none[i].site.focus], 'grey changes no sheet ' + i);
      });
      full.forEach((o, i) => { assert.ok(!GREY.test(page(o)) && o.facts.width === none[i].facts.width, 'the model\'s own measure ' + i); assert.ok(o.site.focus[2] >= 15, 'the shed has room: ' + o.site.focus); });
      assert.equal(full[0].facts.linked.n, grey[0].facts.linked.n, 'the same parts'); assert.deepEqual(full[0].facts.rooms, none[0].facts.rooms); assert.deepEqual(full[0].facts.walls, none[0].facts.walls);
      const dxf = await D.require('viz/model-dxf').fromSheets(grey, { units: 'm' }); assert.ok(dxf.layers.some((l) => /^LINKED/.test(l)), dxf.layers.join()); assert.ok((await D.require('viz/model-dxf').fromSheets(full, { units: 'm' })).layers.some((l) => /COLUMN/i.test(l)));
      const camera = async (how) => (await sheets.ifcStepsOf(ds, { drawings: all(how) })).steps.map((x) => JSON.stringify([x.args.camera, x.args.volume, x.args.labels])); assert.deepEqual((await camera('grey')), await camera(''), 'nothing of it goes to IFC');
      // A file no longer linked is passed over, and one that is gone is not asked for.
      await D.require('data/model-links').write(ds.id, []); const after = await make('full'); assert.equal(after[0].facts.linked.n, 0);
    });
    return 'ok';
  }, 300000);

  test('sheet links P-2531: spaces kept free, proposals for holes and zones of a linked model are drawn dashed and never cut, and measure nothing, nor do the model\'s own beside a linked one', async (assert) => {
    const datasets = D.require('data/datasets'); const run = (/** @type {File} */ file, /** @type {string} */ as) => D.require('io/import').run(file, { format: 'model' }, null, as); const made = /** @type {string[]} */ ([]); const wrong = /** @type {string[]} */ ([]);
    const file = (/** @type {boolean} */ free, /** @type {number} */ x) => {
      const f = D.require('tests/fixtures/small-ifc').start({ name: 'fria.ifc' }); const part = (/** @type {string} */ cls, /** @type {string} */ name, /** @type {number[]} */ at, /** @type {number[]} */ size, /** @type {string} */ rest) => f.add(`${cls}('${f.G()}',$,'${name}',$,$,#${f.place(at[0], at[1], at[2])},#${f.box(size[0], size[1], size[2], true)},${rest})`);
      f.contain(f.storeys[0], [part('IFCWALL', 'V1', [x, 0, 0], [6, 0.2, 2.8], '$,.STANDARD.'), part('IFCWALL', 'V2', [x, 4, 0], [6, 0.2, 2.8], '$,.STANDARD.')]);
      if (free) { f.contain(f.storeys[0], [part('IFCVIRTUALELEMENT', 'Fritt', [x + 1, 2, 0.1], [9, 7, 4], '$,.CLEARANCE.'), part('IFCBUILDINGELEMENTPROXY', 'Hål', [x, 0, 1], [0.5, 1.5, 0.5], '$,.PROVISIONFORVOID.')]); f.aggregate(f.site, [part('IFCSPATIALZONE', 'Zon', [x, 2, 0.1], [2, 12, 5], '$,.CONSTRUCTION.')]); }
      return new File([f.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))")], 'fria.ifc', { type: 'application/octet-stream' });
    };
    try {
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const links = D.require('data/model-links');
      const load = async (/** @type {File} */ f, /** @type {string} */ name) => { const d = await run(f, name); made.push(d.id); return d; };
      const linked = { free: await load(file(true, 13), 'Fri länk'), bare: await load(file(false, 13), 'Bar länk') }; const host = { free: await load(file(true, 3), 'Fri värd'), bare: await load(file(false, 3), 'Bar värd') };
      const defs = (/** @type {any} */ link, /** @type {string} */ how) => [{ ...PLAN, cut: 1.2 }, { kind: 'section', id: 'A', axis: 'x', at: 13 }, { kind: 'section', id: 'B', axis: 'y', at: 2 }, { kind: 'elevation', side: '-y' }].map((d) => ({ ...d, linked: { [link.id]: how } }));
      const make = async (/** @type {any} */ h2, /** @type {any} */ link, /** @type {string} */ how, permit = false) => { await links.write(h2.id, [link.id]); return (await sheets.sheetsOf(await datasets.get(h2.id), { drawings: defs(link, how) }, undefined, permit ? { permit: true } : undefined)).sheets; };
      const page = (/** @type {any} */ o) => D.require('viz/plan-sheet').build(o).pages[0].replace(/[\u00a0\u202f]/g, ' ');
      const numbers = (/** @type {any} */ o) => Array.from(page(o).matchAll(/>(\d[\d ]*)</g), (m) => m[1]).sort().join('|'); const dashes = (/** @type {any} */ o) => (page(o).match(/stroke-dasharray="1.5[ ,]1"/g) || []).length;
      const face = (/** @type {any} */ o) => JSON.stringify([o.facts.scale, o.facts.width, o.facts.depth, o.facts.height, o.site && o.site.focus, numbers(o)], (_k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
      for (const how of ['full', 'grey']) {
        const plain = await make(host.bare, linked.bare, how);
        for (const [who, got, permit] of /** @type {Array<[string, any[], boolean]>} */ ([['the linked file\'s', await make(host.bare, linked.free, how), false], ['in a permit, the linked file\'s', await make(host.bare, linked.free, how, true), true], ['the model\'s own', await make(host.free, linked.bare, how), false]])) plain.forEach((/** @type {any} */ o, /** @type {number} */ i) => {
          const what = `${how}, ${o.facts.side || i}, ${who}: `; if (face(got[i]) !== face(o)) wrong.push(what + face(got[i]) + ', without ' + face(o));
          if (permit ? got[i].facts.linked.n !== o.facts.linked.n : dashes(got[i]) <= dashes(o)) wrong.push(what + (permit ? `${got[i].facts.linked.n} parts, without ${o.facts.linked.n}` : `dashed ${dashes(got[i])}, without ${dashes(o)}`));
        });
      }
      assert.deepEqual(wrong, [], wrong.join('\n')); return 'ok';
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 300000);

  test('sheet links P-1035: measures stand clear of a neighbour, and a file\'s point has the place of the file', async (assert) => {
    const s = await D.ensure(['kontrollera'], () => D.require('viz/sheet-links')); const ext = [0, 0, 10, 8]; const V = (...boxes) => ({ boxes });
    assert.equal(s.offsetOf(null, ext, '-y', 8, 4, 100), 8); assert.equal(s.offsetOf(V([12, 0, 15, 3]), ext, '-y', 8, 4, 100), 8, 'beside it, not under it'); assert.equal(s.offsetOf(V([12, 0, 15, 3]), ext, '+x', 8, 4, 100), 8, 'nor when there is room between'); assert.equal(s.offsetOf(V([10.9, 0, 13.5, 3]), ext, '+x', 8, 4, 100), 38, 'past a shed close by');
    assert.equal(s.offsetOf(V([0, -1.5, 4, -0.5]), ext, '-y', 8, 4, 100), 18, 'past it'); assert.equal(s.offsetOf(V([0, -30, 4, -0.5]), ext, '-y', 8, 4, 100), 8, 'too deep to go past'); assert.equal(s.offsetOf(V([-1.5, 0, -0.5, 9], [-3, 0, -1.6, 9]), ext, '-x', 8, 4, 100), 33, 'one behind another');
    const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, a + ' ' + b)); near(s.placed(null, [1, 2, 3]), [1, 2, 3]); near(s.placed([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1], [1, 2, 3]), [6, -5, 9]);
  });

  test('sheet links P-1035: a linked house has its door\'s swing on the plan, and the drawing\'s rule chooses among its elements', async (assert) => {
    const datasets = D.require('data/datasets'); const run = (file, as) => D.require('io/import').run(file, { format: 'model' }, null, as); const made = [];
    try {
      const host = await run(other(), 'Dörrvärden'); made.push(host.id); const house = await run(D.require('tests/fixtures/drawing-house').ifcFile({}), 'Dörrhuset'); made.push(house.id);
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); await D.require('data/model-links').write(host.id, [house.id]); const ds = await datasets.get(host.id);
      const storey = (await D.require('data/model-drawings').read(host.id)).drawings.find((x) => x.kind === 'plan').storey; const plan = { kind: 'plan', storey, linked: { [house.id]: 'full' } };
      const got = (await sheets.sheetsOf(ds, { drawings: [plan, { ...plan, include: [{ entity: { name: 'IFCWALL' } }] }, { ...plan, turn: 20 }] })).sheets;
      assert.equal(got[0].facts.linkedDoors, 1, 'the door\'s leaf and swing'); assert.equal(got[0].facts.fills.length, 0, 'none of the model\'s own'); assert.equal(got[1].facts.linkedDoors, 0); assert.ok(got[1].facts.linked.n > 0 && got[1].facts.linked.n < got[0].facts.linked.n, JSON.stringify(got.map((o) => o.facts.linked.n)));
      const scale = got[0].facts.scale; assert.ok(D.require('viz/plan-sheet').build(got[0]).pages[0].length > 1000 && scale > 0); assert.equal(got[2].facts.linkedDoors, 1, 'on a turned plan too');
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 240000);

  test('sheet links P-952: the form has the linked models, and gives every drawing the same', async (assert) => {
    await withLinked('Länkformuläret', async ({ house, frame }) => {
      const store = D.require('data/model-drawings'); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); await store.write(house.id, { drawings: [PLAN, { kind: 'elevation', side: '-y' }] });
      const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', maxHeight: '100vh', overflow: 'auto', zIndex: '9999', background: 'var(--dm-surface)' } }); const form = formMod.create(house.id, { index: 0 }, {}); host.append(form.preview, form.side); document.body.append(host);
      const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`)); const linked = async () => (await store.read(house.id)).drawings.map((d) => d.linked && d.linked[frame.id]);
      try {
        const pick = await waitFor(() => find('linked'), 'the linked model'); find('section="linked"').open = true; assert.equal(pick.value, ''); pick.value = 'grey'; pick.dispatchEvent(new Event('change'));
        await waitFor(async () => (await linked())[0] === 'grey', 'kept'); assert.equal((await linked())[1], undefined); find('linked-all').click(); await waitFor(async () => (await linked())[1] === 'grey', 'on both'); assert.ok(find('linked-all').disabled);
      } finally { form.dispose(); host.remove(); }
    });
    return 'ok';
  }, 240000);
})();
