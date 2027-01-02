// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Runs an endpoint: builds the request, applies credentials and rate limits, walks through the pages,
 * parses every response and merges the rows into one table. Also turns tables into datasets, appends
 * or replaces rows of existing datasets and re-fetches a dataset from the source stored in its metadata.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/runner', ['api/connectors', 'api/request', 'api/auth', 'api/http', 'api/parsers', 'api/pagination', 'api/secrets', 'api/families/pxweb', 'api/families/socialstyrelsen', 'api/families/statbank', 'api/families/fhi', 'data/types', 'data/datasets', 'io/import', 'platform/tier'],
    (connectors, request, auth, http, parsers, pagination, secrets, pxweb, socialstyrelsen, statbank, fhi, types, datasets, importer, tier) => {
      const families = { pxweb, socialstyrelsen, statbank, fhi };

      /** Union of columns by name; rows padded with null. */
      function mergeTables(acc, table) {
        if (!acc.columns.length) { acc.columns = table.columns.slice(); acc.rows = table.rows.slice(); acc.types = Object.assign({}, table.types || {}); return acc; }
        const index = new Map(acc.columns.map((c, i) => [c, i]));
        for (const c of table.columns) if (!index.has(c)) { index.set(c, acc.columns.length); acc.columns.push(c); }
        const width = acc.columns.length;
        for (let i = 0; i < acc.rows.length; i++) if (acc.rows[i].length < width) acc.rows[i] = acc.rows[i].concat(new Array(width - acc.rows[i].length).fill(null));
        const map = table.columns.map((c) => index.get(c));
        for (const r of table.rows) { const out = new Array(width).fill(null); for (let j = 0; j < map.length; j++) out[map[j]] = r[j]; acc.rows.push(out); }
        Object.assign(acc.types, table.types || {});
        return acc;
      }

      /** Whether two addresses are on one server: the same host and port, and never from https to http. */
      function sameServer(first, url) {
        const a = new URL(first); const b = new URL(url);
        return a.protocol === b.protocol ? a.host === b.host : a.protocol === 'http:' && b.protocol === 'https:' && a.hostname === b.hostname;
      }
      /**
       * Fetch all pages of an endpoint into one table.
       * @param {any} connector @param {any} endpoint @param {Record<string, any>} params
       * @param {{maxPages?: number, firstPageOnly?: boolean, signal?: AbortSignal, onProgress?: (info: {pages: number, rows: number, url: string}) => void, onRequest?: (request: {url: string, status: number, ms: number, rows: number}) => void, ask?: boolean, validators?: {etag?: string|null, lastModified?: string|null}|null}} [options]
       *   `ask: false` (a flow at start): nothing is asked, only a consent already kept lets the requests go out; `validators` (a
       *   watch): the first page is asked with If-None-Match or If-Modified-Since, and a 304 gives `{notModified: true}` without rows.
       *   An answer in one page carries its own in `meta.validators`.
       */
      async function fetchTable(connector, endpoint, params = {}, options = {}) {
        const spec = endpoint.response || { format: 'json' };
        const pag = endpoint.pagination || { type: 'none' };
        const maxPages = options.firstPageOnly ? 1 : (options.maxPages || pag.maxPages || 100);
        const values = request.normalizeParams(endpoint, params);
        let req = request.build(connector, endpoint, values);
        const runtimeOptions = req.options;
        const state = pagination.start(pag, req, (extra) => request.build(connector, endpoint, Object.assign({}, values, extra)));
        const acc = { columns: [], rows: [], types: {}, meta: {} };
        const requests = [];
        const server = req.url;
        let pages = 0; let truncated = false; let firstData = null; let lastMeta = null; let signedInAgain = false; let firstValidators = null;
        while (req) {
          // The answer says where the next page is: the key goes with it only to the server it belongs to.
          const authed = sameServer(server, req.url) ? await auth.apply(connector, req, { signal: options.signal, ask: options.ask }) : Object.assign({}, req);
          // A watch asks the first page with what the server said last time (IB-12): 304 means nothing has changed.
          const conditional = pages === 0 && options.validators ? conditionalHeaders(options.validators) : null;
          if (conditional) authed.headers = Object.assign({}, authed.headers || {}, conditional);
          // A page that may be asked for again smaller is not repeated at the same size first (pagination.shrink).
          const shrinkable = pagination.canShrink(pag, state);
          const res = await http.request(Object.assign({}, authed, { responseType: spec.format === 'shapefile' ? 'arraybuffer' : undefined, rateKey: connector.id, rateLimit: connector.rateLimit, cors: connector.cors, perHost: !!connector.perHost, signal: options.signal, ask: options.ask, notModifiedOk: !!conditional }, shrinkable ? { retries: 0 } : {}));
          if (conditional && res.status === 304) return { columns: [], rows: [], types: {}, notModified: true, meta: { pages: 1, requests: [{ url: secrets.mask(req.url, connector.id), status: 304, ms: Math.round(res.ms), rows: 0 }], validators: Object.assign({}, options.validators, validatorsOf(res)) }, values };
          if (pages === 0) firstValidators = validatorsOf(res);
          if (!res.ok && res.status >= 500 && shrinkable) { req = pagination.shrink(pag, state, req); continue; }
          // A signed-in token the server no longer takes (it restarted with a new secret) is fetched again, once.
          if (res.status === 401 && connector.auth && connector.auth.type === 'jwt' && !signedInAgain) { signedInAgain = true; auth.clearToken(connector.id); continue; }
          pages++;
          if (!res.ok && res.buffer) res.text = new TextDecoder().decode(res.buffer);
          if (!res.ok) throw http.httpError(res, connector.name);
          const parsed = await parsers.parse(res.buffer || res.text, spec, { options: runtimeOptions });
          if (firstData === null) firstData = parsed.data;
          lastMeta = parsed.meta;
          mergeTables(acc, parsed);
          requests.push({ url: secrets.mask(req.url, connector.id), status: res.status, ms: Math.round(res.ms), rows: parsed.rows.length });
          if (options.onRequest) options.onRequest(requests[requests.length - 1]);
          if (options.onProgress) options.onProgress({ pages, rows: acc.rows.length, url: secrets.mask(req.url, connector.id) });
          const nextReq = pagination.next(pag, state, { request: req, response: res, data: parsed.data, table: parsed });
          if (nextReq && pages >= maxPages) { truncated = true; break; }
          req = nextReq;
        }
        // Only a whole answer in one page can be asked for again conditionally: a later page may change while the first stays.
        const validators = pages === 1 && !truncated && firstValidators ? firstValidators : null;
        return { columns: acc.columns, rows: acc.rows, types: acc.types, meta: Object.assign({}, lastMeta || {}, { pages, requests, truncated, firstData, validators }), values };
      }
      /** The answer's ETag and Last-Modified, or null without either (a server that does not expose ETag across origins gives only the date). */
      function validatorsOf(res) {
        const get = (k) => (res.headers && res.headers.get ? res.headers.get(k) : null) || null;
        const etag = get('ETag'); const lastModified = get('Last-Modified');
        return etag || lastModified ? { etag, lastModified } : null;
      }
      /** If-None-Match from the ETag, else If-Modified-Since from the date; null without either. */
      function conditionalHeaders(v) {
        if (v.etag) return { 'If-None-Match': String(v.etag) };
        if (v.lastModified) return { 'If-Modified-Since': String(v.lastModified) };
        return null;
      }

      /**
       * Create a dataset from a table. Column types are inferred (point decimals), with explicit type
       * hints from the parser (codes stay text) taking precedence.
       */
      async function toDataset(table, options = {}) {
        const decimal = options.decimal || 'point';
        const typed = typedTable(table, decimal); const { columns, rows } = typed;
        return importer.withNotes(await datasets.create({ name: options.name || D.t('api.fetched.name'), description: options.description || '', columns, rows, source: options.source || { kind: 'api' }, importOptions: { decimal } }), importer.notesOf([Object.assign({}, typed, { lost: [] })]));
      }
      /** Columns with inferred types and typed rows of an API table; type hints from the parser win, and times keep the zones a column has (`zones`). */
      function typedTable(table, decimal = 'point', zones = {}) {
        const cleaned = types.cleanColumnNames(table.columns);
        const inferred = types.inferColumns(cleaned, table.rows, { decimal, sample: 2000 });
        const specs = inferred.map((c, i) => {
          const hint = table.types && table.types[table.columns[i]];
          return Object.assign({ include: true, label: table.columns[i] }, c, { name: cleaned[i], type: hint || c.type, asked: !!hint, decimal, zone: zones[cleaned[i]] });
        });
        return importer.materialize({ columns: table.columns, rows: table.rows }, specs, { decimal });
      }

      // What hides a source, and the listeners told after an update, live in api/connectors, so that the start has them without
      // the families (src/boot.js, the group 'families').
      const { hiddenBy, hidden, onFetched } = connectors;

      /**
       * Update an API dataset with one click: fetch it again, rebuild its table from the new rows and replay
       * its recipe, so that cleaned, renamed and computed columns come back. Name, metadata, rules and log are
       * kept. Nothing changes when the fetch or a recipe step fails.
       * @param {string} id
       * @param {{fetch?: (source: any) => Promise<any>, signal?: AbortSignal, ask?: boolean, ai?: boolean, who?: string}} [options] fetch is injectable for tests; `ai`, `who`: an AI asks, so that the recipe's code runs as its (data/recipes);
       *   `ask: false` (a flow at start): the fetch and the replayed recipe ask for nothing
       * @returns {Promise<{rows: number, steps: number}>}
       */
      async function refreshDataset(id, options = {}) {
        const meta = await datasets.get(id);
        const source = meta && meta.source;
        if (!source || (source.kind !== 'api' && source.kind !== 'bridge' && !(source.kind === 'file' && source.linked))) throw new Error(D.t(source && source.cde && source.cde.documentId ? 'api.err.server' : 'api.err.nosource'));
        // What the tier hides is not fetched: the source's service, or a step of the recipe (platform/tier).
        const hid = await hidden(source);
        if (hid) tier.guard(hid.entry, hid.options);
        const recipes = D.require('data/recipes');
        const ops = D.require('data/operations');
        const steps = await recipes.steps(id);
        const above = steps.find((s) => !tier.shows('op:' + s.op));
        if (above) tier.guard('op:' + above.op);
        // Steps with a secret (the salt of a pseudonymisation) cannot be replayed without it.
        const secret = steps.find((s) => ((ops.get(s.op) || {}).params || []).some((p) => p.secret && s.params && s.params[p.name] === '***'));
        if (secret) throw new Error(D.t('api.refresh.secret', { step: secret.description }));
        const table = await (options.fetch || refetch)(source, Object.assign({}, options, { datasetId: id }));
        const { columns, rows } = typedTable(table, (meta.importOptions && meta.importOptions.decimal) || 'point', (meta.importOptions && meta.importOptions.zones) || {});
        const fresh = { columns, rows, source: Object.assign({}, source, { fetchedAt: new Date().toISOString(), rows: rows.length }, table.file ? { size: table.file.size, lastModified: table.file.lastModified ? new Date(table.file.lastModified).toISOString() : null } : {}) };
        // With a recipe the new table is made ready in a copy, so that nobody meets it before its last step (P-2624); a step that names the dataset itself means the copy.
        // An AI's goes that way too: the approvals of a delivery plan are to be what they were (data/delivery-marks).
        const marks = options.ai ? D.require('data/delivery-marks') : null; const approved = marks ? await marks.approvals(id) : '';
        if (!steps.length && !marks) await datasets.rebuild(id, fresh);
        else await datasets.aside(id, async (copyId) => {
          await datasets.rebuild(copyId, fresh); let done = 0;
          try {
            for (const step of steps) { await recipes.apply(copyId, step.op, JSON.parse(JSON.stringify(step.params || {}).replaceAll(id, copyId)), { noUndo: true, noLog: true, ask: options.ask, ai: options.ai || recipes.byAi(step), who: options.who }); done++; }
          } catch (err) { throw new Error(D.t('api.refresh.replay.failed', { step: steps[done].description, message: (err && err.message) || String(err) })); }
          if (marks && await marks.approvals(copyId) !== approved) throw new Error(D.t('commands.err.person'));
        });
        const handle = await datasets.ensureOpen(id);
        await datasets.appendLog(handle, 'refresh', { source: { kind: source.kind, connectorName: source.connectorName || source.label || source.fileName, endpointName: source.endpointName }, rows: handle.meta.rowCount, steps: steps.length });
        await datasets.save(id);
        await connectors.fetched(id, table);
        return { rows: handle.meta.rowCount, steps: steps.length };
      }

      /** Append to or replace the rows of an existing dataset. */
      async function intoDataset(id, table, options = {}) {
        return datasets.appendRows(id, { columns: table.columns, rows: table.rows }, { mode: options.mode || 'append', dedupeKeys: options.dedupeKeys, source: options.source, decimal: options.decimal || 'point' });
      }

      /** Source descriptor stored in dataset metadata for later re-fetching. */
      function describeSource(connector, endpoint, values, result) {
        const terms = connectors.termsOf(connector, endpoint, values);
        return {
          kind: 'api', connectorId: connector.id, connectorName: connector.name, publisher: connector.publisher || null,
          endpointId: endpoint.id, endpointName: endpoint.name, params: values,
          url: result && result.meta && result.meta.requests && result.meta.requests[0] ? result.meta.requests[0].url : null,
          pages: result && result.meta ? result.meta.pages : null, rows: result ? result.rows.length : null,
          truncated: !!(result && result.meta && result.meta.truncated), fetchedAt: new Date().toISOString(),
          license: terms.license ? terms.license.name : null, ...(terms.attribution ? { attribution: terms.attribution } : {}),
        };
      }

      /** Re-run the fetch recorded in a dataset's source. Returns a table. */
      /**
       * Fetch every API-sourced dataset again, in turn, replacing its rows (a saved fetch job run by hand).
       * @param {{fetch?: (source: any) => Promise<any>, mode?: string, signal?: AbortSignal, onProgress?: Function, ask?: boolean, ai?: boolean, who?: string}} [options] fetch is injectable for tests
       * @returns {Promise<Array<{id: string, name: string, ok: boolean, rows?: number, error?: string}>>}
       */
      async function refreshAll(options = {}) {
        // The sources the tier hides are left out, as the lists of saved fetches leave them out.
        const list = [];
        for (const d of await datasets.list()) if (d.source && (d.source.kind === 'api' || d.source.kind === 'bridge') && !(await hidden(d.source))) list.push(d);
        const results = [];
        for (const ds of list) {
          if (options.signal && options.signal.aborted) break;
          try {
            const res = await refreshDataset(ds.id, options);
            results.push({ id: ds.id, name: ds.name, ok: true, rows: res.rows, steps: res.steps });
          } catch (err) { results.push({ id: ds.id, name: ds.name, ok: false, error: (err && err.message) || String(err) }); }
          if (options.onProgress) options.onProgress({ done: results.length, total: list.length, name: ds.name });
        }
        return results;
      }

      async function refetch(source, options = {}) {
        // Datasets from the local database bridge are fetched again by api/bridge (same table or SQL, secrets from the session).
        if (source && source.kind === 'bridge') return D.require('api/bridge').refetch(source, options);
        // A linked file (File System Access) is parsed again by data/linked with the dataset's import options.
        if (source && source.kind === 'file' && source.linked) return D.require('data/linked').refetch(source, options);
        if (!source || source.kind !== 'api') throw new Error(D.t('api.err.nosource'));
        const connector = await connectors.get(source.connectorId);
        if (!connector) throw new Error(D.t('api.err.connector.gone', { name: source.connectorName || source.connectorId }));
        // A source the tier hides is never contacted, whoever asks (an update, a watch, a flow, a command).
        const hid = hiddenBy(source, connector);
        if (hid) tier.guard(hid.entry, hid.options);
        if (source.family) {
          // The OpenCDE family is a group of its own (src/boot.js, 'cde'): a CDE's dataset loads it here.
          const fam = source.family === 'opencde' ? await D.ensure(['cde'], () => D.require('api/families/opencde')) : families[source.family];
          if (!fam) throw new Error(D.t('api.err.family', { family: source.family }));
          return fam.refetch(connector, source, options);
        }
        const endpoint = (connector.endpoints || []).find((e) => e.id === source.endpointId);
        if (!endpoint) throw new Error(D.t('api.err.endpoint.gone', { endpoint: source.endpointId, name: connector.name }));
        return fetchTable(connector, endpoint, source.params || {}, options);
      }

      /**
       * Options for a parameter with `optionsFrom`: runs the referenced endpoint (all pages) and maps
       * value/label paths. Cached per connector, endpoint and dependent values.
       */
      const optionCache = new Map();
      async function optionsFor(connector, param, values = {}) {
        const spec = param.optionsFrom;
        const endpoint = (connector.endpoints || []).find((e) => e.id === spec.endpoint);
        if (!endpoint) return [];
        const dep = {};
        for (const [k, tpl] of Object.entries(spec.params || {})) dep[k] = request.substitute(tpl, values, null);
        const key = JSON.stringify([connector.id, spec.endpoint, dep]);
        if (optionCache.has(key)) return optionCache.get(key);
        const table = await fetchTable(connector, endpoint, dep, { maxPages: 20 });
        const vi = table.columns.indexOf(spec.value); const li = spec.label ? table.columns.indexOf(spec.label) : -1;
        const list = vi < 0 ? [] : table.rows.map((r) => ({ value: String(r[vi]), label: li >= 0 && r[li] !== null && r[li] !== undefined ? `${r[li]} (${r[vi]})` : String(r[vi]) }));
        optionCache.set(key, list);
        return list;
      }

      return { fetchTable, toDataset, typedTable, intoDataset, describeSource, refetch, refreshDataset, refreshAll, hiddenBy, hidden, onFetched, optionsFor, mergeTables, families };
    });
})();
