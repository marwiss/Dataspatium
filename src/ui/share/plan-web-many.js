// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * All of a municipality's detailed plans as one website, from Dela → Publicera (P-1485; docgen/plan-web-many puts them together): which of
 * the workspace's Swedish detailed plans, one version of each; the review before sharing for all of them, each on a copy; the dialog of
 * every plan's website (ui/share/plan-web) without a stage; and the folder as a ZIP. A plan whose own website has an address is linked to it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/plan-web-many', ['ui/base', 'data/plan', 'data/plan-stages', 'data/share-scan', 'ui/share/review', 'platform/storage/idb', 'docgen/plan-web', 'docgen/plan-web-detail', 'docgen/plan-web-many', 'docgen/web-package', 'ui/share/plan-web'], (base, plan, stages, shareScan, review, idb, planWeb, detail, many, webPackage, dialog) => {
    const { h, t, i18n } = base; const str = (v) => (v === null || v === undefined ? '' : String(v));
    /** Whether a dataset is a Swedish detailed plan. @param {any} d */
    const fits = (d) => !!d && d.kind === 'plan' && !d.trashed && !!d.plan && d.plan.slag === 'detaljplan' && (!d.plan.land || d.plan.land === 'SE');
    /** The plans to choose among, by name, with the version of each that is chosen from the start: the one that has come furthest, the latest of them. @param {any[]} list */
    function candidates(list) {
      const out = list.filter(fits).map((ds) => { const stage = stages.stageOf(ds.plan); return { ds, stage, day: stages.dayOf(ds.plan, stage), on: false, group: -1 }; }); const groups = []; const rank = (x) => stages.STAGES.indexOf(x.stage);
      for (const x of out) { let g = groups.find((own) => own.some((y) => stages.samePlan(x.ds.plan, y.ds.plan))); if (!g) { g = []; groups.push(g); } g.push(x); x.group = groups.indexOf(g); }
      for (const g of groups) { const best = g.filter((x) => x.stage !== stages.ENDED).sort((a, b) => rank(b) - rank(a) || b.day.localeCompare(a.day))[0]; if (best) best.on = true; }
      return out.sort((a, b) => a.ds.name.localeCompare(b.ds.name, 'sv', { numeric: true }));
    }
    /** The municipality most of the plans are in. @param {any[]} list datasets */
    function kommunOf(list) { const by = new Map(); for (const d of list) { const k = str(d.plan.kommun).trim(); if (k) by.set(k, (by.get(k) || 0) + 1); } return (Array.from(by).sort((a, b) => b[1] - a[1])[0] || [''])[0]; }

    /** Which plans. @param {any} ctx @param {any[]} list from `candidates` @returns {Promise<any[]|null>} */
    async function pick(ctx, list) {
      const { ui } = ctx; const told = h('p', { class: 'dm-help dm-small', role: 'status', 'data-planmany-told': '' }); const tell = () => { told.textContent = t('planweb.many.chosen', { n: list.filter((x) => x.on).length, all: list.length }); };
      const row = (x) => { const box = /** @type {any} */ (h('input', { type: 'checkbox', 'data-planmany': x.ds.id })); box.checked = x.on; box.addEventListener('change', () => { x.on = box.checked; tell(); }); const words = [x.stage ? t(x.stage === stages.ENDED ? 'planweb.page.many.ended' : 'planweb.page.stage.' + x.stage) : t('planweb.page.many.nostage'), x.day].filter(Boolean).join(' '); return h('label', { class: 'dm-check' }, box, h('span', { text: `${x.ds.name} (${words})` })); };
      const check = () => {
        const on = list.filter((x) => x.on); const twice = on.find((x, i) => on.findIndex((y) => y.group === x.group) !== i); if (on.length && !twice) return true;
        ui.toast.show(twice ? t('planweb.many.fault.twice', { name: twice.ds.name }) : t('planweb.many.fault.none'), { kind: 'warn' }); return false;
      };
      tell();
      const body = h('div', { class: 'dm-stack', 'data-planmany-dialog': '' }, h('p', { class: 'dm-help dm-small', text: t('planweb.many.help') }), h('div', { class: 'dm-check-list', role: 'group', 'aria-label': t('planweb.many.which') }, list.map(row)), told);
      const ok = await ui.dialog.open({ title: t('planweb.many.title'), size: 'lg', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('planweb.papers.next'), variant: 'primary', value: true, primary: true, check }] });
      return ok === true ? list.filter((x) => x.on) : null;
    }

    /** The website of them all, from the choice to the file. @param {any} ctx @returns {Promise<any|null>} */
    async function create(ctx) {
      const { services, shell, ui } = ctx; const list = candidates(ctx.store.get().datasets); const kommun = kommunOf(list.map((x) => x.ds)); const key = 'plan-web.alla.' + webPackage.slug(kommun, 'kommun'); const kept = (await idb.getSetting(key, null)) || {};
      const last = (kept.settings || {}).left || []; for (const x of list) if (last.includes(x.ds.id)) x.on = false;
      const went = await review.after(() => pick(ctx, list), (those, back) => review.review(ctx, those.map((/** @type {any} */ x) => x.ds.id), { to: { kind: 'site' }, open: true, back })); if (!went) return null; const { answer: chosen, reviewed } = went;
      shell.log(t('planweb.reading')); const models = []; let masked = 0;
      for (const { ds } of chosen) {
        const tr = reviewed.transform[ds.id] || {}; const own = /** @type {any} */ ((await idb.getSetting(dialog.keyOf(ds), null)) || {}); if (tr.side && tr.side._sections === 'mask') masked++;
        const copy = await services.datasets.importBytes(await services.datasets.borrow(ds.id, () => shareScan.copy(ds.id, tr)), { name: await shareScan.nameOf(ds, tr) }, { quiet: true });
        try { models.push({ model: await detail.gather(copy.id), site: planWeb.versionAddress(own.address) }); } finally { await services.datasets.remove(copy.id, { quiet: true }); }
      }
      const model = many.join(models, { kommun }); const texts = planWeb.textsOf(model); const found = await shareScan.personalTexts(Object.fromEntries(texts.map((x, i) => [String(i), x])));
      // The stage is that of no single plan: the page is the plans as they are this day.
      const settings = Object.assign(dialog.start(kept, model.info), { stage: 'sammanstallning', day: i18n.formatDate(new Date()), from: '', till: '', comments: '', wordFiles: false });
      const answer = await dialog.ask(ctx, { id: 'detaljplaner', name: model.title }, { settings, many: true, address: kept.address || '', report: planWeb.report(model), found: found.length, guess: found.guess, masked: masked === chosen.length && !found.length }); if (!answer) return null;
      if (answer.mask && found.length) { const instead = new Map(); for (const k of found) instead.set(texts[Number(k)], await shareScan.maskText(texts[Number(k)])); planWeb.change(model, instead); }
      shell.log(t('planweb.building')); const made = await planWeb.build(model, answer.settings, { before: dialog.before(kept, answer.address), address: answer.address });
      const file = services.files.safeName(made.name, 'zip'); services.files.download(made.blob, file);
      await idb.setSetting(key, dialog.remember(kept, made, Object.assign({}, answer.settings, { left: list.filter((x) => !x.on).map((x) => x.ds.id) }), answer.address));
      const done = t('planweb.done', { name: file }) + (made.unplaced ? ' ' + t('planweb.unplaced', { n: i18n.formatNumber(made.unplaced) }) : ''); shell.log(done, 'ok'); ui.toast.show(done, { kind: 'ok' });
      return made;
    }
    return { fits, candidates, pick, create };
  });
})();
