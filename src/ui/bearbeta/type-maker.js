// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ny typ under Modellera (K1, PLAN.md item 15 b, F574 a): a type of the change set made by hand, the same step as the AI's
 * (define_type in ai/write-tools). A wall, slab, roof or covering type gets its material layers, each a material, a thickness and
 * a category and a role (IFC's IfcMaterialLayerSet on the type, the role as IfcMaterialLayer.Category); a footing, column or beam
 * type gets a material and a profile (IfcMaterialProfileSet): a footing's rectangle, its width and depth, which create_footings
 * sweeps along the walls, and a column's or beam's rectangle, circle, I, U, T or L section or tube, which Balk and Pelare then take. Every kind but a roof takes its PredefinedType from its class's list (a covering type's
 * FLOORING, CEILING or CLADDING says which kind of Beklädnad offers it). The type then shows under Typ for its tool. Doors,
 * windows and curtain walls keep their types from a library or the AI for now.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-maker', ['ui/base', 'ui/basic', 'ai/model-ops'], (base, basic, modelOps) => {
    const { h, t, i18n, replace } = base;
    /** The kinds made here: with layers, and with a rectangle. */
    const LAYERED = ['wall', 'slab', 'roof', 'covering'];
    const PROFILED = ['footing', 'column', 'beam'];
    /**
     * The profiles a column or beam type may carry (define_type's profile, IFC's parameterized profiles): a rectangle, a circle, an
     * I, U or T section, an angle and the two tubes; a footing's is a rectangle. Each with the fields create_element's shape takes.
     */
    const TYPE_PROFILES = ['rectangle', 'circle', 'i', 'u', 't', 'l', 'rectangle_hollow', 'circle_hollow'];
    const ROUND = ['circle', 'circle_hollow'];
    const FLANGED = ['i', 'u', 't'];
    const CATEGORIES = (modelOps.ENUMS && modelOps.ENUMS.material_categories) || ['concrete', 'steel', 'wood', 'brick', 'block', 'gypsum', 'glass'];
    /** A layer's role (IfcMaterialLayer.Category), as define_type takes it: load-bearing, insulation, inner or outer finish. */
    const ROLES = (modelOps.ENUMS && modelOps.ENUMS.layer_roles) || ['load_bearing', 'insulation', 'inner_finish', 'outer_finish'];
    /**
     * The PredefinedTypes offered per kind: the values of the type class's enumeration in IFC4 and IFC4X3 that the core's define_type
     * takes (without USERDEFINED, which needs a name of its own, and the deprecated STANDARD and POLYGONAL of a wall); none chosen is
     * the core's default (NOTDEFINED, FLOOR for a slab). A roof type is always ROOF, so it has none to choose.
     */
    const PREDEFINED = {
      wall: ['SOLIDWALL', 'PARTITIONING', 'ELEMENTEDWALL', 'SHEAR', 'PARAPET', 'PLUMBINGWALL', 'MOVABLE'],
      slab: ['FLOOR', 'BASESLAB', 'LANDING'],
      covering: ['FLOORING', 'CEILING', 'CLADDING', 'ROOFING', 'INSULATION', 'MEMBRANE', 'MOLDING', 'SKIRTINGBOARD', 'SLEEVING', 'WRAPPING'],
      footing: ['STRIP_FOOTING', 'PAD_FOOTING', 'PILE_CAP', 'FOOTING_BEAM', 'CAISSON_FOUNDATION'],
      column: ['COLUMN', 'PILASTER'],
      beam: ['BEAM', 'JOIST', 'LINTEL', 'HOLLOWCORE', 'SPANDREL', 'T_BEAM'],
    };

    /**
     * The form. `add(tool, args)` puts a step in the change set and returns its result ({ref} or {error}); `onMade(kind, ref)` is
     * told the type made, so that Typ can choose it; `kind()` is the kind the tool in use makes, which the form starts with.
     * @param {{add: (tool: string, args: any) => any, onMade?: (kind: string, ref: string) => void, kind?: () => string}} options
     */
    function create(options) {
      const el = h('div', { class: 'dm-stack-sm', 'data-type-maker': '' });
      const start = options.kind && [...LAYERED, ...PROFILED].includes(options.kind()) ? options.kind() : 'wall';
      const s = { kind: start, name: '', predefined: '', layers: [{ material: '', thickness: 0.2, category: '', role: '' }], material: '', category: '', x: 0.6, y: 0.4, profile: 'rectangle', radius: 0.15, wall: 0.01, flange: 0.015, section: '', error: '' };
      const field = (label, value, attr, onSet, number = false) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value: String(value), inline: '' }, number ? { type: 'number', step: '0.01', min: '0.001' } : {}, attr)));
        input.addEventListener('change', () => {
          if (!number) { onSet(String(input.value || '')); return; }
          const v = Number(input.value);
          if (Number.isFinite(v) && v > 0) onSet(v);
        });
        return input;
      };
      /** A layer's role: none, or one of ROLES. */
      const role = (value, attr, onSet) => basic.select(t('model.typemaker.role'), [{ value: '', label: t('model.typemaker.role.none') }].concat(ROLES.map((r) => ({ value: r, label: t('model.typemaker.role.' + r) }))), value, onSet, Object.assign({ inline: '', title: t('model.typemaker.role.tip') }, attr));
      const category = (value, attr, onSet) => basic.select(t('model.typemaker.category'), [{ value: '', label: t('model.edit.props.unset') }].concat(CATEGORIES.map((c) => ({ value: c, label: t('element.edit.category.' + c) }))), value, onSet, Object.assign({ inline: '' }, attr));
      /** The step's arguments, or an error to show. */
      function args() {
        const name = s.name.trim();
        if (!name) return { error: t('model.typemaker.noname') };
        const out = { kind: s.kind, name, layers: null, predefined_type: PREDEFINED[s.kind] && PREDEFINED[s.kind].includes(s.predefined) ? s.predefined : null, material: null, material_category: null, profile: null };
        if (LAYERED.includes(s.kind)) {
          if (s.layers.some((l) => !l.material.trim())) return { error: t('model.typemaker.nomaterial') };
          out.layers = s.layers.map((l) => ({ material: l.material.trim(), thickness: l.thickness, category: l.category || null, role: l.role || null }));
        } else {
          out.material = s.material.trim() || null;
          out.material_category = out.material && s.category ? s.category : null;
          // A column's or a beam's profile with every key, the fields of its kind given and the rest null (define_type).
          const pr = s.kind === 'footing' ? 'rectangle' : s.profile;
          const round = ROUND.includes(pr);
          out.profile = s.kind === 'footing' ? { profile: 'rectangle', x: s.x, y: s.y }
            : { profile: pr, x: round ? null : s.x, y: round ? null : s.y, radius: round ? s.radius : null, wall: pr === 'rectangle' || pr === 'circle' ? null : s.wall,
              flange: FLANGED.includes(pr) ? s.flange : null, fillet: null, section: s.section.trim() || null };
        }
        return { args: out };
      }
      function make() {
        const got = args();
        if (got.error) { s.error = got.error; render(); return; }
        const out = options.add('define_type', got.args) || {};
        if (out.error) { s.error = String(out.error); render(); return; }
        s.error = ''; s.name = '';
        if (out.ref && options.onMade) options.onMade(s.kind, String(out.ref));
        render();
      }
      /**
       * The profile's fields: a footing's width and depth; a column's or beam's kind of profile, its sizes (x by y, or the radius), the
       * wall of a section or a tube, the flanges of an I, U or T, and its designation.
       */
      function profileFields() {
        const footing = s.kind === 'footing';
        const pr = footing ? 'rectangle' : s.profile;
        const size = (key, attr) => field(t('model.edit.part.' + key), s[key], attr, (v) => { s[key] = v; }, true);
        return [
          footing ? null : basic.select(t('model.edit.part.profile'), TYPE_PROFILES.map((v) => ({ value: v, label: t('model.edit.part.profile.' + v) })), pr, (v) => { s.profile = v; render(); }, { inline: '', title: t('model.typemaker.profile.tip'), 'data-type-maker-profile': '' }),
          ...(ROUND.includes(pr) ? [size('radius', { 'data-type-maker-radius': '' })]
            : [field(t('model.typemaker.x.' + (footing ? 'footing' : 'member')), s.x, { 'data-type-maker-x': '' }, (v) => { s.x = v; }, true),
              field(t('model.typemaker.y.' + (footing ? 'footing' : 'member')), s.y, { 'data-type-maker-y': '' }, (v) => { s.y = v; }, true)]),
          pr === 'rectangle' || pr === 'circle' ? null : size('wall', { step: '0.001', 'data-type-maker-wall': '' }),
          FLANGED.includes(pr) ? size('flange', { step: '0.001', 'data-type-maker-flange': '' }) : null,
          footing ? null : field(t('model.edit.part.section'), s.section, { title: t('model.edit.part.section.tip'), 'data-type-maker-section': '' }, (v) => { s.section = v; }),
        ].filter(Boolean);
      }
      function render() {
        const layered = LAYERED.includes(s.kind);
        const total = s.layers.reduce((sum, l) => sum + l.thickness, 0);
        replace(el,
          h('h4', { text: t('model.typemaker.open') }),
          h('div', { class: 'dm-row-wrap' },
            basic.select(t('model.typemaker.kind'), [...LAYERED, ...PROFILED].map((k) => ({ value: k, label: t('ai.change.type.' + k) })), s.kind, (v) => { s.kind = v; s.predefined = ''; s.error = ''; render(); }, { inline: '', 'data-type-maker-kind': '' }),
            field(t('model.typemaker.name'), s.name, { 'data-type-maker-name': '' }, (v) => { s.name = v; }),
            PREDEFINED[s.kind] ? basic.select(t('model.typemaker.predefined'), [{ value: '', label: t('model.typemaker.predefined.none') }].concat(PREDEFINED[s.kind].map((v) => ({ value: v, label: t('model.typemaker.predefined.' + v) }))), s.predefined, (v) => { s.predefined = v; }, { inline: '', title: t('model.typemaker.predefined.tip'), 'data-type-maker-predefined': '' }) : null),
          ...(layered ? s.layers.map((l, i) => h('div', { class: 'dm-row-wrap', 'data-type-maker-layer': String(i) },
            field(t('model.typemaker.material'), l.material, { 'data-type-maker-layer-material': String(i) }, (v) => { l.material = v; }),
            field(t('model.typemaker.thickness'), l.thickness, { 'data-type-maker-layer-thickness': String(i) }, (v) => { l.thickness = v; render(); }, true),
            category(l.category, { 'data-type-maker-layer-category': String(i) }, (v) => { l.category = v; }),
            role(l.role, { 'data-type-maker-layer-role': String(i) }, (v) => { l.role = v; }),
            s.layers.length > 1 ? basic.button({ icon: 'x', size: 'sm', variant: 'ghost', title: t('model.typemaker.layer.remove'), 'aria-label': t('model.typemaker.layer.remove'), 'data-type-maker-layer-remove': String(i), onClick: () => { s.layers.splice(i, 1); render(); } }) : null)) : [
            h('div', { class: 'dm-row-wrap' },
              field(t('model.typemaker.material'), s.material, { 'data-type-maker-material': '' }, (v) => { s.material = v; }),
              category(s.category, { 'data-type-maker-category': '' }, (v) => { s.category = v; }),
              ...profileFields())]),
          h('div', { class: 'dm-row-wrap' },
            layered ? basic.button({ label: t('model.typemaker.layer.add'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('model.typemaker.layer.add.tip'), 'data-type-maker-layer-add': '', onClick: () => { s.layers.push({ material: '', thickness: 0.1, category: '', role: '' }); render(); } }) : null,
            basic.button({ label: t('model.typemaker.make'), icon: 'check', size: 'sm', title: t('model.typemaker.make.tip'), 'data-type-maker-make': '', onClick: make }),
            layered ? h('span', { class: 'dm-help dm-xs', 'data-type-maker-total': '', text: t('model.typemaker.total', { thickness: i18n.formatNumber(Math.round(total * 10000) / 10000) }) }) : null),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-type-maker-error': '', text: s.error }) : null);
      }
      render();
      return { el, state: s, render };
    }
    return { create, LAYERED, PROFILED, PREDEFINED, ROLES };
  });
})();
