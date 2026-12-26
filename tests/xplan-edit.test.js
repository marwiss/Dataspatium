// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/* Changes in a German plan's own file (P-2792): data/xplan-edit, data/xplan-check, data/xplan-ops, the form and the export. The plans are invented. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const country = D.require('data/country'); const datasets = D.require('data/datasets'); const files = D.require('data/dataset-files'); const importer = D.require('io/import');
  const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
  const { E0, N0, G, area, box, make } = D.require('tests/fixtures/xplan-plan');
  const load = async () => { await D.ensure(['plan', 'import', 'xplan']); return { edit: D.require('data/xplan-edit'), names: D.require('data/xplan-names'), checks: D.require('data/xplan-check'), ops: D.require('data/xplan-ops') }; };
  async function waitFor(/** @type {() => any} */ fn, timeoutMs = 5000, label = 'condition') { const start = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - start > timeoutMs) throw new Error('Timed out: ' + label); await new Promise((r) => setTimeout(r, 25)); } }
  const fails = (/** @type {Function} */ fn) => { try { fn(); } catch (err) { return String(/** @type {any} */ (err).message); } return ''; };
  const wrongOf = (/** @type {any} */ r) => r.findings.map((/** @type {any} */ f) => [f.what, f.cls, f.id, f.name].filter(Boolean).join(' '));

  test('xplan-edit: in every version a change is made in the file\'s own text, all else stands to the byte, and it is taken back to the same file (P-2792)', async (assert) => {
    const { edit, names, checks, ops } = await load(); assert.deepEqual(ops.VERSIONS, names.VERSIONS, 'the step knows the versions the names do');
    for (const version of names.VERSIONS) for (const kind of ['BP', 'FP']) {
      const at = `${kind} ${version}`; const F = kind === 'FP'; const src = make(version, kind); const day = F ? 'wirksamkeitsDatum' : 'inkrafttretensDatum';
      const got = edit.change(src, [{ do: 'set', id: 'wa', name: 'GRZ', value: '0,35' }, { do: 'set', id: 'p', name: day, value: '2025-03-01' }, { do: 'height', id: 'wa', index: 0, values: { h: '9,5', bezugspunkt: '2000', hoehenbezug: '2000' } }, { do: 'set', id: 't1', name: 'text', value: 'Nur A & B.' },
        { do: 'link', id: 'wa', text: 't2' }, { do: 'corners', moves: [[G([[100, 0]])[0], G([[110, 0]])[0]], [G([[100, 100]])[0], G([[110, 100]])[0]]] }].concat(F ? [] : [/** @type {any} */ ({ do: 'purpose', id: 'gr', codes: ['1000', '1600'] })]));
      const lines = src.split('\r\n'); const now = got.text.split('\r\n'); const kept = lines.filter((l) => now.includes(l)).length; assert.equal(lines.length - kept, 4, at + ': the lines that are not as they were are GRZ, the text and two shapes'); assert.equal(now.length - kept, F ? 7 : 9, at + ': and those that came');
      assert.ok(got.text.includes('<xplan:GRZ>0.35</xplan:GRZ>') && got.text.includes('Nur A &amp; B.') && got.text.includes('<xplan:h uom="m">9.5</xplan:h>'), at + ': point for comma, words escaped, a unit where the standard has one');
      assert.equal(got.text.includes('KomplexeZweckbestGruen'), !F && version >= '6', at + ': the purpose in the version\'s form'); assert.equal(got.text.split(`${E0 + 110} `).length - 1, 5, at + ': the shared edge moved in both');
      const place = got.text.indexOf(`<xplan:${day}>`); assert.ok(place > got.text.indexOf('<xplan:rechtsstand>') && place < got.text.indexOf('<xplan:bereich '), at + ': the date in its place');
      assert.equal(edit.patch(got.text, got.back).text, src, at + ': taken back to the same file');
      const was = await checks.check(src); const r = await checks.check(got.text); assert.deepEqual([wrongOf(was), wrongOf(r), r.cover, r.unknown.props], [[], [], 'tried', 0], at + ': the checks'); assert.equal(r.unknown.objects, 1, at + ': the one object it does not know is counted');
      assert.deepEqual(edit.compare(src, got.text).map((/** @type {any} */ c) => c.id + ' ' + c.what), ['p changed', 'wa changed', 'gr changed', 't1 changed'], at);
      const said = edit.compare(src, got.text).find((/** @type {any} */ c) => c.id === 'wa').props.map((/** @type {any} */ p) => p.to); assert.ok(said.includes(t('xplan.diff.shape', { n: 4 })) && said.includes('Textabschnitt'), at + ': a closed ring\'s corners once, and what is pointed to by its kind: ' + JSON.stringify(said));
    }
    assert.equal(fails(() => edit.change(make('6.0'), [{ class: 'BP_BaugebietsTeilFlaeche' }])), t('xplan.err.do', { name: '–', list: 'set, purpose, height, shape, corners, link, remove, straighten, whole, add, text, split, join, cut' }), 'a change without its kind is told the kinds');
    return names.VERSIONS.length * 2 + ' plans';
  }, 90000);

  test('xplan-edit: areas and texts come and go with their references, in the plan\'s order of properties and the version\'s classes (P-2792)', async (assert) => {
    const { edit, names, checks } = await load();
    for (const version of ['5.0', '5.4', '6.0', '6.1']) {
      const src = make(version); const made = edit.change(src, [{ do: 'remove', id: 'wa' }, { do: 'add', id: 'neu', class: 'BP_BaugebietsTeilFlaeche', geometry: area(box(0, 0, 100, 100)), values: { GRZ: '0,6', allgArtDerBaulNutzung: '2000' } }, { do: 'text', id: 't9', values: { schluessel: '3', text: 'Neu.' }, for: ['neu', 'gr'] }]);
      const r = await checks.check(made.text); assert.deepEqual([wrongOf(r), r.cover], [[], 'tried'], version); assert.ok(!/#wa"/.test(made.text), version + ': nothing points to what was removed'); const doc = edit.open(made.text); assert.equal(doc.byId.get('t9').local, version >= '6' ? 'XP_TextAbschnitt' : 'BP_TextAbschnitt', version);
      const order = names.orderOf('BP_BaugebietsTeilFlaeche', version); const at = doc.byId.get('neu').children.map((/** @type {any} */ c) => order.indexOf(c.local)); assert.deepEqual(at, at.slice().sort((/** @type {number} */ a, /** @type {number} */ b) => a - b), version + ': in order'); assert.deepEqual(made.ids, ['neu', 't9']);
      assert.equal(edit.patch(made.text, made.back).text, src, version + ': taken back');
    }
    const six = make('6.0'); assert.ok(fails(() => edit.change(six, [{ do: 'add', class: 'BP_StrassenVerkehrsFlaeche', geometry: area(box(0, 0, 9, 9)) }])), 'not in 6.0');
    const wrong = (/** @type {any} */ c) => fails(() => edit.change(six, [c]));
    for (const c of [{ do: 'set', id: 'wa', name: 'GRZ', value: 'viel' }, { do: 'set', id: 'wa', name: 'Z', value: '1,5' }, { do: 'set', id: 'p', name: 'inkrafttretensDatum', value: '2025-02-30' }, { do: 'set', id: 'wa', name: 'bauweise', value: '7' }, { do: 'set', id: 'wa', name: 'gibtEsNicht', value: '1' }, { do: 'set', id: 'p', name: 'name', value: '' }, { do: 'set', id: 'nein', name: 'GRZ', value: '1' },
      { do: 'shape', id: 'wa', geometry: { type: 'LineString', coordinates: G([[0, 0], [1, 1]]) } }, { do: 'shape', id: 'wa', geometry: area([[0, 0], [1, 1], [2, 2]]) }, { do: 'corners', moves: [[G([[3, 3]])[0], G([[4, 4]])[0]]] }, { do: 'link', id: 'wa', text: 'gr' }, { do: 'remove', id: 'p' }, { do: 'tanzen' }]) { const said = wrong(c); assert.ok(said && !/^xplan\./.test(said), JSON.stringify(c) + ': ' + said); }
    assert.ok(/3\.0/.test(fails(() => edit.change(make('3.0'), [{ do: 'set', id: 'wa', name: 'GRZ', value: '1' }]))), 'an older version is named and refused');
    // Arcs, and northing first.
    const arc = six.replace(/<gml:exterior><gml:LinearRing><gml:posList>([^<]*)<\/gml:posList><\/gml:LinearRing><\/gml:exterior>(?=<\/gml:Polygon><\/xplan:position>)/, '<gml:exterior><gml:Ring><gml:curveMember><gml:Curve><gml:segments><gml:ArcString><gml:posList>$1</gml:posList></gml:ArcString></gml:segments></gml:Curve></gml:curveMember></gml:Ring></gml:exterior>'); assert.equal(fails(() => edit.change(arc, [{ do: 'shape', id: 'wa', geometry: area(box(0, 0, 50, 50)) }])), t('xplan.err.arc'));
    const yx = make('6.0', 'BP', { srs: 'urn:ogc:def:crs:EPSG::31467', yx: true }); assert.ok(edit.crsOf(edit.open(yx)).code === 31467); const moved = edit.change(yx, [{ do: 'shape', id: 'ub', geometry: area(box(10, 10, 50, 30)) }]).text; assert.ok(moved.includes(`${N0 + 10}.000 ${E0 + 10}.000 ${N0 + 10} ${E0 + 60} `), 'northing first stays so, and a corner that stands keeps its digits');
    return 'ok';
  }, 60000);

  test('xplan-check: what the app looks at is found, and it says what it does not look at (P-2792)', async (assert) => {
    const { checks } = await load(); const src = make('6.0'); const find = async (/** @type {string} */ a, /** @type {string} */ b) => { assert.ok(src.includes(a), a); const r = await checks.check(a.startsWith('XP_') ? src.replace(a, b).replace('</xplan:XP_Text', '</xplan:BP_Text') : src.replace(a, b)); return r.findings.map((/** @type {any} */ f) => f.what); };
    /** @type {[string, string, string][]} */ const list = [['gml:id="t2"', 'gml:id="t1"', 'twice'], [' gml:id="f1"', '', 'noshapeid'], ['xlink:href="#t1"', 'xlink:href="#weg"', 'lost'], ['<xplan:refTextInhalt xlink:href="#t1"/>', '<xplan:refTextInhalt xlink:href="#gr"/>', 'sort'], ['<xplan:planinhalt xlink:href="#ub"/>', '', 'oneway'], ['<xplan:GRZ>0.40</xplan:GRZ>', '<xplan:GRZ>hoch</xplan:GRZ>', 'value.number'], ['<xplan:Z>2</xplan:Z>', '<xplan:Z>2.5</xplan:Z>', 'value.whole'],
      ['<xplan:bauweise>1000', '<xplan:bauweise>77', 'value.code'], ['<xplan:Z>2</xplan:Z>', '<xplan:Z>2</xplan:Z><xplan:GFmin>10</xplan:GFmin>', 'value.nouom'], ['<xplan:nummer>12-3</xplan:nummer>', '<xplan:nummer>12-3</xplan:nummer><xplan:inkrafttretensDatum>1.6.2024</xplan:inkrafttretensDatum>', 'value.date'], ['<xplan:planArt>10001</xplan:planArt>', '', 'missing'], ['XP_TextAbschnitt gml:id="t1"', 'BP_TextAbschnitt gml:id="t1"', 'class']];
    for (const [a, b, what] of list) { const got = await find(a, b); assert.ok(got.includes(what), `${what}: ${got.join(' ') || 'nothing'}`); }
    const bare = (/** @type {string} */ v) => checks.check(make(v).replace(/ gml:id="f\d+"/g, '')).then((r) => r.findings.filter((/** @type {any} */ f) => f.what === 'noshapeid').map((/** @type {any} */ f) => [f.level, f.id, f.value]));
    assert.deepEqual([await bare('4.0'), await bare('6.0'), await bare('6.1')], [[['wrong', 'p', 4]], [['wrong', 'p', 4]], []], 'shapes without an id are said once, up to 6.0');
    const shape = async (/** @type {number[][]} */ a) => { const { edit } = await load(); const r = await checks.check(edit.change(src, [{ do: 'shape', id: 'gr', geometry: area(a) }]).text); return r.findings.map((/** @type {any} */ f) => [f.what, Math.round(f.value * 10) / 10]); };
    assert.deepEqual(await shape(box(90, 0, 110, 100)), [['overlap', 1000]]); assert.deepEqual(await shape(box(110, 0, 90, 100)), [['gap', 1000]]); assert.deepEqual(await shape(box(100, 0, 110, 100)), [['outside', 1000]]); assert.ok((await shape([[100, 0], [200, 100], [200, 0], [100, 90]])).some((/** @type {any} */ x) => x[0] === 'shape.crossed'));
    // The plan is told by its name, not as BP_Plan with an id (P-2916).
    const plan = (await checks.check(src.replace('<xplan:planArt>10001</xplan:planArt>', ''))).findings.find((/** @type {any} */ f) => f.what === 'missing'); const at = D.require('data/xplan-words').findingAt; assert.ok(plan.called && at(plan) === 'Plan ' + plan.called, at(plan)); assert.ok(/^Baugebiet \(x1\)$/.test(at({ cls: 'BP_BaugebietsTeilFlaeche', id: 'x1', called: '' })));
    const r = await checks.check(src); assert.deepEqual([r.tried, r.untried], [['version', 'ids', 'refs', 'order', 'values', 'shapes', 'cover'], ['schema', 'rules', 'documents', 'law']]);
    // Every word that a finding needs exists, and none of them says that a plan is valid.
    const said = r.tried.map((/** @type {string} */ k) => 'xplan.tried.' + k).concat(r.untried.map((/** @type {string} */ k) => 'xplan.untried.' + k), ['none', 'curved', 'many', 'failed'].map((k) => 'xplan.cover.' + k), list.map((x) => 'xplan.find.' + x[2]), ['root', 'version', 'noid', 'order', 'value.uom', 'noshape', 'nosrs', 'shape.few', 'shape.open', 'shape.turned', 'shape.crossed', 'overlap', 'gap', 'outside'].map((k) => 'xplan.find.' + k));
    for (const lang of ['sv', 'en', 'de']) { await D.require('ui/i18n').loadLanguage(lang); const words = D.require('i18n/' + lang); assert.deepEqual(said.filter((k) => !words[k]), [], lang); const own = Object.keys(words).filter((k) => /^(xplan\.|op\.xplan_edit|export\.format\.plan-xplan)/.test(k)); assert.ok(own.length > 100, lang); assert.deepEqual(own.filter((k) => /\b(valid|gültig|giltig|korrekt|correct)\b/i.test(words[k])), [], lang); }
    return list.length + ' faults';
  }, 60000);

  const keeping = async (/** @type {() => Promise<any>} */ fn) => { const was = country.choice(); try { return await fn(); } finally { await country.set(was); } };
  const rowsOf = async (/** @type {string} */ id) => { const h = await datasets.ensureOpen(id); const r = await h.engine.exec('select objektid, formulering, varde from data'); return Object.fromEntries(r[0].values.map((/** @type {any} */ x) => [x[0], x])); };
  const textOf = async (/** @type {Blob} */ b) => new TextDecoder().decode(await b.arrayBuffer());

  test('xplan-ops: a change is a step in the history: the map\'s rows follow the file, what the person wrote in the table stays, undo gives the file back, and the original is never touched (P-2792)', async (assert) => keeping(async () => {
    const { ops } = await load(); const recipes = D.require('data/recipes'); const exporter = D.require('io/export'); await country.set('DE'); const src = make('6.0'); const made = [];
    try {
      const ds = await importer.run(new File([src], 'plan.gml'), {}, null, null); made.push(ds.id); const now = () => datasets.get(ds.id); const offered = async () => exporter.formatsFor(await now()).map((/** @type {any} */ f) => f.id).filter((/** @type {string} */ f) => /^plan-(xplan|original)/.test(f)); assert.deepEqual(await offered(), ['plan-original'], 'nothing changed, only the original');
      const h = await datasets.ensureOpen(ds.id); const first = await rowsOf(ds.id); await h.engine.exec("update data set formulering = 'mein Wort' where objektid = 'gr'");
      await ops.change(ds.id, [{ do: 'set', id: 'wa', name: 'GRZ', value: '0,3' }, { do: 'remove', id: 'ub' }]); let rows = await rowsOf(ds.id); assert.equal(rows['wa:GRZ'][2], '0.3'); assert.ok(!rows.ub, 'the area is gone from the table'); assert.equal(rows.gr[1], 'mein Wort', 'the person\'s own word stays');
      assert.equal((await now()).plan.andrad, 3, 'the area, the part that named it and the one removed'); assert.deepEqual(await offered(), ['plan-original', 'plan-xplan']);
      const out = await exporter.exportDataset(ds.id, 'plan-xplan'); const text = await textOf(out.blob); assert.ok(text.includes('<xplan:GRZ>0.3</xplan:GRZ>') && !text.includes('gml:id="ub"') && text.includes('<![CDATA[bleibt < so >]]>'), 'the changed file'); assert.ok(out.note.includes(t('xplan.export.none')) && out.note.includes(t('xplan.export.apart', { n: 1 })), out.note);
      assert.equal(await textOf((await exporter.exportDataset(ds.id, 'plan-original')).blob), src, 'the original as it came');
      await recipes.undo(ds.id); await datasets.flushSaves(); rows = await rowsOf(ds.id); assert.deepEqual([!!rows.ub, rows['wa:GRZ'] && rows['wa:GRZ'][2], rows.gr[1]], [true, first['wa:GRZ'][2], 'mein Wort'], 'undone'); assert.equal((await now()).plan.andrad, undefined); assert.equal((await files.list(ds.id, ops.KIND)).length, 0, 'no changed file is left'); assert.deepEqual(await offered(), ['plan-original']);
      await recipes.redo(ds.id); await datasets.flushSaves(); assert.equal((await now()).plan.andrad, 3); assert.equal((await rowsOf(ds.id))['wa:GRZ'][2], '0.3', 'and done again');
      return out.filename;
    } finally { for (const id of made) await datasets.remove(id); }
  }), 90000);

  test('xplan-ops: an XPlanArchiv is given out with the one file written anew and every other file as it came (P-2792)', async (assert) => keeping(async () => {
    const { ops } = await load(); const zip = D.require('platform/storage/zip'); const exporter = D.require('io/export'); await country.set('DE'); const junk = new Uint8Array(5000).map((_v, i) => (i * 7919) % 251);
    const whole = await zip.createZip({ 'Anlagen/karte.png': junk, 'xplan.gml': make('5.4'), 'Anlagen/Begründung.pdf': junk.slice(0, 900) }); const ds = await importer.run(new File([whole], 'plan.zip'), {}, null, null);
    try {
      await ops.change(ds.id, [{ do: 'set', id: 'wa', name: 'GFZ', value: '1,1' }]); const out = await exporter.exportDataset(ds.id, 'plan-xplan'); const got = await zip.readZip(out.blob); assert.deepEqual(Object.keys(got).sort(), Object.keys(await zip.readZip(whole)).sort()); const same = (/** @type {any} */ a, /** @type {any} */ b) => a.length === b.length && a.every((/** @type {number} */ v, /** @type {number} */ i) => v === b[i]);
      assert.ok(same(got['Anlagen/karte.png'], junk) && same(got['Anlagen/Begründung.pdf'], junk.slice(0, 900)), 'the documents are the same bytes'); assert.ok(new TextDecoder().decode(got['xplan.gml']).includes('<xplan:GFZ>1.1</xplan:GFZ>')); assert.ok(/\.zip$/.test(out.filename), out.filename); return out.filename;
    } finally { await datasets.remove(ds.id); }
  }), 90000);

  test('xplan-ops: a changed plan leaves through the review, and a copy shared without its originals has not the changed file either (P-2792)', async (assert) => keeping(async () => {
    const { ops } = await load(); await D.ensure(['share', 'export']); const scan = D.require('data/share-scan'); const exporter = D.require('io/export'); await country.set('DE'); const base = { hash: [], drop: [], mask: [], side: {} }; const made = [];
    try {
      const ds = await importer.run(new File([make('6.1')], 'plan.gml'), {}, null, null); made.push(ds.id); await ops.change(ds.id, [{ do: 'set', id: 't1', name: 'text', value: 'Auskunft: Erika Muster, 030 1234567' }]); const now = await datasets.get(ds.id);
      assert.deepEqual(exporter.ownChoice(now, {}), { what: 'dataset', format: 'plan-xplan' }, 'by itself it leaves as it is now'); const copy = await scan.exportCopy(now, 'plan-xplan', base); assert.ok((await textOf(copy.blob)).includes('Erika Muster'), 'the copy as chosen');
      await assert.throws(() => scan.exportCopy(now, 'plan-xplan', Object.assign({ originals: true }, base))); const less = await datasets.importBytes(await scan.copy(ds.id, Object.assign({ originals: true }, base)), { name: 'Kopie' }, { quiet: true }); made.push(less.id);
      assert.deepEqual((await files.list(less.id)).map((/** @type {any} */ f) => f.kind), [], 'no file of the plan is left in it'); assert.ok(!ops.editable(await datasets.get(less.id)), 'and nothing to change'); return 'ok';
    } finally { for (const id of made) await datasets.remove(id); }
  }), 60000);

  test('xplan-form: in Bearbeta the plan\'s figures, uses and texts are changed in its own file with Germany\'s package, and nothing of it is there with another (P-2792)', async (assert) => keeping(async () => {
    await load(); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search); let id = '';
    const at = (/** @type {string} */ s) => /** @type {any} */ (root.querySelector('.dm-right ' + s));
    try {
      await country.set('NO'); const shell = await D.require('app').start(root); const ds = await importer.run(new File([make('6.0')], 'plan.gml'), {}, null, null); id = ds.id; await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'in the store'); shell.store.set({ selectedId: id });
      await shell.activate('bearbeta'); await waitFor(() => at('[data-plan-about]'), 15000, 'shown under Norway\'s package'); await new Promise((r) => setTimeout(r, 300)); assert.ok(!at('[data-xplan-section]'), 'nothing to change it with');
      const list = async () => (await D.require('data/commands').run('list_operations', { group: 'plan' })); const has = (/** @type {any} */ x) => JSON.stringify(x).includes('xplan_edit'); assert.ok(!has(await list()), 'nor in the list of operations');
      await country.set('DE'); await shell.activate('hantera'); await shell.activate('bearbeta'); await waitFor(() => at('[data-xplan-section="plan"]') && at('[data-xplan-section="state"] [data-xplan-check]'), 15000, 'the plan\'s sections'); assert.ok(has(await list()), 'and the operation');
      at('[data-xplan-check]').click(); await waitFor(() => at('[data-xplan-tried="0"]'), 15000, 'checked'); assert.ok(at('[data-xplan-untried]').textContent.includes(t('xplan.untried.schema')), 'it says what was not tried');
      const field = at('[data-xplan-section="plan"] [data-xplan-field="nummer"]'); assert.equal(field.value, '12-3'); field.value = '12-4'; at('[data-xplan-section="plan"] [data-xplan-save]').click(); await waitFor(() => at('[data-xplan-changed="1"]') && at('[data-xplan-changes]'), 15000, 'one object changed'); assert.ok(at('[data-xplan-changes]').textContent.includes('12-3 → 12-4'), at('[data-xplan-changes]').textContent);
      assert.equal((await datasets.get(id)).plan.beteckning, '12-4', 'the plan\'s own data follow');
      return 'ok';
    } finally { if (id) await datasets.remove(id); history.replaceState(null, '', location.pathname + location.search); root.remove(); }
  }), 90000);

  test('xplan-form: on the map a shared corner moves in both areas, and a new area is drawn into the plan (P-2792)', async (assert) => keeping(async () => {
    const { edit, checks, ops } = await load(); await D.ensure(['bearbeta']); const geo = D.require('data/geo'); const olh = D.require('tests/ol-helpers'); await country.set('DE'); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    const part = (/** @type {string} */ css) => { const el = document.createElement('div'); el.style.cssText = 'position:fixed; top:0; height:700px; overflow:hidden;' + css; document.body.appendChild(el); return el; }; const slots = { center: part('left:0; width:900px; display:flex; flex-direction:column;'), right: part('left:900px; width:360px; overflow:auto;') }; let id = ''; let view = /** @type {any} */ (null);
    const q = (/** @type {string} */ sel) => /** @type {any} */ (slots.right.querySelector(sel)); const ll = (/** @type {number} */ x, /** @type {number} */ y) => geo.toWgs84({ type: 'Point', coordinates: [E0 + x, N0 + y] }, 'EPSG:25832').coordinates; const pick = (/** @type {string} */ oid) => view.pick([view.state.rows.find((/** @type {any} */ r) => r.objektid === oid)]);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); const ds = await importer.run(new File([make('6.0')], 'plan.gml'), {}, null, null); id = ds.id;
      view = D.require('ui/bearbeta/plan-view').create(shell.ctx, { onTable() {}, tileFactory: () => ({}) }); await view.render(await datasets.get(id), slots); await waitFor(() => view.handle && q('[data-xplan-section="plan"]'), 15000, 'shown'); const tool = () => view.handle.el.getAttribute('data-xplan-tool');
      pick('gr'); (await waitFor(() => q('[data-xplan-object="BP_GruenFlaeche"]') && q('[data-xplan-shape]'), 8000, 'the green area\'s form')).click(); await waitFor(() => tool() === 'shape', 5000, 'its corners');
      view.handle.view.fit(olh.extentOf(view, ll(-20, -20), ll(220, 120)), { duration: 0 }); await olh.drag(view, ll(100, 100), ll(90, 100)); (await waitFor(() => q('[data-xplan-shape-save]'), 5000, 'Spara formen')).click(); await waitFor(async () => (await datasets.get(id)).plan.andrad, 10000, 'saved');
      let doc = await ops.openPlan(id); const corner = (/** @type {string} */ oid) => edit.runs(edit.shapeNode(doc, doc.byId.get(oid))).flatMap((/** @type {any} */ r) => edit.points(doc, r).list.map((/** @type {any} */ p) => p.xy.map((/** @type {number} */ v, /** @type {number} */ i) => Math.round(v - (i ? N0 : E0))).join())); assert.ok(corner('gr').includes('90,100') && corner('wa').includes('90,100') && !corner('wa').includes('100,100'), 'in both: ' + corner('wa').join(' '));
      let r = await checks.check(doc.text); assert.deepEqual([wrongOf(r), r.cover], [[], 'tried'], 'still covered without gap or overlap');
      await olh.settled(view, id); view.handle.view.fit(olh.extentOf(view, ll(-20, -20), ll(220, 120)), { duration: 0 }); const type = await waitFor(() => q('[data-xplan-new-class]'), 8000, 'Lägg till'); type.value = 'BP_UeberbaubareGrundstuecksFlaeche'; type.dispatchEvent(new CustomEvent('change', { bubbles: true, detail: { value: type.value } })); (await waitFor(() => q('[data-xplan-draw]'), 5000, 'Rita ytan')).click(); await waitFor(() => tool() === 'draw', 5000, 'drawing');
      for (const at of [ll(10, 50), ll(60, 50), ll(60, 90), ll(10, 90), ll(10, 50)]) await olh.clickAt(view, at); await waitFor(() => q('[data-xplan-object="BP_UeberbaubareGrundstuecksFlaeche"]'), 10000, 'the new area chosen');
      doc = await ops.openPlan(id); assert.equal(doc.list.filter((/** @type {any} */ n) => n.local === 'BP_UeberbaubareGrundstuecksFlaeche').length, 2); r = await checks.check(doc.text); assert.deepEqual(wrongOf(r), []); assert.ok(!tool(), 'the tool is put down'); return 'ok';
    } finally { if (view) view.destroy(); if (id) await datasets.remove(id); slots.center.remove(); slots.right.remove(); root.remove(); }
  }), 90000);

  test('xplan-edit: what an area is for is read and changed for every use of both plans, where each version keeps it (P-2823, P-2827)', async (assert) => {
    const { edit, names, checks, docs } = await load(); const words = D.require('data/xplan-words'); const { box, area } = D.require('tests/fixtures/xplan-plan'); let n = 0; const wrong = async (/** @type {string} */ s) => (await checks.check(s)).findings.filter((/** @type {any} */ f) => f.level === 'wrong').map((/** @type {any} */ f) => `${f.what} ${f.name}`);
    const USES = { BP: ['BP_GruenFlaeche', 'BP_GemeinbedarfsFlaeche', 'BP_WaldFlaeche', 'BP_LandwirtschaftsFlaeche', 'BP_Landwirtschaft', 'BP_SpielSportanlagenFlaeche', 'BP_VerEntsorgung', 'BP_VerkehrsflaecheBesondererZweckbestimmung', 'BP_GewaesserFlaeche', 'BP_WasserwirtschaftsFlaeche'], FP: ['FP_Gruen', 'FP_Gemeinbedarf', 'FP_WaldFlaeche', 'FP_LandwirtschaftsFlaeche', 'FP_Landwirtschaft', 'FP_SpielSportanlage', 'FP_VerEntsorgung', 'FP_Strassenverkehr', 'FP_Gewaesser', 'FP_Wasserwirtschaft'] };
    for (const version of names.VERSIONS) for (const kind of ['BP', 'FP']) for (const cls of USES[/** @type {'BP'} */ (kind)]) {
      if (names.absent(cls, version)) continue; const src = make(version, kind).replace(new RegExp(`(</?xplan:)${kind === 'BP' ? 'BP_GruenFlaeche' : 'FP_Gruen'}\\b`, 'g'), `$1${cls}`); const at = `${cls} ${version}`; const pu = names.purposeOf(cls, version); const all = names.codesOf(pu.list, version); const fine = all.find((/** @type {string} */ c) => c.length > 4); const many = names.manyPurposes(cls, version);
      const want = many ? [all[0], fine || all[1]] : [all[0]]; assert.ok(want.every((c) => words.wordOf(pu.list, c, version)), at + ' in words'); const got = edit.change(src, [{ do: 'purpose', id: 'gr', codes: want }]); const doc = edit.open(got.text); const has = edit.purposesOf(doc, doc.byId.get('gr')); assert.deepEqual(has.map((/** @type {any} */ x) => x.code), want, at); assert.deepEqual(await wrong(got.text), [], at); assert.equal(edit.patch(got.text, got.back).text, src, at);
      const less = edit.change(got.text, [{ do: 'purpose', id: 'gr', codes: want.slice(1) }]).text; assert.deepEqual(await wrong(less), [], at + ' one taken away'); assert.equal(edit.change(less, [{ do: 'purpose', id: 'gr', codes: [] }]).text, src, at + ' all taken away'); if (!many) await assert.throws(async () => edit.change(src, [{ do: 'purpose', id: 'gr', codes: all.slice(0, 2) }])); n++;
    }
    const four = edit.change(make('4.0', 'FP'), [{ do: 'purpose', id: 'gr', codes: ['1000', '1600', '10002', '1200', '14006'] }]).text; const doc = edit.open(four); assert.deepEqual(edit.purposesOf(doc, doc.byId.get('gr')).map((/** @type {any} */ x) => x.el.local + ' ' + x.code), ['zweckbestimmung 1000', 'weitereZweckbestimmung1 1600', 'weitereZweckbestimmung2 1200', 'besondereZweckbestimmung 10002', 'weitereBesondZweckbestimmung1 14006'], '4.0 has a place for each'); assert.deepEqual(await wrong(four), []);
    await assert.throws(async () => edit.change(make('4.0'), [{ do: 'purpose', id: 'gr', codes: ['1000', '1200', '1400', '1600', '1800', '2000'] }])); await assert.throws(async () => edit.change(make('4.0'), [{ do: 'height', id: 'wa', index: 0, values: { h: '9' } }])); assert.deepEqual(await wrong(edit.change(make('4.0'), [{ do: 'height', id: 'wa', index: 0, values: { h: '9', hoehenbezug: '2000', bezugspunkt: '1000' } }]).text), []);
    // An area and a text made in the old versions are named the way those name each other.
    for (const version of ['4.0', '4.1']) for (const [kind, cls] of [['BP', 'BP_WaldFlaeche'], ['FP', 'FP_Gemeinbedarf']]) { const made = edit.change(make(version, kind), [{ do: 'add', class: cls, id: 'neu', geometry: area(box(120, 20, 30, 30)), covers: false, purpose: ['1000'] }, { do: 'text', id: 'tx', values: { schluessel: '9', text: 'Probe' }, for: ['neu'] }]).text; assert.deepEqual(await wrong(made), [], cls + ' ' + version); assert.ok(made.includes(`inhalt${kind[0]}Plan xlink:href="#neu"`) && made.includes(`gehoertZu${kind}_Bereich xlink:href="#b"`)); assert.ok(made.includes(version === '4.0' ? '<xplan:XP_TextAbschnitt gml:id="tx"' : `<xplan:${kind}_TextAbschnitt gml:id="tx"`)); const back = edit.change(made, [{ do: 'remove', id: 'neu' }]).text; assert.ok(!back.includes('#neu')); }
    // The reader has the same: the finer codes, the texts of a plan of any version, and what was taken over from other law.
    const read = async (/** @type {string} */ s) => (await D.require('io/importers/detaljplan').read(new File([s], 'plan.gml'))).rows; const row = (await read(four)).find((/** @type {any} */ r) => r.objektid === 'gr'); assert.ok(/Parkanlage/.test(row.innehallstyp) && /Waldcharakter/.test(row.innehallstyp) && /Tennis/.test(row.innehallstyp), row.innehallstyp);
    for (const version of ['4.0', '5.4', '6.1']) assert.ok((await read(make(version, 'FP'))).some((/** @type {any} */ r) => r.innehallstyp === 'Textliche Darstellung'), 'the texts of ' + version); const taken = make('4.1').replace(/(gml:id="gr">[\s\S]*?)gehoertZuBP_Bereich/, '$1gehoertNachrichtlichZuBereich'); assert.ok((await read(taken)).some((/** @type {any} */ r) => r.objektid === 'gr' && r.kategori === 'Nachrichtliche Übernahmen'));
    return n + ' uses';
  }, 60000);
})();
