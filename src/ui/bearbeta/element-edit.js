// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ändra in the inspector (phase 3 a): the chosen element of an IFC model changed by steps of the change set, the card Ändringar (F191
 * a), as the modelling tools and the AI make them. Its name; a wall's thickness, height and type, a slab's thickness and type, a door's,
 * a window's or an opening's width, height, sill and offset along its wall, and a roof's pitch and overhang (edit_element, as
 * get_parameters reads them); its storey, and the material of an element without layers or profiles (assign); its status in IFC's
 * common set; a hazardous substance in Pset_Risk (RiskType and NatureOfRisk) on it or its type, where the templates offer the set, that
 * is in IFC 4.3 (F197 b); one property from IfcOpenShell's templates for its class or the model's own templates that apply to it
 * (define_pset_template, typed by their measures), or of a set of one's own (set_properties); a class of a
 * classification system, the model's or a new one, on its type first (set_classification, phase 3 b), and one of its classes taken off
 * it, or off its type when the type gives it (remove_classification, core 1.6.0). A class can be taken from a library, a model of
 * the workspace whose file has classes (data/class-library), with its system's facts and, when the person asks, the classes above it
 * (parents, core 1.7.0); a building's purpose from Boverket's catalogue of purposes (api/purposes, PLAN 25 step 9 L1), fetched when the
 * person chooses it. bSDD is a library too, with classes and properties of its dictionaries for the element, its type and its materials
 * (ui/bearbeta/class-bsdd, P-926, P-927). A class also goes on one of the element's materials by its name, and comes off it, through an
 * IfcExternalReferenceRelationship (materials, core 1.8.0; F501 a). A typed door's or window's lining and panels, the type's operation
 * or partitioning, its lining's depth and thickness and its panels' depth, change on the type and so on all its doors or windows
 * (edit_fill_type, core 1.12.0; PLAN 25.11). The site, the building, a storey and a space, chosen in the table under the view, take a name, properties
 * and classes but neither a storey nor a material (core 1.6.1). Layers come from a wall's or a slab's type and are shown, not
 * edited: another type gives other layers, and a new thickness asks whether it is for all of the type or this one (ui/bearbeta/type-thickness). Python starts when the person opens it, to read the measures, the types, the templates,
 * the storeys, the material and the classes. Byt klass gives a building element another IFC class in place (change_class, core
 * 1.30.0), found by Python's class search in the model's schema, with a PredefinedType of the new class's, an ObjectType for
 * USERDEFINED and, for a typed element, the choice to take it off its type; the step goes last, named by GlobalId.
 * Egenskaper and Mängder (B-194) follow buildingSMART's templates: the property and quantity sets of the element's class and
 * PredefinedType and of its type's, each on the element or the type as its TemplateType allows (a type-driven set the type may
 * override goes on the type unless the person chooses the element), typed by its measures with the unit the value is given in, and
 * the sets the element and its type have, with each property's definition as its tip, what the element's value overrides of the
 * type's, the template's properties the set lacks (saknas) and the sets to take off the element or its type (remove_psets); one
 * property off a set where the core has remove_properties. Every kind the templates have is given in fields that fit (core 1.48.0,
 * PLAN 19 d): a bounded value's bounds and set point, a list, a table's two lists and a reference to one of the model's materials or
 * entities, each filled from the value the set has now (Ändra on a property, or choosing it); an enumeration's several values as
 * toggles (Flera värden), and a complex property's properties each in the fields of its kind, written whole, also those of a set of
 * one's own by the kinds its values have (shapeOf); a predefined set (a door's lining) is shown to be read. Material och profiler
 * (PLAN 19 c) gives the element's materials' and profiles' sets by IfcOpenShell's templates for IfcMaterial and the profile's class,
 * written by the material's or the profile's name (set_properties materials or profiles).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/element-edit', ['ui/base', 'ui/basic', 'data/ifc-ops', 'data/class-library', 'ai/write-tools', 'ui/bearbeta/material-facts', 'ui/bearbeta/measure-fields', 'ui/bearbeta/array-fields', 'ui/bearbeta/face-colours', 'ui/bearbeta/batch-relations', 'ui/bearbeta/class-bsdd', 'ui/bearbeta/type-fills', 'ui/bearbeta/roof-ridge', 'ui/bearbeta/further-storeys', 'ui/thing-words', 'ui/bearbeta/type-thickness', 'ai/core-words'], (base, basic, ifcOps, library, writeTools, materialFacts, measureFields, arrayFields, faceColours, relations, classBsdd, typeFills, roofRidge, further, thingWords, typeThickness, coreWords) => {
    const { h, t, i18n, replace, breakable } = base;
    /** The measures edit_element changes per kind of element, as get_parameters reads them. */
    const MEASURES = { wall: ['thickness', 'height'], slab: ['thickness'], opening: ['width', 'height', 'diameter', 'sill', 'offset'], roof: ['pitch', 'overhang'], space: ['height'] };
    /** An opening's sizes: a round one's (core 1.87.0), and those of the others. */
    const ROUND = ['diameter']; const SIZES = ['width', 'height', 'diameter'];
    /** Measures that may be 0 (a sill, an offset, an overhang); the others are above it. */
    const ZERO = new Set(['sill', 'offset', 'overhang']);
    /** Classes whose IsExternal the core sets from the topology when a change set touches them: not offered here, as the AI is told. */
    const TOPOLOGY = /^Ifc(Wall|WallStandardCase|Door|Window|Roof|CurtainWall)$/;
    /** The project and the spatial structure, which assign neither puts in a storey nor gives a material (core 1.6.1). */
    const SPATIAL = /^Ifc(Project|ProjectLibrary|Site|Building|BuildingStorey|Space|SpatialZone|ExternalSpatialElement|Facility|FacilityPart|FacilityPartCommon|Bridge|BridgePart|Road|RoadPart|Railway|RailwayPart|MarineFacility|MarinePart)$/i;
    /** The choice of a set of one's own among the templates. */
    const OWN = '*own';
    /** A base quantity set's quantities the geometry gives (F624 a): measured on it, never written by hand. */
    const GEOMETRIC = /^Q_(LENGTH|AREA|VOLUME)$/;
    /** A base quantity set by its name: buildingSMART's Qto_...BaseQuantities. */
    const BASE_SET = /^Qto_.*BaseQuantities$/i;
    /** Egen mängd's kinds (set_quantities) and the unit each is given in. */
    const OWN_QTO_KINDS = /** @type {Array<[string, string|null]>} */ ([['length', 'm'], ['area', 'm²'], ['volume', 'm³'], ['count', null], ['weight', 'kg'], ['time', 's'], ['number', null]]);
    /** The choice of a new classification system among the model's. */
    const NEW_SYSTEM = '*new';
    /** The prefix of a material's choice, by its index, among Klassa's targets and the classes to take off. */
    const MATERIAL = 'm';
    /** The prefix of a profile's choice (core 1.22.0), as MATERIAL's. */
    const PROFILE = 'p';
    /** The statuses the app names in words (the modelling tools' Egenskaper); a template's others are shown as IFC writes them. */
    const STATUSES = ['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY', 'OTHER', 'NOTKNOWN', 'UNSET'];
    /** Pset_Risk's RiskType values for a substance in the material (IFC 4.3), offered as Farligt ämne where the template has them (F197 b). */
    const SUBSTANCES = ['ASBESTOSEFFECTS', 'LEADEFFECTS', 'CHEMICALEFFECTS', 'HAZARDOUSDUST', 'SILICADUST', 'MATERIALEFFECTS'];
    /** A measure as the file has it, with the language's own decimal mark; anything else as it is. */
    const measureShown = (v) => { const x = v === undefined || v === null ? '' : String(v); return /^-?\d+\.\d+$/.test(x) ? i18n.formatNumber(Number(x), { useGrouping: false, maximumFractionDigits: 6 }) : x; };
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/[\s  ]/g, '').replace(',', '.'); return x && /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(x) ? Number(x) : NaN; };
    const near = (a, b) => Math.abs(Number(a) - Number(b)) < 1e-9;
    /** Karm och bågar: the type's lining and panels in metres, as edit_fill_type takes them. */
    const FILL_MEASURES = ['lining_depth', 'lining_thickness', 'frame_depth'];
    /** Byt klass: the wait after the last key before Python searches, and the most hits asked for. */
    const SEARCH_DELAY = 350;
    const SEARCH_HITS = 20;
    /** The kinds of a property that is not a single value, named beside its value in the sets (core 1.48.0, PLAN 19 d). */
    const KINDS = ['bounded', 'list', 'table', 'reference', 'complex'];
    /** A bounded value's fields, in order (core 1.48.0, PLAN 19 d). */
    const BOUNDS = ['lower', 'upper', 'set_point'];
    /** The classes a reference names by a material's name ({material}); others by the entity's STEP id ({reference}). */
    const MATERIAL_REF = /^Ifc(Material|MaterialDefinition)$/;
    const textOf = (v) => (v === null || v === undefined ? '' : String(v));
    /** A list typed in one field: split at semicolons (or new lines) when it has them, else at commas, so that 0,5; 1,2 keeps its decimal commas; one number with a decimal comma is one value. */
    const splitList = (raw, item = '') => { const x = textOf(raw); return (/[;\n]/.test(x) ? x.split(/[;\n]/) : /^(number|any)$/.test(item) && /^\s*[-+]?\d*,\d+(e[-+]?\d+)?\s*$/i.test(x) ? [x] : x.split(',')).map((v) => v.trim()).filter(Boolean); };
    /** The values of a list in one field, which splitList takes apart again: one value with a comma in it ends in a semicolon. */
    const joinList = (list) => { const out = (list || []).map(textOf); return out.length === 1 && out[0].includes(',') ? out[0] + ';' : out.join('; '); };
    /** Whether a row's value is empty: a text, an enumeration's values chosen, or every field of a bounded value, a table or a complex property. */
    const blank = (v) => (Array.isArray(v) ? !v.length : v && typeof v === 'object' ? Object.values(v).every(blank) : !textOf(v).trim());
    /** One value of a list or a table as its kind takes it; undefined when it is not of the kind. */
    const itemOf = (kind, raw) => {
      if (kind === 'number') { const n = numberOf(raw); return Number.isFinite(n) ? n : undefined; }
      if (kind === 'boolean') return /^(true|ja|yes)$/i.test(raw) ? true : /^(false|nej|no)$/i.test(raw) ? false : undefined;
      if (kind === 'any') { const n = numberOf(raw); return Number.isFinite(n) ? n : raw; }
      return raw;
    };
    /**
     * A row's value as set_properties takes it, by its template property's kind (p; null for a set of one's own: a number when it
     * reads as one, else a text), or the error to show: a single value, a bounded value {lower, upper, set_point}, a list {list}, a
     * table {defining, defined} and a reference {material} or {reference} (core 1.48.0, PLAN 19 d).
     * @param {any} p @param {any} v @param {string} field @returns {{value?: any, error?: string}}
     */
    function valueOf(p, v, field) {
      const raw = v && typeof v === 'object' ? '' : textOf(v).trim();
      if (!p || p.kind === 'any') return { value: Number.isFinite(numberOf(raw)) ? numberOf(raw) : raw };
      if (p.kind === 'boolean') return { value: raw === 'true' };
      if (p.kind === 'enum' && Array.isArray(v)) {
        // Several values of an enumeration (IfcPropertyEnumeratedValue, PLAN 19 d): as a list, in the template's order; one as itself.
        const chosen = (p.values || []).filter((x) => v.includes(x));
        if (!chosen.length || chosen.length !== new Set(v).size) return { error: t('element.edit.err.enum', { field }) };
        return { value: chosen.length === 1 ? chosen[0] : chosen };
      }
      if (p.kind === 'complex') {
        // A complex property (IfcComplexProperty, PLAN 19 d): written whole as {properties}, one level deep, each of its own kind.
        const o = v && typeof v === 'object' && !Array.isArray(v) ? v : {}; const out = {};
        for (const q of p.properties || []) {
          if (blank(o[q.name])) continue;
          const got = valueOf(q, o[q.name], `${field}.${q.name}`);
          if (got.error) return got;
          out[q.name] = got.value;
        }
        return Object.keys(out).length ? { value: { properties: out } } : { error: t('element.edit.err.complex', { field }) };
      }
      if (p.kind === 'number') { const n = numberOf(raw); return Number.isFinite(n) ? { value: n } : { error: t('element.edit.err.number', { field }) }; }
      if (p.kind === 'bounded') {
        const o = v && typeof v === 'object' ? v : {}; const out = {};
        for (const k of BOUNDS) {
          const x = textOf(o[k]).trim();
          if (!x) continue;
          const n = p.item === 'text' ? x : numberOf(x);
          if (p.item !== 'text' && !Number.isFinite(n)) return { error: t('element.edit.err.bounded', { field }) };
          out[k] = n;
        }
        if (!Object.keys(out).length || (p.item !== 'text' && 'lower' in out && 'upper' in out && out.lower > out.upper)) return { error: t(p.item === 'text' ? 'element.edit.err.bounded.text' : 'element.edit.err.bounded', { field }) };
        return { value: out };
      }
      if (p.kind === 'pair') { const x = splitList(raw, 'number').map(numberOf); return x.length === 2 && x.every(Number.isFinite) ? { value: x } : { error: t('element.edit.err.pair', { field }) }; }
      if (p.kind === 'list') {
        const items = splitList(raw, p.item).map((x) => itemOf(p.item, x));
        return items.length && !items.includes(undefined) ? { value: { list: items } } : { error: t('element.edit.err.list', { field }) };
      }
      if (p.kind === 'table') {
        const o = v && typeof v === 'object' ? v : {};
        const a = splitList(o.defining, p.item).map((x) => itemOf(p.item, x)); const b = splitList(o.defined, p.item2).map((x) => itemOf(p.item2, x));
        if (!a.length || a.length !== b.length || a.includes(undefined) || b.includes(undefined) || new Set(a.map(String)).size !== a.length) return { error: t('element.edit.err.table', { field }) };
        return { value: { defining: a, defined: b } };
      }
      if (p.kind === 'reference') return MATERIAL_REF.test(textOf(p.measure)) ? { value: { material: raw } } : /^\d+$/.test(raw) ? { value: { reference: Number(raw) } } : { error: t('element.edit.err.reference', { field }) };
      return { value: raw };
    }
    /**
     * A value as set_properties takes it (raw, as the core's read_properties gives it) in the fields of its template property's kind
     * (p), to change it: the texts of a bounded value's or a table's fields, a list's values joined by semicolons, a reference's
     * material or STEP id, an enumeration's several values as a list of them, a complex property's fields by its properties, else the
     * value as a text. @param {any} p @param {any} raw @returns {any}
     */
    function inputOf(p, raw) {
      const kind = p ? p.kind : '';
      const isObject = !!raw && typeof raw === 'object' && !Array.isArray(raw);
      if (kind === 'enum' && Array.isArray(raw)) return raw.length > 1 ? raw.map(textOf) : textOf(raw[0]);
      if (kind === 'complex') {
        const inner = isObject && raw.properties && typeof raw.properties === 'object' ? raw.properties : {};
        return Object.fromEntries((p.properties || []).map((q) => [q.name, inputOf(q, inner[q.name])]));
      }
      if (kind === 'bounded') return isObject ? Object.fromEntries(BOUNDS.map((k) => [k, textOf(raw[k])])) : '';
      if (kind === 'pair') return Array.isArray(raw) ? joinList(raw) : '';
      if (kind === 'list') return isObject && Array.isArray(raw.list) ? joinList(raw.list) : '';
      if (kind === 'table') return isObject ? { defining: joinList(raw.defining), defined: joinList(raw.defined) } : '';
      if (kind === 'reference') return isObject ? textOf(raw.material !== undefined ? raw.material : raw.reference) : '';
      if (Array.isArray(raw)) return textOf(raw[0]);
      return isObject ? '' : textOf(raw);
    }
    /** A value as the person reads it: yes or no, a number in their format, else as it is, with its unit. */
    const shownValue = (v, unit) => (v === true ? t('common.yes') : v === false ? t('common.no') : v === null || v === undefined ? '–' : typeof v === 'number' ? i18n.formatNumber(v) + (unit ? ' ' + unit : '') : String(v));
    /** A value of a set as it is listed: three decimals, and three figures of one under 1 (G313); the tip has it whole. @param {any} v @param {string} [unit] */
    const roundValue = (v, unit) => (typeof v === 'number' && !Number.isInteger(v) ? i18n.formatNumber(v, Math.abs(v) >= 1 ? { maximumFractionDigits: 3 } : { maximumSignificantDigits: 3 }) + (unit ? ' ' + unit : '') : shownValue(v, unit));
    /** A value as set_properties takes it, as the person reads it: a single value, a list, a table, a reference or a bounded value. */
    const valueText = (v) => {
      if (!v || typeof v !== 'object') return shownValue(v);
      if (Array.isArray(v)) return v.map((x) => shownValue(x)).join(', ');
      if ('list' in v) return '[' + v.list.map((x) => shownValue(x)).join('; ') + ']';
      if ('defining' in v) return v.defining.map((x, i) => `${shownValue(x)} → ${shownValue(v.defined[i])}`).join('; ');
      if ('material' in v) return String(v.material);
      if ('reference' in v) return '#' + v.reference;
      if ('properties' in v) return '{' + Object.entries(v.properties).map(([k, x]) => `${k} ${valueText(x)}`).join(', ') + '}';
      return `${'lower' in v ? shownValue(v.lower) : '…'}–${'upper' in v ? shownValue(v.upper) : '…'}` + ('set_point' in v ? ` (${shownValue(v.set_point)})` : '');
    };

    /**
     * The fields of a value of a set of one's own without a template, by the value it has now (raw, as set_properties takes it), so
     * that Ändra changes it in its kind (PLAN 19 d): a list, a bounded value, a table, a reference, a complex property (one level
     * deep, by the properties it has) or a single value (any: a number when it reads as one, else a text; or yes or no); null for
     * what no field gives (an enumeration or a complex number, which need a template). @param {any} raw @param {number} [depth] @returns {any}
     */
    function shapeOf(raw, depth = 0) {
      if (raw === null || raw === undefined || Array.isArray(raw)) return null;
      if (typeof raw === 'boolean') return { kind: 'boolean' };
      if (typeof raw !== 'object') return { kind: 'any' };
      if ('list' in raw) return { kind: 'list', item: 'any' };
      if (BOUNDS.some((k) => k in raw)) return { kind: 'bounded', item: BOUNDS.some((k) => typeof raw[k] === 'string') ? 'text' : 'number' };
      if ('defining' in raw) return { kind: 'table', item: 'any', item2: 'any' };
      if ('material' in raw) return { kind: 'reference', measure: 'IfcMaterial' };
      if ('reference' in raw) return { kind: 'reference', measure: textOf(raw.ifc_class) };
      if (depth || !raw.properties || typeof raw.properties !== 'object') return null;
      const inner = Object.entries(raw.properties).map(([name, x]) => { const q = shapeOf(x, 1); return q ? Object.assign({ name }, q) : null; });
      return inner.length && inner.every(Boolean) ? { kind: 'complex', properties: inner } : null;
    }

    /**
     * @param {{datasetId: string, element: {id: number, typ: string, namn?: string|null, guid?: string|null}, add: (name: string, args: any) => any, onDone: (added: number) => void}} options
     *   add: a step into the change set, the write tools' result ({error} when refused); onDone: closed, with the steps added
     * @returns {{el: HTMLElement, id: number, state: any, apply: () => Promise<number>, destroy: () => void}}
     */
    function create(options) {
      const e = options.element;
      const s = { loading: true, ridge: /** @type {number|null} */ (null), front: /** @type {any[]} */ ([]), fronting: false, error: '', thickFor: /** @type {''|'type'|'own'} */ (''), thick: /** @type {any} */ (null), refers: relations.start(), further: /** @type {any} */ (null), parameters: null, types: [], templates: [], qtoTemplates: [], sets: [], computedQto: null, storeys: [], storeyNow: null, materialNow: null, values: { name: e.namn || '' }, type: '', status: '', hazard: '', hazardText: '', hazardOn: 'element', propsOn: 'element', storey: '', material: '', category: '', pset: '', prop: '', value: '', ownPset: '', ownProp: '', ownShape: /** @type {{pset: string, prop: string, p: any}|null} */ (null), more: /** @type {Array<{pset: string, name: string, value: any}>} */ ([]), classes: [], materialClasses: { materials: [], classes: [] }, profileClasses: { profiles: [], classes: [] }, systems: [], typed: null, clsOn: 'type', clsSystem: NEW_SYSTEM, clsText: '', clsSystemText: '', clsNew: '', clsCode: '', clsName: '', clsRemove: '', libs: [], lib: '', libTree: null, libLoading: false, libQuery: '', libPick: '', libFacts: null, clsParents: false, fill: null, fillValues: {}, adding: false, gone: false,
        reclass: { now: { predefined: null, objectType: null }, query: '', hits: [], searching: false, searchError: '', to: '', values: null, predefined: '', objectType: '', detach: false },
        // Mängder's row being filled in, as the properties' (pset, prop, value, propsOn); the sets and properties to take off (B-194).
        qto: { pset: '', prop: '', value: '', on: 'element' },
        // Egen mängd (F624 a): a quantity of a method of the person's own in a set of its own, those added, and the base quantities measured anew.
        // Material och profiler (PLAN 19 c): the row of a material's or a profile's set (target: MATERIAL or PROFILE and its index), those
        // added, the sets and templates Python read, and what a reference property may name (PLAN 19 d).
        res: { target: '', pset: '', prop: '', value: /** @type {any} */ ('') }, resMore: /** @type {Array<{target: string, kind: string, name: string, pset: string, prop: string, value: any}>} */ ([]), resOpen: false, resDrop: /** @type {Array<{code: string, pset: string, prop?: string}>} */ ([]),
        resources: { materialTemplates: [], profileTemplates: [], materials: [], profiles: [] }, references: /** @type {Object<string, Array<{id: number, name: string}>>} */ ({}), modelMaterials: /** @type {string[]} */ ([]),
        ownQto: { qto: '', method: '', name: '', kind: 'area', value: '' }, ownQtoMore: /** @type {Array<{qto: string, method: string, name: string, kind: string, value: number}>} */ ([]), measureBase: false, drop: /** @type {Array<{pset: string, on: string, prop?: string}>} */ ([]), openSets: /** @type {Set<string>} */ (new Set()) };
      const el = h('div', { class: 'dm-card dm-stack-sm dm-field-rows', 'data-element-edit': String(e.id) });
      // An opening in a slab has corners and a depth instead of a width and a place along a wall (ui/bearbeta/measure-fields).
      const kind = () => (s.parameters && MEASURES[s.parameters.kind] && !s.parameters.slab ? s.parameters.kind : '');
      /** The measures shown as before: a roof whose sides differ has no one pitch. */
      const measures = () => (MEASURES[kind()] || []).filter((key) => (key !== 'pitch' || !Array.isArray(s.parameters.pitches)) && (s.parameters.kind !== 'opening' || ROUND.includes(key) !== !(s.parameters.diameter > 0) || !SIZES.includes(key)));
      /** The measures of core 1.57.0, once the element is read. */ let formFields = null; /** The row an assembly holds (P-721), likewise. */ let rowFields = /** @type {any} */ (null);
      /** Ytornas färger (core 1.61.0), likewise. */ let faceForm = /** @type {any} */ (null);
      /**
       * Where a template's set may go (B-194): its targets by its TemplateType, element (the object chosen) and type, the type only
       * when the element has one; a template without targets (the model's own of an older wheel) on either.
       * @param {any} tpl @returns {string[]}
       */
      const targetsOf = (tpl) => (tpl && Array.isArray(tpl.targets) && tpl.targets.length ? tpl.targets : ['element', 'type']).filter((x) => x === 'element' || (x === 'type' && !!s.typed));
      const onElement = (tpl) => targetsOf(tpl).includes('element');
      /** The target of a set chosen: the one its template allows, else the type for a set the type drives and the element may override, else the element. */
      const defaultOn = (tpl) => { const on = targetsOf(tpl); if (on.length === 1) return on[0]; return on.includes('type') && /TYPEDRIVENOVERRIDE$/.test(String((tpl && tpl.template_type) || '')) ? 'type' : 'element'; };
      /** A target chosen, or the template's own where it does not allow that one. */
      const onFor = (tpl, on) => (targetsOf(tpl).includes(on) ? on : defaultOn(tpl));
      /** The common set of the class with Status, whose values come from its template; on the element. */
      const common = () => s.templates.find((x) => onElement(x) && /Common$/.test(x.name) && x.properties.some((p) => p.name === 'Status' && p.kind === 'enum')) || null;
      /** A property set template (qto: a quantity set template) by its name. */
      const templateOf = (qto, name) => (qto ? s.qtoTemplates : s.templates).find((x) => x.name === name) || null;
      /** Pset_Risk where the templates offer it for the class with RiskType as a choice (IFC 4.3, not IFC4), and its substances. */
      const risk = () => s.templates.find((x) => x.name === 'Pset_Risk' && targetsOf(x).length && x.properties.some((p) => p.name === 'RiskType' && p.kind === 'enum')) || null;
      const substances = (r) => { const p = r ? r.properties.find((x) => x.name === 'RiskType') : null; return p ? SUBSTANCES.filter((v) => (p.values || []).includes(v)) : []; };
      /** Whether the material is one IfcMaterial or none, which assign may set; layers, profiles and lists are left to the type. */
      const spatial = SPATIAL.test(String(e.typ || ''));
      const materialFree = () => !spatial && (!s.materialNow || s.materialNow.kind === 'material');
      /** Whether change_class takes the element: a building element, neither the spatial structure, a type nor a feature. */
      const reclassable = () => !spatial && !writeTools.NOT_ELEMENTS.test(String(e.typ || ''));
      /** The template's properties offered: not Status of the common set (it has its own field), nor IsExternal where the topology sets it. */
      const offered = (tpl) => (tpl ? tpl.properties.filter((p) => !(p.name === 'Status' && tpl === common()) && !(p.name === 'IsExternal' && TOPOLOGY.test(e.typ))) : []);
      /**
       * A quantity set template's quantities offered: not those the core computes for the element itself (computedQto), which it
       * writes over, nor a base quantity set's lengths, areas and volumes, which are measured on the geometry (F624 a).
       */
      const offeredQto = (tpl) => {
        const c = s.computedQto;
        return tpl ? tpl.properties.filter((p) => !(c && c.set === tpl.name && (c.quantities || []).includes(p.name)) && !(BASE_SET.test(tpl.name) && GEOMETRIC.test(String(p.measure || '')))) : [];
      };
      /** Whether the core measures base quantities (compute_quantities) and writes quantities of one's own method (set_quantities). */
      const canMeasure = () => typeof writeTools.has === 'function' && writeTools.has('compute_quantities') && (!spatial || /^IfcSpace$/i.test(String(e.typ || '')));
      const canOwnQto = () => typeof writeTools.has === 'function' && writeTools.has('set_quantities');
      const offeredOf = (qto, tpl) => (qto ? offeredQto(tpl) : offered(tpl));
      /** The row being filled in: the properties' (the state's own fields, as before) or the quantities' (s.qto). */
      const rowOf = (qto) => (qto ? Object.assign({ ownPset: '', ownProp: '' }, s.qto) : { pset: s.pset, prop: s.prop, value: s.value, ownPset: s.ownPset, ownProp: s.ownProp, on: s.propsOn });
      const setRow = (qto, key, v) => { if (qto) s.qto[key] = v; else s[key === 'on' ? 'propsOn' : key] = v; };
      /** Whether the core takes one property off a set (remove_properties), which the write tools' catalogue says. */
      /** The fields of the property of one's own set chosen by Ändra (shapeOf), while the row names that set and property. */
      const ownShapeOf = (r) => (s.ownShape && s.ownShape.pset === String(r.ownPset || '').trim() && s.ownShape.prop === String(r.ownProp || '').trim() ? s.ownShape.p : null);
      const propsRemovable = () => typeof writeTools.has === 'function' && writeTools.has('remove_properties');
      /** Whether the catalogue's operation takes materials (core 1.50.0: remove_psets and remove_properties on materials and profiles). */
      const onResources = (tool) => { const x = (writeTools.TOOLS || []).find((y) => y && y.name === tool); return !!(x && x.parameters && x.parameters.properties && x.parameters.properties.materials); };
      /** Whether a material's or a profile's set (or one of its properties) is to be taken off. */
      const resDropped = (code, pset, prop) => s.resDrop.some((d) => d.code === code && d.pset === pset && (prop === undefined ? !d.prop : d.prop === prop || !d.prop));
      /** Ta bort on a material's or a profile's set or property: marked, or kept again. */
      function toggleResDrop(code, pset, prop) {
        const at = s.resDrop.findIndex((d) => d.code === code && d.pset === pset && (d.prop || '') === (prop || ''));
        if (at >= 0) s.resDrop.splice(at, 1);
        else {
          if (!prop) s.resDrop = s.resDrop.filter((d) => !(d.code === code && d.pset === pset));
          s.resDrop.push(prop ? { code, pset, prop } : { code, pset });
        }
        s.resOpen = true;
        render();
      }
      /** Materialets fakta (P-563). */
      const factsOf = materialFacts.create({ materials: () => s.resources.materials, render: () => render() });
      /** The materials' and the profiles' choices (PLAN 19 c): MATERIAL or PROFILE and the index. */
      const resourceCodes = () => s.resources.materials.map((_m, i) => MATERIAL + i).concat(s.resources.profiles.map((_p, i) => PROFILE + i));
      /** A material or a profile by its choice: its kind, name, templates and sets; null for none. @returns {{kind: string, name: string, templates: any[], sets: any[]}|null} */
      const resourceOf = (code) => {
        const c = String(code || ''); const r = s.resources; const at = Number(c.slice(1));
        const x = c.startsWith(MATERIAL) ? r.materials[at] : c.startsWith(PROFILE) ? r.profiles[at] : null;
        if (!x) return null;
        return { kind: c.startsWith(MATERIAL) ? 'material' : 'profile', name: String(x.name), templates: c.startsWith(MATERIAL) ? r.materialTemplates : r.profileTemplates, sets: Array.isArray(x.sets) ? x.sets : [] };
      };
      /** A material's or a profile's template property by its set and name. */
      const resourceProp = (res, pset, prop) => { const tpl = res ? res.templates.find((x) => x.name === pset) : null; return tpl ? tpl.properties.find((x) => x.name === prop) || null : null; };
      /** The value a material's or a profile's property has now, in the fields of its kind; empty where its set lacks it. */
      const resourceCurrent = (res, pset, prop) => {
        const set = res ? res.sets.find((x) => x.name === pset) : null; const p = set ? (set.properties || []).find((x) => x.name === prop) : null;
        return p ? inputOf(resourceProp(res, pset, prop), p.raw !== undefined ? p.raw : p.value) : '';
      };

      /** What a set of the element or its type has of a property, as class-bsdd asks it. */
      const heldOn = (sets, id) => (set, name) => { const x = sets().find((y) => !y.qto && y.name === set); const p = x && (x.properties || []).find((y) => y.name === name); return p && p.value !== null && p.value !== undefined && p.value !== '' ? [{ id, value: shownValue(p.value, p.unit) }] : []; };
      /** bSDD's classes and properties for the element, its type and its materials and profiles (P-926, P-927). */
      const fromBsdd = classBsdd.create({ datasetId: options.datasetId, classTarget: () => (s.typed || s.clsOn !== 'type' ? s.clsOn : 'element'), targets: () => {
        const of = (on, id, cls, predefined) => ({ cls, predefined, target: { ids: [id] }, templates: s.templates.filter((x) => targetsOf(x).includes(on)), blocked: (_set, name) => name === 'IsExternal' && TOPOLOGY.test(e.typ), current: heldOn(() => s.sets.filter((x) => x.on === on), id) });
        const held = (name, list) => heldOn(() => ((list.find((x) => String(x.name) === name) || {}).sets || []), null);
        return (s.typed ? [{ value: 'type', label: t('element.edit.class.on.type', { name: s.typed.name || s.typed.ifc_class }), groups: [of('type', s.typed.id, s.typed.ifc_class, '')], classes: s.classes.filter((c) => c.from_type) }] : [])
          .concat([{ value: 'element', label: t('element.edit.class.on.element'), groups: [of('element', e.id, String(e.typ || ''), String(s.reclass.now.predefined || ''))], classes: s.classes }],
            s.materialClasses.materials.map((m, i) => ({ value: MATERIAL + i, label: t('element.edit.class.on.material', { name: m }), classes: s.materialClasses.classes.filter((c) => c.material === m), groups: [{ cls: 'IfcMaterial', target: { materials: [m] }, templates: s.resources.materialTemplates, current: held(m, s.resources.materials) }] })),
            s.profileClasses.profiles.map((p, i) => ({ value: PROFILE + i, label: t('element.edit.class.on.profile', { name: p }), classes: s.profileClasses.classes.filter((c) => c.profile === p), groups: [{ cls: 'IfcProfileDef', target: { profiles: [p] }, templates: s.resources.profileTemplates, current: held(p, s.resources.profiles) }] })));
      } });

      async function load() {
        try {
          const got = await ifcOps.editInfoOf(options.datasetId, e.id);
          if (s.gone) return;
          s.parameters = got.parameters; s.types = got.types; s.templates = got.templates;
          s.qtoTemplates = Array.isArray(got.qtoTemplates) ? got.qtoTemplates : []; s.sets = Array.isArray(got.sets) ? got.sets : []; s.computedQto = got.computedQto || null;
          const ownSet = s.sets.find((x) => x.qto && x.on === 'element' && !x.base && x.method);
          if (ownSet) { s.ownQto.qto = ownSet.name; s.ownQto.method = ownSet.method; }
          const rs = got.resourceSets || {}; const list = (x) => (Array.isArray(x) ? x : []);
          s.resources = { materialTemplates: list(rs.materialTemplates), profileTemplates: list(rs.profileTemplates), materials: list(rs.materials), profiles: list(rs.profiles) };
          s.references = got.references || {}; s.modelMaterials = Array.isArray(got.modelMaterials) ? got.modelMaterials : [];
          s.res.target = resourceCodes()[0] || '';
          s.storeys = Array.isArray(got.storeys) ? got.storeys : []; s.storeyNow = got.storey || null; s.materialNow = got.material || null; s.further = further.start(got.further);
          if (materialFree() && s.materialNow) { s.material = String(s.materialNow.name || ''); s.category = String(s.materialNow.category || ''); }
          s.classes = Array.isArray(got.classes) ? got.classes : []; if (got.materialClasses) s.materialClasses = got.materialClasses; if (got.profileClasses) s.profileClasses = got.profileClasses;
          s.systems = Array.isArray(got.systems) ? got.systems : []; s.typed = got.typed || null; s.layered = got.layered && got.layered.thickness > 0 ? got.layered : null;
          s.fill = s.typed && got.fill && (got.fill.kind === 'door' || got.fill.kind === 'window') ? got.fill : null;
          if (s.fill) for (const key of FILL_MEASURES) if (Number.isFinite(Number(s.fill[key]))) s.fillValues[key] = String(s.fill[key]);
          if (s.fill && s.fill.kind === 'door') for (const key of typeFills.EXTRAS.flat()) if (typeof s.fill[key] === 'number') s.fillValues[key] = String(s.fill[key]);
          s.reclass.now = { predefined: got.predefined || null, objectType: got.objectType || null };
          // Beskrivning and Tag (set_attributes): Tag only where IFC has it, on elements.
          s.attrsNow = { description: got.description || '', tag: got.tag || '', long_name: got.long_name || '' }; s.taggable = !!got.taggable; s.longNamed = !!got.has_long_name;
          s.values.description = s.attrsNow.description; s.values.tag = s.attrsNow.tag; s.values.long_name = s.attrsNow.long_name;
          if (s.systems.length) s.clsSystem = '0';
          if (!s.typed) s.clsOn = 'element';
          if (s.parameters && s.parameters.name) s.values.name = s.parameters.name;
          formFields = s.parameters ? measureFields.create({ parameters: s.parameters, render: () => render() }) : null;
          rowFields = got.array ? arrayFields.create({ id: e.id, array: got.array }) : null;
          faceForm = got.faces ? faceColours.create({ datasetId: options.datasetId, id: e.id, guid: e.guid || null, facts: got.faces, view: options.view || (() => null), add: options.add, ops: options.ops, locked: options.locked }) : null;
          for (const key of measures()) if (Number.isFinite(Number(s.parameters[key]))) s.values[key] = String(s.parameters[key]);
          s.ridge = kind() === 'roof' ? roofRidge.ridgeOf(s.parameters) : null; if (s.ridge !== null) s.values.ridge = String(s.ridge);
          try { s.libs = await library.libraries(options.datasetId, { purposes: /^IfcBuilding$/i.test(String(e.typ || '')), bsdd: true }); } catch (_err) { s.libs = []; }
        } catch (err) { s.error = String((err && err.message) || err); }
        s.loading = false;
        render(); if (options.onReady && !s.gone) options.onReady();
        if (!s.gone && options.whole && s.parameters && s.parameters.note) {
          const got = await Promise.resolve().then(() => options.whole()).catch(() => null); const m = got && /^Ifc(Stair|Roof)$/i.exec(got.cls);
          if (m && !s.gone) { s.whole = { name: t('element.edit.whole.' + m[1].toLowerCase()), open: got.open }; render(); }
        }
      }

      /**
       * The property (qto: the quantity) of the row being filled in (a set, a property and a value, typed by the template's measure,
       * or a number or a text in a set of one's own), with where it goes (on, as the template allows): null when the row is empty, an
       * error when it is half filled, the number is none, or a quantity is below zero or a count not whole.
       * @param {boolean} [qto] @returns {{row: {pset: string, name: string, value: any, on: string, qto: boolean}|null, error?: string}}
       */
      function propertyOf(qto) {
        const r = rowOf(!!qto);
        const own = !qto && r.pset === OWN;
        const pset = own ? r.ownPset.trim() : r.pset;
        const prop = own ? r.ownProp.trim() : r.prop;
        const empty = blank(r.value);
        if (!pset && !prop && empty) return { row: null };
        if (!pset || !prop || empty) return { row: null, error: t('element.edit.err.property') };
        const tpl = own ? null : templateOf(!!qto, pset);
        const p = own ? ownShapeOf(r) : tpl ? offeredOf(!!qto, tpl).find((x) => x.name === prop) || null : null;
        if (own && !p && r.value && typeof r.value === 'object') return { row: null, error: t('element.edit.err.property') };
        const got = valueOf(p, r.value, prop);
        if (got.error) return { row: null, error: got.error };
        const value = got.value;
        if (p && p.quantity && (value < 0 || (p.measure === 'Q_COUNT' && !Number.isInteger(value)))) return { row: null, error: t('element.edit.err.quantity', { field: prop }) };
        return { row: { pset, name: prop, value, on: onFor(tpl, r.on), qto: !!qto } };
      }
      /** Lägg till: the row filled in goes to the list of properties (quantities) to set, and the row is empty for the next (#10). */
      function addProperty(qto) {
        const got = propertyOf(qto);
        if (got.error || !got.row) { s.error = got.error || t('element.edit.err.property'); render(); return; }
        s.more.push(got.row); s.error = '';
        if (qto) { s.qto.prop = ''; s.qto.value = ''; } else { s.prop = ''; s.value = ''; s.ownProp = ''; }
        render();
      }
      /** Whether a set (or one of its properties) of the element or its type is to be taken off. */
      const dropped = (on, pset, prop) => s.drop.some((d) => d.on === on && d.pset === pset && (prop === undefined ? !d.prop : d.prop === prop || !d.prop));
      /** Ta bort: a set (or one property of it) marked to be taken off, or kept again. */
      function toggleDrop(on, pset, prop) {
        const at = s.drop.findIndex((d) => d.on === on && d.pset === pset && (d.prop || '') === (prop || ''));
        if (at >= 0) s.drop.splice(at, 1);
        else {
          if (!prop) s.drop = s.drop.filter((d) => !(d.on === on && d.pset === pset));
          s.drop.push(prop ? { pset, on, prop } : { pset, on });
        }
        render();
      }
      /** A property the set lacks (saknas), chosen into the row being filled in, on the element or the type that has the set. */
      function fillFrom(qto, set, name) {
        const tpl = templateOf(qto, set.name);
        setRow(qto, 'pset', set.name); setRow(qto, 'prop', name); setRow(qto, 'value', '');
        setRow(qto, 'on', onFor(tpl, set.on));
        render();
      }
      /**
       * The row of a material's or a profile's set being filled in (PLAN 19 c): null when it is empty, an error when it is half filled
       * or its value is not of the template's kind. @returns {{row: {target: string, kind: string, name: string, pset: string, prop: string, value: any}|null, error?: string}}
       */
      function resourceRowOf() {
        const r = s.res; const res = resourceOf(r.target);
        if (!r.pset && !r.prop && blank(r.value)) return { row: null };
        const p = resourceProp(res, r.pset, r.prop);
        if (!res || !p || blank(r.value)) return { row: null, error: t('element.edit.err.property') };
        const got = valueOf(p, r.value, r.prop);
        if (got.error) return { row: null, error: got.error };
        return { row: { target: r.target, kind: res.kind, name: res.name, pset: r.pset, prop: r.prop, value: got.value } };
      }
      /** Lägg till for a material's or a profile's property: into the list, the row emptied for the next (its set kept). */
      function addResource() {
        const got = resourceRowOf();
        if (got.error || !got.row) { s.error = got.error || t('element.edit.err.property'); render(); return; }
        s.resMore.push(got.row); s.res.prop = ''; s.res.value = ''; s.error = '';
        render();
      }
      /**
       * The value a property (qto: a quantity) of a set of the element (on: element) or its type (type) has now, in the fields of its
       * template's kind, to change it; empty where the set lacks it (PLAN 19 d).
       */
      function currentInput(qto, pset, prop, on) {
        const set = s.sets.find((x) => !!x.qto === !!qto && x.name === pset && x.on === on && !x.predefined);
        const p = set ? (set.properties || []).find((x) => x.name === prop) : null;
        if (!p) return '';
        const tp = offeredOf(qto, templateOf(qto, pset)).find((x) => x.name === prop) || null;
        return inputOf(tp, p.raw !== undefined ? p.raw : p.value);
      }
      /** Ändra on a property of a set it has: the property and its value now into the row below, on the element or the type that has it. */
      function editFrom(qto, set, p) {
        const tpl = templateOf(qto, set.name);
        if (tpl) { setRow(qto, 'pset', set.name); setRow(qto, 'prop', p.name); setRow(qto, 'on', onFor(tpl, set.on)); setRow(qto, 'value', currentInput(qto, set.name, p.name, set.on)); }
        else {
          // A set of one's own: a property that is not a single value in the fields of the kind it has now (shapeOf).
          const raw = p.raw !== undefined ? p.raw : p.value; const shape = p.simple ? null : shapeOf(raw);
          s.pset = OWN; s.ownPset = set.name; s.ownProp = p.name; s.propsOn = set.on;
          s.ownShape = shape ? { pset: set.name, prop: p.name, p: Object.assign({ name: p.name }, shape) } : null;
          s.value = inputOf(shape, raw);
        }
        render();
      }
      /** The steps of what was given, in order; an error names the field. @returns {{steps: Array<{tool: string, args: any}>, error?: string}} */
      /**
       * Egen mängd's row being filled in (F624 a): nothing while its name and value are empty; else a set of one's own (not Qto_ or
       * Pset_, buildingSMART's), a method (not BaseQuantities, the base quantities'), a name and a quantity of zero or more (a count whole).
       * @returns {{row: {qto: string, method: string, name: string, kind: string, value: number}|null, error?: string}}
       */
      function ownQtoOf() {
        const o = s.ownQto;
        const name = String(o.name || '').trim(); const raw = String(o.value || '').trim();
        if (!name && !raw) return { row: null };
        const qto = String(o.qto || '').trim(); const method = String(o.method || '').trim();
        if (!qto || /^(qto|pset)_/i.test(qto)) return { row: null, error: t('element.edit.ownqto.err.set') };
        if (!method || /^basequantities$/i.test(method)) return { row: null, error: t('element.edit.ownqto.err.method') };
        if (!name) return { row: null, error: t('element.edit.ownqto.err.name') };
        const value = Number(raw.replace(',', '.'));
        if (!raw || !Number.isFinite(value) || value < 0 || (o.kind === 'count' && !Number.isInteger(value))) return { row: null, error: t('element.edit.err.quantity', { field: name }) };
        return { row: { qto, method, name, kind: o.kind, value } };
      }
      /** Egen mängd's Lägg till: the row into the list, its name and value emptied for the next (the set and method kept). */
      function addOwnQto() {
        const got = ownQtoOf();
        if (got.error || !got.row) { s.error = got.error || t('element.edit.ownqto.err.name'); render(); return; }
        const at = s.ownQtoMore.findIndex((x) => x.qto === got.row.qto && x.method === got.row.method && x.name === got.row.name);
        if (at >= 0) s.ownQtoMore.splice(at, 1);
        s.ownQtoMore.push(got.row); s.ownQto.name = ''; s.ownQto.value = ''; s.error = '';
        render();
      }
      function stepsOf() {
        const steps = []; const edit = {}; let thick = /** @type {any[]} */ ([]);
        const name = String(s.values.name || '').trim();
        if (name && name !== String((s.parameters && s.parameters.name) || e.namn || '')) edit.name = name;
        for (const key of measures()) {
          const raw = String(s.values[key] === undefined ? '' : s.values[key]).trim();
          if (!raw) continue;
          const v = numberOf(raw);
          if (!Number.isFinite(v) || v < 0 || (v === 0 && !ZERO.has(key))) return { steps: [], error: t(!Number.isFinite(v) ? 'element.edit.err.number' : ZERO.has(key) ? 'element.edit.err.least' : 'element.edit.err.over', { field: t('element.edit.' + key) }) };
          // What a roof's cut leaves the wall (core 1.118.0).
          if (key === 'height' && kind() === 'wall' && s.parameters.cut && v > Math.max(s.parameters.cut, Number(s.parameters.height)) + 0.0005) return { steps: [], error: t('model.shape.most', { value: String(Math.floor(s.parameters.cut * 1000) / 1000) }) };
          if (!near(v, s.parameters[key])) { if (key === 'thickness' && s.layered && !s.type) {
            if (!ofType()) return { steps: [], error: layeredText() };
            if (!s.thickFor || !s.thick) return { steps: [], error: t('element.edit.thickness.choose') };
            const got = typeThickness.stepsOf(s.thick, v, s.thickFor, e.id); if (got.error) return { steps: [], error: got.error }; thick = got.steps || []; continue;
          } edit[key] = v; }
        }
        const more = formFields ? formFields.edit() : {};
        if (more.error) return { steps: [], error: more.error };
        Object.assign(edit, more.edit); if (edit.pitches) delete edit.pitch;
        // A mansard's lower faces are the steeper ones (P-1763), whichever of the two is changed.
        const steep = edit.lower_pitch || s.parameters.lower_pitch; const gentle = edit.pitch || s.parameters.pitch;
        if ((edit.lower_pitch || edit.pitch) && steep > 0 && steep <= gentle) return { steps: [], error: t('element.edit.lower_pitch.err', { pitch: gentle }) };
        // Nock (P-1181): the pitch that takes the roof's top to the height typed; left as it was, it follows the pitch and the eaves.
        const ridge = String(s.values.ridge === undefined ? '' : s.values.ridge).trim();
        if (s.ridge !== null && ridge && ridge !== String(s.ridge)) {
          const got = roofRidge.edited(s.parameters, edit, numberOf(ridge)); if (got.error) return { steps: [], error: got.error };
          if (got.pitches) edit.pitches = got.pitches; else edit.pitch = got.pitch;
        }
        // Rakt framifrån has the height, with the wall's openings, in its own steps.
        if (s.front.some((x) => x.args.id === e.id && x.args.height !== undefined)) delete edit.height;
        if (s.type) edit.type = Number(s.type);
        if (Object.keys(edit).length) steps.push({ tool: 'edit_element', args: Object.assign({ id: e.id }, edit) });
        steps.push(...thick, ...s.front);
        const row = rowFields ? rowFields.step() : {};
        if (row.error) return { steps: [], error: row.error };
        if (row.args) steps.push({ tool: 'edit_array', args: row.args });
        const attrs = {};
        const now = s.attrsNow || { description: '', tag: '' };
        const description = String(s.values.description || '').trim(); const tag = String(s.values.tag || '').trim();
        if (description && description !== now.description) attrs.description = description;
        if (s.taggable && tag && tag !== now.tag) attrs.tag = tag;
        const longName = String(s.values.long_name || '').trim();
        if (s.longNamed && longName && longName !== (now.long_name || '')) attrs.long_name = longName;
        if (Object.keys(attrs).length) steps.push({ tool: 'set_attributes', args: { items: [Object.assign({ id: e.id }, attrs)] } });
        const assign = {};
        if (!spatial && s.storey && s.storey !== s.storeyNow) assign.storey = s.storey;
        const material = String(s.material || '').trim(); const was = s.materialNow || {};
        if (materialFree() && material && (material !== String(was.name || '') || s.category !== String(was.category || ''))) {
          assign.material = material;
          if (s.category) assign.category = s.category;
        } else if (materialFree() && !material && s.category) return { steps: [], error: t('element.edit.err.category') };
        if (Object.keys(assign).length) steps.push({ tool: 'assign', args: Object.assign({ ids: [e.id] }, assign) });
        // The further storeys after its own (P-971): what goes into one of them leaves that reference by itself.
        steps.push(...further.stepsFor([e.id], s.further, assign.storey || null));
        // Karm och bågar: on the type, so all its doors or windows change; only what differs from the type goes into the step.
        if (s.fill) {
          const fill = {}; const f = s.fill; const key = f.kind === 'door' ? 'operation' : 'partitioning';
          if (s.fillValues[key] && s.fillValues[key] !== f[key]) fill[key] = s.fillValues[key];
          for (const m of FILL_MEASURES) {
            const raw = String(s.fillValues[m] === undefined ? '' : s.fillValues[m]).trim();
            // What the type has, also a measure it lacks (0, as a door made from a wall has), stands as it is: only a change is checked.
            if (!raw || (Number.isFinite(Number(f[m])) && raw === String(f[m]))) continue;
            const v = numberOf(raw);
            if (!Number.isFinite(v) || v <= 0) return { steps: [], error: t(Number.isFinite(v) ? 'element.edit.err.over' : 'element.edit.err.number', { field: t('element.edit.fill.' + m) }) };
            if (!near(v, f[m])) fill[m] = v;
          }
          const extra = f.kind === 'door' ? typeFills.extraChange(s.fillValues, f, numberOf) : { args: {}, bad: '' };
          if (extra.bad) return { steps: [], error: t('element.edit.err.number', { field: t('element.edit.fill.' + extra.bad) }) };
          Object.assign(fill, extra.args);
          if (Object.keys(fill).length) steps.push({ tool: 'edit_fill_type', args: Object.assign({ type: s.typed.id }, fill) });
        }
        // Ta bort (B-194): the sets marked, off the element or its type, one remove_psets per target, before anything is written in
        // them; one property off a set where the core has remove_properties.
        const targetOf = (on) => (on === 'type' && s.typed ? s.typed.id : e.id);
        for (const on of ['element', 'type']) {
          const sets = s.drop.filter((d) => d.on === on && !d.prop).map((d) => d.pset);
          if (sets.length && (on === 'element' || s.typed)) steps.push({ tool: 'remove_psets', args: { ids: [targetOf(on)], psets: sets, confirm: true } });
        }
        if (propsRemovable()) {
          const props = new Map();
          for (const d of s.drop) if (d.prop && !dropped(d.on, d.pset)) { const key = d.on + '\u0000' + d.pset; if (!props.has(key)) props.set(key, []); props.get(key).push(d.prop); }
          for (const [key, names] of props) { const [on, pset] = key.split('\u0000'); steps.push({ tool: 'remove_properties', args: { ids: [targetOf(on)], pset, properties: names, confirm: true } }); }
        }
        const c = common();
        if (s.status && c) steps.push({ tool: 'set_properties', args: { ids: [e.id], pset: c.name, properties: [{ name: 'Status', value: s.status }] } });
        // A hazardous substance: RiskType names it, NatureOfRisk tells where it is; on the element or its type.
        const r = risk(); const nature = String(s.hazardText || '').trim();
        if (r && s.hazard && substances(r).includes(s.hazard)) {
          const props = [{ name: 'RiskType', value: s.hazard }];
          if (nature && r.properties.some((p) => p.name === 'NatureOfRisk')) props.push({ name: 'NatureOfRisk', value: nature });
          steps.push({ tool: 'set_properties', args: { ids: [s.typed && onFor(r, s.hazardOn) === 'type' ? s.typed.id : e.id], pset: r.name, properties: props } });
        } else if (r && nature) return { steps: [], error: t('element.edit.err.hazard') };
        // The properties and the quantities: those added with Lägg till and the rows being filled in, one set_properties per set and
        // target (#10): on the element, or on its type (Gäller), where every element of the type takes them unless it has its own
        // (B-143, K2's 059), as the template allows (B-194).
        const filled = propertyOf(false); const filledQto = propertyOf(true);
        if (filled.error) return { steps: [], error: filled.error };
        if (filledQto.error) return { steps: [], error: filledQto.error };
        const bySet = new Map();
        for (const r of s.more.concat(filled.row ? [filled.row] : [], filledQto.row ? [filledQto.row] : [])) {
          const on = s.typed && (r.on || s.propsOn) === 'type' ? 'type' : 'element';
          const key = on + '\u0000' + r.pset;
          if (!bySet.has(key)) bySet.set(key, []);
          const list = bySet.get(key);
          const at = list.findIndex((x) => x.name === r.name);
          if (at >= 0) list.splice(at, 1);
          list.push({ name: r.name, value: r.value });
        }
        for (const [key, properties] of bySet) {
          const [on, pset] = key.split('\u0000');
          steps.push({ tool: 'set_properties', args: { ids: [on === 'type' ? s.typed.id : e.id], pset, properties } });
        }
        // Ta bort on materials and profiles (PLAN 19 d, core 1.50.0): one remove_psets per material or profile, then one
        // remove_properties per set, by its name, before anything is written in them.
        for (const code of [...new Set(s.resDrop.map((d) => d.code))]) {
          const res = resourceOf(code);
          if (!res) continue;
          const key = res.kind === 'material' ? 'materials' : 'profiles';
          const sets = s.resDrop.filter((d) => d.code === code && !d.prop).map((d) => d.pset);
          if (sets.length && onResources('remove_psets')) steps.push({ tool: 'remove_psets', args: { [key]: [res.name], psets: sets, confirm: true } });
          const props = new Map();
          for (const d of s.resDrop) if (d.code === code && d.prop && !resDropped(code, d.pset)) { if (!props.has(d.pset)) props.set(d.pset, []); props.get(d.pset).push(d.prop); }
          if (onResources('remove_properties')) for (const [pset, names] of props) steps.push({ tool: 'remove_properties', args: { [key]: [res.name], pset, properties: names, confirm: true } });
        }
        // Material och profiler (PLAN 19 c): one set_properties per material or profile and set, by its name.
        const filledRes = resourceRowOf();
        if (filledRes.error) return { steps: [], error: filledRes.error };
        const byRes = new Map();
        for (const r of s.resMore.concat(filledRes.row ? [filledRes.row] : [])) {
          const key = r.kind + '\u0000' + r.name + '\u0000' + r.pset;
          if (!byRes.has(key)) byRes.set(key, { r, properties: [] });
          const list = byRes.get(key).properties;
          const at = list.findIndex((x) => x.name === r.prop);
          if (at >= 0) list.splice(at, 1);
          list.push({ name: r.prop, value: r.value });
        }
        for (const { r, properties } of byRes.values()) steps.push({ tool: 'set_properties', args: { [r.kind === 'material' ? 'materials' : 'profiles']: [r.name], pset: r.pset, properties } });
        // Egen mängd (F624 a): one set_quantities per set and method, on the element; then the base quantities measured anew.
        const own = ownQtoOf();
        if (own.error) return { steps: [], error: own.error };
        const byQto = new Map();
        for (const r of s.ownQtoMore.concat(own.row ? [own.row] : [])) {
          const key = r.qto + '\u0000' + r.method;
          if (!byQto.has(key)) byQto.set(key, {});
          byQto.get(key)[r.name] = { kind: r.kind, value: r.value };
        }
        for (const [key, quantities] of byQto) {
          const [qto, method] = key.split('\u0000');
          steps.push({ tool: 'set_quantities', args: { ids: [e.id], qto, method, quantities } });
        }
        if (s.measureBase && canMeasure()) steps.push({ tool: 'compute_quantities', args: { ids: [e.id] } });
        // A class off: by its code, or by its name when it has none; off the type when the type gives it.
        // A material's class comes off the material by its name (core 1.8.0).
        // A profile's the same way (core 1.22.0).
        const goneMat = s.clsRemove.startsWith(MATERIAL) ? s.materialClasses.classes[Number(s.clsRemove.slice(MATERIAL.length))] || null : null;
        const goneProf = s.clsRemove.startsWith(PROFILE) ? s.profileClasses.classes[Number(s.clsRemove.slice(PROFILE.length))] || null : null;
        const gone = s.clsRemove === '' || goneMat || goneProf ? null : s.classes[Number(s.clsRemove)] || null;
        if (goneMat) steps.push({ tool: 'remove_classification', args: { materials: [goneMat.material], system: String(goneMat.system), code: goneMat.code || null, name: goneMat.code ? null : goneMat.name || null } });
        if (goneProf) steps.push({ tool: 'remove_classification', args: { profiles: [goneProf.profile], system: String(goneProf.system), code: goneProf.code || null, name: goneProf.code ? null : goneProf.name || null } });
        if (gone) steps.push({ tool: 'remove_classification', args: { ids: [gone.from_type && s.typed ? s.typed.id : e.id], system: String(gone.system), code: gone.code || null, name: gone.code ? null : gone.name || null } });
        // A class: of one of the model's systems (its edition too, so the same IfcClassification is taken) or of a new one.
        const chosen = s.clsSystem === NEW_SYSTEM ? null : s.systems[Number(s.clsSystem)] || null;
        const system = chosen ? String(chosen.name || '') : s.clsNew.trim();
        const code = s.clsCode.trim(); const cls = s.clsName.trim();
        if (code || cls || (!chosen && system)) {
          if (!system || !cls) return { steps: [], error: t('element.edit.err.class') };
          const onMaterial = s.clsOn.startsWith(MATERIAL) ? s.materialClasses.materials[Number(s.clsOn.slice(MATERIAL.length))] : null;
          const onProfile = s.clsOn.startsWith(PROFILE) ? s.profileClasses.profiles[Number(s.clsOn.slice(PROFILE.length))] : null;
          const args = Object.assign(onMaterial ? { materials: [onMaterial] } : onProfile ? { profiles: [onProfile] } : { ids: [s.typed && s.clsOn === 'type' ? s.typed.id : e.id] }, { system, code: code || null, name: cls });
          // What the class and the system are, in words of the person's own (P-723).
          const says = s.clsText.trim(); const systemSays = s.clsSystem === NEW_SYSTEM ? s.clsSystemText.trim() : '';
          if (says) args.description = says;
          if (systemSays) args.system_description = systemSays;
          // A class from a library brings its system's facts, and its address and the classes above it while it is as it was taken.
          const facts = s.libFacts && s.libFacts.system === system ? s.libFacts : null;
          const edition = (chosen && chosen.edition) || (facts && facts.edition);
          if (edition) args.edition = String(edition);
          if (facts && facts.source) args.source = facts.source;
          if (facts && facts.dictionary_uri) args.dictionary_uri = facts.dictionary_uri;
          if (facts && (facts.code || '') === code && (facts.name || '') === cls) {
            if (facts.uri) args.uri = facts.uri;
            if (s.clsParents && facts.parents.length) args.parents = facts.parents;
          }
          steps.push({ tool: 'set_classification', args });
        }
        // bSDD's classes and properties, those the person took and ticked.
        const taken = fromBsdd.steps();
        if (taken.error) return { steps: [], error: taken.error };
        steps.push(...taken.steps);
        // The material's facts after every step that names the material, since one may be its new name (P-563).
        const facts = factsOf.steps();
        if (facts.error) return { steps: [], error: facts.error };
        steps.push(...facts.steps);
        // The organisation and the document it refers to (P-471).
        const refers = relations.stepsFor([{ id: e.id }], s.refers);
        if (refers.error) return { steps: [], error: refers.error };
        steps.push(...refers.steps);
        // Byt klass last, so that the steps before it are of the class the element has; named by its GlobalId, which it keeps.
        const rc = s.reclass;
        if (reclassable() && rc.to) {
          const predefined = rc.predefined || null; const objectType = String(rc.objectType || '').trim();
          if (predefined === 'USERDEFINED' && !objectType) return { steps: [], error: t('element.edit.ifcclass.err.objecttype') };
          const detach = !!(s.typed && rc.detach);
          const same = rc.to === e.typ && (predefined || '') === (rc.now.predefined || '') && (predefined !== 'USERDEFINED' || objectType === (rc.now.objectType || '')) && !detach;
          if (!same) {
            const args = { ids: [e.guid || e.id], ifc_class: rc.to, predefined_type: predefined };
            if (predefined === 'USERDEFINED') args.object_type = objectType;
            if (detach) args.detach = true;
            steps.push({ tool: 'change_class', args });
          }
        }
        return { steps };
      }
      /**
       * The steps into Ändringar, whole or not at all: one the write tools refuse takes back those before it. Closes when given.
       * @returns {Promise<number>} the steps added
       */
      async function apply() {
        if (s.adding || s.loading) return 0;
        if (s.thickFor && ofType()) { s.adding = true; s.thick = await typeThickness.read(options.datasetId, typeGuid(), options.ops ? options.ops() : []).catch(() => null); s.adding = false; if (s.gone) return 0; }
        const got = stepsOf();
        if (got.error) { s.error = got.error; render(); return 0; }
        if (!got.steps.length) { s.error = t('element.edit.err.none'); render(); return 0; }
        s.adding = true; s.error = ''; render();
        let added = 0; let made = '';
        for (const step of got.steps) {
          const out = (await options.add(step.tool, typeThickness.withRef(step.args, made))) || {}; if (step.tool === 'define_type' && out.ref) made = String(out.ref);
          if (out.error) {
            for (let i = 0; i < added; i++) await options.add('manage_changeset', { action: 'remove_last' });
            s.adding = false; s.error = coreWords.refusalOf(out.error); render();
            return 0;
          }
          added++;
        }
        s.adding = false;
        options.onDone(added);
        return added;
      }

      /** Whether the wall can be seen face-on: a straight and upright one, where the storeys' plans are at hand. */
      const canFront = () => !!options.plan && kind() === 'wall' && !s.parameters.through && !s.parameters.slant && Array.isArray(s.parameters.start) && D.has('ui/bearbeta/wall-front');
      /** Rakt framifrån (P-921): the wall face-on in a dialog; its steps go in with what else is written here. */
      async function openFront() {
        const front = D.require('ui/bearbeta/wall-front'); s.error = ''; s.fronting = true; render();
        let wall = /** @type {any} */ ({ no: 'plan' });
        try { wall = front.read(await options.plan(e.id), Object.assign({}, s.parameters, { id: e.id })); } catch (_err) { /* said below */ }
        s.fronting = false;
        if (s.gone) return;
        const now = wall.no ? null : front.waiting(options.ops ? options.ops() : [], wall);
        const no = wall.no || (now ? '' : 'waits');
        if (no) { s.error = t('wallfront.err.' + no); render(); return; }
        render();
        // A height that waits is the wall's, unless another is written here.
        const written = numberOf(s.values.height);
        const steps = await front.open(now, Number.isFinite(written) && Math.abs(written - Number(s.parameters.height)) > 0.0005 ? written : now.height, options.types ? options.types() : []);
        if (!steps || s.gone) return;
        s.front = steps;
        await apply();
        // What was refused is not kept: the dialog is opened again from the wall as it is.
        s.front = [];
      }

      /** A text field of the state's own key (an own set, a class). */
      const textField = (key, label, attrs) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value: s[key], inline: '' }, attrs || {})));
        input.addEventListener('input', () => { s[key] = String(input.value || ''); });
        return input;
      };
      /** Where a wall's or a slab's thickness comes from when its material layers fix it: said at the field, since a step that types over it is refused (P-2385). */
      const layeredText = () => (s.layered.typed ? t(ofType() ? 'element.edit.thickness.asks' : 'element.edit.thickness.type', { name: s.layered.type || '–' }) : t('element.edit.thickness.layers'));
      const thicknessField = () => {
        const input = field('thickness', t('element.edit.thickness'), { inputmode: 'decimal', help: layeredText(), 'data-element-edit-layered': '' });
        input.addEventListener('input', () => { const raw = s.values.thickness.trim(); input.error = !ofType() && !s.type && raw && !near(numberOf(raw), s.parameters.thickness) ? t('element.edit.thickness.not') : ''; askThickness(); });
        return input;
      };
      /** Whether the thickness is given by the layers of the element's type, which can then be changed or left for a type of its own (P-2398). */
      const ofType = () => !!(s.layered && s.layered.typed && s.typed);
      const typeGuid = () => { const x = s.types.find((/** @type {any} */ y) => Number(y.id) === Number(s.typed.id)); return x ? String(x.guid || '') : ''; };
      /** Whom a new thickness is for, asked once it is another than the type's. */
      const askEl = h('div', { 'data-element-edit-thickness-asks': '' });
      function askThickness() {
        const raw = String(s.values.thickness === undefined ? '' : s.values.thickness).trim(); const v = raw ? numberOf(raw) : NaN;
        const asks = ofType() && !s.type && Number.isFinite(v) && v > 0 && !near(v, s.parameters.thickness); if (!asks) s.thickFor = '';
        replace(askEl, asks ? typeThickness.question({ how: s.thickFor, name: typeName() || '–', n: Number(s.typed.occurrences) || null, slab: kind() === 'slab', onChoose: (how) => { s.thickFor = how; if (s.error) { s.error = ''; render(); } else askThickness(); } }) : null);
      }
      const field = (key, label, attrs) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value: attrs && attrs.inputmode === 'decimal' ? measureShown(s.values[key]) : String(s.values[key] === undefined ? '' : s.values[key]), inline: '', 'data-element-edit-field': key }, attrs || {})));
        input.addEventListener('input', () => { s.values[key] = String(input.value || ''); });
        return input;
      };
      /** The value of the row's property (qto: quantity), as its template types it: yes or no, its values, or a number in its unit. */
      function valueField(qto) {
        const r = rowOf(!!qto);
        const own = !qto && r.pset === OWN;
        const p = own ? ownShapeOf(r) : offeredOf(!!qto, templateOf(!!qto, r.pset)).find((x) => x.name === r.prop) || null;
        return valueInput(p, () => rowOf(!!qto).value, (v) => setRow(!!qto, 'value', v), qto ? 'data-element-edit-qto-value' : 'data-element-edit-value');
      }
      /**
       * The field or fields of a value by its template property's kind (p; null: a text or a number of a set of one's own), read with
       * get and written with set: yes or no and an enumeration's values to choose; a bounded value's lower and upper bound and set
       * point; a list in one field; a table's defining and defined values; a reference to one of the model's materials or entities of
       * the class the template names (PLAN 19 d); an enumeration's several values as toggles; a complex property's properties, each
       * in its own fields under its name (one level deep); else a number in its unit or a text. marker names the field (or the fields'
       * row); name, a complex property's property's, labels its fields.
       * @param {any} p @param {() => any} get @param {(v: any) => void} set @param {string} marker @param {string} [name] @returns {HTMLElement}
       */
      function valueInput(p, get, set, marker, name) {
        const v = get();
        const attrs = { inline: '', [marker]: p ? p.kind : 'text' };
        const tip = p && p.description ? p.description : null;
        const named = (label) => (name ? `${name}: ${label}` : label);
        if (p && p.kind === 'complex') {
          // The complex property's fields write into one object of the row, each property's under its name.
          const o = Object.assign(Object.fromEntries((p.properties || []).map((q) => [q.name, ''])), v && typeof v === 'object' && !Array.isArray(v) ? v : {});
          set(o);
          return h('div', { class: 'dm-stack-xs', [marker]: 'complex', 'data-tip': tip || t('element.edit.complex.tip') },
            ...(p.properties || []).map((q) => h('div', { class: 'dm-row-wrap', 'data-element-edit-sub': q.name },
              valueInput(q, () => o[q.name], (x) => { o[q.name] = x; }, 'data-element-edit-sub-value', q.name))));
        }
        if (p && p.kind === 'enum' && Array.isArray(v)) {
          // Several values (IfcPropertyEnumeratedValue): each of the enumeration's values a toggle, with any the file has beside them.
          const chosen = new Set(v.map(textOf));
          const all = (p.values || []).concat(Array.from(chosen).filter((x) => !(p.values || []).includes(x)));
          return h('div', { class: 'dm-chips', role: 'group', 'aria-label': named(t('element.edit.enum.values')), 'data-tip': tip || t('element.edit.enum.values.tip'), [marker]: 'enum-several' },
            ...all.map((x) => {
              const chip = h('button', { type: 'button', class: 'dm-chip', 'aria-pressed': chosen.has(x) ? 'true' : 'false', 'data-element-edit-enum-value': x, text: x });
              chip.addEventListener('click', () => {
                if (chosen.has(x)) chosen.delete(x); else chosen.add(x);
                chip.setAttribute('aria-pressed', chosen.has(x) ? 'true' : 'false');
                set(all.filter((y) => chosen.has(y)));
              });
              return chip;
            }));
        }
        if (p && (p.kind === 'boolean' || p.kind === 'enum')) {
          const opts = p.kind === 'boolean' ? [{ value: 'true', label: t('common.yes') }, { value: 'false', label: t('common.no') }] : (p.values || []).map((x) => ({ value: x, label: x }));
          const one = basic.select(name || t('element.edit.value'), [{ value: '', label: '–' }].concat(opts), textOf(v), (x) => set(x), Object.assign({ title: tip }, attrs));
          if (p.kind === 'boolean' || (p.values || []).length < 2) return one;
          // Flera värden: the enumeration's values as toggles, the one chosen kept (PLAN 19 d).
          return h('div', { class: 'dm-row' }, one, basic.button({ icon: 'list-checks', size: 'sm', variant: 'ghost', title: t('element.edit.enum.several.tip'), 'aria-label': t('element.edit.enum.several'),
            'data-element-edit-enum-several': '', onClick: () => { const now = textOf(get()); set(now ? [now] : []); render(); } }));
        }
        if (p && p.kind === 'reference') {
          const material = MATERIAL_REF.test(textOf(p.measure));
          const opts = material ? s.modelMaterials.map((n) => ({ value: n, label: n })) : (s.references[p.measure] || []).map((x) => ({ value: String(x.id), label: x.name }));
          const now = textOf(v);
          if (now && !opts.some((o) => o.value === now)) opts.unshift({ value: now, label: material ? now : '#' + now });
          if (!opts.length) return h('span', { class: 'dm-help dm-xs', [marker]: 'reference', 'data-element-edit-reference-none': '', text: named(t('element.edit.reference.none', { cls: p.measure || '–' })) });
          return basic.select(named(t('element.edit.reference')), [{ value: '', label: '–' }].concat(opts), now, (x) => set(x), Object.assign({ title: tip || t('element.edit.reference.tip', { cls: p.measure }) }, attrs));
        }
        const withUnit = (label, unit) => named(unit ? `${label} (${unit})` : label);
        const part = (key, label, value, onSet, extra) => {
          const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value, inline: '', 'data-element-edit-part': key }, extra)));
          input.addEventListener('input', () => onSet(String(input.value || '')));
          return input;
        };
        if (p && (p.kind === 'bounded' || p.kind === 'table')) {
          // The fields write into one object of the row, kept in it as the person types.
          const keys = p.kind === 'bounded' ? BOUNDS : ['defining', 'defined'];
          const o = Object.assign(Object.fromEntries(keys.map((k) => [k, ''])), v && typeof v === 'object' ? v : {});
          set(o);
          const fields = p.kind === 'bounded'
            ? BOUNDS.map((k) => part(k, withUnit(t('element.edit.bounded.' + k), p.unit), o[k], (x) => { o[k] = x; }, { inputmode: p.item === 'text' ? null : 'decimal', title: tip || t(p.item === 'text' ? 'element.edit.bounded.text.tip' : 'element.edit.bounded.tip') }))
            : [part('defining', withUnit(t('element.edit.table.defining'), p.unit), o.defining, (x) => { o.defining = x; }, { title: t('element.edit.table.tip') }),
              part('defined', withUnit(t('element.edit.table.defined'), p.unit2), o.defined, (x) => { o.defined = x; }, { title: t('element.edit.table.tip') })];
          return h('div', { class: 'dm-row-wrap', [marker]: p.kind, 'data-tip': tip }, fields);
        }
        if (p && p.kind === 'list') return part('list', withUnit(t('element.edit.list'), p.unit), textOf(v), set, { [marker]: 'list', title: tip ? `${tip} ${t('element.edit.list.tip')}` : t('element.edit.list.tip') });
        if (p && p.kind === 'pair') return part('pair', named(t('element.edit.pair')), textOf(v), set, { [marker]: 'pair', title: tip ? `${tip} ${t('element.edit.pair.tip')}` : t('element.edit.pair.tip') });
        // The unit the value is given in (metres, m², m³ and degrees, which the core turns into the file's; else the project's).
        const label = name ? (p && p.unit ? `${name} (${p.unit})` : name) : p && p.unit ? t('element.edit.value.unit', { unit: p.unit }) : t('element.edit.value');
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value: v && typeof v === 'object' ? '' : textOf(v), inputmode: p && p.kind === 'number' ? 'decimal' : null, title: tip }, attrs)));
        input.addEventListener('input', () => { set(String(input.value || '')); });
        return input;
      }
      /** The storey and the material: a choice of storey, and the material's name and category, or its layers or parts as a line. */
      function placeRow() {
        const parts = [];
        if (s.storeys.length > 1 || (s.storeys.length && !s.storeyNow)) {
          parts.push(basic.select(t('element.edit.storey'), [{ value: '', label: s.storeyNow ? t('element.edit.type.keep', { name: s.storeyNow }) : t('element.edit.unchanged') }].concat(s.storeys.map((x) => ({ value: x, label: x }))), s.storey, (v) => { s.storey = v; }, { inline: '', 'data-element-edit-storey': '' }));
        }
        let line = null;
        const m = s.materialNow;
        if (materialFree()) {
          const input = /** @type {any} */ (h('dm-input', { label: t('element.edit.material'), value: s.material, inline: '', 'data-element-edit-material': '' }));
          input.addEventListener('input', () => { s.material = String(input.value || ''); });
          const cats = [{ value: '', label: '–' }].concat(writeTools.MATERIAL_CATEGORIES.map((c) => ({ value: c, label: t('element.edit.category.' + c) })));
          parts.push(input, basic.select(t('element.edit.category'), cats, s.category, (v) => { s.category = v; }, { inline: '', 'data-element-edit-category': '' }));
        } else if (m.kind === 'layers') {
          const list = (m.layers || []).map(([name, th]) => `${name || '–'} ${i18n.formatNumber(Number(th) || 0)} m`).join(' · ');
          line = h('p', { class: 'dm-help dm-xs', 'data-element-edit-layers': String((m.layers || []).length), text: m.from_type && m.type ? t('element.edit.layers.type', { type: m.type, list }) : t('element.edit.layers.own', { name: m.name || '–', list }) });
        } else {
          line = h('p', { class: 'dm-help dm-xs', 'data-element-edit-parts': m.kind, text: t('element.edit.material.parts', { list: (m.parts || []).map((x) => x || '–').join(' · ') }) });
        }
        return [parts.length ? h('div', { class: 'dm-row-wrap' }, parts) : null, line];
      }
      /** The type's name as the inspector says it. */
      const typeName = () => (s.typed ? s.typed.name || s.typed.ifc_class : '');
      /**
       * Gäller for the row's set: the element or its type as its template allows, a choice where both are, else what it goes on, said
       * with the template's TemplateType (B-194). @param {boolean} qto @returns {HTMLElement|null}
       */
      function onChoice(qto) {
        const r = rowOf(qto);
        if (!r.pset || !s.typed) return null;
        const tpl = r.pset === OWN ? null : templateOf(qto, r.pset);
        const on = targetsOf(tpl);
        const marker = qto ? 'data-element-edit-qto-on' : 'data-element-edit-props-on';
        if (on.length > 1) {
          return basic.select(t('element.edit.hazard.on'), [{ value: 'element', label: t('element.edit.class.on.element') }, { value: 'type', label: t('element.edit.class.on.type', { name: typeName() }) }], onFor(tpl, r.on), (v) => { setRow(qto, 'on', v); }, { inline: '', title: t('element.edit.props.on.tip'), [marker]: '' });
        }
        return h('span', { class: 'dm-help dm-xs', 'data-element-edit-on-only': on[0] || '', 'data-tip': t('element.edit.on.only.tip', { kind: (tpl && tpl.template_type) || '–' }),
          text: on[0] === 'type' ? t('element.edit.on.type.only', { name: typeName() }) : t('element.edit.on.element.only') });
      }
      /**
       * The row of a set, a property (qto: a quantity) and its value, Gäller and Lägg till, with the rows added above it: the sets of
       * the templates that may go on the element or its type with something to offer, and for properties a set of one's own.
       * @param {boolean} qto @returns {HTMLElement}
       */
      function setRowOf(qto) {
        const r = rowOf(qto);
        const list = (qto ? s.qtoTemplates : s.templates).filter((x) => targetsOf(x).length && offeredOf(qto, x).length);
        // The model's own templates (define_pset_template) are marked, after IfcOpenShell's.
        const sets = [{ value: '', label: '–' }].concat(list.map((x) => ({ value: x.name, label: x.own ? t('element.edit.pset.template', { name: x.name }) : x.name })), qto ? [] : [{ value: OWN, label: t('element.edit.own') }]);
        const chooseSet = (v) => { setRow(qto, 'pset', v); setRow(qto, 'prop', ''); setRow(qto, 'value', ''); if (v && v !== OWN) setRow(qto, 'on', defaultOn(templateOf(qto, v))); render(); };
        const parts = [basic.select(t(qto ? 'element.edit.qto.set' : 'element.edit.pset'), sets, r.pset, chooseSet, { inline: '', [qto ? 'data-element-edit-qto-set' : 'data-element-edit-pset']: '' })];
        if (!qto && r.pset === OWN) {
          parts.push(textField('ownPset', t('element.edit.own.pset'), { 'data-element-edit-own': 'ownPset' }), textField('ownProp', t('element.edit.prop'), { 'data-element-edit-own': 'ownProp' }), valueField(false));
        } else if (r.pset) {
          const offer = offeredOf(qto, templateOf(qto, r.pset));
          const chosen = offer.find((p) => p.name === r.prop);
          const props = offer.map((p) => ({ value: p.name, label: p.name }));
          parts.push(basic.select(t(qto ? 'element.edit.qto.prop' : 'element.edit.prop'), [{ value: '', label: '–' }].concat(props), r.prop, (v) => { setRow(qto, 'prop', v); setRow(qto, 'value', currentInput(qto, r.pset, v, onFor(templateOf(qto, r.pset), rowOf(qto).on))); render(); },
            { inline: '', title: chosen && chosen.description ? chosen.description : null, [qto ? 'data-element-edit-qto-prop' : 'data-element-edit-prop']: '' }));
          if (r.prop) parts.push(valueField(qto));
        }
        parts.push(onChoice(qto));
        if (r.pset) parts.push(basic.button({ label: t('element.edit.prop.add'), icon: 'plus', size: 'sm', variant: 'ghost', title: t(qto ? 'element.edit.qto.add.tip' : 'element.edit.prop.add.tip'), [qto ? 'data-element-edit-qto-add' : 'data-element-edit-prop-add']: '', onClick: () => addProperty(qto) }));
        const more = s.more.map((m, i) => ({ m, i })).filter(({ m }) => !!m.qto === qto);
        return h('div', { class: 'dm-stack-xs' },
          ...more.map(({ m, i }) => h('div', { class: 'dm-row', 'data-element-edit-more': String(i) }, h('span', { class: 'dm-grow dm-small', text: `${m.pset}.${m.name} = ${valueText(m.value)}` + (s.typed && m.on === 'type' ? ' ' + t('element.edit.more.type') : '') }),
            basic.button({ icon: 'x', size: 'sm', variant: 'ghost', title: t('element.edit.prop.remove'), 'aria-label': t('element.edit.prop.remove'), 'data-element-edit-more-remove': String(i), onClick: () => { s.more.splice(i, 1); render(); } }))),
          h('div', { class: 'dm-row-wrap' }, parts.filter(Boolean)));
      }
      const propertyRow = () => setRowOf(false);
      /**
       * The sets the element and its type have (qto: the quantity sets), each with its properties: the definition as the tip, what
       * the element's value overrides of the type's, the template's properties it lacks (saknas, chosen into the row below), and Ta
       * bort for the set (or one property, where the core has remove_properties); the type's set goes off the type and so off all
       * its elements. A quantity set the core computes comes back, so it is not offered to take off (B-194).
       * @param {boolean} qto @returns {HTMLElement[]}
       */
      function setsView(qto) {
        const list = s.sets.filter((x) => !!x.qto === qto && (x.on === 'element' || s.typed));
        if (!list.length) return [];
        const key = (on, set, prop) => `${on}\u0000${set}\u0000${prop}`;
        const values = new Map();
        for (const x of s.sets) for (const p of x.properties || []) values.set(key(x.on, x.name, p.name), p);
        const single = propsRemovable();
        const computed = s.computedQto;
        return list.map((set) => {
          const tpl = templateOf(qto, set.name);
          const defOf = (name) => { const p = tpl ? tpl.properties.find((x) => x.name === name) : null; return p && p.description ? p.description : null; };
          const whole = dropped(set.on, set.name);
          const rows = (set.properties || []).map((p) => {
            const other = values.get(key(set.on === 'type' ? 'element' : 'type', set.name, p.name));
            const mark = !other ? '' : set.on === 'element' ? t('element.edit.sets.overrides', { value: roundValue(other.value, other.unit) }) : t('element.edit.sets.overridden');
            const gone = !whole && dropped(set.on, set.name, p.name);
            // F624 a: a base set's length, area or volume is measured on the geometry, shown but not changed or taken off here.
            const tplP = tpl ? tpl.properties.find((x) => x.name === p.name) : null;
            const measured = qto && set.base && (tplP ? GEOMETRIC.test(String(tplP.measure || '')) : !!p.geometric);
            // Ändra: a property the template offers (or a single value of a set of one's own) taken into the row with its value (PLAN 19 d).
            const editable = !whole && !measured && !set.predefined && (tpl ? offeredOf(qto, tpl).some((x) => x.name === p.name) : !qto && (p.simple || !!shapeOf(p.raw)));
            return h('div', { class: 'dm-row', 'data-element-edit-set-prop': p.name, 'data-element-edit-measured': measured ? '' : null },
              h('span', { class: 'dm-grow dm-small', 'data-tip': defOf(p.name) }, ...breakable(p.name)),
              h('span', { class: 'dm-small', 'data-tip': roundValue(p.value, p.unit) === shownValue(p.value, p.unit) ? null : shownValue(p.value, p.unit), text: roundValue(p.value, p.unit) }),
              !p.simple && KINDS.includes(p.kind) ? h('span', { class: 'dm-help dm-xs', 'data-element-edit-prop-kind': p.kind, text: t('element.edit.kind.' + p.kind) }) : null,
              mark ? h('span', { class: 'dm-help dm-xs', 'data-element-edit-override': set.on === 'element' ? 'overrides' : 'overridden', text: mark }) : null,
              gone ? h('span', { class: 'dm-help dm-xs', 'data-element-edit-prop-going': '', text: t('element.edit.sets.going') }) : null,
              measured ? h('span', { class: 'dm-help dm-xs', 'data-tip': t('element.edit.qto.measured.tip'), text: t('element.edit.qto.measured') }) : null,
              editable ? basic.button({ icon: 'pencil', size: 'sm', variant: 'ghost', title: t('element.edit.sets.edit'), 'aria-label': t('element.edit.sets.edit'), 'data-element-edit-prop-edit': p.name, onClick: () => editFrom(qto, set, p) }) : null,
              single && !whole && !measured && !set.predefined ? basic.button({ icon: gone ? 'undo-2' : 'x', size: 'sm', variant: 'ghost', title: t(gone ? 'element.edit.sets.prop.keep' : 'element.edit.sets.prop.remove'), 'aria-label': t(gone ? 'element.edit.sets.prop.keep' : 'element.edit.sets.prop.remove'), 'data-element-edit-prop-drop': p.name, onClick: () => toggleDrop(set.on, set.name, p.name) }) : null);
          });
          // The template's properties the set lacks, greyed: chosen into the row below to be given a value.
          const have = new Set((set.properties || []).map((p) => p.name));
          const missing = tpl ? offeredOf(qto, tpl).filter((p) => !have.has(p.name)) : [];
          const lacking = missing.map((p) => h('div', { class: 'dm-row dm-help', 'data-element-edit-missing': p.name },
            h('span', { class: 'dm-grow dm-xs', 'data-tip': p.description || null }, ...breakable(p.name)),
            basic.button({ label: t('element.edit.sets.missing'), size: 'sm', variant: 'ghost', title: t('element.edit.sets.missing.tip'), 'data-element-edit-missing-fill': p.name, onClick: () => fillFrom(qto, set, p.name) })));
          const isComputed = qto && set.on === 'element' && computed && computed.set === set.name;
          // A predefined set (a door's lining and panels) is read here, and changed by Karm och bågar or the type's measures.
          const removal = set.predefined ? null : isComputed ? h('p', { class: 'dm-help dm-xs', 'data-element-edit-set-computed': '', text: t('element.edit.sets.computed') })
            : basic.button({ label: t(whole ? 'element.edit.sets.keep' : 'element.edit.sets.remove'), icon: whole ? 'undo-2' : 'trash-2', size: 'sm', variant: 'ghost',
              title: whole ? t('element.edit.sets.keep') : set.on === 'type' ? t('element.edit.sets.remove.type.tip', { name: typeName(), n: Number(s.typed && s.typed.occurrences) || 0 }) : t('element.edit.sets.remove.tip'),
              'data-element-edit-set-remove': set.name, onClick: () => toggleDrop(set.on, set.name) });
          const openKey = key(set.on, set.name, '');
          const box = /** @type {any} */ (h('details', { class: 'dm-more', 'data-element-edit-set': set.name, 'data-element-edit-set-on': set.on, 'data-element-edit-set-going': whole ? 'true' : null, open: s.openSets.has(openKey) || list.length <= 3 ? true : null },
            h('summary', { 'data-tip': set.predefined ? t('element.edit.sets.predefined.tip') : null, text: [set.name, qto && set.method && !set.base ? t('element.edit.qto.method', { method: set.method }) : '', set.on === 'type' ? t('element.edit.sets.type', { name: typeName() }) : '', set.predefined ? t('element.edit.sets.predefined') : '', whole ? t('element.edit.sets.going') : ''].filter(Boolean).join(' ') }),
            ...rows, ...lacking, removal ? h('div', { class: 'dm-row-wrap' }, removal) : null));
          box.addEventListener('toggle', () => { if (box.open) s.openSets.add(openKey); else s.openSets.delete(openKey); });
          return box;
        });
      }
      /**
       * A material's or a profile's set, to read: each property with its definition as the tip, its kind where it is not a single
       * value, and Ändra where the template offers it; the template's properties it lacks (saknas), chosen into the row below.
       * @param {string} code @param {any} set @returns {HTMLElement}
       */
      function resourceSetBox(code, set) {
        const res = resourceOf(code);
        const tpl = res ? res.templates.find((x) => x.name === set.name) : null;
        const take = (name, value) => { Object.assign(s.res, { target: code, pset: set.name, prop: name, value }); s.resOpen = true; render(); };
        const whole = resDropped(code, set.name);
        const single = onResources('remove_properties');
        const rows = (set.properties || []).map((p) => {
          const tp = resourceProp(res, set.name, p.name);
          const gone = !whole && resDropped(code, set.name, p.name);
          return h('div', { class: 'dm-row', 'data-element-edit-res-set-prop': p.name },
            h('span', { class: 'dm-grow dm-small', 'data-tip': tp && tp.description ? tp.description : null }, ...breakable(p.name)),
            h('span', { class: 'dm-small', text: shownValue(p.value, p.unit) }),
            !p.simple && KINDS.includes(p.kind) ? h('span', { class: 'dm-help dm-xs', 'data-element-edit-prop-kind': p.kind, text: t('element.edit.kind.' + p.kind) }) : null,
            gone ? h('span', { class: 'dm-help dm-xs', 'data-element-edit-res-prop-going': '', text: t('element.edit.sets.going') }) : null,
            tp && !whole ? basic.button({ icon: 'pencil', size: 'sm', variant: 'ghost', title: t('element.edit.sets.edit'), 'aria-label': t('element.edit.sets.edit'), 'data-element-edit-res-edit': p.name, onClick: () => take(p.name, resourceCurrent(res, set.name, p.name)) }) : null,
            single && !whole ? basic.button({ icon: gone ? 'undo-2' : 'x', size: 'sm', variant: 'ghost', title: t(gone ? 'element.edit.sets.prop.keep' : 'element.edit.sets.prop.remove'), 'aria-label': t(gone ? 'element.edit.sets.prop.keep' : 'element.edit.sets.prop.remove'), 'data-element-edit-res-prop-drop': p.name, onClick: () => toggleResDrop(code, set.name, p.name) }) : null);
        });
        const have = new Set((set.properties || []).map((p) => p.name));
        const lacking = (tpl ? tpl.properties.filter((p) => !have.has(p.name)) : []).map((p) => h('div', { class: 'dm-row dm-help', 'data-element-edit-res-missing': p.name },
          h('span', { class: 'dm-grow dm-xs', 'data-tip': p.description || null }, ...breakable(p.name)),
          basic.button({ label: t('element.edit.sets.missing'), size: 'sm', variant: 'ghost', title: t('element.edit.sets.missing.tip'), 'data-element-edit-res-missing-fill': p.name, onClick: () => take(p.name, '') })));
        const removal = onResources('remove_psets') ? basic.button({ label: t(whole ? 'element.edit.sets.keep' : 'element.edit.sets.remove'), icon: whole ? 'undo-2' : 'trash-2', size: 'sm', variant: 'ghost',
          title: whole ? t('element.edit.sets.keep') : t(res && res.kind === 'profile' ? 'element.edit.res.remove.profile.tip' : 'element.edit.res.remove.material.tip', { name: res ? res.name : '' }),
          'data-element-edit-res-set-remove': set.name, onClick: () => toggleResDrop(code, set.name) }) : null;
        return h('details', { class: 'dm-more', 'data-element-edit-res-set': set.name, 'data-element-edit-res-of': res ? res.name : '', 'data-element-edit-res-set-going': whole ? 'true' : null },
          h('summary', { text: [`${set.name} ${t(res && res.kind === 'profile' ? 'element.edit.res.ofprofile' : 'element.edit.res.ofmaterial', { name: res ? res.name : '' })}`, whole ? t('element.edit.sets.going') : ''].filter(Boolean).join(' ') }),
          ...rows, ...(whole ? [] : lacking), removal ? h('div', { class: 'dm-row-wrap' }, removal) : null);
      }
      /**
       * Material och profiler (PLAN 19 c, core 1.48.0): the sets of the element's materials and profiles, and a row of a material or a
       * profile, a set of the templates for it (Pset_Material…, Pset_Profile…), a property and its value with Lägg till, written by
       * the material's or the profile's name and so on all that has it. Nothing where the element has neither, or IFC2X3, which has
       * no templates for them. @returns {HTMLElement|null}
       */
      function resourceRow() {
        const codes = resourceCodes().filter((c) => { const x = resourceOf(c); return x && (x.templates.length || x.sets.length); });
        if (!codes.length) return null;
        const r = s.res; const res = codes.includes(r.target) ? resourceOf(r.target) : null;
        const targets = codes.map((c) => { const x = resourceOf(c); return { value: c, label: t(x.kind === 'material' ? 'element.edit.class.on.material' : 'element.edit.class.on.profile', { name: x.name }) }; });
        const parts = [basic.select(t('element.edit.hazard.on'), (res ? [] : [{ value: '', label: '–' }]).concat(targets), res ? r.target : '', (v) => { Object.assign(r, { target: v, pset: '', prop: '', value: '' }); render(); }, { inline: '', title: t('element.edit.res.tip'), 'data-element-edit-res-target': '' })];
        if (res) {
          parts.push(basic.select(t('element.edit.pset'), [{ value: '', label: '–' }].concat(res.templates.map((x) => ({ value: x.name, label: x.name }))), r.pset, (v) => { Object.assign(r, { pset: v, prop: '', value: '' }); render(); }, { inline: '', 'data-element-edit-res-pset': '' }));
          const tpl = res.templates.find((x) => x.name === r.pset);
          if (tpl) {
            const chosen = tpl.properties.find((p) => p.name === r.prop) || null;
            parts.push(basic.select(t('element.edit.prop'), [{ value: '', label: '–' }].concat(tpl.properties.map((p) => ({ value: p.name, label: p.name }))), r.prop, (v) => { r.prop = v; r.value = resourceCurrent(res, r.pset, v); render(); },
              { inline: '', title: chosen && chosen.description ? chosen.description : null, 'data-element-edit-res-prop': '' }));
            if (chosen) parts.push(valueInput(chosen, () => r.value, (v) => { r.value = v; }, 'data-element-edit-res-value'));
            parts.push(basic.button({ label: t('element.edit.prop.add'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('element.edit.prop.add.tip'), 'data-element-edit-res-add': '', onClick: () => addResource() }));
          }
        }
        const added = s.resMore.map((m, i) => h('div', { class: 'dm-row', 'data-element-edit-res-more': String(i) },
          h('span', { class: 'dm-grow dm-small', text: `${m.pset}.${m.prop} = ${valueText(m.value)} ${t(m.kind === 'profile' ? 'element.edit.res.ofprofile' : 'element.edit.res.ofmaterial', { name: m.name })}` }),
          basic.button({ icon: 'x', size: 'sm', variant: 'ghost', title: t('element.edit.prop.remove'), 'aria-label': t('element.edit.prop.remove'), 'data-element-edit-res-more-remove': String(i), onClick: () => { s.resMore.splice(i, 1); render(); } })));
        const box = /** @type {any} */ (h('details', { class: 'dm-more', 'data-element-edit-res-part': '', open: s.resOpen || s.resMore.length || r.pset ? true : null },
          h('summary', { text: t('element.edit.res'), 'data-tip': t('element.edit.res.tip') }),
          ...codes.flatMap((c) => resourceOf(c).sets.map((set) => resourceSetBox(c, set))), ...added, h('div', { class: 'dm-row-wrap' }, parts)));
        box.addEventListener('toggle', () => { s.resOpen = !!box.open; });
        return box;
      }
      /**
       * Mängder: the quantities the core computes itself, said; the quantity sets' row (the template's quantities the geometry does
       * not give); Räkna basmängderna; and Egen mängd (F624 a). @returns {HTMLElement[]}
       */
      function quantityRow() {
        const c = s.computedQto;
        const note = c && (c.quantities || []).length ? h('p', { class: 'dm-help dm-xs', 'data-element-edit-qto-computed': c.set, text: t('element.edit.qto.computed', { set: c.set, list: c.quantities.join(', ') }) }) : null;
        const any = s.qtoTemplates.some((x) => targetsOf(x).length && offeredQto(x).length);
        let measure = null;
        if (canMeasure()) {
          measure = /** @type {any} */ (h('dm-switch', { label: t('element.edit.qto.compute'), title: t('element.edit.qto.compute.tip'), 'data-element-edit-qto-compute': '' }));
          measure.checked = s.measureBase;
          measure.addEventListener('change', () => { s.measureBase = !!measure.checked; });
        }
        return [note, any ? setRowOf(true) : null, measure, canOwnQto() ? ownQtoRow() : null].filter(Boolean);
      }
      /** Egen mängd (F624 a): set, method, name, kind and value, with those added above, in a part of its own. @returns {HTMLElement} */
      function ownQtoRow() {
        const o = s.ownQto;
        const text = (key, label) => {
          const input = /** @type {any} */ (h('dm-input', { label, value: o[key], inline: '', 'data-element-edit-ownqto': key }));
          input.addEventListener('input', () => { o[key] = String(input.value || ''); });
          return input;
        };
        const unit = (OWN_QTO_KINDS.find((k) => k[0] === o.kind) || [])[1];
        const value = /** @type {any} */ (h('dm-input', { label: unit ? t('element.edit.value.unit', { unit }) : t('element.edit.value'), value: o.value, inputmode: 'decimal', inline: '', 'data-element-edit-ownqto': 'value' }));
        value.addEventListener('input', () => { o.value = String(value.value || ''); });
        const kinds = OWN_QTO_KINDS.map(([k]) => ({ value: k, label: t('element.edit.ownqto.kind.' + k) }));
        const added = s.ownQtoMore.map((m, i) => h('div', { class: 'dm-row', 'data-element-edit-ownqto-more': String(i) },
          h('span', { class: 'dm-grow dm-small', text: `${m.qto}.${m.name} = ${shownValue(m.value, (OWN_QTO_KINDS.find((k) => k[0] === m.kind) || [])[1] || null)} ${t('element.edit.qto.method', { method: m.method })}` }),
          basic.button({ icon: 'x', size: 'sm', variant: 'ghost', title: t('element.edit.prop.remove'), 'aria-label': t('element.edit.prop.remove'), 'data-element-edit-ownqto-remove': String(i), onClick: () => { s.ownQtoMore.splice(i, 1); render(); } })));
        return h('details', { class: 'dm-more', 'data-element-edit-ownqto-part': '', open: s.ownQtoMore.length || o.name || o.value ? true : null },
          h('summary', { text: t('element.edit.ownqto'), 'data-tip': t('element.edit.ownqto.tip') }),
          ...added,
          h('div', { class: 'dm-row-wrap' }, text('qto', t('element.edit.ownqto.set')), text('method', t('element.edit.ownqto.method')), text('name', t('element.edit.ownqto.name')),
            basic.select(t('element.edit.ownqto.kind'), kinds, o.kind, (v) => { o.kind = v; render(); }, { inline: '', 'data-element-edit-ownqto': 'kind' }), value,
            basic.button({ label: t('element.edit.prop.add'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('element.edit.qto.add.tip'), 'data-element-edit-ownqto-add': '', onClick: () => addOwnQto() })));
      }
      /**
       * Klassificering: the element's classes as a line (its type's marked), one of them to take off, and a new class of one of the
       * model's systems or a new one (named as Praxi does), with its code and name, on the element's type unless the person chooses
       * the element alone. A class without a system cannot be named to the core, so it is not offered to take off.
       */
      /** A library chosen: its classes read (data/class-library), the earlier choice of a class let go. */
      function chooseLibrary(id) {
        s.lib = id; s.libTree = null; s.libPick = ''; s.libFacts = null; s.libQuery = '';
        // bSDD's part takes the place of the fields for a class of one's own, so nothing stays in them unseen.
        if (id === library.BSDD) { s.clsCode = ''; s.clsName = ''; s.clsText = ''; s.clsNew = ''; s.clsSystemText = ''; fromBsdd.start(); fromBsdd.draw(); }
        if (!id || id === library.BSDD) { render(); return; }
        s.libLoading = true; render();
        library.classesOf(id).then((tree) => { if (s.lib === id) s.libTree = tree; }, (err) => { if (s.lib === id) s.error = String((err && err.message) || err); })
          .finally(() => { if (s.lib !== id || s.gone) return; s.libLoading = false; render(); });
      }
      /**
       * A class of the library chosen: its system (the model's of the same name and a matching edition, or a new one), its code and
       * its name go into the fields, and its facts are kept for the step. @param {string} id
       */
      function pickClass(id) {
        const c = s.libTree ? s.libTree.classes.find((x) => x.id === id) : null;
        s.libPick = c ? id : ''; s.libFacts = null;
        if (c) {
          const sys = s.libTree.systems[c.system];
          const at = s.systems.findIndex((x) => x.name === sys.name && !(x.edition && sys.edition && x.edition !== sys.edition));
          if (at >= 0) s.clsSystem = String(at); else { s.clsSystem = NEW_SYSTEM; s.clsNew = sys.name; }
          s.clsCode = c.code || ''; s.clsName = c.name || '';
          s.libFacts = { system: sys.name, edition: sys.edition, source: sys.source, dictionary_uri: sys.uri, code: c.code, name: c.name, uri: c.uri, parents: c.parents };
        }
        render();
      }
      /** Ur bibliotek: the library, a search in it, the class and whether the classes above it come along. @returns {HTMLElement[]} */
      function libraryRow() {
        if (!s.libs.length) return [];
        const libs = s.libs.map((x) => ({ value: x.id, label: x.current ? t('element.edit.class.lib.current', { name: x.name }) : x.name }));
        const parts = [basic.select(t('element.edit.class.lib'), [{ value: '', label: '–' }].concat(libs), s.lib, (v) => chooseLibrary(v), { inline: '', title: t('element.edit.class.lib.tip'), 'data-element-edit-class-lib': '' })];
        const out = [];
        // Shown too when another library is chosen, while something of it goes into the steps.
        if (s.lib === library.BSDD || fromBsdd.state.picks.size || fromBsdd.state.systems.size) out.push(fromBsdd.classEl);
        if (s.lib === library.BSDD) return [h('div', { class: 'dm-row-wrap' }, parts), ...out];
        if (s.lib && s.libLoading) out.push(h('p', { class: 'dm-help dm-xs', 'data-element-edit-class-lib-loading': '', text: t('element.edit.class.lib.loading') }));
        if (!s.lib || !s.libTree) return [h('div', { class: 'dm-row-wrap' }, parts), ...out];
        const tree = s.libTree;
        if (!tree.classes.length) return [h('div', { class: 'dm-row-wrap' }, parts), ...out, h('p', { class: 'dm-help dm-xs', 'data-element-edit-class-lib-empty': '', text: t('element.edit.class.lib.empty') })];
        // The search changes the list of classes in place, so that the field keeps its focus while the person types.
        const optionsOf = (q) => {
          const found = library.search(tree, q);
          const indent = q.trim() ? () => '' : (c) => '\u00a0\u00a0'.repeat(c.depth);
          const group = tree.systems.length > 1 ? (c) => [tree.systems[c.system].name, tree.systems[c.system].edition].filter(Boolean).join(' ') : () => undefined;
          return { found, options: [{ value: '', label: '–' }].concat(found.matches.map((c) => ({ value: c.id, label: indent(c) + ([c.code, c.name].filter(Boolean).join(' ')), group: group(c) }))) };
        };
        const first = optionsOf(s.libQuery);
        const countText = (found) => (found.total > found.matches.length ? t('element.edit.class.lib.count', { n: i18n.formatNumber(found.matches.length), total: i18n.formatNumber(found.total) }) : found.total ? '' : t('element.edit.class.lib.none'));
        const count = h('p', { class: 'dm-help dm-xs', 'data-element-edit-class-lib-count': '', text: countText(first.found) });
        count.hidden = !countText(first.found);
        const pick = basic.select(t('element.edit.class.lib.class'), first.options, s.libPick, (v) => pickClass(v), { inline: '', 'data-element-edit-class-pick': '' });
        const query = /** @type {any} */ (h('dm-input', { label: t('element.edit.class.lib.search'), type: 'search', value: s.libQuery, inline: '', title: t('element.edit.class.lib.search.tip'), 'data-element-edit-class-search': '' }));
        query.addEventListener('input', () => {
          s.libQuery = String(query.value || '');
          const next = optionsOf(s.libQuery);
          /** @type {any} */ (pick).options = next.options;
          const words = countText(next.found); count.textContent = words; count.hidden = !words;
        });
        parts.push(query, pick);
        const picked = s.libFacts && s.libFacts.parents.length ? s.libFacts.parents : null;
        if (picked) {
          const along = /** @type {any} */ (h('dm-switch', { label: t('element.edit.class.lib.parents', { path: picked.map((p) => p.code || p.name).join(' › ') }), title: t('element.edit.class.lib.parents.tip'), 'data-element-edit-class-parents': '' }));
          along.checked = s.clsParents;
          along.addEventListener('change', () => { s.clsParents = !!along.checked; });
          parts.push(along);
        }
        return [h('div', { class: 'dm-row-wrap' }, parts), count, ...out];
      }
      /**
       * Karm och bågar of a typed door or window: the type's operation (a door) or partitioning (a window) and its lining's and panels'
       * measures, with a line that says they change on the type and so on its doors or windows. @returns {HTMLElement[]}
       */
      function fillRow() {
        const f = s.fill;
        if (!f) return [];
        const key = f.kind === 'door' ? 'operation' : 'partitioning';
        const values = f.kind === 'door' ? writeTools.DOOR_OPERATIONS : writeTools.WINDOW_PARTITIONS;
        const now = f[key] && values.includes(f[key]) ? [] : [{ value: '', label: f[key] ? t('element.edit.type.keep', { name: f[key] }) : t('element.edit.unchanged') }];
        const choice = basic.select(t('element.edit.fill.' + key), now.concat(values.map((v) => ({ value: v, label: v }))), s.fillValues[key] || f[key] || '', (v) => { s.fillValues[key] = v; }, { inline: '', title: t('element.edit.fill.' + key + '.tip'), 'data-element-edit-fill': key });
        // A door's light above, threshold, gap under the leaf and casings on a row of their own; the gap is read from the form, which may not say it.
        const extras = f.kind !== 'door' ? [] : typeFills.EXTRAS.flat();
        const field = (/** @type {string} */ m) => {
          const input = /** @type {any} */ (h('dm-input', { label: t('element.edit.fill.' + m), value: measureShown(s.fillValues[m]), inline: '', inputmode: 'decimal', title: t('element.edit.fill.' + m + '.tip'), 'data-element-edit-fill': m }));
          input.addEventListener('input', () => { s.fillValues[m] = String(input.value || ''); });
          return input;
        };
        const line = h('p', { class: 'dm-help dm-xs', 'data-element-edit-fill-type': String(s.typed.id), text: t(f.kind === 'door' ? 'element.edit.fill.doors' : 'element.edit.fill.windows', { name: s.typed.name || s.typed.ifc_class, n: Number(f.occurrences) || 0 }) });
        return [h('strong', { class: 'dm-xs', text: t('element.edit.fill') }), line, h('div', { class: 'dm-row-wrap' }, choice, ...FILL_MEASURES.map(field)), extras.length ? h('div', { class: 'dm-row-wrap' }, ...extras.map(field)) : null,
          extras.length && f.leaf_gap === null ? h('p', { class: 'dm-help dm-xs', 'data-element-edit-fill-gap': '', text: t('element.edit.fill.leaf_gap.unread') }) : null].filter(Boolean);
      }
      /** Farligt ämne: the substance, what it is and where, and the element or its type; only where the templates offer Pset_Risk. */
      function hazardRow() {
        const r = risk(); const offer = substances(r);
        if (!offer.length) return null;
        const parts = [basic.select(t('element.edit.hazard'), [{ value: '', label: t('element.edit.unchanged') }].concat(offer.map((v) => ({ value: v, label: t('element.edit.hazard.' + v) }))), s.hazard, (v) => { s.hazard = v; }, { inline: '', title: t('element.edit.hazard.tip'), 'data-element-edit-hazard': '' })];
        if (r && r.properties.some((p) => p.name === 'NatureOfRisk')) parts.push(textField('hazardText', t('element.edit.hazard.text'), { title: t('element.edit.hazard.text.tip'), 'data-element-edit-hazard-text': '' }));
        if (s.typed && targetsOf(r).length > 1) parts.push(basic.select(t('element.edit.hazard.on'), [{ value: 'element', label: t('element.edit.class.on.element') }, { value: 'type', label: t('element.edit.class.on.type', { name: s.typed.name || s.typed.ifc_class }) }], s.hazardOn, (v) => { s.hazardOn = v; }, { inline: '', title: t('element.edit.hazard.on.tip'), 'data-element-edit-hazard-on': '' }));
        return h('div', { class: 'dm-row-wrap' }, parts);
      }
      /** The classes a hit of the search may become: neither types, features nor the spatial structure, which change_class refuses. */
      const elementHits = (hits) => (Array.isArray(hits) ? hits : []).filter((x) => x && typeof x.class === 'string' && !x.occurrence_class && !writeTools.NOT_ELEMENTS.test(x.class) && !SPATIAL.test(x.class));
      let searchTimer = 0; let searchSeq = 0;
      /** Python's class search for the words given, after a pause in the typing; onHits draws the list in place. @param {() => void} onHits */
      function searchClasses(onHits) {
        clearTimeout(searchTimer);
        const r = s.reclass; const q = r.query.trim(); const seq = ++searchSeq;
        if (!q) { r.hits = []; r.searching = false; r.searchError = ''; onHits(); return; }
        r.searching = true; onHits();
        searchTimer = setTimeout(() => {
          // The classes' own names first, at once, in the person's language too; then what Python finds in their descriptions (G314).
          const first = D.has('ui/bearbeta/any-class') ? D.require('data/datasets').get(options.datasetId).then((meta) => D.require('ui/bearbeta/any-class').named(String((meta && meta.model && meta.model.schema) || 'IFC4'), q))
            .then((names) => names.map((/** @type {string} */ c) => ({ class: c }))).catch((/** @type {any} */ err) => { D.log('element-edit', 'classes', err); return []; }) : Promise.resolve([]);
          void first.then((own) => { if (seq === searchSeq && !s.gone && r.searching && own.length) { r.hits = own; r.searchError = ''; onHits(); } });
          ifcOps.classSearch(options.datasetId, q, SEARCH_HITS)
            .then(async (hits) => { const own = await first; if (seq === searchSeq && !s.gone) { r.hits = own.concat(elementHits(hits).filter((x) => !own.some((/** @type {any} */ y) => y.class === x.class))); r.searchError = ''; } },
              async (err) => { const own = await first; if (seq === searchSeq && !s.gone) { r.hits = own; r.searchError = own.length ? '' : String((err && err.message) || err); } })
            .finally(() => { if (seq !== searchSeq || s.gone) return; r.searching = false; onHits(); });
        }, SEARCH_DELAY);
      }
      /**
       * A class chosen to change to: its PredefinedType's values read (the search on the class's own name gives them all, the
       * deprecated ones left out), the element's own PredefinedType kept when it stays in its class, and its ObjectType offered.
       * @param {string} cls
       */
      function chooseClass(cls) {
        const r = s.reclass;
        r.to = cls; r.values = null; r.detach = false;
        r.predefined = cls && cls === e.typ ? r.now.predefined || '' : '';
        r.objectType = r.now.objectType || '';
        render();
        if (!cls) return;
        ifcOps.classSearch(options.datasetId, cls, SEARCH_HITS).then((hits) => {
          if (r.to !== cls || s.gone) return;
          const hit = (Array.isArray(hits) ? hits : []).find((x) => x && x.class === cls);
          r.values = hit ? (hit.predefined_types || []).filter((p) => p && !p.deprecated).map((p) => String(p.name)) : [];
          if (r.predefined && !r.values.includes(r.predefined)) r.predefined = '';
          render();
        }, (err) => { if (r.to !== cls || s.gone) return; r.values = []; s.error = String((err && err.message) || err); render(); });
      }
      /**
       * Klass: the element's class now, a search in English IFC words, the class to change to among the hits, its PredefinedType,
       * an ObjectType for USERDEFINED and, for a typed element, whether it leaves its type; with what happens to the type and that
       * the new class's sets show once the change is approved. @returns {HTMLElement[]}
       */
      function reclassRow() {
        if (!reclassable()) return [];
        const r = s.reclass; const now = r.now;
        const shown = [e.typ, now.predefined && now.predefined !== 'NOTDEFINED' ? now.predefined : ''].filter(Boolean).join(' ') + (now.objectType ? ` (${now.objectType})` : '');
        const line = h('p', { class: 'dm-help dm-xs', 'data-element-edit-ifcclass-now': '', text: t('element.edit.ifcclass.now', { cls: shown }) });
        const labelOf = (/** @type {string} */ c) => { const word = thingWords.classWord(c); return word === c ? c : `${c} (${word})`; };
        const optionsOf = () => [{ value: '', label: '–' }].concat((r.to && !r.hits.some((x) => x.class === r.to) ? [r.to] : []).map((c) => ({ value: c, label: labelOf(c) })), r.hits.map((x) => ({ value: x.class, label: labelOf(x.class) })));
        const status = () => (r.searching ? t('element.edit.ifcclass.searching') : r.searchError ? r.searchError : r.query.trim() && !r.hits.length ? t('element.edit.ifcclass.none') : '');
        const note = h('p', { class: 'dm-help dm-xs', 'data-element-edit-ifcclass-status': '', text: status() });
        note.hidden = !status();
        const to = /** @type {any} */ (basic.select(t('element.edit.ifcclass.to'), optionsOf(), r.to, (v) => chooseClass(v), { inline: '', title: t('element.edit.ifcclass.to.tip'), 'data-element-edit-ifcclass-to': '' }));
        const query = /** @type {any} */ (h('dm-input', { label: t('element.edit.ifcclass.search'), type: 'search', value: r.query, inline: '', title: t('element.edit.ifcclass.search.tip'), 'data-element-edit-ifcclass-search': '' }));
        // The search changes the list in place, so that the field keeps its focus while the person types.
        query.addEventListener('input', () => {
          r.query = String(query.value || '');
          searchClasses(() => { to.options = optionsOf(); to.value = r.to; const words = status(); note.textContent = words; note.hidden = !words; });
        });
        const parts = [query, to];
        if (r.to && r.values && r.values.length) {
          parts.push(basic.select(t('element.edit.ifcclass.predefined'), [{ value: '', label: '–' }].concat(r.values.map((v) => ({ value: v, label: v }))), r.predefined, (v) => { r.predefined = v; render(); }, { inline: '', title: t('element.edit.ifcclass.predefined.tip'), 'data-element-edit-predefined': '' }));
        }
        if (r.to && r.predefined === 'USERDEFINED') {
          const input = /** @type {any} */ (h('dm-input', { label: t('element.edit.ifcclass.objecttype'), value: r.objectType, inline: '', title: t('element.edit.ifcclass.objecttype.tip'), 'data-element-edit-objecttype': '' }));
          input.addEventListener('input', () => { r.objectType = String(input.value || ''); });
          parts.push(input);
        }
        const typeName = s.typed ? s.typed.name || s.typed.ifc_class : ''; const sole = !!s.typed && Number(s.typed.occurrences) === 1;
        if (r.to && s.typed) {
          const off = /** @type {any} */ (h('dm-switch', { label: t('element.edit.ifcclass.detach'), title: t('element.edit.ifcclass.detach.tip', { name: typeName }), 'data-element-edit-detach': '' }));
          off.checked = r.detach;
          off.addEventListener('change', () => { r.detach = !!off.checked; });
          parts.push(off);
        }
        return [h('strong', { class: 'dm-xs', text: t('element.edit.ifcclass') }), line, h('div', { class: 'dm-row-wrap' }, parts), note,
          r.to && s.typed ? h('p', { class: 'dm-help dm-xs', 'data-element-edit-ifcclass-typed': '', text: t(sole ? 'element.edit.ifcclass.sole' : 'element.edit.ifcclass.typed', { name: typeName }) }) : null,
          r.to ? h('p', { class: 'dm-help dm-xs', 'data-element-edit-ifcclass-after': '', text: t('element.edit.ifcclass.after') }) : null].filter(Boolean);
      }
      function classRow() {
        const named = (c) => { const x = `${[c.code, c.name].filter(Boolean).join(' ') || '–'} (${[c.system, c.edition].filter(Boolean).join(' ') || '–'})`; return c.from_type ? t('element.edit.class.fromtype', { cls: x }) : x; };
        const ofMaterial = (c) => t('element.edit.class.ofmaterial', { cls: `${[c.code, c.name].filter(Boolean).join(' ') || '–'} (${[c.system, c.edition].filter(Boolean).join(' ') || '–'})`, material: c.material });
        const ofProfile = (c) => t('element.edit.class.ofprofile', { cls: `${[c.code, c.name].filter(Boolean).join(' ') || '–'} (${[c.system, c.edition].filter(Boolean).join(' ') || '–'})`, profile: c.profile });
        const mats = s.materialClasses; const profs = s.profileClasses;
        const list = s.classes.map(named).concat(mats.classes.map(ofMaterial), profs.classes.map(ofProfile));
        const line = h('p', { class: 'dm-help dm-xs', 'data-element-edit-classes': String(s.classes.length), 'data-element-edit-material-classes': String(mats.classes.length), 'data-element-edit-profile-classes': String(profs.classes.length), text: t('element.edit.class.now', { list: list.join(' · ') || t('element.edit.class.nothing') }) });
        const parts = [];
        const removable = s.classes.map((c, i) => ({ value: String(i), label: named(c), c })).concat(mats.classes.map((c, i) => ({ value: MATERIAL + i, label: ofMaterial(c), c })), profs.classes.map((c, i) => ({ value: PROFILE + i, label: ofProfile(c), c }))).filter((x) => x.c.system);
        if (removable.length) parts.push(basic.select(t('element.edit.class.remove'), [{ value: '', label: '–' }].concat(removable.map(({ value, label }) => ({ value, label }))), s.clsRemove, (v) => { s.clsRemove = v; }, { inline: '', title: t('element.edit.class.remove.tip'), 'data-element-edit-class-remove': '' }));
        const targets = (s.typed ? [{ value: 'type', label: t('element.edit.class.on.type', { name: s.typed.name || s.typed.ifc_class }) }] : [])
          .concat([{ value: 'element', label: t('element.edit.class.on.element') }], mats.materials.map((m, i) => ({ value: MATERIAL + i, label: t('element.edit.class.on.material', { name: m }) })), profs.profiles.map((p, i) => ({ value: PROFILE + i, label: t('element.edit.class.on.profile', { name: p }) })));
        if (targets.length > 1) parts.push(basic.select(t('element.edit.class.on'), targets, s.clsOn, (v) => { s.clsOn = v; fromBsdd.draw(); }, { inline: '', title: t('element.edit.class.on.tip'), 'data-element-edit-class-on': '' }));
        const own = s.lib !== library.BSDD;
        if (own && s.systems.length) parts.push(basic.select(t('model.edit.class.system'), s.systems.map((x, i) => ({ value: String(i), label: [x.name, x.edition].filter(Boolean).join(' ') })).concat([{ value: NEW_SYSTEM, label: t('element.edit.class.new') }]), s.clsSystem, (v) => { s.clsSystem = v; render(); }, { inline: '', 'data-element-edit-class-system': '' }));
        if (own && s.clsSystem === NEW_SYSTEM) parts.push(textField('clsNew', t(s.systems.length ? 'element.edit.class.new' : 'model.edit.class.system'), { title: t('element.edit.class.system.tip'), 'data-element-edit-class-new': '' }), textField('clsSystemText', t('element.edit.class.systemtext'), { title: t('element.edit.class.systemtext.tip'), 'data-element-edit-class-systemtext': '' }));
        if (own) parts.push(textField('clsCode', t('model.edit.class.code'), { 'data-element-edit-class-code': '' }), textField('clsName', t('model.edit.class.name'), { 'data-element-edit-class-name': '' }),
          textField('clsText', t('element.edit.class.text'), { title: t('element.edit.class.text.tip'), 'data-element-edit-class-text': '' }));
        // Without a file of classes in the workspace, where such files are found (P-720).
        const where = s.libs.some((x) => !x.remote) || !D.has('ui/bearbeta/class-sources') ? [] : [D.require('ui/bearbeta/class-sources').node()];
        return [line, ...libraryRow(), h('div', { class: 'dm-row-wrap' }, parts), ...where];
      }
      /** A heading of one of IFC's kinds in the editor (B-191): attributes, relations or properties. @param {string} kind */
      const kindHead = (kind) => h('strong', { class: 'dm-xs', 'data-element-edit-kind': kind, text: t('model.kind.' + kind) });
      function render() {
        if (s.loading) { replace(el, h('strong', { class: 'dm-small', text: t('element.edit.title') }), h('p', { class: 'dm-help dm-xs', 'data-element-edit-loading': '', text: t('element.edit.loading') })); return; }
        const k = kind(); const c = common();
        const note = s.parameters && s.parameters.note ? String(s.parameters.note) : '';
        replace(el,
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('element.edit.title') }), h('span', { class: 'dm-help dm-xs', text: `${e.typ} #${e.id}` })),
          h('p', { class: 'dm-help dm-xs', text: t('element.edit.hint') }),
          // By IFC's kinds (B-191): the attributes the class defines (with the shape, its Representation), the relationships, the properties.
          s.parameters ? kindHead('attributes') : null,
          s.parameters ? h('div', { class: 'dm-row-wrap' }, field('name', t('element.edit.name')),
            s.attrsNow && s.longNamed ? field('long_name', t('element.edit.longname'), { title: t('element.edit.longname.tip') }) : null,
            s.attrsNow ? field('description', t('element.edit.description')) : null, s.attrsNow && s.taggable ? field('tag', t('element.edit.tag'), { title: t('element.edit.tag.tip') }) : null,
            ...measures().map((key) => key === 'thickness' && s.layered ? thicknessField() : field(key, t('element.edit.' + key), { inputmode: 'decimal' })), s.ridge !== null ? field('ridge', t('model.edit.roof.top'), { inputmode: 'decimal', title: t('element.edit.ridge.tip') }) : null, ...(formFields ? formFields.rows() : []), ...(rowFields ? rowFields.rows() : [])) : null,
          s.parameters && s.layered ? (askThickness(), askEl) : null,
          s.parameters && canFront() ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('wallfront.open'), icon: 'square', size: 'sm', loading: s.fronting, title: t('wallfront.open.tip'), 'data-element-edit-front': '', onClick: () => openFront() })) : null,
          s.parameters && faceForm ? faceForm.el : null,
          ...(s.parameters ? reclassRow() : []),
          s.parameters ? kindHead('relations') : null,
          s.parameters ? h('div', { class: 'dm-row-wrap' },
            (k === 'wall' || k === 'slab') && s.types.length ? basic.select(t('element.edit.type'), [{ value: '', label: s.parameters.type ? t('element.edit.type.keep', { name: s.parameters.type }) : t('element.edit.type.none') }].concat(s.types.map((x) => ({ value: String(x.id), label: x.name || `#${x.id}` }))), s.type, (v) => { s.type = v; const own = /** @type {any} */ (el.querySelector('[data-element-edit-layered]')); if (own && v) own.error = ''; askThickness(); }, { inline: '', 'data-element-edit-type': '' }) : null,
          ) : null,
          // The core's note is written for the AI (what to call instead); the person gets it in their language, the details in the log.
          note ? h('p', { class: 'dm-help dm-xs', 'data-element-edit-note': '', title: note, text: s.whole ? t('element.edit.note.whole', { whole: s.whole.name }) : t('element.edit.note.fixed', { cls: e.typ }) }) : null,
          note && s.whole ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('element.edit.whole.go', { whole: s.whole.name }), icon: 'pencil', size: 'sm', title: t('element.edit.whole.go.tip', { whole: s.whole.name }), 'data-element-edit-whole': '', onClick: () => s.whole.open() })) : null,
          ...(s.parameters ? fillRow() : []),
          ...(s.parameters && !spatial ? placeRow() : []),
          ...(s.parameters ? further.fields(s.further) : []),
          ...(s.parameters ? classRow() : []),
          ...(s.parameters ? relations.fields(s.refers) : []),
          s.parameters ? kindHead('properties') : null,
          s.parameters && c ? h('div', { class: 'dm-row-wrap' }, basic.select(t('element.edit.status'), [{ value: '', label: t('element.edit.unchanged') }].concat(c.properties.find((p) => p.name === 'Status').values.map((v) => ({ value: v, label: STATUSES.includes(v) ? t('model.edit.props.status.' + v) : v }))), s.status, (v) => { s.status = v; }, { inline: '', 'data-element-edit-status': '' })) : null,
          s.parameters ? hazardRow() : null,
          ...(s.parameters ? setsView(false) : []),
          s.parameters ? propertyRow() : null,
          s.parameters ? fromBsdd.propsEl : null,
          s.parameters ? factsOf.row() : null,
          s.parameters ? resourceRow() : null,
          // Mängder (B-194): the quantity sets, after the properties as B-191 orders IFC's kinds.
          s.parameters && (s.sets.some((x) => x.qto) || s.qtoTemplates.length || canMeasure() || canOwnQto()) ? kindHead('quantities') : null,
          ...(s.parameters ? setsView(true) : []),
          ...(s.parameters ? quantityRow() : []),
          // The refusal stands over the button in the row that stays in sight (G488).
          h('div', { class: 'dm-row-wrap dm-row-stuck', 'data-element-edit-buttons': '' },
            s.error ? h('p', { class: 'dm-error dm-small dm-row-whole', role: 'alert', 'data-element-edit-error': '', text: s.error }) : null,
            s.parameters ? basic.button({ label: t('element.edit.add'), icon: 'plus', size: 'sm', loading: s.adding, title: t('element.edit.add.tip'), 'data-element-edit-add': '', onClick: () => apply() }) : null,
            basic.button({ label: t('common.cancel'), size: 'sm', variant: 'ghost', title: t('element.edit.cancel.tip'), 'data-element-edit-cancel': '', onClick: () => options.onDone(0) })));
      }
      render();
      load();
      return { el, id: e.id, state: s, apply, attach: () => { if (faceForm) faceForm.attach(); }, stepsChanged: () => { if (faceForm) faceForm.stepsChanged(); }, destroy: () => { s.gone = true; if (faceForm) faceForm.stop(); clearTimeout(searchTimer); } };
    }
    return { create, MEASURES, valueOf, inputOf };
  });
})();
