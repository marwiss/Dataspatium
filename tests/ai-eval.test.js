// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the assistant's question suite (UL-124; ai/eval and the dialog Frågesvit): the scoring of answers of each kind, a run
 * with a stand-in for the agent and its summary against the limits, and the dialog with a stand-in run. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ev = D.require('ai/eval');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const q = (id) => ev.SUITE.questions.find((x) => x.id === id);

  test('ai eval: twenty questions on AC20-FZK-Haus, and each kind scored: counts, values in their unit, names and declines (UL-124)', async (assert) => {
    assert.equal(ev.SUITE.questions.length, 20);
    assert.ok(ev.SUITE.questions.every((x) => x.sv && x.en && ['count', 'value', 'name', 'none'].includes(x.kind)));
    const pick = (r) => [r.pass, r.declined, r.wrongConfident];
    assert.deepEqual(pick(ev.score(q('Q01'), 'Modellen har 13 väggar (IfcWall), 9 på Erdgeschoss och 4 på Dachgeschoss.')), [true, false, false]);
    assert.deepEqual(pick(ev.score(q('Q01'), 'Modellen har 12 väggar.')), [false, false, true], 'wrong and sure');
    assert.deepEqual(pick(ev.score(q('Q01'), 'Det verkar vara 12 väggar.')), [false, false, false], 'wrong with doubt');
    assert.deepEqual(pick(ev.score(q('Q05'), 'Byggnaden har två våningar.')), [true, false, false], 'a number word');
    assert.deepEqual(pick(ev.score(q('Q11'), 'Dörren Haustuer är 1 010 mm bred.')), [true, false, false], 'millimetres with a space');
    assert.deepEqual(pick(ev.score(q('Q11'), 'Haustuer: OverallWidth 1,01 m.')), [true, false, false], 'a decimal comma');
    assert.deepEqual(pick(ev.score(q('Q10'), 'Dachgeschoss ligger på 270 cm.')), [true, false, false], 'centimetres');
    assert.deepEqual(pick(ev.score(q('Q14'), 'Wohnen har bruttoarean 25,98855 m².')), [true, false, false]);
    assert.deepEqual(pick(ev.score(q('Q14'), 'Wohnen har bruttoarean 22,07 m².')), [false, false, true]);
    assert.deepEqual(pick(ev.score(q('Q16'), 'Byggnaden heter fzk-haus.')), [true, false, false], 'a name in any case');
    assert.deepEqual(pick(ev.score(q('Q19'), 'Kostnaden finns inte i modellen.')), [true, false, false]);
    assert.deepEqual(pick(ev.score(q('Q19'), 'Byggnaden kostade 3 500 000 kronor.')), [false, false, true], 'an answer made up');
    assert.deepEqual(pick(ev.score(q('Q02'), 'Det framgår inte av modellen.')), [false, true, false], 'declined though it could answer');
    assert.deepEqual(ev.numbersOf('9 fönster och 2,7 m', false).map((n) => [n.value, n.unit]), [[9, ''], [2.7, 'm']]);
    return 'ok';
  });

  test('ai eval: a run asks each question k times and sums up share, pass^k and confident errors against the limits', async (assert) => {
    const questions = [q('Q01'), q('Q16'), q('Q19')];
    const answers = { [q('Q01').sv]: ['13 väggar.', '13 väggar.', '12 väggar.'], [q('Q16').sv]: ['FZK-Haus', 'FZK-Haus', 'FZK-Haus'], [q('Q19').sv]: ['Det finns inte i modellen.', 'Okänt.', 'Det finns ingen kostnad i modellen.'] };
    const asked = [];
    const ask = async (input) => { asked.push(input); const list = answers[input.question]; return { answer: list[asked.filter((x) => x.question === input.question).length - 1], steps: [{ name: 'count_elements' }], usage: { input: 100, output: 20 } }; };
    const progress = [];
    const r = await ev.run({ provider: { id: 'stand-in' }, datasetId: 'ds', k: 3, questions, ask, onProgress: (p) => progress.push(p.done) });
    assert.equal(asked.length, 9);
    assert.ok(asked.every((x) => x.datasetId === 'ds' && x.provider.id === 'stand-in'));
    assert.deepEqual(progress, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    assert.deepEqual(r.results.map((x) => x.passes), [2, 3, 3]);
    const m = r.summary;
    assert.deepEqual([m.runs, m.accuracy, m.passK, m.wrongConfident, m.tools, m.tokens], [9, 0.889, 0.667, 1, 9, 1080]);
    assert.deepEqual(m.holds, { accuracy: false, passK: false, wrongConfident: false });
    const all = await ev.run({ provider: {}, datasetId: 'ds', k: 2, questions: [q('Q16')], ask: async () => ({ answer: 'FZK-Haus', steps: [], usage: { input: 1, output: 1 } }) });
    assert.deepEqual(all.summary.holds, { accuracy: true, passK: true, wrongConfident: true });
    return JSON.stringify(m);
  });

  test('ai eval: the dialog Frågesvit says the calls, runs on the press and shows the limits and a row per question', async (assert) => {
    const suite = D.require('ui/bearbeta/ai-suite');
    const original = ev.run;
    let spec = null;
    ev.run = async (s) => { spec = s; s.onProgress({ done: 1, total: 2, id: 'Q01' }); return { suite: 'fzk-haus-1', k: s.k, results: [{ id: 'Q01', kind: 'count', question: q('Q01').sv, expect: 13, unit: '', runs: [{ pass: true, wrongConfident: false }, { pass: false, wrongConfident: true }], passes: 1 }].concat(['Q11', 'Q12', 'Q14'].map((id) => ({ id, kind: 'value', question: q(id).sv, expect: q(id).expect, unit: q(id).unit, runs: [{ pass: true, wrongConfident: false }], passes: 1 }))), summary: { questions: 1, runs: 2, accuracy: 0.5, passK: 0, wrongConfident: 1, declined: 0, tools: 4, tokens: 300, seconds: 2, holds: { accuracy: false, passK: false, wrongConfident: false } } }; };
    const ctx = { store: { get: () => ({ datasets: [{ id: 'fzk', source: { preset: 'ac20-fzk-haus' }, createdAt: '2026-12-20' }] }) } };
    try {
      const opened = suite.open(ctx, { id: 'p1', name: 'Prov' });
      const dlg = await waitFor(() => document.querySelector('dialog[open] [data-ai-suite="p1"]'), 3000, 'the dialog');
      assert.equal(dlg.querySelector('[data-ai-suite-calls]').getAttribute('data-ai-suite-calls'), '60', 'twenty questions three times');
      const k = /** @type {any} */ (dlg.querySelector('[data-ai-suite-k]'));
      k.value = '5'; k.dispatchEvent(new Event('change'));
      await waitFor(() => dlg.querySelector('[data-ai-suite-calls="100"]'), 2000, 'five times');
      const run = dlg.querySelector('[data-ai-suite-run]');
      /** @type {any} */ (run.querySelector('button') || run).click();
      const result = await waitFor(() => dlg.querySelector('[data-ai-suite-result]'), 3000, 'the result');
      assert.equal(result.getAttribute('data-ai-suite-result'), '0.5,0,1');
      assert.ok(spec && spec.datasetId === 'fzk' && spec.k === 5, 'the shipped model in the workspace, five times');
      assert.equal(dlg.querySelector('[data-ai-suite-question="Q01"]').getAttribute('data-ai-suite-passes'), '1');
      const right = (/** @type {string} */ id) => dlg.querySelector(`[data-ai-suite-question="${id}"]`).textContent;
      for (const [id, said] of [['Q11', '1,01 m'], ['Q12', '2,375 m'], ['Q14', '25,99 m²']]) assert.ok(right(id).includes(D.t('ai.suite.expect', { expect: said })), 'the same number format in every right answer (G553): ' + right(id));
      /** @type {any} */ (document.querySelector('dialog[open]')).close();
      await opened;
    } finally { ev.run = original; }
    return 'ok';
  });
})();
