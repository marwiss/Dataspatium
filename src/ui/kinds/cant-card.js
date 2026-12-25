// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Rälsförhöjning och spårgeometri in Kontrollera (P-1960): the speed and what the track is for, then the lines' superelevation, its
 * deficiency and excess, ramps, transition curves, radii and gradients against the figures in effect (analysis/cant-checks).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/cant-card', ['ui/base', 'ui/basic', 'ui/fields', 'ui/kinds/check-list', 'analysis/cant-checks', 'data/rail-rules', 'data/ruleset-choice', 'data/datasets'], (base, basic, _fields, checkList, cantChecks, railRules, choice, datasets) => {
    const { h, t, i18n, replace } = base; const fmt = (/** @type {any} */ n, d = 0) => i18n.formatNumber(Number(n) || 0, { maximumFractionDigits: d });

    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>}|null} null for a model without a railway's lines, or where no figures hold */
    function create(ctx, ds) {
      if (!cantChecks.offered(ds)) return null; const { ui, store, shell } = ctx;
      const s = /** @type {any} */ ({ v: 0, category: 2, line: 0, track: 'main', work: 'new', traffic: 'freight', spike: false }); let lines = /** @type {any[]} */ ([]);
      const box = h('div', { class: 'dm-stack-sm' });
      const pick = (/** @type {string} */ key, /** @type {Array<[any, string]>} */ list) => basic.select(t('rail.cant.' + key), list.map(([value, label]) => ({ value: String(value), label })), String(s[key]), (/** @type {string} */ v) => { s[key] = typeof s[key] === 'boolean' ? v === 'true' : typeof s[key] === 'number' ? Number(v) : v; }, { inline: '', title: t(`rail.cant.${key}.tip`), 'data-cant-choice': key });
      const of = (/** @type {string} */ key, /** @type {string[]} */ list) => pick(key, list.map((v) => [v, t(`rail.cant.${key}.${v}`)]));
      function draw() {
        const speed = h('dm-input', { label: t('rail.cant.v'), type: 'number', min: '1', max: String(cantChecks.FASTEST), step: '5', value: s.v ? String(s.v) : '', 'data-cant-choice': 'v', title: t('rail.cant.v.tip') });
        speed.addEventListener('input', () => { s.v = Number(String(/** @type {any} */ (speed).value).replace(',', '.')) || 0; });
        replace(box, h('div', { class: 'dm-row-wrap' }, speed, pick('category', railRules.CATEGORIES.map((n) => [n, String(n)])), lines.length > 1 ? pick('line', /** @type {Array<[any, string]>} */ ([[0, t('road.line.line.all')]]).concat(lines.map((x) => [x.id, x.name]))) : null,
          of('track', ['main', 'other', 'side']), of('traffic', ['freight', 'passenger', 'parking']), of('work', ['new', 'old']), pick('spike', [[false, t('rail.cant.spike.no')], [true, t('rail.cant.spike.yes')]])));
      }
      draw();
      const ready = cantChecks.linesOf(ds.id).then((got) => { lines = got; if (got.length > 1) draw(); }).catch((err) => { D.log('cant', err); });
      async function table(/** @type {any} */ r) {
        const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: `${ds.name}: ${t('rail.cant.title')}` }); if (!name) return;
        try {
          const made = cantChecks.tableOf(r); const meta = await datasets.create({ name, columns: made.columns, rows: made.rows, source: { kind: 'derived', from: ds.id }, description: `${r.edition}, ${cantChecks.forOf(r.choices)}` });
          const msg = t('text.dataset.created', { name: meta.name, rows: fmt(meta.rowCount) }); shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        } catch (err) { D.require('ui/overlays').failed(shell, err); }
      }
      async function send(/** @type {any} */ r) { try { await D.require('ui/share/defect-send').open(ctx, ds, await cantChecks.defectsOf(ds.id, r)); } catch (err) { D.require('ui/overlays').failed(shell, err); } }
      const note = (/** @type {any} */ r) => h('div', { class: 'dm-stack-xs' },
        r.unread.length ? h('ul', { class: 'dm-stack-xs', 'data-cant-unread': r.unread.map((/** @type {any} */ u) => u.key).join(',') }, r.unread.slice(0, 20).map((/** @type {any} */ u) => h('li', { class: 'dm-small', text: t('rail.cant.unread.' + u.key, { name: u.key === 'none' ? t('rail.cant.' + u.name) : u.name, v: fmt(r.choices.v), category: r.choices.category }) }))) : null,
        h('div', { class: 'dm-row-wrap' }, r.rows.length ? ui.button({ label: t('road.line.table'), icon: 'table', size: 'sm', title: t('road.line.table.hint'), 'data-cant-table': '', onClick: () => table(r) }) : null,
          r.checks.some((/** @type {any} */ c) => c.count) ? ui.button({ label: t('road.delivery.send'), icon: 'message-square', size: 'sm', title: t('road.delivery.send.hint'), 'data-cant-send': '', onClick: () => send(r) }) : null),
        h('p', { class: 'dm-help dm-xs', 'data-rule-basis': 'rail', text: choice.lineOf(choice.stamp(['rail'], { rail: r.set }), t) }), h('p', { class: 'dm-help dm-xs', text: t('rail.cant.judge') }));
      return checkList.create(ctx, ds, { name: 'cant', key: 'rail.cant', icon: 'chart-line', run: async (/** @type {string} */ id) => { await ready; return cantChecks.run(id, Object.assign({}, s)); }, detail: cantChecks.detail,
        summary: (/** @type {any} */ r) => t('rail.cant.summary', { edition: r.edition, for: cantChecks.forOf(r.choices), n: fmt(r.rows.length), s: fmt(r.seconds, 1) }), restored: (/** @type {any} */ r) => { Object.assign(s, r.choices); draw(); }, options: () => box, note });
    }
    return { create };
  });
})();
