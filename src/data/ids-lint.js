// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A lint of an IDS file (buildingSMART Information Delivery Specification 1.0) without a model and without Python: the mistakes
 * that make a check fail or pass for the wrong reason, found in the file itself. The IFC classes, their attributes, their
 * predefined types and IFC's defined types come from IFClite's schema tables (vendor ifc-lite-validate: IFC2X3, IFC4 and IFC 4.3,
 * whose tables stand for IFC4X3_ADD2), read once per session in a worker of their own on first use. The rules:
 *
 * - IDS-L01 a class (entity name) that is not in an IFC version the specification names, with the nearest name;
 * - IDS-L02 a class not written in upper case, as IDS writes it;
 * - IDS-L03 a predefined type that is not one of the class's standard values (or a class without them): only a user-defined
 *   type can match it; in the wrong case, the standard value;
 * - IDS-L04 an attribute that the class (or, without a class, any class) does not have;
 * - IDS-L05 a data type that is not one of IFC's defined types in the version, or not in upper case;
 * - IDS-L06 a property set written Pset_ or Qto_ in another case, and a quantity set (Qto_) with a data type that is no quantity;
 * - IDS-L07 a value of an IfcBoolean property other than `true` or `false` in lower case (ifctester 0.8.5 reads FALSE as true);
 * - IDS-L08 an XSD pattern with ^ or $, which XSD patterns do not need (they are anchored) and read as the characters themselves;
 * - IDS-L09 a property or attribute in the applicability: elements that lack it drop out of the check without a word;
 * - IDS-L10 an IFC version that IDS 1.0 does not know, or none.
 *
 * The names Pset_ and Qto_ are the standard's, and its templates per version are in Python only (IfcOpenShell). `standards` reads them
 * when the person asks for it; they are then kept for the session, and every lint after that tries these too:
 *
 * - IDS-L11 a Pset_ or Qto_ set that the version does not have, with the nearest name;
 * - IDS-L12 a property that the standard's set does not have, with the nearest name;
 * - IDS-L13 a data type other than the one the standard gives the property;
 * - IDS-L14 a value that is not in the standard's list of values for the property.
 *
 * A pattern is tried as well as a name (P-1135): one that gives none of the standard's names in the version is said. A pattern that
 * can stand for a set of one's own too, and one that this file cannot try as XSD means it, are left alone.
 *
 * IFC2X3 has no Qto_ sets of its own: IFC4's stand in, and what differs from them is a warning, not an error.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * The worker: IFClite's three schemas reduced to what the lint needs, per release: each class in upper case with its name, its
   * attributes (its supertypes' first), its PredefinedType's values (null without one) and its supertype in upper case, and IFC's defined types in upper case.
   * Standalone: it runs after IFClite's classic script in the same worker.
   */
  function dataspatiumIdsLintWorker() {
    var RELEASES = ['IFC2X3', 'IFC4', 'IFC4X3'];
    function compact(meta) {
      var by = {}; var enums = {}; var defined = [];
      meta.entities.forEach(function (e) { by[e.name.toUpperCase()] = e; });
      (meta.types || []).forEach(function (t) {
        if (t.kind === 'enum') enums[t.name] = t.items || [];
        else if (t.kind === 'defined') defined.push(String(t.name).toUpperCase());
      });
      var out = {};
      var get = function (key) {
        if (out[key]) return out[key];
        var e = by[key];
        if (!e) return null;
        var sup = e.supertype ? get(String(e.supertype).toUpperCase()) : null;
        var own = (e.attributes || []);
        var pt = sup ? sup.p : null;
        own.forEach(function (a) { if (a.name === 'PredefinedType' && a.type && a.type.name && enums[a.type.name]) pt = enums[a.type.name]; });
        out[key] = { n: e.name, a: (sup ? sup.a : []).concat(own.map(function (a) { return a.name; })), p: pt, s: e.supertype ? String(e.supertype).toUpperCase() : null };
        return out[key];
      };
      Object.keys(by).forEach(get);
      return { entities: out, types: defined };
    }
    self.onmessage = function () {
      var V = self.IfcLiteValidate;
      if (!V) { self.postMessage({ ok: false, error: "IFClite's validation is not loaded in this worker" }); return; }
      Promise.all(RELEASES.map(function (r) { return V.loadSchema(r); })).then(function (schemas) {
        var result = {};
        schemas.forEach(function (s, i) { result[RELEASES[i]] = compact(s.meta); });
        self.postMessage({ ok: true, result: result });
      }, function (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); });
    };
    self.postMessage({ ready: true });
  }

  D.define('data/ids-lint', [], () => {
    /** A text longer than this (characters) is read in slices, and the specifications are tried for so long at a time (ms). */
    const LONG = 500000; const SLICE_MS = 25;
    const NS = 'http://standards.buildingsmart.org/IDS';
    /** IDS 1.0's IFC versions and the release of IFClite's tables each is checked against. */
    const VERSIONS = { IFC2X3: 'IFC2X3', IFC4: 'IFC4', IFC4X3_ADD2: 'IFC4X3' };
    const SEVERITIES = ['error', 'warning', 'info'];
    /** The rules and what each is about (the key of its title). */
    const RULES = ['IDS-L01', 'IDS-L02', 'IDS-L03', 'IDS-L04', 'IDS-L05', 'IDS-L06', 'IDS-L07', 'IDS-L08', 'IDS-L09', 'IDS-L10'];
    /** The rules that need the standard's templates (`standards`). */
    const STANDARD_RULES = ['IDS-L11', 'IDS-L12', 'IDS-L13', 'IDS-L14'];
    /** The data types of a quantity (IfcPhysicalSimpleQuantity's values, IFC4X3's IfcQuantityNumber too). */
    const QUANTITY_TYPES = ['IFCLENGTHMEASURE', 'IFCAREAMEASURE', 'IFCVOLUMEMEASURE', 'IFCCOUNTMEASURE', 'IFCMASSMEASURE', 'IFCTIMEMEASURE',
      'IFCNUMERICMEASURE', 'IFCPOSITIVELENGTHMEASURE', 'IFCNONNEGATIVELENGTHMEASURE', 'IFCREAL', 'IFCINTEGER'];
    const t = (key, params) => D.t(key, params);

    /** @type {Promise<Record<string, {entities: Record<string, {n: string, a: string[], p: string[]|null, s: string|null}>, types: string[]}>>|null} */
    let loading = null;
    /**
     * IFClite's schema tables reduced for the lint, read once per session in a worker of their own (the 3.6 MB classic script with
     * IFC2X3, IFC4 and IFC 4.3), on first use.
     * @returns {Promise<Record<string, {entities: Record<string, {n: string, a: string[], p: string[]|null, s: string|null}>, types: string[]}>>}
     */
    function tables() {
      if (!loading) loading = loadTables().catch((err) => { loading = null; throw err; });
      return loading;
    }
    /**
     * The classes under a class in an IFC schema, itself with them, in upper case: a class stands for its subclasses wherever one is asked
     * for (P-2806, P-3086), so IfcElement is every wall and door. @param {string} schema as the file names it @param {string} name
     * @returns {Promise<string[]|null>} empty when the schema has no such class, null for a schema without tables
     */
    async function under(schema, name) {
      const said = String(schema || '').toUpperCase(); const release = said.startsWith('IFC4X') ? 'IFC4X3' : said.startsWith('IFC4') ? 'IFC4' : said.startsWith('IFC2X') ? 'IFC2X3' : null;
      if (!release) return null;
      const { entities } = (await tables())[release]; const top = String(name).trim().toUpperCase();
      const is = (key) => { for (let k = key; k; k = entities[k] ? entities[k].s : null) if (k === top) return true; return false; };
      return entities[top] ? Object.keys(entities).filter(is) : [];
    }
    /** A class with another name in another version of IFC, by the name asked for, when the schema has that one; else ''. @param {string} schema @param {string} name @returns {Promise<string>} */
    async function otherName(schema, name) {
      const low = String(name).trim().toLowerCase(); const pair = ['IfcBuildingElement', 'IfcBuiltElement']; const at = pair.findIndex((x) => x.toLowerCase() === low);
      return at >= 0 && ((await under(schema, pair[1 - at])) || []).length ? pair[1 - at] : '';
    }
    async function loadTables() {
      const source = (await D.assets.loadText('ifc-lite-validate/validate.js')) + '\n' + D.workers.functionSource(dataspatiumIdsLintWorker);
      const worker = D.workers.create({ namespace: 'ids-lint', source, name: 'ids-lint' });
      try {
        return await new Promise((resolve, reject) => {
          worker.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.ready) { worker.postMessage({ type: 'tables' }); return; }
            if (msg.ok) resolve(msg.result);
            else if (msg.ok === false) reject(new Error(msg.error));
          };
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'ids-lint')));
        });
      } finally { worker.terminate(); }
    }

    /** @type {Record<string, Record<string, Record<string, string[]|{types: string[], values: string[]}>>>} the standard's sets per IDS version, read this session */
    const templates = {};
    /**
     * The standard's property and quantity sets for the versions an IDS file names, read from IfcOpenShell's templates and kept for the
     * session. It starts Python when it is not running, so only the person's action may call it.
     * @param {string} text the IDS file @returns {Promise<Record<string, Record<string, Record<string, string[]|{types: string[], values: string[]}>>>>}
     */
    async function standards(text) {
      const missing = check(text, null).standard.versions.filter((v) => !templates[v]);
      if (missing.length) {
        const bridge = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge);
        for (const v of missing) templates[v] = await bridge.runIfcTemplateTable(v);
      }
      return templates;
    }
    /** Forget the standard's sets read this session (the tests). */
    const forget = () => { for (const v of Object.keys(templates)) delete templates[v]; };

    /** The edit distance between two texts (Levenshtein), stopped early above `max`. */
    function distance(a, b, max) {
      if (Math.abs(a.length - b.length) > max) return max + 1;
      let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
      for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        let low = i;
        for (let j = 1; j <= b.length; j++) {
          cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
          if (cur[j] < low) low = cur[j];
        }
        if (low > max) return max + 1;
        prev = cur;
      }
      return prev[b.length];
    }
    /**
     * The name among `names` nearest to `word` ("did you mean"), or null when none is near: the same name without case, the name
     * with IFC before it, the only name that begins with it, else the fewest edits (at most a third of the word, and at least two).
     * @param {string} word @param {Iterable<string>} names @returns {string|null}
     */
    function nearest(word, names) {
      const list = Array.from(names);
      const up = String(word || '').toUpperCase();
      const same = list.find((n) => n.toUpperCase() === up);
      if (same) return same;
      const prefixed = list.find((n) => n.toUpperCase() === 'IFC' + up);
      if (prefixed) return prefixed;
      const longer = list.filter((n) => n.toUpperCase().startsWith(up));
      if (up && longer.length === 1) return longer[0];
      const max = Math.max(2, Math.floor(up.length / 3));
      let best = null; let score = max + 1;
      for (const n of list) {
        const d = distance(up, n.toUpperCase(), Math.min(max, score));
        if (d < score) { score = d; best = n; }
      }
      return score <= max ? best : null;
    }

    const kids = (el, local) => (el ? Array.from(el.children).filter((k) => k.localName === local) : []);
    const kid = (el, local) => kids(el, local)[0] || null;
    /** A facet part's values: its simple value, or its restriction's enumeration; `restricted` when it is a pattern or bounds. */
    function valuesOf(el) {
      if (!el) return { values: [], restricted: false };
      const simple = kid(el, 'simpleValue');
      if (simple) return { values: [String(simple.textContent || '').trim()], restricted: false };
      const r = kid(el, 'restriction');
      if (!r) return { values: [], restricted: false };
      const choices = kids(r, 'enumeration').map((k) => String(k.getAttribute('value') || '').trim());
      return { values: choices, restricted: choices.length === 0 };
    }
    /** Where an anchor (^ or $) stands in an XSD pattern outside a character class and not escaped; empty when none. */
    function anchorsIn(pattern) {
      const found = [];
      let inClass = false;
      for (let i = 0; i < pattern.length; i++) {
        const c = pattern[i];
        if (c === '\\') { i++; continue; }
        if (inClass) { if (c === ']') inClass = false; continue; }
        if (c === '[') { inClass = true; if (pattern[i + 1] === '^') i++; continue; }
        if (c === '^' || c === '$') found.push(i);
      }
      return found;
    }

    /**
     * An XSD pattern as a test of the whole value, or null for one that this lint does not try (XML's own name classes, Unicode
     * categories, a class with another taken away). @param {string} pattern @returns {((x: string) => boolean)|null}
     */
    function patternTest(pattern) {
      if (/\\[^dDsSwWtnr\\|.\-^?*+{}()[\]]|-\[|\(\?/.test(pattern)) return null;
      const at = new Set(anchorsIn(pattern));
      try { const re = new RegExp('^(?:' + Array.from({ length: pattern.length }, (_, i) => (at.has(i) ? '\\' : '') + pattern[i]).join('') + ')$'); return (x) => re.test(x); } catch (_e) { return null; }
    }
    /**
     * What a facet part asks for, to be tried against the standard's names: each of its values, or its pattern with a test; nothing
     * for a length, a bound or a pattern that is not tried. @returns {{text: string, test: ((x: string) => boolean)|null}[]}
     */
    function wantedOf(el) {
      const plain = valuesOf(el).values.filter(Boolean);
      if (plain.length) return plain.map((text) => ({ text, test: null }));
      const patterns = kids(kid(el, 'restriction'), 'pattern').map((k) => String(k.getAttribute('value') || ''));
      const tests = patterns.map(patternTest);
      if (!patterns.length || tests.some((x) => !x)) return [];
      return [{ text: patterns.join(' & '), test: (x) => tests.every((f) => /** @type {any} */ (f)(x)) }];
    }
    /** The alternatives of a pattern at its outermost level, without the parentheses round the whole of it. @returns {string[]} */
    function alternatives(pattern) {
      const out = ['']; let depth = 0; let inClass = false; let whole = pattern[0] === '(';
      for (let i = 0; i < pattern.length; i++) {
        const c = pattern[i];
        if (c === '\\') { out[out.length - 1] += c + (pattern[++i] || ''); continue; }
        if (inClass) { if (c === ']') inClass = false; } else if (c === '[') inClass = true;
        else if (c === '(') depth++;
        else if (c === ')') { depth--; if (!depth && i < pattern.length - 1) whole = false; }
        else if (c === '|' && !depth) { out.push(''); whole = false; continue; }
        out[out.length - 1] += c;
      }
      return whole && pattern.endsWith(')') ? alternatives(pattern.slice(1, -1)) : out;
    }
    /** Whether a set's name, or all that its pattern can give, is the standard's: 'pset', 'qto' or null. */
    function standardKind(want) {
      const starts = (want.test ? alternatives(want.text) : [want.text]).map((x) => { const m = /^(pset|qto)_/i.exec(x); return m ? m[1].toLowerCase() : null; });
      return starts.every(Boolean) ? (starts.includes('pset') ? 'pset' : 'qto') : null;
    }
    /** A property of the standard's table: its data types, and its list of values where the standard has one. */
    const entryOf = (x) => (Array.isArray(x) ? { types: x, values: null } : { types: x.types || [], values: x.values && x.values.length ? x.values : null });
    /** The standard's values as a text, the first of them where they are many. */
    const listed = (found) => { const all = Array.from(new Set(found.flatMap((x) => x.values || []))); return all.slice(0, 12).join(', ') + (all.length > 12 ? ' …' : ''); };
    /** The nearest of the standard's names; for a pattern the one it would give in another case. */
    function near(want, text, names) {
      if (!want.test) return nearest(text, names);
      const upper = patternTest(text.toUpperCase().replace(/\\([DSWTNR])/g, (_m, c) => '\\' + c.toLowerCase()));
      return (upper && Array.from(names).find((n) => upper(n.toUpperCase()))) || null;
    }

    /**
     * The lint of an IDS text against schema tables (pure; `lint` loads the tables).
     * @param {string} text the IDS file
     * @param {Record<string, {entities: Record<string, {n: string, a: string[], p: string[]|null, s: string|null}>, types: string[]}>|null} schemas
     *   the tables per release (null: the class, attribute and data type rules are left out)
     * @param {Record<string, Record<string, Record<string, string[]|{types: string[], values: string[]}>>>} [sets] the standard's sets per IDS version (`standards`)
     * @param {Document|null} [read] the text's document, when it has been read already
     * @returns {{ok: boolean, specifications: number, tables: boolean, standard: {versions: string[], tried: boolean}, findings: Array<{rule: string, severity: 'error'|'warning'|'info', nr: number, spec: string, path: string, key: string, params: Record<string, any>, message: string, suggestion: string|null}>}}
     */
    function check(text, schemas, sets = {}, read = null) {
      const it = checking(text, schemas, sets, read); let step = it.next();
      while (!step.done) step = it.next();
      return step.value;
    }
    /** The same one specification at a time, so that a long file is tried in slices (P-1076). @param {string} text @param {any} schemas @param {any} sets @param {Document|null} read */
    function* checking(text, schemas, sets, read) {
      /** @type {Array<any>} */ const findings = [];
      /** @type {Set<string>} the versions whose templates the file's Pset_ and Qto_ sets need */ const needed = new Set();
      const doc = read || new DOMParser().parseFromString(String(text || ''), 'application/xml');
      const root = doc.documentElement;
      if (doc.getElementsByTagName('parsererror').length || !root || root.localName !== 'ids' || root.namespaceURI !== NS) {
        const f = { rule: 'IDS-L00', severity: 'error', nr: 0, spec: '', path: '/', key: 'ids.lint.notids', params: {}, suggestion: null };
        return { ok: false, specifications: 0, tables: !!schemas, standard: { versions: [], tried: false }, findings: [Object.assign(f, { message: t(f.key) })] };
      }
      const specs = kids(kid(root, 'specifications'), 'specification');
      const one = (/** @type {Element} */ spec, /** @type {number} */ i) => {
        const nr = i + 1; const name = String(spec.getAttribute('name') || '').trim();
        const add = (rule, severity, path, key, params = {}, suggestion = null) => {
          findings.push({ rule, severity, nr, spec: name, path, key, params, message: t(key, params), suggestion: suggestion === null || suggestion === undefined ? null : String(suggestion) });
        };
        // IDS-L10: the versions, each to the release of its tables; an unknown one is left out of the class checks.
        const written = String(spec.getAttribute('ifcVersion') || '').trim().split(/\s+/).filter(Boolean);
        if (!written.length) add('IDS-L10', 'warning', 'specification/@ifcVersion', 'ids.lint.version.none', { versions: Object.keys(VERSIONS).join(' ') });
        for (const v of written) {
          if (!(v in VERSIONS)) add('IDS-L10', 'error', 'specification/@ifcVersion', 'ids.lint.version.unknown', { version: v }, nearest(v, Object.keys(VERSIONS)));
        }
        const versions = (written.length ? written : Object.keys(VERSIONS)).filter((v) => v in VERSIONS && schemas && schemas[VERSIONS[v]]);
        const named = (written.length ? written : Object.keys(VERSIONS)).filter((v) => v in VERSIONS);
        const table = (v) => /** @type {any} */ (schemas)[VERSIONS[v]];
        const listOf = (vs) => vs.join(', ');
        const app = kid(spec, 'applicability'); const req = kid(spec, 'requirements');
        // The classes the applicability names, per version, for the attribute rule.
        const appClasses = [];
        for (const e of kids(app, 'entity')) appClasses.push(...valuesOf(kid(e, 'name')).values.map((x) => x.toUpperCase()));

        /** IDS-L01, L02 and L03 on one entity facet. */
        function entity(e, path) {
          const names = valuesOf(kid(e, 'name')).values;
          const types = valuesOf(kid(e, 'predefinedType')).values;
          for (const value of names) {
            if (!value) continue;
            const up = value.toUpperCase();
            if (value !== up) add('IDS-L02', 'warning', path + '/name', 'ids.lint.entity.case', { name: value }, up);
            const missing = versions.filter((v) => !table(v).entities[up]);
            if (missing.length) add('IDS-L01', 'error', path + '/name', 'ids.lint.entity.unknown', { name: value, versions: listOf(missing) }, nearest(up, Object.keys(table(missing[0]).entities)));
            const known = versions.filter((v) => table(v).entities[up]);
            for (const type of types) {
              if (!type || !known.length) continue;
              // The class's own values, else its type class's (an occurrence takes its predefined type from its type too).
              const valuesIn = (v) => { const x = table(v).entities; return (x[up] && x[up].p) || (x[up + 'TYPE'] && x[up + 'TYPE'].p) || null; };
              const without = known.filter((v) => !valuesIn(v));
              if (without.length) add('IDS-L03', 'info', path + '/predefinedType', 'ids.lint.type.none', { name: value, type, versions: listOf(without) });
              const odd = known.filter((v) => valuesIn(v) && !valuesIn(v).includes(type));
              if (odd.length) {
                const upType = type.toUpperCase();
                const right = valuesIn(odd[0]).includes(upType);
                if (right) add('IDS-L03', 'warning', path + '/predefinedType', 'ids.lint.type.case', { name: value, type }, upType);
                else add('IDS-L03', 'info', path + '/predefinedType', 'ids.lint.type.unknown', { name: value, type, versions: listOf(odd) }, nearest(upType, valuesIn(odd[0]).filter((x) => x !== 'USERDEFINED' && x !== 'NOTDEFINED')));
              }
            }
          }
        }
        /** IDS-L04 on one attribute facet. */
        function attribute(a, path) {
          for (const value of valuesOf(kid(a, 'name')).values) {
            if (!value) continue;
            const missing = []; let near = null;
            for (const v of versions) {
              const ents = table(v).entities;
              const classes = appClasses.filter((c) => ents[c]);
              const pool = classes.length ? classes.map((c) => ents[c].a) : [Array.from(new Set(Object.values(ents).flatMap((x) => x.a)))];
              if (!pool.some((attrs) => attrs.includes(value))) { missing.push(v); near = near || nearest(value, Array.from(new Set(pool.flat()))); }
            }
            if (!missing.length) continue;
            const on = appClasses.filter((c) => table(missing[0]).entities[c]).map((c) => table(missing[0]).entities[c].n);
            if (on.length) add('IDS-L04', 'error', path + '/name', 'ids.lint.attribute.unknown', { name: value, classes: on.join(', '), versions: listOf(missing) }, near);
            else add('IDS-L04', 'error', path + '/name', 'ids.lint.attribute.none', { name: value, versions: listOf(missing) }, near);
          }
        }
        /** IDS-L05, L06 and L07 on one property facet. */
        function property(p, path) {
          const sets = valuesOf(kid(p, 'propertySet')).values;
          const type = String(p.getAttribute('dataType') || '').trim();
          const upType = type.toUpperCase();
          for (const set of sets) {
            const m = /^(pset|qto)_/i.exec(set);
            if (!m) continue;
            const right = m[1].toLowerCase() === 'pset' ? 'Pset_' : 'Qto_';
            if (m[0] !== right) add('IDS-L06', 'error', path + '/propertySet', 'ids.lint.set.case', { set, prefix: right }, right + set.slice(m[0].length));
            if (right === 'Qto_' && type && !QUANTITY_TYPES.includes(upType)) add('IDS-L06', 'warning', path + '/@dataType', 'ids.lint.set.quantity', { set, type });
          }
          if (type) {
            if (type !== upType) add('IDS-L05', 'warning', path + '/@dataType', 'ids.lint.datatype.case', { type }, upType);
            const missing = versions.filter((v) => !table(v).types.includes(upType));
            if (missing.length) add('IDS-L05', 'error', path + '/@dataType', 'ids.lint.datatype.unknown', { type, versions: listOf(missing) }, nearest(upType, table(missing[0]).types));
          }
          if (upType === 'IFCBOOLEAN') {
            for (const value of valuesOf(kid(p, 'value')).values) {
              if (value === 'true' || value === 'false') continue;
              const fix = /^(true|1)$/i.test(value) ? 'true' : /^(false|0)$/i.test(value) ? 'false' : null;
              add('IDS-L07', 'error', path + '/value', 'ids.lint.boolean', { value }, fix);
            }
          }
        }
        /** IDS-L11, L12, L13 and L14 on one property facet: the standard's sets, its properties, their data types and their values. */
        function standard(p, path) {
          const upType = String(p.getAttribute('dataType') || '').trim().toUpperCase();
          const names = wantedOf(kid(p, 'baseName')); const values = wantedOf(kid(p, 'value'));
          for (const want of wantedOf(kid(p, 'propertySet'))) {
            const kind = standardKind(want);
            if (!kind) continue;
            named.forEach((v) => needed.add(v));
            // The prefix in another case is IDS-L06's: the rest is tried as if it were right.
            const quantity = kind === 'qto';
            const set = want.test ? want.text : (quantity ? 'Qto_' : 'Pset_') + want.text.slice(want.text.indexOf('_') + 1);
            const tried = named.filter((v) => sets[v]);
            const level = (vs) => (quantity && vs.every((v) => v === 'IFC2X3') ? 'warning' : 'error');
            /** @type {Record<string, string[]>} the standard's sets that the name or the pattern gives, per version */
            const hits = {};
            for (const v of tried) hits[v] = want.test ? Object.keys(sets[v]).filter((n) => want.test(n)) : (sets[v][set] ? [set] : []);
            const without = tried.filter((v) => !hits[v].length);
            if (without.length) add('IDS-L11', level(without), path + '/propertySet', want.test ? 'ids.lint.standard.set.pattern' : 'ids.lint.standard.set', { set, versions: listOf(without) }, near(want, set, Object.keys(sets[without[0]])));
            const known = tried.filter((v) => hits[v].length);
            for (const name of names) {
              const all = (v) => Array.from(new Set(hits[v].flatMap((n) => Object.keys(sets[v][n]))));
              /** The standard's properties of that name in the sets, in one version. */
              const found = (v) => hits[v].flatMap((n) => Object.keys(sets[v][n]).filter((x) => (name.test ? name.test(x) : x === name.text)).map((x) => entryOf(sets[v][n][x])));
              const by = Object.fromEntries(known.map((v) => [v, found(v)]));
              const lacks = known.filter((v) => !by[v].length);
              if (lacks.length) add('IDS-L12', level(lacks), path + '/baseName', want.test || name.test ? 'ids.lint.standard.property.pattern' : 'ids.lint.standard.property', { set, name: name.text, versions: listOf(lacks) }, near(name, name.text, all(lacks[0])));
              const has = known.filter((v) => by[v].length);
              const params = (vs) => ({ set, name: name.text, versions: listOf(vs) });
              const other = upType ? has.filter((v) => by[v].every((x) => x.types.length && !x.types.includes(upType))) : [];
              if (other.length) add('IDS-L13', level(other), path + '/@dataType', 'ids.lint.standard.type', { ...params(other), type: upType }, Array.from(new Set(by[other[0]].flatMap((x) => x.types))).join(', '));
              // Only where every property of the name has a list of values: one that takes any text takes this one too.
              for (const value of values) {
                const odd = has.filter((v) => by[v].every((x) => x.values && !x.values.some((y) => (value.test ? value.test(y) : y === value.text))));
                if (odd.length) add('IDS-L14', 'warning', path + '/value', 'ids.lint.standard.value', { ...params(odd), value: value.text, values: listed(by[odd[0]]) }, near(value, value.text, by[odd[0]].flatMap((x) => x.values || [])));
              }
            }
          }
        }
        const facets = (section, el) => {
          if (!el) return;
          const seen = {};
          for (const f of Array.from(el.children)) {
            seen[f.localName] = (seen[f.localName] || 0) + 1;
            const path = `${section}/${f.localName}[${seen[f.localName]}]`;
            if (f.localName === 'entity') entity(f, path);
            else if (f.localName === 'partOf') { const e = kid(f, 'entity'); if (e) entity(e, path + '/entity'); }
            else if (f.localName === 'attribute') attribute(f, path);
            else if (f.localName === 'property') { property(f, path); standard(f, path); }
            // IDS-L09: what the applicability filters on beside the class.
            if (section === 'applicability' && (f.localName === 'property' || f.localName === 'attribute')) {
              const what = f.localName === 'property'
                ? [valuesOf(kid(f, 'propertySet')).values[0], valuesOf(kid(f, 'baseName')).values[0]].filter(Boolean).join('.')
                : valuesOf(kid(f, 'name')).values[0] || '';
              add('IDS-L09', 'warning', path, 'ids.lint.applicability.' + f.localName, { name: what || '?' });
            }
          }
        };
        facets('applicability', app);
        facets('requirements', req);
        // IDS-L08: every pattern of the specification.
        for (const el of Array.from(spec.getElementsByTagName('*')).filter((x) => x.localName === 'pattern')) {
          const pattern = String(el.getAttribute('value') || '');
          if (!anchorsIn(pattern).length) continue;
          const stripped = pattern.replace(/^\^/, '').replace(/(^|[^\\])\$$/, '$1');
          let at = el.parentElement ? el.parentElement.parentElement : null;
          const parts = [];
          while (at && at !== spec) { parts.unshift(at.localName); at = at.parentElement; }
          add('IDS-L08', 'warning', parts.join('/'), 'ids.lint.pattern', { pattern }, stripped !== pattern && !anchorsIn(stripped).length ? stripped : null);
        }
      };
      for (let i = 0; i < specs.length; i++) { one(specs[i], i); yield; }
      const order = (f) => SEVERITIES.indexOf(f.severity);
      findings.sort((a, b) => a.nr - b.nr || order(a) - order(b));
      return { ok: !findings.some((f) => f.severity === 'error'), specifications: specs.length, tables: !!schemas, standard: { versions: Array.from(needed), tried: needed.size > 0 && Array.from(needed).every((v) => sets[v]) }, findings };
    }

    /**
     * The lint of an IDS text: the schema tables are read on first use; when they cannot be, the rules that need them are left out
     * and `tables` is false. The standard's sets are tried when they have been read this session (`standards`).
     * @param {string} text @returns {Promise<ReturnType<typeof check>>}
     */
    async function lint(text) {
      let schemas = null;
      try { schemas = await tables(); } catch (err) { D.log('ids-lint', err); }
      const xml = String(text || '').length > LONG ? await D.ensure(['import'], () => D.require('io/xml-scan')) : null;
      const it = checking(text, schemas, templates, xml && await xml.documentOf(text)); let since = performance.now(); let step = it.next();
      for (; !step.done; step = it.next()) if (performance.now() - since > SLICE_MS) { await new Promise((r) => setTimeout(r, 0)); since = performance.now(); }
      return step.value;
    }
    /** The findings counted by severity. @param {{findings: Array<{severity: string}>}} result */
    function counts(result) {
      const out = { error: 0, warning: 0, info: 0 };
      for (const f of (result && result.findings) || []) out[f.severity] = (out[f.severity] || 0) + 1;
      return out;
    }
    return { RULES, STANDARD_RULES, SEVERITIES, VERSIONS, QUANTITY_TYPES, lint, check, standards, forget, tables, under, otherName, nearest, anchorsIn, counts };
  });
})();
