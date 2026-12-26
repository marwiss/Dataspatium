// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the texts and marks that clash on a drawing's sheet (P-2832; viz/sheet-clashes, ui/viz/drawing-clashes,
 * ui/kinds/sheet-clash-card, check.sheet_clashes): pages drawn here with known clashes, and the sheets of a made-up house.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const datasets = D.require('data/datasets'); const { t } = D.require('ui/i18n');
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } }
  /** A page of 200 × 100 mm with what `draw` puts on it. */
  const page = (draw) => { const c = D.require('viz/svg-context').create(); c.font = '4px Arial'; c.lineWidth = 0.2; draw(c); return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect x="0" y="0" width="200" height="100" fill="#ffffff"/>${c.toSvg()}</svg>`; };
  const line = (c, ...p) => { c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.stroke(); };
  const load = () => D.ensure(['kontrollera'], () => D.require('viz/sheet-clashes'));
  /** What is found of a page, in short. */
  const of = async (draw, limits) => { const m = await load(); return m.ofPage(page(draw), limits).found.map((f) => [f.check, f.text, f.other].filter(Boolean).join(' ')); };

  test('sheet clashes: texts over each other, lines through texts, weak ground, frames over frames and texts cut off', async (assert) => {
    assert.deepEqual(await of((c) => { c.fillText('Kök', 20, 20); c.fillText('12,5 m²', 24, 21); c.fillText('Hall', 20, 40); c.fillText('Bad', 20, 45); }), ['T01 Kök 12,5 m²']);
    assert.deepEqual(await of((c) => { c.fillText('Kök', 20, 20); c.fillText('Kök', 20, 20); c.save(); c.translate(60, 60); c.rotate(-Math.PI / 2); c.fillText('2400', 0, 0); c.restore(); c.fillText('900', 62, 58); }), [], 'the same words twice are one, and a turned text is measured as it lies');
    assert.deepEqual(await of((c) => { c.fillText('2400', 20, 20); line(c, [10, 18.5], [50, 18.5]); c.fillText('3600', 60, 20); line(c, [55, 20.6], [80, 20.6]); }), ['T02 2400'], 'a dimension line under its text is not in its way');
    // What does not show is in no one's way: a line under a white surface, and one under the text's own pale edge.
    assert.deepEqual(await of((c) => { line(c, [10, 18.5], [150, 18.5]); c.fillStyle = '#ffffff'; c.fillRect(18, 14, 20, 8); c.fillStyle = '#000000'; c.fillText('2400', 20, 20); c.save(); c.strokeStyle = '#ffffff'; c.lineWidth = 1; c.strokeText('Hall', 60, 20); c.restore(); c.fillText('Hall', 60, 20); }), []);
    assert.deepEqual(await of((c) => { c.fillStyle = '#333333'; c.fillRect(10, 10, 60, 30); c.fillStyle = '#000000'; c.fillText('Vägg', 20, 20); c.fillStyle = '#ffffff'; c.fillText('Ljus', 40, 20); c.fillStyle = '#000000'; c.fillText('Borta', 100, 20); c.fillStyle = '#eeeeee'; c.fillRect(95, 10, 30, 20); }), ['T03 Vägg ground', 'T03 Borta covered']);
    const mark = (c, x, y, s) => { c.beginPath(); c.arc(x, y, 4, 0, Math.PI * 2); c.stroke(); c.textAlign = 'center'; c.fillText(s, x, y + 1.4); };
    assert.deepEqual(await of((c) => { mark(c, 50, 50, 'D1'); mark(c, 57, 50, 'D2'); mark(c, 80, 50, 'F1'); mark(c, 89, 50, 'F2'); }), ['T04 D1 D2'], 'a text\'s own frame is no line through it');
    assert.deepEqual(await of((c) => { c.fillText('Utanför bladet', 190, 50); }), ['T05 Utanför bladet']);
    assert.deepEqual(await of((c) => { c.fillText('Kök', 20, 20); c.fillText('Hall', 26, 20); }, { depth: 3 }), [], 'the caller\'s limit');
    return 'ok';
  });

  test('sheet clashes: the standard sheets of a house have none, in any scale: a section\'s mark stands outside the measures and a short measure outside its own marks (P-2887)', async (assert) => {
    const m = await load(); const mod = D.require('viz/model-sheets'); const planSheet = D.require('viz/plan-sheet'); const seen = [];
    for (const scale of [undefined, 50, 100, 200]) for (const shape of [[10, 8], [20, 6]]) {
      // Two sections across a storey with a pier of 200 mm at its corner and one of 300 between two windows.
      const [w, d] = shape; const walls = [0, 0, w, 0, w, 0, w, d, w, d, 0, d, 0, d, 0, 0]; const win = (id, a, b) => ({ id, name: 'F' + id, typ: 'IfcWindow', at: [(a + b) / 2, 0], ends: [[a, 0], [b, 0]], rings: [] });
      const storey = { name: 'Plan 1', floor: 0, walls, fills: [win(1, 0.2, 1.4), win(2, 1.7, 2.9)], rooms: [] }; const sections = [{ id: 'A', axis: 'y', at: d / 2, sheets: [3, 7] }, { id: 'B', axis: 'x', at: w / 2, sheets: [4] }];
      const o = mod.planSheetOf(storey, { facts: { model: 'Hus' }, sections, sheet: [1, 4], drawing: scale ? { kind: 'plan', scale } : { kind: 'plan' } }); const page = planSheet.build(o).pages[0]; const got = m.ofPage(page);
      assert.deepEqual(got.found.map((f) => [f.check, f.text, f.other]), [], `1:${o.scale}, ${w} × ${d} m`); assert.ok(/>A</.test(page) && page.includes('3, 7'), 'the marks are there'); seen.push(o.scale);
    }
    // A house that fills the sheet keeps its scale, and its marks stand nearer.
    const wide = (sections) => mod.planSheetOf({ name: 'Plan 1', floor: 0, walls: [0, 0, 25, 0, 25, 0, 25, 6, 25, 6, 0, 6, 0, 6, 0, 0], fills: [], rooms: [] }, { facts: { model: 'Hus' }, sections, sheet: [1, 4], drawing: { kind: 'plan' } }).facts; assert.equal(wide([{ id: 'A', axis: 'y', at: 3, sheets: [3, 7] }]).scale, wide([]).scale);
    // The section: a slab of 300 mm under the floor, and storeys' heights.
    const segments = [0, -0.3, 10, -0.3, 10, -0.3, 10, 5.6, 10, 5.6, 0, 5.6, 0, 5.6, 0, -0.3];
    for (const scale of [undefined, 100, 200]) { const o = mod.sectionSheetOf({ id: 'A', axis: 'y', at: 4, segments, cuts: [{ id: 1, segments }], storeys: [{ name: 'Plan 1', floor: 0 }, { name: 'Plan 2', floor: 2.8 }] }, { facts: { model: 'Hus' }, sheet: [3, 4], drawing: { kind: 'section', id: 'A', scale } }); const got = m.ofPage(planSheet.build(o).pages[0]); assert.deepEqual(got.found.map((f) => [f.check, f.text, f.other]), [], `the section in 1:${o.scale}`); }
    return seen.join(', ');
  }, 60000);

  test('sheet clashes: the sheets of a house, as a card, on the sheet itself and as a command', async (assert) => {
    const m = await load(); const io = D.require('io/import'); const ds = await io.run(new File([D.require('tests/fixtures/drawing-house').ifcText()], 'Bladhus.ifc'), { format: 'model' }, null, 'Bladhus');
    const root = document.createElement('div'); document.body.append(root);
    try {
      const r = await m.run(ds.id); assert.equal(r.checks.reduce((n, c) => n + c.count, 0), 0, JSON.stringify(r.checks.flatMap((c) => c.examples))); assert.ok(r.sheets >= 3 && r.texts > 20, JSON.stringify([r.sheets, r.texts, r.marks]));
      // Two texts put on each other by hand are found, on the sheet they are on.
      const drawings = D.require('data/model-drawings'); await drawings.write(ds.id, drawings.normalise({ drawings: [{ kind: 'plan', storey: 'Plan 1', notes: [{ text: 'Första', at: [3, 5] }, { text: 'Andra', at: [3.05, 5] }] }] }, ['Plan 1', 'Tak']));
      const commands = D.require('data/commands'); const got = await commands.run('check.sheet_clashes', { dataset: ds.id }); assert.ok(got.ok, got.error);
      assert.ok(got.result.rows.some((x) => x[0] === 'T01' && [x[4], x[5]].sort().join() === 'Andra,Första') && got.result.total === got.result.rows.length, JSON.stringify(got.result).slice(0, 900));
      const no = await commands.run('check.sheet_clashes', { dataset: ds.id, drawing: 'Finns inte' }); assert.ok(!no.ok && /Finns inte/.test(no.error), JSON.stringify(no).slice(0, 300));
      const form = await D.ensure(['kontrollera', 'visualisera'], () => D.require('ui/viz/drawing-form')); const made = form.create(ds.id, { index: 0 }, {}); root.append(made.side, made.preview);
      const box = await waitFor(() => root.querySelector('[data-drawing-clashes-list]'), 40000, 'the clashes under the sheet'); const img = root.querySelector('[data-drawing-preview]'); const before = img.src; assert.ok(!/sheetclash\.|undefined/.test(box.textContent) && box.textContent.includes('Första'), box.textContent);
      box.open = true; const press = box.querySelector('[data-drawing-clash="T01"]'); (press.querySelector('button') || press).click(); await waitFor(() => img.src !== before, 5000, 'the rings'); const svg = await new Promise((resolve, reject) => { const x = new Image(); x.onload = () => resolve(x.naturalWidth); x.onerror = reject; x.src = img.src; }); assert.ok(svg > 0, 'the sheet with its rings is a picture');
      made.dispose();
      const card = D.require('ui/kinds/sheet-clash-card').create({ ui: { button: D.require('ui/basic').button, toast: { show() {} } }, store: { get: () => ({ datasets: [] }), set() {} }, shell: { log() {} } }, ds); root.append(card.el); await card.run();
      assert.ok(!card.state.error && card.el.querySelector('[data-sheet-clashes-check="T01"]') && !/sheetclash\./.test(card.el.textContent), card.state.error + card.el.textContent.slice(0, 500));
    } finally { root.remove(); await datasets.remove(ds.id); }
    return t('sheetclash.title');
  }, 120000);
})();
