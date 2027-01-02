// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through Bearbeta: a table met, filtered, sorted, written in by hand, its rows, columns and actions, rules, versions and
 * recipe, and the other kinds' own views. Then what the walk found, held to it. Own test data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');
  const { walk, take, waitFor, wait } = D.require('tests/gang');
  const w = walk(test, 'bearbeta'); const { step, end } = w;
  const datasets = D.require('data/datasets');
  const ROOMS = 'rum;våning;area;klar\nKök;Plan 1;12,5;2026-01-15\nBad ;Plan 1;6,25;2026-02-01\nSovrum;Plan 2;11;\nÄngsrummet;Plan 2;1234,5;2026-03-01\nbad;Plan 2;7,75;2026-03-02\nBad 50 %;Plan 3;7;2026-03-04\n';
  /** Taken in and seen in the list. */
  async function has(/** @type {any} */ g, /** @type {any} */ made, /** @type {string|Uint8Array} */ bytes, /** @type {string} */ file, /** @type {string} */ title) {
    const d = await take(bytes, file, {}, title); made.push(d.id); await waitFor(() => g.shell.store.get().datasets.some((/** @type {any} */ x) => x.id === d.id), 10000, title); return d;
  }
  const table = (/** @type {any} */ g) => g.seen('.dm-center dm-table')[0] || g.seen('dm-table')[0];
  const rows = (/** @type {any} */ g) => g.seen('.dm-center dm-table .dm-tr').map((/** @type {any} */ x) => Array.from(x.querySelectorAll('.dm-td:not(.dm-rownum)')).map((c) => c.textContent).join('|'));
  const open = async (/** @type {any} */ g, /** @type {any} */ d) => { await g.show(d, 'bearbeta'); await waitFor(() => rows(g).length, 15000, 'the rows'); await wait(200); };
  const filter = async (/** @type {any} */ g, /** @type {string} */ words) => { await g.write(g.seen('[data-table-search]')[0] || await g.field(t('common.filter')), words); await wait(700); return rows(g); };
  /** A cell opened for writing as a person does: pressed twice. */
  async function cell(/** @type {any} */ g, /** @type {number} */ row, /** @type {number} */ col) {
    const at = () => { const tr = g.seen('.dm-center dm-table .dm-tr').find((/** @type {any} */ x) => x.querySelector('.dm-rownum').textContent === String(row + 1)); return tr && tr.querySelectorAll('.dm-td:not(.dm-rownum)')[col]; };
    const why = await g.reach(at); if (why) throw new Error(`the cell ${row},${col} is ${why}`); at().dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })); return waitFor(() => g.seen('.dm-cell-editor')[0], 5000, 'the cell written in');
  }
  const key = (/** @type {any} */ el, /** @type {string} */ k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const typed = (/** @type {any} */ el, /** @type {string} */ v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const kept = async (/** @type {string} */ id) => (await datasets.query(id, { limit: 50 })).map((/** @type {any[]} */ r) => r.join('|'));
  const shut = async (/** @type {any} */ g) => { while (g.top()) { g.top().close(); await wait(150); } };

  step('En tabell: första mötet, filtret, sorteringen, kolumnen', async (assert, g) => {
    const a = await has(g, w.at.made, ROOMS, 'rum.csv', 'Rummen'); await open(g, a); g.say('met by: ' + g.read()); g.say('the row of tools: ' + g.names('.dm-toolrow, .dm-tool-row, .dm-view-bar').join(' | ')); g.say('right: ' + g.read('.dm-right'));
    for (const x of ['plan 1', 'ängs', 'ÄNGS', '12,5', '1 234,5', '50 %', '%', '_', 'kök plan', 'tom', 'finnsinte']) g.say(`"${x}": ${(await filter(g, x)).join(' ; ')} ${g.read('.dm-center dm-badge')}`); await filter(g, '');
    const head = (/** @type {string} */ n) => g.seen('.dm-center .dm-th').find((/** @type {any} */ x) => x.textContent.trim() === n); const arrow = () => head('area')?.querySelector('.dm-th-sort'); await g.reach(() => head('area')); await wait(700); g.say('chosen: ' + rows(g).join(' ; ')); g.say('the column: ' + g.read('.dm-right') + ' || ' + g.names('.dm-right').join(' | '));
    await g.reach(arrow); await wait(400); g.say('sorted: ' + rows(g).join(' ; ')); await g.reach(arrow); await wait(400); await g.reach(arrow); await wait(400); g.say('pressed three times: ' + rows(g).join(' ; ')); assert.equal(rows(g).length, 6); return 'ok';
  });
  step('Skriva i cellerna: Enter, Tab, Esc, fel, Ångra, Gör om', async (assert, g) => {
    const a = await has(g, w.at.made, ROOMS, 'rum2.csv', 'Skrivna'); await open(g, a); typed(await cell(g, 0, 2), 'stor'); key(g.seen('.dm-cell-editor')[0], 'Enter'); await wait(600); g.say('a word for a number: ' + g.read('.dm-toast') + ' ; ' + rows(g)[0]);
    typed(await cell(g, 0, 3), '31/12 2026'); key(g.seen('.dm-cell-editor')[0], 'Enter'); await wait(600); g.say('a date in another way: ' + g.read('.dm-toast') + ' ; ' + rows(g)[0]); typed(await cell(g, 0, 0), 'x'); key(g.seen('.dm-cell-editor')[0], 'Escape'); await wait(300); assert.ok(/^Kök/.test(rows(g)[0]), rows(g)[0]);
    typed(await cell(g, 0, 0), 'Köket'); key(g.seen('.dm-cell-editor')[0], 'Enter'); await wait(500); assert.ok(/^Köket/.test(rows(g)[0]), rows(g)[0]); await g.press(t('common.undo')); await waitFor(() => /^Kök\|/.test(rows(g)[0] || ''), 15000, 'the cell as it was'); g.say('undone: ' + rows(g)[0]); await g.press(t('viewbar.redo')); await waitFor(() => /^Köket\|/.test(rows(g)[0] || ''), 15000, 'the cell written again'); return rows(g)[0];
  });
  step('Ny rad, Ta bort raden, urvalet', async (assert, g) => {
    const a = await has(g, w.at.made, ROOMS, 'rum3.csv', 'Raderna'); await open(g, a); await g.press(t('bearbeta.row.add')); await waitFor(() => rows(g).length === 7, 10000, 'the row added'); g.say('added: ' + rows(g).join(' ; ') + ' || ' + g.read('.dm-toast')); assert.equal(rows(g).length, 7); await g.press(t('bearbeta.row.delete')); await waitFor(() => rows(g).length === 6, 10000, 'the row taken away'); g.say('taken away: ' + g.read('.dm-toast'));
    await filter(g, '"plan 2"'); await g.reach(() => g.seen('[data-view-menu="data"] button')[0]); await wait(300); g.say('Data: ' + g.names('.dm-menu').join(' | ')); await g.press(t('selection.use')); await wait(400); g.say(g.read('.dm-toast')); assert.equal(D.require('data/selection').get().rowids.length, 3); return 'ok';
  });
  step('Åtgärder: söka, trimma, dela, räkna ihop, koppla', async (assert, g) => {
    const a = await has(g, w.at.made, ROOMS, 'rum4.csv', 'Åtgärdade'); await has(g, w.at.made, 'våning;hyresgäst\nPlan 1;Ada\nPlan 2;Bo\n', 'hyr.csv', 'Hyresgäster'); await open(g, a); await g.press(t('bearbeta.actions')); await wait(500); const d = g.top(); const box = /** @type {any} */ (Array.from(d.querySelectorAll('*')).find((/** @type {any} */ x) => x.scrollHeight > x.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(x).overflowY)) || d); g.say(`the actions: ${d.querySelectorAll('[data-op]').length} of them, ${g.read().split(' ').length} words, ${(box.scrollHeight / box.clientHeight).toFixed(1)} windows high`);
    for (const x of ['blanksteg', 'dela upp', 'summera', 'slå ihop', 'dubblett', 'datum', 'moms', 'byt namn', 'procent']) { await g.write(t('bearbeta.actions.find'), x); await wait(150); g.say(`"${x}": ` + g.seen('dialog[open] [data-op] strong').slice(0, 6).map((/** @type {any} */ e) => e.textContent).join(' | ')); }
    await g.write(t('bearbeta.actions.find'), ''); await wait(150); await g.press(t('op.group.values'), { inside: 'dialog[open]' }); await wait(150); await g.press(/^Trimma blanksteg/, { inside: 'dialog[open]' }); await wait(500); g.say('its dialog: ' + g.read()); await g.press(t('op.apply'), { inside: 'dialog[open]' }); await wait(400); if (g.top()) { g.say('nothing chosen: ' + g.read('dialog[open] [data-op-error]')); await g.press(/^rum/, { inside: 'dialog[open]' }); await wait(600); g.say('before: ' + g.read('dialog[open] .dm-op-preview')); await g.press(t('op.apply'), { inside: 'dialog[open]' }); } await waitFor(() => !g.top(), 8000, 'done'); await wait(500); assert.ok(rows(g).some((/** @type {string} */ x) => /^Bad\|/.test(x)), rows(g).join(';')); g.say('said: ' + g.read('.dm-toast'));
    for (const id of ['aggregate', 'join', 'clusters']) { await g.press(t('bearbeta.actions')); await wait(300); await g.write(t('bearbeta.actions.find'), t('op.' + id)); await wait(200); await g.press(new RegExp('^' + t('op.' + id)), { inside: 'dialog[open]' }); await wait(700); g.say(`${id}: ${g.read()}`); await shut(g); } return 'ok';
  });
  step('Kolumnens snabbåtgärder och kommentar', async (assert, g) => {
    const a = g.shell.store.get().datasets.find((/** @type {any} */ d) => d.name === 'Åtgärdade'); await open(g, a); await g.reach(() => g.seen('.dm-center .dm-th').find((/** @type {any} */ x) => x.textContent.trim() === 'våning')); await wait(700); const list = g.names('.dm-right'); g.say('for the column: ' + list.join(' | ')); const pane = g.seen('.dm-right .dm-pane-body')[0] || g.seen('.dm-right')[0]; g.say(`the panel is ${(pane.scrollHeight / pane.clientHeight).toFixed(1)} windows high`);
    await g.press(t('op.set_label'), { inside: '.dm-right' }); await wait(500); g.say('label: ' + g.read()); await shut(g); await g.press(t('comments.add.column'), { inside: '.dm-right' }); await wait(400); await g.press(t('comments.add'), { inside: 'dialog[open]' }); await wait(400); g.say('an empty comment: ' + g.read('.dm-toast') + (g.top() ? ' and the dialog stays' : ' and the dialog went')); await shut(g); assert.ok(true); return 'ok';
  });
  step('Datakvalitet, Regler, Versioner, Recept', async (assert, g) => {
    const a = g.shell.store.get().datasets.find((/** @type {any} */ d) => d.name === 'Åtgärdade'); await open(g, a); await g.press(t('bearbeta.profile')); await wait(900); g.say('quality: ' + g.read()); await shut(g); await g.press(t('bearbeta.rules')); await wait(500); g.say('rules: ' + g.read()); await g.press(t('rules.suggest'), { inside: 'dialog[open]' }); await wait(500); await g.press(t('rules.run'), { inside: 'dialog[open]' }); await wait(700); g.say('run: ' + g.read()); await shut(g);
    await g.press(t('bearbeta.versions')); await wait(400); await g.press(t('versions.create'), { inside: 'dialog[open]' }); await wait(400); await g.press(/^(OK|Spara)/, { inside: 'dialog[open]' }); await wait(900); g.say('versions: ' + g.read() + ' || ' + g.names('dialog[open]').join(' | ')); await g.press(t('common.delete'), { inside: 'dialog[open] [data-version]' }); await wait(400); g.say('deleting asks: ' + g.read()); assert.equal((await datasets.lookVersions(a.id)).length, 1, 'not before it is answered'); await shut(g);
    await g.press(t('bearbeta.recipe')); await wait(400); g.say('recipe: ' + g.read() + ' || ' + g.names('dialog[open]').join(' | ')); await shut(g); return 'ok';
  });
  step('Punkter: kartan och tabellen, Lossa', async (assert, g) => {
    const a = await has(g, w.at.made, JSON.stringify({ type: 'FeatureCollection', features: [1, 2, 3].map((n) => ({ type: 'Feature', properties: { namn: 'Brunn ' + n }, geometry: { type: 'Point', coordinates: [13.1 + n / 100, 55.7] } })) }), 'b.geojson', 'Brunnarna'); await g.show(a, 'bearbeta'); await wait(2500); g.say('the map: ' + g.read() + ' || ' + g.read('.dm-right')); g.say('tools: ' + g.names('.dm-center').join(' | '));
    await g.press(t('bearbeta.tab.table'), { inside: '.dm-center' }); await waitFor(() => rows(g).length, 10000, 'its rows'); g.say('the table: ' + rows(g).join(' ; ').slice(0, 300)); await g.press(t('bearbeta.tab.map'), { inside: '.dm-center' }); await wait(1200); assert.ok(true); return 'ok';
  });
  step('Dokument, graf och IDS', async (assert, g) => {
    const one = async (/** @type {string} */ bytes, /** @type {string} */ file, /** @type {string} */ name) => { const d = await has(g, w.at.made, bytes, file, name); await g.show(d, 'bearbeta'); await wait(2000); g.say(`${file} is ${d.kind || 'table'}: ${g.read().slice(0, 700)} || right: ${g.read('.dm-right').slice(0, 600)} || ${g.names('.dm-center').join(' | ').slice(0, 700)}`); };
    await one('Kontroll av taket.\n\nTaket läcker vid skorstenen.\n', 'besiktning.txt', 'Besiktning'); await one('<?xml version="1.0"?><graphml xmlns="http://graphml.graphdrawing.org/xmlns"><key id="n" for="node" attr.name="namn" attr.type="string"/><graph edgedefault="directed"><node id="a"><data key="n">Pump</data></node><node id="b"><data key="n">Ventil</data></node><edge source="a" target="b"/></graph></graphml>', 'nat.graphml', 'Nätet');
    await one('<?xml version="1.0"?><ids xmlns="http://standards.buildingsmart.org/IDS"><info><title>Krav</title></info><specifications><specification name="Väggar har namn" ifcVersion="IFC4"><applicability minOccurs="0" maxOccurs="unbounded"><entity><name><simpleValue>IFCWALL</simpleValue></name></entity></applicability><requirements><attribute cardinality="required"><name><simpleValue>Name</simpleValue></name></attribute></requirements></specification></specifications></ids>', 'krav.ids', 'Kraven'); assert.ok(true); return 'ok';
  });
  end();

  // What the walk found, held to it.
  const own = async (/** @type {(g: any, made: string[]) => Promise<void>} */ fn) => { const g = await D.require('tests/gang').start(); const made = /** @type {string[]} */ ([]); try { await fn(g, made); } finally { await g.leave(); for (const id of made.reverse()) await datasets.remove(id).catch(() => {}); } return 'ok'; };

  test('bearbeta: with Tab one writes on in the next cell, and nothing typed is lost when the first is saved', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Tabb'); await open(g, a); typed(await cell(g, 0, 0), 'Köket'); key(g.seen('.dm-cell-editor')[0], 'Tab'); const next = await waitFor(() => { const e = g.seen('.dm-cell-editor')[0]; return e && e.getAttribute('aria-label') === 'våning' ? e : null; }, 3000, 'the next cell'); typed(next, 'Plan');
    await waitFor(async () => /^Köket/.test((await kept(a.id))[0]), 5000, 'the first kept'); await wait(400); assert.ok(next.isConnected && document.activeElement === next && next.value === 'Plan', 'still written in: ' + rows(g)[0]); typed(next, 'Plan 9'); key(next, 'Enter'); await waitFor(async () => /^Köket\|Plan 9/.test((await kept(a.id))[0]), 5000, 'both kept; ' + (await kept(a.id))[0]); await wait(200); assert.ok(/^Köket\|Plan 9/.test(rows(g)[0]), rows(g)[0]);
  }), 60000);
  test('bearbeta: the table read again while a cell is written in waits for it', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Väntar'); await open(g, a); const editor = await cell(g, 1, 0); typed(editor, 'Badru'); await datasets.updateMeta(a.id, { description: 'Ändrad under tiden' }); await waitFor(() => (g.shell.store.get().datasets.find((/** @type {any} */ d) => d.id === a.id) || {}).description, 10000, 'the list read again'); await wait(900); assert.ok(editor.isConnected && editor.value === 'Badru', 'still written in'); typed(editor, 'Badrum'); key(editor, 'Enter'); await waitFor(async () => /^Badrum\|/.test((await kept(a.id))[1]), 5000, 'kept'); await wait(500); assert.ok(/^Badrum\|/.test(rows(g)[1]), rows(g)[1]); await cell(g, 2, 0);
  }), 60000);
  test('bearbeta: what is typed in a cell is kept when another dataset comes in and takes the table\'s place', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Skriven i'); await open(g, a); typed(await cell(g, 1, 0), 'Badrum'); const b = await has(g, made, 'x\n1\n2\n', 'b.csv', 'En till'); await waitFor(() => g.shell.store.get().selectedId === b.id && rows(g).length === 2, 10000, 'the other table');
    await waitFor(async () => /^Badrum\|/.test((await kept(a.id))[1]), 5000, 'kept; ' + (await kept(a.id))[1]); await wait(300); assert.deepEqual([rows(g), await kept(b.id)], [['1', '2'], ['1', '2']], 'the other as it was');
  }), 60000);
  test('bearbeta: a cell left for another field keeps what was typed and gives that field the cursor', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Lämnad'); await open(g, a); typed(await cell(g, 0, 0), 'Köket'); const field = (g.seen('[data-table-search]')[0]).querySelector('input'); field.focus(); await wait(300); assert.equal(document.activeElement, field); await waitFor(async () => /^Köket/.test((await kept(a.id))[0]), 5000, 'kept');
  }), 60000);
  test('bearbeta: a number with three decimals is written as it is shown, and is not made a thousand times larger', (assert) => own(async (g, made) => {
    const a = await has(g, made, 'nr;längd\nA;1,234\nB;2,5\n', 'a.csv', 'Tal'); await open(g, a); const e = await cell(g, 0, 1); assert.equal(e.value, '1,234'); typed(e, e.value.replace('4', '5')); key(e, 'Enter'); await waitFor(async () => !/1\.234/.test((await kept(a.id))[0]), 5000, 'changed'); assert.equal((await kept(a.id))[0], 'A|1.235'); const same = await cell(g, 1, 1); key(same, 'Enter'); await wait(300); assert.equal((await kept(a.id))[1], 'B|2.5');
  }), 60000);
  test('bearbeta: the filter finds what is read in the cells, å, ä and ö and numbers too, and the selection is the rows shown', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Filtret'); const n = async (/** @type {string} */ search) => datasets.count(a.id, { search });
    assert.deepEqual([await n('ängs'), await n('ÄNGS'), await n('12,5'), await n('1 234,5'), await n('50 %'), await n('%'), await n('_'), await n('BAD'), await n('kök plan')], [1, 1, 1, 1, 1, 1, 0, 3, 0]);
    // The words are read as Söka reads them: each somewhere in the row, and within quotation marks as it stands (B5).
    const asked = async (/** @type {string} */ words) => datasets.count(a.id, { search: datasets.words(words) }); const found = async (/** @type {string} */ words) => (await D.require('analysis/search').searchDataset(a.id, words)).count;
    for (const [words, count] of /** @type {Array<[string, number]>} */ ([['kök plan', 1], ['plan kök', 1], ['"plan 1"', 2], ['"kök plan" ', 0], ['1 234,5', 1], ['bad "plan 2"', 1], ['12,5', 1], ['finnsinte kök', 0]])) { assert.equal(await asked(words), count, words); if (words !== '"kök plan" ') assert.equal(await found(words), count, 'as in Söka: ' + words); }
    await open(g, a); assert.equal(g.seen('.dm-toolrow [data-table-tool="filter"] button').length, g.shell.el.getAttribute('data-right') === 'closed' ? 1 : 0, 'the way to the field only where the inspector is closed'); assert.ok(/^Kök/.test((await filter(g, 'plan kök'))[0])); assert.equal(rows(g).length, 1); assert.equal((await filter(g, '"plan 2"')).length, 3); D.require('data/selection').clear(); await g.reach(() => g.seen('[data-view-menu="data"] button')[0]); await wait(300); await g.press(t('selection.use'));
    await waitFor(() => D.require('data/selection').get(), 5000, 'the selection'); assert.equal(D.require('data/selection').get().rowids.length, 3); const w2 = datasets.filterSql(await datasets.columns(a.id), { search: datasets.words('kök plan') }); assert.equal((await (await datasets.ensureOpen(a.id)).engine.exec('select count(*) from data where ' + w2.sql, w2.params))[0].values[0][0], 1, 'as the table');
  }), 60000);
  test('bearbeta: a row added while the filter hides it is told of, and the way to it is in the message', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Dold'); await open(g, a); await filter(g, 'plan 1'); await g.press(t('bearbeta.row.add')); await g.says(t('bearbeta.row.added.hidden'), '.dm-toast'); await g.press(t('dash.filter.clear'), { inside: '.dm-toast' }); await waitFor(() => rows(g).length === 7 && g.seen('.dm-center .dm-tr[aria-selected="true"]').length === 1, 8000, 'all rows, the new one chosen; ' + rows(g).length); assert.equal((g.seen('[data-table-search]')[0]).value, '');
  }), 60000);
  test('bearbeta: a list chosen last holds, though the one before it is counted later', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Listad'); const lists = D.require('data/lists'); const one = await lists.save({ name: 'Ett', datasetId: a.id, text: '"Plan 1"' }); const two = await lists.save({ name: 'Tre', datasetId: a.id, text: '"Plan 3"' }); const real = datasets.count; let go = () => {}; let held = false;
    try {
      await open(g, a); const pick = await waitFor(() => g.seen('[data-table-list]')[0], 8000, 'the lists'); datasets.count = async (/** @type {any[]} */ ...x) => { const n = await real(...x); if (!held && x[1] && x[1].where) { held = true; await new Promise((r) => { go = () => r(null); }); } return n; };
      await g.choose(pick, /Ett/); await waitFor(() => held, 5000, 'the first count'); await g.choose(pick, /Tre/); await waitFor(() => rows(g).length === 1, 8000, 'the second; ' + rows(g).length); go(); await wait(600); assert.equal(rows(g).length, 1, 'still the second: ' + rows(g).join(' ; '));
    } finally { datasets.count = real; go(); await lists.remove(one.id); await lists.remove(two.id); }
  }), 60000);
  test('bearbeta: Datakvalitet has all it says inside the dialog when that is as narrow as on a phone, and as a table when it is wide', (assert) => own(async (g, made) => {
    const a = await has(g, made, 'rum;anmärkning\nKök;Väntar på besked om golvvärme och ny innervägg mot badrummet\nHall;\nBad;\n', 'a.csv', 'Smal'); await open(g, a); void D.require('ui/dialogs').profileDialog({ datasetId: a.id, kind: a.kind, columns: await datasets.columns(a.id) });
    const table = await waitFor(() => g.seen('dialog[open] .dm-profile-table')[0], 10000, 'the figures'); const box = table.closest('.dm-dialog-body'); const dialog = table.closest('dialog');
    assert.equal(getComputedStyle(table).display, 'table', 'wide'); dialog.style.width = '358px'; await wait(200); assert.ok(box.scrollWidth <= box.clientWidth + 1, `${box.scrollWidth} in ${box.clientWidth}`);
    const edge = box.getBoundingClientRect().right; const out = Array.from(table.querySelectorAll('td, td *')).filter((/** @type {any} */ x) => x.getBoundingClientRect().right > edge + 1); assert.deepEqual(out.map((/** @type {any} */ x) => x.textContent), [], 'nothing beside it'); assert.ok(/2/.test(table.textContent)); await shut(g);
  }), 60000);
  test('bearbeta: the rows stand while they are read again, take no writing meanwhile, and then are the new ones in their order', async (assert) => {
    const el = /** @type {any} */ (document.createElement('dm-table')); el.style.cssText = 'position:fixed;left:0;top:0;width:500px;height:300px;'; el.editable = true; document.body.append(el);
    const columns = [{ key: 'a', label: 'a', type: 'text' }]; const seen = () => Array.from(el.querySelectorAll('.dm-tr')).map((/** @type {any} */ x) => x.querySelector('.dm-td:not(.dm-rownum)').textContent);
    try {
      el.setData({ columns, rowCount: 3, rowProvider: async () => [['1'], ['2'], ['3']] }); await waitFor(() => seen().length === 3, 3000, 'the rows'); let come = /** @type {any} */ (null);
      el.updateData({ columns: [{ key: 'a', label: 'a', type: 'text' }], rowCount: 4, rowProvider: () => new Promise((f) => { come = f; }) }); await wait(100); assert.deepEqual(seen(), ['1', '2', '3'], 'as they were until then');
      el.querySelector('.dm-tr .dm-td:not(.dm-rownum)').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); assert.equal(el.querySelector('.dm-cell-editor'), null, 'nothing written in a row on its way out');
      come([['1'], ['två'], ['3'], ['4']]); await waitFor(() => seen().length === 4, 3000, 'the new ones'); assert.deepEqual(seen(), ['1', 'två', '3', '4']);
      el.updateData({ rowCount: 1, rowProvider: async () => [['ny']] }); await waitFor(() => seen().join() === 'ny', 3000, 'fewer: ' + seen()); el.updateData({ columns: [{ key: 'b', label: 'b', type: 'text' }], rowCount: 1, rowProvider: () => new Promise(() => {}) }); assert.deepEqual(seen(), [], 'other columns: not the old values under new headings');
    } finally { el.remove(); }
  }, 20000);
})();
