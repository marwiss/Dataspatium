// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One element's climate item and waste fraction (P-415): what the climate declaration (analysis/climate) and the material
 * inventory (analysis/inventory) say of the element chosen in the model view, with the same rules, the same choices and the same
 * resources of the climate database as their tools; an element made of parts is the sum of them. And the environmental product
 * declaration (EPD) that the model itself names, in IFC's own places: Pset_EnvironmentalImpactIndicators (per unit, on the element
 * or its type), Pset_EnvironmentalImpactValues (for the whole element) and an IfcDocumentReference to the declaration.
 * The names after IFC 4.3 (standards.buildingsmart.org, read 2026-12-23); IFC4 names the unit's property Unit, IFC 4.3
 * IndicatorsUnit, and IFC2X3 has neither set.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/element-impact', ['analysis/climate', 'analysis/inventory'], (climate, inventory) => {
    const INDICATORS = 'Pset_EnvironmentalImpactIndicators';
    const VALUES = 'Pset_EnvironmentalImpactValues';
    /** PEnum_LifeCyclePhase, the phases a declaration of a product is given for first. */
    const PHASES = ['PRODUCTION', 'CRADLETOSITE', 'WHOLELIFECYCLE', 'ACQUISITION', 'DECONSTRUCTION', 'DISPOSAL', 'DISPOSALTRANSPORT', 'GROWTH', 'INSTALLATION', 'MAINTENANCE', 'MANUFACTURE', 'OCCUPANCY', 'OPERATION',
      'PROCUREMENT', 'PRODUCTIONTRANSPORT', 'RECOVERY', 'REFURBISHMENT', 'REPAIR', 'REPLACEMENT', 'TRANSPORT', 'USAGE', 'WASTE'];
    /** The declared units a quantity of the element answers to. */
    const UNITS = [{ id: 'kg', form: /^(1\s*)?kg$/i }, { id: 'm3', form: /^(1\s*)?m(3|³)$/i }, { id: 'm2', form: /^(1\s*)?m(2|²)$/i }, { id: 'st', form: /^(1\s*)?(st|styck|pcs|pc|piece|item|unit)\.?$/i }];
    const KILO = { kg: 1, g: 0.001, Mg: 1000, t: 1000 };
    const yearSchema = (schema) => String(schema || '').toUpperCase();
    /** The name of the unit's property in a release, or '' when the release has no such set. @param {string} schema */
    const unitProperty = (schema) => (/^IFC4X/.test(yearSchema(schema)) ? 'IndicatorsUnit' : /^IFC4/.test(yearSchema(schema)) ? 'Unit' : '');

    /** The element's id with the ids of its parts, theirs too. @param {any[]} elements @param {number} id @returns {Set<number>} */
    function withParts(elements, id) {
      const by = new Map();
      for (const e of elements) if (e.parent !== null && e.parent !== undefined) { if (!by.has(e.parent)) by.set(e.parent, []); by.get(e.parent).push(e.id); }
      const out = new Set([id]);
      for (const x of out) for (const c of by.get(x) || []) out.add(c);
      return out;
    }
    const add = (a, v) => (typeof v === 'number' && Number.isFinite(v) ? (a === null ? 0 : a) + v : a);

    /**
     * @param {number} id the element
     * @param {{data: any, waste?: any, db?: any, choices?: Record<string, string>, settled?: Record<string, string>, specific?: any, every?: boolean, derived?: Map<number, boolean>|null}} from `data` and
     *   `waste` as climate.gather and inventory.gather read the model (`waste` counts a door or window per material); the kept
     *   database, or none; what the person has chosen; and the EPDs that count (climate-declaration `specificFor`);
     *   `derived` IsExternal from the topology (climate-external);
     *   `every` counts every material, where no country's rules say what a declaration has (B-289)
     * @returns {{category: string, uncertain: boolean, ruleText: string, parts: number, posts: any[], total: number|null, missing: number,
     *   fractions: Array<{fraction: string, label: string, text: string, mass: number|null, volume: number|null, area: number|null}>, amounts: Record<string, number|null>}|null} null for what is no building element
     */
    function of(id, from) {
      const data = climate.decide(from.data, { settled: from.settled || {}, derived: from.derived || null });
      const every = data.elements.concat(data.left); const el = every.find((e) => e.id === id);
      if (!el) return null;
      const ids = withParts(every, id);
      const mine = data.posts.filter((p) => ids.has(p.id));
      // The resource of a material is chosen among all its posts, as in the tool: the kinds of quantity it offers decide.
      const keys = new Set(mine.map((p) => p.key));
      const posts = climate.compute(data.posts.filter((p) => keys.has(p.key)), { db: from.db, choices: from.choices, specific: from.specific, transport: from.transport }).filter((p) => ids.has(p.id));
      const rows = inventory.build({ elements: (from.waste || from.data).elements.filter((e) => ids.has(e.id)), posts: (from.waste || from.data).posts.filter((p) => ids.has(p.id)), materialProps: (from.waste || from.data).materialProps }, { settled: from.settled || {} }).rows;
      const by = new Map();
      for (const r of rows) {
        const key = r.fraction + '\u0001' + r.fractionText;
        const f = by.get(key) || { fraction: r.fraction, label: r.hasMaterial ? r.label : '', text: r.fractionText, mass: null, volume: null, area: null };
        f.mass = add(f.mass, r.mass); f.volume = add(f.volume, r.volume); f.area = add(f.area, r.area);
        by.set(key, f);
      }
      const counted = from.every || climate.DECLARED.includes(el.category) || ids.size > 1;
      const total = counted ? posts.filter((p) => from.every || climate.DECLARED.includes(p.category)).reduce((s, p) => add(s, p.gwp ? p.gwp.total : null), /** @type {number|null} */ (null)) : null;
      const amounts = { st: 1, m3: rows.reduce((s, r) => add(s, r.volume), /** @type {number|null} */ (null)), kg: rows.reduce((s, r) => add(s, r.mass), /** @type {number|null} */ (null)),
        // The layers of an element share its area.
        m2: rows.reduce((s, r) => (typeof r.area === 'number' && (s === null || r.area > s) ? r.area : s), /** @type {number|null} */ (null)) };
      return { left: el.left || '', hosted: !!el.hosted, category: el.category, uncertain: !!el.uncertain, ruleText: el.ruleText, parts: ids.size - 1, posts, total, missing: posts.filter((p) => !p.gwp).length, fractions: Array.from(by.values()), amounts };
    }

    /**
     * The declaration the model gives an element, from its properties (data/model.properties: uppsattning, namn, varde, tal, enhet,
     * kalla): the element's own value before its type's. A mass is in kilograms, whatever unit the file has. Null without any.
     * @param {any[]} rows @returns {{source: string, unit: string, unitId: string, phase: string, service: string, fromType: boolean, perUnit: number|null, total: number|null}|null}
     */
    function epdOf(rows) {
      const read = (set, name) => { const of = (rows || []).filter((r) => r.uppsattning === set && r.namn === name && r.varde !== null && r.varde !== undefined && r.varde !== ''); return of.find((r) => r.kalla !== 'typ') || of[0] || null; };
      const text = (r) => (r ? String(r.varde) : '');
      const mass = (r) => { const v = r ? Number(r.tal === null || r.tal === undefined ? r.varde : r.tal) : NaN; const k = r && r.enhet ? KILO[r.enhet] : 1; return Number.isFinite(v) && k ? v * k : null; };
      const per = read(INDICATORS, 'ClimateChangePerUnit'); const whole = read(VALUES, 'ClimateChange');
      const source = read(INDICATORS, 'FunctionalUnitReference'); const unit = read(INDICATORS, 'IndicatorsUnit') || read(INDICATORS, 'Unit');
      const phase = read(INDICATORS, 'LifeCyclePhase'); const service = read(INDICATORS, 'ExpectedServiceLife');
      if (!per && !whole && !source) return null;
      const u = UNITS.find((x) => x.form.test(text(unit).trim()));
      return { source: text(source), unit: text(unit), unitId: u ? u.id : '', phase: text(phase), service: text(service), fromType: !!per && per.kalla === 'typ', perUnit: mass(per), total: mass(whole) };
    }
    /**
     * The same set once for each phase (P-1173): a declaration has a value per module, and the set one phase, so an element has the set
     * several times. A new one begins where a property's name comes again; what the type says fills in what the element's own lack.
     * @param {any[]} rows the rows of one element, in the file's order @returns {any[][]} the rows of each phase, with those of the other sets
     */
    function phasesOf(rows) {
      const split = (list) => { const out = /** @type {any[][]} */ ([]); let names = new Set(); for (const r of list) { if (!out.length || names.has(r.namn)) { out.push([]); names = new Set(); } names.add(r.namn); out[out.length - 1].push(r); } return out; };
      const mine = (rows || []).filter((r) => r.uppsattning === INDICATORS); const rest = (rows || []).filter((r) => r.uppsattning !== INDICATORS);
      const own = split(mine.filter((r) => r.kalla !== 'typ')); const type = mine.filter((r) => r.kalla === 'typ');
      return (own.length ? own.map((g) => g.concat(type)) : split(type)).map((g) => g.concat(rest));
    }
    /** What a document is called when it is a declaration, in Swedish and English. */
    const DECLARATION = /\bEPD\b|environmental product declaration|milj(ö|o)(varu|produkt)deklaration/i;
    /**
     * The declarations the model refers to as documents: IfcDocumentReference and IfcDocumentInformation by IfcRelAssociatesDocument,
     * on the element or its type (IfcRelDefinesByType). A document is a declaration when its name, number or description says so, or
     * its number is the one the element's properties name.
     * @param {Array<{id: number, typ: string, args: any[]}>} entities those classes of the model, their arguments as analysis/schedule reads them
     * @param {number} id the element @param {string} [number] the declaration's number in the properties
     * @returns {Array<{name: string, number: string, link: string, fromType: boolean}>} `link` only for a web address
     */
    function epdDocuments(entities, id, number = '') {
      const ref = (v) => (v && typeof v === 'object' && typeof v.r === 'number' ? v.r : null);
      const text = (v) => { const x = v && typeof v === 'object' && v.t !== undefined ? v.v : v; return typeof x === 'string' ? x.trim() : ''; };
      const by = new Map(entities.map((x) => [x.id, x])); const has = (list, x) => Array.isArray(list) && list.some((v) => ref(v) === x);
      const is = (x, name) => String(x.typ).toUpperCase() === name;
      const types = entities.filter((x) => is(x, 'IFCRELDEFINESBYTYPE') && has(x.args[4], id)).map((x) => ref(x.args[5]));
      const out = [];
      for (const rel of entities) {
        if (!is(rel, 'IFCRELASSOCIATESDOCUMENT')) continue;
        const own = has(rel.args[4], id); const fromType = !own && types.some((x) => x !== null && has(rel.args[4], x));
        const doc = own || fromType ? by.get(ref(rel.args[5])) : null;
        if (!doc) continue;
        // IfcDocumentReference: Location, Identification, Name, Description, ReferencedDocument; IfcDocumentInformation: Identification, Name, Description, Location.
        const reference = is(doc, 'IFCDOCUMENTREFERENCE'); const info = reference ? by.get(ref(doc.args[4])) : doc;
        const of = (x, at) => (x ? text(x.args[at]) : '');
        const got = { name: (reference ? of(doc, 2) : '') || of(info, 1), number: (reference ? of(doc, 1) : '') || of(info, 0), link: (reference ? of(doc, 0) : '') || of(info, 3) };
        const said = [got.name, got.number, reference ? of(doc, 3) : '', of(info, 2)].join(' ');
        if (!DECLARATION.test(said) && !(number && got.number === number)) continue;
        if (!/^https?:\/\/\S+$/i.test(got.link)) got.link = '';
        if (!out.some((x) => x.name === got.name && x.number === got.number && x.link === got.link)) out.push(Object.assign(got, { fromType }));
      }
      return out;
    }
    /** What the element emits by the declaration: its own whole value, else the value per unit times what it has of the unit; null when it cannot be counted. @param {any} epd @param {Record<string, number|null>} amounts */
    function epdTotal(epd, amounts) {
      if (!epd) return null;
      if (epd.total !== null) return { value: epd.total, amount: null };
      const n = epd.unitId && amounts ? amounts[epd.unitId] : null;
      return epd.perUnit !== null && typeof n === 'number' ? { value: epd.perUnit * n, amount: n } : null;
    }
    /**
     * The steps that write a declaration into the model: the set on the element (or its type) and the document it is.
     * @param {{target: string|number, schema: string, massFactor?: number, values: {number?: string, link?: string, unit?: string, phase?: string, service?: number|null, gwp?: number|null}}} o
     *   `target` a GlobalId or STEP id; `massFactor` the file's mass unit in kilograms @returns {any[]}
     */
    function epdSteps(o) {
      const v = o.values; const steps = []; const unit = unitProperty(o.schema);
      const properties = [];
      if (v.number) properties.push({ name: 'FunctionalUnitReference', value: v.number });
      if (v.unit) properties.push({ name: unit, value: v.unit });
      if (v.phase) properties.push({ name: 'LifeCyclePhase', value: v.phase });
      if (typeof v.gwp === 'number') properties.push({ name: 'ClimateChangePerUnit', value: v.gwp / (o.massFactor || 1) });
      if (unit && properties.length) steps.push({ tool: 'set_properties', args: { ids: [o.target], pset: INDICATORS, properties } });
      if (v.number || v.link) steps.push({ tool: 'set_document', args: Object.assign({ ids: [o.target], name: 'EPD' }, v.number ? { identification: v.number } : {}, v.link ? { location: v.link } : {}) });
      return steps;
    }
    return { INDICATORS, VALUES, PHASES, UNITS, unitProperty, withParts, of, epdOf, phasesOf, epdDocuments, epdTotal, epdSteps };
  });
})();
