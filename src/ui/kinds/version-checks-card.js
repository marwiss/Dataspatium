// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Kontroller vid ny version in Kontrollera for an IFC model (P-351): the person chooses which checks run by themselves when
 * the model gets a new version, and sees each run against the one before (data/version-checks). Nothing runs until a check is chosen.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/version-checks-card', ['ui/base', 'ui/basic', 'data/version-watch', 'data/version-checks', 'ui/consent-way', 'docgen/model-quality'], (base, basic, watch, checks, consentWay, quality) => {
    const { h, t, i18n, replace } = base;
    const BADGE = { worse: 'error', better: 'ok', same: null, first: null, error: 'warn' };
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);

    /** @param {any} ctx @param {any} ds the model dataset */
    function card(ctx, ds) {
      const { ui, store } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'version-checks' });
      const s = { line: /** @type {any} */ (null), busy: false, auto: false, error: '' };
      const idsFiles = () => store.get().datasets.filter((d) => d.kind === 'ids');
      const nameOf = (check) => { if (!check.startsWith('ids:')) return t('versioncheck.' + check); const d = store.get().datasets.find((x) => x.id === check.slice(4)); return d ? d.name : t('versioncheck.ids.gone'); };
      const fail = (err) => { s.error = String((err && err.message) || err); draw(); };
      /** The model as it is now: it may have got a version since the card was made. */
      const now = () => store.get().datasets.find((d) => d.id === ds.id) || ds;
      /** The line read; the card is drawn anew only when there is something new in it, or its checks begin or end by themselves. */
      const load = async () => { const line = watch.lineOf(await watch.lines(), now()); if (watch.running(ds.id) !== s.auto || JSON.stringify(line) !== JSON.stringify(s.line)) { s.line = line; draw(); } };
      // Checks that run by themselves while the card stands are seen in it (P-2073), until the list it is in goes away (ui/modes/model-checks).
      /** @type {any} */ (el).release = watch.subscribe((meta) => { if (meta.id === ds.id || (watch.documentOf(meta) && watch.documentOf(meta) === watch.documentOf(now()))) load().catch(fail); });
      const change = (fn) => watch.update(ds, fn).then((line) => { s.line = line; s.error = ''; draw(); }).catch(fail);
      const toggle = (check, on) => change((l) => { const list = l.checks.filter((c) => c !== check).concat(on ? [check] : []); return list.length || l.runs.length ? Object.assign({}, l, { checks: list }) : null; });
      async function run() {
        if (s.busy) return;
        s.busy = true; s.error = ''; draw();
        try { s.line = await checks.run(now()); } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; draw();
      }
      /** One check's answer in a run: a number counts places found, and the findings they are of stand under it, as in the check's own row (J147). @param {any} r @param {string} check */
      function cell(r, check) {
        if (!r) return h('span', { text: '–' });
        const diff = r.before === null || r.n === null ? 0 : r.n - r.before;
        return h('div', { 'data-version-state': r.state, title: r.error || (r.python ? t('model.ids.python.n', { n: r.python }) : null) },
          r.state === 'error' ? h('dm-badge', { kind: 'warn', text: t('versioncheck.failed') }) : [r.checks ? t('versioncheck.hits', { n: fmt(r.n) }) : fmt(r.n), diff ? ' ' : '', diff ? h('dm-badge', { kind: BADGE[r.state], text: (diff > 0 ? '+' : '−') + fmt(Math.abs(diff)) }) : null, r.checks && r.checks.length ? h('div', { class: 'dm-help dm-xs', 'data-version-findings': check, text: quality.outcome(check, { checks: r.checks }).text }) : null]);
      }
      /** The runs, the newest first, each with its checks under it: a panel is too narrow for a table with a column per check. */
      function runsOf(line) {
        const list = Array.from(new Set(line.checks.concat(line.runs.flatMap((r) => Object.keys(r.results)))));
        return h('div', { class: 'dm-stack-sm', 'data-version-runs': String(line.runs.length) }, line.runs.slice(0, 8).map((r, i) => {
          const got = checks.against(line, i); const kv = /** @type {any} */ (h('dm-kv')); kv.items = list.map((c) => ({ label: nameOf(c), value: cell(got[c], c) }));
          return h('div', { class: 'dm-stack-sm' }, h('h4', { class: 'dm-small', text: [r.label || t('versioncheck.why.' + r.why), i18n.formatDateTime(r.at)].join(' · ') }), kv);
        }));
      }
      function draw() {
        s.auto = watch.running(ds.id);
        const chosen = (s.line && s.line.checks) || [];
        const all = checks.CHECKS.concat(idsFiles().map((d) => 'ids:' + d.id)).concat(chosen.filter((c) => c.startsWith('ids:') && !idsFiles().some((d) => 'ids:' + d.id === c)));
        replace(el,
          h('h3', { text: t('versioncheck.title') }),
          h('p', { class: 'dm-help', text: t('versioncheck.help') }),
          h('div', { class: 'dm-row-wrap' }, all.map((c) => {
            const sw = /** @type {any} */ (h('dm-switch', { label: nameOf(c), 'data-version-check': c }));
            sw.checked = chosen.includes(c);
            sw.addEventListener('change', () => toggle(c, !!sw.checked));
            return sw;
          })),
          chosen.length ? h('div', { class: 'dm-row-wrap' },
            basic.select(t('versioncheck.when'), ['version', 'change'].map((v) => ({ value: v, label: t('versioncheck.when.' + v) })), s.line.when, (v) => change((l) => Object.assign({}, l, { when: v }))),
            ui.button({ label: t('versioncheck.now'), icon: 'play', size: 'sm', loading: s.busy || s.auto, title: t('versioncheck.now.hint'), 'data-version-run': '', onClick: run })) : null,
          s.auto ? h('dm-progress', { indeterminate: true, label: t('versioncheck.running'), 'data-version-running': '' }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-version-error': '', text: s.error }) : null, consentWay.button(s.error, run),
          s.line && s.line.runs.length ? runsOf(s.line) : null);
      }
      draw();
      load().catch(fail);
      return el;
    }
    return { card };
  });
})();
