// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Leveranskontroll in Kontrollera (P-1936), first in the group of roads and railways: one button tries all that
 * analysis/road-delivery asks of a delivery, with the IDS chosen, and the findings can be sent as issues (ui/share/defect-send).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/road-delivery-card', ['ui/base', 'ui/fields', 'ui/kinds/check-list', 'analysis/road-delivery', 'analysis/ids-presets'], (base, _fields, checkList, delivery, idsPresets) => {
    const { h, t, i18n } = base; const DS = 'ds:';
    const fmt = (/** @type {any} */ n, d = 0) => i18n.formatNumber(Number(n) || 0, { maximumFractionDigits: d });

    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>}|null} null for a model that is no road or railway */
    function create(ctx, ds) {
      if (!delivery.offered(ds)) return null;
      const { ui, store, shell } = ctx; let pick = '';
      const choice = /** @type {any} */ (h('dm-select', { label: t('road.delivery.ids'), help: t('road.delivery.ids.help'), 'data-road-delivery-ids': '' }));
      choice.addEventListener('change', () => { pick = choice.value; });
      async function offer() {
        const own = store.get().datasets.filter((/** @type {any} */ d) => d.kind === 'ids').map((/** @type {any} */ d) => ({ value: DS + d.id, label: d.name }));
        choice.options = [{ value: '', label: t('road.delivery.ids.none') }].concat(own, (await idsPresets.list().catch(() => [])).map((p) => ({ value: p.name, label: p.title })));
        choice.value = pick;
      }
      const offering = offer().catch((err) => { D.log('road-delivery', err); });
      /** The IDS chosen, read when the check runs. */
      async function chosen() {
        if (!pick) return null;
        if (!pick.startsWith(DS)) { const p = await idsPresets.load(pick); return { name: p.name, title: p.title, bytes: p.bytes, pick }; }
        const of = store.get().datasets.find((/** @type {any} */ d) => DS + d.id === pick); const bytes = of ? await D.require('ui/bearbeta/ids-lint-view').originalOf(of.id) : null;
        if (!bytes) throw new Error(t('ids.err.nofile'));
        return { name: (of.source || {}).fileName || of.name, title: of.name, bytes, pick };
      }
      async function send(/** @type {any} */ r) { try { await D.require('ui/share/defect-send').open(ctx, ds, await delivery.defectsOf(ds.id, r)); } catch (err) { D.require('ui/overlays').failed(shell, err); } }
      /** Under the list: what was not tried and why, and the way to the owner. @param {any} r */
      function note(r) {
        return h('div', { class: 'dm-stack-xs' },
          r.unread.length ? h('ul', { class: 'dm-stack-xs', 'data-road-delivery-unread': r.unread.map((/** @type {any} */ u) => u.key).join(',') }, r.unread.slice(0, 20).map((/** @type {any} */ u) => h('li', { class: 'dm-small', text: `${u.checks.join(', ')}: ${t('road.delivery.unread.' + u.key, { name: u.name })}` }))) : null,
          r.unread.length > 20 ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: fmt(r.unread.length - 20) }) }) : null,
          r.checks.some((/** @type {any} */ c) => c.status === 'fail') ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('road.delivery.send'), icon: 'message-square', size: 'sm', title: t('road.delivery.send.hint'), 'data-road-delivery-send': '', onClick: () => send(r) })) : null);
      }
      return checkList.create(ctx, ds, { name: 'road-delivery', key: 'road.delivery', icon: 'list-checks', run: async (/** @type {string} */ id) => delivery.run(id, { ids: await chosen() }), detail: delivery.detail,
        summary: (/** @type {any} */ r) => t('road.delivery.summary', { schema: r.schema || '–', lines: fmt(r.lines), tied: fmt(r.tied), s: fmt(r.seconds, 1) }) + (r.idsName ? ' · ' + r.idsName : ''),
        restored: (/** @type {any} */ r) => { pick = r.idsPick || ''; offering.then(() => { choice.value = pick; }); }, options: () => choice, note });
    }
    return { create };
  });
})();
