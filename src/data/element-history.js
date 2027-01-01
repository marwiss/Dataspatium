// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One element's history (P-844): what became of it from one version of the model to the next, when, and who the file or the server
 * says did it. The versions are those already there: the ones saved with the model here, and on a server that keeps them (Dataregium)
 * the document's own, asked for only when the person presses. Nothing new is written down to make it.
 *
 * Here every saved version is opened in turn and the element looked up by its GlobalId, or by one it had before (data/guid-moves): its
 * attributes, its properties and its placement against the version before (data/model-diff `fieldsOf`), and its IfcOwnerHistory, which
 * names whoever last wrote it when the program that did filled it in. The steps taken in the app that name the element come from the
 * dataset's own history. The shape is compared too, when the two files write it otherwise (data/shape-marks, analysis/shape-compare).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/element-history', ['data/datasets', 'data/model', 'data/model-diff', 'data/ifc-step', 'data/guid-moves', 'data/step-text', 'data/step-attr'], (datasets, model, modelDiff, ifcStep, guidMoves, stepText, stepAttr) => {
    /** The most saved versions opened, the newest; and the server's versions compared at a press. */
    const MOST = 20;
    const PAGE = 10;
    const STEPS = 200;
    /** Users that name nobody: the app's own neutral one, and what other programs write for no one. */
    const NOBODY = /^(user|unknown|undefined|none|nn|-|\s*)$/i;

    /** The GlobalIds an element has had, its own first. @param {string} guid @param {Record<string, string>} moves {was: now} @returns {string[]} */
    const namesOf = (guid, moves) => [guid].concat(Object.keys(moves || {}).filter((was) => moves[was] === guid && was !== guid));

    /** A record's arguments as values. @param {string} line */
    const argsOf = (line) => { const rec = stepAttr.parseRecord(String(line || '').trim()); return rec ? { id: rec.id, cls: rec.cls, args: rec.args.map((a) => { try { return stepAttr.parseValue(a.text); } catch (_e) { return { k: 'null' }; } }) } : null; };
    const ref = (v) => (v && v.k === 'ref' ? v.v : null);
    const text = (v) => (v && v.k === 'typed' ? text(v.v) : v && v.k === 'str' ? String(v.v).trim() : '');
    /**
     * Who the file says last wrote an element: its IfcOwnerHistory's person (the last to modify it, else the owner), program and time.
     * Null without one. @param {Uint8Array} bytes @param {number} id its STEP id
     * @returns {Promise<{who: string, app: string, at: string, action: string}|null>}
     */
    async function ownerOf(bytes, id) {
      const file = await stepText.open(bytes);
      try {
        const near = async (of) => new Map((await file.neighbours([of])).text.split('\n').map(argsOf).filter(Boolean).map((r) => [/** @type {any} */ (r).id, /** @type {any} */ (r)]));
        const around = await near(id);
        const own = around.get(id); const history = own && around.get(ref(own.args[1]));
        if (!history || history.cls !== 'IFCOWNERHISTORY') return null;
        const [user, program, , action, modified, by, byProgram, created] = history.args;
        const personId = ref(by) || ref(user); const appId = ref(by) && ref(byProgram) ? ref(byProgram) : ref(byProgram) || ref(program);
        const person = personId ? await near(personId) : new Map(); const both = person.get(personId);
        const p = both ? person.get(ref(both.args[0])) : null; const o = both ? person.get(ref(both.args[1])) : null;
        const named = p ? [text(p.args[2]), text(p.args[1])].filter((x) => !NOBODY.test(x)).join(' ') || (NOBODY.test(text(p.args[0])) ? '' : text(p.args[0])) : '';
        const org = o ? text(o.args[1]) : '';
        const app = appId ? (await near(appId)).get(appId) : null;
        const seconds = modified && modified.k === 'num' && modified.v > 0 ? modified.v : created && created.k === 'num' && created.v > 0 ? created.v : 0;
        return { who: [named, named && !NOBODY.test(org) ? org : ''].filter(Boolean).join(', '), app: app ? text(app.args[2]) : '', at: seconds ? new Date(seconds * 1000).toISOString() : '', action: action && action.k === 'enum' ? action.v : '' };
      } finally { file.close(); }
    }

    /** An element in one version: null when it is not there. @param {any} engine @param {Uint8Array|null} bytes @param {string[]} names */
    async function stateOf(engine, bytes, names) {
      const columns = await engine.exec("select name from pragma_table_info('data')");
      const known = (columns[0] ? columns[0].values : []).map((v) => String(v[0]));
      const fields = modelDiff.FIELDS.filter((f) => known.includes(f));
      for (const guid of names) {
        const got = await engine.exec(`select ${['id'].concat(fields).join(', ')} from data where guid = ? limit 1`, [guid]);
        if (!got[0] || !got[0].values.length) continue;
        const row = got[0].values[0]; const id = Number(row[0]);
        const has = await engine.exec("select count(*) from sqlite_master where type = 'table' and name = '_properties'");
        const props = new Map();
        if (Number(has[0].values[0][0])) { const r = await engine.exec('select uppsattning, namn, varde from _properties where id = ?', [id]); for (const x of (r[0] ? r[0].values : [])) props.set(`${x[0] || ''}.${x[1] || ''}`, x[2]); }
        // A file the reader cannot read only leaves out the placement and the owner.
        const read = bytes ? await ifcStep.shapes(bytes).catch(() => null) : null; const place = (read && read.places[guid]) || null; const mark = read ? read.marks[guid] || '' : null;
        const owner = bytes ? await ownerOf(bytes, id).catch((err) => { D.log('element-history', err); return null; }) : null;
        const own = (await modelDiff.ownReader(engine, id)).of(id);
        return { guid, id, own, fields: Object.fromEntries(fields.map((f, i) => [f, row[i + 1]])), props, place, mark, owner };
      }
      return null;
    }
    const sameOwner = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);

    /**
     * What the versions say, newest first, from the states in time's order.
     * @param {Array<{n: number|null, label: string, ts: string, server?: number|null, state: any}>} versions
     * @returns {{rows: any[], same: number}} rows of {kind: 'first'|'added'|'removed'|'changed', n, label, ts, since, server, owner, fields};
     *   owner only when it is not the version before's; same: how many versions left the element as it was
     */
    function rowsOf(versions) {
      const rows = []; let same = 0;
      versions.forEach((v, i) => {
        const before = i ? versions[i - 1] : null; const was = before ? before.state : null; const now = v.state;
        const row = (kind, fields) => rows.push({ kind, n: v.n, label: v.label, ts: v.ts, since: before ? before.ts : '', server: v.server || null, owner: now && (!was || !sameOwner(now.owner, was.owner)) ? now.owner : null, fields });
        if (now && !before) row('first', []);
        else if (now && !was) row('added', []);
        else if (!now && was) row('removed', []);
        else if (now) { const fields = modelDiff.withShape(modelDiff.fieldsOf(now, was), v.said, was.place); if (fields.length) row('changed', fields); else same++; }
      });
      return { rows: rows.reverse(), same };
    }

    /**
     * An element's history in the versions saved with the model, and the steps in the app that name it.
     * @param {string} datasetId @param {string} guid
     * @param {{onProgress?: (done: number, total: number) => void, stopped?: () => boolean}} [hooks]
     * @returns {Promise<{rows: any[], same: number, versions: number, older: number, steps: Array<{ts: string, text: string, by: string}>}|null>}
     *   older: the versions beyond the newest MOST, which are not opened; null when stopped
     */
    async function read(datasetId, guid, hooks = {}) {
      const names = namesOf(guid, await guidMoves.of(datasetId));
      const meta = await datasets.get(datasetId);
      const saved = (await datasets.listVersions(datasetId)).slice().sort((a, b) => a.n - b.n); const list = saved.slice(-MOST);
      const versions = [];
      let before = /** @type {{state: any, bytes: Uint8Array|null}|null} */ (null);
      /** The version with what its triangles say against the one before, when the two files write the element's shape otherwise. */
      const against = async (v, bytes) => {
        const [now, was] = [v.state, before && before.state];
        if (now && was && bytes && before.bytes && now.mark !== null && was.mark !== null && now.mark !== was.mark) v.said = (await modelDiff.judge(bytes, before.bytes, [{ a: now.id, b: was.id, type: String(now.fields.typ || '').toUpperCase(), pa: now.place, pb: was.place }])).get(now.id);
        before = { state: now, bytes }; versions.push(v);
      };
      const total = list.length + 1; const stopped = hooks.stopped || (() => false);
      for (const v of list) {
        if (stopped()) return null;
        if (hooks.onProgress) hooks.onProgress(versions.length, total);
        // A version whose file is gone is passed over; the next is then set against the one before it.
        const other = await modelDiff.openOther({ datasetId, snapshot: v.n }).catch((err) => { D.log('element-history', err); return null; });
        if (!other) continue;
        try { await against({ n: v.n, label: v.label || '', ts: v.ts || '', server: v.cde ? v.cde.versionIndex : null, state: await stateOf(other.engine, other.bytes, names) }, asBytes(other.bytes)); } finally { other.release(); }
      }
      if (stopped()) return null;
      if (hooks.onProgress) hooks.onProgress(versions.length, total);
      const handle = await datasets.ensureOpen(datasetId); const file = await model.original(datasetId).catch(() => null);
      const cde = meta && meta.source && meta.source.cde;
      await against({ n: null, label: '', ts: (meta && meta.updatedAt) || '', server: cde && cde.versionIndex ? Number(cde.versionIndex) : null, state: await stateOf(handle.engine, file ? asBytes(file.bytes) : null, names) }, file ? asBytes(file.bytes) : null);
      return Object.assign(rowsOf(versions), { versions: versions.length, older: saved.length - list.length, steps: await stepsOf(handle.engine, names) });
    }
    const asBytes = (b) => (b instanceof Uint8Array ? b : b ? new Uint8Array(b) : null);
    /** The steps of the dataset's history that name the element, newest first. @param {any} engine @param {string[]} names */
    async function stepsOf(engine, names) {
      const r = await engine.exec(`select ts, details from _log where ${names.map(() => 'instr(details, ?) > 0').join(' or ')} order by rowid desc limit ${STEPS}`, names);
      return (r[0] ? r[0].values : []).map((x) => { let d = null; try { d = JSON.parse(x[1]); } catch (_e) { d = null; } return { ts: String(x[0] || ''), text: String((d && d.description) || ''), by: String((d && (d.by || d.author)) || '') }; }).filter((x) => x.text);
    }

    /**
     * An element's part in a server's diff of a version (`a`, the newer) against the one before it (`b`).
     * @param {any} json api/families/opencde versionDiff's answer @param {string[]} names the GlobalIds the element has had @param {string} [unit] the file's length unit
     * @returns {{kind: 'added'|'removed'|'changed'|'same'|'unknown', fields: any[]}} unknown: the server cut its answer and the
     *   element is not in what it gave
     */
    function fromDiff(json, names, unit = '') {
      const find = (list) => (Array.isArray(list) ? list : []).find((e) => e && names.includes(String(e.guid)));
      const now = find(json.removed); const was = find(json.added); const changed = find(json.changed);
      if (now && was) return { kind: 'changed', fields: [{ name: 'GlobalId', here: String(now.guid), there: String(was.guid) }] };
      if (now) return { kind: 'added', fields: [] };
      if (was) return { kind: 'removed', fields: [] };
      if (changed) return { kind: 'changed', fields: modelDiff.serverFields(changed.attributes, unit, { scale: json.unit_scale, moved: changed.moved }) };
      return { kind: json.truncated ? 'unknown' : 'same', fields: [] };
    }
    /**
     * The versions a server's history does not list because their file is the one of the version before (G745): git has no change to show
     * for them. Counted from the oldest listed to the latest there is, since what lies before the history is not known.
     * @param {any[]} entries opencde.history's @param {number} [latest] the document's latest version @returns {number[]} rising
     */
    function unchangedOf(entries, latest = 0) {
      const listed = new Set((entries || []).filter((e) => e.versionIndex && e.kind !== 'conflict' && e.kind !== 'proposal').map((e) => e.versionIndex));
      if (!listed.size) return [];
      const all = Array.from(listed); const out = [];
      for (let n = Math.min(...all), end = Math.max(latest || 0, ...all); n <= end; n++) if (!listed.has(n)) out.push(n);
      return out;
    }
    /** The number of the document's latest version; 0 when the server does not say. @param {any} opencde @param {any} connector @param {string} documentId @returns {Promise<number>} */
    async function latestOf(opencde, connector, documentId) {
      if (!opencde.documentVersions) return 0;
      const list = await opencde.documentVersions(connector, [documentId]).catch((/** @type {any} */ err) => { D.log('element-history', err); return []; });
      return list.reduce((/** @type {number} */ n, /** @type {any} */ v) => (!v.document_id || v.document_id === documentId ? Math.max(n, Number(v.version_index) || 0) : n), 0);
    }
    /** Numbers as a person lists them, those that follow each other as one. @param {number[]} list rising @returns {string[]} */
    function rangesOf(list) {
      const out = /** @type {number[][]} */ ([]);
      for (const n of list) { const last = out[out.length - 1]; if (last && last[1] === n - 1) last[1] = n; else out.push([n, n]); }
      return out.flatMap(([a, b]) => (a === b ? [String(a)] : b === a + 1 ? [String(a), String(b)] : [`${a}–${b}`]));
    }
    /** The most versions asked who approved them: the newest of those that touched the element. */
    const ASKED = 20;
    /**
     * The same out of the server's own history of the element (Dataregium's `ifc_history`), one answer for all versions: also that it was
     * taken away and came back. Null when the server has none; then its versions are compared one at a time (readServer). An element that
     * had another GlobalId here is asked for by that too, and where one gives way to the other in a version it was given a new one.
     * Who approved a version made of a proposal stands in the version's metadata. @param {any} opencde @param {any} connector
     * @param {string} documentId @param {string[]} names @param {{unit?: string, stopped?: () => boolean}} [options]
     * @returns {Promise<{whole: true, rows: any[], waiting: number[], untold: number[]}|null>} the rows newest first
     */
    async function readWhole(opencde, connector, documentId, names, options = {}) {
      if (!opencde.elementHistory) return null;
      const answers = /** @type {any[]} */ ([]);
      for (const guid of names) { const got = await opencde.elementHistory(connector, documentId, guid); if (!got) return null; answers.push(got); if (options.stopped && options.stopped()) break; }
      const by = /** @type {Map<number, any[]>} */ (new Map());
      answers.forEach((a, i) => { for (const x of a.steps) by.set(x.versionIndex, (by.get(x.versionIndex) || []).concat([Object.assign({ guid: names[i] }, x)])); });
      const rows = Array.from(by.keys()).sort((a, b) => b - a).map((version) => {
        const steps = /** @type {any[]} */ (by.get(version)); const came = steps.find((x) => x.change === 'added' || x.change === 'returned'); const went = steps.find((x) => x.change === 'removed'); const moved = came && went;
        const x = moved ? came : steps.find((s) => s.change === 'changed') || came || went || steps[0];
        // A step's `old` is the version before; a comparison is asked for with the later version first, and there `old` is the later.
        const fields = moved ? [{ name: 'GlobalId', here: came.guid, there: went.guid }] : modelDiff.serverFields(x.attributes.map((/** @type {any} */ f) => Object.assign({}, f, { old: f.new, new: f.old })), options.unit, { moved: x.moved, back: true });
        return { kind: moved ? 'changed' : x.change, version, author: x.author, ts: x.date, subject: '', fields, approved: '' };
      });
      if (opencde.versionMetadata) {
        await Promise.all(rows.slice(0, ASKED).map(async (r) => {
          const list = await opencde.versionMetadata(connector, documentId, r.version).catch((/** @type {any} */ err) => { D.log('element-history', 'who approved version ' + r.version + ' was not read', err); return []; });
          const e = (Array.isArray(list) ? list : []).find((/** @type {any} */ m) => m && m.name === 'approved_by'); const v = e ? (Array.isArray(e.value) ? e.value[0] : e.value) : ''; r.approved = String(v || '');
        }));
      }
      return { whole: true, rows, waiting: answers[0].waiting, untold: answers[0].untold };
    }
    /**
     * An element's history in the document's versions on the server: who gave each version, when, and what it did to the element. The
     * versions are compared by the server, PAGE of them at a time from the newest. Null when the server keeps no history or compares
     * no versions.
     * @param {any} opencde api/families/opencde @param {any} connector @param {string} documentId @param {string[]} names
     * @param {{skip?: number, onProgress?: (done: number, total: number) => void, stopped?: () => boolean, unit?: string}} [options] skip: versions already read; unit: the file's length unit
     * @returns {Promise<{rows: any[], same: number, read: number, total: number}|null>} rows of {kind, version, author, ts, subject, fields}
     */
    async function readServer(opencde, connector, documentId, names, options = {}) {
      const page = await opencde.history(connector, documentId, { top: opencde.HISTORY_MAX });
      if (!page) return null;
      const seen = new Set();
      const list = page.entries.filter((e) => e.versionIndex && (e.kind === 'version' || e.kind === 'upload' || e.kind === 'proposal') && !seen.has(e.versionIndex) && seen.add(e.versionIndex)).sort((a, b) => b.versionIndex - a.versionIndex);
      const from = options.skip || 0; const part = list.slice(from, from + PAGE); const rows = []; let same = 0;
      const unchanged = unchangedOf(page.entries, await latestOf(opencde, connector, documentId));
      for (let i = 0; i < part.length; i++) {
        if (options.stopped && options.stopped()) return { rows, same, read: from + i, total: list.length, unchanged };
        if (options.onProgress) options.onProgress(i, part.length);
        const e = part[i]; const before = list[from + i + 1];
        const row = (kind, fields) => rows.push({ kind, version: e.versionIndex, author: e.author, ts: e.date, subject: e.subject, fields });
        // The oldest has nothing before it: only a list cut short tells of that.
        if (!before) { row(page.more ? 'unknown' : 'oldest', []); continue; }
        let json;
        try { json = await opencde.versionDiff(connector, documentId, e.versionIndex, before.versionIndex); } catch (err) {
          // A version that is no IFC file, or whose file the server has let go, cannot be compared; the others can.
          if (!err || (err.status !== 400 && err.status !== 404 && err.status !== 410 && err.status !== 422)) throw err;
          row('unknown', []); continue;
        }
        if (!json) return null;
        const got = fromDiff(json, names, options.unit);
        if (got.kind === 'same') same++; else row(got.kind, got.fields);
      }
      return { rows, same, read: from + part.length, total: list.length, unchanged };
    }
    return { unchangedOf, latestOf, rangesOf, MOST, PAGE, namesOf, ownerOf, stateOf, rowsOf, read, fromDiff, readWhole, readServer };
  });
})();
