// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The control plan of a model (kontrollplan, PBL 10 kap. 6 § as from 1 July 2026, SFS 2026:712; Boverket's proposal B1 in report
 * 2024:26, UL-66; the municipal templates of Kalmar, Knivsta and Haninge, KPL-1). It holds:
 * - control points placed in the model: what is checked (the critical moment), the technical property requirements of PBL 8 kap. 4 §
 *   (1–11) it concerns, the requirement it is checked against, the basis (drawing, AMA code, instructions), the method, who checks in
 *   which role, the stage and date, the documentation to be made, the elements and the view (camera, section, snapshot), and a status;
 * - deviations, each a point of its own linked to the control point, with the action and who puts it right;
 * - the notices to the building committee and the site visits it should make (10 kap. 6 § points 3 and 4);
 * - verifications (verifikat) of each: the result, a measured value with its unit, the method used, a note, who and when, and attachments
 *   (photos, protocols, certificates);
 * - the plan's facts: the project (property, case number, action, the date of the application, which decides whether the wording
 *   before or after 1 July 2026 applies, start and end) and the organisation (roles, names, initials, company, certificate, what each
 *   designed).
 * `check` tries the plan: points without who, method or requirement, the property requirements, the controlling official
 * (kontrollansvarig) checking work they designed, no notices or site visits, and the wording that applies.
 * Everything is kept in the model's own SQLite file (tables `_control_plan`, `_control_verif`, `_control_files`, `_control_plan_info`),
 * so it travels with the dataset; the names in it go through the review before anything leaves (data/share-scan reads the tables). A
 * point is a BCF topic in all but storage: the plan is written as a BCF file (`toBcf`: verifications as comments, attachments as
 * documents, a deviation related to its point, the fields BCF lacks in a machine-readable line of the description) and sent to an
 * OpenCDE server's BCF API (`send`); statuses come back with `pull`. The server's own lists decide the type, status, labels, stage and
 * user a topic may carry; what a list lacks goes in the description. Nothing here touches the DOM, and the network only through
 * api/families/opencde when the caller sends or pulls.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/control-plan', ['data/datasets', 'data/bcf-xml', 'data/issues', 'data/rule-library'], (datasets, bcfXml, issues, rules) => {
    const TABLE = '_control_plan';
    const VERIF = '_control_verif';
    const FILES = '_control_files';
    const INFO = '_control_plan_info';
    const SCHEMA = [
      `create table if not exists ${TABLE} (guid text primary key, ts text, title text, requirement text, who text, stage text, due text,
        status text, elements text, element_ids text, viewpoint text, snapshot blob, snapshot_type text, server text, modified text)`,
      `create table if not exists ${VERIF} (guid text primary key, point text, ts text, result text, value text, unit text, method text, note text, who text, date text, server text)`,
      `create table if not exists ${FILES} (guid text primary key, verif text, name text, type text, bytes blob)`,
      `create table if not exists ${INFO} (key text primary key, value text)`,
    ];
    /** Columns added to the first table after KP (a08e774); a plan from then gets them when it is opened. */
    const ADDED = ['kind', 'properties', 'basis', 'method', 'role', 'documentation', 'related', 'action', 'req_ref', 'req_text', 'ids_ref', 'waste_ref'];
    /**
     * Columns added to the attachments (KPL-20): where the attachment is on a server (a BCF document of the project, 3.8.2), and its
     * SHA-256 as the model's IfcDocumentReference gave it, for one read from a model and not fetched yet (its bytes null).
     */
    const FILES_ADDED = ['location', 'sha256'];
    /** What a row of the plan is: a control point, a deviation from one, a notice to the committee, a site visit. */
    const KINDS = ['point', 'deviation', 'notice', 'visit'];
    /** The statuses, in the order they are offered: not checked, approved, a deviation, a deviation put right, cancelled. */
    const STATUSES = ['open', 'done', 'deviation', 'fixed', 'void'];
    /** What each status means as a BCF status (data/issues ranks): open 0, a deviation is work in progress 1, the rest done 2. */
    const RANK = { open: 0, deviation: 1, done: 2, fixed: 2, void: 2 };
    /** The technical property requirements of PBL 8 kap. 4 §, by number (the words are the app's, `controlplan.property.<n>`). */
    const PROPERTIES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    /** The methods of the templates and of Boverket's checklist. */
    const METHODS = ['visual', 'measure', 'test', 'pressure', 'photo', 'inspection', 'standard', 'self', 'ids'];
    /** The roles of the organisation; `ka` is the controlling official (kontrollansvarig). */
    const ROLES = ['client', 'ka', 'designer', 'contractor', 'expert', 'ventilation', 'body', 'assessor'];
    /** The documentation a point says will be made (Boverket's checklist). */
    const DOCUMENTS = ['photo', 'self', 'inspection', 'certificate', 'test', 'measure', 'protocol'];
    /** The results of a verification: approved, not approved, or (a notice, a site visit) carried out. */
    const RESULTS = ['pass', 'fail', 'held'];
    /**
     * The waste codes of the European list of waste (avfallsförordningen bilaga 3, kapitel 17, construction and demolition waste) per
     * fraction of avfallsförordningen 3 kap. 10 §, as Naturvårdsverket's waste register and a consignment note name them; the mixed
     * code for what the rules leave to the person.
     */
    const WASTE_CODES = { tra: '17 02 01', glas: '17 02 02', plast: '17 02 03', metall: '17 04 07', mineral: '17 01 07', gips: '17 08 02', ovrigt: '17 09 04' };
    /** How far the sorted mass may stray from the plan's before the plan says so (a share of the planned mass). */
    const WASTE_TOLERANCE = 0.25;
    /** The day the new wording of 10 kap. 6 § applies to (the application or notification made then or later). */
    const NEW_WORDING = '2026-07-01';
    /** The label and the topic types a row carries where the server's lists have them (plan 3.1). */
    const LABEL = 'Kontrollplan';
    const TYPES = { point: 'Kontrollpunkt', deviation: 'Avvikelse', notice: 'Anmälan till nämnden', visit: 'Arbetsplatsbesök' };
    const TYPE_WORDS = { point: /kontrollpunkt|kontroll|inspect|control/i, deviation: /avvik|deviation|non.?conform/i, notice: /anmäl|notif/i, visit: /besök|visit/i };
    /** The prefix of the machine-readable line in a topic's description: the fields BCF has no place for. */
    const LINE = 'dataspatium-kontrollplan:';
    const MAX_TEXT = 4000;
    const clip = (v, n = MAX_TEXT) => String(v === null || v === undefined ? '' : v).trim().slice(0, n);
    const json = (v) => { if (!v) return null; try { return JSON.parse(v); } catch (_e) { return null; } };
    const dateOk = (v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v);
    const tt = (k, p) => D.t(k, p);

    const preparing = new WeakMap();
    async function prepare(handle) {
      for (const sql of SCHEMA) await handle.engine.run(sql);
      const r = await handle.engine.exec(`pragma table_info(${TABLE})`);
      const have = new Set((r[0] ? r[0].values : []).map((row) => String(row[1])));
      for (const col of ADDED) if (!have.has(col)) await handle.engine.run(`alter table ${TABLE} add column ${col} text`);
      const f = await handle.engine.exec(`pragma table_info(${FILES})`);
      const hasF = new Set((f[0] ? f[0].values : []).map((row) => String(row[1])));
      for (const col of FILES_ADDED) if (!hasF.has(col)) await handle.engine.run(`alter table ${FILES} add column ${col} text`);
    }
    /** The open dataset with its tables made ready. @param {string} id */
    async function open(id) {
      const handle = await datasets.ensureOpen(id);
      let step = preparing.get(handle);
      if (!step) { step = prepare(handle).finally(() => preparing.delete(handle)); preparing.set(handle, step); }
      await step;
      return handle;
    }
    /** Whether a dataset has a control plan, without making the tables. @param {string} id */
    async function has(id) {
      const handle = await datasets.ensureOpen(id);
      const r = await handle.engine.exec(`select count(*) from sqlite_master where type = 'table' and name = '${TABLE}'`);
      if (!r[0] || !r[0].values[0][0]) return false;
      const n = await handle.engine.exec(`select count(*) from ${TABLE}`);
      return Number(n[0].values[0][0]) > 0;
    }
    const COLS = 'guid, ts, title, requirement, who, stage, due, status, elements, element_ids, viewpoint, snapshot, snapshot_type, server, modified, kind, properties, basis, method, role, documentation, related, action, req_ref, req_text, ids_ref, waste_ref';
    function pointOf(r) {
      return { guid: r[0], ts: r[1], title: r[2] || '', requirement: r[3] || '', who: r[4] || '', stage: r[5] || '', due: r[6] || '', status: STATUSES.includes(r[7]) ? r[7] : 'open',
        elements: json(r[8]) || [], elementIds: json(r[9]) || [], viewpoint: json(r[10]), snapshot: r[11] && r[11].length ? { bytes: r[11], type: r[12] || 'png' } : null, server: json(r[13]), modified: r[14] || r[1],
        kind: KINDS.includes(r[15]) ? r[15] : 'point', properties: (json(r[16]) || []).map(Number).filter((n) => PROPERTIES.includes(n)), basis: r[17] || '', method: r[18] || '', role: r[19] || '',
        documentation: r[20] || '', related: r[21] || '', action: r[22] || '', requirementRef: refOf(json(r[23])), requirementText: r[24] || '', idsRef: idsRefOf(json(r[25])), wasteRef: wasteRefOf(json(r[26])), verifications: [] };
    }
    /** The fields of a requirement taken from Boverket's statute book (api/bfs `section`), cleaned; null for none. */
    function refOf(v) {
      if (!v || typeof v !== 'object' || !v.regulation) return null;
      const out = {};
      for (const k of ['regulation', 'abbreviation', 'id', 'paragraph', 'heading', 'inForce', 'updated', 'link', 'fetched']) out[k] = clip(v[k], k === 'link' ? 500 : 255);
      if (out.link && !/^https:\/\//i.test(out.link)) out.link = '';
      return out;
    }
    /** The specification of an IDS file a control point checks (KPL-9): the IDS dataset, the specification's name and identifier. */
    function idsRefOf(v) {
      if (!v || typeof v !== 'object' || !v.name) return null;
      return { idsId: clip(v.idsId, 64), file: clip(v.file, 255), name: clip(v.name, 255), identifier: clip(v.identifier, 255) };
    }
    /** The waste fraction a control point of the waste management plan checks, and the mass the plan expects of it (KPL-10). */
    function wasteRefOf(v) {
      if (!v || typeof v !== 'object' || !WASTE_CODES[v.fraction]) return null;
      return { fraction: v.fraction, code: WASTE_CODES[v.fraction], massKg: Number.isFinite(Number(v.massKg)) ? Math.round(Number(v.massKg)) : null };
    }
    const VCOLS = 'guid, point, ts, result, value, unit, method, note, who, date, server';
    const verifOf = (r) => ({ guid: r[0], point: r[1], ts: r[2], result: RESULTS.includes(r[3]) ? r[3] : 'pass', value: r[4] || '', unit: r[5] || '', method: r[6] || '', note: r[7] || '', who: r[8] || '', date: r[9] || '', server: json(r[10]), files: [], remote: [] });

    /**
     * The rows of a model's control plan, oldest first, each with its verifications and their attachments.
     * @param {string} id @returns {Promise<any[]>}
     */
    async function list(id) {
      const handle = await open(id);
      const r = await handle.engine.exec(`select ${COLS} from ${TABLE} order by ts, rowid`);
      const points = (r[0] ? r[0].values : []).map(pointOf);
      const byGuid = new Map(points.map((p) => [p.guid, p]));
      const v = await handle.engine.exec(`select ${VCOLS} from ${VERIF} order by ts, rowid`);
      const verifs = new Map();
      for (const row of v[0] ? v[0].values : []) { const x = verifOf(row); verifs.set(x.guid, x); const p = byGuid.get(x.point); if (p) p.verifications.push(x); }
      // An attachment read from a model and not fetched yet is the verification's `remote`, so that what reads `files` has bytes.
      const f = await handle.engine.exec(`select guid, verif, name, type, bytes, location, sha256 from ${FILES} order by rowid`);
      for (const row of f[0] ? f[0].values : []) {
        const x = verifs.get(row[1]);
        if (!x) continue;
        const file = { guid: row[0], name: row[2] || '', type: row[3] || 'application/octet-stream', bytes: row[4], location: row[5] || '', sha256: row[6] || '' };
        if (file.bytes) x.files.push(file); else x.remote.push(Object.assign(file, { bytes: null }));
      }
      return points;
    }
    /** One row, or null. @param {string} id @param {string} guid */
    async function get(id, guid) { return (await list(id)).find((p) => p.guid === guid) || null; }

    /** The fields a row may be given, cleaned and checked. */
    function fieldsOf(input) {
      const title = clip(input.title, 255);
      if (!title) throw new Error(tt('controlplan.err.title'));
      const due = clip(input.due, 10);
      if (!dateOk(due)) throw new Error(tt('controlplan.err.due'));
      const kind = KINDS.includes(input.kind) ? input.kind : 'point';
      const properties = Array.from(new Set((input.properties || []).map(Number).filter((n) => PROPERTIES.includes(n)))).sort((a, b) => a - b);
      return { title, due, kind, properties, requirement: clip(input.requirement), who: clip(input.who, 255), stage: clip(input.stage, 255), basis: clip(input.basis), method: clip(input.method, 255),
        role: ROLES.includes(input.role) ? input.role : '', documentation: clip(input.documentation, 255), related: clip(input.related, 64), action: clip(input.action),
        requirementRef: refOf(input.requirementRef), requirementText: clip(input.requirementText), idsRef: idsRefOf(input.idsRef), wasteRef: wasteRefOf(input.wasteRef) };
    }
    /**
     * A new row: a control point from the model (the elements, their STEP ids and IFC GUIDs, and the view as a BCF viewpoint with its
     * snapshot), or a notice or a site visit. It is noted in the dataset's history.
     * @param {string} id the model dataset @param {any} input the fields of `fieldsOf`, `elementIds`, `elements`, `viewpoint`, `snapshot`
     */
    async function add(id, input) {
      const f = fieldsOf(input);
      const handle = await open(id);
      const now = new Date().toISOString();
      const guid = bcfXml.newGuid();
      const vp = input.viewpoint ? Object.assign({}, input.viewpoint) : null;
      if (vp) delete vp.snapshot;
      const snap = input.snapshot && input.snapshot.bytes && input.snapshot.bytes.length ? input.snapshot : null;
      await handle.engine.run(`insert into ${TABLE} (${COLS}) values (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, null, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [guid, now, f.title, f.requirement, f.who, f.stage, f.due || null,
        JSON.stringify((input.elements || []).map(String)), JSON.stringify((input.elementIds || []).map(Number)), vp ? JSON.stringify(vp) : null, snap ? snap.bytes : null, snap ? (snap.type === 'jpg' ? 'jpg' : 'png') : null, now,
        f.kind, JSON.stringify(f.properties), f.basis, f.method, f.role, f.documentation, f.related || null, f.action, f.requirementRef ? JSON.stringify(f.requirementRef) : null, f.requirementText || null, f.idsRef ? JSON.stringify(f.idsRef) : null, f.wasteRef ? JSON.stringify(f.wasteRef) : null]);
      await datasets.appendLog(handle, 'control-plan', { guid, description: tt('controlplan.log.added.' + f.kind, { title: f.title }) });
      datasets.scheduleSave(id);
      return /** @type {any} */ (await get(id, guid));
    }
    /**
     * A deviation from a control point: a row of its own, related to the point, about the same elements and seen from the same view,
     * with what is to be done and who does it. The point takes the status deviation.
     * @param {string} id @param {string} pointGuid @param {{title?: string, action?: string, who?: string, due?: string}} input
     */
    async function addDeviation(id, pointGuid, input) {
      const p = await get(id, pointGuid);
      if (!p) throw new Error(tt('controlplan.err.nopoint'));
      const made = await add(id, { kind: 'deviation', related: p.guid, title: input.title || tt('controlplan.deviation.title', { title: p.title }), action: input.action, who: input.who, due: input.due,
        properties: p.properties, requirement: p.requirement, elements: p.elements, elementIds: p.elementIds, viewpoint: p.viewpoint, snapshot: p.snapshot });
      if (p.status !== 'deviation') await setStatus(id, p.guid, 'deviation');
      return made;
    }
    /**
     * A verification (verifikat) of a row: the result, a measured value and its unit, the method used, a note, who and when, and the
     * attachments. The row's status follows: approved, a deviation, or for a deviation put right (and its point, when it has no other
     * open deviation); a notice or a site visit carried out is done.
     * @param {string} id @param {string} pointGuid
     * @param {{result: string, value?: string, unit?: string, method?: string, note?: string, who?: string, date?: string, files?: Array<{name: string, type?: string, bytes: Uint8Array}>}} input
     */
    async function addVerification(id, pointGuid, input) {
      const p = await get(id, pointGuid);
      if (!p) throw new Error(tt('controlplan.err.nopoint'));
      const result = RESULTS.includes(input.result) ? input.result : '';
      if (!result) throw new Error(tt('controlplan.err.result'));
      const date = clip(input.date, 10) || new Date().toISOString().slice(0, 10);
      if (!dateOk(date)) throw new Error(tt('controlplan.err.due'));
      const handle = await open(id);
      const guid = bcfXml.newGuid();
      await handle.engine.run(`insert into ${VERIF} (${VCOLS}) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, null)`, [guid, p.guid, new Date().toISOString(), result, clip(input.value, 255), clip(input.unit, 40), clip(input.method, 255), clip(input.note), clip(input.who, 255), date]);
      for (const file of input.files || []) {
        if (!file || !file.bytes) continue;
        await handle.engine.run(`insert into ${FILES} (guid, verif, name, type, bytes) values (?, ?, ?, ?, ?)`, [bcfXml.newGuid(), guid, clip(file.name, 255) || 'bilaga', clip(file.type, 120) || 'application/octet-stream', file.bytes]);
      }
      await datasets.appendLog(handle, 'control-plan', { guid: p.guid, description: tt('controlplan.log.verified', { title: p.title, result: tt('controlplan.result.' + result) }) });
      datasets.scheduleSave(id);
      // The status the result leaves.
      if (p.kind === 'deviation') {
        if (result === 'pass') {
          await setStatus(id, p.guid, 'fixed');
          const all = await list(id);
          const open = all.filter((x) => x.kind === 'deviation' && x.related === p.related && x.guid !== p.guid && !['fixed', 'void'].includes(x.status));
          const point = all.find((x) => x.guid === p.related);
          if (point && !open.length && point.status === 'deviation') await setStatus(id, point.guid, 'fixed');
        }
      } else if (p.kind === 'point') await setStatus(id, p.guid, result === 'pass' ? 'done' : result === 'fail' ? 'deviation' : p.status);
      else await setStatus(id, p.guid, 'done');
      return guid;
    }
    /**
     * The requirement of a row taken from Boverket's statute book (KPL-3): the reference in words becomes the requirement, and the
     * section's text and version are kept with it. @param {string} id @param {string} guid @param {any} ref api/bfs `section`
     */
    async function setRequirement(id, guid, ref) {
      const clean = refOf(ref);
      if (!clean) throw new Error(tt('controlplan.err.requirement'));
      const handle = await open(id);
      const label = D.require('api/bfs').label(clean);
      await handle.engine.run(`update ${TABLE} set requirement = ?, req_ref = ?, req_text = ?, modified = ? where guid = ?`, [clip(label), JSON.stringify(clean), clip(ref.text), new Date().toISOString(), guid]);
      await datasets.appendLog(handle, 'control-plan', { guid, description: tt('controlplan.log.requirement', { ref: label }) });
      datasets.scheduleSave(id);
    }
    /** A row's status. @param {string} id @param {string} guid @param {string} status one of STATUSES */
    async function setStatus(id, guid, status) {
      if (!STATUSES.includes(status)) throw new Error(tt('controlplan.err.status'));
      const handle = await open(id);
      await handle.engine.run(`update ${TABLE} set status = ?, modified = ? where guid = ?`, [status, new Date().toISOString(), guid]);
      await datasets.appendLog(handle, 'control-plan', { guid, status, description: tt('controlplan.log.status', { status: tt('controlplan.status.' + status) }) });
      datasets.scheduleSave(id);
    }
    /** Remove a row with its verifications and their attachments (a topic on a server stays). @param {string} id @param {string} guid */
    async function remove(id, guid) {
      const handle = await open(id);
      await handle.engine.run(`delete from ${FILES} where verif in (select guid from ${VERIF} where point = ?)`, [guid]);
      await handle.engine.run(`delete from ${VERIF} where point = ?`, [guid]);
      await handle.engine.run(`delete from ${TABLE} where guid = ?`, [guid]);
      await datasets.appendLog(handle, 'control-plan', { guid, description: tt('controlplan.log.removed') });
      datasets.scheduleSave(id);
    }
    async function setServer(id, guid, server, status) {
      const handle = await open(id);
      if (status) await handle.engine.run(`update ${TABLE} set server = ?, status = ? where guid = ?`, [JSON.stringify(server), status, guid]);
      else await handle.engine.run(`update ${TABLE} set server = ? where guid = ?`, [JSON.stringify(server), guid]);
      datasets.scheduleSave(id);
    }
    async function setVerifServer(id, guid, server) {
      const handle = await open(id);
      await handle.engine.run(`update ${VERIF} set server = ? where guid = ?`, [JSON.stringify(server), guid]);
      datasets.scheduleSave(id);
    }

    // ---- the plan's facts -----------------------------------------------------------------------------------------------
    /**
     * The project and the organisation. @param {string} id
     * @returns {Promise<{project: {property: string, caseNumber: string, action: string, applied: string, start: string, end: string}, organisation: Array<{role: string, name: string, initials: string, company: string, phone: string, email: string, certificate: string, designed: string}>}>}
     */
    async function info(id) {
      const handle = await open(id);
      const r = await handle.engine.exec(`select key, value from ${INFO}`);
      const map = new Map((r[0] ? r[0].values : []).map((row) => [String(row[0]), json(row[1])]));
      const project = Object.assign({ property: '', caseNumber: '', action: '', applied: '', start: '', end: '', adopted: '', decision: '', committee: '' }, map.get('project') || {});
      const organisation = (map.get('organisation') || []).filter((p) => p && typeof p === 'object');
      const risk = map.get('risk') && typeof map.get('risk') === 'object' ? map.get('risk') : {};
      return { project, organisation, risk };
    }
    /**
     * Keep the project and the organisation, cleaned: dates as YYYY-MM-DD, roles from ROLES, a person without a name left out.
     * @param {string} id @param {{project?: any, organisation?: any[]}} input
     */
    async function setInfo(id, input) {
      const handle = await open(id);
      if (input.project) {
        const p = input.project;
        const project = { property: clip(p.property, 255), caseNumber: clip(p.caseNumber, 120), action: clip(p.action, 255), applied: clip(p.applied, 10), start: clip(p.start, 10), end: clip(p.end, 10),
          adopted: clip(p.adopted, 10), decision: clip(p.decision, 120), committee: clip(p.committee, 255) };
        if (![project.applied, project.start, project.end, project.adopted].every(dateOk)) throw new Error(tt('controlplan.err.due'));
        await handle.engine.run(`insert or replace into ${INFO} (key, value) values ('project', ?)`, [JSON.stringify(project)]);
      }
      if (input.organisation) {
        const org = input.organisation.map((x) => ({ role: ROLES.includes(x.role) ? x.role : '', name: clip(x.name, 255), initials: clip(x.initials, 20), company: clip(x.company, 255), phone: clip(x.phone, 60), email: clip(x.email, 255),
          certificate: clip(x.certificate, 120), designed: clip(x.designed, 1000) })).filter((x) => x.name || x.initials);
        await handle.engine.run(`insert or replace into ${INFO} (key, value) values ('organisation', ?)`, [JSON.stringify(org)]);
      }
      await datasets.appendLog(handle, 'control-plan', { description: tt('controlplan.log.info') });
      datasets.scheduleSave(id);
    }
    /**
     * The risk assessment (KPL-2): per property requirement whether it has critical moments and why, kept with the plan.
     * @param {string} id @param {Record<string, {critical: boolean, reason?: string}>} risk
     */
    async function setRisk(id, risk) {
      const handle = await open(id);
      const clean = {};
      for (const n of PROPERTIES) {
        const r = risk && risk[n];
        if (!r) continue;
        clean[n] = { critical: !!r.critical, reason: clip(r.reason, 1000), at: new Date().toISOString().slice(0, 10) };
      }
      await handle.engine.run(`insert or replace into ${INFO} (key, value) values ('risk', ?)`, [JSON.stringify(clean)]);
      await datasets.appendLog(handle, 'control-plan', { description: tt('controlplan.log.risk', { n: Object.values(clean).filter((r) => r.critical).length }) });
      datasets.scheduleSave(id);
    }
    /**
     * A control plan from elsewhere (an IFC file, io/exporters/control-plan-ifc fromIfc) merged into the model's, per guid (KPL-16): a
     * row or verification whose guid the plan has is brought up to date, one it lacks is added with that guid, and the project, the
     * organisation and the risk assessment are taken when the source has them. What IFC does not carry (the view and its snapshot,
     * the elements' STEP ids when the elements are the same, when a requirement was fetched, the IDS dataset, the server's links) is
     * kept from the model's own plan; an attachment the model does not have is counted and kept as remote (its name, type, address and
     * SHA-256, without bytes) for *Hämta bilagorna* (fetchFiles). Rows only the model has stay.
     * @param {string} id the model dataset @param {{info?: any, points: any[]}} source
     * @returns {Promise<{added: number, updated: number, verifications: number, missingFiles: number}>}
     */
    async function merge(id, source) {
      const handle = await open(id);
      const have = new Map((await list(id)).map((p) => [p.guid, p]));
      const files = new Set(Array.from(have.values()).flatMap((p) => p.verifications.flatMap((v) => v.files.map((f) => f.guid))));
      const verifs = new Map(Array.from(have.values()).flatMap((p) => p.verifications.map((v) => [v.guid, v])));
      const now = new Date().toISOString();
      const out = { added: 0, updated: 0, verifications: 0, missingFiles: 0 };
      const orNull = (v) => (v ? JSON.stringify(v) : null);
      for (const input of (source && source.points) || []) {
        if (!input || !/^[0-9a-f-]{36}$/i.test(String(input.guid || ''))) continue;
        const guid = String(input.guid).toLowerCase();
        const f = fieldsOf(Object.assign({}, input, { title: input.title || tt('controlplan.ifc.task'), due: /^\d{4}-\d{2}-\d{2}$/.test(input.due || '') ? input.due : '' }));
        const old = have.get(guid);
        const status = STATUSES.includes(input.status) ? input.status : 'open';
        const elements = (input.elements || []).map(String);
        if (old && f.requirementRef && old.requirementRef && old.requirementRef.regulation === f.requirementRef.regulation && old.requirementRef.paragraph === f.requirementRef.paragraph && !f.requirementRef.fetched) f.requirementRef.fetched = old.requirementRef.fetched;
        if (old && f.idsRef && old.idsRef && old.idsRef.identifier === f.idsRef.identifier && !f.idsRef.idsId) f.idsRef.idsId = old.idsRef.idsId;
        const values = [f.title, f.requirement, f.who, f.stage, f.due || null, status, JSON.stringify(elements), f.kind, JSON.stringify(f.properties), f.basis, f.method, f.role, f.documentation, f.related || null, f.action,
          orNull(f.requirementRef), f.requirementText || null, orNull(f.idsRef), orNull(f.wasteRef)];
        if (old) {
          const same = JSON.stringify(old.elements.slice().sort()) === JSON.stringify(elements.slice().sort());
          await handle.engine.run(`update ${TABLE} set title = ?, requirement = ?, who = ?, stage = ?, due = ?, status = ?, elements = ?, kind = ?, properties = ?, basis = ?, method = ?, role = ?, documentation = ?,
            related = ?, action = ?, req_ref = ?, req_text = ?, ids_ref = ?, waste_ref = ?, element_ids = ?, modified = ? where guid = ?`, values.concat([JSON.stringify(same ? old.elementIds : []), now, guid]));
          out.updated++;
        } else {
          await handle.engine.run(`insert into ${TABLE} (guid, ts, title, requirement, who, stage, due, status, elements, kind, properties, basis, method, role, documentation, related, action, req_ref, req_text, ids_ref,
            waste_ref, element_ids, modified) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [guid, now].concat(values, ['[]', now]));
          out.added++;
        }
        for (const v of input.verifications || []) {
          if (!v || !v.guid) continue;
          const result = RESULTS.includes(v.result) ? v.result : 'pass';
          const date = /^\d{4}-\d{2}-\d{2}$/.test(v.date || '') ? v.date : now.slice(0, 10);
          const row = [result, clip(v.value, 255), clip(v.unit, 40), clip(v.method, 255), clip(v.note), clip(v.who, 255), date];
          // A verifikat whose IfcApproval names the server's signature (F266 d) keeps it, to be checked here (checkSignatures), unless
          // it has a server of its own already.
          const signed = v.signature && v.signature.location ? JSON.stringify({ jws: { location: clip(v.signature.location, 2000), document: clip(v.signature.document, 64), name: clip(v.signature.name, 120), kid: clip(v.signature.kid, 120), state: '' } }) : null;
          if (verifs.has(v.guid)) await handle.engine.run(`update ${VERIF} set result = ?, value = ?, unit = ?, method = ?, note = ?, who = ?, date = ?, server = coalesce(server, ?) where guid = ?`, row.concat([signed, v.guid]));
          else await handle.engine.run(`insert into ${VERIF} (guid, point, ts, result, value, unit, method, note, who, date, server) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [v.guid, guid, now].concat(row, [signed]));
          out.verifications++;
          for (const file of v.files || []) {
            if (!file || !file.guid || files.has(file.guid)) continue;
            out.missingFiles++;
            await handle.engine.run(`insert or replace into ${FILES} (guid, verif, name, type, bytes, location, sha256) values (?, ?, ?, ?, null, ?, ?)`,
              [clip(file.guid, 64), v.guid, clip(file.name, 255) || 'bilaga', clip(file.type, 120) || 'application/octet-stream', clip(file.location, 2000), /^[0-9a-f]{64}$/.test(file.sha256 || '') ? file.sha256 : '']);
          }
        }
      }
      const info = source && source.info;
      if (info) {
        const p = info.project || {};
        const patch = {};
        if (['property', 'caseNumber', 'action', 'applied', 'start', 'end', 'adopted', 'decision', 'committee'].some((k) => String(p[k] || '').trim())) patch.project = p;
        if ((info.organisation || []).length) patch.organisation = info.organisation;
        if (Object.keys(patch).length) await setInfo(id, patch);
        if (info.risk && Object.keys(info.risk).length) {
          const clean = {};
          for (const n of PROPERTIES) { const r = info.risk[n]; if (r) clean[n] = { critical: !!r.critical, reason: clip(r.reason, 1000), at: dateOk(r.at) && r.at ? r.at : now.slice(0, 10) }; }
          await handle.engine.run(`insert or replace into ${INFO} (key, value) values ('risk', ?)`, [JSON.stringify(clean)]);
        }
      }
      await datasets.appendLog(handle, 'control-plan', { description: tt('controlplan.log.merged', { added: out.added, updated: out.updated }) });
      datasets.scheduleSave(id);
      return out;
    }
    /**
     * Control points from an IDS file (KPL-9): one per specification, what it requires as the requirement, checked by trying the
     * model against the file; a specification that already has its point is left. @param {string} id the model
     * @param {{id: string, name: string}} idsMeta the IDS dataset @param {Array<{name: string, identifier?: string, krav?: string, beskrivning?: string}>} specs
     * @returns {Promise<number>} how many were made
     */
    async function fromIds(id, idsMeta, specs) {
      const have = new Set((await list(id)).filter((p) => p.idsRef && p.idsRef.idsId === idsMeta.id).map((p) => p.idsRef.name));
      let made = 0;
      for (const s of specs) {
        if (!s.name || have.has(s.name)) continue;
        await add(id, { title: s.name, requirement: tt('controlplan.ids.requirement', { file: idsMeta.name, spec: s.identifier || s.name }), requirementText: [s.krav, s.beskrivning].filter(Boolean).join('\n'),
          basis: idsMeta.name, method: 'ids', documentation: 'protocol', stage: tt('controlplan.ids.stage'), idsRef: { idsId: idsMeta.id, file: idsMeta.name, name: s.name, identifier: s.identifier || '' } });
        have.add(s.name); made++;
      }
      return made;
    }
    /**
     * Verifikat from the latest IDS check of the model (data/ifc-validation `results().ids`): each control point of that file whose
     * specification was tried gets one, approved when no check failed, with how many passed and the model's version; once per check.
     * A specification that applied to nothing gives none. @param {string} id @param {any} check the recorded check
     * @param {string} version the model's version (its time of change) @returns {Promise<{made: number, missing: number}>}
     */
    async function verifyFromIds(id, check, version) {
      const out = { made: 0, missing: 0 };
      if (!check || !Array.isArray(check.specifications)) return out;
      const bySpec = new Map(check.specifications.map((s) => [s.name, s]));
      for (const p of await list(id)) {
        if (!p.idsRef || (check.file && p.idsRef.file && check.file !== p.idsRef.file && !String(check.file).endsWith(p.idsRef.idsId))) continue;
        const s = bySpec.get(p.idsRef.name);
        if (!s) { out.missing++; continue; }
        if (!s.pass && !s.fail) continue;
        const marker = tt('controlplan.ids.note', { at: String(check.at || '').slice(0, 16).replace('T', ' '), version: version || '–' });
        if (p.verifications.some((v) => v.note === marker)) continue;
        await addVerification(id, p.guid, { result: s.fail ? 'fail' : 'pass', value: `${s.pass}/${s.pass + s.fail}`, unit: tt('controlplan.ids.unit'), method: 'ids', note: marker, who: 'IDS', date: String(check.at || '').slice(0, 10) });
        out.made++;
      }
      return out;
    }
    /**
     * The control points of the waste management plan (KPL-10, PBL 10 kap. 8 a §): one per waste fraction the inventory found, about
     * the sorting of that fraction, with the mass the plan expects; a fraction that has its point already keeps it. A verifikat's
     * measured value (kg from the consignment note) is tried against the mass by `check`.
     * @param {string} id @param {Array<{fraction: string, label: string, mass: number|null, elements: number}>} fractions
     * @returns {Promise<number>} how many were made
     */
    async function fromWaste(id, fractions) {
      const have = new Set((await list(id)).filter((p) => p.wasteRef).map((p) => p.wasteRef.fraction));
      let made = 0;
      for (const f of fractions) {
        if (!WASTE_CODES[f.fraction] || have.has(f.fraction) || !(f.elements > 0)) continue;
        const kg = typeof f.mass === 'number' ? Math.round(f.mass) : null;
        await add(id, { title: tt('controlplan.waste.point', { fraction: f.label }), properties: [9], requirement: tt('controlplan.waste.requirement', { code: WASTE_CODES[f.fraction] }),
          basis: kg === null ? tt('controlplan.waste.basis.nomass', { n: f.elements }) : tt('controlplan.waste.basis', { kg, n: f.elements }), method: 'visual', documentation: 'protocol',
          stage: tt('controlplan.waste.stage'), wasteRef: { fraction: f.fraction, massKg: kg } });
        made++;
      }
      return made;
    }
    /**
     * Control points from the rule library's trial of the model (P5, T5: a check per object type): one per rule that found elements,
     * about those elements, with the rule's section as the requirement from the statute book (so that it is written as an IfcObjective
     * in the model's IFC), its words as the requirement's text, its property requirement, measuring as the method, and what the trial
     * found as the basis. Which of the elements the section applies to is for the person to narrow; a rule that has its point already
     * keeps it. @param {string} id the model @param {Array<{rule: any, counts: Record<string, number>, items: Array<{guid: string}>}>} results
     *   data/rule-library evaluate @returns {Promise<number>} how many were made
     */
    async function fromRules(id, results) {
      const have = new Set((await list(id)).map((p) => rules.ruleFor(p.requirementRef, p.requirementText)).filter(Boolean).map((r) => r.id));
      let made = 0;
      for (const r of results || []) {
        const rule = r && r.rule;
        if (!rule || have.has(rule.id) || !(r.items || []).length) continue;
        const c = r.counts || {};
        await add(id, { title: tt('rulelib.rule.' + rule.id), properties: [rule.property], requirement: rules.reference(rule), requirementText: rule.quote,
          requirementRef: rules.requirementOf(rule), method: 'measure', documentation: 'protocol', elements: r.items.map((x) => x.guid).filter(Boolean),
          basis: tt('controlplan.rules.basis', { n: r.items.length, fail: c.fail || 0, warn: c.warn || 0, unknown: c.unknown || 0 }) });
        have.add(rule.id); made++;
      }
      return made;
    }
    /** The ids of the rows from the phone already taken in as verifications (KPL-8). @param {string} id @returns {Promise<Set<string>>} */
    async function phoneTaken(id) {
      const handle = await open(id);
      const r = await handle.engine.exec(`select value from ${INFO} where key = 'phoneRows'`);
      return new Set(((r[0] && r[0].values[0] && json(r[0].values[0][0])) || []).map(String));
    }
    /** Note rows from the phone as taken in. @param {string} id @param {string[]} ids */
    async function markPhoneTaken(id, ids) {
      const handle = await open(id);
      const all = Array.from(new Set(Array.from(await phoneTaken(id)).concat(ids.map(String)))).slice(-20000);
      await handle.engine.run(`insert or replace into ${INFO} (key, value) values ('phoneRows', ?)`, [JSON.stringify(all)]);
      datasets.scheduleSave(id);
    }
    /** Which wording of 10 kap. 6 § applies: 'new' from 1 July 2026, 'old' for an application made before, '' when not known. */
    const wordingOf = (project) => (project && project.applied ? (project.applied >= NEW_WORDING ? 'new' : 'old') : '');

    // ---- the checks of the plan -------------------------------------------------------------------------------------------
    const norm = (s) => String(s || '').trim().toLowerCase();
    /** Whether a "who" names a person of the organisation: the name or the initials. */
    const names = (who, person) => { const w = norm(who); return !!w && (w === norm(person.name) || (!!person.initials && w === norm(person.initials)) || w.split(/[\s,;/]+/).includes(norm(person.initials))); };
    /**
     * The plan tried against the law and Boverket's checklist. Each finding has a level (error, warn, info), a code (its text is
     * `controlplan.check.<code>`), the row it is about and the words for the text.
     * @param {any[]} points from `list` @param {{project: any, organisation: any[]}} facts from `info`
     * @returns {Array<{level: 'error'|'warn'|'info', code: string, guid?: string, params?: any}>}
     */
    function check(points, facts) {
      const out = [];
      const wording = wordingOf(facts.project);
      const strict = wording !== 'old';
      if (!wording) out.push({ level: 'info', code: 'wording.unknown' });
      else out.push({ level: 'info', code: 'wording.' + wording });
      const controls = points.filter((p) => p.kind === 'point' && p.status !== 'void');
      if (!controls.length) out.push({ level: 'warn', code: 'nopoints' });
      // The controlling official may not check what they designed (10 kap., the new wording).
      const kas = facts.organisation.filter((p) => p.role === 'ka');
      const designers = facts.organisation.filter((p) => p.role === 'designer');
      const own = kas.filter((ka) => designers.some((d) => (norm(d.name) && norm(d.name) === norm(ka.name)) || (norm(d.initials) && norm(d.initials) === norm(ka.initials))) || !!ka.designed);
      for (const ka of own) out.push({ level: 'warn', code: 'ka.designer', params: { name: ka.name || ka.initials } });
      for (const p of controls) {
        const label = { title: p.title };
        if (!p.who) out.push({ level: 'error', code: 'who', guid: p.guid, params: label });
        if (!p.method) out.push({ level: strict ? 'error' : 'warn', code: 'method', guid: p.guid, params: label });
        if (!p.requirement) out.push({ level: strict ? 'error' : 'warn', code: 'requirement', guid: p.guid, params: label });
        if (!p.properties.length) out.push({ level: 'warn', code: 'properties', guid: p.guid, params: label });
        if (!p.documentation) out.push({ level: 'warn', code: 'documentation', guid: p.guid, params: label });
        const ka = own.find((k) => names(p.who, k));
        if (ka) out.push({ level: 'error', code: 'ka.own', guid: p.guid, params: { title: p.title, name: ka.name || ka.initials } });
      }
      if (!points.some((p) => p.kind === 'notice')) out.push({ level: 'warn', code: 'nonotice' });
      if (!points.some((p) => p.kind === 'visit')) out.push({ level: 'warn', code: 'novisit' });
      const covered = new Set(controls.flatMap((p) => p.properties));
      if (controls.length) out.push({ level: 'info', code: 'covered', params: { list: Array.from(covered).sort((a, b) => a - b).join(', ') || '–' } });
      const open = points.filter((p) => p.kind === 'deviation' && !['fixed', 'void'].includes(p.status));
      if (open.length) out.push({ level: 'info', code: 'deviations', params: { n: open.length } });
      if (!facts.organisation.some((p) => p.role === 'client')) out.push({ level: 'warn', code: 'noclient' });
      // The waste management plan: the sorted mass (kg, the verifikat's values) against the plan's, for each fraction.
      for (const p of points.filter((x) => x.wasteRef && x.wasteRef.massKg)) {
        const kg = p.verifications.filter((v) => /^kg$/i.test(String(v.unit || '').trim()) && Number.isFinite(Number(String(v.value).replace(',', '.')))).reduce((a, v) => a + Number(String(v.value).replace(',', '.')), 0);
        if (!kg) continue;
        const share = Math.abs(kg - p.wasteRef.massKg) / p.wasteRef.massKg;
        if (share > WASTE_TOLERANCE) out.push({ level: 'warn', code: 'waste.mass', guid: p.guid, params: { title: p.title, kg: Math.round(kg), plan: p.wasteRef.massKg, share: Math.round(share * 100) } });
      }
      // Boverket's checklist: the plan rests on a documented risk assessment, and a requirement with critical moments has control points.
      const risk = facts.risk || {};
      if (!Object.keys(risk).length) out.push({ level: 'warn', code: 'risk.none' });
      for (const n of PROPERTIES) if (risk[n] && risk[n].critical && !covered.has(n)) out.push({ level: 'error', code: 'risk.uncovered', params: { n, name: tt('controlplan.property.' + n) } });
      return out;
    }

    // ---- BCF ------------------------------------------------------------------------------------------------------------
    /** The status of a row from a BCF status's words. @param {any} w */
    function statusOfTopic(w) { const r = issues.rank(w); return r === 2 ? 'done' : r === 1 ? 'deviation' : 'open'; }
    /** A list of the server's (strings, or objects with a name), as plain words. */
    const words = (v) => (Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? x.name || x.id || '' : String(x || ''))).filter(Boolean) : null);
    /** The first of a server's list whose words mean the rank, or null. */
    const ofRank = (list, rank) => (list || []).find((x) => issues.rank(x) === rank) || null;
    /** The labels a row carries: the plan's, each property requirement's, the method's and the role's (plan 3.1). */
    function labelsOf(p) {
      return [LABEL].concat(p.properties.map((n) => tt('controlplan.label.property', { n })), p.method && METHODS.includes(p.method) ? [tt('controlplan.method.' + p.method)] : [], p.role ? [tt('controlplan.role.' + p.role)] : []);
    }
    /** The machine-readable line: the fields BCF has no place for, so that a client that knows them reads them back. */
    function lineOf(p) {
      const data = { kind: p.kind, properties: p.properties, requirement: p.requirement || undefined, basis: p.basis || undefined, method: p.method || undefined, role: p.role || undefined, documentation: p.documentation || undefined, related: p.related || undefined, action: p.action || undefined, requirementRef: p.requirementRef || undefined };
      return LINE + ' ' + JSON.stringify(data);
    }
    /** The fields of the machine-readable line in a description, or null. @param {string} description */
    function readLine(description) {
      const at = String(description || '').lastIndexOf(LINE);
      if (at < 0) return null;
      return json(String(description).slice(at + LINE.length).split('\n')[0].trim());
    }
    /**
     * A row as a BCF topic. Without `ext` (a file) every field is the row's own; with a project's extensions, the type, status, labels,
     * stage and user are those the server's lists allow, and what they do not hold is said in the description.
     * @param {any} p a row @param {any} [ext] the project's extensions @param {any[]} [all] the plan's rows, for a deviation's point
     * @returns {any} the topic's fields
     */
    function topicOf(p, ext, all) {
      const point = p.related && all ? all.find((x) => x.guid === p.related) : null;
      const lines = [
        point ? tt('controlplan.bcf.deviationof', { title: point.title }) : '',
        p.action ? tt('controlplan.bcf.action', { text: p.action }) : '',
        p.properties.length ? tt('controlplan.bcf.properties', { list: p.properties.map((n) => `${n} ${tt('controlplan.property.' + n)}`).join('; ') }) : '',
        p.requirement ? tt('controlplan.bcf.requirement', { text: p.requirement }) : '',
        p.requirementText ? p.requirementText.slice(0, 1500) : '',
        p.requirementRef ? tt('bfs.source.line', { link: p.requirementRef.link || 'https://www.boverket.se/sv/lag--ratt/boverkets-forfattningar/', inforce: p.requirementRef.inForce || '–', updated: p.requirementRef.updated || '–' }) : '',
        p.basis ? tt('controlplan.bcf.basis', { text: p.basis }) : '',
        p.method ? tt('controlplan.bcf.method', { text: METHODS.includes(p.method) ? tt('controlplan.method.' + p.method) : p.method }) : '',
        p.who ? tt('controlplan.bcf.who', { who: p.role ? `${p.who} (${tt('controlplan.role.' + p.role)})` : p.who }) : '',
        p.stage ? tt('controlplan.bcf.stage', { stage: p.stage }) : '',
        p.documentation ? tt('controlplan.bcf.documentation', { text: DOCUMENTS.includes(p.documentation) ? tt('controlplan.doc.' + p.documentation) : p.documentation }) : '',
      ];
      const topic = { guid: p.guid, title: p.title, topic_type: TYPES[p.kind] || TYPES.point, topic_status: p.status === 'open' ? 'Open' : RANK[p.status] === 1 ? 'In progress' : 'Closed', labels: labelsOf(p) };
      if (p.who) topic.assigned_to = p.who;
      if (p.stage) topic.stage = p.stage;
      if (p.due) topic.due_date = p.due;
      if (p.related) topic.related_topics = [{ related_topic_guid: p.related }];
      if (p.requirementRef && p.requirementRef.link) topic.reference_links = [p.requirementRef.link];
      if (ext) {
        const types = words(ext.topic_type); const statuses = words(ext.topic_status); const labels = words(ext.topic_label); const stages = words(ext.stage); const users = words(ext.users);
        if (types) { const hit = types.find((x) => TYPE_WORDS[p.kind].test(x)) || types.find((x) => TYPE_WORDS.point.test(x)) || types[0]; if (hit) topic.topic_type = hit; else delete topic.topic_type; }
        if (statuses) { const hit = ofRank(statuses, RANK[p.status]) || (p.status === 'open' ? statuses[0] : null); if (hit) topic.topic_status = hit; else delete topic.topic_status; }
        if (labels) { const kept = topic.labels.filter((l) => labels.includes(l)); if (kept.length) topic.labels = kept; else delete topic.labels; }
        if (stages && p.stage && !stages.includes(p.stage)) delete topic.stage;
        if (users && p.who && !users.includes(p.who)) delete topic.assigned_to;
        delete topic.related_topics;
      }
      topic.description = lines.filter(Boolean).concat([lineOf(p)]).join('\n');
      if (p.ts) topic.creation_date = p.ts;
      return topic;
    }
    /** A verification as a BCF comment: the result, the value, the method, the note, who and when, and the attachments by name. */
    function commentOf(v) {
      const parts = [tt('controlplan.bcf.verif', { result: tt('controlplan.result.' + v.result) }), v.value ? tt('controlplan.bcf.value', { value: v.value, unit: v.unit || '' }).trim() : '',
        v.method ? tt('controlplan.bcf.method', { text: METHODS.includes(v.method) ? tt('controlplan.method.' + v.method) : v.method }) : '', v.note || '',
        v.who ? tt('controlplan.bcf.verifiedby', { who: v.who, date: v.date }) : tt('controlplan.bcf.date', { date: v.date }),
        v.files.length ? tt('controlplan.bcf.files', { names: v.files.map((f) => f.name).join(', ') }) : ''];
      return parts.filter(Boolean).join('\n');
    }
    /** A row's viewpoint as BCF wants it: the stored camera and selection, and the snapshot. */
    function viewpointOf(p) {
      const vp = Object.assign({ guid: bcfXml.newGuid() }, p.viewpoint || {});
      if (!vp.components && p.elements.length) vp.components = { selection: p.elements.map((g) => ({ ifc_guid: g, originating_system: 'Dataspatium' })), visibility: { default_visibility: true } };
      return vp;
    }
    /** A value as JSON with its keys in order, to compare two sets of fields. */
    function stable(v) { return JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x)); }
    /** A method's or documentation's code in words, for the server's fields (`method:<code>`, `doc:<code>`). */
    function wordOf(key) {
      const [kind, code] = String(key).split(':');
      if (kind === 'method') return METHODS.includes(code) ? tt('controlplan.method.' + code) : code;
      if (kind === 'doc') return DOCUMENTS.includes(code) ? tt('controlplan.doc.' + code) : code;
      return code;
    }
    /** Bytes as base64, in pieces (a snapshot is up to some hundred kB). @param {Uint8Array} bytes */
    function base64Of(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000))); return btoa(s); }
    const hasView = (p) => !!(p.viewpoint || p.elements.length || p.snapshot);

    /**
     * The plan as a BCF 3.0 file: one topic per row with its viewpoint and snapshot, the verifications as comments, their attachments
     * as documents, and a deviation related to its point; the model's file in the header.
     * @param {any} meta the model's record @param {any[]} points @param {{author?: string}} [options] @returns {Promise<Blob>}
     */
    async function toBcf(meta, points, options = {}) {
      const header = bcfXml.headerOf(meta);
      const items = points.map((p) => ({
        topic: topicOf(p, null, points), header,
        comments: p.verifications.map((v) => ({ guid: v.guid, date: v.ts, author: v.who || options.author || '', comment: commentOf(v) })),
        documents: p.verifications.flatMap((v) => v.files.map((f) => ({ guid: f.guid, filename: f.name, description: tt('controlplan.bcf.attachment', { title: p.title }), bytes: f.bytes }))),
        viewpoints: hasView(p) ? [{ viewpoint: viewpointOf(p), snapshot: p.snapshot ? { bytes: p.snapshot.bytes, type: p.snapshot.type === 'jpg' ? 'image/jpeg' : 'image/png' } : null }] : [],
      }));
      return bcfXml.write(items, { projectName: tt('controlplan.bcf.project', { model: meta ? meta.name : '' }), author: options.author });
    }

    /**
     * Send the plan to an OpenCDE server's BCF API: a row not yet there becomes a topic with its viewpoint (linked to the model's file
     * when the model came from that project and `link` is given); a row already there gets its status when it has changed. Each
     * verification not yet sent becomes a comment, and its attachments documents of the project referred to from the topic. The
     * server's own fields of an existing topic are kept. The caller has asked the person, and the copies come from the review
     * (ui/share/review `points`); without them the stored rows go as they are.
     * @param {any} connector @param {string} projectId @param {string} id the model dataset
     * On a server with Dataregium's control-plan extension (KPL-5, KPL-6) each row's fields that BCF has no place for are kept there
     * too (replaced only when they differ, with If-Match), and each verification sent is signed by the server for its author
     * (`sign: false` leaves that out); the signature is kept with the verification and checked by `pull`.
     * @param {{link?: (topic: any, ext: any) => Promise<any>, points?: any[], organisation?: any[], sign?: boolean}} [options]
     * @returns {Promise<{created: number, updated: number, same: number, comments: number, properties: number, signed: number}>}
     */
    async function send(connector, projectId, id, options = {}) {
      const opencde = await D.ensure(['families'], () => D.require('api/families/opencde'));
      const kpl = D.require('api/families/kpl');
      const kplExt = await kpl.extension(connector);
      // A server that gives its keys as a JWK set signs a verifikat when it comes in, as a JWS document (F266 d, SA-365): nothing to ask.
      const signsItself = !!((await opencde.containersOf(connector).catch(() => null)) || {}).jwksUrl;
      const organisation = options.organisation || (await info(id)).organisation;
      const ext = await opencde.extensions(connector, projectId);
      const points = options.points || await list(id);
      const mineOf = (p) => (p.server && p.server.projectId === projectId && p.server.connectorId === connector.id ? p.server : null);
      const there = new Map();
      if (points.some(mineOf)) for (const tp of await opencde.allTopics(connector, projectId)) there.set(tp.guid, tp);
      const out = { created: 0, updated: 0, same: 0, comments: 0, properties: 0, signed: 0 };
      const SERVER_FIELDS = ['guid', 'server_assigned_id', 'creation_author', 'creation_date', 'modified_author', 'modified_date', 'authorization'];
      // Points before their deviations, so that a deviation can name its point's topic.
      const ordered = points.filter((p) => p.kind !== 'deviation').concat(points.filter((p) => p.kind === 'deviation'));
      const topicGuid = new Map();
      for (const p of ordered) {
        const known = mineOf(p);
        const mine = known ? there.get(known.guid) : null;
        if (mine) {
          topicGuid.set(p.guid, mine.guid);
          const want = topicOf(p, ext, points).topic_status;
          if (!want || want === mine.topic_status || issues.rank(mine.topic_status) === RANK[p.status]) out.same++;
          else {
            const body = Object.assign({}, mine, { topic_status: want });
            for (const k of SERVER_FIELDS) delete body[k];
            await opencde.updateTopic(connector, projectId, mine.guid, body);
            out.updated++;
          }
        } else {
          const body = topicOf(p, ext, points);
          delete body.guid; delete body.creation_date;
          const topic = await opencde.createTopic(connector, projectId, body);
          topicGuid.set(p.guid, topic.guid);
          if (hasView(p)) {
            const vp = viewpointOf(p);
            delete vp.guid;
            if (p.snapshot) vp.snapshot = { snapshot_type: p.snapshot.type === 'jpg' ? 'jpg' : 'png', snapshot_data: base64Of(p.snapshot.bytes) };
            await opencde.createViewpoint(connector, projectId, topic.guid, opencde.viewpointFor(connector, vp));
          }
          if (options.link && p.elements.length) await options.link(topic, ext);
          await setServer(id, p.guid, { connectorId: connector.id, projectId, guid: topic.guid, id: topic.server_assigned_id || null, sent: new Date().toISOString() });
          out.created++;
        }
        const tg = /** @type {string} */ (topicGuid.get(p.guid));
        if (kplExt) {
          const want = kpl.propertiesOf(p, organisation, wordOf);
          const held = await kpl.properties(connector, projectId, tg);
          if (held && stable(held.properties) !== stable(want)) { await kpl.putProperties(connector, projectId, tg, want, held.etag); out.properties++; }
        }
        for (const v of p.verifications) {
          if (v.server && v.server.projectId === projectId && v.server.connectorId === connector.id) continue;
          for (const f of v.files) {
            const doc = await opencde.uploadBcfDocument(connector, projectId, new File([f.bytes], f.name, { type: f.type }));
            if (doc && doc.guid) {
              await opencde.createDocumentReference(connector, projectId, tg, { document_guid: doc.guid, description: f.name });
              // Its address, for the model's IfcDocumentReference: the other parties fetch it with the BCF API (KPL-20).
              await setFileLocation(id, f.guid, opencde.bcfDocumentUrl(connector, projectId, doc.guid));
            }
          }
          const text = commentOf(v);
          const c = await opencde.createComment(connector, projectId, tg, { comment: text });
          const server = { connectorId: connector.id, projectId, topicGuid: tg, guid: c && c.guid ? c.guid : null, sent: new Date().toISOString(), commentSha256: await kpl.sha256(text) };
          // The server signs the verifikat for its author (the one signed in), once; a refusal leaves it unsigned and is said.
          if (kplExt && !signsItself && options.sign !== false && server.guid) {
            try { server.signature = await kpl.sign(connector, projectId, tg, server.guid); out.signed++; } catch (err) { server.signError = String((err && err.message) || err); }
          }
          await setVerifServer(id, v.guid, server);
          out.comments++;
        }
      }
      return out;
    }
    /**
     * The statuses from the server: each row sent to this project takes the status its topic has there, read from the words.
     * @param {any} connector @param {string} projectId @param {string} id @returns {Promise<{changed: number, missing: number}>}
     */
    async function pull(connector, projectId, id) {
      const opencde = await D.ensure(['families'], () => D.require('api/families/opencde'));
      const topics = new Map((await opencde.allTopics(connector, projectId)).map((tp) => [tp.guid, tp]));
      const out = { changed: 0, missing: 0, verified: 0, failed: 0, unsupported: 0 };
      // The server's signatures as JWS in BCF documents (F266 d) where the server gives its keys as a JWK set; else /kpl/1.0's.
      const byJws = await pullJws(connector, projectId, id);
      if (byJws) { out.verified += byJws.verified; out.failed += byJws.failed; out.unsupported += byJws.unsupported; out.versions = byJws.versions; out.versionsValid = byJws.versionsValid; }
      const rows = await list(id);
      // The signatures of the verifications sent here, checked against the server's published keys (KPL-6).
      const kpl = D.require('api/families/kpl');
      const signed = rows.flatMap((p) => p.verifications).filter((v) => v.server && v.server.projectId === projectId && v.server.connectorId === connector.id && v.server.guid && v.server.topicGuid);
      // /kpl/1.0's own signatures only on a server without a JWK set (before Dataregium 0.6.0): after Dataregium 0.6.0 those paths are gone (SA-370),
      // so a JWK set that could not be read now is not a reason to ask them.
      const oldServer = !byJws && !((await opencde.containersOf(connector).catch(() => null)) || {}).jwksUrl;
      if (oldServer && signed.length && (await kpl.extension(connector))) {
        const keyList = await kpl.keys(connector);
        for (const v of signed) {
          const sig = v.server.signature || (await kpl.signature(connector, projectId, v.server.topicGuid, v.server.guid));
          if (!sig) continue;
          const r = await kpl.verify(sig, keyList, { commentGuid: v.server.guid, commentSha256: v.server.commentSha256, topicGuid: v.server.topicGuid });
          await setVerifServer(id, v.guid, Object.assign({}, v.server, { signature: sig, verified: { state: r.state, reason: r.reason || '', at: new Date().toISOString(), user: r.signed && r.signed.user ? r.signed.user.name || r.signed.user.id : '', signedAt: r.signed ? r.signed.signed_at : '' } }));
          if (r.state === 'valid') out.verified++; else if (r.state === 'unsupported') out.unsupported++; else out.failed++;
        }
      }
      for (const p of rows) {
        if (!p.server || p.server.projectId !== projectId || p.server.connectorId !== connector.id) continue;
        const tp = topics.get(p.server.guid);
        if (!tp) { out.missing++; continue; }
        let status = statusOfTopic(tp.topic_status);
        // A deviation that is done on the server is put right; a cancelled row keeps its own word.
        if (status === 'done' && p.kind === 'deviation') status = 'fixed';
        if (p.status === 'void' || (p.status === 'fixed' && status === 'done')) status = p.status;
        const server = Object.assign({}, p.server, { status: tp.topic_status || '', pulled: new Date().toISOString() });
        await setServer(id, p.guid, server, status !== p.status ? status : null);
        if (status !== p.status) out.changed++;
      }
      return out;
    }

    /** Where an attachment is on a server (KPL-20): the address its model's IfcDocumentReference gets. */
    async function setFileLocation(id, guid, location) {
      const handle = await open(id);
      await handle.engine.run(`update ${FILES} set location = ? where guid = ?`, [clip(location, 2000), guid]);
      datasets.scheduleSave(id);
    }
    const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
    /**
     * The signed-in OpenCDE server an attachment's address is on: the same origin as the server's address, over HTTPS (or this
     * machine), and the path a BCF document's (3.8.3). Null for any other address: an address in a model never sends a request to a
     * host the person has not signed in to. @param {string} location @returns {Promise<any>}
     */
    async function serverOf(location) {
      let url;
      try { url = new URL(String(location || '')); } catch (_e) { return null; }
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(url.hostname))) return null;
      if (!/\/projects\/[^/]+\/documents\/[^/]+$/.test(url.pathname) || url.search || url.username || url.password) return null;
      const opencde = await D.ensure(['families'], () => D.require('api/families/opencde'));
      const all = await D.require('api/connectors').list();
      return all.find((c) => { try { return opencde.isOpenCde(c) && new URL(c.baseUrl).origin === url.origin && opencde.signedIn(c); } catch (_e) { return false; } }) || null;
    }
    /**
     * *Hämta bilagorna* (KPL-20, B-126): the attachments read from a model and not here yet, fetched with the BCF API of the signed-in
     * server their address is on (serverOf), each kept only when its SHA-256 is the one the model gave; one without a known SHA-256 is
     * refused. `options.download(file)` in place of the server, for the tests.
     * @param {string} id @param {{download?: (file: any) => Promise<ArrayBuffer|Uint8Array|null>}} [options]
     * @returns {Promise<{fetched: number, refused: number, unreachable: number}>}
     */
    async function fetchFiles(id, options = {}) {
      const handle = await open(id);
      const remote = (await list(id)).flatMap((p) => p.verifications.flatMap((v) => v.remote));
      const out = { fetched: 0, refused: 0, unreachable: 0 };
      const download = options.download || (async (file) => {
        const connector = await serverOf(file.location);
        if (!connector) return null;
        const opencde = D.require('api/families/opencde');
        return opencde.api(connector, file.location, { responseType: 'arraybuffer', headers: { Accept: '*/*' } });
      });
      for (const file of remote) {
        let got = null;
        try { got = file.location ? await download(file) : null; } catch (err) { D.log('control-plan', err); }
        if (!got) { out.unreachable++; continue; }
        const bytes = got instanceof Uint8Array ? got : new Uint8Array(got);
        if (!file.sha256 || hex(await crypto.subtle.digest('SHA-256', bytes)) !== file.sha256) { out.refused++; continue; }
        await handle.engine.run(`update ${FILES} set bytes = ? where guid = ?`, [bytes, file.guid]);
        out.fetched++;
      }
      if (out.fetched) datasets.scheduleSave(id);
      return out;
    }


    // ---- the server's signatures in open standards (F266 d, KPL-18) --------------------------------------------------------
    /** The signature documents' kinds, as the agreed payload names them (SA-364). */
    const JWS_KIND = { verification: 'control_plan_verification', version: 'container_version' };
    const sha256Hex = async (bytes) => hex(await crypto.subtle.digest('SHA-256', bytes));
    /** The project of a BCF document's address (…/projects/<id>/documents/<guid>). @param {string} location */
    function placeOf(location) {
      const m = /\/projects\/([^/]+)\/documents\/([^/]+)$/.exec(String(location || '').split('?')[0]);
      return m ? { projectId: decodeURIComponent(m[1]), document: decodeURIComponent(m[2]) } : null;
    }
    /** Where the plan's signatures are kept: per server and project. @param {string} id */
    async function signatures(id) {
      const handle = await open(id);
      const r = await handle.engine.exec(`select value from ${INFO} where key = 'signatures'`);
      const v = r[0] ? json(r[0].values[0][0]) : null;
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    }
    async function setSignatures(id, value) {
      const handle = await open(id);
      await handle.engine.run(`insert or replace into ${INFO} (key, value) values ('signatures', ?)`, [JSON.stringify(value)]);
      datasets.scheduleSave(id);
    }
    /**
     * The plan's own topic on a server (F268 a, SA-364): its guid is the plan's IfcWorkPlan GlobalId made a UUID, and it carries the
     * label Kontrollplan, so that the server signs each version of the model whose file has that IfcWorkPlan and puts the signature
     * there as a document. Made when the server has none; an error the person can act on when the project's labels have no
     * Kontrollplan. @param {any} connector @param {string} projectId @param {string} id the model dataset @param {string} planGlobalId
     * @returns {Promise<{guid: string, created: boolean}>}
     */
    async function planTopic(connector, projectId, id, planGlobalId) {
      const opencde = await D.ensure(['families'], () => D.require('api/families/opencde'));
      const guid = D.require('data/ifc-step').uuidOf(planGlobalId);
      if (!guid) throw new Error(tt('controlplan.err.planguid'));
      const there = await opencde.oneTopic(connector, projectId, guid);
      let created = false;
      if (!there) {
        const ext = await opencde.extensions(connector, projectId).catch(() => null);
        const labels = words(ext && ext.topic_label);
        if (labels && !labels.includes(LABEL)) throw new Error(tt('controlplan.err.nolabel', { label: LABEL }));
        const pr = (await info(id)).project;
        const meta = await datasets.get(id).catch(() => null);
        const body = { guid, title: clip(tt('controlplan.bcf.plan', { name: pr.property || (meta ? meta.name : '') }), 255), labels: [LABEL] };
        const types = words(ext && ext.topic_type);
        if (types) { const hit = types.find((x) => /kontrollplan|control.?plan/i.test(x)); if (hit) body.topic_type = hit; }
        await opencde.createTopic(connector, projectId, body);
        created = true;
      }
      const all = await signatures(id);
      all.plan = { connectorId: connector.id, projectId, guid };
      await setSignatures(id, all);
      return { guid, created };
    }
    /** The signature documents a topic refers to, by their file names. @returns {Promise<Map<string, string>>} name (lower case) to guid */
    async function jwsDocuments(opencde, connector, projectId, topicGuid, names) {
      const refs = await opencde.documentReferences(connector, projectId, topicGuid).catch((err) => { if (err && err.status === 404) return []; throw err; });
      const out = new Map();
      for (const r of refs) {
        const guid = r && r.document_guid;
        const name = guid ? names.get(String(guid).toLowerCase()) : '';
        if (name && /\.jws$/i.test(name)) out.set(name.toLowerCase(), guid);
      }
      return out;
    }
    /**
     * The server's signatures as JWS (F266 d): each verifikat sent here, from the document `<comment guid>.jws` its topic refers to,
     * checked against the server's JWK set and against what was sent (the comment, its SHA-256, the topic, the project and the
     * attachments' SHA-256); and each version of the model, from the documents `<document>-v<n>.jws` the plan's topic refers to.
     * The results are kept with the verifications and the plan; the model's IFC then names each signature (control-plan-ifc).
     * @param {any} connector @param {string} projectId @param {string} id
     * @returns {Promise<{verified: number, failed: number, unsupported: number, missing: number, versions: number}|null>} null without a JWK set
     */
    async function pullJws(connector, projectId, id) {
      const opencde = await D.ensure(['families'], () => D.require('api/families/opencde'));
      const jws = D.require('api/jws');
      const keys = await opencde.jwks(connector).catch(() => null);
      if (!keys) return null;
      const out = { verified: 0, failed: 0, unsupported: 0, missing: 0, versions: 0, versionsValid: 0 };
      const names = new Map((await opencde.bcfDocuments(connector, projectId).catch(() => [])).map((d) => [String(d.guid).toLowerCase(), String(d.filename || d.file_name || '')]));
      const count = (state) => { if (state === 'valid') out.verified++; else if (state === 'unsupported') out.unsupported++; else out.failed++; };
      const rows = await list(id);
      const sent = rows.flatMap((p) => p.verifications).filter((v) => v.server && v.server.projectId === projectId && v.server.connectorId === connector.id && v.server.guid && v.server.topicGuid);
      const byTopic = new Map();
      for (const v of sent) {
        if (!byTopic.has(v.server.topicGuid)) byTopic.set(v.server.topicGuid, await jwsDocuments(opencde, connector, projectId, v.server.topicGuid, names));
        const doc = byTopic.get(v.server.topicGuid).get(jws.names.verification(v.server.guid));
        if (!doc) { out.missing++; continue; }
        const text = await opencde.bcfDocument(connector, projectId, doc);
        // The attachments sent with the verifikat: their documents with the SHA-256 of what went.
        const documents = [];
        for (const f of v.files) { const at = placeOf(f.location); if (at && f.bytes) documents.push({ guid: at.document, sha256: await sha256Hex(f.bytes) }); }
        const r = await jws.verify(text, keys, { kind: JWS_KIND.verification, server: connector.baseUrl, fields: { project_id: projectId, topic_guid: v.server.topicGuid, comment_guid: v.server.guid, comment_sha256: v.server.commentSha256 || undefined } });
        let state = r.state, reason = r.reason || '';
        if (state === 'valid') {
          const listed = new Map((Array.isArray(r.payload.documents) ? r.payload.documents : []).map((x) => [String(x && x.guid).toLowerCase(), x && x.sha256]));
          const off = documents.find((x) => listed.get(String(x.guid).toLowerCase()) !== x.sha256);
          if (off) { state = 'invalid'; reason = 'documents'; }
        }
        count(state);
        const p = r.payload || {};
        await setVerifServer(id, v.guid, Object.assign({}, v.server, { jws: { document: doc, location: opencde.bcfDocumentUrl(connector, projectId, doc), name: jws.names.verification(v.server.guid), kid: r.kid || '', state, reason, at: new Date().toISOString(), author: String(p.author || ''), signedAt: String(p.signed_at || '') } }));
      }
      // The versions, from the plan's own topic.
      const all = await signatures(id);
      const plan = all.plan && all.plan.connectorId === connector.id && all.plan.projectId === projectId ? all.plan : null;
      if (plan) {
        const docs = await jwsDocuments(opencde, connector, projectId, plan.guid, names);
        const versions = [];
        for (const [name, doc] of docs) {
          const m = /^(.+)-v(\d+)\.jws$/i.exec(name);
          if (!m) continue;
          const r = await jws.verify(await opencde.bcfDocument(connector, projectId, doc), keys, { kind: JWS_KIND.version, server: connector.baseUrl, fields: { project_id: projectId, topic_guid: plan.guid } });
          const p = r.payload || {};
          let state = r.state, reason = r.reason || '';
          if (state === 'valid' && (String(p.document_id).toLowerCase() !== m[1].toLowerCase() || Number(p.version_index) !== Number(m[2]))) { state = 'invalid'; reason = 'document_id'; }
          versions.push({ document: doc, location: opencde.bcfDocumentUrl(connector, projectId, doc), kid: r.kid || '', state, reason, documentId: String(p.document_id || m[1]), versionIndex: Number(p.version_index || m[2]), fileSha256: String(p.file_sha256 || ''), stateOnServer: String(p.state || ''), signedAt: String(p.signed_at || ''), previous: p.previous || null });
          out.versions++;
          if (state === 'valid') out.versionsValid++;
        }
        versions.sort((a, b) => a.versionIndex - b.versionIndex);
        all.versions = versions;
        await setSignatures(id, all);
      }
      return out;
    }
    /**
     * *Pröva signaturerna* for a plan read from another party's model: each verifikat whose IfcApproval names the server's signature
     * (an IfcDocumentReference with `JWS EdDSA kid=…`) is fetched with the BCF API of the signed-in server its address is on
     * (serverOf, as the attachments) and checked: the server's key, the kind, the server, the project of the address and the comment
     * the document is named after. `options.download` and `options.keys` in place of the server, for the tests.
     * @param {string} id @param {{download?: (sig: any) => Promise<Uint8Array|null>, keys?: (sig: any) => Promise<any>}} [options]
     * @returns {Promise<{verified: number, failed: number, unsupported: number, unreachable: number}>}
     */
    async function checkSignatures(id, options = {}) {
      const jws = await D.ensure(['families'], () => D.require('api/jws'));
      const out = { verified: 0, failed: 0, unsupported: 0, unreachable: 0 };
      const rows = await list(id);
      for (const v of rows.flatMap((p) => p.verifications)) {
        const sig = v.server && v.server.jws;
        if (!sig || !sig.location || v.server.connectorId) continue;
        const at = placeOf(sig.location);
        const comment = /^(.+)\.jws$/i.exec(String(sig.name || ''));
        let text = null, keys = null;
        try {
          if (options.download) { text = await options.download(sig); keys = await options.keys(sig); } else {
            const connector = await serverOf(sig.location);
            if (connector) {
              const opencde = D.require('api/families/opencde');
              keys = await opencde.jwks(connector);
              text = keys ? new Uint8Array(await opencde.api(connector, sig.location, { responseType: 'arraybuffer', headers: { Accept: '*/*' } })) : null;
            }
          }
        } catch (err) { D.log('control-plan', err); }
        if (!text || !keys || !at || !comment) { out.unreachable++; continue; }
        const r = await jws.verify(text, keys, { kind: JWS_KIND.verification, server: sig.location, fields: { project_id: at.projectId, comment_guid: comment[1] } });
        if (r.state === 'valid') out.verified++; else if (r.state === 'unsupported') out.unsupported++; else out.failed++;
        const p = r.payload || {};
        await setVerifServer(id, v.guid, Object.assign({}, v.server, { jws: Object.assign({}, sig, { kid: r.kid || sig.kid || '', state: r.state, reason: r.reason || '', at: new Date().toISOString(), author: String(p.author || ''), signedAt: String(p.signed_at || '') }) }));
      }
      return out;
    }

    return { planTopic, pullJws, checkSignatures, signatures, JWS_KIND, fetchFiles, serverOf, setFileLocation, WASTE_CODES, WASTE_TOLERANCE, fromWaste, TABLE, VERIF, FILES, INFO, KINDS, STATUSES, RANK, PROPERTIES, METHODS, ROLES, DOCUMENTS, RESULTS, NEW_WORDING, LABEL, TYPES, has, list, get, add, addDeviation, addVerification, setRequirement, setStatus, remove,
      info, setInfo, setRisk, merge, fromIds, fromRules, verifyFromIds, wordingOf, phoneTaken, markPhoneTaken, check, topicOf, commentOf, readLine, viewpointOf, statusOfTopic, toBcf, send, pull };
  });
})();
