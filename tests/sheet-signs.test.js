// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the signs on a drawing (P-951; viz/sheet-signs, `signs` of data/model-drawings, ui/viz/drawing-signs): what each says and
 * how it is drawn, a plan's heights read from the model, the same in the sheet, DXF and IFC, and the clicks that place them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const h = D.require('ui/base').h;
  const PLAN = { kind: 'plan', storey: 'Plan 1' };
  const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };
  async function withHouse(name, options, fn) {
    const datasets = D.require('data/datasets'); const house = await D.require('io/import').run(D.require('tests/fixtures/drawing-house').ifcFile(options), { format: 'model' }, null, name);
    try { const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); return await fn({ house, sheets, ds: await datasets.get(house.id) }); } finally { await datasets.remove(house.id).catch(() => {}); }
  }
  const num = (v, n) => D.require('ui/i18n').formatNumber(v, { minimumFractionDigits: n, maximumFractionDigits: n });

  test('sheet signs P-951: a height, a slope, an angle and a radius are worked out where they are not typed', async (assert) => {
    const s = await D.ensure(['kontrollera'], () => D.require('viz/sheet-signs')); const says = (sign, o = { upright: true }) => s.resolve([sign], o)[0].said;
    assert.equal(says({ kind: 'level', points: [[1, 2.4]] }), '+' + num(2.4, 2)); assert.equal(says({ kind: 'level', points: [[1, -0.3]] }), '−' + num(0.3, 2)); assert.equal(says({ kind: 'level', points: [[1, 5]] }, { upright: false, heights: [0] }), '+' + num(0, 2), 'a plan has the model\'s');
    assert.equal(says({ kind: 'level', points: [[1, 5]] }, { upright: false, heights: [null] }), '', 'and nothing over nothing'); assert.equal(says({ kind: 'level', points: [[1, 2]], text: 'FG +2,1' }), 'FG +2,1');
    assert.equal(says({ kind: 'slope', points: [[0, 1], [12, 0]] }), '1:12'); assert.equal(says({ kind: 'slope', points: [[0, 0], [1, 1]] }), '45°'); assert.equal(says({ kind: 'slope', points: [[0, 0], [1, 1]] }, { upright: false }), '');
    assert.deepEqual(s.resolve([{ kind: 'slope', points: [[0, 0], [1, 1]] }], { upright: true })[0].points, [[1, 1], [0, 0]], 'points down');
    assert.equal(says({ kind: 'angle', points: [[0, 0], [2, 0], [0, 3]] }), '90°'); assert.equal(says({ kind: 'angle', points: [[0, 0], [-2, -0.001], [-2, 0.001]] }), num(0.1, 1) + '°', 'across the half turn');
    assert.ok(/^R 3\D?000$/.test(says({ kind: 'radius', points: [[3, 0], [0, 3], [-3, 0]] }))); assert.equal(s.circleOf([0, 0], [1, 1], [2, 2]), null);
    assert.equal(s.resolve([{ kind: 'level', points: [[1, 2]] }, { kind: 'level', points: [[9, 2]] }], { upright: true, inside: (p) => p[0] < 5 }).length, 1, 'what lies outside the part shown is left out');
    const bows = s.cloudPath([0, 0, 40, 20], 1); assert.ok(Math.min(...bows.map((p) => p[0])) < -1 && Math.max(...bows.map((p) => p[1])) > 21 && !bows.some((p) => p[0] > 3 && p[0] < 37 && p[1] > 0.1 && p[1] < 19.9), 'the bows go outwards');
  });

  test('sheet signs P-951: the definition keeps what is a sign, a cloud only with its revision', (assert) => {
    const m = D.require('data/model-drawings'); const read = (signs) => m.normalise({ drawings: [{ ...PLAN, signs }] }, ['Plan 1']).drawings[0].signs;
    assert.deepEqual(read([{ kind: 'cloud', points: [[0, 0], [1.000004, 1]], revision: 'B' }, { kind: 'cloud', points: [[0, 0], [1, 1]] }, { kind: 'break', points: [[0, 0], [1, 1]], text: 'x' }, { kind: 'angle', points: [[0, 0], [1, 1]] }, { kind: 'level', points: [[0, 'x']] }, { kind: 'x', points: [] }]),
      [{ kind: 'cloud', points: [[0, 0], [1, 1]], revision: 'B' }, { kind: 'break', points: [[0, 0], [1, 1]] }]);
    const parts = D.has('ui/viz/drawing-parts') ? D.require('ui/viz/drawing-parts') : null; if (!parts) return;
    const d = { ...PLAN, signs: read([{ kind: 'break', points: [[0, 0], [1, 1]] }]), tags: [{ cls: 'IFCWALL', paths: ['Name'] }] };
    assert.ok(parts.asKind(d, 'ceiling', ['Plan 1'], []).signs && !parts.asKind(d, 'section', ['Plan 1'], []).signs && parts.asKind(d, 'section', ['Plan 1'], []).tags && !parts.detailOf(d, [0, 0, 1, 1], []).signs);
  });

  test('sheet signs P-951: on the plan and the section, in the sheet, CAD and IFC, the plan\'s heights the model\'s', async (assert) => {
    await withHouse('Teckenhuset', { arc: true }, async ({ house, ds, sheets }) => {
      const plan = [{ kind: 'cloud', points: [[1, 1], [4, 3]], revision: 'B' }, { kind: 'break', points: [[7, 1], [7, 7]] }, { kind: 'walk', points: [[2, 4], [5, 4]], text: 'UPP' }, { kind: 'slope', points: [[2, 5], [5, 5]], text: '1:50' }, { kind: 'level', points: [[3, 6]] }, { kind: 'angle', points: [[0, 0], [3, 0], [0, 3]] }, { kind: 'radius', points: [[16, 0], [15.1213, 2.1213], [13, 3]] }];
      const section = [{ kind: 'level', points: [[5, 2.4]] }, { kind: 'slope', points: [[2, 1], [4, 3]] }];
      const list = [{ ...PLAN, signs: plan, revisions: { rows: [{ revision: 'B', date: '2026-01-02', text: 'Fönster' }] } }, { kind: 'section', id: 'A', axis: 'y', at: 3.1, signs: section }, { kind: 'elevation', side: '-y', signs: section }];
      const got = (await sheets.sheetsOf(ds, { drawings: list })).sheets; const said = (o) => o.facts.signs.map((x) => x.said);
      const words = said(got[0]); assert.deepEqual(words.slice(0, 4), ['B', '', 'UPP', '1:50']); assert.equal(words[4], '+' + num(0, 2), 'the floor\'s top'); assert.equal(words[5], '90°'); assert.ok(/^R 3\D?000$/.test(words[6]), words[6]);
      assert.deepEqual(said(got[1]), ['+' + num(2.4, 2), '45°']); assert.deepEqual(said(got[2]), said(got[1]));
      assert.ok(got[0].snaps().length > 3);
      const planSheet = D.require('viz/plan-sheet'); got.slice(0, 3).forEach((o, i) => { const page = planSheet.build(o).pages[0]; for (const w of said(o).filter(Boolean)) assert.ok(page.includes(`>${w}<`), i + ': ' + w); });
      const dxf = await D.require('viz/model-dxf').fromSheets(got, { units: 'm' }); const text = new TextDecoder().decode(dxf.bytes); assert.ok(dxf.layers.includes('SIGNS') && dxf.layers.includes('REVISIONS') && /\r?\nUPP\r?\n/.test(text), dxf.layers.join());
      const { steps, signsGone } = await sheets.ifcStepsOf(ds, { drawings: list }); const made = steps.filter((x) => x.tool === 'create_drawing').map((x) => x.args);
      assert.deepEqual([signsGone, made[0].annotations.map((a) => a.type), made[1].annotations.map((a) => a.type), made[2].annotations.length], [[], ['REVISION_CLOUD', 'BREAKLINE', 'STAIR_ARROW', 'FALL', 'PLAN_LEVEL', 'ANGLE', 'RADIUS'], ['SECTION_LEVEL', 'FALL'], 2], 'each sign as its own annotation (P-1403)');
      const [cloud, line, walk, , level, angle, radius] = made[0].annotations; assert.ok(cloud.closed && cloud.points.length === 4 && cloud.text === 'B' && cloud.position && cloud.extent[0] > 0); assert.ok(!('text' in line) && line.points.length === 2 && walk.text === 'UPP' && level.points.length === 1 && angle.points.length === 3 && radius.points.length === 2);
      assert.ok(!(made[0].labels || []).some((l) => ['B', 'UPP', '90°', '1:50'].includes(l.text)), 'and none as a label too'); assert.ok(Math.abs(Math.hypot(...radius.points[0].map((v, i) => v - radius.points[1][i])) - 3) < 0.002, 'the radius from its centre');
      const tools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const cs = tools.create(house.id); for (const args of made) { const out = tools.call(cs, 'create_drawing', args); assert.ok(out.ok, JSON.stringify(out)); }
    });
    return 'ok';
  }, 240000);

  test('sheet signs P-1034: a walking line turns at the landings, its arrow at its end and its word on its longest part', async (assert) => {
    const m = D.require('data/model-drawings'); const read = (points) => (m.normalise({ drawings: [{ ...PLAN, signs: [{ kind: 'walk', points, text: 'UPP' }] }] }, ['Plan 1']).drawings[0].signs || []).length;
    const turned = [[0, 0], [2, 0], [2, 1], [-2, 1]]; assert.deepEqual([read(turned), read([[0, 0]]), read(Array.from({ length: 21 }, (_v, i) => [i, 0])), read(Array.from({ length: 20 }, (_v, i) => [i, 0]))], [1, 0, 0, 1]);
    await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const s = D.require('viz/sheet-signs'); const [sign] = s.resolve([{ kind: 'walk', points: turned, text: 'UPP' }], { upright: false });
    const [box] = s.boxes([sign], 50, 1); assert.ok(Math.abs((box[0] + box[2]) / 2) < 0.01 && Math.abs((box[1] + box[3]) / 2 + 20) < 3, 'over the way back, the longest: ' + box);
    const [walk] = s.annotationsOf([sign], { upright: false, scale: 50, k: 1 }, () => [1, 1], (p) => [...p, 0]); assert.deepEqual([walk.type, walk.points.length, walk.text], ['STAIR_ARROW', 4, 'UPP'], 'the whole line goes to IFC');
  });

  test('sheet signs P-1403: each kind goes to IFC and comes back as it was, a worked-out value still worked out', async (assert) => {
    await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const s = D.require('viz/sheet-signs'); const m = D.require('data/model-drawings');
    const signs = [{ kind: 'cloud', points: [[4, 3], [1, 1]], revision: 'B' }, { kind: 'break', points: [[7, 1], [7, 7]] }, { kind: 'walk', points: [[2, 4], [5, 4], [5, 6]], text: 'UPP' }, { kind: 'slope', points: [[2, 5], [5, 6]] }, { kind: 'level', points: [[3, 6]] }, { kind: 'level', points: [[3, 7]], text: 'FG' }, { kind: 'angle', points: [[0, 0], [3, 0], [0, 3]] },
      { kind: 'radius', points: [[16, 0], [15.1213, 2.1213], [13, 3]] }, { kind: 'diameter', points: [[1, 1], [2.5, 1]] }, { kind: 'line', points: [[0, 0], [2, 0], [2, 2], [0, 0]] }, { kind: 'hidden', points: [[0, 0], [2, 0]], text: 'balk' }];
    assert.equal(m.normalise({ drawings: [{ ...PLAN, signs }] }, ['Plan 1']).drawings[0].signs.length, signs.length); assert.deepEqual(Object.keys(D.require('ui/viz/drawing-signs').CLICKS).sort(), m.SIGNS.slice().sort());
    const at3 = (p) => [p[0], 0, p[1]].map((v) => Math.round(v * 1000) / 1000); const list = s.annotationsOf(s.resolve(signs, { upright: true }), { upright: true, scale: 50, k: 1 }, () => [1, 1], at3);
    assert.deepEqual(list.map((x) => x.type), ['REVISION_CLOUD', 'BREAKLINE', 'STAIR_ARROW', 'FALL', 'SECTION_LEVEL', 'SECTION_LEVEL', 'ANGLE', 'RADIUS', 'DIAMETER', 'LINEWORK', 'HIDDEN_LINE']); assert.ok(list[9].closed && list[9].points.length === 3);
    const back = s.fromIfc(list, (p) => [p[0], p[2]], true); assert.equal(back.lost, 0); back.signs.forEach((x, i) => assert.ok(s.same(x, signs[i]) && (x.text || '') === (signs[i].text || '') && x.revision === signs[i].revision, JSON.stringify([x, signs[i]])));
    assert.equal(m.normalise({ drawings: [{ ...PLAN, signs: back.signs }] }, ['Plan 1']).drawings[0].signs.length, signs.length, 'the definition keeps them'); assert.ok(!s.same(signs[4], signs[5]) && !s.same(signs[1], signs[2]));
    const line = (n) => Array.from({ length: n }, (_v, i) => [i, 0, 0]); assert.equal(s.fromIfc([{ type: 'REVISION_CLOUD', points: list[0].points }, { type: 'ANGLE', points: line(5) }, { type: 'STAIR_ARROW', points: line(30) }, { type: 'TEXT', points: line(2) }], (p) => p, true).lost, 4);
  });

  test('sheet signs P-951: clicks place a cloud with a new revision and a height at a line\'s end, and a renamed revision keeps its cloud', async (assert) => {
    await withHouse('Teckenformuläret', {}, async ({ house }) => {
      const store = D.require('data/model-drawings'); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); await store.write(house.id, { drawings: [PLAN] });
      const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', maxHeight: '100vh', overflow: 'auto', zIndex: '9999', background: 'var(--dm-surface)' } }); const form = formMod.create(house.id, { index: 0 }, {}); host.append(form.preview, form.side); document.body.append(host);
      const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`)); const kept = async () => (await store.read(house.id)).drawings[0]; const img = () => /** @type {any} */ (find('preview'));
      const click = (fx, fy) => { const r = img().getBoundingClientRect(); img().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + fx * r.width, clientY: r.top + fy * r.height })); };
      try {
        const ready = () => waitFor(() => img().complete && img().naturalWidth && /1:\d/.test(find('about').textContent), 'the sheet'); await ready();
        find('section="signs"').open = true; assert.equal(find('sign-kind').value, 'cloud'); find('sign-add').click(); click(0.3, 0.3); click(0.4, 0.4);
        const first = await waitFor(async () => { const d = await kept(); return d.signs && d; }, 'the cloud'); assert.deepEqual(first.revisions.rows.map((r) => r.revision), ['A']); assert.ok(first.signs[0].revision === 'A' && find('sign-row="cloud"') && !find('sign-lost'));
        const name = find('revision'); name.value = 'C'; name.dispatchEvent(new Event('change')); await waitFor(async () => (await kept()).signs[0].revision === 'C', 'renamed with its row');
        await ready(); const kind = find('sign-kind'); kind.value = 'level'; kind.dispatchEvent(new Event('change')); await waitFor(() => find('sign-text'), 'the text'); find('sign-add').click(); click(0.35, 0.45);
        await waitFor(async () => (await kept()).signs.length === 2, 'the height'); find('sign-remove').click(); find('sign-remove').click(); await waitFor(async () => !(await kept()).signs, 'both away');
        // A walking line of three points, done by a click on its last again (P-1034).
        await ready(); const other = find('sign-kind'); other.value = 'walk'; other.dispatchEvent(new Event('change')); await waitFor(() => find('sign-kind').value === 'walk', 'the walking line'); find('sign-add').click(); click(0.3, 0.3); click(0.4, 0.3); click(0.4, 0.4); click(0.4, 0.4);
        assert.equal((await waitFor(async () => (await kept()).signs, 'the walking line kept'))[0].points.length, 3);
      } finally { form.dispose(); host.remove(); }
    });
    return 'ok';
  }, 240000);
})();
