// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Three rooms with ventilation, for the tests of the basis for the ventilation control and of the rooms' flows (P-3352, P-3353): a unit that gives 36 m³/h to a terminal contained in the
 * living room and 54 m³/h to one that stands in the bedroom, a fan that takes 54 m³/h from one in the bathroom, and the documents the model refers to. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/ventilated-rooms', ['tests/fixtures/flow-net'], (net) => {
    /** @param {{papers?: string[], silent?: boolean, flows?: number[]}} [o] papers: names of documents; silent: the bedroom's terminal without a flow; flows: the three in m³/h */
    function make(o = {}) {
      const n = net.start('ventilation.ifc'); const m = n.m; const d = n.type('Ø160', [0.16]); const flows = o.flows || [36, 54, 54];
      n.part('Aggregat', 'IFCUNITARYEQUIPMENT', 'AIRHANDLER', '>ut'); n.run('K1', d, [0.5, 1, 2.4], 3); n.part('T', 'IFCDUCTFITTING', 'JUNCTION', '<a >b >c', { a: [3.5, 1, 2.4], b: [3.7, 1, 2.4], c: [3.6, 1.1, 2.4] }); n.run('K2', d, [3.7, 1, 2.4], 9); n.run('K3', d, [0.5, 2, 2.4], 2);
      n.part('Vardagsrumsdon', 'IFCAIRTERMINAL', 'DIFFUSER', '<a'); n.part('Sovrumsdon', 'IFCAIRTERMINAL', 'DIFFUSER', '<a', { a: [2.5, 2, 2.4] }); n.part('Baddon', 'IFCAIRTERMINAL', 'GRILLE', '>a', { a: [22, 1, 2.4] }); n.run('F1', d, [22, 1, 2.4], 1); n.part('Flakt', 'IFCFAN', '', '<a');
      n.joins('Aggregatut-K1a K1b-Ta Tb-K2a K2b-Vardagsrumsdona Tc-K3a K3b-Sovrumsdona Baddona-F1a F1b-Flakta'); n.design('Vardagsrumsdon', flows[0]); if (!o.silent) n.design('Sovrumsdon', flows[1]); n.design('Baddon', flows[2]);
      const room = (/** @type {number} */ x, /** @type {string} */ name, /** @type {string} */ long) => m.add(`IFCSPACE('${m.G()}',$,'${name}',$,$,#${m.place(x, 0)},#${m.box(4, 5, 2.6)},'${long}',.ELEMENT.,.INTERNAL.,$)`);
      const rooms = [room(12, '101', 'Vardagsrum'), room(2, '102', 'Sovrum'), room(21, '103', 'Bad')]; m.aggregate(m.storeys[0], rooms); n.system('LB01', null);
      for (const name of o.papers || []) m.add(`IFCRELASSOCIATESDOCUMENT('${m.G()}',$,$,$,(#${m.building}),#${m.add(`IFCDOCUMENTINFORMATION('${name}','${name}',$,$,$,$,$,$,$,$,$,$,$,$,$,$,$)`)})`);
      const wall = (/** @type {number[]} */ at, /** @type {number[]} */ size, kind = 'IFCWALL', tail = '.STANDARD.') => m.add(`${kind}('${m.G()}',$,'${kind}',$,$,#${m.place(at[0], at[1], at[2])},#${m.box(size[0], size[1], size[2])},$,${tail})`);
      m.contain(m.storeys[0], [wall([11.5, 0, -0.2], [23.4, 5.4, 0.2], 'IFCSLAB', '.FLOOR.'), wall([11.5, -2.6, 0], [23.4, 0.2, 2.6]), wall([11.5, 2.6, 0], [23.4, 0.2, 2.6]), ...[-0.1, 9.9, 14.1, 18.9, 23.1].map((x) => wall([x, 0, 0], [0.2, 5, 2.6]))]);
      // The one in the living room is contained in the room itself, the others in the storey.
      const own = n.ids.Vardagsrumsdon; delete n.ids.Vardagsrumsdon; m.contain(rooms[0], [own]); const file = n.file(); n.ids.Vardagsrumsdon = own; return { n, rooms, file };
    }
    return { make };
  });
})();
