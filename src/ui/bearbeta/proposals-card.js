// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The change proposals of a model on its server (decision F43 b, step 5: several people with their own clients feed the same asset
 * information model). A card in the model view for a model fetched from a Dataregium the person is signed in to: the proposals the
 * server holds against the document (capability `ifc_changes.ifc_proposals_url`), newest first, each with its state, author, size and
 * base version, and Approve and Reject for a tried one when the person may (a rejected one says who, when and why, P-2437). A tried proposal, a whole file (Dataregium's F204 a) or a
 * change set, shows what it changes against its base through the server's diff of two sides (its phase 5.5). Nothing is fetched
 * until the person asks; the rows are the server's data and are rendered as text, never as markup.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/proposals-card', ['ui/base', 'ui/basic', 'ui/overlays', 'data/datasets', 'api/connectors', 'api/secrets'], (base, basic, overlays, datasets, connectors, secrets) => {
    /** The OpenCDE family, set by ready() with the group 'cde' (src/boot.js) loaded for a model from a server document. @type {any} */
    let opencde = null;
    const { h, t, i18n, replace } = base;
    const STATES = ['queued', 'running', 'clean', 'issues', 'failed', 'approved', 'rejected'];
    const MAX_ROWS = 200;
    /** The newest rejected ones whose reason is read with the list. */
    const WHY_ROWS = 20;

    /**
     * @param {any} ctx the mode context (shell.log)
     * @param {any} ds the dataset's meta (id, name, source.cde)
     * @param {{own?: (guid: string) => string[]|null}} [options] own: the app's words for a proposal's steps when it holds the change set
     */
    function create(ctx, ds, options = {}) {
      const s = { cde: null, connector: null, rows: null, busy: false, error: '', approving: '', shown: false, sides: false, diffs: {}, diffing: '',
        // What the server takes of a rejection (api/families/opencde rejecting), and who said no to what and why, by topic.
        rejecting: null, rejected: {},
        // The proposals that did not go in because both sides changed the same thing, with the trial it was said of (P-2431).
        clashes: {} };
      const el = h('div', { class: 'dm-stack-sm', 'data-proposals': '' });
      const log = (msg, level) => { if (ctx && ctx.shell && typeof ctx.shell.log === 'function') ctx.shell.log(msg, level); };
      const guidOf = (row) => String((row && row.topic_guid) || '');

      /** Whether the card applies: the model came from a server document and the person is signed in. No network here. */
      async function ready() {
        const meta = await datasets.get(ds.id);
        const cde = meta && meta.source && meta.source.cde;
        if (!cde || !cde.connectorId || !cde.projectId || !cde.documentId) { s.shown = false; render(); return false; }
        const connector = await connectors.get(cde.connectorId);
        if (connector) opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
        if (!connector || !opencde.isOpenCde(connector) || !opencde.signedIn(connector)) { s.shown = false; render(); return false; }
        s.cde = cde; s.connector = connector; s.shown = true; render();
        return true;
      }

      /** The list, on the person's request. */
      async function fetchRows() {
        if (s.busy || !s.shown) return;
        s.busy = true; s.error = ''; render();
        try {
          const rows = await opencde.ifcProposals(s.connector, s.cde.projectId, s.cde.documentId);
          const caps = await opencde.capabilities(s.connector); s.sides = opencde.canSides(caps); s.rejecting = opencde.rejecting(caps);
          if (!rows) { s.rows = null; s.error = t('proposals.unsupported'); }
          else { await whyOf(rows); s.rows = rows.slice(0, MAX_ROWS); log(t('proposals.log.fetched', { n: i18n.formatNumber(s.rows.length), server: s.connector.name }), 'ok'); }
        } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; render();
      }

      /** The reasons of the rejected ones, which the list does not carry; one that cannot be read is shown without. @param {any[]} rows */
      async function whyOf(rows) {
        await Promise.all(rows.filter((x) => stateOf(x) === 'rejected').slice(0, WHY_ROWS).map(async (row) => {
          try { s.rejected[guidOf(row)] = words().rejectedText(await readTrial(row)); } catch (err) { D.log('proposals', 'why it was rejected was not read', err); }
        }));
      }
      /** The reason and a comment, asked for; null when the person lets it be. @param {any} row @param {{reasons: string[], most: number}} can */
      async function askWhy(row, can) {
        const reason = basic.select(t('proposals.reject.reason'), can.reasons.map((x) => ({ value: x, label: t('proposals.reason.' + x) })), can.reasons[0], () => {}, { 'data-reject-reason': '' });
        const comment = /** @type {any} */ (h('dm-input', { label: t('proposals.reject.comment'), rows: '3', maxlength: String(can.most), help: t('proposals.reject.comment.help'), 'data-reject-comment': '' }));
        const go = await overlays.dialog.open({ title: t('proposals.reject.title'), body: h('div', { class: 'dm-stack', 'data-proposal-reject-dialog': '' }, h('p', { text: t('proposals.reject.text', { title: String(row.title || '') }) }), reason, comment),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('proposals.reject'), value: true, variant: 'primary', primary: true }] });
        return go === true ? { reason: String(/** @type {any} */ (reason).value || can.reasons[0]), comment: String(comment.value || '') } : null;
      }
      /**
       * Says no to a tried proposal, with a reason (P-2437). What is rejected is the trial that was read, as at the approval; the issue stays
       * open, and a change proposed again is a new proposal. @param {any} row @param {{said?: {reason: string, comment?: string}}} [options] said: the answer given without the dialog
       */
      async function reject(row, options = {}) {
        if (!row || !s.rejecting || s.approving || !s.shown) return null;
        const guid = guidOf(row); const shown = s.diffs[guid]; s.approving = guid; s.error = ''; render();
        let again = ''; let done = null;
        try {
          const trial = await readTrial(row); const id = opencde.trialId(trial);
          if (trial && trial.may_reject === false) s.error = t('proposals.err.reject.who');
          else if (!id) s.error = t('proposals.err.noid');
          else if (shown && shown.id !== id) again = t('proposals.err.changed');
          else {
            s.approving = ''; render(); const said = options.said || await askWhy(row, s.rejecting); if (!said) return null;
            s.approving = guid; render(); done = await opencde.rejectProposal(s.connector, s.cde.projectId, guid, { proposalId: id, reason: said.reason, comment: said.comment });
            const msg = t('proposals.rejected.done', { title: String(row.title || '') }); log(msg, 'ok'); overlays.toast.show(msg, { kind: 'ok', timeout: 8000 });
          }
        } catch (err) {
          const of = err && err.status === 409 ? (err.field === 'proposal_id' ? 'proposals.err.changed' : { already_approved: 'proposals.err.already.approved', already_rejected: 'proposals.err.already.rejected', not_ready: 'proposals.err.notready' }[err.reason]) : '';
          if (of) again = t(of); else s.error = err && err.status === 403 ? t('proposals.err.reject.who') : String((err && err.message) || err);
        }
        s.approving = '';
        if (done) { delete s.diffs[guid]; await fetchRows(); } else if (again) await reread(guid, again); else render();
        return done;
      }

      /**
       * Approves one proposal on the server; the server answers the new version, 403 when a team's responsible has to, 412 when the
       * document moved on and the changes collide (the one who proposed resolves that in the AI panel).
       * @param {any} row @param {{confirmed?: boolean}} [options]
       */
      async function approve(row, options = {}) {
        if (!row || !row.approve_url || s.approving || !s.shown) return null;
        const project = s.cde.projectName || s.cde.projectId;
        // A trial with issues may still be approved by the one who decides, but the question says so and is marked as risky (B-168).
        const issues = stateOf(row) === 'issues';
        // What is approved is what was read: the trial shown under Visa skillnaden, or the one the row stands for, read before the question.
        const guid = guidOf(row); let read = s.diffs[guid] ? s.diffs[guid].id : undefined;
        // A trial read without its id cannot be named to the server, so what is there now is read before anything is approved (P-3193).
        if (read === null) { s.approving = guid; s.error = ''; await reread(guid, (failed) => failed || t(s.diffs[guid] && !s.diffs[guid].id ? 'proposals.err.noid' : 'proposals.err.reread')); s.approving = ''; render(); return null; }
        if (read === undefined) {
          s.approving = guid; s.error = ''; render();
          try {
            const trial = await readTrial(row);
            read = opencde.trialId(trial);
            // Who approves it is said before the question, when the server says it (P-2358).
            if (trial && trial.may_approve === false) { s.approving = ''; s.error = whoOf(trial); render(); return null; }
            if (trial && trial.checked_at && row.checked_at && Date.parse(trial.checked_at) !== Date.parse(row.checked_at)) { s.approving = ''; await reread(guid, t('proposals.err.changed')); return null; }
            if (!read) { s.approving = ''; s.error = t('proposals.err.noid'); render(); return null; }
          } catch (err) { s.approving = ''; s.error = String((err && err.message) || err); render(); return null; }
          s.approving = ''; render();
        }
        const ask = issues ? t('proposals.approve.confirm.issues', { title: String(row.title || ''), project }) : t('proposals.approve.confirm', { title: String(row.title || ''), project });
        if (!options.confirmed && !(await overlays.dialog.confirm(ask, issues ? { danger: true } : undefined))) return null;
        s.approving = guid; s.error = ''; render();
        let version = null; let again = '';
        try {
          version = await opencde.approveProposal(s.connector, String(row.approve_url), read);
          const msg = t('proposals.approved', { title: String(row.title || ''), version: String((version && (version.version_number || version.version_index)) || ''), project });
          log(msg, 'ok'); overlays.toast.show(msg, { kind: 'ok', timeout: 8000 });
        } catch (err) {
          if (words().isOwn(err)) { const d = s.diffs[guid]; s.error = words().whoText(words().ownOf()); if (d) d.who = s.error; }
          else if (err && err.status === 403) s.error = t('proposals.err.team', { detail: String((err && (err.detail || err.message)) || '') });
          else if (err && err.status === 412) {
            const clash = await D.require('ui/share/proposal-clash').read(err, async () => (await D.require('data/model').original(ds.id)).bytes);
            s.clashes[guid] = Object.assign({ of: String(row.checked_at || '') }, clash);
            s.error = t(clash.whole ? 'proposals.err.conflict.whole' : 'proposals.err.conflict.named');
          }
          else if (err && err.status === 409 && err.reason === 'already_rejected') again = t('proposals.err.already.rejected');
          else if (err && err.status === 409 && err.code === 'conflict') again = err.field === 'proposal_id' ? t('proposals.err.changed') : t('proposals.err.again', { detail: String(err.detail || err.message || '') });
          else s.error = String((err && err.message) || err);
        }
        s.approving = '';
        if (version) await fetchRows(); else if (again) await reread(guid, again); else render();
        return version;
      }
      /** Who approves a proposal the person does not. @param {any} trial */
      const whoOf = (trial) => words().whoText(words().approversOf(trial));
      const words = () => D.require('ui/share/change-proposal');
      /** The server's trial of a row; its address is used only on the source's own server, so the token goes nowhere else. */
      const readTrial = (row) => opencde.api(s.connector, opencde.ownUrl(s.connector, row.proposal_url, `${opencde.bcfBase(s.connector)}/projects/${encodeURIComponent(s.cde.projectId)}/topics/${encodeURIComponent(guidOf(row))}/ifc-proposal`));
      /** The list and the proposal read anew, when it is no longer what the person read, with why. @param {string} guid @param {string|((failed: string) => string)} why */
      async function reread(guid, why) {
        delete s.diffs[guid];
        await fetchRows();
        const row = (s.rows || []).find((x) => guidOf(x) === guid);
        if (row && s.sides && stateOf(row) !== 'queued' && stateOf(row) !== 'running') await showDiff(row);
        s.error = typeof why === 'function' ? why(s.error) : why; render();
      }

      /**
       * What a proposal changes against its base, as the server's diff of two sides (Dataregium's phase 5.5): the trial names its kind
       * (a whole file, F204 a, or a change set) and its commit, and the diff goes from the base version's index to that commit. The
       * trial's address is used only on the source's own server, so the token goes nowhere else.
       * @param {any} row
       */
      async function showDiff(row) {
        const guid = guidOf(row);
        if (!guid || s.diffing || !s.shown) return null;
        s.diffing = guid; s.error = ''; render();
        try {
          const trial = await readTrial(row);
          const id = opencde.trialId(trial); const who = trial && trial.may_approve === false ? whoOf(trial) : ''; const mayReject = trial && typeof trial.may_reject === 'boolean' ? trial.may_reject : null;
          const kind = trial && trial.kind === 'file' ? 'file' : 'change_set';
          // Who made each step, when the proposal says it (Dataregium 0.7.6), with the marks of Ändringar.
          const madeBy = trial && Array.isArray(trial.made_by) ? trial.made_by : null;
          // What each step does: the app's own words by its change set, held here or read from the topic, and the server's lines (`steps`, P-699).
          const own = (options.own && options.own(guid)) || (kind === 'change_set' ? await wordsFor(guid) : null);
          const steps = trial && Array.isArray(trial.steps) ? trial.steps : null;
          if (madeBy || own || steps) await D.ensure(['ai'], () => D.require('ui/bearbeta/change-steps'));
          const commit = trial && typeof trial.commit === 'string' && /^[0-9a-f]{7,64}$/i.test(trial.commit) ? trial.commit : '';
          // Approved, what it changed is what its version has against the one before it, also when the server no longer holds the trial.
          const made = stateOf(row) === 'approved' ? Number(row.version_index) || 0 : 0;
          const base = !commit && made > 1 ? made - 1 : Number((trial && trial.base && trial.base.version_index) || row.base_version_index) || 0;
          const side = commit || (made > 1 ? made : '');
          if (!side || !base) { s.diffs[guid] = { id, kind, who, mayReject, none: true, madeBy, own, steps }; }
          else {
            const json = await opencde.sidesDiff(s.connector, s.cde.documentId, base, side);
            if (!json) throw new Error(t('compare.server.nodiff'));
            const list = (x) => (Array.isArray(x) ? x : []);
            s.diffs[guid] = { id, kind, who, mayReject, madeBy, own, steps, base, commit, added: list(json.added), removed: list(json.removed), changed: list(json.changed), truncated: !!json.truncated };
          }
        } catch (err) { s.error = String((err && err.message) || err); }
        s.diffing = ''; render();
        return s.diffs[guid] || null;
      }
      /**
       * The steps in the app's words, out of the proposal's change set (P-2479): asked for after the trial, so that a proposal sent anew in
       * between is read as the newer while the approval names the older trial and is refused. Null for one the app cannot read, whose steps
       * the server's own lines then tell. @param {string} guid
       */
      async function wordsFor(guid) {
        try {
          const steps = await D.ensure(['ai'], () => D.require('ui/share/proposal-steps')); const set = await steps.fetch(opencde, s.connector, s.cde.projectId, guid);
          return set ? await steps.lines(set, { datasetId: ds.id, version: Number(s.cde.versionIndex) || 0, original: async () => (await D.require('data/model').original(ds.id)).bytes }) : null;
        } catch (err) { D.log('proposals', 'the change set was not read', err); return null; }
      }
      const elementLine = (e) => `${String(e.type || '')}${e.name ? ' ' + String(e.name) : ''}${e.storey ? ' · ' + String(e.storey) : ''}`;
      function diffView(guid) {
        const d = s.diffs[guid];
        if (!d) return null;
        const parts = d.madeBy || d.own || d.steps ? D.require('ui/bearbeta/change-steps') : null;
        const lines = parts ? parts.lines(d.steps, d.own) : null;
        const makers = d.madeBy && parts ? parts.makers(d.madeBy) : null;
        if (d.none) { const line = h('p', { class: 'dm-help dm-xs', 'data-proposal-diff': guid, text: t('proposals.diff.none') }); return makers || lines ? h('div', { class: 'dm-stack-xs' }, line, lines, makers) : line; }
        const group = (key, list) => (list.length ? h('li', { class: 'dm-xs', text: t('proposals.diff.' + key, { names: list.map(elementLine).join(', ') }) }) : null);
        return h('div', { class: 'dm-stack-xs', 'data-proposal-diff': guid, 'data-proposal-kind': d.kind },
          h('p', { class: 'dm-small', text: t('proposals.diff.counts', { added: i18n.formatNumber(d.added.length), removed: i18n.formatNumber(d.removed.length), changed: i18n.formatNumber(d.changed.length), base: String(d.base) }) }),
          h('ul', { class: 'dm-list dm-xs' }, group('added', d.added), group('removed', d.removed), group('changed', d.changed)),
          d.truncated ? h('p', { class: 'dm-help dm-xs', text: t('proposals.diff.truncated') }) : null, lines, makers);
      }

      const stateOf = (row) => (STATES.includes(String(row && row.state)) ? String(row.state) : 'queued');
      /** What is said of a trial: that it holds only for the version it was made against once the document has a later one, or that it clashes. */
      function badgeOf(row, clash) {
        const state = stateOf(row); if (clash) return t('proposals.state.clash', { version: clash.latest || '?' });
        const base = Number(row.base_version_index) || 0; const latest = Math.max(Number(s.cde.versionIndex) || 0, ...(s.rows || []).map((x) => Math.max(Number(x.version_index) || 0, Number(x.base_version_index) || 0)));
        return state === 'clean' && base && latest > base ? t('proposals.state.clean.older', { base: String(base) }) : t('proposals.state.' + state, { version: String(row.version_index || '') });
      }
      function rowView(row) {
        const state = stateOf(row);
        const guid = guidOf(row);
        // Said of the trial that was refused; proposed again since then, it no longer holds.
        const held = state === 'approved' || state === 'rejected' ? null : s.clashes[guid]; const clash = held && held.of === String(row.checked_at || '') ? held : null;
        const canApprove = !!row.approve_url && (state === 'clean' || state === 'issues');
        const tried = state === 'clean' || state === 'issues' || state === 'approved' || state === 'rejected';
        const canReject = !!s.rejecting && (state === 'clean' || state === 'issues' || state === 'failed') && !(s.diffs[guid] && s.diffs[guid].mayReject === false);
        const whole = s.diffs[guid] && s.diffs[guid].kind === 'file';
        const when = row.checked_at ? i18n.formatDateTime(row.checked_at) : '';
        return h('div', { class: 'dm-stack-xs', 'data-proposal': guid, 'data-proposal-state': state },
          h('div', { class: 'dm-row' },
            h('strong', { class: 'dm-grow dm-small', text: String(row.title || '') }),
            h('dm-badge', { text: badgeOf(row, clash), kind: clash ? 'warn' : null, 'data-proposal-badge': clash ? 'clash' : state })),
          clash && clash.lines.length ? h('div', { class: 'dm-stack-xs', 'data-proposal-clash': String(clash.count) }, h('p', { class: 'dm-small', text: t('proposals.clash.title', { version: clash.latest || '?' }) }), h('ul', { class: 'dm-list dm-xs dm-wrap-anywhere' }, clash.lines.map((x) => h('li', { text: x })))) : null,
          row.description ? h('p', { class: 'dm-help dm-xs', text: String(row.description) }) : null,
          // change_count is null until the server has tried the proposal (and for a whole file), and description null when the topic has none.
          h('p', { class: 'dm-help dm-xs', text: whole ? t('proposals.row.file', { base: String(row.base_version_index || ''), author: String(row.author || ''), when })
            : t('proposals.row', { n: row.change_count === null || row.change_count === undefined ? '' : String(Number(row.change_count) || 0), changes: row.change_count === null || row.change_count === undefined ? '–' : i18n.formatNumber(Number(row.change_count) || 0), base: String(row.base_version_index || ''), author: String(row.author || ''), when }) }),
          h('div', { class: 'dm-row-wrap' },
            tried && s.sides ? basic.button({ label: t('proposals.diff'), icon: 'git-branch', size: 'sm', title: t('proposals.diff.hint'), loading: s.diffing === guid, disabled: !!s.diffing, 'data-proposal-diff-show': guid, onClick: () => showDiff(row) }) : null,
            canApprove && !(s.diffs[guid] && s.diffs[guid].who) ? basic.button({ label: t('proposals.approve'), icon: 'check', size: 'sm', title: t('proposals.approve.hint'), loading: s.approving === guid, disabled: !!s.approving, 'data-proposal-approve': guid, onClick: () => approve(row) }) : null,
            canReject ? basic.button({ label: t('proposals.reject'), icon: 'x', size: 'sm', title: t('proposals.reject.hint'), disabled: !!s.approving, 'data-proposal-reject': guid, onClick: () => reject(row) }) : null),
          state === 'rejected' && s.rejected[guid] ? h('p', { class: 'dm-small dm-wrap-anywhere', 'data-proposal-rejected': '', text: s.rejected[guid] }) : null,
          canApprove && s.diffs[guid] && s.diffs[guid].who ? h('p', { class: 'dm-help dm-small', 'data-proposal-who': '', text: s.diffs[guid].who }) : null,
          diffView(guid));
      }

      function render() {
        if (!s.shown) { replace(el); return; }
        replace(el,
          h('h4', { text: t('proposals.title') }),
          h('p', { class: 'dm-help dm-xs', text: t('proposals.hint', { server: s.connector.name }) }),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('proposals.fetch'), icon: 'refresh-cw', size: 'sm', title: t('proposals.fetch.hint'), loading: s.busy, 'data-proposals-fetch': '', onClick: fetchRows })),
          s.error ? h('p', { class: 'dm-error', 'data-proposals-error': '', text: s.error }) : null,
          s.rows ? (s.rows.length ? h('div', { class: 'dm-stack-sm', 'data-proposals-list': String(s.rows.length) }, s.rows.map(rowView)) : h('p', { class: 'dm-help', 'data-proposals-list': '0', text: t('proposals.none') })) : null,
          s.rows && s.rows.length >= MAX_ROWS ? h('p', { class: 'dm-help dm-xs', text: t('proposals.more', { n: i18n.formatNumber(s.rows.length) }) }) : null);
      }

      // Signing in or out later, in Inhämta or the tree, shows or hides the card without reopening the model (B-168).
      let again = null;
      const unsubscribe = secrets.subscribe(() => {
        if (again || (s.shown && opencde && s.connector && opencde.signedIn(s.connector))) return;
        again = setTimeout(() => { again = null; ready().catch(() => {}); }, 50);
      });
      return { el, state: s, ready: ready(), refresh: ready, fetch: fetchRows, approve, reject, showDiff, destroy() { unsubscribe(); if (again) clearTimeout(again); replace(el); } };
    }
    return { create, STATES, MAX_ROWS };
  });
})();
