// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Stairs and a ramp drawn as shells (P-2024): a spiral flight of advanced Breps whose sides are cylinders, a flight whose treads have a
 * bowed front edge drawn as a B-spline, a flight as one faceted Brep, and a ramp with a level part between two slopes. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/stair-breps', ['tests/fixtures/small-ifc'], ({ start }) => {
    const n = (/** @type {number} */ v) => { const s = String(Math.round(v * 1e6) / 1e6 + 0); return /[.e]/.test(s) ? s : s + '.'; };
    /** @param {any} m a file of small-ifc */
    function kit(m) {
      const at = (/** @type {number[]} */ p) => '#' + m.add(`IFCCARTESIANPOINT((${p.map(n).join(',')}))`); const way = (/** @type {number[]} */ p) => '#' + m.add(`IFCDIRECTION((${p.map(n).join(',')}))`);
      const axes = (/** @type {number[]} */ p, z = [0, 0, 1], x = [1, 0, 0]) => '#' + m.add(`IFCAXIS2PLACEMENT3D(${at(p)},${way(z)},${way(x)})`);
      /** A prism as an advanced Brep. @param {any[]} ring its corners in plan, counter-clockwise: [x, y], then {about: [x, y]} when an arc round that point leads to the next, or {pull: [x, y]} for a B-spline drawn towards one @param {number} low @param {number} high */
      function prism(ring, low, high) {
        const k = ring.length; const levels = [low, high]; const next = (/** @type {number} */ i) => (i + 1) % k; const vertex = levels.map((z) => ring.map((p) => '#' + m.add(`IFCVERTEXPOINT(${at([p[0], p[1], z])})`)));
        const turn = (/** @type {number} */ i) => { const [a, b, c] = [ring[i], ring[next(i)], ring[i][2].about]; return (a[0] - c[0]) * (b[1] - c[1]) - (a[1] - c[1]) * (b[0] - c[0]) > 0; };
        const edge = (/** @type {string} */ a, /** @type {string} */ b, /** @type {string} */ curve, same = true) => '#' + m.add(`IFCEDGECURVE(${a},${b},${curve},${same ? '.T.' : '.F.'})`);
        const line = (/** @type {number[]} */ p, /** @type {number[]} */ q) => '#' + m.add(`IFCLINE(${at(p)},#${m.add(`IFCVECTOR(${way(q.map((v, i) => v - p[i]))},1.)`)})`);
        const spline = (/** @type {number[][]} */ pts) => '#' + m.add(`IFCBSPLINECURVEWITHKNOTS(2,(${pts.map(at).join(',')}),.UNSPECIFIED.,.F.,.F.,(3,3),(0.,1.),.UNSPECIFIED.)`); const radius = (/** @type {number} */ i) => Math.hypot(ring[i][0] - ring[i][2].about[0], ring[i][1] - ring[i][2].about[1]);
        const rims = levels.map((z, j) => ring.map((p, i) => {
          const q = ring[next(i)]; const more = p[2]; const [a, b] = [vertex[j][i], vertex[j][next(i)]];
          if (more && more.about) return edge(a, b, '#' + m.add(`IFCCIRCLE(${axes([...more.about, z])},${n(radius(i))})`), turn(i));
          return edge(a, b, more ? spline([[p[0], p[1], z], [...more.pull, z], [q[0], q[1], z]]) : line([p[0], p[1], z], [q[0], q[1], z]));
        }));
        const posts = ring.map((p, i) => edge(vertex[0][i], vertex[1][i], line([p[0], p[1], low], [p[0], p[1], high])));
        const face = (/** @type {Array<[string, boolean]>} */ loop, /** @type {string} */ surface, same = true) => '#' + m.add(`IFCADVANCEDFACE((#${m.add(`IFCFACEOUTERBOUND(#${m.add(`IFCEDGELOOP((${loop.map(([e, on]) => '#' + m.add(`IFCORIENTEDEDGE(*,*,${e},${on ? '.T.' : '.F.'})`)).join(',')}))`)},.T.)`)}),${surface},${same ? '.T.' : '.F.'})`);
        const plane = (/** @type {number[]} */ p, /** @type {number[]} */ z, x = [1, 0, 0]) => '#' + m.add(`IFCPLANE(${axes(p, z, x)})`); const base = [ring[0][0], ring[0][1]];
        const sides = ring.map((p, i) => {
          const q = ring[next(i)]; const more = p[2]; const u = [q[0] - p[0], q[1] - p[1]]; const loop = /** @type {Array<[string, boolean]>} */ ([[rims[0][i], true], [posts[next(i)], true], [rims[1][i], false], [posts[i], false]]);
          if (more && more.about) return face(loop, '#' + m.add(`IFCCYLINDRICALSURFACE(${axes([...more.about, low])},${n(radius(i))})`), turn(i));
          if (more) return face(loop, '#' + m.add(`IFCSURFACEOFLINEAREXTRUSION(#${m.add(`IFCARBITRARYOPENPROFILEDEF(.CURVE.,$,${spline([[p[0], p[1]], more.pull, [q[0], q[1]]])})`)},${axes([0, 0, low])},${way([0, 0, 1])},${n(high - low)})`));
          return face(loop, plane([p[0], p[1], low], [u[1], -u[0], 0], [u[0], u[1], 0]));
        });
        const top = face(rims[1].map((e) => [e, true]), plane([...base, high], [0, 0, 1])); const under = face(rims[0].slice().reverse().map((e) => [e, false]), plane([...base, low], [0, 0, -1]));
        return m.add(`IFCADVANCEDBREP(#${m.add(`IFCCLOSEDSHELL((${[top, under, ...sides].join(',')}))`)})`);
      }
      /** A side view (x, z), counter-clockwise, drawn `wide` across as a faceted Brep. @param {number[][]} side @param {number} wide */
      function faceted(side, wide) {
        const k = side.length; const pts = [-wide / 2, wide / 2].flatMap((y) => side.map(([x, z]) => at([x, y, z]))); const ring = side.map((_p, i) => i);
        const faces = [ring, ring.map((i) => i + k).reverse(), ...ring.map((i) => [(i + 1) % k, i, i + k, (i + 1) % k + k])];
        return m.add(`IFCFACETEDBREP(#${m.add(`IFCCLOSEDSHELL((${faces.map((c) => '#' + m.add(`IFCFACE((#${m.add(`IFCFACEOUTERBOUND(#${m.add(`IFCPOLYLOOP((${c.map((i) => pts[i]).join(',')}))`)},.T.)`)}))`)).join(',')}))`)})`);
      }
      const context = Number(/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(m.text())[1]);
      const element = (/** @type {string} */ cls, /** @type {string} */ name, /** @type {number[]} */ place, /** @type {number[]} */ items, /** @type {string} */ rest, form = 'AdvancedBrep') => m.add(`${cls}('${m.G()}',$,'${name}',$,$,#${m.place(...place)},#${m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${context},'Body','${form}',${m.list(items)})`)}))`)},$,${rest})`);
      return { prism, faceted, element };
    }
    /** The corners of a spiral flight's tread from one angle to another (radians) between two radii. */
    const wedge = (/** @type {number} */ from, /** @type {number} */ to, inner = 0.3, outer = 1.3) => { const p = (/** @type {number} */ r, /** @type {number} */ v) => [r * Math.cos(v), r * Math.sin(v)]; const about = [0, 0]; return [p(inner, from), [...p(outer, from), { about }], p(outer, to), [...p(inner, to), { about }]]; };
    /** A tread 1.2 m wide from x to x + 0.3, whose front and back are bowed 0.1 m towards the foot. */
    const bowed = (/** @type {number} */ x) => [[x, 0.6, { pull: [x - 0.2, 0] }], [x, -0.6], [x + 0.3, -0.6, { pull: [x + 0.1, 0] }], [x + 0.3, 0.6]];
    /** A room of 12 by 8 m with the four in it. @returns {{text: string, ids: {spiral: number, bowed: number, faceted: number, ramp: number}}} */
    function house() {
      const m = start({ name: 'trappor.ifc' }); const k = kit(m); const each = (/** @type {number} */ count, /** @type {(i: number) => any} */ f) => Array.from({ length: count }, (_x, i) => f(i)); const turn = Math.PI / 8;
      const spiral = k.element('IFCSTAIRFLIGHT', 'Spiraltrappa', [2.2, 5.6, 0], each(12, (i) => k.prism(wedge(i * turn, (i + 1) * turn), 0.18 * i, 0.18 * (i + 1))), '12,12,0.18,0.3,.SPIRAL.');
      const bow = k.element('IFCSTAIRFLIGHT', 'Bågsteg', [5.2, 6.6, 0], each(6, (i) => k.prism(bowed(0.3 * i), 0, 0.17 * (i + 1))), '6,6,0.17,0.3,.STRAIGHT.');
      const side = [[0, 0], [0.4, 0], [2.24, 1.1], [2.24, 1.36]]; for (let i = 7; i >= 0; i--) { if (i < 7) side.push([(i + 1) * 0.28, (i + 1) * 0.17]); side.push([i * 0.28, (i + 1) * 0.17]); }
      const straight = k.element('IFCSTAIRFLIGHT', 'Rak trappa', [8.4, 6.6, 0], [k.faceted(side, 1.2)], '8,8,0.17,0.28,.STRAIGHT.', 'Brep');
      const ramp = k.element('IFCRAMP', 'Ramp', [1.5, 1.6, 0], [k.faceted([[0, 0], [9, 0], [9, 0.6], [5.4, 0.3], [3.6, 0.3]], 1.5)], '.TWO_STRAIGHT_RUN_RAMP.', 'Brep');
      const walls = [[6, 0, 12.2, 0.2], [6, 8, 12.2, 0.2], [0, 4, 0.2, 8], [12, 4, 0.2, 8]].map(([x, y, dx, dy], i) => m.add(`IFCWALL('${m.G()}',$,'Vägg ${i + 1}',$,$,#${m.place(x, y, 0)},#${m.box(dx, dy, 2.6)},$,$)`));
      m.contain(m.storeys[0], [...walls, spiral, bow, straight, ramp]);
      return { text: m.text().replace(/[^\x00-\x7e]/g, (/** @type {string} */ c) => '\\X\\' + c.charCodeAt(0).toString(16).toUpperCase()), ids: { spiral, bowed: bow, faceted: straight, ramp } };
    }
    return { house, kit, wedge, bowed };
  });
})();
