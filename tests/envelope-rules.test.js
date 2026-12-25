// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the envelope against the rules of Denmark, the Faroes and Norway (P-1689, P-1690, P-1691; analysis/transmission-loss,
 * analysis/energy-measures, analysis/window-balance, analysis/energy-frame, ui/analysis/envelope-panel): the figures as BR18, BK17 and TEK17
 * give them, what is never judged, and the views in Analysera's Energi.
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
  const el = (part, area, u) => ({ id: 1, name: part, part, area, u });
  const HOUSE = { unknown: 0, elements: [el('wall', 130, 0.15), el('window', 20, 0.9), el('door', 4, 1), el('roof', 80, 0.08), el('floor', 80, 0.12)] };
  const plus = (...more) => ({ unknown: 0, elements: HOUSE.elements.concat(more) }); const unsure = Object.assign({}, HOUSE, { unknown: 2 });

  test('transmission loss: Denmark by the floor and the storeys, with the windows (P-1690)', async (assert) => {
    const f = await mod('analysis/transmission-loss'); const rules = values('dk-energy-br18').transmission; const given = { area: '160', built: '80', inside: '20', outside: '-10', under: '8', bridges: '5' };
    const at = (more = {}, env = HOUSE) => { const x = f.evaluate(rules, env, Object.assign({}, given, more)).loss; return [x.state, r2(x.value), r2(x.limit)]; };
    assert.deepEqual(at(), ['within', 10.64, 16.88], '(47.9 · 30 + 9.6 · 12 + 5 · 30) / 160 against 12 + 6/2 + 300/160');
    assert.deepEqual([at({ height: '5,5' }), at({ height: '3' }), at({ basement: '50' })], [['within', 10.64, 18.38], ['within', 10.64, 16.88], ['within', 9.46, 16.33]], 'high rooms, and 40 % of a basement in the floor and the storeys');
    assert.deepEqual([at({ bridges: '45' }), at({ bridges: '45' }, unsure), at({}, unsure)], [['over', 18.14, 16.88], ['over', 18.14, 16.88], ['open', 10.64, 16.88]], 'what is not known can only add');
    const lacks = (more, env = HOUSE) => f.evaluate(rules, env, Object.assign({}, given, more)).loss.missing.join(' ');
    assert.deepEqual(['area', 'built', 'inside', 'outside', 'under', 'bridges'].map((k) => lacks({ [k]: '' })), ['area', 'built', 'inside', 'outside', 'under', 'bridges'], 'the temperatures of DS 418 are never assumed');
    assert.deepEqual([lacks({ inside: '-12' }), lacks({}, plus(el('wall', 5, null))), lacks({}, plus(el('window', null, 1))), lacks({}, { unknown: 0, elements: [] })], ['warmer', 'u', 'size', 'parts']);
    assert.deepEqual([f.signed('−5'), f.signed(' -5,5 '), f.signed('x'), f.signed('')], [-5, -5.5, null, null]);
    return 'ok';
  });

  test('transmission loss: the Faroes by the envelope without its windows and doors, and between two areas a person judges (P-1691)', async (assert) => {
    const f = await mod('analysis/transmission-loss'); const rules = values('fo-energy-bk17').transmission; const at = (more = {}, env = HOUSE) => { const x = f.evaluate(rules, env, Object.assign({ storeys: '2', inside: '20', under: '8', bridges: '5' }, more)); return [x.loss.state, r2(x.loss.value), r2(x.loss.high), x.loss.limit, x.outside, x.given]; };
    assert.deepEqual([at(), at({ outside: '-10' })], [['within', 2.83, 3.06, 5, -5, false], ['within', 3.32, 3.59, 5, -10, true]], '(25.9 · 25 + 9.6 · 12 + 5 · 25) over 314 and 290 m²');
    assert.deepEqual([at({ bridges: '29,5' })[0], at({ bridges: '40' })[0], at({ storeys: '1', bridges: '25' })[0], at({ storeys: '' })[0], at({}, unsure)[0], at({}, plus(el('window', 4, null)))[0]], ['judge', 'over', 'over', 'missing', 'open', 'within'], 'a window\'s U is not asked for');
    return 'ok';
  });

  test('airtightness: by the floor, or by the envelope of a building with high rooms (P-1690, P-1691)', async (assert) => {
    const f = await mod('analysis/transmission-loss'); const at = (id, leak, area, env = HOUSE) => { const x = f.evaluate(values(id).transmission, env, { leak, area }).leak; return x && [x.state, r2(x.value), x.limit, x.by]; }; const DK = 'dk-energy-br18'; const FO = 'fo-energy-bk17';
    assert.deepEqual([at(DK, '1,04', '160'), at(DK, '1,06', '160'), at(DK, '1,2', '80'), at(DK, '1,4', '80')], [['within', 1, 1, 'floor'], ['over', 1.1, 1, 'floor'], ['within', 0.3, 0.3, 'envelope'], ['over', 0.4, 0.3, 'envelope']], 'rounded to one decimal before it is tried');
    assert.deepEqual([at(FO, '1,5', ''), at(FO, '1,54', '160'), at(FO, '1,6', '80'), at(FO, '1,6', ''), at(FO, '', '160'), at(FO, '1,6', '160', unsure)[0]], [['within', 1.5, 1.5, 'floor'], ['over', 1.54, 1.5, 'floor'], ['within', 0.41, 0.5, 'envelope'], ['missing', 1.6, 1.5, 'floor'], null, 'open']);
    return 'ok';
  });

  test('energy measures: Norway\'s dwellings, walls of log and holiday homes (P-1689)', async (assert) => {
    const f = await mod('analysis/energy-measures'); const rules = values('no-energy-tek17').measures; const good = plus(); good.elements = [el('wall', 130, 0.17), el('window', 20, 0.8), el('door', 4, 0.8), el('roof', 80, 0.13), el('floor', 80, 0.1)];
    const given = { kind: 'small', area: '160', back: '80', sfp: '1,5', leak: '0,6', bridge: '0,05' }; const got = (more = {}, env = good) => f.evaluate(rules, env, Object.assign({}, given, more)); const odd = (x) => x.rows.filter((r) => r.state !== 'ok').map((r) => r.id + ':' + r.state).join(' ');
    assert.deepEqual([got().state, got().rows.length, got().rows.find((r) => r.id === 'share').value], ['ok', 9, 15], 'nine points, and the openings over the BRA');
    const h = got({}, HOUSE); assert.deepEqual([h.state, odd(h), r2(h.rows.find((r) => r.id === 'opening').value)], ['left', 'floor:left opening:left', 0.92], 'a mean of 22 / 24');
    assert.deepEqual([odd(got({ bridge: '0,07' })), odd(got({ kind: 'flats', bridge: '0,07' })), odd(got({ area: '80' })), odd(got({ back: '75', leak: '1,6' })), got({ leak: '1,6' }).state], ['bridge:left', '', 'share:left', 'back:left leak:below', 'below']);
    assert.deepEqual([odd(got({ back: '' })), got({ back: '' }).state, got({ leak: '1,6' }, Object.assign({}, good, { unknown: 1 })).state, got({}, Object.assign({}, good, { unknown: 1 })).state, got({ kind: '' }).state], ['back:missing', 'missing', 'below', 'open', 'choose']);
    const laft = (more) => got(Object.assign({ laft: true, log: '8', leak: '4' }, more)); assert.deepEqual([laft().state, laft().rows.map((r) => r.id).join(' '), odd(laft({ log: '6' })), odd(laft({ log: 'less' })), odd(laft({ leak: '6,1' }))], ['ok', 'log roof floor opening leak', 'log:left', 'log:below', 'leak:below'], '§ 14-5 (4)');
    assert.deepEqual([got({ kind: 'cabin', area: '' }).state, got({ kind: 'cabin', area: '70' }).state, got({ kind: 'cabin', area: '150', leak: '1,5' }).mode, got({ kind: 'cabin', area: '151' }).rows.length, laft({ kind: 'cabin', area: '100', leak: '4,5' }).state, laft({ kind: 'cabin', area: '160', leak: '4,5' }).state], ['area', 'exempt', 'least', 9, 'ok', 'left']);
    return 'ok';
  });

  test('windows in Denmark: at least 0 and 10, and curtain walls with a gw of their own (P-1690)', async (assert) => {
    const w = await mod('analysis/window-balance'); const rules = values('dk-energy-br18').windows; const wall = { id: 9, name: 'Glas', u: 1, g: null, roof: false, wall: true }; const window = { id: 1, name: 'F1', u: 1, g: null, roof: false, wall: false };
    assert.deepEqual([rules.facade.least, rules.roof.least, values('dk-energy-br18').alter.door], [0, 10, 1], 'BEK 1872/2020, 1282/2021 and 1673/2023');
    const got = w.judge([window, wall], rules, 0.5, 0.4); assert.deepEqual(got.groups.map((x) => [x.wall, r2(x.value), x.ok]), [[false, 7.84, true], [true, -11.8, false]]); assert.equal(w.judge([window, wall], rules, 0.5).state, 'open', 'the windows\' gw is not the wall\'s');
    assert.equal(w.tableOf(got, t).rows[1][2], t('energy.w.wall'));
    return 'ok';
  });

  test('the Faroese energy frame 2018 is said beside the one that holds (P-1691)', async (assert) => {
    const f = await mod('analysis/energy-frame'); const set = D.require('data/rulesets').of('fo-energy-bk17'); const say = (heat) => { const input = { parts: [{ kind: 'homes', area: '100' }], energy: { heat } }; const got = f.evaluate(set.values.frame, input); return [got.lines[0].state, r2(got.lines[0].limit), f.alsoOf(set.values.frame, input).map((x) => x.state + r2(x.limit)).join(), f.noteOf(set, input, got, t, String)]; };
    const [state, limit, also, note] = say('10000'); assert.deepEqual([state, limit, also], ['within', 92, 'over71'], '0.8 · 100 against 70 + 22 and 55 + 16'); assert.ok(note.includes(t('energy.f.also.over', { limit: '71' })), note); assert.deepEqual(say('8000').slice(0, 3), ['within', 92, 'within71']);
    assert.deepEqual([say('').slice(0, 3), f.alsoOf(values('dk-energy-br18').frame, {})], [['missing', 92, ''], []]);
    return 'ok';
  });

  test('the envelope\'s views say everything in words', async (assert) => {
    await mod('ui/analysis/envelope-panel'); const has = D.require('ui/i18n').has; const m = D.require('analysis/energy-measures');
    const keys = ['area', 'built', 'inside', 'outside', 'under', 'bridges', 'warmer'].map((k) => 't.missing.' + k).concat(['within', 'over', 'judge', 'open', 'missing'].map((k) => 't.loss.' + k), ['within', 'over', 'open', 'missing', 'none', 'floor', 'envelope', 'limit'].map((k) => 't.leak.' + k), ['DK', 'FO'].flatMap((c) => ['t.note.' + c, 't.f.leak.tip.' + c]), ['1', '2', '3'].map((k) => 't.storeys.' + k),
      ['area', 'built', 'basement', 'height', 'inside', 'outside', 'under', 'bridges'].flatMap((k) => ['t.f.' + k, `t.f.${k}.tip`]), ['log', 'back', 'sfp', 'leak', 'bridge'].flatMap((k) => ['m.f.' + k, `m.f.${k}.tip`]), ['log', 'wall', 'roof', 'floor', 'opening', 'share', 'back', 'sfp', 'leak', 'bridge'].map((k) => 'm.r.' + k),
      ['choose', 'area', 'exempt', 'ok', 'least', 'left', 'below', 'missing', 'open'].map((k) => 'm.state.' + k), m.KINDS.map((k) => 'm.kind.' + k), m.LOGS.map((k) => 'm.log.' + k), ['least', 'laft'].map((k) => 'm.mode.' + k), ['ok', 'left', 'below'].map((k) => 'm.is.' + k), ['by.transmission', 'by.measures']);
    assert.deepEqual(keys.filter((k) => !has('energy.' + k)), []);
    return 'ok';
  });

  test('the envelope\'s views in Analysera for Norway, Denmark and the Faroes, and Finland\'s own', async (assert) => {
    const country = D.require('data/country'); const choice = D.require('data/ruleset-choice'); const before = country.choice(); const chosen = choice.all(); const datasets = D.require('data/datasets'); let ds = null; const root = document.createElement('div');
    try {
      ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house({ windows: true, envelope: true }).text], 'skal.ifc'), { format: 'model' }, null, 'Skalhuset');
      root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search); await choice.restore({});
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel)); const list = () => Array.from(q('[data-energy-by]').options).map((o) => o.value).join(' ');
      const show = async (views) => { await shell.activate('hantera'); shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'energy' } }); await shell.activate('analysera'); return waitFor(() => { const x = q('[data-energy-by]'); return x && list() === 'parts elements ' + views && x; }, 30000, views); };
      const put = async (sel, value) => { const x = await waitFor(() => q(sel), 30000, sel); x.value = value; (x.control || x).dispatchEvent(new Event('change', { bubbles: true })); }; const says = (text) => waitFor(() => root.textContent.includes(text), 30000, text); const pick = async (sel, value) => { const x = await waitFor(() => q(sel), 30000, sel); x.value = value; x.dispatchEvent(new Event('change')); };
      await country.set('DK'); await show('frame windows transmission'); await pick('[data-energy-by]', 'transmission');
      for (const [k, v] of [['area', '91'], ['built', '45'], ['inside', '20'], ['outside', '−10'], ['under', '8']]) await put(`[data-energy-transmission-${k}]`, v);
      await says(t('energy.t.loss.missing', { missing: t('energy.t.missing.bridges') })); await put('[data-energy-transmission-bridges]', '3'); await says(t('energy.t.loss.within', { value: '#', limit: '#' }).split('#')[1]); await put('[data-energy-transmission-leak]', '0,8'); await says(t('energy.t.leak.within', { value: '#', limit: '#', per: t('energy.t.per.floor') }).split('#')[1]);
      await country.set('FO'); await show('frame transmission'); await pick('[data-energy-by]', 'transmission'); await waitFor(() => q('[data-energy-transmission-storeys]'), 30000, 'the storeys'); assert.ok(!q('[data-energy-transmission-built]') && q('[data-energy-transmission-inside]').value === '', 'the Faroes have fields and figures of their own');
      await country.set('NO'); await show('frame measures supply'); await pick('[data-energy-by]', 'measures'); await says(t('energy.m.state.choose')); await pick('[data-energy-measures-kind]', 'cabin'); await put('[data-energy-measures-area]', '91'); await says(t('energy.m.mode.least')); await waitFor(() => q('[data-energy-measures-leak]') && !q('[data-energy-measures-sfp]'), 30000, 'only the leakage'); await put('[data-energy-measures-leak]', '1');
      await pick('[data-energy-measures-kind]', 'small'); await waitFor(() => q('[data-energy-measures-sfp]'), 30000, 'the measures\' fields'); await says(t('energy.m.r.bridge').toLowerCase());
      // The supply: a yes or no is asked for as an answer, not as a type of building, and is written alike in both columns (J167).
      await pick('[data-energy-by]', 'supply'); await pick('[data-energy-supply-kind]', 'small'); await put('[data-energy-supply-area]', '160');
      const first = (sel) => q(sel).options[0].label; await waitFor(() => q('[data-energy-supply-fossil]'), 30000, 'the answers'); assert.deepEqual([first('[data-energy-supply-fossil]'), first('[data-energy-supply-heat]')], [t('energy.choose'), t('energy.choose')]);
      assert.deepEqual([t('energy.s.is.ok'), t('energy.s.is.below')], [t('common.yes'), t('common.no')], 'the same words in Svar and Klarar');
      const kept = await D.require('analysis/energy-number').kept(ds.id); assert.deepEqual([kept.transmission.DK.outside, kept.measures.NO.area], ['−10', '91'], 'kept for the model by country');
      await country.set('FI'); await show('frame loss change summer');
    } finally { root.remove(); await country.set(before); await choice.restore(chosen); if (ds) { await D.require('analysis/energy-number').keep(ds.id, undefined).catch(() => {}); await datasets.remove(ds.id).catch(() => {}); } }
    return 'ok';
  }, 240000);
})();
