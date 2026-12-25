// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The person's own naming rules for IFC models (P-240): per IFC class (or for the file) which attribute a name stands in, the form it
 * must have, and whether it must be the only one in the model or on its storey. The rules are the workspace's, so that every model of
 * a project is tried against the same ones. A form is a mask: # a digit, @ a letter, ? any character, * any text, and everything
 * else as it stands; between slashes it is a regular expression for the whole name. The names are matched in the worker of
 * analysis/regex with its time limit, so that a slow form stops itself and never the page: such a rule is said to be too slow and
 * the others are tried. Read from the tables of the model's dataset, without Python; nothing in the model changes. The rules can be
 * saved as a file and read back (`toFile`, `fromFile`), for another browser or another person.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/naming', ['data/datasets', 'platform/storage/idb', 'analysis/regex'], (datasets, idb, regex) => {
    const SETTING = 'naming.rules';
    /** The rule's class for the file's own name. */
    const FILE = 'file';
    const ATTRIBUTES = ['namn', 'tagg', 'objekttyp', 'beskrivning', 'typnamn'];
    const UNIQUE = ['', 'model', 'storey'];
    const EXAMPLES = 20;
    const MAX = 200;
    /** The most distinct names matched in one turn of the worker. */
    const CHUNK = 5000;
    const FORMAT = 'dataspatium-naming/1';

    /** A mask or an expression between slashes as the source of a regular expression for the whole text, '' when it is none. @param {string} form */
    function sourceOf(form) {
      const s = String(form || '').trim();
      if (!s) return '';
      if (s.length > 2 && s.startsWith('/') && s.endsWith('/')) { const p = '^(?:' + s.slice(1, -1) + ')$'; try { return RegExp(p, 'u') && p; } catch (_err) { return ''; } }
      return '^' + Array.from(s).map((c) => (c === '#' ? '\\d' : c === '@' ? '\\p{L}' : c === '?' ? '.' : c === '*' ? '.*' : c.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'))).join('') + '$';
    }
    /** The names of a list a form does not fit, in the worker and within its time limit. @param {string} source @param {string[]} names @returns {Promise<Set<string>>} */
    async function misfits(source, names) {
      const all = Array.from(new Set(names)); const out = new Set();
      for (let i = 0; i < all.length; i += CHUNK) { const part = all.slice(i, i + CHUNK); (await regex.run({ op: 'test', pattern: source, values: part })).forEach((ok, j) => { if (!ok) out.add(part[j]); }); }
      return out;
    }
    /** A rule as it is kept, or null when it asks for nothing or its form cannot be read. @param {any} r */
    function normalise(r) {
      const x = r && typeof r === 'object' ? r : {};
      const cls = String(x.cls || '').trim().slice(0, 80);
      const form = String(x.form || '').trim().slice(0, 200);
      const file = cls === FILE;
      const unique = !file && UNIQUE.includes(x.unique) ? x.unique : '';
      if (!cls || (form && !sourceOf(form)) || (!form && !unique)) return null;
      return { cls, attribute: file || !ATTRIBUTES.includes(x.attribute) ? ATTRIBUTES[0] : x.attribute, form, unique };
    }
    async function list() { const v = await idb.getSetting(SETTING, []); return (Array.isArray(v) ? v : []).map(normalise).filter(Boolean); }
    /** @param {any[]} rules @returns {Promise<any[]>} the rules kept, each once */
    async function save(rules) {
      const seen = new Set();
      const kept = rules.map(normalise).filter((r) => { const k = JSON.stringify(r); if (!r || seen.has(k)) return false; seen.add(k); return true; }).slice(0, MAX);
      await idb.setSetting(SETTING, kept);
      return kept;
    }

    /** IFC2X3's and IFC4's StandardCase and ElementedCase are tried as their class. @param {string} cls */
    const plain = (cls) => String(cls || '').replace(/(Standard|Elemented)Case$/, '');
    /**
     * The rules tried against elements. @param {any[]} rules @param {Array<Record<string, any>>} rows id, guid, typ, vaning and the attributes
     * @param {string} fileName
     * @returns {Promise<Array<{rule: any, tried: number, count: number, ids: number[], examples: any[], slow: boolean}>>} a finding's `why` is
     *   form, empty or double; `slow`: the form ran past the time limit, and the rule is not tried
     */
    async function check(rules, rows, fileName) {
      const found = [];
      for (const rule of rules) found.push(await one(rule, rows, fileName));
      return found;
    }
    async function one(rule, rows, fileName) {
      const source = sourceOf(rule.form);
      const out = { rule, tried: 0, count: 0, ids: /** @type {number[]} */ ([]), examples: /** @type {any[]} */ ([]), slow: false };
      const put = (r, value, why) => { out.count++; if (r) out.ids.push(r.id); if (out.examples.length < EXAMPLES) out.examples.push({ id: r ? r.id : null, guid: r ? r.guid : '', typ: r ? r.typ : '', value, why }); };
      const fitting = async (names) => { try { return await misfits(source, names); } catch (err) { if (!(err instanceof regex.RegexTimeout)) throw err; out.slow = true; return null; } };
      if (rule.cls === FILE) {
        const name = String(fileName || '').replace(/\.(ifc|ifczip|ifcxml)$/i, '');
        out.tried = name ? 1 : 0;
        const bad = name && source ? await fitting([name]) : null;
        if (bad && bad.has(name)) put(null, name, 'form');
        return out;
      }
      const first = new Map();
      const valueOf = (r) => String(r[rule.attribute] === null || r[rule.attribute] === undefined ? '' : r[rule.attribute]).trim();
      const own = rows.filter((r) => plain(r.typ) === plain(rule.cls));
      const bad = source ? await fitting(own.map(valueOf).filter(Boolean)) : new Set();
      out.tried = own.length;
      if (!bad) return out;
      for (const r of own) {
        const value = valueOf(r);
        if (!value) { if (source) put(r, '', 'empty'); continue; }
        if (bad.has(value)) put(r, value, 'form');
        if (rule.unique) { const k = (rule.unique === 'storey' ? String(r.vaning || '') : '') + '\u0000' + value.toLowerCase(); const l = first.get(k); if (l) l.push([r, value]); else first.set(k, [[r, value]]); }
      }
      const counted = new Set(out.ids);
      for (const l of first.values()) if (l.length > 1) for (const [r, value] of l) if (!counted.has(r.id)) put(r, value, 'double');
      return out;
    }

    /** The rules as a file's text. @param {any[]} rules */
    const toFile = (rules) => JSON.stringify({ format: FORMAT, rules: rules.map(normalise).filter(Boolean) }, null, 2) + '\n';
    /** The rules of such a file, those that can be read; null when it is no such file. @param {string} text @returns {any[]|null} */
    function fromFile(text) {
      let data = null;
      try { data = JSON.parse(String(text || '').replace(/^\uFEFF/, '')); } catch (_err) { return null; }
      return data && data.format === FORMAT && Array.isArray(data.rules) ? data.rules.slice(0, MAX).map(normalise).filter(Boolean) : null;
    }

    /** The classes a model has, for the rule's choice. @param {string} id @returns {Promise<string[]>} */
    async function classesOf(id) {
      const { engine } = await datasets.ensureOpen(id);
      const r = await engine.exec('select distinct typ from data order by typ');
      return Array.from(new Set((r[0] ? r[0].values : []).map((x) => plain(x[0]))));
    }
    /** The workspace's rules tried against a model dataset. @param {string} id @returns {Promise<any[]>} as `check` */
    async function run(id) {
      const handle = await datasets.ensureOpen(id);
      const names = ['id', 'guid', 'typ', 'vaning'].concat(ATTRIBUTES);
      const r = await handle.engine.exec(`select ${names.join(', ')} from data order by id`);
      const rows = (r[0] ? r[0].values : []).map((v) => Object.fromEntries(names.map((n, i) => [n, n === 'id' ? Number(v[i]) : v[i]])));
      return check(await list(), rows, (handle.meta.model && handle.meta.model.file) || '');
    }
    return { SETTING, FILE, ATTRIBUTES, UNIQUE, sourceOf, normalise, list, save, check, toFile, fromFile, classesOf, run };
  });
})();
