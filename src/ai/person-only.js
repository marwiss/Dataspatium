// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What only a person does in a model: approve and sign (B-404, P-2782). An AI is never offered the operations in OPERATIONS, and a
 * step of one is refused wherever an AI's step comes in: the AI panel's change set (ai/step-writer, ai/write-tools), a script of the
 * AI's, the assistant's and the bridge's commands, their plans and the server's copies. Nor does an AI change an approval that is
 * there: set_entity_attributes takes any instance, so the instance's class is looked up in the model's file; nor says it in another
 * way that something is approved, by a status or a property with the words in data/approval-words (P-2896). The operations stay in
 * the core, in the interface and as `model.<operation>` for the person's own code. A new operation of the core that approves or signs
 * is added here: tools/check_ways.py fails until it is.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/person-only', ['data/approval-words'], (words) => {
    const OPERATIONS = ['set_approval'];
    /** The classes of approvals and of what ties them to things and to people, in IFC2X3, IFC4 and IFC 4.3. */
    const CLASSES = ['IFCAPPROVAL', 'IFCAPPROVALRELATIONSHIP', 'IFCRESOURCEAPPROVALRELATIONSHIP', 'IFCRELASSOCIATESAPPROVAL', 'IFCAPPROVALACTORRELATIONSHIP', 'IFCAPPROVALPROPERTYRELATIONSHIP'];
    /** Their attributes. A step that sets none of them cannot approve, so the file need not be read for it. */
    const ATTRIBUTES = new Set(['Identifier', 'Name', 'Description', 'Status', 'ApprovalStatus', 'Level', 'ApprovalLevel', 'Qualifier', 'ApprovalQualifier', 'TimeOfApproval', 'ApprovalDateTime', 'RequestingApproval',
      'GivingApproval', 'RelatedObjects', 'RelatingApproval', 'RelatedApproval', 'RelatedApprovals', 'RelatedResourceObjects', 'Actor', 'Approval', 'Role', 'ApprovedProperties']);
    const SAID = 'only the person approves and signs, also by a status or a property that says so, in the model\'s own form or with code of their own: leave the approval to them, and say in your answer what there is to approve';
    const plain = (tool) => String(tool || '').trim().replace(/^model\./, '');
    const isPersons = (tool) => OPERATIONS.includes(plain(tool));
    /** Whether a step approves, by what it does or by what it writes. @param {{tool: string, args: any}} s */
    const approving = (s) => isPersons(s.tool) || words.sets(s.args);

    /** The approvals of a file and what ties them, by STEP id and GlobalId. Stands alone: a worker gets it as text. @param {string} text */
    function approvalsIn(text) {
      const out = []; const re = /^#(\d+)\s*=\s*[A-Z0-9_]+\s*\(\s*(?:'([^']{22})')?/gim;
      for (let m = re.exec(text); m; m = re.exec(text)) { out.push(m[1]); if (m[2]) out.push(m[2]); }
      return out;
    }
    /** What each model has of them, by dataset and version. @type {Map<string, Promise<Set<string>>>} */
    const kept = new Map();
    /** @param {string} datasetId @returns {Promise<Set<string>>} */
    async function approvalsOf(datasetId) {
      const meta = await D.require('data/datasets').get(datasetId); const key = datasetId + ':' + ((meta && meta.updatedAt) || '') + D.require('data/datasets').waits(datasetId);
      if (!kept.has(key)) {
        if (kept.size > 7) kept.clear();
        kept.set(key, (async () => {
          const scan = await D.ensure(['draw'], () => D.require('data/step-scan'));
          const file = await D.require('data/model').original(datasetId);
          return new Set(file && file.bytes ? (await scan.read(file.bytes, { keep: CLASSES }, { ids: [approvalsIn] })).ids : []);
        })());
      }
      try { return await /** @type {Promise<Set<string>>} */ (kept.get(key)); } catch (err) { kept.delete(key); throw err; }
    }
    /** The steps a step stands for: itself, or those of a step for many. */
    function single(step) {
      const a = step.args || {}; const items = Array.isArray(a.items) && a.operation ? a.items : null;
      return items ? items.map((x) => ({ tool: a.operation, args: Object.assign({}, a.common, x) })).concat([{ tool: a.operation, args: {} }]) : [step];
    }
    /** Why an AI may not take a step, as far as the step itself says it; null when it may. @param {string} tool @param {any} args @returns {string|null} */
    const refusal = (tool, args) => (single({ tool, args }).some(approving) ? SAID : null);
    /**
     * Why an AI may not take some of these steps, the model's file looked in too; null when it may take them all. A file that cannot be
     * read is no yes. @param {string} datasetId @param {{tool: string, args: any}[]} steps @returns {Promise<string|null>}
     */
    async function check(datasetId, steps) {
      const all = steps.flatMap(single);
      if (all.some(approving)) return SAID;
      const ids = all.filter((s) => plain(s.tool) === 'set_entity_attributes' && s.args && Object.keys(s.args.attributes || {}).some((k) => ATTRIBUTES.has(k)))
        .map((s) => String(s.args.id === undefined || s.args.id === null ? '' : s.args.id).trim()).map((id) => (id.length < 22 ? id.replace(/^#?0*(?=\d+$)/, '') : id));
      if (!ids.length) return null;
      let held;
      try { held = await approvalsOf(datasetId); } catch (err) { D.log('person-only', err); return 'the model\'s file could not be read to see whether this is an approval, which only the person changes'; }
      return ids.some((id) => held.has(id)) ? SAID : null;
    }
    /**
     * The steps in what was sent, at any depth and in JSON given as text: every object with a `tool`, its arguments beside it or in
     * `arguments` or `args`. @param {any} v @returns {{tool: string, args: any}[]}
     */
    function stepsIn(v) {
      if (typeof v === 'string') { if (!/^\s*[[{]/.test(v)) return []; try { return stepsIn(JSON.parse(v)); } catch (_e) { return []; } }
      if (!v || typeof v !== 'object') return [];
      const inside = Object.values(v).flatMap(stepsIn);
      if (typeof v.tool !== 'string') return inside;
      const own = [v.arguments, v.args].map((x) => { if (typeof x !== 'string') return x; try { return JSON.parse(x); } catch (_e) { return null; } }).find((x) => x && typeof x === 'object' && !Array.isArray(x));
      return [{ tool: v.tool, args: own || v }].concat(inside);
    }
    /** Why an AI may not send a call that holds steps, as far as the steps say it. @param {any} args @returns {string|null} */
    const inCall = (args) => (stepsIn(args).some((s) => refusal(s.tool, s.args)) ? SAID : null);
    /**
     * The person's own steps that may approve, in a change set that has an AI's too: those of a step for many each by itself.
     * @param {any[]} steps as the core gets them @param {any[]} ops the change set's, in the same order, with who made each @returns {any[]}
     */
    const ownIn = (steps, ops) => steps.filter((_x, i) => !(ops[i] && ops[i].app && ops[i].app.by === 'ai')).flatMap((op) => single({ tool: op.tool, args: op })).map((x) => Object.assign({}, x.args, { tool: plain(x.tool) }))
      .filter((x) => isPersons(x.tool) || (x.tool === 'set_entity_attributes' && Object.keys(x.attributes || {}).some((k) => ATTRIBUTES.has(k))));
    /** Tools or operations without the person's. @template {{name: string}} T @param {T[]} tools @returns {T[]} */
    const without = (tools) => tools.filter((x) => !isPersons(x.name));
    return { OPERATIONS, SAID, isPersons, refusal, check, stepsIn, inCall, ownIn, without };
  });
})();
