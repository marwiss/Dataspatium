// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the checks that run at each new version of a model (P-351): what counts as a new version (data/version-watch), a run kept
 * and shown against the one before (data/version-checks), and the card where the person chooses them. Nothing goes to the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const watch = D.require('data/version-watch');
  const checks = D.require('data/version-checks');
  const meta = (id, over = {}) => Object.assign({ id, name: 'Hus', kind: 'model', model: { format: 'ifc' }, versions: [] }, over);
  const cde = (documentId, versionIndex) => ({ source: { cde: { documentId, versionIndex } } });

  test('version checks: a saved, fetched or sent version is new, an edit only when the person asked for it', (assert) => {
    const line = { datasetId: 'a', documentId: 'doc', checks: ['health'], when: 'version', saved: 1, index: 2, runs: [] };
    const say = (m, changed, l = line) => watch.newsOf(l, m, !!changed);
    assert.deepEqual([
      say(meta('a', { versions: [{ n: 1 }] })), say(meta('a', { versions: [{ n: 1 }, { n: 2 }] })), say(meta('a', cde('doc', 3))), say(meta('b', cde('doc', 3))), say(meta('b', cde('doc', 1))),
      say(meta('a'), true), say(meta('a'), true, Object.assign({}, line, { when: 'change' })), say(meta('a', cde('doc', 9)), true, Object.assign({}, line, { checks: [] })),
    ], ['', 'version', 'version', 'version', '', '', 'change', '']);
    assert.equal(watch.lineOf([line], meta('b', cde('doc', 3))), line, 'the document finds the line of its new dataset');
    assert.equal(watch.lineOf([line], meta('b', cde('annat', 3))), null);
  });

  test('version checks: a run is told against the last one that had the same check', (assert) => {
    const line = { runs: [{ results: { health: { n: 5 }, design: { n: null, error: 'x' }, schema: { n: 0 }, 'ids:1': { n: 2 } } }, { results: { health: { n: 3 }, design: { n: 1 } } }, { results: { schema: { n: 4 } } }] };
    const got = checks.against(line);
    assert.deepEqual(Object.entries(got).map(([k, r]) => [k, r.state, r.before]), [['health', 'worse', 3], ['design', 'error', 1], ['schema', 'better', 4], ['ids:1', 'first', null]]);
  });

  const made = [];
  test('version checks: the card\'s choices run by themselves when a version is saved, and not before', async (assert) => {
    const datasets = D.require('data/datasets');
    const ids = D.require('tests/ids-fixture');
    const model = await D.require('io/import').run(new File([ids.IFC], 'versionsprov.ifc'), { format: 'ifc' }, null, 'versionsprov');
    const file = await D.require('io/import').run(new File([ids.IDS], 'versionsprov.ids'), { format: 'ids' }, null, 'versionskrav');
    made.push(model.id, file.id);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const was = Object.assign({}, watch.limits);
    const wait = async (fn, label) => { const end = Date.now() + 20000; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } };
    const line = async () => watch.lineOf(await watch.lines(), { id: model.id });
    try {
      watch.limits.version = 20;
      const shell = await D.require('app').start(root);
      shell.store.set({ selectedId: model.id }); shell.activate('kontrollera'); await D.require('tests/open-check').open(root, 'version-checks');
      for (const check of ['health', 'schema', 'ids:' + file.id]) {
        const sw = /** @type {any} */ (await wait(() => root.querySelector(`[data-card="version-checks"] [data-version-check="${check}"]`), check));
        sw.checked = true; sw.dispatchEvent(new CustomEvent('change'));
        await wait(async () => { const l = await line(); return l && l.checks.includes(check); }, check + ' chosen');
      }
      assert.equal((await line()).runs.length, 0, 'nothing has run');
      await datasets.snapshot(model.id, 'Granskad');
      const after = await wait(async () => { const l = await line(); return l && l.runs.length ? l : null; }, 'the run');
      assert.equal(after.runs[0].label, 'Granskad');
      assert.ok(Object.values(after.runs[0].results).every((r) => Number.isFinite(r.n)), JSON.stringify(after.runs[0].results));
      // The same count as in the check's own row stands under the number (J147).
      const checked = D.require('data/ifc-validation'); const last = checked.latestOf(await checked.results(model.id), 'health');
      const whole = await checked.answerOf(model.id, 'health', last.at); assert.ok(whole && Array.isArray(whole.checks) && whole.counts, 'the check\'s own card has the findings to show');
      const health = after.runs[0].results.health; assert.ok(Array.isArray(health.checks), 'which findings');
      if (health.checks.length) { const own = D.require('docgen/model-quality').outcome('health', { checks: health.checks }).text; const card = D.require('ui/kinds/version-checks-card').card({ store: shell.store, ui: { button: D.require('ui/basic').button } }, await datasets.get(model.id)); root.appendChild(card);
        const under = await wait(() => card.querySelector('[data-version-findings="health"]'), 'the findings under the number'); assert.equal(under.textContent, own); card.release(); card.remove(); }
      // The card that stands open follows the run, and the next one, with the person's place in it kept (P-2073).
      const open = () => /** @type {any} */ (root.querySelector('[data-card="version-checks"]')); const runs = (/** @type {number} */ n) => wait(() => open() && open().querySelector(`[data-version-runs="${n}"]`), n + ' runs in the open card');
      await runs(1); const stands = open(); const at = stands.querySelector('[data-version-check="health"]').querySelector('input, button'); at.focus();
      await checks.run(await datasets.get(model.id), 'version'); await runs(2); assert.equal(open(), stands, 'the same card');
      const width = stands.style.width; stands.style.width = '280px'; assert.equal(stands.querySelectorAll('[data-version-runs] dm-kv').length, 2, 'each run with its checks'); assert.ok(stands.scrollWidth <= stands.clientWidth + 1, `within a panel: ${stands.scrollWidth} of ${stands.clientWidth}`); stands.style.width = width;
      const focused = /** @type {any} */ (document.activeElement).closest('[data-version-check]'); assert.ok(focused && stands.contains(focused) && focused.getAttribute('data-version-check') === 'health', 'the focus where it was');
      // The checks that run by themselves are said while they run, and Kör nu waits for them (P-2077); a choice made meanwhile stands beside the run.
      const said = () => open() && open().querySelector('[data-version-running]'); const real = checks.run; let go = () => {}; const gate = new Promise((ok) => { go = () => ok(undefined); }); let begun = false;
      checks.run = async (/** @type {any[]} */ ...a) => { begun = true; await gate; return real(...a); };
      try {
        assert.ok(!said(), 'nothing runs'); await datasets.snapshot(model.id, 'Granskad igen'); await wait(() => begun && said(), 'the card says that they run');
        assert.equal(said().getAttribute('label'), t('versioncheck.running')); assert.ok(open().querySelector('[data-version-run]').hasAttribute('loading'), 'Kör nu waits');
        const design = open().querySelector('[data-version-check="design"]'); design.checked = true; design.dispatchEvent(new CustomEvent('change')); await wait(async () => (await line()).checks.includes('design'), 'the choice made meanwhile');
        go(); await runs(3); await wait(() => !said(), 'nothing more is said'); assert.ok((await line()).checks.includes('design'), 'and the choice stands');
      } finally { go(); checks.run = real; }
      assert.equal(open().querySelectorAll('[data-version-runs] dm-kv').length, 3); assert.ok(open().querySelector('[data-version-check="schema"]').checked, 'the choices stand');
      assert.ok([t('import.preview', { n: 1 }), t('classedition.write', { n: '1' })].every((x) => !/raderna|klasser|rows|classes/.test(x)), 'one is one (J148)');
      assert.ok(after.runs[0].results['ids:' + file.id].n > 0, 'the IDS file finds what it is made to find');
      await datasets.updateMeta(model.id, { description: 'Ny text' });
      await new Promise((r) => setTimeout(r, 200));
      assert.equal((await line()).runs.length, 3, 'a changed description is no new version');
      assert.ok((await D.require('data/ifc-validation').results(model.id)).ids.fail > 0, 'the card Validera modellen has the result');
    } finally { Object.assign(watch.limits, was); await watch.update({ id: model.id }, () => null); history.replaceState(null, '', location.pathname + location.search); root.remove(); }
  });
  test('version checks: cleanup', async () => { for (const id of made) await D.require('data/datasets').remove(id); });
})();
