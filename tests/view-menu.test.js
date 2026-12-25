// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the menu of the 3D view and the plan (P-1833, ui/bearbeta/view-menu): which presses and keys open it and which never do, the
 * tools of what is chosen as the strip has them, Klistra in, and the menu in Rita with the mouse and with a finger.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const items = () => Array.from(document.querySelectorAll('.dm-menu [data-menu-item]')).map((b) => /** @type {any} */ (b));
  const names = () => items().map((b) => b.getAttribute('data-menu-item'));
  const shut = () => { const m = D.require('ui/menu').current(); if (m) m.close(false); };
  /** A pointer's event at a place of the window. @param {any} el @param {string} type @param {number[]} at @param {any} [more] */
  const send = (el, type, at, more = {}) => { const ev = new PointerEvent(type, Object.assign({ bubbles: true, cancelable: true, composed: true, pointerId: 7, isPrimary: true, pointerType: 'mouse', button: 2, buttons: type === 'pointerup' ? 0 : 2, clientX: at[0], clientY: at[1] }, more)); el.dispatchEvent(ev); return ev; };
  const FINGER = { pointerType: 'touch', button: 0 };

  test('view menu: a right click, a finger held still and the menu key open it; a drag, two fingers, a tap, a button and a tool at work do not (P-1833)', async (assert) => {
    await D.ensure(['bearbeta']); const { attach, HOLD } = D.require('ui/bearbeta/view-menu');
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:20px;top:30px;width:200px;height:100px'; el.tabIndex = 0;
    const canvas = document.createElement('canvas'); const button = document.createElement('button'); canvas.appendChild(button); el.appendChild(canvas); canvas.style.cssText = 'position:absolute;inset:0;width:200px;height:100px'; document.body.appendChild(el);
    const opened = /** @type {any[]} */ ([]); let busy = false; const m = attach(el, { surface: () => canvas, busy: () => busy, open: (/** @type {any} */ at) => opened.push(at) });
    try {
      send(canvas, 'pointerdown', [70, 60]); assert.equal(opened.length, 0, 'not before it is lifted, since the button also pans'); send(canvas, 'pointerup', [72, 61]);
      assert.deepEqual([opened.length, opened[0].x, opened[0].y, opened[0].keys, m.took()], [1, 52, 31, false, true]);
      const own = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); canvas.dispatchEvent(own); assert.ok(own.defaultPrevented, 'the browser\'s own menu stays away');
      send(canvas, 'pointerdown', [70, 60]); send(canvas, 'pointermove', [110, 60]); send(canvas, 'pointermove', [70, 60]); send(canvas, 'pointerup', [70, 60]); assert.deepEqual([opened.length, m.took()], [1, false], 'a pan that comes back');
      send(canvas, 'pointerdown', [70, 60], { button: 0 }); await wait(HOLD + 60); send(canvas, 'pointerup', [70, 60], { button: 0 }); assert.equal(opened.length, 1, 'the left button held');
      // A finger.
      send(canvas, 'pointerdown', [70, 60], FINGER); send(canvas, 'pointerup', [70, 60], FINGER); assert.equal(opened.length, 1, 'a tap');
      send(canvas, 'pointerdown', [70, 60], FINGER); send(canvas, 'pointermove', [75, 64], FINGER); await wait(HOLD + 60); assert.equal(opened.length, 1); send(canvas, 'pointerup', [75, 64], FINGER); assert.deepEqual([opened.length, m.took()], [2, true], 'held, though it rolled a little');
      send(canvas, 'pointerdown', [70, 60], FINGER); await wait(HOLD + 60); send(canvas, 'pointermove', [100, 60], FINGER); send(canvas, 'pointerup', [100, 60], FINGER); assert.equal(opened.length, 2, 'held and then drawn: the view turns');
      send(canvas, 'pointerdown', [70, 60], FINGER); send(canvas, 'pointerdown', [120, 60], Object.assign({}, FINGER, { pointerId: 8, isPrimary: false })); await wait(HOLD + 60);
      send(canvas, 'pointerup', [120, 60], Object.assign({}, FINGER, { pointerId: 8, isPrimary: false })); send(canvas, 'pointerup', [70, 60], FINGER); assert.equal(opened.length, 2, 'two fingers');
      send(button, 'pointerdown', [70, 60]); send(button, 'pointerup', [70, 60]); assert.equal(opened.length, 2, 'a button on the drawing');
      busy = true; send(canvas, 'pointerdown', [70, 60]); send(canvas, 'pointerup', [70, 60]); assert.deepEqual([opened.length, m.took()], [2, false], 'a tool at work'); busy = false;
      // The keys.
      const key = (/** @type {any} */ more) => { const ev = new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, more)); el.dispatchEvent(ev); return ev.defaultPrevented; };
      assert.deepEqual([key({ key: 'F10' }), key({ key: 'F10', shiftKey: true }), key({ key: 'ContextMenu' })], [false, true, true]); assert.deepEqual([opened.length, opened[3].x, opened[3].y, opened[3].keys], [4, 100, 50, true], 'in the middle');
      m.off(); send(canvas, 'pointerdown', [70, 60]); send(canvas, 'pointerup', [70, 60]); assert.equal(opened.length, 4, 'gone with the view');
      return 'ok';
    } finally { m.off(); el.remove(); }
  }, 30000);

  test('view menu: the tools of what is chosen are the strip\'s own, and Klistra in puts what Kopiera took last at the point, on the storey worked on (P-1833)', async (assert) => {
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['bearbeta', 'ai'], () => resolve(null))).catch(reject); });
    const tools = D.require('ui/bearbeta/model-tools'); const { t } = D.require('ui/i18n'); const write = D.require('ai/write-tools'); const cs = write.create('meny'); let one = /** @type {any} */ (null); let many = /** @type {any} */ (null);
    const view = { rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, x < 0 ? 1 : -1] }), pickAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }, { name: 'Plan 2', elevation: 3 }], ops: () => cs.ops, chosen: () => one, several: () => many, setMarked() {}, add: (/** @type {string} */ name, /** @type {any} */ args) => write.call(cs, name, args) });
    document.body.appendChild(bar.el);
    try {
      assert.equal(bar.chosenItems(), null); one = { id: 5, type: 'IfcWall', storey: 'Plan 1', axis: [[0, 0], [4, 0]], outline: null };
      bar.render(); const got = bar.chosenItems(); assert.deepEqual(got.first.map((/** @type {any} */ x) => x.id), Array.from(bar.el.querySelectorAll('[data-model-own-tool]')).map((b) => b.getAttribute('data-model-own-tool')));
      assert.deepEqual(got.rest.map((/** @type {any} */ x) => x.id), /** @type {any} */ (bar.el.querySelector('[data-model-own-more]')).items().filter((/** @type {any} */ x) => !x.separator).map((/** @type {any} */ x) => x.id)); assert.equal(got.first.find((/** @type {any} */ x) => x.id === 'delete').danger, true);
      assert.deepEqual([bar.pasteItem(20, 20).disabled, bar.pasteItem(20, 20).hint], [true, t('model.menu.paste.none')]);
      got.first.find((/** @type {any} */ x) => x.id === 'copy').onSelect(); assert.equal(bar.state.tool, 'copy'); bar.tool.click(10, 10, {}); bar.use(''); assert.equal(cs.ops.length, 0);
      const paste = bar.pasteItem(60, 30); assert.ok(!paste.disabled); paste.onSelect(); assert.deepEqual([cs.ops[0].tool, cs.ops[0].ids, cs.ops[0].dx, cs.ops[0].dy], ['copy_elements', [5], 5, 2]);
      bar.setStorey('Plan 2'); bar.pasteItem(10, 10).onSelect(); assert.deepEqual([cs.ops[1].storeys, cs.ops[1].dx || 0], [['Plan 2'], 0], 'straight up to the storey worked on');
      assert.equal(bar.pasteItem(-10, 10).hint, t('model.menu.paste.where'), 'the sky');
      // Ctrl+C: the element by the point under the pointer, where the view does not say where its middle is; nothing while a tool works.
      bar.setStorey('Plan 1'); assert.equal(bar.copyChosen({ x: 20, y: 0 }), 1); assert.equal(bar.state.tool, '', 'no tool is taken'); bar.pasteItem(50, 40).onSelect(); assert.deepEqual([cs.ops[2].ids, cs.ops[2].dx, cs.ops[2].dy, cs.ops[2].storeys], [[5], 3, 4, undefined]);
      bar.use('wall'); assert.equal(bar.copyChosen({ x: 0, y: 0 }), 0); bar.use('');
      one = null; many = { ids: [5, 6], types: ['IfcWall'], storey: 'Plan 1' }; assert.deepEqual(bar.chosenItems().first.map((/** @type {any} */ x) => x.id), D.require('ui/bearbeta/tool-order').forMany(['IfcWall']).first);
      return 'ok';
    } finally { bar.destroy(); bar.el.remove(); }
  }, 60000);

  test('view menu: a door pasted keeps to its wall wherever the pointer is, and goes to another storey only with the wall (P-1910)', async (assert) => {
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['bearbeta', 'ai'], () => resolve(null))).catch(reject); });
    const tools = D.require('ui/bearbeta/model-tools'); const { t } = D.require('ui/i18n'); const write = D.require('ai/write-tools'); const cs = write.create('dorr'); let one = /** @type {any} */ (null); let many = /** @type {any} */ (null);
    const view = { rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const slant = Math.atan2(3, 4); const plan = { axes: [], outlines: [], voids: [], fills: [{ id: 5, wall: 1, origin: [2, 0], angle: 0 }, { id: 6, wall: 2, origin: [4, 3], angle: slant }, { id: 7, wall: 1, origin: [6, 0], angle: Math.PI }, { id: 8, origin: [9, 9], angle: 0 }] };
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }, { name: 'Plan 2', elevation: 3 }], planOf: (/** @type {string} */ key) => (key === 'Plan 1' ? plan : null), ops: () => cs.ops, chosen: () => one, several: () => many, setMarked() {}, add: (/** @type {string} */ name, /** @type {any} */ args) => write.call(cs, name, args) });
    document.body.appendChild(bar.el);
    const door = (/** @type {number} */ id) => { many = null; one = { id, type: 'IfcDoor', storey: 'Plan 1', axis: null, outline: null }; }; const last = () => { const o = cs.ops[cs.ops.length - 1]; return [o.ids, o.dx, o.dy]; };
    try {
      door(5); assert.equal(bar.copyChosen({ x: 20, y: 0 }), 1); bar.pasteItem(55, 9).onSelect(); assert.deepEqual(last(), [[5], 3.5, 0]);
      bar.setStorey('Plan 2'); assert.deepEqual([bar.pasteItem(55, 0).disabled, bar.pasteItem(55, 0).hint], [true, t('model.menu.paste.fill.storey')]); bar.setStorey('Plan 1');
      door(6); bar.copyChosen({ x: 40, y: 30 }); bar.pasteItem(80, 60).onSelect(); assert.deepEqual(last(), [[6], 4, 3]); bar.pasteItem(80, 30).onSelect(); assert.deepEqual(last(), [[6], 2.56, 1.92]);
      door(8); bar.copyChosen({ x: 90, y: 90 }); bar.pasteItem(100, 110).onSelect(); assert.deepEqual(last(), [[8], 1, 2], 'one that stands in no opening goes freely');
      one = null; many = { ids: [5, 7], types: ['IfcDoor'], storey: 'Plan 1' }; bar.copyChosen({ x: 0, y: 0 }); bar.pasteItem(10, 5).onSelect(); assert.deepEqual(last(), [[5, 7], 1, 0], 'two in the same line, one turned about');
      many = { ids: [5, 6], types: ['IfcDoor'], storey: 'Plan 1' }; bar.copyChosen({ x: 0, y: 0 }); assert.equal(bar.pasteItem(10, 5).hint, t('model.menu.paste.fill.walls'));
      return 'ok';
    } finally { bar.destroy(); bar.el.remove(); }
  }, 60000);

  test('view menu: Flytta and Kopiera take a door along its wall wherever the pointer is, one that is a step only too, by point, typed length and exact measures (P-2014)', async (assert) => {
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['bearbeta', 'ai'], () => resolve(null))).catch(reject); });
    const tools = D.require('ui/bearbeta/model-tools'); const { t } = D.require('ui/i18n'); const write = D.require('ai/write-tools'); const cs = write.create('dorr'); const slant = Math.atan2(3, 4); let pick = /** @type {any} */ (null);
    const view = { rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => (typeof pick === 'number' ? pick : null), draftAt: (/** @type {number} */ _x, /** @type {number} */ _y, /** @type {boolean} */ holes) => (holes && typeof pick === 'string' ? { ref: pick, pts: null } : null), snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const plan = { axes: [], outlines: [], voids: [], fills: [{ id: 5, wall: 1, origin: [2, 0], angle: 0 }, { id: 6, wall: 2, origin: [4, 3], angle: slant }, { id: 8, origin: [9, 9], angle: 0 }] };
    const add = (/** @type {string} */ name, /** @type {any} */ args) => write.call(cs, name, args);
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }, { name: 'Plan 2', elevation: 3 }], planOf: (/** @type {string} */ key) => (key === 'Plan 1' ? plan : null), ops: () => cs.ops, chosen: () => null, several: () => null, setMarked() {}, add });
    document.body.appendChild(bar.el);
    const last = () => { const o = cs.ops[cs.ops.length - 1]; return [o.tool, o.ids, o.dx, o.dy]; }; const near = (/** @type {any[]} */ want) => { const got = last(); assert.deepEqual(got.slice(0, 2), want.slice(0, 2)); assert.ok(Math.abs(got[2] - want[2]) < 1e-5 && Math.abs(got[3] - want[3]) < 1e-5, `wanted ${want}, got ${got}`); };
    const start = (/** @type {string} */ tool, /** @type {any} */ id, /** @type {number} */ x, /** @type {number} */ y) => { bar.use(''); pick = id; bar.use(tool); bar.tool.click(x, y, {}); assert.equal(bar.state.picked, id); bar.tool.click(x, y, {}); };
    const key = (/** @type {string} */ k) => bar.tool.key(/** @type {any} */ ({ key: k, preventDefault() {}, stopImmediatePropagation() {} }));
    try {
      // Upprepa: the step between the copies lies along the wall too (P-2036), and one on no wall goes freely.
      start('array', 6, 40, 30); bar.tool.click(61, 52, {}); near(['array_elements', [6], 2.4, 1.8]); start('array', 8, 90, 90); bar.tool.click(100, 110, {}); near(['array_elements', [8], 1, 2]);
      for (const tool of ['move', 'copy']) {
        const step = tool === 'move' ? 'transform_elements' : 'copy_elements';
        start(tool, 5, 20, 0); bar.tool.move(55, 9, {}); assert.deepEqual(bar.state.hover, [5.5, 0], 'the line shown lies along the wall'); bar.tool.click(55, 9, {}); near([step, [5], 3.5, 0]);
        start(tool, 6, 40, 30); bar.tool.click(80, 30, {}); near([step, [6], 2.56, 1.92]);
        // Straight across, nothing is left of the move.
        const n = cs.ops.length; start(tool, 5, 20, 0); bar.tool.click(20, 30, {}); assert.deepEqual([cs.ops.length, bar.state.error], [n, t('model.edit.same')]);
        // A length typed is measured along the wall, the way the pointer points.
        start(tool, 6, 40, 30); bar.tool.move(10, 30, {}); key('2'); key('Enter'); near([step, [6], -1.6, -1.2]);
        start(tool, 8, 90, 90); bar.tool.click(100, 110, {}); near([step, [8], 1, 2]);
      }
      const made = (/** @type {any} */ args) => { const out = add('create_opening', Object.assign({ width: 0.9, height: 2.1, sill: 0, fill: 'door' }, args)); assert.ok(!out.error, String(out.error)); return cs.ops[cs.ops.length - 1].ref; };
      const inFile = made({ wall_id: 2, offset: 1 }); add('create_wall', { storey: 'Plan 1', start: [0, 0], end: [0, 8], height: 2.6, thickness: 0.2 }); const wall = cs.ops[cs.ops.length - 1].ref; const inDraft = made({ wall_id: wall, offset: 1 });
      start('move', inDraft, 0, 15); bar.tool.click(20, 45, {}); near(['transform_elements', [inDraft], 0, 3]);
      start('copy', inDraft, 0, 15); bar.tool.click(20, 45, {}); near(['copy_elements', [inDraft], 0, 3]); const copy = cs.ops[cs.ops.length - 1].refs[0];
      start('move', copy, 0, 45); bar.tool.click(10, 55, {}); near(['transform_elements', [copy], 0, 1]);
      start('copy', 5, 20, 0); bar.state.copyStoreys = ['Plan 2']; const n = cs.ops.length; bar.tool.click(50, 0, {}); assert.deepEqual([cs.ops.length, bar.state.error], [n, t('model.menu.paste.fill.storey')]);
      return 'ok ' + inFile;
    } finally { bar.destroy(); bar.el.remove(); }
  }, 60000);

  test('view menu: doors moved, copied, repeated and pasted, by point and by exact measures, in a straight and a slanting wall, and a wall copied to another storey, are drawn there and stand there in the file (P-2036, P-2037, P-2038)', async (assert) => {
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['bearbeta', 'ai'], () => resolve(null))).catch(reject); });
    const { t } = D.require('ui/i18n'); const write = D.require('ai/write-tools'); const cs = write.create('dorr'); const ifcStep = D.require('data/ifc-step'); let pick = /** @type {any} */ (null); let one = /** @type {any} */ (null); let id = '';
    const f = D.require('tests/fixtures/small-ifc').start({ name: 'dorrar.ifc', storeys: ['Plan 1', 'Plan 2'] });
    const slanting = f.add(`IFCLOCALPLACEMENT($,#${f.add(`IFCAXIS2PLACEMENT3D(#${f.add('IFCCARTESIANPOINT((4.,6.,0.))')},#${f.add('IFCDIRECTION((0.,0.,1.))')},#${f.add('IFCDIRECTION((0.8,0.6,0.))')})`)})`); const straight = f.place(4);
    const wallOf = (/** @type {number} */ at, /** @type {number} */ l) => f.add(`IFCWALL('${f.G()}',$,'V',$,$,#${at},#${f.box(l, 0.3, 2.6, true)},$,$)`); const [a, b] = [wallOf(straight, 8), wallOf(slanting, 10)];
    const doorIn = (/** @type {number} */ wall, /** @type {number} */ on, /** @type {number} */ x) => {
      const at = f.place(x, 0, 0, on); const hole = f.add(`IFCOPENINGELEMENT('${f.G()}',$,'H',$,$,#${at},#${f.box(0.9, 0.5, 2.1)},$,.OPENING.)`); f.add(`IFCRELVOIDSELEMENT('${f.G()}',$,$,$,#${wall},#${hole})`);
      const it = f.add(`IFCDOOR('${f.G()}',$,'D',$,$,#${f.place(0, 0, 0, at)},#${f.box(0.9, 0.05, 2.1)},$,2.1,0.9,.DOOR.,.SINGLE_SWING_LEFT.,$)`); f.add(`IFCRELFILLSELEMENT('${f.G()}',$,$,$,#${hole},#${it})`); return it;
    };
    const inA = doorIn(a, straight, -2.5); const inB = doorIn(b, slanting, -3); f.contain(f.storeys[0], [a, b, inA, inB]);
    const plan = await ifcStep.plan(new TextEncoder().encode(f.text())); const storeyOf = (/** @type {any} */ from, /** @type {string} */ name) => from.storeys.find((/** @type {any} */ x) => x.name === name);
    const view = { rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => pick, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => plan.storeys.map((/** @type {any} */ x) => ({ name: x.name, elevation: x.elevation })), planOf: (/** @type {string} */ key) => storeyOf(plan, key), ops: () => cs.ops, chosen: () => one, several: () => null, setMarked() {}, add: (/** @type {string} */ name, /** @type {any} */ args) => write.call(cs, name, args) });
    document.body.appendChild(bar.el);
    const start = (/** @type {string} */ tool, /** @type {number} */ what, /** @type {number[]|null} */ base) => { bar.use(''); pick = what; bar.use(tool); bar.tool.click(20, 20, {}); assert.equal(bar.state.picked, what); if (base) bar.tool.click(base[0], base[1], {}); };
    const press = (/** @type {string} */ sel) => { const e = /** @type {any} */ (bar.find(sel)); assert.ok(e, sel); (e.querySelector('button') || e).click(); };
    const exact = (/** @type {Record<string, string>} */ values, /** @type {string} */ go) => { bar.state.exact = true; bar.render(); for (const [k, v] of Object.entries(values)) { const e = /** @type {any} */ (bar.find(`[data-model-tools-exact-field="${k}"]`)); assert.ok(e, k); e.value = v; e.dispatchEvent(new Event('input')); } press(`[data-model-tools-exact-${go}]`); bar.state.exact = false; };
    const made = (/** @type {number} */ n, /** @type {string} */ what) => assert.equal(cs.ops.length, n, `${what}: ${bar.state.error}`);
    try {
      start('move', inA, [15, 0]); bar.tool.click(25, 7, {}); made(1, 'moved'); start('copy', inA, [25, 0]); bar.tool.click(55, 7, {}); made(2, 'copied');
      // In the slanting wall, from 2 m along it: 2 m by length and angle, a row of three 3 m apart, one pasted 4.5 m on, and the door itself back to 1 m by X and Y beside the wall.
      start('copy', inB, [16, 42]); exact({ length: '2', angle: '90' }, 'polar'); made(3, 'by length and angle');
      start('array', inB, [16, 42]); Object.assign(bar.state.array, { by: 'step', count: 3 }); bar.tool.click(37, 64, {}); made(4, 'repeated');
      bar.use(''); one = { id: inB, type: 'IfcDoor', storey: 'Plan 1', axis: null, outline: null }; assert.equal(bar.copyChosen({ x: 16, y: 42 }), 1); bar.pasteItem(52, 69).onSelect(); one = null; made(5, 'pasted');
      start('move', inB, [16, 42]); exact({ x: '0,5', y: '4' }, 'point'); made(6, 'by X and Y');
      // The button for other storeys: never a door alone, but the wall with its doors.
      start('copy', inA, null); bar.state.copyStoreys = ['Plan 2']; bar.render(); press('[data-model-tools-copy-storeys-do]'); made(6, 'a door alone'); assert.equal(bar.state.error, t('model.menu.paste.fill.storey'));
      start('copy', a, null); bar.state.copyStoreys = ['Plan 2']; bar.render(); press('[data-model-tools-copy-storeys-do]'); made(7, 'the wall');
      const wallsOn = (/** @type {string} */ name) => D.require('data/wall-follow').wallsOf(storeyOf(plan, name), cs.ops, (/** @type {any} */ op) => op.here || op.storey === name, plan.storeys); const walls = wallsOn('Plan 1'); const marks = D.require('viz/plan-marks');
      const at = (/** @type {number} */ s) => [0.8 * s, 3 + 0.6 * s]; const close = (/** @type {number[][]} */ got, /** @type {number[][]} */ want, /** @type {string} */ what) => assert.ok(got.length === want.length && want.every((w) => got.some((g) => Math.hypot(g[0] - w[0], g[1] - w[1]) < 0.002)), `${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
      const drawn = walls.flatMap((/** @type {any} */ w) => w.opens.map((/** @type {any} */ o) => marks.openingOf(o, w, []))); assert.ok(drawn.every((/** @type {any} */ x) => x.fill === 'door' && x.lines.length && /^new-/.test(x.ref)), 'each with its leaf');
      close(drawn.map((/** @type {any} */ x) => [(x.hole[0][0] + x.hole[2][0]) / 2, (x.hole[0][1] + x.hole[2][1]) / 2]), [[5.5, 0], at(4), at(5), at(8), at(6.5)], 'the copies in the plan before the preview');
      const there = wallsOn('Plan 2'); assert.equal(there.length, 1, 'the wall copied to the other storey is drawn there (P-2063)'); const both = there[0].opens.map((/** @type {any} */ o) => marks.openingOf(o, there[0], [])); assert.ok(both.every((/** @type {any} */ x) => x.fill === 'door' && x.lines.length)); close(both.map((/** @type {any} */ x) => [(x.hole[0][0] + x.hole[2][0]) / 2, 0]), [[2.5, 0], [5.5, 0]], 'with its doors');
      const python = new URLSearchParams(location.search).get('python') === '1' || !!(await D.require('engines/python/catalog').cachedRuntime()); if (!python) return 'ok; the file skipped: Python components not cached (open the page with ?python=1)';
      const ds = await D.require('io/import').run(f.file(), { format: 'model' }, null, 'Dörrar'); id = ds.id; const got = await D.require('data/ifc-ops').previewChangeset(id, write.toModel(cs));
      const after = await ifcStep.plan(got.bytes); const doors = (/** @type {string} */ name) => storeyOf(after, name).fills.filter((/** @type {any} */ x) => x.type === 'IfcDoor').map((/** @type {any} */ x) => [x.origin[0] + (x.width / 2) * Math.cos(x.angle), x.origin[1] + (x.width / 2) * Math.sin(x.angle)]); // origin is where the width begins (P-2561)
      close(doors('Plan 1'), [[2.5, 0], [5.5, 0], at(1), at(4), at(5), at(8), at(6.5)], 'the doors in the file'); close(doors('Plan 2'), [[2.5, 0], [5.5, 0]], 'on the other storey');
      return 'ok; in the file';
    } finally { bar.destroy(); bar.el.remove(); if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 600000);

  test('view menu: in Rita the menu chooses what it is opened on and keeps what is marked, in 3D and in plan, with the mouse and a finger, and Visa alla empties the filter (P-1833)', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root); const made = /** @type {string[]} */ ([]);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await D.ensure(['bearbeta']); const { waitFor } = D.require('tests/pointer').hands(root, assert); const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel));
      const f = D.require('tests/fixtures/small-ifc').start({ name: 'meny.ifc' }); const wall = (/** @type {number} */ x) => f.add(`IFCWALL('${f.G()}',$,'V',$,$,#${f.place(x)},#${f.box(4, 0.3, 2.6)},$,$)`); const [a, b] = [wall(0), wall(8)]; f.contain(f.storeys[0], [a, b]);
      const ds = await D.require('io/import').run(f.file(), { format: 'model' }, null, 'Meny'); made.push(ds.id); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id }); shell.activate('rita');
      const box = () => q('.dm-model-host:not(.dm-model-plan)'); const hd = await waitFor(() => box() && box()._dmModel && box().querySelector('dm-viewcube') && !box().querySelector('.dm-model-still') ? box()._dmModel : null, 60000, 'the model'); hd.setProjection('orthographic'); hd.standardView('top'); await wait(600);
      const canvas = hd.renderer.domElement; canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {};
      /** A place of the window where the drawing has the element, or nothing. @param {any} el @param {(x: number, y: number) => any} at @param {any} id */
      const where = (el, at, id) => { const r = el.getBoundingClientRect(); for (let y = 12; y < r.height - 12; y += 4) for (let x = 12; x < r.width - 12; x += 4) if (String(at(x, y) || '') === String(id || '') && el.contains(document.elementFromPoint(r.left + x, r.top + y))) return [r.left + x, r.top + y]; throw new Error('nowhere: ' + id); };
      const click = async (/** @type {any} */ el, /** @type {number[]} */ at) => { shut(); const to = document.elementFromPoint(at[0], at[1]) || el; send(to, 'pointerdown', at); send(to, 'pointerup', at); await waitFor(() => names().length, 20000, 'the menu'); };
      const in3d = (/** @type {any} */ id) => where(canvas, (x, y) => hd.clickedAt(x, y).id, id);
      await click(canvas, in3d(a)); assert.deepEqual(hd.marked(), [a]); let now = names(); assert.ok(['ends', 'split', 'move', 'copy', 'delete', 'more', 'zoom-marked', 'isolate'].every((n) => now.includes(n)), 'the wall\'s tools: ' + now);
      assert.ok(!/model\.(edit|menu)\.|\{\w+\}/.test(String(document.querySelector('.dm-menu')?.textContent)), 'every text is there');
      items().find((x) => x.getAttribute('data-menu-item') === 'more').click(); assert.ok(names().includes('mirror') && !names().includes('delete'), 'Fler alternativ in the same place: ' + names()); shut();
      // Dölj takes it out of the view, the view says so, and Visa alla brings it back (G757).
      const press = (/** @type {string} */ name) => items().find((x) => x.getAttribute('data-menu-item') === name).click();
      await click(canvas, in3d(b)); press('hide'); await waitFor(() => hd.shownIds().length === 1 && !hd.marked().length, 10000, 'the wall hidden and let go'); assert.equal(q('[data-model-away]').getAttribute('data-model-away'), '1'); await click(canvas, in3d(null)); assert.equal(items()[2].getAttribute('aria-disabled'), null); press('show'); await waitFor(() => hd.shownIds().length === 2 && !q('[data-model-away]'), 10000, 'back again');
      await click(canvas, in3d(b)); press('hide'); await waitFor(() => q('[data-model-away-show]'), 10000, 'the note'); (q('[data-model-away-show] button') || q('[data-model-away-show]')).click(); await waitFor(() => hd.shownIds().length === 2, 10000, 'back by the note'); await wait(300);
      await click(canvas, in3d(b)); items().find((x) => x.getAttribute('data-menu-item') === 'isolate').click(); await waitFor(() => hd.shownIds().length === 1, 10000, 'only the wall');
      await click(canvas, in3d(null)); assert.deepEqual(names(), ['paste', 'all', 'show']); assert.equal(items()[0].getAttribute('aria-disabled'), 'true'); assert.equal(items()[2].getAttribute('aria-disabled'), null);
      items()[2].click(); await waitFor(() => hd.shownIds().length === 2, 10000, 'all shown'); await waitFor(() => { try { return in3d(a) && in3d(b); } catch { return null; } }, 10000, 'both in the picture again, as when Visa bara markerade is let go'); await wait(600); await click(canvas, in3d(null)); assert.equal(items()[2].getAttribute('aria-disabled'), 'true'); items()[1].click(); await waitFor(() => hd.marked().length === 2, 10000, 'both marked');
      await click(canvas, in3d(a)); assert.equal(hd.marked().length, 2, 'what is marked stays'); assert.ok(names().includes('batch')); items().find((x) => x.getAttribute('data-menu-item') === 'move').click(); await wait(100);
      send(canvas, 'pointerdown', in3d(a)); send(canvas, 'pointerup', in3d(a)); await wait(300); assert.equal(names().length, 0, 'not while a tool works');
      canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(100);
      // A click with the left button beside everything lets both go.
      const beside = in3d(null); send(canvas, 'pointerdown', beside, { button: 0, buttons: 1 }); send(canvas, 'pointerup', beside, { button: 0 }); await waitFor(() => hd.marked().length === 0, 10000, 'nothing marked');
      // The storey in plan, with a finger.
      const tab = Array.from(document.querySelectorAll('[data-view-tabs] [role="tab"]')).find((x) => String(x.textContent).trim() === '2D'); /** @type {any} */ (tab).click(); const map = await waitFor(() => q('.dm-model-plan-map') && q('.dm-model-plan-map')._dmStorey, 60000, 'the plan'); await wait(600); const el = q('.dm-model-plan-map');
      const at = where(el, (x, y) => map.pickAt(x, y), b); const to = /** @type {any} */ (document.elementFromPoint(at[0], at[1])); send(to, 'pointerdown', at, FINGER); await wait(D.require('ui/bearbeta/view-menu').HOLD + 80); send(to, 'pointerup', at, FINGER);
      await waitFor(() => names().includes('delete'), 20000, 'the menu of a finger'); assert.ok(names().includes('ends') && !names().includes('isolate'), 'in plan: ' + names());
      if (matchMedia('(max-width: 1099px), (any-pointer: coarse)').matches) assert.ok(items().every((x) => x.getBoundingClientRect().height >= 44), '44 px for a finger'); shut();
      el.focus(); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true })); await waitFor(() => names().includes('delete'), 20000, 'the menu of the keys');
      return 'ok';
    } finally { shut(); for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); root.remove(); history.replaceState(null, '', location.pathname + location.search); }
  }, 240000);

  test('view menu: what is marked in Rita goes before the selection when the 3D view is drawn anew, and the selection shows where nothing is marked (G755)', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root); const made = /** @type {string[]} */ ([]); const selection = D.require('data/selection');
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await D.ensure(['bearbeta']); const { waitFor } = D.require('tests/pointer').hands(root, assert); const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel));
      const f = D.require('tests/fixtures/small-ifc').start({ name: 'urval.ifc' }); const wall = (/** @type {number} */ x) => f.add(`IFCWALL('${f.G()}',$,'V',$,$,#${f.place(x)},#${f.box(4, 0.3, 2.6)},$,$)`); const all = [wall(0), wall(8), wall(16)]; f.contain(f.storeys[0], all);
      const ds = await D.require('io/import').run(f.file(), { format: 'model' }, null, 'Urval'); made.push(ds.id); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset'); shell.store.set({ selectedId: ds.id });
      const box = () => q('.dm-model-host:not(.dm-model-plan)'); const drawn = (/** @type {any} */ not) => waitFor(() => box() && box()._dmModel && box()._dmModel !== not && box().querySelector('dm-viewcube') && !box().querySelector('.dm-model-still') ? box()._dmModel : null, 60000, 'the model');
      const tab = (/** @type {string} */ name) => /** @type {any} */ (Array.from(document.querySelectorAll('[data-view-tabs] [role="tab"]')).find((x) => String(x.textContent).trim() === name)).click();
      shell.activate('rita'); let hd = await drawn(null); await selection.setFromWhere(ds.id, ''); tab('2D'); const map = await waitFor(() => q('.dm-model-plan-map') && q('.dm-model-plan-map')._dmStorey, 60000, 'the plan'); await wait(600);
      const el = q('.dm-model-plan-map'); const r = el.getBoundingClientRect(); let at = /** @type {number[]|null} */ (null); for (let y = 12; y < r.height - 12 && !at; y += 4) for (let x = 12; x < r.width - 12 && !at; x += 4) if (map.pickAt(x, y) === all[1] && el.contains(document.elementFromPoint(r.left + x, r.top + y))) at = [r.left + x, r.top + y];
      assert.ok(at, 'the wall in the plan'); const to = /** @type {any} */ (document.elementFromPoint(at[0], at[1])); send(to, 'pointerdown', at); send(to, 'pointerup', at); await waitFor(() => names().length, 20000, 'the menu, which chooses the wall'); shut();
      shell.activate('kontrollera'); await wait(500); shell.activate('rita'); await wait(500); tab('3D'); hd = await drawn(hd); await waitFor(() => hd.marked().length > 0, 20000, 'what is marked'); await wait(800); assert.deepEqual(hd.marked(), [all[1]], 'the wall marked, not the whole selection');
      return 'ok';
    } finally { shut(); selection.clear(); for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); root.remove(); history.replaceState(null, '', location.pathname + location.search); }
  }, 240000);

  test('view menu: a space kept free is drawn see-through by both engines, a wall and a proposal for a hole are not (G757)', async (assert) => {
    const f = D.require('tests/fixtures/small-ifc').start({ name: 'fritt.ifc' }); const free = (/** @type {number} */ x, /** @type {string} */ kind) => f.add(`IFCVIRTUALELEMENT('${f.G()}',$,'Fritt',$,$,#${f.place(x)},#${f.box(4, 3, 2.6)},$,.${kind}.)`);
    const ids = [f.add(`IFCWALL('${f.G()}',$,'V',$,$,#${f.place(0)},#${f.box(4, 0.3, 2.6)},$,$)`), free(8, 'CLEARANCE'), free(16, 'PROVISIONFORVOID')]; f.contain(f.storeys[0], ids); const bytes = new TextEncoder().encode(f.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))"));
    const engine = D.require('engines/ifc');
    for (const name of ['ifclite', 'web-ifc']) {
      const got = await engine.meshes(bytes.slice(), { engine: name }); const alpha = (/** @type {number} */ id) => { const b = got.batches.find((/** @type {any} */ x) => { for (let i = 0; i < x.ids.length; i += 3) if ((x.ids[i] << 16 | x.ids[i + 1] << 8 | x.ids[i + 2]) === id) return true; return false; }); return b ? b.color[3] : null; };
      const seen = ids.map(alpha); assert.ok(seen[0] > 0.99 && (seen[1] === null ? name === 'web-ifc' : seen[1] < 0.5) && (seen[2] === null ? name === 'web-ifc' : seen[2] > 0.99), `${name}: ${seen}`);
    }
    return 'ok';
  }, 120000);

  test('view menu: Ctrl+C and Ctrl+V and Klistra in put copies in a real model through the change set, never from a field; with Python they are approved and stand in the file (P-1833)', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root); const made = /** @type {string[]} */ ([]);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await D.ensure(['bearbeta', 'ai']); const { waitFor } = D.require('tests/pointer').hands(root, assert); const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel));
      const f = D.require('tests/fixtures/small-ifc').start({ name: 'klistra.ifc' }); const wall = (/** @type {number} */ x) => f.add(`IFCWALL('${f.G()}',$,'V',$,$,#${f.place(x)},#${f.box(4, 0.3, 2.6)},$,$)`); const [a, b] = [wall(0), wall(8)]; f.contain(f.storeys[0], [a, b]);
      const ds = await D.require('io/import').run(f.file(), { format: 'model' }, null, 'Klistra'); made.push(ds.id); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id }); shell.activate('rita'); await waitFor(() => q('.dm-model-host:not(.dm-model-plan)') && q('.dm-model-host:not(.dm-model-plan)')._dmModel, 60000, 'the model');
      const tab = Array.from(document.querySelectorAll('[data-view-tabs] [role="tab"]')).find((x) => String(x.textContent).trim() === '2D'); /** @type {any} */ (tab).click();
      const plan = () => { const el = q('.dm-model-plan-map'); return el && el._dmStorey ? { el, map: el._dmStorey } : null; }; await waitFor(plan, 60000, 'the plan'); await wait(600); const now = /** @type {any} */ (plan()); const { el, map } = now;
      /** A point of the storey, in metres, as a place of the window. @param {number[]} p */
      const spot = (p) => { const at = map.screenOf([p[0], p[1], 0]); const r = el.getBoundingClientRect(); return [Math.round(r.left + at[0]), Math.round(r.top + at[1])]; };
      const steps = () => Array.from(root.querySelectorAll('.dm-right [data-ai-changes] li')).map((x) => String(x.textContent)); const { t } = D.require('ui/i18n');
      const key = (/** @type {string} */ k, /** @type {any} */ to = el) => { const ev = new KeyboardEvent('keydown', { key: k, ctrlKey: true, bubbles: true, cancelable: true }); to.dispatchEvent(ev); return ev.defaultPrevented; };
      const point = (/** @type {number[]} */ at) => send(el, 'pointermove', at, { button: -1, buttons: 0 });
      assert.equal(key('c'), false, 'nothing chosen: the browser\'s own'); assert.equal(steps().length, 0);
      // The second wall chosen by the menu, copied with the keys, and put between the two and below them.
      const onB = spot([8, 0]); const to = /** @type {any} */ (document.elementFromPoint(onB[0], onB[1])); send(to, 'pointerdown', onB); send(to, 'pointerup', onB); await waitFor(() => names().includes('copy'), 20000, 'the menu'); shut();
      const field = document.createElement('input'); el.parentElement.appendChild(field); assert.deepEqual([key('c', field), key('v', field)], [false, false], 'a field keeps its keys'); field.remove();
      const first = spot([4, -1]); point(first); assert.equal(key('c'), true); await wait(200); assert.equal(steps().length, 0, 'copied, and nothing done yet'); assert.equal(key('v'), true); await waitFor(() => steps().length === 1, 20000, 'the step of Ctrl+V');
      const metres = /-?\d+(?:[.,]\d+)?/g; const by = (/** @type {string} */ text, /** @type {number[]} */ want) => { const got = (text.replace(/\u2212/g, '-').match(metres) || []).map((v) => Number(v.replace(',', '.'))); return want.every((w) => got.some((g) => Math.abs(g - w) < 0.06)); };
      assert.ok(by(steps()[0], [-4, -1]), 'by its middle to the pointer: ' + steps()[0]);
      // Klistra in, out of the menu on empty ground.
      const second = spot([4, 1]); const on = /** @type {any} */ (document.elementFromPoint(second[0], second[1])); send(on, 'pointerdown', second); send(on, 'pointerup', second); await waitFor(() => names().includes('paste'), 20000, 'the menu on empty ground');
      const paste = items().find((x) => x.getAttribute('data-menu-item') === 'paste'); assert.equal(paste.getAttribute('aria-disabled'), null); paste.click(); await waitFor(() => steps().length === 2, 20000, 'the step of Klistra in'); assert.ok(by(steps()[1], [-4, 1]), steps()[1]);
      // The core, when Python is there: previewed and approved, the walls stand in the file and in the plan.
      if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'ok; the approval skipped: Python components not cached (open the page with ?python=1)';
      const press = (/** @type {any} */ x) => (x.querySelector('button') || x).click(); press(q('.dm-right [data-ai-preview]'));
      const said = () => { const e = q('.dm-right [data-changes-error], .dm-right [data-ai-error]'); if (e) throw new Error(String(e.textContent)); };
      const go = await waitFor(() => { said(); const x = q('.dm-right [data-ai-approve] button'); return x && !x.disabled && x; }, 300000, 'the preview'); go.click();
      await waitFor(() => { said(); const d = Array.from(document.querySelectorAll('dialog[open]')).pop(); const yes = d && d.querySelector('.dm-dialog-actions dm-button[variant="primary"] button'); if (yes) /** @type {any} */ (yes).click(); return !steps().length; }, 300000, 'the approval');
      const file = await D.require('data/model').original(ds.id); const text = new TextDecoder().decode(file.bytes); assert.equal((text.match(/=\s*IFCWALL\(/g) || []).length, 4, 'two walls more in the file');
      await waitFor(() => { const p = plan(); if (!p) return false; const near = (/** @type {number[]} */ xy) => { const at = p.map.screenOf([xy[0], xy[1], 0]); return at && p.map.pickAt(at[0], at[1]); }; return near([4, -1]) && near([4, 1]); }, 60000, 'the copies in the plan');
      return 'ok; approved';
    } finally { shut(); for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); root.remove(); history.replaceState(null, '', location.pathname + location.search); }
  }, 900000);

  test('view menu: in 3D a door goes along its wall, and a wall with its door and window and a column go together, on their storey and to another; with Python they stand there in the file (P-1910)', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root); const made = /** @type {string[]} */ ([]);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await D.ensure(['bearbeta', 'ai']); const { waitFor } = D.require('tests/pointer').hands(root, assert); const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); const { t } = D.require('ui/i18n');
      const f = D.require('tests/fixtures/small-ifc').start({ name: 'klistra3d.ifc', storeys: ['Plan 1', 'Plan 2'] });
      const stands = f.place(4); const wall = f.add(`IFCWALL('${f.G()}',$,'V',$,$,#${stands},#${f.box(8, 0.3, 2.6, true)},$,$)`);
      const fill = (/** @type {string} */ kind, /** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ high, /** @type {string} */ end) => {
        const at = f.place(x, 0, z, stands); const hole = f.add(`IFCOPENINGELEMENT('${f.G()}',$,'H',$,$,#${at},#${f.box(0.9, 0.5, high)},$,.OPENING.)`); f.add(`IFCRELVOIDSELEMENT('${f.G()}',$,$,$,#${wall},#${hole})`);
        const it = f.add(`${kind}('${f.G()}',$,'F',$,$,#${f.place(0, 0, 0, at)},#${f.box(0.9, 0.05, high)},$,${high.toFixed(1)},0.9,${end})`); f.add(`IFCRELFILLSELEMENT('${f.G()}',$,$,$,#${hole},#${it})`); return it;
      };
      const door = fill('IFCDOOR', -2.5, 0, 2.1, '.DOOR.,.SINGLE_SWING_LEFT.,$'); const window = fill('IFCWINDOW', 2.5, 0.8, 1.2, '.WINDOW.,.SINGLE_PANEL.,$'); const column = f.add(`IFCCOLUMN('${f.G()}',$,'P',$,$,#${f.place(10, 2)},#${f.box(0.3, 0.3, 2.6)},$,$)`);
      f.contain(f.storeys[0], [wall, door, window, column]);
      const ds = await D.require('io/import').run(f.file(), { format: 'model' }, null, 'Klistra 3D'); made.push(ds.id); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id }); shell.activate('rita'); const box = () => q('.dm-model-host:not(.dm-model-plan)');
      const drawn = () => waitFor(() => box() && box()._dmModel && box().querySelector('dm-viewcube') && !box().querySelector('.dm-model-still') ? box()._dmModel : null, 60000, 'the model');
      let hd = /** @type {any} */ (null); let canvas = /** @type {any} */ (null);
      /** The view as it stands now: a preview draws the model in a view of its own, and with Python one comes by itself. */
      const look = async () => { hd = await drawn(); canvas = hd.renderer.domElement; canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {}; hd.setProjection('orthographic'); }; await look();
      const steps = () => Array.from(root.querySelectorAll('.dm-right [data-ai-changes] li')).map((x) => String(x.textContent));
      /** The door chosen by a right click on it from the front, and the view from above. */
      const chooseDoor = async (/** @type {string} */ tool = '') => {
        await look(); hd.standardView('front'); await wait(700); const r = canvas.getBoundingClientRect(); const at = hd.screenOf([1.5, 0, 1]); const p = [r.left + at[0], r.top + at[1]]; assert.equal(Number(hd.clickedAt(at[0], at[1]).id), door, 'the door from the front');
        const to = document.elementFromPoint(p[0], p[1]) || canvas; send(to, 'pointerdown', p); send(to, 'pointerup', p); await waitFor(() => names().includes('copy'), 20000, 'the menu'); const item = (/** @type {string} */ n) => items().find((x) => x.getAttribute('data-menu-item') === n); if (tool) { if (!item(tool)) item('more').click(); item(tool).click(); } shut(); assert.deepEqual(hd.marked().map(Number), [door]); hd.standardView('top'); await wait(700);
      };
      const point = async (/** @type {number[]} */ p) => { const had = hd; await look(); if (hd !== had) { hd.standardView('top'); await wait(700); } const at = hd.screenOf([p[0], p[1], 0]); const r = canvas.getBoundingClientRect(); assert.ok(at[0] > 0 && at[1] > 0 && at[0] < r.width && at[1] < r.height, 'in the picture: ' + p); send(canvas, 'pointermove', [r.left + at[0], r.top + at[1]], { button: -1, buttons: 0 }); };
      const key = (/** @type {string} */ k) => { const ev = new KeyboardEvent('keydown', { key: k, ctrlKey: true, bubbles: true, cancelable: true }); canvas.dispatchEvent(ev); return ev.defaultPrevented; };
      const metres = (/** @type {string} */ text) => { const m = text.replace(/\u2212/g, '-').match(/\((-?\d[^()]*)\)\s*m/); return m ? m[1].split(/[;,]\s+/).map((v) => Number(v.replace(',', '.'))) : []; };
      const near = (/** @type {string} */ text, /** @type {number[]} */ want) => { const got = metres(text); assert.ok(got.length === 3 && want.every((w, i) => Math.abs(got[i] - w) < 0.08), `wanted ${want}, read ${JSON.stringify(got)} of: ${text}`); };
      // The door, with the pointer well beside the wall: it goes 4 m along it.
      await chooseDoor(); await point([1.5, 0]); assert.equal(key('c'), true); await point([5.5, 1]); assert.equal(key('v'), true); await waitFor(() => steps().length === 1, 60000, 'the door\'s step'); near(steps()[0], [4, 0, 0]); assert.equal(metres(steps()[0])[1], 0, 'in the wall\'s own line');
      const storey = async (/** @type {string} */ name) => { (await waitFor(() => { const m = q('[data-model-tools-storey]'); return m && m.items().find((/** @type {any} */ x) => x.id === name); }, 20000, 'the storey ' + name)).onSelect(); await wait(200); };
      /** What is said when a door is to go to another storey alone, with n steps as before. */
      const told = async (/** @type {number} */ n) => { await waitFor(() => document.body.textContent?.includes(t('model.menu.paste.fill.storey')), 10000, 'what is said of the door'); assert.equal(steps().length, n); /* What gave way for want of room stands in the log, and stays there. */ const words = t('model.menu.paste.fill.storey'); const count = (/** @type {string|null|undefined} */ x) => String(x || '').split(words).length - 1; const logged = () => Array.from(document.querySelectorAll('.dm-log')).reduce((n, x) => n + count(x.textContent), 0); await waitFor(() => count(document.body.textContent) === logged(), 30000, 'the words gone again'); };
      // Everything marked with Ctrl+A, the wall with its door and window and the column, by the middle of both: (5.075, 1).
      await look(); key('a'); await waitFor(() => hd.marked().length === 4, 10000, 'all marked'); key('c'); await point([5.075, 4]); key('v'); await waitFor(() => steps().length === 2, 30000, 'the step of both'); near(steps()[1], [0, 3, 0]);
      await storey('Plan 2'); await point([5.075, 1]); key('v'); await waitFor(() => steps().length === 3, 30000, 'the step to the other storey'); assert.ok(steps()[2].includes('Plan 2'), steps()[2]); if (metres(steps()[2]).length) near(steps()[2], [0, 0, 0]);
      const python = new URLSearchParams(location.search).get('python') === '1' || !!(await D.require('engines/python/catalog').cachedRuntime());
      // With Python the three steps are previewed by themselves, and the model is drawn anew: the press comes after that, on the view that stays.
      if (python) { await waitFor(() => /\b18\b/.test(String((q('[data-ai-report]') || {}).textContent)), 300000, 'the preview of the three steps'); await wait(1000); }
      // A door on Plan 1 chosen while Plan 2 is worked on does not go there alone, and that is said.
      await chooseDoor(); key('c'); await wait(300); await point([4, 0]); key('v'); await told(3);
      if (!python) {
        // Flytta from the door's menu, its second point beside the wall: 3 m along it (P-2014).
        await storey('Plan 1'); await chooseDoor('move');
        for (const p of [[1.5, 0], [4.5, 1]]) { const c = hd.screenOf([p[0], p[1], 0]); const r = canvas.getBoundingClientRect(); const at = [r.left + c[0], r.top + c[1]]; send(canvas, 'pointermove', at, { button: -1, buttons: 0 }); send(canvas, 'pointerdown', at, { button: 0, buttons: 1 }); send(canvas, 'pointerup', at, { button: 0 }); await wait(200); }
        await waitFor(() => steps().length === 4, 30000, 'the move\'s step'); { const m = steps()[3].match(/(\d+(?:[.,]\d+)?) m längs väggen/); assert.ok(m && Math.abs(Number(m[1].replace(',', '.')) - 3) < 0.08, 'said as so far along the wall: ' + steps()[3]); }
        // In plan the copy of the file's own door is drawn before any preview, where it was pasted (P-2037).
        /** @type {any} */ (Array.from(document.querySelectorAll('[data-view-tabs] [role="tab"]')).find((x) => String(x.textContent).trim() === '2D')).click(); const map = await waitFor(() => q('.dm-model-plan-map') && q('.dm-model-plan-map')._dmStorey, 60000, 'the plan');
        await waitFor(() => { map.map.renderSync(); const x = map.draftAt(...map.pixelOf([5.5, 0]), true); return x && /^new-/.test(x.ref) && !x.pts; }, 20000, 'the copied door in the plan');
      }
      if (!python) return 'ok; the approval skipped: Python components not cached (open the page with ?python=1)';
      const said = () => { const e = q('.dm-right [data-changes-error], .dm-right [data-ai-error]'); if (e) throw new Error(String(e.textContent)); }; const show = q('.dm-right [data-ai-preview]'); (show.querySelector('button') || show).click();
      const go = await waitFor(() => { said(); const x = q('.dm-right [data-ai-approve] button'); return x && !x.disabled && x; }, 300000, 'the preview'); go.click();
      await waitFor(() => { said(); const d = Array.from(document.querySelectorAll('dialog[open]')).pop(); const yes = d && d.querySelector('.dm-dialog-actions dm-button[variant="primary"] button'); if (yes) /** @type {any} */ (yes).click(); return !steps().length; }, 300000, 'the approval');
      const file = await D.require('data/model').original(ds.id); const text = new TextDecoder().decode(file.bytes); const count = (/** @type {string} */ c) => (text.match(new RegExp(`=\\s*${c}\\(`, 'g')) || []).length;
      // The door is copied first, so each copy of the wall has two doors.
      assert.deepEqual(['IFCWALL', 'IFCCOLUMN', 'IFCDOOR', 'IFCWINDOW', 'IFCOPENINGELEMENT', 'IFCRELFILLSELEMENT'].map(count), [3, 3, 6, 3, 9, 9]);
      const plan = await D.require('data/ifc-step').plan(file.bytes); const of = (/** @type {string} */ name) => plan.storeys.find((/** @type {any} */ x) => x.name === name); const all = JSON.stringify(plan.storeys.map((/** @type {any} */ x) => x.fills.map((/** @type {any} */ y) => [y.type, y.origin])));
      const has = (/** @type {string} */ name, /** @type {number[][]} */ want) => { const got = of(name).fills.filter((/** @type {any} */ x) => x.type === 'IfcDoor').map((/** @type {any} */ x) => [x.origin[0] + (x.width / 2) * Math.cos(x.angle), x.origin[1] + (x.width / 2) * Math.sin(x.angle)]); /* origin is where the width begins (P-2561) */ assert.ok(got.length === want.length && want.every((w) => got.some((/** @type {number[]} */ g) => Math.hypot(g[0] - w[0], g[1] - w[1]) < 0.12)), `${name}: ${all}`); };
      has('Plan 1', [[1.5, 0], [5.5, 0], [1.5, 3], [5.5, 3]]); has('Plan 2', [[1.5, 0], [5.5, 0]]);
      return 'ok; approved';
    } finally { shut(); for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); root.remove(); history.replaceState(null, '', location.pathname + location.search); }
  }, 900000);
})();
