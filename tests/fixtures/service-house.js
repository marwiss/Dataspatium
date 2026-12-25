// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The drawings' house (tests/fixtures/drawing-house) with installations of its own (P-1616): supply air LB01-T in round ducts with a tee to a terminal,
 * extract air LB01-F in a rectangular duct with a fire damper, heating VS1 in thin pipes with a valve, a bend and a riser through the
 * roof, cold water KV1 without a size, and electricity: the circuit G1 from a board by a cable to an outlet and on to another with no
 * cable drawn, and a cable ladder. `tower` is three storeys of nothing but installations: heating with a boiler and a stack with
 * radiators, cold water straight through a storey, and a fan with ducts down and one duct that hangs on nothing. Each part has its ports with places, ways and connections. Made up; nothing comes from a real project.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/service-house', ['tests/fixtures/drawing-house', 'tests/fixtures/small-ifc'], (house, small) => {
    /** A part: key, class, PredefinedType, its form ([diameter] or [width, height] between its two first ports, or 'box' with a side), ports [x, y, z, way, nominal or 0] and its system. @type {any[][]} */
    const PARTS = [
      ['T1', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [0.315], [[0.8, 1.2, 2.2, 'SINK'], [2.2, 1.2, 2.2, 'SOURCE']], 'LB01-T'],
      ['T-ror', 'IFCDUCTFITTING', 'JUNCTION', [0.315], [[2.2, 1.2, 2.2, 'SINK'], [2.6, 1.2, 2.2, 'SOURCE'], [2.4, 1.4, 2.2, 'SOURCE']], 'LB01-T'],
      ['T2', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [0.315], [[2.6, 1.2, 2.2, 'SINK'], [5.6, 1.2, 2.2, 'SOURCE']], 'LB01-T'],
      ['T3', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [0.16], [[2.4, 1.4, 2.2, 'SINK'], [2.4, 4.4, 2.2, 'SOURCE']], 'LB01-T'],
      ['Tilluftsdon', 'IFCAIRTERMINAL', 'DIFFUSER', 0.3, [[2.4, 4.4, 2.2, 'SINK']], 'LB01-T'],
      ['Franluftsdon', 'IFCAIRTERMINAL', 'GRILLE', 0.3, [[6.6, 6, 2.2, 'SOURCE']], 'LB01-F'],
      ['F1', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [0.4, 0.2], [[6.6, 6, 2.2, 'SINK'], [7.8, 6, 2.2, 'SOURCE']], 'LB01-F'],
      ['Brandspjall', 'IFCDAMPER', 'FIREDAMPER', [0.4, 0.2], [[7.8, 6, 2.2, 'SINK'], [8, 6, 2.2, 'SOURCE']], 'LB01-F'],
      ['F2', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [0.4, 0.2], [[8, 6, 2.2, 'SINK'], [9.5, 6, 2.2, 'SOURCE']], 'LB01-F'],
      ['V1', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [0.022], [[0.6, 7.3, 0.2, 'SINK', 0.02], [2.4, 7.3, 0.2, 'SOURCE', 0.02]], 'VS1'],
      ['Ventil', 'IFCVALVE', 'ISOLATING', [0.04], [[2.4, 7.3, 0.2, 'SINK', 0.02], [2.5, 7.3, 0.2, 'SOURCE', 0.02]], 'VS1'],
      ['V2', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [0.022], [[2.5, 7.3, 0.2, 'SINK', 0.02], [5.4, 7.3, 0.2, 'SOURCE', 0.02]], 'VS1'],
      ['Boj', 'IFCPIPEFITTING', 'BEND', [0.022], [[5.4, 7.3, 0.2, 'SINK', 0.02], [5.45, 7.3, 0.25, 'SOURCE', 0.02]], 'VS1'],
      ['Stam', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [0.022], [[5.45, 7.3, 0.25, 'SINK', 0.02], [5.45, 7.3, 4.5, 'SOURCE', 0.02]], 'VS1'],
      ['K1', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', null, [[6.5, 1.5, 0.3, 'SINK'], [9.2, 1.5, 0.3, 'SOURCE']], 'KV1'],
      ['AC1', 'IFCELECTRICDISTRIBUTIONBOARD', 'DISTRIBUTIONBOARD', 0.4, [[1, 5, 1.2, 'SOURCE']], 'G1'],
      ['E1', 'IFCCABLESEGMENT', 'CABLESEGMENT', [0.012], [[1, 5, 1.2, 'SINK'], [5, 5, 1.2, 'SOURCE']], 'G1'],
      ['Uttag 1', 'IFCOUTLET', 'POWEROUTLET', 0.085, [[5, 5, 1.2, 'SINK'], [5, 5.05, 1.2, 'SOURCE']], 'G1'],
      ['Uttag 2', 'IFCOUTLET', 'POWEROUTLET', 0.085, [[5, 6.4, 1.2, 'SINK']], 'G1'],
      ['Stege', 'IFCCABLECARRIERSEGMENT', 'CABLELADDERSEGMENT', [0.3, 0.06], [[6.5, 3.5, 2.3, 'SINK'], [9.4, 3.5, 2.3, 'SOURCE']], 'Kanalisation'],
    ];
    const JOINS = [['T1', 1, 'T-ror', 0], ['T-ror', 1, 'T2', 0], ['T-ror', 2, 'T3', 0], ['T3', 1, 'Tilluftsdon', 0], ['Franluftsdon', 0, 'F1', 0], ['F1', 1, 'Brandspjall', 0], ['Brandspjall', 1, 'F2', 0], ['V1', 1, 'Ventil', 0], ['Ventil', 1, 'V2', 0], ['V2', 1, 'Boj', 0], ['Boj', 1, 'Stam', 0], ['AC1', 0, 'E1', 0], ['E1', 1, 'Uttag 1', 0], ['Uttag 1', 1, 'Uttag 2', 0]];
    const SYSTEMS = { 'LB01-T': 'VENTILATION', 'LB01-F': 'EXHAUST', VS1: 'HEATING', KV1: 'DOMESTICCOLDWATER', G1: 'ELECTRICAL', Kanalisation: 'ELECTRICAL' };

    /** The tower's, each with its storey last. @type {any[][]} */
    const TOWER = [
      ['Panna', 'IFCBOILER', 'WATER', 0.6, [[1, 1, 0.5, 'SOURCE', 0.032]], 'VS1', 'Plan 1'],
      ['P1', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [0.04], [[1, 1, 0.5, 'SINK', 0.032], [2.9, 1, 0.5, 'SOURCE', 0.032]], 'VS1', 'Plan 1'],
      ['J1', 'IFCPIPEFITTING', 'JUNCTION', [0.04], [[2.9, 1, 0.5, 'SINK', 0.032], [3.1, 1, 0.5, 'SOURCE', 0.015], [3, 1, 0.6, 'SOURCE', 0.025]], 'VS1', 'Plan 1'],
      ['P2', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [0.02], [[3.1, 1, 0.5, 'SINK', 0.015], [5, 1, 0.5, 'SOURCE', 0.015]], 'VS1', 'Plan 1'],
      ['Radiator:348811', 'IFCSPACEHEATER', 'RADIATOR', 0.5, [[5, 1, 0.5, 'SINK', 0.015]], 'VS1', 'Plan 1'],
      ['Stam 1', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [0.03], [[3, 1, 0.6, 'SINK', 0.025], [3, 1, 3.5, 'SOURCE', 0.025]], 'VS1', 'Plan 1'],
      ['J2', 'IFCPIPEFITTING', 'JUNCTION', [0.03], [[3, 1, 3.5, 'SINK', 0.025], [3, 1, 3.6, 'SOURCE', 0.02], [3.1, 1, 3.55, 'SOURCE', 0.015], [2.9, 1, 3.55, 'SOURCE', 0.015]], 'VS1', 'Plan 2'],
      ['P3', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [0.02], [[3.1, 1, 3.55, 'SINK', 0.015], [5, 1, 3.55, 'SOURCE', 0.015]], 'VS1', 'Plan 2'],
      ['Radiator:348812', 'IFCSPACEHEATER', 'RADIATOR', 0.5, [[5, 1, 3.55, 'SINK', 0.015]], 'VS1', 'Plan 2'],
      ['P4', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [0.02], [[2.9, 1, 3.55, 'SINK', 0.015], [1, 1, 3.55, 'SOURCE', 0.015]], 'VS1', 'Plan 2'],
      ['Radiator:348813', 'IFCSPACEHEATER', 'RADIATOR', 0.5, [[1, 1, 3.55, 'SINK', 0.015]], 'VS1', 'Plan 2'],
      ['Stam 2', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [0.025], [[3, 1, 3.6, 'SINK', 0.02], [3, 1, 6.5, 'SOURCE', 0.02]], 'VS1', 'Plan 2'],
      ['Radiator:348814', 'IFCSPACEHEATER', 'RADIATOR', 0.5, [[3, 1, 6.5, 'SINK', 0.02]], 'VS1', 'Plan 3'],
      ['K1', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [0.022], [[6, 3, 0.2, 'SINK', 0.022], [6, 3, 6.9, 'SOURCE', 0.022]], 'KV1', 'Plan 1'],
      ['Tvattstall', 'IFCSANITARYTERMINAL', 'WASHHANDBASIN', 0.5, [[6, 3, 6.9, 'SINK', 0.022]], 'KV1', 'Plan 3'],
      ['Flakt', 'IFCFAN', 'CENTRIFUGALRADIAL', 0.6, [[8, 1, 7, 'SOURCE']], 'LB01-T', 'Plan 3'],
      ['D1', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [0.25], [[8, 1, 7, 'SINK'], [8, 1, 2.4, 'SOURCE']], 'LB01-T', 'Plan 3'],
      ['D2', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [0.25], [[8, 1, 2.4, 'SINK'], [8, 4, 2.4, 'SOURCE']], 'LB01-T', 'Plan 1'],
      ['Tilluftsdon', 'IFCAIRTERMINAL', 'DIFFUSER', 0.3, [[8, 4, 2.4, 'SINK']], 'LB01-T', 'Plan 1'],
      ['D3', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [0.16], [[8, 6, 5.4, 'SINK'], [8, 8, 5.4, 'SOURCE']], 'LB01-T', 'Plan 2'],
    ];
    const TOWER_JOINS = [['Panna', 0, 'P1', 0], ['P1', 1, 'J1', 0], ['J1', 1, 'P2', 0], ['P2', 1, 'Radiator:348811', 0], ['J1', 2, 'Stam 1', 0], ['Stam 1', 1, 'J2', 0], ['J2', 2, 'P3', 0], ['P3', 1, 'Radiator:348812', 0], ['J2', 3, 'P4', 0], ['P4', 1, 'Radiator:348813', 0], ['J2', 1, 'Stam 2', 0], ['Stam 2', 1, 'Radiator:348814', 0], ['K1', 1, 'Tvattstall', 0], ['Flakt', 0, 'D1', 0], ['D1', 1, 'D2', 0], ['D2', 1, 'Tilluftsdon', 0]];
    const TOWER_SYSTEMS = { VS1: 'HEATING', KV1: 'DOMESTICCOLDWATER', 'LB01-T': 'VENTILATION' };

    const text = () => written(house.ifcText({}), PARTS, JOINS, SYSTEMS);
    const tower = () => written(small.start({ storeys: ['Plan 1', 'Plan 2', 'Plan 3'], name: 'stammar.ifc' }).text(), TOWER, TOWER_JOINS, TOWER_SYSTEMS);
    /** A file with the parts in it. @param {string} base @param {any[][]} PARTS @param {any[][]} JOINS @param {Record<string, string>} SYSTEMS */
    function written(base, PARTS, JOINS, SYSTEMS) {
      let next = 97000; let g = 1; const out = []; const ids = {}; const ports = {};
      const add = (s) => { const id = next++; out.push(`#${id}=${s};`); return '#' + id; }; const G = () => `'${('0Vvs' + String(g++).padStart(18, '0')).slice(0, 22)}'`;
      const n = (v) => { const s = String(Math.round(v * 1e6) / 1e6); return s.includes('.') ? s : s + '.'; }; const pt = (p) => add(`IFCCARTESIANPOINT((${p.map(n).join(',')}))`); const dir = (p) => add(`IFCDIRECTION((${p.map(n).join(',')}))`);
      const body = (/#(\d+)=IFCGEOMETRICREPRESENTATIONSUBCONTEXT\('Body'/.exec(base) || /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/.exec(base) || [])[1]; const storeyOf = (/** @type {string} */ name) => (new RegExp(`#(\\d+)=IFCBUILDINGSTOREY\\([^;]*'${name}'`).exec(base) || [])[1];
      const solid = (profile, long) => add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(#${body},'Body','SweptSolid',(${add(`IFCEXTRUDEDAREASOLID(${profile},${add(`IFCAXIS2PLACEMENT3D(${pt([0, 0, 0])},$,$)`)},${dir([0, 0, 1])},${n(long)})`)}))`)}))`);
      for (const [key, cls, kind, form, own] of PARTS) {
        const [a, b] = own; let at; let shape = '$';
        if (Array.isArray(form)) {
          const way = [0, 1, 2].map((k) => b[k] - a[k]); const long = Math.hypot(...way); const z = way.map((v) => v / long); const x = Math.abs(z[2]) > 0.9 ? [1, 0, 0] : [-z[1], z[0], 0];
          at = add(`IFCLOCALPLACEMENT($,${add(`IFCAXIS2PLACEMENT3D(${pt(a.slice(0, 3))},${dir(z)},${dir(x)})`)})`); shape = solid(form.length > 1 ? add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${n(form[0])},${n(form[1])})`) : add(`IFCCIRCLEPROFILEDEF(.AREA.,$,$,${n(form[0] / 2)})`), long);
        } else { at = add(`IFCLOCALPLACEMENT($,${add(`IFCAXIS2PLACEMENT3D(${pt(a.slice(0, 3))},$,$)`)})`); if (form) shape = solid(add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${n(form)},${n(form)})`), 0.1); }
        ids[key] = add(`${cls}(${G()},$,'${key}',$,$,${at},${shape},$,.${kind}.)`);
        ports[key] = own.map(([x, y, z, flow, nominal], i) => {
          const p = add(`IFCDISTRIBUTIONPORT(${G()},$,'${i + 1}',$,$,${add(`IFCLOCALPLACEMENT($,${add(`IFCAXIS2PLACEMENT3D(${pt([x, y, z])},$,$)`)})`)},$,.${flow}.,.${/DUCT|DAMPER|AIR/.test(cls) ? 'DUCT' : /CABLECARRIER/.test(cls) ? 'CABLECARRIER' : /CABLE|ELECTRIC|OUTLET/.test(cls) ? 'CABLE' : 'PIPE'}.,$)`);
          if (nominal) add(`IFCRELDEFINESBYPROPERTIES(${G()},$,$,$,(${p}),${add(`IFCPROPERTYSET(${G()},$,'Pset_DistributionPortTypePipe',$,(${add(`IFCPROPERTYSINGLEVALUE('NominalDiameter',$,IFCPOSITIVELENGTHMEASURE(${n(nominal)}),$)`)}))`)})`);
          return p;
        });
        add(`IFCRELNESTS(${G()},$,$,$,${ids[key]},(${ports[key].join(',')}))`);
      }
      for (const [a, i, b, j] of JOINS) add(`IFCRELCONNECTSPORTS(${G()},$,$,$,${ports[a][i]},${ports[b][j]},$)`);
      for (const [name, kind] of Object.entries(SYSTEMS)) add(`IFCRELASSIGNSTOGROUP(${G()},$,$,$,(${PARTS.filter((p) => p[5] === name).map((p) => ids[p[0]]).join(',')}),$,${add(`${/^G\d/.test(name) ? 'IFCDISTRIBUTIONCIRCUIT' : 'IFCDISTRIBUTIONSYSTEM'}(${G()},$,'${name}',$,$,$,.${kind}.)`)})`);
      for (const name of new Set(PARTS.map((p) => p[6] || 'Plan 1'))) add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},$,$,$,(${PARTS.filter((p) => (p[6] || 'Plan 1') === name).map((p) => ids[p[0]]).join(',')}),#${storeyOf(name)})`);
      const end = base.lastIndexOf('ENDSEC;');
      return { text: base.slice(0, end) + out.join('\n') + '\n' + base.slice(end), ids: Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, Number(v.slice(1))])) };
    }
    /** Parts of the caller's own, on storeys of their names (tests/perf-services.js). @param {string[]} storeys @param {any[][]} parts @param {any[][]} joins @param {Record<string, string>} systems */
    const made = (storeys, parts, joins, systems) => written(small.start({ storeys, name: 'installationer.ifc' }).text(), parts, joins, systems);
    return { text, tower, made, written, PARTS, JOINS, SYSTEMS };
  });
})();
