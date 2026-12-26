// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/* A German plan through the whole app (P-2792, P-2797): from a file, a link or a service's answer, checked, analysed and given out. The plans are invented. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const country = D.require('data/country'); const datasets = D.require('data/datasets'); const importer = D.require('io/import');
  const { make } = D.require('tests/fixtures/xplan-plan'); const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
  /** Swedish rules and Swedish sources, which a German plan never answers to. */
  const SWEDISH = /BFS|PBL|Boverket|Planbestämmelsekatalog|katalogreferens|genomförandetid|laga kraft|Redigera planen/i;
  const keeping = async (/** @type {() => Promise<any>} */ fn) => { const was = country.choice(); try { return await fn(); } finally { await country.set(was); } };
  const textOf = async (/** @type {Blob} */ b) => new TextDecoder().decode(await b.arrayBuffer());
  const read = (/** @type {string} */ src, /** @type {string} */ name = 'plan.gml') => importer.run(new File([src], name), {}, null, null);
  async function waitFor(/** @type {() => any} */ fn, timeoutMs = 15000, label = 'condition') { const start = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - start > timeoutMs) throw new Error('Timed out: ' + label); await new Promise((r) => setTimeout(r, 30)); } }

  test('xplan-chain: a plan comes from a link and from a service\'s answer as from a file, and is given out as it came (P-2797)', async (assert) => keeping(async () => {
    await country.set('DE'); await D.ensure(['plan', 'import', 'export', 'xplan']); const consent = D.require('platform/consent'); const links = D.require('io/url-import'); const exporter = D.require('io/export'); const made = [];
    const src = make('6.0'); const answer = src.replace(/<xplan:XPlanAuszug ([^>]*)>/, '<wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" $1 numberMatched="9" numberReturned="9">').replace('</xplan:XPlanAuszug>', '</wfs:FeatureCollection>').replace(/gml:featureMember/g, 'wfs:member');
    consent.setAsker(async () => ({ allow: true, remember: false })); D.net.virtual('tests/xplan-link.gml', () => Promise.resolve({ kind: 'text', data: src, type: 'application/gml+xml' })); D.net.virtual('tests/xplan-wfs', () => Promise.resolve({ kind: 'text', data: answer, type: 'application/gml+xml' }));
    try {
      const rows = [];
      for (const [at, whole] of [['tests/xplan-link.gml', src], ['tests/xplan-wfs?service=WFS&request=GetFeature', answer]]) {
        const ds = await importer.run(await links.fetchFile('dataspatium-asset://' + at), {}, null, null); made.push(ds.id); const now = await datasets.get(ds.id); rows.push(now.rowCount); assert.deepEqual([now.kind, now.plan.land, now.plan.xplan], ['plan', 'DE', '6.0'], at);
        assert.equal(await textOf((await exporter.exportDataset(ds.id, 'plan-original')).blob), whole, at + ': given out as it came');
        const got = await D.require('data/kind-checks').run(now, 'plan'); const found = got[0].findings.filter((/** @type {any} */ f) => f.status === 'fail' || f.status === 'warn').map((/** @type {any} */ f) => f.params.rule); assert.deepEqual(found, whole === src ? [] : ['service'], at + ': a service\'s answer is said to be no whole plan file');
      }
      assert.equal(rows[0], rows[1]); return rows[0] + ' rows';
    } finally { consent.setAsker(/** @type {any} */ (null)); for (const id of made) await datasets.remove(id); }
  }), 60000);

  test('xplan-chain: a German plan is checked in its own file and never against Swedish rules, and with another country only as any plan (P-2792)', async (assert) => keeping(async () => {
    await country.set('DE'); await D.ensure(['plan', 'import', 'xplan', 'kontrollera']); const checks = D.require('data/kind-checks'); const commands = D.require('data/commands'); const made = [];
    try {
      for (const kind of ['BP', 'FP']) {
        const ds = await read(make('6.0', kind)); made.push(ds.id); const now = await datasets.get(ds.id); assert.deepEqual((now.plan.olast || []).map((/** @type {any} */ x) => x.klass), ['Ding'], kind + ': a written provision is read'); const ids = async () => (await checks.run(now, 'plan')).map((/** @type {any} */ s) => s.id);
        const all = await checks.run(now, 'plan'); assert.equal(all[0].id, 'xplan'); const said = all.flatMap((/** @type {any} */ s) => [t(s.title), ...s.findings.map((/** @type {any} */ f) => t(f.key, f.params))]); assert.ok(!said.some((/** @type {string} */ x) => SWEDISH.test(x)), kind + ': ' + said.filter((/** @type {string} */ x) => SWEDISH.test(x)).join(' | '));
        assert.deepEqual(all.flatMap((/** @type {any} */ s) => s.findings).filter((/** @type {any} */ f) => f.status === 'fail').map((/** @type {any} */ f) => f.key), [], kind + ': nothing wrong'); assert.ok(all[0].findings.some((/** @type {any} */ f) => f.key === 'xplan.check.untried' && f.status === 'info'), 'what was not tried is said, and is no pass');
        const run = (await commands.run('run_check', { dataset: ds.id, check: kind === 'BP' ? 'check.plan' : 'check.comprehensive_plan' })).result; assert.ok(run.untried.some((/** @type {any} */ u) => JSON.stringify(u).includes(t('xplan.untried.schema'))), JSON.stringify(run.untried)); assert.ok(run.status !== 'none', 'never said to be without faults');
        // One name for the check (B-404): what each finding is about and what was changed come with the same answer.
        const again = async () => (await commands.run('run_check', { dataset: ds.id, check: run.address })).result; assert.deepEqual([run.details.version, run.details.findings, run.details.cover, run.details.changes], ['6.0', [], 'tried', []], kind); assert.ok(!commands.list().some((/** @type {any} */ c) => c.name === 'check_xplan'));
        await D.require('data/xplan-ops').change(ds.id, [{ do: 'set', id: 'wa', name: 'GRZ', value: '0,3' }]); const after = await again(); assert.deepEqual(after.details.changes.map((/** @type {any} */ c) => c.id + ' ' + c.what), ['wa changed'], JSON.stringify(after.details.changes));
        await country.set('NO'); assert.equal((await again()).details, undefined); assert.ok(!(await ids()).includes('xplan'), kind + ': nothing German under Norway\'s package'); await country.set('DE');
      }
      const bad = await read(make('6.0').replace('<xplan:Z>2</xplan:Z>', '<xplan:Z>zwei</xplan:Z>'), 'falsch.gml'); made.push(bad.id); const found = (await checks.run(await datasets.get(bad.id), 'plan'))[0].findings.filter((/** @type {any} */ f) => f.status === 'fail');
      const told = (await commands.run('run_check', { dataset: bad.id, check: 'check.plan' })).result; assert.deepEqual(told.details.findings.map((/** @type {any} */ f) => [f.level, f.what, f.id, f.name, f.value]), [['wrong', 'value.whole', 'wa', 'Z', 'zwei']], 'the finding with its object, property and value');
      assert.equal(found.length, 1); assert.ok(found[0].params.what.includes('zwei') && found[0].objects[0].objektid, JSON.stringify(found[0])); return 'ok';
    } finally { for (const id of made) await datasets.remove(id); }
  }), 90000);

  test('xplan-chain: Kontrollera and Analysera show a German plan without Swedish rules, and its papers and tables are given out (P-2792)', async (assert) => keeping(async () => {
    await country.set('DE'); await D.ensure(['plan', 'import', 'export', 'xplan']); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search); let id = '';
    const exporter = D.require('io/export'); const center = () => /** @type {any} */ (root.querySelector('.dm-center')).innerText;
    try {
      const shell = await D.require('app').start(root); const ds = await read(make('6.0')); id = ds.id; await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'in the store'); shell.store.set({ selectedId: id });
      await shell.activate('kontrollera'); await waitFor(() => root.querySelector('[data-card="kind-xplan"]') && root.querySelector('[data-card="kind-structure"]'), 15000, 'the plan\'s checks'); assert.ok(!SWEDISH.test(center()), center());
      await shell.activate('analysera'); await waitFor(() => center().includes(t('plan.tool.about.summary.abroad')) || root.textContent?.includes(t('plan.tool.about.summary.abroad')), 15000, 'the summary'); assert.ok(!SWEDISH.test(center()), center());
      const out = []; const now = await datasets.get(id); const offered = exporter.formatsFor(now, { geometry: true }).filter((/** @type {any} */ f) => !f.unavailable).map((/** @type {any} */ f) => f.id);
      for (const f of ['csv', 'xlsx', 'geojson', 'gpkg', 'kml', 'dxf', 'plan-sheet', 'plan-sheet-svg', 'plan-provisions', 'plan-original']) { assert.ok(offered.includes(f), f + ' is offered'); const got = await exporter.exportDataset(id, f); assert.ok(got.blob.size > 100, f + ' is written'); out.push(f + ' ' + got.blob.size);
        if (f === 'plan-provisions') { const parts = await D.require('platform/storage/zip').readZip(new Uint8Array(await got.blob.arrayBuffer())); const words = new TextDecoder().decode(parts['word/document.xml']).replace(/<[^>]+>/g, ' '); assert.ok(!SWEDISH.test(words), words.slice(0, 3000)); assert.ok(words.includes('Gartenbaubetriebe'), 'its own words'); }
        if (f === 'plan-sheet-svg') { const svg = await textOf(got.blob); assert.ok(!SWEDISH.test(svg), (SWEDISH.exec(svg) || [''])[0] + ' on the sheet'); } }
      return out.join(', ');
    } finally { if (id) await datasets.remove(id); history.replaceState(null, '', location.pathname + location.search); root.remove(); }
  }), 120000);

  test('xplan-chain: a service\'s answer becomes a plan file, with nested answers, objects sent twice and references by address, as one step that is undone (P-2826)', async (assert) => keeping(async () => {
    await country.set('DE'); await D.ensure(['plan', 'import', 'export', 'xplan']); const edit = D.require('data/xplan-edit'); const checks = D.require('data/xplan-check'); const commands = D.require('data/commands'); const src = make('6.0'); const members = Array.from(src.matchAll(/<gml:featureMember>([\s\S]*?)<\/gml:featureMember>/g), (m) => m[1].trim()); const plan = members.filter((m) => /^<xplan:BP_(Plan|Bereich)/.test(m)); const rest = members.filter((m) => !plan.includes(m) && !/^<eigen/.test(m));
    const box = (/** @type {string} */ inner, /** @type {number} */ n, attrs = '') => `<wfs:FeatureCollection timeStamp="2026-01-01T00:00:00Z" numberMatched="${n}" numberReturned="${n}"${attrs}>${inner}</wfs:FeatureCollection>`; const own = members.find((m) => /^<eigen/.test(m)) || ''; const spaces = ' xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:xplan="http://www.xplanung.de/xplangml/6/0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.opengis.net/wfs/2.0 http://schemas.opengis.net/wfs/2.0/wfs.xsd"';
    const member = (/** @type {string} */ m) => `<wfs:member>${m}</wfs:member>`; const answer = '<?xml version="1.0" encoding="UTF-8"?>\n' + box(member(box(plan.map(member).join('\n'), 2)) + member(box(rest.concat(plan[1]).map(member).join('\n') + member(own), rest.length + 2, ' xmlns:eigen="urn:beispiel"')), members.length, spaces).replace('xlink:href="#t1"', 'xlink:href="https://dienst.example/wfs?service=WFS&amp;request=GetFeature&amp;resourceid=t1"');
    const made = edit.change(answer, [{ do: 'whole', id: 'ny' }]); const doc = edit.open(made.text); assert.equal(edit.patch(made.text, made.back).text, answer, 'taken back to the same answer'); assert.deepEqual([doc.root.name, doc.root.attrs['gml:id'], doc.list.length, new Set(doc.list.map((/** @type {any} */ n) => n.local)).has('Ding')], ['xplan:XPlanAuszug', 'ny', members.length, true]); assert.ok(!/wfs|schemaLocation|numberMatched/i.test(made.text), 'nothing of the service is left'); assert.ok(made.text.includes('xmlns:eigen="urn:beispiel"') && made.text.includes('refTextInhalt xlink:href="#t1"'));
    assert.deepEqual((await checks.check(made.text)).findings, [], 'the checks find nothing'); const first = await checks.check(answer); assert.ok(first.findings.some((/** @type {any} */ f) => f.what === 'service') && first.findings.some((/** @type {any} */ f) => f.what === 'away'), 'the reference by address is told');
    const no = (/** @type {string} */ s) => { try { edit.change(s, [{ do: 'whole' }]); } catch (err) { return String(/** @type {any} */ (err).message); } return ''; }; assert.equal(no(src), D.t('xplan.err.iswhole')); assert.equal(no(answer.replace(`numberMatched="${members.length}"`, 'numberMatched="400"')), D.t('xplan.err.partial', { n: members.length, all: 400 })); assert.equal(no(box('', 0, spaces)), D.t('xplan.err.empty'));
    const ds = await importer.run(new File([answer], 'svar.gml'), {}, null, null);
    try {
      const got = await commands.run('change_plan', { dataset: ds.id, steps: JSON.stringify([{ tool: 'make_plan_file' }]), note: null }, { approve: async () => true }); assert.ok(got.ok && got.result.done, JSON.stringify(got)); const now = await datasets.get(ds.id); assert.equal(now.plan.andrad, 2, 'two differences: the wrapping and the reference');
      const file = await textOf((await D.require('io/export').exportDataset(ds.id, 'plan-xplan')).blob); assert.ok(/<xplan:XPlanAuszug /.test(file), 'the plan is given out as a file'); const back = await commands.run('undo', { dataset: ds.id }, { approve: async () => true }); assert.ok(back.ok, back.error); assert.ok(!(await datasets.ensureOpen(ds.id)).meta.plan.andrad, 'and it is the answer again');
    } finally { await datasets.remove(ds.id); }
    return doc.list.length + ' objects';
  }), 60000);
})();
