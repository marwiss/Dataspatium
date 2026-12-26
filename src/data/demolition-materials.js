// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What is torn down by the thirteen materials that Finland's regulation 1089/2024 asks the mass of (P-2133): 1 § lists them, and material with asbestos is told apart
 * from them (2 §), as are soil and stone that are taken away (3 §), which a model of a building seldom has and which are not counted here. The regulation does not
 * say which material belongs where, so a material goes to a kind only when its category or name says it in so many words; one that names several, such as cellular
 * plastic (plastic or insulation), or none is left to the person and never put among the mixed. These are not the waste codes. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/demolition-materials', ['ui/i18n'], (i18n) => {
    const t = i18n.t;
    /** Where the kinds come from; read on Finlex 2026-12-24. */
    const SOURCE = { number: '1089/2024', name: { sv: 'Miljöministeriets förordning om utredningen om rivningsmaterial och byggavfall', fi: 'Ympäristöministeriön asetus purkumateriaali- ja rakennusjäteselvityksestä' }, from: '2025-01-01', read: '2026-12-24', url: 'https://www.finlex.fi/sv/lagstiftning/2024/1089' };
    /** The kinds of 1 § in its order. */
    const KINDS = ['concrete', 'brick', 'ceramic', 'asphalt', 'bitumen', 'gypsum', 'wood', 'metal', 'glass', 'plastic', 'insulation', 'electric', 'mixed'];
    const ASBESTOS = 'asbestos';
    /** Words in the Nordic languages, English and German, the app's own: `word` whole, `edge` at a word's start or end, `any` anywhere. @type {Record<string, {word?: string[], edge?: string[], any?: string[]}>} */
    const WORDS = {
      concrete: { any: ['beton', 'concrete', 'steyp'] }, brick: { edge: ['tegl'], any: ['tegel', 'brick', 'tiili', 'ziegel'] },
      ceramic: { edge: ['kakel', 'fliese', 'fliesen'], any: ['klinker', 'clinker', 'keramik', 'ceramic', 'keraami', 'kivennäislaat', 'mineralplatt', 'porslin', 'porcelain', 'posliini', 'porzellan', 'steinzeug', 'steingut'] },
      asphalt: { any: ['asfalt', 'asphalt'] }, bitumen: { any: ['bitum', 'takpapp', 'takfilt', 'kattohuopa', 'dachpappe'] }, gypsum: { edge: ['gips', 'gifs', 'gypsum', 'kipsi'], any: ['plasterboard'] },
      wood: { word: ['lumber', 'clt', 'osb', 'mdf', 'hdf', 'glulam'], edge: ['trä', 'træ', 'wood', 'timber', 'virke', 'faner', 'fanér', 'spån', 'puu', 'timbur', 'holz'], any: ['plywood', 'limträ', 'träfiber', 'furnier', 'spanplatte'] },
      metal: { word: ['bly', 'lead', 'lyijy', 'tenn', 'sink', 'blei', 'zinn'], edge: ['stål', 'stál', 'steel', 'stahl', 'eisen', 'blech', 'järn', 'jern', 'iron', 'zink', 'zinc', 'plåt', 'teräs', 'rauta', 'brons', 'bronze'], any: ['metall', 'metal', 'aluminium', 'aluminum', 'koppar', 'kobber', 'copper', 'kupfer', 'mässing', 'messing', 'brass', 'rostfri', 'stainless', 'kupari'] },
      glass: { edge: ['glas', 'glass', 'gler', 'lasi'], any: ['verglasung'] },
      plastic: { word: ['pvc', 'pe', 'pp', 'eps', 'xps', 'pur', 'pir', 'hdpe', 'ldpe', 'pex', 'pmma', 'abs'], any: ['plast', 'kunststoff', 'styropor', 'hartschaum', 'polyeten', 'polyethylen', 'polypropen', 'polypropylen', 'polystyren', 'polystyrol', 'polyuretan', 'polyurethan', 'polykarbonat', 'polycarbonate', 'vinyl', 'akryl', 'acryl', 'nylon', 'muovi'] },
      insulation: { word: ['eps', 'xps', 'pur', 'pir'], any: ['cellplast', 'styropor', 'hartschaum', 'polystyren', 'polystyrol', 'polyuretan', 'polyurethan'] },
      mixed: { any: ['blandat', 'blandad', 'blandet', 'sekalai', 'mixed', 'gemischt'] } };
    /** What says itself to be insulation is that, whatever it is made of. */
    const INSULATES = /isoler|isolasjon|insulation|eriste|einangrun|mineralull|mineraluld|stenull|steinull|stenuld|steinuld|glasull|glassull|glasuld|lasivilla|kivivilla|vuorivilla|mineraalivilla|rockwool|dämm|isolier(?!glas|verglas)|(mineral|stein|glas|holz)woll|(mineral|glass|stone|rock) wool/;
    /** Composites and light clinker hold the word of another material. */ const OTHER = /glasfib|glassfib|fiberglas|fibreglas|lasikuitu|fibercement|fibre?cement|kuitusementti|komposit|composite|glasfaser|faserzement|verbundwerkstoff|blähton|mineralplatten?(?= |$)|lättklink|lettklink|letklink|leca/;
    /** Electrical and electronic products by their class. */
    const ELECTRIC = /^Ifc(Electric\w*|LightFixture|Lamp|Outlet|SwitchingDevice|ProtectiveDevice\w*|Transformer|CommunicationsAppliance|AudioVisualAppliance|MobileTelecommunicationsAppliance|Alarm|Sensor|Controller|UnitaryControlElement|JunctionBox)$/i;
    /** IFC's base quantities have no mass for these. */ const UNWEIGHED = /^Ifc(Door|Window|Covering)/i;
    const wordsOf = (/** @type {any} */ s) => String(s || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    /** Reinforced concrete is concrete and its bars are steel, though German puts both words in one: Stahlbeton, Betonstahl. */ const thing = (/** @type {any} */ s) => String(s || '').toLowerCase().replace(/stahl(?=beton)|beton(?=stahl)/g, '');
    /** The kinds a text names. @param {any} text @returns {string[]} */
    function named(text) {
      const words = wordsOf(thing(text)); const line = words.join(' '); if (INSULATES.test(line)) return ['insulation']; if (OTHER.test(line)) return [];
      return KINDS.filter((k) => { const w = WORDS[k]; return !!w && ((w.any || []).some((x) => line.includes(x)) || words.some((v) => (w.word || []).includes(v) || (w.edge || []).some((x) => v.startsWith(x) || v.endsWith(x)))); });
    }
    /**
     * The kind of a material, or '' with why: 'nomaterial', 'several' or 'none'. @param {{name?: any, category?: any, hasMaterial?: boolean, hazards?: Array<{name: string, value: string}>}} m @param {string} [cls] its element's class
     * @returns {{kind: string, why: string, list: string[]}}
     */
    function kindOf(m, cls = '') {
      const is = (/** @type {string} */ kind, why = '', list = /** @type {string[]} */ ([])) => ({ kind, why, list });
      if (/asbest|eternit/i.test([m.name, m.category, ...(m.hazards || []).flatMap((x) => [x.name, x.value])].join(' '))) return is(ASBESTOS); if (ELECTRIC.test(cls)) return is('electric'); if (m.hasMaterial === false) return is('', 'nomaterial');
      // Mineral wool of the category glass is insulation all the same: IFC's categories have none for it.
      if (INSULATES.test(wordsOf(m.name).join(' '))) return is('insulation');
      for (const text of [m.category, m.name]) { const list = named(text); if (list.length === 1) return is(list[0]); if (list.length > 1) return is('', 'several', list); }
      return is('', 'none');
    }
    const nameOf = (/** @type {string} */ kind) => t('demolition.kind.' + (kind || 'unknown'));

    /**
     * @typedef {{kind: string, elements: number, mass: number|null, noMass: number}} Sum mass: kg of what is weighed, null when nothing is; noMass: the elements with some material without a mass
     * What is torn down per kind. A part goes with its whole. @param {{elements: any[], rows: any[]}} built analysis/inventory build's @param {Set<number>} gone the elements with the status DEMOLISH
     * @returns {{sums: Sum[], unsorted: Array<{id: number, text: string}>, unweighed: Array<{id: number, text: string}>, left: number}} sums: all thirteen, then asbestos and what is not sorted when there is any; left: the elements among doors, windows and coverings without a mass
     */
    function sumsOf(built, gone) {
      const parents = new Map(built.elements.map((e) => [e.id, e.parent])); const falls = (/** @type {any} */ id) => { const seen = new Set(); for (let at = id; at !== null && at !== undefined && !seen.has(at); at = parents.get(at)) { if (gone.has(at)) return true; seen.add(at); } return false; };
      const by = new Map(); for (const r of built.rows) by.set(r.id, (by.get(r.id) || []).concat(r)); const wholes = new Set(parents.values()); const sums = new Map(); const unsorted = new Map(); const unweighed = new Map(); const left = new Set();
      for (const e of built.elements) {
        if (!falls(e.id) || (wholes.has(e.id) && !by.has(e.id))) continue; const cls = String(e.typ || '');
        for (const r of by.get(e.id) || [{ hasMaterial: false, mass: null }]) {
          const got = kindOf({ name: r.name, category: r.materialCategory, hasMaterial: r.hasMaterial, hazards: r.hazards }, cls); const s = sums.get(got.kind) || { ids: new Set(), mass: null, without: new Set() }; s.ids.add(e.id);
          if (Number.isFinite(r.mass) && r.mass !== null) s.mass = (s.mass || 0) + r.mass; else { s.without.add(e.id); if (UNWEIGHED.test(cls)) left.add(e.id); else unweighed.set(e.id, { id: e.id, text: r.name || '' }); }
          if (!got.kind) unsorted.set(e.id, { id: e.id, text: `${r.name ? r.name + ': ' : ''}${t('demolition.why.' + got.why, { list: got.list.map(nameOf).join(', ') })}` });
          sums.set(got.kind, s);
        }
      }
      const one = (/** @type {string} */ kind) => { const s = sums.get(kind); return { kind, elements: s ? s.ids.size : 0, mass: s ? s.mass : null, noMass: s ? s.without.size : 0 }; };
      return { sums: KINDS.concat([ASBESTOS, ''].filter((k) => sums.has(k))).map(one), unsorted: Array.from(unsorted.values()), unweighed: Array.from(unweighed.values()), left: left.size };
    }
    /** The sums as a dataset's table; a kind that nothing is of has no mass. @param {Sum[]} sums */
    const table = (sums) => ({ columns: ['kind', 'section', 'count', 'mass', 'without'].map((k, i) => ({ name: t('demolition.col.' + k), type: ['text', 'text', 'integer', 'number', 'integer'][i] })),
      rows: sums.map((s) => [nameOf(s.kind), s.kind === ASBESTOS ? '2 §' : s.kind ? '1 §' : null, s.elements, s.mass === null ? null : Math.round(s.mass * 10) / 10, s.noMass]) });
    return { SOURCE, KINDS, ASBESTOS, UNWEIGHED, named, kindOf, nameOf, sumsOf, table };
  });
})();
