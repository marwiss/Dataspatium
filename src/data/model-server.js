// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Stora modeller från servern (decision OB-20.1, step 4): a model dataset made from Dataregium without its IFC file. The geometry
 * comes as the server's binary glTF (`ifc_geometry`, lod full or box) and is kept with the dataset, and the rows come from the
 * glTF's nodes (id, GlobalId, class, storey, name); older geometry without names gets them from the server's named queries
 * (`ifc_queries`, tier 3). The first time the server makes the geometry, which is waited for (P-2284). The
 * side tables of properties and quantities stay empty, and what needs the file (clash detection, the original's export) is not
 * there; the dataset says so through `model.geometry === 'server'`. Nothing is fetched before the person presses the button.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-server', ['data/datasets', 'data/dataset-files', 'data/model', 'api/families/opencde', 'engines/gltf', 'api/connectors'], (datasets, files, model, opencde, gltf, connectors) => {
    const GEOMETRY_FILE = 'geometry.glb';
    const LODS = ['full', 'box'];

    /** The queries the server gives an element's own attributes and its properties and quantities by, one GlobalId at a time. */
    const ENTITY_QUERY = 'entity'; const PROPERTIES_QUERY = 'element-properties';
    /** Every query asked here, for a stand-in that does not say which it has. */
    const ALL = ['storeys', 'elements', ENTITY_QUERY, PROPERTIES_QUERY];

    /** The server's geometry kept with a model, or null. @param {string} id @returns {Promise<{bytes: Uint8Array, name: string}|null>} */
    async function geometry(id) {
      const list = await files.list(id, 'geometry');
      if (!list.length) return null;
      const f = await files.read(id, list[0].name, 'geometry');
      return f ? { bytes: f.bytes, name: list[0].name } : null;
    }
    /** The host of a server address, for the dataset's source. */
    const hostOf = (url) => { try { return new URL(String(url)).host; } catch (_e) { return String(url || ''); } };
    /** Whether a model dataset draws the server's geometry. @param {any} meta */
    const isServer = (meta) => !!(meta && meta.kind === 'model' && meta.model && meta.model.geometry === 'server');

    /** A named query's answer as a map from a column to each row. */
    const column = (out, name) => (out && Array.isArray(out.columns) ? out.columns.indexOf(name) : -1);

    /**
     * Fetches a version's geometry and its elements from the server and makes the model dataset.
     * @param {any} connector @param {any} project {project_id, name} @param {any} entry a file of the project (documentId, versionIndex, filename, reference)
     * @param {{lod?: string, classes?: string, name?: string, onProgress?: (n: number) => void, signal?: AbortSignal, onWait?: (seconds: number) => void, mostSeconds?: number, io?: {geometry?: Function, query?: Function, names?: Function, sleep?: any}}} [options]
     *   onWait is told the seconds gone while the server makes the geometry; io replaces the server calls (tests)
     * @returns {Promise<any>} the dataset's meta
     */
    async function fetchLarge(connector, project, entry, options = {}) {
      const lod = LODS.includes(String(options.lod)) ? String(options.lod) : 'full';
      const io = Object.assign({ geometry: opencde.ifcGeometry, query: opencde.ifcQuery, names: options.io && options.io.query ? async () => ALL : opencde.ifcQueriesOffered }, options.io || {}); const signal = options.signal;
      const wait = { signal, onWait: options.onWait, mostSeconds: options.mostSeconds, sleep: io.sleep };
      const got = await opencde.whenReady(() => io.geometry(connector, entry.documentId, entry.versionIndex, { lod, classes: options.classes || '', signal }), wait);
      // What the server answers about the model, by name: in tier 2 only one element at a time, without its lists of storeys and elements.
      const offered = (await io.names(connector, entry.documentId, entry.versionIndex).catch(() => [])).map(String);
      const glb = got instanceof Uint8Array ? got : new Uint8Array(got);
      // The worker stays for the drawing that follows; viz/model-draw.clearCache stops it with the IFC engine's.
      const parsed = await gltf.meshes(glb, { onProgress: options.onProgress });
      if (!parsed.nodes.length) throw new Error(D.t('large.err.empty'));
      // The storeys by GlobalId, for the elements' storey column, and the names; what older geometry does not say is asked of the graph, where the server has one.
      const storeyName = new Map(); const storeys = []; const named = new Map();
      const here = parsed.storeys.filter((x) => x.name !== null); const says = parsed.nodes.some((x) => x.name !== null);
      for (const x of here) { storeyName.set(x.guid, x.name); storeys.push({ name: x.name, elevation: x.elevation }); }
      storeys.sort((x, y) => (x.elevation === null ? Infinity : x.elevation) - (y.elevation === null ? Infinity : y.elevation) || 0);
      const query = async (name, params) => (offered.includes(name) ? opencde.whenReady(() => io.query(connector, entry.documentId, entry.versionIndex, name, params), wait).catch(() => null) : null);
      const st = here.length ? null : await query('storeys', {});
      if (st) {
        const g = column(st, 'global_id'); const n = column(st, 'name'); const e = column(st, 'elevation');
        for (const r of st.rows || []) { storeyName.set(String(r[g]), String(r[n] || '')); storeys.push({ name: String(r[n] || ''), elevation: r[e] }); }
      }
      for (const x of parsed.nodes) if (x.name !== null) named.set(x.guid, { name: x.name });
      for (const cls of says ? [] : Array.from(new Set(parsed.nodes.map((x) => x.cls).filter(Boolean)))) {
        const out = await query('elements', { class: cls });
        if (!out) continue;
        const g = column(out, 'global_id'); const n = column(out, 'name'); const c = column(out, 'container');
        for (const r of out.rows || []) named.set(String(r[g]), { name: r[n], container: r[c] });
      }
      if (signal && signal.aborted) throw signal.reason;
      const text = (v) => (v === null || v === undefined ? '' : String(v));
      const rows = parsed.nodes.map((x) => {
        const info = named.get(x.guid) || {};
        return [x.id, x.guid, x.cls, x.cls === 'IfcSpace' ? 'rum' : 'byggdel', text(info.name), '', '', '', storeyName.get(x.storey) || text(info.container), '', '', '', '', ''];
      });
      const name = options.name || String(entry.filename || 'modell').replace(/\.[^.]+$/, '');
      const handle = await datasets.createEmpty({ name, columns: model.IFC_COLUMNS, kind: 'model', source: null, description: '' });
      try {
        const e = handle.engine;
        await e.run('create table _properties (id integer, uppsattning text, namn text, varde text, tal real, enhet text, kalla text)');
        await e.run('create table _quantities (id integer, uppsattning text, namn text, varde real, slag text, enhet text)');
        await e.run('create table _entities (id integer primary key, typ text, attribut text)');
        await datasets.appendImportRows(handle, rows);
        await e.run('create index _properties_id on _properties (id)');
        await e.run('create index _quantities_id on _quantities (id)');
        await files.put(handle, [{ name: GEOMETRY_FILE, kind: 'geometry', type: 'model/gltf-binary', bytes: glb }]);
        const counts = new Map();
        for (const x of parsed.nodes) counts.set(x.cls, (counts.get(x.cls) || 0) + 1);
        const summary = {
          schema: '', units: {}, entities: rows.length, types: Array.from(counts, ([n, count]) => ({ name: n, count })).sort((a, b) => b.count - a.count).slice(0, 400),
          storeys, elements: rows.filter((r) => r[3] === 'byggdel').length, rows: rows.length, rooms: rows.filter((r) => r[3] === 'rum').length, properties: 0,
          file: entry.filename || '', geometry: 'server', asks: [ENTITY_QUERY, PROPERTIES_QUERY].filter((x) => offered.includes(x)), lod, geometryAt: new Date().toISOString(),
        };
        handle.meta.model = summary;
        await e.run('insert or replace into _meta (key, value) values (?, ?)', ['model', JSON.stringify(summary)]);
        const meta = await datasets.finishImport(handle, {});
        const cde = { connectorId: connector.id, connectorName: connector.name, host: hostOf(connector.baseUrl), projectId: project.project_id, projectName: project.name || '', kind: 'document', reference: entry.reference, documentId: entry.documentId, versionIndex: entry.versionIndex, ifcProject: entry.ifcProject, fetchedAt: new Date().toISOString() };
        await datasets.updateMeta(meta.id, { source: { kind: 'file', fileName: entry.filename || '', cde, large: { lod } } });
        return datasets.get(meta.id);
      } catch (err) { datasets.abortImport(handle); throw err; }
    }
    /** The keys of the graph's own bookkeeping on a node, which are no IFC attributes. */
    const BOOKKEEPING = new Set(['model_id', 'step_id', 'ifc_class', 'GlobalId']);
    /** An attribute's value as text: lists joined, objects as JSON. */
    const shownValue = (v) => (Array.isArray(v) ? v.map(shownValue).join(', ') : (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v)));

    /**
     * What the server knows of one element of a model fetched from it (PLAN 25 T2, F505 a): the element's own attributes from the
     * named query `entity`, and its properties from `element-properties` where the server offers that query (else null). Only on
     * the person's asking; the model's rows have no properties, since the IFC file stays on the server. A property the query gives
     * no value of (bounded, table, reference or complex in IFC-DB's form) is `sammansatt`; `truncated` when the server cut the list.
     * Only what the server says it offers is asked for, and it is waited for while the server reads it out of the file the first time (409).
     * @param {{connectorId: string, host?: string, documentId: string, versionIndex: number}} cde the dataset's source.cde @param {string} guid
     * @param {{connector?: any, signal?: AbortSignal, onWait?: (seconds: number) => void, mostSeconds?: number, io?: {query?: Function, names?: Function, sleep?: any}}} [options] connector and io replace the source's and the server calls (tests)
     * @returns {Promise<{attributes: {name: string, value: string}[], properties: {uppsattning: string, namn: string, varde: string, kalla: string}[]|null}>}
     */
    async function readElement(cde, guid, options = {}) {
      // A GlobalId as IFC-DB checks its argument (22 characters of IFC's base64), so that both sides refuse the same (SA-315).
      if (!/^[0-9A-Za-z_$]{22}$/.test(String(guid))) throw new Error(D.t('model.server.read.guid'));
      const connector = options.connector || (await connectors.get(cde.connectorId));
      if (!connector) throw new Error(D.t('cde.err.noconnector', { host: cde.host || '' }));
      const io = Object.assign({ query: opencde.ifcQuery, names: opencde.ifcQueriesOffered }, options.io || {});
      const names = await io.names(connector, cde.documentId, cde.versionIndex);
      if (!names.includes(ENTITY_QUERY) && !names.includes(PROPERTIES_QUERY)) throw Object.assign(new Error(D.t('model.server.read.none')), { told: true });
      const query = (/** @type {string} */ name) => opencde.whenReady(() => io.query(connector, cde.documentId, cde.versionIndex, name, { global_id: guid }), { signal: options.signal, onWait: options.onWait, mostSeconds: options.mostSeconds, sleep: io.sleep });
      const entity = names.includes(ENTITY_QUERY) ? await query(ENTITY_QUERY) : null;
      const row = entity && Array.isArray(entity.rows) ? entity.rows[0] : null;
      const raw = row ? row[column(entity, 'attributes')] : null;
      const attributes = [];
      for (const [name, value] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
        if (BOOKKEEPING.has(name) || name.endsWith('__type') || value === null || value === undefined || value === '') continue;
        attributes.push({ name, value: shownValue(value) });
      }
      attributes.sort((a, b) => a.name.localeCompare(b.name));
      let properties = null; let truncated = false;
      if (names.includes(PROPERTIES_QUERY)) {
        const out = await query(PROPERTIES_QUERY);
        // IFC-DB's form (SA-368): value a list for enumerated and list values; a bounded, table, reference or complex property has
        // neither value nor type, and is shown as such rather than as empty; the rows come occurrence first, then by set.
        const p = column(out, 'pset'); const n = column(out, 'property'); const v = column(out, 'value'); const ty = column(out, 'type'); const src = column(out, 'source');
        properties = ((out && out.rows) || []).map((r) => {
          const none = r[v] === null || r[v] === undefined;
          return { uppsattning: String(r[p] || ''), namn: String(r[n] || ''), varde: none ? '' : shownValue(r[v]), kalla: src >= 0 && r[src] === 'type' ? 'typ' : '',
            sammansatt: none && (ty < 0 || r[ty] === null || r[ty] === undefined) };
        });
        if (out && out.truncated) truncated = true;
      }
      return { attributes, properties, truncated };
    }
    return { GEOMETRY_FILE, LODS, PROPERTIES_QUERY, geometry, isServer, fetchLarge, readElement };
  });
})();
