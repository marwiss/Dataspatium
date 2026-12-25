// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the labels on any elements of a drawing (P-950; viz/sheet-tags, `tags` of data/model-drawings, ui/viz/drawing-tags): where they
 * stand, what the plan, the section and the elevation say, the same in IFC, PDF and DXF, and the form that chooses them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const h = D.require('ui/base').h;
  const PLAN = { kind: 'plan', storey: 'Plan 1' };
  const TAGS = [{ cls: 'IFCWALL', paths: ['Name', 'type.Name', 'material.Name'] }, { cls: 'IFCWINDOW', paths: ['Tag', 'OverallWidth'] }, { cls: 'IFCSPACE', paths: ['LongName'] }];
  const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };
  async function withHouse(name, fn) {
    const datasets = D.require('data/datasets'); const house = await D.require('io/import').run(D.require('tests/fixtures/drawing-house').ifcFile({}), { format: 'model' }, null, name);
    try { const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); return await fn({ house, sheets, ds: await datasets.get(house.id) }); } finally { await datasets.remove(house.id).catch(() => {}); }
  }

  test('sheet tags P-950: in the middle of what is large, beside what is small or cut with a leader, clear of one another and of what is written', async (assert) => {
    const tags = await D.ensure(['kontrollera'], () => D.require('viz/sheet-tags'));
    const box = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0]; const of = (words) => (id) => (words[id] ? { lines: words[id], element: 'g' + id } : null);
    const got = tags.place([{ id: 1, segs: box(0, 0, 6, 3) }, { id: 2, segs: box(2, 1, 2.5, 1.5) }, { id: 3, segs: box(8, 0, 8.2, 3), cut: true }, { id: 4, segs: box(9, 0, 12, 3) }], of({ 1: ['V1'], 2: ['F1', '0,5'], 3: ['V3'] }), { scale: 100 });
    assert.equal(got.tags.length, 3, 'none without a word'); const by = Object.fromEntries(got.tags.map((x) => [x.id, x]));
    assert.ok(!by[1].to && Math.abs(by[1].at[0] - 3) < 0.01 && by[2].to && by[3].to && by[2].lines.length === 2, JSON.stringify(got.tags));
    const f = 10; const boxes = got.tags.map((x) => [x.at[0] * f - x.size[0] / 2, x.at[1] * f - x.size[1] / 2, x.at[0] * f + x.size[0] / 2, x.at[1] * f + x.size[1] / 2]);
    boxes.forEach((a, i) => boxes.forEach((b, j) => assert.ok(i >= j || a[0] >= b[2] - 0.05 || a[2] <= b[0] + 0.05 || a[1] >= b[3] - 0.05 || a[3] <= b[1] + 0.05, 'apart: ' + JSON.stringify([a, b]))));
    assert.ok(tags.place([{ id: 1, segs: box(0, 0, 6, 3) }], of({ 1: ['V1'] }), { scale: 100, taken: [[25, -20, 35, -10]] }).tags[0].at[0] !== 3, 'the middle taken');
    // A wall seen beyond, with a cut wall across its middle, and one whose room is all cut.
    const across = tags.place([{ id: 1, segs: box(0, 0, 6, 3) }, { id: 5, segs: box(2.9, 0, 3.1, 3), cut: true }], of({ 1: ['V1'] }), { scale: 100 }).tags[0];
    assert.ok(!across.to && Math.abs(across.at[0] - 3) * 10 >= across.size[0] / 2 + 1, 'not over the cut wall: ' + JSON.stringify(across));
    const within = tags.place([{ id: 1, segs: box(0, 0, 6, 3) }, { id: 5, segs: box(-1, -1, 7, 4), cut: true }], of({ 1: ['V1'] }), { scale: 100 }).tags[0]; assert.ok(within.to && (Math.abs(within.at[1] - 1.5) > 2.5 || Math.abs(within.at[0] - 3) > 4), 'nor within one: ' + JSON.stringify(within));
    const many = Array.from({ length: tags.MOST + 5 }, (_v, i) => ({ id: i + 1, segs: box(i * 3, 0, i * 3 + 2, 2) })); assert.equal(tags.place(many, () => ({ lines: ['x'], element: 'g' }), { scale: 100 }).left, 5, 'the rest are counted');
    const [label] = tags.labelsOf([by[2]], 100, 1, () => [1, 1], (p) => [p[0], p[1], 0]); assert.ok(label.text === 'F1, 0,5' && label.element === 'g2' && label.leader.length === 2, JSON.stringify(label));
  });

  test('sheet tags P-950: the definition keeps the classes and paths, joins a class named twice and goes along with a template', (assert) => {
    const m = D.require('data/model-drawings'); const read = (d) => m.normalise({ drawings: [d] }, ['Plan 1']).drawings[0];
    assert.deepEqual(read({ ...PLAN, tags: [{ cls: 'IfcWall', paths: ['Name', 'Name', ''] }, { cls: 'IFCWALL', paths: ['Tag'] }, { cls: "x'", paths: ['Name'] }, { cls: 'IFCDOOR', paths: [] }] }).tags, [{ cls: 'IFCWALL', paths: ['Name', 'Tag'] }]);
    const templates = D.require('data/drawing-templates'); const other = { kind: 'section', id: 'A', axis: 'y' }; templates.apply(templates.from({ ...PLAN, tags: TAGS }, ['content']), other); assert.deepEqual(other.tags, TAGS);
  });

  test('sheet tags P-950: the plan, the section and the elevation say what is chosen, in the sheet, the DXF and IFC', async (assert) => {
    await withHouse('Etiketthuset', async ({ house, ds, sheets }) => {
      const list = [{ ...PLAN, tags: TAGS }, { kind: 'section', id: 'A', axis: 'y', at: 3.1, tags: TAGS }, { kind: 'elevation', side: '-y', tags: TAGS }, { ...PLAN, crop: [0, 0, 5, 3], tags: TAGS }];
      const got = (await sheets.sheetsOf(ds, { drawings: list })).sheets; const said = (o) => o.facts.tags.map((x) => x.lines[0]).sort().join();
      assert.deepEqual([0, 2, 3].map((i) => said(got[i])), ['F1,V1,V2,V3,V4,V5', 'F1,V1', 'V1,V4'], 'what is drawn has its label');
      assert.ok(/V2/.test(said(got[1])) && /V5/.test(said(got[1])), 'the section\'s cut walls: ' + said(got[1]));
      const wall = got[0].facts.tags.find((x) => x.lines[0] === 'V1'); assert.ok(wall.lines.length >= 2 && wall.to, JSON.stringify(wall));
      const front = got[2].facts.tags; assert.ok(!front.find((x) => x.lines[0] === 'V1').to, 'in the middle of the wall seen'); assert.ok(got[0].facts.fills.every((f) => f.label !== 'F1'), 'the window\'s usual label gives way');
      const planSheet = D.require('viz/plan-sheet'); const built = planSheet.build(got[0]); assert.ok(built.pages[0].includes('>V3<') && built.pages[0].includes('>Kök<'), 'on the sheet, the room\'s too'); assert.ok(planSheet.build(got[1]).pages[0].includes('>V2<') && planSheet.build(got[2]).pages[0].includes('>V1<'), 'on the section and the elevation'); assert.ok(await planSheet.toPdf(built));
      const dxf = await D.require('viz/model-dxf').fromSheets(got.slice(0, 3), { units: 'm' }); const text = new TextDecoder().decode(dxf.bytes); assert.ok(dxf.layers.includes('TAGS') && /\r?\nV3\r?\n/.test(text), 'in CAD');
      const { steps } = await sheets.ifcStepsOf(ds, { drawings: list.slice(0, 3) }); const made = steps.filter((s) => s.tool === 'create_drawing').map((s) => s.args);
      const label = made[2].labels.find((l) => /^V1, /.test(l.text)); assert.ok(label && label.element.length === 22 && label.position[1] < 0, JSON.stringify(made[2].labels));
      assert.ok(made[0].labels.some((l) => l.text === 'Kök') && made[0].labels.some((l) => /^V3, /.test(l.text) && l.leader), JSON.stringify(made[0].labels));
      const tools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const cs = tools.create(house.id); for (const args of made) { const out = tools.call(cs, 'create_drawing', args); assert.ok(out.ok, JSON.stringify(out)); }
    });
    return 'ok';
  }, 240000);

  test('sheet tags P-950: the form offers the model\'s classes and what they have, adds a value and takes it away', async (assert) => {
    await withHouse('Etikettformuläret', async ({ house }) => {
      const store = D.require('data/model-drawings'); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); await store.write(house.id, { drawings: [PLAN] });
      const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', maxHeight: '100vh', overflow: 'auto', zIndex: '9999', background: 'var(--dm-surface)' } }); const form = formMod.create(house.id, { index: 0 }, {}); host.append(form.preview, form.side); document.body.append(host);
      const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`)); const tags = async () => (await store.read(house.id)).drawings[0].tags;
      try {
        await waitFor(() => find('section="tags"'), 'the section'); find('section="tags"').open = true;
        const cls = await waitFor(() => find('tags-class'), 'the classes'); assert.equal(cls.value, 'IFCWALL', 'the walls first'); assert.ok(!cls.options.some((o) => o.value === 'IFCPROJECT'));
        cls.value = 'IFCDOOR'; cls.dispatchEvent(new Event('change')); const path = await waitFor(() => { const e = find('tags-path'); return e && find('tags-class').value === 'IFCDOOR' && e; }, 'the door\'s'); path.value = 'Tag'; path.dispatchEvent(new Event('change')); find('tags-add').click();
        assert.deepEqual(await waitFor(tags, 'kept'), [{ cls: 'IFCDOOR', paths: ['Tag'] }]); assert.ok(find('tags-row="IFCDOOR"') && find('section="tags"').open, 'listed, and the section stays open');
        await waitFor(() => /1:\d/.test(find('about').textContent), 'the sheet'); find('tags-remove').click(); await waitFor(async () => !(await tags()), 'taken away');
      } finally { form.dispose(); host.remove(); }
    });
    return 'ok';
  }, 240000);

  test('sheet tags P-1464: the paths behind some texts, a value changed since, a single one, and those a text names itself', (assert) => {
    const { pathsBehind, namedIn } = D.require('data/drawing-labels'); const paths = ['Name', 'Tag', 'P.A', 'P.B']; const row = (text, ...values) => ({ text, values });
    const of = (rows) => { const got = pathsBehind(rows, paths, 2); return got && [got.paths, got.hits]; };
    assert.deepEqual(of([row('V1, EI 60', 'V1', '1', 'EI 60', 'x'), row('V2', 'V2', '2', '', 'x')]), [['Name', 'P.A'], [true, true]], 'an empty value says nothing');
    assert.deepEqual(of([row('V1', 'V1', '1', '', ''), row('V2', 'V2 ny', '2', '', ''), row('V3', 'V3', '3', '', '')]), [['Name'], [true, false, true]], 'the most of them');
    assert.equal(of([row('hej', 'V1', '1', '', ''), row('V2', 'V2', '2', '', ''), row('du', 'V3', '3', '', '')]), null); assert.deepEqual(of([row('7', 'V1', '1', '7', '8')]), [['P.A'], [true]]); assert.equal(of([row('7', 'V1', '1', '7', '7')]), null, 'one text that two properties say'); assert.equal(of([]), null);
    assert.deepEqual([namedIn('{{type.Name}} {{ Name }}'), namedIn('V1'), namedIn('{{}}')], [['type.Name', 'Name'], null, null]);
    const g = (n) => '0Etikett000000000000' + String(n).padStart(2, '0'); const m = D.require('data/model-drawings'); const read = (tags) => m.normalise({ drawings: [{ ...PLAN, tags }] }, ['Plan 1']).drawings[0].tags;
    assert.deepEqual(read([{ cls: 'IFCWALL', paths: ['Name'], only: [g(1), g(1), 'x'] }, { cls: 'IFCDOOR', paths: ['Name'], only: [] }]), [{ cls: 'IFCWALL', paths: ['Name'], only: [g(1)] }, { cls: 'IFCDOOR', paths: ['Name'] }]);
    assert.deepEqual(read([{ cls: 'IFCWALL', paths: ['Name'], only: [g(1)] }, { cls: 'IFCWALL', paths: ['Tag'] }]), [{ cls: 'IFCWALL', paths: ['Name', 'Tag'] }]);
  });

  test('sheet tags P-1464: the value is read anew for each drawing, only the chosen are labelled, and a linked model drawn in full has its own, not in IFC', async (assert) => {
    await withHouse('Etiketthuset två', async ({ house, ds, sheets }) => {
      const datasets = D.require('data/datasets'); const f = D.require('tests/fixtures/small-ifc').start({ name: 'granne.ifc' }); f.contain(f.storeys[0], [f.add(`IFCWALL('${f.G()}',$,'Grannväggen',$,$,#${f.place(13.5, 4)},#${f.box(3, 3, 2.5)},$,$)`)]);
      const shed = await D.require('io/import').run(new File([f.text()], 'granne.ifc'), { format: 'model' }, null, 'Granne med etikett');
      try {
        await D.require('data/model-links').write(house.id, [shed.id]); const { engine } = await datasets.ensureOpen(house.id); const [[guid]] = (await engine.exec("select guid from data where namn = 'V2'"))[0].values;
        const tags = [{ cls: 'IFCWALL', paths: ['Name'] }]; const made = async (d) => (await sheets.sheetsOf(ds, { drawings: [{ ...PLAN, tags, ...d }] })).sheets[0].facts.tags; const said = (list) => list.map((x) => x.lines.join()).sort().join();
        assert.equal(said(await made({ tags: [{ ...tags[0], only: [guid] }] })), 'V2'); assert.equal(said(await made({ linked: { [shed.id]: 'grey' } })), 'V1,V2,V3,V4,V5', 'thin in grey: no label');
        const full = await made({ linked: { [shed.id]: 'full' } }); assert.equal(said(full), 'Grannväggen,V1,V2,V3,V4,V5'); assert.ok(full.every((x) => !!x.element === (x.lines[0] !== 'Grannväggen')));
        const { steps } = await sheets.ifcStepsOf(ds, { drawings: [{ ...PLAN, tags, linked: { [shed.id]: 'full' } }] }); const labels = steps.find((x) => x.tool === 'create_drawing').args.labels.map((x) => x.text); assert.ok(labels.includes('V1') && !labels.includes('Grannväggen'), labels.join());
        await engine.run("update data set namn = 'V2 ny' where namn = 'V2'", []); assert.equal(said(await made({ tags: [{ ...tags[0], only: [guid] }] })), 'V2 ny', 'read anew');
      } finally { await datasets.remove(shed.id).catch(() => {}); }
    });
    return 'ok';
  }, 240000);

  test('sheet tags P-1464: only the elements clicked in the drawing have the label, until all have it again', async (assert) => {
    await withHouse('Etikettvalet', async ({ house }) => {
      const store = D.require('data/model-drawings'); const { t } = D.require('ui/i18n'); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); await store.write(house.id, { drawings: [{ ...PLAN, tags: [{ cls: 'IFCWALL', paths: ['Name'] }] }] });
      const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', maxHeight: '100vh', overflow: 'auto', zIndex: '130', background: 'var(--dm-surface)' } }); const form = formMod.create(house.id, { index: 0 }, {}); host.append(form.preview, form.side); document.body.append(host);
      const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`)); const press = (el) => (el.querySelector('button') || el).click(); const about = find('about'); const img = find('preview'); const tags = async () => (await store.read(house.id)).drawings[0].tags;
      const click = (fx, fy) => { const r = img.getBoundingClientRect(); img.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + fx * r.width, clientY: r.top + fy * r.height })); }; const settled = () => waitFor(() => img.complete && img.naturalWidth, 'the sheet');
      try {
        await waitFor(() => /1:\d/.test(about.textContent), 'the sheet'); await settled(); find('section="tags"').open = true; press(await waitFor(() => find('tags-choose'), 'Välj i ritningen')); await waitFor(() => about.textContent === t('drawing.tags.pick'), 'the click asked for');
        for (let fx = 0.05; fx < 0.9 && !find('tags-which="1"'); fx += 0.004) click(fx, 0.45);
        assert.ok(find('tags-which="1"') && about.textContent === t('drawing.tags.pick'), 'one chosen, and more can be'); const [one] = await waitFor(async () => { const l = await tags(); return l[0].only && l; }, 'kept'); assert.equal(one.only.length, 1);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await waitFor(() => /1:\d/.test(about.textContent), 'the sheet with one label'); await settled();
        press(find('tags-all')); assert.deepEqual(await waitFor(async () => { const l = await tags(); return !l[0].only && l; }, 'all again'), [{ cls: 'IFCWALL', paths: ['Name'] }]);
      } finally { form.dispose(); host.remove(); }
    });
    return 'ok';
  }, 240000);
})();
