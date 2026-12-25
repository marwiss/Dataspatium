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
    /**
     * The processes the national package shows (data/country SCOPES, `process:<id>`): Swedish law's, in the Swedish package only.
     * @returns {any[]}
     */
    const shownProcesses = () => guide.PROCESSES.filter((x) => D.require('data/country').shows('process:' + x.id));
    /** Whether the card has a process to show. */
    const shown = () => shownProcesses().length > 0;

    /** @param {any} ctx @param {any} ds the model dataset @returns {HTMLElement} */
    function card(ctx, ds) {
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'process' });
      let gone = false;
      /** Whether the model lies on the map: null until its file has been read, which the steps do not wait for. */
      let lies = /** @type {boolean|null} */ (null);
      // A model received as an application's package starts in the committee's review.
      let process = ds.source && ds.source.permit && ds.source.permit.format ? 'lovgranskning' : chosen;
      if (!shownProcesses().some((x) => x.id === process) && shown()) process = shownProcesses()[0].id;
      const openIn = D.require('data/open-in');
      /** The review of an application is of a model that came as a package; for another the first step leads to Inhämta, where it is received. */
      const lacks = (step) => step.needs === 'received' && !(ds.source && ds.source.permit && ds.source.permit.format);
      const modeOf = (step) => (lacks(step) ? 'inhamta' : step.opens ? openIn.modeFor('draw', ds) : step.mode);
      /** The step's mode with the model chosen, and its card in view when it has one; a check of Kontrollera's list is shown there (openCheck). */
      async function open(step) {
        if (lacks(step)) { await shell.activate('inhamta'); return; }
        // A model that lies on the map already shows where, with what deviates; the others are placed.
        if (step.opens) { await openIn.open(ctx, ds.id, { [step.read ? 'openModelGeoref' : step.opens]: { datasetId: ds.id } }); return; }
        if (step.tab) store.set({ delaTab: step.tab });
        store.set(Object.assign({ selectedId: ds.id }, step.card && step.mode === 'kontrollera' ? { openCheck: { datasetId: ds.id, check: step.card === 'ids' ? 'validation' : step.card } } : {}));
        await shell.activate(step.mode);
        if (!step.card || step.mode === 'kontrollera') return;
        const t0 = performance.now();
        const find = () => document.querySelector(`.dm-center [data-card="${step.card}"]`);
        while (!find() && performance.now() - t0 < 4000) await new Promise((r) => setTimeout(r, 80));
        const target = find();
        if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'start' });
      }
      let turn = 0;
      async function draw() {
        if (gone) return;
        const mine = ++turn; const p = await guide.progress(ds.id, process, lies === true);
        if (mine !== turn) return; // a later drawing has what this one was made without
        const sel = /** @type {any} */ (h('dm-select', { label: t('process.choose'), 'data-process-choose': '' }));
        sel.options = shownProcesses().map((x) => ({ value: x.id, label: t('process.' + x.id) }));
        sel.value = p.process;
        sel.addEventListener('change', () => { chosen = process = sel.value; draw(); });
        const rows = p.steps.map((s, i) => {
          const sw = /** @type {any} */ (h('dm-switch', { label: `${i + 1}. ${t('process.step.' + p.process + '.' + s.id)}`, 'data-process-tick': s.id }));
          sw.checked = s.status !== 'todo'; if (s.read) { sw.setAttribute('disabled', ''); sw.setAttribute('title', t('process.read')); }
          const without = lacks(s);
          sw.addEventListener('change', () => { (sw.checked ? guide.mark(ds.id, s.id, { by: 'person', ok: true }) : guide.unmark(ds.id, s.id)).catch((err) => D.require('ui/overlays').failed(null, err)); });
          const when = s.mark ? D.require('ui/i18n').formatDate(s.mark.at) : '';
          return h('div', { class: 'dm-row', 'data-process-step': s.id, 'data-process-status': s.status },
            h('div', { class: 'dm-grow' }, sw, without ? h('p', { class: 'dm-help dm-xs', 'data-process-lacks': s.id, text: t('process.lacks.received') }) : null),
            h('dm-badge', { text: t('process.status.' + s.status) + (when ? ' ' + when : ''), kind: BADGE[s.status] }),
            ui.button({ label: t('process.open'), icon: 'chevron-right', size: 'sm', variant: 'ghost', title: without && s.id !== 'receive' ? t('process.lacks.received') : t('process.open.hint', { mode: t('mode.' + modeOf(s)) }), disabled: without && s.id !== 'receive', 'data-process-open': s.id, onClick: () => open(s) }));
        });
        replace(el, h('h3', { text: t('process.title') }), h('p', { class: 'dm-help', text: t('process.help') }), sel,
          h('p', { class: 'dm-small', 'data-process-done': String(p.done), text: t('process.done', { n: p.done, of: p.steps.length }) }),
          h('div', { class: 'dm-stack-xs' }, rows));
      }
      const off = guide.subscribe((id) => { if (id === ds.id) { if (!el.isConnected && el.dataset.drawn) { gone = true; off(); return; } draw(); } });
      draw().then(() => { el.dataset.drawn = '1'; if (!shown()) return; return guide.placed(ds.id).then((yes) => { lies = yes; if (yes) return draw(); }); }).catch((err) => D.log('process-card', err));
      return el;
    }
    return { card, shown };
  });
})();
