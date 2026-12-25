// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands that make a flow and a dashboard (P-2807, F819 a). data/commands calls `add` with its own `define` and references; the
 * posts are in data/command-register. A flow never hides an approval: the person sees every step in words before the flow is saved
 * (data/step-words `details`), and it is saved with `asks`, so that each step that changes something, sends or runs code asks when it
 * runs, as it does when it is called by itself (data/flows). A flow an AI made is saved with `ai` too: its steps never approve or sign
 * in a model, whoever runs it. It never starts by itself; the person turns that on, and it is skipped while a step has to ask.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-flows', ['data/step-words', 'data/flows', 'viz/dashboards', 'viz/charts'], (words, flows, dashboards, charts) => {
    const t = (k, p) => D.t(k, p);
    /** What a made flow is built of: the commands and what steers them. The other kinds of step are commands too, by their own names. */
    const KINDS = ['command', 'if', 'each', 'repeat', 'stop', 'ask'];
    const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

    /** @param {{define: (what: any) => any, pick: (list: any[], ref: string, what: string) => any, get: (name: string) => any, validate: (name: string, args: any) => string[], resolve: (name: string, args: any) => any}} own */
    function add({ define, pick, get, validate, resolve }) {
      /** A name another flow or dashboard has would make both impossible to run by name. */
      const free = async (list, name) => { if (!String(name).trim()) throw new Error(t('commands.err.noname')); if (list.some((x) => same(x.name, name))) throw new Error(t('commands.err.taken', { name: String(name).trim() })); };
      const argsOf = (step) => { const a = step.params && step.params.args; if (typeof a !== 'string') return a || {}; try { return JSON.parse(a || '{}'); } catch (_e) { throw new Error(t('flows.err.args')); } };

      /** The steps of a made flow, checked as far as they can be before they run. @param {string} text @returns {any[]} */
      function stepsOf(text) {
        let steps; try { steps = JSON.parse(text); } catch (_e) { throw new Error(t('flows.err.steps')); }
        const problem = flows.check(steps) || (steps.length ? '' : t('commands.err.flow.empty')); if (problem) throw new Error(problem);
        words.walk(steps, (/** @type {any} */ step, /** @type {string} */ at) => {
          if (!KINDS.includes(step.type)) throw new Error(t('commands.err.flow.kind', { step: at, type: step.type, kinds: KINDS.join(', ') }));
          if (step.type !== 'command') return;
          const args = argsOf(step); const asked = resolve(step.params.command, args);
          // What an earlier step fills in is known only when it runs, and is checked then.
          const wrong = /\{\{/.test(JSON.stringify(args)) ? [] : validate(step.params.command, args);
          if (wrong.length) throw new Error(t('commands.err.flow.args', { step: at, name: asked.name, detail: wrong.slice(0, 5).join('; ') }));
        });
        return steps;
      }
      define({
        name: 'create_flow',
        async before(a) { await free(await flows.list(), a.name); stepsOf(a.steps); },
        async run(a, ctx = {}) {
          const saved = await flows.save(Object.assign(flows.blank(a.name), { description: a.description || '', continueOnError: !!a.continue_on_error, steps: stepsOf(a.steps), asks: true, ai: !!ctx.ai }));
          let n = 0; const asks = /** @type {string[]} */ ([]);
          words.walk(saved.steps, (/** @type {any} */ step, /** @type {string} */ at) => { n++; const cmd = step.type === 'command' && get(step.params.command); if (cmd && cmd.writes) asks.push(at); });
          return { id: saved.id, name: saved.name, steps: n, asks };
        },
      });

      /** The dashboard the arguments describe, not yet saved. @param {any} a */
      async function boardOf(a) {
        if (!a.charts.length) throw new Error(t('commands.err.dashboard.empty'));
        const all = await charts.list(); const chosen = a.charts.map((/** @type {string} */ ref) => pick(all, ref, 'chart'));
        const board = Object.assign(dashboards.create(a.name), { description: a.description || '', columns: a.columns || 2, items: chosen.map((/** @type {any} */ c) => ({ chartId: c.id, span: 1 })) });
        const shared = (await dashboards.sharedColumns(board)).map((/** @type {any} */ c) => c.name);
        for (const f of a.filters || []) if (!shared.includes(f)) throw new Error(t('commands.err.dashboard.filter', { name: f, columns: shared.join(', ') || '–' }));
        board.filters = Array.from(new Set(a.filters || [])).map((column) => ({ column })); return board;
      }
      define({
        name: 'create_dashboard',
        async before(a) { await free(await dashboards.list(), a.name); await boardOf(a); },
        async run(a) { const saved = await dashboards.save(await boardOf(a)); return { id: saved.id, name: saved.name, charts: saved.items.length }; },
      });
    }
    return { add, KINDS };
  });
})();
