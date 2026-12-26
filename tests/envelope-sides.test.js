// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/* What stands against the ground and which rooms the envelope encloses, and Germany's energy act by it (P-2772): walls divided at the ground, rooms of two temperatures apart, a dwelling against the reference building. Invented models. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const { t } = D.require('ui/i18n'); const DAY = '2026-12-01';
  const load = async () => { await D.ensure(['analysera']); return { sides: D.require('analysis/envelope-sides'), checks: D.require('analysis/part-checks'), energy: D.require('analysis/energy'), cases: D.require('data/part-cases'), country: D.require('data/country') }; };
  const near = (/** @type {any} */ assert, /** @type {number} */ a, /** @type {number} */ b, /** @type {string} */ say = '') => assert.ok(Math.abs(a - b) < 1e-6, `${say} ${a} ${b}`);
  const e = (/** @type {string} */ part, /** @type {number|null} */ u, area = 10, more = {}) => Object.assign({ id: 1, name: part, part, area, u, areaFrom: 'NetSideArea' }, more); const n = (/** @type {number} */ v, d = 0) => v.toFixed(d);
  async function inGermany(/** @type {() => Promise<any>} */ fn) { const { country } = await load(); const was = country.choice(); const state = country.stateChoice(); try { await country.set('DE'); return await fn(); } finally { await country.set(was || country.DEFAULT); if (state) await country.setState(state).catch(() => {}); } }

  test('envelope-sides: a wall is divided by its upright faces under the ground, and a part goes by its boundaries, its kind or its height', async (assert) => {
    const { sides } = await load(); near(assert, sides.under([0, 0, 2], 4, 1), 3); near(assert, sides.under([0, 2, 2], 4, 1), 1); assert.deepEqual([sides.under([0, 1, 2], 4, 0), sides.under([0, 1, 2], 4, 2), sides.under([1, 1, 1], 4, 1)], [0, 4, 0]);
    // A square two metres high, in one triangle pair, and a lid that is no side; its batch stands ten metres up.
    const batch = { positions: [0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0, 0, 2, 2], index: [0, 1, 2, 0, 2, 3, 3, 2, 4], origin: [0, 10, 0] }; const meshes = { batches: [batch], byElement: new Map([[7, [0, 0, 9]]]) };
    near(assert, sides.shareUnder(meshes, 7, 10.5), 0.25); near(assert, sides.shareUnder(meshes, 7, 13), 1); assert.equal(sides.shareUnder(meshes, 8, 11), null);
    const list = [e('wall', 0.2, 20, { id: 1 }), e('wall', 0.2, 20, { id: 2 }), e('wall', 0.2, 20, { id: 3 }), e('floor', 0.3, 9, { id: 4 }), e('floor', 0.3, 9, { id: 5 }), e('window', 1, 2, { id: 6 })];
    const by = sides.against(list, { level: 0.5, share: (/** @type {number} */ id) => ({ 1: 0.25, 2: 1, 3: 0.01 }[id] ?? null), base: new Set([4]), bottom: () => 2.6 }); assert.deepEqual(by.elements.map((/** @type {any} */ x) => [x.id, x.part, x.area]), [[1, 'wall', 15], [1, 'groundwall', 5], [2, 'groundwall', 20], [3, 'wall', 20], [4, 'groundfloor', 9], [5, 'floor', 9], [6, 'window', 2]]); assert.deepEqual([by.ground, by.divided, by.unsure], [3, 1, 0]);
    const told = sides.against(list, { earth: new Set([1, 2, 5]), air: new Set([2, 3]) }); assert.deepEqual(told.elements.map((/** @type {any} */ x) => x.part + (x.both ? '?' : '')), ['groundwall', 'wall?', 'wall', 'floor', 'groundfloor', 'window']); assert.equal(told.unsure, 1);
    const warm = sides.byWarmth(list, new Map([[1, new Set([90])], [2, new Set([90, 91])], [3, new Set([91])], [4, new Set([92])]]), new Map([[90, 20], [91, 15], [92, 5]]), new Map([[6, 3]])); assert.deepEqual(warm.elements.map((/** @type {any} */ x) => x.zone), ['warm', '', 'mild', 'low', '', 'mild']); assert.deepEqual(warm.zones, { warm: 1, mild: 2, low: 1, unsure: 2 });
    assert.deepEqual([sides.byWarmth(list, new Map(), new Map([[90, 19]]), new Map()).only, sides.byWarmth(list, new Map(), new Map(), new Map()).only, sides.zoneOf(18.9), sides.zoneOf(12), sides.zoneOf(11)], ['warm', '', 'mild', 'mild', 'low']); return 'ok';
  });

  test('envelope-sides: a dwelling is over or within the reference building only where every way to count the ground gives it (GModG §§ 16, 39)', async (assert) => inGermany(async () => {
    const { checks, energy, cases } = await load(); const at = (/** @type {any[]} */ elements, kase = 'dwelling', /** @type {number|null} */ bridges = 0, more = {}) => { const env = Object.assign({ elements, unknown: 0 }, more); const sum = energy.summary(env, 'bfs2026', 'multi', bridges, kase, DAY); return Object.assign(checks.referenceOf(env, sum, /** @type {any} */ (cases.pick(kase, DAY)).reference), { extra: checks.extra(env, sum, cases.pick(kase, DAY), 'DE', null, t, n) }); };
    // 100 m² of wall and 20 of window: (28 + 26) / 120 + 0.05.
    const a = at([e('wall', 0.28, 100), e('window', 1.3, 20)], 'dwelling', 6); near(assert, /** @type {number} */ (a.own), 0.5); near(assert, /** @type {number} */ (a.limit), 0.5); assert.equal(a.state, 'within'); assert.equal(at([e('wall', 0.29, 100), e('window', 1.3, 20)], 'dwelling', 6).state, 'over'); assert.equal(at([e('wall', 0.33, 100), e('window', 1.5, 20)], 'dwellingannex', 7).state, 'within', '1.2 times');
    assert.equal(at([e('wall', 0.2, 100), e('groundwall', 0.6, 10)]).state, 'within', 'the walls make up for the ground however it counts'); assert.equal(at([e('wall', 0.3, 100), e('groundwall', 0.1, 100)], 'dwelling', 10).state, 'judge', 'the ground makes up for the walls only if it counts');
    assert.equal(at([e('wall', 0.4, 100), e('groundfloor', 0.4, 50)], 'dwelling', 9).state, 'over'); assert.equal(at([e('wall', 0.28, 100), e('floor', 0.3, 50)], 'dwelling', 7.5).state, 'judge', 'the floor may lie over open air'); assert.equal(at([e('wall', 0.2, 100), e('rooflight', 2, 1)]).state, 'within'); assert.equal(at([e('wall', 0.2, 100), e('curtainwall', 1, 10)]).state, 'judge', 'annex 1 names no curtain wall');
    assert.deepEqual([at([e('wall', 0.2)], 'dwelling', null).missing, at([e('wall', null)]).missing, at([e('wall', 0.2)], 'dwelling', 0, { unknown: 2 }).state], [['bridges'], ['parts'], 'judge']);
    assert.ok(a.extra.rows.length === 1 && a.extra.rows[0][0] === t('energy.x.ref') && a.extra.rows[0][7] === t('energy.ok') && !/energy\.x|undefined|NaN/.test(a.extra.note), a.extra.note); const bare = at([e('wall', 0.2)], 'dwelling', null).extra; assert.ok(!bare.rows.length && bare.note.includes(t('energy.x.whole.lacks.bridges')), bare.note);
    // Annex 3: the ground by half for certain, annex 7: a limit of its own.
    const mean = (/** @type {any[]} */ elements) => checks.meansOf({ elements, unknown: 0 }, { opaque: 0.28 })[0]; const m = mean([e('wall', 0.3), e('groundwall', 0.4)]); near(assert, /** @type {number} */ (m.value), 0.25); assert.equal(m.state, 'within'); assert.equal(mean([e('wall', 0.3), e('wall', 0.4, 10, { both: true })]).state, 'judge');
    const env = { elements: [e('wall', 0.2), e('groundwall', 0.3), e('groundfloor', 0.31)], unknown: 0 }; const parts = (/** @type {string} */ k) => energy.summary(env, 'bfs2026', 'multi', 0, k, DAY).parts.map((/** @type {any} */ p) => [p.part, p.alterOk]); assert.deepEqual(parts('altered'), [['wall', true], ['groundwall', true], ['groundfloor', false]]); assert.deepEqual(parts('alteredmild'), [['wall', true], ['groundwall', null], ['groundfloor', null]]);
    return 'ok';
  }));

  test('envelope-sides: a house with a sunken storey and an upper one of 15 °C is divided at the ground and tried by room', async (assert) => inGermany(async () => {
    const { checks, energy } = await load(); const datasets = D.require('data/datasets'); const { text, ids } = D.require('tests/house-fixture').house({ windows: true, envelope: true }); const more = []; let next = 90000; const add = (/** @type {string} */ s) => { more.push(`#${next}=${s};`); return next++; }; const guid = () => ('0Side' + String(next).padStart(17, '0')).slice(0, 22);
    for (const [s, c] of [[1, 20], [2, 15]]) {
      const set = add(`IFCPROPERTYSET('${guid()}',$,'Pset_SpaceThermalRequirements',$,(#${add(`IFCPROPERTYSINGLEVALUE('SpaceTemperatureMin',$,IFCTHERMODYNAMICTEMPERATUREMEASURE(${c}.),$)`)}))`); add(`IFCRELDEFINESBYPROPERTIES('${guid()}',$,$,$,(#${ids['Hall ' + s]},#${ids['Rum ' + s]}),#${set})`);
      for (const [room, walls] of [['Hall', ['S', 'N', 'V']], ['Rum', ['S', 'N', 'O']]]) for (const w of /** @type {string[]} */ (walls)) add(`IFCRELSPACEBOUNDARY('${guid()}',$,$,$,#${ids[`${room} ${s}`]},#${ids[`Vagg ${w}${s}`]},$,.PHYSICAL.,.EXTERNAL.)`);
    }
    add(`IFCRELSPACEBOUNDARY('${guid()}',$,$,$,#${ids['Hall 1']},#${ids.Platta},$,.PHYSICAL.,.EXTERNAL_EARTH.)`); add(`IFCRELSPACEBOUNDARY('${guid()}',$,$,$,#${ids['Rum 2']},#${ids.Tak},$,.PHYSICAL.,.EXTERNAL.)`);
    const at = text.lastIndexOf('ENDSEC;'); const ds = await D.require('io/import').run(new File([text.slice(0, at) + more.join('\n') + '\n' + text.slice(at)], 'hus.ifc'), { format: 'model' }, null, 'Hus');
    try {
      const { cases } = await load(); const kase = cases.pick('premises', DAY); const whole = await energy.envelopeOf(ds.id); const none = await checks.split(ds.id, whole, kase, null); assert.deepEqual([none.sides.ground, none.sides.divided], [1, 0], 'without a height only the slab'); assert.deepEqual([none.zones.warm, none.zones.mild, none.zones.low], [5, 5, 0]);
      const env = await checks.split(ds.id, whole, kase, 1.4); assert.deepEqual([env.sides.ground, env.sides.divided, env.sides.level], [5, 4, 1.4]); const area = (/** @type {string} */ part, /** @type {string} */ name) => env.elements.filter((/** @type {any} */ x) => x.part === part && x.name === name).reduce((/** @type {number} */ s, /** @type {any} */ x) => s + x.area, 0);
      assert.ok(Math.abs(area('wall', 'Vagg S1') - 11.76) < 0.02 && Math.abs(area('groundwall', 'Vagg S1') - 11.76) < 0.02 && Math.abs(area('wall', 'Vagg S2') - 23.52) < 0.03, JSON.stringify(env.elements.map((/** @type {any} */ x) => [x.name, x.part, x.area]))); const total = (/** @type {any} */ v) => v.elements.reduce((/** @type {number} */ s, /** @type {any} */ x) => s + x.area, 0); near(assert, total(env), total(whole), 'no area lost');
      const said = checks.extra(env, energy.summary(env, 'bfs2026', 'multi', 0, 'premises', DAY), kase, 'DE', null, t, n); assert.ok([t('energy.x.zone.warm'), t('energy.x.zone.mild'), t('energy.x.ground.divided', { n: '5', divided: '4', level: '1.40' })].every((x) => said.note.includes(x)), said.note); assert.deepEqual(said.rows.map((r) => r[6]).filter((x) => x === 0.28 || x === 0.5), [0.28, 0.5]); assert.ok(!/energy\.x|undefined|NaN/.test(said.note), said.note);
      // The panel asks for the height, also one under zero, and keeps it.
      const panel = D.require('ui/analysis/energy-panel').create({ refresh() {}, redraw() {} }); await D.require('data/rule-dates').setDay(ds.id, DAY); const el = document.createElement('div'); el.append(...await panel.bridgeFields(ds)); const field = /** @type {any} */ (el.querySelector('[data-energy-groundlevel]')); assert.ok(field && (field.label || field.getAttribute('label')) === t('energy.x.ground')); field.value = '-0,3'; field.dispatchEvent(new Event('change')); assert.equal(field.error || '', ''); assert.equal((await panel.values(ds)).groundLevel, '-0,3');
    } finally { await datasets.remove(ds.id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }), 60000);
})();
