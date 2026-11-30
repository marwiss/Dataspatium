// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the phone's part of Foto i modellen (PLAN 13): the light drawings of a model's storeys (a section of the elements 1.2 m above
 * the floor and the rooms' outlines), the form that carries them to the phone through Enheter after the review, the phone's flow (the
 * storey, a press where one stands and a drag for the direction, the turning buttons, a photo whose EXIF gives the field of view, and
 * the place required before the row is kept), and the rows back on the computer: the table with the place, the image collection with
 * the originals, and the photo opened placed in Kontrollera. Camera, sensors and network are stubs; both ends run in this page.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const exif = D.require('data/exif');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const fieldForm = D.require('data/field-form');
  const idb = D.require('platform/storage/idb');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
  /** A JPEG of 400 × 300 with EXIF: a 26 mm lens (35 mm equivalent) and the time. */
  async function photoFile(name = 'IMG_0101.jpg') {
    const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 300;
    const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    g.fillStyle = '#c8b9a6'; g.fillRect(0, 0, 400, 300); g.fillStyle = '#8a3324'; g.fillRect(120, 60, 160, 180);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    const bytes = exif.insertApp1(new Uint8Array(await blob.arrayBuffer()), exif.buildApp1({ dateTimeOriginal: '2026-05-03T10:15:00', focalLength35: 26, focalLength: 4.25 }));
    return new File([bytes], name, { type: 'image/jpeg' });
  }
  const press = (root, label) => {
    const b = Array.from(root.querySelectorAll('dm-button')).find((x) => x.getAttribute('label') === label);
    if (!b) throw new Error('no button: ' + label);
    /** @type {HTMLElement} */ (b.querySelector('button')).click();
  };
  const lastAction = (dlg) => /** @type {HTMLElement} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button button')).pop()).click();

  test('photo phone: the drawings are sections and outlines, the phone maps a press to the model, and a row carries its place', async (assert) => {
    const plans = D.require('data/photo-plans');
    const mphoto = D.require('mobile/photo');
    // Two triangles of a 2 × 1 m room: its outline is the four sides, not the diagonal.
    const outline = plans.outlineOf([0, 0, 2, 0, 2, 1, 0, 0, 2, 1, 0, 1]);
    assert.equal(outline.length, 16, 'four sides: ' + outline);
    // A box 1 × 1 × 3 m of twelve triangles cut at 1.2 m: each side is crossed by its two triangles, the floor and roof not at all.
    const P = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 3, 1, 0, 3, 1, 1, 3, 0, 1, 3];
    const I = [0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7, 0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7];
    const meshes = { batches: [{ positions: Float32Array.from(P), index: Uint32Array.from(I) }], byElement: new Map([[7, [0, 0, I.length]]]) };
    const cut = plans.sectionOf(meshes, [7], 1.2, (x, y, z) => [x, y, z]);
    assert.equal(cut.segments.length, 32, 'each side in two halves, as its two triangles cross: ' + cut.segments);
    assert.ok(!cut.truncated);
    // The phone's drawing: north up, a press at a fraction of it is a point of the model and back.
    const f = mphoto.frameOf({ box: [-2, 0, 2, 3] });
    assert.ok(f.w > 4 && f.h > 3 && near(f.y, -(3 + (f.h - 3) / 2), 1e-6), JSON.stringify(f));
    const p = mphoto.toModel(f, (0 - f.x) / f.w, (-2 - f.y) / f.h);
    assert.ok(near(p[0], 0, 0.01) && near(p[1], 2, 0.01), 'the point: ' + p);
    // The form of a model: the place is required, and it is written into its own columns.
    const form = { id: 'f', title: 'Foton', position: 'off', photo: 'required', photoModel: { id: 'm', name: 'M' }, plans: { storeys: [] }, fields: [{ name: 'anteckning', type: 'text', label: 'Anteckning' }] };
    assert.ok(fieldForm.validate(form, { anteckning: '' }, { photos: 1, place: null }).errors.__place, 'a place is asked for');
    assert.ok(fieldForm.validate(form, { anteckning: '' }, { photos: 1, place: { x: 1 } }).ok, 'and then the row is fine');
    const names = fieldForm.systemColumns(form).map((c) => c.name);
    assert.ok(['vaning', 'x_m', 'y_m', 'riktning', 'lutning', 'synfalt', 'riktning_fran'].every((n) => names.includes(n)), names.join(','));
    const table = fieldForm.toTable({ form, rows: [] }, [{ id: 'r', values: { anteckning: 'x' }, place: { storey: 'Plan 1', x: 1.5, y: 2, heading: 90, tilt: 0, fov: 53, from: 'plan' }, photos: [] }]);
    const cell = (n) => table.rows[0][table.columns.indexOf(n)];
    assert.ok(cell('vaning') === 'Plan 1' && cell('x_m') === 1.5 && cell('riktning') === 90 && cell('synfalt') === 53 && cell('riktning_fran') === 'plan', JSON.stringify(table));
    return 'ok';
  });

  test('photo phone: the model\'s storeys go to the phone, a photo is placed there, and it opens placed in Kontrollera with its original', async (assert) => {
    const photoPlace = D.require('ui/kinds/photo-place');
    const mobile = D.require('mobile/app');
    const share = D.require('ui/share/bundle');
    const desk = document.createElement('div');
    desk.style.cssText = 'position:absolute; left:-10000px; top:0; width:1400px; height:1000px;';
    document.body.appendChild(desk);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; top:0; width:360px; height:800px;';
    document.body.appendChild(root);
    const sheet = document.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = new URL('../src/mobile/mobile.css', location.href).href;
    await new Promise((resolve) => { sheet.onload = resolve; sheet.onerror = resolve; document.head.appendChild(sheet); });
    history.replaceState(null, '', location.pathname + location.search);
    let model = null; let app = null; let tableId = null; let imagesId = null; let form = null;
    try {
      const shell = await D.require('app').start(desk);
      model = await importer.run(fixtures.ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, 'Fotohuset telefon');
      // The drawings: two storeys, the walls cut 1.2 m above the first floor, the kitchen with its four sides.
      const drawn = await photoPlace.plansFor(model);
      assert.equal(drawn.storeys.length, 2, 'a drawing per storey');
      const first = drawn.storeys[0];
      assert.ok(first.walls.length >= 16 && first.walls.every((v) => Number.isFinite(v)), 'the walls as segments: ' + first.walls.length);
      const kitchen = first.rooms.find((r) => r.name === '101 Kök');
      assert.ok(kitchen && kitchen.outline.length === 16 && kitchen.tris.length >= 12, 'the kitchen and its outline: ' + JSON.stringify(kitchen && kitchen.outline));
      assert.ok(JSON.stringify(drawn).length < 200000, 'light: ' + JSON.stringify(drawn).length);
      // Till telefonen: what leaves is shown, then the form waits for the phone in Enheter.
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === model.id), 5000, 'model in store');
      shell.store.set({ selectedId: model.id });
      shell.activate('kontrollera');
      const card = await waitFor(() => desk.querySelector('.dm-center [data-card="photo"] [data-photo-phone]'), 8000, 'the button');
      /** @type {HTMLElement} */ (card.querySelector('button')).click();
      const dlg = await waitFor(() => document.querySelector('dialog[open] [data-photo-phone-review]'), 20000, 'the review');
      assert.ok(dlg.textContent.includes('101 Kök') && dlg.textContent.includes('Plan 1'), 'the storeys and the rooms\' names are shown: ' + dlg.textContent.slice(0, 200));
      lastAction(document.querySelector('dialog[open]'));
      const pending = await waitFor(() => shell.store.get().devicesPending, 10000, 'the form for the phone');
      assert.equal(pending.kind, 'field-form');
      await waitFor(() => shell.store.get().mode === 'dela', 5000, 'Dela');
      const pack = await fieldForm.readPackage(pending.blob);
      form = pack.manifest.form;
      assert.ok(form.photoModel.id === model.id && form.plans.storeys.length === 2 && form.photo === 'required' && form.position === 'off' && form.photoMaxSide === 0, JSON.stringify({ photoModel: form.photoModel, photo: form.photo, position: form.position }));
      tableId = form.datasetId;
      assert.ok((await photoPlace.phoneTables(model.id)).some((d) => d.id === tableId), 'the table the photos come back into');
      shell.store.set({ devicesPending: null });

      // On the phone.
      app = await mobile.start(root, { hash: '' });
      const kept = await mobile.keep(pending.blob, pending.name, 'Datorn');
      app.state.bundles = await mobile.listBundles();
      await app.field.adopt(kept);
      await app.field.open((await mobile.listBundles()).find((b) => b.kind === 'form' && b.form.id === form.id));
      press(root, t('field.row.add'));
      const plan = await waitFor(() => root.querySelector('svg[data-photo-m-plan]'), 3000, 'the drawing');
      assert.equal(plan.getAttribute('data-photo-m-plan'), 'Plan 1', 'the first storey');
      assert.ok(plan.querySelectorAll('text').length >= 1 && Array.from(plan.querySelectorAll('text')).some((x) => x.textContent === '101 Kök'), 'the room named');
      // Without a place the row is not kept.
      await app.field.addPhotos([await photoFile()]);
      press(root, t('common.save'));
      await waitFor(() => Array.from(root.querySelectorAll('.dm-field-error')).some((e) => !e.hidden && e.textContent === t('field.err.place')), 3000, 'the place asked for');
      assert.equal(app.field.rows.length, 0, 'nothing kept');
      assert.ok(app.field.edit.lens && app.field.edit.lens.from === 'f35' && near(app.field.edit.lens.fov, 53.07, 0.05), 'the lens from EXIF: ' + JSON.stringify(app.field.edit.lens));
      // A press in the kitchen and a drag to the south: the place and the direction in one gesture.
      const frame = D.require('mobile/photo').frameOf(form.plans.storeys[0]);
      const at = (x, y) => { const b = plan.getBoundingClientRect(); return { clientX: b.left + (x - frame.x) / frame.w * b.width, clientY: b.top + (-y - frame.y) / frame.h * b.height }; };
      plan.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ bubbles: true, cancelable: true, pointerId: 3, pointerType: 'touch' }, at(0, 2))));
      plan.dispatchEvent(new PointerEvent('pointermove', Object.assign({ bubbles: true, pointerId: 3, pointerType: 'touch' }, at(0, 0.8))));
      plan.dispatchEvent(new PointerEvent('pointerup', Object.assign({ bubbles: true, pointerId: 3, pointerType: 'touch' }, at(0, 0.8))));
      const place = app.field.edit.place;
      assert.ok(place && near(place.x, 0, 0.1) && near(place.y, 2, 0.1) && near(place.heading, 180, 1) && place.storey === 'Plan 1', JSON.stringify(place));
      assert.ok(near(place.fov, 53.07, 0.05), 'the field of view of the photo');
      assert.equal(root.querySelector('[data-photo-m-info]').getAttribute('data-photo-m-room'), '101 Kök', 'the room confirms the place');
      assert.ok(plan.querySelector('.dm-m-plan-cone'), 'the cone is drawn');
      const turnRight = /** @type {HTMLElement} */ (root.querySelector('[data-photo-m-turn="1"] button'));
      turnRight.click();
      assert.ok(near(app.field.edit.place.heading, 185, 0.1), 'turned 5°');
      /** @type {HTMLElement} */ (root.querySelector('[data-photo-m-turn="-1"] button')).click();
      // Everything can be hit with a finger, and nothing runs off the side.
      for (const el of Array.from(root.querySelectorAll('[data-photo-m] dm-button > button'))) assert.ok(el.getBoundingClientRect().height >= 44, 'at least 44 px: ' + el.getBoundingClientRect().height);
      assert.ok(root.scrollWidth <= root.clientWidth + 1, `no sideways scrolling: ${root.scrollWidth}`);
      const note = /** @type {any} */ (root.querySelector('[data-field="anteckning"]'));
      note.value = 'Fuktfläck vid fönstret'; note.dispatchEvent(new Event('input', { bubbles: true }));
      press(root, t('common.save'));
      await waitFor(() => app.field.rows.length === 1, 5000, 'kept');
      assert.ok(app.field.rows[0].place && near(app.field.rows[0].place.heading, 180, 0.1), 'the row has its place');
      // Back on the computer, as the phone packs it: the rows, then the photo opened placed.
      const items = await app.field.packages(app.field.rows);
      const opening = share.receiveFile(shell.ctx, new File([items[0].data], items[0].name, { type: 'application/zip' }));
      const ask = await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the rows');
      lastAction(ask);
      const offer = await waitFor(() => { const d = document.querySelector('dialog[open]'); return d && d.textContent.includes(t('field.receive.placed.open')) ? d : null; }, 15000, 'the offer to open it');
      assert.ok(offer.textContent.includes('Fotohuset telefon'), offer.textContent.slice(0, 160));
      lastAction(offer);
      const res = await opening;
      imagesId = res.imagesId;
      const handle = await datasets.ensureOpen(tableId);
      const row = (await handle.engine.exec('select vaning, x_m, y_m, riktning, synfalt, anteckning, foto from data'))[0].values[0];
      assert.ok(row[0] === 'Plan 1' && near(row[1], 0, 0.1) && near(row[2], 2, 0.1) && near(row[3], 180, 0.1) && near(row[4], 53.07, 0.05) && row[5] === 'Fuktfläck vid fönstret', JSON.stringify(row));
      const dsFiles = D.require('data/dataset-files');
      const original = await dsFiles.read(imagesId, String(row[6]), 'original');
      assert.ok(original && exif.parse(original.bytes), 'the collection keeps the original with its EXIF');
      const view = await waitFor(() => shell.modes.get('kontrollera').photo, 8000, 'the placement');
      await waitFor(() => view.state.photo && view.state.from.place === 'phone' && view.state.plan, 20000, 'placed');
      assert.ok(shell.store.get().selectedId === model.id && shell.store.get().mode === 'kontrollera', 'on the model in Kontrollera');
      const cam = view.state.cam;
      assert.ok(view.state.storey === 0 && near(cam.x, 0, 0.1) && near(cam.y, 2, 0.1) && near(cam.heading, 180, 0.1) && near(cam.fov, 53.07, 0.05), JSON.stringify(cam));
      assert.equal(view.state.photo.lens.from, 'f35', 'the lens read from the original, not the preview');
      assert.ok(view.state.photo.width === 400 && view.state.note === 'Fuktfläck vid fönstret', 'the original and the note');
      assert.ok(view.roomNow() && view.roomNow().name === '101 Kök', 'in the kitchen');
      await waitFor(() => desk.querySelector('.dm-center dm-select[data-photo-placed]'), 5000, 'the list Från telefonen');
      // A copy for sharing without the positions has the originals without EXIF too (their GPS would give the place away). Last,
      // since the app chooses every new dataset (LD-112).
      const shared = await datasets.importBytes(await D.require('data/share-scan').copy(imagesId, { positions: true }), { name: 'Delad kopia', quiet: true });
      try {
        const kept = await dsFiles.read(shared.id, String(row[6]), 'original');
        assert.ok(kept && kept.bytes.length > 1000 && exif.parse(kept.bytes) === null, 'the shared original without EXIF');
      } finally { await datasets.remove(shared.id, { quiet: true }).catch(() => {}); }
      return 'ok';
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      if (app) {
        if (form) { for (const r of await idb.getSetting('mobile.field.rows.' + form.id, []) || []) for (const p of r.photos || []) await idb.deleteBlob('mfield:' + p.name); await idb.setSetting('mobile.field.rows.' + form.id, []); await idb.setSetting('mobile.field.draft.' + form.id, null); }
        app.destroy();
        for (const b of await mobile.listBundles()) await mobile.removeBundle(b.id);
      }
      for (const id of [imagesId, tableId, model && model.id]) if (id) await datasets.remove(id).catch(() => {});
      history.replaceState(null, '', location.pathname + location.search);
      root.remove(); desk.remove(); sheet.remove();
    }
  }, 150000);
})();
