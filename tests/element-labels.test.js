// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the ids for reuse (P-435): GTIN's check digit, what names an element read from IFC's own places, the bar codes numbered in
 * sequence, and the labels with QR codes as sheets and as a PDF from the dialog.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.t;
  const load = () => D.ensure(['ai', 'kontrollera'], () => D.require('data/element-ids'));

  test('element-labels: a GTIN is told by its length and its check digit, and a wrong one is refused in Ändra de markerade (P-435)', async (assert) => {
    const ids = await load();
    assert.deepEqual(['4006381333931', '96385074', '012345678905', '4006381333932', '123', '', '40 0638-1333931'].map(ids.gtinOk), [true, true, true, false, false, false, true]);
    const batch = D.require('ui/bearbeta/batch-properties');
    const templates = { IfcDoor: [{ name: ids.PRODUCT, targets: ['element', 'type'], properties: [{ name: 'GlobalTradeItemNumber', kind: 'text' }] }] };
    const run = (value) => batch.stepsFor([{ id: 7, typ: 'IfcDoor' }], templates, { rows: [{ pset: ids.PRODUCT, prop: 'GlobalTradeItemNumber', value }], material: '', category: '' });
    assert.equal(run('4006381333932').error, t('labels.err.gtin', { value: '4006381333932' }));
    assert.deepEqual(run('4006381333931').steps, [{ tool: 'set_properties', args: { ids: [7], pset: ids.PRODUCT, properties: [{ name: 'GlobalTradeItemNumber', value: '4006381333931' }] } }]);
    const series = D.require('ui/bearbeta/number-series').create({ elements: [{ id: 3 }, { id: 5 }], max: 10, render: () => {} });
    Object.assign(series.state, { attribute: 'barcode', prefix: 'D', start: '09' });
    assert.deepEqual(series.steps().steps.map((s) => [s.tool, s.args.ids, s.args.pset, s.args.properties[0].name, s.args.properties[0].value]), [['set_properties', [3], ids.OCCURRENCE, 'BarCode', 'D09'], ['set_properties', [5], ids.OCCURRENCE, 'BarCode', 'D10']]);
    return 'ok';
  });

  test('element-labels: the sheets hold each label once, its texts escaped and its code where it can be read', async (assert) => {
    await load();
    const sheets = D.require('viz/element-labels');
    const labels = Array.from({ length: 25 }, (_, i) => ({ code: 'D' + i, title: i ? 'D' + i : '<b>&', lines: ['Dörr', 'IfcDoor', 'Plan 1'] }));
    const got = await sheets.build(labels, '3x8');
    assert.equal(got.pages.length, 2);
    assert.ok(!got.pages[0].includes('<b>') && got.pages[0].includes('&lt;b&gt;&amp;'), 'escaped');
    const doc = new DOMParser().parseFromString(got.pages[0], 'image/svg+xml');
    assert.ok(!doc.querySelector('parsererror'));
    const codes = Array.from(doc.querySelectorAll('path')).map((p) => p.getAttribute('d'));
    assert.equal(codes.length, 24);
    // The dark modules of the first code are as many as the matrix has: run lengths times the module's height.
    const m = await D.require('ui/qr').matrix('D0', { level: 'M' });
    const dark = m.flat().filter(Boolean).length; const k = Math.min(297 / 8 - 6, 210 / 3 * 0.45) / (m.length + 8);
    const drawn = Array.from(codes[0].matchAll(/h([\d.]+)v([\d.]+)/g)).reduce((n, x) => n + Number(x[1]) * Number(x[2]), 0);
    assert.ok(Math.abs(drawn / (dark * k * k) - 1) < 0.03, `${drawn} of ${dark * k * k}`);
    // As a PDF: a figure named by its code's text for each code, then the label's text.
    const pdf = await (await sheets.pdf([{ code: 'V-"1"', title: 'V-1', lines: ['Vägg'] }, { code: 'V-2', title: 'V-2', lines: [] }], '3x8', 'Etiketter')).text();
    assert.ok(pdf.includes('<pdfuaid:part>1<') && pdf.includes('<pdfaid:part>2<'), 'PDF/UA and PDF/A');
    const hex = (s) => '<FEFF' + Array.from(s, (c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('').toUpperCase() + '>';
    const kinds = Array.from(pdf.matchAll(/\/Type \/StructElem\n\/S \/(\w+)\n[^]*?(?:\/Alt (<\w+>)|\/K )/g), (x) => [x[1], x[2] || '']);
    assert.deepEqual(kinds, [['Document', ''], ['Figure', hex(t('labels.pdf.code', { text: 'V-"1"' }))], ['P', ''], ['Figure', hex(t('labels.pdf.code', { text: 'V-2' }))], ['P', '']]);
    return 'ok';
  });

  test('element-labels: the dialog reads the marks of a model and downloads a PDF', async (assert) => {
    const ids = await load();
    const datasets = D.require('data/datasets'); const overlays = D.require('ui/overlays'); const files = D.require('platform/files');
    const ask = overlays.dialog.open; const download = files.download; const got = []; let id = '';
    try {
      const m = await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText()], 'etiketter.ifc', { type: 'application/x-step' }), { format: 'model' }, null, 'Etikettprov');
      id = m.id;
      const { engine } = await datasets.ensureOpen(id);
      const walls = (await engine.exec("select id from data where typ = 'IfcWall' order by id"))[0].values.map((r) => Number(r[0]));
      await engine.exec(`insert into _properties (id, uppsattning, namn, varde, kalla) values (${walls[0]}, 'Pset_ManufacturerOccurrence', 'BarCode', 'V-001', 'element')`);
      const read = await ids.read(id, walls);
      assert.deepEqual([read.length, read[0].barcode, read[1].barcode, read[0].cls], [walls.length, 'V-001', '', 'IfcWall']);
      let said = '';
      overlays.dialog.open = async (o) => {
        document.body.appendChild(o.body);
        const pick = /** @type {any} */ (o.body.querySelector('dm-select[data-labels="kind"]'));
        assert.equal(pick.value, 'tag', 'the first that every element has, each its own: the walls\' tags');
        pick.value = 'barcode'; pick.dispatchEvent(new Event('change'));
        said = o.body.querySelector('[data-labels-count]').textContent; o.body.remove();
        return true;
      };
      files.download = (blob, name) => { got.push({ blob, name }); };
      const out = await D.require('ui/bearbeta/element-labels').open({ id, name: 'Etikettprov' }, walls);
      assert.equal(out.labels, 1);
      assert.ok(said.includes(t('labels.without', { n: walls.length - 1 })), said);
      const pdf = new TextDecoder('latin1').decode(await got[0].blob.arrayBuffer());
      assert.ok(/\.pdf$/.test(got[0].name) && pdf.startsWith('%PDF') && (pdf.match(/\/Type\s*\/Page\b(?!s)/g) || []).length === 1);
      // The same dialog for the doors, with links that open them in the app (P-222).
      overlays.dialog.open = async (o) => {
        document.body.appendChild(o.body);
        const set = (key, value) => { const el = /** @type {any} */ (o.body.querySelector(`dm-select[data-labels="${key}"]`)); el.value = value; el.dispatchEvent(new Event('change')); };
        assert.equal(/** @type {any} */ (o.body.querySelector('dm-select[data-labels="what"]')).value, 'rooms', 'nothing marked: the rooms');
        set('what', 'doors'); set('kind', 'link');
        said = o.body.querySelector('[data-labels-count]').textContent; o.body.remove();
        return true;
      };
      const doors = (await engine.exec("select count(*) from data where typ = 'IfcDoor'"))[0].values[0][0];
      const linked = await D.require('ui/bearbeta/element-labels').open({ id, name: 'Etikettprov' }, []);
      assert.ok(said.includes(t('labels.link.help')) && (doors ? linked.labels === doors && got.length === 2 : linked === null), `${doors} doors: ${JSON.stringify(linked)}`);
      return 'ok';
    } finally { overlays.dialog.open = ask; files.download = download; if (id) await datasets.remove(id).catch(() => {}); }
  }, 120000);
})();
