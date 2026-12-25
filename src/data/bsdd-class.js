// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * bSDD's classes and properties as steps of a change set (P-926, P-927, P-928), without anything drawn (ui/bearbeta/class-bsdd does):
 *
 * - The dictionaries used for a model: those the person chose for it (a setting per model), and always those the model has as an
 *   IfcClassification with a bSDD address, so that a file from another program needs no choice. Until the person has chosen, the ones
 *   of the model's CDE project and the open ones. A dictionary api/bsdd keeps out is never among them (B-60.1, B-227).
 * - The language: the app's where the dictionary has it, else the dictionary's own.
 * - A class as set_classification: its code, name, address and the dictionary's name, edition, publisher and address. The name in the
 *   file is the dictionary's own, whatever language it was shown in, so that the file and bSDD agree.
 * - What a property of bSDD may be written as for a thing: in the set bSDD names, by IFC's template for the thing's class where the set
 *   is IFC's, with bSDD's allowed values among the template's; in a set of the dictionary's own by bSDD's data type and unit. A property
 *   without a set, an attribute, a quantity and a set of IFC's that is not of the class are named with the reason, never put elsewhere.
 * - Its value tried against its kind, bounds, allowed values and pattern before it becomes a step.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/bsdd-class', ['api/bsdd', 'data/bsdd-ids', 'platform/storage/idb'], (bsdd, maker, idb) => {
    const ADDRESS = /^https?:\/\/identifier\.buildingsmart\.org\/uri\//i;
    const SETTING = (id) => `bsdd:model:${id}`;
    const clean = (uri) => String(uri || '').trim().replace(/\/+$/, '');
    const text = (v) => (v === null || v === undefined ? '' : String(v)).trim();

    // -- the dictionaries of a model
    /**
     * The bSDD dictionaries a model has: its systems with an address in bSDD, and those the addresses of its classes lie in.
     * @param {any} tree data/class-library.classesOf @returns {Array<{uri: string, name: string, version: string}>}
     */
    function modelDictionaries(tree) {
      const out = new Map();
      const put = (uri, sys) => { const at = clean(uri); if (ADDRESS.test(at) && !out.has(at)) out.set(at, { uri: at, name: text(sys && sys.name) || at.split('/').slice(-2)[0], version: text(sys && sys.edition) || at.split('/').pop() || '' }); };
      for (const s of (tree && tree.systems) || []) put(s.uri, s);
      for (const c of (tree && tree.classes) || []) { const m = /^(.*)\/class\//.exec(text(c.uri)); if (m) put(m[1], tree.systems[c.system]); }
      return Array.from(out.values());
    }
    /** The dictionaries chosen for the model's CDE project (ui/api/profile-card). @param {any} ds */
    async function projectDictionaries(ds) {
      const cde = ds && ds.source && ds.source.cde;
      if (!cde || !cde.connectorId || !cde.projectId) return [];
      const saved = await idb.getSetting(`profile:${cde.connectorId}:${cde.projectId}`, null);
      return saved && Array.isArray(saved.dictionaries) ? saved.dictionaries : [];
    }
    /**
     * The dictionaries used for a model, by name: `own` the ones the model has. @param {{id: string, ds?: any, tree?: any}} model
     * @returns {Promise<Array<{uri: string, name: string, version: string, own: boolean}>>}
     */
    async function chosen(model) {
      const own = modelDictionaries(model.tree);
      const saved = await idb.getSetting(SETTING(model.id), null);
      const picked = saved && Array.isArray(saved.dictionaries) ? saved.dictionaries : (await projectDictionaries(model.ds)).concat(bsdd.OPEN_DICTIONARIES);
      const out = new Map();
      for (const d of own) out.set(d.uri, Object.assign({ own: true }, d));
      for (const d of picked) if (!out.has(clean(d.uri))) out.set(clean(d.uri), { uri: clean(d.uri), name: text(d.name), version: text(d.version) || clean(d.uri).split('/').pop() || '', own: false });
      return Array.from(out.values()).filter((d) => !bsdd.lockedBy(d.uri)).sort((a, b) => a.name.localeCompare(b.name));
    }
    /** The person's choice for the model saved. @param {string} id @param {Array<{uri: string, name: string, version?: string}>} list */
    const choose = (id, list) => idb.setSetting(SETTING(id), { dictionaries: list.filter((d) => !bsdd.lockedBy(d.uri)).map((d) => ({ uri: clean(d.uri), name: d.name, version: d.version || '' })) });

    // -- the language
    const NAMES = { sv: ['sv'], en: ['en'], da: ['da'], de: ['de'], nb: ['nb', 'no'], nn: ['nn', 'nb', 'no'], fi: ['fi'], is: ['is'] };
    /**
     * The code to ask bSDD with for the app's language, '' for the dictionary's own, with the language that comes back.
     * @param {{languages?: string[], language?: string}|null} dictionary @param {string} app the app's language
     * @returns {{code: string, tag: string}} tag: the language's code as the browser names languages
     */
    function languageOf(dictionary, app) {
      const all = (dictionary && dictionary.languages) || []; const own = text(dictionary && dictionary.language);
      for (const word of NAMES[app] || [app]) {
        if (own.toLowerCase().split('-')[0] === word) return { code: '', tag: own };
        const hit = all.find((l) => l.toLowerCase().split('-')[0] === word);
        if (hit) return { code: hit, tag: hit };
      }
      return { code: '', tag: own };
    }

    // -- a class
    /** The IFC classes bSDD may name for a thing: its class, with its predefined type, and the class a type is the type of. @param {string} cls @param {string} [predefined] */
    function ifcNames(cls, predefined) {
      const occurrence = cls.replace(/StandardCase$/, '').replace(/(Type|Style)$/, '');
      const pre = text(predefined); const typed = pre && !/^(NOTDEFINED|USERDEFINED)$/.test(pre) ? [occurrence + pre] : [];
      return Array.from(new Set([occurrence, ...typed, cls]));
    }
    /**
     * The fields of set_classification for a class of bSDD. @param {any} cls api/bsdd.classOf, in the dictionary's own language
     * @param {any} dictionary api/bsdd.dictionaries' entry @param {boolean} parents whether the classes above it come along
     */
    function classArgs(cls, dictionary, parents) {
      const args = Object.assign(systemArgs(dictionary), { code: cls.code || null, name: cls.name || cls.code, uri: cls.uri });
      if (parents && cls.parents.length) args.parents = cls.parents;
      return args;
    }
    /** The fields that name a dictionary as a classification system. @param {any} d */
    const systemArgs = (d) => Object.assign({ system: d.name }, d.version ? { edition: d.version } : {}, d.organization ? { source: d.organization } : {}, { dictionary_uri: clean(d.uri) });
    /**
     * The classes a class corresponds to in the other dictionaries of the model, the closest relation first.
     * @param {Array<{type: string, uri: string, name: string, dictionaryUri: string}>} relations api/bsdd.relationsOf
     * @param {string} from the class's dictionary @param {Array<{uri: string, name: string}>} dictionaries the model's
     */
    function corresponding(relations, from, dictionaries) {
      const near = ['IsEqualTo', 'IsSynonymOf', 'HasReference'];
      const rank = (type) => (near.includes(type) ? near.indexOf(type) : near.length);
      return relations.map((r) => Object.assign({}, r, { dictionary: dictionaries.find((d) => d.uri === clean(r.dictionaryUri)) || null }))
        .filter((r) => r.dictionary && clean(r.dictionaryUri) !== clean(from) && !bsdd.lockedBy(r.uri) && !/^(IsParentOf|IsChildOf|HasPart|IsPartOf)$/.test(r.type))
        .sort((a, b) => rank(a.type) - rank(b.type) || a.name.localeCompare(b.name));
    }

    // -- a property
    /** The measures the core takes in metres, square metres, cubic metres and degrees, by the units bSDD gives them in. */
    const MEASURES = [
      { measure: 'IfcLengthMeasure', types: /^Ifc(PositiveLength|NonNegativeLength|Length)Measure$/, units: ['m', 'dm', 'cm', 'mm', 'km'] },
      { measure: 'IfcAreaMeasure', types: /^IfcAreaMeasure$/, units: ['m2', 'm²', 'cm2', 'cm²', 'mm2', 'mm²'] },
      { measure: 'IfcVolumeMeasure', types: /^IfcVolumeMeasure$/, units: ['m3', 'm³', 'dm3', 'dm³', 'l'] },
      { measure: 'IfcPlaneAngleMeasure', types: /^Ifc(PositivePlaneAngle|PlaneAngle)Measure$/, units: ['°', 'deg'] },
    ];
    const scaleOf = (unit, type) => (unit === '°' || unit === 'deg' ? { factor: 1, add: 0, measure: 'IfcPlaneAngleMeasure', kind: '' } : maker.unitOf(unit, type));
    /**
     * The measure of a number that the core writes as it is given, in the project's own unit of it: the measure and that unit, or null
     * where the property has no unit the app knows, or the project's cannot be told in numbers.
     * @param {any} p @param {((kind: string) => {factor: number, add: number}|null)|undefined} unitIn
     */
    function otherMeasure(p, unitIn) {
      const row = maker.UNITS.find((x) => x[0].toLowerCase() === p.ifcType.toLowerCase());
      const scale = p.unit ? maker.unitOf(p.unit, p.ifcType) : null;
      if (!unitIn || (p.ifcType && !row && !/^Ifc(Real|Numeric|Integer)/i.test(p.ifcType)) || (p.unit ? !scale || !scale.measure : !row)) return null;
      const measure = scale ? scale.measure : /** @type {any} */ (row)[0];
      if ((row && row[0] !== measure) || MEASURES.some((m) => m.measure === measure)) return null;
      // A level in dB is of a sound's pressure or its power: only the dictionary's own data type can say which.
      if (!row && /^IfcSound/.test(measure)) return null;
      const kind = scale ? scale.kind : /** @type {any} */ (row)[1]; const to = unitIn(kind);
      return to ? { measure, to, unit: p.unit || Object.keys(/** @type {any} */ (row)[2])[0] } : null;
    }
    /**
     * The project's units as planOf asks for them: a kind's unit in SI, SI itself where the project has none, null where it cannot be told
     * or the files have different ones. @param {Array<Array<{kind: string, symbol: string, factor: number|null}>>} files data/model-basis's units per file
     */
    const unitsIn = (files) => (kind) => {
      const all = files.map((units) => { const u = units.find((x) => x.kind === kind); return !u ? { factor: 1, add: 0 } : u.symbol === '°C' ? { factor: 1, add: 273.15 } : u.factor ? { factor: u.factor, add: 0 } : null; });
      const first = all[0] || null;
      return first && all.every((x) => x && x.add === first.add && Math.abs(x.factor / first.factor - 1) < 1e-9) ? first : null;
    };
    /** Whether a set is one of buildingSMART's own names. */
    const reserved = (set) => /^(pset|qto)_/i.test(set);
    /**
     * How a property of bSDD is written on a thing, or why it is not.
     * @param {any} p a property of api/bsdd @param {{templates: any[], held?: string[], blocked?: (set: string, name: string) => boolean, templated?: boolean, several?: boolean, units?: (kind: string) => {factor: number, add: number}|null}} thing
     *   templates: IFC's and the model's own for its class; held: the names of all the model's own; blocked: what the app sets itself;
     *   templated: whether a template can be given to a set of its own (IFC4 and later, not a material's or a profile's); several: the things
     *   lie in several files, and a template that some of them have is left as it is; units: the project's (unitsIn)
     * @returns {{pset: string, name: string, own: boolean, field: any, why: ''|'noset'|'attribute'|'quantity'|'notclass'|'notset'|'app'|'kind'}} field: {kind,
     *   values, unit, description, from and to (the field's unit and the one the core takes), measure (of a set of its own)}
     */
    function planOf(p, thing) {
      const pset = text(p.propertySet); const name = maker.nameOf(p);
      const out = (why, field = null, own = false) => ({ pset, name, own, field, why });
      if (!pset || pset === 'undefined_set') return out('noset');
      if (/^attributes$/i.test(pset)) return out('attribute');
      if (/^qto_/i.test(pset)) return out('quantity');
      const tpl = (thing.templates || []).find((x) => x.name === pset);
      if (tpl) {
        const q = (tpl.properties || []).find((x) => x.name === name);
        if (thing.blocked && thing.blocked(pset, name)) return out('app');
        if (q) {
          if (!['text', 'number', 'boolean', 'enum', 'any'].includes(q.kind || 'text')) return out('kind');
          const both = (q.values || []).filter((v) => p.values.includes(v));
          const values = q.kind === 'enum' ? (both.length ? both : q.values || []) : q.kind === 'text' || !q.kind ? p.values : [];
          return out('', { kind: values.length ? 'enum' : q.kind || 'text', values, unit: q.unit || '', description: p.description || q.description || '', from: q.unit ? scaleOf(q.unit, p.ifcType) : null, to: null, measure: null });
        }
        if (reserved(pset)) return out('notset');
      } else if (reserved(pset) || (thing.held || []).some((n) => n.toLowerCase() === pset.toLowerCase())) return out('notclass');
      if (p.valueKind && !/^single$/i.test(p.valueKind)) return out('kind');
      const type = p.dataType.toLowerCase(); const number = /^(real|integer|number)$/.test(type);
      const plain = thing.templated === false || (thing.several && (thing.held || []).includes(pset));
      const known = plain || !number ? null : MEASURES.find((m) => (p.ifcType ? m.types.test(p.ifcType) : p.unit && m.units.includes(p.unit)) && (!p.unit || m.units.includes(p.unit)));
      const other = plain || !number || known ? null : otherMeasure(p, thing.units);
      const measure = known ? known.measure : other ? other.measure : !plain && type === 'integer' ? 'IfcInteger' : null;
      const unit = p.unit || (known ? known.units[0] : other ? other.unit : '');
      return out('', { kind: type === 'boolean' ? 'boolean' : p.values.length ? 'enum' : number ? 'number' : 'text', values: type === 'boolean' ? [] : p.values, unit, description: p.description, from: number ? scaleOf(unit, p.ifcType) : null, to: known ? { factor: 1, add: 0 } : other ? other.to : null, measure, own: true, tpl: tpl || null }, true);
    }
    const numberOf = (v) => { const x = text(v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return x && /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(x) ? Number(x) : NaN; };
    /** A number in the property's unit as it is in the field's; null where that cannot be told. @param {any} p @param {any} field @param {number} n */
    function inField(p, field, n) {
      if (field.own || !p.unit || p.unit === field.unit) return n;
      const from = scaleOf(p.unit, p.ifcType);
      return from && field.from && from.measure === field.from.measure ? maker.convert(n, from, field.from) : null;
    }
    /** What the value may be, in the field's unit where it is known: {min, max, above, below} and the pattern. @param {any} p @param {any} field */
    function limitsOf(p, field) {
      const of = (v) => (v === undefined ? null : inField(p, field, Number(v)));
      return { min: of(p.bounds.minInclusive), above: of(p.bounds.minExclusive), max: of(p.bounds.maxInclusive), below: of(p.bounds.maxExclusive), pattern: p.pattern };
    }
    /**
     * A typed value as set_properties takes it, or what is wrong with it: 'number', 'integer', 'bounds', 'values' or 'pattern'.
     * @param {any} p @param {any} field planOf's @param {string} raw @param {any} [shown] the field the value was typed in, when it is another file's:
     *   its number is turned into this one's unit, and 'unit' says that it cannot be @returns {{value?: any, error?: string}}
     */
    function valueOf(p, field, raw, shown = field) {
      const v = text(raw);
      if (field.kind === 'boolean') return /^(true|1|yes)$/i.test(v) ? { value: true } : /^(false|0|no)$/i.test(v) ? { value: false } : { error: 'values' };
      const numeric = field.kind === 'number' || (field.own && /^(real|integer|number)$/i.test(p.dataType));
      if (field.kind === 'enum' && !field.values.includes(v)) return { error: 'values' };
      if (!numeric) {
        if (p.pattern) { let re = null; try { re = new RegExp(`^(?:${p.pattern})$`, 'u'); } catch (_e) { re = null; } if (re && !re.test(v)) return { error: 'pattern' }; }
        return { value: v };
      }
      const typed = numberOf(v);
      if (!Number.isFinite(typed)) return { error: 'number' };
      const same = shown.unit === field.unit;
      if (!same && !(shown.from && field.from && shown.from.measure === field.from.measure)) return { error: 'unit' };
      const n = same ? typed : maker.convert(typed, shown.from, field.from);
      if (/^integer$/i.test(p.dataType) && !Number.isInteger(n)) return { error: 'integer' };
      const l = limitsOf(p, field);
      if ((l.min !== null && n < l.min) || (l.above !== null && n <= l.above) || (l.max !== null && n > l.max) || (l.below !== null && n >= l.below)) return { error: 'bounds' };
      // The core takes lengths, areas and volumes in metres and other measures in the project's unit; a number without a measure stays as it is.
      return { value: field.to && field.from ? maker.convert(n, field.from, field.to) : n };
    }
    /** The value bSDD has for the property beforehand, as the field shows it; '' when it has none the field takes. @param {any} p @param {any} field */
    function givenValue(p, field) {
      const v = text(p.value);
      if (!v) return '';
      if (field.kind === 'boolean') return /^(true|1|yes)$/i.test(v) ? 'true' : 'false';
      if (field.kind === 'enum') return field.values.includes(v) ? v : '';
      if (field.kind !== 'number' || field.own) return v;
      const n = numberOf(v); const x = !p.unit || p.unit === field.unit ? v : Number.isFinite(n) ? inField(p, field, n) : null;
      return x === null ? '' : String(x);
    }

    /**
     * The steps that write properties: one set_properties per thing and set, before it a template of the model's own where a set of the
     * dictionary's holds a measure or a whole number, which the file would else have as a bare number.
     * @param {Array<{target: any, plan: any, value: any}>} rows target: {ids}, {materials} or {profiles}
     * @param {number} [most] the most ids of a step
     */
    function propertySteps(rows, most = 500) {
      const steps = []; const templates = new Map(); const sets = new Map();
      for (const { target, plan, value } of rows) {
        const f = plan.field;
        if (plan.own && f.measure) {
          if (!templates.has(plan.pset)) templates.set(plan.pset, { tpl: f.tpl, properties: new Map() });
          templates.get(plan.pset).properties.set(plan.name, { name: plan.name, description: f.description ? f.description.replace(/\s+/g, ' ').slice(0, 1000) : null, measure: f.measure, values: null });
        }
        const key = JSON.stringify([target, plan.pset]);
        if (!sets.has(key)) sets.set(key, { target, pset: plan.pset, properties: new Map() });
        sets.get(key).properties.set(plan.name, value);
      }
      for (const [name, x] of templates) {
        const now = x.tpl;  // changed in place: whom it applies to stays as the model has it
        steps.push({ tool: 'define_pset_template', args: { name, description: null, applicable_entity: now && now.applicable ? now.applicable.split(',').map((c) => c.trim()).filter(Boolean) : null, template_type: (now && now.template_type) || null, library: null, properties: Array.from(x.properties.values()) } });
      }
      // The same values in the same set on elements of several classes are one step.
      const same = new Map();
      for (const { target, pset, properties } of sets.values()) {
        const list = Array.from(properties, ([name, value]) => ({ name, value }));
        const key = JSON.stringify([target.ids ? '' : target, pset, list]); const had = same.get(key);
        if (had && target.ids) had.target = { ids: had.target.ids.concat(target.ids) }; else same.set(key, { target, pset, list });
      }
      for (const { target, pset, list } of same.values()) {
        if (!target.ids) { steps.push({ tool: 'set_properties', args: Object.assign({}, target, { pset, properties: list }) }); continue; }
        for (let i = 0; i < target.ids.length; i += most) steps.push({ tool: 'set_properties', args: { ids: target.ids.slice(i, i + most), pset, properties: list } });
      }
      return steps;
    }

    return { ADDRESS, modelDictionaries, chosen, choose, languageOf, ifcNames, classArgs, systemArgs, corresponding, unitsIn, planOf, limitsOf, valueOf, givenValue, propertySteps };
  });
})();
