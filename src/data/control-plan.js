// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The control plan of a model (kontrollplan, PBL 10 kap. 6 §; Boverket's proposal B1 in report 2024:26, UL-66): control points placed
 * in the model, each with what is checked, the requirement it is checked against, who checks and when, the elements it is about and
 * the view it was made from (camera, section and a snapshot), and a status. The points are kept in the model's own SQLite file (table
 * `_control_plan`), so they travel with the dataset, its backups and packages; the names typed under "who" stay there and go through
 * the review before anything leaves (data/share-scan reads the table). A point is a BCF topic in all but storage: the plan is written
 * as a BCF file (`toBcf`) and sent to an OpenCDE server's BCF API (`send`) as one topic per point with its viewpoint; statuses come back
 * with `pull`. The server's own lists decide the type, status, label, stage and user a topic may carry; what a list lacks goes in the
 * description instead. Nothing here touches the DOM, and the network only through api/families/opencde when the caller sends or pulls.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/control-plan', ['data/datasets', 'data/bcf-xml', 'data/issues'], (datasets, bcfXml, issues) => {
    const TABLE = '_control_plan';
    const SCHEMA = `create table if not exists ${TABLE} (guid text primary key, ts text, title text, requirement text, who text, stage text, due text,
      status text, elements text, element_ids text, viewpoint text, snapshot blob, snapshot_type text, server text, modified text)`;
    /** The statuses of a point, in the order they are offered: not yet checked, checked without remark, a deviation to put right. */
    const STATUSES = ['open', 'done', 'deviation'];
    /** What each status means as a BCF status (data/issues ranks): open 0, a deviation is work in progress 1, done 2. */
    const RANK = { open: 0, deviation: 1, done: 2 };
    /** The label and topic type a point carries where the server's lists have them. */
    const LABEL = 'Kontrollplan';
    const MAX_TEXT = 4000;
    const clip = (v, n = MAX_TEXT) => String(v === null || v === undefined ? '' : v).trim().slice(0, n);
    const json = (v) => { if (!v) return null; try { return JSON.parse(v); } catch (_e) { return null; } };

    const preparing = new WeakMap();
    /** The open dataset with its table made ready. @param {string} id */
    async function open(id) {
      const handle = await datasets.ensureOpen(id);
      let step = preparing.get(handle);
      if (!step) { step = handle.engine.run(SCHEMA).finally(() => preparing.delete(handle)); preparing.set(handle, step); }
      await step;
      return handle;
    }
    /** Whether a dataset has a control plan, without making the table. @param {string} id */
    async function has(id) {
      const handle = await datasets.ensureOpen(id);
      const r = await handle.engine.exec(`select count(*) from sqlite_master where type = 'table' and name = '${TABLE}'`);
      if (!r[0] || !r[0].values[0][0]) return false;
      const n = await handle.engine.exec(`select count(*) from ${TABLE}`);
      return Number(n[0].values[0][0]) > 0;
    }
    const COLS = 'guid, ts, title, requirement, who, stage, due, status, elements, element_ids, viewpoint, snapshot, snapshot_type, server, modified';
    function pointOf(r) {
      return { guid: r[0], ts: r[1], title: r[2] || '', requirement: r[3] || '', who: r[4] || '', stage: r[5] || '', due: r[6] || '', status: STATUSES.includes(r[7]) ? r[7] : 'open',
        elements: json(r[8]) || [], elementIds: json(r[9]) || [], viewpoint: json(r[10]), snapshot: r[11] && r[11].length ? { bytes: r[11], type: r[12] || 'png' } : null, server: json(r[13]), modified: r[14] || r[1] };
    }

    /**
     * The points of a model's control plan, oldest first.
     * @param {string} id @returns {Promise<Array<{guid: string, ts: string, title: string, requirement: string, who: string, stage: string, due: string, status: string, elements: string[], elementIds: number[], viewpoint: any, snapshot: {bytes: Uint8Array, type: string}|null, server: any, modified: string}>>}
     */
    async function list(id) {
      const handle = await open(id);
      const r = await handle.engine.exec(`select ${COLS} from ${TABLE} order by ts, rowid`);
      return (r[0] ? r[0].values : []).map(pointOf);
    }
    /** One point, or null. @param {string} id @param {string} guid */
    async function get(id, guid) {
      const handle = await open(id);
      const r = await handle.engine.exec(`select ${COLS} from ${TABLE} where guid = ?`, [guid]);
      return r[0] && r[0].values[0] ? pointOf(r[0].values[0]) : null;
    }

    /**
     * A new point from the model: what, the requirement, who and when as the person wrote them, the elements (their STEP ids and IFC
     * GUIDs) and the view as a BCF viewpoint (camera, clipping planes, the elements as its selection) with its snapshot. It is noted
     * in the dataset's history.
     * @param {string} id the model dataset
     * @param {{title: string, requirement?: string, who?: string, stage?: string, due?: string, elementIds?: number[], elements?: string[], viewpoint?: any, snapshot?: {bytes: Uint8Array, type?: string}|null}} input
     */
    async function add(id, input) {
      const title = clip(input.title, 255);
      if (!title) throw new Error(D.t('controlplan.err.title'));
      const due = clip(input.due, 10);
      if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error(D.t('controlplan.err.due'));
      const handle = await open(id);
      const now = new Date().toISOString();
      const guid = bcfXml.newGuid();
      const vp = input.viewpoint ? Object.assign({}, input.viewpoint) : null;
      if (vp) delete vp.snapshot;
      const snap = input.snapshot && input.snapshot.bytes && input.snapshot.bytes.length ? input.snapshot : null;
      await handle.engine.run(`insert into ${TABLE} (${COLS}) values (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, null, ?)`, [guid, now, title, clip(input.requirement), clip(input.who, 255), clip(input.stage, 255), due || null,
        JSON.stringify((input.elements || []).map(String)), JSON.stringify((input.elementIds || []).map(Number)), vp ? JSON.stringify(vp) : null, snap ? snap.bytes : null, snap ? (snap.type === 'jpg' ? 'jpg' : 'png') : null, now]);
      await datasets.appendLog(handle, 'control-plan', { guid, description: D.t('controlplan.log.added', { title }) });
      datasets.scheduleSave(id);
      return /** @type {any} */ (await get(id, guid));
    }
    /** A point's status. @param {string} id @param {string} guid @param {string} status one of STATUSES */
    async function setStatus(id, guid, status) {
      if (!STATUSES.includes(status)) throw new Error(D.t('controlplan.err.status'));
      const handle = await open(id);
      await handle.engine.run(`update ${TABLE} set status = ?, modified = ? where guid = ?`, [status, new Date().toISOString(), guid]);
      await datasets.appendLog(handle, 'control-plan', { guid, status, description: D.t('controlplan.log.status', { status: D.t('controlplan.status.' + status) }) });
      datasets.scheduleSave(id);
    }
    /** Remove a point (the topic on a server stays). @param {string} id @param {string} guid */
    async function remove(id, guid) {
      const handle = await open(id);
      await handle.engine.run(`delete from ${TABLE} where guid = ?`, [guid]);
      await datasets.appendLog(handle, 'control-plan', { guid, description: D.t('controlplan.log.removed') });
      datasets.scheduleSave(id);
    }
    async function setServer(id, guid, server, status) {
      const handle = await open(id);
      if (status) await handle.engine.run(`update ${TABLE} set server = ?, status = ? where guid = ?`, [JSON.stringify(server), status, guid]);
      else await handle.engine.run(`update ${TABLE} set server = ? where guid = ?`, [JSON.stringify(server), guid]);
      datasets.scheduleSave(id);
    }

    // ---- BCF ------------------------------------------------------------------------------------------------------------
    /** The status of a point from a BCF status's words. @param {any} words */
    function statusOfTopic(words) { const r = issues.rank(words); return r === 2 ? 'done' : r === 1 ? 'deviation' : 'open'; }
    /** A list of the server's (strings, or objects with a name), as plain words. */
    const words = (v) => (Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? x.name || x.id || '' : String(x || ''))).filter(Boolean) : null);
    /** The first of a server's list whose words mean the rank, or null. */
    const ofRank = (list, rank) => (list || []).find((x) => issues.rank(x) === rank) || null;
    /**
     * A point as a BCF topic. Without `ext` (a file) every field is the point's own; with a project's extensions, the type, status,
     * label, stage and user are those the server's lists allow, and what they do not hold is said in the description.
     * @param {any} p a point @param {any} [ext] the project's extensions @returns {any} the topic's fields
     */
    function topicOf(p, ext) {
      const tt = D.t;
      const lines = [p.requirement ? tt('controlplan.bcf.requirement', { text: p.requirement }) : '', p.who ? tt('controlplan.bcf.who', { who: p.who }) : '', p.stage ? tt('controlplan.bcf.stage', { stage: p.stage }) : ''];
      const topic = { guid: p.guid, title: p.title, topic_type: 'Inspection', topic_status: p.status === 'done' ? 'Closed' : p.status === 'deviation' ? 'In progress' : 'Open', labels: [LABEL] };
      if (p.who) topic.assigned_to = p.who;
      if (p.stage) topic.stage = p.stage;
      if (p.due) topic.due_date = p.due;
      if (ext) {
        const types = words(ext.topic_type); const statuses = words(ext.topic_status); const labels = words(ext.topic_label); const stages = words(ext.stage); const users = words(ext.users);
        if (types) { const hit = types.find((x) => /kontroll|inspect|control/i.test(x)) || types[0]; if (hit) topic.topic_type = hit; else delete topic.topic_type; }
        if (statuses) { const hit = ofRank(statuses, RANK[p.status]) || (p.status === 'open' ? statuses[0] : null); if (hit) topic.topic_status = hit; else delete topic.topic_status; }
        if (labels) { if (labels.includes(LABEL)) topic.labels = [LABEL]; else delete topic.labels; }
        if (stages && p.stage && !stages.includes(p.stage)) delete topic.stage;
        if (users && p.who && !users.includes(p.who)) delete topic.assigned_to;
      }
      const description = lines.filter(Boolean).join('\n');
      if (description) topic.description = description;
      if (p.ts) topic.creation_date = p.ts;
      return topic;
    }
    /** A point's viewpoint as BCF wants it: the stored camera and selection, and the snapshot. */
    function viewpointOf(p) {
      const vp = Object.assign({ guid: bcfXml.newGuid() }, p.viewpoint || {});
      if (!vp.components && p.elements.length) vp.components = { selection: p.elements.map((g) => ({ ifc_guid: g, originating_system: 'Dataspatium' })), visibility: { default_visibility: true } };
      return vp;
    }
    /** Bytes as base64, in pieces (a snapshot is up to some hundred kB). @param {Uint8Array} bytes */
    function base64Of(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000))); return btoa(s); }

    /**
     * The plan as a BCF 3.0 file: one topic per point (or per point of `only`) with its viewpoint and snapshot, the model's file in
     * the header. @param {any} meta the model's record @param {any[]} points @param {{author?: string}} [options] @returns {Promise<Blob>}
     */
    async function toBcf(meta, points, options = {}) {
      const header = bcfXml.headerOf(meta);
      const items = points.map((p) => ({ topic: topicOf(p), header, viewpoints: [{ viewpoint: viewpointOf(p), snapshot: p.snapshot ? { bytes: p.snapshot.bytes, type: p.snapshot.type === 'jpg' ? 'image/jpeg' : 'image/png' } : null }] }));
      return bcfXml.write(items, { projectName: D.t('controlplan.bcf.project', { model: meta ? meta.name : '' }), author: options.author });
    }

    /**
     * Send the plan to an OpenCDE server's BCF API: a point not yet there becomes a topic with its viewpoint (linked to the model's file
     * when the model came from that project and `link` is given), and a point already there gets its status when it has changed. The
     * server's own fields of an existing topic are kept. The caller has asked the person (consent goes through opencde's requests).
     * @param {any} connector @param {string} projectId @param {string} id the model dataset
     * `points` are the copies the review let go (ui/share/review `points`); without them the stored points go as they are.
     * @param {{link?: (topic: any, ext: any) => Promise<any>, points?: any[]}} [options]
     * @returns {Promise<{created: number, updated: number, same: number}>}
     */
    async function send(connector, projectId, id, options = {}) {
      const opencde = await D.ensure(['families'], () => D.require('api/families/opencde'));
      const ext = await opencde.extensions(connector, projectId);
      const points = options.points || await list(id);
      const there = new Map();
      if (points.some((p) => p.server && p.server.projectId === projectId && p.server.connectorId === connector.id)) for (const tp of await opencde.allTopics(connector, projectId)) there.set(tp.guid, tp);
      const out = { created: 0, updated: 0, same: 0 };
      const SERVER_FIELDS = ['guid', 'server_assigned_id', 'creation_author', 'creation_date', 'modified_author', 'modified_date', 'authorization'];
      for (const p of points) {
        const mine = p.server && p.server.projectId === projectId && p.server.connectorId === connector.id ? there.get(p.server.guid) : null;
        if (mine) {
          const want = topicOf(p, ext).topic_status;
          if (!want || want === mine.topic_status || issues.rank(mine.topic_status) === RANK[p.status]) { out.same++; continue; }
          const body = Object.assign({}, mine, { topic_status: want });
          for (const k of SERVER_FIELDS) delete body[k];
          await opencde.updateTopic(connector, projectId, mine.guid, body);
          out.updated++;
          continue;
        }
        const body = topicOf(p, ext);
        delete body.guid; delete body.creation_date;
        const topic = await opencde.createTopic(connector, projectId, body);
        const vp = viewpointOf(p);
        delete vp.guid;
        if (p.snapshot) vp.snapshot = { snapshot_type: p.snapshot.type === 'jpg' ? 'jpg' : 'png', snapshot_data: base64Of(p.snapshot.bytes) };
        await opencde.createViewpoint(connector, projectId, topic.guid, opencde.viewpointFor(connector, vp));
        if (options.link) await options.link(topic, ext);
        await setServer(id, p.guid, { connectorId: connector.id, projectId, guid: topic.guid, id: topic.server_assigned_id || null, sent: new Date().toISOString() });
        out.created++;
      }
      return out;
    }
    /**
     * The statuses from the server: each point sent to this project takes the status its topic has there, read from the words.
     * @param {any} connector @param {string} projectId @param {string} id @returns {Promise<{changed: number, missing: number}>}
     */
    async function pull(connector, projectId, id) {
      const opencde = await D.ensure(['families'], () => D.require('api/families/opencde'));
      const topics = new Map((await opencde.allTopics(connector, projectId)).map((tp) => [tp.guid, tp]));
      const out = { changed: 0, missing: 0 };
      for (const p of await list(id)) {
        if (!p.server || p.server.projectId !== projectId || p.server.connectorId !== connector.id) continue;
        const tp = topics.get(p.server.guid);
        if (!tp) { out.missing++; continue; }
        const status = statusOfTopic(tp.topic_status);
        const server = Object.assign({}, p.server, { status: tp.topic_status || '', pulled: new Date().toISOString() });
        await setServer(id, p.guid, server, status !== p.status ? status : null);
        if (status !== p.status) out.changed++;
      }
      return out;
    }

    return { TABLE, STATUSES, RANK, LABEL, has, list, get, add, setStatus, remove, topicOf, viewpointOf, statusOfTopic, toBcf, send, pull };
  });
})();
