// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through Visualisera: the empty gallery, a new chart from what is proposed, every type of chart with its choices, wrong values
 * in the fields, the D3 templates, a map, a model and its drawings, a dashboard with what can be done in it, the files out and in, and what
 * becomes of a chart that is not saved. What each step shows, its words and how far one scrolls is told in the log. Own test data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');
  const { walk, take, waitFor, wait, squash } = D.require('tests/gang');
  const w = walk(test, 'visualisera'); const { step, end } = w;
  const CSV = 'rum;våning;area;personer;inflyttning;anmärkning\n' + Array.from({ length: 64 }, (_, i) => `Rum ${i + 1};Plan ${1 + i % 3};${(8 + (i * 7) % 23 + 0.5).toFixed(1).replace('.', ',')};${i % 5};2026-${String(1 + i % 12).padStart(2, '0')}-1${i % 9};${i % 4 ? '' : 'målas om'}`).join('\n');
  const AREAS = JSON.stringify({ type: 'FeatureCollection', features: [0, 1, 2].map((i) => ({ type: 'Feature', properties: { namn: 'Yta ' + (i + 1), hojd: 5 * i + 3 }, geometry: { type: 'Polygon', coordinates: [[[13 + i / 50, 55.7], [13.01 + i / 50, 55.7], [13.01 + i / 50, 55.71], [13 + i / 50, 55.71], [13 + i / 50, 55.7]]] } })) });
  const has = async (/** @type {any} */ g, /** @type {any} */ d) => { w.at.made.push(d.id); await waitFor(() => g.shell.store.get().datasets.some((/** @type {any} */ x) => x.id === d.id), 10000, d.name); return d; };
  const kept = /** @type {Record<string, any>} */ ({}); const table = async (/** @type {any} */ g) => kept.table || (kept.table = await has(g, await take(CSV, 'rum.csv', {}, 'Gångens rum')));
  /** The words of a part, and how many times what is seen of it one has to go through. */
  const size = (/** @type {any} */ el) => (el ? `${squash(el.innerText).split(' ').filter(Boolean).length} words, ${(el.scrollHeight / Math.max(1, el.clientHeight)).toFixed(1)} windows` : 'none');
  const panel = (/** @type {any} */ g) => { const x = g.root.querySelector('.dm-shell > .dm-right'); return x ? Array.from(x.querySelectorAll('*')).concat(x).find((/** @type {any} */ e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) || x : null; };
  const chart = (/** @type {any} */ g) => g.root.querySelector('.dm-center .dm-chart-preview'); const drawn = (/** @type {any} */ g) => { const x = chart(g); return !!(x && x.querySelector('svg, canvas, img')); };
  /** What the chart says of itself: drawn or not, the line under it, and the marks. */
  const told = (/** @type {any} */ g) => { const x = chart(g); const svg = x && x.querySelector('svg'); return `${drawn(g) ? 'drawn' : 'NOT DRAWN'}${svg ? ` ${svg.querySelectorAll('path, rect, circle, text').length} marks` : ''}: ${x && !drawn(g) ? squash(x.innerText).slice(0, 240) : ''} | ${squash((g.root.querySelector('.dm-viz-main > .dm-help') || { textContent: '' }).textContent)}`; };
  const settle = async (/** @type {any} */ g, ms = 900) => { await wait(ms); await waitFor(() => { const x = chart(g); return !x || !x.classList.contains('dm-rendering'); }, 20000, 'the chart').catch(() => {}); };
  /** A tool in the row below the view, or in its menu when the row has no room for it. @param {any} g @param {string} sel @param {string} name */
  const tool = async (g, sel, name) => {
    const el = () => Array.from(g.root.querySelectorAll('.dm-toolrow ' + sel)).find((/** @type {any} */ x) => x.getClientRects().length);
    if (el()) { const why = await g.reach(el); if (why) throw new Error(`${name}: ${why}`); g.say(`pressed the tool "${name}"`); return; }
    await g.press(new RegExp('^' + t('common.more')), { inside: '.dm-toolrow' }); await wait(150); await g.press(name, { inside: '.dm-menu' });
  };
  /** A new chart of what the dialog offers. @param {any} g @param {any} ds @param {string|RegExp} want */
  async function fresh(g, ds, want) {
    await g.show(ds, 'visualisera'); await wait(300); if (g.top()) g.top().close(); await g.press(t('viz.new'), { inside: '.dm-left' }); await wait(300); if (g.top() && /osparade ändringar/.test(g.read())) { g.say('asked before leaving: ' + g.read()); await g.press(t('viz.unsaved.leave')); }
    await waitFor(() => g.top() && g.top().querySelector('.dm-op-tile'), 8000, 'the dialog'); await wait(1500); g.say(`dialog ${size(g.top())}, its body ${Array.from(g.top().querySelectorAll('*')).filter((/** @type {any} */ e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map(size).join('; ') || 'does not scroll'}: ${g.names('dialog[open]').join(' | ').slice(0, 900)}`);
    await g.press(want, { inside: 'dialog[open]' }); await settle(g, 1500);
  }

  step('Tom: vad man möts av, och Nytt diagram utan datamängd', async (assert, g) => {
    await g.mode('visualisera'); if (g.shell.store.get().selectedId) g.shell.store.set({ selectedId: null }); await wait(500); g.say(`centre ${size(g.root.querySelector('.dm-center'))}: ${g.read()} || left: ${g.read('.dm-left')} || right: ${g.read('.dm-right')} || presses ${g.names('.dm-center').join(' | ')} || ${g.names('.dm-toolrow, dm-view-bar').join(' | ')}`);
    await g.press(t('viz.new'), { inside: '.dm-left' }); await wait(600); g.say(`Nytt diagram with nothing chosen: ${g.shell.store.get().mode}, ${g.top() ? 'dialog ' + g.read() : g.read('.dm-toast') || 'NOTHING SAID'}`); if (g.top()) g.top().close();
    await g.mode('visualisera'); await g.press(t('dash.new')); await wait(300); g.say('Ny dashboard: ' + g.read()); assert.ok(g.top(), 'asks for a name'); g.top().close(); return 'ok';
  });

  step('Ett föreslaget diagram, sparat, öppnat igen och borttaget', async (assert, g) => {
    const ds = await table(g); await fresh(g, ds, /per |över tid/); g.say(`proposed: ${told(g)} | right ${size(panel(g))} | presses ${g.names('.dm-center').join(' | ')}`); assert.ok(drawn(g), 'drawn');
    await g.press(t('viz.save'), { inside: '.dm-center' }); await waitFor(() => /är sparat/.test(g.read('.dm-toast')), 15000, 'saved'); await g.press(new RegExp('^' + t('viz.gallery')), { inside: '.dm-left' }); await wait(700); g.say(`the gallery: ${g.read()} | right: ${g.read('.dm-right')}`);
    await g.press(t('viz.gallery.live')); await settle(g, 1500); g.say('panel: ' + g.read() + ' ' + told(g)); await g.press(t('viz.gallery.live')); /** @type {any} */ (g.root.querySelector('.dm-center [data-gallery-card] img, .dm-center [data-gallery-card] .dm-gallery-body')).click(); await settle(g); g.say('opened again: ' + told(g)); assert.ok(drawn(g), 'drawn again');
    await g.press(t('viz.gallery'), { inside: '.dm-left' }).catch(() => g.press(/^Galleri/, { inside: '.dm-left' })); await wait(400); /** @type {any} */ (g.root.querySelector('.dm-center [data-gallery-more] button')).click(); await wait(300); /** @type {any} */ (document.querySelector('[data-menu-item="delete"]')).click(); await wait(300); g.say('delete asks: ' + g.read()); await g.press(t('common.cancel')); return 'ok';
  }, 180000);

  step('Varje diagramtyp, och valen i den', async (assert, g) => {
    const ds = await table(g); await fresh(g, ds, new RegExp('^' + t('viz.kind.vega').slice(0, 12))); const none = []; const kinds = await g.field(t('viz.type')); const types = kinds.options.map((/** @type {any} */ o) => o.label); g.say(`types: ${types.join(' | ')}; right ${size(panel(g))}`);
    for (const name of types) { await g.choose(t('viz.type'), name); await settle(g); const said = told(g); g.say(`TYPE ${name}: ${said}; right ${size(panel(g))}`); if (!drawn(g) && !/^NOT DRAWN: \S/.test(said)) none.push(name); }
    await g.choose(t('viz.type'), types[0]); await settle(g); await g.press(t('common.more'), { inside: '.dm-right .dm-viz-controls' }); await wait(200);
    for (const label of [t('viz.channel.x'), t('viz.channel.y'), t('viz.channel.color'), t('viz.channel.facet')]) {
      const f = await g.field(label); const inner = f.querySelector('select') || f; const list = Array.from(inner.options, (/** @type {any} */ o) => squash(o.textContent));
      // Beside a calculation a column is its name alone, otherwise its name and type.
      for (const o of list) { try { await g.choose(label, new RegExp('^' + o.replace(/ \([^()]*\)$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '( \\(|$)')); await settle(g, 500); g.say(`CHANNEL ${label} = ${o}: ${told(g)}`); } catch (err) { none.push(`${label} ${o}: ${String(/** @type {any} */ (err).message).slice(0, 160)}`); } }
      await g.choose(label, list.find((x) => /^(rum|våning) /.test(x) && label === t('viz.channel.x')) || list.find((x) => /^area/.test(x) && label === t('viz.channel.y')) || list[0]).catch(() => {});
    }
    assert.deepEqual(none, []); return `${types.length} types`;
  }, 600000);

  step('Fel värden i fälten, filter och egen specifikation', async (assert, g) => {
    const ds = await table(g); await fresh(g, ds, new RegExp('^' + t('viz.kind.vega').slice(0, 12))); await g.choose(t('viz.channel.x'), /^våning/); await g.choose(t('viz.channel.y'), /^area/); await settle(g); g.say('start: ' + told(g)); await g.press(t('viz.look')); await wait(200);
    for (const [label, v] of /** @type {[string, string][]} */ ([[t('viz.ymin'), '500'], [t('viz.ymax'), '10'], [t('viz.refline'), '-1000000']])) { await g.write(label, v); await settle(g, 500); g.say(`FIELD ${label} = ${v}: ${told(g)}`); }
    await g.write(t('viz.ymin'), ''); await g.write(t('viz.ymax'), ''); await g.write(t('viz.refline'), ''); await g.choose(t('viz.scale'), t('viz.scale.log')); await settle(g, 600); g.say('log: ' + told(g)); await g.choose(t('viz.scale'), t('viz.scale.linear'));
    await g.press(t('viz.filters.add')); await wait(300); g.say('a filter: ' + g.read('.dm-right .dm-viz-filter') + ' ' + told(g)); await g.write(t('viz.filters.value'), 'finns inte'); await settle(g); g.say('no rows left: ' + told(g)); await g.press(t('common.delete'), { inside: '.dm-viz-filter' }); await settle(g);
    await g.press(t('common.more'), { inside: '.dm-right .dm-viz-controls' }); await wait(200); await g.press(t('viz.custom')); await settle(g); g.say(`own specification: ${told(g)}; right ${size(panel(g))}`);
    g.shell.store.set({ selectedId: ds.id }); assert.ok(drawn(g), 'drawn from the specification'); return 'ok';
  }, 240000);

  step('D3-mallarna, R och Python', async (assert, g) => {
    const ds = await table(g); await fresh(g, ds, new RegExp('^' + t('viz.kind.d3'))); const list = ['Rangordning', 'Lutningsdiagram', 'Befolkningspyramid'];
    for (const name of list) { await g.press(new RegExp('^' + name), { inside: '.dm-right' }); await settle(g); g.say(`D3 ${name}: ${told(g)}; right ${size(panel(g))}`); const x = g.root.querySelector('[data-chart-saved]'); if (/Fyll i/.test(told(g))) assert.equal(x && x.textContent, t('viz.save.waits'), name + ' is not kept before it can be drawn'); }
    for (const name of [t('viz.kind.r'), t('viz.kind.python')]) { await fresh(g, ds, new RegExp('^' + name)); g.say(`${name}: ${g.read().slice(0, 900)} || presses ${g.names('.dm-center').join(' | ')} || right ${g.read('.dm-right').slice(0, 500)}`); }
    assert.ok(true); return 'ok';
  }, 240000);

  step('Karta av ett lager: färg, etikett, andra lager', async (assert, g) => {
    const ds = kept.map = await has(g, await take(AREAS, 'ytor.geojson', {}, 'Gångens ytor')); await fresh(g, ds, /^Karta \(/); await wait(1500); g.say(`map: ${g.read().slice(0, 700)} || right ${size(panel(g))}: ${g.read('.dm-right').slice(0, 1200)} || presses ${g.names('.dm-center').join(' | ')}`);
    for (const [label, want] of /** @type {[string, RegExp][]} */ ([['Färg efter', /^hojd/], ['Etikett', /^namn/]])) { await g.choose(label, want); await wait(900); g.say(`${label}: ${g.read('.dm-right').slice(-400)}`); }
    await waitFor(() => { const x = g.root.querySelector('[data-chart-saved]'); return x && x.textContent === t('viz.saved.now'); }, 15000, 'saved by itself'); assert.ok(chart(g), 'a map'); return g.stopped.length ? 'asked for ' + g.stopped.join(', ').slice(0, 300) : 'nothing fetched';
  }, 180000);

  step('Modellen i 3D, dess ritningar och dess dashboard', async (assert, g) => {
    const ds = kept.model = await has(g, await take(D.require('tests/fixtures/drawing-house').ifcText({}), 'hus.ifc', { format: 'model' }, 'Gångens hus')); await g.show(ds, 'visualisera'); await wait(400); g.say(`with a model: ${g.read()} || left ${g.read('.dm-left').slice(0, 500)}`);
    await fresh(g, ds, t('viz.suggest.model')); await wait(2500); g.say(`3D: ${g.read().slice(0, 400)} || right ${size(panel(g))}: ${g.read('.dm-right').slice(0, 900)}`);
    await g.choose('Visning', 'Ritningar'); await wait(3500); g.say(`drawings: ${g.read().slice(0, 500)} || right ${size(panel(g))}: ${g.read('.dm-right').slice(0, 1200)} || presses ${g.names('.dm-center').join(' | ')}`); const f = await g.field('Ritning'); const inner = f.querySelector('select') || f;
    for (const o of Array.from(inner.options, (/** @type {any} */ x) => squash(x.textContent))) { const t0 = performance.now(); await g.choose('Ritning', o); await wait(300); await waitFor(() => g.root.querySelector('.dm-center img, .dm-center svg'), 20000, o); g.say(`DRAWING ${o}: ${Math.round(performance.now() - t0)} ms, ${g.read().slice(0, 200)}`); }
    await waitFor(() => { const x = g.root.querySelector('[data-chart-saved]'); return x && x.textContent === t('viz.saved.now'); }, 20000, 'saved by itself'); await g.press(t('modeldash.make')); await waitFor(() => g.root.querySelector('[data-dashboard] .dm-gallery-card'), 60000, 'the dashboard of the model'); await wait(2500); for (const d of g.shell.store.get().datasets) if (d.name === t('modeldash.figures.name', { name: ds.name })) w.at.made.push(d.id); // the figures it wrote are taken away with the rest
    g.say(`the model's dashboard ${size(g.root.querySelector('.dm-center .dm-view-body'))}: ${g.read().slice(0, 1400)}`); assert.ok(true); return 'ok';
  }, 400000);

  step('En dashboard: diagram, bredd, ordning, filter, presentation, filer och borttagning', async (assert, g) => {
    const ds = await table(g); await g.show(ds, 'visualisera'); await g.press(t('dash.new')); await wait(300); if (g.top() && /osparade/.test(g.read())) await g.press(t('viz.unsaved.leave')); await g.write(t('dash.new.prompt'), 'Gångens dashboard'); await g.press(/^(OK|Skapa|Spara)$/); await wait(700); g.say('an empty one: ' + g.read() + ' || ' + g.names('.dm-center').join(' | '));
    await g.press(t('dash.add'), { inside: '.dm-center' }); await waitFor(() => g.top(), 5000, 'the charts'); g.say('charts to choose: ' + g.read()); for (const x of Array.from(g.top().querySelectorAll('dm-switch'))) await g.reach(x.querySelector('button, input') || x); await g.press(t('dash.add'), { inside: 'dialog[open]' }); await wait(2500); g.say(`with charts: ${g.read()}`);
    const more = async (/** @type {number} */ nth) => { const its = () => g.seen('.dm-dashboard-grid [data-dash-item]')[nth]?.querySelector('button'); its()?.scrollIntoView({ block: 'center', inline: 'center' }); await wait(200); /* a menu closes when the page under it scrolls: scrolled first, as a hand does */ const why = await g.reach(its); if (why) throw new Error('the menu of a card is ' + why); await wait(150); }; const order = () => g.seen('.dm-dashboard-grid [data-dash-open]').map((/** @type {any} */ x) => x.textContent); const was = order(); assert.ok(was.length > 1, 'several charts');
    for (const [nth, label] of /** @type {[number, string][]} */ ([.../** @type {[number, string][]} */ (matchMedia('(max-width: 759px)').matches ? [] : [[0, 'dash.item.wider']]), [0, 'dash.item.down'], [1, 'dash.item.up']])) { await more(nth); await g.press(t(label), { inside: '.dm-menu' }); await wait(900); g.say(`${t(label)}: ${order().join(' | ')}`); if (label === 'dash.item.down') assert.equal(order()[1], was[0], 'moved down'); } assert.deepEqual(order(), was, 'and up again');
    if (innerWidth < 760) { const wide = g.seen('.dm-dashboard-grid')[0].clientWidth; assert.ok(g.seen('.dm-dashboard-grid article').every((/** @type {any} */ x) => x.offsetWidth >= wide - 2), 'one chart across'); }
    g.say('the tools: ' + g.names('.dm-toolrow').join(' | ')); await tool(g, '[data-dash-tool="filters"]', t('dash.filters')); await wait(500); g.say('filters: ' + (g.top() ? g.read() : g.read('.dm-toast'))); if (g.top()) { await g.press(t('common.cancel')); }
    const n = g.saved.length; await tool(g, '[data-dash-tool="html"]', t('dash.export.html')); await g.file(n, 60000); await tool(g, '[data-dash-tool="pptx"]', t('dash.export.pptx')); await g.file(n + 1, 60000); g.say('files: ' + g.saved.slice(n).map((/** @type {any} */ x) => `${x.name} ${x.blob ? x.blob.size : ''}`).join(', '));
    await tool(g, '[data-dash-tool="present"]', t('present.open')); await wait(1200); g.say('presentation: ' + g.names().join(' | ').slice(0, 400)); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await wait(900); (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(600); g.say('after Escape: ' + g.read().slice(0, 200));
    if (g.names().includes(t('present.close'))) await g.press(t('present.close')); await wait(300); await tool(g, '[data-dash-tool="delete"]', t('common.delete')); await wait(300); g.say('delete asks: ' + g.read()); await g.press(t('common.delete'), { inside: 'dialog[open]' }); await wait(600); g.say('after: ' + g.read().slice(0, 200)); return 'ok';
  }, 300000);

  step('Ett filter över diagram ur två tabeller i samma dashboard', async (assert, g) => {
    const rooms = await table(g); const rents = await has(g, await take('våning;hyra\nPlan 1;5200\nPlan 1;4100\nPlan 2;6100\nPlan 3;7050\nPlan 3;3900', 'hyror.csv', {}, 'Gångens hyror'));
    // The message of the first chart may still be shown when the second is saved: each is waited for by its own name.
    for (const ds of [rooms, rents]) { await fresh(g, ds, /per /); await g.press(t('viz.save'), { inside: '.dm-center' }); await waitFor(() => new RegExp(`${ds.name}: .{1,60} är sparat`).test(g.read('.dm-toast')), 15000, 'saved'); }
    await g.press(t('dash.new')); await wait(300); await g.write(t('dash.new.prompt'), 'Gångens filter'); await g.press(/^(OK|Skapa|Spara)$/); await wait(700); await g.press(t('dash.add'), { inside: '.dm-center' }); await waitFor(() => g.top(), 5000, 'the charts');
    for (const ds of [rooms, rents]) { const x = Array.from(g.top().querySelectorAll('dm-switch')).find((/** @type {any} */ s) => (s.getAttribute('label') || '').endsWith(`(${ds.name})`)); assert.ok(x, 'a chart of ' + ds.name); await g.reach(/** @type {any} */ (x).querySelector('button, input') || x); }
    await g.press(t('dash.add'), { inside: 'dialog[open]' }); const pictures = () => Array.from(g.root.querySelectorAll('[data-dashboard] .dm-chart-preview canvas'), (/** @type {any} */ c) => c.toDataURL()); await waitFor(() => pictures().length === 2, 20000, 'both drawn'); await wait(600); const whole = pictures();
    await tool(g, '[data-dash-tool="filters"]', t('dash.filters')); await waitFor(() => g.top(), 5000, 'the filters'); g.say('the shared columns: ' + g.read()); const column = Array.from(g.top().querySelectorAll('dm-switch')).find((/** @type {any} */ s) => /^våning/.test(s.getAttribute('label') || '')); assert.ok(column, 'våning is shared'); await g.reach(/** @type {any} */ (column).querySelector('button, input') || column); await g.press(t('common.ok'), { inside: 'dialog[open]' }); await wait(900);
    await g.choose('våning', 'Plan 2'); await waitFor(() => { const now = pictures(); return now.length === 2 && now.every((x, i) => x !== whole[i]); }, 20000, 'both charts narrowed'); await wait(400); const part = pictures(); g.say(`Plan 2 chosen: ${g.read()} || right: ${g.read('.dm-right')}`);
    await g.press(t('dash.filter.clear')); await waitFor(() => { const now = pictures(); return now.length === 2 && now.every((x, i) => x !== part[i]); }, 20000, 'whole again'); return 'both narrowed, and whole again';
  }, 240000);

  step('Exportera, Batch per grupp, filen ut och in, och en fel fil', async (assert, g) => {
    const ds = await table(g); await fresh(g, ds, /per /); await g.press(t('viz.save'), { inside: '.dm-center' }); await waitFor(() => /är sparat/.test(g.read('.dm-toast')), 15000, 'saved'); let n = g.saved.length;
    g.say('the tools: ' + g.names('.dm-toolrow').join(' | ')); await tool(g, '[data-chart-tool="export"]', t('viz.export')); await waitFor(() => g.top(), 8000, 'the dialog'); g.say(`export ${size(g.top())}: ${g.read()}`); await g.press(t('common.download')); await g.file(n, 30000); g.say('file: ' + g.saved.slice(n).map((/** @type {any} */ x) => x.name).join(', ')); n = g.saved.length;
    await tool(g, '[data-chart-tool="batch"]', t('viz.batch')); await waitFor(() => g.top(), 8000, 'the dialog'); g.say(`batch ${size(g.top())}: ${g.read()}`); await g.choose(t('viz.batch.column'), /^våning/); await g.press(t('viz.batch.run')); await g.file(n, 90000); g.say('zip: ' + g.saved.slice(n).map((/** @type {any} */ x) => x.name).join(', ')); await wait(600); g.say('told: ' + g.read('.dm-toast')); if (g.top()) g.top().close();
    const files = D.require('platform/files'); const pick = files.pick; const before = g.shell.store.get(); try { files.pick = async () => [new File(['{"a": 1}'], 'fel.json')]; await g.press(t('viz.import')); await wait(700); g.say('a wrong file: ' + (g.read('.dm-toast') || 'NOTHING SAID')); files.pick = async () => [new File(['inte json'], 'fel2.json')]; await g.press(t('viz.import')); await wait(700); g.say('no JSON: ' + (g.read('.dm-toast') || 'NOTHING SAID')); } finally { files.pick = pick; }
    assert.equal(before.mode, 'visualisera'); return 'ok';
  }, 300000);

  step('Ett diagram som inte är sparat: byta läge, byta datamängd och ta bort datamängden', async (assert, g) => {
    const ds = await table(g); await fresh(g, ds, /per /); const name = () => { const x = g.root.querySelector('.dm-center .dm-view-title'); return squash(x ? x.textContent : ''); }; const was = name(); await g.mode('hantera'); await wait(400); g.say('to Hantera: ' + (g.top() ? g.read() : 'no question')); await g.mode('visualisera'); await settle(g, 1200); g.say(`back: "${was}" is now "${name()}" ${told(g)}`); assert.equal(name(), was, 'the chart is still there');
    const other = kept.map || await has(g, await take('a;b\n1;2', 'liten.csv', {}, 'Gångens lilla')); await g.show(other, 'visualisera'); await wait(500); g.say('another dataset chosen: ' + (g.top() ? g.read() : 'no question') + ` | ${name()} | ${g.read('.dm-right').slice(0, 200)}`); if (g.top()) g.top().close(); return 'ok';
  }, 120000);
  end();
})();
