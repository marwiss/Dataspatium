// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** The order of the modelling tools (P-943, ui/bearbeta/tool-order): the groups of Bygg, what each class shows, several marked, and the ways in and out. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['bearbeta', 'ai'], () => ({ order: D.require('ui/bearbeta/tool-order'), tools: D.require('ui/bearbeta/model-tools'), t: D.require('ui/i18n').t }));
  const STOREY = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };

  /** The strip over a view that has no plan, as 3D: what is marked, the steps made and what the view was asked for. */
  function strip(tools, more) {
    const x = { chosen: /** @type {any} */ (null), many: /** @type {any} */ (null), steps: /** @type {any[]} */ ([]), asked: /** @type {string[]} */ ([]), picked: /** @type {any[]} */ ([]), hit: /** @type {any} */ (null) };
    const view = { rayIfc: (a, b) => ({ origin: [a, b, 100], direction: [0, 0, -1] }), pickAt: () => x.hit, cornerNear: () => null, select(ids) { x.picked = ids; }, setSketch() {}, setTool() {}, ...(more && more.view) };
    const bar = tools.create({ handle: () => view, storeys: () => [STOREY], add: (name, args) => { x.steps.push([name, args]); return {}; }, chosen: () => x.chosen, several: () => x.many,
      actions: { plan: (name) => x.asked.push('plan:' + name), batch: () => x.asked.push('batch'), phases: () => x.asked.push('phases'), form: () => x.asked.push('form') }, ...(more && more.options) });
    document.body.appendChild(bar.el);
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    return Object.assign(x, { bar, q, own: () => Array.from(bar.el.querySelectorAll('[data-model-own-tool]')).map((b) => b.getAttribute('data-model-own-tool')),
      rest: () => q('[data-model-own-more]').items(), press: (name) => q(`[data-model-own-tool="${name}"]`).click(), end: () => { bar.destroy(); bar.el.remove(); } });
  }

  test('tool order: Bygg by what one builds, the commonest first, and no tool twice or under two names', async (assert) => {
    const { order, tools, t } = await ready();
    const [build, modify] = tools.MENUS;
    assert.deepEqual(build[1].map(([key]) => key), ['walls', 'slabs', 'rooms', 'stairs', 'finishes', 'frame', 'guides', 'services', 'whole', 'site', 'rebar', 'lines', 'any']);
    assert.deepEqual([build[1][0][1].slice(0, 3), build[1][1][1].slice(0, 2)], [['wall', 'door', 'window'], ['slab', 'roof']], 'the commonest first');
    assert.deepEqual(modify[1].map(([key]) => key), ['transform', 'walls', 'openings', 'info', 'phases', 'delete']);
    const names = tools.MENUS.flatMap(([, list]) => list.flatMap(([, own]) => own));
    assert.equal(new Set(names).size, names.length, 'each tool in one place');
    const x = strip(tools);
    try {
      for (const g of ['build', 'modify']) {
        const items = x.q(`[data-model-tools-group="${g}"]`).items();
        const heads = items.filter((i) => i.separator).map((i) => i.label);
        assert.ok(heads.every((l) => l && !/^model\./.test(l)) && new Set(heads).size === heads.length, 'each group with a name of its own: ' + heads.join(', '));
        assert.equal(x.q(`[data-model-tools-group="${g}"]`).getAttribute('find'), t('model.edit.group.find'), 'with the search field');
      }
      const labels = ['build', 'modify'].flatMap((g) => x.q(`[data-model-tools-group="${g}"]`).items()).filter((i) => !i.separator).map((i) => i.label.toLowerCase());
      assert.deepEqual(labels.filter((l, i) => labels.indexOf(l) !== i), [], 'no name stands for two tools');
    } finally { x.end(); }
    assert.equal(order.menus(['wall', 'phases'])[0][1][0][1][0], 'door', 'what the core lacks is left out');
    assert.ok(!order.menus(['phases'])[1][1].some(([key]) => key === 'phases'), 'and a group left empty goes');
  }, 30000);

  test('tool order: each class shows its most used tools first and the rest under Fler alternativ', async (assert) => {
    const { order, tools } = await ready();
    const known = new Set(tools.TOOLS.concat(tools.ACTIONS, order.WAYS));
    const first = { IfcWall: ['ends', 'split', 'flip', 'extend', 'move', 'copy', 'delete'], IfcDoor: ['reseat', 'turn', 'copy', 'delete'], IfcWindow: ['reseat', 'turn', 'copy', 'delete'], IfcSlab: ['slabhole', 'split', 'move', 'copy', 'delete'],
      IfcRoof: ['dormer', 'slabhole', 'move', 'copy', 'delete'], IfcStair: ['slabhole', 'railing', 'move', 'copy', 'delete'], IfcSpace: ['covering', 'refit', 'separator', 'delete'], IfcColumn: ['move', 'copy', 'array', 'rotate', 'delete'],
      IfcFurniture: ['move', 'copy', 'rotate', 'delete'], IfcOpeningElement: ['reseat', 'copy', 'delete'], IfcGeographicElement: ['ground', 'cutterrain', 'delete'], IfcPipeSegment: ['fitting', 'move', 'copy', 'delete'] };
    for (const [type, want] of Object.entries(first)) {
      const got = order.forOne({ type }, false); const all = got.first.concat(got.rest);
      assert.deepEqual(got.first, want, type);
      assert.ok(new Set(all).size === all.length && all.every((n) => known.has(n)), type + ': every tool known and once: ' + all.join(' '));
      assert.ok(['move', 'copy', 'delete'].every((n) => all.includes(n)), type + ' can be moved, copied and removed');
      assert.equal(order.forOne({ type }, true).first[0], 'shape', type + ': the way in first where its shape can be edited');
    }
    assert.ok(!order.forOne({ type: 'IfcDoor' }, false).rest.includes('rotate'), 'a door is not turned without its wall');
    assert.ok(order.forOne({ type: 'IfcSlab' }, false).rest.includes('refit'), 'the insulation on a slab is fitted to it (P-1404)');
    assert.deepEqual(order.forOne({ type: 'IfcStandardWall' }, false).first, ['move', 'copy', 'rotate', 'delete'], 'another class: what all take');
    assert.deepEqual(order.forOne({ type: 'IfcBuildingStorey' }, false), { first: [], rest: [] });
    // A wall in 3D and in plan has the same tools, but for the handles that only 3D has.
    assert.deepEqual(tools.orderOf({ type: 'IfcWall', form: true }).first.slice(1), tools.orderOf({ type: 'IfcWall' }).first);
    assert.deepEqual(tools.orderOf({ type: 'IfcWall', form: true }).rest, tools.orderOf({ type: 'IfcWall' }).rest);
    // Several.
    for (const [types, want] of /** @type {Array<[string[], string[]]>} */ ([[['IfcWall', 'IfcWallStandardCase'], ['join', 'extend', 'move', 'copy', 'batch', 'delete']], [['IfcDoor', 'IfcWindow'], ['turn', 'move', 'copy', 'batch', 'delete']], [['IfcSpace'], ['covering', 'refit', 'move', 'copy', 'batch', 'delete']], [['IfcWall', 'IfcSlab'], ['move', 'copy', 'batch', 'delete']], [[''], ['move', 'copy', 'batch', 'delete']]])) {
      const got = order.forMany(types); const all = got.first.concat(got.rest);
      assert.deepEqual(got.first, want, types.join(' and '));
      assert.ok(new Set(all).size === all.length && all.every((n) => known.has(n)), types.join() + ': ' + all.join(' '));
    }
  }, 30000);

  test('tool order: a door turned with its button, a room covered, the rest in the menu, and the same tool pressed again goes back', async (assert) => {
    const { tools, t } = await ready();
    const x = strip(tools);
    try {
      x.chosen = { id: 7, type: 'IfcDoor', storey: 'Plan 1', axis: null, outline: null, whole: false }; x.bar.render();
      x.press('turn');
      assert.deepEqual(x.steps, [], 'nothing is turned before the choice is made (G390)');
      const go = x.q('[data-model-tools-form="turn.go"]'); (go.querySelector('button') || go).click();
      assert.deepEqual(x.steps, [['flip_fill', { ids: [7], flip: 'side' }]], 'turned with Vänd');
      assert.deepEqual([x.bar.state.tool, x.q('[data-model-own-tool="turn"]').getAttribute('pressed')], ['turn', 'true'], 'its choices stay, for the hinges');
      assert.ok(x.q('[data-model-tools-finish]'), 'and Klar leads back');
      x.press('turn');
      assert.deepEqual([x.bar.state.tool, x.picked], ['', [7]], 'pressed again: back, the door chosen');
      // Flytta öppning needs the plan: from 3D it opens the storey in plan.
      x.press('reseat');
      assert.deepEqual([x.asked, x.bar.state.tool], [['plan:Plan 1'], 'reseat']);
      x.bar.use('');
      // The rest: a heading that says for what, then tools with their names, icons and explanations.
      const rest = x.rest();
      assert.deepEqual(rest.map((i) => i.id), ['section:own', 'move', 'symbols', 'totype']);
      assert.equal(rest[0].label, t('model.edit.own', { name: 'IfcDoor' }));
      assert.ok(rest.slice(1).every((i) => i.label && i.icon && i.hint));
      rest[1].onSelect();
      assert.deepEqual([x.bar.state.tool, x.bar.state.picked], ['move', 7], 'Flytta with the door taken');
      x.bar.tool.key(/** @type {any} */ ({ key: 'Escape', preventDefault() {} }));
      assert.equal(x.bar.state.tool, '', 'Esc: back');
      x.chosen = { id: 9, type: 'IfcSpace', storey: 'Plan 1', axis: null, outline: null, whole: false }; x.bar.render();
      x.bar.state.covering.kind = 'CLADDING';
      x.press('covering');
      assert.deepEqual([x.bar.state.tool, x.bar.state.covering.kind], ['covering', 'FLOORING'], 'a floor for a room');
      x.bar.use('');
      // A stair: the hole over it, the stair chosen already.
      x.chosen = { id: 12, type: 'IfcStair', storey: 'Plan 1', axis: null, outline: null, whole: false }; x.bar.render();
      x.press('slabhole');
      assert.equal(x.q('[data-model-tools-hint]').textContent, t('model.edit.slabhole.over'), 'Bjälklagshål over the stair asks for the slab');
      x.bar.use('');
      // A wall another program drew: what changes its length is greyed in the menu too.
      x.chosen = { id: 3, type: 'IfcWall', storey: 'Plan 1', axis: [[0, 0], [5, 0]], fixed: true, outline: null, whole: false }; x.bar.render();
      assert.ok(x.rest().filter((i) => ['join', 'merge'].includes(i.id)).every((i) => i.disabled && i.hint === t('model.edit.fixed')));
      assert.ok(!x.rest().find((i) => i.id === 'rotate').disabled);
    } finally { x.end(); }
  }, 30000);

  test('tool order: a tool that needs no place acts at once on what is marked, and Dörr goes in the wall marked wherever one clicks (P-1010)', async (assert) => {
    const { tools, t } = await ready();
    const axes = { 3: [[0, 0], [6, 0]], 4: [[0, 4], [6, 4]] };
    const x = strip(tools, { view: { axisOf: (id) => axes[id] || null } });
    const last = () => x.steps[x.steps.length - 1] || []; const menu = (id) => x.rest().find((i) => i.id === id).onSelect();
    const marked = (id, type) => { x.bar.use(''); x.many = null; x.chosen = { id, type, storey: 'Plan 1', axis: axes[id] || null, outline: null, whole: false }; x.bar.render(); };
    try {
      marked(3, 'IfcWall'); menu('footing');
      assert.deepEqual([x.steps.length, last()[0], last()[1].ids, x.bar.state.tool], [1, 'create_footings', [3], 'footing'], 'Grundsula under it, its sizes still there');
      x.bar.tool.key(/** @type {any} */ ({ key: 'Escape', preventDefault() {} })); assert.deepEqual([x.bar.state.tool, x.picked, x.steps.length], ['', [3], 1], 'Esc: back to the wall');
      menu('framing'); assert.deepEqual([x.steps.length, last()[0], last()[1].id, x.bar.state.tool], [2, 'create_wall_framing', 3, 'framing']);
      marked(9, 'IfcSpace'); x.press('refit'); assert.deepEqual([x.steps.length, last()[0], last()[1].ids], [3, 'update_coverings', [9]]);
      x.bar.use(''); x.chosen = null; x.many = { ids: [9, 10], types: ['IfcSpace'], storey: 'Plan 1' }; x.bar.render(); x.press('refit');
      assert.deepEqual([x.steps.length, last()[0], last()[1].ids], [4, 'update_coverings', [9, 10]], 'several rooms in one step');
      x.bar.use(''); x.many = { ids: [3, 4], types: ['IfcWall'], storey: 'Plan 1' }; x.bar.render(); menu('footing');
      assert.deepEqual([x.steps.length, last()[0], last()[1].ids], [5, 'create_footings', [3, 4]], 'and several walls');
      // The door: beside every wall it goes in the marked one, on another wall in that.
      marked(3, 'IfcWall'); menu('door'); const hint = () => x.q('[data-model-tools-hint]').textContent;
      assert.equal(hint(), t('model.edit.opening.at')); x.bar.tool.click(2, 1.5, {});
      assert.deepEqual([last()[0], last()[1].wall_id, last()[1].fill], ['create_opening', 3, 'door']); assert.ok(last()[1].offset > 1 && last()[1].offset < 2, 'where the click is along it: ' + last()[1].offset);
      x.hit = 4; x.bar.tool.click(2, 4, {}); assert.equal(last()[1].wall_id, 4, 'the wall clicked');
      // With nothing marked it asks for the wall.
      x.hit = null; x.bar.use(''); x.chosen = null; x.bar.render(); x.bar.use('door'); assert.equal(hint(), t('model.edit.opening.pick'));
      const n = x.steps.length; x.bar.tool.click(2, 1.5, {}); assert.deepEqual([x.steps.length, x.bar.state.error], [n, t('model.edit.opening.nowall')]);
    } finally { x.end(); }
  }, 30000);

  test('tool order: several marked are moved, changed and removed together', async (assert) => {
    const { tools, t } = await ready();
    const x = strip(tools);
    try {
      x.many = { ids: [1, 2, 3], types: ['IfcWall'], storey: 'Plan 1' }; x.bar.render();
      assert.deepEqual(x.own(), ['join', 'extend', 'move', 'copy', 'batch', 'delete']);
      assert.equal(x.q('[data-model-tools-own]').getAttribute('aria-label'), t('model.edit.own.many', { n: 3 }));
      x.press('move');
      assert.deepEqual([x.bar.state.tool, x.bar.state.group, x.picked], ['move', [1, 2, 3], [1, 2, 3]], 'all taken');
      x.bar.tool.click(1, 1, {}); x.bar.tool.click(3, 1, {});
      assert.deepEqual([x.steps[0][0], x.steps[0][1].ids, x.steps[0][1].dx], ['transform_elements', [1, 2, 3], 2]);
      assert.deepEqual([x.bar.state.tool, x.picked, x.own().length], ['', [1, 2, 3], 6], 'and still marked');
      x.press('batch');
      assert.deepEqual(x.asked, ['batch'], 'Ändra de markerade opens its panel');
      x.many = { ids: [1, 9], types: ['IfcWall'], storey: null }; x.bar.render(); x.press('batch');
      assert.deepEqual(x.asked, ['batch', 'batch'], 'also over two storeys');
      x.many = { ids: [1, 2, 3], types: ['IfcWall'], storey: 'Plan 1' }; x.bar.render();
      x.press('delete');
      await new Promise((r) => setTimeout(r, 50));
      assert.deepEqual([x.steps.length, x.steps[1][0], x.steps[1][1].ids, x.picked], [2, 'delete_elements', [1, 2, 3], []], 'one step for all, and nothing marked after');
      x.many = null; x.bar.render();
      assert.deepEqual([x.own(), !!x.q('[data-model-tools-group="build"]')], [[], true], 'nothing marked: Bygg first');
    } finally { x.end(); }
    // What holds something asks what becomes of it; cancelled, none goes.
    let answer = /** @type {any} */ (null);
    const y = strip(tools, { options: { contents: (id) => (id === 2 ? Promise.resolve(answer) : null) } });
    try {
      y.many = { ids: [1, 2], types: [''], storey: null }; y.bar.render();
      y.press('delete'); await new Promise((r) => setTimeout(r, 50));
      assert.equal(y.steps.length, 0, 'cancelled: nothing');
      answer = { contents: 'move', container: 'B' };
      y.press('delete'); await new Promise((r) => setTimeout(r, 50));
      assert.deepEqual(y.steps.map((s) => s[1]), [{ ids: [1], confirm: true }, { ids: [2], confirm: true, contents: 'move', container: 'B' }]);
    } finally { y.end(); }
  }, 30000);

  test('tool order: Redigera form is written out, and Klar stands where one is within it, in 3D as in plan', async (assert) => {
    const { tools, t } = await ready();
    const x = strip(tools);
    try {
      x.chosen = { id: 5, type: 'IfcColumn', storey: 'Plan 1', axis: null, outline: null, whole: false, form: true, formOn: false }; x.bar.render();
      const into = x.q('[data-model-way="shape"]');
      assert.ok(into && into === x.q('[data-model-tools-own]').firstElementChild, 'first');
      assert.equal(into.getAttribute('short'), t('model.edit.tool.shape'), 'with its name to show');
      into.click();
      assert.deepEqual(x.asked, ['form']);
      x.chosen.formOn = true; x.bar.render();
      assert.deepEqual([x.own(), !!x.q('[data-model-tools-group="build"]'), !!x.q('[data-model-tools-undo]')], [['shape'], false, true], 'only its own buttons and Ångra');
      const out = x.q('[data-model-way-out="shape"]');
      assert.equal(out.getAttribute('short'), t('model.edit.finish'));
      out.click(); x.q('[data-model-own-tool="shape"]').click();
      assert.deepEqual(x.asked, ['form', 'form', 'form'], 'both lead out');
      assert.equal(x.bar.el.querySelectorAll('[variant="primary"]').length, 0, 'no primary button in the bar');
    } finally { x.end(); }
  }, 30000);

  test('tool order: in the view bar the rest is in Fler alternativ from the start, and a name goes before a tool does', async (assert) => {
    const { order } = await ready();
    const { h } = D.require('ui/base'); const { button } = D.require('ui/basic'); const viewBar = D.require('ui/view-bar');
    const pressed = [];
    const own = order.group({ order: { first: ['shape', 'move', 'copy'], rest: ['array'] }, label: 'Verktyg', mark: 'IfcSlab',
      button: (name) => button({ label: name, icon: 'copy', 'icon-only': true, size: 'sm', variant: 'ghost', 'data-model-own-tool': name, 'data-bar-overflow': '', ...order.wayAttrs(name) }), item: (name) => ({ id: name, label: name, onSelect: () => pressed.push(name) }) });
    const box = h('div', { style: 'position:absolute; left:0; top:0; width:1000px' });
    const bar = viewBar.create({ actions: { select() {} }, state: () => ({ mode: 'select' }), lead: [own], trail: [] });
    box.appendChild(bar); document.body.appendChild(box);
    try {
      bar.fitSides();
      const more = bar.querySelector('[data-view-bar-more]'); const way = bar.querySelector('[data-model-way]');
      assert.ok(bar.querySelector('[data-model-own-more]').hidden && !more.hidden, 'one Fler alternativ, the bar\'s');
      assert.deepEqual(more.items().map((i) => i.id), ['section:own', 'array']);
      more.items()[1].onSelect(); assert.deepEqual(pressed, ['array']);
      assert.ok(!way.hasAttribute('icon-only') && way.textContent.includes(D.require('ui/i18n').t('model.edit.tool.shape')), 'the way in with its name');
      const shown = () => bar.querySelectorAll('[data-model-own-tool]:not([hidden])').length;
      let at = 1000; while (!way.hasAttribute('icon-only') && at > 60) { at -= 10; box.style.width = at + 'px'; bar.fitSides(); }
      assert.equal(shown(), 3, 'the name goes first, every tool still there');
      while (shown() > 1 && at > 60) { at -= 10; box.style.width = at + 'px'; bar.fitSides(); }
      assert.ok(!way.hidden, 'the way in stays longest');
      assert.deepEqual(more.items().filter((i) => !i.separator).map((i) => i.id || i.label).slice(0, 1), ['array'], 'the rest first in the menu, what was folded after');
    } finally { box.remove(); }
    return 'ok';
  }, 30000);
})();
