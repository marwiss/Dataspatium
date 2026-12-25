// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the walk of 2026-12-24 found in the comprehensive plan, the AI providers, the climate declaration, the assistant, the
 * flows, Geodataportalen and a Danish plan (P-2180, G637–G640 and G642–G649). Every plan and service here is made up; no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { journey, waitFor } = D.require('tests/person');
  const { t } = D.require('ui/i18n');
  const datasets = D.require('data/datasets');
  /** A made-up Danish plan as a service's table: two areas of plan 2030-07. */
  const box = (x, y) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + 0.001, y], [x + 0.001, y + 0.001], [x, y + 0.001], [x, y]]] });
  const DANISH = { columns: ['planid', 'komnr', 'kommunenavn', 'objektkode', 'plantype', 'plannr', 'plannavn', 'anvgen', 'zone', 'status', 'geometri'],
    rows: [[7, 306, 'Provkommune', 20, 20.1, '2030-07', 'Havnen', 11, 1, 'V', box(9.5, 55.5)], [7, 306, 'Provkommune', 20, 20.1, '2030-07', 'Havnen', 51, 1, 'V', box(9.502, 55.5)]] };

  test('mends g637: a layer\'s long name breaks before its number in a narrow list (G637)', async (assert) => {
    await D.ensure(['bearbeta']); const { h } = D.require('ui/base');
    const list = D.require('ui/viz/layer-list').create({ layers: [{ key: 'a', label: 'Mark- och vattenanvändning', count: 1234, group: 'g', groupLabel: 'Plan' }], symbols: new Map(), hidden: new Set(), onChange() {} });
    const el = h('div', { style: { position: 'absolute', left: '-9000px', top: '0' } }, list.list()); document.body.appendChild(el);
    try {
      for (const wide of [300, 240, 190]) {
        el.style.width = wide + 'px'; await new Promise((r) => setTimeout(r, 30));
        const range = document.createRange(); range.selectNodeContents(/** @type {Element} */ (el.querySelector('dm-switch > label > span:last-child')));
        const right = Math.max(...Array.from(range.getClientRects()).map((r) => r.right)); const left = /** @type {Element} */ (el.querySelector('.dm-layer-count')).getBoundingClientRect().left;
        assert.ok(right <= left, `${wide} px: the name ends at ${right}, the number begins at ${left}`);
      }
    } finally { el.remove(); }
    return 'ok';
  });

  test('mends g637: a layer of several materials is told by its name, and only the share given is counted (G640)', async (assert) => {
    await D.ensure(['analysera']); const c = D.require('analysis/climate-composite'); const climate = D.require('analysis/climate');
    for (const n of ['Träreglar med isolering', 'Takstolar med isolering', 'Studs with insulation', 'Isolering mellan reglar', 'Regel 45x195 cc600']) assert.ok(c.named(n), n);
    for (const n of ['Isolering', 'Betong', 'Regel 45x195', 'Balk S355', 'Cellplast med folie']) assert.ok(!c.named(n), n);
    assert.deepEqual([c.read('12,5 %'), c.read(''), c.read('0'), c.read('130')], [0.125, null, NaN, NaN]);
    const wood = { id: 'w', name: 'Sågat virke', group: '12', unit: 'kg', density: 500, a1a3: { conservative: 0.1, typical: 0.1 }, a4: 0, a5: 0 }; const key = 'm:träreglar med isolering';
    const posts = [{ id: 1, key, label: 'Träreglar med isolering', name: 'Träreglar med isolering', materialCategory: 'wood', volume: 10, area: null, mass: null, category: 'skarm', layer: 3 }];
    const one = (choices) => climate.compute(posts, { db: { resources: [wood] }, choices })[0];
    const whole = one({}); assert.equal(whole.undivided, true, 'counted whole, and said'); assert.ok(Math.abs(whole.gwp.total - 500) < 1e-6, String(whole.gwp.total));
    const part = one({ [key]: 'w', [c.keyOf(key)]: '0.15' }); assert.equal(part.undivided, false); assert.ok(Math.abs(part.gwp.total - 75) < 1e-6 && Math.abs(part.mass - 750) < 1e-6, JSON.stringify(part.gwp));
    // The rest, once the person has said what it is, is a row of its own (P-2199).
    const wool = { id: 'm', name: 'Lös mineralull', group: '7', unit: 'kg', density: 40, a1a3: { conservative: 1, typical: 1 }, a4: 0, a5: 0 }; const both = { [key]: 'w', [c.keyOf(key)]: '0.15', [c.restKeyOf(key)]: 'm' };
    const count = (/** @type {any} */ choices, /** @type {any} */ more = {}) => climate.compute(posts, Object.assign({ db: { resources: [wood, wool] }, choices }, more)); const two = count(both);
    assert.deepEqual(two.map((r) => [r.key, r.label, r.resource.id, Math.round(r.gwp.total), !!r.rest]), [[key, 'Träreglar med isolering', 'w', 75, false], [c.restKeyOf(key), t('climate.composite.rest.of', { name: 'Träreglar med isolering' }), 'm', 340, true]], '8.5 m³ of 40 kg');
    assert.equal(climate.summarize(two, 'category').find((x) => x.group === 'total').elements, 1, 'one element still');
    assert.deepEqual([count({ [key]: 'w', [c.restKeyOf(key)]: 'm' }).length, count(Object.assign({}, both, { [c.keyOf(key)]: '1' })).length, count({ [key]: 'w', [c.keyOf(key)]: '0.15' }).length], [1, 1, 1], 'not without a share, a rest or a choice');
    const epd = (/** @type {string} */ unitId) => count(both, { specific: () => ({ epd: { from: 'model', unitId }, reason: '', whole: false, a1a3: 1, a5: null }) }).length;
    assert.deepEqual([epd('m2'), epd('kg')], [1, 2], 'the element\'s own EPD per square metre holds the whole layer');
    return 'ok';
  });

  test('mends g637: a step is said in words, with every parameter, and an unknown column as in the rest of the app (G642, G643)', async (assert) => {
    await D.ensure(['recipes']); const words = D.require('data/step-words'); const args = { dataset: 'x', operation: 'rename_column', params: '{"column":"Kategori","name":"Slag"}' };
    assert.equal(words.title('apply_operation', args), t('recipe.rename_column', { column: 'Kategori', name: 'Slag' }));
    assert.deepEqual(words.details('apply_operation', args), [[t('op.param.column'), 'Kategori'], [t('op.rename_column.name'), 'Slag']]);
    assert.equal(words.title('create_chart', { name: 'Per år' }), t('commands.do.create_chart', { name: 'Per år' })); assert.equal(words.title('change_model', { steps: '[{},{}]' }), t('commands.do.change_model', { n: 2 })); assert.equal(words.title('no_such_command', {}), 'no_such_command');
    const lost = D.require('data/commands').list().map((x) => x.name).filter((n) => n !== 'apply_operation' && words.title(n, {}) === n); assert.deepEqual(lost, [], 'a sentence for every command');
    assert.equal(D.require('data/query').words(new Error('no such column: "Kategori"')), t('op.err.unknown.column', { name: 'Kategori' }));
    const approving = D.require('ui/approve').approve({ name: 'apply_operation' }, args); const box2 = await waitFor(() => document.querySelector('dialog[open] [data-assistant-approve]'), 5000, 'the approval');
    const more = /** @type {any} */ (box2.querySelector('details')); assert.ok(/Kategori.*Slag/.test(box2.querySelector('[data-approve-words]').textContent) && !more.open && /"operation": "rename_column"/.test(more.textContent), box2.textContent);
    box2.closest('dialog').querySelector('.dm-dialog-actions dm-button button').click(); assert.equal(await approving, false);
    const code = D.require('ui/approve').approve({ name: 'run_python' }, { code: 'print(1)' }); const box3 = await waitFor(() => document.querySelector('dialog[open] [data-assistant-approve="run_python"]'), 5000, 'the approval of code'); assert.equal(box3.querySelector('[data-approve-code]').textContent, 'print(1)', 'code is seen before it is approved');
    box3.closest('dialog').querySelector('.dm-dialog-actions dm-button button').click(); assert.equal(await code, false);
    return 'ok';
  });

  test('mends g637: a plan in another country is measured beside its own system, never in a Swedish zone (G648)', async (assert) => {
    await D.ensure(['bearbeta']); const m = D.require('data/measure'); const at = [12.57, 55.68];
    const dk = m.gridFor(25832, at[0], at[1]); assert.deepEqual([dk.code, dk.own, dk.planCode], [null, false, 25832], JSON.stringify(dk)); assert.equal(m.gridFor(3006, at[0], at[1]).code, 3007, 'a Swedish plan in its zone');
    const no = m.gridFor(5110, 10.7, 59.9); assert.deepEqual([no.code, no.own, no.zone.lon0, no.zone.k0], [5110, true, 10.5, 1], 'NTM has the scale 1 itself');
    const r = m.measure({ kind: 'line', coords: [at, [at[0], at[1] + 0.001]], planCrs: 25832 }); assert.ok(Math.abs(r.length - 111.35) < 0.05, String(r.length));
    return 'ok';
  });

  test('mends g637: the provider\'s form names the key once (G639)', async (assert) => {
    await D.ensure(['ai']); const editing = D.require('ui/bearbeta/ai-providers').edit({ id: 'mends-g637', kind: 'anthropic', name: 'Claude', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-5-5' });
    const field = await waitFor(() => document.querySelector('dialog[open] [data-ai-form-key]'), 5000, 'the form'); const dlg = /** @type {HTMLElement} */ (field.closest('dialog'));
    try { assert.equal(Array.from(dlg.querySelectorAll('strong, label, .dm-label')).filter((x) => !x.children.length && x.textContent.trim() === t('ai.key')).length, 1); assert.ok(field.parentElement.querySelector('[data-ai-key-state]'), 'the state beside the field'); } finally { /** @type {any} */ (dlg.querySelector('.dm-dialog-actions dm-button button')).click(); await editing; }
    return 'ok';
  });

  const { part, end } = journey('mends g637', test);
  part('a section to link to is named by its heading, with its id only when two are alike (G638)', async (assert, p, at) => {
    const edit = D.require('data/plan-edit'); const plan = await D.require('data/plan-new').create({ kommunkod: '1880', boundary: true }); at.made.push(plan.id);
    const ring = [[15.2, 59.27], [15.21, 59.27], [15.21, 59.275], [15.2, 59.275], [15.2, 59.27]]; await edit.addArea(plan.id, { tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', namn: 'Norra Ängen', geometry: { type: 'Polygon', coordinates: [ring] } });
    for (const rubrik of ['Åns natur bevaras', 'Vägar', 'Vägar']) await edit.addSection(plan.id, { rubrik, text: 'Text.', typ: edit.STATEMENT, objekt: [] });
    await p.shell.reloadDatasets(); await p.open(plan.id); await p.edit(); const { handle } = await p.map(); handle.zoomTo([{ geometri: JSON.stringify({ type: 'Polygon', coordinates: [ring] }) }]); await p.clickMap([15.205, 59.2725]);
    await p.press('[data-plan-link]'); const pick = await waitFor(() => document.querySelector('dialog[open] [data-plan-link-pick]'), 10000, 'the sections'); const labels = /** @type {any} */ (pick).options.map((o) => o.label);
    assert.ok(labels.includes('Åns natur bevaras'), labels.join(' | ')); assert.equal(labels.filter((x) => /^Vägar \(.+\)$/.test(x)).length, 2, labels.join(' | ')); /** @type {any} */ (pick.closest('dialog')).close();
  }, 90000);
  part('a Danish plan out of a service has its number and name, says where its positions come from, and its chosen area is marked in the table (G646, G647, G649)', async (assert, p, at) => {
    await D.ensure(['recipes', 'plan']); const imp = D.require('io/importers/detaljplan'); assert.equal(await imp.tableName(DANISH.columns, DANISH.rows), '2030-07 Havnen');
    const made = await imp.importTable(DANISH.columns, DANISH.rows, '2030-07 Havnen', {}); at.made.push(made.id); assert.equal((await datasets.get(made.id)).plan.fetchedCrs, 'EPSG:4326');
    await p.shell.reloadDatasets(); await p.open(made.id); const { handle } = await p.map(); assert.ok(!p.told().some((x) => x.includes(t('plan.crs.assumed', { crs: '' }).slice(0, 30))), 'nothing assumed: ' + p.told().join(' | '));
    assert.ok(!p.see('[data-plan-crs-assumed]')); assert.ok(handle);
    // Rows 1 and 2 are the plan's own areas, 3 and 4 their uses; beside the designation in the middle, which stands for more than one of them.
    await p.clickMap([9.5021, 55.5002]); await waitFor(() => { const m = p.shell.store.get().markedRow; return m && m.datasetId === made.id && m.rowid === 4; }, 10000, 'the second area is the row marked');
    const button = await waitFor(() => p.all('.dm-right dm-button').find((b) => b.getAttribute('label') === t('map.edit.table')), 5000, 'the way to the table').catch((err) => { throw new Error(err.message + ': ' + String(p.see('.dm-right').textContent).replace(/\s+/g, ' ').slice(0, 700)); }); button.querySelector('button').click();
    const row = await waitFor(() => p.see('.dm-center dm-table .dm-tr[aria-selected="true"]'), 10000, 'the row in view'); assert.ok(row.textContent.length > 0);
  }, 90000);
  end();
})();
