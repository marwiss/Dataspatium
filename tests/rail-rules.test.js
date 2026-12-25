// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tracks against the railway authority's figures (data/rail-rules, analysis/cant-checks, P-1960): the deficiency and the excess of a known
 * radius, speed and superelevation in curves to both sides, every figure on its limit and just past it, and the card. Made-up lines only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = async () => D.ensure(['road'], () => ({ rules: D.require('data/rail-rules'), track: D.require('data/rulesets').of('se-rail-banutformning3').values.track }));
  /** @param {any} o what differs from freight trains of the second category at 140 km/h on a new main track */
  const opts = (o) => Object.assign({ v: 140, category: 2, track: 'main', spike: false, work: 'new', traffic: 'freight' }, o);
  const run = (/** @type {any[]} */ parts) => { let from = 0; return parts.map((p) => { const x = Object.assign({ from }, p); from += p.length; return x; }); };
  const line = (/** @type {any[]} */ plan, /** @type {any[]} */ cants, /** @type {any[]} */ profile = []) => ({ plan: run(plan), cants: run(cants), profile: run(profile), station: (/** @type {number} */ d) => 1000 + d });
  const rail = (/** @type {number} */ length, /** @type {number} */ a, b = a, /** @type {number} */ side = 1) => (side > 0 ? { type: 'x', length, left0: 0, left1: 0, right0: a / 1000, right1: b / 1000 } : { type: 'x', length, left0: a / 1000, left1: b / 1000, right0: 0, right1: 0 });
  /** A curve between transition curves of `t` m. */
  const curve = (/** @type {{r?: number, ha?: number, t?: number, ramp?: number, arc?: number, side?: number, kind?: string}} */ { r = 1000, ha = 110, t = 100, ramp = t, arc = 200, side = 1, kind = 'CLOTHOID' }) => {
    const k = side / r; return line([{ type: 'LINE', length: 100, k0: 0, k1: 0 }, { type: kind, length: t, k0: 0, k1: k }, { type: 'CIRCULARARC', length: arc, k0: k, k1: k }, { type: kind, length: t, k0: k, k1: 0 }, { type: 'LINE', length: 100, k0: 0, k1: 0 }],
      [rail(100, 0, 0, side), rail(ramp, 0, ha, side), rail(arc + 2 * (t - ramp), ha, ha, side), rail(ramp, ha, 0, side), rail(100, 0, 0, side)]);
  };
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ timeoutMs, /** @type {string} */ label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }

  test('rail rules: the deficiency and the excess of a known curve, to the left and to the right, by the trains and the speed (P-1960)', async (assert) => {
    const { rules, track } = await load(); const of = (/** @type {any} */ l, /** @type {string} */ check, o = {}) => rules.tryLine(l, track, opts(o)).filter((/** @type {any} */ x) => x.check === check);
    for (const side of [1, -1]) {
      const [lack] = of(curve({ side }), 'S03'); assert.deepEqual([Math.round(lack.value * 100) / 100, lack.asked, lack.state, lack.rule, lack.station], [121.28, 130, 'ok', 'K30530', 1200], `11.8 × 140² ÷ 1000 − 110, side ${side}`);
      assert.deepEqual(of(curve({ side }), 'S03', { category: 1 }).map((/** @type {any} */ x) => [x.asked, x.state]), [[100, 'fail']]); assert.deepEqual(of(curve({ side }), 'S03', { spike: true }).map((/** @type {any} */ x) => [x.asked, x.state]), [[80, 'fail']]);
      const [over] = of(curve({ side }), 'S04', { v: 30 }); assert.deepEqual([Math.round(over.value * 100) / 100, over.state], [99.38, 'ok'], 'the slow train'); assert.equal(of(curve({ side, ha: 115 }), 'S04', { v: 30 })[0].state, 'fail');
    }
    const wrong = curve({}); wrong.cants = curve({ side: -1 }).cants; assert.ok(of(wrong, 'S03')[0].value > 340, 'a curve that leans outwards');
    assert.deepEqual([[250, 1], [251, 1], [251, 3], [300, 6], [301, 6], [360, 10]].map(([v, category]) => rules.deficiency(track, opts({ v, category }))), [100, null, 130, 153, 100, 100]); assert.equal(of(curve({ r: 9000, ha: 20 }), 'S03', { v: 260, category: 1 })[0].state, 'none');
    return 'ok';
  });

  test('rail rules: every other figure on its limit and just past it (P-1960)', async (assert) => {
    const { rules, track } = await load(); const states = (/** @type {any} */ l, /** @type {string} */ check, o = {}) => rules.tryLine(l, track, opts(o)).filter((/** @type {any} */ x) => x.check === check).map((/** @type {any} */ x) => x.state); const worst = (/** @type {any} */ l, /** @type {string} */ check, o = {}) => { const s = states(l, check, o); return ['fail', 'ask', 'none', 'ok'].find((x) => s.includes(x)) || ''; };
    assert.deepEqual([150, 149].map((r) => worst(curve({ r }), 'S01')), ['ok', 'fail']); assert.deepEqual([[1000, 160], [1000, 165], [1000, 20], [1000, 15], [1000, 112], [290, 160], [200, 100], [200, 105]].map(([r, ha]) => worst(curve({ r, ha }), 'S02')), ['ok', 'fail', 'ok', 'fail', 'fail', 'ok', 'ok', 'fail']);
    // 110 mm at 140 km/h and q 5: 77 m as an exception, 100.1 m normally; the deficiency's 121.28 mm: 84.9 and 110.4 m.
    assert.deepEqual([101, 100, 77, 76].map((t) => worst(curve({ t }), 'S05')), ['ok', 'ask', 'ask', 'fail']); assert.deepEqual([111, 110, 85, 84].map((t) => worst(curve({ t }), 'S06')), ['ok', 'ask', 'ask', 'fail']); assert.equal(worst(curve({ t: 44 }), 'S05', { v: 40 }), 'ok'); assert.equal(worst(curve({ t: 43 }), 'S05', { v: 40 }), 'fail', 'never steeper than 2.5 mm a metre');
    assert.deepEqual([worst(curve({}), 'S07'), worst(curve({ ramp: 90 }), 'S07'), worst(curve({ t: 100.5 }), 'S07'), worst(curve({ kind: 'BLOSSCURVE' }), 'S07')], ['ok', 'fail', 'fail', 'fail']);
    const sudden = (/** @type {number} */ r) => line([{ type: 'LINE', length: 100, k0: 0, k1: 0 }, { type: 'CIRCULARARC', length: 100, k0: 1 / r, k1: 1 / r }], [rail(200, 0)]);
    assert.deepEqual([worst(sudden(9300), 'S08'), worst(sudden(9200), 'S08'), worst(sudden(2800), 'S08', { track: 'other' }), worst(sudden(2700), 'S08', { track: 'side' }), worst(sudden(2700), 'S08', { track: 'side', v: 100 })], ['ok', 'fail', 'ok', 'fail', 'ok']);
    assert.deepEqual([worst(curve({ arc: 35 }), 'S09'), worst(curve({ arc: 34 }), 'S09'), worst(curve({ arc: 34 }), 'S09', { work: 'old' }), worst(curve({ arc: 19 }), 'S09', { work: 'old' })], ['ok', 'fail', 'ok', 'fail']);
    const grade = (/** @type {number} */ g) => line([], [], [{ length: 100, g0: g, g1: g }]); assert.deepEqual([0.01, -0.012, 0.013].map((g) => worst(grade(g), 'S10')), ['ok', 'ask', 'fail']); assert.equal(worst(grade(0.025), 'S10', { traffic: 'passenger' }), 'ok'); assert.equal(worst(grade(0.003), 'S10', { traffic: 'parking' }), 'fail');
    const bend = (/** @type {number} */ r, /** @type {number} */ sign, /** @type {any[]} */ cants = []) => line([], cants, [{ length: r * 0.02, g0: -sign * 0.01, g1: sign * 0.01 }]);
    assert.deepEqual([5880, 5879, 3430, 3429].map((r) => worst(bend(r, -1), 'S11')), ['ok', 'ask', 'ask', 'fail']); assert.deepEqual([[3000, -1], [2999, -1], [2000, 1], [1999, 1]].map(([r, s]) => worst(bend(r, s), 'S11', { v: 80 })), ['ok', 'fail', 'ok', 'fail']); assert.deepEqual([[600, -1], [599, -1], [900, 1], [899, 1]].map(([r, s]) => worst(bend(r, s), 'S11', { v: 40, track: 'side' })), ['ok', 'fail', 'ok', 'fail']);
    assert.equal(worst(bend(4900, 1, [rail(100, 0, 100)]), 'S11', { v: 80 }), 'fail', 'through a ramp'); assert.equal(worst(bend(900, 1), 'S12', { v: 40 }), 'fail', '18 m is too short');
    const broken = (/** @type {number} */ step) => line([], [], [{ length: 100, g0: 0, g1: 0 }, { length: 100, g0: step, g1: step }]); assert.deepEqual([worst(broken(0.001), 'S12'), worst(broken(0.0011), 'S12'), worst(broken(0.0011), 'S12', { v: 40 }), worst(broken(0.001), 'S12', { v: 200 })], ['ok', 'fail', 'ok', 'fail']);
    return 'ok';
  });

  test('rail rules: the card tries a railway, says the edition and the requirement, and makes a table of every measure (P-1960)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]); await load(); await D.ensure(['import']); const { text } = D.require('tests/fixtures/track-fixture');
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      const ds = await D.require('io/import').run(new File([text], 'Banan.ifc'), { format: 'model' }, null, 'Banan'); made.push(ds.id); history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset'); shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'cant'); const press = (/** @type {string} */ q) => { const b = card.querySelector(q); (b.querySelector('button') || b).click(); }; const checks = D.require('analysis/cant-checks');
      press('[data-cant-run]'); await waitFor(() => card.querySelector('[data-cant-error]'), 30000, 'the word that a speed is to be given');
      const speed = card.querySelector('[data-cant-choice="v"]'); speed.value = '140'; speed.dispatchEvent(new Event('input', { bubbles: true })); press('[data-cant-run]'); await waitFor(() => card.querySelector('[data-cant-counts]'), 30000, 'the result');
      const r = await checks.run(ds.id, opts({ line: 0 })); const state = Object.fromEntries(r.checks.map((/** @type {any} */ c) => [c.id, c.status]));
      assert.deepEqual(['S01', 'S02', 'S03', 'S04', 'S05', 'S06', 'S07', 'S08', 'S09', 'S10', 'S11'].map((k) => state[k]), ['pass', 'pass', 'pass', 'pass', 'info', 'fail', 'pass', 'off', 'pass', 'info', 'off'], JSON.stringify(state));
      // What is allowed only as an exception is not called clean in the list (G763).
      const quality = D.require('docgen/model-quality'); const some = r.checks.filter((/** @type {any} */ c) => c.status === 'info'); assert.equal(r.exempt, some.reduce((/** @type {number} */ n, /** @type {any} */ c) => n + c.count, 0));
      const said = quality.outcome('cant', { checks: some, exempt: r.exempt }); assert.deepEqual([said.state, said.text], ['exempt', D.t('modelquality.exempt', { n: r.exempt })]); assert.equal(quality.outcome('cant', { checks: r.checks.filter((/** @type {any} */ c) => c.count), exempt: r.exempt }).state, 'warn');
      const shown = Array.from(card.querySelectorAll('[data-cant-check]')).map((x) => /** @type {Element} */ (x).getAttribute('data-cant-check')); for (const id of ['S05', 'S06', 'S10']) assert.ok(shown.includes(id), `${id} of ${shown}`);
      assert.ok(card.textContent.includes(r.edition) && /K30561/.test(card.textContent), card.textContent); assert.ok(!/rail\.cant\.|road\.line\.|road\.report\.|undefined|NaN/.test(card.textContent), card.textContent);
      const sent = await checks.defectsOf(ds.id, r); assert.equal(sent.defects.length, 3); const asked = shell.ctx.ui.dialog.prompt; shell.ctx.ui.dialog.prompt = async () => 'Spåret';
      try { press('[data-cant-table]'); const d = await waitFor(async () => (await datasets.list()).find((/** @type {any} */ y) => y.name === 'Spåret'), 10000, 'the table'); made.push(d.id); assert.equal(d.rowCount, r.rows.length); } finally { shell.ctx.ui.dialog.prompt = asked; }
      return 'ok';
    } finally { root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);
})();
