// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The foldable section *Namnruta* of a drawing's form (ui/viz/drawing-form; P-954): the logotype, the property's designation, who has drawn
 * the sheets and who answers for them (data/title-block), the same on every sheet of the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-block', ['ui/base', 'ui/basic', 'platform/files', 'data/title-block'], (base, basic, files, blocks) => {
    const { h, t } = base;
    /**
     * `form`: id of the model, definition() whose `block` this is, text as the form's field, changed() after a change, render() and say(text).
     * @param {any} form @returns {{sections: (d: any) => HTMLElement[], load: () => Promise<void>}}
     */
    function create(form) {
      /** The section as it was drawn last: open or not, as the person left it. @type {any} */
      let last = null; let property = ''; let kept = /** @type {any} */ (null); let busy = false;
      const small = (options) => basic.button(Object.assign({ size: 'sm' }, options));
      const set = (key, v) => { const def = form.definition(); const b = Object.assign({}, def.block); if (v) b[key] = v; else delete b[key]; if (Object.keys(b).length) def.block = b; else delete def.block; };
      const put = (logo) => { set('logo', logo); form.changed(); form.render(); };
      async function choose() {
        const [file] = await files.pick({ accept: '.png,.jpg,.jpeg,.svg,.webp,.gif' }); if (!file) return;
        busy = true; form.render();
        try { const logo = await blocks.logoFrom(file); await blocks.keepLogo(logo); kept = logo; busy = false; put(logo); } catch (err) { form.say(String((err && err.message) || err)); } finally { if (busy) { busy = false; form.render(); } }
      }
      function section() {
        const b = form.definition().block || {};
        const field = (key, more = {}) => form.text(t('drawing.block.' + key), b[key], (v) => set(key, v), Object.assign({ ['data-drawing-block-' + key]: '' }, more));
        return (last = h('details', { class: 'dm-more', open: last && last.open ? true : null, 'data-drawing-section': 'block' }, h('summary', { text: t('drawing.block') }),
          h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-xs', text: t('drawing.block.about') }),
            h('div', { class: 'dm-form-grid' }, field('property', { placeholder: property, help: t(property ? 'drawing.block.property.model' : 'drawing.block.property.help', { property }) }), field('drawn'), field('responsible')),
            b.logo ? h('img', { class: 'dm-drawing-logo', src: b.logo.href, alt: t('drawing.block.logo'), 'data-drawing-block-logo': '' }) : null,
            h('div', { class: 'dm-row-wrap' },
              small({ label: t(b.logo ? 'drawing.block.logo.change' : 'drawing.block.logo.pick'), icon: 'image', title: t('drawing.block.logo.pick.tip'), loading: busy, 'data-drawing-block-pick': '', onClick: choose }),
              !b.logo && kept ? small({ label: t('drawing.block.logo.last'), icon: 'rotate-ccw', title: t('drawing.block.logo.last.tip'), 'data-drawing-block-last': '', onClick: () => put(kept) }) : null,
              b.logo ? small({ label: t('drawing.block.logo.remove'), icon: 'trash-2', title: t('drawing.block.logo.remove.tip'), 'data-drawing-block-remove': '', onClick: () => put(null) }) : null))));
      }
      /** What the model and this computer know, for the fields' hints. */
      async function load() { [property, kept] = await Promise.all([blocks.propertyOf(form.id), blocks.lastLogo()]); if (property || kept) form.render(); }
      return { sections: () => [section()], load };
    }
    return { create };
  });
})();
