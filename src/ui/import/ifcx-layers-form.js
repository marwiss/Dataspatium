// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The layers of an IFCX model in Inhämta (P-253, io/importers/ifcx-layers): the files in their order, the base first, each with the
 * buttons that move it. A later file's value wins over an earlier one's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/import/ifcx-layers-form', ['ui/base', 'ui/basic', 'ui/icons', 'io/importers/ifcx-layers'], (base, basic, icons, layers) => {
    const { h, t, i18n } = base;
    /** @param {{file: File, busy?: boolean, onChange: (file: File) => void, onApart: () => void}} o @returns {HTMLElement|null} null for a file without layers */
    function create(o) {
      const list = layers.layersOf(o.file);
      if (list.length < 2) return null;
      const button = (at, by, key, icon) => basic.button({ label: t(key, { name: list[at].name }), icon, 'icon-only': true, size: 'sm', variant: 'ghost', title: t(key, { name: list[at].name }),
        disabled: o.busy || at + by < 0 || at + by >= list.length ? '' : null, ['data-ifcx-layer-' + (by < 0 ? 'up' : 'down')]: String(at), onClick: () => o.onChange(layers.moved(o.file, at, by)) });
      const names = base.apart(list.map((f) => f.name));
      return h('div', { class: 'dm-stack-sm', 'data-ifcx-layers': String(list.length) },
        h('strong', { class: 'dm-small', text: t('ifcx.layers.title', { n: list.length }) }),
        h('ul', { class: 'dm-list dm-fill' }, list.map((f, i) => h('li', { class: 'dm-list-item dm-list-item-static' }, icons.icon(i ? 'layers' : 'box', 14),
          h('span', { class: 'dm-list-main' }, h('span', { title: f.name }, names[i]), h('span', { class: 'dm-list-sub', text: i18n.formatBytes(f.size) })),
          button(i, -1, 'ifcx.layers.up', 'arrow-up'), button(i, 1, 'ifcx.layers.down', 'arrow-down')))),
        h('p', { class: 'dm-help dm-xs', text: t('ifcx.layers.help') }),
        basic.button({ label: t('ifcx.layers.apart'), icon: 'copy', size: 'sm', title: t('ifcx.layers.apart.tip'), disabled: o.busy ? '' : null, 'data-ifcx-layers-apart': '', onClick: o.onApart }));
    }
    return { create };
  });
})();
