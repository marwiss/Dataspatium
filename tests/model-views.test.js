// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the model's own drawings in the app's definition (P-142; data/ifc-step viewsOf, data/model-views, the drawing form's
 * *Ritningar i modellen*): cameras written here as Bonsai writes them (an IfcCsgSolid and EPset_Drawing) and as the core does (a Box in
 * its sub-context), IFC's own places before the set, what cannot be carried over said, broken files, and the button.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['kontrollera'], () => D.require('data/model-views'));

  /** A model of two storeys with a wall 8 × 6 × 6 m on each and the drawings asked for, and with `floor` a slab under them, its top at 0. */
  function modelWith(list, options = {}) {
    const m = D.require('tests/fixtures/small-ifc').start({ storeys: ['Plan 1', 'Plan 2'] });
    if (options.floor) m.contain(m.storeys[0], [m.add(`IFCSLAB('${m.G()}',$,'Golv',$,$,#${m.place(4, 3, -0.2)},#${m.box(20, 16, 0.2)},$,$)`)]);
    const r = (v) => (Number.isInteger(v) ? v + '.' : String(v)); const triple = (p) => '(' + p.map(r).join(',') + ')';
    const walls = []; m.storeys.forEach((s, i) => m.contain(s, [walls[i] = m.add(`IFCWALL('${m.G()}',$,'V${i}',$,$,#${m.place(4, 3, i * 3)},#${m.box(8, 6, 3)},$,$)`)]));
    const ctx = m.add("IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,$,$)");
    for (const d of list) {
      const at = m.add(`IFCLOCALPLACEMENT($,#${m.add(`IFCAXIS2PLACEMENT3D(#${m.add(`IFCCARTESIANPOINT(${triple(d.at)})`)},#${m.add(`IFCDIRECTION(${triple(d.back)})`)},#${m.add(`IFCDIRECTION(${triple(d.right)})`)})`)})`);
      const [w, h, near, far] = d.volume || [20, 20, 0, 10];
      const corner = m.add(`IFCCARTESIANPOINT(${triple([-w / 2, -h / 2, -far])})`); const size = [w, h, far - near].map(r).join(',');
      const sub = d.sub ? m.add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Annotation','Model',*,*,*,*,#${ctx},${d.sub[1]},.${d.sub[0]}.,$)`) : ctx;
      const item = d.sub ? m.add(`IFCBOUNDINGBOX(#${corner},${size})`) : m.add(`IFCCSGSOLID(#${m.add(`${d.pyramid ? 'IFCRECTANGULARPYRAMID' : 'IFCBLOCK'}(#${m.add(`IFCAXIS2PLACEMENT3D(#${corner},$,$)`)},${size})`)})`);
      const shape = d.shape === null ? '$' : `#${m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${sub},'${d.sub ? 'Box' : 'Body'}','${d.sub ? 'BoundingBox' : 'CSG'}',(#${item}))`)}))`)}`;
      const e = m.add(`IFCANNOTATION('${m.G()}',$,'${d.name}',$,'DRAWING',#${at},${shape})`);
      if (d.signs) {
        const all = d.signs.map((s) => {
          const curve = s.points.length > 1 ? (s.poly ? m.add(`IFCPOLYLINE((${s.points.map((p) => '#' + m.add(`IFCCARTESIANPOINT(${triple(p)})`)).join()}))`) : m.add(`IFCINDEXEDPOLYCURVE(#${m.add(`IFCCARTESIANPOINTLIST3D((${s.points.map(triple).join()}),$)`)},$,.F.)`)) : m.add(`IFCCARTESIANPOINT(${triple(s.points[0])})`);
          const rep = [m.add(`IFCSHAPEREPRESENTATION(#${sub},'Annotation','GeometricSet',(#${m.add(`IFCGEOMETRICCURVESET((#${curve}))`)}))`)];
          if (s.text) rep.push(m.add(`IFCSHAPEREPRESENTATION(#${sub},'Annotation','Text',(#${m.add(`IFCTEXTLITERALWITHEXTENT('${s.text}',$,.RIGHT.,$,'center')`)}))`));
          const own = m.add(`IFCLOCALPLACEMENT($,#${m.add(`IFCAXIS2PLACEMENT3D(#${m.add(`IFCCARTESIANPOINT(${triple(s.at || [0, 0, 0])})`)},$,$)`)})`);
          const made = m.add(`IFCANNOTATION('${m.G()}',$,'s',$,'${s.type}',#${own},#${m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${rep.map((x) => '#' + x).join()}))`)})`); if (s.of !== undefined) m.add(`IFCRELASSIGNSTOPRODUCT('${m.G()}',$,$,$,(#${made}),$,#${walls[s.of]})`);
          return made;
        });
        m.add(`IFCRELASSIGNSTOGROUP('${m.G()}',$,$,$,(${[e, ...all].map((x) => '#' + x).join()}),$,#${m.add(`IFCGROUP('${m.G()}',$,'${d.name}',$,'DRAWING')`)})`);
      }
      if (d.set) m.properties([e], 'EPset_Drawing', Object.fromEntries(Object.entries(d.set).map(([k, v]) => [k, `IFCLABEL('${v}')`])));
    }
    return m;
  }
  const PLAN = { name: 'BASEMENT', at: [4, 3, 1.5], back: [0, 0, 1], right: [1, 0, 0], set: { TargetView: 'PLAN_VIEW', Scale: '1/48', Stylesheet: 'a.css' } };
  const SECTION = { name: 'EAST SECTION', at: [4, 2, 3], back: [0, -1, 0], right: [1, 0, 0], volume: [4, 20, 0, 1.5], sub: ['SECTION_VIEW', '0.02'], set: { TargetView: 'PLAN_VIEW', Scale: '1/10', Include: 'IfcWall' } };
  const WHOLE = { storeys: [{ name: 'Plan 1', floor: 0 }, { name: 'Plan 2', floor: 3 }], box: { min: [0, 0, 0], max: [8, 6, 6] }, classes: ['IfcWall', 'IfcSlab', 'IfcWallStandardCase'] };
  const viewsOf = async (list) => (await D.require('data/ifc-step').drawing(new TextEncoder().encode(modelWith(list).text()))).views;

  test('model views: a plan from Bonsai\'s set and a section whose own sub-context goes before the set', async (assert) => {
    const mod = await ready(); const views = await viewsOf([PLAN, SECTION]);
    assert.deepEqual(views.map((v) => [v.name, v.view, v.scale, v.other]), [['BASEMENT', null, null, true], ['EAST SECTION', 'SECTION_VIEW', 50, false]]);
    const got = mod.fromModel(views, [{ kind: 'section', id: 'A', axis: 'y' }], WHOLE);
    assert.deepEqual([got.left, got.partly, got.drawings], [[], [], [
      { kind: 'plan', storey: 'Plan 1', cut: 1.5, scale: 48, name: 'BASEMENT', ifc: views[0].guid },
      { kind: 'section', id: 'B', axis: 'y', at: 2, depth: 1.5, crop: [2, null, 6, null], scale: 50, include: [{ entity: { name: { enumeration: ['IFCWALL', 'IFCWALLSTANDARDCASE'] } } }], name: 'EAST SECTION', ifc: views[1].guid }]]);
    const drawings = D.require('data/model-drawings'); const kept = drawings.normalise({ drawings: got.drawings }).drawings;
    assert.deepEqual(kept.map((d) => [drawings.titleOf(d), d.scale, d.ifc]), [['BASEMENT', 48, views[0].guid], ['EAST SECTION', 50, views[1].guid]], 'the definition keeps them');
    assert.equal(mod.fromModel(views, kept, WHOLE).drawings.length, 0, 'taken once');
  });

  test('model views P-1683: symbols on their elements make a plan an installation drawing, and are never signs of its own', async (assert) => {
    const mod = await ready(); const plan = (name, z, of) => ({ name, at: [4, 3, z], back: [0, 0, 1], right: [1, 0, 0], sub: ['PLAN_VIEW', '0.02'], signs: [Object.assign({ type: 'SYMBOL', points: [[1, 1, z], [2, 1, z]] }, of === undefined ? {} : { of })] });
    const { views } = await D.require('data/ifc-step').drawing(new TextEncoder().encode(modelWith([plan('VVS', 1.1, 0), plan('ANNAN', 4.1)]).text())); assert.deepEqual(views.map((v) => [v.symbols, v.signs.length, v.unread]), [[1, 0, 0], [0, 0, 0]]);
    const got = mod.fromModel(views, [], WHOLE); assert.deepEqual(got.drawings.map((d) => [d.services || null, d.signs || null]), [[{ show: 'all', lines: 'double', say: [], flow: true }, null], [null, null]]); assert.deepEqual(got.partly, []);
  });

  test('model views P-1403: a drawing\'s signs come along, once, and those a step would take away are told', async (assert) => {
    const mod = await ready(); const sub = ['PLAN_VIEW', '0.02'];
    const plan = { name: 'P1', at: [4, 3, 1.1], back: [0, 0, 1], right: [1, 0, 0], sub, signs: [{ type: 'BREAKLINE', at: [1, 0, 1.1], points: [[0, 1, 0], [0, 5, 0]] }, { type: 'REVISION_CLOUD', text: 'B', poly: true, points: [[1, 1, 1.1], [3, 1, 1.1], [3, 2, 1.1], [1, 2, 1.1], [1, 1, 1.1]] }, { type: 'PLAN_LEVEL', text: '+0,00', points: [[5, 5, 1.1]] }, { type: 'ANGLE', points: [[0, 0, 1], [1, 0, 1]] }, { type: 'DIMENSION', points: [[0, 0, 1], [1, 0, 1]] }] };
    const m = modelWith([plan, Object.assign({}, SECTION, { signs: [{ type: 'SECTION_LEVEL', points: [[5, 2, 2.4]], text: '+2.40' }] })]); const views = (await D.require('data/ifc-step').drawing(new TextEncoder().encode(m.text()))).views;
    assert.deepEqual(views.map((v) => [v.signs.map((x) => x.type), v.unread]), [[['BREAKLINE', 'REVISION_CLOUD', 'PLAN_LEVEL', 'ANGLE'], 0], [['SECTION_LEVEL'], 0]]);
    const got = mod.fromModel(views, [], WHOLE);
    assert.deepEqual(got.drawings.map((d) => d.signs), [[{ kind: 'break', points: [[1, 1], [1, 5]] }, { kind: 'cloud', points: [[1, 1], [3, 2]], revision: 'B' }, { kind: 'level', points: [[5, 5]], text: '+0,00' }], [{ kind: 'level', points: [[5, 2.4]] }]]); assert.deepEqual(got.partly, [{ name: 'P1', lost: ['signs'] }]);
    const datasets = D.require('data/datasets'); const house = await D.require('io/import').run(new File([m.text()], 'Teckenmodellen.ifc'), { format: 'model' }, null, 'Teckenmodellen');
    try {
      const sheets = D.require('viz/model-sheets'); const ds = await datasets.get(house.id); const def = (signs) => ({ drawings: [Object.assign({ kind: 'plan', storey: 'Plan 1', ifc: views[0].guid }, signs ? { signs } : {})] });
      const one = await sheets.sheetsOf(ds, def([got.drawings[0].signs[0]])); assert.deepEqual(one.signsInModel.map((x) => x.signs.map((s) => s.kind)), [['cloud', 'level']], 'what the definition has is not told again'); assert.equal(one.signsInModel[0].lacking([got.drawings[0].signs[1]]).length, 1);
      const bare = await sheets.ifcStepsOf(ds, def()); const step = bare.steps.find((x) => x.tool === 'update_drawing'); assert.deepEqual([step.args.annotations, bare.signsGone.map((x) => x.n)], [[], [4]]);
      const all = await sheets.ifcStepsOf(ds, def(got.drawings[0].signs)); assert.deepEqual([all.steps[0].args.annotations.map((x) => x.type), all.signsGone.map((x) => x.n)], [['BREAKLINE', 'REVISION_CLOUD', 'PLAN_LEVEL'], [1]], 'each once');
    } finally { await datasets.remove(house.id).catch(() => {}); }
  }, 120000);

  test('model views P-1450, P-1451: the signs only the model has are fetched with the button, a height the model has follows it, and a write tells which it would take away', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets'); const store = D.require('data/model-drawings'); const sheets = D.require('viz/model-sheets');
    const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } return v; };
    const sub = ['PLAN_VIEW', '0.02']; const at = (x, y) => [[x, y, 1.1]];
    const plan = { name: 'P1', at: [4, 3, 1.1], back: [0, 0, 1], right: [1, 0, 0], sub, volume: [30, 24, 0, 10], signs: [{ type: 'REVISION_CLOUD', text: 'B', poly: true, points: [[-3, 1, 1.1], [-1, 1, 1.1], [-1, 3, 1.1], [-3, 3, 1.1], [-3, 1, 1.1]] }, { type: 'PLAN_LEVEL', text: '+0,00', points: at(10, 5) }, { type: 'PLAN_LEVEL', text: '+0,45', points: at(10, 2) }, { type: 'PLAN_LEVEL', text: '+0.00', points: at(17, 5) }, { type: 'ANGLE', points: [[0, 0, 1], [1, 0, 1]] }] };
    const m = modelWith([plan], { floor: true }); const guid = (await D.require('data/ifc-step').drawing(new TextEncoder().encode(m.text()))).views[0].guid;
    const house = await D.require('io/import').run(new File([m.text()], 'Teckenknappen.ifc'), { format: 'model' }, null, 'Teckenknappen'); let form = null; const host = document.createElement('div'); document.body.append(host);
    try {
      // Read with its drawing: the height the floor has is the model's, the other and the one beside the house are typed.
      const levels = (list) => list.filter((x) => x.kind === 'level').map((x) => x.text || null); const wanted = [null, '+0,45', '+0.00'];
      const fresh = await sheets.fromModel(await datasets.get(house.id), []); assert.deepEqual(levels(fresh.drawings[0].signs), wanted);
      await store.write(house.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', name: 'P1', ifc: guid }] });
      const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); const handed = []; const ctx = { store: { set: (patch) => handed.push(patch) }, shell: { activate: () => {} } };
      form = formMod.create(house.id, { index: 0 }, { ctx }); host.append(form.preview, form.side);
      const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`)); const press = (el) => (el.querySelector('button') || el).click();
      const told = (n) => Array.from(document.querySelectorAll('.dm-toast-text')).some((x) => x.textContent === t('drawing.form.write.signs.gone', { name: 'P1', n })); const update = (x) => x.openModelAi.steps.find((s) => s.tool === 'update_drawing').args;
      const button = await waitFor(() => find('sign-fetch'), 'the button'); find('section="signs"').open = true; assert.equal(button.textContent.trim(), t('drawing.signs.fetch', { n: 4 })); assert.ok(!find('sign-row'), 'none in the definition yet');
      // Written as it is, the drawing would lose them all, and that is said before anything is approved.
      press(find('write')); await waitFor(() => handed.length === 1, 'the steps'); assert.deepEqual(update(handed[0]).annotations, []); assert.ok(told(5), 'every sign told');
      press(await waitFor(() => !host.querySelector('[data-drawing-write][loading]') && find('sign-fetch'), 'the button again'));
      const kept = await waitFor(async () => { const d = (await store.read(house.id)).drawings[0]; return d.signs && d.signs.length === 4 && d.signs; }, 'the signs kept'); assert.deepEqual(levels(kept), wanted);
      await waitFor(() => !find('sign-fetch') && host.querySelectorAll('[data-drawing-sign-row]').length === 4, 'the rows, and no button');
      const rows = Array.from(host.querySelectorAll('[data-drawing-sign-row="level"]'), (x) => x.textContent.trim()); const kind = t('drawing.signs.kind.level'); assert.deepEqual(rows, [kind, `${kind}: ${t('drawing.signs.typed', { text: '+0,45' })}`, `${kind}: ${t('drawing.signs.typed', { text: '+0.00' })}`]);
      const { sheets: [sheet] } = await sheets.sheetsOf(await datasets.get(house.id), await store.read(house.id)); assert.deepEqual(sheet.facts.signs.filter((x) => x.kind === 'level').map((x) => x.said), ['+' + D.require('ui/i18n').formatNumber(0, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), '+0,45', '+0.00'], 'the first read from the model');
      press(await waitFor(() => !host.querySelector('[data-drawing-write][loading]') && find('write'), 'the write button')); await waitFor(() => handed.length === 2, 'the steps again'); assert.deepEqual([update(handed[1]).annotations.length, told(1)], [4, true], 'only the angle without its third point is lost');
      return 'ok';
    } finally { if (form) form.dispose(); host.remove(); await datasets.remove(house.id).catch(() => {}); }
  }, 240000);

  test('model views P-1464: a text at an element is the element\'s label again, read anew, and one without an element the drawing\'s own', async (assert) => {
    await ready(); const datasets = D.require('data/datasets'); const sheets = D.require('viz/model-sheets'); const sub = ['PLAN_VIEW', '0.02'];
    const plan = { name: 'P1', at: [4, 3, 1.1], back: [0, 0, 1], right: [1, 0, 0], sub, signs: [{ type: 'TEXT', text: 'V0', of: 0, at: [4, 3, 1.1], points: [[0, 0, 0]] }, { type: 'TEXT', text: 'Obs', at: [1, 2, 1.1], points: [[0, 0, 0]] }] };
    const house = await D.require('io/import').run(new File([modelWith([plan]).text()], 'Etikettmodellen.ifc'), { format: 'model' }, null, 'Etikettmodellen');
    try {
      const ds = await datasets.get(house.id); const [d] = (await sheets.fromModel(ds, [])).drawings; assert.deepEqual([d.tags, d.notes], [[{ cls: 'IFCWALL', paths: ['Name'] }], [{ text: 'Obs', at: [1, 2] }]]);
      const said = async () => (await sheets.sheetsOf(ds, { drawings: [d] })).sheets[0].facts.tags.map((x) => x.lines.join()); assert.deepEqual(await said(), ['V0']);
      await (await datasets.ensureOpen(house.id)).engine.run("update data set namn = 'Yttervägg' where namn = 'V0'", []); assert.deepEqual(await said(), ['Yttervägg']);
    } finally { await datasets.remove(house.id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('model views: each side, a ceiling plan, and why a drawing could not be taken or lacks something', async (assert) => {
    const mod = await ready(); const set = (TargetView, more = {}) => Object.assign({ TargetView, Scale: '1/100' }, more);
    const list = [
      { name: 'S', at: [4, -5, 3], back: [0, -1, 0], right: [1, 0, 0], set: set('ELEVATION_VIEW') }, { name: 'N', at: [2, 12, 3], back: [0, 1, 0], right: [-1, 0, 0], volume: [4, 20, 0, 9], set: set('ELEVATION_VIEW') },
      { name: 'C', at: [4, 3, 4.5], back: [0, 0, -1], right: [-1, 0, 0], set: set('REFLECTED_PLAN_VIEW') },
      { name: 'Turned', at: [4, 3, 1.2], back: [0, 0, 1], right: [0, 1, 0], set: { TargetView: 'PLAN_VIEW', Include: '/Ifc.*/', Exclude: 'IfcSpace' } },
      { name: 'P', pyramid: true, at: [4, -5, 3], back: [0, -1, 0], right: [1, 0, 0], set: set('MODEL_VIEW') }, { name: 'M', at: [4, 3, 3], back: [0, 0, 1], right: [1, 0, 0], set: set('MODEL_VIEW') },
      { name: 'Away', at: [4, 3, 3], back: [0, 1, 0], right: [-1, 0, 0], set: set('SECTION_VIEW') }, { name: 'Slant', at: [4, 3, 3], back: [0.6, 0.8, 0], right: [-0.8, 0.6, 0], set: set('SECTION_VIEW') },
      { name: 'Under', at: [4, 3, -4], back: [0, 0, 1], right: [1, 0, 0], set: set('PLAN_VIEW') }, { name: 'Off', at: [400, 3, 1.2], back: [0, 0, 1], right: [1, 0, 0], set: set('PLAN_VIEW') },
      { name: 'Bare', shape: null, at: [4, 3, 1.2], back: [0, 0, 1], right: [1, 0, 0], set: set('PLAN_VIEW') },
    ];
    const got = mod.fromModel(await viewsOf(list), [], WHOLE);
    assert.deepEqual(got.drawings.map((d) => [d.name, d.kind, d.side || d.storey, d.crop || null]), [['S', 'elevation', '-y', null], ['N', 'elevation', '+y', [-4, null, null, null]], ['C', 'ceiling', 'Plan 2', null], ['Turned', 'plan', 'Plan 1', null], ['Away', 'section', undefined, null], ['Slant', 'section', undefined, null]]);
    const [away, slant] = got.drawings.slice(4); assert.ok(away.axis === 'y' && away.at === 3 && away.flip === true && !away.line, JSON.stringify(away));
    const [p, q] = slant.line; assert.ok(!slant.flip && !('at' in slant) && Math.abs((q[1] - p[1]) / (q[0] - p[0]) + 0.75) < 0.01 && q[0] < p[0] && Math.abs(0.6 * p[0] + 0.8 * p[1] - 4.8) < 0.02, 'its line as the camera has it: ' + JSON.stringify(slant));
    assert.deepEqual(got.left.map((x) => [x.name, x.why]), [['P', 'perspective'], ['M', 'view'], ['Under', 'storey'], ['Off', 'outside'], ['Bare', 'volume']]);
    assert.deepEqual(got.partly, [{ name: 'Turned', lost: ['turned', 'scale', 'rule'] }]);
    const { t } = D.require('ui/i18n');
    for (const why of got.left.map((x) => x.why).concat('tilted', 'turned', 'scale', 'rule', 'signs')) assert.ok(t('drawing.from.' + why) !== 'drawing.from.' + why, why);
    assert.deepEqual(['1/48', '1:100', 'NTS', '1/0', '1/1e9', ''].map(mod.scaleOf), [48, 100, null, null, null, null]);
  });

  test('model views: a file with broken references and values gives what can be read and never hangs', async (assert) => {
    const mod = await ready(); const text = modelWith([PLAN, SECTION]).text();
    const broken = [text.replace(/IFCBLOCK\([^)]*\)/, 'IFCBLOCK(#99999,1.,$,-3.)'), text.replace(/IFCCSGSOLID\(#(\d+)\)/, 'IFCCSGSOLID(#99999)'), text.replace(/IFCLOCALPLACEMENT\(\$,#(\d+)\);\n(?=[^\n]*\n?)/g, 'IFCLOCALPLACEMENT(#99999,#$1);\n'),
      text.replace(/'EPset_Drawing',\$,\([^)]*\)/g, "'EPset_Drawing',$,(#1,#99999,$)")];
    for (const b of broken) {
      const { views } = await D.require('data/ifc-step').drawing(new TextEncoder().encode(b));
      assert.equal(views.length, 2); const got = mod.fromModel(views, [], WHOLE);
      assert.equal(got.drawings.length + got.left.length, 2, JSON.stringify(got));
    }
  });

  test('model views: the drawing form takes the model\'s drawings, says what it could not take, and never changes another program\'s drawing', async (assert) => {
    const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets'); const store = D.require('data/model-drawings');
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } return v; };
    let house = null; let form = null; const host = document.createElement('div'); document.body.append(host);
    try {
      house = await D.require('io/import').run(modelWith([PLAN, { ...PLAN, name: 'PERSPECTIVE', pyramid: true }]).file('ritningar.ifc'), { format: 'model' }, null, 'Med ritningar');
      await store.write(house.id, { drawings: [{ kind: 'elevation', side: '-y' }] });
      const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); const state = { index: 0 };
      form = formMod.create(house.id, state, {}); host.append(form.preview, form.side);
      const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`));
      const button = await waitFor(() => find('model-fetch'), 60000, 'the button');
      assert.equal(button.textContent.trim(), t('drawing.form.model.fetch', { n: 2 }));
      (button.querySelector('button') || button).click();
      await waitFor(async () => (await store.read(house.id)).drawings.length === 2, 60000, 'the plan kept');
      const kept = (await store.read(house.id)).drawings[1];
      assert.ok(kept.kind === 'plan' && kept.name === 'BASEMENT' && kept.scale === 48 && kept.storey === 'Plan 1', JSON.stringify(kept));
      await waitFor(() => state.index === 1 && find('name') && find('model-notes'), 10000, 'the form goes to it');
      assert.ok(find('model-notes').textContent.includes('PERSPECTIVE') && !find('model-fetch'), 'the other is explained and not offered again');
      assert.equal(find('scale').value, '48', 'a scale outside the list is shown');
      await waitFor(() => find('about').textContent.includes('1:48'), 60000, 'the plan drawn');
      const got = await (await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'))).ifcStepsOf(await datasets.get(house.id), await store.read(house.id), { nameOf: store.titleOf });
      assert.deepEqual([got.kept, got.steps.filter((s) => /_drawing$/.test(s.tool)).map((s) => s.tool)], [['BASEMENT'], ['create_drawing']], 'Bonsai\'s own stays as it is');
      return 'ok';
    } finally { if (form) form.dispose(); host.remove(); if (house) await datasets.remove(house.id).catch(() => {}); }
  }, 180000);
})();
