// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the installations' network (P-299): analysis/network-checks follows the ports of a small water system and finds the open
 * ends, the opposed directions, the kinds of system that do not match, the system in two pieces and the parts without ports or a
 * system; a sound network passes; and the card Installationernas nät in Kontrollera shows it. No network calls and no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const made = [];
  const load = async (file) => { const ds = await D.require('io/import').run(file, { format: 'model' }, null, file.name); made.push(ds.id); return ds; };

  /** A pump, two pipes and a tap in a row; `bad` breaks it in one way per check. */
  function water(bad) {
    const m = D.require('tests/fixtures/small-ifc').start({ name: bad ? 'nat-fel.ifc' : 'nat.ifc' });
    const ids = {}; const port = {};
    const part = (key, cls, kind) => { ids[key] = m.add(`${cls}('${m.G()}',$,'${key}',$,$,#${m.place()},#${m.box(0.1, 0.1, 1)},$,.${kind}.)`); return ids[key]; };
    const ports = (key, old, ...list) => {
      const own = list.map(([name, flow, system = 'DOMESTICCOLDWATER']) => (port[key + name] = m.add(`IFCDISTRIBUTIONPORT('${m.G()}',$,'${name}',$,$,$,$,.${flow}.,.PIPE.,.${system}.)`)));
      // One way of the two to say whose the ports are.
      if (old) for (const p of own) m.add(`IFCRELCONNECTSPORTTOELEMENT('${m.G()}',$,$,$,#${p},#${ids[key]})`);
      else m.add(`IFCRELNESTS('${m.G()}',$,$,$,#${ids[key]},${m.list(own)})`);
    };
    const join = (a, b) => m.add(`IFCRELCONNECTSPORTS('${m.G()}',$,$,$,#${port[a]},#${port[b]},$)`);
    part('Pump', 'IFCPUMP', 'CIRCULATOR'); ports('Pump', false, ['in', 'SINK'], ['ut', 'SOURCE']);
    part('Ror1', 'IFCPIPESEGMENT', 'RIGIDSEGMENT'); ports('Ror1', true, ['in', 'SINK'], ['ut', 'SOURCE']);
    part('Ror2', 'IFCPIPESEGMENT', 'RIGIDSEGMENT'); ports('Ror2', false, ['in', bad ? 'SOURCE' : 'SINK'], ['ut', 'SOURCE']);
    part('Kran', 'IFCSANITARYTERMINAL', 'SINK'); ports('Kran', false, ['in', 'SINK', bad ? 'DOMESTICHOTWATER' : 'DOMESTICCOLDWATER']);
    join('Pumput', 'Ror1in'); join('Ror1ut', 'Ror2in'); join('Ror2ut', 'Kranin');
    const members = ['Pump', 'Ror1', 'Ror2', 'Kran'];
    if (bad) {
      part('Stump', 'IFCPIPESEGMENT', 'RIGIDSEGMENT'); ports('Stump', false, ['a', 'NOTDEFINED'], ['b', 'NOTDEFINED']);
      part('Ventil', 'IFCVALVE', 'ISOLATING'); ports('Ventil', false, ['a', 'NOTDEFINED']); join('Stumpa', 'Ventila');
      part('Losdon', 'IFCAIRTERMINAL', 'DIFFUSER'); ports('Losdon', false, ['a', 'SINK', 'SUPPLYAIR']);
      part('Portlos', 'IFCPIPEFITTING', 'BEND');
      members.push('Stump', 'Ventil', 'Portlos');
    }
    m.contain(m.storeys[0], Object.values(ids));
    const system = m.add(`IFCDISTRIBUTIONSYSTEM('${m.G()}',$,'KV1',$,$,$,.DOMESTICCOLDWATER.)`);
    m.add(`IFCRELASSIGNSTOGROUP('${m.G()}',$,$,$,${m.list(members.map((k) => ids[k]))},$,#${system})`);
    return { file: m.file(), ids };
  }

  test('network: open ends, direction, system and connectedness, and a sound network passes (P-299)', async (assert) => {
    const mod = await D.ensure(['draw'], () => D.require('analysis/network-checks'));
    const { file, ids } = water(true);
    const r = await mod.run((await load(file)).id);
    const of = (id) => r.checks.find((c) => c.id === id);
    assert.deepEqual(['N01', 'N02', 'N03', 'N04', 'N05', 'N06', 'N07'].map((id) => [id, of(id).count, of(id).ids]), [
      ['N01', 1, [ids.Portlos]], ['N02', 1, [ids.Stump]], ['N03', 1, [ids.Losdon]], ['N04', 2, [ids.Ror2, ids.Ror1]],
      ['N05', 1, [ids.Ror2]], ['N06', 1, [ids.Stump, ids.Ventil]], ['N07', 1, [ids.Losdon]]], JSON.stringify(r.checks));
    assert.deepEqual([r.parts, r.ports, r.connections, r.openAtEnds], [8, 11, 4, 2], 'the pump\'s open intake and the terminal are said apart');
    assert.deepEqual(of('N04').examples.map((x) => mod.detailOf({ id: 'N04' }, x)), [D.t('netcheck.N04.out'), D.t('netcheck.N04.source', { to: 'IfcPipeSegment Ror2' })]);
    assert.equal(mod.detailOf({ id: 'N06' }, of('N06').examples[0]), D.t('netcheck.N06.found', { n: 2, m: 2 }));
    assert.equal(of('N06').examples[0].namn, 'KV1');
    const good = await mod.run((await load(water(false).file)).id);
    assert.ok(good.checks.every((c) => c.status === (['N08', 'N09', 'N10', 'N11', 'N12', 'N13', 'N14'].includes(c.id) ? 'unread' : 'pass')), 'the ports have no places or sizes here, only the two pipes\' bodies: ' + JSON.stringify(good.checks));
    assert.deepEqual(good.unread.map((u) => [u.why, u.checks.join()]), [['places', 'N08,N09,N10,N13'], ['sizes.part', 'N11'], ['portsize', 'N12'], ['tree', 'N14']], 'each said to be untried, and why');
    const none = await mod.run((await load(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }))).id);
    assert.deepEqual([none.parts, none.checks.every((c) => c.status === 'unread')], [0, true], 'a house without installations is not said to pass');
    return JSON.stringify(r.counts);
  }, 60000);

  test('network: a pipe whose length was changed without its port is found, a branch on the side is not (P-1576)', async (assert) => {
    const mod = await D.ensure(['draw'], () => D.require('analysis/network-checks'));
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'portar.ifc' }); const ids = {};
    /** A pipe straight up from its foot, with ports at these places from it. */
    const pipe = (key, foot, length, places, cls = 'IFCPIPESEGMENT') => {
      ids[key] = m.add(`${cls}('${m.G()}',$,'${key}',$,$,#${m.place(...foot)},#${m.box(0.1, 0.1, length)},$,.RIGIDSEGMENT.)`);
      const own = places.map((p, i) => m.add(`IFCDISTRIBUTIONPORT('${m.G()}',$,'${i}',$,$,#${m.place(foot[0] + p[0], foot[1] + p[1], foot[2] + p[2])},$,.NOTDEFINED.,.PIPE.,.HEATING.)`));
      m.add(`IFCRELNESTS('${m.G()}',$,$,$,#${ids[key]},${m.list(own)})`);
    };
    pipe('Hel', [0, 0, 0], 4, [[0, 0, 0], [0, 0, 4]]);
    pipe('Längre', [1, 0, 0], 5, [[0, 0, 0], [0, 0, 3.925]]);
    pipe('Kortare', [2, 0, 0], 2, [[0, 0, 0], [0, 0, 3]]);
    pipe('Avstick', [3, 0, 0], 4, [[0, 0, 0], [0, 0, 4], [0.05, 0, 2], [0, 0, 1]], 'IFCDUCTSEGMENT');
    pipe('Kapad i sidled', [4, 0, 0], 0.4, [[-2, 0, 0.2], [2, 0, 0.2]], 'IFCDUCTSEGMENT');
    m.contain(m.storeys[0], Object.values(ids));
    const ds = await load(m.file()); const c = (await mod.run(ds.id)).checks.find((x) => x.id === 'N10');
    assert.deepEqual([c.ids, c.examples.map((x) => Math.round(x.far * 1000) / 1000)], [[ids['Längre'], ids.Kortare], [1.075, 1]], JSON.stringify(c));
    assert.equal(mod.detailOf(c, c.examples[1]), D.t('netcheck.N10.found', { d: '1' }));
    const bare = await mod.run(ds.id); assert.deepEqual(bare.checks.filter((x) => ['N05', 'N06', 'N07', 'N09'].includes(x.id)).map((x) => x.status), ['unread', 'unread', 'unread', 'unread'], 'without a connection or a system there is nothing to pass');
    return 'ok';
  }, 60000);

  /** A network of parts with their ports, each with its place, flow and size, and the connections; `kind` the ports' and the system's. */
  function netOf(kind, name = 'nat.ifc') {
    const m = D.require('tests/fixtures/small-ifc').start({ name }); const ids = {}; const port = {}; const member = [];
    const direction = (v) => m.add(`IFCDIRECTION((${v.map((x) => x.toFixed(9)).join(',')}))`); const point = (v) => m.add(`IFCCARTESIANPOINT((${v.map((x) => x.toFixed(6)).join(',')}))`);
    const profile = (z) => (z.length > 1 ? m.add(`IFCRECTANGLEHOLLOWPROFILEDEF(.AREA.,$,$,${z[0].toFixed(4)},${z[1].toFixed(4)},0.001,$,$)`) : m.add(`IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,$,$,${(z[0] / 2).toFixed(6)},0.003)`));
    const context = m.add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${m.add(`IFCAXIS2PLACEMENT3D(#${point([0, 0, 0])},$,$)`)},$)`);
    /** A part; `size` [diameter] or [width, height] gives it a profile from its first port to its second; one without a name is an end alone. */
    const part = (key, cls, type, list, size) => {
      const [a, b] = list.map((x) => x[2]); let shape = '$'; let at = m.place(...(a || [0, 0, 0]));
      if (size && a && b) {
        const way = [0, 1, 2].map((k) => b[k] - a[k]); const far = Math.hypot(...way); const z = way.map((v) => v / far); const across = Math.abs(z[2]) > 0.9 ? [1, 0, 0] : [-z[1], z[0], 0];
        at = m.add(`IFCLOCALPLACEMENT($,#${m.add(`IFCAXIS2PLACEMENT3D(#${point(a)},#${direction(z)},#${direction(across)})`)})`);
        shape = '#' + m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${context},'Body','SweptSolid',(#${m.add(`IFCEXTRUDEDAREASOLID(#${profile(size)},#${m.add(`IFCAXIS2PLACEMENT3D(#${point([0, 0, 0])},$,$)`)},#${direction([0, 0, 1])},${far.toFixed(6)})`)}))`)}))`);
      }
      ids[key] = m.add(`${cls}('${m.G()}',$,'${key}',$,$,#${at},${shape},$,${type ? `.${type}.` : '$'})`); member.push(ids[key]);
      const own = list.filter((x) => x[0]).map(([n, flow, p, said]) => {
        const id = port[key + n] = m.add(`IFCDISTRIBUTIONPORT('${m.G()}',$,'${n}',$,$,${p ? '#' + m.place(...p) : '$'},$,.${flow}.,.${/DUCT|AIR|FAN/.test(cls) ? 'DUCT' : 'PIPE'}.,${(said && said.system) || kind ? `.${(said && said.system) || kind}.` : '$'})`);
        if (said && !said.system) m.properties([id], said.NominalWidth ? 'Pset_DistributionPortTypeDuct' : 'Pset_DistributionPortTypePipe', Object.fromEntries(Object.entries(said).map(([k, v]) => [k, `IFCPOSITIVELENGTHMEASURE(${v.toFixed(4)})`])));
        return id;
      });
      if (own.length) m.add(`IFCRELNESTS('${m.G()}',$,$,$,#${ids[key]},${m.list(own)})`);
    };
    const join = (a, b, by) => m.add(`IFCRELCONNECTSPORTS('${m.G()}',$,$,$,#${port[a]},#${port[b]},${by ? '#' + ids[by] : '$'})`);
    /** A system of these parts, by their names. */
    const system = (key, type, keys) => { ids[key] = m.add(`IFCDISTRIBUTIONSYSTEM('${m.G()}',$,'${key}',$,$,$,${type ? `.${type}.` : '$'})`); m.add(`IFCRELASSIGNSTOGROUP('${m.G()}',$,$,$,${m.list(keys.map((k) => ids[k]))},$,#${ids[key]})`); };
    const save = async () => { m.contain(m.storeys[0], member); return load(m.file()); };
    const done = async (type = kind) => { const all = Object.keys(ids); system('S1', type, all); return save(); };
    return { m, ids, port, part, join, system, save, done };
  }
  const checksOf = async () => D.ensure(['draw'], () => D.require('analysis/network-checks'));
  const words = (mod, r, id) => { const c = r.checks.find((x) => x.id === id); return c.examples.map((x) => mod.detailOf(c, x)); };

  test('network: connected ports of other sizes, and a port against its own profile, like against like (P-1601)', async (assert) => {
    const mod = await checksOf(); const n = netOf('HEATING', 'matt.ifc');
    // DN 100 to DN 100 of other materials fits; 0.11 to 0.075 outside does not, unless what realises the connection takes it down.
    n.part('A', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [['1', 'SINK', [0, 0, 0], { NominalDiameter: 0.1 }], ['2', 'SOURCE', [2, 0, 0], { NominalDiameter: 0.1, OuterDiameter: 0.11 }]], [0.11]);
    n.part('B', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [['1', 'SINK', [2, 0, 0], { NominalDiameter: 0.1 }], ['2', 'SOURCE', [4, 0, 0]]], [0.1143]);
    n.part('C', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [['1', 'SINK', [4, 0, 0]], ['2', 'SOURCE', [6, 0, 0], { OuterDiameter: 0.09 }]], [0.075]);
    n.part('D', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [['1', 'SINK', [6, 0, 0]], ['2', 'SOURCE', [8, 0, 0]]], [0.05]); n.part('Krage', 'IFCPIPEFITTING', 'TRANSITION', []);
    n.part('E', 'IFCVALVE', 'ISOLATING', [['1', 'SINK', [8, 0, 0], { NominalDiameter: 0.04 }], ['2', 'SOURCE', [8.1, 0, 0]]]);
    n.join('A2', 'B1'); n.join('B2', 'C1'); n.join('C2', 'D1', 'Krage'); n.join('D2', 'E1');
    const r = await mod.run((await n.done()).id); const of = (id) => r.checks.find((c) => c.id === id);
    assert.deepEqual([of('N11').ids, words(mod, r, 'N11')], [[n.ids.B], [D.t('netcheck.N11.found', { a: D.require('ui/i18n').formatNumber(114.3), b: '75', to: 'IfcPipeSegment C' })]], JSON.stringify(of('N11')));
    assert.deepEqual([of('N12').ids, words(mod, r, 'N12')], [[n.ids.C], [D.t('netcheck.N12.found', { a: '90', b: '75', port: '2' })]], JSON.stringify(of('N12')));
    const left = Object.fromEntries(r.unread.map((u) => [u.why, u.n])); assert.deepEqual([left['sizes.part'], left['portsize.part']], [1, 6], 'a nominal size says nothing of a profile\'s: ' + JSON.stringify(r.unread));
    // Ducts: either side may be the width, and the sheet is no difference; round to rectangular is one.
    const d = netOf('VENTILATION', 'kanalmatt.ifc');
    d.part('K1', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [['1', 'SINK', [0, 0, 0]], ['2', 'SOURCE', [2, 0, 0], { NominalWidth: 0.2, NominalHeight: 0.4 }]], [0.401, 0.201]); d.part('K2', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [['1', 'SINK', [2, 0, 0]], ['2', 'SOURCE', [4, 0, 0]]], [0.4, 0.2]);
    d.part('Spiro', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [['1', 'SINK', [4, 0, 0]], ['2', 'SOURCE', [6, 0, 0]]], [0.2]); d.join('K12', 'K21'); d.join('K22', 'Spiro1');
    const e = await mod.run((await d.done()).id); assert.deepEqual(['N11', 'N12'].map((id) => e.checks.find((c) => c.id === id).ids), [[d.ids.K2], []]); assert.equal(e.checks.find((c) => c.id === 'N12').status, 'unread', 'one port of six says its size, so the check has not passed');
    // A bend with the pipe's own section is of its size; what is wider, as a socket, cannot be told, and then N11 has not passed (G493).
    const bent = async (wide) => {
      const f = netOf('HEATING', 'bojar.ifc'); const at = (x) => [['1', 'SINK', [x, 0, 0]], ['2', 'SOURCE', [x + 1, 0, 0]]];
      f.part('A', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', at(0), [0.11]); f.part('B', 'IFCPIPEFITTING', 'BEND', at(1), [0.11]); f.part('C', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', at(2), [0.11]); f.join('A2', 'B1'); f.join('B2', 'C1');
      if (wide) { f.part('M', 'IFCPIPEFITTING', 'CONNECTOR', at(3), [0.13]); f.join('C2', 'M1'); }
      const got = await mod.run((await f.done()).id); return [got.checks.find((c) => c.id === 'N11').status, got.checks.find((c) => c.id === 'N11').count, got.unread.filter((u) => u.checks.includes('N11')).map((u) => u.n)];
    };
    assert.deepEqual([await bent(false), await bent(true)], [['pass', 0, []], ['unread', 0, [1]]]);
    return 'ok';
  }, 60000);

  test('network: a waste pipe that rises or lies flat is found, and the least fall only by the person\'s own figure (P-1601)', async (assert) => {
    const mod = await checksOf(); const n = netOf('SEWAGE', 'fall.ifc'); const pipe = (key, a, b, flow = ['SINK', 'SOURCE']) => n.part(key, 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [['1', flow[0], a], ['2', flow[1], b]]);
    pipe('Faller', [0, 0, 1], [4, 0, 0.92]); pipe('Faller lite', [0, 1, 1], [4, 1, 0.98]); pipe('Plant', [0, 2, 1], [4, 2, 1]); pipe('Stiger', [0, 3, 1], [4, 3, 1.04]); pipe('Stam', [0, 4, 3], [0, 4, 0]); pipe('Stam upp', [0, 5, 0], [0, 5, 3]);
    pipe('Bakvand', [0, 6, 1], [4, 6, 1.08], ['SOURCE', 'SINK']); pipe('Utan riktning', [0, 7, 1], [4, 7, 1.04], ['NOTDEFINED', 'NOTDEFINED']);
    const ds = await n.done(); const r = await mod.run(ds.id, { least: null }); const c = r.checks.find((x) => x.id === 'N13'); const k = (id) => n.ids[id];
    assert.deepEqual([c.ids, words(mod, r, 'N13')], [[k('Plant'), k('Stiger'), k('Stam upp')], [D.t('netcheck.N13.flat'), D.t('netcheck.N13.uphill', { d: '10' }), D.t('netcheck.N13.rise', { d: '3' })]], JSON.stringify(c));
    assert.deepEqual(r.unread.filter((u) => u.checks.includes('N13')), [{ why: 'fall.part', checks: ['N13'], n: 1, part: true }, { why: 'least', checks: ['N13'], part: true }], 'what is not tried is said');
    const own = await mod.run(ds.id, { least: { fall: 0.012, source: 'projektets krav' } }); const with1 = own.checks.find((x) => x.id === 'N13');
    assert.deepEqual([with1.ids, words(mod, own, 'N13')[0]], [[k('Faller lite'), k('Plant'), k('Stiger'), k('Stam upp'), k('Utan riktning')], D.t('netcheck.N13.little', { d: '5', least: '12', source: 'projektets krav' })]);
    // Heating may lie flat: nothing to try, and said so.
    const h = netOf('HEATING', 'plant.ifc'); h.part('Plant', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [['1', 'SINK', [0, 0, 1]], ['2', 'SOURCE', [4, 0, 1]]]); const warm = await mod.run((await h.done()).id);
    assert.deepEqual([warm.checks.find((x) => x.id === 'N13').status, warm.unread.some((u) => u.why === 'waste')], ['unread', true]);
    return 'ok';
  }, 60000);

  test('network: ducts in a ring are found with their parts alone, a tree and a ring of heating are not (P-1601)', async (assert) => {
    const mod = await checksOf();
    /** Four parts in a ring with a branch and a second ring beyond a single duct. */
    const ring = async (kind, cls, closed) => {
      const n = netOf(kind, kind + closed + '.ifc'); const part = (key, ...names) => n.part(key, cls, null, names.map((x) => [x, 'NOTDEFINED', null]));
      for (const key of ['A', 'B', 'C', 'D']) part(key, '1', '2', '3'); part('Gren', '1', '2'); part('E', '1', '2', '3'); part('F', '1', '2');
      n.join('A2', 'B1'); n.join('B2', 'C1'); n.join('C2', 'D1'); n.join('A3', 'Gren1'); n.join('Gren2', 'E1'); n.join('E2', 'F1'); if (closed) { n.join('D2', 'A1'); n.join('E3', 'F2'); }
      const r = await mod.run((await n.done()).id); return { n, r, c: r.checks.find((x) => x.id === 'N14') };
    };
    const { n, r, c } = await ring('VENTILATION', 'IFCDUCTFITTING', true);
    assert.deepEqual([c.found.map((x) => x.ids), words(mod, r, 'N14')], [[['A', 'B', 'C', 'D'].map((k) => n.ids[k]), [n.ids.E, n.ids.F]], [D.t('netcheck.N14.found', { n: 4 }), D.t('netcheck.N14.found', { n: 2 })]], 'the duct between them is in no ring');
    assert.equal((await ring('VENTILATION', 'IFCDUCTFITTING', false)).c.status, 'pass'); assert.equal((await ring('HEATING', 'IFCPIPEFITTING', true)).c.status, 'unread');
    return 'ok';
  }, 60000);

  test('network: a system without a source, and parts the flow does not reach from it (P-1601)', async (assert) => {
    const mod = await checksOf(); const seg = (n, key, flow = ['SINK', 'SOURCE']) => n.part(key, 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [['1', flow[0], null], ['2', flow[1], null]]);
    const air = (o = {}) => {
      const n = netOf('VENTILATION', 'luft.ifc'); if (o.fan !== false) n.part('Flakt', 'IFCFAN', null, [['1', 'SINK', null], ['2', 'SOURCE', null]]);
      seg(n, 'Fran'); seg(n, 'Till'); n.part('T', 'IFCDUCTFITTING', 'JUNCTION', [['1', 'SINK', null], ['2', 'SOURCE', null], ['3', o.turned ? 'SINK' : 'SOURCE', null]]); seg(n, 'Gren', o.turned ? ['SOURCE', 'SINK'] : undefined); n.part('Don', 'IFCAIRTERMINAL', 'DIFFUSER', [['1', o.turned ? 'SOURCE' : 'SINK', null]]); n.part('Don 2', 'IFCAIRTERMINAL', 'DIFFUSER', [['1', 'SINK', null]]);
      n.part('Galler', 'IFCAIRTERMINAL', 'GRILLE', [['1', 'SOURCE', null]]);
      if (o.fan !== false) { n.join('Fran2', 'Flakt1'); n.join('Flakt2', 'Till1'); } else n.join('Fran2', 'Till1');
      n.join('Galler1', 'Fran1'); n.join('Till2', 'T1'); n.join('T2', 'Don 21'); n.join('T3', 'Gren1'); n.join('Gren2', 'Don1'); if (o.loose) { seg(n, 'Los', ['NOTDEFINED', 'NOTDEFINED']); n.part('Losdon', 'IFCAIRTERMINAL', 'DIFFUSER', [['1', 'NOTDEFINED', null]]); n.join('Los2', 'Losdon1'); }
      return n;
    };
    const run = async (n, type) => { const r = await mod.run((await n.done(type)).id); const [a, b] = ['N15', 'N16'].map((id) => r.checks.find((c) => c.id === id)); return { r, a, b, status: [a.status, b.status] }; };
    assert.deepEqual((await run(air())).status, ['pass', 'pass'], 'both what the fan draws from and what it blows to');
    const none = air({ fan: false }); const without = await run(none); assert.deepEqual([without.status, without.a.count, without.a.examples[0].namn, words(mod, without.r, 'N15')], [['fail', 'unread'], 1, 'S1', [D.t('netcheck.N15.found', { n: 7 })]]);
    const turned = air({ turned: true }); const wrong = await run(turned); assert.deepEqual([wrong.b.ids, words(mod, wrong.r, 'N16')], [[turned.ids.Gren, turned.ids.Don], [D.t('netcheck.N16.against', { n: 2, first: 'IfcDuctSegment Gren', from: 'IfcFan Flakt' })]], JSON.stringify(wrong.b));
    const loose = air({ loose: true }); const apart = await run(loose); assert.deepEqual([apart.b.ids, words(mod, apart.r, 'N16')], [[loose.ids.Los, loose.ids.Losdon], [D.t('netcheck.N16.apart', { n: 2, first: 'IfcDuctSegment Los', from: 'IfcFan Flakt' })]]);
    // A pipe that comes in from outside the file, and waste, which has no source.
    const cold = netOf('DOMESTICCOLDWATER', 'servis.ifc'); cold.part('Servis', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [['1', 'SINK', null], ['2', 'SOURCE', null]]); cold.part('Kran', 'IFCSANITARYTERMINAL', 'SINK', [['1', 'SINK', null]]); cold.join('Servis2', 'Kran1'); assert.deepEqual((await run(cold)).status, ['unread', 'unread']);
    return 'ok';
  }, 90000);

  test('network: the least fall and its source are typed in the card, kept with the answer and used in Brister (P-1601)', async (assert) => {
    await checksOf(); const n = netOf('SEWAGE', 'eget.ifc'); n.part('Ror', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [['1', 'SINK', [0, 0, 1]], ['2', 'SOURCE', [4, 0, 0.98]]]); const ds = await n.done();
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 3000, 'the dataset'); shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'network'); const q = (sel) => /** @type {any} */ (card.querySelector(sel));
      const run = async () => { const old = q('[data-network-summary]'); const b = q('[data-network-run]'); (b.querySelector('button') || b).click(); await waitFor(() => q('[data-network-summary]') && q('[data-network-summary]') !== old, 30000, 'the result'); };
      const type = (sel, v) => { q(sel).value = v; q(sel).dispatchEvent(new Event('change')); };
      type('[data-network-least]', '10'); await run(); assert.ok(!q('[data-network-check="N13"]') && q('[data-network-unread="least"]'), 'a figure without a source is not used');
      type('[data-network-source]', 'projektets krav'); await run();
      assert.ok(q('[data-network-check="N13"]').textContent.includes('projektets krav') && !q('[data-network-unread="least"]') && !/netcheck\./.test(card.textContent), card.textContent);
      const mod = D.require('analysis/network-checks'); await waitFor(async () => (await mod.run(ds.id)).least, 5000, 'the figure kept'); assert.equal((await mod.run(ds.id)).checks.find((c) => c.id === 'N13').count, 1);
      const got = await D.ensure(['kontrollera'], () => D.require('analysis/defects').gather(ds.id)); const mine = got.defects.find((d) => d.key === 'network/N13');
      assert.ok(mine && mine.open.length === 1 && mine.open[0].id === n.ids.Ror && mine.open[0].guid, 'a finding of its own, that can be an issue: ' + JSON.stringify(mine)); assert.ok(got.unread.some((u) => u.of === 'netcheck' && u.why === 'tree') === false && got.unread.some((u) => u.of === 'netcheck'), JSON.stringify(got.unread));
    } finally { root.remove(); for (const id of made.splice(0)) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 120000);

  const PIPE = ['IFCPIPESEGMENT', 'RIGIDSEGMENT'];
  /** What is found, short: the proposals by kind with the parts' names, and why the rest is not proposed. */
  const short = (found) => {
    const of = (p) => (p.kind === 'port' ? `${p.port.owner.namn} ${p.port.name} ${p.flow}`.trim() : p.kind === 'join' ? `${p.a.owner.namn} ${p.b.owner.namn}` : p.kind === 'member' ? `${p.node.namn} ${p.system.name}` : p.kind === 'kind' ? `${p.system.name} ${p.type}` : `${p.name} ${p.parts.map((n) => n.namn).join('+')}`);
    return { made: found.proposals.map((p) => p.kind + ': ' + of(p)), unsure: found.unsure.map((x) => `${x.why} ${x.n}`) };
  };
  const mendsOf = async () => D.ensure(['kontrollera'], () => D.require('analysis/network-mends'));

  /** Steps told apart, those laid together for many elements too, without their refs. @param {any[]} steps @returns {Array<{tool: string, args: any}>} */
  const apart = (steps) => D.require('ai/many-steps').each(steps.map((s) => Object.assign({}, s.args, { tool: s.tool }))).map(({ tool, ref, app, ...args }) => ({ tool, args }));

  test('network: ports that are missing and open ends that meet are proposed, as steps the change set takes (P-1608)', async (assert) => {
    const mends = await mendsOf(); const n = netOf('HEATING', 'laga-portar.ifc');
    // B has no ports, C one alone and D both: what D says of the flow is followed back through the new ports.
    n.part('A', ...PIPE, [['1', 'SINK', [0, 0, 0]], ['2', 'SOURCE', [2, 0, 0]]], [0.05]); n.part('B', ...PIPE, [['', '', [2, 0, 0]], ['', '', [2, 0, 3]]], [0.05]);
    n.part('C', ...PIPE, [['1', 'NOTDEFINED', [2, 0, 3]], ['', '', [2, 4, 3]]], [0.05]); n.part('D', ...PIPE, [['1', 'SINK', [2, 4.004, 3]], ['2', 'SOURCE', [9, 4.004, 3]]], [0.05]);
    const found = await mends.run((await n.done()).id);
    assert.deepEqual(short(found), { made: ['port: B Start SINK', 'port: B End SOURCE', 'port: C End SOURCE', 'join: A B', 'join: B C', 'join: C D'], unsure: [] });
    const all = new Set(found.proposals); const { steps: laid, left } = mends.stepsOf(found, all); assert.equal(left, 0); assert.deepEqual(laid.map((s) => [s.tool, s.args.operation]), [['create_elements', 'create_port'], ['create_elements', 'connect_ports']], 'laid together for many'); const steps = apart(laid);
    assert.deepEqual(steps.slice(0, 3).map((s) => [s.tool, s.args.element, s.args.name, s.args.flow_direction, s.args.predefined_type, s.args.system_type, s.args.at]),
      [['create_port', n.ids.B, 'Start', 'SINK', 'PIPE', 'HEATING', [0, 0, 0]], ['create_port', n.ids.B, 'End', 'SOURCE', 'PIPE', 'HEATING', [0, 0, 3]], ['create_port', n.ids.C, 'End', 'SOURCE', 'PIPE', 'HEATING', [0, 0, 4]]], 'in the element\'s own coordinates');
    assert.deepEqual(steps.slice(3).map((s) => [s.tool, s.args.port, s.args.other]), [['connect_ports', n.port.A2, 'new-1'], ['connect_ports', 'new-2', n.port.C1], ['connect_ports', 'new-3', n.port.D1]], 'from the port the flow leaves');
    const wt = D.require('ai/write-tools'); const set = wt.create('laga'); for (const s of laid) { const out = wt.call(set, s.tool, s.args); assert.ok(!out.error, JSON.stringify(out)); }
    // A port taken away takes its connection with it; what the flow is beyond it D still says.
    const less = new Set(found.proposals.filter((p) => !(p.kind === 'port' && p.port.name === 'Start'))); const rest = apart(mends.stepsOf(found, less).steps);
    assert.deepEqual(rest.map((s) => [s.tool, s.args.flow_direction || s.args.port]), [['create_port', 'SOURCE'], ['create_port', 'SOURCE'], ['connect_ports', 'new-1'], ['connect_ports', 'new-2']], JSON.stringify(rest));
    assert.deepEqual(mends.wordsOf(found.proposals[0]), { text: D.t('netmend.port', { name: 'B', port: 'Start' }), why: 'IfcPipeSegment: ' + D.t('netmend.port.why.SINK') });
    assert.equal(mends.wordsOf(found.proposals[5]).text, D.t('netmend.join', { a: 'C', b: 'D' })); assert.equal(mends.wordsOf(found.proposals[5]).why, ['IfcPipeSegment: ' + D.t('netmend.join.why', { d: '4' }), ...['size', 'medium', 'system'].map((k) => D.t('netmend.join.' + k))].join(', '));
    const sound = netOf('HEATING', 'laga-hel.ifc'); sound.part('A', ...PIPE, [['1', 'SINK', [0, 0, 0]], ['2', 'SOURCE', [2, 0, 0]]], [0.05]); sound.part('B', ...PIPE, [['1', 'SINK', [2, 0, 0]], ['2', 'SOURCE', [4, 0, 0]]], [0.05]); sound.join('A2', 'B1');
    assert.deepEqual(short(await mends.run((await sound.done()).id)), { made: [], unsure: [] }, 'an open end with nothing at it is no mend');
    return 'ok';
  }, 60000);

  test('network: what is not certain is told with why, never proposed (P-1608)', async (assert) => {
    const mends = await mendsOf(); const n = netOf('HEATING', 'laga-oviss.ifc'); let y = 0;
    /** Two pipes end to end on a line of their own. */
    const pair = (key, more = {}) => { y += 2; const z = more.sizes || [0.05, 0.05]; const f = more.flow || ['SOURCE', 'SINK']; n.part(key + '1', ...PIPE, [['1', 'NOTDEFINED', [0, y, 0]], ['2', f[0], [2, y, 0]]], [z[0]]); n.part(key + '2', ...(more.cls || PIPE), [['1', f[1], [2, y, 0], more.system ? { system: more.system } : null], ['2', 'NOTDEFINED', [4, y, 0]]], [z[1]]); };
    pair('Lika'); pair('Matt', { sizes: [0.05, 0.075] }); pair('Mot', { flow: ['SOURCE', 'SOURCE'] }); pair('Slag', { cls: ['IFCDUCTSEGMENT', 'RIGIDSEGMENT'] }); pair('System', { system: 'CHILLEDWATER' }); pair('Tre');
    n.part('Tre3', ...PIPE, [['1', 'SINK', [2, y, 0]], ['2', 'SOURCE', [2, y, 5]]], [0.05]);
    n.part('Kort', ...PIPE, [['', '', [0, 20, 0]], ['', '', [2, 20, 0]], ['1', 'NOTDEFINED', [0, 20, 0]], ['2', 'NOTDEFINED', [3, 20, 0]]], [0.05]); n.part('Bojd', 'IFCPIPEFITTING', 'BEND', []); n.part('Formlos', ...PIPE, []);
    const found = await mends.run((await n.done()).id); const got = short(found);
    assert.deepEqual(got, { made: ['join: Lika1 Lika2'], unsure: ['noport 1', 'shape 1', 'moved 1', 'many 1', 'size 1', 'medium 1', 'against 1', 'systems 1', 'direction 12'] }, JSON.stringify(got));
    assert.deepEqual(found.unsure.find((x) => x.why === 'many').ids, ['Tre1', 'Tre2', 'Tre3'].map((k) => n.ids[k]));
    for (const x of found.unsure) assert.ok(!D.t('netmend.unsure.' + x.why, { n: x.n }).startsWith('netmend'), x.why);
    return 'ok';
  }, 60000);

  test('network: the system of a part, the kind of a system and a system for parts in none, when only one is possible (P-1608)', async (assert) => {
    const mends = await mendsOf(); const n = netOf('HEATING', 'laga-system.ifc'); const seg = (key, system) => n.part(key, ...PIPE, ['1', '2'].map((x) => [x, 'NOTDEFINED', null, system ? { system } : null]));
    /** Pipes in a row, each connected to the next. */
    const row = (keys, system) => { for (const k of keys) seg(k, system); keys.slice(1).forEach((k, i) => n.join(keys[i] + '2', k + '1')); };
    row(['A', 'B', 'C', 'D']); row(['E', 'F', 'G']); row(['H', 'I'], 'CHILLEDWATER'); row(['K1', 'K2']); seg('Ensam'); row(['L', 'M', 'N'], 'CHILLEDWATER');
    n.system('VS1', 'HEATING', ['A', 'E', 'L']); n.system('VS2', 'HEATING', ['G']); n.system('Utan', '', ['K1', 'K2']);
    n.m.add(`IFCDISTRIBUTIONSYSTEM('${n.m.G()}',$,'Egen',$,'Varmluft',$,.USERDEFINED.)`);
    const found = await mends.run((await n.save()).id); const got = short(found);
    assert.deepEqual(got.made, ['member: B VS1', 'member: C VS1', 'member: D VS1', 'kind: Utan HEATING', `system: ${D.t('model.edit.pipe.system.CHILLEDWATER')} H+I`], JSON.stringify(got)); assert.deepEqual(got.unsure.filter((x) => !/^(noplace|direction)/.test(x)), ['between 1', 'strange 2', 'lone 1'], JSON.stringify(got));
    const { steps } = mends.stepsOf(found, new Set(found.proposals.filter((p) => !(p.kind === 'member' && p.node.namn === 'C'))));
    assert.deepEqual(steps, [{ tool: 'set_group', args: { ids: [n.ids.B, n.ids.D], id: n.ids.VS1 } }, { tool: 'set_group', args: { ids: [n.ids.K1], id: n.ids.Utan, predefined_type: 'HEATING' } },
      { tool: 'set_group', args: { ids: [n.ids.H, n.ids.I], kind: 'system', name: D.t('model.edit.pipe.system.CHILLEDWATER'), predefined_type: 'CHILLEDWATER' } }]);
    // The person's own name goes into the step, and one that another system has does not (G498).
    const ui = { button: D.require('ui/basic').button, toast: { show() {} } }; const opens = D.require('data/open-in'); const was = [mends.run, opens.open]; const handed = /** @type {any[]} */ ([]); const part = D.require('ui/kinds/network-mends').create({ ui, shell: { log() {} } }, { id: 'x' }); document.body.append(part);
    try {
      mends.run = async () => found; opens.open = (/** @type {any} */ _c, /** @type {any} */ _id, /** @type {any} */ x) => { handed.push(x.openModelAi.steps); };
      const press = (/** @type {string} */ sel) => { const b = /** @type {any} */ (part.querySelector(sel)); (b.querySelector('button') || b).click(); }; press('[data-network-mends-find]'); const field = () => /** @type {any} */ (part.querySelector('[data-network-mend-name="CHILLEDWATER"]')); await waitFor(field, 5000, 'the name');
      const write = (/** @type {string} */ v) => { const i = field(); i.value = v; i.dispatchEvent(new Event('change')); }; assert.equal(field().value, D.t('model.edit.pipe.system.CHILLEDWATER')); write('VS1'); assert.ok(field().error, 'another system has it'); write('KB01'); assert.ok(field().closest('li').textContent.includes('KB01'));
      press('[data-network-mends-take]'); assert.ok(apart(handed[0]).some((x) => x.tool === 'set_group' && x.args.name === 'KB01' && x.args.predefined_type === 'CHILLEDWATER'), JSON.stringify(handed));
    } finally { [mends.run, opens.open] = was; part.remove(); }
    const wt = D.require('ai/write-tools'); const set = wt.create('laga'); for (const s of steps) { const out = wt.call(set, s.tool, s.args); assert.ok(!out.error, JSON.stringify(out)); }
    return 'ok';
  }, 60000);

  test('network: pipes and fittings drawn as surfaces and without ports are joined by where they lie, and get size and length (P-1756, P-1757)', async (assert) => {
    const mends = await mendsOf(); const { file, ids } = D.require('tests/fixtures/skin-pipes').make(); const ds = await load(file());
    const { mouthsOf } = D.require('data/body-mouths'); const cube = [0, 1].flatMap((z) => [[0, 0], [0.4, 0], [0.4, 0.2], [0, 0.2]].map(([x, y]) => [x, y, z * 3]));
    assert.deepEqual(mouthsOf(cube, [[3, 2, 1, 0], [4, 5, 6, 7]]).map((x) => [x.round, Math.round(Math.max(x.w, x.h) * 1000), Math.round(Math.min(x.w, x.h) * 1000), x.at.map((v) => Math.round(v * 1000) / 1000)]), [[false, 400, 200, [0.2, 0.1, 0]], [false, 400, 200, [0.2, 0.1, 3]]], 'the two ends of a duct');
    const read = await (await checksOf()).read(ds.id, true, true); const run = (key) => read.runs.get(ids[key]); const mm = (v) => Math.round(v * 1000);
    assert.deepEqual(['A', 'B', 'D'].map((k) => [run(k).size.round, mm(run(k).size.w), mm(run(k).size.h), mm(run(k).items[0].depth)]), [[true, 50, 50, 2000], [true, 50, 50, 2900], [false, 400, 200, 3000]], 'measures of the surfaces alone');
    const found = await mends.run(ds.id); const said = found.proposals.map((p) => (p.kind === 'port' ? `${p.port.owner.namn}: ${p.port.name}` : p.kind === 'join' ? [p.a.owner.namn, p.b.owner.namn].sort().join('-') : p.kind)).sort();
    assert.deepEqual(said, ['A-Bojd', 'A: End', 'A: Start', 'B-Bojd', 'B: End', 'B: Start', 'Bojd: Port 1', 'Bojd: Port 2', 'C-Tank', 'C: End', 'C: Start', 'D: End', 'D: Start', 'Tank: Port 1'], JSON.stringify(found.unsure));
    const why = (name) => mends.wordsOf(found.proposals.find((p) => p.kind === 'port' && p.port.owner.namn === name)).why;
    assert.ok(why('Bojd').includes(D.t('netmend.port.at.mouth', { name: 'A' })) && why('Tank').includes(D.t('netmend.port.at.inside', { name: 'C' })), why('Bojd') + ' / ' + why('Tank'));
    // In rounds, as the card finds them, the same as at once.
    const as = (x) => [x.proposals.map((p) => [p.kind, mends.wordsOf(p)]), x.unsure.map((u) => [u.why, u.n, u.ids])]; const fresh = await (await checksOf()).read(ds.id, true, true); const how = (x) => ({ places: x.places, runs: x.runs, sizes: x.sizes, mouths: x.mouths, schema: 'IFC4' });
    assert.deepEqual(as(await mends.proposed(fresh.net, how(fresh))), as(mends.propose(read.net, how(read))), 'in rounds the same');
    const { steps, left } = mends.stepsOf(found, new Set(found.proposals)); assert.equal(left, 0); const wt = D.require('ai/write-tools'); const set = wt.create('ytor'); for (const s of steps) { const out = wt.call(set, s.tool, s.args); assert.ok(!out.error, JSON.stringify(out)); }
    return 'ok';
  }, 60000);

  test('network: a coupling as short as the reach of a port is joined to both its pipes in the first round (P-1846)', async (assert) => {
    const mends = await mendsOf(); const checks = await checksOf(); const places = {}; const els = []; const ents = []; let id = 100; const part = (/** @type {number} */ el, /** @type {string} */ typ, /** @type {number[][]} */ ats) => { els.push({ id: el, guid: 'e' + el, typ, namn: 'P' + el }); for (const at of ats) { const p = id++; places['p' + p] = at; ents.push({ id: p, typ: 'IFCDISTRIBUTIONPORT', args: ['p' + p, null, '', null, null, null, null, null, null, null] }, { id: 1000 + p, typ: 'IFCRELNESTS', args: ['', null, null, null, { r: el }, [{ r: p }]] }); } };
    part(1, 'IfcPipeSegment', [[0, 0, 0], [2, 0, 0]]); part(2, 'IfcPipeFitting', [[2.0004, 0, 0], [2.0099, 0, 0]]); part(3, 'IfcPipeSegment', [[2.0101, 0, 0], [4, 0, 0]]);
    // One of 2 mm, whose ends the file keeps a hair apart.
    part(7, 'IfcPipeSegment', [[0, 5, 0], [2, 5, 0]]); part(8, 'IfcPipeFitting', [[2.0000003, 5, 0], [2.0019999, 5, 0]]); part(9, 'IfcPipeSegment', [[2.002, 5, 0], [4, 5, 0]]);
    // Three ends as near each other: nothing tells which two belong together.
    part(4, 'IfcPipeSegment', [[0, 9, 0], [2, 9, 0]]); part(5, 'IfcPipeSegment', [[2.001, 9, 0], [4, 9, 0]]); part(6, 'IfcPipeSegment', [[2.0005, 9.0009, 0], [2, 12, 0]]);
    const got = mends.propose(checks.networkOf(els, ents), { places, schema: 'IFC4' }); assert.deepEqual(got.proposals.filter((p) => p.kind === 'join').map((p) => [p.a.owner.id, p.b.owner.id].sort().join('-')).sort(), ['1-2', '2-3', '7-8', '8-9'], JSON.stringify(got.unsure)); assert.deepEqual(got.unsure.find((x) => x.why === 'many').ids.slice().sort(), [4, 5, 6]);
    return 'ok';
  }, 60000);

  test('network: the mends in the card, some taken away, open as steps in the model\'s changes (P-1608)', async (assert) => {
    await mendsOf(); const n = netOf('HEATING', 'laga-kort.ifc'); const at = [[0, 0, 0], [3, 0, 0], [3, 4, 0], [3, 4, 3], [8, 4, 3]];
    for (let i = 0; i < 4; i++) n.part('Ror ' + (i + 1), ...PIPE, i % 2 ? [['', '', at[i]], ['', '', at[i + 1]]] : [['1', 'SINK', at[i]], ['2', 'SOURCE', at[i + 1]]], [0.05]);
    n.part('Bojd', 'IFCPIPEFITTING', 'BEND', []); n.part('Pump', 'IFCPUMP', null, [['1', 'SINK', [8, 4, 3]], ['2', 'SOURCE', [8.3, 4, 3]]]);
    const ds = await n.done('');
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 3000, 'the dataset'); shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'network'); const q = (sel) => /** @type {any} */ (card.querySelector(sel)); const press = (sel) => { const b = q(sel); (b.querySelector('button') || b).click(); };
      press('[data-network-run]'); await waitFor(() => q('[data-network-mends-find]'), 30000, 'the result'); press('[data-network-mends-find]'); await waitFor(() => q('[data-network-mends-take]'), 30000, 'the mends');
      const boxes = (kind) => Array.from(card.querySelectorAll(`[data-network-mend="${kind}"]`)); const words = () => q('[data-network-mends-chosen]').textContent;
      assert.deepEqual([boxes('port').length, boxes('join').length, boxes('kind').length, words()], [4, 4, 1, D.t('netmend.chosen', { n: 9 })]); assert.ok(q('[data-network-unsure="noport"]') && !/netmend\./.test(card.textContent), card.textContent);
      // The words of a row are whole however narrow it is, and what could not be tried is folded after the mends.
      const row = boxes('port')[0].closest('label'); row.style.width = '180px'; for (const span of row.querySelectorAll('span')) assert.ok(span.scrollWidth <= span.clientWidth + 1 || getComputedStyle(span).whiteSpace === 'normal', span.textContent);
      const last = q('[data-network-untried]'); assert.ok(!last.open && Number(last.getAttribute('data-network-untried')) === last.querySelectorAll('[data-network-unread]').length && q('[data-network-mends]').compareDocumentPosition(last) & Node.DOCUMENT_POSITION_FOLLOWING, 'last, folded'); row.style.width = '';
      // The last port goes, and the connection that needs it with it.
      boxes('port')[3].click(); assert.deepEqual([boxes('join').filter((x) => x.disabled).length, words()], [1, D.t('netmend.chosen', { n: 7 })]); boxes('port')[3].click(); assert.equal(words(), D.t('netmend.chosen', { n: 9 })); boxes('kind')[0].click();
      const handed = /** @type {any[]} */ ([]); const off = shell.store.subscribe((x) => { if (x.openModelAi && x.openModelAi.steps) handed.push(x.openModelAi); });
      press('[data-network-mends-take]'); await waitFor(() => handed.length, 10000, 'the steps handed over'); off();
      assert.deepEqual([handed[0].datasetId, handed[0].mode, apart(handed[0].steps).map((x) => x.tool)], [ds.id, 'change', [...Array(4).fill('create_port'), ...Array(4).fill('connect_ports')]], 'without the kind that was taken away');
    } finally { root.remove(); for (const id of made.splice(0)) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('network: the card in Kontrollera (P-299)', async (assert) => {
    const ds = await load(water(true).file);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 3000, 'the dataset');
      shell.store.set({ selectedId: ds.id });
      shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'network');
      const b = card.querySelector('[data-network-run]'); /** @type {any} */ (b.querySelector('button') || b).click();
      await waitFor(() => card.querySelector('[data-network-counts]'), 30000, 'the result');
      assert.equal(card.querySelector('[data-network-counts]').getAttribute('data-network-counts'), '0,6,2,0');
      assert.equal(card.querySelector('[data-network-ends]').getAttribute('data-network-ends'), '2');
      assert.ok(!/netcheck\./.test(card.textContent), 'every text is there');
    } finally {
      root.remove();
      for (const id of made.splice(0)) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 90000);
})();
