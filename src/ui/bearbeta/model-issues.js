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
  D.define('ui/bearbeta/model-issues', ['ui/base', 'data/datasets', 'api/families/opencde', 'api/connectors', 'data/bcf-xml', 'data/issues', 'viz/charts', 'api/runner', 'ui/bearbeta/issue-form', 'platform/tier', 'api/issue-drafts', 'data/exif', 'data/guid-moves', 'data/bcf-words'], (base, datasets, opencde, connectors, bcfXml, issuesLogic, charts, runner, issueForm, tier, issueDrafts, exif, guidMoves, bcfWords) => {
    const { h, t, i18n, replace } = base;
    /** Badge colours follow what a status means (data/issues.badgeKind, where the start's cards find it too). */
    const badgeKind = issuesLogic.badgeKind;
    /** Fields the server owns; a PUT sends everything else back. */
    const SERVER_FIELDS = ['guid', 'server_assigned_id', 'creation_author', 'creation_date', 'modified_author', 'modified_date', 'authorization'];
    /** The review before anything leaves (ui/share/review), in the group 'share' (src/boot.js), loaded on the person's press. */
    const reviewer = () => D.ensure(['share'], () => D.require('ui/share/review'));
    /** The picture types a BCF snapshot may have. */
    const PHOTO_TYPES = 'image/jpeg,image/png';
    /** At most this many marked elements go into a BCF file of one's own, and the first this many issues per element get a picture. */
    const FILE_MAX = 500;
    const FILE_PICTURES = 50;

    /**
     * @param {any} ctx shell context
     * @param {any} ds the model dataset
     * @param {{select: (ids: number[], fit: boolean) => void, view?: () => any, png?: () => string, ready?: () => Promise<boolean>, marked?: () => number[], setColors?: (groups: Array<{color: string, ids: number[]}>) => void, colored?: (on: boolean) => void, bounds?: (ids: number[]) => ({min: number[], max: number[]}|null), pictures?: (shots: any[]) => Promise<string[]>, connectorId?: string, projectId?: string}} hooks
     *   bounds: elements' box in the model's own metres; pictures: pictures of the model from viewpoints (viz/model-draw pictures)
     */
    function create(ctx, ds, hooks) {
      const { ui, shell, services } = ctx;
      const cde = (ds.source && ds.source.cde) || {};
      const s = { connector: null, connectors: [], projects: null, projectId: hooks.projectId || cde.projectId || '', ext: null, rights: null, topics: null, parts: new Map(), elements: new Map(), selected: null, comments: [], viewpoints: [], view: '', lines: [], snapshot: '', busy: '', error: '', missing: 0, comment: '', replyTo: '', drafts: [] };
      const el = h('div', { class: 'dm-stack-sm dm-model-issues', 'data-model-issues': '' });
      /** Colours by status in the 3D view, and the legend they get. */
      s.colored = false; s.legend = []; s.groups = [];
      let alive = true;
      /**
       * What is read and sent belongs to the source and the project it was begun in (P-2239): one begun before another was chosen
       * writes neither its answer, its fault nor its busy mark here. `place` counts the choices of source and project, `reading`,
       * `drafting` and `choosing` the readings of the issues, the drafts and one issue, of which only the last one begun counts.
       */
      let place = 0; let reading = 0; let drafting = 0; let choosing = 0;
      /** The source and project now, for work that waits: `is()` says whether they still are the chosen ones. */
      const here = () => { const now = place; return Object.assign({}, s, { is: () => alive && place === now }); };
      /** The work under way, the last one shown as busy. @type {Array<{kind: string}>} */ let jobs = [];
      const showJobs = () => { s.busy = jobs.length ? jobs[jobs.length - 1].kind : ''; };
      /** Marks the panel as busy; what it gives back takes that mark away, and no other. @param {string} kind */
      const working = (kind) => { const job = { kind }; jobs.push(job); showJobs(); return () => { jobs = jobs.filter((x) => x !== job); showJobs(); }; };
      /** Another source or project: what was read of the one before goes, and what is still being read of it is not waited for. */
      function leave() {
        place++; reading++; drafting++; choosing++;
        jobs = jobs.filter((x) => x.kind === 'file'); showJobs();
        if (s.selected) typed.set(s.selected, s.comment);
        Object.assign(s, { ext: null, rights: null, topics: null, parts: new Map(), elements: new Map(), selected: null, comments: [], viewpoints: [], comment: '', replyTo: '', missing: 0, drafts: [], error: '' });
        clearSnapshot(); applyColors(); if (hooks.showLines) hooks.showLines([]);
      }
      /** A fault; of work begun in another source or project (`at`) it is told as a message, not under the one chosen now. @param {any} err @param {{is: () => boolean}} [at] */
      const fail = (err, at) => { const text = String((err && err.message) || err); shell.log(text, 'error'); if (at && !at.is()) ui.toast.show(text, { kind: 'error' }); else s.error = text; };
      const may = (kind, action) => !!(s.rights && s.rights[kind] && s.rights[kind].includes(action));

      async function start() {
        // The servers whose own tier holds the BCF API (platform/tier); one that announces Dokument offers no issues.
        s.connectors = (await connectors.list()).filter((c) => opencde.isOpenCde(c) && tier.shows('cde.bcf', { server: c.id }));
        const files = await bcfFiles().catch((err) => { D.log('model-issues', err); return []; });
        // A model of no server shows the issues of the BCF file at hand first (G457).
        s.connector = s.connectors.find((c) => c.id === (hooks.connectorId || cde.connectorId)) || files[0] || s.connectors[0] || null;
        s.connectors = s.connectors.concat(files);
        const at = here(); await refreshDrafts();
        if (!at.is()) return;
        render();
        if (isFile() || (s.connector && opencde.signedIn(s.connector) && s.projectId)) await load();
      }
      /** The workspace's BCF files (io/importers/bcf), as sources beside the servers: the one that holds the file itself, not its tables of comments and components. */
      async function bcfFiles() {
        const out = []; const files = D.require('data/dataset-files');
        for (const d of await datasets.list()) {
          if (d.trashed || !d.source || d.source.format !== 'bcf') continue;
          const [own] = await files.list(d.id, 'original'); if (own) out.push({ id: 'bcf:' + d.id, name: d.name, file: { id: d.id, name: own.name } });
        }
        return out;
      }
      const isFile = () => !!(s.connector && s.connector.file);
      const signedIn = () => !!s.connector && !isFile() && opencde.signedIn(s.connector);
      /** What the chosen BCF file says, by its source. @type {{of: string, got: any}|null} */ let opened = null;
      async function openFile() {
        const c = s.connector; if (opened && opened.of === c.id) return opened.got;
        const own = await D.require('data/dataset-files').read(c.file.id, c.file.name); if (!own) throw new Error(t('issues.file.gone', { name: c.name }));
        opened = { of: c.id, got: await bcfXml.read(own.bytes) }; return opened.got;
      }
      async function signIn() {
        if (!s.connector) return;
        const at = here(); const done = working('login'); s.error = ''; render();
        try {
          if (!opencde.redirectUri()) throw new Error(t('issues.err.file'));
          await opencde.login(at.connector);
          if (at.is()) await load();
        } catch (err) { fail(err, at); }
        done(); render();
      }
      /** The project's topics and the elements their viewpoints point at, matched against this model by guid. */
      async function load() {
        if (!isFile() && !signedIn()) return;
        const turn = ++reading; const connector = s.connector; const newest = () => alive && turn === reading;
        // An older reading of the same project is not waited for either.
        jobs = jobs.filter((x) => x.kind !== 'topics');
        const done = working('topics'); s.error = ''; render();
        try {
          const got = isFile() ? await openFile() : null;
          if (!newest()) return;
          if (got) { s.projects = null; s.ext = null; s.rights = null; } else {
            if (!s.projects) { const projects = await opencde.projects(connector); if (!newest()) return; s.projects = projects; }
            if (!s.projectId || !s.projects.some((p) => p.project_id === s.projectId)) s.projectId = s.projects[0] ? s.projects[0].project_id : '';
            if (!s.projectId) { s.topics = []; return; }
            const ext = await opencde.extensions(connector, s.projectId);
            if (!newest()) return;
            s.ext = ext; s.rights = { project: ext.project_actions || [], topic: ext.topic_actions || [], comment: ext.comment_actions || [] };
            await refreshDrafts().catch((err) => D.log('model-issues', err));
            if (!newest()) return;
          }
          const topics = got ? got.topics.slice() : await opencde.allTopics(connector, s.projectId);
          if (!newest()) return;
          const table = got ? opencde.tables.components(got.components) : await opencde.fetchComponents(connector, s.projectId, topics);
          const at = Object.fromEntries(table.columns.map((c, i) => [c, i]));
          const parts = new Map();
          const guids = new Set();
          for (const r of table.rows) {
            const guid = r[at.ifc_guid];
            if (!guid) continue;
            guids.add(String(guid));
            const list = parts.get(r[at.topic_guid]) || [];
            list.push({ guid: String(guid), role: r[at.role], color: r[at.color], viewpoint: r[at.viewpoint_guid] });
            parts.set(r[at.topic_guid], list);
          }
          const elements = await elementsByGuid(Array.from(guids));
          // An element given another GlobalId in the app is found by the one it has now.
          const lost = Array.from(guids).filter((g) => !elements.has(g)); const moves = lost.length ? await guidMoves.of(ds.id) : {}; const moved = lost.filter((g) => moves[g]);
          if (moved.length) {
            for (const list of parts.values()) for (const c of list) if (!elements.has(c.guid) && moves[c.guid]) c.guid = moves[c.guid];
            for (const [guid, id] of await elementsByGuid(moved.map((g) => moves[g]))) elements.set(guid, id);
          }
          if (!newest()) return;
          // Topics that point at this model first, the rest after; within each group the newest first.
          const touches = (tp) => (parts.get(tp.guid) || []).filter((c) => elements.has(c.guid)).length;
          topics.sort((a, b) => (touches(b) > 0) - (touches(a) > 0) || String(b.modified_date || b.creation_date || '').localeCompare(String(a.modified_date || a.creation_date || '')));
          s.parts = parts; s.elements = elements; s.topics = topics;
          s.missing = topics.filter((tp) => (parts.get(tp.guid) || []).length && !touches(tp)).length;
          applyColors();
          shell.log(t('issues.fetched', { n: i18n.formatNumber(topics.length), model: i18n.formatNumber(topics.filter((tp) => touches(tp) > 0).length) }), 'ok');
        } catch (err) { if (newest()) { s.topics = null; fail(err); } } finally { done(); if (newest()) render(); }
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
      const elementIds = (tp, of = s) => (of.parts.get(tp.guid) || []).map((c) => of.elements.get(c.guid)).filter((id) => id !== undefined);
      const current = () => (s.selected && s.topics ? s.topics.find((tp) => tp.guid === s.selected) : null);

      /** The comments half written, per issue. @type {Map<string, string>} */ const typed = new Map();
      /** What a viewpoint hides, shown in the 3D view (P-2550); a server says it at an address of its own. @param {any} vp @param {any} at @param {() => boolean} still */
      async function showSeen(vp, at, still) {
        if (!hooks.visibility) return;
        let vis = vp && vp.components ? vp.components.visibility : null;
        if (vp && !vis && !isFile()) {
          try { const got = await opencde.api(at.connector, `${opencde.bcfBase(at.connector)}/projects/${encodeURIComponent(at.projectId)}/topics/${encodeURIComponent(s.selected || '')}/viewpoints/${encodeURIComponent(vp.guid)}/visibility`); vis = got && got.visibility; } catch (err) { D.log('issues', 'visibility', err); }
        }
        if (still()) hooks.visibility(vis || null);
      }
      async function choose(tp) {
        // A comment half written stays with the issue it was written for.
        if (s.selected !== tp.guid) { if (s.selected) typed.set(s.selected, s.comment); s.comment = typed.get(tp.guid) || ''; }
        s.selected = tp.guid; s.comments = []; s.viewpoints = []; s.view = ''; s.lines = []; s.replyTo = ''; clearSnapshot();
        const at = here(); const turn = ++choosing; const still = () => at.is() && turn === choosing;
        if (hooks.showLines) hooks.showLines([]);
        hooks.select(elementIds(tp), true);
        render();
        try {
          const got = isFile() ? await openFile() : null; const mine = (/** @type {any[]} */ list) => list.filter((x) => x.topic_guid === tp.guid);
          const [comments, viewpoints] = got ? [mine(got.comments), mine(got.viewpoints)] : await Promise.all([opencde.comments(at.connector, at.projectId, tp.guid), opencde.viewpoints(at.connector, at.projectId, tp.guid)]);
          if (!still()) return;
          s.comments = comments; s.viewpoints = viewpoints;
          // The view goes where the viewpoint's camera stood; without a camera it stays on the elements.
          const withCamera = viewpoints.find((v) => v.perspective_camera || v.orthogonal_camera);
          if (withCamera && hooks.camera) hooks.camera(withCamera);
          void showSeen(withCamera, at, still);
          // The measurements saved with a view (BCF lines) are drawn again, also from a viewpoint without a camera.
          s.lines = linesOf(viewpoints);
          if (hooks.showLines) hooks.showLines(s.lines);
          const withPicture = viewpoints.find((v) => v.snapshot);
          s.view = String(((withPicture || withCamera || viewpoints[0]) || {}).guid || '');
          if (withPicture) {
            const kept = got ? got.snapshots.find((x) => x.topic_guid === tp.guid && x.viewpoint_guid === withPicture.guid) : null;
            const shot = got ? (kept ? { buffer: kept.bytes, contentType: kept.type } : null) : await opencde.binary(at.connector, `${opencde.bcfBase(at.connector)}/projects/${encodeURIComponent(at.projectId)}/topics/${encodeURIComponent(tp.guid)}/viewpoints/${encodeURIComponent(withPicture.guid)}/snapshot`, 'image/*');
            if (!still()) return;
            if (shot) s.snapshot = URL.createObjectURL(new Blob([shot.buffer], { type: shot.contentType || 'image/png' }));
          }
        } catch (err) { if (!still()) return; fail(err); }
        render();
      }
      /**
       * Another of the issue's views (G711): its camera, its measurements, what it marks and its picture. @param {any} vp
       */
      async function showView(vp) {
        const tp = current(); if (!tp || !vp) return;
        const at = here(); const turn = ++choosing; const still = () => at.is() && turn === choosing;
        s.view = String(vp.guid || ''); clearSnapshot(); render();
        try {
          s.lines = linesOf([vp]);
          if (hooks.showLines) hooks.showLines(s.lines);
          if (hooks.camera && (vp.perspective_camera || vp.orthogonal_camera)) hooks.camera(vp);
          void showSeen(vp, at, still);
          if (vp.snapshot) {
            const kept = isFile() ? (await openFile()).snapshots.find((x) => x.topic_guid === tp.guid && x.viewpoint_guid === vp.guid) : null;
            const shot = isFile() ? (kept ? { buffer: kept.bytes, contentType: kept.type } : null) : await opencde.binary(at.connector, `${opencde.bcfBase(at.connector)}/projects/${encodeURIComponent(at.projectId)}/topics/${encodeURIComponent(tp.guid)}/viewpoints/${encodeURIComponent(vp.guid)}/snapshot`, 'image/*');
            if (!still()) return;
            if (shot) s.snapshot = URL.createObjectURL(new Blob([shot.buffer], { type: shot.contentType || 'image/png' }));
          }
        } catch (err) { if (!still()) return; fail(err); }
        render();
      }
      /** A press for each of the issue's views, when it has several. */
      function viewsPart() {
        if (s.viewpoints.length < 2) return null;
        return h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': t('issues.views', { n: s.viewpoints.length }), 'data-issue-views': String(s.viewpoints.length) },
          h('span', { class: 'dm-help dm-small', text: t('issues.views', { n: s.viewpoints.length }) }),
          s.viewpoints.slice(0, 30).map((/** @type {any} */ v, /** @type {number} */ i) => ui.button({ label: t('issues.view.n', { n: i + 1 }), size: 'sm', pressed: s.view === String(v.guid || '') ? 'true' : 'false', title: t(v.snapshot ? 'issues.view.tip' : 'issues.view.tip.plain', { n: i + 1 }), 'data-issue-view': String(v.guid || ''), onClick: () => showView(v) })));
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
        const at = here(); const ready = working('table'); s.error = ''; render();
        try {
          const table = issuesLogic.tableOf(at.topics, at.parts, await elementInfo());
          const project = (at.projects || []).find((p) => p.project_id === at.projectId);
          const host = opencde.hostOf(at.connector.baseUrl);
          const meta = await runner.toDataset(table, {
            name: t('issues.table.name', { model: ds.name }),
            description: t('issues.table.description', { project: project ? project.name : at.projectId, host, model: ds.name }),
            source: { kind: 'file', fileName: '', cde: { connectorId: at.connector.id, connectorName: at.connector.name, host, projectId: at.projectId, projectName: project ? project.name : '', kind: 'issues', modelId: ds.id, modelName: ds.name, fetchedAt: new Date().toISOString() } },
          });
          const done = t('issues.table.saved', { name: meta.name, n: i18n.formatNumber(table.rows.length) });
          shell.log(done, 'ok'); ui.toast.show(done, { kind: 'ok', action: { label: t('align.open'), onClick: () => { D.require('data/open-in').open(ctx, meta.id); } } });
          return meta;
        } catch (err) { fail(err, at); return null; } finally { ready(); render(); }
      }
      /** The coloured view as a model chart, for dashboards and documents. */
      async function saveChart() {
        if (!s.topics || s.busy) return null;
        const at = here(); const ready = working('chart'); s.error = ''; render();
        try {
          const out = s.colored ? computeColors() : issuesLogic.colorGroups(s.topics, s.parts, s.elements);
          const chart = charts.create('model', ds, t('issues.chart.name', { model: ds.name }));
          chart.model = { datasetId: ds.id, visible: null, filter: { typ: '', vaning: '', lager: '', search: '' }, view: hooks.view ? hooks.view() : null, colors: out.groups, legend: out.legend };
          const saved = await charts.save(chart);
          const done = t('issues.chart.saved', { name: saved.name });
          shell.log(done, 'ok'); ui.toast.show(done, { kind: 'ok' });
          return saved;
        } catch (err) { fail(err, at); return null; } finally { ready(); render(); }
      }

      // ---- writing ---------------------------------------------------------------------------------------------
      /** The current 3D view as a BCF viewpoint: camera, snapshot and the marked elements as the selection. */
      async function viewpointFromView(ids, withPicture = true) {
        // Asked for while the model is still being drawn: the camera and the picture are there when the view is.
        if (hooks.ready) await hooks.ready();
        const view = hooks.view ? hooks.view() : null; const seen = hooks.seen ? hooks.seen() : null;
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
        // What the view hides goes with it, so that the receiver sees the same (P-2550).
        const hides = await seen; if (hides && hides.exceptions.length) vp.components.visibility = hides;
        // The measurements taken with Mät go with the view as BCF lines, in the model's own coordinates (PLAN 25 T1).
        const measured = hooks.lines ? hooks.lines() || [] : [];
        const xyz = (v) => ({ x: Math.round(v[0] * 1000) / 1000, y: Math.round(v[1] * 1000) / 1000, z: Math.round(v[2] * 1000) / 1000 });
        if (measured.length) vp.lines = measured.map((l) => ({ start_point: xyz(l.start), end_point: xyz(l.end) }));
        if (!view && !picture && !guids.length && !measured.length) return null;
        return vp;
      }
      // ---- drafts and photos (PLAN 25 T3) ------------------------------------------------------------------------
      const mine = (d, of = s) => !!(of.connector && d && d.connectorId === of.connector.id && d.projectId === of.projectId);
      async function refreshDrafts() { const turn = ++drafting; const all = await issueDrafts.list(); if (turn === drafting) s.drafts = all.filter((d) => mine(d)); }
      const sendDraft = (draft, at) => issueDrafts.send({ opencde, connector: at.connector, ext: at.ext, log: (text, kind) => shell.log(text, kind) }, draft);
      /** Sends the drafts of this server and project, oldest first, until the server cannot be reached; one it refuses does not hold the rest. */
      async function sendDrafts() {
        const at = here(); const done = working('drafts'); s.error = ''; render();
        let sent = 0;
        try {
          for (const d of (await issueDrafts.list()).filter((x) => mine(x, at))) {
            try { await sendDraft(Object.assign({ kept: true }, d), at); sent++; } catch (err) { if (!issueDrafts.isOffline(err)) { fail(err, at); continue; } ui.toast.show(t('issues.drafts.offline'), { kind: 'warn' }); break; }
          }
        } finally { await refreshDrafts(); done(); }
        if (sent) {
          const text = t('issues.drafts.sent', { n: i18n.formatNumber(sent) });
          shell.log(text, 'ok');
          ui.toast.show(text, { kind: 'ok' });
        }
        if (sent && at.is()) await load(); else render();
      }
      /** Takes the waiting drafts of this server and project away, when the person has said so; what has reached the server stays there. */
      async function dropDrafts() {
        const waiting = s.drafts; const titles = waiting.map((d) => String((d.body && d.body.title) || ''));
        if (!(await ui.dialog.confirm(t('issues.drafts.drop.sure', { titles: i18n.listOf(titles) }), { title: t('issues.drafts.drop'), okLabel: t('issues.drafts.drop'), danger: true }))) return;
        for (const d of waiting) await issueDrafts.drop(d.id);
        await refreshDrafts(); render();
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
        const guids = await guidsOf(ids || []);
        return { snapshot: { snapshot_type: fitted.type === 'image/jpeg' ? 'jpg' : 'png', snapshot_data: D.require('platform/text').base64Of(fitted.bytes) }, components: { selection: guids.map((g) => ({ ifc_guid: g, originating_system: 'Dataspatium' })), visibility: { default_visibility: true } } };
      }
      /** The GlobalId of the model's IfcProject, which the receiver's lists are kept with. */
      const projectGuid = () => String((ds.model && ds.model.projectGuid) || '');
      /** A new issue from what is marked: the dialog takes the words, the view gives the viewpoint. */
      async function newTopic() {
        const marked = hooks.marked ? hooks.marked() : [];
        const at = here(); const ext = at.ext || {};
        // Type and status always have a value; the other fields of review practice are the person's choice, the responsible party
        // starting on the model's own when it names one.
        // The party's form is the group 'model-new' (src/boot.js), which Bearbeta loads with it.
        const party = await D.ensure(['model-new'], () => D.require('ui/bearbeta/party'));
        const form = issueForm.create({ ext, marked: marked.length, initial: { responsible: party.labels((await datasets.get(ds.id)) || ds) } });
        // A photo from the site, from the phone's camera or a file, goes with the issue as a viewpoint of its own (PLAN 25 T3).
        let photo = null;
        const photoName = h('span', { class: 'dm-help dm-small', 'data-issue-photo-name': '', text: t('issues.photo.none') });
        const photoInput = /** @type {any} */ (h('input', { type: 'file', accept: PHOTO_TYPES, capture: 'environment', hidden: '', 'data-issue-photo-input': '' }));
        photoInput.addEventListener('change', () => { photo = (photoInput.files && photoInput.files[0]) || null; photoName.textContent = photo ? photo.name : t('issues.photo.none'); });
        const photoRow = h('div', { class: 'dm-row-wrap', 'data-issue-photo': '' }, photoInput, ui.button({ label: t('issues.photo'), icon: 'image', size: 'sm', title: t('issues.photo.hint'), onClick: () => photoInput.click() }), photoName);
        const body = h('div', { class: 'dm-stack', 'data-issue-form': '' }, h('p', { class: 'dm-help', text: marked.length ? t('issues.new.marked', { n: marked.length }) : t('issues.new.unmarked') }), ...form.nodes, photoRow);
        let typed = /** @type {any} */ (null); let out = /** @type {any} */ (null);
        // Cancelled in the review, the issue is there again as it was written; it is given up in its own dialog (P-2428).
        while (!out) {
          const ok = await ui.dialog.open({
            title: t('issues.new'), size: 'md', help: 'cad-bim#ärenden-från-ett-cde', body,
            actions: [{ label: t('common.cancel'), value: false }, { label: t('issues.new.create'), variant: 'primary', value: true, primary: true, check: form.check }],
          });
          if (ok !== true) return;
          typed = form.values();
          if (!typed.title) { ui.toast.show(t('issues.err.title'), { kind: 'warn' }); continue; }
          // What leaves goes through the review: the typed texts and the snapshot of the view.
          out = await (await reviewer()).issue(ctx, { texts: { title: typed.title, description: typed.description }, snapshot: !!hooks.png, photo: !!photo, server: at.connector.name, project: projectName(at) });
        }
        const done = working('write'); s.error = ''; render();
        try {
          const body = Object.assign({ title: out.texts.title }, typed.fields);
          if (out.texts.description) body.description = out.texts.description;
          const photoVp = photo && out.photo ? await photoViewpoint(photo, marked) : null;
          if (photo && out.photo && !photoVp) ui.toast.show(t('issues.photo.type'), { kind: 'warn' });
          const draft = issueDrafts.make({ connectorId: at.connector.id, projectId: at.projectId, body, viewpoints: [await viewpointFromView(marked, out.snapshot), photoVp].filter(Boolean), model: { cde: ds.source && ds.source.cde, header: bcfXml.headerOf(ds)[0] } });
          let topic;
          try { topic = await sendDraft(draft, at); } catch (err) {
            await refreshDrafts();
            if (!issueDrafts.waits(draft)) throw err;
            // The issue waits in this browser, with what of it did get through, until it is sent again.
            const offline = issueDrafts.isOffline(err); if (!offline) fail(err, at);
            const text = t(offline ? 'issues.draft.kept' : 'issues.draft.part', { title: body.title });
            shell.log(text, 'warn');
            ui.toast.show(text, { kind: 'warn' });
            return;
          }
          shell.log(t('issues.created', { id: topic.server_assigned_id || topic.guid, title: topic.title }), 'ok');
          ui.toast.show(t('issues.created', { id: topic.server_assigned_id || topic.guid, title: topic.title }), { kind: 'ok' });
          done();
          if (at.is()) await load();
          const made = at.is() && (s.topics || []).find((tp) => tp.guid === topic.guid);
          if (made) await choose(made);
        } catch (err) { fail(err, at); } finally { done(); render(); }
      }
      /**
       * Issues from what is marked, in a BCF file of one's own (IB-04), with no server: one issue for the marked elements with the
       * view as its viewpoint and picture, or one issue per element with a camera on the element, the element as the selection and a
       * picture of it (the first FILE_PICTURES). The file is offered as a download, the person's own; nothing leaves the app.
       * @param {{title?: string, description?: string, each?: boolean, fields?: any}} [given] the dialog's answers (a test, a command)
       * @param {{form: any, each: any}} [written] the dialog as it was filled in, when the review was cancelled (P-2428)
       * @returns {Promise<Blob|null>}
       */
      async function fileTopics(given, written) {
        const marked = hooks.marked ? hooks.marked() : [];
        if (!marked.length) { ui.toast.show(t('issues.file.none'), { kind: 'warn' }); return null; }
        if (marked.length > FILE_MAX) { ui.toast.show(t('issues.file.many', { n: i18n.formatNumber(FILE_MAX) }), { kind: 'warn' }); return null; }
        let answers = given || null; let shown = written || null;
        if (!answers) {
          const party = await D.ensure(['model-new'], () => D.require('ui/bearbeta/party'));
          const form = shown ? shown.form : issueForm.create({ ext: null, project: projectGuid(), marked: marked.length, titleHelp: t('issues.file.title.help'), initial: { responsible: party.labels((await datasets.get(ds.id)) || ds) } });
          const each = shown ? shown.each : /** @type {any} */ (h('dm-switch', { label: t('issues.file.each'), title: t('issues.file.each.hint'), 'data-issue-file-each': '' }));
          if (!shown) each.checked = false;
          shown = { form, each };
          const ok = await ui.dialog.open({
            title: t('issues.file'), size: 'md', help: 'cad-bim#ärenden-ur-ett-urval',
            body: h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help', text: t('issues.file.marked', { n: i18n.formatNumber(marked.length) }) }), ...form.nodes, marked.length > 1 ? each : null),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('issues.file.save'), variant: 'primary', value: true, primary: true, check: form.check }],
          });
          if (ok !== true) return null;
          answers = Object.assign(form.values(), { each: marked.length > 1 && each.checked });
        }
        const one = !answers.each || marked.length === 1;
        if (one && !String(answers.title || '').trim()) { ui.toast.show(t('issues.err.title'), { kind: 'warn' }); return null; }
        const done = working('file'); s.error = ''; render();
        try {
          const meta = await datasets.get(ds.id);
          const header = bcfXml.headerOf(meta);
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
            if (hooks.ready) await hooks.ready();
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
          const project = meta ? meta.name : ds.name;
          const saved = await (await reviewer()).saveBcf(ctx, { project, file: `${t('issues.title')} ${project || ''}`.trim(), items, build: (author, given) => bcfXml.write(given, { projectName: project, author }) });
          if (!saved && !given && shown) { done(); return fileTopics(undefined, shown); }
          if (!saved) return null;
          const text = t('issues.bcf.saved', { n: i18n.formatNumber(items.length) });
          shell.log(text, 'ok');
          ui.toast.show(text, { kind: 'ok' });
          return saved.blob;
        } catch (err) { fail(err); return null; } finally { done(); render(); }
      }
      /** The chosen project's name, for the review. */
      function projectName(of = s) { const p = (of.projects || []).find((x) => x.project_id === of.projectId); return p ? p.name : of.projectId; }
      async function sendComment() {
        const tp = current(); const words = s.comment.trim(); const reply = s.replyTo; const at = here();
        if (!tp || !words) return;
        const out = await (await reviewer()).issue(ctx, { texts: { comment: words }, server: at.connector.name, project: projectName(at) });
        if (!out) return;
        const text = out.texts.comment;
        const done = working('write'); render();
        try {
          await opencde.createComment(at.connector, at.projectId, tp.guid, Object.assign({ comment: text }, reply ? { reply_to_comment_guid: reply } : {}));
          // Another issue may be open by now: what is written there, and its comments, are its own.
          if (at.is() && s.selected === tp.guid) { if (s.comment.trim() === words) s.comment = ''; s.replyTo = ''; } else if ((typed.get(tp.guid) || '').trim() === words) typed.delete(tp.guid);
          const now = await opencde.comments(at.connector, at.projectId, tp.guid); if (at.is() && s.selected === tp.guid) s.comments = now;
          shell.log(t('issues.commented', { id: tp.server_assigned_id || tp.title }), 'ok');
        } catch (err) { fail(err, at); }
        done(); render();
      }
      async function setStatus(value) {
        const tp = current(); const at = here();
        if (!tp || !value || value === tp.topic_status) return;
        // A new status carries only a word of the project's own list: the review has nothing to ask, and says so by asking nothing.
        if (!(await (await reviewer()).issue(ctx, { texts: {}, server: at.connector.name, project: projectName(at) }))) return;
        const done = working('write'); render();
        try {
          const body = Object.assign({}, tp, { topic_status: value });
          for (const k of SERVER_FIELDS) delete body[k];
          const changed = await opencde.updateTopic(at.connector, at.projectId, tp.guid, body);
          if (at.is() && s.topics) s.topics = s.topics.map((x) => (x.guid === tp.guid ? Object.assign({}, x, changed) : x));
          shell.log(t('issues.status.changed', { id: changed.server_assigned_id || changed.title, status: said('topic_status', changed.topic_status) }), 'ok');
        } catch (err) { fail(err, at); }
        done(); render();
      }
      async function addViewpoint() {
        const tp = current(); const at = here();
        if (!tp) return;
        const out = await (await reviewer()).issue(ctx, { texts: {}, snapshot: !!hooks.png, server: at.connector.name, project: projectName(at) });
        if (!out) return;
        const done = working('write'); render();
        try {
          const vp = await viewpointFromView(hooks.marked ? hooks.marked() : [], out.snapshot);
          if (!vp) throw new Error(t('issues.err.noview'));
          const had = new Set(s.viewpoints.map((/** @type {any} */ v) => v.guid));
          const made = await opencde.createViewpoint(at.connector, at.projectId, tp.guid, vp);
          shell.log(t('issues.viewpoint.added', { id: tp.server_assigned_id || tp.title }), 'ok');
          done();
          if (at.is()) await load();
          const again = at.is() && (s.topics || []).find((x) => x.guid === tp.guid);
          if (again) {
            await choose(again);
            // The view just added is the one shown, so that the person sees that it came.
            const fresh = s.viewpoints.find((/** @type {any} */ v) => (made && made.guid ? v.guid === made.guid : !had.has(v.guid)));
            if (fresh && s.viewpoints.length > 1 && s.selected === tp.guid) await showView(fresh);
          }
        } catch (err) { fail(err, at); } finally { done(); render(); }
      }
      /** Everything the project holds, as a BCF file: for colleagues whose tools read files but no API. */
      async function saveBcf() {
        if (!s.topics) return;
        const at = here(); const done = working('bcf'); s.error = ''; render();
        try {
          const items = [];
          for (const tp of at.topics) {
            const [comments, viewpoints] = await Promise.all([opencde.comments(at.connector, at.projectId, tp.guid), opencde.viewpoints(at.connector, at.projectId, tp.guid)]);
            const vps = [];
            for (const vp of viewpoints) {
              const base = `${opencde.bcfBase(at.connector)}/projects/${encodeURIComponent(at.projectId)}/topics/${encodeURIComponent(tp.guid)}/viewpoints/${encodeURIComponent(vp.guid)}`;
              const [sel, col, vis] = await Promise.all([opencde.api(at.connector, base + '/selection'), opencde.api(at.connector, base + '/coloring'), opencde.api(at.connector, base + '/visibility')]);
              const full = Object.assign({}, vp, { components: { selection: (sel && sel.selection) || [], coloring: (col && col.coloring) || [], visibility: (vis && vis.visibility) || { default_visibility: true } } });
              let snapshot = null;
              if (vp.snapshot) { try { const got = await opencde.binary(at.connector, base + '/snapshot', 'image/*'); snapshot = { bytes: new Uint8Array(got.buffer), type: got.contentType }; } catch (err) { D.log('issues', 'snapshot', err); } }
              vps.push({ viewpoint: full, snapshot });
            }
            // The topic's own model files when the server has them, else this model's file for a topic that points at it.
            const own = await opencde.topicFiles(at.connector, at.projectId, tp.guid).catch(() => null);
            const header = Array.isArray(own) && own.length ? own : (elementIds(tp, at).length ? bcfXml.headerOf(ds) : []);
            items.push({ topic: tp, comments, viewpoints: vps, header });
          }
          const project = (at.projects || []).find((p) => p.project_id === at.projectId);
          // The project's lists go into extensions.xml, except its users: only those the topics are assigned to go with the file.
          const saved = await (await reviewer()).saveBcf(ctx, { project: project ? project.name : '', file: project ? project.name : 'arenden', who: await opencde.identity(at.connector), items, pictures: true,
            build: (author, given) => bcfXml.write(given, { projectName: project ? project.name : '', projectId: at.projectId, author, extensions: at.ext ? Object.assign({}, at.ext, { users: null }) : undefined }) });
          if (!saved) return;
          shell.log(t('issues.bcf.saved', { n: i18n.formatNumber(items.length) }), 'ok');
          // What the receiver's lists (the form's Mottagarens listor) do not have is said, never changed.
          const receiver = await issueForm.receiverFor(projectGuid()); const issueCheck = D.require('data/issue-check');
          const odd = receiver ? issueCheck.outsideAll(at.topics, receiver.ext) : [];
          if (receiver && odd.length) {
            const text = t('issues.receiver.outside', { file: receiver.name, list: odd.slice(0, 8).map((x) => issueCheck.wordsOf(x)).join(' ') });
            shell.log(text, 'warn'); ui.toast.show(text, { kind: 'warn' });
          }
        } catch (err) { fail(err, at); } finally { done(); render(); }
      }

      // ---- the panel -------------------------------------------------------------------------------------------
      /** The values a field is shown among: the project's own list and what the issues have. @param {string} field */
      function among(field) {
        const key = field === 'labels' ? 'topic_label' : field;
        if (shownAmong.ext !== s.ext || shownAmong.topics !== s.topics) shownAmong = { ext: s.ext, topics: s.topics, by: new Map() };
        let all = shownAmong.by.get(field);
        if (!all) { all = new Set([].concat((s.ext && s.ext[key]) || [], ...(s.topics || []).map((/** @type {any} */ tp) => tp[field] || []))); shownAmong.by.set(field, all); }
        return all;
      }
      let shownAmong = { ext: /** @type {any} */ (null), topics: /** @type {any} */ (null), by: /** @type {Map<string, Set<any>>} */ (new Map()) };
      /** A value of an issue as it is shown; the issue keeps it as the project writes it (P-2473). @param {string} field @param {any} v */
      const said = (field, v) => bcfWords.word(field, v, among(field));
      function render() {
        if (!alive) return;
        const parts = [h('h4', { text: t('issues.title') })];
        // Issues from what is marked, in a BCF file of one's own, with or without a server (IB-04).
        const fileRow = hooks.marked ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('issues.file'), icon: 'message-square', size: 'sm', loading: s.busy === 'file', title: t('issues.file.hint'), 'data-issue-file': '', onClick: () => fileTopics().catch(fail) })) : null;
        if (!s.connectors.length) {
          parts.push(h('p', { class: 'dm-help dm-small', text: t('issues.none.source') }), h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('cde.server.add'), icon: 'plus', size: 'sm', title: t('cde.server.add.tip'), 'data-cde-add': '', onClick: () => { ctx.store.set({ pendingImportSource: 'opencde' }); ctx.shell.activate('inhamta'); } })));
          if (fileRow) parts.push(fileRow);
          if (s.error) parts.push(h('p', { class: 'dm-error dm-small', text: s.error }));
          replace(el, ...parts); return;
        }
        if (s.connectors.length > 1) {
          const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('issues.source'), inline: true }));
          sel.options = s.connectors.map((c) => ({ value: c.id, label: c.name }));
          sel.value = s.connector ? s.connector.id : '';
          sel.addEventListener('change', () => { leave(); s.connector = s.connectors.find((c) => c.id === sel.value) || null; s.projects = null; render(); if (isFile() || signedIn()) void load(); });
          parts.push(sel);
        }
        if (isFile()) {
          if (s.connectors.length === 1) parts.push(h('p', { class: 'dm-help dm-small', 'data-issue-from-file': '', text: t('issues.from.file', { name: s.connector.name }) }));
        } else if (!signedIn()) {
          parts.push(h('p', { class: 'dm-help dm-small', text: t('issues.signin.hint', { name: s.connector ? s.connector.name : '' }) }),
            ui.button({ title: t('tip.cde.signin'), label: t('opencde.signin'), icon: 'chevron-right', size: 'sm', loading: s.busy === 'login', onClick: signIn }));
        } else {
          if (s.projects && s.projects.length > 1) {
            const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('opencde.project'), inline: true }));
            sel.options = s.projects.map((p) => ({ value: p.project_id, label: p.name }));
            sel.value = s.projectId;
            sel.addEventListener('change', () => { leave(); s.projectId = sel.value; void load(); });
            parts.push(sel);
          }
          parts.push(h('div', { class: 'dm-row-wrap' },
            ui.button({ label: s.topics ? t('issues.fetch.again') : t('issues.fetch'), icon: 'refresh-cw', size: 'sm', loading: s.busy === 'topics', title: t('issues.fetch.hint'), onClick: load }),
            s.topics && may('project', 'createTopic') ? ui.button({ label: t('issues.new'), icon: 'plus', size: 'sm', variant: 'primary', loading: s.busy === 'write', title: t('issues.new.hint'), 'data-issue-new': '', onClick: () => newTopic().catch(fail) }) : null,
            s.topics && s.topics.length ? ui.button({ label: t('issues.bcf.save'), icon: 'download', size: 'sm', loading: s.busy === 'bcf', title: t('issues.bcf.save.hint'), 'data-issue-bcf': '', onClick: saveBcf }) : null,
            s.topics && s.topics.length ? ui.button({ label: t('issues.table.save'), icon: 'table', size: 'sm', loading: s.busy === 'table', disabled: !!s.busy && s.busy !== 'table', title: t('issues.table.save.hint'), 'data-issue-table': '', onClick: saveTable }) : null));
        }
        if (fileRow) parts.push(fileRow);
        if (s.error) parts.push(h('p', { class: 'dm-error dm-small', text: s.error }));
        if (s.drafts.length && signedIn()) {
          parts.push(h('div', { class: 'dm-row-wrap', 'data-issue-drafts': String(s.drafts.length) }, h('span', { class: 'dm-help dm-small', text: t('issues.drafts', { n: i18n.formatNumber(s.drafts.length) }) }),
            ui.button({ label: t('issues.drafts.send'), icon: 'upload', size: 'sm', loading: s.busy === 'drafts', title: t('issues.drafts.send.hint'), 'data-issue-drafts-send': '', onClick: () => sendDrafts().catch(fail) }),
            ui.button({ label: t('issues.drafts.drop'), icon: 'trash-2', size: 'sm', variant: 'ghost', disabled: s.busy === 'drafts', title: t('issues.drafts.drop.hint'), 'data-issue-drafts-drop': '', onClick: () => dropDrafts().catch(fail) })));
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
              ui.button({ label: t('issues.chart.save'), icon: 'image', size: 'sm', loading: s.busy === 'chart', disabled: !!s.busy && s.busy !== 'chart', title: t('issues.chart.save.hint'), 'data-issue-chart': '', onClick: saveChart })));
            if (s.colored && s.legend.length) {
              parts.push(h('ul', { class: 'dm-model-issues-legend dm-row-wrap' }, s.legend.map((l) => {
                const swatch = h('span', { class: 'dm-legend-swatch' }); swatch.style.background = l.color;
                return h('li', { class: 'dm-small' }, swatch, h('span', { text: `${said('topic_status', l.status) || t('issues.status.none')} (${i18n.formatNumber(l.n)})` }));
              })));
            }
          }
          parts.push(h('ul', { class: 'dm-list dm-model-issues-list' }, s.topics.slice(0, 200).map((tp) => {
            const ids = elementIds(tp);
            return h('li', null, h('button', { type: 'button', class: 'dm-list-item', 'data-issue': tp.guid, 'aria-current': s.selected === tp.guid ? 'true' : 'false', onclick: () => choose(tp) },
              h('dm-badge', Object.assign({ text: said('topic_status', tp.topic_status) || t('issues.status.none') }, badgeKind(tp.topic_status) ? { kind: badgeKind(tp.topic_status) } : {})),
              h('span', { class: 'dm-list-main' }, h('span', { text: `${tp.server_assigned_id ? tp.server_assigned_id + ' ' : ''}${tp.title || ''}` }),
                h('span', { class: 'dm-list-sub', text: [said('topic_type', tp.topic_type), tp.assigned_to, ids.length ? t('issues.elements.n', { n: i18n.formatNumber(ids.length) }) : ''].filter(Boolean).join(' · ') }))));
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
        const canAnswer = may('topic', 'createComment') && opencde.bcfVersion(s.connector) === '2.1';
        const answering = s.replyTo ? s.comments.find((x) => x.guid === s.replyTo) : null;
        const nodes = [
          h('strong', { text: chosen.title || '' }),
          chosen.description ? h('p', { class: 'dm-small', text: chosen.description }) : null,
          h('p', { class: 'dm-help dm-small', text: [chosen.creation_author, chosen.creation_date ? i18n.formatDateTime(chosen.creation_date) : '', said('priority', chosen.priority), said('stage', chosen.stage), Array.isArray(chosen.labels) ? bcfWords.words('labels', chosen.labels, among('labels')) : '', chosen.assigned_to ? t('issues.assigned', { who: chosen.assigned_to }) : '', chosen.due_date ? t('issues.due', { date: String(chosen.due_date).slice(0, 10) }) : ''].filter(Boolean).join(' · ') }),
          s.snapshot ? h('img', { class: 'dm-model-issue-snapshot', src: s.snapshot, alt: t('issues.snapshot') }) : null,
          viewsPart(),
          s.lines.length ? h('p', { class: 'dm-small', 'data-issue-lines': String(s.lines.length), text: t('issues.lines', { lengths: s.lines.map((l) => i18n.formatNumber(lengthOf(l), { maximumFractionDigits: 3 }) + ' m').join(' · ') }) }) : null,
          s.comments.length ? h('ul', { class: 'dm-stack-xs' }, s.comments.map((c) => commentItem(c, canAnswer))) : h('p', { class: 'dm-help dm-small', text: t('issues.comments.none') }),
        ];
        if (may('topic', 'createComment')) {
          const box = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '2', 'aria-label': t('issues.comment.write'), placeholder: t('issues.comment.write') }));
          box.value = s.comment;
          box.addEventListener('input', () => { s.comment = box.value; });
          nodes.push(h('div', { class: 'dm-stack-xs', 'data-issue-comment': '' }, answering ? h('p', { class: 'dm-help dm-small', 'data-issue-answering': '' }, t('issues.comment.reply.to', { author: answering.author || '' }), ' ', h('button', { type: 'button', class: 'dm-link', text: t('common.cancel'), onclick: () => { s.replyTo = ''; render(); } })) : null, box, h('div', { class: 'dm-row-wrap' }, ui.button({ title: t('tip.issue.comment'), label: t('issues.comment.send'), icon: 'message-square', size: 'sm', loading: s.busy === 'write', onClick: sendComment }))));
        }
        const statuses = (s.ext && s.ext.topic_status) || [];
        if (may('topic', 'update') && statuses.length) {
          const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('issues.field.topic_status'), inline: true, 'data-issue-status': '' }));
          sel.options = statuses.map((v) => ({ value: v, label: said('topic_status', v) }));
          sel.value = chosen.topic_status || statuses[0];
          sel.addEventListener('change', () => setStatus(sel.value));
          nodes.push(h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help dm-small', text: t('issues.status.change') }), sel));
        }
        if (may('topic', 'createViewpoint') && hooks.view) nodes.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('issues.viewpoint.add'), icon: 'scan-line', size: 'sm', loading: s.busy === 'write', title: t('issues.viewpoint.add.hint'), 'data-issue-viewpoint': '', onClick: addViewpoint })));
        return h('div', { class: 'dm-card dm-stack-xs', 'data-issue-detail': '', 'data-item': chosen.guid }, nodes);
      }
      function destroy() { alive = false; clearSnapshot(); if (hooks.setColors) hooks.setColors([]); if (hooks.showLines) hooks.showLines([]); }

      return { el, start, load, choose, newTopic, fileTopics, sendDrafts, sendComment, setStatus, saveBcf, saveTable, saveChart, currentColors, setColored, destroy, state: s };
    }

    return { create, badgeKind };
  });
})();
