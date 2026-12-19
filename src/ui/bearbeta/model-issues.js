// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The issues of a model, from the CDE it came from or from any OpenCDE source in the workspace: the BCF topics whose viewpoints
 * point at elements of this model, one list, and a click marks the elements in the 3D view and shows the snapshot and the
 * comments. With the rights for it, the user also writes: a new issue from the marked elements with the view as viewpoint, a
 * comment, a new status, a viewpoint of the current view. Nothing is fetched until asked, nothing is stored in the dataset, and
 * everything can be saved as a BCF file for clients without an API. The elements can be coloured by the status of their issues,
 * the issues saved as a table with the elements they point at (the tool Ärenden and the board Ärendeläge start from it), and the
 * coloured view saved as a chart.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/model-issues', ['ui/base', 'data/datasets', 'api/families/opencde', 'api/connectors', 'data/bcf-xml', 'data/issues', 'viz/charts', 'api/runner', 'ui/bearbeta/issue-fields', 'platform/tier', 'platform/storage/idb', 'data/exif'], (base, datasets, opencde, connectors, bcfXml, issuesLogic, charts, runner, issueFields, tier, idb, exif) => {
    const { h, t, i18n, replace } = base;
    /** Badge colours follow what a status means (data/issues.badgeKind, where the start's cards find it too). */
    const badgeKind = issuesLogic.badgeKind;
    /** Fields the server owns; a PUT sends everything else back. */
    const SERVER_FIELDS = ['guid', 'server_assigned_id', 'creation_author', 'creation_date', 'modified_author', 'modified_date', 'authorization'];
    /** The review before anything leaves (ui/share/review), in the group 'share' (src/boot.js), loaded on the person's press. */
    const reviewer = () => D.ensure(['share'], () => D.require('ui/share/review'));
    /**
     * New issues that could not reach the server (PLAN 25 T3): kept in this browser, with what of them did reach it, until the person
     * sends them again. One list for every server and project; each draft names its own.
     */
    const DRAFTS = 'issues.drafts';
    /** Whether an error means that the server could not be reached, so that the issue waits as a draft. */
    const isOffline = (err) => !!(err && err.kind === 'network') || (typeof navigator !== 'undefined' && navigator.onLine === false);
    async function readDrafts() { const all = await idb.getSetting(DRAFTS, []); return Array.isArray(all) ? all : []; }
    async function writeDrafts(all) { if (all.length) await idb.setSetting(DRAFTS, all); else await idb.deleteSetting(DRAFTS); }
    /** The picture types a BCF snapshot may have. */
    const PHOTO_TYPES = 'image/jpeg,image/png';
    /** At most this many marked elements go into a BCF file of one's own, and the first this many issues per element get a picture. */
    const FILE_MAX = 500;
    const FILE_PICTURES = 50;

    /**
     * @param {any} ctx shell context
     * @param {any} ds the model dataset
     * @param {{select: (ids: number[], fit: boolean) => void, view?: () => any, png?: () => string, marked?: () => number[], setColors?: (groups: Array<{color: string, ids: number[]}>) => void, colored?: (on: boolean) => void, bounds?: (ids: number[]) => ({min: number[], max: number[]}|null), pictures?: (shots: any[]) => Promise<string[]>, connectorId?: string, projectId?: string}} hooks
     *   bounds: elements' box in the model's own metres; pictures: pictures of the model from viewpoints (viz/model-draw pictures)
     */
    function create(ctx, ds, hooks) {
      const { ui, shell, services } = ctx;
      const cde = (ds.source && ds.source.cde) || {};
      const s = { connector: null, connectors: [], projects: null, projectId: hooks.projectId || cde.projectId || '', ext: null, rights: null, topics: null, parts: new Map(), elements: new Map(), selected: null, comments: [], viewpoints: [], snapshot: '', busy: '', error: '', missing: 0, comment: '', replyTo: '', drafts: [] };
      const el = h('div', { class: 'dm-stack-sm dm-model-issues', 'data-model-issues': '' });
      /** Colours by status in the 3D view, and the legend they get. */
      s.colored = false; s.legend = []; s.groups = [];
      let alive = true;
      const fail = (err) => { s.error = String((err && err.message) || err); shell.log(s.error, 'error'); };
      const may = (kind, action) => !!(s.rights && s.rights[kind] && s.rights[kind].includes(action));

      async function start() {
        // The servers whose own tier holds the BCF API (platform/tier); one that announces Dokument offers no issues.
        s.connectors = (await connectors.list()).filter((c) => opencde.isOpenCde(c) && tier.shows('cde.bcf', { server: c.id }));
        s.connector = s.connectors.find((c) => c.id === (hooks.connectorId || cde.connectorId)) || s.connectors[0] || null;
        await refreshDrafts();
        render();
        if (s.connector && opencde.signedIn(s.connector) && s.projectId) await load();
      }
      async function signIn() {
        if (!s.connector) return;
        s.busy = 'login'; s.error = ''; render();
        try {
          if (!opencde.redirectUri()) throw new Error(t('issues.err.file'));
          await opencde.login(s.connector);
          await load();
        } catch (err) { fail(err); }
        s.busy = ''; render();
      }
      /** The project's topics and the elements their viewpoints point at, matched against this model by guid. */
      async function load() {
        if (!s.connector || !opencde.signedIn(s.connector)) return;
        s.busy = 'topics'; s.error = ''; render();
        try {
          if (!s.projects) s.projects = await opencde.projects(s.connector);
          if (!s.projectId || !s.projects.some((p) => p.project_id === s.projectId)) s.projectId = s.projects[0] ? s.projects[0].project_id : '';
          if (!s.projectId) { s.topics = []; s.busy = ''; render(); return; }
          s.ext = await opencde.extensions(s.connector, s.projectId);
          s.rights = { project: s.ext.project_actions || [], topic: s.ext.topic_actions || [], comment: s.ext.comment_actions || [] };
          const topics = await opencde.allTopics(s.connector, s.projectId);
          const table = await opencde.fetchComponents(s.connector, s.projectId, topics);
          const at = Object.fromEntries(table.columns.map((c, i) => [c, i]));
          s.parts = new Map();
          const guids = new Set();
          for (const r of table.rows) {
            const guid = r[at.ifc_guid];
            if (!guid) continue;
            guids.add(String(guid));
            const list = s.parts.get(r[at.topic_guid]) || [];
            list.push({ guid: String(guid), role: r[at.role], color: r[at.color], viewpoint: r[at.viewpoint_guid] });
            s.parts.set(r[at.topic_guid], list);
          }
          s.elements = await elementsByGuid(Array.from(guids));
          // Topics that point at this model first, the rest after; within each group the newest first.
          const touches = (tp) => (s.parts.get(tp.guid) || []).filter((c) => s.elements.has(c.guid)).length;
          topics.sort((a, b) => (touches(b) > 0) - (touches(a) > 0) || String(b.modified_date || b.creation_date || '').localeCompare(String(a.modified_date || a.creation_date || '')));
          s.topics = topics;
          s.missing = topics.filter((tp) => (s.parts.get(tp.guid) || []).length && !touches(tp)).length;
          applyColors();
          shell.log(t('issues.fetched', { n: i18n.formatNumber(topics.length), model: i18n.formatNumber(topics.filter((tp) => touches(tp) > 0).length) }), 'ok');
        } catch (err) { s.topics = null; fail(err); }
        s.busy = ''; render();
      }
      /** The model's elements for the guids, in chunks the query can take. */
      async function elementsByGuid(guids) {
        const out = new Map();
        if (!guids.length) return out;
        const engine = (await datasets.ensureOpen(ds.id)).engine;
        for (let i = 0; i < guids.length; i += 400) {
          const chunk = guids.slice(i, i + 400);
          const res = await engine.exec(`select id, guid from data where guid in (${chunk.map(() => '?').join(', ')})`, chunk);
          for (const r of (res[0] ? res[0].values : [])) out.set(String(r[1]), Number(r[0]));
        }
        return out;
      }
      /** The guids of some element ids, for the components of a viewpoint. */
      async function guidsOf(ids) {
        if (!ids.length) return [];
        const engine = (await datasets.ensureOpen(ds.id)).engine;
        const res = await engine.exec(`select guid from data where id in (${ids.map(() => '?').join(', ')}) and guid is not null`, ids);
        return (res[0] ? res[0].values : []).map((r) => String(r[0]));
      }
      /** The lines of the first viewpoint that has any (BCF lines: the measurements of a saved view). */
      const linesOf = (viewpoints) => { const v = (viewpoints || []).find((x) => Array.isArray(x.lines) && x.lines.length); return v ? v.lines : []; };
      const lengthOf = (l) => Math.hypot(l.end_point.x - l.start_point.x, l.end_point.y - l.start_point.y, l.end_point.z - l.start_point.z);
      const elementIds = (tp) => (s.parts.get(tp.guid) || []).map((c) => s.elements.get(c.guid)).filter((id) => id !== undefined);
      const current = () => (s.selected && s.topics ? s.topics.find((tp) => tp.guid === s.selected) : null);

      async function choose(tp) {
        s.selected = tp.guid; s.comments = []; s.viewpoints = []; s.replyTo = ''; clearSnapshot();
        if (hooks.showLines) hooks.showLines([]);
        hooks.select(elementIds(tp), true);
        render();
        try {
          const [comments, viewpoints] = await Promise.all([opencde.comments(s.connector, s.projectId, tp.guid), opencde.viewpoints(s.connector, s.projectId, tp.guid)]);
          if (s.selected !== tp.guid) return;
          s.comments = comments; s.viewpoints = viewpoints;
          // The view goes where the viewpoint's camera stood; without a camera it stays on the elements.
          const withCamera = viewpoints.find((v) => v.perspective_camera || v.orthogonal_camera);
          if (withCamera && hooks.camera) hooks.camera(withCamera);
          // The measurements saved with a view (BCF lines) are drawn again, also from a viewpoint without a camera.
          if (hooks.showLines) hooks.showLines(linesOf(viewpoints));
          const withPicture = viewpoints.find((v) => v.snapshot);
          if (withPicture) {
            const got = await opencde.binary(s.connector, `${opencde.bcfBase(s.connector)}/projects/${encodeURIComponent(s.projectId)}/topics/${encodeURIComponent(tp.guid)}/viewpoints/${encodeURIComponent(withPicture.guid)}/snapshot`, 'image/*');
            if (s.selected !== tp.guid || !alive) return;
            s.snapshot = URL.createObjectURL(new Blob([got.buffer], { type: got.contentType || 'image/png' }));
          }
        } catch (err) { fail(err); }
        render();
      }
      function clearSnapshot() { if (s.snapshot) { URL.revokeObjectURL(s.snapshot); s.snapshot = ''; } }

      // ---- colours, table and chart --------------------------------------------------------------------------------
      /** The colour groups for the view: empty when colours are off or nothing is fetched. */
      function computeColors() {
        if (!s.colored || !s.topics) return { groups: [], legend: [] };
        return issuesLogic.colorGroups(s.topics, s.parts, s.elements);
      }
      function applyColors() {
        const out = computeColors();
        s.groups = out.groups; s.legend = out.legend;
        if (hooks.setColors) hooks.setColors(out.groups);
      }
      const currentColors = () => s.groups.slice();
      /** The issues' colours on or off from outside (the model view's Färg efter, G8). @param {boolean} on */
      function setColored(on) { s.colored = !!on; applyColors(); render(); }
      /** Type, name and storey of the model's elements the issues point at. */
      async function elementInfo() {
        const info = new Map();
        const guids = Array.from(s.elements.keys());
        if (!guids.length) return info;
        const engine = (await datasets.ensureOpen(ds.id)).engine;
        for (let i = 0; i < guids.length; i += 400) {
          const chunk = guids.slice(i, i + 400);
          const res = await engine.exec(`select guid, typ, namn, vaning from data where guid in (${chunk.map(() => '?').join(', ')})`, chunk);
          for (const r of (res[0] ? res[0].values : [])) info.set(String(r[0]), { typ: r[1], namn: r[2], vaning: r[3] });
        }
        return info;
      }
      /** The issues as a dataset of their own, one row per issue and element, remembering the model and the project. */
      async function saveTable() {
        if (!s.topics || s.busy) return null;
        s.busy = 'table'; s.error = ''; render();
        try {
          const table = issuesLogic.tableOf(s.topics, s.parts, await elementInfo());
          const project = (s.projects || []).find((p) => p.project_id === s.projectId);
          const host = opencde.hostOf(s.connector.baseUrl);
          const meta = await runner.toDataset(table, {
            name: t('issues.table.name', { model: ds.name }),
            description: t('issues.table.description', { project: project ? project.name : s.projectId, host, model: ds.name }),
            source: { kind: 'file', fileName: '', cde: { connectorId: s.connector.id, connectorName: s.connector.name, host, projectId: s.projectId, projectName: project ? project.name : '', kind: 'issues', modelId: ds.id, modelName: ds.name, fetchedAt: new Date().toISOString() } },
          });
          const done = t('issues.table.saved', { name: meta.name, n: i18n.formatNumber(table.rows.length) });
          shell.log(done, 'ok'); ui.toast.show(done, { kind: 'ok' });
          s.busy = ''; render();
          return meta;
        } catch (err) { fail(err); s.busy = ''; render(); return null; }
      }
      /** The coloured view as a model chart, for dashboards and documents. */
      async function saveChart() {
        if (!s.topics || s.busy) return null;
        s.busy = 'chart'; s.error = ''; render();
        try {
          const out = s.colored ? computeColors() : issuesLogic.colorGroups(s.topics, s.parts, s.elements);
          const chart = charts.create('model', ds, t('issues.chart.name', { model: ds.name }));
          chart.model = { datasetId: ds.id, visible: null, filter: { typ: '', vaning: '', lager: '', search: '' }, view: hooks.view ? hooks.view() : null, colors: out.groups, legend: out.legend };
          const saved = await charts.save(chart);
          const done = t('issues.chart.saved', { name: saved.name });
          shell.log(done, 'ok'); ui.toast.show(done, { kind: 'ok' });
          s.busy = ''; render();
          return saved;
        } catch (err) { fail(err); s.busy = ''; render(); return null; }
      }

      // ---- writing ---------------------------------------------------------------------------------------------
      /** The current 3D view as a BCF viewpoint: camera, snapshot and the marked elements as the selection. */
      async function viewpointFromView(ids, withPicture = true) {
        const view = hooks.view ? hooks.view() : null;
        const picture = withPicture && hooks.png ? hooks.png() : '';
        const guids = await guidsOf(ids || []);
        const vp = {};
        // BCF cameras are in the model's own coordinates with Z up, so that Bonsai and other clients show the same place.
        if (view) Object.assign(vp, bcfXml.cameraOfView(view.ifc ? Object.assign({}, view, view.ifc) : view, view.ifc ? { worldUp: [0, 0, 1] } : {}));
        // A section goes with the viewpoint as BCF clipping planes, in the model's coordinates as the drawing keeps them.
        if (view && Array.isArray(view.section) && view.section.length) {
          const pt = (v) => ({ x: Math.round(v[0] * 1000) / 1000, y: Math.round(v[1] * 1000) / 1000, z: Math.round(v[2] * 1000) / 1000 });
          vp.clipping_planes = view.section.map((c) => ({ location: pt(c.location), direction: pt(c.direction) }));
        }
        // The picture at most 1500 px on its longest side, as BCF asks: the canvas has the screen's pixels.
        const fitted = picture ? await bcfXml.fitDataUrl(picture) : null;
        if (fitted) vp.snapshot = { snapshot_type: fitted.snapshotType, snapshot_data: fitted.base64 };
        vp.components = { selection: guids.map((g) => ({ ifc_guid: g, originating_system: 'Dataspatium' })), visibility: { default_visibility: true } };
        // The measurements taken with Mät go with the view as BCF lines, in the model's own coordinates (PLAN 25 T1).
        const measured = hooks.lines ? hooks.lines() || [] : [];
        const xyz = (v) => ({ x: Math.round(v[0] * 1000) / 1000, y: Math.round(v[1] * 1000) / 1000, z: Math.round(v[2] * 1000) / 1000 });
        if (measured.length) vp.lines = measured.map((l) => ({ start_point: xyz(l.start), end_point: xyz(l.end) }));
        if (!view && !picture && !guids.length && !measured.length) return null;
        return vp;
      }
      /**
       * The new topic tied to this model's file (BCF 3.3.3) when the server lets the person: the project's own entry for the model's
       * document version, or the file's name, IfcProject and time stamp. A refusal leaves the topic as it is and is logged.
       */
      async function linkToModel(topic) {
        try {
          const file = await opencde.modelFile(s.connector, s.projectId, ds.source && ds.source.cde, bcfXml.headerOf(ds)[0]);
          if (await opencde.linkTopic(s.connector, s.projectId, topic, s.ext, file)) shell.log(t('issues.files.linked', { file: file.filename || file.reference || '' }), 'info');
        } catch (err) { shell.log(t('issues.files.failed', { message: String((err && err.message) || err) }), 'warn'); }
      }
      // ---- drafts and photos (PLAN 25 T3) ------------------------------------------------------------------------
      const mine = (d) => !!(s.connector && d && d.connectorId === s.connector.id && d.projectId === s.projectId);
      async function refreshDrafts() { s.drafts = (await readDrafts()).filter(mine); }
      /**
       * Sends what of a draft has not reached the server: the topic, then its viewpoints one by one, then the tie to the model's file;
       * the draft keeps track, so that a break halfway sends nothing twice.
       */
      async function sendDraft(draft) {
        if (!draft.topic) draft.topic = await opencde.createTopic(s.connector, s.projectId, draft.body);
        while (draft.viewpoints.length) { await opencde.createViewpoint(s.connector, s.projectId, draft.topic.guid, draft.viewpoints[0]); draft.viewpoints.shift(); }
        if (!draft.linked) { await linkToModel(draft.topic); draft.linked = true; }
        return draft.topic;
      }
      /** Keeps a draft that did not reach the server, in place of an older copy of itself. */
      async function keepDraft(draft) {
        const all = (await readDrafts()).filter((d) => d.id !== draft.id);
        all.push(draft);
        await writeDrafts(all);
        await refreshDrafts();
      }
      /** Sends the drafts of this server and project, oldest first, until one does not get through. */
      async function sendDrafts() {
        s.busy = 'drafts'; s.error = ''; render();
        const all = await readDrafts();
        let sent = 0;
        try {
          for (const d of all.filter(mine)) {
            try { await sendDraft(d); } catch (err) { if (!isOffline(err)) fail(err); else ui.toast.show(t('issues.drafts.offline'), { kind: 'warn' }); break; }
            all.splice(all.indexOf(d), 1);
            sent++;
          }
        } finally { await writeDrafts(all); await refreshDrafts(); s.busy = ''; }
        if (sent) {
          const text = t('issues.drafts.sent', { n: i18n.formatNumber(sent) });
          shell.log(text, 'ok');
          ui.toast.show(text, { kind: 'ok' });
          await load();
        } else render();
      }
      /**
       * A photo from the site as a viewpoint of its own: the picture without its metadata (where and with what it was taken), at most
       * 1500 px, with the marked elements as the selection. Null for a picture that is no JPEG or PNG.
       */
      async function photoViewpoint(file, ids) {
        const clean = exif.strip(new Uint8Array(await file.arrayBuffer()));
        const jpeg = clean[0] === 0xFF && clean[1] === 0xD8; const png = clean[0] === 0x89 && clean[1] === 0x50;
        if (!jpeg && !png) return null;
        const fitted = await bcfXml.fitSnapshot({ bytes: clean, type: jpeg ? 'image/jpeg' : 'image/png' });
        let text = '';
        for (let i = 0; i < fitted.bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, Array.from(fitted.bytes.subarray(i, i + 0x8000)));
        const guids = await guidsOf(ids || []);
        return { snapshot: { snapshot_type: fitted.type === 'image/jpeg' ? 'jpg' : 'png', snapshot_data: btoa(text) }, components: { selection: guids.map((g) => ({ ifc_guid: g, originating_system: 'Dataspatium' })), visibility: { default_visibility: true } } };
      }
      /** A new issue from what is marked: the dialog takes the words, the view gives the viewpoint. */
      async function newTopic() {
        const marked = hooks.marked ? hooks.marked() : [];
        const ext = s.ext || {};
        const title = /** @type {any} */ (h('dm-input', { label: t('issues.new.title') }));
        const description = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', label: t('common.description') }));
        // Type and status always have a value; the other fields of review practice are the person's choice, the responsible party
        // starting on the model's own when it names one.
        // The party's form is the group 'model-new' (src/boot.js), which Bearbeta loads with it.
        const party = await D.ensure(['model-new'], () => D.require('ui/bearbeta/party'));
        const fields = issueFields.create(ext, { required: ['topic_type', 'topic_status'], initial: { responsible: party.labels((await datasets.get(ds.id)) || ds) } });
        // A photo from the site, from the phone's camera or a file, goes with the issue as a viewpoint of its own (PLAN 25 T3).
        let photo = null;
        const photoName = h('span', { class: 'dm-help dm-small', 'data-issue-photo-name': '', text: t('issues.photo.none') });
        const photoInput = /** @type {any} */ (h('input', { type: 'file', accept: PHOTO_TYPES, capture: 'environment', hidden: '', 'data-issue-photo-input': '' }));
        photoInput.addEventListener('change', () => { photo = (photoInput.files && photoInput.files[0]) || null; photoName.textContent = photo ? photo.name : t('issues.photo.none'); });
        const photoRow = h('div', { class: 'dm-row-wrap', 'data-issue-photo': '' }, photoInput, ui.button({ label: t('issues.photo'), icon: 'image', size: 'sm', title: t('issues.photo.hint'), onClick: () => photoInput.click() }), photoName);
        const ok = await ui.dialog.open({
          title: t('issues.new'), size: 'md', help: 'cad-bim#ärenden-från-ett-cde',
          body: h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help', text: marked.length ? t('issues.new.marked', { n: i18n.formatNumber(marked.length) }) : t('issues.new.unmarked') }), title, description, ...fields.nodes, photoRow),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('issues.new.create'), variant: 'primary', value: true, primary: true }],
        });
        if (ok !== true) return;
        if (!title.value.trim()) { ui.toast.show(t('issues.err.title'), { kind: 'warn' }); return; }
        // What leaves goes through the review: the typed texts and the snapshot of the view.
        const out = await (await reviewer()).issue(ctx, { texts: { title: title.value.trim(), description: description.value.trim() }, snapshot: !!hooks.png, photo: !!photo, server: s.connector.name, project: projectName() });
        if (!out) return;
        s.busy = 'write'; s.error = ''; render();
        const body = Object.assign({ title: out.texts.title }, fields.values());
        if (out.texts.description) body.description = out.texts.description;
        const photoVp = photo && out.photo ? await photoViewpoint(photo, marked) : null;
        if (photo && out.photo && !photoVp) ui.toast.show(t('issues.photo.type'), { kind: 'warn' });
        const draft = { id: 'draft-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8), connectorId: s.connector.id, projectId: s.projectId, datasetId: ds.id, at: new Date().toISOString(), body, viewpoints: [await viewpointFromView(marked, out.snapshot), photoVp].filter(Boolean), topic: null, linked: false };
        try {
          let topic;
          try { topic = await sendDraft(draft); } catch (err) {
            if (!isOffline(err)) throw err;
            // Without a connection the issue waits in this browser, with what of it did get through, until it is sent again.
            await keepDraft(draft);
            const text = t('issues.draft.kept', { title: body.title });
            shell.log(text, 'warn');
            ui.toast.show(text, { kind: 'warn' });
            s.busy = ''; render();
            return;
          }
          shell.log(t('issues.created', { id: topic.server_assigned_id || topic.guid, title: topic.title }), 'ok');
          ui.toast.show(t('issues.created', { id: topic.server_assigned_id || topic.guid, title: topic.title }), { kind: 'ok' });
          s.busy = '';
          await load();
          const made = (s.topics || []).find((tp) => tp.guid === topic.guid);
          if (made) await choose(made);
        } catch (err) { fail(err); s.busy = ''; render(); }
      }
      /**
       * Issues from what is marked, in a BCF file of one's own (IB-04), with no server: one issue for the marked elements with the
       * view as its viewpoint and picture, or one issue per element with a camera on the element, the element as the selection and a
       * picture of it (the first FILE_PICTURES). The file is offered as a download, the person's own; nothing leaves the app.
       * @param {{title?: string, description?: string, each?: boolean, fields?: any}} [given] the dialog's answers (a test, a command)
       * @returns {Promise<Blob|null>}
       */
      async function fileTopics(given) {
        const marked = hooks.marked ? hooks.marked() : [];
        if (!marked.length) { ui.toast.show(t('issues.file.none'), { kind: 'warn' }); return null; }
        if (marked.length > FILE_MAX) { ui.toast.show(t('issues.file.many', { n: i18n.formatNumber(FILE_MAX) }), { kind: 'warn' }); return null; }
        let answers = given || null;
        if (!answers) {
          const title = /** @type {any} */ (h('dm-input', { label: t('issues.new.title'), help: t('issues.file.title.help'), 'data-issue-file-title': '' }));
          const description = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', label: t('common.description') }));
          const party = await D.ensure(['model-new'], () => D.require('ui/bearbeta/party'));
          const fields = issueFields.create(null, { initial: { responsible: party.labels((await datasets.get(ds.id)) || ds) } });
          const each = /** @type {any} */ (h('dm-switch', { label: t('issues.file.each'), title: t('issues.file.each.hint'), 'data-issue-file-each': '' }));
          each.checked = false;
          const ok = await ui.dialog.open({
            title: t('issues.file'), size: 'md', help: 'cad-bim#ärenden-ur-ett-urval',
            body: h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help', text: t('issues.file.marked', { n: i18n.formatNumber(marked.length) }) }), title, description, ...fields.nodes, marked.length > 1 ? each : null),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('issues.file.save'), variant: 'primary', value: true, primary: true }],
          });
          if (ok !== true) return null;
          answers = { title: title.value.trim(), description: description.value.trim(), each: marked.length > 1 && each.checked, fields: fields.values() };
        }
        const one = !answers.each || marked.length === 1;
        if (one && !String(answers.title || '').trim()) { ui.toast.show(t('issues.err.title'), { kind: 'warn' }); return null; }
        s.busy = 'file'; s.error = ''; render();
        try {
          const meta = await datasets.get(ds.id);
          const header = bcfXml.headerOf(meta);
          const author = bcfXml.authorOf(null, await D.require('data/comments').author());
          const now = new Date().toISOString();
          const base = Object.assign({}, answers.fields || {});
          const topicOf = (title) => Object.assign({}, base, { guid: bcfXml.newGuid(), title: title.slice(0, 255), creation_date: now }, answers.description ? { description: answers.description } : {});
          /** @type {any[]} */
          const items = [];
          if (one) {
            const vp = (await viewpointFromView(marked, true)) || {};
            const picture = vp.snapshot ? { bytes: Uint8Array.from(atob(vp.snapshot.snapshot_data), (c) => c.charCodeAt(0)), type: vp.snapshot.snapshot_type === 'jpg' ? 'image/jpeg' : 'image/png' } : null;
            delete vp.snapshot;
            items.push({ topic: topicOf(String(answers.title).trim()), comments: [], header, viewpoints: [{ viewpoint: Object.assign({ guid: bcfXml.newGuid() }, vp), snapshot: picture }] });
          } else {
            const engine = (await datasets.ensureOpen(ds.id)).engine;
            const res = await engine.exec(`select id, guid, typ, namn from data where id in (${marked.map(() => '?').join(', ')})`, marked);
            const rows = new Map((res[0] ? res[0].values : []).map((r) => [Number(r[0]), { guid: r[1] ? String(r[1]) : '', typ: String(r[2] || ''), namn: String(r[3] || '') }]));
            const view = hooks.view ? hooks.view() : null;
            const fallback = view ? bcfXml.cameraOfView(view.ifc ? Object.assign({}, view, view.ifc) : view, view.ifc ? { worldUp: [0, 0, 1] } : {}) : null;
            const viewpoints = marked.map((id) => {
              const row = rows.get(id);
              let box = null;
              try { box = hooks.bounds ? hooks.bounds([id]) : null; } catch (_err) { box = null; }
              const camera = box ? { perspective_camera: bcfXml.cameraOfBox(box) } : (fallback || {});
              return Object.assign({ guid: bcfXml.newGuid() }, camera, { components: { selection: row && row.guid ? [{ ifc_guid: row.guid, originating_system: 'Dataspatium' }] : [], visibility: { default_visibility: true } } });
            });
            // Pictures of the first elements, drawn off screen with the element marked.
            const pictures = marked.map(() => null);
            if (hooks.pictures) {
              const wanted = marked.slice(0, FILE_PICTURES);
              try {
                const urls = await hooks.pictures(wanted.map((id, i) => ({ viewpoint: viewpoints[i], selected: [id] })));
                for (let i = 0; i < wanted.length; i++) pictures[i] = urls && urls[i] ? await bcfXml.fitDataUrl(urls[i]) : null;
              } catch (err) { D.log('issues', 'pictures', err); }
            }
            marked.forEach((id, i) => {
              const row = rows.get(id) || { guid: '', typ: '', namn: '' };
              const what = [row.typ, row.namn].filter(Boolean).join(' ') || `#${id}`;
              const title = answers.title ? `${String(answers.title).trim()}: ${what}` : what;
              const pic = pictures[i] ? { bytes: pictures[i].bytes, type: pictures[i].type } : null;
              items.push({ topic: topicOf(title), comments: [], header, viewpoints: [{ viewpoint: viewpoints[i], snapshot: pic }] });
            });
          }
          const blob = await bcfXml.write(items, { projectName: meta ? meta.name : ds.name, author });
          services.files.download(blob, services.files.safeName(`${t('issues.title')} ${meta ? meta.name : ds.name || ''}`.trim(), 'bcfzip'));
          const text = t('issues.bcf.saved', { n: i18n.formatNumber(items.length) });
          shell.log(text, 'ok');
          ui.toast.show(text, { kind: 'ok' });
          s.busy = ''; render();
          return blob;
        } catch (err) { fail(err); s.busy = ''; render(); return null; }
      }
      /** The chosen project's name, for the review. */
      function projectName() { const p = (s.projects || []).find((x) => x.project_id === s.projectId); return p ? p.name : s.projectId; }
      async function sendComment() {
        const tp = current(); const typed = s.comment.trim();
        if (!tp || !typed) return;
        const out = await (await reviewer()).issue(ctx, { texts: { comment: typed }, server: s.connector.name, project: projectName() });
        if (!out) return;
        const text = out.texts.comment;
        s.busy = 'write'; render();
        try {
          await opencde.createComment(s.connector, s.projectId, tp.guid, Object.assign({ comment: text }, s.replyTo ? { reply_to_comment_guid: s.replyTo } : {}));
          s.comment = ''; s.replyTo = '';
          s.comments = await opencde.comments(s.connector, s.projectId, tp.guid);
          shell.log(t('issues.commented', { id: tp.server_assigned_id || tp.title }), 'ok');
        } catch (err) { fail(err); }
        s.busy = ''; render();
      }
      async function setStatus(value) {
        const tp = current();
        if (!tp || !value || value === tp.topic_status) return;
        // A new status carries only a word of the project's own list: the review has nothing to ask, and says so by asking nothing.
        if (!(await (await reviewer()).issue(ctx, { texts: {}, server: s.connector.name, project: projectName() }))) return;
        s.busy = 'write'; render();
        try {
          const body = Object.assign({}, tp, { topic_status: value });
          for (const k of SERVER_FIELDS) delete body[k];
          const changed = await opencde.updateTopic(s.connector, s.projectId, tp.guid, body);
          s.topics = s.topics.map((x) => (x.guid === tp.guid ? Object.assign({}, x, changed) : x));
          shell.log(t('issues.status.changed', { id: changed.server_assigned_id || changed.title, status: changed.topic_status }), 'ok');
        } catch (err) { fail(err); }
        s.busy = ''; render();
      }
      async function addViewpoint() {
        const tp = current();
        if (!tp) return;
        const out = await (await reviewer()).issue(ctx, { texts: {}, snapshot: !!hooks.png, server: s.connector.name, project: projectName() });
        if (!out) return;
        s.busy = 'write'; render();
        try {
          const vp = await viewpointFromView(hooks.marked ? hooks.marked() : [], out.snapshot);
          if (!vp) throw new Error(t('issues.err.noview'));
          await opencde.createViewpoint(s.connector, s.projectId, tp.guid, vp);
          shell.log(t('issues.viewpoint.added', { id: tp.server_assigned_id || tp.title }), 'ok');
          s.busy = '';
          await load();
          const again = (s.topics || []).find((x) => x.guid === tp.guid);
          if (again) await choose(again);
        } catch (err) { fail(err); s.busy = ''; render(); }
      }
      /** Everything the project holds, as a BCF file: for colleagues whose tools read files but no API. */
      async function saveBcf() {
        if (!s.topics) return;
        s.busy = 'bcf'; s.error = ''; render();
        try {
          const items = [];
          for (const tp of s.topics) {
            const [comments, viewpoints] = await Promise.all([opencde.comments(s.connector, s.projectId, tp.guid), opencde.viewpoints(s.connector, s.projectId, tp.guid)]);
            const vps = [];
            for (const vp of viewpoints) {
              const base = `${opencde.bcfBase(s.connector)}/projects/${encodeURIComponent(s.projectId)}/topics/${encodeURIComponent(tp.guid)}/viewpoints/${encodeURIComponent(vp.guid)}`;
              const [sel, col, vis] = await Promise.all([opencde.api(s.connector, base + '/selection'), opencde.api(s.connector, base + '/coloring'), opencde.api(s.connector, base + '/visibility')]);
              const full = Object.assign({}, vp, { components: { selection: (sel && sel.selection) || [], coloring: (col && col.coloring) || [], visibility: (vis && vis.visibility) || { default_visibility: true } } });
              let snapshot = null;
              if (vp.snapshot) { try { const got = await opencde.binary(s.connector, base + '/snapshot', 'image/*'); snapshot = { bytes: new Uint8Array(got.buffer), type: got.contentType }; } catch (err) { D.log('issues', 'snapshot', err); } }
              vps.push({ viewpoint: full, snapshot });
            }
            // The topic's own model files when the server has them, else this model's file for a topic that points at it.
            const own = await opencde.topicFiles(s.connector, s.projectId, tp.guid).catch(() => null);
            const header = Array.isArray(own) && own.length ? own : (elementIds(tp).length ? bcfXml.headerOf(ds) : []);
            items.push({ topic: tp, comments, viewpoints: vps, header });
          }
          const project = (s.projects || []).find((p) => p.project_id === s.projectId);
          const author = bcfXml.authorOf(await opencde.identity(s.connector), await D.require('data/comments').author());
          // The project's lists go into extensions.xml, except its users: only those the topics are assigned to go with the file.
          const blob = await bcfXml.write(items, { projectName: project ? project.name : '', projectId: s.projectId, author, extensions: s.ext ? Object.assign({}, s.ext, { users: null }) : undefined });
          services.files.download(blob, services.files.safeName(project ? project.name : 'arenden', 'bcfzip'));
          shell.log(t('issues.bcf.saved', { n: i18n.formatNumber(items.length) }), 'ok');
        } catch (err) { fail(err); }
        s.busy = ''; render();
      }

      // ---- the panel -------------------------------------------------------------------------------------------
      function render() {
        if (!alive) return;
        const parts = [h('h4', { text: t('issues.title') })];
        // Issues from what is marked, in a BCF file of one's own, with or without a server (IB-04).
        const fileRow = hooks.marked ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('issues.file'), icon: 'message-square', size: 'sm', loading: s.busy === 'file', title: t('issues.file.hint'), 'data-issue-file': '', onClick: () => fileTopics().catch(fail) })) : null;
        if (!s.connectors.length) {
          parts.push(h('p', { class: 'dm-help dm-small', text: t('issues.none.source') }));
          if (fileRow) parts.push(fileRow);
          if (s.error) parts.push(h('p', { class: 'dm-error dm-small', text: s.error }));
          replace(el, ...parts); return;
        }
        if (s.connectors.length > 1) {
          const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('issues.source'), inline: true }));
          sel.options = s.connectors.map((c) => ({ value: c.id, label: c.name }));
          sel.value = s.connector ? s.connector.id : '';
          sel.addEventListener('change', () => { s.connector = s.connectors.find((c) => c.id === sel.value) || null; s.projects = null; s.topics = null; s.selected = null; clearSnapshot(); render(); });
          parts.push(sel);
        }
        const signed = s.connector && opencde.signedIn(s.connector);
        if (!signed) {
          parts.push(h('p', { class: 'dm-help dm-small', text: t('issues.signin.hint', { name: s.connector ? s.connector.name : '' }) }),
            ui.button({ label: t('opencde.signin'), icon: 'chevron-right', size: 'sm', loading: s.busy === 'login', onClick: signIn }));
        } else {
          if (s.projects && s.projects.length > 1) {
            const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('opencde.project'), inline: true }));
            sel.options = s.projects.map((p) => ({ value: p.project_id, label: p.name }));
            sel.value = s.projectId;
            sel.addEventListener('change', () => { s.projectId = sel.value; s.topics = null; s.selected = null; clearSnapshot(); load(); });
            parts.push(sel);
          }
          parts.push(h('div', { class: 'dm-row-wrap' },
            ui.button({ label: s.topics ? t('issues.fetch.again') : t('issues.fetch'), icon: 'refresh-cw', size: 'sm', loading: s.busy === 'topics', title: t('issues.fetch.hint'), onClick: load }),
            s.topics && may('project', 'createTopic') ? ui.button({ label: t('issues.new'), icon: 'plus', size: 'sm', variant: 'primary', loading: s.busy === 'write', title: t('issues.new.hint'), 'data-issue-new': '', onClick: () => newTopic().catch(fail) }) : null,
            s.topics && s.topics.length ? ui.button({ label: t('issues.bcf.save'), icon: 'download', size: 'sm', loading: s.busy === 'bcf', title: t('issues.bcf.save.hint'), 'data-issue-bcf': '', onClick: saveBcf }) : null,
            s.topics && s.topics.length ? ui.button({ label: t('issues.table.save'), icon: 'table', size: 'sm', loading: s.busy === 'table', title: t('issues.table.save.hint'), 'data-issue-table': '', onClick: saveTable }) : null));
        }
        if (fileRow) parts.push(fileRow);
        if (s.error) parts.push(h('p', { class: 'dm-error dm-small', text: s.error }));
        if (s.drafts.length && s.connector && opencde.signedIn(s.connector)) {
          parts.push(h('div', { class: 'dm-row-wrap', 'data-issue-drafts': String(s.drafts.length) }, h('span', { class: 'dm-help dm-small', text: t('issues.drafts', { n: i18n.formatNumber(s.drafts.length) }) }),
            ui.button({ label: t('issues.drafts.send'), icon: 'upload', size: 'sm', loading: s.busy === 'drafts', title: t('issues.drafts.send.hint'), 'data-issue-drafts-send': '', onClick: () => sendDrafts().catch(fail) })));
        }
        if (s.topics) {
          const inModel = s.topics.filter((tp) => elementIds(tp).length);
          parts.push(h('p', { class: 'dm-help dm-small', text: t('issues.summary', { n: i18n.formatNumber(s.topics.length), model: i18n.formatNumber(inModel.length) }) }));
          if (s.missing) parts.push(h('p', { class: 'dm-help dm-small', text: t('issues.elsewhere', { n: i18n.formatNumber(s.missing) }) }));
          if (hooks.setColors && inModel.length) {
            const sw = /** @type {any} */ (h('dm-switch', { label: t('issues.colors'), title: t('issues.colors.hint'), 'data-issue-colors': '' }));
            sw.checked = s.colored;
            // The model view's Färg efter follows the switch first, so that the colours are let through (G8).
            sw.addEventListener('change', () => { s.colored = sw.checked; if (hooks.colored) hooks.colored(s.colored); applyColors(); render(); });
            parts.push(h('div', { class: 'dm-row-wrap' }, sw,
              ui.button({ label: t('issues.chart.save'), icon: 'image', size: 'sm', loading: s.busy === 'chart', title: t('issues.chart.save.hint'), 'data-issue-chart': '', onClick: saveChart })));
            if (s.colored && s.legend.length) {
              parts.push(h('ul', { class: 'dm-model-issues-legend dm-row-wrap' }, s.legend.map((l) => {
                const swatch = h('span', { class: 'dm-legend-swatch' }); swatch.style.background = l.color;
                return h('li', { class: 'dm-small' }, swatch, h('span', { text: `${l.status || t('issues.status.none')} (${i18n.formatNumber(l.n)})` }));
              })));
            }
          }
          parts.push(h('ul', { class: 'dm-list dm-model-issues-list' }, s.topics.slice(0, 200).map((tp) => {
            const ids = elementIds(tp);
            return h('li', null, h('button', { type: 'button', class: 'dm-list-item', 'data-issue': tp.guid, 'aria-current': s.selected === tp.guid ? 'true' : 'false', onclick: () => choose(tp) },
              h('dm-badge', Object.assign({ text: tp.topic_status || t('issues.status.none') }, badgeKind(tp.topic_status) ? { kind: badgeKind(tp.topic_status) } : {})),
              h('span', { class: 'dm-list-main' }, h('span', { text: `${tp.server_assigned_id ? tp.server_assigned_id + ' ' : ''}${tp.title || ''}` }),
                h('span', { class: 'dm-list-sub', text: [tp.topic_type, tp.assigned_to, ids.length ? t('issues.elements.n', { n: i18n.formatNumber(ids.length) }) : ''].filter(Boolean).join(' · ') }))));
          })));
          if (s.topics.length > 200) parts.push(h('p', { class: 'dm-help dm-small', text: t('issues.more', { n: i18n.formatNumber(s.topics.length - 200) }) }));
        }
        const chosen = current();
        if (chosen) parts.push(detail(chosen));
        replace(el, ...parts);
      }
      /** One comment: who and when, whom it answers, the text, and in BCF API 2.1 the way to answer it. */
      function commentItem(c, canAnswer) {
        const answered = c.reply_to_comment_guid ? s.comments.find((x) => x.guid === c.reply_to_comment_guid) : null;
        return h('li', { class: 'dm-small', 'data-issue-comment-item': c.guid || '' },
          h('span', { class: 'dm-help', text: `${c.author || ''} · ${c.date ? i18n.formatDateTime(c.date) : ''}: ` }),
          answered ? h('span', { class: 'dm-help', 'data-issue-reply-to': '', text: t('issues.comment.reply.to', { author: answered.author || '' }) + ' ' }) : null,
          h('span', { text: c.comment || '' }),
          canAnswer ? [' ', h('button', { type: 'button', class: 'dm-link', title: t('issues.comment.reply.hint'), 'data-issue-reply': c.guid || '', text: t('issues.comment.reply'), onclick: () => { s.replyTo = c.guid; render(); } })] : null);
      }
      function detail(chosen) {
        const canAnswer = opencde.bcfVersion(s.connector) === '2.1' && may('topic', 'createComment');
        const answering = s.replyTo ? s.comments.find((x) => x.guid === s.replyTo) : null;
        const nodes = [
          h('strong', { text: chosen.title || '' }),
          chosen.description ? h('p', { class: 'dm-small', text: chosen.description }) : null,
          h('p', { class: 'dm-help dm-small', text: [chosen.creation_author, chosen.creation_date ? i18n.formatDateTime(chosen.creation_date) : '', chosen.priority, chosen.stage, Array.isArray(chosen.labels) ? chosen.labels.join(', ') : '', chosen.assigned_to ? t('issues.assigned', { who: chosen.assigned_to }) : '', chosen.due_date ? t('issues.due', { date: String(chosen.due_date).slice(0, 10) }) : ''].filter(Boolean).join(' · ') }),
          s.snapshot ? h('img', { class: 'dm-model-issue-snapshot', src: s.snapshot, alt: t('issues.snapshot') }) : null,
          linesOf(s.viewpoints).length ? h('p', { class: 'dm-small', 'data-issue-lines': String(linesOf(s.viewpoints).length), text: t('issues.lines', { lengths: linesOf(s.viewpoints).map((l) => i18n.formatNumber(lengthOf(l), { maximumFractionDigits: 3 }) + ' m').join(' · ') }) }) : null,
          s.comments.length ? h('ul', { class: 'dm-stack-xs' }, s.comments.map((c) => commentItem(c, canAnswer))) : h('p', { class: 'dm-help dm-small', text: t('issues.comments.none') }),
        ];
        if (may('topic', 'createComment')) {
          const box = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '2', 'aria-label': t('issues.comment.write'), placeholder: t('issues.comment.write') }));
          box.value = s.comment;
          box.addEventListener('input', () => { s.comment = box.value; });
          nodes.push(h('div', { class: 'dm-stack-xs', 'data-issue-comment': '' }, answering ? h('p', { class: 'dm-help dm-small', 'data-issue-answering': '' }, t('issues.comment.reply.to', { author: answering.author || '' }), ' ', h('button', { type: 'button', class: 'dm-link', text: t('common.cancel'), onclick: () => { s.replyTo = ''; render(); } })) : null, box, h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('issues.comment.send'), icon: 'message-square', size: 'sm', loading: s.busy === 'write', onClick: sendComment }))));
        }
        const statuses = (s.ext && s.ext.topic_status) || [];
        if (may('topic', 'update') && statuses.length) {
          const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('issues.field.topic_status'), inline: true, 'data-issue-status': '' }));
          sel.options = statuses.map((v) => ({ value: v, label: v }));
          sel.value = chosen.topic_status || statuses[0];
          sel.addEventListener('change', () => setStatus(sel.value));
          nodes.push(h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help dm-small', text: t('issues.status.change') }), sel));
        }
        if (may('topic', 'createViewpoint') && hooks.view) nodes.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('issues.viewpoint.add'), icon: 'scan-line', size: 'sm', loading: s.busy === 'write', title: t('issues.viewpoint.add.hint'), 'data-issue-viewpoint': '', onClick: addViewpoint })));
        return h('div', { class: 'dm-card dm-stack-xs', 'data-issue-detail': '' }, nodes);
      }
      function destroy() { alive = false; clearSnapshot(); if (hooks.setColors) hooks.setColors([]); if (hooks.showLines) hooks.showLines([]); }

      return { el, start, load, choose, newTopic, fileTopics, sendDrafts, sendComment, setStatus, saveBcf, saveTable, saveChart, currentColors, setColored, destroy, state: s };
    }

    return { create, badgeKind };
  });
})();
