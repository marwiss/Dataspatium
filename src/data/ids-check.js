// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model checked against an IDS file (buildingSMART Information Delivery Specification 1.0) without Python (P-352). The IDS is read
 * and refused when it does not follow the format (parse), and a worker of its own reads the model's file with IFClite's tables
 * (vendor ifc-lite-validate: attributes, inverse attributes and subclasses of IFC2X3, IFC4 and IFC 4.3) and tries every
 * specification: the facets entity, partOf, classification, attribute, property and material, with a simple value or a restriction,
 * in the applicability and in the requirements. The verdicts are ifctester 0.9.0's on the same file, its ways included: a property
 * is compared in SI units (a temperature in kelvin; python/dataspatium.py `_ids_validate` gives ifctester 0.9.0 the same), a real number within a millionth, an inherited property set is filled in from the type, IFC2X3 takes the
 * class from the type, every pattern of a restriction must hold, and an attribute without a value fails an optional facet too. The
 * table and the summary have the form of dm_ifc_ids (python/dataspatium.py), so that whatever shows the one shows the other; only
 * the reasons are the app's own words, in the person's language.
 *
 * What needs Python is said, never guessed: a specification with a pattern this browser cannot try as XSD means it (a Unicode block,
 * \p{Is…}) gets one row with the status `kräver Python` and counts as not tested (summary.python), and a model in a schema without
 * tables is refused with that word. The check of the IDS file against every rule of its XSD stays with ifctester.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** The worker: runs after IFClite's classic script in the same worker. Standalone. */
  function dataspatiumIdsCheckWorker() {
    'use strict';
    // ---- values --------------------------------------------------------------------------------------------------------------
    // A value of the file as the check compares it: {k: 'str'|'bool'|'int'|'float'|'list'|'entity', v}. null: no value.
    var V; var model;
    function valueOf(x) {
      if (x === undefined || x === null) return null;
      if (typeof x === 'string') return { k: 'str', v: x };
      if (typeof x === 'boolean') return { k: 'bool', v: x };
      // IFClite keeps the kind of a number only where the value does not show it: a real number that is whole, an integer in a select.
      if (typeof x === 'number' || typeof x === 'bigint') return { k: Number.isInteger(Number(x)) ? 'int' : 'float', v: Number(x) };
      if (typeof x === 'symbol') return { k: 'str', v: 'UNKNOWN', unknown: true };
      if (Array.isArray(x)) return { k: 'list', v: x.map(valueOf) };
      if (x.type !== undefined && x.id === undefined) return { k: 'entity', v: x.type };
      if (x.id !== undefined) return { k: 'entity', v: '#' + x.id };
      if (x.name !== undefined) return { k: 'str', v: String(x.name) };
      if (typeof x.value === 'number') return { k: x.constructor && x.constructor.name === 'StepInteger' ? 'int' : 'float', v: x.value };
      return { k: 'str', v: String(x) };
    }
    var FLOAT = /^\s*[+-]?(\d+(_\d+)*(\.(\d+(_\d+)*)?)?|\.\d+(_\d+)*)(e[+-]?\d+)?\s*$/i;
    /** A text as a number, or NaN when it is none. */
    function floatOf(s) { s = String(s); return FLOAT.test(s) ? parseFloat(s.trim().replace(/_/g, '')) : NaN; }
    /** A number as a text the way the length facets count it: a real number has its point. */
    function textOf(x) {
      if (x.k === 'bool') return x.v ? 'True' : 'False';
      if (x.k !== 'float') return String(x.v);
      if (Number.isInteger(x.v) && Math.abs(x.v) < 1e16) return x.v + '.0';
      var a = Math.abs(x.v);
      return (a && a < 1e-4) || a >= 1e16 ? x.v.toExponential().replace(/e([+-])(\d)$/, 'e$10$2') : String(x.v);
    }
    /** The IDS's text against one value of the file: the text becomes what the value is, and a real number is within a millionth. */
    function sameAs(text, x, exact) {
      if (x.k === 'str') return x.v === text;
      if (x.k === 'bool') { var b = text === 'true' || text === '1' ? true : text === 'false' || text === '0' ? false : text !== ''; return x.v === b; }
      if (x.k !== 'int' && x.k !== 'float') return false;
      var n = floatOf(text);
      if (Number.isNaN(n)) return false;
      if (exact || x.k === 'int') return x.v === n;
      return n >= 0 ? !(x.v < n * (1 - 1e-6) || x.v > n * (1 + 1e-6)) : !(x.v > n * (1 - 1e-6) || x.v < n * (1 + 1e-6));
    }
    /** What a wanted value (null: nothing asked) is: a text or {restriction: [[name, value|values]]}. */
    function meets(want, x, exact) {
      if (typeof want === 'string') return sameAs(want, x, exact);
      return want.restriction.every(function (c) {
        var name = c[0]; var v = c[1]; var n;
        if (name === 'enumeration') return [].concat(v).some(function (e) { return sameAs(e, x, true); });
        if (name === 'pattern') return x.k === 'str' && [].concat(v).every(function (p) { return patternOf(p).test(x.v); });
        if (name === 'length' || name === 'minLength' || name === 'maxLength') {
          n = Array.from(textOf(x)).length;
          return name === 'length' ? n === Number(v) : name === 'minLength' ? n >= Number(v) : n <= Number(v);
        }
        if (/^(min|max)(In|Ex)clusive$/.test(name)) {
          n = x.k === 'str' ? floatOf(x.v) : x.k === 'bool' ? Number(x.v) : typeof x.v === 'number' ? x.v : NaN;
          var limit = floatOf(v);
          return name === 'minInclusive' ? n >= limit : name === 'maxInclusive' ? n <= limit : name === 'minExclusive' ? n > limit : n < limit;
        }
        return true;
      });
    }
    var isText = function (want, s) { return s !== null && s !== undefined && meets(want, { k: 'str', v: String(s) }); };

    // ---- XSD's patterns ----------------------------------------------------------------------------------------------------------
    var patterns = {};
    /** An XSD pattern as a regular expression for the whole value; throws `pattern:` for what cannot be said in one. */
    function patternOf(p) {
      if (patterns[p]) return patterns[p];
      var refuse = function () { throw new Error('pattern:' + p); };
      // XML's name characters; \w and \s are XSD's in a class of characters, and outside one as ifctester's engine takes them
      // (letters, digits and _; every kind of space).
      var NAME_START = ':_A-Za-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}';
      var NAME = NAME_START + '\\-.0-9\\u00B7\\u0300-\\u036F\\u203F\\u2040'; var WORD = '\\p{L}\\p{N}_'; var SPACE = '\\t-\\r\\u001C-\\u0020\\u0085\\p{Z}';
      var SETS = { d: '[\\p{Nd}]', D: '[^\\p{Nd}]', w: '[' + WORD + ']', W: '[^' + WORD + ']', s: '[' + SPACE + ']', S: '[^' + SPACE + ']',
        i: '[' + NAME_START + ']', I: '[^' + NAME_START + ']', c: '[' + NAME + ']', C: '[^' + NAME + ']' };
      var IN = { w: '[^\\p{P}\\p{Z}\\p{C}]', W: '[\\p{P}\\p{Z}\\p{C}]', s: '[ \\t\\n\\r]', S: '[^ \\t\\n\\r]' };
      var i = 0;
      var chars = Array.from(p);
      /** The character after a backslash, or a set. */
      function escape(inside) {
        var c = chars[++i];
        if (c === undefined) return refuse();
        i++;
        if (SETS[c]) return { set: (inside && IN[c]) || SETS[c] };
        if (c === 'p' || c === 'P') {
          var to = chars.indexOf('}', i);
          var name = chars[i] === '{' && to > i ? chars.slice(i + 1, to).join('') : '';
          if (!/^[LMNPZSC][a-z]?$/.test(name)) return refuse();
          i = to + 1;
          return { set: '\\' + c + '{' + name + '}' };
        }
        if (c === 'n' || c === 'r' || c === 't') return { one: '\\' + c };
        if (!/[\\|.?*+(){}\-[\]^$]/.test(c)) return refuse();
        return { one: '\\' + c };
      }
      var plain = function (c) { return /[\\^$.*+?()[\]{}|/\-&!#%,:;<=>@`~]/.test(c) ? (/[\\^$.*+?()[\]{}|/\-]/.test(c) ? '\\' + c : '\\u{' + c.codePointAt(0).toString(16) + '}') : c; };
      function set() {
        i++;
        var not = chars[i] === '^'; if (not) i++;
        var out = ''; var minus = ''; var first = true;
        for (;; first = false) {
          var c = chars[i];
          if (c === undefined) return refuse();
          if (c === ']' && !first) { i++; break; }
          if (c === '-' && chars[i + 1] === '[') { i++; minus = set(); if (chars[i] !== ']') return refuse(); i++; break; }
          if (c === '[') return refuse();
          var from;
          if (c === '\\') { var e = escape(true); if (e.set) { out += e.set; continue; } from = e.one; } else { from = plain(c); i++; }
          if (chars[i] === '-' && chars[i + 1] !== ']' && chars[i + 1] !== '[' && chars[i + 1] !== undefined) {
            i++;
            var to; if (chars[i] === '\\') { var e2 = escape(true); if (e2.set) return refuse(); to = e2.one; } else { to = plain(chars[i]); i++; }
            out += from + '-' + to;
          } else out += from;
        }
        return minus ? '[' + (not ? '[^' : '[') + out + ']--' + minus + ']' : (not ? '[^' : '[') + out + ']';
      }
      var re = '';
      while (i < chars.length) {
        var c = chars[i];
        if (c === '\\') { var e = escape(); re += e.set || e.one; } else if (c === '[') re += set();
        else if (c === '.') { re += '[^\\n\\r]'; i++; } else if (c === '^' || c === '$') { re += '\\' + c; i++; } else if (c === '(') { re += '(?:'; i++; if (chars[i] === '?') return refuse(); } else if (c === '/') { re += '\\/'; i++; } else { re += c; i++; }
      }
      try { patterns[p] = new RegExp('^(?:' + re + ')$', 'v'); } catch (_e) { return refuse(); }
      return patterns[p];
    }

    // ---- the file's instances ------------------------------------------------------------------------------------------------------
    var slots = new Map();
    /** An attribute's raw value by its name; undefined when the class has none of that name. */
    function raw(inst, name) {
      if (!inst) return undefined;
      var at = slots.get(inst.entity);
      if (!at) { at = {}; inst.entity.attributes.forEach(function (a, i) { at[a.name] = i; }); slots.set(inst.entity, at); }
      var i = at[name];
      if (i === undefined) return undefined;
      var v = inst.attributes[i];
      return v === undefined ? null : v;
    }
    var has = function (inst, name) { return raw(inst, name) !== undefined; };
    var ref = function (x) { return x && x.id !== undefined ? model.get(x.id) || null : null; };
    var refs = function (x) { return (Array.isArray(x) ? x : x && Array.isArray(x.value) ? x.value : x ? [x] : []).map(ref).filter(Boolean); };
    var one = function (inst, name) { return ref(raw(inst, name)); };
    /** An attribute's plain value: text, number or boolean; null without one. */
    function plainOf(inst, name) { var v = valueOf(raw(inst, name)); return v && v.k !== 'entity' && v.k !== 'list' ? v.v : null; }
    var kept = new Map();
    /** The instances an inverse attribute gives, in the order of the file's numbers; empty when the class has none of that name. */
    function inverse(inst, name) {
      if (!inst) return [];
      var of = kept.get(inst.entity);
      if (!of) { of = {}; inst.entity.inverses.forEach(function (v) { of[v.name] = v; }); kept.set(inst.entity, of); }
      return of[name] ? model.inverse(inst, of[name]) : [];
    }
    var isA = function (inst, name) { return !!inst && inst.entity.isA(name.toUpperCase()); };
    var classOf = function (inst) { return inst.entity.upper; };
    var old = false;  // IFC2X3

    var memo = new Map();
    /** What `make` gives for an instance, worked out once per kind of question. */
    function once(kind, inst, make) {
      var m = memo.get(kind); if (!m) { m = new Map(); memo.set(kind, m); }
      if (!m.has(inst.id)) m.set(inst.id, make(inst));
      return m.get(inst.id);
    }
    function typeOf(inst) {
      if (isA(inst, 'IfcTypeObject')) return inst;
      return once('type', inst, function () {
        var rel = old ? inverse(inst, 'IsDefinedBy').find(function (r) { return isA(r, 'IfcRelDefinesByType'); }) : inverse(inst, 'IsTypedBy')[0];
        return rel ? one(rel, 'RelatingType') : null;
      });
    }
    /** The type class's own word for a user-defined kind. */
    var ownType = function (type) { return has(type, 'ElementType') ? plainOf(type, 'ElementType') : plainOf(type, 'ProcessType'); };
    function predefinedOf(inst) {
      var type = typeOf(inst); var p;
      if (type) {
        p = plainOf(type, 'PredefinedType');
        if (p === 'USERDEFINED' || !p) p = ownType(type);
        if (p && p !== 'NOTDEFINED') return p;
      }
      p = plainOf(inst, 'PredefinedType');
      return p === 'USERDEFINED' || !p ? plainOf(inst, 'ObjectType') : p;
    }
    function userDefined(inst) {
      var type = typeOf(inst); var p;
      if (type) {
        p = plainOf(type, 'PredefinedType');
        if (p === 'USERDEFINED') return true;
        if (!p && ownType(type)) return true;
        if (p && p !== 'NOTDEFINED') return false;
      }
      p = plainOf(inst, 'PredefinedType');
      return p === 'USERDEFINED' || (!p && !!plainOf(inst, 'ObjectType'));
    }
    function aggregateOf(inst) { var r = inverse(inst, 'Decomposes')[0]; return r && (!old || isA(r, 'IfcRelAggregates')) ? one(r, 'RelatingObject') : null; }
    function nestOf(inst) { var r = inverse(inst, old ? 'Decomposes' : 'Nests')[0]; return r && isA(r, 'IfcRelNests') ? one(r, 'RelatingObject') : null; }
    var directContainer = function (inst) { return one(inverse(inst, 'ContainedInStructure')[0], 'RelatingStructure'); };
    var filledVoid = function (inst) { return one(inverse(inst, 'FillsVoids')[0], 'RelatingOpeningElement'); };
    var voidedElement = function (inst) { return one(inverse(inst, 'VoidsElements')[0], 'RelatingBuildingElement'); };
    var adheredElement = function (inst) { return one(inverse(inst, 'AdheresToElement')[0], 'RelatingElement'); };
    function parentOf(inst) { return directContainer(inst) || aggregateOf(inst) || nestOf(inst) || filledVoid(inst) || voidedElement(inst) || adheredElement(inst); }
    function groupOf(inst) { return one(inverse(inst, 'HasAssignments').find(function (r) { return isA(r, 'IfcRelAssignsToGroup'); }), 'RelatingGroup'); }
    function containerOf(inst) {
      for (var at = inst, n = 0; at && n < 100; at = parentOf(at), n++) { var c = directContainer(at); if (c) return c; }
      return null;
    }

    // ---- property sets, units --------------------------------------------------------------------------------------------------------
    var PREFIX = { EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 1e2, DECA: 1e1, DECI: 1e-1, CENTI: 1e-2, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9, PICO: 1e-12, FEMTO: 1e-15, ATTO: 1e-18 };
    // The named units' size in SI units as IfcOpenShell's ifcopenshell.util.unit has them, so that the comparison is the same.
    var NAMED = { 'thou': 0.0000254, 'inch': 0.0254, 'foot': 0.3048, 'yard': 0.914, 'mile': 1609, 'square thou': 6.4516e-10, 'square inch': 0.0006452, 'square foot': 0.09290304, 'square yard': 0.83612736, 'acre': 4046.86, 'square mile': 2588881,
      'cubic thou': 1.6387064e-14, 'cubic inch': 0.00001639, 'cubic foot': 0.02831684671168849, 'cubic yard': 0.7636, 'cubic mile': 4165509529, 'litre': 0.001, 'fluid ounce uk': 0.0000284130625, 'fluid ounce us': 0.00002957353, 'pint uk': 0.000568, 'pint us': 0.000473, 'gallon uk': 0.004546, 'gallon us': 0.003785,
      'degree': Math.PI / 180, 'ounce': 0.02835, 'pound': 0.454, 'ton uk': 1016.0469088, 'ton us': 907.18474, 'tonne': 1000, 'lbf': 4.4482216153, 'kip': 4448.2216153, 'psi': 6894.7572932, 'ksi': 6894757.2932, 'minute': 60, 'hour': 3600, 'day': 86400, 'btu': 1055.056, 'fahrenheit': 1.8 };
    var projectUnits = null;
    function projectUnit(kind) {
      if (!projectUnits) {
        projectUnits = {};
        refs(raw(one(model.population('IfcProject')[0], 'UnitsInContext'), 'Units')).forEach(function (u) { var k = plainOf(u, 'UnitType'); if (k && !projectUnits[k]) projectUnits[k] = u; });
      }
      return projectUnits[kind] || null;
    }
    function measureUnit(measure) {
      if (!measure) return null;
      if (measure === 'IfcNumericMeasure') return projectUnit('USERDEFINED');
      return projectUnit(measure.replace(/Ifc|Measure|Non|Positive|Negative/g, '').toUpperCase() + 'UNIT');
    }
    /** A number in the unit given as SI (a mass in kilograms when `kilo`); a unit without a name (a derived one) leaves it as it is. */
    function toSi(x, unit, kilo) {
      var name = unit ? plainOf(unit, 'Name') : null;
      if (!x || !name || (x.k !== 'int' && x.k !== 'float')) return x;
      var v = x.v; var known = NAMED[name.toLowerCase()]; var prefix = PREFIX[plainOf(unit, 'Prefix')];
      var power = name.indexOf('SQUARE') >= 0 ? 2 : name.indexOf('CUBIC') >= 0 ? 3 : 1;
      // A project in degrees Celsius: IDS compares in kelvin (P-1336); _ids_validate in python/dataspatium.py does the same for ifctester (P-1389).
      if (name === 'DEGREE_CELSIUS') return { k: 'float', v: v + 273.15 };
      if (known) v *= known; else if (prefix) for (var i = 0; i < power; i++) v *= prefix;
      if (kilo && plainOf(unit, 'UnitType') === 'MASSUNIT') v *= 1 / 1e3;
      return { k: known || prefix || kilo ? 'float' : x.k, v: v };
    }
    var typed = function (x) { return x && x.type !== undefined && x.id === undefined ? x : null; };
    var inner = function (x) { return typed(x) ? valueOf(x.value) : valueOf(x); };
    /** A set's properties as {name: value}, with the set itself under `id` as the comparison sees it. */
    function setOf(def) {
      return once('set', def, function () {
        var out = new Map(); var add = function (p) {
          var name = plainOf(p, 'Name'); var v = null;
          if (isA(p, 'IfcPropertySingleValue')) v = inner(raw(p, 'NominalValue'));
          else if (isA(p, 'IfcPropertyEnumeratedValue') || isA(p, 'IfcPropertyListValue')) { var list = raw(p, isA(p, 'IfcPropertyListValue') ? 'ListValues' : 'EnumerationValues'); v = Array.isArray(list) && list.length ? { k: 'list', v: list.map(inner) } : null; } else if (isA(p, 'IfcPhysicalSimpleQuantity')) v = valueOf(p.attributes[3]);
          else if (isA(p, 'IfcPropertyBoundedValue') || isA(p, 'IfcPropertyTableValue') || isA(p, 'IfcComplexProperty') || isA(p, 'IfcPhysicalComplexQuantity')) v = { k: 'entity', v: classOf(p) };
          else return;
          out.set(name, v);
        };
        var props = membersOf(def);
        if (props) props.forEach(add);
        else def.entity.attributes.forEach(function (a, i) { if (i >= 4 && def.attributes[i] !== undefined && def.attributes[i] !== null) out.set(a.name, valueOf(def.attributes[i])); });
        out.set('id', { k: 'int', v: def.id });
        return out;
      });
    }
    /** A set's properties or quantities; null for a set whose properties are its own attributes. */
    function membersOf(def) {
      if (isA(def, 'IfcPropertySet')) return refs(raw(def, 'HasProperties'));
      if (isA(def, 'IfcElementQuantity')) return refs(raw(def, 'Quantities'));
      if (isA(def, 'IfcMaterialProperties') || isA(def, 'IfcProfileProperties')) return refs(raw(def, 'Properties') || raw(def, 'ExtendedProperties'));
      return null;
    }
    /** The sets given directly to an instance, in order. */
    function ownSets(inst) {
      if (isA(inst, 'IfcTypeObject')) return refs(raw(inst, 'HasPropertySets'));
      if (old && isA(inst, 'IfcMaterial')) return model.population('IfcExtendedMaterialProperties').filter(function (d) { return one(d, 'Material') === inst; });
      if (old && isA(inst, 'IfcProfileDef')) return [];
      if (isA(inst, 'IfcMaterialDefinition') || isA(inst, 'IfcProfileDef')) return inverse(inst, 'HasProperties');
      return inverse(inst, 'IsDefinedBy').filter(function (r) { return isA(r, 'IfcRelDefinesByProperties'); }).flatMap(function (r) { return refs(raw(r, 'RelatingPropertyDefinition')); });
    }
    /** The sets of an instance whose name the facet asks for: {name: Map}, the type's filled in with the occurrence's own. */
    function setsOf(inst, want) {
      var out = new Map(); var single = typeof want === 'string';
      var take = function (defs) {
        var seen = {};
        defs.forEach(function (d) {
          var name = plainOf(d, 'Name');
          if (!isText(want, name) || (single && seen[name])) return;
          seen[name] = true;
          var into = new Map(out.get(name) || []); setOf(d).forEach(function (v, k) { into.set(k, v); }); out.set(name, into);
        });
      };
      var type = isA(inst, 'IfcTypeObject') || isA(inst, 'IfcMaterialDefinition') || isA(inst, 'IfcMaterial') || isA(inst, 'IfcProfileDef') ? null : typeOf(inst);
      if (type) take(ownSets(type));
      take(ownSets(inst));
      return out;
    }

    // ---- the facets ------------------------------------------------------------------------------------------------------------------
    // Each gives null when it holds, or why it does not: [code, params].
    var typeClass = function (inst) { var type = typeOf(inst); return old && type && type !== inst ? classOf(type).replace(/TYPE$/, '').replace(/STYLE$/, '') : null; };
    function tryEntity(f, inst) {
      var cls = classOf(inst);
      if (!isText(f.name, cls)) { var other = typeClass(inst); if (!other || !isText(f.name, other)) return ['class', { v: other || cls }]; }
      if (!f.predefinedType) return null;
      // As in ifctester, a restriction that lets USERDEFINED through asks for a user-defined type.
      if (isText(f.predefinedType, 'USERDEFINED') ? userDefined(inst) : isText(f.predefinedType, predefinedOf(inst))) return null;
      return ['type', { v: predefinedOf(inst) || '–' }];
    }
    function tryAttribute(f, inst) {
      var names = inst.entity.attributes.map(function (a) { return a.name; }).filter(function (n) { return isText(f.name, n); });
      if (!names.length) return f.cardinality === 'optional' ? 'held' : ['attribute.none', {}];
      var values = names.map(function (n) { return valueOf(raw(inst, n)); }).filter(function (v) { return v && !(v.k === 'str' && (v.v === '' || v.unknown)) && !(v.k === 'list' && !v.v.length); });
      if (!values.length) return ['attribute.empty', {}];
      if (f.value) for (var i = 0; i < values.length; i++) if (values[i].k === 'entity' || values[i].k === 'list' || !meets(f.value, values[i])) return ['value', { v: shown(values[i]) }];
      return null;
    }
    var shown = function (v) { return !v ? '–' : v.k === 'list' ? v.v.map(shown).join(', ') : String(v.k === 'float' ? Number(v.v.toPrecision(12)) : v.v); };
    function classificationOf(r) { for (var n = 0; r && n < 100; n++) { if (isA(r, 'IfcClassification')) return r; r = one(r, 'ReferencedSource'); } return null; }
    function referencesOf(inst) {
      if (!isA(inst, 'IfcRoot')) {
        var held = inst.entity.inverses.find(function (v) { return v.name === 'HasExternalReferences' || v.name === 'HasExternalReference'; });
        return held ? model.inverse(inst, held).map(function (r) { return one(r, 'RelatingReference'); }).filter(Boolean) : [];
      }
      var own = inverse(inst, 'HasAssociations').filter(function (r) { return isA(r, 'IfcRelAssociatesClassification'); }).map(function (r) { return one(r, 'RelatingClassification'); }).filter(Boolean);
      var type = isA(inst, 'IfcObject') ? typeOf(inst) : null;
      if (!type) return own;
      // The type's classes count except in the systems the occurrence has classes of its own in.
      var systems = own.map(classificationOf);
      return own.concat(referencesOf(type).filter(function (r) { return systems.indexOf(classificationOf(r)) < 0; }));
    }
    function tryClassification(f, inst) {
      var all = [];
      referencesOf(inst).forEach(function (r) { if (all.indexOf(r) < 0) all.push(r); for (var n = 0; r && !isA(r, 'IfcClassification') && n < 100; n++) { if (all.indexOf(r) < 0) all.push(r); r = one(r, 'ReferencedSource'); } });
      if (!all.length) return f.cardinality === 'optional' ? 'held' : ['classification.none', {}];
      if (f.value) {
        var codes = all.map(function (r) { return has(r, 'Identification') ? plainOf(r, 'Identification') : plainOf(r, 'ItemReference'); });
        if (!codes.some(function (c) { return isText(f.value, c); })) return ['value', { v: codes.filter(Boolean).join(', ') || '–' }];
      }
      var systems = all.map(classificationOf).filter(Boolean).map(function (c) { return plainOf(c, 'Name'); });
      return systems.some(function (s) { return isText(f.system, s); }) ? null : ['system', { v: systems.join(', ') || '–' }];
    }
    function tryPartOf(f, inst) {
      var rel = f.relation; var seen = [];
      var right = function (x) { return !f.predefinedType || isText(f.predefinedType, predefinedOf(x)); };
      /** Upwards by `next`: the first of the class asked for decides. */
      var climb = function (next) {
        for (var at = next(inst), n = 0; at && n < 1000; at = next(at), n++) { seen.push(classOf(at)); if (isText(f.name, classOf(at))) return right(at) ? null : ['part.type', { v: predefinedOf(at) || '–' }]; }
        return seen.length ? ['part.other', { v: seen.join(', ') }] : ['part.none', {}];
      };
      if (!rel) return climb(function (x) { return parentOf(x) || groupOf(x); });
      if (rel === 'IFCRELAGGREGATES') return climb(aggregateOf);
      if (rel === 'IFCRELNESTS') return climb(nestOf);
      var whole = rel === 'IFCRELASSIGNSTOGROUP' ? groupOf(inst) : rel === 'IFCRELCONTAINEDINSPATIALSTRUCTURE' ? containerOf(inst)
        : isA(inst, 'IfcOpeningElement') ? voidedElement(inst) : voidedElement(filledVoid(inst));
      if (!whole) return ['part.none', {}];
      if (!isText(f.name, classOf(whole))) return ['part.other', { v: classOf(whole) }];
      return right(whole) ? null : ['part.type', { v: predefinedOf(whole) || '–' }];
    }
    function tryProperty(f, inst) {
      var sets = setsOf(inst, f.propertySet);
      if (!sets.size) return f.cardinality === 'optional' ? 'held' : ['set.none', {}];
      var wrongType = function (type) { return f.dataType && String(type).toLowerCase() !== f.dataType.toLowerCase() ? ['datatype', { v: type, want: f.dataType }] : null; };
      var why = null;
      for (var all of sets.values()) {
        var props = new Map();
        all.forEach(function (v, name) { if (isText(f.baseName, name) && v && !(v.k === 'str' && (v.v === '' || v.unknown))) props.set(name, v); });
        if (!props.size) return f.cardinality === 'optional' ? 'held' : ['property.none', {}];
        var def = model.get(all.get('id').v); var members = membersOf(def) || []; var odd = false;
        for (var i = 0; i < members.length && !why; i++) {
          var p = members[i]; var name = plainOf(p, 'Name');
          if (!props.has(name)) continue;
          var unit = one(p, 'Unit'); var list;
          if (isA(p, 'IfcPropertySingleValue')) {
            var nominal = typed(raw(p, 'NominalValue'));
            if (!nominal) continue;
            why = wrongType(nominal.type);
            if (!why) props.set(name, toSi(inner(nominal), unit || measureUnit(nominal.type), true));
          } else if (isA(p, 'IfcPhysicalSimpleQuantity')) {
            var measure = p.entity.attributes[3].type.name;
            why = wrongType(measure);
            if (!why) props.set(name, toSi(props.get(name), unit || measureUnit(measure)));
          } else if (isA(p, 'IfcPropertyEnumeratedValue')) {
            why = wrongType(typed(raw(p, 'EnumerationValues')[0]).type);
          } else if (isA(p, 'IfcPropertyListValue')) {
            list = raw(p, 'ListValues'); why = wrongType(typed(list[0]).type);
            if (!why) { unit = unit || measureUnit(typed(list[0]).type); props.set(name, { k: 'list', v: list.map(function (x) { return toSi(inner(x), unit); }) }); }
          } else if (isA(p, 'IfcPropertyBoundedValue')) {
            list = ['UpperBoundValue', 'LowerBoundValue', 'SetPointValue'].map(function (n) { return typed(raw(p, n)); }).filter(Boolean);
            if (!list.length) { why = ['property.none', {}]; break; }
            why = wrongType(list[list.length - 1].type);
            if (!why) { unit = unit || measureUnit(list[0].type); props.set(name, { k: 'list', v: list.map(function (x) { return toSi(inner(x), unit); }) }); }
          } else if (isA(p, 'IfcPropertyTableValue')) {
            var values = []; var type = '';
            ['Defining', 'Defined'].forEach(function (side) {
              var col = raw(p, side + 'Values');
              if (!Array.isArray(col) || !col.length) return;
              type = typed(col[0]).type;
              if (!f.dataType || type.toLowerCase() !== f.dataType.toLowerCase()) return;
              var u = one(p, side + 'Unit') || measureUnit(type);
              values = values.concat(col.map(function (x) { return toSi(inner(x), u); }));
            });
            if (values.length) props.set(name, { k: 'list', v: values }); else why = ['datatype', { v: type || '–', want: f.dataType || '–' }];
          } else odd = true;
        }
        if (odd) why = ['property.none', {}];
        if (why) return why;
        if (!f.value) continue;
        for (var v of props.values()) {
          // A list holds when one of its values does; a text is compared as what the list's first value is.
          if (v.k === 'list' ? !v.v.some(function (x) { return x && meets(f.value, x, true); }) : !meets(f.value, v)) { why = ['value', { v: shown(v) }]; break; }
        }
      }
      return why;
    }
    function materialOf(inst) {
      var rel = inverse(inst, 'HasAssociations').find(function (r) { return isA(r, 'IfcRelAssociatesMaterial'); });
      if (rel) { var m = one(rel, 'RelatingMaterial'); return isA(m, 'IfcMaterialLayerSetUsage') ? one(m, 'ForLayerSet') : isA(m, 'IfcMaterialProfileSetUsage') ? one(m, 'ForProfileSet') : m; }
      var type = typeOf(inst);
      return type && type !== inst ? materialOf(type) : null;
    }
    function tryMaterial(f, inst) {
      var m = materialOf(inst);
      if (!m) return f.cardinality === 'optional' ? 'held' : ['material.none', {}];
      if (!f.value) return null;
      var names = []; var add = function (x) { if (x) ['LayerSetName', 'Name', 'Category'].forEach(function (n) { var v = plainOf(x, n); if (v !== null && names.indexOf(v) < 0) names.push(v); }); };
      add(m);
      ['Materials', 'MaterialLayers', 'MaterialProfiles', 'MaterialConstituents'].forEach(function (n) { refs(raw(m, n)).forEach(function (x) { add(x); add(one(x, 'Material')); }); });
      return names.some(function (n) { return isText(f.value, n); }) ? null : ['value', { v: names.join(', ') || '–' }];
    }
    var TRY = { entity: tryEntity, attribute: tryAttribute, classification: tryClassification, partOf: tryPartOf, property: tryProperty, material: tryMaterial };
    /** One facet on one instance: null when it holds, else why. `held`: an optional facet with nothing to try, also when prohibited cannot be. */
    function trial(f, inst) {
      var why = TRY[f.facet](f, inst);
      if (why === 'held') return null;
      return f.cardinality === 'prohibited' ? (why ? null : ['prohibited', {}]) : why;
    }

    // ---- the specifications ------------------------------------------------------------------------------------------------------------
    /** The instances the first facet of an applicability begins with. */
    function broad(f) {
      var out = new Set(); var add = function (list) { list.forEach(function (x) { out.add(x); }); };
      if (f.facet === 'entity') {
        model.schema.entities.forEach(function (e) {
          if (isText(f.name, e.upper)) add(model.population(e.meta.name).filter(function (x) { return x.entity === e; }));
        });
        if (old) model.population('IfcTypeProduct').forEach(function (type) { if (isText(f.name, classOf(type).replace(/TYPE$/, '').replace(/STYLE$/, ''))) add(refs(raw(inverse(type, 'ObjectTypeOf')[0], 'RelatedObjects'))); });
        return Array.from(out).filter(function (x) { return !f.predefinedType || !trial(f, x); });
      }
      if (f.facet === 'attribute') model.schema.entities.forEach(function (e) { if ((e.meta.attributes || []).some(function (a) { return isText(f.name, a.name); })) add(model.population(e.meta.name)); });
      else if (f.facet === 'partOf') add(model.ids().map(function (id) { return model.get(id); }).filter(Boolean));
      else add(model.population('IfcObjectDefinition'));
      if (f.facet === 'property' && !old) { add(model.population('IfcMaterialDefinition')); add(model.population('IfcProfileDef')); }
      return Array.from(out);
    }
    /** A part of a type only says what each occurrence of the type is to have and stands nowhere in the building: nothing is asked of it (P-2637). */
    function placeholder(x) { if (!isA(x, 'IfcObject')) return false; for (var n = 0; x && n < 1000 && isA(x, 'IfcObject'); n++) x = aggregateOf(x) || nestOf(x); return !!x && isA(x, 'IfcTypeObject'); }
    function check(spec, schema) {
      var version = spec.versions.indexOf(schema) >= 0;
      var out = { version: version, applicable: 0, status: null, results: spec.requirements.map(function () { return []; }) };
      if (!version) return out;
      var list = [];
      if (spec.applicability.length) list = broad(spec.applicability[0]).filter(function (x) { return spec.applicability.every(function (f) { return f.facet === 'entity' || !trial(f, x); }) && !placeholder(x); });
      out.applicable = list.length;
      if (spec.min === 0 && spec.max === 0) out.found = list.map(function (x) { return [plainOf(x, 'GlobalId'), x.entity.meta.name, plainOf(x, 'Name'), x.id]; });
      var failed = false;
      if (spec.max !== 0) {
        list.forEach(function (x) {
          var who = [plainOf(x, 'GlobalId'), x.entity.meta.name, plainOf(x, 'Name'), x.id];
          spec.requirements.forEach(function (f, i) { var why = trial(f, x); if (why) failed = true; out.results[i].push([who, why]); });
        });
      }
      out.status = !failed && !(spec.min !== 0 && !list.length) && !(spec.min === 0 && spec.max === 0 && list.length > 0);
      return out;
    }
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      V = self.IfcLiteValidate;
      if (!V) { self.postMessage({ ok: false, error: "IFClite's validation is not loaded in this worker" }); return; }
      V.loadSchema(msg.release).then(function (schema) {
        model = V.Model.fromStepText(new TextDecoder('utf-8').decode(new Uint8Array(msg.bytes)), schema);
        old = msg.release === 'IFC2X3';
        // Shapes are large and no facet reads them: they stay out of the reverse index unless a specification has no class to begin with.
        if (msg.specs.every(function (s) { return s.applicability[0] && s.applicability[0].facet === 'entity'; })) model.allIds = model.allIds.filter(function (id) { var e = model.entityOf(id); return e && !e.isA('IFCREPRESENTATIONITEM'); });
        var done = msg.specs.map(function (spec, i) {
          self.postMessage({ progress: i / msg.specs.length });
          try { return check(spec, msg.schema); } catch (err) {
            var p = /^pattern:([^]*)$/.exec(String((err && err.message) || ''));
            if (!p) throw err;
            return { python: p[1] };
          }
        });
        self.postMessage({ ok: true, result: done });
      }).catch(function (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); });
    };
    self.postMessage({ ready: true });
  }

  D.define('data/ids-check', ['io/xml-scan', 'platform/turns'], (xml, turns) => {
    const NS = 'http://standards.buildingsmart.org/IDS';
    const t = (key, params) => D.t(key, params);
    /** The status of a specification's row that only ifctester in Python can try. */
    const NEEDS_PYTHON = 'kräver Python';
    const COLUMNS = ['specifikation', 'krav', 'status', 'guid', 'typ', 'namn', 'orsak'].map((name) => ({ name, type: 'text' }));
    const RELEASES = [['IFC2X3', 'IFC2X3'], ['IFC4X3', 'IFC4X3'], ['IFC4X', ''], ['IFC4', 'IFC4']];
    const RELATIONS = ['IFCRELAGGREGATES', 'IFCRELASSIGNSTOGROUP', 'IFCRELCONTAINEDINSPATIALSTRUCTURE', 'IFCRELNESTS', 'IFCRELVOIDSELEMENT IFCRELFILLSELEMENT'];
    /** The facets' parts in their order in the file: the required ones and the others. */
    const PARTS = { entity: [['name'], ['predefinedType']], partOf: [['entity'], []], classification: [['system'], ['value']], attribute: [['name'], ['value']], property: [['propertySet', 'baseName'], ['value']], material: [[], ['value']] };
    const kids = (el, local) => (el ? el.kids.filter((k) => k.local === local) : []);
    const refuse = (where, what) => { throw new Error(t('ids.check.err.' + what, { where })); };

    /** A facet part: a text, or a restriction as its constraints in order, a constraint said several times with all its values. */
    function valueOf(el, where) {
      const simple = kids(el, 'simpleValue')[0]; const r = kids(el, 'restriction')[0];
      if (!simple && !r) return refuse(where, 'value');
      if (simple) return simple.text;
      const by = new Map();
      for (const k of r.kids) { if (k.local === 'annotation') continue; const v = xml.attr(k, 'value'); by.set(k.local, (by.get(k.local) || []).concat([v === null ? '' : v])); }
      return { restriction: Array.from(by, ([name, list]) => [name, name === 'enumeration' || list.length > 1 ? list : list[0]]) };
    }
    /** One facet as the worker takes it. */
    function facetOf(el, where, requirement) {
      const at = `${where}, ${el.local}`;
      const [needed, others] = PARTS[el.local];
      /** @type {Record<string, any>} */ const f = { facet: el.local, cardinality: 'required' };
      for (const k of el.kids) if (!needed.includes(k.local) && !others.includes(k.local)) refuse(`${at}/${k.local}`, 'unknown');
      for (const part of needed.concat(others)) {
        const p = kids(el, part)[0];
        if (!p) { if (needed.includes(part)) refuse(`${at}/${part}`, 'missing'); continue; }
        if (part !== 'entity') { f[part] = valueOf(p, `${at}/${part}`); continue; }
        const e = facetOf(p, at, false); f.name = e.name; f.predefinedType = e.predefinedType;
      }
      if (el.local === 'partOf') { f.relation = xml.attr(el, 'relation') || ''; if (f.relation && !RELATIONS.includes(f.relation)) refuse(`${at}/@relation`, 'unknown'); }
      if (el.local === 'property') { f.dataType = xml.attr(el, 'dataType') || ''; if (f.dataType && !/^[A-Z]+$/.test(f.dataType)) refuse(`${at}/@dataType`, 'case'); }
      if (requirement && el.local !== 'entity') {
        f.cardinality = xml.attr(el, 'cardinality') || 'required';
        if (!['required', 'prohibited'].concat(el.local === 'partOf' ? [] : ['optional']).includes(f.cardinality)) refuse(`${at}/@cardinality`, 'unknown');
      }
      return f;
    }
    /**
     * An IDS text read for the check; throws with the place when it does not follow the format, as ifctester refuses such a file.
     * @param {string} text
     * @returns {Promise<{title: string, specs: Array<{name: string, description: string, versions: string[], min: number, max: number|string, applicability: any[], requirements: any[]}>}>}
     */
    async function parse(text) {
      let root;
      try { root = await xml.tree(text); } catch (err) { D.log('ids-check', err); throw new Error(t('import.err.ids')); }
      if (root.local !== 'ids' || root.ns !== NS) throw new Error(t('import.err.ids'));
      const title = kids(kids(root, 'info')[0], 'title')[0];
      const list = kids(kids(root, 'specifications')[0], 'specification');
      if (!list.length) throw new Error(t('import.err.ids.empty'));
      const specs = list.map((spec, i) => {
        const name = xml.attr(spec, 'name') || ''; const where = `${i + 1}. ${name}`;
        const app = kids(spec, 'applicability')[0]; const req = kids(spec, 'requirements')[0];
        if (!app) return refuse(`${where}/applicability`, 'missing');
        const versions = String(xml.attr(spec, 'ifcVersion') || '').trim().split(/\s+/).filter(Boolean);
        for (const v of versions) if (!['IFC2X3', 'IFC4', 'IFC4X3_ADD2'].includes(v)) refuse(`${where}/@ifcVersion ${v}`, 'unknown');
        const facets = (el, requirement) => (el ? el.kids : []).map((k) => (k.local in PARTS ? facetOf(k, where, requirement) : refuse(`${where}/${k.local}`, 'unknown')));
        // Without a word XSD's own default is 1 for both, which makes the specification a required one.
        const occurs = (key) => { const v = xml.attr(app, key); return v === null ? 1 : v === 'unbounded' ? v : Number(v); };
        return { name, description: xml.attr(spec, 'description') || '', versions, min: Number(occurs('minOccurs')), max: occurs('maxOccurs'), applicability: facets(app, false), requirements: facets(req, true) };
      });
      return { title: title ? title.text : '', specs };
    }

    /** A text or a restriction as ifctester writes it in a requirement's label, so that a requirement has one name in both. */
    function said(v) {
      if (typeof v === 'string') return v;
      const q = (s) => { const e = String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t'); return e.includes("'") && !e.includes('"') ? `"${e}"` : `'${e.replace(/'/g, "\\'")}'`; };
      return '{' + v.restriction.map(([name, x]) => `${q(name)}: ${Array.isArray(x) ? `[${x.map(q).join(', ')}]` : /ength$|Digits$/.test(name) ? Number(x) : q(x)}`).join(', ') + '}';
    }
    /** A requirement's label and value, as ifctester's report has them. */
    function labelOf(f) {
      const typed = f.predefinedType ? `${said(f.name)}.${said(f.predefinedType)}` : f.name ? said(f.name) : '';
      switch (f.facet) {
        case 'entity': return `${f.predefinedType ? 'IFC Class / Predefined Type' : 'IFC Class'}: ${typed}`;
        case 'attribute': return `${said(f.name)}: ${f.value ? said(f.value) : ''}`;
        case 'classification': return f.value ? `System / Reference: ${said(f.system)} / ${said(f.value)}` : `System: ${said(f.system)}`;
        case 'partOf': return f.relation ? `${f.relation}: ${typed}` : typed;
        case 'property': return `${said(f.propertySet)}.${said(f.baseName)}: ${f.value ? said(f.value) : ''}`;
        default: return `Name / Category: ${f.value ? said(f.value) : ''}`;
      }
    }
    const cardinalityOf = (s) => (s.min >= 1 ? 'required' : s.max === 0 ? 'prohibited' : 'optional');

    /**
     * The worker's answer as the table and the summary of dm_ifc_ids. Pure.
     * @param {Awaited<ReturnType<typeof parse>>} ids @param {any[]} results
     * @returns {{columns: Array<{name: string, type: string}>, rows: any[][], total: number, summary: any}}
     */
    function tableOf(ids, results) {
      const rows = []; const specs = [];
      const sum = { title: ids.title, status: true, specifications: ids.specs.length, specifications_pass: 0, requirements: 0, requirements_pass: 0, checks: 0, checks_pass: 0, checks_fail: 0, python: 0 };
      ids.specs.forEach((spec, i) => {
        const r = results[i]; const cardinality = cardinalityOf(spec);
        if (r.python !== undefined) {
          rows.push([spec.name, null, NEEDS_PYTHON, null, null, null, t('ids.check.python.pattern', { p: r.python })]);
          specs.push({ name: spec.name, status: null, applicable: 0, skipped: true, version: true, cardinality, python: true });
          sum.python++; sum.status = false;
          return;
        }
        if (!spec.requirements.length) rows.push([spec.name, null, 'ej tillämpligt', null, null, null, spec.description || null]);
        spec.requirements.forEach((f, n) => {
          const label = labelOf(f); const list = r.results[n];
          const failed = list.filter((x) => x[1]); const passed = list.filter((x) => !x[1]);
          for (const [who, why] of failed) rows.push([spec.name, label, 'underkänd', who[0], who[1], who[2], t('ids.check.why.' + why[0], why[1])]);
          for (const [who] of passed) rows.push([spec.name, label, 'godkänd', who[0], who[1], who[2], null]);
          if (!list.length) rows.push([spec.name, label, 'ej tillämpligt', null, null, null, null]);
          sum.checks += r.applicable; sum.checks_fail += failed.length;
          if (r.version && !failed.length && (r.applicable || cardinality !== 'required')) sum.requirements_pass++;
        });
        sum.requirements += spec.requirements.length;
        if (r.status) sum.specifications_pass++; else sum.status = false;
        specs.push({ name: spec.name, status: !!r.status, applicable: r.applicable, skipped: cardinality === 'optional' && !(r.applicable * spec.requirements.length), version: r.version, cardinality });
      });
      sum.checks_pass = sum.checks - sum.checks_fail;
      return { columns: COLUMNS.map((c) => Object.assign({}, c)), rows, total: rows.length, summary: Object.assign(sum, { specs }) };
    }

    /**
     * A model's file checked against an IDS text, without Python.
     * @param {Uint8Array} bytes the IFC file @param {string} text the IDS @param {{onProgress?: (share: number) => void, raw?: boolean}} [options] raw: what was asked and found instead of the table (data/commands-shared)
     * @returns {Promise<any>}
     */
    async function run(bytes, text, options = {}) {
      const ids = await parse(text);
      const head = new TextDecoder('latin1').decode(bytes.subarray(0, 65536));
      if (!/ISO-10303-21/.test(head)) throw new Error(t('model.err.notifc'));
      const schema = ((/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i.exec(head) || [])[1] || '').trim().toUpperCase();
      const release = (RELEASES.find((x) => schema.startsWith(x[0])) || [])[1];
      if (!release) throw new Error(t('ids.check.err.schema', { schema: schema || '?' }));
      const source = (await D.assets.loadText('ifc-lite-validate/validate.js')) + '\n' + D.workers.functionSource(dataspatiumIdsCheckWorker);
      const worker = D.workers.create({ namespace: 'ids-check', source, name: 'ids-check' });
      try {
        const copy = (await turns.copy(bytes)).buffer;
        const results = await new Promise((resolve, reject) => {
          worker.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.ready) { worker.postMessage({ release, schema, specs: ids.specs, bytes: copy }, [copy]); return; }
            if (msg.progress !== undefined) { if (options.onProgress) options.onProgress(msg.progress); return; }
            if (msg.ok) resolve(msg.result); else reject(new Error(msg.error));
          };
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'ids-check')));
        });
        return options.raw ? { ids, results, schema } : tableOf(ids, results);
      } finally { worker.terminate(); }
    }
    return { NEEDS_PYTHON, COLUMNS, parse, labelOf, tableOf, run };
  });
})();
