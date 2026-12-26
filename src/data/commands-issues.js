// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands for issues kept in the app (P-2841): list_issues, create_issue and change_issue. An issue is a BCF topic, and the app keeps
 * them as a dataset with its comments and what the pictures point at beside it, as a BCF file read in gives (io/importers/bcf). A new one is
 * written as BCF and taken in the same way (data/bcf-merge), so that its elements and its camera are kept; what is changed here afterwards is
 * changed in the tables only, as a person changes it there, and stays when the file comes again. Nothing is sent: issues on a server are
 * the cde_ commands' (data/commands). A status that says approved is the person's own to give.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-issues', ['data/datasets', 'data/bcf-xml', 'data/approval-words'], (datasets, bcfXml, approvalWords) => {
    const t = (k, p) => D.t(k, p); const say = (k, p) => t('commands.issue.' + k, p);
    /** What an issue has by the command's words, and the column of BCF each is kept in. */
    const FIELDS = { title: 'title', description: 'description', type: 'topic_type', status: 'topic_status', priority: 'priority', assigned_to: 'assigned_to', due_date: 'due_date', labels: 'labels' };
    const MAX = 200;
    const low = (v) => String(v || '').trim().toLowerCase(); const q = datasets.quoteIdent;

    /** @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>, modelDataset: (ref: string) => Promise<any>}} own */
    function add({ define, dataset, modelDataset }) {
      const merging = () => D.ensure(['cde'], () => D.require('data/bcf-merge'));
      async function issuesDataset(ref, closed) {
        const merge = await merging(); const d = await dataset(ref);
        if (!merge.isTopics(d)) throw new Error(say('err.dataset', { name: d.name, list: (await datasets.list()).filter((x) => merge.isTopics(x) && !(closed && closed(x.id))).map((x) => x.name).join(', ') || '–' }));
        return d;
      }
      /** The issues of a dataset with their comments and the elements they point at. */
      async function read(d, closed) {
        const merge = await merging(); const all = (await datasets.list()).filter((x) => !(closed && closed(x.id))); const notes = merge.beside(d, all, 'comment'); const parts = merge.beside(d, all, 'ifc_guid');
        const by = (rows) => { const m = new Map(); for (const r of rows) { const k = low(r.topic_guid); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
        const said = by(notes ? await merge.rowsIn(notes.id) : []); const about = by(parts ? await merge.rowsIn(parts.id) : []);
        return (await merge.rowsIn(d.id)).map((r) => Object.assign({ dataset: d.name, guid: r.guid }, Object.fromEntries(Object.entries(FIELDS).map(([k, c]) => [k, r[c] || null])), {
          comments: (said.get(low(r.guid)) || []).sort((a, b) => String(a.date).localeCompare(String(b.date))).map((c) => ({ author: c.author || null, date: c.date || null, comment: c.comment || '' })),
          elements: Array.from(new Set((about.get(low(r.guid)) || []).map((c) => c.ifc_guid).filter(Boolean))) }));
      }
      function named(list, ref, d) {
        const hits = list.filter((x) => low(x.guid) === low(ref)); const same = hits.length ? hits : list.filter((x) => low(x.title) === low(ref));
        if (same.length !== 1) throw new Error(t(same.length ? 'commands.err.ambiguous' : 'commands.err.missing', { what: t('commands.what.topic'), ref: `${ref} (${d.name})` })); return same[0];
      }
      /** What is asked for as BCF has it: a date that is none is an error, and an approval is the person's own. */
      function fieldsOf(a) {
        const out = /** @type {Record<string, any>} */ ({});
        for (const [k, c] of Object.entries(FIELDS)) {
          if (a[k] === null || a[k] === undefined) continue; const v = String(a[k]).trim(); out[c] = v;
          if (k === 'due_date' && v && !(out[c] = bcfXml.dateTime(v))) throw new Error(say('err.date', { value: v }));
          if (k === 'status' && approvalWords.approves(v)) throw Object.assign(new Error(say('err.approve', { value: v })), { refused: true });
        }
        if (out.title === '') throw new Error(say('err.title')); return out;
      }
      /** The viewpoint of elements of a model: what it points at, seen from the south-east above. @returns {Promise<any[]>} */
      async function viewOf(a) {
        const guids = Array.from(new Set((a.elements || []).map(String))); if (!guids.length) return [];
        if (!a.model) throw new Error(say('err.model')); const m = await modelDataset(a.model); const { engine } = await datasets.ensureOpen(m.id);
        const r = await engine.exec(`select id, guid, typ from data where guid in (${guids.map(() => '?').join(', ')})`, guids); const found = (r[0] ? r[0].values : []).map((x) => ({ id: Number(x[0]), guid: String(x[1]), typ: String(x[2] || '') }));
        const lost = guids.filter((g) => !found.some((e) => e.guid === g)); if (lost.length) throw new Error(say('err.elements', { name: m.name, list: lost.slice(0, 10).join(', ') }));
        const boxes = Array.from((await D.ensure(['draw'], () => D.require('analysis/defect-issues').boxesOf(m.id, found))).values());
        const edge = (f, k) => [0, 1, 2].map((i) => boxes.reduce((v, b) => f(v, b[k][i]), boxes[0][k][i])); const box = boxes.length ? { min: edge(Math.min, 'min'), max: edge(Math.max, 'max') } : { min: [-1, -1, -1], max: [1, 1, 1] };
        return [{ viewpoint: { guid: bcfXml.newGuid(), perspective_camera: bcfXml.cameraOfBox(box), components: { selection: found.map((e) => ({ ifc_guid: e.guid, originating_system: 'Dataspatium' })), coloring: [], visibility: { default_visibility: true } } } }];
      }
      const commentOf = (a, author) => (String(a.comment || '').trim() ? [{ guid: bcfXml.newGuid(), comment: String(a.comment).trim(), date: new Date().toISOString(), author }] : []);
      const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

      define({
        name: 'list_issues',
        async run(a, ctx = {}) {
          const merge = await merging(); const sets = a.dataset ? [await issuesDataset(a.dataset, ctx.closed)] : (await datasets.list()).filter(merge.isTopics);
          const every = []; for (const d of sets) if (!ctx.closed || !ctx.closed(d.id)) every.push(...await read(d, ctx.closed)); const parts = a.elements && new Set(a.elements.map(String));
          const hits = every.filter((x) => (!a.status || low(x.status) === low(a.status)) && (!a.issue || low(x.guid) === low(a.issue) || low(x.title) === low(a.issue)) && (!parts || x.elements.some((g) => parts.has(g))));
          return { datasets: sets.map((d) => ({ id: d.id, name: d.name, issues: Number(d.rowCount) || 0 })), issues: hits.slice(0, MAX), total: hits.length, truncated: hits.length > MAX };
        },
      });
      define({
        name: 'create_issue',
        async run(a, ctx = {}) {
          const fields = fieldsOf(a); if (!fields.title) throw new Error(say('err.title')); const into = a.dataset ? await issuesDataset(a.dataset, ctx.closed) : null; const merge = await merging();
          const author = bcfXml.authorOf(null, a.author); const now = new Date().toISOString(); const m = a.model ? await modelDataset(a.model) : null;
          const topic = Object.assign({ guid: bcfXml.newGuid(), creation_date: now, creation_author: author }, fields, { labels: String(fields.labels || '').split(',').map((x) => x.trim()).filter(Boolean) });
          const name = String(a.name || '').trim() || [t('issues.title'), m && m.name].filter(Boolean).join(' ');
          const blob = await bcfXml.write([{ topic, comments: commentOf(a, author), viewpoints: await viewOf(a), header: m ? bcfXml.headerOf(m) : [] }], { projectName: into ? into.name : name, author });
          const d = into ? await merge.apply(await merge.plan(into, await bcfXml.read(await bytesOf(blob))))
            : await D.require('io/import').run(new File([blob], 'arenden.bcf', { type: 'application/zip' }), { format: 'bcf', arrival: async () => null }, null, name);
          return { dataset: { id: d.id, name: d.name, issues: Number(d.rowCount) || 0 }, issue: named(await read(d, ctx.closed), topic.guid, d) };
        },
      });
      define({
        name: 'change_issue',
        async run(a, ctx = {}) {
          const d = await issuesDataset(a.dataset, ctx.closed); const was = named(await read(d, ctx.closed), a.issue, d); const guid = low(was.guid); const merge = await merging(); const fields = fieldsOf(a);
          const row = (await merge.rowsIn(d.id)).find((r) => low(r.guid) === guid); const changed = Object.keys(fields).filter((c) => String(row[c] || '') !== String(fields[c] || ''));
          const author = bcfXml.authorOf(null, a.author); const comments = commentOf(a, author); const viewpoints = await viewOf(a);
          if (!changed.length && !comments.length && !viewpoints.length) throw new Error(say('err.nothing'));
          const label = say('before', { title: String(row.title || '').slice(0, 80) });
          if (comments.length || viewpoints.length) {
            const base = await merge.lastRead(d.id); const topic = (base && base.topics.find((x) => low(x.guid) === guid)) || Object.assign({}, row, { labels: String(row.labels || '').split(',').map((x) => x.trim()).filter(Boolean) });
            const p = await merge.plan(d, await bcfXml.read(await bytesOf(await bcfXml.write([{ topic, comments, viewpoints }], { author }))));
            // Only the comment and what it points at are new: the topic is as the file had it, and what was changed here is no clash.
            const [one] = p.topics; Object.assign(one, { state: 'changed', take: {}, fields: [], clashes: [] }); p.comments = p.comments.filter((c) => comments.some((x) => low(x.guid) === low(c.guid)));
            Object.assign(p, { fresh: [], changed: [one], same: [], clashes: [], reworded: [], label }); await merge.apply(p);
          } else await datasets.snapshot(d.id, label);
          if (changed.length) {
            const handle = await datasets.ensureOpen(d.id); const set = Object.assign(Object.fromEntries(changed.map((c) => [c, fields[c] || null])), { modified_date: new Date().toISOString(), modified_author: author });
            const names = Object.keys(set).filter((c) => handle.columns.some((x) => x.name === c));
            await handle.engine.run(`update data set ${names.map((c) => `${q(c)} = ?`).join(', ')} where lower(guid) = ?`, names.map((c) => set[c]).concat([guid]));
            await datasets.appendLog(handle, 'bcf', { added: 0, changed: 1, unchanged: Math.max(0, (Number(d.rowCount) || 1) - 1) }); await datasets.save(d.id);
          }
          const words = Object.fromEntries(Object.entries(FIELDS).map(([k, c]) => [c, k]));
          return { dataset: d.name, changed: changed.map((c) => ({ field: words[c], was: row[c] || null, now: fields[c] || null })), issue: named(await read(await datasets.get(d.id), ctx.closed), guid, d) };
        },
      });
    }
    return { add, FIELDS };
  });
})();
