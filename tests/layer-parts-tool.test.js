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
    const basic = D.require('ui/basic'); const added = /** @type {any[]} */ ([]); const x = /** @type {any} */ ({ added, marked: Object.keys(walls).map(Number), draws: 0, ops: [], asked: [], atHand: false, answer: null }); const s = { tool: 'layerparts', error: '' };
    const input = (/** @type {string} */ label, /** @type {any} */ attrs) => { const el = document.createElement('div'); el.textContent = label; for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v)); return el; };
    x.tool = D.require('ui/bearbeta/layer-parts-tool').create({ s, marked: () => x.marked, typeOf: () => 'IfcWall', shapeOf: async (/** @type {any} */ id) => walls[id], ops: () => [], allOps: () => x.ops, partsOf: async (/** @type {any[]} */ ids, /** @type {any[]} */ layers) => { x.asked.push([ids, layers]); return x.answer; }, partsAtHand: () => x.atHand, add: (/** @type {string} */ name, /** @type {any} */ args) => { added.push([name, args]); return true; },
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

  test('layer-parts-tool: what a change not yet saved took back is built up again as it was, with one press (core 1.175.0, P-3293)', async (assert) => {
    await ai();
    const { t } = D.require('ui/base'); const whole = await facts('whole'); const built = await facts('built'); const x = toolOf({ 5: whole, 6: whole }); await x.ready(); assert.equal(x.at('again'), null, 'nothing was taken back');
    x.ops = [{ tool: 'parts_to_layers', ids: [5] }]; x.draw(); assert.equal(x.at('again'), null, 'one of the two was not');
    x.ops = [{ tool: 'parts_to_layers', ids: [5] }, { tool: 'create_opening', wall_id: 5 }, { tool: 'parts_to_layers', ids: ['6'] }]; x.draw(); assert.equal(x.at('again').getAttribute('label'), t('model.edit.layerparts.again')); assert.ok(x.at('go'), 'and rules of one\'s own may still be given');
    x.press('again'); assert.deepEqual(x.added, [['layers_to_parts', { ids: [5, 6], layers: null }]]);
    x.ops.push({ tool: 'layers_to_parts', ids: [5, 6], layers: null }); x.draw(); assert.equal(x.at('again'), null, 'they are built up since');
    // Before the candidate is drawn the file still has the parts, and walls of different layers can each be as they were.
    const early = toolOf({ 5: built }); early.ops = [{ tool: 'parts_to_layers', ids: [5] }]; await early.ready(); assert.ok(early.at('back') && early.at('again'));
    const other = toolOf({ 5: whole, 6: Object.assign({}, whole, { layerRows: [{ name: 'Tegel', thickness: 0.12 }] }) }); other.ops = [{ tool: 'parts_to_layers', ids: [5, 6] }]; await other.ready(); assert.ok(other.at('differ') && !other.at('go')); other.press('again'); assert.equal(other.added[0][1].layers, null);
  }, 30000);

  test('layer-parts-tool: build up as before is taken, sent and said, and what the core says of it is in words (core 1.175.0 to 1.177.0)', async (assert) => {
    await ai(); const { t, i18n } = D.require('ui/base'); const w = D.require('ai/write-tools'); const cs = w.create('igen'); const { wordsOf, noteOf } = D.require('ai/core-words');
    const ok = w.call(cs, 'layers_to_parts', { ids: [7], layers: null }); assert.ok(ok.ok, ok.error); assert.deepEqual([w.toWheel(cs)[0].tool, w.toWheel(cs)[0].ids, w.toWheel(cs)[0].layers], ['layers_to_parts', [7], null]);
    assert.ok(w.describe(cs.ops[0]).includes(t('ai.change.layers_to_parts.again', { ids: '#7' })) || /igen|again|wieder/.test(w.describe(cs.ops[0])), w.describe(cs.ops[0])); for (const bad of [[], undefined, 'as before']) assert.ok(w.call(cs, 'layers_to_parts', { ids: [7], layers: bad }).error, String(bad));
    const e = "#30 'Tak'"; const untold = (/** @type {string} */ k, /** @type {any} */ p) => t('core.untold.' + k, p); const join = (/** @type {string[]} */ ...list) => list.join('; ');
    for (const [text, key, p] of /** @type {Array<[string, string, any]>} */ ([
      [`layers may be left out only for what parts_to_layers took back earlier in the same change set, which ${e} was not: give a rule per layer`, 'core.err.built.again.none', { element: e }],
      [`the rules ${e} was built up by cannot be told from its parts: the frame in layer 2 is not as the rules lay it; layer 1 is made of parts of different kinds; the 3 parts of layer 4 are not sheets of one width. Give a rule per layer`, 'core.err.built.again.untold', { element: e, untold: join(untold('frame', { layer: '2' }), untold('kinds', { layer: '1' }), untold('sheets', { count: '3', layer: '4' })) }],
      [`the rules ${e} was built up by cannot be told from its parts: the frame in layer 2 is not of one material; layer 3 holds more than a frame and what fills it; no one layer takes up the fall. Give a rule per layer`, 'core.err.built.again.untold', { element: e, untold: join(untold('material', { layer: '2' }), untold('more', { layer: '3' }), untold('taper')) }],
      [`${e} has other layers than when it was built up: give a rule per layer`, 'core.err.built.again.layers', { element: e }],
      [`the geometry kernel makes no solid of a part of slab ${e} as it is cut, so the slab cannot be built up in parts`, 'core.err.built.slab.cut', { slab: e }],
      [`layer 2 of slab ${e} takes up the fall, so it is one body that is thinner toward the drains: leave its width null`, 'core.err.built.taper.width', { layer: '2', slab: e }],
      [`the layers cannot say this of the parts, so it would be lost: the form of #41 'Skiva', which is not cut as the slab is. Give lose true when it may be`, 'core.err.built.lost', { lost: t('core.lost.cut', { element: "#41 'Skiva'" }) }]])) assert.equal(wordsOf(text), t(key, p), text);
    assert.equal(noteOf(`${e} is built up as it was, but layer 2 is too short to tell the spacing of its frame, so 0.6 m is taken; layer 3 is one sheet, so the width of a sheet cannot be told and it is made whole`), t('core.note.built.again', { element: e, untold: join(untold('short', { layer: '2', spacing: i18n.formatNumber(0.6) }), untold('one', { layer: '3' })) }));
    assert.equal(noteOf(`layer 1, 2 of slab ${e} lies wholly in what cuts the slab, so nothing was made of it`), t('core.note.built.away', { layers: '1, 2', slab: e }));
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

  test('layer-parts-tool: a curved wall is as long as its arc, also as IFC2X3 writes it (P-2775)', async (assert) => {
    await ai(); const text = files().whole; const arc = [`#90001=IFCCARTESIANPOINT((1.,1.));`, `#90002=IFCAXIS2PLACEMENT2D(#90001,$);`, `#90003=IFCCIRCLE(#90002,2.);`, `#90004=IFCCARTESIANPOINT((3.,1.));`, `#90005=IFCCARTESIANPOINT((1.,3.));`];
    const trim = (/** @type {string} */ a, /** @type {string} */ b, /** @type {string} */ way) => `#90006=IFCTRIMMEDCURVE(#90003,(${a}),(${b}),.${way}.,.CARTESIAN.);`;
    const ways = { along: [[...arc, trim('#90004', '#90005', 'T')], '#90006', Math.PI], back: [[...arc, trim('#90005', '#90004', 'F')], '#90006', Math.PI], 'the long way': [[...arc, trim('#90004', '#90005', 'F')], '#90006', 3 * Math.PI],
      joined: [[...arc, trim('#90004', '#90005', 'T'), `#90007=IFCCOMPOSITECURVESEGMENT(.CONTINUOUS.,.T.,#90006);`, `#90008=IFCCOMPOSITECURVE((#90007),.F.);`], '#90008', Math.PI], 'by a parameter': [[...arc, trim('IFCPARAMETERVALUE(0.)', 'IFCPARAMETERVALUE(90.)', 'T')], '#90006', undefined] };
    for (const [name, [lines, item, long]] of /** @type {Array<[string, any]>} */ (Object.entries(ways))) {
      const own = text.replace(/(IFCSHAPEREPRESENTATION\(#\d+,'Axis','Curve2D',\()#\d+/, '$1' + item).replace(/ENDSEC;\s*END-ISO/, lines.join('\n') + '\nENDSEC;\nEND-ISO'); assert.ok(own !== text && own.includes('#90006='), name);
      const f = await D.require('data/ifc-step').shape('arc-' + name, () => Promise.resolve(new TextEncoder().encode(own)), idOf(own)); const got = f.axis.long; assert.ok(long === undefined ? got === undefined : Math.abs(got - long) < 1e-5, `${name}: ${got}`);
      if (long) assert.equal(D.require('ui/bearbeta/layer-parts-tool').wallOf(1, f).length, got, name);
    }
  });
  test('layer-parts-tool: a floor gets joists, with their direction, and is not marked with walls', async (assert) => {
    await ai();
    const { t } = D.require('ui/base'); const whole = await facts('whole'); const square = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ d) => ({ kind: 'extrusion', profile: { ring: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]] } });
    const floor = { type: 'IfcSlab', items: [square(0, 0, 6, 4)], holes: [{ items: [square(2, 1, 1.5, 1)] }], parts: [], layerRows: [{ name: 'Spånskiva', thickness: 0.022 }, { name: 'Mineralull', thickness: 0.22 }, { name: 'Gips', thickness: 0.013 }] };
    const x = toolOf({ 5: floor }); await x.ready();
    assert.ok(x.at('direction') && !x.at('plates')); assert.equal(x.at('spacing').textContent, t('model.edit.layerparts.spacing.slab'));
    const rules = x.tool.state.layerparts.rules; assert.deepEqual(rules.map((/** @type {any} */ r) => r.as), ['sheet', 'frame', 'sheet']); x.press('go'); assert.equal(x.s.error, t('model.edit.layerparts.material.needed.slab'));
    rules[1].material = 'C24'; rules[1].direction = '90'; x.draw(); x.press('go');
    const frame = x.added[0][1].layers[1]; assert.deepEqual([frame.as, frame.direction, frame.top_plates, frame.spacing], ['frame', 90, null, 0.6]);
    // One that another element or a plane cuts is laid out by what it was before the cut, as the core does it (P-3313).
    const cut = toolOf({ 5: Object.assign({}, floor, { items: [{ kind: 'boolean', cuts: ['IfcHalfSpaceSolid'], first: floor.items[0] }] }) }); await cut.ready(); assert.ok(cut.at('direction') && cut.at('width')); const own = cut.tool.state.layerparts.rules; own[1].material = 'C24'; own[0].width = '1,2'; cut.draw(); cut.press('go'); assert.deepEqual(cut.added[0][1].layers.map((/** @type {any} */ l) => [l.as, l.width]), [['sheet', 1.2], ['frame', null], ['sheet', null]]);
    // One that falls toward drains: no joists proposed in what follows the fall, and both may be asked for.
    const falls = toolOf({ 5: Object.assign({}, floor, { items: [{ kind: 'brep' }], holes: [] }) }); await falls.ready(); assert.ok(!falls.at('spacing') && falls.at('width'));
    falls.press('go'); assert.deepEqual(falls.added[0][1].layers.map((/** @type {any} */ l) => [l.as, l.width]), [['sheet', null], ['insulation', null], ['sheet', null]]);
    const both = toolOf({ 5: floor, 6: whole }); await both.ready(); assert.ok(both.at('kinds'));
    const back = toolOf({ 5: Object.assign({}, floor, { keptForm: true, parts: [1, 2, 3] }) }); await back.ready(); assert.ok(back.at('built') && back.at('back')); assert.equal(back.tool.step(), 'model.edit.layerparts.step.back.slab');
  }, 30000);

  test('layer-parts-tool: what a slab becomes is counted by the core, and what it refuses is not built (P-3313)', async (assert) => {
    await ai(); const { t } = D.require('ui/base'); const ring = [[0, 0], [6, 0], [6, 4], [0, 4]]; const floor = { type: 'IfcSlab', items: [{ kind: 'extrusion', profile: { ring } }], holes: [], parts: [], layerRows: [{ name: 'Spånskiva', thickness: 0.022 }, { name: 'Mineralull', thickness: 0.22 }, { name: 'Gips', thickness: 0.013 }] };
    const x = toolOf({ 5: floor }); x.answer = { slabs: [{ id: 5, name: 'B', refused: null, parts: 17, made: { sheet: 6, frame: 11 }, notes: [] }] }; await x.ready(); const rules = x.tool.state.layerparts.rules; rules[1].material = 'C24';
    const box = document.createElement('div'); document.body.appendChild(box); const draw = () => { x.draw(); box.replaceChildren(...x.els.filter(Boolean)); }; const at = (/** @type {string} */ key) => /** @type {any} */ (box.querySelector(`[data-model-tools-form="layerparts.${key}"]`));
    const said = (/** @type {string} */ key) => t('model.edit.layerparts.' + key); const until = async (/** @type {() => any} */ f) => { for (let i = 0; i < 300 && !f(); i++) await wait(10); };
    try {
      // Python does not run: nothing is asked until the person asks.
      draw(); await wait(600); assert.deepEqual([x.asked.length, !!at('countnow'), !!at('count')], [0, true, false]); at('countnow').click(); assert.equal(at('count').textContent, said('counting')); await until(() => at('count').textContent !== said('counting'));
      const exact = t('model.edit.layerparts.count.slab', { n: '17', walls: '1', kinds: ['sheet', 'frame'].map((k) => t('model.edit.layerparts.count.' + k, { n: k === 'frame' ? '11' : '6' })).join(', ') }); assert.equal(at('count').textContent, exact); assert.ok(!/Ungefär|About|Etwa/.test(exact)); assert.deepEqual([x.asked.length, x.asked[0][0]], [1, [5]]);
      draw(); assert.deepEqual([at('count').textContent, x.asked.length], [exact, 1], 'the same rules are not counted again');
      x.press('go'); assert.deepEqual([x.added.length, D.require('data/layer-parts').remembered([{ tool: 'layers_to_parts', ...x.added[0][1] }])], [1, 17], 'the list of changes tells the exact number');
      // Python runs: what is typed is counted by itself, once for the last of it.
      x.atHand = true; const width = at('width'); for (const v of ['1', '1,2']) { width.value = v; width.dispatchEvent(new Event('input')); } assert.equal(at('count').textContent, said('counting')); await until(() => x.asked.length > 1 && at('count').textContent === exact); assert.deepEqual([x.asked.length, x.asked[1][1][0].width], [2, 1.2]);
      // What the core says no to is told before, in the app's words, and no step is made of it.
      const no = "the geometry kernel makes no solid of a part of slab #5 'B' as it is cut, so the slab cannot be built up in parts"; x.answer = { slabs: [{ id: 5, name: 'B', refused: no, parts: 0, made: {}, notes: [] }] }; rules[0].width = '0,9'; draw(); await until(() => at('count').textContent !== said('counting'));
      const words = D.require('ai/core-words').refusalOf(no); assert.ok(words !== no); assert.equal(at('count').textContent, words); x.press('go'); assert.deepEqual([x.added.length, x.s.error], [1, words]);
      // No count hinders no build, and the list of changes then tells no number.
      x.answer = null; rules[0].width = '0,8'; draw(); await until(() => at('count').textContent !== said('counting')); assert.equal(at('count').textContent, said('count.failed')); x.press('go'); assert.equal(x.added.length, 2); assert.equal(D.require('data/layer-parts').remembered([{ tool: 'layers_to_parts', ...x.added[1][1] }]), null);
    } finally { box.remove(); }
  }, 30000);

  /** A slab of 4 x 4 m and 0.3 m, whose top falls to a drain in its middle; `parallel` lays the underside as far below everywhere. @param {boolean} parallel */
  function drained(parallel) {
    const at = [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0], [0, 0, -0.3], [4, 0, -0.3], [4, 4, -0.3], [0, 4, -0.3], [2, 2, -0.05]].concat(parallel ? [[2, 2, -0.35]] : []); const sides = [0, 1, 2, 3].map((i) => [i, (i + 1) % 4]);
    const faces = sides.map(([a, b]) => [a, b, 8]).concat(sides.map(([a, b]) => [b, a, a + 4, b + 4]), parallel ? sides.map(([a, b]) => [b + 4, a + 4, 9]) : [[7, 6, 5, 4]]); const real = (/** @type {number} */ v) => (Number.isInteger(v) ? v + '.' : String(v));
    const rows = ["#1=IFCPROJECT('0xScRe4drECQ4DMSqUjf01',$,'P',$,$,$,$,(#4),#2);", '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', "#4=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#5,$);", '#5=IFCAXIS2PLACEMENT3D(#6,$,$);', '#6=IFCCARTESIANPOINT((0.,0.,0.));', '#7=IFCLOCALPLACEMENT($,#5);',
      "#10=IFCSLAB('0xScRe4drECQ4DMSqUjf02',$,'Tak',$,$,#7,#11,$,.ROOF.);", '#11=IFCPRODUCTDEFINITIONSHAPE($,$,(#12));', "#12=IFCSHAPEREPRESENTATION(#4,'Body','Brep',(#13));", '#13=IFCFACETEDBREP(#14);', `#14=IFCCLOSEDSHELL((${faces.map((_f, i) => '#' + (200 + 3 * i)).join()}));`,
      "#20=IFCSLABTYPE('0xScRe4drECQ4DMSqUjf03',$,'T',$,$,$,$,$,$,.ROOF.);", "#21=IFCRELDEFINESBYTYPE('0xScRe4drECQ4DMSqUjf04',$,$,$,(#10),#20);", "#22=IFCRELASSOCIATESMATERIAL('0xScRe4drECQ4DMSqUjf05',$,$,$,(#20),#23);", "#23=IFCMATERIALLAYERSET((#24,#25,#26),'T',$);",
      ...[['Betong', 0.05], ['Mineralull', 0.15], ['Betong', 0.1]].flatMap(([name, d], i) => [`#${24 + i}=IFCMATERIALLAYER(#${30 + i},${real(Number(d))},$,$,$,$,$);`, `#${30 + i}=IFCMATERIAL('${name}',$,$);`]),
      ...at.map((p, i) => `#${100 + i}=IFCCARTESIANPOINT((${p.map(real).join()}));`), ...faces.flatMap((f, i) => [`#${200 + 3 * i}=IFCFACE((#${201 + 3 * i}));`, `#${201 + 3 * i}=IFCFACEOUTERBOUND(#${202 + 3 * i},.T.);`, `#${202 + 3 * i}=IFCPOLYLOOP((${f.map((k) => '#' + (100 + k)).join()}));`])];
    const text = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('','',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', ...rows, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
    return D.require('data/ifc-step').shape('layer-parts-drained-' + parallel, () => Promise.resolve(new TextEncoder().encode(text)), 10);
  }

  test('layer-parts-tool: over a level underside one layer takes up the fall, proposed and chosen (P-2954)', async (assert) => {
    await ai(); const { t } = D.require('ui/base'); const level = await drained(false); const parallel = await drained(true);
    assert.deepEqual([level.levelUnder, parallel.levelUnder, level.layerRows.length], [true, false, 3]);
    const x = toolOf({ 5: level }); await x.ready(); assert.ok(x.at('taper'), 'the choice is there'); const tapers = () => x.added[x.added.length - 1][1].layers.map((/** @type {any} */ l) => l.taper || null);
    x.press('go'); assert.deepEqual(tapers(), [null, true, null], 'the insulation unless told else'); const st = x.tool.state.layerparts; st.taper = '3'; x.press('go'); assert.deepEqual(tapers(), [null, null, true]);
    st.rules[2].as = 'none'; x.press('go'); assert.deepEqual([x.added.length, x.s.error], [2, t('model.edit.layerparts.taper.needed')], 'a layer that is no part takes up nothing');
    const even = toolOf({ 5: parallel }); await even.ready(); assert.ok(!even.at('taper')); even.press('go'); assert.ok(even.added[0][1].layers.every((/** @type {any} */ l) => !('taper' in l)));
    const both = toolOf({ 5: level, 6: parallel }); await both.ready(); assert.ok(both.at('falls') && !both.at('go'));
  }, 30000);

  test('layer-parts-tool: a slab of a type with layers may fall over a level underside (core 1.156.0, P-2775)', async (assert) => {
    await ai(); const tools = D.require('ai/write-tools'); const cs = tools.create('fall-med-skikt'); const type = tools.call(cs, 'define_type', { kind: 'slab', name: 'TB1', predefined_type: null, layers: [{ material: 'Mineralull', thickness: 0.2, category: 'glass', role: null }, { material: 'Betong', thickness: 0.15, category: 'concrete', role: null }] }, { by: 'hand' }); assert.ok(type.ok, JSON.stringify(type));
    for (const underside of ['level', 'parallel', null]) {
      const r = tools.call(cs, 'create_slab', { storey: 'Plan 1', outline: [[0, 0], [6, 0], [6, 4], [0, 4]], thickness: null, type: cs.ops[0].ref, name: 'Tak', falls: { drains: [[3, 2]], fall: 2, depth: null, underside } }, { by: 'hand' });
      const op = cs.ops[cs.ops.length - 1]; assert.ok(r.ok, JSON.stringify(r)); assert.deepEqual([op.type, op.falls.underside], [cs.ops[0].ref, underside]);
    }
  });
  test('layer-parts-tool: the rule of the layer that takes up the fall is checked, sent and said, and the core\'s refusals are in words (core 1.156.0)', async (assert) => {
    await ai(); const { t } = D.require('ui/base'); const w = D.require('ai/write-tools'); const cs = w.create('fall'); const { wordsOf, noteOf } = D.require('ai/core-words'); const call = (/** @type {any[]} */ layers) => w.call(cs, 'layers_to_parts', { ids: [7], layers });
    const ok = call([{ layer: 1, as: 'solid', taper: false }, { layer: 2, as: 'insulation', taper: true }]); assert.ok(ok.ok, ok.error); assert.deepEqual(w.toWheel(cs)[0].layers, [{ layer: 1, as: 'solid' }, { layer: 2, as: 'insulation', taper: true }]);
    assert.ok(w.describe(cs.ops[0]).includes(t('ai.change.layers_to_parts.taper'))); for (const bad of [[{ layer: 1, as: 'none', taper: true }, { layer: 2, as: 'solid' }], [{ layer: 1, as: 'solid', taper: true }, { layer: 2, as: 'solid', taper: true }]]) assert.ok(call(bad).error);
    const slab = "#30 'Tak'";
    for (const [text, key, p] of /** @type {Array<[string, string, any]>} */ ([
      [`layer 2: taper goes with a slab that falls toward drains over a level underside, not with wall ${slab}`, 'not', { layer: '2', element: slab }],
      [`layer 2: taper goes with a slab that falls toward drains over a level underside, which slab ${slab} does not`, 'not', { layer: '2', element: slab }],
      [`slab ${slab} falls toward drains and has a level underside, so one of its layers takes up the fall and is thinner toward the drains: give that layer, and only that, taper true`, 'which', { slab }],
      [`layer 1 of slab ${slab} is 0.05 m thick, and its deepest drain lies 0.06 m below its edges, so the layer cannot take up the fall: give taper to a thicker layer, or a gentler fall`, 'thin', { layer: '1', slab, thickness: '0.05', depth: '0.06' }],
      [`the underside of slab ${slab} has other corners than its top, so its layers cannot be drawn between them`, 'corners', { slab }]])) {
      const got = wordsOf(text); const plain = (/** @type {string} */ v) => v.replace(/(\d)[.,](\d)/g, '$1.$2'); assert.equal(plain(got), plain(t('core.err.built.taper.' + key, p)), text);
    }
    assert.equal(noteOf(`slab ${slab} has the layers of its type and falls over a level underside, so they are not of one thickness and it has no layer set usage; layers_to_parts builds it up with taper on the layer that takes up the fall`), t('core.note.falls.uneven', { slab }));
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
