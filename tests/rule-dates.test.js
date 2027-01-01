// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the rules that change on a day (P-364, data/rule-dates): the editions open to a case around each day of the transitional
 * provisions, where the day comes from, and the choice in Energi that follows it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }

  test('rules by the day of the case: before, between and after the transitional days (P-364)', async (assert) => {
    const { editions, isDay } = await D.ensure(['analysera'], () => D.require('data/rule-dates'));
    const open = (family, day) => editions(family, day).open;
    assert.deepEqual([open('energy', '2026-09-30'), editions('energy', '2026-09-30').coming], [['bbr29'], ['bfs2026']], 'BFS 2026:9 is not in force yet');
    assert.deepEqual([open('energy', '2026-10-01'), open('energy', '2027-09-30')], [['bbr29', 'bfs2026'], ['bbr29', 'bfs2026']], 'a year to choose in');
    assert.deepEqual([open('energy', '2027-10-01'), editions('energy', '2027-10-01').past], [['bfs2026'], ['bbr29']]);
    assert.deepEqual([open('building', '2025-06-30'), open('building', '2025-07-01'), open('building', '2026-06-30'), open('building', '2026-07-01')], [['bbr'], ['bbr', 'bfs2024'], ['bbr', 'bfs2024'], ['bfs2024']]);
    assert.deepEqual([open('application', '2027-02-28'), open('application', '2027-03-01')], [['sfs2026-712'], ['sfs2026-2154']], 'a list of its own for a preliminary decision (Lag 2026:2154)');
    assert.deepEqual(['2026-12-23', '2026-12-31', '2027-01-01', '2027-10-01'].map((day) => open('works', day).join(' ')), ['sfs2025-974', 'sfs2025-974', 'sfs2026-746', 'sfs2026-746'], 'one wording of PBL chapter 8 to a case, the new one from its day (P-366)');
    assert.deepEqual([open('deviation', '2027-02-28'), open('deviation', '2027-03-01')], [['sfs2025-974'], ['sfs2026-2154']], 'what 9 kap. 60 § PBL allows, by the day of the decision (P-367)');
    assert.deepEqual([isDay('2026-02-28'), isDay('2026-02-31'), isDay('2026-2-1'), isDay('')], [true, false, false, false]);
    return 'ok';
  });

  test('rules by the day of the case: the control plan\'s day goes before the own, and Energi offers what holds (P-364)', async (assert) => {
    await D.ensure(['analysera']);
    const dates = D.require('data/rule-dates'); const datasets = D.require('data/datasets'); let ds = null;
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house().text], 'hus.ifc'), { format: 'model' }, null, 'Hus');
      assert.deepEqual(await dates.dayOf(ds.id), { day: dates.today(), from: 'today' });
      await dates.setDay(ds.id, '2026-09-01');
      assert.deepEqual(await dates.dayOf(ds.id), { day: '2026-09-01', from: 'own' });
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      const rules = () => { const x = q('[data-energy-rules]'); return x ? x.options.map((o) => o.value).join(' ') : ''; };
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'energy' } }); shell.activate('analysera');
      await waitFor(() => rules() === 'bbr29', 30000, 'only BBR 29 for a case from September 2026');
      const day = q('[data-rule-date]'); day.value = '2027-11-01'; day.dispatchEvent(new Event('change'));
      await waitFor(() => rules() === 'bfs2026', 15000, 'only BFS 2026:9 a year later');
      // Half typed and left: the day kept goes, and the redrawn field says why (K19).
      const half = q('[data-rule-date]'); Object.defineProperty(half, 'half', { value: true }); half.control.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await waitFor(() => { const x = q('[data-rule-date]'); return x && x !== half && x.dataset.ruleDate === 'today' && x.error === D.require('ui/i18n').t('field.date.half'); }, 15000, 'the lines follow the empty day'); assert.equal((await dates.dayOf(ds.id)).from, 'today');
      const plan = D.require('data/control-plan');
      await plan.setInfo(ds.id, { project: { applied: '2026-11-02' } });
      assert.deepEqual(await dates.dayOf(ds.id), { day: '2026-11-02', from: 'plan' }, 'the control plan knows');
      const made = await D.require('ui/analysis/rule-date').create(ds, 'building', 'bfs2024', () => {});
      assert.deepEqual([made.open, made.el.querySelector('[data-rule-other]')], [['bfs2024'], null]);
      // Kontrollera's rules with a section say how the law of the case's day follows an altered building, and never January's in December (P-366).
      await D.ensure(['kontrollera', 'issues']);
      for (const [applied, law, other, storeys] of [['2026-12-31', 'sfs2025-974', '5 b', 'tre'], ['2027-01-01', 'sfs2026-746', 'påtagligt', 'fyra']]) {
        await plan.setInfo(ds.id, { project: { applied } });
        const card = D.require('ui/kinds/rules-card').card({ ui: { button: D.require('ui/basic').button } }, ds); root.appendChild(card);
        const line = await waitFor(() => card.querySelector('[data-rules-works]'), 15000, 'the law of ' + applied);
        assert.equal(line.getAttribute('data-rules-works'), law); assert.equal(line.textContent, D.t('rulelib.works.' + law) + ' ' + D.t('rulelib.works.lift.' + law));
        if (D.require('ui/i18n').language() === 'sv') assert.ok(line.textContent.includes(storeys) && !line.textContent.includes(other), 'only its own wording');
        card.remove();
      }
      await plan.setInfo(ds.id, { project: { applied: '2025-03-01' } });
      const old = await D.require('ui/analysis/rule-date').create(ds, 'building', 'bfs2024', () => {});
      assert.ok(old.el.querySelector('[data-rule-other="bfs2024"]'), 'the tool says that it counts by other rules than the case\'s');
    } finally { root.remove(); if (ds) { await dates.setDay(ds.id, ''); await datasets.remove(ds.id).catch(() => {}); } }
    return 'ok';
  }, 120000);
})();
