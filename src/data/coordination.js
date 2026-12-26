// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The coordination model as a saved object (P-273, B-176): which files a federation holds, which version of each and who answers for
 * each. It is a dataset of the workspace, one row a file, so that it is listed, exported, shared and backed up as any other; its
 * source {kind: 'coordination', host} says the model the others are linked to. A model may have several. A file's version is the
 * SHA-256 of its IFC file, with the version on the server and the day it was last changed beside it to be read. `compare` sets what
 * was saved against the files as they are; `apply` links the files saved to the model again. The files themselves are never changed.
 *
 * Beside the files the table holds the views saved with them (a BCF viewpoint, the files and elements hidden and the colouring) and the issues
 * of the model as they stood (P-636): `kind` says which a row is, so that all of it is seen in the table and reviewed before it is
 * shared. On another computer the files have other dataset ids: `recognise` finds them by SHA-256, else by the GlobalId of IfcProject
 * and the name, and `adopt` writes the ids of this workspace. The version saved is found again among a file's kept versions (`kept`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/coordination', ['data/datasets', 'data/model', 'data/model-links', 'data/federation', 'data/model-drafts', 'data/model-diff', 'data/issues', 'data/bcf-xml'], (datasets, model, links, fed, drafts, modelDiff, issues, bcfXml) => {
    const COLUMNS = ['file', 'responsible', 'version', 'changed', 'placement', 'sha256', 'dataset', 'kind', 'project', 'content'];
    /** The most issues that go along, and the kept versions of a file looked through for the one saved. */
    const MOST_ISSUES = 500; const MOST_VERSIONS = 10;
    /** The GlobalId of a file's IfcProject, '' without one; read a part at a time. @param {Uint8Array} bytes */
    function projectOf(bytes) {
      const PART = 1 << 22; const text = new TextDecoder('latin1');
      for (let at = 0; at < bytes.length; at += PART) {
        const m = /=\s*IFCPROJECT\s*\(\s*'([0-9A-Za-z_$]{22})'/i.exec(text.decode(bytes.subarray(at, at + PART + 200)));
        if (m) return m[1];
      }
      return '';
    }
    /** What tells a model's file: its SHA-256 and its project, kept while the dataset is unchanged. @type {Map<string, {at: string, sha256: string, project: string}>} */
    const marks = new Map();
    /** @param {any} meta the model dataset @returns {Promise<{sha256: string, project: string}>} */
    async function markOf(meta) {
      const at = String(meta.updatedAt || ''); const was = marks.get(meta.id);
      if (was && at && was.at === at) return was;
      const file = await model.original(meta.id);
      const mark = file && file.bytes ? { at, sha256: await drafts.sumOf(file.bytes), project: projectOf(file.bytes) } : { at, sha256: '', project: '' };
      marks.set(meta.id, mark);
      return mark;
    }
    /** Whether a dataset is a coordination model, of a host when one is given. @param {any} d @param {string} [host] */
    const isOne = (d, host) => !!(d && !d.trashed && d.source && d.source.kind === 'coordination' && (!host || d.source.host === host));
    /** The coordination models of a host, the latest changed first. @param {string} host @returns {Promise<any[]>} */
    const listOf = async (host) => (await datasets.list()).filter((d) => isOne(d, host)).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));

    /**
     * The files of a model's federation as they are now, the model first.
     * @param {string} host @returns {Promise<Array<{dataset: string, file: string, version: string, changed: string, placement: string, sha256: string, project: string}>>}
     */
    async function filesOf(host) {
      const out = [];
      for (const f of await links.placedFiles(host)) {
        const meta = await datasets.get(f.id);
        // A link whose file is gone, or in the trash, is no file of the federation: it is not drawn (G484).
        if (!meta || meta.trashed) continue;
        const mark = await markOf(meta);
        const cde = (meta && meta.source && meta.source.cde) || {};
        out.push({ dataset: f.id, file: f.name, version: cde.versionIndex ? D.t('coord.version.server', { n: cde.versionIndex, host: cde.host || '' }) : '',
          changed: String((meta && meta.updatedAt) || ''), placement: D.t('model.federation.placed.' + fed.placedKey(f), { crs: f.placed.crs }), sha256: mark.sha256, project: mark.project });
      }
      return out;
    }
    /** All a coordination model holds: its files, the views and the issues. @param {string} id @returns {Promise<{files: any[], views: any[], issues: any[]}>} */
    async function readAll(id) {
      const rows = await rowsOf(id);
      const inside = (kind) => rows.filter((r) => r.kind === kind).map((r) => { try { return Object.assign({ name: r.file }, JSON.parse(r.content)); } catch (_e) { return null; } }).filter(Boolean);
      return { files: rows.filter((r) => !r.kind || r.kind === 'file'), views: inside('view'), issues: inside('issue') };
    }
    /** The files' rows. @param {string} id @returns {Promise<any[]>} */
    const read = async (id) => (await readAll(id)).files;
    /** @param {string} id @returns {Promise<any[]>} */
    async function rowsOf(id) {
      const handle = await datasets.ensureOpen(id);
      const names = COLUMNS.filter((c) => handle.columns.some((x) => x.name === c));
      const r = await handle.engine.exec(`select ${names.map((c) => `"${c}"`).join(', ')} from data order by rowid`);
      return (r[0] ? r[0].values : []).map((row) => Object.fromEntries(names.map((c, i) => [c, row[i] === null ? '' : String(row[i])])));
    }
    /** The table's rows of what a coordination model holds. @param {{files: any[], views: any[], issues: any[]}} all */
    function tableRows(all) {
      const rows = all.files.map((f) => Object.assign({}, f, { kind: 'file' }));
      for (const v of all.views) rows.push({ kind: 'view', file: v.name, changed: v.savedAt, content: JSON.stringify({ viewpoint: v.viewpoint, hidden: v.hidden || [], colorBy: v.colorBy || '', savedAt: v.savedAt, visibility: v.visibility, seeThrough: v.seeThrough, alternatives: v.alternatives }) });
      for (const i of all.issues) rows.push({ kind: 'issue', file: i.name, version: i.status, content: JSON.stringify({ guid: i.guid, number: i.number, status: i.status, model: i.model }) });
      return rows.map((r) => COLUMNS.map((c) => r[c] || null));
    }
    const columnsOf = () => COLUMNS.map((c) => ({ name: c, type: 'text', label: D.t('coord.column.' + c) }));
    /** Writes a saved coordination model anew. @param {string} id @param {{files: any[], views: any[], issues: any[]}} all @param {any} source */
    async function rewrite(id, all, source) {
      const rows = tableRows(all);
      await datasets.rebuild(id, { columns: columnsOf(), rows, source });
      await datasets.appendLog(await datasets.ensureOpen(id), 'refresh', { source: { kind: 'coordination' }, rows: rows.length });
      await datasets.save(id);
    }
    /** The issues on some models, as the workspace's saved tables of issues have them: each once. @param {string[]} ids @returns {Promise<any[]>} */
    async function issuesOf(ids) {
      const out = new Map();
      for (const d of issues.tablesFor(await datasets.list())) {
        const on = d.source.cde.modelId;
        if (d.trashed || !ids.includes(on)) continue;
        const handle = await datasets.ensureOpen(d.id);
        const r = await handle.engine.exec(`select distinct guid, server_assigned_id, title, topic_status from data limit ${MOST_ISSUES}`).catch((err) => { D.log('coordination', 'issues', err); return []; });
        for (const row of r[0] ? r[0].values : []) if (row[0] && out.size < MOST_ISSUES && !out.has(String(row[0]))) out.set(String(row[0]), { guid: String(row[0]), number: String(row[1] || ''), name: String(row[2] || ''), status: String(row[3] || ''), model: on });
      }
      return Array.from(out.values());
    }
    /** The view of the model as it is kept: its camera and section as a BCF viewpoint (data/bcf-xml). @param {any} view the 3D view's (camera, section, `ifc`) */
    const viewpointOf = (view) => bcfXml.viewpointOfView(view);
    /** The views of a coordination model written; its files stay as they were saved. @param {string} id @param {any[]} views */
    async function setViews(id, views) {
      const all = await readAll(id);
      await rewrite(id, Object.assign(all, { views }), (await datasets.get(id)).source);
    }
    /**
     * Saves the federation as it is: a new coordination model, or an earlier one brought up to date, whose views stay.
     * @param {string} host @param {{id?: string, name: string, responsible?: Record<string, string>, folder?: string, keep?: boolean}} o responsible: by
     *   dataset id; keep: each file's version is kept too, where none is, so that it can be shown later
     * @returns {Promise<any>} its record
     */
    async function save(host, o) {
      const who = o.responsible || {};
      const now = await filesOf(host);
      const all = { files: now.map((f) => Object.assign({}, f, { responsible: String(who[f.dataset] || '').trim() })), views: o.id ? (await readAll(o.id)).views : [], issues: await issuesOf(now.map((f) => f.dataset)) };
      if (o.keep) for (const f of now) if (f.sha256 && !await kept(f.dataset, f.sha256)) await datasets.snapshot(f.dataset, o.name);
      const source = { kind: 'coordination', host, savedAt: new Date().toISOString() };
      if (!o.id) return datasets.create({ name: o.name, columns: columnsOf(), rows: tableRows(all), source, description: D.t('coord.description'), folder: o.folder });
      await rewrite(o.id, all, source);
      if (o.name) await datasets.updateMeta(o.id, { name: o.name });
      return datasets.get(o.id);
    }
    /**
     * How the files saved stand to the files now: each 'same', 'changed', 'gone' (from the workspace), 'trashed', 'unlinked' or 'added' (not saved).
     * @param {any[]} saved read's rows @param {any[]} now filesOf's @param {(id: string) => boolean} exists whether a dataset is in the workspace
     * @param {(id: string) => boolean} [trashed] whether it lies in the trash
     */
    function compare(saved, now, exists, trashed = () => false) {
      const byId = new Map(now.map((f) => [f.dataset, f]));
      const out = saved.map((s) => { const f = byId.get(s.dataset); return Object.assign({}, s, { state: f ? (f.sha256 === s.sha256 ? 'same' : 'changed') : exists(s.dataset) ? 'unlinked' : trashed(s.dataset) ? 'trashed' : 'gone', now: f || null }); });
      const known = new Set(saved.map((s) => s.dataset));
      return out.concat(now.filter((f) => !known.has(f.dataset)).map((f) => Object.assign({ responsible: '' }, f, { state: 'added', now: f })));
    }
    /** Links the files saved to the model again, those that are in the workspace. @param {string} host @param {any[]} saved @returns {Promise<string[]>} the links */
    async function apply(host, saved) {
      const there = [];
      for (const s of saved) { const meta = s.dataset !== host ? await datasets.get(s.dataset) : null; if (meta && !meta.trashed) there.push(s.dataset); }
      return links.write(host, there);
    }

    // ---- the version saved ------------------------------------------------------------------------------------------------------
    /** The SHA-256 of kept versions read once. @type {Map<string, string>} */
    const sums = new Map();
    /** The number of a file's kept version with a SHA-256, among its latest; 0 when none has it. @param {string} id @param {string} sha256 */
    async function kept(id, sha256) {
      if (!sha256) return 0;
      for (const v of (await datasets.listVersions(id)).slice(-MOST_VERSIONS).reverse()) {
        const key = `${id}:${v.n}:${v.ts}`;
        if (!sums.has(key)) { const bytes = await versionBytes(id, v.n).catch((err) => { D.log('coordination', 'version', err); return null; }); sums.set(key, bytes ? await drafts.sumOf(bytes) : ''); }
        if (sums.get(key) === sha256) return v.n;
      }
      return 0;
    }
    /** The IFC file of a kept version. @param {string} id @param {number} n @returns {Promise<Uint8Array|null>} */
    async function versionBytes(id, n) { const other = await modelDiff.openOther({ datasetId: id, snapshot: n }); try { return other.bytes; } finally { other.release(); } }

    // ---- the files on another computer ------------------------------------------------------------------------------------------
    /**
     * Which model of the workspace each file saved is: the one with its id, else the same file (SHA-256), else the one of the same
     * IfcProject and name, or of the same IfcProject alone when only one file saved and one model have it. No model is taken twice.
     * @param {any[]} saved read's rows @param {Array<{dataset: string, file: string, sha256: string, project: string}>} models
     * @returns {Map<string, string>} the dataset saved to the dataset here
     */
    function recognise(saved, models) {
      const out = new Map(); const taken = new Set();
      const pass = (fits) => {
        for (const s of saved) {
          if (out.has(s.dataset)) continue;
          const m = models.find((x) => !taken.has(x.dataset) && fits(s, x));
          if (m) { out.set(s.dataset, m.dataset); taken.add(m.dataset); }
        }
      };
      const bare = (name) => String(name || '').trim().toLowerCase().replace(/\.ifc$/, '');
      const alone = (s) => saved.filter((x) => x.project === s.project).length === 1 && models.filter((x) => x.project === s.project).length === 1;
      pass((s, m) => s.dataset === m.dataset);
      pass((s, m) => !!s.sha256 && s.sha256 === m.sha256);
      pass((s, m) => !!s.project && s.project === m.project && bare(s.file) === bare(m.file));
      pass((s, m) => !!s.project && s.project === m.project && alone(s));
      return out;
    }
    /**
     * The files of a coordination model found in this workspace and their ids written in it (from another computer, or files taken in
     * anew). @param {string} id @param {(id: string) => boolean} [closed] the models that whoever asks may not read, which are not looked among @returns {Promise<{host: string, found: number, missing: string[]}>} host: '' when the model in the middle is not here
     */
    async function adopt(id, closed) {
      const all = await readAll(id); const meta = await datasets.get(id);
      const models = [];
      for (const d of await datasets.list()) if (!d.trashed && !(closed && closed(d.id)) && model.isModel(d) && !model.isDxf(d)) models.push(Object.assign({ dataset: d.id, file: d.name }, await markOf(d)));
      const map = recognise(all.files, models);
      const here = (x) => map.get(x) || x;
      const from = meta.source.host; const host = map.get(from) || '';
      if (Array.from(map).some(([a, b]) => a !== b)) {
        await rewrite(id, { files: all.files.map((f) => Object.assign({}, f, { dataset: here(f.dataset) })), views: all.views.map((v) => Object.assign({}, v, { hidden: (v.hidden || []).map(here) })), issues: all.issues.map((i) => Object.assign({}, i, { model: here(i.model) })) },
          Object.assign({}, meta.source, { host: here(from) }));
      }
      return { host, found: map.size, missing: all.files.filter((f) => !map.has(f.dataset)).map((f) => f.file) };
    }
    return { COLUMNS, isOne, listOf, filesOf, read, readAll, save, setViews, viewpointOf, compare, apply, kept, versionBytes, recognise, adopt, projectOf };
  });
})();
