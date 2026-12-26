// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The page's side of the merge of IFC versions (data/ifc-merge), whose worker and rules are described in src/data/ifc-merge.js: its
 * source is a group of its own, loaded with the first merge (P-440).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  /** Where the script comes from: IfcMerge's commit, the file's SHA-256 and IfcMerge.version (presets/ifcmerge/LICENSE). */
  /**
   * The encodings Dela offers for a file whose encoding was a guess: UTF-8 and the single-byte encodings IFC Three-Way Merge guesses
   * among (its rules 2.6), in its order. The script knows ISO 8859-1, -4 and -9 too, for STEP's \S\ and \P\ directives.
   */
  const ENCODINGS = Object.freeze(['utf-8', 'windows-1252', 'windows-1250', 'windows-1257', 'windows-1254', 'windows-1251', 'koi8-r', 'windows-1253', 'iso-8859-2', 'iso-8859-5', 'iso-8859-7']);
  const SOURCE = Object.freeze({ asset: 'presets/ifc3way/ifc3way.js', commit: '54fc4296d8e818c2fb0f0a85f90195aaafd0cc9c', sha256: '5398400a91f866b88df55f922c1d630e84b73776aa1d4775dd05d2f3ce12a695', version: '0.8.1' });


  D.define('data/ifc-merge', ['data/datasets', 'data/model', 'platform/turns'], (datasets, model, turns) => {
    D.workers.provider('ifc-merge', { initial: async () => [SOURCE.asset] });

    /** The program a merged file is written by, for its header, in the form the core has it (set_header): the app and the merge's script. */
    const writer = () => `Dataspatium ${D.version} (IFC Three-Way Merge ${SOURCE.version})`;

    const abortError = () => new DOMException(D.t('ifcmerge.err.aborted'), 'AbortError');
    /** A file to send: handed over when `give` and it is a whole buffer, else copied, so that the caller's bytes stay. */
    async function bufferOf(x, give) {
      if (x instanceof ArrayBuffer) return give ? x : (await turns.copy(x)).buffer;
      const v = /** @type {Uint8Array} */ (x);
      if (!(v instanceof Uint8Array)) throw new TypeError('data/ifc-merge: the files are Uint8Array or ArrayBuffer');
      if (give && v.byteOffset === 0 && v.byteLength === v.buffer.byteLength && v.buffer instanceof ArrayBuffer) return v.buffer;
      return (await turns.copy(v)).buffer;
    }
    /**
     * The base for afterwards, when the units of the conflicts' values are read (ui/thing-words tellUnits): it has every record both sides
     * changed, and the units those values were written in. One that is handed over is kept as a Blob, which the browser may put on disk (P-3142).
     * @param {Uint8Array|ArrayBuffer} base @param {boolean} give @returns {() => Promise<Uint8Array>}
     */
    function keepBase(base, give) {
      const blob = give ? new Blob([/** @type {any} */ (base)]) : null;
      return async () => (blob ? new Uint8Array(await blob.arrayBuffer()) : base instanceof Uint8Array ? base : new Uint8Array(base));
    }
    /** What the worker could not do, in words: a file that does not read names its side and line. */
    function failure(m) {
      if (m.code === 'IFC3WAY_PARSE' && m.input) {
        const err = new Error(D.t('ifcmerge.err.parse', { side: D.t('ifcmerge.side.' + m.input), line: String(m.line || '?') }));
        Object.assign(err, { code: 'ifcmerge_parse', input: m.input, line: m.line, detail: String(m.error || '') });
        return err;
      }
      if (m.code === 'IFC3WAY_DANGLING') {
        return Object.assign(new Error(D.t('ifcmerge.err.dangling', { n: Number(m.count) || 1, which: String(m.error || '') })), { code: 'ifcmerge_dangling', detail: String(m.error || '') });
      }
      return Object.assign(new Error(D.t('ifcmerge.err.failed', { detail: String(m.error || '') })), { code: 'ifcmerge_failed' });
    }

    /**
     * @param {ArrayBuffer[]} buffers base, ours, theirs @param {{idFloor?: number, signal?: AbortSignal, onProgress?: (share: number) => void, align?: boolean, encodings?: any, choices?: Record<string, string>, quantities?: boolean}} options
     * @returns {Promise<any>}
     */
    async function run(buffers, options) {
      const signal = options.signal;
      if (signal && signal.aborted) throw abortError();
      const source = await D.ensure(['merge'], () => D.require('data/ifc-merge-worker').source());
      if (signal && signal.aborted) throw abortError();
      const worker = D.workers.create({ namespace: 'ifc-merge', source, name: 'ifc-merge', net: 'none' });
      return new Promise((resolve, reject) => {
        let over = false;
        const end = () => { over = true; worker.terminate(); if (signal) signal.removeEventListener('abort', onAbort); };
        const onAbort = () => { if (over) return; end(); reject(abortError()); };
        if (signal) signal.addEventListener('abort', onAbort);
        worker.onmessage = (ev) => {
          const m = ev.data || {};
          if (over) return;
          if (m.progress !== undefined) { if (options.onProgress) { try { options.onProgress(Number(m.progress)); } catch (err) { D.log('ifc-merge', err); } } return; }
          end();
          if (!m.ok) { reject(failure(m)); return; }
          const r = m.result;
          resolve({ ok: !!r.ok, bytes: r.bytes ? new Uint8Array(r.bytes) : null, conflicts: r.conflicts || [], resolved: r.resolved || [], renumbered: r.renumbered || [], stats: r.stats || {}, aligned: r.aligned || null, chosen: r.chosen || [], derived: Number(r.derived) || 0, followed: r.followed || [], outlines: r.outlines || [], counted: Number(r.counted) || 0, measured: r.measured || [], touched: r.touched || null, nothing: !!r.nothing });
        };
        worker.onerror = (ev) => { if (over) return; end(); reject(failure({ error: (ev && ev.message) || 'worker' })); };
        const floor = Math.floor(Number(options.idFloor) || 0);
        const encodings = options.encodings && typeof options.encodings === 'object' ? options.encodings : null;
        const choices = options.choices && typeof options.choices === 'object' ? Object.assign({}, options.choices) : null;
        worker.postMessage({ id: 1, base: buffers[0], ours: buffers[1], theirs: buffers[2], idFloor: floor > 0 ? floor : 0, encodings, align: options.align !== false, choices, quantities: !!options.quantities, writer: writer() }, Array.from(new Set(buffers)));
      });
    }

    /**
     * Merge ours and theirs, both edits of base, in the worker (IfcMerge's rules): `ok` with the merged file's `bytes`, or the
     * `conflicts` and no bytes; `resolved` lists what was decided by itself (owner histories), `renumbered` the pairs [old id, new id]
     * of ours' additions given new ids, and `stats.maxId` the floor for the next merge of the same file. The files are copied, or with
     * `transfer` handed over (the caller's views are then empty). A file that does not read rejects with its side and line; `signal`
     * ends the worker and rejects with an AbortError.
     * @param {Uint8Array|ArrayBuffer} baseBytes @param {Uint8Array|ArrayBuffer} oursBytes @param {Uint8Array|ArrayBuffer} theirsBytes
     * @param {{idFloor?: number, signal?: AbortSignal, onProgress?: (share: number) => void, transfer?: boolean, encodings?: {base?: string, ours?: string, theirs?: string}, choices?: Record<string, string>, quantities?: boolean}} [options]
     *   idFloor: the highest id any earlier version had, so that no new id is one of those; encodings: a file's encoding instead of
     *   the one the script decides (its rules 2.6); `stats.encodings` says what each file was read as, and `stats.reencoded` how many
     *   strings were written again (raw characters as \X2\ in an output of edition 1 or 2). Ours written anew (a new export with
     *   new ids, the conflict `rewritten` on the whole file) is aligned to base and merged again (IFC Three-Way Merge's rules 14),
     *   unless `align: false`; `aligned` then says which side and how many records were paired, could not be or were blocked, and
     *   `renumbered` maps ours' own ids to their final ones. A record may still be missing from the result (theirs deleted it).
     *   choices: the person's side per conflict key (details' `key`; '*' for the rest), 'ours' or 'theirs': the losing side's record
     *   or attribute is taken back to base's and the files are merged again (F603 a); `chosen` lists the conflicts so settled
     *   {key, kind, chosen}, and the conflicts left are returned as before. Conflicts on the surfaces of the rooms' boundaries are
     *   settled by the app (`derived`, how many), and `touched` {ours, theirs, rooms} says what each side changed near the rooms,
     *   for data/merge-rooms (`nothing`: with the choices made, the merged file says no more than theirs), which has the surfaces worked out anew. The file's own name in the header (FILE_NAME.name) is never a
     *   conflict: the latest version's holds unless the person chose their own.
     *   quantities: the measured quantities of an element both sides reshaped are not asked about (`counted`, how many): they are to be measured on
     *   the merged form by the caller (`measured` {id, guid, type, volume}, data/merge-rooms; P-3108), as mergeModel's callers do. The program that wrote it (preprocessor_version) is the merge (`writer`).
     * @returns {Promise<{ok: boolean, bytes: Uint8Array|null, conflicts: any[], resolved: any[], renumbered: number[][], stats: any, aligned: {side: string, paired: number, unpaired: number, blocked: number}|null, chosen: {key: string, kind: string, chosen: string}[]}>}
     */
    async function merge(baseBytes, oursBytes, theirsBytes, options = {}) {
      const give = !!options.transfer;
      const kept = keepBase(baseBytes, give); const result = await run([await bufferOf(baseBytes, give), await bufferOf(oursBytes, give), await bufferOf(theirsBytes, give)], options);
      await D.require('ui/thing-words').tellUnits(result.conflicts, kept);
      return result;
    }

    /**
     * Merge a model dataset (ours: its file now) with theirs, both from base, with the model's `maxId` as the floor for new ids
     * (raised to `idFloor` when that is higher). The dataset is not changed; `adopt` makes the result the model.
     * @param {string} datasetId @param {Uint8Array|ArrayBuffer} baseBytes @param {Uint8Array|ArrayBuffer} theirsBytes
     * @param {{idFloor?: number, signal?: AbortSignal, onProgress?: (share: number) => void, transfer?: boolean, encodings?: {base?: string, ours?: string, theirs?: string}, choices?: Record<string, string>, quantities?: boolean, cde?: any}} [options]
     *   cde: the document merged with, when it is not the home in use (data/two-homes)
     * @returns {Promise<any>} as merge, with `fileName` the model's file name
     */
    async function mergeModel(datasetId, baseBytes, theirsBytes, options = {}) {
      const meta = await datasets.get(datasetId);
      if (!meta || !model.isModel(meta) || model.isDxf(meta)) throw new Error(D.t('op.err.ifc.notmodel'));
      const own = await model.original(datasetId);
      if (!own) throw new Error(D.t('op.err.ifc.notmodel'));
      const floor = Math.max(Number(meta.model && meta.model.maxId) || 0, Number(options.idFloor) || 0);
      const give = !!options.transfer;
      // The model's file was read for this merge alone, so it is handed over rather than copied.
      const cde = options.cde || (meta.source && meta.source.cde);
      const ours = cde && cde.documentId ? await D.ensure(['share'], () => D.require('data/review-memory').withAdded(datasetId, cde, own.bytes, baseBytes instanceof Uint8Array ? baseBytes : new Uint8Array(baseBytes))) : own.bytes;
      const kept = keepBase(baseBytes, give); const result = await run([await bufferOf(baseBytes, give), await bufferOf(ours, true), await bufferOf(theirsBytes, give)], Object.assign({ quantities: true }, options, { idFloor: floor }));
      await D.require('ui/thing-words').tellUnits(result.conflicts, kept);
      return Object.assign(result, { fileName: own.name });
    }

    /**
     * A clean merge becomes the model dataset's content: an undoable step in its history (not in its recipe) that rebuilds the
     * model's tables from the merged file and moves the comments on renumbered elements to their new ids; then the model's `maxId`
     * is raised to the merge's `stats.maxId`. @param {string} datasetId @param {any} result of mergeModel (or merge, with fileName)
     * @param {{version?: number, description?: string}} [options] version: the version merged with, for the step's parameters
     * @returns {Promise<any>} the dataset
     */
    async function adopt(datasetId, result, options = {}) {
      if (!result || !result.ok || !result.bytes) throw new Error(D.t('ifcmerge.err.notmerged'));
      await D.ensure(['recipes']);
      const source = (await datasets.get(datasetId)).source;
      D.require('data/ifc-ops').hold(datasetId, result.bytes, result.fileName || 'model.ifc', { renumbered: result.renumbered || [] });
      await D.require('data/recipes').apply(datasetId, 'ifc_stored', { version: Number(options.version) || 0, renumbered: (result.renumbered || []).length }, { logAction: 'refresh', description: options.description });
      // The caller now moves the dataset to the version it was merged with; an undo of the merge moves it back too.
      const mark = D.require('data/recipes').undoMark(datasetId);
      if (mark) mark.source = source;
      // Saved either way, so that the dataset's record has the merged model's facts (raiseMaxId saves when it raises).
      if (!(await model.raiseMaxId(datasetId, result.stats && result.stats.maxId))) await datasets.save(datasetId);
      return datasets.get(datasetId);
    }

    /** What went back with the answers though it was no conflict, and the rooms whose outline follows one side's walls only (P-3083), as sentences. @param {any} result @param {boolean} [rooms] false: the rooms are told where they can be fitted (ui/bearbeta/room-fit) @returns {string[]} */
    function tells(result, rooms = true) {
      const words = D.require('ui/thing-words'); const list = (/** @type {string[]} */ names) => { const all = Array.from(new Set(names)); return all.slice(0, 8).join(', ') + (all.length > 8 ? ' …' : ''); };
      const nameOf = (/** @type {any} */ e) => words.plain(e.name || '') || words.wordsOf({ cls: e.type, name: '' });
      const back = result.followed || []; const left = (rooms && result.outlines) || [];
      return (back.length ? [D.t('cde.merge.followed', { list: list(back.map(nameOf)) })] : []).concat(left.slice(0, 5).map((/** @type {any} */ x) => D.t('cde.merge.outline', { room: words.plain(x.name || '') || x.guid, walls: list(x.walls.map((/** @type {string} */ w) => words.plain(w))) })));
    }

    /**
     * Before a merge becomes the model: when a choice gives up a change of one's own, the model as it was is saved as a version first
     * (P-166), and a step made while the files were read and merged, which is not in the merged file, stops it all.
     * @param {string} datasetId @param {any} result of mergeModel @param {{version: number, mark: any}} options mark: the dataset's
     *   contentMarker (data/datasets) from before the merge read the model
     * @returns {Promise<{saved: string, text: string}>} the saved version's name ('' when nothing was given up), and the choices in
     *   words for the history
     */
    async function saveFirst(datasetId, result, options) {
      const still = () => { if (datasets.contentMarker(datasetId) !== options.mark) throw new Error(D.t('work.err.moved')); };
      still();
      const chosen = result.chosen || [];
      const theirs = chosen.filter((x) => x.chosen !== 'ours').length;
      const saved = theirs ? D.t('work.saved', { version: String(options.version) }) : '';
      if (saved) { await datasets.snapshot(datasetId, saved); still(); }
      return { saved, text: chosen.length ? ' ' + [D.t('work.join.chosen', { mine: chosen.length - theirs, theirs })].concat(tells(result)).join(' ') : '' };
    }

    /**
     * Whether a merge that became the model is still its last change, so that it can be taken back and made again (another encoding,
     * P-523); what was worked out after it (`follows`) goes with it.
     * @param {string} datasetId @param {any} mark the model's undoMark (data/recipes) right after adopt
     */
    function standing(datasetId, mark) {
      const all = mark && D.has('data/recipes') ? D.require('data/recipes').undoMarks(datasetId) : []; const at = all.lastIndexOf(mark);
      return at >= 0 && all.slice(at + 1).every((/** @type {any} */ x) => (mark.after || []).includes(x));
    }
    /** A step worked out after the merge, which belongs to it: the rooms' surfaces (data/merge-rooms), a room fitted to its walls (ui/bearbeta/room-fit). @param {any} mark @param {any} step its undoMark */
    function follows(mark, step) { mark.after = (mark.after || []).concat([step]); }
    /**
     * Take back a merge that became the model: its step is undone, and the dataset points at the version it was before the merge.
     * @param {string} datasetId @param {any} mark as in standing
     */
    async function takeBack(datasetId, mark) {
      if (!standing(datasetId, mark)) throw new Error(D.t('ifcmerge.err.changed'));
      const recipes = D.require('data/recipes');
      // What was worked out after it goes first: the rooms' surfaces, and the rooms fitted to their walls.
      for (let n = recipes.undoMarks(datasetId).length; n > 0 && recipes.undoMark(datasetId) !== mark; n--) await recipes.undo(datasetId);
      await recipes.undo(datasetId);
      const meta = await datasets.get(datasetId);
      if (meta && meta.source && meta.source.roomsDue) await datasets.updateMeta(datasetId, { source: Object.assign({}, meta.source, { roomsDue: undefined }) });
    }

    /** What a side did with the instance or attribute, from its value and base's (IfcMerge's rules 9.1). */
    function sideOp(value, base) {
      if (value === null || value === undefined) return base === null || base === undefined ? null : 'delete';
      if (base === null || base === undefined) return 'add';
      return value === base ? 'keep' : 'set';
    }
    /**
     * The attribute's name as IfcMerge gives it (`attributeName`: the schema's in the data, ISO 10303-21's in the header), else its
     * index from 0 (a schema or type IfcMerge does not know); null for a whole record.
     */
    function attributeOf(c) {
      if (c.attribute === null || c.attribute === undefined || c.kind === 'duplicate-globalid') return null;
      return typeof c.attributeName === 'string' && c.attributeName ? c.attributeName : String(c.attribute);
    }
    /**
     * The conflicts (or the resolved items) of a merge in the form of Dataregium's `conflict_details`: `key` ("<GlobalId>.Name" for an
     * instance that begins with one, "#<step id>.<attribute>" otherwise, the header record's name in the header, "*" for the whole
     * file), `guid`, `path` ('' for the instance with the GlobalId itself), `step_id` (as written in its own file), `attribute`, `op`
     * (what ours did) and `ops` {ours, theirs} (set, add, delete or keep), `base`, `ours`, `theirs` (the values as written), and
     * `version_index`; and besides `kind`, `section`, `entity`, `index` (the attribute's index), `ref`, `deletedBy`, `duplicateIfKept`
     * (for a deleted and changed instance, the deleting side's records {id, side, globalId} that would share its GlobalId if the
     * changed one were kept, IfcMerge's rules 9.1; null otherwise), `elements` {id, guid, type, name} the objects it lies in (at most five of
     * `elementsTotal`), `unit` the symbol of what its value is counted in (ui/thing-words tellUnits), `cause` what the conflict comes from (the worker's causesOf), one object for all the conflicts of a cause, and, for a
     * resolved item, `chosen`, with `untouched` for what one side deleted and the other had left as it was.
     * @param {any[]} list @param {{versionIndex?: number|null}} [options] @returns {any[]}
     */
    /** IfcMerge's duplicateIfKept as plain records, or null when there are none. @param {any} list */
    function keptTwins(list) {
      if (!Array.isArray(list) || !list.length) return null;
      return list.map((d) => ({ id: Number(d.id), side: d.side === 'ours' ? 'ours' : 'theirs', globalId: String(d.globalId || '') }));
    }
    /** The objects a conflict lies in, where the worker looked for them. @param {any} c */
    const lies = (c) => (Array.isArray(c.elements) ? { elements: c.elements, elementsTotal: Number(c.elementsTotal) || 0, ...(c.record ? { record: String(c.record) } : {}), ...(c.cause ? { cause: c.cause } : {}), ...(c.unit ? { unit: String(c.unit) } : {}), ...(c.untouched ? { untouched: true } : {}) } : {});
    function details(list, options = {}) {
      return (list || []).map((c) => {
        const attribute = attributeOf(c);
        const head = c.kind === 'file' ? '*' : c.section === 'header' ? String(c.id) : c.guid ? String(c.guid) : '#' + c.id;
        if (c.kind === 'same-tie') {
          return { key: head + '/' + c.tie, guid: c.guid || null, path: c.guid ? '' : null, step_id: typeof c.id === 'number' ? c.id : null, attribute: null, op: 'add', ops: { ours: 'add', theirs: 'add' },
            base: c.base, ours: c.ours, theirs: c.theirs, version_index: options.versionIndex === undefined ? null : options.versionIndex, kind: c.kind, section: 'data',
            entity: c.entity || null, index: null, ref: null, deletedBy: null, duplicateIfKept: null, chosen: c.chosen || null, tie: c.tie, ...lies(c) };
        }
        const ops = c.kind === 'file' ? { ours: null, theirs: null } : { ours: sideOp(c.ours, c.base), theirs: sideOp(c.theirs, c.base) };
        return {
          key: attribute === null || c.kind === 'file' ? head : head + '.' + attribute,
          guid: c.guid || null, path: c.guid ? '' : null, step_id: c.section === 'data' && typeof c.id === 'number' ? c.id : null,
          attribute, op: ops.ours, ops, base: c.base, ours: c.ours, theirs: c.theirs,
          version_index: options.versionIndex === undefined ? null : options.versionIndex,
          kind: c.kind, section: c.section, entity: c.entity || null, index: c.attribute === undefined ? null : c.attribute, ref: c.ref === undefined ? null : c.ref,
          deletedBy: c.deletedBy || null, duplicateIfKept: keptTwins(c.duplicateIfKept), chosen: c.chosen || null,
          ...lies(c),
        };
      });
    }

    /**
     * What the merge says of the files' text (IFC Three-Way Merge 0.5.0): each side whose encoding is not plain (ASCII or UTF-8),
     * was not certain, was mixed or lost characters, and how many strings were written again for the output's edition.
     * @param {any} stats @returns {{sides: {side: string, encoding: string, certain: boolean, mixed: boolean, replaced: number}[], reencoded: number, lost: number}}
     */
    function reading(stats) {
      const enc = (stats && stats.encodings) || {};
      const sides = ['base', 'ours', 'theirs'].map((side) => {
        const e = enc[side] || {};
        return { side, encoding: String(e.encoding || ''), certain: e.certain !== false, mixed: !!e.mixed, replaced: Number(e.replaced) || 0 };
      }).filter((x) => (x.encoding && !/^(ascii|utf-8)$/i.test(x.encoding)) || !x.certain || x.mixed || x.replaced > 0);
      return { sides, reencoded: Number(stats && stats.reencoded) || 0, lost: sides.reduce((n, x) => n + x.replaced, 0) };
    }

    /**
     * Whether a conflict (an entry of `details`) can be settled by keeping one side (F603 a): an attribute, an instance changed or
     * deleted on both sides, a reference to what one side deleted, or an attribute of the header; not a whole file, a duplicated GlobalId or a
     * reference to what both deleted. @param {any} x @returns {boolean}
     */
    function choosable(x) {
      if (x && x.section === 'header') return x.kind === 'attribute' && typeof x.index === 'number';
      if (!x || x.section !== 'data' || typeof x.step_id !== 'number') return false;
      if (x.kind === 'attribute') return typeof x.index === 'number';
      if (x.kind === 'entity' || x.kind === 'delete-modify' || x.kind === 'same-tie') return true;
      return x.kind === 'reference-to-deleted' && (x.deletedBy === 'ours' || x.deletedBy === 'theirs') && typeof x.ref === 'number' && typeof x.index === 'number';
    }

    return { SOURCE, ENCODINGS, writer, merge, mergeModel, saveFirst, tells, adopt, standing, follows, takeBack, details, reading, choosable };
  });
})();
