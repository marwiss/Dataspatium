// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of IFC's other written forms (P-431): a model written as ifcXML, ifcJSON and IFCZIP (io/exporters/ifc-forms) and read again
 * as an ordinary IFC model with the same elements, GlobalIds and properties; files with parts the schema lacks; and files that are
 * something else. The files are made here. No network and no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets'); const importer = D.require('io/import'); const exporter = D.require('io/export');
  const made = [];
  const load = async (file) => { const ds = await importer.run(file, {}, null, file.name); made.push(ds.id); return ds; };
  const forget = async () => { while (made.length) await datasets.remove(made.pop(), { quiet: true }).catch(() => {}); };
  const rows = async (id, sql) => { const r = await (await datasets.ensureOpen(id)).engine.exec(sql); return r[0] ? r[0].values : []; };
  function house() {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'form.ifc', storeys: ['Plan 1', 'Plan 2'] });
    const wall = m.add(`IFCWALL('${m.G()}',$,'V\\X2\\00E4\\X0\\gg <1> & "2"',$,$,#${m.place()},#${m.box(4, 0.2, 3)},$,.SOLIDWALL.)`);
    const slab = m.add(`IFCSLAB('${m.G()}',$,'Platta',$,$,#${m.place()},#${m.box(4, 4, 0.2)},$,.FLOOR.)`);
    m.contain(m.storeys[0], [wall]); m.contain(m.storeys[1], [slab]);
    m.properties([wall], 'Pset_WallCommon', { FireRating: "IFCLABEL('EI60')", IsExternal: 'IFCBOOLEAN(.T.)' });
    m.quantities([wall], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 2.4] });
    return m;
  }
  const ELEMENTS = 'select guid, typ, namn, vaning from data order by guid';
  const PROPERTIES = 'select uppsattning, namn, varde from _properties order by uppsattning, namn';

  test('ifc forms: ifcXML, ifcJSON and IFCZIP hold the model, and are read again as the same model (P-431)', async (assert) => {
    try {
      const ds = await load(house().file()); const want = [await rows(ds.id, ELEMENTS), await rows(ds.id, PROPERTIES)];
      assert.ok(want[0].length >= 2 && want[1].length >= 2, 'the model to write');
      const texts = {};
      for (const [form, ext] of [['model-ifcxml', 'ifcxml'], ['model-ifcjson', 'ifcjson'], ['model-ifczip', 'ifczip']]) {
        const out = await exporter.exportDataset(ds.id, form);
        assert.ok(out.filename.endsWith('.' + ext) && !out.note, form + ': ' + out.filename + ' ' + out.note);
        if (ext !== 'ifczip') texts[ext] = await out.blob.text();
        const back = await load(new File([out.blob], 'tillbaka.' + ext));
        assert.deepEqual([await rows(back.id, ELEMENTS), await rows(back.id, PROPERTIES)], want, form);
        assert.ok(!back.alsoFailed, form + ': nothing left out');
        if (ext === 'ifczip') continue;
        assert.equal(back.model.converted.from, ext); assert.equal(back.model.converted.report, '');
        const kept = await D.require('data/dataset-files').list(back.id, 'bilaga');
        assert.deepEqual(kept.map((f) => f.name), ['tillbaka.' + ext], 'the file it came from is kept');
        assert.ok(D.require('data/kinds').facts(await datasets.get(back.id)).some((f) => f && f.value.includes('tillbaka.' + ext)), 'and named among the facts');
      }
      assert.ok(/<(\w+:)?ifcXML[^>]*xmlns(:\w+)?="[^"]*IFC4/.test(texts.ifcxml), texts.ifcxml.slice(0, 400));
      assert.equal(JSON.parse(texts.ifcjson).type, 'ifcJSON');
      // The same texts under the names other programs give them, and an ifcXML in an .ifczip.
      const zipped = await D.require('platform/storage/zip').createZip({ 'hus.ifcxml': texts.ifcxml });
      for (const file of [new File([texts.ifcxml], 'hus.xml'), new File([texts.ifcjson], 'hus.json'), new File([zipped], 'hus.ifczip')]) {
        const p = await importer.preview(file, {});
        assert.equal(p.kind, 'model', file.name); assert.equal(p.model.schema.slice(0, 4), 'IFC4', file.name);
      }
    } finally { await forget(); }
    return 'ok';
  }, 60000);

  test('ifc forms: a character number that no character has does not stop the reading', async (assert) => {
    try {
      const ds = await load(house().file()); const text = await (await exporter.exportDataset(ds.id, 'model-ifcxml')).blob.text();
      const odd = text.replace(/V\u00e4gg/g, 'V&#x110000;gg&#1114112;'); assert.ok(odd !== text, 'the name is in the file');
      const names = async (id) => (await rows(id, 'select namn from data order by namn')).map((r) => r[0]);
      const back = await load(new File([odd], 'udda.ifcxml'));
      assert.ok((await names(back.id)).some((x) => String(x).startsWith('V\ufffdgg\ufffd')), JSON.stringify(await names(back.id)));
      // The same in a STEP file, read and written.
      const file = await house().file().text(); const step = file.replace('\\X2\\00E4\\X0\\', '\\X4\\00110000\\X0\\'); assert.ok(step !== file);
      const plain = await load(new File([step], 'udda.ifc'));
      assert.ok((await names(plain.id)).some((x) => String(x).startsWith('V\ufffdgg')), JSON.stringify(await names(plain.id)));
      assert.ok((await (await exporter.exportDataset(plain.id, 'model-ifcjson')).blob.text()).includes('V\ufffdgg'));
      assert.equal(D.require('io/xml-scan').decode('a&#x7fffffff;b'), 'a\ufffdb');
    } finally { await forget(); }
    return 'ok';
  }, 60000);

  test('ifc forms: the review before sharing names the attached original, and leaves it out of the copy when it names people (P-431)', async (assert) => {
    const share = D.require('data/share-scan'); const files = D.require('data/dataset-files');
    const part = async (ds) => (await share.inspect(ds.id)).parts.find((p) => p.id === 'attached');
    try {
      const source = await load(house().file()); const xml = await (await exporter.exportDataset(source.id, 'model-ifcxml')).blob.text();
      const plain = await load(new File([xml], 'utan.ifcxml'));
      const calm = await part(plain); assert.deepEqual([calm.kind, calm.names, calm.start], ['attached', ['utan.ifcxml'], 'keep'], 'said also when it names nobody');
      const named = await load(new File([xml.replace('</ifcXML>', '<IfcPerson id="p" FamilyName="Testsson" GivenName="Test"/></ifcXML>')], 'med.ifcxml'));
      const found = await part(named); assert.deepEqual([found.kind, found.start, found.choices], ['attached.named', 'remove', ['keep', 'remove']]);
      assert.ok(!(await share.inspect(source.id)).parts.some((p) => p.id === 'attached'), 'an ordinary IFC file has none');
      const dialog = D.require('ui/overlays').dialog;
      const asking = D.require('ui/share/review').review({ store: { get: () => ({ datasets: [{ id: named.id, name: named.name }] }) }, ui: { dialog } }, [named.id]);
      let box = null; for (let i = 0; i < 200 && !box; i++) { await new Promise((r) => setTimeout(r, 30)); box = document.querySelector('dialog[open] .dm-dialog-actions') && document.querySelector('dialog[open]'); }
      assert.ok(box && box.textContent.includes('med.ifcxml'), 'the dialog names the file');
      /** @type {HTMLElement} */ (Array.from(box.querySelectorAll('.dm-dialog-actions dm-button button')).pop()).click();
      const answer = await asking; const tr = answer.transform[named.id];
      assert.equal(tr.attached, true, JSON.stringify(answer.transform)); assert.ok(share.changes({ attached: true }));
      const copy = async (choice) => { const c = await datasets.importBytes(await share.copy(named.id, choice), { name: 'Kopia' }, { quiet: true }); made.push(c.id); return [(await files.list(c.id, 'bilaga')).length, (await files.list(c.id, 'original')).length]; };
      assert.deepEqual([await copy({ attached: true }), await copy({})], [[0, 1], [1, 1]], 'left out, or along');
      assert.equal((await files.list(named.id, 'bilaga')).length, 1, 'the dataset keeps it');
      // A model read from two IFCX files, as the importer keeps them; another attachment is none of them.
      const enc = (x) => new TextEncoder().encode(typeof x === 'string' ? x : JSON.stringify(x));
      const layers = await D.require('data/model').createIfcDataset({ name: 'Lager', fileName: 'grund.ifc', bytes: enc(house().text()), converted: { from: 'ifcx', file: 'grund.ifcx', files: ['grund.ifcx', 'grund.ifcx'], version: 'ifcx_alpha' },
        attachments: [{ name: 'grund.ifcx', bytes: enc({ header: { author: '' }, data: [] }) }, { name: 'grund-2.ifcx', bytes: enc({ header: { author: 'Test Testsson' }, data: [] }) }, { name: 'brev.txt', bytes: enc('hej') }] });
      made.push(layers.id);
      const both = await part(layers); assert.deepEqual([both.kind, both.count, both.names, both.start], ['attached.named', 2, ['grund-2.ifcx', 'grund.ifcx'], 'remove']);
      const left = await datasets.importBytes(await share.copy(layers.id, { attached: true }), { name: 'Kopia' }, { quiet: true }); made.push(left.id);
      assert.deepEqual((await files.list(left.id, 'bilaga')).map((f) => f.name), ['brev.txt'], 'both IFCX files stay behind');
    } finally { await forget(); }
    return 'ok';
  }, 60000);

  test('ifc forms: what the schema lacks is counted and said, and a file of something else is refused (P-431)', async (assert) => {
    const forms = await D.ensure(['forms'], () => D.require('engines/ifc-forms'));
    const doc = (body) => `<?xml version="1.0"?><ifcXML xmlns="http://www.buildingsmart-tech.org/ifcXML/IFC4/Add2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">${body}</ifcXML>`;
    const got = await forms.toIfc(new Blob([doc('<IfcWall id="w" GlobalId="0Litet0000000000000001" Name="A" Colour="red"><ObjectPlacement xsi:type="IfcLocalPlacement" xsi:nil="true" ref="gone"/></IfcWall><IfcFlyingCarpet id="c"/><IfcSlab id="s" Name="B"/>')]), 'xml', { name: 'x.ifc' });
    const step = new TextDecoder().decode(got.bytes);
    assert.ok(/=\s*IFCWALL\('0Litet0000000000000001',\$,'A'/.test(step), step);
    assert.deepEqual([got.facts.skipped.IfcFlyingCarpet, got.facts.attributes['IfcWall.Colour'], got.facts.dangling, got.facts.guids], [1, 1, 1, 1], JSON.stringify(got.facts));
    const said = forms.report(got.facts);
    assert.ok(said.includes('IfcFlyingCarpet (1)') && said.includes('IfcWall.Colour (1)'), said);
    const refused = async (text, form, key) => { let message = ''; try { await forms.toIfc(new Blob([text]), form, { name: 'x.ifc' }); } catch (err) { message = err.message; } assert.equal(message, D.t(key), text.slice(0, 30)); };
    await refused('<html><body/></html>', 'xml', 'forms.err.notxml');
    await refused('{"type":"FeatureCollection","features":[]}', 'json', 'forms.err.notjson');
    const list = (schema) => exporter.formatsFor({ kind: 'model', model: { format: 'ifc', schema } }).find((f) => f.id === 'model-ifcxml').unavailable;
    assert.deepEqual([list('IFC2X3'), list('IFC4')], ['export.needs.ifc4', undefined], 'ifcXML is written for IFC4 and later');
    return said;
  }, 30000);
})();
