// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A made-up road of many kilometres in IFC 4.3 (P-2171), for what the road cards cost with a large model: a line of straights and arcs over
 * hills and dales, its three layers in stretches of a hundred metres, the ground along it, lamp posts beside it and bridges over it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/long-road', [], () => {
    const ABC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
    const f = (/** @type {number} */ v) => { const s = String(Math.round(v * 1e9) / 1e9); return /e/.test(s) ? '0.' : /\./.test(s) ? s : s + '.'; };
    /** The line: straights of 400 m and arcs of 400 m with the radius 800 m, left and right in turn; 2 % up and down with arcs of the radius 5 000 m between. */
    const STRAIGHT = 400; const ARC = 400; const R = 800; const GRADE = 0.02; const RISE = 5000;
    /** @param {number} km how long the road is @param {{ground?: number}} [o] ground: how far between the ground's points, metres */
    function made(km, o = {}) {
      const /** @type {string[]} */ rows = []; let id = 0; let guids = 0; const add = (/** @type {string} */ s) => { rows.push(`#${++id}=${s};`); return '#' + id; };
      const G = () => { let n = ++guids; let s = ''; for (let i = 0; i < 6; i++) { s = ABC[n % 64] + s; n = Math.floor(n / 64); } return `'1LoNgRoAdPeRf000${s}'`; };
      const list = (/** @type {any[]} */ x) => '(' + x.join(',') + ')'; const pt = (/** @type {number[]} */ p) => add(`IFCCARTESIANPOINT(${list(p.map(f))})`); const dir = (/** @type {number[]} */ p) => add(`IFCDIRECTION(${list(p.map(f))})`);
      const zero = pt([0, 0, 0]); const up = dir([0, 0, 1]); const east = dir([1, 0, 0]); const frame = add(`IFCAXIS2PLACEMENT3D(${zero},${up},${east})`);
      const units = add(`IFCUNITASSIGNMENT(${list([add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'), add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'), add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'), add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')])})`);
      const world = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${frame},$)`); const sub = (/** @type {string} */ name, /** @type {string} */ view) => add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('${name}','Model',*,*,*,*,${world},$,.${view}.,$)`);
      const body = sub('Body', 'MODEL_VIEW'); const axis = sub('Axis', 'GRAPH_VIEW'); const foot = sub('FootPrint', 'MODEL_VIEW');
      const shape = (/** @type {string} */ context, /** @type {string} */ name, /** @type {string} */ type, /** @type {string} */ item) => add(`IFCSHAPEREPRESENTATION(${context},'${name}','${type}',(${item}))`); const product = (/** @type {string[]} */ x) => add(`IFCPRODUCTDEFINITIONSHAPE($,$,${list(x)})`);
      const at = (/** @type {number[]} */ p, /** @type {number} */ a = 0) => add(`IFCLOCALPLACEMENT($,${add(`IFCAXIS2PLACEMENT3D(${pt(p)},${up},${a ? dir([Math.cos(a), Math.sin(a), 0]) : east})`)})`); const place = at([0, 0, 0]);
      const project = add(`IFCPROJECT(${G()},$,'L\\X2\\00E5\\X0\\ng v\\X2\\00E4\\X0\\g',$,$,$,$,(${world}),${units})`); const site = add(`IFCSITE(${G()},$,'Mark',$,$,${place},$,$,$,$,$,$,$,$)`); const road = add(`IFCROAD(${G()},$,'V\\X2\\00E4\\X0\\gen',$,$,${place},$,$,.ELEMENT.,.NOTDEFINED.)`);

      // The line in plan: each piece's start, heading, length and curvature, positive to the left.
      const pieces = []; let [x, y, a, d] = [0, 0, 0, 0]; const total = km * 1000;
      const on = (/** @type {any} */ p, /** @type {number} */ s) => (p.k ? [p.x + (Math.sin(p.a + p.k * s) - Math.sin(p.a)) / p.k, p.y - (Math.cos(p.a + p.k * s) - Math.cos(p.a)) / p.k, p.a + p.k * s] : [p.x + s * Math.cos(p.a), p.y + s * Math.sin(p.a), p.a]);
      for (let i = 0; d < total - 1e-6; i++) { const k = i % 2 ? (i % 4 === 1 ? 1 : -1) / R : 0; const p = { x, y, a, k, d, n: Math.min(i % 2 ? ARC : STRAIGHT, total - d) }; pieces.push(p); [x, y, a] = on(p, p.n); d += p.n; }
      // The line in height, over the distance in plan: straights with arcs between.
      const heights = []; const bend = 2 * RISE * Math.sin(Math.atan(GRADE)); let z = 100; let g = GRADE;
      for (let s = 0; s < total - 1e-6;) {
        const n = Math.min(800, total - s); heights.push({ s, n, z, g, to: g, r: 0 }); z += g * n; s += n;
        if (s < total - bend) { heights.push({ s, n: bend, z, g, to: -g, r: g > 0 ? -RISE : RISE }); s += bend; g = -g; }
      }
      /** The point of the line at a distance in plan, with its heading. @param {number} s @returns {{x: number, y: number, z: number, a: number}} */
      const point = (s) => {
        const p = pieces.find((q) => s <= q.d + q.n + 1e-6) || pieces[pieces.length - 1]; const [px, py, pa] = on(p, s - p.d); const h = heights.find((q) => s <= q.s + q.n + 1e-6) || heights[heights.length - 1]; const u = s - h.s; let high = h.z + h.g * u;
        if (h.r) { const c = Math.sign(h.r); const w = Math.atan(h.g); high = h.z + c * (RISE * Math.cos(w) - Math.sqrt(RISE * RISE - (u + c * RISE * Math.sin(w)) ** 2)); }
        return { x: px, y: py, z: high, a: pa };
      };
      const flat = pt([0, 0]); const ahead = dir([1, 0]); const own = add(`IFCAXIS2PLACEMENT2D(${flat},${ahead})`); const straight = add(`IFCLINE(${flat},${add(`IFCVECTOR(${ahead},1.)`)})`); const /** @type {Record<string, string>} */ circles = {}; const circle = (/** @type {number} */ r) => (circles[r] = circles[r] || add(`IFCCIRCLE(${own},${f(r)})`));
      const curve = (/** @type {number[]} */ p, /** @type {number} */ way, /** @type {number} */ length, /** @type {number} */ r, last = false) => add(`IFCCURVESEGMENT(.${last ? 'DISCONTINUOUS' : 'CONTSAMEGRADIENT'}.,${add(`IFCAXIS2PLACEMENT2D(${pt(p)},${dir([Math.cos(way), Math.sin(way)])})`)},IFCLENGTHMEASURE(0.),IFCLENGTHMEASURE(${f(r < 0 ? -length : length)}),${r ? circle(Math.abs(r)) : straight})`);
      const end = point(total); const last = heights[heights.length - 1];
      const plan = add(`IFCCOMPOSITECURVE(${list(pieces.map((p) => curve([p.x, p.y], p.a, p.n, p.k ? 1 / p.k : 0)).concat(curve([end.x, end.y], end.a, 0, 0, true)))},.F.)`);
      const line = add(`IFCGRADIENTCURVE(${list(heights.map((h) => curve([h.s, h.z], Math.atan(h.g), h.r ? RISE * 2 * Math.atan(GRADE) : h.n * Math.hypot(1, h.g), h.r)).concat(curve([total, end.z], Math.atan(last.to), 0, 0, true)))},.F.,${plan},$)`);
      const segment = (/** @type {string} */ name, /** @type {string} */ what) => add(`IFCALIGNMENTSEGMENT(${G()},$,'${name}',$,$,$,$,${what})`); const nest = (/** @type {string} */ whole, /** @type {string[]} */ parts) => add(`IFCRELNESTS(${G()},$,$,$,${whole},${list(parts)})`);
      const across = add(`IFCALIGNMENTHORIZONTAL(${G()},$,'Plan',$,$,$,$)`); const along = add(`IFCALIGNMENTVERTICAL(${G()},$,'Profil',$,$,$,$)`);
      nest(across, pieces.concat(/** @type {any} */ ({ x: end.x, y: end.y, a: end.a, k: 0, n: 0 })).map((p, i) => segment('H' + (i + 1), add(`IFCALIGNMENTHORIZONTALSEGMENT($,$,${pt([p.x, p.y])},${f(p.a)},${f(p.k ? 1 / p.k : 0)},${f(p.k ? 1 / p.k : 0)},${f(p.n)},$,.${p.k ? 'CIRCULARARC' : 'LINE'}.)`))));
      nest(along, heights.concat({ s: total, n: 0, z: end.z, g: last.to, to: last.to, r: 0 }).map((h, i) => segment('V' + (i + 1), add(`IFCALIGNMENTVERTICALSEGMENT($,$,${f(h.s)},${f(h.n)},${f(h.z)},${f(h.g)},${f(h.to)},${h.r ? f(h.r) : '$'},.${h.r ? 'CIRCULARARC' : 'CONSTANTGRADIENT'}.)`))));
      const alignment = add(`IFCALIGNMENT(${G()},$,'V\\X2\\00E4\\X0\\glinje',$,$,${place},${product([shape(foot, 'FootPrint', 'Curve2D', plan), shape(axis, 'Axis', 'Curve3D', line)])},.NOTDEFINED.)`); nest(alignment, [across, along]);
      add(`IFCRELAGGREGATES(${G()},$,$,$,${project},${list([site, alignment])})`); add(`IFCRELAGGREGATES(${G()},$,$,$,${site},${list([road])})`);

      // The layers, seven metres wide, in stretches.
      const parts = []; const LAYERS = [['Slitlager', 0, 0.05, 3.5], ['B\\X2\\00E4\\X0\\rlager', 0.05, 0.2, 3.7], ['F\\X2\\00F6\\X0\\rst\\X2\\00E4\\X0\\rkningslager', 0.2, 0.6, 4.2]];
      const profiles = LAYERS.map(([name, top, deep, wide]) => { const [t, b, w] = [Number(top), Number(deep), Number(wide)]; const ring = [[-w, -b - w * 0.025], [0, -b], [w, -b - w * 0.025], [w, -t - w * 0.025], [0, -t], [-w, -t - w * 0.025]].map(pt); return [name, add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${add(`IFCPOLYLINE(${list(ring.concat(ring[0]))})`)})`)]; });
      for (let s = 0; s < total - 1e-6; s += 100) {
        // A distance along the gradient curve is that of the curve in plan (IfcPointByDistanceExpression on IfcGradientCurve).
        const ends = [s, Math.min(total, s + 100)].map((v) => add(`IFCAXIS2PLACEMENTLINEAR(${add(`IFCPOINTBYDISTANCEEXPRESSION(IFCLENGTHMEASURE(${f(v)}),$,$,$,${line})`)},$,$)`));
        for (const [name, profile] of profiles) parts.push(add(`IFCCOURSE(${G()},$,'${name} ${s}',$,$,${place},${product([shape(body, 'Body', 'AdvancedSweptSolid', add(`IFCSECTIONEDSOLIDHORIZONTAL(${line},(${profile},${profile}),${list(ends)})`))])},$,.PAVEMENT.)`));
      }
      // Lamp posts four metres outside the edge, and a bridge over the road at each kilometre: every other one too low.
      const block = (/** @type {string} */ cls, /** @type {string} */ name, /** @type {{x: number, y: number, a: number}} */ p, /** @type {number} */ high, /** @type {number[]} */ size, /** @type {string} */ tail) => parts.push(add(`${cls}(${G()},$,'${name}',$,$,${at([p.x, p.y, high], p.a)},${product([shape(body, 'Body', 'SweptSolid', add(`IFCEXTRUDEDAREASOLID(${add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${f(size[0])},${f(size[1])})`)},$,${up},${f(size[2])})`))])},$${tail})`));
      let low = 0;
      for (let s = 25; s < total; s += 25) { const p = point(s); const side = s % 50 ? 7.5 : -7.5; block('IFCCOLUMN', 'Stolpe ' + s, { x: p.x - side * Math.sin(p.a), y: p.y + side * Math.cos(p.a), a: p.a }, p.z - 1, [0.2, 0.2, 9], ',.COLUMN.'); }
      for (let s = 500; s < total; s += 1000) { const bad = (s / 500) % 4 === 1; if (bad) low++; const p = point(s); block('IFCSLAB', 'Bro ' + s, p, p.z + (bad ? 4.3 : 6), [8, 30, 1], ',.FLOOR.'); }
      add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},$,$,$,${list(parts)},${road})`);

      // The ground: rows of points across the line, under the road and rising or falling from it.
      const gap = o.ground || 5; const OUT = [-60, -45, -32, -22, -15, -10, -5, 0, 5, 10, 15, 22, 32, 45, 60]; const points = []; const faces = []; const count = Math.round(total / gap);
      for (let i = 0; i <= count; i++) {
        const p = point(Math.min(total, i * gap)); for (const out of OUT) points.push(`(${[p.x - out * Math.sin(p.a), p.y + out * Math.cos(p.a), p.z - 1.2 + Math.sin(i * gap / 90) * 0.8 + (Math.abs(out) > 5 ? Math.sin(i * gap / 230 + out / 40) * 2 * (Math.abs(out) - 5) / 20 : 0)].map((v) => f(Math.round(v * 1000) / 1000)).join(',')})`);
        if (i) for (let k = 0; k + 1 < OUT.length; k++) { const q = (i - 1) * OUT.length + k + 1; const w = i * OUT.length + k + 1; faces.push(`(${q},${w},${w + 1})`, `(${q},${w + 1},${q + 1})`); }
      }
      const land = add(`IFCGEOGRAPHICELEMENT(${G()},$,'Mark',$,$,${place},${product([shape(body, 'Body', 'Tessellation', add(`IFCTRIANGULATEDIRREGULARNETWORK(${add(`IFCCARTESIANPOINTLIST3D((${points.join(',')}),$)`)},$,.F.,(${faces.join(',')}),$,(${faces.map(() => '1').join(',')}))`))])},$,.TERRAIN.)`);
      add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},$,$,$,(${land}),${site})`);
      const text = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition[Alignment-basedView]'),'2;1');\nFILE_NAME('lang-vag.ifc','2026-01-01T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4X3_ADD2'));\nENDSEC;\nDATA;\n" + rows.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n';
      return { text, parts: parts.length, triangles: faces.length, bridges: { low }, point, length: total };
    }
    return { made };
  });
})();
