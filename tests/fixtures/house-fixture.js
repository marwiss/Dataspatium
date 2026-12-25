// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A small two-storey house as IFC4 text for the tests of the design checks and the defects: 8 × 5 m, two rooms on each storey, a
 * door from outside, a door between the rooms of each storey, a stair from the lower to the upper and a railing around its hole.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/house-fixture', [], () => {
    const guid = (n) => ('0House' + String(n).padStart(16, '0')).slice(0, 22);
    /**
     * @param {{furniture?: Array<[string, number, number[], number[], string, string?]>, rail?: boolean, stair?: boolean, upperDoor?: boolean, rooms?: boolean, windows?: boolean, envelope?: boolean, app?: string, name?: string, swing?: string}} [o] false leaves the part out; windows: true adds three and a rooflight; envelope: true adds a flat roof and says of every wall, slab and door whether it is outer and its U; swing: the door Dorr 1's OperationType; furniture: each its name, storey, two corners and kind
     * @returns {{text: string, ids: Record<string, number>}} the file and the STEP id of each part by its name
     */
    function house(o = {}) {
      const lines = []; let next = 1; const ids = {};
      const add = (s) => { const id = next++; lines.push(`#${id}=${s};`); return id; };
      const r = (v) => { const s = String(Number(v.toFixed(9))); return /[.]/.test(s) ? s : s + '.'; };
      const point = (p) => add(`IFCCARTESIANPOINT((${p.map(r).join(',')}))`);
      let g = 100;
      const origin = point([0, 0, 0]); const z = add('IFCDIRECTION((0.,0.,1.))'); const x = add('IFCDIRECTION((1.,0.,0.))');
      const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${add(`IFCAXIS2PLACEMENT3D(#${origin},#${z},#${x})`)},$)`);
      const units = add(`IFCUNITASSIGNMENT((#${add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')}))`);
      const project = add(`IFCPROJECT('${guid(1)}',$,'Prov',$,$,$,$,(#${ctx}),#${units})`);
      const building = add(`IFCBUILDING('${guid(2)}',$,'Hus',$,$,$,$,$,.ELEMENT.,$,$,$)`);
      const storeys = [['Plan 1', 0], ['Plan 2', 3]].map(([name, e], i) => add(`IFCBUILDINGSTOREY('${guid(3 + i)}',$,'${name}',$,$,$,$,$,.ELEMENT.,${r(Number(e))})`));
      add(`IFCRELAGGREGATES('${guid(5)}',$,$,$,#${project},(#${building}))`);
      add(`IFCRELAGGREGATES('${guid(6)}',$,$,$,#${building},(${storeys.map((s) => '#' + s).join(',')}))`);
      /** @type {number[][]} */ const inStorey = [[], []]; /** @type {number[][]} */ const rooms = [[], []];
      /** A box from one corner to the other. */
      const box = (cls, name, on, a, b, rest) => {
        const at = add(`IFCLOCALPLACEMENT($,#${add(`IFCAXIS2PLACEMENT3D(#${point([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]])},#${z},#${x})`)})`);
        const flat = add(`IFCAXIS2PLACEMENT2D(#${point([0, 0])},$)`);
        const solid = add(`IFCEXTRUDEDAREASOLID(#${add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${flat},${r(b[0] - a[0])},${r(b[1] - a[1])})`)},#${add(`IFCAXIS2PLACEMENT3D(#${origin},$,$)`)},#${z},${r(b[2] - a[2])})`);
        const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${solid}))`)}))`);
        const id = add(`${cls}('${guid(g++)}',$,'${name}',$,$,#${at},#${shape},${rest})`);
        ids[name] = id;
        if (on !== null) (cls === 'IFCSPACE' ? rooms : inStorey)[on].push(id);
        return id;
      };
      for (const on of [0, 1]) {
        const e = on * 3; const s = on + 1;
        box('IFCWALL', `Vagg S${s}`, on, [-0.2, -0.2, e], [8.2, 0, e + 2.8], '$,$'); box('IFCWALL', `Vagg N${s}`, on, [-0.2, 5, e], [8.2, 5.2, e + 2.8], '$,$');
        box('IFCWALL', `Vagg V${s}`, on, [-0.2, 0, e], [0, 5, e + 2.8], '$,$'); box('IFCWALL', `Vagg O${s}`, on, [8, 0, e], [8.2, 5, e + 2.8], '$,$');
        box('IFCWALL', `Innervagg ${s}`, on, [4, 0, e], [4.2, 5, e + 2.8], '$,$');
        if (o.rooms !== false) { box('IFCSPACE', `Hall ${s}`, on, [0, 0, e], [4, 5, e + 2.6], '$,.ELEMENT.,.SPACE.,$'); box('IFCSPACE', `Rum ${s}`, on, [4.2, 0, e], [8, 5, e + 2.6], '$,.ELEMENT.,.SPACE.,$'); }
      }
      box('IFCSLAB', 'Platta', 0, [-0.2, -0.2, -0.2], [8.2, 5.2, 0], '$,.BASESLAB.');
      // The upper floor in four parts around the stair's hole.
      [[-0.2, -0.2, 8.2, 1], [-0.2, 2, 8.2, 5.2], [-0.2, 1, 1, 2], [3, 1, 8.2, 2]].forEach((p, i) => box('IFCSLAB', `Bjalklag ${i + 1}`, 1, [p[0], p[1], 2.8], [p[2], p[3], 3], '$,.FLOOR.'));
      for (const [name, on, a, b, kind, cls] of o.furniture || []) box(cls || 'IFCFURNITURE', name, on, a, b, `$,.${kind}.`);
      const front = box('IFCDOOR', 'Entre', 0, [1, -0.2, 0], [2, -0.1, 2.1], '$,2.1,1.,.DOOR.,$,$');
      const inner = [box('IFCDOOR', 'Dorr 1', 0, [4.05, 2.5, 0], [4.15, 3.5, 2.1], `$,2.1,1.,.DOOR.,${o.swing ? `.${o.swing}.` : '$'},$`)];
      if (o.upperDoor !== false) inner.push(box('IFCDOOR', 'Dorr 2', 1, [4.05, 3, 3], [4.15, 4, 5.1], '$,2.1,1.,.DOOR.,$,$'));
      for (const [list, value] of /** @type {Array<[number[], string]>} */ ([[[front], '.T.'], [inner, '.F.']])) {
        const set = add(`IFCPROPERTYSET('${guid(g++)}',$,'Pset_DoorCommon',$,(#${add(`IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(${value}),$)`)}))`);
        add(`IFCRELDEFINESBYPROPERTIES('${guid(g++)}',$,$,$,(${list.map((d) => '#' + d).join(',')}),#${set})`);
      }
      if (o.stair !== false) {
        const steps = [];
        for (let i = 0; i < 16; i++) steps.push(box('IFCSTAIRFLIGHT', `Steg ${i + 1}`, null, [1 + i / 8, 1.05, 0], [1 + (i + 1) / 8, 1.95, 3 * (i + 1) / 16.5], '$,1,1,$,$,.STRAIGHT.'));
        ids.Trappa = add(`IFCSTAIR('${guid(g++)}',$,'Trappa',$,$,#${add(`IFCLOCALPLACEMENT($,#${add(`IFCAXIS2PLACEMENT3D(#${origin},#${z},#${x})`)})`)},$,$,.STRAIGHT_RUN_STAIR.)`);
        add(`IFCRELAGGREGATES('${guid(g++)}',$,$,$,#${ids.Trappa},(${steps.map((s) => '#' + s).join(',')}))`);
        inStorey[0].push(ids.Trappa);
      }
      if (o.rail !== false) {
        box('IFCRAILING', 'Racke 1', 1, [0.95, 0.95, 3], [3, 1, 4], '$,.GUARDRAIL.'); box('IFCRAILING', 'Racke 2', 1, [0.95, 2, 3], [3, 2.05, 4], '$,.GUARDRAIL.');
        box('IFCRAILING', 'Racke 3', 1, [0.95, 0.95, 3], [1, 2.05, 4], '$,.GUARDRAIL.');
      }
      // Outer windows with Uw, and the pane's g and its share of the window where the row has them: name, storey, kind, Uw, g, share.
      if (o.windows) [['F1', 0, 'WINDOW', 1, 0.55, 0.75], ['F2', 1, 'WINDOW', 1, 0.55, 0.75], ['F3', 1, 'WINDOW', 1.3], ['Takljus', 1, 'SKYLIGHT', 1.2, 0.5, 0.8]].forEach(([name, on, kind, u, pane, share], i) => {
        const id = box('IFCWINDOW', name, on, [5, i, on * 3 + 1], [6, i + 0.1, on * 3 + 2], `$,1.,1.,.${kind}.,$,$`);
        const values = [['IsExternal', 'IFCBOOLEAN(.T.)'], ['ThermalTransmittance', `IFCTHERMALTRANSMITTANCEMEASURE(${r(u)})`]].concat(pane ? [['SolarHeatGainTransmittance', `IFCNORMALISEDRATIOMEASURE(${r(pane)})`], ['GlazingAreaFraction', `IFCPOSITIVERATIOMEASURE(${r(share)})`]] : []);
        const set = add(`IFCPROPERTYSET('${guid(g++)}',$,'Pset_WindowCommon',$,(${values.map(([n, v]) => '#' + add(`IFCPROPERTYSINGLEVALUE('${n}',$,${v},$)`)).join(',')}))`);
        add(`IFCRELDEFINESBYPROPERTIES('${guid(g++)}',$,$,$,(#${id}),#${set})`);
      });
      if (o.envelope) {
        box('IFCSLAB', 'Tak', 1, [-0.2, -0.2, 5.8], [8.2, 5.2, 6.1], '$,.ROOF.');
        const say = (kind, names, outer, u) => { const list = names.filter((n) => ids[n]); if (!list.length) return; const values = [`IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(${outer ? '.T.' : '.F.'}),$)`].concat(u ? [`IFCPROPERTYSINGLEVALUE('ThermalTransmittance',$,IFCTHERMALTRANSMITTANCEMEASURE(${r(u)}),$)`] : []); const set = add(`IFCPROPERTYSET('${guid(g++)}',$,'${kind}',$,(${values.map((v) => '#' + add(v)).join(',')}))`); add(`IFCRELDEFINESBYPROPERTIES('${guid(g++)}',$,$,$,(${list.map((n) => '#' + ids[n]).join(',')}),#${set})`); };
        say('Pset_WallCommon', ['S1', 'S2', 'N1', 'N2', 'V1', 'V2', 'O1', 'O2'].map((n) => 'Vagg ' + n), true, 0.15); say('Pset_WallCommon', ['Innervagg 1', 'Innervagg 2'], false, 0);
        say('Pset_SlabCommon', ['Platta'], true, 0.12); say('Pset_SlabCommon', ['Tak'], true, 0.08); say('Pset_SlabCommon', [1, 2, 3, 4].map((n) => 'Bjalklag ' + n), false, 0); say('Pset_DoorCommon', ['Entre'], true, 0.9);
      }
      storeys.forEach((s, i) => {
        add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(g++)}',$,$,$,(${inStorey[i].map((e) => '#' + e).join(',')}),#${s})`);
        if (rooms[i].length) add(`IFCRELAGGREGATES('${guid(g++)}',$,$,$,#${s},(${rooms[i].map((e) => '#' + e).join(',')}))`);
      });
      const app = o.app || 'Prov';
      const text = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", `FILE_NAME('${o.name || 'hus.ifc'}','2026-12-22T12:00:00',(''),(''),'${app}','${app}','');`, "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;']
        .concat(lines, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n');
      return { text, ids };
    }
    /** Houses side by side in one file, for what a larger model costs. @param {number} n @returns {string} */
    function row(n) {
      const [head, rest] = house().text.split('DATA;\n'); const lines = rest.split('\nENDSEC;')[0].split('\n'); const own = lines.length + 10; const out = [];
      const project = Number((lines.find((l) => l.includes('=IFCPROJECT(')) || '').slice(1).split('=')[0]);
      for (let k = 0; k < n; k++) {
        const at = (id) => (id === project ? id : id + k * own); const base = k * own + lines.length;
        out.push(`#${base + 1}=IFCCARTESIANPOINT((${(k % 10) * 12}.,${Math.floor(k / 10) * 12}.,0.));`, `#${base + 2}=IFCAXIS2PLACEMENT3D(#${base + 1},$,$);`, `#${base + 3}=IFCLOCALPLACEMENT($,#${base + 2});`);
        for (const l of lines) if (!k || !l.includes('=IFCPROJECT(')) out.push(l.replace(/#(\d+)/g, (_m, id) => '#' + at(Number(id))).replace(/0House(\d{16})/, (_m, g) => '0H' + String(k).padStart(4, '0') + g).replace('IFCLOCALPLACEMENT($,', `IFCLOCALPLACEMENT(#${base + 3},`));
      }
      return `${head}DATA;\n${out.join('\n')}\nENDSEC;\nEND-ISO-10303-21;`;
    }
    return { house, row, guid };
  });
})();
