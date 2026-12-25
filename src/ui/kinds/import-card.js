// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Efter import in Kontrollera (P-300): what the exports of the program that wrote the model often leave wrong
 * (analysis/import-checks), as a list of checks (ui/kinds/check-list) with the advice for that program. What can be mended here is
 * proposed a row at a time; the rows the person ticks go to the model's change set in Bearbeta, where they are previewed and
 * approved as any other step. Last stands how many of the walls can be changed (analysis/wall-forms, P-917), with the locked ones by
 * reason and the steps that rebuild those drawn as faces. A model that someone else answers for gets the findings alone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/import-card', ['ui/base', 'ui/kinds/check-list', 'analysis/import-checks', 'analysis/defects', 'analysis/wall-forms', 'data/selection'], (base, checkList, checks, defects, wallForms, selection) => {
    const { h, t, i18n } = base;
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);
    /** The rows shown at once; the rest come when they are asked for. */
    const SHOWN = 10;
    /**
     * @param {any} ctx shell context @param {any} ds the chosen model dataset
     * @returns {{el: HTMLElement, state: any, run: () => Promise<void>}}
     */
    function create(ctx, ds) {
      const chosen = new Set(); const whole = new Set(); let result = null; let bar = null;
      const count = () => { if (bar) { bar.said.textContent = t('importcheck.chosen', { n: chosen.size }); bar.btn.disabled = !chosen.size; } };
      function rows(c) {
        if (!c.proposals || !c.proposals.length) return null;
        const list = h('ul', { class: 'dm-stack-xs' });
        const draw = () => base.replace(list, c.proposals.slice(0, whole.has(c.id) ? undefined : SHOWN).map((p) => h('li', {}, h('label', { class: 'dm-check dm-check-whole' },
          h('input', { type: 'checkbox', checked: chosen.has(p) ? true : null, 'data-import-row': c.id, onchange: (ev) => { if (ev.target.checked) chosen.add(p); else chosen.delete(p); count(); } }), h('span', { text: checks.rowText(p) })))),
        c.proposals.length > SHOWN && !whole.has(c.id) ? h('li', {}, ctx.ui.button({ title: t('tip.import.all'), label: t('importcheck.all', { n: fmt(c.proposals.length) }), size: 'sm', variant: 'ghost', 'data-import-all': c.id, onClick: () => { whole.add(c.id); draw(); } })) : null,
        c.more ? h('li', { class: 'dm-help dm-xs', text: t('importcheck.more', { n: fmt(c.more) }) }) : null);
        draw();
        const tick = (on) => () => { for (const p of c.proposals) if (on) chosen.add(p); else chosen.delete(p); draw(); count(); };
        return h('div', { class: 'dm-stack-xs', 'data-import-rows': c.id }, h('strong', { class: 'dm-small', text: t('importcheck.proposals') }), list,
          c.proposals.length > 1 ? h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ title: t('tip.import.tick'), label: t('importcheck.tick'), size: 'sm', variant: 'ghost', 'data-import-tick': c.id, onClick: tick(true) }), ctx.ui.button({ title: t('tip.import.untick'), label: t('importcheck.untick'), size: 'sm', variant: 'ghost', onClick: tick(false) })) : null);
      }
      /** Marks some elements in the model. @param {number[]} ids @param {string} label */
      async function mark(ids, label) {
        const made = await selection.setFromWhere(ds.id, `id in (${ids.map(Number).join(', ')})`, [], label); if (!made) return;
        ctx.ui.toast.show(t('selection.made', { n: fmt(made.rowids.length) }), { kind: 'ok' }); D.require('data/open-in').open(ctx, ds.id);
      }
      /** How many walls can be changed, and the way to those that cannot. @param {any} r the checks' result */
      function wallsOf(r) {
        const w = r.walls; if (!w) return null;
        const line = (kind, ids, text) => (ids.length ? h('li', { class: 'dm-row-wrap', 'data-import-walls-kind': kind, 'data-import-walls-n': String(ids.length) }, h('span', { class: 'dm-small', text }),
          ctx.ui.button({ label: t('importcheck.walls.mark'), icon: 'scan-line', size: 'sm', variant: 'ghost', title: t('modelhealth.mark.hint'), onClick: () => mark(ids, text).catch((err) => D.require('ui/overlays').failed(null, err)) })) : null);
        return h('div', { class: 'dm-stack-xs', 'data-import-walls': '' }, h('strong', { class: 'dm-small', text: t('importcheck.walls', { n: fmt(w.whole.length + w.part.length), total: fmt(w.total) }) }),
          h('ul', { class: 'dm-stack-xs' }, line('whole', w.whole, t('importcheck.walls.whole', { n: fmt(w.whole.length) })), line('part', w.part, t('importcheck.walls.part', { n: fmt(w.part.length) })),
            w.locked.map((x) => line(x.why, x.ids, t('importcheck.walls.locked', { n: fmt(x.ids.length), why: t('model.shape.why.' + x.why) })))),
          w.steps.length && !r.other ? h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ label: t('importcheck.walls.rebuild', { n: w.rebuild.length }), icon: 'chevron-right', size: 'sm', title: t('importcheck.walls.rebuild.tip'), 'data-import-walls-rebuild': '', onClick: () => hand(w.steps) })) : null,
          w.locked.length ? h('p', { class: 'dm-help dm-xs', text: t('importcheck.walls.help') }) : null);
      }
      const take = () => hand(checks.stepsOf(result, chosen));
      /** @param {any[]} steps to the model's changes */
      function hand(steps) {
        if (!steps.length) return;
        D.require('data/open-in').open(ctx, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps } });
      }
      return checkList.create(ctx, ds, {
        name: 'import', key: 'importcheck', icon: 'list-checks', detail: checks.detailOf, rows,
        run: async (id) => { result = await checks.run(id); result.walls = await wallForms.run(id).catch((err) => { D.log('wall-forms', err); return null; }); chosen.clear(); whole.clear(); bar = null; return result; },
        restored: (r) => { result = r; chosen.clear(); whole.clear(); bar = null; },
        fix: (c) => defects.adviceFor(t(`importcheck.${c.id}.fix`), defects.programOf(result ? result.application : '')),
        summary: (r) => t(r.writer ? 'importcheck.summary' : 'importcheck.summary.other', { program: r.writer, application: r.application || '–', s: fmt(r.seconds) }),
        note: (r) => h('div', { class: 'dm-stack-sm' }, wallsOf(r), (() => {
          if (r.other) return h('p', { class: 'dm-help dm-small', 'data-import-other': '', text: t('importcheck.other') });
          if (!r.checks.some((c) => c.proposals.length)) return null;
          bar = { said: h('span', { class: 'dm-small', 'aria-live': 'polite', 'data-import-chosen': '' }), btn: ctx.ui.button({ label: t('importcheck.take'), icon: 'chevron-right', size: 'sm', title: t('importcheck.take.hint'), 'data-import-take': '', onClick: take }) };
          count();
          return h('div', { class: 'dm-row-wrap' }, bar.btn, bar.said);
        })()),
      });
    }
    return { create };
  });
})();
