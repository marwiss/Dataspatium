// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for reading text in pictures. The engine is replaced with a stub, so nothing is fetched. The real engine runs only when
 * the page is opened with `?ocr=1`, which downloads it from its pinned addresses and checks them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const i18n = D.require('ui/i18n');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const recipes = D.require('data/recipes');
  const dsFiles = D.require('data/dataset-files');
  const health = D.require('data/kind-health');
  const engine = D.require('engines/ocr');
  const ocr = D.require('data/ocr');
  const created = [];
  const track = (meta) => { created.push(meta.id); return meta; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (performance.now() - t0 > timeoutMs) throw new Error(`timed out: ${label}`);
      await wait(30);
    }
  }
  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      return await fn(shell, root);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }
  const buttonIn = (el, text) => Array.from(el.querySelectorAll('dm-button')).find((b) => b.getAttribute('label') === text);
  /** The language the person chose last, which the dialog keeps: put back when the tests are done. */ const languageBefore = localStorage.getItem('dataspatium.ocr.language');
  const openDialog = () => document.querySelector('dialog[open]');
  /** Text drawn as a picture, large enough for the real engine too. */
  function drawn(lines, width = 1400, height = 600) {
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const g = canvas.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, width, height);
    g.fillStyle = '#000000'; g.font = '48px serif';
    lines.forEach((line, i) => g.fillText(line, 40, 80 + i * 80));
    return canvas;
  }
  const blobOf = (canvas, type = 'image/png') => new Promise((resolve) => canvas.toBlob(resolve, type, 0.9));
  /** A PDF whose pages are pictures, with text only on the pages given. */
  async function scanned(name, pages, withText = []) {
    const JsPdf = await D.require('viz/export').ensurePdfLibs();
    const doc = new JsPdf();
    for (let p = 1; p <= pages; p++) {
      if (p > 1) doc.addPage();
      if (withText.includes(p)) doc.text(`Riktig text på sida ${p}`, 20, 20);
      else doc.addImage(drawn([`Kommunerna på sida ${p}`]).toDataURL('image/png'), 'PNG', 10, 20, 190, 80);
    }
    return new File([doc.output('arraybuffer')], name, { type: 'application/pdf' });
  }
  async function photo(name, lines) {
    const blob = await blobOf(drawn(lines), 'image/jpeg');
    return new File([await blob.arrayBuffer()], name, { type: 'image/jpeg' });
  }
  /** A stub engine that says what page it was given, so that each page's text can be told apart. */
  function stub(text = (n) => `Stycke ett, läsning ${n}\nmed en rad till\n\nStycke två är upp-\ndelat`, confidence = 88) {
    const seen = [];
    engine.setEngine(async (image, options) => {
      seen.push({ image, options });
      return { text: text(seen.length), confidence };
    });
    return seen;
  }
  /** Fails the test if anything tries to fetch while `fn` runs. */
  async function offline(fn) {
    const real = globalThis.fetch;
    const calls = [];
    globalThis.fetch = (...args) => { calls.push(String(args[0])); return real.apply(globalThis, args); };
    try { return await fn(); } finally {
      globalThis.fetch = real;
      if (calls.length) throw new Error(`fetched: ${calls.join(', ')}`);
    }
  }

  test('ocr: the engine and every language are pinned', async (assert) => {
    for (const spec of [engine.CORE].concat(Object.keys(engine.LANGUAGES).map((code) => engine.languageSpec(code)))) {
      assert.ok(/^[0-9a-f]{64}$/.test(spec.sha256), spec.id);
      assert.ok(spec.size > 1000000, spec.id);
      assert.ok(/@\d+\.\d+\.\d+\//.test(spec.urls[0]), spec.urls[0]);
      assert.ok(spec.urls[0].startsWith('https://cdn.jsdelivr.net/npm/'), spec.urls[0]);
    }
    for (const l of i18n.NAMES) assert.ok(engine.LANGUAGES[l.code], `data for ${l.code}`);
    assert.equal(engine.downloadSize('en'), engine.CORE.size + engine.LANGUAGES.en.size, 'English needs only itself');
    assert.equal(engine.downloadSize('sv'), engine.CORE.size + engine.LANGUAGES.en.size + engine.LANGUAGES.sv.size, 'the others read English alongside');
    return 'ok';
  });

  test('ocr: read text becomes paragraphs and tables', async (assert) => {
    assert.deepEqual(ocr.paragraphsOf('Första raden\nandra raden\n\nNästa stycke\n \n\n'), ['Första raden andra raden', 'Nästa stycke']);
    assert.deepEqual(ocr.paragraphsOf('Kommun-\nerna samar-\nbetar om E-\nHälsa'), ['Kommunerna samarbetar om E- Hälsa'], 'a split word is joined, a capital is not');
    assert.deepEqual(ocr.paragraphsOf(''), []);
    assert.equal(ocr.tableText('kommun    antal\nUmeå      130\n\nLuleå     77\n'), 'kommun;antal\nUmeå;130\nLuleå;77', 'the distance marks the columns');
    assert.equal(ocr.tableText('Övre Norrland    12 345\nUmeå    130'), 'Övre Norrland;12 345\nUmeå;130', 'a single space stays inside a cell');
    assert.equal(ocr.tableText('kommun antal\nUmeå 130\nLuleå 77'), 'kommun;antal\nUmeå;130\nLuleå;77', 'as many words on every line');
    assert.equal(ocr.tableText('En mening om tabellen\nsom är löptext'), 'En mening om tabellen\nsom är löptext', 'running text stays as it is');
    return 'ok';
  });

  test('ocr: the pages of a scanned PDF get their text, and undo takes it back', async (assert) => {
    const seen = stub();
    try {
      const meta = track(await importer.runFiles([await scanned('blandad.pdf', 3, [2])], { format: 'documents' }, 'Skannat'));
      const doc = (await datasets.get(meta.id)).documents[0];
      assert.deepEqual(await ocr.pagesWithoutText(meta.id, doc), [1, 3], 'page 2 has its text');
      assert.ok((await health.check(meta.id)).some((f) => f.key === 'health.document.pages'), 'the overview says so');
      const steps = [];
      const res = await offline(() => ocr.readDocument(meta.id, doc, { language: 'da', onProgress: (done, total) => steps.push(`${done}/${total}`) }));
      assert.equal(res.pages, 2);
      assert.equal(res.confidence, 88);
      assert.ok(res.words > 8, String(res.words));
      assert.equal(steps.join(' '), '0/2 1/2 2/2');
      assert.equal(seen.length, 2);
      assert.equal(seen[0].image.type, 'image/png', 'a page as a picture');
      assert.ok(seen[0].image.size > 1000, 'with something on it');
      assert.equal(seen[0].options.language, 'da');
      const rows = await datasets.query(meta.id, { orderBy: 'sida' });
      assert.deepEqual(rows.map((r) => r[1]), [1, 1, 2, 3, 3], 'in page order');
      assert.equal(rows[0][4], 'Stycke ett, läsning 1 med en rad till');
      assert.equal(rows[1][4], 'Stycke två är uppdelat');
      assert.equal(rows[0][3], 'stycke');
      assert.equal(rows[0][5], rows[0][4].length, 'tecken');
      assert.equal(new Set(rows.map((r) => r[2])).size, rows.length, 'paragraph numbers stay unique in the document');
      assert.equal((await datasets.get(meta.id)).rowCount, 5);
      const after = (await datasets.get(meta.id)).documents[0];
      assert.deepEqual(after.ocr, { pages: [1, 3], language: 'da', confidence: 88 }, 'the document says what was read by machine');
      assert.equal(after.paragraphs, 5);
      assert.ok(ocr.readingOf(after, 1) && !ocr.readingOf(after, 2), 'page 2 was not');
      assert.deepEqual(await ocr.pagesWithoutText(meta.id, after), []);
      assert.equal((await health.check(meta.id)).length, 0, 'nothing left to tell');
      assert.equal((await ocr.readDocument(meta.id, after)).pages, 0, 'nothing to read twice');
      assert.equal(seen.length, 2);
      assert.ok((await datasets.log(meta.id)).some((e) => e.details && e.details.op === 'ocr_text'), 'in the log');
      await recipes.undo(meta.id);
      const undone = (await datasets.get(meta.id)).documents[0];
      assert.equal(undone.ocr, undefined, 'the mark goes with the text');
      assert.deepEqual(await ocr.pagesWithoutText(meta.id, undone), [1, 3]);
      const signal = { stop: false };
      engine.setEngine(async () => { signal.stop = true; return { text: 'Bara första sidan', confidence: 70 }; });
      const part = await ocr.readDocument(meta.id, undone, { signal });
      assert.equal(part.pages, 1, 'stopped after the page it was on');
      assert.deepEqual(await ocr.pagesWithoutText(meta.id, (await datasets.get(meta.id)).documents[0]), [3], 'and the read page stays');
    } finally { engine.setEngine(null); }
    return 'ok';
  }, 60000);

  test('ocr: read_picture_text reads scanned pages into the document and pictures into a new one, and answers the text (P-2878)', async (assert) => {
    const commands = D.require('data/commands'); commands.setStrict(true); const run = (args, ctx) => commands.run('read_picture_text', Object.assign({ files: null, language: null, limit: null }, args), Object.assign({ approve: async () => true }, ctx));
    const seen = stub(undefined, 61);
    try {
      const pdf = track(await importer.runFiles([await scanned('blandad.pdf', 3, [2])], { format: 'documents' }, 'Kommandoläst PDF'));
      const no = await commands.run('read_picture_text', { dataset: pdf.id, files: null, language: null, limit: null }, { approve: async () => false }); assert.ok(!no.ok && seen.length === 0, 'nothing without a yes');
      const got = await run({ dataset: pdf.name, language: 'da' }); assert.ok(got.ok, got.error); const r = got.result;
      assert.deepEqual([r.dataset, r.language, r.files.map((f) => [f.file, f.pages, f.confidence]), r.left, r.truncated], [pdf.id, 'da', [['blandad.pdf', 2, 61]], 0, false], JSON.stringify(r));
      assert.equal(seen[0].options.language, 'da'); assert.ok(r.text.includes('[blandad.pdf · 1]\nStycke ett, läsning 1 med en rad till\nStycke två är uppdelat') && r.text.includes('[blandad.pdf · 3]') && !r.text.includes('Riktig text'), r.text);
      assert.deepEqual(r.uncertain, [t('commands.read.unsure', { name: 'blandad.pdf', n: 61 })]); const again = await run({ dataset: pdf.id }); assert.deepEqual([again.result.files, again.result.uncertain, seen.length], [[], [t('commands.read.nothing')], 2]);
      await recipes.undo(pdf.id); assert.equal((await ocr.pagesWithoutText(pdf.id, (await datasets.get(pdf.id)).documents[0])).length, 2, 'undone in one step');
      const pics = track(await importer.runFiles([await photo('a.jpg', ['Ett']), await photo('b.jpg', ['Två'])], { format: 'images' }, 'Kommandolästa bilder'));
      const two = await run({ dataset: pics.id, files: ['b.jpg'], limit: 12 }, { unattended: true }); assert.ok(two.ok, two.error); track({ id: two.result.dataset });
      assert.equal(seen[seen.length - 1].options.ask, false, 'nobody is there to answer: the parts are not asked for'); assert.ok(two.result.dataset !== pics.id && two.result.truncated); assert.deepEqual([two.result.files.map((f) => f.file), two.result.text], [['b.jpg'], '[b.jpg]\nStyc']);
      assert.deepEqual([(await datasets.get(two.result.dataset)).kind, (await datasets.get(pics.id)).kind], ['document', 'images']);
      const lost = await run({ dataset: pics.id, files: ['c.jpg'] }); assert.ok(!lost.ok && lost.error.includes('a.jpg'), lost.error);
      const table = track(await datasets.create({ name: 'Kommandoläst tabell', columns: [{ name: 'a', type: 'text' }], rows: [['x']] })); assert.equal((await run({ dataset: table.id })).error, t('pictures.err.page.kind', { name: table.name }));
      // A page with nothing on it is read once, not every time.
      engine.setEngine(async () => ({ text: '', confidence: 0 })); const empty = track(await importer.runFiles([await scanned('tom.pdf', 1)], { format: 'documents' }, 'Tom sida')); assert.equal((await run({ dataset: empty.id })).result.files[0].pages, 1); assert.deepEqual((await run({ dataset: empty.id })).result.files, []);
    } finally { engine.setEngine(null); commands.setStrict(false); }
    return 'ok';
  }, 60000);

  test('ocr: a document, a Word file and pictures are not offered as scanned', async (assert) => {
    assert.equal(ocr.isPdf({ name: 'a.PDF' }), true);
    assert.equal(ocr.isPdf({ name: 'a', type: 'pdf' }), true);
    assert.equal(ocr.isPdf({ name: 'a.docx', type: 'docx' }), false);
    assert.equal(ocr.isPdf(null), false);
    const meta = track(await importer.runFiles([new File(['En rad.\n'], 'text.md', { type: 'text/markdown' })], { format: 'documents' }, 'Bara text'));
    assert.deepEqual(await ocr.pagesWithoutText(meta.id, (await datasets.get(meta.id)).documents[0]), []);
    return 'ok';
  }, 20000);

  test('ocr: the document view offers reading and marks what was read', async (assert) => {
    stub();
    try {
      const meta = track(await importer.runFiles([await scanned('vy.pdf', 2)], { format: 'documents' }, 'Skannad vy'));
      await withApp(async (shell, root) => {
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 3000, 'dataset');
        shell.activate('bearbeta');
        shell.store.set({ selectedId: meta.id });
        const missing = await waitFor(() => root.querySelector('[data-ocr-missing]'), 8000, 'the line about pages without text');
        assert.ok(missing.textContent.includes('2'), missing.textContent);
        assert.ok(!root.querySelector('[data-ocr-note]'), 'nothing is machine read yet');
        buttonIn(root, t('ocr.action')).click();
        const dlg = await waitFor(openDialog, 3000, 'dialog');
        const select = dlg.querySelector('dm-select');
        assert.equal(select.options.length, 8, 'the app\'s languages');
        assert.ok(dlg.textContent.includes(i18n.formatBytes(engine.downloadSize(select.value))), 'it says what would be fetched');
        await offline(async () => {
          buttonIn(dlg, t('ocr.read')).click();
          await waitFor(() => !openDialog(), 15000, 'the dialog closes when it is done');
        });
        const note = await waitFor(() => root.querySelector('[data-ocr-note]'), 8000, 'the note on the page');
        assert.ok(note.textContent.includes('88'), note.textContent);
        assert.ok(!root.querySelector('[data-ocr-missing]'), 'no pages left');
        await waitFor(() => root.querySelector('.dm-document-text p'), 5000, 'the text');
        assert.ok(root.querySelector('.dm-document-text').textContent.includes('läsning 1'), 'the text of the page');
        root.querySelector('.dm-toolrow [data-document-mode="image"] button').click();
        await waitFor(() => root.querySelector('.dm-document canvas'), 8000, 'the picture of the page');
      });
    } finally { engine.setEngine(null); }
    return 'ok';
  }, 60000);

  test('ocr: a failure stays in the dialog and leaves the document alone', async (assert) => {
    engine.setEngine(async () => { throw new Error('Kan inte läsa'); });
    try {
      const meta = track(await importer.runFiles([await scanned('fel.pdf', 1)], { format: 'documents' }, 'Skannat fel'));
      await withApp(async (shell, root) => {
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 3000, 'dataset');
        shell.activate('bearbeta');
        shell.store.set({ selectedId: meta.id });
        await waitFor(() => root.querySelector('[data-ocr-missing]'), 8000, 'the line');
        buttonIn(root, t('ocr.action')).click();
        const dlg = await waitFor(openDialog, 3000, 'dialog');
        buttonIn(dlg, t('ocr.read')).click();
        const shown = await waitFor(() => dlg.querySelector('[data-ocr-error]'), 8000, 'the error');
        assert.ok(shown.textContent.includes('Kan inte läsa'), shown.textContent);
      });
      assert.equal((await datasets.get(meta.id)).rowCount, 0);
    } finally { engine.setEngine(null); }
    return 'ok';
  }, 40000);

  test('ocr: pictures become a document collection, and one picture its description', async (assert) => {
    const seen = stub((n) => `Skylt nummer ${n}`);
    try {
      const album = track(await importer.runFiles([await photo('a.jpg', ['A']), await photo('b.jpg', ['B'])], { format: 'images' }, 'Skyltar'));
      const made = track(await ocr.picturesToDocuments(album.id, ['a.jpg', 'b.jpg'], { language: 'sv', name: 'Skyltarnas text' }));
      assert.equal(made.kind, 'document');
      assert.equal(made.name, 'Skyltarnas text');
      assert.equal(seen[0].image.type, 'image/png', 'a JPEG is read as PNG');
      const full = await datasets.get(made.id);
      assert.deepEqual(full.documents.map((d) => d.name), ['a.jpg', 'b.jpg']);
      assert.deepEqual(full.documents[0].ocr, { pages: [1], language: 'sv', confidence: 88 });
      assert.equal(full.rowCount, 2);
      assert.equal(full.source.from, album.id);
      const file = await dsFiles.read(made.id, 'a.jpg', 'original');
      assert.ok(file && file.bytes.length > 100, 'the picture goes with its text');
      assert.equal((await datasets.get(album.id)).kind, 'images', 'the album stays');
      assert.equal((await datasets.get(album.id)).rowCount, 2);
      assert.equal(await ocr.picturesToDocuments(album.id, []), null, 'no pictures, no dataset');
      await withApp(async (shell, root) => {
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === album.id), 3000, 'dataset');
        shell.activate('bearbeta');
        shell.store.set({ selectedId: album.id });
        const item = await waitFor(() => root.querySelector('.dm-photos-item'), 8000, 'the gallery');
        item.click();
        const one = await waitFor(() => buttonIn(root, t('ocr.picture')), 5000, 'the button for one picture');
        one.click();
        let dlg = await waitFor(openDialog, 3000, 'dialog');
        await offline(async () => {
          buttonIn(dlg, t('ocr.read')).click();
          await waitFor(() => !openDialog(), 8000, 'done');
        });
        const description = Array.from(root.querySelectorAll('dm-input')).find((x) => x.getAttribute('label') === t('gallery.description'));
        await waitFor(() => /** @type {any} */ (description).value.startsWith('Skylt nummer'), 3000, 'the text in the description');
        buttonIn(root, t('ocr.action')).click();
        dlg = await waitFor(openDialog, 3000, 'dialog');
        assert.ok(dlg.textContent.includes('2'), 'says how many pictures');
        buttonIn(dlg, t('ocr.read')).click();
        await waitFor(() => !openDialog(), 15000, 'done');
        const id = await waitFor(() => { const s = shell.store.get().selectedId; return s && s !== album.id ? s : null; }, 5000, 'the new collection opens');
        created.push(id);
        assert.equal((await datasets.get(id)).kind, 'document');
      });
    } finally { engine.setEngine(null); }
    return 'ok';
  }, 60000);

  test('ocr: a picture of a table lands in the paste box, for the normal import', async (assert) => {
    stub(() => 'kommun     antal\nUmeå       130\nLuleå      77\n');
    try {
      await withApp(async (shell, root) => {
        shell.activate('inhamta');
        const source = await waitFor(() => Array.from(root.querySelectorAll('.dm-list button, .dm-list [role="button"], .dm-list-item')).find((x) => x.textContent.includes(t('import.sources.paste'))), 5000, 'the source');
        source.click();
        const button = await waitFor(() => buttonIn(root, t('import.paste.picture')), 5000, 'the button');
        const box = Array.from(root.querySelectorAll('dm-input')).find((x) => x.getAttribute('label') === t('import.paste.label'));
        button.click();
        const dlg = await waitFor(openDialog, 3000, 'dialog');
        const zone = dlg.querySelector('dm-dropzone');
        assert.ok(zone, 'it asks for a picture');
        const file = new File([await blobOf(drawn(['kommun    antal']))], 'tabell.png', { type: 'image/png' });
        await offline(async () => {
          zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [file] }, bubbles: true }));
          await waitFor(() => !openDialog(), 8000, 'done');
        });
        await waitFor(() => /** @type {any} */ (box).value === 'kommun;antal\nUmeå;130\nLuleå;77', 3000, 'the rows in the box');
        buttonIn(root, t('import.paste.use')).click();
        await waitFor(() => root.textContent.includes('kommun') && root.querySelector('table, dm-table, .dm-table'), 8000, 'the import reads the rows');
      });
    } finally { engine.setEngine(null); }
    return 'ok';
  }, 40000);

  if (/[?&]ocr=1\b/.test(location.search)) {
    test('ocr live: words here and there come with their places', async (assert) => {
      engine.setEngine(null);
      const canvas = document.createElement('canvas'); canvas.width = 1400; canvas.height = 1000; const g = canvas.getContext('2d');
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 1400, 1000); g.fillStyle = '#000000'; g.font = '48px sans-serif';
      const at = { SOVRUM: [150, 200], BADRUM: [900, 350], HALL: [300, 800] }; for (const [word, [x, y]] of Object.entries(at)) g.fillText(word, x, y);
      const read = await engine.read(await blobOf(canvas), { language: 'sv', sparse: true, words: true });
      for (const [word, [x, y]] of Object.entries(at)) {
        const hit = read.words.find((w) => w.text.toUpperCase() === word); assert.ok(hit, word + ' in ' + JSON.stringify(read));
        const [left, top, width, height] = hit.box; assert.ok(Math.abs(left - x) < 15 && Math.abs(top + height - y) < 15 && Math.abs(width - g.measureText(word).width) < 30, word + ' stands where it was drawn: ' + JSON.stringify(hit));
        assert.ok(hit.confidence > 50, JSON.stringify(hit));
      }
      const plain = await engine.read(await blobOf(canvas), { language: 'sv' }); assert.ok(!('words' in plain), 'only when asked for');
      return read.words.map((w) => w.text).join(' ');
    });
    test('ocr live: a designation in a legend\'s box is read by itself (P-1495)', async (assert) => {
      engine.setEngine(null); const boxes = await D.ensure(['recipes', 'plan', 'bearbeta'], () => D.require('data/plan-legend-marks')); const canvas = document.createElement('canvas'); canvas.width = 800; canvas.height = 900; const g = canvas.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 800, 900); g.strokeStyle = '#111111'; g.lineWidth = 2; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const want = [['Bs', '#f6e27a'], ['H', '#a83232'], ['BF II', '#ffffff'], ['Ga', '#cfe3f7'], ['K', '#e9b98a']]; const rows = want.map(([text, colour], i) => { const y = 100 + i * 150; g.fillStyle = colour; g.fillRect(60, y - 30, 130, 60); g.strokeRect(60, y - 30, 130, 60); g.fillStyle = '#000000'; g.fillText(text, 125, y); return { left: 240, top: y - 12, bottom: y + 12, tall: 24 }; });
      const got = await boxes.marks(canvas, rows, (picture) => engine.read(picture, { language: 'sv', words: true, line: true }), (text) => text).then((x) => x.marks); const right = got.filter((m, i) => m && m.mark === want[i][0]).length; const wrong = got.filter((m, i) => m && m.mark !== want[i][0]).length; assert.ok(right >= 4 && !wrong, JSON.stringify(got)); return JSON.stringify(got);
    });

    test('ocr live: letters no thicker than the hatching over them are read, or said to be unsure (P-1801)', async (assert) => {
      engine.setEngine(null); const boxes = await D.ensure(['recipes', 'plan', 'bearbeta'], () => D.require('data/plan-legend-marks')); const c = document.createElement('canvas'); c.width = 500; c.height = 700; const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 500, 700); g.fillStyle = '#000000'; g.strokeStyle = '#000000'; g.lineWidth = 2; g.font = '32px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const want = ['B', 'H', 'Ga', 'E', 'P']; const rows = want.map((text, i) => { const y = 60 + i * 110; g.save(); g.beginPath(); g.rect(100, y, 160, 110); g.clip(); for (let x = -110; x < 160; x += 15) { g.beginPath(); g.moveTo(100 + x, y + 110); g.lineTo(210 + x, y); g.stroke(); } g.restore(); g.fillText(text, 180, y + 55); return { left: 320, top: y + 43, bottom: y + 67, tall: 24 }; });
      for (let i = 0; i < 6; i++) g.fillRect(100, 60 + i * 110, 380, 3); for (const x of [100, 260]) g.fillRect(x, 60, 3, 553);
      const got = await boxes.marks(c, rows, (picture) => engine.read(picture, { language: 'sv', words: true, line: true }), (text) => text); const right = got.marks.filter((m, i) => m && m.mark === want[i]).length;
      assert.ok(right >= 3 && got.marks.every((m, i) => (m ? m.conf <= boxes.FAINT : got.unsure[i])), JSON.stringify(got)); return JSON.stringify(got);
    });

    /** A made-up legend drawn as a grid, its second row hatched and its last one unknown to the catalogue. */
    function gridSheet() {
      const c = document.createElement('canvas'); c.width = 1600; c.height = 1100; const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 1600, 1100); g.textBaseline = 'middle'; g.fillStyle = '#000000'; g.font = '34px sans-serif'; g.fillText('BETECKNINGAR', 100, 80);
      const want = [['Bs', 'Bostadsändamål', '#f6e27a'], ['H', 'Handelsändamål', '#e9b98a'], ['Ga', 'Garageändamål', '#ffffff'], ['Zx', 'Drakstallar', '#cfe3f7']];
      want.forEach(([mark, text, colour], i) => { const y = 160 + i * 110; g.fillStyle = colour; g.fillRect(100, y, 160, 110); if (i === 1) { g.save(); g.beginPath(); g.rect(100, y, 160, 110); g.clip(); g.strokeStyle = '#3c3c3c'; g.lineWidth = 1; for (let x = -110; x < 160; x += 14) { g.beginPath(); g.moveTo(100 + x, y + 110); g.lineTo(210 + x, y); g.stroke(); } g.restore(); } g.fillStyle = '#000000'; g.textAlign = 'center'; g.font = 'bold 34px sans-serif'; g.fillText(mark, 180, y + 55); g.textAlign = 'left'; g.font = '34px sans-serif'; g.fillText(text, 320, y + 55); });
      for (let i = 0; i < 5; i++) g.fillRect(100, 160 + i * 110, 800, 3); for (const x of [100, 260, 900]) g.fillRect(x, 160, 3, 443); return { c, want };
    }
    test('ocr live: a made-up legend drawn as a grid is read into rows with their designations, one hatched and one the catalogue does not know (P-1721)', async (assert) => {
      engine.setEngine(null); const reading = await D.ensure(['recipes', 'plan', 'bearbeta'], () => D.require('data/plan-reading')); const day = '1966-06-01'; const { c, want } = gridSheet();
      const pics = track(await importer.runFiles([new File([await blobOf(c)], 'rutnat.png', { type: 'image/png' })], { format: 'images' }, 'Rutnät')); const plan = track(await D.require('data/plan-new').createDetailed({ name: 'Plan att läsa', kommunkod: '1880', kind: 'older', datumLagakraft: day })); const file = (await D.require('data/underlays').filesOf(await datasets.get(pics.id), 'image'))[0].name;
      await reading.take(plan.id, { id: pics.id, kind: 'image' }, { file, day, read: (picture, how) => engine.read(picture, Object.assign({ language: 'sv', words: true }, how)) });
      const got = (await D.require('data/plan-work').read(plan.id)).found[0].areas.map((a) => [a.mark, a.original, !!a.unknown]); assert.deepEqual(got, want.map(([mark, text], i) => [mark, text, i === 3])); return JSON.stringify(got);
    }, 180000);

    test('ocr live: the same legend from the button in the panel to what the person sees (P-1723)', async (assert) => {
      engine.setEngine(null); await engine.prepare('sv'); const day = '1966-06-01'; const t0 = D.require('ui/i18n').t; const p = await D.require('tests/person').start(); const made = []; const { c, want } = gridSheet();
      try {
        const pics = await importer.runFiles([new File([await blobOf(c)], 'rutnat.png', { type: 'image/png' })], { format: 'images' }, 'Rutnät'); made.push(pics.id); await waitFor(() => p.shell.store.get().selectedId === pics.id, 15000, 'the picture chosen');
        const plan = await D.require('data/plan-new').createDetailed({ name: 'Plan att läsa', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumAntagande: day, datumLagakraft: day }); made.push(plan.id); await p.open(plan.id);
        await waitFor(() => { if (p.see('[data-planread-source]')) return true; const closed = p.see('[data-plandig-step="provisions"] .dm-list-item[aria-expanded="false"]'); if (closed) closed.click(); return false; }, 20000, 'the provisions'); await p.choose('[data-planread-source]', /Rutnät/, 'the sheet'); await p.press('[data-planread-run]');
        const said = new Set(); await waitFor(() => { const line = p.see('[data-planread-say]'); if (line) said.add(line.textContent); return p.see('[data-planread-count]'); }, 60000, 'read'); assert.ok(said.has(t0('planread.busy')), Array.from(said).join(' | '));
        const got = (await D.require('data/plan-work').read(plan.id)).found[0].areas.map((a) => [a.mark, a.original]); assert.deepEqual(got, want.map(([mark, text]) => [mark, text])); assert.ok(p.see('[data-planread-count]').textContent.includes(t0('planread.count.unknown', { n: 1 }))); return Array.from(said).join(' | ');
      } finally { await p.leave(); for (const id of made) await datasets.remove(id, { quiet: true }); }
    }, 180000);

    test('ocr live: reads Swedish, a table and a scanned PDF', async (assert) => {
      engine.setEngine(null);
      for (const code of Object.keys(engine.LANGUAGES)) await engine.prepare(code);
      await engine.prepare('sv');
      const page = await engine.read(await blobOf(drawn(['Kommunerna i Västerbotten', 'samarbetar om räddningstjänst'])), { language: 'sv' });
      console.log('DATASPATIUM-LOG: ocr text', JSON.stringify(page.text), page.confidence);
      assert.ok(/Kommunerna/.test(page.text) && /Västerbotten/.test(page.text), page.text);
      assert.ok(/räddningstjänst/.test(page.text), page.text);
      assert.ok(page.confidence > 60, String(page.confidence));
      const canvas = drawn([]);
      const g = canvas.getContext('2d');
      g.fillStyle = '#000000'; g.font = '48px sans-serif';
      [['kommun', 'antal'], ['Umeå', '130'], ['Luleå', '77']].forEach((row, i) => { g.fillText(row[0], 40, 80 + i * 90); g.fillText(row[1], 700, 80 + i * 90); });
      const table = await ocr.readTable(await blobOf(canvas), { language: 'sv' });
      console.log('DATASPATIUM-LOG: ocr table', JSON.stringify(table.text), table.confidence);
      const lines = table.text.split('\n');
      assert.equal(lines.length, 3, table.text);
      assert.ok(/^kommun;antal$/i.test(lines[0]), table.text);
      assert.ok(/;130$/.test(lines[1]), table.text);
      const meta = await importer.runFiles([await scanned('riktig.pdf', 2)], { format: 'documents' }, 'Riktigt skannad');
      const doc = (await datasets.get(meta.id)).documents[0];
      const res = await ocr.readDocument(meta.id, doc, { language: 'sv' });
      assert.equal(res.pages, 2);
      const rows = await datasets.query(meta.id, { orderBy: 'sida' });
      console.log('DATASPATIUM-LOG: ocr pages', JSON.stringify(rows.map((r) => r[4])));
      assert.ok(rows.some((r) => /Kommunerna på sida 1/.test(r[4])), JSON.stringify(rows));
      assert.ok(rows.some((r) => /Kommunerna på sida 2/.test(r[4])), JSON.stringify(rows));
      await datasets.remove(meta.id);
      engine.terminate();
      return 'ok';
    }, 300000);

    test('ocr: read_picture_text reads a drawn picture and a scanned page with the real engine (P-2901)', async (assert) => {
      engine.setEngine(null); const commands = D.require('data/commands'); commands.setStrict(true); const ids = [];
      const read = async (dataset, more = {}) => { const r = await commands.run('read_picture_text', Object.assign({ dataset, files: null, language: 'sv', limit: null }, more), { approve: async () => true }); console.log('DATASPATIUM-LOG: read_picture_text', JSON.stringify(r)); if (!r.ok) throw new Error(r.error); if (!ids.includes(r.result.dataset)) ids.push(r.result.dataset); return r.result; };
      try {
        const pictures = await importer.runFiles([await photo('skylt.jpg', ['Kommunerna i Västerbotten', 'samarbetar om räddningstjänst'])], { format: 'images' }, 'Skyltar'); ids.push(pictures.id);
        const sign = await read(pictures.id); assert.ok(sign.dataset !== pictures.id && /Västerbotten/.test(sign.text) && /räddningstjänst/.test(sign.text), sign.text);
        assert.ok(sign.files.length === 1 && sign.files[0].words >= 5 && sign.files[0].confidence > 60 && sign.left === 0 && !sign.truncated, JSON.stringify(sign));
        const pdf = await importer.runFiles([await scanned('protokoll.pdf', 2, [2])], { format: 'documents' }, 'Protokoll'); ids.push(pdf.id);
        const page = await read(pdf.id); assert.ok(page.dataset === pdf.id && /Kommunerna på sida 1/.test(page.text) && !/Riktig text/.test(page.text) && page.files[0].pages === 1, 'only the scanned page: ' + page.text);
        const nothing = await read(pdf.id); assert.ok(!nothing.files.length && nothing.uncertain.length === 1, 'nothing is read twice');
        await recipes.undo(pdf.id); assert.equal((await datasets.query(pdf.id, {})).length, 1, 'undo takes the reading back');
        const danish = await read(pdf.id, { language: 'da' }); assert.ok(danish.language === 'da' && /Kommunerna på sida/.test(danish.text), 'in the language asked for, whose reader may take the 1 of Swedish words for an I: ' + danish.text);
      } finally { for (const id of ids) { try { await datasets.remove(id); } catch (_e) { /* gone */ } } engine.terminate(); }
      return 'ok';
    }, 300000);
  }

  // Last, so that what the live tests made goes too.
  test('ocr: cleanup', async () => {
    if (languageBefore === null) localStorage.removeItem('dataspatium.ocr.language'); else localStorage.setItem('dataspatium.ocr.language', languageBefore);
    for (const id of created) { try { await datasets.remove(id); } catch (_err) { /* already gone */ } }
    return 'ok';
  });
})();
