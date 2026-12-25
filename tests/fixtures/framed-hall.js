// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A made-up hall whose frames are wholes in a whole (P-944 to P-947), for tests/model-wholes.test.js and the pictures: the assembly
 * Hallstomme holds Ram 1 and Ram 2 of one type, each with columns and a beam; Ram 1 has a brace the other lacks, and Ram 2 a post on
 * the storey above, referenced there. Beside them stand a slab and a column that are parts of nothing. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/framed-hall', ['tests/fixtures/small-ifc'], ({ start }) => {
    /** @returns {{text: string, ids: Record<string, number>}} */
    function hall() {
      const f = start({ storeys: ['Plan 1', 'Plan 2'], name: 'hall.ifc' }); const { add, G, list, place, box } = f; const ids = /** @type {Record<string, number>} */ ({});
      const element = (key, cls, name, at, form, end) => (ids[key] = add(`${cls}('${G()}',$,'${name}',$,$,#${place(...at)},${form ? '#' + box(...form) : '$'},$${end})`));
      const column = (key, name, x, y, z = 0) => element(key, 'IFCCOLUMN', name, [x, y, z], [0.3, 0.3, 2.6], ',.COLUMN.');
      const whole = (key, name, at, parts, kind) => { element(key, 'IFCELEMENTASSEMBLY', name, at, null, `,.FACTORY.,.${kind}.`); f.aggregate(ids[key], parts); };
      column('c1', 'Pelare 1', 2, 0); column('c2', 'Pelare 2', 2, 6); element('b1', 'IFCBEAM', 'Balk 1', [2, 3, 2.6], [0.3, 6.3, 0.3], ',.BEAM.');
      element('brace', 'IFCMEMBER', 'Sträva', [2, 1, 1.6], [0.1, 1.7, 0.1], ',.BRACE.');
      column('c3', 'Pelare 3', 6, 0); column('c4', 'Pelare 4', 6, 6); element('b2', 'IFCBEAM', 'Balk 2', [6, 3, 2.6], [0.3, 6.3, 0.3], ',.BEAM.'); column('post', 'Stolpe', 6, 3, 3);
      whole('frame1', 'Ram 1', [2, 0, 0], [ids.c1, ids.c2, ids.b1, ids.brace], 'RIGID_FRAME'); whole('frame2', 'Ram 2', [6, 0, 0], [ids.c3, ids.c4, ids.b2, ids.post], 'RIGID_FRAME');
      whole('hall', 'Hallstomme', [0, 0, 0], [ids.frame1, ids.frame2], 'NOTDEFINED');
      ids.type = add(`IFCELEMENTASSEMBLYTYPE('${G()}',$,'Ram A',$,$,$,$,$,$,.RIGID_FRAME.)`); add(`IFCRELDEFINESBYTYPE('${G()}',$,$,$,${list([ids.frame1, ids.frame2])},#${ids.type})`);
      element('slab', 'IFCSLAB', 'Platta', [4, 3, -0.2], [10, 8, 0.2], ',.BASESLAB.'); column('loose', 'Lös pelare', 8, 3);
      f.contain(f.storeys[0], [ids.hall, ids.slab, ids.loose]);
      add(`IFCRELREFERENCEDINSPATIALSTRUCTURE('${G()}',$,$,$,(#${ids.post}),#${f.storeys[1]})`);
      ids.lower = f.storeys[0]; ids.upper = f.storeys[1];
      return { text: f.text(), ids };
    }
    return { hall };
  });
})();
