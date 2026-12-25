// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the energy frames of TEK17, BR18, BK17 and Finland's E-value, and of Denmark's windows by energy balance (P-1640, P-1641,
 * P-1630, P-1668; analysis/energy-frame, analysis/window-balance): the limits as the acts give them, what is never judged, and the
 * views in Analysera's Energi, which Sweden does not have.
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

  test('energy frame: the limits of TEK17, BR18, BK17 and the two Finnish decrees (P-1640, P-1630, P-1668)', async (assert) => {
    const f = await mod('analysis/energy-frame'); const of = (id) => D.require('data/rulesets').valuesOf(id).frame; const lim = (id, kind, area, yes) => r2(f.limitOf(of(id), kind, area, yes));
    const no = 'no-energy-tek17';
    assert.deepEqual([lim(no, 'small', 160), lim(no, 'flats', 900), lim(no, 'cabin', 150), lim(no, 'cabin', 200), lim(no, 'hospital', 5000), lim(no, 'hospital', 5000, { risk: true }), lim(no, 'office', 500, { risk: true, sun: true })], [110, 95, null, 108, 225, 265, 125], 'TEK17 § 14-2 and § 14-5');
    assert.deepEqual([lim('dk-energy-br18', 'homes', 200), lim('dk-energy-br18', 'other', 1000), lim('fo-energy-bk17', 'homes', 220), lim('fo-energy-bk17', 'other', 2200)], [35, 42, 80, 96], 'BR18 and BK17');
    const old = 'fi-energy-1010-2017'; const now = 'fi-energy-868-2026';
    assert.deepEqual([lim(old, 'house', 49), lim(old, 'house', 50), lim(old, 'house', 150), lim(old, 'house', 200), lim(old, 'house', 700), lim(old, 'flats', 900), lim(old, 'none', 900)], [null, 170, 110, 108, 92, 90, null], '1010/2017 § 4');
    assert.deepEqual([lim(now, 'house', 100), lim(now, 'house', 200), lim(now, 'house', 601), lim(now, 'row', 300), lim(now, 'flats', 900), lim(now, 'hospital', 9000)], [98, 74, 62, 71, 63, 230], '868/2026 § 4');
    assert.deepEqual([lim(old, 'house', 100, { timber: true }), lim(old, 'house', 200, { timber: true }), lim(old, 'school', 1000), lim(old, 'school', 1000, { timber: true }), lim(old, 'school', 1001), lim(old, 'row', 300, { timber: true, net: true })], [168, 124.2, 105, 115.5, 100, 120.5], 'solid timber, a small school and a heating network');
    assert.deepEqual([of(old).weights, of(now).weights], [{ el: 1.2, heat: 0.5, cool: 0.28, bio: 0.5, fossil: 1 }, { el: 0.9, heat: 0.38, cool: 0.21, bio: 0.38, fossil: 1 }], '788/2017 and 872/2026');
    const at = (day) => { const x = D.require('data/rulesets').at(D.require('data/rulesets').list('FI', 'energy'), day); return x.open.map((s) => s.key); };
    assert.deepEqual([at('2026-12-31'), at('2027-01-01'), at('2030-01-01')], [['1010-2017'], ['1010-2017', '868-2026'], ['868-2026']], 'both may be used between');
    return 'ok';
  });

  test('energy frame: several uses, and nothing judged without its figures (P-1640, P-1630)', async (assert) => {
    const f = await mod('analysis/energy-frame'); const of = (id) => D.require('data/rulesets').valuesOf(id).frame; const state = (id, input) => f.evaluate(of(id), input).lines.map((x) => [x.state, r2(x.value), r2(x.limit)]);
    assert.deepEqual(state('no-energy-tek17', { parts: [{ kind: 'flats', area: '1 000', need: '90 000' }, { kind: 'shop', area: 100, need: 19000 }] }), [['within', 90, 95], ['over', 190, 180]], 'each zone its own');
    assert.deepEqual(state('no-energy-tek17', { parts: [{ kind: 'flats', area: '', need: 1 }, { kind: 'cabin', area: 100, need: 1 }] }), [['missing', null, null], ['none', 0.01, null]]);
    const mixed = { parts: [{ kind: 'homes', area: 500 }, { kind: 'other', area: 500 }], energy: { el: 10000, heat: 20000 } };
    assert.deepEqual(state('dk-energy-br18', mixed), [['within', 36, 36.5]], '(1.9 · 10 000 + 0.85 · 20 000) / 1 000 against 35.5 and the supplement once');
    const main = f.evaluate(of('dk-energy-br18'), { parts: [{ kind: 'homes', area: 800 }, { kind: 'other', area: 200 }], energy: { heat: 1 } });
    assert.deepEqual([main.lines[0].limit, main.lines[0].main, main.blank], [31, 'homes', ['el', 'other']], '80 % is the whole, and what is taken for none is told');
    assert.deepEqual(state('dk-energy-br18', { parts: mixed.parts, energy: {} }), [['missing', null, 36.5]]);
    // The weights as the language writes them (G508).
    const dk = D.require('data/rulesets').of('dk-energy-br18'); const said = f.tableOf(dk, mixed, f.evaluate(dk.values.frame, mixed), t).rows.map((r) => String(r[3])).filter((x) => x.includes(t('energy.n.weight'))); const n = (v) => D.require('ui/i18n').formatNumber(v, { maximumFractionDigits: 3 });
    assert.ok(said.length === 2 && said[0].includes(`${t('energy.n.weight')} ${n(1.9)} (`) && said[1].includes(`${t('energy.n.weight')} ${n(0.85)} (`), JSON.stringify(said));
    assert.deepEqual(state('fi-energy-1010-2017', { parts: [{ kind: 'flats', area: 100, energy: { heat: 18000 } }, { kind: 'office', area: 100, energy: { el: 9000 } }] }), [['within', 90, 90], ['over', 108, 100]]);
    assert.deepEqual(f.evaluate(of('no-energy-tek17'), { parts: [{ kind: 'homes', area: 1 }] }).lines, [], 'another country\'s use is not known here');
    const has = (k) => D.require('ui/i18n').has(k);
    for (const id of ['no-energy-tek17', 'dk-energy-br18', 'fi-energy-868-2026', 'fo-energy-bk17', 'gl-energy-br06']) {
      const set = D.require('data/rulesets').of(id); const { frame } = /** @type {any} */ (set.values); const c = set.country;
      const keys = Object.keys(frame.kinds).map((k) => `energy.f.k.${c.toLowerCase()}.${k}`).concat(Object.keys(frame.weights || {}).map((k) => 'energy.f.carrier.' + k), (frame.adds || []).filter((a) => a.ask).flatMap((a) => [`energy.f.add.${c}.${a.id}`, `energy.f.add.${c}.${a.id}.tip`]), ['area.', 'area.tip.', 'value.', 'note.'].map((k) => 'energy.f.' + k + c));
      assert.deepEqual(keys.filter((k) => !has(k)), [], id + ': every name');
    }
    return 'ok';
  });

  test('energy frame: BR06 by the storeys and the built area, and the supplement of Denmark and the Faroes counted once and said so (P-1686)', async (assert) => {
    const f = await mod('analysis/energy-frame'); const set = D.require('data/rulesets').of('gl-energy-br06'); const { frame } = set.values; const one = (p) => { const x = f.evaluate(frame, { parts: [p] }).lines[0]; return [x.state, r2(x.value), r2(x.limit), x.missing.join(' ')]; };
    assert.deepEqual([one({ kind: 'homes', area: 200, built: 100, need: 30000 }), one({ kind: 'homesnorth', area: 200, built: 200, need: 50000 })], [['within', 150, 155.56, ''], ['over', 250, 230.56, '']], '(420 + 280 / 2) / 3.6 and (510 + 320) / 3.6');
    assert.deepEqual([one({ kind: 'other', area: 1000, built: 500, need: 1 })[2], one({ kind: 'othernorth', area: 1000, built: 500, need: 1 })[2]], [126.67, 151.25], '(290 + 280 / 2 + 13 000 / 500) / 3.6 and (350 + 325 / 2 + 16 000 / 500) / 3.6');
    assert.deepEqual([one({ kind: 'homes', area: 200, need: 1 }), one({ kind: 'homes', area: 200, built: 300, need: 1 }), one({ kind: 'homes', area: 200, built: 100 })], [['missing', 0.01, null, 'built'], ['missing', 0.01, null, 'built'], ['missing', null, 155.56, 'need']], 'nothing judged without the built area, or with one that cannot be');
    const say = (id, parts, energy) => { const s = D.require('data/rulesets').of(id); const input = { parts, energy }; return f.noteOf(s, input, f.evaluate(s.values.frame, input), t, String); }; const once = (kwh) => t('energy.f.shared', { kwh });
    const mixed = [{ kind: 'homes', area: 500 }, { kind: 'other', area: 500 }]; assert.ok(say('dk-energy-br18', mixed, { heat: 1 }).includes(once('1000')) && say('fo-energy-bk17', mixed, { heat: 1 }).includes(once('2200')), 'said for a mixed building');
    assert.ok(!say('dk-energy-br18', [mixed[0]], { heat: 1 }).includes(once('1000')) && !say('dk-energy-br18', [{ kind: 'homes', area: 900 }, { kind: 'other', area: 100 }], { heat: 1 }).includes(once('1000')), 'not where one frame holds');
    assert.ok(say('gl-energy-br06', [{ kind: 'homes', area: 200 }], {}).includes(t('energy.f.missing.need.heat')) && /BR24/.test(t('energy.f.note.GL')));
    return 'ok';
  });

  test('energy frame: a window by its energy balance, by BR18 § 258 (P-1641)', async (assert) => {
    const w = await mod('analysis/window-balance'); const rules = D.require('data/rulesets').valuesOf('dk-energy-br18').windows; const win = (u, g, roof = false) => ({ id: 1, name: 'F', u, g, roof });
    assert.deepEqual([r2(w.balance(rules.facade, 0.5, 0.8)), r2(w.balance(rules.roof, 0.4, 1.2))], [25.91, 29.57], '196.4 · 0.5 − 90.36 · 0.8 and 345 · 0.4 − 90.36 · 1.2');
    assert.deepEqual([win(0.8, 0.5), win(1.4, 0.5), win(1.4, 0.5, true), win(2, 0.5, true)].map((x) => w.judge([x], rules, null).state), ['within', 'over', 'within', 'over'], '−28.3 is under 0 on a facade');
    const some = w.judge([win(0.8, null), win(0.8, 0.5), win(null, 0.5)], rules, null); assert.deepEqual([some.state, some.open, some.low], ['open', 2, 0], 'without Uw or gw a window is not judged');
    const typed = w.judge([win(0.8, null), win(0.8, null)], rules, 0.5); assert.deepEqual([typed.state, typed.groups.length, typed.groups[0].count, typed.groups[0].typed], ['within', 1, 2, true]);
    assert.equal(w.judge([], rules, 0.5).state, 'empty');
    return 'ok';
  });

  test('energy frame: the windows of a model, with gw from it or typed (P-1641)', async (assert) => {
    const w = await mod('analysis/window-balance'); const datasets = D.require('data/datasets'); const rules = D.require('data/rulesets').valuesOf('dk-energy-br18').windows; let ds = null;
    try {
      ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house({ windows: true }).text], 'fonster.ifc'), { format: 'model' }, null, 'Fönsterhuset');
      const got = await w.windowsOf(ds.id);
      assert.deepEqual(got.windows.map((x) => [x.name, x.u, r2(x.g), x.roof]).sort((a, b) => (a[0] < b[0] ? -1 : 1)), [['F1', 1, 0.41, false], ['F2', 1, 0.41, false], ['F3', 1.3, null, false], ['Takljus', 1.2, 0.4, true]], 'Uw, the pane times its share, and the rooflight');
      const judged = w.judge(got.windows, rules, 0.45); const find = (name) => judged.groups.find((x) => x.names.includes(name)) || {};
      assert.deepEqual([judged.state, judged.low, find('F1').count, r2(find('F1').value), find('F1').ok, r2(find('F3').value), find('F3').typed, r2(find('Takljus').value), find('Takljus').ok], ['over', 3, 2, -9.34, false, -29.09, true, 29.57, true], 'each by its own place');
      assert.equal(w.tableOf(judged, t).rows.length, 3, 'windows alike are one row');
    } finally { if (ds) await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('energy frame: the views in Analysera for Norway, Denmark and Finland, and none of them for Sweden (P-1640, P-1641, P-1630)', async (assert) => {
    const country = D.require('data/country'); const before = country.choice(); const datasets = D.require('data/datasets'); const i18n = D.require('ui/i18n'); let ds = null; const root = document.createElement('div');
    try {
      ds = await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls: 2, spaces: true })], 'ram.ifc'), { format: 'model' }, null, 'Ramhuset');
      root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      const show = async (code) => { await country.set(code); await shell.activate('hantera'); shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'energy' } }); await shell.activate('analysera'); return waitFor(() => q('[data-energy-by]'), 30000, code + ': Visa'); };
      const choose = (el, value) => { el.value = value; el.dispatchEvent(new Event('change')); };
      const put = async (sel, value) => { const el = await waitFor(() => q(sel), 30000, sel); el.value = value; (el.control || el).dispatchEvent(new Event('change', { bubbles: true })); };
      const says = (text) => waitFor(() => root.textContent.includes(text), 30000, text);
      const swedish = await show('SE'); assert.deepEqual(Array.from(swedish.options).map((o) => o.value), ['parts', 'elements', 'number'], 'Sweden as before');
      let by = await show('NO'); assert.deepEqual(Array.from(by.options).map((o) => o.value), ['parts', 'elements', 'frame', 'measures', 'supply']); choose(by, 'frame');
      await says(t('energy.f.choose')); choose(await waitFor(() => q('[data-energy-frame-kind="0"]'), 30000, 'the use'), 'small');
      await put('[data-energy-frame-area="0"]', '160'); await put('[data-energy-frame-need="0"]', '16000');
      const verdict = (state, code, kind, value, limit) => t('energy.f.verdict.' + state, { kind: t(`energy.f.k.${code.toLowerCase()}.${kind}`), what: t('energy.f.value.' + code), value: i18n.formatNumber(value), limit: i18n.formatNumber(limit) });
      await says(verdict('within', 'NO', 'small', 100, 110)); assert.ok(q('[data-energy-frame-add="sun"]') && !q('[data-energy-frame-add="risk"]') && root.textContent.includes('TEK17 §§ 14-2–14-5'), 'what can be added, and the rules');
      by = await show('DK'); assert.deepEqual(Array.from(by.options).map((o) => o.value), ['parts', 'elements', 'frame', 'windows', 'transmission']); choose(by, 'frame');
      choose(await waitFor(() => q('[data-energy-frame-kind="0"] option[value="homes"]') && q('[data-energy-frame-kind="0"]'), 30000, 'Denmark\'s uses'), 'homes'); await put('[data-energy-frame-area="0"]', '200'); await put('[data-energy-frame-heat]', '9000');
      await says(verdict('over', 'DK', 'homes', 38.3, 35)); choose(await waitFor(() => q('[data-energy-by]'), 30000, 'Visa'), 'windows');
      await waitFor(() => q('[data-energy-window-g]'), 30000, 'gw'); await says(t('energy.w.note'));
      by = await show('FI'); choose(await waitFor(() => { const el = q('[data-energy-by]'); return el && !el.querySelector('option[value="windows"]') && el; }, 30000, 'no windows in Finland'), 'frame');
      choose(await waitFor(() => q('[data-energy-frame-kind="0"] option[value="flats"]') && q('[data-energy-frame-kind="0"]'), 30000, 'Finland\'s uses'), 'flats'); await waitFor(() => q('[data-energy-frame-add="timber"]') && q('[data-energy-frame-cool="0"]'), 30000, 'timber, and the carriers of the use');
      const kept = (await D.require('analysis/energy-number').kept(ds.id)).frames; assert.deepEqual([kept.NO.parts[0].kind, kept.DK.parts[0].kind, kept.FI.parts[0].kind], ['small', 'homes', 'flats'], 'kept by country');
    } finally { root.remove(); await country.set(before); if (ds) { await D.require('analysis/energy-number').keep(ds.id, undefined).catch(() => {}); await datasets.remove(ds.id).catch(() => {}); } }
    return 'ok';
  }, 240000);
})();
