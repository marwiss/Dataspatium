// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what is said before an IFC file is rewritten in a later schema, and of stopping it (P-2684; data/upgrade-cost): the time by
 * the file's instances, a warning when it probably has no room, both in Projektets grund and in the choices of an import; a stopped
 * upgrade takes the file in as it is and offers IFC4 again, and only the job itself is ended. Python is stubbed. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const cost = D.require('data/upgrade-cost'); const sizes = D.require('data/model-size'); const { t, formatNumber, formatBytes } = D.require('ui/i18n');
  const { bridge } = D.require('data/python-bridge'); const importer = D.require('io/import'); const datasets = D.require('data/datasets'); const intake = D.require('data/model-intake');
  const form = D.require('ui/import/model-intake-form'); const fixtures = D.require('tests/fixtures/ifc');
  const OLD = fixtures.ifcText({ walls: 2, name: 'gammal.ifc' }).replace("FILE_SCHEMA(('IFC4'))", "FILE_SCHEMA(('IFC2X3'))");
  const aborted = () => Object.assign(new Error('stopped'), { name: 'AbortError' });
  /** An upgrade that goes on until it is stopped. */
  const endless = (/** @type {any} */ _b, /** @type {any} */ _n, /** @type {any} */ _s, /** @type {any} */ o) => new Promise((_resolve, reject) => { if (o.signal.aborted) reject(aborted()); o.signal.addEventListener('abort', () => reject(aborted())); });
  const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { const end = Date.now() + 10000; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('not seen: ' + what); await new Promise((r) => setTimeout(r, 10)); } };
  async function stubbed(/** @type {any} */ over, /** @type {() => Promise<any>} */ work) {
    const own = Object.keys(over).map((k) => [k, Object.getOwnPropertyDescriptor(bridge, k)]); const state = bridge.state; Object.assign(bridge, { state: 'ready' }, over);
    try { return await work(); } finally { bridge.state = state; for (const [k, was] of own) { delete (/** @type {any} */ (bridge))[/** @type {string} */ (k)]; if (was) Object.defineProperty(bridge, /** @type {string} */ (k), /** @type {any} */ (was)); } }
  }

  test('upgrade cost: the time follows the instances, and a file that probably has no room is warned of (P-2684)', async (assert) => {
    for (const firefox of [false, true]) {
      const c = firefox ? cost.COST.firefox : cost.COST.chromium; const here = { firefox };
      assert.deepEqual(cost.words(1000, 1e5, 'IFC4', here), [{ kind: 'info', text: t('upgrade.time', { n: formatNumber(1000), time: t('upgrade.time.short') }) }]);
      const last = cost.expected(c.most, 'IFC4', here); assert.ok(!last.full && Math.abs(last.seconds - c.start - c.most * c.each / 1000) < 1e-6);
      const over = cost.words(c.most + 1, 2e8, 'IFC4', here); assert.deepEqual(over.map((w) => w.kind), ['info', 'warn']); assert.equal(over[1].text, t('upgrade.full'));
      for (const from of ['IFC2X3', undefined]) assert.equal(cost.expected(1e6, from, here).seconds, c.start + 1000 * c.old, 'the longer time for an older file, and one of a schema not known (P-2717)'); assert.ok(c.old > c.each);
    }
    assert.equal(cost.time(180), t('upgrade.time.minutes', { n: 3 })); assert.equal(cost.time(1417), t('upgrade.time.minutes', { n: 25 })); assert.equal(cost.time(7300), t('upgrade.time.hours', { n: 2 }));
    assert.deepEqual(cost.words(9e6, 4e8).map((w) => w.text), [t('upgrade.large', { size: formatBytes(4e8), max: formatBytes(sizes.LIMITS.python) })], 'too large: only that');
    assert.deepEqual(cost.words(undefined), [], 'nothing is guessed');
    // A larger file rewritten here tells this computer's own speed, for this version of the app and files of about that size.
    const key = cost.KEY + '.ifc4'; const kept = localStorage.getItem(key); const before = cost.expected(1e6, 'IFC2X3', { firefox: false }).seconds; const c = cost.COST.chromium; const here = { firefox: false };
    try {
      localStorage.removeItem(key); cost.learn(1000, 5, 'IFC4'); assert.equal(cost.expected(1e6, 'IFC4', here).seconds, c.start + 1000 * c.each, 'a small file tells nothing');
      cost.learn(100000, 2000, 'IFC4X3_ADD2'); assert.ok(Math.abs(cost.expected(1e6, 'IFC4', here).seconds - c.start - 20) < 1e-6); assert.ok(Math.abs(cost.expected(2e6, 'IFC4', here).seconds - c.start - 2000 * c.each) < 1e-6, 'a much larger one is not judged by it'); assert.equal(cost.expected(1e6, 'IFC2X3', here).seconds, before, 'nor one of an older schema');
      localStorage.setItem(key, JSON.stringify({ version: '0.0.0', instances: 1e6, each: 9 })); assert.equal(cost.expected(1e6, 'IFC4', here).seconds, c.start + 1000 * c.each, 'another version may be faster');
    } finally { if (kept === null) localStorage.removeItem(key); else localStorage.setItem(key, kept); }
    return cost.words(cost.COST.chromium.most)[0].text;
  });

  test('upgrade cost: the import says the time beside the choice, and nothing when it is off (P-2684)', async (assert) => {
    const p = await D.require('io/importers/model').preview(new File([OLD], 'gammal.ifc')); assert.ok(p.model.entities > 10 && p.model.bytes === new TextEncoder().encode(OLD).length, JSON.stringify([p.model.entities, p.model.bytes]));
    const choice = intake.defaults(); const el = form.create({ choice, schema: 'IFC2X3', instances: p.model.entities, bytes: p.model.bytes, redraw() {} });
    const said = /** @type {HTMLElement} */ (el.querySelector('[data-intake-cost]')); assert.ok(!said.hidden && said.textContent.includes(formatNumber(p.model.entities)), said.textContent);
    const sw = /** @type {any} */ (el.querySelector('[data-intake="upgrade"]')); sw.checked = false; sw.dispatchEvent(new Event('change')); assert.ok(said.hidden && choice.upgrade === false);
    assert.equal(form.create({ choice: intake.defaults(), schema: 'IFC4', instances: 100, redraw() {} }).querySelector('[data-intake-cost]'), null, 'a file that is not made anew');
    return said.textContent;
  });

  test('upgrade cost: a stopped upgrade takes the file in as it is, and the press in the result can be stopped too (P-2684)', async (assert) => {
    const made = /** @type {string[]} */ ([]);
    try {
      await stubbed({ runIfcUpgrade: endless }, async () => {
        const seen = /** @type {any[]} */ ([]);
        const meta = await importer.run(new File([OLD], 'gammal.ifc'), { format: 'model', intake: { other: false, repair: false, upgrade: true } }, null, 'Avbruten', (/** @type {any} */ p) => { seen.push(p.step); if (p.stop) /** @type {any} */ (form.upgrading(p.stop).querySelector('[data-intake-stop]')).click(); });
        made.push(meta.id); assert.equal(meta.model.schema, 'IFC2X3'); assert.ok(seen.includes('upgrade')); assert.deepEqual([meta.intake.waiting, meta.intake.failed, meta.intake.upgraded], [['upgrade'], [], null]);
        const el = form.result(meta, { check() {} }); const q = (/** @type {string} */ s) => /** @type {any} */ (el.querySelector(s));
        assert.ok(el.textContent.includes(formatNumber(meta.model.entities)), 'the time before the press: ' + el.textContent);
        q('[data-intake-now="upgrade"]').click(); (await until(() => q('[data-intake-stop]'), 'the button that stops')).click();
        await until(() => !q('[data-intake-stop]'), 'stopped'); assert.ok(q('[data-intake-now="upgrade"]')); assert.deepEqual([meta.intake.waiting, meta.intake.failed], [['upgrade'], []]);
        // Several files at once: the step is told with the way to stop it, and the file after it as before.
        const told = /** @type {any[]} */ ([]); const out = await importer.runSorted([{ importer: 'model', files: [new File([OLD], 'en.ifc')], name: 'En', options: { intake: { upgrade: true } } }], (/** @type {any} */ p) => { told.push(p.step || 'file'); if (p.stop) p.stop(); });
        made.push(out[0].meta.id); assert.deepEqual(told, ['file', 'upgrade', 'file'], out[0].error || ''); assert.deepEqual(out[0].meta.intake.waiting, ['upgrade']);
      });
    } finally { for (const id of made) await datasets.remove(id); }
    return 'ok';
  }, 30000);

  test('upgrade cost: Projektets grund says the time, stops the rewriting and makes no model (P-2684)', async (assert) => {
    const panels = await D.ensure(['ai'], () => D.require('ui/bearbeta/basis-panel')); const toasts = /** @type {any[]} */ ([]); const before = (await datasets.list()).length;
    const panel = panels.create({ ui: { toast: { show: (/** @type {string} */ text, /** @type {any} */ o) => toasts.push([text, o.kind]) } } }, { add: async () => ({}), ops: () => [], tables: async () => ({}) });
    try {
      const bytes = new TextEncoder().encode(fixtures.ifcText({ walls: 2 })); await panel.show('k', async () => bytes); const q = (/** @type {string} */ s) => /** @type {any} */ (panel.el.querySelector(s));
      const n = (await D.require('data/ifc-step').summary(bytes)).entities; assert.equal(panel.state.instances, n, 'every instance of the file'); await panel.compare('IFC4X3'); panel.state.error = ''; panel.render();
      assert.ok(q('[data-basis-cost]').textContent.includes(formatNumber(n)), q('[data-basis-cost]').textContent);
      await stubbed({ runIfcUpgrade: endless }, async () => { const done = panel.rewrite(); (await until(() => q('[data-basis-rewrite-stop]'), 'the button that stops')).click(); assert.equal(await done, null); });
      assert.deepEqual(toasts, [[t('basis.rewrite.stopped'), 'info']]); assert.ok(!q('[data-basis-rewrite-stop]') && q('[data-basis-rewrite]')); assert.equal((await datasets.list()).length, before);
    } finally { panel.destroy(); }
    return 'ok';
  }, 30000);

  test('upgrade cost: the signal ends only the job that is under way, not one it stands behind (P-2684)', async (assert) => {
    let ended = 0; let free = () => {}; const other = new Promise((r) => { free = () => r(undefined); }); let line = Promise.resolve(); let fail = (/** @type {any} */ _e) => {}; const real = bridge.stoppable;
    await stubbed({ endJob: () => { ended++; fail(new Error('KeyboardInterrupt')); }, ifcJob: (/** @type {() => Promise<any>} */ fn) => { const run = line.then(fn); line = run.catch(() => {}); return run; } }, async () => {
      const first = bridge.ifcJob(() => other); const wait = new AbortController(); const second = real.call(bridge, wait.signal, async () => 'ran').catch((/** @type {any} */ e) => e.name);
      wait.abort(); assert.equal(ended, 0, 'the other job goes on'); free(); await first; assert.equal(await second, 'AbortError');
      const on = new AbortController(); const job = real.call(bridge, on.signal, () => new Promise((_r, reject) => { fail = reject; })).catch((/** @type {any} */ e) => e.name); await new Promise((r) => setTimeout(r, 10));
      on.abort(); assert.equal(ended, 1); assert.equal(await job, 'AbortError', 'Python\'s own error is the stop');
    });
    return 'ok';
  });
})();
