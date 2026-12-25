// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the georeference's diagnosis (B-201): data/georef diagnose with the core's codes and limits, on small hand-written files
 * in the shapes real exports have (an architect's file whose IfcSite is turned beside a conversion that turns nothing, a services
 * file with the same turn in the IfcSite and in TrueNorth and no conversion, a structural file with neither), TrueNorth, IFC2X3's
 * property sets and units; and data/federation compareGeoref, with the conversion given to a link. In Bearbeta the section
 * Georeferering with its steps into each file's own change set, the line in Exportera and Dela, and with ?python=1 that a model and
 * its links stay on their places on the map when all are made native. In Kontrollera the card Georeferering, which tells the same.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const DEG = Math.PI / 180;

  /**
   * A small IFC file. @param {{schema?: string, mm?: boolean, foot?: boolean, site?: {rot?: number, x?: number, y?: number, z?: number, tilt?: boolean}, north?: number, latLon?: boolean|'preset',
   *   conv?: {e: number, n: number, h?: number, rot?: number, scale?: string, crs?: string, unit?: 'm'|'mm'|''}, on?: 'project'|'site', second?: 'none'|'same'|'other', buildingAt?: number, spaced?: boolean}} [o]
   *   lengths in the file's unit; on: IFC2X3's property sets and what they are on; second: a second parent context and its conversion
   */
  function file(o = {}) {
    const lines = []; let id = 10;
    const add = (text) => { id += 1; lines.push(o.spaced ? `#${id} = ${text};` : `#${id}=${text};`); return '#' + id; };
    const real = (v) => { const s = String(Math.round(v * 1e15) / 1e15); return /[.e]/.test(s) ? s.toUpperCase() : s + '.'; };
    const direction = (deg) => add(`IFCDIRECTION((${real(Math.cos(deg * DEG))},${real(Math.sin(deg * DEG))},0.))`);
    const metre = add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)');
    const unit = o.mm ? add('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)') : o.foot ? add(`IFCCONVERSIONBASEDUNIT(#1,.LENGTHUNIT.,'FOOT',${add(`IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(0.3048),${metre})`)})`) : metre;
    const units = add(`IFCUNITASSIGNMENT((${unit}))`);
    const origin = add('IFCCARTESIANPOINT((0.,0.,0.))');
    const world = add(`IFCAXIS2PLACEMENT3D(${origin},$,$)`);
    const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${world},${o.north === undefined ? '$' : add(`IFCDIRECTION((${real(Math.sin(o.north * DEG))},${real(Math.cos(o.north * DEG))}))`)})`);
    const second = o.second ? add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Plan',2,1.E-05,${world},$)`) : '';
    const project = add(`IFCPROJECT('p',$,'Projekt',$,$,$,$,(${context}${second ? ',' + second : ''}),${units})`);
    const at = o.site || {};
    const up = at.tilt ? add('IFCDIRECTION((0.,0.1,0.99))') : '$';
    const place = add(`IFCLOCALPLACEMENT($,${add(`IFCAXIS2PLACEMENT3D(${add(`IFCCARTESIANPOINT((${real(at.x || 0)},${real(at.y || 0)},${real(at.z || 0)}))`)},${up},${at.rot ? direction(at.rot) : '$'})`)})`);
    // A name with a semicolon, brackets and a doubled quote: strings are read as strings.
    const site = add(`IFCSITE('s',$,'Tomten; (''A'')',$,$,${place},$,$,.ELEMENT.,${o.latLon === 'preset' ? '(42,12,46,799999),(-71,-1,-58,-799999)' : o.latLon ? '(60,10,0,0),(24,55,0,0)' : '$,$'},$,$,$)`);
    const building = add(`IFCBUILDING('b',$,'Huset',$,$,${add(`IFCLOCALPLACEMENT(${place},${add(`IFCAXIS2PLACEMENT3D(${add(`IFCCARTESIANPOINT((${real(o.buildingAt || 0)},0.,0.))`)},$,$)`)})`)},$,$,.ELEMENT.,$,$,$)`);
    add(`IFCRELAGGREGATES('r1',$,$,$,${project},(${site}))`);
    add(`IFCRELAGGREGATES('r2',$,$,$,${site},(${building}))`);
    const c = o.conv;
    if (c) {
      const rot = (c.rot || 0) * DEG; const crs = c.crs === undefined ? 'EPSG:3006' : c.crs; const scale = c.scale === undefined ? (o.mm ? '0.001' : '1.') : c.scale;
      const values = [real(c.e), real(c.n), real(c.h || 0), real(Math.cos(rot)), real(Math.sin(rot)), scale];
      if (o.on) {
        const single = (name, value) => add(`IFCPROPERTYSINGLEVALUE('${name}',$,${value},$)`);
        const sets = [add(`IFCPROPERTYSET('m',$,'ePSet_MapConversion',$,(${['Eastings', 'Northings', 'OrthogonalHeight', 'XAxisAbscissa', 'XAxisOrdinate', 'Scale'].map((name, i) => single(name, `${i < 3 ? 'IFCLENGTHMEASURE' : 'IFCREAL'}(${values[i]})`)).join(',')}))`),
          add(`IFCPROPERTYSET('c',$,'ePSet_ProjectedCRS',$,(${single('Name', `IFCLABEL('${crs}')`)}))`)];
        for (const set of sets) add(`IFCRELDEFINESBYPROPERTIES('d',$,$,$,(${o.on === 'site' ? site : project}),${set})`);
      } else {
        const mapUnit = c.unit === '' ? '$' : c.unit === 'mm' ? add('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)') : metre;
        const target = add(`IFCPROJECTEDCRS('${crs}',$,'D',$,$,$,${mapUnit})`);
        add(`IFCMAPCONVERSION(${context},${target},${values.join(',')})`);
        if (o.second === 'same') add(`IFCMAPCONVERSION(${second},${target},${values.join(',')})`);
        if (o.second === 'other') add(`IFCMAPCONVERSION(${second},${target},1.,${values.slice(1).join(',')})`);
      }
    }
    return `ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('${o.schema || (o.on ? 'IFC2X3' : 'IFC4')}'));\nENDSEC;\nDATA;\n${lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
  }
  /** The three parts of one building as three programs export them, one turn of -60.6° in the IfcSite of two of them. */
  const HELSINKI = { e: 25493950, n: 6677600, h: 5, crs: 'EPSG 3879' };
  const ark = () => file({ conv: HELSINKI, site: { rot: -60.6 }, north: 0, latLon: true });
  const ele = () => file({ mm: true, site: { rot: -60.6 }, north: -60.6 });
  const struc = () => file({ mm: true });
  const codes = (d) => d.findings.map((f) => f.code);
  const finding = (d, code) => d.findings.find((f) => f.code === code);
  const close = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
  const georef = () => D.require('data/georef');
  const fed = () => D.require('data/federation');

  test('georef diagnosis: an IfcSite turned beside the conversion, the turn repeated in TrueNorth, and no georeference (B-201)', async (assert) => {
    const a = georef().diagnose(ark());
    assert.equal(a.level, 50);
    assert.deepEqual([a.place.crs, a.place.eastings, a.place.northings, a.place.height], ['EPSG 3879', 25493950, 6677600, 5]);
    assert.ok(close(a.site.rotation, -60.6) && !a.site.tilted && a.movable, 'the site\'s turn: ' + a.site.rotation);
    assert.deepEqual([a.trueNorth.agrees, close(a.trueNorth.difference, 0, 0.1)], [true, true]);
    assert.deepEqual(codes(a), ['crs_name', 'site_rotated']);
    assert.deepEqual([finding(a, 'site_rotated').level, finding(a, 'site_rotated').fix], ['warn', 'normalize'], 'the step moves it');
    const e = georef().diagnose(ele());
    assert.deepEqual([e.level, e.place, e.placement, e.unit], [40, null, null, 0.001]);
    assert.ok(close(e.trueNorth.rotation, -60.6) && e.trueNorth.agrees === null, 'TrueNorth read, nothing to agree with');
    assert.deepEqual(codes(e), ['no_map_conversion', 'site_rotated', 'no_latitude', 'true_north_repeats_site']);
    assert.equal(finding(e, 'site_rotated').level, 'info', 'without a conversion there is nowhere to move it');
    const s = georef().diagnose(struc());
    assert.deepEqual([s.level, codes(s).join(), s.trueNorth, s.site.rotation], [0, 'no_map_conversion,no_latitude', null, 0]);
    assert.equal(finding(s, 'no_map_conversion').fix, 'place', 'Placera på kartan');
    // The statements the diagnosis reads, in the file's stead: the same answer.
    const head = georef().headOf(ark());
    assert.ok(head.length < ark().length);
    assert.deepEqual(georef().diagnose(head), a);
    assert.deepEqual(georef().placementOf(head), georef().placementOf(ark()));
    // A large file is read in a worker, with the same answer, and the caller keeps its bytes.
    const big = new TextEncoder().encode(ark().replace('DATA;', 'DATA;\n' + '/* fill */\n'.repeat(150000)));
    assert.ok(big.length > 1024 * 1024);
    const links = await D.ensure(['draw'], () => D.require('data/model-links'));
    assert.equal(await links.headOfBytes(big), head);
    assert.ok(big.length > 1024 * 1024, 'not handed over');
    assert.deepEqual(codes(georef().diagnose(file({ conv: HELSINKI, site: { rot: -60.6 }, north: 0, latLon: true, spaced: true }))), codes(a), 'ids written "#12 ="');
    assert.deepEqual([georef().diagnose('').level, codes(georef().diagnose('')).join()], [0, 'no_map_conversion'], 'an empty text');
    // The system by its name (P-573): what it stands for is said with it, and '' when the app does not know it.
    const named = (crs) => finding(georef().diagnose(file({ conv: { e: 1, n: 2, crs } })), 'crs_name');
    assert.deepEqual(['SWEREF 99 TM', 'EPSG 3879', 'SWEREF 99'].map((x) => named(x).epsg), ['EPSG:3006', 'EPSG:3879', '']);
    assert.equal(named('EPSG:3006'), undefined);
    return 'ok';
  });

  /** A large file's bytes: `text` with statements put in on both sides of its map conversion, which then stands in the middle. @param {string} text @param {number} size */
  function padded(text, size) {
    const enc = new TextEncoder();
    const at = text.lastIndexOf('\n', text.indexOf('IFCMAPCONVERSION(')) + 1; const end = text.indexOf('\n', at) + 1;
    const fill = enc.encode("#99=IFCPROPERTYSINGLEVALUE('It''s; fill',$,IFCREAL(1.),$);\n".repeat(20000));
    const [head, conv, tail] = [text.slice(0, at), text.slice(at, end), text.slice(end)].map((x) => enc.encode(x));
    const n = Math.ceil(size / 2 / fill.length);
    const out = new Uint8Array(head.length + conv.length + tail.length + 2 * n * fill.length); let to = 0;
    const put = (x) => { out.set(x, to); to += x.length; };
    put(head); for (let i = 0; i < n; i++) put(fill); put(conv); for (let i = 0; i < n; i++) put(fill); put(tail);
    return out;
  }

  test('georef diagnosis: all of a file over 64 MB is read, in a worker, with its progress, and can be stopped (P-572)', async (assert) => {
    const links = await D.ensure(['draw'], () => D.require('data/model-links'));
    const text = file({ conv: HELSINKI, site: { rot: -60.6 }, north: 0, latLon: true });
    const big = padded(text, 68 * 1024 * 1024); const size = big.length;
    assert.ok(size > 64 * 1024 * 1024);
    /** @type {number[]} */ const shares = [];
    const head = await links.headOfBytes(big, { onProgress: (x) => shares.push(x) });
    assert.equal(head, georef().headOf(text), 'the conversion in the middle, and what it refers to at the ends');
    assert.equal(georef().placementOf(head).eastings, HELSINKI.e);
    assert.equal(big.length, size, 'the caller keeps its bytes');
    assert.ok(shares.length >= 16 && shares.every((x, i) => x > 0 && x <= 1 && (!i || x > shares[i - 1])), 'read in pieces: ' + shares.length);
    // Ids written "#12 =", references that go backwards over many pieces, and IFC2X3's sets.
    const spaced = file({ conv: HELSINKI, site: { rot: -60.6 }, north: 0, spaced: true });
    assert.equal(await links.headOfBytes(padded(spaced, 9 * 1024 * 1024)), georef().headOf(spaced));
    const stop = new AbortController(); const live = D.workers.list().length;
    const reading = links.headOfBytes(big, { signal: stop.signal, onProgress: () => stop.abort() });
    assert.equal(await reading.then(() => '', (err) => err.name), 'AbortError');
    assert.ok(D.workers.list().length <= live, 'its worker ended'); // another one that was idle may have ended meanwhile
    return 'ok';
  }, 120000);

  test('georef diagnosis: those who ask for a model\'s georeference share one reading, which stops when all have (P-572)', async (assert) => {
    const links = await D.ensure(['draw'], () => D.require('data/model-links'));
    const datasets = D.require('data/datasets'); const model = D.require('data/model');
    const made = await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls: 1 })], 'stor.ifc'), { format: 'model' }, null, 'Stor');
    const own = model.original; let reads = 0;
    const big = padded(file({ conv: HELSINKI }), 12 * 1024 * 1024);
    model.original = async () => { reads++; return { name: 'stor.ifc', bytes: big }; };
    try {
      const stop = new AbortController(); /** @type {number[]} */ const shares = [];
      const first = links.georefOf(made.id, { signal: stop.signal, onProgress: (x) => { shares.push(x); stop.abort(); } });
      const second = links.georefOf(made.id);
      assert.equal(await first.then(() => '', (err) => err.name), 'AbortError');
      assert.equal((await second).host.placement.eastings, HELSINKI.e, 'the other one still gets it');
      assert.ok(reads === 1 && shares.length === 1, 'read once: ' + reads);
      await links.georefOf(made.id);
      assert.equal(reads, 1, 'kept');
      // Past the time given the dialog shows it, and Avbryt stops it.
      const ui = D.require('ui/overlays');
      const asked = ui.dialog.waiting({ title: 'Läser', label: 'Läser filen', after: 0 }, (signal, onProgress) => new Promise((_resolve, reject) => { onProgress(0.4); signal.addEventListener('abort', () => reject(new Error('stopped'))); }));
      for (let i = 0; i < 100 && !document.querySelector('dialog[open] [data-waiting]'); i++) await new Promise((r) => setTimeout(r, 20));
      const bar = document.querySelector('dialog[open] [data-waiting]');
      assert.equal(bar && bar.getAttribute('value'), '40');
      /** @type {HTMLElement} */ (bar.closest('dialog').querySelector('.dm-dialog-actions button')).click();
      assert.equal(await asked, undefined, 'stopped');
      assert.equal(await ui.dialog.waiting({ title: 'Läser', label: 'Läser filen' }, async () => 7), 7, 'quick: no dialog');
      assert.ok(!document.querySelector('dialog[open]'));
    } finally { model.original = own; await datasets.remove(made.id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('georef diagnosis: TrueNorth against the conversion, the site\'s offset and tilt, contexts, units and a building far away', async (assert) => {
    const of = (o, extra) => georef().diagnose(file(Object.assign({ latLon: true }, o)), extra);
    const at = (rot) => ({ e: 674000, n: 6580000, rot });
    assert.deepEqual(codes(of({ conv: at(30), north: 30 - 2.63 })), [], 'agrees: nothing deviates');
    const grid = of({ conv: at(30), north: 30 });
    assert.deepEqual([codes(grid).join(), grid.findings[0].level, grid.findings[0].fix], ['true_north_is_grid', 'info', 'normalize'], 'the map\'s north is told, and is no fault');
    const twice = of({ conv: at(30), north: -20 });
    assert.deepEqual([codes(twice).join(), twice.findings[0].level, twice.findings[0].fix], ['double_rotation', 'error', 'normalize']);
    assert.ok(close(twice.trueNorth.difference, -50 + 2.63, 0.05) && twice.trueNorth.agrees === false);
    assert.equal(codes(of({ conv: at(30), north: 0 })).join(), 'true_north_disagrees', 'TrueNorth says straight up');
    assert.equal(codes(of({ conv: at(0), north: 12 })).join(), 'true_north_disagrees');
    assert.deepEqual(codes(of({ north: 12 })), ['no_map_conversion', 'true_north_only']);
    assert.deepEqual(codes(of({ conv: at(0), north: -2.6 })), [], 'within a tenth of a degree');
    assert.equal(codes(of({ conv: at(30), north: 27 })).join(), 'true_north_disagrees', 'a little off is no second turn');
    const moved = of({ mm: true, conv: at(0), site: { x: 3000, y: 4000 } });
    assert.equal(codes(moved).join(), 'site_offset');
    assert.ok(close(moved.findings[0].distance, 5) && close(moved.site.offset[1], 4), 'metres from a millimetre file');
    const tilted = of({ conv: at(0), site: { tilt: true, rot: 10 } });
    assert.ok(codes(tilted).includes('site_tilted') && !tilted.movable, 'a tilt goes into no conversion');
    assert.equal(finding(tilted, 'site_rotated').fix, null, 'so no step is offered');
    assert.deepEqual([codes(of({ conv: at(0), second: 'none' })).join(), codes(of({ conv: at(0), second: 'same' })).join(), codes(of({ conv: at(0), second: 'other' })).join()], ['contexts_differ', '', 'contexts_differ']);
    assert.equal(codes(of({ mm: true, conv: Object.assign(at(0), { scale: '1.' }) })).join(), 'scale_unit');
    assert.equal(codes(of({ mm: true, conv: Object.assign(at(0), { scale: '0.0009996' }) })).join(), 'scale.grid');
    assert.deepEqual(codes(of({ mm: true, conv: Object.assign(at(0), { unit: '' }) })), [], 'no MapUnit: metres, as exporters mean it');
    assert.deepEqual(codes(of({ foot: true, conv: Object.assign(at(0), { scale: '0.3048' }) })), [], 'a file in feet');
    const mm = georef().placementOf(file({ mm: true, conv: { e: 674000000, n: 6580000000, scale: '1.', unit: 'mm' } }));
    assert.deepEqual([mm.eastings, mm.northings, mm.scale], [674000, 6580000, 1], 'a map in millimetres, read in metres');
    assert.equal(codes(of({ conv: at(0), buildingAt: 5000 })).join(), 'far_from_origin');
    assert.equal(codes(of({ conv: at(0) }, { bounds: { min: [2000, 0, 0], max: [2010, 10, 5] } })).join(), 'far_from_origin', 'by the drawn extent');
    // The checks of Placera på kartan are as they were.
    assert.deepEqual(georef().checks(file({ conv: at(0) })).findings.map((f) => f.code), ['map']);
    assert.deepEqual(georef().checks(file({ latLon: true })).findings.map((f) => f.code), ['site']);
    return 'ok';
  });

  test('georef diagnosis: a latitude and longitude a program wrote for want of one is no place of the building, as in the BIM4LCA services file (P-568)', async (assert) => {
    const words = (await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/georef-section'))).words;
    const t = D.require('ui/i18n').t;
    const e = georef().diagnose(file({ mm: true, site: { rot: -60.6 }, north: -60.6, latLon: 'preset' }));
    assert.deepEqual(codes(e), ['no_map_conversion', 'site_rotated', 'latlon_preset', 'true_north_repeats_site']);
    assert.equal(words.sentence(e), t('georef.state.preset'));
    assert.equal(words.sentence(georef().diagnose(file({ latLon: true }))), t('georef.state.latlon'), 'a place of its own');
    const placed = georef().diagnose(file({ conv: HELSINKI, latLon: 'preset' }));
    assert.deepEqual([finding(placed, 'latlon_preset').level, words.sentence(placed)], ['info', t('georef.state.ok', { crs: 'EPSG:3879' })], 'the conversion places the model');
    // The map's north in TrueNorth is told in the model's own lines, with both angles, once the core has a step that writes true north.
    const grid = words.list(georef().diagnose(file({ conv: { e: 674000, n: 6580000, rot: 30 }, north: 30, latLon: true })), 0);
    assert.equal(!!grid && [30, 27.37].every((v) => grid.textContent.includes(D.require('ui/i18n').formatNumber(v))) && !!grid.querySelector('[data-georef-finding="true_north_is_grid"].dm-help'), words.writesTrue());
    assert.equal(words.list(e, 1).querySelectorAll('li').length, 1, 'a linked file\'s lines: what deviates, not what is only information');
    return 'ok';
  });

  test('georef: the map place of a photo and of the sun also from IFC2X3\'s sets, IfcRigidOperation and a system in IfcWellKnownText alone (P-1365, P-1044)', async (assert) => {
    const pc = await D.ensure(['kontrollera'], () => D.require('data/plan-check')); const g = georef(); const sun = D.require('data/sun');
    const unit = "#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);\n#2=IFCUNITASSIGNMENT((#1));\n#3=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,$,$);\n";
    const near = (x, y) => Math.abs(x - y) < 1e-6; const at = (place) => place.toTM(10, 0);
    // Its Scale is the file's millimetre: ten metres of the model are ten on the map, also where the exporter wrote 1.
    const mapped = (name, wkt, scale) => `${unit}#5=IFCPROJECTEDCRS(${name},$,$,$,$,$,$);\n#6=IFCMAPCONVERSION(#3,#5,850000.,7300000.,$,0.,1.,${scale});\n${wkt ? `#7=IFCWELLKNOWNTEXT('${wkt}',#5);\n` : ''}`;
    for (const scale of ['0.001', '1.', '$']) { const p = at(pc.placementOf(mapped("'EPSG:3006'", '', scale))); assert.ok(near(p[0], 850000) && near(p[1], 7300010), scale + ': ' + p); }
    // The system: the Name where it is known, else the entity's, by its own code or its name, and its heights.
    const tm = 'PROJCRS["min",BASEGEOGCRS["SWEREF99",ID["EPSG",4619]],ID["EPSG",3006]]'; const crs = (name, wkt) => { const p = g.placementOf(g.headOf(mapped(name, wkt, '$'))); return [p.crs, p.vertical]; };
    assert.deepEqual([crs('$', tm), crs("'Lokalt'", tm), crs("'EPSG:3008'", tm), crs("'Lokalt'", ''), crs('$', 'PROJCRS["Eget nat",CS[1]]'), crs('$', `COMPOUNDCRS["x",${tm},VERTCRS["RH2000",ID["EPSG",5613]]]`)],
      [['EPSG:3006', ''], ['EPSG:3006', ''], ['EPSG:3008', ''], ['Lokalt', ''], ['Eget nat', ''], ['EPSG:3006', 'EPSG:5613']]);
    // Moved and not turned, the map's north is still not the compass's.
    const rigid = `${unit}#5=IFCPROJECTEDCRS('EPSG:3006','SWEREF 99 TM; RH 2000',$,$,$,$,$);\n#6=IFCRIGIDOPERATION(#3,#5,IFCLENGTHMEASURE(850000.),IFCLENGTHMEASURE(7300000.),12.);\n`;
    const north = g.northOf(rigid); assert.ok(north.from === 'map' && north.rotation === 0 && north.convergence > 5 && north.convergence < 9, JSON.stringify(north));
    const placed = pc.placementOf(rigid); assert.ok(near(at(placed)[0], 850010) && placed.z0 === 12); assert.ok(sun.placeIn(rigid, null).lat > 65 && g.placementOf(rigid) === null, 'the sun has its place');
    assert.deepEqual(g.northOf(rigid.replace(/IFCLENGTHMEASURE/g, 'IFCPLANEANGLEMEASURE')), { rotation: 0, convergence: 0, from: 'map' }, 'degrees: true north');
    const x3 = pc.placementOf([['Eastings', 'IFCLENGTHMEASURE(850000.)'], ['Northings', 'IFCLENGTHMEASURE(7300000.)'], ['XAxisAbscissa', 'IFCREAL(0.)'], ['XAxisOrdinate', 'IFCREAL(1.)']].map(([n, v], i) => `#${10 + i}=IFCPROPERTYSINGLEVALUE('${n}',$,${v},$);`)
      .concat("#15=IFCPROPERTYSET('0abc',$,'ePSet_MapConversion','Kartan; prov',(#10,#11,#12,#13));", "#16=IFCPROPERTYSINGLEVALUE('Name',$,IFCLABEL('EPSG:3006'),$);", "#17=IFCPROPERTYSET('0abd',$,'ePSet_ProjectedCRS',$,(#16));").join('\n'));
    assert.ok(near(at(x3)[0], 850000) && near(at(x3)[1], 7300010) && x3.z0 === null, 'IFC2X3: ' + at(x3));
    // The photos' north for a model of the workspace.
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 1 }).replace(/ENDSEC;(\s*)END-ISO/, (_m, a) => rigid.split('\n').slice(3).join('\n').replace(/#5\b/g, '#99005').replace(/#6\b/g, '#99006').replace('#3,', '$,') + 'ENDSEC;' + a + 'END-ISO');
    const made = await D.require('io/import').run(new File([text], 'flyttad.ifc'), { format: 'model' }, null, 'Flyttad');
    try {
      const { north: n, project } = await D.require('data/model-plans').northFor(made);
      assert.ok(n.from === 'map' && n.eastings === 850000 && n.scale === 1 && n.convergence > 5 && n.convergence < 9 && project && n.at.lat > 65, JSON.stringify(n));
    } finally { await D.require('data/datasets').remove(made.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  /** Places with the meridian convergence their coordinates have: [name, longitude, latitude, EPSG, degrees]. */
  const PLACES = [['Kiruna', 20.225, 67.856, 3006, 4.85], ['Haparanda', 24.137, 65.835, 3006, 8.35], ['Medelmeridianen', 15, 60, 3006, 0], ['Kiruna, 20 15', 20.225, 67.856, 3016, -0.02], ['Haparanda, 23 15', 24.137, 65.835, 3018, 0.81]];
  test('georef: TrueNorth is true north and not the map\'s, at Kiruna, Haparanda and the central meridian, in IFC2X3, IFC4 and IFC4X3 (F662 a)', async (assert) => {
    const geo = D.require('data/geo'); const camera = D.require('data/photo-camera');
    const { sun, plan, volumes } = await D.ensure(['kontrollera'], () => ({ sun: D.require('data/sun'), plan: D.require('data/plan-check'), volumes: D.require('data/plan-volumes') }));
    for (const [name, lon, lat, code, gamma] of PLACES) {
      const [e, n] = /** @type {number[]} */ (geo.fromWgs84(lon, lat, code)); const crs = 'EPSG:' + code;
      const got = Number(georef().convergence(crs, e, n));
      assert.ok(close(got, gamma, 0.03), `${name}: the convergence ${got}`);
      // The formula the core reckons with says the same.
      const lon0 = geo.SWEREF_ZONES[code].lon0;
      assert.ok(close(got, Math.atan(Math.tan((lon - lon0) * DEG) * Math.sin(lat * DEG)) / DEG, 0.002), `${name}: the formula`);
      for (const [schema, on] of /** @type {any[]} */ ([['IFC2X3', 'project'], ['IFC4', undefined], ['IFC4X3_ADD2', undefined]])) for (const rot of [0, 30]) {
        const of = (north, more) => file(Object.assign({ schema, on, conv: { e, n, rot, crs }, north, latLon: true }, more));
        const right = georef().diagnose(of(rot - got));
        assert.deepEqual([codes(right), right.trueNorth.agrees], [[], true], `${name} ${schema} ${rot}: true north is right`);
        const old = georef().diagnose(of(rot)); const far = Math.abs(gamma) > 0.1;
        assert.deepEqual([codes(old).join(), old.trueNorth.agrees], [far ? 'true_north_is_grid' : '', !far], `${name} ${schema} ${rot}: the map's north, as earlier versions wrote it`);
        if (far) assert.ok(close(old.findings[0].expected, rot - got, 1e-6) && old.findings[0].fix === 'normalize' && old.findings[0].level === 'info', 'said, and mended when asked');
        // Whatever TrueNorth says, sun and compass read the conversion with the convergence.
        for (const text of [of(rot - got), of(rot), of(undefined)]) {
          const north = /** @type {any} */ (georef().northOf(text)); const place = sun.placeIn(text, georef().placementOf(text));
          assert.ok(north.from === 'map' && close(north.convergence, got) && close(place.convergence, got) && close(place.rotation, rot), JSON.stringify([north, place]));
          assert.ok(close(camera.headingFromBearing(0, north), ((rot - got) % 360 + 360) % 360 > 180 ? rot - got : ((rot - got) % 360 + 360) % 360, 0.01) || close(camera.headingFromBearing(0, north), ((rot - got) % 360 + 360) % 360, 0.01), 'a photo towards true north');
        }
      }
    }
    // A system the app cannot convert: the file's own TrueNorth stands, and tells true north; another turn altogether is told.
    const strange = (north) => file({ conv: { e: 1000, n: 2000, rot: 30, crs: 'Kommunens nät' }, north, latLon: true }).replace("Tomten; (''A'')", 'Tomten');
    for (const north of [30, 27]) {
      const d = georef().diagnose(strange(north));
      assert.deepEqual([codes(d).filter((c) => /north|rotation/.test(c)), d.trueNorth.agrees, d.trueNorth.expected], [[], null, null], 'nobody can say');
      assert.ok(close(/** @type {any} */ (georef().northOf(strange(north))).convergence, 30 - north), 'true north as the file has it');
      const at = /** @type {any} */ (plan.placementOf(strange(north))); const a = at.toTM(0, 0); const b = at.toTM(0, 100);
      const p = geo.swerefToWgs84(a[0], a[1]); const q = geo.swerefToWgs84(b[0], b[1]);
      const heading = Math.atan2((q[0] - p[0]) * Math.cos(p[1] * DEG), q[1] - p[1]) / DEG;
      assert.ok(at.from === 'site' && close(heading, -north, 0.3), 'the model by its latitude and longitude lies towards true north: ' + heading);
    }
    assert.ok(codes(georef().diagnose(strange(-60))).includes('double_rotation'));
    // The model of a plan's volumes, which the app writes itself.
    const [e, n] = /** @type {number[]} */ (geo.fromWgs84(24.137, 65.835, 3006));
    const made = volumes.ifcText({ name: 'Plan', volumes: [{ name: 'h1', polys: [[[[e, n], [e + 20, n], [e + 20, n + 20], [e, n + 20], [e, n]]]], bottom: 0, height: 8, area: { row: {} }, texts: [] }] });
    const d = georef().diagnose(made);
    assert.ok(d.trueNorth && d.trueNorth.agrees && close(d.trueNorth.rotation, -8.35, 0.03) && !codes(d).some((c) => /north|rotation/.test(c)), 'the plan volumes: ' + JSON.stringify([d.trueNorth, codes(d)]));
    return 'ok';
  });

  test('georef diagnosis: IFC2X3\'s property sets, on the project and on the site', async (assert) => {
    const conv = { e: 25493950, n: 6677600, h: 2, rot: 15, crs: 'EPSG:3879' };
    const p = georef().diagnose(file({ on: 'project', conv, site: { rot: 10 } }));
    assert.deepEqual([p.level, p.schema, p.placement.source, p.place.crs, p.place.eastings], [50, 'IFC2X3', 'pset', 'EPSG:3879', 25493950]);
    assert.ok(close(p.place.rotation, 15), 'the set\'s turn');
    assert.deepEqual(codes(p), ['site_rotated', 'no_latitude']);
    assert.equal(finding(p, 'site_rotated').fix, 'normalize', 'the core moves it into the set');
    const s = georef().diagnose(file({ on: 'site', conv, north: 5, latLon: true }));
    assert.deepEqual(codes(s), ['psets_on_site', 'double_rotation']);
    assert.deepEqual(codes(georef().diagnose(file({ schema: 'IFC2X3', site: { rot: 5 }, north: 5, latLon: true }))), ['no_map_conversion', 'site_rotated', 'true_north_repeats_site']);
    return 'ok';
  });

  /** The conversion after normalize_georeference, as the core reckons it: the old one (or the one given) after the site's placement. */
  function normalized(d, given) {
    const c = given || d.placement; const r = c.rotation * DEG; const [x, y, z] = d.site.offset;
    return { crs: c.crs, eastings: c.eastings + Math.cos(r) * x - Math.sin(r) * y, northings: c.northings + Math.sin(r) * x + Math.cos(r) * y, height: c.height + z, rotation: c.rotation + d.site.rotation, scale: 1, scaleZ: 1 };
  }
  /** A point in the site's own coordinates (metres) on the map: after the site's placement and the conversion. */
  function onMap(place, site, [x, y]) {
    const s = site.rotation * DEG;
    return georef().toMap(place, site.offset[0] + Math.cos(s) * x - Math.sin(s) * y, site.offset[1] + Math.sin(s) * x + Math.cos(s) * y);
  }

  test('georef compared: mixed, the same, in conflict and in different systems, and the conversion given to a link', async (assert) => {
    const host = georef().diagnose(ark()); const links = [georef().diagnose(ele()), georef().diagnose(struc())];
    const cmp = fed().compareGeoref(host, links);
    assert.deepEqual([cmp.state, cmp.links.map((l) => l.state).join(), cmp.links[0].missing], ['mixed', 'mixed,mixed', 'link']);
    for (const l of cmp.links) assert.deepEqual(l.give, { crs: 'EPSG:3879', eastings: 25493950, northings: 6677600, height: 5, rotation: 0 }, 'the host\'s conversion as it is, its code written as bSI asks');
    // All three made native: every point keeps its place on the map, and the map then puts the links where they lay.
    const still = { rotation: 0, offset: [0, 0, 0], tilted: false };
    const after = [host].concat(links).map((d, i) => ({ d, was: i ? cmp.links[i - 1].give : host.placement, now: normalized(d, i ? cmp.links[i - 1].give : null) }));
    for (const x of after) for (const p of [[0, 0], [12, 0], [3, 40]]) {
      const [e, n] = onMap(x.was, x.d.site, p); const [e2, n2] = onMap(x.now, still, p);
      assert.ok(close(e, e2, 1e-6) && close(n, n2, 1e-6), 'the same place on the map: ' + [e - e2, n - n2]);
    }
    const native = (x) => Object.assign({}, x.d, { placement: x.now, site: still });
    const then = fed().compareGeoref(native(after[0]), after.slice(1).map(native));
    assert.deepEqual([then.links[0].state, close(then.links[0].distance, 0)], ['same', true], 'the services file has the same turn');
    assert.deepEqual([then.links[1].state, then.links[1].level, close(then.links[1].rotation, 60.6)], ['conflict', 'info', true], 'the structure\'s geometry is turned already: only the map puts it right');
    // The host made native first: the link that carries the turn in its site can still be placed, the other can not be known.
    const late = fed().compareGeoref(native(after[0]), links, { moved: true });
    assert.ok(late.links[0].give && close(late.links[0].give.rotation, 0) && close(late.links[0].give.eastings, 25493950, 1e-3), 'the site\'s turn reckoned out: ' + JSON.stringify(late.links[0].give));
    assert.equal(late.links[1].give, null, 'no guess');
    // The other way about, as in the BIM4LCA office: the structure without a place, with the terrain that has one linked to it.
    const terrain = georef().diagnose(file({ conv: HELSINKI, site: { rot: 40.33 }, north: 0, latLon: true }));
    const office = fed().compareGeoref(links[1], [terrain]).links[0];
    assert.deepEqual([office.missing, office.give, office.take], ['host', null, { crs: 'EPSG:3879', eastings: 25493950, northings: 6677600, height: 5, rotation: 0 }], 'the link\'s conversion for the host, as they lie origin to origin');
    assert.equal(fed().compareGeoref(links[1], [native({ d: terrain, now: normalized(terrain, null) })], { movedLinks: [true] }).links[0].take, null, 'not after the link\'s site went into its conversion');
    assert.ok(cmp.links.every((l) => l.take === null), 'nothing for a host that has its own');
    // By the map.
    const at = (o) => georef().diagnose(file({ conv: Object.assign({ e: 1000, n: 2000 }, o) }));
    const near = fed().compareGeoref(at({}), [at({ e: 1000.5 }), at({ e: 1030, n: 2040, rot: 90 }), at({ e: 9000 }), at({ crs: 'EPSG:3879' }), at({ crs: 'EPSG 3006' }), null]);
    assert.deepEqual(near.links.map((l) => l.state + ':' + l.level), ['same:ok', 'conflict:info', 'conflict:warn', 'crs:warn', 'same:ok', 'mixed:warn']);
    assert.ok(close(near.links[1].distance, 50) && close(near.links[1].rotation, 90), 'by how much');
    assert.equal(near.links[5].give, null, 'a file that could not be read is given nothing');
    assert.equal(near.state, 'crs', 'the worst of them');
    assert.deepEqual([fed().compareGeoref(links[1], [links[0]]).state, fed().compareGeoref(links[1], [host]).links[0].missing], ['none', 'host']);
    // Nothing is given where it cannot be right: a system without a code, a grid scale, a tilted site.
    const give = (h, l) => fed().compareGeoref(h, [l]).links[0].give;
    // The map's coordinates in the site already, or a file round its own origin beside one that has them there: neither gets the other's conversion (G342, G344).
    const flat = { eastings: 0, northings: 0, height: 0, rotation: 0, scale: 1, scaleZ: 1, crs: 'EPSG:3006' };
    const lying = (placement, offset) => ({ placement, movable: true, findings: [], site: { rotation: 0, offset, tilted: false } });
    const far = [674000, 6580000, 12]; const conv = Object.assign({}, flat, { eastings: 674000, northings: 6580000 });
    assert.equal(give(lying(conv, [0, 0, 0]), lying(null, far)), null, 'not doubled');
    assert.equal(give(lying(flat, far), lying(null, [0, 0, 0])), null, 'not in the sea');
    assert.deepEqual([give(lying(flat, far), lying(null, far)).eastings, give(lying(conv, [0, 0, 0]), lying(null, [0, 0, 0])).eastings], [0, 674000], 'the same coordinates share it');
    assert.equal(give(at({ crs: 'SWEREF 99 TM' }), links[1]).crs, 'EPSG:3006', 'a name the app knows is given on as its code (P-573)');
    assert.equal(give(at({ crs: 'SWEREF 99' }), links[1]), null, 'a name that fits several systems is not');
    assert.equal(give(at({ scale: '0.9996' }), links[1]), null, 'a grid scale factor');
    assert.equal(give(at({}), georef().diagnose(file({ site: { tilt: true } }))), null, 'a tilted site');
    assert.deepEqual(['EPSG 3879', 'urn:ogc:def:crs:EPSG::3006', 'SWEREF 99 TM', 'SWEREF 99', ''].map(fed().epsgOf), ['EPSG:3879', 'EPSG:3006', 'EPSG:3006', '', '']);
    return 'ok';
  });

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  /**
   * The test house with its site turned 30 degrees and moved 5 m east, as some programs export one, with a map conversion that
   * turns nothing (`conv`) or none. @param {number} walls @param {boolean} conv
   */
  function turnedHouse(walls, conv) {
    const plain = D.require('tests/fixtures/ifc').ifcText({ walls, spaces: true });
    const site = /=IFCSITE\('[^']*',#\d+,'Tomten',\$,\$,#(\d+)/.exec(plain);
    const frame = new RegExp(`#${site[1]}=IFCLOCALPLACEMENT\\(\\$,#(\\d+)\\)`).exec(plain);
    const context = /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/.exec(plain);
    const lines = ['#900001=IFCDIRECTION((0.86602540378443865,0.5,0.));', '#900002=IFCCARTESIANPOINT((5000.,0.,0.));'];
    if (conv) lines.push('#900005=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', "#900003=IFCPROJECTEDCRS('EPSG:3006',$,'SWEREF99',$,$,$,#900005);", `#900004=IFCMAPCONVERSION(#${context[1]},#900003,674000.,6580000.,12.,1.,0.,0.001);`);
    return plain.replace(new RegExp(`(#${frame[1]}=IFCAXIS2PLACEMENT3D\\()#\\d+,(#\\d+),#\\d+\\)`), '$1#900002,$2,#900001)')
      .replace(/ENDSEC;\s*END-ISO-10303-21;/, lines.concat('ENDSEC;', 'END-ISO-10303-21;', '').join('\n'));
  }
  /**
   * The turned house as a host with a conversion, and the same with a third wall and no conversion linked to it; `back`: the other
   * way about.
   */
  async function federated(made, back = false) {
    const imports = D.require('io/import');
    const host = await imports.run(new File([turnedHouse(2, !back)], 'ark.ifc'), { format: 'model' }, null, 'Geohus A');
    made.push(host.id);
    const link = await imports.run(new File([turnedHouse(3, back)], 'k.ifc'), { format: 'model' }, null, 'Geohus K');
    made.push(link.id);
    await D.ensure(['draw'], () => D.require('data/model-links').write(host.id, [link.id]));
    return { host, link };
  }

  test('georef in Bearbeta: Exportera and Dela say it in a line that leads to Georeferering, whose buttons put the steps in each file\'s Ändringar (B-201)', async (assert) => {
    const datasets = D.require('data/datasets');
    const made = []; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:100vw; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const { host, link } = await federated(made);
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'both in the store');
      const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();
      shell.store.set({ selectedId: host.id });
      await shell.activate('dela');
      await waitFor(() => root.querySelector('[data-georef-note="turned"]'), 15000, 'the line in Dela');
      await shell.activate('exportera');
      const format = /** @type {any} */ (await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-select')).find((x) => (/** @type {any} */ (x).options || []).some((o) => o.value === 'model-original')), 10000, 'the formats'));
      format.value = 'model-properties'; format.dispatchEvent(new Event('change'));
      await wait(200);
      assert.ok(!root.querySelector('[data-georef-note="turned"]'), 'a table of properties says nothing');
      const again = /** @type {any} */ (Array.from(root.querySelectorAll('.dm-center dm-select')).find((x) => (/** @type {any} */ (x).options || []).some((o) => o.value === 'model-original')));
      again.value = 'model-original'; again.dispatchEvent(new Event('change'));
      const open = await waitFor(() => root.querySelector('[data-georef-note="turned"]:not([hidden]) [data-georef-open]'), 15000, 'the line in Exportera');
      press(open);
      const section = () => /** @type {any} */ (root.querySelector('.dm-right [data-model-inspector-section="georef"]'));
      await waitFor(() => section() && section().querySelector('[data-georef-file="1"]') && section().open, 60000, 'Georeferering, open');
      assert.ok(shell.store.get().openModelGeoref === null, 'asked once');
      const own = section().querySelector('[data-georef-file="0"]');
      assert.ok(/EPSG:3006/.test(own.querySelector('[data-georef-state]').textContent), 'the state in a sentence');
      const turnedLine = own.querySelector('[data-georef-finding="site_rotated"]');
      assert.ok(turnedLine && /30°/.test(turnedLine.textContent), 'the site\'s turn: ' + (turnedLine && turnedLine.textContent));
      assert.ok(own.querySelector('[data-georef-finding="site_offset"]') && own.querySelector('[data-georef-values] dm-kv'), 'the offset, and the values under a fold');
      assert.equal(section().querySelector('[data-georef-file="1"] [data-georef-standing]').getAttribute('data-georef-standing'), 'mixed');
      // The link alone: the host's conversion in the link's own change set.
      const changes = (slot) => root.querySelector(slot ? `[data-model-file-changes="${slot}"]` : '.dm-right [data-model-inspector-section="changes"]');
      press(section().querySelector('[data-georef-give="1"]'));
      await waitFor(() => changes(1) && /EPSG:3006/.test(changes(1).textContent), 60000, 'the step in the link\'s Ändringar');
      assert.ok(!changes(0), 'none in the model\'s own');
      await waitFor(() => section().querySelector('[data-georef-waiting="1"]') && !section().querySelector('[data-georef-give]'), 5000, 'said to wait');
      press(section().querySelector('[data-georef-normalize="0"]'));
      await waitFor(() => changes(0) && changes(0).querySelectorAll('[data-ai-changes] li').length === 1, 20000, 'the step in the model\'s Ändringar');
      assert.equal(changes(1).querySelectorAll('[data-ai-changes] li').length, 1, 'the link\'s step is there once');
      await waitFor(() => section().querySelector('[data-georef-waiting="0"]') && !section().querySelector('[data-georef-normalize]'), 5000, 'the host\'s waits too');
      assert.ok(section().getBoundingClientRect().width > 0 && section().scrollWidth <= section().clientWidth + 1, 'within the inspector\'s width');
      const kept = await D.require('data/model-links').georefOf(host.id);
      assert.ok(kept.links[0].id === link.id && !kept.links[0].diagnosis.placement, 'nothing written before it is approved');
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 180000);

  test('georef in Kontrollera: the card tells the model\'s georeference and its links\', and leads to Georeferering, where a model without a place takes its linked model\'s (P-24, P-568)', async (assert) => {
    const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
    const made = []; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:100vw; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const { host, link } = await federated(made, true);
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'both in the store');
      const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();
      shell.store.set({ selectedId: host.id });
      await shell.activate('kontrollera');
      const card = /** @type {HTMLElement} */ (await D.require('tests/open-check').open(root, 'georef'));
      assert.ok(!card.querySelector('[data-georef-file]') && !card.querySelector('[data-georef-open]'), 'nothing before the press');
      press(card.querySelector('[data-georef-run]'));
      const link1 = await waitFor(() => card.querySelector('[data-georef-file="1"]'), 60000, 'the linked model');
      const own = card.querySelector('[data-georef-file="0"]');
      assert.deepEqual([own.getAttribute('data-georef-count'), own.querySelector('[data-georef-state]').textContent], ['1', t('georef.state.latlon')]);
      assert.ok(link1.textContent.includes(link.name) && /30°/.test(link1.querySelector('[data-georef-finding="site_rotated"]').textContent), link1.textContent);
      assert.equal(link1.querySelector('[data-georef-standing="mixed"]').textContent, t('georef.link.mixed.host', { name: host.name }));
      assert.equal(link1.getAttribute('data-georef-count'), '2', 'the turn and the offset; that the model has no place is counted with the model');
      assert.ok(card.scrollWidth <= card.clientWidth + 1, 'within the card');
      press(card.querySelector('[data-georef-open]'));
      const section = () => /** @type {any} */ (root.querySelector('.dm-right [data-model-inspector-section="georef"]'));
      const take = await waitFor(() => section() && section().open && section().querySelector('[data-georef-take="1"]'), 60000, 'Georeferering, open, with the linked model\'s georeference offered');
      assert.ok(take.getBoundingClientRect().right <= section().getBoundingClientRect().right + 1, 'the button within the inspector');
      // Moving the link's site first would take the footing from the model: its step goes with it.
      press(section().querySelector('[data-georef-normalize="1"]'));
      const changes = await waitFor(() => { const x = root.querySelector('.dm-right [data-model-inspector-section="changes"]'); return x && /EPSG:3006/.test(x.textContent) && x; }, 60000, 'the step in the model\'s own Ändringar');
      assert.equal(changes.querySelectorAll('[data-ai-changes] li').length, 1);
      await waitFor(() => section().querySelector('[data-georef-waiting="0"]') && section().querySelector('[data-georef-waiting="1"]') && !section().querySelector('[data-georef-take]'), 15000, 'both said to wait');
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 180000);

  test('georef normalized: Python makes the host and its link native, approved one at a time, and both keep their places on the map', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    const catalog = D.require('engines/python/catalog');
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { bridge } = D.require('data/python-bridge'); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes');
    const writeTools = D.require('ai/write-tools');
    const made = [];
    try {
      const { host, link } = await federated(made);
      await bridge.start();
      await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
      const links = await D.ensure(['draw'], () => D.require('data/model-links')); const draw = D.require('viz/model-draw');
      const before = await links.georefOf(host.id);
      assert.ok(before.compare.links[0].give, 'the host\'s conversion offered');
      /** The middle of a model's vertices on the map, from its meshes (web-ifc applies the site's placement) and a conversion. */
      const middleOf = async (id, place) => {
        draw.clearCache();
        const m = await draw.meshesOf('geo-' + id, { bytes: (await D.require('data/model').original(id)).bytes });
        const sum = [0, 0, 0]; let count = 0;
        for (const b of m.batches) for (let i = 0; i < b.positions.length; i += 3) { const p = draw.toIfc(m.coordination, [b.positions[i], b.positions[i + 1], b.positions[i + 2]]); for (let k = 0; k < 3; k++) sum[k] += p[k]; count++; }
        const mid = sum.map((v) => v / count);
        return { map: georef().toMap(place, mid[0], mid[1]).concat(mid[2] + place.height), count };
      };
      const give = before.compare.links[0].give;
      const was = [await middleOf(host.id, before.host.placement), await middleOf(link.id, give)];
      const approve = async (id, args) => {
        const cs = writeTools.create(id);
        assert.ok(writeTools.call(cs, 'normalize_georeference', args).ok);
        await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(writeTools.toWheel(cs)), changeset_id: cs.id });
      };
      // The host first: the link's turn in its site still gives its place.
      await approve(host.id, {});
      const north = (await links.georefOf(host.id)).host.trueNorth; const writesTrue = D.require('ui/bearbeta/georef-section').words.writesTrue();
      assert.ok(north && (writesTrue ? north.agrees && close(north.rotation, north.expected, 0.01) : close(north.rotation, 30, 1e-6)), 'TrueNorth is true north, or the map\'s with a core that writes that: ' + JSON.stringify(north));
      const between = await links.georefOf(host.id);
      assert.deepEqual([between.host.findings.filter((x) => x.level !== 'info').length, between.compare.links[0].state], [0, 'mixed'], 'the host is native: ' + JSON.stringify(between.host.findings));
      const late = between.compare.links[0].give;
      assert.ok(late && close(late.rotation, 0, 1e-6) && close(late.eastings, give.eastings, 1e-5) && close(late.northings, give.northings, 1e-5) && close(late.height, give.height, 1e-6), 'the same values as before the host was moved: ' + JSON.stringify(late));
      await approve(link.id, late);
      const after = await links.georefOf(host.id);
      assert.deepEqual([after.compare.links[0].state, after.links[0].diagnosis.findings.filter((x) => x.level !== 'info').length], ['same', 0], 'one place by the map and origin to origin: ' + JSON.stringify(after.compare));
      assert.ok(close(after.host.placement.rotation, 30) && close(after.host.placement.eastings, 674005, 1e-5) && close(after.links[0].diagnosis.placement.rotation, 30), 'the turn and the offset in both conversions');
      const now = [await middleOf(host.id, after.host.placement), await middleOf(link.id, after.links[0].diagnosis.placement)];
      for (const i of [0, 1]) assert.ok(now[i].count === was[i].count && now[i].map.every((v, k) => close(v, was[i].map[k], 0.002)), 'on the same place on the map: ' + JSON.stringify([was[i].map, now[i].map]));
      assert.equal(fed().placeLink(after.host.placement, after.links[0].diagnosis.placement).how, 'map');
    } finally {
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 300000);
})();
