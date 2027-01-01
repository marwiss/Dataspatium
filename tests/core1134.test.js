// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of core 1.134.0: a wall built up in parts and taken back to layers (P-2643). What the core refuses and notes in the app's words, and in Rita a wall opened for itself and
 * built up: how many objects it makes is told before the approval, and with Python it is approved, undone in one step, built up again, refuses a window and is taken back. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string|(() => string)} */ label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + (typeof label === 'function' ? label() : label)); await wait(60); } }
  const python = async () => new URLSearchParams(location.search).get('python') === '1' || !!(await D.require('engines/python/catalog').cachedRuntime());
  const OURS = /layers_to_parts|parts_to_layers|is built up|keeps its|taken? (?:it )?back|\blose\b|GlobalId, openings|\{\w+\}/;

  test('core 1.134.0: what it refuses and notes of a wall built up is said in the app\'s words, with the way back', async (assert) => {
    await ready(['ai']); const { t } = D.require('ui/i18n'); const { wordsOf } = D.require('ai/core-words'); const wall = "#30 'YV'";
    const back = 'take it back to layers with parts_to_layers, change it, and build it up again with layers_to_parts';
    assert.equal(wordsOf(`wall ${wall} is built up in parts, so the studs stand round its openings as they are: ${back}`), t('core.err.built.opening', { wall }));
    assert.equal(wordsOf(`wall ${wall} is built up in parts, so its form is theirs: ${back}`), t('core.err.built', { wall }));
    assert.equal(wordsOf(`wall ${wall} is built up in parts already`), t('core.err.built.already', { wall }));
    for (const key of ['core.err.built.opening', 'core.err.built', 'core.err.built.recipe']) assert.ok(t(key, { wall }).includes(t('model.edit.layerparts.back')) && t(key, { wall }).includes(t('model.edit.layerparts.go')), key + ' names the way back by its buttons');
    const lost = wordsOf("the layers cannot say this of the parts, so it would be lost: #90 'Kortling', which is of none of the wall's layers; the material of #91 'Regel'; and 3 more. Give lose true when it may be");
    assert.equal(lost, t('core.err.built.lost', { lost: [t('core.lost.apart', { element: "#90 'Kortling'" }), t('core.lost.material', { element: "#91 'Regel'" }), t('core.lost.more', { n: '3' })].join('; ') })); assert.ok(!OURS.test(lost), lost);
  });

  test('core 1.134.0: the number of objects follows the step and is told only of what the form made', async (assert) => {
    await ready(['ai']); const parts = D.require('data/layer-parts'); const op = (/** @type {number} */ id) => ({ ids: [id], layers: [{ layer: 1, as: 'solid' }] });
    parts.remember(op(901), 21); parts.remember(op(902), 4); const as = (/** @type {number} */ id) => Object.assign({ tool: 'layers_to_parts' }, op(id));
    assert.deepEqual([parts.remembered([as(901), { tool: 'set_properties', ids: [1] }, as(902)]), parts.remembered([{ tool: 'set_properties', ids: [1] }]), parts.remembered([as(901), as(903)])], [25, null, null], 'the sum; none; and none when one of them is the AI\'s own');
  });

  test('core 1.134.0 in Rita: a wall is built up from its own view, undone in one step, refuses a window and is taken back (P-2643)', async (assert) => {
    await ready(['ai', 'model-new', 'bearbeta', 'step']); const datasets = D.require('data/datasets'); const { t, formatNumber } = D.require('ui/i18n'); const { whole, wall: guid } = D.require('tests/fixtures/built-up-wall');
    const wallId = Number(new RegExp(`#(\\d+)=IFCWALL\\('${guid.replace(/\$/g, '\\$')}'`).exec(whole)?.[1]); let id = /** @type {string|null} */ (null); const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel));
    const bytes = async () => (await D.require('data/model').original(id)).bytes; const text = async () => new TextDecoder().decode(await bytes()); let n = 0; const facts = async () => { const file = await text(); return D.require('data/ifc-step').shape('core1134-' + n++, async () => new TextEncoder().encode(file), wallId); };
    const strip = () => q('[data-model-waits]:not([hidden])'); const said = () => (strip() ? strip().textContent.replace(/\s+/g, ' ') : 'no strip') + ' // ' + Array.from(document.querySelectorAll('.dm-toast')).map((x) => x.textContent).join(' | ') + ' // ' + (q('.dm-right') || { textContent: '' }).textContent.slice(0, 600);
    const form = (/** @type {string} */ key) => q(`[data-model-tools-form="layerparts.${key}"]`);
    const tool = async () => { await waitFor(() => q('[data-object-tools]') && q('[data-object-tools]').items().some((/** @type {any} */ x) => x.id === 'layerparts'), 60000, 'Bygg upp i delar in the wall\'s own view'); q('[data-object-tools]').items().find((/** @type {any} */ x) => x.id === 'layerparts').onSelect(); };
    /** What waits, tried and approved at the view. */
    const approve = async () => {
      const was = await text(); const button = () => { const b = strip() && strip().querySelector('[data-model-waits-approve] button'); return b && !b.disabled && !b.closest('[loading]') ? b : null; };
      for (let i = 0; i < 2; i++) { (await waitFor(button, 280000, said)).click(); await wait(400); await waitFor(async () => button() || !strip() || (await text()) !== was, 280000, said); if (!strip() || (await text()) !== was) break; }
      await waitFor(async () => (await text()) !== was, 280000, said); await waitFor(() => !strip(), 20000, said);
    };
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const ds = await D.require('io/import').run(new File([whole], 'vagg.ifc'), { format: 'model' }, null, 'Väggen'); id = ds.id;
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'in the store'); const before = await text(); const first = await facts(); assert.ok(!first.keptForm);
      shell.store.set({ openElement: { datasetId: id, id: wallId, ids: [wallId] } }); shell.activate('rita'); await waitFor(() => q('[data-model-frame] .dm-model-host canvas'), 60000, 'the model drawn');
      (await waitFor(() => q('[data-model-open-object]'), 30000, 'Öppna för sig')).querySelector('button').click(); await tool();
      const material = await waitFor(() => form('material'), 30000, 'the rules of the layers'); const field = material.matches('input') ? material : material.querySelector('input'); field.value = 'C24'; field.dispatchEvent(new Event('input', { bubbles: true })); field.dispatchEvent(new Event('change', { bubbles: true }));
      const told = Number((/\d+/.exec(form('count').textContent) || [])[0]); assert.ok(told > 10, form('count').textContent); const go = form('go'); (go.querySelector('button') || go).click();
      // Before anything is approved, the strip at the view tells how many objects it makes.
      await waitFor(strip, 20000, said); assert.ok(strip().textContent.includes(t('rita.strip.parts', { n: formatNumber(told) })), said()); assert.equal(await text(), before, 'nothing made yet');
      if (!(await python())) return 'skipped after the count: Python components not cached (open the page with ?python=1)';
      await approve(); const up = await facts(); assert.ok(up.keptForm, 'built up'); assert.equal(up.parts.length, told, 'as many as was told'); assert.ok((await text()).includes(`'${guid}'`));
      // One step back is the wall as it was, to the letter.
      const recipes = D.require('data/recipes'); assert.ok(recipes.canUndo(id)); const undo = Array.from(root.querySelectorAll('button')).find((b) => /** @type {any} */ (b).getClientRects().length && !b.disabled && [b.getAttribute('aria-label'), b.textContent.trim()].includes(t('model.edit.undo')));
      if (undo) undo.click(); else { console.log('DATASPATIUM-LOG: core1134: no Ångra to press in this view'); await recipes.undo(id); }
      await waitFor(async () => (await text()) === before, 30000, said); assert.ok(!(await facts()).keptForm, 'one body again, in one step');
      // Built up again, by the core's own step; and what it then refuses.
      const w = D.require('ai/write-tools'); const io = D.require('data/ifc-ops'); const words = D.require('ai/core-words');
      const run = (/** @type {any[]} */ list) => { const cs = w.create('uppbyggd-' + n++); for (const [name, args] of list) { const out = w.call(cs, name, args); assert.ok(out.ok, name + ': ' + (out.error || '')); } return io.previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); };
      const built = await recipes.redo(id).then(() => text()); assert.ok(built !== before);
      let no = ''; try { await run([['create_opening', { wall_id: guid, offset: 3, width: 0.6, height: 0.6, sill: 1.2, fill: 'window' }]]); } catch (err) { no = words.refusalOf(err); }
      assert.ok(no.includes(t('model.edit.layerparts.back')) && !OURS.test(no), 'a window is refused with the way back: ' + (no || 'not refused'));
      const free = await run([['set_properties', { ids: [guid], pset: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI 60' }] }], ['set_attributes', { items: [{ id: guid, description: 'Söder' }] }]]); assert.equal(free.report.errors || 0, 0, JSON.stringify(free.report.findings)); assert.ok(new TextDecoder().decode(free.bytes).includes('EI 60'), 'what is no form may be changed');
      // Back to layers, a window moved in, and built up as it was, all in one change set (core 1.175.0, P-3293).
      const window = ['create_opening', { wall_id: guid, offset: 3, width: 0.6, height: 0.6, sill: 1.2, fill: 'window' }]; const asItWas = ['layers_to_parts', { ids: [guid], layers: null }]; const more = await run([['parts_to_layers', { ids: [guid], lose: null }], window, asItWas]); assert.equal(more.report.errors || 0, 0, JSON.stringify(more.report.findings));
      const studs = (/** @type {string} */ file) => (file.match(/=IFCMEMBER\(/g) || []).length; const then = new TextDecoder().decode(more.bytes); assert.ok(studs(then) > studs(await text()), `studs round the new window too: ${studs(await text())} before, ${studs(then)} with it`);
      no = ''; try { await run([asItWas]); } catch (err) { no = words.refusalOf(err); } assert.ok(no && !OURS.test(no) && !/layers may be/.test(no), 'built up already: ' + (no || 'not refused'));
      // Back to layers from the same tool: the same body and openings.
      // A step taken back or forward lets go of what was chosen: the wall is chosen again, as a person does.
      const up1 = q('[data-object-bar]:not([hidden]) [data-object-up] button'); if (up1) up1.click(); await waitFor(() => !q('[data-object-bar]:not([hidden])'), 20000, () => 'the whole model; ' + said());
      // The view reads what is asked for as it is drawn: Rita is entered anew, as a link to the wall does it.
      await shell.activate('hantera'); shell.store.set({ openElement: { datasetId: id, id: wallId, ids: [wallId] } }); await shell.activate('rita'); (await waitFor(() => q('[data-model-open-object]'), 60000, () => 'Öppna för sig again; ' + said())).querySelector('button').click();
      await waitFor(async () => { if (form('back')) return true; await tool(); await wait(500); return !!form('back'); }, 60000, () => 'Tillbaka till skikt; ' + said()); const b = form('back'); (b.querySelector('button') || b).click(); await waitFor(strip, 20000, said); await approve();
      const last = await facts(); assert.ok(!last.keptForm && !(last.parts || []).length, 'one body'); assert.deepEqual([last.wallOpenings, last.layerRows], [first.wallOpenings, first.layerRows], 'its openings and layers');
      const volume = async (/** @type {string} */ file) => { const got = await D.require('engines/ifc').bodies(new TextEncoder().encode(file), ['IFCWALL']); D.require('engines/ifc').release(); return got.map((/** @type {any} */ x) => { let v = 0; const p = (/** @type {number} */ i) => [x.pos[i * 3], x.pos[i * 3 + 1], x.pos[i * 3 + 2]]; for (let i = 0; i < x.ix.length; i += 3) { const [a, c, d] = [p(x.ix[i]), p(x.ix[i + 1]), p(x.ix[i + 2])]; v += (a[0] * (c[1] * d[2] - c[2] * d[1]) - a[1] * (c[0] * d[2] - c[2] * d[0]) + a[2] * (c[0] * d[1] - c[1] * d[0])) / 6; } return Math.round(v * 1e5) / 1e5; }); };
      assert.deepEqual(await volume(await text()), await volume(before), 'its volume');
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); if (id) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 900000);
})();
