// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The approvals of a model (P-478): each IfcApproval with its status, level and day, and the elements it releases, read from the
 * IFC file (data/ifc-step approvals) for the panel Godkännanden (ui/bearbeta/approvals-panel) and for *Färga efter godkännande* in the
 * model view. A control area is best a zone: what the zone, a storey or a space holds is released with it. An element in several
 * approvals takes the one of the latest day. `withSteps` lays the change set's steps set_approval over what the file has, found as
 * the core finds an approval: by its identifier, or without one by its name.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-approvals', ['data/model', 'data/datasets', 'data/ifc-step'], (model, datasets, ifcStep) => {
    /** The most objects of one step (the core's limit max_ids). */
    const MAX_IDS = 500;
    const EMPTY = { schema: '', areas: [], approvals: [] };
    /**
     * The approvals with, in `elements`, the building elements and rooms each releases (rows of the element table), and the areas.
     * @param {string} id the model dataset @returns {Promise<{schema: string, areas: any[], approvals: any[]}>}
     */
    async function read(id) {
      const file = await model.original(id);
      if (!file) return EMPTY;
      const got = await ifcStep.approvals(file.bytes);
      if (!got.approvals.length) return got;
      const r = await (await datasets.ensureOpen(id)).engine.exec("select id from data where kategori in ('byggdel', 'rum')");
      const rows = new Set((r[0] ? r[0].values : []).map((x) => Number(x[0])));
      return Object.assign(got, { approvals: got.approvals.map((x) => Object.assign(x, { elements: x.elements.filter((e) => rows.has(e)) })) });
    }
    /** Whether the core writes the person of a role (B-310). */
    const takesPerson = () => D.has('ai/write-tools') && D.require('ai/write-tools').takesPerson();
    /**
     * A role of an approval as set_approval's arguments: the organisation, and the person beside it when the core writes one. What the role had
     * and is not said again is taken off, so that an earlier person never stands beside a new organisation.
     * @param {'requested_by'|'given_by'} role @param {string} firm @param {{given: string, family: string}|null} [person] @param {{firm?: string, person?: any}} [had] what the file says of the role
     */
    function roleArgs(role, firm, person, had = {}) {
      const given = String((person && person.given) || '').trim(); const family = String((person && person.family) || '').trim();
      const out = /** @type {any} */ ({ [role]: String(firm || '').trim() || (had.firm ? '' : null) });
      if (takesPerson() && (given || family || had.person)) out[role + '_person'] = given || family ? { given_name: given || null, family_name: family || null } : {};
      return out;
    }
    /** A person in one line. @param {any} p {given, family} */
    const personText = (p) => (p ? [p.given, p.family].filter(Boolean).join(' ') : '');
    /** Whether a step set_approval is about an approval, as the core finds it. */
    const meant = (x, op) => (op.identifier ? x.identifier === op.identifier : x.name === op.name);
    /**
     * The approvals with the steps in Ändringar laid over them; `pending` for one a step touches. What a step adds or takes away
     * counts among its named objects; what a zone in it holds is read once the steps are approved.
     * @param {any[]} approvals @param {any[]} ops @param {any[]} [areas] the model's zones and storeys, which are no elements @returns {any[]}
     */
    function withSteps(approvals, ops, areas = []) {
      const holders = new Set(areas.map((x) => x.id));
      const list = (approvals || []).map((x) => Object.assign({}, x, { ids: x.ids.slice(), elements: x.elements.slice(), pending: false }));
      for (const op of ops || []) {
        if (!op || op.tool !== 'set_approval') continue;
        let x = list.find((y) => meant(y, op));
        const ids = (op.ids || []).filter((v) => typeof v === 'number');
        if (op.remove) {
          if (!x) continue;
          const gone = new Set(ids);
          x.pending = true; x.ids = x.ids.filter((v) => !gone.has(v)); x.elements = x.elements.filter((v) => !gone.has(v));
          continue;
        }
        if (!x) { x = { id: null, name: op.name, identifier: op.identifier || '', description: '', status: '', level: '', date: '', ids: [], elements: [] }; list.push(x); }
        x.pending = true; x.name = op.name;
        for (const key of ['status', 'level', 'description', 'date']) if (op[key]) x[key] = op[key];
        for (const [role, key] of [['requested_by', 'asker'], ['given_by', 'giver']]) {
          if (typeof op[role] === 'string') x[key] = op[role]; const p = op[role + '_person'];
          if (p) x[key + 'Person'] = p.given_name || p.family_name ? { given: p.given_name || '', family: p.family_name || '' } : null;
        }
        x.ids = Array.from(new Set(x.ids.concat(ids))); x.elements = Array.from(new Set(x.elements.concat(ids.filter((v) => !holders.has(v)))));
      }
      return list;
    }
    /** The approval that holds for each element: the latest day's, of the same day the last in the file. @param {any[]} approvals @returns {Map<number, any>} */
    function byElement(approvals) {
      const out = new Map();
      for (const x of approvals || []) for (const id of x.elements) { const was = out.get(id); if (!was || String(x.date) >= String(was.date)) out.set(id, x); }
      return out;
    }
    /** (element, status) pairs for the colours: the status in the project's words, or the approval's name without one. @param {string} id */
    async function pairs(id) { return Array.from(byElement((await read(id)).approvals), ([e, x]) => /** @type {[number, string]} */ ([e, x.status || x.name || x.identifier])); }
    /** The words for elements nobody has checked, the app's own in Swedish and English and what other programs may write. */
    const UNVERIFIED = /^(ej|inte|icke|not|un)[\s_-]*(verifiera[dt]e?|kontrollera[dt]e?|verified|checked)$|^(overifiera[dt]e?|okontrollera[dt]e?)$/i;
    const isUnverified = (x) => UNVERIFIED.test(String((x && x.status) || '').trim());
    /** The elements that are unverified: those whose latest approval says so. @param {any[]} approvals @returns {number[]} */
    function unverified(approvals) { return Array.from(byElement(approvals)).filter(([, x]) => isUnverified(x)).map(([id]) => id); }
    /**
     * The steps set_approval that mark elements as unverified, or as verified: they are taken out of the approvals of the other sort that
     * name them, and put in the one of their own (`into`), so that IFC says which of the two holds and since when.
     * @param {any[]} approvals with the steps in Ändringar over them @param {number[]} ids @param {boolean} verified
     * @param {{name: string, status: string, description?: string|null, date: string, other?: string}} into other: the name of the approval of the verified, which the unverified leave
     * @returns {Array<{args: any, ids: number[]}>} the ids at most as many as one step takes
     */
    function verifySteps(approvals, ids, verified, into) {
      const out = []; const put = (args, list) => { for (const part of chunks(list)) out.push({ args, ids: part }); };
      for (const x of approvals || []) {
        if (verified ? !isUnverified(x) : x.name !== into.other || (x.identifier && x.identifier !== x.name)) continue;
        const named = new Set(x.ids); const mine = ids.filter((id) => named.has(id));
        if (mine.length) put({ name: x.name || x.identifier, identifier: x.identifier || null, status: null, level: null, description: null, date: null, remove: true }, mine);
      }
      put({ name: into.name, identifier: null, status: into.status, level: null, description: into.description || null, date: into.date }, ids);
      return out;
    }
    /** Ids in lists no longer than one step takes. @param {any[]} ids @returns {any[][]} */
    function chunks(ids) { const out = []; for (let i = 0; i < ids.length; i += MAX_IDS) out.push(ids.slice(i, i + MAX_IDS)); return out; }
    return { MAX_IDS, takesPerson, roleArgs, personText, read, withSteps, byElement, pairs, chunks, isUnverified, unverified, verifySteps };
  });
})();
