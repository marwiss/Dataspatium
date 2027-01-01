// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through Söka: words, filters and places in Sök, what is done with the hits, a question built in Fråga, the saved lists,
 * and a model and a document among what is searched. Then what the walk found, held to it. Own test data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');
  const { walk, take, waitFor, wait } = D.require('tests/gang');
  const w = walk(test, 'soka'); const { step, end } = w;
  const ROOMS = 'rum;våning;area;typ\nKök;Plan 1;12,5;våt\nBad;Plan 1;6,25;våt\nSovrum;Plan 2;11;torr\nÄngsrummet;Plan 2;18;torr\n';
  const POINTS = 'namn;lat;lon\nLund;55,7047;13,1910\nMalmö;55,6050;13,0038\nUmeå;63,8258;20,2630\n';
  /** Taken in and seen in the list. */
  async function has(/** @type {any} */ g, /** @type {any} */ made, /** @type {string|Uint8Array} */ bytes, /** @type {string} */ file, /** @type {string} */ title) {
    const d = await take(bytes, file, {}, title); made.push(d.id); await waitFor(() => g.shell.store.get().datasets.some((/** @type {any} */ x) => x.id === d.id), 10000, title); return d;
  }
  /** Where the search looks (ui/search-scope). */
  const within = (/** @type {any} */ g, /** @type {string} */ id) => g.press(t('soka.scope.' + id), { inside: '.dm-center [data-search-scope]' });
  /** The saved lists: on the first page, once the search field is empty (S1). */
  const listed = async (/** @type {any} */ g) => { await tab(g, 'sok'); if ((await g.field(t('soka.query'))).value) await g.write(t('soka.query'), ''); await waitFor(() => g.seen('.dm-center [data-soka-lists]').length, 8000, 'the lists; ' + g.read()); };
  const tab = async (/** @type {any} */ g, /** @type {string} */ id) => { await g.press(t('soka.tabs.' + id), { inside: '.dm-center [role="tablist"], .dm-center dm-tabs' }); await wait(300); };
  const cards = (/** @type {any} */ g) => g.seen('.dm-search-result[data-dataset]');
  const counts = (/** @type {any} */ g) => cards(g).map((/** @type {any} */ x) => `${x.querySelector('h3').textContent}: ${x.querySelector('dm-badge').textContent.trim()}`).join('; ');
  const busy = (/** @type {any} */ g) => g.seen('.dm-center dm-button[loading]').length;
  /** Words written and sought with the button. */
  async function seek(/** @type {any} */ g, /** @type {string} */ words) { await g.write(t('soka.query'), words); await g.press(t('soka.run'), { inside: '.dm-center dm-button' }); await wait(150); await waitFor(() => !busy(g), 20000, 'the answer'); await wait(150); return counts(g) || g.read('.dm-center [data-soka-nohits]') || g.read('.dm-toast'); }
  const row = async (/** @type {any} */ g, /** @type {string} */ text, sel = '.dm-search-result .dm-tr') => { const find = () => g.seen(sel).find((/** @type {any} */ x) => x.textContent.includes(text)); await waitFor(find, 8000, 'the row ' + text); const why = await g.reach(find); if (why) throw new Error(`the row ${text} is ${why}`); await wait(300); };
  const answer = async (/** @type {any} */ g, /** @type {string} */ name) => { await waitFor(() => g.top(), 8000, 'the name asked for'); const f = g.seen('dialog[open] input')[0]; const offered = f.value; if (name) await g.write(f, name); await g.press(/^(OK|Spara|Skapa)/, { inside: 'dialog[open]' }); await waitFor(() => !g.top(), 8000, 'the dialog closed'); await wait(400); return offered; };

  step('Ord: hela, delar, fraser, tal och tecken', async (assert, g) => {
    const a = await has(g, w.at.made, ROOMS, 'rum.csv', 'Rumslista'); await has(g, w.at.made, 'ort;kommentar\nLund;"50 % klart, [A] \\ o\'Neill"\nUmeå;våt mark\n', 'orter.csv', 'Orter'); await g.show(a, 'soka'); await wait(400);
    const active = document.activeElement; g.say(`met by: ${g.read()} || the cursor is in ${active ? active.tagName + ' ' + (active.getAttribute('aria-label') || '') : 'nothing'} || right: ${g.read('.dm-right')}`);
    for (const x of ['', 'våt', 'VÅT', 'plan 1', '"Plan 1"', '12,5', '6.25', '50 %', "o'Neill", '[A]', '\\', '"', '%', 'finnsinte', 'v'.repeat(400)]) g.say(`"${x.slice(0, 20)}": ${await seek(g, x)}`);
    assert.ok(/Rumslista: 2/.test(await seek(g, 'våt')), counts(g)); return counts(g);
  });
  step('Filter, sortering, posten, vägen till raden', async (assert, g) => {
    await g.mode('soka'); g.say(await seek(g, 'våt')); const chips = g.seen('.dm-center .dm-chip').map((/** @type {any} */ x) => x.textContent.trim()); g.say('to narrow by: ' + chips.join(' | '));
    await g.press(/^Plan 1/, { inside: '.dm-search-result' }).catch((/** @type {any} */ e) => g.say(String(e.message).slice(0, 300))); await wait(500); g.say('narrowed: ' + g.read()); await row(g, 'Kök'); g.say('the record: ' + g.read('.dm-right') + ' || ' + g.names('.dm-right').join(' | '));
    await g.press(t('soka.open.row'), { inside: '.dm-right' }); await waitFor(() => g.shell.store.get().mode === 'bearbeta', 15000, 'Bearbeta'); await wait(900); g.say('there: ' + g.read()); await g.mode('soka'); await wait(300); g.say('back in Söka: ' + g.read()); assert.ok(/våt/.test((await g.field(t('soka.query'))).value)); return counts(g);
  });
  step('Träffarna: lista, datamängd, urval', async (assert, g) => {
    await g.mode('soka'); await seek(g, 'våning finnsinte'); await seek(g, 'torr'); await g.press(t('soka.save.list'), { inside: '.dm-search-result' }); g.say('list named: ' + await answer(g, '')); g.say(g.read('.dm-toast'));
    const n = g.shell.store.get().datasets.length; await g.press(t('soka.save.dataset'), { inside: '.dm-search-result' }); g.say('dataset named: ' + await answer(g, 'Torra rum')); await waitFor(() => g.shell.store.get().datasets.length > n, 10000, 'it'); const made = g.shell.store.get().datasets.find((/** @type {any} */ d) => d.name === 'Torra rum'); w.at.made.push(made.id); assert.equal(made.rowCount, 2); g.say(g.read('.dm-toast'));
    await g.press(t('selection.use'), { inside: '.dm-search-result' }); await wait(300); g.say(g.read('.dm-toast')); assert.ok(D.require('data/selection').get().rowids.length === 2); return g.read('.dm-topbar').slice(0, 300);
  });
  step('Listor: kör, byt namn, spara, ta bort', async (assert, g) => {
    await g.mode('soka'); await listed(g); g.say('the lists: ' + g.read() + ' || ' + g.names('.dm-center').join(' | ') + ' || right: ' + g.read('.dm-right')); await g.press(t('soka.lists.run'), { inside: '.dm-center' }); await wait(900); g.say('run: ' + g.read()); assert.ok(/2/.test(counts(g)), counts(g));
    await listed(g); await g.press(/^Åtgärder för torr|torr$/, { inside: '.dm-center .dm-row dm-menu-button, .dm-center dm-menu-button' }).catch(async () => { const b = () => g.seen('.dm-center dm-menu-button button')[0]; const why = await g.reach(b); g.say('the menu ' + why); }); await wait(300); g.say('its menu: ' + g.names('.dm-menu').join(' | '));
    await g.press(t('common.rename'), { inside: '.dm-menu' }); await answer(g, 'Torra'); await g.says('Torra', '.dm-center'); const b = () => g.seen('.dm-center dm-menu-button button')[0]; await g.reach(b); await wait(200); await g.press(t('common.delete'), { inside: '.dm-menu' }); await wait(300); g.say('asks: ' + g.read()); await g.press(t('common.delete'), { inside: 'dialog[open]' }); await wait(600); g.say('after: ' + g.read()); assert.ok(!g.read('.dm-center').includes('Torra ·')); return 'ok';
  });
  step('Plats: nära en punkt och i en kommun', async (assert, g) => {
    await has(g, w.at.made, POINTS, 'punkter.csv', 'Platser'); await g.mode('soka'); await tab(g, 'sok'); await g.write(t('soka.query'), ''); const open = g.seen('.dm-center details[open]').length; if (!open) await g.press(t('soka.place.more'), { inside: '.dm-center' }); await g.choose(t('soka.place'), t('soka.place.near')); await wait(300);
    await g.write(t('soka.place.lat'), '55,7'); await g.press(t('soka.run'), { inside: '.dm-center dm-button' }); await wait(600); g.say('half a place: ' + g.read('.dm-toast') + ' || ' + g.read()); await g.write(t('soka.place.lon'), '13,2'); await g.write(t('soka.place.km'), 'tio'); await g.press(t('soka.run'), { inside: '.dm-center dm-button' }); await wait(600); g.say('no number: ' + g.read('.dm-toast'));
    await g.write(t('soka.place.km'), '10'); await g.press(t('soka.run'), { inside: '.dm-center dm-button' }); await waitFor(() => /Platser: 1/.test(counts(g)), 20000, 'Lund alone; ' + g.read()); g.say('near: ' + g.read()); await row(g, 'Lund'); g.say('its way: ' + g.names('.dm-right').join(' | '));
    await g.choose(t('soka.place'), t('soka.place.region')); await wait(1200); g.say('regions: ' + g.read()); await g.choose(t('soka.place.area'), /^Umeå/).catch((/** @type {any} */ e) => g.say(String(e.message).slice(0, 200))); await g.press(t('soka.run'), { inside: '.dm-center dm-button' }); await wait(2500); g.say('in it: ' + (counts(g) || g.read())); await g.choose(t('soka.place'), t('soka.place.any')); assert.ok(true); return 'ok';
  });
  step('Fråga: kolumner, villkor, sortering, spara, SQL', async (assert, g) => {
    const a = g.shell.store.get().datasets.find((/** @type {any} */ d) => d.name === 'Rumslista'); await g.show(a, 'soka'); await tab(g, 'fraga'); await wait(500); g.say('met by: ' + g.read() + ' || lies on ' + g.seen('.dm-center .dm-card').length + ' cards'); await g.press(/^Alla kolumner i/); await wait(300); await g.press(t('fraga.where.add')); await wait(400); g.say('a condition: ' + g.read('.dm-center [data-fraga-lacks]') + ' || the cursor is in ' + (document.activeElement && document.activeElement.getAttribute('aria-label')));
    await g.choose(t('fraga.where.column'), /area/i); await g.write(t('fraga.where.value'), 'stor'); await wait(200); g.say('a word for a number: ' + g.read('.dm-center [data-fraga-lacks]')); await g.choose(t('fraga.where.cmp'), t('fraga.cmp.gt')); await g.write(t('fraga.where.value'), '11,5'); await g.choose(t('fraga.order'), /area/i); await wait(200); await g.press(t('fraga.run')); await waitFor(() => g.seen('.dm-center .dm-fraga-sql').length, 15000, 'the answer; ' + g.read()); await wait(300); g.say('the answer: ' + g.read());
    const n = g.shell.store.get().datasets.length; await waitFor(() => /\d/.test(g.read('.dm-center [data-fraga-save]')), 10000, 'how many rows'); await g.press(g.read('.dm-center [data-fraga-save]').trim()); g.say('dataset named: ' + await answer(g, 'Stora rum')); await waitFor(() => g.shell.store.get().datasets.length > n, 10000, 'it'); w.at.made.push(g.shell.store.get().datasets.find((/** @type {any} */ d) => d.name === 'Stora rum').id);
    await g.press(t('fraga.save.list')); g.say('list named: ' + await answer(g, 'Stora')); await listed(g); g.say('listed: ' + g.read()); await tab(g, 'fraga'); await wait(400); g.say('still there: ' + g.read().slice(0, 300)); await g.press(t('fraga.open.sql')); await waitFor(() => g.shell.store.get().mode === 'analysera', 20000, 'Analysera'); await wait(900); g.say('there: ' + g.read()); assert.ok(true); return 'ok';
  });
  step('En annan datamängd vald medan Fråga är öppen', async (assert, g) => {
    const b = g.shell.store.get().datasets.find((/** @type {any} */ d) => d.name === 'Orter'); await g.mode('soka'); await tab(g, 'fraga'); await wait(300); await g.show(b, 'soka'); await wait(500); g.say('asks of: ' + (await g.field(t('fraga.primary'))).value + ', chosen is ' + b.id); for (const l of await D.require('data/lists').list()) if (l.name === 'Stora') await D.require('data/lists').remove(l.id); assert.ok(true); return 'ok';
  });
  step('En modell: sök, visa i modellen, välj lika, fråga', async (assert, g) => {
    const m = await has(g, w.at.made, D.require('tests/fixtures/drawing-house').ifcText({}), 'hus.ifc', 'Kvarnen'); await g.show(m, 'soka'); await tab(g, 'sok'); await within(g, 'selected'); g.say('IfcWall: ' + await seek(g, 'IfcWall')); g.say('the page: ' + g.read()); g.say('vägg: ' + await seek(g, 'vägg')); await seek(g, 'IfcWall'); await row(g, 'IfcWall');
    g.say('its ways: ' + g.names('.dm-right').join(' | ') + ' || ' + g.read('.dm-right').slice(0, 900)); await g.press(t('model.similar'), { inside: '.dm-right' }); await wait(200); g.say('alike by: ' + g.names('.dm-menu').join(' | ')); await g.press(t('model.similar.class'), { inside: '.dm-menu' }); await wait(900); g.say(g.read('.dm-toast'));
    await g.press(t('soka.open.element'), { inside: '.dm-right' }); await waitFor(() => g.shell.store.get().mode === 'bearbeta', 30000, 'Bearbeta'); await wait(3000); g.say('there: ' + g.read('.dm-right').slice(0, 500)); await g.show(m, 'soka'); await tab(g, 'fraga'); await wait(600); g.say('conditions to add: ' + g.names('.dm-center').join(' | ')); assert.ok(true); return 'ok';
  }, 200000);
  step('Ett dokument bland träffarna', async (assert, g) => {
    const d = await has(g, w.at.made, 'Kontroll av taket.\n\nTaket läcker vid skorstenen.\n\nVäggen är torr.\n', 'besiktning.txt', 'Besiktning'); g.say('a text is ' + d.kind); await g.show(d, 'soka'); await tab(g, 'sok'); await within(g, 'all'); g.say('skorsten: ' + await seek(g, 'skorsten')); g.say(g.read()); if (cards(g).length) { await row(g, 'skorsten'); g.say('its way: ' + g.names('.dm-right').join(' | ')); const go = g.names('.dm-right').find((/** @type {string} */ x) => /^(Öppna|Visa)/.test(x)); if (go) { await g.press(go, { inside: '.dm-right' }); await wait(1500); g.say(`${g.shell.store.get().mode}: ${g.read().slice(0, 400)}`); } }
    assert.ok(true); return 'ok';
  });
  end();

  // What the walk found, held to it.
  /** A walk of its own, with datasets that go when it ends. */
  const own = async (/** @type {(g: any, made: string[]) => Promise<void>} */ fn) => { const g = await D.require('tests/gang').start(); const made = /** @type {string[]} */ ([]); try { await fn(g, made); } finally { await g.leave(); for (const l of await D.require('data/lists').list()) if (made.includes(l.datasetId)) await D.require('data/lists').remove(l.id).catch(() => {}); for (const id of made.reverse()) await D.require('data/datasets').remove(id).catch(() => {}); } return 'ok'; };

  test('soka: what is kept of the hits is what they answer, though the field has another word by then', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Rum'); await g.show(a, 'soka'); assert.ok(/Rum: 2/.test(await seek(g, 'våt'))); await g.write(t('soka.query'), 'Sovrum');
    await g.press(t('selection.use'), { inside: '.dm-search-result' }); await waitFor(() => D.require('data/selection').get(), 5000, 'the selection'); assert.equal(D.require('data/selection').get().rowids.length, 2, 'the two shown');
    await g.press(t('soka.save.list'), { inside: '.dm-search-result' }); await answer(g, 'Det sökta'); const kept = await waitFor(async () => (await D.require('data/lists').list()).find((/** @type {any} */ x) => x.name === 'Det sökta'), 5000, 'the list'); assert.equal(kept.text, 'våt'); assert.equal(kept.hits, 2);
  }), 60000);
  test('soka: a filter that leaves nothing in one dataset is still shown when another has hits, and a filter alone asks no other dataset', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Rum'); await has(g, made, 'ort;typ\nLund;våt\nUmeå;torr\n', 'b.csv', 'Orter'); await g.show(a, 'soka'); await within(g, 'all'); await seek(g, 'plan');
    const chip = () => g.seen(`.dm-search-result[data-dataset="${a.id}"] .dm-chip`).find((/** @type {any} */ x) => /^våt/.test(x.textContent.trim())); await waitFor(chip, 8000, 'våt to narrow by'); assert.equal(await g.reach(chip), ''); await waitFor(() => /Rum: 2/.test(counts(g)), 8000, 'narrowed; ' + counts(g));
    await seek(g, 'umeå'); const card = g.seen(`.dm-search-result[data-dataset="${a.id}"]`)[0]; assert.ok(card && card.querySelector('.dm-chip[aria-pressed="true"]'), 'the filter that hides the rest of Rum is there to take away: ' + g.read().slice(-400)); assert.ok(/Orter: 1/.test(counts(g)), counts(g));
    await seek(g, ''); assert.ok(/Rum: 2/.test(counts(g)) && !/Orter/.test(counts(g)), 'the filter alone asks Rum: ' + counts(g));
  }), 60000);
  test('soka: a number is found as it is shown, with its comma', async (assert) => {
    const search = D.require('analysis/search'); const made = await take(ROOMS + 'Hall;Plan 3;112,5;torr\nFörråd;Plan 3;125;torr\n', 'tal.csv', {}, 'Tal'); const n = async (/** @type {string} */ x) => (await search.searchDataset(made.id, x)).count;
    // A comma finds what a point does and no more: 12,5 and 112,5, as a word finds a part of a word, but not 125. Words are sought each by itself, so 1 is also in 11; a phrase is not.
    try { assert.deepEqual([await n('12,5'), await n('12.5'), await n('plan 1'), await n('"plan 1"')], [2, 2, 6, 2]); } finally { await D.require('data/datasets').remove(made.id); }
    return 'ok';
  });
  test('soka: half a place, or one that is no number, is asked for and never left out in silence', (assert) => own(async (g, made) => {
    const form = D.require('ui/soka/place-form'); const near = (/** @type {any} */ lat, /** @type {any} */ lon, /** @type {any} */ km) => form.complete({ type: 'near', lat, lon, km });
    assert.deepEqual([near('55,7', '13,2', '10'), near(0, 0, 1), near('55,7', '', '10'), near('norr', '13', '1'), near('55', '13', '-1'), near('155', '13', '1')], [true, true, false, false, false, false]);
    const a = await has(g, made, POINTS, 'p.csv', 'Platser'); await g.show(a, 'soka'); await g.press(t('soka.place.more'), { inside: '.dm-center' }); await g.choose(t('soka.place'), t('soka.place.near')); await g.write(t('soka.place.lat'), '55,7'); await seek(g, 'umeå'); assert.ok(g.read('.dm-toast').includes(t('soka.place.lacks')), 'told: ' + g.read('.dm-toast')); assert.equal(cards(g).length, 0, 'nothing is searched without the place');
  }), 60000);
  test('soka: a dataset that cannot be searched is told of, and a slow search does not write over a list run after it', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Rum'); const b = await has(g, made, 'ort\nLund\n', 'b.csv', 'Orter'); const lists = D.require('data/lists'); await lists.save({ name: 'Torrt', datasetId: a.id, text: 'torr' }); const datasets = D.require('data/datasets'); const real = datasets.ensureOpen; let go = () => {}; let slow = false;
    datasets.ensureOpen = async (/** @type {string} */ id, /** @type {any[]} */ ...x) => { if (id === b.id && !slow) throw new Error('cannot be read'); if (id === b.id) await new Promise((r) => { go = () => r(null); }); return real(id, ...x); };
    try {
      await g.show(a, 'soka'); await within(g, 'all'); await seek(g, 'våt'); assert.ok(g.read().includes(t('soka.skipped', { names: 'Orter' })), g.read().slice(-300)); slow = true;
      await g.write(t('soka.query'), 'lund'); await g.press(t('soka.run'), { inside: '.dm-center dm-button' }); await wait(300); await listed(g); await g.press(t('soka.lists.run'), { inside: '.dm-center' }); await waitFor(() => /Rum: 2/.test(counts(g)), 8000, 'the list; ' + g.read()); go(); await wait(700); assert.ok(/Rum: 2/.test(counts(g)) && !/Orter/.test(counts(g)), 'the list stays: ' + counts(g));
    } finally { datasets.ensureOpen = real; go(); }
  }), 60000);
  test('soka: the field written in keeps the cursor when the answer comes', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Rum'); await g.show(a, 'soka'); await g.write(t('soka.query'), 'våt'); document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await waitFor(() => /Rum: 2/.test(counts(g)), 8000, 'the hits'); await wait(200);
    const at = document.activeElement; assert.ok(at && at.closest('dm-input') && /** @type {any} */ (at).value === 'våt', 'the cursor is in ' + (at ? at.tagName : 'nothing'));
  }), 60000);
  test('fraga: an answer cut at the question\'s limit says so, and a word with å, ä or ö is found whatever its case', async (assert) => {
    const qb = D.require('analysis/querybuilder'); const datasets = D.require('data/datasets'); const made = await take('nr;ort\n' + Array.from({ length: 1200 }, (_x, i) => `${i};${i === 7 ? 'Ängelholm' : 'Lund'}`).join('\n') + '\n', 'langt.csv', {}, 'Långt');
    try {
      const spec = Object.assign(qb.empty(made.id), { columns: [{ source: 0, column: 'ort' }] }); const res = await qb.run(spec); assert.equal(res.values.length, 1000); assert.equal(res.truncated, true, 'told that there are more'); assert.ok(/limit 1000$/.test(res.sql), res.sql.slice(-30));
      const few = await qb.run(Object.assign({}, spec, { limit: 1200 })); assert.equal(few.values.length, 1200); assert.equal(few.truncated, false);
      for (const [cmp, value] of [['contains', 'äNGEL'], ['startswith', 'äng'], ['contains', 'NGEL']]) assert.equal((await qb.run(Object.assign({}, spec, { where: { op: 'and', items: [{ source: 0, column: 'ort', cmp, value }] } }))).values.length, 1, `${cmp} ${value}`);
      await D.ensure(['flows', 'import', 'ai']); const got = await D.require('data/commands').run('read_rows', { dataset: made.id, columns: null, filters: [{ column: 'ort', op: 'contains', value: 'ÄNGEL' }], order_by: null, descending: null, limit: 5, offset: null }); assert.ok(/Ängelholm/.test(JSON.stringify(got)), JSON.stringify(got).slice(0, 300));
    } finally { await datasets.remove(made.id); }
    return 'ok';
  }, 60000);
  test('fraga: every row is saved, not only those shown, and the button says how many; a number of one\'s own holds (S4, B-441)', (assert) => own(async (g, made) => {
    const a = await has(g, made, 'nr;ort\n' + Array.from({ length: 1234 }, (_x, i) => `${i};${i % 2 ? 'Lund' : 'Umeå'}`).join('\n') + '\n', 'manga.csv', 'Många'); await g.show(a, 'soka'); await tab(g, 'fraga'); const qt = await waitFor(() => g.shell.modes.get('soka').queryTab, 5000, 'Fråga'); await wait(300);
    const said = () => g.read('.dm-center [data-fraga-save]').replace(/[^\d]/g, '');
    await g.press(/^Alla kolumner i/); await wait(300); await g.press(t('fraga.run')); await waitFor(() => qt.state.result, 15000, 'the answer'); assert.equal(qt.state.result.values.length, 1000, 'a thousand are shown');
    const all = await qt.saveAsDataset('Alla många'); made.push(all.id); assert.equal(all.rowCount, 1234, 'all of them are kept'); await waitFor(() => said() === '1234', 8000, 'the number on the button: ' + g.read());
    await g.write(t('fraga.limit'), '1100'); await g.press(t('fraga.run')); await waitFor(() => said() === '1100', 8000, 'as many as asked for'); const some = await qt.saveAsDataset('Några'); made.push(some.id); assert.equal(some.rowCount, 1100);
  }), 60000);
  test('soka: Listor says as many hits for a saved question as are kept, from the list, from a flow and by run_list', (assert) => own(async (g, made) => {
    await D.ensure(['flows', 'import', 'ai']); const lists = D.require('data/lists'); const flows = D.require('data/flows'); const n = D.require('ui/i18n').formatNumber(1234); const no = D.require('ui/i18n').formatNumber(1000);
    const a = await has(g, made, 'nr;ort\n' + Array.from({ length: 1234 }, (_x, i) => `${i};Lund`).join('\n') + '\n', 'manga.csv', 'Många'); await g.show(a, 'soka'); await tab(g, 'fraga'); const qt = await waitFor(() => g.shell.modes.get('soka').queryTab, 5000, 'Fråga'); await waitFor(() => qt.state.metas.size, 5000, 'its columns');
    await g.press(/^Alla kolumner i/); await wait(300); await g.press(t('fraga.run')); await waitFor(() => qt.state.result && !qt.state.running, 15000, 'the answer'); const list = await qt.saveAsList('Alla i Lund'); assert.equal(list.hits, 1234, 'as it is saved');
    const says = async (/** @type {string} */ when) => { await tab(g, 'sok'); await listed(g); const line = () => g.shell.el.querySelector(`.dm-center [data-list="${list.id}"] .dm-list-sub`); await waitFor(() => line() && line().textContent.includes(t('soka.lists.hits', { n })), 8000, when + ': ' + (line() ? line().textContent : g.read())); assert.ok(!line().textContent.includes(t('soka.lists.hits', { n: no })), when);
      // Narrower than 760 px a tree's rows have only their names (.dm-tree .dm-list-sub in components.css).
      if (innerWidth >= 760) assert.ok(line().getClientRects().length, when + ': in sight'); };
    /** A list kept before said the thousand that were shown. */
    const old = () => lists.save(Object.assign({}, list, { hits: 1000 })); const kept = async (/** @type {string} */ name) => { const ds = (await D.require('data/datasets').list()).find((/** @type {any} */ d) => d.name === name); assert.ok(ds, name); made.push(ds.id); assert.equal(ds.rowCount, 1234, name); };
    await says('saved'); await lists.run(await old()); await says('run again'); await tab(g, 'fraga'); await qt.setList(await old()); await waitFor(async () => (await lists.get(list.id)).hits === 1234, 8000, 'opened in Fråga'); await says('opened');
    made.push((await lists.toDataset(await old(), 'Ur listan')).id); await says('kept from the list');
    await old(); const flow = await flows.save({ name: 'Många rader', steps: [{ type: 'list', params: { listId: list.id, name: 'Ur flödet' } }] }); try { const out = await flows.run(flow); assert.ok(out.ok, JSON.stringify(out.steps)); await kept('Ur flödet'); await says('kept by a flow'); } finally { await flows.remove(flow.id); }
    await old(); const out = await D.require('data/commands').run('run_list', { list: 'Alla i Lund', name: 'Ur kommandot' }, { approve: async () => true }); assert.ok(out.ok && String(out.result.done).includes(n), JSON.stringify(out)); await kept('Ur kommandot'); await says('kept by run_list');
  }), 90000);
  test('soka: the saved lists stand under the field until something is asked, the one used last first, and one press runs it (S1, B-441)', (assert) => own(async (g, made) => {
    const lists = D.require('data/lists'); const a = await has(g, made, ROOMS, 'a.csv', 'Rum'); const before = (await lists.list()).length; await g.show(a, 'soka'); await tab(g, 'sok');
    const names = () => g.seen('.dm-center [data-list]').map((/** @type {any} */ x) => x.getAttribute('data-list')); const mine = [];
    assert.deepEqual(g.shell.el.querySelector('.dm-center dm-tabs').tabs.map((/** @type {any} */ x) => x.id), ['sok', 'fraga'], 'no tab for them');
    for (let i = 1; i <= 9; i++) { mine.push((await lists.save({ name: 'Lista ' + i, datasetId: a.id, text: i === 9 ? 'torr' : 'våt' })).id); await wait(5); }
    await waitFor(() => names().length === 8, 8000, 'eight of them; ' + g.read()); assert.equal(names()[0], mine[8], 'the newest first'); assert.ok(g.seen('.dm-center [data-list]')[0].textContent.includes('Rum'), 'with its dataset');
    const open = () => g.shell.el.querySelector('.dm-center details.dm-more').open; await g.press(t('soka.place.more'), { inside: '.dm-center' }); assert.ok(open()); await lists.save(Object.assign({}, await lists.get(mine[8]), { name: 'Lista nio' })); await g.says('Lista nio', '.dm-center'); await wait(400); assert.ok(open(), 'what is open above them stays'); await g.press(t('soka.place.more'), { inside: '.dm-center' });
    await g.press(t('soka.lists.show', { n: String(before + 9) }), { inside: '.dm-center' }); await waitFor(() => names().length === before + 9, 8000, 'all of them');
    await g.press(t('soka.lists.run'), { inside: '.dm-center' }); await waitFor(() => /Rum: 2/.test(counts(g)), 8000, 'run with one press; ' + g.read()); assert.equal(names().length, 0, 'they give way to the hits');
    await g.write(t('soka.query'), ''); await waitFor(() => names().length, 8000, 'the field emptied'); assert.equal(cards(g).length, 0); const at = document.activeElement; assert.ok(at && at.closest('dm-input'), 'the cursor stays in the field');
    // Two of the same name say whose they are, also on a phone, where the others have only their names.
    const b = await has(g, made, ROOMS, 'b.csv', 'Andra huset'); mine.push((await lists.save({ name: 'lista 3 ', datasetId: b.id, text: 'våt' })).id); const line = (/** @type {string} */ id) => { const x = g.root.querySelector(`.dm-center [data-list="${id}"] .dm-list-sub`); return x && x.getClientRects().length ? x : null; };
    await waitFor(() => line(mine[9]) && line(mine[2]), 8000, 'both say it; ' + g.read()); assert.ok(line(mine[9]).textContent.startsWith('Andra huset')); assert.ok(line(mine[2]).textContent.startsWith('Rum')); assert.ok(line(mine[2]).getBoundingClientRect().height < 30 || innerWidth >= 760, 'one line'); assert.equal(!!line(mine[3]), innerWidth >= 760, 'the others as before');
    for (const id of mine) await lists.remove(id); await waitFor(() => names().length === before, 8000, 'gone as they are removed'); return 'ok';
  }), 90000);
  test('fraga: an untouched question follows the dataset chosen, and one begun says what it is about and offers the other (S2, B-441)', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Rum'); const b = await has(g, made, 'ort\nLund\n', 'b.csv', 'Orter'); await g.show(a, 'soka'); await tab(g, 'fraga'); const qt = await waitFor(() => g.shell.modes.get('soka').queryTab, 5000, 'Fråga'); await waitFor(() => qt.state.metas.size, 5000, 'its columns');
    const asked = () => qt.state.spec.from.datasetId; const row = () => g.seen('.dm-center [data-fraga-other]')[0]; const choose = async (/** @type {any} */ d) => { g.shell.store.set({ selectedId: d.id }); await wait(500); };
    assert.equal(asked(), a.id); await choose(b); assert.equal(asked(), b.id, 'untouched, it follows'); assert.equal((await g.field(t('fraga.primary'))).value, b.id); assert.ok(!row());
    await g.press(/^Alla kolumner i/); await wait(300); await choose(a); assert.equal(asked(), b.id, 'begun, it stands'); assert.ok(row().textContent.includes(t('fraga.asks', { name: 'Orter' })), g.read());
    await choose(b); assert.ok(!row(), 'the question\'s own chosen again'); await choose(a); await g.press(t('fraga.asks.instead', { name: 'Rum' })); await wait(400); assert.deepEqual([asked(), qt.state.spec.columns.length, !!row()], [a.id, 0, false], 'a new question of the other');
    await g.choose(t('fraga.primary'), 'Orter'); await wait(400); await g.press(/^Alla kolumner i/); await wait(300); assert.ok(!row(), 'chosen here by hand: nothing to say');
  }), 60000);
  test('fraga: an answer older than the question says so where it stands, and is asked for again from there (S3, B-441)', (assert) => own(async (g, made) => {
    const a = await has(g, made, 'rum;area\nKök;14\nHall;8\nBad;6\n', 'a.csv', 'Rum'); await g.show(a, 'soka'); await tab(g, 'fraga'); const qt = await waitFor(() => g.shell.modes.get('soka').queryTab, 5000, 'Fråga'); await waitFor(() => qt.state.metas.size, 5000, 'its columns');
    await qt.setSpec(Object.assign(D.require('analysis/querybuilder').empty(a.id), { columns: [{ source: 0, column: 'rum' }, { source: 0, column: 'area' }], where: { op: 'and', items: [{ source: 0, column: 'area', cmp: '>', value: '7' }] } })); await g.press(t('fraga.run')); await waitFor(() => qt.state.result && !qt.state.running, 15000, 'the answer'); await wait(300);
    const line = () => g.seen('.dm-center [data-fraga-old]')[0]; const tone = () => getComputedStyle(g.seen('.dm-center dm-table')[0]).opacity; assert.ok(!line(), 'new'); assert.equal(tone(), '1');
    await g.write(t('fraga.where.value'), '10'); await wait(200); assert.ok(line(), 'a value changed: ' + g.read()); assert.ok(line().textContent.includes(t('fraga.changed'))); assert.ok(Number(tone()) < 1, 'toned down'); assert.equal(qt.state.result.values.length, 2, 'the old answer stands');
    await g.write(t('fraga.where.value'), '7'); await wait(200); assert.ok(!line(), 'the question it answers again');
    await g.write(t('fraga.where.value'), '10'); await g.press(t('fraga.run'), { inside: '.dm-center [data-fraga-old]' }); await waitFor(() => qt.state.result && qt.state.result.values.length === 1 && !line(), 15000, 'the new answer'); assert.equal(tone(), '1');
    await g.write(t('fraga.limit'), '5'); await wait(200); assert.ok(line(), 'the number of rows is part of the question');
  }), 60000);
  test('fraga: the button and the number of rows stay in sight while the question is built, and the answer is brought into view (S9, F868 a)', (assert) => own(async (g, made) => {
    const a = await has(g, made, 'rum;area\nKök;14\nHall;8\nBad;6\n', 'a.csv', 'Rum'); await g.show(a, 'soka'); await tab(g, 'fraga'); const qt = await waitFor(() => g.shell.modes.get('soka').queryTab, 5000, 'Fråga'); await waitFor(() => qt.state.metas.size, 5000, 'its columns');
    const item = (/** @type {string} */ value) => ({ source: 0, column: 'area', cmp: '>', value });
    await qt.setSpec(Object.assign(D.require('analysis/querybuilder').empty(a.id), { columns: [{ source: 0, column: 'rum' }, { source: 0, column: 'area' }], where: { op: 'and', items: [1, 2, 3, 4, 5, 6].map((i) => item(String(i))) } }));
    const box = g.root.querySelector('.dm-center'); const row = () => box.querySelector('[data-fraga-run]'); const inside = (/** @type {any} */ el) => { const r = el.getBoundingClientRect(); const b = box.getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1; };
    assert.ok(box.scrollHeight > box.clientHeight + 200, 'the question is longer than the view'); for (const at of [0, 120]) { box.scrollTop = at; await wait(100); assert.ok(inside(row().querySelector('dm-button')) && inside(row().querySelector('dm-input')), 'in sight at ' + at); }
    box.scrollTop = 0; await g.press(t('fraga.run'), { inside: '.dm-center [data-fraga-run]' }); await waitFor(() => qt.state.result && !qt.state.running, 15000, 'the answer'); await wait(300);
    assert.equal(qt.state.result.values.length, 2); assert.ok(inside(qt.el.lastElementChild.querySelector('h3')), 'the answer\'s heading is in sight');
    const go = row().querySelector('button'); await g.choose(t('fraga.where.cmp'), t('fraga.cmp.gt')); await g.write(t('fraga.where.value'), 'stor'); await wait(200); assert.ok(row().querySelector('button').disabled && go !== row().querySelector('button'), 'what is wrong stops the button that is in sight');
  }), 60000);
  test('fraga: a place goes along to Analysera, a question whose dataset is gone can be left, and an old answer is not shown under a new question', (assert) => own(async (g, made) => {
    const a = await has(g, made, POINTS, 'p.csv', 'Platser'); const b = await has(g, made, 'x\n1\n', 'x.csv', 'Kortlivad'); await g.show(a, 'soka'); await tab(g, 'fraga'); const qt = await waitFor(() => g.shell.modes.get('soka').queryTab, 5000, 'Fråga'); const qb = D.require('analysis/querybuilder');
    const spec = Object.assign(qb.empty(a.id), { columns: [{ source: 0, column: 'namn' }], where: { op: 'and', items: [{ special: 'place', place: { type: 'near', lat: '55,7', lon: '13,2', km: '10' } }] } }); const real = qb.run; let go = () => {};
    qb.run = async (/** @type {any[]} */ ...x) => { const r = await real(...x); await new Promise((f) => { go = () => f(null); setTimeout(go, 8000); }); return r; };
    try { await qt.setSpec(spec); const first = qt.run(); await wait(300); await qt.setSpec(qb.empty(b.id)); go(); await first; assert.equal(qt.state.result, null, 'the answer to the question left'); } finally { qb.run = real; go(); }
    await qt.setSpec(spec); let sent = ''; const off = g.shell.store.subscribe((/** @type {any} */ s) => { if (s.pendingCode) sent = s.pendingCode.code; }); await qt.openInAnalysera(); await waitFor(() => sent, 8000, 'the SQL'); if (typeof off === 'function') off(); assert.ok(/rowid in \(1\)/.test(sent), sent);
    await g.mode('soka'); await tab(g, 'fraga'); await qt.setSpec(Object.assign(qb.empty(b.id), { columns: [{ source: 0, column: 'x' }] })); await D.require('data/datasets').remove(b.id); await tab(g, 'sok'); await tab(g, 'fraga'); await g.press(t('fraga.new'), { inside: '.dm-center' }); await waitFor(() => qt.state.spec && qt.state.spec.from.datasetId === a.id && g.names('.dm-center').includes(t('fraga.where.add')), 8000, 'a new question; ' + g.read());
  }), 90000);
})();
