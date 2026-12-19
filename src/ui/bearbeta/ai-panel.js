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
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ai-panel', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/icons', 'ai/providers', 'ai/agent', 'ai/write-tools', 'ai/check-tools', 'ui/bearbeta/ai-check', 'data/selection', 'data/recipes', 'data/ifc-ops', 'data/datasets', 'data/ifc-validation', 'api/connectors', 'api/families/opencde', 'platform/storage/idb', 'analysis/ids-presets', 'ui/bearbeta/site-map', 'ui/share/change-proposal', 'ui/share/review', 'ui/bearbeta/ai-run', 'ui/bearbeta/ai-providers', 'ai/core-words'],
    (base, basic, overlays, icons, providers, agent, writeTools, checkTools, aiCheck, selection, recipes, ifcOps, datasets, validation, connectors, opencde, idb, idsPresets, siteMap, changeProposal, review, aiRun, aiProviders, coreWords) => {
      const { h, t, i18n, replace } = base;
      const LAST_SETTING = 'ai.lastProvider';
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
      const cssColor = (name) => ((globalThis.getComputedStyle ? getComputedStyle(document.documentElement).getPropertyValue(name) : '') || '').trim() || '#888888';

      /**
       * @param {any} ctx shell context
       * @param {{datasetId: string, mode?: string, brief?: string, tileFactory?: Function, onMarked?: Function, preview?: (preview: {bytes?: Uint8Array|null, colors?: Array<{color: string, ids: number[]}>}|null) => any, onApproved?: Function, bounds?: (ids: number[]) => ({min: number[], max: number[]}|null), pictures?: (shots: any[]) => Promise<string[]>, onChange?: (changeset: any) => void, changesApart?: boolean}} options
       *   onChange: the panel drawn anew, with its change set (the plan view draws the walls not yet previewed)
       *   changesApart: the change set drawn in `changesEl`, the card Ändringar that the caller shows, instead of in the panel
       */
      function create(ctx, options) {
        const { shell } = ctx;
        const s = { providers: [], providerId: '', policy: 'ask', mode: MODES.includes(String(options.mode)) ? String(options.mode) : 'ask', question: options.brief ? String(options.brief) : '', busy: false, answer: '', steps: [], elements: [], usage: null, error: '', history: [], exchanges: [],
          changeset: writeTools.create(options.datasetId), preview: null, previewing: false, approving: false, proposing: false, proposed: null, cde: null, approvingServer: false,
          attachments: [], questionBox: null, picturesFrom: '', albums: [], factsFrom: '', tables: [],
          form: { building: '', storeys: '', length: '', width: '', height: '', foundation: '', roof: '', purpose: '', purposeText: '', stage: '' }, detail: 'main', ids: '', idsTitles: {}, nextLabel: 'photo', material: null, uploading: false, opsForm: null, heightsSource: false, factsHeights: false, canPropose: null, projectPolicy: undefined,
          findings: checkTools.create(options.datasetId), none: false, lastQuestion: '' };
        const el = h('div', { class: 'dm-card dm-stack-sm', 'data-ai-panel': '' });
        // The card Ändringar (F191 a): the change set apart from the AI, when the caller shows it as a card of its own.
        const changesEl = h('div', { class: 'dm-card dm-stack-sm', 'data-changes-panel': '' });
        let abort = null;
        // What the run does now, and the question brought forward once when it comes (B-83).
        const run = aiRun.create({ onChange: () => render() });
        let shownQuestion = null;
        const unsubscribe = providers.subscribe(() => load().then(render));
        // Where the chosen provider's key is (session, stored, locked, missing), kept up to date (B-83).
        const keys = aiProviders.keyWatch(() => provider(), () => render());
        const log = (msg, kind) => { if (shell && shell.log) shell.log(msg, kind || 'ok'); };
        const fail = (err, at) => { s.error = String((err && err.message) || err); s.errorAt = at || 'ai'; log(`AI: ${s.error}`, 'error'); };
        /**
         * A failure of the change set (preview, approval, proposal): shown in the card Ändringar when that stands apart. A Python
         * traceback from the core is shown as the core's own words with the step it names, its operation in plain words and what to
         * do; the whole traceback goes to the log only.
         */
        const failChange = (err) => {
          const raw = String((err && err.message) || err);
          const core = coreError(raw);
          if (!core) { fail(err, 'changes'); return; }
          log(`AI: ${raw}`, 'error');
          s.errorAt = 'changes';
          // The errors met most often in the app's language (ai/core-words), the others as the core wrote them.
          const words = coreWords.wordsOf(core.message);
          s.error = core.step ? t('ai.change.err.step', { step: core.step, tool: i18n.has('ai.tool.' + core.tool) ? t('ai.tool.' + core.tool) : core.tool, error: words })
            : t('ai.change.err.core', { error: words });
        };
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
        const flow = changeProposal.create({ state: s, log, fail: failChange, render: () => render(), busy: () => s.busy });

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
          s.idsTitles = Object.fromEntries((await idsPresets.list().catch(() => [])).map((x) => [x.file, x.title]));
          s.providers = list;
          await keys.refresh();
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
        async function askNow() {
          const p = provider();
          const brief = s.question.trim();
          // In the build mode the building's facts and the level of detail open the brief (decision F43 b); facts alone are enough to start.
          // A check may start from the photos alone.
          const question = building() ? [factsBlock(), brief].filter(Boolean).join('\n\n') : checking() && !brief ? t('ai.check.question.default') : brief;
          if (s.busy || !p || !(building() ? brief || factsGiven() : checking() ? brief || s.attachments.length : brief)) return;
          // A project that allows only local models (Dataregium's F29 a) refuses a cloud provider for its model, before anything is sent.
          if (s.material && !providers.isLocal(p.baseUrl)) {
            if (s.projectPolicy === undefined) s.projectPolicy = await opencde.aiPolicy(s.material.connector, s.material.cde.projectId).catch(() => null);
            if (s.projectPolicy === 'local') { s.error = t('ai.err.policy.project', { project: s.material.cde.projectName || s.material.cde.projectId, host: providers.hostOf(p.baseUrl) }); render(); return; }
          }
          s.busy = true; s.error = ''; s.answer = ''; s.steps = []; s.elements = []; s.usage = null; s.none = false; s.lastQuestion = s.question;
          run.start(); render();
          abort = new AbortController();
          try {
            const out = await agent.ask({ provider: p, datasetId: options.datasetId, question, history: s.history, changeset: changing() ? s.changeset : null, build: building(), check: checking(), findings: checking() ? s.findings : undefined, ids: building() ? await requirements() : null, images: withPictures() ? s.attachments.map((a, i) => ({ mediaType: a.mediaType, data: a.data, caption: captionOf(a, i + 1), name: a.name, where: a.where, when: a.when })) : undefined, ask: building() ? run.ask(askPerson) : undefined, signal: abort.signal, onEvent: (ev) => { run.event(ev); if (ev.type === 'tool') { s.steps.push(ev.step); renderSteps(); } } });
            s.answer = out.answer; s.steps = out.steps; s.elements = out.elements; s.usage = out.usage;
            // A change or a build that ended without a step says so, with the AI's words (B-83).
            s.none = (s.mode === 'change' || s.mode === 'build') && !s.changeset.ops.length && out.stopped !== 'cancelled';
            // The next question continues the conversation, but only the words: the tool traffic is not carried on.
            s.history = s.history.concat([{ role: 'user', content: question }, { role: 'assistant', content: out.answer }]).slice(-10);
            s.exchanges.push({ question, answer: out.answer, elements: out.elements.length });
            if (changing()) {
              // A preview shows one change set; a changed set needs a new one.
              if (out.steps.some((step) => writeTools.has(step.name))) await dropPreview();
              log(t('ai.log.changes', { n: i18n.formatNumber(s.changeset.ops.length), tools: String(out.steps.length) }), out.stopped === 'answered' ? 'ok' : 'warn');
              if (checking()) log(t('ai.check.log', { n: i18n.formatNumber(s.findings.findings.length) }), 'ok');
            } else log(t('ai.log.answered', { tools: String(out.steps.length), input: i18n.formatNumber(out.usage.input), output: i18n.formatNumber(out.usage.output) }), out.stopped === 'answered' ? 'ok' : 'warn');
            await idb.setSetting(LAST_SETTING, p.id);
          } catch (err) { fail(err); }
          run.stop();
          abort = null; s.busy = false; s.question = ''; render();
        }
        function cancel() { if (abort) abort.abort(); }
        /** The last question again, as it was (Fråga igen). */
        function askAgain() { if (s.busy) return; s.question = s.lastQuestion; askNow(); }
        /** The last question back in its box to be changed (Ändra frågan). */
        function refineQuestion() { s.question = s.lastQuestion; s.none = false; render(); aiRun.refine(el, s.lastQuestion); }
        // ---- build mode (decision F43 a): a question to the person, and pictures and drawings as the brief's material ----
        const MAX_IMAGES = 16; const MAX_SIDE = 1600; const MAX_PAGES = 8; const MAX_RAW_BYTES = 4 * 1024 * 1024;
        /** Bytes as base64 without a prefix, in slices so that a large picture does not overflow the call stack. */
        function base64Of(bytes) {
          let s = '';
          for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
          return btoa(s);
        }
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
            try { s.attachments.push(Object.assign({ name, mediaType: 'image/jpeg', data: await shrink(new Blob([f.bytes], { type: f.type })), label: s.nextLabel }, where ? { where } : null, row[4] ? { when: String(row[4]) } : null)); } catch (err) { fail(err); }
          }
          render();
        }
        /** Facts from a dataset into the brief (F43 b): a footprint from the map or measurements from a field form, as text. */
        async function addFacts(datasetId) {
          if (!datasetId) return;
          try {
            // The ground heights only when the person has turned them on: a call to Lantmäteriet with their key, after consent.
            const got = await D.require('ai/build-input').facts(datasetId, { heights: !!(building() && s.factsHeights && s.heightsSource) });
            s.question = (s.question ? s.question.replace(/\s+$/, '') + '\n\n' : '') + got.text;
            log(t('ai.build.facts.added', { name: got.name, n: i18n.formatNumber(got.rows), g: i18n.formatNumber(got.geometries) }), 'ok');
            if (got.heights) log(t('ai.build.facts.heights.added', { h: i18n.formatNumber(got.heights) }), 'ok');
            if (got.heightsError) log(t('ai.build.facts.heights.failed', { error: got.heightsError }), 'warn');
          } catch (err) { fail(err); }
          render();
        }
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
          const pick = albums.length ? basic.select(t('ai.build.pictures'), [{ value: '', label: '–' }].concat(albums.map((a) => ({ value: a.id, label: a.name }))), s.picturesFrom, (v) => { s.picturesFrom = v; }) : null;
          const labelPick = basic.select(t('ai.build.label'), LABELS.map((k) => ({ value: k, label: t('ai.build.label.' + k) })), s.nextLabel, (v) => { s.nextLabel = LABELS.includes(v) ? v : 'photo'; }, { 'data-ai-label': '' });
          // A check sends the pictures with its question, not with a brief; the material and the ground heights belong to the brief.
          const hint = t(checking() ? 'ai.check.attach.hint' : 'ai.build.attach.hint');
          return h('div', { class: 'dm-stack-xs', 'data-ai-attachments': String(s.attachments.length) },
            h('div', { class: 'dm-row-wrap' },
              labelPick,
              basic.button({ label: t('ai.build.attach'), icon: 'images', size: 'sm', title: hint, 'data-ai-attach': '', onClick: () => input.click() }),
              pick, pick ? basic.button({ label: t('ai.build.pictures.add'), icon: 'image', size: 'sm', disabled: !s.picturesFrom, 'data-ai-pictures-add': '', onClick: () => addPictures(s.picturesFrom) }) : null, input,
              s.material && building() && D.has('data/model-material') ? basic.button({ label: t('ai.build.material'), icon: 'upload', size: 'sm', title: t('ai.build.material.hint'), loading: s.uploading, disabled: !s.question.trim() && !s.attachments.length, 'data-ai-material': '', onClick: uploadMaterial }) : null),
            s.tables.length ? h('div', { class: 'dm-row-wrap' },
              basic.select(t('ai.build.facts'), [{ value: '', label: '–' }].concat(s.tables.map((d) => ({ value: d.id, label: d.name }))), s.factsFrom, (v) => { s.factsFrom = v; if (building()) render(); }),
              basic.button({ label: t('ai.build.facts.add'), icon: 'table', size: 'sm', disabled: !s.factsFrom, title: t(checking() ? 'ai.check.facts.hint' : 'ai.build.facts.hint'), 'data-ai-facts-add': '', onClick: () => addFacts(s.factsFrom) }),
              s.heightsSource && building() ? heightsSwitch() : null) : null,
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

        // ---- the change set ------------------------------------------------------------------------------------
        /** New elements green, changed ones yellow, for the 3D view. @param {any} report */
        function colorsOf(report) {
          const ids = (list) => (list || []).map((e) => Number(e.id)).filter(Number.isFinite);
          return [{ color: cssColor('--dm-ok'), ids: ids(report && report.created) }, { color: cssColor('--dm-warn'), ids: ids(report && report.changed) }].filter((g) => g.ids.length);
        }
        async function dropPreview() {
          const had = !!s.preview;
          s.preview = null; s.proposed = null;
          if (had && options.preview) await options.preview(null);
        }
        /** The change set on a copy of the model: the candidate drawn in 3D and the wheel's report shown. The dataset is untouched. */
        async function previewNow() {
          if (s.previewing || s.busy || !s.changeset.ops.length) return;
          s.previewing = true; s.error = ''; render();
          try {
            const out = await ifcOps.previewChangeset(options.datasetId, writeTools.toWheel(s.changeset), { ids: building() ? await requirements() : null, changesetId: s.changeset.id });
            s.preview = { report: out.report || {}, bytes: out.bytes, server: null };
            if (options.preview) await options.preview({ bytes: out.bytes, colors: colorsOf(out.report) });
            await precheckOf(out.bytes);
          } catch (err) { failChange(err); }
          s.previewing = false; render();
        }
        /** The server's precheck of the candidate, for a model fetched from a Dataregium the user is signed in to; its failure is a line, not an error. */
        async function precheckOf(bytes) {
          const meta = await datasets.get(options.datasetId);
          const cde = meta && meta.source && meta.source.cde;
          s.cde = cde && cde.connectorId && cde.projectId ? cde : null;
          if (!s.cde || !s.preview) return;
          const connector = await connectors.get(cde.connectorId);
          if (!connector || !opencde.isOpenCde(connector) || !opencde.signedIn(connector)) return;
          s.opsForm = await opencde.opsForm(connector).catch(() => null);
          // A server that takes a whole file gets one when the change set cannot express everything (decision F124 a).
          s.takesFiles = await opencde.takesFiles(connector).catch(() => false);
          // Dataregium's floor for proposing is the role editor (its F35 a): without it the button is not offered.
          s.canPropose = await opencde.canPropose(connector, cde.projectId).catch(() => true);
          const mine = s.preview;
          mine.server = { status: 'pending' }; render();
          try {
            const report = await opencde.precheck(connector, cde.projectId, bytes, (meta.model && meta.model.file) || 'model.ifc', { onStatus: () => {} });
            if (s.preview !== mine) return;
            mine.server = report ? { status: validation.STATUSES.includes(report.status) ? report.status : 'unknown', counts: validation.counts(report), report } : null;
          } catch (err) { if (s.preview === mine) mine.server = { status: 'failed', error: String((err && err.message) || err) }; }
          render();
        }
        /** The proposal's form: the changes of existing instances, and what only the description can tell. */
        const proposalOf = (report) => (report && report.proposal && Array.isArray(report.proposal.changes) ? report.proposal : null);
        /** Whether the proposal goes as the whole candidate file: the change set cannot express it all, and the server takes files. */
        function asFile(proposal) {
          const un = proposal.unexpressed || {};
          const withOps = !!s.opsForm && s.changeset.ops.length > 0;
          return !withOps && !!s.takesFiles && !!(s.preview && s.preview.bytes) && !!(proposal.truncated || un.created || un.deleted || un.relations || un.geometry);
        }
        function proposalText(proposal) {
          const un = proposal.unexpressed || {};
          if (asFile(proposal)) return t('ai.change.propose.file', { n: i18n.formatNumber(proposal.changes.length), created: i18n.formatNumber(un.created || 0), deleted: i18n.formatNumber(un.deleted || 0), relations: i18n.formatNumber(un.relations || 0) });
          const lines = [t('ai.change.propose.summary', { n: i18n.formatNumber(proposal.changes.length), m: i18n.formatNumber(Number(proposal.instances) || 0) })];
          if (s.opsForm && s.changeset.ops.length) lines.push(t('ai.change.propose.ops', { n: i18n.formatNumber(s.changeset.ops.length) }));
          else if (un.created || un.deleted || un.relations) lines.push(t('ai.change.propose.unexpressed', { created: i18n.formatNumber(un.created || 0), deleted: i18n.formatNumber(un.deleted || 0), relations: i18n.formatNumber(un.relations || 0) }));
          return lines.join(' ');
        }
        /**
         * The previewed change set as a change proposal on Dataregium: a BCF topic with the attribute-level changes as its snippet in
         * the server's form, the base version and the signed-in user as provenance. The model is neither changed nor published.
         * @param {{title: string, description?: string}} [given] the words, when the dialog is not to ask
         */
        async function proposeNow(given) {
          const report = s.preview && s.preview.report;
          const proposal = proposalOf(report);
          const cde = s.cde;
          if (s.proposing || s.busy || !proposal || !cde) return;
          const withOps = !!s.opsForm && s.changeset.ops.length > 0;
          const whole = asFile(proposal);
          if (!proposal.changes.length && !withOps && !whole) { failChange(new Error(t('ai.change.propose.none'))); render(); return; }
          const connector = await connectors.get(cde.connectorId);
          if (!connector) { failChange(new Error(t('cde.err.noconnector', { host: cde.host }))); render(); return; }
          const project = cde.projectName || cde.projectId;
          const last = s.exchanges.length ? s.exchanges[s.exchanges.length - 1].question : '';
          const defaults = { project, title: (last || t('ai.change.title')).replace(/\s+/g, ' ').slice(0, 120), description: s.changeset.ops.map((op) => writeTools.describe(op)).join('\n') + '\n\n' + proposalText(proposal) };
          const values = given || await changeProposal.askWords({ title: defaults.title, description: defaults.description, hint: t('ai.change.propose.hint.dialog', { project }), help: 'cad-bim#ändra-med-ai' });
          if (!values) return;
          if (whole) { await proposeFile(connector, values, defaults); return; }
          // What leaves the app goes through the review (CLAUDE.md): new values that look like personal data are kept or struck.
          const reviewed = await review.changeSet(ctx, { changes: proposal.changes, server: connector.name, project });
          if (!reviewed) return;
          if (!reviewed.changes.length && !withOps) { failChange(new Error(t('cde.propose.none.left'))); render(); return; }
          if (reviewed.dropped) log(t('cde.propose.dropped', { n: i18n.formatNumber(reviewed.dropped) }), 'info');
          s.proposing = true; s.error = ''; render();
          try {
            const p = provider();
            await flow.send(connector, { title: values.title || defaults.title, description: values.description || defaults.description, changes: reviewed.changes,
              aiModel: p ? p.model : null, toolCall: s.changeset.ops.map((op) => op.tool).join(',') || null, ops: withOps ? await guidOps(writeTools.toWheel(s.changeset)) : undefined });
          } catch (err) { failChange(err); if (err && err.status === 403) s.error = t('ai.change.propose.role'); }
          s.proposing = false; render();
        }
        /**
         * The candidate as a whole file on Dataregium (decision F124 a): through the review as an upload's file, where a choice to change
         * something is made in a copy that holds the candidate, then sent as the topic's own snippet on the base version.
         */
        async function proposeFile(connector, values, defaults) {
          const meta = await datasets.get(options.datasetId);
          const name = (meta && meta.model && meta.model.file) || 'model.ifc';
          const reviewed = await review.review(ctx, [options.datasetId]);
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
            await flow.sendFile(connector, { title: values.title || defaults.title, description: values.description || defaults.description, bytes, fileName: name,
              aiModel: p ? p.model : null, toolCall: s.changeset.ops.map((op) => op.tool).join(',') || null });
          } catch (err) { failChange(err); if (err && err.status === 403) s.error = t('ai.change.propose.role'); }
          s.proposing = false; render();
        }
        /** The operations with the model's GlobalIds for its STEP ids, read from the dataset's own table (decision F34 a at Dataregium). */
        async function guidOps(ops) {
          const ids = new Set();
          for (const op of ops) {
            for (const x of Array.isArray(op.ids) ? op.ids : []) if (Number.isInteger(x)) ids.add(x);
            for (const key of ['wall_id', 'roof_id', 'slab_id', 'id', 'type', 'part_of', 'host', 'assembly', 'to', 'building']) if (Number.isInteger(op[key])) ids.add(op[key]);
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
        // What the change set takes away: the elements named, and with purge_unused (core 1.10.0) or remove_psets (core 1.36.0) what
        // the preview removed, at least one.
        const deletions = () => {
          const named = s.changeset.ops.filter((op) => op.tool === 'delete_elements').reduce((n, op) => n + op.ids.length, 0);
          const removed = (s.preview && s.preview.report && Array.isArray(s.preview.report.deleted) ? s.preview.report.deleted.length : 0);
          return s.changeset.ops.some((op) => op.tool !== 'delete_elements' && writeTools.DELETES.includes(op.tool)) ? Math.max(named, removed, 1) : named;
        };
        /** The previewed change set as a recipe step: undoable, logged with its provenance, a new version of the model. */
        async function approveNow() {
          const report = s.preview && s.preview.report;
          if (s.approving || s.busy || !report || Number(report.errors) > 0) return;
          const n = deletions();
          if (n && !(await overlays.dialog.confirm(t('ai.change.confirm.delete', { n: i18n.formatNumber(n) }), { danger: true }))) return;
          s.approving = true; s.error = ''; render();
          try {
            const p = provider();
            const provenance = { provider: p ? p.name : '', model: p ? p.model : '', questions: s.exchanges.map((x) => x.question).slice(-5), at: new Date().toISOString() };
            const colors = colorsOf(report);
            // The colours first: the redraw that the new version causes then shows them on the changed model.
            s.preview = null;
            if (options.preview) await options.preview(colors.length ? { colors } : null);
            const result = await recipes.apply(options.datasetId, 'ifc_changeset', { changes: JSON.stringify(writeTools.toWheel(s.changeset)), provenance: JSON.stringify(provenance), changeset_id: s.changeset.id });
            const express = result && result.report && result.report.express;
            if (express) log(express.ran ? t('ai.change.express.ok') : t('ai.change.express.skipped', { note: String(express.note || '') }), express.ran ? 'ok' : 'warn');
            s.changeset = writeTools.create(options.datasetId);
            const msg = t('ai.change.approved', { created: i18n.formatNumber((report.created || []).length), changed: i18n.formatNumber((report.changed || []).length), deleted: i18n.formatNumber((report.deleted || []).length) });
            log(msg, 'ok'); overlays.toast.show(msg, { kind: 'ok', timeout: 8000 });
            if (options.onApproved) options.onApproved(result);
          } catch (err) { failChange(err); }
          s.approving = false; render();
        }
        async function rejectNow() {
          if (s.busy || s.previewing || s.approving) return;
          s.changeset = writeTools.create(options.datasetId);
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
          const made = pairs(rec.made); const resources = pairs(rec.resources);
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
        let stepsEl = null;
        function renderSteps() { if (stepsEl) replace(stepsEl, s.steps.length ? h('ol', { class: 'dm-list dm-xs', 'data-ai-steps': '' }, s.steps.map(stepLine)) : null); }
        function renderChanges() {
          const cs = s.changeset;
          const report = s.preview && s.preview.report;
          const errors = report ? Number(report.errors) || 0 : 0;
          const proposal = s.cde && !s.cde.documentId ? null : proposalOf(report);
          // A change proposal is a BCF topic: it needs the BCF API, BIM och GIS, of the app and of the server (platform/tier).
          const serverProposal = !!(s.cde && proposal && D.require('platform/tier').shows('cde.bcf', { server: s.cde.connectorId }));
          // A rule's finding carries its code, and a warning is shown apart from the errors.
          const finding = (f) => h('li', { class: f.kind === 'rule' && f.level !== 'error' ? 'dm-xs dm-help' : 'dm-xs', 'data-ai-rule': f.rule || null, text: `${f.rule ? f.rule + ' · ' : ''}${f.ifc_class || ''}${f.id ? ' #' + f.id : ''}${f.attribute ? ' ' + f.attribute : ''}: ${f.message || ''}` });
          const ruleWarnings = report && report.rules ? Number(report.rules.warnings) || 0 : 0;
          const ids = report && report.ids;
          const apart = !!options.changesApart;
          // What each step did in IFC (phase 3 g): the preview's records by step number, step 0 the work after the steps.
          const records = report && Array.isArray(report.steps) ? report.steps.filter((r) => r && typeof r === 'object') : [];
          const byStep = new Map(records.filter((r) => Number(r.step) > 0).map((r) => [Number(r.step), r]));
          const after = records.filter((r) => Number(r.step) === 0).pop();
          return h('div', { class: 'dm-stack-sm', 'data-ai-changeset': '' },
            // Apart (the model view's inspector, B-151) what Ändringar is and that Python previews them are the heading's tip.
            h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', title: apart ? `${t('changes.hint')} ${t('ai.change.python')}` : null, 'data-changes-heading': apart ? '' : null, text: t(apart ? 'changes.title' : 'ai.change.title') }), h('span', { class: 'dm-help dm-xs', 'data-ai-change-count': '', text: t('ai.change.steps', { n: i18n.formatNumber(cs.ops.length) }) })),
            apart && s.error && s.errorAt === 'changes' ? h('p', { class: 'dm-error', 'data-changes-error': '', text: s.error }) : null,
            cs.ops.length ? h('ol', { class: 'dm-list dm-xs', 'data-ai-changes': '' }, cs.ops.map((op, i) => h('li', { class: writeTools.DELETES.includes(op.tool) ? 'dm-small dm-error' : 'dm-small' },
              h('span', { text: writeTools.describe(op) }), ifcOf(byStep.get(i + 1))))) : h('p', { class: 'dm-help dm-xs', text: t('ai.change.empty') }),
            cs.ops.length && after ? ifcOf(after, t('changes.ifc.after')) : null,
            report ? h('div', { class: 'dm-stack-sm', 'data-ai-report': '' },
              h('p', { class: 'dm-small', text: t('ai.change.report', { created: i18n.formatNumber((report.created || []).length), changed: i18n.formatNumber((report.changed || []).length), deleted: i18n.formatNumber((report.deleted || []).length) }) }),
              h('p', { class: errors ? 'dm-error dm-small' : 'dm-help dm-xs', 'data-ai-findings': String(errors), text: errors ? t('ai.change.findings', { n: i18n.formatNumber(errors) }) : t('ai.change.findings.none') }),
              Array.isArray(report.findings) && report.findings.length ? h('ul', { class: 'dm-list dm-xs' }, report.findings.slice(0, 10).map(finding)) : null,
              ruleWarnings ? h('p', { class: 'dm-help dm-xs', 'data-ai-rule-warnings': String(ruleWarnings), text: t('ai.change.rules.warnings', { n: i18n.formatNumber(ruleWarnings) }) }) : null,
              ids ? h('p', { class: ids.error || (ids.failed || []).length ? 'dm-small' : 'dm-help dm-xs', 'data-ai-ids-result': ids.error ? 'error' : String((ids.failed || []).length),
                text: ids.error ? t('ai.change.ids.error', { file: ids.file || '', error: ids.error }) : t('ai.change.ids.result', { file: ids.file || '', passed: i18n.formatNumber(Number(ids.passed) || 0), n: i18n.formatNumber(Number(ids.specifications) || 0), failed: (ids.failed || []).map((x) => x.name).slice(0, 5).join('; ') || '–' }) }) : null,
              // The wheel's notes: what it could not do in the file's schema, and what the model still lacks (no CRS, GRF003).
              Array.isArray(report.notes) && report.notes.length ? h('ul', { class: 'dm-list dm-xs', 'data-ai-notes': String(report.notes.length) }, report.notes.slice(0, 10).map((n) => h('li', { class: 'dm-help dm-xs', text: String(n) }))) : null,
              s.preview.server ? h('p', { class: s.preview.server.status === 'issues' || s.preview.server.status === 'failed' ? 'dm-error dm-small' : 'dm-help dm-xs', 'data-ai-precheck': s.preview.server.status,
                text: t('ai.change.precheck.' + s.preview.server.status, { n: i18n.formatNumber((s.preview.server.counts || {}).findings || 0), errors: i18n.formatNumber((s.preview.server.counts || {}).errors || 0), error: s.preview.server.error || '' }) }) : null,
              s.cde && proposal ? h('p', { class: 'dm-help dm-xs', 'data-ai-proposal': String(proposal.changes.length), text: proposalText(proposal) }) : null,
              ...flow.view()) : null,
            h('div', { class: 'dm-row-wrap' },
              basic.button({ label: t('ai.change.preview'), icon: 'eye', size: 'sm', loading: s.previewing, disabled: !cs.ops.length || s.busy, title: t('ai.change.preview.hint'), 'data-ai-preview': '', onClick: previewNow }),
              basic.button({ label: t('ai.change.approve'), icon: 'check', size: 'sm', loading: s.approving, disabled: !report || errors > 0 || s.busy, title: t('ai.change.approve.hint'), 'data-ai-approve': '', onClick: approveNow }),
              serverProposal && s.canPropose === false ? h('p', { class: 'dm-help dm-xs', 'data-ai-propose-role': '', text: t('ai.change.propose.role.none') }) : null,
              serverProposal && s.canPropose !== false ? basic.button({ label: t('ai.change.propose'), icon: 'share-2', size: 'sm', loading: s.proposing, disabled: !(proposal.changes.length || (s.opsForm && cs.ops.length) || asFile(proposal)) || s.busy || !!s.proposed, title: t('ai.change.propose.hint'), 'data-ai-propose': '', onClick: () => proposeNow() }) : null,
              basic.button({ label: t('ai.change.reject'), icon: 'x', size: 'sm', variant: 'ghost', disabled: !cs.ops.length || s.busy, title: t('ai.change.reject.hint'), 'data-ai-reject': '', onClick: rejectNow })),
            apart ? null : h('p', { class: 'dm-help dm-xs', text: t('ai.change.python') }));
        }
        function render() {
          if (options.onChange) options.onChange(s.changeset);
          const [sel, pol, mode, model] = controls(s, { modes: MODES, fail: (err) => { fail(err); render(); }, onMode: render, onProvider: () => keys.refresh().then(render) });
          const q = /** @type {any} */ (h('dm-input', { label: t(building() ? 'ai.build.brief' : 'ai.question'), rows: building() ? '6' : '3', placeholder: t(building() ? 'ai.build.placeholder' : checking() ? 'ai.check.placeholder' : changing() ? 'ai.question.placeholder.change' : 'ai.question.placeholder'), 'data-ai-question': '' }));
          q.value = s.question;
          q.addEventListener('input', () => { s.question = q.value; });
          q.addEventListener('keydown', (ev) => { if (/** @type {KeyboardEvent} */ (ev).key === 'Enter' && (/** @type {KeyboardEvent} */ (ev).ctrlKey || /** @type {KeyboardEvent} */ (ev).metaKey)) { ev.preventDefault(); askNow(); } });
          stepsEl = h('div');
          const p = provider();
          replace(el,
            h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: t(building() ? 'ai.title.build' : checking() ? 'ai.title.check' : changing() ? 'ai.title.change' : 'ai.title') }), basic.button({ label: t('ai.providers.manage'), icon: 'settings', size: 'sm', title: t('ai.providers.manage.hint'), 'data-ai-providers': '', onClick: () => manage(ctx).then(() => load().then(render)) })),
            // A question from the AI comes first, marked, while the run waits for the answer (B-83).
            s.questionBox ? questionView() : null,
            h('p', { class: 'dm-help dm-xs', text: t(building() ? 'ai.hint.build' : checking() ? 'ai.hint.check' : changing() ? 'ai.hint.change' : 'ai.hint') }),
            s.providers.length ? h('div', { class: 'dm-row-wrap' }, sel, model, pol, mode) : h('p', { class: 'dm-help', 'data-ai-none': '', text: t('ai.providers.none') }),
            aiProviders.keyNotice(p, keys.state, () => keys.refresh().then(render)),
            building() ? formView() : null,
            q,
            withPictures() ? attachRow() : null,
            h('div', { class: 'dm-row-wrap' },
              run.button({ label: t(building() ? 'ai.build.run' : checking() ? 'ai.check.run' : changing() ? 'ai.propose' : 'ai.ask'), icon: 'cpu', variant: 'primary', size: 'sm', loading: s.busy, disabled: !s.providers.length, title: t('ai.run.hint'), 'data-ai-ask': '', onClick: askNow, focusQuestion: () => aiRun.reveal(el) }),
              s.busy ? basic.button({ label: t('common.cancel'), size: 'sm', title: t('ai.run.cancel.hint'), 'data-ai-cancel': '', onClick: cancel }) : null,
              s.elements.length && !s.busy ? basic.button({ label: t('ai.mark', { n: i18n.formatNumber(s.elements.length) }), icon: 'list-checks', size: 'sm', 'data-ai-mark': '', onClick: mark }) : null),
            run.view(),
            s.error && !(options.changesApart && s.errorAt === 'changes') ? h('p', { class: 'dm-error', 'data-ai-error': '', text: s.error }) : null,
            s.answer && s.none && !s.busy ? aiRun.noChanges({ answer: s.answer, onAgain: askAgain, onRefine: refineQuestion }) : null,
            s.answer && !(s.none && !s.busy) ? h('div', { class: 'dm-stack-sm', 'data-ai-answer': '' }, s.answer.split(/\n{2,}/).map((para) => h('p', { class: 'dm-small', text: para }))) : null,
            checking() ? check.view() : null,
            stepsEl,
            changing() && !options.changesApart ? renderChanges() : null,
            s.usage ? h('p', { class: 'dm-help dm-xs', 'data-ai-usage': '', text: t('ai.usage', { input: i18n.formatNumber(s.usage.input), output: i18n.formatNumber(s.usage.output) }) }) : null,
            s.exchanges.length > 1 ? h('p', { class: 'dm-help dm-xs', text: t('ai.history', { n: String(s.exchanges.length) }) }) : null);
          renderSteps();
          if (options.changesApart) replace(changesEl, renderChanges());
          const asked = s.questionBox ? s.questionBox.q : null;
          if (asked && asked !== shownQuestion) aiRun.reveal(el);
          shownQuestion = asked;
        }
        /**
         * Steps made elsewhere (Python's dm_changeset, B-113 fas 1 c), each {tool, args} with refs counted from its own first step:
         * the write tools check them as the AI's, in order. They are taken whole or not at all: the first step refused takes back those
         * before it, so that the code can be corrected and run again without doubling them. The panel turns to Ändra. `from` names
         * where they came from in the log: Python, or a spreadsheet read back (data/model-sheet).
         * @param {Array<{tool: string, args: any}>} steps
         * @param {{from?: 'python'|'sheet'}} [options]
         * @returns {{added: number, refused: {step: number, tool: string, error: string}|null}}
         */
        function addSteps(steps, options = {}) {
          const sheet = options.from === 'sheet';
          const offset = s.changeset.refs; const held = s.changeset.ops.length;
          let added = 0; let refused = null;
          for (const [i, step] of (Array.isArray(steps) ? steps : []).entries()) {
            const tool = String((step && step.tool) || '');
            // Operations only: manage_changeset is the AI's way to list or clear the change set, not a step.
            const out = tool === 'manage_changeset' ? { error: `unknown tool ${tool}` } : writeTools.call(s.changeset, tool, writeTools.rebase((step && step.args) || {}, offset));
            if (out.error) { refused = { step: i + 1, tool, error: String(out.error) }; break; }
            added++;
          }
          if (refused) { s.changeset.ops.length = held; s.changeset.refs = offset; added = 0; }
          if (added) dropPreview().catch((err) => failChange(err));
          s.mode = 'change';
          const said = refused ? { n: i18n.formatNumber(steps.length), step: String(refused.step), tool: refused.tool, error: refused.error } : { n: i18n.formatNumber(added) };
          if (refused) log(sheet ? t('ai.steps.sheet.refused', said) : t('ai.steps.refused', said), 'error');
          else log(sheet ? t('ai.steps.sheet.added', said) : t('ai.steps.added', said), 'ok');
          render();
          return { added, refused };
        }
        function destroy() { unsubscribe(); keys.destroy(); cancel(); run.stop(); site.destroy(); if (s.preview && options.preview) { s.preview = null; Promise.resolve(options.preview(null)).catch(() => {}); } }
        load().then(render);
        return { el, changesEl, destroy, state: s, run, check, site, ask: (question) => { s.question = question; return askNow(); }, attach: (list) => { s.attachments = s.attachments.concat(list || []); render(); }, addFacts, mark, load, preview: previewNow, approve: approveNow, reject: rejectNow, propose: proposeNow, approveOnServer: flow.approve, resolveConflicts: flow.resolve, setMode: (m) => { s.mode = MODES.includes(m) ? m : 'ask'; render(); },
          /** A step made by hand (ui/bearbeta/model-tools) in the same change set as the AI's: write-tools' result, and the preview dropped. */
          add: (name, args) => { const out = writeTools.call(s.changeset, name, args); if (!out.error) dropPreview().catch((err) => failChange(err)); render(); return out; },
          addSteps };
      }

      /**
       * The panel's choices of provider, its model, the policy and the mode, as the model's and the plan's panels (ui/bearbeta/plan-ai)
       * show them; the model is kept with its provider (B-83).
       * @param {{providers: any[], providerId: string, policy: string, mode: string}} s the panel's state, changed in place
       * @param {{modes: string[], fail: (err: any) => void, onMode: () => void, modeHint?: string, onProvider?: () => void}} opts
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
        mode.addEventListener('change', () => { s.mode = opts.modes.includes(mode.value) ? mode.value : opts.modes[0]; opts.onMode(); });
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
