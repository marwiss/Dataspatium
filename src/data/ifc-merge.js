// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Three-way merge of IFC versions in the browser (decisions F140 a, F140.1, F150 a), with the same rules as the server's Python
 * version (IfcMerge's docs/rules.md): IfcMerge's script, copied unchanged from its repository into presets/ifcmerge/ (B-87; the commit
 * and SHA-256 are SOURCE and the folder's LICENSE), runs in a classic Blob worker of its own without internet. The three files go to
 * the worker as bytes and are merged as bytes, one character per byte, whatever their encoding, as the Python version does; the
 * merged file comes back as bytes, transferred. A worker is made for each merge and ended after it, or when `signal` aborts, so that
 * the three models' memory goes with it.
 *
 * `details` gives each conflict in the form of Dataregium's `conflict_details` (key, GlobalId, path, step id, attribute, op, base,
 * ours, theirs, version index), with what each side did, who deleted (`deletedBy`) and IfcMerge's kinds (`file` with `schema` or
 * `rewritten`, `duplicate-globalid`) besides. For a model dataset `mergeModel` takes the model's file as ours and the highest STEP id
 * any version of it has had (`_meta.model.maxId`) as the floor for new ids, and `adopt` makes a clean merge the model: an undoable
 * step (data/ifc-ops `ifc_stored`, in the history but not the recipe) that moves the comments on ours' renumbered additions to their
 * new ids, after which the floor is raised to the merge's `stats.maxId` (never lowered). Comments are what the dataset keys by STEP
 * id; a selection is by row and ends with any change of content, and BCF topics and viewpoints point at GlobalIds, which a merge
 * keeps.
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

  /**
   * The worker: IfcMerge loaded from the asset, then one merge per message ({id, base, ours, theirs, idFloor}, the files as
   * ArrayBuffers). It answers {id, progress} while it reads and merges, then {id, ok, result} with the merged file's bytes
   * transferred, or {id, ok: false, error, code, input, line}. Standalone: no references outside itself.
   */
  function dataspatiumIfcMergeWorker() {
    'use strict';
    var dm = self.__dataspatium;
    var loaded = dm.ready.then(function () { importScripts('dataspatium-asset://presets/ifc3way/ifc3way.js'); });
    var SIDES = ['base', 'ours', 'theirs'];
    var GUID = /^'([0-9A-Za-z_$]{22})'$/;
    /** The merged file's parts, bytes in UTF-8, as one array. */
    function joined(chunks) {
      var n = 0; var i;
      for (i = 0; i < chunks.length; i++) n += chunks[i].length;
      var out = new Uint8Array(n); var k = 0;
      for (i = 0; i < chunks.length; i++) { out.set(chunks[i], k); k += chunks[i].length; }
      return out;
    }
    /** The GlobalId a record begins with (rules 5.1), or null. */
    function guidOf(record) {
      if (typeof record !== 'string' || record.charAt(0) === '(') return null;
      var split = self.Ifc3Way.splitRecord(record);
      var m = split && split.attrs.length ? GUID.exec(split.attrs[0]) : null;
      return m ? m[1] : null;
    }
    /** The conflict as the page reads it (its texts already decoded, rules 2.6), with the GlobalId of its instance. */
    function readable(c, models) {
      var out = {};
      for (var key in c) out[key] = c[key];
      var guid = null;
      if (c.kind === 'duplicate-globalid') guid = guidOf(c.ours) || guidOf(c.theirs);
      else if (c.section === 'data' && typeof c.id === 'number') {
        for (var i = 0; i < 3 && !guid; i++) if (c[SIDES[i]] !== null || i === 0) guid = guidOf(models[i].entities.get(c.id));
      }
      out.guid = guid;
      return out;
    }
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      var report = function (share) { self.postMessage({ id: msg.id, progress: share }); };
      var encodings = msg.encodings || {};
      loaded.then(function () {
        var models = [];
        for (var i = 0; i < 3; i++) {
          // Bytes in: the script decides each file's encoding (rules 2.6), or takes the one named.
          var named = typeof encodings[SIDES[i]] === 'string' && encodings[SIDES[i]] ? { encoding: encodings[SIDES[i]] } : undefined;
          try { models.push(self.Ifc3Way.parse(new Uint8Array(msg[SIDES[i]]), named)); } catch (err) { err.input = SIDES[i]; throw err; }
          msg[SIDES[i]] = null;
          report(0.2 * (i + 1));
        }
        var floor = msg.idFloor || 0;
        var r = self.Ifc3Way.merge(models[0], models[1], models[2], { idFloor: floor, chunks: true });
        // A side written anew (a new export: its GlobalIds at other ids, rules 9.5) is aligned to base and merged again (rules 14),
        // as Dataregium does with an upload. Merge and align leave their input models unchanged, so the parsed models serve again.
        var aligned = null;
        var whole = r.ok ? [] : r.conflicts.filter(function (c) { return c.kind === 'file' && c.section === 'data' && (c.ours === 'rewritten' || c.theirs === 'rewritten'); });
        var onOurs = whole.some(function (c) { return c.ours === 'rewritten'; });
        var onTheirs = whole.some(function (c) { return c.theirs === 'rewritten'; });
        // Only ours, as the server aligns only the upload: theirs (the latest version, or the model in the app) keeps its ids.
        if (msg.align !== false && whole.length && whole.length === r.conflicts.length && onOurs && !onTheirs) {
          report(0.7);
          var k = 1;
          var a = self.Ifc3Way.align(models[0], models[k], { asModel: true, withMap: true, idFloor: floor });
          models[k] = a.model;
          r = self.Ifc3Way.merge(models[0], models[1], models[2], { idFloor: floor, chunks: true });
          var sum = function (g) { var s = 0; for (var key in g || {}) s += Number(g[key]) || 0; return s; };
          aligned = { side: SIDES[k], paired: sum(a.stats.pairs), unpaired: sum(a.stats.unpaired), blocked: sum(a.stats.blocked) };
          if (onOurs) {
            // Ours' own ids through the alignment and the merge's renumbering: [original id, final id] for each record that moved.
            var after = new Map(r.renumbered.map(function (p) { return [p[0], p[1]]; }));
            var moved = [];
            for (var j = 0; j < a.map.length; j++) {
              var to = after.has(a.map[j][1]) ? after.get(a.map[j][1]) : a.map[j][1];
              if (to !== a.map[j][0]) moved.push([a.map[j][0], to]);
            }
            r.renumbered = moved;
          }
        }
        report(0.8);
        var bytes = r.ok && r.chunks ? joined(r.chunks) : null;
        var result = { ok: r.ok, bytes: bytes ? bytes.buffer : null, renumbered: r.renumbered, stats: r.stats, aligned: aligned,
          conflicts: r.conflicts.map(function (c) { return readable(c, models); }), resolved: r.resolved.map(function (c) { return readable(c, models); }) };
        self.postMessage({ id: msg.id, ok: true, result: result }, bytes ? [bytes.buffer] : []);
      }).catch(function (err) {
        self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err), code: (err && err.code) || null, input: (err && err.input) || null, line: err && typeof err.line === 'number' ? err.line : null });
      });
    };
  }

  D.define('data/ifc-merge', ['data/datasets', 'data/model'], (datasets, model) => {
    D.workers.provider('ifc-merge', { initial: async () => [SOURCE.asset] });

    const abortError = () => new DOMException(D.t('ifcmerge.err.aborted'), 'AbortError');
    /** A file to send: handed over when `give` and it is a whole buffer, else copied, so that the caller's bytes stay. */
    function bufferOf(x, give) {
      if (x instanceof ArrayBuffer) return give ? x : x.slice(0);
      const v = /** @type {Uint8Array} */ (x);
      if (!(v instanceof Uint8Array)) throw new TypeError('data/ifc-merge: the files are Uint8Array or ArrayBuffer');
      if (give && v.byteOffset === 0 && v.byteLength === v.buffer.byteLength && v.buffer instanceof ArrayBuffer) return v.buffer;
      return v.slice().buffer;
    }
    /** What the worker could not do, in words: a file that does not read names its side and line. */
    function failure(m) {
      if (m.code === 'IFC3WAY_PARSE' && m.input) {
        const err = new Error(D.t('ifcmerge.err.parse', { side: D.t('ifcmerge.side.' + m.input), line: String(m.line || '?') }));
        Object.assign(err, { code: 'ifcmerge_parse', input: m.input, line: m.line, detail: String(m.error || '') });
        return err;
      }
      return Object.assign(new Error(D.t('ifcmerge.err.failed', { detail: String(m.error || '') })), { code: 'ifcmerge_failed' });
    }

    /**
     * @param {ArrayBuffer[]} buffers base, ours, theirs @param {{idFloor?: number, signal?: AbortSignal, onProgress?: (share: number) => void, align?: boolean}} options
     * @returns {Promise<any>}
     */
    function run(buffers, options) {
      const signal = options.signal;
      if (signal && signal.aborted) return Promise.reject(abortError());
      const worker = D.workers.create({ namespace: 'ifc-merge', source: D.workers.functionSource(dataspatiumIfcMergeWorker), name: 'ifc-merge', net: 'none' });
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
          resolve({ ok: !!r.ok, bytes: r.bytes ? new Uint8Array(r.bytes) : null, conflicts: r.conflicts || [], resolved: r.resolved || [], renumbered: r.renumbered || [], stats: r.stats || {}, aligned: r.aligned || null });
        };
        worker.onerror = (ev) => { if (over) return; end(); reject(failure({ error: (ev && ev.message) || 'worker' })); };
        const floor = Math.floor(Number(options.idFloor) || 0);
        const encodings = options.encodings && typeof options.encodings === 'object' ? options.encodings : null;
        worker.postMessage({ id: 1, base: buffers[0], ours: buffers[1], theirs: buffers[2], idFloor: floor > 0 ? floor : 0, encodings, align: options.align !== false }, Array.from(new Set(buffers)));
      });
    }

    /**
     * Merge ours and theirs, both edits of base, in the worker (IfcMerge's rules): `ok` with the merged file's `bytes`, or the
     * `conflicts` and no bytes; `resolved` lists what was decided by itself (owner histories), `renumbered` the pairs [old id, new id]
     * of ours' additions given new ids, and `stats.maxId` the floor for the next merge of the same file. The files are copied, or with
     * `transfer` handed over (the caller's views are then empty). A file that does not read rejects with its side and line; `signal`
     * ends the worker and rejects with an AbortError.
     * @param {Uint8Array|ArrayBuffer} baseBytes @param {Uint8Array|ArrayBuffer} oursBytes @param {Uint8Array|ArrayBuffer} theirsBytes
     * @param {{idFloor?: number, signal?: AbortSignal, onProgress?: (share: number) => void, transfer?: boolean, encodings?: {base?: string, ours?: string, theirs?: string}}} [options]
     *   idFloor: the highest id any earlier version had, so that no new id is one of those; encodings: a file's encoding instead of
     *   the one the script decides (its rules 2.6); `stats.encodings` says what each file was read as, and `stats.reencoded` how many
     *   strings were written again (raw characters as \X2\ in an output of edition 1 or 2). Ours written anew (a new export with
     *   new ids, the conflict `rewritten` on the whole file) is aligned to base and merged again (IFC Three-Way Merge's rules 14),
     *   unless `align: false`; `aligned` then says which side and how many records were paired, could not be or were blocked, and
     *   `renumbered` maps ours' own ids to their final ones. A record may still be missing from the result (theirs deleted it).
     * @returns {Promise<{ok: boolean, bytes: Uint8Array|null, conflicts: any[], resolved: any[], renumbered: number[][], stats: any, aligned: {side: string, paired: number, unpaired: number, blocked: number}|null}>}
     */
    function merge(baseBytes, oursBytes, theirsBytes, options = {}) {
      const give = !!options.transfer;
      return run([bufferOf(baseBytes, give), bufferOf(oursBytes, give), bufferOf(theirsBytes, give)], options);
    }

    /**
     * Merge a model dataset (ours: its file now) with theirs, both from base, with the model's `maxId` as the floor for new ids
     * (raised to `idFloor` when that is higher). The dataset is not changed; `adopt` makes the result the model.
     * @param {string} datasetId @param {Uint8Array|ArrayBuffer} baseBytes @param {Uint8Array|ArrayBuffer} theirsBytes
     * @param {{idFloor?: number, signal?: AbortSignal, onProgress?: (share: number) => void, transfer?: boolean, encodings?: {base?: string, ours?: string, theirs?: string}}} [options]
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
      const result = await run([bufferOf(baseBytes, give), bufferOf(own.bytes, true), bufferOf(theirsBytes, give)], Object.assign({}, options, { idFloor: floor }));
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
      D.require('data/ifc-ops').hold(datasetId, result.bytes, result.fileName || 'model.ifc', { renumbered: result.renumbered || [] });
      await D.require('data/recipes').apply(datasetId, 'ifc_stored', { version: Number(options.version) || 0, renumbered: (result.renumbered || []).length }, { logAction: 'refresh', description: options.description });
      // Saved either way, so that the dataset's record has the merged model's facts (raiseMaxId saves when it raises).
      if (!(await model.raiseMaxId(datasetId, result.stats && result.stats.maxId))) await datasets.save(datasetId);
      return datasets.get(datasetId);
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
     * changed one were kept, IfcMerge's rules 9.1; null otherwise) and, for a resolved item, `chosen`.
     * @param {any[]} list @param {{versionIndex?: number|null}} [options] @returns {any[]}
     */
    /** IfcMerge's duplicateIfKept as plain records, or null when there are none. @param {any} list */
    function keptTwins(list) {
      if (!Array.isArray(list) || !list.length) return null;
      return list.map((d) => ({ id: Number(d.id), side: d.side === 'ours' ? 'ours' : 'theirs', globalId: String(d.globalId || '') }));
    }
    function details(list, options = {}) {
      return (list || []).map((c) => {
        const attribute = attributeOf(c);
        const head = c.kind === 'file' ? '*' : c.section === 'header' ? String(c.id) : c.guid ? String(c.guid) : '#' + c.id;
        const ops = c.kind === 'file' ? { ours: null, theirs: null } : { ours: sideOp(c.ours, c.base), theirs: sideOp(c.theirs, c.base) };
        return {
          key: attribute === null || c.kind === 'file' ? head : head + '.' + attribute,
          guid: c.guid || null, path: c.guid ? '' : null, step_id: c.section === 'data' && typeof c.id === 'number' ? c.id : null,
          attribute, op: ops.ours, ops, base: c.base, ours: c.ours, theirs: c.theirs,
          version_index: options.versionIndex === undefined ? null : options.versionIndex,
          kind: c.kind, section: c.section, entity: c.entity || null, index: c.attribute === undefined ? null : c.attribute, ref: c.ref === undefined ? null : c.ref,
          deletedBy: c.deletedBy || null, duplicateIfKept: keptTwins(c.duplicateIfKept), chosen: c.chosen || null,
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

    return { SOURCE, ENCODINGS, merge, mergeModel, adopt, details, reading };
  });
})();
