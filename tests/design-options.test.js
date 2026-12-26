// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the design alternatives (P-329, data/design-options, ui/bearbeta/design-options-panel): what is hidden, the comparison
 * with its gaps told, the panel that makes them of what is marked, one shown at a time in 3D and in plan, kept over an undo and never
 * in the IFC file, and the choice as a step in Ändringar.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); }
  }

  test('design alternatives: what hides, the form kept, and the quantities beside each other with their gaps (P-329)', async (assert) => {
    const d = await D.ensure(['bearbeta'], () => D.require('data/design-options'));
    const stair = { name: 'Trappa', shown: 'A', alternatives: [{ name: 'A', guids: ['a', 'both'] }, { name: 'B', guids: ['b', 'both'] }] };
    assert.deepEqual(d.hiddenOf([stair]), ['b'], 'what the one shown shares with another stays');
    assert.deepEqual(d.hiddenOf([Object.assign({}, stair, { shown: null })]), [], 'all shown');
    assert.deepEqual(d.hiddenOf([stair, { name: 'Fasad', shown: 'B', alternatives: [{ name: 'A', guids: ['c'] }, { name: 'B', guids: [] }] }]), ['b', 'c'], 'an empty alternative is one too');
    assert.deepEqual(d.clean({ form: 'other', questions: [stair] }), []);
    assert.deepEqual(d.clean({ form: d.FORM, questions: [Object.assign({}, stair, { shown: 'gone' }), null] }).map((q) => [q.name, q.shown, q.alternatives.length]), [['Trappa', null, 2]]);
    const elements = new Map([['a', { id: 1, type: 'IfcStair' }], ['b', { id: 2, type: 'IfcStair' }], ['both', { id: 3, type: 'IfcWall' }]]);
    const rows = d.compare(stair.alternatives, elements, [{ id: 1, namn: 'NetVolume', varde: 2 }, { id: 1, namn: 'GrossVolume', varde: 3 }, { id: 3, namn: 'GrossVolume', varde: 5 }]);
    assert.deepEqual(rows.map((r) => [r.type, r.measure, r.values.map((v) => [v.value, v.of, v.count])]), [
      ['IfcStair', 'count', [[1, 1, 1], [1, 1, 1]]], ['IfcStair', 'volume', [[2, 1, 1], [0, 0, 1]]], ['IfcStair', 'grossVolume', [[3, 1, 1], [0, 0, 1]]], ['IfcWall', 'count', [[1, 1, 1], [1, 1, 1]]], ['IfcWall', 'grossVolume', [[5, 1, 1], [5, 1, 1]]]]);
    return 'ok';
  });

  test('design alternatives: a divided wall is measured once beside an undivided one (P-2655)', (assert) => {
    const d = D.require('data/design-options'); const vol = (id, v) => ({ id, namn: 'NetVolume', varde: v });
    const elements = new Map([['whole', { id: 1, type: 'IfcWall' }], ['divided', { id: 2, type: 'IfcWall' }], ['p1', { id: 3, type: 'IfcBuildingElementPart' }], ['p2', { id: 4, type: 'IfcBuildingElementPart' }], ['clad', { id: 5, type: 'IfcCovering' }]]);
    const all = [vol(1, 2), vol(2, 2), vol(3, 1.2), vol(4, 0.7), vol(5, 0.1)]; const covers = new Map([[2, [3, 4]]]);
    const of = (b) => d.compare([{ name: 'A', guids: ['whole'] }, { name: 'B', guids: b }], elements, all, covers).filter((r) => r.measure === 'volume').map((r) => [r.type, ...r.values.map((v) => [Number(v.value.toFixed(3)), v.of, v.told])]);
    assert.deepEqual(of(['divided', 'p1', 'p2', 'clad']), [['IfcBuildingElementPart', [0, 0, 0], [1.9, 2, 0]], ['IfcCovering', [0, 0, 0], [0.1, 1, 0]], ['IfcWall', [2, 1, 0], [0, 0, 1]]], 'the whole in its parts, the cladding added');
    assert.deepEqual(of(['divided']), [['IfcWall', [2, 1, 0], [2, 1, 0]]], 'the whole alone keeps its volume');
    assert.deepEqual(of(['divided', 'p1']), [['IfcBuildingElementPart', [0, 0, 0], [0, 0, 1]], ['IfcWall', [2, 1, 0], [2, 1, 0]]], 'with some of its parts the whole says more');
  });

  test('design alternatives in Bearbeta: made of what is marked, one shown at a time in 3D and in plan, compared, kept, and chosen (P-329)', async (assert) => {
    const datasets = D.require('data/datasets');
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    let id = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      id = (await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Alternativhus')).id;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset');
      shell.store.set({ selectedId: id });
      shell.activate('rita');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      const press = (sel) => q(sel + ' button').click();
      await waitFor(() => q('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const hd = q('.dm-model-host')._dmModel;
      const walls = (await (await datasets.ensureOpen(id)).engine.exec("select id from data where vaning = 'Plan 1' and typ like 'IfcWall%' order by id"))[0].values.map((r) => Number(r[0]));
      assert.equal(walls.length, 2);
      press('[data-model-designs-toggle]');
      await waitFor(() => q('.dm-right [data-model-designs-new]'), 8000, 'the panel');
      q('[data-model-designs-name]').value = 'Vägg'; q('[data-model-designs-name]').dispatchEvent(new Event('input'));
      press('[data-model-designs-new]');
      await waitFor(() => q('[data-model-designs-question="Vägg"]'), 8000, 'the question');
      press('[data-model-designs-alternative-new]');
      await waitFor(() => /\S/.test(q('[data-model-designs-said]').textContent), 8000, 'nothing marked is said');
      const add = async (wall, name) => {
        hd.select([wall]);
        const field = q('[data-model-designs-alternative-name]'); field.value = name; field.dispatchEvent(new Event('input'));
        press('[data-model-designs-alternative-new]');
        await waitFor(() => q(`[data-model-designs-alternative="${name}"]`), 8000, name);
      };
      await add(walls[0], 'A'); await add(walls[1], 'B');
      // Its buttons stand on the row of its name, however narrow the panel (P-1560).
      for (const line of root.querySelectorAll('[data-model-designs-alternative]')) {
        const name = line.firstElementChild.getBoundingClientRect(); if (!name.height) continue; // the inspector is a closed sheet in a narrow window
        for (const b of line.querySelectorAll('button')) { const r = b.getBoundingClientRect(); assert.ok(r.height > 0 && r.top < name.bottom && r.bottom > name.top, `${b.getAttribute('aria-label') || b.textContent} beside ${line.firstElementChild.textContent}`); }
      }
      // With a longer name in a narrow sheet they go under it together, and the name is not squeezed to a word a line.
      const narrow = /** @type {any} */ (q('[data-model-designs-alternative]').cloneNode(true)); narrow.style.width = '270px'; narrow.firstElementChild.textContent = 'Två rum och kök: 2 byggdelar'; root.appendChild(narrow);
      const text = narrow.firstElementChild.getBoundingClientRect(); const tops = new Set(Array.from(narrow.querySelectorAll('button')).map((b) => Math.round((b.getBoundingClientRect().top + b.getBoundingClientRect().bottom) / 2)));
      assert.ok(text.width >= 90 && tops.size === 1 && narrow.scrollWidth <= narrow.clientWidth, `${text.width} px for the name, ${tops.size} rows of buttons`); narrow.remove();
      const state = (await datasets.ensureOpen(id)).meta.alternatives;
      assert.deepEqual([state.questions.length, state.questions[0].alternatives.map((a) => [a.name, a.guids.length]), state.questions[0].shown], [1, [['A', 1], ['B', 1]], 'B'], 'kept with the model');
      const met = (w) => { const b = hd.boundsIfc([w]); const mid = b.min.map((v, k) => (v + b.max[k]) / 2); hd.standardView('top'); hd.redraw(); return hd.elementsAt(...hd.screenOf([mid[0], mid[1], b.max[2]])).map((x) => x.id); };
      await waitFor(() => !met(walls[0]).includes(walls[0]), 5000, 'A hidden');
      assert.ok(met(walls[1]).includes(walls[1]), 'B shows');
      press('[data-model-designs-compare]');
      const row = await waitFor(() => q('[data-model-designs-row$="|count"]'), 8000, 'the comparison');
      assert.deepEqual(Array.from(row.querySelectorAll('td')).map((x) => x.textContent), ['1', '1']);
      // In plan the one not shown is neither drawn nor picked, and comes back with Alla.
      const menu = q('[data-model-tools-storey]'); menu.items().find((x) => x.id === 'Plan 1').onSelect();
      q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
      const plan = await waitFor(() => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey; }, 30000, 'the plan');
      assert.deepEqual(walls.map((w) => plan.drawn().has(w)), [false, true], 'in plan');
      const show = q('[data-model-designs-show]'); const chosen = show.querySelector('select') || show;
      chosen.value = ''; chosen.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => plan.drawn().has(walls[0]), 8000, 'both in plan again');
      const bytes = await datasets.exportBytes(id);
      const file = await D.require('data/model').original(id);
      assert.ok(!new TextDecoder().decode(file.bytes).includes('Vägg A') && !/dataspatium-alternatives/.test(new TextDecoder().decode(file.bytes)), 'nothing of it in the IFC file');
      await datasets.replaceBytes(id, bytes, { action: 'restore' });
      assert.equal((await D.require('data/design-options').read(id))[0].alternatives.length, 2, 'kept over a version laid back');
      // The first step of the session: the tools come with it, waited for.
      press('[data-model-designs-decide="A"]');
      await waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 1, 20000, 'the deletion in Ändringar: ' + (q('[data-model-designs-error]') || {}).textContent);
      await waitFor(() => { const x = q('[data-model-designs-show]'); return x && x.value === 'A'; }, 8000, 'the one decided on shows');
      // With the panel closed the view says what is hidden, and shows everything again (P-1558).
      const bar = () => q('[data-model-designs-bar]'); assert.ok(bar().hidden, 'nothing under the view while the panel says it');
      press('[data-model-designs-toggle]');
      await waitFor(() => !bar().hidden && /Vägg: A/.test(bar().textContent), 5000, 'what is hidden, said under the view');
      press('[data-model-designs-bar-all]');
      await waitFor(() => bar().hidden && plan.drawn().has(walls[1]), 8000, 'everything shown again');
      return 'ok';
    } finally {
      root.remove();
      if (id) await datasets.remove(id);
      D.require('viz/model-draw').clearCache();
    }
  }, 120000);
})();
