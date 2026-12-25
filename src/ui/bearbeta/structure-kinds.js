// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ny … in Struktur for the structures beside the spatial one (P-62, B-196), after ui/bearbeta/structure-new's choices: a group in a
 * group, a built system in one of its class, an asset in an inventory, a schedule in a work plan, a task in a schedule or a task, a
 * cost item in a cost schedule or an item; and the marked elements to a task, a cost item or a type of their class. Ny struktur, over
 * the tree, starts one that the model has no row of yet: a group, a zone, a system, an asset, an inventory, a schedule or an estimate.
 * A choice shows where the core has the operation and the row's class takes it in the model's schema (create_group's parent, IfcRelNests
 * for tasks and cost items); each form (ui/bearbeta/op-form) makes one step in Ändringar.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/structure-kinds', ['ui/base', 'data/ifc-structure-rules', 'ai/write-tools', 'ui/bearbeta/structure-new', 'ui/bearbeta/op-form', 'ui/basic'], (base, rules, writeTools, structureNew, opForm, basic) => {
    const { t } = base;
    const PREFIX = 'kind-';
    const ICONS = { group: 'network', IfcGroup: 'folder', IfcZone: 'square-dashed', IfcAsset: 'package', IfcInventory: 'list-checks', plan: 'calendar-days', task: 'calendar-days', costs: 'list-checks', item: 'list-checks', to: 'link', analysis: 'cpu' };
    /** The groups that can start without a parent, per schema; IFC2X3's asset and inventory ask for values the form has not. */
    const GROUPS = { IFC2X3: ['IfcGroup', 'IfcZone', 'IfcSystem'], IFC4: ['IfcGroup', 'IfcZone', 'IfcSystem', 'IfcDistributionSystem', 'IfcBuildingSystem', 'IfcAsset', 'IfcInventory'],
      IFC4X3: ['IfcGroup', 'IfcZone', 'IfcSystem', 'IfcDistributionSystem', 'IfcBuiltSystem', 'IfcAsset', 'IfcInventory'] };
    /** What an inventory lists (IfcInventoryTypeEnum); its members follow it. */
    const INVENTORIES = ['ASSETINVENTORY', 'SPACEINVENTORY', 'FURNITUREINVENTORY'];
    /** Types whose elements take their shape from them: the core refuses another type (change_type). */
    const SHAPED = /^Ifc(Door|Window)(Type|Style)$/;
    const TOOLS = { plan: 'create_work_schedule', task: 'create_task', costs: 'create_cost_schedule', item: 'create_cost_item', 'to-task': 'assign_phase', 'to-item': 'assign_cost', 'to-type': 'change_type',
      'analysis-model': 'create_structural_model', 'analysis-node': 'create_structural_connection', 'analysis-line': 'create_structural_member', 'analysis-surface': 'create_structural_member', 'analysis-group': 'create_load_group', 'analysis-load': 'create_structural_load', 'analysis-edit': 'edit_structural_item' };
    const ANALYSIS = /^analysis-/;
    /** What a choice asks of the inspector's Analysmodell, whose forms make it; null for one of this file's own. @param {string} choiceId */
    const analysisOf = (choiceId) => (String(choiceId).startsWith(PREFIX + 'analysis-') ? choiceId.slice(PREFIX.length + 9) : null);
    const groupOf = (id) => (/^group-/.test(id) ? id.slice(6) : null);
    const toolOf = (id) => (groupOf(id) ? 'create_group' : TOOLS[id]);
    const is = (choice) => String(choice).startsWith(PREFIX);
    const refOf = (row) => (row.g ? String(row.g) : Number(row.id));
    const nameOf = (row) => row.n || row.c;
    const blank = (v) => String(v === undefined || v === null ? '' : v).trim();

    const choice = (id) => ({ id: PREFIX + id, icon: groupOf(id) ? ICONS[id.slice(6)] || ICONS.group : /^to-/.test(id) ? ICONS.to : id === 'analysis-edit' ? 'pencil' : ANALYSIS.test(id) ? ICONS.analysis : ICONS[id],
      label: t('model.structure.kind.' + id), tip: t(`model.structure.kind.${id}.tip`) });
    const offered = (ids, o) => ids.filter((id) => ((o && o.has) || writeTools.has)(toolOf(id))).map(choice);

    /**
     * What Ny … adds for a row of these structures. @param {any} row a node of Struktur @param {{schema?: string|null, has?: (name: string) => boolean}} o
     * @returns {Array<{id: string, icon: string, label: string, tip: string}>}
     */
    function choicesFor(row, o) {
      const schema = rules.schemaOf((o && o.schema) || null); const c = (row && row.c) || '';
      if (!schema || !row || row.file !== undefined) return [];
      if (c === 'IfcGroup') return offered(GROUPS[schema].map((x) => 'group-' + x), o);
      if (c === 'IfcBuildingSystem' || c === 'IfcBuiltSystem') return offered(['group-' + c], o);
      if (c === 'IfcInventory' && schema !== 'IFC2X3') return offered(['group-IfcAsset'], o);
      if (c === 'IfcWorkPlan') return row.n ? offered(['plan'], o) : [];
      if (c === 'IfcWorkSchedule') return offered(['task'], o);
      if (c === 'IfcTask') return offered(['task', 'to-task'], o);
      if (c === 'IfcCostSchedule') return offered(['item'], o);
      if (c === 'IfcCostItem') return offered(['item', 'to-item'], o);
      if (c === 'IfcStructuralAnalysisModel') return offered(['analysis-node', 'analysis-line', 'analysis-surface', 'analysis-group', 'analysis-edit'], o);
      if (/^IfcStructural(PointConnection|(Curve|Surface)Member(Varying)?)$/.test(c)) return offered(['analysis-load', 'analysis-edit'], o);
      if (/^IfcStructural(Load(Group|Case)|(Point|Linear|Planar|Curve|Surface)Action(Varying)?)$/.test(c)) return offered(['analysis-edit'], o);
      return /^Ifc\w+Type$/.test(c) && !SHAPED.test(c) && row.g ? offered(['to-type'], o) : [];
    }
    /** What Ny struktur starts in a model of the schema. @param {{schema?: string|null, has?: (name: string) => boolean}} o */
    function startsFor(o) {
      const schema = rules.schemaOf((o && o.schema) || null);
      return schema ? offered(GROUPS[schema].map((x) => 'group-' + x).concat(['plan', 'costs', 'analysis-model']), o) : [];
    }

    /** The marked objects a choice takes: a zone its spaces, a type the elements of its class, the others elements. @param {string} id @param {any} row @param {any[]} marked @param {string|null} schema */
    function takenOf(id, row, marked, schema) {
      const list = (marked || []).filter((m) => m && String(m.id) !== String(row.id)); const cls = groupOf(id);
      if (id === 'to-type') return list.filter((m) => m.x && String(m.c).replace(/(StandardCase|ElementedCase)$/, '') + 'Type' === row.c);
      if (cls === 'IfcInventory') return [];
      return cls && ICONS[cls] !== ICONS.IfcGroup && cls !== 'IfcAsset' ? structureNew.membersFor(cls, list, schema) : list.filter((m) => m.x && !m.s);
    }

    /**
     * The step of a choice: {tool, args}, or {error} in the person's words.
     * @param {string} choiceId @param {any} row the row it goes under; the IfcProject for one that starts a structure @param {Record<string, any>} v
     * @param {{schema?: string|null, marked?: any[]}} [o] @returns {{tool: string, args: any}|{error: string}}
     */
    function stepFor(choiceId, row, v, o = {}) {
      const id = choiceId.slice(PREFIX.length); const tool = toolOf(id); const old = rules.schemaOf(o.schema || null) === 'IFC2X3';
      const root = row.c === 'IfcProject'; const cls = groupOf(id); const name = blank(v.name); const code = blank(v.identification) || null;
      const ids = takenOf(id, row, o.marked || [], o.schema || null).map(refOf);
      if (/^to-/.test(id)) {
        if (!ids.length) return { error: t(`model.structure.kind.${id}.none`) };
        return { tool, args: id === 'to-type' ? { ids, type: refOf(row) } : id === 'to-task' ? { ids, phase: refOf(row), remove: null } : { ids, item: refOf(row), quantity_name: null, remove: null } };
      }
      if (!name) return { error: t('model.structure.new.noname') };
      if (cls) {
        if (old && !ids.length) return { error: t('model.structure.new.group.members') };
        return { tool, args: { ifc_class: cls, name, description: blank(v.description) || null, object_type: null, long_name: null, predefined_type: cls === 'IfcInventory' ? v.kind : null,
          ids: ids.length ? ids : null, parent: root ? null : refOf(row), spatial: null, origin_port: null } };
      }
      // IFC2X3 asks for an identification of schedules and tasks: the name, where none is given.
      const identification = code || (old ? name : null);
      if (id === 'plan') return { tool, args: { name, identification, description: null, predefined_type: 'PLANNED', start: blank(v.start) || null, finish: null, plan: root ? null : row.n } };
      if (id === 'costs') return { tool, args: { name, identification, description: null, predefined_type: 'ESTIMATE', status: null, currency: blank(v.currency).toUpperCase() || null } };
      const under = /Schedule$/.test(row.c) ? { schedule: refOf(row), parent: null } : { schedule: null, parent: refOf(row) };
      if (id === 'item') return { tool, args: Object.assign(under, { name, identification: old ? null : code, description: null, values: null, quantities: null }) };
      const start = blank(v.start) || null; const finish = blank(v.finish) || null;
      if (start && finish && finish < start) return { error: t('schedule4d.err.order') };
      return { tool, args: Object.assign(under, { name, identification, description: null, predefined_type: null, milestone: null, start, finish, duration: null, after: null }) };
    }

    /**
     * The form of a choice, of the same shape as ui/bearbeta/structure-new's.
     * @param {{choice: string, row: any, schema?: string|null, currency?: string, marked?: () => any[], add: (name: string, args: any) => any, onDone?: () => void, onClose?: () => void}} options
     */
    function create(options) {
      const { row } = options; const id = options.choice.slice(PREFIX.length); const cls = groupOf(id); const old = rules.schemaOf(options.schema || null) === 'IFC2X3';
      const marked = () => (options.marked ? options.marked() || [] : []);
      const count = () => takenOf(id, row, marked(), options.schema || null).length;
      const said = (/** @type {number} */ n) => (n ? t('model.structure.kind.taken', { n }) : t(/^to-/.test(id) ? `model.structure.kind.${id}.none` : 'model.structure.kind.empty'));
      let n = count();
      const field = (key, label, tip, more) => Object.assign({ key, label: t(label), tip: t(tip) }, more);
      const code = field('identification', 'schedule4d.col.beteckning', 'schedule4d.add.identification.tip');
      const fields = /^to-/.test(id) ? [] : [field('name', 'model.structure.new.name', 'model.structure.kind.name.tip')].concat(
        cls === 'IfcInventory' ? [field('kind', 'model.structure.new.predefined', 'model.structure.kind.inventory.tip', { type: 'select', options: () => INVENTORIES.map((x) => ({ value: x, label: t('model.structure.kind.inventory.' + x) })) })] : [],
        cls ? [field('description', 'model.structure.kind.description', 'model.structure.kind.description.tip')] : [],
        id === 'plan' ? [field('start', 'schedule4d.start', 'model.structure.kind.plan.start.tip', { type: 'date' })] : [],
        id === 'costs' ? [field('currency', 'costs5d.col.valuta', 'model.structure.kind.costs.currency.tip')] : [],
        id === 'task' || (id === 'item' && !old) ? [code] : [],
        id === 'task' ? [field('start', 'schedule4d.start', 'schedule4d.add.start.tip', { type: 'date' }), field('finish', 'schedule4d.finish', 'schedule4d.add.finish.tip', { type: 'date' })] : []);
      const title = t(`model.structure.kind.${id}.title`, { name: nameOf(row) });
      const form = opForm.create({ name: options.choice, title: row.c === 'IfcProject' ? t('model.structure.kind.' + id).replace(/ …$/, '') : title, label: t('model.structure.new.add'), tip: t('model.structure.new.add.tip', { tool: toolOf(id) }),
        values: { name: '', kind: INVENTORIES[0], currency: '' }, fields,
        go: async (v) => {
          const step = stepFor(options.choice, row, v, { schema: options.schema || null, marked: marked() });
          if ('error' in step) return step.error;
          let out = options.add(step.tool, step.args) || {};
          if (out.pending && typeof out.pending.then === 'function') { await out.pending; out = options.add(step.tool, step.args) || {}; }
          out = (await out) || {};
          if (out.error) return out.error;
          if (options.onDone) options.onDone();
          return '';
        } });
      const el = base.h('div', { class: 'dm-stack-sm dm-field-rows', 'data-structure-kind': id }, form.el,
        /^to-/.test(id) || (cls && cls !== 'IfcInventory') ? base.h('p', { class: 'dm-help dm-xs', 'data-structure-kind-taken': String(n), text: said(n) }) : null);
      el.append(basic.button({ label: t('common.cancel'), size: 'sm', variant: 'ghost', title: t('model.structure.new.cancel.tip'), 'data-structure-kind-cancel': '', onClick: () => { if (options.onClose) options.onClose(); } }));
      /** What is marked has changed: the count follows, and a refusal for want of it goes. */
      function sync() {
        const x = el.querySelector('[data-structure-kind-taken]'); if (!x || count() === n) return;
        n = count(); x.setAttribute('data-structure-kind-taken', String(n)); x.textContent = said(n);
        if (form.state.error) { form.state.error = ''; form.render(); }
      }
      return { el, title: /^to-/.test(id) ? title : '', state: form.state, make: form.go, sync, destroy: () => { form.destroy(); el.remove(); } };
    }
    return { is, analysisOf, choicesFor, startsFor, takenOf, stepFor, create };
  });
})();
