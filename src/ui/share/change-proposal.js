// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A change proposal on Dataregium, shared by Ändra med AI (ui/bearbeta/ai-panel) and Dela's Till CDE (ui/share/cde-send, decision
 * F123 a): the words of the topic asked in a dialog, the change set sent as a BCF topic whose snippet is in the server's form
 * (DataregiumIfcChangeSet: the base version, the provenance, the changes), the server's trial polled until it is final and shown
 * under the topic, a manager's approval as the document's next version (OB-27 on the server's side), and against a stale base the
 * collisions with what came between, decided per key before the proposal goes again (OB-19 d). When the change set cannot express
 * what changed, the whole file goes instead (decision F124 a, the server's F204 a): tried and approved the same way, its collisions
 * shown but not chosen one by one, since a file has no changes to keep or give up. The host keeps the state (`cde`,
 * `proposed`, `approvingServer`, `error`), so that its view and its tests read it where they did; the server's rows are rendered as
 * text, never as markup.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/change-proposal', ['ui/base', 'ui/basic', 'ui/overlays', 'api/connectors', 'api/families/opencde', 'ui/thing-words', 'ui/sign-in'], (base, basic, overlays, connectors, opencde, thingWords, signIn) => {
    const { h, t, i18n } = base;
    const TRIAL_STATES = ['queued', 'running', 'clean', 'issues', 'failed', 'rejected'];
    /** The words a project's topic type for a change proposal goes by, in the app's languages. */
    const PROPOSAL_TYPE = /change|proposal|ändring|förslag|endring|forslag|ændring|muutos|ehdotus|breyting|tillaga/i;

    /** The attributes that name a person: only IfcPerson has them. */
    const PERSON = /^(FamilyName|GivenName|MiddleNames|PrefixTitles|SuffixTitles)$/;
    /**
     * A computed proposal without the changes of persons' names, which stay in the person's own file (P-1900); `persons` tells how many.
     * @template T @param {T & {changes: any[]}} proposal @returns {T & {changes: any[], persons: number}}
     */
    function withoutNames(proposal) {
      const changes = proposal.changes.filter((c) => !PERSON.test(String(c.attribute)) && !/(^|\.)ThePerson$/.test(String(c.path || '')));
      return Object.assign({}, proposal, { changes, persons: proposal.changes.length - changes.length });
    }

    /**
     * The topic's title and description in a dialog, with the lines that tell what goes and what does not.
     * @param {{title: string, description: string, hint: string, lines?: string[], help?: string, errors?: {title?: string, description?: string, note?: string}|null}} options `errors` are told by the fields, `note` at the top
     * @returns {Promise<{title: string, description: string}|null>} null when the person cancels
     */
    async function askWords(options) {
      const title = /** @type {any} */ (h('dm-input', { label: t('ai.change.propose.topic'), 'data-ai-propose-title': '' }));
      title.value = options.title;
      const description = /** @type {any} */ (h('dm-input', { label: t('ai.change.propose.description'), rows: '6', 'data-ai-propose-description': '' }));
      description.value = options.description;
      if (options.errors) { title.error = options.errors.title; description.error = options.errors.description; }
      const ok = await overlays.dialog.open({
        title: t('ai.change.propose.title'), help: options.help,
        body: h('div', { class: 'dm-stack-sm' }, options.errors && options.errors.note ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-ai-propose-note': '', text: options.errors.note }) : null, h('p', { class: 'dm-help', text: options.hint }), (options.lines || []).map((line) => h('p', { class: 'dm-help dm-small', text: line })), title, description),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('ai.change.propose.send'), variant: 'primary', value: true, primary: true }],
      });
      return ok === true ? { title: String(title.value || '').trim(), description: String(description.value || '') } : null;
    }

    /**
     * The words by the field when the server refused the topic's title or description (a 400 with `field`, Dataregium's F290 a), or at the
     * top when it does not know the version the change set is built on (`base`), for the dialog to come again with; null for anything
     * else. The server's own words are never shown there.
     * @param {any} err @returns {{title?: string, description?: string, note?: string}|null}
     */
    function refusedWords(err) {
      if (!err || err.status !== 400) return null;
      return err.field === 'title' ? { title: t('cde.field.title') } : err.field === 'description' ? { description: t('cde.field.text') } : err.field === 'base' ? { note: t('cde.field.base') } : null;
    }

    /**
     * The server's report of a trial, as it is shown: Dataregium's F204 a tells one of a whole file (kind file, nothing applied) from one of a
     * change set, on a commit of its own. @param {any} report @param {boolean} [file] whether the proposal is a whole file
     */
    function trialOf(report, file) {
      const r = report || {}; const source = D.require('data/ifc-validation').sourcesOf(report);
      return { state: TRIAL_STATES.includes(r.state) ? r.state : 'failed', kind: r.kind === 'file' || file ? 'file' : 'change_set', commit: typeof r.commit === 'string' ? r.commit : null, id: opencde.trialId(report), rejected: rejectedText(report), quick: quickOf(report), applied: Number(r.applied) || 0, count: Number(r.change_count) || 0, issues: Number(r.issue_count) || 0, errors: Number(r.error_count) || 0, error: r.error || '', list: (Array.isArray(r.issues) ? r.issues : []).map((/** @type {any} */ f) => (source(f) ? Object.assign({}, f, { said_by: source(f) }) : f)),
        // Dataregium 3.0.0: the teams whose part the change set touches; one team's part is approved by its responsible.
        teams: Array.isArray(r.teams) ? r.teams.map((/** @type {any} */ x) => ({ id: String(x.team_id || ''), name: String(x.name || x.team_id || '') })) : [], teamsError: String(r.teams_error || '') };
    }
    /** Who said no to a proposal, when, why and in which words; '' for one that is not rejected (P-2437). @param {any} report */
    function rejectedText(report) {
      const r = report || {}; if (r.state !== 'rejected') return '';
      const key = 'proposals.reason.' + String(r.reason || ''); const why = i18n.has(key) ? t(key) : String(r.reason || '–');
      const said = t('proposals.rejected.by', { who: String(r.rejected_by || '–'), when: r.rejected_at ? i18n.formatDateTime(r.rejected_at) : '–', why });
      return r.comment ? `${said} ${t('proposals.rejected.comment', { comment: String(r.comment) })}` : said;
    }
    /** How many findings of the quick word are shown, and its reasons for saying nothing that have words here. */
    const QUICK_SHOWN = 10; const QUICK_WHY = ['form', 'twice', 'schema', 'guid', 'dangling', 'many', 'unread'];
    /**
     * The server's quick word on a change while the whole model is tried, or when that could not be done (Dataregium 0.1.1, P-2651): what the
     * change itself broke. It clears nothing, so it is read only of a trial that is running or failed. ok is null when the server cannot say.
     * @param {any} report @returns {{ok: boolean|null, errors: number, findings: any[], why: string}|null}
     */
    function quickOf(report) {
      const r = report || {}; const q = r.quick; if (!q || typeof q !== 'object' || Array.isArray(q) || (r.state !== 'running' && r.state !== 'failed')) return null;
      const said = (/** @type {any} */ x, /** @type {number} */ most) => (x === null || x === undefined ? '' : String(x).slice(0, most));
      const findings = (Array.isArray(q.findings) ? q.findings : []).filter((/** @type {any} */ f) => f && typeof f === 'object').slice(0, 50).map((/** @type {any} */ f) => ({ level: said(f.level, 20), ifc_class: said(f.ifc_class, 80), id: said(f.id, 20), attribute: said(f.attribute, 80), message: said(f.message, 1000).trim() }));
      const errors = Math.max(Number(q.errors) || 0, findings.filter((/** @type {any} */ f) => f.level === 'error').length);
      // A yes beside errors is no yes.
      return { ok: q.ok === false || errors ? false : q.ok === true ? true : null, errors, findings, why: said(q.why, 300).trim() };
    }
    /** The quick word under the trial's line, always as help and never as an approval. @param {any} trial @returns {HTMLElement|null} */
    function quickView(trial) {
      const q = trial && trial.quick; if (!q) return null;
      const key = q.ok === true ? 'ok' : q.ok === false ? 'broken' : 'unknown'; const over = trial.state === 'failed';
      const why = q.ok !== null ? '' : QUICK_WHY.includes(q.why) ? t('ai.change.quick.why.' + q.why) : q.why;
      const first = t(key === 'unknown' && why ? 'ai.change.quick.unknown.why' : 'ai.change.quick.' + key, { n: q.errors, why });
      const line = (/** @type {any} */ f) => { const of = [f.ifc_class, f.id ? '#' + f.id : '', f.attribute].filter(Boolean).join(' '); return `${of}${of && f.message ? ': ' : ''}${f.message}`; };
      const more = Math.max(q.errors, q.findings.length) - Math.min(q.findings.length, QUICK_SHOWN);
      return h('div', { class: 'dm-stack-xs', 'data-ai-quick': key },
        h('p', { class: 'dm-help dm-xs', text: `${first} ${t(over ? 'ai.change.quick.over' : 'ai.change.quick.going')}` }),
        q.findings.length ? h('ul', { class: 'dm-list dm-xs dm-wrap-anywhere', 'data-ai-quick-findings': String(q.findings.length) }, q.findings.slice(0, QUICK_SHOWN).map((/** @type {any} */ f) => h('li', { class: 'dm-xs', text: line(f) }))) : null,
        q.findings.length && more > 0 ? h('p', { class: 'dm-help dm-xs', 'data-ai-quick-more': String(more), text: t('ai.change.quick.more', { n: more }) }) : null);
    }
    /** The server's word for a person's own proposal in a project where another person approves (`approval_by_another`, Dataregium's F337 b). */
    const OWN = 'own_proposal';
    /** A finding of a trial as a line, with what it comes from (`said_by`, trialOf). @param {any} f */
    const issueLine = (f) => h('li', { class: 'dm-xs', text: `${f.kind || ''}${f.rule ? ' ' + f.rule : ''}${f.step_id ? ' #' + f.step_id : ''}: ${f.message || ''}${f.said_by ? ` (${f.said_by})` : ''}` });

    /** The server's trial in words; a whole file has nothing applied, so its trial tells only the findings. @param {any} trial */
    const trialText = (trial) => {
      if (trial.state === 'rejected') return trial.rejected;
      const state = trial.state === 'running' ? 'queued' : trial.state;
      const key = trial.kind === 'file' && (state === 'clean' || state === 'issues') ? 'ai.change.trial.file.' + state : 'ai.change.trial.' + state;
      return t(key, { applied: i18n.formatNumber(trial.applied || 0), n: i18n.formatNumber(trial.count || 0), issues: i18n.formatNumber(trial.issues || 0), errors: i18n.formatNumber(trial.errors || 0), error: trial.error || '' });
    };

    /**
     * @param {{state: any, log: (msg: string, kind?: string) => void, fail: (err: any) => void, render: () => void, busy?: () => boolean, datasetId?: string, dataset?: () => any, adopted?: (meta: any) => any}} host
     *   `state` holds `cde` (the dataset's source.cde), `proposed`, `approvingServer` and `error`; `busy` stops the buttons while the
     *   host works; `dataset` gives the dataset whose records name
     *   the collisions where there is no `datasetId`; with `datasetId` an approved proposal offers its version as the dataset's model, and `adopted` is told after
     */
    function create(host) {
      const s = host.state;
      const render = () => host.render();
      const busy = () => !!(host.busy && host.busy());
      const projectOf = (cde) => cde.projectName || cde.projectId;

      /**
       * The change set as a proposal on the dataset's server, signed in first when the source is not: a BCF topic of the project's type
       * for proposals with the change set as its snippet, the base version, the signed-in user and how it was made as its provenance.
       * The model is neither changed nor published. Sets `state.proposed` and starts polling the trial; throws what fails, with the
       * server's status (403 when the role editor is missing).
       * @param {any} connector
       * @param {{title: string, description: string, changes: any[], aiModel?: string|null, toolCall?: string|null, ops?: any[], madeBy?: string[]|null, changesetId?: string|null, unnamed?: boolean}} options
       *   madeBy: who made each of `ops`, sent when the server takes it; unnamed: whether a step's person was left out of what goes
       */
      /** Signed in first when the source is not, and the project's topic type for proposals. */
      async function ready(connector) {
        await signIn.ensure(connector.id, { opencde, connector });
        const ext = (await opencde.extensions(connector, s.cde.projectId).catch(() => null)) || {};
        const types = Array.isArray(ext.topic_type) ? ext.topic_type : [];
        return types.find((x) => PROPOSAL_TYPE.test(String(x))) || types[0] || null;
      }
      async function send(connector, options) {
        const cde = s.cde;
        const topicType = await ready(connector);
        const me = await opencde.currentUser(connector).catch(() => null);
        const changeSet = {
          base: { document_id: String(cde.documentId || ''), version_index: Number(cde.versionIndex) || 1 },
          provenance: { user: String((me && (me.name || me.id)) || 'Dataspatium'), ai_model: options.aiModel || null, tool_call: options.toolCall ? String(options.toolCall).slice(0, 200) : null, created_at: new Date().toISOString() },
          changes: options.changes,
        };
        const out = await opencde.proposeChanges(connector, cde.projectId, { title: options.title, description: options.description, topicType, changeSet, ops: options.ops, madeBy: options.madeBy, changesetId: options.changesetId || null });
        if (!out) throw new Error(t('ai.change.propose.unsupported'));
        s.proposed = { guid: out.topic.guid, title: options.title, trial: out.tried ? { state: 'queued' } : null, approveUrl: out.approveUrl || null, approved: null,
          proposalUrl: out.proposalUrl || null, schemaUrl: out.schemaUrl, changeSet: out.changeSet || changeSet, details: null, picks: [], unnamed: !!options.unnamed };
        const msg = t('ai.change.propose.done', { title: s.proposed.title, project: projectOf(cde) });
        host.log(msg, 'ok'); overlays.toast.show(msg, { kind: 'ok', timeout: 8000 });
        if (out.tried) trial(connector, out.proposalUrl, s.proposed);
        return s.proposed;
      }
      /**
       * A whole IFC file as the proposal (decision F124 a, Dataregium's F204 a), when the change set cannot express what changed: the
       * file, already through the review, goes as the topic's own snippet on the base version, with how it was made in the query; the
       * server tries it and a manager approves it as a change set. Sets `state.proposed` (kind 'file') and starts polling the trial.
       * @param {any} connector
       * @param {{title: string, description: string, bytes: Uint8Array, fileName?: string, aiModel?: string|null, toolCall?: string|null}} options
       */
      async function sendFile(connector, options) {
        const cde = s.cde;
        const topicType = await ready(connector);
        const base = { document_id: String(cde.documentId || ''), version_index: Number(cde.versionIndex) || 1 };
        const out = await opencde.proposeFile(connector, cde.projectId, { title: options.title, description: options.description, topicType, bytes: options.bytes, fileName: options.fileName, base, aiModel: options.aiModel || null, toolCall: options.toolCall || null });
        if (!out) throw new Error(t('ai.change.propose.file.unsupported'));
        s.proposed = { kind: 'file', guid: out.topic.guid, title: options.title, fileName: out.fileName, trial: out.tried ? { state: 'queued', kind: 'file' } : null, approveUrl: out.approveUrl || null, approved: null,
          proposalUrl: out.proposalUrl || null, changeSet: null, details: null, picks: [] };
        const msg = t('ai.change.propose.file.done', { title: s.proposed.title, project: projectOf(cde) });
        host.log(msg, 'ok'); overlays.toast.show(msg, { kind: 'ok', timeout: 8000 });
        if (out.tried) trial(connector, out.proposalUrl, s.proposed);
        return s.proposed;
      }
      /**
       * A proposal that is on the server already, made by a run there (ui/share/server-run): from here it is as one sent from here. The change
       * set, which decides collisions, is read back from the issue when it is not at hand.
       * @param {any} connector @param {{guid: string, title: string, sent: string, changeSet?: any, unnamed?: boolean}} made
       */
      async function take(connector, made) {
        const cde = s.cde; const caps = await opencde.capabilities(connector); const encode = encodeURIComponent;
        const path = (/** @type {string} */ field, /** @type {string} */ end) => { const raw = ((caps.extensions || {}).ifc_changes || {})[field]; return String(raw || `/bcf/3.0/projects/{project_id}/topics/{topic_guid}/ifc-proposal${end}`).replace('{project_id}', encode(cde.projectId)).replace('{topic_guid}', encode(made.guid)); };
        const changeSet = made.changeSet || await opencde.api(connector, `${opencde.bcfBase(connector)}/projects/${encode(cde.projectId)}/topics/${encode(made.guid)}/snippet`).catch((err) => { D.log('cde', 'the change set was not read back', err); return null; });
        s.proposed = { guid: made.guid, title: made.title, sent: made.sent, trial: { state: 'queued' }, approveUrl: path('approve_url', '/approve'), approved: null, proposalUrl: path('proposal_url', ''), schemaUrl: changeSet ? changeSet.schema : null, changeSet, details: null, picks: [], unnamed: !!made.unnamed };
        await trial(connector, s.proposed.proposalUrl, s.proposed);
      }
      /** The server's trial of the proposal, polled until it is final; its failure is a line under the topic, not an error. */
      async function trial(connector, proposalUrl, mine) {
        try {
          const report = await opencde.proposalTrial(connector, proposalUrl, { onStatus: (state, now) => { if (s.proposed === mine) { mine.trial = { state, kind: mine.kind || 'change_set', quick: quickOf(now) }; render(); } } });
          if (s.proposed !== mine) return;
          mine.trial = trialOf(report, mine.kind === 'file'); const state = mine.trial.state;
          host.log(trialText(mine.trial), state === 'clean' ? 'ok' : 'warn');
          mine.approvers = approversOf(report);
          // Who may approve is known before the press (G712): the server's own word, else a manager, but for a change to one team's part,
          // which its responsible approves and the server does not name.
          if (state === 'clean' && mine.approveUrl) mine.mayApprove = report && typeof report.may_approve === 'boolean' ? report.may_approve : mine.trial.teams.length === 1 && !mine.trial.teamsError ? true : await opencde.manages(connector, s.cde && s.cde.projectId).catch(() => true);
        } catch (err) { if (s.proposed === mine) mine.trial = { state: 'failed', error: String((err && err.message) || err), list: [] }; }
        render();
      }
      /** The records of the model here by their ids, which name the collisions; null when it cannot be read. */
      async function labelsOf(mine) {
        const own = host.dataset ? host.dataset() : null; const id = host.datasetId || (own && own.id); if (!id) return null;
        const rows = mine.details || mine.conflicts.map((k) => thingWords.rowOf(String(k)));
        try { return await thingWords.readLabels((await D.require('data/model').original(id)).bytes, rows); } catch (err) { D.log('cde', err); return null; }
      }
      /**
       * The trial read once more when it came without its id, which the server asks for at the approval (P-3193). Nothing is approved
       * here: the person reads what is there now and presses again, or is told that it cannot be approved yet.
       * @param {any} connector @param {any} mine
       */
      async function readAnew(connector, mine) {
        s.approvingServer = true; s.error = ''; mine.trial = { state: 'queued' }; render();
        await trial(connector, mine.proposalUrl || mine.approveUrl.replace(/\/approve$/, ''), mine);
        if (s.proposed === mine && mine.trial.state === 'clean') s.error = t(mine.trial.id ? 'proposals.err.reread' : 'proposals.err.noid');
        s.approvingServer = false; render();
      }
      /** A manager makes a clean proposal the document's next version on the server; the local model is not touched. */
      async function approve(options = {}) {
        const mine = s.proposed;
        const cde = s.cde;
        // Nor when the server has said that this person may not: who may stands in the button's place, and nothing is asked in vain.
        if (!mine || !cde || !mine.approveUrl || !mine.trial || mine.trial.state !== 'clean' || mine.mayApprove === false || mine.approved || s.approvingServer || busy()) return;
        const connector = await connectors.get(cde.connectorId);
        if (!connector) return;
        if (!mine.trial.id) { await readAnew(connector, mine); return; }
        const project = projectOf(cde);
        if (!options.confirmed && !(await overlays.dialog.confirm(...D.require('ui/careful').of('ai.approve.server', { title: mine.title, project })))) return;
        s.approvingServer = true; s.error = ''; render();
        try {
          const version = await opencde.approveProposal(connector, mine.approveUrl, mine.trial.id);
          if (s.proposed === mine) {
            mine.conflicts = null;
            mine.approved = { index: Number(version && version.version_index) || 0, number: String((version && (version.version_number || version.version_index)) || ''), title: String((version && version.title) || ''), version: version || null };
            const msg = t('ai.change.approve.server.done', { n: mine.approved.number, title: mine.approved.title || mine.title, project });
            host.log(msg, 'ok'); overlays.toast.show(msg, { kind: 'ok', timeout: 8000 });
          }
        } catch (err) {
          host.fail(err);
          // A change that touches one team's part is the team's responsible's to approve, not a manager's (403).
          if (s.proposed === mine && err && err.status === 403) {
            const teams = (mine.trial && mine.trial.teams) || []; const one = teams.length === 1 && !(mine.trial && mine.trial.teamsError);
            D.log('cde', err); mine.mayApprove = false; mine.refused = one; s.error = ''; if (isOwn(err)) mine.approvers = ownOf(mine.approvers);
          }
          if (s.proposed === mine && err && err.status === 412 && Array.isArray(err.conflicts)) {
            // The document moved on and the changes collide with what came between: the keys, or everything after a whole file.
            mine.conflicts = err.conflicts; mine.labels = await labelsOf(mine);
            // With the three values per key the person decides each collision here; the merge itself stays on the server (OB-19 d).
            mine.details = !err.conflicts.includes('*') && Array.isArray(err.conflictDetails) && err.conflictDetails.length ? err.conflictDetails : null;
            mine.picks = (mine.details || []).map(() => 'ours');
            // A whole file has no changes to keep or give up one by one: the collisions are shown, and the file is made again.
            s.error = err.conflicts.includes('*') ? t('ai.change.approve.server.conflict.all')
              : mine.details && mine.kind === 'file' ? t('ai.change.approve.server.conflict.file', { k: i18n.formatNumber(mine.details.length) })
              : mine.details ? t('ai.change.approve.server.conflict.choose', { k: i18n.formatNumber(mine.details.length) })
                : t('ai.change.approve.server.conflict', { k: i18n.formatNumber(err.conflicts.length), keys: err.conflicts.map((k) => nameOf(thingWords.rowOf(String(k)), mine)).join(', ') });
          } else if (s.proposed === mine && err && err.status === 409 && mine.approveUrl && mine.trial) {
            // The trial on the latest version was not clean: the server's findings replace the old verdict.
            // With the field proposal_id someone has proposed the change again: what is there now is read before anything is approved.
            if (err.field === 'proposal_id') s.error = t('proposals.err.changed');
            mine.trial = { state: 'queued' };
            trial(connector, mine.approveUrl.replace(/\/approve$/, ''), mine);
          }
        }
        s.approvingServer = false; render();
      }
      /**
       * The approved version becomes the dataset's model (api/families/opencde adoptStored, an undoable step), so that the person goes
       * on working on what the server keeps, without fetching a copy beside it; the dataset then points at that version.
       */
      async function adopt() {
        const mine = s.proposed;
        const cde = s.cde;
        if (!mine || !mine.approved || !mine.approved.index || !cde || !host.datasetId || s.approvingServer || busy()) return;
        const connector = await connectors.get(cde.connectorId);
        if (!connector) return;
        s.approvingServer = true; s.error = ''; render();
        try {
          const version = Object.assign({}, mine.approved.version || {}, { document_id: String((mine.approved.version && mine.approved.version.document_id) || cde.documentId), version_index: mine.approved.index });
          const meta = await opencde.adoptStored(connector, host.datasetId, version);
          if (meta && meta.source && meta.source.cde) s.cde = meta.source.cde;
          mine.adopted = true;
          const said = [mine.unnamed ? t('ai.change.adopted.unnamed') : '', (meta && meta.ownNames) || ''].filter(Boolean).join(' ');
          const msg = [t('ai.change.adopted.server', { n: mine.approved.number }), said].filter(Boolean).join(' ');
          host.log(msg, 'ok'); if (said) overlays.toast.show(msg, { kind: 'ok', timeout: 12000 });
          if (host.adopted) await host.adopted(meta);
        } catch (err) { host.fail(err); }
        s.approvingServer = false; render();
      }
      /**
       * The collisions decided: a change kept takes the latest version's value as its old one, a change given up leaves the proposal;
       * the proposal goes again against the latest version and the server tries it anew before it can be approved.
       * @param {string[]} [choices] 'ours' or 'theirs' per collision, in the server's order; the view's picks otherwise
       */
      async function resolve(choices) {
        const mine = s.proposed;
        const cde = s.cde;
        if (!mine || !cde || !mine.details || !mine.changeSet || s.approvingServer || busy()) return;
        const picks = mine.details.map((d, i) => ((choices && choices[i]) || mine.picks[i] || 'ours'));
        s.approvingServer = true; s.error = ''; render();
        try {
          const connector = await connectors.get(cde.connectorId);
          if (!connector) throw new Error(t('cde.err.noconnector', { host: cde.host }));
          const versions = await opencde.documentVersions(connector, [cde.documentId]);
          const latest = versions.filter((v) => !v.document_id || v.document_id === cde.documentId).reduce((n, v) => Math.max(n, Number(v.version_index) || 0), 0);
          const { changes, keepTheirs, kept, dropped } = decideConflicts(mine.changeSet, mine.details, picks);
          const hasOps = Array.isArray(mine.changeSet.ops) && mine.changeSet.ops.length > 0;
          if (!changes.length && !hasOps) throw new Error(t('ai.change.conflict.empty'));
          const changeSet = Object.assign({}, mine.changeSet, { base: Object.assign({}, mine.changeSet.base, { version_index: latest || mine.changeSet.base.version_index }), changes },
            hasOps ? { keep_theirs: Array.from(new Set((mine.changeSet.keep_theirs || []).concat(keepTheirs))) } : {});
          await opencde.putChangeSet(connector, cde.projectId, mine.guid, mine.schemaUrl, changeSet);
          mine.changeSet = changeSet; mine.details = null; mine.picks = []; mine.conflicts = null;
          host.log(t('ai.change.conflict.resent', { n: String(changeSet.base.version_index), kept: i18n.formatNumber(kept), dropped: i18n.formatNumber(dropped) }), 'ok');
          if (mine.proposalUrl) { mine.trial = { state: 'queued' }; trial(connector, mine.proposalUrl, mine); }
        } catch (err) { host.fail(err); }
        s.approvingServer = false; render();
      }
      function conflictsView(mine) {
        if (mine.kind === 'file') {
          return h('div', { class: 'dm-stack-sm', 'data-ai-conflicts': String(mine.details.length), 'data-ai-conflicts-file': '' },
            h('strong', { class: 'dm-small', text: t('ai.change.conflict.title') }),
            h('ul', { class: 'dm-list dm-xs' }, mine.details.map((d, i) => h('li', { class: 'dm-small', 'data-ai-conflict': String(i), 'data-tip': d.key ? String(d.key) : null, text: conflictLine(d, mine) }))),
            h('p', { class: 'dm-help dm-xs', text: t('ai.change.conflict.file') }));
        }
        return h('div', { class: 'dm-stack-sm', 'data-ai-conflicts': String(mine.details.length) },
          h('strong', { class: 'dm-small', text: t('ai.change.conflict.title') }),
          mine.details.map((d, i) => {
            const pick = /** @type {any} */ (h('dm-select', { label: t('ai.change.conflict.choice'), 'data-ai-conflict-pick': String(i) }));
            pick.options = [{ value: 'ours', label: t('ai.change.conflict.ours') }, { value: 'theirs', label: t('ai.change.conflict.theirs') }];
            pick.value = mine.picks[i] || 'ours';
            pick.addEventListener('change', () => { mine.picks[i] = pick.value === 'theirs' ? 'theirs' : 'ours'; });
            return h('div', { class: 'dm-row-wrap', 'data-ai-conflict': String(i) },
              h('span', { class: 'dm-small dm-grow', 'data-tip': d.key ? String(d.key) : null, text: conflictLine(d, mine) }), pick,
              wholeConflict(d) ? h('span', { class: 'dm-help dm-xs', 'data-ai-conflict-whole': String(i), text: t('ai.change.conflict.whole') }) : null);
          }),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('ai.change.conflict.resend'), icon: 'refresh-cw', size: 'sm', loading: s.approvingServer, disabled: busy(), title: t('ai.change.conflict.resend.hint'), 'data-ai-conflict-resend': '', onClick: () => resolve() })));
      }
      /** The sent proposal under its topic: the trial, the teams, the findings, the approval and the collisions. @returns {Array<HTMLElement|null>} */
      function view() {
        const p = s.proposed;
        if (!p) return [];
        const tr = p.trial;
        return [
          h('p', { class: 'dm-small', 'data-ai-proposed': p.guid, 'data-ai-proposed-kind': p.kind || 'change_set', text: p.kind === 'file' ? t('ai.change.proposed.file', { title: p.title, file: p.fileName || '' }) : t('ai.change.proposed', { title: p.title }) }),
          tr ? h('p', { class: tr.state === 'issues' || tr.state === 'failed' || tr.state === 'rejected' ? 'dm-error dm-small' : 'dm-help dm-xs', 'data-ai-trial': tr.state, text: trialText(tr) }) : null,
          quickView(tr),
          tr && (tr.teams || []).length && !(tr.teams.length === 1 && p.approvers && p.approvers.own) ? h('p', { class: 'dm-help dm-xs', 'data-ai-trial-teams': String(tr.teams.length), text: t(tr.teams.length === 1 ? 'ai.change.trial.team' : 'ai.change.trial.teams', { names: i18n.listOf(tr.teams.map((x) => x.name)) }) }) : null,
          tr && tr.teamsError ? h('p', { class: 'dm-help dm-xs', 'data-ai-trial-teams-error': '', text: t('ai.change.trial.teams.error', { error: tr.teamsError }) }) : null,
          tr && (tr.list || []).length ? h('ul', { class: 'dm-list dm-xs', 'data-ai-trial-issues': '' }, tr.list.map(issueLine)) : null,
          tr && tr.state === 'clean' && p.approveUrl && !p.approved && p.mayApprove === false ? h('p', { class: 'dm-help dm-small', role: 'status', 'data-ai-approve-who': '', text: whoText(p.approvers || ((tr.teams || []).length === 1 && !tr.teamsError ? { role: 'team_responsible', team: tr.teams[0].name, username: '' } : null)) }) : null,
          tr && tr.state === 'clean' && p.approveUrl && !p.approved && p.mayApprove !== false ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('ai.change.approve.server'), icon: 'circle-check', size: 'sm', loading: s.approvingServer, disabled: busy(), title: t('ai.change.approve.server.hint'), 'data-ai-approve-server': '', onClick: () => approve() })) : null,
          p.changeSet && p.changeSet.made_by && D.has('ui/bearbeta/change-steps') ? D.require('ui/bearbeta/change-steps').makers(p.changeSet.made_by) : null,
          p.approved ? h('p', { class: 'dm-small', 'data-ai-approved-server': String(p.approved.index), text: t('ai.change.approved.server', { n: p.approved.number }) }) : null,
          p.approved && host.datasetId && !p.adopted && p.unnamed ? h('p', { class: 'dm-help dm-xs', 'data-ai-adopt-unnamed': '', text: t('ai.change.adopted.unnamed') }) : null,
          p.approved && host.datasetId && !p.adopted ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('ai.change.adopt.server', { n: p.approved.number }), icon: 'download', size: 'sm', variant: 'primary', loading: s.approvingServer, disabled: busy(), title: t('ai.change.adopt.server.hint'), 'data-ai-adopt-server': String(p.approved.index), onClick: () => adopt() })) : null,
          p.details ? conflictsView(p)
            : p.conflicts ? h('ul', { class: 'dm-list dm-xs', 'data-ai-approve-conflicts': String(p.conflicts.length) }, p.conflicts.map((k) => h('li', { class: 'dm-xs', 'data-tip': String(k), text: nameOf(thingWords.rowOf(String(k)), p) }))) : null,
          // A proposal from before the changes in view, or one already approved, can be put away; it stays on the server.
          p.past || p.approved ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('ai.change.proposed.close'), icon: 'x', size: 'sm', variant: 'ghost', disabled: busy() || s.approvingServer,
            title: t('ai.change.proposed.close.hint'), 'data-ai-proposed-close': '', onClick: () => { if (s.proposed === p) { s.proposed = null; host.render(); } } })) : null,
        ];
      }
      /** What is kept of the proposal beside the draft of its steps, so that it is known again when the model is opened anew (G740). `sent`: the steps it was made of. @param {boolean} [mark] only what tells whether it has changed */
      function kept(mark) {
        const p = s.proposed; if (!p || p.adopted) return null;
        const small = (/** @type {any} */ v) => (v ? Object.assign({}, v, v.list ? { list: v.list.slice(0, 10) } : {}, v.quick ? { quick: Object.assign({}, v.quick, { findings: v.quick.findings.slice(0, QUICK_SHOWN) }) } : {}) : null);
        return { kind: p.kind || 'change_set', guid: p.guid, title: p.title, fileName: p.fileName || null, sent: p.sent || '', approveUrl: p.approveUrl || null, proposalUrl: p.proposalUrl || null, schemaUrl: p.schemaUrl || null, trial: small(p.trial), mayApprove: p.mayApprove, approvers: p.approvers || null, approved: p.approved || null,
          changeSet: !mark ? p.changeSet || null : p.changeSet && p.changeSet.base ? p.changeSet.base.version_index : null };
      }
      /** The proposal of a draft again, as sent earlier; a trial that was still going is asked for anew when the server is signed in to. @param {any} was from `kept` */
      async function restore(was) {
        const mine = s.proposed = Object.assign({ details: null, picks: [] }, was, { past: true });
        const own = s.cde || (host.datasetId && ((await D.require('data/datasets').get(host.datasetId)) || {}).source || {}).cde || null;
        if (!own || !mine.proposalUrl || !mine.trial || !['queued', 'running'].includes(mine.trial.state)) return;
        const connector = await connectors.get(own.connectorId);
        if (connector && opencde.signedIn(connector) && s.proposed === mine) await trial(connector, mine.proposalUrl, mine);
      }
      return { kept, restore, send, sendFile, take, trial, approve, adopt, resolve, view };
    }

    /** What a collision is about: the thing's name and the attribute's word, or the key when the record is not known. */
    const nameOf = (d, mine) => thingWords.conflictName(d, thingWords.labelOf(d, mine.labels, mine.details || []), thingWords.thingOn(d, mine.labels));
    /** A value of the change set's form in words, for the collisions. */
    function conflictValue(v) {
      if (v === null || v === undefined) return '–';
      if (Array.isArray(v)) { const text = v.map(conflictValue).join(', '); return text; }
      if (typeof v === 'object') {
        if (v.value !== undefined) return String(v.value);
        if (v.enum !== undefined) return '.' + v.enum + '.';
        if (v.guid !== undefined) return String(v.guid) + (v.path ? '/' + v.path : '');
        if (v.step_id !== undefined) return '#' + v.step_id;
        return JSON.stringify(v);
      }
      return String(v);
    }
    /** The merge's kinds of conflict as Dataregium gives them in `reason` (0.7.5, SA-445). */
    const REASONS = ['attribute_conflict', 'class_changed', 'entity_deleted_and_modified', 'required_entity_deleted', 'duplicate_global_id', 'same-tie'];
    /**
     * Why a row is a collision, as a sentence: which side deleted what the other changed or still refers to, an attribute both
     * changed, a class changed, a GlobalId two would share, or an object the merged file would tie twice. '' without a reason we know.
     * @param {any} d an entry of conflict_details @param {string|number} [latest] the latest version's number
     */
    function reasonOf(d, latest) {
      const reason = d && REASONS.includes(d.reason) ? d.reason : '';
      if (!reason) return '';
      const n = String(latest || d.version_index || '?');
      if (reason !== 'entity_deleted_and_modified' && reason !== 'required_entity_deleted') return t('cde.conflict.reason.' + reason, { latest: n });
      const gone = (v) => v === null || v === undefined;
      const side = gone(d.ours) && !gone(d.theirs) ? 'ours' : gone(d.theirs) && !gone(d.ours) ? 'theirs' : 'either';
      return t(`cde.conflict.reason.${reason}.${side}`, { latest: n });
    }
    /**
     * The deleting side's instances that would share the changed one's GlobalId if it were kept (`duplicate_if_kept`), as a sentence;
     * '' without any. @param {any} d an entry of conflict_details @param {string|number} [latest] the latest version's number
     */
    function twinsOf(d, latest) {
      const twins = d && Array.isArray(d.duplicate_if_kept) ? d.duplicate_if_kept.filter((x) => x && x.step_id !== undefined) : [];
      if (!twins.length) return '';
      return t('cde.merge.duplicate.kept', { guid: String(twins[0].guid || ''), ids: twins.map((x) => '#' + x.step_id).join(', '), who: t(twins[0].side === 'ours' ? 'cde.merge.side.ours' : 'cde.merge.side.theirs', { latest: String(latest || d.version_index || '–') }) });
    }
    /**
     * A collision of the server in words: the thing and its attribute with base's, the latest version's and the proposal's value, and under Dataregium's
     * ifc3way engine (SA-257) the deleting side's instances the changed one would share its GlobalId with if it were kept.
     * @param {any} d an entry of conflict_details @param {any} mine the proposal, with the names of its records
     */
    function conflictLine(d, mine) {
      const v = thingWords.valuesOf(d, thingWords.labelOf(d, mine.labels, mine.details || [])) || { base: conflictValue(d.base), theirs: conflictValue(d.theirs), ours: conflictValue(d.ours) };
      return thingWords.sentences(t('ai.change.conflict.line', { key: nameOf(d, mine), ...v, n: String(d.version_index || '–') }), [twinsOf(d), reasonOf(d)]);
    }
    /**
     * A collision on a whole instance (Dataregium's `#<step>` without an attribute): it was deleted or changed class in the latest
     * version, so it cannot be given up with keep_theirs; the change set goes again on the latest version.
     * @param {any} d an entry of conflict_details
     */
    function wholeConflict(d) {
      return !d.attribute && !String(d.key || '').includes('.');
    }
    /**
     * The person's choices on the collisions applied to the change set. Each collision finds its change by its place in `changes`
     * (Dataregium's change_index), else by the change's address: the STEP id when both have one, else the GlobalId and path, else
     * the instance's own GlobalId. A change kept takes the latest version's value as its old one, a change given up leaves the
     * proposal (for a whole instance every change of it), and the keys given up that are not whole instances go to keep_theirs for
     * the operations.
     * @param {{changes: any[]}} changeSet @param {any[]} details conflict_details @param {string[]} picks 'ours' or 'theirs' per detail
     * @returns {{changes: any[], keepTheirs: string[], kept: number, dropped: number}}
     */
    function decideConflicts(changeSet, details, picks) {
      const list = changeSet.changes || [];
      const address = (c) => JSON.stringify([c.guid || null, c.path || null, c.step_id === undefined || c.step_id === null ? null : Number(c.step_id)]);
      const same = (c, d) => c.attribute === d.attribute && (!d.op || c.op === d.op) && (
        c.step_id !== undefined && c.step_id !== null && d.step_id !== undefined && d.step_id !== null ? Number(c.step_id) === Number(d.step_id)
          : c.path ? !!c.guid && c.guid === d.guid && c.path === d.path
            : !!c.guid && c.guid === d.guid && !d.path);
      const changeOf = (d) => (Number.isInteger(d.change_index) && d.change_index >= 0 && d.change_index < list.length ? d.change_index : list.findIndex((c) => same(c, d)));
      /** @type {Map<number, number>} */ const decided = new Map();
      const gone = new Set();
      details.forEach((d, i) => {
        const at = changeOf(d);
        if (at < 0) return;
        decided.set(at, i);
        if (wholeConflict(d) && picks[i] === 'theirs') gone.add(address(list[at]));
      });
      let kept = 0; let dropped = 0;
      const changes = [];
      list.forEach((c, at) => {
        if (gone.has(address(c))) { dropped++; return; }
        const i = decided.has(at) ? /** @type {number} */ (decided.get(at)) : -1;
        if (i < 0) { changes.push(c); return; }
        if (picks[i] === 'theirs') { dropped++; return; }
        kept++;
        const d = details[i];
        changes.push(c.op === 'set' && !wholeConflict(d) ? Object.assign({}, c, { old: d.theirs === undefined ? null : d.theirs }) : c);
      });
      const keepTheirs = details.filter((d, i) => picks[i] === 'theirs' && !wholeConflict(d))
        .map((d) => String(d.key || (d.guid ? `${d.guid}${d.path ? '/' + d.path : ''}.${d.attribute}` : `#${d.step_id}.${d.attribute}`)));
      return { changes, keepTheirs, kept, dropped };
    }
    /**
     * Who approves a proposal, as the server's report says it once the trial is over (Dataregium, P-2358): a manager, or the responsible
     * of the one team whose part it touches, by the user name when the person may see it. Null when the report says nothing.
     * `own`: the project has another person than the one who proposed it approve (`may_approve_reason` own_proposal, P-3236), and `none`
     * that nobody else there may (`approvers.available` false, from Dataregium 0.5.8; an older server does not say).
     * @param {any} report @returns {{role: string, team: string, username: string, own?: boolean, none?: boolean}|null}
     */
    function approversOf(report) {
      const own = !!report && report.may_approve === false && report.may_approve_reason === OWN; const a = report && report.approvers;
      if (own) {
        return Object.assign({ role: a && a.role === 'team_responsible' && a.team ? 'team_responsible' : 'manager', team: String((a && a.team) || ''), username: String((a && a.username) || ''), own: true }, a && a.available === false ? { none: true } : {});
      }
      if (!a || (a.role !== 'manager' && !(a.role === 'team_responsible' && a.team))) return null;
      return { role: a.role, team: String(a.team || ''), username: String(a.username || '') };
    }
    /** Whether the server refused an approval since the person proposed the change (403 own_proposal). @param {any} err */
    const isOwn = (err) => !!err && err.status === 403 && err.code === OWN;
    /** What is said then: `known` is what the trial said of who may, when it did. @param {any} [known] */
    const ownOf = (known) => (known && known.own ? known : { role: 'manager', team: '', username: '', own: true });
    /** @param {{role: string, team: string, username: string, own?: boolean, none?: boolean}|null} a approversOf's, a manager when null */
    const whoText = (a) => (a && a.own ? t('ai.change.approve.server.own' + (a.none ? '.none' : a.role === 'team_responsible' ? (a.username ? '.team.user' : '.team') : ''), { team: a.team, user: a.username }) : a && a.role === 'team_responsible' ? t(a.username ? 'ai.change.approve.server.team.user' : 'ai.change.approve.server.team', { team: a.team, user: a.username }) : t('ai.change.approve.server.who'));
    return { rejectedText, approversOf, whoText, isOwn, ownOf, create, withoutNames, askWords, refusedWords, trialOf, quickOf, issueLine, trialText, conflictValue, wholeConflict, decideConflicts, reasonOf, twinsOf };
  });
})();
