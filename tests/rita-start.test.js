// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Rita's first page, Vad vill du rita? (P-2391, ui/bearbeta/draw-start): the way from it to a wall drawn on empty paper, with a
 * mouse and with a finger, by the pointer's own events where they would be; a house, a map and a detailed plan begun with one press; the
 * page when a table is chosen, or a plan on a PDF page, which a model is made of; and the words on the buttons Lägg till and Ändra. Own test data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const { t } = D.require('ui/base');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

  /** The app on the page in Rita; what is made is removed afterwards. @param {any} assert @param {(app: any) => Promise<any>} fn */
  async function inRita(assert, fn) {
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    const before = new Set((await datasets.list()).map((x) => x.id));
    try {
      history.replaceState(null, '', location.pathname + location.search + '#/rita');
      const shell = await D.require('app').start(root); await D.ensure(['bearbeta']);
      const { waitFor } = D.require('tests/pointer').hands(root, assert);
      const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel));
      const chosen = () => shell.store.get().datasets.find((/** @type {any} */ x) => x.id === shell.store.get().selectedId);
      // Nothing is chosen, whatever the app chose at the start.
      const empty = async () => { shell.store.set({ selectedId: null }); shell.activate('rita'); await waitFor(() => q('[data-draw-start]') && !q('[data-rita-none]'), 20000, 'the question'); };
      await empty();
      const plan = () => { const el = q('[data-model-plan] .dm-model-plan-map'); return el && el.getClientRects().length && el._dmStorey && el.querySelector('canvas') ? el : null; };
      return await fn({ root, shell, waitFor, q, chosen, empty, plan });
    } finally {
      for (const x of await datasets.list()) if (!before.has(x.id)) await datasets.remove(x.id).catch(() => {});
      root.remove(); D.require('viz/model-draw').clearCache(); history.replaceState(null, '', location.pathname + location.search);
    }
  }

  /** A pointer of a kind, pressed where something is on the screen. @param {'mouse'|'touch'} kind @param {any} assert */
  function pointer(kind, assert) {
    let id = 60; let last = 0;
    const at = async (/** @type {number} */ x, /** @type {number} */ y, /** @type {Element} */ inside) => {
      // Never within a double press of the one before.
      await wait(Math.max(0, 360 - (performance.now() - last)));
      const el = document.elementFromPoint(x, y); assert.ok(el && (inside.contains(el) || el.contains(inside)), `${Math.round(x)}, ${Math.round(y)} is under ${el && el.className}`);
      const n = kind === 'mouse' ? 1 : id++;
      const send = (/** @type {string} */ type, /** @type {number} */ buttons) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, pointerId: n, pointerType: kind, isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons, clientX: x, clientY: y }));
      if (kind === 'mouse') send('pointermove', 0);
      send('pointerdown', 1); send('pointerup', 0);
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX: x, clientY: y }));
      last = performance.now(); await wait(60);
    };
    /** The middle of a button. @param {any} el */
    const on = async (el) => { const b = el.querySelector('button') || el; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); await at(r.left + r.width / 2, r.top + r.height / 2, b); return b; };
    return { at, on };
  }

  for (const kind of /** @type {Array<'mouse'|'touch'>} */ (['mouse', 'touch'])) {
    test(`rita-start: from the question to a wall on empty paper with ${kind === 'mouse' ? 'a mouse' : 'a finger'} (P-2391)`, async (assert) => inRita(assert, async ({ root, waitFor, q, chosen, plan, shell }) => {
      const hand = pointer(kind, assert);
      assert.equal(q('.dm-center h2').textContent, t('rita.start')); assert.ok(root.querySelectorAll('.dm-center dm-button[variant="primary"]').length <= 1, 'one primary button at most');
      if (matchMedia('(any-pointer: coarse)').matches || innerWidth < 1100) for (const b of root.querySelectorAll('[data-draw-start] button, [data-draw-start] summary')) if (b.getClientRects().length) assert.ok(b.getBoundingClientRect().height >= 43.5, `room for a finger: ${b.textContent} ${b.getBoundingClientRect().height}`);
      await hand.on(q('[data-draw-start-way="paper"]'));
      const el = await waitFor(plan, 60000, 'the paper in 2D');
      assert.equal(shell.store.get().mode, 'rita'); assert.equal(chosen().name, t('rita.start.paper.name')); assert.equal(chosen().source.schema, D.require('data/ifc-new').DEFAULT_SCHEMA);
      const row = () => q('[data-model-plan-empty]'); await waitFor(() => row() && !row().hidden, 5000, 'what to begin with');
      assert.ok(row().textContent.includes(t('model.plan.empty.none')), row().textContent);
      assert.deepEqual(Array.from(row().querySelectorAll('button'), (b) => b.textContent.trim()), [t('model.plan.begin.wall'), t('model.plan.begin.floor')]);
      const view = el._dmStorey; await waitFor(() => el.getAttribute('data-storey-paper'), 5000, 'the squares'); assert.equal(el.getAttribute('data-storey-paper'), '1', 'of a metre');
      await hand.on(q('[data-model-plan-begin="wall"]')); await waitFor(() => view.tool(), 20000, 'Vägg on the plan');
      const spot = (/** @type {number[]} */ p) => { view.map.updateSize(); view.map.renderSync(); const px = view.pixelOf(p); const r = el.getBoundingClientRect(); return [r.left + px[0], r.top + px[1]]; };
      const room = Math.min(el.clientWidth * view.map.getView().getResolution() / 2 - 1, 4); assert.ok(room > 1, 'room for a wall: ' + room);
      for (const p of [[-room / 2, 0], [room / 2, 0]]) { const [x, y] = spot(p); await hand.at(x, y, el); }
      await waitFor(() => row().hidden, 10000, 'the row gone with the wall'); assert.ok(Object.values(view.draftedKinds().counts).some((n) => Number(n) > 0), JSON.stringify(view.draftedKinds()));
      assert.ok(el.getAttribute('data-storey-paper'), 'the squares stay');
      q('[data-model-tools-undo]').click(); await waitFor(() => !row().hidden, 10000, 'the row back when the wall is undone');
      return 'ok';
    }), 180000);
  }

  test('rita-start: Rita ett hus on the first page of Inhämta makes the model and opens Rita with Hus ur mått (P-2396)', async (assert) => inRita(assert, async ({ shell, waitFor, q, chosen }) => {
    shell.store.set({ datasets: [], selectedId: null }); await shell.activate('inhamta');
    const way = await waitFor(() => q('[data-first-way="house"]'), 10000, 'the first page'); assert.ok(!shell.course.isOpen(), 'nothing over it');
    way.click(); assert.ok(q('[data-first-way="house"]').disabled, 'one at a time');
    await waitFor(() => chosen() && chosen().name.startsWith(t('rita.start.house.name')) && q('[data-model-tool="house"]:is([pressed="true"], [data-near-out])'), 60000, 'Hus ur mått');
    assert.equal(shell.store.get().mode, 'rita');
    return 'ok';
  }), 90000);

  test('rita-start: a house, a map and a detailed plan with one press, with the settings under Fler alternativ', async (assert) => inRita(assert, async ({ shell, waitFor, q, chosen, empty }) => {
    // The house: the model with Hus ur mått in hand, and the row with Vägg and Golv out of its way.
    q('[data-draw-start-way="house"]').click(); assert.ok(q('[data-draw-start-way="paper"]').disabled, 'one at a time');
    await waitFor(() => q('[data-model-tools-group="build"]') && chosen() && chosen().name === t('rita.start.house.name'), 60000, 'the house\'s model');
    await waitFor(() => q('[data-model-tool="house"]:is([pressed="true"], [data-near-out])'), 30000, 'Hus ur mått'); assert.equal(shell.store.get().openModelBuild, null, 'taken');
    const words = q('[data-model-tools-group="build"]'); const b = words.querySelector('button');
    assert.equal(b.getAttribute('aria-label'), t('model.edit.group.build')); assert.ok(b.getAttribute('data-tip').startsWith(t('model.edit.group.build')), b.getAttribute('data-tip'));
    if (!words.hasAttribute('icon-only')) assert.equal(b.textContent.trim(), t('model.edit.group.build'), 'the word on the button');

    // The map, of lines, with a name of one's own.
    await empty(); q('[data-draw-start-more] summary').click(); await waitFor(() => q('[data-draw-start-more]').open, 5000, 'Fler alternativ');
    const set = (/** @type {string} */ key, /** @type {string} */ value, /** @type {string} */ type) => { const el = q(`[data-draw-start-field="${key}"]`); el.value = value; el.dispatchEvent(new Event(type)); };
    set('name', 'Stigar i skogen', 'input'); set('geometry', 'line', 'change'); q('[data-draw-start-way="map"]').click();
    await waitFor(() => chosen() && chosen().name === 'Stigar i skogen' && q('.dm-map-view canvas'), 60000, 'the map'); assert.equal(chosen().source.geometry, 'line'); assert.equal(shell.store.get().mode, 'rita');

    // The same name twice gets a number; the plan opens for drawing.
    for (const name of [t('rita.start.plan.name'), t('rita.start.plan.name') + ' 2']) {
      await empty(); assert.equal(q('[data-draw-start-field="name"]').value, '', 'the name before is not the next one\'s');
      q('[data-draw-start-way="plan"]').click(); await waitFor(() => chosen() && chosen().name === name && q('[data-plan-edit-bar]'), 60000, name);
    }

    // What there already is, latest first, and a file.
    await empty(); const items = q('dm-menu-button[data-draw-start-open]').items(); assert.ok(items.some((/** @type {any} */ x) => x.label === 'Stigar i skogen'), JSON.stringify(items.map((/** @type {any} */ x) => x.label)));
    items.find((/** @type {any} */ x) => x.id === 'file').onSelect(); await waitFor(() => shell.store.get().mode === 'inhamta', 10000, 'Inhämta for a file');
    // The whole form is one press away.
    await empty(); q('[data-draw-start-form="newmodel"] button').click(); await waitFor(() => shell.store.get().mode === 'hantera' && q('[data-newmodel-form]'), 20000, 'Ny byggnadsmodell');
    return 'ok';
  }), 240000);

  test('rita-start: Hus ur mått from the palette needs no model chosen: it makes one, as the first page does (P-3186)', async (assert) => inRita(assert, async ({ shell, waitFor, q, chosen }) => {
    const table = await datasets.create({ name: 'Virke', columns: [{ name: 'namn', type: 'text' }], rows: [['a']] }); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === table.id), 5000, 'listed');
    for (const id of [null, table.id]) {
      shell.store.set({ selectedId: id }); shell.activate('bearbeta'); await waitFor(() => shell.store.get().mode === 'bearbeta', 20000, 'Bearbeta'); await wait(300);
      const all = await shell.palette.collect(); const of = (/** @type {string} */ x) => all.find((/** @type {any} */ c) => c.id === 'model-tool:' + x);
      assert.ok(of('house') && !of('house').off && typeof of('house').run === 'function', JSON.stringify(of('house'))); assert.equal(of('wall').off, t('palette.off.model'), 'a wall asks for a model still');
      of('house').run();
      await waitFor(() => chosen() && chosen().kind === 'model' && chosen().name.startsWith(t('rita.start.house.name')) && q('[data-model-tool="house"]:is([pressed="true"], [data-near-out])'), 60000, 'the house with its tool'); assert.equal(shell.store.get().mode, 'rita');
    }
    return 'ok';
  }), 180000);

  test('rita-start: with a table chosen the question stands too, with the way to the table', async (assert) => inRita(assert, async ({ shell, waitFor, q, chosen, plan }) => {
    const table = await datasets.create({ name: 'Bygglov', columns: [{ name: 'namn', type: 'text' }], rows: [['a']] }); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === table.id), 5000, 'listed');
    shell.store.set({ selectedId: table.id }); await waitFor(() => q('[data-rita-none]'), 10000, 'the question');
    assert.equal(q('[data-rita-none] h2').textContent, t('rita.start')); assert.equal(q('[data-rita-none-text]').textContent, t('rita.none', { name: 'Bygglov' })); assert.ok(q('[data-rita-to-bearbeta]').getAttribute('variant') !== 'primary');
    q('[data-draw-start-way="paper"]').click(); await waitFor(plan, 60000, 'the paper'); assert.equal(chosen().name, t('rita.start.paper.name'));
    return 'ok';
  }), 120000);
  test('rita-start: a plan on a PDF page becomes a model with the page underneath, and what Bygg delar finds is in sight', async (assert) => inRita(assert, async ({ shell, waitFor, q, chosen, plan }) => {
    const doc = await D.require('io/import').runFiles([new File([D.require('tests/fixtures/plan-pdf').pdf()], 'Plan.pdf', { type: 'application/pdf' })], { format: 'documents' }, 'Provblad'); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === doc.id), 5000, 'listed');
    shell.store.set({ selectedId: doc.id }); const tile = await waitFor(() => q('[data-draw-start-way="drawing"]'), 10000, 'the way'); assert.equal(tile, q('[data-draw-start-ways], .dm-draw-start-ways').firstElementChild, 'first of the ways'); tile.click();
    await waitFor(plan, 60000, 'the plan'); assert.equal(chosen().name, t('dxf.model.name', { name: 'Provblad' }));
    const laid = await D.require('data/underlays').read(chosen().id); assert.deepEqual(laid.map((/** @type {any} */ x) => [x.dataset, x.kind, x.file, x.page, x.scale]), [[doc.id, 'pdf', 'Plan.pdf', 1, 100]]);
    await waitFor(() => q('[data-plan-underlay-parts]'), 10000, 'Bygg delar, open at once');
    // Bygg delar with the placement's fields open, as they are for a drawing just laid.
    if (!q('[data-plan-underlay-placement]')) (await waitFor(() => q('[data-plan-underlay-place]'), 10000, 'Placering')).click(); await waitFor(() => q('[data-plan-underlay-placement]'), 5000, 'the fields'); q('[data-plan-underlay-parts]').click();
    const body = await waitFor(() => document.querySelector('dialog[open] [data-plan-parts-dialog]'), 60000, 'what the lines become'); const go = Array.from(/** @type {Element} */ (body.closest('dialog')).querySelectorAll('button')).find((b) => b.textContent.trim() === t('model.plan.parts.go')); /** @type {any} */ (go).click();
    const sum = await waitFor(() => q('[data-plan-parts-sum]'), 60000, 'the finds'); assert.equal(sum.getAttribute('data-plan-parts-sum'), '18'); assert.equal(q('[data-plan-underlay-placement]'), null, 'the fields are away');
    await wait(300); const at = q('[data-plan-parts-sum]').getBoundingClientRect(); const add = q('[data-plan-parts-do="add"]').getBoundingClientRect(); const seen = document.elementFromPoint(at.left + 10, at.top + at.height / 2);
    assert.ok(seen && q('[data-plan-parts-sum]').contains(seen), 'the finds are in sight'); assert.ok(add.bottom <= innerHeight, 'and so is the button'); return 'ok';
  }), 240000);
  test('rita-start: a plan on a PDF page, from Bygg delar to an approved building in 3D (?python=1)', async (assert) => {
    let real = false; try { real = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { /* no address */ }
    await D.ensure(['bearbeta', 'engines', 'model-new'], () => true); if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    return inRita(assert, async ({ shell, waitFor, q, plan }) => {
      const doc = await D.require('io/import').runFiles([new File([D.require('tests/fixtures/plan-pdf').pdf()], 'Plan.pdf', { type: 'application/pdf' })], { format: 'documents' }, 'Provblad');
      const model = (await D.require('data/ifc-new').create({ name: 'Provhuset' })).dataset; const storey = model.model.storeys[0].name;
      await D.require('data/underlays').write(model.id, [{ dataset: doc.id, kind: 'pdf', file: 'Plan.pdf', page: 1, storey, origin: [0, 0], scale: 100, rotation: 0, opacity: 0.6, visible: true }]);
      await waitFor(() => shell.store.get().datasets.filter((/** @type {any} */ d) => d.id === doc.id || d.id === model.id).length === 2, 5000, 'listed'); await D.require('data/open-in').open({ store: shell.store, shell }, model.id, { openModelPlan: { datasetId: model.id } }, 'draw');
      await waitFor(plan, 60000, 'the plan'); if (!q('[data-plan-underlay-parts]')) q('[data-plan-underlays-toggle]').click(); (await waitFor(() => q('[data-plan-underlay-parts]'), 10000, 'Bygg delar')).click();
      const body = await waitFor(() => document.querySelector('dialog[open] [data-plan-parts-dialog]'), 60000, 'what the lines become'); /** @type {any} */ (Array.from(/** @type {Element} */ (body.closest('dialog')).querySelectorAll('button')).find((b) => b.textContent.trim() === t('model.plan.parts.go'))).click();
      const stair = await waitFor(() => q('dm-switch[data-plan-parts-group="stair"]'), 60000, 'the finds'); stair.checked = true; stair.dispatchEvent(new Event('change')); (await waitFor(() => q('[data-plan-parts-do="add"]'), 5000, 'Lägg i Ändringar')).click();
      const said = () => { const el = q('[data-model-waits-said]'); return el ? el.getAttribute('data-model-waits-said') + ': ' + el.textContent : 'none'; }; const press = async (/** @type {string} */ label) => { const b = await waitFor(() => { const x = q('[data-model-waits-approve]'); return x && x.textContent.trim() === label && !x.hasAttribute('disabled') && !x.hasAttribute('loading') ? x : null; }, 400000, label + ', ' + said()).catch((/** @type {any} */ err) => { throw new Error(err.message + ' now ' + said()); }); (b.querySelector('button') || b).click(); };
      await press(t('ai.change.preview')); await press(t('ai.change.approve')); await waitFor(() => !q('[data-model-waits-approve]') || /error/.test(said()), 400000, 'approved'); assert.equal(said(), 'none');
      const file = await D.require('data/model').original(model.id); const text = new TextDecoder().decode(file.bytes); const n = (/** @type {string} */ c) => (text.match(new RegExp(`=\\s*${c}\\(`, 'gi')) || []).length;
      assert.deepEqual(['IfcWall', 'IfcDoor', 'IfcWindow', 'IfcColumn', 'IfcStair', 'IfcSpace', 'IfcGridAxis'].map((c) => [c, n(c)]), [['IfcWall', 5], ['IfcDoor', 2], ['IfcWindow', 2], ['IfcColumn', 1], ['IfcStair', 1], ['IfcSpace', 2], ['IfcGridAxis', 5]]);
      q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:3d' } })); await waitFor(() => { const c = q('.dm-center canvas'); return c && c.getClientRects().length && c.width > 100; }, 60000, '3D'); return 'ok';
    });
  }, 900000);

  /** The invented house's set of drawings under a new model by *En våning per sida*, and what opens *Bygg delar* on the storey shown. @param {any} assert @param {any} app @param {() => any} [seen] called with the dialog open */
  async function houseSet(assert, { shell, waitFor, q, plan }, seen) {
    const doc = await D.require('io/import').runFiles([new File([D.require('tests/fixtures/house-set').pdf()], 'Hus.pdf', { type: 'application/pdf' })], { format: 'documents' }, 'Ritningar'); const model = (await D.require('data/ifc-new').create({ name: 'Provhuset', storey: 'Plan 1' })).dataset;
    await waitFor(() => shell.store.get().datasets.filter((/** @type {any} */ d) => d.id === doc.id || d.id === model.id).length === 2, 5000, 'listed'); const go = async (/** @type {string} */ storey) => { await D.require('data/open-in').open({ store: shell.store, shell }, model.id, { openModelPlan: { datasetId: model.id, storey } }, 'draw'); await waitFor(plan, 60000, 'the plan of ' + storey); };
    await go('Plan 1'); if (!q('[data-plan-underlays-add]')) q('[data-plan-underlays-toggle]').click(); const add = await waitFor(() => q('[data-plan-underlays-add]'), 10000, 'Lägg till underlag'); const option = add.options.find((/** @type {any} */ x) => x.value.includes('|pages|')); assert.ok(option, 'En våning per sida'); add.value = option.value; add.dispatchEvent(new Event('change'));
    const dialog = /** @type {any} */ (await waitFor(() => { const x = document.querySelector('[data-page-storeys-from="2"]'); const p = /** @type {any} */ (document.querySelector('[data-page-storeys-place]')); return x && p && p.value === 'grid' ? x.closest('dialog') : null; }, 60000, 'the levels and the grid lines read'));
    const get = (/** @type {string} */ what, /** @type {number} */ page) => dialog.querySelector(`[data-page-storeys-${what}="${page}"]`); const number = D.require('ui/i18n').formatNumber;
    assert.deepEqual([1, 2, 3, 4].map((p) => get('on', p).checked), [true, true, false, false], 'the plans, and not the section and the elevation'); assert.ok(/SEKTION A-A/.test(get('other', 3).textContent) && !get('name', 3), 'the section by its own title'); assert.deepEqual([get('name', 1).value, get('name', 2).value, get('level', 2).value], ['Plan 1', 'Plan 2', number(2.8)]); assert.ok(/SEKTION A-A/.test(get('from', 2).textContent) && !get('from', 1), get('from', 2).textContent);
    get('level', 2).value = number(3); get('level', 2).dispatchEvent(new Event('change')); assert.ok(get('from', 2).className.includes('warn') && get('from', 2).textContent.includes(number(2.8)), 'another level than the drawings\' is told of'); get('level', 2).value = number(2.8); get('level', 2).dispatchEvent(new Event('change'));
    if (seen) await seen(); dialog.querySelector('[data-page-storeys-run] button').click(); await waitFor(async () => (await D.require('data/underlays').read(model.id)).length === 2, 30000, 'both plans laid');
    /** Bygg delar on the storey shown, with the heights the dialog proposes. */
    const parts = async () => {
      if (!q('[data-plan-underlays-add]')) (await waitFor(() => q('[data-plan-underlays-toggle]'), 20000, 'Underlag')).click(); (await waitFor(() => q('[data-plan-underlay-parts]'), 20000, 'Bygg delar')).click(); const body = await waitFor(() => document.querySelector('dialog[open] [data-plan-parts-dialog]'), 60000, 'what the lines become');
      const said = { wall: body.querySelector('[data-plan-parts-measure="wallHeight"]').value, slab: (body.querySelector('[data-plan-parts-measure="slabThickness"]') || {}).value, from: body.querySelector('[data-plan-parts-heights-from]').textContent, on: body.querySelector('[data-plan-parts-heights]').checked };
      /** @type {any} */ (Array.from(/** @type {Element} */ (body.closest('dialog')).querySelectorAll('button')).find((b) => b.textContent.trim() === t('model.plan.parts.go'))).click(); await waitFor(() => q('[data-plan-parts-sum]'), 60000, 'the finds'); return said;
    };
    return { model, go, parts, number };
  }
  test('rita-start: a set of drawings gives the storeys their levels, and Bygg delar the heights, each with the page it is from', async (assert) => inRita(assert, async (app) => {
    const { waitFor, q } = app; const { parts, number } = await houseSet(assert, app, async () => {
      /* the pages' dialog */
    }); const said = await parts(); assert.deepEqual([said.on, said.wall], [true, number(2.8)], JSON.stringify(said));
    const high = Array.from(document.querySelectorAll('[data-plan-parts-high]')).map((x) => x.textContent); assert.equal(high.length, 3, JSON.stringify(high)); assert.ok(high.every((x) => /FASAD MOT SÖDER/.test(String(x))), JSON.stringify(high));
    const rows = () => Array.from(document.querySelectorAll('[data-plan-parts-set]')).map((x) => [x.getAttribute('data-plan-parts-set'), x.textContent]); assert.deepEqual(rows().map((x) => x[0]), ['storey', 'storey', 'floor', 'floor', 'roof'], JSON.stringify(rows())); assert.ok(q('[data-plan-parts-set-waits]') && !q('[data-plan-parts-do="lacking"]'), 'floors and a roof wait for walls');
    /* the finds */
    (await waitFor(() => q('[data-plan-parts-do="change"]'), 5000, 'Ändra')).click(); const body = await waitFor(() => document.querySelector('dialog[open] [data-plan-parts-dialog]'), 20000, 'the dialog again'); const sw = body.querySelector('[data-plan-parts-heights]');
    /* the parts' dialog */
    sw.checked = false; sw.dispatchEvent(new Event('change'));
    /** @type {any} */ (Array.from(/** @type {Element} */ (body.closest('dialog')).querySelectorAll('button')).find((b) => b.textContent.trim() === t('model.plan.parts.go'))).click(); await waitFor(() => q('[data-plan-parts-sum]') && !q('[data-plan-parts-high]'), 60000, 'without the heights'); assert.equal(rows().length, 0); return JSON.stringify(high);
  }), 240000);
  test('rita-start: a set of drawings to an approved house of two storeys with floors and a roof (?python=1)', async (assert) => {
    let real = false; try { real = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { /* no address */ }
    await D.ensure(['bearbeta', 'engines', 'model-new'], () => true); if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    return inRita(assert, async (app) => {
      const { waitFor, q } = app; const { model, go, parts, number } = await houseSet(assert, app);
      const said = () => { const el = q('[data-model-waits-said]'); return el ? el.getAttribute('data-model-waits-said') + ': ' + el.textContent : 'none'; };
      const press = async (/** @type {string} */ label, /** @type {string} */ what) => { const b = await waitFor(() => { const x = q('[data-model-waits-approve]'); return x && x.textContent.trim() === label && !x.hasAttribute('disabled') && !x.hasAttribute('loading') ? x : null; }, 400000, `${what}: ${label}`).catch((/** @type {any} */ err) => { throw new Error(err.message + ' now ' + said()); }); (b.querySelector('button') || b).click(); };
      const approve = async (/** @type {string} */ what) => { await press(t('ai.change.preview'), what); await press(t('ai.change.approve'), what); await waitFor(() => !q('[data-model-waits-approve]') || /error/.test(said()), 400000, what + ' approved'); assert.equal(said(), 'none', what); };
      await approve('the storey');
      for (const storey of ['Plan 1', 'Plan 2']) { await go(storey); const got = await parts(); assert.equal(got.wall, number(storey === 'Plan 1' ? 2.8 : 2.4), JSON.stringify(got)); (await waitFor(() => q('[data-plan-parts-do="add"]'), 5000, 'Lägg i Ändringar')).click(); await approve(storey); }
      await go('Plan 1'); await parts(); (await waitFor(() => q('[data-plan-parts-do="lacking"]'), 20000, 'the floors and the roof')).click(); await approve('the floors and the roof');
      const file = await D.require('data/model').original(model.id); const text = new TextDecoder().decode(file.bytes); const n = (/** @type {string} */ c) => (text.match(new RegExp(`=\\s*${c}\\(`, 'gi')) || []).length;
      assert.deepEqual(['IfcWall', 'IfcDoor', 'IfcWindow', 'IfcSpace', 'IfcRoof', 'IfcBuildingStorey', 'IfcGridAxis'].map((c) => [c, n(c)]), [['IfcWall', 11], ['IfcDoor', 4], ['IfcWindow', 9], ['IfcSpace', 5], ['IfcRoof', 1], ['IfcBuildingStorey', 2], ['IfcGridAxis', 5]]); return 'ok';
    });
  }, 1200000);
})();
