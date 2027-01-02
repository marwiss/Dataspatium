// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Punktmoln mot modellen in Kontrollera (P-239), shown when the workspace has a point cloud or a scanned surface: which one, the limits, and
 * per element whether it stands where the model has it (analysis/cloud-checks), as a list of checks (ui/kinds/check-list), with every
 * element as a table on the button. *Passa in* finds how the scan would lie best on the model, says how far it would move and turn, and
 * moves it only on a yes (P-835).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/cloud-card', ['ui/base', 'ui/collapsible', 'ui/kinds/check-list', 'analysis/cloud-checks', 'data/datasets'], (base, _collapsible, checkList, clouds, datasets) => {
    const { h, t, i18n } = base;
    const fmt = (n, d = 0) => i18n.formatNumber(Number(n) || 0, { maximumFractionDigits: d });
    const KEYS = ['ok', 'warn', 'reach'];
    const mm = (v) => fmt(v * 1000, 1);
    /** What a check found, in words. @param {any} c @param {any} x @returns {string} */
    const detail = (c, x) => (c.id === 'C03' ? t('cloudcheck.found.few', { n: fmt(x.n) }) : t('cloudcheck.found', { p95: mm(x.p95), shift: mm(Math.hypot(x.shift[0], x.shift[1], x.shift[2])), n: fmt(x.n) }));
    /**
     * @param {any} ctx shell context @param {any} ds the chosen model dataset
     * @returns {{el: HTMLElement, state: any, run: () => Promise<void>}|null} null without a point cloud in the workspace
     */
    function create(ctx, ds) {
      const list = clouds.cloudsOf(ctx.store.get().datasets);
      if (!list.length) return null;
      const { ui, store, shell } = ctx;
      // The cloud the person came from is the one chosen (ui/modes/kontrollera renderCloud).
      const from = ctx.store.get().openCheck; const chosen = from && from.datasetId === ds.id && list.find((/** @type {any} */ d) => d.id === from.cloudId);
      const s = Object.assign({ cloudId: (chosen || list[0]).id }, clouds.LIMITS);
      let open = false; let touched = !!chosen; let answer = /** @type {any} */ (null);
      /** What the answer is of, when that is not what is chosen now. */
      const other = checkList.otherChoice({ 'data-cloud-other': '' }, t('cloudcheck.run'), () => (!answer || (answer.cloudId || s.cloudId) === s.cloudId && KEYS.every((k) => answer.limits[k] === s[k]) ? ''
        : [answer.cloud].concat(KEYS.map((k) => `${t('cloudcheck.' + k)}: ${mm(answer.limits[k])}`)).join(' · ')));
      const pick = /** @type {any} */ (h('dm-select', { label: t('cloudcheck.cloud'), 'data-cloud-pick': '' }));
      pick.options = list.map((d) => ({ value: d.id, label: d.name })); pick.value = s.cloudId;
      pick.addEventListener('change', () => { s.cloudId = pick.value; touched = true; other.look(); });
      // The limits in millimetres, each at least the one before.
      const fields = KEYS.map((key) => {
        const el = /** @type {any} */ (h('dm-input', { type: 'number', min: '1', max: '1000', step: '1', label: t('cloudcheck.' + key), help: t(`cloudcheck.${key}.help`), ['data-cloud-' + key]: '' }));
        el.value = String(Math.round(s[key] * 1000));
        el.addEventListener('change', () => {
          const v = Number(el.value); if (el.value !== '' && v > 0) s[key] = Math.min(1000, v) / 1000;
          s.warn = Math.max(s.warn, s.ok); s.reach = Math.max(s.reach, s.warn);
          tell(); touched = true; other.look();
        });
        return el;
      });
      const tell = () => fields.forEach((f, i) => { f.value = String(Math.round(s[KEYS[i]] * 1000)); });
      const table = (r) => checkList.saveTable(ctx, ds, { title: t('cloudcheck.title'), ...clouds.tableOf(r),
        description: t('cloudcheck.table.about', { cloud: r.cloud, ok: mm(r.limits.ok), warn: mm(r.limits.warn), reach: mm(r.limits.reach) }) });
      /** What the fit found, for the person to say yes or no to. @param {any} f analysis/cloud-checks `fit` */
      function said(f) {
        const loose = ['X', 'Y', 'Z', t('cloudcheck.fit.turn')].filter((_x, k) => f.loose[k]);
        return h('div', { class: 'dm-stack-sm', 'data-cloud-fit-said': '' },
          h('p', { text: t('cloudcheck.fit.moves', { d: mm(f.distance), x: mm(f.move[0]), y: mm(f.move[1]), z: mm(f.move[2]), turn: fmt(f.turn, 2) }) }),
          h('p', { text: t('cloudcheck.fit.gain', { a: mm(f.before.middle), b: mm(f.after.middle), ok: mm(f.ok), p: fmt(f.before.within * 100), q: fmt(f.after.within * 100) }) }),
          loose.length ? h('p', { class: 'dm-small', 'data-cloud-fit-loose': '', text: t('cloudcheck.fit.loose', { list: loose.join(', ') }) }) : null,
          f.sure ? null : h('p', { class: 'dm-error dm-small', 'data-cloud-fit-unsure': '', text: t('cloudcheck.fit.unsure') }),
          h('p', { class: 'dm-help dm-small', text: t('cloudcheck.fit.common') }));
      }
      let fitting = false;
      async function fit() {
        if (fitting) return;
        fitting = true;
        try {
          const f = await ui.dialog.waiting({ title: t('cloudcheck.fit.title'), label: t('cloudcheck.fit.busy') }, async (signal) => { const got = await clouds.fit(ds.id, s); if (signal.aborted) throw new Error('stopped'); return got; });
          if (!f) return;
          if (!f.better) { ui.toast.show(t('cloudcheck.fit.already'), { kind: 'info' }); return; }
          const yes = await ui.dialog.open({ title: t('cloudcheck.fit.title'), size: 'sm', body: said(f), actions: [{ label: t('common.cancel'), value: false }, { label: t('cloudcheck.fit.yes'), variant: 'primary', value: true }] });
          if (yes !== true) return;
          const back = await clouds.lay(ds.id, s.cloudId, f.place); const msg = t('cloudcheck.fit.done', { d: mm(f.distance), turn: fmt(f.turn, 2) });
          shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok', action: { label: t('common.undo'), onClick: () => back().then(() => card.run()).catch((err) => D.require('ui/overlays').failed(shell, err)) } });
          await card.run();
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); } finally { fitting = false; }
      }
      const card = checkList.create(ctx, ds, {
        name: 'cloud', key: 'cloudcheck', icon: 'scan-line', run: (id) => clouds.run(id, s), detail,
        summary: (r) => t('cloudcheck.summary', { judged: fmt(r.judged), all: fmt(r.elements.length), near: fmt(r.near), inside: fmt(r.inside), s: fmt(r.seconds, 1) }),
        // An answer from before comes with the cloud and the limits it is of, unless others have been chosen since.
        restored: (r) => { if (touched || !list.some((d) => d.id === r.cloudId)) return; Object.assign(s, r.limits, { cloudId: r.cloudId }); pick.value = s.cloudId; tell(); },
        options: (r) => {
          answer = r; other.look();
          const box = /** @type {any} */ (h('dm-collapsible', { heading: t('common.more'), closed: open ? null : '', 'data-cloud-options': '' }, h('div', { class: 'dm-row-wrap' }, fields)));
          box.addEventListener('dm-toggle', () => { open = box.open; });
          return h('div', { class: 'dm-stack-sm' }, pick, h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('cloudcheck.fit'), icon: 'circle-dot', size: 'sm', variant: 'ghost', title: t('cloudcheck.fit.hint'), 'data-cloud-fit': '', onClick: fit })), box, other.el);
        },
        note: (r) => h('div', { class: 'dm-stack-xs' },
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('text.create.dataset'), icon: 'table', size: 'sm', title: t('cloudcheck.table.hint'), 'data-cloud-table': '', onClick: () => table(r) })),
          r.thinned ? h('p', { class: 'dm-help dm-xs', 'data-cloud-thinned': '', text: t('cloudcheck.thinned', { n: fmt(r.thinned) }) }) : null,
          r.surface ? h('p', { class: 'dm-help dm-xs', 'data-cloud-surface': '', text: t('cloudcheck.surface') }) : null,
          h('p', { class: 'dm-help dm-xs', 'data-cloud-placed': r.placed ? 'system' : r.byHand ? 'hand' : 'own', text: t(r.placed ? 'cloudcheck.placed' : r.byHand ? 'cloudcheck.placed.hand' : 'cloudcheck.placed.own') }),
          h('p', { class: 'dm-help dm-xs', text: t('cloudcheck.judge') })),
      });
      return card;
    }
    return { create, detail };
  });
})();
