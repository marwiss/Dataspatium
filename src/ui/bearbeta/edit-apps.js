// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Öppna i FreeCAD, Öppna i Bonsai (PLAN 21, B-91) and Öppna i QGIS (PLAN 22 a, F160 b): a dataset in Bearbeta opened in a program on
 * the computer through the bridge started with --allow-edit (api/bridge editStart): a model in FreeCAD (its BIM workbench,
 * NativeIFC) or in Blender with Bonsai (data/ifc-edit), a plan or map layers as a GeoPackage in QGIS (data/geo-edit). Which programs
 * a dataset offers and what goes out and comes back is the kind's own module (`KINDS`); the following is the same for all. The app
 * follows the edit (GET /edit/<id> every POLL ms while the program is open, POLL_CLOSED ms after) and after each save asks whether
 * the saved file becomes a new version of the dataset, with what the kind's check found (for a model the id check; for a
 * GeoPackage the objects before and after, the rows it never held, changes left in a -wal file) and whether the dataset changed in
 * the app meanwhile, which the new version replaces. A yes is the kind's undoable step (ifc_edited, geo_edited); a proposal to the
 * CDE or GitHub, or a new version of a file in the CDE's geodata, goes afterwards the usual way. The polling asks nothing
 * (`ask: false`): without the consent for databases kept for good it pauses, and Fortsätt följa (the person's click) may ask. The
 * edits live in memory: a new start of the app forgets them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/edit-apps', ['ui/base', 'api/bridge', 'data/datasets', 'data/ifc-edit', 'data/geo-edit'], (base, bridge, datasets, ifcEdit, geoEdit) => {
    const { h, t, i18n } = base;
    const POLL = 2000;
    const POLL_CLOSED = 5000;
    /**
     * The kinds of edit: the module that knows the files, the texts' ending (`.geo` where a GeoPackage's text differs from a
     * model's) and the handbook's section for the question.
     */
    const KINDS = [
      { id: 'model', module: ifcEdit, suffix: '', help: 'cad-bim#öppna-i-freecad-och-bonsai' },
      { id: 'geo', module: geoEdit, suffix: '.geo', help: 'planer#öppna-i-qgis' },
    ];
    /** @type {Map<string, any>} the edits followed, by dataset id */
    const sessions = new Map();
    const listeners = new Set();
    /** Tests set a faster pace. */
    let pace = { open: POLL, closed: POLL_CLOSED };
    const appName = (app) => t('editapp.app.' + app);
    const message = (err) => String((err && err.message) || err);
    /** The kind of edit a dataset has, or null. @param {any} ds */
    const kindOf = (ds) => KINDS.find((k) => k.module.handles(ds)) || null;
    /** A text in the kind's own words when it has them. */
    const tk = (kind, key, params) => t(kind && kind.suffix && i18n.has(key + kind.suffix) ? key + kind.suffix : key, params);

    function notify(datasetId) { for (const fn of Array.from(listeners)) { try { fn(datasetId); } catch (err) { console.error(err); } } }
    // A bridge connected or disconnected changes which buttons show: '*' is every dataset.
    bridge.subscribe(() => notify('*'));
    /** @param {(datasetId: string) => void} fn called with the dataset's id, or '*' for every one @returns {() => void} */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    /** The edit followed for a dataset, or null. @param {string} datasetId */
    function of(datasetId) { return sessions.get(datasetId) || null; }
    /** Which programs the connected bridge can open a file in (nothing is asked of it), or null. */
    function programs() { return bridge.editPrograms(); }

    function schedule(s) {
      clearTimeout(s.timer);
      if (sessions.get(s.datasetId) !== s || s.paused) return;
      s.timer = setTimeout(() => { poll(s).catch((err) => D.log('edit', err)); }, s.state === 'open' ? pace.open : pace.closed);
    }
    function update(s, st) {
      s.state = st.state === 'open' ? 'open' : 'closed';
      s.closedBy = st.closedBy || null;
      s.saves = Number(st.saves) || 0;
      s.mtime = st.mtime || null;
      s.size = Number(st.size) || 0;
    }

    /**
     * One look at the edit. `ask` is false while polling: a consent not kept for good pauses the edit until the person continues.
     * @param {any} s @param {{ask?: boolean}} [options]
     */
    async function poll(s, options = {}) {
      if (sessions.get(s.datasetId) !== s) return;
      const ask = options.ask === true;
      // The inspector is drawn again only when what it shows changed, so that a look every other second leaves it alone.
      const shown = () => [s.state, s.saves, s.paused, s.error].join('|');
      const before = shown();
      try {
        update(s, await bridge.editState(s.id, { ask }));
        s.error = ''; s.paused = false;
      } catch (err) {
        if (err && err.name === 'ConsentError') { s.paused = true; s.error = message(err); notify(s.datasetId); return; }
        // The bridge was restarted and forgot the edit: nothing more to follow.
        if (err && err.status === 404) { forget(s); s.ctx.ui.toast.show(tk(s.kind, 'editapp.gone', { app: appName(s.app) }), { kind: 'warn' }); return; }
        s.error = message(err);
        if (shown() !== before) notify(s.datasetId);
        schedule(s); return;
      }
      if (shown() !== before) notify(s.datasetId);
      if (s.saves > s.handled && !s.asking) await offer(s, { ask });
      schedule(s);
    }

    function forget(s) {
      clearTimeout(s.timer);
      if (sessions.get(s.datasetId) === s) sessions.delete(s.datasetId);
      notify(s.datasetId);
    }

    /**
     * Open the dataset in a program through the bridge and follow the edit.
     * @param {any} ctx shell context @param {any} ds the dataset @param {'freecad'|'bonsai'|'qgis'} app @returns {Promise<any>} the edit
     */
    async function start(ctx, ds, app) {
      const kind = kindOf(ds);
      if (!kind || !kind.module.APPS.includes(app)) throw new Error(t('editapp.err.app'));
      const open = of(ds.id);
      if (open) throw new Error(tk(kind, 'editapp.err.already', { app: appName(open.app) }));
      const out = await kind.module.outgoing(ds.id);
      const st = await bridge.editStart(app, out.name, out.bytes, { styles: out.styles });
      const meta = await datasets.get(ds.id);
      const s = { ctx, kind, out, datasetId: ds.id, name: ds.name, app, id: String(st.id), path: String(st.path || ''), state: 'open', closedBy: null, saves: 0, handled: 0,
        mtime: null, size: 0, asking: false, paused: false, error: '', timer: 0, updatedAt: meta ? meta.updatedAt : null, guarded: out.guarded,
        // The file the program has now: the base of a merge with what changes in the app meanwhile.
        base: out.bytes };
      update(s, st);
      s.handled = s.saves;
      sessions.set(ds.id, s);
      notify(ds.id);
      ctx.ui.toast.show(t('editapp.started', { app: appName(app), name: ds.name }), { kind: 'ok' });
      // A plan changed in the app since its GeoPackage was read goes as the app writes it, so that the change is in QGIS too.
      if (out.stale) ctx.ui.toast.show(t('editapp.geo.stale', { name: ds.name }), { kind: 'info', timeout: 9000 });
      schedule(s);
      return s;
    }

    /**
     * The saved file, and the question whether it becomes a new version: with what the kind's check found and whether the dataset
     * changed in the app since the edit began or the last version taken in. Asked once per save; a no waits for the next save, and
     * Ta in senaste sparningen asks again.
     * @param {any} s @param {{ask?: boolean}} [options] @returns {Promise<boolean>} whether the file became the dataset
     */
    async function offer(s, options = {}) {
      if (s.asking) return false;
      s.asking = true;
      notify(s.datasetId);
      try {
        const file = await bridge.editFile(s.id, { ask: options.ask === true });
        s.handled = Math.max(s.handled, file.saves);
        const found = await s.kind.module.check(s.datasetId, file.bytes, { out: s.out, base: s.base, wal: file.wal });
        const meta = await datasets.get(s.datasetId);
        if (!meta) { forget(s); return false; }
        const warnings = found.warnings.slice();
        const changed = !!(s.updatedAt && meta.updatedAt !== s.updatedAt);
        // Changed in the app meanwhile: a model is merged with the program's save, so that neither side's changes are lost (PLAN 21).
        let merged = null;
        if (changed && s.kind.module.mergeWith && s.base) {
          try { merged = await s.kind.module.mergeWith(s.datasetId, s.base, file.bytes); } catch (err) { D.log('edit', 'the merge with the app\'s changes failed', err); merged = { ok: false, conflicts: [], failed: String((err && err.message) || err) }; }
        }
        if (merged && merged.ok) warnings.unshift(t('editapp.merge.ok', { name: meta.name, app: appName(s.app) }) + (merged.aligned ? ' ' + t('editapp.merge.aligned', { n: i18n.formatNumber(merged.aligned.paired) }) : ''));
        else if (merged) warnings.unshift(t(merged.conflicts.length ? 'editapp.merge.conflicts' : 'editapp.merge.failed', { name: meta.name, n: merged.conflicts.length }));
        else if (changed) warnings.unshift(tk(s.kind, 'editapp.warn.changed', { name: meta.name }));
        const when = file.mtime ? i18n.formatDateTime(file.mtime) : '–';
        const counts = found.after !== undefined ? { after: i18n.formatNumber(found.after), before: i18n.formatNumber(found.before) } : {};
        const lead = tk(s.kind, 'editapp.ask.text', Object.assign({ app: appName(s.app), n: file.saves, size: i18n.formatBytes(file.size), when, name: meta.name }, counts));
        const yes = await s.ctx.ui.dialog.open({
          title: t('editapp.ask.title', { app: appName(s.app) }), help: s.kind.help,
          body: h('div', { class: 'dm-stack-sm', 'data-edit-question': '' },
            h('p', { text: lead }),
            warnings.length ? h('div', { class: 'dm-stack-xs', 'data-edit-warnings': '' }, warnings.map((w) => h('p', { class: 'dm-warn dm-small', text: w }))) : null,
            h('p', { class: 'dm-help dm-small', text: tk(s.kind, 'editapp.ask.help') })),
          actions: [{ label: t('editapp.ask.no'), value: false }, { label: t('editapp.ask.yes'), variant: 'primary', value: true, primary: true }],
        });
        if (yes !== true) return false;
        const useMerge = !!(merged && merged.ok && merged.bytes);
        const after = await s.kind.module.adopt(s.datasetId, useMerge ? merged.bytes : file.bytes, { app: s.app, saves: file.saves, out: s.out, base: s.base,
          maxId: useMerge && merged.stats ? merged.stats.maxId : 0 });
        // The program's save is what it has now, so it is the base of the next merge.
        s.base = file.bytes;
        s.updatedAt = after ? after.updatedAt : null;
        s.ctx.ui.toast.show(t('editapp.taken', { name: meta.name, app: appName(s.app) }), { kind: 'ok' });
        return true;
      } catch (err) {
        s.error = message(err);
        s.ctx.shell.log(s.error, 'error');
        return false;
      } finally {
        s.asking = false;
        notify(s.datasetId);
      }
    }

    /** End the edit: the bridge forgets it (and removes its file once the program has ended); the dataset stays as it is. */
    async function end(s) {
      try { await bridge.editClose(s.id); } catch (err) { D.log('edit', 'the bridge could not close the edit', err); }
      forget(s);
    }

    /**
     * The buttons that open the dataset in the programs the bridge found for its kind (Öppna i FreeCAD, Öppna i Bonsai, Öppna i
     * QGIS); none while an edit of it is followed. @param {any} ctx @param {any} ds @returns {HTMLElement[]}
     */
    function buttons(ctx, ds) {
      const kind = ds ? kindOf(ds) : null;
      if (!kind || of(ds.id)) return [];
      const found = programs();
      if (!found) return [];
      return kind.module.APPS.filter((app) => found[app]).map((app) => ctx.ui.button({ label: t('editapp.open', { app: appName(app) }), icon: 'external-link', size: 'sm', title: t('editapp.open.hint.' + app), 'data-edit-open': app,
        onClick: () => start(ctx, ds, app).catch((err) => ctx.ui.toast.show(message(err), { kind: 'error' })) }));
    }

    /**
     * The edit followed now: its state, Ta in senaste sparningen and Avsluta redigeringen; null when none is followed. With
     * `heading: false` it is no card and has no heading, for a section of the inspector (ui/pane-sections) headed `title(ds)`.
     * @param {any} ctx @param {any} ds @param {{heading?: boolean}} [options] @returns {HTMLElement|null}
     */
    function session(ctx, ds, options = {}) {
      const s = ds ? of(ds.id) : null;
      if (!s) return null;
      const bare = options.heading === false;
      const btn = ctx.ui.button;
      const state = s.state === 'open' ? t('editapp.state.open', { app: appName(s.app) }) : t('editapp.state.closed', { app: appName(s.app) });
      const saves = s.saves ? t('editapp.state.saves', { n: s.saves }) : t('editapp.state.nosaves');
      return h('div', { class: bare ? 'dm-stack-sm' : 'dm-card dm-stack-sm', 'data-edit-session': s.id },
        bare ? null : h('h4', { text: t('editapp.title', { app: appName(s.app) }) }),
        h('p', { class: 'dm-small', 'data-edit-state': s.state, text: state + ' · ' + saves }),
        s.paused ? h('p', { class: 'dm-warn dm-small', text: t('editapp.paused') }) : s.error ? h('p', { class: 'dm-warn dm-small', text: s.error }) : null,
        h('p', { class: 'dm-help dm-small', text: tk(s.kind, 'editapp.help', { app: appName(s.app) }) }),
        h('div', { class: 'dm-row-wrap' },
          s.paused ? btn({ label: t('editapp.resume'), icon: 'refresh-cw', size: 'sm', title: t('editapp.resume.hint'), 'data-edit-resume': '', onClick: () => { s.paused = false; poll(s, { ask: true }).catch((err) => D.log('edit', err)); } }) : null,
          s.saves ? btn({ label: t('editapp.take'), icon: 'download', size: 'sm', title: t('editapp.take.hint'), 'data-edit-take': '', disabled: s.asking ? true : null, onClick: () => offer(s, { ask: true }) }) : null,
          btn({ label: t('editapp.end'), icon: 'x', size: 'sm', title: t('editapp.end.hint'), 'data-edit-end': '', onClick: () => end(s) })));
    }

    /**
     * The part of a model's inspector: the open buttons, or the edit followed now. Null when there is nothing to show.
     * @param {any} ctx @param {any} ds @returns {HTMLElement|null}
     */
    function panel(ctx, ds) {
      const card = session(ctx, ds);
      if (card) return card;
      const open = buttons(ctx, ds);
      return open.length ? h('div', { class: 'dm-row-wrap', 'data-edit-apps': '' }, ...open) : null;
    }

    /** Tests: the pace of the polling, and every edit forgotten. @param {{open?: number, closed?: number}|null} p */
    function setPace(p) { pace = p ? { open: p.open || POLL, closed: p.closed || POLL_CLOSED } : { open: POLL, closed: POLL_CLOSED }; }
    function reset() { for (const s of Array.from(sessions.values())) forget(s); }

    /** The heading of the edit followed now, or null. @param {any} ds @returns {string|null} */
    function title(ds) {
      const s = ds ? of(ds.id) : null;
      return s ? t('editapp.title', { app: appName(s.app) }) : null;
    }
    return { POLL, POLL_CLOSED, programs, start, poll, offer, end, of, buttons, session, title, panel, subscribe, setPace, reset };
  });
})();
