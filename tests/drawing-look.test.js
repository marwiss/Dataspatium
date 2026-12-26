// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a drawing that follows another drawing's look (P-2833; data/drawing-look, ui/viz/drawing-look, read_drawing_look and change_drawing_look): a made-up
 * plan as a PDF (tests/fixtures/plan-pdf) and as DXF written here, and the sheets of a made-up house drawn after them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const datasets = D.require('data/datasets'); const { t } = D.require('ui/i18n'); const io = D.require('io/import');
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } }
  const page = (o, name) => io.runFiles([new File([D.require('tests/fixtures/plan-pdf').pdf(o)], name + '.pdf', { type: 'application/pdf' })], { format: 'documents' }, name);
  const line = (layer, x1, y1, x2, y2, more = []) => [0, 'LINE', 8, layer, ...more, 10, x1, 20, y1, 11, x2, 21, y2];
  const layer = (name, weight, colour, real) => [0, 'LAYER', 2, name, 70, 0, 62, colour, 6, 'CONTINUOUS', ...(weight === null ? [] : [370, weight]), ...(real ? [420, real] : [])];
  /** A DXF in millimetres of the building: layers with their widths, a hatching on a layer of its own, and texts in a narrow, slanted style. */
  const dxf = (weights) => [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', ...layer('VÄGG', weights ? 35 : null, 7, 0), ...layer('DÖRR', weights ? 18 : null, 3, 0), ...layer('INREDNING', weights ? 13 : -3, 8, 0), ...layer('VÄGG-SKRAFFERING', weights ? 9 : null, 7, 0x336699), 0, 'ENDTAB',
    0, 'TABLE', 2, 'STYLE', 0, 'STYLE', 2, 'RITTEXT', 70, 0, 40, 0, 41, 0.8, 50, 15, 3, 'isocpeur.ttf', 0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES',
    ...line('VÄGG', 0, 0, 10000, 0), ...line('VÄGG', 0, 300, 10000, 300), ...line('DÖRR', 2000, 0, 2000, 900), ...line('INREDNING', 1000, 1000, 5000, 1000), ...line('INREDNING', 1000, 2000, 1200, 2000, [370, 70]),
    0, 'HATCH', 8, 'VÄGG-SKRAFFERING', 10, 0, 20, 0, 30, 0, 2, 'ANSI31', 70, 0, 71, 0, 91, 1, 75, 0, 76, 1, 52, 0, 41, 1, 77, 0, 78, 1, 53, 45, 43, 0, 44, 0, 45, -106.066, 46, 106.066, 79, 0, 98, 0,
    0, 'TEXT', 8, 'TEXT', 10, 100, 20, 5000, 40, 250, 1, 'Kontor', 7, 'RITTEXT', 0, 'TEXT', 8, 'TEXT', 10, 100, 20, 4000, 40, 250, 1, 'Arkiv', 7, 'RITTEXT', 0, 'ENDSEC', 0, 'EOF'].join('\n') + '\n';

  test('drawing look: the pens, the fill and the type of a page, and of a DXF in the scale it is to have', async (assert) => {
    await D.ensure(['bearbeta', 'dxf'], () => null); const m = D.require('data/drawing-look'); const made = [];
    try {
      const of = async (o, name) => { const d = await page(o, name); made.push(d.id); return m.read({ dataset: d.id, kind: 'pdf', page: 1, storey: 'Plan 1', origin: [0, 0], scale: 100, rotation: 0 }); };
      const plain = await of({}, 'Ofylld'); assert.ok(plain.sure, JSON.stringify(plain)); assert.deepEqual([plain.look.cut, plain.look.seen, plain.look.fill, plain.look.ink, plain.look.wide, plain.look.italic], [0.5, 0.18, 'none', undefined, undefined, undefined], JSON.stringify(plain)); assert.ok([0.18, 0.25].includes(plain.look.open), JSON.stringify(plain));
      assert.deepEqual([plain.look.from, plain.notes], ['Ofylld', []]);
      const grey = await of({ walls: 'grey', wide: 80, font: 'Helvetica-Oblique' }, 'Grå'); assert.deepEqual([grey.look.fill, grey.look.cut, grey.look.italic], ['solid', 0.5, true], JSON.stringify(grey)); assert.ok(/^#(7f7f7f|808080)$/.test(grey.look.fillColor) && Math.abs(grey.look.wide - 0.8) < 0.03, JSON.stringify(grey));
      const lines = await of({ walls: 'lines' }, 'Streckad'); assert.deepEqual([lines.look.fill, lines.look.angles, lines.look.cut, lines.look.hatch], ['lines', [45], 0.5, 0.1], JSON.stringify(lines)); assert.ok(Math.abs(lines.look.spacing - 1.5) < 0.05, JSON.stringify(lines));
      // A DXF: the widths of its layers, an object's own, the hatching and the texts at the scale asked for.
      const cad = async (weights, name, o) => { const d = await io.run(new File([dxf(weights)], name + '.dxf'), { format: 'model' }, null, name); made.push(d.id); return m.read({ dataset: d.id, kind: 'dxf', storey: 'Plan 1', origin: [0, 0], scale: 1, rotation: 0, units: 'mm' }, o); };
      const got = await cad(true, 'Cad', { scale: 50 }); const { from, ...look } = got.look; assert.equal(from, 'Cad');
      assert.deepEqual(look, { cut: 0.35, open: 0.18, seen: 0.13, fill: 'lines', fillColor: '#336699', angles: [45], spacing: 3, hatch: 0.09, wide: 0.8, italic: true }, JSON.stringify(got));
      assert.deepEqual([got.text, got.font, got.notes], [5, 'isocpeur', [t('drawing.look.note.font', { name: 'isocpeur' })]]);
      const bare = await cad(false, 'Utan bredder', {}); assert.deepEqual([bare.look.cut, bare.look.seen === undefined || bare.look.seen === 0.7, bare.text], [undefined, true, null], JSON.stringify(bare)); assert.ok(bare.notes.includes(t('drawing.look.note.scale')), JSON.stringify(bare.notes));
      let error = ''; try { await m.read({ kind: 'image' }); } catch (err) { error = err.message; } assert.equal(error, t('drawing.look.err.scan'));
      assert.equal(m.hatchingOf(Array.from({ length: 30 }, (_x, i) => [i * i, 0, i * i + 5, 5])), null, 'lines at no even distance are no hatching');
    } finally { for (const id of made) await datasets.remove(id); }
    return t('drawing.look');
  }, 120000);

  test('drawing look: the sheet is drawn with the look, from the form and with the commands, and as before without it', async (assert) => {
    await D.ensure(['kontrollera', 'visualisera', 'bearbeta'], () => null); const drawings = D.require('data/model-drawings'); const sheets = D.require('viz/model-sheets'); const commands = D.require('data/commands'); const made = []; const root = document.createElement('div'); document.body.append(root); const yes = { approve: async () => true };
    try {
      const ds = await io.run(new File([D.require('tests/fixtures/drawing-house').ifcText({ style: true })], 'Utseendehus.ifc'), { format: 'model' }, null, 'Utseendehus'); made.push(ds.id);
      const doc = await page({ walls: 'grey', wide: 80, font: 'Helvetica-Oblique' }, 'Förlagan'); made.push(doc.id); await D.require('data/underlays').write(ds.id, [{ dataset: doc.id, kind: 'pdf', page: 1, storey: 'Plan 1', origin: [-10, -9], scale: 100, rotation: 0, visible: true, opacity: 0.5 }]);
      await drawings.write(ds.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', legend: true }, { kind: 'elevation', side: '-y' }] });
      const svgOf = async (i = 0) => { const got = await sheets.sheetsOf(ds, await drawings.read(ds.id), [i]); return (await D.require('viz/plan-sheet').buildAsync(got.sheets[0])).pages[0]; };
      const before = await svgOf(); assert.ok(!/matrix\(/.test(before));
      const form = D.require('ui/viz/drawing-form').create(ds.id, { index: 0 }, {}); root.append(form.side, form.preview); await waitFor(() => root.querySelector('[data-drawing-look-fetch]'), 40000, 'the underlay to fetch from');
      const press = root.querySelector('[data-drawing-look-fetch]'); (press.querySelector('button') || press).click(); await waitFor(() => /Förlagan/.test((root.querySelector('[data-drawing-look-told]') || {}).textContent || '') && root.querySelector('[data-drawing-look-reset]'), 40000, 'the look');
      const section = root.querySelector('[data-drawing-section="look"]'); assert.ok(!/drawing\.look\.|undefined/.test(section.textContent), section.textContent);
      await waitFor(async () => { const d = (await drawings.read(ds.id)).drawings[0]; return d.look && d.look.fill === 'solid'; }, 10000, 'the look kept');
      const all = root.querySelector('[data-drawing-look-all]'); (all.querySelector('button') || all).click(); await waitFor(async () => { const d = (await drawings.read(ds.id)).drawings[1]; return d.look && d.look.from === 'Förlagan'; }, 10000, 'the same on the elevation');
      // Only the text's height taken is said as that, not as nothing.
      const looks = D.require('data/drawing-look'); const real = looks.read; looks.read = async () => ({ look: null, text: null, from: 'Bara text', notes: [] }); const told = () => (root.querySelector('[data-drawing-look-told]') || {}).textContent || ''; const fetch = () => { const b = root.querySelector('[data-drawing-look-fetch]'); (b.querySelector('button') || b).click(); };
      try { fetch(); await waitFor(() => told().includes(t('drawing.look.nothing', { name: 'Bara text' })), 5000, 'nothing'); looks.read = async () => ({ look: null, text: 2.5, from: 'Bara text', notes: [] }); fetch(); await waitFor(() => told().includes(t('drawing.look.text', { name: 'Bara text' })), 5000, 'the text\'s height'); } finally { looks.read = real; }
      form.dispose();
      const after = await svgOf(); assert.ok(/fill="#(7f7f7f|808080)"/.test(after), 'the walls are filled as the original\'s'); assert.ok(/<text [^>]*font-style="italic"[^>]*transform="[^"]*matrix\(0\.(79|8|81) 0 0 1/.test(after), after.slice(after.indexOf('<text'), after.indexOf('<text') + 300));

      // The PDF has the texts where the sheet has them, as wide as they are drawn.
      const built = await D.require('viz/plan-sheet').buildAsync((await sheets.sheetsOf(ds, await drawings.read(ds.id), [0])).sheets[0]); const pdf = await D.require('viz/plan-sheet').toPdf(built, 'Prov');
      const file = await D.require('engines/pdf').open(new Uint8Array(pdf instanceof Blob ? await pdf.arrayBuffer() : pdf)); const p1 = await file.getPage(1); const words = (await p1.getTextContent()).items.filter((x) => x.str.trim()); const svg = new DOMParser().parseFromString(after, 'image/svg+xml'); const k = 72 / 25.4; let near = 0; let tried = 0;
      for (const el of Array.from(svg.querySelectorAll('text')).filter((x) => x.getAttribute('text-anchor') === 'start' && !/rotate/.test(x.getAttribute('transform') || '') && x.textContent.trim().length > 6).slice(0, 12)) {
        const hit = words.filter((x) => x.str.trim() === el.textContent.trim()); if (!hit.length) continue; tried++; if (hit.some((x) => Math.abs(x.transform[4] / k - Number(el.getAttribute('x'))) < 0.3)) near++; }
      const one = words.find((x) => x.str.trim().length > 6 && Math.abs(x.transform[1]) < 0.01); await file.destroy(); assert.ok(tried > 2 && near === tried, JSON.stringify([tried, near])); assert.ok(Math.abs(one.transform[0] / one.transform[3] - 0.8) < 0.03, JSON.stringify(one.transform));
      // The commands.
      const run = async (name, args) => { const got = await commands.run(name, Object.assign({ dataset: ds.id }, args), yes); assert.ok(got.ok, name + ': ' + got.error); return got.result; };
      const read = await run('read_drawing_look', {}); assert.deepEqual([read.drawing, read.look.fill, read.look.cut, read.walls_by_name, read.underlay], ['Förlagan', 'solid', 0.5, true, 1], JSON.stringify(read));
      const none = await commands.run('change_drawing_look', { dataset: ds.id }, yes); assert.equal(none.error, t('drawing.look.err.none')); const no = await commands.run('change_drawing_look', { dataset: ds.id, look: { cut: 0.3 } }); assert.ok(!no.ok && no.refused, 'never without the person');
      const title = drawings.titleOf((await drawings.read(ds.id)).drawings[0]); const strange = await commands.run('change_drawing_look', { dataset: ds.id, drawing: 'Finns inte', reset: true }, yes); assert.ok(/Finns inte/.test(strange.error));
      const set = await run('change_drawing_look', { drawing: title, look: { cut: 0.7, fill: 'lines', angles: [135], spacing: 2, ink: '#003366' }, text_height: 2.5 }); assert.deepEqual([set.drawings.length, set.drawings[0].look.cut, set.drawings[0].look.fill, set.drawings[0].look.angles, set.drawings[0].text_height], [1, 0.7, 'lines', [135], 2.5], JSON.stringify(set));
      const lined = await svgOf(); assert.ok(/stroke="#003366" stroke-width="0\.7"/.test(lined), 'the cut in its ink and width'); assert.ok(!/fill="#(7f7f7f|808080)"/.test(lined) || set.drawings[0].look.fill_color === '#808080');
      const reset = await run('change_drawing_look', { reset: true }); assert.deepEqual([reset.drawings.length, reset.drawings.map((x) => x.look)], [2, [null, null]]); assert.equal((await svgOf()).replace(/ps1-[\w-]+/g, ''), before.replace(/ps1-[\w-]+/g, ''), 'the sheet as before');
    } finally { root.remove(); for (const id of made) await datasets.remove(id); }
    return 'ok';
  }, 180000);
})();
