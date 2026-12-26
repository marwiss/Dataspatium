// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Working copies (P-168): the datasets that came from a document on an OpenCDE server, each with what has been done with it here since
 * (the steps, also those made without the net, and the drafts of data/model-drafts), the version it builds on, and what the server was
 * last seen to have. All of it is read from this browser, so that the list also shows without the net; only `check` and `join` ask the
 * server. `join` is the three-way merge of data/ifc-merge: the version the copy came from, the copy as it is, and the server's latest.
 * A clean merge becomes the model (an undoable step) and the copy then builds on the latest; conflicts are kept with the copy, and
 * nothing is changed, until the person has chosen a side for them (Jämför versioner). A table is joined the same way, row by row on
 * a key column (P-772, data/table-merge). The choices made so far are kept with the
 * conflicts, and hold for the values the person saw: when the server has moved on meanwhile, only those whose conflict is unchanged are
 * kept and the rest is asked anew. Before a change of one's own is given up, the model is saved as a version. What was chosen, in words, and the
 * conflict the server kept an upload as stand in the copy's `source` (`chose`, `resolves`) until the next version has told them (P-3060). Nothing is sent to the server here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/work-copies', ['data/datasets', 'platform/storage/idb', 'platform/consent', 'api/connectors', 'api/families/opencde', 'data/ifc-merge', 'data/merge-rooms', 'data/ifc-ops', 'data/model', 'engines/sqlite'], (datasets, idb, consent, connectors, opencde, ifcMerge, mergeRooms, ifcOps, model, sqlite) => {
    const t = (k, p) => D.t(k, p);
    const PREFIX = 'work:';
    /** The conflicts kept with a copy at most; the count is kept whole. */
    const MAX_CONFLICTS = 500;
    /** What the server was last seen to have; `earlier` is the conflicts with a version before the latest, for the choices that still hold. */
    /** @typedef {{documentId: string, base: number, latest: number, number: string, commit: string, checkedAt: string, error: string, conflict: {to: number, n: number, details: any[], picks?: Record<string, string>, before?: any[]}|null, earlier?: any, clash?: string}} Seen `before`: the conflicts of the rounds before, already chosen among; clash: the commit the server kept an upload that did not merge as */
    const listeners = new Set();
    const notify = (id) => { for (const fn of Array.from(listeners)) { try { fn(id); } catch (err) { console.error('[work-copies] listener failed', err); } } };
    const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

    /** The document a dataset is a copy of, or null. @param {any} d */
    function documentOf(d) {
      const cde = d && d.source && d.source.cde;
      return cde && cde.kind === 'document' && cde.connectorId && cde.documentId && Number(cde.versionIndex) >= 1 ? cde : null;
    }
    /** The copy's document with this id: the home in use, or the other one of a model with two (P-2302, data/two-homes). @param {any} d @param {string} [id] */
    function homeAt(d, id) {
      const cde = documentOf(d); const other = cde && d.source.other;
      return !id || !cde || cde.documentId === id ? cde : documentOf({ source: { cde: other && other.documentId === id ? other : null } });
    }
    /** Where what is known of a home is kept: the other home's beside that of the one in use. @param {any} d @param {any} cde */
    const keyOf = (d, cde) => PREFIX + d.id + (cde && d.source && d.source.cde && cde.documentId !== d.source.cde.documentId ? ':other' : '');
    /** Whether the copy is a table, joined by its rows. @param {any} d */
    const isTable = (d) => !!d && (!d.kind || d.kind === 'table');
    /** Whether the copy can be merged here: a table, or an IFC model with its file, not only the server's geometry. @param {any} d */
    const mergeable = (d) => isTable(d) || isModel(d);
    const isModel = (d) => !!d && model.isModel(d) && !model.isDxf(d) && !(d.model && d.model.geometry === 'server');
    const sided = (v) => v === 'ours' || v === 'theirs';
    /** The choices that still hold for new conflicts: those whose conflict has the same three values as when it was chosen for. */
    function holding(picks, before, now) {
      const same = (a, b) => JSON.stringify([a.base, a.ours, a.theirs]) === JSON.stringify([b.base, b.ours, b.theirs]);
      const was = new Map((before || []).map((x) => [String(x.key), x])); const out = {};
      for (const x of now) { const key = String(x.key); const old = was.get(key); const side = picks[key] || picks['*']; if (old && sided(side) && same(old, x)) out[key] = side; }
      return out;
    }

    /** The conflicts chosen among in all rounds of a join, each once. @param {any} had the conflicts kept with the copy */
    const rounds = (had) => (had ? Array.from(new Map((had.before || []).concat(had.details || []).map((/** @type {any} */ x) => [String(x.key), x])).values()) : []);

    /** What the server was last seen to have, as long as the copy builds on the same version as then. @param {any} d @param {string} [id] another home's document @returns {Promise<Seen|null>} */
    async function seen(d, id) {
      const cde = homeAt(d, id);
      return seenIn(cde ? await idb.getSetting(keyOf(d, cde), null) : null, cde);
    }
    /** @param {any} rec @param {any} cde @returns {Seen|null} */
    function seenIn(rec, cde) {
      return rec && cde && rec.documentId === cde.documentId && Number(rec.base) === Number(cde.versionIndex) ? rec : null;
    }
    async function keep(d, patch, id = '') {
      const cde = homeAt(d, id);
      const rec = await idb.changeSetting(keyOf(d, cde), null, (was) => Object.assign({ documentId: cde.documentId, base: Number(cde.versionIndex), latest: 0, number: '', commit: '', checkedAt: '', error: '', conflict: null }, seenIn(was, cde), patch));
      notify(d.id);
      return rec;
    }

    /**
     * The history of a dataset. One that is not open is read from its file in an engine of its own, ended afterwards, so that a list
     * of large models does not leave them all in memory. @param {string} id
     */
    async function logOf(id) {
      if (datasets.contentMarker(id)) return datasets.log(id);
      const bytes = await datasets.bytesOf(id);
      const engine = new sqlite.SqliteEngine();
      try {
        await engine.start();
        await engine.open(bytes); // bytesOf gives a copy of its own
        const res = await engine.exec('select ts, action, details from _log order by rowid');
        return (res[0] ? res[0].values : []).map((r) => { let details = null; try { details = JSON.parse(r[2]); } catch (_e) { details = r[2]; } return { ts: r[0], action: r[1], details }; });
      } finally { engine.terminate(); }
    }
    /** The counts of the copies as they were last read, so that a list drawn again does not read their files again. @type {Map<string, {key: string, n: number}>} */
    const counted = new Map();
    /** How many steps have changed a copy since it was fetched or sent. @param {any} d */
    async function stepsOf(d) {
      const since = String(documentOf(d).fetchedAt || '');
      const key = `${await datasets.version(d.id)}|${since}`;
      const had = counted.get(d.id);
      if (had && had.key === key) return had.n;
      const entries = await logOf(d.id);
      const steps = isModel(d) ? await ifcOps.stepsSinceFetch(d.id, entries) : null;
      const n = steps ? Math.max(steps.descriptions.length, steps.steps.length) : entries.filter((e) => e.action === 'op' && (!since || String(e.ts) > since)).length;
      counted.set(d.id, { key, n });
      return n;
    }
    /**
     * How a copy stands. `state`: conflict (a merge stopped), both (changed here and on the server), newer (only the server has
     * changed), changed (only here), same, or unchecked (nothing changed here, the server never asked).
     * @param {any} d @returns {Promise<{id: string, name: string, connectorId: string, host: string, project: string, documentId: string, base: number, steps: number, drafts: number, mergeable: boolean, table: boolean, seen: Seen|null, state: string}|null>}
     */
    async function facts(d) {
      const cde = documentOf(d);
      if (!cde) return null;
      const [rec, steps, drafts] = await Promise.all([seen(d), stepsOf(d), idb.getDrafts(d.id).catch(() => [])]);
      const newer = !!rec && Number(rec.latest) > Number(cde.versionIndex);
      const state = rec && rec.conflict ? 'conflict' : newer ? (steps ? 'both' : 'newer') : steps ? 'changed' : rec && rec.checkedAt ? 'same' : 'unchecked';
      return { id: d.id, name: d.name, connectorId: cde.connectorId, host: String(cde.host || ''), project: String(cde.projectName || ''), documentId: String(cde.documentId), base: Number(cde.versionIndex),
        steps, drafts: drafts.reduce((n, x) => n + (Array.isArray(x.ops) ? x.ops.length : 0), 0), mergeable: mergeable(d), table: isTable(d), seen: rec, state };
    }
    /** The copies among some datasets, those with something to do first. @param {any[]} list */
    async function list(list) {
      const ORDER = ['conflict', 'both', 'changed', 'newer', 'unchecked', 'same'];
      const out = [];
      for (const d of list) { const f = await facts(d).catch((err) => { D.log('work-copies', err); return null; }); if (f) out.push(f); }
      return out.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.name.localeCompare(b.name));
    }

    /** The source of a copy, signed in, or an error in words. @param {any} cde */
    async function sourceOf(cde) {
      if (offline()) throw new Error(t('work.err.offline'));
      const connector = await connectors.get(cde.connectorId);
      if (!connector) throw new Error(t('cde.err.noconnector', { host: cde.host || '' }));
      if (!opencde.signedIn(connector)) throw new Error(t('opencde.err.signin.first', { name: connector.name }));
      return connector;
    }
    /** Keep what a server said of a copy's latest version, also when something else asked it. @param {any} d @param {any} version a DocumentVersion @param {string} [commit] */
    async function told(d, version, commit) {
      if (!documentOf(d) || !version) return null;
      const had = await seen(d);
      const latest = Number(version.version_index) || 0;
      // Another version came after the one the conflicts were found against: they are to be found anew.
      const stands = !!(had && had.conflict && had.conflict.to === latest);
      return keep(d, Object.assign({ latest, number: String(version.version_number || latest), checkedAt: new Date().toISOString(), error: '',
        conflict: had && stands ? had.conflict : null, earlier: had && had.conflict && !stands ? had.conflict : (had && had.earlier) || null }, commit === undefined ? {} : { commit }));
    }
    /**
     * Ask the servers for the latest version of some copies, one question per server. `ask: false` never asks the person for anything:
     * without the consent kept, or signed out, the server is left alone.
     * @param {any[]} ds @param {{ask?: boolean}} [options] @returns {Promise<{checked: number, errors: string[]}>}
     */
    async function check(ds, options = {}) {
      const by = new Map();
      for (const d of ds) { const cde = documentOf(d); if (cde) by.set(cde.connectorId, (by.get(cde.connectorId) || []).concat([d])); }
      let checked = 0; const errors = [];
      for (const group of by.values()) {
        try {
          const connector = await sourceOf(documentOf(group[0]));
          await consent.require('opencde', { host: opencde.hostOf(connector.baseUrl), ask: options.ask });
          const versions = await opencde.documentVersions(connector, Array.from(new Set(group.map((d) => String(documentOf(d).documentId)))));
          for (const d of group) {
            const cde = documentOf(d);
            const v = versions.find((x) => String(x.document_id) === String(cde.documentId));
            if (!v) { await keep(d, { checkedAt: new Date().toISOString(), error: t('work.err.gone') }); continue; }
            const had = await seen(d);
            // The commit the copy builds on, where the server keeps the history in git; it never changes, so it is asked for once.
            const commit = had && had.commit ? had.commit : options.ask === false ? '' : await opencde.versionCommit(connector, cde.documentId, Number(cde.versionIndex)).then((c) => (c ? c.commit : ''), () => '');
            await told(d, v, commit);
            checked++;
          }
        } catch (err) { errors.push(String((err && err.message) || err)); }
      }
      return { checked, errors };
    }

    /** The choices made so far among a copy's conflicts, kept for the next time they are shown. @param {string} id @param {Record<string, string>} picks @param {string} [document] another home's document */
    async function choose(id, picks, document) {
      const d = await datasets.get(id); const cde = d ? homeAt(d, document) : null;
      await idb.changeSetting(d ? keyOf(d, cde) : PREFIX + id, null, (was) => { const rec = seenIn(was, cde); return rec && rec.conflict ? Object.assign({}, rec, { conflict: Object.assign({}, rec.conflict, { picks: Object.assign({}, picks) }) }) : undefined; });
    }

    /** The server refused an upload of the copy and kept it as a commit of its own: named by the version that settles it. @param {string} id @param {any} commit @param {string} [document] another home's */
    async function clashed(id, commit, document) {
      const d = await datasets.get(id);
      if (commit && d && homeAt(d, document)) await keep(d, { clash: String(commit) }, document);
    }
    /** The longest text of choices kept, under what a server takes in a message by default. */
    const MAX_CHOSE = 1800;
    /**
     * What was chosen, added in words to what waits to be told already; at most MAX_CHOSE, in whole lines. A fault never stops the join.
     * @param {string} was @param {any[]} list the conflicts @param {Record<string, string>} picks @param {number} to @returns {Promise<string>}
     */
    async function choiceText(was, list, picks, to) {
      try {
        const groups = await D.ensure(['dela'], () => D.require('ui/share/conflict-groups'));
        const text = groups.noteOf(list, picks, t('cde.merge.side.theirs', { latest: String(to) }));
        if (!text || was.includes(text)) return was;
        const lines = (was ? [was] : []).concat(text.split('\n')); let n = 0;
        const fit = lines.filter((x) => (n += x.length + 1) <= MAX_CHOSE); return fit.length < lines.length ? fit.join('\n') + '\n…' : fit.join('\n');
      } catch (err) { D.log('work-copies', 'the choices in words', err); return was; }
    }

    /** The copies being joined, so that two presses never merge twice. @type {Set<string>} */
    const joining = new Set();
    /**
     * Join a copy with the server's latest version. @param {string} id
     * @param {{choices?: Record<string, string>, key?: string, onProgress?: (share: number) => void, document?: string, python?: () => Promise<boolean>}} [options] python: asks whether Python may start, when rooms wait for it (without it they wait); document: the shared document of a
     *   model with two homes, joined without changing home (P-2302); choices: the side kept per
     *   conflict, as chosen among the conflicts kept with the copy; key: the column that tells a table's rows, remembered in the dataset
     * @returns {Promise<{state: 'same'|'joined'|'conflicts'|'lost'|'key', from: number, to: number, conflicts: any[], drafts: number, picks?: Record<string, string>, moved?: boolean, saved?: string, keys?: string[], table?: boolean, note?: string, rooms?: any}>}
     *   rooms: how it stands with the rooms both sides changed around (data/merge-rooms), null when there are none
     *   key: the column that tells a table's rows is to be chosen among `keys` (none: no column can); note: what came into a table, or what went back with the choices in a model
     *   picks: the choices that still hold for the conflicts; moved: the server had a later version than the one chosen for, so the
     *   conflicts are shown again; saved: the name of the version the model was saved as before a change of one's own was given up
     *   lost: the files' encoding is unsure and characters would be lost, so nothing was changed (Dela asks for the encoding)
     */
    async function join(id, options = {}) {
      if (joining.has(id)) throw new Error(t('work.err.busy'));
      joining.add(id);
      try {
        const d = await datasets.get(id);
        const cde = homeAt(d, options.document); const home = cde ? String(cde.documentId) : '';
        if (!cde || !mergeable(d) || (home !== String(d.source.cde.documentId) && isTable(d))) throw new Error(t('op.err.ifc.notmodel'));
        const connector = await sourceOf(cde);
        const from = Number(cde.versionIndex);
        const got = await opencde.newerVersion(connector, { source: { cde } });
        const to = got.newer ? Number(got.version.version_index) : from;
        const drafts = (await idb.getDrafts(id).catch(() => [])).length;
        // The rooms an earlier merge left, read before the copy moves to another version; also worked out when there is nothing new to take in.
        const held = isTable(d) ? [] : await mergeRooms.due(id);
        if (!(to > from)) { await keep(d, { latest: from, checkedAt: new Date().toISOString(), error: '', conflict: null, earlier: null }, home); return { state: 'same', from, to: from, conflicts: [], drafts, rooms: held.length ? await settleRooms(id, null, held, null, options) : null }; }
        const table = isTable(d) ? await D.ensure(['recipes'], () => D.require('data/table-merge')) : null;
        if (table && options.key) await table.remember(id, options.key);
        const base = table ? await opencde.baseFile(connector, cde) : (await opencde.baseBytesOf(connector, String(cde.documentId), from)).bytes;
        const theirs = await opencde.baseFile(connector, { documentId: cde.documentId, versionIndex: to });
        await datasets.ensureOpen(id);
        const mark = datasets.contentMarker(id);
        const rec = await seen(d, home);
        const had = (rec && (rec.conflict || rec.earlier)) || null;
        const given = options.choices && Object.values(options.choices).some(sided) ? options.choices : null;
        // The choices were made for the values of the version the conflicts were found against, not for a later one.
        const moved = !!given && !!had && had.to !== to;
        const how = Object.assign({ onProgress: options.onProgress, cde }, given && !moved ? { choices: given } : {});
        const theirName = String((got.version.file_description && got.version.file_description.name) || (d.source && d.source.fileName) || 'data.csv');
        const result = table ? await table.mergeDataset(id, { base: { bytes: base, name: String(cde.fileName || (d.source && d.source.fileName) || theirName) }, theirs: { bytes: theirs, name: theirName } }, how) : await ifcMerge.mergeModel(id, base, theirs, how);
        const number = String(got.version.version_number || to);
        if (result.keys) return { state: 'key', from, to, conflicts: [], drafts, keys: result.keys, table: true };
        if (!result.ok) {
          const details = table ? result.conflicts : ifcMerge.details(result.conflicts, { versionIndex: to });
          const picks = moved ? holding(given || {}, had && had.details, details) : Object.assign({}, given || holding((had && had.picks) || {}, had && had.details, details));
          await keep(d, { latest: to, number, checkedAt: new Date().toISOString(), error: '', conflict: { before: given && !moved ? rounds(had) : [], to, n: details.length, details: details.slice(0, MAX_CONFLICTS), picks, ...(table ? { table: true } : {}) }, earlier: null }, home);
          return { state: 'conflicts', from, to, conflicts: details, drafts, picks, moved, table: !!table };
        }
        if (!table && ifcMerge.reading(result.stats).lost > 0) return { state: 'lost', from, to, conflicts: [], drafts };
        const { saved, text } = await ifcMerge.saveFirst(id, result, { version: to, mark });
        await (table || ifcMerge).adopt(id, result, { version: to, description: t('cde.merge.log', { latest: String(to), base: String(from) }) + text });
        const merged = D.require('data/recipes').undoMark(id); const meta = await datasets.get(id);
        // The fetch time stays: the steps since then are still the person's own, now on top of the latest version.
        const side = String(meta.source.cde.documentId) === home ? 'cde' : 'other'; const was = meta.source[side];
        const chose = given && !moved ? await choiceText(String(was.chose || ''), rounds(had), given, to) : was.chose; const resolves = (rec && rec.clash) || was.resolves;
        await datasets.updateMeta(id, { source: Object.assign({}, meta.source, { [side]: Object.assign({}, was, chose ? { chose } : {}, resolves ? { resolves } : {}, { versionIndex: to, reference: opencde.versionReference(connector, got.version) }, table ? { fileName: theirName } : {}) }) });
        if (!table) {
          await opencde.seedStepIds(connector, id, String(cde.documentId), to);
          await opencde.keepBase(connector, String(cde.documentId), to, theirs);
        }
        await keep(await datasets.get(id), { latest: to, number, commit: '', checkedAt: new Date().toISOString(), error: '', conflict: null, earlier: null }, home);
        const rooms = table ? null : await settleRooms(id, result, held, merged, options);
        return { state: 'joined', from, to, conflicts: [], drafts, picks: {}, saved, table: !!table, note: table ? table.note(result) : ifcMerge.tells(result).join(' '), rooms, outlines: table ? [] : result.outlines || [], mark: table ? null : merged };
      } finally { joining.delete(id); }
    }

    /**
     * The rooms both sides changed around, after the join (P-259, P-3061): kept with the copy until their boundary surfaces are worked
     * out anew, at once when Python runs or may start. A fault never takes the join back; it is told.
     * @param {string} id @param {any} result the merge's, or null when only what an earlier one left is worked out @param {any[]} held @param {any} mark the merge's undo mark @param {any} options join's
     */
    async function settleRooms(id, result, held, mark, options) {
      let left = /** @type {any} */ (null);
      try {
        left = await mergeRooms.gather(id, result, held); if (!left || !left.rooms.length) return left;
        const cde = documentOf(await datasets.get(id)); await mergeRooms.keepDue(id, left, cde ? Number(cde.versionIndex) : null);
        if (mergeRooms.ready() || (options.python && (await options.python()))) await mergeRooms.recompute(id, left, mark);
        return left;
      } catch (err) { D.log('work-copies', 'the rooms after the join', err); return Object.assign(left || { rooms: held, nameless: 0, through: [] }, { state: 'failed', detail: String((err && err.message) || err) }); }
    }

    /** What a join gave, in words, for the button and for the command. @param {string} name @param {any} r `join`'s answer @returns {string} */
    function words(name, r) {
      const key = r.state === 'key' ? (r.keys.length ? 'tablejoin.stopped' : 'tablejoin.nokey') : r.table && r.state === 'conflicts' ? 'tablejoin.conflicts' : 'work.join.' + r.state;
      return t(key, { name, n: r.conflicts.length, from: String(r.from), to: String(r.to) }) + (r.state === 'joined' && r.drafts ? ' ' + t('work.join.drafts') : '') + (r.rooms ? ' ' + mergeRooms.words(r.rooms) : '') + (r.note ? ' ' + r.note : '') + (r.saved ? ' ' + t('work.join.saved', { name: r.saved }) : '');
    }

    /** What a model has that was never sent: its steps and drafts. @param {any} d */
    async function unsent(d) { const f = await facts((await datasets.get(d.id)) || d); return f ? f.steps + f.drafts : 0; }
    /**
     * The server's version in the model's place, an undoable step (Uppdatera till version N and `cde_update_dataset`): a model with steps
     * never sent is kept as a version first. Whoever calls has asked the person. @param {any} connector @param {string} id
     * @param {any} version a DocumentVersion @param {number} steps those never sent @returns {Promise<{number: string, saved: string|null, ownNames: string}>}
     */
    async function adopt(connector, id, version, steps) {
      const number = String(version.version_number || version.version_index); const saved = steps ? t('work.saved.adopt', { version: number }) : null;
      if (saved) await datasets.snapshot(id, saved);
      const { ownNames = '' } = await opencde.adoptStored(connector, id, version) || {};
      return { number, saved, ownNames };
    }

    datasets.subscribe((type, payload) => { if (type === 'deleted' && payload && payload.id) { counted.delete(payload.id); for (const end of ['', ':other']) idb.deleteSetting(PREFIX + payload.id + end).catch(() => {}); } });
    return { documentOf, sourceOf, unsent, adopt, isTable, mergeable, seen, facts, list, check, told, clashed, join, words, choose, offline, subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
  });
})();
