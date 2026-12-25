// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An IFC file made from the schema itself: one record of every class, every attribute given, each text its own name
 * ('IfcVirtualElement.Tag'), each number one of its own, each enumeration a word of its list. No one wrote the places of the attributes by
 * hand, so a reader that takes another place than the schema's shows. The functions run in the worker that has the readers
 * (tests/ifc-places.test.js), with IFClite's schema tables.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {any} schema IFClite's, loaded @returns {{text: string, numbers: Record<string, string>, names: Record<string, string[]>, ids: Record<string, number>}}
   *   numbers: what each number stands for; names: the attributes of each class in capitals, in the record's order
   */
  function dataspatiumSchemaFile(schema) {
    var lines = []; var ids = {}; var going = {}; var numbers = {}; var names = {}; var next = 0; var n = 0; var all = schema.meta.entities.map(function (e) { return e.name; }); var concrete = all.filter(function (x) { return !schema.entity(x).meta.abstract; });
    var isA = function (name, of) { var e = schema.entity(name); return Array.from(e.chain || []).concat(Array.from(e.ancestors)).some(function (x) { return String(x.name || (x.meta && x.meta.name) || x).toUpperCase() === of.toUpperCase(); }) || name.toUpperCase() === of.toUpperCase(); };
    var under = {}; var below = function (of) { return under[of] || (under[of] = concrete.filter(function (x) { return isA(x, of); })); };
    var guid = function () { var s = (++n).toString(36).toUpperCase(); return '0Schema' + '0'.repeat(15 - s.length) + s; };
    /** A record of a class the reference takes, one that is made already if there is, null where only a ring would do. */
    var refTo = function (of) {
      var list = below(of); var i; for (i = 0; i < list.length; i++) if (ids[list[i]]) return '#' + ids[list[i]];
      for (i = 0; i < list.length; i++) if (!going[list[i]]) { var id = record(list[i]); if (id) return '#' + id; }
      return null;
    };
    var number = function (what, whole) { var v = whole ? 1000 + ++n : 1 + ++n / 1e4; numbers[String(v)] = what; return whole ? String(v) : String(v); };
    var simple = function (t, what) {
      switch (t.name) {
        case 'STRING': return "'" + what + "'"; case 'BINARY': return '"0AB"'; case 'BOOLEAN': case 'LOGICAL': return '.T.';
        case 'INTEGER': return number(what, true); default: return number(what, false);
      }
    };
    /** A value of a type as STEP has it; `typed` puts the type's name round it, as in a select. */
    var value = function (t, what, typed) {
      if (!t) return '$'; if (t.k === 'simple') return simple(t, what);
      if (t.k === 'aggregate') { var out = []; var many = Math.max(Number(t.low) || 0, 1); for (var i = 0; i < many; i++) { var v = value(t.of, what, false); if (v === null) return null; if (out.indexOf(v) < 0 || !t.unique) out.push(v); } return '(' + out.join(',') + ')'; }
      if (t.name === 'IfcGloballyUniqueId') return "'" + guid() + "'";
      var d = schema.type(t.name); if (!d) return refTo(t.name);
      if (d.kind === 'enumeration' || d.kind === 'enum') return '.' + (d.items.filter(function (x) { return !/^(NOTDEFINED|USERDEFINED|NULL|T|F|U)$/.test(x); })[0] || d.items[0]) + '.';
      if (d.kind === 'select') { for (var k = 0; k < d.items.length; k++) { var got = value({ k: 'named', name: d.items[k] }, what, true); if (got !== null) return got; } return null; }
      var inner = value(d.underlying, what, false); return inner === null ? null : typed ? d.name.toUpperCase() + '(' + inner + ')' : inner;
    };
    /** A record of a class, `given` by the attributes' names. @returns {number|null} */
    function record(name, given) {
      var e = schema.entity(name); going[name] = true; var ok = true;
      var args = e.attributes.map(function (a) {
        if (given && given[a.name] !== undefined) return given[a.name]; if (a.derived) return '*';
        var v = value(a.type, name + '.' + a.name, false); if (v === null) { if (!a.optional) ok = false; return '$'; } return v;
      });
      going[name] = false; if (!ok) return null; var id = ++next; lines.push('#' + id + '=' + name.toUpperCase() + '(' + args.join(',') + ');'); if (!ids[name]) ids[name] = id; return id;
    }
    all.forEach(function (x) { names[x.toUpperCase()] = schema.entity(x).attributes.map(function (a) { return a.name; }); });
    concrete.forEach(function (x) { if (!ids[x]) record(x); });
    // What ties them as in a file: the structure, all elements on the storey, each with its own type, and a group of each kind.
    var r = function (x) { return '#' + ids[x]; }; var ties = [['IfcProject', 'IfcSite'], ['IfcSite', 'IfcBuilding'], ['IfcBuilding', 'IfcBuildingStorey'], ['IfcBuildingStorey', 'IfcSpace']];
    ties.forEach(function (x) { record('IfcRelAggregates', { RelatingObject: r(x[0]), RelatedObjects: '(' + r(x[1]) + ')' }); });
    var elements = below('IfcElement').filter(function (x) { return !isA(x, 'IfcFeatureElement'); }); record('IfcRelContainedInSpatialStructure', { RelatedElements: '(' + elements.map(r).join(',') + ')', RelatingStructure: r('IfcBuildingStorey') });
    concrete.forEach(function (x) { var type = [x + 'Type', x + 'Style'].filter(function (y) { return ids[y]; })[0]; if (type) record('IfcRelDefinesByType', { RelatedObjects: '(' + r(x) + ')', RelatingType: r(type) }); });
    below('IfcGroup').forEach(function (x) { record('IfcRelAssignsToGroup', { RelatedObjects: '(' + elements.slice(0, 3).map(r).join(',') + ')', RelatingGroup: r(x) }); });
    var set = record('IfcPropertySet', { Name: "'Pset_Prov'" }); record('IfcRelDefinesByProperties', { RelatedObjects: '(' + elements.map(r).join(',') + ')', RelatingPropertyDefinition: '#' + set });
    var fileSchema = { IFC4X3: 'IFC4X3_ADD2' }[schema.name] || schema.name;
    return { text: "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('schema.ifc','2026-12-23T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('" + fileSchema + "'));\nENDSEC;\nDATA;\n" + lines.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n', numbers: numbers, names: names, ids: ids };
  }

  /**
   * Watches the places the step readers take, in a worker or a test's own scope: a value asked for what its attribute does not hold (`.e` of a
   * text, `.r` of a number) was read from the wrong place. @param {any} scope self @param {any} made dataspatiumSchemaFile's @param {(cls: string, attribute: string, asked: string, stack: string) => void} tell
   */
  function dataspatiumWatchPlaces(scope, made, tell) {
    /** Whether a record is a product is asked by a reference at the places of its placement and its shape (5 and 6), whatever the class. */
    var asIs = function (cls, attribute, asked) { var at = asked === 'r' && !/^IFCREL/i.test(cls) ? (made.names[cls.toUpperCase()] || []).indexOf(attribute) : -1; return at === 5 || at === 6; };
    /** A value told of in the same way many times over costs a stack each time: scope.dataspatiumHeard, emptied by the one who asks, holds how many. */
    var told = function (what, asked) { var at = what.indexOf('.'); if (asIs(what.slice(0, at), what.slice(at + 1), asked)) return; var held = scope.dataspatiumHeard || (scope.dataspatiumHeard = {}); var key = what + asked; held[key] = (held[key] || 0) + 1; if (held[key] > 4) return; tell(what.slice(0, at), what.slice(at + 1), asked, String(new Error().stack)); };
    var on = function (proto, what) { ['e', 'r'].forEach(function (key) { Object.defineProperty(proto, key, { configurable: true, get: function () { var w = what(this); if (w) told(w, key); return undefined; } }); }); };
    on(scope.String.prototype, function (v) { return /^Ifc[A-Za-z0-9]+\.[A-Za-z0-9]+$/.test(String(v)) ? String(v) : ''; });
    on(scope.Number.prototype, function (v) { return made.numbers[String(v)] || ''; });
    scope.dataspatiumTraced = function (f, k, args) {
      var cls = f.typeNames[f.types[k]]; var names = made.names[cls] || [];
      args.forEach(function (v, i) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return; var asked = v.e !== undefined && Object.prototype.hasOwnProperty.call(v, 'e') ? 'r' : Object.prototype.hasOwnProperty.call(v, 'r') ? 'e' : ''; if (!asked || !names[i]) return;
        Object.defineProperty(v, asked, { configurable: true, enumerable: false, get: function () { told(cls + '.' + names[i], asked); return undefined; } });
      });
      return args;
    };
  }

  D.define('tests/fixtures/schema-file', [], () => ({ file: dataspatiumSchemaFile, watch: dataspatiumWatchPlaces }));
})();
