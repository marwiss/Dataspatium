// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ny typ's doors, windows and curtain walls (P-475, define_type's kinds door, window and curtain_wall): the fields and the step's
 * arguments, which ui/bearbeta/type-maker shows as it does its own kinds.
 *
 * - A door type has its operation (IfcDoorType.OperationType), a window type its partitioning (IfcWindowType.PartitioningType), and
 *   both their size, the lining's depth and a material; the core draws their lining and panels from these.
 *   A door type may also have a light above its leaf, a threshold and casings (P-967, EXTRAS), which Ändra's Karm och bågar shares.
 * - A curtain wall type has its frame's material, its panels' glass, the mullions' width and depth, the transoms' where they differ
 *   and the panels' thickness; its PredefinedType is always NOTDEFINED.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-fills', ['ui/base', 'ui/basic', 'ai/model-ops'], (base, basic, modelOps) => {
    const { t, i18n } = base;
    const KINDS = ['door', 'window', 'curtain_wall'];
    const ENUMS = modelOps.ENUMS || {};
    /** A door type's light above, threshold, gap under the leaf and casings: the measure that says it is there, and the one that may be left to the core. */
    const EXTRAS = [['transom_offset', 'transom_thickness'], ['threshold_thickness', 'threshold_depth'], ['leaf_gap'], ['casing_thickness', 'casing_depth']];
    /**
     * What edit_fill_type gets for the light, the threshold, the gap and the casings: only what differs from the type; one emptied is taken away.
     * @param {any} values the texts by key @param {any} now the type's, null for what it lacks @param {(raw: string) => number} read
     * @returns {{args: any, bad: string}} bad: the key whose text is no measure
     */
    function extraChange(values, now, read) {
      const args = /** @type {any} */ ({}); const raw = (/** @type {string} */ k) => String(values[k] === undefined ? '' : values[k]).trim(); const had = (/** @type {string} */ k) => typeof now[k] === 'number';
      const differs = (/** @type {string} */ k, /** @type {number} */ v) => !had(k) || Math.abs(now[k] - v) > 1e-9;
      for (const [main, more] of EXTRAS) {
        const v = raw(main) ? read(raw(main)) : 0;
        if (!Number.isFinite(v) || v < 0) return { args, bad: main };
        if (!v) { if (had(main) ? now[main] > 0 : (main === 'threshold_thickness' || main === 'leaf_gap') && raw(main)) args[main === 'transom_offset' ? more : main] = 0; continue; }
        if (differs(main, v)) args[main] = v;
        if (!more) continue;
        const w = raw(more) ? read(raw(more)) : null;
        if (w !== null && !(w > 0)) return { args, bad: more };
        if (w !== null && differs(more, w)) args[more] = w;
      }
      return { args, bad: '' };
    }
    /** The choice each fill has: its key in define_type and its values. */
    const CHOICES = { door: ['operation', ENUMS.door_operations || ['SINGLE_SWING_LEFT', 'SINGLE_SWING_RIGHT']], window: ['partitioning', ENUMS.window_partitions || ['SINGLE_PANEL']] };
    /** The PredefinedTypes offered, those IFC4 and IFC4X3 share; a curtain wall type has none to choose. */
    const PREDEFINED = { door: ['DOOR', 'GATE', 'TRAPDOOR'], window: ['WINDOW', 'SKYLIGHT', 'LIGHTDOME'] };
    /** The sizes in metres each kind starts from: the core's own. */
    const SIZES = {
      door: { width: 0.9, height: 2.1, lining_depth: 0.05, transom_offset: '', transom_thickness: '', threshold_thickness: '', threshold_depth: '', leaf_gap: '', casing_thickness: '', casing_depth: '' }, window: { width: 1.2, height: 1.2, lining_depth: 0.05 },
      curtain_wall: { member_width: 0.05, member_depth: 0.15, transom_width: '', transom_depth: '', panel_thickness: 0.03 },
    };
    const start = () => ({ door: Object.assign({ operation: 'SINGLE_SWING_LEFT' }, SIZES.door), window: Object.assign({ partitioning: 'SINGLE_PANEL' }, SIZES.window), curtain_wall: Object.assign({ panel_material: '' }, SIZES.curtain_wall) });
    const label = (key) => (i18n.has(key) ? t(key) : key.split('.').pop());

    /**
     * The fields of a kind. `field` and `optional` are type-maker's number fields, the second one that may stay empty.
     * @param {string} kind @param {any} state start()'s @param {{field: Function, optional: Function, text: Function}} kit
     */
    function fields(kind, state, kit) {
      const o = state[kind]; const own = CHOICES[kind];
      const attr = (key, more) => Object.assign({ title: t(`model.typemaker.fill.${key}.tip`), 'data-type-maker-fill': key }, more || {});
      const size = (key) => kit.field(t('model.typemaker.fill.' + key), o[key], attr(key, { step: '0.01' }), (v) => { o[key] = v; }, true);
      if (own) {
        const [key, values] = own;
        return [basic.select(t('element.edit.fill.' + key), values.map((v) => ({ value: v, label: label(`model.typemaker.${key}.${v}`) })), o[key], (v) => { o[key] = v; }, { inline: '', title: t('element.edit.fill.' + key + '.tip'), 'data-type-maker-fill': key }),
          size('width'), size('height'), size('lining_depth'),
          ...(kind === 'door' ? EXTRAS.flat().map((k) => kit.optional(t('element.edit.fill.' + k), o[k], { title: t(`element.edit.fill.${k}.tip`), 'data-type-maker-fill': k }, (/** @type {any} */ v) => { o[k] = v; }, k === 'threshold_thickness' || k === 'leaf_gap')) : [])];
      }
      return [kit.text(t('model.typemaker.fill.panel_material'), o.panel_material, attr('panel_material'), (v) => { o.panel_material = v; }), size('member_width'), size('member_depth'),
        ...['transom_width', 'transom_depth'].map((key) => kit.optional(t('model.typemaker.fill.' + key), o[key], attr(key), (v) => { o[key] = v; })), size('panel_thickness')];
    }
    /** The kind's own arguments for define_type. @param {string} kind @param {any} state */
    function args(kind, state) {
      const o = state[kind];
      if (kind !== 'curtain_wall') return Object.assign({ [CHOICES[kind][0]]: o[CHOICES[kind][0]], width: o.width, height: o.height, lining_depth: o.lining_depth }, kind === 'door' ? Object.fromEntries(EXTRAS.flat().filter((k) => o[k] !== '').map((k) => [k, o[k]])) : null);
      const free = (v) => (v === '' ? null : v);
      return { panel_material: o.panel_material.trim() || null, member_width: o.member_width, member_depth: o.member_depth, transom_width: free(o.transom_width), transom_depth: free(o.transom_depth), panel_thickness: o.panel_thickness };
    }
    return { KINDS, EXTRAS, PREDEFINED, CHOICES, extraChange, start, fields, args };
  });
})();
