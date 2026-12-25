// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Faults reported in the building and the work ordered for them (P-2549), in pure IFC: a report is an IfcActionRequest that controls the rooms it is about, the
 * order an IfcProjectOrder (MAINTENANCEWORKORDER) that the request controls, and the work an IfcTask in the plan for the upkeep (data/log-steps `plan`) with the points
 * to be done as the IfcProcedures nested in it. What is done is thereby told in the logbook as any other work of the plan (data/log-events).
 *
 * The four states are read from those: reported, ordered, started and done; a request may also be closed without an order. The status words are the ones IFC names for
 * each class: Schedule, Urgent and NoAction for a request, ISSUED, STARTED and DONE for an order. Who reported is never written: it stays in the file the report came in
 * (data/fault-report). The texts are looked through for personal data before they come here (ui/bearbeta/log-faults). Pure: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/faults', ['data/log-steps', 'data/log-events', 'data/control-due', 'data/fault-report'], (logSteps, logEvents, controlDue, report) => {
    const { lineOf } = report;
    const PLAN = 'MAINTENANCE';
    /** In the order they are followed; `noaction` is a request closed without an order. */ const STATES = ['reported', 'ordered', 'started', 'done', 'noaction'];
    /** How a report came, of IfcActionRequestTypeEnum. */ const WAYS = ['PHONE', 'EMAIL', 'VERBAL', 'POST'];
    /** What a report may be about, the choices of the form; the words chosen are what is written. */ const SUBJECTS = ['water', 'heat', 'electric', 'door', 'surface', 'equipment', 'outside', 'other'];
    const ENDED = /^(DONE|COMPLETED|CLOSED)$/i; const clean = (v) => String(v === null || v === undefined ? '' : v).trim(); const say = (key, p) => D.require('ui/i18n').t(key, p);
    /** @param {any} order */
    function stateOfOrder(order) {
      const status = clean(order.status); const tasks = order.tasks || [];
      if (ENDED.test(status) || (tasks.length && tasks.every((x) => x.done))) return 'done';
      return /^STARTED$/i.test(status) || tasks.some((x) => x.done || x.started) ? 'started' : 'ordered';
    }
    /**
     * @typedef {{key: number, request: any|null, orders: any[], order: any|null, state: string, urgent: boolean, ident: string, name: string, about: string, words: string, places: any[], tasks: any[], points: string[], due: string, day: string, late: boolean, actors: string[], documents: any[], other: string}} FaultRow
     *   order: the one that is followed, the least finished; tasks: those of it that are not done; points: theirs; other: a status of another program's own, as it is written
     */
    /** The reports with their orders, and the orders that answer none: what is left to do first. @param {any} read data/log-events' @param {string} [today] @returns {FaultRow[]} */
    function rowsOf(read, today = controlDue.today()) {
      const orders = new Map((read.orders || []).map((o) => [o.id, o])); const answered = new Set((read.requests || []).flatMap((r) => r.orders)); const rows = [];
      const row = (/** @type {any} */ request, /** @type {any[]} */ own) => {
        const by = own.map((o) => ({ o, state: stateOfOrder(o) })).sort((a, b) => STATES.indexOf(a.state) - STATES.indexOf(b.state)); const order = by.length ? by[0].o : null; const status = clean(request && request.status);
        const state = order ? by[0].state : /^NoAction$/i.test(status) ? 'noaction' : ENDED.test(status) ? 'done' : 'reported';
        const tasks = own.flatMap((o) => o.tasks); const left = tasks.filter((x) => !x.done); const main = request || order;
        const due = left.map((x) => x.due).filter(Boolean).sort()[0] || ''; const said = order ? clean(order.status) : status;
        rows.push({ key: main.id, request, orders: own, order, state, urgent: /^Urgent$/i.test(status), ident: main.ident, name: main.name, about: main.about, words: main.words, places: main.places.length ? main.places : own.flatMap((o) => o.places), tasks: left, points: left.flatMap((x) => x.points),
          due, day: tasks.map((x) => x.day).filter(Boolean).sort().pop() || '', late: !!due && due < today && state !== 'done', actors: Array.from(new Set(own.flatMap((o) => o.actors.map((a) => a.name)).filter(Boolean))), documents: main.documents || [],
          other: said && !ENDED.test(said) && !/^(Schedule|Urgent|NoAction|ISSUED|STARTED)$/i.test(said) ? said : '' });
      };
      for (const r of read.requests || []) row(r, r.orders.map((id) => orders.get(id)).filter(Boolean));
      for (const o of read.orders || []) if (!answered.has(o.id) && (!o.kind || ['MAINTENANCEWORKORDER', 'WORKORDER', 'NOTDEFINED'].includes(o.kind))) row(null, [o]);
      return rows.sort((a, b) => STATES.indexOf(a.state) - STATES.indexOf(b.state) || Number(b.urgent) - Number(a.urgent) || (a.due || '9999').localeCompare(b.due || '9999') || b.key - a.key);
    }

    /**
     * The steps that write reports in the model. @param {any} read @param {Array<{ident: string, name?: string, words: string, subject?: string, how?: string, day?: string, ids: Array<number|string>, documents?: Array<{name: string, sum: string}>}>} reports
     */
    function requestSteps(read, reports) {
      if (read.old) throw new Error(say('logbook.event.err.old')); const steps = /** @type {any[]} */ ([]);
      for (const x of reports) {
        const name = lineOf(x.name || x.words); if (!name) throw new Error(say('logbook.fault.err.words')); const day = logEvents.dayOf(x.day);
        steps.push({ tool: 'create_action_request', args: { name, identification: x.ident, description: clean(x.subject) || null, long_description: [clean(x.words), day ? say('logbook.fault.reported.on', { day }) : ''].filter(Boolean).join('\n'), predefined_type: WAYS.includes(x.how || '') ? x.how : null, status: null, ids: x.ids.length ? x.ids.slice(0, logSteps.MOST_IDS) : null } });
        const ref = 'new-' + logSteps.refsIn(steps); for (const d of x.documents || []) steps.push({ tool: 'set_document', args: Object.assign({ ids: [ref], name: d.name, identification: 'sha256:' + d.sum, location: null, revision: '' }, day ? { created: day } : {}) });
      }
      return steps;
    }
    /** The points of a text, a line each. @param {any} text */ const pointsOf = (text) => clean(text).split(/\r?\n/).map((x) => x.replace(/^[-•*]\s+/, '').trim()).filter(Boolean);
    /**
     * The steps that order the work for a report: the plan when there is none, its task with the points, and the order that ties them. @param {any} read @param {any[]} ops the change set's steps @param {FaultRow} row
     * @param {{what: string, due: string, organisation?: string, points?: string, urgent?: boolean}} v
     */
    function orderSteps(read, ops, row, v) {
      if (read.old) throw new Error(say('logbook.event.err.old')); const name = lineOf(v.what); if (!name) throw new Error(say('logbook.event.err.name'));
      const due = clean(v.due) ? logEvents.dayOf(v.due) : ''; if (clean(v.due) && !due) throw new Error(say('logbook.event.err.day'));
      const { step, schedule } = logSteps.plan(read, ops, PLAN, say('logbook.upkeep.schedule')); const steps = /** @type {any[]} */ (step ? [step] : []); const task = 'new-' + (steps.length + 1); const order = 'new-' + (steps.length + 2);
      const places = row.places.map((x) => x.id).slice(0, logSteps.MOST_IDS); const ident = row.ident.replace(/^F-/, ''); const points = pointsOf(v.points);
      steps.push({ tool: 'create_task', args: Object.assign({ schedule, name, identification: ident ? 'A-' + ident : null, description: null, predefined_type: 'MAINTENANCE' }, points.length ? { procedures: points } : {}) });
      steps.push({ tool: 'create_project_order', args: { name, identification: ident ? 'A-' + ident : null, description: row.about || null, long_description: clean(v.what) === name ? null : clean(v.what), predefined_type: 'MAINTENANCEWORKORDER', status: 'ISSUED', ids: places.length ? places : null, requests: row.request ? [row.request.id] : null, tasks: [task] } });
      if (due) steps.push({ tool: 'set_task_time', args: { task, start: due, finish: due } });
      if (places.length) steps.push({ tool: 'assign_phase', args: { ids: places, phase: task } });
      if (clean(v.organisation)) steps.push({ tool: 'assign_actor', args: { ids: [task, order], organization: clean(v.organisation), role: null, user_role: null } });
      if (row.request) steps.push(statusStep(row.request.id, v.urgent ? 'Urgent' : 'Schedule'));
      return steps;
    }
    const statusStep = (/** @type {number|string} */ id, /** @type {string} */ status) => ({ tool: 'set_entity_attributes', args: { id, attributes: { Status: status } } });
    /** The work has begun. @param {FaultRow} row @param {string} day */
    function startSteps(row, day) {
      const from = logEvents.dayOf(day); if (!from) throw new Error(say('logbook.event.err.day'));
      return [...row.tasks.flatMap((x) => [{ tool: 'set_task_time', args: { task: x.id, actual_start: from } }, statusStep(x.id, 'STARTED')]), statusStep(row.order.id, 'STARTED')];
    }
    /** The work is done; every point must be. @param {FaultRow} row @param {string} day @param {Array<number>} ticked the places of the points that are done */
    function doneSteps(row, day, ticked) {
      const on = logEvents.dayOf(day); if (!on) throw new Error(say('logbook.event.err.day')); if (row.points.some((_x, i) => !ticked.includes(i))) throw new Error(say('logbook.fault.err.points', { n: row.points.filter((_x, i) => !ticked.includes(i)).length }));
      if (row.tasks.some((x) => x.started && x.started > on)) throw new Error(say('logbook.event.err.order'));
      return [...row.tasks.flatMap((x) => [{ tool: 'set_task_time', args: { task: x.id, actual_finish: on, completion: 1 } }, statusStep(x.id, 'COMPLETED')]), statusStep(row.order.id, 'DONE')];
    }
    /** Closed without an order. @param {FaultRow} row */ const closeSteps = (row) => [statusStep(row.request.id, 'NoAction')];
    return { STATES, WAYS, SUBJECTS, PLAN, pointsOf, rowsOf, requestSteps, orderSteps, startSteps, doneSteps, closeSteps };
  });
})();
