// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dela: a dataset, or its original file, to a project on an OpenCDE server. The dataset is written in a file format from a copy
 * that has been through the review, or the original is sent after the warning (an IFC model's file through the review, which
 * looks inside it and cleans the copy), and the file goes up through the Documents API
 * (the server's own page asks for title and version) or as a BCF document. A dataset that came from the CDE can go back as a new
 * version of the same document. A workspace bundle (the package dialog, through the review) goes the same way, so that two
 * Dataspatium users share through the server; the source view's files card receives it on the other side. A model fetched from
 * Dataregium and changed since in the table or with Python can instead go as a change proposal (decision F123 a): the changes from
 * the base version's file (fetched from the server, since each step replaces the model's own) to the model's, in the server's form,
 * through the review and ui/share/change-proposal, as in the AI panel; when the changes cannot carry what changed (new or deleted
 * elements, relationships, shapes) and the server takes files, the whole file goes instead, through the review as an upload
 * (decision F124 a). When the server has a newer version than the one the model was fetched as, the proposal first merges what came
 * between into the model in the browser (data/ifc-merge, IfcMerge's rules, PLAN 18): a clean merge becomes the model and the proposal
 * is made against the latest version, and conflicts are listed here before anything goes; the server still decides at the approval.
 * When bytes of a file would be lost (read as replacement characters), the proposal asks before it goes, with *Choose encoding* as
 * the way out; a file whose encoding was a guess can be named one under *More options* and the merge run again (`encodings`).
 * A 412 of the server's ifcmerge names the branch it keeps the upload on for a while (its phase 5.5): the panel compares it with the
 * latest version in Bearbeta's 3D view, and says so when the branch is gone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/cde-send', ['ui/base', 'ui/basic', 'data/datasets', 'data/kinds', 'data/model', 'data/ifc-ops', 'data/ifc-merge', 'api/connectors', 'ui/share/review', 'data/share-scan', 'platform/tier', 'ui/settings/tier', 'data/ifc-validation'], (base, basic, datasets, kinds, model, ifcOps, ifcMerge, connectors, review, shareScan, tier, tierUi, validation) => {
    const { h, t, i18n, replace } = base;
    /** A value of a conflict in brief: a typed value, a reference, a list or STEP text (Dataregium's conflict_details). */
    function brief(v) {
      if (v === null || v === undefined || v === '') return '–';
      if (typeof v === 'object') { const s = JSON.stringify(v); return s.length > 80 ? s.slice(0, 77) + '…' : s; }
      const s = String(v); return s.length > 80 ? s.slice(0, 77) + '…' : s;
    }
    /**
     * The reading of a merge in a few words after the done line: each side's encoding worth a word and the strings written again.
     * @param {{sides: any[], reencoded: number}} rd @param {string} theirs
     */
    function readingWords(rd, theirs) {
      const parts = rd.sides.map((x) => t('cde.merge.encoding', { side: sideName(x.side, theirs), encoding: x.encoding || '?' }) + (x.certain ? '' : ' ' + t('cde.merge.encoding.unsure')) + (x.mixed ? ' ' + t('cde.merge.encoding.mixed') : '') + (x.replaced ? ' ' + t('cde.merge.encoding.lost', { n: i18n.formatNumber(x.replaced) }) : ''));
      if (rd.reencoded) parts.push(t('cde.merge.reencoded', { n: i18n.formatNumber(rd.reencoded) }));
      return parts.length ? ' ' + parts.join(' ') : '';
    }
    /**
     * The alignment and the settled owner-history conflicts of a merge in a few words after the done line.
     * @param {{aligned: {paired: number, unpaired: number, blocked: number}|null, resolved: number}} al
     */
    function alignmentWords(al) {
      const parts = [];
      if (al.aligned) {
        parts.push(t('cde.merge.aligned', { n: i18n.formatNumber(al.aligned.paired) }));
        const lone = al.aligned.unpaired + al.aligned.blocked;
        if (lone) parts.push(t('cde.merge.aligned.unpaired', { n: i18n.formatNumber(lone) }));
      }
      if (al.resolved) parts.push(t('cde.merge.resolved.history', { n: i18n.formatNumber(al.resolved) }));
      return parts.length ? ' ' + parts.join(' ') : '';
    }
    /** A side's name in the merge's words: the model here, theirs (as the place names it) or both. */
    const sideName = (side, theirs) => (side === 'ours' ? t('cde.merge.side.ours') : side === 'theirs' ? theirs : side === 'base' ? t('cde.merge.side.base') : t('cde.merge.side.both'));
    const opName = (op) => (op ? t('cde.merge.op.' + op) : '–');
    /**
     * One conflict of the app's merge as a line, in the form of the server's conflict_details (key, base, ours, theirs) with what each
     * side did; a whole file, a duplicated GlobalId and who deleted are said in words. Rendered as text, never as markup.
     * @param {any} x an entry of data/ifc-merge details @param {string} theirs the other side's name
     */
    function mergeLine(x, theirs) {
      const kind = t('cde.merge.kind.' + x.kind);
      let text;
      if (x.kind === 'file') {
        const side = x.ours !== null ? 'ours' : 'theirs';
        text = `${kind}: ${t('cde.merge.file.' + (x.ours !== null ? x.ours : x.theirs), { side: sideName(side, theirs) })}`;
      } else if (x.kind === 'duplicate-globalid') {
        text = `${kind}: ${t('cde.merge.duplicate', { guid: String(x.guid || '?'), ref: String(x.ref), id: String(x.step_id), ours: brief(x.ours), theirs: brief(x.theirs) })}`;
      } else {
        text = t('cde.merge.row', { kind, key: String(x.key) + (x.entity && x.section !== 'header' ? ` (${x.entity})` : ''), base: brief(x.base), ours: brief(x.ours), theirs: brief(x.theirs), ourOp: opName(x.ops.ours), theirOp: opName(x.ops.theirs) });
        if (x.deletedBy) text += ' ' + (x.kind === 'reference-to-deleted' && x.ref !== null ? t('cde.merge.deleted', { ref: String(x.ref), who: sideName(x.deletedBy, theirs) }) : t('cde.merge.deleted.self', { who: sideName(x.deletedBy, theirs) }));
        // Kept, the changed instance would share its GlobalId with what the deleting side added (IfcMerge 0.4.0, its rules 9.1).
        if (x.duplicateIfKept && x.duplicateIfKept.length) {
          text += ' ' + t('cde.merge.duplicate.kept', { guid: x.duplicateIfKept[0].globalId, ids: x.duplicateIfKept.map((d) => '#' + d.id).join(', '), who: sideName(x.duplicateIfKept[0].side, theirs) });
        }
      }
      return text;
    }
    /**
     * The files of a merge whose bytes would be lost, as sentences: how many bytes, in which file, read as what.
     * @param {any} m the merge's state (its `reading`) @param {string} theirs the other side's name @returns {string[]}
     */
    const lossLines = (m, theirs) => ((m.reading && m.reading.sides) || []).filter((x) => x.replaced > 0)
      .map((x) => t('cde.merge.lost.side', { n: i18n.formatNumber(x.replaced), side: sideName(x.side, theirs), encoding: x.encoding || '?' }));
    /**
     * Before a clean merge whose bytes would be lost becomes the model and goes: the person sends anyway (true), or chooses an
     * encoding ('choose'), or cancels (anything else); nothing is changed until then.
     * @param {any} ui ctx.ui @param {any} m the merge's state @param {string} theirs the other side's name
     * @returns {Promise<true|'choose'|null>}
     */
    async function confirmLoss(ui, m, theirs) {
      const got = await ui.dialog.open({ title: t('cde.merge.lost.title'), help: 'dela#till-cde',
        body: h('div', { class: 'dm-stack-sm', 'data-cde-merge-loss': '' }, lossLines(m, theirs).map((text) => h('p', { text })), h('p', { class: 'dm-help', text: t('cde.merge.lost.hint') })),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.merge.lost.send'), value: 'send' }, { label: t('cde.merge.lost.choose'), variant: 'primary', value: 'choose', primary: true }] });
      return got === 'send' || got === true ? true : got === 'choose' ? 'choose' : null;
    }
    /**
     * Under *More options*, when the merge did not become the model and a file's encoding was a guess or lost bytes: an encoding per
     * such file (the guess by default) and *Merge again*, which runs the proposal again with them.
     * @param {any} m @param {string} theirs @param {(encodings: Record<string, string>) => void} again
     */
    function encodingChoice(m, theirs, again) {
      const sides = ((m.reading && m.reading.sides) || []).filter((x) => !x.certain || x.replaced > 0);
      if (!sides.length) return null;
      const chosen = Object.assign({}, m.encodings || {});
      const names = D.require('data/ifc-merge').ENCODINGS;
      return h('details', { class: 'dm-more', 'data-cde-merge-encodings': '', open: !!m.open }, h('summary', { text: t('common.more') }),
        h('div', { class: 'dm-stack-sm' },
          h('p', { class: 'dm-help dm-xs', text: t('cde.merge.encoding.hint') }),
          sides.map((x) => basic.select(t('cde.merge.encoding.choose', { side: sideName(x.side, theirs) }),
            [{ value: '', label: t('cde.merge.encoding.guessed', { encoding: x.encoding || '?' }) }].concat(names.map((e) => ({ value: e, label: e }))),
            chosen[x.side] || '', (v) => { if (v) chosen[x.side] = v; else delete chosen[x.side]; }, { 'data-cde-merge-encoding-choice': x.side })),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('cde.merge.again'), icon: 'refresh-cw', size: 'sm', title: t('cde.merge.again.hint'), 'data-cde-merge-again': '', onClick: () => again(Object.assign({}, chosen)) }))));
    }
    /**
     * What the app's merge gave before a proposal goes, in Dela (Till CDE and GitHub alike): the model merged, or the conflicts that
     * stopped the proposal before anything went, or the bytes that would be lost when the person stopped there (`held`), or why it
     * could not run; and what was decided automatically (owner histories). With `again`, a merge that did not become the model offers
     * an encoding for each file that was a guess or lost bytes (encodingChoice).
     * @param {{state: string, details?: any[], resolved?: any[], renumbered?: number, reading?: any, encodings?: any, open?: boolean}} m
     * @param {{theirs: string, done: string, failed: string, title: string, hint: string, fileHint: string}} words the other side's
     *   name and the sentences of the place
     * @param {{again?: (encodings: Record<string, string>) => void}} [actions]
     */
    function mergeView(m, words, actions = {}) {
      if (m.state === 'failed') return h('p', { class: 'dm-warn dm-small', 'data-cde-merge': 'failed', text: words.failed });
      const details = m.details || [];
      const done = m.resolved || [];
      const shown = details.slice(0, 20);
      const whole = details.some((x) => x.kind === 'file');
      const resolved = done.length ? [h('p', { class: 'dm-help dm-xs', text: t('cde.merge.resolved', { n: i18n.formatNumber(done.length) }) }),
        h('ul', { class: 'dm-list dm-xs', 'data-cde-merge-resolved': String(done.length) }, done.slice(0, 20).map((x) => h('li', { class: 'dm-small', text: t('cde.merge.resolved.row', { key: String(x.key), chosen: sideName(x.chosen, words.theirs) }) })))] : [];
      // What the files were read as, when it is worth a word: another encoding than ASCII or UTF-8, an unsure or mixed one, lost
      // characters, and strings written again for the output's edition (they show as changed lines in a text comparison).
      const rd = m.reading || { sides: [], reencoded: 0, lost: 0 };
      const readingLines = rd.sides.map((x) => h('p', { class: x.replaced ? 'dm-warn dm-xs' : 'dm-help dm-xs', 'data-cde-merge-encoding': x.side,
        text: t('cde.merge.encoding', { side: sideName(x.side, words.theirs), encoding: x.encoding || '?' }) + (x.certain ? '' : ' ' + t('cde.merge.encoding.unsure')) + (x.mixed ? ' ' + t('cde.merge.encoding.mixed') : '')
          + (x.replaced ? ' ' + t('cde.merge.encoding.lost', { n: i18n.formatNumber(x.replaced) }) : '') }))
        .concat(rd.reencoded ? [h('p', { class: 'dm-help dm-xs', 'data-cde-merge-reencoded': String(rd.reencoded), text: t('cde.merge.reencoded', { n: i18n.formatNumber(rd.reencoded) }) })] : []);
      if (m.state === 'clean') {
        return h('div', { class: 'dm-stack-sm', 'data-cde-merge': 'clean' },
          h('p', { class: 'dm-help dm-small', text: words.done }),
          ...readingLines,
          m.renumbered ? h('p', { class: 'dm-help dm-xs', 'data-cde-merge-renumbered': String(m.renumbered), text: t('cde.merge.renumbered', { n: i18n.formatNumber(m.renumbered) }) }) : null,
          ...resolved);
      }
      const choice = actions.again ? encodingChoice(m, words.theirs, actions.again) : null;
      if (m.state === 'held') {
        return h('div', { class: 'dm-card dm-stack-sm', 'data-cde-merge': 'held' },
          h('p', { class: 'dm-warn dm-small', text: t('cde.merge.held') }),
          lossLines(m, words.theirs).map((text) => h('p', { class: 'dm-help dm-xs', text })),
          choice);
      }
      return h('div', { class: 'dm-card dm-stack-sm', 'data-cde-merge': 'conflicts', 'data-cde-merge-conflicts': String(details.length) },
        h('h4', { text: words.title }),
        h('ul', { class: 'dm-list dm-xs' }, shown.map((x, i) => h('li', { class: 'dm-small', 'data-cde-merge-conflict': String(i), 'data-kind': x.kind, text: mergeLine(x, words.theirs) }))),
        details.length > shown.length ? h('p', { class: 'dm-help dm-xs', text: t('compare.more', { n: i18n.formatNumber(details.length - shown.length) }) }) : null,
        h('p', { class: 'dm-help dm-small', text: whole ? words.fileHint : words.hint }),
        ...readingLines,
        choice,
        ...resolved);
    }
    /** Tests give a popup of their own; the app opens the server's page in a window. */
    let popup = null;
    /** Tests under file:// give the redirect address too; the app derives it from its root. */
    let redirectOverride = null;

    /**
     * The panel for the tab in Dela.
     * @param {any} ctx shell context @param {{dataset: () => any}} hooks the dataset chosen in the list
     */
    /**
     * The file of a dataset that goes to a server, through the review: an export in `format` of a reviewed copy, or the original
     * after the warning (an IFC model's own file through the review, which looks inside it and cleans the copy). Null when the
     * person cancelled. Also used by Hantera when a dataset is dropped on a server (ui/datasets/server-send).
     * @param {any} ctx @param {any} d @param {{what: 'dataset'|'original', format: string}} choice @returns {Promise<File|null>}
     */
    async function fileOf(ctx, d, choice) {
      if (choice.what === 'dataset' && choice.format === 'model-control-plan') return planInModel(ctx, d);
      const { services, shell } = ctx;
      if (choice.what === 'original' && (await shareScan.isIfc(d.id))) {
        const reviewed = await review.review(ctx, [d.id]);
        if (!reviewed) return null;
        const tr = reviewed.transform[d.id] || {};
        const format = kinds.of(d).wholeFormat;
        // The copy keeps the file's own name, as the model's file does when it goes up unchanged.
        const out = shareScan.changes(tr) ? await shareScan.exportCopy(d, format, tr, { filename: null }) : await services.exporter.exportDataset(d.id, format);
        const note = review.summary(reviewed.transform);
        if (note && shell) shell.log(note, 'info');
        return new File([out.blob], out.filename || D.require('platform/files').safeName(d.name, 'ifc'), { type: out.blob.type || 'application/octet-stream' });
      }
      if (choice.what === 'original') {
        if (!(await review.warn(ctx, [d.id]))) return null;
        const out = await services.exporter.exportDataset(d.id, kinds.of(d).wholeFormat);
        return new File([out.blob], out.filename, { type: out.blob.type || 'application/octet-stream' });
      }
      const reviewed = await review.review(ctx, [d.id]);
      if (!reviewed) return null;
      const out = await shareScan.exportCopy(d, choice.format, reviewed.transform[d.id] || {});
      return new File([out.blob], out.filename, { type: out.blob.type || 'application/octet-stream' });
    }
    /**
     * The model's file with its control plan in IFC (KPL-17, B-126), for a new version in the CDE: the file through the model's
     * review (which looks inside it and cleans a copy) and the plan through the control plan's (the names under who, the texts, the
     * pictures and the organisation), both on copies. Null when the person cancelled.
     * @param {any} ctx @param {any} d the model dataset @returns {Promise<File|null>}
     */
    async function planInModel(ctx, d) {
      const controlPlan = D.require('data/control-plan');
      const reviewed = await review.review(ctx, [d.id]);
      if (!reviewed) return null;
      const tr = reviewed.transform[d.id] || {};
      const info = await controlPlan.info(d.id);
      const points = /** @type {any} */ (await review.points(ctx, { points: await controlPlan.list(d.id), organisation: info.organisation }));
      if (!points) return null;
      const copy = shareScan.changes(tr) ? await shareScan.exportCopy(d, kinds.of(d).wholeFormat, tr, { filename: null }) : null;
      const bytes = copy ? new Uint8Array(await copy.blob.arrayBuffer()) : undefined;
      const cp = await D.ensure(['export'], () => D.require('io/exporters/control-plan-ifc'));
      const blob = await cp.toIfc(d.id, { bytes, points, info: Object.assign({}, info, { organisation: points.organisation || info.organisation }) });
      const file = new File([blob], D.require('platform/files').safeName(d.name, 'ifc'), { type: 'application/x-step' });
      // The plan's IfcWorkPlan, whose GlobalId names the plan's own topic on the server (F268 a): see planTopicFor.
      const m = /=IFCWORKPLAN\('([0-9A-Za-z_$]{22})',[^;]*?'ControlPlan'/.exec(await blob.text());
      if (m) Object.defineProperty(file, 'planGlobalId', { value: m[1] });
      return file;
    }
    /**
     * Before a version with the control plan goes to a server (F266 d, F268 a): the plan's own topic there, labelled Kontrollplan with
     * the IfcWorkPlan's GlobalId as its guid, so that the server signs the version when it comes. Never stops the sending: what went
     * wrong is given back, and the version goes unsigned. @param {any} connector @param {string} projectId @param {any} d @param {any} file
     * @returns {Promise<{guid?: string, created?: boolean, error?: string}|null>}
     */
    async function planTopicFor(connector, projectId, d, file) {
      if (!file || !file.planGlobalId || !projectId || !connector) return null;
      try {
        // Only a server that signs in open standards (its keys as a JWK set) gets the topic; another would only get a topic more.
        const c = await D.require('api/families/opencde').containersOf(connector);
        if (!c || !c.jwksUrl) return null;
        return await D.require('data/control-plan').planTopic(connector, projectId, d.id, file.planGlobalId);
      } catch (err) { D.log('cde-send', err); return { error: String((err && err.message) || err) }; }
    }
    function create(ctx, hooks) {
      const { ui, shell, services } = ctx;
      // The OpenCDE family is part of the group 'families' (src/boot.js), which load() below has loaded before the panel is made.
      const opencde = D.require('api/families/opencde');
      const s = { connectors: [], connector: null, projects: null, projectId: '', what: '', format: '', facts: {}, factsFor: '', how: 'documents', busy: '', error: '', progress: null, done: '', message: '', messageMax: opencde.MESSAGE_MAX, conflict: null,
        // The change proposal (F123 a): whether the server takes them, the model's own steps since it was fetched (for `stepsFor`,
        // read again when `stepsKey` changes), the last proposal computed with its note when it cannot go, and the one sent.
        takesChanges: false, takesFiles: false, steps: null, stepsKey: '', stepsFor: '', proposal: null, proposalNote: '', cde: null, proposed: null, approvingServer: false,
        // The app's own merge with a newer version before a proposal goes (data/ifc-merge): its share done while it runs, then what
        // it gave (clean, conflicts or failed) for the dataset it was made for.
        merging: null, merge: null, again: null,
        // The encodings the person named for a merge's files ({datasetId, map}), and the words the proposal was given, for *Merge again*.
        encodings: null, words: undefined };
      const el = h('div', { class: 'dm-stack' });
      const fail = (err) => { s.error = String((err && err.message) || err); shell.log(s.error, 'error'); };
      const ds = () => hooks.dataset();
      const flow = D.require('ui/share/change-proposal').create({ state: s, log: (msg, kind) => shell.log(msg, kind || 'ok'), fail, render: () => render(), busy: () => !!s.busy });

      async function start() {
        s.connectors = (await connectors.list()).filter((c) => opencde.isOpenCde(c));
        s.connector = s.connectors[0] || null;
        render();
        if (s.connector && opencde.signedIn(s.connector)) { await loadLimits(); await loadProjects(); }
      }
      /** How long a version's message may be on the chosen server (Dataregium's capability git). */
      async function loadLimits() {
        s.messageMax = await opencde.messageMax(s.connector);
        s.takesChanges = await opencde.takesChanges(s.connector);
        s.takesFiles = s.takesChanges && await opencde.takesFiles(s.connector);
        render();
      }
      async function signIn() {
        s.busy = 'login'; s.error = ''; render();
        try {
          if (!opencde.redirectUri()) throw new Error(t('issues.err.file'));
          await opencde.login(s.connector);
          await loadLimits();
          await loadProjects();
        } catch (err) { fail(err); }
        s.busy = ''; render();
      }
      async function loadProjects() {
        // The projects are the BCF API's. A server with the Documents API alone has none to list; its own page asks for the project
        // when a file goes up.
        if (!opencde.hasBcf(s.connector)) { s.projects = []; s.projectId = ''; render(); return; }
        s.busy = 'projects'; render();
        try {
          s.projects = await opencde.projects(s.connector);
          const d = ds();
          const home = d && d.source && d.source.cde && d.source.cde.connectorId === s.connector.id ? d.source.cde.projectId : '';
          if (!s.projectId || !s.projects.some((p) => p.project_id === s.projectId)) s.projectId = (home && s.projects.some((p) => p.project_id === home) ? home : (s.projects[0] ? s.projects[0].project_id : ''));
        } catch (err) { fail(err); }
        s.busy = ''; render();
      }
      /** The file to send: an export of a reviewed copy, or the original after the warning. */
      async function fileToSend(d) {
        if (s.what === 'bundle') {
          let picked = null;
          const res = await D.require('ui/share/bundle').shareBundle(ctx, { datasetIds: d ? [d.id] : undefined, deliver: async (blob, name) => { picked = { blob, name }; } });
          if (!res || !picked) return null;
          return new File([picked.blob], picked.name, { type: 'application/zip' });
        }
        return fileOf(ctx, d, { what: s.what, format: s.format });
      }
      /**
       * Send the chosen dataset. `asVersionOf` makes it a new version of that Documents API document.
       * @param {{asVersionOf?: string}} [options]
       */
      async function send(options = {}) {
        let d = ds();
        // Only a BCF document needs the project chosen here; the Documents API's page asks for the project itself.
        const bcfDocument = s.how === 'bcf' && !options.asVersionOf;
        if (!d || !s.connector || s.busy || (bcfDocument && !s.projectId)) return;
        // A BCF document belongs to the BCF API, BIM och GIS (platform/tier), also capped by the server's own tier.
        if (bcfDocument && !tier.shows('cde.bcf', { server: s.connector.id })) return;
        s.busy = 'send'; s.error = ''; s.done = ''; s.progress = null; s.conflict = null; s.merge = null; render();
        try {
          // A model sent as the next version of its own document is first merged here with what came on the server since it was
          // fetched (PLAN 18), when the server does not merge uploads itself: conflicts are shown and nothing goes, and a clean merge
          // becomes the model, so that the version builds on the latest.
          const own = options.asVersionOf && d.source && d.source.cde && d.source.cde.documentId === options.asVersionOf && d.source.cde.connectorId === s.connector.id ? d.source.cde : null;
          if (own && s.what !== 'bundle' && model.isModel(d) && !model.isDxf(d) && !(await opencde.mergesUploads(s.connector))) {
            s.again = () => send(options);
            const fresh = await upToDate(d, own, { base: false });
            if (!fresh) { s.busy = ''; render(); return; }
            if (fresh.cde !== own) d = Object.assign({}, d, await datasets.get(d.id));
          }
          const file = await fileToSend(d);
          if (!file) { s.busy = ''; render(); return; }
          let result;
          if (s.how === 'bcf' && !options.asVersionOf) {
            result = await opencde.uploadBcfDocument(s.connector, s.projectId, file);
            s.done = t('cde.send.done.bcf', { name: file.name, id: result.guid });
          } else {
            const redirect = redirectOverride || opencde.redirectUri();
            if (!redirect) throw new Error(t('opencde.err.file.documents'));
            // A new version of a document fetched from this server's project: the plan's own topic first (F268 a).
            const at = d.source && d.source.cde && d.source.cde.connectorId === s.connector.id && d.source.cde.documentId === options.asVersionOf ? d.source.cde.projectId : '';
            const pt = options.asVersionOf ? await planTopicFor(s.connector, at, d, file) : null;
            if (pt && pt.error) shell.log(pt.error, 'warn');
            const version = await opencde.uploadDocument(s.connector, file, { documentId: options.asVersionOf || null, baseVersionIndex: options.asVersionOf && d.source && d.source.cde && d.source.cde.documentId === options.asVersionOf && d.source.cde.versionIndex != null ? Number(d.source.cde.versionIndex) : null, message: options.asVersionOf ? s.message : '', redirectUri: redirect, popup: popup || undefined, onProgress: (p) => { s.progress = p; renderProgress(); } });
            if (!version) { s.done = t('cde.send.cancelled'); }
            else {
              result = version;
              s.done = t('cde.send.done.document', { name: version.title || file.name, version: String(version.version_number || version.version_index) });
              const same = options.asVersionOf && d.source && d.source.cde && d.source.cde.documentId === options.asVersionOf;
              if (same) s.message = '';
              // The server moved ids the file reused (Dataregium's safety net): the stored version becomes the model, so that the next
              // change builds on the ids the server keeps. Otherwise the dataset that went back now points at that version.
              let adopted = false;
              // Merged by the server's ifcmerge with what came between its base and the latest (Dataregium's phase 5.3): the stored
              // version holds both sides and the server's ids, so it becomes the model as well.
              if (same && (version.renumbered || version.merged)) {
                try {
                  await opencde.adoptStored(s.connector, d.id, version);
                  adopted = true;
                  if (version.merged) s.done += ' ' + t('cde.send.merged', { other: String(version.merged.withVersion) });
                  // Under the server's ifc3way engine: what the files were read as, and the strings written again (SA-257).
                  if (version.merged && version.reading) s.done += readingWords(version.reading, t('cde.merge.side.theirs', { latest: String(version.merged.withVersion) }));
                  if (version.renumbered) s.done += ' ' + t('cde.send.renumbered', { n: version.renumbered.count });
                  // A file written anew (new ids) aligned to its base before the merge, and the owner-history conflicts settled (SA-259, SA-265).
                  if (version.merged && version.alignment) s.done += alignmentWords(version.alignment);
                } catch (err) {
                  D.log('cde', err);
                  s.error = version.merged ? t('cde.send.merged.failed', { other: String(version.merged.withVersion), detail: String((err && err.message) || err) }) : t('cde.send.renumbered.failed', { n: version.renumbered.count, detail: String((err && err.message) || err) });
                }
              }
              // When the stored version could not be fetched, the dataset keeps pointing at the version it came from, so that the server
              // refuses the next version (version_conflict) and Sök ny version offers the stored one.
              if (same && !adopted && !version.renumbered && !version.merged) {
                const cde = Object.assign({}, d.source.cde, { versionIndex: Number(version.version_index), reference: version.links && version.links.document_version_download ? version.links.document_version_download.url : d.source.cde.reference, fetchedAt: new Date().toISOString() });
                await datasets.updateMeta(d.id, { source: Object.assign({}, d.source, { cde }) });
              }
            }
          }
          if (result) {
            shell.log(s.done, 'ok'); ui.toast.show(s.done, { kind: 'ok', timeout: 8000 });
            // Sharing is part of the dataset's history, as with bundles.
            try { await datasets.appendLog(await datasets.ensureOpen(d.id), 'shared', { name: t('cde.send.log', { host: opencde.hostOf(s.connector.baseUrl) }) }); datasets.scheduleSave(d.id); } catch (err) { D.log('cde', err); }
          }
        } catch (err) {
          if (isCancelled(err)) s.done = t('cde.send.cancelled');
          else {
            fail(err);
            if (err && err.code === 'ifc_validation_failed' && err.report) refusedReport(String(err.report)).catch((e) => D.log('cde', e));
            // The server's ifcmerge found changes on both sides of the same thing (Dataregium's phase 5.3): the panel lists them.
            // From its phase 5.5 the upload that did not merge is kept on a branch for a while (conflict_commit, conflict_expires_at).
            if (err && err.code === 'version_conflict' && Array.isArray(err.conflicts)) s.conflict = { keys: err.conflicts, details: Array.isArray(err.conflictDetails) ? err.conflictDetails : [], merge: err.merge || null, commit: err.conflictCommit || null, expiresAt: err.conflictExpiresAt || null, gone: false, documentId: options.asVersionOf || null };
          }
        }
        s.busy = ''; s.progress = null; render();
      }
      /** The report of a refused upload (Dataregium's OB-28): its counts in the message, and the dataset's card shows the server's check. */
      async function refusedReport(url) {
        const validation = D.require('data/ifc-validation');
        const report = await opencde.api(s.connector, url);
        const c = validation.counts(report);
        s.error = t('cde.send.refused.validation', { findings: i18n.formatNumber(c.findings), errors: i18n.formatNumber(c.errors) }) + ' ' + s.error;
        const d = ds();
        if (d) await validation.record(d.id, 'server', { status: report && report.status ? report.status : 'issues', findings: c.findings, errors: c.errors, refused: true });
        render();
      }
      // ---- the model's changes as a change proposal (decision F123 a) ------------------------------------------------------
      /**
       * Whether the button Föreslå ändringarna is offered: an IFC model that came from a document on this server, a server that takes
       * change proposals (`ifc_changes`) and BCF topics in the tier (platform/tier), and steps on the model since it was fetched. The
       * steps are read from the dataset's log, once per dataset and change; nothing is asked of the server or Python here.
       * @param {any} d @param {any} own the dataset's source.cde on this server, or null
       */
      function offersProposal(d, own) {
        if (!own || !s.takesChanges || !model.isModel(d) || model.isDxf(d) || !tier.shows('cde.bcf', { server: s.connector.id })) return false;
        const key = `${d.id}|${d.updatedAt || ''}|${own.versionIndex || ''}|${own.fetchedAt || ''}`;
        if (s.stepsKey !== key) checkSteps(d, key);
        return s.stepsFor === d.id && !!s.steps && s.steps.steps.length > 0;
      }
      async function checkSteps(d, key) {
        s.stepsKey = key;
        // Another dataset: what was computed or sent for the last one is not shown under this one.
        if (s.stepsFor !== d.id) { s.steps = null; s.proposal = null; s.proposalNote = ''; s.proposed = null; s.cde = null; s.merge = null; }
        let got = null;
        try { got = await ifcOps.stepsSinceFetch(d.id); } catch (err) { D.log('cde', err); }
        if (s.stepsKey !== key) return;
        s.steps = got; s.stepsFor = d.id;
        render();
      }
      /** Why a computed proposal cannot go, pointing at the new version instead; '' when it can. */
      function whyNot(p, cde) {
        const un = p.unexpressed;
        const button = t('cde.send.version', { n: String((Number(cde.versionIndex) || 0) + 1) });
        if (p.truncated) return t('cde.propose.none.truncated', { n: i18n.formatNumber(p.changes.length), button });
        if (p.changes.length) return '';
        if (!un.created && !un.deleted && !un.relations && !un.geometry) return t('cde.propose.none.same', { version: String(cde.versionIndex) });
        // New elements bring their relationships along, so only deletions and new shapes tell otherwise.
        if (un.created && !un.deleted && !un.geometry) return t('cde.propose.none.created', { n: i18n.formatNumber(un.created), button });
        return t('cde.propose.none.unexpressed', { created: i18n.formatNumber(un.created), deleted: i18n.formatNumber(un.deleted), relations: i18n.formatNumber(un.relations), geometry: i18n.formatNumber(un.geometry), button });
      }
      /** Whether the change set cannot carry what changed: new or deleted elements, relationships, shapes, or more than it holds. */
      const beyondChanges = (p) => { const un = p.unexpressed; return !!(p.truncated || un.created || un.deleted || un.relations || un.geometry); };
      /** Whether the proposal goes as the whole file (decision F124 a): the change set does not express everything and the server takes files. */
      const asFile = (p) => s.takesFiles && beyondChanges(p);
      /** What the proposal carries, and what only its description can tell. */
      function proposalLines(p) {
        const un = p.unexpressed;
        const counts = { created: i18n.formatNumber(un.created), deleted: i18n.formatNumber(un.deleted), relations: i18n.formatNumber(un.relations), geometry: i18n.formatNumber(un.geometry) };
        if (asFile(p)) return [t('cde.propose.file.lines', Object.assign({ n: i18n.formatNumber(p.changes.length) }, counts))];
        const lines = [t('ai.change.propose.summary', { n: i18n.formatNumber(p.changes.length), m: i18n.formatNumber(p.instances) })];
        if (un.created || un.deleted || un.relations || un.geometry) lines.push(t('cde.propose.unexpressed', counts));
        return lines;
      }
      /**
       * The model on the latest version before a proposal goes (PLAN 18): when the server has a newer version than the one the model
       * was fetched as, that version's file and the base's are fetched and IfcMerge merges what came between with the model's changes,
       * in a worker (data/ifc-merge, the model's maxId as the floor for new ids). A clean merge becomes the model, as an undoable step,
       * and the dataset then points at the latest version, so that the proposal is made against it; its fetch time stays, so that the
       * steps since then are still the person's own. Conflicts are shown here and nothing goes. When the latest version cannot be read
       * or the merge cannot run, the proposal goes against the base as before, and the server decides with its 412.
       * Skicka som version merges the same way before its upload (send).
       * @param {any} d @param {any} cde the dataset's source.cde @param {{base?: boolean}} [options] base false: the base's file is
       *   fetched only when there is something to merge
       * @returns {Promise<{cde: any, baseBytes: Uint8Array|null}|null>} what to propose against, or null when the merge has conflicts
       */
      async function upToDate(d, cde, options = {}) {
        let latest = null;
        try { latest = await opencde.newerVersion(s.connector, d); } catch (err) { D.log('cde', 'the latest version not read', err); }
        const from = Number(cde.versionIndex);
        const to = latest && latest.newer && latest.version ? Number(latest.version.version_index) : 0;
        // A version sent as a whole file needs the base only to merge (options.base false).
        if (!(to > from) && options.base === false) return { cde, baseBytes: null };
        const baseBytes = await opencde.baseFile(s.connector, cde);
        if (!(to > from)) return { cde, baseBytes };
        let result = null; let theirs = null;
        const encodings = s.encodings && s.encodings.datasetId === d.id ? s.encodings.map : {};
        s.merging = { to, share: 0 }; render(); renderMerging();
        try {
          theirs = await opencde.baseFile(s.connector, { documentId: cde.documentId, versionIndex: to });
          result = await ifcMerge.mergeModel(d.id, baseBytes, theirs, { encodings, onProgress: (share) => { s.merging = { to, share }; renderMerging(); } });
        } catch (err) {
          D.log('cde', 'the merge with the latest version', err);
          s.merge = { datasetId: d.id, from, to, state: 'failed', detail: String((err && err.message) || err) };
          shell.log(t('cde.merge.failed', { latest: String(to), base: String(from), detail: s.merge.detail }), 'warn');
          return { cde, baseBytes };
        } finally { s.merging = null; }
        s.merge = { datasetId: d.id, from, to, state: result.ok ? 'clean' : 'conflicts', details: ifcMerge.details(result.conflicts, { versionIndex: to }), resolved: ifcMerge.details(result.resolved, { versionIndex: to }), renumbered: result.renumbered.length, reading: ifcMerge.reading(result.stats), encodings };
        if (!result.ok) { shell.log(t('cde.merge.conflict.title', { n: result.conflicts.length, latest: String(to) }), 'warn'); return null; }
        // Bytes that would be lost: the person decides before the merge becomes the model and anything goes.
        if (s.merge.reading.lost > 0) {
          const ask = await confirmLoss(ui, s.merge, mergeWords(s.merge).theirs);
          if (ask !== true) { s.merge.state = 'held'; s.merge.open = ask === 'choose'; shell.log(t('cde.merge.held'), 'warn'); return null; }
        }
        s.encodings = null;
        await ifcMerge.adopt(d.id, result, { version: to, description: t('cde.merge.log', { latest: String(to), base: String(from) }) });
        const meta = await datasets.get(d.id);
        const next = Object.assign({}, meta.source.cde, { versionIndex: to, reference: opencde.versionReference(s.connector, latest.version) });
        await datasets.updateMeta(d.id, { source: Object.assign({}, meta.source, { cde: next }) });
        await opencde.seedStepIds(s.connector, d.id, String(cde.documentId), to);
        shell.log(t('cde.merge.log', { latest: String(to), base: String(from) }), 'ok');
        return { cde: next, baseBytes: theirs };
      }
      /**
       * The model's changes since it was fetched as a change proposal on its server: the base version's file is fetched from the
       * server, Python computes the changes from it to the model's file (data/ifc-ops proposalBetween), the person gives the topic's
       * words, the review takes out values with personal data when the person wants, and the proposal goes with the base version, the
       * signed-in user and the steps that made it as its provenance. The model is not published. When the server has a newer version,
       * the model is first merged with it (upToDate), and a conflict stops the proposal before anything goes.
       * @param {{title?: string, description?: string}} [given] the words, when the dialog is not to ask
       */
      async function propose(given) {
        const d = ds();
        const start = d && d.source && d.source.cde;
        if (!d || !start || !start.documentId || !s.connector || start.connectorId !== s.connector.id || s.busy || !s.steps || s.stepsFor !== d.id) return;
        s.busy = 'propose'; s.error = ''; s.done = ''; s.proposalNote = ''; s.conflict = null; s.merge = null; s.words = given; render();
        try {
          // Dataregium's floor for proposing is the role editor (its F35 a).
          if (!(await opencde.canPropose(s.connector, start.projectId).catch(() => true))) throw new Error(t('ai.change.propose.role.none'));
          s.again = () => propose(s.words);
          const fresh = await upToDate(d, start);
          if (!fresh) return;
          const cde = fresh.cde;
          const proposal = await ifcOps.proposalBetween(d.id, fresh.baseBytes);
          s.proposal = proposal;
          const whole = asFile(proposal);
          s.proposalNote = whole ? '' : whyNot(proposal, cde);
          if (s.proposalNote) return;
          const project = cde.projectName || cde.projectId;
          const lines = proposalLines(proposal);
          const defaults = { title: t('cde.propose.default.title', { name: d.name }).slice(0, 120), description: s.steps.descriptions.slice(0, 20).concat([''], lines).join('\n').trim() };
          const how = s.steps.steps.map((op) => t('op.' + op)).join(', ');
          const values = given || await D.require('ui/share/change-proposal').askWords(Object.assign({ hint: t(whole ? 'cde.propose.file.dialog.hint' : 'cde.propose.dialog.hint', { project, version: String(cde.versionIndex), how }), lines, help: 'dela#till-cde' }, defaults));
          if (!values) return;
          if (whole) {
            // The whole file goes through the review as an upload's does, and only the reviewed copy leaves.
            const file = await fileOf(ctx, d, { what: 'original', format: '' });
            if (!file) return;
            s.cde = cde; s.proposed = null;
            await flow.sendFile(s.connector, { title: values.title || defaults.title, description: values.description || defaults.description, bytes: new Uint8Array(await file.arrayBuffer()), fileName: file.name, aiModel: s.steps.aiModel, toolCall: s.steps.steps.join(',') });
            try { await datasets.appendLog(await datasets.ensureOpen(d.id), 'shared', { name: t('cde.propose.file.log', { host: opencde.hostOf(s.connector.baseUrl) }) }); datasets.scheduleSave(d.id); } catch (err) { D.log('cde', err); }
            return;
          }
          const reviewed = await review.changeSet(ctx, { changes: proposal.changes, server: s.connector.name, project });
          if (!reviewed) return;
          if (!reviewed.changes.length) throw new Error(t('cde.propose.none.left'));
          if (reviewed.dropped) shell.log(t('cde.propose.dropped', { n: i18n.formatNumber(reviewed.dropped) }), 'info');
          s.cde = cde; s.proposed = null;
          await flow.send(s.connector, { title: values.title || defaults.title, description: values.description || defaults.description, changes: reviewed.changes, aiModel: s.steps.aiModel, toolCall: s.steps.steps.join(',') });
          try { await datasets.appendLog(await datasets.ensureOpen(d.id), 'shared', { name: t('cde.propose.log', { host: opencde.hostOf(s.connector.baseUrl) }) }); datasets.scheduleSave(d.id); } catch (err) { D.log('cde', err); }
        } catch (err) { fail(err); if (err && err.status === 403) s.error = t('ai.change.propose.role'); }
        finally { s.busy = ''; render(); }
      }
      /** The proposal under the buttons: why it cannot go, what the last one computed carries, and the one sent with its trial. */
      function proposalView() {
        const d = ds();
        return h('div', { class: 'dm-stack-sm', 'data-cde-proposal-box': '' },
          ...mergeBox(d),
          s.proposalNote ? h('p', { class: 'dm-help dm-small', 'data-cde-propose-note': '', text: s.proposalNote }) : null,
          s.proposal && !s.proposalNote ? h('p', { class: 'dm-help dm-xs', 'data-cde-proposal': String(s.proposal.changes.length), text: proposalLines(s.proposal).join(' ') }) : null,
          ...flow.view());
      }
      /** The merge with the latest version, running or done, for a proposal or a version (`s.again` sends it again). @param {any} d */
      function mergeBox(d) {
        mergingEl = s.merging !== null ? h('div', { 'data-cde-merging': '' }) : null;
        return [mergingEl, s.merge && d && s.merge.datasetId === d.id ? mergeView(s.merge, mergeWords(s.merge), { again: (map) => { s.encodings = { datasetId: d.id, map }; if (s.again) s.again(); } }) : null];
      }
      let mergingEl = null;
      /** How far the merge with the latest version has come, while it runs in its worker. */
      function renderMerging() {
        if (!mergingEl || s.merging === null) return;
        replace(mergingEl, h('dm-progress', { value: String(Math.round(s.merging.share * 100)), label: t('cde.merge.running', { latest: String(s.merging.to) }) }));
      }
      /** The sentences of the merge with the latest version on the server (mergeView), from the version it was fetched as. @param {any} m s.merge */
      function mergeWords(m) {
        const latest = String(m.to); const from = String(m.from);
        return { theirs: t('cde.merge.side.theirs', { latest }), done: t('cde.merge.done', { latest, base: from }), failed: t('cde.merge.failed', { latest, base: from, detail: m.detail || '' }),
          title: t('cde.merge.conflict.title', { n: i18n.formatNumber((m.details || []).length), latest }), hint: t('cde.merge.conflict.hint', { latest, base: from }), fileHint: t('cde.merge.file.hint', { latest, base: from }) };
      }
      const isCancelled = (err) => String((err && err.message) || '') === t('opencde.err.cancelled');
      /** While the server's page is open in a popup (sign-in, upload): stop waiting instead of sitting out the five minutes. */
      const cancelButton = () => ui.button({ label: t('common.cancel'), size: 'sm', title: t('opencde.cancel.hint'), 'data-cde-cancel': '', onClick: () => opencde.cancelPopup() });
      let progressEl = null;
      function renderProgress() {
        if (!progressEl || !s.progress) return;
        const p = s.progress;
        replace(progressEl, h('dm-progress', { value: String(p.total ? Math.round((p.done / p.total) * 100) : 0), label: t('cde.send.uploading') }), h('p', { class: 'dm-help dm-small', text: t('cde.send.progress', { done: i18n.formatBytes(p.done), total: i18n.formatBytes(p.total) }) }));
      }
      function render() {
        const d = ds();
        const nodes = [h('h3', { text: t('cde.send.title') }), h('p', { class: 'dm-help', text: t('cde.send.hint') })];
        if (!s.connectors.length) { nodes.push(h('p', { class: 'dm-help', text: t('issues.none.source') })); replace(el, h('div', { class: 'dm-card dm-stack' }, nodes)); return; }
        if (s.connectors.length > 1) {
          const sel = /** @type {any} */ (h('dm-select', { label: t('issues.source') }));
          sel.options = s.connectors.map((c) => ({ value: c.id, label: c.name }));
          sel.value = s.connector ? s.connector.id : '';
          sel.addEventListener('change', () => { s.connector = s.connectors.find((c) => c.id === sel.value) || null; s.projects = null; s.projectId = ''; s.messageMax = opencde.MESSAGE_MAX; s.takesChanges = false; s.takesFiles = false; render(); if (s.connector && opencde.signedIn(s.connector)) loadLimits().then(loadProjects); });
          nodes.push(sel);
        }
        const signed = s.connector && opencde.signedIn(s.connector);
        if (!signed) {
          nodes.push(h('p', { class: 'dm-help dm-small', text: t('issues.signin.hint', { name: s.connector ? s.connector.name : '' }) }), h('div', { class: 'dm-row' },
            ui.button({ label: t('opencde.signin'), icon: 'chevron-right', variant: 'primary', loading: s.busy === 'login', onClick: signIn }),
            s.busy === 'login' ? cancelButton() : null));
        } else {
          if (s.projects && opencde.hasBcf(s.connector)) {
            const sel = /** @type {any} */ (h('dm-select', { label: t('opencde.project') }));
            sel.options = s.projects.map((p) => ({ value: p.project_id, label: p.name }));
            sel.value = s.projectId;
            sel.addEventListener('change', () => { s.projectId = sel.value; });
            nodes.push(s.projects.length ? sel : h('p', { class: 'dm-help', text: t('opencde.projects.none') }));
          }
          if (!d) nodes.push(h('p', { class: 'dm-help', text: t('dela.inspector.hint') }));
          else {
            // The original file only where the export that carries it can work: a raster that kept none (a saved orthophoto, a file
            // over the limits, a copy shared without them) has nothing to send. Each dataset starts in its own format (io/export
            // ownChoice): its own file, or an export in the format it was read from; the formats for places once it has geometry.
            if (s.factsFor !== d.id) {
              s.factsFor = d.id; s.facts = {}; s.what = ''; s.format = '';
              services.exporter.geometrySource(d.id).then((x) => { if (s.factsFor === d.id) { s.facts = { geometry: !!x }; render(); } }, () => {});
            }
            const original = services.exporter.originalFormat(d, s.facts);
            const ownFormat = services.exporter.ownChoice(d, s.facts);
            if (!s.what) s.what = ownFormat.what;
            const what = /** @type {any} */ (h('dm-select', { label: t('dela.share.what') }));
            what.options = [{ value: 'dataset', label: t('cde.send.what.export', { name: d.name }) }].concat(original ? [{ value: 'original', label: t('cde.send.what.original') }] : []).concat([{ value: 'bundle', label: t('cde.send.what.bundle') }]);
            if (s.what === 'original' && !original) s.what = 'dataset';
            what.value = s.what;
            what.addEventListener('change', () => { s.what = what.value; render(); });
            const formats = services.exporter.sendFormats(d, s.facts);
            const format = /** @type {any} */ (h('dm-select', { label: t('dela.share.format') }));
            format.options = formats.map((f) => ({ value: f.id, label: t(f.key) }));
            if (!formats.some((f) => f.id === s.format)) s.format = formats.some((f) => f.id === ownFormat.format) ? ownFormat.format : (formats.find((f) => f.id === 'csv') || formats[0] || { id: '' }).id;
            format.value = s.format;
            format.addEventListener('change', () => { s.format = format.value; });
            // A server of BCF API 2.1 alone has no Documents API, so a file goes as a BCF document or not at all, and one with the
            // Documents API alone takes no BCF document; a BCF document needs the tier BIM och GIS, of the app and of the server
            // (platform/tier), and without either way the panel says why.
            const documents = opencde.hasDocuments(s.connector);
            const bcfOk = opencde.hasBcf(s.connector) && tier.shows('cde.bcf', { server: s.connector.id });
            if (!documents) s.how = 'bcf';
            else if (s.how === 'bcf' && !bcfOk) s.how = 'documents';
            if (!documents && !bcfOk) { nodes.push(tierUi.notice(ctx, 'cde.bcf', { server: s.connector.id })); replace(el, h('div', { class: 'dm-card dm-stack' }, nodes)); return; }
            const how = /** @type {any} */ (h('dm-select', { label: t('cde.send.how') }));
            how.options = (documents ? [{ value: 'documents', label: t('cde.send.how.documents') }] : []).concat(bcfOk ? [{ value: 'bcf', label: t('cde.send.how.bcf') }] : []);
            how.value = s.how;
            how.addEventListener('change', () => { s.how = how.value; render(); });
            const own = documents && d.source && d.source.cde && d.source.cde.documentId && d.source.cde.connectorId === s.connector.id ? d.source.cde : null;
            const offer = offersProposal(d, own);
            progressEl = h('div', { 'data-cde-progress': '' });
            // What the new version changes, for its message on the server (at most what the server's capability git says).
            let message = null;
            if (own) {
              message = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '2', label: t('cde.send.message'), help: t('cde.send.message.help', { n: i18n.formatNumber(s.messageMax) }), 'data-cde-message': '' }));
              message.value = s.message;
              message.addEventListener('input', () => { s.message = String(message.value || '').slice(0, s.messageMax); });
            }
            nodes.push(what, s.what === 'dataset' ? format : null, s.what === 'bundle' ? h('p', { class: 'dm-help dm-small', text: t('cde.send.what.bundle.hint') }) : null, how,
              h('p', { class: 'dm-help dm-small', text: t(s.how === 'bcf' ? 'cde.send.how.bcf.hint' : 'cde.send.how.documents.hint') }),
              checkLine(d),
              message,
              h('div', { class: 'dm-row-wrap' },
                ui.button({ label: t('cde.send.button'), icon: 'upload', variant: 'primary', loading: s.busy === 'send', title: t('cde.send.button.hint'), 'data-cde-send': '', onClick: () => send() }),
                own ? ui.button({ label: t('cde.send.version', { n: String((Number(own.versionIndex) || 0) + 1) }), icon: 'upload', loading: s.busy === 'send', title: t('cde.send.version.hint'), 'data-cde-send-version': '', onClick: () => send({ asVersionOf: own.documentId }) }) : null,
                offer ? ui.button({ label: t('cde.propose'), icon: 'share-2', loading: s.busy === 'propose', title: s.proposalNote || t('cde.propose.hint'), 'data-cde-propose': '', onClick: () => propose() }) : null,
                s.busy === 'send' ? cancelButton() : null),
              progressEl,
              offer ? proposalView() : own ? h('div', { class: 'dm-stack-sm' }, ...mergeBox(d)) : null);
          }
        }
        if (s.error) nodes.push(h('p', { class: 'dm-error', text: s.error }));
        if (s.conflict) nodes.push(conflictReport(s.conflict));
        if (s.done) nodes.push(h('p', { class: 'dm-success', 'data-cde-done': '', text: s.done }));
        replace(el, h('div', { class: 'dm-card dm-stack' }, nodes));
        renderProgress(); renderMerging();
      }
      /**
       * The check before sharing (ISO 19650-2; PLAN 28 step 4, phase 5 of modelling): for an IFC model, the latest check against the
       * project's IDS that Validera modellen in Hantera keeps (data/ifc-validation), its verdict and date, and whether the model has
       * changed since; without one, a word that the model has not been checked. It tells, and never stops the sending: the person
       * decides.
       */
      function checkLine(d) {
        if (!d || !model.isModel(d) || model.isDxf(d)) return null;
        if (s.checksFor !== d.id) {
          s.checksFor = d.id; s.checks = null;
          validation.results(d.id).then((r) => { if (s.checksFor === d.id) { s.checks = r || {}; render(); } }, () => {});
          return null;
        }
        if (!s.checks) return null;
        const ids = s.checks.ids;
        if (!ids || !ids.at) return h('p', { class: 'dm-help dm-small', 'data-cde-check': 'none', text: t('cde.send.check.none') });
        const date = i18n.formatDateTime(ids.at);
        const fail = Number(ids.fail) || 0;
        const stale = d.updatedAt && String(d.updatedAt) > String(ids.at);
        return h('p', { class: fail ? 'dm-small dm-warn' : 'dm-help dm-small', 'data-cde-check': fail ? 'fail' : 'pass', 'data-cde-check-stale': stale ? '1' : '0',
          text: t(fail ? 'cde.send.check.fail' : 'cde.send.check.pass', { file: String(ids.file || 'IDS'), date, fail: i18n.formatNumber(fail), checks: i18n.formatNumber(Number(ids.checks) || 0) }) + (stale ? ' ' + t('cde.send.check.stale') : '') });
      }
      /** The conflicts ifcmerge found against the latest version, with what to do. */
      function conflictReport(c) {
        const latest = c.merge && c.merge.latestVersionIndex ? String(c.merge.latestVersionIndex) : '?';
        const whole = c.keys.length === 1 && c.keys[0] === '*';
        const shown = c.details.slice(0, 20);
        return h('div', { class: 'dm-card dm-stack-sm', 'data-cde-conflicts': String(whole ? 0 : c.keys.length) },
          h('h4', { text: whole ? t('cde.send.conflict.whole', { latest }) : t('cde.send.conflict.title', { n: c.keys.length, latest }) }),
          whole ? null : h('ul', { class: 'dm-list dm-xs' }, shown.map((x) => h('li', { class: 'dm-small', text: t('cde.send.conflict.row', { key: String(x.key || ''), op: String(x.op || 'set'), base: brief(x.base), ours: brief(x.ours), theirs: brief(x.theirs) }) }))),
          !whole && c.keys.length > shown.length ? h('p', { class: 'dm-help dm-xs', text: t('compare.more', { n: i18n.formatNumber(c.keys.length - shown.length) }) }) : null,
          h('p', { class: 'dm-help dm-small', text: t('cde.send.conflict.hint', { latest }) }),
          branchPart(c));
      }
      /** The branch the server keeps the upload on (Dataregium's phase 5.5): compared with the latest version in 3D until it is gone. */
      function branchPart(c) {
        if (!c.commit) return null;
        const date = c.expiresAt ? i18n.formatDateTime(c.expiresAt) : '';
        if (c.gone || opencde.expired(c.expiresAt)) return h('p', { class: 'dm-warn dm-small', 'data-cde-conflict-gone': '', text: date ? t('cde.send.conflict.gone', { date }) : t('cde.send.conflict.gone.now') });
        const d = ds();
        // Only an IFC model is drawn in 3D, which is all ifcmerge merges anyway.
        const drawn = !!d && model.isModel(d) && !model.isDxf(d);
        return h('div', { class: 'dm-row-wrap', 'data-cde-conflict-branch': c.commit },
          h('span', { class: 'dm-help dm-small dm-grow', text: date ? t('cde.send.conflict.kept', { date, commit: c.commit.slice(0, 12) }) : t('cde.send.conflict.kept.open', { commit: c.commit.slice(0, 12) }) }),
          drawn ? ui.button({ label: t('cde.send.conflict.compare'), icon: 'layers', size: 'sm', loading: s.busy === 'branch', title: t('cde.send.conflict.compare.hint'), 'data-cde-conflict-compare': '', onClick: () => compareBranch() }) : null);
      }
      /**
       * The upload that did not merge compared with the latest version: the server's diff of the two sides (the branch's commit and the
       * latest version's index), then Jämför versioner in Bearbeta on it, where the model is coloured in 3D. A branch the server has
       * taken away (404 after its time) says so here.
       */
      async function compareBranch() {
        const c = s.conflict;
        const d = ds();
        const documentId = (c && c.documentId) || (d && d.source && d.source.cde && d.source.cde.documentId);
        if (!c || !c.commit || !d || !documentId || s.busy || !model.isModel(d)) return;
        if (opencde.expired(c.expiresAt)) { c.gone = true; render(); return; }
        s.busy = 'branch'; s.error = ''; render();
        try {
          let latest = c.merge && c.merge.latestVersionIndex ? Number(c.merge.latestVersionIndex) : 0;
          if (!latest) latest = (await opencde.documentVersions(s.connector, [documentId])).reduce((n, v) => Math.max(n, Number(v.version_index) || 0), 0);
          const diff = await opencde.sidesDiff(s.connector, documentId, c.commit, latest);
          if (!diff) throw new Error(t('compare.server.nodiff'));
          shell.log(t('cde.send.conflict.compared', { latest: String(latest) }), 'info');
          if (ctx.store && ctx.store.set) ctx.store.set({ selectedId: d.id, openModelCompare: { datasetId: d.id, conflict: { commit: c.commit, latest, expiresAt: c.expiresAt, diff } } });
          if (shell.activate) shell.activate('bearbeta');
        } catch (err) {
          if (err && err.status === 404) c.gone = true; else fail(err);
        }
        s.busy = ''; render();
      }
      function destroy() { progressEl = null; mergingEl = null; }

      return { el, start, send, propose, compareBranch, approveOnServer: flow.approve, resolveConflicts: flow.resolve, render, destroy, state: s };
    }

    /** Loads what the panel needs and the start does without: the group 'families' with the OpenCDE family. Call it before create. */
    const load = () => D.ensure(['families']);

    return { create, fileOf, planTopicFor, load, mergeView, confirmLoss, setPopup: (fn, redirect) => { popup = fn; redirectOverride = redirect || null; } };
  });
})();
