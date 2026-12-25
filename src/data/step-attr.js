// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One attribute of a STEP record as the schema sees it, for STEP-kod's editor (B-184, F612 a, UL-130). A record line is read into its
 * attributes with their places on the line (parseRecord); a value written in STEP form is read (parseValue) and checked against the
 * attribute's type from IFClite's schema tables (vendor ifc-lite-validate: IFC2X3, IFC4 and IFC 4.3), and becomes a value of
 * set_entity_attributes (ifc-model-ops 1.51.0, catalogue 1.44.0) in its JSON form (check): a number, a text, true or false or
 * "UNKNOWN", {enum}, {ref}, a list, {type, value} in a select, null for $. Only what the schema allows passes: the right simple type,
 * an enumeration's items, a reference to a record of a class the type takes, a list within its bounds (a SET and a LIST OF UNIQUE
 * without repeats), a typed value only of a type its select holds, a text without U+0000 or a lone surrogate, and $ only where the
 * attribute is optional; the GlobalId and the derived attributes (*) are locked. The schema is the file's own (its FILE_SCHEMA,
 * releaseOf). A value is written as ISO 10303-21 has it and as IfcOpenShell writes it (format: a text's apostrophe and backslash
 * doubled, other characters \X2\ or, in a text with one outside the BMP, \X4\; a REAL with its point, in the shorter of the plain
 * and the exponent form). The WHERE rules are tried with IFClite's validation in a worker of its own (session().rules) on a small file
 * (data/step-text ruleFile): of the record, of the records that refer to it and of those it refers to before or after, with the
 * INVERSE counts of the latter, before and after; only what the change breaks counts. The core tries them all again on the whole
 * file, with the UNIQUE and global rules, when the step is made (ifc-model-ops 1.51.0), and the preview tries the file.
 *
 *   const sa = stepAttr.session();
 *   const desc = await sa.describe('IFC4', 'IfcSite');          // {name, attrs: [{name, optional, derived, type}], types, rules: [{on, label, source, unique}]}
 *   const rec = stepAttr.parseRecord(line);                      // {id, cls, args: [{text, from, to}]}
 *   const value = stepAttr.check(stepAttr.parseValue('(1.,2.,3.)'), desc.attrs[0].type, desc, ctx, 'Coordinates');
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumStepAttrWorker() {
    'use strict';
    var loaded = {};
    function schemaOf(release) {
      var V = self.IfcLiteValidate;
      if (!V) throw new Error("IFClite's validation is not loaded in this worker");
      return loaded[release] || (loaded[release] = V.loadSchema(release));
    }
    /** An entity's attributes in the record's order, and every named type their types reach (entities as {kind: 'entity'}). */
    function describe(schema, name) {
      var e = schema.entity(name);
      if (!e) return null;
      var types = {};
      var visit = function (t) {
        if (!t) return;
        if (t.k === 'aggregate') { visit(t.of); return; }
        if (t.k !== 'named') return;
        var key = String(t.name).toUpperCase();
        if (types[key]) return;
        var decl = schema.type(t.name);
        if (!decl) { var en = schema.entity(t.name); types[key] = { kind: 'entity', name: en ? en.meta.name : t.name }; return; }
        types[key] = { kind: decl.kind, name: decl.name, items: decl.items || null, underlying: decl.underlying || null, rules: ruleTexts(schema.rules && schema.rules.type && schema.rules.type[decl.name]) };
        if (decl.kind === 'select') decl.items.forEach(function (x) { visit({ k: 'named', name: x }); });
        if (decl.kind === 'defined') visit(decl.underlying);
      };
      var attrs = e.attributes.map(function (a) { visit(a.type); return { name: a.name, optional: !!a.optional, derived: !!a.derived, type: a.type }; });
      // The rules of the class and of those above it, the nearest first: their WHERE rules, and UNIQUE as the attributes together.
      var said = [];
      Array.from(e.ancestors).reverse().forEach(function (name) {
        var on = schema.entity(name);
        if (!on) return;
        ruleTexts(schema.rules && schema.rules.entity && schema.rules.entity[on.meta.name]).forEach(function (r) { said.push({ on: on.meta.name, label: r.label, source: r.source, unique: false }); });
        var meta = schema.meta.entities.find(function (x) { return x.name === on.meta.name; });
        ((meta && meta.unique) || []).forEach(function (u) { said.push({ on: on.meta.name, label: u.label, source: u.attributes.join(', '), unique: true }); });
      });
      return { name: e.meta.name, abstract: !!e.meta.abstract, attrs: attrs, types: types, rules: said };
    }
    /** A list of the tables' rules as {label, source}. */
    function ruleTexts(list) { return (list || []).map(function (r) { return { label: String(r.label || ''), source: String(r.source || '') }; }); }
    /**
     * The new findings, after against before, of the records in `scope` (the record, those that refer to it and those it refers to):
     * the schema, the defined types' rules and the WHERE rules; an INVERSE count only of a record in `inverse` (all its referrers in).
     */
    function rules(schema, before, after, scope, inverse) {
      var V = self.IfcLiteValidate;
      var inScope = {}; var counted = {};
      (scope || []).forEach(function (x) { inScope[x] = true; });
      (inverse || []).forEach(function (x) { counted[x] = true; });
      var run = function (text) {
        var m = V.Model.fromStepText(text, schema);
        var report = V.validateModel(m, { categories: ['schema', 'simpletype_rule', 'entity_rule'] });
        return report.findings.filter(function (f) { return f.rule === 'inverse-cardinality' ? counted[f.instance] : inScope[f.instance]; });
      };
      var key = function (f) { return f.category + '|' + (f.rule || '') + '|' + (f.attribute || '') + '|' + f.instance; };
      var was = {};
      run(before).forEach(function (f) { was[key(f)] = true; });
      return run(after).filter(function (f) { return !was[key(f)]; }).map(function (f) { return { category: f.category, rule: f.rule || null, attribute: f.attribute || null, instance: f.instance || null, message: String(f.message || '') }; });
    }
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      var done = function (result) { self.postMessage({ id: msg.id, ok: true, result: result }); };
      var failed = function (err) { self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) }); };
      try {
        schemaOf(msg.release).then(function (schema) {
          if (msg.type === 'describe') return describe(schema, msg.entity);
          if (msg.type === 'ancestors') {
            var out = {};
            (msg.classes || []).forEach(function (c) { var e = schema.entity(c); out[String(c).toUpperCase()] = e ? { name: e.meta.name, abstract: !!e.meta.abstract, up: Array.from(e.ancestors) } : null; });
            return out;
          }
          if (msg.type === 'rules') return rules(schema, msg.before, msg.after, msg.scope, msg.inverse);
          if (msg.type === 'read') {
            var m = self.IfcLiteValidate.Model.fromStepText(msg.text, schema); var got = {};
            (msg.ids || []).forEach(function (x) { got[x] = m.decode(x); });
            return got;
          }
          throw new Error('unknown request ' + msg.type);
        }).then(done, failed);
      } catch (err) { failed(err); }
    };
    self.postMessage({ ready: true });
  }

  D.define('data/step-attr', [], () => {
    const t = (key, params) => D.t(key, params);
    /** A text of an IfcLabel or an IfcIdentifier (the core's IFC_TEXT, the catalogue's attribute_length) and of any other STRING. */
    const SHORT = ['IFCLABEL', 'IFCIDENTIFIER'];
    /** The release of IFClite's tables for a file's schema, as the graph takes it (data/ifc-step): IFC 4.3's also for IFC4X1 and IFC4X2. */
    const RELEASES = [['IFC2X3', 'IFC2X3'], ['IFC4X', 'IFC4X3'], ['IFC4', 'IFC4']];
    /** The records the rules are tried on at most: the record and those it refers to, nearest first. */
    const RULE_RECORDS = 3000;

    /** @param {string} key @param {any} [params] @returns {Error & {key?: string}} */
    function fail(key, params) {
      const e = /** @type {Error & {key?: string}} */ (new Error(t(key, params)));
      e.key = key;
      return e;
    }
    /** @param {string} fileSchema @returns {string|null} */
    function releaseOf(fileSchema) {
      const name = String(fileSchema || '').toUpperCase();
      const hit = RELEASES.find((x) => name.startsWith(x[0]));
      return hit ? hit[1] : null;
    }

    // ---- reading STEP --------------------------------------------------------------------------------------------------------
    /**
     * A record's line read into its id, its class and its attributes' texts with their places on the line (from, to: the text's own
     * start and end, without the commas). Null for a line that is no record. @param {string} line
     * @returns {{id: number, cls: string, open: number, args: Array<{text: string, from: number, to: number}>}|null}
     */
    function parseRecord(line) {
      const m = /^#(\d+)\s*=\s*([A-Za-z][A-Za-z0-9_]*)\s*\(/.exec(String(line || ''));
      if (!m) return null;
      const s = String(line);
      const args = [];
      let depth = 1; let i = m[0].length; let start = i; let inStr = false; let inBin = false;
      const push = (end) => {
        let a = start; let b = end;
        while (a < b && /\s/.test(s[a])) a++;
        while (b > a && /\s/.test(s[b - 1])) b--;
        args.push({ text: s.slice(a, b), from: a, to: b });
      };
      for (; i < s.length; i++) {
        const c = s[i];
        if (inStr) { if (c === "'") { if (s[i + 1] === "'") i++; else inStr = false; } continue; }
        if (inBin) { if (c === '"') inBin = false; continue; }
        if (c === "'") inStr = true;
        else if (c === '"') inBin = true;
        else if (c === '(') depth++;
        else if (c === ')') { depth--; if (depth === 0) { if (args.length || s.slice(start, i).trim()) push(i); break; } }
        else if (c === ',' && depth === 1) { push(i); start = i + 1; }
      }
      if (depth !== 0) return null;
      return { id: Number(m[1]), cls: m[2].toUpperCase(), open: m[0].length - 1, args };
    }
    /** The attribute whose text holds a place on the line, or the one after the comma before it; -1 for none. */
    function argAt(rec, ch) {
      if (!rec) return -1;
      for (let k = 0; k < rec.args.length; k++) {
        const a = rec.args[k];
        const next = k + 1 < rec.args.length ? rec.args[k + 1].from : Infinity;
        if (ch >= a.from && ch <= Math.max(a.to, a.from) && ch < next) return k;
        if (ch > a.to && ch < next) return k + 1 < rec.args.length ? k + 1 : k;
      }
      return -1;
    }
    /** A STEP string's text: '' a quote, \\ a backslash, \X2\…\X0\ UTF-16, \X4\…\X0\ code points, \X\hh and \S\c ISO 8859-1. */
    function decodeString(raw) {
      let out = ''; let i = 0;
      while (i < raw.length) {
        const c = raw[i];
        if (c === "'" && raw[i + 1] === "'") { out += "'"; i += 2; continue; }
        if (c !== '\\') { out += c; i++; continue; }
        const rest = raw.slice(i);
        let m;
        if ((m = /^\\X2\\((?:[0-9A-Fa-f]{4})*)\\X0\\/.exec(rest))) { for (let k = 0; k < m[1].length; k += 4) out += String.fromCharCode(parseInt(m[1].slice(k, k + 4), 16)); i += m[0].length; continue; }
        if ((m = /^\\X4\\((?:[0-9A-Fa-f]{8})*)\\X0\\/.exec(rest))) { for (let k = 0; k < m[1].length; k += 8) { const p = parseInt(m[1].slice(k, k + 8), 16); out += p <= 0x10ffff ? String.fromCodePoint(p) : '\ufffd'; } i += m[0].length; continue; }
        if ((m = /^\\X\\([0-9A-Fa-f]{2})/.exec(rest))) { out += String.fromCharCode(parseInt(m[1], 16)); i += m[0].length; continue; }
        if ((m = /^\\S\\(.)/.exec(rest))) { out += String.fromCharCode(m[1].charCodeAt(0) + 128); i += m[0].length; continue; }
        if (rest.startsWith('\\\\')) { out += '\\'; i += 2; continue; }
        out += c; i++;
      }
      return out;
    }
    /**
     * A text as a STEP string, as IfcOpenShell writes it: printable ASCII as it is ('' for an apostrophe, \\ for a backslash), each run
     * of other characters \X2\…\X0\ in UTF-16, or \X4\…\X0\ with eight digits a character when the text has one outside the BMP.
     * @param {string} text
     */
    function encodeString(text) {
      const chars = Array.from(String(text));
      const four = chars.some((c) => /** @type {number} */ (c.codePointAt(0)) > 0xffff);
      let out = ''; let wide = '';
      const flush = () => { if (wide) { out += (four ? '\\X4\\' : '\\X2\\') + wide + '\\X0\\'; wide = ''; } };
      for (const c of chars) {
        const code = /** @type {number} */ (c.codePointAt(0));
        if (code >= 32 && code < 127) { flush(); out += c === "'" ? "''" : c === '\\' ? '\\\\' : c; }
        else if (four) wide += code.toString(16).toUpperCase().padStart(8, '0');
        else wide += code.toString(16).toUpperCase().padStart(4, '0');
      }
      flush();
      return "'" + out + "'";
    }
    /**
     * A REAL as IfcOpenShell writes it: the shortest digits that read back the same number, in the shorter of the plain and the
     * exponent form (the plain one when they are as long; C++'s to_chars), with its point and an exponent of two digits at least:
     * 1., 0.1, 1.E-12, 1.E+05, -0. @param {number} v
     */
    function formatReal(v) {
      const neg = v < 0 || Object.is(v, -0);
      const [mant, exp] = Math.abs(v).toExponential().split('e');
      const digits = mant.replace('.', '');
      const e = Number(exp);
      let plain;
      if (e >= digits.length - 1) plain = digits + '0'.repeat(e - (digits.length - 1));
      else if (e >= 0) plain = digits.slice(0, e + 1) + '.' + digits.slice(e + 1);
      else plain = '0.' + '0'.repeat(-e - 1) + digits;
      const sci = mant + 'e' + (e < 0 ? '-' : '+') + String(Math.abs(e)).padStart(2, '0');
      const text = (neg ? '-' : '') + (plain.length <= sci.length ? plain : sci);
      const [m, x] = text.toUpperCase().split('E');
      return (m.includes('.') ? m : m + '.') + (x === undefined ? '' : 'E' + x);
    }
    /**
     * A value in STEP form read into a tree: {k: 'null'} ($), {k: 'derived'} (*), {k: 'num', v, int}, {k: 'str', v}, {k: 'enum', v},
     * {k: 'ref', v}, {k: 'bin', v}, {k: 'list', v: [...]} and {k: 'typed', type, v}. An error (step.edit.err.syntax) for anything else.
     * @param {string} text @returns {any}
     */
    function parseValue(text) {
      const s = String(text === null || text === undefined ? '' : text);
      let i = 0;
      const syntax = (what) => fail('step.edit.err.syntax', { detail: what });
      const space = () => { while (i < s.length && /\s/.test(s[i])) i++; };
      const value = () => {
        space();
        if (i >= s.length) throw syntax(t('step.edit.err.syntax.end'));
        const c = s[i];
        if (c === '$') { i++; return { k: 'null' }; }
        if (c === '*') { i++; return { k: 'derived' }; }
        if (c === '#') {
          const m = /^#(\d+)/.exec(s.slice(i));
          if (!m) throw syntax(s.slice(i, i + 12));
          i += m[0].length;
          return { k: 'ref', v: Number(m[1]) };
        }
        if (c === "'") {
          let j = i + 1;
          for (;;) {
            if (j >= s.length) throw syntax(t('step.edit.err.syntax.string'));
            if (s[j] === "'") { if (s[j + 1] === "'") { j += 2; continue; } break; }
            j++;
          }
          const raw = s.slice(i + 1, j);
          i = j + 1;
          return { k: 'str', v: decodeString(raw) };
        }
        if (c === '"') {
          const j = s.indexOf('"', i + 1);
          if (j < 0 || !/^[0-9A-Fa-f]+$/.test(s.slice(i + 1, j))) throw syntax(s.slice(i, i + 12));
          const hex = s.slice(i + 1, j);
          i = j + 1;
          // The first digit says how many bits of the last are unused.
          const bits = hex.slice(1).split('').map((h) => parseInt(h, 16).toString(2).padStart(4, '0')).join('');
          return { k: 'bin', v: bits.slice(0, bits.length - Number(hex[0])) };
        }
        if (c === '.') {
          const m = /^\.([A-Za-z_][A-Za-z0-9_]*)\./.exec(s.slice(i));
          if (m) { i += m[0].length; return { k: 'enum', v: m[1].toUpperCase() }; }
        }
        if (c === '(') {
          i++;
          const items = [];
          space();
          if (s[i] === ')') { i++; return { k: 'list', v: items }; }
          for (;;) {
            items.push(value());
            space();
            if (s[i] === ',') { i++; continue; }
            if (s[i] === ')') { i++; return { k: 'list', v: items }; }
            throw syntax(s.slice(i, i + 12) || t('step.edit.err.syntax.end'));
          }
        }
        const num = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(s.slice(i));
        if (num) { i += num[0].length; return { k: 'num', v: Number(num[0]), int: !/[.eE]/.test(num[0]) }; }
        const typed = /^([A-Za-z][A-Za-z0-9_]*)\s*\(/.exec(s.slice(i));
        if (typed) {
          i += typed[0].length;
          const inner = value();
          space();
          if (s[i] !== ')') throw syntax(s.slice(i, i + 12) || t('step.edit.err.syntax.end'));
          i++;
          return { k: 'typed', type: typed[1].toUpperCase(), v: inner };
        }
        throw syntax(s.slice(i, i + 12));
      };
      const out = value();
      space();
      if (i < s.length) throw syntax(s.slice(i, i + 12));
      return out;
    }

    // ---- the schema's types --------------------------------------------------------------------------------------------------
    /**
     * A type with its named types followed: {base, names}, base one of {k: 'simple', name}, {k: 'aggregate', …}, {k: 'entity', name},
     * {k: 'select', name, items}, {k: 'enum', name, items}, names the defined types passed (upper case, outer first).
     * @param {any} type @param {any} desc @returns {{base: any, names: string[]}}
     */
    function resolve(type, desc) {
      const names = [];
      let tp = type;
      for (let guard = 0; guard < 32 && tp && tp.k === 'named'; guard++) {
        const decl = desc.types[String(tp.name).toUpperCase()];
        if (!decl) return { base: { k: 'entity', name: tp.name }, names };
        if (decl.kind === 'entity') return { base: { k: 'entity', name: decl.name }, names };
        if (decl.kind === 'select') return { base: { k: 'select', name: decl.name, items: decl.items || [] }, names };
        if (decl.kind === 'enum') return { base: { k: 'enum', name: decl.name, items: decl.items || [] }, names };
        names.push(String(decl.name).toUpperCase());
        tp = decl.underlying;
      }
      return { base: tp || { k: 'generic' }, names };
    }
    /** A select's members, its selects flattened: the entities and the defined types and enumerations, by their names. */
    function leaves(select, desc) {
      const classes = []; const types = []; const seen = new Set();
      const walk = (name) => {
        const key = String(name).toUpperCase();
        if (seen.has(key)) return;
        seen.add(key);
        const decl = desc.types[key];
        if (!decl || decl.kind === 'entity') classes.push(decl ? decl.name : name);
        else if (decl.kind === 'select') (decl.items || []).forEach(walk);
        else types.push(decl.name);
      };
      (select.items || []).forEach(walk);
      return { classes, types };
    }
    /**
     * What the editor offers for a type: integer, number, text, boolean, logical, binary, enum, ref, select or list.
     * @param {any} type @param {any} desc @returns {string}
     */
    function kindOf(type, desc) {
      const { base } = resolve(type, desc);
      if (base.k === 'simple') return ({ INTEGER: 'integer', REAL: 'number', NUMBER: 'number', STRING: 'text', BOOLEAN: 'boolean', LOGICAL: 'logical', BINARY: 'binary' })[base.name] || 'text';
      if (base.k === 'enum') return 'enum';
      if (base.k === 'entity') return 'ref';
      if (base.k === 'select') return 'select';
      if (base.k === 'aggregate') return 'list';
      return 'text';
    }
    /** A type as EXPRESS says it, short: IfcLabel, LIST [1:3] OF IfcLengthMeasure, IfcAxis2Placement … @param {any} type @returns {string} */
    function label(type) {
      if (!type) return '';
      if (type.k === 'named' || type.k === 'simple') return String(type.name);
      if (type.k === 'aggregate') return `${type.kind} [${type.low === undefined ? 0 : type.low}:${type.high === undefined ? '?' : type.high}] OF ${label(type.of)}`;
      return 'GENERIC';
    }
    /** Whether the attribute is the GlobalId (an IfcGloballyUniqueId), which never changes. @param {any} attr @param {any} desc */
    function locked(attr, desc) {
      return attr.name === 'GlobalId' || resolve(attr.type, desc).names.includes('IFCGLOBALLYUNIQUEID');
    }

    /**
     * A value read by parseValue checked against an attribute's type and made into set_entity_attributes' JSON form; an error in
     * Swedish (or the person's language) that says where and what the type takes. ctx: {id, classOf(id) → the record's class in
     * upper case or null, isA(cls, name) → whether a class is the named entity or below it, textMost (entity_text_length)}.
     * @param {any} node @param {any} type @param {any} desc @param {any} ctx @param {string} where @returns {any}
     */
    function check(node, type, desc, ctx, where) {
      const { base, names } = resolve(type, desc);
      if (!node || node.k === 'null') throw fail('step.edit.err.nullitem', { where });
      if (node.k === 'derived') throw fail('step.edit.err.derived', { where });
      if (base.k === 'aggregate') {
        const low = base.low === undefined ? 0 : base.low;
        const high = base.high === undefined ? null : base.high;
        const bounds = { where, min: low, max: high === null ? '…' : high };
        if (node.k !== 'list') throw fail('step.edit.err.list', bounds);
        if (node.v.length < low || (high !== null && node.v.length > high)) throw fail('step.edit.err.count', Object.assign({ n: node.v.length }, bounds));
        const items = node.v.map((x, i) => check(x, base.of, desc, ctx, `${where}[${i}]`));
        // A SET holds each item once, and so does a LIST OF UNIQUE (IFClite's `unique`).
        if (base.kind === 'SET' || base.unique) {
          const seen = new Map();
          items.forEach((x, i) => {
            const key = JSON.stringify(x);
            if (seen.has(key)) throw fail(base.kind === 'SET' ? 'step.edit.err.set' : 'step.edit.err.unique', { where, item: node.v[i].k === 'ref' ? '#' + node.v[i].v : key });
            seen.set(key, i);
          });
        }
        return items;
      }
      if (base.k === 'simple') return simple(node, base.name, names, desc, ctx, where);
      if (base.k === 'enum') {
        if (node.k !== 'enum' || !base.items.includes(node.v)) throw fail('step.edit.err.enum', { where, items: base.items.map((x) => `.${x}.`).join(', ') });
        return { enum: node.v };
      }
      if (base.k === 'entity') {
        if (node.k !== 'ref') throw fail('step.edit.err.ref', { where, classes: base.name });
        return target(node.v, [base.name], ctx, where);
      }
      if (base.k === 'select') {
        const { classes, types } = leaves(base, desc);
        if (node.k === 'ref' && classes.length) return target(node.v, classes, ctx, where);
        if (node.k === 'typed' && types.length) {
          const name = types.find((x) => x.toUpperCase() === node.type);
          if (!name) throw fail('step.edit.err.type', { type: node.type, select: base.name, types: list(types) });
          let leaf = resolve({ k: 'named', name }, desc).base;
          while (leaf.k === 'aggregate') leaf = resolve(leaf.of, desc).base;
          if (leaf.k === 'entity' || leaf.k === 'select') throw fail('step.edit.err.typedlist', { where, type: name });
          return { type: name, value: check(node.v, { k: 'named', name }, desc, ctx, `${where} (${name})`) };
        }
        throw fail('step.edit.err.select', { where, select: base.name, classes: classes.length ? list(classes) : '–', types: types.length ? list(types) : '–' });
      }
      throw fail('step.edit.err.unknown', { where });
    }
    /** Names joined for a message: the first twelve and how many more. @param {string[]} names */
    function list(names) {
      return names.length > 12 ? `${names.slice(0, 12).join(', ')} ${t('step.edit.more', { n: names.length - 12 })}` : names.join(', ');
    }
    function simple(node, name, names, desc, ctx, where) {
      const of = names.length ? ` (${(desc.types[names[0]] || { name: names[0] }).name})` : '';
      if (name === 'INTEGER') {
        if (node.k !== 'num' || !Number.isInteger(node.v) || Math.abs(node.v) >= 2 ** 31) throw fail('step.edit.err.integer', { where: where + of });
        return node.v;
      }
      if (name === 'REAL' || name === 'NUMBER') {
        if (node.k !== 'num' || !Number.isFinite(node.v)) throw fail('step.edit.err.number', { where: where + of });
        return node.v;
      }
      if (name === 'STRING') {
        const most = names.some((n) => SHORT.includes(n)) ? 255 : (ctx.textMost || 10000);
        if (node.k !== 'str' || node.v.length > most) throw fail('step.edit.err.text', { where: where + of, n: most });
        // ISO 10303-21 carries no U+0000, and a lone surrogate is no character.
        if (/\u0000|[\ud800-\udbff](?![\udc00-\udfff])|(?:^|[^\ud800-\udbff])[\udc00-\udfff]/.test(node.v)) throw fail('step.edit.err.textchar', { where: where + of });
        return node.v;
      }
      if (name === 'BOOLEAN') {
        if (node.k !== 'enum' || !['T', 'F'].includes(node.v)) throw fail('step.edit.err.boolean', { where: where + of });
        return node.v === 'T';
      }
      if (name === 'LOGICAL') {
        if (node.k !== 'enum' || !['T', 'F', 'U'].includes(node.v)) throw fail('step.edit.err.logical', { where: where + of });
        return node.v === 'U' ? 'UNKNOWN' : node.v === 'T';
      }
      if (name === 'BINARY') {
        if (node.k !== 'bin' || !node.v) throw fail('step.edit.err.binary', { where: where + of });
        return node.v;
      }
      throw fail('step.edit.err.unknown', { where });
    }
    function target(id, classes, ctx, where) {
      if (id === ctx.id) throw fail('step.edit.err.self', { where });
      const cls = ctx.classOf(id);
      if (!cls) throw fail('step.edit.err.missing', { where, id });
      if (!classes.some((c) => ctx.isA(cls, c))) throw fail('step.edit.err.class', { where, id, cls: ctx.nameOf ? ctx.nameOf(cls) : cls, classes: list(classes) });
      return { ref: id };
    }
    /**
     * check for a whole attribute: $ only where it is optional, never the GlobalId or a derived attribute.
     * @param {any} node @param {{name: string, optional: boolean, derived: boolean, type: any}} attr @param {any} desc @param {any} ctx @returns {any}
     */
    function checkAttribute(node, attr, desc, ctx) {
      if (attr.derived) throw fail('step.edit.locked.derived', { attr: attr.name });
      if (locked(attr, desc)) throw fail('step.edit.locked.guid');
      if (node && node.k === 'null') {
        if (!attr.optional) throw fail('step.edit.err.null', { where: attr.name });
        return null;
      }
      return check(node, attr.type, desc, ctx, attr.name);
    }
    /** The record ids a value refers to, in order. @param {any} node @returns {number[]} */
    function refsOf(node) {
      if (!node) return [];
      if (node.k === 'ref') return [node.v];
      if (node.k === 'list') return node.v.flatMap(refsOf);
      if (node.k === 'typed') return refsOf(node.v);
      return [];
    }

    // ---- writing STEP --------------------------------------------------------------------------------------------------------
    /**
     * A value of set_entity_attributes' JSON form as the file writes it for its type: $, 1, 1.5, 'text', .T., .U., .ENUM., #12,
     * (a,b), IFCLABEL('x'). @param {any} v @param {any} type @param {any} desc @returns {string}
     */
    function format(v, type, desc) {
      if (v === null || v === undefined) return '$';
      const { base } = resolve(type, desc);
      if (Array.isArray(v)) return `(${v.map((x) => format(x, base.k === 'aggregate' ? base.of : null, desc)).join(',')})`;
      if (typeof v === 'object' && 'ref' in v) return `#${v.ref}`;
      if (typeof v === 'object' && 'enum' in v) return `.${v.enum}.`;
      if (typeof v === 'object' && 'type' in v) return `${String(v.type).toUpperCase()}(${format(v.value, { k: 'named', name: v.type }, desc)})`;
      if (typeof v === 'boolean') return v ? '.T.' : '.F.';
      if (v === 'UNKNOWN' && base.k === 'simple' && base.name === 'LOGICAL') return '.U.';
      if (typeof v === 'number') {
        if (base.k === 'simple' && base.name === 'INTEGER') return String(Math.trunc(v));
        return formatReal(v);
      }
      if (base.k === 'simple' && base.name === 'BINARY') {
        const pad = (4 - (v.length % 4)) % 4;
        const bits = v + '0'.repeat(pad);
        let hex = String(pad);
        for (let k = 0; k < bits.length; k += 4) hex += parseInt(bits.slice(k, k + 4), 2).toString(16).toUpperCase();
        return `"${hex}"`;
      }
      return encodeString(String(v));
    }
    /** A record's line with one attribute's text replaced. @param {string} line @param {any} rec parseRecord's @param {number} index @param {string} text */
    function replaceArg(line, rec, index, text) {
      const a = rec.args[index];
      return line.slice(0, a.from) + text + line.slice(a.to);
    }
    /** A small STEP file of records for IFClite, in a file of the schema. @param {string} schema @param {string[]} records */
    function miniFile(schema, records) {
      return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('','',(''),(''),'','','');", `FILE_SCHEMA(('${String(schema).replace(/'/g, '')}'));`, 'ENDSEC;', 'DATA;']
        .concat(records, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n');
    }

    // ---- the worker with IFClite's tables and rules ---------------------------------------------------------------------------
    /**
     * A session of the editor: one worker with IFClite's validation (its classic script, 3.6 MB), made at the first request and kept
     * until close. describe and ancestors are kept per release.
     * @returns {{describe: (release: string, entity: string) => Promise<any>, ancestors: (release: string, classes: string[]) => Promise<Record<string, {name: string, up: string[]}|null>>,
     *   rules: (release: string, fileSchema: string, before: string[], after: string[], scope: number[], inverse: number[]) => Promise<any[]>,
     *   read: (release: string, fileSchema: string, records: string[], ids: number[]) => Promise<Record<number, any[]>>, close: () => void}}
     */
    function session() {
      let worker = null; let ready = null; let seq = 0; let closed = false;
      const pending = new Map();
      const described = new Map(); const known = new Map();
      function start() {
        if (ready) return ready;
        ready = D.assets.loadText('ifc-lite-validate/validate.js').then((text) => new Promise((resolve, reject) => {
          if (closed) { reject(new Error('closed')); return; }
          worker = D.workers.create({ namespace: 'step-attr', source: text + '\n' + D.workers.functionSource(dataspatiumStepAttrWorker), name: 'step-attr' });
          worker.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.ready) { resolve(true); return; }
            const p = pending.get(msg.id);
            if (!p) return;
            pending.delete(msg.id);
            if (msg.ok) p.resolve(msg.result); else p.reject(new Error(msg.error));
          };
          worker.onerror = (ev) => {
            const e = new Error(String((ev && ev.message) || 'step-attr'));
            for (const p of pending.values()) p.reject(e);
            pending.clear();
            reject(e);
          };
        }));
        ready.catch(() => { ready = null; });
        return ready;
      }
      const call = (msg) => start().then(() => new Promise((resolve, reject) => {
        if (closed) { reject(new Error('closed')); return; }
        const id = ++seq;
        pending.set(id, { resolve, reject });
        worker.postMessage(Object.assign({ id }, msg));
      }));
      return {
        describe(release, entity) {
          const key = release + ':' + String(entity).toUpperCase();
          if (!described.has(key)) described.set(key, call({ type: 'describe', release, entity }).catch((e) => { described.delete(key); throw e; }));
          return described.get(key);
        },
        async ancestors(release, classes) {
          const want = [...new Set((classes || []).map((c) => String(c).toUpperCase()))].filter((c) => !known.has(release + ':' + c));
          if (want.length) {
            const got = await call({ type: 'ancestors', release, classes: want });
            for (const c of want) known.set(release + ':' + c, got[c] || null);
          }
          return Object.fromEntries((classes || []).map((c) => [String(c).toUpperCase(), known.get(release + ':' + String(c).toUpperCase()) || null]));
        },
        /** The records' values as IFClite reads them from a file of records (a REAL as {value} where it is whole), by id. */
        read(release, fileSchema, records, ids) {
          return call({ type: 'read', release, text: miniFile(fileSchema, records), ids });
        },
        rules(release, fileSchema, before, after, scope, inverse) {
          return call({ type: 'rules', release, before: miniFile(fileSchema, before), after: miniFile(fileSchema, after), scope: scope || [], inverse: inverse || [] });
        },
        close() {
          closed = true;
          if (worker) worker.terminate();
          for (const p of pending.values()) p.reject(new Error('closed'));
          pending.clear();
        },
      };
    }

    return { releaseOf, parseRecord, argAt, parseValue, decodeString, encodeString, formatReal, resolve, leaves, kindOf, label, locked, check, checkAttribute, refsOf, format, replaceArg, miniFile, session, RULE_RECORDS };
  });
})();
