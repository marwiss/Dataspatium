// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Objektets nollpunkt in the inspector while Objekt is shown (P-2707, data/object-origin): how its axes go, which IFC states for some kinds,
 * where the app proposes that the origin lies, how far from there it is, and that it lies far from the shape. It stops nobody.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/object-origin', ['ui/base', 'data/object-origin'], (base, origin) => {
    const { h, t, i18n, replace } = base;
    const metres = (/** @type {number} */ v) => t('object.origin.metres', { n: i18n.formatNumber(Math.round(v * 100) / 100 + 0) });
    function create() {
      const el = h('div', { class: 'dm-stack-sm', 'data-object-origin': '' });
      /**
       * Draws it anew. @param {string} cls the object's class @param {{min: number[], max: number[]}|null} box its shape's in its own coordinates
       * @param {boolean} placed whether its placement is read @returns {number[]|null} the proposed place, null when the origin lies there or none is proposed
       */
      function draw(cls, box, placed) {
        if (!placed) { replace(el, h('p', { class: 'dm-help dm-small', text: t('object.origin.unread') })); el.setAttribute('data-object-origin', ''); return null; }
        const x = origin.told(cls, box); const line = (/** @type {string} */ part, /** @type {string} */ text) => h('p', { class: 'dm-small', ['data-object-origin-' + part]: '', text });
        el.setAttribute('data-object-origin', x.kind);
        replace(el, x.far ? h('p', { class: 'dm-small', role: 'status', 'data-object-origin-far': '' }, h('dm-badge', { kind: 'warn', text: t('object.origin.far.badge') }), ' ' + t('object.origin.far', { d: metres(x.away) })) : null,
          h('p', { class: 'dm-help dm-small', text: t('object.origin.help') }),
          line('axes', t(x.stated ? 'object.origin.stated' : 'object.origin.proposed', { text: t('object.origin.axes.' + (x.stated ? x.kind : 'free')) })),
          line('place', x.stated ? t('object.origin.at.' + x.kind) : t('object.origin.proposed', { text: t('object.origin.at.' + x.kind) })),
          x.at ? line('now', x.on ? t('object.origin.on') : t('object.origin.now', { x: metres(-x.at[0]), y: metres(-x.at[1]), z: metres(-x.at[2]) })) : null);
        return x.on ? null : x.at;
      }
      return { el, draw };
    }
    return { create };
  });
})();
