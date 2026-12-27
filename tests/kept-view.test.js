// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the view kept through a change of mode (P-994, ui/bearbeta/kept-view): what is held and when it is let go; a model with
 * its camera, choice, filter, section, storey and tool; a link that goes before what was kept; an element gone meanwhile; and the
 * part in view of a plan, a map and map layers; the preview of steps not approved, and a plan's 3D from the same place (P-1063). Own test data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const { t } = D.require('ui/base');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const near = (a, b, by = 0.01) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= by);

  /** The app on the page; every dataset made is removed afterwards. @param {any} assert @param {(app: any) => Promise<any>} fn */
  async function withApp(assert, fn) {
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    const made = /** @type {string[]} */ ([]);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await D.ensure(['bearbeta']);
      const { waitFor } = D.require('tests/pointer').hands(root, assert);
      const held = () => D.require('ui/bearbeta/kept-view').of(shell).held;
      const listed = (id) => waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset listed');
      return await fn({ root, shell, waitFor, held, made, listed, q: (sel) => /** @type {any} */ (root.querySelector(sel)) });
    } finally {
      for (const id of made) await datasets.remove(id).catch(() => {});
      root.remove();
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  test('kept view: one dataset\'s at a time, given once, without its pictures when the dataset has changed, and let go with the dataset', async (assert) => {
    await D.ensure(['bearbeta']);
    const store = D.require('ui/state').createStore({ datasets: [{ id: 'a' }, { id: 'b' }], selectedId: 'a', openElement: null });
    const kept = D.require('ui/bearbeta/kept-view').create(store);
    const a = { id: 'a', updatedAt: 1 }; const what = { zoom: 3, still: 'picture' };
    kept.keep('model', a, what);
    assert.deepEqual(kept.take('model', a), { zoom: 3, still: 'picture', id: 'a' });
    assert.equal(kept.take('model', a), null, 'given once');
    kept.keep('model', a, what);
    assert.deepEqual(kept.take('model', { id: 'a', updatedAt: 2 }), { zoom: 3, still: null, id: 'a', planStill: null, trial: null }, 'the picture is of the file before');
    kept.keep('model', a, what); assert.equal(kept.take('map', a), null, 'another view of it');
    kept.keep('model', a, what); store.set({ openElement: { datasetId: 'a', id: 7 } });
    assert.equal(kept.take('model', a), null, 'a link goes before it');
    store.set({ openElement: { datasetId: 'b', id: 7 } }); kept.keep('model', a, what);
    assert.ok(kept.take('model', a), 'one to another dataset does not');
    kept.keep('model', a, what); store.set({ datasets: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }); assert.ok(kept.held, 'the list read again');
    store.set({ selectedId: 'b' }); assert.equal(kept.held, null, 'let go when another dataset is chosen');
    store.set({ selectedId: 'a' }); kept.keep('model', a, what);
    store.set({ datasets: [{ id: 'b' }] }); assert.equal(kept.held, null, 'and when it is removed');
    return 'ok';
  });

  test('kept view: what is typed and not saved waits for the same panel, and is let go when it is saved, dropped or no longer fits (P-1159)', async (assert) => {
    await D.ensure(['bearbeta']);
    const unsaved = D.require('ui/bearbeta/unsaved'); const { h } = D.require('ui/base'); const at = document.createElement('div'); document.body.appendChild(at);
    const id = 'prov-' + Date.now();
    const make = (name, kind = 'a') => {
      const field = /** @type {any} */ (h('dm-input', { 'data-f': 'name' })); field.value = name; const pick = /** @type {any} */ (h('dm-select', { 'data-f': 'kind' })); pick.options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]; pick.value = kind;
      const el = h('div', null, pick, field); at.replaceChildren(el); unsaved.form({ datasetId: id, key: 'area:1', name: 'Kvarnen', el }); return { field, pick };
    };
    const { toast } = D.require('ui/overlays'); const show = toast.show; const said = []; let back = null; toast.show = (text, o) => { said.push(text); back = o.action ? o.action.onClick : null; };
    try {
      let f = make('Kvarn'); unsaved.collect(id); f = make('Kvarn'); assert.equal(f.field.value, 'Kvarn'); assert.deepEqual(said, [], 'nothing typed, nothing said');
      f.field.value = 'Kvarnen vid ån'; f.pick.value = 'b'; unsaved.collect(id); assert.ok(unsaved.waits(id, 'area:1'));
      f = make('Kvarn'); assert.deepEqual([f.field.value, f.pick.value], ['Kvarnen vid ån', 'b']); assert.deepEqual(said, [D.t('kept.unsaved', { name: 'Kvarnen' })], 'said once');
      f = make('Kvarn'); assert.equal(f.field.value, 'Kvarnen vid ån', 'the panel drawn once more'); assert.equal(said.length, 1);
      f = make('Kvarnen vid ån', 'b'); unsaved.collect(id); assert.ok(!unsaved.waits(id, 'area:1'), 'saved');
      f.field.value = 'x'; f = make('Kvarn'); f.field.value = 'y'; unsaved.collect(id); f = make('Ett annat namn'); assert.equal(f.field.value, 'Ett annat namn', 'changed meanwhile by something else');
      assert.equal(said.pop(), D.t('kept.changed', { name: 'Kvarnen' }), 'and said so (P-1193)'); back(); assert.equal(f.field.value, 'y', 'what was typed is put back on request');
      f.field.value = 'Ett annat namn'; f.pick.value = 'b'; unsaved.collect(id); f = make('Ett tredje namn'); assert.deepEqual([f.field.value, f.pick.value], ['Ett tredje namn', 'b'], 'another field changed meanwhile keeps its new value'); f.pick.value = 'a';
      f.field.value = 'z'; unsaved.collect(id); unsaved.drop(id, 'area:1'); assert.equal(make('Ett annat namn').field.value, 'Ett annat namn', 'dropped');
    } finally { toast.show = show; unsaved.drop(id, 'area:1'); at.remove(); }
    return 'ok';
  });

  test('kept view: what is half drawn is said to be lost when it is let go for another dataset (P-1160)', async (assert) => {
    await D.ensure(['bearbeta']);
    const store = D.require('ui/state').createStore({ datasets: [{ id: 'a' }, { id: 'b' }], selectedId: 'a', openElement: null }); const said = [];
    const kept = D.require('ui/bearbeta/kept-view').create(store, (tool) => said.push(tool)); const a = { id: 'a', updatedAt: 1 };
    kept.keep('model', a, { begun: 'Vägg' }); assert.equal(kept.take('model', a).begun, 'Vägg'); assert.deepEqual(said, [], 'taken up again');
    kept.keep('model', a, { begun: '' }); store.set({ selectedId: 'b' }); assert.deepEqual(said, [], 'nothing half drawn');
    store.set({ selectedId: 'a' }); kept.keep('model', a, { begun: 'Vägg' }); store.set({ selectedId: 'b' }); assert.deepEqual(said, ['Vägg']); assert.equal(kept.held, null);
    store.set({ selectedId: 'a' }); kept.keep('model', a, { begun: 'Tak' }); store.set({ datasets: [{ id: 'b' }] }); assert.deepEqual(said, ['Vägg'], 'the dataset removed says nothing');
    return 'ok';
  });

  test('kept view: a model left for another mode comes back with its camera, choice, filter, section, storey and tool, under its own picture', async (assert) => withApp(assert, async ({ root, shell, waitFor, held, made, listed, q }) => {
    const small = D.require('tests/fixtures/ifc');
    const meta = await D.require('io/import').run(small.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Kvar i vyn'); made.push(meta.id);
    await listed(meta.id);
    const walls = (await D.require('data/model').rowsOf(meta.id, "select id from data where typ like 'IfcWall%' order by id")).map((r) => Number(r.id));
    assert.ok(walls.length > 2, 'walls');
    const box = () => q('.dm-model-host:not(.dm-model-plan)');
    const drawn = (before) => waitFor(() => { const b = box(); return b && b.querySelector('dm-viewcube') && b._dmModel && b._dmModel !== before && !b.querySelector('.dm-model-still') ? b._dmModel : null; }, 60000, 'the 3D view');
    const away = async () => { shell.activate('hantera'); await waitFor(() => !box(), 5000, 'another mode'); };
    const home = () => shell.activate('rita');
    const tabs = () => q('[data-view-tabs]'); const to = (id) => tabs().dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:' + id } }));
    const type = () => Array.from(root.querySelectorAll('dm-select')).find((x) => x.getAttribute('aria-label') === t('model.filter.type'));

    shell.store.set({ selectedId: meta.id, openElement: { datasetId: meta.id, id: walls[0], ids: [walls[0], walls[1]] } }); home();
    let hd = await drawn(null);
    await waitFor(() => hd.marked().length === 2, 10000, 'two walls marked');
    const filter = await waitFor(type, 10000, 'the filter');
    const wanted = filter.options.map((o) => o.value).find((v) => /^IfcWall/.test(v)); assert.ok(wanted, 'a type of wall');
    filter.value = wanted; filter.dispatchEvent(new Event('change')); await wait(500);
    hd.setSection([{ location: [0, 0, 1.5], direction: [0, 0, 1] }]);
    q('dm-view-bar [data-view-tool="zoomIn"] button').click(); await wait(400);
    const was = hd.view(); const gl = hd;
    const stills = []; const watch = new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n instanceof HTMLElement) for (const x of [n, ...n.querySelectorAll('.dm-model-still')]) if (x.classList.contains('dm-model-still')) stills.push(x); });

    await away();
    assert.equal(held().id, meta.id, 'held while another mode shows');
    watch.observe(root, { childList: true, subtree: true });
    home(); hd = await drawn(gl); watch.disconnect();
    assert.equal(held(), null, 'handed over to the view, once');
    assert.ok(stills.length, 'its picture stood there while the view was drawn');
    await wait(500);
    assert.ok(near(hd.view().position, was.position) && near(hd.view().target, was.target), `the camera: ${JSON.stringify([hd.view().position, was.position])}`);
    assert.deepEqual(hd.marked().map(Number).sort((a, b) => a - b), walls.slice(0, 2), 'the walls marked');
    assert.equal(hd.section().length, 1, 'the section');
    assert.equal((await waitFor(type, 5000, 'the filter again')).value, wanted, 'the filter');
    // Ctrl+A marks what the view shows, the filter's walls only, and leaves the key to a field (P-1627).
    const all = (at) => { const e = new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true }); at.dispatchEvent(e); return e.defaultPrevented; };
    const field = document.createElement('input'); box().appendChild(field); assert.equal(all(field), false, 'a field keeps its own'); field.remove();
    const typed = document.createElement('input'); box().appendChild(typed); typed.focus(); assert.equal(all(document), false, 'told to the page while a field has the focus'); typed.remove();
    assert.equal(all(document.body), true); const shownNow = hd.shownIds().map(Number).sort((a, b) => a - b); await waitFor(() => hd.marked().length === shownNow.length, 10000, 'all that is shown marked');
    assert.deepEqual([hd.marked().map(Number).sort((a, b) => a - b), shownNow.every((id) => walls.includes(id))], [shownNow, true], 'what is shown, and only that');

    // A storey in plan with a tool in hand: both are there again, and the part of the storey in view.
    to('2d');
    const plan = () => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey; };
    let view = await waitFor(plan, 30000, 'the storey'); const name = view.name;
    view.map.getView().setResolution(view.map.getView().getResolution() * 0.6); view.map.renderSync();
    q('[data-model-tools-group="build"]').items().find((x) => x.id === 'wall').onSelect();
    await waitFor(() => plan() && plan().tool(), 20000, 'the tool on the storey');
    // Those marked on the other storey are let go of, and the row marked in the table with them (P-2195): it is what the next mode begins from.
    const engine = (await datasets.ensureOpen(meta.id)).engine; const here = new Set(view.drawn());
    const rowsHere = new Set((await engine.exec('select rowid, id from data'))[0].values.filter((r) => here.has(Number(r[1]))).map((r) => Number(r[0])));
    await waitFor(() => { const row = shell.store.get().markedRow; return row && rowsHere.has(row.rowid); }, 5000, 'the row of one marked on the storey');
    // The tool's line above the plan moves its middle: read once it is there.
    const part = (v) => [...v.map.getView().getCenter(), v.map.getView().getResolution()];
    let seen = part(view); for (let still = 0, n = 0; still < 4 && n < 50; n++) { await wait(100); const now = part(view); still = near(now, seen) ? still + 1 : 0; seen = now; } const tall = view.map.getSize()[1];
    await away(); home();
    view = await waitFor(() => (plan() && plan() !== view && plan().tool() ? plan() : null), 60000, 'the storey with its tool');
    assert.equal(view.name, name); assert.equal(tabs().active, 'model:2d');
    await wait(500); assert.equal(q('[data-model-tools-like]'), null, 'several walls are marked still, not one of another storey alone');
    // The line above the plan is higher at one time than at another, by a whole row in a narrow window, and moves the plan's middle by half of that.
    const same = () => near(part(view).slice(0, 2), seen.slice(0, 2), (3 + Math.abs(view.map.getSize()[1] - tall) / 2) * seen[2]) && near(part(view).slice(2), seen.slice(2), seen[2] / 100);
    for (let n = 0; n < 50 && !same(); n++) await wait(100);
    assert.ok(same(), 'the part of the storey in view: ' + JSON.stringify([part(view), seen, view.map.getSize(), tall]));

    // Left again before it is drawn: nothing is lost on the way.
    await away(); home(); shell.activate('hantera'); assert.ok(held(), 'still held'); home();
    await waitFor(() => plan() && plan().name === name && tabs().active === 'model:2d', 60000, 'the storey after two changes');
    to('3d'); hd = await drawn(null);

    // A link to an element goes before what was kept.
    await away();
    shell.store.set({ openElement: { datasetId: meta.id, id: walls[2] } }); home();
    hd = await drawn(hd); assert.equal(held(), null, 'and that is let go');
    await waitFor(() => String(hd.marked().map(Number)) === String([walls[2]]), 10000, 'the element of the link');
    assert.equal(hd.section().length, 0, 'in a view of its own');

    // The element chosen is gone when the person comes back: nothing is marked.
    await away();
    await (await datasets.ensureOpen(meta.id)).engine.exec(`delete from data where id = ${walls[2]}`);
    home(); hd = await drawn(hd); await wait(500);
    assert.deepEqual(hd.marked(), [], 'nothing marked');

    // Another dataset chosen, or this one removed: what was held is let go.
    const other = await datasets.create({ name: 'Annan tabell', columns: [{ name: 'namn', type: 'text' }], rows: [['a']] }); made.push(other.id); await listed(other.id);
    // A new dataset is chosen by itself. Left at once, before its own view is there, the view of the model is not kept as if it were the table's.
    await waitFor(() => shell.store.get().selectedId === other.id, 5000, 'the new dataset chosen'); await away(); assert.equal(held(), null, 'the model\'s view is not the table\'s');
    shell.store.set({ selectedId: meta.id }); home(); hd = await drawn(hd); shell.store.set({ selectedId: other.id }); shell.activate('hantera'); assert.equal(held(), null, 'nor when it is left in the same breath');
    shell.store.set({ selectedId: meta.id }); home(); await drawn(hd);
    await away(); assert.ok(held()); shell.store.set({ selectedId: other.id }); assert.equal(held(), null, 'let go when another dataset is chosen');
    return 'ok';
  }), 240000);

  test('kept view: an element deleted by an approved step is marked no longer, and nothing that took its row is (P-1538)', async (assert) => withApp(assert, async ({ root, shell, waitFor, made, listed, q }) => {
    const small = D.require('tests/fixtures/ifc'); const ops = D.require('data/ifc-ops');
    const meta = await D.require('io/import').run(small.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Raderad vägg'); made.push(meta.id); await listed(meta.id);
    const wall = Number((await D.require('data/model').rowsOf(meta.id, "select id from data where namn = 'Vägg 1.1'"))[0].id);
    shell.store.set({ selectedId: meta.id }); shell.activate('bearbeta');
    const box = () => q('.dm-model-host:not(.dm-model-plan)'); const ready = () => (box() && box()._dmModel && box().querySelector('dm-viewcube') ? box()._dmModel : null);
    let hd = await waitFor(ready, 60000, 'the 3D view');
    // Chosen with the pointer: the row marked in the table follows.
    const canvas = /** @type {any} */ (root.querySelector('.dm-model-canvas')); const edge = canvas.getBoundingClientRect(); hd.standardView('front'); hd.redraw();
    canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {}; // A made pointer cannot be captured, and Firefox says so.
    const b = hd.boundsIfc([wall]); const p = hd.screenOf([b.min[0] + 1, b.min[1], b.max[2] - 0.3]);
    for (const type of ['pointerdown', 'pointerup']) canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: edge.left + p[0], clientY: edge.top + p[1], pointerId: 1, button: 0 }));
    await waitFor(() => hd.marked().includes(wall) && shell.store.get().markedRow, 8000, 'the wall marked, and its row');
    // The file without it, as an approved deletion writes it.
    const text = (await small.ifcFile({ walls: 2 }).text()).split('\n').filter((l) => !l.startsWith(`#${wall}=`) && !new RegExp(`\\(#${wall}\\)`).test(l)).join('\n').replace(new RegExp(`\\(#${wall},`, 'g'), '(').replace(new RegExp(`,#${wall}(?=[,)])`, 'g'), '');
    ops.hold(meta.id, new TextEncoder().encode(text), 'testhus.ifc');
    await D.require('data/recipes').apply(meta.id, 'ifc_edited', {});
    hd = await waitFor(() => { const now = ready(); return now && now !== hd ? now : null; }, 60000, 'the model drawn without the wall'); await wait(500);
    assert.deepEqual([hd.marked(), !!q('[data-model-tools] [aria-pressed="true"][data-model-tool="delete"]')], [[], false], 'nothing is marked, neither the wall nor the one that has its row now');
    return 'ok';
  }), 120000);

  test('kept view: the plan stays on its storey when a second building gives the storeys other names, and when it is gone again', async (assert) => withApp(assert, async ({ shell, waitFor, made, listed, q }) => {
    const ops = D.require('data/ifc-ops'); const f = D.require('tests/fixtures/small-ifc').start({ name: 'tva.ifc' });
    const wall = (x) => f.add(`IFCWALL('${f.G()}',$,'V',$,$,#${f.place(x)},#${f.box(4, 0.3, 2.6)},$,$)`);
    f.contain(f.storeys[0], [wall(0)]); const one = f.text(); const file = f.file();
    const shed = f.add(`IFCBUILDING('${f.G()}',$,'Boden',$,$,#${f.place()},$,$,.ELEMENT.,$,$,$)`); f.aggregate(f.site, [shed]);
    const other = f.add(`IFCBUILDINGSTOREY('${f.G()}',$,'Plan 1',$,$,#${f.place()},$,$,.ELEMENT.,0.)`); f.aggregate(shed, [other]); f.contain(other, [wall(20)]);
    const meta = await D.require('io/import').run(file, { format: 'model' }, null, 'En byggnad till'); made.push(meta.id); await listed(meta.id);
    shell.store.set({ selectedId: meta.id }); shell.activate('rita');
    const shown = () => { const menu = q('[data-model-tools-storey]'); return menu ? menu.getAttribute('data-model-tools-storey') : ''; };
    const tab = await waitFor(() => Array.from(document.querySelectorAll('[data-view-tabs] [role="tab"]')).find((b) => b.textContent.trim() === '2D'), 60000, 'the tab 2D'); tab.click();
    await waitFor(() => shown() === 'Plan 1' && q('.dm-model-plan canvas'), 60000, 'the storey in plan');
    for (const [text, key] of [[f.text(), 'Hus/Plan 1'], [one, 'Plan 1']]) {
      ops.hold(meta.id, new TextEncoder().encode(text), 'tva.ifc'); await D.require('data/recipes').apply(meta.id, 'ifc_edited', {});
      await waitFor(() => shown() === key, 60000, 'the storey as ' + key); await wait(500);
      assert.ok(!q('.dm-model-plan').textContent.includes(t('model.plan.empty', { name: '' }).trim().split(' ').slice(-4).join(' ')), 'what stands on it is drawn');
    }
    return 'ok';
  }), 180000);

  test('kept view: a preview of steps not approved is drawn at once in the next mode, without the model without them first (P-1063)', async (assert) => withApp(assert, async ({ root, shell, waitFor, made, listed, q }) => {
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai'], resolve)).catch(reject); });
    const small = D.require('tests/fixtures/ifc'); const ifcOps = D.require('data/ifc-ops'); const draw = D.require('viz/model-draw');
    const meta = await D.require('io/import').run(small.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Steg i vyn'); made.push(meta.id); await listed(meta.id);
    // The candidate, as the core would give it: one name changed.
    const text = await small.ifcFile({ walls: 2 }).text(); const candidate = new TextEncoder().encode(text.replace('Vägg 1.1', 'Vägg 9.9')); assert.ok(text.includes('Vägg 1.1'), 'the fixture');
    const real = { preview: ifcOps.previewChangeset, render: draw.render }; const drawn = /** @type {boolean[]} */ ([]); let runs = 0;
    ifcOps.previewChangeset = async () => { runs++; return { bytes: candidate, report: { created: [], changed: [], deleted: [], warnings: [] } }; };
    draw.render = (host, o, ...rest) => { drawn.push(!!o && o.bytes === candidate); return real.render(host, o, ...rest); };
    try {
      const wall = (await D.require('data/model').rowsOf(meta.id, "select id from data where namn = 'Vägg 1.1'"))[0].id;
      shell.store.set({ selectedId: meta.id, openModelAi: { datasetId: meta.id, mode: 'change', steps: [{ tool: 'transform_elements', args: { ids: [Number(wall)], dx: 0.5, dy: 0, dz: 0 } }] } }); shell.activate('rita');
      const button = await waitFor(() => { const b = q('[data-changes-panel] [data-ai-preview]'); return b && !b.hasAttribute('disabled') ? b : null; }, 60000, 'Förhandsgranska');
      await waitFor(() => q('.dm-model-host:not(.dm-model-plan) dm-viewcube'), 60000, 'the 3D view');
      (button.querySelector('button') || button).click(); await waitFor(() => drawn.some(Boolean), 30000, 'the preview drawn');
      const box = () => q('.dm-model-host:not(.dm-model-plan)'); const ready = () => box() && box()._dmModel && box().querySelector('dm-viewcube') && !box().querySelector('.dm-model-still');
      await waitFor(ready, 60000, 'the preview there'); await wait(400);
      for (const mode of ['bearbeta', 'rita']) {
        drawn.length = 0; shell.activate(mode); await waitFor(() => ready() && drawn.length, 60000, 'the view in ' + mode); await wait(1500);
        assert.deepEqual(drawn, [true], `${mode}: drawn once, with the steps`); assert.equal(runs, 1, 'no new run of the core');
        // Rita lists it; Bearbeta says that it waits, with the way there.
        assert.equal(root.querySelectorAll(mode === 'rita' ? '[data-changes-panel] [data-ai-changes] li' : '[data-model-waiting]:not([hidden]) [data-model-waiting-show]').length, 1, 'the step still there');
      }
    } finally { ifcOps.previewChangeset = real.preview; draw.render = real.render; }
    return 'ok';
  }), 240000);

  test('kept view: what is read of a part in a preview comes from that preview, not from the one a view before it drew', async (assert) => withApp(assert, async ({ shell, waitFor, made, listed, q }) => {
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai'], resolve)).catch(reject); });
    const small = D.require('tests/fixtures/ifc'); const ifcOps = D.require('data/ifc-ops'); const step = D.require('data/ifc-step'); const text = await small.ifcFile({ walls: 2 }).text();
    const real = { preview: ifcOps.previewChangeset, shape: step.shape }; const read = /** @type {Array<{key: string, name: string}>} */ ([]); let candidate = new Uint8Array(0);
    ifcOps.previewChangeset = async () => ({ bytes: candidate, report: { created: [], changed: [], deleted: [], warnings: [] } });
    step.shape = async (/** @type {string} */ key, /** @type {any} */ bytes, /** @type {number} */ id) => { const got = await real.shape(key, bytes, id); if (/^preview:/.test(key)) read.push({ key, name: String(got.name) }); return got; };
    try {
      for (const name of ['Vägg 8.8', 'Vägg 9.9']) {
        // Two models with the same numbers, each with a preview of its own, the first held by the reader when the second is asked about.
        const meta = await D.require('io/import').run(small.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Modell ' + name); made.push(meta.id); await listed(meta.id); candidate = new TextEncoder().encode(text.replace('Vägg 1.1', name));
        const wall = Number((await D.require('data/model').rowsOf(meta.id, "select id from data where namn = 'Vägg 1.1'"))[0].id); read.length = 0;
        shell.store.set({ selectedId: meta.id, openElement: { datasetId: meta.id, id: wall }, openModelAi: { datasetId: meta.id, mode: 'change', steps: [{ tool: 'transform_elements', args: { ids: [wall], dx: 0.5, dy: 0, dz: 0 } }] } }); await shell.activate('rita');
        const button = await waitFor(() => { const b = q('[data-changes-panel] [data-ai-preview]'); return b && !b.hasAttribute('disabled') ? b : null; }, 60000, 'Förhandsgranska'); await waitFor(() => q('.dm-model-host:not(.dm-model-plan) dm-viewcube'), 60000, 'the 3D view');
        (button.querySelector('button') || button).click();
        await waitFor(() => read.length, 60000, 'the part read in the preview of ' + name); assert.deepEqual(Array.from(new Set(read.map((x) => x.name))), [name], JSON.stringify(read));
        // The view ends with the mode, and the next one is another.
        await shell.activate('hantera'); await waitFor(() => !q('.dm-model-host'), 20000, 'the view gone');
      }
    } finally { ifcOps.previewChangeset = real.preview; step.shape = real.shape; }
    return 'ok';
  }), 240000);

  test('kept view: a plan in 3D is seen from the same place after another mode and after its map (P-1063)', async (assert) => withApp(assert, async ({ shell, waitFor, made, listed, q }) => {
    const plan = D.require('data/plan'); const square = (x, y, d) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
    const rows = [{ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP 1', formulering: 'Kvarnen', geometri: square(15.2, 59.28, 0.004) }, { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'Kvartersmark', geometri: square(15.2, 59.28, 0.002) }];
    const ds = await D.require('data/dataset-files').createDataset({ name: 'Planen i 3D', kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(rows, plan.DP_COLUMNS), meta: { plan: { slag: 'detaljplan', beteckning: 'DP 1', namn: 'Kvarnen', crs: 'EPSG:3006', status: 'samråd' } } }); made.push(ds.id); await listed(ds.id);
    const plan3d = D.require('viz/plan-3d'); const real = plan3d.create; const handles = /** @type {any[]} */ ([]);
    plan3d.create = async (...args) => { const hd = await real(...args); handles.push(hd); return hd; };
    try {
      const to = (id) => q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id } })); const last = () => handles[handles.length - 1];
      shell.store.set({ selectedId: ds.id }); shell.activate('bearbeta'); await waitFor(() => q('[data-view-tabs]'), 30000, 'the plan'); to('plan:3d'); await waitFor(last, 60000, 'the plan in 3D');
      await wait(300); const first = last().standpoint(); const zoom = q('dm-view-bar [data-view-tool="zoomIn"] button'); assert.ok(zoom, 'Zooma in'); zoom.click(); await wait(600);
      const was = last().standpoint(); assert.ok(!near(was.eye, first.eye, 0.5), 'moved'); const same = (now) => near(now.eye.slice(0, 2), was.eye.slice(0, 2), 1e-5) && near([now.eye[2]], [was.eye[2]], 1) && near(now.target.slice(0, 2), was.target.slice(0, 2), 1e-5);
      for (const mode of ['rita', 'bearbeta']) {
        const n = handles.length; shell.activate('hantera'); shell.activate(mode); await waitFor(() => handles.length > n, 60000, '3D in ' + mode); await wait(600);
        assert.ok(same(last().standpoint()), `${mode}: ${JSON.stringify([last().standpoint(), was])}`);
      }
    } finally { plan3d.create = real; }
    return 'ok';
  }), 240000);

  test('kept view: the part in view of a map, map layers and a comprehensive plan is there after another mode', async (assert) => withApp(assert, async ({ shell, waitFor, made, listed, q }) => {
    const square = (x, y, d = 0.01) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
    const dsFiles = D.require('data/dataset-files'); const plan = D.require('data/plan');
    const points = await datasets.create({ name: 'Kvar punkter', columns: [{ name: 'namn', type: 'text' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }], rows: [['P1', 17.1, 60.1], ['P2', 17.4, 60.0]] });
    const columns = ['lager', 'fil', 'objektid', 'geometrityp', 'geometri', 'egenskaper', 'ordning'].map((name) => ({ name, type: name === 'ordning' ? 'integer' : 'text' }));
    const layers = await dsFiles.createDataset({ name: 'Kvar lager', kind: 'layers', columns, rows: [['hus', 'hus.gpkg', '1', 'POLYGON', square(17.01, 60), '{}', 0], ['hus', 'hus.gpkg', '2', 'POLYGON', square(17.05, 60.02), '{}', 1]],
      meta: { layers: { filer: ['hus.gpkg'], lager: [{ namn: 'hus', fil: 'hus.gpkg', geometrityp: 'POLYGON', antal: 2, crs: 'EPSG:3006' }] } } });
    const areas = [{ objektid: 'g-1', tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', geometrityp: 'Polygon', geometri: square(16.1, 58.6) }, { objektid: 'g-2', tema: 'lis', innehallstyp: 'LIS-område', geometrityp: 'Polygon', geometri: square(16.12, 58.6) }]
      .map((o) => plan.OP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : '') : o[c.name])));
    const op = await dsFiles.createDataset({ name: 'Kvar plan', kind: 'plan', columns: plan.OP_COLUMNS, rows: areas, meta: { plan: { slag: 'oversiktsplan', titel: 'Kvar plan' } } });
    for (const d of [points, layers, op]) { made.push(d.id); await listed(d.id); }
    const mapIn = (sel) => { const el = q('.dm-center ' + sel); return el && (el._dmMap || (el._dmPlan && el._dmPlan.map)) || null; };
    for (const [d, sel] of /** @type {Array<[any, string]>} */ ([[points, '.dm-map-view'], [layers, '.dm-layers-view'], [op, '.dm-plan-view']])) {
      shell.store.set({ selectedId: d.id }); shell.activate('bearbeta');
      const map = await waitFor(() => { const m = mapIn(sel); return m && m.getSize() && m.getView().getCenter() ? m : null; }, 20000, d.name); await wait(600);
      const v = map.getView(); const c = v.getCenter(); v.setResolution(v.getResolution() * 0.5); v.setCenter([c[0] + 300, c[1] - 200]);
      const seen = [...v.getCenter(), v.getResolution()];
      shell.activate('hantera'); await waitFor(() => !mapIn(sel), 5000, 'another mode');
      shell.activate('bearbeta');
      let now = [];
      const same = await waitFor(() => { const m = mapIn(sel); if (!m || m === map || !m.getView().getCenter()) return false; now = [...m.getView().getCenter(), m.getView().getResolution()]; return near(now, seen, 1); }, 15000, `${d.name}: the part in view`).catch(() => false);
      assert.ok(same, `${d.name}: ${JSON.stringify([now, seen])}`);
      await wait(600);
      const m = mapIn(sel); assert.ok(near([...m.getView().getCenter(), m.getView().getResolution()], seen, 1), d.name + ': and stays there');
    }
    return 'ok';
  }), 90000);
})();
