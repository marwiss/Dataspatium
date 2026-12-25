// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A type without occurrences in Objekt (P-2638): nothing in the model draws it, so it has a small file of its own, the type with what it
 * refers to cut out of the model's (data/ifc-step part), where data/type-shapes gives it one element at the origin. That element is
 * drawn in a view laid over the model's. A type with layers alone shows a sample of them; one with neither says so. The model is untouched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/object-type', ['ui/base', 'data/ifc-step', 'data/type-shapes', 'data/type-library', 'viz/model-draw', 'viz/theme'], (base, ifcStep, typeShapes, typeLibrary, modelDraw, theme) => {
    const { h, t } = base;
    /** From the front left and above, as a 3D view opens. */ const SEEN = [0.6, 0.5, 0.62];
    /**
     * @param {{host: () => HTMLElement|null, file: () => {key: string, bytes: () => Promise<Uint8Array|null>}|null, guid: (type: number) => string, parts: (type: number) => number[], log: (err: any) => void}} options
     *   its result's `origin`: the box of the shape shown in the type's own coordinates, and a place proposed for its origin drawn (P-2707); at: where steps that wait put the origin; far, see: whether it lies outside the picture, and all of it shown
     *   host: the 3D view's element; file: the file drawn; guid: a type's GlobalId; parts: the types of the parts it is made of, in every level (P-2635)
     */
    function create(options) {
      const el = h('div', { class: 'dm-object-type-view', 'data-object-type-view': '', role: 'group', 'aria-label': t('object.type.view') });
      let view = /** @type {any} */ (null); let proxyShown = 0; let shown = ''; let turn = 0; let layers = /** @type {Array<{name: string, thickness: number}>} */ ([]);
      function clear() { if (view) { view.destroy(); view = null; } shown = ''; layers = []; el.removeAttribute('data-object-type-shown'); el.remove(); }
      const say = (/** @type {string} */ text) => base.replace(el, h('p', { class: 'dm-help dm-small', role: 'status', 'data-object-type-said': '', text }));
      /** Shows a type, or null: nothing. @param {number|null} type @returns {Promise<Array<{name: string, thickness: number}>>} its layers */
      async function show(type) {
        const file = type === null ? null : options.file(); const host = options.host();
        if (type === null || !file || !host) { turn++; clear(); return []; }
        const key = file.key + '|' + type;
        if (key === shown) { if (el.parentElement !== host) { host.append(el); if (view) view.resize(); } return layers; }
        const my = ++turn; clear(); shown = key; host.append(el); say(t('object.reading'));
        try {
          const bytes = await file.bytes(); const part = bytes ? await ifcStep.part(bytes, [type].concat(options.parts(type))) : null; const read = part && part.bytes ? await ifcStep.types(part.bytes) : null; if (my !== turn) return [];
          const one = read ? read.types.find((/** @type {any} */ x) => x.guid === options.guid(type)) : null; const inside = one && options.parts(type).length ? await ifcStep.pieces(/** @type {any} */ (bytes), type) : null; if (my !== turn) return [];
          if (inside) one.pieces = inside.pieces;
          const made = one ? typeShapes.build(/** @type {any} */ (part).bytes, [Object.assign({}, one, { kind: typeLibrary.kindOf(one) })], read.shape, theme.tokens().palette) : null;
          const proxy = made ? made.proxies.get(one.guid) : undefined;
          layers = one ? (one.layers || []).map((/** @type {any} */ l) => ({ name: l.material || '', thickness: l.thickness })) : [];
          if (proxy === undefined) { say(t('object.type.noshape')); return layers; }
          base.replace(el); const drawn = await modelDraw.render(el, { bytes: /** @type {any} */ (made).bytes, visible: [proxy] });
          if (my !== turn) { drawn.destroy(); return []; }
          view = drawn; proxyShown = proxy; view.setVisible([proxy]); view.fit([proxy], SEEN); el.setAttribute('data-object-type-shown', String(type));
        } catch (err) { if (my === turn) { options.log(err); say(t('object.type.noshape')); } }
        return layers;
      }
      /** The place its steps that wait give the origin (P-2725), else its own. */ let place = /** @type {any} */ (null);
      const SELF = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
      const box = () => (view ? view.boundsAlong([proxyShown], place || SELF) : null); const mark = (/** @type {number[]|null} */ better) => { if (view) view.setOwnPlacement(place || SELF, [proxyShown], better); };
      const far = () => !!view && view.originFar([proxyShown]); const see = () => { if (view) view.fit([proxyShown], SEEN, undefined, true); };
      return { show, box, mark, far, see, at: (/** @type {any} */ frame) => { place = frame; }, el, adapter: () => (view ? view.adapter : null), destroy: () => { turn++; clear(); } };
    }
    return { create };
  });
})();
