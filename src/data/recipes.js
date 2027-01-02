// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Recipes: applying operations to datasets with undo, logging every step in the dataset's _log so
 * that the sequence can be replayed on another dataset or exported as SQL or R.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  // data/operations-extra registers more operations in data/operations; it is required here so that they exist.
  /* loaded only: data/dxf-ops, data/xplan-ops, data/map-changeset, data/climate-ops, data/ventilation-ops, data/table-merge, data/delivery-marks */
  D.define('data/recipes', ['data/datasets', 'data/operations', 'data/operations-extra', 'data/operations-regex', 'data/code-steps', 'data/operations-timeseries', 'data/operations-kinds', 'data/ifc-ops', 'data/models', 'data/plan-edit', 'data/geo-edit', 'platform/tier', 'data/kinds', 'data/undo-keep', 'platform/storage/idb', 'data/dxf-ops', 'data/xplan-ops', 'data/map-changeset', 'data/table-merge', 'data/climate-ops', 'data/delivery-marks', 'data/ventilation-ops'], (datasets, ops, _extra, _regex, _code, _timeseries, _kinds, _ifc, _models, _plan, _geo, tier, kinds, undoKeep, idb) => {
    const UNDO_LIMIT = 10;
    const UNDO_MAX_BYTES = 80 * 1024 * 1024;
    /**
     * Undo entries hold either a full snapshot (`bytes`), the rows that a step changed as they were (`patch`, P-3179), or an inverse operation (`inverse`) for cheap,
     * frequent operations such as cell edits.
     * @type {Map<string, Array<{bytes?: ArrayBuffer, inverse?: {op: string, params: any}, label: string}>>}
     */
    const undoStacks = new Map();
    // What was undone, to do again (B-129): the step itself where it has an inverse, else the bytes before the undo. A new step
    // (not a redo) clears it.
    const redoStacks = new Map();

    // ---- kept beside the file, so that it is there after the page has been read in again (data/undo-keep) ----
    /** The datasets whose kept lists have been asked for. @type {Map<string, Promise<void>>} */
    const recalled = new Map();
    /** A step that hides something (pseudonymising): the copy from before it is not kept beside the file. @param {any} op */
    const hidesSecret = (op) => ((op && op.params) || []).some((p) => p.secret);
    /**
     * How many steps are at work in each dataset, and how many there have been. `mark`: where the log stood after
     * the last of them (data/undo-keep). @type {Map<string, {busy: number, n: number, late: boolean, last: Promise<void>, mark: any, next?: any[][]|null}>} */
    const works = new Map();
    const workOf = (id) => { let w = works.get(id); if (!w) { w = { busy: 0, n: 0, late: false, last: Promise.resolve(), mark: null }; works.set(id, w); } return w; };
    /**
     * Take up what could be undone when the dataset was last saved; done once, before a step and by who shows Ångra.
     * @param {string} id @returns {Promise<void>}
     */
    function recall(id) {
      if (!recalled.has(id)) {
        recalled.set(id, undoKeep.read(id).then((kept) => {
          if (kept.undo.length && !undoStacks.has(id)) undoStacks.set(id, kept.undo);
          if (kept.redo.length && !redoStacks.has(id)) redoStacks.set(id, kept.redo);
          const w = workOf(id); if (kept.mark && !w.mark) w.mark = kept.mark;
        }).catch((err) => D.log('recipes', 'what could be undone was not read', err)));
      }
      return /** @type {Promise<void>} */ (recalled.get(id));
    }
    /**
     * What can be undone belongs to the content it was taken from: when something else than a step has changed that since (a fetch
     * anew, a restored version, a file received, rows added), the lists are forgotten. @param {string} id
     */
    async function check(id) {
      const w = workOf(id);
      if (!w.mark || !(undoStacks.has(id) || redoStacks.has(id)) || await undoKeep.fits(await datasets.ensureOpen(id), w.mark)) return;
      undoStacks.delete(id); redoStacks.delete(id); w.mark = null;
    }
    /** Write the lists beside the file just saved, once no step is at work. @param {string} id */
    function keep(id) {
      const w = workOf(id);
      if (w.busy) { w.late = true; return; }
      const at = w.n;
      w.last = w.last.then(async () => {
        if (w.busy || w.n !== at) { w.late = true; return; }
        await check(id);
        // Forgotten here meanwhile (another tab wrote the dataset): what is kept is the other's, and is not written over.
        if (w.n !== at) { w.late = true; return; }
        await undoKeep.keep(id, undoStacks.get(id) || [], redoStacks.get(id) || [], () => !w.busy && w.n === at);
      }).catch((err) => {
        // Closed under the writing (another tab wrote the dataset, or it was put away): the list kept is whole, and says itself what it fits.
        if (w.n !== at || !datasets.isOpen(id)) return undefined;
        // Most often the browser's room is full: undoing goes on as before, but not after the page is read in again.
        D.log('recipes', 'what can be undone was not kept', err);
        return idb.dropUndo(id).catch(() => {});
      });
    }
    /** The steps under way in each dataset: an undo waits for them (inTurn). @type {Map<string, Set<Promise<any>>>} */
    const ahead = new Map();
    /** A step from outside, which an undo or a redo pressed meanwhile waits for. @template T @param {string} id @param {() => Promise<T>} work @returns {Promise<T>} */
    function step(id, work) {
      const set = ahead.get(id) || new Set(); ahead.set(id, set);
      const mine = during(id, work); set.add(mine);
      const done = () => { set.delete(mine); if (!set.size && ahead.get(id) === set) ahead.delete(id); };
      mine.then(done, done);
      return mine;
    }
    /** @template T @param {string} id @param {() => Promise<T>} work @returns {Promise<T>} */
    async function during(id, work) {
      const w = workOf(id); w.busy += 1; w.n += 1;
      try {
        if (w.busy === 1) await check(id);
        return await datasets.during(id, work);
      } finally {
        if (w.busy === 1) w.mark = await datasets.ensureOpen(id).then(undoKeep.markOf).catch(() => null);
        w.busy -= 1; if (!w.busy && w.late) { w.late = false; keep(id); }
      }
    }
    // What can be undone goes into the browser with the content it belongs to, when no step is at work or one that is taken back has said what its lists become (rowsBack).
    datasets.undoBy((id) => {
      const w = works.get(id); if (!w || (w.busy && !w.next)) return null;
      const at = w.n; const { next } = w; const lists = next || [(undoStacks.get(id) || []).slice(), (redoStacks.get(id) || []).slice()]; const same = () => w.n === at && (next ? w.next === next : !w.busy);
      return async () => (!same() || (!next && w.mark && !(await undoKeep.fits(await datasets.ensureOpen(id), w.mark))) ? null : undoKeep.listOf(id, lists[0], lists[1], same));
    });
    datasets.subscribe((type, x) => {
      const id = x && x.id;
      if (type === 'saved' && (undoStacks.has(id) || redoStacks.has(id))) keep(id);
      else if (type === 'deleted') {
        const w = works.get(id); if (w) w.last.then(() => idb.dropUndo(id)).catch(() => {});
        for (const m of [undoStacks, redoStacks, recalled, works]) m.delete(id);
      }
      // Another tab has changed the dataset: what could be undone here would take its change away.
      else if (type === 'remote' && id && !x.quiet && !datasets.isOpen(id) && !(works.get(id) || { busy: 0 }).busy) { for (const m of [undoStacks, redoStacks, recalled]) m.delete(id); const w = workOf(id); w.mark = null; w.n += 1; }
    });

    /** About how much a patch holds. @param {any} patch */
    const weight = (patch) => patch.files.reduce((/** @type {number} */ n, /** @type {any} */ m) => n + m.splices.reduce((/** @type {number} */ k, /** @type {any} */ x) => k + x[1].length + x[2].length, 0), 0)
      + Object.values(patch.tables).reduce((/** @type {number} */ n, /** @type {any} */ t) => n + t.rows.reduce((/** @type {number} */ k, /** @type {any} */ r) => k + 16 + (r[1] || []).reduce((/** @type {number} */ s, /** @type {any} */ v) => s + (v && v.length ? v.length : 8), 0), 0), 0);
    function pushUndo(id, entry) {
      let stack = undoStacks.get(id);
      if (!stack) { stack = []; undoStacks.set(id, stack); }
      stack.push(entry);
      const size = () => stack.reduce((s, e) => s + (e.bytes ? e.bytes.byteLength : e.patch ? weight(e.patch) : e.size || 0), 0);
      while (stack.length > UNDO_LIMIT || (stack.length > 1 && size() > UNDO_MAX_BYTES)) stack.shift();
    }

    /**
     * Several things done to a dataset, also those that are no operations (files added), taken back as one, by a copy from before them.
     * Nothing is left to undo when `fn` fails: what it had done is taken back at once.
     * @template T @param {string} id @param {string} label what the undo is called @param {() => Promise<T>} fn @returns {Promise<T>}
     */
    const together = (id, label, fn) => step(id, async () => {
      await recall(id);
      const handle = await datasets.ensureOpen(id); await datasets.dropIndexes(handle); const entry = { bytes: await handle.engine.export(), label };
      const before = (undoStacks.get(id) || []).slice(); const later = (redoStacks.get(id) || []).slice();
      try {
        const out = await fn(); undoStacks.set(id, before); redoStacks.delete(id); pushUndo(id, entry); return out;
      } catch (err) {
        undoStacks.set(id, before); redoStacks.set(id, later);
        await datasets.replaceBytes(id, entry.bytes, { action: 'undo', description: D.t('recipe.undo.prefix', { label }) }); throw err;
      }
    });

    /** Human-readable step description in the UI language. */
    const groupText = (params) => (params.group ? D.t('recipe.group', { group: params.group }) : '');
    const groupsText = (params) => (params.groups && params.groups.length ? D.t('recipe.group', { group: params.groups.join(', ') }) : '');
    const optText = (name, value) => (value ? D.inline(D.t(`op.${name}.${value}`)) : '');
    function describe(opId, params, result) {
      const cols = (params.columns || (params.column ? [params.column] : [])).join(', ');
      const n = result && typeof result.rows === 'number' ? D.t('recipe.rows', { n: result.rows }) : '';
      // What a step that keeps rows has counted is the rows it took away.
      const gone = result && typeof result.rows === 'number' ? D.t('recipe.rows.gone', { n: result.rows }) : '';
      switch (opId) {
        case 'rename_column': return D.t('recipe.rename_column', { column: params.column, name: params.name });
        case 'set_label': return D.t('recipe.set_label', { column: params.column, label: params.label, extra: (params.description ? D.t('recipe.set_label.description', { description: params.description }) : '') + (params.unit ? D.t('recipe.set_label.unit', { unit: params.unit }) : '') });
        case 'drop_columns': return D.t('recipe.drop_columns', { cols });
        case 'reorder_columns': return D.t('recipe.reorder_columns');
        case 'set_type': return D.t('recipe.set_type', { column: params.column, type: D.t('type.' + params.type), n: n + (result && result.lost > 0 ? D.t('recipe.set_type.lost', { n: result.lost }) : '') });
        case 'replace_text': return D.t('recipe.replace_text', { find: params.find, replace: params.replace || '', cols, n });
        case 'trim': return D.t('recipe.trim', { cols, n });
        case 'pseudonymize': return D.t('recipe.pseudonymize', { cols, method: D.t('recipe.pseudonymize.' + (params.method === 'mask' ? 'mask' : params.method === 'sequence' ? 'sequence' : 'hash')), n });
        case 'change_case': return D.t('recipe.change_case', { mode: D.t('opt.mode.' + params.mode), cols, n });
        case 'fix_encoding': return D.t('recipe.fix_encoding', { cols, n });
        case 'replace_value': return D.t('recipe.replace_value', { column: params.column, n });
        case 'fill_missing': return D.t('recipe.fill_missing', { column: params.column, n });
        case 'edit_cell': return D.t('recipe.edit_cell', { column: params.column, row: params.rowid });
        case 'delete_rows': return D.t(params.keep ? 'recipe.delete_rows.keep' : 'recipe.delete_rows.drop', { where: params.where, n: gone });
        case 'remove_duplicates': return D.t('recipe.remove_duplicates', { on: cols ? D.t('recipe.remove_duplicates.on', { cols }) : '', n: gone }) + (result && result.left ? D.t('recipe.remove_duplicates.left', { n: result.left }) : '');
        case 'add_column': return D.t('recipe.add_column', { name: params.name, expression: params.expression });
        case 'combine_columns': return D.t('recipe.combine_columns', { cols, name: params.name });
        case 'split_column': return D.t('recipe.split_column', { column: params.column, delimiter: params.delimiter });
        case 'pivot_longer': return D.t('recipe.pivot_longer', { cols });
        case 'pivot_wider': return D.t('recipe.pivot_wider', { names: params.names, values: params.values });
        case 'sql': { const sql = String(params.statement); return `SQL: ${sql.length > 80 ? sql.slice(0, 79) + '…' : sql}`; }
        case 'python_step': return D.t('recipe.python_step', { n: result && typeof result.rows === 'number' ? D.t('recipe.rows', { n: result.rows }) : '' });
        case 'r_step': return D.t('recipe.r_step', { n: result && typeof result.rows === 'number' ? D.t('recipe.rows', { n: result.rows }) : '' });
        case 'geo_centroid': return D.t('recipe.geo_centroid', { column: params.column, lon: params.lonName || 'lon', lat: params.latName || 'lat', n });
        case 'geo_area': return D.t('recipe.geo_area', { column: params.column, name: params.name || 'area_km2', n });
        case 'geo_length': return D.t('recipe.geo_length', { column: params.column, name: params.name || 'length_km', n });
        case 'geo_reproject': return D.t('recipe.geo_reproject', { x: params.xColumn, y: params.yColumn, crs: params.direction === 'to_sweref' ? 'SWEREF 99 TM' : 'WGS 84', n });
        case 'geo_region': return D.t(params.level === 'lan' ? 'recipe.geo_region.lan' : 'recipe.geo_region.kommun', { lon: params.lonColumn, lat: params.latColumn, n: result && typeof result.matched === 'number' ? D.t('recipe.geo_region.matched', { matched: result.matched, rows: result.rows }) : n });
        case 'geo_repair': return D.t('op.geo_repair') + D.t('recipe.geo_repair.done', { repaired: result && result.repaired || 0, removed: result && result.removed || 0 });
        case 'geo_from_system': return D.t('op.geo_from_system') + n;
        case 'geo_height': return D.t('recipe.geo_height', { lon: params.lonColumn, lat: params.latColumn, name: params.name || 'hojd', matched: result && typeof result.matched === 'number' ? result.matched : '', rows: result && typeof result.rows === 'number' ? result.rows : '' });
        case 'geo_height_along': return D.t('recipe.geo_height_along', { column: params.column, step: params.step || 10, matched: result && typeof result.matched === 'number' ? result.matched : '', rows: result && typeof result.rows === 'number' ? result.rows : '' });
        case 'duplicate_column': return D.t('recipe.duplicate_column', { column: params.column, name: params.name });
        case 'clean_names': return D.t('recipe.clean_names', { count: result && typeof result.columns === 'number' ? result.columns : '' });
        case 'round_numbers': if (Number(params.decimals) < 0) return D.t('recipe.round_numbers.tens', { cols, step: D.require('ui/i18n').formatNumber(Math.pow(10, -Math.trunc(Number(params.decimals)))), n });
          return D.t('recipe.round_numbers', { cols, decimals: Number(params.decimals) || 0, n });
        case 'pad_text': return D.t('recipe.pad_text', { cols, length: params.length, n });
        case 'clean_chars': return D.t('recipe.clean_chars', { cols, mode: D.t('opt.mode.' + params.mode), n });
        case 'recode_values': return D.t('recipe.recode_values', { column: params.column, n });
        case 'remove_empty': return D.t('recipe.remove_empty', { n: gone });
        case 'sort_rows': return D.t('recipe.sort_rows', { column: params.column, direction: D.t('opt.direction.' + (params.direction === 'desc' ? 'desc' : 'asc')) });
        case 'keep_top': return D.t('recipe.keep_top', { count: params.count, column: params.column, group: groupText(params), n: gone });
        case 'sample_rows': return D.t(params.unit === 'percent' ? 'recipe.sample_rows.percent' : 'recipe.sample_rows', { count: params.count, n: gone });
        case 'substring': return D.t('recipe.substring', { name: params.name, column: params.column });
        case 'date_part': return D.t('recipe.date_part', { name: params.name, part: D.t('opt.part.' + params.part), column: params.column });
        case 'date_diff': return D.t('recipe.date_diff', { name: params.name, unit: D.t('opt.unit.' + params.unit), start: params.start, end: params.end || D.t('recipe.today') });
        case 'ovk_next': return D.t('recipe.ovk_next', { name: params.name, last: params.last });
        case 'bin_numeric': return D.t('recipe.bin_numeric', { name: params.name, column: params.column });
        case 'share_of_total': return D.t('recipe.share_of_total', { name: params.name, column: params.column, group: groupText(params) });
        case 'rank_values': return D.t('recipe.rank_values', { name: params.name, column: params.column, group: groupText(params) });
        case 'running_total': return D.t('recipe.running_total', { name: params.name, column: params.column, group: groupText(params) });
        case 'change_previous': return D.t('recipe.change_previous', { name: params.name, column: params.column, group: groupText(params) });
        case 'standardize': return D.t('recipe.standardize', { name: params.name, column: params.column });
        case 'set_value_labels': return D.t(String(params.labels || '').trim() ? 'recipe.set_value_labels' : 'recipe.set_value_labels.none', { column: params.column });
        case 'apply_value_labels': return D.t(params.direction === 'codes' ? 'recipe.apply_value_labels.codes' : 'recipe.apply_value_labels', { column: params.column, n });
        case 'regex_filter': return D.t(params.keep === 'other' ? 'recipe.regex_filter.other' : 'recipe.regex_filter', { pattern: params.pattern, column: params.column, n: params.keep === 'other' ? n : gone });
        case 'regex_extract': return D.t('recipe.regex_extract', { pattern: params.pattern, column: params.column, names: params.names || '' });
        case 'regex_flag': return D.t('recipe.regex_flag', { pattern: params.pattern, column: params.column, name: params.name });
        case 'regex_count': return D.t('recipe.regex_count', { pattern: params.pattern, column: params.column, name: params.name });
        case 'regex_split': return D.t(String(params.name || '').includes(',') ? 'recipe.regex_split.names' : 'recipe.regex_split', { pattern: params.pattern, column: params.column, name: params.name });
        case 'ts_period': return D.t('recipe.ts_period', { name: params.name, column: params.column });
        case 'ts_aggregate': return D.t('recipe.ts_aggregate', { to: optText('ts_aggregate.to', params.to), how: optText('ts_aggregate.how', params.how), cols, group: groupsText(params), n });
        case 'ts_change': return D.t('recipe.ts_change', { name: params.name, column: params.column, compare: optText('ts_change.compare', params.compare), group: groupsText(params) });
        case 'ts_index': return D.t('recipe.ts_index', { name: params.name, column: params.column, base: params.base, group: groupsText(params) });
        case 'ts_moving': return D.t('recipe.ts_moving', { name: params.name, column: params.column, window: params.window, group: groupsText(params) });
        case 'ts_seasonal': return D.t('recipe.ts_seasonal', { name: params.name, column: params.column, group: groupsText(params) }) + (result && result.lost > 0 ? D.t('recipe.ts_seasonal.lost', { n: result.lost }) : '');
        case 'predict_model': return D.t('recipe.predict_model', { name: params.name, model: params.model ? params.model.name : '' });
        // A change set is an AI change only when someone asked the AI for it; one made with the tools, Ändra or a card is a change set.
        case 'ifc_changeset': {
          const kind = D.t(_ifc.askedAi(params.provenance) ? 'op.ifc_changeset' : 'op.ifc_changeset.hand'); const what = _ifc.whatOf(params.changes);
          return what ? D.t('op.ifc_changeset.did', { kind, what }) : kind;
        }
        default: {
          // An operation without its own sentence still reads as its name in the recipe list, never as its id.
          const title = D.t('op.' + opId);
          return title === 'op.' + opId ? opId : title;
        }
      }
    }

    /**
     * Apply an operation to a dataset. An operation the tier in effect hides (platform/tier, the entries `op:<id>`: the heights,
     * the model's steps) is refused in the notice's words, so a recipe, a flow or a command never runs it; undoing always works.
     * @param {string} id dataset id
     * @param {string} opId
     * @param {Record<string, any>} params
     * @param {{ai?: boolean|{own: any[]}, who?: string, noUndo?: boolean, noLog?: boolean, logAction?: string, description?: string, ask?: boolean, redo?: boolean, undoLabel?: string, replay?: any}} [options] `replay`: the chain of steps this one is replayed in (replayNow); `undoLabel`: what the undo is called when
     *   several steps are taken back with it (the ones after the first are applied with noUndo); `ask: false`
     *   (a flow at start): the operation gets it as `ctx.ask`, and its engines and fetches then ask for nothing
     */
    /** The steps that are code. One that an AI wrote is marked in the log (`ai`) and runs as an AI's whenever it is run again (data/ai-engines), by whoever; a step from before 2027 has no mark. */
    const CODE = new Set(['python_step', 'r_step', 'ifc_python']);
    const byAi = (/** @type {any} */ step) => !!(step && step.ai && CODE.has(step.op));
    const apply = (id, opId, params, options = {}) => step(id, async () => { await recall(id); return applyNow(id, opId, params, options); });
    /** @param {string} id @param {string} opId @param {Record<string, any>} params @param {any} options */
    async function applyNow(id, opId, params, options) {
      if (options.logAction !== 'undo') tier.guard('op:' + opId);
      const op = ops.get(opId); const later = () => (D.has('data/tables-later') ? D.require('data/tables-later') : null);
      // A place is read from two columns: the same one for both gives places that are nowhere.
      const [x, y] = [params.xColumn || params.lonColumn, params.yColumn || params.latColumn];
      if (x && x === y) throw new Error(D.t('op.err.same.column', { name: x }));
      const handle = await datasets.ensureOpen(id);
      // The rows of a kind that is worked out from something else (an IFC5 model from its layers) are not changed one by one.
      if (kinds.of(handle.meta).computed && !op.beside) throw new Error(D.t('recipes.err.computed', { name: handle.meta.name }));
      params = ops.ownNames(op, params, handle.columns);
      const ctx = ops.makeContext(handle.engine, handle.columns);
      ctx.datasetId = id;
      ctx.ask = options.ask;
      ctx.replay = options.replay;
      ctx.who = options.who || 'recipe'; // which AI's session its code has (data/ai-engines)
      ctx.ai = options.ai || false; // an AI's change of a model leaves its approvals alone (data/approval-guard)
      const guard = D.has('data/protected-columns') ? D.require('data/protected-columns') : null;
      const guarded = guard ? guard.list(handle.meta, handle.columns) : [];
      const columnsBefore = handle.columns.map((c) => ({ name: c.name, type: c.type }));
      // Sort indexes would block column rebuilds (ALTER TABLE DROP COLUMN); they are recreated on the next sort.
      await datasets.dropIndexes(handle);
      let undoEntry = /** @type {any} */ (null);
      /** What takes the step back is kept; `patch` when the step tells its rows (byRows), and then once they are changed. @param {any} [patch] */
      const hold = async (patch) => {
        if (options.noUndo) return;
        const label = options.undoLabel || describe(opId, params);
        undoEntry = patch ? { patch, label, made: await undoKeep.madeOf(handle.engine) } : op.inverse ? { inverse: await op.inverse(ctx, params), forward: { op: opId, params }, label } : { bytes: await handle.engine.export(), label };
        if (hidesSecret(op)) undoEntry.secret = true;
        pushUndo(id, undoEntry);
        if (!options.redo) redoStacks.delete(id);
      };
      // A model's tables that nobody has compared with its file yet are compared before they are kept, or changed by hand.
      const proved = async () => { if (later()) await later().now(id); };
      if (!op.byRows) { await proved(); await hold(); }
      // A step that failed changed nothing, so there is nothing to undo.
      const forget = () => { const stack = undoStacks.get(id); if (stack && undoEntry && stack[stack.length - 1] === undoEntry) stack.pop(); };
      // After the snapshot (export reopens the connection): operations that need other datasets attach them here.
      if (op.prepare) { try { await op.prepare(ctx, params); } catch (err) { forget(); throw err; } }
      // The approvals of a delivery plan are the person's (data/delivery-marks): a step for an AI that changes one is rolled back.
      const marks = options.ai && !handle.meta.model ? D.require('data/delivery-marks') : null; const approved = marks ? await marks.approvalsIn(handle.engine) : '';
      let result; let tied = false; let told = /** @type {any} */ (null); const facts = JSON.stringify(handle.meta.model === undefined ? null : handle.meta.model); const moves = handle.meta.guidMoves;
      // A step that knows its rows changes them alone, and is taken back by them (P-3179); else, or when that does not hold, the whole file is kept first.
      let rows = op.byRows && op.byRows(ctx) ? await datasets.follow(handle) : null;
      if (op.byRows && !rows) { await proved(); await hold(); }
      try {
        for (;;) {
          try {
            await handle.engine.run('savepoint dm_op');
            result = await op.apply(ctx, params);
            if (marks && await marks.approvalsIn(handle.engine) !== approved) throw new Error(D.t('commands.err.person'));
            if (rows && !(told = await rows.changes())) throw Object.assign(new Error('the rows are not known'), { code: 'part' });
            await handle.engine.run('release dm_op');
            break;
          } catch (err) {
            handle.engine.epoch++;
            try { await handle.engine.run('rollback to dm_op'); await handle.engine.run('release dm_op'); } catch (_e) { /* ignore */ }
            if (!rows || !err || /** @type {any} */ (err).code !== 'part' || op.byRows(ctx)) { forget(); throw err; }
            rows.done(); rows = null; if (facts !== 'null') handle.meta.model = JSON.parse(facts); if (moves) handle.meta.guidMoves = moves; else delete handle.meta.guidMoves;
            await proved(); await hold();
          }
        }
        if (ctx.columnsChanged) await datasets.writeColumns(handle, ctx.columns);
        if (ctx.zones) await datasets.setZones(handle, ctx.zones);
        const description = options.description || describe(opId, params, result);
        // A recipe replayed on the same dataset (an API update) is already in its log.
        if (!options.noLog) await datasets.appendLog(handle, options.logAction || 'op', { op: opId, params: redactSecrets(op, ctx.logged || params), result: result || {}, description, ...(byAi({ op: opId, ai: options.replay ? options.replay.step.ai : options.ai }) ? { ai: true } : {}) });
        // What the step took in from other datasets stays written with the data (data/project-ties).
        tied = await datasets.tieHandle(handle, (JSON.stringify(params).match(/\bds_[a-z0-9]{8,}\b/g) || []).concat(ctx.readFrom || []));
        await datasets.refreshCounts(handle);
        // With the log's own row among them.
        if (rows) { const { back } = (await rows.changes()) || told; await hold(back); later().begin(id, back); } else if (op.byRows && later()) later().forget(id);
      } finally { if (rows) rows.done(); }
      datasets.scheduleSave(id);
      // The list of datasets is what tells whom the data belongs to, so a new tie is there at once.
      if (tied) await datasets.saveNow(id).catch((/** @type {any} */ err) => D.log('recipes', 'the tie was not saved yet', err));
      // What no dialog could foresee (a pivot, a code step, SQL) is told afterwards, with the way back.
      const gone = guard && guarded.length ? guard.lost(guarded, columnsBefore, handle.columns) : [];
      if (gone.length && !options.noLog) datasets.notify('protected-lost', { id, columns: gone });
      return result || {};
    }

    /** Preview an operation's effect without applying it (if the operation supports it). */
    async function preview(id, opId, params) {
      const op = ops.get(opId);
      if (!op.preview) return null;
      const handle = await datasets.ensureOpen(id);
      // The preview's context names the dataset too, as apply's does: steps on models look the dataset up.
      const ctx = ops.makeContext(handle.engine, handle.columns);
      ctx.datasetId = id;
      return op.preview(ctx, ops.ownNames(op, params, handle.columns));
    }

    /**
     * An operation done on a copy of the dataset, which nobody else sees: its rows and columns afterwards. Null for one that needs more
     * than the table itself (another dataset, a model, code, something fetched), found out by what it reaches for.
     * @template T @param {string} id @param {string} opId @param {Record<string, any>} params @param {(engine: any, columns: any[]) => Promise<T>} read @returns {Promise<T|null>}
     */
    async function onCopy(id, opId, params, read) {
      const op = ops.get(opId); if (op.prepare || /^(python_step|r_step|ifc_)/.test(opId)) return null;
      const handle = await datasets.ensureOpen(id); if (kinds.of(handle.meta).computed) return null;
      const engine = new (D.require('engines/sqlite').SqliteEngine)(); const beyond = {};
      const stop = { get() { throw beyond; } };
      try {
        await engine.start(); await engine.open(await datasets.exportBytes(id));
        for (const r of ((await engine.exec("select name from sqlite_master where type = 'index' and name like '\\_idx\\_%' escape '\\'"))[0] || { values: [] }).values) await engine.run(`drop index ${ops.q(r[0])}`);
        const ctx = Object.defineProperties(ops.makeContext(engine, handle.columns), { datasetId: stop, ask: stop });
        await op.apply(ctx, ops.ownNames(op, params, handle.columns));
        return await read(engine, ctx.columns);
      } catch (err) { if (err === beyond) return null; throw err; } finally { engine.terminate(); }
    }
    function canUndo(id) { const s = undoStacks.get(id); return !!(s && s.length); }
    /** What the last undoable change of a dataset is known by, null without one: whether another change has come since. @param {string} id */
    function undoMark(id) { const s = undoStacks.get(id); return s && s.length ? s[s.length - 1] : null; }
    /** All that can be undone, oldest first, each known as `undoMark` knows it (data/ai-changes: which of them a command made). @param {string} id @returns {any[]} */
    const undoMarks = (id) => (undoStacks.get(id) || []).slice();
    function undoLabel(id) { const s = undoStacks.get(id); return s && s.length ? s[s.length - 1].label : ''; }
    function canRedo(id) { const s = redoStacks.get(id); return !!(s && s.length); }
    function redoLabel(id) { const s = redoStacks.get(id); return s && s.length ? s[s.length - 1].label : ''; }

    /**
     * A step that also moved where the dataset comes from (a merge with a server's version, data/ifc-merge adopt) has the source
     * from before it in its undo entry (`source`): it comes back with the content, so that the next comparison is with the version
     * the content builds on. `back`, the entry for the way back, gets the source of now.
     * @param {string} id @param {any} entry @param {any} back
     */
    async function sourceBack(id, entry, back) {
      if (!('source' in entry)) return;
      back.source = (await datasets.get(id)).source;
      await datasets.updateMeta(id, { source: entry.source }, { quiet: true });
    }

    /** What is being taken back or done again in each dataset. @type {Map<string, Promise<any>>} */
    const going = new Map();
    /**
     * One at a time in each dataset: the rows are back a while before all that belongs to them is (the log, the file, the way on), and
     * the next press would otherwise meet a step half done, find nothing to do again, or keep a copy of a file half written. A step under
     * way is waited for too: a copy taken before it stood in the log would bring its rows back without it, and the recipe lacked it (P-2362).
     * @template T @param {string} id @param {() => Promise<T>} work @returns {Promise<T>}
     */
    function inTurn(id, work) {
      const run = async () => { await Promise.allSettled(Array.from(ahead.get(id) || [])); return during(id, async () => { await recall(id); return work(); }); };
      const mine = (going.get(id) || Promise.resolve()).then(run, run);
      going.set(id, mine);
      const done = () => { if (going.get(id) === mine) going.delete(id); };
      mine.then(done, done);
      return mine;
    }
    /**
     * Something changed that is kept beside the content, as a fact of the dataset (a model's sheets, its underlays, its schedule's rules,
     * its design alternatives), taken back as one step by the fact as it was (P-2897). A change that failed, or changed nothing, is none.
     * @template T @param {string} id @param {string} key the fact in `_meta` @param {string} label what the undo is called @param {() => Promise<T>} fn @returns {Promise<T>}
     */
    const beside = (id, key, label, fn) => step(id, async () => {
      await recall(id); const now = async () => JSON.stringify((await datasets.ensureOpen(id)).meta[key] ?? null);
      const was = await now(); const out = await fn();
      if (await now() !== was) { pushUndo(id, { meta: { [key]: JSON.parse(was) }, label }); redoStacks.delete(id); }
      return out;
    });
    /** Who holds a fact in an open view, and takes it anew. @type {Record<string, () => {retake: (id: string) => Promise<void>, settle: (id: string) => Promise<void>, restore?: (id: string, value: any) => Promise<void>}>} */
    const HOLDERS = { drawings: () => D.require('data/model-drawings'), underlays: () => D.require('data/underlays') };
    /** The fact of an entry comes back; the entry for the way back. @param {string} id @param {any} entry @returns {Promise<any>} */
    async function besideBack(id, entry) {
      const [key] = Object.keys(entry.meta); const holder = HOLDERS[key] ? await D.ensure(['bearbeta', 'underlays'], HOLDERS[key]) : null; if (holder) await holder.settle(id);
      const back = { meta: { [key]: JSON.parse(JSON.stringify((await datasets.ensureOpen(id)).meta[key] ?? null)) }, label: entry.label };
      if (holder && holder.restore) await holder.restore(id, entry.meta[key]); else await datasets.updateMeta(id, { [key]: entry.meta[key] }, { quiet: true });
      if (holder) await holder.retake(id);
      return back;
    }
    /**
     * A step taken back, or done again, by the rows it changed (P-3179): they get what they had, and all else stays. The IFC file gets back, byte for byte, what went.
     * @param {string} id @param {any} entry @param {'undo'|'redo'} action @param {(back: any) => any[][]} lists what can be undone and done again once it is done
     * @returns {Promise<any>} the entry for the way back
     */
    async function rowsBack(id, entry, action, lists) {
      const handle = await datasets.ensureOpen(id); const w = workOf(id); const made = await undoKeep.madeOf(handle.engine); if (handle.meta.kind === 'model' && entry.made !== made) return fileBack(id, handle, entry, action);
      const unproved = await unsure(handle); const rows = await datasets.follow(handle); const back = /** @type {any} */ ({ label: entry.label, made });
      // A dataset that cannot be followed (it has moved to a folder since) keeps the whole file for the way back.
      if (!rows) Object.assign(back, { bytes: await handle.engine.export(), unproved });
      try {
        await datasets.replaceBytes(id, { patch: entry.patch, then: async () => { if (rows) { const got = await rows.changes(); if (got) back.patch = got.back; rows.done(); if (!got) { back.bytes = await asItWas(handle); back.unproved = unproved; } if (back.patch && !('source' in entry)) w.next = lists(back); } } }, { action, description: D.t(`recipe.${action}.prefix`, { label: entry.label }) });
      } catch (err) {
        // The rows are laid all or none: a file that is another than the one the step made is left as it is.
        if (/DM_PATCH/.test(String(err && /** @type {any} */ (err).message))) { D.log('recipes', 'a step held as rows does not fit', err); throw Object.assign(new Error(D.t('recipe.err.undo.file')), { cause: err }); } throw err;
      } finally { w.next = null; if (rows) rows.done(); }
      if (rows && D.has('data/tables-later')) D.require('data/tables-later').begin(id, back.patch || null);
      // Said now, not at the next press.
      if (!back.patch && !back.bytes) datasets.notify('way-lost', { id, action });
      return back;
    }
    /** Whether the log has a step that may be the person's own in a model's tables. @param {any} handle @returns {Promise<boolean>} */
    async function handSteps(handle) { const [n] = await handle.engine.exec("select count(*) from _log where action = 'op' and details not like '%\"op\":\"ifc\\_%' escape '\\'"); return Number(n.values[0][0]) > 0; }
    /** Whether a model's tables wait to be compared with its file, and would be made anew from it without taking anything of the person's: a copy of them taken now is compared when it comes back. @param {any} handle @returns {Promise<boolean>} */
    const unsure = async (handle) => handle.meta.kind === 'model' && !!handle.unproved && !(await handSteps(handle));
    /** A copy of the whole dataset stands again: what waited to be compared is gone, but for what the copy itself had waiting. @param {string} id @param {any} entry */
    async function copyBack(id, entry) {
      const later = entry.unproved ? await D.ensure(['model'], () => D.require('data/tables-later')) : D.has('data/tables-later') ? D.require('data/tables-later') : null;
      if (later) later.forget(id); if (entry.unproved) later.begin(id, null);
    }
    /**
     * The same when the rows may have other numbers now than when the step was made: the IFC file and all that is no table of the model get what they had, and the tables are
     * read from the file. What takes it back is the whole dataset. @param {string} id @param {any} handle @param {any} entry @param {'undo'|'redo'} action @returns {Promise<any>}
     */
    async function fileBack(id, handle, entry, action) {
      // What the person has changed in the tables by hand is not in the file. The file is read for it only when the log has such a step; what cannot be tried is said.
      const own = await handSteps(handle) && (await D.ensure(['model'], () => D.require('data/tables-later')).then((later) => later.byHand(id)).catch(() => ['?'])).length > 0;
      const model = await D.ensure(['model'], () => D.require('data/model')); const back = { label: entry.label, unproved: await unsure(handle), bytes: await handle.engine.export() }; const said = { action, description: D.t(`recipe.${action}.prefix`, { label: entry.label }) }; let laid = false;
      // Nothing is saved in the middle of it.
      handle.stepping = (handle.stepping || 0) + 1; let held = true; const done = () => { if (held) { held = false; handle.stepping -= 1; } };
      try {
        await datasets.replaceBytes(id, { patch: entry.patch, but: Object.keys(model.TABLE_FIELDS), then: async () => { laid = true; await model.rebuildTables(id, await model.original(id)); done(); if (D.has('data/tables-later')) D.require('data/tables-later').forget(id); } }, said);
      } catch (err) {
        done(); if (laid) await datasets.replaceBytes(id, back.bytes);
        if (/DM_PATCH/.test(String(err && /** @type {any} */ (err).message))) { D.log('recipes', 'a step held as rows does not fit', err); throw Object.assign(new Error(D.t('recipe.err.undo.file')), { cause: err }); } throw err;
      } finally { done(); }
      if (own) datasets.notify('hand-lost', { id, action });
      return back;
    }
    /** The whole dataset as it was before the patch just laid, when the journal cannot tell its rows; null when that cannot be made either. @param {any} handle @returns {Promise<ArrayBuffer|null>} */
    async function asItWas(handle) {
      const engine = new (D.require('engines/sqlite').SqliteEngine)();
      try {
        const was = await handle.engine.laid(); if (!was) throw new Error('nothing was laid');
        await engine.start(); await engine.open(await handle.engine.export()); await engine.patch(was); return await engine.export();
      } catch (err) { D.log('recipes', 'the step cannot be gone over again', handle.meta.id, err); return null; } finally { engine.terminate(); }
    }
    /** The whole dataset as it was before a step that is held as rows, made from what stands now by taking back what came after it. @param {string} id @param {any} entry @returns {Promise<ArrayBuffer>} */
    async function wholeBefore(id, entry) {
      const later = (undoStacks.get(id) || []).slice().reverse(); const upTo = later.slice(0, later.indexOf(entry) + 1); const engine = new (D.require('engines/sqlite').SqliteEngine)();
      const from = upTo.map((x) => !x.patch && !x.inverse && !x.meta).lastIndexOf(true);
      try {
        await engine.start(); await engine.open((await D.require('platform/turns').copy(from < 0 ? await datasets.exportBytes(id) : await undoKeep.bytesOf(id, upTo[from]))).buffer);
        for (const x of upTo.slice(from + 1)) if (x.patch) await engine.patch(x.patch);
        return await engine.export();
      } finally { engine.terminate(); }
    }
    /** Restore the state before the last operation, after what is being taken back or done again already. @param {string} id @returns {Promise<string>} its label */
    const undo = (id) => inTurn(id, () => undoNow(id));
    async function undoNow(id) {
      const stack = undoStacks.get(id);
      if (!stack || !stack.length) throw new Error(D.t('recipe.err.nothing.undo'));
      const held = stack[stack.length - 1]; const bytes = held.inverse || held.meta || held.patch ? null : await undoKeep.bytesOf(id, held);
      const entry = stack.pop();
      const redo = redoStacks.get(id) || [];
      if (entry.inverse) {
        await apply(id, entry.inverse.op, entry.inverse.params, { noUndo: true, logAction: 'undo', description: D.t('recipe.undo.prefix', { label: entry.label }) });
        if (entry.forward) redo.push({ forward: entry.forward, label: entry.label });
      } else if (entry.meta) redo.push(await besideBack(id, entry));
      else if (entry.patch) {
        const back = await rowsBack(id, entry, 'undo', (x) => [stack.slice(), redo.concat(x).slice(-UNDO_LIMIT)]).catch((err) => { stack.push(entry); throw err; });
        await sourceBack(id, entry, back); if (back.patch || back.bytes) redo.push(back);
      } else {
        const handle = await datasets.ensureOpen(id); const back = /** @type {any} */ ({ unproved: await unsure(handle), bytes: await handle.engine.export(), label: entry.label });
        if (entry.secret) back.after = true;
        await datasets.replaceBytes(id, bytes, { action: 'undo', description: D.t('recipe.undo.prefix', { label: entry.label }) }); await copyBack(id, entry);
        await sourceBack(id, entry, back);
        redo.push(back);
      }
      redoStacks.set(id, redo.slice(-UNDO_LIMIT));
      return entry.label;
    }

    /** Do again the last step undone (B-129), in the same order: it can be undone once more. @param {string} id @returns {Promise<string>} its label */
    const redo = (id) => inTurn(id, () => redoNow(id));
    async function redoNow(id) {
      const stack = redoStacks.get(id);
      if (!stack || !stack.length) throw new Error(D.t('recipe.err.nothing.redo'));
      const held = stack[stack.length - 1]; const bytes = held.forward || held.meta || held.patch ? null : await undoKeep.bytesOf(id, held);
      const entry = stack.pop();
      if (entry.meta) pushUndo(id, await besideBack(id, entry));
      else if (entry.patch) { const back = await rowsBack(id, entry, 'redo', (x) => [(undoStacks.get(id) || []).concat(x).slice(-UNDO_LIMIT), stack.slice()]).catch((err) => { stack.push(entry); throw err; }); if (back.patch || back.bytes) pushUndo(id, back); await sourceBack(id, entry, back); }
      else if (entry.forward) await apply(id, entry.forward.op, entry.forward.params, { redo: true, logAction: 'redo', description: D.t('recipe.redo.prefix', { label: entry.label }) });
      else {
        const handle = await datasets.ensureOpen(id); const back = /** @type {any} */ ({ unproved: await unsure(handle), bytes: await handle.engine.export(), label: entry.label });
        if (entry.after) back.secret = true;
        pushUndo(id, back);
        await datasets.replaceBytes(id, bytes, { action: 'redo', description: D.t('recipe.redo.prefix', { label: entry.label }) }); await copyBack(id, entry);
        await sourceBack(id, entry, back);
      }
      return entry.label;
    }

    /** The log's entries of the steps that stand, the undone ones taken away, with the merges and saves taken in ('refresh') among them. @param {string} id */
    async function standing(id) {
      // An undo of a step with an inverse (a cell, a row) is an entry of its own, after the step: the two cancel, and a redo puts
      // the step back. An undo by snapshot brought the log from before the step back with it, and names no operation.
      const kept = []; const undone = [];
      for (const e of await datasets.log(id)) {
        if (!e.details || !e.details.op) continue;
        // A merge with a server's version ('refresh') is no step of the recipe, but its undo is its own and takes no step with it.
        if (e.action === 'op' || e.action === 'refresh') { kept.push(e); undone.length = 0; }
        else if (e.action === 'undo') { if (kept.length) undone.push(kept.pop()); }
        else if (e.action === 'redo') kept.push(undone.pop() || e);
      }
      return kept;
    }
    /** Recipe steps (operations) recorded in the dataset's log, `ai` on the code an AI wrote; `from` is the dataset, where a replay looks up what an old step named. */
    async function steps(id) {
      return (await standing(id)).filter((e) => e.action !== 'refresh').map((e) => ({ from: id, ts: e.ts, op: e.details.op, params: e.details.params, description: e.details.description || describe(e.details.op, e.details.params, e.details.result), ...(byAi(e.details) ? { ai: true } : {}) }));
    }

    /** Replay recipe steps on another dataset. Stops at the first failing step. */
    /** Secret parameters (salts) are never written to the log or the recipe. */
    function redactSecrets(op, params) {
      const secret = ((op && op.params) || []).filter((p) => p.secret && params && params[p.name] !== undefined && params[p.name] !== '');
      if (!secret.length) return params;
      const out = Object.assign({}, params);
      for (const p of secret) out[p.name] = '***';
      return out;
    }

    /**
     * The steps on one row of its own (a cell written, a row added or taken away): they point at rows by their place in this
     * dataset, so on another one, or on a new file, they would change other rows.
     * @param {{op: string}} step
     */
    const onOneRow = (step) => step.op === 'edit_cell' || step.op === 'add_row' || step.op === 'delete_row';

    /** @param {string} targetId @param {any[]} recipeSteps @param {{ask?: boolean, ai?: boolean, who?: string}} [options] `ask`, `ai` and `who` as for apply() */
    const replay = (targetId, recipeSteps, options = {}) => step(targetId, async () => { await recall(targetId); return replayNow(targetId, recipeSteps, options); });
    /** An error of a step in words a person can act on: the core's own refusal without its traceback (ai/core-words, of the group ai). @param {any} err @returns {Promise<string>} */
    async function saidOf(err) {
      const text = (err && err.message) || String(err); if (!/\bModelOpsError: /.test(text)) return text;
      D.log('recipes', text);
      try { return await D.ensure(['ai'], () => D.require('ai/core-words').refusalOf(text)); } catch { return String(text).trim().split('\n').pop() || text; }
    }
    /** @param {string} targetId @param {any[]} recipeSteps @param {any} options */
    async function replayNow(targetId, recipeSteps, options) {
      const done = [];
      // Several steps are taken back together, by a copy from before the first; one alone has its own way back.
      const together = recipeSteps.length > 1; let entry = null;
      const over = recipeSteps.some(byAi) ? D.require('data/ai-engines').task(options.who || 'recipe') : null;
      const chain = /** @type {any} */ ({ steps: recipeSteps }); // what the steps on a model tell one another (data/ifc-ops toldOf)
      try { for (const step of recipeSteps) {
        try {
          const op = ops.get(step.op);
          const missing = ((op && op.params) || []).filter((p) => p.secret && step.params && step.params[p.name] === '***');
          if (missing.length) throw new Error(D.t('recipe.err.secret', { op: step.op, params: missing.map((p) => p.name).join(', ') }));
          if (together && !entry) {
            const handle = await datasets.ensureOpen(targetId);
            await datasets.dropIndexes(handle);
            entry = { bytes: await handle.engine.export(), label: '' };
          }
          chain.step = step;
          await apply(targetId, step.op, step.params, { ask: options.ask, ai: options.ai || byAi(step), who: options.who, noUndo: together, replay: chain }); done.push({ step, ok: true });
        }
        catch (err) { done.push({ step, ok: false, error: await saidOf(err) }); break; }
      } } finally { if (over) await over(); }
      const n = done.filter((x) => x.ok).length;
      if (entry && n) { entry.label = D.t('recipe.run.label', { n }); if (done.some((x) => x.ok && hidesSecret(ops.get(x.step.op)))) entry.secret = true; pushUndo(targetId, entry); redoStacks.delete(targetId); }
      return done;
    }

    async function toSQL(id) {
      const handle = await datasets.ensureOpen(id);
      const ctx = ops.makeContext(handle.engine, handle.columns);
      const lines = [D.t('recipe.sql.header'), ''];
      for (const s of await steps(id)) { lines.push(ops.remark('-- ', s.description)); for (const l of ops.get(s.op).toSQL(s.params, ctx)) lines.push(l); lines.push(''); }
      return lines.join('\n');
    }

    async function toR(id) {
      const meta = await datasets.get(id);
      const handle = await datasets.ensureOpen(id);
      const ctx = ops.makeContext(handle.engine, handle.columns);
      const lines = [D.t('recipe.r.header'), `df <- dm_read(${JSON.stringify(meta ? (meta.shortName || meta.name) : id)})`, ''];
      for (const s of await steps(id)) { lines.push(ops.remark('# ', s.description)); lines.push(ops.get(s.op).toR(s.params, ctx)); lines.push(''); }
      lines.push(`dm_write(df, ${JSON.stringify((meta ? meta.name : D.t('datasets.default.name')) + D.t('recipe.r.suffix'))})`);
      return lines.join('\n');
    }

    function exportJson(recipeSteps, name) {
      return JSON.stringify({ app: 'Dataspatium', kind: 'recipe', version: D.version, name: name || D.t('recipe.default.name'), created: new Date().toISOString(), steps: recipeSteps.map((s) => ({ op: s.op, params: s.params, description: s.description, ...(byAi(s) ? { ai: true } : {}) })) }, null, 2);
    }

    /** The copies from before the last steps that Ångra holds, newest first; `bytes` reads one, the whole dataset as a file. @param {string} id @returns {Promise<Array<{label: string, bytes: () => Promise<ArrayBuffer>}>>} */
    async function copies(id) { await recall(id); return (undoStacks.get(id) || []).filter((x) => !x.inverse && !x.meta).reverse().map((x) => ({ label: String(x.label || ''), bytes: () => (x.patch ? wholeBefore(id, x) : undoKeep.bytesOf(id, x)) })); }
    return { apply, byAi, together, beside, copies, preview, onCopy, undo, redo, recall, canUndo, canRedo, undoMark, undoMarks, undoLabel, redoLabel, steps, standing, onOneRow, replay, toSQL, toR, exportJson, describe };
  });
})();
