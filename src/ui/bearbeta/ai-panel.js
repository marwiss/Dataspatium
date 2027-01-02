// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The panel "Fråga AI om modellen" in Bearbeta's model view (the inspector): choose a provider and the policy, ask a question about
 * the open IFC model, follow the tools the AI used, and mark the elements the answer rests on in the 3D view and the table. In the
 * mode Ändra the AI proposes changes through the write tools instead: they fill a change set that the person previews (the candidate
 * file drawn in 3D, new elements green and changed ones yellow, the schema findings listed) and approves or rejects. An approved
 * change set becomes the recipe step ifc_changeset, with undo and a new version of the model; deletions are confirmed once more. For a
 * model fetched from Dataregium the preview also asks the server's precheck (OB-28) of the candidate, when the source is signed in, and the
 * change set can go to the server as a change proposal: a BCF topic whose snippet holds the changes of existing instances in the
 * server's form (DataregiumIfcChangeSet), with the base version, the signed-in user and the AI model as its provenance; the server's
 * trial of the proposal against the base version (state, applied changes, findings) is shown under the topic, and a manager can make
 * a clean proposal the document's next version from here (OB-27 on the server's side); against a stale base the server retries the
 * trial on the latest version and merges what does not collide, and the person decides each collision here (base, what came between,
 * the proposal) before the proposal goes again (OB-19 d), as in Dela's Till CDE (ui/share/change-proposal). The
 * keys live in api/secrets; nothing is sent without the consent for the provider's host. The dialog `providers` adds, changes and
 * removes providers (Anthropic Messages, OpenAI-compatible, local servers). The mode Bygg från beskrivning (decision F43 a) builds a whole
 * building in an empty model from a brief, with photos and scanned drawings attached as pictures, the AI's questions answered in the
 * panel, and the same preview and approval as Ändra. The mode Kontrollera (decision F44 a) tries an existing building's model against
 * photos and a field form's measurements with the same attachments: the findings are listed under the answer (ui/bearbeta/ai-check)
 * and each element's condition (Pset_Condition) is previewed and approved as in Ändra. The brief's form also takes the model's
 * purpose and stage (recommendation 10 of the native IFC study and 12 of the Praxi study): the purpose picks the default level of
 * detail and one of the app's IDS files, which the AI's previews and the person's try the candidate against. The preview lists
 * buildingSMART's rules with their codes, errors and warnings apart, and the approval runs the schema's EXPRESS rules too.
 * While the AI works a status line above the answer says what it does, with the text as it is written, the AI's time and the tokens
 * (ui/bearbeta/ai-run, B-83); a question from the AI comes first in the panel and the run button waits for the answer instead of
 * spinning; a change or build that proposed nothing says so, with Fråga igen and Ändra frågan. The model is chosen in the panel, and
 * the providers' dialog (ui/bearbeta/ai-providers) says where each key is and can try it. A picture the AI asked for with
 * render_view or plan_or_section (ai/view-tools) is shown small in its step, and whole on a press, so that the person sees what it saw.
 * The model view shows the change set apart, as the card Ändringar (`changesApart`, F191 a): the panel is then the session that holds
 * it, and its AI part shows only when the person asks the AI, so that Modellera, the inspector and Python's steps need no AI.
 * Before a question goes, the model's text is scanned once per version for what looks like instructions to an AI (data/ifc-injection);
 * findings are shown as a warning with the count and a way to them in Kontrollera, and told to the AI as data. The question still goes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ai-panel', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/icons', 'ai/providers', 'ai/agent', 'ai/write-tools', 'ai/check-tools', 'ui/bearbeta/ai-check', 'data/selection', 'data/recipes', 'data/ifc-ops', 'data/model-drafts', 'data/datasets', 'data/ifc-validation', 'api/connectors', 'api/families/opencde', 'platform/storage/idb', 'analysis/ids-presets', 'ui/bearbeta/site-map', 'ui/share/change-proposal', 'ui/share/review', 'ui/bearbeta/ai-run', 'ui/bearbeta/ai-providers', 'ai/core-words', 'data/ifc-injection', 'ai/step-writer', 'ui/bearbeta/change-steps', 'data/read-loss', 'ui/bearbeta/ai-server', 'ui/bearbeta/check-changes', 'ai/many-steps', 'ui/consent-way', 'data/change-time', 'ai/finding-words', 'ai/same-step', 'ui/bearbeta/ai-talk', 'ui/share/server-run', 'ui/bearbeta/approval-asked', 'ui/bearbeta/step-checks'],
    (base, basic, overlays, icons, providers, agent, writeTools, checkTools, aiCheck, selection, recipes, ifcOps, drafts, datasets, validation, connectors, opencde, idb, idsPresets, siteMap, changeProposal, review, aiRun, aiProviders, coreWords, injection, stepWriter, changeSteps, readLoss, aiServer, checkChanges, many, consentWay, changeTime, findingWords, sameStep, talk, serverRun, approvalAsked, stepChecks) => {
      const { h, t, i18n, replace } = base;
      const LAST_SETTING = 'ai.lastProvider';
      /** Whether a report names no element: its steps concern a layer, a unit or the like (G350). @param {any} report */
      const none = (report) => !['created', 'changed', 'deleted'].some((k) => (report[k] || []).length);
      /**
       * The core's own words in an error from Python (ifc-model-ops): the last line of a traceback without its exception class, and
       * the step and the operation it names when it begins "step 2 (delete_elements): …"; null for an error that is no traceback.
       * @param {string} text @returns {{step: string, tool: string, message: string}|null}
       */
      function coreError(text) {
        const raw = String(text || '');
        const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
        const last = lines[lines.length - 1] || '';
        const cls = /^([A-Za-z_][\w.]*(?:Error|Exception)):\s*(.*)$/.exec(last);
        if (!/Traceback \(most recent call last\)/.test(raw) && !(cls && lines.length > 1)) return null;
        const message = cls ? cls[2] : last;
        const step = /^step (\d+)(?: \(([\w]+)\))?:\s*(.*)$/.exec(message);
        return step ? { step: step[1], tool: step[2] || '', message: step[3] } : { step: '', tool: '', message };
      }
      const MODES = ['ask', 'change', 'build', 'check'];
      /** Longer than this, steps of one kind after each other are folded in the list. */
      const RUN = 10;
      /** The steps that take a type from a library, which the server has to reach (data/type-library forChanges). */
      const LIBRARY_STEPS = ['append_type', 'update_type', 'lift_type', 'append_element', 'append_flat'];
      /**
       * A step previewed by itself (P-40), once the person has run Förhandsvisa in this session, so that Python and IfcOpenShell run
       * already: a model that Python still has open whatever its size, since only what a step touched is then worked on (P-3166), and one
       * whose file is to be read first when it is at most `bytes`. No longer once a picture has taken more than `ms`. Measured on 2026-12-27
       * with the model open: 26 MB 1.1-1.6 s and 290 MB 2.5 s, before the checks were left until the picture is drawn (B-437).
       */
      const AUTO = { bytes: 1024 * 1024, ms: 4000, wait: 150 };
      /** Whether the person has run a preview since the page was opened. */ let triedByPerson = false;
      const cssColor = (name) => ((globalThis.getComputedStyle ? getComputedStyle(document.documentElement).getPropertyValue(name) : '') || '').trim() || '#888888';

      /**
       * @param {any} ctx shell context
       * @param {{datasetId: string, mode?: string, brief?: string, second?: () => boolean, tileFactory?: Function, onMarked?: Function, preview?: (preview: {bytes?: Uint8Array|null, colors?: Array<{color: string, ids: number[]}>, keep?: boolean}|null) => any, onApproved?: Function, bounds?: (ids: number[]) => ({min: number[], max: number[]}|null), pictures?: (shots: any[]) => Promise<string[]>, onChange?: (changeset: any) => void, drafts?: boolean, changesApart?: boolean, typeOf?: (guid: string) => any, along?: (op: any) => number|null, mark?: (ids: number[]) => any, offers?: (ops: any[]) => HTMLElement|null, auto?: () => ('now'|'wait'|'')}} options
       *   offers: what the steps make it fit to offer, drawn under them (ui/bearbeta/room-offers)
       *   auto: whether a step may be previewed by itself now (P-40); without it, Förhandsvisa alone previews
       *   onChange: the panel drawn anew, with its change set (the plan view draws the walls not yet previewed)
       *   drafts: the change set kept in the browser as it changes (data/model-drafts), and `offer` takes in what was kept
       *   changesApart: the change set drawn in `changesEl`, the card Ändringar that the caller shows, instead of in the panel
       *   typeOf: a type of the model by its GlobalId ({name, width}), so that a step with a type says its name and thickness
       *   placeOf: where an element lies on its storey, in words, by its id; '' when the plans are not read, which readPlaces does
       *   storeys: the storeys' plans when they are read, which tell a roof by any of its names
       *   along: how far a step slides a door or window along its wall (data/plan-moves alongOf), null when it does not
       */
      function create(ctx, options) {
        const { shell } = ctx;
        const s = { providers: [], providerId: '', policy: 'ask', mode: MODES.includes(String(options.mode)) ? String(options.mode) : 'ask', question: options.brief ? String(options.brief) : '', busy: false, answer: '', steps: [], elements: [], usage: null, error: '', history: [], exchanges: [],
          changeset: writeTools.create(options.datasetId), preview: null, previewing: false, approving: false, proposing: false, proposed: null, cde: null, approvingServer: false,
          attachments: [], questionBox: null, picturesFrom: '', albums: [], factsFrom: '', tables: [],
          form: { building: '', storeys: '', length: '', width: '', height: '', foundation: '', roof: '', purpose: '', purposeText: '', stage: '' }, detail: 'main', ids: '', idsTitles: {}, nextLabel: 'photo', material: null, uploading: false, opsForm: null, opsTools: null, mostCopies: null, noProposals: false, opsRefused: '', heightsSource: false, factsHeights: false, canPropose: null, projectPolicy: undefined,
          findings: checkTools.create(options.datasetId), none: false, left: /** @type {string[]} */ ([]), lastQuestion: '', injection: null, back: { open: false, text: '' },
          /** The text each dataset gave the brief, and what is said at the button about the last. */ facts: /** @type {Map<string, string>} */ (new Map()), factsNote: /** @type {{kind: string, text: string, key?: boolean}|null} */ (null) };
        // The conversation about this model so far, with its findings (G561).
        if (options.keepTalk) talk.lay(options.datasetId, s, s.mode === 'ask' && !options.brief);
        const el = h('div', { class: 'dm-card dm-stack-sm', 'data-ai-panel': '' });
        // The card Ändringar (F191 a): the change set apart from the AI, when the caller shows it as a card of its own.
        const changesEl = h('div', { class: 'dm-stack-sm', 'data-changes-panel': '' });
        let abort = null;
        /** The draft taken in, until a step changes; and the drafts whose steps wait for the person (P-484). */
        s.draft = null; s.waiting = []; s.unsaved = '';
        /** The model's file has changed since the steps were made, while they stood here (P-594); a preview on the new file settles it. */
        s.moved = false;
        let gone = false;
        /** Ändringar drawn anew, though never between the press and the release on one of its buttons: a button that is gone by the release gets no click (P-2603). */
        let holding = false; let owed = false;
        function drawChanges() { if (holding) { owed = true; return; } owed = false; replace(changesEl, renderChanges()); }
        changesEl.addEventListener('pointerdown', (e) => {
          if (holding || !(/** @type {Element} */ (e.target).closest('button'))) return;
          holding = true; const ends = ['pointerup', 'pointercancel', 'dragend'];
          const free = () => { for (const x of ends) document.removeEventListener(x, free, true); setTimeout(() => { holding = false; if (owed && !gone) drawChanges(); }, 40); }; for (const x of ends) document.addEventListener(x, free, true);
        });
        const newKeeper = () => drafts.keeper(options.datasetId, (words) => { s.unsaved = words; if (words) log(t('changes.draft.failed', { error: words }), 'error'); if (!gone && options.changesApart) drawChanges(); });
        let keeper = options.drafts ? newKeeper() : null;
        // The file changed by something else than these steps' approval: another program, an undo, a new version from the server, another tab (P-638).
        let movedTimer = 0;
        async function lookMoved() {
          const cs = s.changeset;
          if (gone || !keeper || !cs.ops.length || s.approving || s.moved) return;
          if (s.previewing) { watchFile(); return; }
          const moved = await keeper.moved().catch((err) => { D.log('ai-panel', 'the file was not compared', err); return false; });
          if (!moved || gone || s.changeset !== cs || s.approving || s.moved) return;
          s.moved = true;
          await dropPreview();
          log(t('changes.moved.log', { n: cs.ops.length }), 'warn');
          render();
        }
        function watchFile() { clearTimeout(movedTimer); movedTimer = setTimeout(() => { lookMoved().catch((err) => D.log('ai-panel', err)); }, 250); }
        const unwatch = options.drafts ? datasets.subscribe((type, x) => { if ((type === 'dirty' || type === 'saved' || (type === 'remote' && x && x.action === 'saved')) && x && x.id === options.datasetId) watchFile(); }) : () => {};
        /** The steps as the proposal remembers them, so that the same steps are known again: their number and a sum of their text. @param {any[]} ops */
        const sumOf = (ops) => { const text = JSON.stringify(ops); let a = 0x811c9dc5; for (let i = 0; i < text.length; i++) a = Math.imul(a ^ text.charCodeAt(i), 0x01000193); return `${ops.length}-${text.length}-${(a >>> 0).toString(16)}`; };
        /** Whether the steps in Ändringar have been sent as the proposal in view already, so that they do not become a second topic (G740). */
        const alreadySent = () => !!s.proposed && !s.proposed.approved && s.changeset.ops.length > 0 && s.proposed.sent === sumOf(s.changeset.ops);
        /** What is kept of the proposal the steps were sent as; the flow below gives it. @type {(mark?: boolean) => any} */ let sentAs = () => null;
        const markOf = (cs) => ({ cs, ops: cs.ops, n: cs.ops.length, last: cs.ops[cs.ops.length - 1] || null, proposed: JSON.stringify(sentAs(true)) });
        let kept = markOf(s.changeset);
        /** The change set written as a draft when a step came, went or was replaced since the last time. */
        function keepDraft() {
          if (!keeper || gone) return;
          const now = markOf(s.changeset); const same = now.cs === kept.cs && now.ops === kept.ops && now.n === kept.n && now.last === kept.last;
          if (same && now.proposed === kept.proposed) return;
          if (now.n || kept.n) keeper.keep(s.changeset, s.mode, sentAs());
          kept = now; if (!same) s.draft = null;
          if (!now.n) s.moved = false;
        }
        /** The steps of a draft taken in as the change set. @param {any} draft @param {any} cs @param {boolean} rebase made on another file */
        function takeIn(draft, cs, rebase) {
          keeper = newKeeper();
          keeper.adopt(draft);
          if (rebase) { keeper.rebase(); keeper.keep(cs, s.mode, draft.proposed); }
          s.changeset = cs;
          if (draft.proposed) flow.restore(draft.proposed).catch((err) => D.log('ai-panel', 'the proposal was not read again', err));
          kept = markOf(cs); s.moved = false; s.draft = { at: draft.at };
          log(t('changes.draft.log', { n: cs.ops.length, when: i18n.formatDateTime(draft.at) }), 'ok');
        }
        /** What `drafts.open` found: the current draft becomes the change set when that is empty, the others wait; its own draft, found again, is passed over.
         * With `was`, what `trial` gave in the view before, the same steps have their preview again without a new run (P-1063).
         * @param {{current: any, waiting: any[]}} found @param {any} [was] @returns {any} what the view is to show for it, or null
         */
        function offer(found, was) {
          if (!keeper || gone) return null;
          const mine = keeper.key;
          if (found.current && found.current.key === mine) found = { current: null, waiting: found.waiting };
          const cs = found.current && !s.changeset.ops.length ? writeTools.restore(options.datasetId, found.current) : null;
          if (cs) takeIn(found.current, cs, false);
          s.waiting = (found.current && !cs ? [Object.assign({ same: true }, found.current)] : []).concat(found.waiting.filter((d) => d.key !== mine));
          const same = !!cs && !!was && was.ops === JSON.stringify(cs.ops);
          if (same) { s.preview = was.preview; shownPreview = Object.assign({}, was.shown, { refs: Object.assign({}, was.shown.refs, { of: cs, first: cs.ops[0] }) }); }
          render();
          const press = cs && approvalAsked.take(options.datasetId, JSON.stringify(cs.ops)); if (press) setTimeout(() => { void approveAtView(press.look); }, 0);
          return same ? shownPreview : null;
        }
        /** What the view was last given to show for the preview. @type {any} */ let shownPreview = null;
        /** The preview shown, for the panel of the same dataset in the next mode; none of a model from a server, whose precheck belongs to this one. */
        const trial = () => (s.preview && s.preview.bytes && shownPreview && shownPreview.bytes === s.preview.bytes && !s.cde && !s.previewing && !unchecked() && !faulty() && !s.approving ? { preview: s.preview, shown: shownPreview, ops: JSON.stringify(s.changeset.ops) } : null);
        // What the run does now, and the question brought forward once when it comes (B-83).
        const run = aiRun.create({ onChange: () => render() });
        let shownQuestion = null;
        const log = (msg, kind) => { if (shell && shell.log) shell.log(msg, kind || 'ok'); };
        const server = aiServer.create({ connector: () => (s.material ? s.material.connector : null), render: () => render(), log });
        const unsubscribe = providers.subscribe(() => load().then(render));
        // Where the chosen provider's key is (session, stored, locked, missing), kept up to date (B-83).
        const keys = aiProviders.keyWatch(() => provider(), () => render());
        const fail = (err, at) => { s.error = String((err && err.message) || err); s.errorAt = at || 'ai'; log(`AI: ${s.error}`, 'error'); };
        /**
         * A failure of the change set (preview, approval, proposal): shown in the card Ändringar when that stands apart. A Python
         * traceback from the core is shown as the core's own words with the step it names, its operation in plain words and what to
         * do; the whole traceback goes to the log only.
         */
        const failChange = (err, /** @type {number[]|null} */ at = null) => {
          s.refusal = null; s.failed = 0; s.inWay = [];
          const raw = String((err && err.message) || err);
          const core = coreError(raw);
          if (!core) { fail(err, 'changes'); s.refusal = { text: s.error, err }; return; }
          log(`AI: ${raw}`, 'error');
          s.errorAt = 'changes'; s.inWay = coreWords.networkOf(core.message, true);
          // The errors met most often in the app's language (ai/core-words), the others as the core wrote them.
          const why = coreWords.whyOf(core.message);
          const known = i18n.has('ai.tool.' + core.tool); s.failed = Number(core.step) || 0; if (at && at[s.failed - 1] !== undefined) s.failed = at[s.failed - 1] + 1;
          s.failedWhy = why; s.error = core.step ? t(known ? 'ai.change.err.step' : 'ai.change.err.step.plain', Object.assign({ step: s.failed, why }, known ? { tool: t('ai.tool.' + core.tool) } : {}))
            : t('ai.change.err.core', { why });
          // A run whose branch is wider than its new size: the whole system can have it (G491).
          if (core.tool === 'resize_run' && /(^|: )the branch .+ is wider than /.test(core.message)) s.error += ' ' + t('ai.change.err.resize.branch');
        };
        /** The way on from a preview the internet was refused for (P-986): the question once more, then the preview. */
        const wayOn = () => (s.refusal && s.refusal.text === s.error && !s.previewing ? consentWay.button(s.refusal.err, () => previewNow()) : null);
        /** Marks in the model the elements the network's follow names (P-1596): what went along, and what stands in the way. @param {number[]} ids @param {string} label */
        const markNetwork = (ids, label) => (ids.length && options.mark ? basic.button({ label: t(label), icon: 'mouse-pointer-2', size: 'sm', variant: 'ghost', title: t(label + '.tip'), 'data-changes-network': ids.join(','), onClick: () => (options.markThrough || options.mark)(ids) }) : null);
        const changing = () => s.mode === 'change' || s.mode === 'build' || s.mode === 'check';
        const building = () => s.mode === 'build';
        const checking = () => s.mode === 'check';
        // Pictures go with the brief and with a check (decision F44 a), each with its caption.
        const withPictures = () => building() || checking();
        const check = aiCheck.create(ctx, { datasetId: options.datasetId, findings: () => s.findings, bounds: options.bounds, pictures: options.pictures, busy: () => s.busy, log, fail: (err) => { fail(err); render(); }, render: () => render() });
        // The place of the building on a map, over an orthophoto when the person chooses one (decision B-64); made once and kept
        // between the panel's drawings, so that an open map is not drawn again.
        const site = siteMap.create(ctx, { tileFactory: options.tileFactory });
        // The proposal on the server once it is sent: its trial, approval and collisions (shared with Dela's Till CDE).
        // An approved proposal's version can become this model; the change set is then in it and starts empty.
        /** The steps' words with the model's names for its ids; another change set may meet another version of the model. */
        const names = changeSteps.namer({ datasetId: options.datasetId, typeOf: options.typeOf, along: options.along, placeOf: options.placeOf, readPlaces: options.readPlaces }); let namesFor = /** @type {any} */ (null);
        const flow = changeProposal.create({ state: s, log, fail: failChange, render: () => render(), busy: () => s.busy, datasetId: options.datasetId,
          adopted: async () => { s.changeset = writeTools.create(options.datasetId); await dropPreview(); s.proposed = null; onServer.state.may = null; onServer.state.asked = false; } });
        sentAs = flow.kept;

        async function load() {
          // The providers are set last, so that a panel with its providers is one whose lists are all in place.
          const list = await providers.list();
          s.policy = await providers.policy();
          const all = await datasets.list();
          s.albums = all.filter((d) => d.kind === 'images');
          s.tables = all.filter((d) => d.id !== options.datasetId && (!d.kind || d.kind === 'table' || d.kind === 'plan'));
          const last = await idb.getSetting(LAST_SETTING, '');
          if (!list.some((p) => p.id === s.providerId)) s.providerId = list.some((p) => p.id === last) ? last : (list[0] ? list[0].id : '');
          // Lantmäteriet's terrain model can give the ground heights at a footprint's corners when its source is added (no call here).
          s.heightsSource = !!(await connectors.get('lantmateriet-stac').catch(() => null));
          // The brief and the pictures can go to the model's server as its material (F43 b, step 5) when the model came from one the person is signed in to.
          // They go as BCF documents under a topic, which a server announcing Dokument does not offer (platform/tier).
          s.material = null;
          const meta = all.find((d) => d.id === options.datasetId) || (await datasets.get(options.datasetId));
          const cde = meta && meta.source && meta.source.cde;
          if (cde && cde.connectorId && cde.projectId && cde.documentId) {
            const c = await connectors.get(cde.connectorId).catch(() => null);
            if (c && opencde.isOpenCde(c) && opencde.signedIn(c) && D.require('platform/tier').shows('cde.bcf', { server: c.id })) s.material = { cde, connector: c, name: meta.name };
          }
          await check.load(meta);
          // The scan for text that looks like instructions to an AI, when one of this version is kept; a question runs it otherwise.
          s.injection = meta && meta.kind === 'model' ? await injection.latest(options.datasetId, meta).catch(() => null) : null;
          s.idsTitles = Object.fromEntries((await idsPresets.list().catch(() => [])).map((x) => [x.file, x.title]));
          s.providers = list; s.loaded = true;
          await keys.refresh();
          server.know().then(() => { if (server.state.offered && !gone) render(); });
        }
        /** Uploads the brief and the pictures as documents on the server, tied to the topic Underlag (data/model-material). */
        async function uploadMaterial() {
          const brief = s.question.trim();
          if (!s.material || s.uploading || (!brief && !s.attachments.length) || !D.has('data/model-material')) return;
          const project = s.material.cde.projectName || s.material.cde.projectId;
          // Through the sharing review, as everything that leaves the app: positions and times are dropped from the copy unless kept.
          const places = s.attachments.filter((a) => a.when || (a.where && Number.isFinite(a.where.lat))).length;
          const choice = await D.require('ui/share/review').material(ctx, { pictures: s.attachments.length, places, server: s.material.connector.name, project });
          if (!choice) return;
          s.uploading = true; s.error = ''; render();
          try {
            const out = await D.require('data/model-material').upload(s.material.connector, s.material.cde.projectId, s.material.cde.documentId, { brief, attachments: s.attachments, name: s.material.name }, { onStatus: (text) => log(String(text)), places: choice.places === 'keep' });
            const msg = t('material.done', { server: s.material.connector.name, title: String((out && out.topic && out.topic.title) || ''), n: i18n.formatNumber(out && out.documents ? out.documents.length : 0) });
            log(msg, 'ok'); overlays.toast.show(msg, { kind: 'ok', timeout: 8000 });
          } catch (err) { fail(err); }
          s.uploading = false; render();
        }
        const provider = () => s.providers.find((p) => p.id === s.providerId) || null;
        /**
         * Whether the model is a server document, read from its meta without the network, so that Föreslå på servern and its reason
         * stand before the preview (B-168); the precheck reads it again with the candidate.
         */
        let cdeAsked = 0;
        /** Reads it without drawing: the panel's next drawing shows it (a drawing of its own here upset a brief being filled in). */
        async function knowCde() {
          const n = ++cdeAsked;
          const meta = await datasets.get(options.datasetId).catch(() => null);
          if (n !== cdeAsked || !meta) return;
          const c = meta.source && meta.source.cde;
          s.cde = c && c.connectorId && c.projectId ? c : null; s.cdeRead = true;
        }
        const cdeKnown = knowCde();
        /** @param {{back?: boolean}} [how] back: the change set goes back with the question as its comment (P-419) */
        /** A line of its own in the log of what an AI does (data/ai-log): what was asked, or the steps approved. @param {string} name @param {string} title @param {any} args @param {boolean} writes @param {any} p the provider */
        async function logOwn(name, title, args, writes, p) {
          await D.ensure(['flows']); const aiLog = D.require('data/ai-log'); const aiChanges = D.require('data/ai-changes'); const ds = await datasets.get(options.datasetId).catch(() => null);
          const was = writes ? await aiChanges.before(options.datasetId).catch(() => null) : null; let open = true;
          const entry = aiLog.begin({ name, title, args, by: { way: 'panel', name: [p.name, p.model].filter(Boolean).join(' ') }, writes, mode: 'rita', dataset: ds }); if (writes) entry.approved = true;
          return { async end(/** @type {any} */ how) {
            if (!open) return; open = false; aiLog.end(entry, how);
            if (was && how.state === 'done') { const found = await aiChanges.after(was).catch((/** @type {any} */ err) => { D.log('ai-panel', 'the log', err); return null; }); if (found) aiLog.change(entry, { changed: found.changed, undo: found.undo, focus: found.marks ? Object.keys(found.marks.kinds).slice(0, 200).map(Number) : null }); }
          } };
        }
        async function askNow(how = {}) {
          const p = provider();
          const brief = s.question.trim();
          // In the build mode the building's facts and the level of detail open the brief (decision F43 b); facts alone are enough to start.
          // A check may start from the photos alone.
          const question = how.back === true ? stepWriter.backQuestion(s.changeset, brief) : building() ? [factsBlock(), brief].filter(Boolean).join('\n\n') : checking() && !brief ? t('ai.check.question.default') : brief;
          if (s.busy || !p || !(building() ? brief || factsGiven() : checking() ? brief || s.attachments.length : brief)) return;
          // A project that allows only local models (Dataregium's F29 a) refuses a cloud provider for its model, before anything is sent.
          try { await D.require('data/ai-policy').closedTo(p, [options.datasetId].concat(withPictures() ? s.attachments.map((a) => a.dataset) : [], Array.from(s.facts).filter(([, text]) => question.includes(text)).map(([id]) => id)).filter(Boolean)); } catch (err) { s.error = String((err && err.message) || err); render(); return; }
          s.busy = true; s.error = ''; s.answer = ''; s.steps = []; s.elements = []; s.usage = null; s.none = false; s.lastQuestion = s.question;
          const logged = await logOwn('ask_model', t('ailog.panel.ask'), { question }, false, p);
          run.start(); render();
          abort = new AbortController();
          try {
            // Before the AI reads the model: its text is scanned once per version for what looks like instructions to an AI. The
            // findings are shown and told to the AI as data; the question still goes.
            s.injection = await injection.scan(options.datasetId).catch((err) => { D.log('ai', 'the scan for instructions to an AI failed', err); return null; });
            if (s.injection && s.injection.count) log(t('ai.injection.log', { n: i18n.formatNumber(s.injection.count) }), 'warn');
            render();
            const out = await agent.ask({ provider: p, datasetId: options.datasetId, question, history: s.history, injection: s.injection ? Number(s.injection.count) || 0 : 0, changeset: changing() ? s.changeset : null, build: building(), check: checking(), findings: checking() ? s.findings : undefined, ids: building() ? await requirements() : null, images: withPictures() ? s.attachments.map((a, i) => ({ mediaType: a.mediaType, data: a.data, caption: captionOf(a, i + 1), name: a.name, where: a.where, when: a.when, dataset: a.dataset })) : undefined, ask: building() ? run.ask(askPerson) : undefined, confirm: confirmTaking, script: run.ask(D.require('ui/bearbeta/script-approval').approve), server: await server.forRun({ changing: changing() && !checking(), provider: p, signal: abort.signal }), signal: abort.signal, onEvent: (ev) => { run.event(ev); if (ev.type === 'tool') { s.steps.push(ev.step); renderSteps(); } } });
            logged.end({ state: out.stopped === 'cancelled' ? 'stopped' : 'done' });
            s.answer = out.answer; s.left = out.leftOut; s.steps = out.steps; s.elements = out.elements; s.usage = out.usage;
            // A change or a build that ended without a step says so, with the AI's words (B-83).
            s.none = (s.mode === 'change' || s.mode === 'build') && !s.changeset.ops.length && out.stopped !== 'cancelled';
            // The next question continues the conversation, but only the words: the tool traffic is not carried on.
            const local = await D.require('data/ai-policy').keepsHere(p); s.history = s.history.concat([{ role: 'user', content: how.back === true ? brief : question, local }, { role: 'assistant', content: out.answer, local }]).slice(-10);
            s.exchanges.push({ question: how.back === true ? brief : question, answer: out.answer, elements: out.elements.length });
            if (changing()) {
              // A preview shows one change set; a changed set needs a new one.
              if (out.steps.some((step) => stepWriter.changes(step.name))) await dropPreview();
              log(t('ai.log.changes', { n: i18n.formatNumber(s.changeset.ops.length), tools: String(out.steps.length) }), out.stopped === 'answered' ? 'ok' : 'warn');
              if (checking()) log(t('ai.check.log', { n: i18n.formatNumber(s.findings.findings.length) }), 'ok');
            } else log(t('ai.log.answered', { tools: String(out.steps.length), input: i18n.formatNumber(out.usage.input), output: i18n.formatNumber(out.usage.output) }), out.stopped === 'answered' ? 'ok' : 'warn');
            await idb.setSetting(LAST_SETTING, p.id);
          } catch (err) { logged.end({ state: 'error', error: String((err && err.message) || err) }); fail(err); }
          await knowCde();
          run.stop();
          abort = null; s.busy = false; s.question = ''; render();
        }
        function cancel() { if (abort) abort.abort(); }
        /** Skicka tillbaka till AI:n (P-419): the change set with the person's comment, in the mode that changes the model. */
        async function sendBack() {
          const comment = s.back.text.trim();
          if (s.busy || !comment || !s.changeset.ops.length || !provider()) return;
          if (!building()) s.mode = 'change';
          s.question = comment; s.back = { open: false, text: '' };
          if (options.onBack) options.onBack();
          await askNow({ back: true });
          // A run that failed gives the comment back.
          if (s.error && s.errorAt !== 'changes') { s.back = { open: true, text: comment }; render(); }
        }
        /** The AI wants to take away steps that the person made: asked first (P-594). @param {number} n */
        const confirmTaking = (n) => overlays.dialog.confirm(t('changes.ai.take', { n }), { title: t('changes.title'), okLabel: t('changes.ai.take.ok'), danger: true });
        /** Rensa samtalet: the answer, the words before it and the findings; findings are asked about first. */
        async function clearTalk() {
          const n = s.findings.findings.length;
          if (s.busy || (n && !(await overlays.dialog.confirm(t('ai.clear.confirm', { n }), { okLabel: t('ai.clear'), danger: true })))) return;
          talk.drop(options.datasetId);
          Object.assign(s, { answer: '', history: [], exchanges: [], steps: [], elements: [], left: [], none: false, usage: null, lastQuestion: '', error: '', findings: checkTools.create(options.datasetId) });
          render();
        }
        /** The last question again, as it was (Fråga igen). */
        function askAgain() { if (s.busy) return; s.question = s.lastQuestion; askNow(); }
        /** The last question back in its box to be changed (Ändra frågan). */
        function refineQuestion() { s.question = s.lastQuestion; s.none = false; render(); aiRun.refine(el, s.lastQuestion); }
        // ---- build mode (decision F43 a): a question to the person, and pictures and drawings as the brief's material ----
        const MAX_IMAGES = 16; const MAX_SIDE = 1600; const MAX_PAGES = 8; const MAX_RAW_BYTES = 4 * 1024 * 1024;
        const { base64Of } = D.require('platform/text');
        /** A question from the AI, shown in the panel until the person answers or closes it. */
        function askPerson(q) {
          return new Promise((resolve) => {
            s.questionBox = { q, resolve: (v) => { s.questionBox = null; resolve(v); render(); } };
            if (q.signal) q.signal.addEventListener('abort', () => { if (s.questionBox) s.questionBox.resolve(null); }, { once: true });
            render();
          });
        }
        /** A picture as a JPEG no larger than MAX_SIDE on its longer side, base64 without the prefix. */
        async function shrink(blob) {
          const bitmap = await createImageBitmap(blob);
          const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          bitmap.close();
          return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
        }
        /** The pages of a scanned drawing as pictures, at most MAX_PAGES. */
        async function pdfPages(bytes, name) {
          const pdf = D.require('engines/pdf');
          await pdf.load();
          const doc = await pdf.open(bytes);
          const out = [];
          for (let pageNo = 1; pageNo <= Math.min(doc.numPages, MAX_PAGES); pageNo++) {
            const canvas = document.createElement('canvas');
            await pdf.render(doc, pageNo, canvas, { width: MAX_SIDE });
            out.push({ name: `${name} (${pageNo})`, mediaType: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.85).split(',')[1], label: 'drawing' });
          }
          return out;
        }
        async function attachFiles(fileList) {
          for (const f of Array.from(fileList || [])) {
            if (s.attachments.length >= MAX_IMAGES) break;
            try {
              if (/pdf$/i.test(String(f.type)) || /\.pdf$/i.test(String(f.name))) s.attachments = s.attachments.concat((await pdfPages(new Uint8Array(await f.arrayBuffer()), f.name)).slice(0, MAX_IMAGES - s.attachments.length));
              else if (/^image\//.test(String(f.type))) {
                const bytes = new Uint8Array(await f.arrayBuffer());
                const meta = /jpe?g$/i.test(String(f.type)) ? exifOf(bytes) : {};
                // A picture the browser cannot decode (an odd JPEG from a camera) still goes along as it is, up to MAX_RAW_BYTES.
                let picture = null;
                try { picture = { mediaType: 'image/jpeg', data: await shrink(new Blob([bytes], { type: f.type })) }; } catch (err) {
                  if (!/^image\/(jpeg|png|webp|gif)$/.test(String(f.type)) || bytes.length > MAX_RAW_BYTES) throw err;
                  picture = { mediaType: String(f.type), data: base64Of(D.require('data/exif').strip(bytes)) };
                }
                s.attachments.push(Object.assign({ name: f.name, label: s.nextLabel }, picture, meta));
              }
            } catch (err) { fail(err); }
          }
          render();
        }
        /** The pictures of an image collection (their previews), for example those taken with Dataspatium Mobil. */
        async function addPictures(datasetId) {
          if (!datasetId) return;
          const handle = await datasets.ensureOpen(datasetId);
          // The collection's own columns carry the position and the time of each picture (the images importer reads them from EXIF).
          const r = await handle.engine.exec('select fil, lat, lon, altitud, datum from data limit ' + MAX_IMAGES).catch(() => handle.engine.exec('select fil from data limit ' + MAX_IMAGES));
          const files = D.require('data/dataset-files');
          for (const row of (r[0] ? r[0].values : [])) {
            if (s.attachments.length >= MAX_IMAGES) break;
            const name = String(row[0]);
            const f = (await files.read(datasetId, name, 'preview').catch(() => null)) || (await files.read(datasetId, name, 'thumb').catch(() => null));
            if (!f) continue;
            const where = row[1] !== null && row[1] !== undefined && row[2] !== null && row[2] !== undefined && Number.isFinite(Number(row[1])) && Number.isFinite(Number(row[2]))
              ? { lat: Number(row[1]), lon: Number(row[2]), alt: row[3] === null || row[3] === undefined || !Number.isFinite(Number(row[3])) ? null : Number(row[3]) } : null;
            try { s.attachments.push(Object.assign({ name, dataset: datasetId, mediaType: 'image/jpeg', data: await shrink(new Blob([f.bytes], { type: f.type })), label: s.nextLabel }, where ? { where } : null, row[4] ? { when: String(row[4]) } : null)); } catch (err) { fail(err); }
          }
          render();
        }
        /** Facts from a dataset into the brief (F43 b): a footprint from the map or measurements from a field form, as text. */
        async function addFacts(datasetId) {
          if (!datasetId) return;
          s.factsNote = null;
          try {
            // The ground heights only when the person has turned them on: a call to Lantmäteriet with their key, after consent.
            const got = await D.require('ai/build-input').facts(datasetId, { heights: !!(building() && s.factsHeights && s.heightsSource) });
            // What stands there from the same dataset is replaced, unless the person has written in it (G560).
            const was = s.facts.get(datasetId); const again = !!was && s.question.includes(was);
            s.question = again ? s.question.replace(/** @type {string} */ (was), () => got.text) : (s.question ? s.question.replace(/\s+$/, '') + '\n\n' : '') + got.text;
            s.facts.set(datasetId, got.text);
            s.factsNote = { kind: 'ok', text: t(again ? 'ai.build.facts.again' : 'ai.build.facts.added', { name: got.name, n: i18n.formatNumber(got.rows), g: i18n.formatNumber(got.geometries) }) };
            log(t('ai.build.facts.added', { name: got.name, n: i18n.formatNumber(got.rows), g: i18n.formatNumber(got.geometries) }), 'ok');
            if (got.heights) log(t('ai.build.facts.heights.added', { h: i18n.formatNumber(got.heights) }), 'ok');
            if (got.heightsError) {
              const text = t('ai.build.facts.heights.failed', { error: got.heightsError }); log(text, 'warn');
              s.factsNote = { kind: 'warn', text: text + ' ' + t('ai.build.facts.heights.without'), key: got.heightsCode === 'key' };
            }
          } catch (err) { fail(err); }
          render();
        }
        /** The heights' key asked for where the person is; with it the facts are read anew, with the heights (G559). */
        async function heightsKey() {
          if (await D.require('ui/viz/basemap-choice').ensure('ortho-se', { title: t('heights.key'), help: 'heights.key.help' })) await addFacts(s.factsFrom);
        }
        /** What came of Lägg till uppgifterna, at the button. */
        const factsNote = () => (s.factsNote ? h('div', { class: 'dm-row-wrap' },
          h('p', { class: s.factsNote.kind === 'warn' ? 'dm-warn dm-small' : 'dm-help dm-xs', role: 'status', 'data-ai-facts-note': s.factsNote.kind, text: s.factsNote.text }),
          s.factsNote.key ? basic.button({ label: t('ai.build.facts.heights.key'), icon: 'key-round', size: 'sm', title: t('ai.build.facts.heights.key.hint'), 'data-ai-facts-key': '', onClick: () => { heightsKey().catch((err) => { fail(err); render(); }); } }) : null) : null);
        // ---- the building's facts, the level of detail and the captions (decision F43 b: plain words, the ISO 19650 notions behind them) ----
        const FOUNDATIONS = ['slab', 'crawl', 'basement', 'piers']; const ROOFS = ['gable', 'hip', 'shed', 'flat', 'mansard'];
        const DETAILS = ['sketch', 'main', 'detailed']; const LABELS = ['photo', 'north', 'east', 'south', 'west', 'inside', 'drawing'];
        // The purpose picks the level of detail and the IDS file it starts from; the person may change both afterwards.
        const PURPOSES = ['volume', 'permit', 'climate', 'management', 'waste', 'other'];
        const PURPOSE_DEFAULTS = { volume: ['sketch', 'SE-Dataspatium_Grund.ids'], permit: ['main', 'SE-Dataspatium_Bygglov.ids'], climate: ['main', 'SE-Dataspatium_Klimatdeklaration.ids'],
          management: ['detailed', 'SE-Dataspatium_Grund.ids'], waste: ['detailed', 'SE-Dataspatium_Avfallshantering.ids'], other: ['main', ''] };
        const STAGES = ['feasibility', 'proposal', 'documents', 'construction', 'existing'];
        // The app's IDS files (analysis/ids-presets) of the country for modelling (data/country, B-131), by file name; their titles
        // label the choice once read. A purpose whose file belongs to another country starts without one.
        const idsFiles = () => D.assets.names(idsPresets.PREFIX).filter((n) => /\.ids$/i.test(n) && D.require('data/country').idsShown(n)).map((n) => n.slice(idsPresets.PREFIX.length)).sort();
        function choosePurpose(v) {
          s.form.purpose = PURPOSES.includes(v) ? v : '';
          const d = PURPOSE_DEFAULTS[s.form.purpose];
          if (d) { s.detail = d[0]; s.ids = idsFiles().includes(d[1]) ? d[1] : ''; }
          render();
        }
        /** The IDS file the brief names, as the name and text the preview takes; null without one or when it cannot be read. */
        async function requirements() {
          if (!s.ids) return null;
          try { const got = await idsPresets.load(idsPresets.PREFIX + s.ids); return { name: got.name, text: got.text }; } catch (err) { log(String((err && err.message) || err), 'warn'); return null; }
        }
        const factsGiven = () => Object.values(s.form).some((v) => String(v || '').trim());
        /** The building's facts and the level of detail as the opening of the brief. */
        function factsBlock() {
          const f = s.form; const parts = [];
          const add = (key) => { const v = String(f[key] || '').trim(); if (v) parts.push(`${t('ai.build.form.' + key)}: ${v}`); };
          ['building', 'storeys', 'length', 'width', 'height'].forEach(add);
          if (FOUNDATIONS.includes(f.foundation)) parts.push(`${t('ai.build.form.foundation')}: ${t('ai.build.foundation.' + f.foundation)}`);
          if (ROOFS.includes(f.roof)) parts.push(`${t('ai.build.form.roof')}: ${t('ai.build.roof.' + f.roof)}`);
          const level = DETAILS.includes(s.detail) ? s.detail : 'main';
          const lines = parts.length ? [t('ai.build.form.block', { facts: parts.join('; ') })] : [];
          const purpose = f.purpose === 'other' ? String(f.purposeText || '').trim() : PURPOSES.includes(f.purpose) ? t('ai.build.purpose.' + f.purpose) : '';
          if (purpose) lines.push(t('ai.build.purpose.block', { purpose }));
          if (STAGES.includes(f.stage)) lines.push(t('ai.build.stage.block', { stage: t('ai.build.stage.' + f.stage) }));
          lines.push(t('ai.build.detail.block', { level: t('ai.build.detail.' + level), text: t('ai.build.detail.' + level + '.text') }));
          if (s.ids) lines.push(t('ai.build.ids.block', { file: s.ids }));
          return lines.join('\n');
        }
        /** The caption that goes before a picture: what it shows, and where and when it was taken when the file says so. */
        function captionOf(a, n) {
          const bits = [t('ai.build.caption', { n: String(n), label: t('ai.build.label.' + (LABELS.includes(a.label) ? a.label : 'photo')), name: String(a.name || '') })];
          if (a.when) bits.push(t('ai.build.caption.when', { when: String(a.when) }));
          if (a.where && Number.isFinite(a.where.lat) && Number.isFinite(a.where.lon)) {
            bits.push(t('ai.build.caption.where', { lat: a.where.lat.toFixed(5), lon: a.where.lon.toFixed(5) }));
            if (Number.isFinite(a.where.alt)) bits.push(t('ai.build.caption.alt', { alt: String(Math.round(a.where.alt)) }));
          }
          return bits.join(', ');
        }
        /** Position and time out of a JPEG's EXIF, for the caption; nothing when the file has none. */
        function exifOf(bytes) {
          try {
            const meta = D.require('data/exif').parse(bytes);
            const out = {};
            if (meta && Number.isFinite(meta.lat) && Number.isFinite(meta.lon)) out.where = { lat: meta.lat, lon: meta.lon, alt: Number.isFinite(meta.altitude) ? meta.altitude : null };
            if (meta && meta.dateTimeOriginal) out.when = meta.dateTimeOriginal;
            return out;
          } catch (_e) { return {}; }
        }
        function formView() {
          const field = (key, type) => {
            const el = /** @type {any} */ (h('dm-input', { label: t('ai.build.form.' + key), type: type || 'text', placeholder: key === 'building' ? t('ai.build.form.building.placeholder') : '', 'data-ai-form': key }));
            el.value = s.form[key];
            el.addEventListener('input', () => { s.form[key] = String(el.value || ''); });
            return el;
          };
          const choice = (key, prefix, keys) => basic.select(t('ai.build.form.' + key), [{ value: '', label: t('ai.build.form.unknown') }].concat(keys.map((k) => ({ value: k, label: t(prefix + k) }))), s.form[key], (v) => { s.form[key] = v; }, { 'data-ai-form': key });
          return h('div', { class: 'dm-stack-xs', 'data-ai-form-box': '' },
            h('strong', { class: 'dm-small', text: t('ai.build.form') }),
            h('p', { class: 'dm-help dm-xs', text: t('ai.build.form.hint') }),
            h('div', { class: 'dm-row-wrap' }, field('building'), field('storeys', 'number')),
            h('div', { class: 'dm-row-wrap' }, field('length', 'number'), field('width', 'number'), field('height', 'number')),
            h('div', { class: 'dm-row-wrap' }, choice('foundation', 'ai.build.foundation.', FOUNDATIONS), choice('roof', 'ai.build.roof.', ROOFS),
              basic.select(t('ai.build.detail'), DETAILS.map((k) => ({ value: k, label: t('ai.build.detail.' + k) })), s.detail, (v) => { s.detail = DETAILS.includes(v) ? v : 'main'; }, { 'data-ai-detail': '', title: t('ai.build.detail.hint') })),
            purposeRow());
        }
        /** Purpose, stage and the IDS file of the brief (the brief's own section of the form). */
        function purposeRow() {
          const purpose = basic.select(t('ai.build.purpose'), [{ value: '', label: t('ai.build.form.unknown') }].concat(PURPOSES.map((k) => ({ value: k, label: t('ai.build.purpose.' + k) }))), s.form.purpose, choosePurpose, { 'data-ai-form': 'purpose', title: t('ai.build.purpose.hint') });
          let own = null;
          if (s.form.purpose === 'other') {
            own = /** @type {any} */ (h('dm-input', { label: t('ai.build.purpose.text'), 'data-ai-form': 'purposeText' }));
            own.value = s.form.purposeText;
            own.addEventListener('input', () => { s.form.purposeText = String(own.value || ''); });
          }
          const stage = basic.select(t('ai.build.stage'), [{ value: '', label: t('ai.build.form.unknown') }].concat(STAGES.map((k) => ({ value: k, label: t('ai.build.stage.' + k) }))), s.form.stage, (v) => { s.form.stage = STAGES.includes(v) ? v : ''; }, { 'data-ai-form': 'stage', title: t('ai.build.stage.hint') });
          const files = idsFiles();
          const ids = basic.select(t('ai.build.ids'), [{ value: '', label: t('ai.build.ids.none') }].concat(files.map((n) => ({ value: n, label: s.idsTitles[n] || n.replace(/\.ids$/, '') }))), files.includes(s.ids) ? s.ids : '', (v) => { s.ids = files.includes(v) ? v : ''; }, { 'data-ai-ids': '', title: t('ai.build.ids.hint') });
          return h('div', { class: 'dm-row-wrap' }, purpose, own, stage, ids);
        }
        function heightsSwitch() {
          const sw = /** @type {any} */ (h('dm-switch', { label: t('ai.build.facts.heights.switch'), title: t('ai.build.facts.heights.hint'), 'data-ai-facts-heights': '' }));
          sw.checked = !!s.factsHeights;
          sw.addEventListener('change', () => { s.factsHeights = !!sw.checked; });
          return sw;
        }
        function attachRow() {
          const input = /** @type {any} */ (h('input', { type: 'file', accept: 'image/*,.pdf', multiple: '', hidden: '', 'data-ai-attach-input': '' }));
          input.addEventListener('change', () => { attachFiles(input.files); input.value = ''; });
          const albums = s.albums || [];
          const pick = albums.length ? basic.select(t('ai.build.pictures'), [{ value: '', label: '–' }].concat(albums.map((a) => ({ value: a.id, label: a.name }))), s.picturesFrom, (v) => { s.picturesFrom = v; render(); }) : null;
          const labelPick = basic.select(t('ai.build.label'), LABELS.map((k) => ({ value: k, label: t('ai.build.label.' + k) })), s.nextLabel, (v) => { s.nextLabel = LABELS.includes(v) ? v : 'photo'; }, { 'data-ai-label': '' });
          // A check sends the pictures with its question, not with a brief; the material and the ground heights belong to the brief.
          const hint = t(checking() ? 'ai.check.attach.hint' : 'ai.build.attach.hint');
          return h('div', { class: 'dm-stack-xs', 'data-ai-attachments': String(s.attachments.length) },
            h('div', { class: 'dm-row-end' },
              labelPick,
              basic.button({ label: t('ai.build.attach'), icon: 'images', size: 'sm', title: hint, 'data-ai-attach': '', onClick: () => input.click() }),
              pick, pick ? basic.button({ title: t('tip.ai.pictures'), label: t('ai.build.pictures.add'), icon: 'image', size: 'sm', disabled: !s.picturesFrom, 'data-ai-pictures-add': '', onClick: () => addPictures(s.picturesFrom) }) : null, input,
              s.material && building() && D.has('data/model-material') ? basic.button({ label: t('ai.build.material'), icon: 'upload', size: 'sm', title: t('ai.build.material.hint'), loading: s.uploading, disabled: !s.question.trim() && !s.attachments.length, 'data-ai-material': '', onClick: uploadMaterial }) : null),
            s.tables.length ? h('div', { class: 'dm-row-end' },
              basic.select(t('ai.build.facts'), [{ value: '', label: '–' }].concat(s.tables.map((d) => ({ value: d.id, label: d.name }))), s.factsFrom, (v) => { s.factsFrom = v; s.factsNote = null; render(); }),
              basic.button({ label: t('ai.build.facts.add'), icon: 'table', size: 'sm', disabled: !s.factsFrom, title: t(checking() ? 'ai.check.facts.hint' : 'ai.build.facts.hint'), 'data-ai-facts-add': '', onClick: () => addFacts(s.factsFrom) }),
              s.heightsSource && building() ? heightsSwitch() : null) : null,
            factsNote(),
            building() && s.factsFrom ? siteView() : null,
            s.attachments.length ? h('div', { class: 'dm-row-wrap' }, s.attachments.map((a, i) => h('dm-badge', { text: a.label && a.label !== 'photo' ? `${a.name} · ${t('ai.build.label.' + a.label)}` : a.name, title: t('ai.build.remove'), 'data-ai-attachment': a.name, 'data-ai-attachment-label': a.label || 'photo', onclick: () => { s.attachments.splice(i, 1); render(); } }))) : null,
            h('p', { class: 'dm-help dm-xs', text: s.attachments.length ? t(checking() ? 'ai.check.consent' : 'ai.build.consent', { n: i18n.formatNumber(s.attachments.length) }) : hint }));
        }
        /** The chosen dataset's place on a map, with the orthophoto a choice away. */
        function siteView() {
          site.setDataset(s.factsFrom);
          setTimeout(() => site.refresh(), 0);
          return site.el;
        }
        function questionView() { return aiRun.questionBox(s.questionBox.q, s.questionBox.resolve); }
        /** The elements of the answer into the shared selection, which the 3D view and the table follow. */
        async function mark() {
          if (!s.elements.length) return;
          const made = await selection.setFromWhere(options.datasetId, `id in (${s.elements.map(Number).filter(Number.isFinite).join(', ')})`, [], t('ai.selection.label'));
          if (made && options.onMarked) options.onMarked(made);
          overlays.toast.show(made ? t('selection.made', { n: i18n.formatNumber(made.rowids.length) }) : t('selection.none'), { kind: made ? 'ok' : 'info' });
        }

        /** The checks before and after the change set (P-822), tried on the previewed file when the person asks. */
        const compared = checkChanges.create({ datasetId: options.datasetId, bytes: () => (s.preview && s.preview.bytes) || null, onMarked: options.onMarked, mark: options.mark, log: (msg, kind) => log(msg, kind), active: () => s.changeset.ops.length > 0, render: () => { if (!gone) render(); } });

        // ---- the change set ------------------------------------------------------------------------------------
        /** New elements green, changed ones yellow, for the 3D view. @param {any} report */
        function colorsOf(report) {
          const ids = (list) => (list || []).map((e) => Number(e.id)).filter(Number.isFinite);
          return [{ kind: 'added', color: cssColor('--dm-change-added'), ids: ids(report && report.created) }, { kind: 'changed', color: cssColor('--dm-change-changed'), ids: ids(report && report.changed) }].filter((g) => g.ids.length);
        }
        /** What a change of type brought (P-987), read beside the drawing and shown when it is there. */
        async function tellTypes(preview, ops) {
          preview.receipt = await D.require('ui/bearbeta/type-receipt').read(options.datasetId, ops, preview);
          if (preview.receipt && !gone && s.preview === preview) render();
        }
        /** The preview goes; a proposal already sent stays in view, as sent earlier, for its trial, approval and adoption on the server. */
        async function dropPreview() {
          clearTimeout(autoTimer);
          const had = !!s.preview || held;
          s.preview = null; held = false; ifcOps.forgetPreview();
          if (s.proposed) s.proposed.past = true;
          if (had && options.preview) await options.preview(null);
        }
        /** What Förhandsvisa waits for: the parts of Python being fetched and how far (as the top bar says it), or Python's start. */
        const fetchEl = h('p', { class: 'dm-help dm-xs', role: 'status', 'data-ai-fetching': '' });
        function sayFetched() {
          if (!s.previewing) return;
          const bridge = D.has('data/python-bridge') ? D.require('data/python-bridge').bridge : null;
          fetchEl.textContent = (D.downloads ? D.downloads.describe(t, i18n.formatBytes) : '') || (bridge && bridge.state === 'starting' ? t('python.status.starting') : '');
        }
        const unfetch = [D.downloads ? D.downloads.onChange(sayFetched) : null, D.has('data/python-bridge') ? D.require('data/python-bridge').bridge.on((type) => { if (type === 'state') sayFetched(); }) : null];
        /** The change set on a copy of the model: the candidate drawn in 3D and the wheel's report shown. The dataset is untouched. */
        function previewNow(byItself = false) { if (!s.previewing) trying = tryNow(byItself); return trying; }
        /** The trial under way, or the last. @type {Promise<any>} */ let trying = Promise.resolve();
        async function tryNow(byItself = false, again = false) {
          if (s.previewing || s.busy || !s.changeset.ops.length) return;
          // One waiting to start by itself would find that it may not (a model from a server) and take this one away again.
          clearTimeout(autoTimer);
          // What the core refused before is not in the picture; it stands in the list with its word until the person takes it out.
          if (byItself !== true && !again) checks.retry(s.changeset.ops);
          const asked = markOf(s.changeset); const t0 = performance.now(); const part = checks.drawn(asked.ops); const aside = part.ops.length < asked.n; if (!part.ops.length) return;
          const wrong = aside ? { error: s.error, errorAt: s.errorAt, failed: s.failed } : { error: '' };
          s.previewing = true; Object.assign(s, wrong); sayFetched(); render();
          try {
            const out = await ifcOps.previewChangeset(options.datasetId, writeTools.toModel(aside ? Object.assign({}, s.changeset, { ops: part.ops }) : s.changeset), Object.assign({ ids: building() ? await requirements() : null, changesetId: s.changeset.id, near: 'later' }, byItself === true ? { ask: false } : {}));
            if (byItself === true) { if (performance.now() - t0 > AUTO.ms) tooSlow = true; } else { triedByPerson = true; tooSlow = false; }
            // A step came or went meanwhile: the preview is of another change set than the one shown.
            const now = markOf(s.changeset);
            if (gone || now.cs !== asked.cs || now.n !== asked.n || now.last !== asked.last) { s.previewing = false; if (!gone) render(); return; }
            s.preview = { report: out.report || {}, bytes: out.bytes, server: null, kept: !!out.kept, check: out.later ? 'waiting' : '', at: aside ? part.at : null }; held = false;
            // Tried on the file as it is now: the steps rest on it from here on.
            if (s.moved && keeper) { keeper.rebase(); keeper.keep(s.changeset, s.mode, sentAs()); }
            s.moved = false;
            tellTypes(s.preview, s.changeset.ops.slice());
            shownPreview = { bytes: out.bytes, colors: colorsOf(out.report), steps: asked.n, refs: { of: asked.cs, first: asked.ops[0], ids: new Map(((out.report && out.report.created) || []).filter((r) => r && r.ref).map((r) => [Number(r.id), part.refs(String(r.ref))])), made: colorsOf(out.report).filter((g) => g.kind === 'added').flatMap((g) => g.ids) } };
            const drawn = s.preview;
            try { if (options.preview) await options.preview(shownPreview); } finally { checkOf(drawn, out.later, asked.ops); }
            compared.previewed();
            // Nothing goes to the server before it has been tried here.
            if (aside) { /* the server is asked of steps that can all be done */ } else if (out.later) checkRun.then(() => { if (!gone && s.preview === drawn && !drawn.report.unfinished && !faulty()) return precheckOf(out.bytes); return null; }).catch((err) => D.log('ai-panel', 'the server\'s check', err));
            else await precheckOf(out.bytes);
          } catch (err) {
            // It failed on steps that are not the ones shown any more: nothing of it is said of those (G432).
            const now = markOf(s.changeset); if (gone || now.cs !== asked.cs || now.n !== asked.n || now.last !== asked.last) { D.log('ai-panel', 'a preview of steps since changed', err); s.previewing = false; if (!gone) render(); return; }
            if (byItself === true) { held = false; if (err && err.name === 'ConsentError') tooSlow = true; if (options.preview) await Promise.resolve(options.preview(null)).catch(() => {}); }
            failChange(err, part.at); if (err && err.code === 'model.large') await onServer.tooLarge();
            // A step that the core refused is told, and the others are drawn without it.
            const k = s.failed - 1; if (coreError(String((err && err.message) || err)) && k >= 0 && k < asked.n) { checks.refuse(asked.ops, k, s.failedWhy); s.previewing = false; await tryNow(byItself, true); if (!gone) render(); return; }
          }
          s.previewing = false; render();
        }
        /**
         * What is checked of a change once it is drawn (B-437): the preview says so until it is done, and is not approved before.
         * @param {any} preview @param {(() => Promise<{report: any, failed: boolean}>)|null|undefined} later as data/ifc-ops previewChangeset gives it
         */
        function checkOf(preview, later, ops) {
          const settle = (/** @type {any} */ got) => checks.settle(ops, { errors: Number(got.report.errors) || 0, ...whyOf(got.report), failed: got.failed || !!got.report.unfinished });
          if (!later) { checkRun = settle({ report: preview.report, failed: false }); return; }
          // A model too large to be tried says so among the notes, and is not said to be checked.
          checkRun = later().then((got) => { const { clashes } = got.report; preview.report = got.report; preview.kept = !!got.kept; preview.check = got.failed || got.report.unfinished ? 'failed' : clashes && clashes.untried ? '' : 'done'; if (gone || s.preview !== preview) return null; render(); return settle(got); });
        }
        const CHECK_ICONS = { waiting: 'loader-circle', done: 'check', failed: 'triangle-alert' };
        /** The check under way, or the last. @type {Promise<any>} */ let checkRun = Promise.resolve();
        const unchecked = () => !!s.preview && s.preview.check === 'waiting';
        /** What the first fault of a report is, in words, with the thing it is about and without. @param {any} report */
        const whyOf = (report) => { const [one] = Number(report.errors) > 0 && Array.isArray(report.findings) ? findingWords.linesOf(report.findings) : []; return one ? { why: String(one.line), cause: findingWords.lineOf(one.finding, '') } : { why: '' }; };
        /** The queue of the steps' checks (B-437, ui/bearbeta/step-checks): which steps are checked, which wait, and which one is at fault. */
        const checks = stepChecks.create({
          changed: () => { if (!gone) render(); }, key: () => `${s.changeset.id}|${datasets.contentMarker(options.datasetId)}`,
          attempt: async (ops) => {
            try { const { report } = await ifcOps.previewChangeset(options.datasetId, writeTools.toModel(Object.assign({}, s.changeset, { ops })), { aside: true, ask: false }); return { errors: Number(report.errors) || 0, ...whyOf(report) }; } catch (err) {
              const core = coreError(String((err && err.message) || err)); if (core && Number(core.step)) return { errors: 1, step: Number(core.step), why: coreWords.whyOf(core.message) };
              D.log('ai-panel', 'the search for the step at fault', err); return { errors: 0, failed: true };
            }
          },
        });
        /** The steps at fault, by their places; nothing is approved or sent while there is one. */ const atFault = () => checks.bad(s.changeset.ops); const faulty = () => atFault().length > 0;
        /** What the steps at fault made and changed in the picture, by the core's own record of each step. @returns {number[]} */
        const faultIds = () => {
          const at = atFault(); const p = s.preview; const steps = at.length && p && p.report && Array.isArray(p.report.steps) ? p.report.steps : [];
          return [...new Set(steps.filter((/** @type {any} */ x) => x && at.includes(p.at ? p.at[Number(x.step) - 1] : Number(x.step) - 1)).flatMap((/** @type {any} */ x) => [...(x.created || []), ...(x.changed || [])]).map(Number))];
        };
        /** What is said of a change set with a step at fault beside the core's own refusal; empty without one. @param {boolean} [brief] for the strip at the view: which step and what was found, the rest being in the panel @param {boolean} [marked] without the thing, when that is marked in the drawing */
        function faultText(brief = false, marked = false) {
          const at = atFault(); if (!at.length) return checks.looking() ? t('changes.check.looking') : ''; const marks = checks.of(s.changeset.ops);
          if (brief) return s.error && s.errorAt === 'changes' ? s.error : at.length === 1 && marked && marks[at[0]].cause && faultIds().length ? t('changes.check.fault.cause', { step: i18n.formatNumber(at[0] + 1), why: marks[at[0]].cause }) : at.length === 1 && marks[at[0]].why ? t('changes.check.fault.why', { step: i18n.formatNumber(at[0] + 1), why: marks[at[0]].why }) : t('changes.check.fault', { n: at.length, steps: at.map((i) => i18n.formatNumber(i + 1)).join(', ') });
          const others = marks.filter((m) => m.state !== 'failed' && m.state !== 'rests').length;
          return [s.error && s.errorAt === 'changes' ? '' : t('changes.check.fault', stepNumbers(at)), others ? t(marks.some((m) => m.state === 'waiting') ? 'changes.check.others.waiting' : 'changes.check.others', { n: others }) : ''].filter(Boolean).join(' ');
        }
        let tooSlow = false; let autoTimer = 0; let fileSize = -1;
        /** The view keeps a preview's drawing though the change set has moved on (a new one is on its way). */ let held = false;
        /**
         * Whether the change set may be previewed by itself (AUTO): the person has previewed in this session, Python runs, the steps
         * need nothing fetched and the model does not come from a server, whose precheck asks for the person's own press.
         */
        const mayAuto = () => {
          if (!options.auto || !options.auto() || !(triedByPerson || (D.has('data/python-bridge') && D.require('data/python-bridge').bridge.modelsOpen)) || tooSlow || s.busy || s.approving || s.cde || s.mode !== 'change' || !s.changeset.ops.length) return false;
          if (s.changeset.ops.some((op) => LIBRARY_STEPS.includes(op.tool) || op.tool === 'compute_quantities')) return false;
          const bridge = D.has('data/python-bridge') ? D.require('data/python-bridge').bridge : null;
          return !!bridge && (bridge.state === 'ready' || bridge.state === 'busy');
        };
        /** After a step: the preview comes by itself where it is quick, and the drawing before it stays meanwhile; else it goes. */
        async function stepped() {
          clearTimeout(autoTimer); checks.stop();
          if (!mayAuto()) { await dropPreview(); return; }
          if (s.preview && options.preview) { held = true; await options.preview({ colors: [], keep: true }); }
          s.preview = null;
          clearTimeout(autoTimer);
          autoTimer = setTimeout(autoRun, AUTO.wait);
        }
        async function autoRun() {
          clearTimeout(autoTimer);
          if (gone) return;
          if (!mayAuto()) { if (!s.approving) await dropPreview(); return; }
          const state = options.auto ? options.auto() : '';
          if (s.previewing || state === 'wait' || D.require('data/python-bridge').bridge.state === 'busy') { autoTimer = setTimeout(autoRun, AUTO.wait); return; }
          if (fileSize < 0) {
            // The model can be removed while the step waited: then there is nothing to show.
            let own; try { own = await D.require('data/model').original(options.datasetId); } catch (err) { D.log('ai', 'the preview by itself', err); return; }
            if (gone) return;
            fileSize = own && own.bytes ? own.bytes.length : Infinity;
          }
          if (fileSize > AUTO.bytes && !D.require('data/python-bridge').bridge.modelsOpen) { await dropPreview(); return; }
          await previewNow(true);
        }
        /** What the server takes of steps, which decides whether they can go to it. @param {any} connector signed in */
        async function knowServer(connector) {
          s.opsForm = await opencde.opsForm(connector).catch(() => null);
          s.opsTools = await opencde.opsTools(connector).catch(() => null); s.mostCopies = (await opencde.mostCopies(connector).catch(() => null)) || s.mostCopies; s.opsRefused = ''; s.opsRefusedStep = null;
          // An older core knows an operation by name and not all it does now: the forms of the slabs built up tell which steps those are (P-3319).
          s.catalogue = await opencde.opsCatalogue(connector).catch(() => null); s.slabForms = null; const needs = D.require('ai/op-needs');
          if (needs.behind(s.catalogue)) { const ds = await datasets.get(options.datasetId); const id = options.datasetId; s.slabForms = await needs.formsOf(s.changeset.ops, (/** @type {number} */ x) => D.require('data/ifc-step').shape(id + ':' + ((ds && ds.updatedAt) || '') + datasets.waits(id), async () => ((await D.require('data/model').original(id)) || {}).bytes || null, x), async (/** @type {string[]} */ guids) => { const r = await (await datasets.ensureOpen(id)).engine.exec(`select guid, id from data where guid in (${guids.map((g) => `'${g}'`).join()})`); return new Map((r[0] ? r[0].values : []).map((/** @type {any[]} */ v) => [String(v[0]), Number(v[1])])); }); }
        }
        /** The server's precheck of the candidate, for a model fetched from a Dataregium the user is signed in to; its failure is a line, not an error. */
        async function precheckOf(bytes) {
          const meta = await datasets.get(options.datasetId);
          const cde = meta && meta.source && meta.source.cde;
          s.cde = cde && cde.connectorId && cde.projectId ? cde : null;
          if (!s.cde || !s.preview) return;
          const connector = await connectors.get(cde.connectorId);
          if (!connector || !opencde.isOpenCde(connector) || !opencde.signedIn(connector)) return;
          await knowServer(connector);
          // A server that takes a whole file gets one when the change set cannot express everything (decision F124 a).
          s.takesFiles = await opencde.takesFiles(connector).catch(() => false);
          // Dataregium's floor for proposing is the role editor (its F35 a): without it the button is not offered.
          s.canPropose = await opencde.canPropose(connector, cde.projectId).catch(() => true);
          // A server without change proposals is said before the words are written, not after (K49); one that does not answer is not judged.
          s.noProposals = await opencde.capabilities(connector).then((caps) => !opencde.hasExtension(caps, 'ifc_changes'), () => false);
          const mine = s.preview;
          mine.server = { status: 'pending' }; render();
          await onServer.look(connector); if (s.preview !== mine) return;
          try {
            let coded = 0; const kept = async () => { const b = cde.documentId ? await opencde.keptBase(connector, String(cde.documentId), Number(cde.versionIndex)) : null; return b && b.bytes; };
            const report = await opencde.precheck(connector, cde.projectId, () => D.ensure(['share'], () => D.require('data/review-memory').forCheck(bytes, kept, (n) => { coded = n; })), (meta.model && meta.model.file) || 'model.ifc', { onStatus: () => {} });
            if (s.preview !== mine) return;
            mine.server = report ? { status: validation.STATUSES.includes(report.status) ? report.status : 'unknown', counts: validation.counts(report), report, coded } : null;
            if (mine.server && mine.server.status === 'issues') { const server = mine.server; server.before = await validation.errorsBefore(opencde, connector, cde); if (s.preview !== mine) return; }
          } catch (err) { if (s.preview === mine) mine.server = { status: 'failed', error: String((err && err.message) || err) }; }
          render();
        }
        /** Kör på servern (P-2108): the steps on the model's own server, when it says yes. Only what goes there as operations can. */
        const onServer = serverRun.change({
          state: s, ctx, datasetId: options.datasetId, render: () => { if (!gone) render(); }, log, flow,
          busy: () => s.busy || s.previewing || s.approving || s.proposing || faulty() || !!(s.proposed && !s.proposed.past), sum: () => sumOf(s.changeset.ops), know: knowServer,
          held: () => (onlyNames() ? t('ai.change.propose.persons.only') : !s.opsForm ? t('serverrun.noops') : heldBack().join(' ')),
          words: async () => {
            await names.ready(s.changeset.ops); const last = s.exchanges.length ? s.exchanges[s.exchanges.length - 1].question : '';
            return { title: (last || t('ai.change.title')).replace(/\s+/g, ' ').slice(0, 120), description: forServer().ops.map((op) => names.text(op, s.changeset.ops)).join('\n'), hint: t(stepWriter.hasAi(s.changeset) ? 'ai.change.propose.hint.dialog' : 'ai.change.propose.hint.dialog.hand', { project: s.cde.projectName || s.cde.projectId }), lines: forServer().named ? [t('ai.change.propose.persons')] : [] };
          },
          steps: async () => {
            const p = provider(); const cs = Object.assign({}, s.changeset, { ops: forServer().ops });
            return Object.assign({ ops: await guidOps(writeTools.toModel(cs)), madeBy: stepWriter.makersOf(cs), changesetId: cs.id, unnamed: forServer().named > 0 }, stepWriter.madeWith(cs, p && p.model));
          } });
        cdeKnown.then(() => { if (!gone && s.cde) return onServer.resume(); return null; }).catch((err) => D.log('ai-panel', 'the run on the server', err));
        /** The proposal's form: the changes of existing instances, and what only the description can tell. */
        const proposalOf = (report) => (report && report.proposal && Array.isArray(report.proposal.changes) ? changeProposal.withoutNames(report.proposal) : null);
        /** The steps as the server gets them, without persons' names (P-1900). */
        const forServer = () => writeTools.forServer(s.changeset.ops);
        /** Whether every step says nothing but a person: then there is nothing to propose. */
        const onlyNames = () => s.changeset.ops.length > 0 && !forServer().ops.length;
        /** Whether something in the candidate is more than the proposal's changed values tell. @param {any} proposal */
        const beyond = (proposal) => { const un = proposal.unexpressed || {}; return !!(proposal.truncated || un.created || un.deleted || un.relations || un.geometry); };
        /** The steps for a line about them: their numbers in the list, the first ones with their words. @param {number[]} at */
        const stepNumbers = (at) => ({ n: at.length, steps: at.map((i, k) => {
          const words = k < 3 ? names.text(s.changeset.ops[i], s.changeset.ops) : '';
          return String(i + 1) + (words ? ` (${words.length > 80 ? words.slice(0, 79) + '\u2026' : words})` : '');
        }).join(', ') });
        /**
         * Why the steps cannot go to the server as operations, in words: it names the operations it can run (`ops_tools`) and lacks one
         * of the steps', its catalogue is older than what a step asks of its operation (ai/op-needs), a step takes a type from a library that is only in the app (SA-338) or makes more copies than the server's
         * steps may (P-894), or it has refused them already. Empty
         * when nothing holds them back.
         * @returns {string[]}
         */
        function heldBack() {
          const ops = s.changeset.ops; const out = [];
          if (s.opsForm && (s.opsTools || s.catalogue)) {
            const { left } = forServer(); const old = D.require('ai/op-needs').beyond(ops, s.catalogue, s.slabForms);
            const missing = ops.map((op, i) => (left.includes(i) || ((!s.opsTools || s.opsTools.includes(op.tool)) && !old.includes(i)) ? -1 : i)).filter((i) => i >= 0);
            if (missing.length) out.push(t('ai.change.propose.held.tools', stepNumbers(missing)));
          }
          const types = D.require('data/type-library');
          const local = ops.map((op, i) => (LIBRARY_STEPS.includes(op.tool) && op.library && !types.isRemote(op.library) ? i : -1)).filter((i) => i >= 0);
          // The server counts a flat's rooms when it makes it, so a step that names one of them, or what is made after them, would name by guess.
          const late = D.require('ai/op-needs').afterFlat(ops, writeTools.throughRefs); if (late.length) out.push(t('ai.change.propose.held.flat', stepNumbers(late)));
          for (const [key, at] of /** @type {Array<[string, number[]]>} */ ([['', local.filter((i) => ops[i].tool !== 'append_flat')], ['.flat', local.filter((i) => ops[i].tool === 'append_flat')]])) if (at.length) out.push(t('ai.change.propose.held.library' + key, Object.assign(stepNumbers(at), { library: Array.from(new Set(at.map((i) => types.nameOf(ops[i].library)))).join(', ') })));
          const over = tooMany();
          if (over.length) out.push(t('ai.change.propose.held.copies', Object.assign(stepNumbers(over), { most: i18n.formatNumber(mostCopies()) })));
          // The step the server refused by its number holds the rest back as long as it is among them; without a number they all do.
          const at = s.opsRefusedStep ? ops.indexOf(s.opsRefusedStep) : -1;
          if (!out.length && s.opsForm && s.opsRefused && (!s.opsRefusedStep || at >= 0)) out.push(at >= 0 && s.opsRefused === 'ops' ? t('ai.change.propose.held.refused.step', stepNumbers([at])) : t('ai.change.propose.held.refused.' + s.opsRefused));
          return out;
        }
        /** The most copies a step may make: the server's word, else the catalogue's own. */
        const mostCopies = () => s.mostCopies || many.MOST;
        /** The steps that make more copies than the server's steps may, by their places. @returns {number[]} */
        const tooMany = () => (s.opsForm ? s.changeset.ops.map((op, i) => (many.copies(op) > mostCopies() ? i : -1)).filter((i) => i >= 0) : []);
        /** Whether splitting those steps lets all steps go to the server: nothing else holds them back, and each can be split. */
        const splits = () => { const over = tooMany(); return over.length > 0 && heldBack().length === 1 && over.every((i) => many.split(s.changeset.ops[i], mostCopies())); };
        /** Each step with too many copies as several that make the same ones with the same refs, and the preview made again (P-894). */
        async function splitNow() {
          if (s.busy || s.previewing || s.proposing || s.approving || !splits()) return;
          const ops = s.changeset.ops.flatMap((op) => many.split(op, mostCopies()) || [op]);
          if (ops.length > writeTools.MAX_OPS) { failChange(new Error(t('ai.change.propose.split.many', { n: i18n.formatNumber(writeTools.MAX_OPS) }))); render(); return; }
          s.changeset.ops = ops;
          await dropPreview();
          await previewNow();
        }
        /** Whether the steps go to the server as operations. */
        const sendsOps = () => !!s.opsForm && forServer().ops.length > 0 && !heldBack().length;
        /** Whether the proposal goes as the whole candidate file: the change set cannot express it all, and the server takes files. */
        const asFile = (proposal) => !sendsOps() && !onlyNames() && !!s.takesFiles && !!(s.preview && s.preview.bytes) && beyond(proposal);
        /** Whether there is a way at all for the proposal: as operations, as changed values or as a file. */
        const canGo = (proposal) => !onlyNames() && (proposal.changes.length > 0 || sendsOps() || asFile(proposal));
        /** What becomes of the persons' names in the proposal, in words; empty when no step and no value names one. @param {any} proposal */
        function personsText(proposal) {
          const { named, left } = forServer(); if (onlyNames()) return t('ai.change.propose.persons.only');
          if (!named && !proposal.persons) return '';
          return asFile(proposal) ? t('ai.change.propose.persons.file') : [t('ai.change.propose.persons'), left.length ? t('ai.change.propose.persons.left', stepNumbers(left)) : ''].filter(Boolean).join(' ');
        }
        /** One line for the person when the steps stay at home: why, and how the proposal goes instead; empty when they go. */
        function heldText(proposal) {
          const why = heldBack();
          if (!why.length) return '';
          const way = asFile(proposal) ? 'file' : !proposal.changes.length ? 'none' : beyond(proposal) ? 'part' : 'values';
          return why.concat(t('ai.change.propose.held.way.' + way), splits() ? t('ai.change.propose.held.split') : tooMany().length && why.length === 1 ? t('ai.change.propose.held.copies.whole') : []).join(' ');
        }
        /**
         * What the server refused when a proposal carried operations: 'library' for a library it does not reach, 'ops' for an operation or
         * a field it does not know (an older core), null for anything else. The answer's `field` decides where it has one (F290 a). @param {any} err
         */
        const refusedOps = (err) => (!err || (err.status !== 400 && err.status !== 422) ? null : err.field ? (err.field === 'library' ? 'library' : /^ops(_form)?(\[|$)/.test(err.field) ? 'ops' : null) : /\bops\b|\bstep \d|\bwrite tool/i.test(String(err.detail || err.message)) ? 'ops' : null);
        /** The step the server's refusal is about, by its place in the answer ("ops[1]", "ops.1.tool" counted from none, "step 2" from one); null when it does not say. @param {any} err */
        function refusedStep(err) {
          const said = [err.field, err.detail, err.message].map((x) => String(x || '')).join(' ');
          const from0 = /\bops(?:\[|\.)(\d+)/.exec(said); const from1 = from0 ? null : /\bstep (\d+)\b/i.exec(said);
          return s.changeset.ops[forServer().from[from0 ? Number(from0[1]) : from1 ? Number(from1[1]) - 1 : -1]] || null;
        }
        function proposalText(proposal) {
          const un = proposal.unexpressed || {};
          if (asFile(proposal)) return t('ai.change.propose.file', { n: i18n.formatNumber(proposal.changes.length), created: i18n.formatNumber(un.created || 0), deleted: i18n.formatNumber(un.deleted || 0), relations: i18n.formatNumber(un.relations || 0) });
          const lines = [t('ai.change.propose.summary', { n: i18n.formatNumber(proposal.changes.length), m: i18n.formatNumber(Number(proposal.instances) || 0) })];
          if (sendsOps()) lines.push(t('ai.change.propose.ops', { n: i18n.formatNumber(forServer().ops.length) }));
          else if (un.created || un.deleted || un.relations) lines.push(t('ai.change.propose.unexpressed', { created: i18n.formatNumber(un.created || 0), deleted: i18n.formatNumber(un.deleted || 0), relations: i18n.formatNumber(un.relations || 0) }));
          return lines.join(' ');
        }
        /**
         * The previewed change set as a change proposal on Dataregium: a BCF topic with the attribute-level changes as its snippet in
         * the server's form, the base version and the signed-in user as provenance. The model is neither changed nor published.
         * @param {{title: string, description?: string}} [given] the words, when the dialog is not to ask
         * @param {{title?: string, description?: string}|null} [errors] what the server said of the given words, when the dialog comes again
         */
        async function proposeNow(given, errors) {
          const report = s.preview && s.preview.report;
          const proposal = proposalOf(report);
          const cde = s.cde;
          if (s.proposing || s.busy || !proposal || !cde || faulty()) return;
          const withOps = sendsOps();
          const whole = asFile(proposal);
          const held = heldText(proposal);
          const persons = personsText(proposal);
          if (!canGo(proposal)) { failChange(new Error((onlyNames() && persons) || held || t('ai.change.propose.none'))); render(); return; }
          const connector = await connectors.get(cde.connectorId);
          if (!connector) { failChange(new Error(t('cde.err.noconnector', { host: cde.host }))); render(); return; }
          // Before the words are asked for: the sign-in's window opens in the press, and would lie over the dialog.
          try { await D.require('ui/sign-in').ensure(connector.id, { connector }); } catch (err) { failChange(err); render(); return; }
          const project = cde.projectName || cde.projectId;
          const last = s.exchanges.length ? s.exchanges[s.exchanges.length - 1].question : '';
          await names.ready(s.changeset.ops);
          const defaults = { project, title: (last || t('ai.change.title')).replace(/\s+/g, ' ').slice(0, 120), description: (whole ? s.changeset.ops : forServer().ops).map((op) => names.text(op, s.changeset.ops)).join('\n') + '\n\n' + proposalText(proposal) };
          // A proposal on an older version is tried against it: the person knows that a later one has come (G726).
          const later = given ? null : await D.require('api/families/opencde').newerVersion(connector, await datasets.get(options.datasetId)).catch((err) => { D.log('ai-panel', 'the latest version not read', err); return null; });
          const newer = later && later.newer && later.version ? [t('ai.change.propose.newer', { latest: String(later.version.version_index), base: String(cde.versionIndex) })] : [];
          const values = given && !errors ? given : await changeProposal.askWords({ title: given ? given.title : defaults.title, description: given ? given.description || '' : defaults.description, errors, hint: t(stepWriter.hasAi(s.changeset) ? 'ai.change.propose.hint.dialog' : 'ai.change.propose.hint.dialog.hand', { project }), lines: newer.concat([held, persons].filter(Boolean)), help: 'ai' });
          if (!values) return;
          if (whole) { await proposeFile(connector, values, defaults); return; }
          // What leaves the app goes through the review (CLAUDE.md): the steps, the new values and the words of the issue (P-2499).
          const cs = Object.assign({}, s.changeset, { ops: forServer().ops }); let reviewed = /** @type {any} */ (null);
          try {
            reviewed = await review.changeSet(ctx, { changes: proposal.changes, server: connector.name, project, ops: withOps ? writeTools.toModel(cs) : undefined, words: { title: values.title || defaults.title, description: values.description || defaults.description }, datasetId: options.datasetId, connectorId: connector.id, documentId: String(cde.documentId || '') });
          } catch (err) { failChange(err); render(); return; }
          if (!reviewed) return;
          if (!reviewed.changes.length && !withOps) { failChange(new Error(t('cde.propose.none.left'))); render(); return; }
          if (reviewed.dropped) log(t('cde.propose.dropped', { n: i18n.formatNumber(reviewed.dropped) }), 'info');
          s.proposing = true; s.error = ''; render();
          try {
            const p = provider();
            // Who made each step, read with the operations sent, which are the steps one for one (toModel, guidOps).
            const ops = withOps ? reviewed.ops : undefined; const madeBy = withOps ? stepWriter.makersOf(cs) : null; const how = stepWriter.madeWith(cs, p && p.model);
            await flow.send(connector, { title: reviewed.words.title, description: reviewed.words.description, changes: reviewed.changes,
              ...how, ops: ops ? await guidOps(ops) : undefined, madeBy, changesetId: cs.id, unnamed: forServer().named > 0 });
            s.proposed.sent = sumOf(s.changeset.ops);
          } catch (err) {
            const refused = withOps ? refusedOps(err) : null;
            if (refused) { await refusedNow(refused, err, proposal, values); return; }
            const words = changeProposal.refusedWords(err);
            if (words) { D.log('ai-panel', err); s.proposing = false; render(); await proposeNow(values, words); return; }
            failChange(err); if (err && err.status === 403) s.error = t('ai.change.propose.role');
          }
          s.proposing = false; render();
        }
        /** The server refused the operations: the way that is left is offered, and with none the person is told why. */
        async function refusedNow(refused, err, proposal, values) {
          D.log('ai-panel', 'the server refused the operations', err);
          const said = proposalText(proposal);
          s.opsRefused = refused; s.opsRefusedStep = refusedStep(err); s.proposing = false;
          // A server that did not say how many copies a step may make says it in its refusal.
          const most = /\bcopies\b.*\bat most (\d+)/.exec(String(err.detail || err.message || ''));
          if (most && Number(most[1]) > 0) s.mostCopies = Number(most[1]);
          const held = heldText(proposal);
          if (!canGo(proposal)) { failChange(new Error(held)); render(); return; }
          render();
          if (!(await overlays.dialog.confirm(...D.require('ui/careful').of('ai.propose', [held, personsText(proposal)].filter(Boolean).join(' '))))) return;
          await proposeNow({ title: values.title, description: String(values.description || '').replace(said, () => proposalText(proposal)) });
        }
        /**
         * The candidate as a whole file on Dataregium (decision F124 a): through the review as an upload's file, where a choice to change
         * something is made in a copy that holds the candidate, then sent as the topic's own snippet on the base version.
         */
        async function proposeFile(connector, values, defaults) {
          const meta = await datasets.get(options.datasetId);
          const name = (meta && meta.model && meta.model.file) || 'model.ifc';
          const cdeSend = await D.ensure(['dela'], () => D.require('ui/share/cde-send'));
          // The review reads the candidate, not the model as it stands: a name that only the steps have is chosen about too (P-1900).
          const reviewed = await review.review(ctx, [options.datasetId], Object.assign({}, cdeSend.toOf(meta, { versionOf: true }), { model: { id: options.datasetId, bytes: s.preview.bytes } }));
          if (!reviewed) return;
          s.proposing = true; s.error = ''; render();
          try {
            const tr = reviewed.transform[options.datasetId] || {};
            const shareScan = D.require('data/share-scan');
            let bytes = s.preview.bytes;
            if (shareScan.changes(tr)) {
              const out = await shareScan.exportCopy(meta, D.require('data/kinds').of(meta).wholeFormat, tr, { filename: null, model: { bytes, name } });
              bytes = new Uint8Array(await out.blob.arrayBuffer());
            }
            const p = provider();
            // What the person wrote may hold more than the model does (P-2499).
            const words = await review.words(ctx, { words: { title: await shareScan.inWords(meta, tr, values.title || defaults.title), description: await shareScan.inWords(meta, tr, values.description || defaults.description) }, datasetId: options.datasetId, connectorId: connector.id, documentId: String((s.cde && s.cde.documentId) || ''), server: connector.name });
            if (!words) { s.proposing = false; render(); return; }
            await flow.sendFile(connector, { title: words.title, description: words.description, bytes, fileName: await shareScan.inWords(meta, tr, name),
              ...stepWriter.madeWith(s.changeset, p && p.model) });
            s.proposed.sent = sumOf(s.changeset.ops);
            const cde = meta && meta.source && meta.source.cde;
            if (cde && cde.documentId && reviewed.remember) await reviewed.remember({ kind: 'server', connectorId: connector.id, documentId: String(cde.documentId) });
          } catch (err) {
            const words = changeProposal.refusedWords(err);
            if (words) { D.log('ai-panel', err); s.proposing = false; render(); await proposeNow(values, words); return; }
            failChange(err); if (err && err.status === 403) s.error = t('ai.change.propose.role');
          }
          s.proposing = false; render();
        }
        /** The operations with the model's GlobalIds for its STEP ids, read from the dataset's own table (decision F34 a at Dataregium). */
        async function guidOps(ops) {
          ops = ops.map((/** @type {any} */ op) => { if (op.planned_refs === undefined) return op; const o = Object.assign({}, op); delete o.planned_refs; return o; });  // the app's own, for its own Python
          const ids = new Set();
          for (const op of ops) {
            for (const x of Array.isArray(op.ids) ? op.ids : []) if (Number.isInteger(x)) ids.add(x);
            for (const key of ['wall_id', 'roof_id', 'slab_id', 'id', 'type', 'part_of', 'host', 'assembly', 'to', 'building']) if (Number.isInteger(op[key])) ids.add(op[key]);
            if (op.tool === 'delete_elements' && Number.isInteger(op.container)) ids.add(op.container);
            for (const d of [...(op.designations || []), ...(op.items || [])]) if (d && Number.isInteger(d.id)) ids.add(d.id);  // set_reference_designation's and set_attributes's
          }
          if (!ids.size) return ops;
          const map = new Map();
          const handle = await datasets.ensureOpen(options.datasetId);
          const list = Array.from(ids);
          for (let i = 0; i < list.length; i += 500) {
            const r = await handle.engine.exec(`select id, guid from data where id in (${list.slice(i, i + 500).join(',')})`);
            for (const row of (r[0] ? r[0].values : [])) if (row[1]) map.set(Number(row[0]), String(row[1]));
          }
          return writeTools.withGuids(ops, (id) => map.get(id) || null);
        }
        // What the change set takes away: the elements named, and with purge_unused (core 1.10.0), remove_psets (core 1.36.0) or a
        // deletion with its contents (core 1.56.0) what the preview removed, at least one.
        // Property sets and properties are no elements, and are counted for themselves (G444).
        const LOOSE = ['remove_psets', 'remove_properties'];
        const deletions = () => {
          const named = s.changeset.ops.filter((op) => op.tool === 'delete_elements').reduce((n, op) => n + op.ids.length, 0);
          const removed = (s.preview && s.preview.report && Array.isArray(s.preview.report.deleted) ? s.preview.report.deleted.length : 0);
          return s.changeset.ops.some((op) => (op.tool !== 'delete_elements' ? (writeTools.DELETES.includes(op.tool) && !LOOSE.includes(op.tool)) || (op.tool === 'edit_array' && op.confirm) : op.contents === 'delete')) ? Math.max(named, removed, 1) : named;
        };
        /** The previewed change set as a recipe step: undoable, logged with its provenance, a new version of the model. */
        async function approveNow() {
          if (unchecked()) { const mine = s.preview; await checkRun; if (gone || s.preview !== mine) return; }
          if (s.preview && s.preview.report.unfinished) return; // what was never tried is not approved: it is previewed anew
          const report = s.preview && s.preview.report; const shown = s.preview;
          if (s.approving || s.busy || !report || Number(report.errors) > 0 || faulty()) return;
          const n = deletions(); const loose = s.changeset.ops.filter((op) => LOOSE.includes(op.tool)); const sets = new Set(loose.flatMap((op) => (op.tool === 'remove_psets' ? op.psets || [] : []))).size;
          const asked = n ? t(loose.length ? 'ai.change.confirm.both' : 'ai.change.confirm.delete', { n: i18n.formatNumber(n) }) : sets ? t('ai.change.confirm.sets', { n: sets }) : loose.length ? t('ai.change.confirm.properties') : '';
          if (asked && !(await overlays.dialog.confirm(asked, { okLabel: t('ai.change.confirm.ok'), danger: true }))) return;
          // What IfcOpenShell could not read of the file goes with the approval (T-06): the person says yes to that, knowing it.
          if (readLoss.any(report.losses) && !(await overlays.dialog.confirm(`${t('readloss.confirm')}\n\n${readLoss.lines(report.losses).join('\n')}`, { okLabel: t('readloss.ok'), danger: true }))) return;
          // A check that could not be made is not one that found nothing: the person says yes to that, knowing it.
          if (shown.check === 'failed' && !(await overlays.dialog.confirm(...D.require('ui/careful').of('ai.approve.unchecked')))) return;
          s.approving = true; held = false; s.error = ''; render(); let logged = /** @type {any} */ (null);
          try {
            // The AI and what it was asked only when some of the steps are its own: a later proposal of the model reads them here (P-647).
            const p = stepWriter.hasAi(s.changeset) ? provider() : null;
            const provenance = { provider: p ? p.name : '', model: p ? p.model : '', questions: p ? s.exchanges.map((x) => x.question).slice(-5) : [], at: new Date().toISOString() };
            // The history and Ångra say what was done: the first step in words, and how many more there were.
            const ops = s.changeset.ops; await names.ready([ops[0]]); const first = names.text(ops[0], ops).trim(); const short = first.length > 160 ? first.slice(0, 159) + '…' : first; const said = t(ops.length > 1 ? 'changes.said.more' : 'changes.said', { kind: t(p ? 'op.ifc_changeset' : 'op.ifc_changeset.hand'), first: short, n: i18n.formatNumber(ops.length - 1) });
            const colors = colorsOf(report);
            // The preview's drawing stays with its colours until the new version is drawn (P-41), which has none.
            s.preview = null; held = true; fileSize = -1;
            if (options.preview) await options.preview({ colors, keep: true });
            // What the person's own steps approve is theirs; the rest of a change with the AI's in it leaves the model's approvals alone (P-2920).
            const wheel = writeTools.toModel(s.changeset); const own = D.require('ai/person-only').ownIn(wheel, ops);
            const apply = () => recipes.apply(options.datasetId, 'ifc_changeset', { changes: JSON.stringify(wheel), provenance: JSON.stringify(provenance), changeset_id: s.changeset.id }, { description: said, undoLabel: said, ai: stepWriter.hasAi(s.changeset) ? { own } : false });
            // The AI's steps that the person approves are in the log of what an AI does (P-2885); steps drawn by hand are not.
            if (p) logged = await logOwn('change_model', said, { steps: ops.length }, true, p);
            const result = await (keeper ? keeper.approve(apply) : apply());
            if (logged) await logged.end({ state: 'done' });
            const express = result && result.report && result.report.express;
            const part = express && express.partial;
            if (express) log(express.ran ? t(express.later ? 'ai.change.express.later' : 'ai.change.express.ok') : part ? t('ai.change.express.part', { checked: i18n.formatNumber(part.checked), n: i18n.formatNumber(part.instances) }) : t('ai.change.express.skipped', { note: String(express.note || '') }), express.ran || part ? 'ok' : 'warn');
            s.changeset = writeTools.create(options.datasetId); compared.approved();
            // Saved at once: the save draws the view anew, which would else come a moment later, over what the person draws next (B-168).
            await datasets.flushSaves().catch((err) => D.log('ai-panel', 'save', err));
            const msg = t(none(report) ? 'ai.change.approved.other' : 'ai.change.approved', { created: i18n.formatNumber((report.created || []).length), changed: i18n.formatNumber((report.changed || []).length), deleted: i18n.formatNumber((report.deleted || []).length) }) + (shown.receipt ? ' ' + shown.receipt : '');
            log(msg, 'ok'); overlays.toast.show(msg, { kind: 'ok', timeout: 8000, reminder: true });
            for (const line of readLoss.lines(report.losses)) log(line, 'warn');
            if (options.onApproved) options.onApproved(result, report);
          } catch (err) { if (logged) await logged.end({ state: 'error', error: String((err && err.message) || err) }); failChange(err); if (held && options.preview) { held = false; await Promise.resolve(options.preview(null)).catch(() => {}); } }
          held = false;
          s.approving = false; render();
        }
        /** Avvisa asks first: the draft goes with the steps (P-485). @param {any} [words] the button's word when it is another (the strip at the view) */
        async function rejectAsked(words) {
          const text = typeof words === 'string' ? words : t('ai.change.reject');
          if (await overlays.dialog.confirm(t('changes.reject.confirm', { n: s.changeset.ops.length }), { okLabel: text, danger: true })) await rejectNow();
        }
        /** Whether all the steps are the person's own: what was drawn by hand is known, what the AI or a file gave is to be seen first (OB-18.3), and so is everything when the model's file has changed since. */
        const ownSteps = () => !s.moved && s.changeset.ops.every((op) => !op.app || op.app.by === 'hand');
        /** The steps that Godkänn was pressed for, while they are tried, and whether the press was only to see them. */ let wanted = ''; let looks = false;
        /**
         * Godkänn, at the view (P-2395) and in Ändringar alike: steps not tried yet are tried first, so that what fails is said before anything is made, and the
         * person's own are then approved at once. Steps of the AI or a file stop at the preview, for the person to look at. A press is never lost without a word (P-2603):
         * it waits for a trial under way, and goes with the steps to the panel that takes this one's place.
         * @param {boolean} [look] a press from the panel before, made to see the steps and not to approve them (P-2920)
         */
        async function approveAtView(look = false) {
          if (s.approving || wanted || !s.changeset.ops.length) return;
          if (gone) { approvalAsked.pass(options.datasetId, JSON.stringify(s.changeset.ops), look || (!s.preview && !ownSteps())); return; }
          const tell = (/** @type {string} */ key) => overlays.toast.show(t(key), { kind: 'warn' });
          if (s.busy) { tell('changes.approve.busy'); return; }
          const { cs, last } = markOf(s.changeset); const n = s.changeset.ops.length; const seen = !!s.preview && !unchecked() && !look; const own = ownSteps() && !look;
          wanted = JSON.stringify(cs.ops); looks = !seen && !own;
          // One that tries itself is waited for; when it gave nothing, the steps are tried for the press.
          try { if (s.previewing) await trying; if (!gone && (!s.preview || (s.preview.report.unfinished && !unchecked()))) await previewNow(); if (unchecked()) await checkRun; } finally { wanted = ''; }
          // The panel after this one has been given the press (destroy).
          if (gone) return;
          const now = markOf(s.changeset);
          if (now.cs !== cs || now.last !== last || s.changeset.ops.length !== n) { if (s.changeset.ops.length) tell('changes.approve.changed'); return; }
          // Why there is none is said at the steps.
          if (!s.preview || (!seen && !own)) return;
          await approveNow();
        }
        /**
         * One step taken out of the change set, wherever it stands (G222): a step the core refused no longer takes those after it along.
         * What builds on it goes too, once the person has said yes; the message has the way back. @param {number} at its place, from 0
         */
        async function dropStep(at) {
          const was = s.changeset.ops; const { ops, gone, moved } = writeTools.without(was, at);
          if (gone.length > 1 && !(await overlays.dialog.confirm(t('changes.step.drop.confirm', { step: i18n.formatNumber(at + 1), more: gone.slice(1).map((i) => i18n.formatNumber(i + 1)).join(', ') }), { okLabel: t('changes.step.drop.go'), danger: true }))) return;
          if (s.changeset.ops !== was || !swap(ops)) return;
          const back = options.dropped ? options.dropped(was, ops, gone, moved) : null;
          overlays.toast.show(t('changes.step.drop.done', { n: gone.length }), { kind: 'info', action: { label: t('changes.step.drop.back'), onClick: () => { if (s.changeset.ops === ops && swap(was) && back) back(); } } });
        }
        /** The change set's steps are these from now on; false while something runs. @param {any[]} ops */
        function swap(ops) {
          if (s.busy || s.previewing || s.approving || s.proposing) return false;
          s.changeset.ops = ops; s.changeset.refs = ops.reduce((n, op) => n + (op.refs ? op.refs.length : op.ref ? 1 : 0), 0); s.error = '';
          stepped().catch((err) => failChange(err)); render(); return true;
        }
        async function rejectNow() {
          if (s.busy || s.previewing || s.approving) return;
          const was = s.changeset.ops; s.changeset = writeTools.create(options.datasetId);
          // The points set out for the steps go with them (G399).
          if (options.dropped && was.length) options.dropped(was, [], was.map((_, i) => i), (ref) => ref);
          // What was said of the steps goes with them: a step's number means another step in the next change set (G325).
          if (s.errorAt === 'changes') { s.error = ''; s.failed = 0; s.inWay = []; s.refusal = null; }
          await dropPreview();
          render();
        }

        // ---- rendering -----------------------------------------------------------------------------------------
        function stepLine(step) {
          const args = Object.entries(step.args || {}).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`).join(', ');
          const tail = step.error ? t('ai.step.error', { error: step.error }) : (step.count !== null && step.count !== undefined ? t('ai.step.count', { n: i18n.formatNumber(step.count) }) : '');
          // The picture a picture tool drew is shown small, so that the person sees what the AI saw; a press shows it whole.
          const src = step.picture ? D.require('platform/text').imageSource(step.picture) : '';
          const alt = t('ai.picture.alt', { tool: step.name });
          return h('li', { class: 'dm-small' }, h('span', { text: `${step.name}(${args}) ${tail} · ${step.ms} ms` }),
            src ? h('button', { type: 'button', class: 'dm-ai-picture', 'data-ai-picture': step.name, 'aria-label': t('ai.picture.open'), 'data-tip': t('ai.picture.open'),
              onclick: () => overlays.dialog.open({ title: t('ai.picture.title'), size: 'lg', body: h('div', { class: 'dm-photos-preview' }, h('img', { src, alt })), actions: [{ label: t('common.close'), value: true, primary: true }] }) },
            h('img', { src, alt })) : null);
        }
        /**
         * What a step did in IFC, from the preview's report (ifc-model-ops's step_log: the rooted classes and the resources it made,
         * and the elements it created, changed and deleted), folded under the step; null without a record. Paragraphs, not list
         * items, so that the steps' list stays one item per step.
         * @param {any} rec @param {string} [label]
         */
        function ifcOf(rec, label) {
          if (!rec || typeof rec !== 'object') return null;
          const pairs = (x) => (Array.isArray(x) ? x.filter((p) => Array.isArray(p) && p.length === 2) : []);
          // The place on the map is what such a step is about, though its entities have no GUID (G464).
          const onMap = (/** @type {any[]} */ p) => /^Ifc(MapConversion|MapConversionScaled|RigidOperation|ProjectedCRS|GeographicCRS)$/i.test(String(p[0]));
          const made = pairs(rec.made).concat(pairs(rec.resources).filter(onMap)); const resources = pairs(rec.resources).filter((p) => !onMap(p));
          const list = (x) => x.map(([c, n]) => `${c} × ${i18n.formatNumber(Number(n) || 0)}`).join(', ');
          const count = (x) => i18n.formatNumber(Array.isArray(x) ? x.length : 0);
          return h('details', { class: 'dm-more', 'data-ai-step-ifc': String(Number(rec.step) || 0) },
            h('summary', { class: 'dm-xs', text: label || t('changes.ifc', { classes: made.slice(0, 3).map((p) => String(p[0])).join(', ') || t('changes.ifc.nothing') }) }),
            h('div', { class: 'dm-stack-sm' },
              made.length ? h('p', { class: 'dm-xs', text: t('changes.ifc.made', { list: list(made) }) }) : null,
              resources.length ? h('p', { class: 'dm-help dm-xs', text: t('changes.ifc.resources', { list: list(resources) }) }) : null,
              Number(rec.more) > 0 ? h('p', { class: 'dm-help dm-xs', text: t('changes.ifc.more', { n: i18n.formatNumber(Number(rec.more)) }) }) : null,
              h('p', { class: 'dm-help dm-xs', text: t('changes.ifc.elements', { created: count(rec.created), changed: count(rec.changed), deleted: count(rec.deleted) }) })));
        }
        /** The road markings that go with what they lie on, which no step names (P-2611), and of those cut at a junction that a piece goes and the rest stays (P-2614); null when there are none. @param {any} report */
        function marksGone(report) {
          const gone = (report.deleted || []).filter((/** @type {any} */ x) => x && x.with && /^IfcSurfaceFeature$/i.test(String(x.ifc_class))); if (!gone.length) return null;
          const all = (/** @type {any[]} */ list) => (list || []).filter((/** @type {any} */ x) => x && /^IfcSurfaceFeature$/i.test(String(x.ifc_class))); const away = new Set(gone.map((/** @type {any} */ x) => String(x.id)));
          // A piece that stays is new beside the one that goes, or the one that goes is the new one and the marking it was cut from stays: a marking of the same name alone says nothing.
          const made = new Set(all(report.created).map((/** @type {any} */ x) => String(x.id))); const stays = (/** @type {any} */ x, /** @type {any[]} */ list) => !!x.name && all(list).some((/** @type {any} */ y) => y.name === x.name && !away.has(String(y.id)));
          return [false, true].map((part) => {
            const mine = gone.filter((/** @type {any} */ x) => (stays(x, report.created) || (made.has(String(x.id)) && stays(x, report.changed))) === part); if (!mine.length) return null; const names = Array.from(new Set(mine.map((/** @type {any} */ x) => String(x.name || 'IfcSurfaceFeature'))));
            return h('p', { class: (part ? '' : 'dm-warn ') + 'dm-small', ['data-ai-marks-' + (part ? 'cut' : 'gone')]: String(mine.length), text: t(part ? 'ai.change.report.marks.part' : 'ai.change.report.marks', { n: part ? names.length : mine.length, names: i18n.listOf(names, 6) }) });
          });
        }
        let stepsEl = null;
        function renderSteps() { if (stepsEl) replace(stepsEl, s.steps.length ? h('ol', { class: 'dm-list dm-xs', 'data-ai-steps': '' }, s.steps.map(stepLine)) : null); }
        /**
         * The lines on the draft (P-484, P-485): that the steps were taken in again, that the browser does not keep them, and each draft
         * that waits, with why, its steps folded, and the buttons that take it in or away.
         */
        function draftLines() {
          const wait = s.waiting.map((d) => {
            const cs = writeTools.restore(options.datasetId, d);
            const said = { n: d.ops.length, when: i18n.formatDateTime(d.at) };
            const busy = s.changeset.ops.length > 0;
            const without = () => { s.waiting = s.waiting.filter((x) => x !== d); };
            const take = () => { if (!cs || s.changeset.ops.length) return; without(); if (!changing()) s.mode = 'change'; takeIn(d, cs, true); render(); };
            const remove = async () => {
              if (!(await overlays.dialog.confirm(t('changes.draft.remove.confirm', { n: said.n }), { okLabel: t('changes.draft.remove'), danger: true }))) return;
              try { await drafts.remove(options.datasetId, d.key); without(); } catch (err) { failChange(err); }
              render();
            };
            return h('div', { class: 'dm-stack-xs', 'data-changes-waiting': cs ? (d.same ? 'other' : 'changed') : 'unreadable' },
              h('p', { class: 'dm-warn dm-small', text: t(!cs ? 'changes.draft.unreadable' : d.same ? 'changes.draft.other' : 'changes.draft.changed', said) }),
              cs ? h('details', { class: 'dm-more' }, h('summary', { class: 'dm-xs', text: t('changes.draft.steps') }), h('ol', { class: 'dm-list dm-xs' }, cs.ops.map((op) => h('li', null, names.line(op, cs.ops))))) : null,
              h('div', { class: 'dm-row-wrap' },
                cs ? basic.button({ label: t('changes.draft.take'), icon: 'plus', size: 'sm', disabled: busy || s.busy, title: t(busy ? 'changes.draft.take.first' : 'changes.draft.take.tip'), 'data-changes-draft-take': '', onClick: take }) : null,
                basic.button({ label: t('changes.draft.remove'), icon: 'trash-2', size: 'sm', variant: 'ghost', title: t('changes.draft.remove.tip'), 'data-changes-draft-remove': '', onClick: remove })));
          });
          return [s.unsaved && s.changeset.ops.length ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-changes-unsaved': '', text: t('changes.draft.failed', { error: s.unsaved }) }) : null,
            s.moved && s.changeset.ops.length ? h('p', { class: 'dm-warn dm-small', role: 'alert', 'data-changes-moved': '', text: t('changes.moved', { n: s.changeset.ops.length }) }) : null,
            s.draft ? h('p', { class: 'dm-help dm-xs', role: 'status', 'data-changes-draft': '', text: t('changes.draft.restored', { when: i18n.formatDateTime(s.draft.at) }) }) : null, ...wait];
        }
        /** How long the preview is expected to take, and after it the approval, when it is long enough to matter (P-1845). @param {any} cs @param {any} preview */
        function timeLine(cs, preview) {
          if (!cs.ops.length) return null; const el = h('p', { class: 'dm-help dm-xs', role: 'status', 'data-changes-time': '', hidden: true });
          changeTime.expect(options.datasetId, cs.ops).then((seconds) => {
            const time = changeTime.words(seconds); if (!time) return;
            el.setAttribute('data-changes-time', String(Math.round(seconds))); el.textContent = preview && preview.kept ? t('changes.time.kept') : t(preview ? 'changes.time.approve' : 'changes.time.preview', { time }); el.hidden = false;
          }).catch((err) => D.log('ai-panel', 'the expected time', err));
          return el;
        }
        /** What each step does to the holes in the walls, in the approval's words (data/open-holes, P-3277), read when a step deletes something. @type {{key: string, words: string[], lines: Map<number, HTMLElement>}} */
        const holes = { key: '', words: [], lines: new Map() };
        function readHoles(/** @type {any[]} */ ops) {
          holes.lines.clear(); if (!ops.some((op) => op.tool === 'delete_elements')) { holes.key = ''; holes.words = []; return; }
          const key = datasets.contentMarker(options.datasetId) + JSON.stringify(ops); if (key === holes.key) return;
          holes.key = key; holes.words = [];
          D.ensure(['flows'], () => D.require('data/open-holes')).then((x) => x.said(options.datasetId, ops)).then((words) => {
            if (gone || holes.key !== key) return;
            holes.words = words; for (const [i, line] of holes.lines) { line.textContent = words[i] || ''; line.hidden = !words[i]; }
          }).catch((err) => D.log('ai-panel', 'the holes', err));
        }
        const holeLine = (/** @type {any} */ op, /** @type {number} */ i) => { if (op.tool !== 'delete_elements') return null; const line = h('p', { class: 'dm-help dm-xs', 'data-ai-step-holes': '', hidden: !holes.words[i], text: holes.words[i] || '' }); holes.lines.set(i, line); return line; };
        function renderChanges() {
          const cs = s.changeset; readHoles(cs.ops);
          if (namesFor !== cs) { names.forget(); namesFor = cs; }
          const report = s.preview && s.preview.report;
          const errors = report ? Number(report.errors) || 0 : 0;
          const notes = report && Array.isArray(report.notes) ? D.has('data/left-behind') ? D.require('data/left-behind').stillSaid(report.notes, D.has('ai/many-steps') ? D.require('ai/many-steps').each(cs.ops) : cs.ops, options.storeys ? options.storeys() : null) : report.notes : [];
          const proposal = s.cde && !s.cde.documentId ? null : proposalOf(report);
          // A change proposal is a BCF topic: it needs the BCF API, BIM och GIS, of the app and of the server (platform/tier).
          const linked = !!(s.cde && s.cde.documentId && D.require('platform/tier').shows('cde.bcf', { server: s.cde.connectorId }));
          // A rule's finding carries its code, and a warning is shown apart from the errors.
          const finding = (f) => h('li', { class: f.kind === 'rule' && f.level !== 'error' ? 'dm-xs dm-help' : 'dm-xs', 'data-ai-rule': f.rule || null, text: f.conflict ? `${f.rule} · ${f.ifc_class || ''}${f.id ? ' #' + f.id : ''}: ${t(f.rule === 'SPS005' ? 'ai.change.rules.nested.held' : 'ai.change.rules.nested.free')}` : findingWords.lineOf(f) });
          // What was wrong before the change, in what it touches: told, and in the way of nothing (K46).
          const before = report && report.before && Number(report.before.errors) > 0 ? report.before : null;
          const ruleWarnings = report && report.rules ? Number(report.rules.warnings) || 0 : 0;
          const ids = report && report.ids;
          const apart = !!options.changesApart;
          // What each step did in IFC (phase 3 g): the preview's records by step number, step 0 the work after the steps.
          const records = report && Array.isArray(report.steps) ? report.steps.filter((r) => r && typeof r === 'object') : [];
          const byStep = new Map(records.filter((r) => Number(r.step) > 0).map((r) => [s.preview.at ? s.preview.at[Number(r.step) - 1] + 1 : Number(r.step), r]));
          const known = checks.of(cs.ops); const marks = report || known.some((m) => m.state !== 'waiting') ? known : []; const fault = faultText();
          // A fault is said once: at its step when that is all that was found, and otherwise in the list, with the step only marked.
          const found = report && Array.isArray(report.findings) ? findingWords.linesOf(report.findings) : []; const atSteps = found.length > 0 && found.every((x) => marks.some((m) => m.state === 'failed' && m.why === x.line));
          const saidElsewhere = (/** @type {number} */ i) => (!!s.error && s.errorAt === 'changes' && s.failed === i + 1) || (!atSteps && found.some((x) => marks[i] && x.line === marks[i].why));
          const after = records.filter((r) => Number(r.step) === 0).pop();
          return h('div', { class: 'dm-stack-sm', 'data-ai-changeset': '' },
            // Apart the card is the model view's section Ändringar (B-154), whose heading, count and tip say what the card's head did.
            apart ? null : h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: t('ai.change.title') }), h('span', { class: 'dm-help dm-xs', 'data-ai-change-count': '', text: t('ai.change.steps', { n: i18n.formatNumber(cs.ops.length) }) })),
            ...draftLines(),
            apart && s.error && s.errorAt === 'changes' ? h('p', { class: 'dm-error', 'data-changes-error': '', text: s.error }) : null,
            // The step the core refused may be one of many: it goes from here too.
            apart && s.error && s.errorAt === 'changes' && s.failed > 0 && s.failed <= cs.ops.length ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('changes.step.drop', { step: i18n.formatNumber(s.failed) }), icon: 'x', size: 'sm', disabled: s.busy || s.previewing || s.approving || s.proposing, title: t('changes.step.drop.tip'), 'data-changes-step-failed': String(s.failed), onClick: () => { dropStep(s.failed - 1).catch((err) => failChange(err)); } })) : null,
            s.error && s.errorAt === 'changes' ? markNetwork(s.inWay || [], 'changes.network.inway') : null,
            wayOn(),
            cs.ops.length ? h('ol', { class: 'dm-list dm-xs dm-wrap-anywhere', 'data-ai-changes': '' }, stepRows((op, i) => h('li', { value: String(i + 1), class: writeTools.DELETES.includes(op.tool) ? 'dm-small dm-error' : 'dm-small' },
              names.line(op, cs.ops), ' ', ...changeSteps.marks(op), changeSteps.whole(op),
              basic.button({ label: t('changes.step.drop', { step: i18n.formatNumber(i + 1) }), icon: 'x', 'icon-only': '', size: 'sm', variant: 'ghost', disabled: s.busy || s.previewing || s.approving || s.proposing, title: t('changes.step.drop', { step: i18n.formatNumber(i + 1) }), 'data-changes-step-drop': String(i + 1), onClick: () => { dropStep(i).catch((err) => failChange(err)); } }),
              holeLine(op, i), changeSteps.checked(marks[i], saidElsewhere(i)), ifcOf(byStep.get(i + 1))))) : h('p', { class: 'dm-help dm-xs', text: t('ai.change.empty') }),
            cs.ops.length && after ? ifcOf(after, t('changes.ifc.after')) : null,
            options.offers ? options.offers(cs.ops) : null,
            fault ? h('p', { class: faulty() ? 'dm-error dm-small' : 'dm-help dm-xs', role: 'status', 'data-changes-fault': atFault().map((i) => i + 1).join(','), text: fault }) : null,
            report ? h('div', { class: 'dm-stack-sm', 'data-ai-report': '', 'data-ai-findings': report.unfinished ? null : String(errors) },
              h('p', { class: 'dm-small', text: t(none(report) ? 'ai.change.report.other' : 'ai.change.report', { created: i18n.formatNumber((report.created || []).length), changed: i18n.formatNumber((report.changed || []).length), deleted: i18n.formatNumber((report.deleted || []).length) }) }),
              s.preview.check && !(s.preview.check === 'done' && (errors || fault)) ? h('p', { class: s.preview.check === 'failed' ? 'dm-warn dm-small' : 'dm-help dm-xs', role: 'status', 'data-changes-check': s.preview.check }, icons.icon(CHECK_ICONS[s.preview.check]), ' ', t('changes.check.' + s.preview.check)) : null,
              marksGone(report),
              s.preview.receipt ? h('p', { class: 'dm-small', role: 'status', 'data-type-receipt': '', text: s.preview.receipt }) : null,
              report.unfinished || atSteps || (!errors && fault) ? null : h('p', { class: errors ? 'dm-error dm-small' : 'dm-help dm-xs', 'data-ai-findings-said': '', text: errors ? t('ai.change.findings', { n: i18n.formatNumber(errors) }) : t('ai.change.findings.none') }),
              found.length && !atSteps ? h('ul', { class: 'dm-list dm-xs dm-wrap-anywhere', 'data-ai-finding-list': '' }, found.map((x) => finding(x.finding))) : null,
              before ? h('div', { class: 'dm-stack-xs', 'data-ai-findings-before': String(before.errors) }, h('p', { class: 'dm-help dm-xs', text: t('ai.change.findings.before', { n: Number(before.errors) }) }),
                h('ul', { class: 'dm-list dm-xs dm-help dm-wrap-anywhere' }, findingWords.linesOf(before.findings).map((x) => h('li', { text: x.line }))),
                // Said with the way to mend it, which stands in the menu of the same view (G448).
                options.changesApart && (before.findings || []).some((f) => /IfcRoot\.UR1|IfcGloballyUniqueId/.test(String(f.message))) ? h('p', { class: 'dm-help dm-xs', 'data-ai-findings-guids': '', text: t('ai.change.findings.before.guids') }) : null) : null,
              ruleWarnings ? h('p', { class: 'dm-help dm-xs', 'data-ai-rule-warnings': String(ruleWarnings), text: t('ai.change.rules.warnings', { n: i18n.formatNumber(ruleWarnings) }) }) : null,
              ids ? h('p', { class: ids.error || (ids.failed || []).length ? 'dm-small' : 'dm-help dm-xs', 'data-ai-ids-result': ids.error ? 'error' : String((ids.failed || []).length),
                text: ids.error ? t('ai.change.ids.error', { file: ids.file || '', error: ids.error }) : t('ai.change.ids.result', { file: ids.file || '', passed: i18n.formatNumber(Number(ids.passed) || 0), n: i18n.formatNumber(Number(ids.specifications) || 0), failed: (ids.failed || []).map((x) => x.name).join('; ') || '–' }) }) : null,
              readLoss.lines(report.losses).length ? h('div', { class: 'dm-stack-xs', 'data-ai-losses': '' }, readLoss.lines(report.losses).map((line) => h('p', { class: 'dm-warn dm-small', text: line }))) : null,
              // The wheel's notes: what it could not do in the file's schema, and what the model still lacks (no CRS, GRF003).
              notes.length ? h('ul', { class: 'dm-list dm-xs', 'data-ai-notes': String(notes.length) }, notes.map((n) => h('li', { class: 'dm-help dm-xs' }, coreWords.noteOf(n), ' ', markNetwork(coreWords.networkOf(n), 'changes.network.mark')))) : null,
              s.preview.server ? h('p', { class: s.preview.server.status === 'issues' || s.preview.server.status === 'failed' ? 'dm-error dm-small' : 'dm-help dm-xs', 'data-ai-precheck': s.preview.server.status,
                text: t('ai.change.precheck.' + s.preview.server.status, { n: i18n.formatNumber((s.preview.server.counts || {}).findings || 0), errors: i18n.formatNumber((s.preview.server.counts || {}).errors || 0), error: s.preview.server.error || '' }) }) : null,
              s.preview.server && s.preview.server.status === 'unknown' && validation.reasonOf(s.preview.server.report) ? h('p', { class: 'dm-help dm-xs', 'data-ai-precheck-reason': validation.reasonOf(s.preview.server.report).code, text: validation.reasonWords(validation.reasonOf(s.preview.server.report)) }) : null,
              s.preview.server && s.preview.server.report && validation.idsLines(s.preview.server.report).length ? h('ul', { class: 'dm-list dm-xs', 'data-ai-precheck-ids': '' }, validation.idsLines(s.preview.server.report).map((text) => h('li', { class: 'dm-xs', text }))) : null,
              s.preview.server && s.preview.server.before ? h('p', { class: 'dm-help dm-xs', 'data-ai-precheck-before': String(s.preview.server.before.n), text: t('ai.change.precheck.before', s.preview.server.before) }) : null,
              s.preview.server && s.preview.server.coded ? h('p', { class: 'dm-help dm-xs', 'data-ai-precheck-coded': String(s.preview.server.coded), text: t('ai.change.precheck.coded', { n: s.preview.server.coded }) }) : null,
              s.cde && proposal ? h('p', { class: 'dm-help dm-xs', 'data-ai-proposal': String(proposal.changes.length), text: proposalText(proposal) }) : null,
              linked && proposal && heldText(proposal) ? h('p', { class: 'dm-small', 'data-ai-propose-held': '', text: heldText(proposal) }) : null,
              linked && proposal && personsText(proposal) ? h('p', { class: 'dm-small', 'data-ai-propose-persons': '', text: personsText(proposal) }) : null,
              linked && proposal && s.canPropose !== false && splits() ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('ai.change.propose.split'), icon: 'repeat', size: 'sm', disabled: s.busy || s.previewing || s.proposing || s.approving, title: t('ai.change.propose.split.tip'), 'data-ai-split': '', onClick: () => { void splitNow(); } })) : null) : null,
            compared.view(),
            onServer.view(),
            // The proposal sent to the server, also after a local approval, a new preview or Avvisa: its trial and approval go on there.
            s.proposed ? h('div', { class: 'dm-stack-sm', 'data-ai-proposal-flow': s.proposed.past ? 'past' : 'current' }, ...flow.view()) : null,
            timeLine(cs, s.preview),
            h('div', { class: 'dm-row-wrap dm-row-stuck', 'data-ai-change-buttons': '' },
              basic.button({ label: t('ai.change.preview'), icon: 'eye', size: 'sm', loading: s.previewing, disabled: !cs.ops.length || s.busy, title: t('ai.change.preview.hint'), 'data-ai-preview': '', onClick: () => previewNow() }),
              basic.button({ label: t('ai.change.approve'), icon: 'check', size: 'sm', loading: s.approving, disabled: !cs.ops.length || errors > 0 || faulty() || s.busy || s.previewing || unchecked() || !!(report && report.unfinished) || (!report && !ownSteps()), title: t(unchecked() ? 'changes.check.waiting' : report ? 'ai.change.approve.hint' : ownSteps() ? 'rita.strip.approve.tip' : 'ai.change.approve.first'), 'data-ai-approve': '', onClick: () => { void approveAtView(); } }),
              linked && s.canPropose === false ? h('p', { class: 'dm-help dm-xs', 'data-ai-propose-role': '', text: t('ai.change.propose.role.none') }) : null,
              // Shown, and disabled with the reason, as soon as the model is a server document: the proposal needs a preview first.
              linked && s.noProposals && s.canPropose !== false ? h('p', { class: 'dm-help dm-xs', 'data-ai-propose-unsupported': '', text: t('ai.change.propose.unsupported') }) : null,
              linked && s.canPropose !== false && !s.noProposals ? basic.button({ label: t('ai.change.propose'), icon: 'share-2', size: 'sm', loading: s.proposing, disabled: !proposal || faulty() || unchecked() || !!report.unfinished || !canGo(proposal) || s.busy || !!(s.proposed && !s.proposed.past) || alreadySent(), title: alreadySent() ? t('ai.change.propose.sent', { title: s.proposed.title }) : proposal ? t('ai.change.propose.hint') : t('ai.change.propose.first'), 'data-ai-propose': '', onClick: D.require('ui/sign-in').onPress(s.cde && s.cde.connectorId, () => proposeNow()) }) : null,
              basic.button({ label: t('ai.change.reject'), icon: 'x', size: 'sm', variant: 'ghost', disabled: !cs.ops.length || s.busy, title: t('ai.change.reject.hint'), 'data-ai-reject': '', onClick: rejectAsked })),
            s.previewing ? fetchEl : null,
            // Why Föreslå på servern is grey, where a finger reads it too and not only in the button's tip (P-2434).
            linked && s.canPropose !== false && !s.noProposals && cs.ops.length && !s.busy && !s.proposing && (!proposal || alreadySent()) ? h('p', { class: 'dm-help dm-xs', 'data-ai-propose-why': proposal ? 'sent' : 'preview', text: alreadySent() ? t('ai.change.propose.sent', { title: s.proposed.title }) : t('ai.change.propose.why.preview') }) : null,
            apart && !options.onBack ? null : changeSteps.backPart(s, { ready: !!provider() && !s.busy, send: () => { void sendBack(); }, render }),
            // Why Föreslå på servern is missing: the model is no document on a server (fetched from one, or uploaded from Hantera or Dela).
            s.cdeRead && !s.cde && cs.ops.length ? h('p', { class: 'dm-help dm-xs', 'data-ai-propose-why': 'unlinked', 'data-tip': t('ai.change.propose.unlinked.tip'), text: t('ai.change.propose.unlinked') }) : null,
            apart ? null : h('p', { class: 'dm-help dm-xs', text: t('ai.change.python') }));
        }
        /**
         * The warning that the model holds text that looks like instructions to an AI (data/ifc-injection), with the count and the way
         * to the findings in Kontrollera's card Validera modellen; nothing while the scan found nothing.
         */
        function injectionNotice() {
          const found = s.injection;
          if (!found || !found.count) return null;
          const n = i18n.formatNumber(found.count);
          const toCheck = () => { ctx.store.set({ selectedId: options.datasetId, openCheck: { datasetId: options.datasetId, check: 'validation' } }); shell.activate('kontrollera'); };
          return h('div', { class: 'dm-stack-xs', 'data-ai-injection': String(found.count) },
            h('div', { class: 'dm-row-wrap' }, h('dm-badge', { kind: 'warn', text: t('ai.injection.badge', { n }) })),
            h('p', { class: 'dm-warn dm-small', text: t('ai.injection.warning', { n }) }),
            shell && shell.activate && ctx.store ? h('div', null, basic.button({ label: t('ai.injection.show'), icon: 'triangle-alert', size: 'sm', title: t('ai.injection.show.hint'), 'data-ai-injection-show': '', onClick: toCheck })) : null);
        }
        function render() {
          keepDraft();
          if (options.onChange) options.onChange(s.changeset);
          const [sel, pol, mode, model] = controls(s, { modes: MODES, fail: (err) => { fail(err); render(); }, onMode: render, toDraw: options.toDraw ? (mode) => options.toDraw(mode, s.question) : undefined, onProvider: () => keys.refresh().then(render) });
          const q = /** @type {any} */ (h('dm-input', { label: t(building() ? 'ai.build.brief' : 'ai.question'), rows: building() ? '6' : '3', placeholder: t(building() ? 'ai.build.placeholder' : checking() ? 'ai.check.placeholder' : changing() ? 'ai.question.placeholder.change' : 'ai.question.placeholder'), 'data-ai-question': '' }));
          q.value = s.question;
          q.addEventListener('input', () => { s.question = q.value; });
          q.addEventListener('keydown', (ev) => { if (/** @type {KeyboardEvent} */ (ev).key === 'Enter' && (/** @type {KeyboardEvent} */ (ev).ctrlKey || /** @type {KeyboardEvent} */ (ev).metaKey)) { ev.preventDefault(); askNow(); } });
          stepsEl = h('div');
          // Beside the choice of provider: beside the heading it broke the heading over four lines in a narrow inspector.
          const manageBtn = basic.button({ label: t('ai.providers.manage'), icon: 'settings', size: 'sm', title: t('ai.providers.manage.hint'), 'data-ai-providers': '', onClick: () => manage(ctx).then(() => load().then(render)) });
          const p = provider();
          // Without an AI there is nothing to send to: the choice of one stands in the place of the empty field, which stays where something is written in it (C1).
          const none = !!s.loaded && !s.providers.length; const empty = none && !s.question.trim() && !(s.attachments || []).length;
          replace(el,
            h('strong', { text: t(building() ? 'ai.title.build' : checking() ? 'ai.title.check' : changing() ? 'ai.title.change' : 'ai.title') }),
            // A question from the AI comes first, marked, while the run waits for the answer (B-83).
            s.questionBox ? questionView() : null,
            empty ? null : h('p', { class: 'dm-help dm-xs', text: t(building() ? 'ai.hint.build' : checking() ? 'ai.hint.check' : changing() ? 'ai.hint.change' : 'ai.hint') }),
            s.providers.length ? h('div', { class: 'dm-row-wrap' }, sel, model, pol, mode, manageBtn) : none ? aiProviders.choose(() => load().then(render)) : null,
            aiProviders.keyNotice(p, keys.state, () => keys.refresh().then(render)),
            injectionNotice(),
            building() && !empty ? formView() : null,
            empty ? null : q,
            withPictures() && !empty ? attachRow() : null,
            empty ? null : h('div', { class: 'dm-row-wrap' },
              run.button({ label: t(building() ? 'ai.build.run' : checking() ? 'ai.check.run' : changing() ? 'ai.propose' : 'ai.ask'), icon: 'cpu', variant: options.second && options.second() ? 'default' : 'primary', size: 'sm', loading: s.busy, disabled: !s.providers.length, title: t('ai.run.hint'), 'data-ai-ask': '', onClick: askNow, focusQuestion: () => aiRun.reveal(el) }),
              s.busy ? basic.button({ label: t('common.cancel'), size: 'sm', title: t('ai.run.cancel.hint'), 'data-ai-cancel': '', onClick: cancel }) : null,
              s.elements.length && !s.busy ? basic.button({ title: t('tip.ai.mark'), label: t('ai.mark', { n: i18n.formatNumber(s.elements.length) }), icon: 'list-checks', size: 'sm', 'data-ai-mark': '', onClick: mark }) : null),
            server.view({ provider: p, busy: s.busy, defaults: () => ({ title: (s.lastQuestion || t('ai.change.title')).replace(/\s+/g, ' ').slice(0, 120), description: s.answer, model: p ? p.model : '' }) }),
            run.view(),
            s.error && !(options.changesApart && s.errorAt === 'changes') ? h('p', { class: 'dm-error', 'data-ai-error': '', text: s.error }) : null,
            s.answer ? aiRun.asked(s.lastQuestion.trim() || (s.exchanges.length ? s.exchanges[s.exchanges.length - 1].question : '')) : null,
            s.answer && s.none && !s.busy ? aiRun.noChanges({ answer: s.answer, onAgain: askAgain, onRefine: refineQuestion }) : null,
            s.answer && !(s.none && !s.busy) ? h('div', { class: 'dm-stack-sm', 'data-ai-answer': '' }, s.answer.split(/\n{2,}/).map((para) => h('p', { class: 'dm-small', text: para }))) : null,
            s.answer && !s.busy ? aiRun.leftOut(s.left, p) : null,
            checking() ? check.view() : null,
            stepsEl,
            changing() && !options.changesApart ? renderChanges() : null,
            s.usage ? h('p', { class: 'dm-help dm-xs', 'data-ai-usage': '', text: t('ai.usage', { input: i18n.formatNumber(s.usage.input), output: i18n.formatNumber(s.usage.output) }) }) : null,
            s.exchanges.length > 1 ? h('p', { class: 'dm-help dm-xs', text: t('ai.history', { n: String(s.exchanges.length) }) }) : null,
            talk.said(s) && !s.busy ? h('div', { class: 'dm-row' }, basic.button({ label: t('ai.clear'), icon: 'trash-2', size: 'sm', variant: 'ghost', title: t('ai.clear.hint'), 'data-ai-clear': '', onClick: clearTalk })) : null);
          renderSteps();
          if (options.changesApart) drawChanges();
          const asked = s.questionBox ? s.questionBox.q : null;
          if (asked && asked !== shownQuestion) aiRun.reveal(el);
          shownQuestion = asked;
        }
        /** The runs of steps unfolded in the list, by their first step. @type {Set<string>} */
        const unfolded = new Set();
        /** The change set's steps as rows; a long run of one kind (a drawing's walls) is folded under one row. @param {(op: any, i: number) => HTMLElement} row */
        function stepRows(row) {
          const ops = s.changeset.ops; const out = [];
          for (let i = 0; i < ops.length;) {
            let end = i + 1; while (end < ops.length && ops[end].tool === ops[i].tool && ops[end].fill === ops[i].fill) end++;
            const run = ops.slice(i, end); const from = i; i = end;
            if (run.length <= RUN) { out.push(...run.map((op, k) => row(op, from + k))); continue; }
            const key = from + ops[from].tool;
            const fold = /** @type {HTMLDetailsElement} */ (h('details', {}, h('summary', { text: t('ai.steps.run', { what: t(ops[from].fill ? 'ai.steps.run.' + ops[from].fill : i18n.has('ai.tool.' + ops[from].tool) ? 'ai.tool.' + ops[from].tool : 'ai.steps.run.same'), n: i18n.formatNumber(run.length) }) })));
            const fill = () => { if (fold.open && fold.children.length < 2) fold.append(h('ol', { class: 'dm-list dm-xs' }, run.map((op, k) => row(op, from + k)))); };
            fold.open = unfolded.has(key); fill();
            fold.addEventListener('toggle', () => { if (fold.open) unfolded.add(key); else unfolded.delete(key); fill(); });
            out.push(h('li', { value: String(from + 1), class: 'dm-small', 'data-ai-steps-run': String(run.length) }, fold));
          }
          return out;
        }
        /**
         * Steps made elsewhere (Python's dm_changeset, B-113 fas 1 c), each {tool, args} with refs counted from its own first step:
         * the write tools check them as the AI's, in order. They are taken whole or not at all: the first step refused takes back those
         * before it, so that the code can be corrected and run again without doubling them. The panel turns to Ändra. `from` names
         * where they came from in the log: Python, a spreadsheet read back (data/model-sheet) a drawing (ui/bearbeta/drawing-parts) or photos (ui/bearbeta/photo-model).
         * @param {Array<{tool: string, args: any}>} steps
         * @param {{from?: 'python'|'sheet'|'drawing'|'schedule'|'costs'|'pictures'|'photos', once?: boolean}} [options] without `from` the steps were chosen in the app, by a card or a form;
         *   `once`: a card's proposal, of which a step that stands there already is left out (ai/same-step, K23)
         * @returns {{added: number, refused: {step: number, tool: string, error: string}|null, already?: number}}
         */
        function addSteps(steps, options = {}) {
          const from = 'ai.steps.' + (['sheet', 'drawing', 'schedule', 'costs', 'pictures', 'photos'].includes(options.from || '') ? options.from + '.' : options.from ? '' : 'hand.');
          const offset = s.changeset.refs; const held = s.changeset.ops.length;
          let added = 0; let refused = null; let already = 0;
          for (const [i, step] of (Array.isArray(steps) ? steps : []).entries()) {
            const tool = String((step && step.tool) || '');
            const args = writeTools.rebase((step && step.args) || {}, offset); const left = sameStep.rest(s.changeset.ops, tool, args);
            if (left === null) { already++; continue; }
            // Operations only: manage_changeset is the AI's way to list or clear the change set, not a step.
            const out = tool === 'manage_changeset' ? { error: `unknown tool ${tool}` } : writeTools.call(s.changeset, tool, left, options.from && options.from !== 'python' ? { by: 'code', from: options.from } : { by: options.from ? 'code' : 'hand' });
            if (out.error) { refused = { step: i + 1, tool, error: String(out.error) }; break; }
            if (options.once && !options.from && sameStep.repeats(s.changeset.ops)) { s.changeset.ops.pop(); already++; continue; }
            added++;
          }
          if (refused) { s.changeset.ops.length = held; s.changeset.refs = offset; added = 0; }
          if (added) dropPreview().catch((err) => failChange(err));
          s.mode = 'change';
          const said = refused ? { n: i18n.formatNumber(steps.length), step: String(refused.step), tool: refused.tool, error: refused.error } : { n: i18n.formatNumber(added) };
          if (refused) log(t(from + 'refused', said), 'error');
          else {
            if (added) log(t(from + 'added', said), 'ok');
            if (already) { const words = t('ai.steps.already', { n: already }); log(words, 'info'); overlays.toast.show(words, { kind: 'info' }); }
          }
          render();
          return Object.assign({ added, refused }, already && !refused ? { already } : {});
        }
        /** The building's facts, the level, the IDS file and the pictures of Bygg från beskrivning, as they are given; null without any. */
        const given = () => (factsGiven() || s.detail !== 'main' || s.ids || s.attachments.length ? { form: Object.assign({}, s.form), detail: s.detail, ids: s.ids, attachments: s.attachments.slice(), factsHeights: s.factsHeights } : null);
        /** The question typed and not asked, and that form, wait for the dataset's next panel (ui/bearbeta/unsaved). */
        const release = !options.changesApart ? () => {} : D.require('ui/bearbeta/unsaved').attach({ datasetId: options.datasetId, key: 'ai', el,
          read: () => { const question = !s.busy && s.question.trim() && s.question !== String(options.brief || '') ? s.question : ''; const build = given(); return question || build ? { question, build, mode: s.mode } : null; },
          write: (d) => {
            // A panel opened with something to do keeps that: a brief from Inhämta, or a mode of its own.
            if (d.question && !s.question) s.question = d.question;
            if (d.build && !given()) Object.assign(s, d.build);
            if (d.mode === 'build' && s.mode === 'ask') s.mode = 'build';
            return true;
          } });
        const leaves = keeper ? approvalAsked.stand(options.datasetId, { steps: () => JSON.stringify(s.changeset.ops), approve: (look) => approveAtView(look) }) : () => {};
        function destroy() { release(); keepDraft(); gone = true; leaves(); if (wanted) approvalAsked.pass(options.datasetId, wanted, looks); onServer.destroy(); if (options.keepTalk) talk.keep(options.datasetId, s); compared.destroy(); clearTimeout(autoTimer); clearTimeout(movedTimer); unfetch.forEach((off) => { if (off) off(); }); unwatch(); unsubscribe(); keys.destroy(); cancel(); run.stop(); site.destroy(); if (s.preview && options.preview) { s.preview = null; Promise.resolve(options.preview(null)).catch(() => {}); } }
        load().then(render);
        return { el, changesEl, destroy, render, state: s, /** Whether the checks before and after an approval are still shown (G379). */ comparing: () => compared.state.approved && !!compared.state.got, stepText: (op) => names.text(op, s.changeset.ops),
          /** The last step's words, with the names read first. */ lastWords: async () => { const op = s.changeset.ops[s.changeset.ops.length - 1]; if (!op) return ''; await names.ready([op]); return names.text(op, s.changeset.ops); }, run, check, site, ask: (question) => { s.question = question; return askNow(); }, sendBack, attach: (list) => { s.attachments = s.attachments.concat(list || []); render(); }, addFacts, mark, load, /** Until what is checked after the drawing is done too. */ preview: async () => { await previewNow(); await checkRun; }, approve: approveNow, approveAtView, ownSteps, faultText, atFault, faultIds, /** Whether the step at fault is still looked for. */ looking: () => checks.looking(), dropStep: (/** @type {number} */ at) => dropStep(at).catch((err) => failChange(err)), rejectAsked, reject: rejectNow, propose: proposeNow, approveOnServer: flow.approve, resolveConflicts: flow.resolve, setMode: (m) => { s.mode = MODES.includes(m) ? m : 'ask'; render(); },
          /** A step made by hand (ui/bearbeta/model-tools) in the same change set as the AI's: write-tools' result, and the preview dropped. */
          add: (name, given, app) => { knowCde().then(() => { if (!s.busy) render(); }); const args = sameStep.rest(s.changeset.ops, name, given); if (!args) return { error: t('ai.steps.already', { n: 1 }) }; const out = writeTools.call(s.changeset, name, args, app || { by: 'hand' }); if (!out.error) stepped().catch((err) => failChange(err)); render(); return out; },
          /** The change set's steps are these from now on (ui/bearbeta/step-variants): a variant of one of them, as many refs as before or the last. False while something runs. @param {any[]} ops */
          swap,
          addSteps, offer, trial };
      }

      /**
       * The panel's choices of provider, its model, the policy and the mode, as the model's and the plan's panels (ui/bearbeta/plan-ai)
       * show them; the model is kept with its provider (B-83).
       * @param {{providers: any[], providerId: string, policy: string, mode: string}} s the panel's state, changed in place
       * @param {{modes: string[], fail: (err: any) => void, onMode: () => void, modeHint?: string, onProvider?: () => void, toDraw?: (mode: string) => boolean}} opts `toDraw`:
       *   whether the mode chosen is taken to Rita instead (P-1068)
       * @returns {Array<HTMLElement|null>} the provider, the policy, the mode and the model (null without a provider)
       */
      function controls(s, opts) {
        const sel = /** @type {any} */ (h('dm-select', { label: t('ai.provider'), 'data-ai-provider-select': '' }));
        sel.options = s.providers.map((p) => ({ value: p.id, label: `${p.name}${providers.isLocal(p.baseUrl) ? ' · ' + t('ai.local') : ''}` }));
        sel.value = s.providerId;
        sel.addEventListener('change', () => { s.providerId = sel.value; if (opts.onProvider) opts.onProvider(); else opts.onMode(); });
        const pol = /** @type {any} */ (h('dm-select', { label: t('ai.policy'), title: t('ai.policy.hint') }));
        pol.options = providers.POLICIES.map((id) => ({ value: id, label: t('ai.policy.' + id) }));
        pol.value = s.policy;
        pol.addEventListener('change', () => { providers.setPolicy(pol.value).then(() => { s.policy = pol.value; }).catch(opts.fail); });
        const mode = /** @type {any} */ (h('dm-select', { label: t('ai.mode'), title: opts.modeHint || t('ai.mode.hint'), 'data-ai-mode': '' }));
        mode.options = opts.modes.map((id) => ({ value: id, label: t('ai.mode.' + id) }));
        mode.value = s.mode;
        mode.addEventListener('change', () => { if (opts.toDraw && opts.toDraw(mode.value)) { mode.value = s.mode; return; } s.mode = opts.modes.includes(mode.value) ? mode.value : opts.modes[0]; opts.onMode(); });
        const model = aiProviders.modelSelect(s.providers.find((p) => p.id === s.providerId) || null, opts.fail);
        return [sel, pol, mode, model];
      }

      /** The providers' dialog and the AI's question (moved to ui/bearbeta/ai-providers and ui/bearbeta/ai-run); kept here for their callers. */
      const manage = aiProviders.manage;
      const edit = aiProviders.edit;
      const questionBox = aiRun.questionBox;
      /** The collisions decided (moved to ui/share/change-proposal, which Dela's Till CDE shares); kept here for its callers. */
      return { create, manage, edit, controls, questionBox, coreError, decideConflicts: changeProposal.decideConflicts };
    });
})();
