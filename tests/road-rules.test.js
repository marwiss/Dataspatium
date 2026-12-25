// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lines against the road authority's figures (data/road-rules, analysis/line-checks, P-1941): each figure of the tables on the limit and
 * just inside it, what needs the client's approval, a speed without a figure, the editions apart, and the card. Made-up lines only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = async () => D.ensure(['road'], () => ({ rules: D.require('data/road-rules'), sets: D.require('data/rulesets') }));
  const SET = 'se-road-vgu1';
  /** @param {any} o what differs from a new road without lighting whose curves have superelevation */
  const opts = (o) => Object.assign({ vr: 80, work: 'new', tilted: true, long: true, lit: false, bus: false }, o);
  const plan = (/** @type {any[]} */ parts) => ({ plan: parts.map((g, i) => Object.assign({ from: i * 100, length: 100, k0: 0, k1: 0, type: 'LINE' }, g)), profile: [], station: (/** @type {number} */ d) => 1000 + d });
  const arc = (/** @type {number} */ r) => ({ type: 'CIRCULARARC', k0: 1 / r, k1: 1 / r });
  const bend = (/** @type {number} */ r, /** @type {number} */ sign) => ({ plan: [], profile: [{ from: 50, length: r * 0.02, height: 0, g0: -sign * 0.01, g1: sign * 0.01 }], station: (/** @type {number} */ d) => d });
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ timeoutMs, /** @type {string} */ label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }

  test('road rules: every figure of the tables holds on the limit and not just inside it (P-1941)', async (assert) => {
    const { rules, sets } = await load(); const line = sets.of(SET).values.line; let tried = 0;
    const cases = /** @type {Array<[string, string, (r: number) => any, any]>} */ ([['tilted', 'G01', (r) => plan([arc(r)]), {}], ['level', 'G01', (r) => plan([arc(r)]), { tilted: false }], ['transition', 'G02', (r) => plan([{}, arc(r)]), {}],
      ['clothoid', 'G03', (a) => plan([{ type: 'CLOTHOID', k0: 0, k1: 100 / (a * a) }]), {}], ['crestLong', 'G06', (r) => bend(r, -1), {}], ['crestShort', 'G06', (r) => bend(r, -1), { long: false }], ['sagDark', 'G07', (r) => bend(r, 1), {}], ['sagLit', 'G07', (r) => bend(r, 1), { lit: true }]]);
    for (const [table, check, make, more] of cases) for (const vr of rules.SPEEDS) {
      const pair = line[table].by[vr]; const of = (/** @type {number} */ v, o = {}) => rules.tryLine(make(v), line, opts(Object.assign({ vr }, more, o))).find((/** @type {any} */ x) => x.check === check); const at = `${table} ${vr}`; tried++;
      if (!pair) { assert.equal(of(500).state, 'none', at + ': no figure, not tried'); continue; }
      const lower = pair[1] === undefined ? pair[0] : pair[1]; const first = of(pair[0]);
      assert.deepEqual([first.state, first.asked, first.rule], ['ok', pair[0], line[table].rule], at); assert.equal(of(pair[0] - 1).state, lower < pair[0] ? 'ask' : 'fail', at + ': just under'); assert.ok(of(lower).state !== 'fail', at + ': the lower one'); assert.equal(of(lower - 1).state, 'fail', at + ': under the lower one');
      const rebuilt = of(lower, { work: 'rebuilt' }).state; assert.equal(rebuilt, lower < pair[0] && ['transition', 'clothoid'].includes(table) ? 'ask' : 'ok', at + ': a rebuilt road');
    }
    assert.equal(tried, 80); return 'ok';
  });

  test('road rules: gradients, arcs that meet, kinds of elements, and a crest where a bus decides in the two editions (P-1941)', async (assert) => {
    const { rules, sets } = await load(); const line = sets.of(SET).values.line; const of = (/** @type {any} */ l, /** @type {string} */ check, o = {}, r = line) => { const x = rules.tryLine(l, r, opts(o)).find((/** @type {any} */ y) => y.check === check); return x ? x.state : ''; };
    const slope = (/** @type {number} */ g) => ({ plan: [], profile: [{ from: 0, length: 100, height: 0, g0: g, g1: g }], station: (/** @type {number} */ d) => d });
    assert.deepEqual([0.06, -0.06, 0.061, 0.08, -0.081].map((g) => of(slope(g), 'G08')), ['ok', 'ok', 'ask', 'ask', 'fail']); assert.equal(of(slope(0.08), 'G08', { work: 'rebuilt' }), 'ok');
    assert.deepEqual([[400, 600], [400, 601], [600, 1020], [600, 1030], [1100, 2200], [1100, 2210]].map(([a, b]) => of(plan([arc(a), arc(b)]), 'G04')), ['ok', 'fail', 'ok', 'fail', 'ok', 'fail']);
    assert.deepEqual([[2500, -2500], [2499, -4000]].map(([a, b]) => of(plan([arc(a), arc(b)]), 'G04')), ['ok', 'fail'], 'a reverse curve');
    assert.deepEqual([of(plan([{ type: 'BLOSSCURVE', k1: 1 / 400 }]), 'G05'), of(plan([{}, { type: 'CLOTHOID', k1: 1 / 400 }, Object.assign(arc(400), { k0: 1 / 400 })]), 'G05'), of(plan([{}, { type: 'CLOTHOID', k1: 1 / 400 }, arc(400)]), 'G02')], ['fail', '', '']);
    const two = sets.of('se-road-vgu2').values.line; assert.deepEqual([line, two].map((r) => of(bend(5170, -1), 'G06', { bus: true }, r)), ['fail', 'ok'], 'the editions differ for a bus at 80');
    assert.deepEqual([line.tilted, two.tilted].map((x) => x.by[80]), [[400, 300], [400, 300]]); assert.equal(rules.tryLine(plan([arc(300)]), line, opts({}))[0].station, 1000);
    return 'ok';
  });

  test('road rules: the card tries a model, says the edition and the requirement, and makes a table of every measure (P-1941)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]); await load(); await D.ensure(['import']); const text = D.require('tests/fixtures/road-fixture').text(1);
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      const ds = await D.require('io/import').run(new File([text], 'Infart.ifc'), { format: 'model' }, null, 'Infart'); made.push(ds.id); history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset'); shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'line-check'); const press = (/** @type {string} */ q) => { const b = card.querySelector(q); (b.querySelector('button') || b).click(); }; const checks = D.require('analysis/line-checks');
      press('[data-line-check-run]'); await waitFor(() => card.querySelector('[data-line-check-error]'), 30000, 'the word that a speed is to be chosen');
      const vr = card.querySelector('[data-line-check-choice="vr"]'); const box = vr.matches('select') ? vr : vr.querySelector('select'); box.value = '120'; box.dispatchEvent(new Event('change', { bubbles: true }));
      press('[data-line-check-run]'); await waitFor(() => card.querySelector('[data-line-check-counts]'), 30000, 'the result');
      const r = await checks.run(ds.id, opts({ vr: 120, line: 0 })); const state = Object.fromEntries(r.checks.map((/** @type {any} */ c) => [c.id, c.status])); const shown = Array.from(card.querySelectorAll('[data-line-check-check]')).map((x) => /** @type {Element} */ (x).getAttribute('data-line-check-check'));
      assert.ok(r.rows.length && r.checks.some((/** @type {any} */ c) => c.count), JSON.stringify(state)); for (const c of r.checks) if (c.count) assert.ok(shown.includes(c.id), `${c.id} of ${shown}`);
      assert.ok(card.textContent.includes(r.edition) && /K\d{6}/.test(card.textContent), card.textContent); assert.ok(!/road\.line\.|road\.report\.|align\.type\.|undefined|NaN/.test(card.textContent), card.textContent);
      const sent = await checks.defectsOf(ds.id, r); const issues = await D.require('analysis/defect-issues').issuesOf(await datasets.get(ds.id), sent.defects, sent);
      assert.equal(issues.length, r.checks.filter((/** @type {any} */ c) => c.count).length); for (const x of issues) assert.ok(x.description.includes(r.edition) && /K\d{6}/.test(x.description), 'the issue names the edition and the requirement: ' + x.description);
      const asked = shell.ctx.ui.dialog.prompt; shell.ctx.ui.dialog.prompt = async () => 'Måtten';
      try { press('[data-line-check-table]'); const d = await waitFor(async () => (await datasets.list()).find((/** @type {any} */ y) => y.name === 'Måtten'), 10000, 'the table'); made.push(d.id); assert.equal(d.rowCount, r.rows.length); } finally { shell.ctx.ui.dialog.prompt = asked; }
      return 'ok';
    } finally { root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);
})();
