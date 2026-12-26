// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The checks the app and the server have by one name, with the same arguments and answer (F824 a, P-2765): a model tried against
 * an IDS, against its schema, and for clashes. The form is presets/shared-commands.json, and tools/check_ways.py compares the posts
 * in data/command-register with it. What could not be tried is an error or not_applicable, never a pass. The reasons are in English
 * whatever the app's language, as on the server; the names in them are the files' own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-shared', [], () => {
    const t = (k, p) => D.t(k, p);
    const ROWS = 200;

    /**
     * An IDS check's raw results as the answer of check_ids: a row per specification, then a row per element and requirement that fails. Pure.
     * @param {{ids: any, results: any[], schema: string}} got data/ids-check `run` with `raw` @param {number} limit
     * @param {{label: (f: any) => string, why: (why: any[]) => string}} say a facet and a failure in words
     */
    function idsAnswer({ ids, results, schema }, limit, say) {
      const label = (f) => say.label(f).replace(/:\s*$/, '');
      const python = results.find((r) => r.python !== undefined);
      if (python) throw new Error(t('ids.check.python.pattern', { p: python.python }));
      const told = []; const rows = [];
      const row = (spec, status, reason, requirement = null, who = null) => ({ specification: spec.name, requirement, status, guid: (who && who[0]) || null, ifc_class: (who && who[1]) || null, reason: reason || null });
      ids.specs.forEach((spec, i) => {
        const r = results[i]; const applies = spec.applicability.map(label).join('; ');
        if (!r.version) { told.push(row(spec, 'not_applicable', `for ${spec.versions.join(' ') || 'no IFC version'}, and the model is ${schema}`)); return; }
        if (spec.min === 0 && spec.max === 0) {
          told.push(row(spec, r.applicable ? 'fail' : 'pass', r.applicable ? `prohibited: ${applies}` : null));
          for (const who of r.found || []) rows.push(row(spec, 'fail', 'prohibited', null, who));
          return;
        }
        if (!r.applicable) { told.push(spec.min === 0 ? row(spec, 'not_applicable', null) : row(spec, 'fail', `required, but nothing in the file is this: ${applies}`)); return; }
        told.push(row(spec, r.status ? 'pass' : 'fail', null));
        spec.requirements.forEach((f, n) => { for (const [who, why] of r.results[n]) if (why) rows.push(row(spec, 'fail', say.why(why), label(f), who)); });
      });
      const count = (status) => told.filter((x) => x.status === status).length; const all = told.concat(rows);
      return { title: ids.title || null, status: count('fail') ? 'fail' : count('pass') ? 'pass' : 'not_applicable', specifications: told.length, failed: count('fail'), not_applicable: count('not_applicable'), results: all.slice(0, limit), truncated: all.length > limit };
    }

    /** The groups given when nothing is said, and the most names and characters an error about a name has. */
    const GROUPS = 200; const NAMES = 10; const MOST = 300;
    const orderOf = (x, y) => (x === y ? 0 : x === null ? 1 : y === null ? -1 : x < y ? -1 : 1);
    /**
     * The clash check's result as the answer of find_clashes, with groups when they are asked for. Pure; the server gives the same (presets/shared-clash-cases.json).
     * @param {any} res analysis/clash's @param {{limit?: number|null, group_by?: string|null, group_limit?: number|null}} a @param {Record<string, string>} names the models' names by dataset id
     */
    function clashAnswer(res, a, names) {
      const limit = a.limit || ROWS; const of = (x) => ({ guid: x.guid || null, ifc_class: x.typ || '', name: x.namn || null });
      const answer = /** @type {any} */ ({ count: res.clashes.length, set_a: res.setA, set_b: res.setB, untried: (res.missing || 0) + (res.parted || 0), truncated: !!res.truncated || res.clashes.length > limit,
        clashes: res.clashes.slice(0, limit).map((c) => ({ a: of(c.a), b: of(c.b), kind: c.kind, depth: c.depth ?? null, distance: c.distance ?? null, point: c.point ? Array.from(c.point) : null })) });
      if (!a.group_by) return answer;
      const triage = D.require('analysis/clash-triage'); const sorted = triage.triage(res, { names }); const found = new Map(); const worst = (s) => triage.SEVERITIES.indexOf(s);
      res.clashes.forEach((c, i) => {
        const s = sorted[i]; let g = found.get(s.group); if (!g) { g = { element: c[s.head], a: 0, b: 0, severity: s.severity, deepest: 0 }; found.set(s.group, g); }
        g[s.head]++; if (worst(s.severity) < worst(g.severity)) g.severity = s.severity; g.deepest = Math.max(g.deepest, c.depth || 0);
      });
      const groups = Array.from(found.values()).sort((x, y) => worst(x.severity) - worst(y.severity) || y.a + y.b - x.a - x.b || y.deepest - x.deepest || orderOf(x.element.guid || null, y.element.guid || null) || x.element.id - y.element.id);
      const most = a.group_limit || GROUPS; const place = new Map(groups.map((g, i) => [g, i < most ? i : null]));
      answer.clashes.forEach((c, i) => { c.group = place.get(found.get(sorted[i].group)); });
      return Object.assign(answer, { groups: groups.slice(0, most).map((g) => ({ element: of(g.element), side: g.b > g.a ? 'b' : 'a', count: g.a + g.b, severity: g.severity })), group_count: groups.length, groups_truncated: groups.length > most });
    }
    /** The error for a name a model does not have: some that it has, and how many more, within MOST characters. @param {string} what @param {string} name the model's @param {string[]} have */
    function unknownName(what, name, have) {
      for (let n = Math.min(NAMES, have.length); ; n--) {
        const list = have.slice(0, n).join(', ') || '–'; const more = have.length - n;
        const said = t('commands.err.among', { what, name, list: more ? t('commands.err.among.more', { list, n: more }) : list });
        if (said.length <= MOST) return said;
        if (!n) return said.slice(0, MOST - 1) + '…';
      }
    }
    /** A side's `where` as analysis/clash-sides has conditions, or null. @param {any} where @param {string} at @param {any} sides */
    function conditionsOf(where, at, sides) {
      if (!where) return null;
      const p = where.property; const value = p && p.value !== undefined ? p.value : null;
      if (p && p.missing && value !== null) throw new Error(t('commands.err.clash.missing', { at }));
      if (value === '') throw new Error(t('commands.err.clash.empty', { at }));
      return sides.clean({ storey: where.storey, system: where.system, property: p ? sides.keyOf(p.set, p.name) : '', value: p && p.missing ? sides.NONE : value === null ? '' : String(value), as: value === null ? '' : typeof value === 'string' ? 'text' : typeof value });
    }

    /**
     * The classes of a side as the model's table has them: each named with its subclasses (P-3086), and those named when the model has none.
     * A name that is no class of the model's schema, or none of its objects (IfcWallType, IfcRoot), is an error. @param {any} d the model @param {string[]} types @param {string} at
     */
    async function typesIn(d, types, at) {
      const schema = String((d.model && d.model.schema) || ''); const lint = D.require('data/ids-lint'); const wanted = new Set();
      for (const name of types) {
        const under = await lint.under(schema, name);
        if (under && !under.length) { const other = await lint.otherName(schema, name); throw new Error(t('commands.err.class', { at, name, schema }) + (other ? ' ' + t('commands.err.class.other', { other }) : '')); }
        // A type or IfcRoot has no place among the elements: nothing would ever be tried.
        if (under && !(/** @type {string[]} */ (await lint.under(schema, 'IfcObject'))).includes(String(name).trim().toUpperCase())) throw new Error(t('commands.err.class.object', { at, name, schema }));
        for (const x of under || [String(name).trim().toUpperCase()]) wanted.add(x);
      }
      const { engine } = await D.require('data/datasets').ensureOpen(d.id); const res = await engine.exec("select distinct typ from data where kategori = 'byggdel' order by typ");
      const found = (res[0] ? res[0].values : []).map((r) => String(r[0])).filter((x) => wanted.has(x.toUpperCase()));
      return found.length ? found : types;
    }

    /** @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>, modelDataset: (ref: string) => Promise<any>}} own */
    function add({ define, dataset, modelDataset }) {
      /** The bytes of a model's own file. */
      async function fileOf(ref) {
        const d = await modelDataset(ref); const file = await D.require('data/model').original(d.id);
        if (!file) throw new Error(t('model.err.nofile'));
        return file.bytes;
      }
      define({
        name: 'check_ids',
        async run(a) {
          const bytes = await fileOf(a.dataset); const d = await dataset(a.ids);
          const source = d.kind === 'ids' ? await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/ids-lint-view').originalOf(d.id)) : null;
          if (!source) throw new Error(t('commands.err.ids', { name: d.name }));
          const i18n = D.require('ui/i18n'); await i18n.loadLanguage('en');
          const check = await D.ensure(['import'], () => D.require('data/ids-check'));
          const got = await check.run(bytes, new TextDecoder().decode(source), { raw: true });
          return idsAnswer(got, a.limit || ROWS, { label: check.labelOf, why: (why) => i18n.tIn('en', 'ids.check.why.' + why[0], why[1]) });
        },
      });
      define({
        name: 'check_schema',
        async run(a) {
          const rep = await D.require('data/ifc-step').validate(await fileOf(a.dataset), { rules: !!a.express_rules });
          if (rep.schema === 'unsupported') throw new Error(t('model.validate.err.schema', { schema: rep.identifiers.join(', ') || '?' }));
          const level = (f) => (f.category === 'evaluation_error' ? 'warning' : 'error'); const limit = a.limit || ROWS;
          const warnings = rep.findings.filter((f) => level(f) === 'warning').length;
          return { errors: rep.total - warnings, warnings, truncated: rep.total > limit,
            findings: rep.findings.slice(0, limit).map((f) => ({ level: level(f), category: f.category || null, rule: f.rule || null, ifc_class: f.entity || null, id: f.id || null, guid: f.guid || null, attribute: f.attribute || null, message: String(f.message) })) };
        },
      });
      define({
        name: 'find_clashes',
        async run(a) {
          await D.ensure(['kontrollera']); const sides = D.require('analysis/clash-sides'); const only = /** @type {any} */ ({}); const names = /** @type {Record<string, string>} */ ({});
          const side = async (k) => {
            const s = a[k]; const d = await modelDataset(s.dataset); names[d.id] = d.name; only[k] = conditionsOf(s.where, `${k}.where`, sides);
            const no = only[k] ? await sides.unknown(d.id, only[k]) : null;
            if (no) throw new Error(unknownName(`${k}.where.${no.part === 'set' ? 'property.set' : no.part === 'property' ? 'property.name' : no.part} "${no.name}"`, d.name, no.have));
            return { datasetId: d.id, types: s.types && s.types.length ? await typesIn(d, s.types, `${k}.types`) : null };
          };
          const spec = { a: await side('a'), b: await side('b'), only, mode: a.mode, tolerance: a.tolerance ?? undefined, clearance: a.clearance ?? undefined };
          const answer = clashAnswer(await D.require('analysis/clash').run(spec), a, names); const empty = ['a', 'b'].filter((k) => !answer['set_' + k]);
          if (!empty.length) return answer;
          // Nothing was compared: 0 clashes would else read as a building free of them.
          const what = (k) => { const s = a[k]; return `set ${k} is empty: ${names[spec[k].datasetId]} has no ${s.types && s.types.length ? s.types.join(' or ') : 'element'} to try${s.where ? ' under the conditions in where' : ''}`; };
          return Object.assign(answer, { empty, note: `Nothing was tried, so this does not say that there are no clashes: ${empty.map(what).join('; ')}${answer.untried ? ` (${answer.untried} without a drawn shape)` : ''}.` });
        },
      });
    }
    return { add, idsAnswer, clashAnswer, conditionsOf, unknownName };
  });
})();
