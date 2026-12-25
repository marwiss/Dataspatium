// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app takes from the core 1.90.0 (P-1763): the two pitches of a gambrel or mansard roof changed, roofs mirrored exactly, a cladding down
 * to its wall's foot and the ends of a stair's rails. The last tests run the core (?python=1): its own cases of these roofs, and the drawing
 * of mirrored roofs before the preview held against what the core makes of them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const python = async () => new URLSearchParams(location.search).get('python') === '1' || !!(await D.require('engines/python/catalog').cachedRuntime());
  const SKIP = 'skipped: Python components not cached (open the page with ?python=1)';
  const A = '0Roof67890123456789012'; const BOX = [[1, 2], [13, 2], [13, 12], [1, 12]]; const RAD = Math.PI / 180;
  const near = (/** @type {number} */ a, /** @type {number} */ b, d = 1e-4) => Math.abs(a - b) < d;

  test('core 1.90: the new fields are checked, only what is given goes on the step, and each step says it', async (assert) => {
    await ready(['ai']); const w = D.require('ai/write-tools'); const cs = w.create('core190');
    const step = (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); assert.ok(!/ai\.change\.|undefined|\{\w+\}/.test(out.description), out.description); return Object.assign({ said: out.description }, cs.ops[cs.ops.length - 1]); };
    const refused = (/** @type {string} */ name, /** @type {any} */ args, /** @type {string} */ part) => { const out = w.call(cs, name, args); assert.ok(out.error && String(out.error).includes(part), `${name}: ${JSON.stringify(out)}`); };
    const roof = step('edit_element', { id: A, pitch: 20, lower_pitch: 70, break: 1.3 }); assert.deepEqual([roof.pitch, roof.lower_pitch, roof.break], [20, 70, 1.3]); assert.ok(roof.said.includes(t('ai.change.edit.lower_pitch', { value: '70' })), roof.said);
    assert.ok(!('break' in step('edit_element', { id: A, lower_pitch: 70, break: null })));
    refused('edit_element', { id: A, pitch: 40, lower_pitch: 30 }, 'steeper'); refused('edit_element', { id: A, lower_pitch: 86 }, '85'); refused('edit_element', { id: A, break: 0 }, 'break'); refused('edit_element', { id: A, break: 1, pitches: [30, 30, 30, 30] }, 'not pitches'); refused('edit_element', { id: A, break: 1, slant: 5 }, 'do not go together');
    step('create_roof', { shape: 'mansard', outline: BOX }); const mansard = cs.ops[cs.ops.length - 1].ref; step('create_roof', { shape: 'gable', outline: BOX }); const gable = cs.ops[cs.ops.length - 1].ref;
    assert.equal(step('edit_element', { id: mansard, break: 1 }).break, 1); refused('edit_element', { id: gable, break: 1 }, 'gambrel or mansard');
    assert.equal(step('update_coverings', { ids: [A], from_foot: true }).from_foot, true); assert.ok(!('from_foot' in step('update_coverings', { ids: [A], from_foot: null }))); refused('update_coverings', { ids: [A], from_foot: 'yes' }, 'from_foot');
    const rail = (/** @type {any} */ more) => ({ ifc_class: 'IfcRailing', part_of: A, railing: Object.assign({ path: null }, more) });
    const made = step('create_element', rail({ sides: 'left', start: 'floor', end: 'wall' })); assert.deepEqual([made.railing.start, made.railing.end], ['floor', 'wall']); assert.ok(made.said.includes(t('ai.change.handrail.start.floor')) && made.said.includes(t('ai.change.handrail.end.wall')), made.said);
    assert.ok(!('start' in step('create_element', rail({})).railing), 'a railing without ends is as before');
    refused('create_element', rail({ start: 'up' }), 'railing.start'); refused('create_element', rail({ end: 'wall', inset: 0 }), '0.01'); refused('create_element', { ifc_class: 'IfcRailing', railing: { path: [[0, 0], [3, 0]], start: 'floor' } }, 'along a stair');
    refused('create_element', { ifc_class: 'IfcRailing', railing: { path: [[0, 0], [3, 0]], start: 'floor', wall: { side: 'left' } } }, 'railing.wall');
    return 'ok';
  });

  test('core 1.90: the words of the core\'s refusals', async (assert) => {
    await ready(['ai']); const words = D.require('ai/core-words'); const R = "#9 'Tak'"; const K = "#12 'Kupa'";
    for (const [text, key, params] of /** @type {any[]} */ ([
      [`dormer ${K} on roof ${R} is not of the form create_dormer gives it, so it would not follow new faces: delete it first, or change only base, which lifts it with the roof`, 'core.err.dormer.form', { dormer: K, roof: R }],
      [`shed dormer ${K} falls at 10 degrees, and must be at least 2 degrees gentler than the roof: give the roof a steeper pitch, or delete the dormer first`, 'core.err.dormer.gentle', { dormer: K, pitch: '10' }],
      [`dormer ${K} on the new faces: the dormer is too low for its walls: give a greater height`, 'core.err.dormer.newfaces', { dormer: K }],
      [`lower_pitch and break are for a gambrel or mansard roof; roof ${R} has one tier of faces`, 'core.err.roof.tiers', { roof: R }], ['a mansard roof has one pitch and one lower_pitch for all its sides, not pitches', 'core.err.roof.onepitch', {}],
      ['lower_pitch must be steeper than pitch (62 degrees) and at most 85 degrees', 'core.err.roof.steeper', { pitch: '62' }], ['break must leave at least 0.05 m to the middle of the roof: less than 5 m, not 6', 'core.err.roof.break', { most: '5', value: '6' }],
      ['from_foot is for claddings on walls, and none is given', 'core.err.clad.foot', {}], ["railing.inset must be at least 0.01 m for a rail that turns to the wall at the flight's side", 'core.err.rail.inset', {}],
      ['railing.start and railing.end are for a railing along a stair, with path null; a handrail along a wall has its ends in railing.wall', 'core.err.rail.stair', {}],
    ])) assert.equal(words.refusalOf(text), t(key, params), text);
    return 'ok';
  });

  test('core 1.90: Ändra has the lower pitch and the break of a mansard, no pitch per side, and the ridge of its upper faces', async (assert) => {
    await ready(['ai', 'bearbeta']); const fields = D.require('ui/bearbeta/measure-fields'); const { ridgeOf, edited } = D.require('ui/bearbeta/roof-ridge');
    const p = { kind: 'roof', shape: 'mansard', pitch: 25, lower_pitch: 65, break: 1, overhang: 0.4, thickness: 0.2, base: 3, outline: BOX, pitches: null, direction: null };
    const form = fields.create({ parameters: p, render() {} }); const host = document.createElement('div'); host.append(...form.rows());
    const keys = Array.from(host.querySelectorAll('[data-element-edit-measure]')).map((el) => /** @type {any} */ (el).getAttribute('data-element-edit-measure')); assert.deepEqual(keys, ['lower_pitch', 'break', 'base', 'outline']);
    const set = (/** @type {string} */ key, /** @type {string} */ v) => { const el = /** @type {any} */ (host.querySelector(`[data-element-edit-measure="${key}"]`)); el.value = v; el.dispatchEvent(new Event('change')); };
    assert.deepEqual(form.edit().edit || {}, {}); set('lower_pitch', '70'); set('break', '1,3'); assert.deepEqual(form.edit().edit, { lower_pitch: 70, break: 1.3 }); set('lower_pitch', '86'); assert.equal(form.edit().error, t('element.edit.err.number', { field: t('element.edit.lower_pitch') }));
    const top = (/** @type {number} */ pitch, lower = 65, inset = 1, base = 3) => base + inset * Math.tan(lower * RAD) + (5 - inset) * Math.tan(pitch * RAD) + 0.2 / Math.cos(pitch * RAD);
    assert.ok(near(/** @type {number} */ (ridgeOf(p)), top(25), 6e-4), String(ridgeOf(p))); assert.ok(near(top(/** @type {number} */ (edited(p, {}, 7).pitch)), 7), 'another height is another upper pitch');
    assert.ok(near(top(/** @type {number} */ (edited(p, { lower_pitch: 70, break: 1.5 }, 8).pitch), 70, 1.5), 8), 'from the lower faces typed in the same go'); assert.ok(edited(p, {}, 5).error);
    // A gambrel whose ridge runs across its longer side, as the core reads it: by its direction.
    const across = Object.assign({}, p, { shape: 'gambrel', direction: 90 }); assert.ok(near(/** @type {number} */ (ridgeOf(across)), top(25) + Math.tan(25 * RAD), 6e-4), String(ridgeOf(across)));
    const { roofFaces } = D.require('data/roof-faces'); const turned = BOX.map(([x, y]) => [x * Math.cos(20 * RAD) - y * Math.sin(20 * RAD), x * Math.sin(20 * RAD) + y * Math.cos(20 * RAD)]);
    assert.ok(near(/** @type {number} */ (ridgeOf(Object.assign({}, across, { outline: turned, direction: 110 }))), top(25) + Math.tan(25 * RAD), 6e-4), 'also turned in its storey'); assert.equal(roofFaces(across, null).faces.length, 4);
    return 'ok';
  });

  test('core 1.90: a wall whose foot is lowered leaves its cladding, and one that began above the foot can be taken down to it', async (assert) => {
    await ready(['bearbeta']); const { clads, stood } = D.require('data/left-behind');
    const wall = (/** @type {number} */ id, /** @type {number} */ y, z = 0) => ({ axis: { id, guid: 'g' + id, type: 'IfcWall', pts: [[0, y], [10, y]] }, outline: { id, guid: 'g' + id, type: 'IfcWall', rings: [[[0, y - 0.1], [10, y - 0.1], [10, y + 0.1], [0, y + 0.1]]], seat: { origin: [0, y, z], angle: 0 } } });
    const plan = (z = 0, begin = /** @type {any} */ ({ 92: 0.3 })) => { const all = [wall(1, 0, z), wall(2, 5)]; return { axes: all.map((x) => x.axis), outlines: all.map((x) => x.outline), clad: [{ wall: 1, coverings: [91, 'gB1', 92, 'gB2'], reach: { 91: 1, 92: 0.9 }, begin }] }; };
    const say = (/** @type {any[]} */ ops, o = {}, at = plan()) => { const x = clads(ops, at, o); return x && [x.ids, x.low, x.gap, x.walls]; };
    const down = { tool: 'edit_element', id: 1, base: -0.5 }; const fit = (/** @type {any} */ more = {}, ids = /** @type {any[]} */ ([1])) => Object.assign({ tool: 'update_coverings', ids }, more);
    assert.deepEqual(say([down]), [[1], [92], 0.3, 1], 'the one at the foot follows when it is fitted, the other is taken down on demand');
    assert.deepEqual([say([down, fit()]), say([down, fit({ from_foot: true })]), say([down, fit(), fit({ from_foot: true }, ['gB2'])]), say([down, fit({ from_foot: true }, [91])])], [[[], [92], 0.3, 0], null, null, [[], [92], 0.3, 0]]);
    assert.deepEqual([say([{ tool: 'edit_element', id: 1, base: 0.2 }]), say([{ tool: 'create_opening', wall_id: 1, offset: 1 }]), say([down], {}, plan(0, {}))], [[[1], [], 0, 1], [[1], [], 0, 1], [[1], [], 0, 1]], 'a foot raised, a hole and claddings at the foot ask nothing of it');
    // In the plan of a preview the cladding at the old foot begins above the new one: what it had before the steps counts.
    assert.deepEqual([say([down], { taken: 1, was: stood(plan()) }, plan(-0.5, { 91: 0.5, 92: 0.8 })), say([down], { taken: 1 }, plan(-0.5, { 91: 0.5, 92: 0.8 }))], [[[1], [92], 0.3, 1], null]);
    // As a line in Ändringar, with its own button.
    const notes = D.require('ui/bearbeta/near-notes'); const added = /** @type {any[]} */ ([]); const st = Object.assign(plan(), { name: 'Plan 1', id: 5 });
    const line = notes.clads({ scope: 'core190:', plans: () => ({ of: () => st, all: [st] }), taken: () => ({ steps: 0, report: null }), add: (/** @type {string} */ tool, /** @type {any} */ args) => { added.push([tool, args]); return {}; }, again() {} })([down]);
    assert.ok(line && line.textContent.includes(t('near.clad.foot.one', { m: D.require('ui/i18n').formatNumber(0.3) })), line && line.textContent); const buttons = line.querySelectorAll('[data-near-fix]'); assert.equal(buttons.length, 2); buttons[1].click();
    assert.deepEqual(added, [['update_coverings', { ids: [92], height: null, under_slab: null, from_foot: true }]]);
    return 'ok';
  });

  test('core 1.90: the railing along a stair takes how its rails end, in Ny i strukturen too', async (assert) => {
    await ready(['ai', 'bearbeta']); const st = (await D.require('data/ifc-step').plan(new TextEncoder().encode(D.require('tests/fixtures/drawing-house').ifcText({})))).storeys[0]; const w = D.require('ai/write-tools'); const cs = w.create('core190s');
    const view = { rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x, y, 100], direction: [0, 0, -1] }), pickAt: () => null, draftAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [st], planOf: () => st, ops: () => cs.ops, pending: () => cs.ops, add: (/** @type {string} */ name, /** @type {any} */ args) => w.call(cs, name, args), marked: () => [], setMarked() {}, render() {} }); document.body.appendChild(bar.el);
    const field = (/** @type {string} */ key) => /** @type {any} */ (bar.el.querySelector(`[data-model-tools-stair="${key}"]`)); const set = (/** @type {string} */ key, /** @type {string} */ v) => { const el = field(key); el.value = v; el.dispatchEvent(new Event('change')); };
    try {
      bar.use('stair'); assert.ok(!field('railstart'), 'no railing, no ends'); set('rail', 'both'); set('rise', '2.7'); set('railstart', 'floor'); set('railend', 'wall'); bar.tool.click(20, 20, {}); bar.tool.click(20, 24.5, {});
      const rail = cs.ops[cs.ops.length - 1].railing; assert.deepEqual([rail.sides, rail.start, rail.end], ['both', 'floor', 'wall']);
      const { stepFor } = D.require('ui/bearbeta/structure-new'); const made = (/** @type {any} */ v) => stepFor('railing', { id: 7, guid: A, c: 'IfcStair', n: 'Trappa' }, Object.assign({ height: '0.9' }, v)).args.railing;
      assert.deepEqual([made({ start: 'wall', end: 'floor' }).start, made({ start: 'wall', end: 'floor' }).end, 'start' in made({ start: 'open' })], ['wall', 'floor', false]);
    } finally { bar.destroy(); bar.el.remove(); }
    return 'ok';
  }, 60000);

  // ---- mirrored roofs -------------------------------------------------------------------------------------------------
  const SLANT = [[0, 0], [10, 0], [12, 6], [3, 8]]; const L = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 9], [0, 9]]; const by = (/** @type {number[][]} */ ring, /** @type {number} */ x, /** @type {number} */ y) => ring.map((p) => [p[0] + x, p[1] + y]);
  /** The roofs drawn: every shape, by its name. */
  const ROOFS = /** @type {Array<[string, any]>} */ ([['Gable', { shape: 'gable', outline: BOX, direction: 30 }], ['Long', { shape: 'gable', outline: by(BOX, 0, 20) }], ['Hip', { shape: 'hip', outline: by(BOX, 0, 40) }], ['Shed', { shape: 'shed', outline: by(SLANT, 0, 60), direction: 200 }], ['Falls', { shape: 'shed', outline: by(BOX, 0, 80) }],
    ['Flat', { shape: 'flat', outline: by(SLANT, 0, 100) }], ['Mansard', { shape: 'mansard', outline: by(L, 0, 120), pitch: 25 }], ['Gambrel', { shape: 'gambrel', outline: by(BOX, 0, 140), pitch: 25, ridge: 'y' }], ['Sides', { shape: 'hip', outline: by(SLANT, 0, 160), pitches: [30, null, 40, 35] }]]);
  const LINES = [[[30, -5], [30, 9]], [[30, 0], [55, 45]]];
  const area = (/** @type {number[][]} */ r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  /** How much of a roof lies in each plane, [gx, gy, height at the roof's middle, area]: a face in two pieces is as one. @param {Array<{ring: number[][], z: number[]}>} faces @param {number[]} mid */
  function planesOf(faces, mid) {
    const out = /** @type {number[][]} */ ([]);
    for (const { ring, z } of faces) { const x = [z[0], z[1], z[0] * mid[0] + z[1] * mid[1] + z[2]]; const like = out.find((y) => x.every((v, i) => Math.abs(v - y[i]) < 0.004)); if (like) like[3] += area(ring); else out.push([...x, area(ring)]); }
    return out;
  }
  const alike = (/** @type {number[][]} */ a, /** @type {number[][]} */ b) => a.length === b.length && a.every((x) => b.some((y) => x.every((v, i) => Math.abs(v - y[i]) < (i < 3 ? 0.004 : 0.05))));

  test('core 1.90: a roof drawn in the change set is mirrored, turned and changed with its ridge, its fall and its pitches', async (assert) => {
    await ready(['ai', 'bearbeta']); const { settled } = D.require('data/draft-moves'); const roof = (/** @type {any} */ more) => Object.assign({ tool: 'create_roof', ref: 'new-1', outline: BOX, pitch: 30 }, more); const flip = { tool: 'mirror_elements', ids: ['new-1'], start: [20, -5], end: [20, 9] };
    const way = (/** @type {any} */ more, /** @type {any[]} */ ...ops) => { const x = settled([roof(more), ...ops]).find((/** @type {any} */ op) => op.tool === 'create_roof'); return [x.direction === undefined ? null : x.direction, x.ridge || null]; };
    assert.deepEqual([way({ shape: 'gable', direction: 30 }, flip), way({ shape: 'gable', direction: 30 }, flip, flip), way({ shape: 'shed' }, flip), way({ shape: 'shed', ridge: 'x' }, flip), way({ shape: 'gambrel', ridge: 'y' }, flip)], [[150, null], [30, null], [270, null], [0, null], [90, null]]);
    assert.deepEqual([way({ shape: 'gable', ridge: 'x' }, { tool: 'transform_elements', ids: ['new-1'], dx: 3, dy: 1, dz: 0 }), way({ shape: 'shed', direction: 10 }, { tool: 'rotate_elements', ids: ['new-1'], angle: 45, about: [3, 3] }), way({ shape: 'hip' }, flip), way({ shape: 'gable', outline: L }, flip)], [[null, 'x'], [55, null], [null, null], [null, null]], 'moved it runs as before, and a hip and a roof of wings have no way of their own');
    const now = settled([roof({ shape: 'mansard' }), { tool: 'edit_element', id: 'new-1', pitch: 20, lower_pitch: 70, break: 1.3, base: 2.5 }])[0]; assert.deepEqual([now.pitch, now.lower_pitch, now.break, now.base], [20, 70, 1.3, 2.5]);
    assert.deepEqual(way({ shape: 'gable' }, { tool: 'edit_element', id: 'new-1', outline: [[0, 0], [5, 0], [5, 9], [0, 9]] }), [0, null], 'over another outline the ridge keeps its way');
    // A roof of the file goes over with all its slabs, and with the dormer on it.
    const { movers } = D.require('data/wall-follow'); const slab = (/** @type {number} */ id, /** @type {number} */ whole) => ({ id, guid: 'g' + id, type: 'IfcSlab', whole, rings: [[[0, 0], [4, 0], [4, 2]]] });
    const plan = { axes: [], outlines: [slab(51, 50), slab(61, 60)], placed: { 50: [0, 0, 0], 60: [1, 1, 0], 51: [0, 0, 0], 61: [1, 1, 0] }, roofs: [{ id: 50, guid: 'gA', parts: [51, 'g51'] }, { id: 60, guid: 'gB', on: 50, parts: [61, 'g61'] }] };
    const to = movers(plan, [Object.assign({}, flip, { ids: ['gA'] })]); assert.deepEqual([51, 61].map((id) => to.get(id).at([4, 2, 1]).map((/** @type {number} */ v) => Math.round(v * 1e6) / 1e6)), [[36, 2, 1], [36, 2, 1]]); assert.ok(to.get(51).over);
    return 'ok';
  });

  test('core 1.90 with Python: roofs drawn and mirrored look before the preview as the core makes them, and so do roofs of the file with their dormers', async (assert) => {
    if (!(await python())) return SKIP;
    await ready(['engines', 'ai', 'model-new', 'draw', 'bearbeta', 'kontrollera']); const w = D.require('ai/write-tools'); const ifcOps = D.require('data/ifc-ops'); const step = D.require('data/ifc-step'); const { settled } = D.require('data/draft-moves'); const { roofFaces } = D.require('data/roof-faces'); const { movers } = D.require('data/wall-follow'); let id = '';
    try {
      id = (await D.require('io/import').run(new File([D.require('tests/fixtures/core182').house], 'taken.ifc'), { format: 'model' }, null, 'Taken')).id; const cs = w.create('core190p');
      const go = (/** @type {string} */ tool, /** @type {any} */ args) => { const r = w.call(cs, tool, args); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); return r.ref; };
      const made = async () => { const out = await ifcOps.previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); return (await step.plan(out.bytes)).storeys.find((/** @type {any} */ x) => (x.roofs || []).some((/** @type {any} */ r) => r.name === 'Gable')); };
      const refs = ROOFS.map(([name, more]) => go('create_roof', Object.assign({ storey: 'Plan 1', name, pitch: 30, overhang: 0.4, thickness: 0.2, base: 3 }, more)));
      const host = go('create_roof', { storey: 'Plan 1', name: 'Dormers', shape: 'gable', outline: by(BOX, 0, 180), pitch: 40, overhang: 0.4, thickness: 0.2, base: 3 }); go('create_dormer', { roof_id: host, side: '-y', shape: 'gable', width: 2, height: 1.2, window_width: 1 });
      const before = await made(); const partsOf = (/** @type {any} */ plan, /** @type {string} */ name) => { const r = plan.roofs.find((/** @type {any} */ x) => x.name === name); return plan.outlines.filter((/** @type {any} */ o) => r.parts.includes(o.id)); };
      for (const [start, end] of LINES) {
        const n = cs.ops.length; go('mirror_elements', { ids: [...refs, host], start, end }); const flip = cs.ops[n]; const after = await made(); const drafts = settled(cs.ops);
        ROOFS.forEach(([name], i) => {
          const draft = drafts.find((/** @type {any} */ op) => String(op.ref) === String(refs[i])); const got = roofFaces(draft, null); assert.ok(got, name + ' is drawn'); const core = partsOf(after, name); const mid = got.ring[0];
          const [a, b] = [planesOf(got.faces.map((/** @type {any} */ f) => ({ ring: f.ring, z: [f.plane.gx, f.plane.gy, f.plane.c + 3] })), mid), planesOf(core.map((/** @type {any} */ o) => ({ ring: o.rings[0], z: o.under })), mid)];
          assert.ok(alike(a, b), `${name} in ${JSON.stringify(end)}: drawn ${JSON.stringify(a)}, made ${JSON.stringify(b)}`);
        });
        // The same roofs as the file's: every part of them, the dormer's too, corner by corner.
        const guids = new Map(after.outlines.map((/** @type {any} */ o) => [o.guid, o])); const of = before.roofs.filter((/** @type {any} */ r) => !r.on); const to = movers(before, [Object.assign({}, flip, { ids: of.map((/** @type {any} */ r) => r.guid) })]); let seen = 0;
        assert.ok(before.roofs.some((/** @type {any} */ r) => r.on), 'the dormer is known as one on the roof');
        for (const r of before.roofs) for (const o of before.outlines.filter((/** @type {any} */ x) => r.parts.includes(x.id))) {
          const x = to.get(o.id); assert.ok(x, `${r.name}: ${o.name} is moved`); const there = guids.get(o.guid).rings.flat(); seen++;
          for (const p of o.rings.flat()) { const q = x.at([p[0], p[1], 0]); assert.ok(there.some((/** @type {number[]} */ c) => Math.hypot(c[0] - q[0], c[1] - q[1]) < 0.005), `${r.name}: ${JSON.stringify(q)} is not among ${JSON.stringify(there)}`); }
        }
        assert.ok(seen > 25, String(seen)); cs.ops.length = n;
      }
    } finally { if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 600000);

  test('core 1.90 with Python: a dormer\'s parts are named in the app\'s language, one too large says how large it may be, and a new roof face gets a free number (G401, G403, G410)', async (assert) => {
    if (!(await python())) return SKIP;
    await ready(['engines']); const { bridge } = D.require('data/python-bridge'); await bridge.start(); for (let i = 0; i < 1200 && bridge.state === 'busy'; i++) await new Promise((resolve) => setTimeout(resolve, 100));
    const script = ['import json, dataspatium as d, ifc_model_ops as m', 'def run(*more):', '    model = m.new_model()', '    model = model[0] if isinstance(model, tuple) else model', '    cs = d._ChangeSet(model)',
      '    cs.apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}], "grid": None}, {"tool": "create_roof", "storey": "Plan 1", "shape": "gable", "outline": [[0, 0], [10, 0], [10, 8], [0, 8]], "pitch": 30, "overhang": 0.4, "thickness": 0.2, "base": 2.7, "name": "Tak"}] + list(more))', '    return [r["name"] for r in cs.created], [x.Name for x in model.by_type("IfcSlab")]',
      'dormer = lambda **k: dict({"tool": "create_dormer", "roof_id": "new-1", "side": "-y", "center": 5, "shape": "gable", "width": 1.8, "height": 1.3, "setback": 0.5, "pitch": 35, "overhang": 0.2, "wall_thickness": 0.15, "window_width": 0.9, "sill": 0.2, "name": "Takkupa", "part_names": {"front": ", front", "cheek": ", sidovägg", "opening": ", öppning", "window": ", fönster"}}, **k)',
      'out = [run(dormer())[0][5:], run(dormer(name="Dormer", part_names=None))[0][7]]', 'try:', '    run(dormer(height=2.2))', 'except Exception as exc:', '    out.append(str(exc).split("; ")[-1])', 'out.append(run({"tool": "edit_element", "id": "new-1", "pitches": [30, 20, 30, None]})[1])', 'print("SAID" + json.dumps(out))'].join('\n');
    const res = await bridge.run(script); const line = res.entries.map((/** @type {any} */ e) => e.text || '').join('\n').split('\n').find((/** @type {string} */ x) => x.startsWith('SAID')); assert.ok(line, JSON.stringify(res.entries).slice(-1500)); const [parts, english, fits, slabs] = JSON.parse(String(line).slice(4));
    assert.deepEqual(parts, ['Takkupa 1', 'Takkupa 2', 'Takkupa, front', 'Takkupa, sidovägg 1', 'Takkupa, sidovägg 2', 'Takkupa, öppning', 'Takkupa, fönster', 'Takkupa, fönster']); assert.equal(english, 'Dormer front wall');
    assert.equal(fits, 'it fits at most 1.35 m high'); assert.equal(new Set(slabs).size, slabs.length, JSON.stringify(slabs));
    return 'ok';
  }, 600000);

  test('core 1.90 with Python: every case of the core\'s own test of changed and mirrored roofs holds in the app\'s Python', async (assert) => {
    if (!(await python())) return SKIP;
    await ready(['engines']); const { bridge } = D.require('data/python-bridge'); await bridge.start(); for (let i = 0; i < 1200 && bridge.state === 'busy'; i++) await new Promise((resolve) => setTimeout(resolve, 100));
    const res = await bridge.run('import ifcopenshell, shapely, dataspatium\n' + D.require('tests/fixtures/roof-measures').script); const said = res.entries.map((/** @type {any} */ e) => e.text || '').join('\n');
    const line = said.split('\n').reverse().find((/** @type {string} */ x) => x.startsWith('{"run"')); assert.ok(line, said.slice(-1500)); assert.deepEqual(JSON.parse(/** @type {string} */ (line)), { run: 8, skipped: 0, failed: [] });
    return 'ok';
  }, 900000);
})();
