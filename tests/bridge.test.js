// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the database bridge client (api/bridge) and its view in Inhämta, against a fake bridge: connect and
 * token, tables, typed import, refresh through api/runner without storing passwords, read-only and approved
 * writes, and the SQL console running against the bridge.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('bridge.url', 'bridge.sources');
  const { test } = D.require('tests/harness');
  const i18n = D.require('ui/i18n');
  const t = i18n.t;
  const bridge = D.require('api/bridge');
  const runner = D.require('api/runner');
  const datasets = D.require('data/datasets');

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label);
      await wait(50);
    }
  }

  /** An in-memory bridge with one Access-like source and the protocol of tools/db-bridge.ps1. */
  function fakeBridge(options = {}) {
    const srv = { allowWrite: !!options.allowWrite, token: 'hemlig-token', calls: [] };
    srv.rows = [['0180', 'Stockholm', 984748, 0.094, '2024-12-31T00:00:00', true], ['1280', 'Malmö', 362133, 0.035, '2024-12-31T00:00:00', true], ['2580', 'Luleå', 79000, 0.008, '2024-12-31T00:00:00', false]];
    const columns = [{ name: 'Kod', type: 'String' }, { name: 'Namn', type: 'String' }, { name: 'Folkmangd', type: 'Int32' }, { name: 'Andel', type: 'Double' }, { name: 'Datum', type: 'DateTime' }, { name: 'Aktiv', type: 'Boolean' }];
    const json = (status, obj) => ({ ok: status >= 200 && status < 300, status, json: async () => obj });
    srv.transport = async (url, init) => {
      const u = new URL(url);
      const body = init.body ? JSON.parse(init.body) : {};
      srv.calls.push({ path: u.pathname, body });
      if ((init.headers || {}).Authorization !== 'Bearer ' + srv.token) return json(401, { error: 'Fel eller saknad token' });
      switch (u.pathname) {
        case '/': return json(200, { name: 'Dataspatium-databasbrygga', version: '2.3.0', platform: 'windows', allowWrite: srv.allowWrite, kinds: ['access', 'excel', 'sqlserver', 'dsn', 'odbc', 'oledb'], maxRows: 100000 });
        case '/sources': return json(200, { dsns: [{ name: 'Test-DSN', driver: 'SQLite3 ODBC Driver' }], drivers: ['SQLite3 ODBC Driver'], providers: [] });
        case '/tables':
          if (!body.source || !body.source.path) return json(500, { error: 'Ange sökvägen till Access-filen.' });
          return json(200, { tables: [{ name: 'Kommuner', type: 'TABLE' }, { name: 'Län', type: 'VIEW' }], count: 2, protection: srv.protection });
        case '/columns': return json(200, { columns: columns.map((c) => Object.assign({ nullable: true }, c)) });
        case '/rows': return json(200, { columns, rows: srv.rows.slice(0, body.limit || 100000), truncated: false });
        case '/query': {
          const sql = String(body.sql || '');
          const write = !/^\s*(select|with|values)\b/i.test(sql);
          if (write && !srv.allowWrite) return json(403, { error: 'Bryggan är skrivskyddad; starta med -AllowWrite för att tillåta ändringar' });
          if (write && !body.approved) return json(428, { error: 'Skrivning kräver användarens godkännande (approved: true)', sql });
          if (write) return json(200, { affected: srv.rows.length });
          // A read that could change something outside its transaction is asked about, and then answers with its rows (P-3203).
          if (/\bopenquery\b/i.test(sql) && !body.approved) return json(428, { error: 'Skrivning kräver användarens godkännande (approved: true)', sql });
          return json(200, { columns: columns.slice(0, 2), rows: srv.rows.map((r) => r.slice(0, 2)), truncated: false });
        }
        default: return json(404, { error: 'Okänd sökväg ' + u.pathname });
      }
    };
    return srv;
  }

  test('bridge: connect with a token, import a table with types, refresh without storing the password, writes need approval', async (assert) => {
    const srv = fakeBridge();
    bridge.setTransport(srv.transport);
    const created = [];
    try {
      await bridge.disconnect();
      let err = null;
      try { await bridge.connect('127.0.0.1:8731', 'fel'); } catch (e) { err = e; }
      assert.ok(err && err.status === 401 && err.message === t('bridge.err.token'), 'wrong token: ' + (err && err.message));
      assert.ok(!bridge.isConnected(), 'a failed connect leaves nothing behind');
      const calls = srv.calls ? srv.calls.length : 0;
      for (const far of ['192.168.1.20:8731', 'http://brygga.example', 'http://127.0.0.1.example', 'http://localhost.example:8731']) {
        err = null; try { await bridge.connect(far, 'hemlig-token'); } catch (e) { err = e; }
        assert.ok(err && err.message === t('bridge.err.openway', { host: far.replace('http://', '') }), 'http over the network is refused: ' + far + ': ' + (err && err.message));
      }
      assert.ok(!bridge.isConnected() && (srv.calls ? srv.calls.length : 0) === calls, 'the token was not sent there');
      const info = await bridge.connect('127.0.0.1:8731', 'hemlig-token');
      assert.equal(info.version, '2.3.0');
      assert.equal(bridge.connection().url, 'http://127.0.0.1:8731');
      assert.equal(await bridge.rememberedUrl(), 'http://127.0.0.1:8731', 'address remembered (not the token)');
      const source = { kind: 'access', path: 'C:\\Data\\test.accdb', password: 'pw' };
      const tables = await bridge.tables(source);
      assert.deepEqual(tables.map((x) => x.name), ['Kommuner', 'Län']);
      const preview = await bridge.rows(source, 'Kommuner', 2);
      assert.equal(preview.rows.length, 2);
      assert.equal(srv.calls[srv.calls.length - 1].body.source.password, 'pw', 'the password travels to the bridge');
      const meta = await bridge.importTable(source, { table: 'Kommuner', name: 'Kommuner via brygga' });
      created.push(meta.id);
      assert.equal(meta.rowCount, 3);
      const cols = await datasets.columns(meta.id);
      assert.deepEqual(cols.map((c) => c.name + ':' + c.type), ['Kod:text', 'Namn:text', 'Folkmangd:integer', 'Andel:number', 'Datum:datetime', 'Aktiv:boolean'], cols.map((c) => c.name + ':' + c.type).join(','));
      const rows = await datasets.query(meta.id, { limit: 1 });
      assert.equal(rows[0][0], '0180', 'codes stay text');
      assert.equal(meta.source.kind, 'bridge');
      assert.equal(meta.source.table, 'Kommuner');
      assert.ok(meta.source.source.hasSecrets, 'notes that a password is needed');
      assert.ok(!JSON.stringify(meta.source).includes('pw'), 'no secret in the dataset: ' + JSON.stringify(meta.source));
      assert.equal(bridge.sourceLabel(source), 'test.accdb');
      // Refresh through the runner: the bridge is asked again (the password from this session is reused), rows replaced.
      srv.rows.push(['0580', 'Linköping', 166000, 0.016, '2024-12-31T00:00:00', true]);
      const res = await runner.refreshDataset(meta.id);
      assert.equal(res.rows, 4);
      assert.equal((await datasets.get(meta.id)).rowCount, 4);
      const all = await runner.refreshAll();
      assert.ok(all.some((r) => r.id === meta.id && r.ok), 'refreshAll includes bridge datasets');
      // Writes: refused by a read-only bridge, approved statement by statement otherwise.
      let e2 = null;
      try { await bridge.query(source, "UPDATE Kommuner SET Namn = 'x'"); } catch (e) { e2 = e; }
      assert.ok(e2 && e2.status === 403 && e2.message === t('bridge.err.readonly'), 'read-only: ' + (e2 && e2.message));
      srv.allowWrite = true;
      let e3 = null;
      try { await bridge.query(source, "UPDATE Kommuner SET Namn = 'x'"); } catch (e) { e3 = e; }
      assert.ok(e3 && e3.status === 428, 'approval needed');
      const w = await bridge.query(source, "UPDATE Kommuner SET Namn = 'x'", { approved: true });
      assert.equal(w.affected, 4);
      const q = await bridge.query(source, 'SELECT Kod, Namn FROM Kommuner', { limit: 10 });
      assert.equal(q.rows.length, 4);
      // A connection string keeps everything but the password.
      const odbc = bridge.sanitize({ kind: 'odbc', connectionString: 'Driver={X};Server=s;Uid=u;Pwd=secret;' });
      assert.equal(odbc.connectionString, 'Driver={X};Server=s;Uid=u;Pwd=***;');
      assert.ok(odbc.hasSecrets);
      // A new session has no password: refresh explains instead of sending an empty one.
      await bridge.disconnect();
      assert.ok(!bridge.isConnected());
      let e4 = null;
      try { await bridge.tables({ kind: 'access', path: 'C:\\Data\\annan.accdb' }); } catch (e) { e4 = e; }
      assert.equal(e4 && e4.message, t('bridge.err.notconnected'));
      await bridge.connect('127.0.0.1:8731', 'hemlig-token');
      let e5 = null;
      try { await runner.refreshDataset(meta.id); } catch (e) { e5 = e; }
      assert.equal(e5 && e5.message, t('bridge.err.password', { name: meta.source.label }));
      return 'ok';
    } finally {
      bridge.setTransport(null);
      await bridge.disconnect();
      for (const id of created) await datasets.remove(id);
    }
  }, 30000);

  /** The Python bridge 2.7 with pg8000 installed and PyMySQL missing: drivers in GET /, a PostGIS table, and a driver that repeats the password. */
  function driverBridge(password) {
    const srv = { token: 'hemlig-token', calls: [] };
    const json = (status, obj) => ({ ok: status >= 200 && status < 300, status, json: async () => obj });
    const columns = [{ name: 'kod', type: 'String' }, { name: 'namn', type: 'String' }, { name: 'folkmangd', type: 'Int64' }, { name: 'geom', type: 'String' }];
    const rows = [['0180', 'Stockholm', 984748, 'SRID=4326;POINT(18.07 59.33)'], ['1280', 'Malmö', 362133, 'SRID=4326;POINT(13.0 55.6)']];
    const drivers = {
      mysql: { name: 'PyMySQL', ok: false, version: '', via: 'python', package: 'pymysql' }, mariadb: { name: 'PyMySQL', ok: false, version: '', via: 'python', package: 'pymysql' },
      postgres: { name: 'pg8000', ok: true, version: '1.31.2', via: 'python', package: 'pg8000' }, oracle: { name: 'python-oracledb', ok: false, version: '', via: 'python', package: 'oracledb' },
    };
    srv.transport = async (url, init) => {
      const u = new URL(url);
      const body = init.body ? JSON.parse(init.body) : {};
      srv.calls.push({ path: u.pathname, body });
      if ((init.headers || {}).Authorization !== 'Bearer ' + srv.token) return json(401, { error: 'Fel eller saknad token' });
      const src = body.source || {};
      if (u.pathname === '/') return json(200, { name: 'Dataspatium-databasbrygga', version: '2.7.0', platform: 'linux', allowWrite: false, kinds: ['sqlite', 'postgres'], drivers, maxRows: 100000 });
      if (src.kind === 'mysql' || src.kind === 'mariadb') return json(500, { error: 'MySQL och MariaDB kräver drivrutinen PyMySQL, som inte är installerad: pip install pymysql (och starta om bryggan)' });
      if (src.host === 'fel.example') return json(500, { error: `could not connect to fel.example as ${src.user} with password ${src.password}` });
      if (src.password !== password) return json(500, { error: 'password authentication failed' });
      if (u.pathname === '/tables') return json(200, { tables: [{ name: 'kommuner', type: 'TABLE' }, { name: 'plan.omraden', type: 'TABLE' }], count: 2 });
      if (u.pathname === '/rows') return json(200, { columns, rows: rows.slice(0, body.limit || 100000), truncated: false });
      return json(404, { error: 'Okänd sökväg ' + u.pathname });
    };
    return srv;
  }

  test('bridge: MySQL, MariaDB and PostgreSQL in the form with host, port, database and encryption; the password goes only to the bridge, is kept in api/secrets and never stored, logged or shown', async (assert) => {
    const PW = 'pg-Hemligt-4711';
    const idb = D.require('platform/storage/idb');
    const secrets = D.require('api/secrets');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    const srv = driverBridge(PW);
    bridge.setTransport(srv.transport);
    const created = [];
    const printed = [];
    const real = { log: console.log, error: console.error, warn: console.warn, info: console.info };
    const check = await idb.getSetting('api:secretcheck', null);
    let label = '';
    try {
      for (const k of Object.keys(real)) console[k] = (...a) => { printed.push(a.map((x) => (x && x.message) || String(x)).join(' ')); real[k](...a); };
      await bridge.disconnect();
      shell.activate('inhamta');
      const item = await waitFor(() => Array.from(root.querySelectorAll('.dm-pane-body .dm-list-item')).find((b) => b.textContent.includes(t('bridge.title'))), 5000, 'bridge source in the list');
      /** @type {HTMLElement} */ (item).click();
      const view = await waitFor(() => shell.modes.get('inhamta').bridgeView, 5000, 'bridge view');
      await waitFor(() => root.querySelector('.dm-center [data-bridge-pip]'), 3000, 'the drivers to install, before connecting');
      assert.equal(root.querySelector('.dm-center [data-bridge-pip]').textContent, 'pip install pymysql pg8000 oracledb pymongo');
      await view.connect('http://127.0.0.1:8731', 'hemlig-token');
      const center = /** @type {HTMLElement} */ (root.querySelector('.dm-center'));
      const kindSel = /** @type {any} */ (await waitFor(() => center.querySelector('[data-bridge-kind]'), 3000, 'the kind of source'));
      const values = kindSel.options.map((o) => o.value);
      assert.deepEqual(values, ['sqlite', 'postgres', 'mysql', 'mariadb', 'oracle'], 'MySQL and MariaDB offered although their driver is missing: ' + values.join(','));
      const choose = async (kind) => { kindSel.value = kind; kindSel.dispatchEvent(new Event('change')); return waitFor(() => center.querySelector('[data-bridge-kind]') !== kindSel || view.state.source.kind === kind, 2000, kind); };
      await choose('mysql');
      let note = center.querySelector('[data-bridge-driver]');
      assert.ok(note && note.getAttribute('data-bridge-driver') === 'missing' && note.textContent === t('bridge.driver.pip', { name: 'PyMySQL', command: 'pip install pymysql' }), 'the missing driver and how to install it: ' + (note && note.textContent));
      assert.equal(view.state.source.tls, 'preferred', 'MySQL encrypts when the server can, by default');
      const sel = /** @type {any} */ (center.querySelector('[data-bridge-kind]'));
      sel.value = 'postgres'; sel.dispatchEvent(new Event('change'));
      await waitFor(() => view.state.source.kind === 'postgres', 2000, 'postgres chosen');
      note = center.querySelector('[data-bridge-driver]');
      assert.equal(note && note.textContent, t('bridge.driver.ok', { name: 'pg8000', version: ' 1.31.2' }));
      const fieldsShown = Array.from(center.querySelectorAll('[data-bridge-field]')).map((e) => e.getAttribute('data-bridge-field'));
      assert.deepEqual(fieldsShown, ['host', 'port', 'database', 'user', 'password', 'sslmode']);
      assert.equal(/** @type {any} */ (center.querySelector('[data-bridge-field="password"]')).getAttribute('type'), 'password', 'the password is a password field');
      assert.deepEqual(/** @type {any} */ (center.querySelector('[data-bridge-field="sslmode"]')).options.map((o) => o.value), ['prefer', 'require', 'verify-full', 'verify-ca', 'disable']);
      const type = (name, value) => { const inp = /** @type {any} */ (center.querySelector(`[data-bridge-field="${name}"]`)); inp.value = value; inp.dispatchEvent(new Event('input')); };
      type('host', 'db.example'); type('port', '5432'); type('database', 'kommun'); type('user', 'läsare'); type('password', PW);
      await view.loadTables();
      assert.equal(root.querySelectorAll('.dm-center .dm-bridge-tables .dm-list-item').length, 2, 'two tables listed');
      const sent = srv.calls.filter((c) => c.path === '/tables').pop().body.source;
      assert.deepEqual(sent, { kind: 'postgres', sslmode: 'prefer', host: 'db.example', port: '5432', database: 'kommun', user: 'läsare', password: PW }, 'the source as the bridge reads it');
      label = bridge.sourceLabel(sent);
      assert.equal(label, 'db.example/kommun');
      assert.ok(secrets.get(bridge.secretId(sent)) && secrets.get(bridge.secretId(sent)).password === PW, 'the password is in api/secrets for the session');
      await view.selectTable('kommuner');
      const meta = await view.importSelected('Kommuner i PostGIS');
      created.push(meta.id);
      assert.equal(meta.rowCount, 2);
      assert.equal(meta.source.source.host, 'db.example');
      assert.ok(meta.source.source.hasSecrets && !('password' in meta.source.source), 'the dataset notes that a password is needed, without it');
      // The password is shown nowhere, stored nowhere in clear text and logged nowhere; a driver that repeats it is cut.
      view.state.source.host = 'fel.example';
      await view.loadTables();
      assert.ok(view.state.error.includes('***') && !view.state.error.includes(PW), 'the error without the password: ' + view.state.error);
      // A refused internet access has its way on, which does the same thing again (J139).
      const realTables = bridge.tables; let tried = 0;
      bridge.tables = async () => { tried++; throw new Error(t('consent.denied', { purpose: t('consent.purpose.databases') })); };
      try {
        await view.loadTables();
        const way = /** @type {HTMLElement} */ (root.querySelector('.dm-center [data-consent-way="databases"]'));
        assert.ok(way && tried === 1, 'the way on beside the error');
        way.click(); await waitFor(() => tried === 2, 3000, 'done again');
      } finally { bridge.tables = realTables; }
      view.state.source.host = 'db.example';
      assert.ok(bridge.unsaved(), 'a password typed this session is not yet saved');
      await idb.deleteSetting('api:secretcheck');
      await bridge.persist('lösenfras-prov');
      assert.ok(await secrets.isPersisted(bridge.secretId(sent)), 'saved with the connection, encrypted');
      assert.ok(!bridge.unsaved());
      const settings = JSON.stringify(await idb.listSettings(''));
      const everything = [settings, JSON.stringify(await datasets.get(meta.id)), JSON.stringify(await bridge.remembered()), shell.logList.textContent, root.textContent, printed.join('\n')].join('\n');
      assert.ok(!everything.includes(PW), 'the password is in no setting, dataset, list, log, page or console line');
      assert.ok(srv.calls.some((c) => c.body.source && c.body.source.password === PW), 'and it did go to the bridge');
      // The next session: the dataset is fetched again once the saved passwords are unlocked.
      secrets.lock();
      assert.ok(!secrets.get(bridge.secretId(sent)), 'locked: nothing in the session');
      let e1 = null;
      try { await runner.refreshDataset(meta.id); } catch (e) { e1 = e; }
      assert.ok(e1, 'without the password the refresh stops');
      await secrets.unlock('lösenfras-prov');
      const res = await runner.refreshDataset(meta.id);
      assert.equal(res.rows, 2, 'unlocked: fetched again with the saved password');
      // Disconnecting forgets the database passwords too, saved ones included.
      await bridge.disconnect();
      assert.ok(!(await secrets.isPersisted(bridge.secretId(sent))) && !secrets.get(bridge.secretId(sent)), 'forgotten on disconnect');
      return 'ok';
    } finally {
      Object.assign(console, real);
      bridge.setTransport(null);
      await bridge.disconnect();
      await idb.deleteSetting('api:secretcheck');
      if (check) await idb.setSetting('api:secretcheck', check);
      if (label) await bridge.forget(label);
      shell.activate('hantera');
      for (const id of created) await datasets.remove(id);
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }, 60000);

  test('bridge: a secret in a connection string or an address is masked and scrubbed whatever its name and its quotes are', async (assert) => {
    const of = (/** @type {string} */ connectionString) => bridge.sanitize({ kind: 'odbc', connectionString });
    for (const [given, kept] of [
      ['Provider=X;Jet OLEDB:Database Password=hemligt1;Mode=Read', 'Provider=X;Jet OLEDB:Database Password=***;Mode=Read'], ['Driver={X};Pwd={abcd;hemligt1};Server=s', 'Driver={X};Pwd=***;Server=s'],
      ['Password="abcd;hemligt1";Server=s', 'Password=***;Server=s'], ["Password='ab''cd;hemligt1';Server=s", 'Password=***;Server=s'], ['Server=s;Access Token=hemligt1', 'Server=s;Access Token=***'],
    ]) { const s = of(given); assert.equal(s.connectionString, kept); assert.ok(s.hasSecrets); }
    const plain = 'Server=s;Persist Security Info=False;Trusted_Connection=yes'; assert.deepEqual([of(plain).connectionString, of(plain).hasSecrets], [plain, undefined]);
    assert.equal(bridge.sanitize({ kind: 'mongodb', uri: 'mongodb://h/db?tls=true&tlsCertificateKeyFilePassword=hemligt1&x=1' }).uri, 'mongodb://h/db?tls=true&tlsCertificateKeyFilePassword=***&x=1');
    for (const uri of ['mongodb://h/?tlsCertificateKeyFilePassword=hemligt%201', 'mongodb://h/?authMechanismProperties=A:b,AWS_SESSION_TOKEN:hemligt%201']) assert.ok(!/hemligt/.test(bridge.scrub('failed with hemligt 1 and hemligt%201', { uri })), uri);
    for (const connectionString of ['Pwd={abcd;hemligt1};', 'Password="abcd;hemligt1"', 'Access Token=hemligt1']) assert.ok(!/hemligt1/.test(bridge.scrub('login abcd;hemligt1 failed', { connectionString })), connectionString);
    return 'ok';
  });

  test('bridge: a source with an account is advised to have one that can only read, and a read that the bridge asks about is imported after a yes', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    const srv = /** @type {any} */ (fakeBridge());
    bridge.setTransport(srv.transport);
    const labels = []; let made = null;
    try {
      await bridge.disconnect();
      shell.activate('inhamta');
      const item = await waitFor(() => Array.from(root.querySelectorAll('.dm-pane-body .dm-list-item')).find((b) => b.textContent.includes(t('bridge.title'))), 5000, 'bridge source in the list');
      /** @type {HTMLElement} */ (item).click();
      const view = await waitFor(() => shell.modes.get('inhamta').bridgeView, 5000, 'bridge view');
      await view.connect('http://127.0.0.1:8731', 'hemlig-token');
      const advice = () => root.querySelector('.dm-center [data-bridge-account]');
      view.state.source = { kind: 'access', path: 'C:\\Data\\skydd.accdb' }; view.render();
      assert.ok(!advice(), 'a file has no account');
      view.state.source = { kind: 'sqlserver', server: 'localhost', database: 'kommun' }; view.render();
      assert.equal(advice().textContent, t('bridge.account'));
      // Encryption to SQL Server: checked unless something else is chosen, in plain words, and an older bridge that cannot is named.
      const tls = root.querySelector('.dm-center [data-bridge-field="tls"]');
      assert.deepEqual([view.state.source.tls, tls.options.map((o) => o.value), tls.options[1].label], ['auto', ['auto', 'trust'], t('bridge.tls.trust')], 'the choice');
      const note = () => { const el = root.querySelector('.dm-center [data-bridge-tls]'); return [el.className, el.textContent]; };
      assert.deepEqual(note(), ['dm-warn', t('bridge.tls.old')], 'a bridge from before the choice');
      const was = view.state.info; view.state.info = { ...was, version: '2.17.0' }; view.render(); assert.deepEqual(note(), ['dm-help', t('bridge.tls.sqlserver')]); view.state.info = was; view.render();
      labels.push(bridge.sourceLabel(view.state.source));
      const answer = async (key) => {
        const b = await waitFor(() => Array.from(document.querySelectorAll('dialog[open] dm-button, dialog[open] button')).find((x) => x.textContent.trim() === t(key)), 5000, key);
        /** @type {HTMLElement} */ (b.querySelector('button') || b).click();
      };
      view.state.sql = "SELECT * FROM OPENQUERY(annan, 'SELECT 1')";
      let going = view.importSql('Nekad'); await answer('common.cancel');
      assert.equal(await going, null, 'nothing without a yes');
      assert.equal(view.state.error, t('bridge.err.approval'));
      going = view.importSql('Godkänd'); await answer('bridge.approve.ok');
      made = await going;
      assert.equal(made && made.rowCount, srv.rows.length, 'the rows of an approved read');
      return 'ok';
    } finally {
      bridge.setTransport(null);
      await bridge.disconnect();
      for (const label of labels) await bridge.forget(label);
      shell.activate('hantera');
      if (made) await datasets.remove(made.id);
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }, 60000);

  test('bridge: a database with neither read-only sessions nor transactions is told of beside the query, and only for that database', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    const srv = /** @type {any} */ (fakeBridge());
    bridge.setTransport(srv.transport);
    const labels = [];
    try {
      await bridge.disconnect();
      shell.activate('inhamta');
      const item = await waitFor(() => Array.from(root.querySelectorAll('.dm-pane-body .dm-list-item')).find((b) => b.textContent.includes(t('bridge.title'))), 5000, 'bridge source in the list');
      /** @type {HTMLElement} */ (item).click();
      const view = await waitFor(() => shell.modes.get('inhamta').bridgeView, 5000, 'bridge view');
      await view.connect('http://127.0.0.1:8731', 'hemlig-token');
      const told = () => root.querySelector('.dm-center .dm-bridge-sql [data-bridge-unguarded]');
      for (const [protection, shown] of /** @type {[string|undefined, boolean][]} */ ([['session', false], ['none', true], ['rollback', false], [undefined, false], ['none', true]])) {
        srv.protection = protection;
        view.state.source = { kind: 'access', path: 'C:\\Data\\skydd.accdb' };
        await view.loadTables();
        assert.equal(!!told(), shown, String(protection));
      }
      labels.push(bridge.sourceLabel(view.state.source));
      assert.equal(told().textContent, t('bridge.sql.unguarded'));
      view.state.source = { kind: 'access', path: 'C:\\Data\\annan.accdb' }; view.render();
      assert.ok(!told(), 'another database, not yet asked');
      return 'ok';
    } finally {
      bridge.setTransport(null);
      await bridge.disconnect();
      for (const label of labels) await bridge.forget(label);
      shell.activate('hantera');
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }, 60000);

  /**
   * The Python bridge 2.8 with PyMongo installed (or, with `srv.windows`, the PowerShell bridge, which sends MongoDB to the Python
   * bridge): a MongoDB source whose address holds the password, its collections and a JSON command.
   */
  function mongoBridge(password) {
    const srv = { token: 'hemlig-token', calls: [], windows: false };
    const json = (status, obj) => ({ ok: status >= 200 && status < 300, status, json: async () => obj });
    const columns = [{ name: '_id', type: 'String' }, { name: 'namn', type: 'String' }, { name: 'folkmangd', type: 'Int64' }, { name: 'plats', type: 'String' }];
    const rows = [['65a1b2c3d4e5f60718293a4b', 'Umeå', 130000, '{"lat":63.83,"lon":20.26}'], ['65a1b2c3d4e5f60718293a4c', 'Luleå', 79000, null]];
    srv.transport = async (url, init) => {
      const u = new URL(url);
      const body = init.body ? JSON.parse(init.body) : {};
      srv.calls.push({ path: u.pathname, body });
      if ((init.headers || {}).Authorization !== 'Bearer ' + srv.token) return json(401, { error: 'Fel eller saknad token' });
      if (u.pathname === '/') {
        const mongodb = srv.windows ? { name: 'PyMongo', ok: false, version: '', via: 'python', package: 'pymongo', needs: 'python' } : { name: 'PyMongo', ok: true, version: '4.10.1', via: 'python', package: 'pymongo' };
        return json(200, { name: 'Dataspatium-databasbrygga', version: '2.8.0', platform: srv.windows ? 'windows' : 'linux', allowWrite: false, kinds: srv.windows ? ['access', 'excel'] : ['sqlite', 'mongodb'], drivers: { mongodb }, maxRows: 100000 });
      }
      const src = body.source || {};
      // A driver that repeats the address it was given, password and all.
      if (!String(src.uri || '').includes(':' + password + '@')) return json(500, { error: 'Authentication failed for ' + src.uri });
      if (u.pathname === '/tables') return json(200, { tables: [{ name: 'kommuner', type: 'TABLE' }, { name: 'lan_vy', type: 'VIEW' }], count: 2 });
      if (u.pathname === '/rows') return json(200, { columns, rows: rows.slice(0, body.limit || 100000), truncated: false });
      if (u.pathname === '/query') { const cmd = JSON.parse(body.sql); return json(200, { columns: columns.slice(0, 2), rows: rows.filter((r) => !cmd.filter || r[1] === cmd.filter.namn).map((r) => r.slice(0, 2)), truncated: false }); }
      return json(404, { error: 'Okänd sökväg ' + u.pathname });
    };
    return srv;
  }

  test('bridge: MongoDB in the form with its address and database; a JSON command in place of SQL; the address\'s password goes only to the bridge and is masked everywhere else; the PowerShell bridge sends MongoDB to the Python bridge', async (assert) => {
    const PW = 'mongo-Hemligt-4711';
    const idb = D.require('platform/storage/idb');
    const secrets = D.require('api/secrets');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    const srv = mongoBridge(PW);
    bridge.setTransport(srv.transport);
    const created = [];
    let label = '';
    try {
      await bridge.disconnect();
      shell.activate('inhamta');
      const item = await waitFor(() => Array.from(root.querySelectorAll('.dm-pane-body .dm-list-item')).find((b) => b.textContent.includes(t('bridge.title'))), 5000, 'bridge source in the list');
      /** @type {HTMLElement} */ (item).click();
      const view = await waitFor(() => shell.modes.get('inhamta').bridgeView, 5000, 'bridge view');
      await view.connect('http://127.0.0.1:8731', 'hemlig-token');
      const center = /** @type {HTMLElement} */ (root.querySelector('.dm-center'));
      const kindSel = /** @type {any} */ (await waitFor(() => center.querySelector('[data-bridge-kind]'), 3000, 'the kind of source'));
      assert.ok(kindSel.options.some((o) => o.value === 'mongodb' && o.label === t('bridge.kind.mongodb')), 'MongoDB is offered');
      kindSel.value = 'mongodb'; kindSel.dispatchEvent(new Event('change'));
      await waitFor(() => view.state.source.kind === 'mongodb' && center.querySelector('[data-bridge-field="uri"]'), 2000, 'MongoDB chosen');
      assert.deepEqual(Array.from(center.querySelectorAll('[data-bridge-field]')).map((e) => e.getAttribute('data-bridge-field')), ['uri', 'database', 'user', 'password']);
      assert.equal(center.querySelector('[data-bridge-driver]').textContent, t('bridge.driver.ok', { name: 'PyMongo', version: ' 4.10.1' }));
      // The query card takes a JSON command.
      const card = center.querySelector('.dm-bridge-sql');
      assert.ok(card.querySelector('[data-bridge-query="json"]') && card.querySelector('h2').textContent === t('bridge.mongo.title'), 'a JSON command in place of SQL');
      const URI = `mongodb://läsare:${PW}@db.example:27017/kommun?authSource=admin`;
      const inp = /** @type {any} */ (center.querySelector('[data-bridge-field="uri"]'));
      inp.value = URI; inp.dispatchEvent(new Event('input'));
      await view.loadTables();
      assert.equal(root.querySelectorAll('.dm-center .dm-bridge-tables .dm-list-item').length, 2, 'the collections listed');
      const sent = srv.calls.filter((c) => c.path === '/tables').pop().body.source;
      assert.equal(sent.uri, URI, 'the address as typed goes to the bridge');
      label = bridge.sourceLabel(sent);
      assert.equal(label, 'db.example:27017/kommun', 'the hosts and the database, without the user and password');
      const kept = bridge.sanitize(sent);
      assert.ok(kept.uri === 'mongodb://läsare:***@db.example:27017/kommun?authSource=admin' && kept.hasSecrets, 'the password masked in what is kept: ' + kept.uri);
      assert.equal(secrets.get(bridge.secretId(sent)).uri, URI, 'the address with its password in api/secrets for the session');
      await view.selectTable('kommuner');
      const meta = await view.importSelected('Kommuner i MongoDB');
      created.push(meta.id);
      assert.equal(meta.rowCount, 2);
      assert.ok(meta.source.source.uri.includes(':***@') && meta.source.source.hasSecrets, 'the dataset notes that a password is needed, without it');
      // A JSON command, imported like own SQL.
      await view.runSql('{"find": "kommuner", "filter": {"namn": "Umeå"}}');
      assert.equal(view.state.sqlResult.rows.length, 1, 'the command ran');
      assert.equal(JSON.parse(srv.calls.filter((c) => c.path === '/query').pop().body.sql).find, 'kommuner');
      // A wrong password: the driver's message without it.
      const wrong = 'fel-Lösen-4711';
      view.state.source.uri = `mongodb://läsare:${wrong}@db.example/kommun`;
      await view.loadTables();
      assert.ok(view.state.error.includes('***') && !view.state.error.includes(wrong), 'the error without the password: ' + view.state.error);
      view.state.source.uri = URI;
      // Refreshed with the address from the session, and the password nowhere in the app.
      const res = await runner.refreshDataset(meta.id);
      assert.equal(res.rows, 2);
      assert.equal(srv.calls.filter((c) => c.path === '/rows').pop().body.source.uri, URI, 'the address with its password, filled in from api/secrets');
      const settings = JSON.stringify(await idb.listSettings(''));
      const everything = [settings, JSON.stringify(await datasets.get(meta.id)), JSON.stringify(await bridge.remembered()), shell.logList.textContent, root.textContent].join('\n');
      assert.ok(!everything.includes(PW), 'the password is in no setting, dataset, list, log or page');
      // The PowerShell bridge offers MongoDB only to say that the Python bridge reaches it.
      srv.windows = true;
      await view.connect('http://127.0.0.1:8731', 'hemlig-token');
      const sel = /** @type {any} */ (await waitFor(() => center.querySelector('[data-bridge-kind]'), 3000, 'the kind of source'));
      sel.value = 'mongodb'; sel.dispatchEvent(new Event('change'));
      const note = await waitFor(() => view.state.source.kind === 'mongodb' && center.querySelector('[data-bridge-driver]'), 2000, 'the note');
      assert.ok(note.getAttribute('data-bridge-driver') === 'missing' && note.textContent === t('bridge.driver.python', { name: 'PyMongo', command: 'pip install pymongo' }), 'the Python bridge named: ' + note.textContent);
      return 'ok';
    } finally {
      bridge.setTransport(null);
      await bridge.disconnect();
      if (label) await bridge.forget(label);
      shell.activate('hantera');
      for (const id of created) await datasets.remove(id);
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }, 60000);

  test('bridge: a refresh nobody watches (ask: false) asks nothing: refused unasked without the consent for databases kept, and run with it', async (assert) => {
    const srv = fakeBridge();
    bridge.setTransport(srv.transport);
    const consent = D.require('platform/consent');
    const created = [];
    const override = localStorage.getItem('dataspatium.consent');
    const kept = await D.require('tests/harness').consentKept('databases');
    const asked = [];
    try {
      await bridge.disconnect();
      await bridge.connect('127.0.0.1:8731', 'hemlig-token');
      const meta = await bridge.importTable({ kind: 'sqlite', path: 'C:\\Data\\start.sqlite' }, { table: 'Kommuner', name: 'Brygga vid start' });
      created.push(meta.id);
      localStorage.removeItem('dataspatium.consent');
      await consent.set('databases', null);
      consent.setAsker(async (purpose) => { asked.push(purpose); return { allow: true, remember: false }; });
      const calls = srv.calls.length;
      let err = null;
      try { await runner.refreshDataset(meta.id, { ask: false }); } catch (e) { err = e; }
      assert.ok(err && err.name === 'ConsentError' && err.reason === 'unattended' && err.purpose === 'databases', 'refused unasked: ' + (err && err.message));
      assert.deepEqual(asked, [], 'nothing asked');
      assert.equal(srv.calls.length, calls, 'and the bridge not called');
      await consent.set('databases', 'granted');
      const res = await runner.refreshDataset(meta.id, { ask: false });
      assert.equal(res.rows, 3, 'with the consent kept for good it runs');
      assert.deepEqual(asked, []);
      return 'ok';
    } finally {
      consent.setAsker(null);
      await consent.set('databases', kept);
      if (override !== null) localStorage.setItem('dataspatium.consent', override);
      bridge.setTransport(null);
      await bridge.disconnect();
      for (const id of created) await datasets.remove(id);
    }
  }, 30000);

  test('bridge: with the switch on, a service that refuses the browser is fetched through the bridge, and only then', async (assert) => {
    const http = D.require('api/http');
    const srv = fakeBridge();
    const inner = srv.transport;
    const relayed = [];
    const answer = (status, obj) => ({ ok: status >= 200 && status < 300, status, json: async () => obj });
    srv.transport = async (url, init) => {
      const path = new URL(url).pathname;
      if (path === '/') { const res = await inner(url, init); const info = await res.json(); return answer(res.status, Object.assign({}, info, { fetch: true, allowHosts: ['nocors.example'] })); }
      if (path !== '/fetch') return inner(url, init);
      if ((init.headers || {}).Authorization !== 'Bearer ' + srv.token) return answer(401, { error: 'Fel eller saknad token' });
      const b = JSON.parse(init.body);
      relayed.push(b);
      if (new URL(b.url).host !== 'nocors.example') return answer(403, { error: 'Värden ' + new URL(b.url).host + ' är inte tillåten. Starta bryggan med --allow-host ' + new URL(b.url).host + ' om du vill hämta från den.' });
      return answer(200, { status: 200, statusText: 'OK', headers: { 'content-type': 'application/json', link: '<https://nocors.example/data.json?page=2>; rel="next"' }, body: btoa('{"rader":[{"a":1}]}') });
    };
    // A service without CORS: the browser's fetch fails as it does for a missing CORS header, without any network.
    const realFetch = globalThis.fetch;
    globalThis.fetch = (input, init) => (/^https:\/\/(nocors|refused)\.example\//.test(String(input)) ? Promise.reject(new TypeError('Failed to fetch')) : realFetch(input, init));
    bridge.setTransport(srv.transport);
    try {
      await bridge.connect('127.0.0.1:8731', 'hemlig-token');
      await bridge.setRelay(false);
      await assert.throws(() => http.request({ url: 'https://nocors.example/data.json', retries: 0 }), /nocors\.example/);
      assert.equal(relayed.length, 0, 'off by default: nothing goes through the bridge');
      await bridge.setRelay(true);
      assert.ok(await bridge.canRelay(), 'on, with a bridge that can fetch');
      const res = await http.request({ url: 'https://nocors.example/data.json', method: 'POST', headers: { Authorization: 'Bearer nyckel', 'Content-Type': 'text/xml' }, body: '<FRAGA/>', retries: 0 });
      assert.ok(res.ok && res.status === 200, 'answered through the bridge');
      assert.equal(res.text, '{"rader":[{"a":1}]}');
      assert.ok(String(res.headers.get('Link')).includes('page=2'), 'the headers the app needs come along');
      assert.equal(relayed[0].url, 'https://nocors.example/data.json');
      assert.equal(relayed[0].method, 'POST');
      assert.equal(relayed[0].headers.Authorization, 'Bearer nyckel', 'the key goes to the bridge on this computer');
      assert.equal(atob(relayed[0].body), '<FRAGA/>', 'the body as base64');
      await assert.throws(() => http.request({ url: 'https://refused.example/x', retries: 0 }), /refused\.example.*--allow-host/);
      // The switch in Internetåtkomst shows the choice.
      const card = await D.require('ui/settings/network').networkCard({ ui: { icon: D.require('ui/icons').icon, button: D.require('ui/basic').button, toast: { show() {} } }, shell: { log() {} } }, () => {});
      const sw = /** @type {any} */ (card.querySelector('[data-bridge-relay]'));
      assert.ok(sw && sw.checked === true, 'the switch is on');
      return relayed.length + ' relayed';
    } finally {
      await bridge.setRelay(false);
      await bridge.disconnect();
      globalThis.fetch = realFetch;
      bridge.setTransport(null);
    }
  });

  test('bridge: Riksbanken needs the bridge, and its tables and the pages of the World Bank come through it', async (assert) => {
    const connectors = D.require('api/connectors');
    const reach = D.require('api/reach');
    const schema = D.require('api/schema');
    const rb = await connectors.get('riksbanken-swea');
    const wb = await connectors.get('worldbank');
    assert.ok(rb && wb, 'both presets');
    assert.equal(schema.validate(rb).length + schema.validate(wb).length, 0, 'both validate');
    assert.equal(reach.blocked(rb, 'file'), 'bridge'); assert.equal(reach.blocked(rb, 'web'), 'bridge');
    // The World Bank answers browsers again (Access-Control-Allow-Origin: *, measured with Origin null in November 2026); a
    // refused request of it still goes through the bridge when that is on.
    assert.equal(reach.blocked(wb, 'file'), null); assert.equal(reach.blocked(wb, 'web'), null);
    const srv = fakeBridge();
    const inner = srv.transport;
    const relayed = [];
    const answer = (status, obj) => ({ ok: status >= 200 && status < 300, status, json: async () => obj });
    srv.transport = async (url, init) => {
      const path = new URL(url).pathname;
      if (path === '/') { const res = await inner(url, init); return answer(res.status, Object.assign({}, await res.json(), { fetch: true })); }
      if (path !== '/fetch') return inner(url, init);
      const b = JSON.parse(init.body);
      relayed.push(b.url);
      const u = new URL(b.url);
      const page = Number(u.searchParams.get('page') || '1');
      const data = u.host === 'api.riksbank.se' ? [{ date: '2026-11-02', value: 1.75 }, { date: '2026-11-03', value: 1.75 }]
        : [{ page, pages: 2 }, [{ country: { id: page === 1 ? 'SE' : 'NO' }, date: '2024', value: page === 1 ? 10587710 : 5572279 }]];
      return answer(200, { status: 200, statusText: 'OK', headers: { 'content-type': 'application/json' }, body: btoa(JSON.stringify(data)) });
    };
    const realFetch = globalThis.fetch;
    globalThis.fetch = (input, init) => (/^https:\/\/api\.(riksbank\.se|worldbank\.org)\//.test(String(input)) ? Promise.reject(new TypeError('Failed to fetch')) : realFetch(input, init));
    bridge.setTransport(srv.transport);
    try {
      await bridge.connect('127.0.0.1:8731', 'hemlig-token');
      await bridge.setRelay(true);
      const t1 = await runner.fetchTable(rb, rb.endpoints.find((e) => e.id === 'observationer'), { seriesId: 'SECBREPOEFF', from: '2026-11-01' });
      assert.equal(t1.rows.length, 2, 'the observations');
      assert.ok(/^https:\/\/api\.riksbank\.se\/swea\/v1\/Observations\/SECBREPOEFF\/2026-11-01\/?$/.test(relayed[0]), relayed[0]);
      const t2 = await runner.fetchTable(wb, wb.endpoints.find((e) => e.id === 'indikator'), { country: 'SE;NO', indicator: 'SP.POP.TOTL' });
      assert.equal(t2.rows.length, 2, 'both pages');
      assert.ok(relayed.some((u) => /\/country\/SE;NO\/indicator\/SP\.POP\.TOTL\?.*page=2/.test(u)), relayed.join(' '));
      return relayed.length + ' relayed';
    } finally {
      await bridge.setRelay(false);
      await bridge.disconnect();
      globalThis.fetch = realFetch;
      bridge.setTransport(null);
    }
  });

  test('bridge: the Inhämta view connects, lists tables, previews and imports; the SQL console runs against the bridge', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    const srv = fakeBridge();
    bridge.setTransport(srv.transport);
    const created = [];
    try {
      await bridge.disconnect();
      shell.activate('inhamta');
      const item = await waitFor(() => Array.from(root.querySelectorAll('.dm-pane-body .dm-list-item')).find((b) => b.textContent.includes(t('bridge.title'))), 5000, 'bridge source in the list');
      /** @type {HTMLElement} */ (item).click();
      const view = await waitFor(() => shell.modes.get('inhamta').bridgeView, 5000, 'bridge view');
      await waitFor(() => root.querySelector('.dm-center .dm-bridge') && root.textContent.includes(t('bridge.start.windows')), 3000, 'connection card with the start command');
      await view.connect('http://127.0.0.1:8731', 'hemlig-token');
      assert.ok(view.state.info && root.textContent.includes(t('bridge.readonly')), 'connected and marked read-only');
      assert.ok(root.querySelector('.dm-right').textContent.includes(t('bridge.help.connected')), 'the inspector no longer asks for the bridge to be started (J101)');
      // J101: unlocked after a new start, a form for a kind this bridge does not have gives way to its first one.
      const secrets = D.require('api/secrets'); const conn = secrets.get(bridge.ID); const was = { unlock: secrets.unlock, open: secrets.isUnlocked };
      try {
        await bridge.disconnect(); view.state.info = null; view.state.persisted = true; view.state.source = { kind: 'mysql' };
        secrets.isUnlocked = () => false; secrets.unlock = async () => { secrets.set(bridge.ID, conn); };
        view.render(); assert.ok(root.querySelector('.dm-right').textContent.includes(t('bridge.help.short')), 'asked to start the bridge again');
        const open = Array.from(root.querySelectorAll('.dm-bridge dm-button')).find((b) => b.getAttribute('label') === t('api.key.unlock')); open.querySelector('button').click();
        const dlg = await waitFor(() => document.querySelector('dialog[open] .dm-dialog-actions') && document.querySelector('dialog[open]'), 3000, 'the passphrase');
        /** @type {any} */ (dlg.querySelector('dm-input')).value = 'lösenfras-prov'; /** @type {any} */ (dlg.querySelector('.dm-dialog-actions dm-button[variant="primary"] button')).click();
        await waitFor(() => view.state.info, 5000, 'the bridge answered');
        assert.equal(view.state.source.kind, 'access', 'the first kind of the bridge');
        assert.ok(root.querySelector('.dm-right').textContent.includes(t('bridge.help.connected')), 'and the inspector goes on');
      } finally { secrets.unlock = was.unlock; secrets.isUnlocked = was.open; }
      view.state.source = { kind: 'access', path: 'C:\\Data\\test.accdb' };
      await view.loadTables();
      assert.equal(root.querySelectorAll('.dm-center .dm-bridge-tables .dm-list-item').length, 2, 'two tables listed');
      assert.deepEqual(bridge.getCurrent(), { kind: 'access', path: 'C:\\Data\\test.accdb' }, 'the source is current for the SQL console');
      await view.selectTable('Kommuner');
      await waitFor(() => root.querySelectorAll('.dm-center .dm-bridge-preview dm-table .dm-tr').length === 3, 5000, 'preview rows');
      const meta = await view.importSelected('Via vyn');
      created.push(meta.id);
      assert.equal(meta.name, 'Via vyn');
      assert.equal(meta.rowCount, 3);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 3000, 'dataset in the store');
      // Own SQL in the view, and an UPDATE that is refused while the bridge is read-only.
      await view.runSql('SELECT Kod, Namn FROM Kommuner');
      assert.equal(view.state.sqlResult.rows.length, 3);
      await view.runSql("UPDATE Kommuner SET Namn = 'x'");
      assert.equal(view.state.error, t('bridge.err.readonly'));
      // The SQL console in Analysera offers the bridge as a target and shows its rows without a selected dataset.
      shell.store.set({ selectedId: null });
      const mode = shell.modes.get('analysera');
      mode.setSqlTarget('bridge');
      shell.activate('analysera');
      shell.store.set({ pendingCode: { lang: 'sql', code: 'SELECT Kod, Namn FROM Kommuner', run: true } });
      await waitFor(() => { const r = shell.store.get().lastRun; return r && r.lang === 'sql' && r.ok; }, 10000, 'SQL run against the bridge');
      const sel = await waitFor(() => root.querySelector(`.dm-center dm-select[aria-label="${t('sql.target')}"]`), 3000, 'target select');
      assert.equal(/** @type {any} */ (sel).value, 'bridge');
      await waitFor(() => root.querySelectorAll('.dm-center .dm-sql-result dm-table .dm-tr').length === 3, 5000, 'three rows in the console');
      assert.equal(mode.sqlTarget, 'bridge');
      mode.setSqlTarget('local');
      return 'ok';
    } finally {
      bridge.setTransport(null);
      await bridge.disconnect();
      shell.activate('hantera');
      for (const id of created) await datasets.remove(id);
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }, 40000);
})();
