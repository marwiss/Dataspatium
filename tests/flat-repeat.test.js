// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Upprepa lägenhet (P-2446): what the rooms chosen take with them and what the building keeps (data/flat-copy), what the copies of a
 * type have unlike (data/alike-parts), the tool's form and steps (ui/bearbeta/flat-tool), the dialog and Helhet's hint, and with Python
 * the steps through the core, sound by the schema and the rules after each of them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(30); } }
  const ready = () => D.ensure(['ai', 'bearbeta', 'step'], () => null);
  const python = async () => new URLSearchParams(location.search).get('python') === '1' || !!(await D.require('engines/python/catalog').cachedRuntime());
  const SKIP = 'skipped: Python components not cached (open the page with ?python=1)';
  const names = (list) => list.map((x) => x.name || x.cls).sort();
  const FLAT = ['1101', '1102', '1103'];

  /** The file as the view reads it for the tool: its plan and what model-view's flatFacts says. @param {string} text @param {boolean} [shapes] */
  async function read(text, shapes = false) {
    const step = D.require('data/ifc-step'); const bytes = () => new TextEncoder().encode(text); const got = await step.structures(bytes()); const plan = await step.plan(bytes()); const said = await step.details('wallfacts', 'flat-' + text.length, async () => bytes());
    const is = (id, re) => got.nodes[id] && re.test(got.nodes[id].c); const zones = new Map();
    for (const [z, r] of got.structures.zones || []) if (is(z, /^IfcZone$/i) && is(r, /^IfcSpace$/i)) { if (!zones.has(z)) zones.set(z, { id: z, name: got.nodes[z].n || '', rooms: [] }); zones.get(z).rooms.push(r); }
    const inRoom = new Map((got.structures.spatial || []).filter(([p]) => is(p, /^IfcSpace$/i)).map(([p, c]) => [c, p]));
    const facts = { read: got, nodes: got.nodes, zones: [...zones.values()], inRoom, walls: said.walls, hands: said.hands, types: said.types };
    const like = shapes ? await step.details('likeness', 'like-' + text.length, async () => bytes()) : null;
    return { facts: shapes ? Object.assign(facts, { plan, like, shapes: await step.shapes(bytes()) }) : facts, plan, storey: (name) => plan.storeys.find((x) => x.name === name), idOf: (name, cls) => Number(Object.keys(got.nodes).find((k) => got.nodes[k].n === name && (!cls || got.nodes[k].c === cls))) };
  }
  const chosen = (file, numbers = FLAT) => file.storey('Plan 1').outlines.filter((x) => x.type === 'IfcSpace' && numbers.includes(x.name)).map((x) => x.id);

  test('flat: the rooms take their inner walls, their fixture and their floor finish; the outer, bearing and long walls stay the building\'s (P-2446)', async (assert) => {
    await ready(); const flats = D.require('data/flat-copy'); const file = await read(D.require('tests/fixtures/flat-house').start); const plan = file.storey('Plan 1');
    const flat = flats.pick(plan, chosen(file), file.facts);
    assert.deepEqual([names(flat.rooms), names(flat.inner), names(flat.things), flat.beside, flat.shell], [FLAT, ['i1', 'i2'], ['WC'], [file.idOf('Golv')], []]);
    assert.deepEqual(flat.edges.map((x) => [x.name, !!x.ext, !!x.bears, !!x.long]).sort(), [['Korr', false, false, true], ['S', true, false, true], ['Skilje', false, true, false], ['V', true, false, true]]);
    assert.deepEqual([names(flat.openings), flat.zones.map((z) => [z.name, z.whole])], [['Entre', 'F1'], [['Lgh 1101', true]]]); assert.equal(flat.bare, 0, 'the entrance has an empty opening too in the file, which is no hole');
    assert.equal(flats.wrong(flats.pick(plan, [], file.facts), null).key, 'norooms');
    // The bathroom alone: the wall between it and the next room belongs to both, so it is the building's unless it is asked for.
    const bath = flats.pick(plan, chosen(file, ['1102']), file.facts); assert.deepEqual([bath.inner, flats.wrong(bath, null)], [[], { key: 'noparts' }]);
    const alone = flats.pick(plan, chosen(file, ['1102']), file.facts, { shell: true }); assert.deepEqual([names(alone.shell).filter((x) => /^i/.test(x)).length > 0, flats.wrong(alone, null), alone.zones[0] && alone.zones[0].whole], [true, null, false]);
    return 'ok';
  }, 30000);

  test('flat: a wall that stands at the copy\'s place is used and not doubled, its doors and windows made in it, and what stands in the way is named (P-2446)', async (assert) => {
    await ready(); const flats = D.require('data/flat-copy'); const file = await read(D.require('tests/fixtures/flat-house').start); const [one, two] = ['Plan 1', 'Plan 2'].map(file.storey); const flat = flats.pick(one, chosen(file), file.facts);
    const at = (from, to, more = {}) => Object.assign({ from, to, angle: 0, mirror: false }, more);
    const up = flats.meet(flat, at([0, 0], [0, 0]), two); assert.deepEqual([flats.wrong(flat, up), names(up.there), up.copies, up.missing, up.rooms], [null, ['Korr', 'S', 'Skilje', 'V'], [], [], []]);
    assert.deepEqual(up.holes.map((x) => [x.args.name, x.args.offset, x.args.fill, x.flip]).sort(), [['Entre', 2, 'door', false], ['F1', 2, 'window', false]]);
    // Mirrored beside itself: the wall between the two serves both, and the entrance opens the other way round.
    const beside = flats.meet(flat, at([8, 0], [8, 0], { mirror: true }), one); assert.deepEqual([flats.wrong(flat, beside), names(beside.missing), names(beside.there)], [null, [], ['Korr', 'S', 'Skilje', 'V']]);
    assert.deepEqual(beside.holes.map((x) => [x.args.name, Math.round(x.args.offset * 100) / 100, x.flip]).sort(), [['Entre', 13.1, true], ['F1', 12.8, false]]);
    assert.equal(flats.wrong(flat, flats.meet(flat, at([0, 0], [0, 0]), one)).key, 'blocking', 'on itself');
    const mid = flats.wrong(flat, flats.meet(flat, at([8, 0], [6, 0], { mirror: true }), one)); assert.deepEqual([mid.key, mid.names.includes('Skilje')], ['blocking', true]);
    assert.equal(flats.wrong(flat, flats.meet(flat, at([8, 0], [8, 0], { mirror: true }), one, { laid: [[[9, 1], [12, 1], [12, 4], [9, 4]]] })).key, 'over', 'on a copy that is only laid');
    // Outside the house no wall stands: the building's own are named, never drawn.
    const out = flats.meet(flat, at([0, 0], [40, 0]), one); assert.deepEqual([names(out.missing), names(out.copies), out.holes, names(out.crowded)], [['Korr', 'S', 'Skilje', 'V'], [], [], ['Entre', 'F1']]);
    assert.deepEqual(names(flats.meet(flat, at([0, 0], [40, 0]), one, { structure: true }).copies), ['Skilje'], 'asked for: the one that ends with the flat');
    return 'ok';
  }, 30000);

  test('flat: the copies\' rooms have numbers of their own, a hundred a storey up, else the next free tens, or from the one given (P-2446)', async (assert) => {
    await ready(); const { numbers, nextName } = D.require('data/flat-copy'); const taken = () => new Set(FLAT);
    assert.deepEqual(numbers(FLAT, taken(), { up: 1 }).names, ['1201', '1202', '1203']); assert.deepEqual(numbers(FLAT, taken()).names, ['1111', '1112', '1113']);
    const set = taken(); numbers(FLAT, set); assert.deepEqual(numbers(FLAT, set).names, ['1121', '1122', '1123'], 'the copy before has its own');
    assert.deepEqual(numbers(FLAT, taken(), { first: '1301' }).names, ['1301', '1302', '1303']); assert.equal(numbers(FLAT, taken(), { first: '1103' }).taken, '1103');
    assert.equal(nextName('Lgh A 1', new Set(['lgh a 1', 'lgh a 2'])), 'Lgh A 3'); assert.equal(nextName('Badrum', new Set(['badrum'])), 'Badrum 2');
    return 'ok';
  });

  test('flat: what a mirrored copy has unlike is found part by part: moved, and its own that would be lost (P-2446)', async (assert) => {
    await ready(); const { compare } = D.require('data/alike-parts'); const file = await read(D.require('tests/fixtures/flat-house').laid(), true); const [a, b] = ['Lgh A 1', 'Lgh A 2'].map((x) => file.idOf(x, 'IfcElementAssembly'));
    const [row, ...rest] = compare(file.facts, a); assert.equal(rest.length, 0);
    assert.deepEqual([row.id, row.name, row.storey, row.found, row.mirrored, row.alike], [b, 'Lgh A 2', 'Plan 1', true, true, false]);
    assert.deepEqual([names(row.moved), names(row.lost), row.added, row.changed], [['D2', 'i2'], ['Egen dörr'], [], []]);
    const [other] = compare(file.facts, b); assert.deepEqual([other.id, names(other.added), other.lost], [a, ['Egen dörr'], []], 'seen from the copy, the original lacks the door');
    return 'ok';
  }, 30000);

  /** The tool over the file, seen from above, a pixel a decimetre. @param {string} text @param {any} [more] */
  async function toolOf(text, more = {}) {
    const file = await read(text); const w = D.require('ai/write-tools'); const tools = D.require('ui/bearbeta/model-tools'); const cs = w.create('flat'); const seen = { sketch: /** @type {any} */ (null) };
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch(x) { seen.sketch = x; }, setTool(tl) { this.tool = tl; } };
    const storeys = file.plan.storeys.map((x) => ({ name: x.name, elevation: x.elevation }));
    const bar = tools.create(Object.assign({ handle: () => view, storeys: () => storeys, types: () => [], ops: () => cs.ops, pending: () => cs.ops, schema: () => 'IFC4X3_ADD2', marked: () => [], planOf: (key) => file.storey(key) || null, roomNames: () => file.plan.storeys.flatMap((x) => x.outlines).filter((x) => x.type === 'IfcSpace').map((x) => x.name), flatSource: () => ({ key: 'one', nameOf: (id) => id, read: async () => file.facts }), add: (name, args) => w.call(cs, name, args) }, more));
    document.body.appendChild(bar.el); const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel) || (bar.options && bar.options.querySelector(sel))); const field = (key) => q(`[data-model-tools-build="flat.${key}"]`);
    const x = { cs, bar, seen, file, q, field, line: (key) => { const el = q(`[data-flat-line="${key}"]`); return el ? el.textContent : ''; }, error: () => (q('[data-model-tools-error]') || { textContent: '' }).textContent, click: (a, b) => bar.tool.click(a * 10, b * 10, {}), of: (tool) => cs.ops.filter((o) => o.tool === tool),
      press: (key) => { const el = field(key); (el.querySelector('button') || el).click(); }, set: (key, value) => { const el = field(key); if (!el) throw new Error('no field ' + key); if (typeof value === 'boolean') el.checked = value; else el.value = String(value); el.dispatchEvent(new Event('change')); }, done: () => { bar.destroy(); bar.el.remove(); } };
    bar.use('flat'); await waitFor(() => field('from'), 5000, 'the rooms read'); return x;
  }

  test('flat: a copy laid and not yet approved stands in the plan with its inner walls, their doors, its fixture and its rooms\' numbers, mirrored and on another storey too (P-2542)', async (assert) => {
    await ready(); await D.ensure(['modell']).catch(() => {}); const x = await toolOf(D.require('tests/fixtures/flat-house').start);
    try {
      x.click(2, 3); x.click(6, 1); x.click(6, 5); x.press('picking'); x.set('corner', 'se'); x.set('mirror', true); x.click(8, 0); assert.equal(x.error(), '');
      const { settled } = D.require('data/draft-moves'); const plan = x.file.storey('Plan 1'); const got = settled(x.cs.ops, [], plan); const walls = got.filter((o) => o.tool === 'create_wall');
      const own = plan.axes.filter((a) => ['i1', 'i2'].includes(a.name)); const flip = (p) => [Math.round((16 - p[0]) * 100) / 100, Math.round(p[1] * 100) / 100].join(); const ends = (list) => list.map((l) => l.map(String).sort().join(' ')).sort();
      assert.deepEqual(ends(walls.map((w) => [w.start, w.end].map((p) => p.map((v) => Math.round(v * 100) / 100).join()))), ends(own.map((a) => a.pts.map(flip))), 'the two inner walls as their mirror image');
      const refs = new Set(walls.map((w) => w.ref)); assert.ok([...refs].every((r) => /^new-\d+\/\d+$/.test(r)), [...refs].join(' ')); assert.ok(got.some((o) => o.tool === 'create_opening' && refs.has(o.wall_id)), 'the inner walls\' doors');
      assert.deepEqual(got.filter((o) => o.ifc_class === 'IfcSpace').map((o) => o.name).sort(), ['1111', '1112', '1113']); assert.ok(got.some((o) => /Terminal|Furniture|Flow/.test(o.ifc_class || '') && o.ref.includes('/')), 'the WC');
      const drawn = D.require('viz/ol-storey').draftOf(got.find((o) => o.name === '1111' && o.ifc_class === 'IfcSpace')); assert.ok(drawn.length === 1 && drawn[0].label === '1111' && drawn[0].point[0] > 8, JSON.stringify(drawn));
      const seen = D.require('data/wall-follow').wallsOf(plan, x.cs.ops, () => true).filter((w) => w.ref && !w.gone); assert.equal(seen.length, 2, 'as the plan draws them');
      const up = settled([{ tool: 'create_assembly', ref: 'new-1', ids: own.map((a) => a.id) }, { tool: 'copy_elements', ids: ['new-1'], dx: 0, dy: 0, dz: 0, storeys: ['Plan 2', 'Plan 3'], refs: ['new-2', 'new-3'] }, { tool: 'delete_elements', ids: ['new-3'] }], [], plan).filter((o) => o.tool === 'create_wall'); assert.deepEqual(up.map((w) => [w.ref, w.storey]), [['new-2/1', 'Plan 2'], ['new-2/2', 'Plan 2']]);
    } finally { x.done(); }
    // An assembly the file has already brings its parts as well.
    const laid = await read(D.require('tests/fixtures/flat-house').laid()); const at = laid.storey('Plan 1'); const whole = laid.idOf('Lgh A 1', 'IfcElementAssembly'); const parts = at.axes.filter((a) => a.whole === whole);
    assert.ok(parts.length > 1); assert.equal(D.require('data/draft-moves').settled([{ tool: 'copy_elements', ids: [whole], dx: 0, dy: 20, dz: 0, refs: ['new-1'] }], [], at).filter((o) => o.tool === 'create_wall').length, parts.length);
    return 'ok';
  }, 60000);

  test('flat: the rooms are clicked, the copy laid mirrored beside in one change, and what goes along and what does not is said (P-2446)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const x = await toolOf(D.require('tests/fixtures/flat-house').start);
    try {
      x.click(12, 3); assert.equal(x.error(), t('flat.err.noroom')); x.click(2, 3); x.click(6, 1); x.click(6, 1); assert.equal(x.error(), ''); assert.equal(x.field('wrong').textContent, t('flat.err.noparts'), 'a second click takes a room away: one room alone has nothing of its own');
      x.click(2, 3); x.click(6, 5); const alone = x.line('takes'); assert.ok(alone.includes(t('flat.takes.things', { n: 1 })) && !alone.includes(t('flat.takes.walls', { n: 0 })), 'only what there is is said (G769): ' + alone); x.click(2, 3); x.click(6, 1);
      assert.ok(x.line('takes').includes(t('flat.takes.walls', { n: 2 })), x.line('takes')); assert.ok(/S, |Korr/.test(x.line('building')), x.line('building')); x.press('picking');
      x.set('corner', 'se'); x.set('mirror', true); x.click(6, 0); assert.ok(x.error().includes('Skilje'), x.error()); assert.equal(x.cs.ops.length, 0, 'nothing laid when something stands in the way');
      x.click(8, 0); assert.equal(x.error(), '');
      const tools = x.cs.ops.map((o) => o.tool); assert.deepEqual(tools, ['create_assembly', 'copy_elements', 'mirror_elements', 'set_attributes', 'set_group', 'set_group', 'create_opening', 'create_opening', 'flip_fill']);
      const [made] = x.of('create_assembly'); const node = (id) => x.file.facts.nodes[id]; assert.deepEqual([made.name, made.type_name, names(made.ids.map((id) => ({ name: node(id).n })))], ['Lgh 1101', 'Lgh 1101', ['WC', 'i1', 'i2']], 'no room and no wall of the building among the parts');
      assert.ok(!made.ids.some((id) => /Space|Covering/.test(node(id).c))); assert.deepEqual(x.of('set_attributes')[0].items.map((i) => i.name), ['Lgh 1102', '1111', '1112', '1113']);
      assert.ok(/1111, 1112, 1113/.test(x.line('said.0')), x.line('said.0')); assert.equal(x.line('said.1'), t('flat.done.holes', { n: 2 })); assert.ok(!/flat\.|model\.edit\.|\{\w+\}|undefined/.test(x.bar.el.textContent), 'every text is there: ' + x.bar.el.textContent.slice(0, 600));
      for (const el of x.bar.el.querySelectorAll('[data-model-tools-build^="flat."]')) assert.ok(el.getAttribute('title') || el.getAttribute('data-tip') || el.querySelector('[data-tip]') || !/^DM-/.test(el.tagName), el.getAttribute('data-model-tools-build') + ' has a tip');
      x.click(8, 0); assert.equal(x.error(), t('flat.err.over'), 'not twice in one place'); assert.equal(x.cs.ops.length, tools.length);
      // The next copy before the first is saved is of the same assembly, not of a second one with the same parts (P-2496).
      x.click(30, 0); assert.equal(x.error(), ''); assert.deepEqual([x.of('create_assembly').length, x.of('copy_elements').length], [1, 2]); const ref = (made.refs || [])[0] || made.ref; assert.ok(ref && x.of('copy_elements').every((c) => c.ids[0] === ref), JSON.stringify(x.of('copy_elements').map((c) => c.ids))); x.bar.undo(); assert.equal(x.cs.ops.length, tools.length);
      x.bar.undo(); assert.equal(x.cs.ops.length, 0, 'Ångra takes the whole copy'); assert.equal(x.line('said.0'), '', 'and what was said of it (G769)');
    } finally { x.done(); }
    return 'ok';
  }, 60000);

  test('flat: a zone is chosen whole and laid at its place on another storey, numbered after it (P-2446)', async (assert) => {
    await ready(); const x = await toolOf(D.require('tests/fixtures/flat-house').start);
    try {
      const zone = x.file.facts.zones[0]; assert.equal(zone.name, 'Lgh 1101'); x.set('from', String(zone.id)); x.set('where', 'same');
      const other = x.q('[data-flat-storey="Plan 2"]'); assert.ok(other && !x.q('[data-flat-storey="Plan 1"]'), 'every storey but its own'); other.checked = true; other.dispatchEvent(new Event('change')); x.press('lay'); assert.equal(x.error(), '');
      const [copy] = x.of('copy_elements'); assert.deepEqual([copy.dx, copy.dy, copy.storeys], [0, 0, ['Plan 2']]); assert.deepEqual(x.of('set_attributes')[0].items.map((i) => i.name).slice(1), ['1201', '1202', '1203']);
      assert.deepEqual(x.of('create_opening').map((o) => x.file.facts.nodes[o.wall_id].n).sort(), ['Korr', 'S']); assert.equal(x.of('mirror_elements').length, 0);
      assert.ok(D.require('ai/write-tools').describe(copy).length > 5); assert.ok(x.line('said.0').includes('Plan 2'));
    } finally { x.done(); }
    return 'ok';
  }, 60000);

  test('flat: Uppdatera lika says what each copy has unlike, leaves the one unticked alone and lets one go; Helhet says that some differ (P-2446)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const file = await read(D.require('tests/fixtures/flat-house').laid(), true); const [a, b] = ['Lgh A 1', 'Lgh A 2'].map((n) => file.idOf(n, 'IfcElementAssembly'));
    const steps = /** @type {any[]} */ ([]); let changed = 0; const q = (sel) => /** @type {any} */ (document.querySelector('dialog[open] ' + sel)); const press = (el) => (el.querySelector('button') || el).click();
    const mode = D.require('ui/bearbeta/whole-mode').create({ key: () => 'flat', read: () => file.facts.read, load: async () => file.facts.read, may: () => true, chosen: () => [a], choose() {}, add: async (tool, args) => { steps.push([tool, args]); return { ok: true, description: 'steget' }; }, form() {}, refOf: (id) => id, busy: () => false, pane: () => null, show() {}, changed: () => { changed += 1; }, alike: () => ({ key: 'one', read: async () => file.facts }) });
    try {
      await mode.ready(); mode.section(); await waitFor(() => changed, 5000, 'the comparison'); const hint = mode.section().querySelector('[data-whole-unlike]'); assert.ok(hint && hint.textContent.includes('Lgh A 1'), 'said in Helhet');
      let run = mode.run('alike', [a]); await waitFor(() => q('[data-alike]'), 5000, 'the dialog'); const said = q('[data-alike-said]').textContent;
      assert.equal(said, [t('model.whole.alike.lost', { n: 1 }), t('model.whole.alike.moved', { n: 2 })].join(', ')); assert.ok(q('[data-alike-list="lost"]').textContent.includes('Egen dörr'), 'the door that would be lost by its name');
      assert.ok(!/model\.whole|\{\w+\}/.test(q('[data-alike]').textContent)); const tick = q('[data-alike-row]'); assert.ok(tick.checked); tick.checked = false; press(q('[data-alike-ok]')); await wait(50);
      assert.ok(q('[data-alike]').textContent.includes(t('model.whole.alike.none')), 'none chosen: refused in words'); tick.checked = true; press(q('[data-alike-ok]')); assert.equal(await run, true);
      assert.equal(steps[0][0], 'update_alike_assemblies'); assert.deepEqual(steps[0][1].ids, [b]);
      run = mode.run('alike', [a]); await waitFor(() => q('[data-alike-release]'), 5000, 'the dialog again'); press(q('[data-alike-release]')); assert.equal(await run, true);
      assert.deepEqual([steps.length, steps[1][0] !== 'update_alike_assemblies', JSON.stringify(steps[1][1]).includes(String(b))], [2, true, true], JSON.stringify(steps[1]));
    } finally { mode.destroy(); const left = /** @type {any} */ (document.querySelector('dialog[open]')); if (left) left.close(); }
    return 'ok';
  }, 60000);

  /** The file with a material on some of its parts, by a layer set's use. @param {string} text @param {Array<[number, string, number]>} list a part, the material and its thickness */
  const layered = (text, list) => text.replace(/ENDSEC;(\s*END-ISO)/, list.map(([id, name, thick], i) => { const n = 990000 + i * 10; return [`#${n}=IFCMATERIAL('${name}',$,$);`, `#${n + 1}=IFCMATERIALLAYER(#${n},${thick},$,$,$,$,$);`, `#${n + 2}=IFCMATERIALLAYERSET((#${n + 1}),$,$);`, `#${n + 3}=IFCMATERIALLAYERSETUSAGE(#${n + 2},.AXIS2.,.POSITIVE.,${-thick / 2},$);`, `#${n + 4}=IFCRELASSOCIATESMATERIAL('2FlatMat00000000000${String(i).padStart(3, '0')}',$,$,$,(#${id}),#${n + 3});`].join('\n'); }).join('\n') + '\nENDSEC;$1');
  const inside = (file, whole, name) => D.require('data/model-wholes').within(D.require('data/model-wholes').indexOf(file.facts.read), whole).find((x) => file.facts.nodes[x].n === name);

  test('flat: another material in a copy is a difference, said as such, and a copy with none is not offered an update (P-2446)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const { compare } = D.require('data/alike-parts'); const plain = D.require('tests/fixtures/flat-house').laid(); const bare = await read(plain, true);
    const [a, b] = ['Lgh A 1', 'Lgh A 2'].map((x) => bare.idOf(x, 'IfcElementAssembly')); const [one, two] = [a, b].map((x) => inside(bare, x, 'i1')); assert.ok(one && two && one !== two);
    const look = async (list) => compare((await read(layered(plain, list), true)).facts, a)[0]; const told = (row) => row.changed.map((x) => [x.name, x.why || '']);
    assert.deepEqual(told(await look([[one, 'Gips', 0.1], [two, 'Gips', 0.1]])), [], 'the same words in other records are the same material');
    assert.deepEqual(told(await look([[one, 'Gips', 0.1], [two, 'Betong', 0.1]])), [['i1', 'material']]); assert.deepEqual(told(await look([[one, 'Gips', 0.1], [two, 'Gips', 0.12]])), [['i1', 'material']], 'another thickness'); assert.deepEqual(told(await look([[one, 'Gips', 0.1]])), [['i1', 'material']], 'none in the copy');
    const { ask } = D.require('ui/bearbeta/alike-dialog'); const q = (sel) => /** @type {any} */ (document.querySelector('dialog[open] ' + sel)); const row = await look([[one, 'Gips', 0.1], [two, 'Betong', 0.1]]); const same = Object.assign({}, row, { id: 7, name: 'Lgh A 3', added: [], moved: [], changed: [], lost: [], alike: true });
    let asked = ask({ name: 'Lgh A 1', type: 'Lgh A', rows: [row, same] });
    try {
      await waitFor(() => q('[data-alike]'), 5000, 'the dialog'); assert.ok(q('[data-alike-list="changed"]').textContent.includes(t('model.whole.alike.material')), 'the material is named as the reason');
      assert.ok(q('[data-alike-copy="7"]').textContent.includes(t('model.whole.alike.same')) && !q('[data-alike-row="7"]') && q('[data-alike-release="7"]'), 'the one alike has no tick, but may be let go'); q('[data-alike-ok] button').click(); assert.deepEqual(await asked, { update: [b] });
      asked = ask({ name: 'Lgh A 1', type: 'Lgh A', rows: [same] }); await waitFor(() => q('[data-alike-copy="7"]'), 5000, 'the dialog of one alike'); assert.ok(!q('[data-alike-ok]'), 'nothing to update');
    } finally { const left = /** @type {any} */ (document.querySelector('dialog[open]')); if (left) left.close(); }
    assert.equal(await asked, null); return 'ok';
  }, 60000);

  /** A file of the workspace that takes steps through the core, with no fault of its schema and rules that was not there at first. @param {any} assert @param {string} text */
  async function through(assert, text) {
    await ready(); await D.ensure(['engines', 'model-new', 'import'], () => null); const io = D.require('data/ifc-ops'); const w = D.require('ai/write-tools'); const { bridge } = D.require('data/python-bridge'); const made = /** @type {string[]} */ ([]);
    const load = async (bytes) => { const { id } = await D.require('io/import').run(new File([bytes], 'lagenhet.ifc'), { format: 'model' }, null, 'Lägenheten'); made.push(id); return id; };
    const faults = async (id) => (await bridge.ifcTool(id, 'validate', {})).rows.map((r) => String(r[4])).sort(); let ds = await load(text); const first = await faults(ds); const x = { text };
    return Object.assign(x, {
      put: async (cs, what) => {
        const out = await io.previewChangeset(ds, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, `${what}: ${JSON.stringify(out.report.findings)}`);
        ds = await load(out.bytes); assert.deepEqual(await faults(ds), first, what + ': no fault that was not there before'); x.text = new TextDecoder().decode(out.bytes); return read(x.text, true);
      },
      steps: (list) => { const cs = w.create('flat-steps'); for (const [tool, args] of list) { const out = w.call(cs, tool, args); if (out.error) throw new Error(`${tool}: ${out.error}`); } return cs; },
      done: async () => { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); } });
  }
  /** What a step of the tool makes of the file. @param {any} assert @param {any} file through's @param {string[]} rooms @param {(x: any) => void} lay */
  async function lays(assert, file, rooms, lay, what) {
    const x = await toolOf(file.text); try { const at = x.file.storey('Plan 1').outlines.filter((o) => o.type === 'IfcSpace' && rooms.includes(o.name)).map((o) => D.require('data/flat-copy').middle(o.rings[0].slice(0, -1))); at.forEach((p) => x.click(p[0], p[1])); x.press('picking'); lay(x); assert.equal(x.error(), '', what); return await file.put(x.cs, what); } finally { x.done(); }
  }
  const wholes = (file) => Object.keys(file.facts.nodes).filter((k) => file.facts.nodes[k].c === 'IfcElementAssembly').map(Number);

  test('flat: with Python Uppdatera lika makes a moved and a mirrored copy like the one changed, and takes what only they had (P-2446)', async (assert) => {
    if (!(await python())) return SKIP; const { compare } = D.require('data/alike-parts'); const file = await through(assert, D.require('tests/fixtures/flat-house').start);
    try {
      await lays(assert, file, FLAT, (x) => { x.set('corner', 'se'); x.set('mirror', true); x.click(8, 0); }, 'mirrored beside');
      let now = await lays(assert, file, FLAT, (x) => { x.set('where', 'same'); const on = x.q('[data-flat-storey="Plan 2"]'); on.checked = true; on.dispatchEvent(new Event('change')); x.press('lay'); }, 'on Plan 2');
      const own = now.storey('Plan 1').outlines.find((o) => o.name === 'i2' && o.rings[0].every((p) => p[0] < 8.2)).id; const a = wholes(now).find((id) => inside(now, id, 'i2') === own); const others = compare(now.facts, a);
      assert.deepEqual(others.map((r) => [r.mirrored, r.alike]).sort(), [[false, true], [true, true]], 'one type, both alike as laid: ' + JSON.stringify(others)); const at = others.map((r) => r.id);
      // The wall of the one chosen moves and gets a material, and each copy gets a door of its own.
      file.text = layered(file.text, [[own, 'Gips', 0.1]]); const base = await through(assert, file.text); const opening = (id) => ['create_opening', { wall_id: inside(now, id, 'i1'), offset: 2, sill: 0, width: 0.9, height: 2.1, fill: 'door', name: 'Egen dörr', type: null }];
      try {
        now = await base.put(base.steps([['transform_elements', { ids: [own], dx: 0, dy: 0.5, dz: 0 }], ...at.map(opening)]), 'changed');
        const differ = compare(now.facts, a); for (const r of differ) assert.deepEqual([r.found, names(r.lost), r.moved.concat(r.changed).some((p) => p.name === 'i2')], [true, ['Egen dörr'], true], JSON.stringify(r)); assert.deepEqual(differ.map((r) => r.mirrored).sort(), [false, true]);
        // Through Helhet, as a person does it: the dialog's Uppdatera gives the step.
        const steps = /** @type {any[]} */ ([]); const mode = D.require('ui/bearbeta/whole-mode').create({ key: () => 'flat', read: () => now.facts.read, load: async () => now.facts.read, may: () => true, chosen: () => [a], choose() {}, add: async (tool, args) => { steps.push([tool, args]); return { ok: true, description: 'steget' }; }, form() {}, refOf: (id) => id, busy: () => false, pane: () => null, show() {}, changed() {}, alike: () => ({ key: 'one', read: async () => now.facts }) });
        try { const run = mode.run('alike', [a]); (await waitFor(() => document.querySelector('dialog[open] [data-alike-ok]'), 5000, 'the dialog')).querySelector('button').click(); assert.equal(await run, true); } finally { mode.destroy(); }
        const kept = Object.values(now.facts.nodes).filter((n) => /Wall|Assembly|Space/.test(n.c)).map((n) => n.g).sort(); now = await base.put(base.steps(steps), 'updated'); const after = compare(now.facts, a);
        assert.deepEqual(after.map((r) => [r.mirrored, r.alike]).sort(), [[false, true], [true, true]], JSON.stringify(after)); assert.ok(!now.idOf('Egen dörr'), 'the doors of their own are gone');
        assert.deepEqual(Object.values(now.facts.nodes).filter((n) => /Wall|Assembly|Space/.test(n.c)).map((n) => n.g).sort(), kept, 'every wall, room and flat is itself'); assert.ok(at.every((id) => /Gips/.test(now.facts.like.stuff[inside(now, id, 'i2')][0])), 'the material went along');
      } finally { await base.done(); }
    } finally { await file.done(); }
    return 'ok';
  }, 600000);

  test('flat: with Python a bathroom with light walls of its own, a flat turned a quarter and rooms replaced under the copy go through the core (P-2446)', async (assert) => {
    if (!(await python())) return SKIP; const { compare } = D.require('data/alike-parts'); const start = D.require('tests/fixtures/flat-house').start; const walls = (now, plan = 'Plan 1') => names(now.storey(plan).axes.filter((o) => /Wall/.test(o.type)));
    const bath = await through(assert, start);
    try {
      const now = await lays(assert, bath, ['1103'], (x) => { x.set('shell', true); x.click(30, 0); }, 'the bathroom'); const list = wholes(now); assert.equal(list.length, 2); const [row] = compare(now.facts, list[0]); assert.ok(row.found && row.alike, JSON.stringify(row));
      const parts = names(D.require('data/model-wholes').within(D.require('data/model-wholes').indexOf(now.facts.read), list[1]).map((id) => ({ name: now.facts.nodes[id].n }))); assert.ok(parts.includes('i2') && parts.includes('WC') && !parts.includes('Skilje') && !parts.includes('Korr'), 'its light walls and its fixture, not the building\'s: ' + parts);
      const room = now.storey('Plan 1').outlines.filter((o) => o.type === 'IfcSpace').map((o) => o.name).sort(); assert.equal(room.length, 4); assert.equal(new Set(room).size, 4, 'a number of its own');
    } finally { await bath.done(); }
    const turned = await through(assert, start);
    try {
      const now = await lays(assert, turned, FLAT, (x) => { x.set('angle', 90); x.click(30, 0); assert.ok(x.line('said.1') || x.line('said.2'), 'what is missing there is said'); }, 'turned'); const list = wholes(now); const [row] = compare(now.facts, list[0]); assert.ok(row.found && row.alike && !row.mirrored, JSON.stringify(row));
      const i2 = now.storey('Plan 1').axes.filter((o) => o.name === 'i2').map((o) => o.pts.map((p) => p.slice(0, 2).map((v) => Math.round(v * 100) / 100))); assert.equal(i2.length, 2); const far = i2.find((p) => p[0][0] > 20); assert.ok(Math.abs(far[0][0] - far[1][0]) < 0.001 && Math.abs(far[0][0] - 27) < 0.02, 'a wall along x stands along y: ' + JSON.stringify(far));
      assert.deepEqual(walls(now), walls(await read(start)).concat(['i1', 'i2']).sort(), 'no wall of the building made there');
    } finally { await turned.done(); }
    const over = await through(assert, start);
    try {
      await over.put(over.steps([['create_spaces', { storey: 'Plan 2', rooms: [{ at: [4, 3], index: null, name: '1290', long_name: 'Kontor' }, { at: [12, 3], index: null, name: '1291', long_name: null }], height: null }]]), 'the rooms there');
      const up = (x) => { x.set('where', 'same'); const on = x.q('[data-flat-storey="Plan 2"]'); on.checked = true; on.dispatchEvent(new Event('change')); x.press('lay'); };
      const now = await lays(assert, over, FLAT, (x) => { up(x); assert.ok(x.error().includes('1290'), 'the room there is named: ' + x.error()); assert.equal(x.cs.ops.length, 0); x.set('replace', true); x.press('lay'); }, 'the room replaced');
      assert.deepEqual(now.storey('Plan 2').outlines.filter((o) => o.type === 'IfcSpace').map((o) => o.name).sort(), ['1201', '1202', '1203', '1291'], 'the one under the copy gone, the one beside left'); assert.deepEqual(walls(now, 'Plan 2'), walls(await read(start), 'Plan 2').concat(['i1', 'i2']).sort(), 'no wall taken away');
    } finally { await over.done(); }
    return 'ok';
  }, 600000);
  test('flat: with Python a door that only a mirrored copy has is gone with its opening after Uppdatera lika (P-2446)', async (assert) => {
    if (!(await python())) return SKIP; await ready(); await D.ensure(['engines', 'model-new', 'import'], () => null); const text = D.require('tests/fixtures/flat-house').laid(); const file = await read(text, true); const [a, b] = ['Lgh A 1', 'Lgh A 2'].map((n) => file.idOf(n, 'IfcElementAssembly'));
    const w = D.require('ai/write-tools'); const cs = w.create('alike'); let ds = ''; const mode = D.require('ui/bearbeta/whole-mode').create({ key: () => 'flat', read: () => file.facts.read, load: async () => file.facts.read, may: () => true, chosen: () => [a], choose() {}, add: async (tool, args) => w.call(cs, tool, args), form() {}, refOf: (id) => id, busy: () => false, pane: () => null, show() {}, changed() {}, alike: () => ({ key: 'one', read: async () => file.facts }) });
    try {
      const run = mode.run('alike', [a]); (await waitFor(() => /** @type {any} */ (document.querySelector('dialog[open] [data-alike-ok]')), 5000, 'the dialog')).querySelector('button').click(); assert.equal(await run, true);
      ds = (await D.require('io/import').run(new File([text], 'lagenhet.ifc'), { format: 'model' }, null, 'Lägenheten')).id; const out = await D.require('data/ifc-ops').previewChangeset(ds, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings));
      const now = await read(new TextDecoder().decode(out.bytes), true); assert.deepEqual(Object.values(now.facts.nodes).filter((n) => n.n === 'Egen dörr').map((n) => n.c), [], 'neither the door nor its opening');
      const [row] = D.require('data/alike-parts').compare(now.facts, a); assert.deepEqual([row.id, row.mirrored, row.alike], [b, true, true], JSON.stringify(row)); assert.equal(now.storey('Plan 1').outlines.filter((o) => /Door/.test(o.type)).length, file.storey('Plan 1').outlines.filter((o) => /Door/.test(o.type)).length - 1, 'the other doors stand');
    } finally { mode.destroy(); if (ds) await D.require('data/datasets').remove(ds).catch(() => {}); }
    return 'ok';
  }, 300000);

  /** The file with a constituent set on one part and a profile set on another. @param {string} text @param {number} parts @param {number} profiled @param {string} [first] the first constituent's material */
  const mixed = (text, parts, profiled, first = 'Gips') => text.replace(/ENDSEC;(\s*END-ISO)/, [`#995000=IFCMATERIAL('${first}',$,$);`, "#995001=IFCMATERIAL('Trä',$,$);", "#995002=IFCMATERIALCONSTITUENT('Skiva',$,#995000,0.3,$);", "#995003=IFCMATERIALCONSTITUENT('Regel',$,#995001,0.7,$);", "#995004=IFCMATERIALCONSTITUENTSET('Lätt vägg',$,(#995002,#995003));", `#995005=IFCRELASSOCIATESMATERIAL('2FlatMix00000000000001',$,$,$,(#${parts}),#995004);`,
    "#995010=IFCMATERIAL('Stål',$,$);", "#995011=IFCRECTANGLEPROFILEDEF(.AREA.,'P100',$,0.1,0.05);", "#995012=IFCMATERIALPROFILE('Stomme',$,#995010,#995011,$,$);", "#995013=IFCMATERIALPROFILESET('Profiler',$,(#995012),$);", `#995014=IFCRELASSOCIATESMATERIAL('2FlatMix00000000000002',$,$,$,(#${profiled}),#995013);`].join('\n').replace(/[åäö]/g, (c) => `\\X2\\00${c.charCodeAt(0).toString(16).toUpperCase()}\\X0\\`) + '\nENDSEC;$1');
  /** Uppdatera lika through Helhet, as a person does it. @param {any} assert @param {any} now @param {number} chosenOne @returns {Promise<any[]>} the steps */
  async function updated(assert, now, chosenOne) {
    const steps = /** @type {any[]} */ ([]); const mode = D.require('ui/bearbeta/whole-mode').create({ key: () => 'flat', read: () => now.facts.read, load: async () => now.facts.read, may: () => true, chosen: () => [chosenOne], choose() {}, add: async (/** @type {string} */ tool, /** @type {any} */ args) => { steps.push([tool, args]); return { ok: true, description: 'steget' }; }, form() {}, refOf: (/** @type {number} */ id) => id, busy: () => false, pane: () => null, show() {}, changed() {}, alike: () => ({ key: 'one', read: async () => now.facts }) });
    try { const run = mode.run('alike', [chosenOne]); /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open] [data-alike-ok]'), 20000, 'the dialog')).querySelector('button').click(); assert.equal(await run, true); } finally { mode.destroy(); } return steps;
  }

  test('flat: with Python copies at other angles, turned and mirrored at once, with constituents and profiles, are alike and are updated (P-2496)', async (assert) => {
    if (!(await python())) return SKIP; const { compare } = D.require('data/alike-parts'); const start = D.require('tests/fixtures/flat-house').start; const plain = await read(start);
    const file = await through(assert, mixed(start, plain.idOf('i2', 'IfcWall'), plain.idOf('i1', 'IfcWall'))); const wayOf = (/** @type {number[][]} */ p) => ((Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]) * 180) / Math.PI + 360) % 180;
    try {
      const own = plain.storey('Plan 1').axes.find((/** @type {any} */ o) => o.name === 'i2'); let now = /** @type {any} */ (null); const laid = [[30, false, 40], [90, true, 70], [217.5, true, 100]];
      for (const [angle, mirror, x0] of /** @type {Array<[number, boolean, number]>} */ (laid)) now = await lays(assert, file, FLAT, (x) => { x.set('angle', angle); x.set('mirror', mirror); x.click(x0, 0); }, `${angle} ${mirror}`);
      const list = wholes(now); assert.equal(list.length, 4); const first = list.find((id) => inside(now, id, 'i2') === own.id) || list[0]; const rows = compare(now.facts, first); assert.deepEqual(rows.map((r) => [r.found, r.alike, r.mirrored]).sort(), [[true, true, false], [true, true, true], [true, true, true]], JSON.stringify(rows));
      const ways = now.storey('Plan 1').axes.filter((/** @type {any} */ o) => o.name === 'i2').map((/** @type {any} */ o) => Math.round(wayOf(o.pts) * 10) / 10).sort((/** @type {number} */ p, /** @type {number} */ q) => p - q); assert.deepEqual(ways, [0, 30, 37.5, 90], 'as each was turned');
      const stuff = (/** @type {any} */ f, /** @type {number} */ id, /** @type {string} */ n) => f.facts.like.stuff[inside(f, id, n)]; for (const id of list) { assert.ok(/CONSTITUENTSET/.test(stuff(now, id, 'i2')[0]) && /Gips/.test(stuff(now, id, 'i2')[0]), 'the constituents: ' + stuff(now, id, 'i2')); assert.ok(/PROFILESET/.test(stuff(now, id, 'i1')[0]), 'the profiles: ' + stuff(now, id, 'i1')); }
      // The wall chosen moves in the original: every copy follows, each its own way.
      now = await file.put(file.steps([['transform_elements', { ids: [inside(now, first, 'i2')], dx: 0, dy: 0.5, dz: 0 }]]), 'moved'); assert.deepEqual(compare(now.facts, first).map((r) => [r.found, r.alike, r.moved.concat(r.changed).map((/** @type {any} */ p) => p.name).sort()]), rows.map(() => [true, false, ['D2', 'i2']]), 'the wall and the door in it');
      now = await file.put(file.steps(await updated(assert, now, first)), 'updated'); const after = compare(now.facts, first); assert.deepEqual(after.map((r) => [r.found, r.alike]), rows.map(() => [true, true]), JSON.stringify(after)); for (const id of list) assert.ok(/CONSTITUENTSET/.test(stuff(now, id, 'i2')[0]) && /PROFILESET/.test(stuff(now, id, 'i1')[0]), 'the materials stand');
    } finally { await file.done(); }
    return 'ok';
  }, 900000);

  test('flat: with Python twenty-four copies of a flat are laid in one change, compared in a moment and updated together (P-2496)', async (assert) => {
    if (!(await python())) return SKIP; const { compare } = D.require('data/alike-parts'); const file = await through(assert, D.require('tests/fixtures/flat-house').start);
    try {
      let now = await lays(assert, file, FLAT, (x) => { for (let i = 0; i < 24; i++) x.click(30 + (i % 6) * 12, Math.floor(i / 6) * 14); }, 'all of them'); const list = wholes(now); assert.equal(list.length, 25); const first = list.find((id) => now.storey('Plan 1').axes.some((/** @type {any} */ o) => o.id === inside(now, id, 'i2') && o.pts[0][0] < 9)); assert.ok(first, 'the original');
      const t0 = performance.now(); const rows = compare(now.facts, /** @type {number} */ (first)); const ms = Math.round(performance.now() - t0); D.log('flat', `24 copies compared in ${ms} ms`); assert.ok(rows.length === 24 && rows.every((r) => r.found && r.alike), JSON.stringify(rows.filter((r) => !r.alike)).slice(0, 600)); assert.ok(ms < 3000, ms + ' ms');
      const rooms = now.storey('Plan 1').outlines.filter((/** @type {any} */ o) => o.type === 'IfcSpace').map((/** @type {any} */ o) => o.name); assert.deepEqual([rooms.length, new Set(rooms).size], [75, 75], 'every room a number of its own');
      now = await file.put(file.steps([['transform_elements', { ids: [inside(now, first, 'i2')], dx: 0, dy: 0.5, dz: 0 }]]), 'moved'); now = await file.put(file.steps(await updated(assert, now, /** @type {number} */ (first))), 'updated'); const after = compare(now.facts, /** @type {number} */ (first)); assert.ok(after.length === 24 && after.every((r) => r.found && r.alike), JSON.stringify(after.filter((r) => !r.alike)).slice(0, 600));
    } finally { await file.done(); }
    return 'ok';
  }, 900000);

  test('flat: with Python the steps go through the core, sound after each of them, with the doors turned and no room twice (P-2446)', async (assert) => {
    if (!(await python())) return SKIP; await ready(); await D.ensure(['engines', 'model-new', 'import'], () => null); const text = D.require('tests/fixtures/flat-house').start; const io = D.require('data/ifc-ops'); const w = D.require('ai/write-tools'); const { bridge } = D.require('data/python-bridge'); const made = /** @type {string[]} */ ([]);
    const load = async (bytes) => { const { id } = await D.require('io/import').run(new File([bytes], 'lagenhet.ifc'), { format: 'model' }, null, 'Lägenheten'); made.push(id); return id; };
    const faults = async (id) => (await bridge.ifcTool(id, 'validate', {})).rows.map((r) => String(r[4])).sort();
    try {
      const ds = await load(text); const before = await faults(ds);
      for (const mirror of [true, false]) {
        const x = await toolOf(text); let bytes = /** @type {any} */ (null);
        try {
          x.set('from', String(x.file.facts.zones[0].id));
          if (mirror) { x.set('corner', 'se'); x.set('mirror', true); x.click(8, 0); } else { x.set('where', 'same'); const other = x.q('[data-flat-storey="Plan 2"]'); other.checked = true; other.dispatchEvent(new Event('change')); x.press('lay'); }
          assert.equal(x.error(), ''); const all = x.cs.ops.slice();
          for (let n = 1; n <= all.length; n++) {
            x.cs.ops.length = 0; x.cs.ops.push(...all.slice(0, n)); const out = await io.previewChangeset(ds, w.toModel(x.cs), { changesetId: x.cs.id });
            assert.equal(out.report.errors || 0, 0, `${all[n - 1].tool}: ${JSON.stringify(out.report.findings)}`); bytes = out.bytes;
          }
        } finally { x.done(); }
        const id = await load(bytes); assert.deepEqual(await faults(id), before, 'no fault that was not there before');
        const got = await read(new TextDecoder().decode(bytes), true); const here = got.storey(mirror ? 'Plan 1' : 'Plan 2'); const rooms = here.outlines.filter((o) => o.type === 'IfcSpace').map((o) => o.name).sort();
        assert.deepEqual(rooms, mirror ? FLAT.concat(['1111', '1112', '1113']) : ['1201', '1202', '1203']); assert.equal(here.axes.filter((o) => /Wall/.test(o.type)).length, mirror ? 10 : 8, 'two inner walls more, no wall of the building twice');
        assert.deepEqual(got.facts.zones.map((z) => z.rooms.length), [3, 3], 'a zone of its own'); const doors = here.outlines.filter((o) => o.name === 'Entre'); assert.equal(doors.length, mirror ? 2 : 1);
        if (mirror) assert.deepEqual(doors.map((o) => got.facts.hands[o.id]).sort(), ['SINGLE_SWING_LEFT', 'SINGLE_SWING_RIGHT'], 'the entrance\'s hinge on the other side');
        const asm = Object.keys(got.facts.nodes).filter((k) => got.facts.nodes[k].c === 'IfcElementAssembly').map(Number); assert.equal(asm.length, 2); const [row] = D.require('data/alike-parts').compare(got.facts, asm[0]); assert.deepEqual([row.found, row.mirrored, row.lost, row.added, row.moved], [true, mirror, [], [], []], JSON.stringify(row));
      }
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 600000);
})();
