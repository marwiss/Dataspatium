// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through Dela: every tab as it is met, each page that Publicera makes, a package sent and taken in again, the share sheet when the
 * file takes long to make, and what was written or chosen kept when a review is stopped or the page is drawn anew. The package's own
 * switches, the linked container and the plain file are in tests/gang-share.test.js.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { walk, take, waitFor, wait } = D.require('tests/gang');
  const { t } = D.require('ui/i18n');
  const w = walk(test, 'dela'); const { step, end } = w; const TABS = ['paket', 'github', 'devices', 'share', 'publish', 'cde', 'issues', 'receive'];
  const charts = /** @type {string[]} */ ([]); const docs = /** @type {string[]} */ ([]);
  const has = async (/** @type {any} */ g, /** @type {string} */ text, /** @type {string} */ file, /** @type {string} */ title) => { const d = await take(text, file, {}, title); w.at.made.push(d.id); await waitFor(() => g.shell.store.get().datasets.some((/** @type {any} */ x) => x.id === d.id), 10000, title); return d; };
  const tab = async (/** @type {any} */ g, /** @type {string} */ id) => { const who = /** @type {Record<string, string>} */ ({ publish: 'without', paket: 'with', devices: 'own', cde: 'server' })[id]; if (who) await g.press(t('dela.who.' + who), { inside: '.dm-center' }); else { await g.press(t('common.more'), { inside: '.dm-center [data-share-who]' }); await wait(150); await g.press(new RegExp('^' + t('dela.tabs.' + id)), { inside: '.dm-menu' }); } await wait(600); };
  const open = async (/** @type {any} */ g, /** @type {any} */ ds, /** @type {string} */ id) => { await g.show(ds, 'dela'); await wait(300); await tab(g, id); };
  const dialog = (/** @type {any} */ g) => waitFor(() => g.top(), 20000, 'a dialog');
  const inDialog = (/** @type {any} */ g, /** @type {string|RegExp} */ name) => g.press(name, { inside: 'dialog[open]' });
  const messages = (/** @type {any} */ g) => g.seen('.dm-toast').map((/** @type {any} */ x) => x.textContent.replace(/\s+/g, ' ').trim());
  const quiet = (/** @type {any} */ g) => { for (const x of g.seen('.dm-toast button')) if (/Stäng|Close/.test(x.getAttribute('aria-label') || '')) x.click(); };
  /** What comes of a press: a file, a dialog or a message. @param {any} g @param {number} n the files before */
  const outcome = async (g, n, ms = 60000) => { const t0 = performance.now(); await waitFor(() => g.saved.length > n || g.top() || messages(g).length, ms, 'a file, a question or a message'); await wait(150); const f = g.saved.length > n ? g.saved[g.saved.length - 1] : null; return { f, says: messages(g).join(' '), ms: Math.round(performance.now() - t0) }; };
  const ORDINARY = 'ort;antal\nLund;1\nUmeå;2\n'; const PERSONAL = 'namn;epost\nGranen;gran@example.com\nTallen;tall@example.com\n';

  step('De åtta delarna under frågan Vem ska få det?', async (assert, g) => {
    await g.mode('dela'); await wait(600); g.shell.store.set({ selectedId: null }); await wait(300); for (const x of TABS) { await tab(g, x); await wait(500); g.say(`${x}: ${g.read().slice(0, 900)} || ${g.names('.dm-center').join(' | ').slice(0, 500)} || right: ${g.read('.dm-right').slice(0, 200)}`); }
    for (const [who, to] of [['without', 'publish'], ['with', 'paket'], ['own', 'devices'], ['server', 'cde']]) { await g.press(t('dela.who.' + who)); await wait(400); assert.ok(g.seen(`.dm-center [data-share-part="${to}"]`)[0], `${who} leads to ${to}`); } return 'ok';
  }, 120000);
  step('Publicera: allt en tabell kan bli, ett i taget, och en dashboard under hela arbetsytan', async (assert, g) => {
    const ds = await has(g, ORDINARY, 'orter.csv', 'Orterna'); const [store, builder, dash, documents] = await D.ensure(['draw', 'documents'], () => ['viz/charts', 'viz/vega-builder', 'viz/dashboards', 'docgen/documents'].map((x) => D.require(x)));
    const c = store.create('vega', ds, 'Antalen'); c.vega.state = builder.defaultState('bar', await D.require('data/datasets').columns(ds.id)); charts.push((await store.save(c)).id); const board = await dash.save(Object.assign(dash.create('Läget'), { items: [{ chartId: charts[0], span: 1 }] }));
    const mine = await documents.importJson(documents.exportJson({ name: 'Brevet', body: '# {{datamangd}}\n\nAntal: {{antalet}}.\n' })); docs.push(mine.id);
    try {
      await open(g, ds, 'publish'); await g.says('Orterna', '.dm-center h3'); const as = () => g.seen('.dm-center [data-publish-as]')[0]; const ways = as().options.map((/** @type {any} */ o) => o.label); assert.deepEqual(ways, [t('dela.publish.page.table'), ...['rapport', 'kodbok', 'grupp'].map((x) => t(`doc.builtin.${x}.name`)), 'Brevet'], 'only what a table can become');
      const names = [...ways, 'Läget']; const wrong = /** @type {string[]} */ ([]); const go = () => (g.seen('.dm-center [data-publish-make]')[0] || document).querySelector('button');
      for (let i = 0; i < names.length; i++) {
        quiet(g); await wait(50); const n = g.saved.length; const last = i === ways.length; if (last) await g.press(t('dela.publish.many'), { inside: '.dm-center' }); else await g.choose(as(), names[i]); const why = await g.reach(() => (last ? g.seen('[data-publish-many] .dm-row dm-button[data-text-key="dela.publish.html"]')[0]?.querySelector('button') : go())); if (why) { wrong.push(`${names[i]}: ${why}`); continue; }
        const got = await outcome(g, n).catch((e) => ({ f: null, says: e.message, ms: 0 })); if (g.top()) { g.say(`${names[i]} asks: ${g.read()}`); g.top().close(); await wait(200); continue; } g.say(`${names[i]}: ${got.f ? got.f.name + ', ' + got.f.blob.size : 'NO FILE'} in ${got.ms} ms; ${got.says}`);
        if (names[i] === 'Brevet') assert.ok(got.f && g.read('.dm-toast').includes('{{antalet}}'), 'the empty place in the page is told of: ' + g.read('.dm-toast'));
        else if (!got.f) wrong.push(`${names[i]}: ${got.says}`);
      }
      assert.deepEqual(wrong, []); return names.join(' | ');
    } finally { await dash.remove(board.id); }
  }, 400000);
  step('Publicera: webbplatsen har kvar sin rubrik när granskningen avbryts', async (assert, g) => {
    const ds = await has(g, PERSONAL, 'trad.csv', 'Träden'); await open(g, ds, 'publish'); if (!g.seen('[data-publish-many]')[0].open) await g.press(t('dela.publish.many'), { inside: '.dm-center' }); await g.press(t('site.action')); await dialog(g); g.say('the dialog: ' + g.read()); await g.write(t('site.title'), 'Parkens träd'); await inDialog(g, t('site.create')); await waitFor(() => g.top() && !g.read().includes(t('site.help').slice(0, 30)), 20000, 'the review'); g.say('the review: ' + g.read()); await inDialog(g, t('common.cancel')); await wait(500);
    await g.press(t('site.action')); await dialog(g); const f = await g.field(t('site.title')); assert.equal(f.value, 'Parkens träd'); await inDialog(g, t('common.cancel')); await wait(300); await g.press(t('site.action')); await dialog(g); assert.equal((await g.field(t('site.title'))).value, t('site.default.title'), 'closed by the person: nothing is left'); await inDialog(g, t('common.cancel')); return 'ok';
  }, 120000);
  step('Paket: meddelandet finns kvar när granskningen avbryts, och paketet går att ta emot', async (assert, g) => {
    const ds = await has(g, PERSONAL, 'epost.csv', 'Adresserna'); const datasets = D.require('data/datasets'); const was = JSON.stringify(await datasets.allRows(ds.id)); await open(g, ds, 'paket'); const one = t('dela.paket.selected', { name: 'Adresserna' }); await g.press(one); await dialog(g); await g.write(t('bundle.message'), 'Hej, här är listan.'); await inDialog(g, t('bundle.create')); await waitFor(() => g.top() && !g.read().includes(t('bundle.message')), 20000, 'the review'); await inDialog(g, t('common.cancel')); await wait(500);
    await g.press(one); await dialog(g); assert.equal((await g.field(t('bundle.message'))).value, 'Hej, här är listan.'); const n = g.saved.length; await inDialog(g, t('bundle.create')); await waitFor(() => g.top() && !g.read().includes(t('bundle.message')), 20000, 'the review'); g.say('the review: ' + g.read()); await inDialog(g, t('review.continue')); const f = await g.file(n, 30000);
    await datasets.remove(ds.id); await waitFor(() => !g.shell.store.get().datasets.some((/** @type {any} */ x) => x.id === ds.id), 10000, 'the dataset gone'); await tab(g, 'receive'); const zone = g.seen('.dm-center dm-dropzone')[0]; const plain = new File(['a;b\n1;2\n'], 'fel.csv'); quiet(g); zone.deliver([plain]); await waitFor(() => messages(g).length, 10000, 'what is wrong with the file'); g.say('a wrong file: ' + messages(g).join(' ')); quiet(g);
    zone.deliver([new File([f.blob], 'ett.zip'), new File([f.blob], 'två.zip')]); await dialog(g); const said = g.read(); g.say('taking in: ' + said); assert.ok(said.includes('Hej, här är listan.'), 'the message comes with it'); await inDialog(g, t('bundle.open.ok')); await wait(1500);
    await waitFor(() => g.top(), 15000, 'the second package asks as well'); g.say('the second: ' + g.read()); await inDialog(g, t('common.cancel')); const back = await waitFor(() => g.shell.store.get().datasets.find((/** @type {any} */ x) => x.name === 'Adresserna'), 10000, 'the dataset back'); w.at.made.push(back.id); const rows = JSON.stringify(await datasets.allRows(back.id)); g.say('came back: ' + rows + ' was ' + was); assert.equal(JSON.parse(rows).length, 2); return 'ok';
  }, 180000);
  step('Ta emot: en adress som inte går att hämta står kvar', async (assert, g) => {
    await g.mode('dela'); await tab(g, 'receive'); quiet(g); await g.write(t('dela.receive.url'), 'https://example.org/paket.zip'); await g.press(t('dela.receive.fetch')); await waitFor(() => messages(g).length || g.top(), 15000, 'an answer'); g.say('said: ' + messages(g).join(' ') + (g.top() ? ' dialog ' + g.read() : '')); if (g.top()) g.top().close(); await wait(300); await tab(g, 'paket'); await tab(g, 'receive'); assert.equal((await g.field(t('dela.receive.url'))).value, 'https://example.org/paket.zip'); return 'ok';
  });
  step('Delningsmeny: en fil som tog tid att göra delas med ett tryck till', async (assert, g) => {
    const ds = await has(g, ORDINARY, 'meny.csv', 'Menyn'); const own = ['share', 'canShare'].map((k) => [k, Object.getOwnPropertyDescriptor(navigator, k)]); let asked = 0; const sent = /** @type {string[]} */ ([]);
    const put = (/** @type {string} */ k, /** @type {any} */ value) => Object.defineProperty(navigator, k, { configurable: true, value }); put('canShare', () => true); put('share', async (/** @type {any} */ o) => { if (!asked++) throw new DOMException('Must be handling a user gesture to perform a share request.', 'NotAllowedError'); sent.push(o.files[0].name); });
    try { await open(g, ds, 'share'); g.say('the tab: ' + g.read()); await g.press(t('dela.share.button'), { inside: '.dm-center .dm-card:not([data-share-who])' }); await dialog(g); assert.ok(g.read().includes(t('dela.share.ready')), g.read()); await inDialog(g, t('dela.share.button')); await waitFor(() => sent.length, 5000, 'the share sheet'); assert.deepEqual(sent, ['Menyn.csv']); await wait(200); assert.ok(!g.top(), 'the dialog closes'); return sent.join(); } finally { for (const [k, d] of own) if (d) Object.defineProperty(navigator, /** @type {string} */ (k), /** @type {any} */ (d)); else delete /** @type {any} */ (navigator)[/** @type {string} */ (k)]; }
  });
  step('Enheter: valet och koden står kvar när sidan ritas om', async (assert, g) => {
    const a = await has(g, ORDINARY, 'e1.csv', 'Ena'); const b = await has(g, ORDINARY, 'e2.csv', 'Andra'); await open(g, a, 'devices'); await waitFor(() => g.names('.dm-center').includes(t('devices.showQr')), 15000, 'the panel'); await g.choose(t('devices.send.what'), t('devices.send.what.all')); await g.press(t('devices.havecode'), { inside: '.dm-center' }); await g.write(t('devices.paste.label'), 'eyJhalva'); await wait(200);
    g.shell.store.set({ selectedId: b.id }); await wait(600); assert.equal((await g.field(t('devices.send.what'))).value, 'all', 'all datasets are still what goes'); assert.equal((await g.field(t('devices.paste.label'))).value, 'eyJhalva', 'the code is still there'); g.shell.store.set({ selectedIds: [a.id, b.id] }); await wait(300); const what = await g.field(t('devices.send.what')); assert.ok(what.options.some((/** @type {any} */ o) => o.label === t('devices.send.what.selected', { n: 2 })), 'the number follows the boxes in the list: ' + what.options.map((/** @type {any} */ o) => o.label).join(' | ')); g.shell.store.set({ selectedIds: [] }); await wait(200); quiet(g); await g.press(t('devices.connect'), { inside: '.dm-center' }); await wait(1200); g.say('half a code: ' + messages(g).join(' ') + ' // ' + g.read('.dm-devices-status')); return 'ok';
  });
  step('GitHub, Till CDE och Ärenden innan något är anslutet', async (assert, g) => {
    const ds = await has(g, ORDINARY, 'gh.csv', 'Till servern'); await open(g, ds, 'github'); for (const x of ['github.push', 'github.pull']) { quiet(g); await g.press(t(x), { inside: '.dm-center' }); await waitFor(() => messages(g).length || g.top(), 10000, x); g.say(`${x}: ${messages(g).join(' ')}`); assert.ok(!g.top(), 'nothing is asked before what is missing is told'); }
    await tab(g, 'cde'); await wait(1500); g.say('cde: ' + g.read()); await tab(g, 'issues'); assert.ok(g.read('.dm-center').includes(t('dela.issues.nomodel').slice(0, 30))); const house = await has(g, D.require('tests/fixtures/ifc').ifcText({ walls: 2 }), 'hus.ifc', 'Huset D'); await open(g, house, 'issues'); await wait(1500); g.say('issues of a model: ' + g.read()); for (const x of TABS) { await tab(g, x); await wait(700); g.say(`a model in ${x}: ${g.read('.dm-center').slice(0, 1100)}`); } return 'ok';
  }, 180000);
  test('gang dela: charts and templates taken away', async () => { const store = await D.ensure(['draw', 'documents'], () => [D.require('viz/charts'), D.require('docgen/documents')]); for (const id of charts) await store[0].remove(id).catch(() => {}); for (const id of docs) await store[1].remove(id).catch(() => {}); return 'ok'; });
  end();
})();
