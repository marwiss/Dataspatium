// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Redigera typ for a column, beam, member, footing, pipe, duct or cable type that carries a profile (P-476, P-753), beside the layered types of
 * ui/bearbeta/type-maker: its name, predefined type, profile and material in one edit_type step (P-672), on what data/ifc-step read
 * of the type (`profiled`). The elements that sweep the type's own profile follow and a strip footing keeps its top; those with a
 * shape of their own keep it. A profile that other types' elements sweep too is not changed here, as they would follow unasked.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-profile-edit', ['ui/base', 'data/steel-sections'], (base, steel) => {
    const { t, i18n } = base;
    const KINDS = ['column', 'beam', 'footing', 'member', 'pipe_segment', 'pipe_fitting', 'duct_segment', 'duct_fitting', 'cable_carrier_segment', 'cable_carrier_fitting', 'cable_segment', 'cable_fitting', 'junction_box'];
    /** Each profile's sizes, in metres. */
    const SIZES = {
      rectangle: ['x', 'y'], circle: ['radius'], rectangle_hollow: ['x', 'y', 'wall'], circle_hollow: ['radius', 'wall'],
      i: ['x', 'y', 'wall', 'flange'], u: ['x', 'y', 'wall', 'flange'], t: ['x', 'y', 'wall', 'flange'], l: ['x', 'y', 'wall'],
    };

    const numberOf = (v) => Number(String(v).replace(/\s/g, '').replace(',', '.'));
    /** The radii of a profile's corners as text, '' for none. @param {any} p the profile as read, or a step's */
    const cornersOf = (p) => Object.fromEntries((steel.CORNERS[p.kind || p.profile] || []).map((key) => [key, p[key] ? i18n.formatNumber(p[key], { useGrouping: false, maximumFractionDigits: 9 }) : '']));
    /** A type to edit from data/type-library's reading, or null for one without a profile this knows. @param {any} x */
    function editableOf(x) {
      const p = x && x.guid && KINDS.includes(x.kind) ? x.profiled : null;
      if (!p || !SIZES[p.kind]) return null;
      const material = (p.materials || []).find((m) => m.id === p.materialId);
      return { id: x.guid, kind: x.kind, name: x.name || '', predefined: x.predefinedType || '', sets: x.sets, profile: p, sizes: Object.assign({}, p.sizes), corners: cornersOf(p), section: p.name || '', material: material ? material.name : '', category: '' };
    }
    /** The change set's steps on a type read, so that the form shows it as it will be. @param {any} x @param {any} op */
    function apply(x, op) {
      if (op.tool === 'set_attributes') { for (const item of op.items || []) if (String(item.id) === x.id && item.name) x.name = item.name; return; }
      if (op.tool !== 'edit_type' || String(op.id) !== x.id) return;
      if (op.name) x.name = op.name;
      if (op.predefined_type) x.predefined = op.predefined_type;
      if (op.material) { x.material = op.material; x.category = op.material_category || ''; }
      if (!op.profile) return;
      for (const key of SIZES[x.profile.kind]) if (typeof op.profile[key] === 'number') x.sizes[key] = op.profile[key];
      x.corners = cornersOf(op.profile);
      if (op.profile.section) x.section = op.profile.section;
    }
    /** What the form changes of a type. @param {any} x */
    const formOf = (x) => ({ sizes: Object.assign({}, x.sizes), corners: Object.assign({}, x.corners), section: x.section, material: x.material, category: x.category });
    /** Why the profile cannot be changed here, or ''. @param {any} x */
    const stopOf = (x) => (x.profile.shared ? t('model.typemaker.profile.shared') : x.kind === 'footing' && x.profile.kind !== 'rectangle' ? t('model.typemaker.profile.footing') : '');

    /**
     * The step from the type as it is to the form, or an error to show. @param {any} x @param {{name: string, predefined: string, sizes: any, section: string, material: string, category: string}} edit
     * @returns {{error?: string, steps?: Array<{tool: string, args: any}>}}
     */
    function steps(x, edit) {
      const p = x.profile; const args = /** @type {any} */ ({ id: x.id });
      const renamed = edit.name !== x.name;
      if (renamed) args.name = edit.name;
      if (edit.predefined && edit.predefined !== x.predefined) args.predefined_type = edit.predefined;
      const material = edit.material.trim();
      if (material && (material !== x.material || edit.category !== x.category)) { args.material = material; if (edit.category) args.material_category = edit.category; }
      const round = Object.entries(edit.corners); const wrong = round.find(([, v]) => v !== '' && !(numberOf(v) > 0));
      if (wrong) return { error: t('element.edit.err.number', { field: t('model.edit.part.' + wrong[0]) }) };
      const sized = SIZES[p.kind].some((key) => Math.abs(edit.sizes[key] - x.sizes[key]) > 1e-9) || round.some(([key, v]) => v !== x.corners[key]);
      const section = edit.section.trim();
      if (sized || section !== x.section) {
        const stop = stopOf(x);
        if (stop) return { error: stop };
        const given = (key) => (SIZES[p.kind].includes(key) ? edit.sizes[key] : null);
        // The designation follows the type's name when they were the same.
        args.profile = { profile: p.kind, x: given('x'), y: given('y'), radius: given('radius'), wall: given('wall'), flange: given('flange'), fillet: null, section: (renamed && section === x.name ? edit.name : section) || null };
        for (const [key, v] of round) if (v !== '') args.profile[key] = numberOf(v);
      }
      return Object.keys(args).length > 1 ? { steps: [{ tool: 'edit_type', args }] } : { error: t('model.typemaker.edit.unchanged') };
    }

    /** The profile's fields: its sizes, its designation, its material and that one's category. @param {any} x @param {any} edit @param {{field: Function, category: Function}} kit type-maker's */
    function fields(x, edit, kit) {
      const p = x.profile; const footing = x.kind === 'footing'; const stop = stopOf(x);
      const label = (key) => (key === 'x' || key === 'y' ? t(`model.typemaker.${key}.${footing ? 'footing' : 'member'}`) : t('model.edit.part.' + key));
      const tip = t('model.typemaker.profile.size.tip', { n: i18n.formatNumber(p.elements.length) }) + (p.apart ? ' ' + t('model.typemaker.profile.apart', { n: p.apart }) : '');
      const off = stop ? { disabled: '' } : {};
      return SIZES[p.kind].map((key) => kit.field(label(key), edit.sizes[key], Object.assign({ step: key === 'wall' || key === 'flange' ? '0.001' : '0.01', title: stop || tip, 'data-type-maker-size': key }, off), (v) => { edit.sizes[key] = v; }, true))
        .concat(Object.keys(edit.corners).map((key) => kit.field(t('model.edit.part.' + key), edit.corners[key], Object.assign({ inputmode: 'decimal', title: stop || t(`model.edit.part.${key}.tip`), 'data-type-maker-size': key }, off), (v) => { edit.corners[key] = String(v).trim(); })))
        .concat([
          kit.field(t('model.edit.part.section'), edit.section, Object.assign({ title: stop || t('model.edit.part.section.tip'), 'data-type-maker-section': '' }, off), (v) => { edit.section = v; }),
          kit.field(t('model.typemaker.material'), edit.material, { title: t('model.typemaker.profile.material.tip'), 'data-type-maker-profile-material': '' }, (v) => { edit.material = v; }),
          kit.category(edit.category, { title: t('model.typemaker.profile.category.tip'), 'data-type-maker-profile-category': '' }, (v) => { edit.category = v; }),
        ]);
    }
    return { KINDS, SIZES, editableOf, apply, formOf, steps, fields };
  });
})();
