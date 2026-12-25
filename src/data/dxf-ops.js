// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A DXF drawing changed and saved (P-453, P-454, decision F631 a): the recipe step `dxf_edit` runs the operations of data/dxf-file on
 * the drawing's own file, reads the new file and makes it the dataset's content, so that the step is logged, undoable and replayable like
 * any other and the file in `_files` is always the drawing as it is now. The table is made anew from the file: the columns a person has
 * added follow their object, an object whose row was removed stays out of the table (and in the file), and comments follow an object
 * whose number changes. The reader's `extra` last rows (leaders, inserts' own texts, layouts in blocks: data/dxf-more) are not the
 * editor's to change; they are matched with those before by what they are. `objects` in the step is the count the file had, so that a step is never replayed on another drawing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/dxf-ops', ['data/operations', 'data/datasets', 'data/dataset-files', 'data/model', 'data/dxf', 'data/comments', 'data/whole-tables'], (ops, datasets, files, model, dxf, comments, wholeTables) => {
    /** The writer of drawings, loaded with the first change (the group 'dxf'). */
    const writer = () => D.ensure(['dxf'], () => D.require('data/dxf-file'));
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';

    /**
     * The objects before that the reader's `extra` last rows now are, by number; 0 for a new one. As many as before are the same ones;
     * when some went with their insert, the rest are found in order by kind, layer, text and place.
     * @param {any[][]} now @param {Map<number, any[]>} before the rows there were, by number @param {string[]} names their columns
     * @param {number} from how many objects came before the first of them @param {number} count how many there were, 0 when not known
     */
    function follow(now, before, names, from, count) {
      if (now.length === count) return now.map((_r, i) => from + i + 1);
      const keys = ['typ', 'lager', 'text', 'x', 'y'];
      const old = Array.from(before.keys()).filter((id) => id > from).sort((a, b) => a - b).map((id) => ({ id, key: JSON.stringify(keys.map((k) => before.get(id)[names.indexOf(k)])) }));
      let at = 0;
      return now.map((r) => {
        const key = JSON.stringify(keys.map((k) => r[model.DXF_COLUMNS.findIndex((c) => c.name === k)]));
        const i = old.findIndex((o, k) => k >= at && o.key === key);
        if (i < 0) return 0;
        at = i + 1; return old[i].id;
      });
    }

    ops.define({
      id: 'dxf_edit', group: 'model', manualPreview: true, internal: true,
      params: [{ name: 'changes', type: 'text', required: true }, { name: 'objects', type: 'number' }],
      async prepare(ctx, p) {
        const meta = ctx.datasetId ? await datasets.get(ctx.datasetId) : null;
        const file = meta && model.isDxf(meta) ? await model.original(ctx.datasetId) : null;
        if (!file) throw new Error(D.t('op.err.dxf_edit.notdrawing'));
        const dxfFile = await writer();
        if (p.objects && Number(p.objects) !== dxfFile.kindsOf(file.bytes).rows.length) throw new Error(D.t('op.err.dxf_edit.other'));
        const out = await dxfFile.edit(file.bytes, typeof p.changes === 'string' ? JSON.parse(p.changes) : p.changes);
        const parsed = await dxf.read(dxfFile.decode(out.bytes));
        // The reader and the editor must see the same objects, or a row would stand for another one's.
        if (parsed.rows.length - parsed.extra !== out.from.length) throw new Error(D.t('op.err.dxf_edit.unread'));
        ctx._dxf = { out, parsed, name: file.name, objects: dxfFile.kindsOf(file.bytes).rows.length, extra: Number((meta.model || {}).extra) || 0 };
      },
      async apply(ctx) {
        const job = ctx._dxf;
        ctx._dxf = null;
        if (!job) throw new Error(D.t('op.err.step.noresult'));
        const e = ctx.engine; const { out, parsed } = job;
        const own = model.DXF_COLUMNS.map((c) => c.name).concat(parsed.summary.layouts ? ['layout'] : []);
        const names = ctx.columns.map((c) => c.name);
        // Every row as it was, by its object's number: the added columns are kept, and which objects had a row.
        const got = names.includes('id') ? await e.exec(`select ${names.map(q).join(', ')} from data`) : [];
        const idAt = names.indexOf('id');
        const before = new Map((got[0] ? got[0].values : []).map((r) => [Number(r[idAt]), r]));
        const from = out.from.concat(follow(parsed.rows.slice(out.from.length), before, names, job.objects, job.extra));
        const rows = [];
        parsed.rows.forEach((row, i) => {
          const was = from[i] ? before.get(from[i]) : null;
          if (from[i] && before.size && !was) return;
          rows.push(names.map((n, k) => { const at = own.indexOf(n); return at >= 0 ? row[at] : was ? was[k] : null; }));
        });
        const next = await wholeTables.staged(e, { data: names });
        for (let i = 0; i < rows.length; i += 5000) await next.insert('data', rows.slice(i, i + 5000));
        const svg = new TextEncoder().encode(parsed.svg);
        await files.ensureTable(e);
        const handle = await datasets.ensureOpen(ctx.datasetId);
        const facts = Object.assign({}, handle.meta.model, parsed.summary, { file: job.name });
        for (const k of ['layouts', 'extra', 'cut', 'crs', 'textHeight']) if (!(k in parsed.summary)) delete facts[k];
        const file = (/** @type {any[]} */ params) => ({ sql: `insert into ${files.TABLE} (name, kind, type, size, bytes) values (?, ?, ?, ?, ?)`, params });
        await next.swap([`delete from ${files.TABLE} where kind = 'original' or (kind = 'preview' and name = 'ritning.svg')`,
          file([job.name, 'original', 'image/vnd.dxf', out.bytes.byteLength, out.bytes]), file(['ritning.svg', 'preview', 'image/svg+xml', svg.byteLength, svg]),
          { sql: 'insert or replace into _meta (key, value) values (?, ?)', params: ['model', JSON.stringify(facts)] }]);
        handle.meta.model = facts;
        files.clearUrls(ctx.datasetId);
        const moved = from.map((id, i) => [id, i + 1]).filter((x) => x[0] && x[0] !== x[1]);
        if (moved.length) await comments.moveElements(e, moved);
        return { rows: rows.length, objects: out.from.length, added: out.added, kept: out.kept };
      },
      toSQL: () => ['-- ' + D.t('op.dxf_edit.note')],
      toR: () => '# ' + D.t('op.dxf_edit.note'),
    });

    /**
     * Changes a drawing as one step. @param {string} id the dataset @param {any[]} changes data/dxf-file's operations
     * @param {string} [description] what the history says
     */
    async function change(id, changes, description) {
      const file = await model.original(id);
      if (!file) throw new Error(D.t('model.err.nofile'));
      const objects = (await writer()).kindsOf(file.bytes).rows.length;
      return D.require('data/recipes').apply(id, 'dxf_edit', { changes: JSON.stringify(changes), objects }, description ? { description } : {});
    }
    return { change };
  });
})();
