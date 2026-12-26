// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A wall of EI 60 with a pipe, a duct or nothing at every metre, in a hole or not and with or without a seal, a wall with no class, and a
 * slab whose opening says REI 90 (P-3093). IFC 4.3. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/fire-house', ['tests/fixtures/small-ifc'], (small) => {
    /** @param {{ratings?: boolean, installations?: boolean, building?: boolean}} [o] false leaves out the classes, the pipes and ducts, or the walls, the slab and their seals */
    function make(o = {}) {
      const m = small.start({ name: 'brand.ifc', storeys: ['Plan 1'] }); const ids = /** @type {Record<string, number>} */ ({}); const guids = /** @type {Record<string, string>} */ ({}); const L = (/** @type {string} */ s) => `IFCLABEL('${s}')`;
      const part = (/** @type {string} */ key, /** @type {string} */ cls, /** @type {any} */ at, /** @type {any} */ size, /** @type {string} */ rest) => { guids[key] = m.G(); ids[key] = m.add(`${cls}('${guids[key]}',$,'${key}',$,$,#${m.place(.../** @type {[number, number, number]} */ (at))},#${m.box(.../** @type {[number, number, number]} */ (size))},${rest})`); return ids[key]; };
      if (o.building !== false) {
        part('Brandvägg', 'IFCWALL', [5, 0, 0], [10, 0.2, 2.8], '$,.STANDARD.'); part('Innervägg', 'IFCWALL', [5, 5, 0], [10, 0.2, 2.8], '$,.STANDARD.'); part('Bjälklag', 'IFCSLAB', [5, 2.5, 2.8], [10, 4, 0.2], '$,.FLOOR.');
        const hole = (/** @type {string} */ key, /** @type {string} */ host, /** @type {any} */ at, /** @type {any} */ size) => { part(key, 'IFCOPENINGELEMENT', at, size, '$,.OPENING.'); m.add(`IFCRELVOIDSELEMENT('${m.G()}',$,$,$,#${ids[host]},#${ids[key]})`); return ids[key]; };
        for (const x of [1, 2, 4, 5, 6, 7, 8]) hole('Hål ' + x, 'Brandvägg', [x, 0, 0.9], [0.3, 0.6, 0.3]);
        hole('Dörrhål', 'Brandvägg', [9, 0, 0], [0.9, 0.6, 2.1]); part('Dörr', 'IFCDOOR', [9, 0, 0], [0.9, 0.05, 1.9], '$,2.1,0.9,.DOOR.,.SINGLE_SWING_LEFT.,$'); m.add(`IFCRELFILLSELEMENT('${m.G()}',$,$,$,#${ids['Dörrhål']},#${ids['Dörr']})`);
        hole('Schakthål', 'Bjälklag', [5, 3, 2.6], [0.4, 0.4, 0.6]);
        part('Fog 1', 'IFCDISCRETEACCESSORY', [1, 0, 0.9], [0.3, 0.2, 0.3], '$,.FILLER.'); part('Fog 4', 'IFCDISCRETEACCESSORY', [4, 0, 0.9], [0.3, 0.2, 0.3], '$,.FILLER.'); part('Bruk 5', 'IFCFASTENER', [5, 0, 0.9], [0.3, 0.2, 0.3], '$,.MORTAR.'); part('Fog 7', 'IFCDISCRETEACCESSORY', [7, 0, 0.9], [0.3, 0.2, 0.3], '$,.FILLER.');
        m.add(`IFCRELFILLSELEMENT('${m.G()}',$,$,$,#${ids['Hål 4']},#${ids['Fog 4']})`);
        m.contain(m.storeys[0], ['Brandvägg', 'Innervägg', 'Bjälklag', 'Dörr', 'Fog 1', 'Fog 4', 'Bruk 5', 'Fog 7'].map((k) => ids[k]));
        if (o.ratings !== false) { m.properties([ids['Brandvägg']], 'Pset_WallCommon', { FireRating: L('EI 60') }); m.properties([ids['Innervägg']], 'Pset_WallCommon', { FireRating: L('-') }); m.properties([ids['Schakthål']], 'Pset_OpeningElementCommon', { FireRating: L('REI 90') }); }
        m.properties([ids['Fog 1']], 'Leverantör', { FireRating: L('EI 60') }); m.properties([ids['Fog 4']], 'Leverantör', { FireRating: L('EI 30') });
      }
      if (o.installations !== false) {
        for (const x of [1, 2, 3, 4, 5]) part('Rör ' + x, 'IFCPIPESEGMENT', [x, 0, 1], [0.1, 2, 0.1], '$,.RIGIDSEGMENT.');
        part('Kanal 8', 'IFCDUCTSEGMENT', [8, -0.525, 0.95], [0.2, 0.95, 0.2], '$,.RIGIDSEGMENT.'); part('Spjäll 8', 'IFCDAMPER', [8, 0, 0.95], [0.2, 0.1, 0.2], '$,.FIREDAMPER.'); part('Kanal 8b', 'IFCDUCTSEGMENT', [8, 0.525, 0.95], [0.2, 0.95, 0.2], '$,.RIGIDSEGMENT.');
        part('Kabel 9', 'IFCCABLESEGMENT', [9, 0, 2], [0.03, 2, 0.03], '$,.CABLESEGMENT.'); part('Stege', 'IFCCABLECARRIERSEGMENT', [5, 3, 1], [0.2, 0.1, 3], '$,.CABLELADDERSEGMENT.'); part('Rör inne', 'IFCPIPESEGMENT', [1, 5, 1], [0.1, 1, 0.1], '$,.RIGIDSEGMENT.'); part('Rör utanför', 'IFCPIPESEGMENT', [10.5, 0, 1], [0.1, 2, 0.1], '$,.RIGIDSEGMENT.');
        m.contain(m.storeys[0], ['Rör 1', 'Rör 2', 'Rör 3', 'Rör 4', 'Rör 5', 'Kanal 8', 'Spjäll 8', 'Kanal 8b', 'Kabel 9', 'Stege', 'Rör inne', 'Rör utanför'].map((k) => ids[k]));
      }
      // Two files of one house have GlobalIds of their own.
      const own = (/** @type {string} */ s) => (o.building === false ? s.replace(/0Litet/g, '0Ledng') : s); const coded = own(m.text()).replace("(('IFC4'))", "(('IFC4X3_ADD2'))").replace(/[^\x00-\x7f]/g, (c) => `\\X2\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}\\X0\\`);
      return { text: coded, ids, guids: Object.fromEntries(Object.entries(guids).map(([k, v]) => [k, own(v)])) };
    }
    return { make };
  });
})();
