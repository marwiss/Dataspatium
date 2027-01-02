// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The kinds of the page Databas in Inhämta that go through the bridge (I4): connect to the local database bridge (address and token from its window),
 * describe a source (Access or Excel file, SQL Server, ODBC DSN or connection string, SQLite file, MySQL, MariaDB,
 * PostgreSQL and Oracle with host, port, database, user, password and encryption, or MongoDB with its address and database), list
 * its tables, preview one and import it with types, or run own SQL (for MongoDB a JSON command) and import the result. The bridge
 * tells which of its drivers are installed, and the form says how to install one that is missing. Writes through the bridge are
 * shown and approved statement by statement when the bridge was started with write access. The page has the list of kinds (`choose`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/api/bridge-view', ['ui/base', 'ui/basic', 'ui/icons', 'ui/overlays', 'api/bridge', 'api/secrets', 'ui/consent-way'], (base, basic, icons, overlays, bridge, secrets, consentWay) => {
    const { h, t, i18n, replace } = base;
    const PREVIEW = 100;
    /** Encryption modes, safest that still works with most servers first: MySQL's ssl-mode and libpq's sslmode names. */
    const TLS = {
      mysql: ['preferred', 'required', 'verify_identity', 'verify_ca', 'disabled'],
      postgres: ['prefer', 'require', 'verify-full', 'verify-ca', 'disable'],
      oracle: ['disabled', 'verify_identity'],
      sqlserver: ['auto', 'trust'],
    };
    /** The label of a mode (bridge.tls.<key>). */
    const TLS_LABEL = { preferred: 'prefer', prefer: 'prefer', required: 'require', require: 'require', verify_identity: 'verify', 'verify-full': 'verify', verify_ca: 'verifyca', 'verify-ca': 'verifyca', disabled: 'off', disable: 'off' };
    const server = (port, tls, tlsField = 'tls', dbLabel = 'bridge.field.database') => [['host', 'bridge.field.host', 'localhost'], ['port', 'bridge.field.port', port], ['database', dbLabel, ''], ['user', 'bridge.field.user', ''], ['password', 'bridge.field.password', ''], [tlsField, 'bridge.field.tls', '', tls]];
    /** Fields per source kind: [name, label key, placeholder, options of a choice]. */
    const FIELDS = {
      access: [['path', 'bridge.field.path', 'C:\\Data\\register.accdb'], ['password', 'bridge.field.password', '']],
      excel: [['path', 'bridge.field.path', 'C:\\Data\\tabell.xlsx']],
      sqlite: [['path', 'bridge.field.path', '/Users/namn/data.sqlite']],
      sqlserver: [['server', 'bridge.field.server', 'localhost\\SQLEXPRESS'], ['database', 'bridge.field.database', ''], ['user', 'bridge.field.user', ''], ['password', 'bridge.field.password', ''], ['tls', 'bridge.field.tls', '', TLS.sqlserver]],
      dsn: [['dsn', 'bridge.field.dsn', ''], ['user', 'bridge.field.user', ''], ['password', 'bridge.field.password', '']],
      odbc: [['connectionString', 'bridge.field.connection', 'Driver={...};Server=...;Database=...;Uid=...;Pwd=...;']],
      oledb: [['connectionString', 'bridge.field.connection', 'Provider=...;Data Source=...;']],
      mysql: server('3306', TLS.mysql),
      mariadb: server('3306', TLS.mysql),
      postgres: server('5432', TLS.postgres, 'sslmode'),
      oracle: server('1521', TLS.oracle, 'tls', 'bridge.field.service'),
      // The password has a field of its own, so that the address need not carry it (an address that does is masked when kept).
      mongodb: [['uri', 'bridge.field.uri', 'mongodb://localhost:27017'], ['database', 'bridge.field.database', ''], ['user', 'bridge.field.user', ''], ['password', 'bridge.field.password', '']],
    };
    /** The query card of a kind whose queries are not SQL: MongoDB takes a JSON command (find or aggregate). */
    const QUERY = { mongodb: { language: 'json', title: 'bridge.mongo.title', hint: 'bridge.mongo.hint', placeholder: 'bridge.mongo.placeholder' } };
    const SQL_QUERY = { language: 'sql', title: 'bridge.sql.title', hint: 'bridge.sql.hint', placeholder: '' };
    const SECRET = new Set(['password', 'connectionString']);
    /** Kinds that are a file: they have no account whose rights could be the protection. */
    const FILE_KINDS = new Set(['access', 'excel', 'sqlite']);
    /** Whether the bridge is older than a version. @param {any} info @param {number} major @param {number} minor */
    const older = (info, major, minor) => { const [a, b] = String((info && info.version) || '0.0').split('.').map(Number); return a < major || (a === major && b < minor); };
    /** A new source of a kind, with the first choice of each choice field. */
    const blank = (kind) => { const src = { kind }; for (const [name, , , options] of FIELDS[kind] || []) if (options) src[name] = options[0]; return src; };

    /**
     * @param {any} ctx the mode context
     * @returns {{el: HTMLElement, state: any, choose: (kind: string) => void, kinds: () => string[], start: () => Promise<void>, destroy: () => void, render: () => void, connect: (url: string, token: string) => Promise<void>, loadTables: () => Promise<void>, selectTable: (name: string) => Promise<void>, importSelected: (name?: string) => Promise<any>, runSql: (sql: string) => Promise<void>, importSql: (name?: string) => Promise<any>}}
     */
    function create(ctx, options = {}) {
      const { shell, store } = ctx;
      const state = { url: '', info: null, error: '', busy: '', sources: null, source: { kind: 'access' }, tables: null, table: null, preview: null, sql: '', sqlResult: null, name: '', persisted: false };
      const el = h('div', { class: 'dm-stack dm-bridge' });
      let unsub = null; let destroyed = false;
      /** What was asked of the bridge last, for the button beside a refused internet access. In memory only. */
      let again = () => {};
      const fail = (err) => { state.error = (err && err.message) || String(err); state.busy = ''; shell.log(state.error, 'error'); render(); };
      /** The kinds the bridge opens now, then those it has a driver for that is not installed (the form says how to install it). */
      const kinds = () => {
        const info = state.info || {};
        const list = Array.isArray(info.kinds) ? info.kinds.concat(Object.keys(info.drivers || {})) : Object.keys(FIELDS);
        return Array.from(new Set(list)).filter((k) => FIELDS[k]);
      };

      /** The bridge answered: a form for a kind it does not have gives way to its first one. @param {any} info */
      function answered(info) {
        state.info = info;
        if (!kinds().includes(state.source.kind)) state.source = blank(kinds()[0] || 'access');
      }

      /** @type {Promise<void>|null} the start in flight, so that a database chosen from the left column waits for it */
      let ready = null;
      function start() { ready = startNow(); return ready; }
      async function startNow() {
        unsub = bridge.subscribe(() => { if (!destroyed) render(); });
        try { state.persisted = await secrets.isPersisted(bridge.ID); } catch (_e) { state.persisted = false; }
        state.url = await bridge.rememberedUrl();
        if (bridge.isConnected()) { try { answered(await bridge.info()); } catch (err) { state.error = (err && err.message) || String(err); } }
        if (options.source) { state.source = Object.assign({}, options.source); if (bridge.isConnected()) { await loadTables(false); return; } }
        render();
      }
      /** A remembered database from Inhämta's list of added sources: shown, and its tables listed when the bridge is connected. */
      async function select(source) {
        if (ready) await ready;
        state.source = Object.assign({}, source);
        if (bridge.isConnected()) await loadTables(false); else render();
      }
      /** Another kind of database, chosen in the page's list. @param {string} kind */
      function choose(kind) {
        if (kind === state.source.kind) return;
        // SQL does not carry over into a JSON command, nor the other way.
        if ((QUERY[kind] || SQL_QUERY) !== (QUERY[state.source.kind] || SQL_QUERY)) { state.sql = ''; state.sqlResult = null; }
        state.source = blank(kind); state.tables = null; state.preview = null; render();
      }
      function destroy() { destroyed = true; if (unsub) unsub(); }

      async function connect(url, token) {
        again = () => connect(url, token);
        state.busy = 'connect'; state.error = ''; render();
        try {
          answered(await bridge.connect(url, token));
          state.busy = '';
          shell.log(t('bridge.connected', { name: state.info.name || '', version: state.info.version || '' }), 'ok');
          render();
        } catch (err) { state.info = null; fail(err); }
      }
      async function unlock() {
        const pass = await overlays.dialog.passphrase(t('api.key.unlock'));
        if (!pass) return;
        try { await secrets.unlock(pass); if (bridge.isConnected()) { answered(await bridge.info(true)); } render(); } catch (err) { fail(err); }
      }
      async function persist() {
        const pass = await overlays.dialog.passphrase(t('api.key.save'), { fresh: await secrets.isNew() });
        if (!pass) return;
        try { await bridge.persist(pass); state.persisted = true; overlays.toast.show(t('api.key.saved.toast'), { kind: 'ok' }); render(); } catch (err) { fail(err); }
      }
      async function disconnect() {
        await bridge.disconnect();
        state.info = null; state.tables = null; state.table = null; state.preview = null; state.sqlResult = null; state.sources = null;
        render();
      }
      async function loadSources() {
        again = loadSources;
        state.busy = 'sources'; render();
        try { state.sources = await bridge.sources(); state.busy = ''; render(); } catch (err) { fail(err); }
      }
      async function loadTables(rememberIt = true) {
        again = () => loadTables(rememberIt);
        state.busy = 'tables'; state.error = ''; state.tables = null; state.table = null; state.preview = null; render();
        try {
          state.tables = await bridge.tables(state.source);
          bridge.setCurrent(state.source);
          if (rememberIt) bridge.remember(state.source).catch((err) => D.log('bridge', 'could not remember the database', err));
          state.busy = '';
          render();
        } catch (err) { fail(err); }
      }
      async function selectTable(name) {
        again = () => selectTable(name);
        state.table = name; state.name = name; state.preview = null; state.busy = 'preview'; state.error = ''; render();
        try { state.preview = await bridge.rows(state.source, name, PREVIEW); state.busy = ''; render(); } catch (err) { fail(err); }
      }
      function announce(meta) {
        const text = t('bridge.imported', { name: meta.name, rows: i18n.formatNumber(meta.rowCount || 0) });
        shell.log(text, 'ok');
        overlays.toast.show(text, { kind: 'ok', action: { label: t('analysera.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
      }
      async function importSelected(name) {
        if (!state.table) return null;
        again = () => importSelected(name);
        state.busy = 'import'; render();
        try {
          const meta = await bridge.importTable(state.source, { table: state.table, name: (name || state.name || state.table).trim() });
          state.busy = ''; render(); announce(meta);
          return meta;
        } catch (err) { fail(err); return null; }
      }
      /** The person's yes to a statement that may change something. @param {string} sql */
      const agrees = async (sql) => (await askSql(bridge.sourceLabel(state.source), sql)) === true;
      /** Own SQL against the source: SELECT shows the first rows; what may change something is approved first. */
      async function runSql(sql) {
        again = () => runSql(sql);
        state.sql = sql; state.sqlResult = null; state.error = ''; state.busy = 'sql'; render();
        try {
          state.sqlResult = await bridge.query(state.source, sql, { limit: PREVIEW });
        } catch (err) {
          if (!err || err.status !== 428) { fail(err); return; }
          state.busy = ''; render();
          if (!(await agrees(sql))) { state.sqlResult = { cancelled: true }; render(); return; }
          state.busy = 'sql'; render();
          try { state.sqlResult = await bridge.query(state.source, sql, { approved: true }); } catch (err2) { fail(err2); return; }
        }
        state.busy = '';
        if (state.sqlResult && state.sqlResult.affected !== undefined) shell.log(affected(state.sqlResult.affected), 'ok');
        render();
      }
      /** What a write changed: the rows, or that it ran when the database does not count them (DDL, a MongoDB pipeline's $out). */
      const affected = (n) => (Number(n) >= 0 ? t('bridge.sql.affected', { n: i18n.formatNumber(n) }) : t('bridge.sql.done'));
      async function importSql(name) {
        if (!state.sql.trim()) return null;
        again = () => importSql(name);
        state.busy = 'import'; render();
        try {
          const what = { sql: state.sql, name: (name || t('bridge.fetched.name')).trim() };
          const meta = await bridge.importTable(state.source, what).catch(async (err) => {
            if (!err || err.status !== 428 || !(await agrees(what.sql))) throw err;
            return bridge.importTable(state.source, { ...what, approved: true });
          });
          state.busy = ''; render(); announce(meta);
          return meta;
        } catch (err) { fail(err); return null; }
      }

      // ---- rendering ----
      function field(obj, name, labelKey, placeholder, options) {
        if (options) {
          const sel = /** @type {any} */ (h('dm-select', { label: t(labelKey), 'data-bridge-field': name }));
          sel.options = options.map((v) => ({ value: v, label: TLS_LABEL[v] ? `${t('bridge.tls.' + TLS_LABEL[v])} (${v})` : t('bridge.tls.' + v) }));
          if (!obj[name]) obj[name] = options[0];
          sel.value = obj[name];
          sel.addEventListener('change', () => { obj[name] = sel.value; });
          return sel;
        }
        const inp = /** @type {any} */ (h('dm-input', { label: t(labelKey), type: SECRET.has(name) ? 'password' : 'text', placeholder, 'data-bridge-field': name }));
        inp.value = obj[name] || '';
        inp.addEventListener('input', () => { obj[name] = inp.value; });
        inp.addEventListener('change', () => { obj[name] = inp.value; });
        return inp;
      }
      function connectionCard() {
        const connected = bridge.isConnected() && state.info;
        if (connected) {
          const info = state.info;
          return h('div', { class: 'dm-card dm-stack-sm' },
            h('div', { class: 'dm-row-wrap' },
              icons.icon('database', 18),
              h('span', { text: t('bridge.status', { name: info.name || t('bridge.title'), version: info.version || '', platform: info.platform || '' }) }),
              h('dm-badge', { kind: info.allowWrite ? 'warn' : null, text: info.allowWrite ? t('bridge.writable') : t('bridge.readonly') }),
              h('code', { class: 'dm-list-code', text: bridge.connection().url })),
            h('div', { class: 'dm-row-wrap' },
              state.persisted && !bridge.unsaved() ? null : basic.button({ label: t('api.key.save'), icon: 'save', size: 'sm', title: t('bridge.save.hint'), onClick: persist }),
              basic.button({ title: t('tip.bridge.off'), label: t('bridge.disconnect'), icon: 'x', size: 'sm', variant: 'ghost', onClick: disconnect })));
        }
        const urlIn = /** @type {any} */ (h('dm-input', { label: t('bridge.url'), placeholder: 'http://127.0.0.1:PORT' }));
        urlIn.value = state.url || '';
        urlIn.addEventListener('input', () => { state.url = urlIn.value; });
        const tokenIn = /** @type {any} */ (h('dm-input', { label: t('bridge.token'), type: 'password' }));
        const go = () => connect(urlIn.value, tokenIn.value);
        tokenIn.addEventListener('keydown', (e) => { if (/** @type {KeyboardEvent} */ (e).key === 'Enter') go(); });
        return h('div', { class: 'dm-card dm-stack' },
          h('h2', { text: t('bridge.connect.title') }),
          h('p', { class: 'dm-help', text: t('bridge.start.hint') }),
          h('pre', { class: 'dm-help-code', text: t('bridge.start.windows') }),
          h('pre', { class: 'dm-help-code', text: t('bridge.start.python') }),
          h('p', { class: 'dm-help', text: t('bridge.start.drivers') }),
          h('pre', { class: 'dm-help-code', 'data-bridge-pip': '', text: t('bridge.start.pip') }),
          h('div', { class: 'dm-form-grid' }, urlIn, tokenIn),
          h('div', { class: 'dm-row-wrap' },
            basic.button({ title: t('tip.bridge.on'), label: t('bridge.connect'), icon: 'database', variant: 'primary', loading: state.busy === 'connect', onClick: go }),
            state.persisted && !secrets.isUnlocked() ? basic.button({ label: t('api.key.unlock'), title: t('tip.key.unlock'), icon: 'lock', onClick: unlock }) : null));
      }
      /** What the bridge says about the driver of a kind: the one it connects with, or how to install the one that is missing. */
      function driverNote(kind) {
        const d = state.info && state.info.drivers ? state.info.drivers[kind] : null;
        if (!d) return null;
        const odbc = d.via === 'odbc';
        const command = 'pip install ' + (d.package || '');
        // `needs: 'python'`: the PowerShell bridge has no way to the database (MongoDB), only the Python bridge has.
        const text = d.ok ? (odbc ? t('bridge.driver.ok.odbc', { driver: d.version || d.name }) : t('bridge.driver.ok', { name: d.name, version: d.version ? ' ' + d.version : '' }))
          : d.needs === 'python' ? t('bridge.driver.python', { name: d.name, command }) : t(odbc ? 'bridge.driver.odbc' : 'bridge.driver.pip', { name: d.name, command });
        return h('p', { class: d.ok ? 'dm-help' : 'dm-warn', 'data-bridge-driver': d.ok ? 'ok' : 'missing', text });
      }
      function sourceCard() {
        const src = state.source;
        const inputs = (FIELDS[src.kind] || []).map(([name, labelKey, placeholder, options]) => {
          if (name === 'dsn' && state.sources && state.sources.dsns && state.sources.dsns.length) {
            const sel = /** @type {any} */ (h('dm-select', { label: t(labelKey) }));
            sel.options = [{ value: '', label: '–' }].concat(state.sources.dsns.map((d) => ({ value: d.name, label: d.driver ? `${d.name} (${d.driver})` : d.name })));
            sel.value = src.dsn || '';
            sel.addEventListener('change', () => { src.dsn = sel.value; });
            return sel;
          }
          return field(src, name, labelKey, placeholder, options);
        });
        return h('div', { class: 'dm-card dm-stack' },
          h('h2', { text: t('bridge.source.title') }),
          h('div', { class: 'dm-form-grid' }, inputs),
          driverNote(src.kind),
          src.kind === 'sqlserver' && state.info && state.info.platform === 'windows' ? h('p', { class: 'dm-help', text: t('bridge.field.user.hint') }) : null,
          // A bridge from before 2.17 pays no heed to the choice.
          src.kind === 'sqlserver' ? h('p', { class: older(state.info, 2, 17) ? 'dm-warn' : 'dm-help', 'data-bridge-tls': '', text: t(older(state.info, 2, 17) ? 'bridge.tls.old' : 'bridge.tls.sqlserver') }) : null,
          FILE_KINDS.has(src.kind) ? null : h('p', { class: 'dm-help', 'data-bridge-account': '', text: t('bridge.account') }),
          src.kind === 'dsn' && !state.sources ? h('div', null, basic.button({ title: t('tip.bridge.sources'), label: t('bridge.load.sources'), icon: 'list', size: 'sm', loading: state.busy === 'sources', onClick: loadSources })) : null,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ title: t('tip.bridge.tables'), label: t('bridge.tables.load'), icon: 'table', variant: state.preview ? 'default' : 'primary', loading: state.busy === 'tables', onClick: loadTables })));
      }
      function tablesCard() {
        const list = state.tables || [];
        return h('div', { class: 'dm-card dm-stack-sm dm-bridge-tables' },
          h('h2', { text: t('bridge.tables.title', { n: list.length }) }),
          list.length
            ? h('div', { class: 'dm-list' }, list.map((tb) => h('button', { type: 'button', class: 'dm-list-item', 'aria-current': state.table === tb.name ? 'true' : null, onclick: () => selectTable(tb.name) },
              h('span', { class: 'dm-list-main', text: tb.name }), tb.type && tb.type !== 'TABLE' ? h('dm-badge', { text: tb.type }) : null)))
            : h('p', { class: 'dm-help', text: t('bridge.tables.empty') }));
      }
      function resultTable(result) {
        const table = /** @type {any} */ (h('dm-table'));
        const cols = result.columns || [];
        table.setData({
          columns: cols.map((c) => ({ key: c.name, label: c.name, type: bridge.TYPES[c.type] || 'text' })),
          rowCount: (result.rows || []).length,
          rowProvider: async (start, count) => (result.rows || []).slice(start, start + count),
        });
        return h('div', { class: 'dm-table-wrap dm-bridge-result' }, table);
      }
      function previewCard() {
        const p = state.preview;
        const nameIn = /** @type {any} */ (h('dm-input', { label: t('bridge.import.name'), inline: true }));
        nameIn.value = state.name || state.table || '';
        nameIn.addEventListener('input', () => { state.name = nameIn.value; });
        return h('div', { class: 'dm-card dm-stack-sm dm-bridge-preview' },
          h('div', { class: 'dm-row-wrap' }, h('h2', { text: state.table }), h('dm-badge', { text: t('common.columns', { n: (p.columns || []).length }) }), h('span', { class: 'dm-help', text: t('bridge.preview.rows', { n: i18n.formatNumber((p.rows || []).length) }) })),
          resultTable(p),
          h('div', { class: 'dm-row-wrap' }, nameIn, basic.button({ title: t('tip.bridge.import'), label: t('bridge.import'), icon: 'download', variant: 'primary', loading: state.busy === 'import', onClick: () => importSelected(nameIn.value) })));
      }
      function sqlCard() {
        const q = QUERY[state.source.kind] || SQL_QUERY;
        const editor = /** @type {any} */ (h('dm-code', { language: q.language, placeholder: q.placeholder ? t(q.placeholder) : 'SELECT * FROM ...', 'data-bridge-query': q.language }));
        editor.value = state.sql;
        editor.addEventListener('dm-change', () => { state.sql = editor.value; });
        editor.addEventListener('dm-run', () => runSql(editor.value));
        const r = state.sqlResult;
        let out = null;
        if (r && r.cancelled) out = h('p', { class: 'dm-help', text: t('bridge.approve.cancelled') });
        else if (r && r.affected !== undefined) out = h('p', { class: 'dm-help', text: affected(r.affected) });
        else if (r) {
          const nameIn = /** @type {any} */ (h('dm-input', { label: t('bridge.import.name'), inline: true }));
          nameIn.value = t('bridge.fetched.name');
          out = h('div', { class: 'dm-stack-sm' }, resultTable(r), h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help', text: t('bridge.preview.rows', { n: i18n.formatNumber((r.rows || []).length) }) }), nameIn, basic.button({ title: t('tip.bridge.sql.import'), label: t('bridge.sql.import'), icon: 'download', loading: state.busy === 'import', onClick: () => importSql(nameIn.value) })));
        }
        return h('div', { class: 'dm-card dm-stack-sm dm-bridge-sql' },
          h('h2', { text: t(q.title) }),
          h('p', { class: 'dm-help', text: t(q.hint) }),
          bridge.unguarded(state.source) ? h('p', { class: 'dm-help', 'data-bridge-unguarded': '', text: t('bridge.sql.unguarded') }) : null,
          h('div', { class: 'dm-editor-wrap' }, editor),
          h('div', null, basic.button({ title: t('tip.bridge.sql'), label: t('bridge.sql.run'), icon: 'play', loading: state.busy === 'sql', onClick: () => runSql(editor.value) })),
          out);
      }
      /** Whether the last drawing was of a bridge that is connected. */ let was = false; /** The kind and the kinds last told. */ let told = '';
      function render() {
        if (destroyed) return;
        const connected = bridge.isConnected() && state.info;
        // The extension for Claude Desktop (extension/) is a way in for an AI chat and opens no databases.
        const databases = connected && !connected.extension;
        if (!!connected !== was) { was = !!connected; if (options.onConnected) options.onConnected(); }
        // The bridge that answered may have other kinds than those known before, and a remembered database has its own.
        const now = [state.source.kind].concat(kinds()).join(); if (now !== told) { told = now; if (options.onKinds) options.onKinds(); }
        replace(el,
          h('p', { class: 'dm-help', 'data-bridge-why': '', text: t('bridge.why') }),
          connectionCard(),
          state.error ? h('p', { class: 'dm-error', text: state.error }) : null, consentWay.button(state.error, () => again()),
          connected && !databases ? h('p', { 'data-bridge-chat-only': '', text: t('bridge.chat.only') }) : null,
          databases ? sourceCard() : null,
          connected && state.tables ? tablesCard() : null,
          connected && state.preview ? previewCard() : null,
          databases ? sqlCard() : null);
      }

      return { el, state, start, select, choose, kinds: () => (kinds().length ? kinds() : Object.keys(FIELDS)), destroy, render, connect, loadTables, selectTable, importSelected, runSql, importSql };
    }
    /** Whether a statement that is not a SELECT may be run in the source. @param {string} name @param {string} sql @returns {Promise<any>} */
    function askSql(name, sql) {
      return overlays.dialog.open({
        title: t('bridge.approve.title'), careful: 'bridge.sql',
        body: h('div', { class: 'dm-stack-sm' }, h('p', { text: t('bridge.approve.text', { name }) }), h('pre', { class: 'dm-help-code', text: sql })),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('bridge.approve.ok'), variant: 'primary', value: true, primary: true }],
      });
    }
    return { create, askSql, FIELDS };
  });
})();
