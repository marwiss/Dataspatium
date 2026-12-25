// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/* Changes in a German plan's own file (P-2792): data/xplan-edit, data/xplan-check, data/xplan-ops, the form and the export. The plans are invented. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const country = D.require('data/country'); const datasets = D.require('data/datasets'); const files = D.require('data/dataset-files'); const importer = D.require('io/import');
  const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
  const E0 = 480000; const N0 = 5524000; const G = (/** @type {number[][]} */ a) => a.map((p) => [E0 + p[0], N0 + p[1]]); const area = (/** @type {number[][]} */ a) => ({ type: 'Polygon', coordinates: [G(a.concat([a[0]]))] });
  const box = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  /** A plan of any version, in the layout of a file from another program, with things the app does not know. @param {string} version @param {string} [kind] @param {any} [o] */
  function make(version, kind = 'BP', o = {}) {
    const six = version >= '6'; const F = kind === 'FP'; const nl = '\r\n'; const srs = o.srs || 'EPSG:25832'; const pt = (/** @type {number[]} */ p) => { const a = (E0 + p[0]).toFixed(3); const b = (N0 + p[1]).toFixed(3); return o.yx ? `${b} ${a}` : `${a} ${b}`; };
    const poly = (/** @type {number[][]} */ a) => `<gml:Polygon srsName="${srs}"><gml:exterior><gml:LinearRing><gml:posList>${a.concat([a[0]]).map(pt).join(' ')}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon>`;
    const x = (/** @type {string} */ n, /** @type {string} */ id, /** @type {string[]} */ parts) => `\t<gml:featureMember>${nl}\t\t<xplan:${n} gml:id="${id}">${parts.map((p) => `${nl}\t\t\t${p}`).join('')}${nl}\t\t</xplan:${n}>${nl}\t</gml:featureMember>${nl}`; const v = (/** @type {string} */ n, /** @type {string} */ s) => `<xplan:${n}>${s}</xplan:${n}>`; const ref = (/** @type {string} */ n, /** @type {string} */ id) => `<xplan:${n} xlink:href="#${id}"/>`;
    const law = F && six ? '3000' : '1000'; const place = (/** @type {string} */ cls, /** @type {string} */ id, /** @type {number[][]} */ a, /** @type {boolean} */ covers, /** @type {string[]} */ parts, /** @type {string[]} */ texts = []) => x(cls, id, [v('gliederung1', id), ref('gehoertZuBereich', 'b'), v('rechtscharakter', law), ...texts.map((q) => ref('refTextInhalt', q)), `<xplan:position>${poly(a)}</xplan:position>`, v('flaechenschluss', String(covers)), ...parts]);
    const text = (/** @type {string} */ id, /** @type {string} */ key, /** @type {string} */ s) => x((six ? 'XP' : kind) + '_TextAbschnitt', id, [v('schluessel', key), v('text', s), v('rechtscharakter', law)]); const ids = F ? ['wa', 'gr'] : ['wa', 'ub', 'gr'];
    return `<?xml version="1.0" encoding="UTF-8"?>${nl}<!-- aus einem anderen Programm > unverändert -->${nl}<xplan:XPlanAuszug xmlns:xplan="http://www.xplanung.de/xplangml/${version.replace('.', '/')}" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:eigen="urn:beispiel" gml:id="a">${nl}`
      + `\t<gml:boundedBy><gml:Envelope srsName="${srs}"><gml:lowerCorner>${pt([0, 0])}</gml:lowerCorner><gml:upperCorner>${pt([200, 100])}</gml:upperCorner></gml:Envelope></gml:boundedBy>${nl}`
      + x(kind + '_Plan', 'p', [v('name', 'Am Probeweg &amp; Süd'), v('nummer', '12-3'), '<!-- Hinweis -->', `<xplan:raeumlicherGeltungsbereich>${poly(box(0, 0, 200, 100))}</xplan:raeumlicherGeltungsbereich>`, ref('texte', 't2'), `<xplan:gemeinde><xplan:XP_Gemeinde>${v('ags', '06999001')}${v('gemeindeName', 'Musterstadt')}</xplan:XP_Gemeinde></xplan:gemeinde>`, v('planArt', F ? '1000' : '10001'), v('rechtsstand', '4000'), ref('bereich', 'b')])
      + x(kind + '_Bereich', 'b', [v('nummer', '0'), ...ids.map((i) => ref('planinhalt', i)), ref('gehoertZuPlan', 'p')])
      + (F ? place('FP_BebauungsFlaeche', 'wa', box(0, 0, 100, 100), true, [v('GRZ', '0.40'), v('allgArtDerBaulNutzung', '1000')], ['t1']) + place('FP_Gruen', 'gr', box(100, 0, 100, 100), true, [])
        : place('BP_BaugebietsTeilFlaeche', 'wa', box(0, 0, 100, 100), true, [v('GFZ', '0.8'), v('GRZ', '0.40'), v('Z', '2'), v('besondereArtDerBaulNutzung', '1200'), v('bauweise', '1000'), '<eigen:notiz art="x"><![CDATA[bleibt < so >]]></eigen:notiz>'], ['t1']) + place('BP_UeberbaubareGrundstuecksFlaeche', 'ub', box(10, 10, 60, 30), false, []) + place('BP_GruenFlaeche', 'gr', box(100, 0, 100, 100), true, []))
      + text('t1', '1.1', 'Gartenbaubetriebe sind nicht zulässig.') + text('t2', '2', 'Niederschlagswasser ist zu versickern.') + `\t<gml:featureMember><eigen:Ding gml:id="z"><eigen:wert>1</eigen:wert></eigen:Ding></gml:featureMember>${nl}</xplan:XPlanAuszug>${nl}<!-- Ende -->`;
  }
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
    }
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
    assert.ok(/4\.1/.test(fails(() => edit.change(make('4.1'), [{ do: 'set', id: 'wa', name: 'GRZ', value: '1' }]))), 'an older version is named and refused');
    // Arcs, and northing first.
    const arc = six.replace(/<gml:exterior><gml:LinearRing><gml:posList>([^<]*)<\/gml:posList><\/gml:LinearRing><\/gml:exterior>(?=<\/gml:Polygon><\/xplan:position>)/, '<gml:exterior><gml:Ring><gml:curveMember><gml:Curve><gml:segments><gml:ArcString><gml:posList>$1</gml:posList></gml:ArcString></gml:segments></gml:Curve></gml:curveMember></gml:Ring></gml:exterior>'); assert.equal(fails(() => edit.change(arc, [{ do: 'shape', id: 'wa', geometry: area(box(0, 0, 50, 50)) }])), t('xplan.err.arc'));
    const yx = make('6.0', 'BP', { srs: 'urn:ogc:def:crs:EPSG::31467', yx: true }); assert.ok(edit.crsOf(edit.open(yx)).code === 31467); const moved = edit.change(yx, [{ do: 'shape', id: 'ub', geometry: area(box(10, 10, 50, 30)) }]).text; assert.ok(moved.includes(`${N0 + 10}.000 ${E0 + 10}.000 ${N0 + 10} ${E0 + 60} `), 'northing first stays so, and a corner that stands keeps its digits');
    return 'ok';
  }, 60000);

  test('xplan-check: what the app looks at is found, and it says what it does not look at (P-2792)', async (assert) => {
    const { checks } = await load(); const src = make('6.0'); const find = async (/** @type {string} */ a, /** @type {string} */ b) => { assert.ok(src.includes(a), a); const r = await checks.check(a.startsWith('XP_') ? src.replace(a, b).replace('</xplan:XP_Text', '</xplan:BP_Text') : src.replace(a, b)); return r.findings.map((/** @type {any} */ f) => f.what); };
    /** @type {[string, string, string][]} */ const list = [['gml:id="t2"', 'gml:id="t1"', 'twice'], ['xlink:href="#t1"', 'xlink:href="#weg"', 'lost'], ['<xplan:refTextInhalt xlink:href="#t1"/>', '<xplan:refTextInhalt xlink:href="#gr"/>', 'sort'], ['<xplan:planinhalt xlink:href="#ub"/>', '', 'oneway'], ['<xplan:GRZ>0.40</xplan:GRZ>', '<xplan:GRZ>hoch</xplan:GRZ>', 'value.number'], ['<xplan:Z>2</xplan:Z>', '<xplan:Z>2.5</xplan:Z>', 'value.whole'],
      ['<xplan:bauweise>1000', '<xplan:bauweise>77', 'value.code'], ['<xplan:Z>2</xplan:Z>', '<xplan:Z>2</xplan:Z><xplan:GFmin>10</xplan:GFmin>', 'value.nouom'], ['<xplan:nummer>12-3</xplan:nummer>', '<xplan:nummer>12-3</xplan:nummer><xplan:inkrafttretensDatum>1.6.2024</xplan:inkrafttretensDatum>', 'value.date'], ['<xplan:planArt>10001</xplan:planArt>', '', 'missing'], ['XP_TextAbschnitt gml:id="t1"', 'BP_TextAbschnitt gml:id="t1"', 'class']];
    for (const [a, b, what] of list) { const got = await find(a, b); assert.ok(got.includes(what), `${what}: ${got.join(' ') || 'nothing'}`); }
    const shape = async (/** @type {number[][]} */ a) => { const { edit } = await load(); const r = await checks.check(edit.change(src, [{ do: 'shape', id: 'gr', geometry: area(a) }]).text); return r.findings.map((/** @type {any} */ f) => [f.what, Math.round(f.value * 10) / 10]); };
    assert.deepEqual(await shape(box(90, 0, 110, 100)), [['overlap', 1000]]); assert.deepEqual(await shape(box(110, 0, 90, 100)), [['gap', 1000]]); assert.deepEqual(await shape(box(100, 0, 110, 100)), [['outside', 1000]]); assert.ok((await shape([[100, 0], [200, 100], [200, 0], [100, 90]])).some((/** @type {any} */ x) => x[0] === 'shape.crossed'));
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
})();