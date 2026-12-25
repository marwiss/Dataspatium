// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for which elements lack a cost (P-957): data/cost-coverage, and Saknar kostnad in Kostnader with the elements marked.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixture = D.require('tests/strip-fixture');

  test('cost coverage: an element has its cost itself, by its type, its task, its parts or its whole', async (assert) => {
    await D.ensure(['ai']);
    const coverage = D.require('data/cost-coverage');
    const g = (n) => "'0Cover" + String(n).padStart(16, '0') + "'"; const wall = (n) => `#${n}=IFCWALL(${g(n)},$,'W${n}',$,$,$,$,$,$);`;
    const read = await coverage.load(fixture.file([1, 2, 3, 4, 5, 6, 7, 8].map(wall).concat([`#20=IFCWALLTYPE(${g(20)},$,'T',$,$,$,$,$,$,.SOLIDWALL.);`, `#21=IFCRELDEFINESBYTYPE(${g(21)},$,$,$,(#2),#20);`, `#22=IFCRELAGGREGATES(${g(22)},$,$,$,#3,(#4));`, `#23=IFCRELAGGREGATES(${g(23)},$,$,$,#5,(#6));`,
      `#30=IFCTASK(${g(30)},$,'Bygg',$,$,'1',$,$,$,.F.,$,$,$);`, `#31=IFCRELASSIGNSTOPROCESS(${g(31)},$,$,$,(#7),$,#30,$);`, `#40=IFCCOSTITEM(${g(40)},$,'a',$,$,$,$,(#41),$);`, '#41=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(5.),$,$,$,$,$,$,$);',
      `#42=IFCRELASSIGNSTOCONTROL(${g(42)},$,$,$,(#1,#20,#3,#6,#30),$,#40);`, `#43=IFCCOSTITEM(${g(43)},$,'b',$,$,$,$,$,$);`, `#44=IFCRELASSIGNSTOCONTROL(${g(44)},$,$,$,(#8),$,#43);`])));
    const elements = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((id) => ({ id, typ: 'IfcWall', typnamn: null })).concat([{ id: 10, typ: 'IfcOpeningElement', typnamn: null }]);
    const ids = (got) => [got.count, got.missing.map((e) => e.id), got.unpriced.map((e) => e.id)];
    assert.deepEqual(ids(coverage.of(read, elements)), [9, [9], [8]], 'an item without a price is told apart, and an opening costs nothing');
    assert.deepEqual(ids(coverage.of(read, elements, [9])), [9, [], [8]], 'steps that wait count');
    assert.deepEqual(coverage.groups([{ id: 1, typ: 'IfcDoor' }, { id: 2, typ: 'IfcWall', typnamn: 'A' }, { id: 3, typ: 'IfcWall', typnamn: 'A' }]), [{ typ: 'IfcWall', typnamn: 'A', ids: [2, 3] }, { typ: 'IfcDoor', typnamn: '', ids: [1] }]);
    return 'ok';
  }, 60000);

  test('costs in Bearbeta: Saknar kostnad lists the elements without one and marks them, and the inspector sums the marked', async (assert) => {
    await fixture.open('costs5d', async ({ root, q, walls, bare }) => {
      q('[data-uncosted-open]').click();
      const missing = await fixture.waitFor(() => q('[data-uncosted="missing"]'), 20000, 'the elements without a cost');
      const n = Number(missing.getAttribute('data-count')); assert.ok(n > 2, String(n));
      assert.equal(q('[data-uncosted-sum]').getAttribute('data-uncosted-sum'), String(n));
      const listed = Array.from(root.querySelectorAll('[data-uncosted-group^="IfcWall"]')).reduce((a, x) => a + Number(x.getAttribute('data-count')), 0);
      assert.equal(listed, walls.length - 1, 'every wall but the one with its cost');
      assert.equal(bare('[data-costs5d]'), 0, 'every button has its tip');
      missing.querySelector('[data-uncosted-mark] button, [data-uncosted-mark]').click();
      const sum = await fixture.waitFor(() => { const x = q(`.dm-right [data-model-marked-sum="${n}"]`); return x && x.hasAttribute('data-sum-volym') ? x : null; }, 20000, 'the sum of the marked');
      assert.ok(Number(sum.getAttribute('data-sum-volym')) > 0 && Number(sum.getAttribute('data-sum-langd')) > 0, sum.outerHTML.slice(0, 200));
    });
    return 'ok';
  }, 240000);
})();
