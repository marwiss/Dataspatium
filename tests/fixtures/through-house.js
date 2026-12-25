// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A made-up house of three storeys where some of Plan 1 goes on upwards (P-971), for tests/further-storeys.test.js and the pictures: a
 * column and a wall with a window hole on Plan 2, both 5.6 m high and referenced on Plan 2, a column 2.6 m high referenced there though
 * it does not reach it, a window and a door that stand in that wall on Plan 2 (P-1242) and a door in it on Plan 1, a wall that stands on Plan 1 alone, and a wall on each storey round about. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/through-house', ['tests/fixtures/small-ifc'], ({ start }) => {
    /** @returns {{text: string, ids: Record<string, number>}} */
    function house() {
      const f = start({ storeys: ['Plan 1', 'Plan 2', 'Plan 3'], name: 'genomhuset.ifc' }); const { add, G, list, place, box } = f; const ids = /** @type {Record<string, number>} */ ({});
      const element = (key, cls, name, at, form, end) => (ids[key] = add(`${cls}('${G()}',$,'${name}',$,$,#${place(...at)},#${box(...form)},$${end})`));
      element('tall', 'IFCCOLUMN', 'Genomgående pelare', [2, 2, 0], [0.4, 0.4, 5.6], ',.COLUMN.'); element('low', 'IFCCOLUMN', 'Låg pelare', [4, 2, 0], [0.3, 0.3, 2.6], ',.COLUMN.');
      element('shaft', 'IFCWALL', 'Schaktvägg', [5, 5, 0], [6, 0.2, 5.6, true], ',.STANDARD.'); element('own', 'IFCWALL', 'Vägg i Plan 1', [5, 0, 0], [10, 0.2, 2.6, true], ',.STANDARD.');
      element('upper', 'IFCWALL', 'Vägg i Plan 2', [5, 0, 3], [10, 0.2, 2.6, true], ',.STANDARD.');
      element('hole', 'IFCOPENINGELEMENT', 'Hål', [6, 5, 3.9], [1.2, 0.4, 1.2], ',.OPENING.'); add(`IFCRELVOIDSELEMENT('${G()}',$,$,$,#${ids.shaft},#${ids.hole})`);
      // What stands in the wall belongs to Plan 1, where the wall does; its frame at the opening's left end.
      const fill = (key, cls, name, x, z, w, h, end, hole) => { if (!hole) { element(key + 'Hole', 'IFCOPENINGELEMENT', 'Hål', [x + w / 2, 5, z], [w, 0.4, h], ',.OPENING.'); hole = ids[key + 'Hole']; add(`IFCRELVOIDSELEMENT('${G()}',$,$,$,#${ids.shaft},#${hole})`); }
        ids[key] = add(`${cls}('${G()}',$,'${name}',$,$,#${place(x, 5, z)},#${box(w, 0.1, h, false, [w / 2, 0])},$,${h.toFixed(3)},${w.toFixed(3)}${end})`); add(`IFCRELFILLSELEMENT('${G()}',$,$,$,#${hole},#${ids[key]})`); };
      fill('window', 'IFCWINDOW', 'Schaktfönster', 5.4, 3.9, 1.2, 1.2, ',.WINDOW.,.SINGLE_PANEL.,$', ids.hole); fill('door', 'IFCDOOR', 'Schaktdörr', 3, 3, 0.9, 2.1, ',.DOOR.,.SINGLE_SWING_LEFT.,$'); fill('lowDoor', 'IFCDOOR', 'Dörr i Plan 1', 3, 0, 0.9, 2.1, ',.DOOR.,.SINGLE_SWING_LEFT.,$');
      f.contain(f.storeys[0], [ids.tall, ids.low, ids.shaft, ids.own, ids.window, ids.door, ids.lowDoor]); f.contain(f.storeys[1], [ids.upper]);
      add(`IFCRELREFERENCEDINSPATIALSTRUCTURE('${G()}',$,$,$,${list([ids.tall, ids.low, ids.shaft])},#${f.storeys[1]})`);
      [ids.plan1, ids.plan2, ids.plan3] = f.storeys;
      return { text: f.text(), ids };
    }
    return { house };
  });
})();
