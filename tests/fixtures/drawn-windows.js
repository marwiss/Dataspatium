// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two windows of one type in a wall, 1.0 by 1.2 m, drawn as other programs draw them (P-3252). `revit`: the wall's rectangle turned half a turn, each opening one
 * rectangle extruded across the wall, the type's frame and pane extrusions from the opening's corner. `archicad`: the opening the same rectangle twice, the type's
 * shape faces about its middle, moved into the opening by the mapped item. With `own` the windows say another size than their holes. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/drawn-windows', ['tests/fixtures/small-ifc'], (small) => {
    const W = 1; const H = 1.2; const SILL = 0.9; const n = (/** @type {number} */ v) => { const s = String(Math.round(v * 1e6) / 1e6); return s.includes('.') ? s : s + '.'; };
    /** @param {'revit'|'archicad'} way @param {{own?: number[], round?: boolean}} [o] own: the width and height the windows say; round: a round hole beside them */
    function make(way, o = {}) {
      const s = small.start({ name: way + '.ifc' }); const { add, G, list } = s; const revit = way === 'revit';
      const point = (/** @type {number[]} */ p) => add(`IFCCARTESIANPOINT((${p.map(n).join(',')}))`); const dir = (/** @type {number[]} */ p) => add(`IFCDIRECTION((${p.map(n).join(',')}))`);
      const at = (/** @type {number[]} */ p, z = [0, 0, 1], x = [1, 0, 0]) => add(`IFCAXIS2PLACEMENT3D(#${point(p)},#${dir(z)},#${dir(x)})`); const ctx = Number((/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(s.text()) || [])[1]);
      const rect = (/** @type {number[]} */ mid, /** @type {number} */ x, /** @type {number} */ y, turned = false) => add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${add(`IFCAXIS2PLACEMENT2D(#${point(mid)},#${dir(turned ? [-1, 0] : [1, 0])})`)},${n(x)},${n(y)})`);
      const solid = (/** @type {number} */ profile, /** @type {number} */ place, /** @type {number} */ depth, d = [0, 0, 1]) => add(`IFCEXTRUDEDAREASOLID(#${profile},#${place},#${dir(d)},${n(depth)})`);
      const body = (/** @type {number[]} */ items, kind = 'SweptSolid') => add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','${kind}',${list(items)})`); const shape = (/** @type {number} */ rep) => add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${rep}))`);
      const wallPlace = s.place(2, 1, 0); const wall = add(`IFCWALL('${G()}',$,'V',$,$,#${wallPlace},#${shape(body([solid(rect([4, 0], 8, 0.3, revit), at([0, 0, 0]), 2.7)]))},$,.SOLIDWALL.)`);
      const ring = (/** @type {number} */ w, /** @type {number} */ h) => { const c = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]; return add(`IFCPOLYLINE(${list(c.concat([c[0]]).map(point))})`); };
      const faces = (/** @type {number[]} */ b) => {
        const p = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => point([b[i & 1 ? 1 : 0], b[i & 2 ? 3 : 2], b[i & 4 ? 5 : 4]]));
        return add(`IFCFACETEDBREP(#${add(`IFCCLOSEDSHELL(${list([[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]].map((q) => add(`IFCFACE((#${add(`IFCFACEOUTERBOUND(#${add(`IFCPOLYLOOP(${list(q.map((i) => p[i]))})`)},.T.)`)}))`)))})`)})`);
      };
      const f = 0.06; const half = W / 2;
      const items = revit ? [solid(add(`IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,#${ring(W, H)},(#${ring(W - 2 * f, H - 2 * f)}))`), at([half, 0, H / 2], [0, 1, 0]), 0.1), solid(rect([0, 0], W - 2 * f, 0.02), at([half, 0.05, f]), H - 2 * f)]
        : [[-half, f - half, 0, 0.1, 0, H], [half - f, half, 0, 0.1, 0, H], [f - half, half - f, 0, 0.1, 0, f], [f - half, half - f, 0, 0.1, H - f, H], [f - half, half - f, 0.04, 0.06, f, H - f]].map(faces);
      const map = add(`IFCREPRESENTATIONMAP(#${at([0, 0, 0])},#${body(items, revit ? 'SweptSolid' : 'Brep')})`); const [wide, high] = o.own || [W, H];
      const windows = [1, 4].map((x, i) => {
        const hole = s.place(x, 0, SILL, wallPlace); const cut = (/** @type {number} */ k) => solid(rect([half, 0], W, H), at([0, 0.2 * k, H / 2], [0, k, 0]), 0.4, [0, 0, -1]);
        const opening = add(`IFCOPENINGELEMENT('${G()}',$,'O${i + 1}',$,$,#${hole},#${shape(body(revit ? [cut(1)] : [cut(1), cut(-1)]))},$,.OPENING.)`); add(`IFCRELVOIDSELEMENT('${G()}',$,$,$,#${wall},#${opening})`);
        const mapped = add(`IFCMAPPEDITEM(#${map},#${add(`IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#${point([revit ? 0 : half, 0, 0])},$,$)`)})`);
        const window = add(`IFCWINDOW('${G()}',$,'F${i + 1}',$,$,#${s.place(0, 0, 0, hole)},#${shape(body([mapped], 'MappedRepresentation'))},$,${n(high)},${n(wide)},.WINDOW.,.NOTDEFINED.,$)`);
        add(`IFCRELFILLSELEMENT('${G()}',$,$,$,#${opening},#${window})`); return window;
      });
      const type = add(`IFCWINDOWTYPE('${G()}',$,'Fast 10x12',$,$,$,(#${map}),$,$,.WINDOW.,.NOTDEFINED.,.F.,$)`); add(`IFCRELDEFINESBYTYPE('${G()}',$,$,$,${list(windows)},#${type})`);
      let round = 0;
      if (o.round) { round = add(`IFCOPENINGELEMENT('${G()}',$,'Rund',$,$,#${s.place(6.5, 0, 1.5, wallPlace)},#${shape(body([solid(add(`IFCCIRCLEPROFILEDEF(.AREA.,$,$,0.3)`), at([0, 0.2, 0], [0, 1, 0]), 0.4, [0, 0, -1])]))},$,.OPENING.)`); add(`IFCRELVOIDSELEMENT('${G()}',$,$,$,#${wall},#${round})`); }
      s.contain(s.storeys[0], [wall, ...windows]); const text = s.text(); return { text, bytes: new TextEncoder().encode(text), file: s.file(), wall, windows, type, round };
    }
    return { make, W, H, SILL };
  });
})();
