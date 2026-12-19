// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Schedules of a model (K6): a door schedule, a room schedule, a wall schedule … as a definition kept in the recipe of the dataset
 * it makes, never in the IFC file (IfcTable could only be carried by a property set or a constraint of the app's own). The
 * definition has the format `dataspatium-schedule/1`:
 * - `applicability`: which elements, written as IDS 1.0's applicability, one facet per item, every facet must hold:
 *   `{entity: {name, predefinedType}}`, `{attribute: {name, value}}`, `{property: {propertySet, baseName, value}}`,
 *   `{classification: {system, value}}`, `{material: {value}}` and `{partOf: {entity: {name, predefinedType}, relation}}`. A value is
 *   a text (IDS's simpleValue) or a restriction: `{enumeration: [...]}`, `{pattern: '...'}` or bounds (`minInclusive`, `maxInclusive`,
 *   `minExclusive`, `maxExclusive`). As in IDS, an entity facet names its class exactly, without subclasses.
 * - `columns`: IfcTableColumn's attributes (`Identifier`, `Name`, `Description`, `Unit`) with the path to the value as its
 *   `ReferencePath`, a chain of IfcReference (TypeIdentifier, AttributeIdentifier, InstanceName, InnerReference). A column may
 *   instead give the path as a short text (`path`), which is turned into the chain: `Name`, `Tag`, `OverallWidth` (an attribute),
 *   `class`, `Pset_DoorCommon.FireRating` (a property, from the element or else its type), `Qto_DoorBaseQuantities.Width` (a
 *   quantity), `type.Name`, `type.Pset_DoorTypeCommon.FireRating`, `storey.Name`, `room.Name`, `room.LongName`, `material.Name`,
 *   `material.1.Name` (the material of the first layer, profile, constituent or listed material, its own before its type's; the
 *   chain has IfcReference's ListPositions), `classification.Identification` and `classification.Name`.
 * - `groupBy` (column identifiers: one row per group with the count `antal`), `totals` ({identifier: sum|count|min|max|avg}),
 *   `sortBy` (identifiers, `-` first for descending), `grandTotal` (a last row with the totals) and `omitEmpty` (with groupBy: the
 *   elements whose group columns are all empty are left out, such as doors without a type).
 * - A column's `Decimals` (0–6) rounds its numbers when they are shown, after the sums.
 * Lengths, areas and volumes come in metres, square metres and cubic metres whatever the file's units; a column's `Unit` (mm, cm,
 * dm, m, m², m³) gives them in that unit. Everything is read from the model dataset's tables (data, _properties, _quantities and the
 * raw attributes of _entities), without Python. analysis/quantity-list keeps the definition with the model's version and counts
 * the schedule again when the model changes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/schedule', ['data/datasets', 'data/model'], (datasets, model) => {
    const FORMAT = 'dataspatium-schedule/1';
    const TOOL = 'model:schedule';
    const FACETS = ['entity', 'attribute', 'property', 'classification', 'material', 'partOf'];
    const AGGREGATES = ['sum', 'count', 'min', 'max', 'avg'];
    /** The units a column can ask for, with their size in SI units. */
    const UNITS = { m: 1, dm: 0.1, cm: 0.01, mm: 0.001, 'm²': 1, 'm³': 1 };
    /** The size in SI units of the unit labels the STEP reader writes (data/ifc-step unitInfo), for lengths, areas and volumes. */
    const LABELS = { m: 1, mm: 1e-3, cm: 1e-2, dm: 1e-1, km: 1e3, foot: 0.3048, feet: 0.3048, ft: 0.3048, inch: 0.0254, in: 0.0254,
      'm²': 1, 'mm²': 1e-6, 'cm²': 1e-4, 'dm²': 1e-2, 'square foot': 0.09290304, 'square feet': 0.09290304,
      'm³': 1, 'mm³': 1e-9, 'cm³': 1e-6, 'dm³': 1e-3, 'cubic foot': 0.028316846592, 'cubic feet': 0.028316846592 };
    const QUANTITY_SET = /^Qto_|quantit/i;
    const t = (k, p) => D.t(k, p);
    const fail = (key, params) => new Error(t(key, params));

    // ---- paths ----------------------------------------------------------------------------------------------------------
    /**
     * A path's short text as what it reads: {kind: class|attr|property|quantity|typeattr|typeprop|storey|room|material|materialitem|classification,
     * set?, name?, index?}. @param {string} text @returns {{kind: string, set?: string, name?: string, index?: number}}
     */
    function parsePath(text) {
      const s = String(text === null || text === undefined ? '' : text).trim();
      const parts = s.split('.');
      const head = parts[0];
      const tail = parts.slice(1).join('.');
      if (s === 'class') return { kind: 'class' };
      if (parts.length === 1 && /^[A-Za-z]\w*$/.test(s)) return { kind: 'attr', name: s };
      if (head === 'type') {
        if (parts.length === 2 && /^[A-Za-z]\w*$/.test(parts[1])) return { kind: 'typeattr', name: parts[1] };
        if (parts.length >= 3 && parts[1] && parts.slice(2).join('.')) return { kind: 'typeprop', set: parts[1], name: parts.slice(2).join('.') };
      } else if (head === 'storey') { if (tail === 'Name') return { kind: 'storey', name: tail }; }
      else if (head === 'room') { if (tail === 'Name' || tail === 'LongName') return { kind: 'room', name: tail }; }
      else if (head === 'material') {
        if (tail === 'Name') return { kind: 'material', name: tail };
        const m = /^([1-9][0-9]?)\.Name$/.exec(tail);
        if (m) return { kind: 'materialitem', index: Number(m[1]), name: 'Name' };
      }
      else if (head === 'classification') { if (tail === 'Identification' || tail === 'Name') return { kind: 'classification', name: tail }; }
      else if (parts.length >= 2 && head && tail) return { kind: QUANTITY_SET.test(head) ? 'quantity' : 'property', set: head, name: tail };
      throw fail('schedule.err.path', { path: s });
    }
    /** The short text of a path. @param {{kind: string, set?: string, name?: string, index?: number}} p @returns {string} */
    function textOf(p) {
      if (p.kind === 'class') return 'class';
      if (p.kind === 'materialitem') return `material.${p.index}.${p.name}`;
      if (p.kind === 'attr') return String(p.name);
      if (p.kind === 'property' || p.kind === 'quantity') return `${p.set}.${p.name}`;
      if (p.kind === 'typeattr') return `type.${p.name}`;
      if (p.kind === 'typeprop') return `type.${p.set}.${p.name}`;
      return `${p.kind}.${p.name}`;
    }
    /** The chain under IsDefinedBy or HasPropertySets to a property or a quantity in its set. */
    const inSet = (quantity, set, name) => (quantity
      ? { TypeIdentifier: 'IfcElementQuantity', InstanceName: set, AttributeIdentifier: 'Quantities', InnerReference: { InstanceName: name } }
      : { TypeIdentifier: 'IfcPropertySet', InstanceName: set, AttributeIdentifier: 'HasProperties', InnerReference: { InstanceName: name, AttributeIdentifier: 'NominalValue' } });
    const typed = (inner) => ({ AttributeIdentifier: 'IsTypedBy', InnerReference: { TypeIdentifier: 'IfcRelDefinesByType', AttributeIdentifier: 'RelatingType', InnerReference: inner } });
    /**
     * A path as IfcTableColumn.ReferencePath: a chain of IfcReference relative to the element, as IFC4 has it (IsTypedBy, the inverse
     * attributes). @param {{kind: string, set?: string, name?: string, index?: number}} p @returns {any}
     */
    function referenceOf(p) {
      switch (p.kind) {
        case 'class': return {};
        case 'attr': return { AttributeIdentifier: p.name };
        case 'property': case 'quantity':
          return { AttributeIdentifier: 'IsDefinedBy', InnerReference: { TypeIdentifier: 'IfcRelDefinesByProperties', AttributeIdentifier: 'RelatingPropertyDefinition', InnerReference: inSet(p.kind === 'quantity', p.set, p.name) } };
        case 'typeattr': return typed({ AttributeIdentifier: p.name });
        case 'typeprop': return typed({ AttributeIdentifier: 'HasPropertySets', InnerReference: inSet(false, p.set, p.name) });
        case 'storey': case 'room':
          return { AttributeIdentifier: 'ContainedInStructure', InnerReference: { TypeIdentifier: 'IfcRelContainedInSpatialStructure', AttributeIdentifier: 'RelatingStructure', InnerReference: { TypeIdentifier: p.kind === 'storey' ? 'IfcBuildingStorey' : 'IfcSpace', AttributeIdentifier: p.name } } };
        case 'material': return { AttributeIdentifier: 'HasAssociations', InnerReference: { TypeIdentifier: 'IfcRelAssociatesMaterial', AttributeIdentifier: 'RelatingMaterial', InnerReference: { AttributeIdentifier: p.name } } };
        // The set's n-th item (a layer, a profile, a constituent or a listed material) and its material.
        case 'materialitem': return { AttributeIdentifier: 'HasAssociations', InnerReference: { TypeIdentifier: 'IfcRelAssociatesMaterial', AttributeIdentifier: 'RelatingMaterial', InnerReference: { ListPositions: [p.index], InnerReference: { AttributeIdentifier: 'Material', InnerReference: { AttributeIdentifier: p.name } } } } };
        case 'classification': return { AttributeIdentifier: 'HasAssociations', InnerReference: { TypeIdentifier: 'IfcRelAssociatesClassification', AttributeIdentifier: 'RelatingClassification', InnerReference: { TypeIdentifier: 'IfcClassificationReference', AttributeIdentifier: p.name } } };
        default: throw fail('schedule.err.path', { path: textOf(p) });
      }
    }
    /** What a ReferencePath reads, for the chains referenceOf writes. @param {any} ref @returns {{kind: string, set?: string, name?: string, index?: number}} */
    function fromReference(ref) {
      const s = [];
      for (let r = ref, n = 0; r && typeof r === 'object' && n < 8; r = r.InnerReference, n++) s.push({ T: r.TypeIdentifier || '', A: r.AttributeIdentifier || '', I: r.InstanceName || '', L: Array.isArray(r.ListPositions) ? r.ListPositions : null });
      const at = (i) => s[i] || { T: '', A: '', I: '', L: null };
      const bad = () => fail('schedule.err.reference', { path: JSON.stringify(ref || null).slice(0, 200) });
      if (!s.length) throw bad();
      if (s.length === 1) return at(0).A ? { kind: 'attr', name: at(0).A } : { kind: 'class' };
      const a = at(0).A;
      if (a === 'IsDefinedBy' && s.length === 4 && at(1).A === 'RelatingPropertyDefinition' && at(2).I && at(3).I) return { kind: at(2).T === 'IfcElementQuantity' ? 'quantity' : 'property', set: at(2).I, name: at(3).I };
      if (a === 'IsTypedBy' && at(1).A === 'RelatingType') {
        if (s.length === 3 && at(2).A) return { kind: 'typeattr', name: at(2).A };
        if (s.length === 5 && at(2).A === 'HasPropertySets' && at(3).I && at(4).I) return { kind: 'typeprop', set: at(3).I, name: at(4).I };
      }
      if (a === 'ContainedInStructure' && s.length === 3 && at(1).A === 'RelatingStructure') return parsePath((at(2).T === 'IfcSpace' ? 'room.' : 'storey.') + at(2).A);
      if (a === 'HasAssociations' && s.length === 5 && at(1).T === 'IfcRelAssociatesMaterial' && at(2).L && at(2).L.length === 1 && at(3).A === 'Material') return parsePath(`material.${at(2).L[0]}.${at(4).A}`);
      if (a === 'HasAssociations' && s.length === 3) {
        if (at(1).T === 'IfcRelAssociatesMaterial') return parsePath('material.' + at(2).A);
        if (at(1).T === 'IfcRelAssociatesClassification') return parsePath('classification.' + at(2).A);
      }
      throw bad();
    }

    // ---- the definition -------------------------------------------------------------------------------------------------
    /** A column's identifier: lower case letters, digits and underscores. */
    function identifierOf(text) {
      const s = String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
      return !s ? 'kolumn' : (/^[0-9]/.test(s) ? 'k_' + s : s);
    }
    /** A facet as IDS has it, checked: exactly one of the facets, with what it needs. */
    function facetOf(f, i) {
      const keys = f && typeof f === 'object' && !Array.isArray(f) ? Object.keys(f).filter((k) => FACETS.includes(k)) : [];
      const bad = () => fail('schedule.err.facet', { n: i + 1 });
      if (keys.length !== 1) throw bad();
      const kind = keys[0]; const body = f[kind];
      if (!body || typeof body !== 'object') throw bad();
      const has = (v) => v !== undefined && v !== null && v !== '';
      if (kind === 'entity' && !has(body.name)) throw bad();
      if (kind === 'attribute' && !has(body.name)) throw bad();
      if (kind === 'property' && (!has(body.propertySet) || !has(body.baseName))) throw bad();
      if (kind === 'partOf' && (!body.entity || !has(body.entity.name))) throw bad();
      return { [kind]: JSON.parse(JSON.stringify(body)) };
    }
    /**
     * A definition checked and in the form kept in the recipe: the columns with their ReferencePath (short paths made into chains),
     * unique identifiers, and only groups, totals and sorting by columns that exist. Accepts the JSON text too.
     * @param {any} input @returns {any}
     */
    function normalise(input) {
      let d = input;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch (err) { throw fail('schedule.err.json', { message: String((err && err.message) || err) }); } }
      if (!d || typeof d !== 'object' || Array.isArray(d)) throw fail('schedule.err.definition');
      const applicability = (Array.isArray(d.applicability) ? d.applicability : []).map(facetOf);
      if (!Array.isArray(d.columns) || !d.columns.length) throw fail('schedule.err.columns');
      const seen = new Set();
      const columns = d.columns.map((c) => {
        if (!c || typeof c !== 'object') throw fail('schedule.err.columns');
        const p = c.ReferencePath ? fromReference(c.ReferencePath) : parsePath(c.path);
        let id = identifierOf(c.Identifier || c.Name || textOf(p));
        for (let n = 2; seen.has(id) || id === 'antal'; n++) id = identifierOf(c.Identifier || c.Name || textOf(p)) + '_' + n;
        seen.add(id);
        if (c.Unit !== undefined && c.Unit !== null && c.Unit !== '' && !Object.prototype.hasOwnProperty.call(UNITS, c.Unit)) throw fail('schedule.err.unit', { unit: String(c.Unit), units: Object.keys(UNITS).join(', ') });
        const has = (v) => v !== undefined && v !== null && v !== '';
        if (has(c.Decimals) && !(Number.isInteger(Number(c.Decimals)) && Number(c.Decimals) >= 0 && Number(c.Decimals) <= 6)) throw fail('schedule.err.decimals', { value: String(c.Decimals) });
        const out = { Identifier: id, Name: String(c.Name || id) };
        if (c.Description) out.Description = String(c.Description);
        if (c.Unit) out.Unit = String(c.Unit);
        if (has(c.Decimals)) out.Decimals = Number(c.Decimals);
        out.ReferencePath = referenceOf(p);
        return out;
      });
      const ids = new Set(columns.map((c) => c.Identifier));
      const known = (x) => ids.has(String(x).replace(/^-/, ''));
      const totals = {};
      for (const [k, v] of Object.entries(d.totals && typeof d.totals === 'object' ? d.totals : {})) if (ids.has(k) && AGGREGATES.includes(v)) totals[k] = v;
      const out = {
        format: FORMAT, name: String(d.name || ''), applicability, columns,
        groupBy: (Array.isArray(d.groupBy) ? d.groupBy : []).map(String).filter((x) => ids.has(x)),
        totals,
        sortBy: (Array.isArray(d.sortBy) ? d.sortBy : []).map(String).filter(known),
        grandTotal: !!d.grandTotal,
      };
      if (d.omitEmpty && out.groupBy.length) out.omitEmpty = true;
      return out;
    }
    /** A definition for writing by hand: the columns with their short path instead of the chain. @param {any} def */
    function compact(def) {
      const d = normalise(def);
      return Object.assign({}, d, { columns: d.columns.map((c) => {
        const out = { Identifier: c.Identifier, Name: c.Name };
        if (c.Description) out.Description = c.Description;
        if (c.Unit) out.Unit = c.Unit;
        if (c.Decimals !== undefined) out.Decimals = c.Decimals;
        out.path = textOf(fromReference(c.ReferencePath));
        return out;
      }) });
    }

    /** The app's own schedules, with their words in the language shown. */
    const TEMPLATES = {
      doors: () => ({ name: t('schedule.template.doors'), applicability: [{ entity: { name: 'IFCDOOR' } }], columns: [
        { Identifier: 'nr', Name: t('schedule.col.number'), path: 'Tag' },
        { Identifier: 'typ', Name: t('schedule.col.type'), path: 'type.Name' },
        { Identifier: 'bredd', Name: t('schedule.col.width'), Unit: 'mm', path: 'OverallWidth' },
        { Identifier: 'hojd', Name: t('schedule.col.height'), Unit: 'mm', path: 'OverallHeight' },
        { Identifier: 'vaning', Name: t('schedule.col.storey'), path: 'storey.Name' },
        { Identifier: 'rum', Name: t('schedule.col.room'), path: 'room.Name' },
        { Identifier: 'brandklass', Name: t('schedule.col.fire'), path: 'Pset_DoorCommon.FireRating' }], sortBy: ['vaning', 'nr'] }),
      windows: () => ({ name: t('schedule.template.windows'), applicability: [{ entity: { name: 'IFCWINDOW' } }], columns: [
        { Identifier: 'nr', Name: t('schedule.col.number'), path: 'Tag' },
        { Identifier: 'typ', Name: t('schedule.col.type'), path: 'type.Name' },
        { Identifier: 'bredd', Name: t('schedule.col.width'), Unit: 'mm', path: 'OverallWidth' },
        { Identifier: 'hojd', Name: t('schedule.col.height'), Unit: 'mm', path: 'OverallHeight' },
        { Identifier: 'vaning', Name: t('schedule.col.storey'), path: 'storey.Name' },
        { Identifier: 'rum', Name: t('schedule.col.room'), path: 'room.Name' },
        { Identifier: 'u_varde', Name: t('schedule.col.uvalue'), path: 'Pset_WindowCommon.ThermalTransmittance' }], sortBy: ['vaning', 'nr'] }),
      rooms: () => ({ name: t('schedule.template.rooms'), applicability: [{ entity: { name: 'IFCSPACE' } }], columns: [
        { Identifier: 'nr', Name: t('schedule.col.number'), path: 'Name' },
        { Identifier: 'namn', Name: t('schedule.col.name'), path: 'LongName' },
        { Identifier: 'vaning', Name: t('schedule.col.storey'), path: 'storey.Name' },
        { Identifier: 'area', Name: t('schedule.col.area'), Unit: 'm²', path: 'Qto_SpaceBaseQuantities.NetFloorArea' }],
        totals: { area: 'sum' }, sortBy: ['vaning', 'nr'], grandTotal: true }),
      walls: () => ({ name: t('schedule.template.walls'), applicability: [{ entity: { name: { enumeration: ['IFCWALL', 'IFCWALLSTANDARDCASE'] } } }], columns: [
        { Identifier: 'typ', Name: t('schedule.col.type'), path: 'type.Name' },
        { Identifier: 'langd', Name: t('schedule.col.length'), Unit: 'm', path: 'Qto_WallBaseQuantities.Length' },
        { Identifier: 'area', Name: t('schedule.col.area'), Unit: 'm²', path: 'Qto_WallBaseQuantities.NetSideArea' },
        { Identifier: 'volym', Name: t('schedule.col.volume'), Unit: 'm³', path: 'Qto_WallBaseQuantities.NetVolume' }],
        groupBy: ['typ'], totals: { langd: 'sum', area: 'sum', volym: 'sum' }, sortBy: ['typ'], grandTotal: true }),
    };
    /** One of the app's schedules, checked. @param {string} name doors, windows, rooms or walls */
    const template = (name) => normalise((TEMPLATES[name] || TEMPLATES.doors)());

    // ---- values ---------------------------------------------------------------------------------------------------------
    /** Whether a text value (IDS's simpleValue) equals a value from the model: numbers within a millionth, booleans in any case. */
    function same(expected, a) {
      const e = String(expected);
      if (typeof a === 'number') { const n = Number(e); return e.trim() !== '' && Number.isFinite(n) && Math.abs(n - a) <= 1e-6 * Math.max(1, Math.abs(n)); }
      const s = String(a);
      if (/^(true|false)$/i.test(e) && /^(true|false)$/i.test(s)) return e.toLowerCase() === s.toLowerCase();
      return s === e;
    }
    const patterns = new Map();
    function patternOf(p) {
      if (!patterns.has(p)) { try { patterns.set(p, new RegExp('^(?:' + p + ')$', 'u')); } catch (_err) { throw fail('schedule.err.pattern', { pattern: p }); } }
      return patterns.get(p);
    }
    /** One value against an IDS value: a text, an enumeration, a pattern or bounds. */
    function one(v, a) {
      if (a === null || a === undefined || a === '') return false;
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return same(v, a);
      if (!v || typeof v !== 'object') return false;
      if (Array.isArray(v.enumeration)) return v.enumeration.some((x) => same(x, a));
      if (typeof v.pattern === 'string') return patternOf(v.pattern).test(String(a));
      const n = typeof a === 'number' ? a : Number(a);
      if (!Number.isFinite(n)) return false;
      const lim = (k) => (v[k] === undefined || v[k] === null ? null : Number(v[k]));
      const [gi, li, ge, le] = [lim('minInclusive'), lim('maxInclusive'), lim('minExclusive'), lim('maxExclusive')];
      if (gi === null && li === null && ge === null && le === null) return false;
      return (gi === null || n >= gi) && (li === null || n <= li) && (ge === null || n > ge) && (le === null || n < le);
    }
    /** Whether any of the values meets the IDS value; without a value, whether there is one at all. */
    function matches(v, actual) {
      const list = (Array.isArray(actual) ? actual : [actual]).filter((x) => x !== null && x !== undefined && x !== '');
      if (v === undefined || v === null || v === '') return list.length > 0;
      return list.some((a) => one(v, a));
    }
    /** An IDS value for upper-case names (IFCDOOR, IFCRELAGGREGATES): texts and enumerations in upper case. */
    const upper = (v) => (typeof v === 'string' ? v.toUpperCase() : (v && Array.isArray(v.enumeration) ? Object.assign({}, v, { enumeration: v.enumeration.map((x) => String(x).toUpperCase()) }) : v));
    const round = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : v);

    // ---- STEP attributes as _entities keeps them ------------------------------------------------------------------------
    /** A STEP string as text: UTF-8 read as Latin-1 put right, quotes undoubled and STEP's escapes decoded. */
    function decode(raw) {
      let s = raw;
      if (/[\u0080-ÿ]/.test(s)) {
        try { s = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(Array.from(s, (c) => c.charCodeAt(0) & 255))); } catch (_err) { /* Latin-1 as it is */ }
      }
      s = s.replace(/''/g, "'");
      if (s.indexOf('\\') < 0) return s;
      s = s.replace(/\\X2\\([0-9A-Fa-f]+)\\X0\\/g, (_m, hex) => { let o = ''; for (let i = 0; i + 4 <= hex.length; i += 4) o += String.fromCharCode(parseInt(hex.substr(i, 4), 16)); return o; });
      s = s.replace(/\\X4\\([0-9A-Fa-f]+)\\X0\\/g, (_m, hex) => { let o = ''; for (let i = 0; i + 8 <= hex.length; i += 8) o += String.fromCodePoint(parseInt(hex.substr(i, 8), 16)); return o; });
      s = s.replace(/\\X\\([0-9A-Fa-f]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
      s = s.replace(/\\P[A-I]\\/g, '').replace(/\\S\\(.)/g, (_m, ch) => String.fromCharCode(ch.charCodeAt(0) + 128));
      return s.replace(/\\\\/g, '\\');
    }
    /**
     * The attributes of an entity from its text in _entities (what is inside its parentheses): texts, numbers, null, {r: id},
     * {e: 'ENUM'}, {t: 'IFCLABEL', v} and lists. @param {string} text @returns {any[]}
     */
    function argsOf(text) {
      const s = '(' + String(text || '') + ')';
      let i = 0;
      const ws = () => { while (i < s.length && s.charCodeAt(i) <= 32) i++; };
      function list() {
        i++; const out = []; ws();
        if (s[i] === ')') { i++; return out; }
        while (i < s.length) { out.push(value()); ws(); if (s[i] === ',') { i++; continue; } if (s[i] === ')') i++; break; }
        return out;
      }
      function value() {
        ws();
        const c = s[i];
        if (c === '#') { const j = ++i; while (/[0-9]/.test(s[i] || '')) i++; return { r: Number(s.slice(j, i)) }; }
        if (c === "'") {
          const j = ++i;
          while (i < s.length) { if (s[i] === "'") { if (s[i + 1] === "'") { i += 2; continue; } break; } i++; }
          const raw = s.slice(j, i); i++;
          return decode(raw);
        }
        if (c === '$' || c === '*') { i++; return null; }
        if (c === '.') { const j = ++i; while (i < s.length && s[i] !== '.') i++; const e = s.slice(j, i); i++; return { e }; }
        if (c === '(') return list();
        if (/[0-9+\-]/.test(c || '')) { const j = i++; while (i < s.length && /[0-9.eE+\-]/.test(s[i])) i++; return parseFloat(s.slice(j, i)); }
        if (c === '"') { const j = ++i; while (i < s.length && s[i] !== '"') i++; const hex = s.slice(j, i); i++; return hex; }
        const j = i;
        while (i < s.length && !/[(),\s]/.test(s[i])) i++;
        const name = s.slice(j, i).toUpperCase(); ws();
        if (s[i] === '(') { const inner = list(); return { t: name, v: inner.length === 1 ? inner[0] : inner }; }
        return name ? { t: name, v: null } : null;
      }
      return list();
    }
    /** An attribute's plain value: a text, a number, true or false, an enumeration's name, a list of those; null for references. */
    function plain(v) {
      if (v === null || v === undefined) return null;
      if (Array.isArray(v)) return v.map(plain).filter((x) => x !== null).join(', ') || null;
      if (typeof v === 'object') {
        if (v.e !== undefined) return v.e === 'T' ? true : (v.e === 'F' ? false : (v.e === 'U' ? null : v.e));
        if (v.t !== undefined) return plain(v.v);
        return null;
      }
      return v;
    }
    const ref = (v) => (v && v.r !== undefined ? v.r : null);
    const refs = (v) => (Array.isArray(v) ? v.map(ref).filter((x) => x !== null) : []);
    /** The first enumeration from an attribute on (a PredefinedType; booleans and logicals skipped). */
    const enumFrom = (a, start) => { for (let i = start; i < a.length; i++) { const v = a[i]; if (v && v.e !== undefined && !['T', 'F', 'U'].includes(v.e)) return v.e; } return null; };

    /** Where the direct attributes are, by class, in IFC2X3 and IFC4 alike (the inherited ones of IfcRoot and IfcObject first). */
    const ROOT = { GlobalId: 0, Name: 2, Description: 3, ObjectType: 4 };
    const SPATIAL = /^IFC(SITE|BUILDING|BUILDINGSTOREY|SPACE|EXTERNALSPATIALELEMENT|SPATIALZONE|FACILITY|FACILITYPART|BRIDGE|ROAD|RAILWAY|MARINEFACILITY)/;
    const BY_CLASS = {
      IFCDOOR: { OverallHeight: 8, OverallWidth: 9, PredefinedType: 10, OperationType: 11, UserDefinedOperationType: 12 },
      IFCWINDOW: { OverallHeight: 8, OverallWidth: 9, PredefinedType: 10, PartitioningType: 11, UserDefinedPartitioningType: 12 },
      IFCSTAIRFLIGHT: { NumberOfRisers: 8, NumberOfTreads: 9, RiserHeight: 10, TreadLength: 11, PredefinedType: 12 },
      IFCSPACE: { CompositionType: 8, PredefinedType: 9, ElevationWithFlooring: 10 },
      IFCBUILDINGSTOREY: { CompositionType: 8, Elevation: 9 },
      IFCBUILDING: { CompositionType: 8, ElevationOfRefHeight: 9, ElevationOfTerrain: 10 },
    };
    BY_CLASS.IFCDOORSTANDARDCASE = BY_CLASS.IFCDOOR; BY_CLASS.IFCWINDOWSTANDARDCASE = BY_CLASS.IFCWINDOW;
    const LENGTHS = new Set(['OverallHeight', 'OverallWidth', 'RiserHeight', 'TreadLength', 'ElevationWithFlooring', 'Elevation', 'ElevationOfRefHeight', 'ElevationOfTerrain']);
    /** The position of an occurrence's attribute, -1 for PredefinedType found by its enumeration, null when the class has none. */
    function attributeIndex(cls, name, schema) {
      if (Object.prototype.hasOwnProperty.call(ROOT, name)) return ROOT[name];
      const spatial = SPATIAL.test(cls);
      if (name === (spatial ? 'LongName' : 'Tag')) return 7;
      const own = BY_CLASS[cls];
      // IFC2X3's IfcSpace has InteriorOrExteriorSpace where IFC4 has PredefinedType, and its doors and windows no PredefinedType.
      if (/^IFC2X3/i.test(schema) && (cls === 'IFCSPACE' ? name === 'PredefinedType' : (own && own.PredefinedType === 10 && name !== 'OverallHeight' && name !== 'OverallWidth'))) return null;
      if (own && Object.prototype.hasOwnProperty.call(own, name)) return own[name];
      return name === 'PredefinedType' && !spatial ? -1 : null;
    }
    const TYPE_ATTRS = { Name: 2, Description: 3, ApplicableOccurrence: 4, Tag: 7, ElementType: 8 };
    /** The attributes the element table already has (data/ifc-step: guid, namn, beskrivning, objekttyp, tagg). */
    const IN_TABLE = new Set(['GlobalId', 'Name', 'Description', 'ObjectType', 'Tag', 'LongName']);
    /** The PredefinedType of an entity read from its STEP text. */
    function predefinedOf(x, schema) {
      const idx = attributeIndex(x.cls, 'PredefinedType', schema);
      return idx === null ? null : (idx === -1 ? enumFrom(x.args, 8) : plain(x.args[idx]));
    }

    // ---- reading the model ----------------------------------------------------------------------------------------------
    const RELS = ['IFCRELCONTAINEDINSPATIALSTRUCTURE', 'IFCRELAGGREGATES', 'IFCRELNESTS', 'IFCRELASSIGNSTOGROUP', 'IFCRELVOIDSELEMENT', 'IFCRELFILLSELEMENT', 'IFCRELDEFINESBYTYPE', 'IFCRELASSOCIATESCLASSIFICATION', 'IFCRELASSOCIATESMATERIAL'];
    /** What a run reads of the model, each part once and only when the definition needs it. */
    function reader(handle) {
      const e = handle.engine;
      const all = async (sql, params) => { const r = await e.exec(sql, params || []); return r[0] ? r[0].values : []; };
      const facts = handle.meta.model || {};
      const schema = String(facts.schema || '');
      const units = facts.units || {};
      const lengthFactor = LABELS[String(units.LENGTHUNIT || 'm')] || 1;
      const ents = new Map();
      async function entities(ids) {
        const want = Array.from(new Set(ids)).filter((id) => id !== null && !ents.has(id));
        for (let i = 0; i < want.length; i += 500) {
          const part = want.slice(i, i + 500);
          for (const r of await all(`select id, upper(typ), attribut from _entities where id in (${part.map(Number).join(',')})`)) ents.set(Number(r[0]), { cls: String(r[1]), text: String(r[2] || ''), args: null });
          for (const id of part) if (!ents.has(id)) ents.set(id, null);
        }
      }
      const entity = (id) => { const x = ents.get(id); if (x && !x.args) x.args = argsOf(x.text); return x || null; };
      let relations = null;
      async function rels() {
        if (relations) return relations;
        const up = new Map(); const via = new Map(); const typeOf = new Map(); const classOf = new Map(); const boundaries = new Map(); const groups = new Map(); const materialOf = new Map();
        const add = (map, k, v) => { const l = map.get(k); if (l) l.push(v); else map.set(k, [v]); };
        for (const r of await all(`select upper(typ), attribut from _entities where upper(typ) in (${RELS.map((x) => `'${x}'`).join(',')}) or upper(typ) like 'IFCRELSPACEBOUNDARY%'`)) {
          const cls = String(r[0]); const a = argsOf(String(r[1] || ''));
          if (cls === 'IFCRELCONTAINEDINSPATIALSTRUCTURE') for (const x of refs(a[4])) { if (!up.has(x)) { up.set(x, ref(a[5])); via.set(x, cls); } }
          else if (cls === 'IFCRELAGGREGATES' || cls === 'IFCRELNESTS') for (const x of refs(a[5])) { up.set(x, ref(a[4])); via.set(x, cls); }
          else if (cls === 'IFCRELVOIDSELEMENT') { up.set(ref(a[5]), ref(a[4])); via.set(ref(a[5]), cls); }
          else if (cls === 'IFCRELFILLSELEMENT') { up.set(ref(a[5]), ref(a[4])); via.set(ref(a[5]), cls); }
          else if (cls === 'IFCRELASSIGNSTOGROUP') for (const x of refs(a[4])) add(groups, x, ref(a[6]));
          else if (cls === 'IFCRELDEFINESBYTYPE') for (const x of refs(a[4])) typeOf.set(x, ref(a[5]));
          else if (cls === 'IFCRELASSOCIATESCLASSIFICATION') for (const x of refs(a[4])) add(classOf, x, ref(a[5]));
          else if (cls === 'IFCRELASSOCIATESMATERIAL') { for (const x of refs(a[4])) if (!materialOf.has(x)) materialOf.set(x, ref(a[5])); }
          else if (cls.startsWith('IFCRELSPACEBOUNDARY') && ref(a[5]) !== null) add(boundaries, ref(a[5]), ref(a[4]));
        }
        relations = { up, via, typeOf, classOf, boundaries, groups, materialOf };
        return relations;
      }
      const propCache = new Map();
      /** The rows of _properties (or _quantities) whose set and name meet the values: [id, set, name, value, source]. */
      async function long(table, setV, nameV) {
        const key = table + JSON.stringify([setV, nameV]);
        if (propCache.has(key)) return propCache.get(key);
        const plainV = (v) => typeof v === 'string';
        const where = []; const params = [];
        if (plainV(setV)) { where.push('uppsattning = ?'); params.push(setV); }
        if (plainV(nameV)) { where.push('namn = ?'); params.push(nameV); }
        const cols = table === '_properties' ? 'id, uppsattning, namn, tal, varde, enhet, kalla' : "id, uppsattning, namn, varde, null, enhet, 'objekt'";
        const rows = (await all(`select ${cols} from ${table}${where.length ? ' where ' + where.join(' and ') : ''}`, params))
          .filter((r) => (plainV(setV) || matches(setV, r[1])) && (plainV(nameV) || matches(nameV, r[2])))
          .map((r) => {
            let v = r[3] !== null && r[3] !== undefined ? r[3] : r[4];
            // A measure in the file's unit becomes SI: the quantities already are.
            const f = typeof v === 'number' && table === '_properties' ? LABELS[String(r[5] || '')] : null;
            if (f && f !== 1) v = v * f;
            return [Number(r[0]), String(r[1] || ''), String(r[2] || ''), v, String(r[6] || 'objekt')];
          });
        propCache.set(key, rows);
        return rows;
      }
      /** Per element the value of one property or quantity: its own before its type's. */
      async function valuesOf(kind, set, name) {
        const tables = kind === 'quantity' ? ['_quantities', '_properties'] : (kind === 'typeprop' ? ['_properties'] : ['_properties', '_quantities']);
        const out = new Map();
        for (const table of tables) {
          for (const r of await long(table, set, name)) {
            if (kind === 'typeprop' && r[4] !== 'typ') continue;
            const was = out.get(r[0]);
            if (!was || (was.source === 'typ' && r[4] !== 'typ')) out.set(r[0], { value: r[3], source: r[4] });
          }
          if (out.size) break;
        }
        return out;
      }
      return { all, facts, schema, lengthFactor, entities, entity, rels, long, valuesOf };
    }

    /** An element's attribute: from the element table where it is there, else from its STEP text. */
    function attributeOf(rd, el, name) {
      const idx = attributeIndex(el.cls, name, rd.schema);
      if (idx === null) return null;
      if (idx === 0) return el.guid;
      if (idx === 2) return el.namn;
      if (idx === 3) return el.beskrivning;
      if (idx === 4) return el.objekttyp;
      if (idx === 7) return el.tagg;
      const x = rd.entity(el.id);
      if (!x) return null;
      const v = idx === -1 ? enumFrom(x.args, 8) : plain(x.args[idx]);
      return typeof v === 'number' && LENGTHS.has(name) ? v * rd.lengthFactor : v;
    }
    /** An element's type's attribute. */
    function typeAttributeOf(rd, rel, el, name) {
      if (name === 'Name') return el.typnamn;
      const x = rd.entity(rel.typeOf.get(el.id));
      if (!x) return null;
      if (name === 'PredefinedType') return enumFrom(x.args, 9);
      return Object.prototype.hasOwnProperty.call(TYPE_ATTRS, name) ? plain(x.args[TYPE_ATTRS[name]]) : null;
    }
    /** The wholes above an element through the relationships IDS's partOf names (all of them without one), nearest first. */
    function wholesOf(rel, id, relation) {
      const out = [];
      const seen = new Set([id]);
      for (let cur = id, n = 0; n < 64; n++) {
        const next = rel.up.get(cur);
        if (next === undefined || next === null || seen.has(next)) break;
        const how = rel.via.get(cur);
        // Contained in a storey that is part of a building: containment and aggregation go on up, as IDS checks them.
        const chain = !relation || how === relation || ((relation === 'IFCRELAGGREGATES' || relation === 'IFCRELCONTAINEDINSPATIALSTRUCTURE') && (how === 'IFCRELAGGREGATES' || how === 'IFCRELCONTAINEDINSPATIALSTRUCTURE') && out.length);
        if (!chain) break;
        out.push(next); seen.add(next); cur = next;
      }
      if (!relation || relation === 'IFCRELASSIGNSTOGROUP') for (const g of rel.groups.get(id) || []) out.push(g);
      return out;
    }
    /** The rooms of an element: the space it is in (through containment or aggregation), else the spaces it bounds. */
    function roomsOf(rd, rel, el, byId) {
      for (const w of wholesOf(rel, el.id, null)) { const x = byId.get(w); if (x && x.cls === 'IFCSPACE') return [x]; }
      return (rel.boundaries.get(el.id) || []).map((s) => byId.get(s)).filter(Boolean);
    }
    /** An element's classification references (its own, else its type's): identification, name and the system's name. */
    function classesOf(rd, rel, el) {
      const list = rel.classOf.get(el.id) || rel.classOf.get(rel.typeOf.get(el.id)) || [];
      return list.map((id) => {
        const x = rd.entity(id);
        if (!x) return null;
        if (x.cls === 'IFCCLASSIFICATION') return { identification: null, name: null, system: plain(x.args[3]) };
        let system = null;
        for (let s = ref(x.args[3]), n = 0; s !== null && n < 16; n++) {
          const up = rd.entity(s);
          if (!up) break;
          if (up.cls === 'IFCCLASSIFICATION') { system = plain(up.args[3]); break; }
          s = ref(up.args[3]);
        }
        return { identification: plain(x.args[1]), name: plain(x.args[2]), system };
      }).filter(Boolean);
    }
    /** The classification references and their systems a run needs: every entity on the way up. */
    async function loadClasses(rd, rel, els) {
      let ids = [];
      for (const el of els) for (const id of rel.classOf.get(el.id) || rel.classOf.get(rel.typeOf.get(el.id)) || []) ids.push(id);
      for (let n = 0; ids.length && n < 16; n++) {
        await rd.entities(ids);
        ids = ids.map((id) => rd.entity(id)).filter((x) => x && x.cls === 'IFCCLASSIFICATIONREFERENCE').map((x) => ref(x.args[3])).filter((x) => x !== null && !rd.entity(x));
      }
    }

    /** The entities under a material selection: [the list's index in its arguments, the index of the material in each item]. */
    const MATERIAL_SETS = {
      IFCMATERIALLAYERSET: [0, 0], IFCMATERIALPROFILESET: [2, 2], IFCMATERIALCONSTITUENTSET: [2, 2], IFCMATERIALLIST: [0, null],
    };
    const USAGES = new Set(['IFCMATERIALLAYERSETUSAGE', 'IFCMATERIALPROFILESETUSAGE', 'IFCMATERIALPROFILESETUSAGETAPERING']);
    /** An element's material selection, its own before its type's. */
    const materialRootOf = (rel, el) => (rel.materialOf.has(el.id) ? rel.materialOf.get(el.id) : (rel.materialOf.get(rel.typeOf.get(el.id)) ?? null));
    /** The entities a material selection refers to on the way to its materials, one level down. */
    function materialChildren(x) {
      if (!x) return [];
      if (USAGES.has(x.cls)) return [ref(x.args[0])].filter((v) => v !== null);
      const set = MATERIAL_SETS[x.cls];
      if (set) return refs(x.args[set[0]]);
      if (x.cls === 'IFCMATERIALLAYER' || x.cls === 'IFCMATERIALLAYERWITHOFFSETS') return [ref(x.args[0])].filter((v) => v !== null);
      if (x.cls === 'IFCMATERIALPROFILE' || x.cls === 'IFCMATERIALPROFILEWITHOFFSETS' || x.cls === 'IFCMATERIALCONSTITUENT') return [ref(x.args[2])].filter((v) => v !== null);
      return [];
    }
    /** Every entity from the elements' material selections down to their materials. */
    async function loadMaterials(rd, rel, els) {
      let ids = els.map((el) => materialRootOf(rel, el)).filter((x) => x !== null);
      for (let n = 0; ids.length && n < 4; n++) {
        await rd.entities(ids);
        ids = ids.flatMap((id) => materialChildren(rd.entity(id))).filter((x) => !rd.entity(x));
      }
    }
    /**
     * The materials of an element's material set in its order, a layer, a profile, a constituent or a listed material each (one for a
     * single IfcMaterial): their IfcMaterial entities, null where an item has none.
     */
    function materialItemsOf(rd, rel, el) {
      const x = rd.entity(materialRootOf(rel, el));
      if (!x) return [];
      if (x.cls === 'IFCMATERIAL') return [x];
      const set = USAGES.has(x.cls) ? rd.entity(ref(x.args[0])) : x;
      if (!set || !MATERIAL_SETS[set.cls]) return [];
      return materialChildren(set).map((id) => {
        const item = rd.entity(id);
        if (!item || item.cls === 'IFCMATERIAL') return item;
        const m = rd.entity(materialChildren(item)[0]);
        return m && m.cls === 'IFCMATERIAL' ? m : null;
      });
    }

    /**
     * A schedule of a model: the elements the applicability takes, a row each (or a row per group), with the columns' values.
     * @param {string} modelId @param {any} definition the definition, or its JSON text
     * @returns {Promise<{columns: Array<{name: string, type: string, label: string}>, rows: any[][], definition: any, elements: number, byId: Map<number, any[]>}>}
     */
    async function run(modelId, definition) {
      const def = normalise(definition);
      const handle = await datasets.ensureOpen(modelId);
      if (!model.isModel(handle.meta) || model.isDxf(handle.meta)) throw fail('schedule.err.notmodel');
      const rd = reader(handle);
      const facets = def.applicability;
      const of = (kind) => facets.filter((f) => f[kind]).map((f) => f[kind]);
      // The entity facet's plain names narrow the rows already in SQL: IDS names a class exactly, without its subclasses.
      const where = []; const params = [];
      for (const f of of('entity')) {
        const v = upper(f.name);
        const names = typeof v === 'string' ? [v] : (v && Array.isArray(v.enumeration) ? v.enumeration : null);
        if (names) { where.push(`upper(typ) in (${names.map(() => '?').join(',')})`); params.push(...names); }
      }
      const rows = await rd.all(`select id, guid, typ, kategori, namn, beskrivning, objekttyp, tagg, vaning, typnamn, material, klassificering from data${where.length ? ' where ' + where.join(' and ') : ''} order by id`, params);
      const all = rows.map((r) => ({ id: Number(r[0]), guid: r[1], typ: r[2], cls: String(r[2] || '').toUpperCase(), kategori: r[3], namn: r[4], beskrivning: r[5], objekttyp: r[6], tagg: r[7], vaning: r[8], typnamn: r[9], material: r[10], klassificering: r[11] }));
      const paths = def.columns.map((c) => fromReference(c.ReferencePath));
      const kinds = new Set(paths.map((p) => p.kind));
      const needsArgs = facets.some((f) => f.attribute || (f.entity && f.entity.predefinedType)) || paths.some((p) => p.kind === 'attr' && !IN_TABLE.has(String(p.name)));
      const needsRels = facets.some((f) => f.partOf || f.classification || (f.entity && f.entity.predefinedType)) || ['room', 'classification', 'typeattr', 'materialitem'].some((k) => kinds.has(k));
      const rel = needsRels ? await rd.rels() : null;
      if (needsArgs) await rd.entities(all.map((el) => el.id));
      if (rel && (of('entity').some((f) => f.predefinedType) || kinds.has('typeattr'))) await rd.entities(all.map((el) => rel.typeOf.get(el.id)).filter((x) => x !== undefined));
      if (rel && (of('classification').length || kinds.has('classification'))) await loadClasses(rd, rel, all);
      if (rel && kinds.has('materialitem')) await loadMaterials(rd, rel, all);
      // The rooms and the wholes the facets and columns name: the element table has the rooms; the rest are entities.
      let byId = new Map();
      if (rel && (kinds.has('room') || of('partOf').length)) {
        const spaces = await rd.all("select id, guid, typ, kategori, namn, beskrivning, objekttyp, tagg from data where upper(typ) = 'IFCSPACE'");
        byId = new Map(spaces.map((r) => [Number(r[0]), { id: Number(r[0]), cls: 'IFCSPACE', namn: r[4], tagg: r[7] }]));
        if (of('partOf').length) {
          const ups = new Set();
          for (const el of all) for (const w of wholesOf(rel, el.id, null)) ups.add(w);
          await rd.entities(Array.from(ups));
        }
      }
      const props = await Promise.all(of('property').map((f) => Promise.all([rd.long('_properties', f.propertySet, f.baseName), rd.long('_quantities', f.propertySet, f.baseName)])));
      const propsOf = props.map(([p, q]) => {
        const m = new Map();
        for (const r of p.concat(q)) { const l = m.get(r[0]); if (l) l.push(r[3]); else m.set(r[0], [r[3]]); }
        return m;
      });
      const values = await Promise.all(paths.map((p) => (['property', 'quantity', 'typeprop'].includes(p.kind) ? rd.valuesOf(p.kind, p.set, p.name) : null)));

      /** Whether an element meets every facet. */
      function applies(el) {
        let pi = 0;
        for (const f of facets) {
          if (f.entity) {
            if (!matches(upper(f.entity.name), el.cls)) return false;
            if (f.entity.predefinedType !== undefined && f.entity.predefinedType !== null) {
              let pdt = attributeOf(rd, el, 'PredefinedType');
              if (!pdt || pdt === 'NOTDEFINED') pdt = rel ? typeAttributeOf(rd, rel, el, 'PredefinedType') : null;
              const actual = pdt === 'USERDEFINED' ? (el.objekttyp || (rel ? typeAttributeOf(rd, rel, el, 'ElementType') : null)) : pdt;
              if (!matches(upper(f.entity.predefinedType), typeof actual === 'string' ? actual.toUpperCase() : actual)) return false;
            }
          } else if (f.attribute) {
            const names = typeof f.attribute.name === 'string' ? [f.attribute.name] : Object.keys(ROOT).concat(['Tag', 'LongName']).filter((n) => matches(f.attribute.name, n));
            if (!names.some((n) => matches(f.attribute.value, attributeOf(rd, el, n)))) return false;
          } else if (f.property) {
            if (!matches(f.property.value, propsOf[pi++].get(el.id) || [])) return false;
          } else if (f.material) {
            if (!matches(f.material.value, String(el.material || '').split(', ').filter(Boolean))) return false;
          } else if (f.classification) {
            const cl = classesOf(rd, rel, el);
            if (!cl.some((c) => (f.classification.system === undefined || matches(f.classification.system, c.system)) && (f.classification.value === undefined || matches(f.classification.value, [c.identification, c.name])))) return false;
          } else if (f.partOf) {
            const relation = f.partOf.relation ? String(f.partOf.relation).toUpperCase() : null;
            const ok = wholesOf(rel, el.id, relation).some((w) => {
              const x = byId.get(w) || rd.entity(w);
              if (!x || !matches(upper(f.partOf.entity.name), x.cls)) return false;
              if (f.partOf.entity.predefinedType === undefined) return true;
              const xe = rd.entity(w);
              return !!xe && matches(upper(f.partOf.entity.predefinedType), predefinedOf(xe, rd.schema));
            });
            if (!ok) return false;
          }
        }
        return true;
      }
      /** The value of a column for an element. */
      function valueOf(el, p, i) {
        switch (p.kind) {
          case 'class': return el.typ;
          case 'attr': return attributeOf(rd, el, p.name);
          case 'property': case 'quantity': case 'typeprop': { const v = values[i].get(el.id); return v ? v.value : null; }
          case 'typeattr': return typeAttributeOf(rd, rel, el, p.name);
          case 'storey': return el.vaning;
          case 'room': return roomsOf(rd, rel, el, byId).map((x) => (p.name === 'LongName' ? x.tagg : x.namn)).filter(Boolean).join(', ') || null;
          case 'material': return el.material;
          case 'materialitem': { const m = materialItemsOf(rd, rel, el)[Number(p.index) - 1]; return m ? plain(m.args[0]) : null; }
          case 'classification': return classesOf(rd, rel, el).map((c) => (p.name === 'Name' ? c.name : c.identification)).filter(Boolean).join(', ') || null;
          default: return null;
        }
      }
      const out = []; const taken = new Map();
      const keys = def.omitEmpty ? def.groupBy.map((g) => def.columns.findIndex((c) => c.Identifier === g)) : [];
      for (let k = 0; k < all.length; k++) {
        const el = all[k];
        if (k && k % 2000 === 0) await new Promise((r) => setTimeout(r, 0));
        if (!applies(el)) continue;
        const row = def.columns.map((c, i) => {
          let v = valueOf(el, paths[i], i);
          if (typeof v === 'boolean') v = v ? 'true' : 'false';
          if (typeof v === 'number' && c.Unit) v = v / UNITS[c.Unit];
          return round(v);
        });
        // omitEmpty: an element without a value in any group column, such as a door without a type, is left out.
        if (keys.length && keys.every((i) => row[i] === null || row[i] === undefined || row[i] === '')) continue;
        taken.set(el.id, out.length);
        out.push(row);
      }
      // `byId`: each element taken (its STEP id) with its values before grouping, for the drawings' rule and labels (viz/model-sheets).
      return Object.assign(shape(def, out), { definition: def, elements: out.length, byId: new Map(Array.from(taken, ([id, k]) => [id, out[k]])) });
    }

    /** Natural order: numbers as numbers, texts with their digits as numbers. */
    const compare = (a, b) => {
      if (a === b) return 0;
      if (a === null || a === undefined || a === '') return 1;
      if (b === null || b === undefined || b === '') return -1;
      if (typeof a === 'number' && typeof b === 'number') return a - b;
      return String(a).localeCompare(String(b), undefined, { numeric: true });
    };
    function aggregate(fn, list) {
      const nums = list.filter((v) => typeof v === 'number');
      if (fn === 'count') return list.filter((v) => v !== null && v !== undefined && v !== '').length;
      if (!nums.length) return null;
      if (fn === 'sum') return round(nums.reduce((s, v) => s + v, 0));
      if (fn === 'min') return Math.min(...nums);
      if (fn === 'max') return Math.max(...nums);
      return round(nums.reduce((s, v) => s + v, 0) / nums.length);
    }
    /** The rows grouped, summed and sorted as the definition says, with the columns' names, words and types. */
    function shape(def, rows) {
      const cols = def.columns.map((c) => ({ name: c.Identifier, label: c.Unit && !/\(/.test(c.Name) ? `${c.Name} (${c.Unit})` : c.Name }));
      const at = (id) => cols.findIndex((c) => c.name === id);
      let table = rows;
      const grouped = def.groupBy.length > 0;
      if (grouped) {
        const keys = def.groupBy.map(at);
        const groups = new Map();
        for (const r of rows) {
          const k = JSON.stringify(keys.map((i) => r[i]));
          const g = groups.get(k);
          if (g) g.push(r); else groups.set(k, [r]);
        }
        table = Array.from(groups.values()).map((list) => cols.map((c, i) => {
          if (keys.includes(i)) return list[0][i];
          const fn = def.totals[c.name];
          const vals = list.map((r) => r[i]);
          if (fn) return aggregate(fn, vals);
          // Without a total a column shows its value when the group agrees on it.
          return vals.every((v) => v === vals[0]) ? vals[0] : null;
        }).concat([list.length]));
        cols.push({ name: 'antal', label: t('schedule.col.count') });
      }
      const order = (def.sortBy.length ? def.sortBy : def.groupBy.length ? def.groupBy : [cols[0].name]).map((s) => ({ i: at(s.replace(/^-/, '')), desc: s.startsWith('-') })).filter((o) => o.i >= 0);
      table = table.slice().sort((a, b) => { for (const o of order) { const c = compare(a[o.i], b[o.i]); if (c) return o.desc ? -c : c; } return 0; });
      if (def.grandTotal && table.length) {
        const total = cols.map((c, i) => {
          if (c.name === 'antal') return table.reduce((s, r) => s + (Number(r[i]) || 0), 0);
          const fn = def.totals[c.name];
          return fn ? aggregate(fn === 'count' ? 'sum' : fn, grouped ? table.map((r) => r[i]) : rows.map((r) => r[i])) : null;
        });
        const label = cols.findIndex((c, i) => total[i] === null && c.name !== 'antal');
        if (label >= 0) total[label] = t('schedule.total');
        table.push(total);
      }
      // A column's Decimals round its numbers as they are shown, after the sums.
      const decimals = cols.map((c) => { const col = def.columns.find((x) => x.Identifier === c.name); return col && col.Decimals !== undefined ? 10 ** col.Decimals : null; });
      if (decimals.some((d) => d !== null)) table = table.map((r) => r.map((v, i) => (decimals[i] !== null && typeof v === 'number' ? Math.round(v * decimals[i]) / decimals[i] : v)));
      const types = cols.map((c, i) => {
        if (c.name === 'antal') return 'integer';
        const vals = table.map((r) => r[i]).filter((v) => v !== null && v !== undefined && v !== '' && v !== t('schedule.total'));
        return vals.length && vals.every((v) => typeof v === 'number') ? 'number' : 'text';
      });
      // A number column keeps numbers only; the total's word moves to a text column or stays out.
      return { columns: cols.map((c, i) => ({ name: c.name, type: types[i], label: c.label })), rows: table.map((r) => r.map((v, i) => (types[i] !== 'text' && typeof v === 'string' ? null : v))) };
    }

    /**
     * A schedule dataset as a PDF table, marked with the model and the version it was counted from (docgen/builders-office; the
     * group 'docgen' in src/boot.js). @param {string} id @returns {Promise<Blob>}
     */
    async function pdfOf(id) {
      const meta = await datasets.get(id);
      if (!meta || !meta.source || meta.source.tool !== TOOL) throw fail('schedule.err.notschedule');
      const cols = await datasets.columns(id);
      const rows = await datasets.allRows(id);
      const from = await datasets.get(meta.source.from).catch(() => null);
      const fmt = (v, c) => (v === null || v === undefined ? '' : (typeof v === 'number' && c.type !== 'text' ? D.require('ui/i18n').formatNumber(v) : String(v)));
      const ast = { blocks: [
        { type: 'heading', level: 1, runs: [{ text: meta.name }] },
        { type: 'paragraph', runs: [{ text: t('schedule.pdf.from', { model: from ? from.name : meta.source.from, date: String(meta.source.countedAt || '').slice(0, 10), version: String(meta.source.sha256 || '').slice(0, 12) || '–' }) }] },
        { type: 'table', columns: cols.map((c) => c.label || c.name), rows: rows.map((r) => r.map((v, i) => fmt(v, cols[i]))), numeric: cols.map((c) => c.type === 'number' || c.type === 'integer'), caption: '' },
      ] };
      const office = await D.ensure(['docgen'], () => D.require('docgen/builders-office'));
      return office.toPdf(ast, { title: meta.name });
    }

    return { FORMAT, TOOL, UNITS, TEMPLATES, template, parsePath, textOf, referenceOf, fromReference, normalise, compact, matches, argsOf, run, shape, pdfOf };
  });
})();
