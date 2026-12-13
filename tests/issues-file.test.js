// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for issues from a selection in a BCF file of one's own (IB-04): one issue for the marked elements with the view, or one per
 * element with a camera on it and a picture, without any server.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test, assert } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;

  test('issues file: the marked elements become BCF issues without a server, one for all or one each', async () => {
    const datasets = D.require('data/datasets');
    const bcfXml = D.require('data/bcf-xml');
    const fixtures = D.require('tests/fixtures/ifc');
    const overlays = D.require('ui/overlays');
    const basic = D.require('ui/basic');
    const panels = await D.ensure(['families'], () => D.require('ui/bearbeta/model-issues'));
    const model = await D.require('io/import').run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Urvalshuset');
    const opened = await datasets.ensureOpen(model.id);
    const res = await opened.engine.exec("select id, guid, typ, namn from data where lower(typ) like '%wall%' order by id");
    const walls = res[0].values.map((r) => ({ id: Number(r[0]), guid: String(r[1]), typ: String(r[2]), namn: String(r[3] || '') }));
    assert.ok(walls.length >= 2, 'two walls in the fixture');
    const marked = walls.slice(0, 2).map((w) => w.id);
    const downloads = [];
    const toasts = [];
    const ctx = { ui: { button: basic.button, toast: { show: (text, o) => toasts.push([text, o && o.kind]) }, dialog: overlays.dialog }, shell: { log() {} },
      services: { files: { download: (blob, name) => downloads.push(name), safeName: (n, e) => `${n}.${e}` } } };
    const shots = [];
    // A 1 × 1 PNG stands in for the pictures drawn off screen.
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    let chosen = marked;
    const panel = panels.create(ctx, model, {
      select() {}, marked: () => chosen,
      view: () => ({ position: [10, 10, 10], target: [0, 0, 0], up: [0, 1, 0], fov: 50, aspect: 1.5 }),
      png: () => PNG,
      bounds: (ids) => (ids[0] === marked[0] ? { min: [0, 0, 0], max: [4, 0.2, 3] } : null),
      pictures: async (list) => { shots.push(list); return list.map(() => PNG); },
    });
    try {
      // Nothing marked: a word, no file.
      chosen = [];
      assert.equal(await panel.fileTopics({ title: 'X' }), null);
      assert.equal(toasts.pop()[0], t('issues.file.none'));
      chosen = marked;
      // One issue for both, with the view's picture and both walls as the selection.
      const one = await panel.fileTopics({ title: 'Kontrollera väggarna', description: 'Brandklass saknas', fields: { topic_status: 'Öppen', stage: 'Bygghandling' } });
      assert.ok(one, panel.state.error);
      const read1 = await bcfXml.read(new Uint8Array(await one.arrayBuffer()));
      assert.equal(read1.topics.length, 1);
      assert.equal(read1.topics[0].title, 'Kontrollera väggarna');
      assert.equal(read1.topics[0].description, 'Brandklass saknas');
      assert.equal(read1.topics[0].topic_status, 'Öppen');
      assert.equal(read1.topics[0].stage, 'Bygghandling');
      assert.deepEqual(read1.components.map((c) => c.ifc_guid).sort(), walls.slice(0, 2).map((w) => w.guid).sort(), 'both walls selected');
      assert.equal(read1.snapshots.length, 1, 'the view\'s picture');
      assert.equal(downloads.pop(), `${t('issues.title')} Urvalshuset.bcfzip`);
      // One issue per wall: the title followed by the wall, a camera on the first (its box) and the view's camera on the second.
      const each = await panel.fileTopics({ title: 'Brandklass', each: true });
      const read2 = await bcfXml.read(new Uint8Array(await each.arrayBuffer()));
      assert.equal(read2.topics.length, 2);
      const what = (w) => [w.typ, w.namn].filter(Boolean).join(' ');
      assert.deepEqual(read2.topics.map((x) => x.title).sort(), walls.slice(0, 2).map((w) => `Brandklass: ${what(w)}`).sort());
      assert.equal(read2.topics[0].topic_type, 'Issue', 'the default type');
      assert.equal(read2.components.length, 2, 'one wall in each');
      assert.equal(read2.snapshots.length, 2, 'a picture of each wall');
      assert.equal(shots.length, 1);
      assert.deepEqual(shots[0].map((x) => x.selected), [[marked[0]], [marked[1]]], 'each picture marks its wall');
      const vp = read2.viewpoints.find((v) => v.topic_guid === read2.topics.find((x) => x.title.endsWith(what(walls[0]))).guid) || read2.viewpoints[0];
      const box = bcfXml.cameraOfBox({ min: [0, 0, 0], max: [4, 0.2, 3] });
      assert.ok(vp && vp.perspective_camera && Math.abs(vp.perspective_camera.camera_view_point.x - box.camera_view_point.x) < 1e-6, 'the camera frames the first wall');
      // Too many at once is refused with a word.
      chosen = Array.from({ length: 501 }, (_, i) => i + 1);
      assert.equal(await panel.fileTopics({ title: 'X', each: true }), null);
      assert.equal(toasts.pop()[0], t('issues.file.many', { n: '500' }));
    } finally {
      panel.destroy();
      await datasets.remove(model.id).catch(() => {});
    }
    return 'ok';
  }, 60000);
})();
