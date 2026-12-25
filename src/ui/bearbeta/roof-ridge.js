// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tak's height given as the ridge's (P-963): the zoning plan and the drawings give how high the roof reaches, and the step takes the pitch.
 * The height is that of the roof's highest part, its thickness with it, above the storey. The pitch is found when the outline is known, and
 * the eaves' height is written in the step, as the ridge's height counts from it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/roof-ridge', ['ui/base', 'ui/basic', 'data/roof-faces'], (base, basic, roofFaces) => {
    const { h, t, i18n } = base;
    /** The shapes with one pitch, and those whose upper faces' pitch is found, from the break (P-1107). */
    const SHAPES = ['gable', 'hip', 'shed']; const BROKEN = ['gambrel', 'mansard']; const RIDGED = SHAPES.concat(BROKEN);
    /** The core's height of the eaves on a storey without walls. */
    const EAVES = 2.7;
    /** The steps after which the tops of the storey's walls are known only once they are previewed. */
    const MOVES = new Set(['extend_walls', 'delete_elements', 'transform_elements', 'copy_elements', 'array_elements', 'merge_walls', 'merge_stacked', 'clip_elements', 'edit_storey', 'merge_storeys', 'rebase_coordinates']);
    const said = (/** @type {number} */ v, /** @type {number} */ d = 2) => i18n.formatNumber(v, { maximumFractionDigits: d });
    /** @param {any} o Tak's own values */
    const on = (o) => o.by === 'ridge' && RIDGED.includes(o.shape);

    /**
     * The top of the storey's walls, where the core lays the eaves when the step gives no height, with the walls drawn since; null when
     * only a preview can tell. @param {any} plan data/ifc-step's @param {any[]} ops the steps not in the plan yet @param {string} key the storey's
     * @returns {number|null}
     */
    function eavesOf(plan, ops, key) {
      if (!plan || ops.some((op) => MOVES.has(op.tool) || (op.tool === 'edit_element' && ['height', 'base'].some((k) => op[k] !== null && op[k] !== undefined)))) return null;
      const tops = plan.outlines.filter((/** @type {any} */ x) => /^IfcWall/i.test(x.type) && Number.isFinite(x.top)).map((/** @type {any} */ x) => x.top)
        .concat(ops.filter((op) => op.tool === 'create_wall' && op.storey === key && Number(op.height) > 0).map((op) => (Number(op.base) || 0) + Number(op.height)));
      return tops.length ? Math.max(...tops) : EAVES;
    }
    /** A type's thickness in metres: the model's, or that of the layers of the step that makes it; null when neither says. @param {any} type @param {any[]} ops the change set's */
    function thicknessOf(type, ops) {
      if (!type || Number(type.width) > 0) return type ? Number(type.width) : null;
      const made = ops.find((op) => op.tool === 'define_type' && op.ref === type.ref);
      return (made && Array.isArray(made.layers) && made.layers.reduce((/** @type {number} */ sum, /** @type {any} */ l) => sum + (Number(l.thickness) || 0), 0)) || null;
    }
    /** Why a height does not go, with the one nearest that does. @param {{no?: string, at?: number, most?: number}} got data/roof-faces' @param {number} eaves */
    function refused(got, eaves) {
      if (got.no === 'corner') return t('model.edit.roof.top.err.corner');
      // Rounded the way that still goes.
      const cm = Math.round(/** @type {number} */ (got.at) * 1e6) / 1e4;
      return t('model.edit.roof.top.err.' + got.no, { m: said((got.no === 'low' ? Math.ceil(cm) : Math.floor(cm)) / 100), eaves: said(eaves), most: said(got.most || 75, 1) });
    }
    /**
     * A create_roof step with the pitch that takes its top to the ridge's height, and the eaves' height it was counted from.
     * @param {any} args @param {{ridge: number, thickness: number|null, eaves: () => number|null}} o thickness: the type's when the step leaves it to one
     * @returns {{args?: any, pitch?: number, error?: string}}
     */
    function settle(args, o) {
      const no = (/** @type {string} */ key, /** @type {any} */ values) => ({ error: t('model.edit.roof.top.err.' + key, values) });
      if (!Number.isFinite(o.ridge)) return no('none');
      const thickness = args.thickness || o.thickness; if (!(thickness > 0)) return no('type');
      const eaves = args.base === null ? o.eaves() : args.base; if (eaves === null) return no('eaves');
      const got = roofFaces.pitchFor(Object.assign({}, args, { thickness }), { ridge: o.ridge, base: eaves });
      if (got.no) return { error: refused(got, eaves) };
      // A pitch for each side has it on those that slope.
      return { args: Object.assign({}, args, args.pitches ? { pitches: args.pitches.map((/** @type {any} */ v) => (v === null ? null : got.pitch)) } : { pitch: got.pitch }, { base: eaves }), pitch: got.pitch };
    }
    /** The ridge's height above the storey of a roof the core has read, to the millimetre; null when it has several pitches over inner corners. @param {any} p get_parameters' */
    function ridgeOf(p) {
      if (!p || !RIDGED.includes(p.shape) || !(p.thickness > 0) || !Number.isFinite(p.base) || !Array.isArray(p.outline)) return null;
      if (Array.isArray(p.pitches)) { const top = roofFaces.topBySides(p); return top ? Math.round((p.base + top(1)) * 1000) / 1000 : null; }
      if (!(p.pitch > 0)) return null;
      if (BROKEN.includes(p.shape)) { const top = p.lower_pitch > 0 ? roofFaces.topOfBroken(p) : null; return top === null ? null : Math.round((p.base + top) * 1000) / 1000; }
      const rise = roofFaces.riseOf(p); if (rise === null) return null;
      return Math.round(roofFaces.topOf(rise, p.base, p.thickness, p.pitch) * 1000) / 1000;
    }
    /**
     * Ändra's Nock (P-1181): the pitch that takes a roof read to the ridge's height, or the pitches of its sides in the same measure (P-1200), counted from
     * what else the step changes of it.
     * @param {any} p get_parameters' @param {any} edit edit_element's other fields @param {number} ridge @returns {{pitch?: number, pitches?: Array<number|null>, error?: string}}
     */
    function edited(p, edit, ridge) {
      if (edit.pitch !== undefined || edit.pitches) return { error: t('element.edit.ridge.both') };
      if (Array.isArray(p.pitches)) {
        const now = Object.assign({}, p, edit); const got = roofFaces.pitchesFor(now, { ridge, base: now.base });
        return got.no ? { error: refused(got, now.base) } : { pitches: got.pitches };
      }
      const now = Object.assign({}, p, edit, { pitches: null });
      return settle(now, { ridge, thickness: null, eaves: () => null });
    }
    /**
     * What the roof's height is given as, and with the ridge its height and the pitch the last roof got. @param {any} o Tak's own values
     * @param {{pitch: () => any, number: (label: string, key: string, attr: any) => any, render: () => void}} kit
     */
    function fields(o, kit) {
      if (!RIDGED.includes(o.shape)) return [kit.pitch()];
      return [basic.select(t('model.edit.roof.by'), ['pitch', 'ridge'].map((v) => ({ value: v, label: t('model.edit.roof.by.' + v) })), o.by || 'pitch', (/** @type {string} */ v) => { o.by = v; kit.render(); }, { inline: '', title: t('model.edit.roof.by.tip'), 'data-model-tools-roof': 'by' }),
        on(o) ? kit.number(t('model.edit.roof.top'), 'top', { title: t('model.edit.roof.top.tip'), 'data-model-tools-roof': 'top' }) : kit.pitch(),
        on(o) && o.found ? h('p', { class: 'dm-muted dm-small', 'data-model-tools-roof': 'found', text: t('model.edit.roof.found', { angle: said(o.found, 1) }) }) : null];
    }
    return { SHAPES, on, eavesOf, thicknessOf, settle, ridgeOf, edited, fields };
  });
})();
