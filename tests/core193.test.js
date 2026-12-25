// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app takes from the core 1.93.0 (P-1774, P-1452, P-1568): a railing along a stair read and changed, and its notes; and the roofs
 * drawn before the preview: a mansard with its break changed, and a roof without an outline mirrored by itself. With ?python=1 through the core.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const BOX = [[0, 0], [12, 0], [12, 8], [0, 8]];
  const bounds = (/** @type {number[][]} */ pts) => [0, 1].flatMap((k) => [Math.min(...pts.map((p) => p[k])), Math.max(...pts.map((p) => p[k]))]).map((v) => Math.round(v * 1e4) / 1e4 + 0);
  const area = (/** @type {number[][]} */ r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  const WALLS = BOX.map((p, i) => ({ tool: 'create_wall', ref: 'new-' + (i + 1), storey: 'Plan 1', start: p, end: BOX[(i + 1) % 4], thickness: 0.2, height: 2.5 }));

  test('core 1.93: a mansard and a gambrel lie in the plan with their new break and outline before the preview', async (assert) => {
    await ready(['ai', 'bearbeta', 'draw']); const moves = D.require('data/plan-moves'); const { roofFaces } = D.require('data/roof-faces');
    /** A storey's plan with one such roof, as the core places it, and what the steps make of its slabs. */
    const of = (/** @type {any} */ spec, /** @type {any} */ change) => {
      const made = roofFaces(Object.assign({ outline: BOX, overhang: 0.4 }, spec), null).faces; const low = bounds(made.flatMap((/** @type {any} */ f) => f.ring));
      const plan = { roofs: [{ id: 50, guid: 'g50', shape: spec.shape, at: [low[0] + 0.4, low[2] + 0.4], parts: made.map((/** @type {any} */ _f, /** @type {number} */ i) => 51 + i) }],
        outlines: made.map((/** @type {any} */ f, /** @type {number} */ i) => ({ id: 51 + i, type: 'IfcSlab', rings: [f.ring], under: [f.plane.gx, f.plane.gy, 3] })) };
      const now = [...moves.roofs(plan, [Object.assign({ tool: 'edit_element', id: 50 }, change)], () => null).values()].map((x) => x.rings[0]);
      const should = roofFaces(Object.assign({ outline: BOX, overhang: 0.4 }, spec, change), null).faces.map((/** @type {any} */ f) => f.ring);
      const key = (/** @type {number[][][]} */ rings) => rings.map((r) => [...bounds(r), Math.round(area(r) * 1e3) / 1e3]).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1); return [key(now), key(should)];
    };
    for (const spec of [{ shape: 'mansard', pitch: 25, lower_pitch: 65, break: 1 }, { shape: 'gambrel', pitch: 30, lower_pitch: 60, break: 1.2 }, { shape: 'gambrel', pitch: 30, lower_pitch: 60, break: 1.2, ridge: 'y' }]) {
      for (const change of [{ break: 1.7 }, { outline: [[0, 0], [15, 0], [15, 8], [0, 8]] }, { overhang: 0.7 }]) { const [now, should] = of(spec, change); assert.ok(now.length > 3); assert.deepEqual(now, should, JSON.stringify([spec, change])); }
    }
    // Drawn in the change set it shows its faces too; one with rounded corners is its outline still.
    const one = moves.drawn({ tool: 'create_roof', shape: 'mansard', outline: BOX, pitch: 25, lower_pitch: 65, break: 1, overhang: 0.4 }); const parts = D.require('viz/ol-storey').draftOf(one);
    assert.equal(one.faces.length, 8); assert.equal(parts.length, 8); assert.ok(parts.every((/** @type {any} */ x) => x.over && x.outline.length > 2));
    assert.equal(moves.drawn({ tool: 'create_roof', shape: 'hip', outline: [[0, 0], [4, 0, 0.5], [4, 4], [0, 4]] }).faces, undefined);
    return 'ok';
  });

  test('core 1.93: a roof without an outline mirrored or moved alone leaves the walls it was made over', async (assert) => {
    await ready(['ai', 'bearbeta', 'draw']); const { grounded } = D.require('data/wall-follow'); const { settled } = D.require('data/draft-moves');
    const roof = { tool: 'create_roof', ref: 'new-9', storey: 'Plan 1', shape: 'gable', pitch: 30, outline: null, overhang: 0, thickness: 0.2, base: 2.5 }; const at = [{ names: ['Plan 1'], plan: null, elevation: 0 }];
    const lies = (/** @type {any[]} */ ops) => bounds(settled(grounded(ops, at)).find((/** @type {any} */ x) => x.tool === 'create_roof').outline);
    const flip = { tool: 'mirror_elements', ids: ['new-9'], start: [20, 0], end: [20, 9] };
    assert.deepEqual(lies([...WALLS, roof]), [-0.1, 12.1, -0.1, 8.1], 'to the outside of the walls, as the core takes them'); assert.deepEqual(lies([...WALLS, roof, flip]), [27.9, 40.1, -0.1, 8.1]);
    assert.deepEqual(lies([...WALLS, roof, { tool: 'transform_elements', ids: ['new-1', 'new-2', 'new-3', 'new-4'], dx: 5, dy: 0, dz: 0 }]), [-0.1, 12.1, -0.1, 8.1], 'the walls moved afterwards leave it');
    assert.deepEqual(lies([...WALLS, { tool: 'transform_elements', ids: ['new-1', 'new-2', 'new-3', 'new-4'], dx: 5, dy: 0, dz: 0 }, roof]), [4.9, 17.1, -0.1, 8.1], 'those moved before do not');
    assert.equal(grounded([roof], at)[0], roof, 'over no walls it stays as it is'); assert.equal(grounded([...WALLS, Object.assign({}, roof, { storey: 'Plan 2' })], at)[4].outline, null, 'nor over those of another storey');
    // In 3D it stands mirrored, alone.
    const bodies = D.require('viz/draft-bodies'); await bodies.ready(); const frame = { origin: [0, 0, 0], angle: 0 };
    const { body } = bodies.bodiesOf([...WALLS, roof, flip], { plans: at, frameFor: () => frame, fresh: (/** @type {any} */ ref) => ref === 'new-9' }); assert.ok(body.length > 0);
    const xs = body.filter((/** @type {number} */ _v, /** @type {number} */ i) => i % 3 === 0); assert.deepEqual([Math.min(...xs), Math.max(...xs)].map((v) => Math.round(v * 10) / 10), [27.9, 40.1]);
    return 'ok';
  });

  test('core 1.93: Ändra and the write tools change a railing along a stair, and refuse what only a handrail along a wall has', async (assert) => {
    await ready(['ai', 'bearbeta']); const fields = D.require('ui/bearbeta/measure-fields'); const w = D.require('ai/write-tools');
    const p = { kind: 'stair_railing', stair: 7, railing: { height: 0.9, rail: 0.05, spacing: 1.2, panel: 0, sides: 'both', inset: 0.05, start: 'open', end: 'open' } };
    const form = fields.create({ parameters: p, render() {} }); const host = document.createElement('div'); host.append(...form.rows());
    const set = (/** @type {string} */ key, /** @type {string} */ v) => { const el = /** @type {any} */ (host.querySelector(`[data-element-edit-measure="stair.${key}"]`)); el.value = v; el.dispatchEvent(new Event('change')); };
    assert.equal(host.querySelectorAll('[data-element-edit-measure^="stair."]').length, 8); assert.deepEqual(form.edit().edit || {}, {});
    set('height', '1,1'); set('start', 'floor'); set('panel', '0,02'); assert.deepEqual(form.edit().edit, { railing: { height: 1.1, panel: 0.02, start: 'floor' } });
    set('height', '0'); assert.equal(form.edit().error, t('element.edit.err.number', { field: t('model.edit.stair.railheight') }));
    const cs = w.create('core193'); const stair = w.call(cs, 'create_element', { storey: 'Plan 1', ifc_class: 'IfcStair', name: 'T', at: [0, 0], stair: { width: 1, rise: 2.7, risers: 15, tread_length: 0.25 } }); assert.ok(stair.ok, JSON.stringify(stair));
    const rail = w.call(cs, 'create_element', { storey: 'Plan 1', ifc_class: 'IfcRailing', name: 'R', part_of: stair.ref, railing: { path: null, height: 0.9 } }); assert.ok(rail.ok, JSON.stringify(rail));
    const done = w.call(cs, 'edit_element', { id: rail.ref, railing: { end: 'wall', sides: 'left', panel: 0 } }); assert.ok(done.ok, JSON.stringify(done)); assert.deepEqual(cs.ops[cs.ops.length - 1].railing, { panel: 0, sides: 'left', end: 'wall' });
    const wrong = w.call(cs, 'edit_element', { id: rail.ref, railing: { wall: { side: 'left' } } }); assert.ok(!wrong.ok && !!wrong.error, JSON.stringify(wrong));
    return 'ok';
  });

  test('core 1.93 with Python: a railing along a stair is read, changed and follows its stair, and a roof mirrored alone lies where it was drawn', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'draw', 'bearbeta']); const w = D.require('ai/write-tools'); const words = D.require('ai/core-words'); const io = D.require('data/ifc-ops'); const made = /** @type {string[]} */ ([]);
    const load = async (/** @type {any} */ bytes) => { const id = (await D.require('io/import').run(new File([bytes], 'racke.ifc'), { format: 'model' }, null, 'Räcke')).id; made.push(id); return id; };
    const idOf = async (/** @type {string} */ ds, /** @type {string} */ name) => Number((await D.require('data/model').rowsOf(ds, `select id from data where namn = '${name}'`))[0].id);
    try {
      const first = await load(D.require('tests/fixtures/core182').house); const cs = w.create('core193p'); const go = (/** @type {string} */ tool, /** @type {any} */ args) => { const r = w.call(cs, tool, args); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); return r.ref; };
      const stair = go('create_element', { storey: 'Plan 1', ifc_class: 'IfcStair', name: 'T193', at: [2, 2], stair: { width: 1, rise: 2.7, risers: 15, tread_length: 0.25 } });
      go('create_element', { storey: 'Plan 1', ifc_class: 'IfcRailing', name: 'R193', part_of: stair, railing: { path: null, height: 0.9, sides: 'both' } });
      // Over the walls of the file, and one drawn in the change set, then mirrored by itself.
      go('create_wall', { storey: 'Plan 1', start: [0, 12], end: [6, 12], thickness: 0.3, height: 2.5 }); const roof = go('create_roof', { storey: 'Plan 1', shape: 'gable', pitch: 30, outline: null, overhang: 0, thickness: 0.2 });
      go('mirror_elements', { ids: [roof], start: [40, 0], end: [40, 9] }); const planOf = async (/** @type {any} */ bytes) => (await D.require('data/ifc-step').plan(bytes)).storeys; const st = (await planOf(new TextEncoder().encode(D.require('tests/fixtures/core182').house))).find((/** @type {any} */ x) => x.name === 'Plan 1');
      const drawn = D.require('data/draft-moves').settled(D.require('data/wall-follow').grounded(cs.ops, [{ names: ['Plan 1'], plan: st, elevation: 0 }])).find((/** @type {any} */ x) => x.tool === 'create_roof').outline;
      const out = await io.previewChangeset(first, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings));
      const now = (await planOf(out.bytes)).find((/** @type {any} */ x) => (x.roofs || []).length); const slabs = now.outlines.filter((/** @type {any} */ x) => now.roofs[0].parts.includes(x.id)); assert.equal(slabs.length, 2);
      const [a, b] = [bounds(drawn), bounds(slabs.flatMap((/** @type {any} */ x) => x.rings.flat()))]; assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 0.002), JSON.stringify([a, b]));
      const ds = await load(out.bytes); const rail = await idOf(ds, 'R193'); const p = (await io.editInfoOf(ds, rail)).parameters; assert.equal(p.kind, 'stair_railing', JSON.stringify(p)); assert.deepEqual([p.railing.height, p.railing.sides, p.railing.start], [0.9, 'both', 'open']);
      const next = await io.previewChangeset(ds, [{ tool: 'edit_element', id: rail, railing: { height: 1.1, end: 'floor' } }, { tool: 'edit_element', id: await idOf(ds, 'T193'), stair: { tread_length: 0.28 } }], { changesetId: 'core193q' });
      assert.equal(next.report.errors || 0, 0, JSON.stringify(next.report.findings)); for (const n of next.report.notes || []) assert.ok(words.noteOf(n) !== n, n);
      const after = await load(next.bytes); const q = (await io.editInfoOf(after, await idOf(after, 'R193'))).parameters.railing; assert.deepEqual([q.height, q.sides, q.start, q.end], [1.1, 'both', 'open', 'floor'], 'changed, and still so after the stair was made longer');
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 300000);
})();
