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
  D.define('data/recipes', ['data/datasets', 'data/operations', 'data/operations-extra', 'data/operations-regex', 'data/code-steps', 'data/operations-timeseries', 'data/operations-kinds', 'data/ifc-ops', 'data/models', 'data/plan-edit', 'data/geo-edit', 'platform/tier'], (datasets, ops, _extra, _regex, _code, _timeseries, _kinds, _ifc, _models, _plan, _geo, tier) => {
    const UNDO_LIMIT = 10;
    const UNDO_MAX_BYTES = 80 * 1024 * 1024;
    /**
     * Undo entries hold either a full snapshot (`bytes`) or an inverse operation (`inverse`) for cheap,
     * frequent operations such as cell edits.
     * @type {Map<string, Array<{bytes?: ArrayBuffer, inverse?: {op: string, params: any}, label: string}>>}
     */
    const undoStacks = new Map();
    // What was undone, to do again (B-129): the step itself where it has an inverse, else the bytes before the undo. A new step
    // (not a redo) clears it.
    const redoStacks = new Map();

    function pushUndo(id, entry) {
      let stack = undoStacks.get(id);
      if (!stack) { stack = []; undoStacks.set(id, stack); }
      stack.push(entry);
      const size = () => stack.reduce((s, e) => s + (e.bytes ? e.bytes.byteLength : 0), 0);
      while (stack.length > UNDO_LIMIT || (stack.length > 1 && size() > UNDO_MAX_BYTES)) stack.shift();
    }

    /** Human-readable step description in the UI language. */
    const groupText = (params) => (params.group ? D.t('recipe.group', { group: params.group }) : '');
    const groupsText = (params) => (params.groups && params.groups.length ? D.t('recipe.group', { group: params.groups.join(', ') }) : '');
    const optText = (name, value) => (value ? D.t(`op.${name}.${value}`).toLowerCase() : '');
    function describe(opId, params, result) {
      const cols = (params.columns || (params.column ? [params.column] : [])).join(', ');
      const n = result && typeof result.rows === 'number' ? D.t('recipe.rows', { n: result.rows }) : '';
      switch (opId) {
        case 'rename_column': return D.t('recipe.rename_column', { column: params.column, name: params.name });
        case 'set_label': return D.t('recipe.set_label', { column: params.column, label: params.label, extra: (params.description ? D.t('recipe.set_label.description', { description: params.description }) : '') + (params.unit ? D.t('recipe.set_label.unit', { unit: params.unit }) : '') });
        case 'drop_columns': return D.t('recipe.drop_columns', { cols });
        case 'reorder_columns': return D.t('recipe.reorder_columns');
        case 'set_type': return D.t('recipe.set_type', { column: params.column, type: params.type, n });
        case 'replace_text': return D.t('recipe.replace_text', { find: params.find, replace: params.replace || '', cols, n });
        case 'trim': return D.t('recipe.trim', { cols, n });
        case 'pseudonymize': return D.t('recipe.pseudonymize', { cols, method: D.t('recipe.pseudonymize.' + (params.method === 'mask' ? 'mask' : params.method === 'sequence' ? 'sequence' : 'hash')), n });
        case 'change_case': return D.t('recipe.change_case', { mode: params.mode, cols, n });
        case 'fix_encoding': return D.t('recipe.fix_encoding', { cols, n });
        case 'replace_value': return D.t('recipe.replace_value', { column: params.column, n });
        case 'fill_missing': return D.t('recipe.fill_missing', { column: params.column, n });
        case 'edit_cell': return D.t('recipe.edit_cell', { column: params.column, row: params.rowid });
        case 'delete_rows': return D.t(params.keep ? 'recipe.delete_rows.keep' : 'recipe.delete_rows.drop', { where: params.where, n });
        case 'remove_duplicates': return D.t('recipe.remove_duplicates', { on: cols ? D.t('recipe.remove_duplicates.on', { cols }) : '', n });
        case 'add_column': return D.t('recipe.add_column', { name: params.name, expression: params.expression });
        case 'combine_columns': return D.t('recipe.combine_columns', { cols, name: params.name });
        case 'split_column': return D.t('recipe.split_column', { column: params.column, delimiter: params.delimiter });
        case 'pivot_longer': return D.t('recipe.pivot_longer', { cols });
        case 'pivot_wider': return D.t('recipe.pivot_wider', { names: params.names, values: params.values });
        case 'sql': return `SQL: ${String(params.statement).slice(0, 80)}`;
        case 'python_step': return D.t('recipe.python_step', { n: result && typeof result.rows === 'number' ? D.t('recipe.rows', { n: result.rows }) : '' });
        case 'r_step': return D.t('recipe.r_step', { n: result && typeof result.rows === 'number' ? D.t('recipe.rows', { n: result.rows }) : '' });
        case 'geo_centroid': return D.t('recipe.geo_centroid', { column: params.column, lon: params.lonName || 'lon', lat: params.latName || 'lat', n });
        case 'geo_area': return D.t('recipe.geo_area', { column: params.column, name: params.name || 'area_km2', n });
        case 'geo_length': return D.t('recipe.geo_length', { column: params.column, name: params.name || 'length_km', n });
        case 'geo_reproject': return D.t('recipe.geo_reproject', { x: params.xColumn, y: params.yColumn, crs: params.direction === 'to_sweref' ? 'SWEREF 99 TM' : 'WGS 84', n });
        case 'geo_region': return D.t(params.level === 'lan' ? 'recipe.geo_region.lan' : 'recipe.geo_region.kommun', { lon: params.lonColumn, lat: params.latColumn, n: result && typeof result.matched === 'number' ? D.t('recipe.geo_region.matched', { matched: result.matched, rows: result.rows }) : n });
        case 'geo_height': return D.t('recipe.geo_height', { lon: params.lonColumn, lat: params.latColumn, name: params.name || 'hojd', matched: result && typeof result.matched === 'number' ? result.matched : '', rows: result && typeof result.rows === 'number' ? result.rows : '' });
        case 'geo_height_along': return D.t('recipe.geo_height_along', { column: params.column, step: params.step || 10, matched: result && typeof result.matched === 'number' ? result.matched : '', rows: result && typeof result.rows === 'number' ? result.rows : '' });
        case 'duplicate_column': return D.t('recipe.duplicate_column', { column: params.column, name: params.name });
        case 'clean_names': return D.t('recipe.clean_names', { count: result && typeof result.columns === 'number' ? result.columns : '' });
        case 'round_numbers': return D.t('recipe.round_numbers', { cols, decimals: Number(params.decimals) || 0, n });
        case 'pad_text': return D.t('recipe.pad_text', { cols, length: params.length, n });
        case 'clean_chars': return D.t('recipe.clean_chars', { cols, mode: D.t('opt.mode.' + params.mode), n });
        case 'recode_values': return D.t('recipe.recode_values', { column: params.column, n });
        case 'remove_empty': return D.t('recipe.remove_empty', { n });
        case 'sort_rows': return D.t('recipe.sort_rows', { column: params.column, direction: D.t('opt.direction.' + (params.direction === 'desc' ? 'desc' : 'asc')) });
        case 'keep_top': return D.t('recipe.keep_top', { count: params.count, column: params.column, group: groupText(params), n });
        case 'sample_rows': return D.t(params.unit === 'percent' ? 'recipe.sample_rows.percent' : 'recipe.sample_rows', { count: params.count, n });
        case 'substring': return D.t('recipe.substring', { name: params.name, column: params.column });
        case 'date_part': return D.t('recipe.date_part', { name: params.name, part: D.t('opt.part.' + params.part), column: params.column });
        case 'date_diff': return D.t('recipe.date_diff', { name: params.name, unit: D.t('opt.unit.' + params.unit), start: params.start, end: params.end || D.t('recipe.today') });
        case 'bin_numeric': return D.t('recipe.bin_numeric', { name: params.name, column: params.column });
        case 'share_of_total': return D.t('recipe.share_of_total', { name: params.name, column: params.column, group: groupText(params) });
        case 'rank_values': return D.t('recipe.rank_values', { name: params.name, column: params.column, group: groupText(params) });
        case 'running_total': return D.t('recipe.running_total', { name: params.name, column: params.column, group: groupText(params) });
        case 'change_previous': return D.t('recipe.change_previous', { name: params.name, column: params.column, group: groupText(params) });
        case 'standardize': return D.t('recipe.standardize', { name: params.name, column: params.column });
        case 'set_value_labels': return D.t(String(params.labels || '').trim() ? 'recipe.set_value_labels' : 'recipe.set_value_labels.none', { column: params.column });
        case 'apply_value_labels': return D.t(params.direction === 'codes' ? 'recipe.apply_value_labels.codes' : 'recipe.apply_value_labels', { column: params.column, n });
        case 'regex_filter': return D.t(params.keep === 'other' ? 'recipe.regex_filter.other' : 'recipe.regex_filter', { pattern: params.pattern, column: params.column, n });
        case 'regex_extract': return D.t('recipe.regex_extract', { pattern: params.pattern, column: params.column, names: params.names || '' });
        case 'regex_flag': return D.t('recipe.regex_flag', { pattern: params.pattern, column: params.column, name: params.name });
        case 'regex_count': return D.t('recipe.regex_count', { pattern: params.pattern, column: params.column, name: params.name });
        case 'regex_split': return D.t('recipe.regex_split', { pattern: params.pattern, column: params.column, name: params.name });
        case 'ts_period': return D.t('recipe.ts_period', { name: params.name, column: params.column });
        case 'ts_aggregate': return D.t('recipe.ts_aggregate', { to: optText('ts_aggregate.to', params.to), how: optText('ts_aggregate.how', params.how), cols, group: groupsText(params), n });
        case 'ts_change': return D.t('recipe.ts_change', { name: params.name, column: params.column, compare: optText('ts_change.compare', params.compare), group: groupsText(params) });
        case 'ts_index': return D.t('recipe.ts_index', { name: params.name, column: params.column, base: params.base, group: groupsText(params) });
        case 'ts_moving': return D.t('recipe.ts_moving', { name: params.name, column: params.column, window: params.window, group: groupsText(params) });
        case 'ts_seasonal': return D.t('recipe.ts_seasonal', { name: params.name, column: params.column, group: groupsText(params) });
        case 'predict_model': return D.t('recipe.predict_model', { name: params.name, model: params.model ? params.model.name : '' });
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
     * @param {{noUndo?: boolean, noLog?: boolean, logAction?: string, description?: string, ask?: boolean}} [options] `ask: false`
     *   (a flow at start): the operation gets it as `ctx.ask`, and its engines and fetches then ask for nothing
     */
    async function apply(id, opId, params, options = {}) {
      if (options.logAction !== 'undo') tier.guard('op:' + opId);
      const op = ops.get(opId);
      const handle = await datasets.ensureOpen(id);
      const ctx = ops.makeContext(handle.engine, handle.columns);
      ctx.datasetId = id;
      ctx.ask = options.ask;
      const guard = D.has('data/protected-columns') ? D.require('data/protected-columns') : null;
      const guarded = guard ? guard.list(handle.meta, handle.columns) : [];
      const columnsBefore = handle.columns.map((c) => ({ name: c.name, type: c.type }));
      // Sort indexes would block column rebuilds (ALTER TABLE DROP COLUMN); they are recreated on the next sort.
      await datasets.dropIndexes(handle);
      let undoEntry = null;
      if (!options.noUndo) {
        const label = describe(opId, params);
        undoEntry = op.inverse ? { inverse: await op.inverse(ctx, params), forward: { op: opId, params }, label } : { bytes: await handle.engine.export(), label };
        pushUndo(id, undoEntry);
        if (!options.redo) redoStacks.delete(id);
      }
      // After the snapshot (export reopens the connection): operations that need other datasets attach them here.
      if (op.prepare) await op.prepare(ctx, params);
      let result;
      try {
        await handle.engine.run('savepoint dm_op');
        result = await op.apply(ctx, params);
        await handle.engine.run('release dm_op');
      } catch (err) {
        try { await handle.engine.run('rollback to dm_op'); await handle.engine.run('release dm_op'); } catch (_e) { /* ignore */ }
        const stack = undoStacks.get(id); if (stack && undoEntry && stack[stack.length - 1] === undoEntry) stack.pop();
        throw err;
      }
      if (ctx.columnsChanged) await datasets.writeColumns(handle, ctx.columns);
      const description = options.description || describe(opId, params, result);
      // A recipe replayed on the same dataset (an API update) is already in its log.
      if (!options.noLog) await datasets.appendLog(handle, options.logAction || 'op', { op: opId, params: redactSecrets(op, params), result: result || {}, description });
      await datasets.refreshCounts(handle);
      datasets.scheduleSave(id);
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
      return op.preview(ctx, params);
    }

    function canUndo(id) { const s = undoStacks.get(id); return !!(s && s.length); }
    function undoLabel(id) { const s = undoStacks.get(id); return s && s.length ? s[s.length - 1].label : ''; }
    function canRedo(id) { const s = redoStacks.get(id); return !!(s && s.length); }
    function redoLabel(id) { const s = redoStacks.get(id); return s && s.length ? s[s.length - 1].label : ''; }

    /** Restore the state before the last operation. */
    async function undo(id) {
      const stack = undoStacks.get(id);
      if (!stack || !stack.length) throw new Error(D.t('recipe.err.nothing.undo'));
      const entry = stack.pop();
      const redo = redoStacks.get(id) || [];
      if (entry.inverse) {
        await apply(id, entry.inverse.op, entry.inverse.params, { noUndo: true, logAction: 'undo', description: D.t('recipe.undo.prefix', { label: entry.label }) });
        if (entry.forward) redo.push({ forward: entry.forward, label: entry.label });
      } else {
        const now = await (await datasets.ensureOpen(id)).engine.export();
        await datasets.replaceBytes(id, entry.bytes, { action: 'undo', description: D.t('recipe.undo.prefix', { label: entry.label }) });
        redo.push({ bytes: now, label: entry.label });
      }
      redoStacks.set(id, redo.slice(-UNDO_LIMIT));
      return entry.label;
    }

    /** Do again the last step undone (B-129): it can be undone once more. @param {string} id @returns {Promise<string>} its label */
    async function redo(id) {
      const stack = redoStacks.get(id);
      if (!stack || !stack.length) throw new Error(D.t('recipe.err.nothing.redo'));
      const entry = stack.pop();
      if (entry.forward) await apply(id, entry.forward.op, entry.forward.params, { redo: true, logAction: 'redo', description: D.t('recipe.redo.prefix', { label: entry.label }) });
      else {
        pushUndo(id, { bytes: await (await datasets.ensureOpen(id)).engine.export(), label: entry.label });
        await datasets.replaceBytes(id, entry.bytes, { action: 'redo', description: D.t('recipe.redo.prefix', { label: entry.label }) });
      }
      return entry.label;
    }

    /** Recipe steps (operations) recorded in the dataset's log. */
    async function steps(id) {
      const log = await datasets.log(id);
      return log.filter((e) => e.action === 'op' && e.details && e.details.op).map((e) => ({ ts: e.ts, op: e.details.op, params: e.details.params, description: e.details.description || describe(e.details.op, e.details.params, e.details.result) }));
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

    /** @param {string} targetId @param {any[]} recipeSteps @param {{ask?: boolean}} [options] `ask` as for apply() */
    async function replay(targetId, recipeSteps, options = {}) {
      const done = [];
      for (const step of recipeSteps) {
        try {
          const op = ops.get(step.op);
          const missing = ((op && op.params) || []).filter((p) => p.secret && step.params && step.params[p.name] === '***');
          if (missing.length) throw new Error(D.t('recipe.err.secret', { op: step.op, params: missing.map((p) => p.name).join(', ') }));
          await apply(targetId, step.op, step.params, { ask: options.ask }); done.push({ step, ok: true });
        }
        catch (err) { done.push({ step, ok: false, error: (err && err.message) || String(err) }); break; }
      }
      return done;
    }

    async function toSQL(id) {
      const handle = await datasets.ensureOpen(id);
      const ctx = ops.makeContext(handle.engine, handle.columns);
      const lines = [D.t('recipe.sql.header'), ''];
      for (const s of await steps(id)) { lines.push('-- ' + s.description); for (const l of ops.get(s.op).toSQL(s.params, ctx)) lines.push(l); lines.push(''); }
      return lines.join('\n');
    }

    async function toR(id) {
      const meta = await datasets.get(id);
      const handle = await datasets.ensureOpen(id);
      const ctx = ops.makeContext(handle.engine, handle.columns);
      const lines = [D.t('recipe.r.header'), `df <- dm_read(${JSON.stringify(meta ? (meta.shortName || meta.name) : id)})`, ''];
      for (const s of await steps(id)) { lines.push('# ' + s.description); lines.push(ops.get(s.op).toR(s.params, ctx)); lines.push(''); }
      lines.push(`dm_write(df, ${JSON.stringify((meta ? meta.name : D.t('datasets.default.name')) + D.t('recipe.r.suffix'))})`);
      return lines.join('\n');
    }

    function exportJson(recipeSteps, name) {
      return JSON.stringify({ app: 'Dataspatium', kind: 'recipe', version: D.version, name: name || D.t('recipe.default.name'), created: new Date().toISOString(), steps: recipeSteps.map((s) => ({ op: s.op, params: s.params, description: s.description })) }, null, 2);
    }

    return { apply, preview, undo, redo, canUndo, canRedo, undoLabel, redoLabel, steps, replay, toSQL, toR, exportJson, describe };
  });
})();
