// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Loggbok in Bearbeta (P-2001): what has happened to the building, in a strip under the 3D view, the latest first, read from the model's own
 * diary and what was done of its plans (data/log-events, ui/bearbeta/log-timeline), and Lägg till händelse (ui/bearbeta/log-form). A row chosen marks what
 * the event was done to. Under it come the sections of
 * `SECTIONS`, one module each: {id, title, create(o)} with create giving {el, show(read), destroy}.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/logbook-view', ['ui/base', 'ui/basic', 'data/log-events', 'data/log-files', 'ui/bearbeta/log-form', 'ui/bearbeta/log-timeline', 'ui/overlays'], (base, basic, logEvents, logFiles, logForm, logTimeline, overlays) => {
    const { h, t, i18n, replace } = base;
    /** The modules of the sections, one line each. @type {string[]} */
    const SECTIONS = [
      'ui/bearbeta/log-place',
      'ui/bearbeta/log-faults',
      'ui/bearbeta/log-upkeep',
      'ui/bearbeta/log-documents',
      'ui/bearbeta/log-waste',
      'ui/bearbeta/log-reuse',
      'ui/bearbeta/log-systems',
      'ui/bearbeta/log-consumption',
      'ui/bearbeta/log-values',
      'ui/bearbeta/log-follow',
    ];
    /** @param {{name: () => string, onClose: () => void, choose: (event: any, ids: number[]) => void, add?: (tool: string, args: any) => any, addAll?: (steps: any[]) => Promise<any>, ops?: () => any[], picked?: () => number[], coming?: () => any[], datasetId?: () => string, mark?: (ids: number[]) => void, leadTo?: (made: any) => any}} options */
    function create(options) {
      const s = { gone: false, loading: false, error: '', key: /** @type {any} */ (null), read: /** @type {any} */ (null), loose: /** @type {any[]} */ ([]) };
      /** The elements chosen; an event's row chosen is what it was done to, and one about the whole building chooses no elements. */
      const picked = () => {
        const ids = (options.picked ? options.picked() : []).map(Number); const e = ids.length === 1 && s.read ? s.read.events.find((x) => x.id === ids[0]) : null;
        return e ? e.elements.filter((x) => !/^IfcBuilding$/i.test(x.cls)).map((x) => x.id) : ids;
      };
      let form = /** @type {any} */ (null); const timeline = logTimeline.create({ choose: options.choose, picked, datasetId: () => (options.datasetId ? options.datasetId() : '') });
      const headEl = h('div', { class: 'dm-model-strip-head' }); const formEl = h('div'); const waitEl = h('div'); const looseEl = h('div'); const toldEl = h('div'); const listEl = h('div'); const sectionsEl = h('div', { class: 'dm-stack' });
      const el = h('section', { class: 'dm-model-strip', 'aria-label': t('logbook.diary'), 'data-logbook': '' }, headEl, h('div', { class: 'dm-model-strip-body', tabindex: '-1' }, formEl, toldEl, waitEl, listEl, looseEl, sectionsEl));
      const sections = SECTIONS.map((x) => { const one = D.require(x); return { id: one.id, view: one.create(options), title: t(one.title) }; });
      for (const x of sections) sectionsEl.append(h('section', { class: 'dm-stack-sm', 'aria-label': x.title, 'data-logbook-section': x.id }, h('h4', { text: x.title }), x.view.el));
      let turn = 0;
      /** The file shown: read once per version. @param {any} key @param {() => Promise<Uint8Array|null>} bytes */
      async function show(key, bytes) {
        if (s.key === key && !s.error) return;
        const my = ++turn; s.key = key; s.loading = true; s.error = ''; render();
        try {
          const file = await bytes(); if (!file) throw new Error(t('model.structure.nofile'));
          const got = await logEvents.load(file); if (my !== turn || s.gone) return;
          s.read = got; for (const x of sections) x.view.show(got); tell(my);
        } catch (err) { if (my !== turn || s.gone) return; s.error = String((err && err.message) || err); s.read = null; }
        s.loading = false; sync();
      }
      /** The reuse and the values are counted with what is chosen for this model: categories, values and resources the browser still has are told of here (P-2533). @param {number} my */
      function tell(my) {
        const id = options.datasetId ? options.datasetId() : ''; if (!id) return;
        D.ensure(['analysera'], () => { if (my !== turn || s.gone) return; replace(toldEl, D.require('ui/analysis/climate-sources').told({ button: basic.button, dialog: overlays.dialog }, id, { materials: true }, () => { if (!s.gone && s.read) for (const x of sections) x.view.show(s.read); })); }).catch((err) => D.log('logbook-view', err));
      }
      /** The files beside the model that no event names, in the file or in a step: left when an event was never made. */
      async function lookLoose() {
        const id = options.datasetId ? options.datasetId() : ''; if (!id || !s.read || typeof s.key !== 'string') return;
        const list = await logFiles.list(id).catch(() => []); const named = JSON.stringify([s.read.events.map((e) => e.documents), s.read.papers || [], options.ops ? options.ops() : []]).toLowerCase();
        const drafts = list.length ? JSON.stringify((await D.require('data/model-drafts').open(id).catch(() => ({ waiting: [] }))).waiting).toLowerCase() : '';
        if (s.gone) return; s.loose = list.filter((f) => !named.includes(f.sum) && !drafts.includes(f.sum)); drawLoose();
      }
      function drawLoose() {
        replace(looseEl, s.loose.length ? h('div', { class: 'dm-row-wrap' }, h('p', { class: 'dm-help dm-small', 'data-logbook-loose': String(s.loose.length), text: t('logbook.loose', { n: s.loose.length, names: i18n.listOf(s.loose.map((f) => f.name), 3) }) }),
          basic.button({ label: t('logbook.loose.remove'), icon: 'x', size: 'sm', title: t('logbook.loose.remove.tip'), 'data-logbook-loose-remove': '', onClick: async () => { for (const f of s.loose) await logFiles.remove(options.datasetId(), f.sum); await lookLoose(); } })) : null);
      }
      /** The events that wait in Ändringar: a task a step makes and another says is done. */
      function waiting() { const ops = options.coming ? options.coming() : options.ops ? options.ops() : []; return ops.filter((op) => op.tool === 'set_entity_attributes' && op.attributes && op.attributes.Status === 'COMPLETED').length; }
      const bodyEl = () => /** @type {HTMLElement} */ (el.querySelector('.dm-model-strip-body'));
      /** Scrolls a part of the strip to its top. scrollIntoView would scroll the view that the strip stands in as well. @param {Element} part */
      const to = (part) => { for (const box of [bodyEl(), el]) box.scrollTop += part.getBoundingClientRect().top - box.getBoundingClientRect().top; };
      /** Lägg till händelse, opened or shut. @param {boolean} [on] */
      function compose(on = !form) {
        if (on && !form) form = logForm.create({ read: () => s.read, ops: () => (options.ops ? options.ops() : []), picked, datasetId: () => (options.datasetId ? options.datasetId() : ''), addAll: (steps) => (options.addAll ? options.addAll(steps) : Promise.resolve(null)), onDone: () => { compose(false); sync(); } });
        else if (!on && form) { form.destroy(); form = null; }
        replace(formEl, form ? form.el : null); render(); if (form) to(formEl);
      }
      function render() {
        if (s.gone) return;
        const list = s.read ? logEvents.done(s.read) : []; const wait = waiting();
        const can = !!options.addAll && !!options.datasetId && !!s.read && !s.read.old;
        replace(headEl, h('div', { class: 'dm-row-wrap' }, h('strong', { text: t('logbook.diary') }), list.length ? h('span', { class: 'dm-muted', 'data-logbook-count': String(list.length), text: t('logbook.event.n', { n: list.length }) }) : null,
          can ? basic.button({ label: t(form ? 'common.cancel' : 'logbook.form.open'), icon: form ? 'x' : 'plus', size: 'sm', title: t(form ? 'logbook.form.cancel.tip' : 'logbook.form.open.tip'), 'data-logbook-add': '', onClick: () => compose() }) : null,
          h('span', { class: 'dm-model-strip-end' }), basic.button({ label: t('logbook.diary.close'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('logbook.diary.close.tip'), 'data-logbook-close': '', 'data-strip-close': '', onClick: options.onClose })));
        replace(waitEl, wait ? h('p', { class: 'dm-help dm-small', 'data-logbook-coming': String(wait), text: t('logbook.event.waiting', { n: wait }) }) : null);
        if (s.loading && !s.read) replace(listEl, h('dm-progress', { indeterminate: true, label: t('logbook.diary.loading') }));
        else if (s.error) replace(listEl, h('p', { class: 'dm-error dm-small', 'data-logbook-error': '', text: s.error }));
        else if (!list.length) replace(listEl, h('dm-empty-state', { icon: 'book-open', heading: t('logbook.diary.none'), text: t(s.read && s.read.old ? 'logbook.event.err.old' : 'logbook.diary.none.text'), 'data-logbook-none': '' }));
        else { timeline.show(list); if (!listEl.contains(timeline.el)) replace(listEl, timeline.el); }
      }
      /**
       * Leads to a section when the logbook is read: those above it are read each for itself and push it down until they are done.
       * @param {string} id
       */
      async function lead(id) {
        const at = sectionsEl.querySelector(`[data-logbook-section="${id}"]`); const body = bodyEl(); if (!at) return; const waits = () => !s.error && (!s.read || !!sectionsEl.querySelector('dm-progress'));
        // The view is drawn anew as the mode is entered, and takes the strip out and in: the focus and the place are given back until that is over, or until the user acts.
        const acts = ['wheel', 'touchmove', 'pointerdown', 'keydown']; let own = false; const stop = () => { own = true; }; const pause = () => new Promise((r) => setTimeout(r, 50));
        for (const x of acts) document.addEventListener(x, stop, { capture: true, passive: true });
        try {
          body.focus({ preventScroll: true });
          for (let i = 0; i < 100 && waits() && !s.gone; i++) await pause();
          for (let i = 0; i < 30 && !own && !s.gone && el.isConnected; i++) { if (!el.contains(document.activeElement)) body.focus({ preventScroll: true }); to(at); await pause(); }
        } finally { for (const x of acts) document.removeEventListener(x, stop, { capture: true }); }
      }
      function sync() { render(); lookLoose().catch((err) => D.log('logbook-view', err)); }
      render();
      return { el, state: s, show, render, sync, compose, lead, follow: () => { if (form) form.follow(); timeline.follow(); }, destroy: () => { s.gone = true; turn++; if (form) form.destroy(); timeline.destroy(); for (const x of sections) if (x.view.destroy) x.view.destroy(); el.remove(); } };
    }
    return { SECTIONS, create };
  });
})();
