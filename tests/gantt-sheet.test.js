// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the schedule on sheets (P-962): viz/gantt-sheet, and Skriv ut in Tidplan.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixture = D.require('tests/strip-fixture');

  test('schedule sheets: the tasks with their days and bars, more sheets when they are many, and a PDF', async (assert) => {
    const sheets = await D.ensure(['draw', 'ai', 'pdf'], () => D.require('viz/gantt-sheet')); const schedule = D.require('data/model-schedule');
    const model = await schedule.load(fixture.file(fixture.PLAN.concat(fixture.KEPT))); const base = new Map([[9011, model.tasks.get(9111)]]);
    const got = await sheets.sheetsOf(model, 9001, { name: 'Huset <1>', base });
    assert.deepEqual([got.pages.length, got.tasks, got.left, got.width, got.height], [1, 4, 0, 420, 297]);
    const doc = new DOMParser().parseFromString(got.pages[0], 'image/svg+xml'); assert.ok(!doc.querySelector('parsererror'), 'the names are escaped');
    const text = doc.documentElement.textContent; for (const x of ['A Grund', 'D Klart', '2026-01-05', '2026-01-16', 'Huset <1>', 'Bygget']) assert.ok(text.includes(x), x);
    assert.equal(doc.querySelectorAll('[data-tag="TD"]').length, 12, 'three cells a task');
    // A GlobalId, which the logbook marks its events with, is no number to read: the name alone, in every list (P-2608).
    const own = model.tasks.get(9010); const said = own.identification; const guid = '3_92431hAAhvJO0k9RGflX'; own.identification = guid;
    assert.deepEqual([schedule.labelOf(own), schedule.labelOf({ id: 7, identification: 'A1', name: 'Grund' }), schedule.labelOf({ id: 7, identification: guid, name: '' }), schedule.codeOf({ identification: 'A1' })], [own.name, 'A1 Grund', '#7', 'A1']);
    const sheet = (await sheets.sheetsOf(model, 9001, { name: 'Huset' })).pages[0]; assert.ok(sheet.includes(own.name) && !sheet.includes(guid), 'on the sheet'); assert.equal(own.identification, guid, 'the task keeps what the file says'); own.identification = said;
    // Many tasks go on to more sheets, and a larger paper holds more.
    const many = Object.assign({}, model, { tasks: new Map(model.tasks), schedules: [Object.assign({}, model.schedules[0], { roots: Array.from({ length: 200 }, (_x, i) => 20000 + i) })] });
    for (let i = 0; i < 200; i++) many.tasks.set(20000 + i, Object.assign({}, model.tasks.get(9010), { id: 20000 + i, name: 'Uppgift ' + i, after: [] }));
    const id = many.schedules[0].id; const frameOf = D.require('viz/plan-sheet').frameOf; const a3 = sheets.layout(many, id, frameOf('A3')); const a1 = sheets.layout(many, id, frameOf('A1'));
    assert.ok(a3.pages.length > a1.pages.length && a3.pages.flat().length === 200, `${a3.pages.length} and ${a1.pages.length}`);
    const bare = Object.assign({}, many, { tasks: new Map([[20000, Object.assign({}, many.tasks.get(20000), { start: null, finish: null })]]), schedules: [{ id, name: '', roots: [20000] }] });
    assert.equal(sheets.layout(bare, id, { w: 200, h: 200 }), null, 'no days, no sheet');
    const pdf = await sheets.toPdf(got); assert.equal(await pdf.slice(0, 5).text(), '%PDF-');
    return 'ok';
  }, 120000);

  test('schedule in Bearbeta: Skriv ut shows the sheet and saves the PDF when asked', async (assert) => {
    await fixture.open('schedule4d', async ({ q, bare }) => {
      const ready = (fn, label) => fixture.waitFor(() => { const e = q('[data-gantt-sheet-error]'); if (e && !e.hidden) throw new Error(e.textContent); return fn(); }, 60000, label);
      D.require('tests/open-check').schedule(document, 'ganttsheet'); await ready(() => q('[data-gantt-sheet-preview]'), 'the sheet');
      assert.equal(q('[data-gantt-sheet-pages]').getAttribute('data-gantt-sheet-pages'), '1');
      assert.equal(bare('[data-gantt-sheet]'), 0, 'every button has its tip');
      const files = D.require('platform/files'); const keep = files.download; const saved = []; files.download = (blob, name) => { saved.push([name, blob.size]); };
      try { q('[data-gantt-sheet-save]').click(); await ready(() => saved.length, 'the PDF'); assert.ok(/\.pdf$/.test(saved[0][0]) && saved[0][1] > 1000, JSON.stringify(saved)); } finally { files.download = keep; }
      // The same schedule as one of the model's drawings (P-1104), with their title block, and none when the model has lost it.
      const ds = (await D.require('data/datasets').list()).find((d) => d.name === 'Listhus'); const drawings = D.require('data/model-drawings'); const works = await drawings.workSchedulesOf(ds.id);
      assert.deepEqual(works.map((x) => x.name), ['Bygget', 'Grundplan']); const kit = D.require('viz/model-sheets'); const def = (id, paper) => ({ drawings: [{ kind: 'schedule', tasks: { id, name: 'Bygget' }, paper }, { kind: 'elevation', side: '-y' }] });
      const one = await kit.sheetsOf(ds, def(works[0].id, 'A2'), 0); assert.deepEqual(one.sheets.map((x) => [x.paper, x.sheet, x.facts.rows, x.site.title.some((l) => String(l.text).includes('list.ifc'))]), [['A2', [1, 2], 4, true]]);
      assert.equal(drawings.titleOf(one.drawings[0]), `${D.t('schedule4d.title')} Bygget`); const page = D.require('viz/plan-sheet').build(one.sheets[0]).pages[0]; assert.ok(page.includes('Stomme'), 'its tasks');
      assert.equal((await kit.sheetsOf(ds, def(works[0].id.slice(0, 21) + 'z'), 0)).sheets.length, 0, 'no longer in the model');
    });
    return 'ok';
  }, 240000);
})();
