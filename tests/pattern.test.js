// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Rad eller rutnät (P-721; data/pattern, ui/bearbeta/pattern-edit): rows and grids read from where elements stand, the
 * core's steps that give them another number or distance (followed here by moving points as the core moves elements), and the panel
 * on a small IFC file whose storey is turned 90 degrees.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const created = [];
  const load = () => D.ensure(['ai', 'import']);
  const lattice = (m, n, a, b) => Array.from({ length: m * n }, (_, k) => ({ id: k + 1, p: [2 + a[0] * (k % m) + b[0] * Math.floor(k / m), 1 + a[1] * (k % m) + b[1] * Math.floor(k / m), 0] })).reverse();
  /** Where the elements stand after the steps, the refs numbered as the core numbers them. */
  function follow(items, steps) {
    const at = new Map(items.map((x) => [x.id, x.p])); const refs = []; let made = 0;
    for (const one of steps) {
      const { tool, args } = one(refs); const mine = [];
      if (args.ids.some((id) => !at.has(id))) throw new Error('an element that is not there: ' + args.ids.join());
      const moved = (id, k) => [at.get(id)[0] + k * args.dx, at.get(id)[1] + k * args.dy, at.get(id)[2] + k * args.dz];
      if (tool === 'delete_elements') for (const id of args.ids) at.delete(id);
      else if (tool === 'transform_elements') for (const id of args.ids) at.set(id, moved(id, 1));
      else for (let k = 1; k < args.count; k++) for (const id of args.ids) { const ref = 'new-' + (++made); at.set(ref, moved(id, k)); mine.push(ref); }
      refs.push(mine);
    }
    return Array.from(at, ([id, p]) => ({ id, p }));
  }

  test('pattern: a row and a grid, square or skew, are read from the elements\' places and take another number and distance', async (assert) => {
    await load();
    const pattern = D.require('data/pattern');
    for (const [m, n, a, b] of [[5, 1, [1.2, 0], [0, 0]], [4, 3, [1, 0], [0, 2]], [3, 3, [1, 0], [1, 1]]]) {
      const items = lattice(m, n, a, b); const was = pattern.find(items);
      assert.ok(was.even && was.counts.reduce((x, y) => x * y, 1) === m * n, `${m} × ${n}: ${JSON.stringify(was.counts || was.error)}`);
      for (const more of [2, -1]) {
        const counts = was.counts.map((c) => c + more); const spacing = was.steps.map((v) => Math.hypot(...v) * 1.5);
        const plan = pattern.steps(was, { counts, spacing }); const now = pattern.find(follow(items, plan.steps));
        assert.deepEqual([now.even, now.counts, now.steps.map((v) => Math.round(Math.hypot(...v) * 1000))], [true, counts, spacing.map((v) => Math.round(v * 1000))], `${m} × ${n} with ${more}`);
      }
      assert.equal(pattern.steps(was, { counts: was.counts, spacing: was.steps.map((v) => Math.hypot(...v)) }).steps.length, 0, 'nothing changed takes no step');
    }
    const uneven = pattern.find([0, 1, 2.5].map((x, i) => ({ id: i, p: [x, 0, 0] })));
    assert.ok(uneven.even === false && pattern.steps(uneven, { counts: [3], spacing: [1] }).moved === 1, 'an uneven row becomes even');
    assert.equal(pattern.find(lattice(4, 3, [1, 0], [0, 2]).slice(1)).error, 'none', 'a grid with a hole is none');
    assert.equal(pattern.find([{ id: 1, p: [0, 0, 0] }, { id: 2, p: [0, 0, 0] }]).error, 'same');
    assert.equal(pattern.find([{ id: 1, p: [0, 0, 0], x: [1, 0, 0] }, { id: 2, p: [1, 0, 0], x: [0, 1, 0] }]).error, 'turned');
    assert.equal(pattern.steps(uneven, { counts: [0], spacing: [1] }).error, 'count');
    assert.equal(pattern.steps(uneven, { counts: [3], spacing: [0] }).error, 'spacing');
    return 'ok';
  });

  test('pattern: the panel reads a row in the plane of its turned storey and puts the change in the change set, whole or not at all', async (assert) => {
    await load();
    const guid = (n) => '0Pattern' + String(n).padStart(14, '0');
    const lines = ["#1=IFCPROJECT('" + guid(1) + "',$,'P',$,$,$,$,(#4),#2);", '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', "#4=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#6,$);",
      '#5=IFCCARTESIANPOINT((0.,0.,0.));', '#6=IFCAXIS2PLACEMENT3D(#5,$,$);', '#7=IFCDIRECTION((0.,0.,1.));', '#8=IFCDIRECTION((0.,1.,0.));', '#9=IFCAXIS2PLACEMENT3D(#5,#7,#8);', '#10=IFCLOCALPLACEMENT($,#9);',
      "#11=IFCBUILDING('" + guid(2) + "',$,'B',$,$,#10,$,$,.ELEMENT.,$,$,$);", '#12=IFCLOCALPLACEMENT(#10,#6);', "#13=IFCBUILDINGSTOREY('" + guid(3) + "',$,'Plan 1',$,$,#12,$,$,.ELEMENT.,0.);",
      "#14=IFCRELAGGREGATES('" + guid(4) + "',$,$,$,#1,(#11));", "#15=IFCRELAGGREGATES('" + guid(5) + "',$,$,$,#11,(#13));"];
    const ids = [];
    for (let k = 0; k < 4; k++) {
      const n = 20 + k * 4; ids.push(n + 3);
      lines.push(`#${n}=IFCCARTESIANPOINT((${k * 2}.,1.,0.));`, `#${n + 1}=IFCAXIS2PLACEMENT3D(#${n},$,$);`, `#${n + 2}=IFCLOCALPLACEMENT(#12,#${n + 1});`, `#${n + 3}=IFCCOLUMN('${guid(10 + k)}',$,'Pelare ${k + 1}',$,$,#${n + 2},$,$,.COLUMN.);`);
    }
    lines.push("#60=IFCRELCONTAINEDINSPATIALSTRUCTURE('" + guid(6) + "',$,$,$,(" + ids.map((i) => '#' + i).join(',') + '),#13);');
    const text = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('p.ifc','2026-01-01T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4X3_ADD2'));", 'ENDSEC;', 'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
    const ds = await D.require('io/import').run(new File([text], 'pelare.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Pelarrad'); created.push(ds.id);
    const writeTools = D.require('ai/write-tools'); let cs = writeTools.create(ds.id); let done = 0;
    const open = (add) => D.require('ui/bearbeta/pattern-edit').create({ datasetId: ds.id, ids, ops: () => cs.ops, add: add || ((tool, args) => writeTools.call(cs, tool, args)), onDone: (n) => { done = n; } });
    const type = (el, value) => { el.value = value; el.dispatchEvent(new Event('input')); };
    const a = open();
    await a.read();
    assert.equal(a.state.error, '', 'read');
    assert.equal(a.el.querySelector('[data-pattern-found]').textContent, t('pattern.row', { n: 4 }), 'four in a row');
    assert.deepEqual([a.el.querySelector('[data-pattern-count]').value, a.el.querySelector('[data-pattern-spacing]').value].map((v) => D.require('data/measure-text').metres(v)), [4, 2]);
    const rests = () => a.el.querySelector('[data-pattern-apply]').hasAttribute('disabled'); assert.ok(rests(), 'nothing to change, nothing to press (G475)'); type(a.el.querySelector('[data-pattern-count]'), '0'); assert.ok(rests(), 'no such number');
    type(a.el.querySelector('[data-pattern-count]'), '6'); type(a.el.querySelector('[data-pattern-spacing]'), '1500 mm');
    assert.equal(a.el.querySelector('[data-pattern-change]').textContent, t('pattern.change', { added: '2', removed: '0', moved: '3' }), 'what it takes, before it is done'); assert.ok(!rests(), 'and it can be done');
    assert.equal(await a.apply(), 4);
    assert.deepEqual(cs.ops.map((op) => [op.tool, op.ids, op.dx, op.dy]), [['transform_elements', [ids[1]], -0.5, 0], ['transform_elements', [ids[2]], -1, 0], ['transform_elements', [ids[3]], -1.5, 0], ['array_elements', [ids[3]], 1.5, 0]], 'along the storey\'s own x axis, whichever way the storey is turned');
    assert.ok(done === 4 && cs.ops[3].count === 3, 'two copies after the last');
    const b = open();
    await b.read();
    assert.equal(b.state.error, t('pattern.err.waiting'), 'not on top of moves that are not approved');
    // A step refused takes back those before it.
    cs = writeTools.create(ds.id); let calls = 0;
    const c = open((tool, args) => (tool !== 'manage_changeset' && ++calls === 2 ? { error: 'nej' } : writeTools.call(cs, tool, args)));
    await c.read();
    type(c.el.querySelector('[data-pattern-spacing]'), '1');
    assert.equal(await c.apply(), 0);
    assert.deepEqual([c.state.error, cs.ops.length], ['nej', 0], 'whole or not at all');
    // Fewer: the last ones are deleted, which the person confirms before the approval.
    const d = open();
    await d.read();
    type(d.el.querySelector('[data-pattern-count]'), '3');
    await d.apply();
    assert.deepEqual(cs.ops.map((op) => [op.tool, op.ids]), [['delete_elements', [ids[3]]]]);
    return 'ok';
  });

  test('pattern: cleanup', async () => {
    for (const id of created) await D.require('data/datasets').remove(id).catch(() => {});
    return 'ok';
  });
})();
