// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the German package (P-2732, B-388): the building act is the state's, so a state is chosen beside the country; Hesse's rules
 * are tried where Hesse is chosen and nowhere else; without a state, or with one whose act is not in the app, nothing is tried and
 * nothing is green; the standards the act leaves to are named and not tried; the edition and the day it was read are shown; the heights
 * are never offered as a compound system of the older DHHN92. Nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const country = D.require('data/country'); const choice = D.require('data/ruleset-choice');
  /** @param {() => Promise<any>} fn */
  async function keeping(fn) {
    const was = [country.choice(), country.stateChoice(), choice.all()];
    try { return await fn(); } finally {
      await country.set('DE'); await country.setState(null); if (was[1]) await country.setState(was[1]); await country.set(was[0]); await choice.restore(was[2]);
    }
  }
  const read = { stays: [{ guid: 'R', label: '', height: 2.3, floor: 12 }, { guid: 'K', label: '', height: 2, floor: 12 }], doors: [{ guid: 'D', label: '', width: 0.95, height: 2.1 }], buildings: [{ guid: 'B', label: '', rise: 14, storeys: 6, lifts: 0 }, { guid: 'C', label: '', rise: 9, storeys: 4, lifts: 0 }], lifts: [{ guid: 'L', label: '', short_side: 1.1, long_side: 1.4 }],
    stairs: [{ guid: 'S', label: '', headroom: 2, riser_height: 0.2, handrails: 1 }], drops: [{ guid: 'F', label: '', open: 2, fall: 0.8 }], openings: [{ guid: 'O', label: '', sill: 0.85, fall: 13 }], guards: [{ guid: 'G', label: '', height: 1, fall: 13, opening: 0.11, gap: 0.07 }], windows: [{ guid: 'W', label: '', width: 1.1, height: 1, sill: 1.3, exit: 1, rise: 9 }] };
  const statuses = (/** @type {any[]} */ got) => Object.fromEntries(got.map((r) => [r.rule.id, r.status]));

  test('germany: a state is chosen beside the country, and its act is tried only there', async (assert) => keeping(async () => {
    await D.ensure(['kontrollera']); const lib = D.require('data/rule-library');
    await country.set('DE'); await country.setState(null);
    assert.equal(country.states().length, 16); assert.equal(country.states()[0].code, 'HE', 'the mapped state first');
    for (const [code, why] of /** @type {Array<[string|null, string]>} */ ([[null, 'choose'], ['BY', 'unmapped']])) {
      await country.setState(code); assert.equal(country.lacking(), why);
      const got = lib.evaluate(read); assert.ok(got.length && got.every((r) => r.rule.bare && ['measured', 'none', 'unknown'].includes(r.status)), 'only measured, never met: ' + why);
      for (const s of ['access', 'safety', 'fire', 'daylight']) assert.equal(choice.current(s).set, null, s);
      assert.ok(choice.basis(choice.figures('fire'), 'fire', t).includes(code ? 'Bayern' : t('country.state.nochoice')), 'the result says whose act is missing');
    }
    await country.setState('HE'); assert.equal(country.lacking(), '');
    const rules = lib.inEffect(); assert.ok(rules.length === 15 && rules.every((r) => !r.bare && r.id.startsWith('de-he-')), 'Hesse\'s own rules');
    for (const r of rules) {
      const words = lib.titleOf(r) + lib.helpOf(r); assert.ok(!/rulelib\.|undefined|NaN/.test(words) && lib.reference(r).startsWith('HBO §') && r.quote.length > 10 && r.written === '2026-12-25', r.id + ': ' + words);
      assert.ok(r.judge === undefined || (r.min === undefined ? r.judge <= r.max : r.judge >= r.min), r.id);
    }
    assert.deepEqual(statuses(lib.evaluate(read)), { 'de-he-room-height': 'warn', 'de-he-door-width': 'warn', 'de-he-lifts': 'warn', 'de-he-lift-size': 'warn', 'de-he-stair-handrails': 'ok', 'de-he-floor-edge': 'none', 'de-he-window-sill': 'ok', 'de-he-window-sill-12': 'warn', 'de-he-guard-height': 'ok', 'de-he-guard-height-12': 'warn',
      'de-he-guard-openings': 'ok', 'de-he-guard-gap': 'warn', 'de-he-escape-window': 'warn', 'de-he-escape-sill': 'warn', 'de-he-escape-rise': 'warn' });
    assert.equal(lib.evaluate(read).find((r) => r.rule.id === 'de-he-lifts').items.length, 1, 'only the building above 13 m');
    // Another country's choice of state does nothing, and a state's set is not for another state.
    const id = choice.current('fire').set.id; await choice.choose('fire', id); await country.setState('BY'); assert.equal(choice.current('fire').set, null, 'Hesse\'s set is not used in Bavaria');
    let refused = null; try { await choice.choose('fire', id); } catch (err) { refused = err; } assert.ok(refused, 'nor chosen there');
    await country.set('SE'); assert.ok(country.states().length === 0 && country.state() === null && country.lacking() === '' && country.nameOf(t) === t('country.SE'));
    refused = null; try { await country.setState('HE'); } catch (err) { refused = err; } assert.ok(refused, 'Sweden has no states');
    return 'ok';
  }));

  test('germany: the way out, the windows\' share of the floor, and what the result says it rests on', async (assert) => keeping(async () => {
    await D.ensure(['analysera']); const a = D.require('analysis/building-analysis');
    await country.set('DE'); await country.setState('HE');
    assert.deepEqual([a.occupancies(), a.escapeLimit('DE35', false), a.sprinklers()], [['DE35'], 35, false]);
    assert.ok(D.require('ui/i18n').has('banalys.occupancy.DE35'));
    const way = choice.figures('fire').values.way; assert.deepEqual([34, 40, 50].map((d) => a.wayVerdict({ distance: d, level: 0 }, 35, 'DE35', way, 1)), ['within', 'judge', 'over'], 'over only where the straight way is too long as well');
    const f = choice.figures('daylight'); assert.ok(f.values.glass === 0.125 && choice.basis(f, 'daylight', t).includes('HBO § 50') && choice.basis(f, 'daylight', t).includes('Hessen'), choice.basis(f, 'daylight', t));
    const kept = choice.stamp(['access', 'fire']); assert.equal(kept.state, 'HE'); assert.ok(choice.lineOf(kept, t).includes(t('country.DE') + ', Hessen'), choice.lineOf(kept, t));
    await country.setState('BY'); assert.deepEqual(choice.changed(kept), ['access', 'fire'], 'the result was made by other rules');
    const ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house({ windows: true }).text], 'hus.ifc'), { format: 'model' }, null, 'Hus');
    try {
      await country.setState('HE'); const got = await a.run(ds.id, 'daylight', Object.assign({}, a.DEFAULTS)); got.named = true; for (const r of got.rooms) r.stay = true; const stay = got.rooms.filter((/** @type {any} */ r) => r.stay && r.floor > 0);
      const low = stay.filter((/** @type {any} */ r) => r.glass < 0.125 * r.floor - 1e-6).length; const D_ = D.require('ui/i18n').formatNumber;
      assert.ok(got.pane === 0.125 && got.opening && a.noteOf(got, t, D_).includes(t('banalys.daylight.pane.opening', { low: String(low), n: String(stay.length), share: D_(12.5) })), a.noteOf(got, t, D_));
    } finally { await D.require('data/datasets').remove(ds.id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }), 60000);

  test('germany: the cards say the state, the edition, the day it was read and the standards that are not tried; DHHN92 is never offered for DHHN2016', async (assert) => keeping(async () => {
    const cards = D.require('ui/settings/country'); await country.set('DE'); await country.setState(null);
    let drawn = 0; const card = () => cards.countryCard({}, () => { drawn += 1; }); let el = card();
    const pick = /** @type {any} */ (el.querySelector('[data-country-state]')); assert.ok(pick && el.querySelector('[data-country-lacking="choose"]'), 'a state to choose, and what it means that none is');
    await cards.chooseState({}, 'HE', () => { drawn += 1; }); assert.equal(drawn, 1); el = card();
    assert.ok(!el.querySelector('[data-country-lacking]') && Array.from(el.querySelectorAll('[data-country-laws] a')).some((x) => /HBO/.test(String(x.textContent))) && el.querySelectorAll('[data-country-laws] a').length === 6, 'the act of the state and the federation\'s five');
    await cards.chooseState({}, 'NW'); assert.ok(card().querySelector('[data-country-lacking="unmapped"]').textContent.includes('Nordrhein-Westfalen'));
    await country.setState('HE'); const set = choice.current('safety').set; assert.ok(set.name.includes('2025') && set.read === '2026-12-25' && set.acts[0].amended === 'GVBl. 2025 Nr. 66' && set.standards.join() === 'DIN 18065:2020-08');
    const rules = D.require('ui/settings/rulesets').rulesetsCard({}); document.body.appendChild(rules);
    try { const text = JSON.stringify(Array.from(rules.querySelectorAll('dm-kv')).map((x) => /** @type {any} */ (x).items || [])); assert.ok(text.includes(t('rulesets.standards.text', { names: 'DIN 18065:2020-08' })) && text.includes(t('country.DE') + ', Hessen') && text.includes(t('rulesets.coming.baupaket2')), text.slice(0, 900)); } finally { rules.remove(); }
    assert.deepEqual(country.profile().crs, { plan: [25832, 25833], compound: [] }); assert.ok(!JSON.stringify(country.PACKAGES).match(/555[56]/));
    // Darmstadt's part of the world in UTM 32, and Berlin's in UTM 33.
    const at = D.require('data/georef').systemsAt; assert.ok(at(475000, 5524000).some((/** @type {any} */ x) => x.value === '25832') && at(391000, 5820000).some((/** @type {any} */ x) => x.value === '25833'));
    // The backup carries the state.
    const { files } = await D.require('data/workspace').collect({ kind: 'workspace-backup' }); const manifest = Object.values(files).map((x) => { try { return typeof x === 'string' ? JSON.parse(x) : null; } catch (_e) { return null; } }).find((x) => x && x.app === 'Dataspatium' && x.package); assert.ok(manifest.package === 'DE' && manifest.state === 'HE', 'the state in the backup');
    return 'ok';
  }));
})();
