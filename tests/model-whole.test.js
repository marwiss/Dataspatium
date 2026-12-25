// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model is saved whole or not at all (0.1.1): fewer rows than the file has are refused at the import and at an approved change, and a model
 * that was saved with too few says so when it is opened, and is read anew from its own file only at the person's press. Own test data.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');
  const TABLES = ['data', '_properties', '_quantities', '_entities'];
  const text = (/** @type {number} */ walls) => D.require('tests/fixtures/ifc').ifcText({ walls });
  const file = (/** @type {number} */ walls, name = `hus${walls}.ifc`) => new File([text(walls)], name);
  const take = (/** @type {number} */ walls, /** @type {string} */ name) => D.require('io/import').run(file(walls), { format: 'model' }, null, name);
  const ready = () => D.ensure(['import', 'model', 'engines', 'recipes', 'bearbeta', 'cards']);
  const engineOf = async (/** @type {string} */ id) => (await D.require('data/datasets').ensureOpen(id)).engine;
  async function counts(/** @type {string} */ id) { const e = await engineOf(id); const out = []; for (const x of TABLES) out.push(Number((await e.exec(`select count(*) from ${x}`))[0].values[0][0])); return out; }
  /** Closed and read back from the browser. */
  async function again(/** @type {string} */ id) { const datasets = D.require('data/datasets'); await datasets.save(id); await datasets.close(id); return counts(id); }
  const failure = (/** @type {Promise<any>} */ work) => work.then(() => null, (/** @type {any} */ err) => err);
  const toasts = () => Array.from(document.querySelectorAll('.dm-toast')); const clear = () => { for (const x of toasts()) x.remove(); };
  const gone = async (/** @type {string[]} */ made) => { for (const id of made) await D.require('data/datasets').remove(id, { permanent: true }).catch(() => {}); clear(); };
  /** The reader's worker says that it is done after its first rows, as it did when another file stopped it. @param {() => Promise<any>} work */
  async function short(work) {
    const workers = D.workers; const real = workers.create; let nexts = 0;
    workers.create = (/** @type {any} */ options) => {
      const w = real.call(workers, options); if (options.namespace !== 'ifc-step') return w; const post = w.postMessage.bind(w); nexts = 0;
      w.postMessage = (/** @type {any} */ msg, /** @type {any} */ transfer) => { if (msg.type === 'next' && ++nexts > 1) setTimeout(() => w.onmessage(/** @type {any} */ ({ data: { id: msg.id, ok: true, result: { done: true } } })), 0); else post(msg, transfer); };
      return w;
    };
    try { return await work(); } finally { workers.create = real; }
  }
  /** Rows that came from the reader but are not in the table. @param {string} table @param {() => Promise<any>} work */
  async function dropped(table, work) {
    const step = D.require('data/ifc-step'); const real = step.tables;
    step.tables = (/** @type {any} */ bytes, /** @type {any} */ options) => real(bytes, Object.assign({}, options, { onRows: (/** @type {string} */ name, /** @type {any[]} */ rows) => options.onRows(name, name === table ? rows.slice(1) : rows) }));
    try { return await work(); } finally { step.tables = real; }
  }

  test('model whole: an import that got fewer rows than the file has is refused in plain words, and nothing is saved', async (assert) => {
    await ready(); const datasets = D.require('data/datasets'); const made = [];
    try {
      const before = (await datasets.list()).length; const said = [];
      const err = await failure(short(() => take(12, 'Halv'))); assert.ok(err && err.code === 'model.part', String(err && err.stack)); said.push(err.message);
      for (const [table, word] of [['elements', 'elements'], ['properties', 'properties'], ['quantities', 'quantities'], ['entities', 'entities']]) {
        const one = await failure(dropped(table, () => take(12, 'Halv'))); assert.ok(one && one.code === 'model.part', table + ': ' + String(one && one.stack));
        assert.ok(one.message.includes(t('modelwhole.part.' + word, { found: '|', told: '|' }).split('|')[1]), one.message); said.push(one.message);
      }
      assert.equal((await datasets.list()).length, before, 'nothing saved');
      const whole = await take(12, 'Hel'); made.push(whole.id); const n = await counts(whole.id); const facts = whole.model; assert.deepEqual([facts.rows, facts.properties, facts.quantities, facts.records], n);
      return said[0];
    } finally { await gone(made); }
  }, 120000);

  test('model whole: an approved change that got fewer rows than its file has leaves the old model, and can be approved again', async (assert) => {
    await ready(); const { bridge } = D.require('data/python-bridge'); const real = bridge.runIfcStep; const recipes = D.require('data/recipes'); const model = D.require('data/model'); const made = [];
    bridge.runIfcStep = async () => ({ bytes: new TextEncoder().encode(text(30)), info: { elements: 1, entities: 1, file: 'hus.ifc' }, log: [] });
    try {
      const { id } = await take(8, 'Ändras'); made.push(id); const right = await counts(id); const code = 'def step(model):\n    pass'; const length = (await model.original(id)).bytes.length; const facts = JSON.stringify((D.require('data/datasets').openMeta(id) || {}).model);
      for (const cut of [short, (/** @type {any} */ work) => dropped('properties', work)]) {
        const err = await failure(cut(() => recipes.apply(id, 'ifc_python', { code }))); assert.ok(err && String(err.message).includes(t('modelwhole.err', { what: '|' }).split('|')[1].trim()), String(err && err.message));
        assert.deepEqual(await counts(id), right, 'the old rows'); assert.equal((await model.original(id)).bytes.length, length, 'the old file'); assert.equal(JSON.stringify(D.require('data/datasets').openMeta(id).model), facts, 'the old facts');
      }
      assert.deepEqual(await again(id), right, 'as it is saved');
      await recipes.apply(id, 'ifc_python', { code }); const now = await counts(id); assert.ok(now.every((n, i) => n > right[i]), JSON.stringify([right, now])); assert.equal(await D.require('data/model-whole').lacks(id), null);
      await recipes.undo(id); assert.deepEqual(await counts(id), right, 'undone');
    } finally { bridge.runIfcStep = real; await gone(made); }
    return 'ok';
  }, 120000);

  test('model whole: Inhämta says that a file did not come in whole, and reads it again at a press', async (assert) => {
    await ready(); const person = D.require('tests/person'); const { waitFor } = person; const p = await person.start(); const made = [];
    try {
      const before = new Set(p.shell.store.get().datasets.map((/** @type {any} */ d) => d.id)); const fresh = () => p.shell.store.get().datasets.find((/** @type {any} */ d) => !before.has(d.id));
      await p.mode('inhamta'); (await p.until('.dm-center dm-dropzone')).dispatchEvent(new CustomEvent('dm-files', { detail: { files: [file(12, 'halvt.ifc')] }, bubbles: true }));
      const go = await waitFor(() => { const b = p.named(t('common.import'))(); return b && !b.querySelector('button').disabled ? b : null; }, 60000, 'Importera');
      const button = await short(async () => { go.querySelector('button').click(); return waitFor(() => toasts().flatMap((x) => Array.from(x.querySelectorAll('button'))).find((b) => (b.textContent || '').trim() === t('modelwhole.retry')), 60000, 'the offer to read again'); });
      assert.ok(!fresh(), 'nothing saved'); assert.ok(p.see('.dm-center').textContent.includes(t('modelwhole.err', { what: '|' }).split('|')[1].trim()), 'said in the page too');
      button.click(); await p.until('.dm-center .dm-success', 'taken in', 60000); const ds = await waitFor(fresh, 8000, 'the model'); made.push(ds.id); assert.equal((await counts(ds.id))[0], ds.model.rows);
    } finally { await p.leave(); await gone(made); }
    return 'ok';
  }, 180000);

  test('model whole: a model saved with too few rows says so when it is opened, and is read anew only at a press, which can be undone', async (assert) => {
    await ready(); const datasets = D.require('data/datasets'); const modelWhole = D.require('data/model-whole'); const person = D.require('tests/person'); const { waitFor } = person; const p = await person.start(); const made = [];
    try {
      const { id } = await take(12, 'Trasig'); made.push(id); const right = await counts(id); assert.equal(await modelWhole.lacks(id), null, 'whole');
      // The app has looked at the whole model before it is broken here, as it does when it is quick: a page looks at a model once.
      await p.shell.reloadDatasets(); await p.mode('hantera'); p.shell.store.set({ selectedId: id }); await p.until('.dm-center dm-card, .dm-center .dm-card', 'the model shown'); await new Promise((r) => setTimeout(r, 300));
      const e = await engineOf(id); await e.execMany(['delete from data', 'delete from _properties where rowid % 2 = 0', 'delete from _entities where id % 3 = 0']); const broken = await again(id); assert.ok(broken[0] === 0 && broken[3] < right[3]);
      // Opened anew, as on a page opened later.
      D.require('ui/kinds/model-whole-note').forget(id); p.shell.store.set({ selectedId: null }); await p.shell.reloadDatasets(); p.shell.store.set({ selectedId: id });
      const said = await waitFor(() => toasts().find((x) => (x.textContent || '').includes(t('modelwhole.lacks.kept'))), 20000, 'what the model lacks'); assert.ok(said.textContent.includes('Trasig'), said.textContent);
      assert.deepEqual(await counts(id), broken, 'nothing done by itself');
      const press = Array.from(said.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === t('modelwhole.again')); assert.ok(press, 'the offer'); /** @type {any} */ (press).click();
      await waitFor(() => toasts().find((x) => (x.textContent || '').includes(t('modelwhole.done', { name: 'Trasig' }))), 60000, 'read anew');
      assert.deepEqual(await again(id), right, 'whole again, and saved'); assert.equal(await modelWhole.lacks(id), null);
      await D.require('data/recipes').undo(id); assert.deepEqual(await counts(id), broken, 'undone');
    } finally { await p.leave(); await gone(made); }
    return 'ok';
  }, 180000);

  test('model whole: facts from before 0.1.1, rows the person took away, a copy without its side tables, and a file that is gone', async (assert) => {
    await ready(); const datasets = D.require('data/datasets'); const modelWhole = D.require('data/model-whole'); const note = D.require('ui/kinds/model-whole-note'); const made = [];
    /** @param {(e: any, facts: any) => Promise<any>} change */
    const changed = async (change) => { const { id } = await take(12, 'Modell'); made.push(id); const h = await datasets.ensureOpen(id); await change(h.engine, h.meta.model); return { id, got: await modelWhole.lacks(id) }; };
    const old = (/** @type {any} */ facts) => { delete facts.records; };
    try {
      assert.equal((await changed(async (_e, f) => old(f))).got, null, 'whole, with the facts of 0.1.0');
      const some = (await changed(async (e, f) => { old(f); await e.run("delete from _entities where typ like 'IfcRel%'"); })).got; assert.ok(some && some.what === t('modelwhole.part.some') && some.original === 'kept', JSON.stringify(some));
      assert.equal((await changed(async (e) => { await e.run('delete from data where id = (select min(id) from data)'); })).got, null, 'a row the person took away');
      assert.equal((await changed(async (e) => { for (const x of ['_properties', '_quantities', '_entities']) await e.run('delete from ' + x); })).got, null, 'a copy without its side tables');
      const without = await changed(async (e) => { await e.run('delete from _quantities where rowid = 1'); await e.run("delete from _files where kind = 'original'"); }); assert.equal(without.got && without.got.original, 'none', JSON.stringify(without.got));
      const lines = /** @type {string[]} */ ([]); await note.look({ shell: { log: (/** @type {string} */ x) => lines.push(x) } }, { id: without.id, kind: 'model', name: 'Modell' });
      const said = toasts().find((x) => (x.textContent || '').includes(t('modelwhole.lacks.none'))); assert.ok(said && lines.length === 1, JSON.stringify(lines)); assert.ok(!Array.from(said.querySelectorAll('button')).some((b) => (b.textContent || '').trim() === t('modelwhole.again')), 'no offer');
    } finally { await gone(made); }
    return 'ok';
  }, 120000);

  test('model whole: opened in Bearbeta a model says what it lacks, and is read anew there at a press', async (assert) => {
    await ready(); const datasets = D.require('data/datasets'); const person = D.require('tests/person'); const { waitFor } = person; const p = await person.start(); const made = [];
    try {
      // A new model is chosen by itself, and Hantera would look at it, before it is broken or after: Inhämta shows no model.
      await p.mode('inhamta'); const { id } = await take(12, 'Bruten'); made.push(id); await waitFor(() => p.shell.store.get().selectedId === id, 20000, 'chosen by itself'); const right = await counts(id); await (await engineOf(id)).execMany(['delete from _properties where rowid % 2 = 0', 'delete from _entities where id % 3 = 0']); const broken = await again(id);
      // Bearbeta stands open before the model is chosen, so that it is not Hantera that says it.
      await p.shell.reloadDatasets(); p.shell.store.set({ selectedId: null }); await p.mode('bearbeta'); const says = () => toasts().find((x) => (x.textContent || '').includes(t('modelwhole.lacks.kept'))); assert.ok(!says(), 'not before it is opened');
      p.shell.store.set({ selectedId: id }); const said = await waitFor(says, 30000, 'what the model lacks'); assert.equal(p.shell.store.get().mode, 'bearbeta'); assert.ok(said.textContent.includes('Bruten'), said.textContent); assert.deepEqual(await counts(id), broken, 'nothing done by itself');
      const press = Array.from(said.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === t('modelwhole.again')); assert.ok(press, 'the offer'); /** @type {any} */ (press).click();
      await waitFor(() => toasts().find((x) => (x.textContent || '').includes(t('modelwhole.done', { name: 'Bruten' }))), 60000, 'read anew'); assert.deepEqual(await counts(id), right); assert.ok((await datasets.get(id)).model.rows === right[0]);
    } finally { await p.leave(); await gone(made); }
    return 'ok';
  }, 180000);

  test('model whole: an original larger than the browser reads is said to be, with its size and no offer', async (assert) => {
    await ready(); const sizes = D.require('data/model-size'); const real = sizes.LIMITS.read; const made = [];
    try {
      const { id } = await take(12, 'Stor'); made.push(id); await (await engineOf(id)).run('delete from _quantities where rowid = 1'); const size = (await D.require('data/model').original(id)).bytes.length;
      // The limit is lowered under the file, instead of a file of 750 MB.
      sizes.LIMITS.read = size - 1; const got = await D.require('data/model-whole').lacks(id); assert.deepEqual([got && got.original, got && got.size], ['large', size]);
      const lines = /** @type {string[]} */ ([]); await D.require('ui/kinds/model-whole-note').look({ shell: { log: (/** @type {string} */ x) => lines.push(x) } }, { id, kind: 'model', name: 'Stor' });
      const text = t('modelwhole.lacks.large', { size: D.require('ui/i18n').formatBytes(size) }); const said = toasts().find((x) => (x.textContent || '').includes(text)); assert.ok(said && lines.length === 1 && lines[0].includes(text), JSON.stringify(lines));
      assert.ok(!Array.from(said.querySelectorAll('button')).some((b) => (b.textContent || '').trim() === t('modelwhole.again')), 'no offer');
    } finally { sizes.LIMITS.read = real; await gone(made); }
    return 'ok';
  }, 60000);
})();
