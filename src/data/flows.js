// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Flows: a saved chain of steps that runs with one click or when the app starts. Every step already exists elsewhere in
 * the app (fetching again with the recipe replayed, recipes, R and Python scripts, saved lists, charts, dashboards,
 * documents, export); a flow only binds them together and keeps a log. The files a flow produces stay in memory until
 * the user fetches them: a flow never sends anything out of the app, since everything that leaves goes through the
 * review in Dela. A flow that runs at start never asks for anything: it is skipped when it would need a consent not yet kept or
 * something not yet fetched (blockers), and every step runs with the marker `ask: false` (askOf), which refreshes, recipes,
 * code with its engines' own fetches, charts, documents and commands carry down to platform/consent, so whatever else they
 * would need is left out or fails with a ConsentError that says how to allow it. Flows are stored as settings (`flow:<id>`)
 * and travel in backups, not in bundles.
 * A step can also be one of the app's commands (data/commands), and plans can choose (decision F31 a, F33 b): a step with an id keeps
 * its answer for later steps; `if` runs `steps` or `otherwise` after a condition (data/conditions, read and never run as code);
 * `each` runs its steps for every value of a list or every row of a dataset (`dataset`, a row as an object by column) and
 * `repeat` until a condition holds, both within `max_rounds` and `max_seconds`
 * and answering `rounds` and `reason`; `stop` ends the flow; `ask` asks the person through the asker the shell gives (F34 a), and a
 * flow that asks never runs at start. A flow a command made (`asks`) asks the person before each step that changes something, sends or
 * runs code, whoever runs it. One of the person's own that somebody else starts is approved as a whole, every step in words, and asks
 * only before what goes out of the app and what could not be told beforehand (P-2807, F821 a). Cancelling is checked before every step and after every round, and a
 * pause ends at once.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/flows', ['platform/storage/idb', 'platform/consent', 'platform/storage/zip', 'platform/files', 'data/datasets', 'data/recipes', 'data/lists', 'viz/charts', 'viz/render', 'viz/batch', 'viz/dashboards', 'docgen/documents', 'docgen/generate', 'io/export', 'data/conditions'],
    (idb, consent, zip, files, datasets, recipes, lists, charts, render, batch, dashboards, documents, generate, exporter, conditions) => {
      const PREFIX = 'flow:';
      const FORMAT = 'dataspatium-flow/1';
      const HISTORY = 20;
      /** Where a run nobody watched keeps what it made (idb blobs), so that it outlives the page (IB-13). */
      const OUT_PREFIX = 'flowout:';
      const MAX_DEPTH = 8;
      const DEFAULT_ROUNDS = 100;
      const MAX_ROUNDS = 1000;
      const MAX_SECONDS = 86400;
      const MAX_LOG = 500;
      const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;
      const listeners = new Set();
      const notify = (type, payload) => { for (const fn of Array.from(listeners)) { try { fn(type, payload); } catch (err) { console.error('[flows] listener failed', err); } } };
      /** @param {(type: 'saved'|'deleted'|'start'|'step'|'end', payload: any) => void} fn */
      function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
      const uid = () => 'flow_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      /** @type {{flow: any, index: number, controller: AbortController}|null} */ let running = null;
      /** @type {Map<string, Array<{name: string, blob: Blob}>>} */ const outputs = new Map();
      const t = (key, params) => D.t(key, params);
      const need = (value, message) => { if (!value) throw new Error(message); return value; };
      async function datasetOf(id) { return need(id && (await datasets.get(id)), t('flows.err.dataset')); }
      /**
       * What a run at start passes on to everything that could fetch (drawing, code, recipes, refreshes, commands): the marker
       * `ask: false`, under which platform/consent asks nothing, so only consents already kept count and anything else fails
       * with a ConsentError whose text says how to allow it. The marker travels with the run, so a person's own action at the
       * same time still asks.
       */
      /** What goes with every step: that nothing may be asked, and that an AI runs it, and which. */
      const askOf = (ctx) => Object.assign(ctx && ctx.unattended ? { ask: false } : {}, ctx && ctx.ai ? { ai: true, who: ctx.who } : {});
      const kept = async (purpose) => (await consent.state(purpose)) === 'granted';
      const noConsent = (purpose) => t('flows.block.consent', { purpose: t('consent.purpose.' + purpose) });
      /**
       * Why code cannot run at start without asking. Python: its runtime and the wheels its start loads must be in the cache, and
       * so must the packages the code imports unless the consent for components is kept. R: packages that are not bundled must be
       * in the cache unless that consent is kept. The run itself asks for nothing either way (askOf); this only skips the flow
       * up front instead of failing it halfway.
       * @param {string} lang @param {string} code @param {string[]} [extra] packages the code needs without naming them
       * @returns {Promise<string[]>}
       */
      async function codeBlockers(lang, code, extra = []) {
        // The engines' catalogues are the group 'engines' (src/boot.js).
        if (lang === 'python') {
          await D.ensure(['engines']);
          const catalog = D.require('engines/python/catalog');
          if (!(await catalog.cachedPackages([]))) return [t('flows.block.python')];
          if (await kept('components')) return [];
          const missing = [];
          // A name the lock lacks is never fetched, so it cannot ask either.
          for (const name of new Set(catalog.referenced(String(code || '')).concat(extra))) if (catalog.has(name) && !(await catalog.cachedPackages([name]))) missing.push(name);
          return missing.length ? [t('flows.block.packages', { names: missing.join(', ') })] : [];
        }
        if (lang === 'r') {
          await D.ensure(['engines']);
          const remote = D.require('engines/r/remote-packages');
          const packages = D.require('engines/r/packages');
          await packages.load();
          const names = packages.referenced(String(code || ''));
          const missing = remote.missing(names);
          if (!missing.length || (await kept('components')) || (await remote.cached(names))) return [];
          return [t('flows.block.packages', { names: missing.join(', ') })];
        }
        return [];
      }
      /**
       * Why a saved chart cannot be drawn at start without asking: an R or Python chart needs what its code needs, and the consents
       * a plotly figure needs (a map, a picture by address) must be kept, and so must plotly.js be cached unless the consent for
       * components is kept. What a run needs beyond the saved figure is left out of the drawing, never asked for (askOf).
       * @param {any} chart @returns {Promise<string[]>}
       */
      async function chartBlockers(chart) {
        if (!chart || (chart.kind !== 'python' && chart.kind !== 'r')) return [];
        const out = await codeBlockers(chart.kind, chart[chart.kind] && chart[chart.kind].code);
        const fig = chart.kind === 'python' && chart.python && chart.python.plotly;
        if (!fig) return out;
        const plotly = D.require('viz/plotly');
        // A figure's hosts are answered per host (F103 a): each one it names must be allowed for good.
        for (const q of plotly.requests(fig)) if ((await consent.allowHosts(q.purpose, q.hosts, { ask: false })).size < new Set(q.hosts).size) out.push(noConsent(q.purpose));
        if (!(await kept('components')) && !(await D.require('platform/components').verified(plotly.SPEC))) out.push(t('flows.block.packages', { names: 'plotly.js' }));
        return out;
      }
      const IFC_OPS = { ifc_python: [], ifc_apply_table: [], ifc_changeset: ['pytest'], ifc_party: ['pytest'] };
      /**
       * Why replaying recipe steps at start would have to ask: code steps need what code needs, the steps on a model IfcOpenShell,
       * and the height steps the consent for API fetches. The replay asks for nothing either way (ctx.ask in data/recipes).
       * @param {any[]} steps recipe steps ({op, params}) @returns {Promise<string[]>}
       */
      async function recipeBlockers(steps) {
        const out = [];
        for (const s of steps || []) {
          const p = (s && s.params) || {};
          if (s.op === 'python_step') out.push(...await codeBlockers('python', p.code));
          else if (s.op === 'r_step') out.push(...await codeBlockers('r', p.code));
          else if (IFC_OPS[s.op]) out.push(...await codeBlockers('python', s.op === 'ifc_python' ? p.code : '', ['ifcopenshell'].concat(IFC_OPS[s.op])));
          else if ((s.op === 'geo_height' || s.op === 'geo_height_along') && !(await kept('api'))) out.push(noConsent('api'));
        }
        return out;
      }
      /** The saved charts a document template draws ({{diagram "…"}}) need what a chart step needs. @param {any} doc */
      async function documentBlockers(doc) {
        const names = doc ? Array.from(String(doc.body || '').matchAll(/\{\{diagram\s+"([^"]+)"/g), (m) => m[1]) : [];
        if (!names.length) return [];
        const all = await charts.list();
        const out = [];
        for (const name of new Set(names)) out.push(...await chartBlockers(all.find((c) => c.name === name)));
        return out;
      }

      /** The steps a flow can have. `fields` tells the editor what to ask for. */
      const STEPS = {
        refresh: {
          icon: 'refresh-cw',
          fields: [{ name: 'datasetId', type: 'refreshable', optional: true }],
          /**
           * Which consents the step needs when it runs without anyone at the keyboard, its replayed recipes included. The database
           * bridge and OpenCDE sources (their sign-in and their own questions) are refreshed only by hand, and a linked file only
           * while the browser still lets the app read it. The run carries `ask: false` down to all of them as well.
           */
          async blockers(p) {
            const list = p.datasetId ? [await datasets.get(p.datasetId)] : (await datasets.list()).filter((d) => d.source && (d.source.kind === 'api' || d.source.kind === 'bridge'));
            const out = [];
            const api = list.filter((d) => d && d.source && d.source.kind === 'api');
            if (api.length && !(await kept('api'))) out.push(noConsent('api'));
            if (list.some((d) => d && d.source && d.source.kind === 'bridge')) out.push(t('flows.block.bridge'));
            for (const d of list) {
              if (!d || !d.source || d.source.kind !== 'file' || !d.source.linked) continue;
              const linked = D.require('data/linked');
              const handle = await linked.handleFor(d.id);
              if (!handle || (await linked.permission(handle, false)) !== 'granted') out.push(t('flows.block.linked', { name: d.name }));
            }
            for (const d of api) {
              const connector = d.source.connectorId ? await D.require('api/connectors').get(d.source.connectorId).catch(() => null) : null;
              if (d.source.family === 'opencde' || (connector && connector.auth && connector.auth.type === 'oauth2_pkce')) { out.push(t('flows.block.cde')); break; }
            }
            for (const d of list) if (d) out.push(...await recipeBlockers(await recipes.steps(d.id)));
            return out;
          },
          async run(p, ctx) {
            // api/runner fetches; it loads with the group 'families' (src/boot.js), which the start does without.
            const runner = await D.ensure(['families'], () => D.require('api/runner'));
            if (p.datasetId) {
              const ds = await datasetOf(p.datasetId);
              const res = await runner.refreshDataset(ds.id, Object.assign({ signal: ctx.signal, fetch: ctx.fetch, ai: !!ctx.ai, who: ctx.who }, askOf(ctx)));
              return { message: t('flows.done.refresh', { name: ds.name, rows: D.require('ui/i18n').formatNumber(res.rows) }) };
            }
            const results = await runner.refreshAll(Object.assign({ signal: ctx.signal, fetch: ctx.fetch, ai: !!ctx.ai, who: ctx.who }, askOf(ctx)));
            const failed = results.filter((r) => !r.ok);
            if (failed.length) throw new Error(failed.map((f) => `${f.name}: ${f.error}`).join('; '));
            return { message: t('flows.done.refresh.all', { n: results.length }) };
          },
        },
        recipe: {
          icon: 'list-checks',
          fields: [{ name: 'from', type: 'dataset' }, { name: 'to', type: 'dataset' }],
          async blockers(p) { return p.from && (await datasets.get(p.from)) ? recipeBlockers(await recipes.steps(p.from)) : []; },
          async run(p, ctx) {
            const from = await datasetOf(p.from); const to = await datasetOf(p.to);
            const all = await recipes.steps(from.id);
            // The steps on single rows belong to the rows of the dataset they were made in.
            const steps = to.id === from.id ? all : all.filter((s) => !recipes.onOneRow(s));
            const left = all.length - steps.length;
            const changes = ctx.ai ? steps.filter((s) => s.op === 'ifc_changeset') : [];
            if (changes.length) {
              const personOnly = await D.ensure(['model-new'], () => D.require('ai/person-only'));
              if (await personOnly.check(to.id, changes.flatMap((s) => personOnly.stepsIn(s.params)))) throw new Error(t('commands.err.person'));
            }
            // A step that fails (one the tier hides among them) stops the replay, and the flow says why.
            const failed = (await recipes.replay(to.id, steps, Object.assign({ ai: !!ctx.ai, who: ctx.who }, askOf(ctx)))).find((r) => !r.ok);
            if (failed) throw new Error(failed.error);
            // The next step reads a model's file as it is now: what is read of it is kept by when it was saved.
            if (to.kind === 'model') await datasets.saveNow(to.id);
            return { message: [t('flows.done.recipe', { n: steps.length, name: to.name }), left ? t('recipe.rows.left', { n: left }) : ''].filter(Boolean).join(' ') };
          },
        },
        code: {
          icon: 'code',
          fields: [{ name: 'scriptId', type: 'script' }],
          async blockers(p) {
            const script = p.scriptId ? await idb.getScript(p.scriptId) : null;
            return script ? codeBlockers(script.language, script.code) : [];
          },
          async run(p, ctx) {
            const script = need(p.scriptId && (await idb.getScript(p.scriptId)), t('flows.err.script'));
            if (script.language !== 'r' && script.language !== 'python') throw new Error(t('flows.err.script'));
            const bridge = await D.require('data/ai-engines').of(script.language, !!ctx.ai, { code: String(script.code), who: ctx.who });
            const res = await bridge.run(script.code, Object.assign({ commands: true, ai: !!ctx.ai, who: ctx.who }, askOf(ctx)));
            const failed = res.entries.find((e) => e.kind === 'error');
            if (failed) throw new Error(failed.text);
            const made = res.entries.filter((e) => e.kind === 'dataset').map((e) => e.meta.name);
            return { message: made.length ? t('flows.done.code.datasets', { name: script.name, datasets: made.join(', ') }) : t('flows.done.code', { name: script.name }) };
          },
        },
        list: {
          icon: 'search',
          fields: [{ name: 'listId', type: 'list' }, { name: 'name', type: 'text' }],
          /** The hits become a dataset; the next run updates the same dataset, so charts on it keep working. */
          async run(p, ctx) {
            const rec = need(p.listId && (await lists.get(p.listId)), t('flows.err.list'));
            const name = String(p.name || '').trim() || rec.name;
            const made = await lists.toDataset(rec, name);
            const old = ctx.step.targetId ? await datasets.get(ctx.step.targetId) : null;
            // The approvals of a delivery plan are the person's, in a new table and in the one it goes into.
            const marks = D.require('data/delivery-marks'); if (ctx.ai && await marks.approvals(made.id) !== (old ? await marks.approvals(old.id) : '')) { await datasets.remove(made.id); throw new Error(t('commands.err.person')); }
            if (!old) { ctx.step.targetId = made.id; return { message: t('flows.done.list', { name, rows: D.require('ui/i18n').formatNumber(made.rowCount || 0) }) }; }
            const handle = await datasets.ensureOpen(made.id);
            const columns = handle.columns.map((c) => ({ name: c.name, type: c.type, label: c.label }));
            const res = await handle.engine.exec(`select ${columns.map((c) => '"' + c.name.replace(/"/g, '""') + '"').join(', ')} from data`);
            await datasets.rebuild(old.id, { columns, rows: res[0] ? res[0].values : [], source: old.source });
            await datasets.save(old.id);
            await datasets.remove(made.id);
            return { message: t('flows.done.list', { name: old.name, rows: D.require('ui/i18n').formatNumber((res[0] ? res[0].values : []).length) }) };
          },
        },
        chart: {
          icon: 'chart-column',
          fields: [{ name: 'chartId', type: 'chart' }, { name: 'format', type: 'select', options: ['png', 'svg', 'pdf'] }, { name: 'groupColumn', type: 'text', optional: true }],
          async blockers(p) { return chartBlockers(p.chartId ? await charts.get(p.chartId) : null); },
          async run(p, ctx) {
            const chart = need(p.chartId && (await charts.get(p.chartId)), t('flows.err.chart'));
            const format = p.format || 'png';
            if (p.groupColumn) {
              const out = await batch.run(chart, Object.assign({ groupColumn: p.groupColumn, formats: [format], pattern: '{diagram}-{grupp}' }, askOf(ctx)));
              return { message: t('flows.done.chart.batch', { name: chart.name, n: out.count }), files: [{ name: files.safeName(chart.name, 'zip'), blob: out.blob }], problems: out.problems };
            }
            const blob = await render.toBlob(chart, format, Object.assign({ width: 1000, scale: 2, title: chart.name }, askOf(ctx)));
            return { message: t('flows.done.file', { name: chart.name }), files: [{ name: files.safeName(chart.name, format), blob }] };
          },
        },
        dashboard: {
          icon: 'layout-grid',
          fields: [{ name: 'dashboardId', type: 'dashboard' }],
          /** The page carries a plotly figure's library: plotly.js must be cached unless the consent for components is kept. */
          async blockers(p) {
            const dash = p.dashboardId ? await dashboards.get(p.dashboardId) : null;
            if (!dash || (await kept('components'))) return [];
            const plotly = D.require('viz/plotly');
            const figures = (await dashboards.resolveCharts(dash)).some(({ chart }) => chart && chart.kind === 'python' && chart.python && chart.python.plotly);
            return figures && !(await D.require('platform/components').verified(plotly.SPEC)) ? [t('flows.block.packages', { names: 'plotly.js' })] : [];
          },
          async run(p, ctx) {
            const dash = need(p.dashboardId && (await dashboards.get(p.dashboardId)), t('flows.err.dashboard'));
            const html = await dashboards.toHtml(dash, askOf(ctx));
            return { message: t('flows.done.file', { name: dash.name }), files: [{ name: files.safeName(dash.name, 'html'), blob: new Blob([html], { type: 'text/html;charset=utf-8' }) }] };
          },
        },
        document: {
          icon: 'file-text',
          fields: [{ name: 'documentId', type: 'document' }, { name: 'datasetId', type: 'dataset' }, { name: 'format', type: 'select', options: ['docx', 'pdf', 'html', 'md', 'tex'] }, { name: 'groupColumn', type: 'text', optional: true }],
          async blockers(p) { return documentBlockers(p.documentId ? await documents.get(p.documentId) : null); },
          /** A chart the document could not draw (at start: one that would have had to ask) is said in the log too, not only in the file. */
          async run(p, ctx) {
            const doc = need(p.documentId && (await documents.get(p.documentId)), t('flows.err.document'));
            const ds = await datasetOf(p.datasetId);
            const format = p.format || 'docx';
            if (p.groupColumn) {
              const out = await generate.batch(doc, ds.id, Object.assign({ groupColumn: p.groupColumn, format }, askOf(ctx)));
              return { message: t('flows.done.chart.batch', { name: doc.name, n: out.count }), files: [{ name: files.safeName(doc.name, 'zip'), blob: out.blob }], problems: out.problems };
            }
            const out = await generate.generate(doc, ds.id, format, askOf(ctx));
            return { message: t('flows.done.file', { name: out.filename }), files: [{ name: out.filename, blob: out.blob }], problems: out.problems };
          },
        },
        export: {
          icon: 'download',
          fields: [{ name: 'datasetId', type: 'dataset' }, { name: 'format', type: 'select', options: ['csv', 'xlsx', 'ods', 'json', 'geojson', 'xml', 'sqlite', 'original'] }],
          /** A format of a kind of its own may start an engine or need a choice, so at start only the table's own are written. */
          async blockers(p) { return ownFormat(p.format) ? [t('flows.block.format', { name: t(ownFormat(p.format).key) })] : []; },
          async run(p, ctx = {}) {
            const ds = await datasetOf(p.datasetId); const file = p.format === 'original' ? exporter.originalFormat(ds) : null; if (p.format === 'original' && !file) throw new Error(t('export.err.nofiles'));
            const id = file ? file.id : p.format || 'csv'; const own = file ? null : ownFormat(id);
            if (own && ctx.unattended) throw new Error(t('flows.block.format', { name: t(own.key) }));
            const now = D.require('data/selection').get();
            const all = exporter.formatsFor(ds, { selection: !!(now && now.datasetId === ds.id && now.rowids.length) }); const fmt = all.find((f) => f.id === id);
            if (!fmt) throw new Error(t('commands.err.format', { format: id, name: ds.name, formats: all.filter((f) => !f.unavailable).map((f) => f.id).join(', ') }));
            if (fmt.unavailable) throw new Error(`${t(fmt.key)}: ${t(fmt.unavailable)}`);
            // A part of a model's sheets, or another paper and scale (io/export-choice), as a command asks for it.
            const chosen = ['sheets', 'storeys', 'paper', 'scale'].some((k) => p[k]) ? await D.ensure(['export'], () => D.require('io/export-choice').of(ds.id, id, p)) : null;
            const out = await exporter.exportDataset(ds.id, id, chosen || undefined);
            return { message: t('flows.done.file', { name: out.filename }), files: [{ name: out.filename, blob: out.blob }], problems: out.note ? [out.note] : [] };
          },
        },
        command: {
          icon: 'terminal',
          fields: [{ name: 'command', type: 'command' }, { name: 'args', type: 'json', optional: true }],
          /**
           * What the command needs at start: a command that may have to ask (the CDE's) runs only by hand, and one made from a step
           * of a flow, code, a document or an operation needs what that needs. Arguments that only earlier steps fill in cannot be
           * looked at here; the run still asks for nothing (askOf reaches the command as `unattended`).
           */
          async blockers(p) {
            const commands = D.require('data/commands');
            const cmd = commands.get(p.command);
            if (!cmd) return [];
            if (cmd.attended) return [t('flows.block.attended', { name: cmd.name })];
            try {
              const args = commands.present(commands.resolve(p.command, conditions.fill(argsOf(p.args), {})).args);
              if (cmd.step && STEPS[cmd.step.type].blockers) return await STEPS[cmd.step.type].blockers(await cmd.step.toParams(args));
              if (cmd.name === 'run_python' || cmd.name === 'run_r') return await codeBlockers(cmd.name === 'run_python' ? 'python' : 'r', args.code);
              if (cmd.name === 'apply_operation') return await recipeBlockers([{ op: args.operation, params: JSON.parse(args.params || '{}') }]);
            } catch (_err) { /* an argument that names nothing yet: the run says so, and asks for nothing */ }
            return [];
          },
          /** The person's own flow runs its commands as their own; the answers of earlier steps go into the arguments. */
          async run(p, ctx) {
            const commands = D.require('data/commands');
            const args = conditions.fill(argsOf(p.args), ctx.scope || {});
            const out = await commands.run(String(p.command || ''), args, Object.assign({ trusted: true, saved: true, signal: ctx.signal, unattended: !!(ctx && ctx.unattended), ai: !!(ctx && ctx.ai), who: ctx && ctx.who }, ctx && ctx.approve ? { trusted: false, approve: ctx.approve } : {}));
            if (!out.ok) throw Object.assign(new Error(out.error), { refused: !!out.refused });
            const made = ((out.result && out.result.files) || []).map((name) => commands.take(name)).filter(Boolean);
            return { message: D.require('data/step-words').title(String(p.command || ''), args), value: out.result, files: made, problems: (out.result && out.result.problems) || [] };
          },
        },
        if: { icon: 'git-branch', branches: ['steps', 'otherwise'], fields: [{ name: 'condition', type: 'condition' }] },
        each: { icon: 'list-ordered', branches: ['steps'], fields: [{ name: 'items', type: 'condition' }, { name: 'dataset', type: 'dataset', optional: true }, { name: 'as', type: 'text', optional: true }, { name: 'max_rounds', type: 'number', optional: true }, { name: 'max_seconds', type: 'number', optional: true }] },
        repeat: { icon: 'repeat', branches: ['steps'], fields: [{ name: 'until', type: 'condition' }, { name: 'wait_seconds', type: 'number', optional: true }, { name: 'max_rounds', type: 'number', optional: true }, { name: 'max_seconds', type: 'number', optional: true }] },
        stop: { icon: 'octagon-x', fields: [{ name: 'message', type: 'text', optional: true }] },
        ask: {
          icon: 'circle-help',
          fields: [{ name: 'question', type: 'text' }, { name: 'options', type: 'lines' }, { name: 'free', type: 'switch', optional: true }],
          /** Start never asks, so a flow with a question waits for someone to run it. */
          async blockers() { return [t('flows.block.ask')]; },
          async run(p, ctx) {
            if (!asker) throw new Error(t('flows.err.ask'));
            const scope = ctx.scope || {};
            const question = String(conditions.fill(String(p.question || ''), scope)).trim();
            // One answer per line, as "label" or "label | what it means".
            const options = String(conditions.fill(String(p.options || ''), scope)).split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 6)
              .map((line) => { const k = line.indexOf('|'); return k < 0 ? { label: line } : { label: line.slice(0, k).trim(), description: line.slice(k + 1).trim() }; });
            if (!question || (!options.length && !p.free)) throw new Error(t('flows.err.ask.empty'));
            const answer = await asker({ question, options, free: !!p.free, signal: ctx.signal });
            if (!answer) throw { halt: 'aborted' };
            return { message: t('flows.done.ask', { answer: answer.answer }), value: answer };
          },
        },
      };
      /** A format that is not a table's own, which an engine or its kind's writer makes, or null. @param {string} id */
      const ownFormat = (id) => exporter.FORMATS.find((f) => f.id === id && (f.kind || f.viaR || f.tool || f.issues)) || null;
      /** @type {((q: {question: string, options: any[], free: boolean, signal?: AbortSignal}) => Promise<any>)|null} */ let asker = null;
      /** Who answers the step ask: the shell's dialog, a test's stand-in, or nobody (the step then fails). */
      function setAsker(fn) { asker = typeof fn === 'function' ? fn : null; }
      /** @type {((cmd: any, args: any, options: any) => Promise<boolean>)|null} */ let approver = null;
      /** Who approves the steps of a flow that asks (`asks`) when the person runs it: the app's own dialog, or a test's stand-in. */
      function setApprover(fn) { approver = typeof fn === 'function' ? fn : null; }
      /** A command step's arguments: an object, or JSON text from the editor. */
      function argsOf(a) {
        if (a && typeof a === 'object') return a;
        const s = String(a || '').trim();
        if (!s) return {};
        try { const v = JSON.parse(s); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch (_e) { /* below */ }
        throw new Error(t('flows.err.args'));
      }
      const STEP_TYPES = Object.keys(STEPS);

      async function list() {
        const rows = await idb.listSettings(PREFIX);
        return rows.map((r) => r.value).sort((a, b) => String(a.name).localeCompare(String(b.name)));
      }
      async function get(id) { return idb.getSetting(PREFIX + id, null); }
      function blank(name) { return { id: null, name: name || '', description: '', onStart: false, continueOnError: false, steps: [], lastRun: null, history: [] }; }
      function cleanStep(s, depth = 0) {
        const type = STEP_TYPES.includes(s.type) ? s.type : 'export';
        const out = { type, params: Object.assign({}, s.params || {}), targetId: s.targetId || undefined };
        // An old name of a command becomes the one of today; an address and model_operations, whose answer was another, stand.
        if (type === 'command' && out.params.command && D.has('data/command-register')) { const now = D.require('data/command-register').resolve(out.params.command); if (now.old && !now.form) out.params.command = now.name; }
        if (s.id && NAME.test(String(s.id))) out.id = String(s.id);
        for (const b of STEPS[type].branches || []) out[b] = depth < MAX_DEPTH && Array.isArray(s[b]) ? s[b].map((x) => cleanStep(x || {}, depth + 1)) : [];
        return out;
      }
      /** The targets a run found while the flow was open, for the steps that stand as they did and have none. @param {any[]} mine @param {any[]} kept @returns {any[]} */
      function foundFor(mine, kept) {
        return mine.map((s, i) => {
          const k = (kept || [])[i]; if (!k || k.type !== s.type || JSON.stringify(k.params || {}) !== JSON.stringify(s.params || {})) return s;
          const out = !s.targetId && k.targetId ? Object.assign({}, s, { targetId: k.targetId }) : Object.assign({}, s);
          for (const b of STEPS[s.type].branches || []) out[b] = foundFor(s[b] || [], k[b]);
          return out;
        });
      }
      /**
       * The flow as the person has made it. The log is the runs' to write: one that ended while the flow was open for editing stands (P-2077).
       * @param {any} input @returns {Promise<any>} the stored flow
       */
      async function save(input) {
        const now = new Date().toISOString();
        let rec = {
          id: input.id || uid(), name: String(input.name || '').trim() || t('flows.untitled'), description: String(input.description || ''),
          onStart: !!input.onStart, continueOnError: !!input.continueOnError, steps: (input.steps || []).map((s) => cleanStep(s || {})),
          lastRun: input.lastRun || null, lastOutput: input.lastOutput || null, history: input.history || [], createdAt: input.createdAt || now, updatedAt: now,
        };
        rec = await idb.changeSetting(PREFIX + rec.id, null, (was) => {
          // A flow a command made goes on asking, whoever saves it (P-2807).
          for (const mark of ['asks', 'ai']) if (input[mark] || (was && was[mark])) rec[mark] = true;
          if (!was) return rec;
          const ran = !!was.lastRun && was.lastRun.endedAt !== (input.lastRun || {}).endedAt;
          return Object.assign({}, rec, was.lastRun ? { lastRun: was.lastRun, lastOutput: was.lastOutput || null, history: was.history || [] } : {}, ran ? { steps: foundFor(rec.steps, was.steps) } : {});
        });
        notify('saved', rec);
        return rec;
      }
      async function remove(id) { await idb.deleteSetting(PREFIX + id); await idb.deleteBlob(OUT_PREFIX + id); outputs.delete(id); notify('deleted', { id }); }
      /** A flow as a file: references to datasets and scripts stay ids, and no run history or secrets travel. */
      function exportJson(flow) {
        return JSON.stringify({ format: FORMAT, id: flow.id, name: flow.name, description: flow.description, onStart: false, continueOnError: !!flow.continueOnError, asks: flow.asks ? true : undefined, ai: flow.ai ? true : undefined, steps: flow.steps.map((s) => cleanStep(s || {})) }, null, 2) + '\n';
      }
      /** A flow from a file. It never starts by itself until the user says so here. */
      async function importJson(text) {
        let obj;
        try { obj = JSON.parse(String(text).replace(/^\ufeff/, '')); } catch (_e) { throw new Error(t('err.invalid.json')); }
        if (!obj || obj.format !== FORMAT || !Array.isArray(obj.steps)) throw new Error(t('flows.err.file'));
        const flow = { name: obj.name, description: obj.description, onStart: false, continueOnError: obj.continueOnError, asks: !!obj.asks, ai: !!obj.ai, steps: obj.steps };
        // A flow here with the file's id stays as it is, with its history: another one in the file is added beside it.
        const had = obj.id ? await get(String(obj.id)) : null;
        if (!had) return save(Object.assign({ id: obj.id ? String(obj.id) : undefined }, flow));
        const same = (f) => JSON.stringify([String(f.name || '').trim(), String(f.description || ''), !!f.continueOnError, !!f.asks, !!f.ai, f.steps.map((s) => cleanStep(s || {}))]);
        return same(had) === same(flow) ? had : save(flow);
      }

      /** What is wrong with a list of steps (a type the app lacks, a command it lacks, too deep), or null when it can run. */
      function check(steps, depth = 0, loose = false) {
        if (!Array.isArray(steps)) return t('flows.err.steps');
        if (depth > MAX_DEPTH) return t('flows.err.deep');
        for (const s of steps) {
          if (!s || typeof s !== 'object' || !STEP_TYPES.includes(s.type)) return t('flows.err.step.type', { type: String(s && s.type) });
          if (s.type === 'command' && !loose && !D.require('data/commands').get(s.params && s.params.command)) return t('flows.err.step.command', { name: String((s.params && s.params.command) || '') });
          for (const b of STEPS[s.type].branches || []) { const problem = check(s[b] || [], depth + 1, loose); if (problem) return problem; }
        }
        return null;
      }
      /** The flow running now, or null. */
      function current() { return running ? { id: running.flow.id, name: running.flow.name, index: running.index, total: running.flow.steps.length } : null; }
      /** Stops the running flow before its next step. */
      function cancel() { if (running) running.controller.abort(); }

      /**
       * Runs a flow's steps in order. It stops at the first error unless the flow says to go on.
       * @param {any} flow a stored flow
       * @param {{fetch?: Function, signal?: AbortSignal, unattended?: boolean, ai?: boolean, asks?: boolean|'unseen', approve?: (cmd: any, args: any) => Promise<boolean>}} [options] fetch is injectable for tests; signal stops the flow from outside, as Stoppa does;
       *   unattended (a run at start): no step asks for anything, so charts and code get only the consents already kept;
       *   who: which AI (data/ai-engines), else the flow itself;
       *   ai: an AI started it, so no step approves or signs in a model (data/commands)
       *   asks: every step that changes something, sends or runs code asks `approve` (the app's dialog when there is none) when it runs, as a flow made by a command always does;
       *   'unseen' for a run approved as a whole: only the steps that send something, and those whose arguments an earlier step fills in
       * @returns {Promise<{flowId: string, name: string, ok: boolean, aborted: boolean, startedAt: string, endedAt: string, steps: any[], files: string[]}>}
       */
      async function run(flow, options = {}) {
        if (running) throw new Error(t('flows.err.busy', { name: running.flow.name }));
        const controller = new AbortController();
        if (options.signal) { if (options.signal.aborted) controller.abort(); else options.signal.addEventListener('abort', () => controller.abort(), { once: true }); }
        const working = JSON.parse(JSON.stringify(flow));
        // The commands log a flow that runs, also one without a command among its steps (data/ai-log).
        if (D.has('data/commands')) D.require('data/commands');
        running = { flow: working, index: 0, controller };
        const result = { flowId: working.id, name: working.name, ok: true, aborted: false, startedAt: new Date().toISOString(), endedAt: '', steps: [], files: [] };
        const frame = { scope: {}, signal: controller.signal, fetch: options.fetch, result, made: [], continueOnError: !!working.continueOnError, unattended: !!options.unattended, ai: !!options.ai || !!working.ai, who: options.who || 'flow ' + working.id, approve: options.asks || working.asks ? asking(options) : null, every: options.asks === true || !!working.asks };
        const over = frame.ai ? D.require('data/ai-engines').task(frame.who) : null;
        notify('start', current());
        try {
          await runSteps(working.steps, frame, '');
        } catch (halt) {
          if (halt && halt.halt === 'aborted') { result.aborted = true; result.ok = false; }
          else if (halt && halt.halt === 'stop') result.stopped = halt.message;
          else if (!(halt && halt.halt === 'error')) { result.ok = false; logLine(frame, { type: 'flow', path: '', ok: false, ms: 0, message: String((halt && halt.message) || halt) }); }
        } finally {
          if (over) void over();
          result.endedAt = new Date().toISOString();
          running = null;
        }
        const made = frame.made;
        if (made.length) outputs.set(working.id, made); else outputs.delete(working.id);
        // A run nobody watches (at start, or scheduled without a window) keeps its files in the profile, since nobody is there to
        // fetch them before the page closes; a watched run's files are in memory and newer, so a kept copy goes.
        let kept = null;
        try {
          if (made.length && options.unattended) {
            const one = await combined(made, working.name);
            const buf = await one.blob.arrayBuffer();
            await idb.saveBlob(OUT_PREFIX + working.id, buf);
            kept = { name: one.name, type: one.blob.type || '', size: buf.byteLength, at: result.endedAt };
          } else await idb.deleteBlob(OUT_PREFIX + working.id);
        } catch (err) { console.error('[flows] keeping the output failed', err); }
        // The newest copy on disk may have been edited meanwhile: only the log and the targets of the steps are written back.
        await idb.changeSetting(PREFIX + working.id, null, (stored) => (stored ? Object.assign(stored, { lastRun: result, lastOutput: kept, history: [result].concat(stored.history || []).slice(0, HISTORY), steps: withTargets(stored.steps, working.steps) }) : undefined));
        notify('end', result);
        return result;
      }
      /** The targets the steps found (a list's dataset) written into the stored steps, branch by branch. */
      function withTargets(storedSteps, workSteps) {
        return (storedSteps || []).map((s, i) => {
          const w = (workSteps || [])[i];
          if (!w || w.type !== s.type) return s;
          const out = w.targetId ? Object.assign({}, s, { targetId: w.targetId }) : Object.assign({}, s);
          for (const b of (STEPS[s.type] && STEPS[s.type].branches) || []) out[b] = withTargets(s[b], w[b]);
          return out;
        });
      }
      /** One line in the run's log; a long run keeps the first MAX_LOG lines and counts the rest. */
      /** What a step is called: a command by what it does (G643), any other by its kind. @param {any} step */
      function nameOf(step) { const p = step.params || {}; return step.type === 'command' && p.command ? D.require('data/step-words').title(String(p.command), p.args) : t('flows.step.' + step.type); }
      function logLine(frame, line) { if (frame.result.steps.length < MAX_LOG) frame.result.steps.push(line); else frame.result.cut = (frame.result.cut || 0) + 1; }
      const sleep = (ms, signal) => new Promise((resolve) => {
        if (signal.aborted || ms <= 0) { resolve(); return; }
        const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
        const timer = setTimeout(done, ms);
        signal.addEventListener('abort', done, { once: true });
      });
      /** Who approves the steps of a run that asks; nobody does in one that nobody watches, so its changing steps are refused. */
      const asking = (options) => async (cmd, args) => { const ask = options.unattended ? null : options.approve || approver; return ask ? (await ask(cmd, args, { source: 'flow' })) === true : false; };
      /** A step that is not written as a command asks as the command that does the same. */
      async function approveStep(step, approve) {
        const like = await D.require('data/commands').stepAs(step.type, step.params || {});
        if (like && like.cmd.writes && !(await approve({ name: like.cmd.name, description: like.cmd.description }, like.args))) throw Object.assign(new Error(t('commands.err.refused', { name: like.cmd.name })), { refused: true });
      }
      /** Runs a list of steps; a halt (cancelled, stopped by the plan, an error that ends the flow) is thrown upwards. */
      async function runSteps(list, frame, path) {
        for (let i = 0; i < list.length; i++) {
          if (frame.signal.aborted) throw { halt: 'aborted' };
          const step = list[i];
          const at = path ? path + '.' + (i + 1) : String(i + 1);
          const def = STEPS[step.type];
          const p = step.params || {};
          if (!path && running) running.index = i;
          notify('step', Object.assign(current() || {}, { type: step.type, label: t('flows.step.' + step.type), path: at }));
          const t0 = performance.now();
          const ms = () => Math.round(performance.now() - t0);
          try {
            if (step.type === 'if') {
              const yes = conditions.test(String(p.condition || ''), frame.scope);
              logLine(frame, { type: 'if', path: at, ok: true, ms: 0, message: t(yes ? 'flows.done.if.then' : 'flows.done.if.else', { condition: String(p.condition || '') }) });
              await runSteps((yes ? step.steps : step.otherwise) || [], frame, at);
              continue;
            }
            if (step.type === 'each' || step.type === 'repeat') {
              const answer = await loop(step, frame, at);
              if (step.id) frame.scope[step.id] = answer;
              continue;
            }
            if (step.type === 'stop') {
              const message = String(conditions.fill(String(p.message || ''), frame.scope) || '') || t('flows.stopped.plan');
              logLine(frame, { type: 'stop', path: at, ok: true, ms: 0, message });
              throw { halt: 'stop', message };
            }
            const approve = frame.approve && (frame.every || D.require('data/step-words').asksAlone(step)) ? frame.approve : null;
            if (approve && step.type !== 'command') await approveStep(step, approve);
            const out = await def.run(p, { signal: frame.signal, fetch: frame.fetch, step, scope: frame.scope, unattended: frame.unattended, ai: frame.ai, who: frame.who, approve });
            for (const f of out.files || []) { frame.made.push(f); frame.result.files.push(f.name); }
            if (step.id) frame.scope[step.id] = out.value !== undefined ? out.value : { message: out.message || '', files: (out.files || []).map((f) => f.name) };
            logLine(frame, { type: step.type, name: nameOf(step), path: at, ok: true, ms: ms(), message: out.message || '' });
            // What the step made without (a chart a document could not draw) follows as a remark of its own, so nobody has to open the file.
            for (const problem of out.problems || []) logLine(frame, { type: step.type, name: nameOf(step), path: at, ok: true, warn: true, ms: 0, message: String(problem) });
          } catch (err) {
            if (err && err.halt) throw err;
            logLine(frame, { type: step.type, name: nameOf(step), path: at, ok: false, ms: ms(), message: D.require('data/query').words(err) });
            frame.result.ok = false;
            // A no ends the flow also when it goes on after an error: what follows was built on the step.
            if (!frame.continueOnError || (err && err.refused)) throw { halt: 'error' };
          }
        }
      }
      /** The rows of the dataset named by id or exact name, as objects by column. @param {string} ref @param {number} limit */
      async function rowsOf(ref, limit) {
        const list = await datasets.list();
        const d = list.find((x) => x.id === ref) || list.find((x) => x.name === ref);
        if (!d) throw new Error(t('flows.err.dataset.named', { name: ref }));
        const cols = (await datasets.columns(d.id)).map((c) => c.name);
        const rows = await datasets.query(d.id, { limit: Math.max(1, Math.min(MAX_ROUNDS + 1, limit)) });
        return rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
      }
      /**
       * `each` and `repeat`: rounds within the limits, the first limit reached ending the loop; cancelling is checked after
       * every round, and a pause ends at once. @returns {Promise<{rounds: number, reason: 'done'|'until'|'rounds'|'time'}>}
       */
      async function loop(step, frame, at) {
        const p = step.params || {};
        const t0 = performance.now();
        const maxRounds = Math.max(1, Math.min(MAX_ROUNDS, Math.floor(Number(p.max_rounds)) || DEFAULT_ROUNDS));
        const maxMs = Number(p.max_seconds) > 0 ? Math.min(MAX_SECONDS, Number(p.max_seconds)) * 1000 : Infinity;
        const left = () => maxMs - (performance.now() - t0);
        let items = null;
        if (step.type === 'each' && p.dataset) {
          // A dataset as the list: its rows in table order, each an object by column, one more than the rounds so that a list cut off says so.
          items = await rowsOf(String(p.dataset), maxRounds + 1);
        } else if (step.type === 'each') {
          const v = conditions.value(String(p.items || ''), frame.scope);
          // A number n gives the rounds 1 … n, as for i in range.
          items = Array.isArray(v) ? v : typeof v === 'number' ? Array.from({ length: Math.max(0, Math.min(MAX_ROUNDS, Math.floor(v))) }, (_x, i) => i + 1) : v === null ? [] : [v];
        }
        const as = NAME.test(String(p.as || '')) ? String(p.as) : 'item';
        const total = items ? Math.min(items.length, maxRounds) : maxRounds;
        const halted = (rounds) => { logLine(frame, { type: step.type, path: at, ok: false, ms: Math.round(performance.now() - t0), message: t('flows.stopped.round', { n: rounds, total }) }); return { halt: 'aborted' }; };
        let rounds = 0; let reason = 'done';
        for (;;) {
          if (items && rounds >= items.length) { reason = 'done'; break; }
          if (rounds >= maxRounds) { reason = 'rounds'; break; }
          if (left() <= 0) { reason = 'time'; break; }
          if (frame.signal.aborted) throw halted(rounds);
          if (items) { frame.scope[as] = items[rounds]; frame.scope.index = rounds; } else frame.scope.round = rounds + 1;
          rounds++;
          try { await runSteps(step.steps || [], frame, `${at}#${rounds}`); } catch (err) { if (err && err.halt === 'aborted') throw halted(rounds); throw err; }
          if (frame.signal.aborted) throw halted(rounds);
          if (step.type === 'repeat') {
            if (conditions.test(String(p.until || ''), frame.scope)) { reason = 'until'; break; }
            const wait = Math.max(0, Math.min(MAX_SECONDS, Number(p.wait_seconds) || 0)) * 1000;
            if (wait && rounds < maxRounds) await sleep(Math.min(wait, left()), frame.signal);
          }
        }
        logLine(frame, { type: step.type, path: at, ok: true, ms: Math.round(performance.now() - t0), message: t('flows.done.loop.' + reason, { n: rounds }) });
        return { rounds, reason };
      }
      /**
       * What the last run produced: one file as it is, several in a ZIP; null when there is nothing. A run nobody watched left it in
       * the profile (`lastOutput`), read from there.
       */
      async function output(flowId) {
        const made = outputs.get(flowId);
        if (made && made.length) { const flow = await get(flowId); return combined(made, flow ? flow.name : ''); }
        const flow = await get(flowId);
        if (!flow || !flow.lastOutput) return null;
        const buf = await idb.loadBlob(OUT_PREFIX + flowId);
        return buf ? { name: flow.lastOutput.name, blob: new Blob([buf], { type: flow.lastOutput.type || '' }) } : null;
      }
      /** Several files in one ZIP named after the flow; one file as it is. */
      async function combined(made, flowName) {
        if (made.length === 1) return made[0];
        const entries = {};
        for (const f of made) {
          let name = f.name; let n = 2;
          while (entries[name]) { name = f.name.replace(/(\.[^.]+)?$/, ` ${n}$1`); n++; }
          entries[name] = new Uint8Array(await f.blob.arrayBuffer());
        }
        return { name: files.safeName(flowName || 'flode', 'zip'), blob: await zip.createZip(entries, { level: 6 }) };
      }
      /** Whether the last run left files: in memory, or kept in the profile by a run nobody watched (the flow's `lastOutput`). */
      function hasOutput(flowId, flow) { return !!(outputs.get(flowId) || []).length || !!(flow && flow.lastOutput); }

      /** Why a flow cannot run without anyone at the keyboard; empty when it can. */
      async function blockers(flow) {
        const out = [];
        const walk = async (list, depth) => {
          for (const step of list || []) {
            const def = STEPS[step.type];
            if (def && def.blockers) out.push(...await def.blockers(step.params || {}));
            if (def && depth < MAX_DEPTH) for (const b of def.branches || []) await walk(step[b], depth + 1);
          }
        };
        await walk(flow.steps, 0);
        if (flow.asks) {
          const commands = D.require('data/commands'); let asks = false;
          D.require('data/step-words').walk(flow.steps, (step) => { const cmd = step.type === 'command' ? commands.get((step.params || {}).command) : commands.stepCommand(step.type); if (cmd && cmd.writes) asks = true; });
          if (asks) out.push(t('flows.block.asks'));
        }
        return Array.from(new Set(out));
      }
      let startDone = false;
      /**
       * Runs the flows marked to run at start, once per page, one at a time, as runs nobody watches (`unattended`: nothing they
       * reach asks, see askOf). A flow that would have to ask for anything is skipped instead, and so is one whose check fails;
       * the reasons are reported and kept with the flow (`lastSkip`) for Flöden.
       * @param {{force?: boolean, fetch?: Function, onSkip?: (flow: any, reasons: string[]) => void}} [options]
       */
      async function runOnStart(options = {}) {
        if (startDone && !options.force) return [];
        startDone = true;
        const results = [];
        for (const flow of (await list()).filter((f) => f.onStart)) {
          let reasons;
          try { reasons = await blockers(flow); } catch (err) { console.error('[flows] the check at start failed', err); reasons = [t('flows.block.error', { message: String((err && err.message) || err) })]; }
          if (reasons.length) {
            await idb.changeSetting(PREFIX + flow.id, null, (stored) => (stored ? Object.assign(stored, { lastSkip: { at: new Date().toISOString(), reasons } }) : undefined));
            if (options.onSkip) options.onSkip(flow, reasons);
            continue;
          }
          results.push(await run(flow, Object.assign({}, options, { unattended: true })));
        }
        return results;
      }

      return { nameOf, STEPS, STEP_TYPES, DEFAULT_ROUNDS, MAX_ROUNDS, MAX_SECONDS, setAsker, setApprover, check, list, get, blank, save, remove, exportJson, importJson, current, cancel, run, output, hasOutput, blockers, runOnStart, subscribe };
    });
})();
