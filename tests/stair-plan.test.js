// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a stair in the storey's plan (G352): the steps read from a flight's body, whether it is a side view drawn across the
 * flight, a solid for each step, or a shell or a face set (P-1993), the line walked upwards, and both drawn; a ramp's arrow; and what lies
 * outside a whole drawn faintly (G353).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const step = D.require('data/ifc-step');
  const guid = (/** @type {number} */ n) => '2O2Fr$t4X7Zf8NOew3S' + String(n).padStart(3, '0');
  const n = (/** @type {number} */ v) => (Number.isInteger(v) ? v + '.' : String(v));

  /** A flight of four treads of 0.28 m in a side view, 1.2 m wide, rising along x from (1, 2); and one of four boxes that rises along y; a slab under them. */
  function text(more = /** @type {null|((kit: any) => string[])} */ (null)) {
    const out = []; let id = 100; const add = (/** @type {string} */ x) => { out.push(`#${id}=${x};`); return '#' + id++; };
    const at = (/** @type {number[]} */ p) => add(`IFCCARTESIANPOINT((${p.map(n).join(',')}))`);
    const flight = (/** @type {number} */ no, /** @type {string} */ name, /** @type {number[]} */ place, /** @type {string[]} */ solids, cls = 'IFCSTAIRFLIGHT', kind = '4,4,0.17,0.28,.STRAIGHT.', form = 'SweptSolid') => add(`${cls}('${guid(no)}',$,'${name}',$,$,${add(`IFCLOCALPLACEMENT(#21,${add(`IFCAXIS2PLACEMENT3D(${at(place)},$,$)`)})`)},${add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(#9,'Body','${form}',(${solids.join(',')}))`)}))`)},$,${kind})`);
    const side = [[0, 0]]; for (let i = 0; i < 4; i++) side.push([i * 0.28, (i + 1) * 0.17], [(i + 1) * 0.28, (i + 1) * 0.17]); side.push([1.12, 0.4], [0.3, 0]);
    const ring = side.map(at); const profile = add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${add(`IFCPOLYLINE((${ring.concat([ring[0]]).join(',')}))`)})`);
    const across = add(`IFCEXTRUDEDAREASOLID(${profile},${add(`IFCAXIS2PLACEMENT3D(${at([0, 0.6, 0])},${add('IFCDIRECTION((0.,-1.,0.))')},${add('IFCDIRECTION((1.,0.,0.))')})`)},#12,1.2)`);
    const box = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ d, /** @type {number} */ h) => add(`IFCEXTRUDEDAREASOLID(${add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${add(`IFCAXIS2PLACEMENT2D(${at([x, y])},$)`)},${n(w)},${n(d)})`)},#10,#12,${n(h)})`);
    const flights = more ? more({ add, at, flight, side }) : [flight(30, 'Rak', [1, 2, 0], [across]), flight(31, 'Lådor', [5, 0, 0], [0, 1, 2, 3].map((i) => box(0, 0.14 + i * 0.28, 1, 0.28, 0.17 * (i + 1)))),
      flight(32, 'Golv', [3, 2, -0.2], [box(0, 0, 8, 6, 0.2)], 'IFCSLAB', '.FLOOR.')];
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('t.ifc','2026-12-23T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
      `#1=IFCPROJECT('${guid(1)}',$,'T',$,$,$,$,(#9),#2);`, '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', "#9=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#10,$);",
      '#10=IFCAXIS2PLACEMENT3D(#11,$,$);', '#11=IFCCARTESIANPOINT((0.,0.,0.));', '#12=IFCDIRECTION((0.,0.,1.));', `#20=IFCBUILDINGSTOREY('${guid(20)}',$,'Plan 1',$,$,#21,$,$,.ELEMENT.,0.);`, '#21=IFCLOCALPLACEMENT($,#10);',
      ...out, `#90=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(90)}',$,$,$,(${flights.join(',')}),#20);`, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
  }
  const near = (/** @type {number[][]} */ a, /** @type {number[][]} */ b) => a.length === b.length && a.every((p, i) => p.every((v, j) => Math.abs(v - b[i][j]) < 1e-6));

  test('stair in plan: the front edge of each tread and the line walked up through them, from a side view and from a solid for each step', async (assert) => {
    const st = (await step.plan(new TextEncoder().encode(text()))).storeys[0];
    assert.equal((st.stairs || []).length, 2, 'both flights, and not the slab');
    const [side, boxes] = st.stairs;
    assert.equal(side.fronts.length, 3, 'the lowest front is the outline\'s own');
    side.fronts.forEach((/** @type {number[][]} */ e, /** @type {number} */ i) => assert.ok(near(e.slice().sort((a, b) => a[1] - b[1]), [[1 + 0.28 * (i + 1), 1.4], [1 + 0.28 * (i + 1), 2.6]]), 'across the flight: ' + JSON.stringify(e)));
    assert.ok(near([side.walk[0], side.walk[side.walk.length - 1]], [[1, 2], [2.12, 2]]), 'from the foot to the top: ' + JSON.stringify(side.walk));
    assert.ok(near([boxes.walk[0], boxes.walk[boxes.walk.length - 1]], [[5, 0], [5, 1.12]]), 'the boxes rise along y: ' + JSON.stringify(boxes.walk));
    return 'ok';
  });

  /** A side view drawn 1.2 m across, as its corners in space and its faces, outward; each face a list of corner numbers from 0. */
  function block(/** @type {number[][]} */ side) {
    const area = side.reduce((s, p, i) => { const q = side[(i + 1) % side.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0); const s = area < 0 ? side.slice().reverse() : side; const k = s.length;
    const points = s.map(([x, z]) => [x, -0.6, z]).concat(s.map(([x, z]) => [x, 0.6, z])); const ring = s.map((_p, i) => i);
    return { points, faces: [ring, ring.map((i) => i + k).reverse(), ...ring.map((i) => [(i + 1) % k, i, i + k, (i + 1) % k + k])] };
  }

  test('stair in plan: treads and arrow from a faceted shell, face sets of polygons and of triangles, one mapped and mirrored, and one turned inside out, each with an outline (P-1993)', async (assert) => {
    const kinds = ['IFCFACETEDBREP', 'IFCPOLYGONALFACESET', 'IFCTRIANGULATEDFACESET', 'mapped', 'inside out'];
    const st = (await step.plan(new TextEncoder().encode(text(({ add, at, flight, side }) => {
      const { points, faces } = block(side); const list = () => add(`IFCCARTESIANPOINTLIST3D((${points.map((p) => `(${p.map(n).join(',')})`).join(',')}))`);
      const shell = (/** @type {boolean} */ out) => { const at3 = points.map(at); return add(`IFCFACETEDBREP(${add(`IFCCLOSEDSHELL((${faces.map((c) => add(`IFCFACE((${add(`IFCFACEOUTERBOUND(${add(`IFCPOLYLOOP((${c.map((i) => at3[i]).join(',')}))`)},${out ? '.T.' : '.F.'})`)}))`)).join(',')}))`)})`); };
      const polygons = add(`IFCPOLYGONALFACESET(${list()},$,(${faces.map((c) => add(`IFCINDEXEDPOLYGONALFACE((${c.map((i) => i + 1).join(',')}))`)).join(',')}),$)`);
      // The ends of the block are no convex polygons: only the sides between them are cut in triangles, which is what an exporter's top view shows.
      const triangles = add(`IFCTRIANGULATEDFACESET(${list()},$,$,(${faces.slice(2).flatMap((c) => [[c[0], c[1], c[2]], [c[0], c[2], c[3]]]).map((c) => `(${c.map((i) => i + 1).join(',')})`).join(',')}),$)`);
      const map = add(`IFCREPRESENTATIONMAP(#10,${add(`IFCSHAPEREPRESENTATION(#9,'Body','Brep',(${shell(true)}))`)})`); const to = add(`IFCCARTESIANTRANSFORMATIONOPERATOR3D(${add('IFCDIRECTION((0.,1.,0.))')},${add('IFCDIRECTION((1.,0.,0.))')},${at([0, 0, 0])},1.,#12)`);
      return [shell(true), polygons, triangles, add(`IFCMAPPEDITEM(${map},${to})`), shell(false)].map((x, i) => flight(40 + i, kinds[i], [i * 3, 2, 0], [x], undefined, undefined, i === 3 ? 'MappedRepresentation' : 'Brep'));
    })))).storeys[0];
    assert.equal((st.stairs || []).length, 5, JSON.stringify(st.unread));
    st.stairs.forEach((/** @type {any} */ x, /** @type {number} */ i) => {
      const o = [i * 3, 2]; const to = (/** @type {number} */ d) => (i === 3 ? [o[0], o[1] + d] : [o[0] + d, o[1]]);
      assert.equal(x.fronts.length, 3, kinds[i]); assert.ok(near([x.walk[0], x.walk[x.walk.length - 1]], [to(0), to(1.12)]), kinds[i] + ', up from the foot: ' + JSON.stringify(x.walk));
      const drawn = st.outlines.find((/** @type {any} */ y) => y.id === x.id); assert.ok(drawn, kinds[i] + ' has an outline'); const r = drawn.rings[0].slice(0, -1); assert.equal(r.length, 4, JSON.stringify(r)); assert.ok(Math.abs(Math.abs(r.reduce((/** @type {number} */ s, /** @type {number[]} */ p, /** @type {number} */ j) => { const q = r[(j + 1) % r.length]; return s + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0)) - 1.12 * 1.2) < 1e-6, 'round its treads');
    });
  });

  test('stair in plan: treads and arrow from advanced Breps, a spiral flight with cylinders for sides and a flight with bowed fronts, beside a faceted one and a ramp (P-2024)', async (assert) => {
    const made = D.require('tests/fixtures/stair-breps').house(); const st = (await step.plan(new TextEncoder().encode(made.text))).storeys[0]; const of = (/** @type {number} */ id) => (st.stairs || []).filter((/** @type {any} */ x) => x.id === id);
    assert.deepEqual(Object.values(made.ids).map((id) => of(id).map((/** @type {any} */ x) => x.fronts.length)), [[11], [5], [7], [0, 0]], JSON.stringify(st.unread));
    const [spiral] = of(made.ids.spiral); const from = (/** @type {number[]} */ p) => Math.hypot(p[0] - 2.2, p[1] - 5.6);
    assert.ok(spiral.fronts.every((/** @type {number[][]} */ e, /** @type {number} */ i) => e.length === 2 && e.every((p) => Math.abs(Math.sin(Math.atan2(p[1] - 5.6, p[0] - 2.2) - (i + 1) * Math.PI / 8)) < 1e-4) && near([e.map(from).sort((a, b) => a - b)], [[0.3, 1.3]])), 'each front from the inner cylinder to the outer: ' + JSON.stringify(spiral.fronts));
    assert.ok(spiral.walk.slice(1, -1).every((/** @type {number[]} */ p) => from(p) > 0.8 && from(p) < 1), 'round the middle of the treads: ' + JSON.stringify(spiral.walk));
    const ring = (/** @type {number} */ id) => st.outlines.find((/** @type {any} */ o) => o.id === id).rings[0].slice(0, -1); const area = (/** @type {number[][]} */ r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0));
    assert.ok(Math.abs(area(ring(made.ids.spiral)) - Math.PI * 0.75 * 1.6) < 0.01, 'three quarters of a ring: ' + area(ring(made.ids.spiral)));
    const [bow] = of(made.ids.bowed); assert.ok(bow.fronts.every((/** @type {number[][]} */ e, /** @type {number} */ i) => e.length > 6 && near([e[0], e[e.length - 1]].sort((a, b) => a[1] - b[1]), [[5.5 + 0.3 * i, 6], [5.5 + 0.3 * i, 7.2]]) && Math.abs(Math.min(...e.map((p) => p[0])) - (5.4 + 0.3 * i)) < 1e-4), 'the whole bowed front: ' + JSON.stringify(bow.fronts[0]));
    assert.ok(Math.abs(area(ring(made.ids.bowed)) - 1.8 * 1.2) < 0.01, 'bowed out at the foot, in at the top');
  });

  test('ramp in plan: an arrow up each slope, of an extruded one and of a shell with a level part between two slopes (P-1993)', async (assert) => {
    const st = (await step.plan(new TextEncoder().encode(text(({ add, at, flight }) => {
      const wedge = [[0, 0], [6, 0.5], [6, 0.3], [0.2, 0]]; const ring = wedge.map(at); const solid = add(`IFCEXTRUDEDAREASOLID(${add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${add(`IFCPOLYLINE((${ring.concat([ring[0]]).join(',')}))`)})`)},${add(`IFCAXIS2PLACEMENT3D(${at([0, 0.6, 0])},${add('IFCDIRECTION((0.,-1.,0.))')},${add('IFCDIRECTION((1.,0.,0.))')})`)},#12,1.2)`);
      const { points, faces } = block([[0, 0], [6, 0.5], [8, 0.5], [14, 1], [14, 0]]); const set = add(`IFCPOLYGONALFACESET(${add(`IFCCARTESIANPOINTLIST3D((${points.map((p) => `(${p.map(n).join(',')})`).join(',')}))`)},$,(${faces.map((c) => add(`IFCINDEXEDPOLYGONALFACE((${c.map((i) => i + 1).join(',')}))`)).join(',')}),$)`);
      return [flight(50, 'Ramp', [1, 2, 0], [solid], 'IFCRAMPFLIGHT', '.STRAIGHT.'), flight(51, 'Två lopp', [0, 8, 0], [set], 'IFCRAMP', '.TWO_STRAIGHT_RUN_RAMP.', 'Tessellation'), flight(52, 'Golv', [0, 20, 0], [solid], 'IFCSLAB', '.FLOOR.')];
    })))).storeys[0];
    const walks = (st.stairs || []).map((/** @type {any} */ x) => [x.type, x.fronts.length, x.walk]).sort((/** @type {any} */ a, /** @type {any} */ b) => a[2][0][1] - b[2][0][1] || a[2][0][0] - b[2][0][0]);
    assert.deepEqual(walks, [['IfcRampFlight', 0, [[1, 2], [7, 2]]], ['IfcRamp', 0, [[0, 8], [6, 8]]], ['IfcRamp', 0, [[8, 8], [14, 8]]]]);
    assert.deepEqual(st.outlines.map((/** @type {any} */ x) => x.name).sort(), ['Golv', 'Ramp', 'Två lopp']);
  });

  test('stair in plan: drawn with its arrow over the outline, chosen with it, and what lies outside a whole one is inside is faint (G353)', async (assert) => {
    if (typeof document === 'undefined') return 'skipped: no DOM';
    const ol = D.require('viz/ol-storey'); const st = (await step.plan(new TextEncoder().encode(text()))).storeys[0];
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el);
    const view = await ol.create(el, st, {});
    try {
      const layers = view.map.getLayers().getArray(); const drawn = layers.flatMap((/** @type {any} */ l) => l.getSource().getFeatures().map((/** @type {any} */ ft) => ({ ft, look: l.getStyleFunction() })));
      const stairs = drawn.filter((/** @type {any} */ x) => x.ft.get('dmStair')); assert.equal(stairs.length, 2);
      const lines = stairs[0].ft.getGeometry().getCoordinates(); assert.deepEqual([lines.length, lines[lines.length - 1].length], [5, 3], 'three fronts, the line and its arrow');
      const slab = st.outlines.find((/** @type {any} */ o) => o.name === 'Golv').id; const flight = st.stairs[0].id;
      const colour = (/** @type {number} */ id) => { const x = drawn.find((/** @type {any} */ d) => d.ft.get('dmId') === id && d.ft.get('dmKind') === 'outline'); return JSON.stringify([x.look(x.ft, 0.01)].flat().filter(Boolean).map((/** @type {any} */ s) => s.getStroke() && s.getStroke().getColor())); };
      const before = [colour(slab), colour(flight)]; view.setWithin(flight, [flight]);
      assert.ok(colour(slab) !== before[0], 'the slab outside is faint'); assert.equal(colour(flight), before[1], 'the flight as it is');
      view.setWithin(null, null); assert.equal(colour(slab), before[0], 'and back');
    } finally { view.destroy(); el.remove(); }
    return 'ok';
  });
})();
