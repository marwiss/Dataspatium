// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The checks of data/check-law-runs as commands (P-2783, F819 a): what is known of a model, its voids and classes, and the plans, the
 * permits and the building rules. Every answer has its card's own rows, what the app cannot judge is untried with a reason in words, and
 * neither the model nor what the card keeps is changed. Made-up models and plans only, and no request to the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const country = D.require('data/country');
  const E0 = 674000; const N0 = 6580000;
  const read = (/** @type {string} */ text, /** @type {string} */ name) => D.ensure(['import', 'kontrollera'], () => D.require('io/import').run(new File([text], 'prov.ifc'), { format: 'model' }, null, name));
  const placed = (/** @type {string} */ text, e = E0 + 50, n = N0 + 50) => text.replace('ENDSEC;\nEND-ISO-10303-21;', `#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,${e}.,${n}.,12.,1.,0.,1.);\nENDSEC;\nEND-ISO-10303-21;`);
  const box = () => D.require('tests/fixtures/ifc').ifcText({ walls: 3, name: 'prov.ifc' });
  /** Runs an address and holds the answer to what it says of itself. */
  async function ask(assert, address, ds, args = {}) {
    const got = await commands.run(address, Object.assign({ dataset: ds.id }, args)); assert.ok(got.ok, `${address}: ${got.error}`); const r = got.result; const states = new Set(r.checks.map((c) => c.status));
    const found = ['fail', 'warn', 'info'].some((s) => states.has(s)); assert.equal(r.status, found ? 'findings' : !states.has('pass') ? 'untried' : r.untried.length ? 'partly' : 'none', `${address}: the status is of what was tried`);
    assert.ok(!states.has('unread') || r.untried.length, `${address}: a check left untried is told`); assert.equal(new Set(r.checks.map((c) => c.id)).size, r.checks.length, `${address}: every check has an id of its own`);
    for (const s of [r.summary, ...r.notes, ...r.untried.map((u) => u.reason), ...r.checks.map((c) => c.title), ...r.rows.flat().filter((x) => typeof x === 'string' && !r.checks.some((c) => c.id === x))]) assert.ok(!/^[a-z]\w*(\.\w+)+$|undefined|\[object|NaN|\{\w+\}/.test(s), `${address}: ${s}`);
    for (const row of r.rows) assert.equal(row.length, r.columns.length, address);
    return r;
  }
  const untried = (/** @type {any} */ r, /** @type {string} */ why) => r.untried.some((/** @type {any} */ u) => u.why === why);
  const of = (/** @type {any} */ r, /** @type {string} */ id) => r.checks.find((/** @type {any} */ c) => c.id === id);

  test('check commands: the lists of what is known of a model, its voids, classes and papers (P-2783)', async (assert) => {
    const made = /** @type {string[]} */ ([]);
    try {
      const { text } = D.require('tests/house-fixture').house(); const ds = await read(text, 'Hus'); made.push(ds.id); const before = (await datasets.get(ds.id)).updatedAt;
      const all = await ask(assert, 'check.defects', ds); const own = await D.require('analysis/defects').gather(ds.id);
      assert.deepEqual(all.checks.filter((c) => c.count).map((c) => [c.id, c.count]), own.defects.map((d) => [d.key, d.count]), 'the list of the card, the gravest first'); assert.ok(untried(all, 'notrun') && of(all, 'clash').status === 'unread', 'the checks never made are told');
      const quality = await ask(assert, 'check.quality', ds); const rows = (await D.require('docgen/model-quality').summary(ds.id)).rows; assert.equal(quality.checks.length, rows.length); assert.ok(of(quality, 'health').status === 'unread' && quality.status !== 'none', 'a check that is not made is no clean one');
      for (const name of ['void_provisions', 'bsdd', 'received_package']) { const r = await ask(assert, 'check.' + name, ds); assert.deepEqual([r.status, r.untried[0].why], ['untried', 'absent'], name); }
      const classes = await ask(assert, 'check.class_edition', ds, { edition: 'Ingen' }); assert.equal(classes.status, 'untried', 'a model without classes');
      // The plan has no points, which is a finding.
      const plan = await ask(assert, 'check.control_plan', ds); assert.ok(plan.status === 'findings' && of(plan, 'nopoints').status === 'warn', JSON.stringify(plan.checks));
      const permit = await ask(assert, 'check.permit', ds); assert.ok(of(permit, 'place').status === 'fail' && of(permit, 'schema'), JSON.stringify(permit.checks)); assert.equal((await datasets.get(ds.id)).updatedAt, before, 'nothing is written');
      assert.ok(!(await D.require('data/ifc-validation').results(ds.id)).ids, 'and the answer is not kept as the model\'s IDS check');
      await datasets.updateMeta(ds.id, { source: { permit: { format: 'dataspatium-permit-package/1', kind: 'permit', ok: false, received: '2026-12-01T08:00:00Z', files: [{ path: 'Hus.ifc', ok: true }, { path: 'Ritningar.pdf', ok: false, missing: true }], extra: ['Brev.txt'] } } });
      // The file says so, and nobody has tried it here: no check of the app's.
      await D.require('data/permit-tried').outside(ds.id, (await datasets.get(ds.id)).source); const claimed = await ask(assert, 'check.received_package', ds); assert.ok(claimed.checks.every((c) => c.status === 'unread' && !c.count) && claimed.summary === D.t('permitreview.untried'), JSON.stringify(claimed));
      await D.require('data/permit-tried').note(ds.id, (await datasets.get(ds.id)).source.permit, 'files');
      const files = await ask(assert, 'check.received_package', ds); assert.deepEqual([files.checks.map((c) => c.count), files.rows.length], [[1, 0, 1], 2]);
      return `${all.checks.length} defects, ${rows.length} checks`;
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  });

  test('check commands: the ventilation control goes by what is said and the bridge list by what the model has (P-2783)', async (assert) => {
    const made = /** @type {string[]} */ ([]);
    try {
      const ds = await read(D.require('tests/house-fixture').house().text, 'Hus'); made.push(ds.id); const ovk = 'check.ventilation';
      assert.equal((await ask(assert, ovk, ds)).status, 'untried', 'nothing said'); assert.equal((await ask(assert, ovk, ds, { building: 'care', system: 'FTX' })).status, 'untried', 'the last day is not known');
      assert.equal((await ask(assert, ovk, ds, { building: 'care', system: 'FTX', last: '2001-05-01' })).status, 'findings'); assert.equal((await ask(assert, ovk, ds, { building: 'farm' })).status, 'none');
      const day = await commands.run(ovk, { dataset: ds.id, building: 'care', system: 'FTX', last: 'i fjol' }); assert.ok(!day.ok && /last/.test(day.error), day.error); assert.deepEqual((await D.require('data/ventilation-control').read(ds.id)).building, '', 'the card keeps nothing of it');
      const bridge = await ask(assert, 'check.bridge_list', ds); const { NAMES } = D.require('data/bridge-list'); assert.deepEqual([bridge.checks.map((c) => c.id), bridge.status], [NAMES, 'findings']); return `${bridge.total} facts`;
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  });

  test('check commands: a building against a plan, on a spot and against the version that was permitted (P-2783)', async (assert) => {
    const made = /** @type {string[]} */ ([]); const geo = D.require('data/geo');
    try {
      const ds = await read(placed(box()), 'Byggt'); made.push(ds.id); const loose = await read(box(), 'Utan läge'); made.push(loose.id); const none = await ask(assert, 'check.plan_fit', ds); assert.ok(untried(none, 'plan') && none.status !== 'none', 'no plan in the workspace is told');
      assert.deepEqual([(await ask(assert, 'check.plan_fit', loose)).untried[0].why], ['absent'], 'a model without a place');
      const plan = D.require('data/plan'); const rect = (x0, x1) => JSON.stringify({ type: 'Polygon', coordinates: [[[x0, 0], [x1, 0], [x1, 100], [x0, 100], [x0, 0]].map(([x, y]) => geo.swerefToWgs84(E0 + x, N0 + y))] });
      const rows = [{ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP', geometri: rect(0, 200) }, { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'Kvartersmark', geometri: rect(0, 200) },
        { objektid: 'h', objekttyp: 'egenskap', beteckning: 'h1', formulering: 'Högsta nockhöjd är 1 meter', kategori: 'Höjd på byggnadsverk', varde: '1', vardetyp: 'max', enhet: 'meter', geometri: rect(0, 200) }, { objektid: 'p', objekttyp: 'egenskap', formulering: 'Marken får inte förses med byggnad', kategori: 'Begränsning av markens bebyggande', geometri: rect(100, 200) }]
        .map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : ['underkant', 'overkant'].includes(c.name) ? null : '') : o[c.name])));
      made.push((await D.require('data/dataset-files').createDataset({ name: 'Provplan', kind: 'plan', columns: plan.DP_COLUMNS, rows, meta: { plan: { slag: 'detaljplan', namn: 'Provplan', status: 'Laga kraft', crs: 'EPSG:3006' } } })).id);
      const fit = await ask(assert, 'check.plan_fit', ds); const card = await D.require('ui/kinds/plan-check-card').run(ds.id, made[2], await datasets.list(), {});
      assert.deepEqual(fit.checks.map((c) => c.status), card.findings.map((f) => ({ ok: 'pass', fail: 'fail', unknown: 'unread' })[f.status]), 'the plan that holds the place, and the card\'s findings'); assert.ok(of(fit, 'height').status === 'fail' && of(fit, 'use').status === 'pass', JSON.stringify(fit.checks)); const allowed = D.require('ui/kinds/plan-check-card').allowed(); assert.ok(/9 kap\. 60 §/.test(allowed) && fit.notes.includes(allowed) && !none.notes.includes(allowed), 'what the act still allows, as the card says it, and only when something fails: ' + JSON.stringify(fit.notes));
      const clear = await ask(assert, 'check.site_trial', loose, { east: E0 + 50, north: N0 + 50 }); const dotted = await ask(assert, 'check.site_trial', loose, { east: E0 + 150, north: N0 + 50, turn: 30 }); assert.ok(!of(clear, 'prick') || of(clear, 'prick').status === 'pass', 'free land'); assert.equal(of(dotted, 'prick').status, 'fail', JSON.stringify(dotted.checks));
      const away = await ask(assert, 'check.site_trial', loose, { east: E0 + 5000, north: N0 }); assert.ok(untried(away, 'plan') && away.status === 'untried', away.status); assert.ok(away.untried.length > 1, 'the layers that are missing are told');
      const granted = await read(placed(box(), E0 + 51), 'Beviljat'); made.push(granted.id); const built = await ask(assert, 'check.as_built', ds, { approved: 'Beviljat' }); assert.ok(of(built, 'place').status === 'fail' && of(built, 'area').status === 'pass' && of(built, 'elements').status === 'pass', JSON.stringify(built.checks));
      const half = await ask(assert, 'check.as_built', ds, { approved: 'Utan läge' }); assert.ok(of(half, 'place').status === 'unread' && untried(half, 'unread'), 'no place in common'); const lost = await commands.run('check.as_built', { dataset: ds.id, approved: 'Provplan' }); assert.ok(!lost.ok, 'a plan is no model'); return `${fit.checks.length} provisions`;
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  });

  test('check commands: the rules of a country are tried as its card tries them, and only where they apply (P-2783)', async (assert) => {
    await D.ensure(['kontrollera', 'draw', 'engines', 'import']); const was = [country.choice(), country.stateChoice()]; const made = /** @type {string[]} */ ([]); const ops = D.require('data/ifc-ops'); const geometry = D.require('analysis/rule-geometry'); const { bridge } = D.require('data/python-bridge'); const real = [ops.ruleMeasuresOf, geometry.measure]; const { state } = bridge; const bare = /** @type {any} */ ({ code: 'XX', nordic: false, languages: [], law: [], crs: { plan: [], compound: [] }, area: '', classification: [], heights: '' });
    try {
      const { text } = D.require('tests/house-fixture').house({ windows: true }); const ds = await read(text, 'Hus'); made.push(ds.id); const at = await read(placed(text), 'Hus på kartan'); made.push(at.id);
      await country.set('SE'); for (const name of ['norway', 'germany', 'floor_area']) { const no = await commands.run('check.' + name, { dataset: ds.id }); assert.ok(!no.ok, name + ' is another country\'s'); }
      bridge.state = 'ready'; ops.ruleMeasuresOf = async () => ({ doors: [{ guid: 'D1', label: 'Smal', width: 0.6, height: 2.1 }, { guid: 'D2', label: 'Okänd', width: null, height: null }], buildings: [{ guid: 'B', label: 'Hus', rise: 6, storeys: 3, lifts: 0, above: 3, below: 0, footprint: 100 }], lifts: [], ramps: [], stairs: [] }); geometry.measure = async () => ({});
      const rules = await ask(assert, 'check.rules', ds); assert.ok(of(rules, 'door-passage'), JSON.stringify(rules).slice(0, 600)); assert.ok(of(rules, 'door-passage').status === 'fail' && rules.rows.some((r) => r[4] === 'Smal'), JSON.stringify(rules.checks)); assert.ok(untried(rules, 'unknown') && untried(rules, 'absent'), 'what lacks a measure, and what the model has nothing of'); assert.equal(of(rules, 'level-lift').status, 'warn', 'a building without a lift is to judge');
      country.PACKAGES.push(bare); await country.set('XX'); const plain = await ask(assert, 'check.rules', ds); assert.ok(plain.status === 'untried' && untried(plain, 'norules'), 'without rules nothing is met: ' + plain.status);
      await country.set('NO'); assert.equal((await ask(assert, 'check.norway', ds)).status, 'untried', 'no place on the map'); const norway = await ask(assert, 'check.norway', at); assert.ok(untried(norway, 'plan') && of(norway, 'height').status !== 'unread', JSON.stringify(norway.checks)); assert.ok(!norway.checks.some((c) => c.id === 'exempt' && c.status === 'fail'), 'needing an application is no fault');
      await country.set('DE'); await country.setState('HE'); const germany = await ask(assert, 'check.germany', ds, { plot: 800, zone: 'other' }); const card = await D.require('ui/kinds/germany-check-card').run(ds.id, { list: [], plot: 800, side: null, zone: 'other' }); assert.equal(germany.checks.length, card.findings.length); assert.ok(untried(germany, 'plan'), 'no plan');
      for (const [code, args] of /** @type {any[]} */ ([['DK', { plot: 100 }], ['FI', { allowed: 5 }], ['FO', { plot: 100, kind: 'detached' }], ['GL', { allowed: 5 }]])) {
        await country.set(code); const open = await ask(assert, 'check.floor_area', ds); assert.ok(of(open, 'area').status === 'unread', code + ': nothing to hold it against'); const r = await ask(assert, 'check.floor_area', ds, args); assert.ok(['fail', 'warn', 'unread'].includes(of(r, 'area').status) && r.summary !== open.summary, `${code}: ${JSON.stringify(r).slice(0, 300)}`);
      }
      const other = await commands.run('check.floor_area', { dataset: ds.id, country: 'DK' }); assert.ok(!other.ok && /country/.test(other.error), other.error); return `${rules.checks.length} rules`;
    } finally { [ops.ruleMeasuresOf, geometry.measure] = real; bridge.state = state; await country.setState(null); await country.set(was[0]); if (country.PACKAGES.includes(bare)) country.PACKAGES.splice(country.PACKAGES.indexOf(bare), 1); if (was[1] && was[0] === 'DE') await country.setState(was[1]); for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  });
})();
