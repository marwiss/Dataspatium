// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a person's answers to the requirements written in the model as approvals (P-2796): the steps of answers that hold, those left out
 * and why, that no name goes along unless it is typed for the model, the way from Kontrollera to Ändringar, that an AI is refused each of the
 * steps on every way and that no command makes them (B-406), and with Python that the core ties each to its requirement. Invented data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets'); const importer = D.require('io/import');
  const load = () => D.ensure(['kontrollera', 'ai', 'flows', 'assistant'], () => null);
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function until(/** @type {() => any} */ fn, /** @type {string} */ label, ms = 20000) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  /** @type {string[]} */ const made = []; const keep = (/** @type {any} */ meta) => { made.push(meta.id); return meta; };
  const ROW = { element: 'IfcWall', standard: 'SIMBA 2.1', beteckning: 'X', syfte: 'Mängder', uppbyggnad: 'Skikten för sig', lage: 'I rätt våning' };
  const OTHER = { element: 'IfcWall', standard: 'Husets krav', beteckning: 'Y', syfte: 'Drift', utseende: 'Färg' };

  /** Two walls of a type, and the requirement ROW stated as the core writes it; OTHER is not stated. */
  function house(/** @type {{schema?: string}} */ o = {}) {
    const m = D.require('data/loin-model'); const f = D.require('tests/fixtures/small-ifc').start({ storeys: ['Plan 1'], name: 'svar.ifc' }); const { add, G, list, place, box } = f;
    const wall = (/** @type {string} */ name, /** @type {number} */ y) => add(`IFCWALL('${G()}',$,'${name}',$,$,#${place(4, y, 0)},#${box(8, 0.3, 2.7)},$,.STANDARD.)`);
    const a = wall('Vägg A', 0); const b = wall('Vägg B', 4); const type = add(`IFCWALLTYPE('${G()}',$,'YV 300',$,$,$,$,$,$,.STANDARD.)`); add(`IFCRELDEFINESBYTYPE('${G()}',$,$,$,${list([a, b])},#${type})`);
    const [step] = m.stepsOf(ROW, [a, b]); const x = step.args; const metrics = x.metrics.map((/** @type {any} */ v) => add(`IFCMETRIC('${v.name}',$,.HARD.,$,$,$,$,.EQUALTO.,$,IFCTEXT('${v.value}'),$)`));
    const objective = add(`IFCOBJECTIVE('${x.name}','${x.description.replace(/\n/g, '\\X\\0A')}',.HARD.,'${x.source}',$,$,$,${list(metrics)},$,.REQUIREMENT.,$)`); add(`IFCRELASSOCIATESCONSTRAINT('${G()}',$,$,$,${list([a, b])},'Mängder',#${objective})`);
    f.contain(f.storeys[0], [a, b]); return { text: o.schema ? f.text().replace(/FILE_SCHEMA\(\('[^']*'\)\)/, `FILE_SCHEMA(('${o.schema}'))`) : f.text(), a, b, type, objective, metrics };
  }
  const model = async (/** @type {string} */ text, /** @type {string} */ name) => keep(await importer.run(new File([text], 'svar.ifc'), { format: 'model' }, null, name));
  /** Answers of a person who gave a name: the type's for the parts, wall A's own for its place, wall B's for its look. */
  async function answer(/** @type {any} */ ds, /** @type {any} */ h) {
    const r = D.require('data/loin-review'); const step = D.require('data/ifc-step'); const { guids } = await r.links(ds.id); const bytes = (await D.require('data/model').original(ds.id)).bytes;
    const facts = async (/** @type {number} */ id) => r.factsOf(ds.id, id, await step.shape('svar:' + ds.id, async () => bytes, id), [ROW, OTHER]);
    const give = async (/** @type {number} */ id, /** @type {any} */ o) => r.give(ds.id, Object.assign({ row: ROW, guid: guids.get(id), type: false, facts: await facts(id), who: 'Granskaren' }, o));
    await give(h.a, { aspect: 'uppbyggnad', type: true, guid: guids.get(h.type), answer: 'yes', why: 'Skikten finns' }); await give(h.a, { aspect: 'lage', answer: 'no', why: 'Lång '.repeat(80).trim() }); await give(h.b, { row: OTHER, aspect: 'utseende', answer: 'na', why: 'Syns inte' });
    return { r, guids, give };
  }

  test('loin approvals: an answer that holds becomes an approval of its own, tied to the aspect of its requirement; the rest is told', async (assert) => {
    await load(); const w = D.require('data/loin-approvals'); const h = house(); const ds = await model(h.text, 'Svarshuset'); const { r, guids, give } = await answer(ds, h);
    const got = await w.plan(ds.id, [ROW, OTHER]); assert.deepEqual([got.answers, got.steps.length, got.unstated, got.changed, got.already, got.left, got.others], [3, 2, 1, 0, 0, 0, 0], JSON.stringify(got));
    const of = (/** @type {string} */ aspect) => got.steps.find((/** @type {any} */ x) => x.args.identifier.includes(`/${aspect}/`)).args; const parts = of('uppbyggnad'); const place = of('lage');
    assert.deepEqual([parts.ids, parts.status, parts.description, parts.objective, parts.metric, parts.identifier], [[h.type], t('loin.review.yes'), 'Skikten finns', h.objective, h.metrics[0], r.keyOf(ROW, 'uppbyggnad', String(guids.get(h.type)))], 'the type\'s answer names the type');
    assert.deepEqual([place.ids, place.status, place.metric], [[h.a], t('loin.review.no'), h.metrics[1]]); assert.equal(place.date, new Date().toISOString().slice(0, 10)); assert.ok(!JSON.stringify(got.steps).includes('Granskaren'), 'the name of the answer stays');
    const tools = D.require('ai/write-tools'); const cs = tools.create('svar'); for (const s of got.steps) assert.ok(tools.call(cs, s.tool, s.args, { by: 'hand' }).ok); assert.equal(cs.ops.find((/** @type {any} */ o) => o.identifier === place.identifier).description, place.description, 'a long reason is whole'); assert.ok(cs.ops.every((/** @type {any} */ o) => tools.describe(o)));
    const named = await w.plan(ds.id, [ROW], { organization: 'Provbolaget', person: { given: 'Test', family: 'Testsson' } }); assert.deepEqual([named.steps[0].args.given_by, named.steps[0].args.given_by_person], ['Provbolaget', { given_name: 'Test', family_name: 'Testsson' }], 'only as typed for the model');
    // Moved in the answer's eyes since: an answer given for another place is not written.
    const approvals = D.require('data/approvals'); const handle = await datasets.ensureOpen(ds.id); const old = (await approvals.words(handle)).find((/** @type {any} */ x) => x.key === place.identifier); await approvals.put(handle, [Object.assign({}, old, { at: '2020-01-01T00:00:00.000Z', value: '=no t1 3' })]);
    const later = await w.plan(ds.id, [ROW, OTHER]); assert.deepEqual([later.steps.length, later.changed], [1, 1]); await give(h.a, { aspect: 'lage', answer: 'yes', why: 'Nu rätt' }); assert.equal((await w.plan(ds.id, [ROW])).steps.length, 2);
    // A model that has them: written once, changed in place, and one without an answer here stays.
    const key = parts.identifier; const line = (/** @type {number} */ n, /** @type {string} */ id, /** @type {string} */ status, /** @type {number} */ on) => `#${n}=IFCAPPROVAL('${id}','IfcWall',${id === key ? "'Skikten finns'" : '$'},'${place.date}T00:00:00','${status}',$,$,$,$);\n#${n + 1}=IFCRELASSOCIATESAPPROVAL('0Svar${n}aaaaaaaaaaaaaaa',$,$,$,(#${on}),#${n});\n#${n + 2}=IFCRESOURCEAPPROVALRELATIONSHIP($,$,(#${h.metrics[0]}),#${n});\n`;
    const text = h.text.replace(/ENDSEC;\s*END-ISO/, line(70001, key, t('loin.review.yes'), h.type) + line(70011, 'loin/annan/uppbyggnad/x', 'Uppfyllt', h.a) + 'ENDSEC;\nEND-ISO'); const has = await model(text, 'Svarshuset skrivet'); await answer(has, h);
    const again = await w.plan(has.id, [ROW]); assert.deepEqual([again.already, again.steps.length, again.others], [1, 1, 1], JSON.stringify(again));
    const x2 = await model(house({ schema: 'IFC2X3' }).text, 'Gammalt svarshus'); assert.equal(await w.plan(x2.id, [ROW]).then(() => '', (/** @type {any} */ e) => e.message), t('loin.approve.err.old'));
  }, 60000);

  test('loin approvals: only the person: an AI is refused each step on every way, and no command makes them (B-406)', async (assert) => {
    await load(); const h = house(); const ds = await model(h.text, 'Svarshuset för AI'); await answer(ds, h); const { steps } = await D.require('data/loin-approvals').plan(ds.id, [ROW]); assert.equal(steps.length, 2);
    const person = D.require('ai/person-only'); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create(ds.id); const commands = D.require('data/commands'); const said = t('commands.err.person'); let asks = 0; const ai = { ai: true, approve: async () => { asks++; return true; } };
    for (const s of steps) {
      assert.equal((await D.require('ai/step-writer').call(cs, s.tool, s.args)).error, person.SAID); assert.equal(writeTools.call(cs, s.tool, s.args, { by: 'ai' }).error, person.SAID); assert.ok(await person.check(ds.id, [s]));
      const step = Object.assign({ tool: s.tool }, s.args);
      for (const [name, args] of /** @type {Array<[string, any]>} */ ([['model.set_approval', Object.assign({ dataset: ds.id }, s.args)], ['change_model', { dataset: ds.id, steps: [step] }], ['check_model_changes', { dataset: ds.id, steps: [step] }]])) { const out = await commands.run(name, args, ai).catch((/** @type {any} */ e) => ({ error: e.message })); assert.ok(String(out.error).includes(said), name + ': ' + JSON.stringify(out)); }
    }
    assert.equal(asks, 0, 'and nobody is asked'); assert.equal(cs.ops.length, 0);
    assert.deepEqual(D.require('data/command-register').COMMANDS.filter((/** @type {any} */ c) => /loin.*(answer|approv)|requirement_answer/.test(c.name)).map((/** @type {any} */ c) => c.name), []);
  }, 60000);

  test('loin approvals: from Kontrollera to Ändringar, with what is not written told and the person\'s fields empty', async (assert) => {
    await load(); const person = await D.require('tests/person').start(); const { shell, root } = person; const h = house(); const q = (/** @type {string} */ x) => /** @type {any} */ (root.querySelector(x)); const press = (/** @type {any} */ b) => (b.querySelector('button') || b).click();
    try {
      const matrix = D.require('data/loin-matrix'); const list = keep(await datasets.create({ name: 'Svarskrav', columns: matrix.columns(), rows: [] })); await matrix.add(list.id, ROW); await matrix.add(list.id, OTHER); const ds = await model(h.text, 'Svarshus i appen'); await answer(ds, h);
      shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera'); (await until(() => D.require('tests/open-check').row(document, 'loin-need'), 'the entry')).querySelector('[data-check-open]').click();
      const lists = await until(() => q('[data-loin-need-list]'), 'the list'); if (lists.value !== list.id) { lists.value = list.id; lists.dispatchEvent(new Event('change', { bubbles: true })); }
      press(await until(() => q('[data-loin-need-rows="2"]') && q('[data-loin-approve-open]'), 'the button')); const ask = await until(() => /** @type {any} */ (document.querySelector('[data-loin-approve="2"]')), 'the question', 60000); const dialog = ask.closest('dialog');
      assert.ok(ask.querySelector('[data-loin-approve-not="unstated"]')); assert.ok(ask.textContent.includes(t('loin.approve.names'))); assert.ok(Array.from(ask.querySelectorAll('[data-loin-approve-firm], [data-approval-person]')).every((x) => !(/** @type {any} */ (x)).value), 'nothing is filled in'); assert.ok(!ask.textContent.includes('Granskaren') && !/loin\.\w+|\{\w+\}/.test(ask.textContent), ask.textContent);
      press(Array.from(dialog.querySelectorAll('dm-button')).find((x) => x.textContent.trim() === t('loin.approve.go')));
      const right = () => String((q('.dm-right') || root).textContent); await until(() => right().includes(t('loin.review.yes')) && right().includes(t('loin.review.no')), 'the two steps in Ändringar', 60000);
      assert.equal(new TextDecoder().decode((await D.require('data/model').original(ds.id)).bytes), h.text, 'the file is as it was until the person approves');
    } finally { await person.leave(); }
  }, 180000);

  test('loin approvals: the core ties each to its requirement, and a second time there is nothing to write', async (assert) => {
    if (!(/[?&]python=1/.test(location.search) || !!(await D.require('engines/python/catalog').cachedRuntime()))) return 'skipped: Python components not cached (open the page with ?python=1)';
    await load(); const w = D.require('data/loin-approvals'); const h = house(); const ds = await model(h.text, 'Svarshus för kärnan'); await answer(ds, h); const tools = D.require('ai/write-tools'); const cs = tools.create(ds.id);
    for (const s of (await w.plan(ds.id, [ROW])).steps) assert.ok(tools.call(cs, s.tool, s.args, { by: 'hand' }).ok);
    const out = await D.require('data/ifc-ops').previewChangeset(ds.id, tools.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); const text = new TextDecoder().decode(out.bytes);
    assert.equal((text.match(/=\s*IFCRESOURCEAPPROVALRELATIONSHIP\(/gi) || []).length, 2); assert.ok(!text.includes('Granskaren'));
    const has = await model(text, 'Svarshus med svar'); await answer(has, h); const again = await w.plan(has.id, [ROW]); assert.deepEqual([again.already, again.steps.length], [2, 0], JSON.stringify(again)); return 'ok';
  }, 300000);

  test('loin approvals: cleanup', async (assert) => { for (const id of made) await datasets.remove(id).catch(() => {}); assert.ok(true); });
})();
