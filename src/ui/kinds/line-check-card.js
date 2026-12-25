// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Linjer mot VGU in Kontrollera (P-1941): the reference speed and what the road is like, then the lines' radii, transition
 * curves, vertical curves and gradients against the figures in effect (analysis/line-checks). What only the client can approve is said so.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/line-check-card', ['ui/base', 'ui/basic', 'ui/fields', 'ui/kinds/check-list', 'analysis/line-checks', 'data/road-rules', 'data/ruleset-choice', 'data/datasets'], (base, basic, _fields, checkList, lineChecks, roadRules, choice, datasets) => {
    const { h, t, i18n, replace } = base; const fmt = (/** @type {any} */ n, d = 0) => i18n.formatNumber(Number(n) || 0, { maximumFractionDigits: d });

    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>}|null} null for a model without a road's lines, or where no figures hold */
    function create(ctx, ds) {
      if (!lineChecks.offered(ds)) return null; const { ui, store, shell } = ctx;
      const s = /** @type {any} */ ({ vr: 0, line: 0, work: 'new', tilted: true, long: true, lit: false, bus: false }); let facts = /** @type {{speeds: number[], lines: any[]}} */ ({ speeds: [], lines: [] }); let chosen = false;
      const box = h('div', { class: 'dm-stack-sm' });
      const pick = (/** @type {string} */ key, /** @type {Array<[any, string]>} */ list) => basic.select(t('road.line.' + key), list.map(([value, label]) => ({ value: String(value), label })), String(typeof s[key] === 'boolean' ? (s[key] ? 'yes' : 'no') : s[key]), (/** @type {string} */ v) => { s[key] = typeof s[key] === 'boolean' ? v === 'yes' : typeof s[key] === 'number' ? Number(v) : v; if (key === 'vr') chosen = true; draw(); }, { inline: '', title: t(`road.line.${key}.tip`), 'data-line-check-choice': key });
      const two = (/** @type {string} */ key) => pick(key, [['yes', t(`road.line.${key}.yes`)], ['no', t(`road.line.${key}.no`)]]);
      function draw() {
        replace(box, h('div', { class: 'dm-row-wrap' }, pick('vr', /** @type {Array<[any, string]>} */ ([[0, t('road.line.vr.none')]]).concat(roadRules.SPEEDS.map((v) => [v, t('road.line.vr.of', { v })]))),
          facts.lines.length > 1 ? pick('line', /** @type {Array<[any, string]>} */ ([[0, t('road.line.line.all')]]).concat(facts.lines.map((x) => [x.id, x.name]))) : null,
          pick('work', [['new', t('road.line.work.new')], ['rebuilt', t('road.line.work.rebuilt')]]), two('tilted'), two('long'), s.long ? two('bus') : null, two('lit')),
        facts.speeds.length ? h('p', { class: 'dm-help dm-xs', 'data-line-check-speeds': facts.speeds.join(','), text: t(facts.speeds.length > 1 ? 'road.line.vr.many' : 'road.line.vr.model', { list: facts.speeds.map((v) => fmt(v, 1)).join(', ') }) }) : null);
      }
      draw();
      // The speed the model's road parts say, when it is one alone and the person has chosen none.
      const ready = lineChecks.known(ds.id).then((got) => { facts = got; if (!chosen && got.speeds.length === 1 && roadRules.SPEEDS.includes(got.speeds[0])) s.vr = got.speeds[0]; draw(); }).catch((err) => { D.log('line-check', err); });
      async function table(/** @type {any} */ r) {
        const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: `${ds.name}: ${t('road.line.title')}` }); if (!name) return;
        try {
          const made = lineChecks.tableOf(r); const meta = await datasets.create({ name, columns: made.columns, rows: made.rows, source: { kind: 'derived', from: ds.id }, description: `${r.edition}, ${t('road.line.vr', { v: r.choices.vr })}` });
          const msg = t('text.dataset.created', { name: meta.name, rows: fmt(meta.rowCount) }); shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        } catch (err) { D.require('ui/overlays').failed(shell, err); }
      }
      async function send(/** @type {any} */ r) { try { await D.require('ui/share/defect-send').open(ctx, ds, await lineChecks.defectsOf(ds.id, r)); } catch (err) { D.require('ui/overlays').failed(shell, err); } }
      const note = (/** @type {any} */ r) => h('div', { class: 'dm-stack-xs' },
        r.unread.length ? h('ul', { class: 'dm-stack-xs', 'data-line-check-unread': r.unread.map((/** @type {any} */ u) => u.key).join(',') }, r.unread.slice(0, 20).map((/** @type {any} */ u) => h('li', { class: 'dm-small', text: t('road.line.unread.' + u.key, { name: u.key === 'none' ? `${u.name} ${t('road.line.' + u.name)}` : u.name, v: r.choices.vr }) }))) : null,
        h('div', { class: 'dm-row-wrap' }, r.rows.length ? ui.button({ label: t('road.line.table'), icon: 'table', size: 'sm', title: t('road.line.table.hint'), 'data-line-check-table': '', onClick: () => table(r) }) : null,
          r.checks.some((/** @type {any} */ c) => c.count) ? ui.button({ label: t('road.delivery.send'), icon: 'message-square', size: 'sm', title: t('road.delivery.send.hint'), 'data-line-check-send': '', onClick: () => send(r) }) : null),
        h('p', { class: 'dm-help dm-xs', 'data-rule-basis': 'road', text: choice.lineOf(choice.stamp(['road'], { road: r.set }), t) }), h('p', { class: 'dm-help dm-xs', text: t('road.line.judge') }));
      const card = checkList.create(ctx, ds, { name: 'line-check', key: 'road.line', icon: 'chart-line', run: async (/** @type {string} */ id) => { await ready; return lineChecks.run(id, Object.assign({}, s, { bus: s.long && s.bus })); }, detail: lineChecks.detail,
        summary: (/** @type {any} */ r) => t('road.line.summary', { edition: r.edition, vr: r.choices.vr, n: fmt(r.rows.length), s: fmt(r.seconds, 1) }), restored: (/** @type {any} */ r) => { Object.assign(s, r.choices); chosen = true; draw(); }, options: () => box, note });
      return card;
    }
    return { create };
  });
})();
