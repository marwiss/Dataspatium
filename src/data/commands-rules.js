// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands for a table's own rules (P-3325), as the dialog Regler has them (data/rules): listed with the app's suggestions, added,
 * taken away, tried, and the rows that break one made a table. A rule is given and told in the commands' own form, snake_case with the
 * fields its type takes (FIELDS), and kept in the form it always had, so that an older one is told the same way. Whoever may not read a
 * dataset (`closed`, data/ai-policy) is not told of the rules that name it, nor may they be tried. The posts are in data/command-register.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-rules', ['data/datasets', 'data/query'], (datasets, query) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** What each type takes, besides the type; a field with a ? may be left out, and of those with a | one is enough. @type {Record<string, string[]>} */
    const FIELDS = {
      notnull: ['column'], unique: ['columns'], range: ['column', 'min|', 'max|'], inset: ['column', 'values'], not_in: ['column', 'values'], regex: ['column', 'pattern'], format: ['column', 'format'],
      length: ['column', 'min|', 'max|'], whitespace: ['column'], parsable: ['column', 'target'], identifier: ['column', 'kind'], compare: ['column', 'operator', 'column2'], reference: ['column', 'dataset', 'ref_column'],
      completeness: ['column', 'min_share'], outliers: ['column', 'method?', 'factor?'], sql: ['expression'],
    };
    const bare = (/** @type {string} */ f) => f.replace(/[?|]$/, '');
    /** The fields that are called something else where they are kept. @type {Record<string, string>} */ const KEPT = { ref_column: 'refColumn', min_share: 'minShare' };
    const none = (/** @type {any} */ v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
    const low = (/** @type {any} */ v) => String(v || '').trim().toLocaleLowerCase('sv');

    /** What is wrong with a rule as it is given, in words that name the fields its type takes; empty when nothing is. @param {any} rule @returns {string[]} */
    function faults(rule) {
      const takes = rule && typeof rule === 'object' && Object.prototype.hasOwnProperty.call(FIELDS, rule.type) ? FIELDS[rule.type] : null; if (!takes) return [];
      const names = takes.map(bare); const list = names.join(', ');
      const odd = Object.keys(rule).filter((k) => k !== 'type' && rule[k] !== null && !names.includes(k)); if (odd.length) return [t('commands.rule.odd', { type: rule.type, odd: odd.slice(0, 5).join(', '), fields: list })];
      const either = takes.filter((f) => f.endsWith('|')); const lacks = takes.filter((f) => !/[?|]$/.test(f) && none(rule[f])).concat(either.length && either.every((f) => none(rule[bare(f)])) ? [either.map(bare).join(' / ')] : []);
      return lacks.length ? [t('commands.rule.lacks', { type: rule.type, lacks: lacks.join(', '), fields: list })] : [];
    }

    /** @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>}} own */
    function add({ define, dataset }) {
      const ruling = () => D.ensure(['recipes'], () => D.require('data/rules'));
      const idOf = (/** @type {any} */ r, /** @type {number} */ i) => String(r.id || 'rule_' + (i + 1));
      /** A kept rule as the commands tell it. @param {any} mod @param {any} r */
      function told(mod, r) {
        const out = /** @type {Record<string, any>} */ ({ type: String(r.type) });
        for (const f of (FIELDS[r.type] || []).map(bare)) { const v = r[KEPT[f] || f]; if (!none(v)) out[f] = f === 'values' ? mod.splitValues(v) : f === 'min_share' || f === 'factor' ? Number(v) : v; }
        if (r.type === 'unique' && !out.columns && r.column) out.columns = [r.column];
        return out;
      }
      /** A rule given by a command as it is kept, its columns and its dataset found. @param {any} d @param {any} rule */
      async function kept(d, rule) {
        const wrong = faults(rule); if (wrong.length) throw new Error(wrong[0]);
        const out = /** @type {Record<string, any>} */ ({ type: rule.type }); for (const f of FIELDS[rule.type].map(bare)) if (!none(rule[f])) out[KEPT[f] || f] = rule[f];
        const known = async (/** @type {any} */ of, /** @type {string[]} */ wanted) => { const names = (await datasets.columns(of.id)).map((/** @type {any} */ c) => c.name); const odd = wanted.find((n) => !names.includes(n)); if (odd !== undefined) throw new Error(D.require('data/check-answer').noColumn(odd, names, of.name)); };
        await known(d, [out.column, out.column2, ...(out.columns || [])].filter((c) => c !== undefined));
        // A value of its own on each line, so that a comma in one stays there; a semicolon or a new line would part it.
        if (out.values) { const odd = out.values.find((/** @type {any} */ v) => /[\n;]/.test(String(v))); if (odd !== undefined) throw new Error(t('commands.rule.value', { value: String(odd) })); out.values = out.values.join('\n') + (out.values.some((/** @type {any} */ v) => /,/.test(String(v))) ? '\n' : ''); }
        if (out.dataset) { const other = await dataset(out.dataset); await known(other, [out.refColumn]); out.dataset = other.id; out.datasetName = other.name; }
        // The same condition as for other SQL of an AI's: one question that reads, tried with the database locked (data/rules prepare).
        if (out.type === 'sql' && !query.reads(`select 1 where ${out.expression}`)) throw new Error(t('rules.err.reads'));
        return out;
      }
      /** Whether a rule names a dataset that the one who asks may not read. @param {((id: string) => boolean)|undefined} closed @returns {Promise<(r: any) => boolean>} */
      async function hides(closed) {
        if (!closed) return () => false;
        const all = await datasets.list('all'); const there = new Set(all.map((/** @type {any} */ d) => d.id)); const names = all.filter((/** @type {any} */ d) => closed(d.id)).flatMap((/** @type {any} */ d) => [d.name, d.shortName]).filter(Boolean).map((/** @type {string} */ n) => new RegExp('(?<![\\p{L}\\p{N}_])' + low(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}_])', 'u'));
        return (r) => (r.type === 'reference' ? closed(r.dataset) || !there.has(r.dataset) : r.type === 'sql' ? names.some((/** @type {RegExp} */ n) => n.test(low(r.expression))) : false);
      }
      /** The rules of a dataset that may be told, each with its id, and how many are held back. @param {any} d @param {any} ctx */
      async function rulesOf(d, ctx) {
        const mod = await ruling(); const hidden = await hides(ctx && ctx.closed); const all = (await mod.list(d.id)).map((/** @type {any} */ rule, /** @type {number} */ i) => ({ id: idOf(rule, i), rule })); const open = all.filter((/** @type {any} */ x) => !hidden(x.rule));
        const read = D.require('data/column-names').readerOf(await datasets.columns(d.id), d);
        return { mod, all, open, words: (/** @type {any} */ r) => mod.describe(r, read), withheld: all.length > open.length ? t('aipolicy.withheld', { n: all.length - open.length }) : null };
      }
      /** One of them by its id; one that is held back is as one that is not there. @param {any} x @param {string} id */
      function one(x, id) { const hit = x.open.find((/** @type {any} */ y) => y.id === id); if (!hit) throw new Error(t('commands.err.missing', { what: t('commands.what.rule'), ref: id })); return hit; }
      /** A rule tried before it is kept, as the dialog does: a limit that is no number, or a condition that cannot be read, is told. @param {any} mod @param {any} d @param {any} rule */
      async function tried(mod, d, rule) { const got = (await mod.run(d.id, [rule], { quiet: true })).results[0]; if (got.error) throw new Error(got.error); return got; }

      define({
        name: 'list_table_rules',
        async run(/** @type {any} */ a, /** @type {any} */ ctx = {}) {
          const d = await dataset(a.dataset); const x = await rulesOf(d, ctx); const say = (/** @type {any} */ r) => ({ text: x.words(r), rule: told(x.mod, r) });
          return { dataset: d.name, rules: x.open.map((/** @type {any} */ y) => Object.assign({ id: y.id }, say(y.rule))), suggested: a.suggested ? (await x.mod.suggest(d.id)).filter((/** @type {any} */ r) => !x.all.some((/** @type {any} */ y) => x.mod.same(y.rule, r))).map(say) : null, withheld: x.withheld };
        },
      });
      define({
        name: 'add_table_rule', faults: (/** @type {any} */ a) => faults(a.rule),
        async before(/** @type {any} */ a) { const d = await dataset(a.dataset); await tried(await ruling(), d, await kept(d, a.rule)); },
        async run(/** @type {any} */ a, /** @type {any} */ ctx = {}) {
          const d = await dataset(a.dataset); const x = await rulesOf(d, ctx); const rule = await kept(d, a.rule); await tried(x.mod, d, rule); const made = await x.mod.add(d.id, rule);
          return { dataset: d.name, id: made.id, text: x.words(made) };
        },
      });
      define({
        name: 'delete_table_rule',
        async before(/** @type {any} */ a, /** @type {any} */ ctx = {}) { one(await rulesOf(await dataset(a.dataset), ctx), a.rule); },
        async run(/** @type {any} */ a, /** @type {any} */ ctx = {}) {
          const d = await dataset(a.dataset); const x = await rulesOf(d, ctx); const hit = one(x, a.rule); await x.mod.save(d.id, x.all.filter((/** @type {any} */ y) => y !== hit).map((/** @type {any} */ y) => y.rule));
          return { dataset: d.name, deleted: { id: hit.id, text: x.words(hit.rule) }, left: x.open.length - 1 };
        },
      });
      define({
        name: 'check_table_rules',
        async run(/** @type {any} */ a, /** @type {any} */ ctx = {}) {
          const d = await dataset(a.dataset); const x = await rulesOf(d, ctx); const list = a.rules ? a.rules.map((/** @type {string} */ id) => one(x, id)) : x.open; const most = a.limit === undefined || a.limit === null ? 5 : a.limit;
          // `quiet`: nothing is written in the history, as the button Kör does.
          const got = await x.mod.run(d.id, list.map((/** @type {any} */ y) => y.rule), { quiet: true });
          return {
            dataset: d.name, rows: got.total, passed: got.summary.passed, failed: got.summary.failed,
            results: got.results.map((/** @type {any} */ r, /** @type {number} */ i) => ({ id: list[i].id, text: x.words(r.rule), ok: r.ok, failures: r.failures, share: r.share, columns: r.sampleColumns, examples: r.sample.slice(0, most).map((/** @type {any} */ row) => Array.from(row)), error: r.error || null })),
            withheld: a.rules ? null : x.withheld,
          };
        },
      });
      /** The rule whose rows are to be a table: one that some row breaks. */
      const broken = async (/** @type {any} */ a, /** @type {any} */ ctx) => { const d = await dataset(a.dataset); const x = await rulesOf(d, ctx); const { rule } = one(x, a.rule); if (!(await tried(x.mod, d, rule)).failures) throw new Error(t('commands.rule.whole', { rule: x.words(rule) })); return { d, x, rule }; };
      define({
        name: 'create_failing_rows_table',
        async before(/** @type {any} */ a, /** @type {any} */ ctx = {}) { await broken(a, ctx); },
        async run(/** @type {any} */ a, /** @type {any} */ ctx = {}) {
          const { d, x, rule } = await broken(a, ctx); const meta = await x.mod.failingRows(d.id, rule, String(a.name || '').trim() || undefined);
          return { id: meta.id, name: meta.name, rows: meta.rowCount || 0, columns: (await datasets.columns(meta.id)).map((/** @type {any} */ c) => ({ name: c.name, type: c.type })) };
        },
      });
    }
    return { add, FIELDS, faults };
  });
})();
