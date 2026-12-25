// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for hidden lines calculated exactly (P-143, data/hidden-lines): what lies behind a surface is taken away and given apart, a
 * line that elements share is drawn once, a round column shows its sides, the line where two elements pass through each other is
 * there, a model over the limit is left to the other way with its reason, the worker stops when asked, and a facade and what lies
 * beyond a section's cut take it to the sheet and to CAD, with the hidden lines dashed when chosen. Constructed models only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const same = (x, y, z) => [x, y, z];
  const ready = () => D.ensure(['kontrollera'], () => D.require('data/hidden-lines'));
  const facts = { model: 'Provhuset', file: 'provhuset.ifc', sha256: 'c'.repeat(64), date: '2026-12-23', project: '', building: '' };

  /** A box's triangles. */
  function box(x0, y0, z0, x1, y1, z1) {
    const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]; const index = [];
    for (const f of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [0, 3, 2, 1], [4, 5, 6, 7]]) index.push(f[0], f[1], f[2], f[0], f[2], f[3]);
    return { positions: v.flat(), index };
  }
  /** An upright column of `n` sides. */
  function column(x, y, r, z0, z1, n) {
    const positions = []; const index = [];
    for (let i = 0; i < n; i++) { const a = (2 * Math.PI * (i + 0.5)) / n; positions.push(x + r * Math.cos(a), y + r * Math.sin(a), z0, x + r * Math.cos(a), y + r * Math.sin(a), z1); }
    for (let i = 0; i < n; i++) { const a = i * 2; const b = ((i + 1) % n) * 2; index.push(a, b, b + 1, a, b + 1, a + 1); if (i > 1) index.push(0, a, a - 2, 1, a - 1, a + 1); }
    return { positions, index };
  }
  const meshesOf = (list) => ({ batches: list, byElement: new Map(list.map((b, i) => [i + 1, [i, 0, b.index.length]])) });
  /** The view with the kernel here, without its worker. */
  const seen = async (list, side, o = {}) => { const hl = await ready(); return hl.run(meshesOf(list), list.map((_b, i) => i + 1), side, same, Object.assign({ solve: hl.solve }, o)); };
  const of = (got, id) => got.elements.find((e) => e.id === id) || { edges: [], dark: [] };
  const near = (a, b) => Math.abs(a - b) < 0.01;
  const lengthOf = (segs) => { let n = 0; for (let i = 0; i < segs.length; i += 4) n += Math.hypot(segs[i + 2] - segs[i], segs[i + 3] - segs[i + 1]); return Math.round(n * 1000) / 1000; };
  /** The lengths on the line x = at (or y = at). */
  const on = (segs, axis, at) => { const out = []; for (let i = 0; i < segs.length; i += 4) if (Math.abs(segs[i + axis] - at) < 2e-3 && Math.abs(segs[i + 2 + axis] - at) < 2e-3) out.push(...segs.slice(i, i + 4)); return lengthOf(out); };

  test('hidden lines: what lies behind is taken away to the millimetre and given apart, and no triangulation shows', async (assert) => {
    // A house 8 m wide and 6 m high; behind it a shed that sticks out 1 m to its right and a mast above it.
    const list = [box(0, 0, 0, 8, 10, 6), box(6, 12, 0, 9, 14, 2), box(3, 12, 0, 3.5, 12.5, 9)];
    const got = await seen(list, '-y', { hidden: true });
    assert.equal(lengthOf(of(got, 1).edges), 28, 'the outline of the house alone: ' + JSON.stringify(of(got, 1).edges));
    assert.equal(lengthOf(of(got, 2).edges), 4, 'one metre of the shed\'s top and bottom and its far side: ' + JSON.stringify(of(got, 2).edges));
    assert.equal(lengthOf(of(got, 2).dark), 4, 'its hidden side and top; its foot lies on the house\'s: ' + JSON.stringify(of(got, 2).dark));
    assert.equal(lengthOf(of(got, 3).edges), 6.5, 'three metres of the mast over the house');
    assert.deepEqual(got.box, [0, 0, 9, 9]);
    assert.ok(got.elements[got.elements.length - 1].id === 1 && got.crossings && !got.why, 'far to near');
    const plain = await seen(list, '-y');
    assert.ok(plain.elements.every((e) => !e.dark.length) && lengthOf(of(plain, 2).edges) === 4, 'without the hidden ones when they are not asked for');
    // Beyond a cut in the middle of the house, only what lies there.
    const beyond = await seen(list, '-y', { near: 11 });
    assert.deepEqual(beyond.elements.map((e) => e.id).sort(), [2, 3]);
    assert.equal(lengthOf(of(beyond, 2).edges), 10);
    // Turned the other way the shed lies in front.
    assert.equal(lengthOf(of(await seen(list, '+y'), 2).edges), 10);
  });

  test('hidden lines: a line that elements share is drawn once by the heaviest, a round column shows its sides, and where elements pass through each other the line between them is there', async (assert) => {
    // Two walls end to end and a slab on them: the joints once.
    const walls = [box(0, 0, 0, 4, 0.3, 3), box(4, 0, 0, 8, 0.3, 3), box(0, 0, 3, 8, 0.3, 3.2)];
    const got = await seen(walls, '-y', { rank: (id) => (id === 3 ? 2 : 1) });
    assert.equal(got.elements.reduce((n, e) => n + lengthOf(e.edges), 0), 8 * 3 + 3 * 3 + 0.2 * 2, 'each line once');
    assert.equal(lengthOf(of(got, 3).edges), 16.4, 'the joint by the slab, whose line is the heavier');
    assert.equal(on(of(got, 1).edges, 0, 4) + on(of(got, 2).edges, 0, 4), 3, 'one line between the walls');
    // A column of 48 sides: its two sides and its ends, no line for each side.
    const round = await seen([column(2, 2, 0.5, 0, 3, 48)], '-y');
    const e = of(round, 1).edges; let upright = 0;
    for (let i = 0; i < e.length; i += 4) if (Math.abs(e[i] - e[i + 2]) < 1e-6 && Math.abs(e[i + 1] - e[i + 3]) > 1) upright++;
    assert.ok(upright === 2 && lengthOf(e) > 7.9 && lengthOf(e) < 8.1, `${upright} upright lines, ${lengthOf(e)} m`);
    // Two leaning slabs through each other, the one narrower: nobody has an edge where they meet, 2 m up.
    const leaning = (s, way) => { for (let i = 1; i < s.positions.length; i += 3) s.positions[i] += way > 0 ? s.positions[i + 1] : 4 - s.positions[i + 1]; return s; };
    const cross = await seen([leaning(box(0, 0, 0, 4, 0.2, 4), 1), leaning(box(1, 0, 0, 3, 0.2, 4), -1)], '-y');
    const all = cross.elements.flatMap((x) => x.edges);
    assert.ok(cross.crossings && Math.abs(on(all, 1, 2) - 2) < 2e-3, 'the line where they meet: ' + JSON.stringify(all));
  });

  test('hidden lines: a window to be demolished that fills its opening draws the lines it shares with the wall, in its own ink (P-2500)', async (assert) => {
    const sheets = D.require('viz/model-sheets'); const inks = { ink: '#000000', new: '#c0392b', demolish: '#e69f00' };
    // The wall round an opening of 2 by 1 m, and the window that fills it, flush with the wall.
    const list = [box(0, 0, 0, 2, 0.3, 3), box(4, 0, 0, 6, 0.3, 3), box(2, 0, 0, 4, 0.3, 1), box(2, 0, 2, 4, 0.3, 3), box(2, 0, 1, 4, 0.3, 2)];
    const view = async (/** @type {string} */ status, parts = list) => { const style = (/** @type {number} */ id) => sheets.styleOf({ cls: id === 5 ? 'IfcWindow' : 'IfcWall', status: id === 5 ? status : '', material: '' }, inks); return { style, got: await seen(parts, '-y', { rank: (/** @type {number} */ id) => sheets.rankOf(style(id)), marked: (/** @type {number} */ id) => !!style(id).mark }) }; };
    assert.equal(lengthOf(of((await view('')).got, 5).edges), 0, 'a window that stays leaves them to the heavier wall');
    const { style, got } = await view('DEMOLISH'); assert.equal(lengthOf(of(got, 5).edges), 6, 'its whole outline');
    const svg = D.require('viz/plan-sheet').build(sheets.elevationSheetOf(Object.assign({ side: '-y', compass: 's', storeys: [{ name: 'Plan 1', floor: 0 }] }, got), { facts, style })).pages[0]; assert.ok(/#e69f00/i.test(svg), 'in the ink of what is to be demolished');
    // Set back 0.1 m in the wall, as windows are, the wall's side lies before the line: it shows all the same, and the wall leaves it. What lies behind the wall stays hidden.
    const back = list.slice(0, 4).concat([box(2, 0.1, 1, 4, 0.15, 2)]); const deep = (await view('DEMOLISH', back)).got;
    assert.equal(lengthOf(of(deep, 5).edges), 6, 'set back: ' + JSON.stringify(of(deep, 5).edges)); assert.equal([1, 2, 3, 4].reduce((sum, id) => sum + on(of(deep, id).edges, 0, 2), 0) + on(of(deep, 5).edges, 0, 2), 3, 'the side of the opening is drawn once');
    assert.equal(lengthOf(of((await view('', back)).got, 5).edges), 0, 'one that stays as before'); assert.equal(lengthOf(of((await view('DEMOLISH', list.slice(0, 4).concat([box(1, 1, 1.2, 2, 1.2, 2)]))).got, 5).edges), 0, 'behind the wall beside the opening');
  });

  test('hidden lines: a model over the limit, or too deep, says why instead, and broken surfaces are passed over', async (assert) => {
    const hl = await ready();
    const many = { batches: [{ positions: [0, 0, 0, 1, 0, 0, 0, 0, 1], index: { length: (hl.MOST_TRIANGLES + 1) * 3 } }], byElement: new Map([[1, [0, 0, (hl.MOST_TRIANGLES + 1) * 3]]]) };
    assert.deepEqual(await hl.run(many, [1], '-y', same, { solve: hl.solve }), { why: 'big' });
    assert.deepEqual(await seen([box(0, 0, 0, 1, 1, 1)], '-y', { solve: (m) => hl.solve(Object.assign({}, m, { looks: 1 })) }), { why: 'heavy' });
    const bad = box(0, 0, 0, 1, 1, 1); bad.positions[0] = NaN; bad.positions[4] = Infinity;
    const got = await seen([bad, { positions: [0, 0, 0, 0, 0, 0, 0, 0, 0], index: [0, 1, 2] }, box(0, 2, 0, 2, 3, 1)], '-y');
    assert.ok(got.elements.some((e) => e.id === 3) && got.box.every(Number.isFinite), JSON.stringify(got.box));
    assert.deepEqual(await seen([], '-y'), { elements: [], box: null, truncated: false, triangles: 0, crossings: true });
    // The reason is on the sheet.
    const sheets = D.require('viz/model-sheets'); const el = D.require('data/model-elevations');
    const view = Object.assign(await el.elevationAsync(meshesOf([box(0, 0, 0, 8, 10, 6)]), [1], '-y', same), { side: '-y', compass: 's', storeys: [], reserve: 'big' });
    const o = sheets.elevationSheetOf(view, { facts });
    assert.ok(o.facts.reserve === t('drawing.hidden.reserve.big') && o.site.sections.some((s) => s.lines.includes(o.facts.reserve)), o.facts.reserve);
  });

  test('hidden lines P-1386: far from the origin and cut at a depth the lines are the same, and a surface that slants is behind what it stands behind', async (assert) => {
    const hl = await ready(); const list = [box(0, 0, 0, 8, 10, 6), box(2, -1, 1, 3, 1, 2), box(6, 12, 0, 9, 14, 7)]; const ids = [1, 2, 3]; const far = 6600000;
    const run = (off, o) => hl.run(meshesOf(list), ids, '-y', (x, y, z) => [x + off, y + off, z], Object.assign({ hidden: true, solve: hl.solve }, o));
    const back = (got) => got.elements.map((e) => [e.id, Math.round(e.depth - (got.box[0] >= far / 2 ? far : 0)), e.tris.length, ...[e.edges, e.dark, e.whole || []].map((l) => l.map((v, i) => Math.round((v - (i % 2 || got.box[0] < far / 2 ? 0 : far)) * 1000) / 1000))]);
    assert.deepEqual(back(await run(far, {})), back(await run(0, {}))); assert.deepEqual(back(await run(far, { near: far + 5, far: far + 13 })), back(await run(0, { near: 5, far: 13 })));
    const cut = await run(0, { near: 5, far: 13 }); assert.deepEqual([cut.elements.map((e) => e.id), cut.elements.map((e) => e.depth)], [[3, 1], [12, 5]], 'what lies before the cut is gone');
    // A sheet that leans away from the viewer: its near end hides the box, its far end stands behind it.
    const lean = { positions: [0, 0, 0, 10, 10, 0, 10, 10, 4, 0, 0, 4], index: [0, 1, 2, 0, 2, 3] }; const got = await seen([lean, box(1, 5, 1, 9, 5.5, 2)], '-y', { hidden: true });
    assert.ok(near(on(of(got, 2).edges, 1, 2), 4) && near(on(of(got, 2).dark, 1, 2), 4), JSON.stringify(of(got, 2)));
  });

  test('hidden lines: a facade\'s sheet and CAD drawing have the lines in view, and the hidden ones dashed on a layer of their own', async (assert) => {
    const got = await seen([box(0, 0, 0, 8, 10, 6), box(6, 12, 0, 9, 14, 2)], '-y', { hidden: true });
    const sheets = D.require('viz/model-sheets'); const style = (id) => sheets.styleOf({ cls: id === 1 ? 'IfcWall' : 'IfcDoor', status: '', material: '' }, { ink: '#000000', new: '#c0392b', demolish: '#e69f00' });
    const sheet = (view) => sheets.elevationSheetOf(Object.assign({ side: '-y', compass: 's', storeys: [{ name: 'Plan 1', floor: 0 }] }, view), { facts, style });
    const svg = D.require('viz/plan-sheet').build(sheet(got)).pages[0];
    assert.ok(svg.includes('stroke-dasharray="1.5'), 'dashed on the paper');
    const plain = D.require('viz/plan-sheet').build(sheet(await seen([box(0, 0, 0, 8, 10, 6), box(6, 12, 0, 9, 14, 2)], '-y'))).pages[0];
    assert.ok(plain.length < svg.length, 'fewer lines without them');
    const text = new TextDecoder('latin1').decode((await D.require('viz/model-dxf').fromSheets([sheet(got)], { name: 'Provhuset' })).bytes); const pairs = text.split(/\r?\n/); const layers = {};
    for (let i = 0; i + 1 < pairs.length; i += 2) if (pairs[i].trim() === '0' && pairs[i + 1] === 'LINE') for (let k = i + 2; k + 1 < pairs.length && pairs[k].trim() !== '0'; k += 2) if (pairs[k].trim() === '8') layers[pairs[k + 1]] = (layers[pairs[k + 1]] || 0) + 1;
    assert.ok(layers['IfcWall-SEEN'] === 4 && layers['IfcDoor-SEEN'] === 3 && layers['IfcDoor-HIDDEN'] === 2, JSON.stringify(layers));
    const kept = D.require('data/model-drawings').normalise({ drawings: [{ kind: 'elevation', side: '-y', hidden: 'dashed' }, { kind: 'section', id: 'A', axis: 'y', hidden: 'dashed' }, { kind: 'plan', storey: 'Plan 1', hidden: 'dashed' }, { kind: 'elevation', side: '+x', hidden: 'x' }] }).drawings;
    assert.deepEqual(kept.map((d) => d.hidden || ''), ['dashed', 'dashed', '', ''], 'kept for the drawings that have the choice');
  });

  test('hidden lines: the worker gives the same as here and stops at once when asked, before and during its work', async (assert) => {
    const hl = await ready(); const list = [box(0, 0, 0, 8, 10, 6), box(6, 12, 0, 9, 14, 2)]; const meshes = meshesOf(list);
    const there = await hl.run(meshes, [1, 2], '-y', same, { hidden: true }); const here = await seen(list, '-y', { hidden: true });
    assert.deepEqual(there, here);
    const stopped = async (when) => { const c = new AbortController(); if (!when) c.abort(); const p = hl.run(meshes, [1, 2], '-y', same, { signal: c.signal }); if (when) c.abort(); try { await p; return ''; } catch (err) { return err.name; } };
    assert.deepEqual([await stopped(false), await stopped(true)], ['AbortError', 'AbortError']);
  });

  test('hidden lines: the drawing form keeps the choice, draws it again, can be stopped, and Exportera gives the same drawings', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc'); const datasets = D.require('data/datasets'); const store = D.require('data/model-drawings');
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } return v; };
    let house = null; let form = null; const host = document.createElement('div'); document.body.append(host);
    try {
      house = await D.require('io/import').run(fixtures.ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, 'Streckhuset');
      await store.write(house.id, { drawings: [{ kind: 'elevation', side: '-y' }, { kind: 'section', id: 'A', axis: 'y' }, { kind: 'plan', storey: 'Plan 1' }] });
      const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); const state = { index: 0 };
      form = formMod.create(house.id, state, {}); host.append(form.preview, form.side);
      const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`));
      const settled = (label) => waitFor(() => find('preview').getAttribute('src') && find('about').textContent.includes('1:') && find('cancel').hidden, 60000, label);
      await settled('the facade');
      const el = find('hidden'); assert.equal(el.value, 'none');
      el.value = 'dashed'; el.dispatchEvent(new Event('change'));
      await waitFor(async () => (await store.read(house.id)).drawings[0].hidden === 'dashed', 10000, 'the choice kept');
      await settled('drawn again');
      const pick = find('pick'); pick.value = '2'; pick.dispatchEvent(new Event('change'));
      await waitFor(() => !find('hidden'), 5000, 'a plan has no such choice');
      await settled('the plan');
      // Stopped: the button aborts what is under way.
      const sheets = D.require('viz/model-sheets'); const stop = new AbortController(); stop.abort(); let name = '';
      try { await sheets.sheetsOf(await datasets.get(house.id), undefined, undefined, { signal: stop.signal }); } catch (err) { name = err.name; }
      assert.equal(name, 'AbortError');
      const out = await D.require('io/export').exportDataset(house.id, 'model-drawings-dxf', { units: 'mm' });
      assert.ok(!out.note && /-SEEN/.test(new TextDecoder('latin1').decode(new Uint8Array(await out.blob.arrayBuffer()))), 'in CAD, with nothing left to say');
      return 'ok';
    } finally { if (form) form.dispose(); host.remove(); if (house) await datasets.remove(house.id).catch(() => {}); }
  }, 180000);
})();
