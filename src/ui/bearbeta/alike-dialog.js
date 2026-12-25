// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Uppdatera lika (P-2446): before the other assemblies of a type are made like the one chosen, each of them with what it has unlike
 * (data/alike-parts): what comes, moves and changes, and what only it has and would lose. One is left alone by its tick, or let go of
 * the type for good. A copy with nothing unlike has no tick, and when none has any there is nothing to update. The one chosen is the pattern, for IFC says of none that it is the original.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/alike-dialog', ['ui/base', 'ui/basic', 'ui/overlays'], (base, basic, overlays) => {
    const { h, t, i18n } = base;
    /** The kinds of difference, what is lost first since it is what one regrets. */
    const KINDS = ['lost', 'added', 'moved', 'changed'];
    const called = (/** @type {any} */ x) => (x.name ? `${x.name} (${x.cls}${x.why ? ', ' + t('model.whole.alike.material') : ''})` : x.cls + (x.why ? ` (${t('model.whole.alike.material')})` : ''));
    /** A copy's differences in a line. @param {any} row */
    function summary(row) {
      if (!row.found) return t('model.whole.alike.unread');
      if (row.alike) return t('model.whole.alike.same');
      return KINDS.filter((k) => row[k].length).map((k) => t(`model.whole.alike.${k}`, { n: i18n.formatNumber(row[k].length) })).join(', ');
    }
    /**
     * @param {{name: string, type: string, rows: any[]}} o rows: data/alike-parts compare's
     * @returns {Promise<{update: number[]}|{release: number}|null>}
     */
    async function ask(o) {
      const ticks = new Map(); const refused = h('p', { class: 'dm-error dm-small', role: 'alert' });
      const body = (/** @type {(v?: any) => void} */ done) => h('div', { class: 'dm-stack-sm', 'data-alike': '' }, h('p', { text: t('model.whole.alike.lead', { name: o.name, type: o.type }) }),
        ...o.rows.map((row) => {
          const label = [row.name || '#' + row.id, row.storey].filter(Boolean).join(' · '); const tick = row.alike ? h('span', { text: label }) : /** @type {any} */ (h('dm-switch', { label, 'data-alike-row': String(row.id), title: t('model.whole.alike.tick') })); if (!row.alike) { tick.checked = true; ticks.set(row.id, tick); }
          const lists = KINDS.filter((k) => row[k].length && row.found);
          return h('div', { class: 'dm-stack-xs', 'data-alike-copy': String(row.id) }, h('div', { class: 'dm-row-wrap' }, tick, basic.button({ label: t('model.whole.alike.release'), icon: 'link', size: 'sm', variant: 'ghost', title: t('model.whole.release.tip'), 'data-alike-release': String(row.id), onClick: () => done({ release: row.id }) })),
            h('p', { class: row.lost.length && row.found ? 'dm-small' : 'dm-small dm-muted', 'data-alike-said': '', text: summary(row) }),
            lists.length ? h('details', { class: 'dm-more' }, h('summary', { text: t('model.whole.alike.parts') }), ...lists.map((k) => h('p', { 'data-alike-list': k, text: t(`model.whole.alike.${k}.list`, { names: row[k].slice(0, 30).map(called).join(', ') + (row[k].length > 30 ? ' …' : '') }) }))) : null);
        }), refused);
      const chosen = () => o.rows.filter((r) => ticks.has(r.id) && ticks.get(r.id).checked).map((r) => r.id);
      const got = await overlays.dialog.open({ title: t('model.whole.alike', { n: i18n.formatNumber(o.rows.length) }), size: 'lg', body,
        actions: o.rows.every((r) => r.alike) ? [{ label: t('common.close'), value: null, variant: 'primary', primary: true }] : [{ label: t('common.cancel'), value: null }, { label: t('model.whole.alike.ok'), variant: 'primary', value: 'update', primary: true, attrs: { 'data-alike-ok': '' }, check: () => { const ok = chosen().length > 0; refused.textContent = ok ? '' : t('model.whole.alike.none'); return ok; } }] });
      return got === 'update' ? { update: chosen() } : got && got.release !== undefined ? got : null;
    }
    return { ask, summary, KINDS };
  });
})();
