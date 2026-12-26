// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the model against its drawing (P-2831; analysis/drawing-check, ui/kinds/drawing-check-card, check.drawing): the made-up
 * house of tests/fixtures/drawing-house and drawings of it written here, one that says the same and one with known deviations.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const datasets = D.require('data/datasets'); const { t } = D.require('ui/i18n');
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } }
  const at = (x, y, a = 10, b = 20) => [a, x, b, y];
  const line = (layer, x1, y1, x2, y2) => [0, 'LINE', 8, layer, ...at(x1, y1), ...at(x2, y2, 11, 21)];
  const rect = (layer, x1, y1, x2, y2) => [0, 'LWPOLYLINE', 8, layer, 90, 4, 70, 1, ...at(x1, y1), ...at(x2, y1), ...at(x2, y2), ...at(x1, y2)];
  const text = (x, y, s) => [0, 'TEXT', 8, 'RUMSTEXT', ...at(x, y), 40, 200, 1, s];
  const insert = (layer, name, x, y, sx = 1, sy = 1) => [0, 'INSERT', 8, layer, 2, name, ...at(x, y), 41, sx, 42, sy, 50, 0];
  const block = (name, ...ents) => [0, 'BLOCK', 8, '0', 2, name, 70, 0, ...at(0, 0), 3, name, 1, '', ...ents.flat(), 0, 'ENDBLK', 8, '0'];
  const BLOCKS = [block('Dörr 9', line('0', 0, 0, 0, 900), [0, 'ARC', 8, '0', ...at(0, 0), 40, 900, 50, 0, 51, 90]), block('Fönster 12', line('0', 0, 0, 1200, 0), line('0', 0, 100, 1200, 100), line('0', 0, 200, 1200, 200))];
  const dxf = (ents) => [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'BLOCKS', ...BLOCKS.flat(), 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...ents.flat(), 0, 'ENDSEC', 0, 'EOF'].join('\n') + '\n';
  /** The house's plan in millimetres: the inner wall's x, the east wall's inside, the door's and the window's x and width, what the second room is called, and more lines. */
  function plan({ inner = 6000, east = 9650, door = 1000, win = [7000, 1200], room = 'Sovrum', more = [] } = {}) {
    const gaps = [[door, door + 900], [win[0], win[0] + win[1]]].sort((a, b) => a[0] - b[0]);
    const face = (y, from, to) => { const out = []; let x = from; for (const [a, b] of gaps) { out.push(line('VÄGG', x, y, a, y)); x = b; } return out.concat([line('VÄGG', x, y, to, y)]); };
    return dxf([...face(0, 0, 10000), ...face(350, 350, east), ...gaps.flat().map((x) => line('VÄGG', x, 0, x, 350)), line('VÄGG', 0, 0, 0, 8000), line('VÄGG', 10000, 0, 10000, 8000), line('VÄGG', 0, 8000, 10000, 8000),
      line('VÄGG', 350, 350, 350, 7650), line('VÄGG', east, 350, east, 7650), line('VÄGG', 350, 7650, east, 7650), line('VÄGG', inner, 350, inner, 7650), line('VÄGG', inner + 96, 350, inner + 96, 7650),
      insert('DÖRR', 'Dörr 9', door, 350), insert('FÖNSTER', 'Fönster 12', win[0], 0, win[1] / 1200, 1.75), rect('RUM', 350, 350, inner, 7650), rect('RUM', inner + 96, 350, east, 7650), text(3000, 6000, '1'), text(3000, 5700, 'Kök'), text(7500, 6000, '2'), text(7500, 5700, room), ...more]);
  }
  const DIFFERS = { inner: 6100, east: 9550, door: 4000, win: [6850, 1500], room: 'Kontor', more: [line('VÄGG', 350, 5000, 3000, 5000), line('VÄGG', 350, 5100, 3000, 5100), rect('PELARE', 8000, 4000, 8300, 4300)] };
  /** The house with a drawing under its first storey, and what takes both away. */
  async function house(drawn, origin = [0, 0]) {
    await D.ensure(['kontrollera'], () => null); const io = D.require('io/import'); const made = [];
    const read = async (text2, name) => { const ds = await io.run(new File([text2], name), { format: 'model' }, null, name.replace(/\.\w+$/, '')); made.push(ds.id); return ds; };
    const ds = await read(D.require('tests/fixtures/drawing-house').ifcText(), 'Ritningshus.ifc'); const items = [];
    for (const [i, d] of drawn.entries()) { const dx = await read(d, `Plan ${i + 1}.dxf`); items.push({ dataset: dx.id, kind: 'dxf', storey: 'Plan 1', origin, scale: 1, rotation: 0, units: 'mm', visible: true, opacity: 0.5 }); }
    await D.require('data/underlays').write(ds.id, items); return { ds: await datasets.get(ds.id), items, done: async () => { for (const id of made) await datasets.remove(id); } };
  }
  const checks = () => D.require('analysis/drawing-check');
  const said = (r) => JSON.stringify(r.checks.filter((c) => c.count).map((c) => [c.id, c.found.map((x) => [x.kind, x.namn, x.drawn, x.modelled, x.off, x.way, x.length, x.at, x.why])])) + JSON.stringify(r.unread);

  test('drawing check: a drawing that says what the model says has no deviations, also when it lies askew by a little', async (assert) => {
    const m = await house([plan()]);
    try {
      const r = await checks().run(m.ds.id); assert.deepEqual(r.checks.map((c) => c.status), Array(6).fill('pass'), said(r)); assert.deepEqual(r.drawings[0].shift, [0, 0]);
      assert.deepEqual([r.drawings[0].read.wall >= 5, r.drawings[0].read.door, r.drawings[0].read.window, r.drawings[0].read.space], [true, 1, 1, 2], JSON.stringify(r.drawings[0].read));
      const underlays = D.require('data/underlays'); await underlays.write(m.ds.id, m.items.map((x) => Object.assign({}, x, { origin: [0.08, -0.05] })));
      const moved = await checks().run(m.ds.id); assert.ok(moved.checks.every((c) => !c.count), said(moved)); assert.deepEqual(moved.drawings[0].shift, [80, -50]); assert.equal(checks().notesOf(moved).length, 1, 'and it says so');
      // A drawing that lies somewhere else is not compared, and nothing of it reads as missing.
      await underlays.write(m.ds.id, m.items.map((x) => Object.assign({}, x, { origin: [40, 40] })));
      const away = await checks().run(m.ds.id); assert.ok(away.checks.every((c) => c.status === 'unread' && !c.count) && away.unread.some((u) => u.why === 'place'), said(away));
      await underlays.write(m.ds.id, m.items.map((x) => Object.assign({}, x, { storey: 'Plan 9' }))); const none = await checks().run(m.ds.id); assert.ok(none.unread[0].why === 'storey' && none.checks.every((c) => c.status === 'unread'), said(none));
    } finally { await m.done(); }
    return 'ok';
  });

  test('drawing check: what is missing, too much, moved, of another measure and of another name, in millimetres, and as a command', async (assert) => {
    const m = await house([plan(DIFFERS)]);
    try {
      const r = await checks().run(m.ds.id); const of = (id) => r.checks.find((c) => c.id === id).found; const near = (a, b, d = 3) => Math.abs(a - b) <= d; const all = said(r);
      const [wall, door, column] = ['wall', 'door', 'column'].map((k) => of('A01').filter((x) => x.kind === k));
      assert.ok(wall.length === 1 && wall[0].drawn === 100 && near(wall[0].at[1], 5.05, 0.02) && door.length === 1 && door[0].drawn === 900 && column.length === 1 && near(column[0].at[0], 8.15, 0.01), all); assert.equal(of('A01').length, 3, all);
      assert.deepEqual(of('A02').map((x) => [x.kind, x.namn]), [['door', 'Dörr']], all);
      assert.ok(of('A03').length === 1 && of('A03')[0].namn === 'V5' && near(of('A03')[0].off, 100) && near(of('A03')[0].way[0], 100) && near(of('A03')[0].way[1], 0), all);
      assert.deepEqual(of('A04').map((x) => [x.kind, x.namn, x.drawn, x.modelled]).sort(), [['space', '2', 24.48, 25.94], ['wall', 'V2', 450, 350], ['window', 'Fönster', 1500, 1200]], all);
      assert.deepEqual(of('A05').map((x) => [x.kind, x.drawn, x.modelled]), [['space', '2 Kontor', '2 Sovrum']], all);
      assert.ok(of('A03')[0].world.length === 3 && checks().spotsOf(r.checks.find((c) => c.id === 'A01')).length === 3);
      const commands = D.require('data/commands'); const got = await commands.run('check.drawing', { dataset: m.ds.id, exact_mm: 20 }); assert.ok(got.ok, got.error);
      assert.equal(got.result.total, r.checks.reduce((n, c) => n + c.count, 0)); assert.ok(got.result.rows.length === got.result.total && got.result.columns.some((c) => (c.name || c) === 'mm') && got.result.status === 'findings', JSON.stringify(got.result).slice(0, 600));
      const loose = await commands.run('check.drawing', { dataset: m.ds.id, exact_mm: 150, storey: 'Plan 1' }); assert.ok(loose.ok && loose.result.total < got.result.total, 'the limit is the caller\'s');
      const roles = await commands.run('check.drawing', { dataset: m.ds.id, layers: [{ name: 'PELARE', role: '' }] }); assert.ok(roles.ok && !JSON.stringify(roles.result.rows).includes(t('drawcheck.kind.column')), JSON.stringify(roles).slice(0, 600));
      const no = await commands.run('check.drawing', { dataset: m.ds.id, underlay: 'Finns inte' }); assert.ok(!no.ok && /Finns inte/.test(no.error), JSON.stringify(no).slice(0, 300));
    } finally { await m.done(); }
    return 'ok';
  });

  test('drawing check: the card in Kontrollera lists the deviations, points them out and says what a layer was read as', async (assert) => {
    await D.ensure(['kontrollera', 'draw', 'model-new', 'engines', 'recipes']); const m = await house([plan(DIFFERS)]); const openIn = D.require('data/open-in'); const was = openIn.open; const opened = [];
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; inset:0; z-index:9000; background:var(--dm-bg);'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search);
    try {
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === m.ds.id), 10000, 'the model'); shell.store.set({ selectedId: m.ds.id }); await shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'drawing'); const q = (s) => /** @type {any} */ (card.querySelector(s)); const press = (s) => { const el = q(s); (el.querySelector('button') || el).click(); };
      await waitFor(() => q('[data-drawcheck-drawings="1"]'), 10000, 'the drawing'); press('[data-drawing-run]'); await waitFor(() => q('[data-drawing-summary]') || q('[data-drawing-error]'), 30000, 'the answer'); assert.ok(!q('[data-drawing-error]'), card.textContent);
      assert.deepEqual(Array.from(card.querySelectorAll('[data-drawing-check]'), (x) => x.getAttribute('data-drawing-check')), ['A01', 'A02', 'A03', 'A04', 'A05']);
      assert.ok(!/drawcheck\.|undefined|\{\w+\}/.test(card.textContent) && card.textContent.includes('100 mm'), card.textContent.slice(0, 1200));
      for (const k of ['A01', 'A04']) q(`[data-drawing-check="${k}"]`).open = true;
      openIn.open = (...a) => { opened.push(a); }; press('[data-drawcheck-show="A01"]'); assert.ok(opened.length === 1 && opened[0][2].openModelSpots.spots.length === 3);
      openIn.open = was; assert.ok(q('[data-drawcheck-role="VÄGG"]') && q('[data-drawing-table]'));
      press('[data-drawcheck-show="A01"]'); await waitFor(() => document.body.textContent.includes(t('spotmarks.many', { n: '3' })), 40000, 'the places in Bearbeta');
      // With the walls left out what is without a find is not called approved, and a drawing of which nothing was read says so.
      await shell.activate('kontrollera'); const again = await D.require('tests/open-check').open(root, 'drawing'); const at = (s) => /** @type {any} */ (again.querySelector(s)); if (!at('[data-drawcheck-role="VÄGG"]')) { const run = at('[data-drawing-run]'); (run.querySelector('button') || run).click(); }
      const role = await waitFor(() => at('[data-drawcheck-role="VÄGG"]'), 30000, 'the layers'); const field = role.matches('select') ? role : role.querySelector('select'); field.value = ''; field.dispatchEvent(new Event('change', { bubbles: true })); const run = at('[data-drawing-run]'); (run.querySelector('button') || run).click();
      const [head] = t('drawcheck.passed.part').split('{'); await waitFor(() => again.textContent.includes(head), 30000, 'nothing is approved that was not compared: ' + again.textContent.slice(0, 1500)); assert.ok(!again.textContent.includes(t('modelhealth.passed').split('{')[0]), again.textContent.slice(0, 1500));
      assert.ok(checks().summaryOf({ drawings: [{ name: 'Blad', storey: 'Plan 1', read: {} }], seconds: 0 }).startsWith('Blad (Plan 1): ' + t('drawcheck.read.none')));
    } finally { openIn.open = was; history.replaceState(null, '', location.pathname + location.search); root.remove(); await m.done(); }
    return 'ok';
  }, 120000);
})();
