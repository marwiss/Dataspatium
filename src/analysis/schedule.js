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
 *   chain has IfcReference's ListPositions), `classification.Identification`, `classification.Name`,
 *   `system.Name` (the systems the element is assigned to) and `whole.Name` (what the element is a part of, such as a layer's borehole). A bar's `NominalDiameter`, `BarLength` and `SteelGrade` come from its type
 *   where it has none itself, as IFC4 places them.
 * - `groupBy` (column identifiers: one row per group with the count `antal`), `totals` ({identifier: sum|count|min|max|avg}),
 *   `sortBy` (identifiers, `-` first for descending), `grandTotal` (a last row with the totals) and `omitEmpty` (with groupBy: the
 *   elements whose group columns are all empty are left out, such as doors without a type).
 * - `headings` (with groupBy): the rows are kept, under a heading per group and level with a subtotal after each (analysis/schedule-outline);
 *   `'only'` has the headings without subtotals.
 * - `waste` ({FLOORING: 10, CLADDING: 5, CEILING: 5}, per cent by PredefinedType, typed by the person): what a formula knows as `waste`, for the
 *   quantity to buy (P-816). A column's `Words` writes a covering's kind with the app's word (floor, wall, ceiling).
 * - A column's `Decimals` (0–6) rounds its numbers when they are shown, after the sums.
 * - A calculated column has `Formula` instead of a path (analysis/formula): the identifiers of columns before it, in the units they are
 *   shown in, such as `bredd * hojd / 1000000`; its `Unit` is only written, never converted.
 * - `layer.Material`, `layer.Name`, `layer.Category`, `layer.Position`, `layer.Thickness`, `layer.Area` and `layer.Volume` give a
 *   material take-off (P-135): one row per layer, constituent or profile of each element's material (one row for a single material or
 *   none). A layer covers the element's net area and has its share of the net volume after its thickness; a constituent has its
 *   fraction of the volume; materials without shares have none. An element is still counted once, and its own quantities summed once.
 * - `geometry`: a base quantity (Qto_…) an element lacks in the file is measured on its geometry where that can answer
 *   (analysis/element-quantities), and the size of a pipe or a duct is read from its profile; the column `ur_geometrin` names the columns measured. Nothing is written to the model.
 * - `yesNo` shows true and false as JA and NEJ (in the language shown), `dash` an empty value as "-". A number column stays numbers in
 *   the table and shows its dash in the PDF and on a sheet.
 * - `cutting` ({length, stock, kerf}: a column of lengths, the stock lengths to buy and the saw's kerf, in that column's unit) makes the
 *   rows a cutting plan (analysis/cutting-plan) per group of the other `groupBy` columns: what to buy, how each is cut and what is left.
 *   `joints` makes a piece longer than the longest stock of several, joined, as pipes are; `delivered` names a column with the length
 *   the type is delivered in, which is the group's only stock length when all of it says the same (P-1606).
 * - Provisions for void are questions and nothing built: they are left out, and `provisions` in the result says how many, unless the applicability asks for them
 *   (`asksForProvisions`), as the template `provisions` does (P-2426).
 * - `run.Size` and `run.Length` give the size of a pipe, a duct, a fitting or another part with ports, in words, and the length of a pipe, a
 *   duct or a cable, whichever class it is (analysis/run-measures).
 * - `line.Name`, `line.Station`, `line.Side`, `line.Offset`, `line.Height`, `line.Distance`, `line.From` and `line.To` say where an element stands
 *   along a road's or a railway's line (data/road-reading, P-1935): the line the file relates it to, else the nearest, which `ur_geometrin` tells.
 * A whole and its parts are rows of their own, but a sum has only one of them where the parts are the whole's body told once more (data/counted-once, P-2650).
 * Lengths, areas and volumes come in metres, square metres and cubic metres whatever the file's units; a column's `Unit` (mm, cm,
 * dm, m, m², m³) gives them in that unit. Everything is read from the model dataset's tables (data, _properties, _quantities and the
 * raw attributes of _entities), without Python. analysis/quantity-list keeps the definition with the model's version and counts
 * the schedule again when the model changes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/schedule', ['data/datasets', 'data/model', 'analysis/element-quantities', 'analysis/formula', 'analysis/cutting-plan', 'analysis/schedule-outline', 'data/run-line', 'data/ifc-places', 'data/counted-once'], (datasets, model, quantities, formulas, cuttingPlan, outline, runLine, places, once) => {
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
    /** What a layer's column reads: IfcMaterialLayer's attributes, with its place and the area and volume it takes of the element. */
    const LAYER = { Material: 'Material', Name: 'Name', Category: 'Category', Position: 'Position', Thickness: 'LayerThickness', Area: 'Area', Volume: 'Volume' };
    /** What a line's column reads: the chain's last attribute, and what tells two with the same attribute apart. */
    const ALONG = { Name: ['IfcAlignment', 'Name'], Station: ['IfcReferent', 'Station'], From: ['IfcReferent', 'Station', 'From'], To: ['IfcReferent', 'Station', 'To'], Distance: ['IfcPointByDistanceExpression', 'DistanceAlong'],
      Side: ['IfcPointByDistanceExpression', 'OffsetLateral', 'Side'], Offset: ['IfcPointByDistanceExpression', 'OffsetLateral'], Height: ['IfcPointByDistanceExpression', 'OffsetVertical'] };
    /** The identifiers of the columns the app adds. */
    /** The formulas' name for the waste of the element's kind, and the kinds of covering with a word of their own. */
    const WASTE = 'waste'; const PARTS = ['FLOORING', 'CLADDING', 'CEILING'];
    const COUNT = 'antal'; const MEASURED = 'ur_geometrin';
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
      else if (head === 'whole') { if (tail === 'Name') return { kind: 'whole', name: tail }; }
      else if (head === 'system') { if (tail === 'Name') return { kind: 'system', name: tail }; }
      else if (head === 'run') { if (tail === 'Size' || tail === 'Length') return { kind: 'run', name: tail }; }
      else if (head === 'line') { if (Object.prototype.hasOwnProperty.call(ALONG, tail)) return { kind: 'line', name: tail }; }
      else if (head === 'layer') { if (Object.prototype.hasOwnProperty.call(LAYER, tail)) return { kind: 'layer', name: tail }; }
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
        // Every layer of the set (IFC writes no position for all of them); its material is an object with a name of its own.
        case 'layer': return { AttributeIdentifier: 'HasAssociations', InnerReference: { TypeIdentifier: 'IfcRelAssociatesMaterial', AttributeIdentifier: 'RelatingMaterial', InnerReference: Object.assign({ TypeIdentifier: 'IfcMaterialLayer', AttributeIdentifier: LAYER[String(p.name)] }, p.name === 'Material' ? { InnerReference: { AttributeIdentifier: 'Name' } } : {}) } };
        case 'whole': return { AttributeIdentifier: 'Decomposes', InnerReference: { TypeIdentifier: 'IfcRelAggregates', AttributeIdentifier: 'RelatingObject', InnerReference: { AttributeIdentifier: p.name } } };
        case 'system': return { AttributeIdentifier: 'HasAssignments', InnerReference: { TypeIdentifier: 'IfcRelAssignsToGroup', AttributeIdentifier: 'RelatingGroup', InnerReference: { TypeIdentifier: 'IfcSystem', AttributeIdentifier: p.name } } };
        case 'line': { const [type, attribute, which] = ALONG[/** @type {'Name'} */ (p.name)]; return { AttributeIdentifier: 'PositionedRelativeTo', InnerReference: { TypeIdentifier: 'IfcRelPositions', AttributeIdentifier: 'RelatingPositioningElement', InnerReference: Object.assign({ TypeIdentifier: type, AttributeIdentifier: attribute }, which ? { InstanceName: which } : {}) } }; }
        // The size is read from the ports, the length from the quantity set of whichever class the element is.
        case 'run': return p.name === 'Size' ? { AttributeIdentifier: 'IsNestedBy', InnerReference: { TypeIdentifier: 'IfcRelNests', AttributeIdentifier: 'RelatedObjects', InnerReference: { TypeIdentifier: 'IfcDistributionPort', AttributeIdentifier: 'IsDefinedBy' } } }
          : { AttributeIdentifier: 'IsDefinedBy', InnerReference: { TypeIdentifier: 'IfcRelDefinesByProperties', AttributeIdentifier: 'RelatingPropertyDefinition', InnerReference: { TypeIdentifier: 'IfcElementQuantity', AttributeIdentifier: 'Quantities', InnerReference: { InstanceName: 'Length' } } } };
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
      if (a === 'IsDefinedBy' && s.length === 4 && at(2).T === 'IfcElementQuantity' && !at(2).I && at(3).I === 'Length') return parsePath('run.Length');
      if (a === 'IsNestedBy' && s.length === 3 && at(2).T === 'IfcDistributionPort') return parsePath('run.Size');
      if (a === 'IsTypedBy' && at(1).A === 'RelatingType') {
        if (s.length === 3 && at(2).A) return { kind: 'typeattr', name: at(2).A };
        if (s.length === 5 && at(2).A === 'HasPropertySets' && at(3).I && at(4).I) return { kind: 'typeprop', set: at(3).I, name: at(4).I };
      }
      if (a === 'ContainedInStructure' && s.length === 3 && at(1).A === 'RelatingStructure') return parsePath((at(2).T === 'IfcSpace' ? 'room.' : 'storey.') + at(2).A);
      if (a === 'PositionedRelativeTo' && s.length === 3) { const name = Object.keys(ALONG).find((k) => ALONG[k][0] === at(2).T && ALONG[k][1] === at(2).A && (ALONG[k][2] || '') === at(2).I); if (name) return { kind: 'line', name }; }
      if (a === 'Decomposes' && s.length === 3 && at(1).A === 'RelatingObject') return parsePath('whole.' + at(2).A);
      if (a === 'HasAssignments' && s.length === 3 && at(1).A === 'RelatingGroup' && at(2).T === 'IfcSystem') return parsePath('system.' + at(2).A);
      if (a === 'HasAssociations' && s.length === 5 && at(1).T === 'IfcRelAssociatesMaterial' && at(2).L && at(2).L.length === 1 && at(3).A === 'Material') return parsePath(`material.${at(2).L[0]}.${at(4).A}`);
      if (a === 'HasAssociations' && at(1).T === 'IfcRelAssociatesMaterial' && at(2).T === 'IfcMaterialLayer') {
        const name = Object.keys(LAYER).find((k) => LAYER[k] === at(2).A);
        if (name && (name === 'Material' ? s.length === 4 && at(3).A === 'Name' : s.length === 3)) return { kind: 'layer', name };
        throw bad();
      }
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
      // A selection that is no list would else be a schedule of everything.
      if (d.applicability !== undefined && d.applicability !== null && !Array.isArray(d.applicability)) throw fail('schedule.err.facet', { n: 1 });
      const applicability = (Array.isArray(d.applicability) ? d.applicability : []).map(facetOf);
      if (!Array.isArray(d.columns) || !d.columns.length) throw fail('schedule.err.columns');
      const seen = new Set();
      const columns = d.columns.map((c) => {
        if (!c || typeof c !== 'object') throw fail('schedule.err.columns');
        const formula = typeof c.Formula === 'string' && c.Formula.trim() ? c.Formula.trim() : '';
        const p = formula ? null : c.ReferencePath ? fromReference(c.ReferencePath) : parsePath(c.path);
        // A formula reads the columns before it, so that none can go round in a circle.
        if (formula) formulas.parse(formula, (x) => seen.has(x) || (!!d.waste && x === WASTE));
        const base = identifierOf(c.Identifier || c.Name || (p ? textOf(p) : ''));
        let id = base;
        for (let n = 2; seen.has(id) || id === COUNT || id === MEASURED || id === outline.KIND; n++) id = base + '_' + n;
        seen.add(id);
        if (!formula && c.Unit !== undefined && c.Unit !== null && c.Unit !== '' && !Object.prototype.hasOwnProperty.call(UNITS, c.Unit)) throw fail('schedule.err.unit', { unit: String(c.Unit), units: Object.keys(UNITS).join(', ') });
        const has = (v) => v !== undefined && v !== null && v !== '';
        if (has(c.Decimals) && !(Number.isInteger(Number(c.Decimals)) && Number(c.Decimals) >= 0 && Number(c.Decimals) <= 6)) throw fail('schedule.err.decimals', { value: String(c.Decimals) });
        const out = { Identifier: id, Name: String(c.Name || id) };
        if (c.Description) out.Description = String(c.Description);
        if (c.Unit) out.Unit = String(c.Unit).slice(0, 12);
        if (has(c.Decimals)) out.Decimals = Number(c.Decimals);
        if (c.Words) out.Words = true;
        if (formula) out.Formula = formula; else out.ReferencePath = referenceOf(/** @type {any} */ (p));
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
      for (const k of ['geometry', 'yesNo', 'dash']) if (d[k]) out[k] = true;
      if (d.cutting) out.cutting = cuttingOf(d.cutting, columns);
      else if (d.headings && out.groupBy.length) out.headings = d.headings === 'only' ? 'only' : true;
      if (d.waste) out.waste = wasteOf(d.waste);
      return out;
    }
    /** The waste per kind of element, checked: per cent from 0 to 100. @param {any} w */
    function wasteOf(w) {
      const list = typeof w === 'object' && !Array.isArray(w) ? Object.entries(w) : [];
      if (!list.length || list.length > 50 || !list.every(([k, v]) => /^[A-Z_]{1,60}$/.test(k) && typeof v === 'number' && v >= 0 && v <= 100)) throw fail('schedule.err.waste');
      return Object.fromEntries(list);
    }
    /** The stock lengths and the kerf of a cutting plan, checked. @param {any} c @param {any[]} columns */
    function cuttingOf(c, columns) {
      const col = columns.find((x) => x.Identifier === String(c.length || ''));
      const stock = Array.from(new Set((Array.isArray(c.stock) ? c.stock : []).map(Number))).sort((a, b) => b - a);
      const kerf = Number(c.kerf || 0);
      if (!col || !['m', 'dm', 'cm', 'mm'].includes(col.Unit) || !stock.length || stock.length > 60 || !stock.every((x) => Number.isFinite(x) && x > 0) || !(kerf >= 0 && kerf < stock[stock.length - 1])) throw fail('schedule.err.cutting');
      const delivered = columns.find((x) => x.Identifier === String(c.delivered || '') && x.Unit === col.Unit);
      return Object.assign({ length: col.Identifier, stock, kerf }, c.joints ? { joints: true } : {}, delivered ? { delivered: delivered.Identifier } : {});
    }
    /** A definition for writing by hand: the columns with their short path instead of the chain. @param {any} def */
    function compact(def) {
      const d = normalise(def);
      return Object.assign({}, d, { columns: d.columns.map((c) => {
        const out = { Identifier: c.Identifier, Name: c.Name };
        if (c.Description) out.Description = c.Description;
        if (c.Unit) out.Unit = c.Unit;
        if (c.Decimals !== undefined) out.Decimals = c.Decimals;
        if (c.Words) out.Words = true;
        if (c.Formula) out.Formula = c.Formula; else out.path = textOf(fromReference(c.ReferencePath));
        return out;
      }) });
    }

    /** How many bars an element holds: IFC's own quantity for it. */
    const BARS_PATH = 'Qto_ReinforcingElementBaseQuantities.Count';
    /** The quantity sets with the length of a pipe, a duct or a cable, IFC2X3's without a name of its own last. */
    const RUN_QUANTITIES = { pattern: 'Qto_(Pipe|Duct|Cable|CableCarrier|Conveyor)SegmentBaseQuantities|BaseQuantities' };
    /** The sizes of a pipe or a duct that its profile answers where its properties do not (data/ifc-shape runs), in metres. @type {Record<string, (z: {w: number, h: number, round: boolean}) => number|null>} */
    const RUN_SIZES = { 'Pset_PipeSegmentTypeCommon.NominalDiameter': (z) => (z.round ? z.w : null), 'Pset_DuctSegmentTypeCommon.NominalDiameterOrWidth': (z) => z.w,
      'Pset_DuctSegmentTypeCommon.NominalHeight': (z) => (z.round ? null : z.h) };
    const sizeAt = (p) => (p && p.kind === 'property' ? RUN_SIZES[`${p.set}.${p.name}`] || null : null);
    /** The app's own schedules, with their words in the language shown. */
    /** A provision for void: its PredefinedType and classes, and its property set, IFC 4.3's name first. */
    const PROVISION = 'PROVISIONFORVOID'; const PROVISION_CLASS = /^IFC(VIRTUALELEMENT|BUILDINGELEMENTPROXY)$/; const PROVISION_SETS = ['Pset_ProvisionForVoid', 'Pset_BuildingElementProxyProvisionForVoid'];
    /** Whether an applicability is for provisions for void: by their type or their property set. One that takes everything does not ask for them. @param {any[]} facets */
    const asksForProvisions = (facets) => facets.some((f) => { const own = (/** @type {any} */ v, /** @type {string} */ word) => v !== undefined && v !== null && matches(upper(v), word) && !matches(upper(v), 'ELEMENT'); return (!!f.entity && own(f.entity.predefinedType, PROVISION)) || (!!f.property && PROVISION_SETS.some((x) => own(f.property.propertySet, x.toUpperCase()))); });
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
      materials: () => ({ name: t('schedule.template.materials'), applicability: [{ entity: { name: { enumeration: ['IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCSLAB', 'IFCROOF', 'IFCCOVERING'] } } }], columns: [
        { Identifier: 'material', Name: t('schedule.col.material'), path: 'layer.Material' },
        { Identifier: 'tjocklek', Name: t('schedule.col.thickness'), Unit: 'mm', path: 'layer.Thickness' },
        { Identifier: 'area', Name: t('schedule.col.area'), Unit: 'm²', Decimals: 2, path: 'layer.Area' },
        { Identifier: 'volym', Name: t('schedule.col.volume'), Unit: 'm³', Decimals: 3, path: 'layer.Volume' },
        { Identifier: 'med_spill', Name: t('schedule.col.waste'), Unit: 'm³', Decimals: 3, Formula: 'volym * 1.1' }],
        groupBy: ['material', 'tjocklek'], totals: { area: 'sum', volym: 'sum', med_spill: 'sum' }, sortBy: ['material', 'tjocklek'], grandTotal: true, geometry: true }),
      // What each room has on its floor, walls and ceiling (IfcCovering), and the same per product with what to buy (P-816). The waste is
      // none until the person types it.
      finishes: () => finishes('finishes', { groupBy: ['vaning', 'nr', 'rum'], headings: 'only', sortBy: ['vaning', 'nr', 'rum', 'del', 'typ'] }),
      finishbuy: () => finishes('finishbuy', { groupBy: ['del', 'typ', 'material'], headings: true, totals: { area: 'sum', kop: 'sum' }, sortBy: ['del', 'typ', 'material', 'vaning', 'nr'] }),
      // A cut list (P-433): the members (studs, rafters, posts) of a type and a length together, with how many and the running metres.
      members: () => ({ name: t('schedule.template.members'), applicability: [{ entity: { name: { enumeration: ['IFCMEMBER', 'IFCMEMBERSTANDARDCASE'] } } }], columns: [
        { Identifier: 'typ', Name: t('schedule.col.type'), path: 'type.Name' },
        { Identifier: 'material', Name: t('schedule.col.material'), path: 'material.Name' },
        { Identifier: 'langd', Name: t('schedule.col.length'), Unit: 'mm', path: 'Qto_MemberBaseQuantities.Length' },
        { Identifier: 'lopmeter', Name: t('schedule.col.running'), Unit: 'm', Decimals: 2, Formula: 'langd / 1000' }],
        groupBy: ['typ', 'material', 'langd'], totals: { lopmeter: 'sum' }, sortBy: ['typ', 'material', '-langd'], grandTotal: true }),
      // The same members as lengths to buy and cut; the stock lengths are a start to change to what the timber yard has.
      cutting: () => ({ name: t('schedule.template.cutting'), applicability: [{ entity: { name: { enumeration: ['IFCMEMBER', 'IFCMEMBERSTANDARDCASE'] } } }], columns: [
        { Identifier: 'typ', Name: t('schedule.col.type'), path: 'type.Name' },
        { Identifier: 'material', Name: t('schedule.col.material'), path: 'material.Name' },
        { Identifier: 'langd', Name: t('schedule.col.length'), Unit: 'mm', path: 'Qto_MemberBaseQuantities.Length' }],
        groupBy: ['typ', 'material'], sortBy: ['typ', 'material'], grandTotal: true,
        cutting: { length: 'langd', stock: [5400, 5100, 4800, 4500, 4200, 3900, 3600, 3300, 3000, 2700, 2400], kerf: 4 } }),
      // Phase 8's domains (P-244). The weight is reckoned from the diameter in mm and the length in mm, with steel's 7850 kg/m³.
      // One element may hold several bars: the file's Count says how many, else its shape (data/ifc-shape).
      bars: () => ({ name: t('schedule.template.bars'), applicability: [{ entity: { name: 'IFCREINFORCINGBAR' } }], columns: [
        { Identifier: 'diameter', Name: t('schedule.col.diameter'), Unit: 'mm', path: 'NominalDiameter' },
        { Identifier: 'stal', Name: t('schedule.col.steel'), path: 'SteelGrade' },
        { Identifier: 'langd', Name: t('schedule.col.length'), Unit: 'mm', Decimals: 0, path: 'BarLength' },
        { Identifier: 'jarn', Name: t('schedule.col.bars'), path: BARS_PATH },
        { Identifier: 'lopmeter', Name: t('schedule.col.running'), Unit: 'm', Decimals: 2, Formula: 'jarn * langd / 1000' },
        { Identifier: 'vikt', Name: t('schedule.col.weight'), Unit: 'kg', Decimals: 1, Formula: 'jarn * diameter * diameter * 0.00616538 * langd / 1000' }],
        groupBy: ['diameter', 'stal', 'langd'], totals: { jarn: 'sum', lopmeter: 'sum', vikt: 'sum' }, sortBy: ['diameter', 'stal', '-langd'], grandTotal: true, geometry: true }),
      pipes: () => segments('pipes', 'IFCPIPESEGMENT', [{ Identifier: 'dimension', Name: t('schedule.col.diameter'), Unit: 'mm', path: 'Pset_PipeSegmentTypeCommon.NominalDiameter' }], 'Qto_PipeSegmentBaseQuantities.Length'),
      ducts: () => segments('ducts', 'IFCDUCTSEGMENT', [{ Identifier: 'dimension', Name: t('schedule.col.diameterwidth'), Unit: 'mm', path: 'Pset_DuctSegmentTypeCommon.NominalDiameterOrWidth' },
        { Identifier: 'hojd', Name: t('schedule.col.height'), Unit: 'mm', path: 'Pset_DuctSegmentTypeCommon.NominalHeight' }], 'Qto_DuctSegmentBaseQuantities.Length'),
      // The installations' parts (P-1606): what there is per system, what to order per product, and what to cut from the lengths pipes and
      // ducts are sold in, with the joints where one is longer. The stock lengths are a start to change to the supplier's.
      installations: () => ({ name: t('schedule.template.installations'), applicability: services(), columns: [
        { Identifier: 'system', Name: t('schedule.col.system'), path: 'system.Name' },
        { Identifier: 'klass', Name: t('schedule.path.class'), path: 'class' }, ...SIZED(),
        { Identifier: 'lopmeter', Name: t('schedule.col.running'), Unit: 'm', Decimals: 2, path: 'run.Length' }],
        groupBy: ['system', 'klass', 'typ', 'dimension'], totals: { lopmeter: 'sum' }, sortBy: ['system', 'klass', 'typ', 'dimension'], grandTotal: true, geometry: true }),
      installorder: () => ({ name: t('schedule.template.installorder'), applicability: services(), columns: [
        { Identifier: 'tillverkare', Name: t('schedule.col.manufacturer'), path: 'Pset_ManufacturerTypeInformation.Manufacturer' },
        { Identifier: 'artikel', Name: t('schedule.col.article'), path: 'Pset_ManufacturerTypeInformation.ArticleNumber' },
        { Identifier: 'klass', Name: t('schedule.path.class'), path: 'class' }, ...SIZED(),
        { Identifier: 'lopmeter', Name: t('schedule.col.running'), Unit: 'm', Decimals: 2, path: 'run.Length' }],
        groupBy: ['tillverkare', 'artikel', 'klass', 'typ', 'dimension'], totals: { lopmeter: 'sum' }, sortBy: ['tillverkare', 'artikel', 'klass', 'typ', 'dimension'], grandTotal: true, geometry: true }),
      pipecut: () => runCuts('pipecut', 'IFCPIPESEGMENT', [6000, 5000, 3000], [{ Identifier: 'leverans', Name: t('schedule.col.delivered'), Unit: 'mm', path: 'type.Pset_PipeSegmentTypeCommon.Length' }]),
      ductcut: () => runCuts('ductcut', 'IFCDUCTSEGMENT', [3000], []),
      // The ground's layers per borehole or ground model, in the file's order; a core's thickness and another layer's volume are measured.
      strata: () => ({ name: t('schedule.template.strata'), applicability: [{ entity: { name: 'IFCGEOTECHNICALSTRATUM' } }], columns: [
        { Identifier: 'del_av', Name: t('schedule.col.whole'), path: 'whole.Name' },
        { Identifier: 'lager', Name: t('schedule.col.stratum'), path: 'Name' },
        { Identifier: 'slag', Name: t('schedule.col.type'), path: 'PredefinedType' },
        { Identifier: 'material', Name: t('schedule.col.material'), path: 'material.Name' },
        { Identifier: 'tjocklek', Name: t('schedule.col.thickness'), Unit: 'm', Decimals: 2, path: 'Qto_LinearStratumBaseQuantities.Length' },
        { Identifier: 'volym', Name: t('schedule.col.volume'), Unit: 'm³', Decimals: 1, path: 'Qto_VolumetricStratumBaseQuantities.Volume' }],
        sortBy: ['del_av'], geometry: true }),
      alongline: () => ({ name: t('schedule.template.alongline'), applicability: [{ entity: { name: { enumeration: ROADSIDE } } }], columns: [
        { Identifier: 'linje', Name: t('road.place.line'), path: 'line.Name' }, { Identifier: 'avstand', Name: t('road.place.distance'), Unit: 'm', Decimals: 2, path: 'line.Distance' }, { Identifier: 'sektion', Name: t('road.place.station'), path: 'line.Station' },
        { Identifier: 'fran', Name: t('road.place.col.from'), path: 'line.From' }, { Identifier: 'till', Name: t('road.place.col.to'), path: 'line.To' },
        { Identifier: 'sida', Name: t('road.place.side'), path: 'line.Side' }, { Identifier: 'sidomatt', Name: t('road.place.offset'), Unit: 'm', Decimals: 2, path: 'line.Offset' }, { Identifier: 'hojd', Name: t('road.place.height'), Unit: 'm', Decimals: 2, path: 'line.Height' },
        { Identifier: 'klass', Name: t('schedule.path.class'), path: 'class' }, { Identifier: 'namn', Name: t('schedule.col.name'), path: 'Name' }, { Identifier: 'typ', Name: t('schedule.col.type'), path: 'type.Name' }],
      sortBy: ['linje', 'avstand'], geometry: true }),
      // The road's signs, lamps, barriers and signals, each with its place and the code it is classified with (Väg 16).
      roadequipment: () => ({ name: t('schedule.template.roadequipment'), applicability: [{ entity: { name: { enumeration: ['IFCSIGN', 'IFCSIGNAL', 'IFCLIGHTFIXTURE', 'IFCRAILING', 'IFCIMPACTPROTECTIONDEVICE'] } } }], columns: [
        { Identifier: 'linje', Name: t('road.place.line'), path: 'line.Name' }, { Identifier: 'sektion', Name: t('road.place.station'), path: 'line.Station' }, { Identifier: 'avstand', Name: t('road.place.distance'), Unit: 'm', Decimals: 2, path: 'line.Distance' },
        { Identifier: 'fran', Name: t('road.place.col.from'), path: 'line.From' }, { Identifier: 'till', Name: t('road.place.col.to'), path: 'line.To' },
        { Identifier: 'sida', Name: t('road.place.side'), path: 'line.Side' }, { Identifier: 'sidomatt', Name: t('road.place.offset'), Unit: 'm', Decimals: 2, path: 'line.Offset' },
        { Identifier: 'klass', Name: t('schedule.path.class'), path: 'class' }, { Identifier: 'kod', Name: t('schedule.col.code'), path: 'classification.Identification' }, { Identifier: 'betydelse', Name: t('schedule.col.code.name'), path: 'classification.Name' }, { Identifier: 'namn', Name: t('schedule.col.name'), path: 'Name' }],
      sortBy: ['linje', 'avstand', 'sida'], geometry: true }),
      // What the installations ask of the structure: a list of its own, since no other has them.
      provisions: () => ({ name: t('schedule.template.provisions'), applicability: [{ entity: { name: { enumeration: ['IFCVIRTUALELEMENT', 'IFCBUILDINGELEMENTPROXY'] }, predefinedType: PROVISION } }], columns: [
        { Identifier: 'namn', Name: t('schedule.col.name'), path: 'Name' }, { Identifier: 'vaning', Name: t('schedule.col.storey'), path: 'storey.Name' }, { Identifier: 'system', Name: t('schedule.col.system'), path: PROVISION_SETS[0] + '.System' },
        ...[['bredd', 'width', 'Width'], ['hojd', 'height', 'Height'], ['djup', 'depth', 'Depth'], ['diameter', 'diameter', 'Diameter']].map(([id, key, name]) => ({ Identifier: id, Name: t('schedule.col.' + key), Unit: 'mm', path: `${PROVISION_SETS[0]}.${name}` }))],
      sortBy: ['vaning', 'namn'] }),
    };
    /** What stands or lies along a road or a railway; a file's other classes are added in the definition. */
    const ROADSIDE = ['IFCSIGN', 'IFCSIGNAL', 'IFCLIGHTFIXTURE', 'IFCIMPACTPROTECTIONDEVICE', 'IFCRAILING', 'IFCKERB', 'IFCPAVEMENT', 'IFCCOURSE', 'IFCEARTHWORKSFILL', 'IFCSURFACEFEATURE', 'IFCTRACKELEMENT', 'IFCRAIL', 'IFCCOLUMN', 'IFCMEMBER', 'IFCPIPESEGMENT', 'IFCDISTRIBUTIONCHAMBERELEMENT', 'IFCBOREHOLE'];
    /** The coverings in the rooms, with their area and what to buy with the waste. */
    function finishes(key, more) {
      return Object.assign({ name: t('schedule.template.' + key), applicability: [{ entity: { name: 'IFCCOVERING', predefinedType: { enumeration: PARTS } } }, { partOf: { entity: { name: 'IFCSPACE' } } }], columns: [
        { Identifier: 'vaning', Name: t('schedule.col.storey'), path: 'storey.Name' },
        { Identifier: 'nr', Name: t('schedule.col.number'), path: 'room.Name' },
        { Identifier: 'rum', Name: t('schedule.col.room'), path: 'room.LongName' },
        { Identifier: 'del', Name: t('schedule.col.part'), Words: true, path: 'PredefinedType' },
        { Identifier: 'typ', Name: t('schedule.col.type'), path: 'type.Name' },
        { Identifier: 'material', Name: t('schedule.col.material'), path: 'material.Name' },
        { Identifier: 'area', Name: t('schedule.col.area'), Unit: 'm²', Decimals: 2, path: 'Qto_CoveringBaseQuantities.NetArea' },
        { Identifier: 'spill', Name: t('schedule.col.waste.percent'), Unit: '%', Formula: WASTE },
        { Identifier: 'kop', Name: t('schedule.col.buy'), Unit: 'm²', Decimals: 2, Formula: 'area * (1 + spill / 100)' }],
      waste: { FLOORING: 0, CLADDING: 0, CEILING: 0 }, geometry: true }, more);
    }
    /** The parts of the installations, as a facet: every class that is a distribution element. */
    const services = () => [{ entity: { name: { enumeration: Array.from(runLine.DISTRIBUTION, (c) => c.toUpperCase()).sort() } } }];
    /** The type and the size of a part of the installations, as columns. */
    function SIZED() { return [{ Identifier: 'typ', Name: t('schedule.col.type'), path: 'type.Name' }, { Identifier: 'dimension', Name: t('schedule.col.size'), path: 'run.Size' }]; }
    /** Pipes or ducts as lengths to buy, cut and join, per type, material and size. */
    function runCuts(key, cls, stock, more) {
      return { name: t('schedule.template.' + key), applicability: [{ entity: { name: cls } }], columns: [...SIZED(),
        { Identifier: 'material', Name: t('schedule.col.material'), path: 'material.Name' },
        { Identifier: 'langd', Name: t('schedule.col.length'), Unit: 'mm', path: 'run.Length' }, ...more],
      groupBy: ['typ', 'dimension', 'material'], sortBy: ['typ', 'dimension', 'material'], grandTotal: true, geometry: true,
      cutting: Object.assign({ length: 'langd', stock, kerf: 3, joints: true }, more.length ? { delivered: more[0].Identifier } : {}) };
    }
    /** The segments of pipes or ducts per system, type and size, with their number and running metres; a length the file lacks is measured. */
    function segments(key, cls, size, length) {
      return { name: t('schedule.template.' + key), applicability: [{ entity: { name: cls } }], columns: [
        { Identifier: 'system', Name: t('schedule.col.system'), path: 'system.Name' },
        { Identifier: 'typ', Name: t('schedule.col.type'), path: 'type.Name' }, ...size,
        { Identifier: 'lopmeter', Name: t('schedule.col.running'), Unit: 'm', Decimals: 2, path: length }],
      groupBy: ['system', 'typ', ...size.map((c) => c.Identifier)], totals: { lopmeter: 'sum' }, sortBy: ['system', 'typ', ...size.map((c) => c.Identifier)], grandTotal: true, geometry: true };
    }
    /** One of the app's schedules, checked. @param {string} name a key of TEMPLATES */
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
      s = s.replace(/\\X4\\([0-9A-Fa-f]+)\\X0\\/g, (_m, hex) => { let o = ''; for (let i = 0; i + 8 <= hex.length; i += 8) { const p = parseInt(hex.substr(i, 8), 16); o += p <= 0x10ffff ? String.fromCodePoint(p) : '\ufffd'; } return o; });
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
    const isOld = (schema) => /^IFC2X3/i.test(schema || '');

    /** Where the direct attributes are, by class, in IFC2X3 and IFC4 alike (the inherited ones of IfcRoot and IfcObject first). */
    const ROOT = { GlobalId: 0, Name: 2, Description: 3, ObjectType: 4 };
    const SPATIAL = /^IFC(SITE|BUILDING|BUILDINGSTOREY|SPACE|EXTERNALSPATIALELEMENT|SPATIALZONE|FACILITY|FACILITYPART|BRIDGE|ROAD|RAILWAY|MARINEFACILITY)/;
    const BY_CLASS = {
      IFCDOOR: { OverallHeight: 8, OverallWidth: 9, PredefinedType: 10, OperationType: 11, UserDefinedOperationType: 12 },
      IFCWINDOW: { OverallHeight: 8, OverallWidth: 9, PredefinedType: 10, PartitioningType: 11, UserDefinedPartitioningType: 12 },
      IFCSTAIRFLIGHT: { NumberOfRisers: 8, NumberOfTreads: 9, RiserHeight: 10, TreadLength: 11, PredefinedType: 12 },
      IFCSPACE: { CompositionType: 8, PredefinedType: 9, ElevationWithFlooring: 10 },
      IFCBUILDINGSTOREY: { CompositionType: 8, Elevation: 9 },
      IFCREINFORCINGBAR: { SteelGrade: 8, NominalDiameter: 9, CrossSectionArea: 10, BarLength: 11 },
      IFCBUILDING: { CompositionType: 8, ElevationOfRefHeight: 9, ElevationOfTerrain: 10 },
    };
    BY_CLASS.IFCDOORSTANDARDCASE = BY_CLASS.IFCDOOR; BY_CLASS.IFCWINDOWSTANDARDCASE = BY_CLASS.IFCWINDOW;
    const LENGTHS = new Set(['OverallHeight', 'OverallWidth', 'RiserHeight', 'TreadLength', 'ElevationWithFlooring', 'Elevation', 'ElevationOfRefHeight', 'ElevationOfTerrain', 'NominalDiameter', 'BarLength', 'RefElevation', 'MeshLength', 'MeshWidth', 'LongitudinalBarNominalDiameter',
      'TransverseBarNominalDiameter', 'LongitudinalBarSpacing', 'TransverseBarSpacing', 'NominalLength', 'AnchorageSlip', 'MinCurvatureRadius']);
    const AREAS = new Set(['CrossSectionArea', 'LongitudinalBarCrossSectionArea', 'TransverseBarCrossSectionArea']);
    /** An attribute's value in SI units: a length and an area are in the file's own. */
    const inSi = (rd, name, v) => (typeof v !== 'number' ? v : LENGTHS.has(name) ? v * rd.lengthFactor : AREAS.has(name) ? v * rd.areaFactor : v);
    /** IfcReinforcingBarType's attributes, which IFC4 gives a bar from its type instead of its own. */
    const BAR_TYPE = { NominalDiameter: 10, CrossSectionArea: 11, BarLength: 12 };
    const ofBar = (name) => Object.prototype.hasOwnProperty.call(BY_CLASS.IFCREINFORCINGBAR, name);
    const SYSTEMS = /^IFC(SYSTEM|DISTRIBUTIONSYSTEM|DISTRIBUTIONCIRCUIT|BUILDINGSYSTEM|BUILTSYSTEM)$/;
    /** The position of an occurrence's attribute, null when the class has none; PredefinedType's is data/ifc-places'. */
    function attributeIndex(cls, name, schema) {
      if (Object.prototype.hasOwnProperty.call(ROOT, name)) return ROOT[name];
      const spatial = SPATIAL.test(cls);
      if (name === (spatial ? 'LongName' : 'Tag')) return 7;
      const own = BY_CLASS[cls];
      // IFC2X3's IfcSpace has InteriorOrExteriorSpace where IFC4 has PredefinedType, and its doors and windows no PredefinedType.
      if (isOld(schema) && (cls === 'IFCSPACE' ? name === 'PredefinedType' : (own && own.PredefinedType === 10 && name !== 'OverallHeight' && name !== 'OverallWidth'))) return null;
      if (name === 'PredefinedType') { const at = places.predefined(cls, isOld(schema)); return at < 0 ? null : at; }
      return own && Object.prototype.hasOwnProperty.call(own, name) ? own[name] : null;
    }
    /** The classes' further own attributes, which no schedule has a column for and a comparison of versions reads (P-3187). */
    const ALSO = {
      IFCSITE: { CompositionType: 8, RefLatitude: 9, RefLongitude: 10, RefElevation: 11, LandTitleNumber: 12 },
      IFCPILE: { ConstructionType: 9 }, IFCELEMENTASSEMBLY: { AssemblyPlace: 8 }, IFCREINFORCINGBAR: { BarSurface: 13 },
      IFCREINFORCINGMESH: { SteelGrade: 8, MeshLength: 9, MeshWidth: 10, LongitudinalBarNominalDiameter: 11, TransverseBarNominalDiameter: 12, LongitudinalBarCrossSectionArea: 13, TransverseBarCrossSectionArea: 14, LongitudinalBarSpacing: 15, TransverseBarSpacing: 16 },
      IFCTENDON: { SteelGrade: 8, NominalDiameter: 10, CrossSectionArea: 11, TensionForce: 12, PreStress: 13, FrictionCoefficient: 14, AnchorageSlip: 15, MinCurvatureRadius: 16 },
      IFCMECHANICALFASTENER: { NominalDiameter: 8, NominalLength: 9 }, IFCDISTRIBUTIONPORT: { FlowDirection: 7, SystemType: 9 },
    };
    /** What turns a file's lengths and areas into SI, from its units (data/ifc-step). @param {any} units */
    const factorsOf = (units) => ({ lengthFactor: LABELS[String((units || {}).LENGTHUNIT || 'm')] || 1, areaFactor: LABELS[String((units || {}).AREAUNIT || 'm²')] || 1 });
    /**
     * The attributes an entity's class has of its own, beside those of IfcRoot, IfcObject and Tag that the element table holds: a door's
     * OverallWidth, a flight's NumberOfRisers, a storey's Elevation and every PredefinedType, in SI units. One the schema lacks is left
     * out, and an empty one is null. @param {string} cls in capitals @param {string} text from _entities @param {{schema: string, units: any}} facts the model's
     * @returns {Object<string, {value: any, unit: 'm'|'m²'|''}>}
     */
    function ownAttributes(cls, text, facts) {
      const args = argsOf(text); const by = factorsOf(facts.units); const out = {};
      const put = (name, at) => { if (at !== null && at < args.length) out[name] = { value: inSi(by, name, plain(args[at])), unit: LENGTHS.has(name) ? 'm' : AREAS.has(name) ? 'm²' : '' }; };
      for (const name of Object.keys(BY_CLASS[cls] || {})) if (name !== 'PredefinedType') put(name, attributeIndex(cls, name, facts.schema));
      for (const [name, at] of Object.entries(ALSO[cls] || {})) put(name, at);
      const x = { cls, args }; if (attributeIndex(cls, 'PredefinedType', facts.schema) !== null) out.PredefinedType = { value: predefinedOf(x, facts.schema), unit: '' };
      return out;
    }
    const TYPE_ATTRS = { Name: 2, Description: 3, ApplicableOccurrence: 4, Tag: 7, ElementType: 8 };
    /** The attributes the element table already has (data/ifc-step: guid, namn, beskrivning, objekttyp, tagg). */
    const IN_TABLE = new Set(['GlobalId', 'Name', 'Description', 'ObjectType', 'Tag', 'LongName']);
    /** The PredefinedType of an entity read from its STEP text. */
    function predefinedOf(x, schema) {
      const idx = attributeIndex(x.cls, 'PredefinedType', schema);
      return idx === null ? null : places.predefinedOf(x.cls, x.args, isOld(schema));
    }

    // ---- reading the model ----------------------------------------------------------------------------------------------
    const RELS = ['IFCRELCONTAINEDINSPATIALSTRUCTURE', 'IFCRELAGGREGATES', 'IFCRELNESTS', 'IFCRELASSIGNSTOGROUP', 'IFCRELVOIDSELEMENT', 'IFCRELFILLSELEMENT', 'IFCRELDEFINESBYTYPE', 'IFCRELASSOCIATESCLASSIFICATION', 'IFCRELASSOCIATESMATERIAL', 'IFCRELCOVERSSPACES'];
    /** What a run reads of the model, each part once and only when the definition needs it. */
    function reader(handle) {
      const e = handle.engine;
      const all = async (sql, params) => { const r = await e.exec(sql, params || []); return r[0] ? r[0].values : []; };
      const facts = handle.meta.model || {};
      const schema = String(facts.schema || '');
      const { lengthFactor, areaFactor } = factorsOf(facts.units);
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
        const up = new Map(); const via = new Map(); const typeOf = new Map(); const classOf = new Map(); const boundaries = new Map(); const groups = new Map(); const materialOf = new Map(); const covers = new Map();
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
          else if (cls === 'IFCRELCOVERSSPACES') for (const x of refs(a[5])) add(covers, x, ref(a[4]));
          else if (cls.startsWith('IFCRELSPACEBOUNDARY') && ref(a[5]) !== null) add(boundaries, ref(a[5]), ref(a[4]));
        }
        relations = { up, via, typeOf, classOf, boundaries, groups, materialOf, covers };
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
      return { all, facts, schema, lengthFactor, areaFactor, entities, entity, rels, long, valuesOf };
    }

    /** An element's attribute: from the element table where it is there, else from its STEP text. */
    function attributeOf(rd, el, name) {
      const idx = attributeIndex(el.cls, name, rd.schema);
      if (idx === null) return null;
      if (idx === 0) return el.guid;
      if (idx === 2) return el.namn;
      if (idx === 3) return el.beskrivning;
      if (idx === 4) return el.objekttyp;
      if (idx === 7 && name !== 'PredefinedType') return el.tagg;
      const x = rd.entity(el.id);
      if (!x) return null;
      return name === 'PredefinedType' ? predefinedOf(x, rd.schema) : inSi(rd, name, plain(x.args[idx]));
    }
    /** An element's type's attribute. */
    function typeAttributeOf(rd, rel, el, name) {
      if (name === 'Name') return el.typnamn;
      const x = rd.entity(rel.typeOf.get(el.id));
      if (!x) return null;
      if (name === 'PredefinedType') return places.predefinedOf(x.cls, x.args, isOld(rd.schema));
      if (x.cls === 'IFCREINFORCINGBARTYPE' && Object.prototype.hasOwnProperty.call(BAR_TYPE, name)) return inSi(rd, name, plain(x.args[BAR_TYPE[name]]));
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
      // IFC2X3 has a room's coverings in the storey and relates them to the room (IFC4 has them in it).
      if (!relation) for (const s of rel.covers.get(id) || []) out.push(s);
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
     * The parts of an element's material that a material take-off gives a row each, with the share of the element's volume each has
     * (null when the model gives none) and its thickness in metres; an element without material is one part without a name.
     */
    function layersOf(rd, rel, el) {
      const x = rd.entity(materialRootOf(rel, el));
      const materialOf = (id) => { const m = rd.entity(id); return m && m.cls === 'IFCMATERIAL' ? m : null; };
      const part = (m, name, category, thickness, share) => ({ material: m ? plain(m.args[0]) : null, name, category: category || (m ? plain(m.args[2]) : null), thickness, share, covers: true, position: 1 });
      const set = x && USAGES.has(x.cls) ? rd.entity(ref(x.args[0])) : x;
      if (!set) return [part(null, null, null, null, 1)];
      if (set.cls === 'IFCMATERIAL') return [part(set, null, null, null, 1)];
      if (!MATERIAL_SETS[set.cls]) return [part(null, null, null, null, 1)];
      const parts = materialChildren(set).map((id) => {
        const item = rd.entity(id);
        if (!item || item.cls === 'IFCMATERIAL') return part(item, null, null, null, null);
        const a = item.args; const m = materialOf(materialChildren(item)[0]);
        if (/^IFCMATERIALLAYER/.test(item.cls)) return part(m, plain(a[3]), plain(a[5]), typeof a[1] === 'number' ? a[1] * rd.lengthFactor : null, null);
        if (item.cls === 'IFCMATERIALCONSTITUENT') { const f = plain(a[3]); return part(m, plain(a[0]), plain(a[4]), null, typeof f === 'number' ? f : null); }
        return part(m, plain(a[0]), plain(a[5]), null, null);
      });
      if (!parts.length) return [part(null, null, null, null, 1)];
      const total = parts.reduce((s, p) => s + (p.thickness || 0), 0);
      if (total > 0) for (const p of parts) p.share = p.thickness ? p.thickness / total : 0;
      // Fractions count as shares only when every part has one, as each other's (they should add up to one).
      else if (parts.every((p) => typeof p.share === 'number' && p.share > 0)) { const all = parts.reduce((s, p) => s + p.share, 0); for (const p of parts) p.share /= all; }
      else for (const p of parts) p.share = parts.length === 1 ? 1 : null;
      parts.forEach((p, i) => { p.position = i + 1; p.covers = total > 0 || parts.length === 1; });
      return parts;
    }

    /**
     * A schedule of a model: the elements the applicability takes, a row each (or a row per group), with the columns' values.
     * @param {string} modelId @param {any} definition the definition, or its JSON text @param {{provisions?: boolean}} [options] provisions: those for void too, as in a drawing's rule
     * @returns {Promise<{columns: Array<{name: string, type: string, label: string}>, rows: any[][], definition: any, elements: number, calculated: number, without: number, provisions: number, bare: string[], byId: Map<number, any[]>}>}
     */
    async function run(modelId, definition, options = {}) {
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
      const paths = def.columns.map((c) => (c.Formula ? { kind: 'formula' } : fromReference(c.ReferencePath)));
      const places = new Map(def.columns.map((c, i) => [c.Identifier, i]));
      const formulaOf = def.columns.map((c) => (c.Formula ? formulas.parse(c.Formula, (x) => places.has(x) || x === WASTE) : null));
      const kinds = new Set(paths.map((p) => p.kind));
      const needsArgs = !!def.waste || facets.some((f) => f.attribute || (f.entity && f.entity.predefinedType)) || paths.some((p) => p.kind === 'attr' && !IN_TABLE.has(String(p.name)));
      const predefined = !!def.waste || paths.some((p) => p.kind === 'attr' && p.name === 'PredefinedType');
      const bars = paths.some((p) => p.kind === 'attr' && ofBar(p.name));
      const needsRels = facets.some((f) => f.partOf || f.classification || (f.entity && f.entity.predefinedType)) || ['room', 'classification', 'typeattr', 'materialitem', 'layer', 'system', 'whole'].some((k) => kinds.has(k)) || bars || predefined;
      const rel = needsRels ? await rd.rels() : null;
      if (needsArgs) await rd.entities(all.map((el) => el.id));
      if (rel && (of('entity').some((f) => f.predefinedType) || kinds.has('typeattr') || bars || predefined)) await rd.entities(all.map((el) => rel.typeOf.get(el.id)).filter((x) => x !== undefined));
      if (rel && (of('classification').length || kinds.has('classification'))) await loadClasses(rd, rel, all);
      if (rel && kinds.has('whole')) await rd.entities(all.map((el) => rel.up.get(el.id)).filter((x) => x !== undefined));
      if (rel && kinds.has('system')) await rd.entities(all.flatMap((el) => rel.groups.get(el.id) || []));
      if (rel && (kinds.has('materialitem') || kinds.has('layer'))) await loadMaterials(rd, rel, all);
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
      // The proposals of holes among them, however the file says that they are such.
      const asked = all.some((el) => PROVISION_CLASS.test(el.cls)) ? await quantities.provisionsOf(handle.engine) : new Set(); const skipped = options.provisions || asksForProvisions(facets) ? new Set() : asked; let provisions = 0;
      const props = await Promise.all(of('property').map((f) => Promise.all([rd.long('_properties', f.propertySet, f.baseName), rd.long('_quantities', f.propertySet, f.baseName)])));
      const propsOf = props.map(([p, q]) => {
        const m = new Map();
        for (const r of p.concat(q)) { const l = m.get(r[0]); if (l) l.push(r[3]); else m.set(r[0], [r[3]]); }
        return m;
      });
      const values = await Promise.all(paths.map((p) => (['property', 'quantity', 'typeprop'].includes(p.kind) ? rd.valuesOf(p.kind, p.set === PROVISION_SETS[0] ? { enumeration: PROVISION_SETS } : p.set, p.name) : null)));

      /** Whether an element meets every facet. */
      function applies(el) {
        let pi = 0;
        for (const f of facets) {
          if (f.entity) {
            if (!matches(upper(f.entity.name), el.cls)) return false;
            if (f.entity.predefinedType !== undefined && f.entity.predefinedType !== null) {
              let pdt = attributeOf(rd, el, 'PredefinedType');
              if (!pdt || pdt === 'NOTDEFINED') pdt = rel ? typeAttributeOf(rd, rel, el, 'PredefinedType') : null;
              const actual = asked.has(el.id) ? PROVISION : pdt === 'USERDEFINED' ? (el.objekttyp || (rel ? typeAttributeOf(rd, rel, el, 'ElementType') : null)) : pdt;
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
      /** An element's PredefinedType, or its type's where its own says nothing. */
      const kindOf = (el) => { const own = attributeOf(rd, el, 'PredefinedType'); return own && own !== 'NOTDEFINED' ? own : typeAttributeOf(rd, rel, el, 'PredefinedType') || own; };
      /** The value of a column for an element. */
      function valueOf(el, p, i) {
        switch (p.kind) {
          case 'class': return el.typ;
          case 'attr': { if (p.name === 'PredefinedType') return kindOf(el); const v = attributeOf(rd, el, p.name); return v === null && bars && el.cls === 'IFCREINFORCINGBAR' && ofBar(p.name) ? typeAttributeOf(rd, rel, el, p.name) : v; }
          case 'whole': { const x = rel.via.get(el.id) === 'IFCRELAGGREGATES' ? rd.entity(rel.up.get(el.id)) : null; return x ? plain(x.args[2]) : null; }
          case 'system': return (rel.groups.get(el.id) || []).map((id) => rd.entity(id)).filter((x) => x && SYSTEMS.test(x.cls)).map((x) => plain(x.args[2])).filter(Boolean).join(', ') || null;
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
      /** The elements the applicability takes. */
      const chosen = [];
      for (let k = 0; k < all.length; k++) {
        if (k && k % 2000 === 0) await new Promise((r) => setTimeout(r, 0));
        if (!applies(all[k])) continue; if (skipped.has(all[k].id)) provisions++; else chosen.push(all[k]);
      }
      // The quantities the file lacks, measured on the geometry when the definition asks for it; the geometry is read only then.
      const quantityCols = paths.map((p, i) => (p.kind === 'quantity' && /^Qto_/.test(String(p.set)) ? i : -1)).filter((i) => i >= 0);
      const layerKinds = paths.some((p) => p.kind === 'layer' && (p.name === 'Area' || p.name === 'Volume')) ? /** @type {Array<'area'|'volym'>} */ (['area', 'volym']) : [];
      const fileQuantities = layerKinds.length ? await quantities.fromFile(modelId) : new Map();
      const none = (v) => v === null || v === undefined;
      const lacks = (el) => quantityCols.some((i) => !values[i].has(el.id) && quantities.answers(el.cls, String(paths[i].name)))
        || layerKinds.some((k) => none((fileQuantities.get(el.id) || {})[k]) && quantities.answersKind(el.cls, k));
      const need = def.geometry ? chosen.filter(lacks) : [];
      // How many bars an element holds is counted in its shape, in the file itself, where its quantities do not say.
      const barCol = paths.findIndex((p) => p.kind === 'quantity' && `${p.set}.${p.name}` === BARS_PATH);
      const unsaid = def.geometry && barCol >= 0 ? chosen.filter((el) => el.cls === 'IFCREINFORCINGBAR' && !values[barCol].has(el.id)) : [];
      // What the app draws, and many files, have a pipe's or a duct's size in its profile and not among its properties (P-1578).
      const sizeCols = paths.map((p, i) => (sizeAt(p) ? i : -1)).filter((i) => i >= 0);
      const unsized = def.geometry ? chosen.filter((el) => (el.cls === 'IFCPIPESEGMENT' || el.cls === 'IFCDUCTSEGMENT') && sizeCols.some((i) => !values[i].has(el.id))) : [];
      const file = unsaid.length || unsized.length ? await model.original(modelId) : null;
      const held = modelId + ':' + (handle.meta.updatedAt || '') + datasets.waits(modelId); const bytesOf = async () => new Uint8Array(/** @type {any} */ (file).bytes);
      const inShape = new Map(file && unsaid.length ? await D.require('data/ifc-step').barCounts(held, bytesOf, unsaid.map((el) => el.id)) : []);
      const runs = new Map(file && unsized.length ? await D.require('data/ifc-step').runShapes(held, bytesOf, unsized.map((el) => el.id)) : []);
      const solid = new Set();
      // The installations' sizes and lengths: the file's own quantity first, whichever of the classes the element is.
      const runCols = paths.filter((p) => p.kind === 'run'); const lengths = runCols.some((p) => p.name === 'Length') ? await rd.valuesOf('quantity', RUN_QUANTITIES, 'Length') : new Map();
      const measuresOf = def.geometry && runCols.length && chosen.length ? await D.ensure(['draw'], () => D.require('analysis/run-measures')).then((x) => x.read(modelId, held)) : new Map();
      if (def.geometry && runCols.some((p) => p.name === 'Length')) for (const el of chosen) if (quantities.answers(el.cls, 'Length') && /SEGMENT$/.test(el.cls) && !lengths.has(el.id) && none((measuresOf.get(el.id) || {}).length) && !need.includes(el)) need.push(el);
      // Where the elements stand along the model's lines; without a line in the model its shapes are not read.
      const placed = kinds.has('line') && chosen.length ? await D.ensure(['road'], async () => {
        const reading = D.require('data/road-reading'); const src = await reading.sourceOf(modelId); if (!(await reading.linesOf(src)).some((x) => x.line)) return null;
        const { stationText } = D.require('data/alignment'); const { formatNumber } = D.require('ui/i18n');
        return { at: await reading.placesOf(src, await D.require('viz/model-draw').meshesOf(modelId), chosen.map((el) => el.id)), write: (/** @type {number} */ v) => stationText(v, (/** @type {number} */ x) => formatNumber(x, { maximumFractionDigits: 2, useGrouping: false })) };
      }) : null;
      /** What a line's column says of an element; `note` says that the line is the nearest and not the file's. */
      function lineValue(el, name, note) {
        const x = placed ? placed.at.get(el.id) : null; if (!x || !x.item) return null;
        if (name === 'Name') { if (x.by === 'nearest') note(); return x.item.name; }
        const p = x.place; if (!p) return null;
        if (name === 'Station') return placed.write(p.station);
        if (name === 'From' || name === 'To') return x.at === 'stretch' ? placed.write(x.item.line.station(name === 'From' ? x.from : x.to)) : null;
        if (name === 'Side') return p.side ? t(p.side === 'left' ? 'road.place.left' : 'road.place.right') : '';
        return name === 'Offset' ? p.offset : name === 'Height' ? p.height : p.distance;
      }
      /** A part's size or length; `note` says that it is read from the shape. */
      function runValue(el, name, note) {
        const m = measuresOf.get(el.id) || {};
        if (name === 'Size') { if (m.size && m.shape) note(); return m.size || null; }
        if (!/SEGMENT$/.test(el.cls)) return null;
        if (lengths.has(el.id)) return lengths.get(el.id).value;
        const v = none(m.length) ? stats.has(el.id) ? quantities.measuresOf(el.cls, stats.get(el.id)).Length : null : m.length;
        if (none(v)) return null;
        note(); return v;
      }
      const stats = need.length ? await quantities.measured(modelId, { spaces: need.some((el) => el.cls === 'IFCSPACE') }) : new Map();
      /** An element's area or volume for its layers: the file's, else the geometry's. */
      function wholeOf(el, k, note) {
        const f = (fileQuantities.get(el.id) || {})[k];
        // Without openings the file's gross value is the net one, and the list says so (P-1543).
        if (!none(f)) { if (fileQuantities.get(el.id).bara[k]) solid.add(el.id); return f; }
        const v = quantities.kindOf(el.cls, stats.get(el.id), k);
        if (v !== null) note();
        return v;
      }
      /** The value of a layer's column. */
      function layerValue(el, part, name, note) {
        if (name === 'Material') return part.material;
        if (name === 'Name') return part.name;
        if (name === 'Category') return part.category;
        if (name === 'Position') return part.position;
        if (name === 'Thickness') return part.thickness;
        const thick = part.thickness && part.share ? part.thickness / part.share : null;
        // A layer covers the whole area; the area over the thickness, or the volume through it, where one of the two is missing.
        if (name === 'Area' && !part.covers) return null;
        if (name === 'Area') { const a = wholeOf(el, 'area', note); if (a !== null) return a; const v = thick ? wholeOf(el, 'volym', note) : null; return v !== null && thick ? v / thick : null; }
        if (part.share === null) return null;
        const v = wholeOf(el, 'volym', note);
        if (v !== null) return v * part.share;
        const a = thick ? wholeOf(el, 'area', note) : null;
        return a !== null && part.thickness ? a * part.thickness : null;
      }
      const out = []; const taken = new Map(); const owners = []; const measuredIn = [];
      const calculated = new Set(); const without = new Set();
      const keys = def.omitEmpty ? def.groupBy.map((g) => def.columns.findIndex((c) => c.Identifier === g)) : [];
      const layered = kinds.has('layer');
      for (let k = 0; k < chosen.length; k++) {
        const el = chosen[k];
        if (k && k % 2000 === 0) await new Promise((r) => setTimeout(r, 0));
        for (const part of layered ? layersOf(rd, rel, el) : [null]) {
          const notes = new Set(); const env = new Map(def.waste ? [[WASTE, def.waste[String(kindOf(el))] || 0]] : []); let gap = false;
          const row = def.columns.map((c, i) => {
            const p = paths[i];
            let v = null;
            if (p.kind === 'formula') {
              v = formulaOf[i].run(env);
              if (formulaOf[i].refs.some((r) => notes.has(r))) notes.add(c.Identifier);
            } else {
              v = p.kind === 'line' ? lineValue(el, String(p.name), () => notes.add(c.Identifier)) : p.kind === 'run' ? runValue(el, p.name, () => notes.add(c.Identifier)) : p.kind === 'layer' ? layerValue(el, part, p.name, () => notes.add(c.Identifier)) : valueOf(el, p, i);
              if (none(v) && p.kind === 'quantity' && stats.has(el.id) && /^Qto_/.test(String(p.set))) {
                const m = quantities.measuresOf(el.cls, stats.get(el.id))[String(p.name)];
                if (m !== undefined) { v = m; notes.add(c.Identifier); }
              }
              if (none(v) && sizeAt(p) && runs.get(el.id) && runs.get(el.id).size && String(p.set).startsWith('Pset_' + (el.cls === 'IFCDUCTSEGMENT' ? 'Duct' : 'Pipe'))) { v = /** @type {any} */ (sizeAt(p))(runs.get(el.id).size); if (!none(v)) notes.add(c.Identifier); }
              // A bar without a shape is one.
              if (none(v) && i === barCol && def.geometry && el.cls === 'IFCREINFORCINGBAR') { v = inShape.get(el.id) || 1; if (inShape.get(el.id)) notes.add(c.Identifier); }
              if (none(v) && ((p.kind === 'run' && p.name === 'Length' && /SEGMENT$/.test(el.cls)) || p.kind === 'quantity' || (p.kind === 'layer' && (p.name === 'Area' || p.name === 'Volume')))) gap = true;
              if (typeof v === 'boolean') v = v ? 'true' : 'false';
              if (typeof v === 'number' && c.Unit) v = v / UNITS[c.Unit];
              if (c.Words && PARTS.includes(v)) v = t('schedule.part.' + v);
            }
            v = round(v);
            env.set(c.Identifier, v);
            return v;
          });
          // omitEmpty: an element without a value in any group column, such as a door without a type, is left out.
          if (keys.length && keys.every((i) => row[i] === null || row[i] === undefined || row[i] === '')) continue;
          if (!taken.has(el.id)) taken.set(el.id, out.length);
          if (notes.size) calculated.add(el.id);
          if (gap) without.add(el.id);
          out.push(row); owners.push(el.id); measuredIn.push(notes);
        }
      }
      // `bare`: the rooms that a description of the rooms' coverings (P-816) says nothing of, since none is modelled there.
      const bare = [];
      if (rel && of('entity').some((f) => upper(f.name) === 'IFCCOVERING') && def.groupBy.some((g) => paths[places.get(g)].kind === 'room')) {
        const covered = new Set(chosen.flatMap((el) => roomsOf(rd, rel, el, byId).map((x) => x.id)));
        await rd.entities(Array.from(byId.keys()));
        // A space outside or a gross area is no room to describe.
        const inside = (id) => { const x = rd.entity(id); return !x || !/^(EXTERNAL|GFA)$/.test(String(plain(x.args[9]))); };
        for (const r of Array.from(byId.values()).sort((a, b) => compare(a.namn, b.namn))) if (!covered.has(r.id) && inside(r.id)) bare.push([r.namn, r.tagg].filter(Boolean).join(' ') || '#' + r.id);
      }
      // `byId`: each element taken (its STEP id) with its values before grouping, for the drawings' rule and labels (viz/model-sheets).
      const covers = taken.size > 1 && Object.values(def.totals || {}).includes('sum') ? await quantities.wholesOf(modelId, { measure: def.geometry, among: taken.keys() }) : new Map();
      return Object.assign(shape(def, out, { owners, measured: measuredIn, covers }), { definition: def, elements: taken.size, calculated: calculated.size, without: without.size, provisions, bare, ...(solid.size ? { gross: { used: Array.from(solid).filter((id) => taken.has(id)).length, only: 0 } } : {}), byId: new Map(Array.from(taken, ([id, k]) => [id, out[k]])) });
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
      if (fn === 'min') return nums.reduce((a, b) => (b < a ? b : a));
      if (fn === 'max') return nums.reduce((a, b) => (b > a ? b : a));
      return round(nums.reduce((s, v) => s + v, 0) / nums.length);
    }
    /** The columns whose value belongs to a layer and not to its element: the layers' and the formulas that read them. */
    function ofLayers(def) {
      const out = new Set();
      for (const c of def.columns) {
        if (c.Formula ? formulas.parse(c.Formula, () => true).refs.some((r) => out.has(r)) : fromReference(c.ReferencePath).kind === 'layer') out.add(c.Identifier);
      }
      return out;
    }
    /**
     * The rows grouped, summed and sorted as the definition says, with the columns' names, words and types.
     * @param {any} def @param {any[][]} rows @param {{owners?: number[], measured?: Array<Set<string>>, covers?: Map<number, number[]>}} [facts] per row the element it is
     *   of (an element's layers share it, and its own quantities are summed once) and the columns measured on the geometry; covers: the wholes
     *   that are counted in their parts, which a sum does not have beside those parts
     */
    function shape(def, rows, facts = {}) {
      const cols = def.columns.map((c) => ({ name: c.Identifier, label: c.Unit && !/\(/.test(c.Name) ? `${c.Name} (${c.Unit})` : c.Name }));
      const at = (id) => cols.findIndex((c) => c.name === id);
      const layerCols = ofLayers(def);
      const owners = facts.owners || rows.map((_r, k) => k);
      const every = rows.map((_r, k) => k);
      /** The rows of a list that stand for an element each. */
      const oncePer = (list) => { if (!layerCols.size) return list; const seen = new Set(); return list.filter((k) => !seen.has(owners[k]) && !!seen.add(owners[k])); };
      /** A column's values in a list of rows: a layer's in each row, an element's once. */
      const valuesIn = (list, i) => {
        const of = layerCols.has(cols[i].name) ? list : oncePer(list);
        if (def.totals[cols[i].name] !== 'sum' || !facts.covers || !facts.covers.size) return of.map((k) => rows[k][i]);
        const left = once.leftOut(of.filter((k) => typeof rows[k][i] === 'number').map((k) => owners[k]), facts.covers);
        return of.filter((k) => !left.has(owners[k])).map((k) => rows[k][i]);
      };
      const measuredText = (list) => def.columns.filter((c) => list.some((k) => facts.measured && facts.measured[k] && facts.measured[k].has(c.Identifier))).map((c) => c.Name).join(', ') || null;
      if (def.cutting) return cutUp(def, oncePer(every).map((k) => rows[k]), cols);
      let table = def.geometry ? rows.map((r, k) => r.concat([measuredText([k])])) : rows;
      const grouped = def.groupBy.length > 0;
      const sorting = (list) => list.map((s) => ({ i: at(s.replace(/^-/, '')), desc: s.startsWith('-') })).filter((o) => o.i >= 0);
      const inOrder = (order) => (a, b) => { for (const o of order) { const c = compare(a[o.i], b[o.i]); if (c) return o.desc ? -c : c; } return 0; };
      let kinds = null; let opens = new Map();
      if (def.headings) {
        // The groups first, each the way sortBy has it, then the rows within them; one row per element's layer, as without groups.
        const keys = def.groupBy.map(at); const items = table;
        const order = sorting(def.groupBy.map((id) => (def.sortBy.includes('-' + id) ? '-' + id : id)).concat(def.sortBy.length ? def.sortBy : [cols[0].name])); const by = inOrder(order);
        const made = outline.build(every.slice().sort((a, b) => by(items[a], items[b])), keys, (n) => items[n].concat([null]),
          (list) => cols.map((c, i) => { const fn = def.totals[c.name]; return fn && !keys.includes(i) ? aggregate(fn, valuesIn(list, i)) : null; }).concat(def.geometry ? [measuredText(list)] : [], [oncePer(list).length]), def.headings !== 'only');
        table = made.rows; kinds = made.kinds; opens = made.opens;
      } else if (grouped) {
        const keys = def.groupBy.map(at);
        const groups = new Map();
        for (const n of every) {
          const k = JSON.stringify(keys.map((i) => rows[n][i]));
          const g = groups.get(k);
          if (g) g.push(n); else groups.set(k, [n]);
        }
        table = Array.from(groups.values()).map((list) => cols.map((c, i) => {
          if (keys.includes(i)) return rows[list[0]][i];
          const fn = def.totals[c.name];
          if (fn) return aggregate(fn, valuesIn(list, i));
          const vals = list.map((k) => rows[k][i]);
          // Without a total a column shows its value when the group agrees on it.
          return vals.every((v) => v === vals[0]) ? vals[0] : null;
        }).concat(def.geometry ? [measuredText(list)] : [], [oncePer(list).length]));
      }
      if (def.geometry) cols.push({ name: MEASURED, label: t('schedule.col.measured') });
      if (grouped) cols.push({ name: COUNT, label: t('schedule.col.count') });
      if (!kinds) table = table.slice().sort(inOrder(sorting(def.sortBy.length ? def.sortBy : def.groupBy.length ? def.groupBy : [cols[0].name])));
      if (def.grandTotal && table.length) {
        const total = cols.map((c, i) => {
          if (c.name === COUNT) return oncePer(every).length;
          const fn = def.totals[c.name];
          return fn ? aggregate(fn, valuesIn(every, i)) : null;
        });
        const label = kinds ? -1 : cols.findIndex((c, i) => total[i] === null && c.name !== COUNT && c.name !== MEASURED);
        if (label >= 0) total[label] = t('schedule.total');
        table.push(total);
        if (kinds) kinds.push('total');
      }
      // A column's Decimals round its numbers as they are shown, after the sums.
      const decimals = cols.map((c) => { const col = def.columns.find((x) => x.Identifier === c.name); return col && col.Decimals !== undefined ? 10 ** col.Decimals : null; });
      if (decimals.some((d) => d !== null)) table = table.map((r) => r.map((v, i) => (decimals[i] !== null && typeof v === 'number' ? Math.round(v * decimals[i]) / decimals[i] : v)));
      const types = cols.map((c, i) => {
        if (c.name === COUNT) return 'integer';
        if (c.name === MEASURED) return 'text';
        const vals = table.map((r) => r[i]).filter((v) => v !== null && v !== undefined && v !== '' && v !== t('schedule.total'));
        return vals.length && vals.every((v) => typeof v === 'number') ? 'number' : 'text';
      });
      // A number column keeps numbers only; the total's word moves to a text column or stays out.
      const last = def.grandTotal && table.length ? table.length - 1 : -1;
      if (last >= 0) {
        const at0 = table[last].indexOf(t('schedule.total')); const to = types.findIndex((x, i) => x === 'text' && cols[i].name !== MEASURED && table[last][i] === null);
        if (at0 >= 0 && types[at0] !== 'text' && to >= 0) { table[last][to] = table[last][at0]; table[last][at0] = null; }
      }
      const shown = (v, i, k) => {
        if (types[i] !== 'text') return typeof v === 'string' ? null : v;
        if (def.yesNo && (v === 'true' || v === 'false')) return yesNo(v === 'true');
        return def.dash && (kinds ? kinds[k] === 'item' : k !== last) && (v === null || v === undefined || v === '') ? '-' : v;
      };
      // A heading without a value says so where its column has texts; without subtotals nothing is counted.
      for (const [k, own] of opens) if (own.every((i) => table[k][i] === null || table[k][i] === undefined || table[k][i] === '') && types[own[0]] === 'text') table[k][own[0]] = t('schedule.group.none', { column: cols[own[0]].label });
      if (def.headings === 'only') { cols.pop(); table = table.map((r) => r.slice(0, cols.length)); }
      // What was measured is a remark, so it stands last, after the number of elements.
      const remark = cols.findIndex((c) => c.name === MEASURED);
      if (remark >= 0 && remark < cols.length - 1) { for (const list of [cols, types]) /** @type {any[]} */ (list).push(...list.splice(remark, 1)); table = table.map((r) => r.filter((_v, i) => i !== remark).concat([r[remark]])); }
      const columns = cols.map((c, i) => ({ name: c.name, type: types[i], label: c.label })); const out = table.map((r, k) => r.map((v, i) => shown(v, i, k)));
      return kinds ? { columns: [{ name: outline.KIND, type: 'text', label: t('schedule.col.row') }].concat(columns), rows: out.map((r, k) => [outline.wordOf(kinds[k])].concat(r)) } : { columns, rows: out };
    }
    /**
     * The rows as a cutting plan: per group the stock lengths to buy, how many are cut alike, into what, and what is left of each. The
     * pieces longer than every stock length, and the elements without a length, have rows of their own that say so.
     * @param {any} def @param {any[][]} rows @param {Array<{name: string, label: string}>} cols
     */
    function cutUp(def, rows, cols) {
      const i18n = D.require('ui/i18n');
      const { length, stock, kerf, joints, delivered } = def.cutting;
      const li = cols.findIndex((c) => c.name === length); const di = delivered ? cols.findIndex((c) => c.name === delivered) : -1;
      const unit = def.columns[li].Unit; const metres = UNITS[unit];
      const keys = def.groupBy.filter((id) => id !== length).map((id) => cols.findIndex((c) => c.name === id));
      const groups = new Map();
      for (const r of rows) {
        const k = JSON.stringify(keys.map((i) => r[i]));
        const g = groups.get(k);
        if (g) g.push(r); else groups.set(k, [r]);
      }
      const written = (list) => list.map((x) => `${i18n.formatNumber(x.count)} × ${i18n.formatNumber(x.length)}`).join(' + ');
      const whole = (v) => Math.round(v * 1e4) / 1e4;
      const order = Array.from(groups.values()).sort((a, b) => { for (const i of keys) { const c = compare(a[0][i], b[0][i]); if (c) return c; } return 0; });
      const table = []; let count = 0; let bought = 0; let left = 0; let joined = 0;
      for (const list of order) {
        // The length the type is delivered in, when the whole group says one and the same, else the lengths given.
        const says = di < 0 ? [] : Array.from(new Set(list.map((r) => r[di]))); const own = says.length === 1 && typeof says[0] === 'number' && says[0] > 0 ? [whole(says[0])] : stock;
        const head = keys.map((i) => { const v = list[0][i]; return v === undefined || v === '' ? null : v; });
        const has = list.map((r) => r[li]).filter((v) => typeof v === 'number' && v > 0).map(whole);
        // What is longer than the longest length is whole lengths and a rest, joined.
        const most = own.reduce((a, b) => Math.max(a, b), 0); const apart = new Map(); let seams = 0;
        const pieces = !joints ? has : has.flatMap((p) => { const n = Math.ceil(p / most - 1e-6); if (n < 2) return [p]; apart.set(p, (apart.get(p) || 0) + 1); seams += n - 1; return Array(n - 1).fill(most).concat(whole(p - most * (n - 1))); });
        const made = cuttingPlan.plan(pieces, { stock: own, kerf }); joined += seams;
        for (const b of made.bars) {
          count += b.count; bought += b.stock * b.count * metres; left += b.waste * b.count * metres;
          table.push(head.concat([b.stock, b.count, written(b.pieces), whole(b.waste), round(b.stock * b.count * metres), round(b.waste * b.count * metres)]));
        }
        if (seams) table.push(head.concat([null, null, t('schedule.cutting.joints', { n: seams, pieces: written(Array.from(apart, ([l, n]) => ({ length: l, count: n }))) }), null, null, null]));
        const long = new Map(); for (const p of made.long) long.set(p, (long.get(p) || 0) + 1);
        if (long.size) table.push(head.concat([null, null, t('schedule.cutting.long', { pieces: written(Array.from(long, ([l, n]) => ({ length: l, count: n }))) }), null, null, null]));
        if (list.length > has.length) table.push(head.concat([null, null, t('schedule.cutting.nolength', { n: list.length - has.length }), null, null, null]));
      }
      if (def.grandTotal && table.length) {
        const row = keys.map(() => null).concat([null, count, joined ? t('schedule.cutting.joints.total', { n: joined }) : null, null, round(bought), round(left)]);
        row[keys.length ? 0 : 2] = t('schedule.total');
        table.push(row);
      }
      const text = (id, label, type) => ({ name: id, type, label });
      return { columns: keys.map((i) => text(cols[i].name, cols[i].label, 'text')).concat([
        text('handelslangd', `${t('schedule.col.stock')} (${unit})`, 'number'), text(COUNT, t('schedule.col.count'), 'integer'), text('kapas_till', t('schedule.col.cuts'), 'text'),
        text('spill', `${t('schedule.col.left')} (${unit})`, 'number'), text('kop', `${t('schedule.col.buy')} (m)`, 'number'), text('spill_summa', `${t('schedule.col.left.sum')} (m)`, 'number')]), rows: table };
    }
    /** True and false as the schedule writes them (JA, NEJ). @param {boolean} v */
    const yesNo = (v) => t(v ? 'schedule.yes' : 'schedule.no');
    /**
     * A schedule's rows as texts for paper (its PDF, a sheet): numbers in the language shown with the column's Decimals, and the dash
     * of an empty number where the definition asks for dashes, except in the total's row.
     * @param {any} def @param {Array<{name: string, type?: string}>} cols @param {any[][]} rows @returns {string[][]}
     */
    function textsOf(def, cols, rows) {
      const i18n = D.require('ui/i18n');
      const digits = cols.map((c) => { const col = ((def && def.columns) || []).find((x) => x.Identifier === c.name); return col && col.Decimals !== undefined ? { minimumFractionDigits: col.Decimals, maximumFractionDigits: col.Decimals } : undefined; });
      const total = (r) => r.some((v) => v === t('schedule.total'));
      return rows.map((r) => r.map((v, i) => (v === null || v === undefined || v === '' ? (def && def.dash && !total(r) ? '-' : '') : (typeof v === 'number' && cols[i].type !== 'text' ? i18n.formatNumber(v, digits[i]) : String(v)))));
    }

    /**
     * A schedule's table for paper: its columns and texts, what each row is and how deep a heading stands (analysis/schedule-outline);
     * without headings the rows as they are, the last one the total where the definition has one.
     * @param {any} def @param {Array<{name: string, type?: string, label?: string}>} cols @param {any[][]} rows
     */
    function paperOf(def, cols, rows) {
      const got = outline.forPaper(def, cols, rows, (list, dash) => textsOf(Object.assign({}, def, { dash: dash && !!(def && def.dash) }), cols, list));
      return got || { columns: cols, rows: textsOf(def, cols, rows), kinds: rows.map((_r, k) => (def && def.grandTotal && k === rows.length - 1 ? 'total' : 'item')), levels: rows.map(() => 0) };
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
      const covers = D.require('analysis/quantity-coverage').lines(meta.source.coverage);
      const paper = paperOf(meta.source.settings, cols, rows);
      const having = (...kinds) => paper.kinds.map((k, i) => (kinds.includes(k) ? i : -1)).filter((i) => i >= 0);
      const ast = { blocks: [
        { type: 'heading', level: 1, runs: [{ text: meta.name }] },
        { type: 'paragraph', runs: [{ text: t('schedule.pdf.from', { model: from ? from.name : meta.source.from, date: String(meta.source.countedAt || '').slice(0, 10), version: String(meta.source.sha256 || '').slice(0, 12) || '–' }) }] },
        ...(covers.length ? [{ type: 'paragraph', runs: [{ text: covers.join(' ') }] }] : []),
        { type: 'table', columns: paper.columns.map((c) => c.label || c.name), rows: paper.rows, numeric: paper.columns.map((c) => c.type === 'number' || c.type === 'integer'), caption: '',
          headings: having('heading'), strong: having('subtotal', 'total') },
      ] };
      const office = await D.ensure(['docgen'], () => D.require('docgen/builders-office'));
      return office.toPdf(ast, { title: meta.name });
    }

    return { FORMAT, TOOL, UNITS, LABELS, TEMPLATES, MEASURED, template, compare, yesNo, layerColumns: ofLayers, textsOf, paperOf, parsePath, textOf, referenceOf, fromReference, normalise, compact, matches, argsOf, ownAttributes, run, shape, pdfOf };
  });
})();
