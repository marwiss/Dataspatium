// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Öppna i QGIS (PLAN 22 a, F160 b) against a fake bridge (api/bridge's transport; no program, no network): the button only
 * for a plan or map layers when the bridge found QGIS; what goes out (a plan's own GeoPackage from RITA PLAN while the dataset still
 * holds what it holds, else the plan written in Rita Detaljplan's model, which reads back the same; map layers a table per layer
 * with their ids); a question after each save with the objects before and after and a -wal warning; a yes as the undoable step
 * geo_edited with the original replaced, an undo that brings both back, and a plan's rows the file never held kept.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('bridge.url');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const i18n = D.require('ui/i18n');
  const bridge = D.require('api/bridge');
  const datasets = D.require('data/datasets');
  const plan = D.require('data/plan');
  const sqlite = D.require('engines/sqlite');
  const basic = D.require('ui/basic');
  const overlays = D.require('ui/overlays');
  const fixtures = D.require('tests/fixtures/ifc');
  const TOKEN = 'qgis-token';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(20); }
  }
  const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000))); return btoa(s); };
  const unb64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

  /** tools/db_bridge.py's /edit in memory, with QGIS found: `save` is QGIS saving, `wal` a -wal file left beside it. */
  function fakeBridge(edit) {
    const srv = { calls: [], edits: new Map(), seq: 0, edit: edit === undefined ? { freecad: false, bonsai: false, qgis: true } : edit };
    const json = (status, obj) => ({ ok: status >= 200 && status < 300, status, json: async () => obj });
    const shown = (e) => ({ id: e.id, app: e.app, name: e.name, path: 'C:\\Temp\\dataspatium-edit-x\\' + e.id + '\\' + e.name, state: e.closedBy ? 'closed' : 'open', closedBy: e.closedBy, saves: e.saves, mtime: e.mtime, size: e.bytes.length });
    srv.transport = async (url, init) => {
      const path = new URL(url).pathname;
      const body = init.body ? JSON.parse(init.body) : null;
      srv.calls.push({ path, method: init.method, body });
      if ((init.headers || {}).Authorization !== 'Bearer ' + TOKEN) return json(401, { error: 'Fel eller saknad token' });
      if (path === '/') return json(200, { name: 'Dataspatium-databasbrygga', version: '2.10.0', platform: 'windows', allowWrite: false, kinds: ['sqlite'], maxRows: 100000, fetch: true, commands: false, edit: srv.edit });
      if (path.startsWith('/edit')) {
        if (path === '/edit' && init.method === 'POST') {
          if (!srv.edit[body.app]) return json(409, { error: 'QGIS hittades inte på datorn. Starta bryggan med --qgis och sökvägen till programmet.' });
          const id = 'e' + (++srv.seq) + '-0000abcd';
          const e = { id, app: body.app, name: String(body.name).replace(/[^\w .-]+/g, '_'), bytes: unb64(body.bytes), saves: 0, mtime: null, closedBy: null, wal: 0 };
          srv.edits.set(id, e);
          return json(201, shown(e));
        }
        const m = /^\/edit\/([^/]+)(\/file|\/close)?$/.exec(path);
        const e = m ? srv.edits.get(decodeURIComponent(m[1])) : null;
        if (!e) return json(404, { error: 'Okänd redigering' });
        if (m[2] === '/close') { e.closedBy = 'app'; return json(200, Object.assign(shown(e), { removed: true })); }
        if (m[2] === '/file') return json(200, { name: e.name, saves: e.saves, mtime: e.mtime, size: e.bytes.length, wal: e.wal, bytes: b64(e.bytes) });
        return json(200, shown(e));
      }
      return json(404, { error: 'Okänd sökväg ' + path });
    };
    srv.save = (id, bytes, wal = 0) => { const e = srv.edits.get(id); e.bytes = bytes; e.wal = wal; e.saves++; e.mtime = '2026-11-29T20:0' + e.saves + ':00'; };
    return srv;
  }
  async function connect(srv) {
    bridge.setTransport(srv.transport);
    await bridge.disconnect();
    await bridge.connect('127.0.0.1:8731', TOKEN);
  }
  function context(answers, asked) {
    return {
      ui: { button: basic.button, toast: overlays.toast, dialog: { open: async (o) => { asked.push(o); return answers.length ? answers.shift() : false; }, confirm: async () => true } },
      shell: { log() {} },
    };
  }

  /** The real Rita Detaljplan files (tests/fixtures/plan-files): its GeoPackage and its delivery file to NGP. */
  async function ritaFiles() {
    const fx = D.require('tests/fixtures/plan-files');
    const entries = await D.require('platform/storage/zip').readZip(Uint8Array.from(atob(fx.dp.zip), (c) => c.charCodeAt(0)));
    const pick = (re) => { const [n, b] = Object.entries(entries).find(([k]) => re.test(k)); return new File([b], n.split('/').pop()); };
    return { gpkg: pick(/content\/[^/]+\.gpkg$/), json: pick(/content\/[^/]+\.json$/) };
  }
  /**
   * A GeoPackage changed with SQL, as QGIS would save it. The spatial index's triggers go first: sql.js has no rtree module, so a
   * row of a layer QGIS indexed cannot be removed with them (the app only reads such files).
   */
  async function changed(bytes, sql) {
    const engine = new sqlite.SqliteEngine();
    await engine.start();
    try {
      await engine.open(bytes.slice().buffer);
      const triggers = await engine.exec("select name from sqlite_master where type = 'trigger' and sql like '%rtree%'");
      for (const [name] of triggers[0] ? triggers[0].values : []) await engine.run(`drop trigger "${String(name).replace(/"/g, '""')}"`);
      for (const s of sql) await engine.run(s);
      return new Uint8Array(await engine.export());
    } finally { engine.terminate(); }
  }
  /** The rows a query gives on a GeoPackage. */
  async function query(bytes, sql) {
    const engine = new sqlite.SqliteEngine();
    await engine.start();
    try { await engine.open(bytes.slice().buffer); const r = await engine.exec(sql); return r[0] ? r[0].values : []; } finally { engine.terminate(); }
  }
  const created = [];
  const rowsOf = async (id) => plan.fromRows((await datasets.columns(id)).map((c) => c.name), await datasets.allRows(id));
  const sig = (r) => [r.objektid, r.objekttyp, r.beteckning, r.formulering, r.katalogreferens, r.varde].join('|');
  /** Two GeoJSON places close enough (a round trip through SWEREF 99 TM moves a coordinate by far less than a millimetre). */
  function near(a, b) {
    const flat = (g) => JSON.stringify(g.coordinates).match(/-?\d+(\.\d+)?(e-?\d+)?/g).map(Number);
    const x = flat(geoOf(a)); const y = flat(geoOf(b));
    return x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) < 1e-7);
  }
  const geoOf = (text) => { const g = D.require('data/geo').parseGeometry(text); return /^Multi/.test(g.type) ? g : { type: 'Multi' + g.type, coordinates: [g.coordinates] }; };

  test('qgis: the bridge offers QGIS for a plan and map layers, never for a model, and only when it found QGIS', async (assert) => {
    await D.ensure(['bearbeta']);
    const editApps = D.require('ui/bearbeta/edit-apps');
    const geoEdit = D.require('data/geo-edit');
    const { gpkg } = await ritaFiles();
    const ds = await D.require('io/importers/detaljplan').importGeoPackage(gpkg); created.push(ds.id);
    const model = await D.require('io/import').run(fixtures.ifcFile({ name: 'QGIS modell.ifc' }), { format: 'model' }, null, 'QGIS modell'); created.push(model.id);
    const ctx = context([], []);
    try {
      assert.ok(geoEdit.handles(ds) && !geoEdit.handles(model), 'a plan, not a model');
      await bridge.disconnect();
      assert.deepEqual(editApps.buttons(ctx, ds), [], 'no bridge, no button');
      const old = fakeBridge({ freecad: true, bonsai: true });
      await connect(old);
      assert.deepEqual(bridge.editPrograms(), { freecad: true, bonsai: true, qgis: false }, 'a bridge before 2.10.0 names no QGIS');
      assert.deepEqual(editApps.buttons(ctx, ds), [], 'and offers no QGIS');
      const srv = fakeBridge({ freecad: true, bonsai: true, qgis: true });
      await connect(srv);
      const open = editApps.buttons(ctx, ds);
      assert.equal(open.length, 1); assert.equal(open[0].getAttribute('data-edit-open'), 'qgis');
      assert.equal(open[0].getAttribute('label'), t('editapp.open', { app: 'QGIS' })); assert.ok(open[0].getAttribute('title'), 'with a tip');
      const forModel = editApps.buttons(ctx, model).map((b) => b.getAttribute('data-edit-open'));
      assert.deepEqual(forModel, ['freecad', 'bonsai'], 'a model keeps FreeCAD and Bonsai');
      let err = null;
      try { await editApps.start(ctx, model, 'qgis'); } catch (e) { err = e; }
      assert.ok(err && err.message === t('editapp.err.app'), 'QGIS is no program for a model');
      return 'ok';
    } finally { await bridge.disconnect(); bridge.setTransport(null); }
  }, 60000);

  test('qgis: a plan from RITA PLAN goes as its own GeoPackage while it holds the same, else written in Rita Detaljplan\'s model, which reads back the same', async (assert) => {
    await D.ensure(['bearbeta', 'export']);
    const geoEdit = D.require('data/geo-edit');
    const { gpkg, json } = await ritaFiles();
    const own = new Uint8Array(await gpkg.arrayBuffer());
    const ds = await D.require('io/importers/detaljplan').importGeoPackage(gpkg); created.push(ds.id);
    let out = await geoEdit.outgoing(ds.id);
    assert.equal(out.sent, 'original'); assert.equal(out.name, gpkg.name); assert.ok(!out.stale);
    assert.deepEqual(Array.from(out.bytes), Array.from(own), 'the file as it came');
    // Changed in the app: the original no longer holds the plan, so the app writes it.
    const handle = await datasets.ensureOpen(ds.id);
    await handle.engine.run("update data set beteckning = 'Ändrad' where objekttyp = 'anvandning' and rowid = (select min(rowid) from data where objekttyp = 'anvandning')");
    out = await geoEdit.outgoing(ds.id);
    assert.equal(out.sent, 'export'); assert.ok(out.stale, 'told'); assert.ok(/\.gpkg$/.test(out.name));
    // The plan from its delivery file (GeoJSON): written in Rita Detaljplan's model, read back with the same rows.
    const fromJson = await D.require('io/importers/detaljplan').importFile(json); created.push(fromJson.id);
    out = await geoEdit.outgoing(fromJson.id);
    assert.equal(out.sent, 'export');
    assert.deepEqual(out.styles.map((x) => x.layer), ['detaljplan', 'anvandning_yta', 'egenskap_yta', 'egenskap_linje', 'egenskap_punkt'], 'its layers\' styles');
    const { kind, parsed } = await D.require('io/importers/detaljplan').readGeoPackage(new File([out.bytes], out.name));
    assert.equal(kind, 'detaljplan', 'a GeoPackage in Rita Detaljplan\'s model');
    const before = await rowsOf(fromJson.id);
    assert.deepEqual(parsed.rows.map(sig).sort(), before.map(sig).sort(), 'the same objects, kinds, designations, formulations and values');
    for (const r of before) assert.ok(near(r.geometri, parsed.rows.find((x) => x.objektid === r.objektid).geometri), 'the same place for ' + r.objektid);
    assert.deepEqual([parsed.plan.namn, parsed.plan.status], [fromJson.plan.namn, fromJson.plan.status]);
    const found = await geoEdit.check(fromJson.id, out.bytes, { out });
    assert.deepEqual([found.before, found.after, found.kept, found.warnings], [before.length, before.length, 0, []], 'nothing to warn of');
    return 'ok';
  }, 60000);

  test('qgis: each save is asked about with its objects, a yes replaces the plan and its original as an undoable step, the rows the file never held stay', async (assert) => {
    await D.ensure(['bearbeta', 'recipes']);
    const editApps = D.require('ui/bearbeta/edit-apps');
    const recipes = D.require('data/recipes');
    const dsFiles = D.require('data/dataset-files');
    const { gpkg } = await ritaFiles();
    const own = new Uint8Array(await gpkg.arrayBuffer());
    const ds = await D.require('io/importers/detaljplan').importGeoPackage(gpkg); created.push(ds.id);
    const srv = fakeBridge();
    const answers = []; const asked = [];
    const ctx = context(answers, asked);
    editApps.setPace({ open: 25, closed: 25 });
    try {
      await connect(srv);
      const s = await editApps.start(ctx, ds, 'qgis');
      const sent = srv.calls.find((c) => c.path === '/edit' && c.method === 'POST').body;
      assert.deepEqual([sent.app, sent.name], ['qgis', gpkg.name], 'QGIS, the file\'s name');
      assert.deepEqual((sent.styles || []).map((x) => x.layer).sort(), ['anvandning_yta', 'detaljplan', 'egenskap_linje', 'egenskap_punkt', 'egenskap_yta'], 'a style in the app\'s symbols for each of the plan\'s layers (F168 a)');
      assert.deepEqual(Array.from(unb64(sent.bytes)), Array.from(own), 'the plan\'s own GeoPackage');
      assert.ok(editApps.session(ctx, ds).querySelector('[data-edit-state="open"]') && !editApps.buttons(ctx, ds).length, 'followed, and no second button');
      // QGIS saves: a provision's designation changed, and a provision removed with its area (alone, the area would stay as one
      // drawn without a provision).
      const before = await rowsOf(ds.id);
      const lone = (await query(own, 'select b.objektidentitet, b.tabell, b.yta from bestammelse b where (select count(*) from bestammelse c where c.tabell = b.tabell and c.yta = b.yta) = 1 order by b.rowid desc limit 1'))[0];
      const gone = { objektid: plan.normId(lone[0]) };
      const q = (v) => "'" + String(v).replace(/'/g, "''") + "'";
      const saved = await changed(own, [`update bestammelse set beteckning = 'QGIS' where rowid = (select min(rowid) from bestammelse where objektidentitet <> ${q(lone[0])})`,
        `delete from "${lone[1]}" where objektidentitet = ${q(lone[2])}`, `delete from bestammelse where objektidentitet = ${q(lone[0])}`]);
      answers.push(true);
      srv.save(s.id, saved, 4096);
      await waitFor(async () => (await datasets.get(ds.id)).rowCount === before.length - 1, 8000, 'the save taken in');
      assert.equal(asked.length, 1);
      assert.equal(asked[0].title, t('editapp.ask.title', { app: 'QGIS' })); assert.equal(asked[0].help, 'planer#öppna-i-qgis');
      const text = asked[0].body.textContent;
      assert.ok(text.includes(t('editapp.ask.text.geo', { app: 'QGIS', n: 1, size: i18n.formatBytes(saved.length), when: i18n.formatDateTime('2026-11-29T20:01:00'), name: ds.name, after: i18n.formatNumber(before.length - 1), before: i18n.formatNumber(before.length) })), 'with the objects before and after: ' + text);
      assert.ok(asked[0].body.querySelector('[data-edit-warnings]').textContent.includes(t('editapp.warn.wal')), 'changes left in a -wal file are told');
      const after = await rowsOf(ds.id);
      assert.ok(after.some((r) => r.beteckning === 'QGIS') && !after.some((r) => r.objektid === gone.objektid), 'the rows read from the saved file');
      const entry = (await datasets.log(ds.id)).filter((e) => e.details && e.details.op === 'geo_edited').slice(-1)[0] || {};
      assert.ok(entry.action === 'refresh' && entry.details.description === t('editapp.step.description', { app: 'QGIS' }), 'in the history');
      assert.ok(!(await recipes.steps(ds.id)).some((x) => x.op === 'geo_edited'), 'never in the recipe');
      const file = await dsFiles.read(ds.id, gpkg.name, 'original');
      assert.deepEqual(Array.from(file.bytes), Array.from(saved), 'the original is the saved file (what Ladda upp till CDE:ns geodata sends as the original)');
      assert.equal(Object.values((await datasets.get(ds.id)).plan.antal).reduce((n, v) => n + v, 0), before.length - 1, 'the plan\'s counts');
      await recipes.undo(ds.id);
      assert.deepEqual((await rowsOf(ds.id)).map(sig).sort(), before.map(sig).sort(), 'undone');
      assert.deepEqual(Array.from((await dsFiles.read(ds.id, gpkg.name, 'original')).bytes), Array.from(own), 'with its original');
      await editApps.end(s);
      assert.equal(editApps.of(ds.id), null);
      return 'ok';
    } finally { editApps.reset(); editApps.setPace(null); await bridge.disconnect(); bridge.setTransport(null); }
  }, 60000);

  test('qgis: a plan written by the app keeps the rows the file has no place for', async (assert) => {
    await D.ensure(['bearbeta', 'recipes', 'export']);
    const geoEdit = D.require('data/geo-edit');
    const { json } = await ritaFiles();
    const ds = await D.require('io/importers/detaljplan').importFile(json); created.push(ds.id);
    // An administrative provision, which Rita Detaljplan's model has no layer for.
    const handle = await datasets.ensureOpen(ds.id);
    await handle.engine.run("update data set objekttyp = 'administrativ' where rowid = (select max(rowid) from data where objekttyp = 'egenskap' or objekttyp = 'anvandning')");
    const admin = (await rowsOf(ds.id)).find((r) => r.objekttyp === 'administrativ');
    const out = await geoEdit.outgoing(ds.id);
    assert.ok(!out.sentIds.includes(admin.objektid), 'left out of the file');
    const found = await geoEdit.check(ds.id, out.bytes, { out });
    assert.equal(found.kept, 1); assert.deepEqual(found.warnings, [t('editapp.warn.kept.one')]);
    // Who reads meanwhile gets the rows before or after, never a plan without them (P-2620).
    const had = (await rowsOf(ds.id)).length; const seen = /** @type {number[]} */ ([]); let going = true; const looking = (async () => { while (going) seen.push((await rowsOf(ds.id)).length); })();
    await geoEdit.adopt(ds.id, out.bytes, { app: 'qgis', saves: 1, out }); going = false; await looking;
    const rows = await rowsOf(ds.id); assert.ok(seen.length > 2 && seen.every((n) => n === had || n === rows.length), JSON.stringify([had, rows.length, seen]));
    assert.ok(rows.some((r) => r.objektid === admin.objektid && r.objekttyp === 'administrativ'), 'kept as it was');
    assert.equal(rows.length, found.after);
    return 'ok';
  }, 60000);

  test('qgis: the documents, decisions and underlag changed in QGIS come back, what was removed goes, and what the app has beside them stays', async (assert) => {
    await D.ensure(['bearbeta', 'recipes', 'export', 'plan']);
    const geoEdit = D.require('data/geo-edit'); const planEdit = D.require('data/plan-edit'); const recipes = D.require('data/recipes');
    const { json } = await ritaFiles();
    const ds = await D.require('io/importers/detaljplan').importFile(json); created.push(ds.id);
    const link = (x) => `https://example.org/${x}.pdf`;
    await planEdit.setFacts(ds.id, { syfte: 'Bostäder', diarienummer: 'BN 1', datumAntagande: '2020-01-02', handlingar: [{ roll: 'planbeskrivning', namn: 'Beskrivningen', lank: link('b') }, { roll: 'plankarta', namn: 'Kartan', lank: link('k') }, { roll: 'övrigt', namn: 'Bilagan', lank: link('x') }, { roll: 'övrigt', lank: link('namnlös') }] });
    const info = async () => (await datasets.get(ds.id)).plan;
    const names = async () => (await info()).handlingar.map((d) => d.namn || d.lank);
    const before = await info();
    const out = await geoEdit.outgoing(ds.id);
    assert.equal(out.sent, 'export');
    // Saved unchanged: the plan's facts are as they were.
    await geoEdit.adopt(ds.id, out.bytes, { app: 'qgis', saves: 1, out });
    assert.deepEqual(Object.assign({}, await info(), { antal: 0 }), Object.assign({}, before, { antal: 0 }), 'nothing changed, nothing lost');
    // In QGIS: a document renamed, one removed, one added, and the decision's number and day; meanwhile the purpose in the app.
    const first = await changed(out.bytes, ["update dokument set namn = 'Plankartan' where namn = 'Kartan'", "delete from dokument where namn = 'Bilagan'", `insert into dokument (detaljplan, roll, namn, lank) select detaljplan, 'övrigt', 'Protokollet', '${link('p')}' from dokument limit 1`,
      "update beslutsinformation set diarienummerKommun = 'BN 2', datumAntagande = '2020-02-03'"]);
    await planEdit.setFacts(ds.id, { syfte: 'Bostäder och skola' });
    // The question says so beforehand (P-1332); a save that changes only objects says nothing of it.
    const told = (await geoEdit.check(ds.id, first, { out, base: out.bytes })).warnings;
    assert.ok(told.includes(t('editapp.warn.facts', { what: t('editapp.facts.documents') + ', ' + t('editapp.facts.decisions') })), told.join(' | '));
    assert.ok(!(await geoEdit.check(ds.id, out.bytes, { out, base: out.bytes })).warnings.some((w) => w.includes(t('editapp.facts.documents'))), 'nothing changed, nothing said');
    await geoEdit.adopt(ds.id, first, { app: 'qgis', saves: 2, out, base: out.bytes });
    assert.deepEqual(await names(), ['Beskrivningen', 'Plankartan', 'Protokollet', link('namnlös')], 'and the one the file had no place for');
    let now = await info();
    assert.deepEqual([now.diarienummer, now.datumAntagande, now.syfte, now.beteckning], ['BN 2', '2020-02-03', 'Bostäder och skola', before.beteckning]);
    // The next save, held against the one before: the document added is removed again.
    const second = await changed(first, ["delete from dokument where namn = 'Protokollet'"]);
    await geoEdit.adopt(ds.id, second, { app: 'qgis', saves: 3, out, base: first });
    assert.deepEqual(await names(), ['Beskrivningen', 'Plankartan', link('namnlös')]);
    // A file written anew without its table of documents takes none away.
    await geoEdit.adopt(ds.id, await changed(second, ['drop table dokument', "update beslutsinformation set diarienummerKommun = 'BN 3'"]), { app: 'qgis', saves: 4, out, base: second });
    now = await info();
    assert.deepEqual([now.handlingar.length, now.diarienummer, now.planbeskrivning], [3, 'BN 3', before.planbeskrivning]);
    await recipes.undo(ds.id);
    assert.equal((await info()).diarienummer, 'BN 2', 'undone');
    return 'ok';
  }, 60000);

  test('qgis: map layers go as their own GeoPackage, or as a table per layer with their ids, and come back into the same layers', async (assert) => {
    await D.ensure(['bearbeta', 'recipes', 'export']);
    const geoEdit = D.require('data/geo-edit');
    const dsFiles = D.require('data/dataset-files');
    const kinds = D.require('io/export-kinds');
    const pt = (x, y) => ({ type: 'Point', coordinates: [x, y] });
    const bytes = await kinds.writeGeoPackage({ srs: 3006, features: [
      { table: 'brunnar', geometryType: 'POINT', columns: [{ name: 'namn' }, { name: 'djup', type: 'number' }], rows: [{ geometry: pt(16.5, 59.37), values: ['B1', 4.5] }, { geometry: pt(16.51, 59.371), values: ['B2', 6] }] },
      { table: 'ledningar', geometryType: 'LINESTRING', columns: [{ name: 'dim', type: 'integer' }], rows: [{ geometry: { type: 'LineString', coordinates: [[16.5, 59.37], [16.51, 59.371]] }, values: [200] }] },
    ] });
    const file = new File([bytes], 'va.gpkg', { type: 'application/geopackage+sqlite3' });
    const ds = await D.require('data/plan-delivery').importLayers(file, {}, 'VA'); created.push(ds.id);
    let out = await geoEdit.outgoing(ds.id);
    assert.equal(out.sent, 'original');
    const saved = await changed(out.bytes, ["delete from brunnar where namn = 'B2'", "update ledningar set dim = 250"]);
    let found = await geoEdit.check(ds.id, saved, { out });
    assert.deepEqual([found.before, found.after], [3, 2]);
    await geoEdit.adopt(ds.id, saved, { app: 'qgis', saves: 1, out });
    let rows = await rowsOf(ds.id);
    assert.deepEqual(rows.map((r) => r.lager).sort(), ['brunnar', 'ledningar']);
    assert.equal(JSON.parse(rows.find((r) => r.lager === 'ledningar').egenskaper).dim, 250);
    assert.equal((await datasets.get(ds.id)).layers.lager.find((l) => l.namn === 'brunnar').antal, 1, 'the layers described anew');
    assert.deepEqual(Array.from((await dsFiles.read(ds.id, 'va.gpkg', 'original')).bytes), Array.from(saved), 'and the original replaced');
    // Without its original: a table per layer, the features' ids kept, back into the same layer and file.
    const handle = await datasets.ensureOpen(ds.id);
    await handle.engine.run(`delete from ${dsFiles.TABLE}`);
    const ids = rows.map((r) => r.lager + ':' + r.objektid).sort();
    out = await geoEdit.outgoing(ds.id);
    assert.equal(out.sent, 'export'); assert.deepEqual(Object.keys(out.map).sort(), ['brunnar', 'ledningar']);
    found = await geoEdit.check(ds.id, out.bytes, { out });
    assert.deepEqual([found.before, found.after, found.warnings], [2, 2, []]);
    await geoEdit.adopt(ds.id, out.bytes, { app: 'qgis', saves: 2, out });
    rows = await rowsOf(ds.id);
    assert.deepEqual(rows.map((r) => r.lager + ':' + r.objektid).sort(), ids, 'the same layers and ids');
    assert.ok(rows.every((r) => r.fil === 'va.gpkg'), 'in the file they came from');
    assert.equal(JSON.parse(rows.find((r) => r.lager === 'brunnar').egenskaper).djup, 4.5);
    return 'ok';
  }, 60000);

  // ---- the app's own symbols as QGIS layer styles (viz/plan-qml, F168 a) -------------------------------------------------
  const MAX_STYLE_BYTES = 2 * 1024 * 1024;
  /** A QML text parsed, with the bridge's own checks (tools/db_bridge.py styles_of): a layer's name, an XML text, the size. */
  function parsedStyle(assert, st) {
    assert.ok(/^[\w .-]{1,80}$/.test(st.layer) && st.qml.trimStart().startsWith('<') && new TextEncoder().encode(st.qml).length < MAX_STYLE_BYTES, 'as the bridge takes it: ' + st.layer);
    const doc = new DOMParser().parseFromString(st.qml, 'application/xml');
    assert.ok(!doc.querySelector('parsererror'), 'well formed: ' + st.layer);
    return doc;
  }
  const opt = (el, name) => { const o = el.querySelector(`:scope > Option > Option[name="${name}"]`); return o ? o.getAttribute('value') : null; };

  test('qgis: a detailed plan\'s layer styles are written from the app\'s symbols: a rule per colour, the patterns, the boundaries\' dashes, the circles of utfart and the designations', async (assert) => {
    const qml = D.require('viz/plan-qml');
    const symbols = D.require('viz/plan-symbols');
    const C = D.require('data/plan-catalog').COLORS;
    const rows = [
      { objektid: 'a', objekttyp: 'anvandning', beteckning: 'B', farg: 'Gul', formulering: 'Bostäder' },
      { objektid: 'b', objekttyp: 'anvandning', beteckning: 'GATA', farg: 'Ljusgrå', formulering: 'Gata' },
      { objektid: 'c', objekttyp: 'egenskap', beteckning: '', formulering: 'Marken får inte förses med byggnad.' },
      { objektid: 'd', objekttyp: 'egenskap', beteckning: 'e1', formulering: 'Marken får endast förses med komplementbyggnad.' },
      { objektid: 'e', objekttyp: 'egenskap', beteckning: 'n1', formulering: 'Utfart får inte finnas.' },
      { objektid: 'f', objekttyp: 'egenskap', beteckning: 'k\'s <&>', formulering: 'Marken får inte förses med byggnad.' },
    ];
    const styles = qml.detailedPlan(rows, () => null);
    assert.deepEqual(styles.map((x) => x.layer), ['detaljplan', 'anvandning_yta', 'egenskap_yta', 'egenskap_linje', 'egenskap_punkt']);
    const doc = Object.fromEntries(styles.map((x) => [x.layer, parsedStyle(assert, x)]));
    // The plan boundary: its dash and the dots along it, in pixels.
    const planLine = doc.detaljplan.querySelector('layer[class="SimpleLine"]');
    assert.equal(opt(planLine, 'customdash'), symbols.SPEC.line.plan.dash.join(';'), 'the plan boundary\'s dash');
    assert.equal(opt(planLine, 'customdash_unit'), 'Pixel');
    const dots = doc.detaljplan.querySelector('layer[class="MarkerLine"]');
    assert.deepEqual([opt(dots, 'interval'), opt(dots, 'offset_along_line')], [String(symbols.SPEC.line.plan.dot.interval), String(symbols.SPEC.line.plan.dot.offset)], 'the dots along it');
    // Uses: a rule per colour, filled with the app's shades; the use boundary; the designation in bold 15 px.
    const rules = Array.from(doc.anvandning_yta.querySelectorAll('rule[filter]')).filter((r) => r.getAttribute('filter') !== 'ELSE');
    assert.deepEqual(rules.map((r) => r.getAttribute('filter')), [`"farg" = 'Gul'`, `"farg" = 'Ljusgrå'`], 'a rule per colour');
    const fills = Array.from(doc.anvandning_yta.querySelectorAll('symbols > symbol')).map((sy) => opt(sy.querySelector('layer[class="SimpleFill"]'), 'color'));
    assert.equal(fills[0], qml.rgba(C.gul), 'B yellow as the app draws it');
    assert.equal(opt(doc.anvandning_yta.querySelector('layer[class="SimpleLine"]'), 'customdash'), symbols.SPEC.line.use.dash.join(';'), 'the use boundary\'s dash');
    const text = doc.anvandning_yta.querySelector('text-style');
    assert.ok(text.getAttribute('isExpression') === '1' && /"beteckning"/.test(text.getAttribute('fieldName')) && text.getAttribute('fieldName').includes("'1', '₁'"), 'the designation with its index below the line');
    assert.deepEqual([text.getAttribute('fontSize'), text.getAttribute('fontSizeUnit'), text.getAttribute('fontWeight')], [String(symbols.SIZE_BIG), 'Pixel', '75']);
    // Property areas: prickmark and korsmark as point patterns with the tiles' sizes; a designation with signs is escaped.
    const props = Array.from(doc.egenskap_yta.querySelectorAll('rule[filter]')).map((r) => r.getAttribute('filter'));
    assert.ok(props.some((f) => f.includes(`"symbol" ILIKE '%prickmark%'`) && f.includes(`"beteckning" = 'k''s <&>'`)), 'prickmark by the symbol or a designation, quoted: ' + props.join(' | '));
    assert.ok(props.some((f) => f.includes('korsmark') && f.includes(`"beteckning" = 'e1'`)), 'korsmark');
    const patterns = Array.from(doc.egenskap_yta.querySelectorAll('layer[class="PointPatternFill"]')).map((l) => opt(l, 'distance_x'));
    assert.deepEqual(patterns.sort(), [String(symbols.SPEC.pattern.kors.size), String(symbols.SPEC.pattern.prick.size)].sort(), 'the tiles\' sizes');
    assert.ok(new XMLSerializer().serializeToString(doc.egenskap_yta).includes('k&apos;s &lt;&amp;&gt;') || styles[2].qml.includes('k&apos;&apos;s &lt;&amp;&gt;'), 'escaped in the XML');
    // How areas meet (P-326): the lines are worked out from the file's own layers, a property area's in three kinds; the height in its romb.
    const generators = (d) => Array.from(d.querySelectorAll('symbols > symbol')).pop().querySelectorAll(':scope > layer[class="GeometryGenerator"]');
    const own = Array.from(generators(doc.egenskap_yta));
    const expr = own.map((l) => opt(l, 'geometryModifier'));
    assert.deepEqual(own.map((l) => opt(l, 'SymbolType')), ['Line', 'Line', 'Line', 'Marker'], 'egenskapsgräns, the sekundär one, the two together, and the height');
    assert.ok(expr.slice(0, 3).every((e) => /'detaljplan'/.test(e) && /'anvandning_yta'/.test(e) && /'bestammelse'/.test(e)), 'hidden under the plan\'s and the uses\' boundaries, the kind by the provisions');
    assert.ok(/intersection\(/.test(expr[2]) && !/intersection\(/.test(expr[0]), 'the two together where they meet');
    const dashes = own.slice(0, 3).map((l) => opt(l.querySelector('layer[class="SimpleLine"]'), 'customdash'));
    assert.deepEqual(dashes, ['prop', 'sec', 'both'].map((k) => symbols.SPEC.line[k].dash.join(';')), 'each with its own dash');
    assert.ok(own[3].querySelector('layer[class="EllipseMarker"]') && own[3].querySelector('layer[class="FontMarker"]'), 'the romb and its height');
    assert.equal(generators(doc.anvandning_yta).length, 1, 'a use\'s boundary, hidden under the plan\'s');
    // utfart: open circles every 50 px from 20 px in, on the line.
    const utfart = doc.egenskap_linje.querySelector('layer[class="MarkerLine"]');
    assert.deepEqual([opt(utfart, 'interval'), opt(utfart, 'offset_along_line')], [String(symbols.SPEC.circles.interval), String(symbols.SPEC.circles.offset)], 'utfart\'s circles');
    return 'ok';
  });

  test('qgis: a comprehensive plan\'s layer styles carry the plan view\'s fills, hatches, dashes and shapes, a rule per category on the table\'s own columns, and go to QGIS with the plan', async (assert) => {
    const qml = D.require('viz/plan-qml');
    const op = D.require('viz/op-symbols');
    const sq = (x) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, 59], [x + 0.01, 59], [x + 0.01, 59.01], [x, 59.01], [x, 59]]] });
    const T = (tema) => `innehall_op_${tema}_polygon`;
    const rows = [
      { objektid: 'u1', tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', anvandningsstatus: 'Pågående', lager: T('markochvattenanvandning'), geometrityp: 'Polygon', geometri: sq(15) },
      { objektid: 'u2', tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', anvandningsstatus: 'Ny', lager: T('markochvattenanvandning'), geometrityp: 'Polygon', geometri: sq(15.02) },
      { objektid: 'u3', tema: 'markochvattenanvandning', innehallstyp: 'Grönområde', anvandningsstatus: '', lager: T('markochvattenanvandning'), geometrityp: 'Polygon', geometri: sq(15.04) },
      { objektid: 'r1', tema: 'riksintressen', innehallstyp: 'Naturvård', lager: T('riksintressen'), geometrityp: 'Polygon', geometri: sq(15.06) },
      { objektid: 'p0', tema: 'plangeometri', innehallstyp: 'Plangeometri', lager: 'innehall_op_plangeometri', geometrityp: 'Polygon', geometri: sq(14.9) },
    ];
    const styles = qml.comprehensivePlan(rows, (r) => r.lager);
    assert.deepEqual(styles.map((x) => x.layer).sort(), [T('markochvattenanvandning'), T('riksintressen'), 'innehall_op_plangeometri'].sort());
    const doc = Object.fromEntries(styles.map((x) => [x.layer, parsedStyle(assert, x)]));
    const use = doc[T('markochvattenanvandning')];
    const filters = Array.from(use.querySelectorAll('rule[filter]')).map((r) => r.getAttribute('filter')).filter((f) => f !== 'ELSE');
    assert.equal(filters.length, 3, 'a rule per category: housing, new housing, green: ' + filters.join(' | '));
    assert.ok(filters.every((f) => f.includes('"innehallstyp_varde"') && f.includes('"anvandningsstatus"')), 'on the table\'s own columns');
    const housing = op.symbolOf(rows[0], 'polygon');
    assert.equal(opt(use.querySelector('symbols > symbol layer[class="SimpleFill"]'), 'color'), qml.rgba(housing.fill), 'housing filled as in the app');
    const newHousing = use.querySelectorAll('symbols > symbol')[1];
    const hatch = newHousing.querySelector('layer[class="LinePatternFill"]');
    assert.deepEqual([opt(hatch, 'angle'), opt(hatch, 'distance_unit'), opt(hatch, 'line_width')], ['135', 'Pixel', '1.1'], 'new use hatched as the app\'s tile');
    assert.ok(Math.abs(Number(opt(hatch, 'distance')) - op.TILE / Math.SQRT2) < 0.01, 'the tile\'s spacing');
    const ri = doc[T('riksintressen')];
    assert.ok(ri.querySelector('renderer-v2[type="singleSymbol"] layer[class="LinePatternFill"]'), 'one symbol for one category');
    const edge = doc.innehall_op_plangeometri.querySelector('layer[class="SimpleLine"]');
    assert.equal(opt(edge, 'customdash'), op.THEME.plangeometri.dash.join(';'), 'the boundary\'s dash');
    // A row's own colour, which the model has no column for: told by its id, and left out of its category's rule (P-326).
    const own = parsedStyle(assert, qml.comprehensivePlan([rows[0], Object.assign({}, rows[0], { objektid: 'u9' }), Object.assign({}, rows[0], { objektid: '{ABC-1}', farg: 'Blå' })], (r) => r.lager)[0]);
    const told = Array.from(own.querySelectorAll('rule[filter]')).map((r) => r.getAttribute('filter')).filter((f) => f !== 'ELSE');
    assert.equal(told.length, 2, told.join(' | '));
    assert.ok(/AND NOT .*'abc-1'/.test(told[0]) && told[0].includes('Bostadsbebyggelse'), 'the category without it: ' + told[0]);
    assert.ok(told[1].includes("IN ('abc-1')") && !told[1].includes('innehallstyp'), 'and the row by its id: ' + told[1]);
    assert.equal(opt(own.querySelectorAll('symbols > symbol')[1].querySelector('layer[class="SimpleFill"]'), 'color'), qml.rgba(op.symbolOf(Object.assign({}, rows[0], { farg: 'Blå' }), 'polygon').fill), 'in its own colour');
    // Through Öppna i QGIS: the export's tables, each layer's style named as the GeoPackage names it.
    const dsFiles = D.require('data/dataset-files');
    const cols = plan.OP_COLUMNS;
    const meta = await dsFiles.createDataset({ name: 'ÖP stil', kind: 'plan', columns: cols, rows: rows.map((o) => cols.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : '') : o[c.name]))), files: [], meta: { plan: { slag: 'oversiktsplan', namn: 'ÖP stil', crs: 'EPSG:3006' } } });
    created.push(meta.id);
    const out = await D.require('data/geo-edit').outgoing(meta.id);
    const tables = (await query(out.bytes, "select table_name from gpkg_contents where data_type = 'features'")).map((r) => r[0]);
    assert.ok(out.styles.length >= 3 && out.styles.every((x) => tables.includes(x.layer)), 'styles for the file\'s layers: ' + out.styles.map((x) => x.layer).join(', ') + ' in ' + tables.join(', '));
    return 'ok';
  }, 60000);

  test('qgis: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
