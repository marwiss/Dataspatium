// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A BCF file whose topics are here already (P-2548): a remark that was changed on the phone and sent again is the same topic, known by its
 * guid. What the file changed since it was last read is taken into the dataset that has it, what was changed here since then stays, and
 * where both changed the same thing the value here stays and the file's becomes a comment. Nothing is taken away because the file lacks it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/bcf-merge', ['data/bcf-xml', 'data/datasets', 'api/families/opencde', 'data/dataset-files', 'ui/i18n'], (bcfXml, datasets, opencde, datasetFiles, i18n) => {
    const t = i18n.t;
    /** What a person reads of a topic; a change of the other columns (dates, authors) is taken in without being told. */
    const SAID = ['title', 'description', 'topic_type', 'topic_status', 'priority', 'labels', 'assigned_to', 'stage', 'due_date'];
    const q = datasets.quoteIdent;
    const word = (v) => (v === null || v === undefined ? '' : String(v));
    const low = (v) => word(v).toLowerCase();
    const labelOf = (field) => t(field === 'title' || field === 'description' ? 'bcf.merge.field.' + field : 'issues.field.' + field);
    /** Items as rows by the column's name, in the shape the importer gives. @param {'topics'|'comments'} kind @param {any[]} list */
    const rowsOf = (kind, list) => { const tb = opencde.tables[kind](list); return tb.rows.map((r) => Object.fromEntries(tb.columns.map((c, i) => [c, word(r[i])]))); };
    const byGuid = (rows) => new Map(rows.map((r) => [low(r.guid), r]));
    const has = (d, ...names) => names.every((n) => (d.columns || []).some((c) => c.name === n));
    const isTopics = (d) => !!(d.source && d.source.format === 'bcf') && has(d, 'guid', 'title') && !has(d, 'topic_guid');

    /** The rows of a dataset as objects of text. @param {string} id */
    async function rowsIn(id) {
      const handle = await datasets.ensureOpen(id); const names = handle.columns.map((c) => c.name);
      const r = await handle.engine.exec(`select ${names.map(q).join(', ')} from data`);
      return (r[0] ? r[0].values : []).map((v) => Object.fromEntries(names.map((n, i) => [n, word(v[i])])));
    }
    /** The file a BCF dataset was last read from, or null when it is gone or cannot be read. @param {string} id */
    async function lastRead(id) {
      const [file] = await datasetFiles.list(id, 'original');
      const got = file ? await datasetFiles.read(id, file.name) : null;
      if (!got) return null;
      try { return Object.assign(await bcfXml.read(got.bytes), { fileName: file.name }); } catch (err) { D.log('bcf', 'the file last read', err); return null; }
    }

    /** The datasets that have topics of the file, the one with most first. @param {any} read of data/bcf-xml `read` @returns {Promise<Array<{meta: any, shared: number}>>} */
    async function find(read) {
      const guids = new Set(read.topics.map((x) => low(x.guid))); const out = [];
      for (const meta of (await datasets.list()).filter(isTopics)) {
        const r = await (await datasets.ensureOpen(meta.id)).engine.exec('select guid from data');
        const shared = new Set((r[0] ? r[0].values : []).map((v) => low(v[0])).filter((g) => guids.has(g))).size;
        if (shared) out.push({ meta, shared });
      }
      return out.sort((a, b) => b.shared - a.shared || word(b.meta.updatedAt).localeCompare(word(a.meta.updatedAt)));
    }
    /** The comments or the components read in with a dataset's topics. @param {any} meta the topics @param {any[]} list all datasets @param {...string} columns */
    function beside(meta, list, ...columns) {
      const s = meta.source; const set = s.bcf && s.bcf.set;
      return list.find((d) => d.id !== meta.id && d.source && d.source.format === 'bcf' && has(d, 'topic_guid', ...columns)
        && (set ? d.source.bcf && d.source.bcf.set === set : d.source.fileName === s.fileName && d.source.size === s.size)) || null;
    }

    const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    /** The pictures of a topic by their viewpoint, each with what it points at. */
    function viewsOf(read, guid) {
      const out = new Map();
      for (const v of read.viewpoints.filter((x) => x.topic_guid === guid)) out.set(low(v.guid), { viewpoint: v, snapshot: read.snapshots.find((x) => x.topic_guid === guid && x.viewpoint_guid === v.guid) || null });
      return out;
    }
    const sameView = (a, b) => JSON.stringify(a.viewpoint.components) === JSON.stringify(b.viewpoint.components) && !!a.snapshot === !!b.snapshot && (!a.snapshot || sameBytes(a.snapshot.bytes, b.snapshot.bytes));

    /**
     * What taking a file into a dataset means, without doing it: per topic new, changed or unchanged, with the fields that change, those that
     * were changed here too and the pictures and comments that come.
     * @param {any} meta the dataset of topics @param {any} read of data/bcf-xml `read`
     */
    async function plan(meta, read) {
      const all = await datasets.list(); const notes = beside(meta, all, 'comment'); const parts = beside(meta, all, 'ifc_guid');
      const base = await lastRead(meta.id);
      const here = byGuid(await rowsIn(meta.id)); const was = byGuid(base ? rowsOf('topics', base.topics) : []); const said = byGuid(notes ? await rowsIn(notes.id) : []);
      const before = byGuid(base ? rowsOf('comments', base.comments) : []);
      const columns = new Set((await datasets.ensureOpen(meta.id)).columns.map((c) => c.name)); const topics = []; const comments = []; const reworded = [];
      /** A comment made of what the file says where the value here stays; the same each time, so that it is made once. */
      const saidInstead = async (topic, key, text, view) => { const guid = await bcfXml.guidOf('bcf-merge', topic.guid, key, text); if (!said.has(guid)) comments.push({ guid, topic_guid: topic.guid, topic: topic.title, comment: view, date: new Date().toISOString() }); };
      for (const [i, theirs] of rowsOf('topics', read.topics).entries()) {
        const guid = low(theirs.guid); const mine = here.get(guid); const old = was.get(guid); const topic = read.topics[i];
        const now = viewsOf(read, topic.guid); const then = base ? viewsOf(base, topic.guid) : new Map();
        const pictures = Array.from(now).filter(([g, v]) => !then.has(g) || !sameView(v, then.get(g))).length;
        const gone = Array.from(then.keys()).filter((g) => !now.has(g)).length;
        const one = { guid, title: (mine && mine.title) || theirs.title, state: 'same', take: /** @type {Record<string, string>} */ ({}), fields: /** @type {string[]} */ ([]), clashes: /** @type {string[]} */ ([]), pictures, gone, comments: 0, topic };
        topics.push(one);
        if (!mine) {
          // Taken away here and sent as it was: it stays away.
          const asBefore = old && !pictures && SAID.every((f) => old[f] === theirs[f]);
          if (!asBefore) one.state = 'new';
          continue;
        }
        for (const f of Object.keys(theirs)) {
          if (f === 'guid' || !columns.has(f) || theirs[f] === mine[f] || (old ? theirs[f] === old[f] : !theirs[f])) continue;
          if (old && mine[f] === old[f]) { one.take[f] = theirs[f]; if (SAID.includes(f)) one.fields.push(f); } else if (SAID.includes(f)) {
            one.clashes.push(f); await saidInstead(topic, f, theirs[f], t('bcf.merge.other', { field: labelOf(f), value: theirs[f] || t('issues.field.none') }));
          }
        }
        if (one.fields.length || one.clashes.length || pictures) one.state = 'changed';
      }
      const states = new Map(topics.map((x) => [x.guid, x])); const titles = new Map(read.topics.map((x) => [x.guid, x.title]));
      for (const c of read.comments) {
        const mine = said.get(low(c.guid)); const old = before.get(low(c.guid)); const topic = { guid: c.topic_guid, title: titles.get(c.topic_guid) || '' }; const count = comments.length + reworded.length;
        if (!mine) { if (!old || old.comment !== word(c.comment)) comments.push(Object.assign({ topic: topic.title }, c)); } else if (word(c.comment) !== mine.comment && !(old && old.comment === word(c.comment))) {
          if (old && old.comment === mine.comment) reworded.push(c); else await saidInstead(topic, c.guid, word(c.comment), word(c.comment));
        }
        const one = states.get(low(c.topic_guid)); const more = comments.length + reworded.length - count;
        if (one && more) { one.comments += more; if (one.state === 'same') one.state = 'changed'; }
      }
      const of = (state) => topics.filter((x) => x.state === state);
      return { meta, notes, parts, base, read, topics, comments, reworded, fresh: of('new'), changed: of('changed'), same: of('same'), clashes: topics.filter((x) => x.clashes.length), gone: topics.reduce((n, x) => n + x.gone, 0) };
    }

    /** The file last read with the new one in it, so that the next one is compared with what has been read and every picture is kept. */
    async function mergedFile(base, read) {
      if (!base) return null;
      const items = [];
      const guids = Array.from(new Set(base.topics.concat(read.topics).map((x) => x.guid)));
      for (const guid of guids) {
        const of = (r) => r.topics.find((x) => x.guid === guid); const [old, now] = [of(base), of(read)]; const topic = Object.assign({}, now || old);
        const union = (/** @type {any[]} */ a, /** @type {any[]} */ b, key) => a.concat(b.filter((x) => !a.some((y) => key(y) === key(x))));
        if (old && now) topic.document_references = union(now.document_references, old.document_references, (x) => x.document_guid || x.url || x.guid);
        const inTopic = (list) => list.filter((x) => x.topic_guid === guid);
        const wanted = new Set(topic.document_references.map((x) => x.document_guid).filter(Boolean));
        const documents = union(read.documents, base.documents, (x) => x.guid).filter((x) => wanted.has(x.guid) && x.bytes);
        items.push({ topic, header: topic.header_files, comments: union(inTopic(read.comments), inTopic(base.comments), (x) => x.guid), documents,
          viewpoints: Array.from(new Map([...viewsOf(base, guid), ...viewsOf(read, guid)]).values()) });
      }
      const extensions = Object.fromEntries(Object.keys(Object.assign({}, base.extensions, read.extensions)).map((k) => [k, ((base.extensions || {})[k] || []).concat((read.extensions || {})[k] || [])]));
      const project = base.project || read.project || {};
      return { blob: await bcfXml.write(items, { projectName: project.name, projectId: project.id, extensions }), pictures: items.reduce((n, x) => n + x.viewpoints.filter((v) => v.snapshot).length + x.documents.filter((d) => isPicture(d.filename)).length, 0) };
    }
    const isPicture = (name) => /\.(jpe?g|png|webp|gif|heic)$/i.test(name || '');

    /**
     * The issues of a dataset as BCF items (data/bcf-xml write): what the tables say, with the viewpoints of the file last read. The files
     * attached to an issue are left out, as nobody has looked in them, and `left` counts them; so are the lists of people of the project.
     * @param {string} id @returns {Promise<{items: any[], project: {id?: string, name?: string}, extensions: any, left: number}>}
     */
    async function itemsOf(id) {
      const meta = await datasets.get(id); const all = await datasets.list(); const notes = beside(meta, all, 'comment'); const base = await lastRead(id); let left = 0;
      const said = notes ? await rowsIn(notes.id) : []; const filled = (/** @type {any} */ r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === '' ? null : v]));
      const items = (await rowsIn(id)).map((row) => {
        const guid = low(row.guid); const old = base && base.topics.find((x) => low(x.guid) === guid); const topic = Object.assign({}, old, filled(row), { labels: word(row.labels).split(',').map((x) => x.trim()).filter(Boolean) });
        const refs = (old && old.document_references) || []; topic.document_references = refs.filter((x) => !x.document_guid); left += refs.length - topic.document_references.length;
        return { topic, header: (old && old.header_files) || [], comments: said.filter((c) => low(c.topic_guid) === guid).map(filled), viewpoints: old ? Array.from(viewsOf(base, old.guid).values()) : [] };
      });
      return { items, project: (base && base.project) || {}, extensions: Object.assign({}, base && base.extensions, { users: [] }), left };
    }

    /** Comments or components as a dataset beside the topics. @param {any} meta the topics @param {'comments'|'components'} kind @param {{columns: string[], rows: any[][]}} tb */
    const createBeside = (meta, kind, tb) => datasets.create({ name: `${meta.name}: ${t('opencde.kind.' + kind)}`, columns: tb.columns.map((c) => ({ name: c, type: 'text' })), rows: tb.rows, source: meta.source });

    /**
     * Take the file in as `plan` says. Each dataset that changes is first kept as a version, named by `p.label` when there is one. @param {any} p of plan @returns {Promise<any>} the dataset of topics
     */
    async function apply(p) {
      const { meta, read } = p; const touched = new Set(p.fresh.concat(p.changed).map((x) => x.guid));
      const silent = p.topics.some((x) => Object.keys(x.take).length);
      if (!touched.size && !silent) return datasets.get(meta.id);
      const label = p.label || t('bcf.merge.version', { date: i18n.formatDateTime(new Date().toISOString()) });
      const merged = await mergedFile(p.base, read);
      await datasets.snapshot(meta.id, label);
      const handle = await datasets.ensureOpen(meta.id);
      for (const x of p.topics) {
        const names = Object.keys(x.take);
        if (names.length) await handle.engine.run(`update data set ${names.map((n) => `${q(n)} = ?`).join(', ')} where lower(guid) = ?`, names.map((n) => x.take[n] || null).concat([x.guid]));
      }
      if (merged) await handle.engine.run("update _files set bytes = ?, size = ? where kind = 'original' and name = ?", [new Uint8Array(await merged.blob.arrayBuffer()), merged.blob.size, p.base.fileName]);
      if (merged) {
        handle.meta.source = Object.assign({}, handle.meta.source, { bcf: Object.assign({}, handle.meta.source.bcf, { pictures: merged.pictures }) });
        await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['source', JSON.stringify(handle.meta.source)]);
      }
      await datasets.appendLog(handle, 'bcf', { added: p.fresh.length, changed: p.changed.length, unchanged: p.same.length });
      if (p.fresh.length) await datasets.appendRows(meta.id, opencde.tables.topics(p.fresh.map((x) => x.topic)), { mode: 'append' }); else await datasets.save(meta.id);

      if (p.comments.length || p.reworded.length) {
        const tb = opencde.tables.comments(p.comments);
        if (!p.notes) await createBeside(handle.meta, 'comments', tb); else {
          await datasets.snapshot(p.notes.id, label);
          const own = await datasets.ensureOpen(p.notes.id); const set = ['comment', 'modified_date', 'modified_author'].filter((n) => own.columns.some((c) => c.name === n));
          for (const c of p.reworded) await own.engine.run(`update data set ${set.map((n) => `${q(n)} = ?`).join(', ')} where lower(guid) = ?`, set.map((n) => c[n] || null).concat([low(c.guid)]));
          if (tb.rows.length) await datasets.appendRows(p.notes.id, tb, { mode: 'append' }); else await datasets.save(p.notes.id);
        }
      }
      // What a picture points at follows the picture: a place moved from one wall to another is about the other.
      const moved = p.topics.filter((x) => x.pictures && touched.has(x.guid)).map((x) => x.guid);
      const components = read.components.filter((c) => moved.includes(low(c.topic_guid)));
      if (moved.length && (components.length || p.parts)) {
        const tb = opencde.tables.components(components);
        if (!p.parts) await createBeside(handle.meta, 'components', tb); else {
          await datasets.snapshot(p.parts.id, label);
          const own = await datasets.ensureOpen(p.parts.id);
          for (const v of read.viewpoints.filter((x) => moved.includes(low(x.topic_guid)))) await own.engine.run('delete from data where lower(viewpoint_guid) = ?', [low(v.guid)]);
          if (tb.rows.length) await datasets.appendRows(p.parts.id, tb, { mode: 'append' }); else { await datasets.refreshCounts(own); await datasets.save(p.parts.id); }
        }
      }
      return datasets.get(meta.id);
    }
    return { find, plan, apply, createBeside, labelOf, itemsOf, isTopics, beside, rowsIn, lastRead };
  });
})();
