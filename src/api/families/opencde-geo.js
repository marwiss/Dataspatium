// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A CDE project's geodata (Dataregium's geodata module, `extensions.geo` in its capabilities; SA-200, SA-206, SA-226): the layers as a
 * geodata source of their own (OGC API Features on `extensions.geo.url` with the project filled in), which signs in through the
 * OpenCDE source (`auth.via`), so the token goes only to the CDE's own server and never into an address; a comparison of two versions
 * of a layer; and, on a server without the OpenCDE module (`extensions.geo.files`), the files' own way in: an upload with its
 * SHA-256 in `Content-Digest` and an `Idempotency-Key`, its reading followed in the list of files until it is done or failed, a new
 * version of a file, and a removal with `If-Match`. Only paths are taken from the capabilities, never whole addresses.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/families/opencde-geo', ['api/families/opencde', 'api/families/geodata', 'api/families/databases', 'api/connectors', 'api/runner', 'api/http', 'api/request'], (opencde, geodata, databases, connectors, runner, http, { cleanAddress: trimUrl }) => {
    const t = (k, p) => D.t(k, p);
    const encode = encodeURIComponent;
    const GEO = '/geo/1.0/projects/{project_id}/';
    /** The types a file may have, by its ending (Dataregium's opencde/geo/files.py). */
    const TYPES = { gpkg: 'application/geopackage+sqlite3', geojson: 'application/geo+json' };
    const SQLITE = 'SQLite format 3\u0000';

    /** `extensions.geo` when the server has the geodata module on, else null. @param {any} caps */
    const geoOf = (caps) => (opencde.hasExtension(caps, 'geo') ? caps.extensions.geo : null);
    /** Whether the files come in through the module's own way in (`files: true`, or `files.enabled`). @param {any} caps */
    function takesFiles(caps) {
      const f = (geoOf(caps) || {}).files;
      return f === true || !!(f && typeof f === 'object' && f.enabled === true);
    }
    /** The largest file the way in takes, or the server's upload limit; 0 when neither is said. @param {any} caps */
    function maxFileBytes(caps) {
      const f = (geoOf(caps) || {}).files;
      return (f && typeof f === 'object' && Number(f.max_size_in_bytes)) || Number(caps && caps.limits && caps.limits.max_upload_bytes) || 0;
    }
    /** A path from the capabilities with the project filled in; a whole address or none gives the usual path. */
    function path(raw, fallback, projectId) {
      const p = typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//') ? raw : fallback;
      return p.split('{project_id}').join(encode(String(projectId))).replace(/\/+$/, '');
    }
    /** The project's geodata on the CDE: `extensions.geo.url` on the source's own address. @param {any} cde @param {any} caps @param {string} projectId */
    const geoUrl = (cde, caps, projectId) => trimUrl(cde.baseUrl) + path((geoOf(caps) || {}).url, GEO, projectId);
    /**
     * The projects the user is a member of, from `extensions.geo.projects_url` (Dataregium's GET /geo/1.0/projects, F222 a there): each
     * with its id, name, role, number of layers and when a reading last finished; null when the server does not offer the list.
     * Only a path on the source's own address is asked, with the source's sign-in; nothing else is read from the answer.
     * @param {any} cde @param {any} caps @returns {Promise<{user: {id: string, name: string}|null, projects: {project_id: string, name: string, role: string, layers: number, lastImportAt: string|null}[]}|null>}
     */
    async function projects(cde, caps) {
      const raw = (geoOf(caps) || {}).projects_url;
      if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) return null;
      let out;
      try { out = await opencde.api(cde, trimUrl(cde.baseUrl) + raw.replace(/\/+$/, '')); } catch (err) { throw explain(err, caps); }
      const list = out && Array.isArray(out.projects) ? out.projects : [];
      const user = out && out.user && typeof out.user === 'object' ? { id: String(out.user.id || ''), name: String(out.user.name || '') } : null;
      return {
        user,
        projects: list.filter((p) => p && typeof p.project_id === 'string' && p.project_id).map((p) => ({
          project_id: p.project_id, name: String(p.name || p.project_id), role: String(p.role || ''),
          layers: Number.isInteger(p.layers) && p.layers >= 0 ? p.layers : 0,
          lastImportAt: typeof p.last_import_at === 'string' && p.last_import_at ? p.last_import_at : null,
        })),
      };
    }
    /** Where the project's files come in. @param {any} cde @param {any} caps @param {string} projectId */
    function filesUrl(cde, caps, projectId) {
      const f = (geoOf(caps) || {}).files;
      return trimUrl(cde.baseUrl) + path(f && typeof f === 'object' ? f.url : null, GEO + 'files', projectId);
    }

    /**
     * The project's geodata as a geodata source of its own: OGC API Features on the CDE with the project filled in, signed in through
     * the OpenCDE source. One already made for the project is read again and opened instead.
     * @param {any} cde the OpenCDE source @param {{project_id: string, name?: string}} project @param {any} caps its capabilities
     * @returns {Promise<{connector: any, created: boolean, discoveryError: string|null}>}
     */
    async function addSource(cde, project, caps) {
      if (!geoOf(caps)) throw new Error(t('cdegeo.err.nogeo', { host: opencde.hostOf(cde.baseUrl) }));
      const projectId = String(project.project_id || '').trim();
      if (!projectId) throw new Error(t('cdegeo.err.project'));
      const known = (await connectors.list()).find((c) => c.family && c.family.cde && c.family.cde.connectorId === cde.id && c.family.cde.projectId === projectId);
      if (known) {
        try { const r = await geodata.refresh(known); return { connector: r.connector, created: false, discoveryError: null }; }
        catch (err) { return { connector: known, created: false, discoveryError: (err && err.message) || String(err) }; }
      }
      const host = opencde.hostOf(cde.baseUrl);
      const name = t('cdegeo.source.name', { project: project.name || projectId, host });
      const r = await geodata.createConnector('ogcapi', { baseUrl: geoUrl(cde, caps, projectId), name }, { cde: { connectorId: cde.id, projectId, projectName: String(project.name || ''), host } });
      return { connector: r.connector, created: true, discoveryError: r.discoveryError };
    }

    /**
     * The part of a project's layer inside a box, kept as a dataset of the workspace (the model view's map layers under a storey,
     * P-441): asked with the layer's own bbox and the source's sign-in and consent, as from its form in Inhämta. It lies beside the
     * model it was fetched for, so the shell does not go over to it.
     * @param {string} sourceId the project's geodata source @param {string} endpointId its layer @param {number[]} box west, south, east, north in degrees
     * @param {{signal?: AbortSignal, version?: number|null}} [options] version: an older version of the layer, the latest when none is given
     * @returns {Promise<any>} the dataset's meta, or null when nothing lies there
     */
    async function layerAround(sourceId, endpointId, box, options = {}) {
      const source = await connectors.get(sourceId);
      const endpoint = source && geodata.layerEndpoints(source).find((e) => e.id === endpointId);
      if (!endpoint) throw new Error(t('cdegeo.err.layergone'));
      const params = Object.assign({ bbox: box.map((v) => v.toFixed(6)).join(',') }, options.version ? { version: String(options.version) } : {});
      const table = await runner.fetchTable(source, endpoint, params, { signal: options.signal });
      if (!table.rows.length) return null;
      return runner.toDataset(table, { name: options.version ? t('model.plan.layer.version.name', { name: endpoint.name, n: options.version }) : endpoint.name, source: Object.assign(runner.describeSource(source, endpoint, table.values || params, table), { beside: true }) });
    }

    // ---------------------------------------------------------------------------- versions
    /**
     * A layer's collection in one version (`?version=`), read with the source's sign-in: its `fid_stable` and the versions its links
     * name (geodata.versionLinks). Only the source's own address is asked; the links are read as numbers, never followed.
     * @param {any} source the geodata source @param {string} collection @param {number|null} version
     */
    async function collection(source, collection, version) {
      const url = trimUrl(source.baseUrl) + '/collections/' + encode(collection) + (version ? '?version=' + encode(String(version)) : '');
      const doc = await databases.getJson(source, url);
      return { versionIndex: Number(doc && doc.version_index) || null, fidStable: !!(doc && doc.fid_stable === true), links: geodata.versionLinks(doc) };
    }
    const CHANGE_COLUMNS = ['andring', 'fid', 'andrade_kolumner'];
    const GEOMETRY = new Set(['geometri', 'geometri_typ']);
    /** A value as the comparison sees it: numbers and text alike, empty as empty. */
    const same = (a, b) => (a === null || a === undefined || a === '' ? '' : String(a)) === (b === null || b === undefined || b === '' ? '' : String(b));
    /**
     * Two versions of a layer compared (a table each, as the items give them): the features added, removed and changed. With a stable
     * fid the features are paired by fid and a changed one names its columns; otherwise by their attributes (geometry and fid aside):
     * features with the same attributes are the same, and those of them whose geometry differs are changed in their geometry.
     * Unchanged features are left out. The rows carry the newer version's values (the older one's for a removed feature), with the
     * geometry, so that the answer opens as a map.
     * @param {{columns: string[], rows: any[][]}} a the older version @param {{columns: string[], rows: any[][]}} b the newer one
     * @param {{byFid: boolean}} options
     * @returns {{columns: string[], rows: any[][], counts: {added: number, removed: number, changed: number}}}
     */
    function diff(a, b, options) {
      const attrs = []; const seen = new Set();
      for (const c of a.columns.concat(b.columns)) if (c !== 'id' && !GEOMETRY.has(c) && !seen.has(c)) { seen.add(c); attrs.push(c); }
      const geom = ['geometri_typ', 'geometri'].filter((c) => a.columns.includes(c) || b.columns.includes(c));
      const columns = CHANGE_COLUMNS.concat(attrs, geom);
      const recs = (tb) => tb.rows.map((r) => Object.fromEntries(tb.columns.map((c, i) => [c, r[i]])));
      const A = recs(a); const B = recs(b);
      const counts = { added: 0, removed: 0, changed: 0 };
      const rows = [];
      const row = (kind, rec, changed) => { counts[kind]++; rows.push([t('cdegeo.diff.' + kind), rec.id === undefined ? null : rec.id, changed.length ? changed.join(', ') : null].concat(attrs.map((c) => (rec[c] === undefined ? null : rec[c])), geom.map((c) => (rec[c] === undefined ? null : rec[c])))); };
      const differing = (x, y, cols) => cols.filter((c) => !same(x[c], y[c]));
      if (options.byFid) {
        const old = new Map(A.map((r) => [String(r.id), r]));
        const kept = new Set();
        for (const r of B) {
          const o = old.get(String(r.id));
          if (!o) { row('added', r, []); continue; }
          kept.add(String(r.id));
          const changed = differing(o, r, attrs.concat(geom.filter((c) => c === 'geometri')));
          if (changed.length) row('changed', r, changed);
        }
        for (const o of A) if (!kept.has(String(o.id))) row('removed', o, []);
        return { columns, rows, counts };
      }
      // Without a stable fid: the same attributes are the same feature; among them an equal geometry pairs first.
      const key = (r) => JSON.stringify(attrs.map((c) => (r[c] === null || r[c] === undefined ? '' : String(r[c]))));
      const groups = new Map();
      for (const o of A) { const k = key(o); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o); }
      const unmatched = [];
      for (const r of B) {
        const list = groups.get(key(r));
        const at = list ? list.findIndex((o) => same(o.geometri, r.geometri)) : -1;
        if (at >= 0) list.splice(at, 1); else unmatched.push(r);
      }
      for (const r of unmatched) {
        const list = groups.get(key(r));
        if (list && list.length) { list.shift(); row('changed', r, ['geometri']); } else row('added', r, []);
      }
      for (const list of groups.values()) for (const o of list) row('removed', o, []);
      return { columns, rows, counts };
    }
    /**
     * Two versions of a layer of a CDE source compared, as a table (diff). Each version is read whole through the layer's own endpoint
     * with `?version=`; the features are paired by fid when both versions say their fid is stable (`fid_stable`), else by attributes.
     * @param {any} source the geodata source @param {any} endpoint a layer's endpoint (with `geo`)
     * @param {number} from the older version @param {number} to the newer one
     * @param {{signal?: AbortSignal, onProgress?: Function}} [options]
     */
    async function compare(source, endpoint, from, to, options = {}) {
      const geo = endpoint && endpoint.geo;
      if (!geo) throw new Error(t('cdegeo.err.nolayer'));
      const [a, b] = await Promise.all([collection(source, geo.collection, from), collection(source, geo.collection, to)]);
      const byFid = a.fidStable && b.fidStable;
      // The layer's own endpoint, with the version as a plain parameter whatever its form offers.
      const ep = Object.assign({}, endpoint, { params: (endpoint.params || []).filter((p) => p.name !== 'version').concat([{ name: 'version', in: 'query', type: 'string' }]) });
      const read = (version) => runner.fetchTable(source, ep, { version: String(version) }, { signal: options.signal, onProgress: options.onProgress, maxPages: 200 });
      const older = await read(from);
      const newer = await read(to);
      const out = diff(older, newer, { byFid });
      const requests = [].concat((older.meta && older.meta.requests) || [], (newer.meta && newer.meta.requests) || []);
      const label = t('cdegeo.compare.label', { from, to, added: out.counts.added, removed: out.counts.removed, changed: out.counts.changed, by: t(byFid ? 'cdegeo.compare.by.fid' : 'cdegeo.compare.by.attributes') });
      return { columns: out.columns, rows: out.rows, types: {}, counts: out.counts, byFid, meta: { pages: ((older.meta && older.meta.pages) || 0) + ((newer.meta && newer.meta.pages) || 0), requests, truncated: !!((older.meta && older.meta.truncated) || (newer.meta && newer.meta.truncated)), label } };
    }

    // ---------------------------------------------------------------------------- the files' own way in (SA-226)
    /** The type of a file by its ending, checked against its first bytes: 'gpkg', 'geojson' or null. @param {string} name @param {Uint8Array} bytes */
    function typeOf(name, bytes) {
      const ending = String(name || '').toLowerCase().split('.').pop();
      if (!(ending in TYPES)) return null;
      const head = String.fromCharCode(...bytes.subarray(0, 64));
      if (ending === 'gpkg') return head.startsWith(SQLITE) ? 'gpkg' : null;
      return /^(ï»¿)?\s*\{/.test(head) ? 'geojson' : null;
    }
    /** RFC 9530's digest of a body: `sha-256=:<base64>:`. @param {Uint8Array} bytes */
    async function contentDigest(bytes) {
      const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      let s = ''; for (const b of sum) s += String.fromCharCode(b);
      return 'sha-256=:' + btoa(s) + ':';
    }
    /** A new key for one upload, the same for its repetitions. */
    const newKey = () => (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
    /**
     * A refusal of the files' way in, in the user's words: no such way in on this server (the Documents API is), the file too large, a
     * type the server does not take, a body whose digest is not its own, a key used for another file, a role that may not upload, a
     * file changed since it was read; otherwise the server's own message. @param {any} err @param {any} caps
     */
    function explain(err, caps) {
      const status = err && err.status;
      const detail = String((err && err.detail) || '');
      const words = status === 404 && /documents api/i.test(detail) ? t('cdegeo.err.documents')
        : status === 413 ? t('cdegeo.err.toolarge', { max: D.require('ui/i18n').formatBytes(maxFileBytes(caps)) })
          : status === 415 ? t('cdegeo.err.type')
            : status === 400 && /sha-?256|digest/i.test(detail) ? t('cdegeo.err.digest')
              : status === 422 ? t('cdegeo.err.key')
                : status === 403 && !(err && err.code === 'insufficient_scope') ? t('cdegeo.err.role')
                  : status === 412 ? t('cdegeo.err.changed')
                    : '';
      if (!words) return err;
      return new http.ApiError(words, { kind: 'http', status, code: err && err.code, detail, url: err && err.url });
    }
    /** The project's files, each with its latest version (`state`, `layers`, `bbox`). @param {any} cde @param {string} projectId */
    async function listFiles(cde, projectId) {
      const caps = await opencde.capabilities(cde);
      try { const out = await opencde.api(cde, filesUrl(cde, caps, projectId)); return out && Array.isArray(out.files) ? out.files : []; }
      catch (err) { throw explain(err, caps); }
    }
    /** A file with its versions, newest first. @param {any} cde @param {string} projectId @param {string} fileId */
    async function getFile(cde, projectId, fileId) {
      const caps = await opencde.capabilities(cde);
      try { return await opencde.api(cde, filesUrl(cde, caps, projectId) + '/' + encode(fileId)); } catch (err) { throw explain(err, caps); }
    }
    /**
     * Upload a GeoPackage or GeoJSON file to the project's geodata (a new file, or with `fileId` its next version), and follow its
     * reading in the list of files until it is done or failed. The body goes with its SHA-256 (`Content-Digest`) and an
     * `Idempotency-Key`, so that a repetition after a lost answer gives the first answer again instead of a second file. Refused before
     * anything goes when the server has no such way in, the type is not one of the two, the bytes are not of that type or the file is
     * larger than the server takes. The caller has reviewed what goes (ui/share/review).
     * @param {any} cde @param {string} projectId
     * @param {{bytes: Uint8Array, name: string, fileId?: string|null, key?: string, signal?: AbortSignal, pollMs?: number, timeoutMs?: number, onState?: (version: any) => void}} options
     * @returns {Promise<{fileId: string, versionIndex: number, version: any}>} the version as it ended (`state` done or failed)
     */
    async function upload(cde, projectId, options) {
      const caps = await opencde.capabilities(cde);
      if (!takesFiles(caps)) throw new Error(t('cdegeo.err.documents'));
      const bytes = options.bytes instanceof Uint8Array ? options.bytes : new Uint8Array(options.bytes);
      const kind = typeOf(options.name, bytes);
      if (!kind) throw new Error(t('cdegeo.err.type'));
      const max = maxFileBytes(caps);
      if (max > 0 && bytes.byteLength > max) throw new Error(t('cdegeo.err.toolarge', { max: D.require('ui/i18n').formatBytes(max) }));
      const base = filesUrl(cde, caps, projectId);
      const url = options.fileId ? `${base}/${encode(options.fileId)}/versions` : `${base}?name=${encode(String(options.name))}`;
      const headers = { 'Content-Type': TYPES[kind], 'Content-Digest': await contentDigest(bytes), 'Idempotency-Key': options.key || newKey() };
      const post = () => opencde.api(cde, url, { method: 'POST', body: bytes, headers: Object.assign({}, headers), signal: options.signal });
      let made;
      try {
        // The key makes one repetition after a lost answer safe: the server gives the first answer again.
        try { made = await post(); } catch (err) { if (err && err.kind === 'network') made = await post(); else throw err; }
      } catch (err) { throw explain(err, caps); }
      const fileId = String(made.file_id); const index = Number(made.version_index);
      if (options.onState) options.onState(made);
      const once = async () => {
        const files = await listFiles(cde, projectId);
        const f = files.find((x) => String(x.file_id) === fileId);
        const latest = f && f.latest;
        if (latest && Number(latest.version_index) === index) return latest;
        // A newer version came meanwhile: this one is among the file's versions.
        const whole = await getFile(cde, projectId, fileId);
        return ((whole && whole.versions) || []).find((v) => Number(v.version_index) === index) || { state: 'failed', error: t('cdegeo.err.gone') };
      };
      const version = await opencde.untilOver(once, { onState: options.onState, signal: options.signal, pollMs: options.pollMs, timeoutMs: options.timeoutMs });
      return { fileId, versionIndex: index, version };
    }
    /**
     * Remove a file with its versions and layers, only while it is as it was read (`If-Match` with its etag; 412 otherwise).
     * @param {any} cde @param {string} projectId @param {{file_id: string, etag?: string}} file
     */
    async function deleteFile(cde, projectId, file) {
      const caps = await opencde.capabilities(cde);
      const headers = file.etag ? { 'If-Match': String(file.etag) } : {};
      try { await opencde.api(cde, filesUrl(cde, caps, projectId) + '/' + encode(String(file.file_id)), { method: 'DELETE', headers }); } catch (err) { throw explain(err, caps); }
      return true;
    }

    return { GEO, TYPES, geoOf, takesFiles, maxFileBytes, geoUrl, filesUrl, projects, addSource, layerAround, collection, diff, compare, typeOf, contentDigest, explain, listFiles, getFile, upload, deleteFile };
  });
})();
