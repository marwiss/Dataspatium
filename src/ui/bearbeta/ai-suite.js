// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The dialog Frågesvit, from a provider's row in the AI providers' dialog (UL-124): the assistant's question suite (ai/eval) run
 * against the provider on the shipped AC20-FZK-Haus, imported first when the workspace lacks it. The person chooses how many times
 * each question is asked, starts the run and can stop it; the dialog shows the progress, then the share right, pass^k, the wrong but
 * confident and whether each limit holds, and a row per question with its passes. Every question is a call to the provider after the
 * consent for its host, so the dialog says how many calls a run makes before it starts.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ai-suite', ['ui/base', 'ui/basic', 'ui/overlays', 'ai/eval'], (base, basic, overlays, evalSuite) => {
    const { h, t, i18n, replace } = base;
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);
    const pct = (x) => `${Math.round((Number(x) || 0) * 100)} %`;

    /** The suite's model in the workspace, the newest import of the shipped file; null when there is none. @param {any} store */
    function modelOf(store) {
      const hits = store.get().datasets.filter((d) => d.source && d.source.preset === evalSuite.SUITE.model);
      return hits.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0] || null;
    }

    /**
     * Open the dialog for one provider. @param {any} ctx the shell context @param {any} provider
     * @returns {Promise<void>}
     */
    async function open(ctx, provider) {
      const { store } = ctx;
      const s = { k: 3, busy: false, done: 0, total: 0, error: '', result: /** @type {any} */ (null), controller: /** @type {AbortController|null} */ (null) };
      const body = h('div', { class: 'dm-stack-sm', 'data-ai-suite': provider.id });
      const kSelect = /** @type {any} */ (h('dm-select', { label: t('ai.suite.k'), 'data-ai-suite-k': '' }));
      kSelect.options = [3, 4, 5].map((k) => ({ value: String(k), label: String(k) }));
      kSelect.value = String(s.k);
      kSelect.addEventListener('change', () => { s.k = Number(kSelect.value) || 3; draw(); });

      async function run() {
        if (s.busy) return;
        s.busy = true; s.error = ''; s.result = null; s.done = 0; s.total = evalSuite.SUITE.questions.length * s.k; s.controller = new AbortController();
        draw();
        try {
          let ds = modelOf(store);
          if (!ds) {
            const samples = D.require('ui/import/sample-models');
            const p = samples.list().find((x) => x.id === evalSuite.SUITE.model);
            ds = await samples.importModel(p);
          }
          s.result = await evalSuite.run({ provider, datasetId: ds.id, k: s.k, language: i18n.language() === 'en' ? 'en' : 'sv', signal: s.controller.signal,
            onProgress: (p) => { s.done = p.done; const bar = body.querySelector('[data-ai-suite-progress]'); if (bar) { bar.setAttribute('value', String(Math.round(p.done / p.total * 100))); bar.setAttribute('label', t('ai.suite.progress', { done: fmt(p.done), total: fmt(p.total) })); } } });
        } catch (err) {
          if (!(err && err.name === 'ConsentError')) s.error = String((err && err.message) || err);
        }
        s.busy = false; s.controller = null; draw();
      }
      const holds = (ok, label) => h('dm-badge', { kind: ok ? 'ok' : 'error', text: label });
      function resultView(r) {
        const m = r.summary;
        return h('div', { class: 'dm-stack-sm', 'data-ai-suite-result': [m.accuracy, m.passK, m.wrongConfident].join(',') },
          h('div', { class: 'dm-row-wrap' },
            holds(m.holds.accuracy, t('ai.suite.accuracy', { pct: pct(m.accuracy) })),
            holds(m.holds.passK, t('ai.suite.passk', { k: fmt(r.k), pct: pct(m.passK) })),
            holds(m.holds.wrongConfident, t('ai.suite.wrong', { n: fmt(m.wrongConfident) }))),
          h('p', { class: 'dm-help dm-small', text: t('ai.suite.summary', { runs: fmt(m.runs), declined: fmt(m.declined), tools: fmt(m.tools), tokens: fmt(m.tokens), s: fmt(m.seconds) }) }),
          h('ul', { class: 'dm-stack-xs' }, r.results.map((q) => {
            const wrong = q.runs.filter((x) => x.wrongConfident).length;
            const expect = q.expect === null ? t('ai.suite.none') : Array.isArray(q.expect) ? q.expect.join(', ') : `${fmt(q.expect)}${q.unit ? ' ' + q.unit : ''}`;
            return h('li', { class: 'dm-small', 'data-ai-suite-question': q.id, 'data-ai-suite-passes': String(q.passes) },
              h('div', { class: 'dm-row' }, h('span', { class: 'dm-grow', text: `${q.id} ${q.question}` }), h('dm-badge', { kind: q.passes === q.runs.length ? 'ok' : q.passes ? 'warn' : 'error', text: `${fmt(q.passes)}/${fmt(q.runs.length)}` })),
              h('span', { class: 'dm-help dm-xs', text: t('ai.suite.expect', { expect }) + (wrong ? ' · ' + t('ai.suite.wrong', { n: fmt(wrong) }) : '') }));
          })));
      }
      function draw() {
        const n = evalSuite.SUITE.questions.length;
        replace(body,
          h('p', { class: 'dm-help', text: t('ai.suite.help', { n: fmt(n), model: 'AC20-FZK-Haus' }) }),
          h('div', { class: 'dm-row-wrap' }, kSelect,
            s.busy ? basic.button({ label: t('common.cancel'), size: 'sm', title: t('ai.suite.stop.hint'), 'data-ai-suite-stop': '', onClick: () => { if (s.controller) s.controller.abort(); } })
              : basic.button({ label: t('ai.suite.run'), icon: 'list-checks', size: 'sm', title: t('ai.suite.run.hint'), 'data-ai-suite-run': '', onClick: run })),
          h('p', { class: 'dm-help dm-xs', 'data-ai-suite-calls': String(n * s.k), text: t('ai.suite.calls', { n: fmt(n * s.k), name: provider.name }) }),
          s.busy ? h('dm-progress', { value: String(Math.round(s.done / Math.max(1, s.total) * 100)), label: t('ai.suite.progress', { done: fmt(s.done), total: fmt(s.total) }), 'data-ai-suite-progress': '' }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-ai-suite-error': '', text: s.error }) : null,
          s.result ? resultView(s.result) : null);
      }
      draw();
      await overlays.dialog.open({ title: t('ai.suite.title', { name: provider.name }), size: 'lg', body, actions: [{ label: t('common.close'), value: null }] });
      if (s.controller) s.controller.abort();
    }

    return { open, modelOf };
  });
})();
