// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Processguide* on a model's page in Hantera (F192 a, PLAN 28.8): one of the processes of data/process-guide as a
 * checklist, each step with its status from the checks that have run (or the person's tick), the day, and *Öppna* that goes to the
 * step's mode with the model chosen and its card in view. The guide adds no mode: the processes go through the modes there are.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/process-card', ['ui/base', 'data/process-guide'], (base, guide) => {
    const { h, t, replace } = base;
    const BADGE = { done: 'ok', fail: 'error', todo: null };
    /** The process last chosen, for the next model page. */
    let chosen = 'bygglov';

    /** @param {any} ctx @param {any} ds the model dataset @returns {HTMLElement} */
    function card(ctx, ds) {
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'process' });
      let gone = false;
      // A model received as an application's package starts in the committee's review.
      let process = ds.source && ds.source.permit && ds.source.permit.format ? 'lovgranskning' : chosen;
      /** The step's mode with the model chosen, and its card in view when it has one. */
      async function open(step) {
        store.set({ selectedId: ds.id });
        await shell.activate(step.mode);
        if (!step.card) return;
        const t0 = performance.now();
        const find = () => document.querySelector(`.dm-center [data-card="${step.card}"]`);
        while (!find() && performance.now() - t0 < 4000) await new Promise((r) => setTimeout(r, 80));
        const target = find();
        if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'start' });
      }
      async function draw() {
        if (gone) return;
        const p = await guide.progress(ds.id, process);
        const sel = /** @type {any} */ (h('dm-select', { label: t('process.choose'), 'data-process-choose': '' }));
        sel.options = guide.PROCESSES.map((x) => ({ value: x.id, label: t('process.' + x.id) }));
        sel.value = p.process;
        sel.addEventListener('change', () => { chosen = process = sel.value; draw(); });
        const rows = p.steps.map((s, i) => {
          const sw = /** @type {any} */ (h('dm-switch', { label: `${i + 1}. ${t('process.step.' + p.process + '.' + s.id)}`, 'data-process-tick': s.id }));
          sw.checked = s.status !== 'todo';
          sw.addEventListener('change', () => { (sw.checked ? guide.mark(ds.id, s.id, { by: 'person', ok: true }) : guide.unmark(ds.id, s.id)).catch((err) => D.log('process-card', err)); });
          const when = s.mark ? String(s.mark.at).slice(0, 10) : '';
          return h('div', { class: 'dm-row', 'data-process-step': s.id, 'data-process-status': s.status },
            h('div', { class: 'dm-grow' }, sw),
            h('dm-badge', { text: t('process.status.' + s.status) + (when ? ' ' + when : ''), kind: BADGE[s.status] }),
            ui.button({ label: t('process.open'), icon: 'chevron-right', size: 'sm', variant: 'ghost', title: t('process.open.hint', { mode: t('mode.' + s.mode) }), 'data-process-open': s.id, onClick: () => open(s) }));
        });
        replace(el, h('h3', { text: t('process.title') }), h('p', { class: 'dm-help', text: t('process.help') }), sel,
          h('p', { class: 'dm-small', 'data-process-done': String(p.done), text: t('process.done', { n: p.done, of: p.steps.length }) }),
          h('div', { class: 'dm-stack-xs' }, rows));
      }
      const off = guide.subscribe((id) => { if (id === ds.id) { if (!el.isConnected && el.dataset.drawn) { gone = true; off(); return; } draw(); } });
      draw().then(() => { el.dataset.drawn = '1'; }).catch((err) => D.log('process-card', err));
      return el;
    }
    return { card };
  });
})();
