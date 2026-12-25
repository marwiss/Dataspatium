// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Georeferering in Kontrollera (B-201): on a press the model's georeference and its linked models' are read from their files
 * (data/model-links georefOf) and told as in the section Georeferering in Bearbeta (ui/bearbeta/georef-section `words`): per file one
 * sentence, what deviates, and how a linked model stands to the model. Without Python, and nothing is changed here: the button leads
 * to the section, where the steps that put it right are.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/georef-card', ['ui/base', 'data/model-links', 'viz/model-draw', 'ui/bearbeta/georef-section', 'ui/kinds/check-memory'], (base, modelLinks, draw, section, memory) => {
    const { h, t, i18n, replace } = base;
    const { words } = section;

    /** @param {any} ctx shell context @param {any} ds the model dataset @returns {HTMLElement|null} null for a model without an IFC file */
    function card(ctx, ds) {
      const m = ds.model || {};
      if (!/^IFC/i.test(String(m.schema || '')) || m.geometry === 'server' || m.geometry === 'mesh') return null;
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'georef' });
      const s = { busy: false, error: '', got: /** @type {any} */ (null) };
      async function run() {
        if (s.busy) return;
        s.busy = true; s.error = ''; s.got = null; show();
        try {
          // The extent says whether the building lies far from the origin; a model whose shapes cannot be read is told without it.
          const bounds = await draw.meshesOf(ds.id).then((meshes) => (meshes.elements ? draw.boundsOf(meshes) : null)).catch((err) => { D.log('georef-card', err); return null; });
          s.got = await modelLinks.georefOf(ds.id, { bounds, extents: true });
          if (!s.got) s.error = t('model.err.nofile');
          memo.keep();
        } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; show();
      }
      /** One file: its name with the number of deviations, the sentence, the deviations and, for a linked model, how it stands. */
      function file(slot, d, name, c) {
        const n = words.deviations(d, c);
        const standing = c ? words.standing(c, ds.name) : null;
        return h('div', { class: 'dm-stack-xs', 'data-georef-file': String(slot), 'data-georef-count': String(n) },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: name }), h('dm-badge', { text: n ? i18n.formatNumber(n) : t('kontrollera.findings.none'), kind: n ? 'warn' : 'ok' })),
          h('p', { class: 'dm-small', 'data-georef-state': d.placement ? 'map' : 'none', text: words.sentence(d) }), words.list(d, slot), standing);
      }
      function open() { D.require('data/open-in').open({ store, shell }, ds.id, { openModelGeoref: { datasetId: ds.id } }); }
      function show() {
        const g = s.got;
        replace(el,
          h('h3', { text: t('georef.title') }),
          h('p', { class: 'dm-help', text: t('kontrollera.georef.help') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('kontrollera.georef.run'), icon: 'map-pin', size: 'sm', loading: s.busy, title: t('kontrollera.georef.run.hint'), 'data-georef-run': '', onClick: run }),
            g ? ui.button({ label: t('georef.warn.open'), icon: 'box', size: 'sm', title: t('kontrollera.georef.open.hint'), 'data-georef-open': '', onClick: open }) : null),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-georef-error': '', text: s.error }) : null,
          g ? [file(0, g.host, ds.name, null)].concat(g.links.map((l, i) => file(l.slot, l.diagnosis, l.name, g.compare.links[i]))) : null);
      }
      show();
      const memo = memory.of(el, ds, 'georef', { run, get: () => s.got, error: () => s.error, set: (g) => { if (!s.busy) { s.got = g; show(); } },
        found: (g) => memory.counted(words.deviations(g.host, null) + g.links.reduce((n, l, i) => n + words.deviations(l.diagnosis, g.compare.links[i]), 0)) });
      return el;
    }
    return { card };
  });
})();
