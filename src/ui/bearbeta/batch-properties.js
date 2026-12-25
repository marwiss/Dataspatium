// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ändra de markerade's properties and material (P-489), beside its status, substance and quantities (ui/bearbeta/elements-batch):
 *
 * - Any property that IfcOpenShell's templates have for the marked elements' classes, one row each. *Gemensamma egenskaper* is a
 *   choice across classes: FireRating is written in each class's own common set (Pset_WallCommon, Pset_SlabCommon …), one
 *   set_properties step per set. A class without the property is left out and counted, never given a set of the app's own.
 * - A material by its name, with its category (assign), for the elements that take one: not for the spatial structure, nor for one
 *   whose material is a set (layers, a profile, constituents), which it would replace; those are changed in their type.
 *
 * - *Hämta värden från* one of the marked (P-539, the match of the CAD programs): a row for each property it has that the others can
 *   take and do not have alike, to look through and change before the steps are made; the element itself is left alone.
 *
 * A number is given in the unit shown at the field. The core takes lengths, areas, volumes and angles in metres and degrees and every
 * other measure in the file's own unit, so where the marked lie in several files each file gets the number in its own (P-1390), and a
 * value taken from an element is turned from the unit it stands in. Units the app cannot turn into one another are refused.
 *
 * The status and IsExternal are not offered: the status has its own field, and the core reads IsExternal from the rooms.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/batch-properties', ['ui/base', 'ui/basic', 'ai/model-ops', 'data/element-ids', 'data/bsdd-ids'], (base, basic, catalogue, elementIds, units) => {
    const { h, t, i18n } = base;
    /** The choice of set that stands for each class's own common set. */
    const COMMON = 'common';
    const KINDS = ['text', 'number', 'boolean', 'enum'];
    const SPATIAL = /^Ifc(Project|ProjectLibrary|Site|Building|BuildingStorey|Space|SpatialZone|Zone|ExternalSpatialElement|Facility|FacilityPart\w*|Bridge|BridgePart|Road|RoadPart|Railway|RailwayPart|MarineFacility|MarinePart)$/;
    const CATEGORIES = (catalogue.ENUMS && catalogue.ENUMS.material_categories) || [];
    const MOST = catalogue.LIMITS.max_ids;
    const onElement = (x) => !Array.isArray(x.targets) || !x.targets.length || x.targets.includes('element');
    /** Whether a set is a class's common one (Pset_WallCommon). */
    const isCommon = (name) => /^Pset_\w+Common$/.test(name);
    /** The properties of a set a row offers: single values the form has a field for. @param {any} tpl */
    const offered = (tpl) => tpl.properties.filter((p) => KINDS.includes(p.kind || 'text') && p.name !== 'Status' && p.name !== 'IsExternal' && !(tpl.name === 'Pset_Risk'));
    const setsOf = (templates) => (templates || []).filter((x) => onElement(x) && !/^Qto_/.test(x.name) && offered(x).length);
    const emptyRow = () => ({ pset: COMMON, prop: '', value: '' });
    const start = () => ({ rows: [emptyRow()], material: '', category: '', from: '' });
    /** The sets that say which one an element is (its serial number, its bar code): never taken over from another. */
    const OWN = /^Pset_(ManufacturerOccurrence|InstallationOccurrence|UtilityConsumptionPHistory)$/;
    /** A number in one unit as it is in another, both by their symbols; null where that cannot be told. @param {number} n @param {any} from @param {any} to */
    function turned(n, from, to) {
      if (String(from || '') === String(to || '')) return n;
      const a = from ? units.unitOf(from) : null; const b = to ? units.unitOf(to) : null;
      return a && b && a.measure && a.measure === b.measure ? units.convert(n, a, b) : null;
    }
    /** The unit a row's value is given in: the one shown at its field. */
    const unitOf = (elements, byClass, pset, prop) => { const hit = propertiesOf(elements, byClass, pset).find((x) => x.p.name === prop); return (hit && hit.p.unit) || ''; };
    /**
     * The rows that give the others an element's values: what its own sets have, by the common set where that is where it stands.
     * @param {Array<{id: number, typ: string}>} elements @param {Record<string, any[]>} byClass
     * @param {Array<{id: number, uppsattning: string, namn: string, varde: string}>} values of all the elements, with their ids as in elements
     *   enhet: the unit the file has the value in, where it says one; angle: the file's unit of a plane angle in radians
     * @param {number} from @param {(e: any) => any[]} [own] the templates of an element's class in its own file, when the elements lie in several
     */
    function rowsFrom(elements, byClass, values, from, own = (e) => byClass[String(e.typ || '')]) {
      const source = elements.find((e) => Number(e.id) === Number(from));
      if (!source) return [];
      const others = elements.filter((e) => Number(e.id) !== Number(from));
      const byId = new Map(elements.map((e) => [Number(e.id), e]));
      /** A value as the row's field would show it, null when its unit cannot be turned into the field's. */
      const shown = (v) => {
        const e = byId.get(Number(v.id)); const tpl = e && templateOf(own(e), v.uppsattning, v.namn); const p = tpl && offered(tpl).find((x) => x.name === v.namn);
        const n = p && p.kind === 'number' ? valueOf(p, v.varde) : undefined;
        if (typeof n !== 'number') return String(v.varde);
        // An angle is taken in degrees, and stands in the file in its own unit of it (`angle`, in radians) or the one beside the value.
        const angle = p.unit !== '°' ? null : !v.enhet ? v.angle : /^rad/i.test(v.enhet) ? 1 : /^(°|deg)/i.test(v.enhet) ? Math.PI / 180 : null;
        const got = p.unit === '°' ? (angle ? Number((n * angle * 180 / Math.PI).toPrecision(12)) : null) : turned(n, v.enhet || p.unit, unitOf(elements, byClass, isCommon(v.uppsattning) ? COMMON : v.uppsattning, v.namn));
        return got === null ? null : got === n ? String(v.varde) : String(got);
      };
      const has = new Map(values.map((v) => [`${v.id}|${v.uppsattning}|${v.namn}`, shown(v)]));
      const rows = [];
      for (const v of values.filter((x) => Number(x.id) === Number(from) && !OWN.test(x.uppsattning))) {
        const pset = isCommon(v.uppsattning) ? COMMON : v.uppsattning;
        const tpl = templateOf(own(source), v.uppsattning, v.namn);
        const p = tpl && offered(tpl).find((x) => x.name === v.namn);
        const there = shown(v); const value = p && p.kind === 'boolean' ? String(there).toLowerCase() : String(there);
        // A value the row could not give (several of an enumeration, a measure as text) is not offered.
        if (!p || there === null || (p.kind === 'boolean' && !/^(true|false)$/.test(value)) || valueOf(p, value) === undefined) continue;
        const differs = others.some((e) => { const to = templateOf(own(e), pset, v.namn); return !!to && String(has.get(`${e.id}|${to.name}|${v.namn}`) || '').toLowerCase() !== value.toLowerCase(); });
        if (differs) rows.push({ pset, prop: v.namn, value, from: Number(from) });
      }
      return rows.sort((a, b) => a.prop.localeCompare(b.prop));
    }

    /** The template of a class a row's set names, or null. @param {any[]} templates @param {string} pset @param {string} prop */
    const templateOf = (templates, pset, prop) => setsOf(templates).find((x) => (pset === COMMON ? isCommon(x.name) : x.name === pset) && (!prop || offered(x).some((p) => p.name === prop))) || null;
    /** The marked classes with their number of elements. @param {Array<{typ: string}>} elements */
    const classesOf = (elements) => { const out = new Map(); for (const e of elements) { const k = String(e.typ || ''); out.set(k, (out.get(k) || 0) + 1); } return out; };
    /**
     * The properties a row's set offers over the marked classes, by name, with the number of elements each reaches.
     * @param {Array<{id: number, typ: string}>} elements @param {Record<string, any[]>} byClass @param {string} pset
     */
    function propertiesOf(elements, byClass, pset) {
      const out = new Map();
      for (const [cls, n] of classesOf(elements)) {
        const seen = new Set();
        for (const x of setsOf(byClass[cls])) {
          if (pset === COMMON ? !isCommon(x.name) : x.name !== pset) continue;
          for (const p of offered(x)) {
            if (seen.has(p.name)) continue;
            seen.add(p.name);
            const had = out.get(p.name);
            if (had) had.n += n; else out.set(p.name, { p, n });
          }
        }
      }
      return Array.from(out.values()).sort((a, b) => a.p.name.localeCompare(b.p.name));
    }
    /** A value as set_properties takes it by its property's kind, or undefined when it is not of it. @param {any} p @param {string} raw */
    function valueOf(p, raw) {
      const v = String(raw).trim();
      if (p.kind === 'boolean') return v === 'true';
      if (p.kind === 'enum') return (p.values || []).includes(v) ? v : undefined;
      if (p.kind !== 'number') return v;
      const x = v.replace(/\s/g, '').replace(',', '.');
      return /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(x) ? Number(x) : undefined;
    }

    /**
     * The steps of the rows and the material, and the elements left out of each. @param {Array<{id: number, typ: string}>} elements
     * @param {Record<string, any[]>} byClass @param {{rows: any[], material: string, category: string}} chosen a row's `from`: the element its value was taken from, which is left alone
     * @param {Set<number>|null} [layered] the elements whose material is a set
     * @param {(e: any) => any[]} [own] the templates of an element's class in its own file, when the elements lie in several
     * @returns {{steps: Array<{tool: string, args: any}>, left: string[], error: string}}
     */
    function stepsFor(elements, byClass, chosen, layered = null, own = undefined) {
      const steps = []; const left = [];
      const sets = new Map();  // pset → ids and properties, so that two properties of one set go in one step
      for (const row of chosen.rows) {
        const typed = String(row.value).trim() !== '';
        if (!row.prop && !typed) continue;
        if (!row.prop) return { steps: [], left, error: t('model.batch.prop.err.prop') };
        if (!typed) return { steps: [], left, error: t('model.batch.prop.err.value', { prop: row.prop }) };
        if (row.prop === 'GlobalTradeItemNumber' && !elementIds.gtinOk(row.value)) return { steps: [], left, error: t('labels.err.gtin', { value: String(row.value).trim() }) };
        let missed = 0; const here = new Map(); const shown = own ? unitOf(elements, byClass, row.pset, row.prop) : '';
        for (const e of elements) {
          if (row.from !== undefined && Number(e.id) === row.from) continue;
          const tpl = templateOf(own ? own(e) : byClass[String(e.typ || '')], row.pset, row.prop);
          if (!tpl) { missed++; continue; }
          const p = offered(tpl).find((x) => x.name === row.prop); const typedAs = valueOf(p, row.value);
          if (typedAs === undefined) return { steps: [], left, error: t('model.batch.prop.err.kind', { prop: row.prop }) };
          const value = own && typeof typedAs === 'number' ? turned(typedAs, shown, p.unit) : typedAs;
          if (value === null) return { steps: [], left, error: t('model.batch.prop.err.unit', { prop: row.prop, from: shown || '–', to: p.unit || '–' }) };
          const key = JSON.stringify([tpl.name, value]);
          if (!here.has(key)) here.set(key, { name: tpl.name, ids: [], value });
          here.get(key).ids.push(Number(e.id));
        }
        for (const { name, ...x } of here.values()) {
          const key = `${name}|${x.ids.join(',')}`;
          if (!sets.has(key)) sets.set(key, { name, ids: x.ids, properties: [] });
          const list = sets.get(key).properties;
          const twin = list.find((p) => p.name === row.prop);
          if (twin) twin.value = x.value; else list.push({ name: row.prop, value: x.value });
        }
        if (missed) left.push(t('model.batch.prop.left', { n: missed, prop: row.prop }));
      }
      for (const x of sets.values()) for (let i = 0; i < x.ids.length; i += MOST) steps.push({ tool: 'set_properties', args: { ids: x.ids.slice(i, i + MOST), pset: x.name, properties: x.properties } });
      const material = String(chosen.material || '').trim();
      if (!material && chosen.category) return { steps: [], left, error: t('element.edit.err.category') };
      if (material) {
        const ids = elements.filter((e) => !SPATIAL.test(String(e.typ || '')) && !(layered && layered.has(Number(e.id)))).map((e) => Number(e.id));
        if (ids.length < elements.length) left.push(t('model.batch.material.left', { n: elements.length - ids.length }));
        for (let i = 0; i < ids.length; i += MOST) steps.push({ tool: 'assign', args: Object.assign({ ids: ids.slice(i, i + MOST), storey: null, material }, chosen.category ? { category: chosen.category } : {}) });
      }
      return { steps, left, error: '' };
    }
    /** Whether anything is given. @param {any} chosen */
    const given = (chosen) => chosen.rows.some((r) => r.prop || String(r.value).trim()) || !!String(chosen.material).trim() || !!chosen.category;

    /**
     * The fields: a row per property (its set, the property and its value) with a button for one more, and the material.
     * @param {Array<{id: number, typ: string}>} elements @param {Record<string, any[]>} byClass @param {any} st start()'s @param {() => void} render
     * @param {boolean} [materials] whether a material can be given (the file says which elements take one)
     */
    function fields(elements, byClass, st, render, materials = true) {
      const names = Array.from(new Set(Array.from(classesOf(elements).keys()).flatMap((cls) => setsOf(byClass[cls]).map((x) => x.name)))).sort();
      const input = (label, get, set, attrs) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ label, value: get(), inline: '' }, attrs)));
        el.addEventListener('input', () => set(String(el.value || '')));
        return el;
      };
      const rows = !names.length ? [h('p', { class: 'dm-help dm-xs', 'data-model-batch-no-props': '', text: t('model.batch.prop.none') })] : st.rows.map((row, i) => {
        const props = propertiesOf(elements, byClass, row.pset);
        const now = props.find((x) => x.p.name === row.prop);
        const tip = { title: (now && now.p.description) || t('model.batch.prop.value.tip') };
        const choices = !now ? null : now.p.kind === 'boolean' ? [{ value: 'true', label: t('common.yes') }, { value: 'false', label: t('common.no') }] : now.p.kind === 'enum' ? (now.p.values || []).map((v) => ({ value: v, label: v })) : null;
        return h('div', { class: 'dm-model-tool-fields', 'data-model-batch-row': String(i) },
          basic.select(t('model.batch.prop.set'), [{ value: COMMON, label: t('model.batch.prop.common') }].concat(names.map((n) => ({ value: n, label: n }))), row.pset, (v) => { Object.assign(row, { pset: v, prop: '', value: '', from: undefined }); render(); }, { inline: '', title: t('model.batch.prop.set.tip'), 'data-model-batch-pset': '' }),
          basic.select(t('model.batch.prop'), [{ value: '', label: '–' }].concat(props.map((x) => ({ value: x.p.name, label: x.n < elements.length ? t('model.batch.drop.count', { name: x.p.name, n: i18n.formatNumber(x.n), total: i18n.formatNumber(elements.length) }) : x.p.name }))), row.prop,
            (v) => { Object.assign(row, { prop: v, value: '', from: undefined }); render(); }, { inline: '', title: t('model.batch.prop.tip'), 'data-model-batch-prop': '' }),
          choices ? basic.select(t('element.edit.value'), [{ value: '', label: '–' }].concat(choices), row.value, (v) => { row.value = v; }, Object.assign({ inline: '', 'data-model-batch-value': '' }, tip))
            : input(now && now.p.kind === 'number' && now.p.unit ? t('element.edit.value.unit', { unit: now.p.unit }) : t('element.edit.value'), () => row.value, (v) => { row.value = v; }, Object.assign({ 'data-model-batch-value': '' }, tip, now && now.p.kind === 'number' ? { inputmode: 'decimal' } : {})),
          st.rows.length > 1 ? basic.button({ icon: 'x', size: 'sm', variant: 'ghost', title: t('model.batch.prop.remove'), 'aria-label': t('model.batch.prop.remove'), 'data-model-batch-row-remove': String(i), onClick: () => { st.rows.splice(i, 1); render(); } }) : null);
      });
      return [...rows,
        names.length ? basic.button({ label: t('model.batch.prop.add'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('model.batch.prop.add.tip'), 'data-model-batch-row-add': '', onClick: () => { st.rows.push(emptyRow()); render(); } }) : null,
        !materials ? null : h('div', { class: 'dm-model-tool-fields' },
          input(t('model.typemaker.material'), () => st.material, (v) => { st.material = v; }, { title: t('model.batch.material.tip'), 'data-model-batch-material': '' }),
          basic.select(t('model.typemaker.category'), [{ value: '', label: t('model.edit.props.unset') }].concat(CATEGORIES.map((c) => ({ value: c, label: t('element.edit.category.' + c) }))), st.category, (v) => { st.category = v; }, { inline: '', title: t('model.batch.category.tip'), 'data-model-batch-category': '' }))];
    }
    return { start, stepsFor, given, fields, propertiesOf, rowsFrom, emptyRow, COMMON };
  });
})();
