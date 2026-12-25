// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Ny byggnad på platsen (P-29, ui/bearbeta/site-building): opened from Georeferering in a model with a map conversion, the
 * origin and the direction pointed out in the 3D view, and the new model (made by a stub here, never by Python) linked to the site and
 * opened with its map conversion as a step; a model without a place refused.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const waitFor = async (fn, ms, what) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + (typeof what === 'function' ? what() : what)); await new Promise((r) => setTimeout(r, 20)); } };
  const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;

  test('Ny byggnad på platsen: two points on the site give a model of its own, linked to it, with its map conversion in Ändringar', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const made = []; const datasets = D.require('data/datasets');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:0; top:0; width:1400px; height:900px;';
    document.body.appendChild(root);
    let ifcNew = null; let createWas = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const imports = D.require('io/import'); const text = (walls, spaces = false) => D.require('tests/fixtures/ifc').ifcText({ walls, spaces });
      const placed = text(2, true).replace(/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/, (m, id) => `#900005=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);\n#900003=IFCPROJECTEDCRS('EPSG:3011',$,$,$,$,$,#900005);\n#900004=IFCMAPCONVERSION(#${id},#900003,154000.,6579500.,12.,1.,0.,0.001);\n${m}`);
      const site = await imports.run(new File([placed], 'plats.ifc'), { format: 'model' }, null, 'Provplatsen');
      made.push(site.id);
      ifcNew = await D.ensure(['model-new'], () => D.require('data/ifc-new')); createWas = ifcNew.create;
      const asked = [];
      ifcNew.create = async (input) => { asked.push(input); const meta = await imports.run(new File([text(3)], 'ny.ifc'), { format: 'model' }, null, input.name); made.push(meta.id); return { dataset: await datasets.get(meta.id), info: {} }; };
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === site.id), 5000, 'the site in the store');
      const room = Number((await (await datasets.ensureOpen(site.id)).engine.exec("select id from data where typ = 'IfcSpace' limit 1"))[0].values[0][0]);
      shell.store.set({ selectedId: site.id, openElement: { datasetId: site.id, id: room }, openModelGeoref: { datasetId: site.id } });
      await shell.activate('rita');
      const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();
      // A room chosen: its LongName by that name, no material parts and no copy to another model, which IFC gives a room neither of.
      const inspector = await waitFor(() => { const x = root.querySelector('.dm-right'); return x && x.textContent.includes('IfcSpace') ? x : null; }, 20000, 'the room in the inspector');
      assert.ok(inspector.textContent.includes(D.require('ui/base').t('record.attr.LongName')) && !inspector.querySelector('[data-model-copy]') && !inspector.querySelector('[data-parts-section]'), inspector.textContent.slice(0, 600));
      const opener = await waitFor(() => root.querySelector('[data-georef-building]'), 60000, 'Ny byggnad på platsen'); opener.scrollIntoView({ block: 'end' }); press(opener);
      const panel = () => root.querySelector('.dm-right [data-site-building]');
      await waitFor(() => panel() && panel().querySelector('[data-site-building-pick="at"]'), 60000, 'the panel');
      await waitFor(() => { const at = panel().getBoundingClientRect(); const room = root.querySelector('.dm-right').getBoundingClientRect(); return at.top >= room.top - 1 && at.top < room.bottom; }, 10000, 'the panel in sight, though its button stands further down');
      const name = /** @type {any} */ (panel().querySelector('[data-site-building-name]'));
      name.value = 'Garaget'; name.dispatchEvent(new Event('change'));
      const view = await waitFor(() => { const c = root.querySelector('.dm-model-host'); return c && /** @type {any} */ (c)._dmModel; }, 10000, 'the 3D view');
      const real = view.snapIn3d;
      press(panel().querySelector('[data-site-building-pick="at"]'));
      const tool = view.tool();
      try {
        view.snapIn3d = () => null; tool.click(1, 1);
        assert.ok(panel().querySelector('[data-site-building-said]').textContent.length > 0 && panel().querySelector('[data-site-building-make]').hasAttribute('disabled'), 'a click beside everything is told');
        view.snapIn3d = () => ({ at: [10, 20, 1.5], kind: 'corner', id: 5 }); tool.click(1, 1);
        view.snapIn3d = () => ({ at: [10, 25, 3], kind: 'corner', id: 5 }); tool.click(1, 1);
      } finally { view.snapIn3d = real; }
      // Another mode and back: the panel is open with its name and points (P-1193).
      await waitFor(() => { const b = panel().querySelector('[data-site-building-make]'); return b && !b.hasAttribute('disabled'); }, 5000, 'the place');
      await shell.activate('hantera'); await waitFor(() => !panel(), 5000, 'another mode'); await shell.activate('rita');
      await waitFor(() => panel() && panel().querySelector('[data-site-building-name]'), 60000, 'the panel again');
      assert.equal(/** @type {any} */ (panel().querySelector('[data-site-building-name]')).value, 'Garaget');
      const make = await waitFor(() => { const b = panel().querySelector('[data-site-building-make]'); return b && !b.hasAttribute('disabled') ? b : null; }, 5000, 'the place');
      assert.ok(panel().scrollWidth <= panel().clientWidth + 1, 'within the inspector\'s width');
      press(make);
      await waitFor(() => made.length === 2 && shell.store.get().selectedId === made[1], 30000, 'the new model opened');
      assert.ok(asked[0].building === 'Garaget' && !asked[0].siteOnly, 'a model with a building: ' + JSON.stringify(asked[0]));
      // The new model is chosen when it is listed, which may be before its link is written.
      await waitFor(async () => (await D.require('data/model-links').read(made[1])).includes(site.id), 10000, 'the site is linked');
      await waitFor(() => { const el = root.querySelector('.dm-right [data-model-inspector-section="changes"]'); return el && /EPSG:3011/.test(el.textContent); }, 60000, () => { const el = root.querySelector('.dm-right [data-model-inspector-section="changes"]'); return 'the map conversion in Ändringar: ' + (el ? el.textContent : 'no section, ' + root.querySelector('.dm-right').textContent).slice(0, 600); });
      // The same place by numbers: the origin on the point, the X axis a quarter turn round, the zero at the point's height.
      const align = D.require('data/model-align');
      const got = align.align(await D.require('data/model-links').placementOf(site.id), { own: [0, 0, 0], other: [10, 20, 1.5], own2: [5, 0, 0], other2: [10, 25, 3] });
      assert.ok(near(got.place.eastings, 154010) && near(got.place.northings, 6579520) && near(got.place.height, 13.5) && near(got.place.rotation, 90), JSON.stringify(got.place));
      // A model without a map conversion has no site to stand on.
      const none = D.require('ui/bearbeta/site-building').create({ site: { id: 'x', name: 'Utan plats' }, place: async () => null, view: () => null, open: () => {}, onDone: () => {} });
      await waitFor(() => none.el.querySelector('[data-site-building-refused="noplace"]'), 2000, 'refused');
      none.destroy();
    } finally {
      if (ifcNew && createWas) ifcNew.create = createWas;
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 180000);
})();
