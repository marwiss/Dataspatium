// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for more of an IFC model in IFCX (P-881, engines/ifcx-more): long names, PredefinedType with ObjectType, tags, the layers of
 * a material and the groups, zones and systems with their members are written on IFCX's component for membership and under IFC's own
 * names, and come back on the same attributes of IFC; a type's are the type's and not its occurrences'; a change of them is a layer that gives
 * the model back; and what IFC 4.3 does not have for a class stays a property. P-888: sizes, swings, elevations, the site's position,
 * constituents, the groups' properties and the rooms' boundaries likewise.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ifcx = D.require('engines/ifcx');
  const step = D.require('data/ifc-step');
  const encode = (s) => new TextEncoder().encode(s);
  const decode = (b) => new TextDecoder().decode(b);
  const NO_READER = 'skipped: the IFCX reader is not in the release ZIP (a component from Pages, F562 b)';
  async function reader() {
    if (D.assets.peek(ifcx.NAME)) return true;
    try { await D.assets.loadVendorScript(D.assets.component(ifcx.NAME).file); } catch (e) { return false; }
    await D.assets.loadText(ifcx.NAME);
    return true;
  }
  const PROP = 'bsi::ifc::prop::'; const MEMBER = 'bsi::ifc::system::partofsystem';
  const G = (n) => ('0Merifc5' + String(n).padStart(14, '0')).slice(0, 22);

  /** The fixture's house (millimetres) with a zone in a group, a ventilation system, long names, an element of a kind of its own and a cavity. */
  function text() {
    const base = D.require('tests/fixtures/ifc').ifcText({ spaces: true, groups: true, doors: 1 });
    const ids = (cls) => [...base.matchAll(new RegExp(`#(\\d+)=\\s*IFC${cls}\\(`, 'g'))].map((m) => '#' + m[1]);
    const walls = ids('WALL'); const rooms = ids('SPACE'); const storey = ids('BUILDINGSTOREY')[0]; const material = ids('MATERIAL')[0];
    return base.replace(/(IFCBUILDINGSTOREY\('[^']+',#\d+,'Plan 1',\$,\$,#\d+,\$,)\$/, "$1'Entréplan'").replace(/(IFCPROJECT\('[^']+',#\d+,'Testprojekt',\$,\$,)\$/, "$1'Kvarnen, etapp 1'")
      .replace(/IFCMATERIALLAYER\((#\d+),50\.,\$,\$,\$,\$,\$\)/, "IFCMATERIALLAYER($1,50.,.F.,'Isolering','Mellan reglar','LoadBearing',20)")
      .replace(/ENDSEC;\s*END-ISO/, [
        `#980001=IFCZONE('${G(1)}',$,'L1',$,'Lägenhet','Lägenhet 1');`, `#980002=IFCRELASSIGNSTOGROUP('${G(2)}',$,$,$,(${rooms.join(',')}),$,#980001);`,
        `#980003=IFCGROUP('${G(3)}',$,'Uthyrning','Det som hyrs ut',$);`, `#980004=IFCRELASSIGNSTOGROUP('${G(4)}',$,$,$,(#980001,${rooms[0]}),$,#980003);`,
        `#980005=IFCDISTRIBUTIONSYSTEM('${G(5)}',$,'LB01',$,$,'Tilluft',.VENTILATION.);`,
        `#980006=IFCCOVERING('${G(6)}',$,'Ljudabsorbent',$,'AKUSTIK',#980007,$,'UT-1',.USERDEFINED.);`, "#980007=IFCLOCALPLACEMENT($,#980008);", '#980008=IFCAXIS2PLACEMENT3D(#980009,$,$);', '#980009=IFCCARTESIANPOINT((0.,0.,0.));',
        `#980010=IFCRELCONTAINEDINSPATIALSTRUCTURE('${G(10)}',$,$,$,(#980006,#980011),${storey});`, `#980011=IFCCOURSE('${G(11)}',$,'Skift 1',$,'Bärlager',#980007,$,'S1',.USERDEFINED.);`,
        `#980012=IFCMATERIALLAYERSET((#980013,#980014),$,$);`, `#980013=IFCMATERIALLAYER(${material},12.5,$,$,$,$,$);`, '#980014=IFCMATERIALLAYER($,20.,.T.,$,$,$,$);',
        `#980015=IFCCOVERINGTYPE('${G(15)}',$,'Akustik 40',$,$,$,$,$,'Akustik',.USERDEFINED.);`, `#980016=IFCRELDEFINESBYTYPE('${G(16)}',$,$,$,(#980006),#980015);`, `#980017=IFCRELASSOCIATESMATERIAL('${G(17)}',$,$,$,(#980015),#980012);`,
      ].join('\n') + '\nENDSEC;\nEND-ISO').replace(/[^\x00-\x7f]/g, (c) => '\\X2\\' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\') + (walls.length ? '' : '!');
  }
  /** What a model says of this, by name: IFC's names and values, and the names of the groups. */
  function told(m) {
    const name = (g) => (m.groups.get(g) || {}).name; const line = (x) => [x.cls, x.objectType || '', x.more, (x.groups || []).map(name).sort()];
    const byName = (list) => Object.fromEntries(Array.from(list, (x) => [x.name, line(x)]).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
    return { nodes: byName(m.nodes.values()), groups: byName(m.groups.values()), types: byName(m.types.values()) };
  }
  const filesOf = async (made) => {
    const out = [];
    for (const w of [made.base, ...made.layers.values()]) out.push({ name: `${out.length}.ifcx`, bytes: new Uint8Array(await (await w.file(String(out.length), [], '2026-12-23T00:00:00')).arrayBuffer()) });
    return out;
  };
  const nodesIn = (files) => { const all = new Map(); for (const f of files) for (const n of JSON.parse(decode(f.bytes)).data) if (n.attributes) all.set(n.path, n); return all; };

  test('ifcx more P-881: long names, kinds, tags, layers and groups are written under IFC\'s names and come back as they were', async (assert) => {
    if (!(await reader())) return NO_READER;
    const io = D.require('io/exporters/ifcx'); const was = await io.read(encode(text()));
    const files = await filesOf(await io.divided(was, (n) => (/Wall/.test(n.cls) ? 'K' : 'A'))); const nodes = nodesIn(files); const at = (guid) => nodes.get(step.uuidOf(guid));
    const named = (n) => Array.from(was.nodes.values()).find((x) => x.name === n); const say = (n) => at(named(n).guid).attributes;
    assert.deepEqual([say('101')[PROP + 'Name'], say('101')[PROP + 'LongName'], say('Plan 1')[PROP + 'LongName'], say('Testprojekt')[PROP + 'LongName']], ['101', 'Kök', 'Entréplan', 'Kvarnen, etapp 1']);
    assert.deepEqual([say('Vägg 1.1')[PROP + 'PredefinedType'], say('Vägg 1.1')[PROP + 'Tag']], ['SOLIDWALL', 'V11']);
    assert.deepEqual([say('Ljudabsorbent')[PROP + 'PredefinedType'], say('Ljudabsorbent')[PROP + 'ObjectType'], say('Skift 1')[PROP + 'ObjectType']], ['USERDEFINED', 'AKUSTIK', 'Bärlager']);
    // The layers in metres, in their order, on what has them in IFC.
    assert.deepEqual(say('Vägg 1.1')[PROP + 'MaterialLayers'], [{ Material: 'Betong', LayerThickness: 0.15 }, { Material: 'Mineralull', LayerThickness: 0.05, IsVentilated: false, Name: 'Isolering', Description: 'Mellan reglar', Category: 'LoadBearing', Priority: 20 }]);
    assert.deepEqual([say('Vägg 1.1')[PROP + 'LayerSetName'], say('Vägg 1.1')[PROP + 'LayerSetDirection'], say('Vägg 1.1')[PROP + 'OffsetFromReferenceLine']], ['Vägg 200', 'AXIS2', 0]);
    assert.ok(!(PROP + 'MaterialLayers' in say('Ljudabsorbent')), 'the type has them'); assert.deepEqual(at(G(15)).attributes[PROP + 'MaterialLayers'], [{ Material: 'Betong', LayerThickness: 0.0125 }, { LayerThickness: 0.02, IsVentilated: true }]);
    // The membership stands on the member; a group is a node of its own.
    assert.deepEqual(say('101')[MEMBER], [{ ref: step.uuidOf(G(1)) }, { ref: step.uuidOf(G(3)) }]);
    assert.deepEqual([at(G(1)).attributes['bsi::ifc::class'].code, at(G(1)).attributes[PROP + 'LongName'], at(G(1)).attributes[MEMBER], at(G(5)).attributes[PROP + 'PredefinedType']], ['IfcZone', 'Lägenhet 1', [{ ref: step.uuidOf(G(3)) }], 'VENTILATION']);
    const head = JSON.parse(decode(files[0].bytes)); assert.deepEqual(Object.keys(head.schemas).filter((k) => k === MEMBER), [MEMBER], 'the file says what the key holds');
    // Back as IFC 4.3, valid and the same; read again it is written the same.
    const out = await ifcx.toIfc(files, { created: '2026-12-23T00:00:00' }); const back = await io.read(out.bytes);
    assert.deepEqual(told(back), told(was)); assert.equal(out.facts.groups, 4);
    assert.deepEqual(Array.from(back.groups.keys()).sort(), Array.from(was.groups.keys()).sort(), 'the groups keep their GlobalIds');
    const ifc = decode(out.bytes); assert.ok(!/IFCPROPERTYSINGLEVALUE\('(LongName|Tag|MaterialLayers|LayerSet\w+|DirectionSense|partofsystem)'/.test(ifc), 'nothing is said twice');
    assert.equal((ifc.match(/IFCMATERIALLAYERSETUSAGE\(/g) || []).length, 1, 'the walls share their layers');
    const rep = await step.validate(out.bytes); assert.deepEqual(rep.findings, [], 'valid: ' + JSON.stringify(rep.findings.slice(0, 5)));
    assert.deepEqual(told(await io.read((await ifcx.toIfc(await filesOf(await io.divided(back, () => 'A')))).bytes)), told(was), 'a second time round');
    return 'ok';
  }, 120000);

  test('ifcx more P-881: a change of them is a layer that gives the model back, a group taken away is gone', async (assert) => {
    if (!(await reader())) return NO_READER;
    const io = D.require('io/exporters/ifcx'); const files = await filesOf(await io.divided(await io.read(encode(text())), () => 'A'));
    const from = await ifcx.toIfc(files, { frames: true }); const base = await io.read(from.bytes); let ifc = decode(from.bytes);
    const change = (a, b) => { const next = ifc.replace(a, b); assert.ok(next !== ifc, String(a)); ifc = next; };
    change("'K\\X2\\00F6\\X0\\k',.ELEMENT.", "'Pentry',.ELEMENT."); change(/'V11',\.SOLIDWALL\./, '$,.PARTITIONING.'); change(/(IFCMATERIALLAYER\(#\d+,)0\.15/, '$10.12'); change("'Tilluft',.VENTILATION.", "'Tilluft',.EXHAUST.");
    // The group of what is let goes, with its members' word of it.
    const group = (/#(\d+)=IFCGROUP\(/.exec(ifc) || [])[1]; change(new RegExp(`#\\d+=IFCRELASSIGNSTOGROUP\\([^;]*,#${group}\\);\\n`), ''); change(/#\d+=IFCGROUP\([^;]*;\n/, '');
    const now = await io.read(encode(ifc)); const made = await io.difference(base, now, /** @type {any} */ (from));
    const layer = { name: 'change.ifcx', bytes: new Uint8Array(await (await made.writer.file('change', [], '2026-12-23T00:00:00')).arrayBuffer()) }; const nodes = nodesIn([layer]);
    const wall = nodes.get(step.uuidOf(Array.from(now.nodes.values()).find((n) => n.name === 'Vägg 1.1').guid)).attributes;
    assert.deepEqual([wall[PROP + 'Tag'], wall[PROP + 'PredefinedType'], PROP + 'LayerSetName' in wall], [null, 'PARTITIONING', false], 'only what differs');
    assert.equal(nodes.get(step.uuidOf(G(3))).attributes['bsi::ifc::class'], null);
    assert.deepEqual(told(await io.read((await ifcx.toIfc([...files, layer])).bytes)), told(now));
    return 'ok';
  }, 120000);

  /** Two pipes and a tap in a row, one pipe turned, with their ports, a connection either way round and a port of no part. */
  function pipes() {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'portar.ifc' }); const port = {}; const guid = {};
    const place = (x, y, z, axis) => (axis ? m.add(`IFCLOCALPLACEMENT($,#${m.add(`IFCAXIS2PLACEMENT3D(#${m.add(`IFCCARTESIANPOINT((${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}))`)},#${m.add('IFCDIRECTION((1.,0.,0.))')},#${m.add('IFCDIRECTION((0.,1.,0.))')})`)})`) : m.place(x, y, z));
    const part = (key, cls, kind, at, list, old) => {
      guid[key] = m.G(); const id = m.add(`${cls}('${guid[key]}',$,'${key}',$,$,#${place(...at)},#${m.box(0.1, 0.1, 2)},$,.${kind}.)`);
      const own = list.map(([name, flow, ...p]) => { guid[key + name] = m.G(); return (port[key + name] = m.add(`IFCDISTRIBUTIONPORT('${guid[key + name]}',$,'${name}',$,$,#${place(...p)},$,.${flow}.,.PIPE.,.HEATING.)`)); });
      if (old) for (const p of own) m.add(`IFCRELCONNECTSPORTTOELEMENT('${m.G()}',$,$,$,#${p},#${id})`); else m.add(`IFCRELNESTS('${m.G()}',$,$,$,#${id},${m.list(own)})`);
      return id;
    };
    const all = [part('R1', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [1, 1, 0], [['a', 'SINK', 1, 1, 0, true], ['b', 'SOURCE', 1, 1, 2, true]]), part('R2', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [1, 1, 2, true], [['a', 'SINK', 1, 1, 2, true], ['b', 'NOTDEFINED', 3, 1, 2]], true), part('T', 'IFCSANITARYTERMINAL', 'SINK', [3, 1, 2], [['a', 'SINK', 3, 1, 2]])];
    m.contain(m.storeys[0], all); m.properties([port.R1a], 'Pset_DistributionPortCommon', { PortNumber: 'IFCINTEGER(1)' });
    for (const [a, b] of [['R1b', 'R2a'], ['Ta', 'R2b']]) m.add(`IFCRELCONNECTSPORTS('${m.G()}',$,$,$,#${port[a]},#${port[b]},$)`);
    m.add(`IFCDISTRIBUTIONPORT('${m.G()}',$,'Lös',$,$,$,$,$,$,$)`);
    return { m, guid };
  }
  /** The ports of a model by their element and name. */
  const portsOf = (x) => { const say = (g) => { const p = x.ports.get(g); return p ? x.nodes.get(p.owner).name + p.name : '?'; };
    return Object.fromEntries(Array.from(x.ports.values(), (p) => [say(p.guid), [p.flow || '', p.to.map(say), p.more, p.place.map((v) => Math.round(v * 1e4) / 1e4), p.guid]]).sort((a, b) => (a[0] < b[0] ? -1 : 1))); };

  test('ifcx more P-1579: the ports with their places, flow and connections are written on IFCX\'s own keys and come back, also through a change', async (assert) => {
    if (!(await reader())) return NO_READER;
    const io = D.require('io/exporters/ifcx'); const { m, guid } = pipes(); const was = await io.read(encode(m.text())); const said = portsOf(was);
    assert.deepEqual([Object.keys(said), said.R1b[0], said.R1b[1], said.Ta[1], said.R2b[0]], [['R1a', 'R1b', 'R2a', 'R2b', 'Ta'], 'SOURCE', ['R2a'], ['R2b'], '']);
    const files = await filesOf(await io.divided(was, (n) => n.cls)); const nodes = nodesIn(files); const at = (key) => nodes.get(step.uuidOf(guid[key]));
    assert.equal(at('R1').children[Object.keys(at('R1').children).find((k) => /^IfcDistributionPort/.test(k))], step.uuidOf(guid.R1a), 'a port hangs under its part');
    const FLOW = 'bsi::ifc::system::flowdirection'; const TO = 'bsi::ifc::system::connectsto';
    assert.deepEqual([at('R1b').attributes[FLOW], at('R1b').attributes[TO], FLOW in at('R2b').attributes, TO in at('R2a').attributes, at('R1b').attributes[PROP + 'SystemType']], ['SOURCE', [{ ref: step.uuidOf(guid.R2a) }], false, false, 'HEATING'], 'said on the relating port');
    assert.deepEqual(at('Ta').attributes['usd::xformop'].transform[3], [3, 1, 2, 1]);
    const from = await ifcx.toIfc(files, { frames: true }); const base = await io.read(from.bytes); const ifc = decode(from.bytes);
    assert.deepEqual(portsOf(base), said, 'back as they were, with their GlobalIds'); assert.deepEqual([(ifc.match(/IFCRELCONNECTSPORTS\(/g) || []).length, (ifc.match(/IFCRELNESTS\(/g) || []).length], [2, 3]);
    assert.ok(!/IFCPROPERTYSINGLEVALUE\('(connectsto|flowdirection|SystemType|PredefinedType)'/.test(ifc) && /'PortNumber'/.test(ifc), 'nothing is said twice');
    const rep = await step.validate(from.bytes); assert.deepEqual(rep.findings, [], 'valid: ' + JSON.stringify(rep.findings.slice(0, 5)));
    // Nothing changed is nothing written; then a port turned round and moved, a connection let go and a port taken away.
    assert.equal((await io.difference(base, await io.read(from.bytes), /** @type {any} */ (from))).writer.nodes.size, 0);
    let next = ifc; const change = (a, b) => { const s = next.replace(a, b); assert.ok(s !== next, String(a)); next = s; }; const id = (g) => (new RegExp(`#(\\d+)=IFCDISTRIBUTIONPORT\\('${g.replace(/\$/g, '\\$')}'`).exec(next) || [])[1];
    const [r1a, r1b, r2a, ta] = ['R1a', 'R1b', 'R2a', 'Ta'].map((k) => id(guid[k]));
    change(new RegExp(`#\\d+=IFCRELCONNECTSPORTS\\([^;]*#${r1b},#${r2a},\\$\\);\n`), ''); change(new RegExp(`(#${ta}=IFCDISTRIBUTIONPORT\\([^;]*)\\.SINK\\.`), '$1.SOURCE.');
    const local = (new RegExp(`#${ta}=IFCDISTRIBUTIONPORT\\('[^']+',\\$,'a',\\$,\\$,#(\\d+)`).exec(next) || [])[1]; const axis = (new RegExp(`#${local}=IFCLOCALPLACEMENT\\(#\\d+,#(\\d+)`).exec(next) || [])[1]; const point = (new RegExp(`#${axis}=IFCAXIS2PLACEMENT3D\\(#(\\d+)`).exec(next) || [])[1];
    change(new RegExp(`#${point}=IFCCARTESIANPOINT\\([^;]*;`), `#${point}=IFCCARTESIANPOINT((3.5,1.,2.));`);
    change(new RegExp(`#${r1a}=IFCDISTRIBUTIONPORT\\([^;]*;\n`), ''); change(new RegExp(`\\(#${r1a},#${r1b}\\)`), `(#${r1b})`); change(new RegExp(`#\\d+=IFCRELDEFINESBYPROPERTIES\\([^;]*\\(#${r1a}\\)[^;]*;\n`), '');
    const now = await io.read(encode(next)); const made = await io.difference(base, now, /** @type {any} */ (from));
    assert.deepEqual(made.counts, { added: 0, removed: 1, changed: 2 });
    const layer = { name: 'change.ifcx', bytes: new Uint8Array(await (await made.writer.file('change', [], '2026-12-23T00:00:00')).arrayBuffer()) };
    const back = portsOf(await io.read((await ifcx.toIfc([...files, layer])).bytes)); assert.deepEqual(back, portsOf(now)); assert.deepEqual([back.Ta[0], back.Ta[3].slice(0, 3), back.R1b[1], 'R1a' in back], ['SOURCE', [3.5, 1, 2], [], false]);
    // What an IFC5 graph will not have: only the port that belongs to nothing.
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Portar');
    try {
      const { lost } = await (await D.ensure(['ifcx'], () => D.require('data/ifcx-from-model'))).losses(ds.id); const of = (key) => (lost.find((x) => x.key === key) || { classes: [] }).classes;
      assert.deepEqual([of('aside'), of('relations'), of('other')], [[['IfcDistributionPort', 1]], [], []], JSON.stringify(lost));
    } finally { await D.require('data/datasets').remove(ds.id); }
    return 'ok';
  }, 120000);

  test('ifcx more P-881: what a type says is the type\'s, and what IFC 4.3 does not have for a class stays a property', async (assert) => {
    if (!(await reader())) return NO_READER;
    const u = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0'); const cls = (code, more) => Object.assign({ 'bsi::ifc::class': { code } }, more);
    const json = { header: { id: 'x', ifcxVersion: 'ifcx_alpha' }, imports: [], schemas: {}, data: [
      { path: u(1), children: { S: u(2) }, attributes: cls('IfcProject') }, { path: u(2), children: { A: u(3), B: u(4), C: u(5) }, attributes: cls('IfcSite', { [PROP + 'LongName']: 'Tomten vid ån' }) },
      { path: u(3), inherits: { wallType: u(6) }, attributes: cls('IfcWall') }, { path: u(4), attributes: cls('IfcSlab', { [PROP + 'PredefinedType']: 'SOLIDWALL', [PROP + 'LongName']: 'Lång' }) },
      { path: u(5), attributes: cls('IfcWall', { [PROP + 'PredefinedType']: ".X.);#1=IFCWALL('", [PROP + 'Tag']: 7, [PROP + 'MaterialLayers']: [{ Material: 'Trä', LayerThickness: -1 }], [MEMBER]: [{ ref: u(9) }, { ref: 5 }] }) },
      { path: u(6), attributes: { [PROP + 'TypeName']: 'YV1', [PROP + 'PredefinedType']: 'SHEAR' } },
    ] };
    const out = await ifcx.toIfc([{ name: 'x.ifcx', bytes: encode(JSON.stringify(json)) }]); const text = decode(out.bytes);
    assert.ok(/IFCWALLTYPE\([^;]*,\$,\.SHEAR\.\);/.test(text) && /IFCWALL\('[^']+',\$,'A'[^;]*,\$,\.NOTDEFINED\.\);/.test(text), 'the type\'s kind, not said of the wall');
    assert.ok(!text.includes("'SHEAR'"), 'nor as a property of it');
    assert.ok(/IFCSLAB\([^;]*\.NOTDEFINED\.\);/.test(text) && text.includes("IFCPROPERTYSINGLEVALUE('PredefinedType',$,IFCLABEL('SOLIDWALL'),$)") && text.includes("IFCPROPERTYSINGLEVALUE('LongName',$"), 'a slab has no such kind, and no long name');
    assert.ok(/IFCSITE\([^;]*,'Tomten vid \\X2\\00E5\\X0\\n',\.ELEMENT\./.test(text) && !/IFCMATERIALLAYER|IFCRELASSIGNSTOGROUP/.test(text), 'a thickness below nothing makes no layer, a group that is not there no membership');
    const rep = await step.validate(out.bytes); assert.deepEqual(rep.findings, [], 'valid: ' + JSON.stringify(rep.findings.slice(0, 5)));
    return 'ok';
  }, 60000);

  /** The house with more of the attributes, constituents, a material list, a group's properties and a chair that stands in one room and bounds the other. */
  function richer() {
    const base = text(); const ids = (cls) => [...base.matchAll(new RegExp(`#(\\d+)=\\s*IFC${cls}\\(`, 'g'))].map((m) => '#' + m[1]);
    const rooms = ids('SPACE'); const slab = ids('SLAB')[0]; const material = ids('MATERIAL'); const storey = ids('BUILDINGSTOREY')[0];
    return base.replace(/ENDSEC;\s*END-ISO/, [
      `#981001=IFCWINDOW('${G(21)}',$,'Fönster 1',$,$,#980007,$,'F1',1200.,1500.,.WINDOW.,.USERDEFINED.,'Fyrluft');`, `#981002=IFCWINDOWTYPE('${G(22)}',$,'F 15x12',$,$,$,$,'F-typ',$,.WINDOW.,.TRIPLE_PANEL_LEFT.,.T.,$);`, `#981003=IFCRELDEFINESBYTYPE('${G(23)}',$,$,$,(#981001),#981002);`,
      `#981004=IFCPILE('${G(24)}',$,'Påle 1',$,$,#980007,$,'P1',.DRIVEN.,.PRECAST_CONCRETE.);`, `#981005=IFCRELCONTAINEDINSPATIALSTRUCTURE('${G(25)}',$,$,$,(#981001,#981004),${storey});`,
      `#981006=IFCFURNITURE('${G(26)}',$,'Bänk',$,$,#980007,$,$,.TABLE.);`, `#981007=IFCRELCONTAINEDINSPATIALSTRUCTURE('${G(27)}',$,$,$,(#981006),${rooms[1]});`,
      `#981008=IFCRELSPACEBOUNDARY2NDLEVEL('${G(28)}',$,'2ndLevel','2a',${rooms[0]},#981006,$,.PHYSICAL.,.EXTERNAL_EARTH.,$,$);`,
      `#981009=IFCMATERIALCONSTITUENTSET('Fönster','Båge och glas',(#981010,#981011));`, `#981010=IFCMATERIALCONSTITUENT('Båge',$,${material[0]},0.25,'Framing');`, `#981011=IFCMATERIALCONSTITUENT('Glas','Tre glas',#981012,$,'Glazing');`, "#981012=IFCMATERIAL('Glas',$,$);",
      `#981013=IFCRELASSOCIATESMATERIAL('${G(29)}',$,$,$,(#981001),#981009);`, `#981014=IFCMATERIALLIST((#981012,${material[0]}));`, `#981015=IFCRELASSOCIATESMATERIAL('${G(30)}',$,$,$,(#981004),#981014);`,
      `#981016=IFCPROPERTYSET('${G(31)}',$,'Pset_ZoneCommon',$,(#981017,#981018));`, "#981017=IFCPROPERTYSINGLEVALUE('Reference',$,IFCIDENTIFIER('1101'),$);", "#981018=IFCPROPERTYSINGLEVALUE('GrossPlannedArea',$,IFCAREAMEASURE(41.5),$);", `#981019=IFCRELDEFINESBYPROPERTIES('${G(32)}',$,$,$,(#980001),#981016);`,
      `#981020=IFCRELSPACEBOUNDARY('${G(33)}',$,$,$,${rooms[0]},${slab},$,.PHYSICAL.,.INTERNAL.);`,
    ].join('\n') + '\nENDSEC;\nEND-ISO').replace(/[^\x00-\x7f]/g, (c) => '\\X2\\' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\');
  }
  /** `told`, with where each stands, the groups' properties and the rooms' boundaries. */
  const wholly = (m) => Object.assign(told(m), { at: Object.fromEntries(Array.from(m.nodes.values(), (n) => [n.name, n.parent]).sort()), sets: Array.from(m.groups.values(), (g) => [g.name, Array.from(g.props, ([s, p]) => [s, ...p])]).sort(),
    bounds: Array.from(m.bounds.values(), (b) => [b.guid, b.cls, b.name, b.description, b.room, b.element, b.more]).sort((a, b) => (a[0] < b[0] ? -1 : 1)) });

  test('ifcx more P-888: sizes, swings, elevations, the position, constituents, groups\' properties and the rooms\' boundaries go to IFC5 and back', async (assert) => {
    if (!(await reader())) return NO_READER;
    const io = D.require('io/exporters/ifcx'); const was = await io.read(encode(richer())); const files = await filesOf(await io.divided(was, () => 'A')); const nodes = nodesIn(files);
    const node = (name) => Array.from(was.nodes.values()).find((x) => x.name === name); const say = (name) => nodes.get(step.uuidOf(node(name).guid)).attributes; const some = (o, names) => names.map((k) => o[PROP + k]);
    assert.deepEqual(some(say('Dörr 1'), ['OverallHeight', 'OverallWidth', 'OperationType']), [2.1, 0.9, undefined], 'metres, and the swing is the type\'s');
    assert.deepEqual(some(nodes.get(step.uuidOf(Array.from(was.types.values()).find((x) => x.name === 'D 10x21').guid)).attributes, ['PredefinedType', 'OperationType']), ['DOOR', 'SINGLE_SWING_LEFT']);
    assert.deepEqual(some(say('Fönster 1'), ['PartitioningType', 'UserDefinedPartitioningType']), ['USERDEFINED', 'Fyrluft']); assert.equal(say('Påle 1')[PROP + 'ConstructionType'], 'PRECAST_CONCRETE');
    assert.deepEqual(some(say('Tomten'), ['RefLatitude', 'RefLongitude', 'RefElevation']), [[63, 49, 30, 0], [20, 15, 46, 0], 0.012]); assert.equal(typeof say('Plan 2')[PROP + 'Elevation'], 'number');
    assert.deepEqual(some(say('Fönster 1'), ['MaterialConstituentSet', 'Materials']), [{ Name: 'Fönster', Description: 'Båge och glas', MaterialConstituents: [{ Name: 'Båge', Material: 'Betong', Fraction: 0.25, Category: 'Framing' }, { Name: 'Glas', Description: 'Tre glas', Material: 'Glas', Category: 'Glazing' }] }, undefined]);
    assert.deepEqual(some(say('Påle 1'), ['Materials']), [['Glas', 'Betong']]);
    assert.deepEqual(some(nodes.get(step.uuidOf(G(1))).attributes, ['Reference']), ['1101'], 'the zone\'s own');
    const bound = nodes.get(step.uuidOf(G(28))).attributes; const room = step.uuidOf(node('101').guid);
    assert.deepEqual([bound['bsi::ifc::class'].code, bound['bsi::ifc::spaceBoundary'], ...some(bound, ['Name', 'Description', 'PhysicalOrVirtualBoundary', 'InternalOrExternalBoundary'])], ['IfcRelSpaceBoundary2ndLevel', { relatingspace: { ref: room }, relatedelement: { ref: step.uuidOf(G(26)) } }, '2ndLevel', '2a', 'PHYSICAL', 'EXTERNAL_EARTH']);
    const out = await ifcx.toIfc(files, { created: '2026-12-23T00:00:00' }); const back = await io.read(out.bytes); const ifc = decode(out.bytes);
    assert.deepEqual(wholly(back), wholly(was)); assert.equal(back.nodes.get(G(26)).parent, node('201').guid, 'the bench stands in its own room, not in the one it bounds');
    assert.ok(!/IFCPROPERTYSINGLEVALUE\('(OverallHeight|OverallWidth|OperationType|Elevation|Ref(Lat|Long|Elev)\w+|MaterialConstituentSet|Materials|relat\w+|spaceBoundary)'/i.test(ifc), 'nothing is said twice'); assert.ok(!Object.keys(out.facts.skipped).some((k) => /Boundary/.test(k)), JSON.stringify(out.facts.skipped));
    const rep = await step.validate(out.bytes); assert.deepEqual(rep.findings, [], 'valid, the zone with one Pset_ZoneCommon: ' + JSON.stringify(rep.findings.slice(0, 5)));
    return 'ok';
  }, 120000);

  test('ifcx more P-888: a change of them is a layer that gives the model back, a boundary taken away or moved too', async (assert) => {
    if (!(await reader())) return NO_READER;
    const io = D.require('io/exporters/ifcx'); const files = await filesOf(await io.divided(await io.read(encode(richer())), () => 'A'));
    const from = await ifcx.toIfc(files, { frames: true }); const base = await io.read(from.bytes); let ifc = decode(from.bytes); const id = (re) => '#' + (re.exec(ifc) || [])[1];
    const change = (a, b) => { const next = ifc.replace(a, b); assert.ok(next !== ifc, String(a)); ifc = next; };
    change(/'D1',2\.1,0\.9,/, "'D1',2.1,1.,"); change('.SINGLE_SWING_LEFT.', '.SINGLE_SWING_RIGHT.'); change("'1101'", "'1102'"); change(/(IFCMATERIALCONSTITUENT\([^;]*)0\.25/, '$10.3'); change('(63,49,30,0)', '$');
    const second = id(/#(\d+)=IFCSPACE\('[^']+',\$,'201'/); change(/(IFCRELSPACEBOUNDARY2NDLEVEL\('[^']+',\$,'2ndLevel','2a',)#\d+/, '$1' + second);
    change(new RegExp(`#\\d+=IFCRELSPACEBOUNDARY\\('${G(33).replace(/\$/g, '\\$')}'[^;]*;\\n`), '');
    const now = await io.read(encode(ifc)); const made = await io.difference(base, now, /** @type {any} */ (from));
    const layer = { name: 'change.ifcx', bytes: new Uint8Array(await (await made.writer.file('change', [], '2026-12-23T00:00:00')).arrayBuffer()) }; const nodes = nodesIn([layer]);
    const door = nodes.get(step.uuidOf(Array.from(now.nodes.values()).find((n) => n.name === 'Dörr 1').guid)).attributes; assert.deepEqual(door, { [PROP + 'OverallWidth']: 1 }, 'only what differs');
    assert.deepEqual([made.counts.removed, made.counts.added, nodes.get(step.uuidOf(G(33))).attributes['bsi::ifc::class']], [1, 0, null]);
    assert.equal(now.bounds.size, base.bounds.size - 1); assert.deepEqual(wholly(await io.read((await ifcx.toIfc([...files, layer])).bytes)), wholly(now));
    return 'ok';
  }, 120000);

  test('ifcx more P-888: a value IFC would not take stays a property, and a boundary to what is not there is left out', async (assert) => {
    if (!(await reader())) return NO_READER;
    const u = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0'); const cls = (code, more) => Object.assign({ 'bsi::ifc::class': { code } }, more);
    const json = { header: { id: 'x', ifcxVersion: 'ifcx_alpha' }, imports: [], schemas: {}, data: [
      { path: u(1), children: { S: u(2) }, attributes: cls('IfcProject') }, { path: u(2), children: { R: u(3), D: u(4) }, attributes: cls('IfcSite', { [PROP + 'RefLatitude']: [59, 75, 0], [PROP + 'RefElevation']: 4.5 }) },
      { path: u(3), children: { B: u(5), C: u(6) }, attributes: cls('IfcSpace') }, { path: u(4), attributes: cls('IfcDoor', { [PROP + 'OverallHeight']: -2, [PROP + 'OverallWidth']: 0.9, [PROP + 'OperationType']: '.X.' }) },
      { path: u(5), attributes: cls('IfcRelSpaceBoundary', { 'bsi::ifc::spaceBoundary': { relatedelement: { ref: u(4) } }, [PROP + 'PhysicalOrVirtualBoundary']: "PHYSICAL.);'" }) },
      { path: u(6), attributes: cls('IfcRelSpaceBoundary', { 'bsi::ifc::spaceBoundary': { relatedelement: { ref: u(9) } } }) },
    ] };
    const out = await ifcx.toIfc([{ name: 'x.ifcx', bytes: encode(JSON.stringify(json)) }]); const text = decode(out.bytes);
    assert.ok(/IFCDOOR\([^;]*,\$,0\.9,\.NOTDEFINED\.,\.NOTDEFINED\.,\$\);/.test(text) && text.includes("IFCPROPERTYSINGLEVALUE('OverallHeight',$") && text.includes("IFCPROPERTYSINGLEVALUE('OperationType',$,IFCLABEL('.X.'),$)"), 'no height below nothing and no such swing');
    assert.ok(/IFCSITE\([^;]*\.ELEMENT\.,\$,\$,4\.5,\$,\$\);/.test(text) && text.includes("IFCPROPERTYSINGLEVALUE('RefLatitude',$"), 'no 75 minutes');
    assert.equal((text.match(/=IFCRELSPACEBOUNDARY\([^;]*,\$,\.NOTDEFINED\.,\.NOTDEFINED\.\);/g) || []).length, 1, 'one of the two, in the room it hangs under');
    const site = (/#(\d+)=IFCSITE\(/.exec(text) || [])[1]; const door = (/#(\d+)=IFCDOOR\(/.exec(text) || [])[1]; assert.ok(new RegExp(`IFCRELCONTAINEDINSPATIALSTRUCTURE\\([^;]*\\(#${door}\\),#${site}\\)`).test(text), 'the door stands on the site');
    const rep = await step.validate(out.bytes); assert.deepEqual(rep.findings, [], 'valid: ' + JSON.stringify(rep.findings.slice(0, 5)));
    return 'ok';
  }, 60000);
})();
