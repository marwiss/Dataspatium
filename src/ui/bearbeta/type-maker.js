// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ny typ under Modellera (K1, PLAN.md item 15 b, F574 a): a type of the change set made by hand, the same step as the AI's
 * (define_type in ai/write-tools). A wall, slab, roof or covering type gets its material layers, each a material, a thickness and
 * a category and a role (IFC's IfcMaterialLayerSet on the type, the role as IfcMaterialLayer.Category); a footing, column or beam
 * type gets a material and a profile (IfcMaterialProfileSet), and so do a member's, a pipe's, a duct's and a cable's (P-753): a footing's rectangle, its width and depth, which create_footings
 * sweeps along the walls, and a column's or beam's rectangle, circle, I, U, T or L section or tube, which Balk and Pelare then take. Every kind but a roof takes its PredefinedType from its class's list (a covering type's
 * FLOORING, CEILING or CLADDING says which kind of Beklädnad offers it). Doors, windows and curtain walls have fields of their own
 * (ui/bearbeta/type-fills, P-475). The type then shows under Typ for its tool.
 *
 * Redigera typ (gap 51, ifc-model-ops 1.43.0) changes a layered type that exists, as Bonsai does: a wall, slab, roof or covering
 * type of the model (read with data/type-library from the file, the layers with their materials' categories and their roles) or of
 * the change set (its define_type step), shown with the change set's edit_type steps applied. Its name, PredefinedType and layers
 * are changed in the same rows as Ny typ, and Spara puts one edit_type step in the change set with only what differs. A column,
 * beam or footing type of the model with a profile has its own fields and steps (ui/bearbeta/type-profile-edit, P-476).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-maker', ['ui/base', 'ui/basic', 'ai/model-ops', 'ui/bearbeta/type-fills', 'ui/bearbeta/type-profile-edit', 'ui/bearbeta/layer-paste', 'ui/bearbeta/type-copy', 'ui/bearbeta/type-twin', 'ui/bearbeta/ready-sizes', 'data/steel-sections', 'data/measure-text', 'ui/bearbeta/measure-input', 'ai/core-words'], (base, basic, modelOps, fills, profiles, layerPaste, typeCopy, typeTwin, readySizes, steel, measureText, measureInput, coreWords) => {
    const { h, t, i18n, replace } = base;
    /** The kinds made here: with layers, and with a rectangle. */
    const LAYERED = ['wall', 'slab', 'roof', 'covering'];
    const FRAME = ['column', 'beam', 'member'];
    /** The kinds of pipes, ducts and cables (core 1.62.0), each with the profile it starts on; a fitting has one only when it is wanted. */
    const RUNS = {
      pipe_segment: { profile: 'circle_hollow', radius: 0.025, wall: 0.002 }, pipe_fitting: { profile: '', radius: 0.025, wall: 0.002 },
      duct_segment: { profile: 'circle_hollow', radius: 0.1, wall: 0.001 }, duct_fitting: { profile: '', radius: 0.1, wall: 0.001 },
      cable_carrier_segment: { profile: 'rectangle_hollow', x: 0.3, y: 0.06, wall: 0.0015 }, cable_carrier_fitting: { profile: '', x: 0.3, y: 0.06, wall: 0.0015 },
      cable_segment: { profile: 'circle', radius: 0.01 }, cable_fitting: { profile: '', radius: 0.01 }, junction_box: { profile: '', x: 0.08, y: 0.08, wall: 0.002 },
    };
    /** A conduit is a tube, unlike the other cable carriers. */
    const CONDUIT = { profile: 'circle_hollow', radius: 0.01, wall: 0.0015 };
    const RUN_PROFILES = ['circle_hollow', 'circle', 'rectangle_hollow', 'rectangle'];
    const PROFILED = ['footing', ...FRAME, ...Object.keys(RUNS)];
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
     * takes (without USERDEFINED, which needs a name of its own; a wall's go by the file's schema, `wallKinds`); none chosen is
     * the core's default (NOTDEFINED, FLOOR for a slab). A roof type is always ROOF, so it has none to choose.
     */
    /** IfcMaterialLayer.Category as files spell it (letters only, lower case), and the role define_type gives it. */
    const OWN = 'own';
    const ROLE_OF = { loadbearing: 'load_bearing', insulation: 'insulation', innerfinish: 'inner_finish', outerfinish: 'outer_finish' };
    const PREDEFINED = {
      wall: ['SOLIDWALL', 'PARTITIONING', 'ELEMENTEDWALL', 'SHEAR', 'PARAPET', 'PLUMBINGWALL', 'MOVABLE'],
      slab: ['FLOOR', 'BASESLAB', 'LANDING'],
      covering: ['FLOORING', 'CEILING', 'CLADDING', 'ROOFING', 'INSULATION', 'MEMBRANE', 'MOLDING', 'SKIRTINGBOARD', 'SLEEVING', 'WRAPPING'],
      footing: ['STRIP_FOOTING', 'PAD_FOOTING', 'PILE_CAP', 'FOOTING_BEAM', 'CAISSON_FOUNDATION'],
      column: ['COLUMN', 'PILASTER'],
      beam: ['BEAM', 'JOIST', 'LINTEL', 'HOLLOWCORE', 'SPANDREL', 'T_BEAM'],
      member: ['STUD', 'PLATE', 'POST', 'RAFTER', 'PURLIN', 'BRACE', 'STRUT', 'CHORD', 'COLLAR', 'MULLION', 'STRINGER', 'MEMBER'],
      pipe_segment: ['RIGIDSEGMENT', 'FLEXIBLESEGMENT', 'CULVERT', 'GUTTER', 'SPOOL'],
      pipe_fitting: ['BEND', 'CONNECTOR', 'ENTRY', 'EXIT', 'JUNCTION', 'OBSTRUCTION', 'TRANSITION'],
      duct_segment: ['RIGIDSEGMENT', 'FLEXIBLESEGMENT'],
      duct_fitting: ['BEND', 'CONNECTOR', 'ENTRY', 'EXIT', 'JUNCTION', 'OBSTRUCTION', 'TRANSITION'],
      cable_carrier_segment: ['CABLETRAYSEGMENT', 'CABLELADDERSEGMENT', 'CABLETRUNKINGSEGMENT', 'CONDUITSEGMENT'],
      cable_carrier_fitting: ['BEND', 'CROSS', 'REDUCER', 'TEE'],
      cable_segment: ['CABLESEGMENT', 'CONDUCTORSEGMENT', 'CORESEGMENT', 'BUSBARSEGMENT'],
      cable_fitting: ['CONNECTOR', 'ENTRY', 'EXIT', 'JUNCTION', 'TRANSITION'],
      junction_box: ['DATA', 'POWER'],
      ...fills.PREDEFINED,
    };
    /** Every kind Ny typ makes, in the order of its list. */
    const KINDS = [...LAYERED, ...PROFILED, ...fills.KINDS];

    /**
     * A layer's role read from a file, as define_type takes it: LoadBearing, Insulation, Inner finish and Outer finish (IFC4X3), and
     * IFC4's Finish, which is either side and is written back as Finish whichever is chosen: a slab type's inner, else the first
     * half's outer and the rest's inner (a wall from its outside, a roof and a covering from the top or outer face). A role another
     * program wrote (Structure, Membrane …) is OWN, which keeps the file's text (P-519); a layer without one has none.
     * @param {any} raw @param {number} i @param {number} n @param {string} kind @returns {string}
     */
    function roleOf(raw, i, n, kind) {
      const key = String(raw || '').toLowerCase().replace(/[^a-z]/g, '');
      if (ROLE_OF[key]) return ROLE_OF[key];
      if (key !== 'finish') return String(raw || '').trim() ? OWN : '';
      return kind !== 'slab' && i < n / 2 ? 'outer_finish' : 'inner_finish';
    }
    /**
     * A layered type to edit, from data/type-library's reading of the model (its GlobalId the id): the layers in define_type's order
     * (a roof type's set lies from the bottom up, so it is turned), the material's category when it is one of CATEGORIES, and the
     * role (roleOf), with the file's text (`raw`) for one of another program's; `layerIds` the STEP ids of the set's layers in the
     * set's order, and `thin` whether some of them have no thickness. Null for a type without layers or not of LAYERED.
     * @param {any} x @returns {{id: string, kind: string, name: string, predefined: string, layers: any[], layerIds: number[], thin: boolean}|null}
     */
    function editableOf(x) {
      if (!x || !x.guid || !LAYERED.includes(x.kind) || !Array.isArray(x.layers) || !x.layers.length) return null;
      const set = x.kind === 'roof' ? x.layers.slice().reverse() : x.layers;
      const layers = set.map((l, i) => {
        const category = String(l.category || '').trim().toLowerCase();
        const role = roleOf(l.role, i, set.length, x.kind);
        return Object.assign({ material: l.material || '', thickness: Number(l.thickness), category: CATEGORIES.includes(category) ? category : '', role }, role === OWN ? { raw: String(l.role).trim() } : {});
      });
      return { id: x.guid, kind: x.kind, name: x.name || '', predefined: x.predefinedType || '', sets: x.sets, layers, layerIds: x.layerIds || [], thin: (x.layerIds || []).length > layers.length };
    }
    /**
     * The steps that keep the roles of other programs when a type's layers are written anew (P-519): edit_type takes only its own four
     * roles and clears the rest, but the set's layers keep their STEP ids by their place, so each such role is written back on the
     * layer in its new place with set_entity_attributes. `lost` holds the roles whose layer falls beyond the set's own layers (a layer
     * added to a roof type, whose set lies from the bottom up), which no step can name before it is made.
     * @param {{kind: string, layerIds: number[]}} type @param {any[]} layers @returns {{steps: Array<{tool: string, args: any}>, lost: string[]}}
     */
    function roleSteps(type, layers) {
      const steps = []; const lost = [];
      layers.forEach((l, i) => {
        if (l.role !== OWN) return;
        const id = type.layerIds[type.kind === 'roof' ? layers.length - 1 - i : i];
        if (id) steps.push({ tool: 'set_entity_attributes', args: { id, attributes: { Category: l.raw } } }); else lost.push(l.raw);
      });
      return { steps, lost };
    }
    /** A layer as the form holds it (empty text for none). @param {any} l */
    const formLayer = (l) => ({ material: l.material || '', thickness: Number(l.thickness), category: l.category || '', role: l.role || '' });
    /** The PredefinedTypes of a wall type in IFC2X3, without USERDEFINED. */
    const WALLS_2X3 = ['STANDARD', 'POLYGONAL', 'SHEAR', 'ELEMENTEDWALL', 'PLUMBINGWALL'];
    /** The values above that IFC2X3's enumerations lack, read from its schema; a kind given true has no PredefinedType there at all. @type {Record<string, true|string[]>} */
    const NOT_2X3 = { covering: ['MOLDING', 'SKIRTINGBOARD'], footing: ['CAISSON_FOUNDATION'], column: ['PILASTER'], beam: ['HOLLOWCORE', 'SPANDREL'], pipe_segment: ['CULVERT'],
      cable_segment: ['CORESEGMENT', 'BUSBARSEGMENT'], cable_fitting: true, junction_box: ['DATA', 'POWER'], door: true, window: true };
    /** The kinds whose type IFC2X3 has no class for: IfcFootingType and IfcCableFittingType came with IFC4. */
    const NO_TYPE_2X3 = ['footing', 'cable_fitting'];
    /** Whether the file's schema has a class for a kind's type; the core refuses one it has not. @param {string} kind @param {string} schema */
    const hasType = (kind, schema) => !/^IFC2X3/i.test(schema) || !NO_TYPE_2X3.includes(kind);
    /**
     * The PredefinedTypes offered for a kind: those the file's schema has, and for a wall has not deprecated (G831).
     * @param {string} kind @param {string} schema @returns {string[]}
     */
    function offeredFor(kind, schema) {
      const all = PREDEFINED[kind] || [];
      if (!/^IFC2X3/i.test(schema)) return kind === 'wall' ? all.filter((v) => !typeCopy.deprecated(kind, v, schema)) : all;
      const not = NOT_2X3[kind] || [];
      return kind === 'wall' ? WALLS_2X3 : not === true ? [] : all.filter((v) => !not.includes(v));
    }
    /** Layers as define_type and edit_type take them. @param {any[]} layers */
    const stepLayers = (layers) => layers.map((l) => ({ material: l.material.trim(), thickness: l.thickness, category: l.category || null, role: l.role === OWN ? null : l.role || null }));
    /** The layers and their roles as text, to see whether they differ. @param {any[]} layers */
    const sameKey = (layers) => JSON.stringify([stepLayers(layers), layers.map((l) => (l.role === OWN ? l.raw : null))]);

    /**
     * The form. `add(tool, args)` puts a step in the change set and returns its result ({ref} or {error}); `onMade(kind, ref)` is
     * told the type made, so that Typ can choose it; `kind()` is the kind the tool in use makes, which the form starts with;
     * `datasetId()` the model whose types Redigera typ lists, and `ops()` the change set's steps (its types and edits).
     * A step that belongs to the one before it, which Ångra steg takes back with it, is added with `{follows: true}`.
     * @param {{add: (tool: string, args: any, more?: {follows: boolean}) => any, onMade?: (kind: string, ref: string) => void, kind?: () => string, datasetId?: () => (string|null), ops?: () => any[], schema?: () => string}} options schema: the file's
     */
    function create(options) {
      const schema = () => (options.schema ? String(options.schema() || '') : '');
      const offered = (/** @type {string} */ kind) => offeredFor(kind, schema());
      const kindLabel = (/** @type {string} */ v) => (i18n.has('model.typemaker.predefined.' + v) ? t('model.typemaker.predefined.' + v) : v);
      const el = h('div', { class: 'dm-stack-sm', 'data-type-maker': '' });
      const start = options.kind && KINDS.includes(options.kind()) && hasType(options.kind(), schema()) ? options.kind() : 'wall';
      const s = { kind: start, name: '', predefined: '', layers: [{ material: '', thickness: 0.2, category: '', role: '' }], material: '', category: '', x: 0.6, y: 0.4, profile: 'rectangle', radius: 0.15, wall: 0.01, flange: 0.015, section: '', corners: /** @type {Record<string, any>} */ ({}), ready: '', fills: fills.start(), error: '',
        /** Redigera typ: the mode, the layered types (null while read), the one chosen as read and as changed in the form. */
        mode: 'new', copied: /** @type {any} */ (null), types: /** @type {any[]|null} */ (null), chosen: '', was: /** @type {any} */ (null), edit: { name: '', predefined: '', layers: /** @type {any[]} */ ([]), profile: /** @type {any} */ (null) } };
      if (RUNS[start]) Object.assign(s, RUNS[start]);
      const field = (label, value, attr, onSet, number = false) => {
        // A number here is always a length in metres.
        if (number) return measureInput.field(label, value, Object.assign({ step: '0.01', min: '0.001' }, attr), onSet, { length: true });
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value: String(value), inline: '' }, attr)));
        input.addEventListener('change', () => { onSet(String(input.value || '')); });
        return input;
      };
      /** Whether the name written is another type's (P-1321), told beside it as it is written; the model's types are read once the form is open. */
      const names = typeTwin.create(options, () => { const input = el.querySelector('[data-type-maker-name]'); if (input) nameTold(input); });
      const nameTold = (input) => { const edit = s.mode === 'edit'; const own = edit && !!s.was && s.was.name.trim().toLowerCase() === String(input.value).trim().toLowerCase(); const taken = !own && names.taken(edit ? (s.was && s.was.kind) || '' : s.kind, input.value, edit && s.was ? s.was.id : ''); input.error = taken ? t('model.typemaker.edit.twin') : ''; };
      const nameField = (value, onSet) => { const input = field(t('model.typemaker.name'), value, { 'data-type-maker-name': '' }, onSet); nameTold(input); input.addEventListener('input', () => nameTold(input)); return input; };
      void names.load();
      /** A number that may stay empty, given on as '' then; `zero`: 0 is one too. */
      const optional = (label, value, attr, onSet, zero = false) => {
        const input = measureInput.wire(h('dm-input', Object.assign({ label, value: String(value), inline: '', inputmode: 'decimal' }, attr)), { step: 0.01, min: zero ? 0 : 0.001 });
        input.addEventListener('change', () => {
          const empty = !String(input.value || '').trim(); const v = measureText.valueOf(input.value);
          if (empty || v > 0 || (zero && v === 0)) onSet(empty ? '' : v); else input.error = t('model.edit.exact.err.number');
        });
        return input;
      };
      /** A layer's role: none, one of ROLES, or the file's own when another program wrote it (`raw`). */
      const role = (value, attr, onSet, raw = '') => basic.select(t('model.typemaker.role'), [{ value: '', label: t('model.typemaker.role.none') }].concat(raw ? [{ value: OWN, label: t('model.typemaker.role.own', { role: raw }) }] : [], ROLES.map((r) => ({ value: r, label: t('model.typemaker.role.' + r) }))), value, onSet, Object.assign({ inline: '', title: t('model.typemaker.role.tip') }, attr));
      const category = (value, attr, onSet) => basic.select(t('model.typemaker.category'), [{ value: '', label: t('model.edit.props.unset') }].concat(CATEGORIES.map((c) => ({ value: c, label: t('element.edit.category.' + c) }))), value, onSet, Object.assign({ inline: '' }, attr));
      /** The step's arguments, or an error to show. */
      function args() {
        const name = s.name.trim();
        if (!name) return { error: t('model.typemaker.noname') };
        const out = { kind: s.kind, name, layers: null, predefined_type: offered(s.kind).includes(s.predefined) ? s.predefined : null, material: null, material_category: null, profile: null };
        if (LAYERED.includes(s.kind)) {
          if (s.layers.some((l) => !l.material.trim())) return { error: t('model.typemaker.nomaterial') };
          out.layers = s.layers.map((l) => ({ material: l.material.trim(), thickness: l.thickness, category: l.category || null, role: l.role || null }));
        } else {
          out.material = s.material.trim() || null;
          out.material_category = out.material && s.category ? s.category : null;
          if (fills.KINDS.includes(s.kind)) return { args: Object.assign(out, fills.args(s.kind, s.fills)) };
          // A column's or a beam's profile with every key, the fields of its kind given and the rest null (define_type).
          const pr = s.kind === 'footing' ? 'rectangle' : s.profile;
          const round = ROUND.includes(pr);
          out.profile = s.kind === 'footing' ? { profile: 'rectangle', x: s.x, y: s.y }
            : FRAME.includes(s.kind) && s.ready ? steel.profileOf(s.ready)
            : !pr ? null
            : { profile: pr, x: round ? null : s.x, y: round ? null : s.y, radius: round ? s.radius : null, wall: pr === 'rectangle' || pr === 'circle' ? null : s.wall,
              flange: FLANGED.includes(pr) ? s.flange : null, fillet: null, section: s.section.trim() || null };
          if (out.profile && s.kind !== 'footing' && !(FRAME.includes(s.kind) && s.ready)) for (const key of steel.CORNERS[pr] || []) if (Number(s.corners[key]) > 0) out.profile[key] = Number(s.corners[key]);
        }
        return { args: out };
      }
      /** A field whose text is no number holds the value before it: nothing is made of that, and the field with the error gets the focus. */
      function wrong() {
        const bad = /** @type {any} */ (el.querySelector('dm-input[error]'));
        if (bad) bad.focus();
        return !!bad;
      }
      /** What is wrong is seen: at the name when that is what is missing, else the line at the foot scrolled into view (G304). */
      function shown() {
        const name = /** @type {any} */ (el.querySelector('[data-type-maker-name]')); const line = el.querySelector('[data-type-maker-error]');
        if (name && !String(name.value || '').trim()) { name.error = s.error; name.focus(); } else if (line) line.scrollIntoView({ block: 'nearest' });
      }
      function make() {
        if (wrong()) return;
        const got = args();
        if (got.error) { s.error = got.error; render(); shown(); return; }
        const out = options.add('define_type', got.args) || {};
        if (out.error) { s.error = coreWords.refusalOf(out.error); render(); shown(); return; }
        s.error = ''; s.name = '';
        // A copy's properties (P-498), each set a step of its own that Ångra steg takes back with the type.
        for (const x of (out.ref && s.copied && s.copied.sets) || []) { const set = options.add('set_properties', { ids: [String(out.ref)], pset: x.pset, properties: x.properties }, { follows: true }) || {}; if (set.error) s.error = coreWords.refusalOf(set.error); }
        s.copied = null;
        if (out.ref && options.onMade) options.onMade(s.kind, String(out.ref));
        render();
      }
      /**
       * The layered types Redigera typ offers: the model's (data/type-library) and the change set's define_type steps, each with
       * the change set's edit_type steps on it in their order, by name.
       */
      async function layeredTypes() {
        const id = options.datasetId ? options.datasetId() : null;
        const read = id && D.has('data/type-library') ? await D.require('data/type-library').typesOf(id) : [];
        const ops = options.ops ? options.ops() || [] : [];
        const list = read.map((x) => editableOf(x) || profiles.editableOf(x)).filter(Boolean).concat(ops.filter((op) => op && op.tool === 'define_type' && op.ref && LAYERED.includes(op.kind) && Array.isArray(op.layers))
          .map((op) => ({ id: String(op.ref), kind: op.kind, name: op.name || '', predefined: op.predefined_type || '', layers: op.layers.map(formLayer) })));
        for (const op of ops) {
          for (const y of list) if (y.profile) profiles.apply(y, op);
          // A role of another program's written back after edit_type (roleSteps), on the layer in its place in the set.
          const kept = op && op.tool === 'set_entity_attributes' && op.attributes && typeof op.attributes.Category === 'string' ? op : null;
          const of = kept ? list.find((y) => y && (y.layerIds || []).includes(Number(kept.id))) : null;
          if (kept && of) {
            const at = of.layerIds.indexOf(Number(kept.id));
            const l = of.layers[of.kind === 'roof' ? of.layers.length - 1 - at : at];
            if (l) Object.assign(l, { role: OWN, raw: kept.attributes.Category });
            continue;
          }
          const x = op && op.tool === 'edit_type' ? list.find((y) => y && y.id === String(op.id)) : null;
          if (!x) continue;
          if (op.name) x.name = op.name;
          if (op.predefined_type) x.predefined = op.predefined_type;
          if (Array.isArray(op.layers)) { x.layers = op.layers.map(formLayer); if (x.layerIds) x.layerIds = x.layerIds.slice(0, op.layers.length); }
        }
        return list.sort((a, b) => a.name.localeCompare(b.name));
      }
      /** Redigera typ opened: the types read again (the model or the change set may have changed), the one chosen kept when listed. */
      /** @param {{id: string, from: string, now: any}} [left] the changes left in it, taken when the type is still the one they were made in */
      function openEdit(left) {
        s.mode = 'edit'; s.error = ''; s.types = null;
        render();
        layeredTypes().then((list) => {
          if (s.mode !== 'edit') return;
          s.types = list;
          const id = left && left.id ? left.id : s.chosen;
          choose(list.some((x) => x.id === id) ? id : '');
          if (!left || (s.was && JSON.stringify(s.edit) === JSON.stringify(left.now))) return;
          const unsaved = D.require('ui/bearbeta/unsaved'); const name = t('model.typemaker.open'); const back = () => { if (s.mode === 'edit' && s.was && s.was.id === left.id) { s.edit = left.now; render(); } };
          if (s.was && formOf(s.was) === left.from) { back(); unsaved.kept(name); } else if (s.was) unsaved.changed(name, back);
        }).catch((err) => { D.log('type-maker', err); if (s.mode !== 'edit') return; s.types = []; s.error = t('model.typemaker.edit.unread'); render(); });
      }
      /** A type chosen to edit: its name, PredefinedType and layers in the form. @param {string} id */
      function choose(id) {
        const x = (s.types || []).find((y) => y.id === id) || null;
        s.chosen = x ? x.id : ''; s.was = x; s.error = '';
        s.edit = x ? { name: x.name, predefined: x.predefined, layers: (x.layers || []).map((l) => Object.assign({}, l)), profile: x.profile ? profiles.formOf(x) : null } : { name: '', predefined: '', layers: [], profile: null };
        render();
      }
      /** Kopiera till ny typ (P-498): the type as the form has it starts Ny typ, under a name of its own. */
      function copy() {
        const got = typeCopy.start(s.was, s.edit, (s.types || []).map((y) => y.name), schema());
        Object.assign(s, got.form, { mode: 'new', copied: got.copied, error: '' });
        render();
      }
      /** The edit_type step's arguments, only what differs from the type as read, or an error to show. */
      function editArgs() {
        const x = s.was;
        if (!x) return { error: t('model.typemaker.edit.choose') };
        const name = s.edit.name.trim();
        if (!name) return { error: t('model.typemaker.noname') };
        if (x.profile) {
          const twin = name.toLowerCase() !== x.name.toLowerCase() && (s.types || []).some((y) => y.kind === x.kind && y !== x && y.name.toLowerCase() === name.toLowerCase());
          return twin ? { error: t('model.typemaker.edit.twin') } : profiles.steps(x, Object.assign({}, s.edit.profile, { name, predefined: s.edit.predefined }));
        }
        if (s.edit.layers.some((l) => !l.material.trim())) return { error: t('model.typemaker.nomaterial') };
        const out = { id: x.id, name: name !== x.name ? name : null, predefined_type: null, layers: null };
        if (s.edit.predefined !== x.predefined && offered(x.kind).includes(s.edit.predefined)) out.predefined_type = s.edit.predefined;
        if (sameKey(s.edit.layers) !== sameKey(x.layers)) out.layers = stepLayers(s.edit.layers);
        if (out.name === null && out.predefined_type === null && out.layers === null) return { error: t('model.typemaker.edit.unchanged') };
        const roles = out.layers && x.layerIds ? roleSteps(x, s.edit.layers) : { steps: [], lost: [] };
        // A layer without a thickness (a membrane) is none edit_type takes, so the set cannot be written without losing it.
        if (out.layers && x.thin) return { error: t('model.typemaker.edit.thin') };
        if (roles.lost.length) return { error: t('model.typemaker.edit.rolelost', { roles: roles.lost.join(', ') }) };
        return { steps: [{ tool: 'edit_type', args: out }, ...roles.steps] };
      }
      let given = { mark: '', steps: /** @type {string[]} */ ([]) };
      function save() {
        if (wrong()) return;
        const got = editArgs();
        if (got.error) { s.error = got.error; render(); return; }
        // Pressed again when a later step was refused: those before it are in the change set already, unless it has changed since.
        const mark = () => { const ops = (options.ops && options.ops()) || []; return `${ops.length}|${JSON.stringify(ops[ops.length - 1])}`; }; const there = given.mark === mark() ? given.steps : [];
        const list = /** @type {string[]} */ ([]); given = { mark: '', steps: [] };
        for (const [i, step] of (got.steps || []).entries()) {
          const key = JSON.stringify([step.tool, step.args]);
          if (there[i] === key && list.length === i) { list.push(key); continue; }
          const out = options.add(step.tool, step.args, { follows: i > 0 }) || {};
          if (out.error) { s.error = coreWords.refusalOf(out.error); if (options.ops) given = { mark: mark(), steps: list }; render(); return; }
          list.push(key);
        }
        // The type as it is now, so that a second change is compared with this one.
        const x = s.was;
        if (x.profile) {
          for (const step of got.steps || []) profiles.apply(x, Object.assign({ tool: step.tool }, step.args));
          s.edit.profile = profiles.formOf(x);  // the profile's name may have followed the type's
        }
        else {
          x.predefined = got.steps[0].args.predefined_type || x.predefined; x.layers = s.edit.layers.map((l) => Object.assign({}, l));
          if (x.layerIds) x.layerIds = x.layerIds.slice(0, x.layers.length);
        }
        x.name = s.edit.name.trim();
        s.error = '';
        render();
      }
      /**
       * A layer's material that takes a list pasted (P-48, ui/bearbeta/layer-paste): the lines become the layers from this row on, in
       * place of this row and of the empty ones after it. @param {any} input @param {any[]} layers @param {number} i
       */
      function pasting(input, layers, i) {
        input.addEventListener('paste', (/** @type {any} */ ev) => {
          const text = ev.clipboardData ? ev.clipboardData.getData('text/plain') : '';
          const rows = layerPaste.parse(text, { thickness: layers[i].thickness, categories: CATEGORIES.map((c) => ({ value: c, label: t('element.edit.category.' + c) })), roles: ROLES.map((x) => ({ value: x, label: t('model.typemaker.role.' + x) })) });
          if (!rows) return;
          ev.preventDefault();
          let empty = 1;
          while (layers[i + empty] && !layers[i + empty].material.trim()) empty++;
          layers.splice(i, empty, ...rows);
          s.error = '';
          render();
        });
        return input;
      }
      /**
       * The rows of the layers, as Ny typ and Redigera typ show them: material, thickness, category and role, and a button to take
       * the layer out while there are more. @param {any[]} layers
       */
      function layerRows(layers) {
        return layers.map((l, i) => h('div', { class: 'dm-model-tool-fields', 'data-type-maker-layer': String(i) },
          pasting(field(t('model.typemaker.material'), l.material, { title: t('model.typemaker.material.tip'), 'data-type-maker-layer-material': String(i) }, (v) => { l.material = v; }), layers, i),
          field(t('model.typemaker.thickness'), l.thickness, { 'data-type-maker-layer-thickness': String(i) }, (v) => { l.thickness = v; render(); }, true),
          category(l.category, { 'data-type-maker-layer-category': String(i) }, (v) => { l.category = v; }),
          role(l.role, { 'data-type-maker-layer-role': String(i) }, (v) => { l.role = v; }, l.raw),
          layers.length > 1 ? basic.button({ icon: 'x', size: 'sm', variant: 'ghost', title: t('model.typemaker.layer.remove'), 'aria-label': t('model.typemaker.layer.remove'), 'data-type-maker-layer-remove': String(i), onClick: () => { layers.splice(i, 1); render(); } }) : null));
      }
      /** The button that adds a layer after the others. @param {any[]} layers */
      const addLayer = (layers) => basic.button({ label: t('model.typemaker.layer.add'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('model.typemaker.layer.add.tip'), 'data-type-maker-layer-add': '', onClick: () => { layers.push({ material: '', thickness: 0.1, category: '', role: '' }); render(); } });
      /** The layers' total thickness. @param {any[]} layers */
      const totalOf = (layers) => h('span', { class: 'dm-help dm-xs', 'data-type-maker-total': '', text: t('model.typemaker.total', { thickness: i18n.formatNumber(Math.round(layers.reduce((sum, l) => sum + l.thickness, 0) * 10000) / 10000) }) });
      /** Redigera typ: the type, then its name, PredefinedType and layers, and Spara. */
      function renderEdit() {
        const x = s.was;
        const classLabel = (y) => t('ai.change.type.' + y.kind);
        const list = s.types;
        // The type's PredefinedType is offered even when it is not of the list (NOTDEFINED, a program's own), so that the form shows it.
        const offers = x ? offered(x.kind) : []; const values = offers.concat(offers.length && x.predefined && !offers.includes(x.predefined) ? [x.predefined] : []);
        replace(el,
          h('h4', { text: t('model.typemaker.edit') }),
          list === null ? h('p', { class: 'dm-help dm-small', 'data-type-maker-loading': '', text: t('model.typemaker.edit.loading') })
            : !list.length ? h('p', { class: 'dm-help dm-small', 'data-type-maker-none': '', text: t('model.typemaker.edit.none') })
              : h('div', { class: 'dm-model-tool-fields' },
                basic.select(t('model.typemaker.edit.type'), [{ value: '', label: t('model.typemaker.edit.choose.none') }].concat(list.map((y) => ({ value: y.id, label: `${y.name || y.id} (${classLabel(y)})` }))), s.chosen, (v) => choose(v), { inline: '', title: t('model.typemaker.edit.type.tip'), 'data-type-maker-type': '' })),
          x ? h('div', { class: 'dm-model-tool-fields' },
            nameField(s.edit.name, (v) => { s.edit.name = v; }),
            values.length ? basic.select(t('model.typemaker.predefined'), [{ value: '', label: t('model.typemaker.predefined.none') }].concat(values.map((v) => ({ value: v, label: kindLabel(v) }))), s.edit.predefined, (v) => { s.edit.predefined = v; }, { inline: '', title: t('model.typemaker.predefined.tip'), 'data-type-maker-predefined': '' }) : null) : null,
          ...(x && x.profile ? [h('p', { class: 'dm-help dm-xs', 'data-type-maker-profile-kind': x.profile.kind, text: `${t('model.edit.part.profile')}: ${t('model.edit.part.profile.' + x.profile.kind)}` }), h('div', { class: 'dm-row-wrap' }, ...profiles.fields(x, s.edit.profile, { field, category }))] : x ? layerRows(s.edit.layers) : []),
          h('div', { class: 'dm-row-wrap' },
            x && !x.profile ? addLayer(s.edit.layers) : null,
            x ? basic.button({ label: t('model.typemaker.edit.save'), icon: 'save', size: 'sm', title: t('model.typemaker.edit.save.tip'), 'data-type-maker-save': '', onClick: save }) : null,
            x ? basic.button({ label: t('model.typecopy.button'), icon: 'copy', size: 'sm', title: t('model.typecopy.button.tip'), 'data-type-maker-copy': '', onClick: copy }) : null,
            basic.button({ label: t('model.typemaker.open'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('model.typemaker.edit.back.tip'), 'data-type-maker-new': '', onClick: () => { s.mode = 'new'; s.error = ''; render(); } }),
            x && !x.profile ? totalOf(s.edit.layers) : null),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-type-maker-error': '', text: s.error }) : null);
      }
      /**
       * The profile's fields: a footing's width and depth; a column's or beam's kind of profile, its sizes (x by y, or the radius), the
       * wall of a section or a tube, the flanges of an I, U or T, and its designation.
       */
      function profileFields() {
        const footing = s.kind === 'footing';
        const pr = footing ? 'rectangle' : s.profile;
        // A ready size names the type too, unless the person has named it.
        const ready = footing || RUNS[s.kind] ? [] : readySizes.fields(s.ready || '', (v) => { if (!s.name.trim() || s.name === s.ready) s.name = v; s.ready = v; render(); });
        if (FRAME.includes(s.kind) && s.ready) return ready;
        const offered = RUNS[s.kind] ? (/fitting$|_box$/.test(s.kind) ? [''] : []).concat(RUN_PROFILES) : TYPE_PROFILES;
        const size = (key, attr) => field(t('model.edit.part.' + key), s[key], attr, (v) => { s[key] = v; }, true);
        return [...ready,
          footing ? null : basic.select(t('model.edit.part.profile'), offered.map((v) => ({ value: v, label: t(v ? 'model.edit.part.profile.' + v : 'model.typemaker.profile.none') })), pr, (v) => { s.profile = v; render(); }, { inline: '', title: t('model.typemaker.profile.tip'), 'data-type-maker-profile': '' }),
          ...(!pr ? [] : ROUND.includes(pr) ? [size('radius', { 'data-type-maker-radius': '' })]
            : [field(t('model.typemaker.x.' + (footing ? 'footing' : 'member')), s.x, { 'data-type-maker-x': '' }, (v) => { s.x = v; }, true),
              field(t('model.typemaker.y.' + (footing ? 'footing' : 'member')), s.y, { 'data-type-maker-y': '' }, (v) => { s.y = v; }, true)]),
          !pr || pr === 'rectangle' || pr === 'circle' ? null : size('wall', { step: '0.001', 'data-type-maker-wall': '' }),
          FLANGED.includes(pr) ? size('flange', { step: '0.001', 'data-type-maker-flange': '' }) : null,
          ...(footing ? [] : steel.CORNERS[pr] || []).map((key) => optional(t('model.edit.part.' + key), s.corners[key] || '', { title: t(`model.edit.part.${key}.tip`), 'data-type-maker-corner': key }, (v) => { s.corners[key] = v; })),
          footing || !pr ? null : field(t('model.edit.part.section'), s.section, { title: t('model.edit.part.section.tip'), 'data-type-maker-section': '' }, (v) => { s.section = v; }),
        ].filter(Boolean);
      }
      /** The kind chosen, with the profile a pipe, a duct or a cable of it starts on, or a steel section's again. @param {string} kind */
      function kindTo(kind) {
        const was = RUNS[s.kind];
        s.kind = kind;
        if (RUNS[kind]) Object.assign(s, RUNS[kind], { ready: '', section: '', corners: {} });
        else if (was) Object.assign(s, { profile: 'rectangle', x: 0.6, y: 0.4, radius: 0.15, wall: 0.01 });
      }
      /** The predefined type chosen; a conduit starts on a tube, and the other cable carriers on a box again. @param {string} v */
      function predefinedTo(v) {
        const tube = (x) => s.kind === 'cable_carrier_segment' && x === 'CONDUITSEGMENT'; const was = tube(s.predefined);
        s.predefined = v;
        if (was === tube(v)) return;
        Object.assign(s, was ? RUNS[s.kind] : CONDUIT); render();
      }
      function render() {
        if (s.mode === 'edit') { renderEdit(); return; }
        const layered = LAYERED.includes(s.kind);
        const tool = options.kind ? options.kind() : ''; const lacking = KINDS.includes(tool) && !hasType(tool, schema());
        replace(el,
          h('h4', { text: t('model.typemaker.open') }), typeCopy.note(s.copied),
          lacking ? h('p', { class: 'dm-help dm-small', 'data-type-maker-lacking': tool, text: t('model.typemaker.lacking', { kind: t('ai.change.type.' + tool), schema: 'IFC2X3' }) }) : null,
          h('div', { class: 'dm-model-tool-fields' },
            basic.select(t('model.typemaker.kind'), KINDS.filter((k) => hasType(k, schema())).map((k) => ({ value: k, label: t('ai.change.type.' + k) })), s.kind, (v) => { kindTo(v); s.predefined = ''; s.error = ''; s.copied = null; render(); }, { inline: '', 'data-type-maker-kind': '' }),
            nameField(s.name, (v) => { s.name = v; }),
            offered(s.kind).length ? basic.select(t('model.typemaker.predefined'), [{ value: '', label: t('model.typemaker.predefined.none') }].concat(offered(s.kind).map((v) => ({ value: v, label: kindLabel(v) }))), s.predefined, (v) => { predefinedTo(v); }, { inline: '', title: t('model.typemaker.predefined.tip'), 'data-type-maker-predefined': '' }) : null),
          ...(layered ? layerRows(s.layers) : [
            h('div', { class: 'dm-model-tool-fields' },
              field(t(s.kind === 'curtain_wall' ? 'model.typemaker.fill.frame' : 'model.typemaker.material'), s.material, { 'data-type-maker-material': '' }, (v) => { s.material = v; }),
              category(s.category, { 'data-type-maker-category': '' }, (v) => { s.category = v; }),
              ...(fills.KINDS.includes(s.kind) ? fills.fields(s.kind, s.fills, { field, optional, text: field }) : profileFields()))]),
          h('div', { class: 'dm-row-wrap' },
            layered ? addLayer(s.layers) : null,
            basic.button({ label: t('model.typemaker.make'), icon: 'check', size: 'sm', title: t('model.typemaker.make.tip'), 'data-type-maker-make': '', onClick: make }),
            options.datasetId || options.ops ? basic.button({ label: t('model.typemaker.edit'), icon: 'pencil', size: 'sm', variant: 'ghost', title: t('model.typemaker.edit.tip'), 'data-type-maker-edit': '', onClick: () => openEdit() }) : null,
            layered ? totalOf(s.layers) : null),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-type-maker-error': '', text: s.error }) : null);
      }
      render();
      /** The form as far as it is filled in, for ui/bearbeta/unsaved: Ny typ's fields, or the type being edited with its changes. */
      const OWN_FIELDS = ['kind', 'name', 'predefined', 'layers', 'material', 'category', 'x', 'y', 'profile', 'radius', 'wall', 'flange', 'section', 'corners', 'ready', 'fills', 'copied'];
      const filled = () => JSON.stringify(OWN_FIELDS.map((k) => s[k]).slice(1)); const first = filled();
      const formOf = (x) => JSON.stringify({ name: x.name, predefined: x.predefined, layers: (x.layers || []).map((l) => Object.assign({}, l)), profile: x.profile ? profiles.formOf(x) : null });
      const model = options.datasetId ? options.datasetId() : null;
      if (model) D.require('ui/bearbeta/unsaved').attach({ datasetId: model, key: 'type', name: t('model.typemaker.open'), el: null,
        read: () => {
          const edit = s.mode === 'edit' && s.was && JSON.stringify(s.edit) !== formOf(s.was) ? { id: s.chosen, from: formOf(s.was), now: s.edit } : null;
          return !edit && filled() === first ? null : JSON.parse(JSON.stringify({ fields: Object.fromEntries(OWN_FIELDS.map((k) => [k, s[k]])), edit }));
        },
        write: (d) => {
          Object.assign(s, d.fields); render();
          if (d.edit) { openEdit(d.edit); return null; }
        } });
      return { el, state: s, render, openEdit };
    }
    return { create, editableOf, roleOf, roleSteps, LAYERED, PROFILED, RUNS, PREDEFINED, offeredFor, hasType, ROLES };
  });
})();
