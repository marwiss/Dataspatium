// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The distances of the checks per discipline in Kollisioner (P-1604): the check chosen with how deep a hard clash is and how much room
 * there is to be, and where the distance is from when it is the person's own. They are kept with the model (data/clash-store), so that
 * the next check and the next person have them. The app's own are the study's and no rule's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/clash-distances', ['ui/base', 'ui/basic', 'analysis/clash-matrix', 'data/clash-store'], (base, basic, matrix, store) => {
    const { h, t, i18n } = base;
    const mm = (v) => i18n.formatNumber(v);
    /** A check with its distances, in words. @param {{id: string, hard: number, clearance: number|null}} k */
    const nameOf = (k) => `${t('clash.check.' + k.id)} (${t(k.clearance ? 'clash.dist.both' : 'clash.dist.hard.only', { hard: mm(k.hard), free: mm(k.clearance || 0) })})`;

    /**
     * @param {any} ctx shell context @param {any} ds the model @param {{distance: string, distancesOpen: boolean}} c the tool's state: the check chosen, and whether the section is open
     * @param {() => void} refresh draws the fields again @returns {Promise<HTMLElement>}
     */
    async function create(ctx, ds, c, refresh) {
      const { ui, shell } = ctx; const own = await store.distances(ds.id); const checks = matrix.checksWith(own);
      const k = checks.find((x) => x.id === c.distance) || checks[0]; const said = own[k.id]; const plain = /** @type {any} */ (matrix.CHECKS.find((x) => x.id === k.id));
      const keep = (/** @type {any} */ now) => {
        const all = Object.assign({}, own); const same = now && now.hard === plain.hard && now.clearance === plain.clearance && !now.source;
        if (now && !same) all[k.id] = now; else delete all[k.id];
        store.setDistances(ds.id, all).then(refresh, (err) => D.require('ui/overlays').failed(shell, err));
      };
      const now = () => ({ hard: k.hard, clearance: k.clearance, source: (said && said.source) || '' });
      const field = (/** @type {'hard'|'clearance'} */ what) => {
        const el = /** @type {any} */ (h('dm-input', { type: 'number', min: '0', step: '1', label: t('clash.dist.' + what), title: t('clash.dist.' + what + '.tip'), 'data-clash-distance': what }));
        el.value = k[what] === null ? '' : String(k[what]);
        el.addEventListener('change', () => { const v = String(el.value).trim(); keep(Object.assign(now(), { [what]: what === 'clearance' ? (Number(v) > 0 ? Number(v) : null) : v === '' ? plain.hard : Math.max(0, Number(v) || 0) })); });
        return el;
      };
      const source = /** @type {any} */ (h('dm-input', { label: t('clash.dist.source'), title: t('clash.dist.source.tip'), 'data-clash-distance': 'source' })); source.value = (said && said.source) || '';
      source.addEventListener('change', () => keep(Object.assign(now(), { source: String(source.value).trim().slice(0, 200) })));
      const changed = checks.filter((x) => own[x.id]);
      const el = h('dm-collapsible', { heading: t('clash.dist'), count: changed.length ? String(changed.length) : null, closed: c.distancesOpen ? null : '', 'data-clash-distances': '' }, h('div', { class: 'dm-stack-sm' },
        basic.select(t('clash.col.prov'), checks.map((x) => ({ value: x.id, label: nameOf(x) })), k.id, (/** @type {string} */ v) => { c.distance = v; refresh(); }, { 'data-clash-distance-check': '' }),
        h('div', { class: 'dm-row-end' }, field('hard'), field('clearance'), source,
          said ? ui.button({ label: t('clash.dist.reset'), icon: 'undo-2', variant: 'ghost', title: t('clash.dist.reset.tip', { check: nameOf(plain) }), 'data-clash-distance-reset': '', onClick: () => keep(null) }) : null),
        changed.length ? h('ul', { class: 'dm-stack-xs dm-small', 'data-clash-distances-own': String(changed.length) }, changed.map((x) => h('li', { text: nameOf(x) + '. ' + (own[x.id].source ? t('clash.dist.from', { source: own[x.id].source }) : t('clash.dist.from.none')) }))) : null,
        h('p', { class: 'dm-help dm-small', text: t('clash.dist.help') })));
      el.addEventListener('dm-toggle', () => { c.distancesOpen = !!(/** @type {any} */ (el).open); });
      return el;
    }
    return { create, nameOf };
  });
})();
