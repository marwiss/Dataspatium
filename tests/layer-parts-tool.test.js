// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Bygg upp i delar and back to layers (P-2643): what the files say of a wall as one body and built up in parts, the tool's form with its
 * rules, count and steps, and that the wall is measured once, from its parts. The files are the core's (tests/fixtures/built-up-wall).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai'], resolve)).catch(reject); });
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const files = () => D.require('tests/fixtures/built-up-wall');
  const idOf = (/** @type {string} */ text) => Number(new RegExp(`#(\\d+)=IFCWALL\\('${files().wall.replace(/\$/g, '\\$')}'`).exec(text)[1]);
  const facts = (/** @type {'whole'|'built'} */ which) => { const text = files()[which]; return D.require('data/ifc-step').shape('layer-parts-' + which, () => Promise.resolve(new TextEncoder().encode(text)), idOf(text)); };

  test('layer-parts-tool: a wall tells its layers, openings and whether it is built up', async (assert) => {
    await ai();
    const whole = await facts('whole'); const built = await facts('built'); const tool = D.require('ui/bearbeta/layer-parts-tool');
    const layers = [{ name: 'Puts', thickness: 0.015 }, { name: 'Gips', thickness: 0.013 }, { name: 'Mineralull', thickness: 0.145 }, { name: 'Tegel', thickness: 0.12 }];
    assert.deepEqual(tool.wallOf(1, whole), { id: 1, layers, length: 4, bent: false, openings: [{ from: 1.5, width: 1.2, sill: 0.9 }], built: false, parts: 0 });
    const w = tool.wallOf(1, built); assert.deepEqual([w.layers, w.length, w.built, w.parts], [layers, 4, true, 21], 'the layers from the type, the length from the axis that is kept');
    // The count told before is the number the core made of these rules.
    const rules = [{ layer: 1, as: 'cladding' }, { layer: 2, as: 'sheet', width: 1.2 }, { layer: 3, as: 'frame', spacing: 1.2, thickness: 0.045, top_plates: 1, fill: true }, { layer: 4, as: 'solid' }];
    assert.equal(D.require('data/layer-parts').total([tool.wallOf(1, whole)], rules).all, 21);
  }, 30000);

  /** The tool with a stubbed form around it. @param {Record<string, any>} walls id → facts */
  function toolOf(walls) {
    const basic = D.require('ui/basic'); const added = /** @type {any[]} */ ([]); const x = /** @type {any} */ ({ added, marked: Object.keys(walls).map(Number), draws: 0 }); const s = { tool: 'layerparts', error: '' };
    const input = (/** @type {string} */ label, /** @type {any} */ attrs) => { const el = document.createElement('div'); el.textContent = label; for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v)); return el; };
    x.tool = D.require('ui/bearbeta/layer-parts-tool').create({ s, marked: () => x.marked, typeOf: () => 'IfcWall', shapeOf: async (/** @type {any} */ id) => walls[id], add: (/** @type {string} */ name, /** @type {any} */ args) => { added.push([name, args]); return true; },
      render: () => { x.draws++; }, letGo: () => {}, num: (/** @type {string} */ l, /** @type {any} */ _v, /** @type {any} */ a, /** @type {any} */ set) => Object.assign(input(l, a), { set }), textField: (/** @type {string} */ l, /** @type {any} */ _o, /** @type {string} */ _k, /** @type {any} */ a) => input(l, a), optionalNumber: (/** @type {string} */ l, /** @type {any} */ _o, /** @type {string} */ _k, /** @type {any} */ a) => input(l, a) });
    x.s = s; x.draw = () => { x.els = x.tool.fields(); return x.els; }; x.at = (/** @type {string} */ key) => x.els.find((/** @type {Element} */ e) => e.getAttribute('data-model-tools-form') === 'layerparts.' + key) || null;
    x.ready = async () => { x.draw(); for (let i = 0; i < 100 && x.at('reading'); i++) { await wait(10); x.draw(); } }; x.press = (/** @type {string} */ key) => x.at(key).click(); void basic;
    return x;
  }

  test('layer-parts-tool: rules per layer, the count before, and one step for all the walls', async (assert) => {
    await ai();
    const { t } = D.require('ui/base'); const whole = await facts('whole'); const x = toolOf({ 5: whole, 6: whole }); await x.ready();
    assert.equal(x.els.filter((/** @type {Element} */ e) => e.hasAttribute('data-layer-part')).length, 4, 'a choice per layer');
    assert.equal(x.tool.step(), 'model.edit.layerparts.step'); assert.ok(x.at('spacing') && x.at('fill') && x.at('material') && x.at('width')); assert.equal(x.at('width').textContent, t('model.edit.layerparts.width', { n: '2' }), 'the width says whose it is');
    x.press('go'); assert.deepEqual([x.added.length, x.s.error], [0, t('model.edit.layerparts.material.needed')], 'studs with insulation between them must be of something');
    const rules = x.tool.state.layerparts.rules; rules[2].material = 'C24'; rules[1].width = '1,2'; x.draw(); assert.ok(/2 v[äa]ggar|2 walls/.test(x.at('count').textContent), x.at('count').textContent);
    x.press('go'); const none = { spacing: null, thickness: null, top_plates: null, header: null, fill: null, width: null, material: null, material_category: null };
    assert.deepEqual(x.added, [['layers_to_parts', { ids: [5, 6], layers: [Object.assign({ layer: 1, as: 'solid' }, none), Object.assign({ layer: 2, as: 'sheet' }, none, { width: 1.2 }),
      Object.assign({ layer: 3, as: 'frame' }, none, { spacing: 0.6, thickness: 0.045, top_plates: 1, fill: true, material: 'C24', material_category: 'wood' }), Object.assign({ layer: 4, as: 'solid' }, none)] }]]);
    rules.forEach((/** @type {any} */ r) => { r.as = 'none'; }); x.press('go'); assert.deepEqual([x.added.length, x.s.error], [1, t('model.edit.layerparts.nothing')]);
  }, 30000);

  test('layer-parts-tool: a wall that leans or curves gets studs as an upright one, and is known when it is built up', async (assert) => {
    await ai();
    const { t } = D.require('ui/base'); const whole = await facts('whole'); const lean = Object.assign({}, whole, { items: [Object.assign({}, whole.items[0], { dir: [0, 0.17, 0.985] })] });
    const ring = [[0, 0], [2, 1], [4, 0], [4, 0.3], [2, 1.3], [0, 0.3]]; const curve = Object.assign({}, whole, { axis: { ids: null, pts: [], flat: true, users: [] }, items: [{ kind: 'extrusion', dir: [0, 0, 1], profile: { ring } }] });
    for (const [name, f] of [['lean', lean], ['curve', curve]]) {
      const x = toolOf({ 5: f }); await x.ready(); const rules = x.tool.state.layerparts.rules;
      assert.deepEqual(rules.map((/** @type {any} */ r) => r.as), ['solid', 'sheet', 'frame', 'solid'], name); assert.equal(x.at('bent'), null); assert.ok(x.at('spacing'));
      // The count is of what is typed, also before the field is left.
      const box = document.createElement('div'); document.body.appendChild(box); box.append(...x.els.filter(Boolean)); const count = () => box.querySelector('[data-model-tools-form="layerparts.count"]').textContent; const width = x.at('width');
      assert.ok(count().includes(t('model.edit.layerparts.count.sheet', { n: '1' })) && !/\b1 skivor\b/.test(count()), 'one sheet: ' + count()); assert.equal(width.getAttribute('placeholder'), t('model.edit.layerparts.width.none'));
      width.value = '1,2'; width.dispatchEvent(new Event('input')); assert.ok(count().includes(t('model.edit.layerparts.count.sheet', { n: '4' })), 'typed: ' + count()); assert.equal(rules[1].width, '', 'the rule waits'); box.remove();
      rules[2].material = 'C24'; x.press('go'); assert.equal(x.added[0][1].layers[2].as, 'frame');
    }
    const long = D.require('ui/bearbeta/layer-parts-tool').wallOf(1, curve); assert.ok(!long.bent && Math.abs(long.length - 4.48) < 0.02, String(long.length));
    const straight = toolOf({ 5: whole }); await straight.ready(); assert.equal(straight.at('bent'), null); assert.equal(straight.tool.state.layerparts.rules[2].as, 'frame');
    // What the core keeps of such a wall: its solid under the name Reference, beside the outline.
    const text = files().built.replace("'Box','BoundingBox'", "'Reference','SweptSolid'"); assert.ok(text !== files().built); const bytes = new TextEncoder().encode(text); const step = D.require('data/ifc-step');
    const kept = await step.shape('layer-parts-reference', () => Promise.resolve(bytes), idOf(text)); assert.ok(kept.keptForm);
    const plan = await step.plan(bytes); assert.equal(plan.storeys.flatMap((/** @type {any} */ y) => y.axes || []).find((/** @type {any} */ a) => a.type === 'IfcWall').fixed, true, 'no ends to drag');
  }, 30000);

  test('layer-parts-tool: a floor gets joists, with their direction, and is not marked with walls', async (assert) => {
    await ai();
    const { t } = D.require('ui/base'); const whole = await facts('whole'); const square = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ d) => ({ kind: 'extrusion', profile: { ring: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]] } });
    const floor = { type: 'IfcSlab', items: [square(0, 0, 6, 4)], holes: [{ items: [square(2, 1, 1.5, 1)] }], parts: [], layerRows: [{ name: 'Spånskiva', thickness: 0.022 }, { name: 'Mineralull', thickness: 0.22 }, { name: 'Gips', thickness: 0.013 }] };
    const x = toolOf({ 5: floor }); await x.ready();
    assert.ok(x.at('direction') && !x.at('plates')); assert.equal(x.at('spacing').textContent, t('model.edit.layerparts.spacing.slab'));
    const rules = x.tool.state.layerparts.rules; assert.deepEqual(rules.map((/** @type {any} */ r) => r.as), ['sheet', 'frame', 'sheet']); x.press('go'); assert.equal(x.s.error, t('model.edit.layerparts.material.needed.slab'));
    rules[1].material = 'C24'; rules[1].direction = '90'; x.draw(); assert.ok(x.at('count').textContent.includes('22'), x.at('count').textContent); x.press('go');
    const frame = x.added[0][1].layers[1]; assert.deepEqual([frame.as, frame.direction, frame.top_plates, frame.spacing], ['frame', 90, null, 0.6]);
    // One that falls toward drains: its layers follow the falls, so no joists and no sheets of a width.
    const falls = toolOf({ 5: Object.assign({}, floor, { items: [{ kind: 'brep' }], holes: [] }) }); await falls.ready(); assert.equal(falls.at('bent').textContent, t('model.edit.layerparts.bent')); assert.deepEqual([falls.at('spacing'), falls.at('width')], [null, null]);
    falls.press('go'); assert.deepEqual(falls.added[0][1].layers.map((/** @type {any} */ l) => [l.as, l.width]), [['sheet', null], ['insulation', null], ['sheet', null]]);
    const both = toolOf({ 5: floor, 6: whole }); await both.ready(); assert.ok(both.at('kinds'));
    const back = toolOf({ 5: Object.assign({}, floor, { keptForm: true, parts: [1, 2, 3] }) }); await back.ready(); assert.ok(back.at('built') && back.at('back')); assert.equal(back.tool.step(), 'model.edit.layerparts.step.back.slab');
  }, 30000);

  test('layer-parts-tool: back to layers says how many parts, and loses only when told to', async (assert) => {
    await ai();
    const built = await facts('built'); const whole = await facts('whole'); const x = toolOf({ 5: built }); await x.ready();
    assert.ok(x.at('built').textContent.includes('21')); assert.equal(x.at('go'), null); assert.equal(x.tool.step(), 'model.edit.layerparts.step.back');
    x.press('back'); x.tool.state.layerparts.lose = true; x.press('back');
    assert.deepEqual(x.added, [['parts_to_layers', { ids: [5], lose: null }], ['parts_to_layers', { ids: [5], lose: true }]]); assert.equal(x.tool.state.layerparts.lose, false, 'said once for each time');
    const both = toolOf({ 5: built, 6: whole }); await both.ready(); assert.ok(both.at('mixed') && !both.at('back'));
    const other = toolOf({ 5: whole, 6: Object.assign({}, whole, { layerRows: [{ name: 'Tegel', thickness: 0.12 }] }) }); await other.ready(); assert.ok(other.at('differ'));
    const bare = toolOf({ 5: Object.assign({}, whole, { layerRows: null }) }); await bare.ready(); assert.ok(bare.at('nolayers'));
    const no = toolOf({}); await no.ready(); assert.ok(no.at('pick'));
  }, 30000);

  const volume = (/** @type {any} */ b) => { let v = 0; const p = (/** @type {number} */ i) => [b.pos[b.ix[i] * 3] - b.pos[0], b.pos[b.ix[i] * 3 + 1] - b.pos[1], b.pos[b.ix[i] * 3 + 2] - b.pos[2]]; for (let i = 0; i < b.ix.length; i += 3) { const [a, c, d] = [p(i), p(i + 1), p(i + 2)]; v += a[0] * (c[1] * d[2] - c[2] * d[1]) - a[1] * (c[0] * d[2] - c[2] * d[0]) + a[2] * (c[0] * d[1] - c[1] * d[0]); } return Math.abs(v / 6); };
  const near = (/** @type {any} */ assert, /** @type {number} */ a, /** @type {number} */ b, /** @type {string} */ what) => assert.ok(Math.abs(a - b) < 1e-3, `${what}: ${a} and ${b}`);

  test('layer-parts-tool: a wall built up in parts is drawn, and read as a wall, by its parts and once', async (assert) => {
    await ai(); await D.ensure(['kontrollera']); const ifc = D.require('engines/ifc'); const parts = D.require('data/wall-parts'); const bytes = (/** @type {string} */ x) => new TextEncoder().encode(files()[x]);
    const id = idOf(files().built); const PARTS = ['IFCPLATE', 'IFCMEMBER', 'IFCBEAM', 'IFCCOVERING', 'IFCBUILDINGELEMENTPART'];
    for (const engine of ['web-ifc', 'ifclite']) {
      const [whole] = await ifc.bodies(bytes('whole'), ['IFCWALL'], { engine }); const v = volume(whole);
      const alone = (await ifc.bodies(bytes('built'), ['IFCWALL', ...PARTS], { engine })).filter((/** @type {any} */ b) => b.ix.length > 2);
      assert.deepEqual([alone.length, alone.some((/** @type {any} */ b) => b.id === id)], [21, false], engine + ': the outline and the box that are kept draw nothing');
      near(assert, alone.reduce((/** @type {number} */ n, /** @type {any} */ b) => n + volume(b), 0), v, engine + ': the parts are the wall\'s volume, the window cut out');
      const got = await parts.bodies(ifc, bytes('built'), ['IFCWALL', 'IFCPLATE', 'IFCWINDOW'], { engine }); assert.deepEqual(got.map((/** @type {any} */ b) => b.type).sort(), ['IFCWALL', 'IFCWINDOW'], engine + ': the wall, and no part besides');
      const wall = got.find((/** @type {any} */ b) => b.type === 'IFCWALL'); assert.equal(wall.id, id); near(assert, volume(wall), v, engine);
      const [only] = await parts.bodies(ifc, bytes('built'), ['IFCWALL'], { engine, ids: [id] }); assert.equal(only.id, id);
      const same = await parts.bodies(ifc, bytes('whole'), ['IFCWALL'], { engine }); near(assert, volume(same[0]), v, engine);
    }
    ifc.release();
  }, 60000);

  test('layer-parts-tool: the plan, the quantities, the envelope and the climate have the built up wall once', async (assert) => {
    await ai(); await D.ensure(['kontrollera']); const step = D.require('data/ifc-step'); const datasets = D.require('data/datasets'); const id = idOf(files().built);
    const plan = async (/** @type {string} */ x) => { const p = await step.plan(new TextEncoder().encode(files()[x])); const st = p.storeys.find((/** @type {any} */ y) => (y.axes || []).length); return { axis: st.axes.find((/** @type {any} */ a) => a.type === 'IfcWall'), outline: st.outlines.find((/** @type {any} */ o) => o.type === 'IfcWall') }; };
    const [a, b] = [await plan('whole'), await plan('built')]; assert.deepEqual([b.axis.id, b.axis.pts, !!a.axis.fixed, b.axis.fixed], [id, a.axis.pts, false, true], 'the same line, with no ends to drag');
    const area = (/** @type {any} */ o) => { const r = o.rings[0]; return Math.abs(r.reduce((/** @type {number} */ n, /** @type {number[]} */ p, /** @type {number} */ i) => { const q = r[(i + 1) % r.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2; }; near(assert, area(b.outline), area(a.outline), 'the same outline');
    const got = /** @type {any} */ ({});
    for (const which of ['whole', 'built']) {
      const ds = await D.require('io/import').run(new File([files()[which]], which + '.ifc'), { format: 'model' }, null, which);
      try {
        const eq = D.require('analysis/element-quantities'); const covers = await eq.wholesOf(ds.id, { measure: true }); const file = await eq.fromFile(ds.id); const take = await eq.takeoff(ds.id, { groups: [], category: 'byggdel' }); const at = take.columns.findIndex((/** @type {any} */ c) => c.name === 'volym_m3');
        const climate = D.require('analysis/climate'); const facts = await climate.gather(ds.id); const posts = facts.posts || climate.decide(facts).posts || [];
        got[which] = { side: file.get(idOf(files()[which])).area, volume: take.rows[0][at], counted: covers.has(id), posts: posts.map((/** @type {any} */ p) => [p.material, p.id, p.volume]), env: (await D.require('analysis/energy').envelopeOf(ds.id)).unknown };
      } finally { await datasets.remove(ds.id, { quiet: true }); }
    }
    assert.equal(got.built.side, got.whole.side, 'the wall keeps its area'); assert.equal(got.built.env, got.whole.env, 'and is one wall in the envelope'); assert.ok(got.built.counted, 'it is counted in its parts'); assert.ok(got.whole.volume > 2 && Math.abs(got.built.volume - got.whole.volume) < 2e-3, `the volume once: ${got.built.volume} and ${got.whole.volume}`);
    assert.ok(!got.built.posts.some((/** @type {any} */ p) => p[1] === id), 'and so are its materials');
    const per = (/** @type {any} */ posts) => { const m = new Map(); for (const [name, , v] of posts) m.set(name, (m.get(name) || 0) + (v || 0)); return m; }; const [w, u] = [per(got.whole.posts), per(got.built.posts)]; const said = JSON.stringify([Array.from(w), Array.from(u)]);
    assert.equal(u.size, w.size + 1, 'the same materials, and the studs besides: ' + said); assert.ok(Array.from(w.keys()).every((m) => u.has(m)), said);
    const sum = (/** @type {Map<any, number>} */ m) => Array.from(m.values()).reduce((x, y) => x + y, 0); assert.ok(sum(w) > 2 && Math.abs(sum(u) - sum(w)) < 5e-3, 'their volume once: ' + said);
  }, 90000);
})();
