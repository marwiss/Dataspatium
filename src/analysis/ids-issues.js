// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The failures of an IDS check as issues, one per requirement of a specification (P-988). An issue keeps its guid from one check to the
 * next (the project, the specification and the requirement as the IDS writes it), so the next check updates it instead of making another:
 * `sync` writes the new text on the server's topic, adds a viewpoint with the elements that fail now, and says in a comment how many
 * there were and are. A text somebody has changed on the server is left as it is, and ours comes in the comment. A requirement
 * that is met by now gets a comment; its status is the project's to set. What was sent is remembered per dataset and receiver, as
 * sums only (`KEY`), never as text. ui/share/ids-send has the dialog and the review.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/ids-issues', ['data/datasets', 'data/bcf-xml', 'data/issues', 'data/approvals', 'data/ifc-validation', 'platform/storage/idb', 'analysis/defects', 'analysis/defect-issues', 'analysis/findings', 'analysis/clash', 'ui/i18n'], (datasets, bcfXml, issuesLogic, approvals, validation, idb, defects, defectIssues, findings, clash, i18n) => {
    const { t } = i18n;
    const KEY = 'ids-issues:';
    /** The elements an issue's description names. */
    const LINES = 10;
    const { sum } = approvals;
    const same = (s) => sum(String(s || '').replace(/\r\n?/g, '\n').trim());
    /** The words of a language in a requirement (analysis/model idsNeed) left out, so that two persons with a language each have the same issue. */
    const bare = (req) => ['pattern', 'length'].reduce((x, k) => t('ids.value.' + k, { p: '\n', n: '\n' }).split('\n').filter((w) => w.trim()).reduce((y, w) => y.split(w).join(''), x), req);
    const keyOf = (spec, req) => JSON.stringify([spec, bare(req)]);

    /**
     * An IDS check's failures per requirement, without the findings approved with a reason, and the requirements it found met.
     * @param {any} out the check's table (data/ids-check or dm_ifc_ids) @param {Map<string, any>} [approved] data/approvals'
     * @returns {{failed: Array<{key: string, spec: string, req: string, count: number, rows: Array<{guid: string, typ: string, namn: string, why: string}>}>, met: Array<{key: string, spec: string, req: string}>}}
     *   a requirement no element was tried against is in neither; `req` is '' for a specification that failed as a whole, with `count` 0 when the elements it demands are missing
     */
    function groups(out, approved = new Map()) {
      const at = (name) => out.columns.findIndex((c) => (c.name || c) === name);
      const [iSpec, iReq, iStatus, iGuid, iType, iName, iWhy] = ['specifikation', 'krav', 'status', 'guid', 'typ', 'namn', 'orsak'].map(at);
      const open = findings.settle(defects.ofResults({ ids: { at: '', failures: validation.failuresOf(out) } }, null), approved).defects;
      const left = new Set(open.flatMap((d) => d.open.map((f) => d.code + '\n' + f.guid)));
      const all = new Map();
      for (const r of out.rows) {
        const spec = String(r[iSpec] || ''); const req = String(r[iReq] || ''); const status = r[iStatus];
        if (!req || (status !== 'underkänd' && status !== 'godkänd')) continue;
        const key = keyOf(spec, req); let g = all.get(key);
        if (!g) { g = { key, spec, req, count: 0, rows: [], failed: false }; all.set(key, g); }
        if (status === 'godkänd') continue;
        g.failed = true; const guid = String(r[iGuid] || '');
        // One without a GlobalId (a material, a type of its own kind) cannot be approved, so it always stands.
        if (bcfXml.isIfcGuid(guid) && !left.has(spec + '\n' + guid)) continue;
        g.count++; g.rows.push({ guid, typ: String(r[iType] || ''), namn: String(r[iName] || ''), why: String(r[iWhy] || '') });
      }
      const failed = []; const met = [];
      for (const { failed: any, ...g } of all.values()) if (g.count) failed.push(g); else if (!any) met.push({ key: g.key, spec: g.spec, req: g.req });
      const told = (out.summary && out.summary.specs) || [];
      validation.verdicts(out).forEach((v, i) => {
        // Failed as a whole: none of the elements it demands, or some of those it forbids.
        if (v.verdict === 'fail' && !v.fail) failed.push({ key: keyOf(v.name, ''), spec: v.name, req: '', count: Number(told[i] && told[i].applicable) || 0, rows: [] });
        else if (v.verdict !== 'untested') met.push({ key: keyOf(v.name, ''), spec: v.name, req: '' });
      });
      return { failed, met };
    }

    /** An issue's title: the same from check to check. */
    const titleOf = (g) => ['IDS', g.spec, g.req].filter(Boolean).join(': ').slice(0, 255);
    /**
     * Requirements as issues in analysis/clash's form. @param {any} ds the model dataset's record @param {any[]} list of `groups`
     * @param {{file?: string}} [from] the IDS file's name
     * @returns {Promise<Array<{key: string, count: number, made: string, title: string, description: string, guids: {topic: string, viewpoint: string}, viewpoint: any}>>}
     */
    async function issuesOf(ds, list, from = {}) {
      const { engine } = await datasets.ensureOpen(ds.id);
      const most = defectIssues.MOST; const guidsOf = (g) => Array.from(new Set(g.rows.map((x) => x.guid).filter(bcfXml.isIfcGuid)));
      const wanted = Array.from(new Set(list.flatMap((g) => guidsOf(g).slice(0, most)))); const rows = new Map();
      const r = await engine.exec('select id, guid, typ, namn from data where guid in (select value from json_each(?))', [JSON.stringify(wanted)]);
      for (const x of r[0] ? r[0].values : []) rows.set(String(x[1]), { id: Number(x[0]), guid: String(x[1]), typ: String(x[2] || ''), namn: String(x[3] || '') });
      const boxes = await defectIssues.boxesOf(ds.id, Array.from(rows.values()));
      const application = String((ds.model && ds.model.application) || '');
      const advice = `${t('defects.issue.advice')} ${defects.adviceFor(t('defects.ids.fix'), defects.programOf(application), { app: false })}`;
      const out = [];
      for (const g of list) {
        const guids = guidsOf(g);
        const lines = g.rows.slice(0, LINES).map((x) => { const e = rows.get(x.guid) || x; return '- ' + [e.typ, e.namn, x.guid, x.why].filter(Boolean).join(' · '); });
        if (g.rows.length > lines.length) lines.push(t('kontrollera.classes.more', { n: i18n.formatNumber(g.rows.length - lines.length) }));
        const topic = await topicOf(ds, g.key);
        const seen = guids.slice(0, most).map((x) => rows.get(x)).filter(Boolean).map((e) => boxes.get(e.id)).filter(Boolean);
        const edge = (pick, side) => [0, 1, 2].map((k) => pick(...seen.map((b) => b[side][k])));
        const title = titleOf(g);
        const description = [g.req ? t('idsissues.req', { spec: g.spec, req: g.req }) : g.count ? t('idsissues.banned', { spec: g.spec, n: g.count }) : t('idsissues.none', { spec: g.spec }), from.file ? t('idsissues.file', { name: from.file }) : '', g.req ? t('idsissues.count', { n: g.count }) : '', lines.join('\n'), advice].filter(Boolean).join('\n\n');
        const which = sum(guids.slice().sort().join(' '));
        out.push({
          key: g.key, count: g.count, made: sum([title, description, which].join('\n')), title, description, guids: { topic, viewpoint: await bcfXml.guidOf(topic, 'viewpoint', which) },
          viewpoint: seen.length ? { perspective_camera: bcfXml.cameraOfBox({ min: edge(Math.min, 'min'), max: edge(Math.max, 'max') }),
            components: { selection: guids.slice(0, most).map((x) => ({ ifc_guid: x, originating_system: 'Dataspatium' })), coloring: [], visibility: { default_visibility: true } } } : null,
        });
      }
      return out;
    }
    /**
     * The issues of the IDS specifications among a model's defects (analysis/defects), from the failures the latest check kept.
     * @param {any} ds @param {any[]} list the chosen defects @returns {Promise<any[]>}
     */
    async function issuesOfDefects(ds, list) {
      const specs = new Set(list.filter((d) => d.source === 'ids').map((d) => d.code)); if (!specs.size) return [];
      const kept = (await validation.results(ds.id)).ids || {};
      const out = { columns: ['specifikation', 'krav', 'status', 'guid', 'orsak'], rows: (kept.failures || []).filter((f) => specs.has(f.spec)).map((f) => [f.spec, f.req, 'underkänd', f.guid, f.why]) };
      return issuesOf(ds, groups(out, await approvals.approvals(ds.id)).failed, { file: kept.file });
    }
    /** A requirement's topic: the same for every version of the model in its project. */
    const topicOf = (ds, key) => bcfXml.guidOf(defectIssues.scopeOf(ds), 'ids/' + key);

    const FILE = 'file';
    /** The key of a server's project among the receivers. @param {any} to {connector, cde} */
    const receiverOf = (to) => to.connector.id + '/' + to.cde.projectId;
    /** What was sent of a model, by receiver (FILE or receiverOf) and requirement. @param {string} datasetId @returns {Promise<Record<string, Record<string, any>>>} */
    const sent = async (datasetId) => (await idb.getSetting(KEY + datasetId, null)) || {};
    /** @param {string} datasetId @param {string} to @param {Record<string, any>} was */
    const keep = async (datasetId, to, was) => { await idb.changeSetting(KEY + datasetId, {}, (all) => Object.assign({}, all, { [to]: was })); };
    /** Where an issue stands against what was sent. @param {any} was @param {any} x @returns {'new'|'changed'|'same'} */
    const stateOf = (was, x) => (!was ? 'new' : was.made === x.made && !was.done ? 'same' : 'changed');
    /** The requirements sent before that are met now, and not said to be so yet. @param {Record<string, any>} was @param {any[]} met */
    const metNow = (was, met) => met.filter((g) => was[g.key] && !was[g.key].done);

    /**
     * The issues on a server's project: made, updated, or left when nothing changed.
     * @param {any} opencde api/families/opencde @param {any} connector @param {string} projectId @param {any[]} list reviewed issues (issuesOf)
     * @param {{key: string, topic: string}[]} met requirements met now @param {Record<string, any>} was what was sent; written to
     * @param {any} options sendIssues' of analysis/clash, and `save(was)` after each
     * @returns {Promise<{made: number, updated: number, same: number, met: number, closed: number}>} closed: those still failing though the project has closed them
     */
    async function sync(opencde, connector, projectId, list, met, was, options) {
      const n = { made: 0, updated: 0, same: 0, met: 0, closed: 0 };
      const save = async (key, value) => { if (value) was[key] = value; else delete was[key]; if (options.save) await options.save(was); };
      const say = (guid, comment, viewpoint) => opencde.createComment(connector, projectId, guid, Object.assign({ comment }, viewpoint ? { viewpoint_guid: viewpoint } : {}));
      for (const x of list) {
        const before = was[x.key]; const topic = await opencde.oneTopic(connector, projectId, x.guids.topic);
        const now = { made: x.made, sent: same(x.description), count: x.count };
        if (!topic) {
          const r = await clash.sendIssues(opencde, connector, projectId, [x], async (y) => y, options);
          if (r.sent) n.made++; else n.same++;
          await save(x.key, now); continue;
        }
        if (issuesLogic.rank(topic.topic_status) === 2) n.closed++;
        if (before ? stateOf(before, x) === 'same' : same(topic.description) === now.sent) { n.same++; if (!before) await save(x.key, now); continue; }
        let ours = !!before && before.sent === same(topic.description);
        if (ours) {
          const { guid, server_assigned_id, creation_author, creation_date, modified_author, modified_date, authorization, ...body } = topic;
          try { await opencde.updateTopic(connector, projectId, x.guids.topic, Object.assign(body, { description: x.description })); } catch (err) { if (!err || err.status !== 403) throw err; ours = false; }
        }
        let viewpoint = '';
        if (x.viewpoint) {
          // The same elements as some time before: the viewpoint is there already.
          try { await opencde.createViewpoint(connector, projectId, x.guids.topic, Object.assign({ guid: x.guids.viewpoint }, x.viewpoint)); } catch (err) { if (!err || err.status !== 409) throw err; }
          viewpoint = x.guids.viewpoint;
        }
        const words = before && !before.done ? t('idsissues.comment', { n: x.count, was: before.count }) : t('idsissues.comment.first', { n: x.count });
        await say(x.guids.topic, ours ? words : words + '\n\n' + x.description, viewpoint);
        // What the topic says after this: our text, or somebody else's that is not to be written over next time either.
        await save(x.key, ours ? now : Object.assign(now, { sent: '' })); n.updated++;
      }
      for (const g of met) {
        if (!(await opencde.oneTopic(connector, projectId, g.topic))) { await save(g.key, null); continue; }
        await say(g.topic, t('idsissues.met')); n.met++;
        await save(g.key, Object.assign({}, was[g.key], { done: true }));
      }
      return n;
    }
    /**
     * The issues as a BCF file: those that fail as open, those met since the last file as closed, all with the guids of before.
     * @param {any[]} list @param {any[]} met with `topic` and `title` @param {Record<string, any>} was written to @param {any} options analysis/clash issuesFile's @returns {Promise<Blob>}
     */
    async function file(list, met, was, options) {
      const at = new Date().toISOString(); const since = (key) => (was[key] && was[key].at) || undefined;
      const issues = list.map((x) => (x.key ? Object.assign({}, x, { created: since(x.key) }) : x))
        .concat(met.map((g) => ({ guids: { topic: g.topic, viewpoint: '' }, title: g.title, description: t('idsissues.met'), viewpoint: null, status: 'Closed', created: since(g.key) })));
      const blob = await clash.issuesFile(issues, options);
      for (const x of list) if (x.key) was[x.key] = { made: x.made, sent: same(x.description), count: x.count, at: since(x.key) || at };
      for (const g of met) was[g.key] = Object.assign({}, was[g.key], { done: true });
      return blob;
    }
    return { KEY, FILE, receiverOf, groups, titleOf, issuesOf, issuesOfDefects, topicOf, sent, keep, stateOf, metNow, sync, file };
  });
})();
