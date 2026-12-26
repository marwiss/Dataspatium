// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A made-up storey of six flats along a corridor, 36 × 14 m, for the sheets of a larger model (P-2967): outer walls of 400 mm with windows, walls between
 * the flats, and in each flat a hall, a bath, a store, a kitchen, a living room and a bedroom with doors of their own. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/flats-storey', ['tests/fixtures/small-ifc'], (small) => {
    /** @returns {string} the file */
    function text() {
      const f = small.start({ name: 'lagenheter.ifc', storeys: ['Plan 1', 'Plan 2'] }); const { add, G } = f; const made = /** @type {number[]} */ ([]); const rooms = /** @type {number[]} */ ([]); let doors = 0; let windows = 0; const TALL = 2.6;
      /** A wall from a to b with its middle there, along x or y, and what stands in it: [the distance to its start, width, sill, height, door]. */
      const wall = (name, a, b, thick, fills = []) => {
        const up = a[0] === b[0]; const len = up ? b[1] - a[1] : b[0] - a[0]; const size = (l, t) => (up ? [t, l] : [l, t]); const at = (s) => (up ? [a[0], a[1] + s] : [a[0] + s, a[1]]);
        const ref = add(`IFCDIRECTION((${up ? '0.,1.' : '1.,0.'},0.))`); const axis = (x, y, z) => add(`IFCAXIS2PLACEMENT3D(#${add(`IFCCARTESIANPOINT((${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}))`)},#${add('IFCDIRECTION((0.,0.,1.))')},#${ref})`);
        const id = add(`IFCWALL('${G()}',$,'${name}',$,$,#${f.place(...at(len / 2))},#${f.box(...size(len, thick), TALL, !up)},$,.SOLIDWALL.)`); made.push(id);
        for (const [s, wide, sill, tall, door] of fills) {
          const mid = at(s + wide / 2); const hole = add(`IFCOPENINGELEMENT('${G()}',$,'Hål',$,$,#${f.place(mid[0], mid[1], sill)},#${f.box(...size(wide, thick + 0.1), tall)},$,.OPENING.)`); add(`IFCRELVOIDSELEMENT('${G()}',$,$,$,#${id},#${hole})`);
          const place = add(`IFCLOCALPLACEMENT($,#${axis(...at(s), sill)})`); const shape = f.box(wide, 0.06, tall, false, [wide / 2, 0]);
          const fill = door ? add(`IFCDOOR('${G()}',$,'Dörr',$,$,#${place},#${shape},'D${++doors}',${tall.toFixed(1)},${wide.toFixed(1)},.DOOR.,.SINGLE_SWING_LEFT.,$)`) : add(`IFCWINDOW('${G()}',$,'Fönster',$,$,#${place},#${shape},'F${++windows}',${tall.toFixed(1)},${wide.toFixed(1)},.WINDOW.,.SINGLE_PANEL.,$)`);
          add(`IFCRELFILLSELEMENT('${G()}',$,$,$,#${hole},#${fill})`); made.push(fill);
        }
      };
      const room = (number, name, x0, y0, x1, y1) => rooms.push(add(`IFCSPACE('${G()}',$,'${number}',$,$,#${f.place((x0 + x1) / 2, (y0 + y1) / 2)},#${f.box(x1 - x0, y1 - y0, TALL)},'${name}',.ELEMENT.,.SPACE.,$)`));
      const lit = [0, 1, 2].flatMap((i) => [[1 + i * 12, 1.8], [4.6 + i * 12, 1.2], [8.6 + i * 12, 1.8]].map(([s, w]) => [s, w, 0.8, 1.4, false]));
      wall('YV S', [0, 0.2], [36, 0.2], 0.4, lit); wall('YV N', [0, 13.8], [36, 13.8], 0.4, lit); wall('YV V', [0.2, 0.4], [0.2, 13.6], 0.4, [[6, 1.2, 0.8, 1.4, false]]); wall('YV O', [35.8, 0.4], [35.8, 13.6], 0.4, [[6, 1.2, 0.8, 1.4, false]]);
      const ways = [[1.4, 1, 0, 2.1, true], [13.4, 1, 0, 2.1, true], [25.4, 1, 0, 2.1, true]]; wall('Korridor S', [0.4, 6.1], [35.6, 6.1], 0.2, ways); wall('Korridor N', [0.4, 7.9], [35.6, 7.9], 0.2, ways); room('100', 'Korridor', 0.4, 6.2, 35.6, 7.8);
      for (const north of [false, true]) for (const i of [0, 1, 2]) {
        const x0 = i ? i * 12 + 0.1 : 0.4; const x1 = i === 2 ? 35.6 : (i + 1) * 12 - 0.1; const y = (v) => (north ? 14 - v : v); const n = `1${north ? 2 : 1}0${i + 1}`; const q = i * 12; const span = (x, a, b, t, fills) => wall('IV', [x, Math.min(y(a), y(b))], [x, Math.max(y(a), y(b))], t, fills); const put = (name, a, b, c, d) => room(n, name, a, Math.min(y(b), y(d)), c, Math.max(y(b), y(d)));
        if (i) span(q, 0.4, 6, 0.2, []);
        wall('IV', [x0, y(4)], [x1, y(4)], 0.1, [[1.2, 0.9, 0, 2.1, true], [q + 5 - x0, 0.9, 0, 2.1, true]]); span(q + 3.2, 4.05, 6, 0.1, [[0.4, 0.8, 0, 2.1, true]]); span(q + 5.2, 4.05, 6, 0.1, []); span(q + 6.4, 4.05, 6, 0.1, []); span(q + 4, 0.4, 3.95, 0.1, []); span(q + 7.4, 0.4, 3.95, 0.1, [[1, 0.9, 0, 2.1, true]]);
        put('Hall', x0, 4.05, q + 3.15, 6); put('Bad', q + 3.25, 4.05, q + 5.15, 6); put('Förråd', q + 5.25, 4.05, q + 6.35, 6); put('Klädkammare', q + 6.45, 4.05, x1, 6); put('Sovrum', x0, 0.4, q + 3.95, 3.95); put('Kök', q + 4.05, 0.4, q + 7.35, 3.95); put('Vardagsrum', q + 7.45, 0.4, x1, 3.95);
      }
      const slab = (z) => add(`IFCSLAB('${G()}',$,'Bjälklag',$,$,#${f.place(18, 7, z)},#${f.box(36, 14, 0.3)},$,.FLOOR.)`); made.push(slab(-0.3)); f.contain(f.storeys[0], made); f.contain(f.storeys[1], [slab(2.7)]); f.aggregate(f.storeys[0], rooms); return f.text();
    }
    return { text };
  });
})();
