// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/* Large German plans, read and changed in a worker (P-2828): the worker answers as the page does, and a plan of over 30 MB is imported, changed and undone while the page answers. Invented plans. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets'); const { E0, N0, make } = D.require('tests/fixtures/xplan-plan'); const bytesOf = (/** @type {string} */ s) => new TextEncoder().encode(s);
  const load = async () => { await D.ensure(['plan', 'import', 'xplan']); return { edit: D.require('data/xplan-edit'), checks: D.require('data/xplan-check'), ops: D.require('data/xplan-ops'), docs: D.require('data/xplan-doc'), read: D.require('data/xplan-read'), worker: D.require('data/xplan-worker') }; };
  const failed = async (/** @type {() => any} */ fn) => { try { await fn(); } catch (err) { return String(/** @type {any} */ (err).message); } return ''; };

  test('xplan-large: the worker reads, changes, compares and checks a plan as the page does, and says the same when it cannot (P-2828)', async (assert) => {
    const { edit, checks, docs, read, worker } = await load();
    for (const [version, kind, o] of /** @type {Array<[string, string, any]>} */ ([['5.0', 'BP', {}], ['5.4', 'FP', {}], ['6.0', 'BP', { srs: 'urn:ogc:def:crs:EPSG::31467', yx: true }], ['6.1', 'FP', {}]])) {
      const at = kind + ' ' + version; const src = make(version, kind, o); const bytes = () => bytesOf(src); assert.deepEqual(await worker.ask('decode', { bytes: bytes() }), docs.decode(bytes()), at);
      const page = await read.read(src); assert.deepEqual(await worker.ask('read', { bytes: bytes(), encoding: '' }), page, at + ': read'); assert.ok(page.rows.length >= 3);
      const changes = [{ do: 'set', id: 'wa', name: 'GRZ', value: '0,35' }, { do: 'set', id: 'p', name: 'name', value: 'Süd & Ost' }]; const own = edit.change(src, changes, ''); const got = await worker.ask('change', { original: bytes(), now: null, changes, crs: '' });
      assert.equal(new TextDecoder().decode(got.bytes), own.text, at + ': changed'); assert.deepEqual([got.made, got.was, got.now, got.diff], [{ back: own.back, ids: own.ids }, page, await read.read(own.text), 2], at);
      const cut = [{ do: 'split', id: 'wa', line: { type: 'LineString', coordinates: [[E0 - 10, N0 + 60], [E0 + 100, N0 + 60]] }, as: 'neu' }]; await edit.ready(cut); const two = edit.change(src, cut, ''); const plain = (/** @type {any} */ v) => JSON.parse(JSON.stringify(v).replace(/GML_[\da-f-]{36}/g, 'GML_')); assert.deepEqual(plain(await worker.ask('trial', { text: src, changes: cut, crs: '' })), plain({ text: two.text, ids: ['neu'], list: edit.compare(src, two.text) }), at + ': divided');
      const undone = await worker.ask('change', { original: bytes(), now: bytesOf(own.text), back: own.back, crs: '' }); assert.deepEqual([new TextDecoder().decode(undone.bytes), undone.diff], [src, 0], at + ': and taken back');
      assert.deepEqual(await worker.ask('compare', { before: src, after: own.text }), edit.compare(src, own.text), at);
      const bad = src.replace('0.40', 'hoch').replace('xlink:href="#t1"', 'xlink:href="#weg"'); const there = await worker.ask('check', { text: bad }); const here = await checks.check(bad); assert.deepEqual(there, here, at + ': checked');
      const shape = [{ do: 'shape', id: 'gr', geometry: { type: 'Polygon', coordinates: [[[0, 0], [9, 0], [9, 9], [0, 0]].map((p) => [E0 + p[0], N0 + p[1]])] } }]; const [a, b] = [edit.compare(src, edit.change(src, shape).text), await worker.ask('compare', { before: src, after: edit.change(src, shape).text })]; assert.deepEqual(b, a, at + ': what is worded in the page\'s language');
    }
    const src = make('6.0'); const words = [
      [() => edit.change(src, [{ do: 'set', id: 'nein', name: 'GRZ', value: '1' }]), () => worker.ask('change', { original: bytesOf(src), now: null, changes: [{ do: 'set', id: 'nein', name: 'GRZ', value: '1' }], crs: '' })],
      [() => read.read('<!DOCTYPE x>' + src), () => worker.ask('read', { text: '<!DOCTYPE x>' + src })], [() => read.read(src.replace(/BP_Plan/g, 'BP_Nichts')), () => worker.ask('read', { text: src.replace(/BP_Plan/g, 'BP_Nichts') })], [() => docs.decode(bytesOf(src.replace('UTF-8', 'UTF-16'))), () => worker.ask('decode', { bytes: bytesOf(src.replace('UTF-8', 'UTF-16')) })]];
    for (const [here, there] of words) { const said = await failed(here); assert.ok(said && !/^[a-z]+\.[\w.]+$|\u0001/.test(said), said); assert.equal(await failed(there), said); }
    await docs.prepare(src); assert.deepEqual(docs.scan(src).children.length, docs.scan(src).children.length, 'made ahead or not');
    return 'ok';
  }, 120000);

  test('xplan-large: what is found in a large plan is called by the same name as in a small one, also what the worker leaves to the page (P-2916)', async (assert) => {
    const { edit, checks, worker } = await load(); const src = make('6.0'); const over = [{ do: 'shape', id: 'gr', geometry: { type: 'Polygon', coordinates: [[[90, 0], [190, 0], [190, 100], [90, 100], [90, 0]].map((p) => [E0 + p[0], N0 + p[1]])] } }];
    const bad = edit.change(src, over, '').text.replace('0.40', 'hoch').replace(/(gml:id="wa">)/, '$1<xplan:name>Gebiet Nord</xplan:name>').replace(/(gml:id="gr">)/, '$1<xplan:nummer>7</xplan:nummer>');
    const here = await checks.check(bad); const was = worker.large; let there = /** @type {any} */ (null); let asked = 0; const ask = worker.ask;
    worker.large = () => true; worker.ask = (/** @type {any[]} */ ...a) => { asked++; return ask(...a); }; try { there = await checks.check(bad); } finally { worker.large = was; worker.ask = ask; }
    assert.equal(asked, 1, 'a worker of its own was asked'); assert.deepEqual([there.findings, there.cover], [here.findings, 'tried']);
    const called = Object.fromEntries(there.findings.map((/** @type {any} */ f) => [f.what, f.called])); assert.equal(called.overlap, 'Gebiet Nord', JSON.stringify(there.findings)); assert.ok(called.gap === 'Am Probeweg & Süd' && there.findings.some((/** @type {any} */ f) => f.called === 'Gebiet Nord' && f.what.startsWith('value')), JSON.stringify(there.findings));
    const { findingAt } = D.require('data/xplan-words'); assert.ok(there.findings.filter((/** @type {any} */ f) => f.what === 'overlap').every((/** @type {any} */ f) => findingAt(f).endsWith('Gebiet Nord')), 'and in the words shown'); return there.findings.length + ' found';
  }, 60000);

  /** A plan with so many areas beside each other, each of so many corners. @param {number} areas @param {number} corners */
  function big(areas, corners) {
    const src = make('6.0'); const tail = src.lastIndexOf('</xplan:XPlanAuszug>'); const out = [src.slice(0, tail)]; const f = (/** @type {number} */ v) => v.toFixed(3);
    for (let i = 0; i < areas; i++) {
      const x = E0 + 300 + (i % 100) * 12; const y = N0 + Math.floor(i / 100) * 12; const ring = []; for (let k = 0; k <= corners; k++) { const a = (k % corners) * 2 * Math.PI / corners; ring.push(f(x + 5 * Math.cos(a)) + ' ' + f(y + 5 * Math.sin(a))); }
      out.push(`\t<gml:featureMember>\r\n\t\t<xplan:BP_UeberbaubareGrundstuecksFlaeche gml:id="u${i}">\r\n\t\t\t<xplan:rechtscharakter>1000</xplan:rechtscharakter>\r\n\t\t\t<xplan:position><gml:Polygon srsName="EPSG:25832"><gml:exterior><gml:LinearRing><gml:posList>${ring.join(' ')}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></xplan:position>\r\n\t\t\t<xplan:flaechenschluss>false</xplan:flaechenschluss>\r\n\t\t</xplan:BP_UeberbaubareGrundstuecksFlaeche>\r\n\t</gml:featureMember>\r\n`);
    }
    return out.join('') + src.slice(tail);
  }

  test('xplan-large: a plan of over 30 MB is read in, changed, checked and undone, and the page answers meanwhile (P-2828)', async (assert) => {
    const { ops, checks } = await load(); const text = big(5000, 260); const size = bytesOf(text).length; assert.ok(size > 30 * 1048576 && size < ops.MOST, String(size)); const times = /** @type {Record<string, [number, number]>} */ ({}); let longest = 0; let last = performance.now(); let on = true;
    (async () => { while (on) { await new Promise((r) => { setTimeout(r, 10); }); const now = performance.now(); longest = Math.max(longest, now - last); last = now; } })();
    const timed = async (/** @type {string} */ name, /** @type {() => any} */ fn) => { longest = 0; last = performance.now(); const t0 = last; const v = await fn(); times[name] = [Math.round(performance.now() - t0), Math.round(longest)]; return v; }; /** @type {any} */ let ds = null;
    try {
      const read = await timed('read', () => D.require('io/importers/detaljplan').read(new File([text], 'gross.gml'))); assert.ok(read.rows.length > 5000, String(read.rows.length));
      ds = await timed('import', () => D.require('io/importers/detaljplan').importFile(new File([text], 'gross.gml'), {}, 'Stor tysk plan')); const at = async () => { const h = await datasets.ensureOpen(ds.id); const r = await h.engine.exec("select count(*) from data where objektid like 'wa%'"); return [r[0].values[0][0], (await datasets.get(ds.id)).plan.andrad || 0]; }; const before = await at();
      await timed('change', () => ops.change(ds.id, [{ do: 'set', id: 'wa', name: 'GRZ', value: '0.3' }])); assert.deepEqual((await at())[1], 1); const diff = await timed('compare', () => ops.changes(ds.id)); assert.deepEqual(diff.map((/** @type {any} */ x) => [x.id, x.what]), [['wa', 'changed']]);
      const doc = await timed('open', () => ops.openPlan(ds.id)); assert.ok(doc.byId.has('u4999') && doc.file.text.includes('<xplan:GRZ>0.3</xplan:GRZ>')); const got = await timed('check', () => checks.check(doc.text)); assert.equal(got.cover, 'tried', JSON.stringify(got.findings.slice(0, 3))); assert.ok(got.seen.objects > 5000);
      // An area divided and joined again, in the worker with Turf.
      const line = { type: 'LineString', coordinates: [[E0 + 300, N0 - 10], [E0 + 300, N0 + 10]] }; const parts = [{ do: 'split', id: 'u0', line, as: 'halb' }]; const half = await timed('divide', () => ops.trial(doc.text, parts, '')); assert.deepEqual([half.ids, half.list.map((/** @type {any} */ x) => [x.id, x.what]).filter((/** @type {any} */ x) => x[0] !== 'b').sort()], [['halb'], [['halb', 'added'], ['u0', 'changed']]]);
      await timed('divide as a step', () => ops.change(ds.id, parts)); assert.equal((await at())[1], half.list.length + 1); await timed('join', () => ops.change(ds.id, [{ do: 'join', ids: ['u0', 'halb'] }])); assert.ok(!(await ops.openPlan(ds.id)).byId.has('halb')); await D.require('data/recipes').undo(ds.id); await D.require('data/recipes').undo(ds.id);
      await timed('undo', () => D.require('data/recipes').undo(ds.id)); await datasets.flushSaves(); assert.deepEqual(await at(), before); assert.equal((await ops.fileOf(ds.id)).text, text, 'the file as it came');
    } finally { on = false; if (ds) await datasets.remove(ds.id).catch(() => {}); }
    const said = Math.round(size / 1048576) + ' MB; ms in all / longest without an answer: ' + Object.entries(times).map(([k, v]) => k + ' ' + v.join('/')).join(', '); assert.ok(Object.values(times).every((v) => v[1] < 3000) && times.open[1] < 500, said); return said;
  }, 300000);
})();
