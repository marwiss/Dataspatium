// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Objektets nollpunkt in the inspector while Objekt is shown (P-2707, data/object-origin): how its axes go, which IFC states for some kinds,
 * where the app puts the origin and how far from there it lies. It is only said here, where the object is opened: it is no fault.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/object-origin', ['ui/base', 'data/object-origin'], (base, origin) => {
    const { h, t, i18n, replace } = base;
    const metres = (/** @type {number} */ v) => t('object.origin.metres', { n: i18n.formatNumber(Math.round(v * 1000) / 1000 + 0) });
    function create() {
      const el = h('div', { class: 'dm-stack-sm', 'data-object-origin': '' });
      /**
       * Draws it anew. @param {string} cls the object's class @param {{min: number[], max: number[]}|null} box its shape's in its own coordinates
       * @param {{overall?: number[]|null, axis?: number[]|null, up?: number[]|null}|null} known what the file says of it, null when its placement is not read
       * @returns {number[]|null} the place the app gives it, null when the origin lies there or none can be told
       */
      function draw(cls, box, known) {
        if (!known) { replace(el, h('p', { class: 'dm-help dm-small', text: t('object.origin.unread') })); el.setAttribute('data-object-origin', ''); return null; }
        const x = origin.told(cls, box, known, known.up || null); const line = (/** @type {string} */ part, /** @type {string} */ text) => h('p', { class: 'dm-small', ['data-object-origin-' + part]: '', text });
        const place = t('object.origin.at.' + x.kind); el.setAttribute('data-object-origin', x.kind); const off = !!x.at && !x.on;
        const now = !x.at ? t('object.origin.place', { place }) : x.on ? t('object.origin.on', { place }) : t('object.origin.now', { d: metres(x.away), place, x: metres(x.at[0]), y: metres(x.at[1]), z: metres(x.at[2]) });
        replace(el, line('now', now), x.sure ? null : line('unsure', t('object.origin.unsure')), off && x.stated ? line('fixed', t('object.origin.fixed.' + x.kind)) : null,
          line('axes', t(x.stated ? 'object.origin.stated' : 'object.origin.proposed', { text: t('object.origin.axes.' + (x.stated ? x.kind : 'free')) })),
          x.leans >= 0.05 ? line('leans', t('object.origin.leans', { n: i18n.formatNumber(Math.round(x.leans * 10) / 10) })) : null,
          h('p', { class: 'dm-help dm-small', text: t('object.origin.help') }));
        return off ? x.at : null;
      }
      return { el, draw };
    }
    return { create };
  });
})();
