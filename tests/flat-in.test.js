// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lägenhet från annan fil (P-3340): a file's flats read (data/flat-source), the tool with its outline, the refusals in the app's words, what
 * the inspector says of a flat fetched before (ui/bearbeta/flat-origin), the steps a server cannot number, and with Python a person's whole
 * way: two models, the tool from its menu, a press on the plan, approval, undo, and the word that the source has changed; and the command.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(30); } }
  const ready = () => D.ensure(['ai', 'bearbeta', 'step', 'recipes', 'model-new'], () => null);
  const python = async () => new URLSearchParams(location.search).get('python') === '1' || !!(await D.require('engines/python/catalog').cachedRuntime());
  const house = () => D.require('tests/fixtures/flat-house').start;
  /** The house without its zone. */
  const bare = () => house().split('\n').filter((/** @type {string} */ x) => !/=IFCZONE\(|=IFCRELASSIGNSTOGROUP\(/.test(x)).join('\n');
  /** @type {string[]} */ const made = [];
  const load = async (/** @type {string} */ text, /** @type {string} */ name) => { const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds; };
  const clean = async () => { for (const id of made.splice(0)) await D.require('data/datasets').remove(id).catch(() => {}); };

  /** The tool over Plan 2 of the house, seen from above, a pixel a decimetre, with the files given in the workspace. @param {any[]} files */
  async function toolOf(files) {
    const w = D.require('ai/write-tools'); const cs = w.create('flatin'); const seen = { sketch: /** @type {any} */ (null) }; const plan = await D.require('data/ifc-step').plan(new TextEncoder().encode(house()));
    const view = { tool: null, rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch(/** @type {any} */ x) { seen.sketch = x; }, setTool(/** @type {any} */ x) { this.tool = x; } };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 2', elevation: 3 }], types: () => [], ops: () => cs.ops, pending: () => cs.ops, schema: () => 'IFC4X3_ADD2', datasets: () => files, datasetId: () => null, planOf: (/** @type {string} */ key) => plan.storeys.find((/** @type {any} */ x) => x.name === key) || null,
      add: (/** @type {string} */ name, /** @type {any} */ args) => w.call(cs, name, args), take: (/** @type {number} */ n) => { cs.ops.length = Math.max(0, cs.ops.length - n); return true; } });
    document.body.appendChild(bar.el); const q = (/** @type {string} */ sel) => /** @type {any} */ (bar.el.querySelector(sel) || (bar.options && bar.options.querySelector(sel))); const field = (/** @type {string} */ key) => q(`[data-model-tools-build="flatin.${key}"]`);
    bar.use('flatin');
    return { cs, bar, seen, q, field, error: () => (q('[data-model-tools-error]') || { textContent: '' }).textContent, set: (/** @type {string} */ key, /** @type {any} */ value) => { const el = field(key); if (!el) throw new Error('no field ' + key); el.value = String(value); el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); },
      done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('flat in: a file\'s zones and rooms are read once, and a step names them as the core finds them (P-3340)', async (assert) => {
    await ready(); const source = D.require('data/flat-source'); const ds = await load(house(), 'Typlägenheter');
    try {
      const src = await source.prepare(ds.id); assert.equal(await source.prepare(ds.id), src, 'once for each version');
      assert.deepEqual(src.zones.map((/** @type {any} */ z) => [z.name, z.rooms.length]), [['Lgh 1101', 3]]); const rooms = [...src.rooms.values()]; assert.deepEqual(rooms.map((r) => [r.name, r.storey, !!r.ring]), [['1101', 'Plan 1', true], ['1102', 'Plan 1', true], ['1103', 'Plan 1', true]]);
      const whole = source.resolve(ds.id, ['Lgh 1101']); assert.deepEqual([whole.named, whole.rooms.length], [[src.zones[0].guid], 3]); assert.equal(source.resolve(ds.id, [rooms[0].guid, '1102']).rooms.length, 2);
      assert.equal(source.refsOf({ library: ds.id, rooms: [src.zones[0].guid] }), 4, 'the flat and its rooms');
      const { wordsOf } = D.require('ai/core-words'); const { t } = D.require('ui/i18n'); let said = ''; try { source.resolve(ds.id, ['Lgh 9']); } catch (err) { said = /** @type {any} */ (err).message; } assert.ok(said.includes('it has Lgh 1101 ('), 'an AI gets the names there are: ' + said); assert.equal(wordsOf(said), t('core.err.flat.none', { name: 'Lgh 9' }));
    } finally { await clean(); }
    return 'ok';
  }, 60000);

  test('flat in: the zone is chosen, its outline stands where it lies in its file and then at the pointer, a press lays it in one step, and a later step has the right number (P-3340)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const ds = await load(house(), 'Typlägenheter'); const x = await toolOf([ds]);
    try {
      await waitFor(() => x.field('zone'), 20000, 'the flats of the file'); assert.ok(/Lgh 1101 \(3 /.test(x.field('zone').options[0].label), x.field('zone').options[0].label);
      const box = () => { const pts = (x.seen.sketch && x.seen.sketch.lines || []).flat(); const r = (/** @type {number} */ v) => Math.round(v * 10) / 10 + 0; return pts.length ? [0, 1].flatMap((k) => [r(Math.min(...pts.map((/** @type {number[]} */ p) => p[k]))), r(Math.max(...pts.map((/** @type {number[]} */ p) => p[k])))]) : null; };
      x.bar.draw && x.bar.draw(); const home = await waitFor(box, 5000, 'the outline'); assert.ok(home[0] >= 0 && home[1] <= 8.1 && home[2] >= 0, 'in the west half, as in the file: ' + home.join());
      x.bar.tool.move(200, 100); await wait(60); const there = box(); assert.deepEqual([there[0], there[2]], [20, 10], 'its corner at the pointer: ' + there.join());
      x.set('rotation', '90'); x.bar.tool.move(200, 100); await wait(60); const turned = box(); assert.deepEqual([turned[1], turned[2]], [20, 10], 'turned a quarter to the left: ' + turned.join());
      assert.ok(!/flatin\.|flat\.|model\.edit\.|\{\w+\}|undefined/.test(x.bar.el.textContent), 'every text is there: ' + x.bar.el.textContent.slice(0, 500));
      for (const el of x.bar.el.querySelectorAll('[data-model-tools-build^="flatin."]')) assert.ok(!/^DM-/.test(el.tagName) || el.getAttribute('title') || el.getAttribute('data-tip') || el.querySelector('[data-tip]'), el.getAttribute('data-model-tools-build') + ' has a tip');
      x.bar.tool.click(200, 100, {}); assert.equal(x.error(), ''); const [op] = x.cs.ops; assert.deepEqual([x.cs.ops.length, op.tool, op.library, op.at, op.anchor, op.rotation, op.storey, op.refs], [1, 'append_flat', ds.id, [20, 10], null, 90, 'Plan 2', ['new-1', 'new-2', 'new-3', 'new-4']]);
      const w = D.require('ai/write-tools'); assert.ok(w.describe(op).includes(t('ai.change.append_flat', { ref: 'new-1', flat: 'Lgh 1101', n: 3, library: 'Typlägenheter', storey: 'Plan 2' })), w.describe(op));
      const parts = w.describeParts(op, undefined, (/** @type {any} */ id) => (id === op.rooms[0] ? { text: 'Lgh 1101 (zon)' } : null)).map((/** @type {any} */ p) => p.text || p).join(''); assert.ok(!parts.includes('{') && parts.includes(t('ai.change.append_flat', { ref: '', flat: 'Lgh 1101 (zon)', n: 3, library: 'Typlägenheter', storey: 'Plan 2' }).trim()), 'and in the list of steps: ' + parts);
      const drawn = D.require('viz/ol-storey').draftOf(op); assert.deepEqual([drawn.filter((/** @type {any} */ d) => d.outline).length, drawn.filter((/** @type {any} */ d) => d.point).map((/** @type {any} */ d) => d.label)], [3, ['1101', '1102', '1103']], 'and stands in the plan until it is approved');
      assert.deepEqual(w.toModel(x.cs)[0].planned_refs, 4, 'the core is told how many numbers the steps after it count with');
      x.field('same').click(); await wait(0); const button = x.field('same').querySelector('button'); if (x.cs.ops.length < 2 && button) button.click(); assert.deepEqual([x.cs.ops.length, x.cs.ops[1].at], [2, null], 'at the place it has in its file');
      // A step that names a room of the flat, or what comes after it, has a number only the server knows.
      const wall = w.call(x.cs, 'create_wall', { storey: 'Plan 2', start: [0, 0], end: [3, 0], thickness: 0.1, height: 2.5, type: null, name: 'Ny' }); assert.equal(wall.ref, 'new-9'); w.call(x.cs, 'create_opening', { wall_id: 'new-9', offset: 1, width: 0.9, height: 2.1, sill: 0, fill: 'door', name: 'D' });
      const needs = D.require('ai/op-needs'); assert.deepEqual([needs.afterFlat(x.cs.ops, w.throughRefs), needs.afterFlat(x.cs.ops.slice(0, 3), w.throughRefs)], [[3], []]);
      x.cs.ops.length = 2; x.bar.undo(); assert.equal(x.cs.ops.length, 1); x.bar.undo(); assert.equal(x.cs.ops.length, 0, 'Ångra takes the whole flat');
    } finally { x.done(); await clean(); }
    return 'ok';
  }, 60000);

  test('flat in: a file without zones offers its rooms, and no other file, and nothing chosen, are said (P-3340)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const ds = await load(bare(), 'Utan zoner'); let x = await toolOf([ds]);
    try {
      const rooms = await waitFor(() => { const list = Array.from(x.bar.el.querySelectorAll('[data-flatin-room]')); return list.length && list; }, 20000, 'the rooms'); assert.equal(rooms.length, 3);
      x.bar.tool.click(0, 0, {}); assert.equal(x.error(), t('flatin.err.choose')); assert.equal(x.cs.ops.length, 0);
      for (const i of [0, 1]) { const el = /** @type {any} */ (x.bar.el.querySelectorAll('[data-flatin-room]')[i]); el.checked = true; el.dispatchEvent(new Event('change')); }
      x.bar.tool.click(0, 0, {}); assert.equal(x.error(), ''); assert.deepEqual([x.cs.ops[0].rooms.length, x.cs.ops[0].refs.length], [2, 3]);
    } finally { x.done(); await clean(); }
    x = await toolOf([]); try { const none = await waitFor(() => x.field('none'), 10000, 'the word that there is no file'); assert.equal(none.textContent, t('flatin.none')); } finally { x.done(); }
    return 'ok';
  }, 60000);

  test('flat in: what the core refuses and what it did is said in the app\'s words (P-3340)', async (assert) => {
    await ready(); const { wordsOf, noteOf } = D.require('ai/core-words'); const { t } = D.require('ui/i18n');
    const errs = [["the room '1101' would lie over the room '1201', which is here already; lay the flat elsewhere, or delete that room first", 'over', { name: '1101', other: '1201' }], ["wall #12 'B1' stands in the way of the room '1101'; lay the flat elsewhere, or delete that wall first", 'blocked', { name: "#12 'B1'", other: '1101' }], ['the rooms lie in 2 storeys in the library; a flat is fetched a storey at a time', 'storeys', { n: '2' }],
      ['the flat has 4 rooms in the library now and had 3 when the step was made; make the step again', 'count', { now: '4', then: '3' }]];
    for (const [text, key, values] of /** @type {any[]} */ (errs)) assert.equal(wordsOf(text), t('core.err.flat.' + key, values), text);
    const notes = [["the walls #1323 'S', #1402 'V' stand here already where the flat 'Lgh 1101' has walls, and are used as they are", 'walls', { walls: "#1323 'S', #1402 'V'", name: 'Lgh 1101' }], ["the rooms 1101, 1102 of the flat 'Lgh 1101' have names that other rooms of the model have", 'twice', { rooms: '1101, 1102', name: 'Lgh 1101' }], ["2 doors, windows and openings of the flat 'Lgh 1101' were moved into walls that stand here", 'moved', { n: '2', name: 'Lgh 1101' }], ["#9 'D1' is left out: the walls that stand here do not reach past it", 'short', { name: "#9 'D1'" }]];
    for (const [text, key, values] of /** @type {any[]} */ (notes)) assert.equal(noteOf(text), t('core.note.flat.' + key, values), text);
    return 'ok';
  });

  test('flat in: the inspector says whether the file of a fetched flat has changed, without Python while that is enough (P-3340)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const source = D.require('data/flat-source'); const made2 = D.require('tests/fixtures/flat-fetched'); const ops = D.require('data/ifc-ops'); const real = ops.coreRead; const ds = await load(made2.fetched(), 'Huset'); let reads = 0; let running = false; let drawn = 0;
    const of = () => D.require('ui/bearbeta/flat-origin').create({ dataset: () => ds, changed: () => { drawn++; }, python: () => running, log: () => {} }); const shown = async (/** @type {any} */ panel, /** @type {number} */ id, /** @type {string} */ state) => waitFor(() => { const el = panel.section(id); const x = el && el.querySelector('[data-flat-origin-state]'); return x && x.getAttribute('data-flat-origin-state') === state ? el : null; }, 15000, 'the state ' + state);
    try {
      ops.coreRead = async (/** @type {string} */ name, /** @type {any[]} */ ids) => { if (name !== 'read_flat_sources') throw new Error(name); reads++; return ids.length > 1 ? made2.answer : { count: 1, changed: 0, flats: made2.answer.flats.map((/** @type {any} */ f) => Object.assign({}, f, { state: 'not_open', changed: [], added: [], removed: [] })) }; };
      const marks = await source.marksOf(ds.id); assert.deepEqual([[...marks.from.values()], marks.of.get(2147), marks.of.get(2497)], [[{ library: 'Typlägenheter', version: '2027-01-01 10:00' }], [2497], [2497]], 'the WC and the flat itself');
      const a = of(); assert.ok((await shown(a, 2147, 'not_open')).textContent.includes(t('flatorigin.not_open'))); await wait(50); assert.equal(a.section(30), null, 'a wall of the building says nothing'); assert.equal(reads, 0);
      const file = await load(house(), 'Typlägenheter'); const b = of(); const wrote = await shown(b, 2497, 'written'); assert.ok(wrote.querySelector('[data-flat-origin-read]'), 'the person may compare'); assert.equal(reads, 0, 'Python is not started by itself');
      const press = /** @type {any} */ (wrote.querySelector('[data-flat-origin-read]')); document.body.appendChild(wrote); (press.querySelector('button') || press).click(); wrote.remove(); const said = await shown(b, 2497, 'changed'); assert.equal(reads, 2); document.body.appendChild(said);
      try { await wait(50); const text = said.textContent; for (const x of [t('flatorigin.changed'), t('flatorigin.list.changed'), 'WC vägghängd', t('flatorigin.list.added'), 'Garderob', t('flatorigin.list.removed'), 'D2']) assert.ok(text.includes(x), x + ' in ' + text); assert.ok(!/flatorigin\.|\{\w+\}/.test(text), text); } finally { said.remove(); }
      running = true; const c = of(); await shown(c, 2147, 'changed'); assert.equal(reads, 2, 'the answer holds while the files are the same'); assert.ok(drawn > 0);
      // The version is when the file was last written, so a file as it was needs no Python.
      const meta = await D.require('data/datasets').get(file.id); assert.equal(await source.quickly(ds.id, { library: 'Typlägenheter', version: new Date(meta.updatedAt).toISOString().slice(0, 16).replace('T', ' ') }), 'same');
    } finally { ops.coreRead = real; await clean(); }
    return 'ok';
  }, 90000);

  test('flat in: the command fetches the flat after the person\'s yes, tells what it did, and reads that the source has changed; what has no room is refused (P-3340)', async (assert) => {
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); const { t } = D.require('ui/i18n'); const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); await D.ensure(['engines'], () => D.require('data/python-bridge').bridge.start());
    try {
      const lib = await load(house(), 'Typlägenheter'); const ds = await load(house(), 'Huset'); const step = (/** @type {any} */ more) => JSON.stringify([{ tool: 'model.append_flat', args: Object.assign({ library: lib.id, rooms: ['Lgh 1101'], storey: 'Plan 2', at: null, anchor: null, rotation: null, name: 'Lgh 1201' }, more) }]);
      const asked = /** @type {string[]} */ ([]); const before = (await datasets.get(ds.id)).updatedAt; const no = await commands.run('change_model', { dataset: ds.id, steps: step({}), note: null }, { ai: true, approve: async (/** @type {any} */ c) => { asked.push(c.name); return false; } }); assert.ok(!no.ok && asked.length === 1, 'an AI is asked about: ' + JSON.stringify(no).slice(0, 300)); assert.equal((await datasets.get(ds.id)).updatedAt, before);
      const over = await commands.run('change_model', { dataset: ds.id, steps: step({ storey: 'Plan 1' }), note: null }, { trusted: true }); assert.ok(JSON.stringify(over).includes(t('core.err.flat.over', { name: '1101', other: '1101' })), 'the flat on itself: ' + JSON.stringify(over).slice(0, 700));
      const done = await commands.run('change_model', { dataset: ds.id, steps: step({}), note: null }, { trusted: true }); assert.ok(done.ok && done.result.done, JSON.stringify(done).slice(0, 900)); const text = JSON.stringify(done.result); assert.ok(text.includes(t('core.note.flat.twice', { rooms: '1101, 1102, 1103', name: 'Lgh 1201' })), text.slice(0, 1500));
      const read = async () => { const r = await commands.run('read_flat_sources', { dataset: ds.id }, { trusted: true }); assert.ok(r.ok, r.error); return r.result; }; const same = await read(); assert.deepEqual([same.count, same.changed, same.flats[0].state, same.flats[0].library], [1, 0, 'same', 'Typlägenheter']);
      await datasets.remove(lib.id); assert.equal((await read()).flats[0].state, 'not_open'); await load(house().replace("'WC'", "'WC ny'"), 'Typlägenheter'); const other = await read(); assert.deepEqual([other.changed, other.flats[0].state, other.flats[0].changed.map((/** @type {any} */ x) => x.name)], [1, 'changed', ['WC ny']]);
      // A file that got another room since the step was made: the steps after it would name other things.
      const cs = JSON.parse(step({ name: 'En till', at: [40, 0] }))[0].args; const op = Object.assign({ tool: 'append_flat', planned_refs: 3 }, cs, { library: made[made.length - 1] }); let wrong = ''; try { await D.require('data/ifc-ops').previewChangeset(ds.id, [op], { changesetId: 'flatin-count' }); } catch (err) { wrong = D.require('ai/core-words').refusalOf(err); } assert.equal(wrong, t('core.err.flat.count', { now: '3', then: '2' }));
    } finally { await clean(); }
    return 'ok';
  }, 900000);

  const { walk } = D.require('tests/gang'); const steps = D.require('tests/gang-steps'); const w = walk(test, 'lagenhet', { python: true });
  w.step('a flat of another file by the tool, the plan and the buttons; undone whole; and the word that its file has changed', async (/** @type {any} */ assert, /** @type {any} */ g) => {
    const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets'); const lib = await D.require('tests/gang').take(house(), 'typer.ifc', { format: 'model' }, 'Typlägenheter'); w.at.made.push(lib.id); const ds = await steps.draw(g, w, house(), 'huset.ifc', 'Huset'); const map = () => { const el = g.root.querySelector('[data-model-plan] .dm-model-plan-map'); return el && el.getClientRects().length && el._dmStorey ? el : null; };
    const storey = /** @type {any} */ (await waitFor(() => g.root.querySelector('[data-model-tools-storey]'), 20000, 'the storeys')); storey.items().find((/** @type {any} */ x) => x.id === 'Plan 2').onSelect(); await wait(400); if (!map()) { await g.press('2D'); await waitFor(map, 20000, 'the plan'); }
    await g.press(/^Lägg till/, { inside: '.dm-toolrow' }); await waitFor(() => document.querySelector('.dm-menu [data-menu-item]'), 5000, 'the menu'); const name = t('model.edit.tool.flatin'); const item = /** @type {any} */ (Array.from(document.querySelectorAll('.dm-menu [data-menu-item]')).find((x) => String(x.textContent).includes(name))); assert.ok(item, 'the tool in the menu: ' + g.names('.dm-menu').join(' | '));
    if (!item.getClientRects().length) { const tab = Array.from(document.querySelectorAll('.dm-menu [data-menu-tab]')).find((x) => x.getAttribute('aria-selected') !== 'true'); if (tab) await g.press(String(tab.textContent).trim(), { inside: '.dm-menu' }); } await g.press(new RegExp('^' + name), { inside: '.dm-menu' });
    await waitFor(() => g.seen('[data-model-tools-build="flatin.zone"]').length, 30000, 'the flats; ' + g.read('.dm-right').slice(0, 600)); g.say('the tool: ' + g.read('.dm-right').slice(0, 900)); await g.press(t('flatin.same')); await waitFor(() => g.seen('[data-ai-preview]').length, 20000, 'Ändringar');
    const said = await steps.approve(g, ds.id); const has = async () => { const f = await steps.file(ds.id); return [f.of(/^IFCELEMENTASSEMBLY$/).length, f.of(/^IFCSPACE$/).length, f.of(/^IFCLIBRARYREFERENCE$/).length > 5]; }; assert.deepEqual(await has(), [1, 6, true], said);
    await g.press(/^Ångra/, {}).catch(async () => { await D.require('data/recipes').undo(ds.id); }); await waitFor(async () => (await has())[1] === 3, 60000, 'the flat undone'); assert.deepEqual(await has(), [0, 3, false], 'the whole flat is gone');
    await D.require('data/recipes').redo(ds.id); await waitFor(async () => (await has())[1] === 6, 60000, 'the flat again'); await wait(1500);
    await datasets.remove(lib.id); w.at.made.push((await D.require('tests/gang').take(house().replace("'WC'", "'WC ny'"), 'typer.ifc', { format: 'model' }, 'Typlägenheter')).id); await wait(1500); await g.show(ds, 'rita'); await wait(1500); await g.press(t('model.edit.tool.select'), {}).catch(() => {}); await steps.part(g, 'Lgh 1101'); await waitFor(() => g.seen('[data-flat-origin-state="changed"]').length, 120000, 'the word that the file has changed').catch((/** @type {any} */ err) => { throw new Error(err.message + '; ' + g.read('.dm-right').slice(0, 900)); });
    const text = g.read('[data-flat-origin-state="changed"]'); g.say('the inspector: ' + text); assert.ok(text.includes(t('flatorigin.changed')) && text.includes('WC ny'), text); return text;
  }, 900000);
  w.end();
})();
