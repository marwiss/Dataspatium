// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Installationernas nät in Kontrollera (P-299): the ports, the flow and the systems of a model's installations tried
 * (analysis/network-checks), as a list of checks (ui/kinds/check-list). Open ports on terminals and equipment are said, not judged, and so
 * is what could not be tried. The least fall of a waste pipe is the person's own figure, used only with its source (P-1601). Under the list what can be mended is looked for (ui/kinds/network-mends, P-1608), and last, folded, stands what could not be tried.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/network-card', ['ui/base', 'ui/collapsible', 'ui/kinds/check-list', 'analysis/network-checks', 'ui/kinds/network-mends'], (base, _collapsible, checkList, network, mends) => {
    const { h, t, i18n } = base;
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);
    /**
     * @param {any} ctx shell context @param {any} ds the chosen model dataset
     * @returns {{el: HTMLElement, state: any, run: () => Promise<void>}}
     */
    function create(ctx, ds) {
      const own = { fall: 0, source: '' }; let open = false; let folded = true; let mend = /** @type {any} */ (null); let of = null;
      /** The mends of the latest answer: kept while the card is drawn again. */
      const mending = (r) => { if (of !== r) { of = r; mend = r.parts ? mends.create(ctx, ds) : null; } return mend; };
      const least = () => (own.fall > 0 && own.source ? { fall: own.fall / 1000, source: own.source } : null);
      const input = (key, attrs, value, set) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('netcheck.' + key), help: t(`netcheck.${key}.help`), ['data-network-' + key]: '' }, attrs)));
        el.value = value(); el.addEventListener('change', () => { set(el.value); el.value = value(); });
        return el;
      };
      /** What could not be tried, with why: many lines, so they are folded with their number. */
      const untried = (r) => {
        const lines = r.unread || []; if (!lines.length) return null;
        const box = /** @type {any} */ (h('dm-collapsible', { heading: t('netcheck.unread'), count: fmt(lines.length), closed: folded ? '' : null, 'data-network-untried': String(lines.length) },
          h('div', { class: 'dm-stack-xs' }, lines.map((u) => h('p', { class: 'dm-help dm-small', 'data-network-unread': u.why, text: t('netcheck.unread.' + u.why, { n: u.n || 0, list: list(u) }) })))));
        box.addEventListener('dm-toggle', (e) => { if (e.target === box) folded = !box.open; });
        return box;
      };
      /** The checks without a finding that could only be tried in part: said in the open, since they have not passed (G493). */
      const partly = (r) => {
        const part = new Set((r.unread || []).filter((u) => u.part && u.n).flatMap((u) => u.checks)); const ids = r.checks.filter((c) => c.status === 'unread' && part.has(c.id)).map((c) => c.id);
        return ids.length ? h('p', { class: 'dm-warn dm-small', 'data-network-partly': ids.join(','), text: t('netcheck.partly', { list: list({ checks: ids }) }) }) : null;
      };
      const list = (u) => u.checks.map((id) => `${t('netcheck.' + id)} (${id})`).join(' · ');
      return checkList.create(ctx, ds, {
        name: 'network', key: 'netcheck', icon: 'network', run: (id) => network.run(id, { least: least() }), detail: network.detailOf,
        summary: (r) => (!r.parts ? t('netcheck.none') : !r.ports ? t('netcheck.noports', { n: fmt(r.parts) }) : t('netcheck.summary', { n: fmt(r.parts), ports: fmt(r.ports), connections: fmt(r.connections) })),
        options: () => {
          const box = /** @type {any} */ (h('dm-collapsible', { heading: t('common.more'), closed: open ? null : '', 'data-network-options': '' }, h('div', { class: 'dm-stack-sm' },
            input('least', { type: 'number', min: '0', max: '1000', step: '1' }, () => (own.fall ? String(own.fall) : ''), (v) => { own.fall = Math.min(1000, Math.max(0, Number(v) || 0)); }),
            input('source', {}, () => own.source, (v) => { own.source = String(v).trim().slice(0, 200); }))));
          box.addEventListener('dm-toggle', () => { open = box.open; });
          return box;
        },
        restored: (r) => { if (r.least) { own.fall = Math.round(r.least.fall * 1e6) / 1e3; own.source = r.least.source; } },
        note: (r) => h('div', { class: 'dm-stack-xs' }, partly(r), r.openAtEnds ? h('p', { class: 'dm-help dm-xs', 'data-network-ends': String(r.openAtEnds), text: t('netcheck.ends', { n: fmt(r.openAtEnds) }) }) : null,
          mending(r), untried(r)),
      });
    }
    return { create };
  });
})();
