// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Planens skeden* in a Swedish plan's inspector (P-380): the way from draft to legal force with the stage the plan stands at and the
 * days it tells, the workspace's other files of the same plan at their stages, each to open, and what differs between one of them and
 * this one, always told from the earlier stage to the later (data/plan-stages). Only the workspace is read.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-stages-view', ['ui/base', 'ui/basic', 'data/plan-stages'], (base, basic, stages) => {
    const { h, t, i18n } = base;
    /** At most this many lines of each sort of difference. */
    const SHOWN = 12;
    const fmt = (n) => i18n.formatNumber(n, { maximumFractionDigits: 0 });
    /** The comparison last made of a plan, while neither of the two has changed: {with, stamp, result, from, to} by the plan's id. */
    const made = new Map();

    /**
     * The section's parts, or null for a plan that is not Swedish.
     * @param {any} ctx shell context @param {any} ds the plan's dataset @param {any} info the plan's facts as the view has them
     * @param {() => void} redraw draw the inspector again
     * @param {(other: {id: string, name: string}) => void} [onMerge] open the merge of the two copies (ui/bearbeta/plan-merge-view)
     * @returns {HTMLElement[]|null}
     */
    function parts(ctx, ds, info, redraw, onMerge) {
      if (!ds || (info.land && info.land !== 'SE')) return null;
      const list = ctx.store.get().datasets;
      const versions = stages.versionsOf(Object.assign({}, ds, { plan: info }), list);
      const here = stages.stageOf(info);
      const stampOf = (otherId) => [ds.id, otherId].map((x) => { const d = list.find((y) => y.id === x); return d ? d.updatedAt : ''; }).join('|') + '|' + here;
      const shown = made.get(ds.id);

      async function compare(v) {
        const [mine, other] = await Promise.all([stages.rowsOf(ds.id), stages.rowsOf(v.id)]);
        const rank = (stage) => (stage === stages.ENDED ? stages.STAGES.length : stages.STAGES.indexOf(stage));
        const day = stages.dayOf(info, here);
        // From the earlier to the later: by stage, and within one stage by day.
        const otherFirst = rank(v.stage) !== rank(here) ? rank(v.stage) < rank(here) : v.day <= day;
        const result = otherFirst ? stages.compare(other, mine, info.slag) : stages.compare(mine, other, info.slag);
        made.set(ds.id, { with: v.id, stamp: stampOf(v.id), result, from: otherFirst ? v.name : ds.name, to: otherFirst ? ds.name : v.name });
        redraw();
      }
      const versionLine = (v) => h('div', { class: 'dm-row-wrap', 'data-plan-stage-version': v.id },
        h('span', { class: 'dm-small', text: [v.name, v.day].filter(Boolean).join(', ') }),
        basic.button({ label: t('planstages.open'), size: 'sm', variant: 'ghost', title: t('planstages.open.hint'), 'data-plan-stage-open': v.id, onClick: () => ctx.store.set({ selectedId: v.id }) }),
        basic.button({ label: t('planstages.compare'), size: 'sm', variant: 'ghost', title: t('planstages.compare.hint'), 'data-plan-stage-compare': v.id,
          onClick: () => compare(v).catch((err) => ctx.ui.toast.show(String((err && err.message) || err), { kind: 'error' })) }),
        onMerge ? basic.button({ label: t('planmerge.start'), size: 'sm', variant: 'ghost', title: t('planmerge.start.hint'), 'data-plan-stage-merge': v.id, onClick: () => onMerge({ id: v.id, name: v.name }) }) : null);
      /** A stage with its day, this plan's mark and the versions that stand at it. @param {string} stage */
      function step(stage) {
        const at = versions.filter((v) => v.stage === stage); const mine = here === stage;
        const day = stage ? stages.dayOf(info, stage) : '';
        return h('li', { class: 'dm-stack-xs', 'data-plan-stage': stage || 'unknown', 'aria-current': mine ? 'step' : null },
          h('div', { class: 'dm-row-wrap' }, h(mine ? 'strong' : 'span', { class: 'dm-small', text: [t('planstages.' + (stage || 'unknown')), day].filter(Boolean).join(', ') }),
            mine ? h('dm-badge', { kind: 'accent', text: t('planstages.here') }) : null),
          at.map(versionLine));
      }
      const used = (stage) => here === stage || versions.some((v) => v.stage === stage);
      const order = stages.STAGES.concat(used(stages.ENDED) ? [stages.ENDED] : [], used('') ? [''] : []);
      return [
        h('ol', { class: 'dm-stack-xs' }, order.map(step)),
        versions.length ? null : h('p', { class: 'dm-help dm-small', 'data-plan-stage-none': '', text: t('planstages.none') }),
        shown && versions.some((v) => v.id === shown.with) && shown.stamp === stampOf(shown.with) ? resultOf(shown) : null,
      ].filter(Boolean);
    }

    /** What differs, by sort. @param {any} m */
    function resultOf(m) {
      const r = m.result;
      const line = (x) => t('planstages.line', { text: x.text, n: fmt(x.count), area: fmt(x.area) });
      /** A provision with other areas: only what changed, the count, the square metres or both. @param {any} c */
      const moved = (c) => {
        const words = { text: c.to.text, n: fmt(c.from.count), m: fmt(c.to.count), area: fmt(c.from.area), then: fmt(c.to.area) };
        return words.n === words.m ? t('planstages.line.area', words) : words.area === words.then ? t('planstages.line.count', words) : t('planstages.line.moved', words);
      };
      const SORTS = [['changed', r.changed.map((c) => t('planstages.line.changed', { from: c.from.text, to: c.to.text }))], ['added', r.added.map(line)], ['removed', r.removed.map(line)],
        ['moved', r.moved.map(moved)]];
      const some = SORTS.filter(([, lines]) => lines.length);
      return h('div', { class: 'dm-stack-sm', 'data-plan-stage-result': some.map(([sort, lines]) => `${sort}:${lines.length}`).join(' ') },
        h('strong', { class: 'dm-small', text: t('planstages.result', { from: m.from, to: m.to }) }),
        some.map(([sort, lines]) => h('div', { class: 'dm-stack-xs' }, h('span', { class: 'dm-small', text: t('planstages.' + sort) }),
          h('ul', { class: 'dm-stack-xs' }, lines.slice(0, SHOWN).map((text) => h('li', { class: 'dm-small', text })),
            lines.length > SHOWN ? h('li', { class: 'dm-help dm-small', text: t('planstages.more', { n: lines.length - SHOWN }) }) : null))),
        h('p', { class: 'dm-help dm-small', text: t(some.length ? 'planstages.result.alike' : 'planstages.result.same', { n: r.same }) }));
    }
    return { parts };
  });
})();
