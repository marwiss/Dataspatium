// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Finland's heat loss, structural energy efficiency, emissions in use and altered buildings (P-1688; analysis/heat-loss,
 * analysis/energy-frame, ui/analysis/heat-loss-panel): the figures as 1010/2017, 868/2026 and 869/2026 give them, what is never judged,
 * and the views in Analysera's Energi, which other countries do not have.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (k, p) => D.t(k, p);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); } }
  const mod = (name) => D.ensure(['draw'], () => D.require(name));
  const r2 = (v) => (v === null ? null : Math.round(v * 100) / 100);
  const values = (id) => /** @type {any} */ (D.require('data/rulesets').valuesOf(id));
  const el = (part, area, u) => ({ id: 1, name: part, part, area, u }); const OLD = 'fi-energy-1010-2017'; const NEW = 'fi-energy-868-2026';
  const HOUSE = { unknown: 0, elements: [el('wall', 130, 0.15), el('window', 20, 0.9), el('door', 4, 1), el('roof', 80, 0.08), el('floor', 80, 0.12)] };
  const GIVEN = { space: 'warm', on: 'ground', floors: '160', storeys: '2', q50: '1', flow: '64', back: '70' };

  test('heat loss: the building against the reference of 1010/2017 and of 868/2026, and structural efficiency (P-1688)', async (assert) => {
    const f = await mod('analysis/heat-loss'); const at = (id, more = {}, env = HOUSE) => f.evaluate(values(id).loss, env, Object.assign({}, GIVEN, more)).lines; const short = (x) => [x.state, r2(x.total), r2(x.limit)];
    const [one] = at(OLD); assert.deepEqual([r2(one.own.envelope), r2(one.own.leak), r2(one.own.air), r2(one.ref.envelope), r2(one.ref.leak), r2(one.ref.air)], [57.5, 4.36, 23.04, 69.42, 8.72, 34.56], '24 m² of windows, 1 · 314 / (3 · 24), and 1.2 · 64 · (1 − 0.7)');
    assert.deepEqual([short(one), short(at(NEW)[0])], [['within', 84.9, 112.7], ['within', 84.9, 101.43]], 'the whole reference, and 90 % of it');
    assert.deepEqual([short(at(NEW, { back: '40' })[0]), short(at(OLD, { natural: true, back: '0' })[0])], [['over', 107.94, 101.43], ['within', 138.66, 154.94]], 'natural ventilation is held against no recovery');
    assert.deepEqual([r2(at(OLD, { timber: true })[0].ref.envelope), r2(at(OLD, { on: 'air' })[0].ref.envelope), r2(at(OLD, { on: 'crawl' })[0].ref.envelope)], [98.4, 63.82, 70.22], 'solid timber, and what the floor lies on');
    const cabin = at(NEW, { space: 'cabin', q50: '', flow: '', back: '', storeys: '' })[0]; assert.deepEqual([short(cabin), cabin.own.air], [['within', 57.5, 100.64], null], 'a holiday home by its envelope, and the whole of the reference'); assert.equal(at(NEW, { extension: true })[0].own.leak, null);
    const say = (more) => short(at(OLD, Object.assign({ structural: 'house', sfp: '1.4', heating: true }, more))[1]);
    assert.deepEqual([say({}), say({ back: '85' }), say({ back: '85', sfp: '1.6' }), say({ back: '85', heating: false }), say({ back: '85', structural: 'flats' })], [['over', 84.9, 77.82], ['within', 73.38, 77.82], ['over', 73.38, 77.82], ['missing', 73.38, 77.82], ['within', 73.38, 80.34]], '§ 33');
    return 'ok';
  });

  test('heat loss: nothing is judged while a figure is missing (P-1688)', async (assert) => {
    const f = await mod('analysis/heat-loss'); const rules = values(OLD).loss; const line = (env, more) => f.evaluate(rules, env, Object.assign({}, GIVEN, more)).lines[0];
    assert.deepEqual(['on', 'floors', 'storeys', 'q50', 'flow', 'back'].map((k) => { const x = line(HOUSE, { [k]: '' }); return x.state + x.missing.join(' '); }), ['on', 'floors', 'storeys', 'q50', 'flow', 'back'].map((k) => 'missing' + k));
    const plus = (x) => ({ unknown: 0, elements: HOUSE.elements.concat(/** @type {any} */ (x)) }); assert.deepEqual([line(plus(el('wall', 10, null)), {}).missing, line(plus(el('wall', null, 0.2)), {}).missing, line({ unknown: 0, elements: [] }, {}).missing], [['u'], ['size'], ['parts']]);
    assert.deepEqual([line({ unknown: 3, elements: HOUSE.elements }, {}).state, line({ unknown: 3, elements: HOUSE.elements }, { back: '0' }).state], ['open', 'open'], 'an element that may be outer changes both sides');
    const has = D.require('ui/i18n').has; const keys = ['parts', 'u', 'size', 'on', 'floors', 'storeys', 'q50', 'flow', 'back', 'sfp', 'heating'].map((k) => 'missing.' + k).concat(['loss', 'structural'].flatMap((k) => ['within', 'over', 'open', 'missing'].map((s) => `${k}.${s}`)), f.SPACES.map((k) => 'space.' + k), f.FLOORS.map((k) => 'on.' + k), f.STOREYS.map((k) => 'storeys.' + k), ['1010-2017', '868-2026'].flatMap((k) => ['note.' + k, 'heating.' + k, `heating.${k}.tip`, 'f.q50.tip.' + k]));
    assert.deepEqual(keys.filter((k) => !has('energy.l.' + k)), [], 'every text');
    return 'ok';
  });

  test('heat loss: an altered building by 869/2026, where the two readings leave the answer to a person (P-1688)', async (assert) => {
    const f = await mod('analysis/heat-loss'); const v = values(NEW); const got = (input) => f.altered(v.change, HOUSE, input, v.frame).map((x) => [x.id, x.state, r2(x.value), Math.round(x.lo * 1e4) / 1e4, Math.round(x.hi * 1e4) / 1e4]);
    assert.deepEqual(got({ before: { wall: '0,4', roof: '0,15', floor: '0,5' }, openings: true }), [['wall', 'ok', 0.15, 0.17, 0.18], ['roof', 'judge', 0.08, 0.0675, 0.09], ['floor', 'ok', 0.12, 0.17, 0.225], ['window', 'over', 0.9, 0.8, 0.8], ['door', 'judge', 1, 0.8, 1]], '4 §');
    assert.deepEqual(got({ before: { wall: '2', floor: '0,2' }, use: true }), [['wall', 'ok', 0.15, 0.54, 0.54], ['floor', 'over', 0.12, 0.09, 0.09]], 'a new use has figures of its own');
    const e = (kind, area, before, after) => got({ e: { kind, area, before, after } })[0].slice(1); assert.deepEqual([e('house', 100, 200, 90), e('house', 100, 200, 120), e('house', 100, 200, 170), e('house', '', 200, 90)[0], e('office', '', 100, 74)], [['ok', 90, 98, 160], ['judge', 120, 98, 160], ['over', 170, 98, 160], 'missing', ['judge', 74, 71, 75]], '7 §');
    assert.deepEqual([got({}), f.changeNote([], t, String).startsWith(t('energy.a.choose'))], [[], true]); assert.equal(values(OLD).change.share, 0.5, '4/13 beside 1010/2017 (tests/typed-limits)');
    return 'ok';
  });

  test('heat loss: the emissions in use by 868/2026 § 6, with the person\'s factors (P-1688)', async (assert) => {
    const f = await mod('analysis/energy-frame'); const { frame } = values(NEW); const lim = (kind, area, yes) => r2(f.limitOf(frame.emission, kind, area, yes || {})); const one = (p, factors) => { const x = f.emissionOf(frame, { parts: [p], factors })[0]; return [x.state, r2(x.value), r2(x.limit), x.missing.join(' ')]; };
    assert.deepEqual([lim('house', 49), lim('house', 100), lim('house', 200), lim('house', 700), lim('row', 300), lim('hospital', 9000), lim('none', 10)], [null, 13.45, 10.4, 8.8, 10.1, 25.2, null]);
    assert.deepEqual([lim('school', 1000), lim('school', 1001), lim('house', 100, { timber: true }), lim('row', 300, { net: true })], [8.51, 8.1, 16.14, 10.61], 'the additions');
    const p = { kind: 'house', area: 100, energy: { el: '8000', bio: '3000' } };
    assert.deepEqual([one(p, { el: '0,05', bio: '0' }), one(p, { el: '0,2', bio: '0' }), one(p, { el: '0,05' }), one({ kind: 'house', area: 100 }, {})], [['within', 4, 13.45, ''], ['over', 16, 13.45, ''], ['missing', null, 13.45, 'factor'], ['missing', null, 13.45, 'energy']], 'no factor, no answer');
    assert.deepEqual(f.emissionOf(values(OLD).frame, { parts: [p], factors: { el: 1, bio: 1 } }), [], 'the older decree has no such limit');
    return 'ok';
  });

  test('heat loss: the views in Analysera for Finland by the edition, and none for Norway (P-1688)', async (assert) => {
    const country = D.require('data/country'); const choice = D.require('data/ruleset-choice'); const before = country.choice(); const chosen = choice.all(); const datasets = D.require('data/datasets'); let ds = null; const root = document.createElement('div');
    try {
      ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house({ windows: true, envelope: true }).text], 'talo.ifc'), { format: 'model' }, null, 'Talo');
      root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search); await choice.restore({});
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel)); const list = () => Array.from(q('[data-energy-by]').options).map((o) => o.value).join(' ');
      const show = async (has, not) => { await shell.activate('hantera'); shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'energy' } }); await shell.activate('analysera'); return waitFor(() => { const x = q('[data-energy-by]'); return x && list().includes(has) && !list().includes(not) && x; }, 30000, has); };
      const put = async (sel, value) => { const x = await waitFor(() => q(sel), 30000, sel); x.value = value; (x.control || x).dispatchEvent(new Event('change', { bubbles: true })); }; const says = (text) => waitFor(() => root.textContent.includes(text), 30000, text);
      const choose = (x, value) => { x.value = value; x.dispatchEvent(new Event('change')); };
      await country.set('NO'); await show('frame', 'loss'); assert.equal(list(), 'parts elements frame measures supply');
      await country.set('FI'); choose(await show('loss', 'windows'), 'loss'); assert.equal(list(), 'parts elements frame loss change summer'); await waitFor(() => q('[data-energy-loss-floors]'), 30000, 'the fields');
      await put('[data-energy-loss-floors]', '80'); await says(t('energy.l.missing.q50')); assert.ok(!root.textContent.includes(t('energy.l.loss.within', { value: '#', limit: '#' }).split('#')[1]), 'no verdict without the figures');
      const env = await D.require('analysis/energy').envelopeOf(ds.id); const sums = D.require('analysis/heat-loss').envelope(env); assert.deepEqual([env.unknown, sums.noU, sums.noArea, sums.area.window, sums.area.curtainwall, Math.round(sums.area.roof), Math.round(sums.area.floor)], [0, 0, 0, 4, 0, 45, 45], 'every part of the model says what it is');
      choose(q('[data-energy-loss-on]'), 'ground'); choose(q('[data-energy-loss-storeys]'), '2'); await put('[data-energy-loss-q50]', '1'); await put('[data-energy-loss-flow]', '32'); await put('[data-energy-loss-back]', '70');
      await says(t('energy.l.loss.within', { value: '#', limit: '#' }).split('#')[2]); choose(q('[data-energy-loss-structural]'), 'house'); await waitFor(() => q('[data-energy-loss-sfp]'), 30000, 'what structural efficiency asks for');
      await choice.choose('energy', NEW); choose(await show('change', 'windows'), 'change'); await put('[data-energy-change-wall]', '0,4'); await says(t('energy.a.note').slice(0, 40)); await says(t('energy.a.before', { what: t('energy.part.wall') }));
      choose(q('[data-energy-by]'), 'frame'); choose(await waitFor(() => q('[data-energy-frame-kind="0"]'), 30000, 'the use'), 'flats'); await waitFor(() => q('[data-energy-frame-factor-el]'), 30000, 'the factors'); await says(t('energy.f.emission.note'));
      const kept = await D.require('analysis/energy-number').kept(ds.id); assert.deepEqual([kept.loss.FI.floors, kept.loss.FI.structural, kept.change.FI.before.wall], ['80', 'house', '0,4'], 'kept for the model by country');
    } finally { root.remove(); await country.set(before); await choice.restore(chosen); if (ds) { await D.require('analysis/energy-number').keep(ds.id, undefined).catch(() => {}); await datasets.remove(ds.id).catch(() => {}); } }
    return 'ok';
  }, 240000);
})();
