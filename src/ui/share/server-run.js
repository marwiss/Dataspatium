// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Kör på servern (P-2108, B-331): the steps in Ändringar, or a check of a version, run on the model's own Dataregium when the model is too
 * large for the browser or the person chooses it. Offered only when that server says that the person may (data/ifc-runs may), and asked only
 * after a press or while the preview talks with the server anyway. `change` is the part of Ändringar: what goes is told and asked about,
 * the steps' texts pass the review before sharing (ui/share/review steps), and then the change set alone goes, never the model. The place in
 * the queue is shown with a way to stop, then what the server's trial found, and the trial becomes a proposal that is approved and taken
 * home as any other (ui/share/change-proposal). `check` orders a version's check again; it sends nothing but which version it is.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/server-run', ['ui/base', 'ui/basic', 'ui/overlays', 'api/connectors', 'api/families/opencde', 'ui/sign-in', 'data/ifc-runs', 'ui/share/change-proposal'], (base, basic, overlays, connectors, opencde, signIn, runs, changeProposal) => {
    const { h, t, i18n } = base;
    const LISTED = 10; const issueText = changeProposal.issueLine;
    /** @param {any} run how it goes, in words */
    function stateText(run) {
      if (run.state === 'queued') return run.position ? t('serverrun.queued.place', { n: run.position }) : t('serverrun.queued');
      if (run.state === 'cancelled' && run.propose) return t('serverrun.cancelled.proposed');
      if (run.state === 'failed') return t('serverrun.failed', { error: String(run.error || '') });
      // The server gives no share of the work done: when it began is what there is to go by.
      if (run.state === 'running' && Date.parse(run.started_at)) return `${t('serverrun.running')} ${t('serverrun.running.since', { time: i18n.formatDateTime(run.started_at) })}`;
      return t('serverrun.' + run.state);
    }
    /** The run in view: how it goes, and Avbryt while it does. @param {any} r @param {() => void} stop */
    const runLines = (r, stop) => [
      h('p', { class: ['failed', 'timed_out'].includes(r.run.state) ? 'dm-error dm-small' : 'dm-small', role: 'status', 'data-server-run': r.run.state, text: stateText(r.run) }),
      runs.over(r.run) ? null : h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('serverrun.stop'), icon: 'square', size: 'sm', loading: r.stopping, title: t('serverrun.stop.tip'), 'data-server-run-stop': '', onClick: stop }))];
    /** Follow a run and keep `r.run` as it goes; resolves with it when it is over. @param {any} r @param {any} connector @param {string} projectId @param {string} runId @param {() => void} render @param {number} [pollMs] */
    async function followed(r, connector, projectId, runId, render, pollMs) {
      if (r.watch) r.watch.abort();
      const watch = r.watch = new AbortController(); let shown = '';
      const done = await runs.follow(connector, projectId, runId, { signal: watch.signal, pollMs, onState: (run) => {
        r.run = run; const now = run.state + '|' + run.position;
        if (now !== shown) { shown = now; render(); }
      } });
      return r.watch === watch ? done : null;
    }
    /** Avbryt: the server ends it, and what it had done is thrown. @param {any} r @param {any} connector @param {string} projectId @param {() => void} render */
    async function stopped(r, connector, projectId, render) {
      const run = r.run; if (!run || runs.over(run) || r.stopping) return;
      r.stopping = true; r.error = ''; render();
      try {
        await runs.cancel(connector, projectId, run.run_id);
        if (r.watch) r.watch.abort();
        // It may have been over just before: what the server says of it now is what is shown.
        r.run = await runs.get(connector, projectId, run.run_id);
      } catch (err) { D.log('server-run', err); r.error = runs.refusal(err); }
      r.stopping = false; render();
    }

    /**
     * The part of Ändringar. `host.state.cde` is the version the model was fetched as.
     * @param {{state: any, ctx: any, datasetId: string, render: () => void, log: (msg: string, kind?: string) => void, flow: any, busy: () => boolean,
     *   sum: () => string, held: () => string, know: (connector: any) => Promise<any>, words: () => Promise<{title: string, description: string, hint: string, lines?: string[]}>,
     *   steps: () => Promise<{ops: any[], madeBy: string[]|null, changesetId: string, aiModel?: string|null, toolCall?: string|null, unnamed?: boolean}>, pollMs?: number}} host
     *   sum: the mark of the steps in view; held: why they cannot go to this server, in words; know: reads what the server takes of steps
     */
    function change(host) {
      const s = host.state;
      const r = { may: /** @type {any} */ (null), asked: false, large: false, size: 0, moved: false, sending: false, stopping: false, error: '',
        run: /** @type {any} */ (null), steps: '', propose: false, title: '', salt: '', changeSet: /** @type {any} */ (null), unnamed: false, watch: /** @type {AbortController|null} */ (null) };
      const cde = () => (s.cde && s.cde.documentId ? s.cde : null);
      const projectOf = () => cde().projectName || cde().projectId;

      /** What the server says of runs here, with what else decides: how large the file is, and steps the server's version lacks. @param {any} connector signed in */
      async function look(connector) {
        const own = cde(); if (!own) return;
        try {
          await host.know(connector);
          r.may = await runs.may(connector, own.projectId);
          const engine = (await D.require('data/datasets').ensureOpen(host.datasetId)).engine;
          r.size = (await D.require('data/model').fileOf(engine)).size;
          r.moved = (await D.require('data/ifc-ops').stepsSinceFetch(host.datasetId)).steps.length > 0;
        } catch (err) { r.may = null; D.log('server-run', 'what the server says of runs', err); if (r.large) r.error = runs.refusal(err); }
        r.asked = true;
      }
      /** The model was too large for the browser: a server that the person is signed in to is asked at once, else the button asks. */
      async function tooLarge() {
        r.large = true; const own = cde(); if (!own) return;
        const connector = await connectors.get(own.connectorId);
        if (connector && opencde.isOpenCde(connector) && opencde.signedIn(connector)) await look(connector);
      }
      async function ask() {
        r.error = ''; r.asked = false; r.sending = true; host.render();
        try { await look(await signIn.ensure(cde().connectorId, { host: cde().host })); } catch (err) { r.error = runs.refusal(err); }
        r.sending = false; host.render();
      }
      /** Why the steps cannot be run there though the server says yes; '' when they can. */
      function hindered() {
        if (r.moved) return t('serverrun.moved', { version: String(cde().versionIndex) });
        if (r.may.change.bytes && r.size > r.may.change.bytes) return t('serverrun.toolarge', { size: i18n.formatBytes(r.size), max: i18n.formatBytes(r.may.change.bytes) });
        return host.held();
      }
      const keep = () => runs.keep(host.datasetId, { connectorId: cde().connectorId, projectId: cde().projectId, runId: r.run.run_id, steps: r.steps, propose: r.propose, title: r.title, salt: r.salt }).catch((err) => D.log('server-run', 'the run was not remembered', err));

      /** Orders the run: what goes is asked about first, and nothing has left before the last yes. @param {boolean} propose the steps as an issue on the server, whose trial is approved */
      async function start(propose) {
        const own = cde(); if (!own || r.sending || (r.run && !runs.over(r.run)) || host.busy()) return;
        r.error = '';
        try {
          const connector = await signIn.ensure(own.connectorId, { host: own.host });
          await look(connector); if (!r.may || !r.may.allowed) return;
          const why = hindered(); if (why) { r.error = why; return; }
          const given = await host.words(); const steps = host.sum();
          const says = { server: connector.name, project: projectOf(), version: String(own.versionIndex) };
          const words = propose ? await changeProposal.askWords(Object.assign({ help: 'ai' }, given)) : null;
          if (propose ? !words : !(await overlays.dialog.confirm(...D.require('ui/careful').of('server.run', says)))) return;
          const made = await host.steps();
          const review = await D.ensure(['share'], () => D.require('ui/share/review'));
          const reviewed = await review.steps(host.ctx, { ops: made.ops, words: words ? { title: words.title || given.title, description: words.description } : {}, datasetId: host.datasetId, connectorId: own.connectorId, documentId: String(own.documentId), server: says.server, salt: r.salt });
          if (!reviewed) return;
          r.sending = true; host.render();
          const me = await opencde.currentUser(connector).catch(() => null);
          const changeSet = await runs.changeSetOf(connector, Object.assign({}, made, { cde: own, user: String((me && (me.name || me.id)) || 'Dataspatium'), ops: reviewed.ops }));
          const body = Object.assign({ kind: 'change', propose, change_set: changeSet }, propose ? { title: reviewed.words.title.slice(0, 200), description: reviewed.words.description } : {});
          r.run = await runs.order(connector, own.projectId, body, r.may.orderBytes);
          Object.assign(r, { steps, propose, title: propose ? reviewed.words.title : '', salt: reviewed.salt, changeSet: propose ? changeSet : null, unnamed: !!made.unnamed });
          await keep(); host.log(t('serverrun.ordered', says), 'ok');
          r.sending = false; host.render();
          await watch(connector, own.projectId);
        } catch (err) { D.log('server-run', err); r.error = runs.refusal(err, r.may || {}); } finally { r.sending = false; host.render(); }
      }
      async function watch(connector, projectId) {
        const run = r.run && runs.over(r.run) ? r.run : await followed(r, connector, projectId, r.run.run_id, host.render, host.pollMs);
        if (!run) return;
        r.run = run; host.log(stateText(run), run.state === 'done' ? 'ok' : 'warn');
        if (r.propose && run.result && run.result.topic_guid && run.state === 'done') { await proposed(connector, run); return; }
        host.render();
      }
      /** The proposed run is over: from here it is a proposal like any other, with its trial, approval and the version taken home. */
      async function proposed(connector, run) {
        await host.flow.take(connector, { guid: String(run.result.topic_guid), title: r.title, sent: r.steps, changeSet: r.changeSet, unnamed: r.unnamed });
        forget();
      }
      function forget() { if (r.watch) r.watch.abort(); Object.assign(r, { run: null, propose: false, title: '', steps: '', changeSet: null }); runs.keep(host.datasetId, null).catch((err) => D.log('server-run', err)); host.render(); }
      /** A run ordered before the page was opened anew: followed when the server is signed in to, else the button asks. @param {boolean} [pressed] */
      async function resume(pressed) {
        const was = await runs.kept(host.datasetId).catch(() => null); if (!was || (r.run && !pressed)) return;
        Object.assign(r, { steps: was.steps, propose: was.propose, title: was.title, salt: was.salt });
        try {
          const connector = pressed ? await signIn.ensure(was.connectorId) : await connectors.get(was.connectorId);
          if (!connector) { await runs.keep(host.datasetId, null); return; }
          if (!opencde.signedIn(connector)) { r.run = { run_id: was.runId, state: 'unknown' }; host.render(); return; }
          r.run = await runs.get(connector, was.projectId, was.runId); host.render();
          await watch(connector, was.projectId);
        } catch (/** @type {any} */ err) {
          // Seven days have gone, or it was made in a project one is no longer in: there is nothing to follow.
          if (err && err.status === 404) { forget(); if (pressed) { r.error = runs.refusal(err); host.render(); } return; }
          D.log('server-run', err); r.error = runs.refusal(err); host.render();
        }
      }
      async function stop() {
        const connector = await connectors.get(cde().connectorId); if (!connector) return;
        await stopped(r, connector, cde().projectId, host.render);
        // Over by the stop, or just before it: a proposal that was done is taken in all the same.
        if (r.run && runs.over(r.run) && !(r.watch && !r.watch.signal.aborted)) await watch(connector, cde().projectId).catch((err) => { D.log('server-run', err); r.error = runs.refusal(err); host.render(); });
      }

      /** What the trial found, read as a proposal's. @param {any} trial @param {boolean} same whether it is of the steps in view */
      function trialPart(trial, same) {
        const got = changeProposal.trialOf(trial); const made = (trial.objects || []).length; const gone = (trial.removed || []).length;
        return h('div', { class: 'dm-stack-xs', 'data-server-run-trial': got.state },
          h('p', { class: got.state === 'issues' || got.state === 'failed' ? 'dm-error dm-small' : 'dm-small', text: changeProposal.trialText(got) }),
          made || gone ? h('p', { class: 'dm-help dm-xs', 'data-server-run-objects': `${made} ${gone}`, text: t('serverrun.objects', { made, gone }) }) : null,
          got.list.length ? h('ul', { class: 'dm-list dm-xs dm-wrap-anywhere', 'data-server-run-issues': '' }, got.list.slice(0, LISTED).map(issueText)) : null,
          got.issues > LISTED ? h('p', { class: 'dm-help dm-xs', text: t('serverrun.issues.shown', { shown: LISTED, n: got.issues }) }) : null,
          (trial.notes || []).length ? h('ul', { class: 'dm-list dm-xs dm-help dm-wrap-anywhere', 'data-server-run-notes': '' }, trial.notes.slice(0, LISTED).map((/** @type {any} */ x) => h('li', { text: D.has('ai/core-words') ? D.require('ai/core-words').noteOf(String(x)) : String(x) }))) : null,
          same ? null : h('p', { class: 'dm-warn dm-xs', 'data-server-run-old': '', text: t('serverrun.old') }));
      }
      /** @returns {HTMLElement|null} the part of Ändringar; null when there is nothing to offer or to show */
      function view() {
        const own = cde(); if (!own) return null;
        const n = s.changeset.ops.length; const lines = /** @type {any[]} */ ([]); const run = r.run;
        const press = (/** @type {() => any} */ fn) => signIn.onPress(own.connectorId, fn);
        if (run && run.state === 'unknown') {
          lines.push(h('p', { class: 'dm-small', 'data-server-run': 'unknown', text: t('serverrun.unknown') }),
            h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('serverrun.resume'), icon: 'refresh-cw', size: 'sm', title: t('serverrun.resume.tip'), 'data-server-run-resume': '', onClick: press(() => resume(true)) })));
        } else if (run) {
          lines.push(...runLines(r, () => { void stop(); }));
          const same = r.steps === host.sum();
          if (run.trial && !r.propose) lines.push(trialPart(run.trial, same));
          if (runs.over(run)) lines.push(h('div', { class: 'dm-row-wrap' },
            run.trial && !r.propose && run.trial.state === 'clean' ? basic.button({ label: t('serverrun.propose'), icon: 'share-2', size: 'sm', loading: r.sending, disabled: !same || host.busy(), title: t(same ? 'serverrun.propose.tip' : 'serverrun.old'), 'data-server-run-propose': '', onClick: press(() => start(true)) }) : null,
            basic.button({ label: t('serverrun.close'), icon: 'x', size: 'sm', variant: 'ghost', disabled: r.sending, title: t('serverrun.close.tip'), 'data-server-run-close': '', onClick: forget })));
        }
        // Offered on the server's yes alone; a no is told only to the one whom the browser has just refused.
        if (n && (!run || (runs.over(run) && r.steps !== host.sum()))) {
          if (r.may && r.may.allowed) {
            const why = hindered();
            lines.push(h('p', { class: why ? 'dm-small' : 'dm-help dm-xs', 'data-server-run-offer': why ? 'held' : 'yes', text: why || t(r.large ? 'serverrun.offer.large' : 'serverrun.offer') }),
              h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('serverrun.run'), icon: 'cpu', size: 'sm', loading: r.sending, disabled: !!why || host.busy(), title: t('serverrun.run.tip'), 'data-server-run-start': '', onClick: press(() => start(false)) })));
          } else if (r.large && r.asked) lines.push(h('p', { class: 'dm-help dm-small', 'data-server-run-offer': 'no', text: r.may ? runs.why(r.may.reason) : t('serverrun.no.none') }));
          else if (r.large) lines.push(h('p', { class: 'dm-help dm-small', 'data-server-run-offer': 'ask', text: t('serverrun.ask.text') }),
            h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('serverrun.ask'), icon: 'cpu', size: 'sm', loading: r.sending, title: t('serverrun.ask.tip'), 'data-server-run-ask': '', onClick: press(ask) })));
        }
        if (r.error) lines.push(h('p', { class: 'dm-error dm-small', role: 'alert', 'data-server-run-error': '', text: r.error }));
        return lines.length ? h('div', { class: 'dm-stack-sm', 'data-server-run-part': '' }, ...lines) : null;
      }
      return { state: r, look, tooLarge, ask, start, resume, stop, forget, view, destroy: () => { if (r.watch) r.watch.abort(); } };
    }

    /**
     * A version's check made again on the server, for a model of any size the server takes, also one the browser cannot read.
     * @param {{cde: {connectorId: string, projectId: string, documentId: string, versionIndex: number, host?: string}, render: () => void, done?: (run: any) => any, pollMs?: number}} host
     */
    function check(host) {
      const { cde } = host;
      const r = { may: /** @type {any} */ (null), sending: false, stopping: false, error: '', run: /** @type {any} */ (null), watch: /** @type {AbortController|null} */ (null) };
      /** @param {any} connector signed in */
      async function look(connector) { try { r.may = await runs.may(connector, cde.projectId); } catch (err) { r.may = null; D.log('server-run', err); } }
      async function start() {
        if (r.sending || (r.run && !runs.over(r.run))) return;
        r.sending = true; r.error = ''; host.render();
        try {
          const connector = await signIn.ensure(cde.connectorId, { host: cde.host });
          r.run = await runs.order(connector, cde.projectId, { kind: 'check', document_id: String(cde.documentId), version_index: Number(cde.versionIndex) });
          r.sending = false; host.render();
          const run = runs.over(r.run) ? r.run : await followed(r, connector, cde.projectId, r.run.run_id, host.render, host.pollMs);
          if (run) { r.run = run; if (run.state === 'done' && host.done) await host.done(run); }
        } catch (err) { D.log('server-run', err); r.error = runs.refusal(err, r.may || {}); } finally { r.sending = false; host.render(); }
      }
      const stop = async () => { const connector = await connectors.get(cde.connectorId); if (connector) await stopped(r, connector, cde.projectId, host.render); };
      function view() {
        if (!r.may || !r.may.allowed) return null;
        return h('div', { class: 'dm-stack-xs', 'data-server-run-check': '' },
          r.run ? runLines(r, () => { void stop(); }) : null,
          !r.run || runs.over(r.run) ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('serverrun.check'), icon: 'cpu', size: 'sm', loading: r.sending, title: t('serverrun.check.tip'), 'data-server-run-check-start': '', onClick: signIn.onPress(cde.connectorId, start) })) : null,
          r.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-server-run-error': '', text: r.error }) : null);
      }
      return { state: r, look, start, stop, view, destroy: () => { if (r.watch) r.watch.abort(); } };
    }
    /**
     * The check of a file on the server, from the project's list of files: for a model that is not here, also one too large to be read.
     * What it found is shown when it is done; closed before that, the server goes on, and the result is there the next time.
     * @param {{connectorId: string, projectId: string, documentId: string, versionIndex: number}} cde @param {string} name
     */
    async function openCheck(cde, name) {
      const el = h('div', { class: 'dm-stack-sm', 'data-server-run-dialog': '' }); let report = /** @type {any} */ (null);
      const read = async () => { report = await opencde.validationReport(await signIn.ensure(cde.connectorId), cde.documentId, cde.versionIndex); draw(); };
      const part = check({ cde, render: () => draw(), done: read });
      function draw() {
        const issues = report && Array.isArray(report.issues) ? report.issues : []; const n = report ? Number(report.issue_count) || issues.length : 0;
        const validation = D.require('data/ifc-validation'); const why = validation.reasonOf(report);
        // Without a verdict there is no word of findings, also from a server that gives no reason: nothing found is not the same as nothing wrong.
        const status = !report ? '' : validation.STATUSES.includes(report.status) ? report.status : 'unknown'; const untold = status === 'unknown' || status === 'pending';
        base.replace(el, h('p', { class: 'dm-help', text: t('serverrun.check.help', { version: String(cde.versionIndex) }) }), part.view(),
          untold ? h('p', { 'data-server-run-untold': status, 'data-server-run-reason': why ? why.code : '', text: `${t('validation.status.' + status)}.${why ? ' ' + validation.reasonWords(why) : ''}` }) : null,
          report && !untold ? h('p', { 'data-server-run-found': String(n), text: n ? t('validation.report.counts', { n: i18n.formatNumber(n), errors: i18n.formatNumber(Number(report.error_count) || 0) }) : t('serverrun.check.clean') }) : null,
          issues.length ? h('ul', { class: 'dm-list dm-xs dm-wrap-anywhere' }, issues.slice(0, LISTED).map(issueText)) : null,
          n > LISTED && issues.length ? h('p', { class: 'dm-help dm-xs', text: t('serverrun.issues.shown', { shown: Math.min(LISTED, issues.length), n }) }) : null);
      }
      await part.look(await connectors.get(cde.connectorId)); draw();
      try { await overlays.dialog.open({ title: t('serverrun.check.title', { name }), body: el, actions: [{ label: t('common.close'), value: false, primary: true }] }); } finally { part.destroy(); }
    }
    return { change, check, openCheck, stateText };
  });
})();
