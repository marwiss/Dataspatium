// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Ny byggnadsmodell (OB-06 Schemaval för nya modeller): the settings take IFC4X3_ADD2 by default and refuse an unknown
 * schema, the file written here has the content of the wheel's (tests/fixtures/new-model-fixture) and passes the EXPRESS schema, the
 * model is made without Python and without a question about the internet (P-986), and the form under Ny datamängd in Hantera creates it
 * with the schema chosen.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const ifcNew = D.require('data/ifc-new');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const created = [];

  const start = D.require('data/ifc-start');
  const fixture = D.require('tests/fixtures/new-model');
  const step = D.require('data/ifc-step');
  /** Run fn with the calls of the writer recorded. */
  async function recorded(fn) {
    const real = start.write; const calls = [];
    start.write = (schema, names, options) => { calls.push({ schema, names }); return real(schema, names, options); };
    try { return await fn(calls); } finally { start.write = real; }
  }

  test('new model: the settings take IFC4X3_ADD2 and the defaults, and refuse what the wheel cannot write', async (assert) => {
    const s = ifcNew.settings({});
    assert.equal(s.schema, 'IFC4X3_ADD2', 'the newest schema by default');
    assert.equal(ifcNew.SCHEMAS.join(','), 'IFC4X3_ADD2,IFC4,IFC2X3');
    assert.equal(s.project, t('newmodel.default.project')); assert.equal(s.storey, t('newmodel.default.storey'));
    assert.equal(s.name, s.project, 'the dataset is named after the project'); assert.equal(s.elevation, 0);
    assert.equal(ifcNew.settings({ schema: 'ifc2x3', name: '  Mitt   hus ' }).schema, 'IFC2X3', 'the schema in any case');
    assert.equal(ifcNew.settings({ name: '  Mitt   hus ' }).name, 'Mitt hus', 'spaces cleaned');
    await assert.throws(() => ifcNew.settings({ schema: 'IFC5' }), /IFC5/, 'an unknown schema is refused');
    await assert.throws(() => ifcNew.settings({ elevation: 'hög' }), null, 'an elevation that is not a number');
    assert.equal(ifcNew.fileNameOf('Nytt hus på Ön'), 'Nytt-hus-pa-On.ifc', 'a safe file name');
    assert.equal(ifcNew.fileNameOf('???'), 'model.ifc');
    return 'ok';
  });

  test('new model: the file becomes a model dataset with its project, site, building and storey', async (assert) => {
    await recorded(async (calls) => {
      const res = await ifcNew.create({ name: 'Testhus', schema: 'IFC4', project: 'Testhus', site: 'Tomten', building: 'Huset', storey: 'Plan 1', elevation: 0 });
      created.push(res.dataset.id);
      assert.equal(calls.length, 1); assert.equal(calls[0].schema, 'IFC4', 'the schema chosen goes to the writer');
      assert.deepEqual(calls[0].names, { project: 'Testhus', site: 'Tomten', building: 'Huset', storey: 'Plan 1', elevation: 0 });
      const meta = await datasets.get(res.dataset.id);
      assert.equal(meta.kind, 'model', 'a model dataset');
      assert.equal(meta.source.kind, 'new'); assert.equal(meta.source.schema, 'IFC4'); assert.equal(meta.source.fileName, 'Testhus.ifc');
      assert.ok(String(meta.description).includes('IFC4'), 'the description names the schema');
      const original = await D.require('data/model').original(meta.id);
      assert.ok(original && new TextDecoder().decode(original.bytes).match(/IFCBUILDINGSTOREY\('[^']{22}',\$,'Plan 1'/), 'the original file is kept');
      const rows = await datasets.allRows(meta.id);
      assert.ok(rows.length >= 1, 'the spatial structure is in the table');
    });
    return 'ok';
  });

  test('new model: the file has the content of the wheel\'s in every schema, and passes the EXPRESS schema', async (assert) => {
    for (const schema of ifcNew.SCHEMAS) {
      const { bytes, entities, storeys } = start.write(schema, fixture.NAMES, { fileName: 'x.ifc' });
      const lines = new TextDecoder().decode(bytes).split('\n');
      assert.deepEqual(fixture.content(lines), fixture.content(fixture.WHEEL[schema].data), schema);
      assert.equal(lines[2], fixture.WHEEL[schema].description, 'the view definition');
      assert.equal(storeys, 1); assert.equal(entities, lines.filter((l) => /^#\d+=/.test(l)).length);
      const ids = lines.join('\n').match(/\('[0-3][0-9A-Za-z_$]{21}'/g) || [];
      assert.ok(ids.length >= 12 && new Set(ids).size === ids.length, 'a GlobalId of its own for each');
      const checked = await step.validate(bytes);
      assert.ok(checked.valid && checked.total === 0, schema + ': ' + JSON.stringify(checked.findings.slice(0, 3)));
    }
    const site = new TextDecoder().decode(start.write('IFC4', { project: "O'P", site: 'S', site_only: true }, { fileName: 'x.ifc' }).bytes);
    assert.ok(/=IFCSITE\(/.test(site) && !/=IFCBUILDING/.test(site) && site.includes("'O''P'"), 'a site alone, and the apostrophe doubled');
    return 'ok';
  });

  test('new model: it is made though the internet is refused for components, and Python is not started', async (assert) => {
    const consent = D.require('platform/consent');
    const { bridge } = D.require('data/python-bridge');
    const real = [consent.require, bridge.start]; const asked = [];
    /** @type {any} */ (consent).require = async (purpose) => { asked.push(purpose); throw new consent.ConsentError(purpose, 'denied'); };
    bridge.start = async () => { asked.push('python'); throw new Error('no Python'); };
    try {
      const res = await ifcNew.create({ name: 'Utan nät' });
      created.push(res.dataset.id);
      assert.equal(res.dataset.kind, 'model');
      assert.deepEqual(asked, [], 'nothing asked for');
    } finally { [/** @type {any} */ (consent).require, bridge.start] = real; }
    return 'ok';
  });

  test('new model: a refused internet access has a button that asks again and goes on', async (assert) => {
    const consent = D.require('platform/consent'); const way = D.require('ui/consent-way');
    const real = { state: consent.state, set: consent.set }; let kept = 'denied'; let again = 0;
    assert.equal(way.button(new Error('another'), () => {}), null, 'another error has none'); assert.equal(way.button('', () => {}), null);
    const worded = way.button('Error: ' + new consent.ConsentError('api', 'denied').message, () => {}); assert.equal(worded && worded.getAttribute('data-consent-way'), 'api', 'a card that keeps only the text has it too');
    /** @type {any} */ (consent).state = async () => kept; /** @type {any} */ (consent).set = async (_p, v) => { kept = v; };
    const el = /** @type {any} */ (way.button(new consent.ConsentError('components', 'denied'), () => { again++; }));
    document.body.appendChild(el);
    try {
      el.querySelector('button').click();
      await waitFor(() => again === 1, 2000, 'tried again');
      assert.equal(kept, null, 'the refusal is forgotten, so that the question comes; nothing is allowed by the button');
    } finally { el.remove(); Object.assign(consent, real); }
    return 'ok';
  });

  test('new model: the form under Ny datamängd creates the model in the schema chosen and offers to open it', async (assert) => {
    await recorded(async (calls) => {
      const root = document.createElement('div');
      root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
      document.body.appendChild(root);
      try {
        history.replaceState(null, '', location.pathname + location.search);
        const shell = await D.require('app').start(root);
        await shell.activate('hantera');
        // Ny datamängd in Hantera's tree toolbar opens a menu of the forms (a new dataset is no source).
        const menu = await waitFor(() => root.querySelector('.dm-left [data-new-dataset] button'), 5000, 'Ny datamängd');
        /** @type {HTMLElement} */ (menu).click();
        const item = await waitFor(() => document.querySelector('.dm-menu [data-menu-item="newmodel"]'), 3000, 'the menu item');
        assert.ok(item.textContent.includes(t('import.sources.newmodel')), 'named as before');
        /** @type {HTMLElement} */ (item).click();
        const form = await waitFor(() => root.querySelector('[data-newmodel-form]'), 8000, 'the form');
        const schema = /** @type {any} */ (form.querySelector('[data-newmodel="schema"]'));
        assert.equal(schema.value, 'IFC4X3_ADD2', 'the default is chosen');
        schema.value = 'IFC2X3'; schema.dispatchEvent(new Event('change'));
        const name = /** @type {any} */ (form.querySelector('[data-newmodel="name"]'));
        name.value = 'Formulärhuset'; name.dispatchEvent(new Event('input'));
        /** @type {any} */ (form.querySelector('[data-newmodel-create]')).click();
        const done = await waitFor(() => root.querySelector('[data-newmodel-done]'), 8000, 'the model is created');
        assert.equal(calls.length, 1); assert.equal(calls[0].schema, 'IFC2X3', 'the schema from the form');
        assert.ok(done.textContent.includes('Formulärhuset'), 'the name in the result');
        assert.ok(!!(done.compareDocumentPosition(/** @type {Node} */ (root.querySelector('[data-newmodel="name"]'))) & Node.DOCUMENT_POSITION_FOLLOWING), 'over the form, not below the edge of the screen');
        const meta = (await datasets.list()).find((m) => m.name === 'Formulärhuset');
        assert.ok(meta, 'the dataset exists'); created.push(meta.id);
        assert.ok(Array.from(done.querySelectorAll('dm-button')).some((b) => b.textContent.trim() === t('newmodel.draw')), 'a button opens it in Rita');
        // Bygg ett hus ur mått (P-905): the model opens in Rita with the tool.
        /** @type {any} */ (done.querySelector('[data-newmodel-house]')).click();
        await waitFor(() => root.querySelector('[data-model-tools-build="house.origin"]'), 20000, 'the form of Hus ur mått');
        assert.equal(shell.store.get().openModelBuild, null, 'the wish is taken once');
        const tab = (/** @type {string} */ v) => /** @type {any} */ (root.querySelector('[data-view-tabs]')).dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:' + v } }));
        // An empty model opens in plan, on its first storey, where there is something to draw on.
        await waitFor(() => { const x = /** @type {any} */ (root.querySelector('[data-model-plan] .dm-model-plan-map')); return x && x._dmStorey; }, 20000, 'the plan it opens in');
        // In 3D it says that there is nothing in it, until the house's steps are there to see.
        tab('3d');
        const none = await waitFor(() => Array.from(root.querySelectorAll('[data-model-nothing]')).find((x) => x.getClientRects().length), 20000, 'the line over the empty view');
        assert.equal(none.hidden, false);
        /** @type {any} */ (root.querySelector('[data-model-tools-build="house.origin"]')).click();
        await waitFor(() => root.querySelector('canvas[data-model-draft]'), 10000, 'the house drawn in 3D');
        // Read where it is now: the view may have been drawn anew since, with a line of its own.
        await waitFor(() => Array.from(root.querySelectorAll('[data-model-nothing]')).every((x) => /** @type {any} */ (x).hidden), 10000, 'the line gives way to it');
        // What the view itself draws, read as it is drawn: in 3D at once, and when the house is laid in 2D and 3D opens after it.
        const hd = () => /** @type {any} */ (Array.from(root.querySelectorAll('.dm-model-host')).find((x) => /** @type {any} */ (x)._dmModel))._dmModel;
        const inked = async (/** @type {string} */ what) => {
          const view = hd(); const canvas = view.renderer.domElement; const paper = document.createElement('canvas'); const ctx = /** @type {CanvasRenderingContext2D} */ (paper.getContext('2d')); let n = 0;
          const off = view.onView(() => {
            paper.width = canvas.width; paper.height = canvas.height; ctx.drawImage(canvas, 0, 0); const px = ctx.getImageData(0, 0, paper.width, paper.height).data; n = 0;
            for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i] - px[0]) + Math.abs(px[i + 1] - px[1]) + Math.abs(px[i + 2] - px[2]) + Math.abs(px[i + 3] - px[3]) > 60) n++;
          });
          try { await waitFor(() => n > 300, 5000, 'lines'); } catch (_err) { /* said below */ } finally { off(); }
          const now = hd(); assert.ok(n > 300, `${what}: ${n} pixels, ${JSON.stringify({ same: now === view, draft: canvas.getAttribute('data-model-draft'), size: [canvas.width, canvas.height, canvas.clientWidth, canvas.clientHeight], view: now.view(), corners: [[0, 0, 0], [10, 8, 0], [0, 0, 5.6]].map((p) => now.screenOf(p)), focus: now.meshes.focus, move: now.meshes.coordination })}`);
        };
        hd().setLines([]); await inked('laid in 3D');
        /** @type {any} */ (root.querySelector('[data-model-tools-undo]')).click(); await waitFor(() => !root.querySelector('canvas[data-model-draft]'), 5000, 'the house undone');
        tab('2d'); await waitFor(() => { const x = /** @type {any} */ (root.querySelector('[data-model-plan] .dm-model-plan-map')); return x && x._dmStorey; }, 20000, 'the plan');
        /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-tools-build="house.origin"]'), 5000, 'the form in 2D')).click(); await waitFor(() => root.querySelector('canvas[data-model-draft]'), 5000, 'the house again'); await wait(400);
        tab('3d'); await inked('laid in 2D');
      } finally {
        for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
        root.remove();
      }
    });
    return 'ok';
  }, 120000);

  test('new model: cleanup', async () => {
    for (const id of created) { try { await datasets.remove(id); } catch (_err) { /* already gone */ } }
    return 'ok';
  });
})();
