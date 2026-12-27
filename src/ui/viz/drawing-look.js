// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The foldable section *Utseende* of a drawing's form (ui/viz/drawing-form; P-2833, B-412): the pens, the fill of what is cut and the texts' width, set by
 * hand or read from a drawing that lies under the model (data/drawing-look), and the same look for every drawing of the model at once. Drawn by viz/model-sheets.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-look', ['ui/base', 'ui/basic', 'data/model-drawings', 'data/datasets'], (base, basic, drawings, datasets) => {
    const { h, t } = base;
    /** `form`: id of the model, all() its drawings, changed(), render(), built() the sheet shown, choose(…) and number(…) its fields. @param {any} form @returns {{sections: (d: any) => HTMLElement[]}} */
    function create(form) {
      let open = false; let list = /** @type {Array<{item: any, name: string}>|null} */ (null); let at = 0; let busy = false; let told = /** @type {string[]} */ ([]); let toldOf = /** @type {any} */ (null);
      async function underlays() {
        list = [];
        try {
          const got = await D.ensure(['underlays'], () => D.require('data/underlays').read(form.id)); const out = [];
          for (const item of got) { const ds = await datasets.get(item.dataset); if (ds && !ds.trashed && item.kind !== 'image') out.push({ item, name: ds.name + (item.kind === 'pdf' && (item.page || 1) > 1 ? ', ' + t('drawing.look.page', { n: item.page }) : '') }); }
          list = out; if (out.length) form.render();
        } catch (err) { D.log('drawing-look', err); }
      }
      async function fetch(/** @type {any} */ d) {
        const from = (list || [])[at]; if (!from || busy) return; busy = true; told = [t('drawing.look.reading')]; toldOf = d; form.render();
        try {
          const built = form.built(); const scale = d.scale || (built && built.scale) || null;
          const got = await D.ensure(['underlays'], () => D.require('data/drawing-look').read(from.item, { scale }));
          if (got.look) d.look = got.look; if (got.text) d.text = got.text; told = [t(got.look ? 'drawing.look.done' : got.text ? 'drawing.look.text' : 'drawing.look.nothing', { name: got.from })].concat(got.notes); form.changed();
        } catch (err) { told = [err instanceof Error ? err.message : String(err)]; D.log('drawing-look', err); } finally { busy = false; form.render(); }
      }
      function section(/** @type {any} */ d) {
        const look = d.look || {};
        const set = (/** @type {any} */ change) => { d.look = drawings.lookOf(Object.assign({}, d.look, change)) || undefined; if (!d.look) delete d.look; form.changed(); form.render(); };
        const mm = (/** @type {string} */ key, /** @type {number} */ most, step = '0.01') => form.number(t('drawing.look.' + key), look[key], (/** @type {any} */ v) => set({ [key]: v }), { min: '0.05', max: String(most), step, 'data-drawing-look': key });
        const colour = (/** @type {string} */ key, /** @type {string} */ usual) => { const el = /** @type {any} */ (h('dm-input', { type: 'color', label: t('drawing.look.' + key), value: look[key] || usual, 'data-drawing-look': key })); el.addEventListener('change', () => set({ [key]: el.value === usual ? undefined : el.value })); return el; };
        const others = drawings.flat(form.all()).filter((/** @type {any} */ x) => x !== d && x.kind !== 'schedule'); const said = (/** @type {any} */ x) => JSON.stringify([x.look || null, x.text || null]); const same = others.every((/** @type {any} */ x) => said(x) === said(d));
        return h('details', { class: 'dm-more', open: open ? true : null, 'data-drawing-section': 'look', ontoggle: (/** @type {any} */ ev) => { open = ev.target.open; } }, h('summary', { text: t('drawing.look') }),
          h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-xs', text: t(list && list.length ? 'drawing.look.about' : 'drawing.look.none') }),
            list && list.length ? h('div', { class: 'dm-row-wrap' }, list.length > 1 ? basic.select(t('drawing.look.from'), list.map((x, i) => ({ value: String(i), label: x.name })), String(at), (/** @type {string} */ v) => { at = Number(v); }, { 'data-drawing-look-from': '' }) : null,
              basic.button({ label: t('drawing.look.fetch'), icon: 'scan-line', size: 'sm', title: t('drawing.look.fetch.tip', { name: (list[at] || list[0]).name }), disabled: busy, 'data-drawing-look-fetch': '', onClick: () => fetch(d) })) : null,
            toldOf === d && told.length ? h('ul', { class: 'dm-help dm-xs', role: 'status', 'data-drawing-look-told': '' }, told.map((x) => h('li', { text: x }))) : null,
            h('div', { class: 'dm-form-grid' }, mm('cut', 2), mm('open', 2), mm('seen', 2), colour('ink', '#000000'),
              form.choose(t('drawing.look.fill'), [''].concat(drawings.LOOK_FILLS).map((v) => ({ value: v, label: t('drawing.look.fill.' + (v || 'usual')) })), look.fill || '', (/** @type {string} */ v) => set({ fill: v || undefined }), { 'data-drawing-look': 'fill' }),
              look.fill === 'solid' || look.fill === 'lines' ? colour('fillColor', look.ink || '#000000') : null,
              look.fill === 'lines' ? form.number(t('drawing.look.angle'), (look.angles || [])[0], (/** @type {any} */ v) => set({ angles: v === undefined ? [] : [v].concat((look.angles || []).slice(1)) }), { min: '0', max: '179', step: '1', 'data-drawing-look': 'angle' }) : null,
              look.fill === 'lines' ? mm('spacing', 20, '0.1') : null, look.fill === 'lines' ? mm('hatch', 1) : null,
              form.number(t('drawing.look.wide'), Math.round((look.wide || 1) * 100), (/** @type {any} */ v) => set({ wide: v === undefined ? undefined : v / 100 }), { min: '50', max: '100', step: '1', 'data-drawing-look': 'wide' }),
              h('label', { class: 'dm-check' }, h('input', { type: 'checkbox', checked: look.italic ? true : null, 'data-drawing-look': 'italic', onchange: (/** @type {any} */ ev) => set({ italic: ev.target.checked }) }), h('span', { text: t('drawing.look.italic') }))),
            h('div', { class: 'dm-row-wrap' },
              others.length ? basic.button({ label: t('drawing.look.all'), icon: 'copy', size: 'sm', title: t(same ? 'drawing.look.all.same' : 'drawing.look.all.tip'), disabled: same, 'data-drawing-look-all': '',
                onClick: () => { for (const x of others) for (const key of ['look', 'text']) if (d[key]) x[key] = JSON.parse(JSON.stringify(d[key])); else delete x[key]; form.changed(); form.render(); } }) : null,
              d.look ? basic.button({ label: t('drawing.look.reset'), icon: 'rotate-ccw', size: 'sm', title: t('drawing.look.reset.tip'), 'data-drawing-look-reset': '', onClick: () => { delete d.look; delete d.text; told = []; form.changed(); form.render(); } }) : null)));
      }
      return { sections: (d) => { if (!list) void underlays(); return d.kind === 'schedule' ? [] : [section(d)]; } };
    }
    return { create };
  });
})();
