// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two IFC files read at the same time (P-2597): what each dataset ends up with against the same file read alone, whether it is saved so, and
 * whether anything is said. Own test data; Python's part of the approval is stood in for.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const TABLES = ['data', '_properties', '_quantities', '_entities'];
  const SMALL = 20; const LARGE = 900;
  const text = (/** @type {number} */ walls) => D.require('tests/fixtures/ifc').ifcText({ walls });
  const file = (/** @type {number} */ walls) => new File([text(walls)], `hus${walls}.ifc`);
  const take = (/** @type {number} */ walls, /** @type {string} */ name) => D.require('io/import').run(file(walls), { format: 'model' }, null, name);
  /** The rows of a dataset as it is stored: closed first, so that it is read back from the browser. @param {string} id */
  async function stored(id) {
    const datasets = D.require('data/datasets'); await datasets.save(id); await datasets.close(id); const { engine } = await datasets.ensureOpen(id); const out = [];
    for (const table of TABLES) out.push(Number((await engine.exec(`select count(*) from ${table}`))[0].values[0][0]));
    return out;
  }
  /** How a piece of work ends: its answer, its error, or nothing within half a minute. @param {Promise<any>} work */
  const ends = (work) => Promise.race([work.then((x) => ({ said: 'done', x }), (/** @type {any} */ err) => ({ said: 'error: ' + String(err && err.message).slice(0, 90), x: null })), wait(30000).then(() => ({ said: 'never ends', x: null }))]);

  for (const later of [0, 100]) {
    test(`read at once: two imports, the second ${later} ms after the first`, async (assert) => {
      await D.ensure(['import', 'model']); const datasets = D.require('data/datasets'); const made = []; const told = []; let wrong = 0;
      try {
        /** @type {Record<number, number[]>} */ const right = {}; for (const walls of [SMALL, LARGE]) { const ds = await take(walls, 'Ensam ' + walls); made.push(ds.id); right[walls] = await stored(ds.id); }
        for (const pair of [[SMALL, LARGE], [LARGE, SMALL], [LARGE, LARGE]]) {
          const both = await Promise.all(pair.map(async (walls, i) => { if (i) await wait(later); return ends(take(walls, `Samtidig ${walls} ${i}`)); }));
          for (const [i, got] of both.entries()) {
            const want = right[pair[i]]; let has = null; if (got.x) { made.push(got.x.id); has = await stored(got.x.id); } const ok = !!has && String(has) === String(want); if (!ok) wrong++;
            told.push(`${ok ? 'RIGHT' : 'WRONG'} ${pair.join('+')} file ${i + 1}: ${got.said}; saved ${has ? has.join('/') : 'nothing'} of ${want.join('/')}`);
          }
        }
      } finally { for (const id of made) await datasets.remove(id, { permanent: true }).catch(() => {}); }
      assert.equal(wrong, 0, told.join(' | ')); return told.join(' | ');
    }, 400000);
  }

  test('read at once: an import while a change is approved', async (assert) => {
    await D.ensure(['import', 'model', 'engines', 'recipes', 'bearbeta']); const datasets = D.require('data/datasets'); const { bridge } = D.require('data/python-bridge'); const real = bridge.runIfcStep; const made = []; const told = []; let wrong = 0;
    bridge.runIfcStep = async () => ({ bytes: new TextEncoder().encode(text(LARGE)), info: { elements: 1, entities: 1, file: 'hus.ifc' }, log: [] });
    try {
      const alone = await take(LARGE, 'Ensam'); made.push(alone.id); const right = await stored(alone.id); const few = await take(SMALL, 'Ensam liten'); made.push(few.id); const small = await stored(few.id);
      for (const later of [0, 150]) {
        const own = await take(SMALL, 'Ändras ' + later); made.push(own.id);
        const [step, other] = await Promise.all([ends(D.require('data/recipes').apply(own.id, 'ifc_python', { code: 'def step(model):\n    pass' })), wait(later).then(() => ends(take(SMALL, 'Kommer in ' + later)))]);
        if (other.x) made.push(other.x.id);
        const a = step.said === 'never ends' ? null : await stored(own.id); const b = other.x ? await stored(other.x.id) : null;
        for (const [what, got, has, want] of /** @type {any[]} */ ([['approved', step, a, right], ['imported', other, b, small]])) { const ok = !!has && String(has) === String(want); if (!ok) wrong++; told.push(`${ok ? 'RIGHT' : 'WRONG'} ${later} ms ${what}: ${got.said}; saved ${has ? has.join('/') : 'nothing'} of ${want.join('/')}`); }
      }
    } finally { bridge.runIfcStep = real; for (const id of made) await datasets.remove(id, { permanent: true }).catch(() => {}); }
    assert.equal(wrong, 0, told.join(' | ')); return told.join(' | ');
  }, 400000);

  test('read at once: the reader answers the climate while it gives a file\'s tables, and a question it is stopped at is refused, not left waiting', async (assert) => {
    await D.ensure(['model']); const step = D.require('data/ifc-step'); const bytes = (/** @type {number} */ walls) => new TextEncoder().encode(text(walls));
    const read = async (/** @type {number} */ walls) => { let n = 0; const summary = await step.tables(bytes(walls), { onRows: async (/** @type {string} */ table, /** @type {any[][]} */ rows) => { if (table === 'elements') n += rows.length; await wait(60); } }); return [n, summary.rows]; };
    const asked = []; let going = true; const both = Promise.all([read(SMALL), wait(40).then(() => read(LARGE))]); void both.finally(() => { going = false; }).catch(() => {});
    while (going) { asked.push(ends(step.climate(bytes(SMALL)))); await wait(30); }
    const got = await both; assert.ok(got.every(([n, of]) => n === of && n > 0) && got[1][0] > got[0][0], JSON.stringify(got));
    const all = (await Promise.all(asked)).map((a) => (a.x ? a.x.elements.length : a.said)); assert.ok(all.length > 2 && all.every((n) => n > 0 && n === all[0]), JSON.stringify(all));
    const left = ends(step.climate(bytes(SMALL))); step.stop(); assert.ok((await left).said !== 'never ends'); assert.ok((await step.climate(bytes(SMALL))).elements.length > 0, 'asked again');
    return `${all.length} questions`;
  }, 120000);
})();
