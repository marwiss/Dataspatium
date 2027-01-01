// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The checks of an IFC model and their latest results, for the card Validera modellen in Hantera. Two kinds of check:
 * the server's, which Dataregium (from 3.0.0) makes of every IFC file uploaded as a document version and reports in the
 * version's metadata (`ifc_validation_*`) with a report of every error; and the checks run here with IfcOpenShell
 * (validation against the schema, and IDS). The latest result of each is kept as a setting per dataset
 * (`validation:<id>`), so that showing or recording one never changes the dataset itself. The latest IDS check here also keeps its
 * failed requirements per element (GlobalId), so that the inspector in Bearbeta shows what the chosen element lacks (PLAN 25 step 7 f).
 * Each result keeps the sum of the file it was made of, so that one made of an older version of the model is said to be so (P-1255).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifc-validation', ['platform/storage/idb', 'data/ruleset-choice'], (idb, choice) => {
    const PREFIX = 'validation:';
    /** `warnings`: every finding is a warning, which buildingSMART's validation service holds valid; `issues`: one or more errors. */
    const STATUSES = ['pending', 'passed', 'warnings', 'issues', 'unknown'];
    /**
     * What found an issue, in the report's words: parts of the IFC schema, `gherkin` for one of buildingSMART's rules, or `ids` for a
     * specification in one of the project's IDS documents (Dataregium 3.0.0).
     */
    const KINDS = ['schema', 'entity_rule', 'simpletype_rule', 'global_rule', 'gherkin', 'ids'];
    /** The report's own field names, kept as the table's columns, and last the IDS file a finding comes from in words. */
    const COLUMNS = [
      { name: 'kind', type: 'text' }, { name: 'rule', type: 'text' }, { name: 'severity', type: 'text' }, { name: 'message', type: 'text' },
      { name: 'step_id', type: 'integer' }, { name: 'global_id', type: 'text' }, { name: 'attribute', type: 'text' }, { name: 'source', type: 'text' },
    ];
    const GUID = /^[0-9A-Za-z_$]{22}$/;
    /** The most failed requirements kept from one IDS check. */
    const MAX_FAILURES = 2000;
    const str = (v) => (v === null || v === undefined || v === '' ? null : String(v));

    /**
     * The server's summary from a document version's metadata (`{metadata: [...]}` or the entries themselves).
     * @param {any} answer @returns {{status: string, issues: number|null, checkedAt: string|null, ruleset: string|null, report: string|null, notRun?: string[]}|null}
     *   null when the server did not check the file; `notRun` the checks it did not make or that did not go through, which the status says nothing of (P-2518)
     */
    function fromMetadata(answer) {
      const list = Array.isArray(answer) ? answer : (answer && Array.isArray(answer.metadata) ? answer.metadata : []);
      const values = (name) => {
        const e = list.find((x) => x && x.name === 'ifc_validation_' + name);
        return e && Array.isArray(e.value) ? e.value.map(String).filter(Boolean) : [];
      };
      const value = (name) => values(name)[0] || null;
      const status = value('status');
      if (!status) return null;
      const n = value('issues');
      // The schema check and buildingSMART's rules each name their ruleset.
      const rulesets = values('ruleset'); const notRun = Array.from(new Set(values('not_run')));
      return {
        status: STATUSES.includes(status) ? status : 'unknown',
        issues: n === null || !Number.isFinite(Number(n)) ? null : Number(n),
        checkedAt: value('checked_at'), ruleset: rulesets.length ? rulesets.join('; ') : null, report: value('report'), ...(notRun.length ? { notRun } : {}),
      };
    }

    /**
     * What the server says now of its check of a version, ready to be kept as the result `server`: a check that is not over keeps its
     * `pending`, and one that is brings how many IDS files it has not tried. `of` says which version it is about, so that it never stands
     * for a later one (P-2679).
     * @param {any} opencde api/families/opencde @param {any} connector @param {{documentId: string, versionIndex: number}} cde
     */
    async function askServer(opencde, connector, cde) {
      const said = fromMetadata(await opencde.versionMetadata(connector, cde.documentId, cde.versionIndex)) || { status: null };
      // The status says nothing of the project's IDS files when the server has not tried them: only the report tells (P-2364).
      // Nor does it say why the file could not be checked (P-3212).
      const report = said.status && said.status !== 'pending' ? await opencde.validationReport(connector, cde.documentId, cde.versionIndex).catch((err) => { D.log('validation', 'the report was not read', err); return null; }) : null;
      const reason = said.status === 'unknown' ? reasonOf(report) : null;
      return Object.assign(said, { idsUntried: said.status === 'unknown' ? 0 : idsUntried(report), of: versionOf(cde) }, reason ? { reason } : {});
    }
    /** Why the server could not check a file, in the report's `error_code` (Dataregium 0.5.6, SA-623). */
    const REASONS = ['too_large', 'timeout', 'unreadable', 'unavailable', 'other'];
    /**
     * Why the server could not check the file, from its report: a code the app does not know is `other`, and only that one keeps the
     * server's own sentence. Null when the report gives no code, as from an older server (P-3212).
     * @param {any} report @returns {{code: string, said: string}|null}
     */
    function reasonOf(report) {
      if (!report || !report.error_code) return null;
      const code = REASONS.includes(report.error_code) ? String(report.error_code) : 'other';
      return { code, said: code === 'other' && typeof report.error === 'string' ? report.error.trim().slice(0, 300) : '' };
    }
    /** The reason in words, with what the person can do; plain text, '' for none. @param {{code: string, said: string}|null|undefined} reason */
    const reasonWords = (reason) => (!reason ? '' : reason.said ? D.t('validation.reason.said', { error: reason.said }) : D.t('validation.reason.' + reason.code));
    /** A version's name among the results. @param {any} cde */
    const versionOf = (cde) => `${cde.documentId}|${Number(cde.versionIndex)}`;
    /** The server's result when it is about the version the dataset stands on now, else null; one kept before it said which counts. @param {any} all results' @param {any} cde the dataset's */
    const serverOf = (all, cde) => (all && all.server && (!all.server.of || !cde || all.server.of === versionOf(cde)) ? all.server : null);

    /** @param {any} report @returns {any[]} */
    const issuesOf = (report) => (report && Array.isArray(report.issues) ? report.issues : []);

    /** The id of what an IDS file in a report belongs to: an organisation's requirement when it names one, else the project's document (P-2530). @param {any} x */
    const sourceId = (x) => String((x && (x.requirement_id || x.document_id)) || '');
    /** An organisation's requirement in words. @param {string} level OIR or AIR, '' when it is not known @param {string} title */
    const requirementWords = (level, title) => D.t(level && title ? 'validation.source.requirement' : 'validation.source.requirement.untold', { level, title }).trim();
    /**
     * The IDS files a report's findings and verdicts come from, by the id they are named with: a document of the project by its title, an
     * organisation's requirement as that with its level and title. @param {any} report @returns {(x: any) => string} '' for one that names no source
     */
    function sourcesOf(report) {
      const said = new Map();
      for (const c of (report && Array.isArray(report.checks) ? report.checks : [])) for (const d of (c && Array.isArray(c.documents) ? c.documents : [])) if (d) said.set(sourceId(d), d.requirement_id ? requirementWords(String(d.level || ''), String(d.title || '')) : String(d.title || d.document_id || ''));
      return (x) => { const id = sourceId(x); return !id ? '' : said.get(id) || (x.requirement_id ? requirementWords('', '') : id); };
    }

    /**
     * The report's errors as a table, with the report's own field names.
     * @param {any} report @returns {{columns: Array<{name: string, type: string}>, rows: any[][]}}
     */
    function tableOf(report) {
      const source = sourcesOf(report);
      return {
        columns: COLUMNS.map((c) => Object.assign({}, c)),
        rows: issuesOf(report).map((i) => [str(i.kind), str(i.rule || lineOf(i).rule), str(i.severity), str(i.message), Number.isInteger(i.step_id) ? i.step_id : null, str(i.global_id), str(i.attribute), str(source(i))]),
      };
    }

    /**
     * How many findings and errors the report has: its own counts when it gives them (they count beyond a truncated list).
     * @param {any} report @returns {{findings: number, errors: number}}
     */
    function counts(report) {
      const issues = issuesOf(report);
      const findings = report && Number.isFinite(Number(report.issue_count)) ? Number(report.issue_count) : issues.length;
      const errors = report && Number.isFinite(Number(report.error_count)) ? Number(report.error_count) : issues.filter((i) => String(i.severity || 'error') === 'error').length;
      return { findings, errors };
    }
    /**
     * What the server found wrong already in the version a model was fetched as, so that old errors are not told as the change's
     * own (K46); null when that version was never checked, has no errors or cannot be read. @param {any} opencde api/families/opencde, which the caller has loaded @param {any} connector @param {any} cde
     * @returns {Promise<{version: string, n: number}|null>}
     */
    async function errorsBefore(opencde, connector, cde) {
      if (!cde || !cde.documentId || !cde.versionIndex) return null;
      try {
        const report = await opencde.validationReport(connector, cde.documentId, cde.versionIndex);
        const n = report ? counts(report).errors : 0; return n > 0 ? { version: String(cde.versionIndex), n } : null;
      } catch (err) { D.log('validation', 'the check of the version before was not read', err); return null; }
    }
    /**
     * The checks the server made, from the report's `checks`: the schema check, buildingSMART's rules and the project's IDS
     * documents when the server has them. The IDS check also has the `documents` it used and every `specification` with its
     * verdict (passed, failed or not applicable); a document it could not read is in `notRun` by its title. The IDS file of an
     * organisation's requirement (OIR, AIR) is a source too, by its `requirement_id` and `level` in place of a document (SA-376).
     * `untried` says that the server did not make the check at all: the IDS check is made at delivery, and until then its report
     * only lists the documents that apply, so neither its findings nor its verdicts say anything (P-2364).
     * @param {any} report
     * @returns {Array<{name: string, state: string, ruleset: string, findings: number, untried: boolean, notRun: string[], documents?: Array<{id: string, version: number|null, title: string, level: string}>, specifications?: Array<{documentId: string, document: string, name: string, identifier: string, usage: string, status: string, applicable: number, issues: number, forThisSchema: boolean}>}>}
     */
    function checksOf(report) {
      const list = report && Array.isArray(report.checks) ? report.checks : []; const from = sourcesOf(report);
      return list.map((c) => {
        const out = {
          name: String(c.name || ''), state: String(c.state || ''), ruleset: String(c.ruleset || ''),
          findings: Number(c.issue_count) || 0,
          untried: c.state === 'not_run', notRun: (Array.isArray(c.rules_not_run) ? c.rules_not_run : []).map((r) => (r && r.requirement_id ? (r.rule ? `${r.rule} (${from(r)})` : from(r)) : String((r && r.rule) || r || ''))).filter(Boolean),
        };
        // Dataregium writes both lists, empty, on every check: only the IDS check (or a check that has some) gets them.
        const some = (v) => Array.isArray(v) && v.length > 0;
        if (out.name === 'ids' || some(c.documents) || some(c.specifications)) {
          const documents = (Array.isArray(c.documents) ? c.documents : []).filter(Boolean).map((d) => ({ id: sourceId(d), version: !d.requirement_id && Number.isInteger(d.version_index) ? d.version_index : null, title: String(d.title || ''), level: d.requirement_id ? String(d.level || '') : '' }));
          out.documents = documents;
          out.specifications = (Array.isArray(c.specifications) ? c.specifications : []).filter(Boolean).map((s) => ({
            documentId: sourceId(s), document: from(s),
            name: String(s.name || ''), identifier: s.identifier ? String(s.identifier) : '', usage: String(s.usage || ''), status: String(s.status || ''),
            applicable: Number(s.applicable) || 0, issues: Number(s.issues) || 0, forThisSchema: s.for_this_schema !== false,
          }));
        }
        return out;
      });
    }
    /**
     * What the check against the IDS files found, as lines: each specification that failed and each file that could not be read, with where
     * the file comes from, and that it was not made when it was not. For the precheck, whose report has no card of its own. @param {any} report @returns {string[]}
     */
    const idsLines = (report) => checksOf(report).filter((c) => c.name === 'ids').flatMap((c) => (c.untried ? [`${D.t('validation.check.ids')}: ${D.t('validation.check.untried')}`]
      : c.state === 'failed' ? [D.t('validation.check.failed', { ruleset: c.ruleset || c.name })]
        : (c.specifications || []).filter((x) => x.status === 'failed').map((x) => D.t('validation.ids.spec', { name: x.identifier ? `${x.identifier} ${x.name}` : x.name, document: x.document, n: x.issues }))).concat(c.notRun.length ? [D.t('validation.ids.unread', { names: c.notRun.join(', ') })] : []));
    /** The checks of a kept result that the server did not make, in words; the project's IDS files are left out when they are counted by themselves (P-2518). @param {any} r @returns {string} */
    const untriedWords = (r) => (Array.isArray(r && r.notRun) ? r.notRun : []).filter((name) => !(name === 'ids' && r.idsUntried)).map((name) => (D.require('ui/i18n').has('validation.check.' + name) ? D.t('validation.check.' + name) : name)).join(', ');
    /** How many IDS files apply to the version without the server having tried it against them (P-2364). @param {any} report @returns {number} */
    const idsUntried = (report) => checksOf(report).filter((c) => c.name === 'ids' && c.untried).reduce((n, c) => n + Math.max(1, (c.documents || []).length), 0);
    /**
     * The verdicts of an IDS check's specifications counted: how many passed, failed and did not apply, and in how many documents.
     * @param {{documents?: any[], specifications?: any[]}} check @returns {{documents: number, total: number, passed: number, failed: number, notApplicable: number}}
     */
    function specsSummary(check) {
      const specs = (check && check.specifications) || [];
      return {
        documents: ((check && check.documents) || []).length, total: specs.length,
        passed: specs.filter((s) => s.status === 'passed').length, failed: specs.filter((s) => s.status === 'failed').length,
        notApplicable: specs.filter((s) => s.status === 'not applicable').length,
      };
    }

    /**
     * How many errors of each kind the report lists, the most first.
     * @param {any} report @returns {Array<{kind: string, n: number}>}
     */
    function byKind(report) {
      const counts = new Map();
      for (const i of issuesOf(report)) { const k = str(i.kind) || 'schema'; counts.set(k, (counts.get(k) || 0) + 1); }
      return Array.from(counts.entries()).map(([kind, n]) => ({ kind, n })).sort((a, b) => b.n - a.n || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
    }

    /**
     * The elements the errors name, as a condition on the model's table, where `id` is the STEP instance number; a GlobalId
     * stands in when an error has no instance. Both are checked before they go into SQL.
     * @param {any} report @returns {string|null} null when the errors name no element
     */
    function whereOf(report) {
      const ids = new Set(); const guids = new Set();
      for (const i of issuesOf(report)) {
        if (Number.isInteger(i.step_id) && i.step_id > 0) ids.add(i.step_id);
        else if (typeof i.global_id === 'string' && GUID.test(i.global_id)) guids.add(i.global_id);
      }
      const parts = [];
      if (ids.size) parts.push(`id in (${Array.from(ids).join(', ')})`);
      if (guids.size) parts.push(`guid in (${Array.from(guids).map((g) => `'${g}'`).join(', ')})`);
      return parts.length ? parts.join(' or ') : null;
    }

    /**
     * One error in a line: the instance and its class when the message names them, the schema's rule when the message names one
     * ("Rule IfcApplication.UR1:"), and what is wrong: the sentence after the rule's name, else the last line that says something, in
     * IfcOpenShell's words, a rule of uniqueness in the app's. The lines that only point (^^^^) and the instances it was violated by say
     * nothing by themselves (G723). @param {any} issue @returns {{instance: string, cls: string, rule: string, text: string}}
     */
    function lineOf(issue) {
      const message = String((issue && issue.message) || '');
      const named = /#(\d+)\s*=\s*(Ifc\w+)\s*\(/i.exec(message);
      const lines = message.split('\n').map((x) => x.trim()).filter(Boolean);
      const step = issue && Number.isInteger(issue.step_id) ? issue.step_id : (named ? Number(named[1]) : null);
      const at = lines.findIndex((x) => /^(Rule\s+\S+|\S.*validation):$/.test(x)); const rule = at >= 0 ? (/^Rule\s+(\S+):$/.exec(lines[at]) || ['', ''])[1] : '';
      const telling = lines.filter((x) => !/^[\s^]+$/.test(x) && !/^#\d+\s*=/.test(x) && !/^(On instance|Violated by):$/.test(x));
      const text = at >= 0 && lines[at + 1] ? lines[at + 1] : telling.length ? telling[telling.length - 1] : lines[lines.length - 1] || '';
      const one = /^The attribute (\w+) should be unique/.exec(text); const several = /^The combination of attributes (\w+) and (\w+) should be unique/.exec(text);
      return { instance: step ? '#' + step : '', cls: named ? named[2] : '', rule, text: one ? D.t('validation.unique', { attribute: one[1] }) : several ? D.t('validation.unique.pair', { attribute: several[1], other: several[2] }) : text };
    }

    /**
     * The elements nested in another and those that are aggregated, by STEP id, from the dataset's entity table.
     * @param {string} datasetId @returns {Promise<{nested: Set<number>, parts: Set<number>}>}
     */
    async function nestingOf(datasetId) {
      const out = { nested: new Set(), parts: new Set() };
      try {
        const { engine } = await D.require('data/datasets').ensureOpen(datasetId);
        const got = await engine.exec("select upper(typ), attribut from _entities where upper(typ) in ('IFCRELNESTS', 'IFCRELAGGREGATES')");
        for (const [typ, text] of (got[0] ? got[0].values : [])) {
          const list = /\(([^()]*)\)\s*$/.exec(String(text || '')); const into = typ === 'IFCRELNESTS' ? out.nested : out.parts;
          for (const m of list ? list[1].matchAll(/#(\d+)/g) : []) into.add(Number(m[1]));
        }
      } catch (err) { D.log('validation', err); }
      return out;
    }
    /**
     * Whether an error is one that no model can avoid: buildingSMART's SPS007 wants an element nested in another (IfcRelNests) in a
     * storey as well, and SPS005 allows it no second relation (ifc-gherkin-rules issue 497), so one of them always tells.
     * @param {any} issue @param {{nested: Set<number>, parts: Set<number>}|null} nesting nestingOf's
     */
    const contradicted = (issue, nesting) => !!(issue && nesting && /^SPS00[57]\b/.test(String(issue.rule || '')) && nesting.nested.has(issue.step_id) && !nesting.parts.has(issue.step_id));

    /** The kind of badge a status gets: none while waiting or unknown. @param {string} status */
    const badgeKind = (status) => (status === 'passed' ? 'ok' : status === 'issues' ? 'error' : status === 'warnings' ? 'warn' : '');

    /**
     * The latest results of a dataset's checks: `server` (the summary and when it was fetched), `schema` and `ids` (run here).
     * @param {string} datasetId @returns {Promise<{server?: any, schema?: any, ids?: any}>}
     */
    async function results(datasetId) {
      try { return (await idb.getSetting(PREFIX + datasetId, null)) || {}; } catch (err) { D.log('validation', err); return {}; }
    }

    /**
     * The sum (SHA-256) of the model's file as it is, or '' without a file or a digest. A result keeps the one it was made of, since a
     * dataset is saved for more than its file: a name, a tag or an approval makes no check old (P-941).
     * @param {string} datasetId @returns {Promise<string>}
     */
    async function fileSum(datasetId) {
      if (!D.has('data/model') || !D.has('platform/components') || !globalThis.crypto || !crypto.subtle) return '';
      try {
        const own = await D.require('data/model').original(datasetId);
        return own ? await D.require('platform/digest').sha256Hex(own.bytes) : '';
      } catch (err) { D.log('validation', err); return ''; }
    }

    /** The checks kept at the top level, which others read by name; a card's own check (Topologi, Regler med paragraf …) stands under `cards`. */
    const OPEN = ['server', 'schema', 'ids', 'health', 'design', 'furniture', 'import', 'rooms', 'network', 'cloud', 'clash', 'injection'];
    /** The IDS files whose latest result is kept per model, the latest first to stay. */
    const MAX_IDS = 20;
    /** One result is written at a time: two checks ending together both stand. */
    let writing = Promise.resolve();
    /** @type {Set<(datasetId: string, check: string) => void>} */
    const listeners = new Set();
    /** Told of every result kept. @param {(datasetId: string, check: string) => void} fn @returns {() => void} the way out */
    function subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; }
    /**
     * Keeps the latest result of one check, with the sum of the file it was made of and the rules it rests on (data/ruleset-choice), and of an IDS check also per IDS file, so that
     * another file's check (the building permit's) takes no place. Nothing about the dataset changes.
     * @param {string} datasetId @param {string} check @param {any} result @returns {Promise<any>} all results
     */
    function record(datasetId, check, result) {
      const at = new Date().toISOString();
      const mine = writing.then(async () => {
        const sum = (result && result.sum) || await fileSum(datasetId);
        const one = Object.assign({ at }, sum ? { sum } : {}, choice.USES[check] ? { rules: choice.stamp(choice.USES[check]) } : {}, result);
        return idb.changeSetting(PREFIX + datasetId, {}, (was) => {
          const all = Object.assign({}, was);
          if (OPEN.includes(check)) all[check] = one; else all.cards = Object.assign({}, all.cards, { [check]: one });
          if (check === 'ids') {
            const { failures: _long, ...short } = one;
            // One result per IDS file: one kept under the file's own name goes when the dataset's name is known (J142).
            const before = Object.assign({}, all.idsFiles); if (one.fileName) delete before[one.fileName];
            const files = Object.entries(Object.assign(before, { [one.file || 'IDS']: short })).sort((a, b) => (a[1].at < b[1].at ? 1 : -1));
            all.idsFiles = Object.fromEntries(files.slice(0, MAX_IDS));
          }
          return all;
        });
      });
      writing = mine.then(() => {}, () => {});
      return mine.then((all) => { for (const fn of listeners) { try { fn(datasetId, check); } catch (err) { D.log('validation', err); } } return all; });
    }
    /** The latest result of a check among all kept, wherever it stands; null for none. @param {any} all results' @param {string} check */
    const latestOf = (all, check) => (all && ((OPEN.includes(check) ? all[check] : (all.cards || {})[check]) || null)) || null;
    /** The IDS files tried, the latest first; what was kept before each file had its own place counts as one. @param {any} all @returns {Array<any>} */
    const idsFilesOf = (all) => (all && all.idsFiles ? Object.values(all.idsFiles) : all && all.ids ? [all.ids] : []).sort((a, b) => (a.at < b.at ? 1 : -1));
    /**
     * Whether a result was made of another version of the model: by the file's sum, or by the day where either lacks one.
     * @param {any} r a kept result @param {string} sum the file's sum now (fileSum) @param {string} [updatedAt] when the dataset was last saved
     */
    function isOld(r, sum, updatedAt) {
      if (!r) return false;
      if (r.sum && sum) return r.sum !== sum;
      const at = Date.parse(String(r.at || '')); const saved = Date.parse(String(updatedAt || ''));
      return Number.isFinite(at) && Number.isFinite(saved) && at < saved - 1000;
    }

    /**
     * The result of a check run here, from what the model tool returned (`validate` or `ids` in ui/analysis/model-panel).
     * @param {'validate'|'ids'} tool @param {any} out the tool's table @param {{file?: string, fileName?: string, express?: boolean}} [extra] `file` the IDS dataset's name, `fileName` the file it was read from @returns {any}
     */
    function localResult(tool, out, extra = {}) {
      if (tool === 'ids') {
        const s = (out && out.summary) || {};
        const failures = failuresOf(out); const python = Number(s.python) || 0;
        const all = verdicts(out); const told = Array.isArray(s.specs) ? s.specs : [];
        // The verdicts of the specifications, told when there are any: one that asks for an element and finds none fails without a failed check (P-2066).
        const count = (verdict) => all.filter((v) => v.verdict === verdict).length; const failed = count('fail'); const met = count('pass');
        // A check in which no specification could be tried says why: another IFC version, a pattern only Python reads, or nothing it is about.
        const why = !all.length || all.some((v) => v.verdict !== 'untested') ? '' : told.length && told.every((x) => x && x.version === false) ? 'version' : told.some((x) => x && x.python) ? 'python' : 'none';
        return { ...(failed ? { failed } : {}), ...(met ? { met } : {}), ...(python ? { python } : {}), file: extra.file || '', ...(extra.fileName && extra.fileName !== extra.file ? { fileName: extra.fileName } : {}), ...(why ? { why } : {}), specs: Number(s.specifications) || 0, checks: Number(s.checks) || 0, pass: Number(s.checks_pass) || 0, fail: Number(s.checks_fail) || 0, specifications: perSpecification(out),
          untested: count('untested'), failures: failures.slice(0, MAX_FAILURES), failuresTotal: failures.length };
      }
      return { findings: Number(out && out.total) || 0, express: !!extra.express };
    }

    /**
     * How many checks of a list (analysis/model-health's form) were made, and how many could not be made or only for some elements; one
     * that is off was not asked for (G499). @param {any} r @returns {{tried: number, left: number}}
     */
    const triedOf = (r) => ({ tried: r.checks.filter((c) => c.status !== 'unread' && c.status !== 'off').length,
      left: new Set(r.checks.filter((c) => c.status === 'unread').map((c) => c.id).concat((r.unread || []).flatMap((u) => u.checks || []))).size });

    /**
     * The failed requirements of an IDS check per element, from the model tool's rows (specifikation, krav, status, guid, orsak):
     * each with the element's GlobalId, the specification, the requirement and the reason. @param {any} out
     * @returns {Array<{guid: string, spec: string, req: string, why: string}>}
     */
    function failuresOf(out) {
      const cols = (out && out.columns) || [];
      const at = (name) => cols.findIndex((c) => (c && typeof c === 'object' ? c.name : c) === name);
      const [iSpec, iReq, iStatus, iGuid, iWhy] = ['specifikation', 'krav', 'status', 'guid', 'orsak'].map(at);
      if (iStatus < 0 || iGuid < 0) return [];
      return ((out && out.rows) || []).filter((r) => r[iStatus] === 'underkänd' && GUID.test(String(r[iGuid] || '')))
        .map((r) => ({ guid: String(r[iGuid]), spec: String(r[iSpec] || ''), req: String((iReq >= 0 && r[iReq]) || ''), why: String((iWhy >= 0 && r[iWhy]) || '') }));
    }
    /**
     * What one element lacks by the latest IDS check here: its failed requirements, or null when no check here kept them.
     * @param {any} ids the result `results(id).ids` @param {string} guid @returns {Array<{guid: string, spec: string, req: string, why: string}>|null}
     */
    function failuresFor(ids, guid) {
      if (!ids || !Array.isArray(ids.failures)) return null;
      return ids.failures.filter((f) => f && f.guid === guid);
    }
    /**
     * The verdicts of an IDS check per specification, from the model tool's rows (specifikation, krav, status): how many checks
     * passed and failed and how many requirements did not apply (KPL-9, a control point from IDS gets its verifikat from them).
     * @param {any} out @returns {Array<{name: string, pass: number, fail: number, na: number}>}
     */
    function perSpecification(out) {
      const cols = (out && out.columns) || [];
      const at = (name) => cols.findIndex((c) => (c && typeof c === 'object' ? c.name : c) === name);
      const iSpec = at('specifikation'); const iStatus = at('status');
      if (iSpec < 0 || iStatus < 0) return [];
      const map = new Map();
      for (const row of (out && out.rows) || []) {
        const name = String(row[iSpec] || '');
        const entry = map.get(name) || { name, pass: 0, fail: 0, na: 0 };
        const st = String(row[iStatus] || '');
        if (st === 'godkänd') entry.pass++; else if (st === 'underkänd') entry.fail++; else entry.na++;
        map.set(name, entry);
      }
      return Array.from(map.values());
    }
    /**
     * A specification's verdict in an IDS check: `fail` when a check failed or ifctester failed it (a required specification that
     * found no element), `untested` when its applicability matched no element of the model (an optional or IFC version that the
     * model is not), never counted as passed, and `pass` otherwise. `told` is ifctester's own account of it (dm_ifc_ids,
     * summary.specs: status, applicable, skipped, version, cardinality); an older account without `applicable` takes its status.
     * @param {any} told @param {number} pass checks passed @param {number} fail checks failed @returns {'pass'|'fail'|'untested'}
     */
    function verdictOf(told, pass, fail) {
      const s = told || null;
      if (s && s.version === false) return 'untested';
      if (fail || (s && s.status === false)) return 'fail';
      if (s && (s.skipped === true || (typeof s.applicable === 'number' && s.applicable === 0 && s.cardinality !== 'prohibited'))) return 'untested';
      return pass || (s && s.status === true) ? 'pass' : 'untested';
    }
    /**
     * The verdict of each specification of an IDS check, from ifctester's account of them (summary.specs) and the model tool's rows.
     * @param {any} out the model tool's table @returns {Array<{name: string, verdict: 'pass'|'fail'|'untested', pass: number, fail: number}>}
     */
    function verdicts(out) {
      const rows = new Map(perSpecification(out).map((r) => [r.name, r]));
      const told = out && out.summary && Array.isArray(out.summary.specs) ? out.summary.specs : null;
      const names = told ? told.map((x) => String((x && x.name) || '')) : Array.from(rows.keys());
      return names.map((name, i) => {
        const r = rows.get(name) || { pass: 0, fail: 0 };
        return { name, verdict: verdictOf(told ? told[i] : null, r.pass, r.fail), pass: r.pass, fail: r.fail };
      });
    }
    // ---- the answers as their cards show them --------------------------------------------------------------------
    const ANSWER = 'checked:';
    /** An answer longer than this is not kept: the card then says when it was tried and what it found, no more. */
    const MAX_ANSWER = 2e6;
    /**
     * Keeps a card's whole answer beside its result, so that the card shows it again after the app is closed.
     * @param {string} datasetId @param {string} check @param {string} at the result's day (record) @param {any} value
     */
    async function keepAnswer(datasetId, check, at, value) {
      const key = ANSWER + datasetId + ':' + check;
      try {
        if (JSON.stringify(value).length > MAX_ANSWER) throw new Error('long');
        await idb.setSetting(key, { at, value });
      } catch (_err) { await idb.deleteSetting(key); }
    }
    /** The answer kept with the result of that day; null for none. @param {string} datasetId @param {string} check @param {string} at @returns {Promise<any>} */
    async function answerOf(datasetId, check, at) {
      const got = await idb.getSetting(ANSWER + datasetId + ':' + check, null).catch(() => null);
      return got && got.at === at ? got.value : null;
    }
    /** What is kept of a dataset's checks goes with it. @param {string} datasetId */
    async function forget(datasetId) {
      const all = await results(datasetId);
      for (const check of Object.keys(all).concat(Object.keys(all.cards || {}))) await idb.deleteSetting(ANSWER + datasetId + ':' + check);
      await idb.deleteSetting(PREFIX + datasetId);
    }
    if (D.has('data/datasets')) D.require('data/datasets').subscribe((type, payload) => { if (type === 'deleted' && payload && payload.id) forget(payload.id).catch((err) => D.log('validation', err)); });
    return { keepAnswer, answerOf, forget, fileSum, PREFIX, STATUSES, KINDS, COLUMNS, MAX_FAILURES, perSpecification, verdictOf, verdicts, failuresOf, failuresFor, fromMetadata, askServer, reasonOf, reasonWords, versionOf, serverOf, tableOf, counts, idsUntried, untriedWords, errorsBefore, checksOf, sourcesOf, idsLines, specsSummary, byKind, whereOf, lineOf, nestingOf, contradicted, badgeKind, results, record, latestOf, idsFilesOf, isOld, subscribe, localResult, triedOf };
  });
})();
