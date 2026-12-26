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
  const country = D.require('data/country'); const choice = D.require('data/ruleset-choice'); const rulesets = D.require('data/rulesets');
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
    for (const [code, why] of /** @type {Array<[string|null, string]>} */ ([[null, 'choose'], ['SH', 'unmapped']])) {
      await country.setState(code); assert.equal(country.lacking(), why);
      const got = lib.evaluate(read); assert.ok(got.length && got.every((r) => r.rule.bare && ['measured', 'none', 'unknown'].includes(r.status)), 'only measured, never met: ' + why);
      for (const s of ['access', 'safety', 'fire', 'daylight']) assert.equal(choice.current(s).set, null, s);
      assert.ok(choice.basis(choice.figures('fire'), 'fire', t).includes(code ? 'Schleswig-Holstein' : t('country.state.nochoice')), 'the result says whose act is missing');
    }
    await country.setState('HE'); assert.equal(country.lacking(), '');
    const rules = lib.inEffect(); assert.ok(rules.length === 17 && rules.every((r) => !r.bare && r.id.startsWith('de-he-')), 'Hesse\'s own rules');
    for (const r of rules) {
      const words = lib.titleOf(r) + lib.helpOf(r); assert.ok(!/rulelib\.|undefined|NaN/.test(words) && lib.reference(r).startsWith('HBO §') && r.quote === '' && lib.unquoted(r).includes('GVBl. 2025 Nr. 66') && r.written === '2026-12-25', r.id + ': ' + words);
      assert.ok(r.judge === undefined || (r.min === undefined ? r.judge <= r.max : r.judge >= r.min), r.id);
    }
    assert.deepEqual(statuses(lib.evaluate(read)), { 'de-he-room-height': 'warn', 'de-he-door-width': 'warn', 'de-he-lifts': 'warn', 'de-he-lift-size': 'warn', 'de-he-lift-door': 'none', 'de-he-home-reach': 'none', 'de-he-stair-handrails': 'ok', 'de-he-floor-edge': 'none', 'de-he-window-sill': 'ok', 'de-he-window-sill-12': 'warn', 'de-he-guard-height': 'ok', 'de-he-guard-height-12': 'warn',
      'de-he-guard-openings': 'ok', 'de-he-guard-gap': 'warn', 'de-he-escape-window': 'warn', 'de-he-escape-sill': 'warn', 'de-he-escape-rise': 'warn' });
    // Lift doors by their own measure, and the dwellings that a fifth of them lacks; two dwellings are asked for nothing (P-2771).
    const more = lib.evaluate({ doors: [[0.8, 1], [0.95, 1], [1.05, 1], [0.6, 0], [null, 1]].map(([width, lift], i) => ({ guid: 'D' + i, label: 'D' + i, width, lift })), dwellings: [[12, 2], [5, 0], [2, 1], [6, null]].map(([homes, lacking], i) => ({ guid: 'H' + i, label: 'H' + i, homes, lacking })) });
    const items = (/** @type {string} */ id) => more.find((r) => r.rule.id === id).items.map((x) => [x.guid, x.status]).sort(); assert.deepEqual([items('de-he-lift-door'), items('de-he-home-reach')], [[['D0', 'warn'], ['D1', 'warn'], ['D2', 'ok'], ['D4', 'unknown']], [['H0', 'warn'], ['H1', 'ok'], ['H3', 'unknown']]]);
    // A case from before the amendment follows the older wording, whose figures here are the same; the register keeps them apart.
    for (const s of ['permit', 'access', 'safety', 'fire', 'daylight']) assert.deepEqual(['2018-07-06', '2025-10-13', '2025-10-14'].map((day) => (choice.current(s, day).set || { key: '' }).key), ['', 'hbo2018', 'hbo2025'], s);
    const older = lib.inEffect().map((r) => r.id); await choice.choose('access', 'de-he-access-hbo2018'); assert.deepEqual(lib.inEffect().map((r) => r.id), older); await choice.choose('access', null);
    assert.equal(lib.evaluate(read).find((r) => r.rule.id === 'de-he-lifts').items.length, 1, 'only the building above 13 m');
    // Another country's choice of state does nothing, and a state's set is not for another state.
    const id = choice.current('fire').set.id; await choice.choose('fire', id); await country.setState('SH'); assert.equal(choice.current('fire').set, null, 'Hesse\'s set is not used in Schleswig-Holstein');
    let refused = null; try { await choice.choose('fire', id); } catch (err) { refused = err; } assert.ok(refused, 'nor chosen there');
    await country.set('SE'); assert.ok(country.states().length === 0 && country.state() === null && country.lacking() === '' && country.nameOf(t) === t('country.SE'));
    refused = null; try { await country.setState('HE'); } catch (err) { refused = err; } assert.ok(refused, 'Sweden has no states');
    return 'ok';
  }));

  test('germany: the other states\' own rules hold where they are chosen, with their sections (P-2768)', async (assert) => keeping(async () => {
    await D.ensure(['kontrollera']); const lib = D.require('data/rule-library'); await country.set('DE'); const from = /** @type {any} */ ({ NW: ['BauO NRW §', 14, '2024-01-01'], BY: ['BayBO Art.', 10, '2026-05-01'], BW: ['LBO BW §', 12, '2026-03-16'], NI: [/^(DVO-)?NBauO §/, 15, '2025-07-01'], SN: ['SächsBO §', 15, '2022-06-08'], BE: ['BauO Bln §', 17, '2026-07-23'], HH: ['HBauO §', 14, '2026-01-01'], RP: ['LBauO RP §', 14, '2026-01-01'], BB: ['BbgBO §', 15, '2026-06-30'], HB: ['BremLBO §', 12, '2024-07-01'], TH: ['ThürBO §', 15, '2024-07-19'] });
    for (const code of ['NW', 'BW', 'NI', 'SN', 'BE', 'HH', 'RP', 'BB', 'HB', 'TH', 'BY']) {
      await country.setState(code); assert.equal(country.lacking(), ''); const [name, count, day] = from[code]; const rules = lib.inEffect();
      assert.ok(rules.length === count && rules.every((/** @type {any} */ r) => !r.bare && r.id.startsWith(`de-${code.toLowerCase()}-`)), rules.map((/** @type {any} */ r) => r.id).join());
      for (const r of rules) { const words = lib.titleOf(r) + lib.helpOf(r); assert.ok(!/rulelib\.|undefined|NaN|HBO/.test(words) && (typeof name === 'string' ? lib.reference(r).startsWith(name) : name.test(lib.reference(r))) && (!['NW', 'BY', 'SN', 'RP', 'BB'].includes(code) ? r.quote === '' && /GV?Bl\. 2026 (Nr|S)\. \d+/.test(lib.unquoted(r)) && (await lib.verify(r)).section.text === '' : r.quote.length > 10) && r.written === '2026-12-26', r.id + ': ' + lib.reference(r) + words); }
      for (const s of ['permit', 'access', 'safety', 'fire', 'daylight']) { const set = choice.current(s, day).set; assert.ok(set && set.state === code && set.acts[0].url.startsWith('https://'), s); const before = new Date(Date.parse(day) - 864e5).toISOString().slice(0, 10); assert.equal(choice.current(s, before).set, null, s + ' before'); }
    }
    const at = (/** @type {any} */ data, /** @type {string} */ id) => { const r = lib.evaluate(data).find((/** @type {any} */ x) => x.rule.id === id); return r.items.map((/** @type {any} */ x) => x.status).join(); };
    const windows = { windows: [[0.6, 1], [0.7, 1.1], [0.5, 1]].map(([width, height], i) => ({ guid: 'W' + i, label: '', width, height, exit: 1, sill: 1, rise: 3, fall: 3 })) }; assert.equal(at(windows, 'de-by-escape-window').split(',').sort().join(), 'ok,warn,warn');
    await country.setState('NW'); assert.equal(at(windows, 'de-nw-escape-window'), 'warn,warn,warn');
    await country.setState('BW'); const stays = { stays: [2.5, 2.25, 2.1].map((height, i) => ({ guid: 'R' + i, label: '', height, floor: 5 + i })) }; assert.equal(at(stays, 'de-bw-room-height').split(',').sort().join(), 'ok,warn,warn');
    await country.setState('NI'); assert.equal(at(stays, 'de-ni-room-area').split(',').sort().join(), 'ok,ok,warn'); assert.ok(lib.reference(lib.inEffect().find((/** @type {any} */ r) => r.id === 'de-ni-room-area')).startsWith('DVO-NBauO § 28'));
    // Berlin asks for a lift from the fifth storey and a guard's gap of 4 cm, Brandenburg by the height and from five dwellings, Rhineland-Palatinate by the number of them (P-2923).
    const flats = { dwellings: [[3, 1, 1], [5, 2, 0], [2, 1, 1]].map(([homes, storey, share], i) => ({ guid: 'H' + i, label: '', homes, storey, share })), buildings: [{ guid: 'B', label: '', rise: 14, storeys: 5, lifts: 0 }, { guid: 'C', label: '', rise: 12, storeys: 4, lifts: 0 }], guards: [{ guid: 'G', label: '', height: 1, fall: 3, opening: 0.11, gap: 0.05 }] };
    const count = (/** @type {string} */ id) => at(flats, id).split(',').sort().join(); await country.setState('BE'); assert.deepEqual([count('de-be-lifts'), count('de-be-guard-gap'), count('de-be-home-storey')], ['warn', 'warn', 'warn,warn']);
    await country.setState('BB'); assert.deepEqual([count('de-bb-lifts'), count('de-bb-home-storey')], ['warn', 'warn']); await country.setState('RP'); assert.equal(count('de-rp-home-share'), 'ok,warn');
    // Bremen asks for a lift from 10.25 m and two handrails, Thuringia from 13 m.
    await country.setState('HB'); assert.deepEqual([count('de-hb-lifts'), count('de-hb-home-storey')], ['warn,warn', 'warn,warn']); await country.setState('TH'); assert.deepEqual([count('de-th-lifts'), lib.reference(lib.inEffect().find((/** @type {any} */ r) => r.id === 'de-th-home-storey')).startsWith('ThürBO § 53')], ['warn', true]);
    return 'ok';
  }));

  test('germany: the guide values for workplaces are tried only when they are chosen, need no state, and the app names what it does not try (P-2738)', async (assert) => keeping(async () => {
    await D.ensure(['kontrollera', 'analysera']); const lib = D.require('data/rule-library'); const { ROOMS } = D.require('analysis/building-model'); await country.set('DE'); await country.setState('HE');
    const own = () => lib.inEffect().filter((/** @type {any} */ r) => r.subject === 'work'); const line = () => choice.lineOf(choice.stamp(choice.USES.rules), t);
    assert.equal(own().length, 0); assert.ok(choice.current('work').set === null && line().includes(t('rulesets.basis.unused')) && line().includes('HBO'), line());
    await choice.choose('work', 'de-work-asr'); assert.equal(own().length, 12); assert.ok(line().includes('ASR A1.2') && !line().includes(t('rulesets.basis.unused')), line());
    for (const r of own()) assert.ok(r.advice === 'refer' && r.soft && !/rulelib\.|undefined|NaN/.test(lib.titleOf(r) + lib.helpOf(r)) && lib.reference(r).startsWith('ASR A') && r.regulation.link.startsWith('https://'), r.id);
    const rooms = [{ guid: 'S', label: '', height: 2.6, floor: 7 }, { guid: 'M', label: '', height: 2.6, floor: 60 }, { guid: 'L', label: '', height: 3.1, floor: 120 }]; const got = lib.evaluate({ workrooms: rooms }); const at = (/** @type {string} */ id) => { const r = got.find((/** @type {any} */ x) => x.rule.id === id); return [r.status, r.items.length]; };
    assert.deepEqual([at('de-work-area'), at('de-work-height'), at('de-work-height-50'), at('de-work-height-100'), at('de-work-height-2000')], [['warn', 3], ['ok', 3], ['warn', 2], ['ok', 1], ['none', 0]], 'never failed, for they are guide values');
    await country.setState(null); assert.equal(own().length, 12, 'the federation\'s, so without a state'); await country.set('SE'); assert.ok(!own().length && !('work' in choice.stamp(choice.USES.rules).by) && !line().includes('ASR'), 'nothing of it in Sweden');
    await country.set('DE'); assert.deepEqual(rulesets.UNTRIED.DE.lifecycle.length, 1); const el = D.require('ui/settings/rulesets').rulesetsCard({}); assert.ok(el.querySelector('[data-rulesets-choice="work"]'), 'one set, and still a choice');
    assert.ok(['Schlafzimmer', 'Küche', 'Wohnzimmer 1'].every((x) => ROOMS.STAY.test(x)) && ROOMS.WORK.test('Büro 2') && ROOMS.UNIT.test('Wohnung 3') && ROOMS.STORE.test('Abstellraum') && !ROOMS.STAY.test('Flur') && !ROOMS.WORK.test('Flur'), 'German names of rooms');
    for (const x of ['Wohnen/Essen', '2.04 Schlafen', 'Kind 1', 'Wohnküche', 'Kochen']) assert.ok(ROOMS.STAY.test(x), x + ': a room one stays in');
    for (const x of ['Waschküche', 'WC Gast', 'Gast-WC', 'Bad Kind', 'Abstellraum', 'Keller', 'Diele', 'Balkon']) assert.ok(!ROOMS.STAY.test(x), x + ': not a room one stays in');
    assert.deepEqual([ROOMS.BED.test('Schlafen'), ROOMS.BED.test('Wohnen'), ROOMS.LIVING.test('Wohnen/Essen'), ROOMS.STORE.test('Speisekammer'), ROOMS.STORE.test('Abstellplatz')], [true, false, true, true, false]);
    const outside = D.require('analysis/building-analysis').NAMES; const area = D.require('analysis/area-measure').NAMES; const which = (/** @type {RegExp} */ re, /** @type {string[]} */ names) => names.filter((x) => re.test(x));
    assert.deepEqual(which(outside.PATIO, ['Balkon', 'Dachterrasse', 'Loggia', 'Freisitz', 'Küche']), ['Balkon', 'Dachterrasse', 'Loggia', 'Freisitz']);
    assert.deepEqual([which(outside.STAIRWELL, ['Treppenhaus', 'Treppe', 'Flur']), which(outside.CORRIDOR, ['Flur EG', 'Laubengang', 'Flurstück'])], [['Treppenhaus'], ['Flur EG', 'Laubengang']]);
    assert.deepEqual([which(area.BEDROOM, ['Schlafzimmer', 'Küche']), which(area.DWELLING, ['Küche', 'Waschküche', 'Flur', 'Bad']), which(area.SIDE, ['Heizungsraum', 'Fahrradkeller', 'Bad']), which(area.COLD, ['Kaltdach', 'Tiefgarage', 'Keller']), which(area.UNIT, ['Wohnung 2', 'Treppenhaus'])],
      [['Schlafzimmer'], ['Küche', 'Flur', 'Bad'], ['Heizungsraum', 'Fahrradkeller'], ['Kaltdach', 'Tiefgarage'], ['Wohnung 2']]);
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
    await cards.chooseState({}, 'ST'); assert.ok(card().querySelector('[data-country-lacking="unmapped"]').textContent.includes('Sachsen-Anhalt'));
    // Bremen's and Thuringia's sets say which wording was read and what was not looked at.
    await country.setState('TH'); const th = D.require('ui/settings/rulesets').rulesetsCard({}); document.body.appendChild(th); try { assert.ok(JSON.stringify(Array.from(th.querySelectorAll('dm-kv')).map((x) => /** @type {any} */ (x).items || [])).includes(t('rulesets.wording.TH'))); } finally { th.remove(); }
    // Lower Saxony's two acts say it once.
    await country.setState('NI'); const ni = D.require('ui/settings/rulesets').rulesetsCard({}); document.body.appendChild(ni); try { const said = Array.from(ni.querySelectorAll('dm-kv')).flatMap((x) => (/** @type {any} */ (x).items || []).map((/** @type {any} */ i) => String(i.value))).filter((v) => v.includes('DVO-NBauO')); assert.ok(said.some((v) => v.split(t('rulesets.wording.NI')).length === 2) && !said.some((v) => v.split(t('rulesets.wording.NI')).length > 2)); } finally { ni.remove(); }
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

  test('germany: the energy act by the day of the case, annex 7 for altered parts and annex 3 as means for premises; what DIN alone gives is not tried', async (assert) => keeping(async () => {
    await D.ensure(['analysera']); const energy = D.require('analysis/energy'); const checks = D.require('analysis/part-checks'); const cases = D.require('data/part-cases');
    await country.set('DE'); await country.setState(null); assert.ok(cases.dated());
    assert.deepEqual(['2026-07-28', '2026-07-29', '2026-12-31', '2027-01-01', '2028-05-01'].map((d) => { const { set } = choice.current('energy', d); return set && set.id; }), [null, 'de-energy-gmodg2026', 'de-energy-gmodg2026', 'de-energy-gmodg2027', 'de-energy-gmodg2027'], 'federal, so without a state');
    assert.deepEqual([choice.current('energy', '2026-12-01').set.standards[0], choice.current('energy', '2027-12-01').set.standards[0]], ['DIN V 18599:2018-09', 'DIN/TS 18599:2025-10']);
    const n = (/** @type {number} */ v, d = 0) => v.toFixed(d); const day = '2027-02-01';
    const e = (/** @type {string} */ part, /** @type {number|null} */ u, area = 10, areaFrom = 'NetSideArea') => ({ id: 1, name: part, part, area, u, areaFrom });
    const of = (/** @type {any[]} */ elements, /** @type {string} */ kase, more = {}) => { const env = Object.assign({ elements, unknown: 0 }, more); const sum = energy.summary(env, 'bfs2026', 'multi', 0, kase, day); return { sum, extra: checks.extra(env, sum, cases.pick(kase, day), 'DE', null, t, n) }; };
    const all = [e('wall', 0.2), e('window', 1.2), e('door', 1.7), e('roof', 0.22), e('floor', 0.27), e('rooflight', 1.8), e('curtainwall', 1.6)]; const verdicts = (/** @type {any} */ x) => Object.fromEntries(x.sum.parts.map((/** @type {any} */ p) => [p.part, p.judge ? 'judge' : p.alterOk]));
    assert.deepEqual(verdicts(of(all, 'altered')), { wall: true, curtainwall: false, window: true, rooflight: 'judge', door: true, roof: 'judge', floor: 'judge' });
    assert.equal(cases.pick('', day).id, 'altered'); assert.deepEqual(verdicts(of(all, 'alteredmild')), { wall: true, curtainwall: true, window: true, rooflight: true, door: true, roof: true, floor: null }, 'no requirement for the floor');
    // A dwelling is held to the reference building as a whole, not part by part, and a case older than the act in the app to nothing.
    const dwelling = of(all, 'dwelling'); assert.ok(dwelling.sum.parts.every((p) => p.alterOk === null && p.alter === null) && dwelling.extra.rows.length === 1 && !dwelling.extra.note.includes(t('energy.x.fine', { what: '' }).slice(0, 12)), dwelling.extra.note);
    assert.equal(cases.pick('altered', '2026-07-01'), null); assert.ok(energy.summary({ elements: all, unknown: 0 }, 'bfs2026', 'multi', 0, 'altered', '2026-07-01').parts.every((p) => p.alter === null)); assert.ok(energy.basis('', t, '2026-07-01').includes(t('country.DE')) && !energy.basis('', t, '2026-07-01').includes('GModG'), 'no act in the app that day');
    // The means: by area, a floor in full or by half, a door with the walls or the windows.
    const means = (/** @type {any[]} */ elements, kase = 'premises', more = {}) => Object.fromEntries(checks.meansOf(Object.assign({ elements, unknown: 0 }, more), cases.pick(kase, day).means).map((m) => [m.id, m]));
    const a = means([e('wall', 0.2, 30), e('wall', 0.4, 10), e('window', 1.4)]); assert.ok(Math.abs(a.opaque.value - 0.25) < 1e-9 && a.opaque.low === a.opaque.value); assert.deepEqual([a.opaque.state, a.window.state, a.curtainwall], ['within', 'within', undefined]);
    assert.equal(means([e('wall', 0.3)]).opaque.state, 'over'); assert.equal(means([e('wall', 0.3)], 'annex').opaque.state, 'within', '1.25 times, one decimal');
    const floor = means([e('wall', 0.25), e('floor', 0.4)]).opaque; assert.ok(floor.state === 'judge' && Math.abs(floor.low - 0.225) < 1e-9 && Math.abs(floor.value - 0.325) < 1e-9, JSON.stringify(floor));
    assert.equal(means([e('wall', 0.4), e('floor', 0.8)]).opaque.state, 'over', 'over however the floor lies'); assert.equal(means([e('wall', 0.2), e('floor', 0.25)]).opaque.state, 'within', 'within however it lies');
    assert.equal(means([e('wall', 0.2, 100), e('window', 1.4), e('door', 1.8)]).window.state, 'judge', 'the door may be of glass'); assert.equal(means([e('wall', 0.2), e('wall', null)]).opaque.state, 'missing');
    assert.equal(means([e('wall', 0.2)], 'premises', { unknown: 1 }).opaque.state, 'judge'); assert.equal(means([e('wall', 0.2, 10, 'GrossSideArea'), e('window', 1.4)]).opaque.state, 'judge');
    const said = of([e('wall', 0.3), e('window', 1.4)], 'premises').extra; assert.ok(said.rows.length === 2 && said.rows[0][7] === t('energy.notok') && said.rows[1][7] === t('energy.ok') && !/energy\.x|undefined|NaN/.test(said.note), said.note);
    const { has } = D.require('ui/i18n'); for (const id of Object.keys(cases.CASES['de-energy-gmodg2027'])) assert.ok(has('energy.case.' + id) && has('energy.case.note.DE.' + id), id);
    return 'ok';
  }));

  test('germany: the energy tool asks for the day of the case and says which edition holds', async (assert) => keeping(async () => {
    await D.ensure(['analysera']); await country.set('DE'); const dates = D.require('data/rule-dates');
    const ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house({ windows: true }).text], 'hus.ifc'), { format: 'model' }, null, 'Hus');
    try {
      const panel = D.require('ui/analysis/energy-panel').create({ refresh() {}, redraw() {} }); const draw = async () => { const el = document.createElement('div'); el.append(...await panel.bridgeFields(ds)); return el; };
      await dates.setDay(ds.id, '2026-11-01'); let el = await draw(); assert.ok(el.querySelector('[data-rule-date="own"]') && el.querySelector('[data-rule-editions="gmodg2026"]') && el.querySelector('[data-energy-case]'));
      assert.ok((await panel.partCase(ds)).note.includes('Anlage 7')); await dates.setDay(ds.id, '2027-03-01'); el = await draw(); assert.ok(el.querySelector('[data-rule-editions="gmodg2027"]'));
      await dates.setDay(ds.id, '2024-03-01'); el = await draw(); assert.ok(el.querySelector('[data-rule-editions=""]').textContent.includes(t('ruledate.none', { day: '2024-03-01' })) && !el.querySelector('[data-energy-case]'), 'no rules that day'); assert.equal((await panel.partCase(ds)).id, '');
      await country.set('DK'); el = await draw(); assert.ok(!el.querySelector('[data-rule-date]') && el.querySelector('[data-energy-case]'), 'Denmark as before');
    } finally { await dates.setDay(ds.id, ''); await D.require('data/datasets').remove(ds.id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }), 60000);

  test('germany: its maps need no key and are asked for with the host named; Hesse\'s parcels are asked for with the latitude first and come as areas', async (assert) => {
    await D.ensure(['api', 'maps', 'import']); const photos = D.require('viz/orthophotos'); const by = Object.fromEntries((await photos.list()).filter((/** @type {any} */ b) => b.country === 'DE').map((/** @type {any} */ b) => [b.id, b]));
    assert.deepEqual(Object.keys(by), ['ortho-he', 'topo-de', 'topo-de-grey', 'topo-he-parcels']); assert.ok(Object.values(by).every((b) => !b.key && photos.ready(b) && !photos.isView(b)));
    const el = document.createElement('div'); el.style.cssText = 'position:absolute; left:-10000px; width:600px; height:400px;'; document.body.appendChild(el);
    try {
      const made = /** @type {any[]} */ ([]); const tileFactory = (/** @type {string} */ url, /** @type {any} */ opts) => { made.push({ url, opts }); return { addTo: () => {} }; };
      for (const id of Object.keys(by)) { const hd = await D.require('viz/ol-map').create(el, { kind: 'map', map: { layers: [], basemap: id } }, { tileFactory }); hd.finalize(); }
      assert.deepEqual(made.map((m) => new URL(m.url).host), ['www.gds-srv.hessen.de', 'sgx.geodatenzentrum.de', 'sgx.geodatenzentrum.de', 'www.gds-srv.hessen.de']);
      assert.ok(/\{z\}\/\{y\}\/\{x\}\.png$/.test(made[1].url) && made[0].opts.layers === 'he_dop_rgb' && made[3].opts.layers === 'he_alk' && made[1].opts.attribution.includes('BKG') && made[3].opts.attribution.includes('HVGG'), JSON.stringify(made));
    } finally { el.remove(); }
    const serviceOf = D.require('ui/consent-dialog').serviceOf; assert.deepEqual(['sgx.geodatenzentrum.de', 'www.gds.hessen.de', 'hessen.de.example.org'].map(serviceOf), ['BKG', 'Hessen', 'hessen.de.example.org']);
    const list = JSON.parse(await D.assets.loadText('presets/geodata/services.json')).services.filter((/** @type {any} */ s) => s.country === 'DE');
    assert.deepEqual(list.map((/** @type {any} */ s) => [s.id, s.kind, !!s.key, !!(s.about.sv && s.about.en)]), [['bkg-vg250', 'wfs', false, true], ['hessen-alkis', 'wfs', false, true]]);
    // The service as Hesse's answers, with a made-up parcel: GML only, its systems EPSG's, the positions with the latitude first.
    const caps = '<?xml version="1.0"?><wfs:WFS_Capabilities xmlns:ows="http://www.opengis.net/ows/1.1" xmlns:wfs="http://www.opengis.net/wfs/2.0" version="2.0.0"><ows:OperationsMetadata><ows:Operation name="GetFeature"><ows:Parameter name="outputFormat"><ows:AllowedValues><ows:Value>text/xml; subtype=gml/3.1.1</ows:Value><ows:Value>text/xml; subtype=gml/3.2.1</ows:Value></ows:AllowedValues></ows:Parameter></ows:Operation></ows:OperationsMetadata><wfs:FeatureTypeList><wfs:FeatureType><wfs:Name>ave:Flurstueck</wfs:Name><wfs:Title>Flurstueck</wfs:Title><wfs:DefaultCRS>urn:ogc:def:crs:EPSG::25832</wfs:DefaultCRS><wfs:OtherCRS>urn:ogc:def:crs:EPSG::4326</wfs:OtherCRS></wfs:FeatureType></wfs:FeatureTypeList></wfs:WFS_Capabilities>';
    const parcel = '<?xml version="1.0"?><wfs:FeatureCollection numberReturned="1" numberMatched="unknown" xmlns="http://repository.gdi-de.org/schemas/adv/produkt/alkis-vereinfacht/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:wfs="http://www.opengis.net/wfs/2.0"><wfs:member><Flurstueck gml:id="X1"><gml:identifier codeSpace="urn:adv:oid:">urn:adv:oid:X1</gml:identifier><flstkennz>069999001000010002__</flstkennz><gemeinde>Musterstadt</gemeinde><flstnrzae>1</flstnrzae><aktualit>2020-01-01Z</aktualit><geometrie><gml:MultiSurface gml:id="g0" srsName="urn:ogc:def:crs:EPSG::4326" srsDimension="2"><gml:surfaceMember><gml:Polygon gml:id="g1"><gml:exterior><gml:LinearRing><gml:posList>49.868 8.650 49.868 8.651 49.869 8.651 49.869 8.650 49.868 8.650</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></gml:surfaceMember></gml:MultiSurface></geometrie></Flurstueck></wfs:member></wfs:FeatureCollection>';
    const name = 'tests/germany/ave'; const asked = /** @type {string[]} */ ([]); const geodata = D.require('api/families/geodata'); const connectors = D.require('api/connectors'); let id = '';
    D.net.virtual(name, (/** @type {string} */ url) => { asked.push(url); return Promise.resolve({ kind: 'text', data: new URL(url).searchParams.get('request') === 'GetCapabilities' ? caps : parcel }); });
    try {
      const r = await geodata.createConnector('wfs', { baseUrl: 'dataspatium-asset://' + name }); id = r.connector.id; assert.equal(r.discoveryError, null); asked.length = 0;
      const table = await D.require('api/runner').fetchTable(r.connector, r.connector.endpoints[0], { bbox: '8.65,49.868,8.652,49.869' });
      assert.equal(new URL(asked[0]).searchParams.get('bbox'), '49.868,8.65,49.869,8.652,urn:ogc:def:crs:EPSG::4326', 'the latitude first, in the system the server names');
      const row = Object.fromEntries(table.columns.map((/** @type {string} */ c, /** @type {number} */ i) => [c, table.rows[0][i]])); const shape = Object.values(row).map(String).find((v) => /coordinates/.test(v));
      assert.ok(row.gemeinde === 'Musterstadt' && shape && Math.abs(JSON.parse(shape).coordinates.flat(3)[0] - 8.65) < 1e-6, JSON.stringify(row));
    } finally { if (id) await connectors.remove(id).catch(() => {}); D.net.unvirtual(name); }
    return 'ok';
  }, 60000);
})();
