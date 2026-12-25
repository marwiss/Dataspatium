// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Terräng in Kontrollera (Väg 20), shown when the model has ground (IfcGeographicElement, or an IfcSite with a shape): the faults of its triangles
 * (analysis/tin-checks) as a list of checks (ui/kinds/check-list), each terrain's area, heights and slope, what was not tried, and the
 * terrains and the findings as tables on their buttons. Only looks: nothing is changed in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/terrain-card', ['ui/base', 'ui/collapsible', 'ui/kinds/check-list', 'analysis/tin-checks', 'data/datasets'], (base, _collapsible, checkList, tin, datasets) => {
    const { h, t, i18n } = base;
    const fmt = (n, d = 0) => i18n.formatNumber(Number(n) || 0, { maximumFractionDigits: d });
    /** What a check found, in words, with its place in the model. @param {any} c @param {any} x @returns {string} */
    const detail = (c, x) => [c.id === 'T01' ? t(x.off > 0 ? 'tincheck.found.up' : 'tincheck.found.down', { d: fmt(Math.abs(x.off), 2) })
      : c.id === 'T02' ? t('tincheck.found.hole', { area: fmt(x.area, 1), w: fmt(x.wide, 1), d: fmt(x.deep, 1) })
        : c.id === 'T05' ? t('tincheck.found.high', { d: fmt(x.high, 2) }) : c.id === 'T06' ? '' : t('tincheck.found.area', { area: fmt(x.area, 2) }),
    t('tincheck.at', { x: fmt(x.at[0], 1), y: fmt(x.at[1], 1), z: fmt(x.at[2], 1) })].filter(Boolean).join(' · ');

    /** The places of a check's findings, for the marks in the view. @param {any} c */
    const spots = (c) => c.examples.map((x) => ({ at: x.at, ids: [x.id], severity: c.severity, name: `${t('tincheck.' + c.id)}: ${detail(c, x)} (${c.id})`, size: Math.max(x.wide || 0, x.deep || 0) }));

    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>}|null} null without ground in the model */
    function create(ctx, ds) {
      if (!tin.offered(ds)) return null;
      const { ui, store, shell } = ctx; const s = { spike: tin.SPIKE };
      const spike = /** @type {any} */ (h('dm-input', { type: 'number', min: '0.01', max: '100', step: '0.1', label: t('tincheck.spike'), help: t('tincheck.spike.help'), 'data-terrain-spike': '' }));
      spike.value = String(s.spike);
      spike.addEventListener('change', () => { const v = Number(spike.value); if (spike.value !== '' && v >= 0.01) s.spike = Math.min(100, v); spike.value = String(s.spike); });
      async function table(made, what, r) {
        const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: `${ds.name}: ${t(what)}` });
        if (!name) return;
        try {
          const meta = await datasets.create({ name, columns: made.columns, rows: made.rows, source: { kind: 'derived', from: ds.id }, description: t('tincheck.table.about', { limit: fmt(r.limit, 2) }) });
          const msg = t('text.dataset.created', { name: meta.name, rows: fmt(meta.rowCount) });
          shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        } catch (err) { D.require('ui/overlays').failed(shell, err); }
      }
      const word = (id) => `${t('tincheck.' + id)} (${id})`;
      const help = (text, at = {}) => h('p', { class: 'dm-help dm-xs', ...at, text });
      /** What stands under the list: each terrain in figures, what was not tried, and what the check cannot tell. */
      function note(r) {
        const finds = Object.values(r.found).reduce((n, list) => n + list.length, 0); const cut = r.checks.filter((c) => c.count > r.found[c.id].length);
        return h('div', { class: 'dm-stack-xs' },
          h('ul', { class: 'dm-stack-xs' }, r.terrains.slice(0, 20).map((x) => h('li', { class: 'dm-small', 'data-terrain-of': String(x.id) }, h('strong', { text: x.namn || '#' + x.id }), ' ',
            t('tincheck.figures', { triangles: fmt(x.triangles), area: fmt(x.area, 1), skin: fmt(x.skin, 1), low: fmt(x.low, 2), high: fmt(x.high, 2), slope: fmt(x.slope * 100, 1), steepest: fmt(x.steepest * 100, 1) }),
            x.parts > 1 ? ' ' + t('tincheck.parts', { n: fmt(x.parts) }) : '', x.declared ? ' ' + t('tincheck.declared', { n: x.declared }) : '', x.uneven ? ' ' + t('tincheck.uneven', { n: x.uneven, limit: fmt(r.limit, 2) }) : ''))),
          r.terrains.length > 20 ? help(t('kontrollera.classes.more', { n: fmt(r.terrains.length - 20) })) : null,
          r.unread.length ? h('div', { class: 'dm-stack-xs', 'data-terrain-unread': r.unread.map((u) => u.key).join(',') }, r.unread.slice(0, 20).map((u) => h('p', { class: 'dm-small', text: t('tincheck.unread.' + u.key, { name: u.name, n: u.n, list: u.checks.map(word).join(' · ') }) })), r.unread.length > 20 ? help(t('kontrollera.classes.more', { n: fmt(r.unread.length - 20) })) : null) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('tincheck.table'), icon: 'table', size: 'sm', title: t('tincheck.table.hint'), 'data-terrain-table': '', onClick: () => table(tin.tableOf(r), 'tincheck.title', r) }),
            finds ? ui.button({ label: t('tincheck.finds'), icon: 'table', size: 'sm', title: t('tincheck.finds.hint'), 'data-terrain-finds': '', onClick: () => table(tin.findingsOf(r), 'tincheck.finds.name', r) }) : null),
          cut.length ? help(t('tincheck.cut', { list: cut.map((c) => `${word(c.id)}: ${fmt(r.found[c.id].length)}/${fmt(c.count)}`).join(' · ') })) : null,
          help(t('tincheck.judge')));
      }
      return checkList.create(ctx, ds, { name: 'terrain', key: 'tincheck', icon: 'chart-area', run: (id) => tin.run(id, s), detail, spots,
        summary: (r) => t('tincheck.summary', { n: r.terrains.length, triangles: fmt(r.terrains.reduce((n, x) => n + x.triangles, 0)), limit: fmt(r.limit, 2), s: fmt(r.seconds, 1) }),
        restored: (r) => { s.spike = r.limit || s.spike; spike.value = String(s.spike); }, options: () => h('div', { class: 'dm-row-wrap' }, spike), note });
    }
    return { create, detail, spots };
  });
})();
