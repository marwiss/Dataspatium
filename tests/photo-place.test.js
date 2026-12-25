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
      const card = await D.require('tests/open-check').open(root, 'photo');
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
      // Where each value comes from now (G512).
      const facts = () => root.querySelector('.dm-right [data-photo-inspector]').textContent; assert.ok(facts().includes(t('photo.from.hand')) && facts().includes(t('photo.from.plan')) && facts().includes(t('photo.lens.short.f35', { f35: '26' })), facts());
      view.state.from.place = view.state.from.heading = view.state.from.fov = 'solved'; view.set({ tilt: view.state.cam.tilt }); assert.equal(facts().split(t('photo.from.solved')).length, 4, 'the field of view too: ' + facts());
      view.set({ x: view.state.cam.x, heading: view.state.cam.heading, fov: view.state.cam.fov }); assert.ok(!facts().includes(t('photo.from.solved')) && facts().split(t('photo.from.hand')).length === 4, facts()); view.state.from.place = view.state.from.heading = 'plan'; view.state.from.fov = '';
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
      // Skapa ärende på servern (P-221): after the review the topic with both views, the photo and the model's file; a break is mended.
      assert.ok(!root.querySelector('.dm-center [data-photo-send]'), 'not for a model that came from a file');
      const review = await D.ensure(['share'], () => D.require('ui/share/review'));
      const realIssue = review.issue; const asked = []; const went = []; let broken = true;
      const opencdeStub = { signedIn: () => true, extensions: async () => ({ topic_type: ['Issue', 'Inspection'] }), viewpointFor: (_c, v) => v, modelFile: async () => ({ filename: 'hus.ifc' }),
        createTopic: async (_c, project, body) => { went.push(['topic', project, body]); return { guid: 't-1' }; },
        createViewpoint: async (_c, _p, topicGuid, v) => { if (broken && went.length === 2) { broken = false; throw new Error('avbrott'); } went.push(['view', topicGuid, v]); },
        attachDocument: async (_c, _p, _g, file) => { went.push(['document', file.name, new Uint8Array(await file.arrayBuffer())]); return {}; },
        linkTopic: async (_c, _p, topicOf, _e, file) => { went.push(['file', topicOf.guid, file.filename]); } };
      view.state.server = { cde: { projectId: 'p-1' }, project: 'Skolan', connector: { id: 'c-1', name: 'Servern' }, opencde: opencdeStub };
      try {
        review.issue = async () => null;
        assert.equal(await view.sendIssue(), null);
        assert.equal(went.length, 0, 'cancelled in the review: nothing goes');
        review.issue = async (_ctx, info) => { asked.push(info); return { texts: info.texts, snapshot: true, photo: true }; };
        await view.sendIssue().then(() => assert.ok(false, 'the break is told'), (err) => assert.equal(err.message, 'avbrott'));
        assert.ok(root.querySelector('.dm-center [data-photo-send]').textContent.includes(t('photo.send.rest')), 'the rest can be sent');
        const drafts = D.require('api/issue-drafts'); const waits = (await drafts.list()).filter((d) => d.connectorId === 'c-1');
        assert.ok(waits.length === 1 && waits[0].topic.guid === 't-1' && waits[0].viewpoints.length === 1 && waits[0].doc, 'the rest is kept in the browser, for Ärenden too, should the page be closed (P-1928)');
        await view.sendIssue(); assert.equal((await drafts.list()).filter((d) => d.connectorId === 'c-1').length, 0, 'and gone when all has arrived');
        assert.ok(went[0][2].guid && went[1][2].guid && went[1][2].guid !== went[2][2].guid, 'each with its guid from the start');
        assert.deepEqual(went.map((x) => x[0]), ['topic', 'view', 'view', 'document', 'file'], 'each once');
        assert.ok(asked.length === 1 && asked[0].photo && asked[0].snapshot && asked[0].project === 'Skolan', 'the review once, naming both pictures');
        assert.deepEqual([went[0][1], went[0][2].topic_type, went[0][2].title], ['p-1', 'Inspection', t('photo.topic.title', { name: 'IMG_0001.jpg' })]);
        assert.ok(went[1][2].snapshot.snapshot_type === 'jpg' && near(went[1][2].perspective_camera.camera_view_point.z, 1.6) && went[2][2].snapshot.snapshot_data !== went[1][2].snapshot.snapshot_data, 'the photo and the model from the same camera');
        assert.equal(exif.parse(went[3][2]), null, 'the document without EXIF');
        assert.equal(root.querySelector('.dm-center [data-photo-sent]').getAttribute('data-photo-sent'), 't-1');
        // The photo left out in the review goes neither as a view nor as a document.
        went.length = 0; review.issue = async (_ctx, info) => ({ texts: info.texts, snapshot: true, photo: false });
        await view.sendIssue();
        assert.deepEqual(went.map((x) => x[0]), ['topic', 'view', 'file'], 'only the model\'s view');
      } finally { review.issue = realIssue; }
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

  test('photo place: an issue whose answers were lost is found by its guids, and one the server refuses is not kept (P-1928)', async (assert) => {
    const drafts = D.require('api/issue-drafts'); const calls = []; const here = async (id) => (await drafts.list()).some((d) => d.id === id); let uploads = 0; let refuse = 0;
    const conflict = () => Promise.reject(Object.assign(new Error('there already'), { status: 409 }));
    const opencdeOf = { createTopic: (_c, _p, body) => { calls.push('topic'); return refuse ? Promise.reject(Object.assign(new Error('refused'), { status: refuse })) : body.title === 'ny' ? conflict() : Promise.resolve({ guid: body.guid }); },
      oneTopic: async (_c, _p, guid) => { calls.push('found'); return { guid, title: 'ny' }; }, createViewpoint: () => { calls.push('view'); return conflict(); },
      attachDocument: async (_c, _p, _g, _f, _t, _e, before) => { if (!before.guid) { uploads++; await before.uploaded('d-1'); throw new Error('avbrott'); } calls.push('reference ' + before.guid); return {}; }, modelFile: async () => null, linkTopic: async () => null };
    const server = { opencde: opencdeOf, connector: { id: 'c-2', name: 'Servern' }, ext: {} };
    const draft = drafts.make({ connectorId: 'c-2', projectId: 'p-1', body: { title: 'ny' }, viewpoints: [{}], doc: { bytes: new Uint8Array([1]), name: 'a.jpg', type: 'image/jpeg', text: 'a' } });
    await drafts.send(server, draft).then(() => assert.ok(false, 'the break is told'), (err) => assert.equal(err.message, 'avbrott'));
    assert.ok(drafts.waits(draft) && await here(draft.id), 'it waits');
    // Another page takes up the copy in the browser, as Ärenden does.
    const copy = Object.assign({ kept: true }, (await drafts.list()).find((d) => d.id === draft.id)); const topic = await drafts.send(server, copy);
    assert.deepEqual([topic.guid, uploads, calls], [draft.body.guid, 1, ['topic', 'found', 'view', 'reference d-1']], 'each thing once');
    assert.ok(!(await here(draft.id)), 'done'); assert.equal((await drafts.send(server, draft)).guid, topic.guid); assert.equal(calls.length, 4, 'the first page finds it done and sends nothing');
    refuse = 400; const no = drafts.make({ connectorId: 'c-2', projectId: 'p-1', body: { title: 'x' }, viewpoints: [] });
    await drafts.send(server, no).then(() => assert.ok(false), () => {}); assert.ok(!drafts.waits(no) && !(await here(no.id)), 'refused whole: nothing to go on with');
    return 'ok';
  });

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
      const images = D.require('io/importers/images'); const row = (await images.preview(file)).dataRows[0]; const bare = row.slice(); bare[6] = null; const small = bare.slice(); small[3] = 1200; small[4] = 900;
      assert.deepEqual([images.isScan(row, 1e6), images.isScan(bare, 1e6), images.isScan(small, 1e6), images.isScan(bare, 1e9)], [false, true, false, false], 'a large picture by no camera is a scan, whose original is kept to begin with (P-1312)');
      // A model in ETRS89 / UTM 33N (Norway, Denmark): the photo's place in its grid.
      const p = geo.fromWgs84(FIELDS.lon, FIELDS.lat, 'EPSG:25833');
      const back = geo.toWgs84({ type: 'Point', coordinates: p }, 'EPSG:25833').coordinates;
      assert.ok(Math.abs(back[0] - FIELDS.lon) < 1e-8 && Math.abs(back[1] - FIELDS.lat) < 1e-8, 'there and back: ' + p);
    } finally {
      for (const m of [kept, plain]) await datasets.remove(m.id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('inspection photos: a drone\'s and a phone\'s photos become issues with their cameras in the model, reduced and without metadata, and what is missing is said (P-231)', async (assert) => {
    const inspection = D.require('data/inspection-photos');
    const site = { lat: 59, lon: 18, elevation: 20 }; const model = { site, north: camera.MODEL_NORTH, project: null };
    const at = (exifOf, drone, options = { height: 'gps' }) => inspection.placeOf({ exif: exifOf, drone, width: 400, height: 300 }, model, /** @type {any} */ (options));
    const north100 = 59 + 100 / 110574;
    const p = at({ lat: north100, lon: 18, altitude: 50, direction: 180, focalLength35: 24 }, {}).place;
    assert.ok(near(p.x, 0, 0.02) && near(p.y, 100, 0.02) && near(p.eye, 30) && p.heading === 180 && p.tilt === 0, JSON.stringify(p));
    const d = at({ lat: north100, lon: 18, altitude: 50 }, { yaw: -90, pitch: -45, relative: 12 }, { height: 'takeoff', ground: 1.5 }).place;
    assert.ok(near(d.eye, 13.5) && d.heading === 270 && d.tilt === -45, 'the drone\'s own: ' + JSON.stringify(d));
    const look = camera.cameraOf(at({ lat: 59, lon: 18, altitude: 60 }, { yaw: null, pitch: -90 }).place);
    assert.ok(near(look.camera_direction.z, -1, 1e-3) && near(look.camera_up_vector.y, 1, 1e-3), 'straight down, north up');
    assert.deepEqual([at({ altitude: 1 }, {}), at({ lat: 59, lon: 18, altitude: 5 }, {}), at({ lat: 59, lon: 18, direction: 1 }, {})].map((x) => x.why), ['position', 'direction', 'height']);
    const written = inspection.placeOf({ exif: { lat: 59, lon: 18, direction: 1 }, drone: {}, width: 4, height: 3, z: 4.2 }, model, { height: 'gps' });
    assert.ok(written.place && near(written.place.eye, 4.2), 'a height written by hand (K27): ' + JSON.stringify(written));
    assert.equal(inspection.placeOf({ exif: { lat: 59, lon: 18 }, width: 4, height: 3 }, { site: null, north: camera.MODEL_NORTH, project: null }, { height: 'gps' }).why, 'model');
    const xmp = new TextEncoder().encode('<rdf:Description drone-dji:GimbalYawDegree="+12.5" drone-dji:GimbalPitchDegree="-30.0"><drone-dji:RelativeAltitude>+25.10</drone-dji:RelativeAltitude>');
    assert.deepEqual(inspection.droneOf(xmp), { yaw: 12.5, pitch: -30, relative: 25.1 });

    // In a model with a map conversion a compass bearing is turned from true north to the map's.
    const tilted = (lat, lon) => [1000 * (lat - 59) * Math.sin(0.05) + lon * 0, 1000 * (lat - 59) * Math.cos(0.05)];
    const mapped = inspection.placeOf({ exif: { lat: 59, lon: 18, altitude: 5, direction: 10 }, width: 4, height: 3 }, { site: null, north: { from: 'map', rotation: 0, eastings: 0, northings: 0, height: 0, scale: 1 }, project: tilted }, { height: 'gps' });
    assert.ok(near(mapped.place.heading, 10 + 0.05 * 180 / Math.PI, 0.02), JSON.stringify(mapped));

    // A direction from magnetic north is turned to true north: by the model, whose values NOAA publishes, by the person's own or not at all.
    const magnetic = D.require('data/magnetic');
    for (const [year, km, lat, lon, d] of [[2025, 28, 89, -121, -99.77], [2025, 54, 82, 87, 54.89], [2025, 65, 43, 93, 0.5], [2025, 51, -33, 109, -5.49], [2025, 39, -59, -8, -15.75], [2025.5, 6, -36, -137, 20.28], [2025.5, 63, 26, 81, 0.51]]) {
      const got = magnetic.declinationAt(lat, lon, year, km); assert.ok(near(got.declination, d, 0.0051) && !got.outside, `${lat} ${lon}: ${got.declination}`);
    }
    const compass = { lat: north100, lon: 18, altitude: 50, direction: 180, directionRef: 'M', dateTimeOriginal: '2026-05-03 10:15:00' };
    const turned = at(compass, {}); assert.ok(turned.magnetic.by === 'model' && turned.magnetic.declination > 7 && turned.magnetic.declination < 8.5 && near(turned.place.heading, 180 + turned.magnetic.declination, 0.01), JSON.stringify(turned));
    assert.ok(at(Object.assign({}, compass, { dateTimeOriginal: '2023-05-03 10:15:00' }), {}).magnetic.outside, 'a day the model does not hold for is said');
    assert.equal(at(compass, {}, { height: 'gps', magnetic: { by: 'own', own: -4 } }).place.heading, 176); assert.equal(at(compass, {}, { height: 'gps', magnetic: { by: 'none' } }).place.heading, 180);
    assert.ok(at(compass, { yaw: 10, pitch: 0, relative: 1 }).magnetic === null && at(Object.assign({}, compass, { directionRef: 'T' }), {}).place.heading === 180, 'a drone\'s own and one from true north are left as they are');

    const ui = D.require('ui/kinds/inspection-photos'); const made = [];
    const house = await importer.run(fixtures.ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, 'Inspektionshuset'); made.push(house.id);
    const box = ui.body({ shell: { log: () => {} }, ui: { toast: { show: () => {} } } }, house);
    document.body.appendChild(box.el);
    // A model that cannot be opened is said in the dialog, and photos can be added again.
    const lost = ui.body({ shell: { log: () => {} }, ui: { toast: { show: () => {} } } }, Object.assign({}, house, { id: 'finns-inte' }));
    await lost.add([await photoFile(FIELDS, 'x.jpg')]); assert.ok(lost.state.busy === '' && lost.state.errors.length === 1 && lost.el.querySelector('[role="alert"]').textContent.includes(lost.state.errors[0]), 'what went wrong is shown'); lost.destroy();
    try {
      box.state.model = model;
      await box.add([await photoFile(Object.assign({}, FIELDS, { lat: north100, lon: 18, altitude: 60, direction: 180, directionRef: 'M' }), 'dron1.jpg', 2400, 1800), await photoFile({ dateTimeOriginal: '2026-05-03T10:15:00' }, 'utan.jpg'),
        await photoFile(Object.assign({}, FIELDS, { lat: 59 + 6 / 110574, lon: 18 + 1 / (111320 * Math.cos(59 * Math.PI / 180)), altitude: 21.3, direction: 180 }), 'vagg.jpg')]);
      assert.deepEqual(Array.from(box.el.querySelectorAll('[data-inspection-photo]')).map((x) => x.getAttribute('data-inspection-why')), ['', 'position', ''], 'each photo with its state');
      const north = /** @type {any} */ (box.el.querySelector('[data-inspection-north]')); const said = () => Array.from(box.el.querySelectorAll('[data-inspection-magnetic]')).map((x) => x.getAttribute('data-inspection-magnetic') + (x.textContent.includes('WMM2025') ? '+' : ''));
      assert.ok(north && north.options.length === 3 && said().join() === 'model+', 'the compass is told for the one photo that has it: ' + said().join());
      const first = await D.require('data/bcf-xml').read(new Uint8Array(await (await ui.bcfOf(house, box.list().filter((x) => x.photo.name === 'dron1.jpg'))).arrayBuffer()));
      assert.ok(first.topics[0].description.includes('WMM2025'), first.topics[0].description);
      north.value = 'none'; north.control.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => !box.state.busy && said().join() === 'none', 5000, 'not corrected');
      // The third stands six metres north of the first wall, looking at it; the first looks over the house.
      const wall = box.state.photos[2].element;
      assert.ok(box.state.photos[0].element === null && wall && /^IfcWall/i.test(wall.typ) && /^Vägg 1\.1$/.test(wall.name), JSON.stringify(wall));
      const type = (key, value) => { const el = /** @type {any} */ (box.el.querySelectorAll('[data-inspection-photo="vagg.jpg"] [data-inspection-' + key + ']')[0]); el.value = value; el.dispatchEvent(new Event(key === 'condition' || key === 'priority' ? 'change' : 'input')); };
      type('title', 'Spricka i putsen'); type('action', 'Laga'); type('condition', 'poor'); type('priority', 'high');
      assert.equal(box.unsaved(), 1, 'notes that nothing keeps yet');
      const answer = async (n) => { const asked = Promise.resolve(ui.leave(box)); const dlg = await waitFor(() => document.querySelector('dialog[open]'), 3000, 'the question'); const b = dlg.querySelectorAll('.dm-dialog-actions dm-button')[n]; (b.querySelector('button') || b).click(); return asked; };
      assert.deepEqual([await answer(0), await answer(1)], [false, true], 'closing asks first');
      box.state.only = true;
      const table = await box.findings(); assert.ok(table, box.state.errors.join()); made.push(table.id);
      assert.ok(box.unsaved() === 0 && ui.leave(box) === true, 'what is kept is not asked about');
      const turned = /** @type {any} */ (box.el.querySelector('[data-inspection-photo="vagg.jpg"] [data-inspection-element]')); turned.checked = false; turned.dispatchEvent(new Event('change'));
      assert.deepEqual([box.state.table, box.unsaved(), box.el.querySelector('[data-inspection-table]').hasAttribute('disabled')], [null, 1, false], 'an element turned down makes the table old');
      turned.checked = true; turned.dispatchEvent(new Event('change'));
      const findings = D.require('docgen/findings'); const meta = await datasets.get(table.id);
      assert.ok(findings.isFindings(meta) && meta.rowCount === 1 && meta.source.from === house.id, 'only the photo that something is written about');
      const doc = await findings.context(table.id, {}, '');
      assert.deepEqual([doc.fynd[0].titel, doc.fynd[0].skick_kod, doc.fynd[0].prioritet_kod, doc.fynd[0].ar, doc.fynd[0].element_namn, doc.fynd[0].vaning !== '', doc.fynd[0].bild !== ''], ['Spricka i putsen', 'poor', 'high', '2027', 'Vägg 1.1', true, true], 'the report has the finding with its photo');
      const kept = await D.require('data/dataset-files').read(table.id, 'vagg.jpg'); assert.equal(exif.parse(kept.bytes), null, 'the kept picture without EXIF');
      const steps = await findings.conditionSteps(table.id, house.id);
      assert.deepEqual(steps, { steps: [{ tool: 'set_properties', args: { ids: [wall.id], pset: 'Pset_Condition', properties: [{ name: 'AssessmentDate', value: '2026-05-03' }, { name: 'AssessmentCondition', value: 'poor' }, { name: 'AssessmentDescription', value: 'Spricka i putsen' }] } }], missing: 0 });
      const one = await D.require('data/bcf-xml').read(new Uint8Array(await (await ui.bcfOf(house, box.list().filter((x) => x.photo.name === 'vagg.jpg'))).arrayBuffer()));
      assert.ok(one.topics[0].title === 'Spricka i putsen' && one.topics[0].priority === 'High' && one.viewpoints[0].components.selection[0].ifc_guid === wall.guid, JSON.stringify(one.viewpoints[0].components));
      box.state.photos[2].keep = false;
      const none = await D.require('data/bcf-xml').read(new Uint8Array(await (await ui.bcfOf(house, box.list().filter((x) => x.photo.name === 'vagg.jpg'))).arrayBuffer()));
      assert.ok(!((none.viewpoints[0].components || {}).selection || []).length, 'an element turned down is not pointed at');
      box.state.only = false; box.state.photos.splice(1, 2);
      const list = box.list().filter((x) => x.place);
      const read = await D.require('data/bcf-xml').read(new Uint8Array(await (await ui.bcfOf(house, list)).arrayBuffer()));
      const cam = read.viewpoints[0].perspective_camera;
      assert.ok(near(cam.camera_view_point.y, 100, 0.05) && near(cam.camera_direction.y, -1, 1e-3), 'the camera in the file: ' + JSON.stringify(cam));
      assert.equal(exif.parse(read.snapshots[0].bytes), null, 'the picture without EXIF');
      const saved = await box.make(); assert.ok(saved, box.state.errors.join()); made.push(saved.id);
      assert.equal((await datasets.get(saved.id)).rowCount, 1, 'an issue for the photo with a place');
      // A phone's photo with a position and no height: the height is written, and the photo can become an issue (K27).
      await box.add([await photoFile({ lat: north100, lon: 18, direction: 180, dateTimeOriginal: '2026-05-03T10:15:00' }, 'telefon.jpg')]);
      const row = () => box.el.querySelector('[data-inspection-photo="telefon.jpg"]'); const field = () => /** @type {any} */ (row().querySelector('[data-inspection-own]'));
      assert.ok(row().getAttribute('data-inspection-why') === 'height' && field() && !box.el.querySelector('[data-inspection-photo="dron1.jpg"] [data-inspection-own]'), row().textContent);
      field().value = '1.6'; field().dispatchEvent(new Event('change'));
      await waitFor(() => !box.state.busy && row().getAttribute('data-inspection-why') === '', 10000, 'the photo placed');
      assert.ok(near(box.list().find((x) => x.photo.name === 'telefon.jpg').place.eye, 1.6) && Number(field().value) === 1.6, 'and it can be written anew');
    } finally { box.destroy(); box.el.remove(); for (const id of made) await datasets.remove(id); }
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
      const card = await D.require('tests/open-check').open(root, 'photo');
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

  test('photo place: a photo of the front is taken from outside the building: the plan is zoomed out and moved, and the camera put there with a tap (J165)', async (assert) => {
    // The window over the plan: 18 × 12 m around (5, 5), drawn 900 × 600.
    const win = D.require('ui/kinds/photo-window'); const drawn = { centre: [5, 5], metresHigh: 12, width: 900, height: 600 };
    const out = win.zoomed(drawn, null, 1 / 2); assert.deepEqual([out.centre, out.metresHigh, win.scaleOf(drawn, out)], [[5, 5], 24, 2], 'twice the ground');
    const still = [11, 8]; const before = camera.toPlan(win.of(drawn, out), still[0], still[1]); const after = camera.toPlan(win.of(drawn, win.zoomed(drawn, out, 1.5, still)), still[0], still[1]);
    assert.ok(near(before[0], after[0], 1e-6) && near(before[1], after[1], 1e-6), 'the point under the pointer stays: ' + [before, after]);
    assert.deepEqual(win.moved(drawn, null, 10, -4).centre, [15, 1], 'moved by metres');
    assert.equal(win.reaching(drawn, null, 5, 9), null, 'a camera on the plan changes nothing'); const far = win.of(drawn, win.reaching(drawn, null, 5, -40)); const seen = camera.toPlan(far, 5, -40); const corner = camera.toPlan(far, 14, 11);
    assert.ok([...seen, ...corner].every((v) => v > 0 && v < 1), 'both the camera and the plan are shown: ' + JSON.stringify([far, seen, corner]));
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:1000px;'; document.body.appendChild(root);
    let view = null; let model = null;
    try {
      const shell = await D.require('app').start(root);
      model = await importer.run(fixtures.ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, 'Fasadhuset');
      const host = document.createElement('div'); host.style.width = '900px'; root.appendChild(host); const facts = document.createElement('div'); root.appendChild(facts);
      view = D.require('ui/kinds/photo-place').create(shell.ctx, model, { inspect: (el) => { facts.replaceChildren(el); } }); host.appendChild(view.el);
      // A photo whose file says nothing of its lens.
      await view.usePhoto(await photoFile({ dateTimeOriginal: '2026-05-03T10:15:00' })); const q = (s) => /** @type {any} */ (host.querySelector(s)); const press = (s) => { const b = q(s); (b.querySelector('button') || b).click(); };
      const plan = await waitFor(() => q('[data-photo-plan]'), 20000, 'the plan'); await waitFor(() => plan.getBoundingClientRect().width > 10, 5000, 'its size'); plan.setPointerCapture = () => {};
      const st = view.state; const box = st.storeys[st.storey].box; const mid = (box.min[0] + box.max[0]) / 2; const front = box.min[1] - 12;
      const at = (x, y) => { const uv = camera.toPlan(win.of(st.plan, st.win), x, y); const b = plan.getBoundingClientRect(); return { bubbles: true, cancelable: true, clientX: b.left + uv[0] * b.width, clientY: b.top + uv[1] * b.height, pointerId: 1 }; };
      // Every step is tried and all that is wrong told at once, with what was seen then.
      const wrong = /** @type {string[]} */ ([]); const cut = () => q('[data-photo-eye-cut]').hidden;
      const check = (ok, what) => { if (!ok) wrong.push(`${what} ${JSON.stringify({ win: st.win, plan: { centre: st.plan.centre, metresHigh: st.plan.metresHigh, size: [st.plan.width, st.plan.height] }, cam: st.cam, img: plan.querySelector('img').style.cssText, eyeCutHidden: cut(), box, front })}`); };
      check(camera.toPlan(st.plan, mid, front)[1] > 1, 'twelve metres in front of the building is not on the plan as it is drawn first');
      // The test house is four metres wide, so its plan shows less than two metres of depth: some presses more than for a real house.
      for (let i = 0; i < 10 && camera.toPlan(win.of(st.plan, st.win), mid, front)[1] > 0.9; i++) press('[data-photo-zoom="out"]');
      check(camera.toPlan(win.of(st.plan, st.win), mid, front)[1] < 1, 'but zoomed out it is'); const wide = plan.querySelector('img').style.width; check(parseFloat(wide) < 25, 'the building drawn smaller: ' + wide);
      plan.dispatchEvent(new PointerEvent('pointerdown', at(mid, front))); plan.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
      check(near(st.cam.x, mid, 0.2) && near(st.cam.y, front, 0.2), 'the camera stands in front of the building: ' + JSON.stringify([st.cam.x, st.cam.y, mid, front]));
      check(q('[data-photo-room]').textContent === t('photo.room.outside', { distance: D.require('ui/i18n').formatNumber(box.min[1] - st.cam.y, { maximumFractionDigits: 1 }) }), 'how far: ' + q('[data-photo-room]').textContent);
      // The plan moved by the hand: what was taken hold of follows the pointer, and the camera stands where it stood.
      press('[data-photo-tool="place"]'); const tip = () => plan.getAttribute('title') || plan.getAttribute('data-tip'); check(tip() === t('photo.plan.hint'), 'the plan says to tap where the photo was taken: ' + tip());
      press('[data-photo-tool="pan"]'); check(tip() === t('photo.tool.pan.hint'), 'and to drag when it is to be moved (G819): ' + tip()); const cam = [st.cam.x, st.cam.y]; const from = at(mid, front); const to = at(mid, front + 5); const was = win.of(st.plan, st.win).centre[1];
      plan.dispatchEvent(new PointerEvent('pointerdown', from)); plan.dispatchEvent(new PointerEvent('pointermove', to)); plan.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
      check(near(st.win.centre[1], was - 5, 0.2) && st.cam.x === cam[0] && st.cam.y === cam[1], 'moved five metres: ' + st.win.centre + ' from ' + was);
      press('[data-photo-zoom="whole"]'); check(st.win === null && parseFloat(plan.querySelector('img').style.width) === 100, 'the whole plan again');
      press('[data-photo-nudge="forward:1"]'); const now = camera.toPlan(win.of(st.plan, st.win), st.cam.x, st.cam.y); check(now.every((v) => v > 0 && v < 1), 'a camera moved outside the plan shown is brought into sight: ' + now);
      // The eye height: 16 m is kept, and one out of reach is told of.
      const eye = q('[data-photo-eye]'); const write = (v) => { eye.value = v; eye.dispatchEvent(new Event('change')); };
      write('16'); check(st.cam.eye === 16 && q('[data-photo-eye-cut]').hidden, 'sixteen metres: ' + st.cam.eye); write('9000'); check(st.cam.eye === camera.LIMITS.eyeMax && !q('[data-photo-eye-cut]').hidden, 'changed, and said so'); write('1.6'); check(q('[data-photo-eye-cut]').hidden, 'and taken away');
      // The field of view is assumed until the person has set it.
      const assumed = t('photo.lens.short.default', { f35: '26' }); check(facts.textContent.includes(assumed), `"${assumed}" in "${facts.textContent}"`);
      const slider = q('[data-photo-slider="fov"]'); slider.value = '40'; slider.dispatchEvent(new Event('input')); check(!facts.textContent.includes(assumed) && facts.textContent.includes(`40° (${t('photo.from.hand')})`), 'no longer assumed: ' + facts.textContent);
      check(Array.from(host.querySelectorAll('[data-photo-step="plan"] dm-button button')).filter((b) => !b.getAttribute('data-tip') && !(b.closest('dm-button') || b).getAttribute('data-tip')).length === 0, 'every button has a tip');
      assert.equal(wrong.length, 0, wrong.join(' || '));
      return 'ok';
    } finally { if (view && view.destroy) view.destroy(); if (model) await datasets.remove(model.id).catch(() => {}); root.remove(); }
  }, 90000);

  test('photo place: a GPS position outside the building places the camera on a model on the map, with its uncertainty; the plan is drawn anew sharp, two fingers zoom it, and the eye may lie below the floor (P-2099)', async (assert) => {
    const win = D.require('ui/kinds/photo-window'); const geo = D.require('data/geo');
    const drawn = { centre: [5, 5], metresHigh: 12, width: 900, height: 600 }; const near2 = win.zoomed(drawn, null, 4);
    assert.ok(win.coarse(drawn, near2, drawn) && !win.coarse(drawn, near2, /** @type {any} */ (near2)) && win.fills(drawn, near2, drawn) && !win.fills(drawn, null, /** @type {any} */ (near2)), 'a quarter of the plan is coarse, and what is drawn of it is not the whole');
    const img = /** @type {any} */ ({ style: {} }); win.lay(drawn, near2, /** @type {any} */ (near2), img); assert.deepEqual([parseFloat(img.style.left), parseFloat(img.style.width)], [0, 100], 'the part drawn anew fills the window');
    // The house's origin at E 674000, N 6580000; the photo is taken 30 m south of it.
    const E = 674000; const N = 6580000; const ends = 'ENDSEC;\nEND-ISO-10303-21;';
    const text = fixtures.ifcText({ walls: 2, spaces: true }).replace(ends, `#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,${E}.,${N}.,12.,1.,0.,1.);\n${ends}`); assert.ok(text.includes('IFCMAPCONVERSION'), 'the map conversion in the file');
    const taken = (/** @type {number} */ n, more = {}) => { const [lon, lat] = geo.swerefToWgs84(E, N + n); return Object.assign({ dateTimeOriginal: '2026-05-03T10:15:00', lat, lon }, more); };
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:1000px;'; document.body.appendChild(root); let view = /** @type {any} */ (null); const made = [];
    try {
      const shell = await D.require('app').start(root); const model = await importer.run(new File([text], 'karthuset.ifc'), { format: 'model' }, null, 'Karthuset'); made.push(model.id);
      const host = document.createElement('div'); host.style.width = '900px'; root.appendChild(host); view = D.require('ui/kinds/photo-place').create(shell.ctx, model, {}); host.appendChild(view.el);
      const st = view.state; const q = (/** @type {string} */ s) => /** @type {any} */ (host.querySelector(s)); const press = (/** @type {string} */ s) => { const b = q(s); (b.querySelector('button') || b).click(); }; const said = () => q('[data-photo-gps]').textContent;
      const wrong = /** @type {string[]} */ ([]); const check = (/** @type {any} */ ok, /** @type {string} */ what) => { if (!ok) wrong.push(`${what} ${JSON.stringify({ win: st.win, sharp: st.sharp && { centre: st.sharp.centre, metresHigh: st.sharp.metresHigh }, gps: st.gps, cam: st.cam, from: st.from, placed: st.placed, said: q('[data-photo-gps]') && said() })}`); };
      const words = (/** @type {string} */ k, /** @type {any} */ o) => t('photo.gps.' + k, o); const shown = () => camera.toPlan(win.of(st.plan, st.win), st.cam.x, st.cam.y).every((/** @type {number} */ v) => v > 0 && v < 1);
      await view.usePhoto(await photoFile(taken(-30, { accuracy: 8 }))); await waitFor(() => q('[data-photo-plan]'), 20000, 'the plan');
      check(near(st.cam.x, 0, 0.1) && near(st.cam.y, -30, 0.1) && st.from.place === 'gps' && !st.placed, 'placed thirty metres south'); check(shown(), 'and the plan shows it'); check(said() === words('told', { error: '8' }), 'with the file\'s own uncertainty'); check(q('[data-photo-gps-error="8"]'), 'drawn as a circle');
      // Without a direction of its own the photo is turned towards the building, which is said to be a guess (P-2113); one the photo says, or the person gives, is not.
      const middle = () => { const b = st.storeys[st.storey].box; return [0, 1].map((i) => (b.min[i] + b.max[i]) / 2); }; const towards = () => camera.headingOf(middle()[0] - st.cam.x, middle()[1] - st.cam.y); const guess = q('[data-photo-heading-guess]');
      check(st.from.heading === 'guess' && near(st.cam.heading, towards(), 0.01) && !guess.hidden && guess.textContent === t('photo.heading.guess'), 'turned towards the building, as a guess');
      view.placeAt(40, 5); check(st.from.heading === 'guess' && near(st.cam.heading, towards(), 0.01) && st.cam.heading > 180, 'and still when it is put on another side'); view.aimAt(40, 25); check(st.from.heading === 'plan' && st.cam.heading === 0 && guess.hidden, 'no guess once it is aimed');
      await view.usePhoto(await photoFile(taken(-30, { accuracy: 8, direction: 90, directionRef: 'T' }))); check(st.from.heading === 'exif' && near(st.cam.heading, 90, 5) && q('[data-photo-heading-guess]').hidden, 'nor with a direction in the file');
      await view.usePhoto(await photoFile(taken(-30, { accuracy: 8 })));
      await view.setStorey(1); check(near(st.cam.y, -30, 0.1) && st.from.place === 'gps', 'another storey does not move it');
      view.placeAt(3, -20); await view.setStorey(0); check(st.cam.x === 3 && st.cam.y === -20 && said() === '' && !q('[data-photo-gps-error]'), 'nor is one the person has put moved');
      await view.usePhoto(await photoFile(taken(-30))); check(near(st.cam.y, -30, 0.1) && said() === words('untold', { error: '5' }), 'a file without an uncertainty');
      await view.usePhoto(await photoFile(taken(-3000))); check(st.from.place === '' && Math.abs(st.cam.y) < 20 && said().includes(words('far', { distance: '\u0000' }).split('\u0000')[1]), 'too far away is not used, and said');
      await view.usePhoto(await photoFile({ dateTimeOriginal: '2026-05-03T10:15:00' })); check(st.gps === null && said() === '' && st.from.heading === '' && st.cam.heading === 0, 'nothing said without a position, and no direction left from the photo before');
      // Drawn anew when zoomed in and at rest; the plan's own picture again when more is shown.
      const plan = q('[data-photo-plan]'); plan.setPointerCapture = () => {}; await waitFor(() => plan.getBoundingClientRect().width > 10, 5000, 'its size'); const sharp = q('[data-photo-sharp]'); check(sharp.hidden, 'not at first');
      press('[data-photo-zoom="in"]'); press('[data-photo-zoom="in"]'); await waitFor(() => !sharp.hidden, 20000, 'the part drawn anew').catch((err) => check(false, String(err)));
      check(win.fills(st.plan, st.win, st.sharp) && st.sharp.metresHigh < st.win.metresHigh * 1.06 + 0.11 && parseFloat(sharp.style.width) >= 100 && q('[data-photo-plan] img').hidden, 'the part shown with a narrow edge: ' + sharp.style.cssText);
      press('[data-photo-zoom="whole"]'); check(sharp.hidden && !q('[data-photo-plan] img').hidden, 'the whole plan again');
      // Two fingers: what the first did is taken back, the plan follows them, and the finger left behind does nothing.
      press('[data-photo-tool="place"]'); const b = plan.getBoundingClientRect(); const cam = JSON.stringify(st.cam); const finger = (/** @type {string} */ type, /** @type {number} */ id, /** @type {number} */ u, /** @type {number} */ v) => plan.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', clientX: b.left + u * b.width, clientY: b.top + v * b.height }));
      finger('pointerdown', 11, 0.4, 0.5); check(JSON.stringify(st.cam) !== cam, 'one finger places'); finger('pointerdown', 12, 0.6, 0.5); check(JSON.stringify(st.cam) === cam && st.tool === 'place' && !st.placed, 'two do not');
      const high = st.plan.metresHigh; const under = camera.toModel(st.plan, 0.5, 0.5); finger('pointermove', 11, 0.45, 0.6); finger('pointermove', 12, 0.55, 0.6);
      const mid = camera.toPlan(win.of(st.plan, st.win), under[0], under[1]); check(near(st.win.metresHigh, high * 2, high * 0.1) && near(mid[0], 0.5, 0.02) && near(mid[1], 0.6, 0.02), 'half as far apart shows twice as much, and the ground follows: ' + mid);
      finger('pointerup', 12, 0.55, 0.6); const kept = JSON.stringify(st.win); finger('pointermove', 11, 0.2, 0.2); finger('pointerup', 11, 0.2, 0.2); check(JSON.stringify(st.win) === kept && JSON.stringify(st.cam) === cam, 'the last finger does nothing');
      finger('pointerdown', 13, 0.5, 0.6); finger('pointerup', 13, 0.5, 0.6); check(st.placed && near(st.cam.x, under[0], 0.2), 'and the next tap places again');
      // Lower ground than the floor.
      const eye = q('[data-photo-eye]'); eye.value = '-1.2'; eye.dispatchEvent(new Event('change')); check(st.cam.eye === -1.2 && q('[data-photo-eye-cut]').hidden && near(view.cameraNow().camera_view_point.z, st.cam.floor - 1.2), 'below the floor'); check(eye.textContent.includes(t('photo.eye.help')), 'and the field says so');
      assert.equal(wrong.length, 0, wrong.join(' || '));
      return 'ok';
    } finally { if (view) view.destroy(); for (const id of made) await datasets.remove(id).catch(() => {}); root.remove(); }
  }, 120000);
})();
