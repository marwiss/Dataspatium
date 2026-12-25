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
          const side = async (s) => ({ datasetId: (await modelDataset(s.dataset)).id, types: s.types && s.types.length ? s.types : null });
          const spec = { a: await side(a.a), b: await side(a.b), mode: a.mode, tolerance: a.tolerance ?? undefined, clearance: a.clearance ?? undefined };
          const res = await D.ensure(['kontrollera'], () => D.require('analysis/clash').run(spec)); const limit = a.limit || ROWS;
          const of = (x) => ({ guid: x.guid || '', ifc_class: x.typ || '', name: x.namn || null });
          return { count: res.clashes.length, set_a: res.setA, set_b: res.setB, untried: (res.missing || 0) + (res.parted || 0), truncated: res.clashes.length > limit,
            clashes: res.clashes.slice(0, limit).map((c) => ({ a: of(c.a), b: of(c.b), kind: c.kind, depth: c.depth ?? null, distance: c.distance ?? null, point: c.point ? Array.from(c.point) : null })) };
        },
      });
    }
    return { add, idsAnswer };
  });
})();
