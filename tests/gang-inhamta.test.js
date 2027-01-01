// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through what Inhämta takes in by other ways than the drop zone, what it says of a file it cannot read, and what happens
 * when another source is pressed under way. Own test data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');
  const { walk, waitFor, wait } = D.require('tests/gang');
  const w = walk(test, 'inhamta'); const { step, end } = w;
  const csv = (/** @type {string} */ name, text = 'ort;kronor\nLund;1,5\nUmeå;3\n') => new File([text], name, { type: 'text/csv' });
  /** The drop zone, whatever the walk left before. @param {any} g */
  async function zone(g) {
    await g.mode('inhamta'); await g.press(/^Filer/, { inside: '.dm-left' }); await g.press(/^Filer/, { inside: '.dm-left' });
    return waitFor(() => g.seen('.dm-center dm-dropzone')[0], 10000, 'the drop zone');
  }
  const drop = async (/** @type {any} */ g, /** @type {File[]} */ files) => { (await zone(g)).dispatchEvent(new CustomEvent('dm-files', { detail: { files }, bubbles: true })); };
  const ready = (/** @type {any} */ g) => waitFor(() => g.seen('.dm-center button').find((/** @type {any} */ b) => b.textContent.trim() === t('common.import') && !b.disabled), 30000, 'Importera; ' + g.read());
  const nameField = (/** @type {any} */ g) => g.seen('.dm-center dm-input').map((/** @type {any} */ x) => x.value).join(' | ');
  const links = /** @type {string[]} */ ([]);
  /** A file given by the computer's own picker. @param {File} file @param {() => Promise<any>} fn */
  async function picked(file, fn) {
    // The browser's own handle can be kept; a test's cannot, so what would be linked is written down.
    const linked = D.require('data/linked'); const link = linked.link; linked.link = async (/** @type {string} */ id) => { links.push(id); }; const had = Object.getOwnPropertyDescriptor(globalThis, 'showOpenFilePicker');
    Object.defineProperty(globalThis, 'showOpenFilePicker', { configurable: true, writable: true, value: async () => [{ kind: 'file', name: file.name, getFile: async () => file }] });
    try { return await fn(); } finally { linked.link = link; if (had) Object.defineProperty(globalThis, 'showOpenFilePicker', had); else delete /** @type {any} */ (globalThis).showOpenFilePicker; }
  }

  step('Länka en fil på datorn', async (assert, g) => {
    await drop(g, [csv('forsta.csv', 'a;b\n1,5;x\n')]); await ready(g); g.say('the first: ' + g.read());
    return picked(csv('andra.csv', 'kommun;invånare\nLuleå;79000\n'), async () => {
      // Offered where the browser can link a file: Firefox has it from the test, so the page is drawn after.
      await g.press(t('common.back')); g.say('back: ' + g.read()); await g.press(t('linked.pick')); await ready(g); const names = nameField(g); g.say('linked: ' + names + ' || ' + g.read()); assert.ok(/andra/.test(names) && !/forsta/.test(names), names);
      const n = g.shell.store.get().datasets.length; await g.press(t('common.import')); await waitFor(() => g.shell.store.get().datasets.length > n, 20000, 'it'); const d = g.shell.store.get().datasets[0]; w.at.made.push(d.id); return `${d.name} ${JSON.stringify(d.source)}`;
    });
  });
  step('Välj en mapp (Fler alternativ)', async (assert, g) => {
    await zone(g); const files = D.require('platform/files'); const real = files.pick; const at = (/** @type {string} */ path, /** @type {string} */ text) => { const f = new File([text], path.split('/').pop() || ''); Object.defineProperty(f, 'webkitRelativePath', { value: path }); return f; };
    files.pick = async (/** @type {any} */ o) => { g.say('asked for ' + JSON.stringify(o)); return [at('Projekt/a.csv', 'x;y\n1;2\n'), at('Projekt/b.csv', 'x;y\n3;4\n'), at('Projekt/okand.qqq', '\u0001\u0002')]; };
    try { await g.press(t('common.more'), { inside: '.dm-center' }); await g.press(t('import.folder')); await waitFor(() => g.names('.dm-center').includes(t('import.sort.run')), 15000, 'the files sorted; ' + g.read()); g.say('sorted: ' + g.read()); await g.press(t('import.sort.run')); await waitFor(() => g.read().includes(t('import.another')), 20000, 'the end'); } finally { files.pick = real; }
    for (const d of g.shell.store.get().datasets.slice(0, 2)) w.at.made.push(d.id); assert.ok(true); return g.read();
  });
  step('Valen för en fil: hur den läses och kolumnerna', async (assert, g) => {
    await drop(g, [csv('matning.csv', 'nr;värde;datum\n1;1.234,5;2026-01-02\n2;7,25;2026-02-03\n')]); await ready(g); g.say('first: ' + g.read()); g.say('right: ' + g.read('.dm-right'));
    await g.press(t('import.how')); await wait(200); g.say('how: ' + g.read() + ' || ' + g.names('.dm-center').join(' | ')); await g.press(t('import.columns.open')); await wait(300); g.say('columns: ' + g.read() + ' || ' + g.names('.dm-center').join(' | '));
    await g.press(t('common.back')); await ready(g); await g.press(t('common.import')); await waitFor(() => g.read().includes(t('import.another')), 20000, 'the end; ' + g.read()); w.at.made.push(g.shell.store.get().datasets[0].id); assert.ok(true); return g.read();
  });
  step('Filer som inte går att läsa', async (assert, g) => {
    const bad = /** @type {Array<[string, any]>} */ ([['tom.csv', ''], ['trasig.zip', 'PK\u0003\u0004abc'], ['trasig.xlsx', 'PK\u0003\u0004abc'], ['trasig.pdf', '%PDF-1.7\nabc'], ['halv.ifc', 'ISO-10303-21;\nHEADER;\nFILE_SCHEMA((\'IFC4\'));\nENDSEC;\nDATA;\n#1=IFCPROJECT('], ['trasig.json', '{"a": [1, 2'], ['bild.png', 'abc'], ['program.exe', 'MZ\u0000\u0001'], ['trasig.geojson', '{"type":"FeatureCollection","features":['], ['trasig.gpkg', 'SQLite format 3\u0000abc']]);
    const silent = [];
    for (const [name, text] of bad) {
      await drop(g, [new File([text], name)]); await wait(2500); const error = g.seen('.dm-center .dm-error, .dm-center .dm-warn, .dm-center .dm-notice').map((/** @type {any} */ x) => x.innerText).join(' / ');
      g.say(`${name}: ${error || 'NO ERROR: ' + g.read().slice(0, 300)}`); if (!error && !/tom\.csv/.test(name) && !g.names('.dm-center').includes(t('common.import'))) silent.push(name);
    }
    assert.deepEqual(silent, [], 'each says why'); return 'ok';
  });
  step('Tomt och fel i Klistra in, Webbadress och API från fil', async (assert, g) => {
    await g.press(/^Klistra in/, { inside: '.dm-left' }); await g.press(t('import.paste.use')); g.say('empty text: ' + g.seen('.dm-center .dm-error').map((/** @type {any} */ x) => x.innerText).join());
    await g.press(/^Webbadress/, { inside: '.dm-left' }); for (const url of ['', 'hej', 'http://exempel.invalid/a.csv', 'javascript:alert(1)', 'file:///C:/hemligt.txt', 'https://exempel.invalid/a.csv']) { await g.write(t('import.url.label'), url); await g.press(t('import.url.fetch')); await wait(700); if (g.top()) { g.say('asked: ' + g.read()); await g.press(/Tillåt inte|Neka|Avbryt/); await wait(300); } g.say(`address "${url}": ` + g.seen('.dm-center .dm-error').map((/** @type {any} */ x) => x.innerText).join()); }
    await g.press(/^API från fil/, { inside: '.dm-left' }); g.say('API från fil: ' + g.read() + ' || right: ' + g.read('.dm-right')); g.seen('.dm-center dm-dropzone')[0].dispatchEvent(new CustomEvent('dm-files', { detail: { files: [new File(['{"a":1}'], 'fel.api.json')] }, bubbles: true })); await wait(700); g.say('a file that is none: ' + g.read() + ' ' + g.read('.dm-toast'));
    assert.ok(true); return 'ok';
  });
  step('Typer av databaser: vad varje frågar efter', async (assert, g) => {
    await g.press(/^Extern databas/, { inside: '.dm-left' }); const list = await g.field('Typ av tjänst'); const kinds = list.options.map((/** @type {any} */ o) => o.label); const quiet = [];
    for (const kind of kinds) { await g.choose('Typ av tjänst', kind); await wait(150); await g.press('Lägg till källa'); await wait(500); const why = g.seen('.dm-center .dm-error, .dm-center [aria-invalid="true"]').map((/** @type {any} */ x) => x.innerText || 'marked: ' + (x.getAttribute('aria-label') || '')).join(' / '); g.say(`${kind}: ${g.seen('.dm-center dm-input').map((/** @type {any} */ x) => x.getAttribute('label')).join(', ')} -> ${why || 'NOTHING'} ${g.read('.dm-toast')}`); if (!why && !g.read('.dm-toast')) quiet.push(kind); }
    assert.deepEqual(quiet, []); return `${kinds.length} kinds`;
  });
  step('Bryggan, Neo4j, OpenCDE, Egen geodatakälla: tomma fält', async (assert, g) => {
    const quiet = [];
    for (const [row, go] of [[/^Databas via bryggan/, 'Anslut'], [/^Neo4j/, 'Lägg till källa'], [/^OpenCDE/, 'Lägg till källa'], [/^Egen geodatakälla/, 'Lägg till källa']]) { if (/Egen/.test(String(row))) g.shell.modes.get('inhamta').openSource('owngeodata'); else await g.press(row, { inside: '.dm-left' }); await waitFor(() => g.names('.dm-center').includes(go), 10000, 'its form'); await g.press(go, { inside: '.dm-center', last: true }); await wait(500); const why = g.seen('.dm-center .dm-error, .dm-center [aria-invalid="true"]').map((/** @type {any} */ x) => x.innerText).join(' / '); g.say(`${row}: ${why || 'NOTHING'} ${g.read('.dm-toast')}`); if (!why && !g.read('.dm-toast')) quiet.push(String(row)); }
    assert.deepEqual(quiet, []); return 'ok';
  });
  end();

  // What the walk found, held to it.
  test('inhamta: a file linked after going back from another has its own name and its own reading', async (assert) => {
    const g = await D.require('tests/gang').start(); const made = [];
    try {
      await drop(g, [csv('forsta.csv', 'a;b\n1,5;x\n')]); await ready(g);
      await picked(csv('andra.csv', 'kommun;invånare\nLuleå;79000\n'), async () => {
        await g.press(t('common.back')); await g.press(t('linked.pick')); await ready(g); const names = nameField(g); assert.ok(/andra/.test(names) && !/forsta/.test(names), names);
      });
    } finally { await g.leave(); for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);
  test('inhamta: a browser that cannot link a file on the disk does not offer it, and has the other ways to open one', async (assert) => {
    // Firefox and Safari have no showOpenFilePicker (data/linked-files `supported`); here it is taken away from the others too.
    const g = await D.require('tests/gang').start(); const own = Object.getOwnPropertyDescriptor(globalThis, 'showOpenFilePicker');
    try {
      Object.defineProperty(globalThis, 'showOpenFilePicker', { configurable: true, writable: true, value: undefined });
      await g.mode('hantera'); await zone(g); assert.ok(!g.names('.dm-center').includes(t('linked.pick')), 'no button that could only fail');
      assert.ok(g.seen('.dm-center dm-dropzone').length, 'a file is opened or dropped');
      await g.press(t('common.more'), { inside: '.dm-center' }); assert.ok(g.names('.dm-center').includes(t('import.folder')), 'a folder is chosen');
      await drop(g, [csv('vanlig.csv', 'a;b\n1;2\n')]); await ready(g); assert.ok(/vanlig/.test(nameField(g)), nameField(g));
    } finally { if (own) Object.defineProperty(globalThis, 'showOpenFilePicker', own); else delete /** @type {any} */ (globalThis).showOpenFilePicker; await g.leave(); }
    return 'ok';
  }, 60000);
  test('inhamta: the countries of the open APIs are large enough for a finger in a narrow window', async (assert) => {
    const g = await D.require('tests/gang').start();
    try {
      g.shell.store.set({ pendingImportSource: 'catalog' }); if (g.shell.store.get().mode !== 'inhamta') await g.mode('inhamta'); await waitFor(() => g.shell.el.querySelector('.dm-center button.dm-chip'), 20000, 'the countries');
      const small = Array.from(g.shell.el.querySelectorAll('.dm-center button.dm-chip')).map((/** @type {any} */ x) => ({ name: x.textContent, box: x.getBoundingClientRect() })).filter((x) => x.box.width && (x.box.height < 43.5 || x.box.width < 43.5)).map((x) => x.name);
      if (innerWidth < 1100) assert.deepEqual(small, []); else assert.ok(small.length || matchMedia('(any-pointer: coarse)').matches, 'small where a mouse is used');
    } finally { await g.leave(); }
    return `${innerWidth} px`;
  }, 60000);
  test('inhamta: the open APIs asked for before the sources are read show them, with the countries, once they are', async (assert) => {
    const connectors = D.require('api/connectors'); const list = connectors.list; let go = () => {}; const held = new Promise((r) => { go = () => r(null); }); connectors.list = async () => { await held; return list(); };
    const g = await D.require('tests/gang').start();
    try {
      if (g.shell.store.get().mode !== 'inhamta') await g.mode('inhamta'); g.shell.store.set({ pendingImportSource: 'catalog' });
      const page = await waitFor(() => g.shell.el.querySelector('.dm-center [data-api-catalog]'), 20000, 'the page'); assert.equal(page.textContent.trim(), t('common.loading'), 'it says that it reads'); assert.equal(g.shell.el.querySelectorAll('.dm-center [data-catalog]').length, 0);
      connectors.list = list; go(); await waitFor(() => g.shell.el.querySelector('.dm-center [data-catalog]') && g.shell.el.querySelector('.dm-center button.dm-chip'), 5000, 'the sources and their countries');
    } finally { connectors.list = list; go(); await g.leave(); }
    return 'ok';
  }, 60000);
  test('inhamta: a source pressed while a file is taken in lets it be taken in with the choices made', async (assert) => {
    const g = await D.require('tests/gang').start(); const importer = D.require('io/import'); const run = importer.run; const datasets = D.require('data/datasets'); let go = () => {}; const made = [];
    try {
      const file = csv('lankad.csv');
      await picked(file, async () => {
        await zone(g); await g.press(t('linked.pick')); await ready(g);
        importer.run = async (/** @type {any[]} */ ...a) => { await new Promise((r) => { go = () => r(null); }); const m = await run(...a); made.push(m.id); return m; };
        await g.press(t('common.import')); await wait(200); await g.press(/^Webbadress/, { inside: '.dm-left' }); await wait(200); go();
        await waitFor(() => made.length && g.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === made[0]), 20000, 'the dataset'); await wait(800);
        assert.ok(links.includes(made[0]), 'the file is still linked to it');
      });
    } finally { importer.run = run; go(); await g.leave(); for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);
  test('inhamta: Filer pressed while a file is being read again starts over, and the old file does not come back', async (assert) => {
    const g = await D.require('tests/gang').start(); const importer = D.require('io/import'); const real = importer.preview; let go = () => {};
    try {
      await drop(g, [csv('gammal.csv')]); await ready(g);
      importer.preview = async (/** @type {any[]} */ ...a) => { await new Promise((r) => { go = () => r(null); }); return real(...a); };
      await g.press(t('import.how')); await g.choose(t('import.delimiter'), t('import.delimiter.comma')); await wait(500); await g.press(/^Filer/, { inside: '.dm-left' }); await wait(100); go(); await wait(800);
      assert.ok(g.seen('.dm-center dm-dropzone').length, 'the drop zone stays; ' + g.read().slice(0, 300));
    } finally { importer.preview = real; go(); await g.leave(); }
    return 'ok';
  }, 60000);
  test('inhamta: a file that is cut off, damaged or locked is told of in the app\'s words', async (assert) => {
    const importer = D.require('io/import'); const id = '<' + '00'.repeat(16) + '>'; const key = '<' + '41'.repeat(32) + '>';
    // The smallest PDF with a password: one empty page, and keys that no empty password opens.
    const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>', `<< /Filter /Standard /V 1 /R 2 /O ${key} /U ${key} /P -4 >>`];
    let pdf = '%PDF-1.4\n'; const at = parts.map((x, i) => { const o = pdf.length; pdf += `${i + 1} 0 obj\n${x}\nendobj\n`; return o; }); const start = pdf.length;
    pdf += `xref\n0 5\n0000000000 65535 f \n${at.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 5 /Root 1 0 R /Encrypt 4 0 R /ID [${id} ${id}] >>\nstartxref\n${start}\n%%EOF\n`;
    const bad = /** @type {Array<[string, string, string]>} */ ([['trasig.zip', 'PK\u0003\u0004abc', 'zip'], ['trasig.xlsx', 'PK\u0003\u0004abc', 'broken'], ['trasig.pdf', '%PDF-1.7\nabc', 'broken'], ['trasig.gpkg', 'SQLite format 3\u0000abc', 'broken'], ['last.pdf', pdf, 'locked']]);
    const wrong = [];
    for (const [name, text, want] of bad) {
      const file = new File([text], name); let said = 'nothing';
      try { await importer.preview(file); const m = await importer.run(file, {}); if (m && m.id) await D.require('data/datasets').remove(m.id); } catch (err) { said = String(/** @type {any} */ (err).message); }
      if (said !== t('import.err.' + want)) wrong.push(name + ': ' + said);
    }
    assert.deepEqual(wrong, []); return 'ok';
  }, 60000);
  test('inhamta: OpenCDE without an address asks for the address', async (assert) => {
    const g = await D.require('tests/gang').start();
    try {
      await g.mode('inhamta'); await g.press(/^OpenCDE/, { inside: '.dm-left' }); await waitFor(() => g.names('.dm-center').includes('Lägg till källa'), 10000, 'its form'); await g.press('Lägg till källa', { inside: '.dm-center', last: true });
      await waitFor(() => g.seen('.dm-center .dm-error').length, 5000, 'an answer'); const said = g.seen('.dm-center .dm-error').map((/** @type {any} */ x) => x.innerText).join(' '); assert.ok(said.includes(t('families.err.required', { field: t('families.field.baseUrl') })), said);
    } finally { await g.leave(); }
    return 'ok';
  }, 60000);
})();
