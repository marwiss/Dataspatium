// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The picture before the checks (B-437): a change of a model is drawn before it is tried against what is already there, says so in sight, and
 * is written in the model by no way before that is done. Python and the clash engine are stood in for; own test data, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const { t } = D.require('ui/i18n');
  const datasets = D.require('data/datasets'); const model = D.require('data/model'); const recipes = D.require('data/recipes');
  const ID = 'cd'.repeat(16); const STEPS = [{ tool: 'set_name', id: 1, name: 'Vägg A' }];
  const fault = async (/** @type {() => Promise<any>} */ work) => { try { await work(); return ''; } catch (err) { return String((err && /** @type {any} */ (err).message) || err); } };

  /** A model whose changes are answered at once, and whose check waits for `go`. @param {(kit: any) => Promise<any>} work */
  async function withModel(work) {
    await D.ensure(['draw', 'bearbeta', 'ai', 'engines', 'import']); const { bridge } = D.require('data/python-bridge'); const way = D.require('analysis/change-clashes'); const ops = D.require('data/ifc-ops');
    const real = { run: bridge.runIfcChangeset, of: way.of }; const meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 3 }), { format: 'model' }, null, 'Bilden först');
    const text = async () => new TextDecoder().decode((await model.original(meta.id)).bytes); const before = await text(); const order = /** @type {string[]} */ ([]); const kit = { id: meta.id, ops, text, order, fail: false, go: () => {}, runs: 0 };
    bridge.runIfcChangeset = async (/** @type {any[]} */ changes) => { kit.runs++; return { bytes: new TextEncoder().encode(before.replace("'Vägg 1.1'", "'Vägg A'")), log: [],
      info: { elements: 9, entities: 1, file: 'testhus.ifc', operations: changes.length, created: [], changed: [], deleted: [], findings: [], errors: 0, notes: [], express: { ran: false }, near: { made: [], moved: [], tried: [1], joined: [], openings: [] } } }; };
    way.of = async () => { order.push('begun'); await new Promise((done) => { kit.go = () => done(0); }); order.push('checked'); if (kit.fail) throw new Error('made up'); return { said: ['i vägen'], clashes: { tried: 1, count: 1, left_out: 0, untried: null, list: [] } }; };
    try { return await work(kit); } finally { bridge.runIfcChangeset = real.run; way.of = real.of; kit.go(); ops.forgetPreview(); await datasets.remove(meta.id).catch(() => {}); }
  }

  test('draw first: a change whose check waits is refused where the model is changed, and goes in once it is done', async (assert) => withModel(async (kit) => {
    const { ops, id, text, order } = kit; const args = { changes: JSON.stringify(STEPS), changeset_id: ID }; const was = await text(); const approve = () => recipes.apply(id, 'ifc_changeset', args);
    const got = await ops.previewChangeset(id, STEPS, { changesetId: ID, near: 'later' }); assert.deepEqual([typeof got.later, order, got.report.clashes, got.report.near], ['function', [], undefined, undefined], 'answered before the check has begun');
    const no = t('op.err.ifc_changeset.unchecked'); assert.equal(await fault(approve), no, 'before it has begun'); const done = got.later(); assert.equal(got.later(), done, 'one check'); await D.require('tests/person').waitFor(() => order.length === 1, 10000, 'begun');
    assert.equal(await fault(approve), no, 'while it runs'); assert.equal(await text(), was, 'the model as it was'); kit.go(); const said = await done;
    assert.deepEqual([said.failed, said.report.clashes.count, said.report.notes], [false, 1, ['i vägen']]); await approve(); assert.ok((await text()).includes("'Vägg A'")); assert.equal(kit.runs, 1, 'the approval took what the preview made');
    // One that could not be made says so. Another preview of the same change is waited for by itself, and the check that is the answer's own is there from the start.
    kit.fail = true; const bad = await ops.previewChangeset(id, STEPS, { changesetId: ID, near: 'later' }); const bads = bad.later(); await D.require('tests/person').waitFor(() => order.length === 3, 10000, 'begun again');
    const newer = await ops.previewChangeset(id, STEPS, { changesetId: ID, near: 'later' }); kit.go(); assert.equal((await bads).failed, true); assert.equal(await fault(approve), no, 'the older check does not let the newer change through');
    kit.fail = false; const last = newer.later(); await D.require('tests/person').waitFor(() => order.length === 5, 10000, 'the newer'); kit.go(); await last;
    const whole = ops.previewChangeset(id, STEPS, { changesetId: ID, near: true }); await D.require('tests/person').waitFor(() => order.length === 7, 10000, 'within the answer'); kit.go(); const all = await whole; assert.deepEqual([all.later, all.report.clashes.count], [null, 1]);
    return order.join(' ');
  }), 90000);

  test('draw first: what Python tries is left until the picture is drawn, and is of the newest change alone', async (assert) => withModel(async (kit) => {
    const { ops, id, text, order } = kit; const { bridge } = D.require('data/python-bridge'); const stub = bridge.runIfcChangeset; const how = /** @type {any[]} */ ([]); let gives = /** @type {any} */ ({ errors: 0 });
    const args = { changes: JSON.stringify(STEPS), changeset_id: ID }; const was = await text(); const no = t('op.err.ifc_changeset.unchecked'); const refused = async () => { assert.equal(await fault(() => recipes.apply(id, 'ifc_changeset', args)), no); assert.equal(await text(), was); };
    bridge.runIfcChangeset = async (/** @type {any[]} */ steps, /** @type {any} */ file, /** @type {any} */ o) => {
      how.push([!!o.first, o.topology, String(o.sum || '').length]); const out = await stub(steps, file, o); if (!o.first) return out;
      const { errors: _errors, findings: _findings, near: _near, express: _express, ...first } = out.info; order.push('file'); const rest = gives;
      return Object.assign(out, { info: Object.assign(first, { begun: 'x' }), rest: async () => { order.push('rest'); if (rest instanceof Error) throw rest; return rest && Object.assign({}, out.info, rest); } });
    };
    const look = () => ops.previewChangeset(id, STEPS, { changesetId: ID, near: 'later' });
    try {
      const got = await look(); assert.deepEqual([order, got.report.unfinished, got.report.errors, got.report.begun, got.kept, how[0]], [['file'], true, undefined, undefined, false, [true, false, 64]], 'the file, and nothing said of what is not tried'); await refused();
      // What the wheel finds is in the way of the approval as before, and stands in the report that comes later.
      gives = { errors: 2 }; const bad = await look(); const said = await bad.later(); assert.deepEqual([said.failed, said.report.errors, said.report.unfinished, order.includes('begun')], [false, 2, undefined, false], 'faults, and no clashes looked for'); assert.equal((await got.later()).gone, true, 'the older one says nothing of the newer');
      // Python let go of it for another job: it is done once more, to its end. A newer preview has its own instead.
      gives = null; const lost = await look(); const n = how.length; const late = lost.later(); await D.require('tests/person').waitFor(() => order[order.length - 1] === 'begun', 10000, 'tried to its end'); await refused(); kit.go(); const whole = await late; assert.deepEqual([whole.failed, whole.report.errors, how.length - n, how[n][0]], [false, 0, 1, false]);
      const old = await look(); gives = { errors: 0 }; await look(); const runs = how.length; assert.deepEqual([(await old.later()).gone, how.length], [true, runs], 'not done again for nobody');
      // One that Python could not try is never approved.
      gives = new Error('made up'); const broken = await (await look()).later(); assert.deepEqual([broken.failed, broken.report.unfinished], [true, true]); await refused();
    } finally { bridge.runIfcChangeset = stub; }
    return order.join(' ');
  }), 90000);

  test('draw first: the panel draws the change, says that it is not checked, and lets nobody approve it before it is', async (assert) => withModel(async (kit) => {
    const { waitFor } = D.require('tests/person'); const overlays = D.require('ui/overlays'); const real = { apply: recipes.apply, confirm: overlays.dialog.confirm }; const applied = /** @type {any[]} */ ([]); const asked = /** @type {string[]} */ ([]); let yes = false;
    const { order } = kit; const wall = Number((await model.rowsOf(kit.id, "select id from data where typ like 'IfcWall%' order by id"))[0].id);
    recipes.apply = async (/** @type {any[]} */ ...a) => { applied.push(a[1]); return { report: {} }; }; overlays.dialog.confirm = async (/** @type {string} */ text) => { asked.push(text); return yes; };
    const p = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: kit.id, preview: async (/** @type {any} */ x) => { if (x && x.bytes) { await new Promise((r) => setTimeout(r, 30)); order.push('drawn'); } } }); document.body.appendChild(p.el);
    let dx = 0; const add = (/** @type {any} */ by) => { dx += 0.5; const out = p.add('transform_elements', { ids: [wall], dx, dy: 0, dz: 0 }, by); if (out.error) throw new Error(out.error); }; const said = () => { const el = p.el.querySelector('[data-changes-check]'); return el ? `${el.getAttribute('data-changes-check')}: ${String(el.textContent).trim()}` : ''; };
    const off = () => p.el.querySelector('[data-ai-approve]').hasAttribute('disabled'); const waits = () => waitFor(() => said().startsWith('waiting') && order[order.length - 1] === 'begun' && !p.state.previewing, 20000, 'drawn, and being checked');
    try {
      p.setMode('change');
      // The person's own: one press tries it, draws it and waits for the check, and then it goes in.
      add(null); let press = p.approveAtView(); await waits(); assert.deepEqual(order, ['drawn', 'begun'], 'the picture first'); assert.equal(said(), 'waiting: ' + t('changes.check.waiting')); assert.deepEqual([off(), applied.length], [true, 0]);
      kit.go(); await press; assert.equal(applied.length, 1);
      // An AI's: a press while it is checked does not approve it by itself, for the person has not seen what the check found.
      add({ by: 'ai' }); let tried = p.preview(); await waits(); press = p.approveAtView(); await new Promise((r) => setTimeout(r, 50)); assert.equal(applied.length, 1); kit.go(); await press; await tried;
      assert.deepEqual([applied.length, said(), off()], [1, 'done: ' + t('changes.check.done'), false]); assert.ok(String(p.el.querySelector('[data-ai-notes]').textContent).includes('i vägen'), 'what it found'); await p.approveAtView(); assert.deepEqual([applied.length, asked], [2, []]);
      // The checks that could not be made: marked, and asked about.
      kit.fail = true; add({ by: 'ai' }); tried = p.preview(); await waits(); kit.go(); await tried; assert.equal(said(), 'failed: ' + t('changes.check.failed')); await p.approveAtView(); assert.deepEqual([applied.length, asked], [2, [t('changes.check.confirm')]]); yes = true; await p.approveAtView(); assert.equal(applied.length, 3);
      // A step more while the check runs: what the older one finds is not said of the newer change.
      kit.fail = false; add({ by: 'ai' }); tried = p.preview(); await waits(); add({ by: 'ai' }); kit.go(); await tried; assert.deepEqual([said(), applied.length], ['', 3]);
    } finally { Object.assign(recipes, { apply: real.apply }); overlays.dialog.confirm = real.confirm; p.destroy(); p.el.remove(); }
    return order.join(' ');
  }), 90000);

  test('draw first: a queue of steps is cleared together, the one at fault is found in order and named, and takes no other with it', async (assert) => {
    await D.ensure(['draw', 'bearbeta', 'ai']); const make = D.require('ui/bearbeta/step-checks').create; let key = 'a'; const tried = /** @type {string[]} */ ([]); let bad = /** @type {string[]} */ ([]); let gate = /** @type {Promise<any>|null} */ (null);
    const wall = (/** @type {string} */ name, /** @type {number} */ n) => ({ tool: 'create_wall', name, ref: 'new-' + n }); const on = (/** @type {string} */ name, /** @type {number} */ n) => ({ tool: 'set_status', name, ids: ['new-' + n] });
    const names = (/** @type {any[]} */ ops) => ops.map((o) => o.name).join(''); const outcome = (/** @type {any[]} */ ops) => { const hit = ops.findIndex((o) => bad.includes(o.name)); return hit < 0 ? { errors: 0 } : { errors: 1, why: 'fel i ' + ops[hit].name }; };
    const c = make({ key: () => key, changed: () => {}, attempt: async (/** @type {any[]} */ ops) => { tried.push(names(ops)); if (gate) await gate; return outcome(ops); } });
    const say = (/** @type {any[]} */ ops) => c.of(ops).map((/** @type {any} */ m) => m.state + (m.on === undefined ? '' : m.on)).join(' '); const check = (/** @type {any[]} */ ops) => c.settle(ops, outcome(ops));
    const ops = [wall('A', 1), wall('B', 2), on('C', 2), wall('D', 3), on('E', 3)]; assert.equal(say(ops), 'waiting waiting waiting waiting waiting');
    await check(ops); assert.deepEqual([say(ops), tried], ['done done done done done', []], 'nothing found: all are cleared by the check of the picture');
    // One more and one more: what was checked stays so, and only the last can be at fault.
    const more = [...ops, wall('F', 4)]; assert.equal(say(more), 'done done done done done waiting'); bad = ['F']; await check(more); assert.deepEqual([say(more), tried], ['done done done done done failed', []], 'the others are known already'); assert.equal(c.of(more)[5].why, 'fel i F');
    // Several at once: in their order, and what builds on the one at fault is told apart.
    key = 'b'; tried.length = 0; bad = ['B', 'D']; assert.equal(say(ops), 'waiting waiting waiting waiting waiting', 'the marks are of one change set and one file'); await check(ops);
    assert.deepEqual([say(ops), tried], ['done failed rests1 failed rests3', ['A', 'AB', 'ADE', 'AD']]); assert.deepEqual(c.bad(ops), [1, 3]); assert.equal(say([...ops, on('G', 2), wall('H', 4)]), 'done failed rests1 failed rests3 rests1 waiting', 'what comes after and builds on it is told at once');
    // The person takes one out: the others are as they were found, and the fault mended by a later step is no fault.
    bad = []; await check(ops); assert.equal(say(ops), 'done done done done done');
    // The core refuses one: it is not drawn, nor what builds on it, and the refs of the others are known by what they were.
    key = 'c'; c.refuse(ops, 1, 'nej'); assert.equal(say(ops), 'waiting failed rests1 waiting waiting'); const drawn = c.drawn(ops); assert.deepEqual([names(drawn.ops), drawn.at, drawn.ops[2].ids, drawn.refs('new-2'), drawn.refs('new-1')], ['ADE', [0, 3, 4], ['new-2'], 'new-3', 'new-1']);
    await c.settle(ops, { errors: 0 }); assert.equal(say(ops), 'done failed rests1 done done'); c.retry(ops); assert.equal(say(ops), 'done waiting waiting done done');
    // A step comes while the fault is looked for: the search is given up. A check that cannot be made says so, and clears nothing.
    key = 'd'; bad = ['B']; let go = () => {}; gate = new Promise((r) => { go = () => r(0); }); const search = check(ops); assert.equal(c.looking(), true); c.stop(); go(); await search; gate = null; assert.deepEqual([say(ops), c.looking()], ['waiting waiting waiting waiting waiting', false]);
    await c.settle(ops, { errors: 0, failed: true }); assert.equal(say(ops), 'untried untried untried untried untried'); return 'ok';
  });

  test('draw first: the panel draws the others when the core refuses one step, names it, and approves nothing before it is taken out', async (assert) => withModel(async (kit) => {
    const { waitFor } = D.require('tests/person'); const { bridge } = D.require('data/python-bridge'); const stub = bridge.runIfcChangeset; const applied = /** @type {any[]} */ ([]); const real = recipes.apply; const sent = /** @type {number[]} */ ([]); const drawn = /** @type {any[]} */ ([]); let no = 1; let fault = 0;
    const walls = (await model.rowsOf(kit.id, "select id from data where typ like 'IfcWall%' order by id")).map((/** @type {any} */ r) => Number(r.id)); recipes.apply = async (/** @type {any[]} */ ...a) => { applied.push(JSON.parse(a[2].changes).length); return { report: {} }; };
    bridge.runIfcChangeset = async (/** @type {any[]} */ steps, /** @type {any} */ file, /** @type {any} */ o) => { sent.push(steps.length); const at = steps.findIndex((x) => x.dx === no); if (at >= 0) throw new Error(`Traceback (most recent call last):\nDataspatiumError: step ${at + 1} (transform_elements): made up`); const out = await stub(steps, file, o); const wrong = steps.some((x) => x.dx === fault); delete out.info.near; const records = steps.map((x, i) => ({ step: i + 1, tool: 'transform_elements', made: [], resources: [], more: 0, instances: 0, created: [], changed: x.ids, deleted: [] })); return Object.assign(out, { info: Object.assign(out.info, { steps: records, errors: wrong ? 1 : 0, findings: wrong ? [{ level: 'error', message: 'påhittat', ifc_class: 'IfcWall', id: walls[0] }] : [] }) }); };
    const p = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: kit.id, mode: 'change', changesApart: true, preview: async (/** @type {any} */ x) => { if (x && x.bytes) drawn.push(x.steps); } }); document.body.appendChild(p.changesEl); const q = (/** @type {string} */ sel) => /** @type {any} */ (p.changesEl.querySelector(sel));
    const add = (/** @type {number} */ dx) => { const out = p.add('transform_elements', { ids: [walls[dx % walls.length]], dx, dy: 0, dz: 0 }); if (out.error) throw new Error(out.error); }; const marks = () => Array.from(p.changesEl.querySelectorAll('[data-step-check]')).map((x) => x.getAttribute('data-step-check')).join(' '); const off = () => q('[data-ai-approve]').hasAttribute('disabled');
    try {
      add(3); add(1); add(2); await p.preview(); await waitFor(() => marks() === 'done failed done', 10000, 'the marks: ' + marks()); assert.deepEqual([sent, drawn, off()], [[3, 2], [3], true], 'the others drawn without it, and nothing to approve'); assert.ok(q('[data-changes-error]') && q('[data-changes-fault="2"]').textContent.includes(t('changes.check.others', { n: 2 })), q('[data-changes-fault]').textContent);
      await p.approve(); await p.approveAtView(); assert.deepEqual(applied, [], 'no way round it'); p.dropStep(1); await waitFor(() => p.state.changeset.ops.length === 2 && !q('[data-changes-fault]'), 10000, 'taken out'); await p.preview(); assert.deepEqual([marks(), off()], ['done done', false]);
      // A step that can be drawn and breaks a rule stays in the picture, and is found among the others.
      no = 0; fault = 5; add(5); add(4); await p.preview(); assert.deepEqual([marks(), off(), q('[data-changes-fault]').getAttribute('data-changes-fault')], ['done done failed done', true, '3']); assert.ok(q('[data-step-check="failed"]').textContent.includes('påhittat')); assert.deepEqual(p.faultIds(), [walls[5 % walls.length]], 'what is marked in the picture'); const why = p.faultText(true); assert.ok(why.startsWith(t('changes.check.fault.why', { step: '3', why: '' })) && why.endsWith('påhittat'), 'one sentence for the strip: ' + why); assert.deepEqual([p.changesEl.textContent.split('påhittat').length - 1, !!q('[data-changes-check]'), !!q('[data-ai-findings-said]'), q('[data-ai-findings]').getAttribute('data-ai-findings')], [1, false, false, '1'], 'the fault is said once, and nothing says that all is checked'); await p.approve(); assert.deepEqual(applied, []);
      // Ångra takes the last one, whichever is at fault.
      p.add('manage_changeset', { action: 'remove_last' }); await waitFor(() => p.state.changeset.ops.length === 3 && !p.state.previewing, 10000, 'the last one gone'); await p.preview(); assert.deepEqual([marks(), off()], ['done done failed', true]); p.dropStep(2); await waitFor(() => p.state.changeset.ops.length === 2, 10000, 'and the one at fault'); await p.preview(); assert.equal(off(), false); await p.approve(); assert.deepEqual(applied, [2]);
    } finally { bridge.runIfcChangeset = stub; Object.assign(recipes, { apply: real }); p.destroy(); p.changesEl.remove(); }
    return sent.join(' ');
  }), 90000);
})();
