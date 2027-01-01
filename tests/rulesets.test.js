// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the register of rule sets and the workspace's choice (P-1501, F664; data/rulesets, data/ruleset-choice): the register's own
 * form, the Swedish figures written out as they were before the register, so that no result changes for a workspace that chose nothing,
 * the default by country and day, the choice kept per country and with the backup, and that no country falls back to another's rules.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const rulesets = D.require('data/rulesets'); const choice = D.require('data/ruleset-choice'); const country = D.require('data/country');
  /** Run with the choices put back afterwards. @param {() => Promise<any>} fn */
  async function keeping(fn) {
    // XX: a country the register does not know, so that the answer without rules is tried whatever countries get theirs (P-1686).
    const code = country.choice(); const all = choice.all(); const bare = /** @type {any} */ ({ code: 'XX', nordic: false, languages: [], law: [], crs: { plan: [], compound: [] }, area: '', classification: [], heights: '' }); country.PACKAGES.push(bare);
    try { await choice.restore({}); return await fn(); } finally { await country.set(code); country.PACKAGES.splice(country.PACKAGES.indexOf(bare), 1); await choice.restore(all); }
  }

  test('rulesets: every entry says what it is, and nobody can change it (P-1501)', (assert) => {
    const ids = rulesets.SETS.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length, 'one id each');
    for (const s of rulesets.SETS) {
      assert.ok(country.CODES.includes(s.country) && rulesets.SUBJECTS.includes(s.subject) && s.name && s.key && ['act', 'name', 'app', 'figures'].includes(s.terms), 'country, subject, name and terms: ' + s.id);
      for (const day of [s.from, s.before]) assert.ok(day === undefined || /^\d{4}-\d{2}-\d{2}$/.test(day), 'a day: ' + s.id);
      assert.ok((s.acts || []).every((a) => a.id && a.name && (!a.url || a.url.startsWith('https://'))), 'its acts: ' + s.id);
      assert.ok(s.terms !== 'name' || !s.values, 'a licensed standard carries no figures: ' + s.id);
      const twins = rulesets.list(s.country, s.subject).filter((x) => x.key === s.key);
      assert.equal(twins.length, 1, 'one of its key: ' + s.id);
    }
    const um = rulesets.valuesOf('se-energy-bfs2026').um; let stopped = false;
    try { um.multi = 9; stopped = um.multi === 0.4; } catch (_e) { stopped = true; }
    assert.ok(stopped, 'the figures are frozen');
    let thrown = 0; for (const f of [() => rulesets.valuesOf('se-classification-coclass'), () => rulesets.act('BFS1999-1')]) try { f(); } catch (_e) { thrown++; }
    assert.equal(thrown, 2, 'what is not there is said, never guessed');
  });

  test('rulesets: a name that says its own country does not get it twice', (assert) => {
    const { t } = D.require('ui/base'); const choice = D.require('data/ruleset-choice'); const words = (/** @type {string} */ id, /** @type {string} */ subject) => choice.basis({ set: D.require('data/rulesets').of(id), own: {} }, subject, t);
    const eu = words('eu-lifecycle-2026-52', 'lifecycle'); assert.equal(eu.split('(EU)').length, 2, eu); assert.ok(eu.includes('(EU) 2026/52'), eu);
  });

  test('rulesets: the Swedish checks and calculations count by the figures they had (P-1501)', async (assert) => {
    await D.ensure(['analysera', 'kontrollera', 'issues']);
    const energy = D.require('analysis/energy'); const number = D.require('analysis/energy-number'); const a = D.require('analysis/building-analysis');
    assert.deepEqual(energy.RULES, {
      bbr29: { source: 'BBR 29', um: { house1: 0.30, house2: 0.30, multi: 0.40, premises: 0.50, small: 0.33 }, alter: { roof: 0.13, wall: 0.18, floor: 0.15, window: 1.2, door: 1.2 } },
      bfs2026: { source: 'BFS 2026:9', um: { house1: 0.30, house2: 0.40, multi: 0.40, premises: 0.50, small: null }, alter: { roof: 0.13, wall: 0.18, floor: 0.15, window: 1.1, door: 1.1 } },
    });
    assert.deepEqual(number.CARRIERS, ['el', 'heat', 'cool', 'bio', 'fossil']);
    const got = number.evaluate({ parts: [{ category: 'house', area: 100 }], table: 1, fgeo: 1, energy: { el: '5000' }, power: '3', typical: true });
    assert.deepEqual([got.etal, got.limit, Math.round(got.powerLimit * 10) / 10, got.verdict], [90, 95, 34.4, 'within'], 'Etal and Pel of a house');
    assert.deepEqual([a.OCCUPANCY.join(' '), a.escapeLimit('1', false), a.escapeLimit('5C', true), a.escapeLimit('2C', true), a.escapeLimit('', false)], ['1 2A 2B 2C 3 4 5A 5B 5C', 45, 40, 30, null]);
    assert.deepEqual([a.airNeed('dwelling', 100, 2), a.airNeed('dwelling', 10, 2), a.airNeed('work', 100, 4)], [35, 8, 63]);
    assert.equal(D.require('analysis/ways').STEEP, 4); assert.equal(D.require('analysis/stair-headroom').LIMIT, 2);
    const lib = D.require('data/rule-library');
    assert.deepEqual(lib.RULES.find((r) => r.id === 'ramp-slope').regulation, { id: 'BFS2024-12', forfattning: 'BFS 2024:12', ikraft: '2025-07-01', link: 'https://rinfo.boverket.se/BFS2024-12/pdf/BFS2024-12.pdf' });
    assert.deepEqual(lib.RULES.find((r) => r.id === 'charging-height').regulation, { id: 'BFS2026-4', forfattning: 'BFS 2026:4', ikraft: '2026-07-01', link: 'https://rinfo.boverket.se/BFS2026-4/pdf/BFS2026-4.pdf' });
    const fire = D.require('data/fire-class');
    assert.deepEqual([fire.REGULATION, fire.AREA_LIMIT], [{ id: 'BFS2024-7', forfattning: 'BFS 2024:7', amended: 'BFS 2025:10', ikraft: '2025-12-01', link: 'https://rinfo.boverket.se/BFS2024-7/pdf/BFS2024-7.pdf' }, 200]);
    assert.deepEqual(rulesets.valuesOf('se-permit-2025'), { complement: { plan: { area: 30, ridge: 4, total: 45 }, outside: { area: 50, ridge: 4.5, total: 65 } },
      weeks: { usual: { weeks: 10, more: 10 }, solar: { weeks: 10, more: 2 }, heat: { weeks: 4, more: 0 }, notification: { weeks: 4, more: 4 } } });
    assert.deepEqual(rulesets.valuesOf('app-guard'), { fall: 0.5, guard: 0.9 });
    // The measures of the areas, the ventilation control's intervals and the reference time (P-1532).
    assert.deepEqual(rulesets.measuresOf('se-area-ss21054'), { high: 1.9, wide: 0.6, wall: 0.15, cantilever: 3, eave: 0.5, overhangTop: 5, overhangReach: 1.5, low: 0.6 });
    const ovk = D.require('data/ventilation-control'); assert.deepEqual(['care', 'other'].map((b) => ['F', 'FTX'].map((s) => ovk.judge({ building: b, system: s }).years)), [[3, 3], [6, 3]]);
    assert.deepEqual([D.require('analysis/area-measure').WARM, D.require('analysis/climate-life').YEARS], [10, 50]);
    const dates = D.require('data/rule-dates');
    assert.deepEqual(dates.FAMILIES, { energy: [{ id: 'bbr29', before: '2027-10-01' }, { id: 'bfs2026', from: '2026-10-01' }], building: [{ id: 'bbr', before: '2026-07-01' }, { id: 'bfs2024', from: '2025-07-01' }],
      application: [{ id: 'sfs2026-712', before: '2027-03-01' }, { id: 'sfs2026-2154', from: '2027-03-01' }], works: [{ id: 'sfs2025-974', before: '2027-01-01' }, { id: 'sfs2026-746', from: '2027-01-01' }], deviation: [{ id: 'sfs2025-974', before: '2027-03-01' }, { id: 'sfs2026-2154', from: '2027-03-01' }] });
    assert.deepEqual(rulesets.of('se-energy-bfs2026').acts.map((a) => [a.id, a.from, a.url.split('/')[3]]), [['BFS2026-9', '2026-10-01', 'BFS2026-9'], ['BFS2026-13', '2027-01-01', 'BFS2026-9'], ['BFS2026-14', '2028-01-01', 'BFS2026-9'], ['BFS2026-15', '2029-01-01', 'BFS2026-9'], ['BFS2026-16', '2030-01-01', 'BFS2026-9'], ['BFS2026-17', '2033-01-01', 'BFS2026-9']], 'the amendments lie with the regulation they amend');
    assert.deepEqual([rulesets.WORKS.map((w) => w.lift), rulesets.valuesOf('se-energy-bfs2026').solar], [[{ new: 3, altered: 3 }, { new: 3, altered: 4 }], { area: 1500, from: '2027-01-01', must: '2027-10-01' }], 'PBF 3 kap. 4–4 b §§ and BFS 2026:13');
    return 'ok';
  }, 60000);

  test('rulesets: the default by country and day, the choice, and no country tried by another\'s rules (P-1501)', async (assert) => keeping(async () => {
    await country.set('SE');
    const id = (subject, day) => { const s = choice.current(subject, day).set; return s ? s.id : null; };
    assert.deepEqual([id('energy', '2026-09-30'), id('energy', '2026-10-01'), id('fire', '2025-06-30'), id('fire', '2026-12-23')], ['se-energy-bbr29', 'se-energy-bfs2026', 'se-fire-bbr', 'se-fire-bfs2024'], 'the newest that holds on the day');
    assert.deepEqual(choice.options('energy').map((s) => s.id), ['se-energy-bbr29', 'se-energy-bfs2026']);
    assert.deepEqual([choice.options('climate').map((s) => s.id), choice.options('lifecycle').map((s) => s.id)], [['se-climate-bfs2021'], ['eu-lifecycle-2026-52']], 'the EU\'s apply everywhere');
    let told = 0; const off = choice.subscribe(() => told++);
    await choice.choose('energy', 'se-energy-bbr29');
    assert.ok(id('energy', '2026-12-23') === 'se-energy-bbr29' && choice.current('energy').chosen && told === 1, 'the choice goes before the day, and is told');
    off();
    let refused = false; try { await choice.choose('area', 'dk-area-br18'); } catch (_e) { refused = true; }
    assert.ok(refused, 'another country\'s set cannot be chosen');
    await country.set('DK');
    assert.deepEqual([id('energy'), id('fire'), id('area')], ['dk-energy-br18', 'dk-fire-vejl-5', 'dk-area-br18'], 'Denmark by its own, never Sweden\'s');
    assert.deepEqual([id('climate'), id('lifecycle', '2026-12-23')], ['dk-climate-br18-2025', 'eu-lifecycle-2026-52'], 'the EU\'s, by its own name');
    // The Danish limits stand as BEK 271/2025 set them; the later amendments are named from their day (P-2012).
    const danish = choice.current('climate').set; assert.deepEqual([danish.from, danish.values.limits, danish.values.site.limit], ['2025-07-01', { cabin: 4, bigcabin: 6.7, house: 6.7, flats: 7.5, other: 8 }, 1.5]);
    assert.deepEqual(danish.acts.filter((a) => a.from >= '2025').map((a) => [a.id, a.from]), [['BEK2025-271', '2025-07-01'], ['BEK2025-851', '2025-07-01'], ['BEK2025-1485', '2026-01-01'], ['BEK2026-1228', '2027-01-01']]);
    assert.equal(choice.current('energy').country, 'DK'); await country.set('XX');
    assert.ok(id('energy') === null && !choice.ruledBy('energy', 'XX') && !choice.ruledBy('energy', 'SE') && !country.applies('rules:energy.um') && country.shows('model-tool:energy'), 'the tool stays without its rules (B-289)');
    assert.equal(choice.current('energy').country, 'XX');
    await country.set('SE');
    assert.equal(id('energy'), 'se-energy-bbr29', 'kept for Sweden meanwhile'); assert.ok(choice.ruledBy('energy', 'SE') && country.applies('rules:energy.um'));
    await choice.load(); assert.equal(id('energy'), 'se-energy-bbr29', 'and read again at the next start');
    // The backup carries the choices; one from before them leaves them alone, and what the register does not know is dropped.
    const workspace = D.require('data/workspace'); const opened = await workspace.inspect((await workspace.backup()).blob);
    assert.deepEqual(opened.manifest.rulesets, { SE: { energy: { set: 'se-energy-bbr29' } } });
    await choice.choose('energy', null); assert.deepEqual(choice.all(), {}, 'null is the country\'s default');
    await workspace.restore({ entries: {}, manifest: opened.manifest }); assert.equal(id('energy'), 'se-energy-bbr29');
    await workspace.restore({ entries: {}, manifest: { kind: 'workspace-backup' } }); assert.equal(id('energy'), 'se-energy-bbr29');
    await choice.restore({ SE: { energy: { set: 'gone', own: { 'um.multi': 0.3 } }, fire: { set: 'se-energy-bbr29' }, area: { set: 'no-area-ns3940' }, air: { own: { area: -1, other: 2 }, source: 'x' } }, XX: { energy: { set: 'se-energy-bbr29' } }, NO: 7 }); assert.deepEqual(choice.all(), {});
    return 'ok';
  }), 60000);

  test('rulesets: own figures need a source, go before the rules, and every result says what it rests on (P-1502)', async (assert) => keeping(async () => {
    await D.ensure(['analysera']); await country.set('SE'); const t = D.t;
    const energy = D.require('analysis/energy'); const a = D.require('analysis/building-analysis'); const design = D.require('analysis/design-checks');
    const limit = (rules) => energy.summary({ elements: [], unknown: 0 }, rules, 'multi').limit;
    assert.deepEqual([limit('bfs2026'), a.airNeed('dwelling', 100, 2), design.limitsNow()], [0.4, 35, { fall: 0.5, guard: 0.9 }], 'as before without a choice');
    assert.equal(energy.basis('bfs2026', t), t('rulesets.basis.default', { subject: t('rulesets.s.energy').toLowerCase(), name: 'BFS 2026:9', country: t('country.SE') }));
    let refused = 0; for (const f of [() => choice.setOwn('energy', { 'um.multi': 0.3 }, ' '), () => choice.setOwn('energy', { 'um.small': 0.3 }, 'x'), () => choice.setOwn('air', { area: NaN }, 'x'), () => choice.setOwn('fire', { level: 1 }, 'x')]) try { await f(); } catch (_e) { refused++; }
    assert.ok(refused === 4 && !Object.keys(choice.all()).length, 'no source, no figure of the subject, no number');
    await choice.setOwn('energy', { 'um.multi': 0.3, 'alter.roof': 0.1 }, 'Beställarens krav 2026'); await choice.setOwn('air', { area: 0.5 }, 'Programmet'); await choice.setOwn('guard', { guard: 1.1 }, 'Kommunen'); await choice.setOwn('acoustics', { reverberation: 0.6 }, 'Programmet');
    assert.deepEqual([limit('bfs2026'), limit('bbr29'), a.airNeed('dwelling', 100, 2), a.airNeed('dwelling', 1, 2), a.airNeed('work', 100, 4), design.limitsNow(), (await a.kept('none')).target], [0.3, 0.3, 50, 8, 63, { fall: 0.5, guard: 1.1 }, '0.6'], 'the own figure, and the rules\' where none is given');
    assert.ok(energy.basis('bfs2026', t).endsWith(t('rulesets.basis.own', { source: 'Beställarens krav 2026' })), 'the source is said');
    assert.equal(rulesets.valuesOf('se-energy-bfs2026').um.multi, 0.4, 'the register is as it was');
    await country.set('XX');
    assert.equal(choice.basis(choice.figures('energy'), 'energy', t), t('rulesets.basis.none', { subject: t('rulesets.s.energy').toLowerCase(), country: t('country.XX') }), 'said plainly for a country without');
    await country.set('SE'); await choice.setOwn('energy', null); assert.equal(limit('bfs2026'), 0.4);
    return 'ok';
  }), 60000);

  test('rulesets: a country without rules keeps the tools, which measure and say so, and a kept result tells of other rules since (P-1503)', async (assert) => keeping(async () => {
    await D.ensure(['analysera', 'kontrollera']); const t = D.t; const ids = [];
    const energy = D.require('analysis/energy'); const a = D.require('analysis/building-analysis'); const design = D.require('analysis/design-checks'); const validation = D.require('data/ifc-validation'); const areas = D.require('analysis/area-measure');
    const env = { unknown: 0, elements: [{ part: 'wall', area: 10, u: 0.9 }] }; const sum = () => { const x = energy.summary(env, 'bfs2026', 'multi', 0); return [x.um, x.limit, x.verdict, x.parts[0].alter]; };
    const stairs = { rooms: 0, doors: 0, outer: 1, beams: 0, stairs: 1, floors: 0, entrances: 0, unswung: 0, findings: {}, headroom: [{ id: 1, group: 1, clear: 1.7, over: null, storey: '', point: null, box: [] }] }; const low = () => { const r = design.resultOf(JSON.parse(JSON.stringify(stairs))); return [r.checks.find((c) => c.id === 'D10').status, r.unread.some((u) => u.why === 'nolimit')]; };
    await country.set('SE');
    assert.deepEqual([sum(), a.escapeLimit('1', false), low(), a.occupancies().length > 3], [[0.9, 0.4, 'fail', 0.18], 45, ['fail', false], true], 'Sweden as before');
    const ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house().text], 'hus.ifc'), { format: 'model' }, null, 'Hus'); ids.push(ds.id);
    try {
      const swedish = await validation.record(ds.id, 'rules', { state: 'ok', count: 0 }); const kept = validation.latestOf(swedish, 'rules').rules;
      assert.deepEqual([kept.country, Object.keys(kept.by), choice.changed(kept)], ['SE', ['access', 'safety', 'fire'], []]);
      assert.equal(choice.lineOf(kept, t), t('rulesets.basis.many', { names: 'BFS 2024:12, 2024:13; BFS 2024:9; BFS 2024:7', country: t('country.SE') }), 'the sets of one country together');
      await country.set('NO'); assert.ok(areas.sourceOf(t).includes('NS 3940:2012') && !areas.sourceOf(t).includes('BFS'), 'the areas do not claim to follow the standard');
      await country.set('XX');
      assert.deepEqual([sum(), a.escapeLimit('1', false), low(), a.occupancies(), a.airNeed('dwelling', 100, 2), a.ownTarget()], [[0.9, null, 'measured', null], null, ['unread', true], [], null, ''], 'measured, and held against nothing');
      const got = await a.run(ds.id, 'air', Object.assign({}, a.DEFAULTS)); const note = a.noteOf(got, t, String);
      assert.ok(got.rooms.length === 4 && got.rooms.every((r) => r.floor > 0 && r.need === null) && note.includes(t('rulesets.basis.none', { subject: 'uteluft i bostäder', country: t('country.XX') }).slice(0, 20)) && !note.includes('BFS'), note);
      assert.deepEqual(choice.changed(kept), ['access', 'safety', 'fire']); assert.ok(choice.changedOf(kept, t).startsWith(t('rulesets.changed', { now: '' }).trim()), 'the result kept from Sweden says so');
      const row = (await D.require('docgen/model-quality').summary(ds.id)).rows.find((r) => r.id === 'rules'); assert.ok(row.text.includes(choice.changedOf(kept, t)), 'the report abroad says that the result rests on other rules');
      await choice.setOwn('energy', { 'um.multi': 1 }, 'Beställaren'); assert.deepEqual(sum().slice(1, 3), [1, 'pass'], 'the person\'s own figure is held against'); assert.ok(!JSON.stringify(choice.bare(choice.stamp(['energy']))).includes('Beställaren'), 'a dataset does not carry the person\'s words outside its description');
      await country.set('SE'); await validation.record(ds.id, 'design', { checks: [] }); await choice.setOwn('guard', { guard: 1.1 }, 'Kommunen');
      const told = (await D.require('docgen/model-quality').summary(ds.id)).rows.find((r) => r.id === 'design').text;
      assert.ok(told.includes('BFS 2024:9') && told.includes(t('rulesets.basis.own', { source: 'Kommunen' })), 'the report says which rules, and that others are used now: ' + told);
    } finally { for (const id of ids) await D.require('data/datasets').remove(id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }), 120000);

  test('rulesets: the card shows per subject the set, its edition, days, source and whether it was read, and takes a choice and own figures (P-1502)', async (assert) => keeping(async () => {
    const t = D.t; const { rulesetsCard } = D.require('ui/settings/rulesets'); const root = document.createElement('div'); document.body.appendChild(root);
    const wait = async (fn, label) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 4000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } };
    const q = (sel) => /** @type {any} */ (root.querySelector(sel));
    try {
      await country.set('SE'); root.replaceChildren(rulesetsCard({}));
      assert.deepEqual(Array.from(root.querySelectorAll('[data-rulesets-subject]')).map((x) => x.getAttribute('data-rulesets-subject')).sort(), rulesets.SUBJECTS.slice().sort(), 'every subject once');
      assert.equal(root.querySelectorAll('[data-rulesets-more] [data-rulesets-subject]').length, rulesets.SUBJECTS.length - 5, 'few first, the rest under Fler alternativ');
      for (const s of rulesets.SUBJECTS) assert.ok(D.require('ui/i18n').has('rulesets.s.' + s), 'a name for ' + s);
      const energy = q('[data-rulesets-subject="energy"]'); const facts = () => energy.querySelector('[data-rulesets-facts]').textContent;
      assert.ok(energy.getAttribute('heading').endsWith('BFS 2026:9') && facts().includes(t('rulesets.days.from', { from: '2026-10-01' })) && facts().includes(t('rulesets.read.yes', { day: '2026-12-20' })) && energy.querySelector('a[href*="BFS2026-9"]'), 'edition, days, read and source');
      const pick = energy.querySelector('[data-rulesets-choice]'); assert.deepEqual(pick.options.map((o) => o.value), ['', 'se-energy-bbr29', 'se-energy-bfs2026']);
      pick.value = 'se-energy-bbr29'; pick.dispatchEvent(new Event('change'));
      await wait(() => energy.getAttribute('heading').endsWith('BBR 29') && facts().includes(t('rulesets.chosen')), 'the choice shown'); assert.equal(choice.current('energy').set.id, 'se-energy-bbr29');
      const classes = q('[data-rulesets-subject="classification"]'); assert.ok(classes.textContent.includes('CoClass, BSAB 96') && classes.textContent.includes(t('rulesets.read.name')) && !classes.querySelector('[data-rulesets-choice]'), 'names only, no choice');
      const fire = q('[data-rulesets-subject="fire"]'); assert.deepEqual(fire.querySelector('[data-rulesets-choice]').options.map((/** @type {any} */ o) => o.value), ['', 'se-fire-bbr', 'se-fire-bfs2024'], 'BBR can be chosen for an older case (P-1548)'); assert.ok(!fire.querySelector('[data-rulesets-apart]'));
      const old = fire.querySelector('[data-rulesets-choice]'); old.value = 'se-fire-bbr'; old.dispatchEvent(new Event('change'));
      await wait(() => fire.querySelector('[data-rulesets-apart]'), 'the others are to be the older ones too'); assert.ok(fire.textContent.includes(t('rulesets.cases.bbr')) && fire.querySelector('[data-rulesets-apart]').getAttribute('data-rulesets-apart').includes('access'), 'which cases may use it, and what is left');
      fire.querySelector('[data-rulesets-together]').click(); await wait(() => choice.current('acoustics').set.id === 'se-acoustics-bbr' && !root.querySelector('[data-rulesets-apart]'), 'all six at once');
      assert.equal(q('[data-rulesets-subject="access"] [data-rulesets-choice]').value, 'se-access-bbr', 'drawn anew in each'); await choice.choose('fire', null); assert.deepEqual(choice.apart(rulesets.of('se-access-bbr')), ['fire']);
      const own = q('[data-rulesets-own="daylight"]'); const share = own.querySelector('[data-rulesets-figure="share"]'); const source = own.querySelector('[data-rulesets-source]');
      assert.equal(share.getAttribute('placeholder'), '50', 'the rules\' value stands in the field');
      share.value = '60'; own.querySelector('[data-rulesets-save]').click(); await wait(() => source.error, 'a source asked for'); assert.deepEqual(choice.figures('daylight').own, {});
      source.value = 'Programmet'; own.querySelector('[data-rulesets-save]').click(); await wait(() => choice.figures('daylight').own.share === 0.6, 'kept');
      await wait(() => q('[data-rulesets-subject="daylight"] [data-rulesets-facts]').textContent.includes('Programmet'), 'shown with its source');
      own.querySelector('[data-rulesets-drop]').click(); await wait(() => !choice.figures('daylight').source && share.value === '', 'taken away');
      await country.set('XX'); root.replaceChildren(rulesetsCard({}));
      assert.ok(q('[data-rulesets-subject="fire"] [data-rulesets-none]').textContent.includes(t('country.XX')) && !root.querySelector('[data-rulesets-subject="fire"] a'), 'no rules, and not another country\'s');
    } finally { root.remove(); }
    return 'ok';
  }), 60000);

  test('rulesets: Regler med paragraf tries the rules of the country, and in another it measures the same and tries nothing (P-1531)', async (assert) => keeping(async () => {
    const t = D.t; await D.ensure(['kontrollera']); const lib = D.require('data/rule-library'); const tables = D.require('data/rule-tables');
    await country.set('SE'); assert.deepEqual(lib.inEffect().map((r) => r.id), lib.RULES.map((r) => r.id), 'every rule in Sweden, in its order'); assert.ok(lib.inEffect().every((r) => !r.bare));
    for (const r of tables.BARE) assert.ok(D.require('ui/i18n').has('rulelib.bare.' + r.id) && r.max === undefined && r.min === undefined && !r.regulation, r.id + ': a name and no limit');
    const read = { doors: [{ guid: 'D1', label: 'a', width: 0.9, height: 2.1 }, { guid: 'D2', label: 'b', width: 0.6, height: 2.1 }, { guid: 'D3', label: 'c', width: null, height: null }], buildings: [{ guid: 'B', label: 'Hus', rise: 6, storeys: 3, lifts: 0, above: 3, below: 0, footprint: 100 }], lifts: [], ramps: [], stairs: [{ guid: 'S', label: 'T', headroom: 1.8, riser_height: 0.17, handrails: 1 }] };
    await country.set('XX'); const got = lib.evaluate(read); const width = got.find((r) => r.rule.id === 'door-width');
    assert.ok(got.every((r) => r.rule.bare && lib.reference(r.rule) === '' && ['measured', 'unknown', 'none'].includes(r.status)), 'nothing met and nothing failed');
    assert.deepEqual([width.items.map((x) => x.guid), width.counts], [['D2', 'D1', 'D3'], { unknown: 1, measured: 2 }], 'the least first, what lacks a measure last');
    const ops = D.require('data/ifc-ops'); const geometry = await D.ensure(['draw'], () => D.require('analysis/rule-geometry')); const real = [ops.ruleMeasuresOf, geometry.measure]; ops.ruleMeasuresOf = async () => read; geometry.measure = async () => ({});
    const ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house().text], 'hus.ifc'), { format: 'model' }, null, 'Hus'); const root = document.createElement('div'); document.body.appendChild(root);
    const wait = async (/** @type {() => any} */ fn, /** @type {string} */ label) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 6000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } };
    const make = () => { const el = D.require('ui/kinds/rules-card').card({ ui: { button: D.require('ui/basic').button } }, ds); root.replaceChildren(el); return el; };
    try {
      const dates = D.require('data/rule-dates'); const card = make(); await card.check.run(); await card.check.keep(); const has = (/** @type {string} */ sel) => !!card.querySelector(sel); const text = String(card.textContent);
      assert.ok(card.querySelector('[data-rules-rule="door-width"] [data-rules-counts]').textContent.startsWith(t('rulelib.count.measured', { n: 2, values: t('rulelib.value.between', { a: t('rulelib.value.metres', { v: '0,6' }), b: t('rulelib.value.metres', { v: '0,9' }) }) }).slice(0, 12)), text);
      assert.ok(text.includes(t('rulelib.help.plain')) && !/BFS|Boverket|§/.test(text) && !['[data-rules-ids]', '[data-rules-points]', '[data-rules-show]', '[data-fireclass]', '[data-rules-guards]'].some(has), 'nothing Swedish in it: ' + text.slice(0, 400));
      const row = (await D.require('docgen/model-quality').summary(ds.id)).rows.find((r) => r.id === 'rules'); assert.ok(row.state === 'measured' && row.text.includes(t('country.XX')) && !row.text.includes(t('modelquality.clean')), 'not told as without findings: ' + row.text);
      for (const text of [t('inventory.inspector.limits.plain')]) assert.ok(!/klimatdeklaration|climate declaration/i.test(text), text);
      await country.set('SE'); const swedish = make(); await swedish.check.ready; assert.ok(!swedish.querySelector('[data-rules-rule]') && swedish.querySelector('[data-rules-ids]'), 'the measures from the Faroes are not shown as Sweden\'s answer');
      await swedish.check.run(); assert.equal(swedish.querySelector('[data-rules-rule="door-passage"]').getAttribute('data-rules-status'), 'fail', 'Sweden\'s rules as before'); assert.ok(swedish.querySelector('[data-fireclass]'));
      // The case's day (P-1533): a day the new rules do not hold is warned of, until the older ones are chosen.
      assert.ok(!card.querySelector('[data-rule-editions]'), 'no Swedish day abroad'); await dates.setDay(ds.id, '2025-05-01'); const early = make();
      await wait(() => early.querySelector('[data-rule-other="bfs2024"]'), 'the rules of 2025 are not the case\'s'); await choice.chooseTogether('bbr'); const right = make(); await wait(() => right.querySelector('[data-rule-editions="bbr"]'), 'the editions of the day'); assert.ok(!right.querySelector('[data-rule-other]'), 'BBR holds then');
      // Only the fire rules are the older ones: the line names them, not the whole tool (K50).
      await choice.restore({}); await choice.choose('fire', 'se-fire-bbr'); await dates.setDay(ds.id, '2026-12-01'); const mixed = make(); const other = await wait(() => mixed.querySelector('[data-rule-other="bbr"]'), 'the older fire rules are told');
      assert.ok(other.textContent.includes(t('rulesets.s.fire')) && other.textContent.includes(choice.current('fire').set.name) && !other.textContent.includes(t('rulesets.s.access')), other.textContent); assert.equal(mixed.querySelectorAll('[data-rule-other]').length, 1);
    } finally { [ops.ruleMeasuresOf, geometry.measure] = real; root.remove(); await D.require('data/datasets').remove(ds.id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }), 120000);

  test('rulesets: BBR 30 is tried for an older case, its advice left to the person, and Sweden without a choice counts as before (P-1548)', async (assert) => keeping(async () => {
    const t = D.t; await D.ensure(['kontrollera', 'analysera']); const lib = D.require('data/rule-library'); const tables = D.require('data/rule-tables'); const a = D.require('analysis/building-analysis');
    await country.set('SE'); const now = () => [a.escapeLimit('2C', true), a.escapeLimit('1', false), a.airNeed('dwelling', 10, 2), a.ownTarget(), lib.inEffect().length]; const before = now(); assert.deepEqual(before, [30, 45, 8, undefined, lib.RULES.length]);
    const older = tables.TABLES.SE.filter((r) => r.tells); const has = D.require('ui/i18n').has;
    for (const r of older) assert.ok(has('rulelib.bare.' + r.tells) && (!r.cond || has('rulelib.cond.' + r.cond)) && r.quote.length > 10 && /^\d-\d+$/.test(r.paragraph) && (!r.advice || r.soft) && !/rulelib\./.test(lib.titleOf(r) + lib.helpOf(r)), r.id + ': ' + lib.titleOf(r));
    assert.equal(new Set(tables.TABLES.SE.map((r) => r.id)).size, tables.TABLES.SE.length, 'an id for one rule');
    await choice.chooseTogether('bbr'); assert.deepEqual(choice.apart(rulesets.of('se-fire-bbr')), []); assert.deepEqual(now(), [30, 45, 3.5, '', older.length], 'no flow per person and no time for rooms in BBR');
    const doors = [{ guid: 'D', label: '', width: 0.7, height: 1.9 }]; const got = lib.evaluate({ doors }); const of = (/** @type {string} */ id) => got.find((r) => r.rule.id === id);
    assert.deepEqual([of('bbr-door-width').status, of('bbr-door-height').status, lib.reference(of('bbr-door-width').rule)], ['warn', 'fail', 'BFS 2011:6 avsnitt 3:143'], 'advice is to judge, a binding rule fails');
    assert.ok(lib.titleOf(of('bbr-stair-riser').rule).startsWith(t('rulelib.bare.stair-openings')), 'the limit is the opening\'s, not the riser\'s');
    assert.ok(lib.titleOf(of('bbr-door-width').rule).includes(t('rulelib.bare.door-width')) && lib.helpOf(of('bbr-door-width').rule).startsWith(t('rulelib.advice')));
    const ref = lib.requirementOf(of('bbr-door-height').rule); assert.deepEqual([ref.id, lib.ruleFor(ref, of('bbr-door-height').rule.quote).id], ['BFS2024-5', 'bbr-door-height'], 'a control point finds its rule again');
    const ids = lib.toIds({ rules: lib.inEffect() }); assert.ok(ids.includes('bbr-door-height') && ids.includes('bbr-ramp-slope') && !ids.includes('bbr-door-width'), 'advice is no requirement in an IDS file');
    // Daylight: BBR has a factor at a point and no share of the area, so nothing is said to meet or miss a half.
    const ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house().text], 'hus.ifc'), { format: 'model' }, null, 'Hus');
    try {
      const least = async () => { const g = await a.run(ds.id, 'daylight', Object.assign({}, a.DEFAULTS)); return [g.least, g.factor]; };
      assert.deepEqual(await least(), [null, 1], 'BBR 30'); await choice.restore({}); assert.deepEqual(await least(), [0.5, 1], 'BFS 2024:8 as before');
    } finally { await D.require('data/datasets').remove(ds.id, { permanent: true }).catch(() => {}); }
    assert.deepEqual(now(), before, 'and as before without a choice'); return 'ok';
  }), 60000);

  test('rulesets: BBR 5:22 gives the building class by the occupancy class, and 7:21d the times of stairwells and corridors (P-1588, P-1589)', async (assert) => keeping(async () => {
    const t = D.t; await D.ensure(['kontrollera', 'analysera']); const fire = D.require('data/fire-class'); const a = D.require('analysis/building-analysis');
    const cls = (/** @type {any} */ b) => { const c = fire.classifyOlder(b); return c.cls === null ? c.needs.join() : c.label; };
    const table = [[{ above: 17 }, 'Br0'], [{ above: 1, occupancy: '5D' }, 'Br0'], [{ above: null, occupancy: '1' }, 'above'], [{ above: 2 }, 'occupancy'], [{ above: 16, occupancy: '1' }, 'Br1'], [{ above: 3, occupancy: '3' }, 'Br1'], [{ above: 3, kind: 'house' }, 'Br2'], [{ above: 4, kind: 'house' }, 'Br1'],
      [{ above: 2, occupancy: '5A' }, 'Br1'], [{ above: 2, occupancy: '1' }, 'area'], [{ above: 2, occupancy: '1', area: 200 }, 'Br3'], [{ above: 2, occupancy: '1', area: 201 }, 'Br2'], [{ above: 2, occupancy: '1', area: 900, walled: true }, 'Br3'], [{ above: 2, occupancy: '3', attic: true, area: 90 }, 'Br2'], [{ above: 3, entresols: 1, occupancy: '4', area: 90 }, 'Br1'],
      [{ above: 1, occupancy: '2B' }, 'place'], [{ above: 1, occupancy: '2B', place: 'ground' }, 'Br2'], [{ above: 2, occupancy: '2B', place: 'upper' }, 'people'], [{ above: 2, occupancy: '2B', place: 'upper', people: 1000 }, 'Br1'], [{ above: 2, occupancy: '2B', place: 'upper', people: 1001 }, 'Br0'],
      [{ above: 1, occupancy: '2C', place: 'ground', people: 601 }, 'Br0'], [{ above: 2, occupancy: '2C', place: 'ground', people: 600 }, 'Br2'], [{ above: 1, occupancy: '5B' }, 'Br2'], [{ above: 1, occupancy: '2A' }, 'Br3']];
    for (const [b, want] of table) assert.equal(cls(b), want, JSON.stringify(b));
    const ill = fire.classifyOlder({ above: 1, occupancy: '5C' }); assert.deepEqual([ill.label, ill.note, fire.reference(ill)], ['Br2', 'large', 'BFS 2011:6 avsnitt 5:22'], 'how large is for a person');
    assert.deepEqual([fire.classOf({ above: 17, below: 0 }, 'bbr').label, fire.classOf({ above: 17, below: 0 }, 'bfs2024').label, fire.classOf({ above: 17, below: 0 }).label], ['Br0', 'Br1', 'Br1'], 'each edition by its own');
    await country.set('SE'); const ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house().text], 'hus.ifc'), { format: 'model' }, null, 'Hus'); const areas = D.require('analysis/areas'); const real = areas.areasOf; const host = document.createElement('div'); document.body.appendChild(host);
    const ops = D.require('data/ifc-ops'); const geometry = await D.ensure(['draw'], () => D.require('analysis/rule-geometry')); const kept = [ops.ruleMeasuresOf, geometry.measure];
    try {
      const v = Object.assign({}, a.DEFAULTS, { alphaFloor: '0.02', alphaCeiling: '0.02', alphaWall: '0.02' }); const plain = await a.run(ds.id, 'reverberation', v); assert.ok(!plain.halls && !a.tableOf(plain, t).columns.some((c) => c.name === 'hogst_s'), 'the new rules have no such times: the table as before');
      areas.areasOf = async (/** @type {string} */ id) => { const got = await real(id); got.rooms.forEach((/** @type {any} */ r, /** @type {number} */ i) => { r.longName = ['Trapphus', 'Korridor', 'Kontor'][i] || r.longName; }); return got; };
      await choice.chooseTogether('bbr'); const got = await a.run(ds.id, 'reverberation', Object.assign({}, v, { target: '' })); assert.deepEqual(got.rooms.slice(0, 3).map((r) => r.most), [1.5, 1, null], 'by the room\'s name');
      const near = (/** @type {number} */ x, /** @type {number} */ y) => Math.abs(x - y) < 1e-9; assert.ok(near(got.rooms[0].need, 0.161 * got.rooms[0].volume / 1.5) && got.rooms[2].need === null, 'the absorption the time asks for');
      const rows = a.tableOf(got, t).rows; assert.deepEqual([rows[0].slice(-2), rows[2].slice(-2)], [[1.5, t('banalys.time.over')], [null, '']], 'bare surfaces ring too long'); const note = a.noteOf(got, t, String); assert.ok(note.includes(t('banalys.halls', { over: 2, n: 2 })) && note.includes(t('banalys.halls.only')), note);
      // The card asks for the occupancy class, and for the hall's place and people only where they decide.
      ops.ruleMeasuresOf = async () => ({ buildings: [{ guid: 'B', label: 'Hus', rise: 3, storeys: 2, lifts: 0, above: 2, below: 0, footprint: 150 }] }); geometry.measure = async () => ({});
      const card = D.require('ui/kinds/rules-card').card({ ui: { button: D.require('ui/basic').button } }, ds); host.appendChild(card); await card.check.run(); const at = (/** @type {string} */ x) => /** @type {any} */ (card.querySelector(x)); const field = (/** @type {string} */ x) => at(`[data-fireclass-field="${x}"]`);
      assert.ok(at('[data-fireclass-needs="occupancy"]') && !field('place') && !field('below') && !field('topNoStay') && at('[data-fireclass]').textContent.includes('5:22') && !at('[data-fireclass]').textContent.includes('2024:7'), 'asked for first');
      const say = (/** @type {string} */ x, /** @type {string} */ value) => { const el = field(x); el.value = value; el.dispatchEvent(new Event('change')); }; say('occupancy', '2B'); assert.ok(at('[data-fireclass-needs="place"]') && field('people')); say('place', 'upper'); say('people', '400');
      assert.ok(at('[data-fireclass-class="Br1"]') && !/fireclass\./.test(card.textContent), card.textContent.slice(0, 300));
    } finally { areas.areasOf = real; [ops.ruleMeasuresOf, geometry.measure] = kept; host.remove(); await D.require('data/datasets').remove(ds.id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }), 60000);

  test('rulesets: daylight in Finland rests on 631/2024, and a project pending when it came may keep 1008/2017 (P-1764)', async (assert) => keeping(async () => {
    await country.set('FI'); const now = choice.current('daylight'); const old = /** @type {any} */ (rulesets.of('fi-daylight-1008-2017'));
    assert.deepEqual([now.set.id, now.chosen, now.set.acts[0].from], ['fi-daylight-631-2024', false, '2025-01-01']);
    assert.deepEqual([choice.current('daylight', '2024-12-31').set.id, choice.current('daylight', '2025-01-01').set.id], ['fi-daylight-1008-2017', 'fi-daylight-631-2024'], 'one each day');
    assert.deepEqual([rulesets.valuesOf('fi-daylight-631-2024').glass, old.values.glass], [0.1, 0.1], 'the same tenth');
    assert.ok(old.cases === 'fi1008' && D.require('ui/i18n').has('rulesets.cases.fi1008') && choice.options('daylight').includes(old), 'the older one can still be chosen');
    return 'ok';
  }));

  test('rulesets: the longest way to an exit in Finland and Iceland, said only where it holds however it is counted (P-1629)', async (assert) => keeping(async () => {
    await D.ensure(['analysera']); const a = D.require('analysis/building-analysis'); const t = D.t; const { has } = D.require('ui/i18n');
    const way = (/** @type {number} */ distance, /** @type {number} */ level = 0) => ({ distance, level });
    await country.set('FI'); const fi = rulesets.valuesOf('fi-fire-1007-2017');
    assert.deepEqual(a.occupancies(), ['fi.care', 'fi.lodging', 'fi.one', 'fi.other']); assert.ok(a.byProtection());
    assert.deepEqual([['fi.one', 2, 12], ['fi.care', 1, 12], ['fi.lodging', 0, 12], ['fi.lodging', 1, null], ['fi.lodging', 1, 6.5], ['fi.lodging', 2, 10], ['fi.other', 0, null], ['fi.other', 1, 2.5], ['fi.other', 2, 20]].map(([o, p, height]) => a.escapeLimit(o, p, height)), [30, 30, 30, 40, 45, 60, 45, 50, 70], 'table 10');
    const said = (/** @type {any} */ r, /** @type {number} */ limit, /** @type {string} */ o, /** @type {any} */ v) => a.wayVerdict(r, limit, o, v.way, v.level);
    assert.deepEqual([said(way(22), 45, 'fi.other', fi), said(way(23), 45, 'fi.other', fi), said(way(63), 45, 'fi.other', fi), said(way(64), 45, 'fi.other', fi), said(way(5, 3), 45, 'fi.other', fi)], ['within', 'judge', 'judge', 'over', 'within'], 'twice at most, and a root of two shorter at best');
    // A level difference by four times its height, which is usual but not in the decree (P-1765): within by it, never too far by it alone.
    assert.deepEqual([[way(10, 3), 45, 'fi.other'], [way(11, 3), 45, 'fi.other'], [way(18, 3), 30, 'fi.one'], [way(19, 3), 30, 'fi.one'], [way(20, 30), 30, 'fi.one'], [way(64, 3), 45, 'fi.other']].map(([r, limit, o]) => said(r, /** @type {number} */ (limit), /** @type {string} */ (o), fi)), ['within', 'judge', 'within', 'judge', 'judge', 'over'], 'a level difference');
    assert.equal(a.wayVerdict(way(5, 3), 45, 'fi.other', fi.way), 'judge', 'without a factor a stair is for a person');
    assert.deepEqual([said(way(30), 30, 'fi.one', fi), said(way(45), 30, 'fi.one', fi), said(way(52), 30, 'fi.one', fi)], ['within', 'judge', 'over'], 'one exit has nothing in common; a fifth more on the ground');
    await country.set('IS'); const is = rulesets.valuesOf('is-fire-112-2012');
    assert.deepEqual([a.occupancies(), a.byProtection(), a.escapeLimit('is.known', false), a.escapeLimit('is.many', true)], [['is.clear', 'is.danger', 'is.known', 'is.many'], false, 45, 39], 'table 9.04');
    assert.deepEqual([said(way(15), 30, 'is.many', is), said(way(16), 30, 'is.many', is), said(way(20, 3), 30, 'is.many', is)], ['within', 'judge', 'guide'], 'a stair by four times its height; a guide value is not the rule');
    await country.set('SE'); assert.deepEqual([a.wayVerdict(way(44), 45, '1', undefined), a.wayVerdict(way(40, 3), 45, '1', undefined)], ['within', 'over'], 'Sweden as before');
    const ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house().text], 'hus.ifc'), { format: 'model' }, null, 'Utrymningshus');
    try {
      for (const [code, occupancy, field] of [['FI', 'fi.other', 'protection'], ['IS', 'is.known', 'sprinkler']]) {
        await country.set(code); const got = await a.run(ds.id, 'escape', Object.assign({}, a.DEFAULTS, { occupancy })); const note = a.noteOf(got, t, (/** @type {any} */ x) => String(x)); const table = a.tableOf(got, t); const at = table.columns.findIndex((c) => c.name === 'bedomning');
        assert.ok(got.limit === 45 && note.includes(code === 'FI' ? '848/2017' : '9.5.6') && !/BFS|25 m²|banalys\.|undefined/.test(note) && !note.includes(t('banalys.method.escape')), note);
        assert.ok(table.rows.some((r) => r[at] === t('banalys.escape.within')) && table.rows.every((r) => !/^banalys/.test(String(r[at]))), JSON.stringify(table.rows.map((r) => r[at])));
        const panel = D.require('ui/analysis/building-panel').create({ refresh: () => {}, redraw: () => {} }); panel.setKind('escape'); const host = document.createElement('div'); document.body.append(host); host.append(...(await panel.fields(ds)));
        const kind = host.querySelector('[data-building-occupancy]'); assert.ok(kind && host.querySelector(`[data-building-${field}]`) && !!host.querySelector('[data-building-roomheight]') === (code === 'FI'), code + ': its own fields'); host.remove();
      }
      for (const o of Object.keys(fi.escape).concat(Object.keys(is.escape))) assert.ok(has('banalys.occupancy.' + o), o);
    } finally { await D.require('data/datasets').remove(ds.id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }), 60000);

  test('rulesets: Norway, Denmark, Finland, Iceland, Åland, the Faroe Islands and Greenland are tried by their own rules, each with the words it rests on (P-1504)', async (assert) => keeping(async () => {
    const t = D.t; const has = D.require('ui/i18n').has; await D.ensure(['kontrollera', 'analysera']); const lib = D.require('data/rule-library'); const tables = D.require('data/rule-tables'); const a = D.require('analysis/building-analysis'); const energy = D.require('analysis/energy');
    const measures = Object.keys(tables.MEASURED); const codes = ['NO', 'DK', 'FI', 'IS', 'AX', 'FO', 'GL'];
    for (const code of codes) {
      await country.set(code); const rules = lib.inEffect().filter((r) => !r.bare); assert.ok(rules.length > 9 && rules.length === tables.TABLES[code].length, code + ': all in effect'); assert.equal(new Set(rules.map((r) => r.id)).size, rules.length, code + ': an id for one rule');
      for (const r of rules) {
        const s = rulesets.of(r.set); const words = lib.titleOf(r) + lib.helpOf(r); const got = await lib.verify(r);
        assert.ok(measures.includes(r.tells) && r.measure && r.unit && s.country === code && s.subject === r.subject && (r.min !== undefined) !== (r.max !== undefined) && !/rulelib\.|undefined|NaN/.test(words), r.id + ': ' + words);
        assert.ok((!r.cond || has('rulelib.cond.' + r.cond)) && (r.advice === 'refer' ? r.quote === '' : r.quote.length > 10) && got.kept && got.section.text === r.quote && got.section.link.startsWith('https://') && lib.reference(r).startsWith(r.regulation.forfattning), r.id + ': its words and where they stand, without the network');
        // The strictest case is never looser than the one no case goes past.
        assert.ok(r.judge === undefined || (r.min === undefined ? r.judge <= r.max : r.judge >= r.min), r.id + ': judge');
      }
      assert.ok(!rules.some((r) => /BFS|BBR/.test(lib.reference(r))) && lib.toIds({ rules }).includes('<'), code + ': nothing Swedish');
    }
    const verdicts = async (/** @type {string} */ code, /** @type {any} */ read, /** @type {string[]} */ ids) => { await country.set(code); const got = lib.evaluate(read); return ids.map((id) => got.find((r) => r.rule.id === id).status); };
    const stair = (/** @type {number} */ headroom, /** @type {number} */ riser) => ({ stairs: [{ guid: 'S', label: '', headroom, riser_height: riser, handrails: 1 }] }); const guards = { guards: [{ guid: 'G', label: '', height: 1.05, fall: 8, opening: 0.095, gap: 0.03 }] };
    assert.deepEqual([await verdicts('NO', stair(2.05, 0.18), ['no-stair-headroom', 'no-stair-handrails']), await verdicts('NO', stair(1.9, 0.18), ['no-stair-headroom'])], [['warn', 'warn'], ['fail']], '2.0 m in a dwelling, 2.1 m in the rest');
    assert.deepEqual(await verdicts('FI', stair(2.2, 0.23), ['fi-stair-headroom', 'fi-stair-riser', 'fi-stair-openings']), ['ok', 'fail', 'warn']);
    assert.deepEqual(await verdicts('DK', stair(2.05, 0.19), ['dk-stair-headroom', 'dk-stair-riser']), ['warn', 'warn'], 'a way to meet the rule, not the rule');
    assert.deepEqual([await verdicts('NO', guards, ['no-guard-height', 'no-guard-height-10', 'no-guard-openings']), await verdicts('FI', guards, ['fi-guard-height', 'fi-guard-height-6']), await verdicts('IS', guards, ['is-guard-openings'])], [['ok', 'none', 'ok'], ['ok', 'warn'], ['warn']], 'by the fall, and by the country');
    assert.deepEqual(await verdicts('AX', { doors: [{ guid: 'D', label: '', width: 0.9, height: 1.95 }], buildings: [{ guid: 'B', label: '', storeys: 11, lifts: 1 }] }, ['ax-door-height', 'ax-lifts', 'ax-lifts-tall']), ['fail', 'ok', 'fail']);
    assert.deepEqual(await verdicts('GL', { stairs: [{ guid: 'S', label: '', headroom: 1.95, riser_height: 0.17, handrails: 1 }], windows: [{ guid: 'W', label: '', width: 1.2, height: 0.55, sum: 1.75, sill: 1, exit: 1 }] }, ['gl-stair-headroom', 'gl-stair-riser', 'gl-stair-handrails', 'gl-escape-window', 'gl-escape-sill']), ['warn', 'ok', 'warn', 'warn', 'ok'], 'a low window may do near the ground');
    // Rooms, dwellings, buildings and the rescue service's places (P-1766).
    const rooms = { stays: [{ guid: 'R', label: '', height: 2.3, floor: 6, sill: 1.1, free: 5, living: 1 }, { guid: 'B', label: '', height: 2.5, floor: 9, sill: 1.1, free: 60, living: 0 }], homes: [{ guid: 'H', label: '', area: 60, store: 3 }], gaps: [{ guid: 'G', label: '', distance: 6 }], storeyheights: [{ guid: 'V', label: '', height: 2.8 }],
      windows: [{ guid: 'W', label: '', exit: 1, width: 1, height: 1, sum: 2, sill: 0.5, rise: 11 }], roads: [{ guid: 'V', label: '', width: 2.5, slope: 0.12 }], ladders: [{ guid: 'L', label: '', short: 6, long: 10, slope: 0.02 }], rescue: [{ guid: 'D', label: '', distance: 70 }] };
    assert.deepEqual(await verdicts('NO', rooms, ['no-room-height', 'no-home-store', 'no-home-store-50', 'no-view-sill', 'no-building-gap', 'no-escape-rise']), ['warn', 'ok', 'warn', 'warn', 'warn', 'warn']);
    assert.deepEqual(await verdicts('FI', rooms, ['fi-room-height', 'fi-room-area', 'fi-window-free', 'fi-home-area', 'fi-storey-height', 'fi-building-gap']), ['warn', 'warn', 'warn', 'ok', 'warn', 'warn']);
    assert.deepEqual(await verdicts('DK', rooms, ['dk-escape-rise', 'dk-building-gap', 'dk-rescue-distance', 'dk-road-width', 'dk-road-slope', 'dk-ladder-area', 'dk-ladder-slope']), ['warn', 'warn', 'warn', 'warn', 'warn', 'warn', 'ok']);
    assert.ok(lib.titleOf(tables.TABLES.FI.find((r) => r.id === 'fi-room-area')).includes(t('rulelib.value.area', { v: '7' })), 'an area in square metres');
    // The figures of the calculations, in the app's units.
    const r1 = (/** @type {number|null} */ x) => (x === null ? null : Math.round(x * 10) / 10); const flows = [];
    for (const code of codes) { await country.set(code); flows.push([code, r1(a.airNeed('dwelling', 100, 2)), r1(a.airNeed('work', 100, 4)), a.escapeLimit('1', false)]); }
    assert.deepEqual(flows, [['NO', 33.3, 98.3, null], ['DK', 30, null, null], ['FI', 35, 35, null], ['IS', 30, 70, null], ['AX', 35, null, 45], ['FO', 30, null, null], ['GL', 35, null, null]], 'l/s for 100 m², and the longest way');
    const ways = []; for (const code of ['NO', 'DK', 'FO', 'GL']) { await country.set(code); ways.push([code, a.occupancies().map((o) => a.escapeLimit(o, true)).join(' '), a.sprinklers()]); assert.ok(a.occupancies().every((o) => has('banalys.occupancy.' + o)), code); }
    assert.deepEqual(ways, [['NO', '50 50 30 30 25', false], ['DK', '30 45 60', false], ['FO', '25', false], ['GL', '25', false]], 'by the country\'s own classes, and no more for sprinklers');
    const env = { unknown: 0, elements: [{ part: 'wall', area: 10, u: 0.25 }] }; const parts = [];
    for (const code of codes) { await country.set(code); const x = energy.summary(env, 'bfs2026', 'multi', 0); parts.push([code, x.limit, x.verdict, x.parts[0].alter, x.parts[0].alterOk]); if (code !== 'FI') assert.ok(has('energy.country.' + code), code); }
    assert.deepEqual(parts, [['NO', null, 'measured', 0.22, false], ['DK', null, 'measured', 0.3, true], ['FI', null, 'measured', null, null], ['IS', null, 'measured', 0.4, true], ['AX', 0.4, 'pass', 0.18, false], ['FO', null, 'measured', 0.3, true], ['GL', null, 'measured', 0.3, null]], 'each part by the country\'s own');
    const ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house().text], 'hus.ifc'), { format: 'model' }, null, 'Hus');
    try {
      await country.set('DK'); const got = await a.run(ds.id, 'daylight', Object.assign({}, a.DEFAULTS)); assert.ok(got.counts.light === 0.75 && a.tableOf(got, t).columns.some((c) => c.name === 'glas_raknat_m2') && a.noteOf(got, t, String).includes(t('banalys.daylight.counts', { shaded: String(got.shaded) })), 'the glass as the guidance counts it'); assert.deepEqual([got.pane, got.least], [0.1, null], 'a share of the floor in glass, and no daylight factor to meet'); assert.ok(a.noteOf(got, t, String).includes('BR18 § 379') && !/BFS/.test(a.noteOf(got, t, String)));
      // The house with windows: 1 m² in the ground floor's outer wall, three quarters of it glass that lets 0.6 through.
      const lit2 = await D.require('io/import').run(new File([D.require('tests/house-fixture').house({ windows: true }).text], 'hus.ifc'), { format: 'model' }, null, 'Hus med fönster');
      try { const seen = await a.run(lit2.id, 'daylight', Object.assign({}, a.DEFAULTS, { tau: '0.60' })); const one = seen.rooms.find((r) => r.name === 'Rum 1'); assert.ok(Math.abs(one.counted - 0.75 * 0.6 / 0.75) < 0.02, 'the pane by the light it lets through: ' + one.counted); } finally { await D.require('data/datasets').remove(lit2.id, { permanent: true }).catch(() => {}); }
      await country.set('NO'); const lit = await a.run(ds.id, 'daylight', Object.assign({}, a.DEFAULTS, { tau: '0.70' })); assert.ok(lit.mean === 2 && Math.abs(lit.clear - 0.1) < 1e-9 && lit.pane === null); const told = a.noteOf(lit, t, String); assert.ok(told.includes(t('rulesets.basis.guide')) && told.includes('Veiledning til TEK17 § 13-7') && told.includes(t('banalys.daylight.mean', { low: 'X' }).split('{')[0].split('X')[1].slice(0, 8)), told);
      const far = await a.run(ds.id, 'escape', Object.assign({}, a.DEFAULTS, { occupancy: 'NO3' })); const way = a.noteOf(far, t, String); assert.ok(far.limit === 30 && far.steep === 1 && way.includes(t('banalys.escape.limit.along', { limit: '30' })) && way.includes(t('rulesets.basis.guide')) && !/BFS|25 m²/.test(way), way);
      await country.set('FO'); const work = a.noteOf(await a.run(ds.id, 'daylight', Object.assign({}, a.DEFAULTS)), t, String); assert.ok(work.includes('BK17') && work.includes(t('rulesets.basis.guide')), work);
      await country.set('XX'); assert.ok(a.noteOf(await a.run(ds.id, 'escape', Object.assign({}, a.DEFAULTS)), t, String).includes(t('rulesets.basis.none', { subject: t('rulesets.s.fire').toLowerCase(), country: t('country.XX') })), 'no longest way where the app has no rules');
    } finally { await D.require('data/datasets').remove(ds.id, { permanent: true }).catch(() => {}); }
    await country.set('SE'); assert.ok(lib.inEffect().every((r) => !r.foreign) && lib.inEffect().length === lib.RULES.length, 'Sweden as before'); return 'ok';
  }), 60000);

  test('rulesets: the AI tries and reads the rules of the workspace\'s country, and nothing is fetched (P-1669)', async (assert) => keeping(async () => {
    await D.ensure(['kontrollera', 'ai']); const tools = D.require('ai/model-tools'); const lib = D.require('data/rule-library'); const read = (a) => tools.call('none', 'read_section', Object.assign({ rule: null, regulation: null, paragraph: null }, a));
    const bfs = D.require('api/bfs'); const section = bfs.section; bfs.section = async () => { throw new Error('fetched'); };
    try {
      for (const code of ['NO', 'DK', 'FI', 'IS', 'AX', 'FO', 'GL']) {
        await country.set(code); assert.ok(tools.offered().some((x) => x.name === 'check_rules'), code);
        for (const rule of lib.inEffect().filter((r) => !r.bare)) { const got = await read({ rule: rule.id }); assert.ok(got.country === code && got.sections.length === 1 && got.sections[0].link.startsWith('https://') && (rule.advice === 'refer' ? got.sections[0].text === null : got.sections[0].text === rule.quote), JSON.stringify(got)); }
      }
      await country.set('NO'); let got = await read({ regulation: 'TEK17', paragraph: '§ 12-13' }); assert.ok(got.sections.length >= 2 && got.sections.every((x) => /§ 12-13\b/.test(x.reference)), JSON.stringify(got));
      got = await read({ regulation: 'TEK17', paragraph: '12-1' }); assert.ok(got.error && got.error.includes('no-door-width') && got.links.length, '12-1 is not 12-13: ' + JSON.stringify(got).slice(0, 200)); got = await read({ rule: 'ramp-slope' }); assert.ok(got.error && !/BFS/.test(got.error), 'Sweden\'s rules are not Norway\'s');
      await country.set('FO'); got = await read({ regulation: 'BK17', paragraph: 'kap. 3.3.3' }); assert.ok(got.sections && got.sections.some((x) => x.rule === 'fo-door-width'), 'without its stk.: ' + JSON.stringify(got).slice(0, 300));
      await country.set('XX'); assert.ok(!tools.offered().some((x) => x.name === 'check_rules' || x.name === 'read_section'), 'none where the app has no rules');
    } finally { bfs.section = section; }
    return 'ok';
  }));

  test('rulesets: another country\'s rules give control points, and the control plan leaves out what only Swedish law asks (P-1642)', async (assert) => keeping(async () => {
    const t = D.t; await D.ensure(['kontrollera', 'export']); const lib = D.require('data/rule-library'); const plan = D.require('data/control-plan'); const ops = D.require('data/ifc-ops'); const geometry = await D.ensure(['draw'], () => D.require('analysis/rule-geometry')); const kept = [ops.ruleMeasuresOf, geometry.measure];
    const ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house().text], 'hus.ifc'), { format: 'model' }, null, 'Hus'); const host = document.createElement('div'); document.body.appendChild(host);
    ops.ruleMeasuresOf = async () => ({ doors: [{ guid: 'D1', label: 'a', width: 0.7, height: 1.9 }], windows: [{ guid: 'W1', label: 'b', width: 0.6, height: 1, sum: 1.6, sill: 1.1, exit: 1 }], ramps: [{ guid: 'R1', label: 'c', slope: 0.1 }], doorstairs: [{ guid: 'D1', label: 'a', distance: 0.2 }] }); geometry.measure = async () => ({});
    try {
      await country.set('NO'); const card = D.require('ui/kinds/rules-card').card({ ui: { button: D.require('ui/basic').button } }, ds); host.replaceChildren(card); await card.check.run();
      const press = card.querySelector('[data-rules-points]'); assert.equal((press.querySelector('button') || press).getAttribute('data-tip'), t('rulelib.points.hint.country'), 'without Boverket\'s name'); const results = lib.evaluate(await ops.ruleMeasuresOf());
      const found = results.filter((r) => r.items.length).map((r) => r.rule.id); assert.ok(['no-ramp-slope', 'no-door-width', 'no-door-height', 'no-escape-window', 'no-escape-sill'].every((id) => found.includes(id)), found.join(' '));
      assert.equal(await plan.fromRules(ds.id, results), found.length); assert.equal(await plan.fromRules(ds.id, results), 0, 'one each, also where two rest on one section and have no words of their own');
      const points = await plan.list(ds.id); const of = (/** @type {string} */ id) => points.find((p) => p.requirementRef.rule === id); const door = of('no-door-width'); const sill = of('no-escape-sill');
      assert.deepEqual([door.requirement, door.requirementRef.link.slice(0, 19), door.properties, door.elements], ['TEK17 § 12-13', 'https://lovdata.no/', [], ['D1']]); assert.ok(door.requirementText.includes('0,76 m') && sill.requirement === 'Veiledning til TEK17 § 11-13' && sill.requirementText.includes(t('rulelib.unquoted')), sill.requirementText);
      const topic = JSON.stringify(plan.topicOf(door, null, points)); assert.ok(topic.includes('lovdata.no') && !/[Bb]overket/.test(topic), topic);
      const facts = await plan.info(ds.id); const codes = Array.from(new Set(plan.check(points, facts, undefined, false).map((f) => f.code))); assert.deepEqual(codes, ['who'], 'who checks is asked for, and no notice, visit, official or risk assessment'); assert.ok(plan.check(points, facts).some((f) => f.code === 'noka'), 'as before in Sweden');
      const el = D.require('ui/kinds/control-plan').card({ ui: { button: D.require('ui/basic').button }, store: { get: () => ({}), set: () => {} }, shell: { log: () => {} } }, ds); host.replaceChildren(el); await el.refresh();
      const has = (/** @type {string} */ sel) => !!host.querySelector(sel); assert.ok(has('[data-control-list]') && has('[data-control-new]') && has('[data-control-ids]') && has('[data-control-bcf]'), 'the plan itself');
      assert.ok(!['[data-control-facts]', '[data-control-waste]', '[data-control-add]', '[data-control-doc]', '[data-control-bfs]', '[data-bfs-source]'].some(has) && !/[Bb]overket|PBL/.test(host.textContent), 'nothing Swedish: ' + host.textContent.slice(0, 300)); assert.ok(host.querySelector('[data-control-source] a').href.startsWith('https://'));
      const file = await (await D.require('io/exporters/control-plan-ifc').toIfc(ds.id)).text(); assert.ok(/IFCMETRIC\('no-door-height',\$,\.HARD\./.test(file) && /IFCOBJECTIVE\('Veiledning til TEK17 [^']*',\$,\.ADVISORY\./.test(file), 'guidance is no hard requirement in IFC');
      await country.set('SE'); await el.refresh(); assert.ok(has('[data-control-facts]') && has('[data-control-waste]') && has('[data-control-add="notice"]') && has('[data-control-doc]'), 'Sweden as before');
    } finally { [ops.ruleMeasuresOf, geometry.measure] = kept; host.remove(); await D.require('data/datasets').remove(ds.id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }), 60000);

  test('rulesets: Greenland is tried by BR06, and told that BR24 is on its way (P-1686)', async (assert) => keeping(async () => {
    const t = D.t; await D.ensure(['kontrollera']); await country.set('GL'); const { rulesetsCard } = D.require('ui/settings/rulesets'); const el = rulesetsCard({}); const text = t('rulesets.coming.br24');
    const sets = rulesets.SETS.filter((s) => s.country === 'GL' && s.values); assert.ok(sets.length === 7 && sets.every((s) => s.coming === 'br24' && s.acts[0].url.startsWith('https://nalunaarutit.gl/')), 'every set says so');
    const said = (root) => Array.from(root.querySelectorAll('dm-kv')).filter((kv) => /** @type {any} */ (kv).items.some((x) => x.value === text)).length;
    assert.equal(said(el), 7, 'on the card of the rules'); const ds = /** @type {any} */ ({ id: 'none', kind: 'model' }); const card = (code) => country.set(code).then(() => D.require('ui/kinds/rules-card').card({ ui: { button: D.require('ui/basic').button } }, ds));
    assert.equal((await card('GL')).querySelector('[data-rules-coming]').textContent, text, 'and where the rules are tried'); assert.ok(!(await card('SE')).querySelector('[data-rules-coming]') && !(await card('FO')).querySelector('[data-rules-coming]'), 'nowhere else');
    return 'ok';
  }));

  test('rulesets: the packages take their names from the register (P-1501)', (assert) => {
    const line = (code) => { const c = country.of(code); return [c.area, c.classification.join('+'), c.heights].join('|'); };
    assert.deepEqual(['INT', 'SE', 'NO', 'DK', 'FI', 'IS', 'AX', 'FO', 'GL', 'DE'].map(line), ['||', 'SS 21054:2020|CoClass+BSAB 96|RH 2000', 'NS 3940:2012|NS 3451+TFM|NN2000', 'BR18 § 455|SB11+CCS|DVR90', 'Rakentamislaki 9 §|Talo 2000|N2000', 'ÍST 50||ISH2004', 'PBL 2 § 18 p.||', 'BK17 kap. 2.2||FVR09', 'BR06 kap. 2.4, 3.1||GVR2016', 'BauNVO §§ 19, 20|DIN 276|DHHN2016']);
  });
})();
