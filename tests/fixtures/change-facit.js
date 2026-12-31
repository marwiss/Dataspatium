// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Twenty changes of two houses with what each may alter (P-3242), each allowance judged by hand and none taken over from the app: fifteen in AC20-FZK-Haus (KIT, made in another
 * program) and five in Provhuset (the core's own). `steps` is what is asked. `right` says whether it was done, read out of the file. `made` and
 * `gone` are the objects that come and go, and `may` what else is allowed to change, by GlobalId: the thing itself, and what must follow it
 * (the hole of a door, the rooms beside a wall). Everything not named here must stand as it was. `known` is what the app changes besides and
 * should not: it counts as a fault in the figure (DS-07), and the test tells when one is mended or a new one comes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/change-facit', [], () => {
    const OUTER = '3rPX_Juz59peXXY6wDJl18'; const INNER = '2XPyKWY018sA1ygZKgQPtU'; const DOOR = '1Oms875aH3Wg$9l65H2ZGw'; const WINDOW = '1srAI$R4T8ihLXSNHmUSET'; const ROOM = '347jFE2yX7IhCEIALmupEH'; const RAIL = '0o5vgCKyTBzO5$QJcI2YDP';
    const NEXT = '3PfS__Y_DBAfq5naM6zD2Z'; const ACROSS = '25fsbPyk15VvuXI$yNKenK'; const BESIDE = '0Lt8gR_E9ESeGH5uY_g9e9'; const WALLTYPE = '2AEMyYvIjlsz7LRzqYHy64'; const BOUNDS = 'IFCRELSPACEBOUNDARY'; const JOINS = 'IFCRELCONNECTSPATHELEMENTS'; const BOUNDS1 = 'IFCRELSPACEBOUNDARY1STLEVEL'; const QTO = 'quantities Qto_WallBaseQuantities';
    const near = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ by) => a.length === 3 && b.length === 3 && a.every((v, i) => Math.abs(b[i] - v - by[i]) < 1e-6);
    const depth = (/** @type {string} */ shape, /** @type {number} */ d) => Array.from(shape.matchAll(/IFCEXTRUDEDAREASOLID\([^)]*,(-?[\d.Ee+-]+)\)/g)).some((m) => Math.abs(Number(m[1]) - d) < 1e-6);
    /** The thicknesses of the layers a material is made of: an IfcWallStandardCase may have no material but in layers. @param {string} s */
    const layers = (s) => Array.from(s.matchAll(/IFCMATERIALLAYER\(#\d+,(-?[\d.Ee+-]+)/g)).map((m) => Number(m[1]));
    /** @typedef {{id: string, name: string, house: 'fzk'|'provhuset', steps: any[], right: (a: any, b: any, made: any[]) => boolean, made?: Record<string, number>, gone?: string[], may?: Record<string, string[]>, known?: Record<string, string[]>}} Change */
    /** @type {Change[]} */
    const CHANGES = [
      { id: 'namn', name: 'byt namn på en yttervägg', house: 'fzk', steps: [{ tool: 'set_attributes', items: [{ id: OUTER, name: 'Vagg norr' }] }], right: (_a, b) => b.spell(OUTER, 'name') === "'Vagg norr'", may: { [OUTER]: ['name'] } },
      { id: 'beskrivning', name: 'beskriv en dörr', house: 'fzk', steps: [{ tool: 'set_attributes', items: [{ id: DOOR, description: 'Prov' }] }], right: (_a, b) => b.spell(DOOR, 'description') === "'Prov'", may: { [DOOR]: ['description'] } },
      { id: 'egenskap', name: 'ge en yttervägg brandklass', house: 'fzk', steps: [{ tool: 'set_properties', ids: [OUTER], pset: 'Pset_WallCommon', properties: { FireRating: 'EI 60' } }], right: (_a, b) => { const s = b.spell(OUTER, 'pset Pset_WallCommon'); return /'FireRating',\$,IFCLABEL\('EI 60'\)/.test(s) && /'ThermalTransmittance',\$,IFCTHERMALTRANSMITTANCEMEASURE\(0\.4\)/.test(s); }, may: { [OUTER]: ['pset Pset_WallCommon'] } },
      { id: 'material', name: 'ge en innervägg material', house: 'fzk', steps: [{ tool: 'assign', ids: [INNER], storey: null, material: 'Betong', category: 'concrete' }], right: (a, b) => { const was = layers(a.spell(INNER, 'IFCRELASSOCIATESMATERIAL')); const now = b.spell(INNER, 'IFCRELASSOCIATESMATERIAL'); const got = layers(now); return got.length === 1 && Math.abs(got[0] - was.reduce((n, x) => n + x, 0)) < 1e-9 && /^IFCMATERIALLAYERSETUSAGE\(/.test(now) && now.split('IFCMATERIAL(').length === 2 && now.includes("IFCMATERIAL('Betong'"); }, may: { [INNER]: ['IFCRELASSOCIATESMATERIAL'] } },
      { id: 'höjd', name: 'gör en innervägg lägre', house: 'fzk', steps: [{ tool: 'edit_element', id: INNER, height: 2.3 }], right: (_a, b) => depth(b.spell(INNER, 'shape'), 2.3), may: { [INNER]: ['shape', QTO] } },
      { id: 'flytta räcke', name: 'flytta ett räcke', house: 'fzk', steps: [{ tool: 'transform_elements', ids: [RAIL], dx: 0.1, dy: 0, dz: 0 }], right: (a, b) => near(a.origin(RAIL), b.origin(RAIL), [0.1, 0, 0]), may: { [RAIL]: ['place'] } },
      { id: 'flytta vägg', name: 'flytta en innervägg', house: 'fzk', steps: [{ tool: 'transform_elements', ids: [INNER], dx: 0.1, dy: 0, dz: 0 }], right: (a, b) => near(a.origin(INNER), b.origin(INNER), [0.1, 0, 0]), may: { [INNER]: ['place', 'shape', JOINS, QTO], [NEXT]: [QTO], [ACROSS]: [JOINS] } },
      { id: 'ny vägg', name: 'rita en vägg', house: 'fzk', steps: [{ tool: 'create_wall', storey: 'Erdgeschoss', start: [20, 0], end: [24, 0], thickness: 0.2, height: 2.5, name: 'Ny' }], made: { IFCWALL: 1 }, right: (_a, b, made) => b.spell(made[0].guid, 'name') === "'Ny'" && near([20, 0, 0], b.origin(made[0].guid), [0, 0, 0]) && depth(b.spell(made[0].guid, 'shape'), 2.5) },
      { id: 'ny dörr', name: 'sätt en dörr i en innervägg', house: 'fzk', steps: [{ tool: 'create_opening', wall_id: INNER, offset: 0.3, width: 0.6, height: 2, sill: 0, fill: 'door', name: 'Ny' }], made: { IFCOPENINGELEMENT: 1, IFCDOOR: 1 }, right: (_a, b, made) => made.every((x) => b.spell(x.guid, 'name') === "'Ny'" && depth(b.spell(x.guid, 'shape'), 2)), may: { [INNER]: ['IFCRELVOIDSELEMENT', QTO] } },
      { id: 'nytt bjälklag', name: 'rita en platta', house: 'fzk', steps: [{ tool: 'create_slab', storey: 'Erdgeschoss', outline: [[20, 0], [24, 0], [24, 3], [20, 3]], thickness: 0.2, name: 'Platta' }], made: { IFCSLAB: 1 }, right: (_a, b, made) => b.spell(made[0].guid, 'name') === "'Platta'" && depth(b.spell(made[0].guid, 'shape'), 0.2) },
      { id: 'ta bort fönster', name: 'ta bort ett fönster', house: 'fzk', steps: [{ tool: 'delete_elements', ids: [WINDOW], confirm: true }], gone: [WINDOW], right: () => true, may: { '0seqbT9MlcQAX_K0YLzD86': ['IFCRELFILLSELEMENT'], '2RSCzLOBz4FAK$_wE8VckM': [BOUNDS] } },
      { id: 'ta bort dörr', name: 'ta bort en dörr', house: 'fzk', steps: [{ tool: 'delete_elements', ids: [DOOR], confirm: true }], gone: [DOOR], right: () => true, may: { '0LM8GvGe$G3dlW4mZ4aA9R': ['IFCRELFILLSELEMENT'], '3rpRbH5aaBek8KKG_Q7ddy': ['IFCRELDEFINESBYTYPE'], [ROOM]: [BOUNDS], '3$f2p7VyLB7eox67SA_zKE': [BOUNDS] } },
      { id: 'ta bort vägg', name: 'ta bort en innervägg', house: 'fzk', steps: [{ tool: 'delete_elements', ids: [INNER], confirm: true }], gone: [INNER], right: () => true, may: { [NEXT]: [JOINS], [ACROSS]: [JOINS], [ROOM]: [BOUNDS], [BESIDE]: [BOUNDS] } },
      { id: 'ta bort rum', name: 'ta bort ett rum', house: 'fzk', steps: [{ tool: 'delete_elements', ids: [ROOM], confirm: true }], gone: [ROOM], right: () => true, may: Object.fromEntries([INNER, NEXT, DOOR, ACROSS, '13aSY79zb8fP4HApEJ0z_e', '1bzfVsJqn8De5PukCrqylz', '1DiYqhfzH9xxuJdVHwXCNa', '1pPHnf7cXCpPsNEnQf8_6B', '2RGlQk4xH47RHK93zcTzUL'].map((g) => [g, [BOUNDS]])) },
      { id: 'kopiera', name: 'kopiera ett räcke', house: 'fzk', steps: [{ tool: 'copy_elements', ids: [RAIL], dx: 5, dy: 0, dz: 0 }], made: { IFCRAILING: 1 }, right: (a, b, made) => near(a.origin(RAIL), b.origin(made[0].guid), [5, 0, 0]) },
      { id: 'dörrens bredd', name: 'gör en ytterdörr smalare', house: 'provhuset', steps: [{ tool: 'edit_element', id: '0buDtJ9kI6QA2RxRpUg20C', width: 0.8 }], right: (_a, b) => Number(b.spell('0buDtJ9kI6QA2RxRpUg20C', 'attribute 9')) === 0.8,
        may: { '0buDtJ9kI6QA2RxRpUg20C': ['attribute 9', 'shape', 'quantities Qto_DoorBaseQuantities', BOUNDS1], '2wpFibShYD5eziDKg5AQk1': ['shape'], '2URDdD0Ek1X8xPSrd8IFjh': [QTO], '3KjlPpLtc8KhiYRuDwjfDI': [BOUNDS1] } },
      { id: 'bröstning', name: 'höj ett fönster', house: 'provhuset', steps: [{ tool: 'edit_element', id: '1vXajXJscCZOoeuYolSl3J', sill: 1.1 }], right: (a, b) => near(a.origin('39f3kR_UQE4hC1mNP_iqLC'), b.origin('39f3kR_UQE4hC1mNP_iqLC'), [0, 0, 0.2]), may: { '1vXajXJscCZOoeuYolSl3J': ['place', BOUNDS1], '39f3kR_UQE4hC1mNP_iqLC': ['place'], '3Zv1iejV_EDAQRV_P$08bD': [BOUNDS1] } },
      { id: 'flytta rumsvägg', name: 'flytta väggen mellan två rum', house: 'provhuset', steps: [{ tool: 'transform_elements', ids: ['14ThW5inIFoR29D5VTebVU'], dx: 0.5, dy: 0, dz: 0 }], right: (a, b) => near(a.origin('14ThW5inIFoR29D5VTebVU'), b.origin('14ThW5inIFoR29D5VTebVU'), [0.5, 0, 0]) && a.spell('1EiGaXfbk40AA8HZfKlau$', 'shape') !== b.spell('1EiGaXfbk40AA8HZfKlau$', 'shape'),
        may: { '14ThW5inIFoR29D5VTebVU': ['place', BOUNDS1], '2mKnSxjNADXP48oaQLZ_uc': ['place'], '2ElJcrHCA5bh7cKbFtIjs3': ['place', BOUNDS1], '1EiGaXfbk40AA8HZfKlau$': ['shape', 'quantities Qto_SpaceBaseQuantities', BOUNDS1], '2xc7srGZMDFh_JsVW1Npnt': ['shape', 'quantities Qto_SpaceBaseQuantities', BOUNDS1], '3yUKVyJMY6tOmNnSWkK5aO': [BOUNDS1], '2e5731YWQ0lAD$JP4AUfEi': [BOUNDS1], '08m_E42KE2Th0GiFJh_2EF': [BOUNDS1], '0Gz7j8gpk8CRFW03kNc56C': [BOUNDS1] } },
      { id: 'ny pelare', name: 'ställ en pelare i ett rum', house: 'provhuset', steps: [{ tool: 'create_element', ifc_class: 'IfcColumn', storey: 'Plan 1', at: [2, 2], name: 'P1', shape: { profile: 'rectangle', x: 0.2, y: 0.2, depth: 2.7 } }], made: { IFCCOLUMN: 1 }, right: (_a, b, made) => near([2, 2, 0], b.origin(made[0].guid), [0, 0, 0]) && depth(b.spell(made[0].guid, 'shape'), 2.7) },
      { id: 'ta bort rumsvägg', name: 'ta bort väggen mellan två rum, med sin dörr', house: 'provhuset', steps: [{ tool: 'delete_elements', ids: ['3FrQSsj5I1FOeS5eIii8Ah'], confirm: true }], gone: ['3FrQSsj5I1FOeS5eIii8Ah', '0hCtI84FI2p90XHo4py_sy', '3De9FttogCLPG9625Z4QhF'], right: () => true, may: { '2URDdD0Ek1X8xPSrd8IFjh': [JOINS], '0iOXCZl22A4hRbgHZXrOxK': [JOINS], '3KjlPpLtc8KhiYRuDwjfDI': [BOUNDS1], '3Zv1iejV_EDAQRV_P$08bD': [BOUNDS1] } },
    ];

    /**
     * One change judged. @param {Change} x @param {any} a the file before, read by tests/fixtures/ifc-same @param {any} b the file after @param {any} same tests/fixtures/ifc-same
     * @returns {{wrong: string[], known: string[], mended: string[]}} what is not as asked or was changed besides; the part of it that is known; what is known and did not happen
     */
    function judge(x, a, b, same) {
      const got = same.compare(a, b); const wrong = /** @type {string[]} */ ([]); const known = /** @type {string[]} */ ([]); const count = /** @type {Record<string, number>} */ ({}); for (const m of got.made) count[m.cls] = (count[m.cls] || 0) + 1;
      const sorted = (/** @type {any} */ o) => JSON.stringify(Object.entries(o).sort()); if (sorted(count) !== sorted(x.made || {})) wrong.push(`nya objekt ${JSON.stringify(count)}, inte ${JSON.stringify(x.made || {})}`);
      const gone = got.gone.map((/** @type {any} */ g) => g.guid); for (const g of gone) if (!(x.gone || []).includes(g)) wrong.push('borta: ' + g); for (const g of x.gone || []) if (!gone.includes(g)) wrong.push('står kvar: ' + g);
      if (!wrong.length && !x.right(a, b, got.made)) wrong.push('det som begärdes är inte gjort');
      const met = new Set(); for (const c of got.changed) for (const w of c.what) { if (((x.may || {})[c.guid] || []).includes(w)) continue; const said = `${c.cls} ${c.name} ${c.guid}: ${w}`; if (((x.known || {})[c.guid] || []).includes(w)) { known.push(said); met.add(c.guid + w); } else wrong.push('ändrat: ' + said); }
      const mended = Object.entries(x.known || {}).flatMap(([g, all]) => all.filter((w) => !met.has(g + w)).map((w) => `${g}: ${w}`)); return { wrong, known, mended };
    }
    return { CHANGES, judge };
  });
})();
