// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the pictures an AI or a program on the computer gets (P-2861, B-415, B-416): one yes for a session and a dataset, for the
 * pictures the app draws itself; a photo, a scan or a page asked about every time; when a yes ends; that a no, a cancel and a caller
 * without `pictures` hand nothing out; the size of a picture; the row in the log; the dialog; the maps, the parts and the pages. Made-up
 * data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); commands.setStrict(true);
  const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
  const answers = () => D.require('data/picture-answers');
  const start = () => D.ensure(['flows', 'plan', 'raster', 'bearbeta', 'import']);
  const canvasBlob = (w, h, type = 'image/png', paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); g.fillStyle = '#ff0000'; g.fillRect(0, 0, w, h); if (paint) paint(g); return /** @type {Promise<Blob>} */ (new Promise((resolve) => { c.toBlob(resolve, type, 0.9); })); };
  const square = (w, s, e, n) => JSON.stringify({ type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
  /** A layer of one square, 15 to 15.002 east and 60 to 60.001 north. */
  const layer = (name) => datasets.create({ name, columns: [{ name: 'namn', type: 'text' }, { name: 'geometri', type: 'text' }], rows: [['Ruta', square(15, 60, 15.002, 60.001)]] });
  const plan = (name) => datasets.create({ name, kind: 'plan', columns: ['objektid', 'objekttyp', 'beteckning', 'formulering', 'farg', 'geometri'].map((n) => ({ name: n, type: 'text' })), rows: [['o1', 'anvandning', 'B', 'Bostäder', 'brun', square(15, 60, 15.004, 60.002)]] });
  /** An orthophoto round the same place, wholly red. */
  const photo = async (name) => D.require('data/raster').fromView({ blob: await canvasBlob(300, 200, 'image/jpeg'), type: 'image/jpeg', bounds: [[60.003, 14.998], [59.998, 15.006]], width: 300, height: 200, grid: 3857, resolution: 0.25, items: [], years: [2025], attribution: 'Prov' }, { name, preset: await D.require('viz/orthophotos').get('ortho-se') });
  /** Someone who takes pictures; `said` is what the person was asked, `answer` what the person says. */
  const caller = (more = {}) => { const by = Object.assign({ view: {}, session: 's1', to: 'Provprogrammet', answer: true, said: /** @type {any[]} */ ([]) }, more); by.ask = more.ask || (async (what) => { by.said.push(what); return by.answer; }); return by; };
  const bridge = { way: 'bridge', name: 'Provprogrammet', version: '1' };
  const run = (name, args, by, o = {}) => commands.run(name, args, Object.assign({ ai: true, by: bridge, pictures: by, approve: async () => { throw new Error('a picture is no writing command'); } }, o));
  const mapOf = (ds, by, more = {}, o = {}) => run('render_map', Object.assign({ dataset: ds.id || ds, bounds: null, background: null }, more), by, o);
  /** The colour at a place of a picture, from 0 to 1 from its upper left corner. */
  async function colourAt(image, points) {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(image.base64), (c) => c.charCodeAt(0))], { type: image.mime_type })); assertSame([bitmap.width, bitmap.height], [image.width, image.height]);
    const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); g.drawImage(bitmap, 0, 0);
    return points.map(([x, y]) => Array.from(g.getImageData(Math.round(x * (c.width - 1)), Math.round(y * (c.height - 1)), 1, 1).data.slice(0, 3)));
  }
  const assertSame = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} is not ${JSON.stringify(b)}`); };
  const white = (p) => p.every((v) => v > 250); const reddish = (p) => p[0] > 150 && p[1] < 90 && p[2] < 90;

  test('pictures: one yes holds for the session and the dataset, and another session, another control, another dataset or none at all asks again', async (assert) => {
    await start(); answers().forget(); const a = await layer('Bildprov ett'); const b = await layer('Bildprov två');
    try {
      const by = caller(); const first = await mapOf(a, by); assert.ok(first.ok, first.error);
      assert.deepEqual([first.result.image.mime_type, by.said.length, by.said[0].to, by.said[0].photo, by.said[0].lasts, by.said[0].datasets], ['image/png', 1, 'Provprogrammet', false, true, ['Bildprov ett']]);
      assert.equal(by.said[0].image.base64, first.result.image.base64, 'the person sees the very picture that goes');
      assert.ok((await mapOf(a, by, { bounds: [15, 60, 15.001, 60.001] })).result.image, 'another part of the same'); assert.equal(by.said.length, 1, 'asked once');
      assert.ok((await mapOf(b, by)).ok); assert.equal(by.said.length, 2, 'another dataset');
      const other = caller({ view: by.view, session: 's2' }); await mapOf(a, other); assert.equal(other.said.length, 1, 'another program with the same name');
      const later = caller({ session: 's1' }); await mapOf(a, later); assert.equal(later.said.length, 1, 'the control turned off and on again');
      const nameless = caller({ session: '' }); await mapOf(a, nameless); await mapOf(a, nameless); assert.deepEqual([nameless.said.length, nameless.said[0].lasts], [2, false], 'without a session every picture is asked about');
      await mapOf(a, by); assert.equal(by.said.length, 2, 'the first yes still holds');
    } finally { await datasets.remove(a.id); await datasets.remove(b.id); }
    return 'ok';
  }, 60000);

  test('pictures: a yes belongs to the program that got it, and holds for all the runs of one that says its name (P-3044)', async (assert) => {
    await start(); answers().forget(); const a = await layer('Bildprov namn');
    try {
      const first = caller({ session: 'samma', to: 'Husprogrammet' }); await mapOf(a, first); await mapOf(a, first); assert.deepEqual([first.said.length, first.said[0].lasts], [1, true], 'asked once');
      const next = caller({ view: first.view, session: 'samma', to: 'Husprogrammet' }); await mapOf(a, next); assert.equal(next.said.length, 0, 'its next run');
      const other = caller({ view: first.view, session: 'samma', to: 'Vägprogrammet' }); await mapOf(a, other); assert.deepEqual([other.said.length, other.said[0].to], [1, 'Vägprogrammet'], 'another program has none of it');
      const nameless = caller({ view: first.view, session: '', to: 'dataspatium.py' }); await mapOf(a, nameless); assert.deepEqual([nameless.said.length, nameless.said[0].lasts], [1, false], 'one without a name is told that the yes is for this picture');
    } finally { await datasets.remove(a.id); }
    return 'ok';
  }, 60000);

  test('pictures: a yes ends when the dataset is replaced, trashed or fetched anew, not by a step taken in it', async (assert) => {
    await start(); const a = await layer('Bytesprov'); const twin = await layer('Bytesprov ny'); const by = caller();
    try {
      await mapOf(a, by); assert.equal(by.said.length, 1);
      await D.require('data/recipes').apply(a.id, 'rename_column', { column: 'namn', name: 'titel' }); await mapOf(a, by); assert.equal(by.said.length, 1, 'a step of one\'s own is the same dataset');
      await datasets.flushSaves(); await datasets.replaceBytes(a.id, await datasets.exportBytes(twin.id)); const again = await mapOf(a, by); assert.ok(again.ok, again.error); assert.equal(by.said.length, 2, 'replaced');
      await mapOf(a, by); assert.equal(by.said.length, 2);
      await datasets.trash([a.id]); await datasets.restore([a.id]); await mapOf(a, by); assert.equal(by.said.length, 3, 'taken away and brought back');
    } finally { await datasets.remove(a.id); await datasets.remove(twin.id); }
    return 'ok';
  }, 60000);

  test('pictures: a photo, a scan and a page are asked about every time, also under a plan the person has said yes to', async (assert) => {
    await start(); const p = await plan('Fotoplan'); const r = await photo('Fotounderlag'); const by = caller(); const made = [p.id, r.id];
    try {
      const alone = await mapOf(p, by); assert.ok(alone.ok, alone.error); assert.deepEqual([by.said.length, by.said[0].photo], [1, false]);
      const [mid, corner] = await colourAt(alone.result.image, [[0.5, 0.5], [0.01, 0.01]]); assert.ok(!white(mid) && white(corner), 'the plan in its colour on white: ' + mid + ' / ' + corner);
      for (let i = 2; i < 4; i++) {
        const over = await mapOf(p, by, { background: r.id }); assert.ok(over.ok, over.error); assert.deepEqual([by.said.length, by.said[i - 1].photo, by.said[i - 1].lasts, by.said[i - 1].datasets], [i, true, false, ['Fotoplan', 'Fotounderlag']]);
        const [edge] = await colourAt(over.result.image, [[0.01, 0.5]]); assert.ok(reddish(edge), 'the photo lies under the plan: ' + edge);
      }
      await mapOf(p, by); assert.equal(by.said.length, 3, 'the plan alone still has its yes');
      await mapOf(r, by); await mapOf(r, by); assert.deepEqual([by.said.length, by.said[4].photo], [5, true], 'the raster itself');
      const doc = await D.require('io/import').runFiles([new File([D.require('tests/fixtures/plan-pdf').pdf()], 'Blad.pdf', { type: 'application/pdf' })], { format: 'documents' }, 'Bildblad'); made.push(doc.id);
      const page = { dataset: doc.id, file: null, page: null, bounds: null }; const one = await run('render_page', page, by); assert.ok(one.ok, one.error); await run('render_page', page, by);
      assert.deepEqual([by.said.length, by.said[6].photo], [7, true], 'a page of a document');
    } finally { for (const id of made) await datasets.remove(id); }
    return 'ok';
  }, 90000);

  test('pictures: a no, no one to ask, a cancel and a yes that comes too late hand nothing out and are not remembered', async (assert) => {
    await start(); const a = await layer('Nejprov'); const log = D.require('data/ai-log'); await log.clear();
    const entry = async () => { await commands.looked(); return (await log.list()).entries.find((e) => e.command === 'render_map'); };
    try {
      let waits = false; const by = caller({ answer: false }); const plain = by.ask; by.ask = async (what) => { waits = log.running().some((e) => e.command === 'render_map' && e.asking); return plain(what); };
      const no = await mapOf(a, by); assert.ok(waits && !(await entry()).asking, 'the top bar says that it waits for the person while it does'); assert.deepEqual([no.ok, no.refused, no.error, no.result], [false, true, t('pictures.err.refused'), undefined]);
      const row = await entry(); assert.deepEqual([row.image.sent, row.image.datasets, row.image.to], [false, ['Nejprov'], 'Provprogrammet'], 'the log says that it was not handed out');
      await mapOf(a, by); assert.equal(by.said.length, 2, 'a no is no answer to the next question');
      for (const ask of [undefined, async () => 'yes', async () => { throw new Error('closed'); }]) { const odd = caller(); odd.ask = ask; const got = await mapOf(a, odd); assert.ok(!got.ok && got.refused, String(ask)); }
      const stop = new AbortController(); const late = caller({ ask: async () => { stop.abort(); return true; } }); const got = await mapOf(a, late, {}, { signal: stop.signal }); assert.ok(!got.ok && !got.result, 'stopped while the question stood open');
      assert.equal(answers().has(late, [await datasets.get(a.id)]), false, 'and the yes is not kept');
      by.answer = true; const yes = await mapOf(a, by); assert.ok(yes.ok, yes.error); const sent = await entry(); assert.deepEqual([sent.image.sent, sent.image.photo, sent.image.width], [true, false, yes.result.image.width]);
      assert.ok(!JSON.stringify(await log.list()).includes(yes.result.image.base64.slice(0, 200)), 'the picture itself is not in the log');
      // The person's own code and a flow take the file; nobody is asked, and no picture is in the answer.
      const own = await commands.run('render_map', { dataset: a.id, bounds: null, background: null }, { trusted: true }); assert.ok(own.ok && own.result.file && !own.result.image, own.error);
      const inFlow = await commands.run('run_plan', { name: 'Bildplan', steps: JSON.stringify([{ type: 'command', params: { command: 'render_map', args: { dataset: a.id } } }]) }, { ai: true, by: bridge, pictures: by, approve: async () => true });
      assert.ok(inFlow.ok && inFlow.result.ok && !JSON.stringify(inFlow.result).includes('base64'), 'a plan answers with files: ' + inFlow.error); assert.equal(by.said.length, 3);
    } finally { await datasets.remove(a.id); await log.clear(); }
    return 'ok';
  }, 60000);

  test('pictures: a picture too heavy or too large is made smaller, and what is no picture is not handed out', async (assert) => {
    await start(); const p = answers(); const a = await layer('Storleksprov');
    try {
      const noise = await canvasBlob(3000, 1500, 'image/png', (g) => { const d = g.createImageData(3000, 1500); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = Math.random() * 256; d.data[i + 1] = Math.random() * 256; d.data[i + 2] = Math.random() * 256; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); });
      const { image } = await p.show(noise, { datasets: [a], shows: 'Brus' }, caller());
      assert.ok(image.base64.length <= p.MOST && image.mime_type === 'image/jpeg' && Math.max(image.width, image.height) <= p.SIDE && Math.abs(image.width / image.height - 2) < 0.02, `${image.mime_type} ${image.width} × ${image.height}, ${image.base64.length}`);
      const small = (await p.show(await canvasBlob(40, 30), { datasets: [a], shows: 'Liten' }, caller())).image; assert.deepEqual([small.mime_type, small.width, small.height], ['image/png', 40, 30]);
      const by = caller(); assert.deepEqual(await p.show(new Blob(['%PDF-'], { type: 'application/pdf' }), { datasets: [a], shows: 'Fil' }, by), {}); assert.equal(by.said.length, 0);
      return `${image.width} × ${image.height}`;
    } finally { await datasets.remove(a.id); }
  }, 60000);

  test('pictures: render_map answers with its place, draws a part, a DXF drawing in its own units, and says why it cannot', async (assert) => {
    await start(); const a = await layer('Platsprov'); const made = [a.id]; const by = caller();
    try {
      const whole = (await mapOf(a, by)).result; assert.deepEqual([whole.crs, whole.unit, /\.png$/.test(whole.file)], ['EPSG:3006', 'm', true]);
      const geo = D.require('data/geo'); const at = geo.fromWgs84(15.001, 60.0005, 3006); const [w, s, e, n] = whole.bounds; assert.ok(w < at[0] && e > at[0] && s < at[1] && n > at[1] && e - w > 100 && e - w < 140, JSON.stringify(whole.bounds));
      assert.ok(Math.abs(whole.units_per_pixel * whole.image.width - (e - w)) < 0.01, 'a pixel\'s size');
      // The left half of the square, asked for in metres: the picture covers what was asked and its colour ends where the square does.
      const west = geo.fromWgs84(15, 60.0005, 3006); const part = await mapOf(a, by, { bounds: [west[0] - 20, west[1] - 10, west[0] + 20, west[1] + 10] }); assert.ok(part.ok, part.error);
      const [out, inside] = await colourAt(part.result.image, [[0.25, 0.5], [0.75, 0.5]]); assert.ok(white(out) && !white(inside), 'the edge lies in the middle: ' + out + ' / ' + inside);
      assert.ok(part.result.bounds.every((v, i) => Math.abs(v - [west[0] - 20, west[1] - 10, west[0] + 20, west[1] + 10][i]) < 0.1), JSON.stringify(part.result.bounds));
      const line = (y) => [0, 'LINE', 8, '0', 10, 0, 20, y, 11, 100, 21, y]; const dxf = [0, 'SECTION', 2, 'ENTITIES', line(10), line(60), 0, 'ENDSEC', 0, 'EOF'].flat().join('\r\n') + '\r\n';
      const drawing = await D.require('io/import').run(new File([dxf], 'linjer.dxf'), { format: 'model' }, null, 'Linjeritning'); made.push(drawing.id);
      const d = await mapOf(drawing, by); assert.ok(d.ok, d.error); assert.ok(d.result.crs === null && d.result.bounds[0] <= 0 && d.result.bounds[2] >= 100 && d.result.bounds[1] <= 10 && d.result.bounds[3] >= 60, JSON.stringify(d.result.bounds));
      const low = await mapOf(drawing, by, { bounds: [40, 5, 60, 15] }); const column = await colourAt(low.result.image, Array.from({ length: 1500 }, (_x, i) => [0.5, i / 1499])); const dark = column.map((p, i) => [p, i]).filter(([p]) => p.some((v) => v < 200)).map(([, i]) => i / 1499);
      assert.ok(dark.length && dark.every((y) => Math.abs(y - 0.5) < 0.05), 'the line at 10 in the middle: ' + dark);
      const table = await datasets.create({ name: 'Utan plats', columns: [{ name: 'x', type: 'text' }], rows: [['a']] }); made.push(table.id);
      const model = await D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText()], 'Hus.ifc'), { format: 'ifc' }, null, 'Bildhus'); made.push(model.id);
      for (const [ds, more, key, p] of /** @type {any[]} */ ([[table, {}, 'commands.err.map.places', { name: 'Utan plats' }], [model, {}, 'pictures.err.model', { name: 'Bildhus' }], [a, { bounds: [5, 5, 1, 1] }, 'pictures.err.bounds'], [a, { background: table.id }, 'pictures.err.background', { name: 'Utan plats' }]])) {
        const bad = await mapOf(ds, by, more); assert.equal(bad.error, t(key, p));
      }
    } finally { for (const id of made) await datasets.remove(id); }
    return 'ok';
  }, 90000);

  test('pictures: render_page draws a page in millimetres and a picture in its pixels, whole or a part', async (assert) => {
    await start(); const made = []; const by = caller();
    try {
      const doc = await D.require('io/import').runFiles([new File([D.require('tests/fixtures/plan-pdf').pdf()], 'Plan.pdf', { type: 'application/pdf' })], { format: 'documents' }, 'Sidprov'); made.push(doc.id);
      const page = (ds, more) => run('render_page', Object.assign({ dataset: ds.id, file: null, page: null, bounds: null }, more), by);
      const whole = await page(doc); assert.ok(whole.ok, whole.error); const r = whole.result; assert.deepEqual([r.shows, r.page, r.pages, r.unit, r.size.map(Math.round), r.bounds.map(Math.round)], ['Plan.pdf', 1, 1, 'mm', [420, 297], [0, 0, 420, 297]]);
      const cut = await page(doc, { bounds: [100, 90, 200, 160] }); assert.ok(cut.ok, cut.error); const part = cut.result; assert.deepEqual(part.bounds, [100, 90, 200, 160]); assert.ok(Math.abs(part.image.width / part.image.height - 100 / 70) < 0.02 && part.units_per_pixel < r.units_per_pixel / 2, `finer than the whole: ${part.units_per_pixel} and ${r.units_per_pixel}`);
      // The house's outer wall stands in the part's lower left corner and nothing outside it.
      const around = await colourAt((await page(doc, { bounds: [60, 50, 90, 80] })).result.image, [[0.5, 0.5]]); assert.ok(white(around[0]), 'beside the house');
      for (const [more, key, p] of /** @type {any[]} */ ([[{ page: 2 }, 'commands.underlay.err.page', { n: 2, of: 1 }], [{ file: 'x.pdf' }, 'commands.underlay.err.file', { name: 'x.pdf', list: 'Plan.pdf' }], [{ bounds: [500, 0, 600, 10] }, 'pictures.err.part', { width: 420, height: 297 }]])) assert.equal((await page(doc, more)).error, t(key, p));
      // A picture red to the left and blue to the right.
      const blob = await canvasBlob(80, 60, 'image/jpeg', (g) => { g.fillStyle = '#0000ff'; g.fillRect(40, 0, 40, 60); }); const album = await D.require('io/import').runFiles([new File([await blob.arrayBuffer()], 'tva.jpg', { type: 'image/jpeg' })], { format: 'images' }, 'Bildprovalbum'); made.push(album.id);
      const right = await page(album, { bounds: [50, 10, 80, 50] }); assert.ok(right.ok, right.error); assert.deepEqual([right.result.unit, right.result.size, right.result.bounds], ['px', [80, 60], [50, 10, 80, 50]]);
      const [blue] = await colourAt(right.result.image, [[0.5, 0.5]]); assert.ok(blue[2] > 200 && blue[0] < 60, 'the right half: ' + blue);
      const table = await layer('Ingen sida'); made.push(table.id); assert.equal((await page(table)).error, t('pictures.err.page.kind', { name: 'Ingen sida' }));
    } finally { for (const id of made) await datasets.remove(id); }
    return 'ok';
  }, 90000);

  test('pictures: the dialog shows the picture, whom it goes to and how long a yes holds; Avbryt, Escape and a cancelled command are a no', async (assert) => {
    await D.ensure(['flows', 'assistant']); const ask = D.require('ui/picture-ask').ask;
    const blob = await canvasBlob(40, 30); const image = { mime_type: 'image/png', base64: D.require('platform/text').base64Of(await blob.arrayBuffer()), width: 40, height: 30 };
    const what = (more = {}) => Object.assign({ image, shows: '<b>Karta</b>', photo: false, to: '<i>Program</i>', datasets: ['Tomten'], lasts: true }, more);
    const open = async (o, act) => { const got = ask(o); await new Promise((r) => setTimeout(r, 30)); const body = document.querySelector('[data-picture-ask]'); const dialog = /** @type {HTMLDialogElement} */ (body.closest('dialog')); const seen = { kind: body.getAttribute('data-picture-ask'), to: body.querySelector('[data-picture-to]').textContent, what: body.querySelector('[data-picture-what]').textContent, lasts: body.querySelector('[data-picture-lasts]').textContent, img: body.querySelector('img').src, marks: body.querySelectorAll('b, i').length }; act(dialog); return { seen, yes: await got }; };
    const press = (label) => (dialog) => { const b = Array.from(dialog.querySelectorAll('button')).find((x) => x.textContent.trim() === label); if (!b) throw new Error('no button ' + label); b.click(); };
    const drawn = await open(what(), press(t('pictures.ask.ok'))); assert.deepEqual([drawn.yes, drawn.seen.kind, drawn.seen.lasts, drawn.seen.marks], [true, 'drawn', t('pictures.ask.lasts', { names: 'Tomten' }), 0]);
    assert.ok(drawn.seen.to.includes('Program') && drawn.seen.what.includes('Tomten') && drawn.seen.img.endsWith(image.base64), JSON.stringify(drawn.seen.to));
    const one = await open(what({ photo: true, lasts: false }), press(t('common.cancel'))); assert.deepEqual([one.yes, one.seen.kind, one.seen.lasts], [false, 'photo', t('pictures.ask.photo')]);
    assert.equal((await open(what({ lasts: false }), press(t('common.cancel')))).seen.lasts, t('pictures.ask.once'));
    assert.equal((await open(what(), (d) => d.dispatchEvent(new Event('cancel', { cancelable: true })))).yes, false, 'Escape');
    const stop = new AbortController(); assert.equal((await open(what({ signal: stop.signal }), () => stop.abort())).yes, false, 'the program took its command back');
    assert.equal(document.querySelector('[data-picture-ask]'), null, 'nothing is left open');
    return 'ok';
  }, 30000);

  test('pictures: what a chart is drawn of decides whether it is a photo', async (assert) => {
    await start(); const { chartFacts } = D.require('data/commands-pictures'); const a = await layer('Diagramprov'); const r = await photo('Diagramfoto');
    try {
      const of = async (chart) => (await chartFacts(Object.assign({ datasetId: a.id }, chart))).photo;
      assert.deepEqual([await of({ kind: 'bar' }), await of({ kind: 'map', map: { layers: [{ kind: 'points', datasetId: a.id }] } }), await of({ kind: 'vega', vega: { mark: 'bar' } })], [false, false, false]);
      assert.deepEqual([await of({ kind: 'pictures' }), await of({ kind: 'map', map: { layers: [{ kind: 'raster', datasetId: r.id }] } }), await of({ kind: 'map', map: { layers: [], basemap: 'wms' } }), await of({ kind: 'vega', vega: { mark: { type: 'image' } , x: 'data:image/png' } })], [true, true, true, true]);
      assert.deepEqual((await chartFacts({ datasetId: a.id, kind: 'map', map: { layers: [{ kind: 'raster', datasetId: r.id }] } })).datasets.map((x) => x.id), [a.id, r.id]);
    } finally { await datasets.remove(a.id); await datasets.remove(r.id); }
    return 'ok';
  }, 30000);
})();
