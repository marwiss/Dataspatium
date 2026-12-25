// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Placera typ (P-2635), one of ui/bearbeta/build-tools' tools: a type of the model, or one that the change set makes, set out where one
 * clicks, one occurrence a click (create_element without a shape, core 1.133.0). A type made of parts gets all of them, each an occurrence
 * of its own type. What is to come follows the pointer (data/type-pieces). Doors and windows go in a wall with their own tools, and types of
 * layers or a profile are drawn with theirs.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-place', ['ui/base', 'ui/basic', 'data/type-pieces', 'data/draft-moves'], (base, basic, pieces, moves) => {
    const { t, i18n } = base;
    /** Whether a type is set out by a click, and not by a tool that draws its line or takes its wall. @param {any} x options.placeTypes' */
    const loose = (x) => !!x && !['door', 'window'].includes(String(x.kind || '')) && !/^Ifc(Stair|Ramp|CurtainWall|Space|SpatialZone)$/.test(x.cls);
    const typed = (/** @type {any} */ v) => { const x = String(v === null || v === undefined ? '' : v).replace(/\s/g, '').replace(',', '.'); return x === '' ? null : Number(x); };

    /** @param {any} kit build-tools' */
    function create(kit) {
      const { s } = kit; const st = { type: '', z: '', rotation: 0, name: '' };
      const all = () => (kit.options.placeTypes ? kit.options.placeTypes() || [] : []).filter(loose);
      const opsNow = () => (kit.options.ops ? kit.options.ops() || [] : []);
      const chosen = () => { const list = all(); return list.find((/** @type {any} */ x) => String(x.ref) === st.type) || list[0] || null; };
      /** The type's blocks at its own origin, kept while the type, its shape and the steps are the same. @type {{key: string, blocks: any[], anchor: number[]}} */ let held = { key: '', blocks: [], anchor: [0, 0] };
      /** @param {any} x */
      function shapeOf(x) {
        const ops = opsNow(); const key = [x.ref, x.blocks ? x.blocks.length : '-', x.step ? ops.length : 0].join('|'); if (held.key === key) return held;
        const blocks = moves.blocksOfType(x.step ? ops : [], all(), x);
        held = { key, blocks, anchor: pieces.anchorOf(blocks) }; return held;
      }
      /** The height over the storey: the one typed, else that of the type's first occurrence. @param {any} x */
      const height = (x) => { const own = typed(st.z); return own !== null && Number.isFinite(own) ? own : Number(x.seat) || 0; };
      /** One occurrence with the type's own point at q. @param {number[]} q */
      function place(q) {
        const x = chosen(); if (!x) { s.error = t('model.edit.placetype.none'); return; }
        const at = pieces.originFor(q, shapeOf(x).anchor, st.rotation);
        if (kit.add('create_element', { storey: kit.storeyArg(), ifc_class: x.cls, name: st.name.trim() || x.name, type: x.ref, at, z: height(x), rotation: st.rotation || 0, shape: null })) s.drawn.push(q);
      }
      /** The outlines of the parts at the pointer, and the turn when there is one. */
      function sketch() {
        const x = chosen(); if (!x || !s.hover) return [];
        const got = shapeOf(x); const at = pieces.originFor(s.hover, got.anchor, st.rotation); const ref = 'x';
        return pieces.stepsOf({ ref, at, z: 0, rotation: st.rotation, ifc_class: x.cls }, got.blocks).map((op) => ({ pts: op.shape.outline.concat([op.shape.outline[0]]) }));
      }
      const attr = (/** @type {string} */ key, /** @type {any} */ more = {}) => Object.assign({ title: t(`model.edit.placetype.${key}.tip`), 'data-model-tools-build': 'placetype.' + key }, more);
      const label = (/** @type {any} */ x) => [x.name || x.ref, D.require('ui/thing-words').classWord(x.cls), x.parts ? t('model.whole.count', { n: i18n.formatNumber(x.parts) }) : ''].filter(Boolean).join(' · ');
      /** @returns {any[]} */
      function fields() {
        const list = all(); const x = chosen();
        if (!x) return [base.h('span', { class: 'dm-help dm-xs', 'data-model-tools-build': 'placetype.none', text: t('model.edit.placetype.none') })];
        st.type = String(x.ref); if (kit.options.readBlocks && !x.blocks) kit.options.readBlocks(x);
        return [basic.select(t('model.edit.placetype.type'), list.map((/** @type {any} */ y) => ({ value: String(y.ref), label: label(y) })), st.type, (/** @type {string} */ v) => { st.type = v; kit.render(); }, Object.assign({ inline: '' }, attr('type'))),
          kit.optionalNumber(t('model.edit.placetype.z'), st, 'z', attr('z', { placeholder: i18n.formatNumber(Number(x.seat) || 0) })), kit.num(t('model.edit.placetype.rotation'), st.rotation, attr('rotation', { step: '15' }), (/** @type {number} */ v) => { st.rotation = v; }, 'signed'),
          kit.textField(t('model.edit.part.name'), st, 'name', attr('name', { placeholder: x.name || '' }))];
      }
      /** The type that the next clicks set out, by its GlobalId or its step's ref. @param {string} ref */
      function choose(ref) { st.type = String(ref); }
      return { state: st, place, sketch, fields, choose, step: () => (chosen() ? 'model.edit.placetype.pick' : 'model.edit.placetype.none'), choices: () => { const x = chosen(); return x ? [x.name || ''] : []; } };
    }
    return { create, loose };
  });
})();
