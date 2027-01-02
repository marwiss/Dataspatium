// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through Hantera: what several marked datasets can do together, a dataset's six pages, the tool row and the keys, a model's
 * page with its storeys and its guide, and the pages of the workspace. Own test data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');
  const { walk, take, waitFor, wait } = D.require('tests/gang');
  const w = walk(test, 'hantera'); const { step, end } = w;
  const point = (/** @type {number} */ n) => JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { namn: 'P' + n }, geometry: { type: 'Point', coordinates: [13.1 + n / 100, 55.7] } }] });
  /** Taken in and seen in the list. @param {any} g */
  async function has(g, /** @type {string|Uint8Array} */ bytes, /** @type {string} */ file, /** @type {string} */ title) { const d = await take(bytes, file, {}, title); w.at.made.push(d.id); await waitFor(() => g.shell.store.get().datasets.some((/** @type {any} */ x) => x.id === d.id), 10000, title); return d; }
  const tick = async (/** @type {any} */ g, /** @type {any} */ d) => { const why = await g.reach(() => { const rows = Array.from(g.shell.el.querySelectorAll('.dm-left .dm-tree-row')).filter((/** @type {any} */ x) => x.querySelector('.dm-tree-label') && x.querySelector('.dm-tree-label').textContent.trim() === d.name); const row = /** @type {any} */ (rows.find((/** @type {any} */ x) => x.getClientRects().length) || rows[0]); /* A sheet closes when a dataset is chosen in it. */ if (!row) g.unfold((/** @type {any} */ panel) => panel.matches('.dm-left')); return row && row.querySelector('.dm-tree-check'); }); if (why) throw new Error(`the box of ${d.name} is ${why}`); await wait(150); };
  const clear = async (/** @type {any} */ g) => { if (g.names('.dm-left').includes(t('datasets.batch.clear'))) await g.press(t('datasets.batch.clear')); };
  const batch = async (/** @type {any} */ g) => { await g.press(t('datasets.batch.button'), { inside: '.dm-left' }); await waitFor(() => document.querySelector('.dm-menu [data-menu-item="organize"]'), 15000, 'the actions'); await wait(100); g.say('actions: ' + g.names('.dm-menu').join(' | ')); };
  const newest = (/** @type {any} */ g, /** @type {number} */ n) => waitFor(() => { const all = g.shell.store.get().datasets; return all.length > n ? all.find((/** @type {any} */ d) => !w.at.made.includes(d.id)) : null; }, 20000, 'the new dataset; ' + g.read('.dm-toast'));

  step('Två tabeller: Lägg ihop till en tabell', async (assert, g) => {
    const a = await has(g, 'ort;antal\nLund;1\n', 'h1.csv', 'Hösten'); const b = await has(g, 'ort;antal\nUmeå;2\n', 'h2.csv', 'Våren'); await g.show(a, 'hantera'); await wait(500); g.say('one: ' + g.read()); g.say('the row: ' + g.names('.dm-tool-row, .dm-view-bar').join(' | '));
    await tick(g, a); await tick(g, b); g.say('marked: ' + g.names('.dm-left').join(' | ')); const n = g.shell.store.get().datasets.length; await batch(g); await g.press(t('datasets.batch.append')); await wait(300); if (g.top()) { g.say('then: ' + g.names('dialog[open]').join(' | ')); }
    const m = await newest(g, n); w.at.made.push(m.id); const rows = await D.require('data/datasets').allRows(m.id); assert.equal(rows.length, 2); return `${m.name}; ${JSON.stringify(m.source)}; ${g.read('.dm-toast')}`;
  });
  step('Två lager: Visa på samma karta', async (assert, g) => {
    await g.mode('hantera'); await clear(g); const a = await has(g, point(1), 'k1.geojson', 'Brunnar'); const b = await has(g, point(2), 'k2.geojson', 'Stolpar'); await tick(g, a); await tick(g, b); await batch(g); await g.press(t('datasets.batch.map')); await waitFor(() => g.shell.store.get().mode === 'visualisera', 20000, 'the map'); await wait(1500); g.say('map: ' + g.read() + ' || ' + g.read('.dm-right')); assert.ok(true); return g.read('.dm-toast');
  });
  step('Två modeller: Öppna tillsammans', async (assert, g) => {
    const fx = D.require('tests/fixtures/ifc'); await g.mode('hantera'); await clear(g); const a = await has(g, fx.ifcText({ walls: 2 }), 'm1.ifc', 'Huset A'); const b = await has(g, fx.ifcText({ walls: 3 }), 'm2.ifc', 'Huset K'); await tick(g, a); await tick(g, b); g.say('beside the tree: ' + g.names('.dm-left').join(' | '));
    await batch(g); await g.press(t('datasets.batch.model')); await wait(600); if (g.top()) { g.say('asks: ' + g.read() + ' || ' + g.names('dialog[open]').join(' | ')); /* By its name: a notice, such as the one of the backup in Safari, stands in the dialog too. */ await g.press(t('datasets.batch.model.open'), { inside: 'dialog[open]' }); }
    await waitFor(() => g.shell.store.get().mode !== 'hantera', 60000, 'they open; ' + g.read('.dm-toast')); await wait(1500); assert.ok(true); return `${g.shell.store.get().mode}; ${g.read('.dm-toast')}`;
  }, 180000);
  step('Flera: Ta bort, papperskorgen, Återställ', async (assert, g) => {
    await g.mode('hantera'); await clear(g); const a = await has(g, 'a\n1\n', 'b1.csv', 'Bort ett'); const b = await has(g, 'a\n1\n', 'b2.csv', 'Bort två'); await tick(g, a); await tick(g, b); await batch(g); await g.press(t('datasets.batch.delete'), { inside: '.dm-menu', last: true }); await wait(500); if (g.top()) g.say('asks: ' + g.read());
    await waitFor(() => !g.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === a.id || d.id === b.id), 10000, 'both in the trash'); g.say('told: ' + g.read('.dm-toast') + ' || centre: ' + g.read()); await g.press(/^Papperskorg/, { inside: '.dm-left' }); await wait(300); g.say('the trash: ' + g.read('.dm-left') + ' || ' + g.read());
    const n = g.shell.store.get().datasets.length; if (g.names('.dm-toast').includes('Ångra')) { await g.press('Ångra', { inside: '.dm-toast' }); await waitFor(() => g.shell.store.get().datasets.length === n + 2, 10000, 'both back'); } assert.ok(true); return 'ok';
  });
  step('En tabells sex sidor och beskrivningen', async (assert, g) => {
    const a = await has(g, 'ort;antal\nLund;1\n', 's.csv', 'Sidorna'); await g.show(a, 'hantera'); for (const tab of ['datasets.columns', 'comments.title', 'dcat.tab', 'provenance.title', 'datasets.log']) { await g.press(t(tab), { inside: '.dm-center' }); await wait(700); g.say(`${t(tab)}: ${g.read()} || ${g.names('.dm-center').join(' | ')}`); }
    await g.press(t('comments.title'), { inside: '.dm-center' }); await wait(400); await g.press(t('comments.add')); await wait(400); g.say('an empty comment: ' + g.read('.dm-toast')); await g.write(t('comments.new'), 'Kolla Lund'); await g.press(t('comments.add')); await g.says('Kolla Lund', '.dm-center'); g.say('comment: ' + g.read());
    await g.press(t('dcat.tab'), { inside: '.dm-center' }); await wait(400); await g.write('Kontaktadress (e-post)', 'fel'); await g.press(t('common.save'), { inside: '.dm-center' }); await wait(400); g.say('a wrong address: ' + g.read() + ' || ' + g.read('.dm-toast'));
    await g.press(new RegExp(t('about.edit.tip', { what: t('common.description') }) + '$'), { inside: '.dm-center' }); await wait(200); await g.write(t('common.description'), 'Rum i Kvarnen'); /** @type {any} */ (document.activeElement).blur(); await wait(600); assert.ok(true); return `saved: ${(await D.require('data/datasets').get(a.id)).description}; ${g.read('.dm-toast')}`;
  });
  step('Verktygsraden och tangenterna', async (assert, g) => {
    const a = await has(g, 'ort;antal\nLund;1\n', 'v.csv', 'Verktygen'); await g.show(a, 'hantera'); await wait(500);
    for (const id of ['rename', 'organize', 'versions', 'graph']) { const el = () => g.seen(`[data-dataset-tool="${id}"]`)[0]; if (!el()) { g.say(id + ': not in the row'); continue; } const name = el().getAttribute('label'); const why = await g.reach(el); await wait(900); g.say(`${id} "${name}" ${why}: ${g.top() ? g.read() + ' || ' + g.names('dialog[open]').join(' | ') : 'no dialog'}`); if (g.top()) { const at = document.activeElement; g.say('the focus: ' + (at ? at.tagName + ' ' + (at.getAttribute('aria-label') || at.textContent || '').slice(0, 60) : 'none')); /** @type {any} */ (at || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); g.top()?.dispatchEvent(new Event('cancel', { cancelable: true })); await wait(300); if (g.top()) { const b = g.names('dialog[open]').find((/** @type {string} */ x) => x === 'Avbryt' || x === 'Stäng'); if (b) await g.press(b, { inside: 'dialog[open]' }); } } }
    assert.ok(!g.top()); return 'ok';
  });
  step('En modells sida: våningar, vyer, processguiden', async (assert, g) => {
    const a = await has(g, D.require('tests/fixtures/drawing-house').ifcText({}), 'hus.ifc', 'Kvarnen'); await g.show(a, 'hantera'); await wait(500); if (g.names('.dm-center').includes(t('datasets.overview'))) await g.press(t('datasets.overview'), { inside: '.dm-center' }); await waitFor(() => /Våningar/.test(g.read()), 30000, 'its page'); await wait(1500); g.say('page: ' + g.read()); g.say('presses: ' + g.names('.dm-center').join(' | '));
    const go = async (/** @type {string|RegExp} */ what) => { try { await g.press(what, { inside: '.dm-center', ms: 5000 }); await wait(1500); g.say(`${what} -> ${g.shell.store.get().mode}${g.top() ? ' dialog: ' + g.read() : ''}: ${g.read().slice(0, 260)}`); } catch (err) { g.say(`${what}: ${String(/** @type {any} */ (err).message).slice(0, 300)}`); } if (g.top()) g.top().close(); if (g.shell.store.get().mode !== 'hantera') { await g.show(a, 'hantera'); await waitFor(() => /Våningar/.test(g.read()), 30000, 'its page'); await wait(1000); } };
    await go(/^Plan 1/); await go(/^Planritning Plan 1/); const steps = g.seen('.dm-center [data-process-step] button, .dm-center [data-process-step]').map((/** @type {any} */ x) => x.textContent.trim()); g.say('steps: ' + steps.join(' | ')); assert.ok(true); return 'ok';
  }, 240000);
  step('Arbetsyta: säkerhetskopia och återställning', async (assert, g) => {
    await g.mode('hantera'); await g.press(/^Arbetsyta/, { inside: '.dm-left' }); await wait(800); g.say('page: ' + g.read()); const n = g.saved.length; await g.press(t('datasets.backup.do'), { inside: '.dm-center' }); const f = await g.file(n, 60000); g.say(`${f.name}, ${f.blob.size} bytes; ${g.read('.dm-toast')}`);
    const restore = g.seen('.dm-center [data-settings="restore"]')[0]; if (!restore.open) restore.querySelector('summary').click(); await wait(300); const zone = g.seen('.dm-center dm-dropzone')[0]; zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [new File(['x'], 'fel.zip')] }, bubbles: true })); await wait(800); g.say('a file that is none: ' + g.read('.dm-toast')); assert.ok(/\.zip$/.test(f.name)); return 'ok';
  });
  step('Flöden, Bibliotek, Sparade hämtningar, Servrar', async (assert, g) => {
    await g.mode('hantera'); /** @type {any} */ (await waitFor(() => g.root.querySelector('.dm-left [data-more-pages] summary'), 5000, 'the pages folded')).click(); await wait(200); for (const page of ['flows.title', 'library.title', 'api.saved.title', 'servers.title']) { await g.press(new RegExp('^' + t(page)), { inside: '.dm-left' }); await wait(900); g.say(`${t(page)}: ${g.read()} || right: ${g.read('.dm-right')} || ${g.names('.dm-center').join(' | ')}`); }
    await g.press(new RegExp('^' + t('flows.title')), { inside: '.dm-left' }); await wait(400); await g.press(/Nytt flöde/); await wait(600); g.say('new flow: ' + (g.top() ? 'dialog ' : '') + g.read() + ' || ' + g.names().join(' | ').slice(0, 900)); if (g.top()) g.top().close(); await g.press(new RegExp('^' + t('library.title')), { inside: '.dm-left' }); await wait(500); await g.press(/^Städa en inläst tabell/); await wait(500); g.say('one of the library: ' + g.read('.dm-right') + ' || ' + g.names('.dm-right').join(' | ')); assert.ok(true); return 'ok';
  });
  end();

  test('hantera: a model\'s page begins with its storeys and drawings, with its facts and its elements folded under them (H5)', async (assert) => {
    const g = await D.require('tests/gang').start(); let id = '';
    try {
      const a = await take(D.require('tests/fixtures/drawing-house').ifcText({}), 'hus.ifc', {}, 'Kvarnen'); id = a.id; await waitFor(() => g.shell.store.get().datasets.some((/** @type {any} */ x) => x.id === id), 10000, 'the model'); await g.show(a, 'hantera');
      const page = g.shell.el.querySelector('.dm-center'); await waitFor(() => page.querySelector('[data-card="model-browser"] [data-key^="drawing:"]') && page.querySelector('.dm-sketch-bar'), 30000, 'its page'); await wait(300);
      const top = (/** @type {string} */ sel) => page.querySelector(sel).getBoundingClientRect().top; const fold = (/** @type {string} */ x) => page.querySelector(`[data-model-fold="${x}"] details`);
      assert.ok(top('[data-card="model-browser"]') < top('[data-model-fold="facts"]') && top('[data-model-fold="facts"]') < top('[data-model-fold="elements"]'), 'the order'); assert.ok(!fold('facts').open && !fold('elements').open, 'folded'); assert.ok(!page.querySelector('.dm-ds-picture'), 'no bars above');
      await g.press(t('model.field.elements'), { inside: '.dm-center [data-model-fold="elements"]' }); await wait(300); const bar = Array.from(page.querySelectorAll('.dm-sketch-bar')).find((x) => x.getAttribute('data-tip') === 'IfcWall'); assert.ok(bar && bar.textContent.startsWith('Vägg') && bar.getClientRects().length, g.read('.dm-center'));
      assert.ok(!/Ifc[A-Z]/.test(fold('elements').textContent), 'no names of the standard: ' + fold('elements').textContent);
      await g.press(t('hantera.inspector.facts'), { inside: '.dm-center [data-model-fold="facts"]' }); await wait(300); assert.ok(g.read('.dm-center').includes(t('datasets.shortname')), 'the facts are there');
      for (const x of ['facts', 'elements']) fold(x).querySelector('summary').click();
    } finally { await g.leave(); if (id) await D.require('data/datasets').remove(id).catch(() => {}); } return 'ok';
  }, 60000);
})();
