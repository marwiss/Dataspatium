// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Client for the local database bridge (tools/db-bridge.ps1 on Windows, tools/db_bridge.py elsewhere): a small
 * HTTP service on 127.0.0.1 that lists data sources, tables and columns and runs queries through ODBC, OLE DB,
 * SqlClient or sqlite3, and through its own drivers (PyMySQL, pg8000, python-oracledb and PyMongo in the Python bridge), so that
 * Access, Excel, SQL Server, SQLite, MySQL, MariaDB, PostgreSQL, Oracle, MongoDB and every ODBC source on the computer can be
 * imported (a MongoDB query is a JSON command, find or aggregate, and a MongoDB address keeps its password only in api/secrets). The
 * address and token live in the session (api/secrets; persisted encrypted on request), every call needs the 'databases'
 * consent, and passwords never reach a dataset's metadata, the list of databases or a log: they live in api/secrets under the
 * rest of the source (the session, or encrypted with the passphrase when the user saves), travel only in the call to the bridge,
 * and are cut out of the bridge's error messages. Datasets imported here carry source.kind 'bridge' and are refreshed
 * through api/runner like API datasets. As a go-between (F14.1, off until the user turns it on in Internetåtkomst) the
 * bridge fetches an https address for api/http when the service does not let the browser read its answer; the bridge
 * itself decides which hosts it reaches (--allow-host / -AllowHosts). Started with --allow-edit (-AllowEdit) it opens a model in
 * FreeCAD or Blender with Bonsai, or a plan or map layers as a GeoPackage in QGIS, on the computer (POST /edit), tells how the edit
 * stands (GET /edit/<id>) and hands back the saved file (GET /edit/<id>/file); `editPrograms` reads from the description it gave
 * which of the three it found. Started with --dwg-converter (-DwgConverter) it runs the command the user wrote there on a DWG
 * drawing (POST /convert) and answers the DXF: the app sends the drawing's bytes and nothing else. Started for an AI chat (--chat, the
 * start files) it opens the app with a link whose code `pair` gives for the token, once; `chat` is what an AI program connects with.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/bridge', ['api/secrets', 'platform/storage/idb', 'platform/consent'], (secrets, idb, consent) => {
    const ID = '__bridge';
    const URL_KEY = 'bridge.url';
    const RELAY_KEY = 'bridge.relay';
    let relayOn = null;
    /** Type names reported by the bridge (.NET and the Python bridge's names) -> dataset types; others are inferred. */
    const TYPES = {
      Int16: 'integer', Int32: 'integer', Int64: 'integer', Byte: 'integer', SByte: 'integer', UInt16: 'integer', UInt32: 'integer', UInt64: 'integer',
      Single: 'number', Double: 'number', Decimal: 'number', Boolean: 'boolean', DateTime: 'datetime', DateTimeOffset: 'datetime', Date: 'date',
      String: 'text', Guid: 'text', Char: 'text',
    };
    const listeners = new Set();
    /** The secrets of a source live in api/secrets under this prefix and the source without them. */
    const SOURCE_PREFIX = ID + ':source:';
    /** @type {Set<string>} ids of source secrets typed this session; `saved` holds those kept encrypted since */
    const typed = new Set();
    const saved = new Set();
    let transport = null;
    let infoCache = null;
    let current = null;

    class BridgeError extends Error {
      constructor(message, status, data) { super(message); this.name = 'BridgeError'; this.status = status || 0; this.data = data || null; }
    }

    function notify() { for (const fn of listeners) { try { fn(); } catch (err) { console.error(err); } } }
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    function normalizeUrl(url) {
      let u = String(url || '').trim();
      if (!u) return '';
      if (!/^https?:\/\//i.test(u)) u = 'http://' + u;
      return u.replace(/\/+$/, '');
    }
    /** Whether what is sent there can be read on the way: http to anything but this computer. */
    function isOpenWay(url) { try { const at = new URL(url); return at.protocol !== 'https:' && !/^(localhost|127(\.\d{1,3}){3}|\[::1\])$/i.test(at.hostname); } catch (_e) { return true; } }
    function hostOf(url) { try { return new URL(url).host; } catch (_e) { return String(url); } }
    function connection() { return secrets.get(ID); }
    function isConnected() { return !!connection(); }

    function messageFor(status, data) {
      const detail = data && data.error ? String(data.error) : '';
      if (status === 401) return D.t('bridge.err.token');
      if (status === 403 && /skrivskydd|read-only|allow-?write/i.test(detail)) return D.t('bridge.err.readonly');
      if (status === 428) return D.t('bridge.err.approval');
      if (status === 403 && /allow-?edit/i.test(detail)) return D.t('bridge.err.noedit');
      if (status === 403 && /dwg-?converter/i.test(detail)) return D.t('bridge.err.noconvert');
      return detail || D.t('bridge.err.http', { status });
    }

    /**
     * One call to the bridge: GET without a body, POST with one. The 'databases' consent is asked once; with `ask: false` it is
     * not asked, and only one kept for good lets the call through. `openView`: what the call belongs to while it is open (the steering,
     * api/remote), where a one-time yes holds; `wanted`: whether it still is, asked before the question and before the call.
     * `last`: the answer to what the steering took before it was turned off: sent when the yes that let the command in still holds, never asked about.
     * @param {string} path @param {any} [body] @param {{ask?: boolean, openView?: object, wanted?: () => boolean, last?: boolean, waits?: boolean}} [options] `waits`: it asks whether there is anything to do, and is not counted as a call under way (platform/net-shim)
     */
    async function call(path, body, options = {}) {
      const conn = connection();
      if (!conn) throw new BridgeError(D.t('bridge.err.notconnected'), 0);
      if (isOpenWay(conn.url)) throw new BridgeError(D.t('bridge.err.openway', { host: hostOf(conn.url) }), 0);
      await consent.require('databases', Object.assign({ host: hostOf(conn.url), ask: options.ask }, options.openView ? { openView: options.openView } : {}, options.last ? { wanted: () => false } : options.wanted ? { wanted: options.wanted } : {}, options.sends ? { sends: options.sends } : {}));
      if (options.wanted && !options.wanted()) throw new BridgeError(D.t('bridge.err.notconnected'), 0);
      const init = { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + conn.token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', ...(options.waits ? { waits: true } : {}) };
      let res;
      try { res = await (transport || fetch)(conn.url + path, init); } catch (err) { throw new BridgeError(D.t('bridge.err.unreachable', { url: conn.url }), 0, { cause: String((err && err.message) || err) }); }
      let data = null;
      try { data = await res.json(); } catch (_e) { data = null; }
      if (!res.ok) {
        // A driver may repeat the password it was given; the message the app shows and logs never carries it.
        const clean = data && typeof data.error === 'string' ? Object.assign({}, data, { error: scrub(data.error, body && body.source) }) : data;
        throw new BridgeError(messageFor(res.status, clean), res.status, clean);
      }
      return data;
    }

    /**
     * Connect: keep address and token for the session and read the bridge's description. Nothing is kept when
     * the bridge does not answer or rejects the token.
     */
    async function connect(url, token, options = {}) {
      const u = normalizeUrl(url);
      const tok = String(token || '').trim();
      if (!u || !tok) throw new BridgeError(D.t('bridge.err.fields'), 0);
      secrets.set(ID, { url: u, token: tok });
      try { infoCache = await call('/', undefined, options); } catch (err) { await secrets.forget(ID); infoCache = null; throw err; }
      await idb.setSetting(URL_KEY, u);
      notify();
      return infoCache;
    }
    /**
     * Connect with the one-time code of the link that the bridge opened the app with: the code is given for the token, which has never
     * stood in an address. Only a bridge on this computer. `openView` is where a one-time yes to the internet question
     * holds, the steering's (api/remote). @param {number} port @param {string} code @param {{openView?: object}} [options]
     */
    async function pair(port, code, options = {}) {
      const url = 'http://127.0.0.1:' + Math.trunc(Number(port));
      await consent.require('databases', { host: hostOf(url), sends: 'chat', openView: options.openView });
      let res; let data = null;
      try { res = await (transport || fetch)(url + '/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: String(code) }), cache: 'no-store' }); } catch (err) { throw new BridgeError(D.t('bridge.err.unreachable', { url }), 0, { cause: String((err && err.message) || err) }); }
      try { data = await res.json(); } catch (_e) { data = null; }
      if (!res.ok || !data || !data.token) throw new BridgeError(res.status === 403 ? D.t('chat.err.used') : messageFor(res.status, data), res.status);
      return connect(url, data.token, options);
    }
    /** The address and the key an AI program connects with, and the programs that have. @returns {Promise<{url: string, key: string, clients: string[]}>} */
    function chat(options = {}) { return call('/chat', undefined, options); }
    /** Forget the connection and every database password, in the session and saved. */
    async function disconnect() {
      await secrets.forget(ID);
      const ids = new Set([...typed, ...(await secrets.persistedIds()).filter((id) => id.startsWith(SOURCE_PREFIX))]);
      for (const id of ids) await secrets.forget(id);
      typed.clear(); saved.clear();
      infoCache = null; current = null; notify();
    }
    /** Keep address and token, and the database passwords typed this session, encrypted with the passphrase of all saved keys. */
    async function persist(passphrase) {
      const conn = connection();
      if (!conn) throw new BridgeError(D.t('bridge.err.notconnected'), 0);
      await secrets.persist(ID, conn, passphrase);
      for (const id of typed) { const values = secrets.get(id); if (values) { await secrets.persist(id, values, passphrase); saved.add(id); } }
      notify();
    }
    /** True when a database password typed this session is not yet kept encrypted. */
    function unsaved() { return [...typed].some((id) => !saved.has(id) && secrets.has(id)); }
    async function rememberedUrl() { return (await idb.getSetting(URL_KEY, '')) || ''; }
    // ---- databases opened through the bridge, kept without secrets so that Inhämta can list them among the added sources ----
    const SOURCES_KEY = 'bridge.sources';
    /** @returns {Promise<Array<{source: any, label: string}>>} newest first */
    async function remembered() { const list = await idb.getSetting(SOURCES_KEY, []); return Array.isArray(list) ? list : []; }
    /** Keep a database the user opened (its connection details without passwords, and the label the app shows). */
    async function remember(source) {
      const entry = { source: sanitize(source), label: sourceLabel(source) };
      if (!entry.label) return;
      await idb.changeSetting(SOURCES_KEY, [], (was) => [entry].concat((Array.isArray(was) ? was : []).filter((x) => x.label !== entry.label)).slice(0, 50));
      notify();
    }
    /** Forget a remembered database (the datasets fetched from it stay). */
    async function forget(label) { await idb.changeSetting(SOURCES_KEY, [], (was) => (Array.isArray(was) ? was : []).filter((x) => x.label !== label)); notify(); }
    async function info(force, options = {}) { if (!infoCache || force) infoCache = await call('/', undefined, options); return infoCache; }
    function sources() { return call('/sources'); }
    function tables(source) { return call('/tables', { source: withSecrets(source) }).then((r) => { guard = { id: secretId(source), protection: r.protection || '' }; return r.tables || []; }); }
    /** How the bridge keeps the reads of the database whose tables were read last from writing. */
    let guard = { id: '', protection: '' };
    /**
     * Whether nothing but the bridge's check of the words keeps a SELECT from writing in this database: it has neither read-only
     * sessions nor transactions to roll back, so a function that the SELECT calls could write. Known once its tables are read.
     */
    function unguarded(source) { return guard.protection === 'none' && guard.id === secretId(source); }
    function columns(source, table) { return call('/columns', { source: withSecrets(source), table }).then((r) => r.columns || []); }
    /** The rows of a table; for MongoDB `filter` and `projection` (JSON) narrow the collection's find. */
    function rows(source, table, limit, options = {}) { return call('/rows', Object.assign({ source: withSecrets(source), table, limit }, options.filter ? { filter: options.filter } : {}, options.projection ? { projection: options.projection } : {}), options); }
    /** Run SQL. A write (anything but SELECT) needs `approved: true`; the bridge answers 428 until then, 403 when read-only. */
    function query(source, sql, options = {}) { return call('/query', { source: withSecrets(source), sql, limit: options.limit, approved: !!options.approved }, options); }

    // ---- secrets of a source ----
    const MASK = '***';
    /** The names that a secret goes under in a connection string and in an address's options, with what the driver puts before them (Jet OLEDB:Database Password). */
    const SECRET_NAME = 'pwd|passw|passphrase|pass phrase|secret|token|access ?key|account ?key|private ?key|authmechanismproperties';
    /** One part of a connection string that is a secret: its name, and its value with the quotes or braces that let it hold a semicolon. */
    const SECRET_PART = () => new RegExp(`((?:^|;)[^=;]*(?:${SECRET_NAME})[^=;]*=\\s*)((?:\\{(?:[^}]|\\}\\})*\\}|"(?:[^"]|"")*"|'(?:[^']|'')*')[^;]*|[^;]*)`, 'gi');
    const maskConnectionString = (cs) => String(cs || '').replace(SECRET_PART(), '$1' + MASK);
    /** The same in the options of an address (tlsCertificateKeyFilePassword, AWS_SESSION_TOKEN). */
    const SECRET_OPTION = () => new RegExp(`([?&;][^=&;]*(?:${SECRET_NAME})[^=&;]*=)([^&;]*)`, 'gi');
    const optionSecrets = (uri) => Array.from(String(uri || '').matchAll(SECRET_OPTION()), (m) => m[2]).filter((v) => v && v !== MASK);
    /** The password of an address with one (mongodb://user:password@host/), or ''. */
    const URI_PASSWORD = /^([a-z][a-z0-9+.-]*:\/\/[^:@/?#]*):([^@/?#]*)@/i;
    const uriPassword = (uri) => { const m = URI_PASSWORD.exec(String(uri || '')); return m && m[2] !== MASK ? m[2] : ''; };
    const maskUri = (uri) => String(uri || '').replace(URI_PASSWORD, (all, head, pw) => (pw ? head + ':' + MASK + '@' : all)).replace(SECRET_OPTION(), (all, head, value) => (value ? head + MASK : all));
    /** The source as it may be stored (with a dataset, in the log): no password, the connection string and the address masked. */
    function sanitize(source) {
      const out = {};
      let hasSecrets = false;
      for (const [k, v] of Object.entries(source || {})) {
        if (k === 'password') { if (v) hasSecrets = true; continue; }
        if (k === 'connectionString') { const masked = maskConnectionString(v); if (masked !== String(v || '')) hasSecrets = true; out[k] = masked; continue; }
        if (k === 'uri') { const masked = maskUri(v); if (masked !== String(v || '')) hasSecrets = true; out[k] = masked; continue; }
        if (k === 'hasSecrets') continue;
        out[k] = v;
      }
      if (hasSecrets) out.hasSecrets = true;
      return out;
    }
    function signature(source) { const s = sanitize(source); delete s.hasSecrets; return JSON.stringify(s); }
    function hasSecretValues(source) { return !!((source.password) || (source.connectionString && !source.connectionString.includes(MASK)) || uriPassword(source.uri) || optionSecrets(source.uri).length); }
    /** The id in api/secrets of a source's password: the source without its secrets. */
    function secretId(source) { return SOURCE_PREFIX + signature(source); }
    /**
     * The source with the secrets given earlier filled in (this session, or unlocked from the encrypted store); secrets typed now
     * go to api/secrets for the session, like the keys of other sources.
     */
    function withSecrets(source) {
      const src = Object.assign({}, source || {});
      delete src.hasSecrets;
      const id = secretId(src);
      const given = secrets.get(id) || {};
      if (!src.password && given.password) src.password = given.password;
      if (src.connectionString && src.connectionString.includes(MASK) && given.connectionString) src.connectionString = given.connectionString;
      if (src.uri && String(src.uri).includes(MASK) && given.uri) src.uri = given.uri;
      if (hasSecretValues(src) && (src.password !== given.password || src.connectionString !== given.connectionString || src.uri !== given.uri)) {
        const values = {};
        if (src.password) values.password = String(src.password);
        if (src.connectionString) values.connectionString = String(src.connectionString);
        if (src.uri) values.uri = String(src.uri);
        secrets.set(id, values);
        typed.add(id); saved.delete(id);
      }
      return src;
    }
    /** The secret values of a source: its password and those of its connection string, as written and without their quotes. */
    function secretValues(source) {
      const s = source || {};
      const out = [s.password];
      for (const m of String(s.connectionString || '').matchAll(SECRET_PART())) {
        const v = m[2].trim(); out.push(v); const end = v.startsWith('{') ? '}' : /^["']/.test(v) ? v[0] : '';
        if (end && v.length > 1 && v.endsWith(end)) out.push(v.slice(1, -1), v.slice(1, -1).split(end + end).join(end));
      }
      // An address's password, as written (percent-encoded) and as a driver may repeat it.
      // An option with several values (authMechanismProperties) is a list of name:value.
      const options = optionSecrets(s.uri); const inside = options.flatMap((v) => v.split(/,|%2C/i).map((p) => p.replace(/^.*?(?::|%3A)/i, '')));
      for (const pw of [uriPassword(s.uri), ...options, ...inside]) if (pw) { out.push(pw); try { out.push(decodeURIComponent(pw)); } catch (_e) { /* not encoded */ } }
      return out.map((v) => String(v || '').trim()).filter((v) => v.length >= 4 && v !== MASK);
    }
    /** Text without the source's secrets (values shorter than four characters are left, as in api/secrets). */
    function scrub(text, source) {
      let out = String(text || '');
      for (const v of secretValues(source)) out = out.split(v).join(MASK);
      return out;
    }

    // ---- tables and datasets ----
    /** Result of /rows or /query -> table for api/runner.toDataset; types known to the bridge become type hints. */
    function toTable(result) {
      const columns = (result.columns || []).map((c) => c.name);
      const types = {};
      for (const c of result.columns || []) { const type = TYPES[c.type]; if (type) types[c.name] = type; }
      return { columns, rows: result.rows || [], types, truncated: !!result.truncated };
    }
    /** Short name of a source for lists and logs: file name, server/database or DSN. */
    function sourceLabel(source) {
      const s = source || {};
      const file = (p) => String(p || '').split(/[\\/]/).pop();
      switch (s.kind) {
        case 'access': case 'excel': case 'sqlite': return file(s.path);
        case 'sqlserver': return [s.server, s.database].filter(Boolean).join('/');
        case 'mysql': case 'mariadb': case 'postgres': case 'oracle': return [s.host, s.database].filter(Boolean).join('/');
        // The hosts of a MongoDB address, without the user and password: mongodb+srv://u:p@cluster0.example.net/kommun → cluster0.example.net/kommun.
        case 'mongodb': { const m = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/?#]*@)?([^/?#]*)(?:\/([^?#]*))?/i.exec(String(s.uri || '')); return m ? [m[1], s.database || m[2]].filter(Boolean).join('/') : 'MongoDB'; }
        case 'dsn': return s.dsn || 'DSN';
        default: return s.kind ? String(s.kind).toUpperCase() : '';
      }
    }
    /** Source descriptor stored with a dataset (no secrets), so that Hantera and Inhämta can fetch it again. */
    function describeSource(source, options, table) {
      const conn = connection();
      return {
        kind: 'bridge', url: conn ? conn.url : '', source: sanitize(source), table: options.table || null, sql: options.sql || null,
        label: [sourceLabel(source), options.table || 'SQL'].filter(Boolean).join(' · '),
        rows: table.rows.length, truncated: table.truncated, fetchedAt: new Date().toISOString(),
      };
    }
    /**
     * Import a table or the result of own SQL as a new dataset (types from the bridge, the rest inferred).
     * @param {any} source @param {{table?: string, sql?: string, limit?: number, name?: string, approved?: boolean}} options `approved`: the person has said yes to this SQL
     */
    async function importTable(source, options = {}) {
      const result = options.sql ? await query(source, options.sql, { limit: options.limit, approved: options.approved }) : await rows(source, options.table, options.limit);
      if (result.affected !== undefined) throw new BridgeError(D.t('bridge.err.notaquery'), 0);
      const table = toTable(result);
      const name = options.name || options.table || D.t('bridge.fetched.name');
      // api/runner makes the dataset; it loads with the group 'families' (src/boot.js), which the start does without.
      const meta = await D.ensure(['families'], () => D.require('api/runner').toDataset(table, { name, source: describeSource(source, options, table) }));
      await remember(source);
      return meta;
    }
    /**
     * A dataset that somebody sent names its own database, which the bridge would connect to with this computer's rights: one that has not
     * been opened here is asked about by its name, whatever is allowed for databases in general.
     * @param {any} desc @param {{ask?: boolean}} options
     */
    async function known(desc, options) {
      const source = desc.source || {}; const own = signature(source);
      if ((await remembered()).some((x) => x && x.source && signature(x.source) === own)) return;
      const at = [source.server || source.host || source.path || source.dsn || maskUri(source.uri) || maskConnectionString(source.connectionString), source.database].filter(Boolean).join('/');
      await consent.require('databases', { perHost: true, host: at || sourceLabel(source) || 'SQL', label: String(desc.sql || desc.table || '').slice(0, 300), ask: options.ask });
    }
    /**
     * Fetch again what a dataset's bridge source describes (api/runner.refetch delegates here). `ask: false` (a flow at start): the
     * consent for databases is not asked for, so only one kept for good lets the call through.
     * @param {any} desc @param {{limit?: number, ask?: boolean}} [options]
     */
    async function refetch(desc, options = {}) {
      if (!connection()) throw new BridgeError(D.t('bridge.err.notconnected'), 0);
      await known(desc, options);
      const source = withSecrets(desc.source || {});
      if (desc.source && desc.source.hasSecrets && !hasSecretValues(source)) throw new BridgeError(D.t('bridge.err.password', { name: desc.label || '' }), 0);
      const result = desc.sql ? await query(source, desc.sql, { limit: options.limit, ask: options.ask }) : await rows(source, desc.table, options.limit, { ask: options.ask });
      if (result.affected !== undefined) throw new BridgeError(D.t('bridge.err.notaquery'), 0);
      return toTable(result);
    }

    /** Whether the user lets the app fetch through the bridge when a service does not allow the browser; off by default. */
    async function relayEnabled() { if (relayOn === null) relayOn = !!(await idb.getSetting(RELAY_KEY, false)); return relayOn; }
    /** @param {boolean} on */
    async function setRelay(on) { relayOn = !!on; await idb.setSetting(RELAY_KEY, relayOn); notify(); }
    /** True when a request may go through the bridge: the user has chosen it, a bridge is connected, and it can fetch. */
    async function canRelay() {
      if (!(await relayEnabled()) || !connection()) return false;
      try { return !!(await info()).fetch; } catch (_e) { return false; }
    }
    const toBase64 = D.require('platform/text').base64Of;
    function fromBase64(text) {
      const s = atob(String(text || ''));
      const out = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
      return out;
    }
    /**
     * Fetch an address through the bridge (POST /fetch): the bridge fetches it and hands back the status, a few headers and the
     * body. A host the bridge was not started with is refused by the bridge, with the reason.
     * @param {string} url @param {{method?: string, headers?: Record<string, string>, body?: any}} [init] @returns {Promise<Response>}
     */
    async function relay(url, init = {}) {
      let body;
      if (init.body !== undefined && init.body !== null) {
        const b = init.body;
        body = toBase64(typeof b === 'string' ? new TextEncoder().encode(b) : b instanceof ArrayBuffer ? new Uint8Array(b) : ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : new TextEncoder().encode(String(b)));
      }
      const out = await call('/fetch', { url, method: init.method || 'GET', headers: init.headers || {}, body });
      const empty = [101, 204, 205, 304].includes(Number(out.status));
      return new Response(empty ? null : fromBase64(out.body), { status: Number(out.status), statusText: String(out.statusText || ''), headers: out.headers || {} });
    }

    // ---- a model opened in FreeCAD or Blender with Bonsai, a GeoPackage in QGIS (--allow-edit) ----
    /**
     * Which of the three programs the connected bridge can open a file in, from the description it gave when it was connected or
     * last read: {freecad, bonsai, qgis} (a bridge before 2.10.0 names no qgis), or null when no bridge is connected or it was
     * started without --allow-edit. Nothing is asked of it.
     * @returns {{freecad: boolean, bonsai: boolean, qgis: boolean}|null}
     */
    function editPrograms() {
      const e = connection() && infoCache ? infoCache.edit : null;
      return e && typeof e === 'object' ? { freecad: !!e.freecad, bonsai: !!e.bonsai, qgis: !!e.qgis } : null;
    }
    /**
     * Open a file in a program on the computer: the bridge writes it into its own work folder and starts the program. For QGIS
     * `styles` are QML styles per layer of the GeoPackage, which its startup script applies.
     * @param {'freecad'|'bonsai'|'qgis'} app @param {string} name the file's name @param {Uint8Array} bytes
     * @param {{styles?: Array<{layer: string, qml: string}>}} [extra] @returns {Promise<any>} the edit's state
     */
    function editStart(app, name, bytes, extra = {}) {
      const body = { app, name, bytes: toBase64(bytes) };
      if (app === 'qgis' && Array.isArray(extra.styles) && extra.styles.length) body.styles = extra.styles;
      return call('/edit', body);
    }
    /**
     * How an edit stands: {id, app, name, path, state: 'open'|'closed', closedBy, saves, mtime, size}. `ask: false` (the polling,
     * which nobody watches) asks nothing: only the consent for databases kept for good lets it through.
     * @param {string} id @param {{ask?: boolean}} [options]
     */
    function editState(id, options = {}) { return call('/edit/' + encodeURIComponent(id), undefined, options); }
    /**
     * The file as the program saved it last, with `wal` the size of a GeoPackage's -wal file beside it (changes not in the file).
     * @param {string} id @param {{ask?: boolean}} [options]
     * @returns {Promise<{name: string, saves: number, mtime: string|null, size: number, wal: number, bytes: Uint8Array}>}
     */
    async function editFile(id, options = {}) {
      const r = await call('/edit/' + encodeURIComponent(id) + '/file', undefined, options);
      return { name: String(r.name || ''), saves: Number(r.saves) || 0, mtime: r.mtime ? String(r.mtime) : null, size: Number(r.size) || 0, wal: Number(r.wal) || 0, bytes: fromBase64(r.bytes) };
    }
    /** End an edit: the bridge forgets it, and removes its file once the program has ended. @param {string} id @param {{ask?: boolean}} [options] */
    function editClose(id, options = {}) { return call('/edit/' + encodeURIComponent(id) + '/close', {}, options); }

    /** Whether the bridge has a DWG converter: null before its description has been read. */
    function canConvert() { return connection() && infoCache ? !!infoCache.convert : null; }
    /** A DWG drawing as DXF, through the converter the user named when the bridge started. @param {Uint8Array} bytes @returns {Promise<{bytes: Uint8Array, code: number}>} `code`: the converter's own exit code */
    async function convertDwg(bytes) {
      const r = await call('/convert', { bytes: toBase64(bytes) });
      return { bytes: fromBase64(r.bytes), code: Number(r.code) || 0 };
    }

    /** The source last opened in the bridge view: the SQL console in Analysera can run against it. */
    function setCurrent(source) { current = source ? Object.assign({}, source) : null; notify(); }
    function getCurrent() { return current; }
    /** Tests replace the network with a function (url, init) => Response-like {ok, status, json()}. */
    function setTransport(fn) { transport = fn || null; infoCache = null; }

    return { ID, TYPES, BridgeError, call, relayEnabled, setRelay, canRelay, relay, connect, pair, chat, disconnect, persist, unsaved, rememberedUrl, remembered, remember, forget, isConnected, connection, info, sources, tables, unguarded, columns, rows, query, importTable, refetch, toTable, sanitize, secretId, scrub, sourceLabel, setCurrent, getCurrent, subscribe, setTransport, editPrograms, editStart, editState, editFile, editClose, canConvert, convertDwg };
  });
})();
