// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Geodata in Inhämta: one search field for all of it (I5, B-441). At the top the boundaries that come with the app, folded; then the
 * ready-made services (ui/api/family-dialog `readyList`), the own country's first and the others' folded; last the way to search
 * Geodataportalen (ui/api/geoportal-view) with the same word, which asks for the internet first. An address in the field is a
 * service of one's own: its form (ui/api/family-dialog) takes the place of the hits, with the address filled in.
 *
 * The deep links and commands of the four sources it is made of open it at their part: `show('owngeodata' | 'geoportal' | 'boundaries')`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/api/geodata-page', ['ui/base', 'ui/basic', 'ui/api/family-dialog', 'ui/api/geoportal-view', 'ui/import/source-forms', 'api/families/geodata', 'api/connectors'], (base, basic, familyDialog, geoportalView, sourceForms, geodata, connectors) => {
    const { h, t, i18n, replace } = base;
    /** The catalogue that is searched (presets/api/geodataportalen.api.json). */
    const GEOPORTAL = 'geodataportalen';
    /** An address with its scheme, or a host with a path. @param {string} text */
    const isAddress = (text) => /^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(text) || /^[\w-]+(\.[\w-]+)+(:\d+)?\/\S*$/.test(text);

    /**
     * @param {any} ctx the mode context
     * @param {{opened: (connector: any) => Promise<any>, actions: any, onPart: () => void}} o opened: opens a source that was added or
     *   chosen; actions: what a post of the catalogue does (ui/api/geoportal-view); onPart: another part is shown
     */
    function create(ctx, o) {
      let q = '';
      /** The form of a service of one's own while it is shown; `typed` when the field's address opened it. @type {{el: HTMLElement, family: string, typed: boolean}|null} */ let own = null;
      /** The catalogue's view, and the word it was last asked for. @type {any} */ let portal = null; let asked = ''; let asking = false;
      /** What a deep link asked for: the catalogue or the boundaries. */ let wanted = '';
      let top = 0; let left = false;

      const input = /** @type {any} */ (h('dm-input', { type: 'search', label: t('geodata.search'), placeholder: t('geodata.search.placeholder'), 'data-geodata-search': '' }));
      input.addEventListener('input', () => { q = String(input.value || '').trim(); wanted = ''; read(); });
      input.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => { if (e.key === 'Enter' && !own) void searchPortal(); });

      const ready = familyDialog.readyList(ctx, o.opened);
      const borders = sourceForms.boundariesForm.form(ctx);
      const sets = sourceForms.boundaries();
      const bordersEl = /** @type {any} */ (h('dm-collapsible', { heading: t('presets.geo.label'), closed: '', 'data-source-form': 'boundaries' },
        h('p', { class: 'dm-help', 'data-source-lead': 'boundaries', text: t('boundaries.lead') }), borders.el));
      bordersEl.addEventListener('dm-toggle', () => o.onPart());
      const portalEl = h('div', { class: 'dm-stack', 'data-geodata-portal': '' });
      const hits = h('div', { class: 'dm-stack' }, bordersEl, ready.el, portalEl);
      const lead = h('p', { class: 'dm-help', 'data-source-lead': 'geodata', text: t('geodata.ready.lead') });
      const ownEl = h('div', { class: 'dm-stack' });
      const el = h('div', { class: 'dm-stack', 'data-geodata-page': '' }, lead, input, ownEl, hits);

      /** The field's text: an address opens the form of a service of one's own, a word finds. */
      function read() {
        if (isAddress(q)) {
          const family = familyOf(q); const field = own && own.typed && own.family === family ? /** @type {any} */ (own.el.querySelector('[data-family-field="baseUrl"]')) : null;
          if (field) { field.value = q; field.dispatchEvent(new Event('input')); } else openOwn({ family, values: { baseUrl: q } }, true);
          return;
        }
        if (own) { own = null; o.onPart(); }
        draw();
      }
      /** @param {string} url */
      const familyOf = (url) => { const id = geodata.familyForLink('', url); return id && geodata.byId(id) ? id : /\/rest\/services(\/|$)/i.test(url) ? 'arcgis' : /\/(ogc|oapif|ogcapi|features)(\/|$)/i.test(url) ? 'ogcapi' : 'wfs'; };

      function draw() {
        hits.hidden = !!own; lead.hidden = !!own;
        if (own) {
          replace(ownEl, h('div', { class: 'dm-row' }, basic.button({ label: t('geodata.search.back'), title: t('geodata.search.back.tip'), icon: 'chevron-left', size: 'sm', variant: 'ghost', 'data-geodata-back': '', onClick: () => { toSearch(); input.focus(); } })),
            h('p', { class: 'dm-help', 'data-source-lead': 'owngeodata', text: t('geodata.own.lead') }), h('div', { class: 'dm-source-form', 'data-source-form': 'owngeodata' }, own.el));
          return;
        }
        replace(ownEl);
        ready.show(q, !!wanted);
        const word = q.toLowerCase(); const pick = /** @type {any} */ (borders.el.querySelector('[data-boundaries-pick]'));
        const found = sets.filter((p) => !word || sourceForms.wordsOf(p).toLowerCase().includes(word));
        bordersEl.hidden = !found.length; bordersEl.setAttribute('count', i18n.formatNumber(found.length));
        if (word && found.length && pick && !found.some((p) => p.id === pick.value)) { pick.value = found[0].id; pick.dispatchEvent(new Event('change')); }
        const current = portal && asked && asked === q;
        // Its place in the hits, unless the page is on its way back and that is kept since it was left.
        const here = portal && !left; if (here) portal.leave();
        replace(portalEl, current ? null : h('div', { class: 'dm-row' }, basic.button({ label: t('geodata.search.portal'), title: t('geoportal.hint'), icon: 'search', loading: asking, 'data-geodata-portal-search': '', onClick: () => searchPortal() })), current ? portal.el : null);
        if (here && current) portal.back();
      }
      /** The word in the national catalogue; its first call asks for the internet. */
      async function searchPortal() {
        if (asking) return;
        if (!q) { input.focus(); ctx.ui.toast.show(t('geoportal.query.empty'), { kind: 'info' }); return; }
        if (!portal) {
          asking = true; draw();
          try {
            const connector = await connectors.get(GEOPORTAL);
            if (connector) portal = geoportalView.create({ connector, log: (/** @type {string} */ m, /** @type {string} */ k) => ctx.shell.log(m, k), actions: o.actions, field: false });
          } finally { asking = false; }
          if (!portal) { draw(); return; }
        }
        asked = q; portal.state.q = q; draw(); o.onPart();
        await portal.search();
      }
      /** @param {{family?: string, values?: Record<string, string>, perHost?: boolean}} given @param {boolean} [typed] */
      function openOwn(given, typed = false) {
        const family = given.family || 'wfs';
        const opened = async (/** @type {any} */ connector) => { toSearch(); await o.opened(connector); };
        own = { family, typed, el: familyDialog.form(ctx, { group: 'geodata', opened, family, values: given.values || {}, perHost: !!given.perHost }).el };
        draw(); o.onPart();
      }
      /** From the form back to the hits; an address in the field has done its work. */
      function toSearch() {
        if (isAddress(q)) { q = ''; input.value = ''; }
        own = null; draw(); o.onPart();
      }
      /**
       * Opened at a part, or from the left column at the search. @param {string} [part] a source it is made of
       * @param {{family?: string, values?: Record<string, string>, perHost?: boolean}} [given] what the form of one's own begins with
       */
      function show(part = '', given) {
        wanted = part === 'geoportal' || part === 'boundaries' ? part : '';
        if (part === 'owngeodata') { openOwn(given || {}); return; }
        toSearch();
        if (part === 'boundaries') { q = ''; input.value = ''; draw(); bordersEl.reveal(); }
        if (part === 'geoportal') requestAnimationFrame(() => { if (el.isConnected) input.focus(); });
      }
      /** The part shown, for the word in the inspector. */
      const part = () => (own ? 'owngeodata' : (portal && asked && asked === q) || wanted === 'geoportal' ? 'geoportal' : bordersEl.open || wanted === 'boundaries' ? 'boundaries' : '');
      /** Left for another source or mode: the next file is fetched from the same hits, at the same place (J132); a key never waits in a form out of sight. @param {HTMLElement} page what scrolls */
      function leave(page) {
        if (left) return;
        left = true; top = page.scrollTop; if (portal) portal.leave();
        for (const field of /** @type {any[]} */ (Array.from(el.querySelectorAll('dm-input[type="password"]')))) if (field.value) { field.value = ''; field.dispatchEvent(new Event('input', { bubbles: true })); }
      }
      /** Shown again where it was left, unless a part of it was asked for. @param {HTMLElement} page @param {boolean} part */
      function back(page, part) { if (!left) return; left = false; if (portal) portal.back(); if (!part) page.scrollTop = top; }
      draw();
      return { el, show, part, leave, back, rest: () => { if (portal) portal.rest(); } };
    }
    return { create, isAddress };
  });
})();
