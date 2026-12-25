// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An older comprehensive plan's words (P-1130, P-1131): its headings put to today's catalogue as proposals (data/op-headings), its text
 * divided into sections and linked to areas (data/op-text), and the description and the review of what was made (data/op-review). The
 * plan and its text are made up here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const headings = D.require('data/op-headings'); const text = D.require('data/op-text'); const review = D.require('data/op-review'); const op = D.require('data/op-digitise');
  const { t } = D.require('ui/i18n');
  const PAPER = [
    ['Översiktsplan 1992', 1, true], ['Bostäder ........ 3', 2, false], ['3.1 Skogsbygd 5', 2, false],
    ['Översiktsplan 1992', 3, false], ['Bostäder, befintliga', 3, true], ['Områdena byggdes ut på 1960-talet. Lillängen kompletteras med småhus.', 3, false], ['3', 3, false],
    ['Översiktsplan 1992', 4, false], ['3.1 Skogsbygd', 4, false], ['Skogen brukas som förut.', 4, false], ['Där bostäder, befintliga, gränsar till skogen hålls ett avstånd.', 4, false],
    ['Översiktsplan 1992', 5, false], ['Tomt kapitel', 5, true], ['Trafik', 5, true], ['Vägen byggs om.', 5, false],
  ].map(([words, page, heading]) => ({ text: words, page, heading }));

  test('op headings: old headings get today\'s content types as proposals, all of them in the newest catalogue, and one without a counterpart gets none', async (assert) => {
    const first = async (v) => { const [x] = await headings.suggest(v); return x ? [x.tema, x.typ] : null; }; const LAND = 'markochvattenanvandning';
    const said = [['Bostäder, befintliga', LAND, 'Bostadsbebyggelse'], ['Mångfunktionell bebyggelse', LAND, 'Funktionsblandad bebyggelse'], ['Arbetsområde', LAND, 'Verksamheter'], ['Skogsbygd', LAND, 'Skogsbruk'], ['Tät fritidshusbebyggelse', LAND, 'Bostadsbebyggelse'], ['Järnväg', LAND, 'Järnväg'], ['Friluftsområde', LAND, 'Friluftsliv och rekreation'], ['Risk för översvämning', 'klimatrelateradrisk', 'Risk för översvämning'], ['Utredningsområde', 'utvecklingsinriktning', 'Bebyggelsestruktur'], ['Vatten', LAND, 'Vatten'], ['Kyrkogård', LAND, 'Service'], ['Mångfunktionell bebyggelse', LAND, 'Funktionsblandad bebyggelse']];
    for (const [v, tema, typ] of said) assert.deepEqual(await first(v), [tema, typ], v);
    assert.equal(await first('Övrigt'), null); assert.equal(await first(''), null);
    assert.deepEqual((await headings.suggest('Kulturmiljö')).map((x) => x.tema), ['sarskiltvardefullabyggnadsverkallmannaplatserochbebyggelseomraden', LAND]); assert.ok((await headings.suggest('Bostäder, industri, skog och väg vid järnväg')).length === 3);
    const cat = D.require('data/op-catalog'); const all = await cat.load(); const last = all.versions.length - 1; const plan = D.require('data/plan');
    for (const [, tema, typ] of headings.RULES) { const group = plan.OP_CATEGORIES[tema]; assert.ok(group && (!typ || (await cat.valuesOf(group)).includes(typ)), `${tema} ${typ} in ${all.versions[last].version}`); }
    // An older plan is told in today's catalogue, whenever the work on it began.
    assert.deepEqual([cat.startOf({ digitaltUrsprung: false, datumPaborjat: '2001-05-01' }), cat.startOf({ digitaltUrsprung: true, datumPaborjat: '2025-05-01' })], ['', '2025-05-01']);
    return 'ok';
  });

  test('op text: a document is divided at its headings with their pages, and the contents, the page\'s own heading and empty chapters are left out', (assert) => {
    const got = text.divide(PAPER); assert.deepEqual(got.map((x) => [x.rubrik, x.page]), [['Bostäder, befintliga', 3], ['3.1 Skogsbygd', 4], ['Trafik', 5]]);
    assert.equal(got[1].text, 'Skogen brukas som förut.\nDär bostäder, befintliga, gränsar till skogen hålls ett avstånd.'); assert.deepEqual(text.divide([]), []);
    return 'ok';
  });

  test('op text: a section is linked to areas only as proposals with their reason, and what is linked or left out is not proposed again', (assert) => {
    const row = (objektid, heading, more = {}) => Object.assign({ objektid, tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', precisering: heading, egenskaper: JSON.stringify({ ursprungligRubrik: heading }) }, more);
    const rows = [row('a1', 'Bostäder, befintliga', { namn: 'Lillängen' }), row('a2', 'Bostäder, befintliga'), row('a3', 'Skogsbygd'), row('g', '', { tema: 'plangeometri', namn: 'Trafik' })];
    const sections = text.divide(PAPER).map((x, i) => Object.assign({ avsnitt: 's' + i, dokument: 'op.pdf', typ: '', ids: [] }, x)); const notes = { found: [{ key: 'op-text', pages: { s0: 3, s1: 4 }, areas: [] }] };
    const got = text.proposals(sections, rows, notes); assert.deepEqual(got.map((p) => [p.avsnitt, p.why, p.ids.join(), p.page]), [['s0', 'heading', 'a1,a2', 3], ['s1', 'heading', 'a3', 4], ['s1', 'text', 'a1,a2', 4]]);
    assert.ok(/gränsar till skogen/.test(got[2].quote) && !/brukas/.test(got[2].quote), got[2].quote);
    sections[0].ids = ['a1']; notes.found.push({ key: 'op-links', areas: [{ id: got[1].id }] }); const now = text.proposals(sections, rows, notes); assert.deepEqual(now.map((p) => [p.ids.join(), p.out]), [['a2', false], ['a3', true], ['a1,a2', false]]);
    assert.deepEqual(text.proposals([Object.assign({}, sections[0], { rubrik: 'Lillängen', text: 'Här byggs småhus.', ids: [] })], rows, null).map((p) => [p.why, p.ids.join()]), [['name', 'a1']]);
    return 'ok';
  });

  test('op text G668 G672: the arrows of the link step go through every proposal and back, the count follows, and they are called what they do', async (assert) => {
    await D.ensure(['recipes', 'plan', 'bearbeta']); const row = (objektid, heading) => ({ objektid, tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', precisering: heading, geometri: '{}', egenskaper: JSON.stringify({ ursprungligRubrik: heading }) });
    const rows = [row('a1', 'Bostäder, befintliga'), row('a3', 'Skogsbygd')]; const seen = [];
    const finish = D.require('ui/bearbeta/plan-op-finish').create({ ui: {}, store: { get: () => ({ datasets: [] }) } }, { id: () => 'x', notes: () => ({ found: [], steps: {} }), rows: () => rows, info: () => ({}), reload: async () => {}, changed() {}, draw() {}, mark() {}, look: (list) => seen.push(list.map((r) => r.objektid).join()), guard: (fn) => fn, saving: () => false, tell() {} });
    finish.state.sections = text.divide(PAPER).map((x, i) => Object.assign({ avsnitt: 's' + i, dokument: 'op.pdf', typ: '', ids: [] }, x));
    const drawn = () => { const el = document.createElement('div'); el.append(...finish.parts('links').filter(Boolean)); return el; }; const place = () => drawn().querySelector('[data-opdigi-place]').textContent; const press = (id) => /** @type {any} */ (drawn().querySelector(`[data-opdigi-${id}]`)).click();
    assert.equal(place(), t('planfind.one', { n: 1, all: 3 })); press('next'); assert.equal(place(), t('planfind.one', { n: 2, all: 3 })); press('next'); assert.equal(place(), t('planfind.one', { n: 3, all: 3 })); press('next'); assert.equal(place(), t('planfind.one', { n: 1, all: 3 }), 'round');
    press('prev'); assert.equal(place(), t('planfind.one', { n: 3, all: 3 })); assert.deepEqual(seen, ['a3', 'a1', 'a1', 'a1'], 'the map follows');
    for (const [id, key] of [['prev', 'planfind.prev'], ['next', 'planfind.next']]) { const b = drawn().querySelector(`[data-opdigi-${id}]`); assert.deepEqual([b.getAttribute('label'), b.getAttribute('title') || b.getAttribute('data-tip')], [t(key), t(key)]); }
    return 'ok';
  });

  test('op text: sections and links go into the plan one step at a time, each undone at once, and the page stays in the notes', async (assert) => {
    const datasets = D.require('data/datasets'); const edit = D.require('data/plan-edit'); const work = D.require('data/plan-work'); const made = [];
    try {
      await D.ensure(['recipes']); const plan = await D.require('data/plan-new').create({ name: 'ÖP 1992', kommunkod: '1880', boundary: false }); made.push(plan.id); const id = plan.id;
      const shape = { type: 'Polygon', coordinates: [[[15.1, 59.2], [15.2, 59.2], [15.2, 59.3], [15.1, 59.2]]] };
      const area = await edit.addArea(id, { tema: 'markochvattenanvandning', innehallstyp: 'Skogsbruk', precisering: 'Skogsbygd', geometry: shape }); const list = text.divide(PAPER);
      assert.equal(await text.take(id, 'op.pdf', list, 'Beskrivning'), 3); assert.equal(await text.take(id, 'op.pdf', list, ''), 0, 'not twice');
      const sections = await text.sectionsOf(id); assert.deepEqual(sections.map((x) => [x.rubrik, x.typ, x.dokument]), list.map((x) => [x.rubrik, 'Beskrivning', 'op.pdf']));
      const cols = (await datasets.columns(id)).map((c) => c.name); const rowsOf = async () => (await datasets.allRows(id)).map((r) => /** @type {any} */ (Object.fromEntries(cols.map((c, i) => [c, r[i]])))); const rows = await rowsOf();
      const [p] = text.proposals(sections, rows, await work.read(id)); assert.deepEqual([p.why, p.ids, p.page], ['heading', [area], 4]); await text.approve(id, p);
      assert.deepEqual(text.proposals(await text.sectionsOf(id), rows, await work.read(id)), []); await edit.undo(id); assert.equal(text.proposals(await text.sectionsOf(id), rows, await work.read(id)).length, 1);
      await text.leave(id, p.id, true); assert.equal(text.proposals(sections, rows, await work.read(id))[0].out, true); await text.leave(id, p.id, false); assert.equal(text.proposals(sections, rows, await work.read(id))[0].out, false);
      await edit.undo(id); assert.equal((await text.sectionsOf(id)).length, 0, 'the sections in one step');

      // The review follows the area: one changed afterwards has to be looked at again.
      const notes = () => work.read(id); await review.say(id, rows, 'unsure', 'Gränsen är otydlig'); assert.deepEqual(review.said(await notes(), rows[0]), { state: 'unsure', why: 'Gränsen är otydlig' });
      await review.say(id, rows, 'ok'); let sum = review.summary(await notes(), rows); assert.deepEqual([sum.all, sum.ok, sum.unsure.length, sum.left.length, sum.vague, sum.bare], [1, 1, 0, 0, 1, 0]);
      const facts = JSON.stringify(Object.assign(JSON.parse(rows[0].egenskaper), { lagesosakerhet: 25 })); await edit.editArea(id, area, { innehallstyp: 'Landsbygd', egenskaper: facts }); sum = review.summary(await notes(), await rowsOf()); assert.deepEqual([sum.ok, sum.left.length, sum.vague], [0, 1, 0]);
    } finally { for (const x of made) await datasets.remove(x).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('op review: the description says which maps, how sure they lie, how the areas came and what was left uninterpreted', (assert) => {
    const legend = [{ id: 'a', colour: [1, 2, 3], at: [15, 59], heading: 'Skogsbygd', tema: 'markochvattenanvandning', typ: 'Skogsbruk' }, { id: 'b', colour: [4, 5, 6], at: [15, 59], heading: 'Reservområde', skip: true, open: true }, { id: 'c', colour: [7, 8, 9], at: [15, 59], heading: 'Vatten', skip: true }].map(op.legendRow);
    assert.deepEqual(legend.map((r) => [r.skip, r.open, op.whole(r)]), [[false, false, true], [true, true, true], [true, false, true]]);
    const notes = { scans: [{ raster: 'r1', uncertainty: 12 }], found: [{ key: 'colour|r1|k.png', raster: 'r1', file: 'k.png', legend, areas: [{ id: 'a1', row: 'a', as: ['x1'] }] }] };
    const rows = ['x1', 'x2'].map((objektid) => ({ objektid, tema: 'markochvattenanvandning', innehallstyp: 'Skogsbruk', geometri: '{}', egenskaper: '' })); const said = review.describe(notes, rows, () => 'Karta från 1992');
    for (const x of [t('opdesc.map', { name: 'Karta från 1992', m: '12' }), t('opdesc.colour', { n: 1 }), t('opdesc.hand', { n: 1 }), t('opdesc.open', { names: 'Reservområde' }), t('opdesc.skipped', { names: 'Vatten' })]) assert.ok(said.includes(x), said);
    notes.found[0].uncertainty = 40; assert.equal(op.uncertaintyOf(notes, notes.found[0]), 40);
    return 'ok';
  });
})();
