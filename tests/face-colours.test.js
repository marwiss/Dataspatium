// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Colours of single faces (core 1.61.0, set_face_style): the faces numbered as the core numbers them (data/ifc-surfaces), the flat
 * surface a face is part of, and the form in Ändra (ui/bearbeta/face-colours) that has them chosen in the 3D view.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixture = D.require('tests/surface-fixture');
  const load = async () => { await D.ensure(['import', 'draw', 'bearbeta', 'ai']); return { surfaces: D.require('data/model-surfaces'), draw: D.require('viz/model-draw'), form: D.require('ui/bearbeta/face-colours') }; };
  const idIn = (text, name) => Number((new RegExp(`#(\\d+)=IFCBUILDINGELEMENTPROXY\\('[^']*',\\$,'${name}'`).exec(text) || [])[1]);
  /** The shared square as the shape of a type, #9999. */
  const typed = (text) => text.replace('ENDSEC;\nEND-ISO', `#9999=IFCBUILDINGELEMENTPROXYTYPE('0SurfaceFixture0000500',$,'T',$,$,$,(#${(/#(\d+)=IFCREPRESENTATIONMAP/.exec(text) || [])[1]}),$,$,.NOTDEFINED.);\n#9998=IFCRELDEFINESBYTYPE('0SurfaceFixture0000501',$,$,$,(#${idIn(text, 'Shared')}),#9999);\nENDSEC;\nEND-ISO`);
  const wait = async (is) => { for (let i = 0; i < 200 && !is(); i++) await new Promise((r) => setTimeout(r, 20)); };

  test('face colours: the faces are numbered as the core does, the type\'s for a shared shape, and a flat surface is found edge by edge', async (assert) => {
    const { surfaces, form } = await load(); const text = typed(fixture.ifc()); const bytes = new TextEncoder().encode(text);
    const of = async (name, holder) => { const el = await surfaces.facesOf(bytes, idIn(text, name), holder); return { el, find: await surfaces.finder(el) }; };
    const brep = await of('Brep'); assert.deepEqual([brep.el.count, Array.from(brep.el.look)], [6, [1, 2, 3, 4, 5, 6]]);
    assert.deepEqual(form.loopsOf(brep.el, 1), [[[35, 0, 2], [37, 0, 2], [37, 2, 2], [35, 2, 2]]], 'the second face is the top, in the world');
    assert.deepEqual(form.flatWith(brep.el, brep.find.plane, 1), [1], 'no other face of the box is flat with it');
    assert.equal(brep.find.faceAt([36, 1, 2], [0, 0, 1], 0.01, 0), 1);
    const square = await of('Blob'); assert.deepEqual(form.flatWith(square.el, square.find.plane, 1).sort(), [0, 1], 'both triangles of the square');
    const shared = await of('Shared', 9999); assert.deepEqual([shared.el.count, Array.from(shared.el.look), shared.el.points[0]], [2, [1, 2], 40], 'the type\'s numbers where the element stands');
    return 'ok';
  }, 60000);

  test('face colours: clicks in the view choose faces, Shift adds and takes away, and the step colours them or takes the colour off', async (assert) => {
    const { surfaces, form } = await load(); const w = D.require('ai/write-tools'); const cs = w.create('faces'); const steps = [];
    const text = fixture.ifc(); const id = idIn(text, 'Brep'); const read = () => surfaces.facesOf(new TextEncoder().encode(text), id);
    let tool = null; let drawn = null; let at = [36, 1, 2]; let up = 1; let hit = id;
    const view = { tool: () => tool, setTool: (x) => { tool = x; }, setFaces: (x) => { drawn = x; return x ? x.length : 0; }, snapIn3d: () => ({ at, id: hit, kind: 'face' }), rayIfc: () => ({ origin: [0, 0, 0], direction: up ? [0, 0, -1] : [0, 1, 0] }) };
    const add = (name, args) => { const out = w.call(cs, name, args); if (out.ok) steps.push(args); return out.ok ? {} : { error: out.error || JSON.stringify(out) }; };
    const f = form.create({ datasetId: 'x', id, facts: { faces: 6, styles: [{ colour: '#ff0000', transparency: 0.25, faces: [2] }] }, view: () => view, add, read });
    const press = (key) => { const b = f.el.querySelector(`[data-face-act="${key}"]`); (b.querySelector('button') || b).click(); };
    const chosen = () => Array.from(f.state.chosen).sort();
    assert.ok(f.el.textContent.includes('#ff0000') && f.el.textContent.includes('25'), f.el.textContent);
    press('set'); assert.ok(f.el.querySelector('[data-face-error]').textContent, 'nothing chosen');
    press('point'); assert.ok(tool, 'the pointer is the form\'s'); assert.deepEqual(drawn, [], 'the element\'s own blue gives way to the faces (G452)');
    tool.click(1, 1, {}); await wait(() => f.state.chosen.size); assert.deepEqual([chosen(), drawn.length], [[2], 1]);
    at = [36, 0, 1]; up = 0; tool.click(1, 1, { shiftKey: true }); await wait(() => f.state.chosen.size === 2); assert.deepEqual(chosen(), [2, 3]);
    tool.click(1, 1, { shiftKey: true }); await wait(() => f.state.chosen.size === 1); assert.deepEqual(chosen(), [2], 'the same again takes it away');
    hit = 1; tool.click(1, 1, { shiftKey: true }); await new Promise((r) => setTimeout(r, 60)); assert.deepEqual(chosen(), [2], 'another element is no face of this');
    const field = (key, value) => { const el = f.el.querySelector(`[data-face-field="${key}"]`); el.value = value; el.dispatchEvent(new Event('change')); };
    field('colour', '#00ff00'); field('clear', '12,5'); press('set'); await wait(() => steps.length);
    assert.deepEqual(steps[0], { id, faces: [2], colour: '#00ff00', transparency: 0.125, remove: null });
    assert.deepEqual([f.state.chosen.size, drawn], [0, []]);
    press('all'); await wait(() => f.state.chosen.size === 6); press('off'); await wait(() => steps.length > 1);
    assert.deepEqual(steps[1], { id, faces: null, colour: null, transparency: null, remove: true }, 'all faces are said as null');
    press('all'); await wait(() => f.state.chosen.size === 6); field('clear', '120'); press('set'); assert.ok(f.el.querySelector('[data-face-error]'), 'over a hundred per cent');
    // The view drawn anew keeps the faces and the pointer; Esc gives the pointer back.
    tool = null; drawn = null; f.attach(); assert.ok(tool && drawn.length === 6);
    tool.key({ key: 'Escape' }); assert.equal(tool, null); f.stop(); assert.equal(drawn, null);
    const none = form.create({ datasetId: 'x', id, facts: { note: 'a <b>wall</b>' }, view: () => null, add });
    assert.ok(none.el.querySelector('[data-face-note]').getAttribute('title').includes('<b>') && !none.el.querySelector('[data-face-act]'), 'a body made from measures');
    const type = form.create({ datasetId: 'x', id, facts: { faces: 2, styles: [], pictured: true, holder: { id: 77, name: 'Typen', occurrences: 4 } }, view: () => null, add: (_n, args) => { steps.push(args); return {}; }, read });
    assert.ok(type.el.querySelector('[data-face-holder="77"]').textContent.includes('Typen') && type.el.querySelector('[data-face-pictured]'), 'and that a picture covers the colour'); type.state.chosen = new Set([1]); await type.step(false); assert.equal(steps[steps.length - 1].id, 77, 'the type\'s faces');
    return 'ok';
  }, 60000);

  test('face colours: the steps that wait count in the colours listed, for the element or its type, and go again when undone', async (assert) => {
    const { form } = await load(); const step = (id, faces, colour, transparency) => Object.assign({ tool: 'set_face_style', id }, faces ? { faces } : {}, colour ? { colour } : { remove: true }, transparency === undefined ? {} : { transparency });
    const facts = { faces: 4, styles: [{ colour: '#ff0000', transparency: 0.5, faces: [1, 2] }] }; const rows = (f, ops, names) => { const p = form.planned(f, ops, names || [7]); return [p.styles.map((x) => [x.colour, x.transparency, x.faces, x.waiting]), p.off]; };
    assert.deepEqual(rows(facts, []), [[['#ff0000', 0.5, [1, 2], false]], 0]);
    assert.deepEqual(rows(facts, [step(7, [2, 3], '#00FF00'), step(8, null, '#0000ff')]), [[['#ff0000', 0.5, [1], false], ['#00ff00', 0, [2, 3], true]], 0], 'another element\'s step is its own');
    assert.deepEqual(rows(facts, [step('guid', null)], [7, 'guid']), [[], 2], 'all taken off, named by GlobalId');
    // A face set's colours share one opacity: a step without one keeps it, a step with one gives it to them all.
    const set = Object.assign({ one_opacity: true }, facts);
    assert.deepEqual(rows(set, [step(7, [3], '#00ff00')])[0][1], ['#00ff00', 0.5, [3], true]);
    assert.deepEqual(rows(set, [step(7, [3], '#00ff00', 0.25)])[0], [['#ff0000', 0.25, [1, 2], true], ['#00ff00', 0.25, [3], true]]);
    const ops = []; const f = form.create({ datasetId: 'x', id: 7, facts, ops: () => ops, view: () => null, add: () => ({}) });
    assert.equal(f.el.querySelectorAll('[data-face-style]').length, 1);
    ops.push(step(7, [3], '#00ff00')); f.stepsChanged(); assert.ok(f.el.querySelector('[data-face-waiting] [data-face-style="#00ff00"]'), 'the new one, as waiting');
    ops.splice(0, 1, step(7, [1])); f.stepsChanged(); assert.ok(f.el.querySelector('[data-face-off-waiting="1"]') && !f.el.querySelector('[data-face-waiting]'));
    ops.length = 0; f.stepsChanged(); assert.equal(f.el.querySelector('[data-face-off-waiting]'), null);
    return 'ok';
  }, 60000);

  test('face colours: an element of a linked file is pointed at and drawn where the file is placed, and a file that cannot change says so', async (assert) => {
    const { surfaces, form } = await load(); await D.ensure(['draw', 'bearbeta']); const linked = D.require('ui/bearbeta/linked-view'); const fed = D.require('data/federation');
    const text = fixture.ifc(); const id = idIn(text, 'Brep'); const read = () => surfaces.facesOf(new TextEncoder().encode(text), id); const near = (a, b) => a.every((v, k) => Math.abs(v - b[k]) < 1e-6);
    // The link stands a quarter of a turn from the host, 100 m east and 3 m up.
    const matrix = fed.placeLink({ crs: 'EPSG:3006', eastings: 500000, northings: 6500000, height: 10, rotation: 0, scale: 1 }, { crs: 'EPSG:3006', eastings: 500100, northings: 6500000, height: 13, rotation: 90, scale: 1 }).matrix;
    const at = linked.outward(matrix, [36, 1, 2]); assert.ok(near(at, [99, 36, 5]), String(at)); assert.ok(near(linked.inward(matrix, at), [36, 1, 2]), 'and back'); assert.deepEqual(linked.inward(null, at), at);
    let tool = null; let drawn = null; let hit = { at, id: fed.idOf(2, id), kind: 'face' }; let direction = [0, 0, -1]; const steps = []; let locked = '';
    const handle = { tool: () => tool, setTool: (x) => { tool = x; }, setFaces: (x) => { drawn = x; return 0; }, snapIn3d: () => hit, rayIfc: () => ({ origin: [0, 0, 50], direction }) };
    const f = form.create({ datasetId: 'x', id, facts: { faces: 6, styles: [] }, view: () => linked.of(handle, 2, matrix), locked: () => locked, add: (_n, args) => { steps.push(args); return {}; }, read });
    const press = (key) => { const b = f.el.querySelector(`[data-face-act="${key}"]`); (b.querySelector('button') || b).click(); };
    press('point'); tool.click(1, 1, {}); await wait(() => f.state.chosen.size); assert.deepEqual(Array.from(f.state.chosen), [2], 'the top');
    assert.ok(near(drawn[0][0][0], [100, 35, 5]), 'drawn in the host: ' + drawn[0][0]);
    // The face to the link's south looks east in the host.
    hit = { at: linked.outward(matrix, [36, 0, 1]), id: hit.id, kind: 'face' }; direction = [-1, 0, 0]; tool.click(1, 1, {}); await wait(() => f.state.chosen.has(3)); assert.deepEqual(Array.from(f.state.chosen), [3]);
    hit = Object.assign({}, hit, { id }); tool.click(1, 1, { shiftKey: true }); await new Promise((r) => setTimeout(r, 60)); assert.equal(f.state.chosen.size, 1, 'the shown model\'s element of the same number is another');
    await f.step(false); assert.deepEqual([steps[0].id, steps[0].faces], [id, [3]], 'by the file\'s own number');
    locked = 'Bara läsning <b>'; await f.step(false); assert.equal(steps.length, 1); assert.ok(f.el.querySelector('[data-face-locked]').textContent.includes('<b>') && !f.el.querySelector('[data-face-act="set"]') && f.el.querySelector('[data-face-act="point"]'));
    f.stop(); assert.equal(tool, null); assert.equal(linked.of(null, 2, matrix), null);
    return 'ok';
  }, 60000);

  test('face colours: the faces chosen are drawn over the model', async (assert) => {
    const { draw } = await load(); const id = (await D.require('io/import').run(new File([fixture.ifc()], 'ytor.ifc'), { format: 'model' }, null, 'Valda ytor')).id;
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:240px;height:160px'; document.body.appendChild(box); let hd = null;
    try {
      hd = await draw.render(box, { datasetId: id }, { preserve: true, width: 240, height: 160, pixelRatio: 1 });
      const hole = [[[35, 0, 2], [37, 0, 2], [37, 2, 2], [35, 2, 2]], [[35.5, 0.5, 2], [35.5, 1.5, 2], [36.5, 1.5, 2], [36.5, 0.5, 2]]];
      assert.deepEqual([hd.setFaces([hole, [hole[0]]]), hd.setFaces(null)], [2, 0], 'also one with a hole');
    } finally { if (hd) hd.destroy(); box.remove(); await D.require('data/datasets').remove(id).catch(() => null); }
    return 'ok';
  }, 120000);

  test('face colours with Python: Ändra is told which faces an element has, and the step\'s colour is drawn on the face chosen', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { surfaces } = await load(); await D.ensure(['engines']); const w = D.require('ai/write-tools'); const ops = D.require('data/ifc-ops');
    const text = typed(fixture.ifc()); const id = (await D.require('io/import').run(new File([text], 'ytor.ifc'), { format: 'model' }, null, 'Ytors färg')).id;
    try {
      const brep = idIn(text, 'Brep'); const facts = (await ops.editInfoOf(id, brep)).faces;
      assert.deepEqual([facts.faces, facts.styles.map((x) => [x.colour, x.faces])], [6, [['#ff0000', [2]]]]);
      assert.equal(facts.pictured, undefined); assert.equal((await ops.editInfoOf(id, idIn(text, 'Blob'))).faces.pictured, true);
      const shared = (await ops.editInfoOf(id, idIn(text, 'Shared'))).faces; assert.deepEqual([shared.faces, shared.holder.id, shared.holder.occurrences], [2, 9999, 1]);
      const cs = w.create(id);
      for (const args of [{ id: brep, faces: [3], colour: '#00ff00', transparency: null, remove: null }, { id: 9999, faces: [2], colour: '#00ff00', transparency: null, remove: null }]) assert.ok(w.call(cs, 'set_face_style', args).ok);
      const out = await ops.previewChangeset(id, w.toWheel(cs), { changesetId: cs.id }); const got = await surfaces.read(out.bytes);
      const looks = (el) => { const e = got.elements.find((x) => x.id === el); return Array.from(e.look).map((n) => got.looks[n].color.slice(0, 3)); };
      assert.deepEqual(looks(brep), [[1, 0, 0], [0, 1, 0]]); assert.deepEqual(looks(idIn(text, 'Shared')), [[1, 0, 0], [0, 1, 0]]);
    } finally { await D.require('data/datasets').remove(id).catch(() => null); }
    return 'ok';
  }, 240000);
})();
