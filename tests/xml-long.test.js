// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Long XML files (P-1076): io/xml-scan's documentOf gives the document DOMParser gives, built in slices, and a GML, a LandXML and an IDS
 * file of several megabytes are read with the page let through over and over. Each test tells how long the page was held at most.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const scan = () => D.ensure(['import'], () => D.require('io/xml-scan'));

  /** What runs while something is read: how often the page got its turn, and the longest it waited for it (ms). */
  async function held(fn) {
    let turns = 0; let most = 0; let last = performance.now(); let on = true;
    const channel = new MessageChannel();
    channel.port1.onmessage = () => { const now = performance.now(); turns++; most = Math.max(most, now - last); last = now; if (on) channel.port2.postMessage(0); };
    channel.port2.postMessage(0);
    try { const out = await fn(); return { out, turns, most: Math.round(Math.max(most, performance.now() - last)) }; } finally { on = false; channel.port1.close(); }
  }

  /** The page was let through: it got its turn many times, or a computer that reads all of it in a moment never held it for long. */
  const letThrough = (/** @type {{turns: number, most: number}} */ x) => x.turns > 5 || x.most <= 100;

  test('xml long: documentOf builds the document DOMParser gives, namespaces and entities too, and tells a broken text', async (assert) => {
    const xml = await scan();
    const text = '\ufeff<?xml version="1.0"?><!-- note --><a:root xmlns:a="urn:a" xmlns="urn:b" a:id="1" name="Å &amp; &#228;"><item b="&lt;x&gt;">En <i>två</i> tre</item><a:item><![CDATA[<rå>]]></a:item><c xmlns=""/></a:root>';
    const flat = (el) => [el.nodeName, el.localName, el.namespaceURI, Array.from(el.attributes).map((x) => [x.name, x.namespaceURI, x.value]), el.textContent, Array.from(el.children).map(flat)];
    const whole = /** @type {Document} */ (await xml.documentOf(text)); const sliced = /** @type {Document} */ (await xml.documentOf(text, 0));
    assert.deepEqual(flat(sliced.documentElement), flat(whole.documentElement));
    assert.equal(sliced.getElementsByTagNameNS('urn:a', 'item').length, 1);
    for (const bad of ['', 'no xml', '<a><b></a></b>', '<a>', '<x:a/>', '<a/><b/>']) assert.deepEqual([await xml.documentOf(bad), await xml.documentOf(bad, 0)], [null, null], bad);
    return 'ok';
  });

  test('xml long: a GML file of several megabytes is read and made a table with the page let through', async (assert) => {
    const { read, preview } = await D.ensure(['import'], () => D.require('io/importers/gml'));
    const n = 12000; const parts = [];
    for (let i = 0; i < n; i++) parts.push(`<gml:featureMember><app:yta gml:id="y${i}"><app:namn>Yta ${i} &amp; co</app:namn><app:kod>${i % 7}</app:kod><app:geom><gml:Polygon srsName="urn:ogc:def:crs:EPSG::3006"><gml:exterior><gml:LinearRing><gml:posList>${[0, 1, 2, 3, 0].map((k) => `${6580000 + i + (k === 1 || k === 2 ? 9 : 0)}.125 ${674000 + (k > 1 ? 9 : 0)}.25`).join(' ')}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></app:geom></app:yta></gml:featureMember>`);
    const text = `<gml:FeatureCollection xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:app="urn:app">${parts.join('\n')}</gml:FeatureCollection>`;
    const got = await held(() => read(text));
    assert.equal(got.out.features.length, n); assert.equal(got.out.features[7].props.namn, 'Yta 7 & co');
    assert.deepEqual(got.out.features[0].geometry.coordinates[0][0], [674000.25, 6580000.125]);
    const table = await held(() => preview(new File([text], 'ytor.gml'), {}));
    assert.equal(table.out.totalRows, n);
    assert.ok(letThrough(got) && letThrough(table), `the page got its turn ${got.turns} and ${table.turns} times, held at most ${got.most} and ${table.most} ms`);
    return `${(text.length / 1e6).toFixed(1)} MB, held at most ${got.most} and ${table.most} ms`;
  }, 60000);

  test('xml long: a LandXML surface of 60 000 triangles is read with the page let through, its outline a square', async (assert) => {
    const { read } = await D.ensure(['import'], () => D.require('io/importers/landxml'));
    const side = 174; const pts = []; const faces = []; const id = (r, c) => r * side + c + 1;
    for (let r = 0; r < side; r++) for (let c = 0; c < side; c++) {
      pts.push(`<P id="${id(r, c)}">${6580000 + r}.5 ${674000 + c}.5 ${((r * 7 + c * 3) % 50) / 10}</P>`);
      if (r + 1 < side && c + 1 < side) faces.push(`<F>${id(r, c)} ${id(r, c + 1)} ${id(r + 1, c + 1)}</F><F>${id(r, c)} ${id(r + 1, c + 1)} ${id(r + 1, c)}</F>`);
    }
    const text = `<?xml version="1.0"?><LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2"><Surfaces><Surface name="Mark"><Definition surfType="TIN"><Pnts>${pts.join('')}</Pnts><Faces>${faces.join('')}</Faces></Definition></Surface></Surfaces></LandXML>`;
    const got = await held(() => read(text));
    assert.equal(got.out.surfaces[0].faces.length, 2 * (side - 1) * (side - 1));
    const row = got.out.rows[0]; const outline = JSON.parse(row[got.out.columns.indexOf('geometry')]);
    assert.deepEqual([outline.type, outline.coordinates.length, outline.coordinates[0].length], ['Polygon', 1, 4 * (side - 1) + 1]);
    assert.ok(letThrough(got), `the page got its turn ${got.turns} times, held at most ${got.most} ms`);
    return `${(text.length / 1e6).toFixed(1)} MB, held at most ${got.most} ms`;
  }, 60000);

  test('xml long: an IDS file of several megabytes is linted one specification at a time, with the findings of the whole', async (assert) => {
    const lint = await D.ensure(['issues'], () => D.require('data/ids-lint'));
    const spec = (i) => `<specification name="Krav ${i}" ifcVersion="IFC4"><applicability minOccurs="0" maxOccurs="unbounded"><entity><name><simpleValue>${i % 50 ? 'IFCWALL' : 'IFCWAL'}</simpleValue></name></entity></applicability><requirements><property dataType="IFCLABEL" cardinality="required"><propertySet><simpleValue>Eget_${i}</simpleValue></propertySet><baseName><simpleValue>Namn ${i}</simpleValue></baseName></property></requirements></specification>`;
    const n = 6000; const text = `<ids xmlns="http://standards.buildingsmart.org/IDS"><info><title>Stor</title></info><specifications>${Array.from({ length: n }, (_, i) => spec(i)).join('')}</specifications></ids>`;
    const tables = await lint.tables();
    const got = await held(() => lint.lint(text));
    assert.equal(got.out.specifications, n);
    const short = lint.check(`<ids xmlns="http://standards.buildingsmart.org/IDS"><info><title>Kort</title></info><specifications>${Array.from({ length: 50 }, (_, i) => spec(i)).join('')}</specifications></ids>`, tables);
    assert.deepEqual(got.out.findings.filter((f) => f.nr <= 50), short.findings, 'the same findings as read whole');
    assert.ok(got.out.findings.filter((f) => f.severity === 'error').length >= n / 50, 'the misspelt class in every fiftieth');
    assert.ok(letThrough(got), `the page got its turn ${got.turns} times, held at most ${got.most} ms`);
    return `${(text.length / 1e6).toFixed(1)} MB, held at most ${got.most} ms`;
  }, 60000);
})();
