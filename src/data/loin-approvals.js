// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's answers to the requirements of a list (data/loin-review), told in the model itself (P-2796): each answer about an object or a
 * type as an IfcApproval of its own, with the answer as its status, the reason and the day, tied to the aspect (IfcMetric) of the requirement
 * (IfcObjective) it answers. They are the core's set_approval and go to Ändringar, where the person looks at them and approves; an AI is
 * offered no such step and is refused one on every way (ai/person-only, B-406), and no command makes them.
 *
 * Only an answer that holds is written: not one whose object has changed since, nor one to a requirement the model does not state. The name given
 * with an answer stays in the workspace; the IFC file gets a name only when the person types it for this. The identifier is the answer's key, so
 * the same answer is written once and changed in place.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/loin-approvals', ['data/datasets', 'data/loin-model', 'data/loin-review', 'data/loin-stale', 'data/model-approvals'], (datasets, inModel, review, stale, approvals) => {
    const str = (/** @type {any} */ v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** A change set takes no more steps than this at a time; the rest is told and goes the next time. */
    const MOST = 150;

    /**
     * What the model is to be told. @param {string} id the model @param {any[]} list the requirements @param {{organization?: string, person?: {given: string, family: string}|null}} [by] who answers, as typed for the model
     * @returns {Promise<{steps: Array<{tool: string, args: any}>, answers: number, already: number, unstated: number, changed: number, unread: boolean, left: number, others: number}>} already: written as they are; unstated: the model
     *   does not state the requirement; changed: to be looked at again; left: over MOST; others: approvals of this kind in the model without an answer here
     */
    async function plan(id, list, by = {}) {
      const meta = await datasets.get(id); if (/^IFC2X/i.test(str(meta && meta.model && meta.model.schema))) throw new Error(D.t('loin.approve.err.old'));
      const given = await review.answers(id); const { types, guids } = await review.links(id); const stated = await inModel.stated(id); const old = await stale.count(id, list); const again = old ? old.keys : new Set();
      const has = new Map((await approvals.read(id)).approvals.filter((/** @type {any} */ x) => x.identifier.startsWith(review.PREFIX)).map((/** @type {any} */ x) => [x.identifier, x]));
      /** @type {Map<string, {row: any, aspect: string, target: number, objective: any, x: any}>} */ const wanted = new Map(); const n = { already: 0, unstated: 0, changed: 0 };
      for (const row of list) {
        const objective = stated.find((o) => inModel.holds([o], inModel.stepsOf(row, [])));
        for (const element of await inModel.elementsFor(id, row.element, row.predefinedtype)) for (const aspect of review.aspectsOf(row)) {
          const type = types.get(element) || 0; const x = review.answerOf(given, row, aspect, guids.get(element) || '', guids.get(type) || '');
          if (x && !wanted.has(x.key)) wanted.set(x.key, { row, aspect, target: x.type ? type : element, objective, x });
        }
      }
      const steps = []; const firm = str(by.organization); const who = by.person && (str(by.person.given) || str(by.person.family)) ? by.person : null;
      for (const [key, { row, aspect, target, objective, x }] of wanted) {
        const metric = objective && objective.aspects.find((/** @type {any} */ a) => a.key === aspect);
        if (!metric) { n.unstated++; continue; } if (again.has(key)) { n.changed++; continue; }
        const args = { name: `${str(row.element)} · ${D.t('loin.matrix.col.' + aspect)}`, identifier: key, status: D.t('loin.review.' + x.answer), level: null, description: x.why || null, date: str(x.at).slice(0, 10), ids: [target], objective: objective.id, metric: metric.id };
        const was = has.get(key);
        if (was && was.status === args.status && was.description === str(args.description) && was.date === args.date && was.ids.includes(target) && (was.tied || []).includes(metric.id) && !firm && !who) { n.already++; continue; }
        steps.push({ tool: 'set_approval', args: Object.assign(args, firm || who ? approvals.roleArgs('given_by', firm, who) : {}) });
      }
      return Object.assign({ steps: steps.slice(0, MOST), answers: wanted.size, left: Math.max(0, steps.length - MOST), unread: !!old && old.read < old.of, others: Array.from(has.keys()).filter((key) => !given.has(key)).length }, n);
    }
    return { MOST, plan };
  });
})();
