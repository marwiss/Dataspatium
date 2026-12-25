// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the sum of the elements marked (P-956): ui/bearbeta/marked-sum, and the file's quantities read for some elements alone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  test('marked sum: the file first, then what is measured, and how many have no value', async (assert) => {
    const sum = await D.ensure(['ai'], () => D.require('ui/bearbeta/marked-sum')); const quantities = D.require('analysis/element-quantities');
    const file = (langd, area, volym) => ({ langd, area, volym });
    const got = sum.sums([{ id: 1, typ: 'IfcWall', file: file(4, 10, 2) }, { id: 2, typ: 'IfcWall', file: file(6, null, 3) }, { id: 3, typ: null, file: null }], () => null);
    assert.deepEqual([got.langd, got.volym], [{ sum: 10, measured: 0, lacking: 1 }, { sum: 5, measured: 0, lacking: 1 }]);
    assert.deepEqual([got.area.sum, got.area.lacking], [10, 2], 'an element without a value is told, not counted as nothing');
    const keep = quantities.kindOf;
    quantities.kindOf = (typ, stats, kind) => (stats && kind === 'area' ? stats.a : null);
    try { const x = sum.sums([{ id: 1, typ: 'IfcWall', file: file(null, 10, null) }, { id: 2, typ: 'IfcWall', file: null }], (id) => ({ a: id * 7 })); assert.deepEqual(x.area, { sum: 24, measured: 1, lacking: 0 }); } finally { quantities.kindOf = keep; }
    // The weight, of the file alone (P-1005), and those without a value marked by themselves.
    const w = sum.sums([{ id: 1, typ: 'IfcBeam', file: { vikt: 120, langd: 3 } }, { id: 2, typ: 'IfcBeam', file: { langd: 2 } }], () => null); assert.deepEqual([w.vikt, w.without.vikt, w.without.langd], [{ sum: 120, measured: 0, lacking: 1 }, [2], []]);
    const marked = []; const rows = [{ id: 1, typ: null, file: { vikt: 120, langd: 3 } }, { id: 2, typ: null, file: { langd: 2 } }]; const el = sum.part({}, { ids: [1, 2], version: 'v', read: async () => rows, stats: () => null, mark: (ids) => marked.push(ids) }); document.body.append(el);
    try {
      const t0 = performance.now(); let b = null; while (!b && performance.now() - t0 < 5000) { await new Promise((r) => setTimeout(r, 20)); b = el.querySelector('[data-sum-mark="vikt"] button'); }
      assert.ok(b, 'the button of those without a weight'); /** @type {any} */ (b).click(); assert.deepEqual([marked, el.querySelectorAll('[data-sum-mark]').length, el.getAttribute('data-sum-vikt')], [[[2]], 1, '120'], 'none where all have a value, or none has');
    } finally { el.remove(); }
    assert.deepEqual(sum.sums([], () => null).langd, { sum: null, measured: 0, lacking: 0 });
    return 'ok';
  }, 60000);
})();
