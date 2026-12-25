// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A wall, a slab and a duct through each, with provisions for void (M9): the duct D1 goes through the wall at x 2 and the pipe R1 up through
 * the slab at (5, 2). Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/void-house', ['tests/fixtures/small-ifc'], (small) => {
    /**
     * @param {{pure?: boolean, provisions?: boolean, answer?: string, day?: string, note?: string, duct?: {x?: number, wide?: number}, thick?: number, cut?: boolean, hole?: number, holeName?: string, called?: string, name?: string, installations?: boolean, building?: boolean, measured?: boolean}} [o]
     *   pure: IFC4X3 with an IfcVirtualElement, else IFC4 with a proxy; answer: the status of an approval of the wall's provision; duct: where it lies and how wide it is; thick: the wall's;
     *   cut: the hole made, at `hole` along the wall and named `holeName`; called: the name of the wall's provision; installations and building: false leaves out the duct, the pipe and the provisions, or the wall and the slab
     */
    function make(o = {}) {
      const m = small.start({ name: (o.name || 'hal') + '.ifc', storeys: ['Plan 1', 'Plan 2'] }); const ids = /** @type {Record<string, number>} */ ({}); const guids = /** @type {Record<string, string>} */ ({}); const d = Object.assign({ x: 2, wide: 0.11 }, o.duct);
      const part = (key, cls, at, size, rest) => { guids[key] = m.G(); ids[key] = m.add(`${cls}('${guids[key]}',$,'${key === 'Hål D1' && o.called ? o.called : key}',$,$,#${m.place(...at)},#${m.box(...size)},${rest})`); return ids[key]; };
      if (o.building !== false) {
        part('Vägg', 'IFCWALL', [3, 0, 0], [6, o.thick || 0.2, 2.8, true], "$,.STANDARD."); part('Bjälklag', 'IFCSLAB', [3, 2, 2.8], [6, 4, 0.2], '$,.FLOOR.'); m.contain(m.storeys[0], [ids['Vägg'], ids['Bjälklag']]);
        if (o.cut) { const hole = m.add(`IFCOPENINGELEMENT('${m.G()}',$,'${o.holeName || 'Hål'}',$,$,#${m.place(o.hole === undefined ? 2 : o.hole, 0, 0.93)},#${m.box(0.25, 0.6, 0.25)},$,.OPENING.)`); m.add(`IFCRELVOIDSELEMENT('${m.G()}',$,$,$,#${ids['Vägg']},#${hole})`); }
      }
      if (o.installations !== false) {
        part('D1', 'IFCDUCTSEGMENT', [d.x, 0, 1], [d.wide, 2, 0.11], '$,.RIGIDSEGMENT.'); part('R1', 'IFCPIPESEGMENT', [5, 2, 1], [0.11, 0.11, 3], '$,.RIGIDSEGMENT.'); m.contain(m.storeys[0], [ids.D1, ids.R1]);
        const system = m.add(`IFCDISTRIBUTIONSYSTEM('${m.G()}',$,'LB01',$,$,$,.VENTILATION.)`); m.add(`IFCRELASSIGNSTOGROUP('${m.G()}',$,$,$,(#${ids.D1}),$,#${system})`);
        if (o.provisions !== false) {
          const cls = o.pure ? 'IFCVIRTUALELEMENT' : 'IFCBUILDINGELEMENTPROXY'; const rest = '$,.PROVISIONFORVOID.';
          part('Hål D1', cls, [2, 0, 0.93], [0.25, 0.2, 0.25], rest); part('Hål R1', cls, [5, 2, 2.8], [0.25, 0.25, 0.2], rest); m.contain(m.storeys[0], [ids['Hål D1'], ids['Hål R1']]);
          const [set, shape] = o.pure ? ['Pset_ProvisionForVoid', 'VoidShape'] : ['Pset_BuildingElementProxyProvisionForVoid', 'Shape']; const L = (v) => `IFCPOSITIVELENGTHMEASURE(${v})`;
          m.properties([ids['Hål D1']], set, { [shape]: "IFCLABEL('Rectangle')", Width: L(0.25), Height: L(0.25), Depth: L(0.2) });
          if (o.answer) { const a = m.add(`IFCAPPROVAL('${guids['Hål D1']}','Svar',${o.note ? `'${o.note}'` : '$'},'${o.day || '2026-12-20'}T00:00:00','${o.answer}',$,$,$,$)`); m.add(`IFCRELASSOCIATESAPPROVAL('${m.G()}',$,$,$,(#${ids['Hål D1']}),#${a})`); }
        }
      }
      // The openings' measures as quantities too, as some programs write them (P-2426).
      if (o.measured) { m.quantities([ids['Vägg']], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 3.3] }); m.quantities([ids['Hål D1']], o.pure ? 'BaseQuantities' : 'Qto_BuildingElementProxyQuantities', { NetVolume: ['VOLUME', 0.013] }); }
      // The installations' own file has GlobalIds of its own.
      const own = (s) => (o.building === false ? s.replace(/0Litet/g, '0Ledng') : s); const text = own(o.pure ? m.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))") : m.text());
      // As a real IFC file writes them: nothing beyond ASCII in the file (P-1775).
      const coded = text.replace(/[^\x00-\x7f]/g, (c) => `\\X2\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}\\X0\\`);
      return { text: coded, ids, guids: Object.fromEntries(Object.entries(guids).map(([k, v]) => [k, own(v)])) };
    }
    return { make };
  });
})();
