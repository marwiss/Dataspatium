// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lägg till händelse, the events in time and Loggbok in the inspector (P-2001): what the form makes of what is filled in, for an element, for the
 * building and for a replacement, with files that are left nowhere when it is refused; the filters, the documents opened, the files no event names;
 * and what is asked before an element with events is deleted.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fixture = D.require('tests/strip-fixture');
  const datasets = D.require('data/datasets');
  const g = (n) => '0Vie' + String(n).padStart(18, '0');
  const G = (n) => `'${g(n)}'`;
  const SUM = 'cd'.repeat(32);
  const load = () => D.ensure(['ai', 'analysera', 'import']);
  /** A diary: an inspection of the wall with a file that is not here, a repair the year before of nothing named, and a damage without a day. @param {number} wall */
  const LOG = (wall) => [`#9701=IFCWORKSCHEDULE(${G(1)},$,'Loggbok',$,$,'LOGBOOK','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.ACTUAL.);`,
    `#9711=IFCTASK(${G(11)},$,'Provtryckning','Utan anm',$,$,$,'COMPLETED',$,.F.,$,#9721,.MAINTENANCE.);`, `#9712=IFCTASK(${G(12)},$,'Lagning',$,$,$,$,'COMPLETED',$,.F.,$,#9722,.RENOVATION.);`, `#9713=IFCTASK(${G(13)},$,'Spricka',$,'DAMAGE',$,$,'COMPLETED',$,.F.,$,$,.USERDEFINED.);`,
    "#9721=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2026-05-12T00:00:00',$,1.);", "#9722=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2025-06-01T00:00:00',$,1.);",
    `#9731=IFCRELASSIGNSTOCONTROL(${G(31)},$,$,$,(#9711,#9712,#9713),$,#9701);`, `#9735=IFCRELASSIGNSTOPROCESS(${G(35)},$,$,$,(#${wall}),$,#9711,$);`,
    `#9761=IFCDOCUMENTINFORMATION('sha256:${SUM}','Intyg',$,$,$,$,$,$,$,$,$,$,$,$,$,$,$);`, `#9763=IFCRELASSOCIATESDOCUMENT(${G(63)},$,$,$,(#9711),#9761);`,
    `#9765=IFCDOCUMENTINFORMATION('SC-1','Typintyg',$,$,$,$,$,$,$,$,$,$,$,$,'2030-01-01',$,$);`, `#9767=IFCRELASSOCIATESDOCUMENT(${G(67)},$,$,$,(#${wall}),#9765);`];
  const wallsOf = (text) => [...text.matchAll(/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\(/gm)].map((m) => Number(m[1]));
  /** The small house, with a diary or without. @param {boolean} diary */
  async function house(diary) {
    const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }); const walls = wallsOf(plain);
    const text = diary ? plain.replace(/ENDSEC;\s*END-ISO-10303-21;/, () => LOG(walls[0]).join('\n') + '\nENDSEC;\nEND-ISO-10303-21;') : plain;
    return { meta: await D.require('io/import').run(new File([text], 'bok.ifc'), { format: 'model' }, null, 'Bokhus'), walls, bytes: new TextEncoder().encode(text) };
  }
  const waitFor = fixture.waitFor;
  const dialog = (sel) => waitFor(() => { const x = document.querySelector('dialog[open] ' + sel); return x && x.closest('dialog'); }, 5000, 'the dialog with ' + sel);
  const press = (box, i) => box.querySelectorAll('.dm-dialog-actions dm-button')[i].querySelector('button').click();
  const names = (steps) => steps.map((s) => s.tool);

  test('log form: what is filled in becomes steps the write tools take: a repair, an inspection with its result, a replacement as two events in order, and what is taken down marked', async (assert) => {
    await load(); const form = D.require('ui/bearbeta/log-form'); const w = D.require('ai/write-tools'); const read = { old: false, schema: 'IFC4', diary: { guid: g(1), name: 'Loggbok' }, events: [], names: [] };
    const v = (x) => Object.assign({ kind: 'MAINTENANCE', name: 'Service', day: '2026-05-12', from: '', about: '', organisation: 'Rör AB', role: 'Entreprenör', result: 'ok', demolished: true, document: '', link: '' }, x);
    const through = (steps) => { const cs = w.create('x'); for (const s of steps) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); } return cs; };
    const plain = form.stepsFor(read, [], v({ link: 'https://example.org/p', document: 'Protokoll' }), [g(5)], true, [{ name: 'a.jpg', sum: SUM }]); through(plain);
    assert.deepEqual(names(plain), ['create_task', 'set_task_time', 'set_entity_attributes', 'assign_phase', 'set_document', 'set_document', 'assign_actor'], 'no result of what is no inspection, nothing marked');
    assert.deepEqual(plain.filter((s) => s.tool === 'set_document').map((s) => [s.args.name, s.args.identification, s.args.location]), [['a.jpg', 'sha256:' + SUM, null], ['Protokoll', null, 'https://example.org/p']]);
    assert.equal(form.stepsFor(read, [], v({ kind: 'INSPECTION', result: 'remarks' }), [g(5)], true, []).find((s) => s.tool === 'set_approval').args.status, t('logbook.form.result.remarks'));
    const swap = form.stepsFor(read, [], v({ kind: 'REPLACEMENT', name: 'Panna' }), [g(5)], true, []); const cs = through(swap); const made = cs.ops.filter((op) => op.tool === 'create_task');
    const word = D.require('data/log-events').kindText; assert.deepEqual(made.map((op) => [op.name, op.predefined_type]), [[`Panna: ${word('DISMANTLE')}`, 'DISMANTLE'], [`Panna: ${word('INSTALLATION')}`, 'INSTALLATION']]);
    assert.deepEqual(swap[swap.length - 1], { tool: 'link_tasks', args: { from: 'new-1', to: 'new-2', type: 'FINISH_START' } });
    // Without a diary it comes first, and the refs follow.
    const first = form.stepsFor(Object.assign({}, read, { diary: null }), [], v({ kind: 'REPLACEMENT' }), [g(5)], true, []); through(first); assert.deepEqual([first[0].tool, first[first.length - 1].args.from, first[first.length - 1].args.to], ['create_work_schedule', 'new-2', 'new-3']);
    const down = (x, own) => form.stepsFor(read, [], v(Object.assign({ kind: 'DISMANTLE' }, x)), [g(5)], own, []).filter((s) => s.tool === 'set_status').map((s) => s.args);
    assert.deepEqual([down({}, true), down({ demolished: false }, true), down({}, false)], [[{ ids: [g(5)], status: 'DEMOLISH' }], [], []], 'never the whole building');
    for (const link of ['javascript:alert(1)', 'www.example.org', 'https://a b']) { let said = ''; try { form.stepsFor(read, [], v({ link }), [g(5)], true, []); } catch (err) { said = /** @type {Error} */ (err).message; } assert.equal(said, t('logbook.form.err.link'), link); }
    return 'ok';
  }, 60000);

  test('log form: about the building when nothing is chosen, the files are kept only when the event is made, and what it says follows the choice', async (assert) => {
    await load(); const files = D.require('data/log-files'); const h = await house(true); const id = h.meta.id;
    try {
      const read = await D.require('data/log-events').load(h.bytes); let picked = /** @type {number[]} */ ([]); let refuse = 'Nej'; const given = []; let done = 0;
      const f = D.require('ui/bearbeta/log-form').create({ read: () => read, ops: () => [], picked: () => picked, datasetId: () => id, addAll: async (steps) => { given.push(steps); return refuse ? { added: 0, refused: { error: refuse } } : { added: steps.length, refused: null }; }, onDone: () => { done++; } });
      document.body.append(f.el);
      try {
        const q = (sel) => /** @type {any} */ (f.el.querySelector(sel)); const error = () => q('[data-op-error]').textContent;
        await waitFor(() => f.state.building, 10000, 'the building'); assert.equal(q('[data-log-form-on]').textContent, t('logbook.form.on.building'));
        assert.deepEqual(q('[data-op-field="kind"]').options.map((o) => o.label).filter((x) => /logbook\.|^$/.test(x)), [], 'every type has its word');
        await f.attach([new File(['ett intyg'], 'intyg.txt', { type: 'text/plain' }), /** @type {any} */ ({ name: 'stor.bin', size: files.MOST + 1 })]);
        assert.ok(q('[data-log-form-files="1"]').textContent.includes('intyg.txt') && q('[data-log-form-file-error]').textContent.includes('stor.bin'));
        assert.equal(await f.form.go(), false); assert.ok(error().includes('Nej'), error()); assert.deepEqual([(await files.list(id)).length, done, f.state.files.length], [0, 0, 1], 'refused: no file left, and the form as it was');
        f.values.day = '2026-02-31'; assert.equal(await f.form.go(), false); assert.deepEqual([error(), given.length, (await files.list(id)).length], [t('logbook.event.err.day'), 1, 0], 'nothing tried');
        f.values.day = '2026-05-12'; refuse = ''; assert.equal(await f.form.go(), true, error()); const kept = await files.list(id); const steps = given[1];
        assert.deepEqual([kept.map((x) => x.name), done, f.state.files.length], [['intyg.txt'], 1, 0]); assert.equal(steps.find((s) => s.tool === 'set_document').args.identification, 'sha256:' + kept[0].sum);
        assert.ok(steps.find((s) => s.tool === 'assign_phase').args.ids.join() === f.state.building && steps[0].args.schedule === g(1), 'in the diary there is, about the building');
        picked = [h.walls[0], h.walls[0], h.walls[1]]; f.follow(); assert.equal(q('[data-log-form-on]').getAttribute('data-log-form-on'), '2');
        const kind = q('[data-op-field="kind"]'); kind.value = 'DISMANTLE'; kind.dispatchEvent(new Event('change', { bubbles: true })); assert.ok(q('[data-op-field="demolished"]')); picked = []; f.follow(); assert.ok(!q('[data-op-field="demolished"]'), 'the building is not marked');
        assert.equal(Array.from(f.el.querySelectorAll('dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]'))).length, 0, 'every button has its tip');
      } finally { f.destroy(); f.el.remove(); }
    } finally { await datasets.remove(id).catch(() => null); }
    return 'ok';
  }, 120000);

  test('log timeline: the years with their events, by type and for what is chosen, a photo shown and a file that is not here said, and the files no event names', async (assert) => {
    await load(); const files = D.require('data/log-files'); const h = await house(true); const id = h.meta.id; let picked = /** @type {number[]} */ ([]); const chosen = [];
    try {
      const view = D.require('ui/bearbeta/logbook-view').create({ name: () => 'Bokhus', onClose: () => {}, choose: (e, ids) => chosen.push([e.guid, ids]), ops: () => [], picked: () => picked, datasetId: () => id, addAll: async () => null });
      document.body.append(view.el);
      try {
        const q = (sel) => /** @type {any} */ (view.el.querySelector(sel)); const rows = () => Array.from(view.el.querySelectorAll('[data-logbook-event]')).map((x) => x.getAttribute('data-logbook-event'));
        const loose = await files.put(id, { name: 'over.txt', type: 'text/plain', bytes: new Uint8Array([111]) });
        await view.show('a', async () => h.bytes); assert.deepEqual(rows(), [g(11), g(12), g(13)]); assert.deepEqual(Array.from(view.el.querySelectorAll('[data-logbook-year]')).map((x) => x.getAttribute('data-logbook-year')), ['2026', '2025', t('logbook.event.undated')]);
        const kind = q('[data-logbook-kind]'); kind.value = 'RENOVATION'; kind.dispatchEvent(new Event('change', { bubbles: true })); assert.deepEqual(rows(), [g(12)]);
        const own = (on) => { const sw = q('[data-logbook-own]'); sw.checked = on; sw.dispatchEvent(new Event('change', { bubbles: true })); };
        picked = [h.walls[0]]; own(true); assert.ok(q('[data-logbook-filtered]') && !rows().length); const all = q('[data-logbook-kind]'); all.value = ''; all.dispatchEvent(new Event('change', { bubbles: true })); assert.deepEqual(rows(), [g(11)]);
        picked = [9711]; view.follow(); assert.deepEqual(rows(), [g(11)], 'an event chosen is what it was done to'); picked = [h.walls[1]]; view.follow(); assert.deepEqual(rows(), []); own(false); assert.equal(rows().length, 3);
        q(`[data-logbook-event="${g(11)}"] button`).click(); assert.deepEqual(chosen, [[g(11), [h.walls[0]]]]);
        // The files.
        const timeline = D.require('ui/bearbeta/log-timeline'); assert.equal(await timeline.openFile(id, { sum: SUM, name: 'Intyg' }), false, 'not here');
        await waitFor(() => q('[data-logbook-loose="1"]'), 5000, 'the file no event names'); assert.ok(q('[data-logbook-loose]').textContent.includes('over.txt')); q('[data-logbook-loose-remove] button').click();
        await waitFor(() => !q('[data-logbook-loose]'), 5000, 'it is gone'); assert.equal(await files.get(id, loose.sum), null);
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 4; const png = /** @type {Blob} */ (await new Promise((r) => canvas.toBlob(r))); const photo = await files.put(id, { name: 'foto.png', type: 'image/png', bytes: new Uint8Array(await png.arrayBuffer()) });
        const shown = timeline.openFile(id, { sum: photo.sum, name: 'foto.png' }); const box = await dialog('.dm-log-picture'); press(box, 1); assert.equal(await shown, true);
      } finally { view.destroy(); }
    } finally { await datasets.remove(id).catch(() => null); }
    return 'ok';
  }, 120000);

  test('log section: Ta bort asks about an element with events, and takes, marks or leaves it; without a diary nothing is asked', async (assert) => {
    await load(); const section = D.require('ui/bearbeta/log-section'); const made = [];
    try {
      const h = await house(true); made.push(h.meta.id); const ds = await datasets.get(h.meta.id); const early = section.askKeep(ds, [h.walls[0]]); press(await dialog('[data-log-keep="1"]'), 2); assert.equal(await early, 'mark', 'pressed before the diary was read: it is asked all the same');
      await section.read(ds); assert.deepEqual([section.eventsOn(ds, [h.walls[0]]).map((e) => e.guid), section.askKeep(ds, [h.walls[1]])], [[g(11)], null]);
      for (const [i, answer] of [[0, null], [1, 'delete'], [2, 'mark']]) { const asked = section.askKeep(ds, h.walls); const box = await dialog('[data-log-keep="1"]'); assert.ok(box.textContent.includes('Provtryckning')); press(box, i); assert.equal(await asked, answer); }
      const bare = await house(false); made.push(bare.meta.id); const other = await datasets.get(bare.meta.id); assert.equal(await section.askKeep(other, bare.walls), 'delete', 'nothing to ask'); assert.equal(await section.read(other), null, 'no file is read for it'); assert.equal(section.askKeep(other, bare.walls), null);
      let added = 0; const at = section.create({ dataset: () => ds, element: () => ({ id: h.walls[0] }), add: () => { added++; } }); document.body.append(at.el);
      try { await at.sync(); assert.ok(at.el.querySelector('[data-log-section-events="1"]').textContent.includes('Intyg')); const own = at.el.querySelector('[data-log-section-papers="1"]'); assert.ok(own && /Typintyg.*SC-1.*2030-01-01/.test(String(own.textContent)), 'the wall\'s own certificate'); assert.deepEqual([section.papersOn(ds, h.walls[0]).length, section.papersOn(ds, h.walls[1]).length], [1, 0]); /** @type {any} */ (at.el.querySelector('[data-log-section-add] button')).click(); assert.equal(added, 1); } finally { at.destroy(); }
    } finally { for (const id of made) await datasets.remove(id).catch(() => null); }
    return 'ok';
  }, 120000);

  test('logbook in Rita: an element chosen has its events in the inspector, Ta bort marks it instead, and a replacement filled in waits among the changes', async (assert) => {
    await fixture.open('logbook', async ({ root, q, walls, steps, bare }) => {
      const hd = await waitFor(() => { const x = q('.dm-model-host:not(.dm-model-plan)'); return x && x._dmModel && x.querySelector('dm-viewcube') && !x.querySelector('.dm-model-still') ? x._dmModel : null; }, 60000, 'the 3D view');
      const canvas = hd.renderer.domElement; const r = canvas.getBoundingClientRect(); let at = /** @type {number[]|null} */ (null);
      for (let y = 10; y < r.height && !at; y += 8) for (let x = 10; x < r.width && !at; x += 8) { const hit = hd.clickedAt(x, y); if (hit && Number(hit.id) === walls[0]) at = [x, y]; }
      if (!at) throw new Error('the wall is not in the picture'); canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {};
      for (const type of ['pointerdown', 'pointerup']) canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 1, button: 0, clientX: r.left + at[0], clientY: r.top + at[1] }));
      const fold = await waitFor(() => q('.dm-right [data-model-inspector-section="logbook"]'), 20000, 'Loggbok in the inspector'); if (!fold.open) fold.querySelector('summary').click();
      await waitFor(() => q('.dm-right [data-log-section-events="1"]'), 20000, 'its event');
      // Ta bort asks.
      const remove = () => { const b = q('[data-model-own-tool="delete"]'); (b.querySelector('button') || b).click(); }; await waitFor(() => q('[data-model-own-tool="delete"]'), 20000, 'the wall\'s own tools');
      remove(); press(await dialog('[data-log-keep="1"]'), 0); await new Promise((go) => setTimeout(go, 100)); assert.equal(root.querySelectorAll('[data-ai-changes] li').length, 0, 'cancelled: nothing');
      remove(); press(await dialog('[data-log-keep="1"]'), 2); await steps(1); assert.ok(q('[data-ai-changes]').textContent.includes(t('model.edit.props.status.DEMOLISH')), q('[data-ai-changes]').textContent);
      // The event.
      await waitFor(() => q('.dm-right [data-log-section-add] button'), 20000, 'the wall is still chosen, with its section'); q('.dm-right [data-log-section-add] button').click(); await waitFor(() => q('[data-log-form-on="1"]'), 20000, 'the form, about the wall'); assert.equal(bare('[data-logbook]'), 0, 'every button has its tip');
      const kind = q('[data-log-form] [data-op-field="kind"]'); kind.value = 'REPLACEMENT'; kind.dispatchEvent(new Event('change', { bubbles: true })); const name = q('[data-log-form] [data-op-field="name"]'); name.value = 'Vägg'; name.dispatchEvent(new Event('input'));
      q('[data-log-form] [data-op-go] button').click(); await steps(10); await waitFor(() => q('[data-logbook-coming="2"]') && !q('[data-log-form]'), 10000, 'both wait, and the form is shut');
    }, { more: (walls) => LOG(walls[0]), ready: '[data-logbook-events="3"]' });
    return 'ok';
  }, 180000);

  test('log form: the core makes a replacement and marks what is taken down without errors, and the events are read back in order', async (assert) => {
    await D.ensure(['ai', 'analysera', 'import', 'engines']); const catalog = D.require('engines/python/catalog');
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const form = D.require('ui/bearbeta/log-form'); const log = D.require('data/log-events'); const w = D.require('ai/write-tools'); const h = await house(false);
    try {
      await D.require('data/python-bridge').bridge.start(); const cs = w.create(h.meta.id); const read = await log.load(h.bytes); const values = { name: 'Panna', from: '', about: 'Ny panna', organisation: 'Rör AB', role: '', result: '', document: '', link: '', demolished: true };
      const add = (v, ids) => { for (const s of form.stepsFor(read, cs.ops, Object.assign({}, values, v), ids, true, [])) { const args = JSON.parse(JSON.stringify(s.args).replace(/"new-(\d+)"/g, (_m, n) => `"new-${Number(n) + base}"`)); const out = w.call(cs, s.tool, args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); } };
      let base = 0; add({ kind: 'REPLACEMENT', day: '2026-05-12' }, [h.walls[0]]); base = D.require('data/log-steps').refsIn(cs.ops); add({ kind: 'DEMOLITION', day: '2026-05-13', name: 'Vägg' }, [h.walls[1]]); base = D.require('data/log-steps').refsIn(cs.ops);
      add({ kind: 'MAINTENANCE', day: '2026-05-14', name: 'Service' }, [(await D.require('analysis/logbook-place').read(h.meta.id)).buildings[0].guid]);
      const res = await D.require('data/ifc-ops').previewChangeset(h.meta.id, w.toWheel(cs)); assert.deepEqual((res.report.findings || []).filter((f) => f.level === 'error'), []);
      const got = await log.load(res.bytes); assert.deepEqual(log.done(got).map((e) => [e.day, e.kind, e.elements.length]).sort((a, b) => String(a).localeCompare(String(b))), [['2026-05-12', 'DISMANTLE', 1], ['2026-05-12', 'INSTALLATION', 1], ['2026-05-13', 'DEMOLITION', 1], ['2026-05-14', 'MAINTENANCE', 1]]);
      const text = new TextDecoder().decode(res.bytes); assert.ok(/IFCRELSEQUENCE\(/.test(text) && text.includes('DEMOLISH') && got.diary, 'the order, the status and one diary'); assert.equal((text.match(/IFCWORKSCHEDULE\(/g) || []).length, 1);
    } finally { await datasets.remove(h.meta.id).catch(() => null); }
    return 'ok';
  }, 240000);
})();
