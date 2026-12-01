// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Foto i modellen (PLAN 13, decision B-82): the field of view and the rest of EXIF read from a generated photo, the BCF camera
 * of a placement in the model's coordinates (position, direction, up and field of view), a camera looking north at the test building
 * that sees the wall in the middle of its picture, the rooms read from the file, and the placement in Kontrollera on the fixture model:
 * the storey suggested from the GPS altitude, a tap for the place with the room's name, a tap for the direction, a nudge, the forms of
 * the comparison, and the topic with two viewpoints and the photo as a document, valid against BCF 3.0, saved as a local issue whose
 * pictures the review before sharing asks about.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const exif = D.require('data/exif');
  const bcfXml = D.require('data/bcf-xml');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const camera = D.require('data/photo-camera');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
  const xyz = (p) => [p.x, p.y, p.z];
  /** A JPEG of 400 × 300 drawn here, with EXIF: a 26 mm lens (35 mm equivalent), the time, and a position at the test site. */
  async function photoFile(fields, name = 'IMG_0001.jpg', width = 400, height = 300) {
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    g.fillStyle = '#c8b9a6'; g.fillRect(0, 0, width, height); g.fillStyle = '#8a3324'; g.fillRect(width * 0.3, height * 0.2, width * 0.4, height * 0.6);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    const bytes = exif.insertApp1(new Uint8Array(await blob.arrayBuffer()), exif.buildApp1(fields));
    return new File([bytes], name, { type: 'image/jpeg' });
  }
  const FIELDS = { dateTimeOriginal: '2026-05-03T10:15:00', focalLength35: 26, focalLength: 4.25, lat: 63.825, lon: 20.26278, altitude: 16.6, make: 'Testkamera' };

  test('photo place: EXIF gives the lens, the time and the place, and the field of view follows from them', async (assert) => {
    const file = await photoFile(Object.assign({ direction: 90 }, FIELDS));
    const ex = exif.parse(new Uint8Array(await file.arrayBuffer()));
    assert.ok(ex && ex.focalLength35 === 26 && near(ex.focalLength, 4.25) && near(ex.direction, 90) && ex.directionRef === 'T', JSON.stringify(ex));
    assert.ok(ex.dateTimeOriginal === '2026-05-03 10:15:00' && near(ex.lat, 63.825, 1e-5) && near(ex.altitude, 16.6), 'time, position and altitude');
    // A 26 mm equivalent lens: about 53° high on a 4:3 picture across, about 67° on one standing up.
    const across = camera.fovOf(ex, 4000, 3000);
    assert.ok(across.from === 'f35' && near(across.fov, 2 * Math.atan(Math.hypot(36, 24) / 2 / 26 * 0.6) * 180 / Math.PI, 0.01) && near(across.fov, 53.07, 0.05), JSON.stringify(across));
    assert.ok(near(camera.fovOf(ex, 3000, 4000).fov, 67.3, 0.1), 'standing up');
    // Without the equivalent: the focal length and the sensor (5.6 × 4.2 mm, 4000 × 3000 pixels, pixels per mm).
    const sensor = camera.fovOf({ focalLength: 4.25, focalPlaneX: 4000 / 5.6, focalPlaneY: 3000 / 4.2, focalPlaneUnit: 4, pixelWidth: 4000, pixelHeight: 3000 }, 4000, 3000);
    assert.ok(sensor.from === 'sensor' && near(sensor.f35, 4.25 * Math.hypot(36, 24) / 7, 0.1), JSON.stringify(sensor));
    const none = camera.fovOf(null, 4000, 3000);
    assert.ok(none.from === 'default' && none.f35 === camera.DEFAULT_F35 && near(none.fov, across.fov, 0.01), 'a phone camera when the file says nothing');
    return 'ok';
  });

  test('photo place: the BCF camera of a placement in the model\'s coordinates, its nudges, the plan and the site', async (assert) => {
    const north = camera.cameraOf({ x: 2, y: -5, floor: 3, eye: 1.6, heading: 0, tilt: 0, fov: 50, aspect: 4 / 3 });
    assert.deepEqual(xyz(north.camera_view_point), [2, -5, 4.6], 'the point at eye height above the floor');
    assert.deepEqual(xyz(north.camera_direction), [0, 1, 0], 'north is the model\'s +Y');
    assert.deepEqual(xyz(north.camera_up_vector), [0, 0, 1], 'up without a tilt');
    assert.ok(north.field_of_view === 50 && near(north.aspect_ratio, 1.3333), 'the vertical field of view and the aspect');
    const east = camera.cameraOf({ x: 0, y: 0, floor: 0, heading: 90, tilt: 30, fov: 60, aspect: 1.5 });
    const d = xyz(east.camera_direction); const u = xyz(east.camera_up_vector);
    assert.ok(near(d[0], Math.cos(Math.PI / 6)) && near(d[1], 0) && near(d[2], 0.5) && near(east.camera_view_point.z, camera.EYE), 'east and 30° up: ' + d);
    assert.ok(near(d[0] * u[0] + d[1] * u[1] + d[2] * u[2], 0) && near(Math.hypot(...u), 1) && u[2] > 0, 'up at right angles, no roll: ' + u);
    const xml = bcfXml.viewpointXml({ guid: bcfXml.newGuid(), perspective_camera: north });
    assert.ok(/<FieldOfView>50<\/FieldOfView>/.test(xml) && /<AspectRatio>1\.333/.test(xml) && /<CameraUpVector><X>0<\/X><Y>0<\/Y><Z>1<\/Z>/.test(xml), xml);
    // Nudges: forward along the heading, to the side, and the angles within their limits.
    const p = { x: 0, y: 0, floor: 0, eye: 1.6, heading: 90, tilt: 59.5, fov: 119.5, aspect: 1 };
    assert.ok(near(camera.nudged(p, 'forward', 1).x, 0.1) && near(camera.nudged(p, 'side', 1).y, -0.1), 'forward east, right is south');
    assert.ok(camera.nudged(p, 'tilt', 1).tilt === 60 && camera.nudged(p, 'fov', 1).fov === 120 && camera.nudged(Object.assign({}, p, { heading: 359.5 }), 'heading', 1).heading === 0.5, 'limits and the wrap');
    assert.ok(camera.headingOf(1, 0) === 90 && camera.headingOf(0, -1) === 180 && camera.headingOf(-1, 0) === 270, 'headings from the plan');
    const plan = { centre: [10, 20], metresHigh: 10, width: 300, height: 200 };
    assert.deepEqual(camera.toModel(plan, 0.5, 0.5), [10, 20]);
    assert.deepEqual(camera.toModel(plan, 1, 0), [17.5, 25], 'the top right corner: east and north');
    const back = camera.toPlan(plan, 17.5, 25);
    assert.ok(near(back[0], 1) && near(back[1], 0), 'and back');
    const rooms = [{ id: 7, name: '101 Kök', z: [0, 2.5], tris: [0, 0, 4, 0, 4, 3, 0, 0, 4, 3, 0, 3] }];
    assert.ok(camera.roomAt(rooms, 1, 1).name === '101 Kök' && camera.roomAt(rooms, 5, 1) === null, 'the room a point lies in');
    assert.ok(camera.roomsOn(rooms, 0).length === 1 && camera.roomsOn(rooms, 3).length === 0, 'the rooms of a storey');
    const site = camera.siteOf("'0Dataspatium00000001',#1003,'Tomten',$,$,#1020,$,$,.ELEMENT.,(63,49,30,0),(20,15,46,0),12.,$,$");
    assert.ok(site && near(site.lat, 63.825, 1e-6) && near(site.lon, 20.262778, 1e-5) && site.elevation === 12, JSON.stringify(site));
    assert.equal(camera.siteOf("'g',#1,'Tomten',$,$,#2,$,$,.ELEMENT.,$,$,$,$,$)"), null, 'a site without a place');
    const storeys = [{ elevation: 0 }, { elevation: 3 }];
    assert.deepEqual(camera.storeyFor(storeys, { altitude: 16.6 }, site), { index: 1, from: 'gps' }, 'the GPS altitude 4.6 m above the site');
    assert.deepEqual(camera.storeyFor(storeys, { altitude: 13.4 }, site), { index: 0, from: 'gps' });
    assert.deepEqual(camera.storeyFor(storeys, {}, site), { index: 0, from: 'lowest' });
    const at = camera.pointOf(site, 63.825 + 10 / 110574, 20.262778);
    assert.ok(near(at[0], 0, 0.05) && near(at[1], 10, 0.05), 'ten metres north of the site: ' + at);
    return 'ok';
  });

  test('photo place: a camera at a point looking north sees the first wall in the middle of its picture, and the rooms are read from the file', async (assert) => {
    const draw = D.require('viz/model-draw');
    const model = await importer.run(fixtures.ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, 'Fotohuset kamera');
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute; left:-10000px; top:0; width:800px; height:600px;';
    document.body.appendChild(host);
    let hd = null;
    try {
      const engine = (await datasets.ensureOpen(model.id)).engine;
      const wall = Number((await engine.exec("select id from data where namn = 'Vägg 1.1'"))[0].values[0][0]);
      hd = await draw.render(host, { datasetId: model.id }, { pixelRatio: 1 });
      // Five metres south of the wall (x -2..2, y -0.1..0.1, 2.5 m high), at eye height, looking north.
      assert.ok(hd.setViewpoint({ perspective_camera: camera.cameraOf({ x: 0, y: -5, floor: 0, heading: 0, fov: 50, aspect: 800 / 600 }) }), 'the viewpoint is taken');
      hd.redraw();
      assert.equal(hd.pickAt(400, 300), wall, 'the wall in the middle');
      // The view's camera is the BCF camera: its position and direction in the model's coordinates.
      const pos = hd.toIfc(hd.camera.position.toArray());
      assert.ok(near(pos[0], 0) && near(pos[1], -5) && near(pos[2], 1.6) && near(hd.camera.fov, 50), 'the camera where the placement put it: ' + pos);
      // Turned east from the same place, the wall is not in the middle any more.
      hd.setViewpoint({ perspective_camera: camera.cameraOf({ x: 0, y: -5, floor: 0, heading: 90, fov: 50, aspect: 800 / 600 }) });
      hd.redraw();
      assert.ok(hd.pickAt(400, 300) !== wall, 'looking east');
      const rooms = await D.require('engines/ifc').spaces((await D.require('data/model').original(model.id)).bytes);
      assert.equal(rooms.length, 2, 'a room per storey');
      const low = rooms.find((r) => r.z[0] < 1);
      assert.ok(low && near(low.z[0], 0, 0.01) && near(low.z[1], 2.5, 0.01), 'the room of the first storey, 2.5 m high: ' + (low && low.z));
      assert.ok(camera.roomAt([low], 0, 2) && !camera.roomAt([low], 0, -1) && !camera.roomAt([low], 2.5, 2), 'the room is 4 × 3 m north of the first wall');
      return 'ok';
    } finally { if (hd) hd.destroy(); host.remove(); await datasets.remove(model.id); }
  }, 60000);

  test('photo place: in Kontrollera a photo is placed on the plan, aimed, nudged, compared and saved as a local BCF issue with two viewpoints and the photo as a document', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:1000px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    let model = null; let issue = null;
    const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();
    try {
      model = await importer.run(fixtures.ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, 'Fotohuset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === model.id), 5000, 'model in store');
      shell.store.set({ selectedId: model.id });
      shell.activate('kontrollera');
      const card = await waitFor(() => root.querySelector('.dm-center [data-kontrollera-model] [data-card="photo"]'), 8000, 'the card');
      assert.ok(card.textContent.includes(t('photo.title')), 'the card Foto i modellen');
      press(card.querySelector('[data-photo-open]'));
      const view = await waitFor(() => shell.modes.get('kontrollera').photo, 3000, 'the placement');
      assert.ok(root.querySelector('.dm-center [data-photo-place]') && root.querySelector('.dm-center [data-photo-pick]'), 'the placement in the work area');
      assert.ok(root.querySelector('.dm-right').textContent.includes(t('photo.inspector.hint')), 'the inspector waits for a photo');
      // The photo: its lens from EXIF, and the storey from its altitude (16.6 m: 3 m above the site's 12 m, plus the eye).
      await view.usePhoto(await photoFile(FIELDS));
      const chosen = await waitFor(() => root.querySelector('.dm-center [data-photo-chosen]'), 5000, 'the photo');
      assert.ok(chosen.getAttribute('data-photo-lens') === 'f35' && chosen.textContent.includes('26') && chosen.textContent.includes('2026-05-03'), chosen.textContent);
      assert.equal(view.state.storey, 1, 'Plan 2 suggested');
      assert.ok(root.querySelector('[data-photo-storey-from="gps"]'), 'and why');
      // Plan 1 instead, chosen in the list: its plan with the kitchen.
      const storeySel = /** @type {any} */ (root.querySelector('.dm-center dm-select[data-photo-storey]'));
      storeySel.value = '0'; storeySel.control.dispatchEvent(new Event('change', { bubbles: true }));
      const plan = await waitFor(() => (view.state.storey === 0 && view.state.plan ? root.querySelector('.dm-center [data-photo-plan]') : null), 15000, 'the plan of Plan 1');
      assert.ok(plan.querySelector('img') && plan.querySelector('img').getAttribute('src').startsWith('data:image/png'), 'the plan as a picture');
      assert.ok(Array.from(plan.querySelectorAll('text')).some((x) => x.textContent === '101 Kök'), 'the room with its number and name');
      // A tap in the kitchen sets the place; the next tap, south of it at the wall, the direction.
      const img = /** @type {HTMLImageElement} */ (plan.querySelector('img'));
      await waitFor(() => img.complete && img.getBoundingClientRect().width > 10, 5000, 'the plan drawn');
      const tap = (x, y) => {
        const uv = camera.toPlan(view.state.plan, x, y); const b = plan.getBoundingClientRect();
        plan.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: b.left + uv[0] * b.width, clientY: b.top + uv[1] * b.height, pointerId: 1 }));
        plan.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
      };
      tap(0, 2);
      const room = root.querySelector('.dm-center [data-photo-room]');
      assert.equal(room.getAttribute('data-photo-room'), '101 Kök', 'the room confirms the place: ' + room.textContent);
      assert.ok(near(view.state.cam.x, 0, 0.1) && near(view.state.cam.y, 2, 0.1) && view.state.tool === 'aim', 'placed, and the next tap aims');
      tap(view.state.cam.x, view.state.cam.y - 2);
      assert.ok(near(view.state.cam.heading, 180, 0.5), 'looking south: ' + view.state.cam.heading);
      assert.ok(root.querySelector('.dm-center [data-photo-value="heading"]').textContent.includes('180'), 'the slider follows');
      press(root.querySelector('.dm-center [data-photo-nudge="heading:1"]'));
      assert.ok(near(view.state.cam.heading, 181, 0.5), 'nudged a degree to the right');
      press(root.querySelector('.dm-center [data-photo-nudge="heading:-1"]'));
      const cam = view.cameraNow();
      assert.ok(near(cam.camera_view_point.z, 1.6) && near(cam.camera_direction.y, -1) && near(cam.field_of_view, 53.07, 0.05) && near(cam.aspect_ratio, 4 / 3), JSON.stringify(cam));
      assert.ok(root.querySelector('.dm-right [data-photo-inspector]').textContent.includes('101 Kök'), 'the inspector shows the camera and the room');
      // The live 3D view from the camera, and the three forms.
      await waitFor(() => view.view, 15000, 'the model from the camera');
      const board = root.querySelector('.dm-center [data-photo-compare]');
      assert.equal(board.getAttribute('data-form'), 'side', 'side by side first');
      const form = /** @type {any} */ (root.querySelector('.dm-center dm-select[data-photo-form]'));
      form.value = 'overlay'; form.control.dispatchEvent(new Event('change', { bubbles: true }));
      assert.ok(board.getAttribute('data-form') === 'overlay' && !root.querySelector('.dm-center [data-photo-opacity]').parentElement.hidden, 'over the photo, with the slider');
      const looking = view.view.toIfc(view.view.camera.position.toArray());
      assert.ok(near(looking[0], cam.camera_view_point.x, 0.01) && near(looking[1], cam.camera_view_point.y, 0.01) && near(looking[2], 1.6, 0.01), 'the 3D view stands at the camera: ' + looking);
      // The topic: two viewpoints with the same camera, the photo and the model as their snapshots, the photo as a document without EXIF.
      const made = await view.bcfFile();
      const read = await bcfXml.read(new Uint8Array(await made.blob.arrayBuffer()));
      assert.equal(read.topics.length, 1);
      const topic = read.topics[0];
      assert.ok(topic.title === t('photo.topic.title', { name: 'IMG_0001.jpg' }) && topic.description.includes('101 Kök') && topic.description.includes('Plan 1'), topic.description);
      assert.equal(read.viewpoints.length, 2, 'two viewpoints');
      for (const vp of read.viewpoints) {
        const pc = vp.perspective_camera;
        assert.ok(near(pc.camera_view_point.z, 1.6) && near(pc.camera_direction.y, -1) && near(pc.field_of_view, cam.field_of_view, 0.01) && near(pc.aspect_ratio, 4 / 3), JSON.stringify(pc));
      }
      assert.equal(read.snapshots.length, 2, 'the photo and the model as snapshots');
      const sizes = await Promise.all(read.snapshots.map(async (sn) => { const b = await createImageBitmap(new Blob([sn.bytes], { type: sn.type })); const out = [b.width, b.height]; b.close(); return out; }));
      assert.ok(sizes[0][0] === 1200 && sizes[0][1] === 900 && sizes[1][0] === 1200 && sizes[1][1] === 900, 'both at the photo\'s aspect: ' + JSON.stringify(sizes));
      assert.equal(read.documents.length, 1, 'the photo as a document');
      const doc = read.documents[0];
      assert.ok(doc.filename === 'IMG_0001.jpg' && doc.bytes && doc.bytes.length > 1000 && exif.parse(doc.bytes) === null, 'in full, without EXIF');
      assert.ok((topic.document_references || []).some((r) => r.document_guid === doc.guid), 'referenced from the topic');
      const errors = await D.require('tests/bcf-schema-check').checkBlob(made.blob, '3.0');
      if (errors) assert.deepEqual(errors, [], 'valid BCF 3.0: ' + errors.slice(0, 3).join(' | '));
      // Spara som ärende: a local issue, whose pictures the review asks about before anything leaves.
      const saveBtn = root.querySelector('.dm-center [data-photo-save]');
      assert.ok(saveBtn && !saveBtn.querySelector('button').disabled, 'the button is on: ' + (saveBtn && saveBtn.outerHTML.slice(0, 200)) + ' busy=' + view.state.busy);
      const logged = [];
      const realLog = shell.log.bind(shell);
      shell.log = (m, k) => { logged.push(String(m)); return realLog(m, k); };
      press(saveBtn);
      await waitFor(() => root.querySelector('.dm-center [data-photo-saved]') || (logged.length ? logged.join(' | ') : null), 20000, 'the issue saved');
      shell.log = realLog;
      assert.ok(root.querySelector('.dm-center [data-photo-saved]'), 'saved: ' + logged.join(' | '));
      await wait(300);
      assert.ok(shell.store.get().selectedId === model.id && shell.modes.get('kontrollera').photo === view && root.querySelector('.dm-center [data-photo-saved]'), 'the placement stays open on the model');
      issue = await datasets.get(root.querySelector('.dm-center [data-photo-saved]').getAttribute('data-photo-saved'));
      assert.ok(issue && issue.source.format === 'bcf' && issue.source.bcf.pictures === 3 && issue.rowCount === 1, JSON.stringify(issue && issue.source));
      const found = await D.require('data/share-scan').inspect(issue.id);
      assert.ok(found.parts.some((p) => p.id === 'pictures' && p.count === 3 && p.choices.includes('remove')), 'the review offers to keep or remove the pictures: ' + JSON.stringify(found.parts.map((p) => p.id)));
      press(root.querySelector('.dm-center [data-photo-back]'));
      await waitFor(() => root.querySelector('.dm-center [data-kontrollera-model]'), 5000, 'back to the checks');
      return 'ok';
    } finally {
      for (const m of [issue, model]) if (m) await datasets.remove(m.id).catch(() => {});
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }, 120000);

  test('photo place: an image collection read from files keeps its originals when asked, and a GPS position goes into a model\'s UTM grid', async (assert) => {
    const dsFiles = D.require('data/dataset-files');
    const geo = D.require('data/geo');
    const file = await photoFile(FIELDS, 'original.jpg', 2400, 1800);
    const kept = await importer.runFiles([file], { format: 'images', originals: true }, 'Med original');
    const plain = await importer.runFiles([await photoFile(FIELDS, 'utan.jpg', 2400, 1800)], { format: 'images' }, 'Utan original');
    try {
      const original = await dsFiles.read(kept.id, 'original.jpg', 'original');
      const bytes = new Uint8Array(await file.arrayBuffer());
      assert.ok(original && original.bytes.length === bytes.length && original.bytes.every((b, i) => b === bytes[i]), 'the file as it came');
      assert.equal(exif.parse(original.bytes).focalLength35, 26, 'its lens with it');
      assert.equal((await datasets.ensureOpen(kept.id)).meta.images.originals, 1);
      assert.equal(await dsFiles.read(plain.id, 'utan.jpg', 'original'), null, 'none unless asked');
      // A model in ETRS89 / UTM 33N (Norway, Denmark): the photo's place in its grid.
      const p = geo.fromWgs84(FIELDS.lon, FIELDS.lat, 'EPSG:25833');
      const back = geo.toWgs84({ type: 'Point', coordinates: p }, 'EPSG:25833').coordinates;
      assert.ok(Math.abs(back[0] - FIELDS.lon) < 1e-8 && Math.abs(back[1] - FIELDS.lat) < 1e-8, 'there and back: ' + p);
    } finally {
      for (const m of [kept, plain]) await datasets.remove(m.id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('photo place: a picture of an image collection is chosen in the lists, with its lens from the kept file and its time and place', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:1000px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    let model = null; let album = null;
    try {
      // A small JPEG keeps its own bytes as the collection's preview, EXIF and all (io/importers/images).
      album = await importer.runFiles([await photoFile(FIELDS, 'hall.jpg')], { format: 'images' }, 'Fotoalbum');
      model = await importer.run(fixtures.ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, 'Fotohuset album');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === model.id) && shell.store.get().datasets.some((d) => d.id === album.id), 5000, 'both in store');
      shell.store.set({ selectedId: model.id });
      shell.activate('kontrollera');
      const card = await waitFor(() => root.querySelector('.dm-center [data-card="photo"]'), 8000, 'the card');
      /** @type {HTMLElement} */ (card.querySelector('[data-photo-open] button')).click();
      const view = await waitFor(() => shell.modes.get('kontrollera').photo, 3000, 'the placement');
      const which = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-center dm-select[data-photo-collection]'), 3000, 'the collections'));
      assert.ok(which.options.some((o) => o.value === album.id), 'the collection is offered');
      which.value = album.id; which.control.dispatchEvent(new Event('change', { bubbles: true }));
      // The view may draw again while the collection is read: the select is looked up anew in each wait.
      const picture = /** @type {any} */ (await waitFor(() => { const el = /** @type {any} */ (root.querySelector('.dm-center dm-select[data-photo-picture]')); return el && el.options.some((o) => o.value === 'hall.jpg') ? el : null; }, 30000, 'its pictures'));
      picture.value = 'hall.jpg'; picture.control.dispatchEvent(new Event('change', { bubbles: true }));
      const chosen = await waitFor(() => root.querySelector('.dm-center [data-photo-chosen="hall.jpg"]'), 10000, 'the picture chosen');
      assert.equal(chosen.getAttribute('data-photo-lens'), 'f35', 'the lens from the kept EXIF');
      assert.ok(view.state.photo.from === 'dataset' && view.state.photo.exif.dateTimeOriginal === '2026-05-03 10:15:00' && near(view.state.photo.exif.altitude, 16.6), 'time and altitude');
      await waitFor(() => view.state.plan, 15000, 'the plan');
      assert.equal(view.state.storey, 1, 'the storey from the altitude');
      return 'ok';
    } finally {
      for (const m of [album, model]) if (m) await datasets.remove(m.id).catch(() => {});
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }, 90000);
})();
