// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The stages of a plan (P-380): the stage from a status' words or the dates, the same plan's other files in the workspace, what
 * differs between two stages, and the section Planens skeden in the plan's inspector.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const stages = D.require('data/plan-stages');
  const sq = (x, y, w, hgt) => ({ type: 'Polygon', coordinates: [[[x, y], [x + w, y], [x + w, y + hgt], [x, y + hgt], [x, y]]] });
  // In WGS 84 near Örebro; 0.001 degrees are about 57 m by 111 m.
  const cell = (i, w = 1) => JSON.stringify(sq(15.2 + i * 0.001, 59.27, w * 0.001, 0.001));
  const row = (objekttyp, beteckning, formulering, geometri, more) => Object.assign({ objektid: Math.random().toString(36), objekttyp, beteckning, formulering, katalogreferens: '', geometri }, more);

  test('plan stages: the stage by the status, which denies legal force too, else by the dates', (assert) => {
    const of = (status, more) => stages.stageOf(Object.assign({ status }, more));
    assert.equal(of('Samråd'), 'samrad'); assert.equal(of('granskning'), 'granskning'); assert.equal(of('Utställning'), 'granskning');
    assert.equal(of('Antagen'), 'antagen'); assert.equal(of('laga kraft'), 'lagakraft'); assert.equal(of('Gällande'), 'lagakraft');
    assert.equal(of('Antagen, ej vunnit laga kraft'), 'antagen'); assert.equal(of('Antagen men inte laga kraft'), 'antagen'); assert.equal(of('Överklagad'), 'antagen');
    assert.equal(of('Upphävd'), 'upphavd'); assert.equal(of('Planförslag'), 'arbete'); assert.equal(of('pågående'), 'arbete');
    assert.equal(of('', { datumLagakraft: '2024-01-15' }), 'lagakraft'); assert.equal(of('', { datumPaborjat: '2022-03-01' }), 'arbete'); assert.equal(of('okänt'), '');
    // One that is denied is not reached, whatever stands between the words.
    assert.deepEqual(['Ej antagen', 'ännu inte antagen', 'har inte fått laga kraft', 'inte ännu vunnit laga kraft', 'ej gällande', 'inte upphävd', 'väntar på laga kraft', 'Samråd, ej antagen'].map((x) => of(x)), ['', '', '', '', '', '', '', 'samrad']);
    assert.deepEqual([of('Antagen ej laga kraft'), of('Antagen (inte överklagad)'), of('Planen vann laga kraft 2024'), of('ej antagen', { datumPaborjat: '2024-01-01' })], ['antagen', 'antagen', 'lagakraft', 'arbete']);
    assert.deepEqual(['antagen', 'Antagen av KF', 'laga kraft', 'Laga kraft 2024-01-15', 'vedtaget', 'í gildi', 'voimassa', 'in Kraft', 'wirksam', 'Rechtskräftig', '13'].filter((x) => !stages.adopted(x)), [], 'adopted or in force');
    assert.deepEqual(['ej antagen', 'ännu inte antagen', 'ej laga kraft', 'har inte vunnit laga kraft', 'inför laga kraft', 'ekki í gildi', 'ei voimassa', 'nicht in Kraft', 'noch nicht wirksam', 'unwirksam', 'samråd', '', '2013'].filter((x) => stages.adopted(x)), [], 'neither');
    const f = { status: 'laga kraft', datumPaborjat: '2022-03-01', datumAntagande: '2023-12-01', datumLagakraft: '2024-01-15T00:00:00' };
    assert.deepEqual(stages.STAGES.map((s) => stages.dayOf(f, s)), ['2022-03-01', '', '', '2023-12-01', '2024-01-15']);
    return 'ok';
  });

  test('plan stages: the same plan is known by identity, designation or name, never across municipalities', (assert) => {
    const a = { slag: 'detaljplan', objektid: '{ABC}', beteckning: 'DP 1', namn: 'Kvarteret', kommunkod: '1880' };
    assert.ok(stages.samePlan(a, { slag: 'detaljplan', objektid: 'abc' }), 'the identity');
    assert.ok(stages.samePlan(a, { slag: 'detaljplan', objektid: 'x', beteckning: 'dp 1', kommunkod: '1880' }), 'the designation');
    assert.ok(!stages.samePlan(a, { slag: 'detaljplan', beteckning: 'DP 1', kommunkod: '0880' }), 'another municipality');
    assert.ok(!stages.samePlan(a, { slag: 'detaljplan', beteckning: 'DP 2', namn: 'Kvarteret', kommunkod: '1880' }), 'another designation, though the name is the same');
    assert.ok(stages.samePlan(a, { slag: 'detaljplan', namn: 'kvarteret', kommunkod: '1880' }), 'the name when one has no designation');
    assert.ok(!stages.samePlan(a, Object.assign({}, a, { slag: 'oversiktsplan' })), 'another sort of plan');
    assert.ok(!stages.samePlan({ slag: 'detaljplan' }, { slag: 'detaljplan' }), 'two plans that say nothing');
    const ds = { id: '1', plan: a };
    const list = [ds, { id: '2', kind: 'plan', name: 'Antagen', plan: Object.assign({}, a, { status: 'antagen' }) }, { id: '3', kind: 'plan', name: 'Samråd', plan: Object.assign({}, a, { status: 'samråd' }) },
      { id: '4', kind: 'plan', name: 'Norge', plan: Object.assign({}, a, { land: 'NO' }) }, { id: '5', kind: 'plan', trashed: true, plan: a }, { id: '6', kind: 'table' }];
    assert.deepEqual(stages.versionsOf(ds, list).map((v) => v.id), ['3', '2'], 'from the earliest stage');
    return 'ok';
  });

  const early = [row('planomrade', 'DP 1', 'Kvarteret, samråd', cell(0, 3)), row('anvandning', 'B', 'Bostäder', cell(0)), row('anvandning', 'P', 'Parkering', cell(1)),
    row('egenskap', 'h1', 'Högsta nockhöjd är 12 meter', cell(0)), row('egenskap', 'e1', 'Största byggnadsarea är 200 m²', cell(0)), row('egenskap', 'e2', 'Endast garage', cell(1))];
  const late = [row('planomrade', 'DP 1', 'Kvarteret', cell(0, 3)), row('anvandning', 'B', 'Bostäder', cell(0, 2)),
    row('egenskap', 'h1', 'Högsta nockhöjd är 10 meter', cell(0)), row('egenskap', 'e1', 'Största byggnadsarea är 200 m²', cell(0)), row('egenskap', 'n1', 'Träd ska bevaras', cell(1))];

  test('plan stages: what differs is told by provision, whatever ids the later file gives', (assert) => {
    const r = stages.compare(early, late);
    assert.deepEqual(r.changed.map((c) => c.from.text + ' > ' + c.to.text), ['h1 Högsta nockhöjd är 12 meter > h1 Högsta nockhöjd är 10 meter']);
    assert.deepEqual(r.added.map((x) => x.text), ['n1 Träd ska bevaras']);
    assert.deepEqual(r.removed.map((x) => x.text), ['P Parkering', 'e2 Endast garage']);
    assert.deepEqual(r.moved.map((c) => c.from.text), ['B Bostäder']);
    assert.ok(Math.abs(r.moved[0].to.area / r.moved[0].from.area - 2) < 0.001, 'twice the area');
    assert.equal(r.same, 2, 'the plan area and the building area');
    const self = stages.compare(late, late);
    assert.deepEqual([self.added.length, self.removed.length, self.changed.length, self.moved.length, self.same], [0, 0, 0, 0, 5]);
    // Two of a sort may have changed places: told as removed and new, never guessed.
    const two = stages.compare([row('egenskap', 'h1', 'Nockhöjd 8', cell(0)), row('egenskap', 'h1', 'Nockhöjd 9', cell(1))], [row('egenskap', 'h1', 'Nockhöjd 10', cell(0)), row('egenskap', 'h1', 'Nockhöjd 11', cell(1))]);
    assert.deepEqual([two.changed.length, two.removed.length, two.added.length], [0, 2, 2]);
    const op = (precisering) => ({ tema: 'markochvattenanvandning', innehallstyp: 'Bostäder', namn: 'Norra', precisering, geometri: cell(0) });
    assert.equal(stages.compare([op('200 bostäder')], [op('300 bostäder')], 'oversiktsplan').changed.length, 1, 'a comprehensive plan by its areas');
    return 'ok';
  });

  test('plan stages: the section shows the stage, the other file at its stage, and the difference from the earlier to the later', async (assert) => {
    const datasets = D.require('data/datasets'); const plan = D.require('data/plan');
    const add = async (name, rows, facts) => {
      const d = await datasets.create({ name, kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(rows.map((r, i) => Object.assign({}, r, { ordning: i })), plan.DP_COLUMNS) });
      const handle = await datasets.ensureOpen(d.id);
      handle.meta.plan = Object.assign({ slag: 'detaljplan', beteckning: 'DP 1', namn: 'Kvarteret', kommunkod: '1880' }, facts);
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['plan', JSON.stringify(handle.meta.plan)]);
      await datasets.save(d.id); await datasets.flushSaves(); return d;
    };
    const ids = []; const i18n = D.require('ui/i18n'); const spoken = i18n.language();
    try {
      const a = await add('Samrådet', early, { status: 'samråd' }); ids.push(a.id);
      const b = await add('Planen', late, { status: 'laga kraft', datumLagakraft: '2024-01-15' }); ids.push(b.id);
      const list = (await datasets.list('all')).filter((d) => ids.includes(d.id));
      const chosen = []; let el = document.createElement('div');
      const ctx = { store: { get: () => ({ datasets: list }), set: (x) => chosen.push(x.selectedId) }, ui: { toast: { show: (m) => { throw new Error(m); } } } };
      const view = D.require('ui/bearbeta/plan-stages-view'); const ds = list.find((d) => d.id === b.id);
      let drawn = () => {};
      const draw = () => { el.replaceChildren(D.require('ui/bearbeta/inspector-sections').fold({ view: 'plan', id: 'stages', heading: D.t('planstages.title') }, view.parts(ctx, ds, ds.plan, () => { draw(); drawn(); }))); };
      draw(); document.body.appendChild(el);
      assert.equal(el.querySelector('[aria-current="step"]').getAttribute('data-plan-stage'), 'lagakraft');
      assert.ok(el.querySelector('[aria-current="step"]').textContent.includes('2024-01-15'));
      assert.ok(el.querySelector(`[data-plan-stage="samrad"] [data-plan-stage-version="${a.id}"]`) && !el.querySelector('[data-plan-stage-none]'), 'the consultation file at its stage');
      const press = (hook) => { const x = el.querySelector(hook); /** @type {HTMLElement} */ (x.querySelector('button') || x).click(); };
      press('[data-plan-stage-open]');
      assert.deepEqual(chosen, [a.id], 'opened');
      const done = new Promise((resolve) => { drawn = () => resolve(null); });
      press('[data-plan-stage-compare]'); await done;
      const res = el.querySelector('[data-plan-stage-result]');
      assert.equal(res.getAttribute('data-plan-stage-result'), 'changed:1 added:1 removed:2 moved:1');
      assert.ok(res.textContent.includes(D.t('planstages.result', { from: 'Samrådet', to: 'Planen' })), 'from the earlier to the later: ' + res.textContent);
      assert.equal(view.parts(ctx, ds, Object.assign({}, ds.plan, { land: 'NO' }), draw), null, 'a Swedish plan only');
      // Only what changed is told, one is one in each language, and the heading stands as far from what is above it as every other in the section.
      const shown = () => Array.from(el.querySelectorAll('[data-plan-stage-result] li, [data-plan-stage-result] > p'), (x) => x.textContent);
      const lines = async (/** @type {string} */ code) => { await i18n.loadLanguage(code); i18n.setLanguage(code); draw(); return shown(); };
      const gap = () => { const now = el.querySelector('[data-plan-stage-result]'); const space = (/** @type {Element} */ x) => Math.round(x.getBoundingClientRect().top - /** @type {Element} */ (x.previousElementSibling).getBoundingClientRect().bottom); return [space(now)].concat(Array.from(now.children).slice(1).map(space)); };
      const areas = async (/** @type {string} */ code, /** @type {RegExp[]} */ want) => { const got = await lines(code); assert.ok(got.length === 6 && want.every((w) => got.some((x) => w.test(x))) && !got.some((x) => /\{|planstages/.test(x)), code + ': ' + got.join(' / ')); const apart = gap(); assert.ok(apart.every((x) => x === apart[0]) && apart[0] >= 8, 'the headings: ' + apart.join()); };
      await areas('en', [/^P Parkering: 1 area, [\d,]+ m²$/, /^B Bostäder: [\d,]+ m² became [\d,]+ m²$/, /^2 provisions are the same\.$/]);
      await areas('de', [/^P Parkering: 1 Fläche, [\d.]+ m²$/, /^B Bostäder: [\d.]+ m² wurden zu [\d.]+ m²$/, /^2 Festsetzungen sind gleich\.$/]);
      // The section in German.
      await areas('sv', [/^P Parkering: 1 yta, [\d\s]+ m²$/, /^B Bostäder: [\d\s]+ m² blev [\d\s]+ m²$/, /^2 bestämmelser är lika\.$/]);
      // The section in Swedish.
      const say = (/** @type {string} */ key, /** @type {any} */ p) => ['sv', 'en', 'de'].map((code) => i18n.tIn(code, 'planstages.' + key, p));
      assert.deepEqual(say('line.count', { text: 'P', n: '1', m: '2' }), ['P: 1 yta blev 2', 'P: 1 area became 2', 'P: 1 Fläche wurde zu 2']); assert.deepEqual(say('line.count', { text: 'P', n: '3', m: '1' }), ['P: 3 ytor blev 1', 'P: 3 areas became 1', 'P: 3 Flächen wurden zu 1']);
      assert.deepEqual(say('result.same', { n: 1 }), ['Inget skiljer. En bestämmelse är lika.', 'Nothing differs. One provision is the same.', 'Nichts weicht ab. Eine Festsetzung ist gleich.']);
      el.remove();
    } finally { i18n.setLanguage(spoken); for (const id of ids) await datasets.remove(id); }
    return 'ok';
  }, 30000);
})();
