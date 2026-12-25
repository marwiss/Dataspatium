// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A made-up house with elements on no storey and elements without a type (P-874), for tests/health-mends.test.js and the pictures:
 * what the model settles by itself (a wall on each storey, a slab whose top is the upper storey's level, an assembly of two posts, a
 * wall and a column like typed ones) and what it does not (a beam under the slab, a footing, a chair without a shape, a door, a
 * chair of two types, a wall without an Axis, a wall to be placed before it gets its type).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/stray-house', ['tests/fixtures/small-ifc'], ({ start }) => {
    /** @returns {{text: string, ids: Record<string, number>}} */
    function house() {
      const f = start({ storeys: ['Plan 1', 'Plan 2'], name: 'losa.ifc' }); const { add, G, list, place, box } = f; const ids = /** @type {Record<string, number>} */ ({});
      const ref = (x) => (x ? '#' + x : '$');
      const element = (key, cls, name, { at = [0, 0, 0], form = 0, type = '', end = ',$' } = {}) => {
        ids[key] = add(`${cls}('${G()}',$,'${name}',$,${type ? `'${type}'` : '$'},#${place(at[0], at[1], at[2])},${ref(form)},$${end})`); return ids[key];
      };
      const typed = (key, cls, name, of, end = '.NOTDEFINED.') => { ids[key] = add(`${cls}('${G()}',$,'${name}',$,$,$,$,$,$,${end})`); add(`IFCRELDEFINESBYTYPE('${G()}',$,$,$,${list(of)},#${ids[key]})`); };
      const wall = (key, name, length, at, type, axis = true) => element(key, 'IFCWALL', name, { at, form: box(length, 0.2, 2.6, axis), type });
      const inside = [wall('w1', 'V1', 5, [0, 0, 0], ''), wall('w2', 'V2', 8, [0, 6, 0], '')];
      typed('outerWall', 'IFCWALLTYPE', 'Yttervägg 200', inside.slice());
      add(`IFCRELASSOCIATESMATERIAL('${G()}',$,$,$,(#${ids.outerWall}),#${add(`IFCMATERIALLAYERSET((#${add(`IFCMATERIALLAYER(#${add("IFCMATERIAL('Betong',$,$)")},0.2,$,$,$,$,$)`)}),'Yttervägg 200',$)`)})`);
      inside.push(wall('w3', 'V5', 7, [0, 12, 0], 'Yttervägg 200'), wall('w4', 'V6', 9, [0, 14, 0], 'Yttervägg 200', false));
      // On no storey: the first four stand on one, the rest do not say.
      wall('a', 'V3', 6, [10, 0, 0], 'Yttervägg 200'); wall('b', 'V4', 4, [10, 0, 3], 'Innervägg');
      element('c', 'IFCSLAB', 'Bjälklag', { at: [5, 3, 2.8], form: box(16, 10, 0.2) });
      const posts = [element('p1', 'IFCMEMBER', 'Stolpe', { at: [2, 2, 0], form: box(0.1, 0.1, 2) }), element('p2', 'IFCMEMBER', 'Stolpe', { at: [3, 2, 0], form: box(0.1, 0.1, 2) })];
      f.aggregate(element('frame', 'IFCELEMENTASSEMBLY', 'Ram', { at: [2, 2, 0], end: ',$,$' }), posts);
      element('d', 'IFCBEAM', 'Balk', { at: [5, 1, 2.65], form: box(5, 0.1, 0.15) }); element('e', 'IFCFOOTING', 'Sula', { at: [0, 0, -0.6], form: box(5, 0.6, 0.4) }); element('f', 'IFCFURNITURE', 'Hylla', { at: [1, 1, 0] });
      // A door in the wall on no storey: it goes with its wall.
      const hole = element('hole', 'IFCOPENINGELEMENT', 'Hål', { at: [10, 0, 0], form: box(0.9, 0.2, 2.1), end: ',.OPENING.' });
      add(`IFCRELVOIDSELEMENT('${G()}',$,$,$,#${ids.a},#${hole})`);
      add(`IFCRELFILLSELEMENT('${G()}',$,$,$,#${hole},#${element('door', 'IFCDOOR', 'D1', { at: [10, 0, 0], form: box(0.9, 0.05, 2.1), end: ',2.1,0.9,.DOOR.,.NOTDEFINED.,$' })})`);
      const column = (key, name) => element(key, 'IFCCOLUMN', name, { at: [inside.length, 4, 0], form: box(0.3, 0.3, 2.6) });
      const chair = (key, name) => element(key, 'IFCFURNITURE', name, { at: [inside.length, 5, 0], form: box(0.5, 0.5, 0.9) });
      inside.push(column('c1', 'P1')); typed('post', 'IFCCOLUMNTYPE', 'Pelare 300', [ids.c1]); inside.push(column('c2', 'P2'));
      inside.push(chair('s1', 'Stol A')); typed('chairA', 'IFCFURNITURETYPE', 'Stol A', [ids.s1], '.NOTDEFINED.,$'); inside.push(chair('s2', 'Stol B')); typed('chairB', 'IFCFURNITURETYPE', 'Stol B', [ids.s2], '.NOTDEFINED.,$');
      inside.push(chair('s3', 'Stol'));
      f.contain(f.storeys[0], inside);
      ids.lower = f.storeys[0]; ids.upper = f.storeys[1];
      return { text: f.text(), ids };
    }
    return { house };
  });
})();
