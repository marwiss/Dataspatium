// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of linked models (G8, data/model-links and viz/model-draw setLinks): the links kept in the model dataset as a viewing aid
 * (without a new version), the model itself and repeats left out; the other models of the workspace offered; a link gone said to be
 * missing; the linked model drawn grey where its coordinates put it in the model's, under the section, and cleared; and Länkade
 * modeller in Bearbeta's group Data, which saves the choice and draws the model again with it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const linksMod = () => D.ensure(['draw'], () => D.require('data/model-links'));
  /** Two models of the test house, the host and the one linked. */
  async function twoModels(made) {
    const fixtures = D.require('tests/fixtures/ifc');
    const imports = D.require('io/import');
    const host = await imports.run(new File([fixtures.ifcText({ walls: 2, name: 'ark.ifc' })], 'ark.ifc'), { format: 'model' }, null, 'Länkhus A');
    made.push(host.id);
    const link = await imports.run(new File([fixtures.ifcText({ walls: 3, name: 'k.ifc' })], 'k.ifc'), { format: 'model' }, null, 'Länkhus K');
    made.push(link.id);
    return { host, link };
  }
  /** The meshes of the linked models in a 3D view (drawn with renderOrder 4). */
  const linkMeshes = (hd) => { const out = []; hd.scene.traverse((o) => { if (o.isMesh && o.renderOrder === 4) out.push(o); }); return out; };

  test('linked models: kept as a viewing aid in the model dataset, the other models offered, a link gone said to be missing (G8)', async (assert) => {
    const datasets = D.require('data/datasets');
    const made = [];
    try {
      const links = await linksMod();
      const { host, link } = await twoModels(made);
      const all = await datasets.list('all');
      assert.deepEqual(links.candidates(all, host.id).map((d) => d.id).filter((id) => made.includes(id)), [link.id], 'the other model offered, not the model itself');
      assert.deepEqual(await links.read(host.id), [], 'no links at first');
      const before = (await datasets.get(host.id)).updatedAt;
      const kept = await links.write(host.id, [link.id, host.id, link.id, 'borta']);
      assert.deepEqual(kept, [link.id, 'borta'], 'the model itself and repeats left out');
      assert.deepEqual(await links.read(host.id), [link.id, 'borta'], 'read back');
      assert.equal((await datasets.get(host.id)).updatedAt, before, 'kept without a new version, so the model is not drawn again');
      const got = await links.linksOf(host.id);
      assert.deepEqual([got.links.map((l) => l.name), got.missing], [['Länkhus K'], ['borta']], 'the link drawn, the one gone missing');
      assert.ok(got.links[0].meshes.batches.length > 0, 'the linked model\'s meshes from its IFC file');
      assert.ok((await links.meshesOf(link.id)) === got.links[0].meshes, 'kept while its version holds');
    } finally {
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('linked models: drawn grey where their coordinates put them in the model\'s, under the section, not picked, and cleared (G8)', async (assert) => {
    const datasets = D.require('data/datasets');
    const draw = D.require('viz/model-draw');
    const made = [];
    const host = document.createElement('div');
    host.className = 'dm-model-host';
    host.style.cssText = 'position:fixed; left:0; top:0; width:800px; height:500px; z-index:9000;';
    document.body.appendChild(host);
    let hd = null;
    try {
      const links = await linksMod();
      const models = await twoModels(made);
      hd = await draw.render(host, { datasetId: models.host.id }, { navigation: true, label: 'test' });
      const canvas = hd.renderer.domElement;
      const lm = await links.meshesOf(models.link.id);
      // The link's own coordination moved 5 m along the view's X: it is undone, then the host's applied.
      const own = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, 0, 1];
      assert.equal(hd.setLinks([{ meshes: Object.assign({}, lm, { coordination: own }) }]), 1, 'one model drawn');
      assert.equal(canvas.getAttribute('data-model-links'), '1', 'marked on the canvas');
      const meshes = linkMeshes(hd);
      assert.ok(meshes.length > 0, 'its meshes in the scene');
      const H = hd.meshes.coordination && hd.meshes.coordination.length === 16 ? hd.meshes.coordination : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      const want = [H[12] - 5 * H[0], H[13] - 5 * H[1], H[14] - 5 * H[2]];
      const e = meshes[0].matrix.elements;
      assert.ok([12, 13, 14].every((k, i) => Math.abs(e[k] - want[i]) < 1e-6), 'placed by the host\'s coordination after the link\'s own is undone: ' + [e[12], e[13], e[14]].join(' '));
      const m = meshes[0].material;
      assert.deepEqual([m.transparent, m.depthWrite, m.opacity], [true, false, 0.35], 'see-through');
      const b = hd.boundsIfc(null);
      hd.setSection([{ location: [0, 0, (b.min[2] + b.max[2]) / 2], direction: [0, 0, 1] }]);
      assert.equal((m.clippingPlanes || []).length, 1, 'cut by the section as the model is');
      // A click in the middle of the view picks the model's element or nothing, never the link: the link is not in the pick scene.
      const picked = hd.pickAt(400, 250);
      assert.ok(picked === null || hd.meshes.stats.has(picked), 'not picked: ' + picked);
      assert.equal(hd.setLinks([]), 0, 'cleared');
      assert.deepEqual([linkMeshes(hd).length, canvas.hasAttribute('data-model-links')], [0, false], 'nothing left');
    } finally {
      if (hd) hd.destroy();
      host.remove();
      draw.clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 90000);

  test('model draw: another version\'s elements drawn in by colour (Jämför versioner\'s changes), cut by the section and cleared', async (assert) => {
    const datasets = D.require('data/datasets');
    const draw = D.require('viz/model-draw');
    const made = [];
    const host = document.createElement('div');
    host.className = 'dm-model-host';
    host.style.cssText = 'position:fixed; left:0; top:0; width:800px; height:500px; z-index:9000;';
    document.body.appendChild(host);
    let hd = null;
    try {
      const models = await twoModels(made);
      hd = await draw.render(host, { datasetId: models.host.id }, { navigation: true, label: 'test' });
      const canvas = hd.renderer.domElement;
      const other = await draw.meshesOf(models.link.id);
      const ids = Array.from(other.byElement.keys()).slice(0, 2);
      assert.equal(hd.setOverlay([{ meshes: other, color: '#2e7d32', ids }, { meshes: other, color: '#c62828', ids: [-1] }]), 2, 'two elements drawn; an id the model lacks is not');
      assert.equal(canvas.getAttribute('data-model-overlay'), '2');
      const drawn = []; hd.scene.traverse((o) => { if (o.isMesh && o.renderOrder === 3) drawn.push(o); });
      assert.ok(drawn.length > 0 && drawn.every((o) => o.geometry.index.count > 0), 'their triangles only');
      const m = drawn[0].material;
      assert.ok(m.color.g > m.color.r && m.color.g > m.color.b, 'in its colour (green): #' + m.color.getHexString());
      const b = hd.boundsIfc(null);
      hd.setSection([{ location: [0, 0, (b.min[2] + b.max[2]) / 2], direction: [0, 0, 1] }]);
      assert.equal((m.clippingPlanes || []).length, 1, 'cut by the section');
      const picked = hd.pickAt(400, 250);
      assert.ok(picked === null || hd.meshes.stats.has(picked), 'not picked: ' + picked);
      assert.equal(hd.setOverlay(null), 0, 'cleared');
      const left = []; hd.scene.traverse((o) => { if (o.isMesh && o.renderOrder === 3) left.push(o); });
      assert.deepEqual([left.length, canvas.hasAttribute('data-model-overlay')], [0, false], 'nothing left');
    } finally {
      if (hd) hd.destroy();
      host.remove();
      draw.clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 90000);

  test('linked models: Länkade modeller in Bearbeta saves the choice and draws the linked model beside this one (G8)', async (assert) => {
    const datasets = D.require('data/datasets');
    const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const { host, link } = await twoModels(made);
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'both in the store');
      shell.store.set({ selectedId: host.id });
      shell.activate('rita');
      // The canvas goes on from one drawing of a model to the next (viz/model-handed): it is the drawing itself that is new.
      const drawing = () => { const box = /** @type {any} */ (root.querySelector('[data-model-frame] .dm-model-host:not(.dm-model-plan)')); return (box && box.querySelector('canvas') && box._dmModel) || null; }; const first = await waitFor(drawing, 30000, 'the 3D view');
      const btn = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('[data-model-group-items="data"] [data-model-links] button'), 5000, 'Länkade modeller in Data'));
      btn.click();
      const box = /** @type {HTMLInputElement} */ (await waitFor(() => document.querySelector(`dialog[open] [data-model-links-item="${link.id}"] input`), 5000, 'the other model offered'));
      assert.ok(!document.querySelector(`dialog[open] [data-model-links-item="${host.id}"]`), 'not the model itself');
      box.click();
      /** @type {HTMLElement} */ (document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="primary"] button')).click();
      // The link is drawn as part of the model (federation, B-199): the view is drawn again with it.
      await waitFor(() => { const c = root.querySelector('[data-model-frame] .dm-model-host canvas'); return c && drawing() && drawing() !== first && c.getAttribute('data-model-links') === '1'; }, 30000, 'the linked model drawn');
      assert.deepEqual(await D.require('data/model-links').read(host.id), [link.id], 'kept in the model');
      // The linked file in the trash: the view says it is not drawn, and the link is let go from there (G485).
      await shell.activate('hantera'); await datasets.trash([link.id]); shell.store.set({ selectedId: host.id }); await shell.activate('rita');
      const drop = await waitFor(() => Array.from(document.querySelectorAll('.dm-toast button')).find((b) => (b.textContent || '').trim() === D.t('model.links.drop', { n: 1 })), 60000, 'the word on the link');
      const told = /** @type {HTMLElement} */ (drop.closest('.dm-toast')); assert.ok(told.textContent.includes('Länkhus K'), told.textContent);
      // Said once for the same files: opened again, the model says nothing more about it (P-2884).
      told.remove(); const before = drawing(); await shell.activate('hantera'); await shell.activate('rita'); await waitFor(() => drawing() && drawing() !== before, 60000, 'opened again'); await new Promise((r) => setTimeout(r, 1000));
      assert.ok(!Array.from(document.querySelectorAll('.dm-toast')).some((x) => (x.textContent || '').includes('Länkhus K')), 'not said again'); /** @type {HTMLElement} */ (drop).click();
      await waitFor(async () => !(await D.require('data/model-links').read(host.id)).length, 10000, 'the link gone');
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);

  test('linked models: Öppna tillsammans in the dataset tree links the checked models to the one chosen, keeps those it had, and draws them at once where it is open (P-1139)', async (assert) => {
    const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
    const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const store = shell.store;
      const { host, link } = await twoModels(made);
      const links = await linksMod(); const batch = D.require('ui/batch-actions');
      await waitFor(() => made.every((id) => store.get().datasets.some((d) => d.id === id)), 5000, 'both in the store');
      const models = store.get().datasets.filter((d) => made.includes(d.id));
      assert.ok((await batch.abilities(models)).some((a) => a.id === 'model'), "among Hantera's actions for the checked");
      store.set({ selectedId: host.id, selectedIds: [] });
      await shell.activate('rita');
      // The canvas goes on from one drawing of a model to the next (viz/model-handed): it is the drawing itself that is new.
      const drawing = () => { const box = /** @type {any} */ (root.querySelector('[data-model-frame] .dm-model-host:not(.dm-model-plan)')); return (box && box.querySelector('canvas') && box._dmModel) || null; }; const first = await waitFor(drawing, 30000, 'the 3D view');
      const box = (id) => /** @type {HTMLElement} */ (root.querySelector(`.dm-left [data-tree-row][data-id="${id}"] input[type="checkbox"]`));
      const button = () => /** @type {HTMLButtonElement|null} */ (root.querySelector('.dm-left [data-selection-tool="model"] button'));
      box(link.id).click();
      await waitFor(() => root.querySelector('.dm-left [data-selection-tool="more"]'), 3000, 'the row for the checked');
      assert.ok(!button(), 'one model alone is not opened together');
      box(host.id).click();
      (await waitFor(button, 3000, 'Öppna tillsammans')).click();
      const sel = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open] [data-together-host]'), 5000, 'the model the others are shown in'));
      assert.equal(sel.value, host.id, 'the open one is suggested');
      /** @type {HTMLElement} */ (document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="primary"] button')).click();
      await waitFor(() => { const c = root.querySelector('[data-model-frame] .dm-model-host canvas'); return c && drawing() && drawing() !== first && c.getAttribute('data-model-links') === '1'; }, 30000, 'drawn together in the view that was open');
      assert.deepEqual(await links.read(host.id), [link.id]);
      assert.deepEqual(store.get().selectedIds, [], 'the choice is used');
      // More are added beside those there are, and none is dropped to make room.
      const many = Array.from({ length: links.MOST - 1 }, (_, i) => 'gone-' + i);
      assert.deepEqual((await links.add(host.id, many)).links, [link.id].concat(many), 'those it had are kept');
      assert.deepEqual(await links.add(host.id, ['one-more']), { links: null, had: links.MOST }, 'no room');
      assert.equal((await links.read(host.id)).length, links.MOST, 'and nothing written');
      // Too many at once: the button says so.
      const lots = Array.from({ length: links.MOST + 2 }, (_, i) => Object.assign({}, models[0], { id: 'm' + i }));
      const ctx = { store: { get: () => ({ datasets: lots }) }, ui: shell.ctx.ui };
      const el = /** @type {any} */ (batch.togetherButton(ctx, lots.map((d) => d.id)));
      assert.ok(el.hasAttribute('disabled') && el.getAttribute('title') === t('datasets.batch.model.many', { n: links.MOST + 1 }), 'the most that can be opened together');
      assert.equal(batch.togetherButton({ store: { get: () => ({ datasets: [lots[0], { id: 'x', kind: 'table' }] }) }, ui: shell.ctx.ui }, ['m0', 'x']), null, 'a table among them: no such button');
    } finally {
      for (const d of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (d).close();
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);

  test('linked models: a point cloud lies where the model\'s map conversion puts it, is shown, chosen and hidden with the model (P-353)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      const links = await linksMod(); const draw = D.require('viz/model-draw'); const fed = D.require('data/federation');
      const mesh = await D.ensure(['families'], () => D.require('data/mesh-model'));
      const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'karta.ifc' });
      const context = /(#\d+)\s*=\s*IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(text)[1]; const end = text.lastIndexOf('ENDSEC;');
      const placed = `${text.slice(0, end)}#90001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#90002=IFCMAPCONVERSION(${context},#90001,674000.,6580000.,20.,1.,0.,0.001);\n${text.slice(end)}`;
      const host = await D.require('io/import').run(new File([placed], 'karta.ifc'), { format: 'model' }, null, 'Kartvilla');
      made.push(host.id);
      // Three points a metre apart, from two metres east and north of the model's origin and one above it.
      const cloud = await mesh.create({ name: 'Inmätt moln', format: 'las', schema: 'LAS 1.2', fileName: 'moln.las', parts: [], up: 'z', origin: [674000, 6580000, 0],
        glb: mesh.pointsGlb([{ id: 3, guid: '2', cls: 'Mark', positions: new Float32Array([2, 21, -2, 3, 21, -2, 2, 22, -3]), colors: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]) }]),
        rows: [mesh.row({ id: 3, guid: '2', typ: 'Mark', namn: 'Mark', kategori: 'punktklass' })], facts: { points: 3, crs: 'EPSG:3006' }, importOptions: { crs: 'EPSG:3006' } });
      made.push(cloud.id);
      assert.ok(links.candidates(await datasets.list('all'), host.id).some((d) => d.id === cloud.id), 'offered as a link');
      await links.write(host.id, [cloud.id]);
      const files = await links.placedFiles(host.id);
      assert.equal(files[1].placed.how, 'map'); assert.equal(files[1].placed.why, '');
      // Without a place on the map on either side: back to the file's own coordinates only where that is nearer the model.
      const got = await links.meshesOf(cloud.id); const meta = await datasets.get(cloud.id); const own = await draw.meshesOf(host.id);
      assert.equal(links.meshShift(meta, own, got), null, 'a model near its origin keeps the cloud there');
      const away = Object.assign({}, own, { coordination: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -674000, 0, 6580000, 1] });
      assert.deepEqual(links.meshShift(meta, away, got), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 674000, 0, -6580000, 1], 'a model drawn in map coordinates gets it there');

      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === host.id), 5000, 'the dataset');
      shell.store.set({ selectedId: host.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const hd = /** @type {any} */ (root.querySelector('.dm-model-host'))._dmModel; const id = fed.idOf(1, 3);
      assert.equal(hd.info.points, 3, 'the cloud\'s points are drawn with the model');
      const box = hd.boundsIfc([id]);
      assert.ok([2, 2, 1].every((v, k) => Math.abs(box.min[k] - v) < 0.01) && [3, 3, 2].every((v, k) => Math.abs(box.max[k] - v) < 0.01), 'where the map puts it: ' + JSON.stringify(box));
      hd.fit([id]); hd.redraw();
      const at = hd.screenOf([2, 2, 1]);
      assert.ok(hd.elementsAt(at[0], at[1]).some((x) => x.id === id), 'a point is met by a click on it');
      const sw = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-file="1"] input'), 8000, 'the cloud\'s switch among the files'));
      sw.click();
      const canvas = hd.renderer.domElement;
      await waitFor(() => canvas.getAttribute('data-model-shown') !== 'all' && !hd.elementsAt(at[0], at[1]).some((x) => x.id === id), 5000, 'hidden');
      return 'ok';
    } finally {
      root.remove();
      for (const id of made) await datasets.remove(id).catch(() => {});
      D.require('viz/model-draw').clearCache();
    }
  }, 120000);
})();
