// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The defects of a model in one list (P-406): model health, the checks after the program that wrote it, the design checks, the room checks and the installations' network, made anew, and the latest results kept of the
 * checks made elsewhere (data/ifc-validation): the schema, the server's validation, IDS, the clashes, what seems to have
 * the wrong class and text that looks like instructions to an AI. Each defect has its severity, its count, the elements when the check kept them, and in words why it matters
 * how it is put right in the program that wrote the model, and what mends it here (analysis/defect-mends, ui/kinds/defects-card,
 * analysis/defect-issues). Behind each stand its single findings (analysis/findings); those approved with a reason (data/approvals)
 * leave the open ones and are listed apart, until what was measured changes (P-908).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/defects', ['data/datasets', 'data/model', 'data/ifc-validation', 'analysis/model-health', 'analysis/design-checks', 'analysis/import-checks', 'analysis/class-suspects', 'analysis/room-checks', 'analysis/network-checks', 'analysis/health-mends', 'analysis/defect-mends', 'analysis/findings', 'data/approvals', 'data/clash-store', 'platform/digest', 'ui/i18n'], (datasets, model, validation, health, design, imported, suspects, rooms, network, healthMends, mends, findings, approvals, clashes, digest, i18n) => {
    const { t } = i18n;
    /** The programs whose advice the texts give, as the file's header names them. */
    const PROGRAMS = ['Revit', 'Archicad', 'Tekla'];
    /** The tool in Kontrollera that makes a check again (ui/analysis/model-panel). */
    const TOOL = { schema: 'validate', ids: 'ids', clash: 'clash' };
    const guidList = (guids) => `guid in (${Array.from(new Set(guids)).map((g) => `'${g}'`).join(', ')})`;

    /** Which of the programs wrote a model, '' for another. @param {string} application @returns {string} */
    const programOf = (application) => PROGRAMS.find((p) => new RegExp(p, 'i').test(String(application || ''))) || '';
    /**
     * The advice of a text that is for one program: the sentences that name no program or this one; the whole text when the model is
     * by another program. A sentence belongs to the program named last before it. @param {string} text @param {string} program
     * @param {{app?: boolean}} [options] app: false leaves out what is done in this app, for the one who gets the text elsewhere @returns {string}
     */
    function adviceFor(text, program, options = {}) {
      let mine = true;
      const kept = String(text).split(/(?<=\.)\s+(?=\p{Lu})/u).filter((s) => {
        const named = PROGRAMS.filter((p) => s.includes(p));
        if (named.length) mine = !program || named.includes(program); else if (/^(I appen|In the app)/.test(s)) return options.app !== false;
        return mine;
      });
      return kept.length ? kept.join(' ') : text;
    }

    /** The elements a run of checks found, by id: GlobalId, class, name and storey. */
    async function rowsOf(datasetId, result) {
      const ids = Array.from(new Set(result.checks.filter((c) => c.count).flatMap((c) => (c.found ? c.found.map((x) => x.id) : c.ids || []))));
      if (!ids.length) return new Map();
      const r = await (await datasets.ensureOpen(datasetId)).engine.exec('select id, guid, typ, namn, vaning from data where id in (select value from json_each(?))', [JSON.stringify(ids)]);
      return new Map((r[0] ? r[0].values : []).map((x) => [Number(x[0]), { guid: String(x[1] || ''), typ: String(x[2] || ''), namn: String(x[3] || ''), vaning: String(x[4] || '') }]));
    }
    /** What is left of a check when some of its elements are approved. @param {any} c @param {Set<number>} gone */
    const leftOf = (c, gone) => Object.assign({}, c, { ids: (c.ids || []).filter((id) => !gone.has(id)),
      proposals: (c.proposals || []).filter((p) => !p.steps.every((s) => Array.isArray(s.args.ids) && s.args.ids.length && s.args.ids.every((id) => gone.has(id)))) });
    /** The checks of model health or of the design as defects. */
    function ofChecks(source, key, result, detail, rows) {
      return result.checks.filter((c) => c.count).map((c) => ({
        findings: findings.ofCheck(`${source}/${c.id}`, c, rows, detail), whereOf: (_open, gone) => health.whereOf(leftOf(c, gone)), mendOf: (gone) => mends.mendOf(source, leftOf(c, gone)),
        key: `${source}/${c.id}`, source, code: c.id, severity: c.severity, count: c.count, where: health.whereOf(c), stale: false, at: result.at, mend: mends.mendOf(source, c), left: healthMends.leftText(c.left),
        title: t(`${key}.${c.id}`), why: t(health.wordKey(key, c, 'why')), fix: t(health.wordKey(key, c, 'fix')),
        examples: c.examples.map((x) => ({ id: x.id, guid: x.guid || '', typ: x.typ || '', namn: x.namn || '', detail: detail(c, x) })),
      }));
    }
    /**
     * The kept results of a model's other checks as defects. @param {any} results data/ifc-validation `results` @param {any} meta the dataset's record
     * @param {any[]|null} [clashed] the clashes of the latest check as findings @param {string} [sum] the file's sum now: a result made of
     *   another file is old; one kept without a sum is old when the dataset has been saved since @returns {any[]}
     */
    function ofResults(results, meta, clashed = null, sum = '') {
      const out = [];
      const old = (source, at) => { const of = results && results[source] && results[source].sum; return of && sum ? of !== sum : String(at || '') < String((meta && meta.updatedAt) || ''); };
      const add = (source, code, o) => { const key = `${source}/${code || source}`; if (o.count > 0) out.push(Object.assign({ key, findings: [findings.ofFile(key, o.count)], source, code, severity: 'major', where: null, examples: [], mend: null, tool: TOOL[source] || '', stale: old(source, o.at),
        title: t('defects.' + source), why: t(`defects.${source}.why`), fix: t(`defects.${source}.fix`) }, o)); };
      const r = results || {};
      if (r.schema) add('schema', '', { count: Number(r.schema.findings) || 0, at: r.schema.at });
      if (r.server && r.server.status === 'issues') add('server', '', { count: Number(r.server.issues) || 1, at: r.server.at });
      const specs = new Map();
      for (const f of (r.ids && r.ids.failures) || []) { const l = specs.get(f.spec); if (l) l.push(f); else specs.set(f.spec, [f]); }
      for (const [spec, list] of specs) add('ids', spec, { count: list.length, at: r.ids.at, title: t('defects.ids.spec', { name: spec }), where: guidList(list.map((f) => f.guid)), whereOf: (open) => guidList(open.map((f) => f.guid)),
        findings: findings.ofCheck('ids/' + spec, { found: list.map((f) => ({ id: null, guid: f.guid, typ: '', namn: '', detail: [f.req, f.why].filter(Boolean).join(': ') })) }, new Map(), (_c, x) => x.detail),
        examples: list.slice(0, 20).map((f) => ({ id: null, guid: f.guid, typ: '', namn: '', detail: [f.req, f.why].filter(Boolean).join(': ') })) });
      if (r.clash) add('clash', '', Object.assign({ count: clashed ? clashed.length : Number(r.clash.count) || 0, at: r.clash.at }, clashed ? { findings: clashed } : {}));
      if (r.injection) add('injection', '', { severity: 'minor', count: Number(r.injection.count) || 0, at: r.injection.at });
      return out;
    }
    /** The clashes of a model's latest check as findings, with the keys and values their own tool approves them by (analysis/clash-review); null when none is kept. */
    async function clashesOf(datasetId) {
      const check = (await clashes.checks(datasetId))[0]; const run = check ? await clashes.last(datasetId, check) : null;
      if (!run) return null;
      const name = (x) => [x.typ, x.namn].filter(Boolean).join(' '); const server = check.startsWith('server');
      return Array.from(run.clashes, ([key, c]) => ({ key, id: null, ids: [], guid: '', typ: '', namn: [c.a, c.b].map(name).join(' – '), detail: t(c.kind === 'clearance' ? 'clash.topic.distance' : c.kind === 'space' ? 'clash.topic.space' : 'clash.topic.depth', { mm: String(Math.round((c.kind === 'clearance' ? c.distance : c.depth) * 1000)) }), value: clashes.valueOf(c, server), n: 1, point: c.point, clash: c }));
    }
    /**
     * One card's answer as defects parted into the open and the approved, for ui/share/defect-send; nothing is kept. @param {string} datasetId @param {string} source @param {string} key the prefix of its texts
     * @param {any} r its answer (analysis/model-health's form, with `at`) @param {(c: any, x: any) => string} detail @param {any} [more] results of other checks made with it, as `ofResults` takes them @returns {Promise<any>}
     */
    async function ofRun(datasetId, source, key, r, detail, more = {}) {
      const meta = await datasets.get(datasetId); const application = String(((meta && meta.model) || {}).application || '');
      return settled(datasetId, { all: ofChecks(source, key, r, detail, await rowsOf(datasetId, r)).concat(ofResults(more, meta)), application, program: programOf(application) });
    }
    /** The gravest first, and in each severity the most first. */
    const sorted = (list) => list.slice().sort((a, b) => health.SEVERITIES.indexOf(a.severity) - health.SEVERITIES.indexOf(b.severity) || b.count - a.count);

    /** What was gathered last of a model and of those linked to it, for the marks in 3D (ui/bearbeta/finding-marks), the latest last. */
    const KEPT = 11; const kept = /** @type {Map<string, any>} */ (new Map());
    /** What a gathering rests on: the model's file and when its other checks were made. @param {string} datasetId @returns {Promise<string>} */
    async function markOf(datasetId) {
      // A page served without https has no digest: then nothing is kept.
      if (!globalThis.crypto || !crypto.subtle) return '';
      const own = await model.original(datasetId); const results = await validation.results(datasetId);
      return [own ? await digest.sha256Hex(own.bytes) : '', ...Object.values(results).map((r) => r && r.at).filter(Boolean), ...['native', 'suspects'].map((k) => String((validation.latestOf(results, k) || {}).at || ''))].join('|');
    }
    /** What was gathered last with the approvals as they are now; null when it was of another model, file or check. @param {string} datasetId @returns {Promise<any|null>} */
    async function latest(datasetId) {
      const was = kept.get(datasetId);
      return was && was.mark === await markOf(datasetId) ? settled(datasetId, was) : null;
    }
    /**
     * Gather a model's defects. @param {string} datasetId @param {{onStep?: (step: 'health'|'import'|'design'|'rooms'|'network') => void}} [options]
     * @returns {Promise<{defects: any[], all: any[], approved: any[], other: boolean, counts: Record<string, number>, unread: any[], failed: Array<{source: string, message: string}>, never: string[], application: string, program: string}>}
     *   `defects` are the open ones, `all` every one and `approved` the findings approved ({defect, finding, by}); `other`: someone else answers for the model, so nothing is mended here; `unread`: checks of the design and the network that could not be made, `of` the prefix of the network's texts; `failed`: a check that stopped on an error; `never`: checks not made of the model
     */
    async function gather(datasetId, options = {}) {
      const meta = await datasets.get(datasetId); const mark = await markOf(datasetId);
      const failed = []; const defects = []; const unread = [];
      const at = new Date().toISOString();
      const made = async (source, key, run, detail) => {
        if (options.onStep) options.onStep(source);
        try {
          const r = Object.assign(await run(datasetId), { at });
          if (r.unread) unread.push(...r.unread.map((u) => (source === 'design' ? u : Object.assign({ of: key }, u))));
          defects.push(...ofChecks(source, key, r, detail, await rowsOf(datasetId, r)));
        } catch (err) { D.log('defects', err); failed.push({ source, message: String((err && err.message) || err) }); }
      };
      await made('health', 'modelhealth', async (id) => healthMends.propose(id, await health.run(id)), health.detailOf);
      await made('import', 'importcheck', imported.run, imported.detailOf);
      await made('design', 'designcheck', design.run, design.detailOf);
      await made('rooms', 'roomcheck', rooms.run, rooms.detailOf);
      await made('network', 'netcheck', network.run, network.detailOf);
      const results = await validation.results(datasetId);
      const facts = (meta && meta.model) || {}; const other = !!(meta && meta.source && meta.source.owner === 'other');
      // Who answers for the model (IfcActor of the project), which no export writes by itself.
      if (/^IFC/i.test(String(facts.schema || '')) && !(facts.parties || []).some((p) => p && p.organization)) defects.push({ key: 'party/party', findings: [findings.ofFile('party/party', 1)], source: 'party', code: '', severity: 'info', count: 1, where: null, stale: false, at, mend: null,
        title: t('defects.party'), why: t('defects.party.why'), fix: t('defects.party.fix'), examples: [] });
      const native = await nativeOf(datasetId, results, mark.split('|')[0], meta);
      // What seems to have the wrong class is the core's to say, in Python, so only an answer kept of this very file is listed.
      const seems = await suspects.kept(datasetId, results, mark.split('|')[0]);
      if (seems) defects.push(...ofChecks('suspects', 'suspects', Object.assign({}, seems.result, { at: seems.at }), suspects.detailOf, await rowsOf(datasetId, seems.result)));
      const application = String(facts.application || '');
      return withMore(datasetId, { all: [], mark, other, unread, failed, never: ['schema', 'ids', 'clash', 'native', 'suspects'].filter((k) => (k === 'native' ? !native : k === 'suspects' ? !seems : !results[k])), application, program: programOf(application) }, defects.concat(native || [], ofResults(results, meta, results.clash ? await clashesOf(datasetId) : null, mark.split('|')[0])));
    }
    /** What was gathered with more defects. A model someone else answers for is not mended here. */
    const withMore = (datasetId, gathered, more) => settled(datasetId, Object.assign({}, gathered, { all: gathered.all.concat(gathered.other ? more.map((d) => Object.assign({}, d, { mend: null })) : more) }));
    /** What was gathered, parted anew into the open and the approved, sorted and counted. @param {string} datasetId @param {any} gathered @returns {Promise<any>} */
    async function settled(datasetId, gathered) {
      const { defects, approved } = findings.settle(gathered.all, await approvals.approvals(datasetId)); const list = sorted(defects);
      const out = Object.assign({}, gathered, { defects: list, approved, counts: Object.fromEntries(health.SEVERITIES.map((s) => [s, list.filter((d) => d.severity === s).length])) });
      if (out.mark) { kept.delete(datasetId); kept.set(datasetId, out); if (kept.size > KEPT) kept.delete(kept.keys().next().value); }
      return out;
    }
    /** Native IFC's checks name their elements only when they are few; the others are one finding about the file. */
    const nativeFindings = (d) => Object.assign(d, { findings: d.where ? findings.ofCheck(d.key, { found: d.examples }, new Map(), (_c, x) => x.detail) : [findings.ofFile(d.key, d.count)], whereOf: d.where ? (open) => `id in (${open.map((f) => f.id).join(', ')})` : null });
    /** Native IFC's report kept of this very file as defects (ui/modes/kontrollera nativeCard keeps it too); null when it is not tried, or tried on another. */
    async function nativeOf(datasetId, results, sum, meta) {
      const r = validation.latestOf(results, 'native');
      if (!r || validation.isOld(r, sum, meta && meta.updatedAt)) return null;
      const report = await validation.answerOf(datasetId, 'native', r.at);
      return report ? mends.ofNative(report, r.at).map(nativeFindings) : null;
    }
    /** Native IFC's checks added to what was gathered, and kept as that check's own result; Python starts, so only on the person's action. @param {string} datasetId @param {any} gathered */
    async function withNative(datasetId, gathered) {
      const report = await D.ensure(['model-new', 'engines', 'recipes'], () => D.require('data/ifc-ops')).then((ops) => ops.nativeReportOf(datasetId));
      const found = mends.ofNative(report, new Date().toISOString()).map(nativeFindings); const was = await markOf(datasetId);
      const at = String((validation.latestOf(await validation.record(datasetId, 'native', { state: found.length ? 'warn' : 'ok', count: found.length }), 'native') || {}).at || '');
      await validation.keepAnswer(datasetId, 'native', at, report);
      // What was gathered still holds: only this check is newer.
      const mark = was === gathered.mark ? await markOf(datasetId) : gathered.mark;
      return withMore(datasetId, Object.assign({}, gathered, { mark, all: gathered.all.filter((d) => d.source !== 'native'), never: gathered.never.filter((k) => k !== 'native') }), found);
    }
    return { PROGRAMS, TOOL, programOf, adviceFor, ofResults, ofRun, sorted, gather, latest, settled, withNative };
  });
})();
