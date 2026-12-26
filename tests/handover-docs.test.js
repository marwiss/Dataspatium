// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the two documents made for a handover: the description of a model (P-1092, docgen/model-description) and the requirements
 * for a procurement (P-1095, docgen/requirements-doc, data/delivery-plan), with their cards in Kontrollera. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets'); const importer = D.require('io/import');
  const made = [];
  const load = async () => { await D.ensure(['kontrollera']); return D.ensure(['docgen'], () => D.require('docgen/generate')); };
  const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };
  const templateOf = (id) => D.require('docgen/documents').get(id);
  const press = (el) => (el.querySelector('button') || el).click();
  /** A context for a card, with what it downloads. */
  function ctxOf() {
    const files = []; const log = [];
    return { files, log, ui: { button: D.require('ui/basic').button, toast: { show() {} }, dialog: { open: async (o) => { log.push(o.title); return true; } } }, store: { set() {} }, shell: { log: (x) => log.push(x), activate() {} }, services: { files: { safeName: (n, e) => `${n}.${e}`, download: (blob, name) => files.push({ blob, name }) } } };
  }
  const tableAfter = (ast, heading) => { const i = ast.blocks.findIndex((b) => b.type === 'heading' && b.runs.map((r) => r.text).join('') === heading); return i < 0 ? null : ast.blocks.slice(i + 1).find((b) => b.type === 'table'); };

  test('model description P-1092: the parts with their status, what stands in the model and on the drawings, a view of each and the objects revised', async (assert) => {
    const generate = await load(); const text = D.require('tests/fixtures/drawing-house').ifcText({});
    const lamp = /=IFCLIGHTFIXTURE\('([^']{22})',\$,'Lampa 2'/.exec(text)[1];
    // Another kind of part in its place: the same part with a new GlobalId is neither new nor removed (P-1938).
    const now = text.replace("'Balk'", "'Takbalk | ny'").replace(`IFCLIGHTFIXTURE('${lamp}'`, "IFCLAMP('0NyLampa00000000000001'").replace(/ENDSEC;(\s*)END-ISO/, (_m, a) => "#99001=IFCDOCUMENTINFORMATION('A-1','Plan 1','Bygglov',$,$,$,'SHEET','B',$,$,'2026-01-10T10:00:00',$,$,$,$,$,.FINAL.);\nENDSEC;" + a + 'END-ISO');
    const old = await importer.run(new File([text], 'hus.ifc'), { format: 'model' }, null, 'Huset, bygglov'); const house = await importer.run(new File([now], 'hus.ifc'), { format: 'model' }, null, 'Huset'); made.push(old.id, house.id);
    await D.require('data/model-drawings').write(house.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', document: 'A-1', notes: [{ text: 'Ny balk', at: [2, 3] }] }, { kind: 'elevation', side: '-y' }] });
    const doc = await templateOf('builtin-modellbeskrivning'); const { ast, ctx } = await generate.buildAst(doc, house.id, { against: { datasetId: old.id, label: 'Huset, bygglov' } });
    assert.ok(ctx.byggnader === 'Huset' && ctx.tomter === 'Tomten' && /hus\.ifc/.test(ctx.fil), JSON.stringify([ctx.byggnader, ctx.tomter, ctx.fil]));
    const storey = ctx.delar.find((x) => x.namn === 'Plan 1'); const count = Number((await (await datasets.ensureOpen(house.id)).engine.exec("select count(*) from data where kategori = 'byggdel' and vaning = 'Plan 1'"))[0].values[0][0]);
    assert.ok(storey && Number(storey.antal) === count && count > 8 && storey.status.includes(t('modeldesc.nostatus')), JSON.stringify(ctx.delar));
    assert.deepEqual(ctx.ritningar.rader.map((r) => [r.nr, r.revidering, r.status]), [['1', 'B', t('drawing.doc.status.final')], ['2', '', '']], 'the drawings with their documents');
    assert.deepEqual(ctx.bara_pa_ritning.rader.map((r) => r.text), ['Ny balk'], 'what is written only on the drawing');
    const images = ast.blocks.filter((b) => b.type === 'image'); assert.ok(images.length === ctx.vyer.length + 1 && images.length >= 2 && images.every((b) => b.png.byteLength > 500), 'the whole and each part: ' + images.length);
    const revised = tableAfter(ast, t('doc.builtin.modellbeskrivning.body').match(/### ([^\n]+)\n\n\{\{#jamfort/)[1]); assert.equal(revised.columns.length, 6);
    assert.deepEqual(revised.rows.map((r) => r[0]), ['new', 'changed', 'removed'].map((k) => t('modeldesc.change.' + k)), JSON.stringify(revised.rows));
    assert.ok(revised.rows[0][4] === '0NyLampa00000000000001' && revised.rows[1][2] === 'Takbalk | ny' && revised.rows[1][5] && revised.rows[2][4] === lamp, 'by GlobalId, a bar in a name does not break the table: ' + JSON.stringify(revised.rows));
    assert.ok(ctx.luckor.rader.some((x) => x.text.includes(t('modeldesc.gap.document', { n: '1' }).split('1')[0])), 'what the model does not say');
    for (const format of ['docx', 'pdf']) { const out = await generate.generate(doc, house.id, format); assert.ok(out.blob.size > 3000, format); }
    const alone = await generate.buildAst(doc, house.id); assert.ok(!alone.ctx.jamfort && !alone.ctx.andrat.finns, 'no version, no objects revised');
    const table = await datasets.create({ name: 'Tabell', columns: [{ name: 'a', type: 'text' }], rows: [['x']] }); made.push(table.id);
    await assert.throws(() => generate.buildAst(doc, table.id), /IFC/);
    // The card: the versions to compare with, and the document on the computer.
    const ctx2 = ctxOf(); const card = D.require('ui/kinds/handover-cards').descriptionCard(ctx2, house); document.body.append(card.el);
    try {
      const pick = await waitFor(() => card.el.querySelector('[data-description-against]'), 'the versions'); assert.ok(pick.options.some((o) => o.label === 'Huset, bygglov'));
      press(card.el.querySelector('[data-description-make]')); await waitFor(() => ctx2.files.length || card.el.querySelector('.dm-error'), 'the document');
      assert.ok(ctx2.files.length === 1 && /\.docx$/.test(ctx2.files[0].name), card.el.textContent);
    } finally { card.el.remove(); }
    return 'ok';
  }, 240000);

  /** An engine that answers docgen/model-parts from the lines of a file. @param {string[]} lines @param {any[][]} [properties] id, name and value */
  function engineOf(lines, properties = []) {
    const entities = lines.map((l) => /^#(\d+)=(\w+)\((.*)\)$/.exec(l)).map((m) => [Number(m[1]), m[2], m[3]]);
    return { exec: async (sql) => {
      if (/distinct uppsattning/.test(sql)) return [{ values: Array.from(new Set(properties.map((p) => JSON.stringify([p[3] || '', p[1]]))), (x) => JSON.parse(x)) }];
      if (/distinct namn/.test(sql)) return [{ values: Array.from(new Set(properties.map((p) => p[1])), (x) => [x]) }];
      if (/_properties/.test(sql)) return [{ values: properties.filter((p) => sql.includes(`'${p[1].replace(/'/g, "''")}'`) && (!/uppsattning/.test(sql) || sql.includes(`= '${p[3] || ''}'`))).map((p) => [p[0], p[2]]) }];
      return [{ values: entities.filter((e) => sql.includes(`'${e[1]}'`)) }];
    } };
  }
  test('model description P-1143: storeys of one name in two buildings are two parts, with their buildings\' names', async (assert) => {
    await load(); const parts = D.require('docgen/model-parts');
    const lines = ["#1=IFCBUILDING('a',$,'Hus A',$,$,$,$,$,.ELEMENT.,$,$,$)", "#2=IFCBUILDING('b',$,'Hus B',$,$,$,$,$,.ELEMENT.,$,$,$)", "#3=IFCBUILDINGSTOREY('c',$,'Plan 1',$,$,$,$,$,.ELEMENT.,0.)", "#4=IFCBUILDINGSTOREY('d',$,'Plan 1',$,$,$,$,$,.ELEMENT.,1.5)", "#5=IFCBUILDINGSTOREY('e',$,'Plan 2',$,$,$,$,$,.ELEMENT.,3.)",
      "#6=IFCRELAGGREGATES('f',$,$,$,#1,(#3,#5))", "#7=IFCRELAGGREGATES('g',$,$,$,#2,(#4))", "#8=IFCRELCONTAINEDINSPATIALSTRUCTURE('h',$,$,$,(#20,#21),#3)", "#9=IFCRELCONTAINEDINSPATIALSTRUCTURE('i',$,$,$,(#22),#4)", "#10=IFCRELAGGREGATES('j',$,$,$,#22,(#23,#24))", "#11=IFCRELAGGREGATES('k',$,$,$,#5,(#25))"];
    const facts = { storeys: [{ id: 3, name: 'Plan 1', elevation: 0 }, { id: 4, name: 'Plan 1', elevation: 1.5 }, { id: 5, name: 'Plan 2', elevation: 3 }] };
    const things = [[20, 'Plan 1'], [21, 'Plan 1'], [22, 'Plan 1'], [23, 'Plan 1'], [25, 'Plan 2'], [26, '']].map(([id, storey]) => ({ id, storey }));
    const got = await parts.read(engineOf(lines), facts, things);
    assert.deepEqual(got.parts.map((p) => [p.name, p.elevation, p.list.map((e) => e.id).join()]), [['Plan 1, Hus A', 0, '20,21'], ['Plan 2, Hus A', 3, '25'], ['Plan 1, Hus B', 1.5, '22,23'], ['', null, '26']], 'a part of an assembly and a room lie in the storey too');
    const one = await parts.read(engineOf(lines.filter((l) => !/^#(2|4|7|9)=/.test(l))), { storeys: facts.storeys.slice(0, 1).concat(facts.storeys.slice(2)) }, things.slice(0, 2).concat({ id: 30, storey: 'Källare' }));
    assert.deepEqual(one.parts.map((p) => [p.name, p.list.length]), [['Plan 1', 2], ['Plan 2', 0], ['Källare', 1]], 'one building is not named, an empty storey is a part, and a storey only the table names is kept');
    const twins = await parts.read(engineOf(lines.map((l) => l.replace('Hus B', 'Hus A'))), facts, things);
    assert.deepEqual(twins.parts.slice(0, 3).map((p) => p.name), ['Plan 1, Hus A', 'Plan 2, Hus A', 'Plan 1, Hus A (2)'], 'what is still alike has a number');
    return 'ok';
  });
  test('model description P-1144: the parts of a bridge, and the cases with what they concern', async (assert) => {
    await load(); const parts = D.require('docgen/model-parts');
    assert.deepEqual(['Ärendenummer', 'Ärende-nr', 'CaseNumber', 'Case No.', 'Diarienummer', 'Serienummer', 'Ärende', 'Case'].map(parts.isCase), [true, true, true, true, true, false, false, false]);
    const lines = ["#1=IFCBRIDGE('a',$,'Bron',$,$,$,$,$,.ELEMENT.,.GIRDER.)", "#2=IFCBRIDGEPART('b',$,'\\X2\\00D6\\X0\\verbyggnad',$,$,$,$,$,.ELEMENT.,.LONGITUDINAL.,.DECK.)".replace('\\X2\\00D6\\X0\\', 'Ö'), "#3=IFCBRIDGEPART('c',$,$,$,$,$,$,$,.ELEMENT.,.VERTICAL.,.ABUTMENT.)", "#4=IFCRELAGGREGATES('d',$,$,$,#1,(#2,#3))",
      "#5=IFCRELCONTAINEDINSPATIALSTRUCTURE('e',$,$,$,(#20),#2)", "#6=IFCRELCONTAINEDINSPATIALSTRUCTURE('f',$,$,$,(#21,#22),#3)", "#7=IFCRELCONTAINEDINSPATIALSTRUCTURE('g',$,$,$,(#23),#1)",
      "#8=IFCPROJECTORDER('h',$,'Byt lager',$,$,'2026-7',$,$,$)", "#9=IFCRELASSIGNSTOCONTROL('i',$,$,$,(#3),$,#8)", "#10=IFCPERMIT('j',$,'Bygglov',$,$,'B 10',$,$,$)"];
    const things = [[20, 'Överbyggnad'], [21, ''], [22, ''], [23, '']].map(([id, storey]) => ({ id, storey }));
    const got = await parts.read(engineOf(lines, [[20, 'Ärendenummer', '2026-7; 2026-12'], [23, 'Serienummer', '5']]), { storeys: [], facilities: [] }, things); const word = D.require('ui/thing-words').classWord('IfcBridgePart');
    const stand = word.charAt(0).toUpperCase() + word.slice(1) + ' (ABUTMENT)';
    assert.deepEqual(got.parts.map((p) => [p.name, p.list.length]), [['Bron', 1], ['Överbyggnad', 1], [stand, 2]], 'the bridge for what lies in no part of it, and a part without a name by its kind');
    assert.deepEqual(got.facilities, ['Bron']);
    assert.deepEqual(got.cases.map((c) => [c.number, c.name, c.list.map((e) => e.id).join(), c.parts.join()]), [['2026-7', 'Byt lager', '20,21,22', 'Överbyggnad,' + stand], ['2026-12', '', '20', 'Överbyggnad'], ['B 10', 'Bygglov', '', '']], 'one on a part concerns what lies in it');
    return 'ok';
  });
  test('model description P-1344: the property the person has chosen holds the case numbers, by its set and name', async (assert) => {
    await load(); const parts = D.require('docgen/model-parts'); const things = [20, 21, 22].map((id) => ({ id, storey: '' }));
    const engine = engineOf([], [[20, "Trv's ref", 'T-1', 'Projekt'], [21, "Trv's ref", 'X', 'Annat'], [22, 'Ärendenummer', '7', 'Projekt'], [21, 'Färg', 'Röd', 'Projekt']]);
    const found = await parts.propertiesOf(engine); assert.ok(found.known && found.others.length === 3 && !found.others.some((x) => x.name === 'Ärendenummer'), JSON.stringify(found));
    assert.equal((await parts.propertiesOf(engineOf([], [[21, 'Färg', 'Röd', 'Projekt']]))).known, false);
    const says = async (chosen) => (await parts.read(engine, {}, things, chosen)).cases.map((c) => [c.number, c.list.map((e) => e.id).join()]);
    assert.deepEqual([await says(null), await says({ set: 'Projekt', name: "Trv's ref" })], [[['7', '22']], [['T-1', '20']]], 'only the set chosen, and the choice goes before the names known');
    return 'ok';
  });
  test('model description P-1344: the card asks when no name is known, keeps the choice with the model, and the document follows it', async (assert) => {
    const generate = await load(); const text = D.require('tests/fixtures/drawing-house').ifcText({}); const beam = /(#\d+)=IFCBEAM\(/.exec(text)[1];
    const more = ["#99007=IFCPROPERTYSINGLEVALUE('Uppdragsref',$,IFCLABEL('U-17'),$);", "#99008=IFCPROPERTYSET('0Arende000000000000008',$,'Projekt',$,(#99007));", `#99009=IFCRELDEFINESBYPROPERTIES('0Arende000000000000009',$,$,$,(${beam}),#99008);`];
    const house = await importer.run(new File([text.replace(/ENDSEC;(\s*)END-ISO/, (_m, a) => more.join('\n') + '\nENDSEC;' + a + 'END-ISO')], 'ref.ifc'), { format: 'model' }, null, 'Refhuset'); made.push(house.id);
    const doc = await templateOf('builtin-modellbeskrivning'); assert.ok(!(await generate.buildAst(doc, house.id)).ctx.arenden.finns, 'no case is guessed');
    const kept = async () => (await datasets.ensureOpen(house.id)).meta.caseProperty;
    const openCard = () => { const c = D.require('ui/kinds/handover-cards').descriptionCard(ctxOf(), house); document.body.append(c.el); return c.el; };
    const pick = (el) => el.querySelector('[data-description-case]'); const cards = [openCard()];
    try {
      const sel = await waitFor(() => pick(cards[0]), 'the properties'); const at = sel.options.find((o) => o.label === 'Uppdragsref (Projekt)'); assert.ok(at && sel.value === '', JSON.stringify(sel.options));
      sel.value = at.value; sel.dispatchEvent(new Event('change')); await waitFor(async () => ((await kept()) || {}).name === 'Uppdragsref', 'the choice kept');
      const { ctx } = await generate.buildAst(doc, house.id); assert.deepEqual(ctx.arenden.rader.map((x) => [x.nr, x.antal]), [['U-17', '1']]); assert.ok(ctx._images.some((x) => x.caption === t('modeldesc.case', { number: 'U-17' })), 'with its view');
      cards.push(openCard()); const again = await waitFor(() => pick(cards[1]), 'the card again'); assert.equal(again.value, at.value, 'it is remembered');
      again.value = ''; again.dispatchEvent(new Event('change')); await waitFor(async () => !(await kept()), 'the choice taken back');
      assert.ok(!(await generate.buildAst(doc, house.id)).ctx.arenden.finns);
    } finally { for (const el of cards) el.remove(); }
    return 'ok';
  }, 240000);
  test('model description P-1144: a kept view is drawn from its camera with its section', async (assert) => {
    const axo = await D.ensure(['kontrollera'], () => D.require('viz/model-axo')); const p = ([x, y, z]) => ({ x, y, z });
    // Two upright squares seen along +Y: a near one of 2 × 2 m at y = 0 and a large one behind it at y = 5, and a floor the eye stands over.
    const square = (x0, x1, y, z0, z1) => [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]]; const floor = [[-20, -20, -1.5], [20, -20, -1.5], [20, 20, -1.5], [-20, 20, -1.5]];
    const all = [square(-1, 1, 0, -1, 1), square(-10, 10, 5, -10, 10), floor]; const batches = all.map((q) => ({ positions: Float32Array.from(q.flat()), index: Uint32Array.from([0, 1, 2, 0, 2, 3]) }));
    const meshes = { batches, byElement: new Map(all.map((_q, i) => [i + 1, [i, 0, 6]])) }; const same = (x, y, z) => [x, y, z];
    const camera = { perspective_camera: { camera_view_point: p([0, -4, 0]), camera_direction: p([0, 1, 0]), camera_up_vector: p([0, 0, 1]), field_of_view: 90 } };
    const red = new Map([[1, [248, 0, 0]], [3, [0, 0, 248]]]); const kindAt = (o, x, y) => { const i = (y * o.width + x) * 4; const [r, , b] = o.data.slice(i, i + 3); return r > b + 60 ? 'near' : b > r + 60 ? 'floor' : r === 255 ? 'none' : 'back'; };
    const seen = await axo.raster(meshes, [1, 2, 3], same, axo.axesOfView(camera), 80, 40, red);
    // 90° over 40 pixels: 8 m high at 4 m, so the near square is 10 pixels across; the floor fills the lower part to its horizon behind the wall.
    assert.deepEqual([[40, 20], [40, 17], [40, 12], [30, 20], [40, 38], [4, 37]].map(([x, y]) => kindAt(seen, x, y)), ['near', 'near', 'back', 'back', 'floor', 'floor'], 'the near one before the far one, and the floor though it goes behind the eye');
    const cut = await axo.raster(meshes, [1, 2, 3], same, axo.axesOfView({ ...camera, clipping_planes: [{ location: p([0, 1, 0]), direction: p([0, -1, 0]) }] }), 80, 40, red);
    assert.equal(kindAt(cut, 40, 20), 'back', 'the section takes the near one away'); assert.deepEqual([Array.from(seen.drawn), Array.from(cut.drawn)], [[1, 2, 3], [2, 3]], 'the elements that show');
    const flat = await axo.raster(meshes, [1, 2], same, axo.axesOfView({ orthogonal_camera: { ...camera.perspective_camera, view_to_world_scale: 4 } }), 80, 40, red);
    assert.deepEqual([[40, 12], [31, 20], [29, 20]].map(([x, y]) => kindAt(flat, x, y)), ['near', 'near', 'back'], '4 m high: 10 pixels a metre');
    assert.equal(await axo.raster(meshes, [1, 2], same, axo.axesOfView({ perspective_camera: { ...camera.perspective_camera, camera_direction: p([0, -1, 0]) } }), 80, 40), null, 'nothing before the eye');
    assert.equal(axo.axesOfView({ perspective_camera: { camera_view_point: p([0, 0, 0]) } }), null);
    return 'ok';
  });
  test('model description P-1343: what a kept view\'s section cuts is filled, hollow where the body is, in the element\'s colour', async (assert) => {
    const axo = await D.ensure(['kontrollera'], () => D.require('viz/model-axo')); const p = ([x, y, z]) => ({ x, y, z }); const same = (x, y, z) => [x, y, z];
    const corners = (r, y0, y1) => [[-r, y0, -r], [r, y0, -r], [r, y1, -r], [-r, y1, -r], [-r, y0, r], [r, y0, r], [r, y1, r], [-r, y1, r]]; const faces = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
    // A block 2 m wide with a hollow 1 m wide in it, one body, and a small block far behind the eye.
    const body = { positions: Float32Array.from(corners(1, -1, 1).concat(corners(0.5, -0.9, 0.9)).flat()), index: Uint32Array.from(faces.concat(faces.map((i) => i + 8))) }; const far = { positions: Float32Array.from(corners(1, -40, -39).flat()), index: Uint32Array.from(faces) };
    const meshes = { batches: [body, far], byElement: new Map([[1, [0, 0, 72]], [2, [1, 0, 36]]]) }; const plane = { location: p([0, 0, 0]), direction: p([0, -1, 0]) };
    const camera = { camera_view_point: p([0, -4, 0]), camera_direction: p([0, 1, 0]), camera_up_vector: p([0, 0, 1]), field_of_view: 90 }; const tone = (o, x, y) => o.data[(y * o.width + x) * 4]; const blue = (o, x, y) => o.data[(y * o.width + x) * 4 + 2];
    const draw = (vp, o, colours) => axo.raster(meshes, [1, 2], same, axo.axesOfView(vp, o), 160, 80, colours);
    // 90 degrees over 80 pixels, the cut 4 m away: 10 pixels a metre from the middle, 80 | 40.
    const cut = await draw({ perspective_camera: camera, clipping_planes: [plane] }); assert.deepEqual([tone(cut, 87, 40), tone(cut, 73, 40), tone(cut, 80, 47), tone(cut, 92, 40)], [132, 132, 132, 255], 'the cut face all round, and nothing outside'); assert.ok(tone(cut, 80, 40) > 160 && tone(cut, 80, 40) < 255, 'the hollow is open to its back: ' + tone(cut, 80, 40));
    const open = await draw({ perspective_camera: camera, clipping_planes: [plane] }, { caps: false }); assert.ok(tone(open, 87, 40) !== 132, 'not when the view leaves them open');
    // What only asks for room is cut and never filled (P-2573).
    const free = axo.axesOfView({ perspective_camera: camera, clipping_planes: [plane] }); free.lens.bare = new Set([1]); const asked = await axo.raster(meshes, [1, 2], same, free, 160, 80); assert.ok(tone(asked, 87, 40) !== 132 && tone(asked, 87, 40) < 255, 'a space kept free is open to its back: ' + tone(asked, 87, 40));
    const red = await draw({ perspective_camera: camera, clipping_planes: [plane] }, {}, new Map([[1, [248, 0, 0]]])); assert.deepEqual([tone(red, 87, 40), blue(red, 87, 40)], [132, 0], 'in its colour');
    const flat = await draw({ orthogonal_camera: { ...camera, view_to_world_scale: 8 }, clipping_planes: [plane] }); assert.deepEqual([tone(flat, 87, 40), tone(flat, 92, 40)], [132, 255], 'without perspective too');
    // A box of planes: what one fills, another takes away; and seen askew the face lies where the plane does.
    const half = await draw({ perspective_camera: camera, clipping_planes: [plane, { location: p([0, 0, 0]), direction: p([1, 0, 0]) }] }); assert.deepEqual([tone(half, 73, 40), tone(half, 87, 40)], [132, 255], 'the other half is gone');
    // A wall in layers is one part a layer, each without its face towards the next: filled as one.
    const layers = [[-1, 0, [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]], [0, 1, faces.slice(0, 30)]].map(([x0, x1, index]) => ({ positions: Float32Array.from([[x0, -1, -1], [x1, -1, -1], [x1, 1, -1], [x0, 1, -1], [x0, -1, 1], [x1, -1, 1], [x1, 1, 1], [x0, 1, 1]].flat()), index: Uint32Array.from(index) }));
    const wall = await axo.raster({ batches: layers, byElement: new Map([[1, [0, 0, 30, 1, 0, 30]]]) }, [1], same, axo.axesOfView({ perspective_camera: camera, clipping_planes: [plane] }), 160, 80); assert.deepEqual([tone(wall, 73, 40), tone(wall, 80, 40), tone(wall, 87, 40)], [132, 132, 132], 'both layers');
    const askew = await draw({ perspective_camera: { ...camera, camera_view_point: p([-3, -3, 0]), camera_direction: p([1, 1, 0]) }, clipping_planes: [plane] }); const row = Array.from({ length: 160 }, (_x, i) => tone(askew, i, 40)); assert.ok(row.filter((v) => v === 132).length >= 4 && row.indexOf(132) > 69 && row.lastIndexOf(132) < 88, JSON.stringify(row.slice(68, 90)));
    return 'ok';
  });
  test('model description P-1343: the kept views are drawn in their colours with the linked models, and the words of the colours stand below', async (assert) => {
    const generate = await load(); const text = D.require('tests/fixtures/drawing-house').ifcText({}); const f = D.require('tests/fixtures/small-ifc').start({ name: 'bod.ifc' });
    f.contain(f.storeys[0], [f.add(`IFCBUILDINGELEMENTPROXY('${f.G()}',$,'Bod',$,$,#${f.place(13.5, 4)},#${f.box(3, 3, 2.5)},$,$)`)]);
    const house = await importer.run(new File([text], 'farg.ifc'), { format: 'model' }, null, 'Färghuset'); const shed = await importer.run(f.file(), { format: 'model' }, null, 'Bodmodellen'); made.push(house.id, shed.id); await D.require('data/model-links').write(house.id, [shed.id]);
    const at = (x, y, z) => ({ x, y, z }); const viewpoint = { perspective_camera: { camera_view_point: at(6, -18, 12), camera_direction: at(0, 0.8, -0.45), camera_up_vector: at(0, 0.45, 0.8), field_of_view: 50 }, clipping_planes: [{ location: at(0, 0, 1.5), direction: at(0, 0, 1) }] };
    const view = (name, more) => Object.assign({ name, viewpoint, hidden: [], colorBy: '' }, more); const views = [view('Grå', { hidden: [shed.id] }), view('Med boden'), view('Per klass', { colorBy: 'class' }), view('Per fil', { colorBy: 'file' }), view('Ärenden', { colorBy: 'issues', hidden: [shed.id] })];
    const walls = (await (await datasets.ensureOpen(house.id)).engine.exec("select guid from data where typ like 'IfcWall%'"))[0].values.map((r) => ({ ifc_guid: String(r[0]) })); views.push(view('Utan väggar', { hidden: [shed.id], visibility: { default_visibility: true, exceptions: walls } }));
    await datasets.updateMeta(house.id, { savedViews: views }, { quiet: true });
    const doc = await templateOf('builtin-modellbeskrivning'); const { ast, ctx } = await generate.buildAst(doc, house.id); const rows = ctx.sparade_vyer.rader;
    assert.deepEqual(rows.map((r) => !!r.farger), [false, false, true, true, false, false], JSON.stringify(rows.map((r) => r.farger)));
    assert.ok(rows[2].farger.startsWith(t('modeldesc.colour.class')) && /1 IfcWall \(5\)/.test(rows[2].farger), rows[2].farger); assert.ok(!/IfcBuilding\b|IfcSpace|IfcRoof|IfcBeam/.test(rows[2].farger), 'only what is drawn is explained, not what the section takes away: ' + rows[2].farger); assert.ok(rows[3].farger.includes('Färghuset') && /2 Bodmodellen \(1\)/.test(rows[3].farger), rows[3].farger);
    const rest = /Övriga \((\d+) värden?\) \((\d+)\)/.exec(rows[2].farger); assert.ok(!rest || Number(rest[1]) <= Number(rest[2]), 'no value without an element that shows: ' + rows[2].farger);
    assert.ok(JSON.stringify(ast, (k, v) => (k === 'png' ? undefined : v)).includes('Bodmodellen (1)'), 'below the picture');
    /** The share of a view's picture that has a colour, and that is not paper. */
    const shares = async (name) => { const bitmap = await createImageBitmap(new Blob([ctx._images.find((x) => x.caption === name).png], { type: 'image/png' })); const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height; const g = c.getContext('2d'); g.drawImage(bitmap, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let tinted = 0; let drawn = 0; for (let i = 0; i < d.length; i += 4) { if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 24) tinted++; if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) drawn++; } return [tinted, drawn].map((n) => (n * 4) / d.length); };
    const grey = await shares('Grå'); const shedToo = await shares('Med boden'); const classes = await shares('Per klass'); const issues = await shares('Ärenden'); const bare = await shares('Utan väggar'); assert.ok(bare[1] > 0 && bare[1] < grey[1] - 0.005, 'the walls a view hides are not in its picture (P-2550): ' + JSON.stringify([grey, bare]));
    assert.ok(grey[0] === 0 && shedToo[0] === 0 && issues[0] === 0 && classes[0] > 0.02, 'grey without colours: ' + JSON.stringify([grey, shedToo, classes, issues])); assert.ok(shedToo[1] > grey[1] + 0.005, 'the linked model is drawn where it is shown: ' + JSON.stringify([grey, shedToo]));
    await datasets.updateMeta(house.id, { savedViews: views.slice(1, 2) }, { quiet: true }); await D.require('data/model-links').write(house.id, []);
    const { ctx: without } = await generate.buildAst(doc, house.id); assert.ok(without._images.find((x) => x.caption === 'Med boden').png.byteLength !== ctx._images.find((x) => x.caption === 'Med boden').png.byteLength, 'a link taken away is drawn anew');
    return 'ok';
  }, 240000);
  test('model description P-1143, P-1144: the document of a model with two buildings, a case and kept views', async (assert) => {
    const generate = await load(); const text = D.require('tests/fixtures/drawing-house').ifcText({}); const lamp = /=IFCLIGHTFIXTURE\('[^']{22}',\$,'Lampa 2',\$,\$,(#\d+),(#\d+)/.exec(text); const site = /(#\d+)=IFCSITE\(/.exec(text)[1]; const beam = /(#\d+)=IFCBEAM\(/.exec(text)[1];
    const more = ["#99001=IFCBUILDING('0TvaHus000000000000001',$,'G\\X2\\00E5\\X0\\rdshuset',$,$,$,$,$,.ELEMENT.,$,$,$);", "#99002=IFCBUILDINGSTOREY('0TvaHus000000000000002',$,'Plan 1',$,$,$,$,$,.ELEMENT.,0.4);", `#99003=IFCRELAGGREGATES('0TvaHus000000000000003',$,$,$,${site},(#99001));`, "#99004=IFCRELAGGREGATES('0TvaHus000000000000004',$,$,$,#99001,(#99002));",
      `#99005=IFCLIGHTFIXTURE('0TvaHus000000000000005',$,'Lampa 3',$,$,${lamp[1]},${lamp[2]},'L3',.NOTDEFINED.);`, "#99006=IFCRELCONTAINEDINSPATIALSTRUCTURE('0TvaHus000000000000006',$,$,$,(#99005),#99002);",
      "#99007=IFCPROPERTYSINGLEVALUE('\\X2\\00C4\\X0\\rendenummer',$,IFCIDENTIFIER('2026-0042'),$);", "#99008=IFCPROPERTYSET('0TvaHus000000000000008',$,'Projekt',$,(#99007));", `#99009=IFCRELDEFINESBYPROPERTIES('0TvaHus000000000000009',$,$,$,(${beam},#99005),#99008);`];
    const two = await importer.run(new File([text.replace(/ENDSEC;(\s*)END-ISO/, (_m, a) => more.join('\n') + '\nENDSEC;' + a + 'END-ISO')], 'gard.ifc'), { format: 'model' }, null, 'Gården'); made.push(two.id);
    const at = (x, y, z) => ({ x, y, z });
    await datasets.updateMeta(two.id, { savedViews: [{ name: 'Från | sydväst', savedAt: '2026-12-20T10:00:00.000Z', viewpoint: { perspective_camera: { camera_view_point: at(-8, -10, 8), camera_direction: at(0.65, 0.65, -0.35), camera_up_vector: at(0.25, 0.25, 0.94), field_of_view: 45 } } }] }, { quiet: true });
    const doc = await templateOf('builtin-modellbeskrivning'); const { ast, ctx } = await generate.buildAst(doc, two.id);
    const names = ctx.delar.map((x) => x.namn); assert.ok(names.includes('Plan 1, Huset') && names.includes('Plan 1, Gårdshuset') && !names.includes('Plan 1'), JSON.stringify(names));
    const own = ctx.delar.find((x) => x.namn === 'Plan 1, Gårdshuset'); assert.deepEqual([own.antal, own.hojd], ['1', D.require('ui/i18n').formatNumber(0.4)]);
    assert.deepEqual(ctx.arenden.rader.map((x) => [x.nr, x.antal, x.delar]), [['2026-0042', '2', 'Plan 1, Huset, Plan 1, Gårdshuset']]);
    const cases = tableAfter(ast, t('doc.builtin.modellbeskrivning.body').match(/### ([^\n]+)\n\n\|[^\n]+\n\|[-|]+\n\{\{#arenden/)[1]); assert.ok(cases && cases.rows.length === 1 && cases.columns.length === 6, JSON.stringify(cases && cases.columns));
    const captions = ctx._images.map((x) => x.caption); assert.ok(captions.includes(t('modeldesc.case', { number: '2026-0042' })) && captions.includes('Från | sydväst') && captions.includes('Plan 1, Gårdshuset'), JSON.stringify(captions));
    // P-1342: how many of the kept views have no picture: those past the twelfth and one whose camera cannot be used.
    assert.equal(ctx.sparade_utan, '', 'the one kept view has its picture');
    const one = (await datasets.get(two.id)).savedViews[0]; await datasets.updateMeta(two.id, { savedViews: Array.from({ length: 14 }, (_x, i) => Object.assign({}, one, { name: 'Vy ' + (i + 1) }, i === 3 ? { viewpoint: {} } : {})) }, { quiet: true });
    const fourteen = await generate.buildAst(doc, two.id); assert.ok(fourteen.ctx.sparade_vyer.rader.length === 14 && fourteen.ctx.sparade_vyer.rader.filter((x) => x.bild).length === 11, 'every view is named');
    assert.ok(fourteen.ctx.sparade_utan.includes('3') && JSON.stringify(fourteen.ast, (k, v) => (k === 'png' ? undefined : v)).includes(t('modeldesc.savedwithout', { n: 3 })), 'and the document counts those without a picture: ' + fourteen.ctx.sparade_utan);
    assert.equal(ctx.sparade_vyer.rader.length, 1); assert.ok(ctx.sparade_vyer.rader[0].bild && ctx.sparade_vyer.rader[0].dag === '2026-12-20', 'the kept view with its day');
    return 'ok';
  }, 240000);

  test('requirements document P-1095: what, when, in which format and how it is checked, from a delivery plan, an IDS file and a matrix', async (assert) => {
    const generate = await load(); const plan = D.require('data/delivery-plan'); const v = (x) => `<ids:simpleValue>${x}</ids:simpleValue>`;
    const ids = await importer.run(new File([`<?xml version="1.0"?><ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS"><ids:info><ids:title>Brandkrav</ids:title><ids:version>2</ids:version><ids:author>krav@example.org</ids:author><ids:date>2026-12-01</ids:date><ids:purpose>Brand</ids:purpose><ids:milestone>Bygghandling</ids:milestone></ids:info><ids:specifications>
      <ids:specification name="Väggar | brand" ifcVersion="IFC4 IFC4X3_ADD2"><ids:applicability minOccurs="1"><ids:entity><ids:name>${v('IFCWALL')}</ids:name></ids:entity></ids:applicability><ids:requirements><ids:property cardinality="required"><ids:propertySet>${v('Pset_WallCommon')}</ids:propertySet><ids:baseName>${v('FireRating')}</ids:baseName></ids:property></ids:requirements></ids:specification>
      </ids:specifications></ids:ids>`], 'brand.ids'), { format: 'ids' }, null, 'Brandkrav'); made.push(ids.id);
    const [one] = (await plan.read(ids.id)).deliveries;
    assert.deepEqual([one.skede, one.datum, one.leverantor, one.mottagare, one.ids_fil], ['Bygghandling', '', '', 'krav@example.org', 'brand.ids'], 'an IDS file says no date and nobody to deliver'); assert.ok(/IFC4X3_ADD2/.test(one.format), one.format);
    const rows = [['Modell A', 'Hus', 'Bygghandling', '2027-03-01', 'IFC4', 'Arkitekten', 'Beställaren', 'Brand.ids', ''], ['Ritningar', '', 'Bygghandling', null, 'PDF/A', 'Arkitekten', 'Beställaren', '', 'Granskas av beställaren'], ['Modell K', '', '', '2027-04-01', null, '', 'Beställaren', 'saknas.ids', ''], [null, null, null, null, null, null, null, null, null]];
    const table = await datasets.create({ name: 'Leveranser', columns: plan.tableOf([]).columns, rows }); made.push(table.id);
    const got = await plan.read(table.id); assert.ok(got.kind === 'plan' && got.deliveries.length === 3, JSON.stringify(got.deliveries));
    const { missing } = await plan.idsOf(got.deliveries); assert.deepEqual(plan.gapsOf(got.deliveries, missing).map((g) => [g.code, g.rows]), [['datum', [2]], ['format', [3]], ['leverantor', [3]], ['fil', [3]]]);
    const doc = await templateOf('builtin-kravdokument'); const { ast, ctx } = await generate.buildAst(doc, table.id);
    const tables = ast.blocks.filter((b) => b.type === 'table'); assert.deepEqual(tables[0].rows.map((r) => [r[1], r[4], r[5]]), [['Modell A', '2027-03-01', 'IFC4'], ['Ritningar', t('reqdoc.unsaid'), 'PDF/A'], ['Modell K', '2027-04-01', t('reqdoc.unsaid')]]);
    assert.deepEqual(tables[1].rows.map((r) => r[2]), [t('reqdoc.check.ids', { files: 'Brand.ids' }), 'Granskas av beställaren', t('reqdoc.check.ids', { files: 'saknas.ids' })]);
    const file = ctx.filer.rader; assert.ok(file.length === 1 && file[0].specifikationer.length === 1 && /FireRating/.test(file[0].specifikationer[0].krav) && file[0].version === '2', JSON.stringify(file));
    const words = JSON.stringify(ast); assert.ok(words.includes('Väggar | brand') && !words.includes('krav@example.org'), 'the file\'s words; an address left out until it is reviewed');
    assert.ok(ctx.luckor.rader.length === 5, 'what the plan does not say, the geometry too: ' + JSON.stringify(ctx.luckor.rader));
    for (const format of ['docx', 'pdf']) assert.ok((await generate.generate(doc, table.id, format)).blob.size > 2000, format);
    await assert.throws(() => generate.buildAst(doc, made[0]), /leverans, datum, format/);
    // A matrix: a delivery per stage and party, with the need itself.
    const names = ['element', 'skede', 'syfte', 'leverantor', 'mottagare', 'lod', 'egenskap', 'ids_fil']; const matrix = await datasets.create({ name: 'Matris', columns: names.map((name) => ({ name, type: 'text' })), rows: [['Vägg', 'Bygglov', 'Brand', 'A', 'B', '200', 'Pset_WallCommon.FireRating', 'brand.ids'], ['Dörr', 'Bygglov', 'Brand', 'A', 'B', '', '', ''], ['Vägg', 'Förvaltning', 'Drift', 'A', 'B', '', '', '']] }); made.push(matrix.id);
    const of = await generate.buildAst(doc, matrix.id); assert.deepEqual([of.ctx.leveranser.map((x) => [x.skede, x.innehall]), of.ctx.behov.rader.length], [[['Bygglov', 'Vägg; Dörr'], ['Förvaltning', 'Vägg']], 3]); assert.ok(of.ctx.behov.rader[0].geometri.includes('200'));
    // The card: what is missing, the document after the review, and a delivery plan begun.
    const ctx2 = ctxOf(); const card = D.require('ui/kinds/handover-cards').requirementsCard(ctx2, ids); document.body.append(card.el); const before = new Set((await datasets.list()).map((d) => d.id));
    try {
      await waitFor(() => card.el.querySelector('[data-requirements-gap]') && card.el.querySelector('[data-delivery-plan-save]'), 'the card');
      press(card.el.querySelector('[data-requirements-make]')); await waitFor(() => ctx2.files.length || card.el.querySelector('.dm-error'), 'the document');
      assert.ok(ctx2.files.length === 1 && ctx2.log.includes(t('review.title')), 'the document passes the review: ' + card.el.textContent);
      press(card.el.querySelector('[data-delivery-plan-save]')); const saved = await waitFor(async () => (await datasets.list()).find((d) => !before.has(d.id)), 'the delivery plan'); made.push(saved.id);
      assert.equal(await plan.kindOf(saved), 'plan');
    } finally { card.el.remove(); }
    return 'ok';
  }, 120000);

  test('handover documents P-1142: the texts and names are cleaned on every way out, by the safe default or by what the person chose', async (assert) => {
    const generate = await load(); await D.ensure(['share']); const texts = D.require('data/handover-texts'); const plan = D.require('data/delivery-plan'); const review = D.require('ui/share/review');
    const names = D.require('data/party-names');
    assert.deepEqual(names.split(['Anna Andersson, Bygg AB', 'Beställaren', 'Region Dalarna', 'Arkitektkontoret AB', 'Lars-Erik af Ek (lars@example.org)', 'Trafikverket Region Mitt']), { people: ['Anna Andersson', 'Lars-Erik af Ek'], unsure: [] });
    assert.deepEqual(names.split(['Projektledare Eva Ek', 'Teknisk Förvaltare', 'Ansvarig arkitekt: Karin Berg och Nils Dahl', 'BIM-samordnare Eva', 'Åsa Lind Projektledare', 'Ek, Olof', 'E. Holm']).people, ['Eva Ek', 'Karin Berg', 'Nils Dahl', 'Eva', 'Åsa Lind', 'Ek, Olof', 'E. Holm'], 'the name without the role');
    assert.deepEqual(names.split(['Nordbo Sverige', 'WSP Mark', 'Nordbo Fastigheter', 'Berg & Dahl', 'Nordic Timber Group', 'Drift och Underhåll', 'Nordbo']), { people: [], unsure: [] }, 'companies and departments are no people');
    assert.deepEqual(names.split(['Nordbo Lindholm']), { people: [], unsure: ['Nordbo Lindholm'] }, 'and what can be either is said to be so');
    const someone = t('review.issue.someone'); const doc = await templateOf('builtin-kravdokument');
    const rows = [['Modell [A] | 1', 'Frågor till Anna Andersson eller anna_a@example.org', 'Bygghandling', '2027-03-01', 'IFC4', 'Anna Andersson', 'Beställaren', '', 'Granskas av Karin Ek']];
    const table = await datasets.create({ name: 'Leveranser Anna Andersson', columns: plan.tableOf([]).columns, rows }); made.push(table.id);
    // Without a choice (a flow, a command, a preview): the safe default.
    const plainOf = async (options) => { const x = await generate.generate(doc, table.id, 'html', options); const el = new DOMParser().parseFromString(await x.blob.text(), 'text/html').body; return { text: el.textContent, name: x.filename }; };
    const safe = await plainOf({ filename: 'Krav Anna Andersson' });
    assert.ok(!/Anna Andersson|anna_a|example\.org/.test(safe.text + safe.name) && safe.text.includes(someone) && safe.text.includes('[***]') && safe.text.includes('Beställaren') && safe.text.includes('Modell [A] | 1'), safe.name + safe.text);
    assert.ok(safe.text.includes('Karin Ek'), 'a name in a running text is not recognised by itself');
    // One document per value: neither the names of the files nor the manifest has it.
    const batch = await generate.batch(doc, table.id, { groupColumn: 'leverantor', format: 'html' }); const inside = await D.require('platform/storage/zip').readZip(new Uint8Array(await batch.blob.arrayBuffer()));
    assert.ok(batch.count === 1 && !/Anna Andersson/.test(Object.keys(inside).join() + new TextDecoder().decode(inside['manifest.json'])), Object.keys(inside).join());
    // The review: what is found, the names the person writes, and what is kept.
    const answer = (act) => ({ ui: { dialog: { open: async (o) => { act(o.body); return true; } } } }); const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change')); };
    const chosen = await review.handover(answer((b) => { assert.ok(/Anna Andersson/.test(b.querySelector('[data-review-document-people]').getAttribute('label')) && b.querySelector('[data-review-document-texts]'), b.outerHTML); set(b.querySelector('[data-review-document-parties]'), 'unnamed'); b.querySelector('[data-review-document-more]').value = 'Karin Ek'; }), doc, table.id);
    const out = await plainOf(chosen); assert.ok(!/Karin Ek|Anna Andersson|Beställaren|example\.org/.test(out.text), out.text);
    const kept = await plainOf(await review.handover(answer((b) => { set(b.querySelector('[data-review-document-people]'), 'keep'); set(b.querySelector('[data-review-document-texts]'), 'keep'); }), doc, table.id));
    assert.ok(kept.text.includes('Anna Andersson') && kept.text.includes('anna_a@example.org'), kept.text);
    assert.equal(await review.handover({ ui: { dialog: { open: async () => false } } }, doc, table.id), null, 'cancelled');
    assert.deepEqual(await review.handover({}, { name: 'x' }, table.id, { a: 1 }), { a: 1 }, 'another document needs no such review');
    // A copy of the template with words of its own: cleaned and reviewed as the rest, and its tags stay (P-1202).
    const own = Object.assign({}, doc, { id: null, name: 'Vår mall', body: 'Frågor: Anna Andersson, k\\_ek@example.org\n\n**Ring** {{namn}}\n\n' + doc.body }); const copy = await generate.generate(own, table.id, 'html'); const page = new DOMParser().parseFromString(await copy.blob.text(), 'text/html').body;
    assert.ok(!/Anna Andersson|k_ek|example\.org/.test(page.textContent) && page.textContent.includes('Frågor: ' + someone) && page.textContent.includes('[***]') && page.querySelector('strong') && !page.textContent.includes('{{'), page.textContent.slice(0, 300));
    assert.ok(copy.cleaned > 0 && copy.problems.some((x) => x === t('doc.cleaned', { name: 'Vår mall', n: copy.cleaned })), 'a run nobody reviewed says so: ' + copy.problems.join());
    assert.equal((await generate.generate(own, table.id, 'html', { reviewed: { texts: 'keep', names: [] } })).problems.length, 0, 'what a person has chosen is not told');
    assert.deepEqual(batch.problems.filter((x) => x.startsWith(doc.name + ':')).length, 1, 'once for all the documents of a batch'); assert.ok(!batch.problems.join().includes('Anna'), 'and never whose name');
    const before = await texts.scan('requirements-doc', table.id, {}, doc.body); const after = await texts.scan('requirements-doc', table.id, {}, own.body); assert.equal(after.texts, before.texts + 1, 'the review counts the template\'s own words');
    // The log of a flow has the line.
    await D.ensure(['flows']); const documents = D.require('docgen/documents'); const saved1 = await documents.save(own);
    try {
      const flow = D.require('data/flows'); const out = await flow.STEPS.document.run({ documentId: saved1.id, datasetId: table.id, format: 'html' }, {}); assert.ok(out.problems.some((x) => x.startsWith('Vår mall:')), JSON.stringify(out.problems));
    } finally { await documents.remove(saved1.id); }
    // A model: the people its file names, where they stand in its names and descriptions.
    const text = D.require('tests/fixtures/drawing-house').ifcText({}).replace("'Balk'", "'Balk enligt Nils Berg'").replace(/ENDSEC;(\s*)END-ISO/, (_m, a) => "#99001=IFCPERSON($,'Berg','Nils',$,$,$,$,$);\nENDSEC;" + a + 'END-ISO');
    const house = await importer.run(new File([text], 'hus.ifc'), { format: 'model' }, null, 'Huset ritat av Nils Berg'); made.push(house.id);
    const { ast, ctx } = await generate.buildAst(await templateOf('builtin-modellbeskrivning'), house.id); const words = JSON.stringify(ast, (k, v) => (k === 'png' ? undefined : v));
    assert.ok(!words.includes('Nils Berg') && ctx.modell === 'Huset ritat av ' + someone, ctx.modell);
    // Exportera's page asks as well, and nothing leaves when the person cancels.
    const overlays = D.require('ui/overlays'); const files = D.require('platform/files'); const was = [overlays.dialog.open, files.download]; const asked = []; const saved = [];
    overlays.dialog.open = async (o) => { asked.push(o.title); return false; }; files.download = (_b, name) => saved.push(name);
    await D.ensure(['exportera']); const panel = D.require('ui/docs/document-panel').create({ store: { get: () => ({ datasets: [table], selectedId: table.id }) }, shell: { log() {} } }); document.body.append(panel.el);
    try {
      await waitFor(() => panel.state.doc, 'the templates'); panel.choose('builtin-kravdokument'); panel.render();
      const button = Array.from(panel.el.querySelectorAll('dm-button')).find((b) => b.getAttribute('label') === t('doc.create')); press(button); await waitFor(() => asked.length, 'the review');
      await waitFor(() => !panel.state.busy, 'the end'); assert.deepEqual([asked, saved], [[t('review.title')], []]);
    } finally { [overlays.dialog.open, files.download] = was; panel.destroy(); panel.el.remove(); }
  }, 240000);

  test('handover documents: a copy of a template keeps what it is made from', async (assert) => {
    await load(); const documents = D.require('docgen/documents'); const doc = await templateOf('builtin-kravdokument');
    const copy = await documents.save(Object.assign({}, doc, { id: null, name: 'Vår mall' }));
    try { assert.equal((await documents.get(copy.id)).context, 'requirements-doc'); const back = await documents.importJson(documents.exportJson(copy)); assert.equal(back.context, 'requirements-doc'); await documents.remove(back.id); } finally { await documents.remove(copy.id); }
    const odd = await documents.importJson(JSON.stringify({ format: documents.FORMAT, name: 'x', body: 'x', context: '../data/datasets' })); assert.equal(odd.context, '', 'no other module by a file'); await documents.remove(odd.id);
  });
  test('model description P-1204: as a page from Dela, and a copy of its template in a website', async (assert) => {
    await load(); const documents = D.require('docgen/documents'); const text = D.require('tests/fixtures/drawing-house').ifcText({});
    const house = await importer.run(new File([text], 'hus.ifc'), { format: 'model' }, null, 'Huset'); made.push(house.id);
    const template = await templateOf('builtin-modellbeskrivning'); const files = D.require('platform/files'); const review = D.require('ui/share/review'); const was = [files.download, review.handover]; const saved = []; let asked = 0;
    files.download = (blob, name) => saved.push({ blob, name }); review.handover = async () => { asked += 1; return {}; };
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.append(root); const copy = await documents.save(Object.assign({}, template, { id: null, builtin: false, name: 'Vår beskrivning' }));
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); const own = shell.ctx.services.files.download; shell.ctx.services.files.download = files.download;
      try {
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === house.id), 'the model'); shell.store.set({ selectedId: house.id }); shell.activate('dela');
        (await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-tabs [role="tab"]')).find((b) => b.textContent.includes(t('dela.tabs.publish'))), 'the tab')).click();
        const line = await waitFor(() => { const name = Array.from(root.querySelectorAll('.dm-center *')).find((x) => !x.children.length && x.textContent.trim() === template.name); let up = name; while (up && !up.querySelector('dm-button')) up = up.parentElement; return up; }, 'the line of the template');
        press(line.querySelector('dm-button')); await waitFor(() => saved.length, 'the page');
      } finally { shell.ctx.services.files.download = own; }
      const page = await saved[0].blob.text(); assert.equal(asked, 1, 'reviewed first'); assert.ok(/\.html$/.test(saved[0].name) && page.includes('Huset') && page.includes('<table'), saved[0].name);
      const zip = D.require('platform/storage/zip'); const site = await D.require('docgen/site').build({ title: 'Bygget', datasets: [], dashboards: [], documents: [copy], documentDataset: house.id, reviews: { [copy.id]: {} } });
      const inside = await zip.readZip(site instanceof Uint8Array ? site : new Uint8Array(await site.arrayBuffer())); const name = Object.keys(inside).find((x) => x.startsWith('sidor/')); const html = zip.text(inside[name]);
      assert.ok(html.includes('Huset') && html.includes('<table') && html.includes('href="../index.html"') && zip.text(inside['index.html']).includes('Vår beskrivning'), 'the description is a page of the site: ' + name);
    } finally { [files.download, review.handover] = was; await documents.remove(copy.id); root.remove(); }
  }, 240000);
  test('handover documents: cleanup', async (assert) => { for (const id of made) await datasets.remove(id).catch(() => {}); assert.ok(true); });
})();
