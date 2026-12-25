// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The lint of an IDS file (data/ids-lint) as a card: the findings counted by severity, then each with its rule, its
 * specification, what is wrong and the suggestion ("did you mean"). Shown wherever an IDS file is shown or used before a check: the
 * IDS view in Bearbeta, the IDS file's page in Kontrollera and the IDS check in Analysera. It runs without Python; the schema tables
 * are read the first time it is shown. A file with Pset_ or Qto_ sets gets a button that tries them against the standard's templates,
 * which starts Python (IfcOpenShell); once read, they are tried in every file of the session.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ids-lint-view', ['ui/base', 'ui/basic', 'data/ids-lint'], (base, basic, idsLint) => {
    const { h, t, i18n, replace } = base;
    /** The badge of each severity. */
    const KIND = { error: 'error', warning: 'warn', info: '' };
    /** The findings listed at most; the count tells the rest. */
    const SHOWN = 100;

    /**
     * The card of a lint's result.
     * @param {ReturnType<typeof idsLint.check>} result @param {{onStandard?: () => Promise<void>}} [options] `onStandard` reads the
     *   standard's templates and shows the lint again @returns {HTMLElement}
     */
    function card(result, options = {}) {
      const n = idsLint.counts(result);
      const findings = result.findings || [];
      const summary = findings.length
        ? t('ids.lint.summary', { errors: i18n.formatNumber(n.error), warnings: i18n.formatNumber(n.warning), infos: i18n.formatNumber(n.info) })
        : t('ids.lint.clean', { n: i18n.formatNumber(result.specifications || 0) });
      const item = (f) => h('li', { class: 'dm-small', 'data-ids-lint-rule': f.rule, 'data-ids-lint-severity': f.severity, 'data-ids-lint-nr': String(f.nr) },
        h('dm-badge', { text: t('ids.lint.severity.' + f.severity), kind: KIND[f.severity] || null }), ' ',
        h('span', { class: 'dm-mono dm-xs', text: f.rule }), ' ',
        h('span', { text: f.nr ? `${f.nr}. ${f.spec || t('ids.spec.unnamed')}: ${f.message}` : f.message }),
        f.suggestion ? h('span', { class: 'dm-help', 'data-ids-lint-suggestion': '', text: ' ' + t('ids.lint.suggest', { s: f.suggestion }) }) : null,
        h('span', { class: 'dm-help dm-xs', text: ' (' + f.path + ')' }));
      return h('div', { class: 'dm-card dm-stack-sm', 'data-ids-lint': String(findings.length), 'data-ids-lint-ok': result.ok ? 'true' : 'false' },
        h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: t('ids.lint.title') }),
          h('dm-badge', { text: n.error ? t('ids.lint.badge.errors', { n: i18n.formatNumber(n.error) }) : n.warning ? t('ids.lint.badge.warnings', { n: n.warning }) : t('ids.lint.badge.ok'), kind: n.error ? 'error' : n.warning ? 'warn' : 'ok' })),
        h('p', { class: 'dm-help dm-small', 'data-ids-lint-summary': '', text: summary }),
        findings.length ? h('ul', { class: 'dm-stack-xs' }, findings.slice(0, SHOWN).map(item)) : null,
        findings.length > SHOWN ? h('p', { class: 'dm-help dm-small', text: t('ids.lint.more', { shown: i18n.formatNumber(SHOWN), n: i18n.formatNumber(findings.length) }) }) : null,
        result.tables ? null : h('p', { class: 'dm-warn dm-small', 'data-ids-lint-notables': '', text: t('ids.lint.notables') }),
        standardRow(result, options.onStandard),
        h('p', { class: 'dm-help dm-xs', text: t('ids.lint.scope') }));
    }
    /** What stands about the standard's sets: tried, or the button that tries them; nothing for a file without them. */
    function standardRow(result, onStandard) {
      const s = result.standard;
      if (!s || !s.versions.length) return null;
      if (s.tried) return h('p', { class: 'dm-help dm-small', 'data-ids-lint-standard': 'tried', text: t('ids.lint.standard.tried', { versions: s.versions.join(', ') }) });
      if (!onStandard) return null;
      const said = h('span', { class: 'dm-help dm-small', role: 'status', text: t('ids.lint.standard.help') });
      const go = basic.button({ label: t('ids.lint.standard.run'), icon: 'check', size: 'sm', title: t('ids.lint.standard.run.tip'), 'data-ids-lint-standard-run': '', onClick: async () => {
        go.loading = true; said.textContent = t('ids.lint.standard.busy');
        try { await onStandard(); } catch (err) {
          D.log('ids-lint', err);
          go.loading = false; said.textContent = t('ids.lint.standard.failed', { message: String((err && err.message) || err) });
        }
      } });
      return h('div', { class: 'dm-row-wrap', 'data-ids-lint-standard': 'waiting' }, go, said);
    }

    /**
     * A place that shows the lint of an IDS file: a progress line at once, the card when the lint is done. `source` gives the file's
     * text or bytes (or null: nothing is shown). `onDone` gets the result (the IDS view marks its specifications with it).
     * @param {string|Uint8Array|(() => Promise<string|Uint8Array|null>)} source
     * @param {{onDone?: (result: ReturnType<typeof idsLint.check>) => void}} [options]
     * @returns {HTMLElement}
     */
    function mount(source, options = {}) {
      const el = h('div', { 'data-ids-lint-place': 'busy' }, h('dm-progress', { indeterminate: true, label: t('ids.lint.busy') }));
      (async () => {
        const got = typeof source === 'function' ? await source() : source;
        if (got === null || got === undefined) { replace(el); el.setAttribute('data-ids-lint-place', 'none'); return; }
        const text = typeof got === 'string' ? got : new TextDecoder().decode(got);
        const show = async () => {
          const result = await idsLint.lint(text);
          replace(el, card(result, { onStandard: async () => { await idsLint.standards(text); await show(); } }));
          el.setAttribute('data-ids-lint-place', 'done');
          if (options.onDone) options.onDone(result);
        };
        await show();
      })().catch((err) => {
        D.log('ids-lint', err);
        replace(el, h('p', { class: 'dm-warn dm-small', text: t('ids.lint.failed') }));
        el.setAttribute('data-ids-lint-place', 'failed');
      });
      return el;
    }
    /**
     * The bytes of an IDS dataset's file (its original, io/importers/ids), or null.
     * @param {string} id @returns {Promise<Uint8Array|null>}
     */
    async function originalOf(id) {
      const files = D.require('data/dataset-files');
      const first = (await files.list(id, 'original'))[0];
      const got = first ? await files.read(id, first.name) : null;
      return got ? got.bytes : null;
    }
    return { card, mount, originalOf };
  });
})();
