// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The panel "Jämför versioner" in Bearbeta's model view (the inspector): compare the open IFC model with a saved version of the same
 * dataset or with another model in the workspace (a newer version fetched from a CDE), see what is only here, only there and changed
 * (attribute by attribute, property by property), colour the 3D view (green only here, yellow changed), draw the other version instead
 * (red only there), and mark the elements. For a model fetched from Dataregium the panel also shows the server's change set of the
 * fetched version (the topic it was approved from, who proposed and approved it, and every change), and the server's own diff of the
 * fetched version against any other version of the document (its OB-30), sources beside the snapshots and the other models. The
 * server's diff by STEP id (its phase 5.1) also names the instances under each element, and the instances no object reaches or that
 * too many share. A server that keeps the document's history in git (its phase 5.5) gives the commits as pages to choose from, each
 * compared with this version through the diff of two sides, and Dela opens the panel on the branch of an upload that did not merge,
 * compared with the latest version. The diff comes from data/model-diff, or from the server in the same shape, and nothing is changed
 * here (the list can be saved as a table and copied as sentences, data/diff-words), with one exception the person asks for: Gå tillbaka hit (F199 b) on an older version of the server's document, when the
 * server announces it, makes a new version on the server with that version's content, on top of the version this copy came from
 * (a 412 says someone got there first); the dataset here stays as it is until the person takes the new version, a button away.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/model-compare', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-diff', 'ui/bearbeta/compare-progress', 'data/selection', 'ui/bearbeta/conflict-list', 'ui/sign-in', 'data/diff-words', 'data/datasets'], (base, basic, overlays, modelDiff, compareProgress, selection, conflictList, signIn, words, datasets) => {
    /** The OpenCDE family, set by connectorOf below with the group 'cde' (src/boot.js) loaded before the server is asked. @type {any} */
    let opencde = null;
    const { h, t, i18n, replace } = base;
    const SHOW = 50;
    const SHOW_FIELDS = 6;
    const SHOW_IDS = 12;
    const cssColor = (name) => ((globalThis.getComputedStyle ? getComputedStyle(document.documentElement).getPropertyValue(name) : '') || '').trim() || '#888888';

    /**
     * @param {any} ctx shell context @param {any} ds the model dataset
     * With `conflict.join` (P-168) the conflicts are those of the merge here with the server's version `latest` (data/work-copies): each
     * gets a choice of side (ui/bearbeta/conflict-list), kept with the copy (`picks`), and the merge is made again with the choices.
     * With `conflict` (Dela, after a 412 of the server's ifcmerge) the upload that did not merge, kept on a branch until `expiresAt`, is
     * the first choice, compared with the latest version (`latest`) through the diff of two sides, and run at once; `diff` is the
     * server's answer when Dela has it already.
     * Where there is no drawing (Kontrollera), `open` takes the place of `preview`: Visa ändringarna and Visa den andra versionen hand
     * the comparison over with it, and the panel made with that as `start` in Bearbeta goes on from there (G532).
     * @param {{marked?: () => number[], open?: (start: any) => void, start?: any, preview?: (preview: {bytes?: Uint8Array|null, colors?: Array<{color: string, ids: number[]}>}|null) => any, conflict?: {join?: boolean, clashes?: any[], picks?: Record<string, string>, commit?: string, latest: number, expiresAt?: string|null, diff?: any}}} options
     */
    /** The model's server document, when it is one with a version. @param {any} ds */
    function cdeOf(ds) {
      const c = ds && ds.source && ds.source.cde;
      return c && c.connectorId && c.documentId && c.versionIndex ? c : null;
    }
    /** The server version the model is, empty for none: the panel is drawn again when it changes. @param {any} ds */
    function versionOf(ds) { const c = cdeOf(ds); return c ? `${c.documentId}@${c.versionIndex}` : ''; }
    function create(ctx, ds, options) {
      const s = { choices: [], choice: '', only: false, phase: '', busy: false, result: null, of: /** @type {any} */ (null), fetching: false, commitFiles: false, showOther: false, changes: false, from: 'there', kinds: { removed: true, changed: true, shared: true, added: true }, error: '', server: null, serverBusy: false, serverError: '', history: null, canRevert: false, reverting: false, reverted: /** @type {any} */ (null), latest: /** @type {any} */ (null), adopting: false };
      // Conflicts with the shared document of a model with two homes are of that one, whichever is in use (P-2302, data/two-homes).
      const other = options.conflict && options.conflict.document && ds.source && ds.source.other;
      const beside = other && other.documentId === options.conflict.document ? cdeOf({ source: { cde: other } }) : null;
      const cde = beside || cdeOf(ds);
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'compare', 'data-compare-panel': '' });
      const keyOf = (c) => (c.server ? `server:${c.server}` : c.snapshot ? `v${c.snapshot}` : c.datasetId);
      const conflict = cde && options.conflict && options.conflict.commit && Number(options.conflict.latest) >= 1 ? options.conflict : null;
      /** The branch of an upload that did not merge, as a choice: this side is the upload (the model here), the other the latest version. */
      const joinWith = cde && options.conflict && options.conflict.join && Number(options.conflict.latest) >= 1 ? { latest: Number(options.conflict.latest), clashes: options.conflict.clashes || [], picks: options.conflict.picks || {} } : null;
      let serverChoices = joinWith ? [{ datasetId: ds.id, server: joinWith.latest, label: t('compare.server.version', { n: String(joinWith.latest) }) }] : conflict ? [{ datasetId: ds.id, server: conflict.commit, sides: { a: conflict.commit, b: Number(conflict.latest) }, expiresAt: conflict.expiresAt || null, diff: conflict.diff || null,
        label: t('compare.conflict.label', { latest: String(conflict.latest) }) }] : [];
      /** The version of the latest published (else shared) revision before this one's, when the server keeps revisions (T4). */
      let revChoice = null;
      async function load() {
        s.choices = (await modelDiff.choices(ds.id)).concat(revChoice ? [revChoice] : [], serverChoices);
        if (!s.choices.some((c) => keyOf(c) === s.choice)) s.choice = s.choices[0] ? keyOf(s.choices[0]) : '';
      }
      /** The changed elements in two: with something of their own, and with only what nearly all share. @returns {{own: any[], shared: any[]}} */
      function changedOf() {
        const r = s.result; const common = r.common || []; const out = { own: /** @type {any[]} */ ([]), shared: /** @type {any[]} */ ([]) };
        for (const e of r.changed) (words.onlyShared(common, e) ? out.shared : out.own).push(e);
        return out;
      }
      /** The colours: on this version green for only here and yellow for changed; on the other red for only there and yellow for changed; blue on both for what has only the shared change. */
      function colors(other) {
        const r = s.result;
        if (!r) return joinWith && !other ? withClashes([]) : [];
        const { own, shared } = changedOf(); const idOf = (e) => (other ? e.idThere : e.id); const both = [{ kind: 'changed', color: cssColor('--dm-change-changed'), ids: own.map(idOf) }, { kind: 'shared', color: cssColor('--dm-change-shared'), ids: shared.map(idOf) }];
        const groups = other
          ? [{ kind: 'removed', color: cssColor('--dm-change-removed'), ids: r.onlyThere.map((e) => e.id) }].concat(both)
          : [{ kind: 'added', color: cssColor('--dm-change-added'), ids: r.onlyHere.map((e) => e.id) }].concat(both);
        return (other ? groups : withClashes(groups)).filter((g) => g.ids.length);
      }
      /** The conflicts Dela handed over with the upload that did not merge (ifcmerge's `conflict_details`). */
      let clashes = joinWith ? joinWith.clashes.filter((x) => x && typeof x === 'object') : conflict && Array.isArray(conflict.clashes) ? conflict.clashes.filter((x) => x && typeof x === 'object') : [];
      /**
       * What both the upload and the latest version changed, each with the element of this version it lies in (by its own STEP id or
       * an instance under it) and the attribute; only while the comparison is the conflict's branch against the latest version.
       * @returns {Array<{id: number, attribute: string, element: any, ids: number[], x: any}>}
       */
      function clashesOf() {
        const r = s.result;
        if (!clashes.length || (!joinWith && (!r || !s.of || !s.of.sides || String(s.of.sides.a) !== String(conflict.commit)))) return [];
        const all = r ? r.onlyHere.concat(r.changed, r.onlyThere) : [];
        return clashes.map((x) => {
          const id = Number(x.step_id) || Number((/^#(\d+)/.exec(String(x.key || '')) || [])[1]) || 0;
          const attribute = String(x.attribute || String(x.key || '').replace(/^#\d+\.?/, ''));
          const e = id ? all.find((el) => el.id === id || (el.stepIds || []).includes(id) || (el.stepIdsRemoved || []).includes(id)) || null : null;
          const lies = joinWith && Array.isArray(x.elements) ? x.elements.map((o) => o.id) : [];
          return { id, attribute, element: e, ids: lies.length ? lies : e && e.id ? [e.id] : id ? [id] : [], x };
        });
      }
      /** The conflicts' elements in their own colour on this version, taken out of the other groups. @param {Array<{kind?: string, color: string, ids: number[]}>} groups */
      function withClashes(groups) {
        const ids = new Set(clashesOf().flatMap((c) => c.ids));
        if (!ids.size) return groups;
        return groups.map((g) => Object.assign({}, g, { ids: g.ids.filter((id) => !ids.has(id)) })).concat([{ kind: 'conflict', color: cssColor('--dm-change-conflict'), ids: Array.from(ids) }]);
      }
      /** How far the comparison has come, and what stops it (Avbryt). */ const progress = compareProgress.create();
      /** @param {{asked?: boolean}} [how] asked: false when the panel compares by itself as it opens on a conflict */
      async function run(how = {}) {
        const c = s.choices.find((x) => keyOf(x) === s.choice);
        if (!c || s.busy) return;
        const signal = c.server ? null : progress.begin();
        s.busy = true; s.error = ''; s.result = null; s.showOther = false; s.changes = false; s.from = originOf(c); publish(); render();
        try {
          const only = s.only ? await chosenIds() : null;
          if (s.only && !only) throw new Error(t('compare.only.none'));
          s.result = c.server ? await serverDiff(c, only) : await modelDiff.diff(ds.id, c, { only, onProgress: progress.tell, signal });
          s.of = c; s.onlyIds = only;
          if (options.preview) await options.preview({ colors: colors(false) });
        } catch (err) {
          // Stopped by the person: the panel is as before the comparison.
          if (signal && signal.aborted) { progress.end(); s.busy = false; render(); return; }
          // Nobody asked for the comparison, and the conflicts can be settled without it (J115).
          if (how.asked !== false || !joinWith || !(err && err.code === 'nodiff')) s.error = String((err && err.message) || err);
          // The conflicts of a join are shown and settled also when the server cannot compare the versions.
          if (joinWith && options.preview) await Promise.resolve(options.preview({ colors: colors(false) })).catch(() => {});
        }
        progress.end(); s.busy = false; render();
      }
      /** The elements chosen in this model, by their ids, or null when none is. @returns {Promise<Set<number>|null>} */
      async function chosenIds() {
        const where = selection.whereOf(ds.id);
        if (!where) { const ids = markedIds(); return ids.length ? new Set(ids.map(Number)) : null; }
        const got = await (await D.require('data/datasets').ensureOpen(ds.id)).engine.exec(`select id from data where ${where.sql}`, where.params);
        return got[0] && got[0].values.length ? new Set(got[0].values.map((r) => Number(r[0]))) : null;
      }
      const chosenWords = () => { const n = chosenCount(); return n ? t('compare.only', { n: i18n.formatNumber(n) }) : t('compare.only.empty'); };
      /** The switch Bara de valda as the selection is now, the rest of the panel untouched. */
      function followChosen() {
        const box = /** @type {HTMLInputElement|null} */ (el.querySelector('[data-compare-only-chosen]'));
        if (box) { box.disabled = s.busy || (!s.only && !chosenCount()); box.nextElementSibling.textContent = chosenWords(); }
      }
      /** The elements marked in the view: they are the chosen ones when no selection is made of the rows (G333). */
      const markedIds = () => (options.marked ? options.marked() : []);
      const chosenCount = () => { const now = selection.get(); return now && now.datasetId === ds.id && now.rowids.length ? now.rowids.length : markedIds().length; };
      /** The comparison with every row, also beyond what the lists hold; a server's answer as it came. */
      async function whole() {
        const r = s.result;
        if (!r || !s.of || s.of.server || !(r.truncated || r.changed.some((e) => e.moreFields))) return r;
        return modelDiff.diff(ds.id, s.of, { only: s.onlyIds || null, full: true });
      }
      /** The comparison saved as a table on this computer (CSV, a row per change with the value before and after). */
      async function saveTable() {
        if (!s.result || s.saving) return null;
        s.saving = true; render();
        try {
          const { columns, rows } = words.rows(await whole(), { from: originOf(s.of) });
          const blob = await D.require('io/export').tableBlob(columns, rows, 'csv', { bom: true, decimal: 'comma', delimiter: ';' });
          const files = D.require('platform/files'); files.download(blob, files.safeName(t('compare.csv.file', { name: ds.name, other: s.result.other.label }), 'csv'));
          if (s.of.server && s.result.truncated) overlays.toast.show(t('compare.truncated', { n: i18n.formatNumber(modelDiff.MAX_LIST) }), { kind: 'warn' });
          return blob;
        } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'warn' }); return null; } finally { s.saving = false; render(); }
      }
      /** The comparison as sentences on the clipboard, for an e-mail or minutes. */
      async function copyText() {
        if (!s.result) return '';
        const text = words.sentences(s.result, { name: ds.name, from: originOf(s.of) });
        try { await D.require('platform/files').copyText(text); overlays.toast.show(t('compare.copy.done'), { kind: 'ok' }); } catch (err) { D.log('compare', err); overlays.toast.show(t('compare.copy.failed'), { kind: 'warn' }); }
        return text;
      }
      /** The comparison as it stands, for the panel that takes it over in Bearbeta (G532). @param {'changes'|'other'|'here'} show */
      const handOver = (show) => ({ show, of: s.of, result: s.result, onlyIds: s.onlyIds || null });
      /** Goes on from a comparison made in Kontrollera: the same answer, drawn as the button there said. @param {any} start */
      async function takeOver(start) {
        if (!start.of || !start.result) return;
        if (!s.choices.some((c) => keyOf(c) === keyOf(start.of))) { if (start.of.server) serverChoices = serverChoices.concat([start.of]); s.choices = s.choices.concat([start.of]); }
        s.choice = keyOf(start.of); s.of = start.of; s.result = start.result; s.onlyIds = start.onlyIds; s.only = !!start.onlyIds; s.from = originOf(start.of); render();
        if (start.show === 'changes') await showChanges(true); else if (start.show === 'other') await toggleOther();
        if (!s.changes && !s.showOther && options.preview) await options.preview({ colors: colors(false) });
      }
      /** The other version drawn in 3D instead of this one, and back. */
      async function toggleOther() {
        if (!s.result || !(await fetchOther())) return;
        s.showOther = !s.showOther && !!s.result.other.bytes;
        s.changes = false;
        publish();
        if (options.preview) await options.preview(s.showOther ? { bytes: s.result.other.bytes, colors: colors(true) } : { colors: colors(false) });
        render();
      }
      /**
       * The number of the server's version a server comparison is against, when the server can give its file: a version of this
       * document, compared with this one or with the upload that did not merge (which is the model here); null for a commit. @param {any} c
       */
      function serverVersionOf(c) {
        if (!c || !c.server || !cde) return null;
        if (c.sides && String(c.sides.a) !== String(cde.versionIndex) && !(conflict && c.sides.a === conflict.commit)) return null;
        const n = Number(c.sides ? c.sides.b : c.versionIndex || c.server);
        return Number.isInteger(n) && n > 0 ? n : null;
      }
      /** The commit a server comparison is against, when the server gives the file at one (`git.file_url`, P-481); else ''. @param {any} c */
      function serverCommitOf(c) {
        if (!s.commitFiles || !c || !c.server || !c.sides || !cde || serverVersionOf(c)) return '';
        return String(c.sides.a) === String(cde.versionIndex) && typeof c.sides.b === 'string' ? c.sides.b : '';
      }
      /**
       * A comparison with a commit, whose file the server does not give (P-481): the changes can be shown on this version alone, what
       * the commit lacks and what it has otherwise, while what it added has no shape to draw.
       */
      const partial = () => !!s.result && !s.result.other.bytes && !!s.of && !!s.of.server && !serverVersionOf(s.of) && !serverCommitOf(s.of);
      /**
       * The other version's file for a server comparison, fetched when it is first drawn (the server's diff has no file): that version
       * downloaded from the server, and the ids of its elements found by GlobalId, so that what it added and changed can be drawn.
       * True when the other version can be drawn.
       */
      async function fetchOther() {
        const r = s.result;
        if (!r) return false;
        if (r.other.bytes) return true;
        const n = serverVersionOf(s.of); const commit = serverCommitOf(s.of); const expires = s.of && s.of.expiresAt;
        if ((!n && !commit) || s.fetching) return false;
        s.fetching = true; s.error = ''; render();
        try {
          const connector = await connectorOf();
          // The Documents API's path of that version (document-versions gives only the latest of a document).
          let bytes = null;
          try { bytes = commit ? await opencde.commitFile(connector, cde.documentId, commit) : await opencde.baseFile(connector, { documentId: cde.documentId, versionIndex: n }); } catch (err) {
            if (err && err.status === 404 && commit && expires) throw new Error(t('compare.conflict.expired', { date: i18n.formatDateTime(expires) }));
            if (err && err.status === 404) throw new Error(t('compare.server.nofile'));
            throw err;
          }
          if (!bytes) throw new Error(t('compare.server.nofile'));
          const guids = r.onlyThere.concat(r.changed).map((e) => e.guidThere || e.guid).filter(Boolean);
          const found = guids.length ? ((await D.require('data/ifc-step').anchors(bytes, guids)).found || {}) : {};
          if (s.result === r) {
            for (const e of r.onlyThere) e.id = Number(found[e.guid]) || 0;
            for (const e of r.changed) e.idThere = Number(found[e.guidThere || e.guid]) || 0;
            r.other.bytes = bytes;
          }
        } catch (err) { s.error = String((err && err.message) || err); }
        s.fetching = false; render();
        return s.result === r && !!r.other.bytes;
      }
      /**
       * Which version the changes start from: the older of the two when their numbers say it (a server version, the history), a
       * saved version of this model, else the other one. @param {any} c @returns {'here'|'there'}
       */
      function originOf(c) {
        const mine = cde ? Number(cde.versionIndex) : NaN;
        const theirs = c && c.sides ? Number(c.sides.b) : NaN;
        return Number.isFinite(mine) && Number.isFinite(theirs) && theirs > mine ? 'here' : 'there';
      }
      /** The preview of the changes: the version they start from, what the other removed red and changed yellow (blue with only the shared change), what it added green. */
      function changesPreview() {
        const r = s.result;
        const red = cssColor('--dm-change-removed'); const yellow = cssColor('--dm-change-changed'); const green = cssColor('--dm-change-added'); const blue = cssColor('--dm-change-shared');
        const d = changesOf();
        // Only the kinds chosen (Borttaget, Ändrat, Bara gemensamt, Tillagt), in any combination; the rest of the version is drawn as it is.
        const keep = (groups) => groups.filter((g) => s.kinds[g.kind] && g.ids.length).map((g) => ({ kind: g.kind, color: g.color, ids: g.ids }));
        return { bytes: s.from === 'there' ? r.other.bytes : undefined,
          colors: (s.from === 'here' ? withClashes : (g) => g)(keep([{ kind: 'removed', color: red, ids: d.removed }, { kind: 'changed', color: yellow, ids: d.changed }, { kind: 'shared', color: blue, ids: d.shared }])),
          overlay: { bytes: s.from === 'there' ? null : r.other.bytes, groups: partial() ? [] : keep([{ kind: 'added', color: green, ids: d.added }]).map((g) => Object.assign(g, { rooms: missing().filter((e) => e.typ === 'IfcSpace').map((e) => e.id) })) },
          diff: Object.assign({ from: s.from, kinds: Object.assign({}, s.kinds) }, d, partial() ? { added: [] } : {}) };
      }
      /** The elements the version drawn lacks: what was added since. @returns {any[]} */
      const missing = () => (s.from === 'there' ? s.result.onlyHere : s.result.onlyThere);
      /**
       * The changes from the version they start from: the ids removed and changed in that version's file (`shared` those with
       * only the shared change), and those added in the other's. @returns {{removed: number[], changed: number[], shared: number[], added: number[]}}
       */
      function changesOf() {
        const r = s.result; const { own, shared } = changedOf();
        return s.from === 'there'
          ? { removed: r.onlyThere.map((e) => e.id), changed: own.map((e) => e.idThere), shared: shared.map((e) => e.idThere), added: r.onlyHere.map((e) => e.id) }
          : { removed: r.onlyHere.map((e) => e.id), changed: own.map((e) => e.id), shared: shared.map((e) => e.id), added: r.onlyThere.map((e) => e.id) };
      }
      /**
       * The changes for the model's other views (store `compareChanges`): the kind of each element of this version that the changes
       * shown touch, by its id, so that Tabell names them; null when no changes are shown. `others` are the elements only the other
       * version has, and `drawn` says the same of the version drawn (the one the changes start from), for Struktur (P-282).
       */
      function publish() {
        const store = ctx && ctx.store;
        if (!store) return;
        if (!s.changes || !s.result) { if (store.get().compareChanges && !store.get().compareChanges.ai) store.set({ compareChanges: null }); return; }
        const r = s.result;
        const kinds = {}; const parts = changedOf(); const shown = (s.kinds.changed ? parts.own : []).concat(s.kinds.shared ? parts.shared : []);
        const put = (kind, ids) => { if (s.kinds[kind]) for (const id of ids) if (Number.isFinite(id)) kinds[id] = kind; };
        for (const e of shown) if (Number.isFinite(e.id)) kinds[e.id] = 'changed';
        put(s.from === 'there' ? 'added' : 'removed', r.onlyHere.map((e) => e.id));
        const others = (list, kind) => (s.kinds[kind] ? list.map((e) => Object.assign({}, e, { kind })) : []);
        const drawn = { kinds, others: others(r.onlyThere, 'added') };
        if (s.from === 'there') {
          drawn.kinds = {}; drawn.others = others(r.onlyHere, 'added');
          for (const e of shown) if (e.idThere) drawn.kinds[e.idThere] = 'changed';
          if (s.kinds.removed) for (const e of r.onlyThere) if (e.id) drawn.kinds[e.id] = 'removed';
        }
        store.set({ compareChanges: { datasetId: ds.id, from: s.from, kinds, others: others(r.onlyThere, s.from === 'there' ? 'removed' : 'added'), drawn } });
      }
      /** One kind of change shown or not (Borttaget, Ändrat, Bara gemensamt, Tillagt). @param {'removed'|'changed'|'shared'|'added'} kind @param {boolean} [on] */
      async function showKind(kind, on) {
        s.kinds[kind] = on === undefined ? !s.kinds[kind] : !!on;
        publish();
        if (s.changes && options.preview) await options.preview(changesPreview());
        render();
      }
      /**
       * Ändringarna in 3D (FU-3670): the version the changes start from, with what the other version removed red, changed
       * yellow (blue with only the shared change), and what it added drawn in green; again back to this version. `from` turns the direction ('swap' the other way).
       * @param {boolean} [on] @param {'here'|'there'|'swap'} [from]
       */
      async function showChanges(on, from) {
        if (!s.result || (!partial() && !(await fetchOther()))) return;
        if (partial()) s.from = 'here';
        else if (from) s.from = from === 'swap' ? (s.from === 'there' ? 'here' : 'there') : from;
        s.changes = on === undefined ? !s.changes || !!from : !!on;
        s.showOther = false;
        publish();
        if (options.preview) await options.preview(s.changes ? changesPreview() : { colors: colors(false) });
        render();
      }
      /** What is only here and what changed, into the shared selection (ids of this version). */
      async function mark() {
        const r = s.result;
        if (!r) return;
        const ids = r.onlyHere.map((e) => e.id).concat(r.changed.map((e) => e.id)).filter(Number.isFinite);
        if (!ids.length) return;
        await selectIds(ids);
      }
      /** @param {number[]} ids of this version */
      async function selectIds(ids) {
        const made = await selection.setFromWhere(ds.id, `id in (${ids.join(', ')})`, [], t('compare.selection.label'));
        overlays.toast.show(made ? t('selection.made', { n: i18n.formatNumber(made.rowids.length) }) : t('selection.none'), { kind: made ? 'ok' : 'info' });
      }
      async function connectorOf() {
        opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
        return signIn.ensure(cde.connectorId, { host: cde.host, opencde });
      }
      /** A handler whose work asks the server, or may: `when` says whether it does as things stand. @param {(...args: any[]) => any} fn @param {() => boolean} [when] */
      const pressed = (fn, when) => (cde ? signIn.onPress(() => (!when || when() ? cde.connectorId : ''), fn) : fn);
      /** The comparison chosen is the server's; the other version's file is still to be fetched from there. */
      const chosenThere = () => { const c = s.choices.find((x) => keyOf(x) === s.choice); return !!c && !!(c.server || c.sides) && !c.diff; };
      const fileThere = () => !!s.result && !s.result.other.bytes && !!(serverVersionOf(s.of) || serverCommitOf(s.of));
      /** A point of the document's history as a choice, compared with this version through the server's sides (its phase 5.5). */
      function historyChoice(e) {
        const params = { other: String(e.mergedWith || ''), settled: e.settled ? t('compare.history.version.merged.owner', { n: e.settled }) : '', n: String(e.versionIndex || e.mergedWith || '–'), date: e.date ? i18n.formatDateTime(e.date) : '', author: e.author, subject: ((e.kind === 'version' && e.message && points.words(e).split('\n')[0]) || e.subject).slice(0, 80), expires: e.expiresAt ? i18n.formatDateTime(e.expiresAt) : '' };
        const key = e.kind === 'conflict' && opencde.expired(e.expiresAt) ? 'compare.history.conflict.gone' : e.kind === 'conflict' && !e.expiresAt ? 'compare.history.conflict.settled' : e.kind === 'version' && e.resolves ? 'compare.history.version.settles' : e.kind === 'version' && e.mergedWith ? 'compare.history.version.merged' : 'compare.history.' + e.kind;
        const said = e.kind === 'conflict' ? e.message.trim().split('\n')[0].slice(0, 80) : '';
        return { datasetId: ds.id, server: e.commit, sides: { a: Number(cde.versionIndex), b: e.kind === 'version' && e.versionIndex ? e.versionIndex : e.commit }, expiresAt: e.expiresAt, history: true, label: t(key, params) + (said ? ' · ' + said : '') };
      }
      /**
       * "Changed since the last construction issue" (T4): the last version of the latest published revision before this version, or of the
       * latest shared one when none is published, as the first choice, named by its code, status and state; null on a server without
       * revisions, or when there is none before.
       * @param {any} connector @param {boolean} history the server compares through its sides
       */
      async function revisionChoice(connector, history) {
        if (!cde.projectId) return null;
        const list = await opencde.containerList(connector, cde.projectId, cde.documentId, 'revisions').catch(() => null);
        if (!Array.isArray(list)) return null;
        const mine = Number(cde.versionIndex);
        const before = list.map((r) => ({ r, last: Math.max(-Infinity, ...(Array.isArray(r.version_indexes) ? r.version_indexes.map(Number).filter(Number.isFinite) : [])) }))
          .filter((x) => Number.isFinite(x.last) && x.last < mine && (x.r.state === 'published' || x.r.state === 'shared'));
        const pick = (state) => before.filter((x) => x.r.state === state).sort((x, y) => y.last - x.last)[0];
        const hit = pick('published') || pick('shared');
        if (!hit) return null;
        const r = hit.r;
        const label = t('compare.server.revision', { code: String(r.code || r.number || ''), state: t('places.server.state.' + r.state), status: r.status ? ', ' + String(r.status) : '', n: String(hit.last) });
        return { datasetId: ds.id, server: 'revision:' + String(r.revision_id || r.number), versionIndex: hit.last, sides: history ? { a: mine, b: hit.last } : null, label };
      }
      /** What tells and draws the history, there once the server's part is loaded; the server it came from, and its rows on the page. @type {any} */
      let points = null; let rowsOf = /** @type {any} */ (null); let historyFrom = /** @type {any} */ (null); let rows = /** @type {any} */ (null);
      /** A page of the document's history as the choices, newest first; this version itself is left out. */
      async function loadHistory(connector, skip) {
        const page = await opencde.history(connector, cde.documentId, { top: opencde.HISTORY_TOP, skip });
        points = D.require('data/version-history'); rowsOf = D.require('ui/bearbeta/history-list');
        await opencde.tellMerges(connector, cde.documentId, page.entries);
        // The server counts only while there is more than the page, so the last page keeps the count of the one before.
        const told = await D.ensure(['checking'], () => D.require('data/element-history'));
        // A later page tells of its own part only; what lies above it stood on the page before.
        const unchanged = told.unchangedOf(page.entries, skip ? 0 : await told.latestOf(opencde, connector, cde.documentId));
        s.history = { unchanged: told.rangesOf(unchanged), alike: unchanged.length, total: page.total !== null ? page.total : (s.history && s.history.total) || null, more: page.more, top: page.top, skip: page.skip, count: page.entries.length, entries: page.entries };
        historyFrom = connector;
        serverChoices = page.entries.filter((e) => !(e.kind === 'version' && e.versionIndex === Number(cde.versionIndex))).map(historyChoice);
        await load();
        if (serverChoices.length) s.choice = keyOf(serverChoices[0]);
      }
      /** What went wrong as the server's versions were asked for; a document the server no longer shows the person takes its rows with it. @param {any} err */
      async function noHistory(err) {
        s.serverError = String((err && err.message) || err);
        if (!err || err.status !== 404) return;
        s.serverError = t('compare.server.gone'); s.history = null; serverChoices = []; revChoice = null; await load();
      }
      /** Another page of the history: newer (-1) or older (+1). @param {number} step */
      async function pageHistory(step) {
        if (!s.history || s.serverBusy) return;
        const skip = Math.max(0, s.history.skip + step * s.history.top);
        if (step > 0 && !s.history.more) return;
        s.serverBusy = true; s.serverError = ''; render();
        try { await loadHistory(await connectorOf(), skip); } catch (err) { await noHistory(err); }
        s.serverBusy = false; render();
      }
      /**
       * The document's other versions on the server as choices, compared through the server's diff (Dataregium's OB-30); a server that
       * keeps the document's history in git gives its commits instead, page by page, each compared with this version through the
       * diff of two sides (its phase 5.5).
       */
      async function loadServerVersions() {
        if (!cde || s.serverBusy) return;
        s.serverBusy = true; s.serverError = ''; render();
        try {
          const connector = await connectorOf();
          const caps = await opencde.capabilities(connector);
          s.canRevert = opencde.canRevert(caps);
          s.commitFiles = opencde.canCommitFile(caps);
          if (opencde.canHistory(caps)) {
            revChoice = await revisionChoice(connector, true);
            await loadHistory(connector, 0);
            if (!serverChoices.length && !revChoice && !s.history.more) throw new Error(t('compare.server.noversions'));
            if (revChoice) s.choice = keyOf(revChoice);
            s.serverBusy = false; render();
            return;
          }
          if (!opencde.hasExtension(caps, 'ifc_diff')) throw new Error(t('compare.server.nodiff'));
          const versions = await opencde.documentVersions(connector, [cde.documentId]);
          serverChoices = versions.filter((v) => Number(v.version_index) !== Number(cde.versionIndex)).map((v) => ({ datasetId: ds.id, server: Number(v.version_index), label: t('compare.server.version', { n: String(v.version_number || v.version_index) }) }))
            .sort((x, y) => y.server - x.server);
          if (!serverChoices.length) throw new Error(t('compare.server.noversions'));
          revChoice = await revisionChoice(connector, false);
          await load();
          s.choice = keyOf(revChoice || serverChoices[0]);
        } catch (err) { await noHistory(err); }
        s.serverBusy = false; render();
      }
      async function serverDiff(c, only = null) {
        let json = c.diff || null;
        c.diff = null;
        if (!json) {
          const connector = await connectorOf();
          try {
            json = c.sides ? await opencde.sidesDiff(connector, cde.documentId, c.sides.a, c.sides.b) : await opencde.versionDiff(connector, cde.documentId, Number(cde.versionIndex), c.versionIndex || c.server);
          } catch (err) {
            // A conflict's branch is taken away at the first cleanup after its time (Dataregium's phase 5.5).
            if (err && err.status === 404 && c.expiresAt) throw new Error(t('compare.conflict.expired', { date: i18n.formatDateTime(c.expiresAt) }));
            throw err;
          }
        }
        if (!json) throw Object.assign(new Error(t('compare.server.nodiff')), { code: 'nodiff' });
        const here = await D.require('data/datasets').ensureOpen(ds.id);
        const got = await modelDiff.fromServer(here.engine, json, c.label, c, await D.require('data/guid-moves').of(ds.id), ((ds.model && ds.model.units) || {}).LENGTHUNIT);
        return only ? modelDiff.within(got, only) : got;
      }
      /** The server's change set of the fetched version: a third source, read from Dataregium; a whole-file version has none. */
      async function loadServer() {
        if (!cde || s.serverBusy) return;
        s.serverBusy = true; s.serverError = ''; render();
        try {
          const connector = await connectorOf();
          const set = await opencde.versionChanges(connector, cde.documentId, Number(cde.versionIndex));
          s.server = { version: Number(cde.versionIndex), set: set || null, changes: set && Array.isArray(set.changes) ? set.changes : [] };
        } catch (err) { s.serverError = String((err && err.message) || err); }
        s.serverBusy = false; render();
      }
      /** The instances the server's changes name, by GlobalId (the rooted entity a path starts from) or by STEP id, into the shared selection. */
      async function markServer() {
        const changes = s.server ? s.server.changes : [];
        const ids = Array.from(new Set(changes.map((c) => Number(c.step_id)).filter((n) => Number.isFinite(n) && n > 0)));
        const guids = Array.from(new Set(changes.map((c) => String(c.guid || '')).filter((g) => /^[0-9A-Za-z_$]{22}$/.test(g))));
        if (!ids.length && !guids.length) return;
        const where = [ids.length ? `id in (${ids.join(', ')})` : '', guids.length ? `guid in (${guids.map((g) => "'" + g + "'").join(', ')})` : ''].filter(Boolean).join(' or ');
        const made = await selection.setFromWhere(ds.id, where, [], t('compare.selection.label'));
        overlays.toast.show(made ? t('selection.made', { n: i18n.formatNumber(made.rowids.length) }) : t('selection.none'), { kind: made ? 'ok' : 'info' });
      }
      /** A value of the change set's form in words: a reference, a typed value, an enumeration, a list or a scalar. */
      function serverValue(v) {
        if (v === null || v === undefined || v === '') return '–';
        if (Array.isArray(v)) return v.map(serverValue).join(', ');
        if (typeof v === 'object') {
          if (v.step_id !== undefined) return '#' + v.step_id;
          if (v.guid !== undefined) return String(v.guid) + (v.path ? '/' + v.path : '');
          if (v.enum !== undefined) return '.' + v.enum + '.';
          if (v.type !== undefined) return `${serverValue(v.value)} (${v.type})`;
        }
        return String(v);
      }
      const serverKey = (c) => (c.step_id !== undefined && c.step_id !== null ? '#' + c.step_id : String(c.guid || '') + (c.path ? '/' + c.path : ''));
      /** The version of the server's document a choice is, when it is one (not a commit, a snapshot or another model). */
      function versionOfChoice(c) {
        if (!c || !cde || beside) return null;
        const v = typeof c.server === 'number' ? c.server : c.sides && typeof c.sides.a === 'number' && typeof c.sides.b === 'number' ? c.sides.b : null;
        return v && v !== Number(cde.versionIndex) ? v : null;
      }
      /** The chosen version when it is older than the one the copy here came from: to a later one there is nothing to go back (G719). @param {any} c */
      function olderOf(c) { const v = versionOfChoice(c); return v && v < Number(cde.versionIndex) ? v : null; }
      /**
       * Gå tillbaka hit: the chosen version of the server's document becomes its newest again, as a new version on the server, after the
       * person has said yes. @returns {Promise<boolean>}
       */
      async function revertTo() {
        const c = s.choices.find((x) => keyOf(x) === s.choice);
        const v = olderOf(c);
        if (!v || s.reverting || !s.canRevert) return false;
        const base = Number(cde.versionIndex);
        let connector;
        try { connector = await connectorOf(); } catch (err) { s.serverError = String((err && err.message) || err); render(); return false; }
        if (!(await overlays.dialog.confirm(t('compare.revert.confirm', { n: String(v), base: String(base) }), { okLabel: t('compare.revert.ok') }))) return false;
        s.reverting = true; s.serverError = ''; s.reverted = null; s.latest = null; render();
        try {
          const out = await opencde.revert(connector, cde.documentId, v, base, t('compare.revert.message', { n: String(v) }));
          // Named by its index: the server gives the new version the older one's version_number as its label (Dataregium's revert).
          s.reverted = { from: v, to: out.versionIndex };
          s.latest = await newest();
          overlays.toast.show(t('compare.revert.done', { n: String(v), to: String(out.versionIndex || out.versionNumber || '') }), { kind: 'ok' });
        } catch (err) {
          const status = err && err.status;
          s.serverError = status === 412 ? t('compare.revert.conflict', { base: String(base) }) : status === 403 ? t('compare.revert.forbidden') : status === 422 ? t('compare.revert.refused', { n: String(v) }) : String((err && err.message) || err);
          // The latest version, so that the person can take it here and go back from it (gap 57).
          if (status === 412) s.latest = await newest();
        }
        s.reverting = false; render();
        return !!s.reverted;
      }
      /** The document's version on the server after the one this copy came from, or null. */
      const newest = () => connectorOf().then((c) => opencde.newerVersion(c, ds)).then((r) => (r.newer ? r.version : null), () => null);
      /** Uppdatera till version N, after going back or a 412: the model takes the latest version in place (an undoable step), and the panel follows it. */
      async function adoptLatest() {
        const v = s.latest;
        if (!v || s.adopting) return false;
        s.adopting = true; render();
        try {
          const connector = await connectorOf();
          if (await D.require('ui/datasets/work-copies').takeLatest(Object.assign({ ui: overlays }, ctx), connector, ds, v)) { s.latest = null; s.reverted = null; s.serverError = ''; }
        } catch (err) { s.serverError = String((err && err.message) || err); }
        s.adopting = false; render();
        return !s.latest;
      }
      /** The page's points of the history with their branches (ui/bearbeta/history-list), each compared with this version when chosen. */
      function historyList() {
        const p = s.history; const before = rows; const at = before && before.of === p ? before.el.scrollTop : 0;
        if (before) before.destroy();
        rows = null;
        if (!p || !p.entries.length) return null;
        const made = Object.assign(rowsOf.create({ history: points, entries: p.entries, whole: !p.more, here: Number(cde.versionIndex), chosen: s.choice, busy: s.busy, keyOf: (/** @type {any} */ e) => keyOf({ server: e.commit }), expired: opencde.expired,
          choose: (/** @type {string} */ key) => { s.choice = key; run(); },
          message: async (/** @type {number} */ n) => { const c = await opencde.versionCommit(historyFrom, cde.documentId, n); return c ? c.message : ''; } }), { of: p });
        rows = made;
        // Drawn again at each choice: the list stands where it was read.
        if (at) queueMicrotask(() => { made.el.scrollTop = at; });
        return made.el;
      }
      /** The versions the list lacks, being the same file as the one before (G745). */
      const alikeLine = (/** @type {any} */ p) => (p.alike ? h('p', { class: 'dm-help dm-xs', 'data-compare-history-unchanged': String(p.alike), text: t('elhistory.server.unchanged', { n: p.alike, list: i18n.listOf(p.unchanged) }) }) : null);
      /** Where in the history the choices are, and the way to newer and older commits. */
      function historyPages() {
        const p = s.history;
        if (!p || (!p.skip && !p.more)) return p ? h('div', { class: 'dm-stack-xs', 'data-compare-history': String(p.count) }, h('p', { class: 'dm-help dm-xs', text: t('compare.history.hint') }), historyList(), alikeLine(p)) : null;
        const page = Math.floor(p.skip / p.top) + 1;
        const pages = p.total ? Math.max(page, Math.ceil(p.total / p.top)) : 0;
        return h('div', { class: 'dm-stack-xs', 'data-compare-history': String(p.count) },
          h('p', { class: 'dm-help dm-xs', text: t('compare.history.hint') }),
          historyList(), alikeLine(p),
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('compare.history.newer'), icon: 'chevron-left', size: 'sm', disabled: !p.skip || s.serverBusy, title: t('compare.history.newer.hint'), 'data-compare-history-newer': '', onClick: pressed(() => pageHistory(-1)) }),
            h('span', { class: 'dm-small', 'data-compare-history-page': String(page), text: pages ? t('compare.history.page', { page: i18n.formatNumber(page), pages: i18n.formatNumber(pages) }) : t('compare.history.page.open', { page: i18n.formatNumber(page) }) }),
            basic.button({ label: t('compare.history.older'), icon: 'chevron-right', size: 'sm', disabled: !p.more || s.serverBusy, title: t('compare.history.older.hint'), 'data-compare-history-older': '', onClick: pressed(() => pageHistory(1)) })));
      }
      /** Gå tillbaka hit, for the chosen older version of the server's document, and what it made. */
      function revertPart() {
        const v = s.canRevert ? olderOf(s.choices.find((x) => keyOf(x) === s.choice)) : null;
        return h('div', { class: 'dm-stack-xs' },
          v ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('compare.revert', { n: String(v) }), icon: 'history', size: 'sm', variant: 'ghost', loading: s.reverting, title: t('compare.revert.tip', { n: String(v) }), 'data-compare-revert': String(v), onClick: pressed(() => revertTo()) })) : null,
          s.reverted ? h('p', { class: 'dm-help dm-small', 'data-compare-reverted': String(s.reverted.to || ''), text: t('compare.revert.after', { n: String(s.reverted.from), to: String(s.reverted.to || '') }) }) : null,
          s.latest ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('cde.adopt.version', { n: String(s.latest.version_number || s.latest.version_index) }), icon: 'refresh-cw', size: 'sm', variant: 'primary', loading: s.adopting, title: t('cde.adopt.version.hint'), 'data-compare-adopt': String(s.latest.version_index), onClick: pressed(() => adoptLatest()) })) : null);
      }
      function renderServer() {
        if (!cde) return null;
        const sv = s.server;
        return h('div', { class: 'dm-stack-sm', 'data-compare-server': '' },
          h('h4', { text: t('compare.server.title') }),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('compare.server.versions'), icon: 'history', size: 'sm', loading: s.serverBusy, title: t('compare.server.versions.hint'), 'data-compare-server-versions': '', onClick: pressed(loadServerVersions) }),
            basic.button({ label: t('compare.server.load', { n: String(cde.versionIndex) }), icon: 'download', size: 'sm', loading: s.serverBusy, title: t('compare.server.hint'), 'data-compare-server-load': '', onClick: pressed(loadServer) }),
            sv && sv.changes.length ? basic.button({ title: t('tip.compare.changed'), label: t('compare.server.mark', { n: i18n.formatNumber(sv.changes.length) }), icon: 'list-checks', size: 'sm', 'data-compare-server-mark': '', onClick: markServer }) : null),
          historyPages(),
          revertPart(),
          s.serverError ? h('p', { class: 'dm-error', text: s.serverError }) : null,
          sv && !sv.set ? h('p', { class: 'dm-help dm-small', 'data-compare-server-none': '', text: t('compare.server.none', { n: String(sv.version) }) }) : null,
          sv && sv.set ? h('div', { class: 'dm-stack-sm', 'data-compare-server-result': String(sv.changes.length) },
            h('p', { class: 'dm-small', text: t('compare.server.meta', { id: String(sv.set.change_set_id || '–'), proposed: String(sv.set.proposed_by || '–'), approved: String(sv.set.approved_by || '–'), base: String((sv.set.base && sv.set.base.version_index) || '–'), n: i18n.formatNumber(sv.changes.length) }) }),
            h('ul', { class: 'dm-list dm-xs' }, sv.changes.slice(0, SHOW).map((c) => h('li', { class: 'dm-small', text: t('compare.server.change', { key: serverKey(c), attribute: String(c.attribute || ''), op: String(c.op || 'set'), old: serverValue(c.old), new: serverValue(c.new) }) + (c.copy ? ' (copy)' : '') }))),
            sv.changes.length > SHOW ? h('p', { class: 'dm-help dm-xs', text: t('compare.more', { n: i18n.formatNumber(sv.changes.length - SHOW) }) }) : null) : null);
      }
      const value = (v) => (v === null || v === undefined || v === '' ? '–' : String(v));
      const line = (e) => `${e.typ}${e.namn ? ' ' + e.namn : ''}${e.vaning || e.within ? ' · ' + (e.vaning || e.within) : ''}${e.host ? t('compare.host', { host: e.hostName || e.host }) : ''}${e.id ? ` (#${e.id})` : ''}${e.unsure ? ' · ' + t('compare.anew.mark') : ''}`;
      /** STEP ids in brief: the first SHOW_IDS, and how many more the server counted. */
      const idList = (list, count) => {
        const shown = list.slice(0, SHOW_IDS);
        return shown.map((n) => '#' + n).join(', ') + (count > shown.length ? ' ' + t('compare.more', { n: i18n.formatNumber(count - shown.length) }) : '');
      };
      /** What the server compared by STEP id names under an element: its instances in the other version and in this one. */
      function steps(e) {
        const out = [];
        if (e.fields && !e.fields.length && !e.moreFields && (e.stepIdsCount || e.stepIdsRemovedCount)) out.push(h('li', { class: 'dm-help', 'data-compare-steps-only': '', text: t('compare.steps.only') }));
        if (e.stepIdsCount) out.push(h('li', { class: 'dm-help', 'data-compare-steps': 'there', text: t('compare.steps.there', { ids: idList(e.stepIds || [], e.stepIdsCount) }) }));
        if (e.stepIdsRemovedCount) out.push(h('li', { class: 'dm-help', 'data-compare-steps': 'here', text: t('compare.steps.here', { ids: idList(e.stepIdsRemoved || [], e.stepIdsRemovedCount) }) }));
        return out;
      }
      /** The side chosen per conflict of a join, by its key; the choice for all under '*'. @type {Record<string, string>} */
      const picks = joinWith ? Object.assign({}, joinWith.picks) : {};
      let joining = false; const fits = D.require('ui/bearbeta/room-fit').box(ds.id, 'data-compare-fits');
      /** Slå ihop med mina val: the join made again with the choices; what is left comes back as conflicts. */
      async function settle() {
        const chosen = Object.fromEntries(Object.entries(picks).filter(([, v]) => v));
        if (!Object.values(chosen).some((v) => v !== 'none')) { overlays.toast.show(t('cde.merge.choice.empty'), { kind: 'warn' }); return null; }
        joining = true; s.error = ''; render();
        let r = null;
        try {
          const work = await D.ensure(['cde'], () => D.require('data/work-copies'));
          await connectorOf();
          r = await work.join(ds.id, Object.assign({ choices: chosen }, beside ? { document: String(beside.documentId) } : {}));
          const words = t(r.moved ? 'work.join.moved' : 'work.join.' + r.state, { name: ds.name, n: r.conflicts.length, from: String(r.from), to: String(r.to) }) + (r.rooms ? ' ' + D.require('data/merge-rooms').words(r.rooms) : '') + (r.note ? ' ' + r.note : '') + (r.saved ? ' ' + t('work.join.saved', { name: r.saved }) : '');
          overlays.toast.show(words, { kind: r.state === 'joined' ? 'ok' : 'warn' }); ctx.shell.log(`${ds.name}: ${words}`, r.state === 'joined' ? 'ok' : 'warn');
          if (r.state === 'joined') D.require('ui/bearbeta/room-fit').hold(ds.id, r);
          if (r.state !== 'lost') {
            clashes = r.conflicts;
            // The choices made stay for what is left: the next round merges from the start with all that still hold.
            for (const k of Object.keys(picks)) delete picks[k];
            Object.assign(picks, r.picks || {});
          }
        } catch (err) { s.error = String((err && err.message) || err); }
        joining = false; render();
        return r;
      }
      const conflicts = joinWith ? conflictList.create(ds, { select: options.select }, { apply: () => { pressed(settle)(); }, redraw: () => redrawn(),
        pick: () => { D.ensure(['cde'], () => D.require('data/work-copies').choose(ds.id, picks, beside ? String(beside.documentId) : '')).catch((err) => D.log('compare', 'the choices were not kept', err)); } }) : null;
      /** Drawn again after a choice, with the keyboard still where it was. */
      function redrawn() {
        const at = /** @type {any} */ (el.contains(document.activeElement) ? document.activeElement : null);
        const mark = at && at.closest('[data-compare-clash-pick]');
        const key = mark ? mark.getAttribute('data-compare-clash-pick') : '';
        render();
        const again = key ? /** @type {any} */ (Array.from(el.querySelectorAll('[data-compare-clash-pick]')).find((x) => x.getAttribute('data-compare-clash-pick') === key)) : null;
        if (again && again.focus) again.focus();
      }
      /** Krockar: what both sides changed, in words (the element, the attribute, the base's value, yours and the latest's), lilac in 3D. */
      function clashSection() {
        const list = clashesOf();
        if (!list.length) return null;
        if (conflicts) return conflicts.draw(list.map((c) => c.x), { picks, joining, can: (x) => D.require('data/ifc-merge').choosable(x) });
        return h('div', { class: 'dm-stack-sm', 'data-compare-clashes': String(list.length) },
          h('h4', { text: t('compare.clashes', { n: i18n.formatNumber(list.length) }) }),
          h('p', { class: 'dm-help dm-xs', text: t('compare.clashes.hint') }),
          h('ul', { class: 'dm-list dm-xs' }, list.slice(0, SHOW).map((c) => h('li', { class: 'dm-row-wrap', 'data-compare-clash': String(c.id) },
            h('span', { class: 'dm-small dm-grow', text: t('compare.clash.row', { element: c.element ? line(c.element) : '#' + c.id, attribute: c.x.record ? D.require('ui/thing-words').conflictName(c.x, `${c.x.entity} ${c.x.record}`) : c.attribute || '–', ...(D.require('ui/thing-words').valuesOf(c.x) || { base: value(brief(c.x.base)), ours: value(brief(c.x.ours)), theirs: value(brief(c.x.theirs)) }) }) }),
            // The element chosen and brought into view in 3D, so that the person sees which one it is.
            options.select && c.element ? basic.button({ icon: 'eye', size: 'sm', variant: 'ghost', title: t('compare.clash.show'), 'aria-label': t('compare.clash.show'), 'data-compare-clash-show': String(c.id), onClick: () => options.select([c.id]) }) : null))));
      }
      /** A value of a conflict in brief: text as it is, anything else as JSON, cut. @param {any} v */
      const brief = (v) => (v === null || v === undefined ? '' : (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 80));
      /** A field that differs, in words. @param {any} f */
      const fieldLine = (f) => { const text = t('compare.field', { name: words.nameOf(f.name), there: value(f.there), here: value(f.here) }); return f.ids && f.ids.length ? h('li', {}, h('span', { text }), leadButton(f)) : h('li', { text }); };
      /** Shows the elements a change of a group, a task or a cost item leads to (P-2098): in 3D, else as the selection. @param {any} x with `guids` and `ids` */
      const leadButton = (x) => { const o = { n: i18n.formatNumber(x.ids.length), all: i18n.formatNumber(x.guids.length) }; const title = t(x.ids.length < x.guids.length ? 'compare.lead.some' : 'compare.lead.tip', o);
        return basic.button({ label: t('compare.lead', o), icon: 'eye', size: 'sm', variant: 'ghost', title, 'data-compare-lead': x.ids.join(' '), onClick: pressed(() => showLed(x.ids), fileThere) }); };
      async function showLed(ids) {
        if (!options.select) { await selectIds(ids); return; }
        // The ids are this version's: its file is drawn first when the other's is.
        if (s.showOther) await toggleOther(); else if (s.changes && s.from === 'there') await showChanges(false);
        options.select(ids);
      }
      /** The changes nearly all changed elements share, a row each that unfolds to the elements and their own values (P-1831). */
      function commonRows(r) {
        return (r.common || []).map((c) => {
          const all = r.changed.filter((e) => e.fields.some((f) => words.isOf(c, f)));
          return h('dm-collapsible', { heading: words.commonText(c), closed: '', 'data-compare-common': c.name },
            h('ul', { class: 'dm-list dm-xs' }, all.slice(0, SHOW).map((e) => { const f = e.fields.find((x) => words.isOf(c, x)); return h('li', { class: 'dm-small' }, h('span', { text: line(e) }), c.kind === 'same' && c.by === undefined ? null : h('ul', { class: 'dm-list dm-xs' }, fieldLine(f))); })),
            c.n > SHOW ? h('p', { class: 'dm-help dm-xs', text: t('compare.more', { n: i18n.formatNumber(c.n - Math.min(SHOW, all.length)) }) }) : null);
        });
      }
      /** What changed: what nearly all share first, then the elements with changes of their own. */
      function changedSection(r) {
        const shared = r.common || [];
        if (!shared.length) return section('changed', 'compare.changed', r.changed, r.counts.changed, true);
        const own = r.changed.map((e) => Object.assign({}, e, { fields: e.fields.filter((f) => !shared.some((c) => words.isOf(c, f))) })).filter((e) => e.fields.length || e.moreFields);
        return h('div', { class: 'dm-stack-sm', 'data-compare-changed': '' },
          h('h4', { text: `${t('compare.changed')} (${i18n.formatNumber(r.counts.changed)})` }),
          commonRows(r),
          own.length ? section('own', 'compare.own', own, own.length, true) : h('p', { class: 'dm-help dm-xs', 'data-compare-own-none': '', text: t('compare.own.none') }));
      }
      /** Samma del, nytt id: the parts paired by place and shape (data/diff-pairs), those that are not sure first and open. @param {any} r */
      function anewSection(r) {
        const n = r.anew ? r.anew.sure + r.anew.unsure : 0;
        if (!n) return null;
        const part = (sure, count) => { const list = r.renewed.filter((e) => e.sure === sure);
          return count ? h('dm-collapsible', { heading: `${t(sure ? 'compare.anew.sure.n' : 'compare.anew.unsure.n')} (${i18n.formatNumber(count)})`, [sure ? 'closed' : 'open']: '', 'data-compare-anew-part': sure ? 'sure' : 'unsure' },
            h('ul', { class: 'dm-list dm-xs' }, list.slice(0, SHOW).map((e) => h('li', { class: 'dm-small' }, h('span', { text: line(e) }), h('ul', { class: 'dm-list dm-xs' }, h('li', { text: t('compare.anew.why.' + e.why) }), fieldLine({ name: 'GlobalId', here: e.guid, there: e.guidThere }))))),
            count > SHOW ? h('p', { class: 'dm-help dm-xs', text: t('compare.more', { n: i18n.formatNumber(count - Math.min(SHOW, list.length)) }) }) : null) : null; };
        return h('div', { class: 'dm-stack-sm', 'data-compare-anew': `${r.anew.sure},${r.anew.unsure}` }, h('h4', { text: `${t('compare.anew')} (${i18n.formatNumber(n)})` }),
          h('p', { class: 'dm-help dm-xs', text: t('compare.anew.hint') }), part(false, r.anew.unsure), part(true, r.anew.sure));
      }
      function section(key, label, list, total, fields) {
        if (!total) return null;
        return h('div', { class: 'dm-stack-sm', ['data-compare-' + key]: '' },
          h('h4', { text: `${t(label)} (${i18n.formatNumber(total)})` }),
          h('ul', { class: 'dm-list dm-xs' }, list.slice(0, SHOW).map((e) => {
            const sub = (fields && e.fields ? e.fields.slice(0, SHOW_FIELDS).map(fieldLine).concat(e.fields.length > SHOW_FIELDS || e.moreFields ? [h('li', { class: 'dm-help', text: t('compare.more', { n: i18n.formatNumber(e.fields.length - SHOW_FIELDS + (e.moreFields || 0)) }) })] : []) : []).concat(steps(e));
            return h('li', { class: 'dm-small' }, h('span', { text: line(e) }), sub.length ? h('ul', { class: 'dm-list dm-xs' }, sub) : null);
          })),
          total > SHOW ? h('p', { class: 'dm-help dm-xs', text: t('compare.more', { n: i18n.formatNumber(total - SHOW) }) }) : null);
      }
      /** A kind that differs and is no element, by itself: groups (G533), property set templates, schedules or costs (P-2093). @param {string} kind @param {any} g */
      function groupSection(kind, g) {
        const part = (key, label, list) => (list.length ? h('div', { [`data-compare-${kind}-${key}`]: String(list.length) }, h('strong', { class: 'dm-small', text: `${t(label)} (${i18n.formatNumber(list.length)})` }),
          h('ul', { class: 'dm-list dm-xs' }, list.slice(0, SHOW).map((e) => h('li', { class: 'dm-small' }, h('span', { text: line(e) }), e.ids && e.ids.length ? leadButton(e) : null, e.fields ? h('ul', { class: 'dm-list dm-xs' }, e.fields.map(fieldLine)) : null))),
          list.length > SHOW ? h('p', { class: 'dm-help dm-xs', text: t('compare.more', { n: i18n.formatNumber(list.length - SHOW) }) }) : null) : null);
        return h('div', { class: 'dm-stack-sm', ['data-compare-' + kind]: '' }, h('h4', { text: t('compare.' + kind) }),
          part('here', 'compare.only.here', g.onlyHere), part('changed', 'compare.changed', g.changed), part('there', 'compare.only.there', g.onlyThere));
      }
      /** The server's instances that no object reaches, or that too many reach to be brought to them (by STEP id only). */
      function instances(key, label, hint, group) {
        if (!group || !group.count) return null;
        const shown = group.list.slice(0, SHOW);
        return h('div', { class: 'dm-stack-sm', ['data-compare-' + key]: String(group.count) },
          h('h4', { text: `${t(label)} (${i18n.formatNumber(group.count)})` }),
          h('p', { class: 'dm-help dm-xs', text: t(hint) }),
          h('ul', { class: 'dm-list dm-xs' }, shown.map((x) => h('li', { class: 'dm-small', text: t(x.objects ? 'compare.instance.objects' : 'compare.instance', { id: '#' + x.id, type: x.type, change: t('compare.change.' + x.change), n: i18n.formatNumber(x.objects) }) }))),
          group.count > shown.length ? h('p', { class: 'dm-help dm-xs', text: t('compare.more', { n: i18n.formatNumber(group.count - shown.length) }) }) : null);
      }
      /** The references that either file has to an instance it lacks: what they lead to could not be compared (P-530). */
      function broken(group) {
        if (!group || !group.count) return null;
        const shown = group.list.slice(0, SHOW);
        return h('div', { class: 'dm-stack-sm', 'data-compare-dangling': String(group.count) },
          h('h4', { text: `${t('compare.dangling')} (${i18n.formatNumber(group.count)})` }),
          h('p', { class: 'dm-warn dm-small', text: t('compare.dangling.hint') }),
          h('ul', { class: 'dm-list dm-xs' }, shown.map((x) => h('li', { class: 'dm-small', 'data-compare-dangling-side': x.side, text: t(x.attribute ? 'compare.dangling.attribute' : 'compare.dangling.line', { id: '#' + x.id, type: x.type, guid: x.guid ? ' ' + x.guid : '', attribute: x.attribute, missing: '#' + x.missing, side: t('compare.side.' + x.side) }) }))),
          group.count > shown.length ? h('p', { class: 'dm-help dm-xs', text: t('compare.more', { n: i18n.formatNumber(group.count - shown.length) }) }) : null);
      }
      /** Nothing to compare with yet: a version is saved here, or the model's versions are opened (G298). */
      function noneYet() {
        const versions = () => D.ensure(['checking'], () => D.require('ui/dialogs').versionsDialog({ datasetId: ds.id })).then(again).catch(failed);
        const failed = (err) => { s.error = String((err && err.message) || err); render(); };
        const again = async () => { await load(); render(); };
        const save = async () => {
          const n = ((await datasets.lookVersions(ds.id)) || []).length + 1;
          const label = await overlays.dialog.prompt(t('versions.label'), { title: t('versions.create'), value: t('versions.default.label', { n }) });
          if (label === null) return;
          await datasets.snapshot(ds.id, label); overlays.toast.show(t('versions.created', { label }), { kind: 'ok' }); await again();
        };
        return h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-help', 'data-compare-none': '', text: t('compare.none') }),
          D.require('data/kinds').of(ds).ownHistory ? null : h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('compare.none.save'), icon: 'plus', size: 'sm', title: t('compare.none.save.tip'), 'data-compare-save': '', onClick: () => { save().catch(failed); } }),
            basic.button({ label: t('bearbeta.versions'), icon: 'history', size: 'sm', variant: 'ghost', title: t('datasets.versions.hint'), 'data-compare-versions': '', onClick: versions })));
      }
      function render() {
        const sel = /** @type {any} */ (h('dm-select', { label: t('compare.with'), inline: '', 'data-compare-with': '' }));
        sel.options = s.choices.map((c) => ({ value: keyOf(c), label: c.label }));
        sel.value = s.choice;
        sel.addEventListener('change', () => { s.choice = sel.value; render(); });
        const r = s.result;
        const besides = r ? words.besides(r) : [];
        const nothing = r && !r.counts.onlyHere && !r.counts.onlyThere && !r.counts.changed && !(r.anew && r.anew.unsure);
        const savers = () => [basic.button({ label: t('compare.csv'), title: t('compare.csv.tip'), icon: 'download', size: 'sm', variant: 'ghost', loading: s.saving, 'data-compare-csv': '', onClick: saveTable }),
          basic.button({ label: t('compare.copy'), title: t('compare.copy.tip'), icon: 'copy', size: 'sm', variant: 'ghost', 'data-compare-copy': '', onClick: copyText })];
        // The other version can be drawn when its file is here, or the server can give it (fetched at the first press).
        const canDraw = !!r && (!!r.other.bytes || !!serverVersionOf(s.of) || !!serverCommitOf(s.of));
        replace(el,
          s.choices.length ? h('div', { class: 'dm-row-wrap' }, sel, basic.button({ title: t('tip.compare.run'), label: t('compare.run'), icon: 'history', size: 'sm', loading: s.busy, 'data-compare-run': '', onClick: pressed(() => run(), chosenThere) })) : noneYet(),
          s.choices.length && !joinWith ? h('label', { class: 'dm-check' }, h('input', { type: 'checkbox', checked: s.only || null, disabled: (!s.only && !chosenCount()) || s.busy || null, title: t('compare.only.tip'), 'data-compare-only-chosen': '', onchange: (ev) => { s.only = !!ev.target.checked; } }),
            h('span', { text: chosenWords() })) : null,
          s.busy ? progress.row() : null,
          s.error ? h('p', { class: 'dm-error', text: s.error }) : null,
          joinWith ? clashSection() : null,
          // Rooms with walls from both sides, each with the way to put it right.
          fits.el,
          r ? h('div', { class: 'dm-stack-sm', 'data-compare-result': '' },
            h('p', { class: 'dm-small', 'data-compare-counts': '', text: t('compare.counts', { other: r.other.label, here: i18n.formatNumber(r.counts.here), there: i18n.formatNumber(r.counts.there), added: i18n.formatNumber(r.counts.onlyHere), removed: i18n.formatNumber(r.counts.onlyThere), changed: i18n.formatNumber(r.counts.changed) }) }),
            r.by ? h('p', { class: 'dm-help dm-xs', 'data-compare-by': r.by, text: t('compare.by.' + r.by) }) : null,
            nothing ? h('p', { class: 'dm-help dm-small', text: t(r.anew && r.anew.sure ? 'compare.same.anew' : besides.length ? 'compare.same.elements' : 'compare.same') }) : options.open ? h('p', { class: 'dm-help dm-xs', 'data-compare-hint': 'open', text: t('compare.hint.open') }) : h('p', { class: 'dm-help dm-xs', 'data-compare-hint': s.changes ? 'changes' : 'versions',
              text: s.changes && partial() ? t('compare.changes.part', { to: r.other.label, n: i18n.formatNumber(r.counts.onlyThere) }) : s.changes ? t('compare.changes.hint', s.from === 'there' ? { from: r.other.label, to: t('compare.changes.here') } : { from: t('compare.changes.here'), to: r.other.label }) : t('compare.hint') }),
            changedOf().shared.length ? h('p', { class: 'dm-help dm-xs', 'data-compare-hint-shared': '', text: t('compare.hint.shared') }) : null,
            broken(r.dangling),
            r.only ? h('p', { class: 'dm-help dm-xs', 'data-compare-only': String(r.only), text: t('compare.only.told', { n: i18n.formatNumber(r.only) }) }) : null,
            r.shapes && r.shapes.unsure ? h('p', { class: 'dm-warn dm-small', 'data-compare-unsure': String(r.shapes.unsure), text: t('compare.shapes.unsure', { n: i18n.formatNumber(r.shapes.unsure) }) }) : null,
            r.anew && r.anew.unmeasured ? h('p', { class: 'dm-warn dm-small', 'data-compare-unmeasured': String(r.anew.unmeasured), text: t('compare.anew.unmeasured', { n: i18n.formatNumber(r.anew.unmeasured) }) }) : null,
            // The server compares what the files say; the shapes themselves only this app (P-1841).
            r.server ? h('p', { class: 'dm-help dm-small', 'data-compare-shapes-server': '', text: t('compare.shapes.server') }) : null,
            r.renamed && r.renamed.length ? h('p', { class: 'dm-help dm-small', 'data-compare-renamed': String(r.renamed.length), text: t('compare.renamed.server', { n: r.renamed.length }) }) : null,
            s.of && !r.server && !r.shapes ? h('p', { class: 'dm-warn dm-small', 'data-compare-shapes-none': '', text: t('compare.shapes.none') }) : null,
            r.truncated ? h('p', { class: 'dm-help dm-xs', text: t('compare.truncated', { n: i18n.formatNumber(modelDiff.MAX_LIST) }) }) : null,
            // Few GlobalIds in common: a new export, most likely; the rest matched on Tag or name (UL-124).
            r.remade ? h('p', { class: 'dm-warn dm-small', 'data-compare-remade': String(r.remade.tag + r.remade.name), text: t('compare.remade', { matched: i18n.formatNumber(r.remade.matched), tag: i18n.formatNumber(r.remade.tag), name: i18n.formatNumber(r.remade.name) }) }) : null,
            nothing ? (r.anew && r.anew.sure ? h('div', { class: 'dm-row-wrap' }, ...savers()) : null) : h('div', { class: 'dm-row-wrap' },
              basic.button({ label: t(s.changes ? 'compare.changes.off' : 'compare.changes'), icon: 'git-branch', size: 'sm', disabled: !canDraw && !partial(), loading: s.fetching, title: t(partial() ? 'compare.changes.part.tip' : 'compare.changes.tip'), 'data-compare-changes': s.changes ? s.from : '', onClick: options.open ? () => options.open(handOver('changes')) : pressed(() => showChanges(), () => !s.changes && !partial() && fileThere()) }),
              s.changes && !partial() ? basic.button({ label: t('compare.changes.swap'), icon: 'arrow-right-left', size: 'sm', variant: 'ghost', title: t('compare.changes.swap.tip'), 'data-compare-changes-swap': '', onClick: pressed(() => showChanges(true, 'swap'), fileThere) }) : null,
              basic.button({ label: t(s.showOther ? 'compare.show.here' : 'compare.show.other'), icon: 'layers', size: 'sm', disabled: !canDraw || s.fetching, title: t('compare.show.other.hint'), 'data-compare-other': '', onClick: options.open ? () => options.open(handOver('other')) : pressed(toggleOther, fileThere) }),
              r.counts.onlyHere + r.counts.changed ? basic.button({ label: t('compare.mark', { n: i18n.formatNumber(r.counts.onlyHere + r.counts.changed) }), title: t('tip.compare.mark'), icon: 'list-checks', size: 'sm', 'data-compare-mark': '', onClick: mark }) : null,
              ...savers()),
            s.changes && !nothing ? h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': t('compare.kinds'), 'data-compare-kinds': '' }, ...kindButtons()) : null,
            joinWith ? null : clashSection(),
            section('only-here', 'compare.only.here', r.onlyHere, r.counts.onlyHere, false),
            changedSection(r),
            anewSection(r),
            section('only-there', 'compare.only.there', r.onlyThere, r.counts.onlyThere, false),
            ...besides.map(([kind, g]) => groupSection(kind, g)),
            r.server || r.plans ? null : h('p', { class: 'dm-help dm-xs', 'data-compare-scope': 'elements', text: t('compare.scope.elements') }),
            ...words.apart(r).map((text) => h('p', { class: 'dm-help dm-xs', 'data-compare-scope': 'plans', text })),
            instances('shared', 'compare.shared', 'compare.shared.hint', r.shared),
            instances('unplaced', 'compare.unplaced', 'compare.unplaced.hint', r.unplaced)) : null,
          renderServer());
      }
      /** The kinds of change as buttons that show them or not, each with its count and colour. */
      function kindButtons() {
        const d = changesOf();
        return ['removed', 'changed', 'shared', 'added'].filter((kind) => (kind === 'shared' ? d.shared.length : kind !== 'added' || !partial())).map((kind) => basic.button({ label: t('compare.kind.' + kind, { n: i18n.formatNumber(d[kind].length) }), size: 'sm', variant: 'ghost',
          pressed: String(!!s.kinds[kind]), title: t('compare.kind.' + kind + '.tip'), 'data-compare-kind': kind, onClick: pressed(() => showKind(kind), fileThere) }));
      }
      // The words of Bara de valda follow the selection.
      const unlisten = selection.subscribe(() => followChosen());
      function destroy() { progress.stop(); fits.stop(); if (rows) rows.destroy(); unlisten(); s.changes = false; publish(); if (s.result && options.preview) { s.result = null; Promise.resolve(options.preview(null)).catch(() => {}); } }
      const ready = load().then(() => {
        if (conflict || joinWith) s.choice = keyOf(serverChoices[0]);
        render();
        return conflict || joinWith ? run({ asked: false }) : options.start ? takeOver(options.start) : undefined;
      }).catch((err) => D.log('compare', err));
      return { el, destroy, followChosen, state: s, ready, load, run, handOver, settle, picks, toggleOther, showChanges, showKind, mark, saveTable, copyText, loadServer, markServer, loadServerVersions, pageHistory, revertTo, adoptLatest, version: versionOf(ds) };
    }
    return { create, versionOf };
  });
})();
