// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through Kontrollera: a table with its findings and own rules, map layers, documents, an IDS file, a model with its
 * questions and its list, two versions compared. Then what the walk found, held to it. Own test data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');
  const { walk, take, waitFor, wait } = D.require('tests/gang');
  const w = walk(test, 'kontrollera'); const { step, end } = w;
  const datasets = D.require('data/datasets');
  const ROOMS = 'rum;våning;area\nKök;Plan 1;12,5\nkök ;Plan 1;12,5\nKök;Plan 1;12,5\nKök;Plan 1;12,5\n;Plan 2;11\nBad;Plan 2;-4\n';
  /** Map layers as a GeoPackage gives them: one of wells, the same twice and one without a place. */
  async function wells(/** @type {any} */ g, /** @type {any} */ made, /** @type {string} */ name) {
    const text = (/** @type {string} */ n) => ({ name: n, type: 'text' }); const at = (/** @type {number} */ n) => JSON.stringify({ type: 'Point', coordinates: [13.1 + n / 100, 55.7] });
    const d = await D.require('data/dataset-files').createDataset({ name, kind: 'layers', columns: ['lager', 'fil', 'objektid', 'geometrityp', 'geometri', 'egenskaper'].map(text).concat([{ name: 'ordning', type: 'integer' }]),
      rows: [at(1), at(1), at(2), null].map((x, n) => ['brunnar', 'brunnar.gpkg', String(n + 1), 'Point', x, '{}', n]), meta: { layers: { filer: ['brunnar.gpkg'], lager: [{ namn: 'brunnar', titel: 'Brunnar', fil: 'brunnar.gpkg', geometrityp: 'Point', antal: 4, crs: 'EPSG:4326' }], tomma: [] } } });
    made.push(d.id); await waitFor(() => g.shell.store.get().datasets.some((/** @type {any} */ x) => x.id === d.id), 10000, name); return d;
  }
  const IDS = '<?xml version="1.0"?><ids xmlns="http://standards.buildingsmart.org/IDS"><info><title>Krav</title></info><specifications><specification name="Väggar har namn" ifcVersion="IFC4"><applicability minOccurs="0" maxOccurs="unbounded"><entity><name><simpleValue>IFCWALL</simpleValue></name></entity></applicability><requirements><attribute cardinality="required"><name><simpleValue>Name</simpleValue></name></attribute></requirements></specification></specifications></ids>';
  const ifc = (/** @type {any} */ o) => D.require('tests/fixtures/ifc').ifcText(o);
  /** Taken in and seen in the list. */
  async function has(/** @type {any} */ g, /** @type {any} */ made, /** @type {string|Uint8Array} */ bytes, /** @type {string} */ file, /** @type {string} */ title, /** @type {any} */ options = {}) {
    const d = await take(bytes, file, options, title); made.push(d.id); await waitFor(() => g.shell.store.get().datasets.some((/** @type {any} */ x) => x.id === d.id), 10000, title); return d;
  }
  const open = async (/** @type {any} */ g, /** @type {any} */ d) => { await g.show(d, 'kontrollera'); await waitFor(() => g.seen('[data-kontrollera-summary], [data-kontrollera-kind], [data-check-asks], [data-card="ids"]').length, 20000, 'the check of ' + d.name + '; ' + g.read()); await wait(300); };
  const shut = async (/** @type {any} */ g) => { while (g.top()) { g.top().close(); await wait(150); } };

  step('En tabell: fynden, kolumnen, raderna', async (assert, g) => {
    const a = await has(g, w.at.made, ROOMS, 'rum.csv', 'Rummen'); await open(g, a); g.say('met by: ' + g.read() + ' || ' + g.names('.dm-center').join(' | ')); g.say('right: ' + g.read('.dm-right'));
    const row = (/** @type {string} */ n) => g.seen('[data-kontrollera-rules] .dm-tr').find((/** @type {any} */ x) => x.textContent.includes(n)); await g.reach(() => row('rum')); await wait(300); g.say('rum: ' + g.read('.dm-right'));
    await g.reach(() => g.seen('.dm-right [data-kontrollera-show="empty"] button')[0]); await wait(1200); const st = g.shell.store.get(); g.say(`led to ${st.mode}: ${g.read().slice(0, 500)}`); assert.equal(st.mode, 'bearbeta'); return 'ok';
  });
  step('Egna regler: skriva en, se den bruten, raderna som egen tabell', async (assert, g) => {
    const a = g.shell.store.get().datasets.find((/** @type {any} */ d) => d.name === 'Rummen'); await open(g, a); await g.reach(() => g.seen('[data-kontrollera-own-open] button')[0]); await wait(500); g.say('the dialog: ' + g.read() + ' || ' + g.names('dialog[open]').join(' | '));
    await g.choose(t('rules.type'), t('rules.type.range')); await wait(200); await g.choose(t('rules.column'), /^area/); await g.write(t('rules.min'), '0'); await g.press(t('rules.add'), { inside: 'dialog[open]' }); await wait(600); g.say('added: ' + g.read()); await shut(g);
    await waitFor(() => g.seen('[data-kontrollera-own-broken="1"]').length, 10000, 'told of in Kontrollera; ' + g.read()); g.say(g.read('[data-kontrollera-own]')); await g.reach(() => g.seen('[data-kontrollera-own-rows] button')[0]); await wait(800); g.say('rows of their own: ' + g.read('.dm-toast'));
    const made = g.shell.store.get().datasets.filter((/** @type {any} */ d) => /Rummen/.test(d.name) && d.id !== a.id); for (const d of made) w.at.made.push(d.id); assert.equal(made.length, 1); return 'ok';
  });
  step('Kartlager, dokument och IDS', async (assert, g) => {
    const l = await wells(g, w.at.made, 'Brunnarna'); await open(g, l); await waitFor(() => g.seen('[data-kindcheck-finding]').length, 15000, 'the findings; ' + g.read()); g.say('layer: ' + g.read() + ' || ' + g.names('.dm-center').join(' | ')); const f = g.seen('[data-kindcheck-finding]')[0]; if (f) { await g.reach(f); await wait(300); g.say('a finding: ' + g.read('.dm-right')); }
    const d = await has(g, w.at.made, 'Kontroll av taket.\n\nTaket läcker.\n', 'besiktning.txt', 'Besiktningen', { format: 'documents' }); await open(g, d); g.say('document: ' + g.read() + ' || right: ' + g.read('.dm-right'));
    await has(g, w.at.made, ifc({ walls: 3, doors: 1 }), 'hus.ifc', 'Kontrollhuset', { format: 'model' }); const i = await has(g, w.at.made, IDS, 'krav.ids', 'Kraven'); await open(g, i); g.say('IDS: ' + g.read() + ' || ' + g.names('.dm-center').join(' | ')); assert.ok(g.seen('[data-kontrollera-ids-run]').length); return 'ok';
  });
  step('En modell: frågorna, listan, tre valda, ett fynd', async (assert, g) => {
    const m = g.shell.store.get().datasets.find((/** @type {any} */ d) => d.name === 'Kontrollhuset'); await open(g, m); g.say('met by: ' + g.read() + ' || right: ' + g.read('.dm-right')); await g.press(t('kontrollera.checks.back')); await wait(500); g.say('the list: ' + g.read('[data-checks-every]')); await g.press(t('checks.group.file')); await g.press(t('checks.group.model')); await wait(300); g.say('two groups opened: ' + g.read('[data-checks-every]'));
    for (const id of ['health', 'design', 'rooms']) { const box = () => document.querySelector(`.dm-center [data-check-row="${id}"] [data-part="box"]`); const why = await g.reach(box); assert.ok(!why, `the box of ${id} is ${why}`); await wait(150); }
    await g.press(t('checks.run.n', { n: 3 })); await waitFor(() => g.seen('[data-checks-done]').length, 90000, 'run; ' + g.read('[data-checks-every]').slice(0, 300)); g.say('done: ' + g.read('[data-checks-done]')); for (const id of ['health', 'design', 'rooms']) g.say(g.read(`[data-check-row="${id}"]`));
    await g.reach(() => g.seen('[data-check-open="health"]')[0]); await wait(500); g.say('its card: ' + g.read('.dm-right')); return 'ok';
  }, 180000);
  step('Jämför versioner, Kvalitetsrapport, Krockar och tillbaka', async (assert, g) => {
    const m = g.shell.store.get().datasets.find((/** @type {any} */ d) => d.name === 'Kontrollhuset'); await has(g, w.at.made, ifc({ walls: 5, doors: 1 }), 'hus2.ifc', 'Kontrollhuset 2', { format: 'model' }); await open(g, m);
    const every = g.seen('[data-checks-every]')[0]; if (!every.open) { await g.press(t('kontrollera.checks.back')); await wait(400); } for (const id of ['compare', 'model-quality']) { if (!g.seen(`[data-check-open="${id}"]`).length) { await g.write(t('checks.find'), id === 'compare' ? 'jämför' : 'kvalitet'); await wait(300); g.say('found: ' + g.read('[data-checks-every]')); } const why = await g.reach(() => g.seen(`[data-check-open="${id}"]`)[0]); await wait(900); g.say(`${id} ${why}: ${g.read().slice(0, 700)} || right: ${g.read('.dm-right').slice(0, 500)}`); if (g.seen('[data-check-back]').length) { await g.reach(() => g.seen('[data-check-back] button')[0]); await wait(300); } }
    await g.reach(() => g.seen('[data-check-ask="clash"] button')[0]); await waitFor(() => g.seen('[data-clash-result]').length, 60000, 'the clashes; ' + g.read()); g.say('clashes: ' + g.read().slice(0, 900) + ' || right: ' + g.read('.dm-right').slice(0, 500)); await g.mode('hantera'); await wait(500); assert.ok(true); return 'ok';
  }, 180000);
  end();

  // What the walk found, held to it.
  const own = async (/** @type {(g: any, made: string[]) => Promise<void>} */ fn) => { const g = await D.require('tests/gang').start(); const made = /** @type {string[]} */ ([]); try { await fn(g, made); } finally { await g.leave(); for (const id of made.reverse()) await datasets.remove(id).catch(() => {}); } return 'ok'; };
  const rows = async (/** @type {string} */ id) => (await datasets.query(id, { limit: 50 })).length;

  test('kontrollera: a rule that came with a table can only read: one that would change the rows is told of, and they stand', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Mottagen'); const rules = D.require('data/rules'); const BAD = '1); delete from data; select (1'; await rules.add(a.id, { type: 'sql', expression: BAD }); await open(g, a);
    await waitFor(() => g.read('[data-kontrollera-own]').includes(t('rules.err.reads')), 10000, 'told of: ' + g.read('[data-kontrollera-own]')); assert.equal(await rows(a.id), 6, 'the rows stand');
    // Each way to a second statement is refused, some of them as no SQL at all, and none has changed a row.
    const refused = async (/** @type {string} */ expression, /** @type {string[]} */ ...how) => { for (const f of [() => rules.failingRows(a.id, { type: 'sql', expression }), async () => { const x = (await rules.run(a.id, [{ type: 'sql', expression }], { quiet: true })).results[0]; if (x.error) throw new Error(x.error); }]) { const no = await f().then(() => '', (/** @type {any} */ e) => e.message); assert.ok(no && (!how.length || how.includes(no)), `${expression}: "${no}"`); } assert.equal(await rows(a.id), 6, expression); };
    await refused(BAD, t('rules.err.reads')); await refused('1); delete from data; --', t('rules.err.reads')); for (const x of ['1); delete from data where (1', "1); update data set area = 0 where (1", '1); drop table data; /*', '1) limit 0; pragma query_only = 0; delete from data; select (1']) await refused(x);
    const fine = (await rules.run(a.id, [{ type: 'sql', expression: 'area > 0 or area is null' }], { quiet: true })).results[0]; assert.equal(fine.failures, 1, 'a condition that reads is tried as before');
  }), 60000);
  test('kontrollera: the same number is found in another table whether it is kept as a whole number, a decimal or text', (assert) => own(async (g, made) => {
    const a = await datasets.create({ name: 'Orter', columns: [{ name: 'kod', type: 'number' }], rows: [[180], [1280], [12.5], [7]] }); const b = await datasets.create({ name: 'Koder', columns: [{ name: 'kod', type: 'integer' }, { name: 'ord', type: 'text' }], rows: [[180, '180'], [1280, '1280'], [12, '12.5']] }); made.push(a.id, b.id); const rules = D.require('data/rules');
    const n = async (/** @type {string} */ refColumn) => (await rules.run(a.id, [{ id: 'r', type: 'reference', column: 'kod', dataset: b.id, refColumn }], { quiet: true })).results[0].failures; assert.equal(await n('kod'), 2, '12.5 and 7'); assert.equal(await n('ord'), 1, 'only 7');
  }), 60000);
  test('kontrollera: a cell with nothing but a tab or a hard space is empty, and a column with too many texts says that it was not looked through', async (assert) => {
    const { checkTable } = await D.ensure(['kontrollera'], () => D.require('ui/modes/kontrollera')); const a = await datasets.create({ name: 'Blanka', columns: [{ name: 'x', type: 'text' }], rows: [['a'], ['\t'], ['\u00a0'], [' '], [null], ['A']] }); const b = await datasets.create({ name: 'Långa', columns: [{ name: 'x', type: 'text' }], rows: Array.from({ length: 5002 }, (_x, i) => ['nr ' + i]).concat([['NR 1']]) });
    try { const one = (await checkTable(datasets, a.id)).columns[0]; assert.deepEqual([one.empty, one.variants.length, !!one.untold], [4, 1, false]); assert.equal((await checkTable(datasets, b.id)).columns[0].untold, true); } finally { await datasets.remove(a.id); await datasets.remove(b.id); }
    return 'ok';
  }, 60000);
  test('kontrollera: map layers that change while they are checked are checked again', (assert) => own(async (g, made) => {
    const a = await wells(g, made, 'Lagret'); await D.ensure(['kontrollera']); const checks = D.require('data/kind-checks'); const real = checks.run; let runs = 0; let go = /** @type {any} */ (null); const waits = new Promise((r) => { go = r; });
    checks.run = async (/** @type {any[]} */ ...x) => { const mine = ++runs; const got = await real(...x); if (mine === 1) await waits; return got; };
    try { await g.show(a, 'kontrollera'); await waitFor(() => runs === 1, 10000, 'the first'); await datasets.updateMeta(a.id, { description: 'Ändrat' }); await waitFor(() => g.shell.store.get().datasets.find((/** @type {any} */ d) => d.id === a.id).description === 'Ändrat', 5000, 'changed'); await wait(300); go(); await waitFor(() => runs === 2 && g.seen('[data-kontrollera-kind]').length, 10000, 'checked again, not shown as it was: ' + runs); } finally { checks.run = real; go(); }
  }), 60000);
  test('kontrollera: the answer of a check that ran while the model changed is kept as one of the version before', async (assert) => {
    await D.ensure(['kontrollera']); const memory = D.require('ui/kinds/check-memory'); const validation = D.require('data/ifc-validation'); const m = await take(ifc({ walls: 2 }), 'm.ifc', { format: 'model' }, 'Under tiden');
    try {
      const ds = Object.assign({}, await datasets.get(m.id)); const card = (/** @type {HTMLElement} */ el) => memory.of(el, ds, 'rooms', { state: {}, draw() {}, read: () => null, get: () => ({ n: 1 }), found: () => ({ state: 'ok', count: 0 }) });
      const kept = async () => validation.latestOf(await validation.results(m.id), 'rooms'); await card(document.createElement('div')).keep(); assert.equal(validation.isOld(await kept(), await validation.fileSum(m.id)), false, 'of the model as it is');
      await wait(20); await datasets.updateMeta(m.id, { description: 'Ändrad' }); await card(document.createElement('div')).keep(); assert.equal(validation.isOld(await kept(), await validation.fileSum(m.id)), true, 'told as older');
    } finally { await datasets.remove(m.id); }
    return 'ok';
  }, 60000);
})();
