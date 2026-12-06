// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's control plan written into a copy of its IFC file, on request (PLAN 28.8, T5, B-106 A5 item 14, E9): the plan stays
 * BCF in the app (data/control-plan), and the export puts it where IFC has a place for it, so that nothing is kept twice.
 * - The plan is an IfcWorkPlan (PLANNED) that aggregates an IfcWorkSchedule (PLANNED), declared to the IfcProject with IfcRelDeclares.
 * - Each row of the plan, not cancelled, is an IfcTask: a control point is INSPECTION, or TESTING when it is checked by test or
 *   pressure test; a site visit is an ATTENDANCE milestone; a notice to the committee a milestone; a deviation a task of its own.
 *   IFC4 has none of INSPECTION, TESTING, so there the task is USERDEFINED with the word in ObjectType. Name is the title,
 *   Description the requirement, LongDescription the requirement's text from the statute book, Status and WorkMethod the plan's
 *   words, Identification the row's number and TaskTime the due date (ScheduleFinish).
 * - The rows of a stage are nested (IfcRelNests) in a summary task with the stage's name; the schedule controls the summary tasks
 *   and the rows without a stage (IfcRelAssignsToControl).
 * - The elements a row is about are assigned to its task (IfcRelAssignsToProcess), found in the file by their GlobalIds.
 * - Every GlobalId is made from what it stands for (data/ifc-step globalIdOf: a task's from its row's BCF guid, the plan's from the
 *   model dataset's id), so that two exports of the same plan can be compared and merged (F526 a).
 * - Each verification is an IfcApproval associated with the task (IfcRelAssociatesApproval): its result as Status, its date as
 *   TimeOfApproval, its value, unit and method as Description. Who verified, and the free notes, are left out: no names of people.
 * The new entities go just before the DATA section's ENDSEC, after the file's highest STEP id; the model's dataset is untouched.
 * IFC2X3 is refused (its IfcTask has another form). Asks nothing, fetches nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/control-plan-ifc', ['data/control-plan', 'data/ifc-step', 'data/model', 'data/datasets'], (controlPlan, ifcStep, model, datasets) => {
    const t = (key, vars) => D.t(key, vars);
    /** The methods that make a control point a test rather than an inspection. */
    const TESTS = new Set(['test', 'pressure']);
    /** A date or date and time as IfcDateTime (YYYY-MM-DDThh:mm:ss), or null. @param {any} v */
    function dateTime(v) {
      const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::(\d{2}))?)?/.exec(String(v || '').trim());
      return m ? `${m[1]}T${m[2] || '00:00'}:${m[3] || '00'}` : null;
    }
    /** IfcTask's PredefinedType and ObjectType for a row, in the file's schema. @param {any} p @param {boolean} x3 */
    function typeOf(p, x3) {
      const word = p.kind === 'visit' ? 'ATTENDANCE' : p.kind === 'point' ? (TESTS.has(p.method) ? 'TESTING' : 'INSPECTION') : '';
      if (word === 'ATTENDANCE' || (word && x3)) return { predefined: `.${word}.`, objectType: null };
      return { predefined: '.USERDEFINED.', objectType: word || (p.kind === 'notice' ? 'NOTICE' : 'DEVIATION') };
    }

    /**
     * A copy of an IFC file with a control plan in it.
     * @param {Uint8Array} bytes the model's IFC file
     * @param {{schema: string, maxId: number, project: number|null, found: Object<string, number>}} anchors as data/ifc-step anchors gives them
     * @param {any[]} points the rows of the plan, as data/control-plan list gives them
     * @param {{name?: string, now?: Date, key?: string}} [options] the plan's name, the time of the export and what names the plan's
     *   own GlobalIds (the model dataset's id): the same plan gives the same GlobalIds in every export (F526 a)
     * @returns {{bytes: Uint8Array, tasks: number, approvals: number, assigned: number}}
     */
    function build(bytes, anchors, points, options = {}) {
      if (!/^IFC4/.test(anchors.schema)) throw new Error(t('controlplan.ifc.err.schema', { schema: anchors.schema || '?' }));
      if (!anchors.project) throw new Error(t('controlplan.ifc.err.project'));
      const x3 = /^IFC4X3/.test(anchors.schema);
      const str = (v, max) => ifcStep.stepString(v, max);
      const opt = (v, max = 255) => (v === null || v === undefined || String(v).trim() === '' ? '$' : str(v, max));
      const own = options.key || 'control-plan';
      const gid = (key) => `'${ifcStep.globalIdOf(key)}'`;
      const refs = (ids) => `(${ids.map((i) => '#' + i).join(',')})`;
      let next = Math.max(0, Number(anchors.maxId) || 0) + 1;
      const lines = [];
      const add = (body) => { const id = next++; lines.push(`#${id}=${body};`); return id; };
      const now = dateTime((options.now || new Date()).toISOString()) || '';
      const rows = points.filter((p) => p && p.status !== 'void');
      const dues = rows.map((p) => dateTime(p.due)).filter(Boolean).sort();
      const name = options.name || t('controlplan.ifc.plan');
      const plan = add(`IFCWORKPLAN(${gid(own + ':plan')},$,${str(name, 255)},$,$,$,'${now}',$,${str(t('controlplan.ifc.purpose'), 255)},$,$,'${dues[0] || now}',${dues.length ? `'${dues[dues.length - 1]}'` : '$'},.PLANNED.)`);
      const schedule = add(`IFCWORKSCHEDULE(${gid(own + ':schedule')},$,${str(name, 255)},$,$,$,'${now}',$,$,$,$,'${dues[0] || now}',${dues.length ? `'${dues[dues.length - 1]}'` : '$'},.PLANNED.)`);
      add(`IFCRELAGGREGATES(${gid(own + ':aggregates')},$,$,$,#${plan},(#${schedule}))`);
      add(`IFCRELDECLARES(${gid(own + ':declares')},$,$,$,#${anchors.project},(#${plan}))`);
      let approvals = 0; let assigned = 0;
      const byStage = new Map(); const loose = [];
      rows.forEach((p, i) => {
        const type = typeOf(p, x3);
        const due = dateTime(p.due);
        const time = due ? add(`IFCTASKTIME($,$,$,$,$,$,'${due}',$,$,$,$,$,$,$,$,$,$,$,$,$)`) : null;
        const method = controlPlan.METHODS.includes(p.method) ? t('controlplan.method.' + p.method) : p.method;
        const milestone = p.kind === 'visit' || p.kind === 'notice' ? '.T.' : '.F.';
        const row = p.guid ? String(p.guid) : `${own}:row:${i}`;
        const task = add(`IFCTASK(${gid(row)},$,${str(p.title || t('controlplan.ifc.task'), 255)},${opt(p.requirement, 2000)},${type.objectType ? str(type.objectType) : '$'},'${i + 1}',${opt(p.requirementText, 2000)},${str(t('controlplan.status.' + p.status), 255)},${opt(method)},${milestone},$,${time ? '#' + time : '$'},${type.predefined})`);
        const elements = Array.from(new Set((p.elements || []).map((g) => anchors.found[String(g)]).filter((x) => Number.isInteger(x))));
        if (elements.length) { add(`IFCRELASSIGNSTOPROCESS(${gid(row + ':assign')},$,$,$,${refs(elements)},$,#${task},$)`); assigned += elements.length; }
        for (const v of p.verifications || []) {
          const what = [v.value !== '' && v.value !== null && v.value !== undefined ? `${v.value}${v.unit ? ' ' + v.unit : ''}` : '', controlPlan.METHODS.includes(v.method) ? t('controlplan.method.' + v.method) : v.method].filter(Boolean).join(' · ');
          const when = dateTime(v.date) || dateTime(v.ts);
          const approval = add(`IFCAPPROVAL(${opt(v.guid, 255)},${str(t('controlplan.ifc.approval'), 255)},${opt(what, 2000)},${when ? `'${when}'` : '$'},${str(t('controlplan.result.' + v.result), 255)},$,$,$,$)`);
          add(`IFCRELASSOCIATESAPPROVAL(${gid((v.guid ? String(v.guid) : `${row}:v:${approvals}`) + ':approval')},$,$,$,(#${task}),#${approval})`);
          approvals++;
        }
        const stage = String(p.stage || '').trim();
        if (stage) { if (!byStage.has(stage)) byStage.set(stage, []); byStage.get(stage).push(task); } else loose.push(task);
      });
      const roots = loose.slice();
      for (const [stage, tasks] of byStage) {
        const summary = add(`IFCTASK(${gid(`${own}:stage:${stage}`)},$,${str(stage, 255)},$,$,$,$,$,$,.F.,$,$,.NOTDEFINED.)`);
        add(`IFCRELNESTS(${gid(`${own}:stage:${stage}:nests`)},$,$,$,#${summary},${refs(tasks)})`);
        roots.push(summary);
      }
      if (roots.length) add(`IFCRELASSIGNSTOCONTROL(${gid(own + ':control')},$,$,$,${refs(roots)},$,#${schedule})`);
      // The new lines go just before the DATA section's ENDSEC, the last one in the file.
      const text = new TextDecoder('latin1').decode(bytes);
      const end = text.lastIndexOf('ENDSEC;');
      if (end < 0) throw new Error(t('model.err.notifc'));
      const added = new TextEncoder().encode(lines.join('\n') + '\n');
      const out = new Uint8Array(end + added.length + bytes.length - end);
      out.set(bytes.subarray(0, end), 0); out.set(added, end); out.set(bytes.subarray(end), end + added.length);
      return { bytes: out, tasks: rows.length + byStage.size, approvals, assigned };
    }

    /**
     * A model's control plan in a copy of its IFC file, for Exportera. @param {string} id the model dataset @returns {Promise<Blob>}
     */
    async function toIfc(id) {
      const points = await controlPlan.list(id);
      if (!points.some((p) => p.status !== 'void')) throw new Error(t('controlplan.ifc.err.none'));
      const file = await model.original(id);
      if (!file) throw new Error(t('model.err.nofile'));
      const guids = Array.from(new Set(points.flatMap((p) => (p.elements || []).map(String))));
      const mine = ifcStep.globalIdOf(`${id}:plan`);
      const anchors = await ifcStep.anchors(file.bytes, guids.concat(mine));
      // A file that already holds this plan (an export taken in again) would get its GlobalIds twice.
      if (anchors.found[mine] !== undefined) throw new Error(t('controlplan.ifc.err.again'));
      const meta = await datasets.get(id);
      const name = t('controlplan.ifc.name', { model: meta ? meta.name : '' });
      return new Blob([build(file.bytes, anchors, points, { name, key: id }).bytes], { type: 'application/x-step' });
    }

    return { build, toIfc, dateTime };
  });
})();
