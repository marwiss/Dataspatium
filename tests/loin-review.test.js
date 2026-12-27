// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a person's review of the requirements on form, parts and information (P-2663): the facts read of an object, the answers for an object and
 * for its type (data/loin-review), that they lie among the approvals and not in the reports of findings, and the way through the app: Granska in
 * Kontrollera, Vad fattas beside the object, answered and taken back. Invented requirements and models only. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets'); const importer = D.require('io/import');
  const load = () => new Promise((resolve, reject) => { Promise.resolve(D.ensure(['issues', 'kontrollera', 'ai', 'model-new', 'docgen'].filter((g) => !D.groups || D.groups.has(g)), () => resolve(null))).catch(reject); });
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function until(/** @type {() => any} */ fn, /** @type {string} */ label, ms = 20000) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  /** @type {string[]} */ const made = []; const keep = (/** @type {any} */ meta) => { made.push(meta.id); return meta; };

  /** Three walls: two of one type with three layers, the first divided in two parts and with a fire rating; the third of no type. Made up. */
  function house(thick = 0.12) {
    const f = D.require('tests/fixtures/small-ifc').start({ storeys: ['Plan 1'], name: 'granska.ifc' }); const { add, G, list, place, box } = f; const ids = /** @type {Record<string, number>} */ ({});
    const part = (/** @type {string} */ key, /** @type {string} */ cls, /** @type {string} */ name, /** @type {number[]} */ at, /** @type {any} */ form, /** @type {string} */ end) => (ids[key] = add(`${cls}('${G()}',$,'${name}',$,$,#${place(...at)},${form ? '#' + box(...form) : '$'},$${end})`));
    part('a', 'IFCWALL', 'Vägg A', [4, 0, 0], null, ',.STANDARD.'); part('b', 'IFCWALL', 'Vägg B', [4, 4, 0], [8, 0.3, 2.7, true], ',.STANDARD.'); part('c', 'IFCWALL', 'Vägg C', [4, 8, 0], [8, 0.1, 2.7, true], ',.STANDARD.');
    part('stud', 'IFCMEMBER', 'Regel', [1, 0, 0], [0.045, 0.145, 2.7], ',.STUD.'); part('board', 'IFCPLATE', 'Skiva', [4, 0.1, 0], [8, 0.013, 2.7], ',.SHEET.'); f.aggregate(ids.a, [ids.stud, ids.board]);
    ids.type = add(`IFCWALLTYPE('${G()}',$,'YV 300',$,$,$,$,$,$,.STANDARD.)`); add(`IFCRELDEFINESBYTYPE('${G()}',$,$,$,${list([ids.a, ids.b])},#${ids.type})`);
    const layer = (/** @type {string} */ name, /** @type {number} */ d) => add(`IFCMATERIALLAYER(#${add(`IFCMATERIAL('${name}',$,$)`)},${d.toFixed(3)},$,$,$,$,$)`);
    add(`IFCRELASSOCIATESMATERIAL('${G()}',$,$,$,(#${ids.type}),#${add(`IFCMATERIALLAYERSET(${list([layer('Tegel', thick), layer('Mineralull', 0.15), layer('Gips', 0.03)])},'YV 300',$)`)})`);
    const p = add("IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('EI 60'),$)"); const set = add(`IFCPROPERTYSET('${G()}',$,'Pset_WallCommon',$,(#${p}))`); add(`IFCRELDEFINESBYPROPERTIES('${G()}',$,$,$,(#${ids.a}),#${set})`);
    f.contain(f.storeys[0], [ids.a, ids.b, ids.c]); return { text: f.text(), ids };
  }
  const ROW = { element: 'IfcWall', standard: 'SIMBA 2.1', beteckning: 'X', syfte: 'Mängder', mottagare: 'Kalkyl', uppbyggnad: 'Skikten för sig', lage: 'I rätt våning', egenskap: 'Pset_WallCommon.FireRating; Pset_WallCommon.IsExternal' };
  const model = async (/** @type {string} */ text, /** @type {string} */ name) => keep(await importer.run(new File([text], 'granska.ifc'), { format: 'model' }, null, name));

  test('loin review: the facts of an object, an answer for its type and one for itself, and that a change is told', async (assert) => {
    await load(); const r = D.require('data/loin-review'); const step = D.require('data/ifc-step'); const { text, ids } = house(); const ds = await model(text, 'Granskhuset');
    const shape = (/** @type {string} */ x, /** @type {number} */ id) => step.shape('granska:' + (x === text ? 'first' : 'later'), async () => new TextEncoder().encode(x), id);
    const a = await r.factsOf(ds.id, ids.a, await shape(text, ids.a), [ROW]); const b = await r.factsOf(ds.id, ids.b, await shape(text, ids.b), [ROW]);
    assert.deepEqual([a.parts, a.kinds, a.body.length, a.storey], [2, [{ cls: 'IfcMember', n: 1 }, { cls: 'IfcPlate', n: 1 }], 0, 'Plan 1']);
    assert.deepEqual(a.properties, [{ name: 'Pset_WallCommon.FireRating', value: 'EI 60' }, { name: 'Pset_WallCommon.IsExternal', value: '' }], 'what is there and what is not');
    assert.deepEqual([b.parts, b.layers.map((/** @type {any} */ l) => l.name), b.body.map((/** @type {any} */ x) => [x.kind, x.sizes.map((/** @type {number} */ v) => Math.round(v * 100) / 100), x.depth])], [0, ['Tegel', 'Mineralull', 'Gips'], [['extrusion', [8, 0.3], 2.7]]]);
    assert.deepEqual(r.aspectsOf(ROW), ['uppbyggnad', 'lage', 'egenskap']); assert.deepEqual((await r.forElement(ds.id, [ROW, { element: 'IfcSlab', uppbyggnad: 'x' }], ids.b)).length, 1);
    const { guids, types } = await r.links(ds.id); const type = String(guids.get(types.get(ids.b))); assert.equal(type.length, 22);
    const give = (/** @type {any} */ o) => r.give(ds.id, Object.assign({ row: ROW, aspect: 'uppbyggnad', guid: guids.get(ids.b), type: false, facts: b, answer: 'yes', why: 'Skikten finns', who: '' }, o));
    for (const bad of [{ answer: 'kanske' }, { why: ' ' }, { aspect: 'lage', type: true, guid: type }]) assert.equal(await give(bad).then(() => 'given', () => 'refused'), 'refused', JSON.stringify(bad));
    await give({ type: true, guid: type, who: 'Granskaren' }); let given = await r.answers(ds.id);
    const of = (/** @type {number} */ id, /** @type {any} */ facts, row = ROW) => r.answerOf(given, row, 'uppbyggnad', guids.get(id), guids.get(types.get(id)) || '', facts);
    assert.deepEqual([of(ids.b, b).answer, of(ids.b, b).type, of(ids.b, b).who, of(ids.b, b).changed], ['yes', true, 'Granskaren', false]); assert.equal(of(ids.c, null), null, 'of no type');
    assert.equal(of(ids.a, a).changed, true, 'wall A of the same type is built up in another way, so the type\'s answer is to be looked at'); assert.equal(of(ids.b, b, Object.assign({}, ROW, { uppbyggnad: 'Annat' })), null, 'another requirement');
    await give({ guid: guids.get(ids.a), facts: a, answer: 'no', why: 'En skiva fattas' }); given = await r.answers(ds.id); assert.deepEqual([of(ids.a, a).answer, of(ids.a, a).type, of(ids.a, a).changed], ['no', false, false], 'its own before the type\'s');
    assert.deepEqual(await r.progress(ds.id, [ROW]), [{ of: 3, done: 0, no: 1, next: ids.a }], 'each aspect by itself: two are left'); assert.deepEqual([(await r.progress(ds.id, [ROW], ids.a))[0].next, (await r.progress(ds.id, [ROW], ids.c))[0].next], [ids.b, ids.a], 'the next after the one shown, and round');
    // The same model with another first layer: the answer stands, and says that what it was given for has changed.
    const later = house(0.1); const b2 = await r.factsOf(ds.id, ids.b, await shape(later.text, later.ids.b), [ROW]); assert.equal(of(ids.b, b2).changed, true);
    assert.deepEqual(await D.require('docgen/model-quality').approvedOf(ds.id), [], 'no approved finding, so the quality report has none of it');
    const bytes = (await D.require('data/model').original(ds.id)).bytes; assert.equal(new TextDecoder().decode(bytes), text, 'the IFC file is untouched');
    // The copy that leaves the app: no name unless the person keeps it, and nothing at all when the checks stay behind.
    const scan = D.require('data/share-scan'); const approvals = D.require('data/approvals');
    const sent = async (/** @type {any} */ tr) => { const copy = keep(await datasets.importBytes(await scan.copy(ds.id, tr), { name: 'Granskkopia' }, { quiet: true })); return JSON.stringify(await approvals.words(await datasets.ensureOpen(copy.id))); };
    const hashed = await sent({ clashes: 'hash' }); assert.ok(hashed.includes('loin/') && !hashed.includes('Granskaren'), hashed); assert.equal(await sent({ clashes: 'remove' }), '[]');
    await r.takeBack(ds.id, of(ids.a, a).key); given = await r.answers(ds.id); assert.equal(of(ids.a, a).type, true);
    const log = JSON.stringify(await datasets.log(ds.id)); assert.ok(!log.includes('Granskaren') && !log.includes('fattas'), 'the history has neither name nor reason');
  }, 60000);

  test('loin review: the answers that no longer fit the model are counted for themselves', async (assert) => {
    await load(); const r = D.require('data/loin-review'); const stale = D.require('data/loin-stale'); const step = D.require('data/ifc-step'); const { text, ids } = house(); const ds = await model(text, 'Granskhus räknat');
    const other = { element: 'IfcSlab', uppbyggnad: 'x' }; const count = async (/** @type {any} */ o = {}) => { const x = await stale.count(ds.id, [ROW, other], o); return x && [x.rows[0].given, x.rows[0].stale, x.rows[1].given, x.read, x.of]; };
    assert.deepEqual(await count(), [0, 0, 0, 0, 0], 'nothing is read where nothing is answered');
    const facts = async (/** @type {number} */ id) => r.factsOf(ds.id, id, await step.shape('granskraknat', async () => new TextEncoder().encode(text), id), [ROW]); const { guids, types } = await r.links(ds.id);
    const give = async (/** @type {number} */ id, /** @type {any} */ o = {}) => r.give(ds.id, Object.assign({ row: ROW, aspect: 'uppbyggnad', guid: guids.get(id), type: false, facts: await facts(id), answer: 'yes', why: 'Skikten finns', who: '' }, o));
    await give(ids.c); assert.deepEqual(await count(), [1, 0, 0, 0, 0], 'an answer given since the model was changed is not read again');
    await give(ids.b, { type: true, guid: guids.get(types.get(ids.b)) }); assert.deepEqual(await count(), [2, 1, 0, 2, 2], 'wall A is not built up as the one its type was judged by');
    assert.deepEqual(await count({ most: 1 }), [2, 1, 0, 1, 2], 'and it is told when not all were read'); assert.equal(await count({ live: () => false }), null, 'and it stops when nobody looks');
    await give(ids.a); assert.deepEqual(await count(), [3, 0, 0, 1, 1], 'an answer of its own takes it away');
    // An older answer, for a wall that then was built up in another way, is read again since the model is newer.
    const approvals = D.require('data/approvals'); const handle = await datasets.ensureOpen(ds.id); const key = r.keyOf(ROW, 'uppbyggnad', guids.get(ids.c)); const old = (await approvals.words(handle)).find((/** @type {any} */ x) => x.key === key);
    await approvals.put(handle, [Object.assign({}, old, { at: '2020-01-01T00:00:00.000Z', value: '=yes t1 3' })]); assert.deepEqual(await count(), [3, 1, 0, 2, 2], 'and told');
  }, 60000);

  test('loin review: from Kontrollera to the object, judged for its type, on to the next, and taken back', async (assert) => {
    await load(); const person = await D.require('tests/person').start(); const { shell, root } = person; const { text, ids } = house();
    const q = (/** @type {string} */ x) => /** @type {any} */ (root.querySelector(x)); const press = (/** @type {any} */ b) => (b.querySelector('button') || b).click();
    try {
      const matrix = D.require('data/loin-matrix'); const list = keep(await datasets.create({ name: 'Granskkrav', columns: matrix.columns(), rows: [] })); await matrix.add(list.id, ROW); const ds = await model(text, 'Granskhus i appen');
      shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera'); (await until(() => D.require('tests/open-check').row(document, 'loin-need'), 'the entry')).querySelector('[data-check-open]').click();
      const lists = await until(() => q('[data-loin-need-far]') || q('[data-loin-need-list]'), 'the list'); if (lists.matches('[data-loin-need-list]') && lists.value !== list.id) { lists.value = list.id; lists.dispatchEvent(new Event('change', { bubbles: true })); }
      await until(() => q('[data-loin-need-far="0/3/0"]'), 'nothing judged'); press(q('[data-loin-need-look]'));
      const needs = await until(() => q('[data-object-needs-sum="0/3"]') && q('[data-object-needs]'), 'Vad fattas', 60000); assert.equal(shell.store.get().mode, 'rita');
      assert.ok(q('[data-object-needs-sum]').textContent.includes('Pset_WallCommon.IsExternal'), q('[data-object-needs-sum]').textContent); assert.ok(!/loin\.\w+|\{\w+\}|undefined/.test(needs.textContent), needs.textContent);
      const aspect = (/** @type {string} */ a) => q(`[data-object-need-aspect="${a}"]`); assert.ok(/IfcMember/.test(aspect('uppbyggnad').textContent), aspect('uppbyggnad').textContent);
      press(aspect('uppbyggnad').querySelector('[data-object-need-judge]')); const ask = await until(() => /** @type {any} */ (document.querySelector('[data-loin-review-ask]')), 'the question'); const dialog = ask.closest('dialog');
      const ok = Array.from(dialog.querySelectorAll('dm-button')).find((x) => x.textContent.trim() === t('loin.review.keep')); press(ok); await wait(200); assert.ok(dialog.open, 'not without an answer and a reason');
      const say = (/** @type {string} */ sel, /** @type {string} */ v) => { const f = /** @type {any} */ (dialog.querySelector(sel)); f.value = v; f.dispatchEvent(new Event('change', { bubbles: true })); };
      say('[data-loin-review-answer]', 'yes'); say('[data-loin-review-scope]', 'type'); say('[data-loin-review-why]', 'Alla skikt är med'); say('[data-loin-review-who]', ''); press(ok);
      await until(() => q('[data-object-needs-sum="1/3"]'), 'the answer'); assert.ok(aspect('uppbyggnad').querySelector('[data-object-need-said]').textContent.includes('Alla skikt är med')); assert.equal(aspect('uppbyggnad').getAttribute('data-answer'), 'yes');
      assert.deepEqual(Array.from(needs.querySelectorAll('dm-button, dm-select')).filter((b) => !(b.getAttribute('title') || b.getAttribute('data-tip') || b.querySelector('[data-tip]'))).map((b) => b.outerHTML.slice(0, 160)), [], 'every control has its tip');
      press(q('[data-object-need-back]')); await until(() => q('[data-object-needs-sum="0/3"]'), 'taken back'); await until(() => q(`[data-object-shown="${ids.a}"]`), 'the first'); press(await until(() => q('[data-object-needs-next]'), 'the next')); await until(() => q('[data-object-shown]') && !q(`[data-object-shown="${ids.a}"]`), 'another object');
    } finally { await person.leave(); }
  }, 180000);

  test('loin review: cleanup', async (assert) => { for (const id of made) await datasets.remove(id).catch(() => {}); assert.ok(true); });
})();
