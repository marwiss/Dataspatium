// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ändra in the inspector (phase 3 a): the chosen element of an IFC model changed by steps of the change set, the card Ändringar (F191
 * a), as the modelling tools and the AI make them. Its name; a wall's thickness, height and type, a slab's thickness and type, a door's,
 * a window's or an opening's width, height, sill and offset along its wall, and a roof's pitch and overhang (edit_element, as
 * get_parameters reads them); its storey, and the material of an element without layers or profiles (assign); its status in IFC's
 * common set; a hazardous substance in Pset_Risk (RiskType and NatureOfRisk) on it or its type, where the templates offer the set, that
 * is in IFC 4.3 (F197 b); one property from IfcOpenShell's templates for its class or the model's own templates that apply to it
 * (define_pset_template, typed by their measures), or of a set of one's own (set_properties); a class of a
 * classification system, the model's or a new one, on its type first (set_classification, phase 3 b), and one of its classes taken off
 * it, or off its type when the type gives it (remove_classification, core 1.6.0). A class can be taken from a library, a model of
 * the workspace whose file has classes (data/class-library), with its system's facts and, when the person asks, the classes above it
 * (parents, core 1.7.0); a building's purpose from Boverket's catalogue of purposes (api/purposes, PLAN 25 step 9 L1), fetched when the
 * person chooses it. A class also goes on one of the element's materials by its name, and comes off it, through an
 * IfcExternalReferenceRelationship (materials, core 1.8.0; F501 a). A typed door's or window's lining and panels, the type's operation
 * or partitioning, its lining's depth and thickness and its panels' depth, change on the type and so on all its doors or windows
 * (edit_fill_type, core 1.12.0; PLAN 25.11). The site, the building, a storey and a space, chosen in the table under the view, take a name, properties
 * and classes but neither a storey nor a material (core 1.6.1). Layers come from a wall's or a slab's type and are shown, not
 * edited: another type gives other layers. Python starts when the person opens it, to read the measures, the types, the templates,
 * the storeys, the material and the classes. Byt klass gives a building element another IFC class in place (change_class, core
 * 1.30.0), found by Python's class search in the model's schema, with a PredefinedType of the new class's, an ObjectType for
 * USERDEFINED and, for a typed element, the choice to take it off its type; the step goes last, named by GlobalId.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/element-edit', ['ui/base', 'ui/basic', 'data/ifc-ops', 'data/class-library', 'ai/write-tools'], (base, basic, ifcOps, library, writeTools) => {
    const { h, t, i18n, replace } = base;
    /** The measures edit_element changes per kind of element, as get_parameters reads them. */
    const MEASURES = { wall: ['thickness', 'height'], slab: ['thickness'], opening: ['width', 'height', 'sill', 'offset'], roof: ['pitch', 'overhang'] };
    /** Measures that may be 0 (a sill, an offset, an overhang); the others are above it. */
    const ZERO = new Set(['sill', 'offset', 'overhang']);
    /** Classes whose IsExternal the core sets from the topology when a change set touches them: not offered here, as the AI is told. */
    const TOPOLOGY = /^Ifc(Wall|WallStandardCase|Door|Window|Roof|CurtainWall)$/;
    /** The project and the spatial structure, which assign neither puts in a storey nor gives a material (core 1.6.1). */
    const SPATIAL = /^Ifc(Project|ProjectLibrary|Site|Building|BuildingStorey|Space|SpatialZone|ExternalSpatialElement|Facility|FacilityPart|FacilityPartCommon|Bridge|BridgePart|Road|RoadPart|Railway|RailwayPart|MarineFacility|MarinePart)$/i;
    /** The choice of a set of one's own among the templates. */
    const OWN = '*own';
    /** The choice of a new classification system among the model's. */
    const NEW_SYSTEM = '*new';
    /** The prefix of a material's choice, by its index, among Klassa's targets and the classes to take off. */
    const MATERIAL = 'm';
    /** The prefix of a profile's choice (core 1.22.0), as MATERIAL's. */
    const PROFILE = 'p';
    /** The statuses the app names in words (the modelling tools' Egenskaper); a template's others are shown as IFC writes them. */
    const STATUSES = ['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY'];
    /** Pset_Risk's RiskType values for a substance in the material (IFC 4.3), offered as Farligt ämne where the template has them (F197 b). */
    const SUBSTANCES = ['ASBESTOSEFFECTS', 'LEADEFFECTS', 'CHEMICALEFFECTS', 'HAZARDOUSDUST', 'SILICADUST', 'MATERIALEFFECTS'];
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/[\s  ]/g, '').replace(',', '.'); return x && /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(x) ? Number(x) : NaN; };
    const near = (a, b) => Math.abs(Number(a) - Number(b)) < 1e-9;
    /** Karm och bågar: the type's lining and panels in metres, as edit_fill_type takes them. */
    const FILL_MEASURES = ['lining_depth', 'lining_thickness', 'frame_depth'];
    /** Byt klass: the wait after the last key before Python searches, and the most hits asked for. */
    const SEARCH_DELAY = 350;
    const SEARCH_HITS = 20;

    /**
     * @param {{datasetId: string, element: {id: number, typ: string, namn?: string|null, guid?: string|null}, add: (name: string, args: any) => any, onDone: (added: number) => void}} options
     *   add: a step into the change set, the write tools' result ({error} when refused); onDone: closed, with the steps added
     * @returns {{el: HTMLElement, id: number, state: any, apply: () => Promise<number>, destroy: () => void}}
     */
    function create(options) {
      const e = options.element;
      const s = { loading: true, error: '', parameters: null, types: [], templates: [], storeys: [], storeyNow: null, materialNow: null, values: { name: e.namn || '' }, type: '', status: '', hazard: '', hazardText: '', hazardOn: 'element', storey: '', material: '', category: '', pset: '', prop: '', value: '', ownPset: '', ownProp: '', more: /** @type {Array<{pset: string, name: string, value: any}>} */ ([]), classes: [], materialClasses: { materials: [], classes: [] }, profileClasses: { profiles: [], classes: [] }, systems: [], typed: null, clsOn: 'type', clsSystem: NEW_SYSTEM, clsNew: '', clsCode: '', clsName: '', clsRemove: '', libs: [], lib: '', libTree: null, libLoading: false, libQuery: '', libPick: '', libFacts: null, clsParents: false, fill: null, fillValues: {}, adding: false, gone: false,
        reclass: { now: { predefined: null, objectType: null }, query: '', hits: [], searching: false, searchError: '', to: '', values: null, predefined: '', objectType: '', detach: false } };
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-element-edit': String(e.id) });
      const kind = () => (s.parameters && MEASURES[s.parameters.kind] ? s.parameters.kind : '');
      /** The common set of the class with Status, whose values come from its template. */
      const common = () => s.templates.find((x) => /Common$/.test(x.name) && x.properties.some((p) => p.name === 'Status' && p.kind === 'enum')) || null;
      const template = () => s.templates.find((x) => x.name === s.pset) || null;
      /** Pset_Risk where the templates offer it for the class with RiskType as a choice (IFC 4.3, not IFC4), and its substances. */
      const risk = () => s.templates.find((x) => x.name === 'Pset_Risk' && x.properties.some((p) => p.name === 'RiskType' && p.kind === 'enum')) || null;
      const substances = (r) => { const p = r ? r.properties.find((x) => x.name === 'RiskType') : null; return p ? SUBSTANCES.filter((v) => (p.values || []).includes(v)) : []; };
      /** Whether the material is one IfcMaterial or none, which assign may set; layers, profiles and lists are left to the type. */
      const spatial = SPATIAL.test(String(e.typ || ''));
      const materialFree = () => !spatial && (!s.materialNow || s.materialNow.kind === 'material');
      /** Whether change_class takes the element: a building element, neither the spatial structure, a type nor a feature. */
      const reclassable = () => !spatial && !writeTools.NOT_ELEMENTS.test(String(e.typ || ''));
      /** The template's properties offered: not Status of the common set (it has its own field), nor IsExternal where the topology sets it. */
      const offered = (tpl) => (tpl ? tpl.properties.filter((p) => !(p.name === 'Status' && tpl === common()) && !(p.name === 'IsExternal' && TOPOLOGY.test(e.typ))) : []);

      async function load() {
        try {
          const got = await ifcOps.editInfoOf(options.datasetId, e.id);
          if (s.gone) return;
          s.parameters = got.parameters; s.types = got.types; s.templates = got.templates;
          s.storeys = Array.isArray(got.storeys) ? got.storeys : []; s.storeyNow = got.storey || null; s.materialNow = got.material || null;
          if (materialFree() && s.materialNow) { s.material = String(s.materialNow.name || ''); s.category = String(s.materialNow.category || ''); }
          s.classes = Array.isArray(got.classes) ? got.classes : []; if (got.materialClasses) s.materialClasses = got.materialClasses; if (got.profileClasses) s.profileClasses = got.profileClasses;
          s.systems = Array.isArray(got.systems) ? got.systems : []; s.typed = got.typed || null;
          s.fill = s.typed && got.fill && (got.fill.kind === 'door' || got.fill.kind === 'window') ? got.fill : null;
          if (s.fill) for (const key of FILL_MEASURES) if (Number.isFinite(Number(s.fill[key]))) s.fillValues[key] = String(s.fill[key]);
          s.reclass.now = { predefined: got.predefined || null, objectType: got.objectType || null };
          // Beskrivning and Tag (set_attributes): Tag only where IFC has it, on elements.
          s.attrsNow = { description: got.description || '', tag: got.tag || '' }; s.taggable = !!got.taggable;
          s.values.description = s.attrsNow.description; s.values.tag = s.attrsNow.tag;
          if (s.systems.length) s.clsSystem = '0';
          if (!s.typed) s.clsOn = 'element';
          if (s.parameters && s.parameters.name) s.values.name = s.parameters.name;
          for (const key of MEASURES[kind()] || []) if (Number.isFinite(Number(s.parameters[key]))) s.values[key] = String(s.parameters[key]);
          try { s.libs = await library.libraries(options.datasetId, { purposes: /^IfcBuilding$/i.test(String(e.typ || '')) }); } catch (_err) { s.libs = []; }
        } catch (err) { s.error = String((err && err.message) || err); }
        s.loading = false;
        render();
      }

      /**
       * The property of the row being filled in (a set, a property and a value, typed by the template's measure, or a number or a
       * text in a set of one's own): null when the row is empty, an error when it is half filled or the number is none.
       * @param {any} r the state's row @returns {{row: {pset: string, name: string, value: any}|null, error?: string}}
       */
      function propertyOf(r) {
        const own = r.pset === OWN;
        const pset = own ? r.ownPset.trim() : r.pset;
        const prop = own ? r.ownProp.trim() : r.prop;
        const raw = String(r.value === undefined ? '' : r.value).trim();
        if (!pset && !prop && !raw) return { row: null };
        if (!pset || !prop || !raw) return { row: null, error: t('element.edit.err.property') };
        const p = own ? null : offered(template()).find((x) => x.name === prop);
        const kindOf = p ? p.kind : (Number.isFinite(numberOf(raw)) ? 'number' : 'text');
        const value = kindOf === 'boolean' ? raw === 'true' : kindOf === 'number' ? numberOf(raw) : raw;
        if (kindOf === 'number' && !Number.isFinite(value)) return { row: null, error: t('element.edit.err.number', { field: prop }) };
        return { row: { pset, name: prop, value } };
      }
      /** Lägg till: the row filled in goes to the list of properties to set, and the row is empty for the next (#10). */
      function addProperty() {
        const got = propertyOf(s);
        if (got.error || !got.row) { s.error = got.error || t('element.edit.err.property'); render(); return; }
        s.more.push(got.row); s.error = '';
        s.prop = ''; s.value = ''; s.ownProp = '';
        render();
      }
      /** The steps of what was given, in order; an error names the field. @returns {{steps: Array<{tool: string, args: any}>, error?: string}} */
      function stepsOf() {
        const steps = []; const edit = {};
        const name = String(s.values.name || '').trim();
        if (name && name !== String((s.parameters && s.parameters.name) || e.namn || '')) edit.name = name;
        for (const key of MEASURES[kind()] || []) {
          const raw = String(s.values[key] === undefined ? '' : s.values[key]).trim();
          if (!raw) continue;
          const v = numberOf(raw);
          if (!Number.isFinite(v) || v < 0 || (v === 0 && !ZERO.has(key))) return { steps: [], error: t('element.edit.err.number', { field: t('element.edit.' + key) }) };
          if (!near(v, s.parameters[key])) edit[key] = v;
        }
        if (s.type) edit.type = Number(s.type);
        if (Object.keys(edit).length) steps.push({ tool: 'edit_element', args: Object.assign({ id: e.id }, edit) });
        const attrs = {};
        const now = s.attrsNow || { description: '', tag: '' };
        const description = String(s.values.description || '').trim(); const tag = String(s.values.tag || '').trim();
        if (description && description !== now.description) attrs.description = description;
        if (s.taggable && tag && tag !== now.tag) attrs.tag = tag;
        if (Object.keys(attrs).length) steps.push({ tool: 'set_attributes', args: { items: [Object.assign({ id: e.id }, attrs)] } });
        const assign = {};
        if (!spatial && s.storey && s.storey !== s.storeyNow) assign.storey = s.storey;
        const material = String(s.material || '').trim(); const was = s.materialNow || {};
        if (materialFree() && material && (material !== String(was.name || '') || s.category !== String(was.category || ''))) {
          assign.material = material;
          if (s.category) assign.category = s.category;
        } else if (materialFree() && !material && s.category) return { steps: [], error: t('element.edit.err.category') };
        if (Object.keys(assign).length) steps.push({ tool: 'assign', args: Object.assign({ ids: [e.id] }, assign) });
        // Karm och bågar: on the type, so all its doors or windows change; only what differs from the type goes into the step.
        if (s.fill) {
          const fill = {}; const f = s.fill; const key = f.kind === 'door' ? 'operation' : 'partitioning';
          if (s.fillValues[key] && s.fillValues[key] !== f[key]) fill[key] = s.fillValues[key];
          for (const m of FILL_MEASURES) {
            const raw = String(s.fillValues[m] === undefined ? '' : s.fillValues[m]).trim();
            if (!raw) continue;
            const v = numberOf(raw);
            if (!Number.isFinite(v) || v <= 0) return { steps: [], error: t('element.edit.err.number', { field: t('element.edit.fill.' + m) }) };
            if (!near(v, f[m])) fill[m] = v;
          }
          if (Object.keys(fill).length) steps.push({ tool: 'edit_fill_type', args: Object.assign({ type: s.typed.id }, fill) });
        }
        const c = common();
        if (s.status && c) steps.push({ tool: 'set_properties', args: { ids: [e.id], pset: c.name, properties: [{ name: 'Status', value: s.status }] } });
        // A hazardous substance: RiskType names it, NatureOfRisk tells where it is; on the element or its type.
        const r = risk(); const nature = String(s.hazardText || '').trim();
        if (r && s.hazard && substances(r).includes(s.hazard)) {
          const props = [{ name: 'RiskType', value: s.hazard }];
          if (nature && r.properties.some((p) => p.name === 'NatureOfRisk')) props.push({ name: 'NatureOfRisk', value: nature });
          steps.push({ tool: 'set_properties', args: { ids: [s.typed && s.hazardOn === 'type' ? s.typed.id : e.id], pset: r.name, properties: props } });
        } else if (r && nature) return { steps: [], error: t('element.edit.err.hazard') };
        // The properties: those added with Lägg till and the row being filled in, one set_properties per set (#10).
        const filled = propertyOf(s);
        if (filled.error) return { steps: [], error: filled.error };
        const bySet = new Map();
        for (const r of s.more.concat(filled.row ? [filled.row] : [])) {
          if (!bySet.has(r.pset)) bySet.set(r.pset, []);
          const list = bySet.get(r.pset);
          const at = list.findIndex((x) => x.name === r.name);
          if (at >= 0) list.splice(at, 1);
          list.push({ name: r.name, value: r.value });
        }
        for (const [pset, properties] of bySet) steps.push({ tool: 'set_properties', args: { ids: [e.id], pset, properties } });
        // A class off: by its code, or by its name when it has none; off the type when the type gives it.
        // A material's class comes off the material by its name (core 1.8.0).
        // A profile's the same way (core 1.22.0).
        const goneMat = s.clsRemove.startsWith(MATERIAL) ? s.materialClasses.classes[Number(s.clsRemove.slice(MATERIAL.length))] || null : null;
        const goneProf = s.clsRemove.startsWith(PROFILE) ? s.profileClasses.classes[Number(s.clsRemove.slice(PROFILE.length))] || null : null;
        const gone = s.clsRemove === '' || goneMat || goneProf ? null : s.classes[Number(s.clsRemove)] || null;
        if (goneMat) steps.push({ tool: 'remove_classification', args: { materials: [goneMat.material], system: String(goneMat.system), code: goneMat.code || null, name: goneMat.code ? null : goneMat.name || null } });
        if (goneProf) steps.push({ tool: 'remove_classification', args: { profiles: [goneProf.profile], system: String(goneProf.system), code: goneProf.code || null, name: goneProf.code ? null : goneProf.name || null } });
        if (gone) steps.push({ tool: 'remove_classification', args: { ids: [gone.from_type && s.typed ? s.typed.id : e.id], system: String(gone.system), code: gone.code || null, name: gone.code ? null : gone.name || null } });
        // A class: of one of the model's systems (its edition too, so the same IfcClassification is taken) or of a new one.
        const chosen = s.clsSystem === NEW_SYSTEM ? null : s.systems[Number(s.clsSystem)] || null;
        const system = chosen ? String(chosen.name || '') : s.clsNew.trim();
        const code = s.clsCode.trim(); const cls = s.clsName.trim();
        if (code || cls || (!chosen && system)) {
          if (!system || !cls) return { steps: [], error: t('element.edit.err.class') };
          const onMaterial = s.clsOn.startsWith(MATERIAL) ? s.materialClasses.materials[Number(s.clsOn.slice(MATERIAL.length))] : null;
          const onProfile = s.clsOn.startsWith(PROFILE) ? s.profileClasses.profiles[Number(s.clsOn.slice(PROFILE.length))] : null;
          const args = Object.assign(onMaterial ? { materials: [onMaterial] } : onProfile ? { profiles: [onProfile] } : { ids: [s.typed && s.clsOn === 'type' ? s.typed.id : e.id] }, { system, code: code || null, name: cls });
          // A class from a library brings its system's facts, and its address and the classes above it while it is as it was taken.
          const facts = s.libFacts && s.libFacts.system === system ? s.libFacts : null;
          const edition = (chosen && chosen.edition) || (facts && facts.edition);
          if (edition) args.edition = String(edition);
          if (facts && facts.source) args.source = facts.source;
          if (facts && facts.dictionary_uri) args.dictionary_uri = facts.dictionary_uri;
          if (facts && (facts.code || '') === code && (facts.name || '') === cls) {
            if (facts.uri) args.uri = facts.uri;
            if (s.clsParents && facts.parents.length) args.parents = facts.parents;
          }
          steps.push({ tool: 'set_classification', args });
        }
        // Byt klass last, so that the steps before it are of the class the element has; named by its GlobalId, which it keeps.
        const rc = s.reclass;
        if (reclassable() && rc.to) {
          const predefined = rc.predefined || null; const objectType = String(rc.objectType || '').trim();
          if (predefined === 'USERDEFINED' && !objectType) return { steps: [], error: t('element.edit.ifcclass.err.objecttype') };
          const detach = !!(s.typed && rc.detach);
          const same = rc.to === e.typ && (predefined || '') === (rc.now.predefined || '') && (predefined !== 'USERDEFINED' || objectType === (rc.now.objectType || '')) && !detach;
          if (!same) {
            const args = { ids: [e.guid || e.id], ifc_class: rc.to, predefined_type: predefined };
            if (predefined === 'USERDEFINED') args.object_type = objectType;
            if (detach) args.detach = true;
            steps.push({ tool: 'change_class', args });
          }
        }
        return { steps };
      }
      /**
       * The steps into Ändringar, whole or not at all: one the write tools refuse takes back those before it. Closes when given.
       * @returns {Promise<number>} the steps added
       */
      async function apply() {
        if (s.adding || s.loading) return 0;
        const got = stepsOf();
        if (got.error) { s.error = got.error; render(); return 0; }
        if (!got.steps.length) { s.error = t('element.edit.err.none'); render(); return 0; }
        s.adding = true; s.error = ''; render();
        let added = 0;
        for (const step of got.steps) {
          const out = (await options.add(step.tool, step.args)) || {};
          if (out.error) {
            for (let i = 0; i < added; i++) await options.add('manage_changeset', { action: 'remove_last' });
            s.adding = false; s.error = String(out.error); render();
            return 0;
          }
          added++;
        }
        s.adding = false;
        options.onDone(added);
        return added;
      }

      /** A text field of the state's own key (an own set, a class). */
      const textField = (key, label, attrs) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value: s[key], inline: '' }, attrs || {})));
        input.addEventListener('input', () => { s[key] = String(input.value || ''); });
        return input;
      };
      const field = (key, label, attrs) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value: s.values[key] === undefined ? '' : String(s.values[key]), inline: '', 'data-element-edit-field': key }, attrs || {})));
        input.addEventListener('input', () => { s.values[key] = String(input.value || ''); });
        return input;
      };
      function valueField() {
        const own = s.pset === OWN;
        const p = own ? null : offered(template()).find((x) => x.name === s.prop);
        const attrs = { inline: '', 'data-element-edit-value': p ? p.kind : 'text' };
        if (p && (p.kind === 'boolean' || p.kind === 'enum')) {
          const opts = p.kind === 'boolean' ? [{ value: 'true', label: t('common.yes') }, { value: 'false', label: t('common.no') }] : (p.values || []).map((v) => ({ value: v, label: v }));
          return basic.select(t('element.edit.value'), [{ value: '', label: '–' }].concat(opts), s.value, (v) => { s.value = v; }, attrs);
        }
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label: t('element.edit.value'), value: s.value, inputmode: p && p.kind === 'number' ? 'decimal' : null, title: p && p.description ? p.description : null }, attrs)));
        input.addEventListener('input', () => { s.value = String(input.value || ''); });
        return input;
      }
      /** The storey and the material: a choice of storey, and the material's name and category, or its layers or parts as a line. */
      function placeRow() {
        const parts = [];
        if (s.storeys.length > 1 || (s.storeys.length && !s.storeyNow)) {
          parts.push(basic.select(t('element.edit.storey'), [{ value: '', label: s.storeyNow ? t('element.edit.type.keep', { name: s.storeyNow }) : t('element.edit.unchanged') }].concat(s.storeys.map((x) => ({ value: x, label: x }))), s.storey, (v) => { s.storey = v; }, { inline: '', 'data-element-edit-storey': '' }));
        }
        let line = null;
        const m = s.materialNow;
        if (materialFree()) {
          const input = /** @type {any} */ (h('dm-input', { label: t('element.edit.material'), value: s.material, inline: '', 'data-element-edit-material': '' }));
          input.addEventListener('input', () => { s.material = String(input.value || ''); });
          const cats = [{ value: '', label: '–' }].concat(writeTools.MATERIAL_CATEGORIES.map((c) => ({ value: c, label: t('element.edit.category.' + c) })));
          parts.push(input, basic.select(t('element.edit.category'), cats, s.category, (v) => { s.category = v; }, { inline: '', 'data-element-edit-category': '' }));
        } else if (m.kind === 'layers') {
          const list = (m.layers || []).map(([name, th]) => `${name || '–'} ${i18n.formatNumber(Number(th) || 0)} m`).join(' · ');
          line = h('p', { class: 'dm-help dm-xs', 'data-element-edit-layers': String((m.layers || []).length), text: m.from_type && m.type ? t('element.edit.layers.type', { type: m.type, list }) : t('element.edit.layers.own', { name: m.name || '–', list }) });
        } else {
          line = h('p', { class: 'dm-help dm-xs', 'data-element-edit-parts': m.kind, text: t('element.edit.material.parts', { list: (m.parts || []).map((x) => x || '–').join(' · ') }) });
        }
        return [parts.length ? h('div', { class: 'dm-row-wrap' }, parts) : null, line];
      }
      function propertyRow() {
        // The model's own templates (define_pset_template) are marked, after IfcOpenShell's.
        const sets = [{ value: '', label: '–' }].concat(s.templates.filter((x) => offered(x).length).map((x) => ({ value: x.name, label: x.own ? t('element.edit.pset.template', { name: x.name }) : x.name })), [{ value: OWN, label: t('element.edit.own') }]);
        const parts = [basic.select(t('element.edit.pset'), sets, s.pset, (v) => { s.pset = v; s.prop = ''; s.value = ''; render(); }, { inline: '', 'data-element-edit-pset': '' })];
        if (s.pset === OWN) {
          parts.push(textField('ownPset', t('element.edit.own.pset'), { 'data-element-edit-own': 'ownPset' }), textField('ownProp', t('element.edit.prop'), { 'data-element-edit-own': 'ownProp' }), valueField());
        } else if (s.pset) {
          const props = offered(template()).map((p) => ({ value: p.name, label: p.name }));
          parts.push(basic.select(t('element.edit.prop'), [{ value: '', label: '–' }].concat(props), s.prop, (v) => { s.prop = v; s.value = ''; render(); }, { inline: '', 'data-element-edit-prop': '' }));
          if (s.prop) parts.push(valueField());
        }
        if (s.pset) parts.push(basic.button({ label: t('element.edit.prop.add'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('element.edit.prop.add.tip'), 'data-element-edit-prop-add': '', onClick: addProperty }));
        const shown = (v) => (v === true ? t('common.yes') : v === false ? t('common.no') : typeof v === 'number' ? i18n.formatNumber(v) : String(v));
        return h('div', { class: 'dm-stack-xs' },
          ...s.more.map((r, i) => h('div', { class: 'dm-row', 'data-element-edit-more': String(i) }, h('span', { class: 'dm-grow dm-small', text: `${r.pset}.${r.name} = ${shown(r.value)}` }),
            basic.button({ icon: 'x', size: 'sm', variant: 'ghost', title: t('element.edit.prop.remove'), 'aria-label': t('element.edit.prop.remove'), 'data-element-edit-more-remove': String(i), onClick: () => { s.more.splice(i, 1); render(); } }))),
          h('div', { class: 'dm-row-wrap' }, parts));
      }
      /**
       * Klassificering: the element's classes as a line (its type's marked), one of them to take off, and a new class of one of the
       * model's systems or a new one (named as Praxi does), with its code and name, on the element's type unless the person chooses
       * the element alone. A class without a system cannot be named to the core, so it is not offered to take off.
       */
      /** A library chosen: its classes read (data/class-library), the earlier choice of a class let go. */
      function chooseLibrary(id) {
        s.lib = id; s.libTree = null; s.libPick = ''; s.libFacts = null; s.libQuery = '';
        if (!id) { render(); return; }
        s.libLoading = true; render();
        library.classesOf(id).then((tree) => { if (s.lib === id) s.libTree = tree; }, (err) => { if (s.lib === id) s.error = String((err && err.message) || err); })
          .finally(() => { if (s.lib !== id || s.gone) return; s.libLoading = false; render(); });
      }
      /**
       * A class of the library chosen: its system (the model's of the same name and a matching edition, or a new one), its code and
       * its name go into the fields, and its facts are kept for the step. @param {string} id
       */
      function pickClass(id) {
        const c = s.libTree ? s.libTree.classes.find((x) => x.id === id) : null;
        s.libPick = c ? id : ''; s.libFacts = null;
        if (c) {
          const sys = s.libTree.systems[c.system];
          const at = s.systems.findIndex((x) => x.name === sys.name && !(x.edition && sys.edition && x.edition !== sys.edition));
          if (at >= 0) s.clsSystem = String(at); else { s.clsSystem = NEW_SYSTEM; s.clsNew = sys.name; }
          s.clsCode = c.code || ''; s.clsName = c.name || '';
          s.libFacts = { system: sys.name, edition: sys.edition, source: sys.source, dictionary_uri: sys.uri, code: c.code, name: c.name, uri: c.uri, parents: c.parents };
        }
        render();
      }
      /** Ur bibliotek: the library, a search in it, the class and whether the classes above it come along. @returns {HTMLElement[]} */
      function libraryRow() {
        if (!s.libs.length) return [];
        const libs = s.libs.map((x) => ({ value: x.id, label: x.current ? t('element.edit.class.lib.current', { name: x.name }) : x.name }));
        const parts = [basic.select(t('element.edit.class.lib'), [{ value: '', label: '–' }].concat(libs), s.lib, (v) => chooseLibrary(v), { inline: '', title: t('element.edit.class.lib.tip'), 'data-element-edit-class-lib': '' })];
        const out = [];
        if (s.lib && s.libLoading) out.push(h('p', { class: 'dm-help dm-xs', 'data-element-edit-class-lib-loading': '', text: t('element.edit.class.lib.loading') }));
        if (!s.lib || !s.libTree) return [h('div', { class: 'dm-row-wrap' }, parts), ...out];
        const tree = s.libTree;
        if (!tree.classes.length) return [h('div', { class: 'dm-row-wrap' }, parts), h('p', { class: 'dm-help dm-xs', 'data-element-edit-class-lib-empty': '', text: t('element.edit.class.lib.empty') })];
        // The search changes the list of classes in place, so that the field keeps its focus while the person types.
        const optionsOf = (q) => {
          const found = library.search(tree, q);
          const indent = q.trim() ? () => '' : (c) => '\u00a0\u00a0'.repeat(c.depth);
          const group = tree.systems.length > 1 ? (c) => [tree.systems[c.system].name, tree.systems[c.system].edition].filter(Boolean).join(' ') : () => undefined;
          return { found, options: [{ value: '', label: '–' }].concat(found.matches.map((c) => ({ value: c.id, label: indent(c) + ([c.code, c.name].filter(Boolean).join(' ')), group: group(c) }))) };
        };
        const first = optionsOf(s.libQuery);
        const countText = (found) => (found.total > found.matches.length ? t('element.edit.class.lib.count', { n: i18n.formatNumber(found.matches.length), total: i18n.formatNumber(found.total) }) : found.total ? '' : t('element.edit.class.lib.none'));
        const count = h('p', { class: 'dm-help dm-xs', 'data-element-edit-class-lib-count': '', text: countText(first.found) });
        count.hidden = !countText(first.found);
        const pick = basic.select(t('element.edit.class.lib.class'), first.options, s.libPick, (v) => pickClass(v), { inline: '', 'data-element-edit-class-pick': '' });
        const query = /** @type {any} */ (h('dm-input', { label: t('element.edit.class.lib.search'), type: 'search', value: s.libQuery, inline: '', title: t('element.edit.class.lib.search.tip'), 'data-element-edit-class-search': '' }));
        query.addEventListener('input', () => {
          s.libQuery = String(query.value || '');
          const next = optionsOf(s.libQuery);
          /** @type {any} */ (pick).options = next.options;
          const words = countText(next.found); count.textContent = words; count.hidden = !words;
        });
        parts.push(query, pick);
        const picked = s.libFacts && s.libFacts.parents.length ? s.libFacts.parents : null;
        if (picked) {
          const along = /** @type {any} */ (h('dm-switch', { label: t('element.edit.class.lib.parents', { path: picked.map((p) => p.code || p.name).join(' › ') }), title: t('element.edit.class.lib.parents.tip'), 'data-element-edit-class-parents': '' }));
          along.checked = s.clsParents;
          along.addEventListener('change', () => { s.clsParents = !!along.checked; });
          parts.push(along);
        }
        return [h('div', { class: 'dm-row-wrap' }, parts), count];
      }
      /**
       * Karm och bågar of a typed door or window: the type's operation (a door) or partitioning (a window) and its lining's and panels'
       * measures, with a line that says they change on the type and so on its doors or windows. @returns {HTMLElement[]}
       */
      function fillRow() {
        const f = s.fill;
        if (!f) return [];
        const key = f.kind === 'door' ? 'operation' : 'partitioning';
        const values = f.kind === 'door' ? writeTools.DOOR_OPERATIONS : writeTools.WINDOW_PARTITIONS;
        const now = f[key] && values.includes(f[key]) ? [] : [{ value: '', label: f[key] ? t('element.edit.type.keep', { name: f[key] }) : t('element.edit.unchanged') }];
        const choice = basic.select(t('element.edit.fill.' + key), now.concat(values.map((v) => ({ value: v, label: v }))), s.fillValues[key] || f[key] || '', (v) => { s.fillValues[key] = v; }, { inline: '', title: t('element.edit.fill.' + key + '.tip'), 'data-element-edit-fill': key });
        const fields = FILL_MEASURES.map((m) => {
          const input = /** @type {any} */ (h('dm-input', { label: t('element.edit.fill.' + m), value: s.fillValues[m] === undefined ? '' : String(s.fillValues[m]), inline: '', inputmode: 'decimal', title: t('element.edit.fill.' + m + '.tip'), 'data-element-edit-fill': m }));
          input.addEventListener('input', () => { s.fillValues[m] = String(input.value || ''); });
          return input;
        });
        const line = h('p', { class: 'dm-help dm-xs', 'data-element-edit-fill-type': String(s.typed.id), text: t(f.kind === 'door' ? 'element.edit.fill.doors' : 'element.edit.fill.windows', { name: s.typed.name || s.typed.ifc_class, n: Number(f.occurrences) || 0 }) });
        return [h('strong', { class: 'dm-xs', text: t('element.edit.fill') }), line, h('div', { class: 'dm-row-wrap' }, choice, ...fields)];
      }
      /** Farligt ämne: the substance, what it is and where, and the element or its type; only where the templates offer Pset_Risk. */
      function hazardRow() {
        const r = risk(); const offer = substances(r);
        if (!offer.length) return null;
        const parts = [basic.select(t('element.edit.hazard'), [{ value: '', label: t('element.edit.unchanged') }].concat(offer.map((v) => ({ value: v, label: t('element.edit.hazard.' + v) }))), s.hazard, (v) => { s.hazard = v; }, { inline: '', title: t('element.edit.hazard.tip'), 'data-element-edit-hazard': '' })];
        if (r && r.properties.some((p) => p.name === 'NatureOfRisk')) parts.push(textField('hazardText', t('element.edit.hazard.text'), { title: t('element.edit.hazard.text.tip'), 'data-element-edit-hazard-text': '' }));
        if (s.typed) parts.push(basic.select(t('element.edit.hazard.on'), [{ value: 'element', label: t('element.edit.class.on.element') }, { value: 'type', label: t('element.edit.class.on.type', { name: s.typed.name || s.typed.ifc_class }) }], s.hazardOn, (v) => { s.hazardOn = v; }, { inline: '', title: t('element.edit.hazard.on.tip'), 'data-element-edit-hazard-on': '' }));
        return h('div', { class: 'dm-row-wrap' }, parts);
      }
      /** The classes a hit of the search may become: neither types, features nor the spatial structure, which change_class refuses. */
      const elementHits = (hits) => (Array.isArray(hits) ? hits : []).filter((x) => x && typeof x.class === 'string' && !x.occurrence_class && !writeTools.NOT_ELEMENTS.test(x.class) && !SPATIAL.test(x.class));
      let searchTimer = 0; let searchSeq = 0;
      /** Python's class search for the words given, after a pause in the typing; onHits draws the list in place. @param {() => void} onHits */
      function searchClasses(onHits) {
        clearTimeout(searchTimer);
        const r = s.reclass; const q = r.query.trim(); const seq = ++searchSeq;
        if (!q) { r.hits = []; r.searching = false; r.searchError = ''; onHits(); return; }
        r.searching = true; onHits();
        searchTimer = setTimeout(() => {
          ifcOps.classSearch(options.datasetId, q, SEARCH_HITS)
            .then((hits) => { if (seq === searchSeq && !s.gone) { r.hits = elementHits(hits); r.searchError = ''; } },
              (err) => { if (seq === searchSeq && !s.gone) { r.hits = []; r.searchError = String((err && err.message) || err); } })
            .finally(() => { if (seq !== searchSeq || s.gone) return; r.searching = false; onHits(); });
        }, SEARCH_DELAY);
      }
      /**
       * A class chosen to change to: its PredefinedType's values read (the search on the class's own name gives them all, the
       * deprecated ones left out), the element's own PredefinedType kept when it stays in its class, and its ObjectType offered.
       * @param {string} cls
       */
      function chooseClass(cls) {
        const r = s.reclass;
        r.to = cls; r.values = null; r.detach = false;
        r.predefined = cls && cls === e.typ ? r.now.predefined || '' : '';
        r.objectType = r.now.objectType || '';
        render();
        if (!cls) return;
        ifcOps.classSearch(options.datasetId, cls, SEARCH_HITS).then((hits) => {
          if (r.to !== cls || s.gone) return;
          const hit = (Array.isArray(hits) ? hits : []).find((x) => x && x.class === cls);
          r.values = hit ? (hit.predefined_types || []).filter((p) => p && !p.deprecated).map((p) => String(p.name)) : [];
          if (r.predefined && !r.values.includes(r.predefined)) r.predefined = '';
          render();
        }, (err) => { if (r.to !== cls || s.gone) return; r.values = []; s.error = String((err && err.message) || err); render(); });
      }
      /**
       * Klass: the element's class now, a search in English IFC words, the class to change to among the hits, its PredefinedType,
       * an ObjectType for USERDEFINED and, for a typed element, whether it leaves its type; with what happens to the type and that
       * the new class's sets show once the change is approved. @returns {HTMLElement[]}
       */
      function reclassRow() {
        if (!reclassable()) return [];
        const r = s.reclass; const now = r.now;
        const shown = [e.typ, now.predefined && now.predefined !== 'NOTDEFINED' ? now.predefined : ''].filter(Boolean).join(' ') + (now.objectType ? ` (${now.objectType})` : '');
        const line = h('p', { class: 'dm-help dm-xs', 'data-element-edit-ifcclass-now': '', text: t('element.edit.ifcclass.now', { cls: shown }) });
        const optionsOf = () => [{ value: '', label: '–' }].concat((r.to && !r.hits.some((x) => x.class === r.to) ? [r.to] : []).map((c) => ({ value: c, label: c })), r.hits.map((x) => ({ value: x.class, label: x.class })));
        const status = () => (r.searching ? t('element.edit.ifcclass.searching') : r.searchError ? r.searchError : r.query.trim() && !r.hits.length ? t('element.edit.ifcclass.none') : '');
        const note = h('p', { class: 'dm-help dm-xs', 'data-element-edit-ifcclass-status': '', text: status() });
        note.hidden = !status();
        const to = /** @type {any} */ (basic.select(t('element.edit.ifcclass.to'), optionsOf(), r.to, (v) => chooseClass(v), { inline: '', title: t('element.edit.ifcclass.to.tip'), 'data-element-edit-ifcclass-to': '' }));
        const query = /** @type {any} */ (h('dm-input', { label: t('element.edit.ifcclass.search'), type: 'search', value: r.query, inline: '', title: t('element.edit.ifcclass.search.tip'), 'data-element-edit-ifcclass-search': '' }));
        // The search changes the list in place, so that the field keeps its focus while the person types.
        query.addEventListener('input', () => {
          r.query = String(query.value || '');
          searchClasses(() => { to.options = optionsOf(); to.value = r.to; const words = status(); note.textContent = words; note.hidden = !words; });
        });
        const parts = [query, to];
        if (r.to && r.values && r.values.length) {
          parts.push(basic.select(t('element.edit.ifcclass.predefined'), [{ value: '', label: '–' }].concat(r.values.map((v) => ({ value: v, label: v }))), r.predefined, (v) => { r.predefined = v; render(); }, { inline: '', title: t('element.edit.ifcclass.predefined.tip'), 'data-element-edit-predefined': '' }));
        }
        if (r.to && r.predefined === 'USERDEFINED') {
          const input = /** @type {any} */ (h('dm-input', { label: t('element.edit.ifcclass.objecttype'), value: r.objectType, inline: '', title: t('element.edit.ifcclass.objecttype.tip'), 'data-element-edit-objecttype': '' }));
          input.addEventListener('input', () => { r.objectType = String(input.value || ''); });
          parts.push(input);
        }
        const typeName = s.typed ? s.typed.name || s.typed.ifc_class : '';
        if (r.to && s.typed) {
          const off = /** @type {any} */ (h('dm-switch', { label: t('element.edit.ifcclass.detach'), title: t('element.edit.ifcclass.detach.tip', { name: typeName }), 'data-element-edit-detach': '' }));
          off.checked = r.detach;
          off.addEventListener('change', () => { r.detach = !!off.checked; });
          parts.push(off);
        }
        return [h('strong', { class: 'dm-xs', text: t('element.edit.ifcclass') }), line, h('div', { class: 'dm-row-wrap' }, parts), note,
          r.to && s.typed ? h('p', { class: 'dm-help dm-xs', 'data-element-edit-ifcclass-typed': '', text: t('element.edit.ifcclass.typed', { name: typeName }) }) : null,
          r.to ? h('p', { class: 'dm-help dm-xs', 'data-element-edit-ifcclass-after': '', text: t('element.edit.ifcclass.after') }) : null].filter(Boolean);
      }
      function classRow() {
        const named = (c) => { const x = `${[c.code, c.name].filter(Boolean).join(' ') || '–'} (${[c.system, c.edition].filter(Boolean).join(' ') || '–'})`; return c.from_type ? t('element.edit.class.fromtype', { cls: x }) : x; };
        const ofMaterial = (c) => t('element.edit.class.ofmaterial', { cls: `${[c.code, c.name].filter(Boolean).join(' ') || '–'} (${[c.system, c.edition].filter(Boolean).join(' ') || '–'})`, material: c.material });
        const ofProfile = (c) => t('element.edit.class.ofprofile', { cls: `${[c.code, c.name].filter(Boolean).join(' ') || '–'} (${[c.system, c.edition].filter(Boolean).join(' ') || '–'})`, profile: c.profile });
        const mats = s.materialClasses; const profs = s.profileClasses;
        const list = s.classes.map(named).concat(mats.classes.map(ofMaterial), profs.classes.map(ofProfile));
        const line = h('p', { class: 'dm-help dm-xs', 'data-element-edit-classes': String(s.classes.length), 'data-element-edit-material-classes': String(mats.classes.length), 'data-element-edit-profile-classes': String(profs.classes.length), text: t('element.edit.class.now', { list: list.join(' · ') || t('element.edit.class.nothing') }) });
        const parts = [];
        const removable = s.classes.map((c, i) => ({ value: String(i), label: named(c), c })).concat(mats.classes.map((c, i) => ({ value: MATERIAL + i, label: ofMaterial(c), c })), profs.classes.map((c, i) => ({ value: PROFILE + i, label: ofProfile(c), c }))).filter((x) => x.c.system);
        if (removable.length) parts.push(basic.select(t('element.edit.class.remove'), [{ value: '', label: '–' }].concat(removable.map(({ value, label }) => ({ value, label }))), s.clsRemove, (v) => { s.clsRemove = v; }, { inline: '', title: t('element.edit.class.remove.tip'), 'data-element-edit-class-remove': '' }));
        const targets = (s.typed ? [{ value: 'type', label: t('element.edit.class.on.type', { name: s.typed.name || s.typed.ifc_class }) }] : [])
          .concat([{ value: 'element', label: t('element.edit.class.on.element') }], mats.materials.map((m, i) => ({ value: MATERIAL + i, label: t('element.edit.class.on.material', { name: m }) })), profs.profiles.map((p, i) => ({ value: PROFILE + i, label: t('element.edit.class.on.profile', { name: p }) })));
        if (targets.length > 1) parts.push(basic.select(t('element.edit.class.on'), targets, s.clsOn, (v) => { s.clsOn = v; }, { inline: '', title: t('element.edit.class.on.tip'), 'data-element-edit-class-on': '' }));
        if (s.systems.length) parts.push(basic.select(t('model.edit.class.system'), s.systems.map((x, i) => ({ value: String(i), label: [x.name, x.edition].filter(Boolean).join(' ') })).concat([{ value: NEW_SYSTEM, label: t('element.edit.class.new') }]), s.clsSystem, (v) => { s.clsSystem = v; render(); }, { inline: '', 'data-element-edit-class-system': '' }));
        if (s.clsSystem === NEW_SYSTEM) parts.push(textField('clsNew', t(s.systems.length ? 'element.edit.class.new' : 'model.edit.class.system'), { title: t('element.edit.class.system.tip'), 'data-element-edit-class-new': '' }));
        parts.push(textField('clsCode', t('model.edit.class.code'), { 'data-element-edit-class-code': '' }), textField('clsName', t('model.edit.class.name'), { 'data-element-edit-class-name': '' }));
        return [line, ...libraryRow(), h('div', { class: 'dm-row-wrap' }, parts)];
      }
      function render() {
        if (s.loading) { replace(el, h('strong', { class: 'dm-small', text: t('element.edit.title') }), h('p', { class: 'dm-help dm-xs', 'data-element-edit-loading': '', text: t('element.edit.loading') })); return; }
        const k = kind(); const c = common();
        const note = s.parameters && s.parameters.note ? String(s.parameters.note) : '';
        replace(el,
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('element.edit.title') }), h('span', { class: 'dm-help dm-xs', text: `${e.typ} #${e.id}` })),
          h('p', { class: 'dm-help dm-xs', text: t('element.edit.hint') }),
          s.parameters ? h('div', { class: 'dm-row-wrap' }, field('name', t('element.edit.name')),
            s.attrsNow ? field('description', t('element.edit.description')) : null, s.attrsNow && s.taggable ? field('tag', t('element.edit.tag'), { title: t('element.edit.tag.tip') }) : null,
            ...(MEASURES[k] || []).map((key) => field(key, t('element.edit.' + key), { inputmode: 'decimal' })),
            (k === 'wall' || k === 'slab') && s.types.length ? basic.select(t('element.edit.type'), [{ value: '', label: s.parameters.type ? t('element.edit.type.keep', { name: s.parameters.type }) : t('element.edit.type.none') }].concat(s.types.map((x) => ({ value: String(x.id), label: x.name || `#${x.id}` }))), s.type, (v) => { s.type = v; }, { inline: '', 'data-element-edit-type': '' }) : null,
            c ? basic.select(t('element.edit.status'), [{ value: '', label: t('element.edit.unchanged') }].concat(c.properties.find((p) => p.name === 'Status').values.map((v) => ({ value: v, label: STATUSES.includes(v) ? t('model.edit.props.status.' + v) : v }))), s.status, (v) => { s.status = v; }, { inline: '', 'data-element-edit-status': '' }) : null) : null,
          // The core's note is written for the AI (what to call instead); the person gets it in their language, the details in the log.
          note ? h('p', { class: 'dm-help dm-xs', 'data-element-edit-note': '', title: note, text: t('element.edit.note.fixed', { cls: e.typ }) }) : null,
          ...(s.parameters ? fillRow() : []),
          s.parameters ? hazardRow() : null,
          ...(s.parameters && !spatial ? placeRow() : []),
          s.parameters ? propertyRow() : null,
          ...(s.parameters ? classRow() : []),
          ...(s.parameters ? reclassRow() : []),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-element-edit-error': '', text: s.error }) : null,
          h('div', { class: 'dm-row-wrap' },
            s.parameters ? basic.button({ label: t('element.edit.add'), icon: 'plus', size: 'sm', loading: s.adding, title: t('element.edit.add.tip'), 'data-element-edit-add': '', onClick: () => apply() }) : null,
            basic.button({ label: t('common.cancel'), size: 'sm', variant: 'ghost', title: t('element.edit.cancel.tip'), 'data-element-edit-cancel': '', onClick: () => options.onDone(0) })));
      }
      render();
      load();
      return { el, id: e.id, state: s, apply, destroy: () => { s.gone = true; clearTimeout(searchTimer); } };
    }
    return { create, MEASURES };
  });
})();
