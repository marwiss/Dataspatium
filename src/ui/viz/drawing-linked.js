// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The foldable section *Länkade modeller* of a drawing's form (ui/viz/drawing-form; P-952): for each model linked to this one whether
 * the drawing shows it, as the model itself or thin in grey, and the same choice for every drawing at once. Drawn by viz/sheet-links.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-linked', ['ui/base', 'ui/basic', 'data/model-drawings', 'data/datasets'], (base, basic, drawings, datasets) => {
    const { h, t } = base;
    /** `form`: id of the model, all() its drawings, changed(), render(), say(text). @param {any} form @returns {{sections: (d: any) => HTMLElement[]}} */
    function create(form) {
      let open = false; /** @type {Array<{id: string, name: string}>|null} */ let files = null;
      async function read() {
        files = [];
        try {
          const links = await D.ensure(['kontrollera'], () => D.require('data/model-links')); const got = [];
          for (const id of await links.read(form.id)) { const meta = await datasets.get(id); if (meta && !meta.trashed) got.push({ id, name: meta.name }); }
          files = got; if (got.length) form.render();
        } catch (err) { D.log('drawing-linked', err); }
      }
      function section(d) {
        const set = (id, v) => { const next = Object.assign({}, d.linked, { [id]: v }); if (!v) delete next[id]; if (Object.keys(next).length) d.linked = next; else delete d.linked; form.changed(); };
        const others = drawings.flat(form.all()).filter((x) => x !== d); const said = (x) => JSON.stringify(Object.entries(x.linked || {}).sort()); const same = others.every((x) => said(x) === said(d));
        return h('details', { class: 'dm-more', open: open ? true : null, 'data-drawing-section': 'linked', ontoggle: (ev) => { open = ev.target.open; } }, h('summary', { text: t('drawing.linked') }),
          h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-xs', text: t('drawing.linked.about') }),
            h('div', { class: 'dm-form-grid' }, (files || []).map((f) => basic.select(f.name, ['', 'grey', 'full'].map((v) => ({ value: v, label: t('drawing.linked.' + (v || 'none')) })), (d.linked || {})[f.id] || '', (v) => { set(f.id, v); form.render(); }, { 'data-drawing-linked': f.id }))),
            others.length ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('drawing.linked.all'), icon: 'copy', size: 'sm', title: t(same ? 'drawing.linked.all.same' : 'drawing.linked.all.tip'), disabled: same, 'data-drawing-linked-all': '',
              onClick: () => { for (const x of others) if (d.linked) x.linked = Object.assign({}, d.linked); else delete x.linked; form.changed(); form.render(); } })) : null));
      }
      return { sections: (d) => { if (!files) { void read(); return []; } return d.kind === 'schedule' || !files.length ? [] : [section(d)]; } };
    }
    return { create };
  });
})();
