// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what Finland's decrees and BR06 ask of quantities no model holds (P-1713, P-1715; analysis/typed-limits, analysis/clean-share,
 * analysis/summer-heat, the supplement for ventilation of analysis/energy-frame and the altered building by 4/13 of analysis/heat-loss):
 * the figures as the acts give them, what is never judged, and the fields in Analysera's Energi.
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
  const OLD = 'fi-energy-1010-2017'; const NEW = 'fi-energy-868-2026';
  const values = (id) => /** @type {any} */ (D.require('data/rulesets').valuesOf(id));
  const el = (part, area, u) => ({ id: 1, name: part, part, area, u });
  const HOUSE = { unknown: 0, elements: [el('wall', 130, 0.15), el('window', 20, 0.9), el('door', 4, 1), el('roof', 80, 0.08), el('floor', 80, 0.12)] };
  const has = (k) => D.require('ui/i18n').has(k);

  test('typed limits: an altered building by 4/13, and solid timber in the new building\'s limit by 869/2026 (P-1713)', async (assert) => {
    const f = await mod('analysis/heat-loss'); const got = (id, input) => f.altered(values(id).change, HOUSE, input, values(id).frame).map((x) => [x.id, x.state, r2(x.lo), r2(x.hi)]);
    assert.deepEqual(got(OLD, { before: { wall: '0,4', roof: '0,15', floor: '0,5' }, openings: true }), [['wall', 'ok', 0.17, 0.2], ['roof', 'judge', 0.08, 0.09], ['floor', 'free', null, null], ['window', 'ok', 1, 1], ['door', 'ok', 1, 1]], '4/13 § 4: half the old U, windows of 1.0, and no figure for the floor');
    assert.deepEqual(got(OLD, { before: { wall: '2' }, use: true }), [['wall', 'ok', 0.6, 0.6]], 'a new use');
    assert.deepEqual([got(OLD, { e: { kind: 'house', before: 200, after: 150, used: 185 } }), got(OLD, { e: { kind: 'row', before: 100, after: 83, used: 150 } })], [[['e', 'ok', 160, 160], ['used', 'over', 180, 180]], [['e', 'judge', 80, 85], ['used', 'judge', 130, 180]]], '§§ 6 and 7, with row houses and low blocks in one');
    const e = { kind: 'house', area: 100, before: 200, after: 110 }; assert.deepEqual([got(NEW, { e }), got(NEW, { e, timber: true }), got(NEW, { e: Object.assign({ used: 1 }, e) }).length], [[['e', 'judge', 98, 160]], [['e', 'ok', 117.6, 160]], 1], '98 + 20 %');
    assert.deepEqual([f.addsOf(values(NEW).change, values(NEW).frame, 'row'), f.addsOf(values(OLD).change, values(OLD).frame, 'row'), f.addsOf(values(NEW).change, values(NEW).frame, '')], [['timber', 'net'], [], []]);
    const rows = f.changeTable(values(OLD).change, f.altered(values(OLD).change, HOUSE, { before: { floor: 1 } }, values(OLD).frame), t).rows; assert.equal(rows.length, 2, 'the floor before and after, and no limit');
    assert.ok(['ok', 'over', 'judge', 'missing', 'free', 'timber', 'timber.tip', 'net', 'net.tip', 'openings.1010-2017', 'openings.1010-2017.tip', 'note.1010-2017', 'note.868-2026'].every((k) => has('energy.a.' + k)) && !/finns inte i appen/.test(D.t('energy.a.note')));
    return 'ok';
  });

  test('typed limits: the renewed systems by 4/13 § 5 and 869/2026 § 5, and rooms of different warmth (P-1713)', async (assert) => {
    const f = await mod('analysis/typed-limits'); const sys = (id, input) => f.systemsOf(values(id).change.systems, input).map((x) => [x.id, x.state, r2(x.value)]);
    assert.deepEqual(sys(NEW, { back: '54', supply: '1,8', exhaust: '1', aid: '3' }), [['back', 'low', 54], ['supply', 'ok', 1.8], ['exhaust', 'over', 1], ['aid', 'over', 3]], '55 %, 1.8, 0.9 and 2.5');
    assert.deepEqual(sys(OLD, { back: '45', supply: '2', exhaust: '1', air: '2,5' }).map((x) => x[1]), ['ok', 'ok', 'ok', 'ok'], '45 %, 2.0, 1.0 and 2.5'); assert.equal(sys(NEW, { air: '2,5' })[0][1], 'over');
    assert.deepEqual([sys(OLD, { generation: 90, distribution: 85 }), sys(OLD, { generation: 90, distribution: 70 }), sys(OLD, { generation: 50, distribution: 70 }), sys(OLD, { generation: 90 })], [[['ratio', 'ok', 1.06], ['each', 'ok', 0.85]], [['ratio', 'ok', 1.29], ['each', 'judge', 0.7]], [['ratio', 'low', 0.71], ['each', 'low', 0.5]], [['ratio', 'missing', null]]], 'at least 0.8, and 0.73 for the one or the other');
    assert.deepEqual(sys(NEW, { pump: true, generation: '2', distribution: '90' }), [['pump', 'low', 2.22], ['each', 'ok', 0.9]], 'a heat pump at least 2.4'); assert.deepEqual(sys(NEW, {}), []);
    const rooms = (id, input, at = {}) => f.betweenOf(values(id).between, input, HOUSE, Object.assign({ cabin: false, ground: true }, at)).map((x) => [x.id, x.state, x.value, x.limit]);
    assert.deepEqual(rooms(NEW, { 'half.part': '0,7', 'half.opening': '2,8', 'cold.part': '0,27', 'cold.door': '1,5', heated: true }), [['half.part', 'over', 0.7, 0.6], ['half.opening', 'ok', 2.8, 2.8], ['cold.part', 'ok', 0.27, 0.27], ['cold.door', 'over', 1.5, 1.4], ['heated', 'over', 0.12, 0.1]], '§ 32');
    assert.deepEqual([rooms(OLD, { heated: true }), rooms(NEW, { heated: true }, { ground: false }), rooms(NEW, { 'half.part': 2 }, { cabin: true })], [[], [], []], 'the floor is new in 868/2026, and a holiday home has no limit');
    const all = [f.systemsOf(values(NEW).change.systems, { back: 1, supply: 1, exhaust: 1, air: 1, generation: 80, distribution: 70, aid: 1 }), f.systemsOf(values(NEW).change.systems, { pump: true, generation: 3 }), f.betweenOf(values(NEW).between, { 'half.part': 1, 'half.opening': 1, 'cold.part': 1, 'cold.door': 1, heated: true }, { elements: [] }, { cabin: false, ground: true })].flat();
    assert.ok(!/energy\.[as]\./.test(f.noteOf(all, t, String) + JSON.stringify(f.rowsOf(all, 'x', t))), 'every text'); assert.ok(f.SYSTEMS.every(([k]) => has('energy.s.' + k) && has(`energy.s.${k}.tip`)));
    return 'ok';
  });

  test('typed limits: renewable and emission-free energy against the E-value by 868/2026 § 23 (P-1713)', async (assert) => {
    const f = await mod('analysis/clean-share'); const one = (energy, clean, kind = 'house') => { const x = f.evaluate(values(NEW).frame, { parts: [{ kind, area: 100, energy, clean }] })[0]; return [x.state, r2(x.value), r2(x.limit), x.missing.join(' ')]; };
    assert.deepEqual([one({ el: 8000 }), one({ heat: 10000, cool: 1000 }), one({ heat: 10000 }, { effective: true })], [['ok', 76.8, 72, ''], ['ok', 96.6, 40.1, ''], ['ok', 100, 38, '']], '0.96, 0.87 and the whole of an efficient network');
    assert.deepEqual([one({ fossil: 9000 }), one({ fossil: 9000 }, { around: '4000', power: '5 000' }), one({ bio: 10000 }), one({ bio: 10000 }, { fuel: 8000 }), one({}, {})], [['low', 0, 90, ''], ['ok', 90, 90, ''], ['missing', 0, 38, 'fuel'], ['ok', 80, 38, ''], ['missing', null, null, 'energy']], 'what the person writes, and fuel without its heat');
    assert.deepEqual(f.evaluate(values(OLD).frame, { parts: [{ kind: 'house', area: 100, energy: { el: 1 } }] }), [], 'not by 1010/2017');
    const set = D.require('data/rulesets').of(NEW); const input = { parts: [{ kind: 'house', area: 100, energy: { bio: 1 }, clean: { around: 1 } }, { kind: 'flats' }] }; assert.ok(!/energy\.[cf]\./.test(f.noteOf(set, input, t, String) + JSON.stringify(f.rowsOf(set, input, t)))); assert.ok(f.OWN.concat('effective').every((k) => has('energy.c.' + k) && has(`energy.c.${k}.tip`)));
    return 'ok';
  });

  test('typed limits: the rooms\' temperature in summer by 1010/2017 § 29 and 868/2026 § 33 (P-1713)', async (assert) => {
    const f = await mod('analysis/summer-heat'); const say = (id, input, env = HOUSE) => f.evaluate(values(id).summer, env, input).state;
    assert.deepEqual([say(NEW, {}), say(NEW, { kind: '1' }), say(NEW, { kind: '2', hours: '150' }), say(NEW, { kind: '3', hours: '151' }), say(NEW, { kind: '9', hours: '999' }), say(OLD, { kind: '1' }), say(OLD, { kind: '2' })], ['choose', 'missing', 'within', 'over', 'outside', 'outside', 'missing']);
    assert.deepEqual([f.evaluate(values(NEW).summer, HOUSE, { kind: '1' }).over, f.evaluate(values(NEW).summer, HOUSE, { kind: '3' }).over], [27, 25]);
    const small = { kind: '1', floors: '160', g: '0,35', shade: true }; assert.deepEqual([say(NEW, small), say(NEW, Object.assign({}, small, { floors: '100' })), say(NEW, Object.assign({}, small, { g: '0,4' })), say(NEW, Object.assign({}, small, { shade: false })), say(NEW, Object.assign({}, small, { shade: false, cooling: true }))], ['free', 'missing', 'missing', 'missing', 'free'], '20 of 160 m² is less than 20 %, and 20 of 100 m² is not');
    assert.deepEqual([say(NEW, { kind: '1', cooling: true }), say(NEW, small, { unknown: 1, elements: HOUSE.elements }), say(NEW, Object.assign({ hours: 200 }, small))], ['judge', 'missing', 'over'], 'cooling alone is for a person, a part that may be outer gives no answer, and a calculation goes first');
    const keys = ['choose', 'outside', 'free', 'judge', 'missing', 'within', 'over', 'note', 'note.1010-2017', 'note.868-2026', 'limit'].concat(f.CLASSES.map((k) => 'kind.' + k), ['kind', 'hours', 'floors', 'g', 'shade', 'cooling'].flatMap((k) => [k, k + '.tip'])); assert.deepEqual(keys.filter((k) => !has('energy.h.' + k)), []);
    return 'ok';
  });

  test('typed limits: Greenland\'s supplement for much ventilation by BR06 8.4.3 (P-1715)', async (assert) => {
    const f = await mod('analysis/energy-frame'); const { frame } = values('gl-energy-br06'); const one = (more) => { const x = f.evaluate(frame, { parts: [Object.assign({ kind: 'other', area: 1000, built: 500, need: 140000 }, more)] }).lines[0]; return [x.state, r2(x.limit), x.missing.join(' ')]; };
    assert.deepEqual([one({}), one({ air: { flow: '2000', hours: '50' } }), one({ air: { flow: '2000', hours: '50', bare: true } }), one({ air: { flow: '1000', hours: '50' } })], [['over', 126.67, ''], ['over', 137.78, ''], ['within', 173.33, ''], ['over', 126.67, '']], '1.0 · 50 · (2 − 1.2) and 2.4 · 50 · (2 − 0.6) MJ/m², and nothing under the flow');
    assert.deepEqual([one({ air: { flow: '1000', covered: '500', hours: '50' } }), one({ air: { flow: '1000', covered: '1500', hours: '50' } }), one({ air: { flow: '1000' } }), one({ air: { flow: '1000', hours: '169' } }), one({ kind: 'homes', air: { flow: '9000' } })], [['over', 132.22, ''], ['missing', null, 'air'], ['missing', null, 'air'], ['missing', null, 'air'], ['within', 155.56, '']], 'for the part it covers, and not for dwellings');
    const set = D.require('data/rulesets').of('gl-energy-br06'); const input = { parts: [{ kind: 'other', area: 1000, built: 500, need: 1, air: { flow: 1000, covered: 500, hours: 50 } }] }; const rows = f.tableOf(set, input, f.evaluate(frame, input), t).rows; assert.ok(rows.some((x) => x[0].startsWith(t('energy.f.air.add')) && x[3] === 'BR06 8.4.3 stk. 2') && !/energy\.f\./.test(JSON.stringify(rows)));
    return 'ok';
  });

  test('typed limits: the fields in Analysera for Finland by both editions, and for Greenland (P-1713, P-1715)', async (assert) => {
    const country = D.require('data/country'); const choice = D.require('data/ruleset-choice'); const before = country.choice(); const chosen = choice.all(); const datasets = D.require('data/datasets'); let ds = null; const root = document.createElement('div');
    try {
      ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house({ windows: true, envelope: true }).text], 'talo.ifc'), { format: 'model' }, null, 'Talo');
      root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search); await choice.restore({}); await country.set('FI'); await choice.choose('energy', OLD); // By name: the register's own pick changes on 2027-01-01.
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel)); const says = (text) => waitFor(() => root.textContent.includes(text), 30000, text);
      const show = async (view) => { await shell.activate('hantera'); shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'energy' } }); await shell.activate('analysera'); const x = await waitFor(() => q(`[data-energy-by] option[value="${view}"]`) && q('[data-energy-by]'), 30000, view); x.value = view; x.dispatchEvent(new Event('change')); };
      const put = async (sel, value) => { const x = await waitFor(() => q(sel), 30000, sel); x.value = value; (x.control || x).dispatchEvent(new Event('change', { bubbles: true })); };
      const choose = async (sel, value) => { const x = await waitFor(() => q(sel), 30000, sel); x.value = value; x.dispatchEvent(new Event('change')); }; const turn = async (sel) => { const x = await waitFor(() => q(sel), 30000, sel); x.checked = true; x.dispatchEvent(new Event('change')); };
      await show('change'); await says(t('energy.a.note.1010-2017')); await put('[data-energy-change-back]', '40'); await says(t('energy.s.low', { what: t('energy.s.back'), value: '40', limit: '45' }));
      await turn('[data-energy-change-pump]'); await waitFor(() => { const x = q('[data-energy-change-generation]'); return x && x.getAttribute('label') === t('energy.s.generation.pump'); }, 30000, 'the pump\'s factor'); assert.ok(q('[data-energy-systems]').open, 'open with what is written');
      await show('summer'); await choose('[data-energy-summer-kind]', '3'); await put('[data-energy-summer-hours]', '160'); await says(t('energy.h.over', { hours: '160', over: '25', limit: '150' })); assert.ok(!q('[data-energy-summer-floors]'), 'only a small house is spared');
      await choice.choose('energy', NEW); await show('summer'); await put('[data-energy-summer-hours]', ''); await choose('[data-energy-summer-kind]', '1'); await put('[data-energy-summer-floors]', '90'); await put('[data-energy-summer-g]', '0,3'); await turn('[data-energy-summer-shade]'); await says(t('energy.h.free'));
      await show('loss'); await choose('[data-energy-loss-on]', 'ground'); await put('[data-energy-loss-cold\\.part]', '0,3'); await says(t('energy.s.cold.part') + ': ');
      await show('frame'); await choose('[data-energy-frame-kind="0"]', 'house'); await put('[data-energy-frame-area="0"]', '100'); await put('[data-energy-frame-el="0"]', '8000'); await put('[data-energy-frame-clean-power="0"]', '1000'); await says(t('energy.c.note'));
      await country.set('GL'); await show('frame'); await waitFor(() => q('[data-energy-frame-kind="0"] option[value="othernorth"]'), 30000, 'Greenland\'s uses'); await choose('[data-energy-frame-kind="0"]', 'other'); await put('[data-energy-frame-air-flow="0"]', '500'); await says(t('energy.f.missing.air')); assert.ok(!q('[data-energy-frame-clean="0"]') && !/energy\.[a-z]\./.test(root.textContent), 'only its own fields, and every text');
      const kept = await D.require('analysis/energy-number').kept(ds.id); assert.deepEqual([kept.change.FI.back, kept.summer.FI.kind, kept.frames.FI.parts[0].clean.power, kept.frames.GL.parts[0].air.flow], ['40', '1', '1000', '500'], 'kept by country');
    } finally { root.remove(); await country.set(before); await choice.restore(chosen); if (ds) { await D.require('analysis/energy-number').keep(ds.id, undefined).catch(() => {}); await datasets.remove(ds.id).catch(() => {}); } }
    return 'ok';
  }, 240000);
})();
