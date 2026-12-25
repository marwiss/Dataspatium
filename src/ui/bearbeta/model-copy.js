// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Kopiera till en annan modell (P-433): the marked elements made anew in another model of the workspace. The dialog asks which model and
 * which storey, the steps are made by data/model-copy, what cannot go is said with why, and the other model opens with the steps in
 * Ändringar, where they are looked at and approved as any others. This model is not changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/model-copy', ['ui/base', 'ui/basic', 'ui/overlays', 'data/datasets', 'data/model-copy'], (base, _basic, overlays, datasets, copy) => {
    const { h, t, i18n } = base;
    const n = (/** @type {number} */ v) => i18n.formatNumber(v);

    /** The IFC models of the workspace with their file here, other than the one given, by name. @param {string} currentId */
    async function targets(currentId) {
      const list = (await datasets.list()).filter((r) => r && r.id !== currentId && r.model && r.model.format === 'ifc' && r.model.geometry !== 'server');
      return list.map((r) => ({ id: String(r.id), name: String(r.name || r.id), storeys: (Array.isArray(r.model.storeys) ? r.model.storeys : []).map((s) => String(s.name || '')).filter(Boolean) }))
        .sort((a, b) => a.name.localeCompare(b.name, i18n.locale()));
    }

    /** What the reading said, for the person to go on with or not. @param {any} plan @param {string} name */
    function report(plan, name) {
      return h('div', { class: 'dm-stack-sm', 'data-model-copy-report': String(plan.made) },
        h('p', { text: plan.made ? t('modelcopy.made', { n: plan.made, name, types: n(plan.types) }) : t('modelcopy.none') }),
        plan.placed && plan.placed.why ? h('p', { class: 'dm-help', text: t('modelcopy.placed.origin') }) : null,
        plan.refused.length ? h('div', { class: 'dm-stack-sm' }, h('h4', { text: t('modelcopy.refused', { n: n(plan.refused.length) }) }),
          h('ul', { class: 'dm-list dm-small' }, plan.refused.slice(0, 50).map((/** @type {any} */ r) => h('li', { text: r.name + ': ' + r.why })))) : null,
        ...plan.notes.map((/** @type {string} */ text) => h('p', { class: 'dm-help', text })));
    }

    /**
     * Asks for the model, makes the steps and opens the model with them.
     * @param {any} ctx @param {{id: string, name: string}} ds the model shown @param {number[]} ids its elements, as marked
     * @param {{to?: string, storey?: string}} [given] the answers, for a test
     * @returns {Promise<any|null>} the plan handed over, or null
     */
    async function open(ctx, ds, ids, given) {
      const list = await targets(ds.id);
      if (!list.length) { overlays.toast.show(t('modelcopy.notarget'), { kind: 'warn' }); return null; }
      let answer = given || null;
      if (!answer) {
        const to = /** @type {any} */ (h('dm-select', { label: t('modelcopy.to'), 'data-model-copy-to': '' }));
        const storey = /** @type {any} */ (h('dm-select', { label: t('modelcopy.storey'), help: t('modelcopy.storey.help'), 'data-model-copy-storey': '' }));
        const fill = () => { const chosen = list.find((x) => x.id === to.value) || list[0]; storey.options = [{ value: '', label: t('modelcopy.storey.same') }, ...chosen.storeys.map((s) => ({ value: s, label: s }))]; };
        to.options = list.map((x) => ({ value: x.id, label: x.name }));
        to.addEventListener('change', fill); fill();
        const ok = await overlays.dialog.open({ title: t('modelcopy.title'), size: 'sm',
          body: h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help', text: t('modelcopy.intro', { n: ids.length }) }), to, storey, ids.length > copy.MOST ? h('p', { class: 'dm-help', text: t('modelcopy.most', { n: n(copy.MOST) }) }) : null),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('modelcopy.go'), variant: 'primary', value: true, primary: true }] });
        if (ok !== true) return null;
        answer = { to: to.value || list[0].id, storey: storey.value };
      }
      // The steps say the model's name and its types' thickness from the start.
      const types = D.require('data/type-library'); types.learn(ds.id, ds.name); await types.typesOf(ds.id).catch(() => []);
      const target = list.find((x) => x.id === /** @type {any} */ (answer).to) || list[0];
      const plan = await copy.plan(ds.id, ids, target.id, { storey: answer.storey || '' });
      if (!plan.made || ((plan.refused.length || plan.notes.length || (plan.placed && plan.placed.why)) && !given)) {
        const go = await overlays.dialog.open({ title: t('modelcopy.title'), size: 'sm', body: report(plan, target.name),
          actions: plan.made ? [{ label: t('common.cancel'), value: false }, { label: t('modelcopy.go'), variant: 'primary', value: true, primary: true }] : [{ label: t('common.close'), value: false }] });
        if (go !== true) return null;
      }
      D.require('data/open-in').open(ctx, target.id, { openModelAi: { datasetId: target.id, mode: 'change', steps: plan.steps, choose: true } });
      return plan;
    }
    return { targets, report, open };
  });
})();
