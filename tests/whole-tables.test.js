// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model written anew while it is read (P-2597): the climate, the inventory, the quantities, a schedule, the costs, the energy and the exports get
 * the model before the step or the one after it, never one without elements, and the same when the step is undone, done again or fails. The step
 * runs as in the app (data/recipes), with Python's part stood in for and each write to the tables held back a while. Own test data.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const BEFORE = 6; const AFTER = 10;

  /** The fixture house with walls that are outer walls, all in one cost item. @param {number} walls in all */
  function text(walls) {
    const plain = D.require('tests/fixtures/ifc').ifcText({ walls: walls / 2 });
    const ids = Array.from(plain.matchAll(/#(\d+)=\s*IFCWALL\(/g), (/** @type {any} */ m) => '#' + m[1]).join(',');
    const guid = (/** @type {number} */ n) => `'0Whole${String(n).padStart(16, '0')}'`;
    const more = ["#900001=IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.T.),$);", `#900002=IFCPROPERTYSET(${guid(2)},$,'Pset_WallCommon',$,(#900001));`, `#900003=IFCRELDEFINESBYPROPERTIES(${guid(3)},$,$,$,(${ids}),#900002);`,
      `#900011=IFCCOSTSCHEDULE(${guid(11)},$,'Kalkyl',$,$,'K1',.ESTIMATE.,$,$,$);`, '#900012=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(10.),$,$,$,$,$,$,$);', `#900013=IFCCOSTITEM(${guid(13)},$,'Stomme',$,$,'1',$,(#900012),$);`,
      `#900014=IFCRELASSIGNSTOCONTROL(${guid(14)},$,$,$,(#900013),$,#900011);`, `#900015=IFCRELASSIGNSTOCONTROL(${guid(15)},$,$,$,(${ids}),$,#900013);`];
    const end = plain.lastIndexOf('ENDSEC;'); return plain.slice(0, end) + more.join('\n') + '\n' + plain.slice(end);
  }
  const isWall = (/** @type {any} */ typ) => /^ifcwall$/i.test(String(typ));

  /** What reads a model, each telling how many walls it met. @param {string} id @returns {Promise<Record<string, () => Promise<number>>>} */
  async function readers(id) {
    await D.ensure(['analysera', 'docgen', 'export', 'ai']);
    const climate = D.require('analysis/climate'); const inventory = D.require('analysis/inventory'); const lists = D.require('analysis/quantity-list'); const schedule = D.require('analysis/schedule');
    const energy = D.require('analysis/energy'); const costs = D.require('data/model-costs'); const model = D.require('data/model'); const exporter = D.require('io/export'); const turned = new TextDecoder();
    const asked = { applicability: [{ entity: { name: 'IFCWALL' } }], columns: [{ Identifier: 'typ', Name: 'Klass', path: 'class' }], groupBy: ['typ'] };
    const made = async (/** @type {string} */ format) => turned.decode(await (await exporter.exportDataset(id, format)).blob.arrayBuffer());
    return {
      climate: async () => { const got = await climate.gather(id); const walls = got.elements.filter((/** @type {any} */ e) => isWall(e.typ)); return walls.every((/** @type {any} */ e) => e.external === true) ? walls.length : -1; },
      inventory: async () => (await inventory.gather(id)).elements.filter((/** @type {any} */ e) => isWall(e.typ)).length,
      quantities: async () => { const got = await lists.compute(id, { groups: ['typ'], source: 'file' }); const row = got.rows.find((/** @type {any[]} */ r) => isWall(r[0])); return row ? Number(row[1]) : 0; },
      schedule: async () => (await lists.compute(id, asked, schedule.TOOL)).elements,
      costs: async () => { const got = await costs.load((await model.original(id)).bytes); return got.items.get(900013).elements.length; },
      energy: async () => (await energy.envelopeOf(id)).elements.filter((/** @type {any} */ e) => e.part === 'wall').length,
      csv: async () => (await made('csv')).split('\n').filter((line) => /IfcWall\b/i.test(line)).length,
      ifc: async () => ((await made('model-original')).match(/=\s*IFCWALL\(/g) || []).length,
    };
  }
  /** Every reader again and again while `work` runs; what each met. @param {Record<string, () => Promise<number>>} all @param {() => Promise<any>} work */
  async function meanwhile(all, work) {
    let going = true; const met = /** @type {Record<string, number[]>} */ ({});
    const loops = Object.keys(all).map(async (name) => { met[name] = []; while (going) { met[name].push(await all[name]()); await wait(5); } });
    // A reader that fails is told as such, once the work is done.
    const ended = Promise.allSettled(loops); let out;
    try { out = await work(); } finally { going = false; }
    for (const x of await ended) if (x.status === 'rejected') throw x.reason;
    return { met, out };
  }
  /** Python's answer stood in for, and each write to the engine held back. @param {string} id @param {() => string} next @param {{fails?: boolean}} [how] */
  async function slowly(id, next, how = {}) {
    await D.ensure(['engines', 'recipes', 'bearbeta']); const { bridge } = D.require('data/python-bridge'); const { engine } = await D.require('data/datasets').ensureOpen(id);
    const real = { step: bridge.runIfcStep, insert: engine.insertRows }; let writes = 0;
    bridge.runIfcStep = async () => ({ bytes: new TextEncoder().encode(next()), info: { elements: 1, entities: 1, file: 'testhus.ifc' }, log: [] });
    engine.insertRows = async (/** @type {any[]} */ ...args) => { const got = await real.insert.apply(engine, args); writes++; await wait(400); if (how.fails && writes > 2) throw new Error('avbrutet'); return got; };
    return { writes: () => writes, back() { bridge.runIfcStep = real.step; engine.insertRows = real.insert; } };
  }
  const change = (/** @type {string} */ id) => D.require('data/recipes').apply(id, 'ifc_python', { code: 'def step(model):\n    pass' });
  const imported = async (/** @type {string} */ name) => D.require('io/import').run(new File([text(BEFORE)], 'testhus.ifc'), { format: 'model' }, null, name);

  test('whole tables: who reads a model while a step writes it, undoes it or does it again gets the old or the new, never an empty one (P-2597)', async (assert) => {
    const datasets = D.require('data/datasets'); const { id } = await imported('Hela tabeller'); let slow = null;
    try {
      const all = await readers(id); const now = async () => { const got = /** @type {any} */ ({}); for (const name of Object.keys(all)) got[name] = await all[name](); return got; };
      const same = (/** @type {number} */ n) => Object.fromEntries(Object.keys(all).map((name) => [name, n]));
      assert.deepEqual(await now(), same(BEFORE), 'before'); slow = await slowly(id, () => text(AFTER)); const recipes = D.require('data/recipes');
      const { engine } = await datasets.ensureOpen(id); const indexes = async () => (await engine.exec("select name from sqlite_master where type = 'index' and sql is not null order by name"))[0].values.map((/** @type {any[]} */ r) => r[0]);
      const had = await indexes();
      for (const [what, work] of /** @type {Array<[string, () => Promise<any>]>} */ ([['written', () => change(id)], ['undone', () => recipes.undo(id)], ['done again', () => recipes.redo(id)]])) {
        const { met } = await meanwhile(all, work); const told = JSON.stringify(met);
        for (const [name, seen] of Object.entries(met)) assert.ok(seen.length > 0 && seen.every((n) => n === BEFORE || n === AFTER), `${what}, ${name}: ${told}`);
        // Held back, the step takes seconds: each has read several times in the middle of it.
        if (what === 'written') for (const [name, seen] of Object.entries(met)) assert.ok(seen.length > 1 && seen[0] === BEFORE, `${name} read during the step: ${told}`);
        assert.deepEqual(await now(), same(what === 'undone' ? BEFORE : AFTER), what);
      }
      assert.ok(slow.writes() >= 3, 'the tables were written: ' + slow.writes()); assert.deepEqual(await indexes(), had, 'the indexes stand');
      assert.equal((await engine.exec("select count(*) from temp.sqlite_master where name like '\\_ny%' escape '\\'"))[0].values[0][0], 0, 'nothing left beside the tables');
    } finally { if (slow) slow.back(); await datasets.remove(id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }, 180000);

  test('whole tables: a step that fails leaves the model as it was for all who read, and the dataset\'s file is whole in the middle of one (P-2597)', async (assert) => {
    const datasets = D.require('data/datasets'); const { id } = await imported('Avbruten'); const made = [id]; let slow = null;
    try {
      const all = await readers(id); slow = await slowly(id, () => text(AFTER), { fails: true });
      const { met, out } = await meanwhile(all, () => change(id).then(() => '', (/** @type {any} */ err) => String(err && err.message)));
      assert.ok(out.includes('avbrutet'), 'the step failed: ' + out); assert.ok(Object.values(met).every((seen) => seen.length > 0 && seen.every((n) => n === BEFORE)), JSON.stringify(met));
      slow.back(); slow = await slowly(id, () => text(AFTER)); let ended = ''; const step = change(id).then(() => { ended = 'done'; }, (/** @type {any} */ err) => { ended = String(err && err.message); });
      while (!slow.writes() && !ended) await wait(10);
      assert.equal(ended, '', 'the next step is under way after the one that failed'); const files = [await datasets.exportBytes(id)]; await step; assert.equal(ended, 'done'); files.push(await datasets.exportBytes(id));
      const walls = /** @type {number[]} */ ([]);
      for (const bytes of files) { const copy = await datasets.importBytes(bytes, { name: 'Avbruten kopia' }); made.push(copy.id); walls.push((await datasets.query(copy.id, { limit: 1000 })).filter((/** @type {any[]} */ r) => r.some(isWall)).length); }
      assert.ok([BEFORE, AFTER].includes(walls[0]) && walls[1] === AFTER, 'the dataset\'s file is whole in the middle of a step and after it: ' + walls);
    } finally { if (slow) slow.back(); for (const x of made) await datasets.remove(x, { permanent: true }).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('whole tables: a step reads what it has written itself, without waiting for itself (P-2597)', async (assert) => {
    const datasets = D.require('data/datasets'); const { id } = await imported('Läser själv');
    try {
      const all = await readers(id); const { engine } = await datasets.ensureOpen(id); await engine.run('savepoint own');
      await D.require('data/model').replaceOriginal({ engine, datasetId: id }, new TextEncoder().encode(text(AFTER)), 'testhus.ifc');
      // The exports of the tables and the calculations read through the same connection.
      for (const name of Object.keys(all)) assert.equal(await Promise.race([all[name](), wait(20000).then(() => 'stands still')]), AFTER, name);
      engine.epoch++; await engine.run('rollback to own'); await engine.run('release own'); assert.equal(await all.climate(), BEFORE, 'taken back');
      // One that never rests: the last answer after a few times, and a fault that is the reader's own at once.
      let asked = 0; assert.equal(await datasets.whole(id, async () => { engine.epoch++; return ++asked; }), 5); asked = 0;
      let said = ''; await datasets.whole(id, async () => { asked++; throw new Error('eget fel'); }).catch((/** @type {any} */ err) => { said = err.message; }); assert.deepEqual([said, asked], ['eget fel', 1]);
    } finally { await datasets.remove(id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('whole tables: the tables of a file are read while others ask the reader, which answers them all, and two files at once are both whole (P-2597)', async (assert) => {
    const step = D.require('data/ifc-step'); const bytes = (/** @type {number} */ walls) => new TextEncoder().encode(text(walls));
    const read = async (/** @type {number} */ walls) => { let n = 0; await step.tables(bytes(walls), { onRows: async (/** @type {string} */ table, /** @type {any[][]} */ rows) => { if (table === 'elements') n += rows.filter((r) => r.some(isWall)).length; await wait(100); } }); return n; };
    const still = wait(30000).then(() => 'stands still'); const plain = (/** @type {any} */ x) => (x === 'stands still' ? x : x.elements.length);
    const asked = []; const tables = Promise.all([read(BEFORE), wait(60).then(() => read(AFTER))]); let going = true; void tables.finally(() => { going = false; }).catch(() => {});
    while (going) { asked.push(Promise.race([step.climate(bytes(BEFORE)), still])); await wait(20); }
    assert.deepEqual(await tables, [BEFORE, AFTER], 'both files whole'); const all = (await Promise.all(asked)).map(plain); assert.ok(all.length > 3 && all.every((n) => n === all[0] && n > 0), JSON.stringify(all));
    // Stopped on purpose, a question is refused and not left waiting; the next one starts a worker again.
    const left = step.climate(bytes(BEFORE)).then(() => 'answered', () => 'refused'); step.stop(); assert.ok(['answered', 'refused'].includes(await Promise.race([left, still]))); assert.ok((await step.climate(bytes(BEFORE))).elements.length > 0);
    return 'ok';
  }, 60000);

  test('whole tables: a table fetched again or replaced is the old or the new with its own columns, and one that fails is the old (P-2620)', async (assert) => {
    const datasets = D.require('data/datasets'); const rows = (/** @type {number} */ n, /** @type {number} */ wide) => Array.from({ length: n }, (_, i) => Array.from({ length: wide }, (_x, k) => i + k)); const col = (/** @type {string} */ name) => ({ name, type: 'integer' });
    const { id } = await datasets.create({ name: 'Hel tabell', columns: ['a', 'b'].map(col), rows: rows(30, 2) }); const { engine } = await datasets.ensureOpen(id); const real = engine.insertRows; let fails = false;
    engine.insertRows = async (/** @type {any[]} */ ...args) => { const got = await real.apply(engine, args); await wait(200); if (fails) throw new Error('avbrutet'); return got; };
    try {
      const look = () => datasets.whole(id, async () => { const h = await datasets.ensureOpen(id); const got = await engine.exec(`select ${h.columns.map((/** @type {any} */ c) => c.name).join(', ')} from data`); return (got[0] ? got[0].values.length : 0) * 100 + h.columns.length; });
      const during = async (/** @type {() => Promise<any>} */ work) => { const { met, out } = await meanwhile({ look }, work); return { out, met: Array.from(new Set(met.look)) }; };
      const anew = () => datasets.rebuild(id, { columns: ['a', 'b', 'c'].map(col), rows: rows(50, 3), source: { kind: 'api' } });
      fails = true; const bad = await during(() => anew().catch((/** @type {any} */ err) => err.message)); assert.deepEqual([bad.out, bad.met], ['avbrutet', [3002]]); fails = false;
      assert.equal((await engine.exec("select count(*) from temp.sqlite_master where name like '\\_ny%' escape '\\'"))[0].values[0][0], 0, 'nothing left of what failed');
      const good = await during(anew); assert.ok(good.met[0] === 3002 && good.met.every((n) => n === 3002 || n === 5003), JSON.stringify(good.met)); assert.equal(await look(), 5003);
      assert.deepEqual([JSON.parse((await engine.exec("select value from _meta where key = 'source'"))[0].values[0][0]), (await engine.exec('select count(*) from _columns'))[0].values[0][0]], [{ kind: 'api' }, 3]);
      const other = await during(() => datasets.appendRows(id, { columns: ['a', 'b', 'c'], rows: rows(20, 3) }, { mode: 'replace' })); assert.ok(other.met[0] === 5003 && other.met.every((n) => n === 5003 || n === 2003), JSON.stringify(other.met)); assert.equal(await look(), 2003);
      await datasets.appendRows(id, { columns: ['a', 'b', 'c'], rows: rows(5, 3) }, {}); assert.equal(await look(), 2503, 'added after them');
    } finally { engine.insertRows = real; await datasets.remove(id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('whole tables: a drawing written anew is never without its objects (P-2597)', async (assert) => {
    const datasets = D.require('data/datasets'); const meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').dxfFile(), { format: 'model' }, null, 'Hel ritning'); let slow = null;
    try {
      await D.ensure(['dxf', 'recipes']); slow = await slowly(meta.id, () => ''); const { engine } = await datasets.ensureOpen(meta.id);
      const count = async () => Number((await engine.exec('select count(*) from data'))[0].values[0][0]); const files = async () => Number((await engine.exec('select count(*) from _files'))[0].values[0][0]);
      const [rows, kept] = [await count(), await files()];
      const { met } = await meanwhile({ count, files }, () => D.require('data/dxf-ops').change(meta.id, [{ op: 'delete', ids: [1] }], 'Tog bort'));
      assert.ok(slow.writes() > 0 && met.count.length > 3 && met.count.every((n) => n === rows || n === rows - 1), JSON.stringify([rows, met.count])); assert.ok(met.files.every((n) => n === kept), JSON.stringify([kept, met.files]));
      assert.equal(await count(), rows - 1);
    } finally { if (slow) slow.back(); await datasets.remove(meta.id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }, 60000);
})();
