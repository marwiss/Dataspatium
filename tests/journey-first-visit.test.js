// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The first visit (P-35, B-168): a person with an empty browser takes in one of each kind of file and then goes through every mode's
 * tabs, cards and bars for each of them, with the browser's Back, with deep links and with the keys alone. Everything on the screen
 * is read on the way: a raw text key, an English text in the Swedish interface, a control without a name, an error in the browser's
 * own words and an error nobody caught are faults; the errors shown and what else the accessibility check says are logged. The files
 * are made here, nothing is fetched (every question about the network is answered with no) and nothing is deleted.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('ai.section');
  const { test } = D.require('tests/harness');
  const { start, waitFor, wait } = D.require('tests/person');
  const a11y = D.require('tests/a11y');
  const i18n = D.require('ui/i18n');
  const t = i18n.t;
  const datasets = D.require('data/datasets');
  const say = (what, data) => console.log('DATASPATIUM-LOG: first visit ' + what + ' ' + JSON.stringify(data));

  /** The person, the datasets by kind, and how to put back what the parts replace. */
  const V = { p: /** @type {any} */ (null), ids: /** @type {Record<string, string>} */ ({}), undo: /** @type {Array<() => any>} */ ([]), before: /** @type {Set<string>} */ (new Set()), kept: /** @type {any[]} */ ([]) };
  /** The faults since the last part, each with the first place it was seen, and those already told. */
  const faults = new Map(); const told = new Set(); const notes = new Map();
  const fault = (what, where) => { if (!told.has(what) && !faults.has(what)) faults.set(what, where); };
  const note = (what, where) => { if (!notes.has(what)) { notes.set(what, where); say('note', { where, what }); } };
  /** Ends a part: every fault it met, once. */
  function settleUp(assert) {
    const list = Array.from(faults, ([what, where]) => `${where}: ${what}`);
    for (const what of faults.keys()) told.add(what);
    faults.clear();
    assert.deepEqual(list, [], 'faults on the screen');
  }

  // ---- what is read on the screen ----
  let words = /** @type {{english: Set<string>, roots: Set<string>}|null} */ (null);
  /** The English texts of three words or more that are no Swedish ones, and the first parts of the text keys. */
  async function readWords() {
    if (words) return;
    await i18n.loadLanguage('en');
    const sv = D.require('i18n/sv'); const en = D.require('i18n/en');
    const swedish = new Set(Object.values(sv));
    words = { english: new Set(Object.values(en).filter((v) => typeof v === 'string' && !v.includes('{') && v.trim().split(/\s+/).length >= 3 && !swedish.has(v))), roots: new Set(Object.keys(sv).map((k) => k.split('.')[0])) };
  }
  const FILE_OR_HOST = /\.(csv|tsv|xlsx?|ifc|ifczip|ifcxml|json|geojson|pdf|png|jpe?g|gpkg|las|laz|zip|xml|html?|md|py|r|sql|js|css|docx|pptx|svg|sqlite|ids|bcf|toml|txt|org|se|com|eu|no|dk|fi|is|io|net|int|gov|test)$/i;
  const isKey = (s) => /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_-]+)+$/.test(s) && !FILE_OR_HOST.test(s) && words.roots.has(s.split('.')[0]) && !s.endsWith('.');
  const ENGLISH = /\b(the|is not|cannot|undefined|failed to|unexpected|not found|of null|unknown)\b/i;
  const roots = () => [V.p.root].concat(Array.from(document.querySelectorAll('dialog[open], .dm-menu, .dm-toasts')));
  /** Reads everything shown now. @param {string} where */
  function look(where) {
    for (const root of roots()) {
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const s = String(n.nodeValue).trim();
        const el = n.parentElement;
        if (s.length < 3 || !el || el.closest('pre, code, textarea, script, style, .CodeMirror, [hidden]')) continue;
        if (isKey(s) && a11y.exposed(el)) fault(`the text key ${s}`, where);
        else if (words.english.has(s) && a11y.exposed(el)) fault(`English: "${s}"`, where);
        else if (/\[object \w+\]|(^|\s)undefined(\s|$)|\bNaN\b/.test(s) && !el.closest('dm-table, .dm-log') && a11y.exposed(el)) fault(`"${s.slice(0, 120)}"`, where);
      }
      for (const el of root.querySelectorAll('[aria-label], [title], [data-tip], [placeholder]')) {
        for (const a of ['aria-label', 'title', 'data-tip', 'placeholder']) {
          const s = (el.getAttribute(a) || '').trim();
          if (isKey(s)) fault(`the text key ${s} as ${a}`, where); else if (words.english.has(s)) fault(`English as ${a}: "${s}"`, where);
        }
      }
      for (const el of root.querySelectorAll('.dm-error, .dm-toast[data-kind="error"] .dm-toast-text')) {
        const s = (el.textContent || '').trim();
        if (!s || !a11y.exposed(el)) continue;
        if (ENGLISH.test(s)) fault(`an error in English: "${s.slice(0, 200)}"`, where); else note('error shown: ' + s.slice(0, 200), where);
      }
      for (const x of a11y.audit(root)) (x.rule === 'name' || x.rule === 'label' ? fault : note)(`${x.rule}: ${x.element}`, where);
    }
  }
  /** Waits until nothing in the workspace is loading, `ms` at most. */
  async function calm(ms = 5000) {
    const t0 = performance.now(); let still = 0;
    while (still < 3 && performance.now() - t0 < ms) {
      const busy = V.p.root.querySelector('[data-mode-loading], .dm-center dm-progress, .dm-center dm-button[loading], .dm-model-loading');
      still = busy && a11y.exposed(busy) ? 0 : still + 1;
      await wait(60);
    }
  }
  const center = () => V.p.root.querySelector('.dm-center');
  const buttonOf = (el) => (el && el.matches('button') ? el : el && el.querySelector('button'));
  const dialogs = () => Array.from(document.querySelectorAll('dialog[open]'));
  /** Closes what a press opened: menus, popovers and dialogs, as Escape and Stäng do. */
  async function tidy() {
    for (let i = 0; i < 6 && document.querySelector('.dm-menu'); i++) {
      document.querySelector('.dm-menu').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await wait(20);
    }
    for (let i = 0; i < 6 && dialogs().length; i++) {
      const d = /** @type {any} */ (dialogs().pop());
      const close = buttonOf(d.querySelector('.dm-dialog-close')) || buttonOf(d.querySelector('.dm-dialog-actions dm-button'));
      if (close) close.click(); else if (!d.dispatchEvent(new Event('cancel', { cancelable: true }))) await wait(20); else d.close();
      await wait(30);
      if (d.open) d.close();
    }
  }
  /** Opens a mode with a dataset chosen. */
  async function open(mode, id) {
    const { shell } = V.p;
    if (id && shell.store.get().selectedId !== id) shell.store.set({ selectedId: id });
    await shell.activate(mode);
    await waitFor(() => shell.store.get().mode === mode, 15000, 'the mode ' + mode);
    await calm();
  }

  function part(name, fn, ms = 120000) {
    test('the first visit: ' + name, async (assert) => {
      if (!V.p) {
        V.before = new Set((await datasets.list('all')).map((d) => d.id)); V.kept = await D.require('tests/harness').kept();
        V.p = await start();
        const files = D.require('platform/files');
        const pick = files.pick; const open_ = window.open; const full = Element.prototype.requestFullscreen;
        files.pick = async () => []; window.open = () => null; Element.prototype.requestFullscreen = async () => undefined;
        const pickers = ['showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker'].map((k) => /** @type {[string, any]} */ ([k, /** @type {any} */ (globalThis)[k]]));
        for (const [k, was] of pickers) if (was) /** @type {any} */ (globalThis)[k] = async () => { throw new DOMException('closed', 'AbortError'); };
        const onError = (e) => /ResizeObserver loop/.test(e.message || '') || fault('not caught: ' + String((e.reason && (e.reason.stack || e.reason.message)) || e.message || e.reason).slice(0, 300), 'the page');
        window.addEventListener('error', onError); window.addEventListener('unhandledrejection', onError);
        V.undo.push(() => {
          files.pick = pick; window.open = open_; Element.prototype.requestFullscreen = full;
          for (const [k, was] of pickers) if (was) /** @type {any} */ (globalThis)[k] = was;
          window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onError);
        });
      }
      await readWords();
      const said = await fn(assert, V.p);
      settleUp(assert);
      return said || 'ok';
    }, ms);
  }

  // ---- the files, made here ----
  const CSV = 'Ort;Invånare;Datum;Lat;Lon\nUmeå;91916;2026-01-05;63.8258;20.263\nLuleå;49123;2026-01-06;65.5848;22.1547\nBoden;28048;2026-01-07;65.8252;21.6887\n';
  const GEOJSON = JSON.stringify({ type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { namn: 'Torget' }, geometry: { type: 'Polygon', coordinates: [[[15.21, 59.27], [15.22, 59.27], [15.22, 59.28], [15.21, 59.28], [15.21, 59.27]]] } },
    { type: 'Feature', properties: { namn: 'Parken' }, geometry: { type: 'Polygon', coordinates: [[[15.23, 59.27], [15.24, 59.27], [15.24, 59.28], [15.23, 59.28], [15.23, 59.27]]] } }] });
  /** A PDF of one page with a line of text. */
  function pdf() {
    const body = 'BT /F1 18 Tf 60 700 Td (Protokoll fran motet i Umea) Tj ET';
    const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
    let out = '%PDF-1.4\n'; const at = objs.map((x, i) => { const p = out.length; out += `${i + 1} 0 obj\n${x}\nendobj\n`; return p; }); const xref = out.length;
    out += `xref\n0 6\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new File([out], 'protokoll.pdf', { type: 'application/pdf' });
  }
  async function picture() {
    const c = document.createElement('canvas'); c.width = 160; c.height = 120;
    const g = c.getContext('2d'); g.fillStyle = 'steelblue'; g.fillRect(0, 0, 160, 120); g.fillStyle = 'white'; g.fillRect(40, 30, 60, 60);
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('the browser made no PNG of the test\'s picture');
    return new File([/** @type {Blob} */ (blob)], 'huset.png', { type: 'image/png' });
  }
  /** A GeoPackage of two areas in SWEREF 99 TM. */
  async function gpkg() {
    const engine = new (D.require('engines/sqlite').SqliteEngine)();
    await engine.start();
    try {
      await engine.open();
      await engine.exec("create table gpkg_spatial_ref_sys (srs_name text, srs_id integer primary key, organization text, organization_coordsys_id integer, definition text, description text); insert into gpkg_spatial_ref_sys values ('SWEREF99 TM', 3006, 'EPSG', 3006, 'PROJCS[]', null)");
      await engine.exec("create table gpkg_contents (table_name text primary key, data_type text, identifier text, description text, last_change text, min_x real, min_y real, max_x real, max_y real, srs_id integer); insert into gpkg_contents values ('omraden', 'features', 'omraden', '', '2026-01-01', 600000, 6500000, 603000, 6501000, 3006)");
      await engine.exec("create table gpkg_geometry_columns (table_name text, column_name text, geometry_type_name text, srs_id integer, z integer, m integer); insert into gpkg_geometry_columns values ('omraden', 'geom', 'POLYGON', 3006, 0, 0)");
      await engine.exec('create table omraden (fid integer primary key, namn text, varde real, geom blob)');
      for (const [i, x] of [600000, 602000].entries()) {
        const ring = [[x, 6500000], [x, 6501000], [x + 1000, 6501000], [x + 1000, 6500000], [x, 6500000]];
        const b = new Uint8Array(8 + 13 + ring.length * 16); const dv = new DataView(b.buffer);
        b.set([0x47, 0x50, 0, 1]); dv.setInt32(4, 3006, true); b[8] = 1; dv.setUint32(9, 3, true); dv.setUint32(13, 1, true); dv.setUint32(17, ring.length, true);
        ring.forEach(([e, n], k) => { dv.setFloat64(21 + k * 16, e, true); dv.setFloat64(29 + k * 16, n, true); });
        await engine.run('insert into omraden (namn, varde, geom) values (?, ?, ?)', ['Ruta ' + (i + 1), i + 1.5, b]);
      }
      return new File([await engine.export()], 'omraden.gpkg', { type: 'application/geopackage+sqlite3' });
    } finally { engine.terminate(); }
  }
  /** A LAS 1.2 file of 400 points in SWEREF 99 TM. */
  function las() {
    const n = 400; const b = new Uint8Array(227 + n * 20); const dv = new DataView(b.buffer);
    b.set(new TextEncoder().encode('LASF')); b[24] = 1; b[25] = 2;
    dv.setUint16(94, 227, true); dv.setUint32(96, 227, true); dv.setUint16(105, 20, true); dv.setUint32(107, n, true);
    const base = [512000, 6571000, 30]; const top = [19, 19, 3];
    for (let k = 0; k < 3; k++) { dv.setFloat64(131 + k * 8, 0.01, true); dv.setFloat64(155 + k * 8, base[k], true); dv.setFloat64(179 + k * 16, base[k] + top[k], true); dv.setFloat64(187 + k * 16, base[k], true); }
    for (let i = 0; i < n; i++) { const r = 227 + i * 20; dv.setInt32(r, (i % 20) * 100, true); dv.setInt32(r + 4, Math.floor(i / 20) * 100, true); dv.setInt32(r + 8, (i % 4) * 100, true); dv.setUint16(r + 12, 100, true); b[r + 14] = 0x09; b[r + 15] = i % 4 ? 5 : 2; }
    return new File([b], 'punkter.las');
  }
  const KINDS = ['table', 'map', 'model', 'cloud', 'document', 'picture'];
  const MODES = ['hantera', 'soka', 'rita', 'bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela'];

  part('an empty browser has a way on in every mode', async (assert, p) => {
    // What earlier tests left does not count: the modes are shown an empty workspace.
    p.shell.store.set({ datasets: [], selectedId: null });
    const stuck = [];
    for (const mode of ['inhamta'].concat(MODES)) {
      await open(mode);
      look('empty, ' + mode);
      const count = () => { const own = center().querySelector('dm-tabs'); return own ? Array.from(own.querySelectorAll('[role="tab"]')) : []; };
      const tabs = mode === 'analysera' ? 0 : count().length;
      for (let i = 0; i < Math.max(1, tabs); i++) {
        if (tabs) { /** @type {HTMLElement} */ (count()[i]).click(); await calm(); look(`empty, ${mode}, tab ${i + 1}`); }
        for (const e of center().querySelectorAll('dm-empty-state')) if (a11y.exposed(e) && !e.querySelector('button:not([disabled])') && !(mode === 'soka' && i === 2)) stuck.push(`${mode}, tab ${i + 1}: ${(e.textContent || '').trim().slice(0, 100)}`);
      }
    }
    assert.deepEqual(stuck, [], 'an empty view without a way on');
    await open('exportera');
    /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (center().querySelector('dm-tabs [role="tab"]'))).click();
    await calm();
    p.shell.store.set({ datasets: [], selectedId: null });
    await p.press('.dm-center dm-empty-state dm-button', 'the way to Inhämta');
    await waitFor(() => p.shell.store.get().mode === 'inhamta', 5000, 'Inhämta');
    await p.shell.reloadDatasets();
  });

  part('one of each kind of file is taken in', async (assert, p) => {
    const files = [['table', () => new File([CSV], 'orter.csv', { type: 'text/csv' })], ['geojson', () => new File([GEOJSON], 'platser.geojson', { type: 'application/geo+json' })], ['map', gpkg],
      ['model', () => new File([D.require('tests/fixtures/ifc').ifcText({ spaces: true })], 'huset.ifc')], ['cloud', las], ['document', pdf], ['picture', picture]];
    const failed = [];
    for (const [kind, make] of files) {
      try {
        const meta = await p.takeIn([await /** @type {any} */ (make)()]);
        V.ids[/** @type {string} */ (kind)] = meta.id;
        await calm(); look('taken in: ' + kind);
      } catch (err) { failed.push(`${kind}: ${String((err && err.message) || err).slice(0, 300)}`); look('not taken in: ' + kind); }
    }
    // The GeoJSON file is another way in to the same views as the GeoPackage, which goes through them all: looked at where it is worked with.
    if (V.ids.geojson) for (const mode of ['bearbeta', 'visualisera']) { await open(mode, V.ids.geojson); look('geojson, ' + mode); }
    assert.deepEqual(failed, []);
    return Object.values(V.ids).map((id) => (p.shell.store.get().datasets.find((d) => d.id === id) || {}).kind).join(', ');
  }, 240000);

  part('a notebook of the app\'s own is added and opened, and a broken file is refused in plain words', async (assert, p) => {
    const notebooks = await D.ensure(['docgen'], () => D.require('analysis/notebooks')); const had = new Set((await notebooks.list()).map((n) => n.id));
    V.undo.push(async () => { for (const n of await notebooks.list()) if (!had.has(n.id)) await notebooks.remove(n.id); });
    const drop = async (file) => {
      await p.mode('inhamta');
      if (!p.see('.dm-center dm-dropzone')) await p.press('.dm-left [data-source="file"]', 'Fil');
      (await p.until('.dm-center dm-dropzone')).dispatchEvent(new CustomEvent('dm-files', { detail: { files: [file] }, bubbles: true }));
    };
    const many = (await datasets.list()).length;
    await drop(new File([JSON.stringify({ format: 'dataspatium-notebook/1', name: 'Första boken', cells: [{ type: 'markdown', source: '# Hej' }] })], 'forsta.nb.json', { type: 'application/json' }));
    const nb = await waitFor(async () => (await notebooks.list()).find((n) => !had.has(n.id)), 10000, 'the notebook');
    assert.equal(nb.name, 'Första boken');
    assert.equal((await datasets.list()).length, many, 'and no table of its cells');
    const go = await waitFor(() => { const a = Array.from(document.querySelectorAll('.dm-toast')).find((x) => (x.textContent || '').includes('Första boken')); return a && a.querySelector('dm-button button, button.dm-toast-action, button'); }, 5000, 'the way to it');
    look('the notebook added');
    /** @type {HTMLElement} */ (go).click();
    await waitFor(() => p.shell.store.get().mode === 'analysera' && center().textContent.includes('Hej'), 15000, 'the notebook open in Analysera');
    // The chosen table has coordinates, whose start tab (Karta) is worked out meanwhile: the notebook stays.
    await wait(600); await calm(); look('the notebook in Analysera');
    assert.ok(center().textContent.includes('Hej'), 'the notebook stays open');
    // A notebook from Jupyter, with one thing that cannot come along.
    await drop(new File([JSON.stringify({ cells: [{ cell_type: 'markdown', metadata: {}, source: ['# Från Jupyter'] }, { cell_type: 'code', metadata: {}, execution_count: 1, source: ['%matplotlib inline\n', 'x = 1'], outputs: [] }], metadata: { kernelspec: { name: 'python3', language: 'python', display_name: 'Python 3' } }, nbformat: 4, nbformat_minor: 5 })], 'jupyter.ipynb'));
    const from = await waitFor(async () => (await notebooks.list()).find((n) => n.name === 'jupyter'), 10000, 'the notebook from Jupyter');
    assert.deepEqual(from.cells.map((c) => c.type), ['markdown', 'python']);
    await waitFor(() => p.told().some((x) => x.includes(t('nb.ipynb.left.magic', { n: 1 }))), 5000, 'what was left out');
    look('a notebook from Jupyter');
    await drop(new File(['{"type": "FeatureCollection",\n "features": [\n'], 'avbruten.geojson'));
    const error = await waitFor(() => p.see('.dm-center .dm-error'), 10000, 'the refusal');
    assert.ok(/giltig JSON/.test(error.textContent), error.textContent);
    look('a broken file');
  });

  /** Opens what is folded in the workspace and the inspector: the cards' parts and Fler alternativ. */
  async function unfold(where) {
    const seen = new Set();
    for (let i = 0; i < 40; i++) {
      const next = Array.from(V.p.root.querySelectorAll('.dm-center details:not([open]) > summary, .dm-right details:not([open]) > summary, .dm-center button[aria-expanded="false"]:not([aria-haspopup]), .dm-right button[aria-expanded="false"]:not([aria-haspopup])'))
        .find((el) => a11y.exposed(el) && !el.closest('.dm-view-head, dm-view-bar') && !seen.has(a11y.nameOf(el)));
      if (!next) break;
      seen.add(a11y.nameOf(next));
      /** @type {HTMLElement} */ (next).click();
      await wait(40);
    }
    if (seen.size) { await calm(3000); look(where + ', unfolded'); }
    return seen.size;
  }
  for (const kind of KINDS) {
    part(`every mode's tabs and cards with the ${kind}`, async (_assert, p) => {
      const id = V.ids[kind]; if (!id) return 'not taken in';
      let views = 0; let folds = 0;
      for (const mode of MODES) {
        await open(mode, id);
        look(`${kind}, ${mode}`); folds += await unfold(`${kind}, ${mode}`); views++;
        const tabs = () => { const own = center() && center().querySelector('dm-tabs'); return own ? /** @type {HTMLElement[]} */ (Array.from(own.querySelectorAll('[role="tab"]'))) : []; };
        const way = mode === 'analysera' ? D.require('tests/open-check').tabs(p.root) : null; const names = way ? way.map((x) => x.name) : tabs().map((x) => x.textContent.trim());
        for (const name of names) {
          // Python fetches; R is tried once, with the table.
          if (mode === 'analysera' && (name === t('analysera.tabs.python') || (name === t('analysera.tabs.r') && kind !== 'table'))) continue;
          const tab = way ? way.find((x) => x.name === name) : tabs().find((x) => x.textContent.trim() === name);
          if (!tab) continue;
          if (way) await /** @type {any} */ (tab).go(); else /** @type {any} */ (tab).click(); await calm(3000);
          look(`${kind}, ${mode}, ${name}`); folds += await unfold(`${kind}, ${mode}, ${name}`); views++;
          await tidy();
        }
      }
      if (p.shell.store.get().selectedId !== id) note('the choice moved from the ' + kind, 'the sweep');
      return `${views} views, ${folds} folds`;
    }, 240000);
  }

  const LEAVE = /ta bort|radera|töm|släng|papperskorg|spela in|film|starta om|\bVR\b|ege[nt] fönster|helskärm|lossa|skriv ut/i;
  /** The buttons in the bars: the tool row and the view's head. */
  const bars = () => Array.from(V.p.root.querySelectorAll('.dm-toolrow button, .dm-center .dm-view-head button')).filter((b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true' && a11y.exposed(b));
  for (const kind of KINDS) {
    part(`every button in the bars with the ${kind}`, async (_assert, p) => {
      const id = V.ids[kind]; if (!id) return 'not taken in';
      const { shell } = p; const left = []; let pressed = 0; const t0 = performance.now();
      /** The views of the head (3D, 2D, Tabell …): each has bars of its own. */
      const views = () => /** @type {HTMLElement[]} */ (Array.from(p.root.querySelectorAll('.dm-center .dm-view-head [role="tab"]')).filter(a11y.exposed));
      const chosen = () => { const v = views().find((x) => x.getAttribute('aria-selected') === 'true'); return v ? v.textContent.trim() : ''; };
      for (const mode of ['bearbeta', 'hantera', 'visualisera']) {
        await open(mode, id);
        const names = views().map((x) => x.textContent.trim());
        for (const view of names.length ? names : ['']) {
          const back = async () => {
            if (shell.store.get().mode !== mode || shell.store.get().selectedId !== id) await open(mode, id);
            const tab = view && chosen() !== view ? views().find((x) => x.textContent.trim() === view) : null;
            if (tab) { tab.click(); await wait(80); await calm(); }
          };
          await back();
          const done = new Set(); const where = [kind, mode, view].filter(Boolean).join(', ');
          for (;;) {
            const b = bars().find((x) => x.getAttribute('role') !== 'tab' && !done.has(a11y.nameOf(x).replace(/\d+/g, '#')));
            if (!b) break;
            const name = a11y.nameOf(b).replace(/\d+/g, '#');
            done.add(name);
            if (LEAVE.test(name) || LEAVE.test(b.getAttribute('data-tip') || '')) continue;
            if (performance.now() - t0 > 180000) { left.push(`${where}: ${name}`); continue; }
            const was = b.getAttribute('aria-pressed');
            b.click(); pressed++;
            await wait(80); await calm(2500);
            look(`${where}, pressed ${name}`);
            await tidy();
            // A switch goes back to what it was, so that the next button meets the view as it was.
            if (was !== null && b.isConnected && b.getAttribute('aria-pressed') !== was && !b.disabled) { b.click(); await wait(40); }
            await back();
          }
          say('bars', { where, names: Array.from(done) });
          // A model that is drawn has the navigation in its bar: without it the part would have pressed nothing of the view.
          if (mode === 'bearbeta' && view === names[0] && (kind === 'model' || kind === 'cloud') && !p.root.querySelector('.dm-toolrow [data-view-tool]:not([waiting])')) fault('the bar has no navigation', where);
        }
      }
      if (left.length) say('not pressed in time', { kind, left });
      return `${pressed} buttons`;
    }, 240000);
  }

  part('the browser\'s Back and Forward go between the modes, and links open what they name or say that it is gone', async (assert, p) => {
    await tidy();
    const at = (id) => waitFor(() => p.shell.store.get().mode === id, 8000, 'the mode ' + id);
    // Under 1 100 px a panel may lie open as a sheet, which Back closes first.
    p.shell.closeSheets(); await wait(30);
    await p.mode('hantera'); await p.mode('soka'); await p.mode('exportera');
    history.back(); await at('soka');
    history.back(); await at('hantera');
    history.forward(); await at('soka');
    assert.equal(location.hash, '#/soka');
    const id = V.ids.table; assert.ok(id, 'the table');
    const ds = p.shell.store.get().datasets.find((d) => d.id === id);
    p.shell.store.set({ selectedId: null });
    location.hash = '#/exportera/' + encodeURIComponent(ds.shortName);
    await at('exportera');
    await waitFor(() => p.shell.store.get().selectedId === id, 5000, 'the dataset of the link');
    history.back(); await at('soka');
    location.hash = '#/bearbeta/finns-inte';
    await at('bearbeta');
    await waitFor(() => p.told().some((x) => x.includes('finns-inte')), 5000, 'that the link\'s dataset is not here');
    assert.equal(location.hash, '#/bearbeta', 'the address does not name it');
    look('a link to what is gone');
    location.hash = '#/inhamta/ingen-kalla';
    await waitFor(() => p.told().some((x) => x.includes(t('import.link.missing', { name: 'ingen-kalla' }))), 8000, 'that the link\'s source does not exist');
  });

  part('the shell by the keys alone', async (assert, p) => {
    const key = (k, o = {}) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, o)));
    const main = center();
    await p.mode('soka'); await calm();
    // The tab the parts before left open may have no field.
    /** @type {HTMLElement} */ (center().querySelector('dm-tabs [role="tab"]')).click();
    const field = await waitFor(() => center().querySelector('input'), 5000, 'the search field');
    field.focus();
    key('8', { altKey: true });
    await waitFor(() => p.shell.store.get().mode === 'visualisera', 15000, 'Alt+8');
    assert.equal(document.activeElement, main, 'the keys go on from the workspace');
    const unreachable = Array.from(p.root.querySelectorAll('.dm-topbar button')).filter((b) => a11y.exposed(b) && !b.disabled && b.tabIndex < 0).map((b) => a11y.nameOf(b));
    assert.deepEqual(unreachable, [], 'every button of the top bar is reached with Tab');
    // The palette: opened, searched, used and closed with the keys.
    key('k', { ctrlKey: true });
    const palette = await waitFor(() => document.querySelector('dialog.dm-palette[open]'), 15000, 'Ctrl+K');
    look('the palette');
    const box = /** @type {HTMLInputElement} */ (palette.querySelector('input'));
    assert.equal(document.activeElement, box, 'the focus in its field');
    key('2', { altKey: true }); await wait(100);
    assert.equal(p.shell.store.get().mode, 'visualisera', 'the mode stays behind an open dialog');
    box.value = t('palette.goto', { mode: t('mode.exportera') }); box.dispatchEvent(new Event('input', { bubbles: true }));
    const first = palette.querySelector('[role="option"]');
    key('Enter');
    await waitFor(() => p.shell.store.get().mode === 'exportera', 8000, 'the mode chosen in the palette').catch((err) => {
      throw new Error(`${err.message}: ${first ? first.textContent : 'nothing found'}; the mode ${p.shell.store.get().mode}, ${location.hash}; ${palette.isConnected ? 'open' : 'closed'}; ${(p.shell.logList.textContent || '').slice(-300)}`);
    });
    assert.ok(!document.querySelector('dialog.dm-palette'), 'and the palette closed');
    await calm();
    // Tab reaches the chosen tab alone; the arrows go on from it, round past the last.
    const tabs = () => /** @type {HTMLElement[]} */ (Array.from(center().querySelector('dm-tabs').querySelectorAll('[role="tab"]')));
    const at = tabs().findIndex((x) => x.getAttribute('aria-selected') === 'true');
    assert.equal(tabs().map((x) => x.tabIndex).join(), tabs().map((_, i) => (i === at ? 0 : -1)).join(), 'only the chosen tab is in the tab order');
    // Who gives the work area the focus is told when a step fails.
    const taken = []; const given = main.focus; main.focus = function (...a) { taken.push(String(new Error().stack).split('\n').slice(2, 7).map((x) => x.trim().replace(/file:.*\/(?=[^/]+$)/, '')).join(' < ')); given.apply(this, a); };
    tabs()[at].focus();
    for (let i = 1; i <= tabs().length; i++) {
      key('ArrowRight'); await calm();
      const next = tabs()[(at + i) % tabs().length];
      assert.equal(next.getAttribute('aria-selected'), 'true', 'the arrow chose the next tab');
      const has = /** @type {any} */ (document.activeElement);
      assert.ok(has === next, `the focus is on ${next.textContent}, not on ${has ? has.localName + ' ' + a11y.nameOf(has) : 'nothing'}; step ${i} of ${tabs().length} from ${at}, given to the work area by: ${taken.join(' || ') || 'nobody'}`);
    }
    delete /** @type {any} */ (main).focus;
    // The top bar's own buttons, each pressed once; the language and the theme are left as they were.
    const theme = D.require('ui/theme'); const was = theme.get();
    for (const b of Array.from(p.root.querySelectorAll('.dm-topbar-right button')).filter((x) => a11y.exposed(x) && !(/** @type {any} */ (x).disabled))) {
      const name = a11y.nameOf(b);
      /** @type {HTMLElement} */ (b).click(); await wait(150); await calm(3000);
      look('the top bar, ' + name);
      await tidy();
      if (b.closest('[data-panel-toggle]') || b.getAttribute('aria-expanded') === 'true') { /** @type {HTMLElement} */ (b).click(); await wait(30); }
    }
    for (let i = 0; i < 3 && theme.get() !== was; i++) p.shell.toggleTheme();
    assert.equal(theme.get(), was, 'the theme as it was');
  });

  test('the first visit: cleanup', async () => {
    if (V.p) {
      say('asked to fetch', Array.from(new Set(V.p.asked)));
      await tidy();
      if (D.has('ui/assistant')) { const open_ = D.require('ui/assistant').current(); if (open_) open_.panel.close(); }
      for (const undo of V.undo.reverse()) await undo();
      await V.p.leave();
      for (const d of await datasets.list('all')) if (!V.before.has(d.id)) await datasets.remove(d.id).catch(() => {});
      await D.require('tests/harness').takeAway(V.kept);
    }
    i18n.unloadLanguage('en');
    return 'ok';
  });
})();
