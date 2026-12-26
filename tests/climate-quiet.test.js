// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A view that shows a climate figure never holds up the drawing (analysis/climate-external): the walls are read once the model has stood
 * still, only while such a view is open, a storey at a time and behind everything else Python is asked for. Until then what was read last
 * counts, and the view says so. The model and the values are made up. With the real Pyodide (`?python=1` or cached components) the reading
 * by storeys gives the same as the whole one, and the times are told: how long it takes, and how long a step made meanwhile waits; `?quiet=large` adds a model of 1780 walls and 26 MB.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets'); const small = D.require('tests/fixtures/small-ifc'); const t = D.require('ui/i18n').t;
  const created = /** @type {string[]} */ ([]); const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (/** @type {() => any} */ fn, /** @type {string} */ what, ms = 10000) => { const end = Date.now() + ms; while (!await fn()) { if (Date.now() > end) throw new Error('waited for ' + what); await wait(10); } };
  const wantReal = () => /[?&]python=1\b/.test(location.search);

  /** A house of rooms, 4 m square, `nx` by `ny` on each storey, whose walls do not say IsExternal; `sets` sets of properties on each wall make the file larger. */
  function block(storeys, nx, ny, sets = 0) {
    const s = small.start({ name: 'Kvarteret.ifc', storeys: Array.from({ length: storeys }, (_x, i) => 'Plan ' + (i + 1)) }); const along = s.add('IFCDIRECTION((0.,1.,0.))'); const up = s.add('IFCDIRECTION((0.,0.,1.))');
    s.storeys.forEach((storey, n) => {
      const items = []; const z = n * 3;
      const wall = (x, y, turned) => { const at = turned ? s.add(`IFCLOCALPLACEMENT($,#${s.add(`IFCAXIS2PLACEMENT3D(#${s.add(`IFCCARTESIANPOINT((${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}))`)},#${up},#${along})`)})`) : s.place(x, y, z);
        const id = s.add(`IFCWALL('${s.G()}',$,'V ${n + 1}-${items.length + 1}',$,$,#${at},#${s.box(4, 0.2, 2.8, true)},$,$)`); items.push(id);
        for (let k = 0; k < sets; k++) s.properties([id], 'Prov_' + k, { Rad: `IFCLABEL('${'x'.repeat(60)} ${id}')`, Tal: `IFCREAL(${k}.5)` }); };
      for (let y = 0; y <= ny; y++) for (let x = 0; x < nx; x++) wall(x * 4 + 2, y * 4, false);
      for (let x = 0; x <= nx; x++) for (let y = 0; y < ny; y++) wall(x * 4, y * 4 + 2, true);
      items.push(s.add(`IFCSLAB('${s.G()}',$,'Tak ${n + 1}',$,$,#${s.place(nx * 2, ny * 2, z + 2.8)},#${s.box(nx * 4 + 0.2, ny * 4 + 0.2, 0.2)},$,.FLOOR.)`)); s.contain(storey, items);
    });
    return s.text();
  }
  const read = async (/** @type {string} */ text, /** @type {string} */ name) => { const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); created.push(ds.id); return ds.id; };

  /** The app's Python as a stub whose readings are counted; `gate` holds a reading until it is let go. */
  async function stubbed(fn) {
    await D.ensure(['engines', 'analysera', 'kontrollera', 'bearbeta']); const { bridge } = D.require('data/python-bridge'); const external = D.require('analysis/climate-external'); const climate = D.require('analysis/climate'); const real = [bridge.state, bridge.runIfcTopology, bridge.runIfcTopologyBehind]; const pause = external.quiet.pause;
    const py = { behind: 0, whole: 0, stopped: 0, gate: /** @type {Promise<any>|null} */ (null), fail: /** @type {any} */ (null), walls: /** @type {number[]} */ ([]) }; const answer = () => [{ closed: true, external: [{ wall: py.walls[0] }], rooms: [{ walls: py.walls }] }];
    bridge.runIfcTopology = async () => { py.whole++; return answer(); };
    bridge.runIfcTopologyBehind = async (_bytes, wanted) => { py.behind++; if (py.fail) throw py.fail; if (py.gate) await py.gate; if (!wanted()) { py.stopped++; throw Object.assign(new Error('stopped'), { name: 'AbortError' }); } return answer(); };
    bridge.state = 'ready'; external.quiet.pause = 400; const el = document.createElement('div'); document.body.append(el);
    try {
      const id = await read(block(1, 1, 1), 'Stilla ' + created.length); py.walls = (await climate.gather(id)).elements.filter((/** @type {any} */ e) => /wall/i.test(e.cls)).map((/** @type {any} */ e) => e.id); const recipes = D.require('data/recipes'); let n = 0;
      return await fn({ id, py, external, el, bridge, step: () => recipes.apply(id, 'set_label', { column: 'namn', label: 'Namn ' + (++n) }), view: async () => (await external.decide(id, await climate.gather(id), null)).outside, asked: async () => (await external.decide(id, await climate.gather(id), null, { read: true })).outside });
    } finally { el.remove(); external.quiet.pause = pause; [bridge.state, bridge.runIfcTopology, bridge.runIfcTopologyBehind] = real; }
  }

  test('climate quiet: ten quick steps give one reading, behind an open view and after a pause, and what was read before counts until then', async (assert) => stubbed(async ({ id, py, external, el, step, view }) => {
    let drawn = 0; let open = false; const show = () => external.watch(id, el, { alive: () => open, done: () => { drawn++; } });
    const none = await view(); assert.deepEqual([none.why, none.unknown], ['topology_waits', 4]); await wait(700); assert.equal(py.behind, 0, 'no open view, no reading');
    open = true; show(); await view(); await until(() => drawn === 1, 'the first reading'); assert.deepEqual([py.behind, py.whole, (await view()).why, (await view()).topology], [1, 0, null, 4], 'read once, and then it stands');
    for (let i = 0; i < 10; i++) { await step(); const now = await view(); assert.deepEqual([now.why, now.topology], ['topology_earlier', 4], 'the answer before the step, said to be so'); assert.ok(external.note(now) === t('climate.external.topology_earlier') && !/climate\./.test(external.note(now))); }
    assert.equal(py.behind, 1, 'nothing is read while the steps come'); await until(() => drawn === 2, 'the reading after the steps'); await wait(900); assert.deepEqual([py.behind, py.whole, drawn, (await view()).why], [2, 0, 2, null], 'ten steps, one reading');
    await step(); await view(); open = false; await wait(900); assert.equal(py.behind, 2, 'closed before the pause was over');
  }), 120000);

  test('climate quiet: a new step ends the reading, an answer that is asked for is read at once, and a refusal is told once', async (assert) => stubbed(async ({ id, py, external, el, step, view, asked, bridge }) => {
    let drawn = 0; external.watch(id, el, { alive: () => true, done: () => { drawn++; void view(); } }); let go = () => {}; py.gate = new Promise((r) => { go = () => r(null); });
    await view(); await until(() => py.behind === 1, 'the reading'); await step(); await view(); await wait(100); go(); py.gate = null; await until(() => drawn === 1, 'the reading of the model as it became'); assert.deepEqual([py.behind, py.stopped], [2, 1]);
    await step(); const now = await asked(); assert.deepEqual([now.why, now.topology, py.whole], [null, 4, 1], 'a command waits for the walls'); assert.equal(drawn, 2, 'and the view has them too'); await wait(700); assert.equal(py.behind, 2, 'not read again');
    // While Python has something else to do nothing is begun, and nothing at all when it has stopped.
    await step(); bridge.state = 'busy'; await view(); await wait(900); assert.equal(py.behind, 2); bridge.state = 'ready'; await until(() => py.behind === 3 && drawn === 3, 'Python free');
    bridge.state = 'idle'; await step(); assert.equal((await view()).why, 'python_not_running'); bridge.state = 'ready';
    py.fail = Object.assign(new Error('no'), { name: 'ConsentError' }); await view(); await until(() => drawn === 4, 'the refusal'); assert.equal((await view()).why, 'packages_not_fetched'); await wait(1200); assert.deepEqual([py.behind, drawn], [4, 4], 'not asked for again by itself');
    py.fail = new Error('walls'); await step(); await view(); await until(() => drawn === 5, 'the fault'); assert.equal((await view()).why, 'topology_failed'); await wait(700); assert.equal(py.behind, 5);
    // The person writes in the view: it is drawn anew when they have left the field.
    py.fail = null; const field = document.createElement('input'); el.append(field); field.focus(); await step(); await view(); await until(() => py.behind === 6, 'the reading'); await wait(300); const typing = document.activeElement === field; if (typing) assert.equal(drawn, 5); field.blur(); await until(() => drawn === 6, 'drawn after the field');
  }), 120000);

  test('climate quiet: Python reads one storey at a time, and what the person does goes in between', async (assert) => {
    await D.ensure(['engines']); const { PythonBridge } = D.require('data/python-bridge'); const catalog = D.require('engines/python/catalog'); const real = catalog.ensurePackages; catalog.ensurePackages = async () => ({ packages: [], assets: [] }); const did = /** @type {string[]} */ ([]); let gone = false;
    const fake = { version: '3', handlers: {}, async start() { return { version: '3' }; }, on() {}, async run() { return { ok: true, value: null }; }, async mkdir() {}, async writeFile() {}, async unlink() {}, async listdir() { return []; }, async close() {},
      async evalJson(/** @type {string} */ code) { const m = /_ifc_topology_open|_ifc_topology_storey\(.*?, (\d+)\)|_ifc_let_go/.exec(code); if (!m) return null; if (m[0] === '_ifc_let_go') { did.push('let go'); return null; } did.push(m[1] ? 'storey ' + m[1] : 'open'); await wait(60); return m[1] ? (gone ? null : [{ storey: m[1], elevation: 9 - Number(m[1]), walls: 1, lines: 0 }]) : { key: ['k', 1, 1], storeys: [1, 2, 3, 4], most: 2000 }; } };
    const b = new PythonBridge({ createEngine: () => /** @type {any} */ (fake) });
    try {
      await b.start(); did.length = 0; let wanted = true; const reading = b.runIfcTopologyBehind(new Uint8Array(1), () => wanted); await until(() => did.includes('storey 1'), 'the first storey');
      const from = performance.now(); let waited = 0; const own = (/** @type {string} */ name) => b.ifcJob(async () => { if (!waited) waited = performance.now() - from; did.push(name); await wait(30); }, { models: true }); await Promise.all([own('step a'), own('step b')]);
      assert.deepEqual((await reading).map((/** @type {any} */ x) => x.storey), ['4', '3', '2', '1'], 'all storeys, by their height'); assert.deepEqual(did, ['open', 'storey 1', 'step a', 'step b', 'storey 2', 'storey 3', 'storey 4'], `both steps before the rest: ${did.join(', ')}`); assert.ok(waited < 1000, String(waited));
      // No longer wanted: it ends after the storey it is at, and Python is free.
      did.length = 0; const second = b.runIfcTopologyBehind(new Uint8Array(1), () => wanted).catch((/** @type {any} */ e) => e.name); await until(() => did.includes('storey 1'), 'the storey'); wanted = false; assert.equal(await second, 'AbortError'); assert.deepEqual([did, b.state], [['open', 'storey 1'], 'ready']);
      wanted = true; gone = true; assert.equal(await b.runIfcTopologyBehind(new Uint8Array(1), () => true), null, 'the model was let go: it is begun anew');
    } finally { catalog.ensurePackages = real; await b.engine.close(); }
  }, 60000);

  test('climate quiet: by storeys the walls are the same as read whole, and a step made meanwhile is not held up', async (assert) => {
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['engines', 'analysera']); const { bridge } = D.require('data/python-bridge'); const ops = D.require('data/ifc-ops'); const told = [];
    await bridge.start(); await bridge.ensurePackages(['ifcopenshell']);
    const log = (/** @type {string} */ s) => { told.push(s); console.log('DATASPATIUM-LOG: perf: ' + s); }; const ms = (/** @type {number} */ x) => Math.round(x) + ' ms'; const letGo = () => bridge.run('1 + 1');
    for (const [storeys, nx, ny, sets] of /** @type {number[][]} */ ([[4, 6, 5, 0]].concat(/[?&]quiet=large\b/.test(location.search) ? [[10, 10, 8, 40]] : []))) {
      const text = block(storeys, nx, ny, sets); const id = await read(text, 'Kvarteret ' + storeys); const wall = (await (await datasets.ensureOpen(id)).engine.exec("select id from data where lower(typ) = 'ifcwall' order by id limit 1"))[0].values[0][0];
      const steps = [{ tool: 'set_attributes', items: [{ id: Number(wall), description: 'Prov' }] }]; const head = `${storeys} plan, ${storeys * (nx * (ny + 1) + ny * (nx + 1))} väggar, ${(text.length / 1e6).toFixed(1)} MB`;
      const timed = async (/** @type {() => Promise<any>} */ fn) => { const a = performance.now(); const r = await fn(); return { ms: performance.now() - a, r }; };
      const preview = async () => { const x = await timed(() => ops.previewChangeset(id, steps)); assert.equal(x.r.report.errors, 0); ops.forgetPreview(); return x; };
      await ops.topologyOf(id); await letGo(); const whole = await timed(() => ops.topologyOf(id)); await letGo(); const alone = await preview(); await letGo();
      // As it was: the step stands in line behind the whole reading.
      const first = ops.topologyOf(id); await wait(50); const held = await preview(); await first; await letGo();
      const slices = /** @type {number[]} */ ([]); let from = 0; const stop = bridge.on((/** @type {string} */ type, /** @type {any} */ p) => { if (type !== 'state') return; if (p.state === 'busy') from = performance.now(); else if (from) { slices.push(performance.now() - from); from = 0; } });
      const behind = await timed(() => ops.topologyBehind(id, () => true)); stop(); assert.deepEqual(behind.r, whole.r, 'the same walls'); assert.equal(slices.length, storeys + 1);
      const used = await preview(); assert.equal(used.r.report.kept.used, 1, 'the model read behind the page is the preview\'s'); await letGo();
      // Now: the step is made while the model is opened, and while the storeys are read.
      const second = ops.topologyBehind(id, () => true); await wait(50); const early = await preview(); assert.deepEqual(await second, whole.r); await letGo();
      let n = 0; const count = bridge.on((/** @type {string} */ type, /** @type {any} */ p) => { if (type === 'state' && p.state === 'ready') n++; }); const third = ops.topologyBehind(id, () => true); await until(() => n >= 2, 'a storey read', 120000); count(); const during = await preview(); assert.deepEqual(await third, whole.r);
      log(`${head}: läsningen i ett ${ms(whole.ms)}, bakom ${ms(behind.ms)} (öppna ${ms(slices[0])}, plan ${slices.slice(1).map((x) => Math.round(x)).join(' ')} ms)`); log(`${head}: ett steg ensamt ${ms(alone.ms)}, efter en läsning ${ms(used.ms)}; under en läsning förr ${ms(held.ms)}, nu ${ms(early.ms)} under öppnandet och ${ms(during.ms)} mellan planen`);
      assert.ok(during.ms < alone.ms + Math.max(...slices.slice(1)) + 3000, `a step made during the reading waits for one storey at the most: ${during.ms} and ${alone.ms}`);
    }
    return told.join('; ');
  }, 900000);

  test('climate quiet: cleanup', async () => { for (const id of created) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();
