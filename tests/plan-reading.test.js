// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An older plan's provisions read from its documents (P-1058): a text divided into provisions, what each may be today and how sure that
 * is, a picture's words put together, and a person's way through the readings (tests/person). The texts are made up after the wordings
 * of the time, and the picture's reading is played (`engines/ocr` setEngine): nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { journey, waitFor } = D.require('tests/person');
  const DAY = '1966-06-01';
  const TEXT = ['Planen avser kvarteret Provet.', '§ 1. Mom. 1. Med B betecknat område får användas endast för bostadsändamål. Med H betecknat område får användas endast för handelsändamål.',
    '§ 2 Med punktprickning betecknad mark får icke bebyggas.', '§ 3 mom 1 Å med F betecknat område får tomt icke givas mindre areal än 800 m2.', 'Tak får givas en lutning mot horisontalplanet av högst 30 grader.', 'Park eller plantering', 'Storgatan'];
  const load = () => D.ensure(['recipes', 'plan', 'bearbeta'], () => D.require('data/plan-reading'));

  test('plan reading: a text is divided into its provisions, each with its designation and its paragraph', async (assert) => {
    const reading = await load(); const got = reading.divide(TEXT.map((text) => ({ text }))).filter((x) => !x.row);
    assert.deepEqual(got.map((x) => [x.mark, x.where]), [['B', '§ 1 Mom. 1'], ['H', '§ 1 Mom. 1'], ['', '§ 2'], ['F', '§ 3 mom 1'], ['', '§ 3']]);
    assert.equal(got[1].original, 'Med H betecknat område får användas endast för handelsändamål.');
    // The legend: a designation and what it means. A word that begins a sentence is no designation.
    assert.deepEqual(reading.divide([{ text: 'Bs Bostadsändamål, sammanbyggda hus' }, { text: 'BF II Fristående hus' }, { text: 'Med korsprickning betecknad mark får bebyggas endast med uthus.' }]).map((x) => x.mark), ['Bs', 'BF II', '']);
    assert.deepEqual([reading.pagesIn('', 3), reading.pagesIn('1-2, 5', 6), reading.pagesIn('4', 3), reading.pagesIn('två', 3)], [[1, 2, 3], [1, 2, 5], null, null]);
    return 'ok';
  });

  test('plan reading: today\'s provisions by the wording of the plan\'s day, and only what can be tried is sure', async (assert) => {
    const reading = await load(); const catalog = D.require('data/plan-catalog'); const one = async (original, mark, day = DAY, more = {}) => (await reading.propose([Object.assign({ original, mark }, more)], day))[0];
    const homes = await one('Med B betecknat område får användas endast för bostadsändamål.', 'B'); assert.deepEqual([homes.level, homes.options[0].entry.formulering, homes.options[0].entry.beteckning], ['sure', 'Bostäder', 'B']);
    // Letters the reading took wrong; read badly it is not sure; another designation than the wording has is not either.
    const power = await one('Med Es betecknat omräde får användas endast för transforrnatorstation och därmed samhörigt ändamål.', 'Es', DAY, { conf: 88 }); assert.deepEqual([power.level, power.options[0].entry.formulering], ['sure', 'Transformatorstation']);
    assert.equal((await one('Med B betecknat område får användas endast för bostadsändamål.', 'B', DAY, { conf: 60 })).level, 'likely'); assert.equal((await one('Med B betecknat område får användas endast för bostadsändamål.', 'K')).options[0].level, 'unclear');
    // Several provisions are used today, another number, and a value that is taken along.
    const dotted = await one('Med punktprickning betecknad mark får icke bebyggas.', ''); assert.ok(dotted.level === 'likely' && dotted.options[0].among > 1 && !catalog.isOlder(dotted.options[0].entry), dotted.options.map((x) => x.entry.formulering).join('; '));
    assert.equal((await one('Med F betecknat område får tomt icke givas mindre areal än 800 m2.', 'F')).level, 'likely');
    const roof = await one('Tak får givas en lutning mot horisontalplanet av högst 30 grader.', ''); assert.deepEqual([roof.level, Object.values(roof.options[0].values), reading.whole(roof.options[0])], ['sure', ['30'], true]);
    // Trade is not interpreted: Boverket names the provision for old wordings, which wants the person's reason.
    const trade = await one('Med H betecknat område får användas endast för handelsändamål.', 'H'); assert.deepEqual([catalog.isOlder(trade.options[0].entry), reading.whole(trade.options[0]), reading.provisionOf('x', { original: 'a', mark: 'H', at: null }, trade.options[0]).choice], [true, false, 'older']);
    // Older than the catalogue, or without a day, nothing is sure.
    const early = await one('Med B betecknat område får användas endast för bostadsändamål.', 'B', '1947-02-01'); assert.deepEqual([early.early, early.level], [true, 'likely']); assert.equal((await one('Park', '', '')).level, 'unclear');
    assert.deepEqual((await one('Strunt som ingen plan har skrivit', '')).options, []);
    return 'ok';
  }, 60000);

  test('plan reading: a picture\'s words become paragraphs with their place, a row of the legend each by itself', async (assert) => {
    const reading = await load(); const word = (text, x, y, line, confidence = 90) => ({ text, confidence, box: [x, y, 40, 10], line });
    const got = reading.paragraphsOf([word('Med', 100, 100, '1-1-1'), word('punkt-', 150, 100, '1-1-1'), word('prickning', 100, 120, '1-1-2', 60), word('B', 100, 200, '2-1-1'), word('Bostadsändamål', 150, 200, '2-1-1'), word('A', 100, 220, '2-1-2'), word('Allmänt', 150, 220, '2-1-2')], 1000, 500);
    assert.deepEqual(got.map((x) => x.text), ['Med punktprickning', 'B Bostadsändamål', 'A Allmänt']); assert.deepEqual([got[0].box, got[0].conf], [[0.1, 0.2, 0.19, 0.26], 80]);
    return 'ok';
  });

  test('plan reading P-1441: the legend of a map sheet, read as one paragraph beside its designations, becomes its rows with a designation each', async (assert) => {
    const reading = await load(); const words = []; const line = (text, x, y, id, confidence = 88) => text.split(' ').forEach((w, i) => words.push({ text: w, confidence, box: [x + i * 90, y, w.length > 1 ? 80 : 14, 20], line: id }));
    // The designations stand in boxes of their own to the left; the last one is too unsure, and the letter far away belongs to the map.
    line('A', 60, 102, '1-1-1'); line('H', 62, 222, '2-1-1'); line('Q', 60, 262, '3-1-1', 12); line('K', 1600, 222, '4-1-1');
    line('Bostadsändamål', 120, 100, '5-1-1'); line('Mark som inte får', 120, 140, '5-1-2'); line('bebyggas', 120, 160, '5-1-3'); line('Handelsändamål', 120, 220, '5-1-4'); line('Garageändamål', 120, 260, '5-1-5');
    line('Kvarteret Provet ligger vid ån', 900, 600, '6-1-1'); line('och söder om torget', 900, 620, '6-1-2');
    const got = await reading.sheetParagraphs(words, 2000, 1000, DAY); const rows = got.filter((p) => p.box[0] === 0.06); assert.deepEqual(rows.map((p) => [p.text, p.mark || '']), [['Bostadsändamål', 'A'], ['Mark som inte får bebyggas', ''], ['Handelsändamål', 'H'], ['Garageändamål', '']], JSON.stringify(got.map((p) => p.text)));
    assert.ok(got.some((p) => /^Kvarteret Provet .* torget$/.test(p.text)), 'other text stays whole'); const said = reading.divide(rows); assert.deepEqual(said.map((p) => p.mark), ['A', '', 'H', '']);
    // A sentence that runs over several lines is not divided.
    const prose = []; ['Å med B betecknat område får', 'endast uppföras byggnader för', 'bostadsändamål.'].forEach((x, i) => x.split(' ').forEach((w, j) => prose.push({ text: w, confidence: 90, box: [100 + j * 90, 100 + i * 20, 80, 16], line: '1-1-' + (i + 1) }))); assert.equal((await reading.sheetParagraphs(prose, 1000, 500, DAY)).length, 1);
    return 'ok';
  });

  /** A made-up legend: a box each to the left of its row, the letters on a pale colour, on a dark one, none among dots, and outside any frame; then two rows that the catalogue does not know, the second with a letter without a box. */
  function legend() {
    const canvas = document.createElement('canvas'); canvas.width = 900; canvas.height = 600; const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); g.fillStyle = '#fff'; g.fillRect(0, 0, 900, 600); g.lineWidth = 2; g.strokeStyle = '#111'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const box = (y, colour) => { if (colour) { g.fillStyle = colour; g.fillRect(60, y - 24, 110, 48); g.strokeRect(60, y - 24, 110, 48); } g.fillStyle = '#000'; }; box(110, '#f6e27a'); g.fillText('Bs', 115, 110); box(190, '#ffffff'); for (let x = 70; x < 165; x += 12) for (let y = 175; y < 210; y += 12) g.fillRect(x, y, 3, 3); box(290, '#a83232'); g.fillText('H', 115, 290); box(370, ''); g.fillText('G', 115, 370); box(450, '#ffffff'); g.fillText('Zx', 115, 450); box(530, ''); g.fillText('N', 115, 530);
    const words = []; const line = (text, y, id) => text.split(' ').forEach((w, i) => words.push({ text: w, confidence: 88, box: [220 + i * 90, y - 10, 80, 20], line: id })); line('Bostadsändamål', 110, '5-1-1'); line('Mark som inte får', 190, '5-1-2'); line('bebyggas', 215, '5-1-3'); line('Handelsändamål', 290, '5-1-4'); line('Garageändamål', 370, '5-1-5'); line('Drakstallar', 450, '5-1-6'); line('Trollgrottor', 530, '5-1-7'); return { canvas, words };
  }
  test('plan reading P-1495: the designation in a legend\'s box is cut out without its frame and colour and read by itself', async (assert) => {
    const reading = await load(); const datasets = D.require('data/datasets'); const work = D.require('data/plan-work'); const { canvas, words } = legend(); const cuts = []; const made = [];
    // Where the letters stand, and that the frame and the colour are not among them.
    const cut = (y) => { const h = 160; const got = D.require('data/plan-legend-marks').letters(canvas.getContext('2d').getImageData(0, y - 80, 210, h).data, 210, h, { tall: 20, from: 58, to: 102 }); return got && [got.x > 62, got.x + got.w < 168, got.h > 14 && got.h < 32, got.ink.reduce((n, v) => n + v, 0) < 0.8 * got.w * got.h]; };
    assert.deepEqual([110, 290, 370].map(cut), [[true, true, true, true], [true, true, true, true], [true, true, true, true]]); assert.equal(cut(190), null, 'dots are no letters');
    try {
      const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png')); const pics = await D.require('io/import').runFiles([new File([blob], 'legend.png', { type: 'image/png' })], { format: 'images' }, 'Teckenförklaring'); made.push(pics.id);
      const plan = await D.require('data/plan-new').createDetailed({ name: 'Plan med teckenförklaring', kommunkod: '1880', kind: 'older', datumLagakraft: DAY }); made.push(plan.id); const file = (await D.require('data/underlays').filesOf(await datasets.get(pics.id), 'image'))[0].name;
      // The third is read too badly to be taken.
      const steps = []; const said = [['Bs', 91], ['H', 70], ['G', 31], ['Zx', 80]]; const read = async (picture, how) => { if (!how || !how.line) return { confidence: 88, words }; const bitmap = await createImageBitmap(picture); cuts.push([bitmap.width, bitmap.height]); const [text, confidence] = said[cuts.length - 1]; return { confidence, words: [{ text, confidence, box: [40, 20, 40, 40], line: '1-1-1' }] }; };
      await reading.take(plan.id, { id: pics.id, kind: 'image' }, { file, day: DAY, read, onBox: (n, all) => steps.push([n, all]) }); const got = (await work.read(plan.id)).found[0].areas; assert.deepEqual(got.map((a) => [a.original, a.mark, a.conf]), [['Bostadsändamål', 'Bs', 88], ['Mark som inte får bebyggas', '', 88], ['Handelsändamål', 'H', 70], ['Garageändamål', '', 88], ['Drakstallar', 'Zx', 80]]);
      // What the catalogue does not know is kept apart, and only with its designation in a box (P-1694).
      assert.deepEqual(got.map((a) => !!a.unknown), [false, false, false, false, true]); assert.deepEqual(got.map((a) => !!a.unsure), [false, false, false, true, false], 'the box that was read badly is told of'); assert.deepEqual(steps, [[0, 4], [1, 4], [2, 4], [3, 4]]);
      assert.equal(cuts.length, 4, 'one picture for each box with letters'); assert.ok(cuts.every(([w, h]) => h === 96 && w > 100 && w < 300), JSON.stringify(cuts));
    } finally { canvas.width = 0; for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('plan reading P-1694: at most 120 boxes are read on a sheet, those of the rows that the catalogue knows first, and the rest are counted', async (assert) => {
    await load(); const marks = D.require('data/plan-legend-marks'); const count = marks.MOST + 5; const canvas = document.createElement('canvas'); canvas.width = 300; canvas.height = count * 40; const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); g.fillStyle = '#000'; g.strokeStyle = '#000'; g.lineWidth = 2; g.font = 'bold 18px sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
    const rows = Array.from({ length: count }, (_x, i) => { const y = i * 40 + 20; g.strokeRect(60, y - 14, 60, 28); g.fillText('K', 90, y); return { left: 160, top: y - 8, bottom: y + 8, tall: 16, unknown: i < 10 }; });
    try { let n = 0; const got = await marks.marks(canvas, rows, async () => { n++; return { words: [{ text: 'K', confidence: 90 }] }; }, (x) => x); assert.deepEqual([n, got.left, got.marks.filter(Boolean).length], [marks.MOST, 5, marks.MOST]); assert.ok(got.marks.slice(10).every(Boolean) && got.marks.slice(5, 10).every((x) => !x), 'the unknown ones give way'); } finally { canvas.width = 0; }
    return 'ok';
  }, 60000);

  /** A legend as a grid, its second row hatched, with a row the catalogue does not know read in one line with its designation, and a street with a letter but no box. */
  function gridLegend() {
    const canvas = document.createElement('canvas'); canvas.width = 900; canvas.height = 700; const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); g.fillStyle = '#fff'; g.fillRect(0, 0, 900, 700); g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const words = [];
    const row = (i, mark, text, colour, together) => { const y = 60 + i * 80; g.fillStyle = colour; g.fillRect(60, y, 120, 80); if (i === 1) { g.save(); g.beginPath(); g.rect(60, y, 120, 80); g.clip(); g.strokeStyle = '#333'; g.lineWidth = 1; for (let x = -80; x < 200; x += 12) { g.beginPath(); g.moveTo(60 + x, y + 80); g.lineTo(140 + x, y); g.stroke(); } g.restore(); } g.fillStyle = '#000'; g.fillText(mark, 120, y + 40); (together ? [mark].concat(text.split(' ')) : text.split(' ')).forEach((w, k) => words.push({ text: w, confidence: 88, box: together && !k ? [100, y + 28, 36, 24] : [230 + (together ? k - 1 : k) * 90, y + 30, 80, 20], line: `5-${i + 1}-1` })); };
    row(0, 'Bs', 'Bostadsändamål', '#f6e27a'); row(1, 'H', 'Handelsändamål', '#e9b98a'); row(2, 'Ga', 'Garageändamål', '#ffffff'); row(3, 'Zx', 'Drakstallar', '#cfe3f7', true);
    g.fillStyle = '#111'; for (let i = 0; i < 5; i++) g.fillRect(60, 60 + i * 80, 640, 3); for (const x of [60, 180, 697]) g.fillRect(x, 60, 3, 323);
    g.fillStyle = '#000'; g.fillText('N', 120, 560); ['N', 'Drottninggatan'].forEach((text, k) => words.push({ text, confidence: 88, box: k ? [230, 550, 160, 20] : [108, 548, 24, 24], line: '6-1-1' }));
    return { canvas, words };
  }
  test('plan reading P-1721: the cells of a grid are boxes too, the hatching is taken away, and an unknown row read in one line with its designation is kept when that stands in a box', async (assert) => {
    const reading = await load(); const datasets = D.require('data/datasets'); const work = D.require('data/plan-work'); const marks = D.require('data/plan-legend-marks'); const { canvas, words } = gridLegend(); const made = [];
    const cut = (y) => { const h = 160; const got = marks.letters(canvas.getContext('2d').getImageData(0, y - 80, 225, h).data, 225, h, { tall: 20, from: 58, to: 102 }); return got && [got.boxed, got.x > 80 && got.x + got.w < 160, got.h > 14 && got.h < 32]; };
    assert.deepEqual([100, 180, 260, 340].map(cut), Array(4).fill([true, true, true])); assert.deepEqual(cut(560), [false, true, true], 'a letter without a box');
    // A letter that looks alike as a capital and a small one is told by its height beside the others (Zx, not ZX).
    assert.deepEqual([marks.cased('ZX', [20, 14]), marks.cased('Zx', [20, 14]), marks.cased('ZX', [20, 20]), marks.cased('BS', [20, 15]), marks.cased('BF II', [20, 20, 20, 20]), marks.cased('X', [14]), marks.cased('OS', [14, 14]), marks.cased('ZX', [20])], ['Zx', 'Zx', 'ZX', 'Bs', 'BF II', 'X', 'OS', 'ZX']);
    // Letters that touch the frame, by themselves or over a hatching, are cut loose from it (P-1695).
    const touching = (draw) => { const c = document.createElement('canvas'); c.width = 225; c.height = 160; const k = c.getContext('2d'); k.fillStyle = '#fff'; k.fillRect(0, 0, 225, 160); k.fillStyle = '#000'; for (const [x, y, w, h] of [[60, 56, 110, 2], [60, 102, 110, 2], [60, 56, 2, 48], [168, 56, 2, 48], [100, 82, 5, 21], [115, 82, 5, 21], [105, 90, 10, 4]]) k.fillRect(x, y, w, h); if (draw) draw(k); const got = marks.letters(k.getImageData(0, 0, 225, 160).data, 225, 160, { tall: 20, from: 58, to: 102 }); c.width = 0; return got && [got.boxed, Math.abs(got.x - 100) < 3, Math.abs(got.w - 20) < 5, Math.abs(got.h - 20) < 5]; };
    assert.deepEqual([touching(), touching((k) => { for (let x = -40; x < 106; x += 9) for (let n = 0; n < 44; n++) if (x + n >= 0 && x + n < 106) k.fillRect(62 + x + n, 58 + n, 1, 1); })], [[true, true, true, true], [true, true, true, true]]);
    // Hatching and lines without a letter give nothing.
    const g = canvas.getContext('2d'); const was = g.getImageData(60, 60, 123, 163); g.fillStyle = '#fff'; g.fillRect(100, 90, 40, 26); g.fillRect(63, 143, 117, 77); g.fillStyle = '#333'; for (let x = 0; x < 200; x += 10) for (let k = 0; k < 77; k++) if (63 + x - k >= 63 && 63 + x - k < 180) g.fillRect(63 + x - k, 143 + k, 1, 1); assert.deepEqual([cut(100), cut(180)], [null, null]); const row = (y, more) => Object.assign({ left: 230, top: y - 10, bottom: y + 10, tall: 20 }, more); const none = await marks.marks(canvas, [row(100), row(180), row(180, { unknown: true })], async () => { throw new Error('nothing to read'); }, (x) => x); assert.deepEqual([none.marks, none.unsure], [[null, null, null], [false, true, false]], 'a hatched box is said not to be read'); g.putImageData(was, 60, 60);
    try {
      const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png')); const pics = await D.require('io/import').runFiles([new File([blob], 'rutnat.png', { type: 'image/png' })], { format: 'images' }, 'Rutnät'); made.push(pics.id);
      const plan = await D.require('data/plan-new').createDetailed({ name: 'Plan med rutnät', kommunkod: '1880', kind: 'older', datumLagakraft: DAY }); made.push(plan.id); const file = (await D.require('data/underlays').filesOf(await datasets.get(pics.id), 'image'))[0].name;
      const said = ['Bs', 'H', 'Ga', 'Zx']; let n = 0; const read = async (_picture, how) => (how && how.line ? { confidence: 90, words: [{ text: said[n++], confidence: 90, box: [40, 20, 40, 40], line: '1-1-1' }] } : { confidence: 88, words });
      await reading.take(plan.id, { id: pics.id, kind: 'image' }, { file, day: DAY, read }); const got = (await work.read(plan.id)).found[0].areas; assert.equal(n, 4, 'the street has no box');
      assert.deepEqual(got.map((a) => [a.original, a.mark, !!a.unknown]), [['Bostadsändamål', 'Bs', false], ['Handelsändamål', 'H', false], ['Garageändamål', 'Ga', false], ['Drakstallar', 'Zx', true]]);
    } finally { canvas.width = 0; for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('plan reading P-1801: letters as thin as the hatching are told from it by the way it runs, and a lone letter as a capital or a small one by the sheet, else by the wording', async (assert) => {
    const reading = await load(); const datasets = D.require('data/datasets'); const work = D.require('data/plan-work'); const marks = D.require('data/plan-legend-marks'); const made = [];
    /** A box drawn with its lines and hatching and strokes of two pixels, and what is found in it: [found, whole letters, the box said to be hatched, faint]. */
    const thin = (strokes, across) => {
      const [w, h] = [225, 160]; const px = new Uint8ClampedArray(4 * w * h).fill(255); const dot = (x, y) => { if (x >= 0 && y >= 0 && x < w && y < h) px.set([0, 0, 0], 4 * (y * w + x)); };
      for (let x = 0; x < w; x++) for (const y of [45, 46, 115, 116]) dot(x, y); for (let y = 0; y < h; y++) for (const x of [60, 61, 180, 181]) dot(x, y);
      for (let x = 62; x < 180; x++) for (let y = 47; y < 115; y++) if ((x + y) % 14 < 2 || (across && (x - y + 280) % 14 < 2)) dot(x, y); const own = []; for (const [x0, y0, x1, y1] of strokes) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let k = 0; k <= n; k++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const [x, y] = [Math.round(x0 + (x1 - x0) * k / n) + a, Math.round(y0 + (y1 - y0) * k / n) + b]; dot(x, y); own.push([x, y]); } }
      const row = /** @type {any} */ ({ tall: 20, from: 58, to: 102 }); const got = marks.letters(px, w, h, row); const has = got && own.filter(([x, y]) => x >= got.x && y >= got.y && x < got.x + got.w && y < got.y + got.h && got.ink[(y - got.y) * got.w + x - got.x]).length / own.length; return [!!got, !!got && has > 0.8 && got.w < 30 && got.h < 30, !!row.hatched, !!got && got.faint];
    };
    const H = [[110, 70, 110, 90], [126, 70, 126, 90], [110, 80, 126, 80]];
    for (const o of [0, 2, 4, 6, 8, 10, 12]) assert.deepEqual(thin(H.map(([a, b, c, d]) => [a + o, b, c + o, d])), [true, true, false, true], 'H moved ' + o);
    assert.deepEqual([thin(H, true), thin([]), thin([], true)], Array(3).fill([false, false, true, false]), 'lines both ways, or nothing in the box: hard to read');
    // Told by the sheet's other letters, when there are enough of them and they are of one size.
    const sheet = [{ mark: 'B', heights: [20] }, { mark: 'Ga', heights: [21, 14] }, { mark: 'e1', heights: [15, 20] }]; assert.deepEqual([20, 14, 17.5].map((h) => marks.caseBy(h, sheet)), ['capital', 'small', '']);
    assert.deepEqual([marks.caseBy(20, sheet.slice(0, 1)), marks.caseBy(20, [{ mark: 'B', heights: [20] }, { mark: 'H', heights: [30] }])], ['', ''], 'too few, or of different sizes');
    // Two boxes with a lone letter each and nothing to compare with: the wording's own designation, else as read and not sure.
    const canvas = document.createElement('canvas'); canvas.width = 1100; canvas.height = 400; const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); g.fillStyle = '#fff'; g.fillRect(0, 0, 1100, 400); g.lineWidth = 2; g.strokeStyle = '#111'; g.fillStyle = '#000'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const words = []; [['Z', 'Mark eller del av vattenområde tillgänglig för allmän gatutrafik', 110], ['O', 'Trollgrottor', 270]].forEach(([mark, text, y], i) => { g.strokeRect(60, y - 24, 110, 48); g.fillText(mark, 115, y); text.split(' ').forEach((w, k) => words.push({ text: w, confidence: 90, box: [220 + k * 90, y - 10, 80, 20], line: `5-1-${i + 1}` })); });
    try {
      const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png')); const pics = await D.require('io/import').runFiles([new File([blob], 'ensamma.png', { type: 'image/png' })], { format: 'images' }, 'Ensamma bokstäver'); made.push(pics.id);
      const plan = await D.require('data/plan-new').createDetailed({ name: 'Plan med ensamma bokstäver', kommunkod: '1880', kind: 'older', datumLagakraft: DAY }); made.push(plan.id); const said = ['Z', 'O']; let n = 0;
      const read = async (_picture, how) => (how && how.line ? { confidence: 90, words: [{ text: said[n++], confidence: 90, box: [40, 20, 40, 40], line: '1-1-1' }] } : { confidence: 90, words });
      await reading.take(plan.id, { id: pics.id, kind: 'image' }, { file: 'ensamma.png', day: DAY, read }); assert.deepEqual((await work.read(plan.id)).found[0].areas.map((a) => [a.mark, a.conf]), [['z', 90], ['O', marks.FAINT]]);
    } finally { canvas.width = 0; for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('plan reading P-1497: stopped in the middle of a page, the reading ends at once and keeps the pages read before', async (assert) => {
    const reading = await load(); const datasets = D.require('data/datasets'); const work = D.require('data/plan-work'); const made = [];
    try {
      const pics = await D.require('io/import').runFiles([await D.require('tests/fixtures/plan-sheet').file('avbruten.png')], { format: 'images' }, 'Avbruten'); made.push(pics.id);
      const plan = await D.require('data/plan-new').createDetailed({ name: 'Avbruten plan', kommunkod: '1880', kind: 'older', datumLagakraft: DAY }); made.push(plan.id);
      const file = (await D.require('data/underlays').filesOf(await datasets.get(pics.id), 'image'))[0].name; const source = { id: pics.id, kind: 'image' };
      const words = 'Med B betecknat område får användas endast för bostadsändamål.'.split(' ').map((text, i) => ({ text, confidence: 91, box: [100 + i * 80, 200, 70, 20], line: '1-1-1' }));
      const first = await reading.take(plan.id, source, { file, day: DAY, signal: { stop: false, end: new AbortController() }, read: async () => ({ confidence: 91, words }) }); assert.deepEqual(first, { found: 1, pages: 1, boxesLeft: 0 });
      const kept = JSON.stringify((await work.read(plan.id)).found); const stop = { stop: false, end: new AbortController() }; let answer = /** @type {any} */ (null);
      const going = reading.take(plan.id, source, { file, day: DAY, signal: stop, read: () => { setTimeout(() => { stop.stop = true; stop.end.abort(); }, 0); return new Promise((resolve) => { answer = resolve; }); } });
      const got = await Promise.race([going, new Promise((resolve) => setTimeout(() => resolve('still waiting'), 10000))]); assert.deepEqual(got, { found: 0, pages: 0, boxesLeft: 0 }, 'ended while the page was read');
      // The engine's answer that comes afterwards is nobody's.
      answer({ confidence: 91, words: words.map((w) => Object.assign({}, w, { text: w.text === 'B' ? 'G' : w.text })) }); await new Promise((r) => setTimeout(r, 200)); assert.equal(JSON.stringify((await work.read(plan.id)).found), kept);
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  // ---- a person's way ----
  const { part, end } = journey('an old plan\'s provisions read', test);
  part('from a text and a picture, taken, changed first and left out', async (assert, p, at) => {
    await load(); const datasets = D.require('data/datasets'); const work = D.require('data/plan-work'); const sheet = D.require('tests/fixtures/plan-sheet'); const { t } = D.require('ui/i18n');
    const doc = await p.takeIn([new File([TEXT.join('\n\n')], 'bestammelser.md', { type: 'text/markdown' })]); at.made.push(doc.id);
    const plan = await D.require('data/plan-new').createDetailed({ name: 'Stadsplan att läsa', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumAntagande: DAY, datumLagakraft: DAY }); at.made.push(plan.id);
    const notes = () => work.read(plan.id); const left = () => p.see('[data-planread-one]'); const shown = async () => { await waitFor(() => left() && p.see('[data-planread-edit]'), 20000, 'a proposal'); return p.see('[data-planread-text]').textContent; };
    await p.open(plan.id); await waitFor(() => p.see('[data-plandig-step="provisions"]'), 20000, 'the steps'); await p.press(() => p.see('[data-plandig-step="provisions"] .dm-list-item'), 'the provisions');
    await p.until('[data-planread-run]', 'the way to read'); await p.choose('[data-planread-source]', new RegExp('bestammelser'), 'the text'); await p.press('[data-planread-run]');
    // Six: the five provisions and the row that the catalogue knows; the street is none.
    await waitFor(async () => (await notes()).found.some((f) => f.key === 'read' && f.areas.length === 6), 20000, 'read'); assert.equal((await notes()).provisions.length, 0, 'nothing is in the list yet'); assert.equal(p.asked.length, 0, 'nothing was asked of the network');
    assert.ok(/bostadsändamål/.test(await shown())); assert.equal(p.see('[data-planread-level]').getAttribute('data-planread-level'), 'sure');
    await p.press('[data-planread-take]'); await waitFor(async () => (await notes()).provisions.length === 1 && /handels/.test(await shown()), 15000, 'the next one'); const [first] = (await notes()).provisions; assert.deepEqual([first.mark, first.choice, first.by, first.turn], ['B', 'current', 'text', 'reworded']);
    // Trade: the provision for old wordings, with the reason asked for.
    assert.ok(!p.see('[data-planread-take]'), 'not as it is'); await p.press('[data-planread-edit]'); await p.until('[data-plandig-dialog]', 'the provision\'s dialog'); assert.equal(p.see('[data-plandig="choice"]').value, 'older');
    await p.write('[data-plandig="reason"]', 'eftersom handel har bytt innebörd'); await p.press('.dm-dialog-actions dm-button[variant="primary"]'); await waitFor(async () => (await notes()).provisions.length === 2, 15000, 'taken'); assert.equal((await notes()).provisions[1].choice, 'older');
    await waitFor(async () => /punktprickning/.test(await shown()), 15000, 'the dotted ground'); await p.press('[data-planread-leave]'); await waitFor(() => p.see('[data-planread-showout]'), 15000, 'left out'); assert.ok(p.see('[data-planread-count]').textContent.includes(t('planread.count', { left: 3, ok: 2, out: 1 })), p.see('[data-planread-count]').textContent);
    // The same document read again: what was answered stays answered.
    await p.press('[data-planread-run]'); await waitFor(() => !p.see('[data-planread-stop]') && p.see('[data-planread-run]'), 20000, 'read again'); const states = D.require('data/plan-reading').readings(await notes()).map((x) => x.state).sort(); assert.deepEqual(states, ['', '', '', 'ok', 'ok', 'out']);
    // A picture, whose words the engine gives with their places.
    const pics = await D.require('io/import').runFiles([await sheet.file('bestammelser.png')], { format: 'images' }, 'Bestämmelser som bild'); at.made.push(pics.id);
    // What is taken in is chosen by the shell, a little later: the person goes back to the plan.
    await waitFor(() => p.shell.store.get().selectedId === pics.id, 15000, 'the picture chosen'); await p.open(plan.id);
    const engine = await D.ensure(['ocr'], () => D.require('engines/ocr')); const words = 'Med G betecknat område får användas endast för garageändamål.'.split(' ').map((text, i) => ({ text, confidence: 91, box: [100 + i * 80, 200, 70, 20], line: '1-1-1' })); engine.setEngine(async () => ({ text: '', confidence: 91, words }));
    try {
      await waitFor(() => { if (p.see('[data-planread-source]')) return true; const closed = p.see('[data-plandig-step="provisions"] .dm-list-item[aria-expanded="false"]'); if (closed) closed.click(); return false; }, 20000, 'the provisions again'); await p.choose('[data-planread-source]', /Bestämmelser som bild/, 'the picture'); await p.press('[data-planread-run]');
      await waitFor(async () => (await notes()).found[0].areas.some((a) => /garage/.test(a.original)), 20000, 'the picture read');
      // Stopped in the middle of a page that is never read through, the person has the way to read back at once, and what was read stays (P-1497).
      const before = JSON.stringify((await notes()).found); engine.setEngine(() => new Promise(() => {})); await p.press('[data-planread-run]'); await p.press('[data-planread-stop]');
      await waitFor(() => p.see('[data-planread-run]') && !p.see('[data-planread-stop]'), 5000, 'stopped'); assert.equal(JSON.stringify((await notes()).found), before, 'nothing of half a page');
    } finally { engine.setEngine(null); }
    for (let i = 0; i < 5 && !/garage/.test(await shown()); i++) await p.press('[data-planread-next]');
    await waitFor(() => p.see('[data-planread-piece="done"]'), 15000, 'the piece of the picture'); const had = (await notes()).provisions.length; await p.press(() => p.see('[data-planread-take]') || p.see('[data-planread-edit]'), 'taken');
    await waitFor(async () => p.see('[data-plandig-dialog]') || (await notes()).provisions.length > had, 15000, 'its dialog, or taken');
    if (p.see('[data-plandig-dialog]')) { if (!p.see('[data-plandig="reason"]').hidden) await p.write('[data-plandig="reason"]', 'eftersom ordet har bytt innebörd'); await p.press('.dm-dialog-actions dm-button[variant="primary"]'); }
    await waitFor(async () => (await notes()).provisions.length === had + 1, 15000, 'in the list'); const last = (await notes()).provisions[had]; assert.deepEqual([last.place.dataset, last.place.box.length], [pics.id, 4]);
    assert.equal((await datasets.get(plan.id)).rowCount || 0, (await datasets.allRows(plan.id)).length, 'the plan itself is as it was');
  }, 180000);
  part('a map sheet\'s legend: the button reads each box as one row, says how far it has come, and what the catalogue does not know is no proposal', async (assert, p, at) => {
    await load(); const work = D.require('data/plan-work'); const { t } = D.require('ui/i18n'); const { canvas, words } = legend(); const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png')); canvas.width = 0;
    const pics = await D.require('io/import').runFiles([new File([blob], 'forklaring.png', { type: 'image/png' })], { format: 'images' }, 'Kartblad'); at.made.push(pics.id); await waitFor(() => p.shell.store.get().selectedId === pics.id, 15000, 'the picture chosen');
    const plan = await D.require('data/plan-new').createDetailed({ name: 'Plan med kartblad', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumAntagande: DAY, datumLagakraft: DAY }); at.made.push(plan.id);
    const engine = await D.ensure(['ocr'], () => D.require('engines/ocr')); const asked = []; const said = ['Bs', 'H', '?', 'Zx']; const labels = []; let first = ''; const boxes = D.require('data/plan-legend-marks'); const most = boxes.MOST;
    engine.setEngine(async (_picture, options) => { asked.push(!!options.line); const line = p.see('[data-planread-say]'); if (!options.line) { first = line ? line.textContent : ''; return { text: '', confidence: 88, words }; } const now = p.see('[data-planread-say="boxes"]'); labels.push(now ? now.textContent : ''); return { text: '', confidence: 90, words: [{ text: said[labels.length - 1], confidence: 90, box: [40, 20, 40, 40], line: '1-1-1' }] }; });
    try {
      await p.open(plan.id); await waitFor(() => p.see('[data-plandig-step="provisions"]'), 20000, 'the steps'); await waitFor(() => { if (p.see('[data-planread-source]')) return true; const closed = p.see('[data-plandig-step="provisions"] .dm-list-item[aria-expanded="false"]'); if (closed) closed.click(); return false; }, 20000, 'the provisions'); await p.choose('[data-planread-source]', /Kartblad/, 'the sheet'); await p.press('[data-planread-run]');
      await waitFor(async () => (await work.read(plan.id)).found.some((f) => f.key === 'read' && f.areas.length === 5) && p.see('[data-planread-one]'), 20000, 'read'); assert.deepEqual(asked, [false, true, true, true, true], 'the sheet, then each box as one row'); assert.equal(first, t('planread.busy'), 'what is going on stands there from the start'); assert.deepEqual(labels, [1, 2, 3, 4].map((n) => t('planread.busy.boxes', { n, all: 4 }))); assert.ok(!p.see('[data-planread-boxesleft]') && most === 120);
      assert.ok(p.see('[data-planread-count]').textContent.includes(t('planread.count.unknown', { n: 1 })), p.see('[data-planread-count]').textContent); assert.ok(!p.see('[data-planread-unknown]'), 'the known ones first');
      await p.press('[data-planread-prev]'); await waitFor(() => p.see('[data-planread-text]').textContent === 'Drakstallar' && !p.see('[data-planread-unsure]'), 15000, 'the last'); await p.press('[data-planread-prev]'); await waitFor(() => p.see('[data-planread-unsure]') && p.see('[data-planread-text]').textContent === 'Garageändamål', 15000, 'the box that could not be read'); await p.press('[data-planread-next]'); await waitFor(() => p.see('[data-planread-text]').textContent === 'Drakstallar' && p.see('[data-planread-edit]'), 15000, 'the last one'); assert.ok(p.see('[data-planread-unknown]') && !p.see('[data-planread-take]'), 'not to be taken as it is'); assert.equal((await work.read(plan.id)).provisions.length, 0, 'no rule by itself');
    } finally { engine.setEngine(null); }
  }, 120000);
  part('a map sheet with more than 120 boxes: the panel says how many were not read', async (assert, p, at) => {
    await load(); const work = D.require('data/plan-work'); const { t } = D.require('ui/i18n'); const marks = D.require('data/plan-legend-marks'); const count = marks.MOST + 5; const canvas = document.createElement('canvas'); canvas.width = 700; canvas.height = count * 40; const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); g.fillStyle = '#000'; g.strokeStyle = '#000'; g.lineWidth = 2; g.font = 'bold 18px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const words = Array.from({ length: count }, (_x, i) => { const y = i * 40 + 20; g.strokeRect(60, y - 14, 60, 28); g.fillText('K', 90, y); return { text: 'Handelsändamål', confidence: 88, box: [160, y - 8, 150, 16], line: `${i + 1}-1-1` }; }); const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png')); canvas.width = 0;
    const pics = await D.require('io/import').runFiles([new File([blob], 'manga.png', { type: 'image/png' })], { format: 'images', originals: true }, 'Många rutor'); at.made.push(pics.id); await waitFor(() => p.shell.store.get().selectedId === pics.id, 15000, 'the picture chosen');
    const plan = await D.require('data/plan-new').createDetailed({ name: 'Plan med många rutor', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumAntagande: DAY, datumLagakraft: DAY }); at.made.push(plan.id); const engine = await D.ensure(['ocr'], () => D.require('engines/ocr')); let n = 0;
    engine.setEngine(async (_picture, options) => { if (!options.line) return { text: '', confidence: 88, words }; n++; return { text: '', confidence: 90, words: [{ text: 'K', confidence: 90, box: [40, 20, 40, 40], line: '1-1-1' }] }; });
    try {
      await p.open(plan.id); await waitFor(() => p.see('[data-plandig-step="provisions"]'), 20000, 'the steps'); await waitFor(() => { if (p.see('[data-planread-source]')) return true; const closed = p.see('[data-plandig-step="provisions"] .dm-list-item[aria-expanded="false"]'); if (closed) closed.click(); return false; }, 20000, 'the provisions'); await p.choose('[data-planread-source]', /Många rutor/, 'the sheet'); await p.press('[data-planread-run]');
      const note = await waitFor(() => p.see('[data-planread-boxesleft]'), 60000, 'the note'); assert.deepEqual([n, note.getAttribute('data-planread-boxesleft'), note.textContent], [marks.MOST, '5', t('planread.boxes.left', { n: 5, most: marks.MOST })]); assert.ok(!p.see('[data-planread-say]') && (await work.read(plan.id)).found.length === 1, 'done');
    } finally { engine.setEngine(null); }
  }, 120000);
  part('a sheet taken in without its original: the panel says that the reduced copy was read (P-1802)', async (assert, p, at) => {
    await load(); const { t, formatNumber } = D.require('ui/i18n'); const canvas = document.createElement('canvas'); canvas.width = 2000; canvas.height = 300; const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); g.fillStyle = '#fff'; g.fillRect(0, 0, 2000, 300); const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png')); canvas.width = 0;
    const pics = await D.require('io/import').runFiles([new File([blob], 'kopia.png', { type: 'image/png' })], { format: 'images' }, 'Förminskad karta'); at.made.push(pics.id); await waitFor(() => p.shell.store.get().selectedId === pics.id, 15000, 'the picture chosen');
    const plan = await D.require('data/plan-new').createDetailed({ name: 'Plan med förminskad karta', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumAntagande: DAY, datumLagakraft: DAY }); at.made.push(plan.id); const engine = await D.ensure(['ocr'], () => D.require('engines/ocr'));
    engine.setEngine(async () => ({ text: '', confidence: 91, words: 'Med B betecknat område får användas endast för bostadsändamål.'.split(' ').map((text, i) => ({ text, confidence: 91, box: [100 + i * 80, 100, 70, 20], line: '1-1-1' })) }));
    try {
      await p.open(plan.id); await waitFor(() => p.see('[data-plandig-step="provisions"]'), 20000, 'the steps'); await waitFor(() => { if (p.see('[data-planread-source]')) return true; const closed = p.see('[data-plandig-step="provisions"] .dm-list-item[aria-expanded="false"]'); if (closed) closed.click(); return false; }, 20000, 'the provisions'); await p.choose('[data-planread-source]', /Förminskad/, 'the sheet'); await p.press('[data-planread-run]');
      const note = await waitFor(() => p.see('[data-planread-small]'), 60000, 'the note'); assert.equal(note.textContent, t('planscan.small.read', { n: formatNumber(1600) }));
    } finally { engine.setEngine(null); }
  }, 120000);
  end();
})();
