// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands for the sources, new datasets and their care, the package, the lookups of modelling and the pictures of a model
 * (P-2784, B-404). data/commands calls `add` with its own `define` and references; the posts are in data/command-register. Each
 * does what the button does, through the same module: consent is asked per purpose in the fetch itself, a package goes through the
 * review before sharing, and a file stays in the app until the person fetches it. An address, a key or a sign-in is never an
 * argument: a source is added by the person in Import, and here only fetched from.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-sources', ['data/datasets', 'platform/tier'], (datasets, tier) => {
    const t = (k, p) => D.t(k, p);
    const MAX = 200;
    const NEW = {
      model: { tile: 'newmodel', keys: { schema: 'schema', project: 'project', site: 'site', building: 'building', storey: 'storey', elevation: 'elevation', site_only: 'siteOnly' } },
      plan: { tile: 'newplan', keys: { municipality_code: 'kommunkod', crs: 'crs', boundary: 'boundary', description: 'description' } },
      detailed_plan: { tile: 'newdetailplan', keys: { municipality_code: 'kommunkod', crs: 'crs', designation: 'beteckning', purpose: 'syfte' } },
      german_plan: { tile: 'newgermanplan', keys: { plan: 'kind', type: 'type', number: 'number', municipality: 'municipality', municipality_code: 'municipality_code', crs: 'crs', version: 'version', boundary_wkt: 'boundary_wkt' } },
      layer: { tile: 'newlayer', keys: { geometry: 'geometry', crs: 'crs', columns: 'columns' } },
      table: { tile: 'newtable', keys: { columns: 'columns' } },
    };
    /** Datasets made of a result, as Skapa datamängd under Analysera makes them, and what each is told with. */
    const FROM = { sql: ['dataset', 'sql'], analysis: ['dataset', 'analysis', 'arguments'] };
    const PICTURES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

    /** @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>, modelDataset: (ref: string) => Promise<any>, pick: (list: any[], ref: string, what: string) => any, keep: (files: any[]) => string[], ownArguments: (post: any, text: string) => any}} own */
    function add({ define, dataset, modelDataset, pick, keep, ownArguments }) {
      const made = (d) => ({ id: d.id, name: d.name, kind: d.kind || 'table', rows: d.rowCount || 0 });
      const jsonOf = (text) => {
        let v; try { v = JSON.parse(text || '{}'); } catch (_e) { throw new Error(t('commands.err.json')); }
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(t('commands.err.json'));
        return v;
      };

      // ---------------------------------------------------------------------------- the sources
      /** Every source a command can fetch from, as {id, name, kind, of}. The servers have their own commands (cde_list_sources). */
      async function sources() {
        const connectors = D.require('api/connectors'); const presets = D.require('presets'); const said = (p) => (p.nameKey ? t(p.nameKey) : p.name);
        const row = (kind, about) => (p) => ({ id: p.id, name: said(p), kind, description: about(p), of: p });
        const about = (p) => (p.descriptionKey ? t(p.descriptionKey) : p.description || '');
        const apis = (await connectors.list()).filter((c) => !connectors.hiddenBy({ kind: 'api', connectorId: c.id }, c) && !['opencde', 'neo4j'].includes((c.family || {}).type));
        const databases = (await D.require('api/bridge').remembered()).map((x) => ({ id: x.label, name: x.label, kind: 'database', description: '', of: x.source }));
        const models = tier.shows('kind.model') ? (presets.sampleModels || []).map(row('sample_model', about)) : [];
        return apis.map(row('api', (c) => c.description || '')).concat(databases, presets.examples.map((p) => row(p.boundary ? 'boundaries' : 'example', about)(p)), models);
      }
      const visible = (ep) => (ep.params || []).filter((p) => !p.hidden && !p.template);
      const endpointRow = (ep) => ({ id: ep.id, name: ep.name, description: ep.description || null, parameters: visible(ep).map((p) => ({ name: p.name, label: p.label || p.name, type: p.type || 'string', required: !!p.required, example: p.example === undefined ? null : p.example })) });
      define({
        name: 'list_sources',
        async run(a) {
          const all = await sources();
          await D.ensure(['families']);
          const brief = (s) => {
            const auth = s.kind === 'api' ? D.require('api/auth') : null;
            return { id: s.id, name: s.name, kind: s.kind, description: String(s.description).slice(0, 300) || null, ready: auth ? auth.hasCredentials(s.of) : s.kind === 'database' ? D.require('api/bridge').isConnected() : true };
          };
          if (a.source) {
            const s = pick(all, a.source, 'source');
            const endpoints = (s.kind === 'api' && s.of.endpoints) || [];
            return { sources: [brief(s)], more: 0, endpoints: endpoints.slice(0, MAX).map(endpointRow), endpoints_more: Math.max(0, endpoints.length - MAX) };
          }
          const words = String(a.text || '').toLocaleLowerCase('sv').split(/\s+/).filter(Boolean);
          const hits = all.filter((s) => (!a.kind || s.kind === a.kind) && words.every((w) => (s.name + ' ' + s.description).toLocaleLowerCase('sv').includes(w)));
          return { sources: hits.slice(0, MAX).map(brief), more: Math.max(0, hits.length - MAX) };
        },
      });
      /** The endpoint asked for, or the only one there is. */
      function endpointOf(connector, ref) {
        const list = connector.endpoints || [];
        if (ref) return pick(list, ref, 'endpoint');
        if (list.length === 1) return list[0];
        throw new Error(t(list.length ? 'commands.err.source.endpoint' : 'commands.err.source.browse', { name: connector.name, list: list.slice(0, 20).map((e) => e.id).join(', ') }));
      }
      define({
        name: 'fetch_source',
        async run(a, ctx = {}) {
          const s = pick(await sources(), a.source, 'source'); const values = jsonOf(a.values);
          const named = async (d) => made(a.name && a.name !== d.name ? await datasets.updateMeta(d.id, { name: String(a.name) }) : d);
          // One yes to the net question holds for this fetch, as for a press of Fetch.
          return D.require('platform/consent').during(async () => {
            if (s.kind === 'example' || s.kind === 'boundaries') return named(await D.require('io/import').runPreset(s.of));
            if (s.kind === 'sample_model') return named(await D.require('ui/import/sample-models').importModel(s.of));
            if (s.kind === 'database') {
              if (!a.endpoint) throw new Error(t('commands.err.source.table', { name: s.name }));
              return made(await D.require('api/bridge').importTable(s.of, { table: String(a.endpoint), name: a.name || undefined }));
            }
            const [runner, request] = await D.ensure(['families'], () => [D.require('api/runner'), D.require('api/request')]);
            let connector = s.of;
            // A geodata service of the catalogue comes without its layers: they are read the first time, as when its page is opened.
            if ((connector.family || {}).type === 'geodata' && !(connector.endpoints || []).length) connector = (await D.ensure(['sources'], () => D.require('api/families/geodata').refresh(connector))).connector;
            const ep = endpointOf(connector, a.endpoint);
            const unknown = Object.keys(values).filter((k) => !visible(ep).some((p) => p.name === k));
            if (unknown.length) throw new Error(t('commands.err.source.values', { names: unknown.join(', '), list: visible(ep).map((p) => p.name).join(', ') || '–' }));
            const table = await runner.fetchTable(connector, ep, values, { signal: ctx.signal, maxPages: a.max_pages || undefined });
            const d = await runner.toDataset(table, { name: a.name || request.datasetName(connector, ep, table.values, `${connector.name}: ${ep.name}`), description: '', source: runner.describeSource(connector, ep, table.values, table) });
            return Object.assign(made(d), { truncated: !!(table.meta && table.meta.truncated) });
          });
        },
      });

      // ---------------------------------------------------------------------------- new datasets and their care
      /** A schedule's last row with the totals is no element, and would be counted and joined as one: a dataset is without it. @param {any} got */
      function leaveTotal(got) {
        const said = (got.facts || []).find((/** @type {any} */ f) => f.name === 'definition'); if (!said || got.rows.length < 2) return;
        const def = JSON.parse(said.value); if (def.grandTotal && !def.headings) got.rows = got.rows.slice(0, -1);
      }
      /** A dataset of what a question or an analysis gives, with its shapes. @param {any} a the command's arguments @param {any} ctx */
      async function fromResult(a, ctx) {
        const given = jsonOf(a.values); const keys = FROM[/** @type {'sql'} */ (a.kind)]; const unknown = Object.keys(given).filter((k) => !keys.includes(k));
        if (unknown.length || keys.slice(0, 2).some((k) => !String(given[k] || '').trim())) throw new Error(unknown.length ? t('commands.err.source.values', { names: unknown.join(', '), list: keys.join(', ') }) : t('commands.err.new.from', { kind: a.kind, list: keys.slice(0, 2).join(', ') }));
        const d = await dataset(String(given.dataset));
        if (a.kind === 'sql') {
          const query = D.require('data/query'); const sql = String(given.sql).trim().replace(/;\s*$/, '');
          // Tried first where nothing can be written: a statement that would change data is refused here.
          try { await query.select(d.id, sql, { limit: 1, readOnly: true }); } catch (err) { throw query.changes(err) ? new Error(t('commands.err.readonly')) : err; }
          return made(await query.createDataset(d.id, sql, { name: a.name || t('commands.new.sql.name', { name: d.name }) }));
        }
        const answers = D.require('data/check-answer'); const e = answers.find(String(given.analysis), 'analysis'); const args = ownArguments(e, typeof given.arguments === 'string' ? given.arguments : JSON.stringify(given.arguments || {}));
        const got = await answers.tableOf(d, e.address, args, ctx); leaveTotal(got); const types = D.require('data/types').inferColumns(got.columns.map((c) => c.name), got.rows.slice(0, 2000), {}); const called = D.require('data/check-register').called(e.address, 'analysis');
        const columns = got.columns.map((c, i) => ({ name: c.name, type: c.type || types[i].type, label: c.label || c.name }));
        const at = await datasets.create({ name: a.name || t('commands.new.analysis.name', { analysis: called, name: d.name }), columns, rows: got.rows, description: [got.summary].concat(got.untried.map((u) => u.reason)).filter(Boolean).join(' '), source: { kind: 'derived', from: d.id, tool: e.address, settings: args } });
        return made(at);
      }
      define({
        name: 'create_dataset',
        async run(a, ctx = {}) {
          if (Object.prototype.hasOwnProperty.call(FROM, a.kind)) return fromResult(a, ctx);
          const spec = NEW[a.kind]; const form = D.require('ui/datasets/new-dataset');
          // What the tier or the country hides in Ny datamängd is not made here either.
          if (!form.shownItems().some((x) => x.id === spec.tile)) throw new Error(t('commands.err.new.hidden', { kind: a.kind }));
          const given = jsonOf(a.values); const unknown = Object.keys(given).filter((k) => !spec.keys[k]);
          if (unknown.length) throw new Error(t('commands.err.source.values', { names: unknown.join(', '), list: Object.keys(spec.keys).join(', ') }));
          const v = Object.assign({ name: a.name || '' }, Object.fromEntries(Object.entries(given).map(([k, x]) => [spec.keys[k], x])));
          if (Array.isArray(v.columns)) v.columns = v.columns.map((c) => (c && typeof c === 'object' ? `${c.name}: ${c.type || 'text'}` : String(c))).join('\n');
          if (v.siteOnly !== undefined && (typeof v.siteOnly !== 'boolean' || (v.siteOnly && ['building', 'storey', 'elevation'].some((k) => v[k] !== undefined && v[k] !== null)))) throw new Error(t('commands.err.new.site'));
          if (a.kind === 'model') { const ifcNew = await D.ensure(['model-new'], () => D.require('data/ifc-new')); return made((await ifcNew.create(v)).dataset); }
          if (a.kind === 'german_plan') return made(await (await D.ensure(['xplan'], () => D.require('data/xplan-new'))).create(v));
          if (a.kind === 'plan' || a.kind === 'detailed_plan') {
            const planNew = await D.ensure(['recipes'], () => D.require('data/plan-new'));
            // The municipality's own zone, as the form proposes it.
            if (!v.crs && v.kommunkod) v.crs = 'EPSG:' + (planNew.zoneOf(String(v.kommunkod)) || planNew.DEFAULT_CRS);
            return made(await (a.kind === 'plan' ? planNew.create(v) : planNew.createDetailed(v)));
          }
          const [layerNew, collect] = await D.ensure(['field'], () => [D.require('data/layer-new'), D.require('data/field-collect')]);
          if (a.kind === 'layer') {
            if (v.geometry && !layerNew.KINDS.includes(v.geometry)) throw new Error(t('commands.err.new.geometry', { list: layerNew.KINDS.join(', ') }));
            return made(await layerNew.create(v));
          }
          return made(await collect.createEmpty(String(v.name).trim() || t('newtable.default.name'), v.columns, { source: { kind: 'new', format: 'tabell', createdAt: new Date().toISOString() } }));
        },
      });
      define({
        name: 'update_dataset',
        async run(a) {
          const d = await dataset(a.dataset); const patch = {};
          for (const k of ['name', 'folder', 'tags', 'description']) if (a[k] !== undefined) patch[k] = a[k];
          if (!Object.keys(patch).length || (patch.name !== undefined && !String(patch.name).trim())) throw new Error(t('commands.err.update'));
          const now = await datasets.updateMeta(d.id, patch);
          return { id: d.id, name: now.name, folder: now.folder || '', tags: now.tags || [], description: now.description || '' };
        },
      });
      define({
        name: 'copy_dataset',
        async run(a) { const d = await dataset(a.dataset); return made(await datasets.duplicate(d.id, { name: a.name || t('commands.copy.name', { name: d.name }) })); },
      });
      define({
        name: 'delete_dataset',
        async run(a) { const d = await dataset(a.dataset); return { id: d.id, name: d.name, in_trash: (await datasets.trash([d.id])).length === 1 }; },
      });

      // ---------------------------------------------------------------------------- the package
      define({
        name: 'export_package',
        async run(a, ctx = {}) {
          const list = await datasets.list(); const chosen = a.datasets ? a.datasets.map((ref) => pick(list, ref, 'dataset')) : list;
          if (!chosen.length) throw new Error(t('datasets.empty'));
          const ids = Array.from(new Set(chosen.map((d) => d.id))); const include = { charts: true, dashboards: true, documents: true, notebooks: true, scripts: true, lists: true };
          // The same review as the button's, whoever asked: personal data is kept, replaced or taken out by the person.
          const review = await D.ensure(['share'], () => D.require('ui/share/review'));
          const reviewed = await review.review({ ui: D.require('ui/overlays'), store: { get: () => ({ datasets: list, trash: [] }) } }, ids, { include, to: { kind: 'bundle' } });
          if (ctx.signal && ctx.signal.aborted) throw new Error(t('commands.err.cancelled'));
          if (!reviewed) throw Object.assign(new Error(t('commands.err.review')), { refused: true });
          const name = String(a.name || '').trim() || t('bundle.default.name');
          const res = await D.require('data/workspace').bundle({ name, datasetIds: ids, include, author: '', message: a.message || '', transform: reviewed.transform, extras: reviewed.extras });
          return { files: keep([{ name: D.require('platform/files').safeName(name, 'dataspatium.zip'), blob: res.blob }], { reviewed: true }), datasets: res.counts.datasets };
        },
      });

      define({
        name: 'export_logbook',
        async run(a, ctx = {}) {
          const d = await modelDataset(a.dataset); const list = await datasets.list(); const ids = Array.from(new Set((a.with_datasets || []).map((ref) => pick(list, ref, 'dataset').id))).filter((id) => id !== d.id);
          const formats = a.formats && a.formats.length ? a.formats : ['docx']; const inside = formats.includes('icdd'); if (ids.length && !inside) throw new Error(t('commands.logbook.box'));
          const own = await D.ensure(['share', 'draw', 'bearbeta', 'analysera', 'issues', 'docgen', 'export'], () => D.require('ui/share/logbook')); const got = await own.read(d.id);
          const review = { ui: D.require('ui/overlays'), store: { get: () => ({ datasets: list, trash: [] }) }, services: { files: D.require('platform/files'), exporter: D.require('io/export') } };
          const res = await own.reviewed(review, d, { name: String(a.name || '').trim() || d.name, formats, raw: own.taking(got.raw, { consumption: a.consumption === true, months: a.consumption === true }), source: got.source, points: a.control_plan === false ? null : got.points, ids, withModel: a.with_model !== false });
          if (ctx.signal && ctx.signal.aborted) throw new Error(t('commands.err.cancelled'));
          if (!res) throw Object.assign(new Error(t('commands.err.review')), { refused: true });
          const L = res.logbook; const words = D.require('analysis/logbook').words;
          return { files: keep(res.files.map((/** @type {any} */ f) => ({ name: f.name, blob: f.blob })), { reviewed: true }), products: L.products.length, materials: L.materials.length, hazards: L.hazards.length, documents: L.documents.length, missing: L.missing.map(words), waiting_steps: got.waiting.length };
        },
      });

      define({
        name: 'export_logbook_calendar',
        async run(a, ctx = {}) {
          const d = await modelDataset(a.dataset); const own = await D.ensure(['share', 'draw', 'analysera'], () => D.require('analysis/logbook-calendar')); const res = await own.make({ ui: D.require('ui/overlays') }, d.id);
          if (ctx.signal && ctx.signal.aborted) throw new Error(t('commands.err.cancelled')); if (!res) throw Object.assign(new Error(t('commands.err.review')), { refused: true });
          return { files: keep([{ name: res.name, blob: res.blob }], { reviewed: true }), days: res.days, past: res.past };
        },
      });

      define({
        name: 'export_ventilation_basis',
        async run(a, ctx = {}) {
          const d = await modelDataset(a.dataset); const own = await D.ensure(['share', 'draw', 'analysera', 'kontrollera'], () => D.require('viz/ventilation-basis')); const res = await own.make({ ui: D.require('ui/overlays') }, d.id);
          if (ctx.signal && ctx.signal.aborted) throw new Error(t('commands.err.cancelled')); if (!res) throw Object.assign(new Error(t('commands.err.review')), { refused: true });
          return { files: keep([{ name: res.name, blob: res.blob }], { reviewed: true }), sheets: res.sheets, drawings: res.drawings, papers: res.papers.map((/** @type {any} */ p) => ({ paper: p.id, in_model: p.found.length > 0 })) };
        },
      });

      define({
        name: 'list_ventilation_controls',
        async run(_a, ctx = {}) {
          const own = await D.ensure(['draw', 'analysera'], () => D.require('data/ventilation-list')); const got = await own.list({ signal: ctx.signal }); if (ctx.signal && ctx.signal.aborted) throw new Error(t('commands.err.cancelled'));
          return { controls: got.rows.map((/** @type {any} */ r) => ({ dataset: r.datasetId, model: r.model, building: r.building, system: r.system, last: r.last || null, next: r.next || null, state: r.state })), unread: got.unread };
        },
      });

      // ---------------------------------------------------------------------------- the lookups of modelling, and a model's pictures
      /** One of the AI's read tools (ai/model-tools), its error as an error. */
      async function tool(id, name, args, options) {
        const tools = await D.ensure(['ai-tools'], () => D.require('ai/model-tools'));
        const out = await tools.call(id, name, args, options);
        if (out && out.error) throw new Error(String(out.error));
        return out;
      }
      define({ name: 'list_type_libraries', async run(a) { return tool((await modelDataset(a.dataset)).id, 'list_type_libraries', { library: a.library }); } });
      define({ name: 'read_section', async run(a) { return tool('', 'read_section', a); } });
      define({ name: 'search_bsdd', async run(a) { return tool('', 'search_bsdd', a); } });
      define({ name: 'cde_query_graph', async run(a) { const { dataset: ref, query, ...rest } = a; return tool((await modelDataset(ref)).id, 'server_query', Object.assign(rest, { name: query })); } });
      /** A picture drawn off screen, kept among the files commands have made. */
      async function picture(a, name, ctx) {
        const d = await modelDataset(a.dataset); const args = Object.assign({}, a); delete args.dataset;
        const { picture: p, ...said } = await tool(d.id, name, args, { images: true });
        const bytes = Uint8Array.from(atob(p.data), (c) => c.charCodeAt(0));
        const blob = new Blob([bytes], { type: p.mediaType }); const shown = await ctx.show(blob, { datasets: [d] });
        const files = keep([{ name: D.require('platform/files').safeName(d.name, PICTURES[p.mediaType] || 'png'), blob }]);
        return Object.assign({ files }, said, shown);
      }
      define({ name: 'render_view', run: (a, ctx = {}) => picture(a, 'render_view', ctx) });
      define({ name: 'render_section', run: (a, ctx = {}) => picture(a, 'plan_or_section', ctx) });
    }
    return { add, NEW_KINDS: Object.keys(NEW), SOURCE_KINDS: ['api', 'database', 'example', 'boundaries', 'sample_model'] };
  });
})();
