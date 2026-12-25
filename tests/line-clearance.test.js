// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the free height along a road (P-1942; analysis/clearance-core, line-clearance, ui/kinds/clearance-card): a bridge at 4.69 m is
 * too low and one at 4.71 m is not, the height is square to the surface, a sag and snow add to the need, what stands in the road or beside
 * it is told apart, nothing tried is never passed, and the card finds a file's faults, makes the table and the issues and saves the space.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, d = 1e-4) => Math.abs(a - b) <= d;
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 40)); } };
  const load = () => D.ensure(['kontrollera', 'road', 'draw'], () => ({ core: D.require('analysis/clearance-core'), clearance: D.require('analysis/line-clearance') }));
  function box(x0, x1, y0, y1, z0, z1) {
    const pos = []; for (const z of [z0, z1]) for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) pos.push(x, y, z);
    return { pos, ix: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] };
  }
  /** A straight road along x from height 10, 100 m long. */
  function road(gradient = 0, add = 0) { const n = 201; const col = (of) => Float64Array.from({ length: n }, (_x, i) => of(i / 2)); return { x: col((d) => d), y: col(() => 0), z: col((d) => 10 + gradient * d), d: col((d) => d), add: col(() => add) }; }
  const go = (core, items, line = road(), o = {}) => core.compute(Object.assign({ items: items.map((b, i) => Object.assign({ id: i + 1, need: 4.7 }, b)), line, left: 3.5, right: 3.5, beside: 1, fall: [0, 0] }, o)).found;

  test('free height: 4.69 m is too low and 4.71 m is not, measured square to the surface (P-1942)', async (assert) => {
    const { core } = await load(); const of = (list, id) => list.find((x) => x.id === id);
    const two = go(core, [box(40, 50, -20, 20, 14.69, 15.5), box(60, 70, -20, 20, 14.71, 15.5)]);
    assert.ok(near(of(two, 1).free, 4.69) && near(of(two, 1).short, 0.01) && near(of(two, 2).free, 4.71) && near(of(two, 2).short, -0.01), JSON.stringify(two));
    assert.ok(near(of(two, 1).from, 40, 0.6) && near(of(two, 1).to, 50, 0.6), 'along the stretch it covers');
    // On a slope of 10 % the free height is less than straight up, and so it is beside a crossfall's crown.
    const [steep] = go(core, [box(40, 50, -20, 20, 19.69, 20.5)], road(0.1)); assert.ok(near(steep.free, 4.69 / Math.hypot(1, 0.1), 2e-3), `${steep.free}`);
    assert.ok(near(go(core, [box(40, 50, -20, 20, 14.75, 15.5)], road(0, 0.1))[0].short, 0.05), 'the addition of the place is part of the need');
    // In the road, beside it, a kerb's height, and outside all.
    const more = go(core, [box(20, 21, 1, 1.3, 9, 16), box(20, 21, 4, 4.3, 9, 16), box(20, 21, 1, 1.3, 9, 10.1), box(20, 21, 4.6, 9, 9, 16)]);
    assert.deepEqual([more.length, !!of(more, 1).in, !!of(more, 2).beside], [2, true, true], JSON.stringify(more)); assert.ok(of(go(core, [box(20, 21, 4.6, 9, 9, 16)], road(), { beside: 2 }), 1), 'the measure outside the edge can be larger');
    return 'ok';
  });

  test('free height: what a sag, snow and the class add or ask for (P-1942)', async (assert) => {
    const { clearance } = await load();
    assert.deepEqual([150, 200, 299, 300, 700, 701, Infinity].map(clearance.sagOf), [0.15, 0.1, 0.1, 0.05, 0.05, 0, 0]);
    // A parabola 40 m long from -4 % to 4 % has the radius 500 m; the same as a crest adds nothing.
    const line = (g0, g1) => ({ length: 100, profile: [{ from: 30, length: 40, g0, g1, type: 'PARABOLICARC' }], points: (step) => Array.from({ length: 100 / step + 1 }, (_x, i) => ({ x: i * step, y: 0, z: 10, distance: i * step })) });
    assert.ok(near(clearance.sagAt(line(-0.04, 0.04), 50), 500)); assert.equal(clearance.sagAt(line(0.04, -0.04), 50), Infinity);
    const s = clearance.sampled(line(-0.04, 0.04), 0.2); assert.deepEqual([s.add[20], s.add[100]].map((v) => Math.round(v * 100) / 100), [0.2, 0.25]);
    assert.ok(near(clearance.mostOf(Object.assign({}, clearance.DEFAULTS, { kind: 'bridge' }), line(-0.04, 0.04)), 4.75));
    const auto = { kind: 'auto' }; assert.deepEqual(['IfcSlab', 'IfcSign', 'IfcCableSegment'].map((c) => clearance.needOf(auto, c)), [4.7, 5.5, 6]); assert.equal(clearance.needOf({ kind: 'own', need: 7.5 }, 'IfcSlab'), 7.5);
    assert.deepEqual([clearance.fallsOf({ fall: 2.5, way: 'both' }), clearance.fallsOf({ fall: 2.5, way: 'left' })], [[0.025, 0.025], [0.025, -0.025]]);
    const none = clearance.resultOf({ found: [], looked: 0 }, { rows: new Map(), station: (d) => d, line: {}, choices: {}, seconds: 0 }); assert.ok(none.checks.every((c) => c.status === 'unread'), 'nothing tried is not passed');
    return 'ok';
  });

  /** The road of the fixture (from (-4, -4) along x, height 10.6 m and 0.4 % up) with two bridges, a post in it, a post beside it and a beam without shape. */
  function file() {
    const G = (n) => '1cLeArAnCeQ4DMSqUj' + String(n).padStart(4, '0'); const lines = []; let id = 900;
    const part = (cls, name, [x, y, z], [w, l, h], tail) => {
      const a = id; id += 12;
      lines.push(`#${a}=${cls}('${G(a)}',$,'${name}',$,$,#${a + 1},#${a + 4},$${tail});`, `#${a + 1}=IFCLOCALPLACEMENT($,#${a + 2});`, `#${a + 2}=IFCAXIS2PLACEMENT3D(#${a + 3},$,$);`, `#${a + 3}=IFCCARTESIANPOINT((${[x, y, z].map((v) => v.toFixed(3)).join(',')}));`,
        `#${a + 4}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${a + 5}));`, `#${a + 5}=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(#${a + 6}));`, `#${a + 6}=IFCEXTRUDEDAREASOLID(#${a + 7},$,#8,${h.toFixed(3)});`, `#${a + 7}=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${w.toFixed(3)},${l.toFixed(3)});`);
      return a;
    };
    const on = (x) => 10.6 + 0.004 * (x + 4);
    const ids = { low: part('IFCSLAB', 'Bro 1', [12, -4, on(14) + 4.69], [4, 16, 1], ',.FLOOR.'), high: part('IFCSLAB', 'Bro 2', [24, -4, on(26) + 4.71], [4, 16, 1], ',.FLOOR.'), post: part('IFCCOLUMN', 'Stolpe', [18, -4, 10], [0.2, 0.2, 3], ',.COLUMN.'), beside: part('IFCCOLUMN', 'Lykta', [20, 0, 10], [0.2, 0.2, 8], ',.COLUMN.') };
    lines.push(`#${id}=IFCBEAM('${G(id)}',$,'Balk',$,$,#901,$,$,.BEAM.);`, `#${id + 1}=IFCRELCONTAINEDINSPATIALSTRUCTURE('${G(id + 1)}',$,$,$,(${Object.values(ids).concat(id).map((x) => '#' + x).join(',')}),#18);`);
    return { ids, text: D.require('tests/fixtures/road-fixture').text(1).replace('\nENDSEC;\nEND-ISO', '\n' + lines.join('\n') + '\nENDSEC;\nEND-ISO') };
  }

  test('free height: the card finds a file\'s faults, makes the table and the issues, and saves the space (P-1942)', async (assert) => {
    const { clearance } = await load(); const datasets = D.require('data/datasets'); const { t } = D.require('ui/i18n'); const made = []; const { ids, text } = file();
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    const recipes = await D.ensure(['recipes', 'ai-tools', 'share'], () => D.require('data/recipes')); const real = recipes.apply; const sender = D.require('ui/share/defect-send'); const sent = sender.open; let asked; let shell;
    try {
      const ds = await D.require('io/import').run(new File([text], 'vagen.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Väg'); made.push(ds.id); const before = (await datasets.get(ds.id)).updatedAt;
      history.replaceState(null, '', location.pathname + location.search);
      shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'clearance'); const press = (q) => { const b = card.querySelector(q); (b.querySelector('button') || b).click(); };
      const choose = (q, value) => { const el = card.querySelector(`[data-clearance-field="${q}"]`); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
      const run = async () => { press('[data-clearance-run]'); await waitFor(() => card.querySelector('[data-clearance-counts], [data-clearance-error]'), 30000, 'the result'); assert.ok(!card.querySelector('[data-clearance-error]'), card.textContent); };
      const counts = () => Object.fromEntries(Array.from(card.querySelectorAll('[data-clearance-check]')).map((x) => [x.getAttribute('data-clearance-check'), x.getAttribute('data-clearance-count')])); const free = (id) => Number(card.querySelector(`[data-clearance-of="${id}"]`).getAttribute('data-free'));
      await run(); assert.deepEqual(counts(), { F01: '1', F02: '1', F03: '1' }, card.textContent);
      assert.ok(card.querySelector(`[data-clearance-check="F01"] [data-clearance-example="${ids.post}"]`) && card.querySelector(`[data-clearance-check="F02"] [data-clearance-example="${ids.low}"]`) && card.querySelector(`[data-clearance-check="F03"] [data-clearance-example="${ids.beside}"]`), 'each where it belongs');
      assert.ok(near(free(ids.low), 4.69, 2e-3) && near(free(ids.high), 4.71, 2e-3), `${free(ids.low)} ${free(ids.high)}`); assert.ok(card.textContent.includes(t('clearance.bodiless', { n: 1 })), 'the beam without a shape is told');
      assert.ok(!/clearance\.|undefined|NaN/.test(card.textContent), card.textContent);
      // By the part's class there is no one height to save; for a bridge there is.
      const saveButton = () => { const b = card.querySelector('[data-clearance-save]'); return b.disabled || b.hasAttribute('disabled') || !!(b.querySelector('button') || {}).disabled; };
      assert.ok(saveButton(), 'nothing to save yet');
      const dialog = shell.ctx.ui.dialog; asked = dialog.prompt; dialog.prompt = async () => 'Delarna'; press('[data-clearance-table]');
      const table = await waitFor(async () => (await datasets.list()).find((x) => x.name === 'Delarna'), 8000, 'the table'); made.push(table.id); assert.equal(table.rowCount, 4);
      let got = /** @type {any} */ (null); sender.open = async (_ctx, _ds, o) => { got = o; }; press('[data-clearance-send]'); await waitFor(() => got, 8000, 'the issues'); assert.deepEqual(got.defects.map((d) => [d.code, d.examples[0].id]).sort(), [['F01', ids.post], ['F02', ids.low]]);
      // Only what is marked: how that is chosen is said at once (G753).
      const only = card.querySelector('[data-clearance-only]'); const how = card.querySelector('[data-clearance-only-how]'); const turn = (on) => { only.checked = on; only.dispatchEvent(new Event('change', { bubbles: true })); };
      assert.ok(how.hidden); turn(true); assert.ok(!how.hidden && how.textContent.includes(t('selection.use')) && how.textContent.includes(t('model.isolate')), how.textContent); turn(false); assert.ok(how.hidden);
      choose('snow', '0.05'); choose('kind', 'bridge'); await run(); assert.deepEqual(counts(), { F01: '1', F02: '2', F03: '1' }, 'snow makes the second too low');
      let step = /** @type {any} */ (null); recipes.apply = async (id, name, params) => { step = { id, name, params }; return { ok: true }; };
      assert.ok(!saveButton()); press('[data-clearance-save]'); await waitFor(() => card.querySelector('[data-clearance-saved], [data-clearance-space] [data-clearance-error]'), 15000, 'saved'); assert.ok(step, card.querySelector('[data-clearance-space]').textContent);
      const [change] = JSON.parse(step.params.changes); assert.deepEqual([step.id, step.name, change.tool, change.ifc_class, change.predefined_type, change.at], [ds.id, 'ifc_changeset', 'create_element', 'IfcVirtualElement', 'CLEARANCE', null], JSON.stringify(change));
      assert.ok(change.shape.alignment && near(Math.max(...change.shape.outline.map((p) => p[1])), 4.75) && near(Math.max(...change.shape.outline.map((p) => p[0])), 4.5), JSON.stringify(change.shape));
      // The card is made anew when the model is changed, with what was chosen (G754).
      const again = D.require('ui/kinds/clearance-card').create(shell.ctx, await datasets.get(ds.id)); assert.deepEqual([again.choices.snow, again.choices.kind].map(String), ['0.05', 'bridge']);
      recipes.apply = real; assert.equal((await datasets.get(ds.id)).updatedAt, before, 'the check changes nothing'); assert.ok(clearance.SOURCE);
      return 'ok';
    } finally { recipes.apply = real; sender.open = sent; if (asked) shell.ctx.ui.dialog.prompt = asked; root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 120000);
})();
