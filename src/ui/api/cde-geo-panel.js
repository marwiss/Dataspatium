// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Projektets geodata in an OpenCDE source's view (ui/api/opencde-view), shown when the server has Dataregium's geodata module
 * (`extensions.geo`) and the user is signed in. *Öppna som geodatakälla* makes the chosen project's layers a geodata source of their
 * own, which signs in through this source (api/families/opencde-geo). On a server without the OpenCDE module the files come in through
 * the module's own way in (`extensions.geo.files`): the card lists them with how their reading went, *Ladda upp till CDE:ns geodata*
 * sends a dataset as a GeoPackage or GeoJSON copy that has been through the review before sharing (ui/share/review), or its original
 * GeoPackage or GeoJSON file after the warning, as a new file or as a file's next version, and *Ta bort* removes a file while it is as
 * it was listed. A server without the projects of the BCF API lists the user's projects from `extensions.geo.projects_url` (Dataregium
 * F222 a); one that does not offer the list, or whose list cannot be read, gets a field for the project's id.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/api/cde-geo-panel', ['ui/base', 'ui/basic', 'ui/overlays', 'api/families/opencde', 'api/families/opencde-geo', 'data/datasets', 'data/dataset-files', 'viz/leaflet', 'platform/tier'], (base, basic, overlays, opencde, cdeGeo, datasets, dsFiles, leaflet, tier) => {
    const { h, t, i18n, replace } = base;
    const ENDING = /\.(gpkg|geojson)$/i;
    const STATES = ['waiting', 'running', 'done', 'failed'];

    /** @param {{connector: any, ctx?: any, log?: Function, onConnector?: Function}} api */
    function create(api) {
      const { connector } = api;
      const s = { caps: null, projectId: '', projectName: '', listed: false, ownProject: '', ownName: '', geoProjects: null, files: null, busy: '', error: '', done: '', state: '', datasetId: '', what: 'gpkg', originals: new Map() };
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-cdegeo-panel': '' });
      el.hidden = true;
      const log = (msg, kind) => { if (api.log) api.log(msg, kind || 'ok'); };
      const fail = (err) => { s.error = String((err && err.message) || err); log(`${connector.name}: ${s.error}`, 'error'); };
      /** The project: the one chosen in the view, or the id typed here on a server without the BCF API's projects. */
      const project = () => (s.listed ? s.projectId : s.ownProject.trim());
      const shown = () => !!s.caps && !!cdeGeo.geoOf(s.caps) && opencde.signedIn(connector) && tier.shows('source.geodata');
      /** The datasets that can go: tables and plans of the workspace. */
      /** Which tables have a geometry to send, by the version of the table that was read. @type {Map<string, {at: string, yes: boolean}>} */
      const placed = new Map();
      /** The plans, and the tables that have a geometry or coordinates; a table not read yet is read, and the list drawn again (J127). */
      const candidates = () => ((api.ctx && api.ctx.store && api.ctx.store.get().datasets) || []).filter((d) => {
        if (d.kind === 'plan') return true;
        if (d.kind && d.kind !== 'table') return false;
        const at = String(d.updatedAt || ''); const had = placed.get(d.id);
        if (!had || had.at !== at) {
          placed.set(d.id, { at, yes: !!(had && had.yes) });
          datasets.columns(d.id).then((columns) => { const now = placed.get(d.id); if (now && now.at === at && now.yes !== leaflet.mapDefault(columns)) { now.yes = !now.yes; render(); } }, (err) => D.log('cde-geo', 'columns', err));
        }
        return /** @type {any} */ (placed.get(d.id)).yes;
      });
      const dataset = () => candidates().find((d) => d.id === s.datasetId) || null;

      /** Another project: what was read or said of the one before goes, and a reading of it still under way is not waited for (P-2239). */
      function leave() { s.files = null; s.done = ''; s.error = ''; if (s.busy === 'files' || s.busy === 'source') s.busy = ''; }
      /**
       * What the view knows: the capabilities, and the project chosen there (`listed` when the view has the BCF API's projects).
       * @param {{caps?: any, projectId?: string, projectName?: string, listed?: boolean}} o
       */
      function update(o) {
        const before = project();
        Object.assign(s, o);
        if (project() !== before) leave();
        render();
      }

      async function openSource() {
        if (s.busy || !project()) return;
        const id = project(); s.busy = 'source'; s.error = ''; render();
        try {
          const r = await cdeGeo.addSource(connector, { project_id: id, name: s.listed ? s.projectName : s.ownName }, s.caps);
          log(t(r.created ? 'cdegeo.source.added' : 'cdegeo.source.again', { name: r.connector.name }));
          if (r.discoveryError) log(`${r.connector.name}: ${r.discoveryError}`, 'warn');
          if (api.onConnector) api.onConnector(r.connector);
        } catch (err) { if (project() === id) fail(err); }
        if (project() === id) { s.busy = ''; render(); }
      }
      /** How it went in a project that is no longer the chosen one is told as a message, not under the one chosen now. @param {string} id */
      function elsewhere(id) { const said = s.error || s.done; if (project() === id || !said) return; overlays.toast.show(said, { kind: s.error ? 'error' : 'ok' }); s.error = ''; s.done = ''; }
      /** How many times the files have been read: only the last one begun is shown. */ let reading = 0;
      /** The project's files with their latest version. @param {{quiet?: boolean}} [options] */
      async function loadFiles(options = {}) {
        if (!project() || (s.busy && !options.quiet)) return;
        const id = project(); const turn = ++reading;
        if (!options.quiet) { s.busy = 'files'; s.error = ''; render(); }
        let files = null; let fault = null;
        try { files = await cdeGeo.listFiles(connector, id); } catch (err) { fault = err; }
        if (project() !== id || turn !== reading) return;
        s.files = files; if (fault) fail(fault);
        if (!options.quiet) s.busy = '';
        render();
      }
      /** The dataset's original GeoPackage or GeoJSON file, read once per dataset. @param {string} id */
      async function originalsOf(id) {
        if (s.originals.has(id)) return s.originals.get(id);
        let list = [];
        try { list = (await dsFiles.list(id)).filter((f) => dsFiles.ORIGINAL_KINDS.includes(f.kind) && ENDING.test(f.name)); } catch (err) { D.log('cde-geo', 'originals', err); }
        s.originals.set(id, list);
        return list;
      }
      /** The file that goes for the dataset to the project `id`: a reviewed copy in the chosen format, or the original after the warning; null when cancelled. */
      async function fileFor(d, id) {
        const review = await D.ensure(['share'], () => D.require('ui/share/review'));
        if (s.what === 'original') {
          const orig = (await originalsOf(d.id))[0];
          if (!orig) throw new Error(t('cdegeo.err.original', { name: d.name }));
          if (!(await review.warn(api.ctx, [d.id], { server: connector.id }))) return null;
          const got = await dsFiles.read(d.id, orig.name, orig.kind);
          if (!got) throw new Error(t('cdegeo.err.original', { name: d.name }));
          return { bytes: got.bytes, name: orig.name };
        }
        if (d.kind !== 'plan' && !leaflet.mapDefault(await datasets.columns(d.id))) throw new Error(t('cdegeo.err.geometry', { name: d.name }));
        const reviewed = await review.review(api.ctx, [d.id], { to: { kind: `geo:${connector.id}:${id}` }, server: connector.id });
        if (!reviewed) return null;
        const note = review.summary(reviewed.transform);
        if (note) log(note, 'info');
        const out = await D.require('data/share-scan').exportCopy(await datasets.get(d.id), s.what, reviewed.transform[d.id] || {});
        return { bytes: new Uint8Array(await out.blob.arrayBuffer()), name: out.filename };
      }
      /**
       * Send the chosen dataset: a new file, or with `target` that file's next version (of the same type). Followed until the server has
       * read it or says why not. @param {any} [target] a file of the list
       */
      async function send(target) {
        const d = dataset();
        if (!d || s.busy || !project()) return false;
        s.busy = target ? 'version:' + target.file_id : 'upload'; s.error = ''; s.done = ''; s.state = ''; render();
        // The project the file was reviewed for is the one it goes to, whatever is chosen meanwhile.
        const id = project(); let ok = false;
        try {
          const picked = await fileFor(d, id);
          if (picked) {
            const ending = (name) => String(name || '').toLowerCase().split('.').pop();
            if (target && ending(target.name) !== ending(picked.name)) throw new Error(t('cdegeo.err.sametype', { name: target.name }));
            const res = await cdeGeo.upload(connector, id, { bytes: picked.bytes, name: picked.name, fileId: target ? target.file_id : null, onState: (v) => { s.state = String((v && v.state) || ''); renderState(); } });
            const v = res.version || {};
            if (v.state === 'failed') s.error = t('cdegeo.upload.failed', { name: picked.name, error: v.error || '' });
            else {
              const layers = Array.isArray(v.layers) ? v.layers : [];
              s.done = t('cdegeo.upload.done', { name: picked.name, version: res.versionIndex, layers: i18n.formatNumber(layers.length), features: i18n.formatNumber(layers.reduce((n, l) => n + (Number(l.features) || 0), 0)) });
              ok = true;
            }
            log(s.error || s.done, s.error ? 'error' : 'ok');
            // Sharing is part of the dataset's history, as with the other ways out.
            try { await datasets.appendLog(await datasets.ensureOpen(d.id), 'shared', { name: t('cdegeo.upload.log', { host: opencde.hostOf(connector.baseUrl) }) }); datasets.scheduleSave(d.id); } catch (err) { D.log('cde-geo', err); }
            await loadFiles({ quiet: true });
          }
        } catch (err) { fail(err); }
        s.busy = ''; s.state = ''; elsewhere(id); render();
        return ok;
      }
      /** Remove a file, after a question, only while it is as listed (If-Match). @param {any} file @param {{confirmed?: boolean}} [options] */
      async function remove(file, options = {}) {
        if (!file || s.busy) return false;
        const id = project();
        if (!options.confirmed && !(await overlays.dialog.confirm(t('cdegeo.remove.confirm', { name: file.name }), { danger: true, okLabel: t('common.delete') }))) return false;
        s.busy = 'remove:' + file.file_id; s.error = ''; s.done = ''; render();
        let ok = false;
        try { await cdeGeo.deleteFile(connector, id, file); s.done = t('cdegeo.remove.done', { name: file.name }); log(s.done); ok = true; } catch (err) { fail(err); }
        s.busy = ''; elsewhere(id); render();
        await loadFiles({ quiet: true });
        return ok;
      }

      let stateEl = null;
      function renderState() {
        if (!stateEl) return;
        replace(stateEl, s.busy.startsWith('upload') || s.busy.startsWith('version:') ? h('dm-progress', { indeterminate: true, label: s.state ? t('cdegeo.state.' + (STATES.includes(s.state) ? s.state : 'waiting')) : t('cdegeo.upload.sending') }) : null);
      }
      function fileRow(f) {
        const v = f.latest || {};
        const state = STATES.includes(v.state) ? v.state : 'waiting';
        const layers = Array.isArray(v.layers) ? v.layers : [];
        const facts = [t('cdegeo.file.version', { n: v.version_index || '?' }), v.size_in_bytes ? i18n.formatBytes(Number(v.size_in_bytes)) : '', state === 'done' ? t('cdegeo.file.layers', { n: i18n.formatNumber(layers.length) }) : '', state === 'failed' && v.error ? String(v.error) : ''].filter(Boolean).join(' · ');
        return h('div', { class: 'dm-row', 'data-cdegeo-file': String(f.file_id) },
          h('span', { class: 'dm-grow dm-truncate' }, h('span', { text: String(f.name || '') }), h('span', { class: 'dm-help dm-xs', text: ' ' + facts })),
          h('dm-badge', { kind: state === 'done' ? 'ok' : state === 'failed' ? 'error' : 'warn', 'data-cdegeo-state': state, text: t('cdegeo.state.' + state) }),
          basic.button({ label: t('cdegeo.file.version.new'), icon: 'upload', size: 'sm', loading: s.busy === 'version:' + f.file_id, disabled: !dataset(), title: t('cdegeo.file.version.new.hint'), 'data-cdegeo-new-version': String(f.file_id), onClick: () => send(f) }),
          basic.button({ label: t('common.delete'), icon: 'trash-2', size: 'sm', variant: 'ghost', loading: s.busy === 'remove:' + f.file_id, title: t('cdegeo.remove.hint'), 'data-cdegeo-remove': String(f.file_id), onClick: () => remove(f) }));
      }
      function uploadPart() {
        const list = candidates();
        if (!list.some((d) => d.id === s.datasetId)) s.datasetId = list[0] ? list[0].id : '';
        const d = dataset();
        const ds = /** @type {any} */ (h('dm-select', { label: t('cdegeo.upload.dataset'), 'data-cdegeo-dataset': '' }));
        ds.options = list.map((x) => ({ value: x.id, label: x.name }));
        ds.value = s.datasetId;
        ds.addEventListener('change', () => { s.datasetId = ds.value; s.what = s.what === 'original' ? 'gpkg' : s.what; render(); });
        const originals = d && s.originals.has(d.id) ? s.originals.get(d.id) : null;
        if (d && !originals) originalsOf(d.id).then(() => render());
        const what = /** @type {any} */ (h('dm-select', { label: t('cdegeo.upload.what'), 'data-cdegeo-what': '' }));
        what.options = [{ value: 'gpkg', label: t('cdegeo.upload.gpkg') }, { value: 'geojson', label: t('cdegeo.upload.geojson') }].concat(originals && originals.length ? [{ value: 'original', label: t('cdegeo.upload.original', { name: originals[0].name }) }] : []);
        if (s.what === 'original' && !(originals && originals.length)) s.what = 'gpkg';
        what.value = s.what;
        what.addEventListener('change', () => { s.what = what.value; });
        stateEl = h('div', { 'data-cdegeo-progress': '' });
        const max = cdeGeo.maxFileBytes(s.caps);
        return h('div', { class: 'dm-stack-sm' },
          list.length ? h('div', { class: 'dm-row-wrap' }, ds, what) : h('p', { class: 'dm-help dm-small', text: t('cdegeo.upload.none') }),
          h('p', { class: 'dm-help dm-xs', text: t('cdegeo.upload.hint', { max: max ? i18n.formatBytes(max) : '–' }) }),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('cdegeo.upload'), icon: 'upload', size: 'sm', loading: s.busy === 'upload', disabled: !d || !project(), title: t('cdegeo.upload.hint.button'), 'data-cdegeo-upload': '', onClick: () => send() })),
          stateEl);
      }
      function render() {
        el.hidden = !shown();
        if (el.hidden) { replace(el); return; }
        const files = cdeGeo.takesFiles(s.caps);
        let idField = null;
        // The module's own list of the user's projects, read once when the card is first shown on such a server.
        if (!s.listed && s.geoProjects === null) {
          s.geoProjects = 'loading';
          cdeGeo.projects(connector, s.caps).then((r) => { s.geoProjects = r ? r.projects : 'none'; }, (err) => { s.geoProjects = 'none'; fail(err); }).then(() => render());
        }
        if (!s.listed && Array.isArray(s.geoProjects)) {
          const list = s.geoProjects;
          if (!list.some((p) => p.project_id === s.ownProject)) { s.ownProject = list.length === 1 ? list[0].project_id : ''; s.ownName = list.length === 1 ? list[0].name : ''; }
          const sel = /** @type {any} */ (h('dm-select', { label: t('cdegeo.project.choose'), 'data-cdegeo-projects': String(list.length) }));
          sel.options = [{ value: '', label: t('cdegeo.project.none') }].concat(list.map((p) => ({ value: p.project_id, label: p.name })));
          sel.value = s.ownProject;
          sel.addEventListener('change', () => { const p = list.find((x) => x.project_id === sel.value); s.ownProject = p ? p.project_id : ''; s.ownName = p ? p.name : ''; leave(); render(); });
          const chosen = list.find((p) => p.project_id === s.ownProject);
          idField = h('div', { class: 'dm-stack-xs' }, list.length ? sel : h('p', { class: 'dm-help dm-small', 'data-cdegeo-noprojects': '', text: t('cdegeo.project.empty') }),
            chosen ? h('p', { class: 'dm-help dm-xs', 'data-cdegeo-project-about': '', text: t('cdegeo.project.about', { layers: i18n.formatNumber(chosen.layers), role: chosen.role ? t('cdegeo.role.' + chosen.role) : '–', last: chosen.lastImportAt ? i18n.formatDateTime(chosen.lastImportAt) : t('cdegeo.project.never') }) }) : null);
        } else if (!s.listed && s.geoProjects !== 'loading') {
          idField = /** @type {any} */ (h('dm-input', { label: t('cdegeo.project.id'), help: t('cdegeo.project.id.help'), 'data-cdegeo-project': '' }));
          idField.value = s.ownProject;
          idField.addEventListener('change', () => { s.ownProject = String(idField.value || ''); leave(); render(); });
        }
        replace(el,
          h('strong', { text: t('cdegeo.title') }),
          h('p', { class: 'dm-help dm-small', text: t(files ? 'cdegeo.hint.files' : 'cdegeo.hint', { host: opencde.hostOf(connector.baseUrl) }) }),
          idField,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('cdegeo.open'), icon: 'map', size: 'sm', loading: s.busy === 'source', disabled: !project(), title: t('cdegeo.open.hint'), 'data-cdegeo-open': '', onClick: openSource }),
            files ? basic.button({ title: t('tip.cde.files'), label: s.files ? t('cdegeo.files.again') : t('cdegeo.files.show'), icon: 'folder-open', size: 'sm', loading: s.busy === 'files', disabled: !project(), 'data-cdegeo-files': '', onClick: () => loadFiles() }) : null),
          files && s.files ? (s.files.length ? h('div', { class: 'dm-stack-xs', 'data-cdegeo-list': String(s.files.length) }, s.files.map(fileRow)) : h('p', { class: 'dm-help dm-small', text: t('cdegeo.files.none') })) : null,
          files ? uploadPart() : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-cdegeo-error': '', text: s.error }) : null,
          s.done ? h('p', { class: 'dm-success', 'data-cdegeo-done': '', text: s.done }) : null);
        renderState();
      }
      return { el, update, render, state: s, openSource, loadFiles, send, remove };
    }
    return { create };
  });
})();
