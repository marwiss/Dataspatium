// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The app's files for other programs (P-456, P-303, P-216). With `?program=1&python=1` the app makes a house and writes it in the
 * formats it exports, each file to the console in pieces (`DATASPATIUM-FILE: <name> <part>/<parts> <base64>`) for
 * tools/check_programs.py, which opens them in FreeCAD, LibreCAD, Blender with Bonsai and the formats' own validators. With
 * `?saved=<address>` what the programs saved is merged with a change made in the app meanwhile, and with `&bcf=1` the answers Bonsai gave to
 * the provisions for void are read. kanda.json says the volumes the walls are to have there, reckoned by hand. Otherwise only the steps are tried.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const asked = new URLSearchParams(location.search);

  /** The house: four walls, one of them curved, a wall inside, doors and windows with types, a slab, a roof, rooms and its place. */
  const HOUSE = [
    ['set_site', { latitude: 59.33, longitude: 18.07, elevation: 12, crs: 'EPSG:3006', eastings: 674000, northings: 6580000, rotation: 0, site_name: null, vertical_datum: 'RH2000' }],
    ['define_type', { kind: 'wall', name: 'YV1', layers: [{ material: 'Tegel', thickness: 0.12, category: 'brick', role: 'outer_finish' }, { material: 'Mineralull', thickness: 0.18, category: null, role: 'insulation' }], predefined_type: 'SOLIDWALL' }],
    ['define_type', { kind: 'door', name: 'D10x21', layers: null, predefined_type: null, width: 1, height: 2.1, operation: 'SINGLE_SWING_LEFT' }],
    ['define_type', { kind: 'window', name: 'F12x12', layers: null, predefined_type: null, width: 1.2, height: 1.2 }],
    ['create_wall', { storey: 'Plan 1', start: [0, 0], end: [10, 0], thickness: null, height: 2.7, name: 'Vagg-A', type: 'new-1' }],
    ['create_wall', { storey: 'Plan 1', start: [10, 0], end: [10, 8], through: [12, 4], thickness: 0.3, height: 2.7, name: 'Vagg-B', type: null }],
    ['create_wall', { storey: 'Plan 1', start: [10, 8], end: [0, 8], thickness: null, height: 2.7, name: 'Vagg-C', type: 'new-1' }],
    ['create_wall', { storey: 'Plan 1', start: [0, 8], end: [0, 0], thickness: null, height: 2.7, name: 'Vagg-D', type: 'new-1' }],
    ['create_wall', { storey: 'Plan 1', start: [5, 0], end: [5, 8], thickness: 0.12, height: 2.7, name: 'Vagg-E', type: null }],
    ['create_opening', { wall_id: 'new-4', offset: 1.5, sill: 0, fill: 'door', name: 'Entré', type: 'new-2', side: null, width: null, height: null }],
    ['create_opening', { wall_id: 'new-5', offset: 4, sill: 0.9, fill: 'window', name: null, type: 'new-3', side: null, width: null, height: null }],
    ['create_opening', { wall_id: 'new-6', offset: 1.5, sill: 0.9, fill: 'window', name: null, type: 'new-3', side: null, width: null, height: null }],
    ['create_opening', { wall_id: 'new-8', offset: 3, sill: 0, fill: 'door', name: 'Innerdörr', type: 'new-2', side: 'right', width: null, height: null }],
    ['create_slab', { storey: 'Plan 1', outline: [[0, 0], [10, 0], [12, 4], [10, 8], [0, 8]], thickness: 0.25, name: 'Platta', type: null }],
    ['create_roof', { storey: 'Plan 1', shape: 'gable', outline: [[0, 0], [12, 0], [12, 8], [0, 8]], pitch: 27, overhang: 0.4, thickness: 0.2, ridge: 'x', base: 2.7, name: 'Tak' }],
    ['create_spaces', { storey: 'Plan 1', rooms: null, height: 2.7 }],
    ['create_plan_symbols', { ids: null, replace: null, remove: null }],
  ];
  /** Walls that stand by themselves, for the edits in Bonsai (P-1458): each 0.3 m thick and 2.7 m high, a window 1.2 x 1.2 m in all but one. */
  const LONE = [['A', 6, 2], ['B', 6, null], ['C', 4, 1], ['D', 6, 2]];
  const LONE_NET = { 'Vagg-A': 4.428, 'Vagg-B': 4.86, 'Vagg-C': 2.808, 'Vagg-D': 4.428 };
  const lone = () => {
    const steps = [HOUSE[1], HOUSE[3]].concat(/** @type {any[]} */ (LONE.map(([name, length], i) => ['create_wall', { storey: 'Plan 1', start: [0, 5 * i], end: [length, 5 * i], thickness: null, height: 2.7, name: 'Vagg-' + name, type: 'new-1' }])));
    LONE.forEach(([, , offset], i) => { if (offset !== null) steps.push(['create_opening', { wall_id: 'new-' + (i + 3), offset, sill: 0.9, fill: 'window', name: 'F' + (i + 1), type: 'new-2', side: null, width: null, height: null }]); });
    return steps;
  };
  /** The steps of a house as a change set of the write tools. */
  function houseSteps(assert, tools, id, steps = HOUSE) {
    const cs = tools.create(id);
    for (const [tool, args] of steps) { const out = tools.call(cs, tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out)); }
    return cs;
  }

  test('program files: the house that other programs are to open passes the write tools', async (assert) => {
    const tools = await D.ensure(['ai'], () => D.require('ai/write-tools'));
    assert.equal(houseSteps(assert, tools, 'hus').ops.length, HOUSE.length);
    assert.equal(houseSteps(assert, tools, 'vaggar', lone()).ops.length, 9);
    return 'ok';
  });

  if (asked.get('program') !== '1') return;
  const datasets = D.require('data/datasets');

  /** The provisions for void of a file, as Kontrollera finds them. @param {string} id */
  const provisionsOf = async (id) => { const v = await D.ensure(['kontrollera', 'analysera', 'share'], () => D.require('analysis/void-provisions')); return { v, all: (await v.run(id)).provisions }; };

  if (/^http:\/\/127\.0\.0\.1:\d+\/$/.test(asked.get('saved') || '')) {
    if (asked.get('bcf')) {
      test('program files: the answers Bonsai gave to the provisions for void are read from the BCF file it saved (P-1665)', async (assert) => {
        const get = async (name) => new Uint8Array(await (await fetch(asked.get('saved') + name)).arrayBuffer());
        const house = await D.require('io/import').run(new File([await get('halforslag.ifc')], 'halforslag.ifc'), { format: 'model' }, null, 'Hallen');
        try {
          const { v, all } = await provisionsOf(house.id); const back = await v.answersIn(await get('halforslag-svar.bcf'), all);
          assert.deepEqual(back.map((x) => [x.p.namn, x.kind, x.note]).sort(), [['Hål D1', 'approved', 'Tätas mot brand'], ['Hål R1', 'refused', 'Balk i vägen']]);
          return JSON.stringify(back.map((x) => [x.p.namn, x.kind, x.date]));
        } finally { await datasets.remove(house.id).catch(() => {}); }
      }, 300000);
      return;
    }
    for (const program of (asked.get('programs') || 'freecad,bonsai').split(',')) {
      test(`program files: what ${program} saved is read, checked and merged with the app's own change (P-216)`, async (assert) => {
        const get = async (name) => new Uint8Array(await (await fetch(asked.get('saved') + name)).arrayBuffer());
        const [base, saved] = [await get(program + '-before.ifc'), await get(program + '-after.ifc')];
        const text = new TextDecoder().decode(base); assert.ok(text.includes("'Vagg-D'") && !new TextDecoder().decode(saved).includes("'Vagg-D2'"));
        // Meanwhile the app renamed a wall; the program renamed the storey.
        const own = new TextEncoder().encode(text.replace("'Vagg-D'", "'Vagg-D2'"));
        const house = await D.require('io/import').run(new File([own], 'hus.ifc'), { format: 'model' }, null, 'Huset i ' + program);
        try {
          const edit = await D.ensure(['bearbeta'], () => D.require('data/ifc-edit'));
          const ids = await edit.check(house.id, saved); const r = await edit.mergeWith(house.id, base, saved);
          assert.ok(r.ok, program + ': ' + JSON.stringify({ conflicts: (r.conflicts || []).slice(0, 5), stats: r.stats }));
          const merged = new TextDecoder().decode(r.bytes);
          assert.ok(merged.includes("'Vagg-D2'") && /IFCBUILDINGSTOREY\('[^']+',[^,]+,'Plan Ett'/.test(merged), 'both changes in one file');
          await edit.adopt(house.id, r.bytes, { app: program, saves: 1, renumbered: r.renumbered || [], maxId: r.stats && r.stats.maxId });
          assert.equal((await datasets.get(house.id)).kind, 'model');
          return `${program}: ${JSON.stringify({ reused: ids.reusedCount, regid: ids.regidCount, guardLost: ids.guardLost, aligned: r.aligned || null })}`;
        } finally { await datasets.remove(house.id).catch(() => {}); }
      }, 300000);
    }
    return;
  }

  /** Writes a file to the console for tools/check_programs.py. @param {string} name @param {Blob|Uint8Array} data */
  async function put(name, data) {
    const text = D.require('platform/text').base64Of(data instanceof Blob ? await data.arrayBuffer() : data); const parts = Math.ceil(text.length / 3000);
    for (let i = 0; i < parts; i++) { console.log(`DATASPATIUM-FILE: ${name} ${i + 1}/${parts} ${text.slice(i * 3000, (i + 1) * 3000)}`); if (i % 50 === 49) await new Promise((r) => setTimeout(r, 0)); }
    return data;
  }
  const exported = async (id, format, options) => (await D.require('io/export').exportDataset(id, format, options)).blob;
  const ready = async () => { const { bridge } = D.require('data/python-bridge'); await bridge.start(); for (const t0 = performance.now(); bridge.state === 'busy' && performance.now() - t0 < 60000;) await new Promise((r) => setTimeout(r, 50)); };

  for (const [schema, name] of [['IFC4', 'hus'], ['IFC4X3_ADD2', 'hus43']]) {
    test(`program files: a new ${schema} model, the house built in it with its plan symbols and drawings, and its exports`, async (assert) => {
      // A fault does not keep the other files from the programs: it is told when all that can be made is made.
      const kept = []; const faults = [];
      const findings = (report) => { if (Number(report.errors)) faults.push(JSON.stringify(report.findings).slice(0, 1500)); };
      try {
        await ready();
        const { dataset } = await D.require('data/ifc-new').create({ name, schema, project: 'Provhus', site: 'Tomten', building: 'Huset', storey: 'Plan 1', elevation: 0 }); kept.push(dataset.id);
        await put(name + '-nytt.ifc', (await D.require('data/model').original(dataset.id)).bytes);
        const tools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const ops = D.require('data/ifc-ops');
        const built = await ops.previewChangeset(dataset.id, tools.toWheel(houseSteps(assert, tools, dataset.id)));
        findings(built.report); await put(name + '.ifc', built.bytes);
        const house = await D.require('io/import').run(new File([built.bytes], name + '.ifc'), { format: 'model' }, null, name); kept.push(house.id);
        // The drawings as IFC holds them, by the steps Visualisera's form makes.
        const def = await D.require('data/model-drawings').write(house.id, { drawings: [{ kind: 'plan', storey: 'Plan 1' }, { kind: 'section', id: 'A', axis: 'y', at: 4 }, { kind: 'elevation', side: '-y' }] });
        const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const form = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form'));
        const cs = tools.create(house.id); const { steps } = await sheets.ifcStepsOf(await datasets.get(house.id), def, { nameOf: form.titleOf });
        for (const s of steps) { const out = tools.call(cs, s.tool, tools.rebase(s.args, cs.refs)); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); }
        const drawn = await ops.previewChangeset(house.id, tools.toWheel(cs)); findings(drawn.report);
        await put(name + '.ifc', drawn.bytes); // the same name again: the later one, with its drawings, is the one kept
        // The same drawings, a ceiling and labels with them, in the copy for Bonsai (P-864), where each of them must open and be made.
        await D.require('data/model-drawings').write(house.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', tags: [{ cls: 'IFCWALL', paths: ['Name'] }] }, { kind: 'section', id: 'A', axis: 'y', at: 4 }, { kind: 'elevation', side: '-y' }, { kind: 'ceiling', storey: 'Plan 1' }] });
        try { await put(name + '-bonsai.ifc', await exported(house.id, 'model-drawings-bonsai')); } catch (err) { faults.push('model-drawings-bonsai: ' + (err && err.message || err)); }
        if (schema === 'IFC4') for (const [file, format, options] of /** @type {Array<[string, string, any]>} */ ([['hus-rv.ifc', 'model-view-reference', {}], ['hus-dtv.ifc', 'model-view-transfer', {}], ['ritningar-mm.dxf', 'model-drawings-dxf', {}], ['ritningar-m.dxf', 'model-drawings-dxf', { units: 'm' }], ['ritningar-blad.dxf', 'model-drawings-dxf', { units: 'sheet' }],
          ['modell.glb', 'model-glb'], ['modell-element.glb', 'model-glb-elements'], ['modell.city.json', 'model-cityjson']])) {
          try { await put(file, await exported(house.id, format, options)); } catch (err) { faults.push(file + ': ' + (err && err.message || err)); }
        }
        assert.deepEqual(faults, []); return 'every file';
      } finally { for (const id of kept) await datasets.remove(id).catch(() => {}); }
    }, 900000);
  }

  // The volumes the walls of each file are to have in the programs: by the walls' names, or as in another file, wall by wall.
  const known = /** @type {Record<string, any>} */ ({ 'hus-rv.ifc': 'hus.ifc', 'hus-dtv.ifc': 'hus.ifc' }); const VIEWS = [['rv', 'model-view-reference'], ['dtv', 'model-view-transfer']];
  test('program files: walls with known volumes, in small and in large, and their copies after the model views (P-1458, P-1707)', async (assert) => {
    const walls = D.require('tests/fixtures/void-walls'); const names = Object.keys(walls.NET); const faults = []; const took = [];
    await ready();
    for (const [name, list] of /** @type {Array<[string, string[]]>} */ ([['vaggar', names], ['stor', Array.from({ length: 600 }, (_x, i) => names[i % names.length])]])) {
      const text = walls.ifcText({ names: list }); await put(name + '.ifc', new TextEncoder().encode(text)); known[name + '.ifc'] = walls.NET;
      const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name);
      try {
        for (const [end, format] of VIEWS) {
          const t0 = performance.now();
          try { await put(`${name}-${end}.ifc`, await exported(ds.id, format)); known[`${name}-${end}.ifc`] = walls.NET; } catch (err) { faults.push(`${name}-${end}: ${(err && err.message) || err}`); }
          took.push(`${name}-${end} ${((performance.now() - t0) / 1000).toFixed(1)} s`);
        }
      } finally { await datasets.remove(ds.id).catch(() => {}); }
    }
    assert.deepEqual(faults, []); return took.join(', ');
  }, 900000);

  test('program files: walls that stand by themselves, for the edits in Bonsai (P-1458)', async (assert) => {
    await ready(); const { dataset } = await D.require('data/ifc-new').create({ name: 'andras', schema: 'IFC4', project: 'Provhus', site: 'Tomten', building: 'Huset', storey: 'Plan 1', elevation: 0 });
    try {
      const tools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const built = await D.require('data/ifc-ops').previewChangeset(dataset.id, tools.toWheel(houseSteps(assert, tools, dataset.id, lone())));
      await put('andras.ifc', built.bytes); known['andras.ifc'] = LONE_NET; assert.equal(Number(built.report.errors) || 0, 0, JSON.stringify(built.report.findings).slice(0, 1500));
    } finally { await datasets.remove(dataset.id).catch(() => {}); }
    return 'ok';
  }, 300000);

  test('program files: the provisions for void as issues in a BCF file, for Bonsai to answer (P-1665)', async (assert) => {
    // STEP's own way with å and ä, which other programs hold to.
    const text = D.require('tests/fixtures/void-house').make({}).text.replace(/[^\x00-\x7f]/g, (c) => `\\X2\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}\\X0\\`); const { t } = D.require('ui/i18n');
    const ds = await D.require('io/import').run(new File([text], 'halforslag.ifc'), { format: 'model' }, null, 'Hallen');
    try {
      const { v, all } = await provisionsOf(ds.id); const issues = []; for (const p of all) issues.push(await v.issueOf(p, { t })); assert.equal(issues.length, 2);
      await put('halforslag.ifc', new TextEncoder().encode(text)); await put('halforslag.bcf', await v.bcfFile(issues, { t, projectName: 'Hallen', author: 'Provaren' }));
      known['halforslag.ifc'] = { 'Vägg': 3.36 };
      known.bcf = issues.map((x) => ({ guid: x.guids.topic, title: x.title, type: t('voidprov.bcf.type'), status: x.status, description: x.description, selection: x.viewpoint.components.selection.map((c) => c.ifc_guid) }));
    } finally { await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 300000);

  test('program files: what the volumes and the issues are to be', async () => { await put('kanda.json', new TextEncoder().encode(JSON.stringify(known))); return 'ok'; });

  // A real house from another program, whose names have ü and whose walls lie under a sloping roof.
  test('program files: the drawings of KIT\'s FZK-Haus as DXF, in millimetres and in metres (P-456)', async (assert) => {
    const house = await D.require('io/import').run(new File([await D.assets.load('presets/exempeldata/ac20-fzk-haus.ifc')], 'fzk-haus.ifc'), { format: 'model' }, null, 'FZK-Haus');
    try {
      for (const [name, options] of /** @type {Array<[string, any]>} */ ([['fzk-mm.dxf', {}], ['fzk-m.dxf', { units: 'm' }]])) { const blob = await exported(house.id, 'model-drawings-dxf', options); await put(name, blob); assert.ok(blob.size > 100000, name); }
    } finally { await datasets.remove(house.id); }
    return 'ok';
  }, 300000);

  test('program files: places as DXF with layers, texts and a hole', async (assert) => {
    const ring = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]];
    const meta = await datasets.create({ name: 'Ytor', importOptions: { crs: 'EPSG:3006' }, columns: ['slag', 'beteckning', 'geometry'].map((name) => ({ name, type: 'text' })),
      rows: [['Kvarter', 'B1 å', JSON.stringify({ type: 'Polygon', coordinates: [ring(674000, 6580000, 100), ring(674010, 6580010, 10)] })], ['Väg', 'V1', JSON.stringify({ type: 'LineString', coordinates: [[674000.125, 6580100], [674050, 6580150.5]] })], ['Punkt', null, 'POINT (674010 6580200)']] });
    try { const blob = await exported(meta.id, 'dxf', { units: 'm', layer: 'slag', text: 'beteckning' }); await put('platser.dxf', blob); assert.ok(blob.size > 500); } finally { await datasets.remove(meta.id); }
    return 'ok';
  });
})();
