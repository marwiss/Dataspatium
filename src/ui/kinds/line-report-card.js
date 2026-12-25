// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Linjerapport in Kontrollera (P-1937), shown when the model has lines (IfcAlignment): the joints between the elements in
 * plan, profile and cant, and the drawn curve against them (data/line-report) as a list of checks, each line in figures with the
 * limits used, and the elements and the joints as tables on their buttons. Only looks: nothing is changed in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/line-report-card', ['ui/base', 'ui/collapsible', 'ui/kinds/check-list', 'data/line-report', 'data/alignment', 'data/datasets'], (base, _collapsible, checkList, report, alignment, datasets) => {
    const { h, t, i18n } = base;
    const fmt = (/** @type {any} */ n, d = 0) => i18n.formatNumber(Number(n) || 0, { maximumFractionDigits: d });
    const station = (/** @type {number} */ v) => alignment.stationText(v, (/** @type {number} */ x) => i18n.formatNumber(x, { maximumFractionDigits: 3, useGrouping: false }));
    const label = (/** @type {string} */ type) => (i18n.has('align.type.' + type) ? t('align.type.' + type) : type || t('align.type.other'));
    const mm = (/** @type {number} */ v) => fmt(Math.abs(v) * 1000, 1); const gon = (/** @type {number} */ v) => fmt(Math.abs(v) / report.GON, 3);
    /** What a check found, in words, with its station. @param {any} c @param {any} x @returns {string} */
    function detail(c, x) {
      const part = x.part ? t('road.report.part.' + x.part) : '';
      const said = c.id === 'L02' ? t('road.report.found.turn', { v: gon(x.turn) }) : c.id === 'L04' ? t('road.report.found.grade', { v: fmt(Math.abs(x.grade) * 100, 3) })
        : c.id === 'L05' ? t(x.end ? 'road.report.found.' + x.end : x.size > 0 ? 'road.report.found.hole' : 'road.report.found.over', { d: fmt(Math.abs(x.size), 3) })
          : c.id !== 'L07' ? t('road.report.found.size', { v: mm(x.size) }) : x.count !== undefined ? t('road.report.found.count', { n: fmt(x.count), of: fmt(x.of) })
            : x.aside !== undefined ? t('road.report.found.aside', { v: fmt(Math.abs(x.aside) * 180 / Math.PI) }) : x.part === 'cant' ? t('road.report.found.size', { v: mm(x.size) }) : x.longer !== undefined ? t('road.report.found.longer', { v: mm(x.longer) }) : t('road.report.found.off', { v: mm(x.size), a: gon(x.turn) });
      return [t('road.report.at', { station: station(x.station) }), part, said].filter(Boolean).join(' · ');
    }

    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>}|null} null without lines in the model */
    function create(ctx, ds) {
      if (!report.offered(ds)) return null;
      const { ui, store, shell } = ctx; const s = /** @type {Record<string, number>} */ ({ gap: report.LIMITS.gap, angle: report.LIMITS.angle });
      const field = (/** @type {'gap'|'angle'} */ key, /** @type {number} */ k, /** @type {string} */ step) => {
        const el = /** @type {any} */ (h('dm-input', { type: 'number', min: step, step, label: t('road.report.limit.' + key), help: t('road.report.limit.help'), ['data-line-report-' + key]: '' }));
        const show = () => { el.value = String(Number((s[key] * k).toFixed(6))); }; show();
        el.addEventListener('change', () => { const v = Number(el.value); if (el.value !== '' && v > 0) s[key] = v / k; show(); });
        return { el, show };
      };
      const fields = [field('gap', 1000, '0.1'), field('angle', 1, '0.001')];
      const limits = (/** @type {any} */ r) => ({ gap: fmt(r.limits.gap * 1000, 3), angle: fmt(r.limits.angle, 4) });
      async function table(/** @type {any} */ made, /** @type {string} */ what, /** @type {any} */ r) {
        const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: `${ds.name}: ${t(what)}` }); if (!name) return;
        try {
          const meta = await datasets.create({ name, columns: made.columns, rows: made.rows, source: { kind: 'derived', from: ds.id }, description: t('road.report.table.about', limits(r)) });
          const msg = t('text.dataset.created', { name: meta.name, rows: fmt(meta.rowCount) }); shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        } catch (err) { D.require('ui/overlays').failed(shell, err); }
      }
      const help = (/** @type {string} */ text, at = {}) => h('p', { class: 'dm-help dm-xs', ...at, text });
      /** Under the list: each line in figures, what was not tried, the limits and the tables. @param {any} r */
      function note(r) {
        const joints = r.lines.reduce((/** @type {number} */ n, /** @type {any} */ x) => n + x.joints.length, 0);
        return h('div', { class: 'dm-stack-xs' },
          h('ul', { class: 'dm-stack-xs' }, r.lines.slice(0, 20).map((/** @type {any} */ x) => h('li', { class: 'dm-small', 'data-line-report-of': String(x.id) }, h('strong', { text: x.name }), ' ',
            t('road.report.figures', { from: station(x.from), to: station(x.to), length: fmt(x.length, 2), n: x.elements.length, gap: mm(x.gap), turn: gon(x.turn) }), x.shared ? ' ' + t('road.report.shared', { name: x.shared }) : ''))),
          r.lines.length > 20 ? help(t('kontrollera.classes.more', { n: fmt(r.lines.length - 20) })) : null,
          r.unread.length ? h('div', { class: 'dm-stack-xs', 'data-line-report-unread': r.unread.map((/** @type {any} */ u) => u.key).join(',') }, r.unread.slice(0, 20).map((/** @type {any} */ u) => h('p', { class: 'dm-small', text: t('road.report.unread.' + u.key, { name: u.name }) }))) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('road.report.elements'), icon: 'table', size: 'sm', title: t('road.report.elements.hint'), 'data-line-report-elements': '', onClick: () => table(report.elementsOf(r, station, label), 'road.report.elements.name', r) }),
            joints ? ui.button({ label: t('road.report.joints'), icon: 'table', size: 'sm', title: t('road.report.joints.hint'), 'data-line-report-joints': '', onClick: () => table(report.jointsOf(r, station), 'road.report.joints.name', r) }) : null),
          help(t('road.report.judge', limits(r))));
      }
      return checkList.create(ctx, ds, { name: 'line-report', key: 'road.report', icon: 'chart-line', run: (/** @type {string} */ id) => report.run(id, s), detail,
        summary: (/** @type {any} */ r) => t('road.report.summary', { n: r.lines.length, ...limits(r), s: fmt(r.seconds, 1) }),
        restored: (/** @type {any} */ r) => { Object.assign(s, r.limits); fields.forEach((f) => f.show()); }, options: () => h('div', { class: 'dm-row-wrap' }, fields.map((f) => f.el)), note });
    }
    return { create, detail };
  });
})();
