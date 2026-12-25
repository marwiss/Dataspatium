// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what a foreign file loses on its way into the app (P-486): the words for what IfcOpenShell could not read (data/read-loss),
 * a file cut off before its end, told in Inhämta's preview and by model health, and, with the real Pyodide (`?python=1` or cached
 * components), the wheel's comparison of the file with what was read. tests/ai-change.test.js tries the question at Godkänn. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { house, guid } = D.require('tests/house-fixture');
  const { t } = D.require('ui/i18n');
  const created = [];
  const bytesOf = (text) => new TextEncoder().encode(text);
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };

  test('read loss: a file that ends in the middle is told of, and the account of what was not read has a line per kind (P-486)', async (assert) => {
    const { any, lines } = D.require('data/read-loss');
    const step = D.require('data/ifc-step'); const health = await D.ensure(['draw'], () => D.require('analysis/model-health'));
    const { text } = house();
    const cut = text.slice(0, text.lastIndexOf('ENDSEC;'));
    assert.deepEqual([(await step.summary(bytesOf(text))).cut, (await step.summary(bytesOf(cut))).cut, (await step.summary(bytesOf(text.replace('END-ISO-10303-21;', '')))).cut], [undefined, true, true]);
    const preview = await D.require('io/importers/model').preview(new File([cut], 'avhuggen.ifc'));
    assert.equal(preview.model.cut, true, 'told before the import');
    const found = health.resultOf(await step.health(bytesOf(cut))).checks[0];
    assert.deepEqual([found.id, found.severity, found.count], ['H16', 'critical', 1]);
    assert.deepEqual([any(null), any({ instances: 0, values: 0, cut: false }), any({ instances: 1 }), any({ values: 2 }), any({ cut: true })], [false, false, true, true, true]);
    const said = lines({ instances: 18, types: { IFCX: 17, IFCY: 1 }, values: 1, fields: { 'IFCWALL.9': 1 }, examples: [{ id: 7 }], cut: true });
    assert.deepEqual(said, [t('readloss.cut'), t('readloss.instances', { n: 18, list: 'IFCX (17), IFCY (1)' }), t('readloss.values', { n: 1, list: 'IFCWALL.9 (1)' }), t('readloss.examples', { list: '#7' })]);
    assert.deepEqual([any({ references: 2 }), lines({ references: 2, broken: { 'IFCRELAGGREGATES.6': 2 } })], [true, [t('readloss.references', { n: 2, list: 'IFCRELAGGREGATES.6 (2)' })]], 'members of lists that the file lacks');
    assert.deepEqual(lines({ instances: 0, values: 0, cut: false, examples: [] }), [], 'nothing to say of a whole file');
    return said.join(' | ');
  }, 60000);

  test('read loss: the wheel tells what IfcOpenShell did not read apart from what the change set took away (P-486)', async (assert) => {
    const catalog = D.require('engines/python/catalog');
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const datasets = D.require('data/datasets'); const ops = D.require('data/ifc-ops');
    const { text, ids } = house();
    const bad = text.replace('ENDSEC;\nEND-ISO', `#9001=IFCWALL('${guid(9001)}',$,'X',$,$,$,$,'t',.NOSUCHVALUE.);\n#9002=IFCNOSUCHTHING('a',$);\n/* #9003=IFCWALL('x'); */\n#9004=IFCGROUP('${guid(9004)}',$,'nr #9999',$,$);\n#9005=IFCRELASSIGNSTOGROUP('${guid(9005)}',$,'(#9999)',$,(#${ids['Racke 1']},#9001,#9998,#9997),$,#9004);\nENDSEC;\nEND-ISO`);
    assert.ok(bad !== text);
    const ds = await D.require('io/import').run(new File([bad], 'frammande.ifc'), { format: 'model' }, null, 'Frammande');
    created.push(ds.id);
    await D.require('data/python-bridge').bridge.start();
    const { report } = await ops.previewChangeset(ds.id, [{ tool: 'delete_elements', ids: [ids['Racke 1']], confirm: true }]);
    const l = report.losses;
    assert.deepEqual([l.instances, l.types, l.values, l.fields, l.cut], [1, { IFCNOSUCHTHING: 1 }, 1, { 'IFCWALL.9': 1 }, false], JSON.stringify(l));
    assert.deepEqual([l.references, l.broken], [2, { 'IFCRELASSIGNSTOGROUP.5': 2 }], 'the members the file lacks, not the numbers in texts');
    assert.equal(report.deleted.length, 1, 'the railing is the change set\'s own');
    await datasets.get(ds.id);
    return 'ok';
  }, 300000);

  test('read loss: cleanup', async () => { for (const id of created) await D.require('data/datasets').remove(id).catch(() => {}); return 'ok'; });
})();
