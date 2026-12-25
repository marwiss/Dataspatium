// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app takes from the core 1.84.0 (catalogue 1.73.0): sides of outlines that are true arcs, drawn and written in the inspector,
 * a wall made like another, a handrail along a wall as one railing, a straight wall made curved, a pipe whose ends move with what is
 * connected to them, and the core's new notes and refusals in the app's words. The last tests run the core (?python=1).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const round = (/** @type {any} */ v) => JSON.parse(JSON.stringify(v), (_k, x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 + 0 : x));
  const wait = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 5000) throw new Error('timeout: ' + what); await new Promise((r) => setTimeout(r, 20)); } };
  const made = /** @type {string[]} */ ([]);
  const load = async (/** @type {string} */ text, /** @type {string} */ name) => { const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds; };
  const clean = async () => { for (const id of made.splice(0)) await D.require('data/datasets').remove(id).catch(() => {}); };
  const python = async () => { if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return false; await ready(['engines', 'ai', 'model-new', 'draw', 'bearbeta']); const { bridge } = D.require('data/python-bridge'); await bridge.start(); return true; };

  /** The tools over a plan seen from above, a pixel a decimetre. */
  function toolsOf(/** @type {any} */ given = {}, /** @type {any} */ more = {}) {
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('core184');
    const view = Object.assign({ tool: null, sketch: /** @type {any} */ (null), rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null,
      select() {}, setSketch(/** @type {any} */ x) { this.sketch = x; }, setTool(/** @type {any} */ tl) { this.tool = tl; } }, more);
    const bar = D.require('ui/bearbeta/model-tools').create(Object.assign({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, add: (/** @type {string} */ name, /** @type {any} */ args) => writeTools.call(cs, name, args) }, given));
    document.body.appendChild(bar.el);
    const q = (/** @type {string} */ sel) => /** @type {any} */ (bar.el.querySelector(sel));
    return { bar, view, cs, q, click: (/** @type {number[][]} */ ...pts) => { for (const [x, y] of pts) bar.tool.click(x * 10, y * 10, {}); }, set: (/** @type {string} */ sel, /** @type {any} */ value) => { const el = q(sel); if (!el) throw new Error('no field ' + sel); el.value = String(value); el.dispatchEvent(new Event('change')); },
      press: (/** @type {string} */ sel) => { const b = q(sel); (b.querySelector('button') || b).click(); }, error: () => (q('[data-model-tools-error]') ? q('[data-model-tools-error]').textContent : ''), hint: () => q('[data-model-tools-step]').getAttribute('data-model-tools-step'), done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('arc outline: a corner with the point an arc goes by, in straight pieces for what only reads it, moved and measured (core 1.84)', async (assert) => {
    await ready(['model']); const arcs = D.require('data/arc-outline'); const ring = [[0, 0], [4, 0, 6, 2], [4, 4], [0, 4]];
    const flat = arcs.chords(ring); assert.ok(flat.length > 30 && flat.every((/** @type {number[]} */ p) => p.length === 2)); assert.ok(flat.filter((/** @type {number[]} */ p) => p[0] > 4.001).every((/** @type {number[]} */ p) => Math.abs(Math.hypot(p[0] - 4, p[1] - 2) - 2) < 1e-5), 'on the circle about (4, 2)');
    assert.equal(arcs.chords([[0, 0], [1, 0], [1, 1]]).length, 3, 'straight sides as they are');
    assert.deepEqual(round(arcs.mapped(ring, (/** @type {number[]} */ p) => [p[0] + 1, p[1]])), [[1, 0], [5, 0, 7, 2], [5, 4], [1, 4]], 'the arc\'s point goes along');
    assert.equal(arcs.height(ring[1], ring[2]), -2, 'to the right of the way it runs'); assert.deepEqual(round(arcs.bent([4, 0], [4, 4], -2)), [4, 0, 6, 2]); assert.deepEqual(arcs.bent([4, 0, 6, 2], [4, 4], 0), [4, 0]);
    // More than half a circle, by a point on the far side.
    const wide = arcs.points([0, 0], [1, 3], [2, 0]); assert.ok(Math.max(...wide.map((/** @type {number[]} */ p) => p[1])) > 2.99 && Math.max(...wide.map((/** @type {number[]} */ p) => p[0])) > 2.3);
    const step = { tool: 'create_slab', outline: ring }; const [got] = arcs.flat([step]); assert.ok(got.arcs && got.outline.length === flat.length && step.outline === ring, 'the step itself keeps its arcs');
    return 'ok';
  });

  test('Bjälklag, Tak and Bjälklagshål: a curved side by its end and a point on the arc, taken back a point at a time, and closed by an arc (core 1.84)', async (assert) => {
    await ready(['ai', 'bearbeta']); const x = toolsOf({}, { pickAt: () => 7 });
    try {
      x.bar.use('slab'); x.click([0, 0], [6, 0]); x.set('[data-model-tools-sides]', 'arc'); x.click([6, 4]); assert.equal(x.hint(), 'model.edit.side.by');
      x.bar.tool.key(new KeyboardEvent('keydown', { key: 'Backspace' })); assert.ok(x.hint() !== 'model.edit.side.by', 'the end taken back'); x.click([6, 4]);
      x.bar.tool.move(80, 20, {}); assert.ok(x.view.sketch.lines.some((/** @type {any[]} */ l) => l.length > 10), 'the arc by the pointer');
      x.click([8, 2]); x.set('[data-model-tools-sides]', 'straight'); x.click([0, 4], [0, 0]);
      assert.deepEqual(x.cs.ops.map((/** @type {any} */ o) => [o.tool, o.outline]), [['create_slab', [[0, 0], [6, 0, 8, 2], [6, 4], [0, 4]]]], x.error());
      // The last side an arc back to the first corner.
      x.click([10, 0], [14, 0], [14, 4]); x.set('[data-model-tools-sides]', 'arc'); x.click([10, 0], [11, 3]); assert.deepEqual(x.cs.ops[1].outline, [[10, 0], [14, 0], [14, 4, 11, 3]], x.error());
      x.bar.use('roof'); x.set('[data-model-tools-roof="shape"]', 'gable'); assert.ok(!x.q('[data-model-tools-sides]'), 'a gable roof has straight sides'); x.set('[data-model-tools-roof="shape"]', 'flat'); assert.ok(x.q('[data-model-tools-sides]'));
      x.click([0, 0], [6, 0], [3, -1]); x.set('[data-model-tools-sides]', 'straight'); x.click([6, 4], [0, 4], [0, 0]);
      const roof = x.cs.ops[2]; assert.ok(roof && roof.tool === 'create_roof' && roof.outline.filter((/** @type {number[]} */ p) => p.length === 4).length === 1, x.error());
      const text = x.cs.ops.map((/** @type {any} */ o) => D.require('ai/write-tools').describe(o)).join(' '); assert.ok(!/undefined|NaN/.test(text), text);
    } finally { x.done(); }
    const w = D.require('ai/write-tools'); const cs = w.create('no'); const no = w.call(cs, 'create_roof', { storey: null, shape: 'hip', outline: [[0, 0], [6, 0, 8, 2], [6, 4], [0, 4]], pitch: 30, overhang: 0, thickness: 0.2 });
    assert.ok(no.error, 'arcs under a hip roof'); assert.equal(D.require('ai/core-words').refusalOf(no.error), D.t('core.err.arc.roof'));
    return 'ok';
  }, 30000);

  test('Vägg, som den markerade: the next walls are like the marked one, with its measures for the drafts, until it is let go (core 1.84)', async (assert) => {
    await ready(['ai', 'bearbeta']); const p = { kind: 'wall', name: 'Yttervägg', thickness: 0.35, height: 2.6, base: 0.1, slant: 0 };
    const x = toolsOf({ chosen: () => ({ id: 41, type: 'IfcWall', storey: 'Plan 1', outline: null, axis: null }), parameters: async () => p });
    try {
      x.bar.use('wall'); x.press('[data-model-tools-like]'); await wait(() => !x.q('[data-model-tools-thickness]') || x.error(), 'the wall read'); assert.equal(x.error(), '');
      x.click([0, 0], [4, 0]); assert.deepEqual(['like', 'thickness', 'height', 'base', 'type'].map((k) => x.cs.ops[0][k]), [41, 0.35, 2.6, 0.1, undefined]);
      assert.ok(D.require('ai/write-tools').describe(x.cs.ops[0]).includes('41'), 'the step names the wall');
      // A gable wall gives its height at the eaves, in whole millimetres, not its tip's (G404).
      const { lowEnd } = D.require('data/roof-faces'); const cuts = [{ at: [0, 0, 2.6], up: [-0.5, 0, 1] }, { at: [8, 0, 2.6], up: [0.5, 0, 1] }]; const seat = { origin: [2, 1], angle: Math.PI / 2 };
      assert.equal(Math.round(lowEnd({ cuts, seat }, [[2, 1], [2, 9]], 4.6) * 1e6) / 1e6, 2.6); assert.deepEqual([lowEnd({ seat }, [[2, 1], [2, 9]], 4.6), lowEnd(null, [], 2.7)], [4.6, 2.7], 'a wall that no roof cuts has its own');
      x.press('[data-model-tools-like]'); await wait(() => x.q('[data-model-tools-thickness]'), 'the thickness again'); x.click([4, 3]); assert.equal(x.cs.ops.find((/** @type {any} */ o, /** @type {number} */ i) => i && o.tool === 'create_wall').like, undefined);
    } finally { x.done(); }
    return 'ok';
  }, 30000);

  test('Ändra: a straight wall bent, a side of an outline bent and the others kept, a handrail\'s measures, and a pipe made longer with what it is connected to (core 1.84)', async (assert) => {
    await ready(['ai', 'bearbeta']); const { create, cornersOf, cornersText } = D.require('ui/bearbeta/measure-fields'); const { t } = D.require('ui/i18n');
    const form = (/** @type {any} */ parameters) => { const f = create({ parameters, render() {} }); const rows = f.rows(); const at = (/** @type {string} */ key) => rows.find((/** @type {any} */ r) => r && r.getAttribute && r.getAttribute('data-element-edit-measure') === key);
      return { at, edit: () => f.edit(), set: (/** @type {string} */ key, /** @type {string} */ v) => { const el = at(key); if (!el) throw new Error('no ' + key); el.value = v; el.dispatchEvent(new Event('change')); } }; };
    const wall = () => form({ kind: 'wall', start: [0, 0], end: [4, 0], slant: 0, base: 0, thickness: 0.2, height: 3 });
    const a = wall(); assert.ok(!a.at('straight'), 'nothing to straighten'); assert.deepEqual(a.edit(), { edit: {} }); a.set('arc', '0,5'); assert.deepEqual(round(a.edit()), { edit: { through: [2, 0.5] } });
    const b = wall(); b.set('arc', '0,5'); b.set('slant', '5'); assert.equal(b.edit().error, t('element.edit.arc.slant'));
    const ring = [[0, 0], [4, 0, 5.1234567, 2], [4, 4], [0, 4]]; const text = '0; 0 / 4; 0; -1.1235 / 4; 4 / 0; 4';
    const plain = (/** @type {string} */ s) => s.replace(/,/g, '.').replace(/−/g, '-');
    assert.equal(plain(cornersText(ring)), text); assert.deepEqual(cornersOf(cornersText(ring), ring)[1], ring[1], 'the arc as it was, not as it is written');
    assert.deepEqual(round(cornersOf('0; 0; 0,5 / 4; 0 / 4; 4', ring)), [[0, 0, 2, 0.5], [4, 0], [4, 4]]); assert.equal(cornersOf('0; 0; 1; 2 / 4; 0 / 4; 4'), null);
    const rail = () => form({ kind: 'handrail', base: 0, railing: { path: [[0, 0], [4, 0]], height: 0.9, rail: 0.04, spacing: 1, wall: { side: 'left', distance: 0.05, start: 'wall', end: 'open', rise: 0 } } });
    const d = rail(); assert.deepEqual(d.edit(), { edit: {} }); d.set('rail.height', '1'); d.set('rail.spacing', '0'); d.set('rail.last', 'floor'); d.set('rail.distance', '0,06'); assert.deepEqual(d.edit(), { edit: { railing: { height: 1, spacing: 0, wall: { distance: 0.06, end: 'floor' } } } });
    const e = rail(); e.set('rail.diameter', '0'); assert.ok(e.edit().error);
    const w = D.require('ai/write-tools'); const cs = w.create('rail'); const got = w.call(cs, 'edit_element', Object.assign({ id: 9 }, d.edit().edit)); assert.ok(got.ok, JSON.stringify(got)); assert.ok(!/undefined|NaN/.test(w.describe(cs.ops[0])), w.describe(cs.ops[0]));
    const pipe = (/** @type {string} */ cls) => { const f = form({ kind: 'shape', ifc_class: cls, along: 'x', base: 2, shape: { profile: 'circle', radius: 0.05, depth: 3 } }); f.set('long', '3,5'); return f.edit().edit; };
    assert.deepEqual([pipe('IfcPipeSegment'), pipe('IfcBeam')], [{ shape: { depth: 3.5 }, follow: true }, { shape: { depth: 3.5 } }]);
    const only = form({ kind: 'shape', ifc_class: 'IfcPipeSegment', along: 'x', base: 2, shape: { profile: 'circle', radius: 0.05, depth: 3 } }); only.set('long', '3,5'); only.set('follow', 'one'); assert.deepEqual(only.edit(), { edit: { shape: { depth: 3.5 } } }, 'only the chosen one');
    return 'ok';
  }, 30000);

  test('core words: what the core 1.83 and 1.84 say of arcs, handrails, walls like others and pipes is said in the app\'s words (core 1.84)', async (assert) => {
    await ready(['ai']); const words = D.require('ai/core-words'); const { t } = D.require('ui/i18n');
    for (const [text, key, params] of /** @type {any[]} */ ([
      ["IfcPipeSegment #5 'R1' turns, and IfcPipeFitting #7 'B1', connected to it, would no longer lie in its line; leave follow out, or make the fitting anew", 'core.err.flow.turns', { element: "IfcPipeSegment #5 'R1'", other: "IfcPipeFitting #7 'B1'" }],
      ["IfcPipeSegment #5 'R1' is connected to both ends of IfcPipeSegment #7 'R2', which do not move alike, so it cannot follow; leave follow out", 'core.err.flow.both', { other: "IfcPipeSegment #5 'R1'", element: "IfcPipeSegment #7 'R2'" }],
      ['a handrail that goes round to where it began cannot rise', 'core.err.rail.rise', {}],
      ['railing.spacing gives 301 brackets; at most 200', 'core.err.rail.many', { n: '301', max: '200' }],
      ["wall #12 'V1' is made of parts, which would not follow another line: give the wall's type and measures instead of like", 'core.err.like.parts', { wall: "#12 'V1'" }],
      ['a curved wall stands upright; slant is for a straight wall', 'core.err.bend.upright', {}],
    ])) assert.equal(words.refusalOf(text), t(key, params), text);
    for (const [text, key, params] of /** @type {any[]} */ ([
      ['the arcs of the outline are drawn in straight pieces, since the roof slopes', 'core.note.arcs', {}],
      ['the handrail rises round a curve, so its rail is drawn there in straight pieces', 'core.note.rail.curve', {}],
    ])) assert.equal(words.noteOf(text), t(key, params), text);
    return 'ok';
  });

  test('core 1.84 with Python: a slab with an arc, a wall like another and a handrail are made, read back and changed, and a handrail made before is moved and deleted (core 1.84)', async (assert) => {
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const ops = D.require('data/ifc-ops'); const w = D.require('ai/write-tools'); const model = D.require('data/model');
    const rows = async (/** @type {string} */ id, /** @type {string} */ cls) => (await model.rowsOf(id, `select id, namn from data where typ = '${cls}' order by id`));
    const run = async (/** @type {string} */ id, /** @type {string} */ name, /** @type {Array<[string, any]>} */ list) => { const cs = w.create(name); for (const [tool, args] of list) { const r = w.call(cs, tool, args); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); } await D.require('data/recipes').apply(id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id }); };
    try {
      const ds = await load(D.require('tests/fixtures/core182').house, 'Huset med bågar'); const wall = (await rows(ds.id, 'IfcWall'))[0]; const was = (await ops.editInfoOf(ds.id, Number(wall.id))).parameters;
      await run(ds.id, 'bagar', [['create_slab', { storey: 'Plan 1', outline: [[20, 0], [26, 0, 28, 2], [26, 4], [20, 4]], thickness: 0.2, name: 'Rund' }],
        ['create_wall', { storey: 'Plan 1', start: [20, 10], end: [26, 10], like: Number(wall.id), thickness: was.thickness, height: was.height, base: was.base || 0, name: 'Lik' }],
        ['create_element', D.require('ui/bearbeta/wall-rail').stepsOf([[20, 9], [26, 9]], [[20, 9], [26, 9]], { side: 'right', distance: 0.05, height: 0.9, diameter: 0.04, ends: 'wall', last: 'open', spacing: 1, rise: 0 }, 'Plan 1', 'Ledstång').steps[0].args]]);
      const idOf = async (/** @type {string} */ cls, /** @type {string} */ name) => { const r = (await rows(ds.id, cls)).find((/** @type {any} */ x) => x.namn === name); assert.ok(r, cls + ' ' + name); return Number(r.id); };
      const info = async (/** @type {number} */ id) => (await ops.editInfoOf(ds.id, id)).parameters; const slab = await idOf('IfcSlab', 'Rund'); const rail = await idOf('IfcRailing', 'Ledstång'); const like = await idOf('IfcWall', 'Lik');
      const ring = (await info(slab)).outline; const k = ring.findIndex((/** @type {number[]} */ p) => p.length === 4); assert.ok(k >= 0 && ring.length === 4, JSON.stringify(ring)); assert.equal(Math.abs(D.require('data/arc-outline').height(ring[k], ring[(k + 1) % 4])), 2);
      const h = await info(rail); assert.deepEqual([h.kind, h.railing.height, h.railing.spacing, h.railing.wall], ['handrail', 0.9, 0.95, { side: 'right', distance: 0.05, start: 'wall', end: 'open', rise: 0 }], 'at most a metre between the brackets: six even spaces of 0.95'); const l = await info(like); assert.deepEqual([l.thickness, l.height], [was.thickness, was.height]);
      const edit = async (/** @type {number} */ id, /** @type {any} */ given) => { const f = D.require('ui/bearbeta/measure-fields').create({ parameters: await info(id), render() {} }); const all = f.rows(); for (const [key, v] of Object.entries(given)) { const el = all.find((/** @type {any} */ r) => r && r.getAttribute && r.getAttribute('data-element-edit-measure') === key); assert.ok(el, 'field ' + key); el.value = v; el.dispatchEvent(new Event('change')); } const got = f.edit(); assert.ok(!got.error, got.error); return got.edit; };
      await run(ds.id, 'andrat', [['edit_element', Object.assign({ id: rail }, await edit(rail, { 'rail.height': '1', 'rail.last': 'floor' }))], ['edit_element', Object.assign({ id: like }, await edit(like, { arc: '0.8' }))]]);
      const h2 = (await info(rail)).railing; assert.deepEqual([h2.height, h2.wall.end, h2.wall.side], [1, 'floor', 'right']); assert.ok((await info(like)).through, 'the straight wall is curved');
      // As Räcke made one before: a swept rail with its brackets as parts of it.
      const pipe = (/** @type {any} */ args, /** @type {number[][]} */ path, /** @type {number} */ radius) => Object.assign({ storey: 'Plan 1', predefined_type: null, type: null, at: null, z: null, rotation: null, shape: { profile: 'circle', x: null, y: null, radius, outline: null, depth: null, along: null, path }, stair: null, part_of: null, host: null }, args);
      await run(ds.id, 'gammal', [['create_element', pipe({ ifc_class: 'IfcRailing', predefined_type: 'HANDRAIL', name: 'Gammal' }, [[20, 12, 0.88], [24, 12, 0.88]], 0.02)], ...[21, 23].map((x) => /** @type {[string, any]} */ (['create_element', pipe({ storey: null, ifc_class: 'IfcDiscreteAccessory', predefined_type: 'BRACKET', name: 'Fäste', part_of: 'new-1' }, [[x, 12.07, 0.81], [x, 12, 0.81], [x, 12, 0.86]], 0.006)]))]);
      const old = await idOf('IfcRailing', 'Gammal'); assert.equal((await rows(ds.id, 'IfcDiscreteAccessory')).length, 2);
      await run(ds.id, 'flyttad', [['transform_elements', { ids: [old], dx: 0, dy: 1, dz: 0 }]]); await run(ds.id, 'borttagen', [['delete_elements', { ids: [old], confirm: true }]]);
      assert.deepEqual([(await rows(ds.id, 'IfcRailing')).map((/** @type {any} */ r) => r.namn), (await rows(ds.id, 'IfcDiscreteAccessory')).length], [['Ledstång'], 0], 'gone with its brackets');
    } finally { await clean(); }
    return 'ok';
  }, 300000);

  test('core 1.84 with Python: a pipe made longer makes the next one in its line shorter, and round a bend takes the bend and the pipe across along (core 1.86)', async (assert) => {
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const ops = D.require('data/ifc-ops'); const w = D.require('ai/write-tools'); const words = D.require('ai/core-words'); const { t } = D.require('ui/i18n');
    try {
      const ds = await load(D.require('tests/fixtures/core182').house, 'Rör som blir längre'); const cs = w.create('ror'); const refs = /** @type {any[]} */ ([]);
      for (const s of D.require('data/pipe-run').stepsOf({ points: [[1, 1, 2], [5, 1, 2], [5, 4, 2]], kind: 'pipe', profile: { profile: 'circle', radius: 0.05 }, system: { name: 'KV1', type: 'DOMESTICCOLDWATER' }, storey: 'Plan 1', schema: 'IFC4', flow: 'along', names: { segment: 'R', bend: 'B', in: 'I', out: 'U' } }).steps) { const r = w.call(cs, s.tool, typeof s.args === 'function' ? s.args(refs) : s.args); assert.ok(r.ok, JSON.stringify(r)); refs.push(r.ref || null); }
      await D.require('data/recipes').apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id });
      const pipe = Number((await D.require('data/model').rowsOf(ds.id, "select id from data where typ = 'IfcPipeSegment' order by id"))[0].id); const p = (await ops.editInfoOf(ds.id, pipe)).parameters;
      const f = D.require('ui/bearbeta/measure-fields').create({ parameters: p, render() {} }); const el = f.rows().find((/** @type {any} */ r) => r && r.getAttribute && r.getAttribute('data-element-edit-measure') === 'long'); assert.ok(el, JSON.stringify(p)); el.value = String(p.shape.depth + 0.5); el.dispatchEvent(new Event('change')); const { edit } = f.edit(); assert.equal(edit.follow, true, JSON.stringify(p));
      // Round the bend the next pipe runs another way, so it goes along whole with the bend; the form's other choice leaves it and says so.
      const preview = (/** @type {any} */ e, /** @type {string} */ changesetId) => ops.previewChangeset(ds.id, [Object.assign({ tool: 'edit_element', id: pipe }, e)], { changesetId });
      const said = (/** @type {any} */ got, /** @type {string} */ key) => { const [a, b] = t(key, { elements: '|', element: '|' }).split('|').map((/** @type {string} */ x) => x.trim()); return got.some((/** @type {string} */ n) => n.includes(a) && n.includes(b || a)); };
      const notes = (/** @type {any} */ o) => o.report.notes.map((/** @type {string} */ n) => words.noteOf(n));
      const whole = await preview(edit, 'hela'); assert.ok(said(notes(whole), 'core.note.flow.along'), JSON.stringify(whole.report.notes)); assert.equal(words.networkOf(whole.report.notes.find((/** @type {string} */ n) => /went along/.test(n))).length, 2, 'the bend and the pipe across');
      const alone = await preview({ shape: edit.shape }, 'ensam'); assert.ok(said(notes(alone), 'core.note.flow.apart'), JSON.stringify(alone.report.notes));
      const cut = w.create('delat'); const did = w.call(cut, 'split_segment', { id: pipe, at: 2, gap: null }); assert.ok(did.ok, JSON.stringify(did)); await D.require('data/recipes').apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cut)), changeset_id: cut.id });
      const out = await preview({ shape: { depth: 2.5 }, follow: true }, 'langre'); assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
      assert.ok(said(notes(out), 'core.note.flow.length'), JSON.stringify(out.report.notes));
    } finally { await clean(); }
    return 'ok';
  }, 300000);
})();
