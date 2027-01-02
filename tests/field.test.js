// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for collecting in the field: a dataset's columns and rules become a form with no rows in it, the phone fills in rows
 * with position and photos and judges them like the computer does, a draft survives the page being dropped, and the rows
 * come back as a new version with the photos as an image collection and the positions on a map. Both ends run in this
 * page; position and camera are stubs, and no network is used.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fieldForm = D.require('data/field-form');
  const collect = D.require('data/field-collect');
  const datasets = D.require('data/datasets');
  const rules = D.require('data/rules');
  const idb = D.require('platform/storage/idb');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  async function make(name, columns, rows) {
    const meta = await datasets.create({ name, columns: columns.map(([n, type]) => ({ name: n, type })), rows });
    created.push(meta.id);
    return meta;
  }
  const rowsOf = async (id, cols = '*') => { const h = await datasets.ensureOpen(id); const r = await h.engine.exec(`select ${cols} from data order by rowid`); return r[0] ? r[0].values : []; };
  /** A real JPEG of the given size, as a camera would hand it over. */
  async function photo(width, height, name = 'foto.jpg') {
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const g = canvas.getContext('2d'); g.fillStyle = '#336699'; g.fillRect(0, 0, width, height); g.fillStyle = '#ffffff'; g.fillRect(10, 10, width / 2, height / 2);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    return new File([blob], name, { type: 'image/jpeg' });
  }
  const POSITION = { coords: { latitude: 63.8258, longitude: 20.263, accuracy: 7.6 }, timestamp: Date.parse('2026-06-01T10:00:00Z') };
  const geolocation = (result = POSITION) => ({ getCurrentPosition(ok, bad) { setTimeout(() => (result.code ? bad(result) : ok(result)), 0); } });

  /** A form for a small inventory, from a dataset with a rule of each kind that matters here. */
  async function inventory(name = 'Inventering') {
    const meta = await make(name, [['plats', 'text'], ['antal', 'integer'], ['matt', 'number'], ['datum', 'date'], ['ok', 'boolean'], ['anteckning', 'text']], [['Hemlig plats Ö', 3, 1.5, '2026-01-02', 1, 'x']]);
    await rules.add(meta.id, { type: 'notnull', column: 'plats' });
    await rules.add(meta.id, { type: 'range', column: 'antal', min: 0, max: 100 });
    await rules.add(meta.id, { type: 'regex', column: 'plats', pattern: '^[A-ZÅÄÖ]' });
    await rules.add(meta.id, { type: 'completeness', column: 'matt', threshold: 0.5 });
    return meta;
  }
  async function phone(root, options = {}) {
    const mobile = D.require('mobile/app');
    return mobile.start(root, Object.assign({ hash: '', geolocation: geolocation() }, options));
  }
  function mount(width = 360) {
    const root = document.createElement('div');
    root.style.cssText = `position:absolute; left:-10000px; width:${width}px; height:800px;`;
    document.body.appendChild(root);
    return root;
  }
  /** The form package kept on the phone, as if a computer had sent it. */
  async function deliver(app, form) {
    const mobile = D.require('mobile/app');
    const pack = await fieldForm.packForm(form);
    const meta = await mobile.keep(pack.blob, pack.name, 'Datorn');
    app.state.bundles = await mobile.listBundles();
    await app.field.adopt(meta);
    return (await mobile.listBundles()).find((b) => b.kind === 'form' && b.form.id === form.id);
  }
  async function cleanPhone(app, form) {
    const mobile = D.require('mobile/app');
    if (form) { for (const r of await idb.getSetting('mobile.field.rows.' + form.id, []) || []) for (const p of r.photos || []) await idb.deleteBlob('mfield:' + p.name); await idb.setSetting('mobile.field.rows.' + form.id, []); await idb.setSetting('mobile.field.draft.' + form.id, null); }
    if (app) app.destroy();
    for (const b of await mobile.listBundles()) await mobile.removeBundle(b.id);
  }
  const input = (root, name) => /** @type {any} */ (root.querySelector(`[data-field="${name}"]`));
  function type(root, name, value) {
    const el = input(root, name);
    el.value = value;
    el.dispatchEvent(new Event(el.tagName === 'DM-SELECT' ? 'change' : 'input', { bubbles: true }));
  }
  const press = (root, label) => {
    const b = Array.from(root.querySelectorAll('dm-button')).find((x) => x.getAttribute('label') === label);
    if (!b) throw new Error('no button: ' + label);
    /** @type {HTMLElement} */ (b.querySelector('button')).click();
  };

  test('field: a dataset becomes a form with fields, choices and rules, and no rows leave with it', async (assert) => {
    const meta = await inventory('Formulärets källa');
    const handle = await datasets.ensureOpen(meta.id);
    const kod = handle.columns.find((c) => c.name === 'ok');
    assert.equal(kod.type, 'boolean');
    const form = await collect.formFor(meta.id);
    assert.deepEqual(form.fields.map((f) => f.name), ['plats', 'antal', 'matt', 'datum', 'ok', 'anteckning']);
    assert.ok(form.fields.find((f) => f.name === 'anteckning').long, 'a note gets several lines');
    const compiled = await collect.compile(meta.id, form);
    assert.ok(compiled.fields.find((f) => f.name === 'plats').required, 'a not-null rule makes the field required');
    assert.equal(compiled.rules.length, 2, 'range and pattern go to the phone');
    assert.ok(compiled.rules.every((r) => r.sql && r.text && !r.text.includes('{')), 'as the same SQL, with a readable text');
    assert.equal(compiled.leftToComputer.length, 1, 'a rule about the whole table stays on the computer');
    // A column switched off is not asked for, and a rule about it stays behind.
    const without = JSON.parse(JSON.stringify(form));
    without.fields.find((f) => f.name === 'antal').include = false;
    const smaller = await collect.compile(meta.id, without);
    assert.ok(!smaller.fields.some((f) => f.name === 'antal') && smaller.rules.length === 1 && smaller.leftToComputer.length === 2);
    // The package holds the form and nothing from the rows.
    const pack = await collect.packageForm(meta.id, form);
    const read = await fieldForm.readPackage(pack.blob);
    assert.equal(read.kind, fieldForm.FORM_KIND);
    const text = JSON.stringify(read.manifest);
    assert.ok(!text.includes('Hemlig plats'), 'no values from the rows');
    assert.deepEqual(Object.keys(read.entries), [fieldForm.MANIFEST], 'one file only');
    // The form is kept in the dataset, follows it through a reload, and follows its columns.
    await datasets.flushSaves();
    datasets.close(meta.id);
    const again = await collect.formFor(meta.id);
    assert.equal(again.id, form.id, 'the same form after a reload');
    const reopened = await datasets.ensureOpen(meta.id);
    await reopened.engine.run('alter table data add column ny text');
    const ctx = D.require('data/operations').makeContext(reopened.engine, reopened.columns);
    ctx.addColumn({ name: 'ny', type: 'text', label: 'ny' });
    await datasets.writeColumns(reopened, ctx.columns);
    const grown = await collect.formFor(meta.id);
    assert.equal(grown.fields.find((f) => f.name === 'ny').include, false, 'a new column joins switched off');
    return 'ok';
  }, 30000);

  test('field: value labels and an allowed-values rule become choices, and an empty dataset can be started from a list', async (assert) => {
    const meta = await make('Med etiketter', [['kon', 'integer'], ['typ', 'text']], [[1, 'a']]);
    const handle = await datasets.ensureOpen(meta.id);
    const ctx = D.require('data/operations').makeContext(handle.engine, handle.columns);
    ctx.column('kon').valueLabels = { labels: [[1, 'Kvinna'], [2, 'Man']] };
    await datasets.writeColumns(handle, ctx.columns);
    await rules.add(meta.id, { type: 'inset', column: 'typ', values: 'Ek; Tall; Gran' });
    const compiled = await collect.compile(meta.id, await collect.formFor(meta.id));
    assert.deepEqual(compiled.fields[0].options, [{ value: 1, label: 'Kvinna' }, { value: 2, label: 'Man' }]);
    assert.deepEqual(compiled.fields[1].options.map((o) => o.value), ['Ek', 'Tall', 'Gran']);
    const view = D.require('ui/field/field-view');
    assert.equal(view.optionsText(compiled.fields[0].options), '1 = Kvinna\n2 = Man');
    assert.deepEqual(view.parseOptions('1 = Kvinna\n2 = Man', 'integer'), compiled.fields[0].options);
    assert.deepEqual(view.parseOptions('Ek\nTall', 'text').map((o) => o.label), ['Ek', 'Tall']);
    const empty = await collect.createEmpty('Ny insamling', `plats\nantal: ${t('type.integer').toLowerCase()}\nmatt: number\ndatum: date\nnote: med kolon: text`);
    created.push(empty.id);
    const cols = await datasets.columns(empty.id);
    assert.deepEqual(cols.slice(0, 4).map((c) => c.type), ['text', 'integer', 'number', 'date']);
    assert.equal(empty.rowCount, 0);
    let message = '';
    try { await collect.createEmpty('Tom', '  \n '); } catch (err) { message = err.message; }
    assert.equal(message, t('field.err.nocolumns'));
    return 'ok';
  }, 20000);

  test('field: values are read as the column type, and a row is checked before it is kept', async (assert) => {
    const number = { name: 'n', type: 'number' };
    assert.equal(fieldForm.coerce(number, '1 234,5').value, 1234.5, 'decimal comma and space');
    assert.equal(fieldForm.coerce(number, '12.5').value, 12.5);
    assert.ok(fieldForm.coerce(number, 'tolv').error);
    assert.ok(fieldForm.coerce({ name: 'i', type: 'integer' }, '1,5').error, 'not an integer');
    assert.equal(fieldForm.coerce({ name: 'i', type: 'integer' }, '15').value, 15);
    assert.equal(fieldForm.coerce({ name: 'd', type: 'date' }, '2026-02-28').value, '2026-02-28');
    assert.ok(fieldForm.coerce({ name: 'd', type: 'date' }, '2026-02-30').error, 'no such day');
    assert.equal(fieldForm.coerce({ name: 'b', type: 'boolean' }, 'false').value, false);
    assert.equal(fieldForm.coerce({ name: 'b', type: 'boolean' }, '').value, null, 'not answered is not no');
    const coded = { name: 'k', type: 'integer', options: [{ value: 1, label: 'A' }, { value: 2, label: 'B' }] };
    assert.equal(fieldForm.coerce(coded, '2').value, 2, 'a code keeps its type');
    assert.ok(fieldForm.coerce(coded, '3').error, 'not one of the choices');
    const form = { fields: [{ name: 'plats', type: 'text', required: true }, { name: 'ok', type: 'boolean', required: true }], position: 'required', photo: 'required' };
    const bad = fieldForm.validate(form, { plats: '  ', ok: '' }, {});
    assert.deepEqual(Object.keys(bad.errors).sort(), ['__photo', '__position', 'ok', 'plats']);
    const fine = fieldForm.validate(form, { plats: ' Umeå ', ok: 'false' }, { position: { lat: 1, lon: 2 }, photos: 1 });
    assert.ok(fine.ok);
    assert.deepEqual(fine.values, { plats: 'Umeå', ok: false });
    return 'ok';
  });

  test('field: the phone judges a row by the same rules as the computer', async (assert) => {
    const rows = [['Umeå', 5, 7, '901 87', '19121212-1212'], ['umeå', 500, 2, '90187', '19121212-1213'], ['Luleå', 1, 1, 'x', null], ['Kiruna', 5, 9, '981 31', '191212121212'], [null, null, null, null, null]];
    const meta = await make('Regellikhet', [['plats', 'text'], ['antal', 'integer'], ['max', 'integer'], ['post', 'text'], ['pnr', 'text']], rows);
    const added = [
      await rules.add(meta.id, { type: 'regex', column: 'plats', pattern: '^[A-ZÅÄÖ]' }),
      await rules.add(meta.id, { type: 'range', column: 'antal', min: 0, max: 100 }),
      await rules.add(meta.id, { type: 'compare', column: 'antal', operator: 'le', column2: 'max' }),
      await rules.add(meta.id, { type: 'format', column: 'post', format: 'se_postnr' }),
      await rules.add(meta.id, { type: 'identifier', column: 'pnr', kind: 'se_pnr' }),
      await rules.add(meta.id, { type: 'length', column: 'plats', min: 2, max: 5 }),
      await rules.add(meta.id, { type: 'not_in', column: 'plats', values: 'Luleå' }),
    ];
    const form = await collect.compile(meta.id, Object.assign(await collect.formFor(meta.id), { position: 'off', photo: 'off' }));
    assert.equal(form.rules.length, added.length, 'all seven go to the phone');
    const sqlite = D.require('engines/sqlite');
    const engine = new sqlite.SqliteEngine();
    await engine.start();
    await engine.open();
    try {
      const checker = await fieldForm.createChecker(engine, form);
      const handle = await datasets.ensureOpen(meta.id);
      for (const rule of added) {
        const v = rules.violation(rule, handle.columns, {});
        const res = await handle.engine.exec(`select plats, antal, max, post, pnr from data where ${v.sql}`, v.params);
        const onComputer = (res[0] ? res[0].values : []).map((r) => JSON.stringify(r)).sort();
        const onPhone = [];
        for (const row of rows) {
          const values = { plats: row[0], antal: row[1], max: row[2], post: row[3], pnr: row[4] };
          const broken = await checker.check(values);
          if (broken.some((x) => x.id === rule.id)) onPhone.push(JSON.stringify(row));
        }
        assert.deepEqual(onPhone.sort(), onComputer, `the same rows break ${rule.type}`);
      }
      // A uniqueness rule compares with the rows already on the phone; a rule that cannot run here is left to the computer.
      const local = Object.assign({}, form, { rules: [{ id: 'u', text: 'unik', sql: rules.violation({ type: 'unique', column: 'plats' }, []).sql, params: [] }, { id: 'x', text: 'fel', sql: 'nosuchcolumn = 1', params: [] }] });
      const second = new sqlite.SqliteEngine();
      await second.start(); await second.open();
      const checker2 = await fieldForm.createChecker(second, local);
      assert.deepEqual((await checker2.check({ plats: 'Umeå' }, [{ plats: 'Umeå' }])).map((r) => r.id), ['u']);
      assert.deepEqual((await checker2.check({ plats: 'Piteå' }, [{ plats: 'Umeå' }])).map((r) => r.id), []);
      // Two rows at once each get their own answer (P-2620).
      assert.deepEqual((await Promise.all(['Umeå', 'Piteå', 'Umeå'].map((plats) => checker2.check({ plats }, [{ plats: 'Umeå' }])))).map((list) => list.length), [1, 0, 1]);
      second.terminate();
    } finally { engine.terminate(); }
    return 'ok';
  }, 30000);

  test('field: on the phone a row is filled in with position and photos, and rules stop it once', async (assert) => {
    const meta = await inventory('På telefonen');
    const form = await collect.compile(meta.id, Object.assign(await collect.formFor(meta.id), { instructions: 'Räkna träden', position: 'required', photo: 'optional' }));
    form.fields.find((f) => f.name === 'datum').sticky = true;
    const root = mount();
    // The test page has no mobile styles of its own; without them nothing below says how the phone page looks.
    const sheet = document.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = new URL('../src/mobile/mobile.css', location.href).href;
    await new Promise((resolve, reject) => { sheet.onload = resolve; sheet.onerror = reject; document.head.appendChild(sheet); });
    let app = null;
    try {
      app = await phone(root);
      const bundle = await deliver(app, form);
      app.render();
      assert.ok(root.textContent.includes(form.title), 'the form is listed on the start page');
      assert.ok(!Array.from(root.querySelectorAll('.dm-m-card')).some((c) => c.textContent.includes(t('mobile.received.title')) && c.textContent.includes(form.title)), 'not among received files');
      await app.field.open(bundle);
      assert.equal(app.state.screen, 'field');
      assert.ok(root.textContent.includes('Räkna träden'), 'the instructions are shown');
      press(root, t('field.row.add'));
      await waitFor(() => input(root, 'plats'), 2000, 'the row form');
      assert.equal(app.state.screen, 'fieldrow');
      const position = await waitFor(() => { const el = root.querySelector('[data-position]'); return el && el.textContent.includes('63') ? el : null; }, 2000, 'the position');
      assert.ok(position.textContent.includes('8'), 'with its accuracy rounded: ' + position.textContent);
      // Nothing filled in: the required field stops it and says so at the field.
      press(root, t('field.save.next'));
      await waitFor(() => Array.from(root.querySelectorAll('.dm-field-error')).some((e) => !e.hidden && e.textContent === t('field.err.required')), 2000, 'the required message');
      assert.equal((await D.require('mobile/field').loadRows(form.id)).length, 0, 'nothing kept');
      // Wrong type at the field; a rule stops it once and says which.
      type(root, 'plats', 'umeå');
      type(root, 'antal', 'många');
      input(root, 'antal').dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => Array.from(root.querySelectorAll('.dm-field-error')).some((e) => !e.hidden && e.textContent === t('field.err.number')), 2000, 'the number message');
      type(root, 'antal', '500');
      type(root, 'matt', '1,5');
      type(root, 'datum', '2026-06-01');
      type(root, 'ok', 'true');
      press(root, t('field.save.next'));
      await waitFor(() => app.field.edit && app.field.edit.broken.length === 2, 5000, 'two rules broken');
      const shown = Array.from(root.querySelectorAll('.dm-field-error')).filter((e) => !e.hidden).map((e) => e.textContent);
      assert.ok(shown.length >= 2, 'the rule texts are at the fields: ' + shown.join(' | '));
      assert.equal((await D.require('mobile/field').loadRows(form.id)).length, 0, 'still nothing kept');
      // A photo larger than the form allows is scaled before it is stored.
      await app.field.addPhotos([await photo(3000, 2000)]);
      const img = /** @type {HTMLImageElement} */ (await waitFor(() => root.querySelector('.dm-m-photo img'), 3000, 'the thumbnail'));
      await waitFor(() => img.naturalWidth > 0, 3000, 'the picture decoded');
      assert.equal(img.naturalWidth, 2048, 'scaled to the long side');
      assert.equal(img.naturalHeight, Math.round(2000 * 2048 / 3000));
      assert.ok(img.getBoundingClientRect().width > 40, 'shown at a size that can be seen: ' + img.getBoundingClientRect().width);
      // The second press keeps it, with the rules noted.
      press(root, t('field.save.next'));
      await waitFor(() => app.field.edit && app.field.edit.broken.length === 2 && app.field.edit.accept, 3000, 'still asking after the change');
      press(root, t('field.save.next'));
      await waitFor(() => app.field.rows.length === 1, 5000, 'kept');
      const row = app.field.rows[0];
      assert.equal(row.values.antal, 500); assert.equal(row.values.matt, 1.5); assert.equal(row.values.ok, true);
      assert.equal(row.warnings.length, 2, 'the broken rules are noted');
      assert.equal(row.position.lat, POSITION.coords.latitude);
      assert.equal(row.photos.length, 1);
      // The next row keeps what the form says should stay.
      await waitFor(() => input(root, 'datum') && app.field.edit && app.field.edit.id !== row.id, 2000, 'the next row');
      assert.equal(input(root, 'datum').value, '2026-06-01', 'a sticky field stays');
      assert.equal(input(root, 'plats').value, '', 'others start empty');
      // A narrow phone: nothing runs off the side, and everything can be hit with a finger.
      assert.ok(root.scrollWidth <= root.clientWidth + 1, `no sideways scrolling: ${root.scrollWidth} > ${root.clientWidth}`);
      for (const el of Array.from(root.querySelectorAll('.dm-m-actions dm-button > button, .dm-m-main input, .dm-m-main select'))) {
        if (el.getBoundingClientRect().height) assert.ok(el.getBoundingClientRect().height >= 44, `at least 44 px: ${el.outerHTML.slice(0, 80)} ${el.getBoundingClientRect().height}`);
      }
      return 'ok';
    } finally { await cleanPhone(app, form); root.remove(); sheet.remove(); }
  }, 45000);

  test('field: a row that lacks something says so once, and a second press says what (J175)', async (assert) => {
    const meta = await inventory('Två tryck'); const form = await collect.compile(meta.id, Object.assign(await collect.formFor(meta.id), { photo: 'optional', position: 'optional' }));
    const root = mount(); let app = null;
    // The form's own messages: the workspace has some of its own to say (that it has no backup), from tests before this one.
    const label = form.fields.find((f) => f.name === 'plats').label || 'plats'; const own = [t('field.err.fix'), t('field.err.still', { list: label })];
    const messages = () => Array.from(document.querySelectorAll('.dm-toast[data-kind="warn"]')).map((x) => x.textContent.trim()).filter((x) => own.includes(x));
    try {
      app = await phone(root); await app.field.open(await deliver(app, form)); press(root, t('field.row.add')); await waitFor(() => input(root, 'plats'), 2000, 'the row form');
      await app.field.saveRow(false); assert.deepEqual(messages(), [t('field.err.fix')], 'the first press');
      await app.field.saveRow(false); assert.deepEqual(messages(), [own[1]], 'the second, in its place');
      type(root, 'plats', 'Stockholm'); await app.field.saveRow(false); if (app.field.edit) await app.field.saveRow(false); assert.ok(!app.field.edit, 'and saved once it is there: ' + messages().join(' | '));
    } finally { for (const x of Array.from(document.querySelectorAll('.dm-toast'))) x.remove(); if (app) app.destroy(); root.remove(); await datasets.remove(meta.id).catch(() => {}); }
    return 'ok';
  }, 30000);

  test('field: a photo is taken with the camera or chosen among the phone\'s pictures, and both go the same way in', async (assert) => {
    const meta = await inventory('Välj bild'); const form = await collect.compile(meta.id, Object.assign(await collect.formFor(meta.id), { maxPhotos: 2 }));
    const root = mount(); let app = null; const real = HTMLInputElement.prototype.click; const asked = /** @type {any[]} */ ([]);
    const files = [await photo(640, 480, 'ny.jpg'), await photo(320, 240, 'gammal.jpg')];
    HTMLInputElement.prototype.click = function () {
      if (this.type !== 'file') { real.call(this); return; }
      asked.push(this.getAttribute('capture')); const dt = new DataTransfer(); dt.items.add(files[asked.length - 1]); this.files = dt.files; this.dispatchEvent(new Event('change'));
    };
    try {
      app = await phone(root); await app.field.open(await deliver(app, form)); press(root, t('field.row.add'));
      await waitFor(() => root.querySelector('[data-field-photo]'), 2000, 'the buttons');
      press(root, t('field.photo.add')); await waitFor(() => app.field.edit.photos.length === 1, 5000, 'the photo taken');
      press(root, t('field.photo.choose')); await waitFor(() => app.field.edit.photos.length === 2, 5000, 'the picture chosen');
      assert.deepEqual(asked, ['environment', null], 'the camera, and the phone\'s pictures');
      await waitFor(() => root.querySelectorAll('.dm-m-photo img').length === 2 && Array.from(root.querySelectorAll('[data-field-photo] button')).every((b) => b.disabled), 3000, 'both shown, and no more than the form takes');
      return 'ok';
    } finally { HTMLInputElement.prototype.click = real; await cleanPhone(app, form); root.remove(); }
  }, 30000);

  test('field: a chosen photo puts the row where it was taken, with the phone\'s place a press away; without a position in the file the page says whose place it is', async (assert) => {
    const exif = D.require('data/exif');
    const meta = await inventory('Bildens plats'); const form = await collect.compile(meta.id, Object.assign(await collect.formFor(meta.id), { position: 'required', maxPhotos: 5 }));
    const root = mount(); let app = null;
    const plain = await photo(320, 240, 'utan.jpg');
    const placed = async (lat, lon) => new File([exif.insertApp1(await plain.arrayBuffer(), exif.buildApp1({ dateTimeOriginal: '2025-05-01 12:00:00', lat, lon }))], 'gammal.jpg', { type: 'image/jpeg' });
    const near = (p, lat, lon, what) => assert.ok(p && Math.abs(p.lat - lat) < 1e-4 && Math.abs(p.lon - lon) < 1e-4, `${what}: ${JSON.stringify(p)}`);
    const text = () => root.querySelector('[data-position]').textContent; const button = (which) => /** @type {any} */ (root.querySelector(`[data-field-place="${which}"]`));
    const tap = (which) => button(which).querySelector('button').click();
    const e = () => app.field.edit; const phoneLat = POSITION.coords.latitude; const phoneLon = POSITION.coords.longitude;
    try {
      app = await phone(root); await app.field.open(await deliver(app, form)); press(root, t('field.row.add'));
      await waitFor(() => e() && e().position, 3000, 'the phone\'s place'); assert.equal(button('photo').hidden, true, 'no photo to take it from');
      // From the camera nothing is asked: the phone is where the photo is.
      await app.field.addPhotos([await placed(57.7, 11.97)]); near(e().position, phoneLat, phoneLon, 'a photo from the camera');
      await app.field.addPhotos([plain], true);
      assert.ok(text().includes(t('field.position.photo.none')) && text().includes(t('field.position.photo.none.phone')), 'whose place it is: ' + text());
      await app.field.addPhotos([await placed(-33.8568, 151.2153)], true);
      near(e().position, -33.8568, 151.2153, 'where the picture was taken'); assert.ok(text().startsWith(t('field.position.photo.value', { lat: '', lon: '' }).split(':')[0]), 'and said: ' + text());
      assert.equal(button('phone').getAttribute('label'), t('field.position.phone.use'));
      const draft = await waitFor(async () => { const d = await idb.getSetting('mobile.field.draft.' + form.id, null); return d && d.position && d.position.from === 'photo' ? d : null; }, 3000, 'kept in the draft'); assert.equal(draft.photos.length, 3);
      tap('phone'); await waitFor(() => e().position.from === 'phone' && !button('photo').hidden, 3000, 'the phone\'s place instead'); near(e().position, phoneLat, phoneLon, 'the phone\'s');
      await app.field.addPhotos([await placed(59.3, 18.07)], true); near(e().position, phoneLat, phoneLon, 'the person\'s choice stands');
      tap('photo'); near(e().position, -33.8568, 151.2153, 'and the photo\'s again');
      // The photo that gave the place taken away: the next one that has a place, then the phone's.
      await app.field.removePhoto(e().position.photo); near(e().position, 59.3, 18.07, 'the next photo\'s');
      await app.field.removePhoto(e().position.photo); near(e().position, phoneLat, phoneLon, 'the phone\'s when none is left');
      await app.field.addPhotos([await placed(59.3, 18.07)], true); near(e().position, 59.3, 18.07, 'a photo again');
      type(root, 'plats', 'Stockholm'); await app.field.saveRow(false); if (app.field.edit) await app.field.saveRow(false);
      await waitFor(() => app.field.rows.length === 1, 5000, 'kept'); const row = app.field.rows[0]; near(row.position, 59.3, 18.07, 'the row\'s place');
      const pack = await fieldForm.readPackage((await fieldForm.packRows(form, [Object.assign({}, row, { position: POSITION })], async () => new Uint8Array([1]))).blob);
      assert.ok(pack.manifest.rows[0].photos.length === 3 && pack.manifest.rows[0].photos.every((p) => !('at' in p)), 'a photo\'s place that is not the row\'s is not sent');
      // A row with a place keeps it, and offers the photo's.
      app.field.openRow(row); await waitFor(() => button('photo'), 3000, 'the row again');
      app.field.edit.position = { lat: 60, lon: 15, accuracy: 1 }; await app.field.addPhotos([await placed(57.7, 11.97)], true);
      near(e().position, 60, 15, 'the row\'s own place'); assert.equal(button('photo').hidden, false, 'the photo\'s offered');
      return 'ok';
    } finally { await cleanPhone(app, form); root.remove(); }
  }, 40000);

  test('field: a chosen photo\'s date is the row\'s time when the form asks for it, with the phone\'s time a press away', async (assert) => {
    const exif = D.require('data/exif');
    const meta = await inventory('Bildens tid'); const asked = await collect.formFor(meta.id); assert.equal(asked.photoTime, false, 'not asked for by itself');
    const form = await collect.compile(meta.id, Object.assign(asked, { position: 'off', maxPhotos: 6, photoTime: true }));
    const root = mount(); let app = null;
    const plain = await photo(80, 60, 'utan.jpg');
    const dated = async (dateTimeOriginal, offsetOriginal) => new File([exif.insertApp1(await plain.arrayBuffer(), exif.buildApp1({ dateTimeOriginal, offsetOriginal }))], 'gammal.jpg', { type: 'image/jpeg' });
    const local = (text) => new Date(text).toISOString();
    const text = () => root.querySelector('[data-time]').textContent; const button = (which) => /** @type {any} */ (root.querySelector(`[data-field-time="${which}"]`));
    const tap = (which) => button(which).querySelector('button').click(); const e = () => app.field.edit;
    const starts = (key) => t(key, { when: '' }).split(':')[0];
    try {
      app = await phone(root); await app.field.open(await deliver(app, form)); press(root, t('field.row.add')); await waitFor(() => button('photo'), 3000, 'the row');
      const begun = e().createdAt; assert.ok(button('photo').hidden && button('phone').hidden, 'nothing to choose between');
      await app.field.addPhotos([await dated('2025-05-01 12:00:00')]); assert.equal(e().createdAt, begun, 'a photo from the camera is taken now');
      await app.field.addPhotos([plain], true); assert.equal(e().createdAt, begun);
      assert.ok(text().includes(t('field.time.photo.none')) && text().includes(t('field.time.photo.none.phone')), 'whose time it is: ' + text());
      await app.field.addPhotos([await dated('2099-05-01 12:00:00')], true); assert.equal(e().createdAt, begun, 'a time to come is no time');
      await app.field.addPhotos([await dated('2025-05-01 12:00:00')], true);
      assert.equal(e().createdAt, local('2025-05-01T12:00:00'), 'when the picture was taken'); assert.ok(text().startsWith(starts('field.time.photo.value')), text());
      const draft = await waitFor(async () => { const d = await idb.getSetting('mobile.field.draft.' + form.id, null); return d && d.timeFrom ? d : null; }, 3000, 'kept in the draft'); assert.equal(draft.timeBefore, begun);
      tap('phone'); assert.equal(e().createdAt, begun, 'the phone\'s instead'); assert.equal(button('photo').hidden, false);
      await app.field.addPhotos([await dated('2025-06-01 12:00:00', '-07:00')], true); assert.equal(e().createdAt, begun, 'the person\'s choice stands');
      tap('photo'); assert.equal(e().createdAt, local('2025-05-01T12:00:00'), 'and the photo\'s again');
      await app.field.removePhoto(e().timeFrom); assert.equal(e().createdAt, '2025-06-01T19:00:00.000Z', 'the next photo\'s, by the clock where it was taken');
      await app.field.removePhoto(e().timeFrom); assert.equal(e().createdAt, begun, 'the phone\'s when none is left');
      await app.field.addPhotos([await dated('2025-05-01 12:00:00')], true);
      type(root, 'plats', 'Stockholm'); await app.field.saveRow(false); if (app.field.edit) await app.field.saveRow(false);
      await waitFor(() => app.field.rows.length === 1, 5000, 'kept'); const row = app.field.rows[0]; assert.equal(row.createdAt, local('2025-05-01T12:00:00'), 'the row\'s time');
      const pack = await fieldForm.readPackage((await fieldForm.packRows(form, [row], async () => new Uint8Array([1]))).blob); const sent = pack.manifest.rows[0];
      assert.ok(sent.createdAt === row.createdAt && !('timeFrom' in sent) && !('timeBefore' in sent) && sent.photos.every((p) => !('taken' in p)), 'the row\'s time is sent, and no other');
      // Opened again, Ta telefonens tid gives the time the row was begun, not the time of the press.
      assert.ok(row.timeBefore && row.timeBefore !== row.createdAt, 'the start kept with the row'); app.field.openRow(row); await waitFor(() => button('phone') && !button('phone').hidden, 3000, 'the kept row again');
      app.field.usePhoneTime(); assert.equal(e().createdAt, row.timeBefore, 'the original start'); app.field.usePhotoTime(); assert.equal(e().createdAt, row.createdAt, 'and back');
      app.field.openRow(Object.assign({}, row, { timeFrom: '', photos: [] })); await waitFor(() => button('photo'), 3000, 'the row again');
      await app.field.addPhotos([await dated('2024-05-01 12:00:00')], true); assert.equal(e().createdAt, row.createdAt, 'a row with a time keeps it'); assert.equal(button('photo').hidden, false, 'and offers the photo\'s');
      return 'ok';
    } finally { await cleanPhone(app, form); root.remove(); }
  }, 40000);

  test('field: a phone\'s place that comes after a chosen photo\'s does not take its place', async (assert) => {
    const exif = D.require('data/exif');
    const meta = await inventory('Sen position'); const form = await collect.compile(meta.id, await collect.formFor(meta.id));
    const root = mount(); let app = null; let answer = /** @type {any} */ (null);
    try {
      app = await phone(root, { geolocation: { getCurrentPosition: (ok) => { answer = ok; } } }); await app.field.open(await deliver(app, form)); press(root, t('field.row.add'));
      await waitFor(() => answer, 3000, 'the phone asked');
      const plain = await photo(100, 80); await app.field.addPhotos([new File([exif.insertApp1(await plain.arrayBuffer(), exif.buildApp1({ lat: 59.3, lon: 18.07 }))], 'a.jpg', { type: 'image/jpeg' })], true);
      answer(POSITION);
      assert.equal(app.field.edit.position.from, 'photo'); assert.ok(Math.abs(app.field.edit.position.lat - 59.3) < 1e-4);
      return 'ok';
    } finally { await cleanPhone(app, form); root.remove(); }
  }, 20000);

  test('field: two forms packed in the same millisecond keep their own ids, so that both reach the computer', async (assert) => {
    const { Field } = D.require('mobile/field'); const now = Date.now; const form = (id) => ({ id, title: id, datasetId: 'x', datasetName: 'x', fields: [] });
    const field = new Field({ options: {}, state: {} }); field.deviceName = () => 'Telefonen';
    const row = (id) => [{ id, values: {}, photos: [], position: null }];
    try {
      const at = now(); Date.now = () => at;
      const ids = []; for (const id of ['ett', 'tva']) ids.push(...(await field.packages(row(id), form(id))).map((x) => x.id));
      assert.equal(new Set(ids).size, 2, ids.join(', '));
      return 'ok';
    } finally { Date.now = now; field.destroy(); }
  });

  test('field: what a person fills in is kept when the phone\'s memory is slow: Back twice, Back while a row is being kept, and a photo that comes late', async (assert) => {
    const meta = await inventory('Långsamt minne'); const form = await collect.compile(meta.id, await collect.formFor(meta.id)); form.position = 'off'; form.rules = [];
    const root = mount(); let app = null; const own = { setSetting: idb.setSetting, loadBlob: idb.loadBlob };
    const sheet = document.createElement('link'); sheet.rel = 'stylesheet'; sheet.href = new URL('../src/mobile/mobile.css', location.href).href;
    await new Promise((resolve, reject) => { sheet.onload = resolve; sheet.onerror = reject; document.head.appendChild(sheet); });
    const gate = () => { let open = /** @type {any} */ (null); const shut = new Promise((r) => { open = r; }); return { open, shut }; };
    const top = () => { const el = Array.from(root.querySelectorAll('dm-button')).find((b) => b.getAttribute('label') === t('common.save')); return el.getBoundingClientRect().top - root.getBoundingClientRect().top; };
    try {
      app = await phone(root); await app.field.open(await deliver(app, form)); const draftKey = 'mobile.field.draft.' + form.id; const rowsKey = 'mobile.field.rows.' + form.id;
      press(root, t('field.row.add')); await waitFor(() => input(root, 'plats'), 2000, 'the row form');
      type(root, 'plats', 'Vindeln'); await app.field.addPhotos([await photo(300, 200)]);
      // The draft is slow to be written: Back is pressed twice before it is, and the draft taken up again.
      const slow = gate(); let held = 0;
      idb.setSetting = async (key, value) => { if (key === draftKey && held < 2) { held++; await slow.shut; } return own.setSetting(key, value); };
      app.back(); app.back(); slow.open(); await waitFor(() => app.state.screen === 'field', 3000, 'the form\'s page'); idb.setSetting = own.setSetting;
      // The photo is slow to be read: Spara stands still when it comes.
      const late = gate(); idb.loadBlob = async (...a) => { await late.shut; return own.loadBlob(...a); };
      press(root, t('field.draft.resume')); await waitFor(() => input(root, 'plats'), 2000, 'the draft again'); await wait(50);
      assert.equal(app.state.screen, 'fieldrow', 'and nothing takes the person away from it');
      const before = top(); assert.ok(!root.querySelector('.dm-m-photo img'), 'no picture yet');
      late.open(); await waitFor(() => root.querySelector('.dm-m-photo img'), 3000, 'the picture'); idb.loadBlob = own.loadBlob;
      assert.ok(Math.abs(top() - before) < 1, `Spara moved from ${before} to ${top()} as the picture came`);
      // The rules are slow to answer: Back meanwhile. What is written after that is in the row or in its draft, and nobody is thrown out of what is open.
      const keep = gate(); const check = app.field.checkRules; let asked = false; app.field.checkRules = async () => { asked = true; await keep.shut; return []; };
      press(root, t('common.save')); await waitFor(() => asked, 3000, 'the row on its way'); app.back(); await wait(80); const typed = app.state.screen === 'fieldrow'; if (typed) type(root, 'plats', 'Vindeln norra');
      const early = app.state.screen === 'field'; if (early) press(root, t('field.draft.resume'));
      await waitFor(() => input(root, 'plats'), 2000, 'the row'); if (early) { type(root, 'plats', 'Vindeln norra'); await wait(50); }
      keep.open(); app.field.checkRules = check; await waitFor(async () => (await idb.getSetting(rowsKey, [])).length === 1, 3000, 'the row kept'); await wait(150);
      const [row] = await idb.getSetting(rowsKey, []); const draft = await idb.getSetting(draftKey, null);
      assert.ok(row.values.plats === 'Vindeln norra' || (draft && draft.raw.plats === 'Vindeln norra'), 'what was written while the row was being kept is lost: ' + JSON.stringify([row.values.plats, draft, app.state.screen]));
      assert.ok(app.state.screen === 'field' && !draft && row.values.plats.startsWith('Vindeln') && row.photos.length === 1, 'the row whole, and no draft of it left');
      return 'ok';
    } finally { idb.setSetting = own.setSetting; idb.loadBlob = own.loadBlob; sheet.remove(); await cleanPhone(app, form); root.remove(); }
  }, 30000);

  test('field: a draft and its photos survive the page being dropped when the camera opens', async (assert) => {
    const meta = await inventory('Utkast');
    const form = await collect.compile(meta.id, await collect.formFor(meta.id));
    const root = mount();
    let app = null;
    try {
      app = await phone(root);
      const bundle = await deliver(app, form);
      await app.field.open(bundle);
      press(root, t('field.row.add'));
      await waitFor(() => input(root, 'plats'), 2000, 'the row form');
      type(root, 'plats', 'Vindeln');
      await app.field.addPhotos([await photo(800, 600)]);
      const id = app.field.edit.id;
      const stored = app.field.edit.photos[0].name;
      await waitFor(async () => { const d = await idb.getSetting('mobile.field.draft.' + form.id, null); return d && d.raw.plats === 'Vindeln' && d.photos.length === 1; }, 3000, 'the draft');
      // The phone drops the page: a new app starts from what is stored.
      app.destroy();
      root.textContent = '';
      app = await phone(root);
      await app.field.open(app.field.forms()[0]);
      assert.ok(Array.from(root.querySelectorAll('dm-button')).some((b) => b.getAttribute('label') === t('field.draft.resume')), 'the page offers to carry on');
      press(root, t('field.draft.resume'));
      await waitFor(() => input(root, 'plats'), 2000, 'the draft again');
      assert.equal(input(root, 'plats').value, 'Vindeln');
      assert.equal(app.field.edit.id, id, 'the same row');
      await waitFor(() => root.querySelector('.dm-m-photo img'), 3000, 'the photo again');
      // Saving ends the draft; discarding a new one removes its photos.
      press(root, t('common.save'));
      await waitFor(() => app.state.screen === 'field', 3000, 'saved');
      assert.equal(await idb.getSetting('mobile.field.draft.' + form.id, null), null, 'no draft left');
      assert.ok(await idb.loadBlob('mfield:' + stored), 'the photo stays with the row');
      press(root, t('field.row.add'));
      await waitFor(() => input(root, 'plats'), 2000, 'a new row');
      await app.field.addPhotos([await photo(300, 200)]);
      const dropped = app.field.edit.photos[0].name;
      const discarding = app.field.discardRow();
      const dlg = await waitFor(() => document.querySelector('dialog[open]'), 3000, 'the question');
      /** @type {HTMLElement} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button button')).pop()).click();
      await discarding;
      assert.equal(await idb.loadBlob('mfield:' + dropped), null, 'its photo is gone');
      // Changed while it was on its way: what went is not what stands here now, so it waits still, as a change of what went.
      const row = () => app.field.rows[0]; const [pack] = await app.field.packages([row()]);
      row().updatedAt = new Date(Date.now() + 1000).toISOString(); await app.field.keepRows(); await app.field.markSent(form.id, pack.rows);
      assert.deepEqual([!!row().sentAt, row().revision], [false, 1], 'not said to be sent'); await app.field.markSent(form.id, (await app.field.packages([row()]))[0].rows); assert.ok(row().sentAt, 'and then sent');
      // Another tab of the same phone has kept a row meanwhile: what is kept, sent and cleared here leaves it alone.
      const rowsKey = 'mobile.field.rows.' + form.id; const other = Object.assign(JSON.parse(JSON.stringify(row())), { id: 'rad-andra', photos: [], sentAt: null }); const ids = async () => (await idb.getSetting(rowsKey, [])).map((/** @type {any} */ r) => r.id).sort().join();
      await idb.changeSetting(rowsKey, [], (was) => was.concat([other])); await app.field.keepRows(); assert.equal(await ids(), [row().id, 'rad-andra'].sort().join(), 'the other tab\'s row stands');
      await idb.changeSetting(rowsKey, [], (was) => was.filter((/** @type {any} */ r) => r.id !== 'rad-andra')); await app.field.keepRows(); assert.equal(await ids(), row().id, 'and what it removed stays away');
      // A sent row opens to be changed again (it then goes as a new revision).
      await app.field.markSent(form.id, [app.field.rows[0].id]);
      assert.ok(app.field.rows[0].sentAt);
      app.field.openRow(app.field.rows[0]);
      assert.equal(app.state.screen, 'fieldrow', 'opens');
      return 'ok';
    } finally { await cleanPhone(app, form); root.remove(); }
  }, 30000);

  test('field: a position that cannot be had says why, and does not stop a row when it is optional', async (assert) => {
    const meta = await inventory('Utan position');
    const form = await collect.compile(meta.id, Object.assign(await collect.formFor(meta.id), { position: 'optional', photo: 'off' }));
    const root = mount();
    let app = null;
    try {
      app = await phone(root, { geolocation: geolocation({ code: 1 }) });
      const bundle = await deliver(app, form);
      await app.field.open(bundle);
      press(root, t('field.row.add'));
      await waitFor(() => { const el = root.querySelector('[data-position]'); return el && el.textContent === t('field.position.denied'); }, 2000, 'the reason');
      assert.ok(!Array.from(root.querySelectorAll('dm-button')).some((b) => b.getAttribute('label') === t('field.photo.add')), 'no photos asked for');
      type(root, 'plats', 'Robertsfors');
      press(root, t('common.save'));
      await waitFor(() => app.field.rows.length === 1, 3000, 'kept without a position');
      assert.equal(app.field.rows[0].position, null);
      return 'ok';
    } finally { await cleanPhone(app, form); root.remove(); }
  }, 20000);

  /** Rows as the phone packs them, without going through its screens. */
  async function packageOf(form, list, device = 'Fältmobil') {
    const photos = new Map();
    const rows = [];
    for (const item of list) {
      const shots = [];
      for (const [i, file] of (item.photos || []).entries()) { const name = `${item.id}-${i + 1}.jpg`; photos.set(name, await file.arrayBuffer()); shots.push({ name, size: file.size, type: file.type }); }
      rows.push({ id: item.id, createdAt: item.createdAt || '2026-06-01T10:00:00.000Z', values: item.values, position: item.position || null, photos: shots, warnings: item.warnings || [] });
    }
    return fieldForm.packRows(form, rows, async (name) => photos.get(name) || null, { device });
  }

  test('field: rows come back as a new version, the photos as an image collection, the positions on a map', async (assert) => {
    const leaflet = D.require('viz/leaflet');
    const meta = await inventory('Tillbaka på datorn');
    const form = await collect.compile(meta.id, await collect.formFor(meta.id));
    const before = (await rowsOf(meta.id)).length;
    const list = [
      { id: 'rad_a', values: { plats: 'Umeå', antal: 3, matt: 1.5, datum: '2026-06-01', ok: true, anteckning: 'Första' }, position: { lat: 63.8258, lon: 20.263, accuracy: 7.6 }, photos: [await photo(1000, 800, 'a.jpg')] },
      { id: 'rad_b', values: { plats: 'Luleå', antal: 4, matt: null, datum: null, ok: false, anteckning: null }, position: { lat: 65.5848, lon: 22.1547, accuracy: 12 } },
      { id: 'rad_c', values: { plats: 'kiruna', antal: 500, matt: 2, datum: null, ok: null, anteckning: null }, warnings: ['x'] },
    ];
    const first = await fieldForm.readPackage((await packageOf(form, list)).blob);
    assert.equal(first.kind, fieldForm.ROWS_KIND);
    const plan = await collect.plan(first);
    assert.equal(plan.target.id, meta.id, 'it finds its dataset');
    assert.equal(plan.rows.length, 3); assert.equal(plan.positions, 2); assert.equal(plan.photos.length, 1); assert.equal(plan.flagged, 1); assert.equal(plan.duplicates, 0);
    const res = await collect.apply(plan);
    created.push(res.imagesId);
    assert.equal(res.rows, 3); assert.equal(res.photos, 1);
    assert.equal(res.broken, 2, 'the rules are run on the result: the pattern and the range break');
    const rows = await rowsOf(meta.id, 'plats, antal, matt, ok, falt_id, lat, lon, noggrannhet_m, foto, insamlad, insamlad_av');
    assert.equal(rows.length, before + 3);
    const a = rows[before];
    assert.equal(a[0], 'Umeå'); assert.equal(a[1], 3); assert.equal(a[2], 1.5); assert.equal(a[3], 1);
    assert.equal(a[4], 'rad_a'); assert.equal(a[5], 63.8258); assert.equal(a[6], 20.263); assert.equal(a[7], 8, 'accuracy in whole metres');
    assert.equal(a[8], 'rad_a-1.jpg'); assert.ok(String(a[9]).startsWith('2026-06-01'), 'when: ' + a[9]); assert.equal(a[10], 'Fältmobil');
    assert.equal(rows[before + 1][3], 0, 'no is not empty');
    assert.equal(rows[before + 2][3], null, 'not answered stays empty');
    assert.equal(rows[before + 2][5], null, 'no position stays empty');
    // The table as it was is kept as a version.
    const versions = await datasets.listVersions(meta.id);
    assert.equal(versions.length, 1);
    assert.equal(versions[0].rowCount, before, 'the version before the rows');
    // The positions are on a map, drawn for real.
    const columns = await datasets.columns(meta.id);
    assert.ok(leaflet.mapDefault(columns), 'the table opens as a map');
    // The photos are an image collection with the row's position, time and device.
    const album = await datasets.ensureOpen(res.imagesId);
    assert.equal(album.meta.kind, 'images');
    assert.equal(album.meta.name, t('field.images.name', { name: 'Tillbaka på datorn' }));
    const shot = (await rowsOf(res.imagesId, 'fil, lon, lat, datum, kamera, bredd, hojd'))[0];
    assert.equal(shot[0], 'rad_a-1.jpg'); assert.equal(shot[1], 20.263); assert.equal(shot[2], 63.8258); assert.equal(shot[4], 'Fältmobil'); assert.equal(shot[5], 1000); assert.equal(shot[6], 800);
    assert.ok(/^2026-06-01 \d{2}:\d{2}(:\d{2})?$/.test(String(shot[3])), 'the time of the row, as the table has it: ' + shot[3]);
    assert.equal((await datasets.columns(res.imagesId)).find((/** @type {any} */ c) => c.name === 'datum').label, t('field.photo.utc'), 'and which clock it stands in');
    assert.ok(leaflet.mapDefault(await datasets.columns(res.imagesId)), 'the collection has positions too');
    const files = D.require('data/dataset-files');
    assert.ok(await files.read(res.imagesId, 'rad_a-1.jpg', 'thumb'), 'with a thumbnail');
    // The same package again adds nothing.
    const replay = await collect.plan(await fieldForm.readPackage((await packageOf(form, list)).blob));
    assert.equal(replay.rows.length, 0); assert.equal(replay.duplicates, 3);
    // The next delivery joins the same collection.
    const next = await collect.plan(await fieldForm.readPackage((await packageOf(form, [list[0], { id: 'rad_d', values: { plats: 'Piteå', antal: 1 }, position: { lat: 65.3, lon: 21.5, accuracy: 3 }, photos: [await photo(500, 400, 'd.jpg')] }])).blob));
    assert.equal(next.rows.length, 1); assert.equal(next.duplicates, 1);
    const res2 = await collect.apply(next);
    assert.equal(res2.imagesId, res.imagesId, 'the same image collection');
    assert.equal((await rowsOf(res.imagesId, 'fil')).length, 2);
    const reloaded = await datasets.ensureOpen(res.imagesId);
    assert.equal(reloaded.meta.images.count, 2);
    assert.equal((await datasets.listVersions(meta.id)).length, 2);
    const handle = await datasets.ensureOpen(meta.id);
    assert.equal(handle.meta.field.imports.length, 2, 'each delivery is noted');
    assert.equal(handle.meta.field.imports[1].rows, 1);
    return 'ok';
  }, 45000);

  test('field: the table\'s rows go to the phone to fill in, and a row filled in or changed after it was sent updates its row', async (assert) => {
    const meta = await inventory('Förifyllt');
    const pack = await collect.packageForm(meta.id, Object.assign(await collect.formFor(meta.id), { prefill: true }));
    const pre = pack.form.prefilled;
    assert.ok(Array.isArray(pre) && pre.length === 1 && pre[0].values.plats === 'Hemlig plats Ö' && pre[0].values.antal === 3 && pre[0].prefilled, 'the row goes with the form: ' + JSON.stringify(pre));
    const [[idInTable]] = await rowsOf(meta.id, 'falt_id');
    assert.equal(idInTable, pre[0].id, 'the row got an id to come back to');
    const back = async (rows) => fieldForm.readPackage((await fieldForm.packRows(pack.form, rows, async () => null, { device: 'Fältmobil' })).blob);
    const filled = (revision, antal) => ({ id: pre[0].id, createdAt: '2026-06-02T10:00:00.000Z', values: Object.assign({}, pre[0].values, { antal, anteckning: 'Besiktad' }), position: null, photos: [], warnings: [], prefilled: true, revision });
    let plan = await collect.plan(await back([filled(1, 7), { id: 'rad_ny', values: { plats: 'Umeå', antal: 1 }, position: null, photos: [], warnings: [] }]));
    assert.deepEqual([plan.rows.length, plan.updates.length, plan.duplicates], [1, 1, 0], 'one new row and one update');
    const res = await collect.apply(plan);
    assert.deepEqual([res.rows, res.updated], [1, 1]);
    let rows = await rowsOf(meta.id, 'falt_id, plats, antal, anteckning');
    assert.deepEqual(rows, [[pre[0].id, 'Hemlig plats Ö', 7, 'Besiktad'], ['rad_ny', 'Umeå', 1, null]], 'the row updated in its place, the new one added');
    // The same package again changes nothing; a later revision does.
    plan = await collect.plan(await back([filled(1, 9)]));
    assert.deepEqual([plan.rows.length, plan.updates.length, plan.duplicates], [0, 0, 1], 'the same revision is a copy');
    plan = await collect.plan(await back([filled(2, 9)]));
    assert.equal(plan.updates.length, 1);
    await collect.apply(plan);
    rows = await rowsOf(meta.id, 'antal');
    assert.equal(rows[0][0], 9, 'the newer revision');
    return 'ok';
  }, 45000);

  test('field: on the phone the prefilled rows wait until filled in, and a sent row can be changed and goes again', async (assert) => {
    const meta = await inventory('Förifyllt på telefonen');
    const pack = await collect.packageForm(meta.id, Object.assign(await collect.formFor(meta.id), { prefill: true, position: 'off', photo: 'off' }));
    const form = pack.form;
    const root = mount();
    let app = null;
    try {
      app = await phone(root);
      const bundle = await deliver(app, form);
      // Counted before the form has been opened, and called what they are (J156).
      await app.field.refresh(); app.go('start');
      assert.ok(root.textContent.includes(t('field.form.blank', { n: 1 })) && !root.textContent.includes(t('field.form.sub', { n: 0, unsent: 0 })), 'the start page: ' + root.textContent);
      await app.field.open(bundle);
      assert.equal(app.field.rows.length, 1, 'the row to fill in');
      assert.ok(root.textContent.includes(t('field.row.prefilled')), 'marked as to fill in');
      assert.deepEqual(app.field.counts.get(form.id), { all: 1, unsent: 0, blank: 1 }, 'nothing waits to be sent yet');
      const clear = () => Array.from(root.querySelectorAll('dm-button')).map((b) => b.getAttribute('label')).find((x) => x && [1, 2].some((n) => x === t('field.clear', { n })));
      assert.ok(!root.textContent.includes('1970') && app.field.rowSub(app.field.rows[0]) === t('field.row.prefilled'), 'no time for a row nobody has begun: ' + app.field.rowSub(app.field.rows[0]));
      assert.ok(!clear(), 'nothing sent, nothing to clear');
      // Filled in: it waits to be sent as a revision of the same row.
      app.field.openRow(app.field.rows[0]);
      await waitFor(() => input(root, 'plats'), 2000, 'the row form');
      assert.equal(input(root, 'plats').value, 'Hemlig plats Ö', 'with its values');
      type(root, 'antal', '7');
      press(root, t('common.save'));
      // The counts follow the saved row a moment later.
      await waitFor(() => app.field.rows[0].revision === 1 && (app.field.counts.get(form.id) || {}).unsent === 1, 5000, 'kept as a revision');
      assert.deepEqual([app.field.rows[0].id, app.field.counts.get(form.id).unsent], [form.prefilled[0].id, 1]);
      const was = () => app.field.rows[0].was.map((/** @type {any} */ w) => w.values.antal); assert.deepEqual(was(), [3], 'what the computer had goes along (P-2595)');
      // Sent, then changed again: no longer locked, a new revision that waits.
      await app.field.markSent(form.id, [app.field.rows[0].id]);
      app.go('field'); assert.equal(clear(), t('field.clear', { n: 1 }), 'the sent row can be cleared');
      app.field.openRow(app.field.rows[0]);
      await waitFor(() => input(root, 'antal') && app.state.screen === 'fieldrow', 2000, 'the sent row opens');
      type(root, 'antal', '8');
      press(root, t('common.save'));
      // The counts follow a moment later here too (LD-128, LD-135).
      await waitFor(() => app.field.rows[0].revision === 2 && !app.field.rows[0].sentAt && (app.field.counts.get(form.id) || {}).unsent === 1, 5000, 'changed after it was sent');
      assert.equal(app.field.counts.get(form.id).unsent, 1); assert.deepEqual(was(), [3, 7], 'and what it has been told since');
      // The same form again does not bring the row back twice.
      await app.field.open(bundle);
      assert.equal(app.field.rows.length, 1);
      return 'ok';
    } finally { await cleanPhone(app, form); root.remove(); }
  }, 45000);

  test('field: a row changed on the phone after its photo was taken in is taken in again, with the photo once and a new one added (G808)', async (assert) => {
    const meta = await inventory('Rad med foto'); const made = [];
    try {
      const pack = await collect.packageForm(meta.id, Object.assign(await collect.formFor(meta.id), { prefill: true, photo: 'optional' })); const pre = pack.form.prefilled[0];
      const files = { 'rad-1-1.jpg': await photo(320, 240), 'rad-2-2.jpg': await photo(200, 100) };
      const row = (/** @type {number} */ antal, /** @type {number} */ revision, /** @type {string[]} */ names) => ({ id: pre.id, createdAt: '2026-06-02T10:00:00.000Z', updatedAt: '2026-06-02T11:00:00.000Z', values: Object.assign({}, pre.values, { antal }), position: null, photos: names.map((name) => ({ name, size: 1, type: 'image/jpeg' })), warnings: [], prefilled: true, revision });
      const send = async (/** @type {any} */ r) => { const plan = await collect.plan(await fieldForm.readPackage((await fieldForm.packRows(pack.form, [r], async (/** @type {any} */ p) => new Uint8Array(await files[p.name || p].arrayBuffer()), { device: 'Mobil A' })).blob)); return collect.apply(plan); };
      const antal = async () => (await rowsOf(meta.id, 'antal'))[0][0]; const album = async (/** @type {string} */ id) => (await rowsOf(id, 'fil')).map((/** @type {any[]} */ r) => String(r[0])).sort();
      const first = await send(row(7, 1, ['rad-1-1.jpg'])); made.push(first.imagesId); assert.deepEqual([await antal(), first.photos, await album(first.imagesId)], [7, 1, ['rad-1-1.jpg']]);
      const second = await send(row(8, 2, ['rad-1-1.jpg'])); assert.deepEqual([await antal(), second.updated, second.photos, second.imagesId, await album(first.imagesId)], [8, 1, 0, first.imagesId, ['rad-1-1.jpg']], 'the change alone');
      const third = await send(row(9, 3, ['rad-1-1.jpg', 'rad-2-2.jpg'])); assert.deepEqual([await antal(), third.photos, await album(first.imagesId)], [9, 1, ['rad-1-1.jpg', 'rad-2-2.jpg']], 'and a new photo');
      assert.equal((await D.require('data/dataset-files').list(first.imagesId, 'thumb')).length, 2);
      await datasets.trash([first.imagesId]); const fourth = await send(row(10, 4, ['rad-1-1.jpg'])); made.push(fourth.imagesId);
      assert.ok(fourth.imagesId !== first.imagesId && fourth.photos === 1, 'one in the trash is left there'); assert.deepEqual([await antal(), await album(fourth.imagesId)], [10, ['rad-1-1.jpg']]);
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); await datasets.remove(meta.id).catch(() => {}); }
  }, 60000);

  test('field: two phones on one table: a change from a phone that had not seen the other\'s is kept as a conflict to settle, and one that had is an update (IB-17)', async (assert) => {
    const meta = await inventory('Två telefoner');
    const pack = await collect.packageForm(meta.id, Object.assign(await collect.formFor(meta.id), { prefill: true }));
    const pre = pack.form.prefilled[0];
    assert.equal(pre.base, 0, 'a row nobody has changed goes with base 0');
    const back = async (device, rows) => fieldForm.readPackage((await fieldForm.packRows(pack.form, rows, async () => null, { device })).blob);
    const filled = (antal, revision, base) => Object.assign({ id: pre.id, createdAt: '2026-06-02T10:00:00.000Z', updatedAt: '2026-06-02T11:00:00.000Z', values: Object.assign({}, pre.values, { antal }), position: null, photos: [], warnings: [], prefilled: true, revision }, base ? { base } : {});
    const antal = async () => (await rowsOf(meta.id, 'antal'))[0][0];
    // Phone A fills the row in first; phone B, which got the same form, then says something else about it.
    let plan = await collect.plan(await back('Mobil A', [filled(7, 1)]));
    assert.equal(plan.updates.length, 1); await collect.apply(plan);
    plan = await collect.plan(await back('Mobil B', [filled(5, 1)]));
    assert.deepEqual([plan.updates.length, plan.conflicts.length, plan.duplicates], [0, 1, 0], 'B had not seen A\'s change');
    let res = await collect.apply(plan);
    assert.equal(res.conflicts, 1); assert.equal(await antal(), 7, 'the table keeps A\'s value');
    let field = (await datasets.ensureOpen(meta.id)).meta.field;
    assert.ok(field.conflicts.length === 1 && field.conflicts[0].device === 'Mobil B' && field.conflicts[0].values.antal === 5, JSON.stringify(field.conflicts));
    assert.deepEqual(field.changes[pre.id], { n: 1, device: 'Mobil A' });
    // B saying the same as the table is no conflict; B sending again is not a second one.
    plan = await collect.plan(await back('Mobil B', [filled(7, 1)]));
    assert.deepEqual([plan.updates.length, plan.conflicts.length, plan.duplicates], [0, 0, 1], 'the same values are a copy');
    await collect.apply(await collect.plan(await back('Mobil B', [filled(5, 2)])));
    field = (await datasets.ensureOpen(meta.id)).meta.field;
    assert.equal(field.conflicts.length, 1, 'one conflict per row and phone, the newest');
    // A form sent after A's change carries base 1: B's change from it is an update.
    const again = await collect.packageForm(meta.id, Object.assign(await collect.formFor(meta.id), { prefill: true }));
    assert.equal(again.form.prefilled[0].base, 1);
    plan = await collect.plan(await back('Mobil B', [filled(8, 1, 1)]));
    assert.deepEqual([plan.updates.length, plan.conflicts.length], [1, 0], 'B had seen A\'s change');
    await collect.apply(plan);
    assert.equal(await antal(), 8);
    // Keeping the table's values drops the conflict; taking the phone's writes them after a version.
    assert.ok(await collect.settle(meta.id, { id: pre.id, device: 'Mobil B' }, false));
    assert.equal(await antal(), 8); assert.equal((await datasets.ensureOpen(meta.id)).meta.field.conflicts.length, 0);
    await collect.apply(await collect.plan(await back('Mobil A', [filled(4, 2)])));
    field = (await datasets.ensureOpen(meta.id)).meta.field;
    assert.ok(field.conflicts.length === 1 && field.conflicts[0].device === 'Mobil A', 'A had not seen B\'s change');
    const versions = (await datasets.listVersions(meta.id)).length;
    assert.ok(await collect.settle(meta.id, { id: pre.id, device: 'Mobil A' }, true));
    assert.equal(await antal(), 4, 'the phone\'s value');
    field = (await datasets.ensureOpen(meta.id)).meta.field;
    assert.ok(field.conflicts.length === 0 && field.changes[pre.id].n === 3 && field.changes[pre.id].device === 'Mobil A', JSON.stringify(field.changes));
    assert.equal((await datasets.listVersions(meta.id)).length, versions + 1, 'a version before');
    // The phone carries base back with a row it changes (mobile/field).
    assert.ok(/row\.base = e\.base/.test(String(D.require('mobile/field').Field.prototype.saveRow)), 'the phone keeps base');
    return 'ok';
  }, 45000);

  test('field: a value changed on the computer after the form was sent is not written over: it waits for a choice, and what only one of them changed is kept (P-2595)', async (assert) => {
    const meta = await inventory('Ändrad på datorn');
    try {
      const pack = await collect.packageForm(meta.id, Object.assign(await collect.formFor(meta.id), { prefill: true })); const pre = pack.form.prefilled[0];
      let was = [fieldForm.saidBy(pre)]; let minute = 0;
      /** The phone's row as mobile/field keeps and sends it. */
      const say = (/** @type {number} */ revision, /** @type {any} */ values, /** @type {any} */ more = {}) => Object.assign({ id: pre.id, createdAt: '2026-06-02T10:00:00.000Z', updatedAt: `2026-06-02T11:${10 + minute++}:00.000Z`, values: Object.assign({}, pre.values, values), position: pre.position, photos: [], warnings: [], prefilled: true, revision, was }, more);
      const planOf = async (/** @type {any} */ r) => collect.plan(await fieldForm.readPackage((await fieldForm.packRows(pack.form, [r], async () => null, { device: 'Mobil A' })).blob));
      const sent = (/** @type {any} */ r) => { was = fieldForm.remember(was, fieldForm.saidBy(r, fieldForm.stampOf(r))); };
      const onComputer = async (/** @type {string} */ set) => { const h = await datasets.ensureOpen(meta.id); await h.engine.run('update data set ' + set); };
      const now = async () => (await rowsOf(meta.id, 'antal, plats, anteckning'))[0]; const waiting = async () => ((await datasets.ensureOpen(meta.id)).meta.field.conflicts || []).map((/** @type {any} */ c) => c.values);
      // The computer changes the count and the place, the phone the count and the note.
      await onComputer("antal = 11, plats = 'Ny plats'"); let r = say(1, { antal: 7, anteckning: 'Besiktad' });
      let plan = await planOf(r); assert.deepEqual([plan.updates.length, plan.conflicts.length, plan.touched, plan.duplicates], [1, 1, 1, 0], 'one row, partly taken in and partly waiting');
      const res = await collect.apply(plan); sent(r); assert.equal(res.conflicts, 1);
      assert.deepEqual(await now(), [11, 'Ny plats', 'Besiktad'], 'the newer count and the place stay, the note comes'); assert.deepEqual(await waiting(), [{ antal: 7 }]);
      const [shown] = await collect.conflictsOf(meta.id); assert.deepEqual(shown.values.map((/** @type {any} */ v) => [v.label, v.phone, v.table]), [['antal', 7, 11]]);
      plan = await planOf(r); assert.deepEqual([plan.updates.length, plan.conflicts.length, plan.duplicates], [0, 0, 1], 'the same sending again is a copy');
      // Another value changed on the phone leaves the count waiting; the count changed again is the one that waits.
      r = say(2, { antal: 7, anteckning: 'Klar' }); await collect.apply(await planOf(r)); sent(r); assert.deepEqual([await now(), await waiting()], [[11, 'Ny plats', 'Klar'], [{ antal: 7 }]]);
      r = say(3, { antal: 8, anteckning: 'Klar' }); await collect.apply(await planOf(r)); sent(r); assert.deepEqual([(await now())[0], await waiting()], [11, [{ antal: 8 }]]);
      assert.ok(await collect.settle(meta.id, { id: pre.id, device: 'Mobil A' }, true)); assert.deepEqual([await now(), await waiting()], [[8, 'Ny plats', 'Klar'], []], 'the choice writes the count alone');
      // The computer has what the phone last said: its next change is written without a question, and clears nothing else.
      r = say(4, { antal: 9, anteckning: 'Klar' }); plan = await planOf(r); assert.deepEqual([plan.updates.length, plan.conflicts.length], [1, 0]); await collect.apply(plan); assert.deepEqual(await now(), [9, 'Ny plats', 'Klar']);
      // One that came without the phone hearing of it (the connection was lost after it) is known by the computer: the next change is no conflict.
      const own = fieldForm.remember(was, fieldForm.saidBy(r, fieldForm.stampOf(r))); plan = await planOf(say(5, { antal: 10, anteckning: 'Klar' }, { was: own })); assert.deepEqual([plan.updates.length, plan.conflicts.length], [1, 0], 'nobody else has touched the count');
      // The same new value on both sides is no conflict either, whatever the phone remembers.
      await onComputer('antal = 10'); plan = await planOf(say(5, { antal: 10, anteckning: 'Klar' })); assert.deepEqual([plan.updates.length, plan.conflicts.length, plan.duplicates], [0, 0, 1], 'the same count already');
      // A sending that never came is not taken for one the computer has: its value is still the phone's change. Revision 4 was not noted as sent here.
      sent(say(5, { antal: 12, anteckning: 'Klar' })); await onComputer('antal = 13'); r = say(6, { antal: 12, anteckning: 'Klar' });
      plan = await planOf(r); assert.deepEqual([plan.updates.length, plan.conflicts.length], [0, 1]); await collect.apply(plan); assert.deepEqual([(await now())[0], await waiting()], [13, [{ antal: 12 }]]);
    } finally { await datasets.remove(meta.id).catch(() => {}); }
  }, 60000);

  test('field: what is sent from a phone holds no earlier value, no row the form brought and no key, by every way out of the phone (P-2595)', async (assert) => {
    const meta = await inventory('Vägar ut ur telefonen'); const root = mount(); let app = null; let form = /** @type {any} */ (null); const secret = 'Hemlig plats Ö'; const share = Object.getOwnPropertyDescriptor(navigator, 'share'); const can = Object.getOwnPropertyDescriptor(navigator, 'canShare'); const handoff = D.require('platform/storage/handoff'); const put = handoff.put;
    try {
      const pack = await collect.packageForm(meta.id, Object.assign(await collect.formFor(meta.id), { prefill: true, position: 'off', photo: 'off' })); form = pack.form; assert.ok(form.key.length === 64 && JSON.stringify(form).includes(secret), 'the form has the rows and the key');
      app = await phone(root); await app.field.open(await deliver(app, form));
      app.field.openRow(app.field.rows[0]); await waitFor(() => input(root, 'plats'), 2000, 'the row form'); type(root, 'plats', 'Borttagen'); press(root, t('common.save')); await waitFor(() => app.field.rows[0].revision === 1, 5000, 'the place taken away');
      assert.ok(JSON.stringify(app.field.rows[0].was).includes(secret), 'the phone alone remembers it');
      const clean = async (/** @type {string} */ way, /** @type {any} */ blob) => {
        const bytes = new Uint8Array(await blob.arrayBuffer()); const read = await fieldForm.readPackage(bytes); const text = Object.entries(await D.require('platform/storage/zip').readZip(bytes)).map(([name, x]) => name + new TextDecoder().decode(x)).join('\n');
        assert.ok(read.manifest.rows.length === 1 && read.manifest.rows[0].was.length && text.includes('Borttagen'), way + ': the row and its seals'); assert.ok(!text.includes(secret) && !text.includes(form.key) && !read.manifest.form.prefilled, way + ': nothing of before'); return read;
      };
      // To the computer and through the queue.
      const built = await app.field.queued(form, false).build(); const read = await clean('Enheter', built.items[0].data); assert.ok(!JSON.stringify(built.items[0].rows).includes(secret), 'nor in what is said beside it');
      assert.equal(app.field.rows[0].was.length, 2, 'what is on its way is remembered at once'); const plan = await collect.plan(read); assert.deepEqual([plan.updates.length, plan.conflicts.length], [1, 0], 'and the computer can still tell');
      // To the app on the same device.
      const kept = /** @type {any[]} */ ([]); handoff.put = async (/** @type {any} */ _box, /** @type {any} */ data) => { kept.push(data); }; await app.field.toLocalApp(); await clean('till appen här', kept[0]);
      // As a file through the system's share sheet.
      const files = /** @type {any[]} */ ([]); Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true }); Object.defineProperty(navigator, 'share', { configurable: true, value: async (/** @type {any} */ x) => { files.push(...x.files); } });
      await app.field.shareFile(); await clean('dela', files[0]);
    } finally {
      handoff.put = put; for (const [k, was] of /** @type {any[]} */ ([['share', share], ['canShare', can]])) { if (was) Object.defineProperty(navigator, k, was); else delete (/** @type {any} */ (navigator))[k]; }
      if (app) await cleanPhone(app, form); root.remove(); await datasets.remove(meta.id).catch(() => {});
    }
  }, 60000);

  test('review: a table filled in on phones leaves with none of the values that wait for a choice, whichever way it goes (P-2595)', async (assert) => {
    const meta = await inventory('Vägar ut ur datorn');
    try {
      await D.ensure(['share', 'dela', 'export', 'import']); const scan = D.require('data/share-scan'); const secret = 'Anna Hemlig'; const pack = await collect.packageForm(meta.id, Object.assign(await collect.formFor(meta.id), { prefill: true })); const pre = pack.form.prefilled[0];
      const h = await datasets.ensureOpen(meta.id); await h.engine.run("update data set anteckning = 'Anna Andersson'");
      const row = { id: pre.id, updatedAt: '2026-06-02T11:00:00.000Z', values: Object.assign({}, pre.values, { anteckning: secret }), position: pre.position, photos: [], warnings: [], prefilled: true, revision: 1, was: [fieldForm.saidBy(pre)] };
      await collect.apply(await collect.plan(await fieldForm.readPackage((await fieldForm.packRows(pack.form, [row], async () => null, { device: 'Provmobil 7' })).blob)));
      // The form's choices of a column can be names too.
      const field = h.meta.field; field.form.fields.find((/** @type {any} */ f) => f.name === 'anteckning').options = [{ value: secret, label: secret }]; await collect.save(meta.id, field.form);
      const raw = new TextDecoder().decode(await datasets.exportBytes(meta.id)); assert.ok(raw.includes(secret) && raw.includes(field.key), 'at home they are there');
      const drop = { drop: ['anteckning'] }; const ds = await datasets.get(meta.id); const zip = D.require('platform/storage/zip'); const workspace = D.require('data/workspace');
      const holds = (/** @type {any} */ bytes) => { const text = new TextDecoder().decode(bytes); assert.ok(text.startsWith('SQLite format 3'), 'a file to look in'); return [secret, 'Anna Andersson', field.key, '2026-06-02T11:00'].filter((x) => text.includes(x)); };
      const inBundle = async (/** @type {any} */ tr) => { const made = await workspace.bundle(Object.assign({ datasetIds: [meta.id], name: 'Prov' }, tr ? { transform: { [meta.id]: tr } } : {})); const entries = await zip.readZip(made.blob || made); const path = Object.keys(entries).find((p) => /\.sqlite$/.test(p)); return entries[/** @type {string} */ (path)]; };
      const file = async (/** @type {any} */ out) => new Uint8Array(await out.blob.arrayBuffer());
      const ways = /** @type {Record<string, () => Promise<any>>} */ ({
        'the reviewed copy (a place, a page)': () => scan.copy(meta.id, drop), 'a package, and Enheter': () => inBundle(drop), 'a container and the share sheet': async () => file(await scan.exportCopy(ds, 'sqlite', drop)),
        'a server, by its own review': async () => { const asked = /** @type {string[]} */ ([]); const ctx = { ui: { dialog: { open: async (/** @type {any} */ o) => { document.body.append(o.body); for (const sel of o.body.querySelectorAll('[data-review-column="anteckning"]')) { sel.value = 'drop'; sel.dispatchEvent(new Event('change')); asked.push(sel.value); } o.body.remove(); return true; } }, toast: { show() {} } }, shell: { log() {} }, services: { exporter: D.require('io/export') }, store: { get: () => ({ datasets: [ds] }) } }; const out = await D.require('ui/share/cde-send').fileOf(ctx, ds, { what: 'dataset', format: 'sqlite' }); assert.deepEqual(asked, ['drop'], 'the review asked about the notes'); return new Uint8Array(await out.arrayBuffer()); },
      });
      for (const [way, make] of Object.entries(ways)) assert.deepEqual(holds(await make()), [], way);
      // Without a choice in the review the form keeps its own choices, but nothing that waits goes along.
      const untouched = /** @type {Record<string, () => Promise<any>>} */ ({ 'copy': () => scan.copy(meta.id), 'package': () => inBundle(null), 'Exportera': async () => file(await D.require('io/export').exportDataset(meta.id, 'sqlite')) });
      for (const [way, make] of Object.entries(untouched)) { const temp = await datasets.importBytes(new Uint8Array(await make()), { name: 'Kopia' }, { quiet: true }); try { const f = temp.field; assert.ok(f.form && !f.conflicts && !f.received && !f.key, `${way}: ${Object.keys(f)}`); } finally { await datasets.remove(temp.id, { quiet: true }); } }
      assert.equal((await collect.conflictsOf(meta.id)).length, 1, 'the table itself keeps what waits');
    } finally { await datasets.remove(meta.id).catch(() => {}); }
  }, 60000);

  test('field: a photo and a place the table got elsewhere stay when the phone\'s row comes back (P-2595)', async (assert) => {
    const meta = await inventory('Foto och plats');
    try {
      const pack = await collect.packageForm(meta.id, Object.assign(await collect.formFor(meta.id), { prefill: true, photo: 'optional', position: 'optional' })); const pre = pack.form.prefilled[0]; const p = fieldForm.positionNames(pack.form);
      const h = await datasets.ensureOpen(meta.id); await h.engine.run(`update data set foto = 'annan.jpg', "${p.lat}" = 59.5, "${p.lon}" = 18.5`);
      const send = async (/** @type {number} */ revision, /** @type {any} */ more) => { const r = Object.assign({ id: pre.id, updatedAt: `2026-06-02T11:0${revision}:00.000Z`, values: Object.assign({}, pre.values, { antal: 7 + revision }), position: pre.position, photos: [], warnings: [], prefilled: true, revision, was: [fieldForm.saidBy(pre)] }, more);
        const plan = await collect.plan(await fieldForm.readPackage((await fieldForm.packRows(pack.form, [r], async () => new Uint8Array([1]), { device: 'Mobil A' })).blob)); return plan; };
      const of = (/** @type {any} */ plan) => plan.updates[0].write;
      assert.deepEqual(of(await send(1, {})), { antal: 8 }, 'neither photo nor place is touched');
      assert.deepEqual(of(await send(2, { photos: [{ name: 'min.jpg', size: 1 }] })), { antal: 9, foto: 'annan.jpg; min.jpg' }, 'the phone\'s photo beside the other');
      const moved = await send(3, { position: { lat: 60, lon: 17, accuracy: 4 } }); assert.deepEqual([moved.conflicts.length, moved.conflicts[0].values], [1, { [p.lat]: 60, [p.lon]: 17 }], 'a place both moved waits for a choice');
    } finally { await datasets.remove(meta.id).catch(() => {}); }
  }, 45000);

  test('ui: conflicts between phones are listed in Insamling i fält with a choice per row (IB-17)', async (assert) => {
    const meta = await inventory('Krockar i vyn');
    const pack = await collect.packageForm(meta.id, Object.assign(await collect.formFor(meta.id), { prefill: true }));
    const pre = pack.form.prefilled[0];
    const back = async (device, antal) => fieldForm.readPackage((await fieldForm.packRows(pack.form, [{ id: pre.id, createdAt: '2026-06-02T10:00:00.000Z', values: Object.assign({}, pre.values, { antal }), position: null, photos: [], warnings: [], prefilled: true, revision: 1 }], async () => null, { device })).blob);
    await collect.apply(await collect.plan(await back('Mobil A', 7)));
    await collect.apply(await collect.plan(await back('Mobil B', 5)));
    await withShell(async (shell, root) => {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 3000, 'dataset in store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('inhamta');
      /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('.dm-left [data-source="mobile"]'), 3000, 'the source Mobilen')).click();
      /** @type {HTMLElement} */ (await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-tabs [role="tab"]')).find((b) => b.textContent.trim() === t('field.source')), 3000, 'the tab')).click();
      const item = await waitFor(() => root.querySelector(`[data-field-conflict="${pre.id}"]`), 5000, 'the conflict');
      const said = item.textContent; const each = t('field.conflicts.value', { label: 'antal', phone: '5', table: '7' });
      assert.ok(said.includes('Mobil B') && said.includes('Hemlig plats Ö') && said.includes(each) && !said.includes(pre.id) && !said.includes('datum'), 'the row and the values that differ, in plain words (P-2608): ' + said);
      const [first] = await collect.conflictsOf(meta.id); assert.deepEqual([first.row, first.name, first.values.length], [1, 'Hemlig plats Ö', 1]);
      // The deliveries say what they brought: a changed row is no new one, and a conflict is said.
      const shown = root.querySelector('.dm-right').textContent;
      assert.ok(shown.includes(t('field.imports.updated', { n: '1' })) && shown.includes(t('field.imports.conflicts', { n: '1' })) && !shown.includes(t('field.imports.rows', { n: '0' })), shown);
      /** @type {HTMLElement} */ (item.querySelector('[data-field-conflict-take] button')).click();
      await waitFor(() => !root.querySelector(`[data-field-conflict="${pre.id}"]`), 5000, 'the conflict settled');
    });
    assert.equal((await rowsOf(meta.id, 'antal'))[0][0], 5, 'the phone\'s value taken');
    return 'ok';
  }, 45000);

  test('field: the time a row was collected says that it stands in UTC, and comes back to the phone as the same instant (P-2604)', async (assert) => {
    const meta = await inventory('Tid i fält'); const label = t('field.collected.utc');
    const form = await collect.compile(meta.id, await collect.formFor(meta.id));
    const pack = await fieldForm.readPackage((await packageOf(form, [{ id: 'rad_tid', values: { plats: 'Umeå', antal: 2 } }])).blob);
    pack.manifest.rows[0].createdAt = '2026-06-01T22:30:00.000Z';
    await collect.apply(await collect.plan(pack));
    const col = async () => (await datasets.columns(meta.id)).find((/** @type {any} */ c) => c.name === 'insamlad');
    assert.equal((await col()).label, label);
    assert.deepEqual(await rowsOf(meta.id, 'insamlad, falt_id').then((rows) => rows.find((/** @type {any[]} */ r) => r[1] === 'rad_tid')), ['2026-06-01 22:30:00', 'rad_tid'], 'kept in UTC');
    const again = await collect.packageForm(meta.id, Object.assign(await collect.formFor(meta.id), { prefill: true }));
    assert.equal(again.form.prefilled.find((/** @type {any} */ r) => r.id === 'rad_tid').createdAt, '2026-06-01T22:30:00Z', 'the instant, not the UTC clock as the phone\'s own');
    // A table from before gets the label with its next delivery; one the person wrote stays.
    const handle = await datasets.ensureOpen(meta.id); const setLabel = (/** @type {string} */ x) => datasets.writeColumns(handle, handle.columns.map((/** @type {any} */ c) => (c.name === 'insamlad' ? Object.assign({}, c, { label: x }) : c)));
    const next = async (/** @type {string} */ id) => collect.apply(await collect.plan(await fieldForm.readPackage((await packageOf(form, [{ id, values: { plats: 'Umeå', antal: 2 } }])).blob)));
    await setLabel('insamlad'); await next('rad_b'); assert.equal((await col()).label, label);
    await setLabel('När'); await next('rad_c'); assert.equal((await col()).label, 'När');
    return 'ok';
  }, 45000);

  test('field: rows for a dataset that is gone can start a new one, and a large collection travels in parts', async (assert) => {
    const meta = await inventory('Borttagen');
    const form = await collect.compile(meta.id, await collect.formFor(meta.id));
    await datasets.remove(meta.id);
    const pack = await fieldForm.readPackage((await packageOf(form, [{ id: 'rad_x', values: { plats: 'Ny plats', antal: 2 }, position: { lat: 60, lon: 15, accuracy: 5 } }])).blob);
    const plan = await collect.plan(pack);
    assert.equal(plan.target, null);
    const res = await collect.apply(plan, { name: 'Återskapad' });
    created.push(res.datasetId);
    const out = await datasets.get(res.datasetId);
    assert.equal(out.name, 'Återskapad'); assert.equal(out.rowCount, 1);
    const big = (n) => ({ id: 'r' + n, photos: [{ name: 'p' + n, size: 60 * 1024 * 1024 }] });
    const parts = fieldForm.batches([big(1), big(2), big(3), big(4), big(5)]);
    assert.deepEqual(parts.map((p) => p.length), [2, 2, 1], 'no package over the limit, no row split');
    return 'ok';
  }, 20000);

  /** The application as the user has it, for what happens on the computer. */
  async function withShell(fn) {
    const root = mount(1400);
    root.style.height = '900px';
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      return await fn(shell, root);
    } finally { for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); root.remove(); }
  }

  test('ui: Insamling i fält in Mobilen edits the form, shows what leaves, and hands it to Para och ta emot', async (assert) => {
    const meta = await inventory('Från Inhämta');
    await withShell(async (shell, root) => {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 3000, 'dataset in store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('inhamta');
      const item = await waitFor(() => root.querySelector('.dm-left [data-source="mobile"]'), 3000, 'the source Mobilen');
      /** @type {HTMLElement} */ (item).click();
      const tab = await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-tabs [role="tab"]')).find((b) => b.textContent.trim() === t('field.source')), 3000, 'the tab Insamling i fält');
      /** @type {HTMLElement} */ (tab).click();
      const row = await waitFor(() => root.querySelector('.dm-field-row[data-field="antal"]'), 5000, 'the fields');
      assert.ok(root.textContent.includes(t('field.about')), 'says what it is for');
      // Switch one column off, make one required, and give one its choices.
      const sw = /** @type {any} */ (row.querySelector('dm-switch'));
      sw.checked = false; sw.dispatchEvent(new Event('change', { bubbles: true }));
      assert.ok(row.querySelector('.dm-stack-sm').hidden, 'its settings fold away');
      const taken = /** @type {any} */ (root.querySelector('[data-form-phototime] dm-switch')); assert.ok(taken && !taken.checked, 'the time from a picture is off until asked for');
      taken.checked = true; taken.dispatchEvent(new Event('change', { bubbles: true }));
      const plats = root.querySelector('.dm-field-row[data-field="plats"]');
      const boxes = plats.querySelector('dm-input[type="textarea"]');
      /** @type {any} */ (boxes).value = 'Umeå\nLuleå';
      boxes.dispatchEvent(new Event('input', { bubbles: true }));
      // What leaves is shown first.
      let saved = null;
      const files = D.require('platform/files');
      const real = files.download;
      files.download = (blob, name) => { saved = { blob, name }; };
      try {
        const buttons = () => Array.from(root.querySelectorAll('dm-button'));
        /** @type {HTMLElement} */ (buttons().find((b) => b.getAttribute('label') === t('field.save.file')).querySelector('button')).click();
        const dlg = await waitFor(() => document.querySelector('dialog[open]'), 3000, 'the review');
        assert.ok(dlg.textContent.includes('plats') && !dlg.textContent.includes('antal'), 'lists what goes: ' + dlg.textContent.slice(0, 120));
        assert.ok(dlg.textContent.includes('Umeå, Luleå'), 'with the choices');
        /** @type {HTMLElement} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button button')).pop()).click();
        await waitFor(() => saved, 3000, 'the file');
        assert.ok(saved.name.endsWith('.formular.zip'), saved.name);
        const read = await fieldForm.readPackage(saved.blob);
        assert.ok(!read.manifest.form.fields.some((f) => f.name === 'antal'));
        assert.equal(read.manifest.form.photoTime, true, 'and asks for the time of a chosen picture');
        assert.deepEqual(read.manifest.form.fields.find((f) => f.name === 'plats').options.map((o) => o.value), ['Umeå', 'Luleå']);
        // Send to the phone goes through Para och ta emot in Mobilen, with the form ready to send.
        await waitFor(() => !document.querySelector('dialog[open]'), 2000, 'closed');
        /** @type {HTMLElement} */ (buttons().find((b) => b.getAttribute('label') === t('field.send.phone')).querySelector('button')).click();
        const dlg2 = await waitFor(() => document.querySelector('dialog[open]'), 3000, 'the review again');
        /** @type {HTMLElement} */ (Array.from(dlg2.querySelectorAll('.dm-dialog-actions dm-button button')).pop()).click();
        await waitFor(() => root.querySelector('.dm-center [data-mobile-tab="receive"]'), 5000, 'Para och ta emot');
        assert.equal(shell.store.get().mode, 'inhamta', 'still in Inhämta');
        assert.ok(shell.store.get().devicesPending && shell.store.get().devicesPending.kind === 'field-form', 'the form waits for the phone');
        if (D.require('platform/p2p').supported()) {
          const pick = await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-select')).find((s) => /** @type {any} */ (s).options && /** @type {any} */ (s).options.some((o) => o.value === 'pending')), 8000, 'the form in Para och ta emot');
          assert.equal(/** @type {any} */ (pick).value, 'pending', 'chosen already');
        }
      } finally { files.download = real; shell.store.set({ devicesPending: null }); }
    });
    return 'ok';
  }, 45000);

  test('field: what is said of a package from the phone tells only what happened (P-2091)', async (assert) => {
    const { saidOf } = D.require('ui/field/receive'); const say = (rows, photos, updated = 0, conflicts = 0) => saidOf({ rows, photos, updated, conflicts });
    assert.equal(say(0, 0, 2), t('field.receive.updated', { n: '2' }), 'no rows added are not told of');
    assert.equal(say(1, 0), t('field.receive.done.rows', { n: '1' })); assert.equal(say(0, 3, 1), t('field.receive.done.photos', { photos: '3', n: '0' }) + ' ' + t('field.receive.updated', { n: '1' }));
    assert.equal(say(2, 1, 0, 1), t('field.receive.done', { n: '2', photos: '1' }) + ' ' + t('field.receive.conflicted', { n: '1' })); assert.equal(say(0, 0), t('field.receive.done.none'));
    for (const x of [say(1, 0), say(0, 1), say(0, 0), say(2, 2, 2, 2)]) assert.ok(/\.$/.test(x) && !/field\.|[{}]/.test(x), x);
    return 'ok';
  });

  test('ui: a package from the field is shown before anything is added, through the same door as bundles', async (assert) => {
    const share = D.require('ui/share/bundle');
    const meta = await inventory('Genom Ta emot');
    const form = await collect.compile(meta.id, await collect.formFor(meta.id));
    const before = (await rowsOf(meta.id)).length;
    await withShell(async (shell) => {
      const ctx = shell.ctx;
      const pack = await packageOf(form, [{ id: 'rad_p', values: { plats: 'Skellefteå', antal: 2 }, position: { lat: 64.75, lon: 20.95, accuracy: 4 }, photos: [await photo(600, 400, 'p.jpg')] }]);
      const file = new File([pack.blob], pack.name, { type: 'application/zip' });
      for (const key of ['field.receive.done', 'field.receive.updated', 'field.receive.conflicted']) assert.ok(/\.$/.test(t(key, { n: 1, photos: 1 })), 'sentences that follow each other: ' + t(key, { n: 1, photos: 1 }));
      const opening = share.receiveFile(ctx, file);
      const dlg = await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the question');
      assert.ok(dlg.textContent.includes('Genom Ta emot'), 'names the dataset');
      assert.ok(dlg.textContent.includes('Fältmobil'), 'names the phone');
      assert.equal((await rowsOf(meta.id)).length, before, 'nothing added yet');
      const buttons = dlg.querySelectorAll('.dm-dialog-actions dm-button');
      assert.equal(buttons[buttons.length - 1].getAttribute('label'), t('field.receive.add', { n: 1 }));
      /** @type {HTMLElement} */ (buttons[buttons.length - 1].querySelector('button')).click();
      const res = await opening;
      created.push(res.imagesId);
      assert.equal((await rowsOf(meta.id)).length, before + 1, 'added');
      assert.equal(shell.store.get().selectedId, meta.id, 'and chosen');
      // The same file again has nothing new.
      const again = share.receiveFile(ctx, file);
      const dlg2 = await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the second question');
      assert.ok(dlg2.textContent.includes(t('field.receive.nothing', { n: 1 })), dlg2.textContent.slice(0, 120));
      /** @type {HTMLElement} */ (dlg2.querySelector('.dm-dialog-actions dm-button button')).click();
      assert.equal(await again, null);
      // A form opened on a computer says where it belongs.
      const formPack = await fieldForm.packForm(form);
      const opened = share.receiveFile(ctx, new File([formPack.blob], formPack.name, { type: 'application/zip' }));
      const dlg3 = await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the form message');
      assert.ok(dlg3.textContent.includes(form.title));
      /** @type {HTMLElement} */ (dlg3.querySelector('.dm-dialog-actions dm-button button')).click();
      assert.equal(await opened, null);
    });
    return 'ok';
  }, 45000);

  test('ui: collected positions are drawn on the map in Bearbeta', async (assert) => {
    const meta = await make('Kartpunkter', [['plats', 'text']], []);
    const handle = await datasets.ensureOpen(meta.id);
    const form = await collect.compile(meta.id, await collect.formFor(meta.id));
    const pack = await fieldForm.readPackage((await packageOf(form, [
      { id: 'k1', values: { plats: 'Umeå' }, position: { lat: 63.82, lon: 20.26, accuracy: 5 } },
      { id: 'k2', values: { plats: 'Luleå' }, position: { lat: 65.58, lon: 22.15, accuracy: 5 } },
    ])).blob);
    await collect.apply(await collect.plan(pack));
    assert.equal(handle.meta.rowCount, 2);
    await withShell(async (shell, root) => {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 3000, 'dataset in store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('bearbeta');
      const canvas = /** @type {HTMLCanvasElement} */ (await waitFor(() => root.querySelector('.dm-map-view.dm-ol .dm-ol-features canvas'), 8000, 'the map'));
      const width = canvas.getBoundingClientRect().width;
      assert.ok(Math.abs(width - /** @type {HTMLElement} */ (canvas.closest('.dm-ol')).getBoundingClientRect().width) < 1, `the layer is as wide on screen as its map: ${width}`);
      // The canvas that is in the page now: the map may be drawn anew while it is waited for.
      const inPage = () => /** @type {HTMLCanvasElement|null} */ (root.querySelector('.dm-map-view.dm-ol .dm-ol-features canvas'));
      const painted = () => { const c = inPage(); if (!c || !c.width || !c.height) return false; const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < data.length; i += 4) if (data[i]) return true; return false; };
      await waitFor(painted, 3000, 'painted points').catch((err) => { const c = inPage(); throw new Error(`${err.message}: ${D.require('tests/ol-helpers').whyBlank(c, /** @type {any} */ (root.querySelector('.dm-map-view.dm-ol') || {})._dmMap)}; ${c === canvas ? 'the first canvas' : c ? 'another canvas' : 'no canvas'}, ${c ? c.width + ' x ' + c.height : ''}, in the page ${canvas.isConnected}, ${document.visibilityState}`); });
    });
    return 'ok';
  }, 30000);

  test('mobile: a form travels to the phone and the rows back over the direct connection', async (assert) => {
    const p2p = D.require('platform/p2p');
    const meta = await inventory('Direkt');
    const form = await collect.compile(meta.id, await collect.formFor(meta.id));
    const root = mount();
    let app = null; let computer = null;
    try {
      computer = p2p.offer();
      await waitFor(() => computer.offerPayload, 10000, 'offer');
      const certB = await RTCPeerConnection.generateCertificate({ name: 'ECDSA', namedCurve: 'P-256' });
      app = await phone(root, { hash: '#o=' + computer.offerPayload, certificate: certB });
      await waitFor(() => app.state.session && app.state.session.answerCode, 10000, 'answer code');
      await computer.acceptAnswer(app.state.session.answerCode);
      try { await waitFor(() => computer.state === 'connected' && app.state.session.state === 'connected' && computer.peerInfo && app.state.session.peerInfo, 15000, 'connected'); } catch (e) {
        // How far each end came, and the addresses the computer offered (none, or one that was not found, is no connection).
        const end = (x) => [x.role, x.state, x.error, !!x.peerInfo, x.dc && x.dc.readyState, x.pc && [x.pc.connectionState, x.pc.iceConnectionState, x.pc.iceGatheringState].join('/')];
        throw new Error(e.message + ' ' + JSON.stringify({ computer: end(computer), phone: end(app.state.session), offered: p2p.decodePayload(computer.offerPayload).c }));
      }
      const pack = await fieldForm.packForm(form);
      const sending = computer.send([{ name: pack.name, type: 'application/zip', data: pack.blob, kind: 'field-form' }]);
      const dlg = await waitFor(() => document.querySelector('dialog[open]'), 8000, 'incoming dialog');
      /** @type {HTMLElement} */ (Array.from(dlg.querySelectorAll('dm-button')).find((b) => b.getAttribute('label') === t('mobile.incoming.accept')).querySelector('button')).click();
      assert.equal((await sending).confirmed.length, 1);
      const bundle = await waitFor(() => app.field.forms()[0], 8000, 'the form kept');
      assert.equal(bundle.kind, 'form');
      assert.equal(bundle.form.title, form.title);
      await app.field.open(bundle);
      press(root, t('field.row.add'));
      await waitFor(() => input(root, 'plats'), 2000, 'the row form');
      type(root, 'plats', 'Vännäs');
      await app.field.addPhotos([await photo(640, 480)]);
      press(root, t('common.save'));
      await waitFor(() => app.field.rows.length === 1, 5000, 'kept');
      // What arrives on the computer is the package the computer can read.
      const arrived = new Promise((resolve) => computer.on('item', resolve));
      computer.on('offer', (o) => o.accept());
      await app.field.send();
      const item = await arrived;
      await waitFor(() => app.field.rows[0].sentAt, 8000, 'marked as sent once the computer has it');
      const read = await fieldForm.readPackage(item.blob);
      assert.equal(read.kind, fieldForm.ROWS_KIND);
      assert.equal(read.manifest.rows[0].values.plats, 'Vännäs');
      assert.equal(read.manifest.rows[0].photos.length, 1);
      assert.ok(read.entries[fieldForm.PHOTO_DIR + read.manifest.rows[0].photos[0].name], 'with the photo');
      assert.equal(read.manifest.form.rules, undefined, 'the rules stay behind');
      return 'ok';
    } finally {
      if (computer) computer.close();
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      await cleanPhone(app, form);
      for (const p of await p2p.peers()) await p2p.forget(p.id);
      root.remove();
    }
  }, 60000);

  test('mobile: on the same device a form goes to Mobil and the rows back through the browser, without network (KPL-19)', async (assert) => {
    const handoff = D.require('platform/storage/handoff');
    for (const box of handoff.BOXES) await handoff.clear(box);
    const meta = await inventory('Samma enhet');
    const form = await collect.compile(meta.id, await collect.formFor(meta.id));
    const before = (await rowsOf(meta.id)).length;
    const phoneRoot = mount();
    let app = null;
    try {
      await withShell(async (shell) => {
        const pack = await fieldForm.packForm(form);
        shell.store.set({ devicesPending: { name: pack.name, label: form.title, blob: pack.blob, kind: 'field-form' } });
        const panel = await D.require('ui/share/devices').create(shell.ctx);
        document.body.appendChild(panel.el);
        try {
          const card = /** @type {HTMLElement} */ (panel.el.querySelector('[data-devices-local-card]'));
          assert.ok(card, 'the card for Mobil on this device');
          assert.ok(!card.querySelector('[data-devices-local="take"]'), 'nothing to take yet');
          const link = /** @type {HTMLAnchorElement} */ (card.querySelector('[data-devices-local="open"]'));
          assert.ok(link && /\/m\/index\.html$/.test(link.href), 'links the mobile page: ' + (link && link.href));
          /** @type {HTMLElement} */ (card.querySelector('[data-devices-local="send"] button')).click();
          await waitFor(async () => (await handoff.count('mobile')) === 1, 3000, 'the form in the box');
          assert.equal(shell.store.get().devicesPending, null, 'no longer waiting for a phone');
          // Mobil takes it when it starts, and gives each file once.
          app = await phone(phoneRoot);
          const bundle = await waitFor(() => app.field.forms()[0], 5000, 'the form kept');
          assert.equal(bundle.form.title, form.title);
          assert.equal(bundle.from, t('mobile.from.local'));
          assert.equal(await handoff.count('mobile'), 0, 'taken once');
          await app.field.open(bundle);
          press(phoneRoot, t('field.row.add'));
          await waitFor(() => input(phoneRoot, 'plats'), 2000, 'the row form');
          type(phoneRoot, 'plats', 'Lycksele');
          press(phoneRoot, t('common.save'));
          await waitFor(() => app.field.rows.length === 1, 5000, 'kept');
          await app.field.toLocalApp();
          assert.ok(app.field.rows[0].sentAt, 'marked as sent');
          assert.equal(await handoff.count('app'), 1, 'one package for the app');
          // The app receives it through the same door as from a phone.
          const takeButton = () => /** @type {HTMLElement|null} */ (panel.el.querySelector('[data-devices-local="take"] button'));
          (await waitFor(takeButton, 5000, 'the take button with the count, by itself while the panel is open (G737)')).click();
          const first = await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the question');
          assert.ok(first.textContent.includes(t('field.receive.title', { device: t('devices.local.mobile') })), 'from Mobil, not from the computer (G738): ' + first.textContent.slice(0, 80));
          // Cancelled: the rows go on waiting (G734).
          /** @type {HTMLElement} */ (first.querySelector('.dm-dialog-actions dm-button button')).click();
          await waitFor(() => !document.querySelector('dialog[open]'), 5000, 'closed'); await wait(300);
          assert.ok(await handoff.count('app') === 1 && (await rowsOf(meta.id)).length === before, 'still in the box, and nothing added');
          (await waitFor(takeButton, 5000, 'the button is still there')).click();
          const dlg = await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the question again');
          assert.ok(dlg.textContent.includes('Samma enhet'), 'names the dataset');
          const buttons = dlg.querySelectorAll('.dm-dialog-actions dm-button');
          /** @type {HTMLElement} */ (buttons[buttons.length - 1].querySelector('button')).click();
          await waitFor(async () => (await rowsOf(meta.id)).length === before + 1, 8000, 'the row added');
          await waitFor(async () => (await handoff.count('app')) === 0, 3000, 'gone from the box once it is in');
          await waitFor(() => !panel.el.querySelector('[data-devices-local="take"]'), 3000, 'nothing more to take');
        } finally { panel.destroy(); panel.el.remove(); }
      });
      return 'ok';
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      for (const box of handoff.BOXES) await handoff.clear(box);
      await cleanPhone(app, form);
      phoneRoot.remove();
    }
  }, 60000);

  test('mobile: the page keeps what it needs for use without a network when a service worker is there', async (assert) => {
    const field = D.require('mobile/field');
    if (location.protocol === 'file:') {
      assert.equal(await field.prepareOffline(), 'local', 'from a folder the files are already here');
      return 'file://: nothing to keep';
    }
    const url = new URL('src/mobile/mobile.css', new URL('../', location.href)).href;
    const state = await field.prepareOffline({ urls: [url], wait: 5000 });
    if (state === 'pending' && !navigator.serviceWorker.controller) return 'no service worker in control of this page';
    assert.equal(state, 'ready');
    assert.ok(await caches.match(url), 'in the cache');
    return 'ok';
  }, 20000);

  test('mobile field: a photo in HEIC becomes JPEG also when the form asks for the original, and keeps its own name and type when it cannot (P-582)', async (assert) => {
    const { scalePhoto } = D.require('mobile/field');
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 48;
    const g = canvas.getContext('2d'); g.fillStyle = 'rgb(200, 30, 30)'; g.fillRect(0, 0, 64, 48);
    const as = (type) => new Promise((resolve) => canvas.toBlob(resolve, type, 0.9));
    const jpeg = await as('image/jpeg'); const png = await as('image/png');
    const heic = new File([new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0])], 'IMG_1.HEIC', { type: 'image/heic' });
    // The original as it is, by its contents: a JPEG a phone named or typed wrongly too.
    let got = await scalePhoto(jpeg, 0);
    assert.ok(got.blob === jpeg && got.type === 'image/jpeg' && got.ext === 'jpg', 'a JPEG untouched');
    got = await scalePhoto(png, 0);
    assert.ok(got.blob === png && got.type === 'image/png' && got.ext === 'png', 'a PNG untouched, and no longer called .jpg');
    // A phone that decodes HEIC (Safari): the decoder stands in, since neither Edge nor Firefox reads the format.
    const real = globalThis.createImageBitmap; const asked = [];
    globalThis.createImageBitmap = /** @type {any} */ ((x) => { asked.push(x); return real.call(globalThis, png); });
    try {
      got = await scalePhoto(heic, 0);
      assert.ok(asked[0] === heic && got.type === 'image/jpeg' && got.ext === 'jpg', 'made into JPEG');
      const head = new Uint8Array(await got.blob.slice(0, 3).arrayBuffer());
      assert.deepEqual(Array.from(head), [0xff, 0xd8, 0xff], 'a JPEG inside as well');
      const back = await real.call(globalThis, got.blob);
      assert.deepEqual([back.width, back.height], [64, 48], 'in full size'); back.close();
      got = await scalePhoto(heic, 32);
      const small = await real.call(globalThis, got.blob);
      assert.deepEqual([small.width, small.height, got.type], [32, 24, 'image/jpeg'], 'scaled as the form asks'); small.close();
      globalThis.createImageBitmap = /** @type {any} */ (() => Promise.reject(new DOMException('no decoder', 'InvalidStateError')));
      for (const side of [0, 2048]) {
        got = await scalePhoto(heic, side);
        assert.ok(got.blob === heic && got.type === 'image/heic' && got.ext === 'heic', 'kept as what it is: ' + side);
      }
    } finally { globalThis.createImageBitmap = real; }
    return 'ok';
  }, 20000);

  test('mobile: the real phone page starts from its own file list, runs a form, and keeps all it used for use without a network', async (assert) => {
    if (location.protocol === 'file:') return 'file://: the phone page runs from a web address';
    const meta = await inventory('På den riktiga sidan');
    const form = await collect.compile(meta.id, Object.assign(await collect.formFor(meta.id), { photo: 'optional', position: 'optional' }));
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:absolute; left:-10000px; width:360px; height:800px; border:0;';
    frame.src = new URL('../m/index.html', location.href).href;
    const started = Date.now();
    document.body.appendChild(frame);
    let app = null;
    try {
      // On a timeout, say how far the page got: the loader, the app's text, and what else this page still draws beside it.
      const win = await waitFor(() => { const w = /** @type {any} */ (frame.contentWindow); return w && w.Dataspatium && w.Dataspatium.mobile ? w : null; }, 30000, 'the phone page').catch((err) => {
        const w = /** @type {any} */ (frame.contentWindow); const root = w && w.document.getElementById('app');
        throw new Error(`${err.message}: loader ${!!(w && w.Dataspatium)}, app ${!!(w && w.Dataspatium && w.Dataspatium.has('mobile/app'))}, text ${JSON.stringify(String(root ? root.textContent : '').trim().slice(0, 120))}, canvases here ${document.querySelectorAll('canvas').length}`);
      });
      const startedIn = Date.now() - started;
      const doc = frame.contentDocument;
      assert.ok(doc.querySelector('.dm-m'), 'it drew its start page');
      assert.ok(!win.Dataspatium.has('ui/modes/inhamta'), 'with the phone file list, not the whole app');
      app = win.Dataspatium.mobile;
      const mobileApp = win.Dataspatium.require('mobile/app');
      // Packed on the phone page: a Blob from this window is not a Blob there.
      const pack = await win.Dataspatium.require('data/field-form').packForm(JSON.parse(JSON.stringify(form)));
      const kept = await mobileApp.keep(pack.blob, pack.name, 'Datorn');
      assert.equal(kept.kind, 'form');
      app.state.bundles = await mobileApp.listBundles();
      await app.field.adopt(kept);
      const state = await waitFor(() => app.field.offline, 30000, 'getting ready').catch((err) => { throw new Error(`${err.message}: engine ${!!app.field.engine}, controller ${!!win.navigator.serviceWorker.controller}, files ${win.performance.getEntriesByType('resource').length}`); });
      await app.field.open(app.field.forms()[0]);
      press(doc, t('field.row.add'));
      await waitFor(() => input(doc, 'plats'), 3000, 'the row form');
      // Measured with the page's own styles, at the width of a phone.
      assert.ok(doc.documentElement.scrollWidth <= win.innerWidth + 1, `no sideways scrolling: ${doc.documentElement.scrollWidth} > ${win.innerWidth}`);
      for (const el of Array.from(doc.querySelectorAll('.dm-m-actions dm-button > button, .dm-m-main input, .dm-m-main select'))) {
        if (el.getBoundingClientRect().height) assert.ok(el.getBoundingClientRect().height >= 44, `at least 44 px: ${el.outerHTML.slice(0, 80)} ${el.getBoundingClientRect().height}`);
      }
      if (state === 'pending' && !win.navigator.serviceWorker.controller) return 'no service worker in control of the page';
      assert.equal(state, 'ready', 'it says it is ready');
      const urls = win.performance.getEntriesByType('resource').map((e) => e.name).filter((url) => url.startsWith(location.origin));
      assert.ok(urls.some((url) => /sql/i.test(url)), 'SQLite was fetched for the rules');
      for (const url of urls) assert.ok(await caches.match(url), 'kept: ' + url);
      assert.ok(await caches.match(frame.src), 'and the page itself');
      return `${urls.length} files kept, started in ${startedIn} ms`;
    } finally {
      if (app) { await idb.setSetting('mobile.field.draft.' + form.id, null); const mobileApp = frame.contentWindow.Dataspatium.require('mobile/app'); app.destroy(); for (const b of await mobileApp.listBundles()) await mobileApp.removeBundle(b.id); }
      frame.remove();
    }
  }, 90000);

  test('field: a form that is taken away takes the rows another tab filled in, and all their photos (P-2090)', async (assert) => {
    const meta = await inventory('Borttaget formulär'); const form = await collect.compile(meta.id, await collect.formFor(meta.id)); const root = mount(); const app = await phone(root);
    const overlays = D.require('ui/overlays'); const confirm = overlays.dialog.confirm; const field = D.require('mobile/field'); const names = ['egen.jpg', 'annan.jpg', 'utkast.jpg'].map((n) => form.id + '-' + n);
    try {
      const row = (/** @type {string} */ id, /** @type {string} */ name) => ({ id, createdAt: null, values: {}, photos: [{ name, size: 3, type: 'image/jpeg' }], warnings: [] }); for (const n of names) await idb.saveBlob(field.photoKey(n), new Uint8Array([1, 2, 3]).buffer);
      const bundle = await deliver(app, form); await idb.setSetting(field.rowsKey(form.id), [row('r1', names[0])]); await app.field.open(bundle);
      await idb.changeSetting(field.rowsKey(form.id), [], (was) => was.concat([row('r2', names[1])])); await idb.setSetting(field.draftKey(form.id), Object.assign(row('r3', names[2]), { raw: {} }));
      overlays.dialog.confirm = async () => true; await app.field.removeForm();
      const left = []; for (const n of names) if (await idb.loadBlob(field.photoKey(n))) left.push(n); assert.deepEqual(left, [], 'no photo is left behind'); assert.deepEqual(await idb.getSetting(field.rowsKey(form.id), []), [], 'nor a row');
      assert.ok(!(await D.require('mobile/app').listBundles()).some((b) => b.id === bundle.id), 'the form is gone');
    } finally { overlays.dialog.confirm = confirm; for (const n of names) await idb.deleteBlob(field.photoKey(n)); await cleanPhone(app, form); root.remove(); }
  });

  test('field: the line that the form works without a network comes late and moves nothing that can be pressed (P-2100)', async (assert) => {
    const meta = await inventory('Sen rad'); const form = await collect.compile(meta.id, await collect.formFor(meta.id));
    const sheet = document.createElement('link'); sheet.rel = 'stylesheet'; sheet.href = new URL('../src/mobile/mobile.css', location.href).href;
    await new Promise((resolve, reject) => { sheet.onload = resolve; sheet.onerror = reject; document.head.appendChild(sheet); });
    const said = [];
    try {
      for (const [width, state] of /** @type {Array<[number, string]>} */ ([[360, 'ready'], [320, 'pending'], [412, 'ready']])) {
        const root = mount(width); let app = null;
        try {
          app = await phone(root); app.field.getReady = () => {}; app.field.keeps = true;
          await app.field.open(await deliver(app, form)); app.field.offline = null; app.render(); await wait(50);
          const shown = () => Array.from(root.querySelectorAll('[data-field-offline]')).filter((el) => getComputedStyle(el).visibility === 'visible').map((el) => el.getAttribute('data-field-offline'));
          const places = () => Array.from(root.querySelectorAll('.dm-m-main button, .dm-m-main summary')).map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; });
          assert.deepEqual(shown(), ['wait']); const before = places(); assert.ok(before.length >= 2, 'something to press');
          // The finger is on its way to Ny rad when the answer comes and the page is drawn anew.
          const add = () => Array.from(root.querySelectorAll('dm-button')).find((x) => x.getAttribute('label') === t('field.row.add')).querySelector('button');
          const r = add().getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + 3;
          app.field.offline = state; app.render(); await wait(50);
          assert.deepEqual(shown(), [state], 'one line at a time'); assert.deepEqual(places(), before, `${width}: nothing that can be pressed has moved`);
          const under = Array.from(root.querySelectorAll('.dm-m-main button, .dm-m-main summary')).filter((el) => { const q = el.getBoundingClientRect(); return x >= q.left && x <= q.right && y >= q.top && y <= q.bottom; });
          assert.deepEqual(under, [add()], 'the finger meets Ny rad'); /** @type {HTMLElement} */ (under[0]).click();
          await waitFor(() => input(root, 'plats'), 3000, 'the row form'); said.push(`${width} ${state}`);
        } finally { await cleanPhone(app, form); root.remove(); }
      }
    } finally { sheet.remove(); }
    return said.join(', ');
  }, 40000);

  test('field: cleanup', async (assert) => {
    for (const id of created) if (id) await datasets.remove(id).catch(() => {});
    assert.ok(true);
    return 'ok';
  });
})();
