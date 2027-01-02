// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A ventilation control (OVK) that has been made, entered in one step (P-3351), in pure IFC and with the core's own tools: an IfcTask of the kind INSPECTION in the
 * diary, or under the upkeep's task when the OVK is planned, with an IfcApproval for what the protocol concludes, an IfcDocumentInformation each for the protocol and
 * the certificate (its ValidUntil the next day it names) and an IfcActionRequest for each remark, which the logbook follows as any other fault. A control made again
 * after defects is told apart by its name (data/ventilation-control `isAgain`): it moves no day. Who made it is an organisation, never a person. The app writes what
 * the person read in the protocol and judges nothing. Pure: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ventilation-record', ['data/log-steps', 'data/log-events', 'data/faults', 'data/fault-report', 'data/upkeep', 'data/ventilation-control'], (logSteps, logEvents, faults, report, upkeep, ventilation) => {
    /** A recurring control, the first before the system is taken in use, and a new one after defects. */ const KINDS = ['regular', 'first', 'again'];
    /** What the protocol concludes: the words that are written. */ const RESULTS = ['met', 'remarks', 'unmet'];
    const clean = (v) => String(v === null || v === undefined ? '' : v).trim(); const say = (key, p) => D.require('ui/i18n').t(key, p);

    /**
     * The upkeep an OVK of a system is made of: its own, else the building's only one when the model has no more than one system. @param {any} read data/log-events'
     * @param {{groups: number[], parts: number[]}|null} system data/ventilation-control systemsOf's, null for the building @param {number} [count] how many systems the model has @returns {any|null} data/upkeep's row
     */
    function planned(read, system, count = system ? 1 : 0) {
      const rows = upkeep.rowsOf(read).filter((r) => r.repeat && upkeep.isOvk(r.name)); const own = system ? new Set([...system.groups, ...system.parts]) : null;
      return (own && rows.find((r) => r.elements.some((id) => own.has(id)))) || (count < 2 && rows[0]) || null;
    }
    /**
     * The steps. @param {any} read @param {any[]} ops the change set's steps
     * @param {{kind: string, day: string, result?: string, until?: string, remarks?: string[], organisation?: string}} v remarks: one text each, looked through for personal data
     * @param {{guid: string, name?: string, row?: any}} on guid: the system or the building; name: the system's; row: the upkeep it is made of
     * @param {{protocol?: {name: string, sum: string}|null, certificate?: {name: string, sum: string}|null}} [files] kept beside the model (data/log-files)
     */
    function stepsOf(read, ops, v, on, files = {}) {
      const kind = KINDS.includes(v.kind) ? v.kind : KINDS[0]; const own = clean(on.name); const name = say('ovk.record.name.' + kind) + (own ? ': ' + own : ''); const day = logEvents.dayOf(v.day); const until = clean(v.until) ? logEvents.dayOf(v.until) : '';
      if (!day || (clean(v.until) && !until)) throw new Error(say('logbook.event.err.day')); if (until && until <= day) throw new Error(say('ovk.record.err.until'));
      const paper = (/** @type {'protocol'|'certificate'} */ key, more = {}) => { const purpose = say('ovk.record.paper.' + key); const f = files[key]; return Object.assign(f ? { name: f.name, sum: f.sum } : { name: purpose, identification: [purpose, own, day].filter(Boolean).join(' ') }, { day, purpose }, more); };
      /** One file for two systems (P-3351) is one document for each of their days: the core finds a document by its number and revision, so a second day with no revision would take the first one's place. */
      const apart = (/** @type {any} */ x) => {
        if (!x.sum) return x; const same = (/** @type {any} */ d, /** @type {any} */ u) => String(d || '') === day && String(u || '') === String(x.until || '');
        const taken = (read.papers || []).some((/** @type {any} */ p) => p.sum === x.sum && !same(p.day, p.until)) || ops.some((op) => op && op.tool === 'set_document' && op.args && op.args.identification === 'sha256:' + x.sum && !op.args.remove && !same(op.args.created, op.args.valid_until));
        return taken ? Object.assign(x, { revision: [day, x.until].filter(Boolean).join('/') }) : x;
      };
      const documents = [...(files.protocol ? [apart(paper('protocol'))] : []), ...(files.certificate || until ? [apart(paper('certificate', until ? { until } : {}))] : [])];
      const event = { name, kind: 'INSPECTION', day, elements: [on.guid], documents, actors: clean(v.organisation) ? [{ name: clean(v.organisation) }] : [], approval: v.result && RESULTS.includes(v.result) ? { status: say('ovk.record.result.' + v.result) } : null };
      const steps = logSteps.all(read, ops, [on.row ? Object.assign({ parent: on.row.guid }, event) : event]);
      const remarks = (v.remarks || []).map(clean).filter(Boolean); return steps.concat(faults.requestSteps(read, remarks.map((words) => ({ ident: report.numberOf(crypto.randomUUID()), words, subject: say('ovk.record.subject'), day, ids: [on.guid] }))));
    }
    return { KINDS, RESULTS, pointsOf: faults.pointsOf, planned, stepsOf };
  });
})();
