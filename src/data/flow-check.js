// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A plan of many commands tried without running it (check_flow, P-2862): every step's command is looked up, its arguments are held
 * against its post, what it names is looked for, and the steps of a change to a model, a plan, a layer or a drawing are tried as their own
 * check command does. Nothing is run, changed, fetched or asked. A loop is tried on its first round and counted by its list.
 *
 * What cannot be known beforehand is said, never taken for right: `waits` for arguments that an earlier step fills in, or a dataset an
 * earlier step makes; `unsure` for what is wrong as the dataset is now but may be right after an earlier step has changed it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/flow-check', ['data/flows', 'data/conditions', 'data/datasets'], (flows, conditions, datasets) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** The arguments that name a dataset, and the ones that name a saved item, by their kind. */
    const SETS = ['dataset', 'a', 'b', 'from', 'to', 'drawing', 'logo', 'background', 'datasets']; const ITEMS = { chart: 'charts', charts: 'charts', dashboard: 'dashboards', document: 'documents', script: 'scripts', list: 'lists', flow: 'flows' };
    /** The commands that make a dataset or an item, which later steps may name. */
    const MAKES = /^(create_|copy_dataset|import_file|fetch_source|cde_fetch_file|run_|add_|replay_recipe|apply_operation)/;
    const TRIED = /^change_(model|plan|layer|drawing)$/; const LOOPS = ['each', 'repeat'];
    const words = (/** @type {any} */ err) => D.require('data/query').words(err);

    /**
     * @param {{define: (what: any) => any, item: (type: string, ref: string, what: string) => Promise<any>, dataset: (ref: string) => Promise<any>, resolve: (name: string, args: any) => any, command: (name: string) => any, hidden: (name: string) => string,
     *   laid: (name: string, args: any) => any, against: (schema: any, value: any) => string[], personsPart: (name: string, args: any) => Promise<string|null>, before: (asked: any, args: any) => Promise<any>, own: (name: string, args: any, id?: string) => Promise<any>}} own
     */
    function add(own) {
      const { define, item, dataset } = own;
      /** The names a text's {{…}} point at. @param {any} v @param {Set<string>} [out] @returns {Set<string>} */
      function refs(v, out = new Set()) {
        if (typeof v === 'string') { for (const m of v.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)) names(m[1], out); } else if (v && typeof v === 'object') Object.values(v).forEach((x) => refs(x, out));
        return out;
      }
      /** The names in an expression, without its words, texts and what stands after a dot. @param {string} text @param {Set<string>} out */
      function names(text, out) { for (const m of String(text).replace(/"[^"]*"|'[^']*'/g, ' ').matchAll(/(?<![\w.\]])([A-Za-z_][A-Za-z0-9_]*)/g)) if (!/^(and|or|not|contains|true|false|null)$/i.test(m[1])) out.add(m[1]); return out; }

      /** One command: what is wrong, how many changes it holds, and the dataset it changes. */
      async function tryOne(name, raw, state, ai, preview) {
        const asked = own.resolve(name, raw); const cmd = own.command(asked.name); const out = { command: asked.address || asked.name, writes: false, count: /** @type {number|null} */ (1), wrong: /** @type {string[]} */ ([]), waits: /** @type {string[]} */ ([]), at: '', made: /** @type {any} */ (null) };
        if (!cmd) { out.wrong.push(t('commands.err.unknown', { name: String(name) })); return out; }
        out.writes = !!cmd.writes; const hidden = own.hidden(cmd.name); if (hidden) { out.wrong.push(hidden); return out; }
        const args = own.laid(asked.name, asked.args) || {}; const open = new Set();
        for (const [k, v] of Object.entries(args)) {
          const at = refs(v); if (!at.size) continue; open.add(k);
          for (const r of at) if (state.pending.has(r)) out.waits.push(t('checkflow.waits.answer', { step: state.pending.get(r), name: k })); else if (!(r in state.scope)) out.wrong.push(t('checkflow.err.ref', { name: r, arg: k }));
        }
        // What an earlier step fills in is of a kind nobody knows yet; the rest is held against the post.
        const wrong = own.against(cmd.parameters, args).filter((w) => !Array.from(open).some((k) => w === k || w.startsWith(k + ':') || w.startsWith(k + '.') || w.startsWith(k + '[')));
        if (wrong.length) { out.wrong.push(t('commands.err.args', { name: cmd.name, detail: wrong.slice(0, 8).join('; ') })); return out; }
        for (const [k, v] of Object.entries(args)) {
          if (open.has(k) || v === null || v === undefined || v === '') continue; const kind = ITEMS[/** @type {keyof typeof ITEMS} */ (k)]; const isSet = SETS.includes(k) && typeof (cmd.parameters.properties[k] || {}).description === 'string' && /dataset|version|model/i.test(cmd.parameters.properties[k].description);
          if (!kind && !isSet) continue;
          for (const ref of Array.isArray(v) ? v : [v]) {
            const soon = state.made.get(String(ref).trim().toLocaleLowerCase('sv')); if (soon) { out.waits.push(t('checkflow.waits.made', { step: soon, name: String(ref) })); open.add(k); continue; }
            try { const hit = kind ? await item(kind, String(ref), kind.replace(/s$/, '')) : await dataset(String(ref)); if (k === 'dataset' || k === 'to') out.at = hit.id; } catch (err) { if (state.unnamed) { out.waits.push(t('checkflow.waits.perhaps', { step: state.unnamed, name: String(ref) })); open.add(k); } else out.wrong.push(words(err)); }
          }
        }
        const kind = TRIED.exec(cmd.name); const text = kind ? args.steps : null;
        if (kind && !open.has('steps')) { try { const list = JSON.parse(text); if (Array.isArray(list)) out.count = list.length; } catch (_e) { /* the check below says so */ } }
        if (out.wrong.length || open.size) return out;
        if (ai) { const persons = await own.personsPart(cmd.name, args); if (persons) { out.wrong.push(persons); return out; } }
        try {
          await own.before(asked, args);
          if (kind) {
            const check = own.command(`check_${kind[1]}_changes`); const given = { dataset: args.dataset, steps: text }; const got = await check.run(kind[1] === 'model' && preview ? Object.assign({ preview: true }, given) : given, {});
            for (const s of got.steps || []) if (s.error) out.wrong.push(t('checkflow.err.step', { n: s.step, tool: s.tool, message: String(s.error) }));
            const p = got.preview; if (p && p.error) out.waits.push(String(p.error)); else if (p) { for (const e of Array.isArray(p.errors) ? p.errors : p.errors ? [t('checkflow.err.preview', { n: p.errors })] : []) out.wrong.push(typeof e === 'string' ? e : String(e.message || JSON.stringify(e))); }
            if (p && !p.error) { const n = (/** @type {any} */ v) => (Array.isArray(v) ? v.length : Number(v) || 0); const made = { created: n(p.created), changed: n(p.changed), deleted: n(p.deleted) }; if (made.created + made.changed + made.deleted) out.made = made; }
          } else await own.own(cmd.name, args, out.at);
        } catch (err) { out.wrong.push(words(err)); }
        return out;
      }

      /** How many rounds a loop takes, with the first round's value; null when it cannot be told. */
      async function roundsOf(step, state) {
        const p = step.params || {}; const most = Math.max(1, Math.min(flows.MAX_ROUNDS, Math.floor(Number(p.max_rounds)) || flows.DEFAULT_ROUNDS));
        if (step.type === 'repeat') return { rounds: null, most, first: undefined };
        if (p.dataset) {
          const ds = await dataset(String(p.dataset)); const columns = await datasets.columns(ds.id); const row = (await datasets.query(ds.id, { limit: 1 }))[0]; const n = await datasets.count(ds.id);
          return { rounds: Math.min(n, most), most, first: row ? Object.fromEntries(columns.map((/** @type {any} */ c, /** @type {number} */ i) => [c.name, row[i]])) : undefined };
        }
        if (Array.from(names(String(p.items || ''), new Set())).some((n) => state.pending.has(n))) return { rounds: null, most, first: undefined };
        const v = conditions.value(String(p.items || ''), state.scope); const list = Array.isArray(v) ? v : typeof v === 'number' ? Array.from({ length: Math.max(0, Math.floor(v)) }, (_x, i) => i + 1) : v === null ? [] : [v];
        return { rounds: Math.min(list.length, most), most, first: list[0] };
      }

      async function walk(list, path, times, state, ai, preview, out, signal) {
        for (const [i, step] of list.entries()) {
          if (signal && signal.aborted) throw new Error(t('commands.err.cancelled'));
          const at = path ? `${path}.${i + 1}` : String(i + 1); const p = step.params || {};
          const line = { path: at, type: step.type, command: /** @type {string|null} */ (null), title: flows.nameOf(step), status: 'ok', times, count: /** @type {number|null} */ (0), writes: false, wrong: /** @type {string[]} */ ([]), waits: /** @type {string[]} */ ([]) };
          out.push(line);
          const known = (/** @type {string} */ text, /** @type {Record<string, any>} */ more = {}) => { const bad = conditions.check(text); if (bad) { line.wrong.push(bad); return; } for (const n of names(text, new Set())) if (state.pending.has(n)) line.waits.push(t('checkflow.waits.answer', { step: state.pending.get(n), name: step.type })); else if (!(n in state.scope) && !(n in more)) line.wrong.push(t('checkflow.err.ref', { name: n, arg: step.type })); };
          const settle = () => { line.status = line.wrong.length ? 'wrong' : line.waits.length ? 'waits' : 'ok'; };
          if (step.type === 'if') {
            known(String(p.condition || '')); settle();
            // Either branch may run, so what one makes is only perhaps there afterwards.
            await walk(step.steps || [], at, times, state, ai, preview, out, signal); await walk(step.otherwise || [], at, times, state, ai, preview, out, signal); continue;
          }
          if (LOOPS.includes(step.type)) {
            let got = { rounds: /** @type {number|null} */ (null), most: 0, first: /** @type {any} */ (undefined) };
            if (step.type === 'each' && !p.dataset) known(String(p.items || ''));
            if (!line.wrong.length) { try { got = await roundsOf(step, state); } catch (err) { if (p.dataset && state.made.has(String(p.dataset).trim().toLocaleLowerCase('sv'))) line.waits.push(t('checkflow.waits.made', { step: state.made.get(String(p.dataset).trim().toLocaleLowerCase('sv')), name: String(p.dataset) })); else line.wrong.push(words(err)); } }
            line.count = got.rounds; settle(); const as = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/.test(String(p.as || '')) ? String(p.as) : 'item'; const inner = Object.assign({}, state, { scope: Object.assign({}, state.scope), pending: new Map(state.pending) });
            if (step.type === 'repeat') inner.scope.round = 1; else { inner.scope.index = 0; if (got.first !== undefined) inner.scope[as] = got.first; else inner.pending.set(as, at); }
            await walk(step.steps || [], at, got.rounds === null || times === null ? null : times * got.rounds, inner, ai, preview, out, signal);
            if (step.type === 'repeat') { const text = String(p.until || ''); const bad = conditions.check(text); if (bad) line.wrong.push(bad); settle(); }
            for (const [k, v] of inner.pending) if (k !== as && !state.pending.has(k)) state.pending.set(k, v);
            if (step.id) state.pending.set(step.id, at); continue;
          }
          if (step.type === 'command') {
            let raw = p.args || {}; if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch (_e) { line.wrong.push(t('commands.err.json')); line.status = 'wrong'; continue; } }
            // The first round's values and nothing else are put in; what an earlier step answers stays open.
            const ready = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.from(refs(v)).every((r) => r in state.scope && !state.pending.has(r)) ? conditions.fill(v, state.scope) : v]));
            const got = await tryOne(String(p.command || ''), ready, state, ai, preview); line.command = got.command; line.writes = got.writes; line.count = got.count; line.wrong.push(...got.wrong); line.waits.push(...got.waits); if (got.made) Object.assign(line, { made: got.made });
            settle(); const earlier = got.at && state.touched.get(got.at);
            if (line.status === 'wrong' && earlier) { line.status = 'unsure'; line.waits.push(t('checkflow.unsure', { step: earlier })); }
            if (got.writes && got.at && !state.touched.has(got.at)) state.touched.set(got.at, at);
            if (MAKES.test(got.command)) { const name = raw.name || (raw.values && raw.values.name); if (typeof name === 'string' && !/\{\{/.test(name)) state.made.set(name.trim().toLocaleLowerCase('sv'), at); else if (/^(create_dataset|copy_dataset|import_file|fetch_source|cde_fetch_file|run_)/.test(got.command)) state.unnamed = at; }
          } else {
            line.title = flows.nameOf(step); const def = flows.STEPS[step.type]; line.writes = !/^(ask|stop)$/.test(step.type); line.count = line.writes ? 1 : 0;
            for (const f of def.fields || []) if (!f.optional && (p[f.name] === undefined || p[f.name] === '' || p[f.name] === null)) line.wrong.push(`${f.name}: ${t('commands.arg.missing')}`);
            settle();
          }
          if (step.id) state.pending.set(step.id, at);
        }
      }

      define({
        name: 'check_flow',
        async run(a, ctx = {}) {
          if (!!a.steps === !!a.flow) throw new Error(t('checkflow.err.one'));
          let steps; if (a.flow) steps = (await item('flows', a.flow, 'flow')).steps || (await flows.get((await item('flows', a.flow, 'flow')).id)).steps; else { try { steps = JSON.parse(a.steps); } catch (_e) { throw new Error(t('commands.err.json')); } }
          // What does not read as steps at all stops here; a command that does not exist is told at its place.
          const out = /** @type {any[]} */ ([]); const problem = flows.check(steps, 0, true); if (problem) throw new Error(problem);
          await walk(steps, '', 1, { scope: {}, pending: new Map(), made: new Map(), touched: new Map(), unnamed: '' }, !!ctx.ai, !!a.preview, out, ctx.signal);
          const commands = out.filter((s) => s.type === 'command'); const sum = (/** @type {any[]} */ list, /** @type {(s: any) => number|null} */ of) => list.reduce((n, s) => (n === null || of(s) === null ? null : n + /** @type {number} */ (of(s))), /** @type {number|null} */ (0)); const n = (/** @type {string} */ s) => out.filter((x) => x.status === s).length;
          return {
            ok: !n('wrong') && !n('unsure') && !n('waits'), wrong: n('wrong'), unsure: n('unsure'), waits: n('waits'),
            commands: sum(commands, (s) => s.times), changes: sum(commands.filter((s) => s.writes), (s) => (s.times === null || s.count === null ? null : s.times * s.count)), steps: out,
          };
        },
      });
    }
    return { add };
  });
})();
