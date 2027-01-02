// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Events of the building's diary (data/log-events) as steps for Ändringar (P-2001), all with the core's own tools and pure IFC: the diary itself
 * when the model has none, an IfcTask per event with its day, its status COMPLETED, what it was done to, its documents, organisations, codes,
 * quantities and approval. Refs (new-1 ...) count from the list's own first step, as ai-panel's addSteps takes them. An approved event is
 * never changed or removed here: it is put right by a new one. An organisation is named, never a person. IFC2X3 is refused. Pure: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/log-steps', ['data/log-events'], (logEvents) => {
    /** The most elements a step takes. */ const MOST_IDS = 500;
    /** The types of IfcTaskTypeEnum in IFC4, and those IFC 4.3 added: an event of another kind is user defined, with the kind in its ObjectType. */
    const TYPES = ['ATTENDANCE', 'CONSTRUCTION', 'DEMOLITION', 'DISMANTLE', 'DISPOSAL', 'INSTALLATION', 'LOGISTIC', 'MAINTENANCE', 'MOVE', 'OPERATION', 'REMOVAL', 'RENOVATION'];
    const LATER = ['ADJUSTMENT', 'CALIBRATION', 'EMERGENCY', 'INSPECTION', 'SAFETY', 'SHUTDOWN', 'STARTUP', 'TESTING', 'TROUBLESHOOTING'];
    /** The steps that make something a later step can name. */
    const MAKES = new Set(['create_work_schedule', 'create_task', 'create_resource', 'create_action_request', 'create_project_order']);
    /** The most characters the core takes of a text given with a task: a longer description is written as an attribute, whole. */ const TEXT = 200;
    const clean = (v) => String(v === null || v === undefined ? '' : v).trim();
    /** @typedef {{tool: string, args: any}} Step */
    /** @param {Step[]} steps */ const refsIn = (steps) => steps.filter((s) => MAKES.has(s.tool)).length;

    /**
     * The step that makes the diary, or null when the model or a step before has one. @param {any} read data/log-events' @param {any[]} [ops] the change set's steps @returns {Step|null}
     */
    function diary(read, ops = []) {
      if (read.old) throw new Error(D.t('logbook.event.err.old'));
      if (read.diary || ops.some((op) => op && op.tool === 'create_work_schedule' && logEvents.isDiary(op))) return null;
      // A schedule's name is its own in the model; another program's may already be called so.
      const taken = new Set((read.names || []).concat(ops.filter((op) => op && op.tool === 'create_work_schedule').map((op) => op.name)).map((x) => clean(x).toLowerCase()));
      const own = D.t('logbook.diary'); let name = own; for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${own} ${n}`;
      return { tool: 'create_work_schedule', args: { name, identification: logEvents.DIARY, predefined_type: 'ACTUAL' } };
    }
    /**
     * The plan of a kind (data/log-events PLANS): the step that makes it when neither the model nor a step before has one, and what a task's step names it by, in a list
     * that begins with that step. @param {any} read @param {any[]} ops the change set's steps @param {string} role WASTE or MAINTENANCE @param {string} own its name @returns {{step: Step|null, schedule: string}}
     */
    function plan(read, ops, role, own) {
      if (read.plans[role]) return { step: null, schedule: read.plans[role].guid };
      const waits = ops.find((op) => op && op.tool === 'create_work_schedule' && logEvents.roleOf(op) === role); if (waits) return { step: null, schedule: waits.name };
      const taken = new Set((read.names || []).concat(ops.filter((op) => op && op.tool === 'create_work_schedule').map((op) => op.name)).map((x) => clean(x).toLowerCase())); let name = own; for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${own} ${n}`;
      return { step: { tool: 'create_work_schedule', args: { name, identification: role, predefined_type: 'PLANNED' } }, schedule: 'new-1' };
    }
    /** A kind as the schema has it: a type of its own, or user defined with the kind in ObjectType. @param {string} schema @param {string} given */
    function typeOf(schema, given) {
      const kind = clean(given).toUpperCase(); const own = !!kind && !TYPES.includes(kind) && !(/^IFC4X3/.test(schema) && LATER.includes(kind));
      return { predefined: kind && !own ? kind : null, attributes: own ? { PredefinedType: { enum: 'USERDEFINED' }, ObjectType: kind } : null };
    }
    /**
     * The steps of one event. The first makes its task, whose ref is `new-<at + 1>`.
     * @param {{schema: string, identification?: string, name: string, about?: string, kind?: string, day: string, from?: string, schedule?: string|number|null, parent?: string|number|null, elements?: Array<string|number>,
     *   documents?: Array<{name?: string, identification?: string, sum?: string, location?: string, day?: string, until?: string, purpose?: string, revision?: string}>, actors?: Array<{name: string, role?: string, userRole?: string}>,
     *   codes?: Array<{system: string, code?: string, name: string, uri?: string}>, amounts?: Array<{name: string, code?: string, value: number, unit: string}>, approval?: {name?: string, status: string, day?: string}|null}} o
     *   identification: what the event is known by elsewhere, such as in the control plan; schedule: the diary's GlobalId, ref or name; parent: the plan's task it was done of, instead of a schedule; documents: one in the app has the `sum` of its file
     * @param {number} [at] how many refs the steps before it in the list make @returns {Step[]}
     */
    function event(o, at = 0) {
      if (/^IFC2X/.test(o.schema)) throw new Error(D.t('logbook.event.err.old'));
      const name = clean(o.name); const day = logEvents.dayOf(o.day); const from = o.from ? logEvents.dayOf(o.from) : '';
      if (!name) throw new Error(D.t('logbook.event.err.name'));
      if (!day || (o.from && !from)) throw new Error(D.t('logbook.event.err.day'));
      if (from && from > day) throw new Error(D.t('logbook.event.err.order'));
      const ref = `new-${at + 1}`; const type = typeOf(o.schema, o.kind || '');
      const steps = /** @type {Step[]} */ ([]); const add = (tool, args) => { steps.push({ tool, args }); };
      add('create_task', Object.assign(o.parent ? { parent: o.parent } : { schedule: o.schedule }, { name, description: clean(o.about).length > TEXT ? null : clean(o.about) || null, predefined_type: type.predefined }, clean(o.identification) ? { identification: clean(o.identification) } : {}));
      add('set_task_time', Object.assign({ task: ref }, from && from !== day ? { actual_start: from } : {}, { actual_finish: day, completion: 1 }));
      add('set_entity_attributes', { id: ref, attributes: Object.assign({ Status: 'COMPLETED' }, clean(o.about).length > TEXT ? { Description: clean(o.about) } : {}, type.attributes || {}) });
      const ids = Array.from(new Set(o.elements || [])); for (let i = 0; i < ids.length; i += MOST_IDS) add('assign_phase', { ids: ids.slice(i, i + MOST_IDS), phase: ref });
      for (const x of o.documents || []) {
        // A file in the app is known by its sum and has no address; one on a server by its address.
        const identification = x.sum ? 'sha256:' + x.sum : clean(x.identification); const first = logEvents.dayOf(x.day); const until = logEvents.dayOf(x.until); const purpose = clean(x.purpose);
        add('set_document', Object.assign({ ids: [ref], name: clean(x.name) || null, identification: identification || null, location: clean(x.location) || null }, identification && (x.sum || first || until || purpose) ? { revision: clean(x.revision) } : {}, identification && first ? { created: first } : {}, identification && until ? { valid_until: until } : {}, identification && purpose ? { purpose } : {}));
      }
      for (const x of o.actors || []) add('assign_actor', { ids: [ref], organization: clean(x.name), role: x.userRole ? 'USERDEFINED' : x.role || null, user_role: clean(x.userRole) || null });
      for (const x of o.codes || []) add('set_classification', { ids: [ref], system: x.system, name: x.name, code: clean(x.code) || null, uri: clean(x.uri) || null });
      for (const x of o.amounts || []) add('create_resource', { name: clean(x.name) || name, kind: 'material', identification: clean(x.code) || null, tasks: [ref], quantity: { value: x.value, unit: x.unit } });
      // An approval is found by its name: the event's own, with its day, so that two inspections never share one.
      if (o.approval) add('set_approval', { ids: [ref], name: clean(o.approval.name) || `${name} ${day}`, status: o.approval.status, date: logEvents.dayOf(o.approval.day) || day });
      return steps;
    }
    /**
     * The steps of several events, with the diary first when one of them needs it and there is none. @param {any} read @param {any[]} ops the change set's steps
     * @param {any[]} events as `event` takes them, without schema and schedule @returns {Step[]}
     */
    function all(read, ops, events) {
      if (read.old) throw new Error(D.t('logbook.event.err.old'));
      const steps = /** @type {Step[]} */ ([]); let schedule = /** @type {any} */ (null);
      if (events.some((e) => !e.parent)) {
        const made = diary(read, ops);
        // One that waits is named: a ref here would be counted from this list's own first step.
        if (made) { steps.push(made); schedule = 'new-1'; } else schedule = read.diary ? read.diary.guid : ops.find((op) => op && op.tool === 'create_work_schedule' && logEvents.isDiary(op)).name;
      }
      for (const e of events) steps.push(...event(Object.assign({ schema: read.schema, schedule }, e), refsIn(steps)));
      return steps;
    }
    return { MOST_IDS, TYPES, LATER, diary, plan, typeOf, event, all, refsIn };
  });
})();
