// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for how the app's IFC reader reads values and places (P-3274, data/ifc-step): a number of any form as parseFloat reads it, and an
 * element in others however deep, as its placements carried one by one say. The reader makes little on the way, and keeps what several
 * elements share, so what it gives is told here by another reckoning. No test reaches the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const G = (/** @type {number} */ n) => 'R' + String(n).padStart(21, '0');
  const file = (/** @type {string[]} */ lines) => new TextEncoder().encode(`ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`);

  test('step read: a number is read as parseFloat reads it, whatever its digits and its power of ten', async (assert) => {
    const texts = ['0.', '-0.', '1.', '+5.', '-12.5', '00012.50', '0.1', '0.30000000000000004', '1.E-05', '2.5E3', '1.7976931348623157E308', '4.9E-324', '9007199254740993.', '123456789012345.', '1234567890.12345678', '0.0000000000000000000000123', '1.E22', '1.E23', '7.E-23', '3.14159265358979', '0.1E1', '12345678901234567890.', '6.02214076E+23', '1e5'];
    const step = D.require('data/ifc-step'); const read = /** @type {any[][]} */ ([]);
    const lines = [`#1=IFCWALL('${G(1)}',$,'V',$,$,$,#4,$,$);`, '#4=IFCPRODUCTDEFINITIONSHAPE($,$,());', `#2=IFCRELDEFINESBYPROPERTIES('${G(2)}',$,$,$,(#1),#3);`, `#3=IFCPROPERTYSET('${G(3)}',$,'Prov',$,(${texts.map((_x, i) => '#' + (10 + i))}));`, ...texts.map((x, i) => `#${10 + i}=IFCPROPERTYSINGLEVALUE('T${i}',$,IFCREAL(${x}),$);`)];
    await step.tables(file(lines), { onRows: async (/** @type {string} */ table, /** @type {any[][]} */ rows) => { if (table === 'properties') read.push(...rows); } });
    const got = new Map(read.map((r) => { const i = r.findIndex((v) => /^T\d+$/.test(String(v))); return [r[i], r[i + 1]]; }));
    assert.deepEqual(texts.map((_x, i) => String(got.get('T' + i))), texts.map((x) => String(parseFloat(x))));
    return `${texts.length} numbers`;
  });

  test('step read: an element in others, however deep, lies where its placements carried one by one say', async (assert) => {
    /** The rows of the turn and the point of a placement, carried by those around it. @typedef {{o: number[], x: number[], y: number[], z: number[]}} Frame */
    const lines = ['#1=IFCDIRECTION((0.,0.,1.));', '#2=IFCDIRECTION((0.,0.,-1.));', '#3=IFCDIRECTION((0.,1.,0.));', '#4=IFCDIRECTION((1.,0.,0.));']; let id = 10; const add = (/** @type {string} */ s) => { lines.push(`#${++id}=${s};`); return id; };
    const carried = (/** @type {Frame} */ m, /** @type {number[]} */ v) => [0, 1, 2].map((i) => m.x[i] * v[0] + m.y[i] * v[1] + m.z[i] * v[2]);
    /** @type {Record<string, number[]>} */ const want = {}; /** @type {Array<{id: number, at: Frame}>} */ const made = [{ id: 0, at: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } }];
    const own = [{ z: '$', x: '$', f: { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } }, { z: '#1', x: '#3', f: { x: [0, 1, 0], y: [-1, 0, 0], z: [0, 0, 1] } }, { z: '#2', x: '#4', f: { x: [1, 0, 0], y: [0, -1, 0], z: [0, 0, -1] } }, { z: '#3', x: '#4', f: { x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] } }];
    // More than are kept at a time, so that some are asked for again when they have been let go; each fifth goes on inside the one before.
    for (let n = 1; n <= 5000; n++) {
      const around = made[n % 5 === 0 ? made.length - 1 : n % 7 === 0 ? 0 : (n * 7919) % made.length]; const turn = own[n % 4]; const p = [n % 13, (n % 17) / 4, n % 3]; if (n % 5 === 0 && n % 200 === 0) made.length = 1;
      const axis = add(`IFCAXIS2PLACEMENT3D(#${add(`IFCCARTESIANPOINT((${p.map((v) => (Number.isInteger(v) ? v + '.' : v)).join()}))`)},${turn.z},${turn.x})`); const place = add(`IFCLOCALPLACEMENT(${around.id ? '#' + around.id : '$'},#${axis})`);
      const o = carried(around.at, p).map((v, i) => v + around.at.o[i]); const at = { o, x: carried(around.at, turn.f.x), y: carried(around.at, turn.f.y), z: carried(around.at, turn.f.z) };
      add(`IFCWALL('${G(n)}',$,'V',$,$,#${place},$,$,$)`); want[G(n)] = [...at.o, ...at.x, ...at.z].map((v) => Math.round(v * 1e6) / 1e6 + 0); made.push({ id: place, at });
    }
    const got = await D.require('data/ifc-step').placements(file(lines)); const off = Object.keys(want).filter((g) => !got[g] || got[g].some((/** @type {number} */ v, /** @type {number} */ i) => Math.abs(v - want[g][i]) > 1.5e-6));
    assert.deepEqual([Object.keys(got).length, off.slice(0, 3).map((g) => [g, got[g], want[g]])], [5000, []]);
    return '5000 elements';
  });

  test('step read: a placement that goes round, or into one that cannot be read, ends without an answer for it alone', async (assert) => {
    const lines = ['#1=IFCCARTESIANPOINT((1.,2.,3.));', '#2=IFCAXIS2PLACEMENT3D(#1,$,$);', '#3=IFCLOCALPLACEMENT(#4,#2);', '#4=IFCLOCALPLACEMENT(#3,#2);', '#5=IFCLOCALPLACEMENT($,#2);', '#6=IFCLOCALPLACEMENT(#5,#2);', '#7=IFCLOCALPLACEMENT(#99,#2);',
      ...[4, 6, 7, 6].map((p, i) => `#${20 + i}=IFCWALL('${G(i)}',$,'V',$,$,#${p},$,$,$);`)];
    const got = await D.require('data/ifc-step').placements(file(lines));
    assert.deepEqual([got[G(1)], got[G(3)], got[G(2)]], [[2, 4, 6, 1, 0, 0, 0, 0, 1], [2, 4, 6, 1, 0, 0, 0, 0, 1], undefined]);
    return 'ok';
  });
})();
