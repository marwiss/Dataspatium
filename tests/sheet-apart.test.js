// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what keeps a plan's measures and sections' marks off other texts (P-2967; viz/sheet-apart): the texts of whole sheets of
 * made-up storeys are measured where the browser draws them, how far two reach into each other both sideways and in height.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = () => D.ensure(['kontrollera'], () => ({ sheets: D.require('viz/model-sheets'), page: D.require('viz/plan-sheet'), clashes: D.require('viz/sheet-clashes'), apart: D.require('viz/sheet-apart') }));
  /** The texts of a page that lie on each other, with how far (mm) sideways and in height, the em box's air above and below the letters taken off. */
  function overlaps(svg) {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:4200px'; host.innerHTML = svg; document.body.append(host);
    try {
      const root = /** @type {SVGSVGElement} */ (host.querySelector('svg')); root.setAttribute('width', '4200'); root.removeAttribute('height'); const mm = root.getBoundingClientRect().width / root.viewBox.baseVal.width;
      const list = Array.from(root.querySelectorAll('text')).filter((x) => (x.textContent || '').trim()).map((x) => {
        const b = x.getBoundingClientRect(); const m = /** @type {DOMMatrix} */ (x.getScreenCTM()); const upright = Math.abs(m.b) > Math.abs(m.a); const [w, h] = [b.width, b.height]; const trim = 0.2;
        return { text: x.textContent, l: b.left + (upright ? w * trim : 0), r: b.right - (upright ? w * trim : 0), t: b.top + (upright ? 0 : h * trim), b: b.bottom - (upright ? 0 : h * trim) };
      });
      const out = []; list.forEach((a, i) => list.slice(i + 1).forEach((b) => { const across = (Math.min(a.r, b.r) - Math.max(a.l, b.l)) / mm; const up = (Math.min(a.b, b.b) - Math.max(a.t, b.t)) / mm; if (across > 0.1 && up > 0.1) out.push(`${a.text} on ${b.text}: ${across.toFixed(1)} × ${up.toFixed(1)} mm`); }));
      return { out, texts: list.map((x) => x.text) };
    } finally { host.remove(); }
  }
  const ring = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0];
  const facts = { model: 'Hus' };

  test('sheet apart: how deep two texts lie in each other, sideways, in height and turned', async (assert) => {
    const { apart } = await load(); const box = (x, y, w = 10, h = 3, angle = 0) => ({ at: [x, y], angle, size: [w, h] }); const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
    near(apart.depth(box(0, 0), box(9, 0)), 1); near(apart.depth(box(0, 0), box(0, 2)), 1); assert.ok(apart.depth(box(0, 0), box(10.5, 0)) <= 0 && apart.depth(box(0, 0), box(0, 3.5)) <= 0);
    near(apart.depth(box(0, 0), box(6, 0, 10, 3, -Math.PI / 2)), 0.5); assert.ok(apart.depth(box(0, 0), box(7, 0, 10, 3, -Math.PI / 2)) <= 0);
    // A measure with a name over its line's middle goes along the line; one whose whole line is taken goes to the wall's other side.
    const run = (texts, lines = []) => D.require('platform/turns').whole(apart.measures([{ a: [0, 0], b: [60, 0], text: '6 000', sides: [-1, 1] }], { off: 4.5, k: 1, texts, lines }))[0];
    assert.deepEqual([run([]).off, run([]).shift[0], run([]).gap], [-4.5, 0, 0.6]); const beside = run([box(30, -6.4, 10, 3)]); assert.ok(beside.off === -4.5 && Math.abs(beside.shift[0]) > 8, JSON.stringify(beside));
    assert.equal(run([box(30, -5, 80, 7)]).off, 4.5); assert.ok(run([], [30, -20, 30, -4.6]).shift[0] !== 0, 'nor on a line');
    return 'ok';
  });

  test('sheet apart: the marks of sections near each other lie on nothing, in any scale, whichever way they look', async (assert) => {
    const { sheets, page, clashes } = await load(); const said = []; const wrong = [];
    const sides = (axis, at, more) => [0, 0.4, 1].map((d, i) => ({ id: 'ABC'[i], axis, at: at + d, sheets: i ? [3 + i] : [3, 7], ...(more ? more[i] : {}) }));
    const sets = { up: sides('x', 4), flat: sides('y', 3), back: sides('x', 4, [{ flip: true }, {}, { flip: true }]), corner: [...sides('x', 0.3).slice(0, 2), { id: 'D', axis: 'y', at: 0.4, sheets: [9] }] };
    for (const [name, sections] of Object.entries(sets)) for (const scale of [undefined, 50, 100, 200]) for (const text of [undefined, 3.5]) {
      const storey = { name: 'Plan 1', floor: 0, walls: ring(0, 0, 10, 8), fills: [], rooms: [] };
      const o = sheets.planSheetOf(storey, { facts, sections, sheet: [1, 14], drawing: { kind: 'plan', ...(scale ? { scale } : {}), ...(text ? { text } : {}) } }); const svg = page.build(o).pages[0]; const got = overlaps(svg);
      for (const s of sections) assert.equal(got.texts.filter((x) => x === s.id).length, 2, `${name}: ${s.id} at both ends`);
      for (const x of got.out) wrong.push(`${name} 1:${o.scale} ${scale} ${text}: ${x}`); 
      // Where the chosen scale fills the sheet a mark has no room but among the measures' lines, never on a text.
      for (const f of clashes.ofPage(svg).found.filter((q) => !(scale === 50 && text && q.check === 'T02'))) wrong.push(`${name} 1:${o.scale} ${scale} ${text}: ${f.check} ${f.text} ${f.other || ''}`); said.push(o.scale);
    }
    assert.deepEqual(wrong, []);
    return said.length + ' sheets';
  }, 120000);

  test('sheet apart: the walls\' own measures lie on no name, tag or other measure, in small rooms and beside each other', async (assert) => {
    const { sheets, page, clashes } = await load(); const wrong = []; let count = 0;
    // A house with a bath and a store of a metre and a half, partitions 60 cm apart and a short piece of wall.
    const inner = [[[3, 0], [3, 8]], [[3.6, 3], [3.6, 8]], [[3, 3], [10, 3]], [[5.2, 0], [5.2, 3]], [[6.7, 0], [6.7, 3]], [[6.7, 1.5], [10, 1.5]], [[8, 3], [8, 3.5]], [[8.3, 3], [8.3, 4.2]]]; const outer = [[[0, 0], [10, 0]], [[10, 0], [10, 8]], [[10, 8], [0, 8]], [[0, 8], [0, 0]]];
    const axes = outer.concat(inner).map((pts, i) => ({ id: i + 1, type: 'IfcWall', pts })); const rect = (name, x0, y0, x1, y1) => ({ id: name, name, tris: [x0, y0, x1, y0, x1, y1, x0, y0, x1, y1, x0, y1], outline: ring(x0, y0, x1, y1), height: 2.5 });
    const rooms = [rect('Sovrum', 0, 0, 3, 8), rect('Kök', 3, 0, 5.2, 3), rect('Bad', 5.2, 0, 6.7, 3), rect('Förråd', 6.7, 0, 10, 1.5), rect('Klädvård', 6.7, 1.5, 10, 3), rect('Vardagsrum', 3.6, 3, 10, 8)];
    const storey = { name: 'Plan 1', floor: 0, walls: outer.concat(inner).flatMap(([a, b]) => [...a, ...b]), rooms, fills: [] };
    for (const measures of ['walls', 'both']) for (const scale of [50, 100]) {
      const o = sheets.planSheetOf(storey, { facts, step: { frame: { origin: [0, 0, 0], angle: 0 }, axes, outlines: [], fills: [] }, drawing: { kind: 'plan', scale, measures } }); const svg = page.build(o).pages[0]; const got = overlaps(svg);
      assert.equal(o.facts.walls.length, 12); assert.ok(got.texts.some((x) => String(x).replace(/\s/g, '') === '5000'), 'the partition has its measure'); count += got.texts.length;
      for (const x of got.out) wrong.push(`${measures} 1:${scale}: ${x}`); for (const f of clashes.ofPage(svg).found.filter((x) => x.check === 'T01')) wrong.push(`${measures} 1:${scale}: ${f.check} ${f.text} ${f.other || ''}`);
    }
    assert.deepEqual(wrong, []);
    return count + ' texts';
  }, 120000);

  test('sheet apart: no text of a small house\'s and a larger storey\'s plans lies on another', async (assert) => {
    const { sheets, page, clashes } = await load(); const datasets = D.require('data/datasets'); const made = []; const wrong = []; const said = [];
    const near = (a, b) => [{ kind: 'section', id: 'A', axis: 'x', at: a }, { kind: 'section', id: 'B', axis: 'x', at: a + 0.5 }, { kind: 'section', id: 'C', axis: 'y', at: b }, { kind: 'section', id: 'D', axis: 'y', at: b + 0.5 }];
    const plans = (more) => ['walls', 'both', 'rooms'].flatMap((measures) => more.map((x) => ({ kind: 'plan', storey: 'Plan 1', measures, ...x })));
    try {
      for (const [name, text, drawings] of [['Litet hus', D.require('tests/fixtures/drawing-house').ifcText({}), plans([{}, { scale: 100 }]).concat(near(4, 3))], ['Stort plan', D.require('tests/fixtures/flats-storey').text(), plans([{ paper: 'A1' }, {}]).concat(near(8, 5))],
        ['FZK-Haus', new TextDecoder('latin1').decode(await D.assets.load('presets/exempeldata/ac20-fzk-haus.ifc')), ['walls', 'both'].map((measures) => ({ kind: 'plan', storey: 'Erdgeschoss', measures })).concat(/** @type {any} */ ([{ kind: 'section', id: 'A', axis: 'y' }, { kind: 'section', id: 'B', axis: 'x' }]))]]) {
        const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); const list = (await sheets.sheetsOf(await datasets.get(ds.id), { drawings })).sheets.filter((o) => o.drawing.kind === 'plan');
        for (const o of list) {
          const svg = page.build(o).pages[0]; const got = overlaps(svg); const what = `${name} ${o.drawing.measures} 1:${o.scale}`; said.push(`${what}: ${got.texts.length} texts`);
          for (const x of got.out) wrong.push(`${what}: ${x}`); for (const f of clashes.ofPage(svg).found.filter((x) => x.check === 'T01')) wrong.push(`${what}: ${f.check} ${f.text} ${f.other || ''}`);
        }
      }
      assert.deepEqual(wrong, []);
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return said.join(', ');
  }, 240000);
})();
