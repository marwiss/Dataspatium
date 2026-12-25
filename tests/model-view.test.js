// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the copies after buildingSMART's model views (P-1515; io/exporters/model-view): the choice in Exportera with the plain file
 * first, what is said before and after, and with `?python=1` the whole way: the header claims a view only when the copy is within it,
 * the model stays as it was, and a wall's net and gross volumes are the same whether its holes are cut out or stand as openings (P-1516).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const t = (k, p) => D.t(k, p);
  const FORMATS = ['model-view-reference', 'model-view-transfer'];
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };
  const near = (a, b, tol = 2e-3) => typeof a === 'number' && Math.abs(a - b) <= tol;
  const walls = () => D.require('tests/fixtures/void-walls');
  const loaded = () => D.ensure(['kontrollera'], () => D.require('io/exporters/model-view'));
  const load = (text, name) => D.require('io/import').run(new File([text], 'vyvaggar.ifc'), { format: 'model' }, null, name);
  const REPORT = { view: 'ReferenceView', header: 'ReferenceView_V1.2', why: null, changed: [{ kind: 'cut', n: 2 }], removed: [{ kind: 'IfcAlignment', n: 1 }, { kind: 'representation Axis', n: 5 }], left: [], unchecked: ['x'] };

  test('model view P-1515: what is told of a copy: the header\'s claim or why there is none, and what changed, stayed behind and was not checked', async (assert) => {
    const mod = await loaded(); const whole = mod.told(REPORT);
    assert.ok(whole.startsWith(t('export.view.header', { header: 'ReferenceView_V1.2' })) && whole.includes(t('export.view.kind.cut') + ': 2') && whole.includes('IfcAlignment: 1') && whole.includes(t('export.view.kind.representation', { name: 'Axis' }) + ': 5') && whole.endsWith(t('export.view.unchecked')), whole);
    const some = mod.told({ ...REPORT, header: 'notYetAssigned', why: 'left', left: [{ kind: 'opening', n: 1, ids: [7] }, { kind: 'net volume', n: 3, ids: [1, 2, 3] }] });
    assert.ok(some.startsWith(t('export.view.header.none')) && some.includes(t('export.view.left', { list: t('export.view.kind.uncut') + ': 1' })) && some.includes(t('export.view.net', { list: t('export.view.kind.net') + ': 3' })), some);
    const draft = mod.told({ view: 'DesignTransferView', header: 'notYetAssigned', why: 'draft', changed: [], removed: [], left: [], unchecked: [] });
    assert.equal(draft, [t('export.view.header.draft'), t('export.view.unchecked.draft')].join(' '));
    // Every count the core can give has words of its own: none stands as the core's English.
    for (const kind of ['room extruded', 'room as triangles', 'cut', 'opening shape', 'profile', 'tessellated', 'layers', 'materials', 'quantities', 'class', 'grid axis', 'colour of a material', 'context', 'texture or external style', 'footprint', 'property sets', 'steps', 'unit', 'other unit', 'value type', 'IfcSpecularRoughness']) assert.ok(!mod.told({ ...REPORT, changed: [{ kind, n: 1 }], removed: [] }).includes(kind + ':') || kind === t('export.view.kind.' + kind), kind);
    return 'ok';
  });

  test('model view P-1515: Exportera offers the plain file first and the two views for IFC4 only, and keeps what was told of the copy', async (assert) => {
    const m = await load(walls().ifcText({ names: ['plain', 'open'] }), 'Vyväggar'); const exporter = D.require('io/export'); const { bridge } = await D.ensure(['engines'], () => D.require('data/python-bridge')); const own = bridge.runIfcView; const asked = [];
    const root = document.createElement('div'); root.style.cssText = 'position:fixed;inset:0;z-index:99;background:var(--dm-bg)'; document.body.append(root); const files = D.require('platform/files'); const download = files.download;
    try {
      const ids = exporter.formatsFor(m).map((f) => f.id); assert.deepEqual(ids.slice(ids.indexOf('model-original'), ids.indexOf('model-original') + 3), ['model-original'].concat(FORMATS));
      for (const schema of ['IFC2X3', 'IFC4X3_ADD2', 'IFC4']) for (const id of FORMATS) assert.equal(/** @type {any} */ (exporter.formatsFor({ ...m, model: { ...m.model, schema } }).find((f) => f.id === id)).unavailable, schema === 'IFC4' ? undefined : 'export.needs.ifc4only', schema);
      bridge.runIfcView = async (bytes, view, name) => { asked.push([view, name, bytes.length]); return { bytes: new TextEncoder().encode('ISO-10303-21;'), info: REPORT, log: [] }; };
      files.download = (_blob, name) => { asked.push(name); };
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === m.id), 'the model in the store'); shell.store.set({ selectedId: m.id }); shell.activate('exportera');
      const select = () => /** @type {any} */ (Array.from(root.querySelectorAll('dm-select')).find((x) => (/** @type {any} */ (x).options || []).some((o) => o.value === FORMATS[0])));
      await waitFor(select, 'the formats'); assert.equal(select().value, 'model-original', 'the plain file is what is chosen'); assert.ok(!root.querySelector('[data-view-note]'));
      for (const id of [FORMATS[1], FORMATS[0]]) {
        select().value = id; select().dispatchEvent(new Event('change', { bubbles: true }));
        const note = await waitFor(() => root.querySelector(`[data-view-note="${id}"]`), 'the note'); assert.equal(note.textContent, t('export.view.about.' + id.slice(11)));
      }
      assert.ok(Array.from(root.querySelectorAll('dm-input')).some((x) => /** @type {any} */ (x).value === 'Vyväggar Reference View.ifc'), 'never the model\'s own name');
      /** @type {any} */ (root.querySelector('[data-course="export"]')).click();
      const said = await waitFor(() => { const el = /** @type {any} */ (root.querySelector('[data-export-said]')); return el && !el.hidden ? el : null; }, 'what was told');
      assert.equal(said.textContent, (await loaded()).told(REPORT)); assert.equal(asked[0][0], 'ReferenceView'); assert.equal(asked[1], 'Vyväggar Reference View.ifc');
      // The core's refusal in the app's words, any other error as it is.
      bridge.runIfcView = async () => { throw new Error('Traceback\nifc_model_ops.ModelOpsError: the Reference View 1.2 is published for IFC4, and the model is IFC4X3_ADD2'); };
      const refused = await exporter.exportDataset(m.id, FORMATS[0]).then(() => null, (err) => err); assert.deepEqual([refused.told, refused.message], [true, t('core.err.view.schema', { view: 'Reference View 1.2', schema: 'IFC4X3_ADD2' })]);
      const stopped = Object.assign(new Error('no'), { name: 'ConsentError' }); bridge.runIfcView = async () => { throw stopped; };
      assert.equal(await exporter.exportDataset(m.id, FORMATS[0]).then(() => null, (err) => err), stopped);
    } finally { bridge.runIfcView = own; files.download = download; root.remove(); await datasets.remove(m.id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('model view P-1515, P-1516: the two copies hold the same volumes, net and gross, as the model, whose file stays as it was (with Python)', async (assert) => {
    if (!wantReal()) return 'only with ?python=1';
    const { NET, ifcText } = walls(); const made = []; const model = D.require('data/model');
    const lists = await D.ensure(['draw'], () => D.require('analysis/quantity-list')); const ifc = await D.ensure(['draw'], () => D.require('engines/ifc'));
    /** What the file's quantities say, as the element's name → {NetVolume, GrossVolume}. */
    const saidOf = async (id) => {
      const out = new Map(); const rows = await model.rowsOf(id, "select d.namn as namn, q.namn as k, q.varde as v from _quantities q join data d on d.id = q.id where d.typ = 'IfcWall' and q.namn in ('NetVolume', 'GrossVolume')");
      for (const r of rows) out.set(r.namn, Object.assign(out.get(r.namn) || {}, { [r.k]: Number(r.v) })); return out;
    };
    try {
      for (const unit of /** @type {('m'|'mm')[]} */ (['m', 'mm'])) {
        // The wall whose file has a wrong net volume keeps it, as the copy never writes over what is said.
        const names = Object.keys(NET).filter((x) => x !== 'wrongnet'); const text = ifcText({ names, unit }); const m = await load(text, 'Vyväggar ' + unit); made.push(m.id); const version = (await datasets.get(m.id)).version;
        for (const format of FORMATS) {
          const got = await D.require('io/export').exportDataset(m.id, format); const copy = await got.blob.text(); const reference = format === FORMATS[0];
          assert.ok(copy.includes(reference ? "'ViewDefinition [ReferenceView_V1.2]'" : "'ViewDefinition [notYetAssigned]'"), copy.slice(0, 300));
          assert.ok(got.note.startsWith(reference ? t('export.view.header', { header: 'ReferenceView_V1.2' }) : t('export.view.header.draft')), got.note);
          assert.equal(copy.split("'Reference','").length - 1 > 0, reference, 'the holes\' own shapes are only a reference in the Reference View');
          const back = await load(copy, 'Åter ' + format + unit); made.push(back.id); const said = await saidOf(back.id);
          for (const name of names) {
            const q = said.get(name) || {}; const whole = name === 'cut' || name === 'faceted' ? 2.58 : 3;
            assert.ok(near(q.NetVolume, NET[name]) && near(q.GrossVolume, whole), `${format} ${unit} ${name}: ${JSON.stringify(q)}`);
          }
          // On the geometry, in both engines: a hole that is cut out already is not taken away again.
          const at = new Map((await model.rowsOf(back.id, "select id, namn from data where typ = 'IfcWall'")).map((r) => [Number(r.id), r.namn])); assert.equal(at.size, names.length);
          for (const engine of ['ifclite', 'web-ifc']) {
            const volumes = new Map((await ifc.meshes(new TextEncoder().encode(copy), { engine })).stats.map((s) => [s[0], s[2]]));
            for (const [id, name] of at) assert.ok(near(volumes.get(id), NET[name]), `${engine} ${format} ${unit} ${name}: ${volumes.get(id)}`);
          }
          const sum = names.reduce((n, x) => n + NET[x], 0); const col = (out, name) => out.columns.findIndex((c) => c.name === name);
          for (const source of ['mixed', 'file', 'geometry']) {
            const out = await lists.compute(back.id, { groups: ['typ'], category: 'byggdel', source }); const row = out.rows.find((r) => r[0] === 'IfcWall');
            assert.ok(near(row[col(out, 'volym_m3')], sum, 0.02), `${source} ${format}: ${JSON.stringify(row)}`);
            if (source !== 'geometry') assert.ok(near(row[col(out, 'volym_brutto_m3')], 2 * 2.58 + 3 * (names.length - 2), 0.02), `${source} gross ${format}: ${JSON.stringify(row)}`);
          }
        }
        assert.equal(new TextDecoder().decode((await model.original(m.id)).bytes), text, 'the model\'s file'); assert.equal((await datasets.get(m.id)).version, version);
      }
    } finally { ifc.terminate(); for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 600000);

  test('model view P-1965: the rooms of a real house, made of faces, keep their form in the copy, and the time it takes is told (with Python)', async (assert) => {
    if (!wantReal()) return 'only with ?python=1';
    const { bridge } = await D.ensure(['engines'], () => D.require('data/python-bridge')); const ifc = await D.ensure(['draw'], () => D.require('engines/ifc')); const said = [];
    const time = async (/** @type {string} */ what, /** @type {Uint8Array} */ bytes) => { const t0 = performance.now(); const got = await bridge.runIfcView(bytes, 'ReferenceView'); const s = (performance.now() - t0) / 1000; said.push(`${what}: ${(bytes.length / 1e6).toFixed(1)} MB, ${s.toFixed(1)} s`); console.log('DATASPATIUM-LOG: Reference View of ' + said[said.length - 1]); return { got, s }; };
    // The engine and its packages first, so that the time is the copy's own.
    await time('a few walls', new TextEncoder().encode(walls().ifcText({ names: ['plain', 'open'] })));
    const bytes = new Uint8Array(await D.assets.load('presets/exempeldata/ac20-fzk-haus.ifc')); const { got, s } = await time('FZK-Haus', bytes); const copy = new TextDecoder().decode(got.bytes);
    assert.equal(got.info.header, 'ReferenceView_V1.2'); assert.ok(s < 240, said.join('; ')); assert.ok(!/=\s*IFCFACETEDBREP\(/.test(copy), 'no breps in the view');
    /** The rooms' volumes by GlobalId, on their triangles as an engine draws them. */
    const roomsOf = async (/** @type {Uint8Array} */ b, /** @type {string} */ engine) => {
      const ids = new Map(Array.from(new TextDecoder('latin1').decode(b).matchAll(/#(\d+)\s*=\s*IFCSPACE\s*\('([^']{22})'/g), (m) => [Number(m[1]), m[2]]));
      return new Map((await ifc.spaces(b, { engine, solid: true })).map((r) => {
        const o = r.pos.slice(0, 3); const at = (/** @type {number} */ i) => [0, 1, 2].map((k) => r.pos[i * 3 + k] - o[k]); let v = 0;
        for (let i = 0; i < r.ix.length; i += 3) { const [p, q, w] = [at(r.ix[i]), at(r.ix[i + 1]), at(r.ix[i + 2])]; v += p[0] * (q[1] * w[2] - q[2] * w[1]) - p[1] * (q[0] * w[2] - q[2] * w[0]) + p[2] * (q[0] * w[1] - q[1] * w[0]); }
        return [ids.get(r.id), Math.abs(v) / 6];
      }));
    };
    try {
      for (const engine of ['ifclite', 'web-ifc']) {
        const was = await roomsOf(bytes, engine); const now = await roomsOf(got.bytes, engine); assert.equal(was.size, 7, 'the rooms are drawn');
        for (const [guid, v] of was) assert.ok(v > 1 && near(now.get(guid), v, v * 1e-3), `${engine} ${guid}: ${v} and ${now.get(guid)}`);
      }
      const rooms = got.info.changed.filter((/** @type {any} */ x) => x.kind.startsWith('room')); assert.deepEqual(rooms.map((/** @type {any} */ x) => [x.kind, x.n]), [['room as triangles', 2], ['room extruded', 5]]);
    } finally { ifc.terminate(); }
    return said.join('; ');
  }, 900000);

  test('model view P-1515: a file of another schema is refused by the core, and a header that claimed a view does not keep it in a Design Transfer copy (with Python)', async (assert) => {
    if (!wantReal()) return 'only with ?python=1';
    const { bridge } = await D.ensure(['engines'], () => D.require('data/python-bridge')); const text = walls().ifcText({ names: ['open'], view: 'ReferenceView_V1.2' });
    // A plan context, which the Reference View leaves out, goes with its map conversion: one that places nothing is no valid IFC.
    const placed = text.replace('ENDSEC;\nEND-ISO', "#90001=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Plan',2,1.E-5,#90003,$);\n#90002=IFCCARTESIANPOINT((0.,0.));\n#90003=IFCAXIS2PLACEMENT2D(#90002,$);\n#90004=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#90005=IFCMAPCONVERSION(#90001,#90004,674000.,6580000.,12.,1.,0.,1.);\nENDSEC;\nEND-ISO"); assert.ok(placed !== text);
    const flat = new TextDecoder().decode((await bridge.runIfcView(new TextEncoder().encode(placed), 'ReferenceView')).bytes); assert.ok(!/IFCMAPCONVERSION\(\$/.test(flat), (/IFCMAPCONVERSION.*/.exec(flat) || [''])[0]);
    const got = await bridge.runIfcView(new TextEncoder().encode(text), 'DesignTransferView', 'hus.ifc'); const copy = new TextDecoder().decode(got.bytes);
    assert.ok(copy.includes("'ViewDefinition [notYetAssigned]'") && !copy.includes('ReferenceView') && copy.includes("FILE_NAME('hus.ifc'"), copy.slice(0, 400));
    const refused = await bridge.runIfcView(new TextEncoder().encode(text.replace("(('IFC4'))", "(('IFC4X3_ADD2'))")), 'ReferenceView').then(() => '', (err) => String(err.message)); assert.ok(/ModelOpsError: the Reference View 1\.2 is published for IFC4/.test(refused), refused);
    return 'ok';
  }, 600000);
})();
