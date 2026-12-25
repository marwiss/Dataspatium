// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Two issues of a DXF drawing compared (P-356): analysis/drawing-diff and the card in Kontrollera. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = () => D.ensure(['analysera', 'kontrollera'], () => D.require('analysis/drawing-diff'));
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  /** A picture as data/dxf writes it. @param {Array<any>} list [layer, body, colour?] @param {string} [more] */
  const svg = (list, more = '') => {
    const layers = new Map(); list.forEach(([layer, body, color], i) => { if (!layers.has(layer)) layers.set(layer, []); layers.get(layer).push(`<g data-id="${i + 1}">${color ? `<g stroke="${color}" fill="none" color="${color}">${body}</g>` : body}</g>`); });
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><style>path{}</style>' + Array.from(layers).map(([n, own]) => `<g data-layer="${esc(n)}">${own.join('')}</g>`).join('') + more + '</svg>';
  };
  const path = (pts, closed) => `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + -p[1]).join('')}${closed ? 'Z' : ''}"/>`;
  const box = (x, y, w, h) => path([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true);
  const text = (x, y, s, turn) => `<text x="${x}" y="${-y}" font-size="0.5"${turn ? ` transform="rotate(${-turn} ${x} ${-y})"` : ''}>${esc(s)}</text>`;
  const frame = ['Ram', box(0, 0, 100, 60)];
  const short = (r) => r.changes.map((c) => [c.status, c.before && c.before.id, c.after && c.after.id]);

  test('drawing diff: new, gone, moved and changed objects, whatever order the file has them in (P-356)', async (assert) => {
    const d = await load();
    const a = svg([frame, ['V & <1>', box(10, 10, 4, 0.2)], ['V & <1>', box(20, 10, 4, 0.2)], ['D', path([[5, 5], [6, 5]])], ['T', text(3, 3, 'Rum 1 & 2')], ['T', text(8, 3, 'Kök', 90)], ['D', path([[50, 50], [51, 52]]), '#ff0000'], ['D', path([[60, 50], [61, 52], [63, 50]])]]);
    const b = svg([['D', path([[60, 50], [61, 52], [63, 50]])], frame, ['V & <1>', box(22, 10, 4, 0.2)], ['V & <1>', box(10, 10.0004, 4, 0.2)], ['T', text(3, 3, 'Rum 1')], ['T', text(8, 3, 'Kök', 90)], ['D2', path([[50, 50], [51, 52]]), '#ff0000'], ['N', path([[70, 20], [75, 25]])]]);
    const r = d.compare({ a, b, tol: 0.001 });
    assert.deepEqual(r.counts, { same: 4, new: 1, gone: 1, moved: 1, changed: 2 });
    assert.deepEqual(short(r), [['new', null, 8], ['gone', 4, null], ['moved', 3, 3], ['changed', 5, 5], ['changed', 7, 7]]);
    const by = Object.fromEntries(r.changes.map((c) => [c.after ? c.after.id : 'gone', c]));
    assert.ok(Math.abs(by[3].dx - 2) < 1e-9 && by[3].dy === 0 && by[3].before.layer === 'V & <1>', 'two units to the right, on a layer whose name was escaped');
    assert.ok(by[5].text && !by[5].layer && by[5].before.text === 'Rum 1 & 2' && by[5].after.text === 'Rum 1');
    assert.ok(by[7].layer && !by[7].color && by[7].after.color === '#ff0000');
    assert.equal(r.shift, null);
    // The picture's own lines start in the sheet's upper left corner, y down.
    assert.equal(by[8].after.d, 'M70 40L75 35');
    assert.deepEqual([r.sheets.length, r.sheets[0].box, r.sheets[0].texts.length], [1, [0, 0, 100, 60], 1]);
    const same = d.compare({ a, b: a, tol: 0.001 });
    assert.deepEqual([same.counts.same, same.changes.length], [8, 0]);
  });

  test('drawing diff: an object far off is gone and new, the nearest pairs first (P-356)', async (assert) => {
    const d = await load(); const post = (x) => ['P', box(x, 5, 0.3, 0.3)];
    const far = d.compare({ a: svg([frame, post(5)]), b: svg([frame, post(80)]), tol: 0.001 });
    assert.deepEqual(far.counts, { same: 1, new: 1, gone: 1, moved: 0, changed: 0 });
    const near = d.compare({ a: svg([frame, post(10), post(20)]), b: svg([frame, post(21), post(11)]), tol: 0.001 });
    assert.deepEqual(near.changes.map((c) => [c.before.id, c.after.id, Math.round(c.dx)]), [[3, 2, 1], [2, 3, 1]]);
    // Two of the same on one place: one more is new, not the same as the first.
    const twice = d.compare({ a: svg([frame, post(10)]), b: svg([frame, post(10), post(10)]), tol: 0.001 });
    assert.deepEqual([twice.counts.same, twice.counts.new], [2, 1]);
  });

  test('drawing diff: another origin, another unit and a layout of its own (P-356)', async (assert) => {
    const d = await load();
    const make = (dx, dy, k, extra) => svg([['Ram', box(dx, dy, 100 * k, 60 * k)], ['V', box(dx + 10 * k, dy + 10 * k, 4 * k, 0.2 * k)], ['V', box(dx + 30 * k, dy + 10 * k, 7 * k, 0.2 * k)], ['V', path([[dx + 1 * k, dy + 2 * k], [dx + 5 * k, dy + 9 * k]])]].concat(extra || []));
    const r = d.compare({ a: make(0, 0, 1), b: make(674000, 6580000, 1, [['V', path([[674050, 6580050], [674051, 6580051]])]]), tol: 0.001 });
    assert.deepEqual([r.shift.map(Math.round), r.counts], [[674000, 6580000], { same: 4, new: 1, gone: 0, moved: 0, changed: 0 }]);
    assert.ok(Math.abs(r.changes[0].after.box[0] - 50) < 1e-6, 'in the earlier drawing\'s coordinates');
    const mm = d.compare({ a: make(0, 0, 1), b: make(0, 0, 1000), k: 0.001, tol: 0.001 });
    assert.deepEqual(mm.counts, { same: 4, new: 0, gone: 0, moved: 0, changed: 0 });
    const sheet = (x) => `<g data-layout="A1 Plan" data-box="0 0 1 1" display="none"><g data-layer="0"><g data-id="90">${path([[x, 0], [x + 1, 0]])}</g><g data-id="91">${box(0, 0, 80, 50)}</g></g></g>`;
    const s = d.compare({ a: svg([frame], sheet(0)), b: svg([frame], sheet(3)), tol: 0.001 });
    assert.deepEqual([s.changes.map((c) => [c.status, c.layout]), s.sheets.map((x) => x.name)], [[['moved', 'A1 Plan']], ['', 'A1 Plan']]);
  });

  test('drawing diff: many equal lines are compared in time (P-356)', async (assert) => {
    const d = await load(); const lines = (dx) => { const out = []; for (let i = 0; i < 200; i++) for (let j = 0; j < 100; j++) out.push(['H', path([[i + dx, j], [i + 0.5 + dx, j]])]); return out; };
    const t0 = Date.now(); const r = d.compare({ a: svg([frame].concat(lines(0))), b: svg([frame].concat(lines(0), [['H', path([[0.2, 0.3], [0.7, 0.3]])]])), tol: 0.001 });
    assert.deepEqual([r.counts.same, r.counts.new, r.cut], [20001, 1, false]);
    const moved = d.compare({ a: svg([frame].concat(lines(0))), b: svg([frame].concat(lines(0.25))), tol: 0.001 });
    assert.equal(moved.counts.moved + moved.counts.new, 20000);
    assert.ok(Date.now() - t0 < 20000, Date.now() - t0 + ' ms');
  });

  const waitFor = async (fn, ms, what) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + what); await new Promise((r) => setTimeout(r, 50)); } };
  test('drawing diff: the card compares two DXF files, shows them on each other and makes the table (P-356)', async (assert) => {
    const first = D.require('tests/fixtures/ifc').dxfText();
    const second = first.replace(['0', 'CIRCLE', '8', 'Rum', '10', 7].join('\n'), ['0', 'CIRCLE', '8', 'Rum', '10', 6.5].join('\n')).replace('Kök & <hall>', 'Kök');
    assert.ok(second !== first && second.includes('6.5'));
    const datasets = D.require('data/datasets'); const run = D.require('io/import').run; const made = [];
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      const a = await run(new File([first], 'utgava-a.dxf'), { format: 'model' }, null, 'Utgava A'); made.push(a.id);
      const b = await run(new File([second], 'utgava-b.dxf'), { format: 'model' }, null, 'Utgava B'); made.push(b.id);
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.filter((d) => made.includes(d.id)).length === 2, 5000, 'the datasets');
      shell.store.set({ selectedId: b.id }); shell.activate('kontrollera');
      const card = await waitFor(() => root.querySelector('.dm-center [data-card="drawing-diff"]'), 10000, 'the card');
      const pick = /** @type {any} */ (card.querySelector('[data-drawdiff-other]')); pick.value = a.id; pick.dispatchEvent(new Event('change'));
      const press = (q) => { const x = card.querySelector(q); (x.querySelector('button') || x).click(); };
      press('[data-drawdiff-run]');
      await waitFor(() => card.querySelector('[data-drawdiff-counts], [data-drawdiff-error]'), 30000, 'the result');
      assert.ok(!card.querySelector('[data-drawdiff-error]'), card.textContent);
      assert.equal(card.querySelector('[data-drawdiff-counts]').getAttribute('data-drawdiff-counts'), '0,0,1,1', card.textContent);
      const layer = (name) => card.querySelector(`[data-drawdiff-layer="${name}"]`);
      assert.ok(layer('gone').querySelector('path') && layer('new').querySelector('path') && layer('same').querySelector('path'));
      assert.deepEqual([layer('gone').textContent, layer('new').textContent], ['Kök & <hall>', 'Kök']);
      assert.ok(getComputedStyle(layer('gone')).color !== getComputedStyle(layer('new')).color, 'two colours');
      assert.equal(card.querySelectorAll('[data-drawdiff-key]').length, 3);
      const view = () => card.querySelector('.dm-drawdiff-svg').getAttribute('viewBox'); const before = view();
      card.querySelector('[data-drawdiff-list]').dispatchEvent(new CustomEvent('dm-row', { detail: { index: 0 } }));
      assert.ok(view() !== before && layer('marked').querySelector('rect'), 'the object chosen is shown');
      assert.ok(!/drawdiff\./.test(card.textContent), 'every text is there');
      const asked = shell.ctx.ui.dialog.prompt; shell.ctx.ui.dialog.prompt = async () => 'Skillnader';
      let table = null;
      try { press('[data-drawdiff-table]'); table = await waitFor(async () => (await datasets.list()).find((d) => d.source && d.source.from === b.id), 8000, 'the table'); } finally { shell.ctx.ui.dialog.prompt = asked; }
      made.push(table.id);
      assert.equal(table.rowCount, 2);
    } finally { root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);
})();
