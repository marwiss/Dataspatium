// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what else follows when a road or a track is drawn anew after its line (P-2244): a turnout's diverging track (data/turnout-redraw),
 * a redraw that one change does not hold (data/redraw-rounds), markings a line has left behind (data/marking-past) and what a junction becomes
 * by its roads' new course (data/junction-redraw).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['ai', 'bearbeta', 'step', 'road', 'junction', 'recipes', 'import'], () => null);
  const near = (/** @type {number} */ a, /** @type {number} */ b, e = 0.001) => Math.abs(a - b) <= e;
  const drafts = () => D.require('data/alignment-draft');

  test('redraw: a turnout\'s diverging track comes along with the track, with its place, direction and slope from the main track', async (assert) => {
    await ready(); const step = D.require('data/ifc-step'); const text = await D.require('tests/fixtures/turnout-fixture').text(); const key = 'turnout:' + text.length; const bytes = async () => new TextEncoder().encode(text);
    const { alignments } = await step.details('alignments', key, bytes); const [main, branch] = alignments; const things = await step.details('followers', key, bytes, main.id);
    // The assembly says that it is a turnout by its type alone.
    const [x] = things.turnouts; assert.deepEqual([things.turnouts.length, x.name, new Set(x.runs.map((/** @type {any} */ r) => r.line)).size, x.runs.filter((/** @type {any} */ r) => /TRACKELEMENT/i.test(r.cls)).length], [1, 'Växel 1', 2, 1]);
    const lines = new Map(alignments.map((/** @type {any} */ a) => [a.id, { ref: a.guid, was: drafts().lineOf(drafts().draftOf(a)), now: drafts().lineOf(drafts().draftOf(a)), draft: drafts().draftOf(a) }])); const T = D.require('data/turnout-redraw'); const lineAt = (/** @type {number} */ id) => lines.get(id) || null;
    assert.equal(T.off(x, lineAt), null, 'it lies right');
    const over = (/** @type {number} */ id, /** @type {any} */ more) => { const had = lines.get(id); lines.set(id, Object.assign({}, had, { now: drafts().lineOf(Object.assign({}, had.draft, more)) })); }; const plan = (/** @type {any} */ a, t = things) => D.require('data/road-redraw').plan({ ref: a.guid, was: lines.get(a.id).was, now: lines.get(a.id).now, before: [], events: [], things: t, id: a.id, lineAt });
    over(main.id, { start: [90, 70], direction: 25, start_height: 8, vertical: [{ type: 'gradient', length: null, start_gradient: -0.02, end_gradient: null }] });
    const got = plan(main); assert.deepEqual([got.steps.map((/** @type {any} */ y) => y.tool), got.follows, got.stays], [['edit_alignment'], [{ kind: 'turnout', name: 'Växel 1', id: x.id }], []]); const { args } = got.steps[0]; const d = 10 * Math.PI / 180;
    assert.ok(args.id === branch.guid && near(args.start[0], 90 + 10 * Math.cos(2.5 * d)) && near(args.start[1], 70 + 10 * Math.sin(2.5 * d)) && near(args.direction, 25, 1e-6) && near(args.start_height, 7.8), JSON.stringify(args));
    const w = D.require('ai/write-tools'); const cs = w.create('turnout-redraw'); const out = w.call(cs, 'edit_alignment', args); assert.ok(!out.error, String(out.error));
    // Without the main track's rails its old place tells where the front joint is, and with the step taken there is nothing left.
    const bare = Object.assign({}, x, { runs: x.runs.filter((/** @type {any} */ r) => r.line !== main.id || /TRACKELEMENT/i.test(r.cls)) }); const same = /** @type {any} */ (T.off(bare, lineAt)).args; assert.ok(near(same.start[0], args.start[0]) && near(same.start_height, args.start_height), JSON.stringify(same));
    // The same when the main track was changed in an earlier session, so that the file no longer has where it lay (P-2329).
    const earlier = (/** @type {number} */ id) => { const y = lineAt(id); return id === main.id ? Object.assign({}, y, { was: y.now }) : y; }; const late = /** @type {any} */ (T.off(bare, earlier)).args; assert.ok(late && near(late.start[0], args.start[0], 0.003) && near(late.start[1], args.start[1], 0.003) && near(late.start_height, args.start_height), JSON.stringify(late)); assert.equal(T.off(Object.assign({}, bare, { runs: bare.runs.filter((/** @type {any} */ r) => r.line === main.id || r.from < 1) }), earlier).why, 'turnout', 'with no rail broken for the frog it is not guessed');
    over(branch.id, args.vertical ? { start: args.start, direction: args.direction, start_height: args.start_height, vertical: args.vertical } : {}); assert.equal(T.off(x, lineAt), null, 'done'); assert.deepEqual(plan(branch).stays, [], 'the diverging track\'s own plan has nothing to say');
    // Where a turnout cannot lie the reason is given, and a track that goes on elsewhere is left.
    over(main.id, { horizontal: [{ type: 'arc', length: 120, start_radius: 400, end_radius: 400 }] }); assert.deepEqual(plan(main).stays.map((/** @type {any} */ y) => [y.why, y.distance]), [['turnout.curved', 10]]); over(main.id, { horizontal: [{ type: 'line', length: 30, start_radius: null, end_radius: null }] }); assert.equal(plan(main).stays[0].why, 'turnout.short');
    over(main.id, { start: [90, 70] }); over(branch.id, { horizontal: lines.get(branch.id).draft.horizontal.concat({ type: 'line', length: 200, start_radius: null, end_radius: null }) }); assert.equal(plan(main).stays[0].why, 'turnout.long');
    // Asked for, it comes along whole with its own profile, where that slopes as the main track does.
    over(main.id, { start: [90, 70] }); const lone = T.off(x, lineAt, main.id, true); const kept = /** @type {any} */ (lone).args; assert.ok(kept && kept.vertical === null && near(kept.start[0], 100) && near(kept.start[1], 70), JSON.stringify(lone));
    over(main.id, { start: [90, 70], vertical: [{ type: 'gradient', length: null, start_gradient: 0.03, end_gradient: null }] }); assert.equal(/** @type {any} */ (T.off(x, lineAt, main.id, true)).why, 'turnout.slope');
    // Nothing of the turnout swept along the main track: the line that something of it is placed along is the main track.
    lines.set(branch.id, Object.assign({}, lines.get(branch.id), { now: lines.get(branch.id).was })); over(main.id, { start: [90, 70] }); const alone = Object.assign({}, x, { runs: x.runs.filter((/** @type {any} */ r) => r.line !== main.id) }); assert.ok(near(/** @type {any} */ (T.off(alone, lineAt, main.id)).args.start[1], 70)); assert.equal(/** @type {any} */ (T.off(alone, lineAt, branch.id)).main, null);
    // A check rail says nothing of where the turnout begins (P-2208), and a turnout along several lines of which one cannot be read stays.
    const guarded = Object.assign({}, x, { runs: x.runs.concat({ cls: 'IFCRAIL', kind: 'CHECKRAIL', line: main.id, from: 0, to: 119 }) }); assert.deepEqual(T.off(guarded, lineAt, main.id), T.off(x, lineAt, main.id)); assert.deepEqual(T.off(Object.assign({}, x, { runs: x.runs.concat({ cls: 'IFCRAIL', kind: 'RAIL', line: -1, from: 0, to: 1 }) }), lineAt, main.id), { main: null, why: 'turnout.scissors' });
    const { t } = D.require('ui/i18n'); for (const why of ['short', 'flat', 'curved', 'bent', 'canted', 'long', 'slope', 'scissors', 'tracks']) assert.ok(t('model.edit.lineredraw.why.turnout.' + why, { d: '1' }) !== 'model.edit.lineredraw.why.turnout.' + why, why);
    return 'ok';
  }, 60000);

  /** The changed road of the fixture, as the tool reads it. */
  async function road() {
    const { text } = D.require('tests/fixtures/changed-road-fixture'); const bytes = async () => new TextEncoder().encode(text); const step = D.require('data/ifc-step'); const key = 'redraw-follow:' + text.length; const { alignments: [a] } = await step.details('alignments', key, bytes); return { a, things: await step.details('followers', key, bytes, a.id) };
  }

  test('redraw: what one change does not hold is given in rounds, and nothing is moved twice', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const { a, things } = await road(); const copy = (/** @type {any} */ v) => JSON.parse(JSON.stringify(v)); const rounds = D.require('data/redraw-rounds'); let key = 'rounds:1'; let ops = /** @type {any[]} */ ([]); let line = a;
    // Many posts, each at a distance of its own from the road, so that each asks for a step.
    let file = copy(things); for (let i = 0; i < 230; i++) file.placed.push({ id: 9000 + i, guid: 'post-' + i, cls: 'IfcSign', name: 'Post', distance: 60 + i * 0.2, lateral: 4 + i * 0.001, vertical: 0, rotation: 0, follow: 'plan' });
    const start = copy(file); const s = /** @type {any} */ ({ tool: 'lineredraw', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const added = /** @type {any[][]} */ ([]); let drawn = () => {}; const read = () => new Promise((r) => { drawn = () => r(null); });
    const kit = { s, options: { schema: () => 'IFC4X3_ADD2', ops: () => ops, marked: () => [], alongLine: () => ({ key, lines: async () => [line], things: async () => file }) }, add: () => true, addAll: (/** @type {any[]} */ list) => { added.push(list); ops = ops.concat(list.map((x) => Object.assign({ tool: x.tool }, x.args))); return true; }, storeyArg: () => null, render() { drawn(); }, toModel: (/** @type {number[]} */ p) => p, fromModel: (/** @type {number[]} */ p) => p, num: () => null, optionalNumber: () => null, textField: () => null };
    const { lineredraw: tool } = D.require('ui/bearbeta/line-tools').create(kit); const said = () => tool.fields().map((/** @type {any} */ x) => x.textContent || '').join(' ');
    /** The file after the steps. */
    const carried = () => {
      for (const op of ops) {
        const x = (/** @type {any[]} */ list, /** @type {any} */ id) => list.find((y) => y.id === id || y.guid === id);
        if (op.tool === 'edit_sections') { const y = x(file.swept, op.id); y.sections = op.sections.map((/** @type {any} */ c) => ({ at: c.distance, points: c.outline.map((/** @type {number[]} */ p) => [p[0] + y.off[0], p[1] + y.off[1]]) })); }
        else if (op.tool === 'place_along') op.ids.forEach((/** @type {any} */ id, /** @type {number} */ i) => Object.assign(x(file.placed, id), { distance: op.distance + i * (op.spacing || 0), lateral: op.offset_lateral, vertical: op.offset_vertical }));
        else if (op.tool === 'edit_surface_feature') x(file.features, op.id).faces = op.faces; else if (op.tool === 'remove_properties') Object.assign(x(file.pavements, op.id || op.ids[0]), { width: null, slope: null });
      }
      ops = []; file = copy(file); key = 'rounds:' + (Number(key.split(':')[1]) + 1);
    };
    let wait = read(); said(); await wait; const whole = said(); const n = 230 + 10; assert.ok(whole.includes(t('model.edit.lineredraw.rounds', { n: String(n), max: '200', now: '200' })), whole);
    tool.end(); assert.equal(s.error, ''); assert.equal(added[0].length, 200); assert.equal(added[0][0].tool, 'edit_sections', 'the surface first'); assert.ok(rounds.any(key)); tool.end(); assert.equal(s.error, t('model.edit.lineredraw.room', { n: String(n - 200), max: '200' })); assert.equal(added.length, 1);
    assert.ok(!said().includes(t('model.edit.lineredraw.rounds', { n: String(n - 200), max: '200', now: '0' })), 'no first 0 changes'); assert.ok(said().includes(t('model.edit.lineredraw.room', { n: String(n - 200), max: '200' })), said());
    carried(); wait = read(); said(); await wait; assert.ok(said().includes(t('model.edit.lineredraw.rest', { n: String(n - 200) })), said()); assert.equal(tool.waits(), true, 'the rest is offered');
    // The line changed anew meanwhile: the rest first.
    ops = [{ tool: 'edit_alignment', id: a.guid, start: [100, 60] }]; tool.end(); assert.equal(s.error, t('model.edit.lineredraw.why.rest', { d: '' })); ops = []; s.error = '';
    tool.end(); assert.equal(s.error, ''); assert.equal(added[1].length, n - 200); carried(); wait = read(); said(); await wait; assert.ok(said().includes(t('model.edit.lineredraw.nothing')), said()); assert.equal(rounds.any(key), false, 'nothing is remembered any more');
    // Each post has moved as far as the road's edge there, once.
    const all = added.flat().filter((x) => x.tool === 'place_along').flatMap((x) => x.args.ids); assert.equal(new Set(all).size, all.length); const once = D.require('data/road-redraw').plan({ ref: a.guid, was: D.require('data/alignment').lineOf(a), now: D.require('data/alignment').lineOf(a), before: a.events, events: a.events, things: start });
    for (const y of once.steps.filter((/** @type {any} */ x) => x.tool === 'place_along' && x.args.ids.length === 1)) assert.ok(near(file.placed.find((/** @type {any} */ x) => x.id === y.args.ids[0]).lateral, y.args.offset_lateral, 1e-6), String(y.args.ids));
    line = a; return 'ok';
  }, 60000);

  test('redraw: markings that a line left behind are found by the copies from before, and painted where the road is', async (assert) => {
    await ready(); const { a, things } = await road(); const P = D.require('data/marking-past'); const R = D.require('data/road-redraw'); const A = D.require('data/alignment'); const old = A.lineOf(a);
    const later = JSON.parse(JSON.stringify(a)); for (const g of later.horizontal) g.y += 2; const now = A.lineOf(later); const files = /** @type {Record<string, any>} */ ({ before: a, after: later });
    // The road as its line says, so that the change of the line is alone.
    const even = Object.assign({}, things, { pavements: [] }); const ask = async (/** @type {string} */ what, /** @type {string} */ key) => (what === 'alignments' ? { alignments: [files[key.split('-')[0]]] } : even); const copy = (/** @type {string} */ key) => ({ key, bytes: async () => new Uint8Array(1) });
    const find = async (/** @type {string[]} */ keys, line = now) => (await P.find([{ guid: a.guid, line, features: even.features }], keys.map(copy), ask)).past.get(a.guid);
    const past = await find(['after-1', 'before-2', 'before-3']); assert.deepEqual(Array.from(past.keys()), even.features.map((/** @type {any} */ x) => String(x.id))); assert.equal((await find(['before-1'], old)).size, 0, 'a line that has not moved'); assert.equal((await find([])).size, 0);
    const o = { ref: a.guid, was: now, now, before: [], events: [], things: even }; const faces = (/** @type {any} */ got) => got.steps.filter((/** @type {any} */ x) => x.tool === 'edit_surface_feature').map((/** @type {any} */ x) => x.args);
    const got = faces(R.plan(Object.assign({ past }, o))); assert.equal(got.length, 2); const low = (/** @type {number[][][]} */ f) => Math.min(...f.flat().map((p) => p[1]));
    for (const y of got) { const was = even.features.find((/** @type {any} */ x) => x.id === y.id).faces; assert.ok(near(low(y.faces), low(was) + 2, 0.01), `${low(y.faces)} ${low(was)}`); }
    // One painted anew since then is left as it is.
    const other = async (/** @type {string} */ what, /** @type {string} */ key) => (what === 'alignments' ? ask(what, key) : Object.assign({}, even, { features: even.features.map((/** @type {any} */ x) => Object.assign({}, x, { faces: x.faces.slice(1) })) }));
    assert.equal((await P.find([{ guid: a.guid, line: now, features: even.features }], [copy('before-1')], other)).past.get(a.guid).size, 0);
    // The server's versions before the one opened, newest first, each fetched when it is read (P-2280).
    const fetched = /** @type {number[]} */ ([]); const link = { document_version_download: { url: 'x' } }; const api = { documentVersions: async () => [1, 4, 3, 2].map((n) => ({ version_index: n, version_number: String(n), links: link })), downloadVersion: async (/** @type {any} */ _c, /** @type {any} */ v) => { fetched.push(v.version_index); return new File([new Uint8Array([v.version_index])], 'a.ifc'); } };
    const served = await D.require('data/model-past').serverCopies(api, {}, { connectorId: 'c', documentId: 'd', versionIndex: 3 }); assert.deepEqual([served.map((/** @type {any} */ y) => y.label), fetched], [['2', '1'], []]); assert.deepEqual([Array.from(/** @type {Uint8Array} */ (await served[0].bytes())), fetched], [[2], [2]]);
    // A copy that cannot be read is passed over.
    const broken = { key: 'x', bytes: async () => { throw new Error('gone'); } }; assert.deepEqual(await P.find([{ guid: a.guid, line: now, features: even.features }], [broken], ask).then((/** @type {any} */ x) => [x.looked, x.past.get(a.guid).size]), [0, 0]);
    return 'ok';
  }, 60000);

  test('redraw: the model\'s file as it was is read out of what can be undone and out of the saved versions', async (assert) => {
    await ready(); const datasets = D.require('data/datasets'); const first = await D.require('tests/fixtures/turnout-fixture').text(); const second = first.replace(/'Sp[^']*r 1'/, "'Track 1'"); assert.ok(second !== first);
    const ds = await D.require('io/import').run(new File([first], 'track.ifc'), { format: 'model' }, null, 'Track');
    try {
      await datasets.snapshot(ds.id, 'First'); await D.require('data/ifc-edit').adopt(ds.id, new TextEncoder().encode(second), { app: 'freecad', description: 'A new name' });
      const copies = await D.require('data/model-past').copies(ds.id); const read = async (/** @type {any} */ x) => new TextDecoder().decode(await x.bytes()).includes("'Track 1'");
      assert.deepEqual(copies.map((/** @type {any} */ x) => /:undo:/.test(x.key)), [true, false]); assert.deepEqual([await read(copies[0]), await read(copies[1]), copies[1].label], [false, false, 'First']); assert.equal(new Set(copies.map((/** @type {any} */ x) => x.key)).size, 2);
    } finally { await datasets.remove(ds.id); }
    return 'ok';
  }, 120000);

  test('redraw: the server is asked for earlier versions by a press of its own, after this computer\'s copies (P-2280)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const { a, things } = await road(); const s = /** @type {any} */ ({ tool: 'lineredraw', chain: [], drawn: [], hover: null, error: '', grid: 0 }); let asked = 0; let drawn = () => {}; const next = () => new Promise((r) => { drawn = () => r(null); }); const same = (/** @type {number[]} */ p) => p;
    const kit = { s, options: { schema: () => 'IFC4X3_ADD2', ops: () => [], marked: () => [], alongLine: () => ({ key: 'far:1', lines: async () => [a], things: async () => things, copies: async () => [], serverCopies: async () => { asked += 1; return []; } }) }, add: () => true, addAll: () => true, storeyArg: () => null, render() { drawn(); }, toModel: same, fromModel: same, num: () => null, optionalNumber: () => null, textField: () => null };
    const { lineredraw: tool } = D.require('ui/bearbeta/line-tools').create(kit); const at = (/** @type {string} */ key) => tool.fields().map((/** @type {any} */ x) => (x.matches(`[data-model-tools-build="lineredraw.${key}"]`) ? x : x.querySelector(`[data-model-tools-build="lineredraw.${key}"]`))).find(Boolean) || null;
    const press = async (/** @type {string} */ key, /** @type {() => boolean} */ until) => { const b = at(key); document.body.appendChild(b); try { b.querySelector('button').click(); } finally { b.remove(); } for (let i = 0; i < 200 && !until(); i++) await new Promise((r) => { setTimeout(r, 25); }); };
    const wait = next(); at('look'); await wait; assert.ok(at('look') && !at('far'), 'this computer\'s copies first'); await press('look', () => !!at('far')); assert.equal(at('look.said').textContent, t('model.edit.lineredraw.look.nocopies')); assert.equal(asked, 0, 'not asked by itself');
    await press('far', () => !!at('far.said')); assert.equal(asked, 1); assert.equal(at('far.said').textContent, t('model.edit.lineredraw.far.nocopies')); assert.equal(s.error, '');
    return 'ok';
  }, 60000);

  test('redraw: a long button in a narrow panel breaks its text instead of being cut', async (assert) => {
    await ready(); const { h } = D.require('ui/base'); const basic = D.require('ui/basic');
    for (const cls of ['dm-model-tool-fields', 'dm-row-wrap']) {
    const pane = h('div', { style: 'width: 240px; overflow: auto' }, h('div', { class: cls }, basic.button({ label: 'Nach zurückgebliebenen Markierungen im Modell suchen', icon: 'history', size: 'sm' }), basic.button({ label: 'Neu', size: 'sm' })));
    document.body.appendChild(pane);
    try {
      const [long, short] = Array.from(pane.querySelectorAll('button')).map((b) => b.getBoundingClientRect()); const edge = pane.getBoundingClientRect().right;
      assert.ok(pane.scrollWidth <= pane.clientWidth, `${pane.scrollWidth} > ${pane.clientWidth}`); assert.ok(long.right <= edge + 0.5, `${long.right} > ${edge}`);
      assert.ok(long.height > short.height || long.width > short.width); assert.ok(short.top >= long.bottom, 'the next one lies below');
    } finally { pane.remove(); }
    }
    return 'ok';
  });

  test('redraw: a junction is found by its roads and its corners, and reckoned anew by their new course', async (assert) => {
    await ready(); const J = D.require('data/junction'); const X = D.require('data/junction-redraw'); const def = (/** @type {number[]} */ start, /** @type {number} */ direction, /** @type {number} */ length, /** @type {number} */ z, /** @type {number} */ g) => drafts().lineOf({ start, direction, horizontal: [{ type: 'line', length }], start_height: z, vertical: [{ type: 'gradient', length: null, start_gradient: g }], cant: [], referents: [] });
    const [main, side] = [def([0, 0], 0, 200, 10, 0.01), def([100, 0], 90, 80, 11, 0.015)]; const wide = (/** @type {number} */ w) => ({ base: 0, left: { w: w / 2, fall: 0.025 }, right: { w: w / 2, fall: 0.025 } });
    const draw = (/** @type {any} */ m, /** @type {any} */ s, width = 7) => J.junctionOf({ main: m, side: s, at: J.crossing(m, s), mainWidth: width, sideWidth: 6, mainFall: 0.025, sideFall: 0.025, radius: 12.5 });
    const layersOf = (/** @type {any} */ got) => got.mouths.flatMap((/** @type {any} */ m, /** @type {number} */ i) => [0, 0.05, 0.2].map((down) => ({ guid: `layer ${i} ${down}`, plumb: true, points: (down ? J.lowered(m.surface, down) : m.surface).points })).concat([0, 1].map((k) => ({ guid: `kerb ${i} ${k}`, plumb: true, points: J.kerbOf(m, k, 0.15, 0.12).surface.points }))));
    const at = J.crossing(main, side); const read = { part: { guid: 'part' }, marks: [{ line: 2, at: at.side }, { line: 1, at: at.main }], layers: layersOf(draw(main, side)) };
    const lines = (/** @type {any} */ m, /** @type {any} */ s, width = 7) => (/** @type {number} */ id) => (id === 1 ? { ref: 'Main', was: main, now: m, road: () => wide(7), said: () => wide(width) } : { ref: 'Side', was: side, now: s, road: () => wide(6), said: () => wide(6) });
    const found = X.found(read, lines(main, side)); assert.deepEqual([found.main, found.side, found.radius, found.parts.map((/** @type {any} */ x) => (x.corner === undefined ? x.down : [x.corner, x.width, x.up]))], [1, 2, 12.5, [0, 0.05, 0.2, [0, 0.15, 0.12], [1, 0.15, 0.12]]]); assert.deepEqual(X.redo(read, lines(main, side)).steps, [], 'nothing has moved');
    // Another course and other widths: every layer is the one that the junction's own tool would draw there, in place.
    const [m2, s2] = [def([0, 1], 0.5, 200, 10.4, 0.005), side]; const got = X.redo(read, lines(m2, s2, 8)); const want = layersOf(draw(m2, s2, 8)); const edits = got.steps.filter((/** @type {any} */ x) => x.tool === 'edit_surface_layer');
    assert.deepEqual(edits.map((/** @type {any} */ x) => x.args.id), want.map((/** @type {any} */ x) => x.guid)); edits.forEach((/** @type {any} */ x, /** @type {number} */ i) => assert.ok(x.args.surface.points.every((/** @type {number[]} */ p, /** @type {number} */ k) => p.every((v, j) => near(v, want[i].points[k][j], 1e-4))), x.args.id)); assert.deepEqual(edits.map((/** @type {any} */ x) => x.args.length !== null), [false, false, false, true, true]);
    const mark = got.steps[got.steps.length - 1]; const there = J.crossing(m2, s2); assert.ok(mark.tool === 'mark_junction' && near(mark.args.lines[0].distance, there.main) && near(mark.args.lines[1].distance, there.side), JSON.stringify(mark.args)); assert.ok(got.ends.length === 2 && got.ends[1].line === 1 && got.ends[1].from !== got.ends[1].was.from, JSON.stringify(got.ends));
    // Roads that no longer meet, one of unlike sides and a layer of another shape are said and not guessed.
    assert.equal(X.redo(read, lines(def([0, 300], 0, 200, 10, 0), side)).why, 'junction.apart'); const skew = Object.assign(wide(7), { right: { w: 4, fall: 0.025 } }); assert.equal(X.found(read, (/** @type {number} */ id) => Object.assign(lines(main, side)(id), id === 1 ? { road: () => skew } : {})).why, 'junction.uneven');
    assert.equal(X.found(Object.assign({}, read, { layers: read.layers.concat({ guid: 'x', plumb: true, points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] }) }), lines(main, side)).why, 'junction.other');
    // What the file tells of a junction the core has written.
    const text = await D.require('tests/fixtures/junction-fixture').text(1); const bytes = async () => new TextEncoder().encode(text); const step = D.require('data/ifc-step'); const { alignments } = await step.details('alignments', 'jr:' + text.length, bytes); const things = await step.details('followers', 'jr:' + text.length, bytes, alignments[0].id);
    const file = await step.details('crossing', 'jr:' + text.length, bytes, things.junctions[0].id); assert.deepEqual([file.part.name, file.part.round, file.marks.length, file.others, file.layers.map((/** @type {any} */ x) => x.cls).sort()], ['Korsning 1', false, 2, 0, ['IfcCourse', 'IfcCourse', 'IfcCourse', 'IfcKerb', 'IfcKerb']]); assert.ok(file.layers.every((/** @type {any} */ x) => x.triangles.length && x.triangles.flat().every((/** @type {number} */ i) => i < x.points.length)));
    return 'ok';
  }, 60000);

  test('redraw: a junction with traffic islands is found with their measures, and the islands are reckoned anew with it (P-2315)', async (assert) => {
    await ready(); const J = D.require('data/junction'); const X = D.require('data/junction-redraw'); const def = (/** @type {number[]} */ start, /** @type {number} */ direction, /** @type {number} */ length, /** @type {number} */ z, /** @type {number} */ g) => drafts().lineOf({ start, direction, horizontal: [{ type: 'line', length }], start_height: z, vertical: [{ type: 'gradient', length: null, start_gradient: g }], cant: [], referents: [] });
    const wide = (/** @type {number} */ w) => ({ base: 0, left: { w: w / 2, fall: 0.025 }, right: { w: w / 2, fall: 0.025 } }); const [main, moved, tee, cross] = [def([0, 0], 0, 200, 10, 0.01), def([0, 1], 0.5, 200, 10.4, 0.005), def([100, 0], 90, 80, 11, 0.015), def([100, -70], 90, 140, 10, 0.015)]; const whole = { width: 2, length: 12, gap: 2, lane: null, taper: 15 };
    for (const [side, island, kerb, radius] of /** @type {Array<[any, any, number, number]>} */ ([[tee, whole, 0.12, 12.5], [tee, Object.assign({}, whole, { lane: 4.5, taper: 22.5, gap: 1.25 }), 0.12, 12], [cross, whole, 0, 12], [tee, Object.assign({}, whole, { length: 5 }), 0.12, 30]])) {
      const draw = (/** @type {any} */ m) => J.junctionOf({ main: m, side, at: J.crossing(m, side), mainWidth: 7, sideWidth: 6, mainFall: 0.025, sideFall: 0.025, radius, island });
      const layersOf = (/** @type {any} */ got) => got.mouths.flatMap((/** @type {any} */ m, /** @type {number} */ i) => {
        const of = (/** @type {string} */ name, /** @type {string} */ cls, /** @type {any} */ x, /** @type {any} */ more = {}) => Object.assign({ guid: `${name} ${i}`, cls, plumb: true, points: x.points, triangles: x.triangles }, more); const stands = J.islandOf(m, 0.12, kerb); const home = { home: 900 + i };
        return [of('top', 'IfcCourse', m.surface), of('low', 'IfcCourse', J.lowered(m.surface, 0.05)), of('left', 'IfcKerb', J.kerbOf(m, 0, 0.15, 0.1).surface), of('right', 'IfcKerb', J.kerbOf(m, 1, 0.15, 0.1).surface), ...stands.kerbs.map((/** @type {any} */ y, /** @type {number} */ k) => of('stone' + k, 'IfcKerb', y.surface, home)), of('fill', 'IfcEarthworksFill', stands.fill, home)];
      });
      const at = J.crossing(main, side); const read = { part: { guid: 'part' }, marks: [{ line: 2, at: at.side }, { line: 1, at: at.main }], layers: layersOf(draw(main)) }; const lines = (/** @type {any} */ m) => (/** @type {number} */ id) => (id === 1 ? { ref: 'Main', was: main, now: m, road: () => wide(7), said: () => wide(7) } : { ref: 'Side', was: side, now: side, road: () => wide(6), said: () => wide(6) });
      const found = X.found(read, lines(main)); assert.deepEqual([found.why, found.radius, found.island], [undefined, radius, Object.assign({}, island, { kerb })]); assert.deepEqual(X.redo(read, lines(main)).steps, [], 'nothing has moved');
      const want = layersOf(draw(moved)); const edits = X.redo(read, lines(moved)).steps.filter((/** @type {any} */ x) => x.tool === 'edit_surface_layer'); assert.deepEqual(edits.map((/** @type {any} */ x) => x.args.id), want.map((/** @type {any} */ x) => x.guid));
      edits.forEach((/** @type {any} */ x, /** @type {number} */ i) => { assert.ok(x.args.surface.points.length === want[i].points.length && x.args.surface.points.every((/** @type {number[]} */ p, /** @type {number} */ k) => p.every((v, j) => near(v, want[i].points[k][j], 1e-4))), x.args.id); assert.equal(x.args.length !== null, /Kerb/.test(want[i].cls), x.args.id); });
      // An island that somebody has drawn otherwise is said and not guessed.
      const other = Object.assign({}, read, { layers: read.layers.map((/** @type {any} */ x) => (x.guid === 'fill 0' ? Object.assign({}, x, { points: x.points.map((/** @type {number[]} */ p) => [p[0] * 1.01, p[1], p[2]]) }) : x)) }); assert.equal(X.found(other, lines(main)).why, 'junction.other');
    }
    return 'ok';
  }, 60000);

  /** A straight road line. @param {number[]} start @param {number} direction @param {number} length @param {number} z @param {number} g */
  const straight = (start, direction, length, z, g) => drafts().lineOf({ start, direction, horizontal: [{ type: 'line', length }], start_height: z, vertical: [{ type: 'gradient', length: null, start_gradient: g }], cant: [], referents: [] });
  const wideOf = (/** @type {number} */ w) => ({ base: 0, left: { w: w / 2, fall: 0.025 }, right: { w: w / 2, fall: 0.025 } });
  const layer = (/** @type {string} */ name, /** @type {number} */ thick) => ({ key: name, thick, name, material: name, colour: '#888888', category: null, styled: false });
  const WORDS = { mouth: 'Mynning', kerb: 'Kantsten', ring: 'Ring', island: 'Rondell', circle: 'Cirkel', fill: 'Fyllning', traffic: 'Trafikö', paving: 'Yta' };
  /** What Korsning writes of a junction or a roundabout. @param {any} got @param {any[]} lines @param {any} [more] */
  const written = (got, lines, more = {}) => D.require('data/junction-steps').stepsOf(got, Object.assign({ name: 'Rondellen', road: null, roadName: 'Vägen', lines, layers: [layer('Slitlager', 0.05), layer('Bärlager', 0.15)], kerb: { width: 0.12, up: 0.12, height: 0.3 }, island: null, pavement: 'FLEXIBLE', runs: [], words: WORDS },
    got.kind === 'roundabout' ? { ring: ['Slitlager', 'Bärlager'].map((key, i) => { const [w, lean, top, thick] = [got.ring / 2, got.fall * got.ring / 2, i ? -0.05 : 0, i ? 0.15 : 0.05]; return { layer: key, outline: [[w, top + lean], [-w, top - lean], [-w, top - lean - thick], [w, top + lean - thick]] }; }) } : {}, more));
  /** Those steps as data/ifc-details' `crossing` and `followers` read them from the file: {read, swept}, the circle being line 3. @param {any[]} steps @param {Array<{id: number, at: number}>} marks */
  function asRead(steps, marks) {
    const refs = steps.map((_x, i) => 'r' + i); const homes = new Map(); const layers = /** @type {any[]} */ ([]); const swept = /** @type {any[]} */ ([]); let long = 0;
    steps.forEach((x, i) => {
      const a = typeof x.args === 'function' ? x.args(refs, []) : x.args; if (x.tool === 'create_spatial') homes.set(refs[i], a.predefined_type === 'TRAFFICISLAND' ? { home: i } : a.predefined_type === 'CENTRALISLAND' ? { centre: true } : {});
      if (x.tool === 'create_alignment') long = a.horizontal[0].length; if (x.tool === 'create_surface_layer') layers.push(Object.assign({ id: i, guid: refs[i], cls: a.ifc_class, plumb: true, points: a.surface.points, triangles: a.surface.triangles }, homes.get(a.storey)));
      if (x.tool === 'create_element') { const l = a.shape.alignment; const off = [l.offset_lateral || 0, l.offset_vertical || 0]; swept.push({ id: i, guid: refs[i], cls: a.ifc_class, name: a.name, off, sections: [l.from || 0, l.to === null || l.to === undefined ? long : l.to].map((at) => ({ at, points: a.shape.outline.map((/** @type {number[]} */ p) => [p[0] + off[0], p[1] + off[1]]) })) }); }
    });
    return { swept, read: { part: { id: 1, guid: 'part', name: 'Rondellen', round: swept.length > 0 }, marks: marks.map((m) => ({ line: m.id, at: m.at })), layers, swept: swept.map((x) => ({ id: x.id, guid: x.guid, line: 3, from: x.sections[0].at, to: x.sections[1].at })), others: 0 } };
  }
  /** That each surface step lays its layer as `want` has it. @param {any} assert @param {any[]} steps @param {any[]} want */
  function laid(assert, steps, want) {
    const edits = steps.filter((x) => x.tool === 'edit_surface_layer'); assert.deepEqual(edits.map((x) => x.args.id).sort(), want.map((x) => x.guid).sort());
    for (const x of edits) { const to = want.find((y) => y.guid === x.args.id).points; assert.ok(x.args.surface.points.length === to.length && x.args.surface.points.every((/** @type {number[]} */ p, /** @type {number} */ k) => p.every((v, j) => near(v, to[k][j], 2e-4))), x.args.id); }
  }

  test('redraw: a junction with its corners of unlike radii and roads whose crossfall varies is found and reckoned anew (P-2343)', async (assert) => {
    await ready(); const J = D.require('data/junction'); const X = D.require('data/junction-redraw'); const R = D.require('data/road-redraw'); const [main, moved] = [straight([0, 0], 0, 200, 10, 0.01), straight([0, 1], 0.5, 200, 10.4, 0.005)];
    const lean = (/** @type {number} */ distance, /** @type {string} */ side, /** @type {number} */ value) => ({ kind: 'superelevation', distance, side, value, transition: 'LINEAR' }); const round = [lean(0, 'LEFT', -0.025), lean(0, 'RIGHT', 0.025)];
    /** @type {Array<[string, any[], any[]]>} the main road's events before and after */ const cases = [['as it was', [], []], ['leaning one way', [lean(0, 'BOTH', 0.03)], [lean(0, 'BOTH', 0.04)]], ['varying', round.concat(lean(60, 'LEFT', -0.025), lean(140, 'LEFT', 0.03)), round.concat(lean(70, 'LEFT', -0.025), lean(150, 'LEFT', 0.03))], ['given a crossfall', [], round.concat(lean(60, 'LEFT', -0.025), lean(140, 'LEFT', 0.03))]];
    for (const [tee, side] of /** @type {Array<[boolean, any]>} */ ([[true, straight([100, 0], 80, 80, 11, 0.015)], [false, straight([100, -70], 90, 140, 10, 0.015)]])) for (const [name, before, after] of cases) {
      const radii = [[8, 14.5], [20, 11]]; const radius = (/** @type {number} */ i, /** @type {number} */ k) => radii[i][k]; const own = (/** @type {any[]} */ events) => { const said = R.saidOf(events); return (/** @type {number} */ d) => said(d, wideOf(7)); }; const fall = (/** @type {any[]} */ events) => { const f = J.fallsOf(events, 0.025); return f ? f.fall : 0.025; };
      const draw = (/** @type {any} */ m, /** @type {any[]} */ events) => { const at = J.crossing(m, side); return { at, got: Object.assign(J.junctionOf({ main: m, side, at, mainWidth: 7, sideWidth: 6, mainFall: fall(events), sideFall: 0.025, radius }), { kind: 'junction' }) }; }; const lined = (/** @type {any} */ m, /** @type {any} */ at) => [{ ref: 'Main', names: [], line: m, at: at.main, width: 7 }, { ref: 'Side', names: [], line: side, at: at.side, width: 6 }];
      const was = draw(main, before); const { read } = asRead(written(was.got, lined(main, was.at)), [{ id: 2, at: was.at.side }, { id: 1, at: was.at.main }]);
      const lines = (/** @type {any} */ m, /** @type {any[]} */ events) => (/** @type {number} */ id) => (id === 1 ? { ref: 'Main', was: main, now: m, road: own(before), said: own(events), before, events } : { ref: 'Side', was: side, now: side, road: () => wideOf(6), said: () => wideOf(6) });
      const found = X.found(read, lines(main, before)); assert.deepEqual([found.why, found.radius], [undefined, tee ? [radii[0]] : radii], name); assert.deepEqual(X.redo(read, lines(main, before)).steps, [], name + ': nothing has moved');
      const to = draw(moved, after); laid(assert, X.redo(read, lines(moved, after)).steps, asRead(written(to.got, lined(moved, to.at)), []).read.layers);
    }
    return 'ok';
  }, 60000);

  test('redraw: a roundabout is found by its circle and its roads, and is moved whole with them (P-2329, P-2343)', async (assert) => {
    await ready(); const J = D.require('data/junction'); const X = D.require('data/junction-redraw'); const R = D.require('data/road-redraw'); const [main, moved] = [straight([0, 0], 0, 200, 10, 0.01), straight([0, 1.5], 1, 200, 10.4, 0.012)];
    for (const [side, island, radii] of /** @type {Array<[any, any, number[]]>} */ ([[straight([100, 0], 90, 80, 11, 0.015), null, [12, 12]], [straight([100, -80], 85, 160, 10, 0.01), { width: 2, length: 8, gap: 2, lane: null, taper: 15 }, [10, 16]], [straight([100, 0], 95, 90, 11, 0.01), { width: 2, length: 10, gap: 1.5, lane: 4.5, taper: 12 }, [12, 12]]])) {
      const lined = (/** @type {any} */ m, /** @type {any} */ at) => [{ ref: 'Main', names: [], line: m, at: at.main, width: 7, fall: 0.025 }, { ref: 'Side', names: [], line: side, at: at.side, width: 6, fall: 0.025 }];
      const draw = (/** @type {any} */ m, up = 0.05) => { const at = J.crossing(m, side); const o = { lines: lined(m, at), centre: at.at, inner: 10, ring: 6, fall: 0.025, radius: (/** @type {number} */ _i, /** @type {number} */ k) => radii[k], island }; const z = Number((J.roundSites(o).mean + up).toFixed(3)); return { at, got: Object.assign(J.roundaboutOf(Object.assign({ z }, o)), { kind: 'roundabout' }) }; };
      const more = island ? { island: { up: 0.12 } } : {}; const was = draw(main); const { read, swept } = asRead(written(was.got, lined(main, was.at), more), [{ id: 1, at: was.at.main }, { id: 2, at: was.at.side }]); const circleOf = (/** @type {any} */ got) => { const c = J.circleOf(got, got.mouths[0].angle); return drafts().lineOf({ start: c.start, direction: c.direction, horizontal: [{ type: 'arc', length: 2 * Math.PI * 13, start_radius: 13, end_radius: null }], start_height: c.start_height, vertical: [{ type: 'gradient', length: null, start_gradient: 0 }], cant: [], referents: [] }); }; const circle = circleOf(was.got);
      const lines = (/** @type {any} */ m, more1 = {}) => (/** @type {number} */ id) => (id === 1 ? { ref: 'Main', was: main, now: m, road: () => wideOf(7), said: () => wideOf(7), swept: [] } : id === 2 ? { ref: 'Side', was: side, now: side, road: () => wideOf(6), said: () => wideOf(6), swept: [] } : Object.assign({ ref: 'Circle', was: circle, now: circle, road: R.roadOf(swept), swept }, more1));
      const found = X.found(read, lines(main)); assert.deepEqual([found.why, found.ring && [found.ring.inner, found.ring.ring, found.ring.fall, found.ring.z], found.radii && Array.from(found.radii.values()), found.island], [undefined, [10, 6, 0.025, was.got.z], was.got.mouths.map(() => radii), island && Object.assign({}, island, { kerb: 0.12 })]); assert.deepEqual(X.redo(read, lines(main)).steps, [], 'nothing has moved');
      const to = draw(moved); const want = asRead(written(to.got, lined(moved, to.at), more), []); const got = X.redo(read, lines(moved)); assert.equal(got.why, undefined); laid(assert, got.steps, want.read.layers);
      // The circle lies as one drawn there would, and the kerbs between the mouths go from one to the next.
      const [turned] = got.steps.filter((/** @type {any} */ x) => x.tool === 'edit_alignment'); const own = circleOf(to.got).at(0); assert.ok(turned.args.id === 'Circle' && near(turned.args.start[0], own.x) && near(turned.args.start[1], own.y) && near(turned.args.start_height, own.z) && near(turned.args.direction * Math.PI / 180, (own.heading + 2 * Math.PI) % (2 * Math.PI), 1e-5), JSON.stringify([turned.args, own]));
      const kerbs = got.steps.filter((/** @type {any} */ x) => x.tool === 'edit_sections'); assert.ok(kerbs.length > 0); for (const x of kerbs) { const y = want.swept.find((z) => z.guid === swept.find((v) => v.id === x.args.id).guid); assert.ok(x.args.sections.every((/** @type {any} */ v, /** @type {number} */ i) => near(v.distance, y.sections[i].at, 0.002) && v.outline.every((/** @type {number[]} */ p, /** @type {number} */ k) => near(p[0] + y.off[0], y.sections[i].points[k][0]) && near(p[1] + y.off[1], y.sections[i].points[k][1]))), JSON.stringify(x.args)); }
      assert.ok(got.steps.some((/** @type {any} */ x) => x.tool === 'mark_junction') && got.ends.length === 2 && got.ends[0].line === 1 && got.ends.every((/** @type {any} */ e) => e.to > e.from), JSON.stringify(got.ends));
      // Taken once, the steps are not asked for again, though the file still has the circle where it was.
      const marked = (/** @type {any} */ m) => (/** @type {number} */ id) => { const x = lines(m)(id); return x && Object.assign({ turned: id === 1, unsaid: false }, x); }; const first = X.plans([read], marked(moved), [])[0]; assert.deepEqual([first.why, first.steps.length], ['', got.steps.length]); assert.deepEqual(X.plans([read], marked(moved), first.steps.map((/** @type {any} */ x) => Object.assign({ tool: x.tool }, x.args)))[0].steps, []);
      // A kerb somebody has ended elsewhere, a filling of another shape and an arm that is gone are said and not guessed.
      const cut = swept.map((x) => (x.cls === 'IfcKerb' && x.sections[0].at > 1 ? Object.assign({}, x, { sections: [x.sections[0], Object.assign({}, x.sections[1], { at: x.sections[1].at - 1 })] }) : x)); assert.equal(X.found(read, lines(main, { swept: cut })).why, 'junction.other');
      assert.equal(X.found(Object.assign({}, read, { layers: read.layers.map((x) => (x.centre ? Object.assign({}, x, { points: x.points.map((/** @type {number[]} */ p, /** @type {number} */ i) => (i === 5 ? [p[0] + 0.5, p[1], p[2]] : p)) }) : x)) }), lines(main)).why, 'junction.other');
      const short = X.redo(read, lines(straight([88, 1.5], 0, 112, 11, 0.01))); assert.ok(['junction.arms', 'junction.short'].includes(short.why), String(short.why));
    }
    return 'ok';
  }, 60000);

  /** Rita om efter linjen on the T of tests/fixtures/junction-fixture, with its main road moved. @param {string} key @param {() => Promise<Uint8Array>} bytes @param {() => any[]} ops */
  function redrawer(key, bytes, ops) {
    const step = D.require('data/ifc-step'); const ask = (/** @type {string} */ what, /** @type {any} */ id) => step.details(what, key, bytes, id); const s = /** @type {any} */ ({ tool: 'lineredraw', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const added = /** @type {any[][]} */ ([]); let drawn = () => {}; const read = new Promise((r) => { drawn = () => r(null); }); const same = (/** @type {number[]} */ p) => p;
    const kit = { s, options: { schema: () => 'IFC4X3_ADD2', ops, marked: () => [], alongLine: () => ({ key, lines: async () => (await ask('alignments', undefined)).alignments, things: (/** @type {number} */ id) => ask('followers', id), crossing: (/** @type {number} */ id) => ask('crossing', id) }) }, add: () => true, addAll: (/** @type {any[]} */ list) => { added.push(list); return true; }, storeyArg: () => null, render() { drawn(); }, toModel: same, fromModel: same, num: () => null, optionalNumber: () => null, textField: () => null };
    const { lineredraw: tool } = D.require('ui/bearbeta/line-tools').create(kit); const said = () => tool.fields().map((/** @type {any} */ x) => x.textContent || '').join(' '); return { tool, said, s, added, ask, read: async () => { said(); await read; assertRead(s); } };
  }
  const assertRead = (/** @type {any} */ s) => { if (s.error) throw new Error(s.error); };
  const MAIN = '2TUGhetub8_hu6Pa6$dND4'; const MOVED = { tool: 'edit_alignment', id: MAIN, name: null, description: null, start: [0, 1], direction: 2, horizontal: null, start_height: null, vertical: null, cant: null, rail_head_distance: null };

  test('redraw: Rita om efter linjen draws the junction anew in place, and what stops at it along both roads ends where it does now (P-2277)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const text = await D.require('tests/fixtures/junction-fixture').text(1); const bytes = async () => new TextEncoder().encode(text); let ops = /** @type {any[]} */ ([]); const x = redrawer('jplan:' + text.length, bytes, () => ops); await x.read();
    assert.ok(x.said().includes(t('model.edit.lineredraw.nothing')), 'the junction lies right: ' + x.said());
    ops = [MOVED]; const words = x.said(); assert.ok(words.includes(t('model.edit.lineredraw.kind.junction', { n: 1, names: 'Korsning 1' })) && !words.includes(t('model.edit.lineredraw.stays')), words); assert.equal(x.tool.waits(), true); x.tool.end(); assert.equal(x.s.error, ''); assert.equal(x.added.length, 1);
    const steps = x.added[0]; const of = (/** @type {string} */ tool) => steps.filter((/** @type {any} */ y) => y.tool === tool); assert.deepEqual([of('edit_surface_layer').length, of('mark_junction').length, of('edit_sections').length, steps.length], [5, 1, 5, 11], JSON.stringify(steps.map((/** @type {any} */ y) => y.tool)));
    // The side road's three courses begin at the new mouth, and the main road's cut kerb stops on both sides of it.
    const { alignments } = await x.ask('alignments', undefined); const [main, side] = [MAIN, '3pfDbA985ClRbwIQl9IKqT'].map((guid) => alignments.find((/** @type {any} */ a) => a.guid === guid)); const file = new Map((await x.ask('followers', main.id)).swept.concat((await x.ask('followers', side.id)).swept).map((/** @type {any} */ y) => [String(y.id), y])); const ends = of('edit_sections').map((/** @type {any} */ y) => { const f = file.get(String(y.args.id)); const l = y.args.sections; return [f.cls, f.sections[0].at, f.sections[f.sections.length - 1].at, l[0].distance, l[l.length - 1].distance]; });
    const courses = ends.filter((/** @type {any[]} */ y) => y[0] === 'IfcCourse'); const kerbs = ends.filter((/** @type {any[]} */ y) => y[0] === 'IfcKerb').sort((/** @type {any[]} */ a, /** @type {any[]} */ b) => a[1] - b[1]); assert.ok(courses.length === 3 && courses.every((/** @type {any[]} */ y) => near(y[1], 15.51, 0.01) && y[3] > 18 && y[3] < 19.5 && y[4] === 60), JSON.stringify(courses));
    assert.ok(kerbs.length === 2 && kerbs[0][3] === 0 && kerbs[0][4] !== 45 && near(kerbs[0][4], 45, 1.5) && kerbs[1][3] !== 75 && near(kerbs[1][3], 75, 1.5) && kerbs[1][4] === 120, JSON.stringify(kerbs)); assert.deepEqual(of('mark_junction')[0].args.lines.map((/** @type {any} */ y) => [y.alignment, Math.round(y.distance)]).sort((/** @type {any} */ a, /** @type {any} */ b) => b[1] - a[1]), [[MAIN, 60], [side.guid, 3]]);
    const w = D.require('ai/write-tools'); const cs = w.create('junction-redraw'); for (const y of steps) { const out = w.call(cs, y.tool, y.args); assert.ok(!out.error, `${y.tool}: ${out.error}`); }
    // With the steps taken nothing is left, on either road; the line moved again asks for the junction again.
    ops = [MOVED].concat(steps.map((/** @type {any} */ y) => Object.assign({ tool: y.tool }, y.args))); assert.ok(x.said().includes(t('model.edit.lineredraw.nothing')), x.said()); ops = ops.concat(Object.assign({}, MOVED, { direction: 1 })); x.tool.end(); assert.equal(x.added.length, 2, x.s.error); assert.deepEqual(['edit_surface_layer', 'mark_junction', 'edit_sections'].map((k) => x.added[1].filter((/** @type {any} */ y) => y.tool === k).length), [5, 1, 5]);
    // Lines that no longer meet: it stays, and says why.
    ops = [Object.assign({}, MOVED, { start: [0, 300] })]; assert.ok(x.said().includes(t('model.edit.lineredraw.why.junction.apart')) || x.said().includes(t('model.edit.lineredraw.why.junction.room')), x.said()); for (const k of ['uneven', 'other', 'apart', 'arms', 'angle', 'room']) assert.ok(t('model.edit.lineredraw.why.junction.' + k) !== 'model.edit.lineredraw.why.junction.' + k, k);
    return 'ok';
  }, 60000);

  test('core 1.123.0 with Python: the junction drawn anew after its road is in the file as Korsning draws it, with each GlobalId kept (P-2277)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); await D.ensure(['engines', 'model-new', 'draw', 'import'], () => null); await D.require('data/python-bridge').bridge.start(); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const w = D.require('ai/write-tools'); const text = await D.require('tests/fixtures/junction-fixture').text(1);
    const ds = await D.require('io/import').run(new File([text], 'korsning.ifc'), { format: 'model' }, null, 'Korsningen flyttas'); const bytes = async () => (await D.require('data/model').original(ds.id)).bytes; const guids = async () => { const { engine } = await datasets.ensureOpen(ds.id); const r = await engine.exec('select guid from data order by guid'); return r[0].values.map((/** @type {any[]} */ y) => y[0]); };
    try {
      const before = await guids(); const cs = w.create('korsflytt'); assert.ok(!w.call(cs, MOVED.tool, Object.fromEntries(Object.entries(MOVED).filter(([k]) => k !== 'tool'))).error); const x = redrawer(`jpy:${ds.id}:0`, bytes, () => cs.ops); await x.read(); x.tool.end(); assert.equal(x.s.error, ''); for (const y of x.added[0]) { const out = w.call(cs, y.tool, y.args); assert.ok(!out.error, `${y.tool}: ${out.error}`); }
      await recipes.apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id }); assert.deepEqual(await guids(), before, 'the same elements');
      const after = redrawer(`jpy:${ds.id}:1`, bytes, () => []); await after.read(); assert.ok(after.said().includes(D.t('model.edit.lineredraw.nothing')), after.said());
      // The junction is found again by the lines as they are now, with the same radius, and what stops at it stops at its ends.
      const { alignments } = await after.ask('alignments', undefined); const A = D.require('data/alignment'); const R = D.require('data/road-redraw'); const by = new Map(); for (const a of alignments) { const things = await after.ask('followers', a.id); by.set(a.id, { was: A.lineOf(a), things, road: R.roadOf(things.swept) }); }
      const read = await after.ask('crossing', by.get(alignments[0].id).things.junctions[0].id); const found = D.require('data/junction-redraw').found(read, (/** @type {number} */ id) => by.get(id)); assert.ok(!found.why && near(found.radius, 12, 0.02), JSON.stringify([found.why, found.radius]));
      const end = found.got.mouths[0].end + found.at.side; const courses = by.get(found.side).things.swept.filter((/** @type {any} */ y) => y.cls === 'IfcCourse'); assert.ok(courses.length === 3 && courses.every((/** @type {any} */ y) => near(y.sections[0].at, end, 0.01)), JSON.stringify([end, courses.map((/** @type {any} */ y) => y.sections[0].at)]));
      return `mouth ends at ${end.toFixed(2)} m`;
    } finally { await datasets.remove(ds.id).catch(() => {}); }
  }, 400000);

  test('redraw: with Python a T with a traffic island is drawn in the file and drawn anew after its road, the island with it and each GlobalId kept (P-2315)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); await D.ensure(['engines', 'model-new', 'draw', 'import'], () => null); await D.require('data/python-bridge').bridge.start(); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const w = D.require('ai/write-tools'); const J = D.require('data/junction'); const writing = D.require('data/junction-steps'); const step = D.require('data/ifc-step');
    const ds = await D.require('io/import').run(new File([await D.require('tests/fixtures/junction-fixture').text(0)], 'korsning.ifc'), { format: 'model' }, null, 'Korsningen med trafikö'); const bytes = async () => (await D.require('data/model').original(ds.id)).bytes; const apply = (/** @type {any} */ cs) => recipes.apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id });
    try {
      const key = `jisland:${ds.id}`; const { alignments } = await step.details('alignments', key + ':0', bytes); const lines = [MAIN, '3pfDbA985ClRbwIQl9IKqT'].map((guid) => { const a = alignments.find((/** @type {any} */ x) => x.guid === guid); return { ref: guid, names: [guid, String(a.id)], line: D.require('data/alignment').lineOf(a), width: 0, at: 0 }; }); const at = J.crossing(lines[0].line, lines[1].line); const [main, side] = [Object.assign(lines[0], { at: at.main, width: 7 }), Object.assign(lines[1], { at: at.side, width: 6 })];
      const island = { width: 2, length: 8, gap: 2, lane: null, taper: 10 }; const got = Object.assign(J.junctionOf({ main: main.line, side: side.line, at, mainWidth: 7, sideWidth: 6, mainFall: 0.025, sideFall: 0.025, radius: 12, island }), { kind: 'junction' }); const swept = await step.details('sweptall', key + ':0', bytes); const layer = (/** @type {string} */ name, /** @type {number} */ thick) => ({ key: name, thick, name, material: name, colour: '#888888', category: null, styled: false });
      const steps = writing.stepsOf(got, { name: 'Korset', road: null, roadName: 'Vägen', lines, layers: [layer('Slitlager', 0.05), layer('Bärlager', 0.15)], kerb: { width: 0.12, up: 0.12, height: 0.3 }, island: { up: 0.12 }, pavement: 'FLEXIBLE', runs: writing.runsOf([], swept), words: { mouth: 'Mynning', kerb: 'Kantsten', ring: '', island: '', circle: '', fill: '', traffic: 'Trafikö', paving: 'Yta' } });
      const first = w.create('trafiko'); const refs = /** @type {any[]} */ ([]); let last = /** @type {string[]} */ ([]); for (const x of steps) { const out = w.call(first, x.tool, typeof x.args === 'function' ? x.args(refs, last) : x.args); assert.ok(!out.error, `${x.tool}: ${out.error}`); refs.push(out.ref || null); last = out.refs || []; } await apply(first);
      const guids = async () => { const { engine } = await datasets.ensureOpen(ds.id); return (await engine.exec('select guid from data order by guid'))[0].values.map((/** @type {any[]} */ y) => y[0]); }; const before = await guids(); const cs = w.create('trafikoflytt'); assert.ok(!w.call(cs, MOVED.tool, Object.fromEntries(Object.entries(MOVED).filter(([k]) => k !== 'tool'))).error);
      const x = redrawer(key + ':1', bytes, () => cs.ops); await x.read(); const said = x.said(); assert.ok(said.includes('Korset') && !said.includes(D.t('model.edit.lineredraw.stays')), said); x.tool.end(); assert.equal(x.s.error, ''); assert.equal(x.added[0].filter((/** @type {any} */ y) => y.tool === 'edit_surface_layer').length, 7, 'two courses, two kerbs and the island\'s three'); for (const y of x.added[0]) { const out = w.call(cs, y.tool, y.args); assert.ok(!out.error, `${y.tool}: ${out.error}`); }
      await apply(cs); assert.deepEqual(await guids(), before, 'the same elements'); const after = redrawer(key + ':2', bytes, () => []); await after.read(); assert.ok(after.said().includes(D.t('model.edit.lineredraw.nothing')), after.said());
      // The junction is found again by the lines as they are now, with the island's own measures.
      const now = (await after.ask('alignments', undefined)).alignments; const A = D.require('data/alignment'); const by = new Map(); for (const a of now) { const things = await after.ask('followers', a.id); by.set(a.id, { was: A.lineOf(a), things, road: D.require('data/road-redraw').roadOf(things.swept) }); }
      const read = await after.ask('crossing', by.get(now.find((/** @type {any} */ a) => a.guid === MAIN).id).things.junctions[0].id); assert.deepEqual([read.others, read.layers.filter((/** @type {any} */ y) => y.home !== undefined).length], [0, 3]); const found = D.require('data/junction-redraw').found(read, (/** @type {number} */ id) => by.get(id)); assert.ok(!found.why && near(found.radius, 12, 0.02), JSON.stringify([found.why, found.radius])); assert.deepEqual(found.island, Object.assign({}, island, { kerb: 0.12 }));
      return 'ok';
    } finally { await datasets.remove(ds.id).catch(() => {}); }
  }, 400000);

  test('redraw: with Python a roundabout drawn in the file is moved after its road, its circle, kerbs and islands with it and each GlobalId kept (P-2329, P-2343)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); await D.ensure(['engines', 'model-new', 'draw', 'import'], () => null); await D.require('data/python-bridge').bridge.start(); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const w = D.require('ai/write-tools'); const J = D.require('data/junction'); const step = D.require('data/ifc-step'); const A = D.require('data/alignment');
    const ds = await D.require('io/import').run(new File([await D.require('tests/fixtures/junction-fixture').text(0)], 'rondell.ifc'), { format: 'model' }, null, 'Cirkulationsplatsen flyttas'); const bytes = async () => (await D.require('data/model').original(ds.id)).bytes; const apply = (/** @type {any} */ cs) => recipes.apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id });
    try {
      const key = `jround:${ds.id}`; const { alignments } = await step.details('alignments', key + ':0', bytes); const lines = [MAIN, '3pfDbA985ClRbwIQl9IKqT'].map((guid, i) => { const a = alignments.find((/** @type {any} */ x) => x.guid === guid); return { ref: guid, names: [guid, String(a.id)], line: A.lineOf(a), width: i ? 6 : 7, fall: 0.025, at: 0 }; }); const at = J.crossing(lines[0].line, lines[1].line); lines[0].at = at.main; lines[1].at = at.side;
      const island = { width: 2, length: 8, gap: 2, lane: null, taper: 10 }; const got = Object.assign(J.roundaboutOf({ lines, centre: at.at, inner: 8, ring: 5, fall: 0.025, radius: (/** @type {number} */ _i, /** @type {number} */ k) => [10, 13][k], z: null, island }), { kind: 'roundabout' }); const steps = written(got, lines, { island: { up: 0.12 }, runs: D.require('data/junction-steps').runsOf([], await step.details('sweptall', key + ':0', bytes)) });
      const first = w.create('rondell'); const refs = /** @type {any[]} */ ([]); let last = /** @type {string[]} */ ([]); for (const x of steps) { const out = w.call(first, x.tool, typeof x.args === 'function' ? x.args(refs, last) : x.args); assert.ok(!out.error, `${x.tool}: ${out.error}`); refs.push(out.ref || null); last = out.refs || []; } await apply(first);
      const guids = async () => { const { engine } = await datasets.ensureOpen(ds.id); return (await engine.exec('select guid from data order by guid'))[0].values.map((/** @type {any[]} */ y) => y[0]); }; const before = await guids(); const still = redrawer(key + ':1', bytes, () => []); await still.read(); assert.ok(still.said().includes(D.t('model.edit.lineredraw.nothing')), 'it lies right: ' + still.said());
      const cs = w.create('rondellflytt'); assert.ok(!w.call(cs, MOVED.tool, Object.fromEntries(Object.entries(MOVED).filter(([k]) => k !== 'tool'))).error); const x = redrawer(key + ':1', bytes, () => cs.ops); await x.read(); const said = x.said(); assert.ok(said.includes('Rondellen') && !said.includes(D.t('model.edit.lineredraw.stays')), said); x.tool.end(); assert.equal(x.s.error, '');
      const count = (/** @type {string} */ tool) => x.added[0].filter((/** @type {any} */ y) => y.tool === tool).length; assert.deepEqual([count('edit_alignment'), count('mark_junction'), count('edit_surface_layer')], [1, 1, 3 * 7 + 1], 'the circle, the marks, and two courses, two kerbs and an island of three in each mouth with the filling'); for (const y of x.added[0]) { const out = w.call(cs, y.tool, y.args); assert.ok(!out.error, `${y.tool}: ${out.error}`); }
      const done = x.said(); assert.ok(done.includes(D.t('model.edit.lineredraw.nothing')), 'nothing left once taken: ' + done); await apply(cs); assert.deepEqual(await guids(), before, 'the same elements'); const after = redrawer(key + ':2', bytes, () => []); await after.read(); assert.ok(after.said().includes(D.t('model.edit.lineredraw.nothing')), after.said());
      // It is found again where the lines meet now, with its own measures.
      const now = (await after.ask('alignments', undefined)).alignments; const by = new Map(); for (const a of now) { const things = await after.ask('followers', a.id); by.set(a.id, { was: A.lineOf(a), things, swept: things.swept, road: D.require('data/road-redraw').roadOf(things.swept) }); }
      const read = await after.ask('crossing', by.get(now.find((/** @type {any} */ a) => a.guid === MAIN).id).things.junctions[0].id); assert.deepEqual([read.part.round, read.others, read.swept.length], [true, 0, 6], 'two courses in the ring, the island\'s kerb and three between the mouths'); const found = D.require('data/junction-redraw').found(read, (/** @type {number} */ id) => by.get(id)); assert.ok(!found.why, String(found.why));
      assert.deepEqual([found.ring.inner, found.ring.ring, found.ring.fall, found.island], [8, 5, 0.025, Object.assign({}, island, { kerb: 0.12 })]); assert.ok(found.radius.every((/** @type {number[]} */ r) => near(r[0], 10, 0.02) && near(r[1], 13, 0.02)), JSON.stringify(found.radius)); assert.ok(Math.hypot(found.ring.centre[0] - at.at[0], found.ring.centre[1] - at.at[1]) > 2, 'it has moved');
      return `moved to ${found.ring.centre.map((/** @type {number} */ v) => v.toFixed(2)).join(', ')}`;
    } finally { await datasets.remove(ds.id).catch(() => {}); }
  }, 400000);

  /** Whether Python runs in this browser. */
  const python = async () => new URLSearchParams(location.search).get('python') === '1' || !!(await D.require('engines/python/catalog').cachedRuntime()); const SKIP = 'skipped: Python components not cached (open the page with ?python=1)';
  /** A model changed through Python, one change set after another: what the redraws below go through. @param {string} text @param {string} name @param {(file: any) => Promise<any>} fn */
  async function inFile(text, name, fn) {
    await ready(); await D.ensure(['engines', 'model-new', 'draw', 'import'], () => null); await D.require('data/python-bridge').bridge.start(); const datasets = D.require('data/datasets'); const w = D.require('ai/write-tools'); const ds = await D.require('io/import').run(new File([text], 'fil.ifc'), { format: 'model' }, null, name); let version = 0;
    const bytes = async () => (await D.require('data/model').original(ds.id)).bytes; const key = () => `jfile:${ds.id}:${version}`; const calls = (/** @type {any} */ cs, /** @type {any[]} */ steps) => { const refs = /** @type {any[]} */ ([]); let last = /** @type {string[]} */ ([]); for (const x of steps) { const out = w.call(cs, x.tool, typeof x.args === 'function' ? x.args(refs, last) : x.args); if (out.error) throw new Error(`${x.tool}: ${out.error}`); refs.push(out.ref || null); last = out.refs || []; } };
    const apply = async (/** @type {any} */ cs) => { await D.require('data/recipes').apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id }); version++; };
    const file = { ask: (/** @type {string} */ what, /** @type {any} */ id) => D.require('data/ifc-step').details(what, key(), bytes, id), put: async (/** @type {any[]} */ steps) => { const cs = w.create('fil'); calls(cs, steps); await apply(cs); },
      guids: async () => { const { engine } = await datasets.ensureOpen(ds.id); return (await engine.exec('select guid from data order by guid'))[0].values.map((/** @type {any[]} */ y) => y[0]); },
      /** The steps before, what Rita om efter linjen makes of them, and both applied. @param {any[]} steps @returns {Promise<{said: string, steps: any[], left: string, after: string}>} */
      redraw: async (steps) => { const cs = w.create('om'); calls(cs, steps); const x = redrawer(key(), bytes, () => cs.ops); await x.read(); const said = x.said(); x.tool.end(); if (x.s.error || !x.added.length) throw new Error('nothing drawn anew: ' + x.s.error + ' ' + said); calls(cs, x.added[0].map((y) => ({ tool: y.tool, args: y.args }))); const left = x.said(); await apply(cs); const y = redrawer(key(), bytes, () => []); await y.read(); return { said, steps: x.added[0], left, after: y.said() }; },
      /** Each line as it is in the file, by its name, and the junction found by them. */
      lines: async () => { const by = new Map(); for (const a of (await file.ask('alignments', undefined)).alignments) { const things = await file.ask('followers', a.id); by.set(a.name, { a, id: a.id, was: D.require('data/alignment').lineOf(a), before: a.events || [], things, swept: things.swept, road: D.require('data/road-redraw').roadOf(things.swept) }); } return by; },
      found: async (/** @type {string} */ main) => { const by = await file.lines(); const read = await file.ask('crossing', by.get(main).things.junctions[0].id); return { read, by, found: D.require('data/junction-redraw').found(read, (/** @type {number} */ id) => Array.from(by.values()).find((x) => x.id === id) || null) }; } };
    try { return await fn(file); } finally { await datasets.remove(ds.id).catch(() => {}); }
  }
  const ALIGN = { name: null, description: null, start: null, direction: null, horizontal: null, start_height: null, vertical: null, cant: null, rail_head_distance: null };

  for (const kind of ['junction', 'roundabout']) test(`redraw: with Python a ${kind} of four arms, with corners of unlike radii and a crossfall that varies along the main road, is drawn anew in the file after its line and after its crossfall (P-2425)`, async (assert) => {
    if (!(await python())) return SKIP; const J = D.require('data/junction'); const nothing = D.t('model.edit.lineredraw.nothing'); const stays = D.t('model.edit.lineredraw.stays');
    return inFile(await D.require('tests/fixtures/junction-fixture').text(0), 'Fyrvägen ' + kind, async (file) => {
      const event = (/** @type {number} */ distance, /** @type {string} */ side, /** @type {number} */ value, /** @type {string|null} */ transition = null) => ({ distance, side, value, transition }); const events = [event(0, 'LEFT', -0.025), event(0, 'RIGHT', 0.025), event(60, 'LEFT', -0.025, 'LINEAR'), event(140, 'LEFT', 0.03, 'LINEAR')];
      /** A course's outline: how wide each side is, how it falls and how deep the course lies. */ const cut = (/** @type {number} */ h, /** @type {number} */ left, /** @type {number} */ right, /** @type {number} */ top, /** @type {number} */ thick) => [[h, top - left * h], [0, top], [-h, top - right * h], [-h, top - right * h - thick], [0, top - thick], [h, top - left * h - thick]].map((p) => p.map((v) => Number(v.toFixed(6)) + 0));
      const line = (/** @type {string} */ name, /** @type {number[]} */ start, /** @type {number} */ direction, /** @type {number} */ length, /** @type {number} */ grade) => ({ tool: 'create_alignment', args: Object.assign({}, ALIGN, { name, start, direction, horizontal: [{ type: 'line', length, start_radius: null, end_radius: null }], start_height: 12, vertical: [{ type: 'gradient', length: null, start_gradient: grade }], start_station: 0 }) });
      const course = (/** @type {number} */ on, /** @type {string} */ name, /** @type {number[][]} */ outline) => ({ tool: 'create_element', args: (/** @type {any[]} */ refs) => ({ storey: refs[0], ifc_class: 'IfcCourse', predefined_type: 'PAVEMENT', object_type: null, type: null, name, at: null, z: null, rotation: null, shape: { profile: 'polygon', x: null, y: null, radius: null, outline, depth: null, along: null, alignment: { id: refs[on], from: null, to: null, offset_lateral: null, offset_vertical: null, follow: 'profile' } }, stair: null, part_of: null, host: null }) });
      const varying = (/** @type {number} */ step, /** @type {number} */ top, /** @type {number} */ thick) => ({ tool: 'edit_sections', args: (/** @type {any[]} */ refs) => ({ id: refs[step], sections: [[0, 0.025], [60, 0.025], [140, -0.03], [200, -0.03]].map(([distance, left]) => ({ distance, outline: cut(3.5, left, 0.025, top, thick) })) }) });
      await file.put([{ tool: 'create_spatial', args: { ifc_class: 'IfcRoad', parent: null, name: 'Fyrvägen', predefined_type: null, long_name: null, description: null, object_type: null, usage_type: null, at: null, elevation: null, rotation: null } }, line('Huvud', [0, 200], 0, 200, 0.01), line('Tvär', [97, 130], 85, 140, 0.012),
        course(1, 'Huvud slitlager', cut(3.5, 0.025, 0.025, 0, 0.05)), course(1, 'Huvud bärlager', cut(3.5, 0.025, 0.025, -0.05, 0.15)), course(2, 'Tvär slitlager', cut(3, 0.025, 0.025, 0, 0.05)), course(2, 'Tvär bärlager', cut(3, 0.025, 0.025, -0.05, 0.15)), varying(3, 0, 0.05), varying(4, -0.05, 0.15), { tool: 'set_line_events', args: (/** @type {any[]} */ refs) => ({ id: refs[1], superelevation: events, width: null, edges: null }) }]);
      const road = await file.lines(); const [a, b] = ['Huvud', 'Tvär'].map((k) => road.get(k)); const at = J.crossing(a.was, b.was); const fall = J.fallsOf(a.before, 0.025).fall; const lines = [[a, at.main, 7, fall], [b, at.side, 6, 0.025]].map(([x, d, width, f]) => ({ ref: x.a.guid, names: [x.a.guid, String(x.id)], line: x.was, at: d, width, fall: f }));
      const radii = [[8, 12], [11, 9.5]]; const drawn = kind === 'junction' ? J.junctionOf({ main: a.was, side: b.was, at, mainWidth: 7, sideWidth: 6, mainFall: fall, sideFall: 0.025, radius: (/** @type {number} */ i, /** @type {number} */ k) => radii[i][k] }) : J.roundaboutOf({ lines, centre: at.at, inner: 10, ring: 6, fall: 0.025, radius: (/** @type {number} */ i, /** @type {number} */ k) => radii[i % 2][k], z: null, island: null });
      await file.put(written(Object.assign(drawn, { kind }), lines, { runs: D.require('data/junction-steps').runsOf([], await file.ask('sweptall', undefined)) })); const before = await file.guids(); assert.equal(drawn.mouths.length, 4 - (kind === 'junction' ? 2 : 0));
      const holds = async (/** @type {string} */ when) => {
        const { found, read, by } = await file.found('Huvud'); assert.ok(!found.why, `${when}: ${found.why}`); assert.equal(read.others, 0, when); const got = Array.from(found.radii.values()).flat().map((/** @type {any} */ r) => Math.round(r * 10) / 10).sort((/** @type {number} */ x, /** @type {number} */ y) => x - y); const want = (kind === 'junction' ? radii : radii.concat(radii)).flat().sort((x, y) => x - y); assert.deepEqual(got, want, when); assert.deepEqual(await file.guids(), before, when + ': the same elements'); return { found, by };
      };
      const first = await holds('as drawn'); const moved = await file.redraw([{ tool: 'edit_alignment', args: Object.assign({}, ALIGN, { id: a.a.guid, start: [0, 201.5], direction: 1 }) }]); assert.ok(moved.said.includes('Rondellen') && !moved.said.includes(stays), moved.said); assert.ok(moved.left.includes(nothing) && moved.after.includes(nothing), moved.left + ' / ' + moved.after);
      const second = await holds('after the line'); const [p, q] = [first, second].map((x) => x.found.at.at); assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) > 2, JSON.stringify([p, q]));
      // The same line now leans one way all along, which each mouth on it meets.
      const leant = await file.redraw([{ tool: 'set_line_events', args: { id: a.a.guid, superelevation: [event(0, 'BOTH', 0.04)], width: null, edges: null } }]); assert.ok(leant.said.includes('Rondellen') && !leant.said.includes(stays), leant.said); assert.ok(leant.left.includes(nothing) && leant.after.includes(nothing), leant.left + ' / ' + leant.after);
      const third = await holds('after the crossfall'); const lies = third.by.get('Huvud').road(third.found.at.main); assert.ok(near(lies.left.fall, -0.04, 1e-4) && near(lies.right.fall, 0.04, 1e-4), JSON.stringify(lies)); return `${kind}: ${before.length} elements kept`;
    });
  }, 600000);

  test('redraw: with Python a turnout without the main track\'s rails, whose main track was moved in an earlier change, gets its diverging track after it in the file (P-2425)', async (assert) => {
    if (!(await python())) return SKIP; const nothing = D.t('model.edit.lineredraw.nothing'); const text = await D.require('tests/fixtures/turnout-fixture').text();
    return inFile(text, 'Växeln', async (file) => {
      const [main, branch] = (await file.ask('alignments', undefined)).alignments; const things = await file.ask('followers', main.id); const rails = things.swept.filter((/** @type {any} */ x) => /^IfcRail$/i.test(x.cls)); assert.ok(rails.length > 1, JSON.stringify(things.swept.map((/** @type {any} */ x) => x.cls)));
      // The earlier session: the main track's rails go and the track is moved, and nobody draws the turnout anew.
      await file.put([{ tool: 'delete_elements', args: { ids: rails.map((/** @type {any} */ x) => x.guid), confirm: true } }, { tool: 'edit_alignment', args: Object.assign({}, ALIGN, { id: main.guid, start: [90, 70], direction: 25 }) }]);
      const before = await file.guids(); const got = await file.redraw([]); assert.ok(got.said.includes('Växel 1'), got.said); assert.deepEqual(got.steps.map((/** @type {any} */ x) => [x.tool, x.args.id]), [['edit_alignment', branch.guid]]); assert.ok(got.left.includes(nothing) && got.after.includes(nothing), got.left + ' / ' + got.after); assert.deepEqual(await file.guids(), before, 'the same elements');
      const own = Array.from((await file.lines()).values()).find((x) => x.a.guid === branch.guid).was.at(0); const a = 25 * Math.PI / 180; assert.ok(near(own.x, 90 + 10 * Math.cos(a), 0.003) && near(own.y, 70 + 10 * Math.sin(a), 0.003) && near(own.heading, a, 1e-4), JSON.stringify(own)); return `at ${own.x.toFixed(2)}, ${own.y.toFixed(2)}`;
    });
  }, 400000);

  test('redraw: with Python the curves of a scissors crossover and of a slip crossing follow in the file when both their tracks are moved alike (P-2415)', async (assert) => {
    if (!(await python())) return SKIP; const nothing = D.t('model.edit.lineredraw.nothing'); const text = await D.require('tests/fixtures/crossing-turnouts-fixture').text();
    return inFile(text, 'Växlarna', async (file) => {
      const ends = async () => new Map(Array.from((await file.lines()).values(), (/** @type {any} */ x) => [x.a.name, { guid: x.a.guid, at: [0, x.was.length / 2, x.was.length].map((d) => x.was.at(d)) }])); const was = await ends(); const ids = await file.guids(); assert.equal(was.size, 8, Array.from(was.keys()).join(', '));
      const turn = Math.PI / 6; const moved = (/** @type {any} */ p) => [p.x * Math.cos(turn) - p.y * Math.sin(turn) + 7, p.x * Math.sin(turn) + p.y * Math.cos(turn) - 3];
      for (const [name, tracks] of /** @type {Array<[string, string[]]>} */ ([['Växel 1', ['Spår 1', 'Spår 2']], ['Växel 2', ['Spår 3', 'Spår 4']]])) {
        const got = await file.redraw(tracks.map((k) => { const { guid, at } = was.get(k); return { tool: 'edit_alignment', args: Object.assign({}, ALIGN, { id: guid, start: moved(at[0]), direction: (at[0].heading + turn) * 180 / Math.PI }) }; }));
        assert.ok(got.said.includes(name), got.said); assert.deepEqual(got.steps.map((/** @type {any} */ x) => x.tool), ['edit_alignment', 'edit_alignment'], name + ': both curves'); assert.ok(got.left.includes(nothing) && got.after.includes(nothing), `${name}: ${got.left} / ${got.after}`);
      }
      const now = await ends(); for (const [name, x] of was) now.get(name).at.forEach((/** @type {any} */ p, /** @type {number} */ i) => { const want = moved(x.at[i]); assert.ok(Math.hypot(p.x - want[0], p.y - want[1]) < 0.005 && near(p.z, x.at[i].z, 0.005) && near(Math.sin(p.heading - x.at[i].heading - turn), 0, 1e-3), `${name} at ${i}: ${JSON.stringify(p)}, not ${want}`); });
      assert.deepEqual(await file.guids(), ids, 'the same elements'); return `${was.size} lines, ${ids.length} elements`;
    });
  }, 600000);
})();
