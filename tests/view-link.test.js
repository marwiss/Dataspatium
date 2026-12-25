// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a view of a model in a link (P-431): what data/view-link writes comes back, whatever is not a view's is left out, and in
 * Bearbeta the link copied from Sparade vyer opens the same camera, section, colours and filter; and VR glasses (viz/model-xr), offered only
 * where the browser has them. No glasses are started.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const G = '1MergeCorpusGuid000008';
  const point = (x, y, z) => ({ x, y, z });
  const VIEW = { viewpoint: { perspective_camera: { camera_view_point: point(1.25, -20, 3), camera_direction: point(0, 1, 0), field_of_view: 60 }, clipping_planes: [{ location: point(0, 0, 2.5), direction: point(0, 0, 1) }] },
    hidden: [2], colorBy: 'class', filter: { typ: 'IfcWall', search: 'Vägg å', ghost: true }, looks: { contours: true, shade: false, caps: true }, sun: { day: '2026-06-21', minutes: 600 }, apart: 1.5, only: [G], away: ['2MergeCorpusGuid000009'] };

  test('view link: a view comes back as it was, and what is no view\'s is left out (P-431)', (assert) => {
    const { encode, decode } = D.require('data/view-link'); const deep = D.require('data/deep-link');
    const s = encode(VIEW); assert.ok(/^[\w-]+$/.test(s) && s.length < 600, 'short enough for a mail and a QR code: ' + s.length);
    assert.deepEqual(decode(s), VIEW);
    const flat = decode(encode({ viewpoint: { orthogonal_camera: { camera_view_point: point(0, 0, 10), camera_direction: point(0, 0, -1), view_to_world_scale: 12.5 } } }));
    assert.equal(flat.viewpoint.orthogonal_camera.view_to_world_scale, 12.5); assert.deepEqual([flat.hidden, flat.only, flat.filter, flat.sun], [[], [], {}, null]);
    const text = (o) => D.require('platform/text').base64Of(new TextEncoder().encode(JSON.stringify(o))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    for (const bad of ['', '***', 'abc', text({}), text({ c: [1, 2, 3, 0, 0, 0, 60] }), text({ c: [1, 2, 'x', 0, 1, 0, 60] }), 'A'.repeat(7000)]) assert.equal(decode(bad), null, bad.slice(0, 20));
    const odd = decode(text({ c: [1, 2, 3, 0, 1, 0, 60], s: [[1], 'x'], h: ['1', -1, 3], b: { a: 1 }, f: { typ: 5, vaning: 'Plan 1', other: 'x' }, i: ['<b>', G], u: ['nu', 5], a: 900, l: '9' }));
    assert.deepEqual([odd.viewpoint.clipping_planes, odd.hidden, odd.colorBy, odd.filter, odd.only, odd.sun, odd.apart, odd.looks], [undefined, [3], '', { vaning: 'Plan 1' }, [G], null, 10, null]);
    const url = deep.linkOf({ id: 'x', shortName: 'huset' }, { view: VIEW, href: 'https://example.org/#/hantera' }); const parts = deep.partsOf(deep.parse(url).object);
    assert.equal(parts.ref, 'huset'); assert.deepEqual(parts.view, VIEW, 'also for a model without an IfcProject');
    assert.equal(deep.partsOf('huset?view=abc'), null, 'a damaged one is no link to a view');
  });

  test('view link: the link copied in Sparade vyer opens the same view in Bearbeta (P-431)', async (assert) => {
    const datasets = D.require('data/datasets'); let id = null; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const files = D.require('platform/files'); const copy = files.copyText; let copied = '';
    files.copyText = async (text) => { copied = await text; };
    try {
      const host = await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'ark.ifc' })], 'ark.ifc'), { format: 'model' }, null, 'Länkvyhus'); id = host.id;
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'in the store');
      shell.store.set({ selectedId: id }); shell.activate('bearbeta');
      const view = () => { const c = root.querySelector('[data-model-frame] .dm-model-host canvas'); return c ? /** @type {any} */ (c.parentElement)._dmModel : null; };
      const click = (sel) => { const b = /** @type {HTMLElement|null} */ (root.querySelector(sel + ' button')); if (!b) throw new Error('no ' + sel); b.click(); };
      const first = await waitFor(view, 30000, 'the model');
      const one = Number(Array.from(first.meshes.byElement.keys())[0]);
      first.setViewpoint({ perspective_camera: { camera_view_point: point(3, -12, 4), camera_direction: point(0, 1, -0.2), field_of_view: 50 }, clipping_planes: [{ location: point(0, 0, 1.5), direction: point(0, 0, 1) }] });
      first.select([one], { fit: false }); click('[data-model-isolate]');
      await waitFor(() => first.renderer.domElement.getAttribute('data-model-shown') === '1', 5000, 'one alone');
      const was = first.view().position;
      click('[data-model-views-toggle]'); await waitFor(() => root.querySelector('[data-model-views-link] button'), 5000, 'Sparade vyer');
      click('[data-model-views-link]'); await waitFor(() => copied, 5000, 'the link');
      const link = D.require('data/deep-link').parse(copied); const seen = D.require('data/deep-link').partsOf(link.object).view;
      assert.equal(seen.only.length, 1); assert.equal(seen.viewpoint.clipping_planes.length, 1);
      // Another view meanwhile, all shown; then the link is opened as the address would be.
      click('[data-model-isolate]'); first.setSection([]); first.standardView('top');
      await shell.openRoute(link);
      const again = await waitFor(() => { const v = view(); return v && v !== first && v.section().length === 1 && v.renderer.domElement.getAttribute('data-model-shown') === '1' ? v : null; }, 30000, 'the view of the link');
      const now = again.view().position; assert.ok(now.every((v, k) => Math.abs(v - was[k]) < 0.01), 'the same camera: ' + now + ' for ' + was);
      assert.equal(again.camera.fov, 50);
      // A view kept in the list has a link of its own, opened as the address when it is pressed on a page (P-1560).
      if (!root.querySelector('[data-model-views-name]')) click('[data-model-views-toggle]');
      again.setSection([{ location: [0, 0, 1.2], direction: [0, 0, 1] }]); // another view than the first link's: the same address opens nothing anew
      const name = await waitFor(() => root.querySelector('[data-model-views-name] input'), 5000, 'the name'); name.value = 'Från söder'; name.dispatchEvent(new Event('input', { bubbles: true }));
      click('[data-model-views-add]'); await waitFor(() => root.querySelector('[data-model-saved-view-link="Från söder"]'), 5000, 'the view saved');
      copied = ''; click('[data-model-saved-view-link="Från söder"]'); await waitFor(() => copied, 5000, 'its link');
      again.setSection([]); again.standardView('top');
      location.hash = new URL(copied).hash;
      const kept = await waitFor(() => { const v = view(); return v && v !== again && v.section().length === 1 ? v : null; }, 30000, 'the kept view, from the address');
      const there = kept.view().position; assert.ok(there.every((v, k) => Math.abs(v - was[k]) < 0.01), 'its camera: ' + there + ' for ' + was);
    } finally {
      history.replaceState(null, '', location.pathname + location.search);
      files.copyText = copy; root.remove(); D.require('viz/model-draw').clearCache();
      if (id) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);

  test('vr: offered only where the browser has glasses, and the sticks move and turn by steps (P-431)', async (assert) => {
    const xr = await D.ensure(['draw'], () => D.require('viz/model-xr'));
    try {
      assert.equal(await xr.ask(null), false, 'a browser without WebXR'); assert.equal(xr.has(), false);
      assert.equal(await xr.ask({ isSessionSupported: async () => { throw new Error('refused'); } }), false, 'a page that may not ask');
      assert.equal(await xr.ask({ isSessionSupported: async (m) => m === 'immersive-vr' }), true); assert.equal(xr.has(), true);
      const state = { held: false }; const hand = (handedness, h, v) => ({ handedness, gamepad: { axes: [0, 0, h, v] } });
      assert.deepEqual(xr.sticks([hand('left', 0.1, -1), hand('right', 0.9, 0)], state), { ahead: 1, side: 0, turn: -1 }, 'ahead and one step to the right');
      assert.equal(xr.sticks([hand('right', 0.9, 0)], state).turn, 0, 'held: no more steps');
      xr.sticks([hand('right', 0, 0)], state); assert.equal(xr.sticks([hand('right', -0.9, 0)], state).turn, 1);
      assert.deepEqual(xr.sticks([{ handedness: 'none' }, {}], state), { ahead: 0, side: 0, turn: 0 });
    } finally { await xr.ask(null); }
  });
})();
