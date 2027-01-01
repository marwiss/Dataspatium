// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's checks in Kontrollera as one list (ui/modes/model-checks, P-1231) with what each found last and of which version of the
 * model (data/ifc-validation, ui/kinds/check-memory, P-1255), and the control plan's points as a table changed several at once
 * (ui/kinds/control-plan, P-1257). No network, no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test, restores } = D.require('tests/harness'); restores('kontrollera.every', 'kontrollera.checks'); const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets'); const { start, waitFor } = D.require('tests/person'); const { step, row: rowOf, groups } = D.require('tests/open-check');
  const made = [];
  const model = async (name, o = {}) => { const ds = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile(Object.assign({ walls: 2 }, o)), { format: 'model' }, null, name); made.push(ds.id); return ds; };
  const clean = async () => { for (const id of made.splice(0)) await datasets.remove(id).catch(() => {}); };

  test('check list: a result per IDS file with the sum of the model it was made of, and a card\'s own among them (P-1255)', async (assert) => {
    await D.ensure(['kontrollera']); const validation = D.require('data/ifc-validation');
    try {
      const ds = await model('Minneshuset'); const told = []; const off = validation.subscribe((id, check) => told.push([id === ds.id, check]));
      // Two at a time, as when several end together: both stand.
      await Promise.all([validation.record(ds.id, 'ids', { file: 'a.ids', checks: 2, pass: 2, fail: 0, failures: ['long'] }), validation.record(ds.id, 'ids', { file: 'b.ids', checks: 2, pass: 1, fail: 1 }), validation.record(ds.id, 'topology', { state: 'ok', count: 0 })]); off();
      const all = await validation.results(ds.id); const sum = await validation.fileSum(ds.id);
      assert.deepEqual(validation.idsFilesOf(all).map((r) => r.file).sort(), ['a.ids', 'b.ids']); assert.ok(all.ids.file === 'b.ids' && !('failures' in all.idsFiles['a.ids']), 'the latest at its old place');
      assert.ok(validation.latestOf(all, 'topology').state === 'ok' && !('topology' in all) && validation.latestOf(all, 'rules') === null); assert.deepEqual(told, [[true, 'ids'], [true, 'ids'], [true, 'topology']]);
      assert.ok(/^[0-9a-f]{64}$/.test(sum) && validation.latestOf(all, 'ids').sum === sum && !validation.isOld(all.ids, sum) && validation.isOld(all.ids, 'another'), 'of this version, not of another');
      assert.ok(validation.isOld({ at: '2026-01-01T00:00:00Z' }, sum, '2026-02-01T00:00:00Z') && !validation.isOld({ at: '2026-02-02T00:00:00Z' }, sum, '2026-02-01T00:00:00Z'), 'by the day where there is no sum');
      const rows = (await D.require('docgen/model-quality').summary(ds.id)).rows; assert.deepEqual(rows.filter((r) => /[ab]\.ids/.test(r.name)).map((r) => r.state).sort(), ['ok', 'warn'], 'a row per IDS file in Kvalitetsrapport');
      // The answer: shown again by a card made anew while the model is the same, only told of once it is another.
      const memory = D.require('ui/kinds/check-memory'); const card = (answer) => { const s = { v: answer }; const el = document.createElement('div'); return { s, memo: memory.of(el, ds, 'classes', { state: s, draw: () => {}, field: 'v', read: () => null, found: (v) => memory.counted(v.n) }) }; };
      const one = card(null); await one.memo.ready; assert.equal(one.s.v, null, 'nothing kept yet'); one.s.v = { n: 3 }; await one.memo.keep();
      const two = card(null); await two.memo.ready; assert.deepEqual(two.s.v, { n: 3 });
      const failed = { v: null, error: '' }; const late = memory.of(document.createElement('div'), ds, 'classes', { state: failed, draw: () => {}, field: 'v', read: () => null, found: () => ({ state: 'ok', count: 0 }) });
      failed.error = 'no'; await late.ready; assert.equal(failed.v, null, 'an older answer is not put beside the error of a run that failed meanwhile');
      const ops = await datasets.ensureOpen(ds.id); const changed = new TextEncoder().encode(D.require('tests/fixtures/ifc').ifcText({ walls: 3 }));
      await D.require('data/model').replaceOriginal({ engine: ops.engine, datasetId: ds.id }, changed, 'testhus.ifc'); await datasets.save(ds.id);
      const three = card(null); await three.memo.ready; assert.equal(three.s.v, null, 'an older version\'s answer is not shown'); const now = await validation.fileSum(ds.id); assert.ok(validation.isOld(validation.latestOf(await validation.results(ds.id), 'classes'), now), 'but told of as older');
    } finally { await clean(); }
    return 'ok';
  }, 60000);

  test('check list: an IDS file has one row and one result, whether it is run by its name in the workspace or by its file\'s (J142)', async (assert) => {
    await D.ensure(['kontrollera']); const validation = D.require('data/ifc-validation'); const { idsRows } = D.require('ui/modes/model-checks');
    try {
      const ds = await model('Kravhuset'); const file = { id: 'k', kind: 'ids', name: 'Provkrav', source: { fileName: 'hus.ids' } }; const result = { checks: 1, pass: 1, fail: 0 };
      const before = await validation.record(ds.id, 'ids', { file: 'hus.ids', ...result }); const rows = idsRows(before, [file]);
      assert.deepEqual([rows.length, rows[0].id, rows[0].result && rows[0].result.file], [1, 'ids:k', 'hus.ids'], 'one kept earlier under the file\'s name is its result');
      const after = await validation.record(ds.id, 'ids', { file: 'Provkrav', fileName: 'hus.ids', ...result });
      assert.deepEqual(validation.idsFilesOf(after).map((r) => r.file), ['Provkrav'], 'and gives way to the one under the dataset\'s'); assert.equal(idsRows(after, [file]).length, 1);
      const quality = (await D.require('docgen/model-quality').summary(ds.id)).rows.filter((r) => r.id === 'ids'); assert.equal(quality.length, 1, 'counted once in Kvalitetsrapport');
    } finally { await clean(); }
    return 'ok';
  }, 60000);

  test('check list: three plain questions over the list, which is folded until it is asked for (P-3165), answered by their checks in words, with the check\'s number last (P-2400)', async (assert) => {
    await D.ensure(['kontrollera']); const folds = D.require('ui/tree').asAtFirst(); const p = await start(); const { shell } = p; const { outcome } = D.require('docgen/model-quality');
    try {
      const five = outcome('rules', { state: 'warn', count: 1, unknown: 0, met: 5, of: 6 }); assert.ok(five.state === 'warn' && five.text.startsWith(t('rulelib.met', { n: 5, of: 6 })), 'how many are met comes first: ' + five.text);
      assert.equal(outcome('rules', { state: 'ok', count: 0, met: 6, of: 6 }).text, t('rulelib.met', { n: 6, of: 6 }) + '.');
      const ds = await model('Frågehuset'); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset'); shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera');
      const said = (id) => p.see(`[data-check-asked="${id}"]`);
      await waitFor(() => said('file'), 20000, 'the questions');
      assert.deepEqual(Array.from(p.see('[data-check-asks]').querySelectorAll('[data-check-ask]')).map((x) => x.getAttribute('data-check-ask')), ['rules', 'file', 'clash']);
      assert.ok(p.see('[data-check-asks]').compareDocumentPosition(p.see('[data-checks-every]')) & 4 && rowOf(p.see('[data-checks-every]'), 'health'), 'the whole list under them');
      assert.ok(said('file').textContent.includes(t('checks.ask.none')), said('file').textContent);
      // Folded, one press away and one press back; a link to a check opens it at the check.
      const every = () => p.see('[data-checks-every]'); const shown = (id) => p.see(`[data-check-row="${id}"]`).checkVisibility(); const head = () => every().querySelector('summary');
      assert.ok(!every().open && !shown('health') && !p.see('[data-checks-run]').checkVisibility() && head().getClientRects().length && head().textContent.trim() === t('kontrollera.checks.back'), `the questions alone, and Alla kontroller folded: ${every().open}, ${shown('health')}, ${head().textContent}`);
      head().click(); await waitFor(() => shown('health'), 3000, 'the checks'); head().click(); await waitFor(() => !shown('health'), 3000, 'folded again');
      shell.store.set({ openCheck: { datasetId: ds.id, check: 'rooms' } }); await waitFor(() => every().open && shown('rooms') && p.see('.dm-right [data-card="rooms"]'), 10000, 'the check linked to, in its open list');
      // One press: the check is shown, run, and answers beside the question too.
      await p.press('[data-check-ask="file"]'); await waitFor(() => said('file').getAttribute('data-check-answer'), 60000, 'the answer');
      const state = said('file').getAttribute('data-check-answer'); assert.ok(['ok', 'warn'].includes(state) && said('file').textContent.includes(t('checks.ask.file.' + state)), said('file').textContent);
      const card = await waitFor(() => p.see('.dm-right [data-card="health"] [data-health-counts]') && p.see('.dm-right [data-card="health"]'), 10000, 'its card');
      for (const x of card.querySelectorAll('[data-health-check] .dm-collapsible-title')) assert.ok(/\(H\d\d\)$/.test(x.textContent), 'the number last: ' + x.textContent);
      assert.ok(card.querySelector('[data-health-check]'), 'something is told of');
      // What has no card that runs opens its tool.
      if (shell.closeSheets) shell.closeSheets();
      await p.press('[data-check-ask="clash"]'); await waitFor(() => p.see('[data-model-checks]'), 30000, 'the tool Krockar');
      await waitFor(() => p.see('[data-clash-result]'), 60000, 'and is answered without another press (G766)');
      // The tool reads the model while it opens: it is left before the model is taken away.
      await shell.activate('hantera'); await new Promise((r) => setTimeout(r, 500));
    } finally { folds(); await p.leave(); await clean(); }
    return 'ok';
  }, 120000);

  test('check list: the groups stand folded but for those with findings, what the person has folded stays so, and a search opens them to what answers it (P-3195)', async (assert) => {
    await D.ensure(['kontrollera']); const folds = D.require('ui/tree').asAtFirst(); const p = await start(); const { shell } = p; const validation = D.require('data/ifc-validation');
    try {
      const ds = await model('Sökhuset'); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset'); shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera');
      const group = (id) => p.see(`[data-check-group="${id}"] [data-part="main"]`); const open = (id) => group(id).getAttribute('aria-expanded') === 'true'; const row = (id) => p.see(`[data-check-row="${id}"]`); const rows = () => Array.from(p.root.querySelectorAll('[data-check-row]'), (x) => x.getAttribute('data-check-row'));
      await waitFor(() => group('model'), 20000, 'the groups'); p.see('[data-checks-every] summary').click(); await new Promise((r) => setTimeout(r, 300));
      assert.deepEqual(rows(), [], 'nothing found yet: every group folded');
      const warn = (check) => validation.record(ds.id, check, { state: 'warn', count: 1 });
      await warn('topology'); await waitFor(() => open('model') && row('topology'), 5000, 'the group opens for the finding'); assert.ok(!open('names') && !row('naming'), 'and no other');
      await validation.record(ds.id, 'naming', { state: 'ok', count: 0 }); await new Promise((r) => setTimeout(r, 400)); assert.ok(!open('names'), 'a clean answer opens nothing');
      group('model').click(); assert.ok(!open('model'), 'folded by the person'); await warn('network'); await new Promise((r) => setTimeout(r, 400)); assert.ok(!open('model'), 'and stays so when more is found');
      group('names').click(); assert.ok(open('names') && row('naming'), 'opened by the person');
      // What is written opens the groups to what answers it, by people's own words too, and the number is told.
      const field = p.see('[data-find-field]'); const said = p.see('[data-find-said]'); const write = (text) => { field.control.value = text; field.control.dispatchEvent(new Event('input', { bubbles: true })); };
      write('kollision'); assert.ok(row('clash') && open('model') && row('clash').textContent.includes(t('find.by', { words: '' }).trim()) && !row('rooms') && !group('site'), rows().join()); assert.equal(said.textContent, t('soka.hits', { n: String(rows().length) })); assert.ok(said.getAttribute('role') === 'status' && said.className === 'dm-visually-hidden', 'told to a screen reader');
      group('model').click(); assert.ok(open('model'), 'open to its hits while something is written');
      write('xyzzy'); assert.deepEqual(rows(), []); assert.ok(said.textContent === t('help.nohits') && said.className === 'dm-help', 'said when nothing answers: ' + said.textContent);
      const key = (k) => { const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }); field.control.dispatchEvent(ev); return ev.defaultPrevented; };
      assert.ok(key('Escape') && field.value === '' && said.textContent === '', 'Escape empties the field'); assert.ok(!open('model') && open('names'), 'and the groups stand as before the search'); assert.ok(!key('Escape'), 'an empty field leaves Escape to others');
      // The box of a group is about the rows seen.
      write('rum'); const seen = Array.from(p.root.querySelectorAll('[data-check-row] [data-part="box"]')).filter((x) => x.closest('[data-check-row]')).map((x) => x.closest('[data-check-row]').getAttribute('data-check-row')); assert.ok(seen.includes('rooms') && !seen.includes('topology'), seen.join());
      p.see('[data-check-group="model"] [data-part="box"]').click(); const mine = Array.from(p.root.querySelectorAll('[data-check-row] [data-part="main"][aria-checked="true"]')).length; assert.ok(mine > 0 && p.see('[data-checks-run]').textContent.includes(t('checks.run.n', { n: mine })), 'only those found are ticked: ' + mine + ', ' + p.see('[data-checks-run]').textContent);
      // Enter takes the only one left; a check asked for from elsewhere is shown, whatever is written.
      write('bsdd'); assert.deepEqual(rows(), ['bsdd']); assert.ok(key('Enter')); await waitFor(() => p.see('.dm-tree-current [data-check-open="bsdd"]'), 5000, 'the only one, chosen');
      if (shell.closeSheets) shell.closeSheets(); shell.store.set({ openCheck: { datasetId: ds.id, check: 'rooms' } }); await waitFor(() => row('rooms') && field.value === '' && p.see('.dm-right [data-card="rooms"]'), 10000, 'the check linked to');
      await shell.activate('hantera'); await shell.activate('kontrollera'); await waitFor(() => group('model') && open('names'), 10000, 'the list anew'); await new Promise((r) => setTimeout(r, 500)); assert.ok(!open('model') && !open('site'), 'the person\'s folds are remembered, and a link leaves none');
    } finally { folds(); await p.leave(); await clean(); }
    return 'ok';
  }, 90000);

  test('check list: a check that breaks is told of in the app\'s words beside its question, not in the program\'s (P-3184)', async (assert) => {
    await D.ensure(['kontrollera']); const p = await start(); const { shell } = p; const raw = 'Error: no such table: _entities at step 7';
    try {
      const ds = await model('Trasiga huset'); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset'); shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera');
      await waitFor(() => rowOf(document, 'health'), 20000, 'the list'); await p.press('[data-check-open="health"]');
      const el = /** @type {any} */ (await waitFor(() => Array.from(p.root.querySelectorAll('.dm-right *')).find((x) => /** @type {any} */ (x).check && /** @type {any} */ (x).check.run), 20000, 'the card with its check'));
      Object.defineProperty(el, 'check', { configurable: true, value: Object.assign({}, el.check, { ready: Promise.resolve(), run: async () => raw }) });
      if (shell.closeSheets) shell.closeSheets();
      await p.press('[data-check-ask="file"]'); const asked = () => p.root.querySelector('[data-check-asked="file"]');
      await waitFor(() => asked() && asked().getAttribute('data-check-answer') === 'failed', 30000, 'the answer');
      const said = asked().querySelector('[data-check-said]').textContent; assert.equal(said, t('checks.ask.failed')); assert.ok(!said.includes('table') && said !== 'checks.ask.failed', said);
    } finally { await p.leave(); await clean(); }
    return 'ok';
  }, 60000);

  test('check list: the checks in groups with state and day, those chosen run in order, and the place in the list is kept (P-1231)', async (assert) => {
    await D.ensure(['kontrollera']); const p = await start(); const { shell } = p; const row = (id) => rowOf(document, id); const state = (id) => row(id) && row(id).getAttribute('data-check-state');
    try {
      const ds = await model('Listhuset'); const rule = '<?xml version="1.0"?><ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS"><ids:info><ids:title>Krav</ids:title></ids:info><ids:specifications><ids:specification name="Väggar bär" ifcVersion="IFC4"><ids:applicability minOccurs="1"><ids:entity><ids:name><ids:simpleValue>IFCWALL</ids:simpleValue></ids:name></ids:entity></ids:applicability><ids:requirements><ids:property cardinality="required"><ids:propertySet><ids:simpleValue>Pset_WallCommon</ids:simpleValue></ids:propertySet><ids:baseName><ids:simpleValue>LoadBearing</ids:simpleValue></ids:baseName></ids:property></ids:requirements></ids:specification></ids:specifications></ids:ids>';
      const ids = await D.require('io/import').run(new File([rule], 'listkrav.ids'), { format: 'ids' }, null, 'Listkrav'); made.push(ids.id);
      await waitFor(() => [ds.id, ids.id].every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'the datasets'); shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera');
      await waitFor(() => row('health') && row('ids:' + ids.id), 20000, 'the list'); assert.deepEqual([state('health'), state('design'), state('ids:' + ids.id)], ['', '', ''], 'nothing tried yet');
      assert.ok(row('clash').textContent.includes(t('modelquality.state.none')) && row('clash').getAttribute('data-check-state') === '', 'the clashes too, in a row of their own (G497)');
      // A check that only told of things has been made: its row never says the contrary (P-2916).
      await D.require('data/ifc-validation').record(ds.id, 'drawing', { at: new Date().toISOString(), checks: [{ severity: 'info', count: 2 }], count: 2 }); await waitFor(() => state('drawing') === 'info', 5000, 'told of only: ' + state('drawing')); assert.ok(row('drawing').textContent.includes(t('modelquality.state.info')) && !row('drawing').textContent.includes(t('modelquality.state.none')), row('drawing').textContent);
      assert.ok(p.see('.dm-right [data-card="defects"]') && p.see('[data-checks-run] button').disabled, 'Brister beside the list, and nothing to run before a choice');
      for (const id of ['health', 'design', 'ids:' + ids.id]) row(id).querySelector('[data-part="box"]').click();
      await waitFor(() => !p.see('[data-checks-run] button').disabled, 3000, 'the choice'); assert.ok(p.see('[data-checks-run]').textContent.includes('3'), p.see('[data-checks-run]').textContent);
      await p.press('[data-checks-run]'); await waitFor(() => p.see('[data-checks-done]'), 90000, 'all run');
      await waitFor(() => ['health', 'design', 'ids:' + ids.id].every((id) => state(id)), 10000, 'their states'); assert.ok(state('ids:' + ids.id) === 'ok' && !['failed', ''].includes(state('health')), row('health').textContent);
      assert.ok(row('health').textContent.includes(t('checks.tried', { date: '' }).trim().split(' ')[0]) && !row('health').hasAttribute('data-check-old'), 'with its day: ' + row('health').textContent); assert.equal(state('rooms'), '', 'the others are as they were');
      // The check chosen fills the inspector, with its answer; a wide one takes the work area and leads back.
      const health = await waitFor(() => step(p.root || document, 'health'), 5000, 'the card'); assert.ok(health.closest('.dm-right') && health.querySelector('[data-health-counts]'), health.textContent); assert.equal(p.see('[data-check-kept]').getAttribute('data-check-kept'), 'health');
      await p.press(`[data-check-open="ids:${ids.id}"]`); assert.ok(p.see('.dm-right [data-card="ids-file"] [data-ids-file-spec="Väggar bär"]'), 'the IDS file\'s specifications');
      await p.press('[data-check-open="compare"]'); assert.ok(p.see('.dm-center [data-card="compare"]') && p.see('[data-kontrollera-model]').hidden); assert.ok(p.see('.dm-center [data-check-title="compare"]') && p.see('.dm-right [data-check-about="compare"]') && p.see('.dm-right h3').textContent === t('compare.title'), 'named on its page and told of in the inspector (J140)'); await p.press('[data-check-back]'); assert.ok(!p.see('[data-kontrollera-model]').hidden && !p.see('[data-card="compare"]') && !p.see('[data-check-about]'), 'back in the list');
      // Away and back: the same check, the same choice.
      await p.press('[data-check-open="health"]'); await shell.activate('hantera'); await shell.activate('kontrollera');
      await waitFor(() => p.see('.dm-right [data-card="health"] [data-health-counts]'), 10000, 'the same check with its answer'); assert.ok(p.see('[data-checks-run]').textContent.includes('3'), 'the same choice');
      // The process guide's way in.
      shell.store.set({ openCheck: { datasetId: ds.id, check: 'design' } }); await waitFor(() => p.see('.dm-right [data-card="design"]') && !shell.store.get().openCheck, 5000, 'the check asked for');
      // One far down the list comes into view, also when its group was folded (G516).
      const seen = (id) => { const r = p.see(`[data-check-row="${id}"]`); const pane = p.see('.dm-center'); if (!r) return false; const a = r.getBoundingClientRect(); const b = pane.getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1; };
      p.see('.dm-center').scrollTop = 0; const far = 'photo'; assert.ok(!seen(far), 'below the edge at first');
      shell.store.set({ openCheck: { datasetId: ds.id, check: far } }); await waitFor(() => seen(far), 5000, 'the row in view'); assert.ok(row(far).querySelector('[aria-current], [aria-selected="true"]') || /current|active/.test(row(far).outerHTML.slice(0, 600)), row(far).outerHTML.slice(0, 600));
      await shell.activate('hantera'); shell.store.set({ openCheck: { datasetId: ds.id, check: 'as-built' } }); await shell.activate('kontrollera'); await waitFor(() => p.see('.dm-right [data-card="as-built"]') && seen('as-built'), 10000, 'and when Kontrollera is opened with it');
    } finally { await p.leave(); await clean(); }
    return 'ok';
  }, 180000);

  test('check list: a card\'s last button stays where it is when the lines over the card come, also without scroll anchoring as in Safari (P-2760)', async (assert) => {
    await D.ensure(['kontrollera']); const p = await start(); const { shell } = p; const plain = document.createElement('style'); plain.textContent = '* { overflow-anchor: none !important; }'; document.head.append(plain);
    try {
      const ds = await model('Paketets hus'); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset'); shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera');
      await waitFor(() => rowOf(document, 'permit'), 20000, 'the list'); step(p.root, 'permit'); await waitFor(() => p.see('[data-permit-run]'), 20000, 'the card');
      const run = p.see('[data-permit-run]'); (run.querySelector('button') || run).click(); await waitFor(() => p.see('[data-permit-package]') && p.root.querySelector('[data-check-kept="permit"]')?.hidden === false, 60000, 'the answer, kept');
      // As the moment before the answer is kept: the lines are not there yet, and the person has scrolled down to the last button.
      const last = p.see('[data-permit-package]'); const lines = ['kept', 'rules'].map((k) => p.root.querySelector(`[data-check-${k}="permit"]`)); for (const l of lines) l.hidden = true; const high = () => lines.reduce((a, l) => a + l.offsetHeight, 0);
      last.scrollIntoView({ block: 'center' }); let box = last.parentElement; while (box && !(box.scrollTop > 0)) box = box.parentElement; assert.ok(box, 'the panel is scrolled to the button'); const top = last.getBoundingClientRect().top;
      await D.require('data/ifc-validation').record(ds.id, 'permit', { state: 'warn' }); await waitFor(() => high() > 10, 10000, 'the lines');
      assert.ok(last.isConnected && Math.abs(last.getBoundingClientRect().top - top) <= 2, `the button went from ${top} to ${last.getBoundingClientRect().top} when ${high()} px came above it`);
      return `${high()} px came above it`;
    } finally { plain.remove(); await p.leave(); await clean(); }
    return 'ok';
  }, 120000);

  // An empty answer that looks like a pass is the worst a check can say: a model with next to nothing in it has passed no check of its parts.
  test('check list: a model of one thing without a shape, and no plan beside it, passes no check of its parts, in any country', async (assert) => {
    await D.ensure(['kontrollera']); const p = await start(); const { shell } = p; const validation = D.require('data/ifc-validation'); const { outcome } = D.require('docgen/model-quality'); const country = D.require('data/country'); const consent = D.require('platform/consent'); const was = [country.choice(), country.stateChoice()];
    // The file itself can be right with nothing in it.
    const OF_THE_FILE = ['validation', 'native', 'health', 'injection'];
    const bare = ["ISO-10303-21;", "HEADER;", "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('tom.ifc','2026-12-25T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4X3_ADD2'));", "ENDSEC;", "DATA;", "#1=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'Tomt',$,$,$,$,(#5),#2);", "#2=IFCUNITASSIGNMENT((#3));", "#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);", "#4=IFCCARTESIANPOINT((0.,0.,0.));", "#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#6,$);", "#6=IFCAXIS2PLACEMENT3D(#4,$,$);", "#7=IFCBUILDINGSTOREY('1YvctVUKr0kugbFTf53O9L',$,'Plan 1',$,$,$,$,$,.ELEMENT.,0.);", "#8=IFCRELAGGREGATES('2YvctVUKr0kugbFTf53O9L',$,$,$,#1,(#7));", "#9=IFCBUILDINGELEMENTPROXY('3YvctVUKr0kugbFTf53O9L',$,'En sak',$,$,$,$,$,$);", "#10=IFCRELCONTAINEDINSPATIALSTRUCTURE('0ZvctVUKr0kugbFTf53O9L',$,$,$,(#9),#7);", "ENDSEC;", "END-ISO-10303-21;", ""].join('\n');
    const told = []; const clean_ = [];
    try {
      consent.setAsker(async () => null); const ds = await D.require('io/import').run(new File([bare], 'tom.ifc'), { format: 'model' }, null, 'Tomt'); made.push(ds.id); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the model');
      const seen = new Set();
      for (const code of ['SE', 'NO', 'DE']) {
        await country.set(code); if (code === 'DE') await country.setState('HE'); await shell.activate('hantera'); shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera'); await waitFor(() => rowOf(document, 'defects'), 20000, 'the list'); groups(document);
        const ids = Array.from(p.root.querySelectorAll('[data-check-row]')).map((r) => r.getAttribute('data-check-row')).filter((id) => !seen.has(id));
        for (const id of ids) {
          seen.add(id); const card = await waitFor(() => step(p.root, id), 20000, 'the card ' + id); const check = card.check; if (!check) { told.push(id + ': -'); continue; }
          await check.ready; const fault = await Promise.race([check.run().catch((e) => String((e && e.message) || e)), new Promise((r) => setTimeout(() => r('slow'), 20000))]);
          const r = validation.latestOf(await validation.results(ds.id), id); const got = r ? outcome(id, r) : { state: 'none', text: String(fault).slice(0, 60) }; told.push(`${id}: ${got.state} ${got.text}`);
          if (got.state === 'ok' && !OF_THE_FILE.includes(id)) clean_.push(id);
        }
      }
      assert.deepEqual(clean_, [], 'passed with nothing to try: ' + told.join(' | '));
    } finally { consent.setAsker(null); await country.setState(was[1]).catch(() => {}); await country.set(was[0]); await p.leave(); await clean(); }
    return told.join(' | ');
  }, 240000);

  test('check list: a house on the map without a plan beside it is told as tried in part, in Norway and in Germany', async (assert) => {
    await D.ensure(['kontrollera', 'plan', 'import']); const validation = D.require('data/ifc-validation'); const { outcome } = D.require('docgen/model-quality'); const country = D.require('data/country'); const was = [country.choice(), country.stateChoice()];
    const text = D.require('tests/house-fixture').house({ windows: true }).text; const ctx = (/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(text) || [])[1]; const told = [];
    const placed = text.replace('ENDSEC;\nEND-ISO', `#90001=IFCPROJECTEDCRS('EPSG:25832',$,'ETRS89','NN2000','UTM','32N',$);\n#90002=IFCMAPCONVERSION(#${ctx},#90001,600050.,6640050.,110.,1.,0.,1.);\nENDSEC;\nEND-ISO`); assert.ok(placed !== text);
    const ui = { button: (o) => { const b = document.createElement('button'); b.textContent = o.label; return b; } };
    try {
      const ds = await D.require('io/import').run(new File([placed], 'hus.ifc'), { format: 'model' }, null, 'Utan plan'); made.push(ds.id);
      for (const [code, id] of [['NO', 'norway-check'], ['DE', 'germany-check']]) {
        await country.set(code); if (code === 'DE') await country.setState('HE');
        const el = /** @type {any} */ (D.require('ui/kinds/' + id + '-card').card({ ui, shell: { log() {} }, store: { get: () => ({ datasets: [ds] }), set() {} } }, ds)); await el.check.ready; assert.equal(await el.check.run(), '', id);
        const r = validation.latestOf(await validation.results(ds.id), id); const got = outcome(id, r); told.push(`${id}: ${got.state} ${got.text}`);
        assert.ok(r.left >= 1 && got.state !== 'ok' && got.text.includes(t('modelquality.left', { n: '1' })), told.join(' | ')); assert.ok(el.querySelector(`[data-${code === 'NO' ? 'norway' : 'germany'}-noplan]`), 'and said in the card');
      }
    } finally { await country.setState(was[1]).catch(() => {}); await country.set(was[0]); await clean(); }
    return told.join(' | ');
  }, 120000);

  test('check list: a card made anew while its model is read says that it goes on, and shows the answer or the error (P-3297)', async (assert) => {
    await D.ensure(['kontrollera']); const p = await start(); const { shell } = p; const validation = D.require('data/ifc-validation');
    const ops = await D.ensure(['model-new', 'engines', 'recipes'], () => D.require('data/ifc-ops')); const real = Object.assign({}, ops);
    const CHECKS = /** @type {Array<[string, string, any, string]>} */ ([['topology', 'topologyOf', [{ storey: 'Plan 1', closed: true, walls: 4, rooms: [{}], external: [], dangles: [] }], '[data-topology-storey]'],
      ['classes', 'classReportOf', { schema: 'IFC4', elements: 3 }, '[data-classes-summary]'], ['native', 'nativeReportOf', { status: { count: 1, examples: [] } }, '[data-native-check]'], ['basics', 'basicsOf', { schema: 'IFC4', checks: [] }, '[data-basics-summary]']]);
    try {
      const ds = await model('Omritade huset'); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the model'); shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera');
      for (const [id, fn, answer, sign] of CHECKS) {
        let reads = 0; let end = /** @type {any} */ (null); ops[fn] = () => { reads++; return new Promise((ok, no) => { end = { ok, no }; }); };
        const card = () => p.root.querySelector(`[data-card="${id}"]`); const busy = () => !!card() && card().querySelector(`[data-${id}-run]`).loading;
        /** Pressed, and the page drawn anew by a save before the answer has come. @param {() => Promise<any>} save */
        const begun = async (save) => {
          end = null; reads = 0; const was = await waitFor(() => step(p.root, id), 20000, id); await p.press(`[data-${id}-run]`); await waitFor(() => end, 5000, id + ' is read'); assert.ok(busy(), id + ': the wait is shown');
          await save(); await waitFor(() => card() && card() !== was, 10000, id + ': the card made anew'); assert.ok(busy(), id + ': the new card says that it goes on');
        };
        // A description, as an example gets when it has been taken in: the file is the same.
        await begun(() => datasets.updateMeta(ds.id, { description: id })); end.ok(answer); await waitFor(() => card().querySelector(sign), 5000, id + ': the answer in the new card'); assert.deepEqual([busy(), reads], [false, 1], id + ': read once');
        await waitFor(async () => { const all = await validation.results(ds.id); const r = validation.latestOf(all, id); return r && r.sum === await validation.fileSum(ds.id); }, 5000, id + ': kept as of the file as it is');
        await begun(() => datasets.updateMeta(ds.id, { description: id + ' 2' })); end.no(new Error('the wheel broke')); const fault = await waitFor(() => card().querySelector(`[data-${id}-error]`), 5000, id + ': the error in the new card'); assert.ok(fault.textContent.includes('the wheel broke') && !busy(), fault.textContent);
        if (id !== 'classes') continue;
        // Another file meanwhile: the answer is of the one before, and is told of as older instead of shown.
        await begun(async () => { const text = D.require('tests/fixtures/ifc').ifcText({ walls: 3 }); await D.require('data/model').replaceOriginal({ engine: (await datasets.ensureOpen(ds.id)).engine, datasetId: ds.id }, new TextEncoder().encode(text), 'testhus.ifc'); await datasets.save(ds.id); });
        end.ok(answer); await waitFor(() => !busy(), 5000, 'done'); await waitFor(() => { const r = rowOf(p.root, id); return r && r.hasAttribute('data-check-old'); }, 5000, 'the row says that it is of an older version'); assert.ok(!card().querySelector(sign), 'not shown as the answer of the new file');
      }
    } finally { Object.assign(ops, real); await p.leave(); await clean(); }
    return 'ok';
  }, 120000);

  /** The cards that read a model, with what shows their answer. */
  const CARDS = /** @type {Array<[string, string, string]>} */ ([['health', 'health-card', '[data-health-counts]'], ['defects', 'defects-card', '[data-defects-counts]'], ['designations', 'designations-card', '[data-designations-findings]'],
    ['naming', 'naming-card', '[data-naming-count]:not([data-naming-count=""])'], ['bsdd', 'bsdd-card', '[data-bsdd-result]'], ['georef', 'georef-card', '[data-georef-file]'], ['rules', 'rules-card', '[data-rules-summary]'], ['permit', 'permit-card', '[data-permit-ready]'],
    ['plan-check', 'plan-check-card', '[data-plancheck-result]'], ['norway-check', 'norway-check-card', '[data-norway-measures]'], ['germany-check', 'germany-check-card', '[data-germany-measures]'], ['void-provisions', 'void-provision-card', '[data-voidprov-summary]'],
    ['federated', 'federated-card', '[data-federated-result]'], ['as-built', 'as-built-card', '[data-asbuilt-changed]'], ['engine-compare', 'engine-compare-card', '[data-engine-compare-table]']]);

  test('check list: every card that reads a model goes on in the card made anew while it reads, and gives it its answer, once', async (assert) => {
    await D.ensure(['kontrollera', 'draw', 'ai-tools', 'engines', 'recipes', 'model-new']); const validation = D.require('data/ifc-validation'); const naming = D.require('data/naming'); const rules = await naming.list(); const sumOf = validation.fileSum; const errors = []; const failed = [];
    try {
      await naming.save([{ cls: 'IfcWall', attribute: 'namn', form: 'V-*', unique: '' }]);
      const placed = async (/** @type {string} */ name) => { const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText({ style: true, map: [511600, 6570600] })], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds; };
      const { id } = await placed('Kortens hus'); const other = await placed('Huset bredvid'); let list = [await datasets.get(id), await datasets.get(other.id)];
      const ctx = { ui: D.require('ui/basic'), store: { get: () => ({ datasets: list }), set() {}, subscribe: () => () => {} }, shell: { log: (/** @type {string} */ text, /** @type {string} */ kind) => { if (kind === 'error') errors.push(text); }, activate() {} } };
      for (const [check, file, sign] of CARDS) {
        const module = D.require('ui/kinds/' + file);
        const card = () => { const x = (module.card || module.create)(ctx, list[0]); const el = x.el || x; document.body.appendChild(el); return el; };
        // The run is held at its first step; the others ask for the sum as usual.
        let go = () => {}; let kept = 0; const off = validation.subscribe((/** @type {string} */ of, /** @type {string} */ what) => { if (of === id && what === check) kept++; }); const was = card(); let anew = /** @type {any} */ (null); await was.check.ready;
        try {
          validation.fileSum = (/** @type {string} */ of) => new Promise((ok) => { go = () => ok(sumOf(of)); }); const run = was.check.run(); validation.fileSum = sumOf;
          await datasets.updateMeta(id, { description: check }); list = [await datasets.get(id), list[1]]; anew = card(); const buttons = (/** @type {any} */ el) => Array.from(el.querySelectorAll('dm-button')).filter((/** @type {any} */ b) => b.loading).length;
          assert.ok(buttons(was) === 1 && buttons(anew) === 1 && !anew.querySelector(sign), `${check}: the new card says that it goes on: ${buttons(was)}, ${buttons(anew)}`);
          const follows = anew.check.run(); go(); assert.deepEqual([await run, await follows], ['', ''], check + ': ' + errors.join());
          assert.ok(buttons(was) === 0 && buttons(anew) === 0 && was.querySelector(sign) && anew.querySelector(sign), check + ': the answer in both: ' + anew.textContent.slice(0, 300)); const drawn = (/** @type {any} */ el) => el.querySelector(sign).outerHTML.replace(/"(inp|sel|list|dm)-\d+"/g, '"$1"'); // A card may fill in a part after its answer (the sources of a place): both are given the time to.
          const t0 = performance.now(); while (drawn(anew) !== drawn(was) && performance.now() - t0 < 5000) await new Promise((ok) => setTimeout(ok, 50));
          assert.equal(drawn(anew), drawn(was), check); // but for the number each field gets for its label
          assert.equal(kept, 1, check + ': kept once'); const r = validation.latestOf(await validation.results(id), check); assert.equal(r.sum, await sumOf(id), check + ': as of the file it was read from');
        } catch (err) { failed.push(check + ': ' + String((err && err.message) || err)); } finally { validation.fileSum = sumOf; go(); off(); was.remove(); if (anew) anew.remove(); }
      }
      // Every card is tried, so that one fault does not hide another's.
      assert.equal(failed.join('\n'), '');
    } finally { validation.fileSum = sumOf; await naming.save(rules); await clean(); }
    return 'ok';
  }, 240000);

  test('check list: a press on any card while the answer before is being kept is a run of its own, and those of plans show no answer of other plans and models', async (assert) => {
    await D.ensure(['kontrollera', 'draw', 'ai-tools', 'engines', 'recipes', 'model-new']); const validation = D.require('data/ifc-validation'); const naming = D.require('data/naming'); const rules = await naming.list(); const keepAnswer = validation.keepAnswer; const failed = []; const shown = [];
    try {
      await naming.save([{ cls: 'IfcWall', attribute: 'namn', form: 'V-*', unique: '' }]);
      const placed = async (/** @type {string} */ name) => { const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText({ style: true, map: [511600, 6570600] })], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds; };
      const { id } = await placed('Sparade huset'); const other = await placed('Huset intill'); const both = [await datasets.get(id), await datasets.get(other.id)]; let list = both;
      const ctx = { ui: D.require('ui/basic'), store: { get: () => ({ datasets: list }), set() {}, subscribe: () => () => {} }, shell: { log() {}, activate() {} } };
      for (const [check, file, sign] of CARDS) {
        const module = D.require('ui/kinds/' + file); const cards = /** @type {any[]} */ ([]); const card = () => { const x = (module.card || module.create)(ctx, both[0]); const el = x.el || x; document.body.appendChild(el); cards.push(el); return el; };
        let go = () => {}; let kept = 0; const off = validation.subscribe((/** @type {string} */ of, /** @type {string} */ what) => { if (of === id && what === check) kept++; });
        try {
          list = both; const was = card(); await was.check.ready; let held = false; validation.keepAnswer = async (/** @type {any[]} */ ...args) => { held = true; await new Promise((ok) => { go = () => ok(undefined); }); return keepAnswer(...args); };
          const first = was.check.run(); await waitFor(() => held, 30000, check + ': being kept'); validation.keepAnswer = keepAnswer; const anew = card(); const press = anew.check.start(); go(); await first; await press;
          assert.deepEqual([kept, !!anew.querySelector(sign)], [2, true], check + ': a run of its own');
          if (!['plan-check', 'norway-check', 'germany-check'].includes(check)) continue;
          list = [both[0]]; const alone = card(); await alone.check.ready; assert.ok(!alone.querySelector(sign), check + ': not shown when another model is gone'); list = both; const again = card(); await again.check.ready; assert.ok(again.querySelector(sign), check + ': shown for the workspace it is of'); shown.push(check);
        } catch (err) { failed.push(String((err && err.message) || err)); } finally { validation.keepAnswer = keepAnswer; go(); off(); cards.forEach((el) => el.remove()); }
      }
      assert.equal(failed.join('\n'), ''); assert.equal(shown.length, 3);
    } finally { validation.keepAnswer = keepAnswer; await naming.save(rules); await clean(); }
    return 'ok';
  }, 300000);

  test('check list: an answer of another workspace is not shown, and a press while it is being kept is a run of its own', async (assert) => {
    await D.ensure(['kontrollera']); const memory = D.require('ui/kinds/check-memory'); const validation = D.require('data/ifc-validation'); const keepAnswer = validation.keepAnswer; let letGo = () => {};
    try {
      const ds = await model('Planhuset'); const list = (/** @type {string[]} */ ...ids) => [ds, { id: 'bin', kind: 'plan', trashed: true }, { id: 'table', kind: 'table' }, ...ids.map((x) => ({ id: x, kind: 'plan' }))]; let reads = 0;
      const card = (/** @type {any[]} */ datasets) => { const s = /** @type {any} */ ({ busy: '', error: '', result: null }); const el = document.createElement('div'); document.body.appendChild(el);
        return { s, el, memo: memory.of(el, ds, 'egen', { state: s, draw() {}, basis: () => memory.workspace(ds, datasets), read: async () => { reads++; return { of: memory.workspace(ds, datasets), n: reads }; }, found: () => ({ state: 'ok', count: 0 }) }) }; };
      const a = card(list()); await a.memo.ready; validation.keepAnswer = async (/** @type {any[]} */ ...args) => { await new Promise((ok) => { letGo = () => ok(undefined); }); return keepAnswer(...args); };
      const first = a.memo.run(); await waitFor(() => a.s.result, 5000, 'the first answer'); await new Promise((r) => setTimeout(r, 50)); validation.keepAnswer = keepAnswer;
      const b = card(list('plan-1')); const second = b.memo.start(); await waitFor(() => reads === 2, 5000, 'a run of its own'); letGo(); await first; await second; assert.deepEqual([b.s.result.of, b.s.result.n, b.s.busy], ['plan-1', 2, '']);
      const c = card(list()); await c.memo.ready; assert.equal(c.s.result, null, 'the answer is of a workspace with a plan'); const d = card(list('plan-1')); await d.memo.ready; assert.equal(d.s.result.n, 2, 'shown for the workspace it is of');
      for (const x of [a, b, c, d]) x.el.remove();
    } finally { validation.keepAnswer = keepAnswer; letGo(); await clean(); }
    return 'ok';
  }, 60000);

  test('check list: a card made meanwhile hears how far a run has come and can stop it, and what the run is given, leaves and answers for another file is right', async (assert) => {
    await D.ensure(['kontrollera']); const memory = D.require('ui/kinds/check-memory'); const validation = D.require('data/ifc-validation');
    try {
      const ds = await model('Lyssnarhuset'); const reads = /** @type {any[]} */ ([]); const done = /** @type {any[]} */ ([]);
      const card = () => { const s = /** @type {any} */ ({ busy: '', error: '', result: null, said: '' }); const el = document.createElement('div'); document.body.appendChild(el);
        return { s, el, memo: memory.of(el, ds, 'egen', { state: s, draw() {}, busy: 'run', stopped: 'stopped', stays: (/** @type {string} */ how) => how === 'more', told: (/** @type {string} */ x) => { s.said = x; }, done: (/** @type {any} */ v, /** @type {string} */ how) => done.push([v, how]),
          read: (/** @type {any} */ job, /** @type {string} */ how) => new Promise((ok, no) => { reads.push({ ...job, how, ok, no }); job.signal.addEventListener('abort', () => no(new DOMException('', 'AbortError'))); }), found: () => ({ state: 'ok', count: 0 }) }) }; };
      const next = async (/** @type {number} */ n) => { await waitFor(() => reads.length === n, 5000, 'read ' + n); return reads[n - 1]; };
      const a = card(); const first = a.memo.start('all'); let job = await next(1); job.tell('half'); const b = card();
      assert.deepEqual([a.s.said, b.s.said, a.s.busy, b.s.busy], ['half', 'half', 'run', 'run']); job.tell('more'); assert.equal(b.s.said, 'more', 'and what comes after');
      const joined = b.memo.run(); job.ok({ n: 1 }); await first; await joined; assert.deepEqual([reads.length, job.how, a.s.result.n, b.s.result.n, done, b.s.busy], [1, 'all', 1, 1, [[{ n: 1 }, 'all']], '']);
      // Once more with the answer left standing, stopped from a card made meanwhile: the answer before is back in the card that began.
      const second = a.memo.start('more'); assert.equal(a.s.result.n, 1, 'left while it is read'); job = await next(2); assert.equal(job.before.n, 1); const c = card(); const told = c.memo.run(); assert.equal(c.s.result, null); c.s.stop(); await second;
      assert.deepEqual([await told, a.s.busy, a.s.result.n, a.s.stopped, a.s.error, done.length], ['stopped', '', 1, true, '', 1]);
      // An error is told in both, and the same run is asked for once more.
      const third = a.memo.start('all'); job = await next(3); const d = card(); const failed = d.memo.run(); job.no(new Error('no')); await third; assert.equal(await failed, 'no'); assert.ok(a.s.error === 'no' && d.s.denied.message === 'no');
      const fourth = d.s.again(); job = await next(4); assert.equal(job.how, 'all');
      // Another file meanwhile: the answer is not the new card's, and is kept as of the file before.
      const before = await validation.fileSum(ds.id); await D.require('data/model').replaceOriginal({ engine: (await datasets.ensureOpen(ds.id)).engine, datasetId: ds.id }, new TextEncoder().encode(D.require('tests/fixtures/ifc').ifcText({ walls: 3 })), 'testhus.ifc'); await datasets.save(ds.id);
      const e = card(); job.ok({ n: 4 }); await fourth; await waitFor(() => !e.s.busy, 5000, 'done'); assert.deepEqual([d.s.result.n, e.s.result, e.s.error], [4, null, '']); await waitFor(async () => { const r = validation.latestOf(await validation.results(ds.id), 'egen'); return r.sum === before && validation.isOld(r, await validation.fileSum(ds.id)); }, 5000, 'as of the file before');
      for (const x of [a, b, c, d, e]) x.el.remove();
    } finally { await clean(); }
    return 'ok';
  }, 60000);

  test('check list: Brister runs after the others chosen, and native IFC tried from it stands in its own row and is counted the next time', async (assert) => {
    await D.ensure(['kontrollera', 'draw']); const p = await start(); const { shell } = p; const validation = D.require('data/ifc-validation'); const defects = D.require('analysis/defects');
    const ops = await D.ensure(['model-new', 'engines', 'recipes'], () => D.require('data/ifc-ops')); const real = ops.nativeReportOf; const told = []; let off = () => {};
    try {
      const ds = await model('Bristhuset');
      // A model without furniture and doors is no model without findings (G499), in the list too.
      const bare = D.require('ui/kinds/furniture-card').create({ ui: { button: D.require('ui/basic').button, toast: { show() {} } }, store: { set() {} }, shell: { log() {}, activate() {} } }, ds); await bare.el.check.run();
      assert.ok(!bare.el.querySelector('dm-badge[kind="ok"]') && validation.latestOf(await validation.results(ds.id), 'furniture').tried === 0, bare.el.textContent);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the model'); shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera');
      const box = (id) => { const r = rowOf(document, id); return r && r.querySelector('[data-part="box"]'); }; await waitFor(() => box('defects') && box('design'), 20000, 'the list');
      const empty = await waitFor(() => p.see('[data-check-row="furniture"][data-check-state="empty"]'), 5000, 'the furniture\'s row'); assert.ok(empty.textContent.includes(t('modelquality.state.empty')) && !empty.querySelector('dm-badge[kind="ok"]'), empty.textContent); box('defects').click(); box('design').click();
      await waitFor(() => !p.see('[data-checks-run] button').disabled, 3000, 'the choice'); off = validation.subscribe((id, check) => told.push(check)); await p.press('[data-checks-run]'); await waitFor(() => p.see('[data-checks-done]'), 120000, 'both run');
      // An answer is kept, and told of, before the run is said to be done (P-1873).
      assert.ok(told.includes('design') && told[told.length - 1] === 'defects', 'Brister last: ' + told.join());
      ops.nativeReportOf = async () => ({ status: { count: 1, examples: [] }, people: { count: 2, personal: 1, examples: [] }, names: { count: 0 }, steps: [] });
      const first = await defects.gather(ds.id); assert.ok(first.never.includes('native'), 'not tried yet');
      const more = await defects.withNative(ds.id, first); const kept = validation.latestOf(await validation.results(ds.id), 'native');
      assert.ok(!more.never.includes('native') && kept && kept.count === 2 && kept.state === 'warn', 'kept as the check\'s own result: ' + JSON.stringify(kept)); assert.ok(await defects.latest(ds.id), 'and the list still holds');
      const again = await defects.gather(ds.id); assert.ok(!again.never.includes('native') && again.all.filter((d) => d.source === 'native').length === 2, 'counted without being tried anew');
      await waitFor(() => rowOf(document, 'native').getAttribute('data-check-state') === 'warn', 5000, 'its row');
      await p.press('[data-check-open="native"]'); await waitFor(() => p.see('.dm-right [data-card="native"] [data-native-check="status"][data-native-count="1"]'), 5000, 'the answer in its own card');
    } finally { ops.nativeReportOf = real; off(); await p.leave(); await clean(); }
    return 'ok';
  }, 240000);

  test('check list: rules without a measure to try are told of as unknown, neither findings nor clean', (assert) => {
    const { outcome } = D.require('docgen/model-quality');
    assert.deepEqual(outcome('rules', { state: 'ok', count: 0, unknown: 1 }), { state: 'unknown', text: t('modelquality.unknown', { n: '1' }) });
    assert.deepEqual(outcome('rules', { state: 'warn', count: 2, unknown: 1 }), { state: 'warn', text: t('modelquality.findings', { n: '2' }) + ' ' + t('modelquality.unknown', { n: '1' }) });
    assert.equal(outcome('rules', { state: 'ok', count: 0, unknown: 0 }).state, 'ok');
    // Nothing to try is no clean bill either, and what was left is told of beside a clean rest and beside findings (G499).
    const { counted } = D.require('ui/kinds/check-memory'); const list = D.require('data/ifc-validation'); const quality = D.require('docgen/model-quality'); const left = t('modelquality.left', { n: '2' });
    assert.deepEqual([counted(0), counted(0, { tried: 3 }), counted(0, { tried: 0 }), counted(2, { tried: 0, left: 1 })].map((r) => r.state), ['ok', 'ok', 'empty', 'warn']);
    const said = [counted(0, { tried: 3 }), counted(0, { tried: 0, left: 2 }), counted(0, { tried: 3, left: 2 }), counted(1, { tried: 3, left: 2 }), { checks: [], tried: 0, left: 3 }, { checks: [], tried: 1, left: 2 }, { checks: [{ id: 'M01', severity: 'info', count: 1 }], tried: 1, left: 2 }, { checks: [{ id: 'M01', severity: 'major', count: 1 }], tried: 1, left: 2 }, { checks: [] }].map((r) => outcome('furniture', r));
    assert.deepEqual(said.map((x) => x.state), ['ok', 'empty', 'partly', 'warn', 'empty', 'partly', 'partly', 'warn', 'ok']); assert.ok([2, 3, 5, 6, 7].every((i) => said[i].text.endsWith(left)), JSON.stringify(said)); assert.equal(said[1].text, t('modelquality.empty'));
    // Only told of: no fault, and not "no findings" over a list of them (G810).
    const told_ = outcome('import', { checks: [{ id: 'I03', severity: 'info', count: 29 }], state: 'ok', count: 0 }); assert.equal(told_.state, 'info'); assert.ok(told_.text.includes('1') && D.require('ui/i18n').has('modelquality.state.info'), told_.text);
    const statuses = (/** @type {string[]} */ ...s) => ({ checks: s.map((status, i) => ({ id: 'C' + i, status, count: 0 })) }); assert.deepEqual([list.triedOf(statuses('unread', 'unread')), list.triedOf(Object.assign(statuses('pass', 'info', 'off', 'unread'), { unread: [{ why: 'x', checks: ['C0', 'C3'] }] }))], [{ tried: 0, left: 2 }, { tried: 2, left: 2 }]);
    const line = quality.summaryLine({ rows: ['ok', 'partly', 'empty', 'none'].map((state) => ({ state })) }); assert.ok(line.includes(t('modelquality.summary.partly', { n: '1' })) && line.includes(t('modelquality.summary.empty', { n: '1' })), line);
    // An IDS file: nothing it is about in the model, some of it, an element asked for that is not there, one that must not be there and is not, and what only Python can try (P-2066).
    const spec = (/** @type {any} */ o) => Object.assign({ name: 'S', status: true, applicable: 0, version: true, cardinality: 'optional' }, o); const none = spec({ name: 'N', skipped: true }); const good = spec({ name: 'G', applicable: 2 }); const COLS = ['specifikation', 'krav', 'status'].map((name) => ({ name }));
    const ids = (/** @type {any[]} */ specs, checks = 0, python = 0) => outcome('ids', list.localResult('ids', { columns: COLS, rows: checks ? [['G', 'x', 'godkänd']] : [], summary: { specifications: specs.length, checks, checks_pass: checks, checks_fail: 0, python, specs } }, { file: 'krav.ids' }));
    const told = [ids([none, none]), ids([good, none], 2), ids([good], 2), ids([good, spec({ name: 'R', status: false, cardinality: 'required' })], 2), ids([spec({ name: 'P', cardinality: 'prohibited' })]), ids([spec({ name: 'Y', status: null, skipped: true, python: true })], 0, 1)];
    assert.deepEqual(told.map((x) => x.state), ['empty', 'partly', 'ok', 'warn', 'ok', 'untried'], JSON.stringify(told)); assert.ok(told[0].text === t('modelquality.untried.none', { file: 'krav.ids' }) && told[3].text.includes(t('modelquality.ids.failed', { n: '1' })), JSON.stringify(told));
    assert.equal(outcome('ids', { file: 'a.ids', specs: 2, checks: 0, pass: 0, fail: 0, untested: 2 }).state, 'empty', 'kept before this');
    // No clash among what was tried is no clean bill for what was not (G497).
    const clashes = [{ count: 0, setA: 3, setB: 3 }, { count: 0, missing: 2, setA: 3, setB: 3 }, { count: 0, setA: 0, setB: 3 }, { count: 0, setA: 0, setB: 0, server: true }, { count: 1, missing: 2, setA: 3, setB: 3 }].map((r) => outcome('clash', r));
    assert.deepEqual(clashes.map((x) => x.state), ['ok', 'unknown', 'unknown', 'ok', 'warn']); assert.ok(clashes[1].text.includes(t('clash.missing', { n: '2' })) && clashes[4].text.includes(t('clash.missing', { n: '2' })));
    return 'ok';
  });

  test('control plan: the points in a table, several changed at once, and what they lack as marks in the row (P-1257)', async (assert) => {
    await D.ensure(['kontrollera']); const plan = D.require('data/control-plan'); const rules = D.require('data/rule-library'); const p = await start(); const { shell } = p;
    try {
      const ds = await model('Tabellhuset'); const point = [];
      for (const title of ['Grund', 'Stomme', 'Tak']) point.push(await plan.add(ds.id, Object.assign({ title, properties: [1], method: 'visual', documentation: 'self' }, title === 'Tak' ? { requirementRef: rules.requirementOf(rules.RULES.find((r) => !r.bare && !r.foreign)) } : {}))); const notice = await plan.add(ds.id, { kind: 'notice', title: 'Start' });
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the model'); shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera'); await waitFor(() => step(document, 'control-plan'), 20000, 'the check');
      const at = (x, rest = '') => p.see(`[data-control-point="${x.guid}"] ${rest}`.trim()); await waitFor(() => at(point[2]), 15000, 'the rows');
      assert.ok(at(point[0], '[data-control-check="who"]') && at(point[0], '[data-control-check="requirement"]'), 'who and requirement lack: ' + at(point[0]).textContent); assert.ok(at(point[0], '[data-control-more]').hidden && p.see('[data-control-several] button').disabled);
      await p.press(`[data-control-open="${point[0].guid}"]`); assert.ok(!at(point[0], '[data-control-more]').hidden && at(point[1], '[data-control-more]').hidden, 'one unfolded');
      const wide = p.see('.dm-control-scroll').getBoundingClientRect(); const out = at(point[0], '[data-control-more] > td > div').getBoundingClientRect(); assert.ok(out.right <= wide.right + 1 && at(point[0], '[data-control-open]').getBoundingClientRect().right <= wide.right + 1, `what is folded out and its button within the card: ${out.right} ${wide.right}`);
      await p.press(`[data-control-open="${point[2].guid}"]`); const source = at(point[2], '[data-bfs-source]').textContent; assert.ok(source.includes(t('bfs.version.inforce', { day: '' }).trim()) && !source.includes('–'), 'a section of the app\'s own rules says only what is known: ' + source);
      for (const x of [point[0], point[1], notice]) at(x, '[data-control-mark]').click();
      await p.press('[data-control-several]'); await p.write('[data-control-field="who"]', 'EE'); await p.choose('[data-control-field="role"]', 'contractor'); await p.write('[data-control-field="requirement"]', 'Ritningen'); await p.press(p.named(t('common.save'), ''), 'Spara');
      await waitFor(async () => (await plan.list(ds.id)).filter((x) => x.who === 'EE').length === 3, 10000, 'the three changed'); const list = await plan.list(ds.id); const of = (x) => list.find((y) => y.guid === x.guid);
      assert.deepEqual([of(point[0]).requirement, of(point[1]).requirement, of(point[2]).requirement || '', of(notice).requirement || ''], ['Ritningen', 'Ritningen', '', ''], 'the third untouched, and a notice has no requirement'); assert.equal(of(point[0]).method, 'visual', 'what was left empty stays');
      await waitFor(() => at(point[0]) && !at(point[0], '[data-control-check="who"]') && at(point[2], '[data-control-check="who"]'), 10000, 'the marks follow'); assert.ok(p.see('[data-control-several] button').disabled, 'the choice is spent');
    } finally { await p.leave(); await clean(); }
    return 'ok';
  }, 120000);

  test('check list: an example that gets its description while its suspected classes are looked for has the answer on the page (P-3300)', async (assert) => {
    await D.ensure(['kontrollera', 'import']); const p = await start(); const { shell } = p; const ops = await D.ensure(['model-new', 'engines', 'recipes'], () => D.require('data/ifc-ops')); const real = [ops.coreRead, datasets.updateMeta];
    let end = /** @type {any} */ (null); let describe = () => {}; const asked = new Promise((ok) => { describe = () => ok(null); }); const was = new Set((await datasets.list('all')).map((d) => d.id));
    try {
      // The importer shows the model first and writes its description and origin afterwards: a slow computer leaves time to press in between.
      datasets.updateMeta = async (/** @type {string} */ id, /** @type {any} */ patch, /** @type {any} */ o) => { if (patch.source && patch.source.preset) await asked; return real[1](id, patch, o); };
      ops.coreRead = (/** @type {string} */ what) => (what === 'suspect_classes' ? new Promise((ok) => { end = ok; }) : Promise.reject(new Error(what)));
      const taking = D.require('io/import').runPreset(D.require('presets').examples.find((/** @type {any} */ x) => x.id === 'bjorreds-vangar-hus'));
      const ds = await waitFor(() => shell.store.get().datasets.find((/** @type {any} */ d) => !was.has(d.id)), 60000, 'the example'); made.push(ds.id); shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera');
      const card = await waitFor(() => step(p.root, 'suspects'), 20000, 'the card'); await p.press('[data-suspects-run]'); await waitFor(() => end, 10000, 'the shapes are read');
      describe(); await taking; await waitFor(() => !card.isConnected, 10000, 'the page drawn anew'); end({ schema: 'IFC4', bodies: 12, findings: [], rules: {}, steps: [], room_steps: [], unread: [] });
      await waitFor(() => p.see('[data-suspects-summary], [data-suspects-error]'), 10000, 'the suspected classes'); assert.ok(!p.see('[data-suspects-error]') && !p.see('[data-suspects-run]').loading, 'the answer, and the wait over');
    } finally { describe(); [ops.coreRead, datasets.updateMeta] = real; await p.leave(); await clean(); }
    return 'ok';
  }, 120000);
})();
