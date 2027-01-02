// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The basis for the ventilation control (P-3352): the papers the advice names, each there or not and never more said than that, the terminals with their room, way and designed flow, and the
 * PDF from the card and by the command, with the documents' names reviewed. No network calls.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const t = D.require('ui/i18n').t;
  const load = () => D.ensure(['ai', 'analysera', 'import', 'share', 'kontrollera', 'draw'], () => D.require('viz/ventilation-basis'));
  const model = async (/** @type {any} */ o) => { const h = D.require('tests/fixtures/ventilated-rooms').make(o); return { h, ds: await D.require('io/import').run(h.file, { format: 'model' }, null, 'Kvarnen') }; };
  const paper = (/** @type {string} */ name, more = {}) => Object.assign({ name, number: '', location: '', kinds: D.require('analysis/logbook-documents').kindsOf([name]) }, more);

  test('OVK basis: a paper is known by what it is called, in its name, number or file, and S and F need the operating card alone', async (assert) => {
    const m = await load(); const found = (/** @type {any[]} */ papers, few = false) => Object.fromEntries(m.listOf(papers, few).map((/** @type {any} */ x) => [x.id, x.found.join('|')]));
    assert.deepEqual(found([]), { orientation: '', overview: '', card: '', flow: '', function: '', care: '', protocol: '' }); assert.deepEqual(Object.keys(found([], true)), ['card', 'protocol']);
    assert.deepEqual(found([paper('Driftkort LB01'), paper('57-01', { location: 'https://example.com/a/fl%C3%B6desschema_LB01.pdf?x=1' }), paper('Bilaga', { number: 'Orienteringsplan' }), paper('OVK-protokoll 2023'), paper('OVK-intyg 2023'), paper('Protokoll från byggmöte')]),
      { orientation: 'Bilaga', overview: '', card: 'Driftkort LB01', flow: '57-01', function: '', care: '', protocol: 'OVK-protokoll 2023' }, 'a certificate and a meeting\'s minutes are no record of a control');
    assert.equal(found([paper('x', { location: 'a%ZZ.pdf' })]).flow, '', 'a broken address breaks nothing');
    for (const key of ['title', 'help', 'missing', 'about', 'flows', 'drawn', 'saved']) assert.ok(!/godkänd|approved|genehmigt|relationsritning|as-built/i.test(t('ovk.basis.' + key)), key);
    return 'ok';
  });

  test('OVK basis: each terminal has the room it is in or hangs over, the way of its air and its designed flow, and a silent one has none', async (assert) => {
    await load(); const flows = D.require('analysis/room-flows'); const { h, ds } = await model({ silent: true }); const bare = await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls: 2 })], 'utan.ifc'), { format: 'model' }, null, 'Utan');
    try {
      assert.equal(await flows.read(bare.id), null, 'a model without terminals'); const got = await flows.read(ds.id);
      assert.deepEqual(got.terminals.map((/** @type {any} */ x) => [x.name, x.roomName, x.room, x.way, x.flow === null ? null : Math.round(x.flow * 1e5) / 100, x.system, x.storey]).sort((/** @type {any[]} */ a, /** @type {any[]} */ b) => a[0].localeCompare(b[0])),
        [['Baddon', '103 Bad', h.rooms[2], 'out', 15, 'LB01', 'Plan 1'], ['Sovrumsdon', '102 Sovrum', h.rooms[1], 'in', null, 'LB01', 'Plan 1'], ['Vardagsrumsdon', '101 Vardagsrum', h.rooms[0], 'in', 10, 'LB01', 'Plan 1']]);
    } finally { await D.require('data/datasets').remove(ds.id); await D.require('data/datasets').remove(bare.id); }
    return 'ok';
  }, 60000);

  test('OVK basis: the card lists what is there and makes the PDF with the tables, the flow diagram and the plan, and the command does the same', async (assert) => {
    const m = await load(); const { ds } = await model({ papers: ['Driftkort LB01', 'Orienteringsplan, ring 070-123 45 67'] }); const overlays = D.require('ui/overlays'); const files = D.require('platform/files'); const open = overlays.dialog.open; const download = files.download; const got = /** @type {any[]} */ ([]); let asked = 0; let answer = false;
    const wait = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { const end = Date.now() + 60000; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + what); await new Promise((r) => setTimeout(r, 30)); } };
    const list = D.require('ui/kinds/ventilation-basis-list').list({ shell: { log: () => {}, toast: () => {} } }, ds); document.body.append(list);
    try {
      await D.require('data/ventilation-control').keep(ds.id, { building: 'other', system: 'FTX', last: '2024-12-31', due: '' }); overlays.dialog.open = async (/** @type {any} */ o) => { asked++; assert.ok(o.body.textContent.includes(t('ovk.basis.review')), o.body.textContent); return answer; }; files.download = (/** @type {Blob} */ blob, /** @type {string} */ name) => { got.push({ blob, name }); };
      list.open = true; await wait(() => list.querySelector('[data-ovk-paper]'), 'the list'); assert.deepEqual(Array.from(list.querySelectorAll('[data-ovk-paper]')).map((/** @type {any} */ x) => x.dataset.ovkPaper + x.dataset.ovkThere), ['orientation1', 'overview0', 'card1', 'flow0', 'function0', 'care0', 'protocol0']); assert.ok(list.textContent.includes(t('ovk.basis.missing')));
      const press = () => list.querySelector('[data-ovk-basis-go] button').click(); press(); await wait(() => asked === 1 && list.querySelector('[data-ovk-basis-go]'), 'the review'); assert.equal(got.length, 0, 'nothing is made when the person stops it');
      answer = true; press(); await wait(() => got.length && list.querySelector('[data-ovk-basis-said]'), 'the PDF'); assert.ok(/\.pdf$/.test(got[0].name) && got[0].name.includes('Kvarnen'), got[0].name); assert.equal(await got[0].blob.slice(0, 5).text(), '%PDF-');
      const facts = await m.gather(ds.id, true); const tables = m.tablesOf(facts); assert.deepEqual(tables.map((/** @type {any} */ x) => x.rows.length), [7, 1, 2, 3]); assert.deepEqual(tables[1].rows[0], ['LB01', t('ovk.system.FTX'), '2024-12-31', '2027-12-31']);
      assert.deepEqual(tables[3].rows.map((/** @type {any} */ r) => [r[1], r[4], r[5]]), [['101 Vardagsrum', t('ovk.basis.way.in'), '10'], ['102 Sovrum', t('ovk.basis.way.in'), '15'], ['103 Bad', t('ovk.basis.way.out'), '15']]); assert.deepEqual(tables[2].rows.map((/** @type {any} */ r) => r[0] + ' ' + r[2]).sort(), ['Aggregat 25', 'Flakt 15']);
      const drawings = m.drawingsOf(facts.flows.parts); assert.deepEqual(drawings.map((/** @type {any} */ x) => x.diagram ? x.diagram.form : x.storey), ['flow', 'Plan 1']); const sheets = await m.tableSheets(facts); assert.equal(sheets.length, 1, 'small tables share a sheet'); assert.equal(sheets[0].facts.tables.length, 4);
      const svg = D.require('viz/plan-sheet').build(sheets[0]).pages[0]; for (const x of tables) assert.ok(svg.includes(x.title), x.title); assert.ok(svg.includes('data-tag="H2"') && svg.includes('Sovrumsdon'));
      const made = await D.require('data/commands').run('export_ventilation_basis', { dataset: ds.id }, { approve: async () => true }); assert.ok(made.ok, made.error); assert.equal(made.result.drawings, 2); assert.ok(made.result.sheets >= 3); assert.deepEqual(made.result.papers.filter((/** @type {any} */ x) => x.in_model).map((/** @type {any} */ x) => x.paper), ['orientation', 'card']);
    } finally { overlays.dialog.open = open; files.download = download; list.remove(); await D.require('platform/storage/idb').deleteSetting(D.require('data/log-due').PREFIX + ds.id); await D.require('data/datasets').remove(ds.id).catch(() => null); }
    return 'ok';
  }, 120000);
})();
