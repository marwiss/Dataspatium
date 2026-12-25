// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The design facts of a road or a road part (P-1947), in Struktur's *Ändra* for one that is there and in *Ny vägdel* for a new one:
 * the fields of Pset_RoadDesignCriteriaCommon in km/h, % and m (data/road-parts). A changed fact is written and an emptied one is taken away,
 * each as a step in Ändringar.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/road-part-form', ['ui/base', 'ui/basic', 'ui/bearbeta/op-form', 'data/road-parts', 'data/ifc-step', 'data/ifc-structure-rules', 'ai/write-tools'], (base, basic, opForm, roadParts, ifcStep, rules, writeTools) => {
    const { h, t } = base; const CHOICE = 'road-design';
    const label = (/** @type {any} */ f) => t('road.part.' + f.name) + (f.unit ? ` (${f.unit})` : '');
    /** The fields as ui/bearbeta/op-form has them, the speed in km/h only where the file names its unit. */
    const fields = (/** @type {number|null} */ speedUnit) => roadParts.fieldsFor(speedUnit).map((f) => ({ key: f.name, label: label(f), tip: t('road.part.' + f.name + '.tip'), type: /** @type {'number'|'text'} */ (f.by ? 'number' : 'text') }));
    const badText = (/** @type {{name: string, why: string}} */ bad) => `${t('road.part.' + bad.name)}: ${t(bad.why === 'number' ? 'field.err.number' : 'road.part.err.' + bad.why)}`;
    const is = (/** @type {string} */ choice) => choice === CHOICE;
    /** Struktur's choice for a row, none for one the set is not for. @param {any} row @param {{schema?: string|null}} [o] */
    const choicesFor = (row, o = {}) => (row && row.file === undefined && rules.schemaOf(o.schema || null) === 'IFC4X3' && roadParts.takes(row.c, row.p) && writeTools.has('set_properties') ? [{ id: CHOICE, icon: 'pencil', label: t('road.part.change'), tip: t('road.part.change.tip') }] : []);
    /** Adds a step, once the tools have come. @param {(name: string, args: any) => any} add @param {string} name @param {any} args @returns {Promise<any>} */
    async function put(add, name, args) { let out = add(name, args) || {}; if (out.pending && typeof out.pending.then === 'function') { await out.pending; out = add(name, args) || {}; } return (await out) || {}; }

    /**
     * The form for a row, of the same shape as ui/bearbeta/structure-new's. @param {{row: any, source: {key: string, bytes: () => Promise<Uint8Array|null>}, add: (name: string, args: any) => any, onDone?: () => void, onClose?: () => void}} options
     *   source: the file shown, with the steps approved in it
     */
    function create(options) {
      const { row } = options; const title = t('road.part.title', { name: row.n || row.c }); const el = h('div', { class: 'dm-stack-sm dm-field-rows', 'data-road-part': String(row.id), 'data-structure-change': CHOICE }, h('p', { class: 'dm-help dm-xs', text: t('road.part.reading') }));
      const s = { gone: false, form: /** @type {any} */ (null) };
      const ready = ifcStep.details('roadparts', options.source.key, options.source.bytes).then((/** @type {any} */ got) => {
        if (s.gone) return; const parts = roadParts.filledOf(got.parts); const part = parts.find((/** @type {any} */ x) => x.id === Number(row.id)); const before = roadParts.shownOf(part); const id = row.g ? String(row.g) : Number(row.id); const unit = part ? part.speedUnit : got.speedUnit;
        const taken = part ? roadParts.FIELDS.filter((f) => part.from[f.name]).map((f) => t('road.part.from', { what: label(roadParts.fieldsFor(part.from[f.name].speedUnit).find((x) => x.name === f.name)), value: part.facts[f.name], name: part.from[f.name].name || part.from[f.name].cls })) : [];
        s.form = opForm.create({ name: CHOICE, label: t('common.save'), tip: t('road.part.save.tip'), icon: 'check', grid: true, values: Object.assign({}, before), fields: fields(unit), go: async (/** @type {any} */ values) => {
          const step = roadParts.stepOf(values, before, unit); if (step.bad) return badText(step.bad); if (!step.properties.length && !step.gone.length) return t('road.part.same');
          if (step.properties.length) { const out = await put(options.add, 'set_properties', { ids: [id], pset: roadParts.PSET, properties: step.properties }); if (out.error) return out.error; for (const p of step.properties) before[p.name] = String(values[p.name]).trim(); }
          if (step.gone.length) { const out = await put(options.add, 'remove_properties', { ids: [id], pset: roadParts.PSET, properties: step.gone, confirm: true }); if (out.error) return out.error; for (const name of step.gone) before[name] = ''; }
          if (options.onDone) options.onDone(); return '';
        } });
        base.replace(el, h('p', { class: 'dm-help dm-xs', text: t('road.part.help') }), s.form.el, taken.length ? h('ul', { class: 'dm-stack-xs', 'data-road-part-from': '' }, taken.map((/** @type {string} */ x) => h('li', { class: 'dm-help dm-xs', text: x }))) : null,
          basic.button({ label: t('common.cancel'), size: 'sm', variant: 'ghost', title: t('model.structure.new.cancel.tip'), 'data-road-part-cancel': '', onClick: () => { if (options.onClose) options.onClose(); } }));
      }).catch((/** @type {any} */ err) => { D.log('road-part', err); if (!s.gone) base.replace(el, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) })); });
      return { el, title, state: s, ready, make: () => (s.form ? s.form.go() : Promise.resolve(false)), destroy: () => { s.gone = true; if (s.form) s.form.destroy(); el.remove(); } };
    }
    /** The facts of a new part, as its form's own fields: the step after the part is made, on its ref. @param {Record<string, any>} values @param {string} kind the PredefinedType chosen @param {number|null} speedUnit the file's @returns {{error: string}|{args: (ref: string) => any}|null} null when nothing is given */
    function stepOfNew(values, kind, speedUnit) {
      if (!roadParts.takes('IfcRoadPart', kind)) return null; const step = roadParts.stepOf(values, {}, speedUnit); if (step.bad) return { error: badText(step.bad) };
      return step.properties.length ? { args: (ref) => ({ ids: [ref], pset: roadParts.PSET, properties: step.properties }) } : null;
    }
    return { CHOICE, is, choicesFor, create, fields, stepOfNew };
  });
})();
