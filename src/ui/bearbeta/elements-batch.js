// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ändra de markerade (PLAN 30 c, F197 b's "beslut för många element på en gång"; B3): the status (Ny, Befintlig, Rivs, Tillfällig,
 * Annan, Okänd or Ingen: IFC's PEnum_ElementStatus) and a hazardous substance for every element marked in the model view, as steps
 * of the change set, the card Ändringar. The status is one set_status step (ifc-model-ops catalogue 1.35.0) for all the marked
 * elements whose class has a common set with Status (Pset_WallCommon …, or Pset_<Class>TypeCommon for distribution elements and
 * furniture), which the core writes in each element's own set; the substance goes in Pset_Risk's RiskType with NatureOfRisk, one
 * step per class. Both only where IfcOpenShell's templates for the element's class offer them (Status as a choice; Pset_Risk with
 * RiskType as a choice, which is IFC 4.3): Python reads the templates of one element per class, once per file, when the editor opens. The elements
 * whose class has no such set are counted and said, never given a set of the app's own. Ta bort uppsättning (B-194) takes a
 * property or quantity set the marked elements hold of their own (read from the model's tables) off those that hold it, one
 * remove_psets step, which the approval confirms as a deletion. The steps go in whole or not at all.
 * *Räkna mängder* (PLAN 19 a) adds compute_quantities for the marked elements, base quantities measured on their geometry, in steps of
 * at most the catalogue's max_ids; any property of the classes' templates and a material come from ui/bearbeta/batch-properties
 * (P-489), an organisation and a document from ui/bearbeta/batch-relations (P-471), and a class and its properties from bSDD from
 * ui/bearbeta/class-bsdd (P-926, P-927). Räkna mängder shows only when the catalogue has the operation (ifc-model-ops catalogue 1.37.0).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/elements-batch', ['ui/base', 'ui/basic', 'data/ifc-ops', 'data/model', 'ai/write-tools', 'ai/model-ops', 'ui/bearbeta/number-series', 'ui/bearbeta/batch-properties', 'data/ifc-step', 'ui/bearbeta/batch-relations', 'ui/bearbeta/class-bsdd'], (base, basic, ifcOps, model, writeTools, catalogue, numberSeries, batchProps, step, relations, classBsdd) => {
    const { h, t, i18n, replace } = base;
    /** The statuses offered (PEnum_ElementStatus, as set_status takes them), as *Ändra* names them in words. */
    const STATUSES = ['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY', 'OTHER', 'NOTKNOWN', 'UNSET'];
    /** Pset_Risk's RiskType values for a substance in the material, in the app's order (as element-edit). */
    const SUBSTANCES = ['ASBESTOSEFFECTS', 'LEADEFFECTS', 'CHEMICALEFFECTS', 'HAZARDOUSDUST', 'SILICADUST', 'MATERIALEFFECTS'];

    /** Whether a template's set may go on the element itself, as its TemplateType says (B-194); one without targets may. */
    const onElement = (x) => !Array.isArray(x.targets) || !x.targets.length || x.targets.includes('element');
    /** The common set with Status as a choice among a class's templates, or null. @param {any[]} templates */
    const commonOf = (templates) => (templates || []).find((x) => onElement(x) && /Common$/.test(x.name) && x.properties.some((p) => p.name === 'Status' && p.kind === 'enum')) || null;
    /** Pset_Risk with RiskType as a choice, or null. @param {any[]} templates */
    const riskOf = (templates) => (templates || []).find((x) => onElement(x) && x.name === 'Pset_Risk' && x.properties.some((p) => p.name === 'RiskType' && p.kind === 'enum')) || null;
    const valuesOf = (tpl, name) => { const p = tpl && tpl.properties.find((x) => x.name === name); return p && Array.isArray(p.values) ? p.values : []; };

    /**
     * The steps for the marked elements: the status as one set_status step for the elements whose class's templates have it, and
     * per class the substance in Pset_Risk, and the elements left out of each.
     * @param {Array<{id: number, typ: string}>} elements @param {Record<string, any[]>} templatesByClass
     * @param {{status?: string, hazard?: string, text?: string, quantities?: boolean}} chosen quantities: compute_quantities for them all,
     *   in steps of at most max_ids elements, after the others
     * @returns {{steps: Array<{tool: string, args: any}>, noStatus: number, noHazard: number}}
     */
    function stepsFor(elements, templatesByClass, chosen) {
      const steps = []; let noStatus = 0; let noHazard = 0; const statused = [];
      const byClass = new Map();
      for (const e of elements) { const k = String(e.typ || ''); if (!byClass.has(k)) byClass.set(k, []); byClass.get(k).push(Number(e.id)); }
      for (const [cls, ids] of byClass) {
        const templates = templatesByClass[cls] || [];
        if (chosen.status) {
          const c = commonOf(templates);
          if (c && valuesOf(c, 'Status').includes(chosen.status)) statused.push(...ids);
          else noStatus += ids.length;
        }
        if (chosen.hazard) {
          const r = riskOf(templates);
          if (r && valuesOf(r, 'RiskType').includes(chosen.hazard)) {
            const props = [{ name: 'RiskType', value: chosen.hazard }];
            const text = String(chosen.text || '').trim();
            if (text && r.properties.some((p) => p.name === 'NatureOfRisk')) props.push({ name: 'NatureOfRisk', value: text });
            steps.push({ tool: 'set_properties', args: { ids, pset: r.name, properties: props } });
          } else noHazard += ids.length;
        }
      }
      if (statused.length) steps.unshift({ tool: 'set_status', args: { ids: statused, status: chosen.status } });
      if (chosen.quantities) {
        const ids = elements.map((e) => Number(e.id));
        for (let i = 0; i < ids.length; i += catalogue.LIMITS.max_ids) steps.push({ tool: 'compute_quantities', args: { ids: ids.slice(i, i + catalogue.LIMITS.max_ids) } });
      }
      return { steps, noStatus, noHazard };
    }

    /**
     * @param {{datasetId: string, elements: Array<{id: number, typ: string}>, ordered?: Array<{id: number, name?: string}>, centre?: (id: number) => number[]|null, where?: (id: number) => {datasetId: string, id: number}, ops?: () => any[], add: (name: string, args: any) => any, onDone: (added: number) => void}} options
     *   ordered: the same in the order they were marked, with their names, and centre: where one is, for Numrera i följd;
     *   where: the dataset and the STEP id of an element, when the marked lie in several files (P-12);
     *   add: a step into the change set ({error} when refused); onDone: closed, with the steps added
     * @returns {{el: HTMLElement, state: any, apply: () => Promise<number>, destroy: () => void}}
     */
    function create(options) {
      const elements = options.elements.slice();
      const s = { loading: true, error: '', templates: /** @type {Record<string, any[]>} */ ({}), perFile: /** @type {Map<string, any[]>} */ (new Map()), status: '', hazard: '', text: '', quantities: false, adding: false, left: '', gone: false, props: batchProps.start(), refers: relations.start(), layered: /** @type {Set<number>|null} */ (null), typeNames: /** @type {Map<number, string>} */ (new Map()),
        held: /** @type {Array<{name: string, qto: boolean, ids: number[]}>} */ ([]), drop: '' };
      /** Numrera i följd (P-122). */
      const series = numberSeries.create({ elements: options.ordered || elements, centre: options.centre, typeName: (id) => s.typeNames.get(Number(id)) || '', max: catalogue.LIMITS.max_ids, render: () => render() });
      /** Rad eller rutnät (P-721), for elements of one file whose change set the caller can show. */
      const pattern = options.ops && !options.where && elements.length > 1 ? D.require('ui/bearbeta/pattern-edit').create({ datasetId: options.datasetId, ids: elements.map((e) => Number(e.id)), ops: options.ops, add: options.add, onDone: options.onDone }) : null;
      const el = h('div', { class: 'dm-card dm-model-tool-fields', 'data-model-batch': String(elements.length) });

      const whereOf = (id) => (options.where ? options.where(Number(id)) : { datasetId: options.datasetId, id: Number(id) });
      /** The templates of an element's class as its own file has them, with its units (P-1390); undefined when all lie in one file. */
      const own = options.where ? (e) => s.perFile.get(whereOf(e.id).datasetId + '|' + String(e.typ || '')) || [] : undefined;
      /** The marked elements per file: their STEP ids there with the ids they are marked by. @returns {Map<string, Map<number, number>>} */
      function filesOf() {
        const out = new Map();
        for (const e of elements) { const at = whereOf(e.id); if (!out.has(at.datasetId)) out.set(at.datasetId, new Map()); out.get(at.datasetId).set(at.id, Number(e.id)); }
        return out;
      }
      /** The sets the marked elements hold of their own, by name over the files. */
      async function heldOf() {
        const out = new Map();
        for (const [id, own] of filesOf()) for (const x of await model.heldSets(id, Array.from(own.keys()))) {
          const key = x.name + '|' + x.qto; const was = out.get(key) || { name: x.name, qto: x.qto, ids: [] };
          was.ids.push(...x.ids.map((n) => own.get(n))); out.set(key, was);
        }
        return Array.from(out.values());
      }
      /** The names of the marked elements' types, for Numrera i följd (P-973); a file that cannot say leaves its own out. */
      async function typeNamesOf() {
        const out = new Map();
        for (const [id, own] of filesOf()) {
          const file = await model.original(id).catch(() => null);
          if (file && file.bytes) for (const [local, name] of await step.typeNames(file.bytes, Array.from(own.keys()))) out.set(own.get(local), name);
        }
        return out;
      }
      /** The elements whose material is a set, which a single one would replace; null when the file cannot say. */
      async function layeredOf() {
        const out = new Set();
        for (const [id, own] of filesOf()) {
          const file = await model.original(id).catch(() => null);
          if (!file || !file.bytes) return null;
          const sets = new Set(await step.materialSets(file.bytes));
          for (const [local, as] of own) if (sets.has(local)) out.add(as);
        }
        return out;
      }
      /** One of a file's plane angle unit in radians, which IFC's readers take where the project gives none; null when the file cannot say. @param {string} id */
      async function angleOf(id) {
        const file = await model.original(id).catch(() => null); if (!file || !file.bytes) return null;
        const units = await D.require('data/model-basis').load(file.bytes).then((x) => x.units, () => null); const unit = units && units.find((u) => u.kind === 'PLANEANGLEUNIT');
        return !units ? null : unit ? unit.factor : 1;
      }
      /** Hämta värden från one of the marked (P-539): its values as rows after those given by hand; '' takes them away again. @param {string} from */
      async function takeFrom(from) {
        s.error = ''; s.left = ''; s.props.from = from;
        const own = s.props.rows.filter((r) => r.from === undefined && (r.prop || String(r.value).trim()));
        s.props.rows = own.length ? own : [batchProps.emptyRow()];
        if (!from) { render(); return; }
        try {
          const values = [];
          for (const [id, at] of filesOf()) {
            const angle = await angleOf(id);
            for (const v of await model.ownValues(id, Array.from(at.keys()))) values.push(Object.assign(v, { id: at.get(Number(v.id)), angle }));
          }
          if (s.gone || s.props.from !== from) return;
          const rows = batchProps.rowsFrom(elements, s.templates, values, Number(from), own);
          if (rows.length) s.props.rows = own.concat(rows);
          if (!rows.length) s.left = t('model.batch.from.none');
        } catch (err) { s.error = String((err && err.message) || err); }
        render();
      }
      /** The marked to take values from, by name; many are found by marking fewer. */
      function fromField() {
        const named = (options.ordered || elements).slice(0, 200);
        return basic.select(t('model.batch.from'), [{ value: '', label: '–' }].concat(named.map((x) => ({ value: String(x.id), label: (/** @type {any} */ (x).name ? /** @type {any} */ (x).name + ' ' : '') + '#' + whereOf(x.id).id }))), s.props.from,
          (v) => { takeFrom(v).catch((err) => D.log('model', err)); }, { inline: '', title: t('model.batch.from.tip'), 'data-model-batch-from': '' });
      }
      /** The values the marked have of their own, for bSDD's properties, read when its part is opened. @type {any[]} */
      let ownValues = [];
      /** bSDD's class and properties for all the marked, by their classes. */
      const fromBsdd = classBsdd.create({ datasetId: options.datasetId, several: filesOf().size > 1 ? Array.from(filesOf().keys()) : undefined,
        prepare: async () => { const out = []; for (const [id, at] of filesOf()) for (const v of await model.ownValues(id, Array.from(at.keys()))) out.push(Object.assign(v, { id: at.get(Number(v.id)) })); ownValues = out; },
        targets: () => {
          const by = new Map();
          for (const e of elements) { const file = whereOf(e.id).datasetId; const k = file + '|' + String(e.typ || ''); if (!by.has(k)) by.set(k, { cls: String(e.typ || ''), file, templates: own ? own(e) : s.templates[e.typ] || [], ids: [] }); by.get(k).ids.push(Number(e.id)); }
          return [{ value: 'marked', label: t('model.batch.title', { n: i18n.formatNumber(elements.length) }), groups: Array.from(by.values(), ({ cls, file, templates, ids }) => ({ cls, file, target: { ids }, templates: templates.filter(onElement),
            blocked: (_set, name) => name === 'IsExternal' && /^Ifc(Wall|WallStandardCase|Door|Window|Roof|CurtainWall)$/.test(cls), current: (set, name) => { const mine = new Set(ids); return ownValues.filter((v) => v.uppsattning === set && v.namn === name && mine.has(Number(v.id))).map((v) => ({ id: Number(v.id), value: String(v.varde) })); } })) }];
        } });
      const classPart = /** @type {any} */ (h('details', { class: 'dm-more', 'data-model-batch-bsdd': '' }, h('summary', { text: t('bsddclass.batch'), 'data-tip': t('bsddclass.batch.tip') }), fromBsdd.classEl));
      classPart.addEventListener('toggle', () => { if (classPart.open) fromBsdd.start(); });
      async function load() {
        try {
          // One reading of each file, with an element of each class in it.
          const first = /** @type {Map<string, Map<string, number>>} */ (new Map());
          for (const e of elements) { const at = whereOf(e.id); const cls = String(e.typ || ''); if (!first.has(at.datasetId)) first.set(at.datasetId, new Map()); const of = /** @type {Map<string, number>} */ (first.get(at.datasetId)); if (!of.has(cls)) of.set(cls, at.id); }
          for (const [file, of] of first) {
            const got = await ifcOps.templatesOf(file, Array.from(of.values()));
            if (s.gone) return;
            Array.from(of.keys()).forEach((cls, i) => { s.perFile.set(file + '|' + cls, got[i] || []); if (!s.templates[cls]) s.templates[cls] = got[i] || []; });
          }
          s.typeNames = await typeNamesOf();
          s.layered = await layeredOf();
          s.held = await heldOf();
        } catch (err) { s.error = String((err && err.message) || err); }
        s.loading = false; render();
      }

      /** The steps into Ändringar, whole or not at all; closes when given. @returns {Promise<number>} the steps added */
      async function apply() {
        if (s.adding || s.loading) return 0;
        if (String(s.text || '').trim() && !s.hazard) { s.error = t('element.edit.err.hazard'); render(); return 0; }
        const numbered = series.steps();
        if (numbered.error) { s.error = numbered.error; render(); return 0; }
        if (!s.status && !s.hazard && !s.drop && !s.quantities && !numbered.steps.length && !batchProps.given(s.props) && !relations.given(s.refers) && !fromBsdd.given()) { s.error = t(writeTools.has('compute_quantities') ? 'model.batch.err.none.quantities' : 'model.batch.err.none'); render(); return 0; }
        const got = stepsFor(elements, s.templates, s);
        got.steps.unshift(...numbered.steps);
        const more = batchProps.stepsFor(elements, s.templates, s.props, s.layered, own);
        if (more.error) { s.error = more.error; render(); return 0; }
        got.steps.push(...more.steps);
        const refers = relations.stepsFor(elements, s.refers);
        if (refers.error) { s.error = refers.error; render(); return 0; }
        got.steps.push(...refers.steps);
        const taken = fromBsdd.steps();
        if (taken.error) { s.error = taken.error; render(); return 0; }
        got.steps.push(...taken.steps);
        // Ta bort uppsättning: off the marked elements that hold it, confirmed as a deletion before approval.
        const held = s.drop ? s.held.find((x) => x.name === s.drop) : null;
        if (held && held.ids.length) got.steps.push({ tool: 'remove_psets', args: { ids: held.ids, psets: [held.name], confirm: true } });
        s.left = [got.noStatus ? t('model.batch.noStatus', { n: got.noStatus }) : '', got.noHazard ? t('model.batch.noHazard', { n: got.noHazard }) : '', ...more.left].filter(Boolean).join(' ');
        if (!got.steps.length) { s.error = t('model.batch.err.nothing'); render(); return 0; }
        s.adding = true; s.error = ''; render();
        let added = 0;
        for (const one of got.steps) {
          const out = (await options.add(one.tool, one.args)) || {};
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

      function render() {
        if (s.loading) { replace(el, h('h4', { text: t('model.batch.title', { n: i18n.formatNumber(elements.length) }) }), h('dm-progress', { indeterminate: true, label: t('model.batch.loading') })); return; }
        const anyRisk = Object.values(s.templates).some((x) => riskOf(x));
        const text = /** @type {any} */ (h('dm-input', { label: t('element.edit.hazard.text'), title: t('element.edit.hazard.text.tip'), 'data-model-batch-hazard-text': '' }));
        text.value = s.text;
        text.addEventListener('input', () => { s.text = text.value; });
        let measure = null;
        if (writeTools.has('compute_quantities')) {
          measure = /** @type {any} */ (h('dm-switch', { label: t('model.batch.quantities'), title: t('model.batch.quantities.tip'), 'data-model-batch-quantities': '' }));
          measure.checked = s.quantities;
          measure.addEventListener('change', () => { s.quantities = !!measure.checked; });
        }
        replace(el,
          h('h4', { text: t('model.batch.title', { n: i18n.formatNumber(elements.length) }) }),
          h('p', { class: 'dm-help dm-xs', text: t('model.batch.help') }),
          basic.select(t('element.edit.status'), [{ value: '', label: t('element.edit.unchanged') }].concat(STATUSES.map((v) => ({ value: v, label: t('model.edit.props.status.' + v) }))), s.status, (v) => { s.status = v; }, { inline: '', 'data-model-batch-status': '' }),
          anyRisk ? basic.select(t('element.edit.hazard'), [{ value: '', label: '–' }].concat(SUBSTANCES.map((v) => ({ value: v, label: t('element.edit.hazard.' + v) }))), s.hazard, (v) => { s.hazard = v; }, { inline: '', title: t('element.edit.hazard.tip'), 'data-model-batch-hazard': '' }) : null,
          anyRisk ? text : h('p', { class: 'dm-help dm-xs', 'data-model-batch-no-risk': '', text: t('model.batch.noRisk') }),
          fromField(),
          ...batchProps.fields(elements, s.templates, s.props, render, !!s.layered),
          classPart, fromBsdd.propsEl,
          s.held.length ? basic.select(t('model.batch.drop'), [{ value: '', label: '–' }].concat(s.held.map((x) => ({ value: x.name, label: t('model.batch.drop.count', { name: x.name, n: i18n.formatNumber(x.ids.length), total: i18n.formatNumber(elements.length) }) }))),
            s.drop, (v) => { s.drop = v; }, { inline: '', title: t('model.batch.drop.tip'), 'data-model-batch-drop': '' }) : null,
          measure,
          ...relations.fields(s.refers),
          series.row(),
          pattern ? pattern.el : null,
          s.left ? h('p', { class: 'dm-help dm-xs', 'data-model-batch-left': '', text: s.left }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-model-batch-error': '', text: s.error }) : null,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('model.batch.apply'), icon: 'plus', size: 'sm', loading: s.adding, title: t('model.batch.apply.tip'), 'data-model-batch-apply': '', onClick: () => { apply().catch((err) => D.require('ui/overlays').failed(null, err)); } }),
            basic.button({ label: t('model.batch.cancel'), icon: 'x', size: 'sm', variant: 'ghost', title: t('model.batch.cancel.tip'), 'data-model-batch-cancel': '', onClick: () => options.onDone(0) })));
      }
      render();
      load();
      return { el, state: s, apply, destroy: () => { s.gone = true; el.remove(); } };
    }
    return { create, stepsFor, commonOf, riskOf };
  });
})();
