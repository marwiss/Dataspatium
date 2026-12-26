// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of faults reported and followed (P-2549): requests and orders read from a file with their states, the steps for each, the phone's flow in a frame of 360 px from a
 * room's label to a BCF file after the review, the section in the logbook that takes it in and follows it to done, and with Python the chain made by the core in IFC4
 * and IFC 4.3 and read back. Who reported is never in a step. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const load = () => D.ensure(['ai', 'analysera', 'import', 'export', 'draw', 'bearbeta', 'kontrollera', 'share', 'mobile']);
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(/** @type {() => any} */ fn, label = 'condition', ms = 8000) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  const errorOf = (/** @type {() => any} */ fn) => { try { fn(); } catch (err) { return /** @type {Error} */ (err).message; } return ''; };
  /** A house with two rooms, and what the test adds. @param {(m: any, rooms: number[], guids: string[]) => void} [more] */
  function house(more, schema = 'IFC4') {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'fel.ifc' }); const guids = /** @type {string[]} */ ([]);
    const rooms = [['101', 'Kök', 2], ['102', 'Bad', 6]].map(([n, long, x]) => { const g = m.G(); guids.push(g); return m.add(`IFCSPACE('${g}',$,'${n}',$,$,#${m.place(x, 2, 0)},#${m.box(3, 3, 2.5)},'${String(long).replace('ö', '\\X2\\00F6\\X0\\')}',.ELEMENT.,.INTERNAL.,$)`); });
    m.aggregate(m.storeys[0], rooms); if (more) more(m, rooms, guids);
    return { m, rooms, guids, file: new File([m.text().replace("FILE_SCHEMA(('IFC4'))", `FILE_SCHEMA(('${schema}'))`)], 'fel.ifc') };
  }
  /** Four faults: reported, ordered, started by its task and closed without an order, and an order that answers none, done. */
  function known(/** @type {any} */ m, /** @type {number[]} */ rooms) {
    const req = (/** @type {string} */ id, /** @type {string} */ status) => m.add(`IFCACTIONREQUEST('${m.G()}',$,'Kran ${id}','Vatten och avlopp',$,'${id}',.PHONE.,${status ? `'${status}'` : '$'},'Droppar hela tiden')`); const order = (/** @type {string} */ id, /** @type {string} */ status) => m.add(`IFCPROJECTORDER('${m.G()}',$,'Laga ${id}',$,$,'${id}',.MAINTENANCEWORKORDER.,'${status}',$)`);
    const task = (/** @type {string} */ name, /** @type {string} */ from, /** @type {string} */ to) => m.add(`IFCTASK('${m.G()}',$,'${name}',$,$,$,$,$,$,.F.,$,#${m.add(`IFCTASKTIME($,$,$,$,$,'2026-03-01','2026-03-02',$,$,$,$,$,$,$,$,$,${from},${to},$,$)`)},.MAINTENANCE.)`);
    const control = (/** @type {number} */ by, /** @type {number[]} */ of) => m.add(`IFCRELASSIGNSTOCONTROL('${m.G()}',$,$,$,${m.list(of)},$,#${by})`);
    const r = [req('F-1', ''), req('F-2', 'Urgent'), req('F-3', 'Schedule'), req('F-4', 'NoAction')]; const o = [order('A-2', 'ISSUED'), order('A-3', 'ISSUED'), order('A-9', 'Klart hos oss')]; const k = [task('Byt packning', '$', '$'), task('Byt kran', "'2026-03-01T08:00:00'", '$'), task('Olja', '$', "'2026-02-02T00:00:00'")];
    for (const x of r) control(x, [rooms[0]]); control(r[1], [o[0]]); control(r[2], [o[1]]); control(o[0], [k[0]]); control(o[1], [k[1]]); control(o[2], [k[2], rooms[1]]);
    m.add(`IFCRELNESTS('${m.G()}',$,$,$,#${k[0]},${m.list(['Tätt', 'Städat'].map((n) => m.add(`IFCPROCEDURE('${m.G()}',$,'${n.replace('ä', '\\X2\\00E4\\X0\\')}',$,$,$,$,$)`)))})`);
    const s = m.add(`IFCWORKSCHEDULE('${m.G()}',$,'Sk\\X2\\00F6\\X0\\tsel',$,$,'MAINTENANCE','2026-01-01',$,$,$,$,'2026-01-01',$,.PLANNED.)`); control(s, [k[0]]);
  }

  test('faults: requests and orders are read with their rooms, orders, tasks and points, and each has its state', async (assert) => {
    await load(); const f = D.require('data/faults'); const h = house(known); const read = await D.require('data/log-events').load(new Uint8Array(await h.file.arrayBuffer()));
    assert.deepEqual([read.requests.length, read.orders.length], [4, 3]); const rows = f.rowsOf(read, '2026-02-15');
    assert.deepEqual(rows.map((/** @type {any} */ r) => [r.ident, r.state, r.urgent]), [['F-1', 'reported', false], ['F-2', 'ordered', true], ['F-3', 'started', false], ['A-9', 'done', false], ['F-4', 'noaction', false]]);
    const two = rows[1]; assert.deepEqual([two.points, two.due, two.late, two.places.map((/** @type {any} */ p) => p.guid), two.about], [['Tätt', 'Städat'], '2026-03-02', false, [h.guids[0]], 'Vatten och avlopp']); assert.equal(f.rowsOf(read, '2026-04-01')[1].late, true);
    assert.deepEqual([rows[3].day, rows[3].other, rows[3].request], ['2026-02-02', 'Klart hos oss', null], 'another program\'s own word is told as it is');
    assert.deepEqual(D.require('data/upkeep').rowsOf(read).length, 0, 'the work of an order is followed with the order, not among the upkeep');
    return 'ok';
  }, 60000);

  test('faults: the steps write the report, order it with its points, begin it and close it only when every point is ticked', async (assert) => {
    await load(); const f = D.require('data/faults'); const w = D.require('ai/write-tools'); const cs = w.create('fel'); const read = { schema: 'IFC4', old: false, plans: {}, names: [], events: [], requests: [], orders: [] };
    const put = (/** @type {any[]} */ steps) => { const offset = cs.refs; for (const x of steps) { const r = w.call(cs, x.tool, w.rebase(x.args, offset)); assert.ok(r.ok, x.tool + ': ' + JSON.stringify(r)); } };
    const asked = f.requestSteps(read, [{ ident: 'F-1', words: 'Kranen droppar\nSedan i mars', subject: 'Vatten', how: 'PHONE', day: '2026-12-25', ids: [7], documents: [{ name: 'a.jpg', sum: 'a'.repeat(64) }] }, { ident: 'F-2', words: 'Lampan', ids: [] }]);
    assert.deepEqual(asked.map((/** @type {any} */ s) => s.tool), ['create_action_request', 'set_document', 'create_action_request']); assert.deepEqual([asked[0].args.name, asked[0].args.long_description, asked[1].args.ids, asked[2].args.ids], ['Kranen droppar', 'Kranen droppar\nSedan i mars\n' + t('logbook.fault.reported.on', { day: '2026-12-25' }), ['new-1'], null]); put(asked);
    const row = /** @type {any} */ ({ request: { id: 40 }, orders: [], ident: 'F-1', about: 'Vatten', places: [{ id: 7 }] }); const v = { what: 'Byt packning', due: '2027-01-10', organisation: 'Rör AB', points: '- Tätt\n\nStädat', urgent: true };
    const ordered = f.orderSteps(read, [], row, v); assert.deepEqual(ordered.map((/** @type {any} */ s) => s.tool), ['create_work_schedule', 'create_task', 'create_project_order', 'set_task_time', 'assign_phase', 'assign_actor', 'set_entity_attributes']);
    assert.deepEqual([ordered[1].args.schedule, ordered[1].args.procedures, ordered[2].args.tasks, ordered[2].args.requests, ordered[2].args.identification, ordered[6].args.attributes], ['new-1', ['Tätt', 'Städat'], ['new-2'], [40], 'A-1', { Status: 'Urgent' }]); put(ordered);
    const order = cs.ops.find((/** @type {any} */ op) => op.tool === 'create_project_order'); assert.deepEqual([order.tasks, order.ref], [['new-4'], 'new-5'], 'counted after what waits'); for (const op of cs.ops) assert.ok(w.describe(op) && !/^ai\./.test(w.describe(op)), op.tool); assert.ok(w.describe(cs.ops.find((/** @type {any} */ op) => op.tool === 'create_task')).includes(t('ai.change.task.points', { n: 2 })));
    assert.equal(f.orderSteps(read, cs.ops, row, v)[0].tool, 'create_task', 'the plan that waits is used');
    const on = Object.assign({}, row, { order: { id: 50 }, points: ['Tätt', 'Städat'], tasks: [{ id: 51, started: '2027-01-08' }] }); assert.deepEqual(f.startSteps(on, '2027-01-08').map((/** @type {any} */ s) => s.args.actual_start || s.args.attributes.Status), ['2027-01-08', 'STARTED', 'STARTED']);
    assert.equal(errorOf(() => f.doneSteps(on, '2027-01-09', [1])), t('logbook.fault.err.points', { n: 1 })); assert.equal(errorOf(() => f.doneSteps(on, '2027-01-07', [0, 1])), t('logbook.event.err.order')); const closed = f.doneSteps(on, '2027-01-09', [0, 1]); assert.deepEqual(closed.map((/** @type {any} */ s) => [s.tool, s.args.task || s.args.id]), [['set_task_time', 51], ['set_entity_attributes', 51], ['set_entity_attributes', 50]]); put(closed);
    assert.deepEqual(f.closeSteps(row)[0].args, { id: 40, attributes: { Status: 'NoAction' } }); assert.equal(errorOf(() => f.requestSteps(read, [{ ident: 'F-3', words: ' ', ids: [] }])), t('logbook.fault.err.words')); assert.equal(errorOf(() => f.requestSteps(Object.assign({}, read, { old: true }), [])), t('logbook.event.err.old'));
    // The checks of the two operations themselves.
    for (const [tool, args, words] of /** @type {[string, any, string][]} */ ([['create_action_request', { name: ' ' }, 'name is required'], ['create_action_request', { name: 'x', predefined_type: 'FAXAT' }, 'predefined_type must be'], ['create_project_order', { name: 'x', requests: ['new-4'] }, 'is made by create_task'], ['create_project_order', { name: 'x', ids: ['new-1'] }, 'is made by create_action_request'], ['create_task', { name: 'x', procedures: [''] }, 'procedures[0]']])) assert.ok(String(w.call(cs, tool, args).error).includes(words), words);
    return 'ok';
  }, 60000);

  test('faults: from a room\'s code on the phone to a BCF file without the name, and with it when it is kept', async (assert) => {
    await load(); const idb = D.require('platform/storage/idb'); const mobile = D.require('mobile/app'); const report = D.require('data/fault-report'); const datasets = D.require('data/datasets');
    const sheet = document.createElement('link'); sheet.rel = 'stylesheet'; sheet.href = new URL('../src/mobile/mobile.css', location.href).href; await new Promise((resolve) => { sheet.onload = resolve; sheet.onerror = resolve; document.head.appendChild(sheet); });
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:360px; height:740px; overflow:auto; z-index:5; background:var(--dm-bg)'; document.body.appendChild(root);
    const h = house(known); let model = /** @type {any} */ (null); let app = /** @type {any} */ (null); let form = /** @type {any} */ (null);
    const press = (/** @type {string} */ label) => { const b = Array.from(root.querySelectorAll('dm-button')).find((x) => x.getAttribute('label') === label); if (!b) throw new Error('no button: ' + label); /** @type {HTMLElement} */ (b.querySelector('button')).click(); };
    const set = (/** @type {string} */ name, /** @type {string} */ value, type = 'input') => { const el = /** @type {any} */ (root.querySelector(`[data-field="${name}"]`)); el.value = value; el.dispatchEvent(new Event(type, { bubbles: true })); };
    const review = async (/** @type {(d: Element) => void} */ take) => { const d = await waitFor(() => document.querySelector('dialog[open] [data-review-issue]'), 'the review'); take(d); const all = d.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button button'); all[all.length - 1].click(); };
    try {
      model = await D.require('io/import').run(h.file, { format: 'model' }, null, 'Felhuset'); const read = await D.require('data/log-events').load(new Uint8Array(await h.file.arrayBuffer()));
      const places = await D.require('data/fault-form').placesOf(model, read); assert.deepEqual(places.map((/** @type {any} */ p) => p.typ), ['IfcSpace', 'IfcSpace', 'IfcBuildingStorey']); const kitchen = places.find((/** @type {any} */ p) => p.guid === h.guids[0]);
      assert.ok(kitchen.box && Math.abs(kitchen.box[0] - 0.5) < 0.02 && kitchen.told.length === 3 && !kitchen.told.some((/** @type {any} */ x) => x.state === 'noaction'), JSON.stringify(kitchen));
      const made = await D.require('data/fault-form').formOf(model, places); form = made.form; app = await mobile.start(root, { hash: '' }); const kept = await mobile.keep(made.pack.blob, made.pack.name, 'Datorn'); app.state.bundles = await mobile.listBundles(); await app.field.adopt(kept);
      await app.field.open((await mobile.listBundles()).find((/** @type {any} */ b) => b.kind === 'form' && b.form.id === form.id)); await waitFor(() => root.querySelector('[data-fault-card]'), 'the page'); assert.equal(root.querySelectorAll('[data-fault-place]').length, 3); assert.ok(root.scrollWidth <= root.clientWidth + 1, 'nothing off the side');
      const head = root.querySelector('.dm-m-title'); const words = head.textContent; head.textContent = 'Störungsmeldungen in Felhuset und seinem Nachbarn'; assert.ok(head.scrollWidth <= head.clientWidth && head.getBoundingClientRect().height > 40 && root.scrollWidth <= root.clientWidth + 1, 'a long title is read whole, on two lines'); head.textContent = words;

      // The label's link, as the camera reads it; another building's code says so and begins nothing.
      app.canScan = () => true; let code = 'https://example.invalid/#/bearbeta/x%3Felement%3D3Annat0000000000000000'; app.scanText = async (/** @type {(x: string) => boolean} */ fit) => (fit(code) ? code : null);
      await app.field.remark.scan(); assert.ok(!app.field.edit, 'not a room here'); code = `https://example.invalid/#/bearbeta/x%3Felement%3D${h.guids[0]}`; await app.field.remark.scan();
      await waitFor(() => app.state.screen === 'fieldrow' && root.querySelector(`[data-fault-row="${h.guids[0]}"]`), 'the report'); assert.equal(/** @type {any} */ (root.querySelector('[data-fault-told]')).dataset.faultTold, '3', 'what is reported there already');
      press(t('common.save')); await waitFor(() => Array.from(root.querySelectorAll('.dm-field-error')).some((e) => !(/** @type {any} */ (e).hidden) && e.textContent === t('field.err.required')), 'the words asked for');
      set('amne', 'water', 'change'); set('anmarkning', 'Kranen droppar, ring 070-123 45 67'); set('anmalare', 'Testa Testsson'); press(t('common.save')); await waitFor(() => app.field.rows.length === 1 && app.state.screen === 'field', 'kept'); assert.ok(root.textContent.includes('101'), 'the room on the row');

      // As the review proposes: the number is masked and the name taken out.
      const first = app.field.packages(app.field.rows); await review((d) => { assert.ok(d.querySelector('[data-review-issue-people]') && d.querySelector('[data-review-issue-texts]'), 'both are asked about'); }); const [pack] = await first; assert.ok(/\.bcfzip$/.test(pack.name), pack.name);
      const bytes = new Uint8Array(await pack.data.arrayBuffer()); const [one] = await report.read(bytes); assert.deepEqual([one.by, one.subject, one.places, /^F-[0-9A-F]{8}$/.test(one.ident)], ['', t('fault.subject.water'), [h.guids[0]], true]); assert.ok(one.words.startsWith('Kranen droppar') && !one.words.includes('123 45 67'), one.words);
      const raw = await D.require('data/bcf-xml').read(bytes); assert.ok(raw.topics[0].topic_type === 'Fault' && raw.topics[0].title.startsWith('101') && !JSON.stringify([raw.topics, raw.comments]).includes('Testsson') && raw.viewpoints.length === 1, JSON.stringify(raw.topics));
      // Kept by the person it goes along, as the report's author, and the report has the same number.
      const again = app.field.packages(app.field.rows); await review((d) => { const p = /** @type {any} */ (d.querySelector('[data-review-issue-people]')); p.value = 'keep'; p.dispatchEvent(new Event('change', { bubbles: true })); }); const [same] = await report.read(new Uint8Array(await (await again)[0].data.arrayBuffer())); assert.deepEqual([same.by, same.ident], ['Testa Testsson', one.ident]);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      if (app) { if (form) { await idb.setSetting('mobile.field.rows.' + form.id, []); await idb.setSetting('mobile.field.draft.' + form.id, null); } app.destroy(); for (const b of await mobile.listBundles()) await mobile.removeBundle(b.id); }
      if (model) await datasets.remove(model.id).catch(() => {}); root.remove(); sheet.remove();
    }
    return 'ok';
  }, 120000);

  /** A report's file as the phone sends it. @param {string} guid the room's */
  async function sent(guid, by = 'Testa Testsson', words = 'Lampan blinkar') {
    const canvas = document.createElement('canvas'); canvas.width = 40; canvas.height = 30; /** @type {any} */ (canvas.getContext('2d')).fillRect(0, 0, 40, 30); const photo = new Uint8Array(await (await new Promise((r) => canvas.toBlob(r, 'image/jpeg'))).arrayBuffer());
    const report = D.require('data/fault-report'); const of = { name: 'Felhuset', header: [], subjects: [{ value: 'electric', label: 'El' }] }; const row = { id: 'rad-' + Math.random(), createdAt: '2026-12-25T10:00:00Z', values: { amne: 'electric' }, place: { guid, name: '102 Bad' } };
    return new File([await report.write(of, [await report.itemOf(of, row, { words, by, photos: [{ name: 'x.jpg', type: 'image/jpeg', bytes: photo }] })])], 'fel.bcfzip');
  }
  test('faults: the logbook takes in what the phone sent, follows it on the row and never writes who reported', async (assert) => {
    await load(); const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]); const h = house(known); let view = /** @type {any} */ (null); let ops = /** @type {any[]} */ ([]);
    try {
      const model = await D.require('io/import').run(h.file, { format: 'model' }, null, 'Felhuset'); made.push(model.id); const read = await D.require('data/log-events').load(new Uint8Array(await h.file.arrayBuffer()));
      const before = new Set((await datasets.list()).map((/** @type {any} */ d) => d.id)); await D.require('io/import').run(await sent(h.guids[1]), {}, null, 'Från telefonen'); for (const d of await datasets.list()) if (!before.has(d.id)) made.push(d.id);
      const w = D.require('ai/write-tools'); const cs = w.create('fel-ui'); const given = /** @type {any[][]} */ ([]);
      view = D.require('ui/bearbeta/log-faults').create({ datasetId: () => model.id, name: () => 'Felhuset', ops: () => ops, picked: () => [h.rooms[0]], addAll: async (/** @type {any[]} */ steps) => { given.push(steps); const offset = cs.refs; for (const x of steps) { const r = w.call(cs, x.tool, w.rebase(x.args, offset)); if (!r.ok) return { refused: { error: r.error } }; } ops = cs.ops; return { refused: null }; } });
      document.body.append(view.el); const q = (/** @type {string} */ s) => view.el.querySelector(s); const press = (/** @type {string} */ s) => { const el = q(s); if (!el) throw new Error('no ' + s); (el.querySelector('button') || el).click(); }; await view.show(read);
      assert.equal(q('[data-log-fault-rows]').dataset.logFaultRows, '5'); assert.deepEqual(Array.from(view.el.querySelectorAll('[data-log-fault-row]')).map((/** @type {any} */ x) => x.dataset.logFaultState), ['reported', 'ordered', 'started', 'done', 'noaction']);

      // Taken in with its photo; the words and the room, not the name.
      await waitFor(() => q('[data-log-fault-news]'), 'the report from the phone'); press('[data-log-fault-take]'); await waitFor(() => given.length === 1, 'the steps'); const [asked, paper] = given[0]; assert.deepEqual([asked.tool, asked.args.name, asked.args.description, asked.args.ids, paper.tool], ['create_action_request', 'Lampan blinkar', 'El', [h.rooms[1]], 'set_document']);
      assert.ok(!JSON.stringify(given).includes('Testsson') && (await D.require('data/log-files').list(model.id)).some((/** @type {any} */ f) => paper.args.identification === 'sha256:' + f.sum), 'the photo is kept beside the model'); await waitFor(() => q('[data-log-fault-coming]') && !q('[data-log-fault-news]'), 'not offered twice');

      // Ordered from the row, and then it waits.
      const key = q('[data-log-fault-state="reported"]').dataset.logFaultRow; press(`[data-log-fault-order="${key}"]`); const form = view.form(); assert.equal(form.state.values.points, t('logbook.fault.points.usual'));
      Object.assign(form.state.values, { organisation: 'Rör AB', due: '2027-01-10' }); assert.ok(await form.go(), form.state.error);
      assert.ok(given[1].some((/** @type {any} */ s) => s.tool === 'create_project_order' && s.args.requests[0] === Number(key)) && q(`[data-log-fault-row="${key}"] [data-log-fault-waits]`), 'waits in Ändringar');
      // Done only with every point ticked.
      const two = q('[data-log-fault-state="ordered"]').dataset.logFaultRow; press(`[data-log-fault-done="${two}"]`); const close = view.form();
      close.state.values.point0 = true; assert.ok(!(await close.go())); assert.equal(close.state.error, t('logbook.fault.err.points', { n: 1 })); close.state.values.point1 = true; assert.ok(await close.go(), close.state.error); assert.equal(given[2].length, 3);
      // One told about by telephone, its number masked as the review proposes.
      press('[data-log-fault-new]'); const fresh = view.form();
      fresh.state.values.words = 'Dörren kärvar, ring 070-123 45 67'; const going = fresh.go(); const d = await waitFor(() => document.querySelector('dialog[open] [data-review-issue]'), 'the review'); assert.ok(d.textContent.includes(t('logbook.fault.review'))); const all = d.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button button'); all[all.length - 1].click(); assert.ok(await going, fresh.state.error);
      assert.ok(!JSON.stringify(given[3]).includes('123 45 67') && given[3][0].args.ids[0] === h.rooms[0], JSON.stringify(given[3]));
      // A file read again has nothing new. Saved, the row tells who reported, out of the file.
      assert.equal(await view.take(await D.require('data/fault-report').read(new Uint8Array(await (await sent(h.guids[1], '', 'Lampan blinkar')).arrayBuffer())).then((/** @type {any[]} */ x) => x.map((y) => Object.assign(y, { ident: asked.args.identification })))), t('logbook.fault.err.had'));
      const saved = Object.assign({}, read, { requests: read.requests.concat(Object.assign({}, read.requests[0], { id: 9999, ident: asked.args.identification })) }); ops = []; await view.show(saved); assert.ok(q('[data-log-fault-row="9999"] [data-log-fault-by]').textContent.includes('Testsson'), 'beside the report, from the file');
    } finally { for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); if (view) { view.destroy(); view.el.remove(); } for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('faults with Python: the core writes the report, its order and its points, and it is followed to done and told in the logbook, in IFC4 and IFC 4.3', async (assert) => {
    await load(); await D.ensure(['engines']); if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const f = D.require('data/faults'); const w = D.require('ai/write-tools'); const io = D.require('data/ifc-ops'); const events = D.require('data/log-events'); const made = /** @type {string[]} */ ([]);
    try {
      for (const schema of ['IFC4', 'IFC4X3_ADD2']) {
        let bytes = new Uint8Array(await house(undefined, schema).file.arrayBuffer()); let n = 0;
        const go = async (/** @type {(read: any, row: any) => any[]} */ steps) => {
          const ds = (await D.require('io/import').run(new File([bytes], 'fel.ifc'), { format: 'model' }, null, 'Fel')).id; made.push(ds); const read = await events.load(bytes); const cs = w.create(`fel-${schema}-${n++}`.toLowerCase());
          for (const x of steps(read, f.rowsOf(read)[0])) { const r = w.call(cs, x.tool, x.args, { by: 'hand' }); assert.ok(r.ok, x.tool + ': ' + JSON.stringify(r)); } const out = await io.previewChangeset(ds, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); bytes = out.bytes; return events.load(bytes);
        };
        const rooms = [...new TextDecoder().decode(bytes).matchAll(/#(\d+)=IFCSPACE\(/g)].map((m) => Number(m[1]));
        const one = await go((read) => f.requestSteps(read, [{ ident: 'F-AB', words: 'Kranen droppar', subject: 'Vatten', how: 'PHONE', day: '2026-12-25', ids: [rooms[0]], documents: [{ name: 'a.jpg', sum: 'b'.repeat(64) }] }])); let row = f.rowsOf(one)[0]; assert.deepEqual([row.state, row.ident, row.places.length, row.documents[0].sum], ['reported', 'F-AB', 1, 'b'.repeat(64)], schema);
        const two = await go((read, r) => f.orderSteps(read, [], r, { what: 'Byt packning', due: '2027-01-10', organisation: 'Rör AB', points: 'Tätt\nStädat' })); row = f.rowsOf(two, '2027-01-01')[0]; assert.deepEqual([row.state, row.points, row.due, row.actors, row.tasks[0].plan, two.requests[0].status], ['ordered', ['Tätt', 'Städat'], '2027-01-10', ['Rör AB'], 'MAINTENANCE', 'Schedule'], schema);
        assert.equal(f.rowsOf(await go((_read, r) => f.startSteps(r, '2027-01-08')))[0].state, 'started', schema); const last = await go((_read, r) => f.doneSteps(r, '2027-01-09', [0, 1])); row = f.rowsOf(last)[0]; assert.deepEqual([row.state, row.day, last.orders[0].status], ['done', '2027-01-09', 'DONE'], schema);
        assert.ok(events.done(last).some((/** @type {any} */ e) => e.name === 'Byt packning' && e.day === '2027-01-09' && e.elements.length === 1), 'told among what has been done');
      }
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 400000);
})();
