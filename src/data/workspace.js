// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Workspace files: backup and restore as a ZIP (manifest.json, one SQLite file per dataset, saved charts,
 * dashboards, the user's document templates, notebooks and saved scripts), selective sharing bundles with the same
 * layout, and the same layout written to a portable folder on disk through the File System Access API
 * (Chromium, see platform/storage/folder-store.js). With auto-save on, the folder is brought up to date
 * shortly after each change. Bundles carry a message, the sender's name and a change log; opening one can replace
 * datasets that already exist. The same layout can also be pushed to and pulled from a GitHub repository
 * (platform/storage/github-store.js).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/workspace', ['data/datasets', 'platform/storage/zip', 'platform/storage/idb', 'platform/storage/folder', 'platform/storage/github', 'data/changelog', 'data/comments', 'platform/sync', 'platform/digest'], (datasets, zip, idb, folder, github, changelog, comments, sync, digest) => {
    const MANIFEST = 'manifest.json';
    const AUTOSAVE_SETTING = 'folder:autosave';
    const AUTOSAVE_DELAY = 1500;
    const PREFIXES = ['charts/', 'documents/', 'dashboards/', 'notebooks/', 'scripts/', 'lists/'];
    /** The manifest's lists of files. */ const LISTS = ['datasets', 'charts', 'documents', 'dashboards', 'notebooks', 'scripts', 'lists'];
    const SCRIPT_LANGUAGES = ['r', 'python', 'sql', 'regex'];
    const optional = (name) => (D.has(name) ? D.require(name) : null);
    /** Files of the workspace layout (anything else in a folder or repository is left alone). */
    const isWorkspaceFile = (p) => p === MANIFEST || /^flows\/[^/]+\.flow\.json$/i.test(p) || /^datasets\/[^/]+\.sqlite$/i.test(p) || /^charts\/[^/]+\.viz\.json$/i.test(p) || /^documents\/[^/]+\.doc\.json$/i.test(p) || /^dashboards\/[^/]+\.dash\.json$/i.test(p) || /^notebooks\/[^/]+\.nb\.json$/i.test(p) || /^scripts\/[^/]+\.script\.json$/i.test(p) || /^lists\/[^/]+\.list\.json$/i.test(p);

    /** A saved script (R, SQL or a regex pattern) as a script file. */
    function scriptJson(sc) {
      return JSON.stringify({ app: 'Dataspatium', kind: 'script', version: D.version, id: sc.id, name: sc.name, language: sc.language, code: sc.code, options: sc.options || null, createdAt: sc.createdAt, updatedAt: sc.updatedAt }, null, 2);
    }
    /** Store a script file; with `dedupe` a script with the same name and language is skipped (returns null). The person's own is never written over: another script with its id gets one of its own. */
    async function importScript(text, dedupe) {
      let obj; try { obj = JSON.parse(text); } catch (_err) { throw new Error(D.t('err.invalid.json')); }
      if (!obj || obj.kind !== 'script' || !SCRIPT_LANGUAGES.includes(obj.language) || typeof obj.code !== 'string') throw new Error(D.t('workspace.err.script'));
      const have = await idb.listScripts(obj.language);
      if (dedupe && have.some((s) => s.name === obj.name)) return null;
      const now = new Date().toISOString();
      const had = typeof obj.id === 'string' && obj.id ? await idb.getScript(obj.id) : null;
      if (had && had.language === obj.language && had.name === String(obj.name || '') && had.code === obj.code) return had;
      const id = typeof obj.id === 'string' && /^[\w-]{1,80}$/.test(obj.id) && !had ? obj.id : 'sc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const record = { id, name: String(obj.name || ''), language: obj.language, code: obj.code, options: obj.options || null, createdAt: obj.createdAt || now, updatedAt: obj.updatedAt || now };
      await idb.putScript(record);
      return record;
    }

    /**
     * Everything that makes up the workspace as path -> bytes|string.
     * @param {{datasetIds?: string[], listAll?: boolean, trash?: boolean, include?: {charts?: boolean, dashboards?: boolean, documents?: boolean, notebooks?: boolean, scripts?: boolean, lists?: boolean}, kind?: string, name?: string, extra?: Record<string, any>}} [options]
     *   datasetIds: datasets whose bytes are included (default all); listAll=false also limits the manifest to them; trash: the
     *   datasets in the trash come too (a bundle takes those chosen), marked as such in the manifest of a backup or a folder
     */
    async function collect(options = {}) {
      const list = await datasets.list(options.trash || options.kind === 'bundle' ? 'all' : 'live');
      const only = options.datasetIds ? new Set(options.datasetIds) : null;
      const listed = only && options.listAll === false ? list.filter((m) => only.has(m.id)) : list;
      const inc = Object.assign({ charts: true, dashboards: true, documents: true, notebooks: true, scripts: true, lists: true }, options.include || {});
      // The dashboards, notebooks and flows are groups of scripts (src/boot.js), loaded first, so that none of them stays behind.
      await D.ensure(['draw', 'docgen', 'flows']);
      /** @type {Record<string, Uint8Array|string>} */
      const files = {};
      const entries = [];
      // The scan for personal data (data/share-scan, the group 'share' in src/boot.js) cleans what leaves: a bundle, or what the review chose.
      const shareScan = () => D.ensure(['share'], () => D.require('data/share-scan'));
      for (const meta of listed) {
        // The review asks only what the other files hold; the datasets are not copied for that.
        if (options.extrasOnly) break;
        const path = `datasets/${meta.id}.sqlite`;
        // The review before sharing may pseudonymise or drop columns in the copy (options.transform[id]).
        const tr = options.transform && options.transform[meta.id] ? options.transform[meta.id] : null;
        // A bundle leaves the app, so it is always a clean copy; a backup and a sync must come back exactly as they were.
        if (!only || only.has(meta.id)) files[path] = new Uint8Array(await (options.kind === 'bundle' || tr ? (await shareScan()).copy(meta.id, tr || {}) : datasets.exportBytes(meta.id)));
        const dropped = tr ? (tr.drop || []).length : 0;
        // A name with personal data in it is masked in the list too, when the review chose so.
        const shownName = tr ? await (await shareScan()).nameOf(meta, tr) : meta.name;
        entries.push({ id: meta.id, kind: meta.kind, name: shownName, rowCount: meta.rowCount, columnCount: Math.max(0, (meta.columnCount || 0) - dropped), updatedAt: datasets.changedAt(meta), folder: meta.folder || '', tags: meta.tags || [], file: path, review: tr ? { hash: tr.hash || [], drop: tr.drop || [] } : undefined, trashed: meta.trashed && options.kind !== 'bundle' ? meta.trashed : undefined });
      }
      // A bundle leaves the app: charts, dashboards and notebooks follow only for the chosen datasets, and the review's choices
      // for what they hold (options.extras: path -> keep, mask, strip or drop) are applied to the copies.
      const bundling = options.kind === 'bundle' && !!only;
      const choiceOf = (path) => (options.extras && options.extras[path]) || 'keep';
      /** The text of one file as it leaves, or null when it stays behind. */
      const leaving = async (path, text) => {
        const choice = choiceOf(path);
        if (choice === 'omit') return null;
        return choice === 'keep' ? text : (await shareScan()).cleanJson(text, choice);
      };
      /** A file's name in the list, masked with the file. */
      const namedAs = async (path, name) => (name && choiceOf(path) === 'mask' ? (await shareScan()).maskText(name) : name);
      // Saved charts travel as viz files (see viz/charts.js); they are matched to datasets by name on restore.
      const vizCharts = optional('viz/charts');
      const allCharts = inc.charts || inc.dashboards ? (vizCharts ? await vizCharts.list() : await idb.listCharts()) : [];
      const datasetOfChart = new Map(allCharts.map((c) => [c.id, c.datasetId]));
      const charts = !inc.charts ? [] : bundling ? allCharts.filter((c) => only.has(c.datasetId)) : allCharts;
      const chartEntries = [];
      for (const chart of charts) {
        const path = `charts/${chart.id}.viz.json`;
        const text = await leaving(path, vizCharts ? vizCharts.exportJson(chart) : JSON.stringify(chart));
        if (text === null) continue;
        files[path] = text;
        chartEntries.push({ id: chart.id, name: await namedAs(path, chart.name), kind: chart.kind, datasetName: await namedAs(path, chart.datasetName), file: path });
      }
      // Document templates (the user's own, not the built-in ones) travel as doc files.
      const docMod = optional('docgen/documents');
      const docs = inc.documents && docMod ? (await docMod.list()).filter((d) => !d.builtin) : [];
      const docEntries = [];
      for (const doc of docs) {
        const path = `documents/${doc.id}.doc.json`;
        const text = await leaving(path, docMod.exportJson(doc));
        if (text === null) continue;
        files[path] = text;
        docEntries.push({ id: doc.id, name: await namedAs(path, doc.name), file: path });
      }
      // Dashboards travel as self-contained dash files (chart definitions embedded).
      const dashMod = optional('viz/dashboards');
      const dashList = inc.dashboards && dashMod ? await dashMod.list() : [];
      const dashes = bundling ? dashList.filter((d) => (d.items || []).every((it) => only.has(datasetOfChart.get(it.chartId)))) : dashList;
      const dashEntries = [];
      for (const dash of dashes) {
        const path = `dashboards/${dash.id}.dash.json`;
        const text = await leaving(path, await dashMod.exportJson(dash));
        if (text === null) continue;
        files[path] = text;
        dashEntries.push({ id: dash.id, name: await namedAs(path, dash.name), file: path });
      }
      // Notebooks travel with their cells and saved outputs.
      const nbMod = optional('analysis/notebooks');
      const nbList = inc.notebooks && nbMod ? await nbMod.list() : [];
      // The AI assistant's memory (ai/assistant) is the person's own: it stays out of every bundle for others.
      const notebooks = bundling ? nbList.filter((nb) => nb.kind !== 'assistant' && (!nb.datasetId || only.has(nb.datasetId))) : nbList;
      const nbEntries = [];
      for (const nb of notebooks) {
        const path = `notebooks/${nb.id}.nb.json`;
        const text = await leaving(path, nbMod.exportJson(nb));
        if (text === null) continue;
        files[path] = text;
        nbEntries.push({ id: nb.id, name: await namedAs(path, nb.name), file: path });
      }
      // Saved R and SQL scripts and regex patterns.
      const scripts = inc.scripts ? await idb.listScripts() : [];
      const scriptEntries = [];
      for (const sc of scripts) {
        if (!SCRIPT_LANGUAGES.includes(sc.language)) continue;
        const path = `scripts/${sc.id}.script.json`;
        const text = await leaving(path, scriptJson(sc));
        if (text === null) continue;
        files[path] = text;
        scriptEntries.push({ id: sc.id, name: await namedAs(path, sc.name), language: sc.language, file: path });
      }
      // Saved lists (Söka): a search or a query on the datasets that go. A list's filters and words are values of the columns, so in a
      // bundle the lists of a dataset whose columns the review pseudonymises, masks or leaves out stay behind.
      const listMod = D.require('data/lists');
      const changed = new Set(Object.entries(options.transform || {}).filter(([, tr]) => ['drop', 'hash', 'mask'].some((k) => ((tr && tr[k]) || []).length)).map(([id]) => id));
      const listEntries = [];
      for (const rec of inc.lists ? await listMod.list() : []) {
        const of = listMod.datasetsOf(rec);
        if (bundling && !of.every((id) => only.has(id) && !changed.has(id))) continue;
        const path = `lists/${rec.id}.list.json`;
        const text = await leaving(path, listMod.exportJson(rec));
        if (text === null) continue;
        files[path] = text;
        listEntries.push({ id: rec.id, name: await namedAs(path, rec.name), file: path });
      }
      // Flows point at this workspace's datasets and scripts: they follow backups, never bundles to other people.
      const flowMod = optional('data/flows');
      const flowList = flowMod && (options.kind || 'workspace-backup') === 'workspace-backup' ? await flowMod.list() : [];
      for (const flow of flowList) files[`flows/${flow.id}.flow.json`] = flowMod.exportJson(flow);
      // format 2 (2.0): dataset entries carry folder and tags; readers of format 1 ignore them, and 1.x files open as before. A
      // backup and a folder carry the workspace's national package (data/country, F590 a) and its choice of rule sets (data/ruleset-choice), a bundle for others never.
      const kind = options.kind || 'workspace-backup';
      const pkg = kind === 'workspace-backup' ? { package: D.require('data/country').current(), state: D.require('data/country').stateChoice(), rulesets: D.require('data/ruleset-choice').all() } : {};
      files[MANIFEST] = JSON.stringify(Object.assign({ app: 'Dataspatium', kind, format: 2, name: options.name || '', version: D.version, created: new Date().toISOString() }, pkg, { datasets: entries, charts: chartEntries, documents: docEntries, dashboards: dashEntries, notebooks: nbEntries, scripts: scriptEntries, lists: listEntries }, options.extra || {}), null, 2);
      return { files, counts: { datasets: listed.length, charts: charts.length, documents: docs.length, dashboards: dashes.length, notebooks: notebooks.length, scripts: scriptEntries.length, lists: listEntries.length } };
    }

    /**
     * The files besides the datasets that a bundle of these datasets would carry, with their text: charts and notebooks of the
     * chosen datasets, dashboards whose charts all belong to them, and the user's document templates and scripts.
     * @param {string[]} ids @param {any} [include] @returns {Promise<Array<{path: string, kind: string, name: string, text: string}>>}
     */
    async function bundleExtras(ids, include) {
      const res = await collect({ kind: 'bundle', datasetIds: ids, listAll: false, include, extrasOnly: true });
      const manifest = JSON.parse(String(res.files[MANIFEST]));
      const kindOf = { charts: 'chart', documents: 'document', dashboards: 'dashboard', notebooks: 'notebook', scripts: 'script', lists: 'list' };
      const names = new Map();
      for (const list of [manifest.charts, manifest.documents, manifest.dashboards, manifest.notebooks, manifest.scripts, manifest.lists]) for (const e of list || []) names.set(e.file, e.name);
      return Object.entries(res.files).filter(([path]) => kindOf[path.split('/')[0]] && typeof res.files[path] === 'string').map(([path, text]) => ({ path, kind: kindOf[path.split('/')[0]], name: names.get(path) || path, text: String(text) }));
    }

    /**
     * The whole workspace as a ZIP; the trash comes only when asked for, and comes back into the trash.
     * @param {{trash?: boolean}} [options] @returns {Promise<{blob: Blob, count: number, charts: number, documents: number}>}
     */
    async function backup(options = {}) {
      const { files, counts } = await collect({ trash: !!options.trash });
      const blob = await zip.createZip(files, { level: 6 });
      await markBackedUp();
      return { blob, count: counts.datasets, charts: counts.charts, documents: counts.documents };
    }

    // ---- backup reminder: a setting for the interval and the time of the last backup ----
    const BACKUP_LAST = 'backup.lastAt';
    const BACKUP_REMIND = 'backup.remindDays';
    const DEFAULT_REMIND_DAYS = 30;
    async function markBackedUp(when = new Date()) { try { await idb.setSetting(BACKUP_LAST, when.toISOString()); } catch (_err) { /* best effort */ } }
    /** The reminder rule: due when reminders are on, the workspace has datasets and the last backup is older than the interval. */
    function isBackupDue({ lastAt, remindDays, datasetCount, now = Date.now() }) {
      const days = Number(remindDays);
      if (!days || days <= 0 || !datasetCount) return false;
      if (!lastAt) return true;
      const t = Date.parse(lastAt);
      return !Number.isFinite(t) || now - t > days * 86400000;
    }
    /** @returns {Promise<{lastAt: string|null, remindDays: number, daysSince: number|null, due: boolean}>} */
    async function backupStatus() {
      const lastAt = await idb.getSetting(BACKUP_LAST, null);
      const stored = await idb.getSetting(BACKUP_REMIND, null);
      const remindDays = stored === null || stored === undefined ? DEFAULT_REMIND_DAYS : Number(stored) || 0;
      const datasetCount = (await datasets.list()).length;
      const daysSince = lastAt && Number.isFinite(Date.parse(lastAt)) ? Math.floor((Date.now() - Date.parse(lastAt)) / 86400000) : null;
      return { lastAt, remindDays, daysSince, due: isBackupDue({ lastAt, remindDays, datasetCount }) };
    }
    async function setRemindDays(days) { await idb.setSetting(BACKUP_REMIND, Math.max(0, Number(days) || 0)); }

    /**
     * A shareable package: the chosen datasets plus, optionally, every chart, dashboard, template and notebook.
     * Restoring a bundle skips datasets, charts, dashboards, templates and notebooks that already exist.
     * @param {{name?: string, datasetIds: string[], include?: {charts?: boolean, dashboards?: boolean, documents?: boolean, notebooks?: boolean, scripts?: boolean, lists?: boolean}, datapackage?: boolean}} options
     *   datapackage: the tables also as a Frictionless data package under `datapackage/` (io/datapackage bundleFiles)
     */
    async function bundle(options) {
      const ids = options.datasetIds || [];
      const name = options.name || '';
      const author = options.author !== undefined ? String(options.author).trim() : await comments.author();
      const message = String(options.message || '').trim();
      const created = new Date().toISOString();
      // What changed in each dataset since it was last shared or received, and the comments still open.
      // The review's choices hold here too: a dataset it changed tells what was done and when, not with which values, and a name or
      // comments it masked or left out are not in the change log either.
      const review = (id) => (options.transform && options.transform[id]) || {};
      const shareScan = await D.ensure(['share'], () => D.require('data/share-scan'));
      const changes = await changelog.forDatasets(ids);
      for (const ds of changes) {
        ds.name = await shareScan.nameOf(ds, review(ds.id));
        // Files left behind alone change no value.
        if (shareScan.changes(Object.assign({}, review(ds.id), { originals: false, pictures: false }))) for (const e of ds.entries) e.text = changelog.actionLabel(e.action);
      }
      const open = [];
      for (const ds of changes) {
        if (review(ds.id).comments) continue;
        const left = new Set(await shareScan.leftComments((await datasets.ensureOpen(ds.id)).engine, review(ds.id)));
        for (const c of await comments.list(ds.id)) if (!c.resolved && !left.has(c.id)) open.push({ dataset: ds.name, author: c.author, column: c.column, text: c.text });
      }
      const { files, counts } = await collect({ datasetIds: ids, listAll: false, include: options.include, kind: 'bundle', name, extra: { author, message, changes }, transform: options.transform, extras: options.extras });
      files['CHANGELOG.md'] = changelog.markdown({ name: name || D.t('bundle.default.name'), author, message, created, changes, comments: open });
      // The tables also as a Frictionless data package (CSV and schema), from the copies that leave, for programs without the app.
      if (options.datapackage) {
        const manifest = JSON.parse(String(files[MANIFEST]));
        const copies = (manifest.datasets || []).filter((d) => d.file && files[d.file]).map((d) => ({ name: d.name, bytes: files[d.file] }));
        const dp = await D.ensure(['import'], () => D.require('io/datapackage'));
        Object.assign(files, await dp.bundleFiles(copies, name || D.t('bundle.default.name')));
      }
      const blob = await zip.createZip(files, { level: 6 });
      // The next bundle's change log starts here.
      for (const id of ids) await markLog(id, 'shared', { name, author, message });
      return { blob, counts };
    }

    /** Note in a dataset's history that it was shared or received (the change log of the next bundle starts after it). */
    async function markLog(id, action, details) {
      try {
        const handle = await datasets.ensureOpen(id);
        await datasets.appendLog(handle, action, details);
        // To have shared a dataset is no change of it: its time and its place among the last changed stay.
        if (action === 'shared') await datasets.updateMeta(id, {}, { quiet: true }); else await datasets.save(id);
      } catch (err) { D.log('workspace', 'could not log ' + action, err); }
    }

    /**
     * Look inside a backup or bundle before restoring it: its manifest and which of its datasets already exist.
     * @param {Blob|ArrayBuffer|Uint8Array} source
     * @returns {Promise<{entries: Record<string, Uint8Array>, manifest: any, existing: Array<{id: string, name: string, local: string}>}>}
     */
    async function inspect(source) {
      let entries; let manifest;
      try {
        entries = await zip.readZip(source);
        manifest = entries[MANIFEST] ? JSON.parse(zip.text(entries[MANIFEST])) : null;
      } catch (err) { D.log('workspace', 'the file is no backup', err); if (/** @type {any} */ (err).tooLarge) throw err; throw new Error(D.t('datasets.restore.notours')); }
      return { entries, manifest, existing: await existingIn(entries, manifest) };
    }
    /** Datasets in the entries that already exist here, with their name in the entries and here. */
    async function existingIn(entries, manifest) {
      // What lies in the trash is here too: it is not brought in a second time.
      const local = new Map((await datasets.list('all')).map((m) => [m.id, m]));
      const named = new Map(((manifest && manifest.datasets) || []).map((d) => [d.id, d.name]));
      const out = [];
      for (const path of Object.keys(entries)) {
        const m = /^datasets\/([^/]+)\.sqlite$/i.exec(path);
        if (m && local.has(m[1])) out.push({ id: m[1], name: named.get(m[1]) || local.get(m[1]).name, local: local.get(m[1]).name });
      }
      return out;
    }

    /**
     * Restore from path -> bytes entries (the contents of a ZIP or of a folder).
     * @param {Record<string, Uint8Array>} entries
     * @param {{skipIds?: Set<string>, dedupe?: boolean, replaceIds?: Set<string>, received?: {name?: string, author?: string, message?: string}}} [options]
     *   skipIds: dataset ids already in the workspace; dedupe: skip charts, dashboards, templates and notebooks that
     *   already exist with the same name; replaceIds: existing datasets that get the incoming version (the current
     *   one is kept as a version first); received: noted in the history of the datasets that came in
     * @returns {Promise<{manifest: any, imported: any[], replaced: any[], skipped: string[], charts: any[], documents: any[], dashboards: any[], notebooks: any[], scripts: any[], lists: any[], existing: number}>}
     */
    async function restoreEntries(entries, options = {}) {
      // The dashboards, notebooks and flows that the files may hold are groups (src/boot.js), loaded first.
      await D.ensure(['draw', 'docgen', 'flows']);
      const manifest = entries[MANIFEST] ? JSON.parse(zip.text(entries[MANIFEST])) : null;
      const imported = []; const replaced = []; const skipped = [];
      // A backup or a folder with the trash in it: those datasets go back into the trash (a bundle never carries the mark).
      const trashMarks = new Map(manifest && manifest.kind !== 'bundle' ? (manifest.datasets || []).filter((e) => e && e.trashed && typeof e.trashed === 'object').map((e) => [e.id, e.trashed]) : []);
      let existing = 0;
      // A dataset whose id is taken here gets a new one; what names it by the id follows (lists and flows, below).
      const moved = new Map(); const few = datasets.fewOpen();
      for (const [path, bytes] of Object.entries(entries)) {
        if (!/\.sqlite$/i.test(path)) continue;
        const m = /([^/]+)\.sqlite$/i.exec(path);
        const id = m ? m[1] : '';
        try {
          if (options.replaceIds && options.replaceIds.has(id) && (await datasets.get(id))) {
            await datasets.snapshot(id, D.t('bundle.replaced.version', { name: (options.received && options.received.name) || D.t('bundle.default.name') }));
            await datasets.replaceBytes(id, bytes, null); await D.require('data/permit-tried').outside(id, (await datasets.get(id)).source);
            replaced.push(await datasets.get(id));
            continue;
          }
          if (options.skipIds && options.skipIds.has(id)) { existing++; continue; }
          const meta = await datasets.importBytes(bytes, trashMarks.has(id) ? { trashed: trashMarks.get(id) } : {});
          imported.push(meta);
          if (id && meta.id !== id) moved.set(id, meta.id);
          await few.trim();
        } catch (err) {
          skipped.push(path + ': ' + ((err && err.message) || err));
        }
      }
      if (options.received) for (const meta of imported.concat(replaced)) { await markLog(meta.id, 'received', options.received); await few.trim(meta.id); }
      few.stop();
      /** An object of a file with the new ids of the datasets it names under `keys`, at any depth. */
      const follow = (v, keys) => (Array.isArray(v) ? v.map((x) => follow(x, keys))
        : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'string' && keys.includes(k) && moved.has(x) ? moved.get(x) : follow(x, keys)])) : v);
      /** Import every file matching `re` through a module, skipping existing items when deduplicating; `keys` hold datasets' ids. */
      async function importKind(re, moduleName, same, keys = []) {
        const mod = optional(moduleName);
        const out = [];
        if (!mod) return out;
        const have = options.dedupe ? await mod.list() : [];
        for (const [path, bytes] of Object.entries(entries)) {
          if (!re.test(path)) continue;
          try {
            const text = zip.text(bytes);
            if (options.dedupe) { const obj = JSON.parse(text); if (have.some((item) => same(item, obj))) { existing++; continue; } }
            out.push(await mod.importJson(moved.size && keys.length ? JSON.stringify(follow(JSON.parse(text), keys)) : text));
          } catch (err) { skipped.push(path + ': ' + ((err && err.message) || err)); }
        }
        return out;
      }
      // The scripts before the flows that run them.
      const scripts = [];
      for (const [path, bytes] of Object.entries(entries)) {
        if (!/^scripts\/[^/]+\.script\.json$/i.test(path)) continue;
        try {
          const text = zip.text(bytes); const record = await importScript(text, !!options.dedupe);
          if (record) { scripts.push(record); const was = JSON.parse(text).id; if (was && was !== record.id) moved.set(was, record.id); } else existing++;
        } catch (err) { skipped.push(path + ': ' + ((err && err.message) || err)); }
      }
      // Charts first: dashboards and notebooks refer to them and to datasets by name.
      const charts = await importKind(/\.viz\.json$/i, 'viz/charts', (c, obj) => c.name === obj.name && c.kind === obj.kind && c.datasetName === obj.datasetName);
      const documents = await importKind(/\.doc\.json$/i, 'docgen/documents', (d, obj) => d.name === obj.name);
      const dashboards = await importKind(/\.dash\.json$/i, 'viz/dashboards', (d, obj) => d.name === obj.name);
      const notebooks = await importKind(/\.nb\.json$/i, 'analysis/notebooks', (n, obj) => n.name === obj.name);
      const flows = await importKind(/\.flow\.json$/i, 'data/flows', (f, obj) => f.name === obj.name, ['datasetId', 'from', 'to', 'dataset', 'scriptId']);
      // A list names its datasets by their ids, which a dataset keeps when it comes in where the id is free.
      const lists = await importKind(/\.list\.json$/i, 'data/lists', (l, obj) => l.name === obj.name && l.datasetId === obj.datasetId, ['datasetId']);
      return { manifest, imported, replaced, skipped, charts, documents, dashboards, notebooks, scripts, lists, flows, existing };
    }

    /**
     * Restore a backup (everything is added) or a bundle (what already exists is skipped, unless it is among
     * `replaceIds`). Takes a source or the result of inspect().
     * @param {Blob|ArrayBuffer|Uint8Array|{entries: Record<string, Uint8Array>, manifest: any}} source
     * @param {{replaceIds?: string[]}} [options]
     */
    async function restore(source, options = {}) {
      const opened = source && /** @type {any} */ (source).entries ? /** @type {any} */ (source) : await inspect(/** @type {any} */ (source));
      const { entries, manifest } = opened;
      // Another ZIP would be read as an empty backup, whose answer is that everything is here already.
      if (!manifest && !Object.keys(entries).some(isWorkspaceFile)) throw new Error(D.t('datasets.restore.notours'));
      if (manifest && manifest.kind === 'bundle') {
        const existing = new Set((await datasets.list('all')).map((m) => m.id));
        const received = { name: manifest.name || '', author: manifest.author || '', message: manifest.message || '' };
        return restoreEntries(entries, { skipIds: existing, dedupe: true, replaceIds: new Set(options.replaceIds || []), received });
      }
      const res = await restoreEntries(entries);
      // A backup brings its national package back (data/country); one from before the packages keeps the package in effect.
      const country = D.require('data/country');
      if (manifest && typeof manifest.package === 'string' && country.of(manifest.package) && manifest.package !== country.current()) await country.set(manifest.package);
      if (manifest && typeof manifest.state === 'string' && country.states().some((/** @type {any} */ s) => s.code === manifest.state)) await country.setState(manifest.state);
      if (manifest && manifest.rulesets && typeof manifest.rulesets === 'object') await D.require('data/ruleset-choice').restore(manifest.rulesets);
      return Object.assign(res, { package: country.current() });
    }

    // ---- portable folder ----
    // The folder can be a shared one, or synchronised, so that another computer writes the same files (P-2347). What this app last wrote or
    // read there is remembered by path: a file that is another now is never written over nor taken away, but told as a clash to choose in.
    /** @typedef {{path: string, id: string, name: string, mark: string, sig: string, modified: number}} FolderClash */
    const fs = { clashes: /** @type {FolderClash[]} */ ([]), others: 0, lastSync: null, timer: 0, unsubscribe: null, enabled: false, busy: false, error: '', listeners: new Set() };
    function onFolder(fn) { fs.listeners.add(fn); return () => fs.listeners.delete(fn); }
    function folderStatus() { return { enabled: fs.enabled, lastSync: fs.lastSync, busy: fs.busy, error: fs.error, clashes: fs.clashes.slice(), others: fs.others }; }
    function emitFolder() { for (const fn of Array.from(fs.listeners)) { try { fn(folderStatus()); } catch (err) { console.error(err); } } }

    /** What the content of a file is known by: of the small ones without the app's version, which says nothing of what the person made. @param {string} path @param {Uint8Array|string} data @returns {Promise<string>} */
    async function sigOf(path, data) {
      if (/\.json$/i.test(path)) { try { const o = JSON.parse(typeof data === 'string' ? data : zip.text(data)); delete o.version; return await digest.sha256Hex(new TextEncoder().encode(JSON.stringify(o))); } catch (_err) { /* no such file: as it is */ } }
      return digest.sha256Hex(typeof data === 'string' ? new TextEncoder().encode(data) : data);
    }
    /** What lies at a path when it is another than what was last written or read there; null when it is not, or there is nothing. @param {string} path @param {any} look @param {any} known */
    async function otherThan(path, look, known) {
      if (!look || (known && known.mark && known.mark === look.mark)) return null;
      const sig = await sigOf(path, await look.bytes());
      if (known && known.sig === sig) { known.mark = look.mark; return null; }
      return { mark: look.mark, sig, modified: look.modified };
    }
    /** One at a time over all tabs does something with the folder, with what is known of its files, which is kept also when it fails. @template T @param {(known: Record<string, {mark: string, sig: string, at?: string}>) => Promise<T>} work @returns {Promise<T>} */
    const withFolder = (work) => sync.withLock('portable-folder', async () => {
      const known = (await idb.getSetting(folder.KNOWN, null)) || {};
      fs.busy = true; emitFolder();
      try { const got = await work(known); fs.error = ''; return got; }
      catch (err) { fs.error = (err && err.message) || String(err); throw err; }
      finally { await idb.setSetting(folder.KNOWN, known).catch((err) => D.log('folder', 'what lies in the folder was not kept', err)); fs.busy = false; emitFolder(); }
    });
    /** The manifest that lies in the folder, or null. @param {any} root */
    async function manifestIn(root) { try { const look = await folder.stat(root, MANIFEST); return look ? JSON.parse(zip.text(await look.bytes())) : null; } catch (err) { D.log('folder', 'the list in the folder was not read', err); return null; } }

    /**
     * Write the workspace into a folder, the trash too (the folder is where the workspace lies, see the dataset tree). Datasets
     * unchanged since the last write are skipped unless `force`; files of datasets removed for good, of charts, dashboards,
     * templates and notebooks are deleted. A file that another computer has written or changed there since is left as it is: one of the
     * workspace's own is a clash (`clashes`, settleFolder), and the rest are counted (`others`) and stay in the list of what the folder holds.
     * @param {any} root directory handle
     * @param {{force?: boolean}} [options]
     * @returns {Promise<{written: number, removed: number, datasets: number, clashes: FolderClash[], others: number}>}
     */
    async function saveToFolder(root, options = {}) {
      if (!root) throw new Error(D.t('folder.err.none'));
      return withFolder((known) => saveAll(root, known, options));
    }
    async function saveAll(/** @type {any} */ root, /** @type {Record<string, any>} */ known, /** @type {{force?: boolean}} */ options) {
      const list = await datasets.list('all'); const was = await manifestIn(root);
      const listed = new Map(((was && was.datasets) || []).map((/** @type {any} */ e) => [e.file, e]));
      let written = 0; let removed = 0; const clashes = /** @type {FolderClash[]} */ ([]);
      /** Write one file, unless it is there already or another lies in its place. @param {string} path @param {any} item @param {boolean} fresh @param {() => Promise<Uint8Array>} bytesOf */
      const put = async (path, item, fresh, bytesOf) => {
        const clash = (/** @type {any} */ o) => { clashes.push(Object.assign({ path, id: item.id || '', name: item.name || path }, o)); };
        const look = await folder.stat(root, path); const other = await otherThan(path, look, known[path]);
        if (look && !other && fresh) return;
        const bytes = await bytesOf(); const sig = await sigOf(path, bytes);
        if (other && other.sig !== sig) { clash(other); return; }
        if (look && !options.force && (other || known[path].sig === sig)) { known[path] = { mark: look.mark, sig, at: item.updatedAt }; return; }
        let there = /** @type {any} */ (null); const had = other ? { mark: other.mark, sig } : known[path];
        // Asked once more when the new file is written and is to take the place of the one there.
        const mark = await folder.writeFile(root, path, bytes, { before: async (now) => { there = await otherThan(path, now, had); if (there) throw Object.assign(new Error('changed'), { code: 'changed' }); } }).catch((err) => { if (!there) throw err; return ''; });
        if (there) { clash(there); return; }
        known[path] = { mark, sig, at: item.updatedAt }; written += path.startsWith('datasets/') ? 1 : 0;
      };
      for (const meta of list) {
        const path = `datasets/${meta.id}.sqlite`; const e = listed.get(path);
        // From before what lies in the folder was remembered: the folder's own list says that it is this very state of it.
        if (!known[path] && e && e.updatedAt === datasets.changedAt(meta)) { const look = await folder.stat(root, path); if (look) known[path] = { mark: look.mark, sig: await sigOf(path, await look.bytes()), at: datasets.changedAt(meta) }; }
        await put(path, Object.assign({}, meta, { updatedAt: datasets.changedAt(meta) }), !options.force && !!known[path] && known[path].at === datasets.changedAt(meta), async () => new Uint8Array(await datasets.exportBytes(meta.id)));
      }
      const { files } = await collect({ datasetIds: [], trash: true }); const own = JSON.parse(String(files[MANIFEST]));
      const names = new Map(LISTS.flatMap((key) => (own[key] || []).map((/** @type {any} */ e) => [e.file, e])));
      for (const [path, data] of Object.entries(files)) if (path !== MANIFEST) await put(path, { name: (names.get(path) || JSON.parse(String(data))).name }, false, async () => new TextEncoder().encode(String(data)));
      // What is no longer here is taken away, when it is the file that was written or read: one that another computer has made or changed stays.
      const mine = new Set(Object.keys(files).concat(list.map((m) => `datasets/${m.id}.sqlite`))); const left = new Set();
      for (const prefix of ['datasets/'].concat(PREFIXES)) {
        for (const path of await folder.listFiles(root, prefix)) {
          if (mine.has(path) || (prefix === 'datasets/' && !isWorkspaceFile(path))) continue;
          if (!known[path] || (await otherThan(path, await folder.stat(root, path), known[path]))) { left.add(path); continue; }
          await folder.removeFile(root, path); delete known[path]; removed++;
        }
      }
      for (const path of Object.keys(known)) if (!mine.has(path) && !left.has(path)) delete known[path];
      // The list of what the folder holds: with what the others have in it, and of a file that was left as it was what they said of it.
      const kept = new Set(clashes.map((c) => c.path).concat(Array.from(left)));
      for (const key of LISTS) {
        const theirs = ((was && Array.isArray(was[key]) && was[key]) || []).filter((/** @type {any} */ e) => e && kept.has(e.file)); const said = new Set(theirs.map((/** @type {any} */ e) => e.file));
        own[key] = (own[key] || []).filter((/** @type {any} */ e) => !said.has(e.file)).concat(theirs);
      }
      await folder.writeFile(root, MANIFEST, JSON.stringify(own, null, 2));
      fs.clashes = clashes; fs.others = left.size; fs.lastSync = new Date().toISOString();
      return { written, removed, datasets: list.length, clashes, others: left.size };
    }

    /**
     * The choice for files that another computer has written in the folder: 'mine' writes what is here over the file asked about, 'theirs'
     * takes the file's content here (a dataset's own is kept as a version first), and 'both' takes the file in as a new one and writes what
     * is here in its place. Those without a choice stay as they are. Then the folder is saved, and a file written once more is asked about again.
     * @param {any} root @param {Record<string, 'mine'|'theirs'|'both'>} choices by path
     */
    async function settleFolder(root, choices) {
      if (!root) throw new Error(D.t('folder.err.none'));
      return withFolder(async (known) => {
        for (const c of fs.clashes.slice()) {
          const choice = choices[c.path]; if (!choice) continue;
          let seen = { mark: c.mark, sig: c.sig };
          if (choice !== 'mine') {
            const look = await folder.stat(root, c.path);
            if (look) {
              const bytes = await look.bytes(); seen = { mark: look.mark, sig: await sigOf(c.path, bytes) };
              if (c.path.startsWith('datasets/')) {
                if (choice === 'both') await datasets.importBytes(bytes, { name: D.t('folder.clash.name', { name: c.name, folder: root.name }) }, { write: true });
                else {
                  const got = await restoreEntries({ [c.path]: bytes }, { replaceIds: new Set([c.id]), received: { name: root.name } });
                  if (got.skipped.length) throw new Error(got.skipped.join('\n'));
                  known[c.path] = Object.assign({ at: datasets.changedAt(await datasets.get(c.id)) }, seen); continue;
                }
              } else await takeSmall(c.path, bytes, choice === 'theirs');
            }
          }
          known[c.path] = seen;
        }
        return saveAll(root, known, {});
      });
    }
    /** A list, a script or a flow out of the folder: as a new one, or in the place of the one with its id here, which comes back when the file cannot be read. @param {string} path @param {Uint8Array} bytes @param {boolean} instead */
    async function takeSmall(path, bytes, instead) {
      const id = /([^/]+)\.[a-z]+\.json$/i.exec(path)[1]; const kind = path.split('/')[0]; const own = String((await collect({ datasetIds: [], trash: true })).files[path] || '');
      const drop = { lists: () => D.require('data/lists').remove(id), scripts: () => idb.deleteScript(id), flows: () => D.require('data/flows').remove(id), charts: () => D.require('viz/charts').remove(id), documents: () => D.require('docgen/documents').remove(id), dashboards: () => D.require('viz/dashboards').remove(id), notebooks: () => D.require('analysis/notebooks').remove(id) }[kind];
      const take = async (/** @type {string} */ text) => { const got = await restoreEntries({ [path]: new TextEncoder().encode(text) }); if (got.skipped.length) throw new Error(got.skipped.join('\n')); };
      const obj = JSON.parse(zip.text(bytes));
      if (!instead) { delete obj.id; await take(JSON.stringify(Object.assign(obj, obj.name ? { name: D.t('folder.clash.name', { name: obj.name, folder: D.t('folder.title') }) } : {}))); return; }
      await drop();
      try { await take(JSON.stringify(Object.assign(obj, { id }))); } catch (err) { if (own) await take(own); throw err; }
    }

    /** Read a folder written by saveToFolder; datasets and objects already present are skipped. */
    async function loadFromFolder(root) {
      if (!root) throw new Error(D.t('folder.err.none'));
      return withFolder(async (known) => {
        /** @type {Record<string, Uint8Array>} */
        const entries = {}; const marks = new Map();
        for (const path of await folder.listFiles(root)) {
          if (!isWorkspaceFile(path)) continue;
          const look = await folder.stat(root, path); entries[path] = look ? await look.bytes() : await folder.readFile(root, path);
          if (look) marks.set(path, look.mark);
        }
        const small = async () => new Set(Object.keys((await collect({ datasetIds: [], trash: true })).files));
        const had = await small(); const existing = new Set((await datasets.list('all')).map((m) => m.id));
        const res = await restoreEntries(entries, { skipIds: existing, dedupe: true });
        // Only what came in from its file is known to be here: another one here with the same name in the folder is still a clash.
        const now = await small(); const came = new Map(res.imported.map((m) => [`datasets/${m.id}.sqlite`, datasets.changedAt(m)]));
        for (const [path, mark] of marks) {
          if (path === MANIFEST || !(came.has(path) || (now.has(path) && !had.has(path)))) continue;
          known[path] = { mark, sig: await sigOf(path, entries[path]), at: came.get(path) };
        }
        fs.others = 0;
        return res;
      });
    }

    /** Save to the remembered folder shortly after datasets change; needs an already granted permission. */
    function setAutoSave(enabled) {
      fs.enabled = !!enabled;
      if (!fs.enabled) fs.clashes = [];
      if (fs.unsubscribe) { fs.unsubscribe(); fs.unsubscribe = null; }
      clearTimeout(fs.timer);
      if (fs.enabled) {
        fs.unsubscribe = datasets.subscribe((type) => {
          if (!['saved', 'created', 'deleted', 'trashed', 'restored'].includes(type)) return;
          clearTimeout(fs.timer);
          fs.timer = setTimeout(() => autoSaveNow().catch((err) => D.log('folder', 'autosave failed', err)), AUTOSAVE_DELAY);
        });
      }
      emitFolder();
    }
    async function autoSaveNow() {
      const root = await folder.current();
      if (!root) return null;
      if ((await folder.permission(root)) !== 'granted') return null;
      return saveToFolder(root);
    }
    /** At start-up: resume auto-save when it was on. Writes wait until the browser grants access again. */
    async function initFolder() {
      if (!folder.supported()) return false;
      if (!(await idb.getSetting(AUTOSAVE_SETTING, false))) return false;
      setAutoSave(true);
      return true;
    }
    async function setAutoSaveSetting(enabled) { await idb.setSetting(AUTOSAVE_SETTING, !!enabled); setAutoSave(enabled); }
    async function autoSaveSetting() { return !!(await idb.getSetting(AUTOSAVE_SETTING, false)); }

    // ---- GitHub ----
    const GITHUB_SETTING = 'github.sync';
    /** Repository, branch and folder for GitHub sync, with the times of the last push and pull. */
    async function githubConfig() { return githubOf(await idb.getSetting(GITHUB_SETTING, null)); }
    const githubOf = (/** @type {any} */ v) => Object.assign({ repo: '', branch: 'main', path: 'dataspatium', lastPush: null, lastPull: null, lastCommit: null }, v || {});
    /** @param {Record<string, any>} patch */
    async function setGithubConfig(patch) {
      return idb.changeSetting(GITHUB_SETTING, null, (was) => Object.assign(githubOf(was), patch));
    }
    async function githubTarget(token, fetchImpl) {
      const cfg = await githubConfig();
      const repo = github.parseRepo(cfg.repo);
      if (!repo) throw new Error(D.t('github.err.repo'));
      if (!token) throw new Error(D.t('github.err.notoken'));
      return { cfg, target: Object.assign({}, repo, { branch: cfg.branch || 'main', path: cfg.path, token, fetch: fetchImpl }) };
    }

    /**
     * Commit the whole workspace (datasets, charts, dashboards, templates, notebooks, scripts) to the repository.
     * @param {{token: string, message?: string, author?: string, fetch?: Function}} options `author`: the sender's name, as the person let it leave
     */
    async function pushToGitHub(options) {
      const { target } = await githubTarget(options.token, options.fetch);
      const { files } = await collect({ kind: 'workspace-backup', extra: { author: String(options.author || '') } });
      const res = await github.push(target, files, options.message || D.t('github.commit.default'), { managed: isWorkspaceFile, volatile: (p) => p === MANIFEST });
      await setGithubConfig({ lastPush: new Date().toISOString(), lastCommit: res.commit || (await githubConfig()).lastCommit });
      return Object.assign({ url: github.webUrl(target, res.commit) }, res);
    }

    /**
     * Download the workspace files from the repository (nothing changes here yet); restore them with restore().
     * @param {{token: string, fetch?: Function}} options
     * @returns {Promise<{entries: Record<string, Uint8Array>, manifest: any, existing: Array<{id: string, name: string, local: string}>, commit: string}>}
     */
    async function fetchFromGitHub(options) {
      const { target } = await githubTarget(options.token, options.fetch);
      const { commit, files } = await github.pull(target, { wanted: isWorkspaceFile });
      if (!files[MANIFEST]) throw new Error(D.t('github.err.empty.folder'));
      const manifest = JSON.parse(zip.text(files[MANIFEST]));
      return { entries: files, manifest, existing: await existingIn(files, manifest), commit };
    }

    /**
     * Add what fetchFromGitHub() found: what exists here is skipped, unless it is among `replaceIds`.
     * @param {{entries: Record<string, Uint8Array>, manifest: any, commit: string}} fetched
     * @param {{replaceIds?: string[]}} [options]
     */
    async function restoreFromGitHub(fetched, options = {}) {
      const existing = new Set((await datasets.list('all')).map((m) => m.id));
      const cfg = await githubConfig();
      const res = await restoreEntries(fetched.entries, { skipIds: existing, dedupe: true, replaceIds: new Set(options.replaceIds || []), received: { name: cfg.repo, author: (fetched.manifest && fetched.manifest.author) || '' } });
      await setGithubConfig({ lastPull: new Date().toISOString(), lastCommit: fetched.commit });
      return res;
    }

    return { importScript, backup, bundle, bundleExtras, inspect, restore, restoreEntries, collect, saveToFolder, loadFromFolder, settleFolder, setAutoSave, setAutoSaveSetting, autoSaveSetting, initFolder, folderStatus, onFolder, markBackedUp, isBackupDue, backupStatus, setRemindDays, githubConfig, setGithubConfig, pushToGitHub, fetchFromGitHub, restoreFromGitHub, isWorkspaceFile, MANIFEST, AUTOSAVE_SETTING };
  });
})();
