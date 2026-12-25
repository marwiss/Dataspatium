// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The order a comprehensive plan is built out in and content that concerns other content (P-1268, data/plan-order), and a change of the
 * plan as a matter of its own (P-1269, data/plan-change): what differs from the plan in force, what the areas and the decisions are
 * given, and the way through the plan's inspector as one step at a time. The plan is made up, and nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets'); const created = [];
  const load = () => D.ensure(['plan', 'recipes', 'import', 'bearbeta']);
  const PLAN = 'b7e3b2f1-4d66-4d7f-8c1f-2b3c4d5e6f71'; const ID = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const cell = (x, w = 0.01) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, 59.27], [x + w, 59.27], [x + w, 59.28], [x, 59.28], [x, 59.27]]] });
  const use = (n, namn, x, more) => Object.assign({ objektid: ID(n), tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', namn, geometrityp: 'Polygon', geometri: cell(x), planhandelse: 'Antagen', planhandelse_datum: '2024-05-01', egenskaper: '{"illustrativaGranser":true,"underErsattning":false}' }, more);
  const rows = () => [use(1, 'Norra', 15.20, { utbyggnadsordning: 'Etapp 1' }), use(2, 'Södra', 15.22, { utbyggnadsordning: 'Etapp 2' }), use(3, 'Hamnen', 15.205), { objektid: 'b', tema: 'plangeometri', innehallstyp: 'Plangeometri', geometrityp: 'Polygon', geometri: cell(15.18, 0.1) }];
  async function planOf(name, more = {}) {
    await load(); const plan = D.require('data/plan');
    const meta = await D.require('data/dataset-files').createDataset({ name, kind: 'plan', columns: plan.OP_COLUMNS, rows: plan.toRows(rows().map((r, i) => Object.assign({ ordning: i }, r)), plan.OP_COLUMNS),
      meta: { plan: Object.assign({ slag: 'oversiktsplan', objektid: PLAN, namn: 'ÖP Prov', kommun: 'Testköping', kommunkod: '1880', status: 'Antagen', datumPlanhandelse: '2024-05-01', datumAntagande: '2024-05-01', beslutandeOrganisation: 'Testköpings kommun', diarienummer: 'KS 1' }, more) } });
    created.push(meta.id);
    const { engine } = await datasets.ensureOpen(meta.id);
    await engine.run('create table _sections (avsnitt text, dokument text, rubrik text, text text, typ text, ordning integer)'); await engine.run('create table _section_links (avsnitt text, objektid text, dokument text, typ text, kalla text)');
    await engine.run('insert into _sections values (?, ?, ?, ?, ?, ?)', ['op_1', 'plan.docx', 'Staden', 'Staden byggs tätare.', 'Ställningstagande', 1]);
    await datasets.save(meta.id); await datasets.flushSaves();
    return datasets.get(meta.id);
  }
  const rowsOf = async (id) => D.require('data/plan-stages').rowsOf(id);
  const clearAll = async () => { while (created.length) await datasets.remove(created.pop()).catch(() => {}); };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > 15000) throw new Error('timeout waiting for ' + label); await wait(30); } }

  test('plan order: the stages follow their numbers, trade them when one is moved, and get some when they have none; years stay', async (assert) => {
    await load(); const order = D.require('data/plan-order');
    const of = (...names) => order.stagesOf(names.map((n, i) => ({ objektid: 'o' + i, tema: 'omrade', utbyggnadsordning: n }))); const names = (r) => r.stages.map((s) => s.name);
    const r = of('Etapp 10', 'etapp 2', 'Etapp 1', 'Etapp 2', '');
    assert.deepEqual(names(r), ['Etapp 1', 'etapp 2', 'Etapp 10']); assert.deepEqual([r.stages[1].rows.length, r.without.length], [2, 1], 'the same words in other letters are one stage');
    assert.deepEqual(Array.from(order.moved(r.stages, 2, -1)), [['Etapp 10', 'Etapp 2'], ['etapp 2', 'etapp 10']]);
    assert.deepEqual(Array.from(order.moved(of('1. Centrum', '2. Hamnen').stages, 0, 1)), [['2. Hamnen', '1. Hamnen'], ['1. Centrum', '2. Centrum']], 'the names stay');
    assert.deepEqual(Array.from(order.moved(of('Kort sikt', 'Lång sikt').stages, 1, -1)), [['Lång sikt', '1. Lång sikt'], ['Kort sikt', '2. Kort sikt']]);
    const years = of('2030–2040', '2024–2030').stages; assert.deepEqual([years[0].name, order.movable(years), order.moved(years, 0, 1).size, order.nextName(years)], ['2024–2030', false, 0, null]);
    assert.equal(order.nextName(r.stages), 'Etapp 11'); assert.equal(order.stagesOf([{ objektid: 'p', tema: 'plangeometri' }]).without.length, 0, 'the plan boundary is no content');
    const a = { objektid: 'A', egenskaper: '{"motiv":"x","berorAnnatInnehall":["{C}","d"]}' };
    const step = order.touchSteps([a], ['B', 'a', 'c'], ['D'])[0]; assert.deepEqual(JSON.parse(JSON.parse(step.params.fields).egenskaper), { motiv: 'x', berorAnnatInnehall: ['{C}', 'B'] }, 'never itself, nor the same twice');
    assert.equal(JSON.parse(order.touchSteps([a], [], ['c', 'd'])[0].params.fields).egenskaper, '{"motiv":"x"}'); assert.equal(order.touchSteps([a], ['c'], []).length, 0);
    return 'ok';
  });

  test('plan change: what differs is told by identity, and the matter\'s own marks, the order of the facts and the rounding are no difference', async (assert) => {
    await load(); const changes = D.require('data/plan-change'); const base = { rows: rows(), sections: [{ avsnitt: 'a', rubrik: 'A', text: 'x  y' }, { avsnitt: 'b', rubrik: 'B', text: 'b' }] };
    const now = { rows: rows().slice(0, 2), sections: [{ avsnitt: 'a', rubrik: 'A', text: 'x y' }, { avsnitt: 'c', rubrik: 'C', text: 'c' }] };
    Object.assign(now.rows[0], { planhandelse: 'Klar för granskning', beslut: 'z', ordning: 9, egenskaper: '{"underErsattning":false,"illustrativaGranser":true}', geometri: now.rows[0].geometri.replace('15.2,', '15.20000000001,') });
    Object.assign(now.rows[1], { namn: 'Södra staden', geometri: cell(15.23) }); now.rows.push(use(9, 'Nytt', 15.24));
    const d = changes.compare(base, now);
    assert.deepEqual([d.changed.map((c) => [c.row.objektid, c.fields]), d.added.map((r) => r.namn), d.removed.map((r) => r.objektid), d.same], [[[ID(2), ['namn', 'geometri']]], ['Nytt'], [ID(3), 'b'], 1]);
    assert.deepEqual([d.sections.added.length, d.sections.removed.length, d.sections.changed.length, d.any], [1, 1, 0, true]);
    const stages = D.require('data/plan-stages'); const info = { status: 'Antagen', datumAntagande: '2024-05-01', andring: { skede: 'samrad', dagar: { samrad: '2026-10-01' } } };
    assert.deepEqual([stages.stageOf(info), stages.dayOf(info, 'samrad'), stages.dayOf(info, 'antagen')], ['samrad', '2026-10-01', ''], 'the change stands where its own matter does');
    assert.deepEqual([changes.canBegin(info), changes.canBegin({ status: 'Antagen' }), changes.canBegin({ status: 'Samråd' }), changes.canBegin({ andring: { skede: 'lagakraft' } })], [false, true, false, true]);
    return 'ok';
  });

  test('plan change: a copy with its own matter gets its event, day and decision on the areas it changes, undone as one step, and is delivered with both decisions', async (assert) => {
    try {
      const ds = await planOf('ÖP ändras'); const changes = D.require('data/plan-change'); const edit = D.require('data/plan-edit');
      // The app shows what is made as soon as it is told of: the copy has its matter by then, and nothing else is written in it.
      let told = /** @type {any} */ (null); const stop = datasets.subscribe((type, meta) => { if (type === 'created') told = meta.plan && JSON.parse(JSON.stringify(meta.plan)); });
      const copy = await changes.begin(ds, ds.plan, { name: 'ÖP ändras, ändring', grund: 'del', galler: 'Norra stationen' }).finally(stop); created.push(copy.id);
      assert.deepEqual([told && told.andring && told.andring.galler, told && told.andring.skede], ['Norra stationen', 'arbete'], 'made with its matter');
      const before = (await datasets.list()).length;
      assert.equal(await datasets.duplicate(ds.id, { name: 'Halv' }, async () => { throw new Error('halfway'); }).then(() => '', (err) => err.message), 'halfway');
      assert.equal((await datasets.list()).length, before, 'a copy that could not be finished is not left');
      await edit.editArea(copy.id, ID(1), { namn: 'Norra stationen' }); await edit.deleteArea(copy.id, ID(3));
      const facts = async () => (await datasets.get(copy.id)).plan;
      const write = async (over) => { const info = await facts(); const [was, now] = await Promise.all([changes.read(ds.id), changes.read(copy.id)]); return edit.applyChanges(copy.id, changes.stepsFor(info, Object.assign({}, info.andring, over), now.rows, was.rows, changes.compare(was, now), (n) => 'Utgår: ' + n), {}); };
      const marks = async (n) => { const r = (await rowsOf(copy.id)).find((x) => x.objektid === ID(n)); return [r.planhandelse, r.planhandelse_datum, r.beslut || '']; };
      await write({ skede: 'granskning', dagar: { granskning: '2026-11-01' } });
      assert.deepEqual([await marks(1), await marks(2)], [['Klar för granskning', '2026-11-01', ''], ['Antagen', '2024-05-01', '']], 'only the changed area'); assert.equal((await facts()).beslutslista, undefined, 'no decision before it is made');
      await write({ skede: 'lagakraft', dagar: { granskning: '2026-11-01', antagen: '2026-12-01', lagakraft: '2026-12-22' }, diarienummer: 'KS 2', samband: 'Hör ihop.' });
      const info = await facts(); const [own, its] = info.beslutslista;
      assert.deepEqual([info.beslutslista.length, info.beslutId, own.diarienummer, its.id, its.diarienummer, its.paverkar.map((p) => p.identitet)], [2, own.id, 'KS 1', info.andring.beslutId, 'KS 2', [ID(1)]]);
      assert.deepEqual(its.handelse, [{ handelsetyp: 'fattat', datum: '2026-12-01' }, { handelsetyp: 'laga kraft', datum: '2026-12-22' }]); assert.ok(its.innehall.includes('Hör ihop.') && its.innehall.includes('Utgår: Bostadsbebyggelse Hamnen'));
      assert.deepEqual([await marks(1), info.datumAntagande, info.status], [['Antagen', '2026-12-01', its.id], '2024-05-01', 'Antagen'], 'the plan keeps its own day');
      // The exchange file has the plan's decision on the plan and the change's on its area.
      const out = (await D.require('io/exporters/oversiktsplan').make(copy.id)).data.features.map((f) => f.properties); const decisions = out.filter((p) => p['feature:typ'] === 'beslutOP');
      assert.deepEqual(decisions.map((d) => d.paverkar), [[{ identitet: PLAN, objekttyp: 'oversiktsplan' }], [{ identitet: ID(1), objekttyp: 'innehallOP' }]]); assert.equal(out.find((p) => p.objektidentitet === ID(1)).beslut, its.id);
      // The area put back as it was gets the plan's own event back; and the whole step is undone at once.
      await edit.editArea(copy.id, ID(1), { namn: 'Norra' }); await write({}); assert.deepEqual(await marks(1), ['Antagen', '2024-05-01', '']);
      await edit.undo(copy.id); assert.deepEqual((await marks(1))[2], its.id); assert.equal((await rowsOf(ds.id)).length, 4, 'the plan in force is as it was');
      return 'ok';
    } finally { await clearAll(); }
  }, 60000);

  test('plan change: in the inspector the stages are chosen, moved and made of the areas chosen, other content is ticked, and a change is begun, compared and given its facts', async (assert) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute; left:-10000px; top:0; width:1000px; height:800px; display:flex;';
    const center = document.createElement('div'); center.style.cssText = 'width:680px; height:700px; display:flex; flex-direction:column;'; const right = document.createElement('div'); right.style.cssText = 'width:320px;'; host.append(center, right);
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; let view = /** @type {any} */ (null);
    try {
      const ds = await planOf('ÖP i inspektören'); document.body.append(root, host); history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const ctx = shell.ctx;
      view = D.require('ui/bearbeta/plan-view').create(ctx, { onTable() {}, tileFactory: () => ({}) });
      const show = async (d) => { await view.render(d, { center, right }); await until(() => view.handle && center.querySelector('.dm-plan-view[data-plan-layers-drawn]'), 'the map'); };
      const press = (el) => /** @type {any} */ (el.querySelector('button') || el).click(); const get = (sel) => until(() => right.querySelector(sel), sel);
      const dialog = (sel) => until(() => document.querySelector('dialog[open] ' + sel), 'the dialog ' + sel); const ok = async () => press(await dialog('.dm-dialog-actions dm-button[variant="primary"]'));
      const stageNames = () => Array.from(right.querySelectorAll('[data-plan-order-stage]')).map((e) => e.getAttribute('data-plan-order-stage'));
      await show(ds);
      assert.deepEqual([stageNames(), !!right.querySelector('[data-plan-order-up]'), !!right.querySelector('[data-plan-change-start]')], [['Etapp 1', 'Etapp 2'], false, true], 'read before it is edited');
      press(right.querySelector('[data-plan-order-stage="Etapp 2"] [data-plan-order-pick]')); assert.deepEqual(view.state.picked.map((r) => r.objektid), [ID(2)]);
      press(center.querySelector('[data-plan-edit="start"]')); press(await get('[data-plan-order-stage="Etapp 2"] [data-plan-order-up]'));
      await until(async () => (await rowsOf(ds.id)).find((r) => r.objektid === ID(2)).utbyggnadsordning === 'Etapp 1', 'the stages traded'); await until(() => !view.redrawing && view.state.rows.find((r) => r.objektid === ID(1)).utbyggnadsordning === 'Etapp 2', 'drawn again');
      view.pick([view.state.rows.find((r) => r.objektid === ID(3))]); press(await get('[data-plan-order-new]')); const name = /** @type {any} */ (await dialog('dm-input')); assert.equal(name.value, 'Etapp 3'); await ok();
      await until(() => !view.redrawing && stageNames().join() === 'Etapp 1,Etapp 2,Etapp 3', 'a third stage');
      // Hamnen lies over Norra: what shares the place comes first, and is said so.
      press(await get('[data-plan-touch]')); const list = await dialog('[data-plan-touch-list]'); const boxes = Array.from(list.querySelectorAll('input')); assert.deepEqual(boxes.map((b) => b.getAttribute('data-plan-touch-area')), [ID(1), ID(2)]);
      assert.ok(list.querySelector('li').textContent.includes(D.t('planorder.touch.near', { name: 'Bostadsbebyggelse Norra' }))); /** @type {any} */ (boxes[0]).click(); await ok();
      await until(async () => JSON.parse((await rowsOf(ds.id)).find((r) => r.objektid === ID(3)).egenskaper).berorAnnatInnehall?.[0] === ID(1), 'the content it concerns'); await until(() => !view.redrawing, 'drawn');

      // The change: begun as a copy, compared with the plan in force, and given its facts.
      press(await get('[data-plan-change-start]')); await dialog('[data-plan-change-begin]'); await ok(); const about = /** @type {any} */ (document.querySelector('dialog[open] [data-plan-change-field="about"]')); assert.ok(about && about.error, 'what it is about must be said');
      about.value = 'Hamnen'; await ok(); const copyId = await until(() => { const id = ctx.store.get().selectedId; return id && id !== ds.id ? id : null; }, 'the copy'); created.push(copyId);
      await D.require('data/plan-edit').editArea(copyId, ID(3), { namn: 'Nya hamnen' }); await show(await until(async () => { const d = ctx.store.get().datasets.find((x) => x.id === copyId); return d && d.plan && d.plan.andring ? d : null; }, 'the copy listed'));
      const res = await get('[data-plan-change-result]'); assert.equal(res.getAttribute('data-plan-change-result'), 'changed:1'); assert.equal((await get('[data-plan-change-lacks]')).getAttribute('data-plan-change-lacks'), '2');
      press(res.querySelector('[data-plan-change-area]')); assert.deepEqual(view.state.picked.map((r) => r.objektid), [ID(3)]);
      press(await get('[data-plan-change-edit]')); const field = async (key) => /** @type {any} */ (await dialog(`[data-plan-change-field="${key}"]`));
      const stage = await field('stage'); stage.value = 'samrad'; stage.dispatchEvent(new Event('change')); (await field('day')).value = '2026-12-01'; (await field('relation')).value = 'Hör ihop med resten.'; await ok();
      await until(async () => (await rowsOf(copyId)).find((r) => r.objektid === ID(3)).planhandelse === 'Samrådsunderlag färdigställt', 'the area marked');
      const info = await until(async () => { const p = (await datasets.get(copyId)).plan; return p.andring.skede === 'samrad' ? p : null; }, 'the facts are kept after the areas'); assert.deepEqual([info.andring.skede, info.andring.dagar, info.andring.samband], ['samrad', { samrad: '2026-12-01' }, 'Hör ihop med resten.']);
      return 'ok';
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      if (view) view.destroy(); host.remove(); root.remove(); await clearAll();
    }
  }, 120000);
})();
