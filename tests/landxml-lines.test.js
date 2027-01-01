// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lines between LandXML and IfcAlignment (P-1090): a made-up road read in plan, profile and stations against heights reckoned by hand
 * (data/landxml-lines), what is refused and what is left out, there and back again, on the map, as a map layer with heights
 * (io/importers/landxml), as a model's export (io/exporters/landxml) and as the steps of Hämta ur LandXML (ui/bearbeta/landxml-form).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const kits = () => D.ensure(['lines'], () => ({ lx: D.require('data/landxml-lines'), al: D.require('data/alignment'), road: D.require('tests/fixtures/landxml-road') }));
  const near = (a, b, d = 1e-4) => Math.abs(a - b) <= d;
  /** The most two lines lie apart, in plan and in height, at every fifth metre. */
  const apart = (p, q) => { let most = Math.abs(p.length - q.length); for (let d = 0; d <= p.length; d += 5) { const [a, b] = [p.at(d), q.at(Math.min(d, q.length))]; most = Math.max(most, Math.hypot(a.x - b.x, a.y - b.y), a.z === null || b.z === null ? (a.z === b.z ? 0 : 99) : Math.abs(a.z - b.z), Math.abs(a.station - b.station)); } return most; };
  const keys = (list) => list.map((x) => x.key);

  test('landxml lines: a road is read in plan, with its profile\'s curves and its stations, and what stays is said', async (assert) => {
    const { lx, al, road } = await kits(); const got = lx.parse(road.text());
    assert.deepEqual([got.crs, got.heights, got.lines.length, keys(got.left)], ['EPSG:3006', 'RH 2000', 1, ['cgpoints']]);
    const [x] = got.lines; assert.deepEqual([x.name, x.a.description, x.stops, keys(x.left)], ['Kvarnvägen', 'Påhittad väg', null, ['ground', 'sections']]);
    assert.deepEqual(x.a.horizontal.map((g) => [g.type, Math.round(g.length * 1e4) / 1e4]), [['LINE', 200], ['CLOTHOID', 60], ['CIRCULARARC', 150], ['CLOTHOID', 60], ['LINE', 100]]);
    const line = al.lineOf(x.a); const p = road.points(); const end = line.at(line.length);
    assert.ok(near(line.length, 570) && line.gap < 1e-5, 'the parts meet: ' + line.gap);
    for (const [d, q] of [[200, p.b], [260, p.s], [410, p.e], [470, p.f], [570, p.g]]) { const at = line.at(Math.min(d, line.length)); assert.ok(near(at.x, q[0]) && near(at.y, q[1]), `${d}: ${at.x}, ${at.y}`); }
    assert.ok(near(end.heading, p.end, 1e-6), 'and its way out');
    // By hand: a curve of the length L between the gradients g and h lies (h - g) L / 8 from its point, an uneven one a b (h - g) / 2 (a + b), a circle R (h - g)² / 8.
    for (const [d, z] of [[0, 50], [100, 52], [150, 52.7], [300, 51.74], [450, 53 - 0.1406], [570, 52.4]]) assert.ok(near(line.at(Math.min(d, line.length)).z, z, 2e-4), `${d}: ${line.at(Math.min(d, line.length)).z}`);
    assert.deepEqual([0, 199, 200.001, 210].map((d) => Math.round(line.station(d) * 100) / 100), [1200, 1399, 2000, 2010]);
  });

  test('landxml lines: a line that cannot be made says why, a profile outside the line is cut and one that is broken is left out', async (assert) => {
    const { lx, al, road } = await kits(); const p = road.points(); const pt = (tag, q) => `<${tag}>${q[1]} ${q[0]}</${tag}>`;
    const with0 = (o) => lx.parse(road.text(o)).lines[0]; const from = (a, h, d) => [a[0] + Math.cos(h) * d, a[1] + Math.sin(h) * d]; const add = (a, h) => `<Line>${pt('Start', a)}${pt('End', from(a, h, 50))}</Line>`;
    const corner = with0({ line: add(p.g, p.end + 0.2) }); const turned = corner.left.find((x) => x.key === 'corner'); assert.ok(!corner.stops && turned.n === 1 && near(turned.at, 570) && near(turned.angle, 0.2 * 180 / Math.PI, 1e-3), JSON.stringify(corner.left));
    const gap = with0({ line: add(from(p.g, p.end, 2), p.end) }); assert.ok(gap.stops.key === 'gap' && near(gap.stops.d, 2, 1e-3), JSON.stringify(gap.stops));
    assert.deepEqual([with0({ line: '<IrregularLine/>' }).stops, with0({ line: '<Line><Start pntRef="Z"/><End>1 2</End></Line>' }).stops.key], [{ key: 'segment', stops: true, kind: 'IrregularLine' }, 'points']);
    const bare = lx.parse(road.text({ more: '<Alignment name="Tom" length="0" staStart="0"/>' })).lines[1]; assert.equal(bare.stops.key, 'noplan');
    // From 100 m before the line to 130 m after it, one gradient.
    const cut = with0({ profile: '<ProfAlign name="P"><PVI>1100 10</PVI><PVI>1900 18</PVI></ProfAlign>' }); const line = al.lineOf(cut.a);
    assert.ok(keys(cut.left).includes('beyond') && near(line.at(0).z, 11) && near(line.at(500).z, 16), JSON.stringify(cut.a.vertical));
    const crowded = with0({ profile: '<ProfAlign name="P"><PVI>1200 10</PVI><ParaCurve length="200">1300 12</ParaCurve><ParaCurve length="200">1400 10</ParaCurve><PVI>1770 11</PVI></ProfAlign>' });
    assert.deepEqual([crowded.a.vertical, crowded.left.find((x) => x.key === 'profile'), crowded.stops], [[], { key: 'profile', at: 200 }, null], 'the line comes without heights');
    const two = with0({ profile: '<ProfAlign name="Gammal"><PVI>1200 1</PVI><PVI>1770 1</PVI></ProfAlign><ProfAlign name="Ny" state="proposed"><PVI>1200 2</PVI><PVI>1770 2</PVI></ProfAlign>' });
    assert.deepEqual([two.a.vertical[0].height, two.left.find((x) => x.key === 'profiles')], [2, { key: 'profiles', names: 'Gammal' }], 'the proposed one');
    // Feet, a kind of spiral IFC lacks, and stations that fall after an equation.
    const feet = lx.parse(road.text().replace(/<Metric[^>]*\/>/, '<Imperial areaUnit="squareFoot" linearUnit="foot" volumeUnit="cubicYard" temperatureUnit="fahrenheit" pressureUnit="inHG"/>').replace(/spiType="clothoid"/g, 'spiType="cubicParabola"').replace('"increasing"', '"decreasing"')).lines[0];
    const f = al.lineOf(feet.a); assert.ok(near(f.length, 570 * 0.3048) && near(f.at(100 * 0.3048).z, 52 * 0.3048) && feet.left.some((x) => x.key === 'spiral' && x.kinds === 'cubicParabola'), String(f.length));
    assert.ok(near(f.station(210 * 0.3048), 1990 * 0.3048), 'the stations fall: ' + f.station(210 * 0.3048));
    assert.equal(lx.parse('<a/>'), null); assert.equal(lx.parse('no file'), null);
  });

  test('landxml lines: written and read again a line is the same, with its transitions, its cant and its stations', async (assert) => {
    const { lx, al, road } = await kits(); const now = new Date(0); const again = (a) => { const out = lx.write([a], { name: 'Prov', now }); return { out, back: lx.parse(out.xml).lines[0] }; };
    const a = lx.parse(road.text()).lines[0].a; const r = again(a); assert.ok(apart(al.lineOf(a), al.lineOf(r.back.a)) < 1e-5, 'the road'); assert.deepEqual([r.out.lines[0].left, r.back.left, r.back.a.description], [[], [], 'Påhittad väg']);
    const seg = (type, o) => Object.assign({ type }, o);
    /** A track: straight, a transition to the right, a bend, with the outer rail raised. */
    const track = (type, rails) => ({ id: 7, name: 'Spår', description: '', gauge: 1.5, frame: null, horizontal: [seg('LINE', { x: 0, y: 0, direction: 0, k0: 0, k1: 0, length: 50, centre: 0 }), seg(type, { x: 50, y: 0, direction: 0, k0: 0, k1: -1 / 400, length: 80, centre: 0 })],
      vertical: [seg('CONSTANTGRADIENT', { from: 0, length: 130, height: 10, g0: 0.01, g1: 0.01 })], cant: [seg('CONSTANTCANT', { from: 0, length: 50, left0: 0, left1: 0, right0: 0, right1: 0 }), seg(type === 'CLOTHOID' ? 'LINEARTRANSITION' : type, { from: 50, length: 80, left0: 0, left1: rails[0], right0: 0, right1: rails[1] })],
      referents: [{ name: '', at: 0, station: 100, incoming: null, falling: false }, { name: 'Tavla', at: 60, station: 160, incoming: null, falling: false }] });
    for (const [type, rails] of /** @type {any[]} */ ([['CLOTHOID', [0.1, 0]], ['BLOSSCURVE', [0.05, -0.05]], ['COSINECURVE', [0, -0.1]], ['SINECURVE', [0.1, 0]], ['HELMERTCURVE', [0.1, 0]], ['VIENNESEBEND', [0.1, 0]]])) {
      const x = track(type, rails); const { out, back } = again(x); const [p, q] = [al.lineOf(x), al.lineOf(back.a)];
      assert.ok(apart(p, q) < 1e-6, `${type}: ${apart(p, q)}`); assert.deepEqual(back.a.cant.map((c) => c.type), x.cant.map((c) => c.type), type);
      for (const d of [0, 50, 90, 130]) { const [m, n] = [p.at(d).cant, q.at(d).cant]; assert.ok(near(m[0], n[0], 1e-9) && near(m[1], n[1], 1e-9), `${type} at ${d}: ${m} became ${n}`); }
      assert.deepEqual(out.lines[0].left, [{ key: 'ifcreferents', n: 1 }], 'a sign that changes no station is left out, and it is said');
    }
    const names = lx.write([track('CLOTHOID', [0, 0]), track('CLOTHOID', [0, 0]), { id: 9, name: 'Tom', horizontal: [], vertical: [], cant: [], referents: [], frame: null }], { name: 'P', now }).lines;
    assert.deepEqual(names.map((x) => [x.name, x.left.some((y) => y.stops)]), [['Spår', false], ['Spår (2)', false], ['Tom', true]]);
    assert.equal(names[2].left[0].key, 'ifcnoplan'); assert.ok(D.t('landxml.left.ifcnoplan') !== D.t('landxml.left.noplan'), 'nothing is fetched in an export (G760)');
    assert.ok(!lx.write([Object.assign(track('CLOTHOID', [0, 0]), { name: 'A<b>"&' })], { name: 'P', now }).xml.includes('A<b>'), 'a name is escaped');
  });

  test('landxml lines: where the crossfall and the width change goes along as Features, is read back, moved and scaled, and becomes a step (P-2172)', async (assert) => {
    const { lx, road } = await kits(); await D.ensure(['ai', 'bearbeta', 'model'], () => null); const now = new Date(0); const words = D.require('io/exporters/landxml'); const w = D.require('ai/write-tools'); const form = D.require('ui/bearbeta/landxml-form');
    const ev = (kind, distance, side, value, transition = null) => ({ name: 'H <1>', kind, distance, side, value, transition }); const tidy = (list) => list.map((x) => [x.name, x.kind, Math.round(x.distance * 1e4) / 1e4, x.side, Math.round(x.value * 1e6) / 1e6, x.transition]);
    const events = [ev('superelevation', 0, 'LEFT', -0.025), ev('width', 0, 'BOTH', 3.5), ev('width', 40, 'RIGHT', 4.5, 'CONST'), ev('superelevation', 100, 'LEFT', 0.03, 'LINEAR')];
    const a = Object.assign(lx.parse(road.text()).lines[0].a, { events }); const out = lx.write([a], { name: 'Prov', now }); const doc = new DOMParser().parseFromString(out.xml, 'application/xml');
    assert.deepEqual([doc.getElementsByTagName('parsererror').length, doc.getElementsByTagName('Feature').length, out.lines[0].left], [0, 4, [{ key: 'ifcevents', n: 4 }]]);
    const back = lx.parse(out.xml).lines[0]; assert.deepEqual([tidy(back.a.events), back.left], [tidy(events), []]);
    // Another program's Feature is still counted as left behind, and one of ours that is broken is said.
    const odd = lx.parse(out.xml.replace('</Alignment>', '<Feature name="x" code="superelevation" source="Annan"/></Alignment>').replace('value="BOTH"', 'value="UP"')).lines[0]; assert.deepEqual([odd.a.events.length, odd.left], [3, [{ key: 'events', n: 1 }, { key: 'feature', n: 1 }]]);
    const bad = lx.write([Object.assign({}, a, { events: [ev('width', null, 'BOTH', 3)] })], { name: 'P', now }).lines[0].left; assert.deepEqual(bad, [{ key: 'ifceventsbad', n: 1 }]);
    const said = words.wordsOf(out.lines[0].left.concat(odd.left, bad)).join(' '); assert.ok(!/[{}]|landxml\./.test(said), said);
    // Through a model's place, turned and scaled, a width is as wide on the map as in the model.
    const place = { eastings: road.E0, northings: road.N0, height: 0, rotation: 20, scale: 0.9996 }; const r = place.rotation * Math.PI / 180;
    const put = (e, n) => { const [de, dn] = [e - place.eastings, n - place.northings]; return [(Math.cos(r) * de + Math.sin(r) * dn) / place.scale, (-Math.sin(r) * de + Math.cos(r) * dn) / place.scale]; };
    const own = lx.carried(a, put, 0, back.marks); assert.ok(near(own.a.events[2].value, 4.5 / 0.9996) && near(own.a.events[2].distance, 40 / 0.9996), JSON.stringify(own.a.events[2]));
    const again = lx.parse(lx.write([own.a], { name: 'P', place, crs: { code: '3006', name: 'SWEREF 99 TM' }, now }).xml).lines[0]; assert.ok(near(again.a.events[2].value, 4.5, 1e-3) && near(again.a.events[2].distance, 40, 1e-3), JSON.stringify(again.a.events[2]));
    // Hämta ur LandXML: a step of its own for the new line.
    const bare = lx.parse(out.xml); assert.deepEqual([bare.crs, form.waysOf(bare, null)], ['', ['asis']]); assert.deepEqual(form.stepsOf(bare.lines, form.layOf(bare, null, 'asis', bare.lines[0]), []).steps.map((x) => x.tool), ['create_alignment', 'set_stationing', 'set_line_events'], 'a file without a system gives the model no place');
    const got = lx.parse(lx.write([own.a], { name: 'P', place, crs: { code: '3006', name: 'SWEREF 99 TM' }, now }).xml); assert.deepEqual([got.crs, form.waysOf(got, null)], ['EPSG:3006', ['new', 'asis']]); const { steps } = form.stepsOf(got.lines, form.layOf(got, null, 'new', got.lines[0]), []); assert.deepEqual(steps.map((x) => x.tool), ['set_site', 'create_alignment', 'set_stationing', 'set_line_events']);
    const cs = w.create('handelser'); const refs = []; for (const x of steps) { const res = w.call(cs, x.tool, typeof x.args === 'function' ? x.args(refs) : x.args); assert.ok(!res.error, `${x.tool}: ${res.error}`); refs.push(cs.ops[cs.ops.length - 1].ref); }
    const last = cs.ops[3]; assert.deepEqual([last.id, last.width.length, last.superelevation.length, last.edges === undefined || last.edges === null], [refs[1], 2, 2, true]);
  }, 60000);

  test('landxml lines: a line goes from the map to a model\'s own plane and back by the model\'s place, turned and scaled', async (assert) => {
    const { lx, al, road } = await kits(); const x = lx.parse(road.text()).lines[0];
    for (const scale of [1, 0.9996]) {
      const place = { eastings: road.E0 - 40, northings: road.N0 + 25, height: 40, rotation: 36.87, scale }; const r = place.rotation * Math.PI / 180;
      const put = (e, n) => { const [de, dn] = [e - place.eastings, n - place.northings]; return [(Math.cos(r) * de + Math.sin(r) * dn) / scale, (-Math.sin(r) * de + Math.cos(r) * dn) / scale]; };
      const own = lx.carried(x.a, put, -place.height, x.marks); const line = al.lineOf(own.a); const first = put(road.E0, road.N0);
      assert.ok(near(own.scale, 1 / scale, 1e-7) && own.off < 1e-4 && near(line.at(0).x, first[0]) && near(line.at(0).y, first[1]) && near(line.at(0).z, 10), `${scale}: off ${own.off}`);
      const out = lx.write([own.a], { name: 'P', place, crs: { code: '3006', name: 'SWEREF 99 TM', heights: 'RH 2000' }, now: new Date(0) }); const back = lx.parse(out.xml);
      assert.deepEqual([back.crs, back.heights], ['EPSG:3006', 'RH 2000']); const [p, q] = [al.lineOf(x.a), al.lineOf(back.lines[0].a)];
      assert.ok(apart(p, q) < 1e-3, `${scale}: ${apart(p, q)}`);
    }
  });

  test('landxml lines: a map layer has the line with its heights', async (assert) => {
    const { road } = await kits(); const p = await D.require('io/import').preview(new File([road.text()], 'vag.xml', { type: 'application/xml' }), {}); const col = (r, name) => r[p.columns.indexOf(name)];
    const row = p.dataRows.find((r) => col(r, 'type') === 'Alignment'); const line = JSON.parse(col(row, 'geometry')).coordinates; const g = road.points().g;
    assert.ok(line.every((c) => c.length === 3) && near(line[0][2], 50) && near(line[line.length - 1][2], 52.4) && near(line[line.length - 1][0], g[0], 1e-3) && near(line[line.length - 1][1], g[1], 1e-3), JSON.stringify([line[0], line[line.length - 1]]));
    assert.ok(near(col(row, 'z_min'), 50, 1e-3) && col(row, 'z_max') > 52.8 && col(row, 'z_max') < 53, `${col(row, 'z_min')} to ${col(row, 'z_max')}`);
  });

  /** The made-up hill and its line, on the map: 0.8, 0.6 along the model's x. */
  const onMap = () => D.require('tests/fixtures/road-fixture').text(0).replace(/ENDSEC;\s*END-ISO/, "#9001=IFCPROJECTEDCRS('EPSG:3006','SWEREF 99 TM','SWEREF99','RH 2000',$,$,$);\n#9002=IFCMAPCONVERSION(#11,#9001,674000.,6580000.,40.,0.8,0.6,1.);\n$&");

  test('landxml lines: a model\'s line is exported on the map and comes back to its own place, and only a model with a line offers it', async (assert) => {
    const { lx, al } = await kits(); await D.ensure(['model', 'ai', 'bearbeta'], () => null); const importer = D.require('io/import'); const made = [];
    try {
      const ds = await importer.run(new File([onMap()], 'vagen.ifc'), { format: 'model' }, null, 'LandXML ut'); made.push(ds.id);
      const { exportDataset, formatsFor } = D.require('io/export');
      if (formatsFor) { const ids = (m) => formatsFor(m).map((f) => f.id); assert.ok(ids(await D.require('data/datasets').get(ds.id)).includes('model-landxml'), 'offered'); }
      const out = await exportDataset(ds.id, 'model-landxml'); assert.ok(/\.xml$/.test(out.filename), out.filename); const got = lx.parse(await out.blob.text());
      assert.deepEqual([got.crs, got.heights, got.lines.map((x) => x.name), got.lines[0].stops], ['EPSG:3006', 'RH 2000', ['Infart'], null]);
      // (-4, -4) turned by 0.8, 0.6 from the origin; the height 10.6 over the site's 40.
      const line = al.lineOf(got.lines[0].a); const p = line.at(0); assert.ok(near(p.x, 674000 - 4 * 0.8 + 4 * 0.6, 1e-3) && near(p.y, 6580000 - 4 * 0.6 - 4 * 0.8, 1e-3) && near(p.z, 50.6), JSON.stringify(p)); assert.ok(near(line.length, 85, 1e-3));
      // Back into the same model: the steps change its line and move nothing.
      const form = D.require('ui/bearbeta/landxml-form'); const place = D.require('data/georef').placementOf(onMap()); assert.deepEqual(form.waysOf(got, place), ['map', 'asis']);
      const own = (await D.require('data/ifc-step').details('alignments', 'landxml-ut', async () => new TextEncoder().encode(onMap()))).alignments[0]; const had = [{ ref: 46, name: 'Infart', draft: D.require('data/alignment-draft').draftOf(own) }];
      const { steps, made: lines } = form.stepsOf(got.lines, form.layOf(got, place, 'map', got.lines[0]), had);
      assert.deepEqual([steps.map((x) => x.tool), steps[0].args.id, lines[0].off < 1e-3], [['edit_alignment', 'set_stationing'], 46, true]);
      const a = steps[0].args; assert.ok(near(a.start[0], -4, 1e-3) && near(a.start[1], -4, 1e-3) && near(a.direction, 0, 1e-3) && near(a.start_height, 10.6, 1e-3) && near(a.horizontal[1].start_radius, 70, 1e-3), JSON.stringify(a));
    } finally { for (const id of made) await D.require('data/datasets').remove(id); }
  }, 60000);

  test('landxml lines: a model whose change waits to be saved is exported with the line it has now', async (assert) => {
    const { lx } = await kits(); await D.ensure(['model'], () => null); const datasets = D.require('data/datasets'); const { exportDataset } = D.require('io/export');
    const ds = await D.require('io/import').run(new File([onMap()], 'vagen.ifc'), { format: 'model' }, null, 'LandXML nyss ändrad'); await datasets.saveNow(ds.id); const names = async () => lx.parse(await (await exportDataset(ds.id, 'model-landxml')).blob.text()).lines.map((/** @type {any} */ x) => x.name);
    try {
      assert.deepEqual(await names(), ['Infart']); const { engine } = await datasets.ensureOpen(ds.id); const now = onMap().replace("'Infart'", "'Utfart'"); assert.ok(now !== onMap(), 'the line has its name in the file');
      await D.require('data/model').replaceOriginal({ engine, datasetId: ds.id }, new TextEncoder().encode(now), 'vagen.ifc'); await datasets.scheduleSave(ds.id, 60000);
      assert.deepEqual(await names(), ['Utfart'], 'not saved yet'); await datasets.saveNow(ds.id); assert.deepEqual(await names(), ['Utfart'], 'and saved'); return 'alike';
    } finally { await datasets.remove(ds.id).catch(() => {}); }
  }, 60000);

  test('landxml lines: the steps give a model without a place the file\'s, make the line and its stations, and take another system by the map', async (assert) => {
    const { lx, road, al } = await kits(); await D.ensure(['ai', 'bearbeta', 'model'], () => null); const form = D.require('ui/bearbeta/landxml-form'); const w = D.require('ai/write-tools'); const geo = D.require('data/geo');
    const got = lx.parse(road.text()); assert.deepEqual(form.waysOf(got, null), ['new', 'asis']);
    const { steps } = form.stepsOf(got.lines, form.layOf(got, null, 'new', got.lines[0]), []); assert.deepEqual(steps.map((x) => x.tool), ['set_site', 'create_alignment', 'set_stationing']);
    const cs = w.create('landxml'); const refs = []; for (const x of steps) { const out = w.call(cs, x.tool, typeof x.args === 'function' ? x.args(refs) : x.args); assert.ok(!out.error, `${x.tool}: ${out.error}`); refs.push(cs.ops[cs.ops.length - 1].ref); }
    const [site, line, sta] = cs.ops; assert.deepEqual([site.crs, site.eastings, site.northings, line.start], ['EPSG:3006', 674000, 6580000, [12.5, 20]]); assert.ok(near(line.direction, road.HEADING * 180 / Math.PI));
    assert.deepEqual([sta.id, sta.referents], [refs[1], [{ distance: 0, station: 1200 }, { distance: 200, station: 2000, incoming_station: 1400 }]]);
    // A model in another zone, turned: the line lies where the map has it.
    const place = { eastings: 150000, northings: 6580000, height: 0, rotation: 30, scale: 1, crs: 'EPSG:3011' }; const lay = form.layOf(got, place, 'map', got.lines[0]); const kept = lx.carried(got.lines[0].a, lay.put, lay.lift, got.lines[0].marks);
    const p = al.lineOf(kept.a).at(570 * kept.scale - 0.001); const g = road.points().g; const ll = geo.toWgs84({ type: 'Point', coordinates: g }, 'EPSG:3006').coordinates; const [e, n] = geo.fromWgs84(ll[0], ll[1], 'EPSG:3011'); const r = Math.PI / 6;
    const at = [150000 + Math.cos(r) * p.x - Math.sin(r) * p.y, 6580000 + Math.sin(r) * p.x + Math.cos(r) * p.y]; assert.ok(Math.hypot(at[0] - e, at[1] - n) < 0.02 && kept.off < 0.02, `${at} for ${[e, n]}, off ${kept.off}, scale ${kept.scale}`);
    // Heights of its own system and one the app does not know: the numbers as they stand.
    // A file that names no system: its numbers are by a model in the same one, and far away as they stand, which is said (G429).
    const lost = form.create({ got: lx.parse(road.text({ crs: '' })), place: { ...place, eastings: 674000, crs: 'EPSG:3006' }, had: [] }); assert.equal(lost.state.way, 'map'); assert.ok(!lost.node.querySelector('[data-landxml-far]'), 'near on the map'); lost.state.way = 'asis'; lost.draw(); assert.ok(lost.node.querySelector('[data-landxml-far]'), 'far as they stand');
    assert.deepEqual([form.waysOf(lx.parse(road.text({ crs: '<CoordinateSystem name="Lokalt nät"/>' })), place), form.waysOf(lx.parse(road.text({ crs: '' })), place)], [['asis'], ['map', 'asis']]);
  }, 60000);

  /** A path of straight lines that turns 90 degrees to the left and then 45 to the right (P-1158). */
  const PATH = '<Alignment name="Stigen" length="60" staStart="0"><CoordGeom><Line><Start>6580000 674000</Start><End>6580000 674020</End></Line><Line><Start>6580000 674020</Start><End>6580020 674020</End></Line><Line><Start>6580020 674020</Start><End>6580034.142135624 674034.142135624</End></Line></CoordGeom>'
    + '<Profile><ProfAlign name="P"><PVI>0 10</PVI><PVI>60 13</PVI></ProfAlign></Profile></Alignment>';

  test('landxml lines: a line with corners comes along with them, on the map too, through a step, a change and back to a file (P-1158)', async (assert) => {
    const { lx, al, road } = await kits(); await D.ensure(['ai', 'bearbeta', 'model'], () => null); const drafts = D.require('data/alignment-draft'); const form = D.require('ui/bearbeta/landxml-form'); const w = D.require('ai/write-tools'); const { t } = D.require('ui/i18n');
    const got = lx.parse(road.text({ more: PATH })); const x = got.lines[1]; assert.deepEqual([x.stops, x.left.map((y) => [y.key, y.n, Math.round(y.angle), Math.round(y.at)])], [null, [['corner', 2, 90, 20]]]);
    const said = D.require('io/exporters/landxml').wordsOf(x.left).join(' '); assert.ok(/90/.test(said) && !/[{}]|landxml\./.test(said), said);
    const place = { eastings: 673900, northings: 6580000, height: 0, rotation: 30, scale: 1, crs: 'EPSG:3006' }; const lay = form.layOf(got, place, 'map', x); const own = lx.carried(x.a, lay.put, lay.lift, x.marks); assert.ok(own.off < 1e-3, 'off ' + own.off);
    // Local coordinates laid on the map end up in another part of the world: said, with the way that puts them by the model (G429).
    const local = lx.parse('<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2"><Units><Metric linearUnit="meter" areaUnit="squareMeter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="HPA"/></Units><CoordinateSystem epsgCode="3006"/><Alignments><Alignment name="Lokal" length="50" staStart="0"><CoordGeom><Line><Start>-20 -30</Start><End>-20 20</End></Line></CoordGeom></Alignment></Alignments></LandXML>');
    const extent = { min: [0, 0, 0], max: [12, 8, 6] }; const away = (way, e = extent) => form.awayOf(local, place, way, local.lines, e); assert.ok(away('map') > 6e6 && away('asis') < 40 && away('map', null) > 6e6, `${away('map')} ${away('asis')}`);
    const box = document.createElement('div'); const asked = form.create({ got: local, place, had: [], extent }); box.append(asked.node); const said2 = () => box.querySelector('[data-landxml-far]');
    assert.ok(said2() && said2().textContent.includes(t('landxml.way.asis')), box.textContent); asked.state.way = 'asis'; asked.draw(); assert.ok(!said2(), 'by the model nothing is said');
    const d = drafts.draftOf(own.a); assert.deepEqual(d.horizontal.map((g) => [g.type, Math.round(g.length), g.turn === undefined ? null : Math.round(g.turn * 1000) / 1000]), [['line', 20, null], ['line', 20, 90], ['line', 20, -45]]);
    const p = al.lineOf(own.a); const q = drafts.lineOf(d); assert.ok(apart(p, q) < 1e-3, 'the draft is the same line: ' + apart(p, q));
    // The step takes the corners, says them, and reads them again; the first segment has none.
    const cs = w.create('horn'); const step = w.call(cs, 'create_alignment', { name: 'Stigen', start: d.start, direction: d.direction, horizontal: d.horizontal, start_height: d.start_height, vertical: d.vertical }); assert.ok(step.ok, JSON.stringify(step));
    assert.deepEqual(cs.ops[0].horizontal.map((g) => Math.round(g.turn || 0)), [0, 90, -45]); assert.ok(w.describe(cs.ops[0]).includes(t('ai.change.alignment.corners', { n: 2 })), w.describe(cs.ops[0]));
    for (const [turn, i, part] of /** @type {any[]} */ ([[200, 1, '-180 to 180'], [10, 0, 'between two segments']])) { const out = w.call(cs, 'create_alignment', { name: 'Fel', start: [0, 0], horizontal: [0, 1].map((n) => (n === i ? { type: 'line', length: 10, turn } : { type: 'line', length: 10 })) }); assert.ok(String(out.error).includes(part), JSON.stringify(out)); }
    // Out to a file again the corners stand at the same points.
    const xml = lx.write([own.a], { name: 'Prov', place }).xml; const again = lx.parse(xml).lines[0]; assert.ok(!again.stops && again.left.some((y) => y.key === 'corner' && y.n === 2) && apart(al.lineOf(again.a), al.lineOf(x.a)) < 1e-3, xml);
  }, 60000);

  test('landxml lines with Python: a line with corners is made, moved and changed by the core, and its corners stay (P-1158)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { lx, al, road } = await kits(); await D.ensure(['engines', 'ai', 'model-new', 'draw', 'bearbeta'], () => null); const w = D.require('ai/write-tools'); const cs = w.create('hornpy'); const drafts = D.require('data/alignment-draft'); let id = '';
    try {
      id = (await D.require('io/import').run(new File([D.require('data/ifc-start').write('IFC4X3_ADD2', { project: 'P', site: 'S', building: 'B', storey: 'Plan 1', elevation: 0 }, { fileName: 'stig.ifc' }).bytes], 'stig.ifc'), { format: 'model' }, null, 'Stig')).id;
      const d = drafts.draftOf(lx.carried(lx.parse(road.text({ more: PATH })).lines[1].a, (x, y) => [x - 674000, y - 6580000], 0, [[674000, 6580000, 0], [674034.142135624, 6580034.142135624, 60]]).a);
      const go = (tool, args) => { const r = w.call(cs, tool, args); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); return r.ref; };
      const ref = go('create_alignment', { name: 'Stigen', start: d.start, direction: d.direction, horizontal: d.horizontal, start_height: d.start_height, vertical: d.vertical }); go('edit_alignment', { id: ref, start: [100, 0] }); go('edit_alignment', { id: ref, start_height: 20 });
      const out = await D.require('data/ifc-ops').previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); const text = new TextDecoder().decode(out.bytes);
      assert.equal((text.match(/IFCCURVESEGMENT\(\.CONTINUOUS\./g) || []).length, 2, 'two corners in the curve');
      const [a] = (await D.require('data/ifc-step').details('alignments', 'landxml-horn', async () => out.bytes)).alignments; const line = al.lineOf(a); const end = line.at(line.length); assert.ok(near(end.x, 134.142136, 1e-3) && near(end.y, 34.142136, 1e-3) && near(end.z, 23, 1e-3), JSON.stringify(end));
      const words = D.require('ai/core-words'); const note = out.report.notes.map((n) => words.noteOf(n)).find((n) => n && /2 \(90°\), 3 \(-45°\)/.test(n)); assert.ok(note, JSON.stringify(out.report.notes));
    } finally { if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 300000);

  test('landxml lines: the dialog in Linje says where the lines will lie, takes those chosen and says what does not come along', async (assert) => {
    const { road } = await kits(); await D.ensure(['ai', 'bearbeta', 'model'], () => null); const w = D.require('ai/write-tools'); const cs = w.create('landxml-form'); const until = async (fn, what) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 10000) throw new Error('timeout waiting for ' + what); await new Promise((r) => setTimeout(r, 30)); } };
    const s = /** @type {any} */ ({ tool: 'alignment', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const add = (name, args) => { const out = w.call(cs, name, args); s.error = out.error ? String(out.error) : ''; return !out.error; };
    const kit = { s, add, addAll: (list) => { const refs = []; return list.every((x) => { const ok = add(x.tool, typeof x.args === 'function' ? x.args(refs) : x.args); refs.push(ok ? cs.ops[cs.ops.length - 1].ref || null : null); return ok; }); }, options: { schema: () => 'IFC4X3_ADD2', ops: () => cs.ops, mapPlace: async () => null }, storeyArg: () => 'Väg', render: () => {}, toModel: (p) => p.slice(), fromModel: (p) => p.slice() };
    const tools = D.require('ui/bearbeta/line-tools').create(kit); const more = '<Alignment name="Luckan" length="20" staStart="0"><CoordGeom><Line><Start>6580000 674000</Start><End>6580000 674010</End></Line><Line><Start>6580000 674012</Start><End>6580010 674012</End></Line></CoordGeom></Alignment>';
    const press = (el) => /** @type {any} */ (el.querySelector('button') || el).click(); const box = () => /** @type {any} */ (document.querySelector('dialog[open] [data-landxml-crs]'));
    try {
      const asked = tools.fromLandxml(new File([road.text({ more })], 'vag.xml')); const dialog = (await until(box, 'the dialog')).closest('dialog');
      assert.equal(dialog.querySelector('[data-landxml-about]').getAttribute('data-landxml-about'), 'new');
      const [first, second] = Array.from(dialog.querySelectorAll('[data-landxml-line]')); assert.ok(first.querySelector('[data-landxml-facts]') && first.querySelectorAll('li').length === 2, first.textContent); assert.ok(second.querySelector('dm-switch').hasAttribute('disabled') && second.querySelectorAll('li').length === 1, 'the gap is said and the line cannot be taken');
      assert.ok(dialog.querySelector('[data-landxml-rest]'), 'what the file has beside its lines'); assert.ok(!/landxml\./.test(dialog.textContent), dialog.textContent);
      const go = Array.from(dialog.querySelectorAll('.dm-dialog-actions dm-button')).pop(); const sw = /** @type {any} */ (first.querySelector('dm-switch')); const turn = (on) => { const x = /** @type {any} */ (dialog.querySelector('[data-landxml-take="0"]')); x.checked = on; x.dispatchEvent(new Event('change', { bubbles: true })); };
      assert.ok(sw.checked); turn(false); press(go); await until(() => !dialog.querySelector('[data-landxml-error]').hidden, 'nothing chosen is said'); assert.equal(cs.ops.length, 0);
      turn(true); press(go); await asked; assert.deepEqual(cs.ops.map((x) => x.tool), ['set_site', 'create_alignment', 'set_stationing'], s.error); assert.equal(tools.lines()[0].name, 'Kvarnvägen');
      // The same file again: the line is changed, not made twice, on the place the first step gave the model.
      const next = tools.fromLandxml(new File([road.text()], 'vag.xml')); const same = (await until(box, 'the dialog again')).closest('dialog'); assert.ok(same.querySelector('[data-landxml-old]') && same.querySelector('[data-landxml-about="map"]'), same.textContent);
      press(same.querySelector('.dm-dialog-actions dm-button')); await next; assert.equal(cs.ops.length, 3, 'Avbryt changes nothing');
      await tools.fromLandxml(new File(['<a/>'], 'fel.xml')); assert.ok(s.error && !box(), 'no LandXML is said');
    } finally { const d = /** @type {any} */ (document.querySelector('dialog[open]')); if (d) d.close(); }
  }, 60000);
})();
