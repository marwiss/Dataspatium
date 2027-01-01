// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dela's GitHub card: an IFC model proposed as a pull request (PLAN 0 e). The person gives the pull request's title and description
 * and the commit's message, the review before sharing decides what the copy keeps (ui/share/review), and the reviewed copy of the
 * model's file goes as one commit on a new branch `dataspatium/<model>-<date-time>` made from the head of the card's branch (the
 * base branch), with a pull request from it to the base branch. The file's place is where the model was proposed or pulled from
 * before (`source.github`), else `datasets/<id>.ifc` under the card's folder, as the workspace names the dataset.
 *
 * When the file on the base branch has changed since the model's base (the blob it came from, the base branch's file when it was
 * first proposed, or what it was last merged with), the model is first merged with it in the browser (data/ifc-merge): base the
 * base blob, ours the model, theirs the base branch's file. A clean merge becomes the model, as an undoable step, and is what goes;
 * conflicts are listed as in Till CDE (ui/share/cde-send `mergeView`) and nothing goes; bytes that would be lost are asked about
 * first, and a file's encoding can be named for the merge (`encodings`), as there. Without a known base the merge is skipped
 * and the card says so. A base branch that moves while the commit is made is tried once more on its new head. Every request goes
 * through platform/storage/github-store: consent for the purpose github, api.github.com alone, the token from api/secrets.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/github-propose', ['ui/base', 'data/datasets', 'data/kinds', 'data/model', 'data/ifc-merge', 'data/share-scan', 'ui/share/review', 'ui/share/cde-send', 'platform/storage/github', 'api/secrets'], (base, datasets, kinds, model, ifcMerge, shareScan, review, cdeSend, github, secrets) => {
    const { h, t, i18n, replace } = base;
    /** Key-store id of the GitHub token (api/secrets; encrypted when saved), the card's. */
    const GITHUB_KEY = 'workspace.github';
    /** What each model's last proposal gave (datasetId -> state), so that it stays while Dela draws the card anew. */
    const states = new Map();
    /** The panels on the screen, drawn again when a state changes. */
    const live = new Set();
    const refresh = () => { for (const fn of live) { try { fn(); } catch (err) { D.log('github', err); } } };
    const stateOf = (id) => {
      if (!states.has(id)) states.set(id, { busy: false, error: '', notes: [], done: null, merge: null, merging: null, encodings: null, words: null });
      return states.get(id);
    };

    /** Whether a dataset can be proposed: an IFC model with its file. @param {any} d */
    const offers = (d) => !!d && model.isModel(d) && !model.isDxf(d);
    const repoName = (repo) => `${repo.owner}/${repo.repo}`;
    const sameRepo = (a, repo) => String(a || '').toLowerCase() === repoName(repo).toLowerCase();
    /** The model's record of GitHub (source.github) for this repository, or null. @param {any} meta @param {any} repo */
    const ownOf = (meta, repo) => { const g = meta && meta.source && meta.source.github; return g && sameRepo(g.repo, repo) && g.path ? g : null; };
    /** The file's path in the repository: where it was before, else datasets/<id>.ifc under the card's folder. */
    function pathOf(meta, cfg, repo) {
      const own = ownOf(meta, repo);
      if (own) return String(own.path);
      const folder = String(cfg.path || '').split(/[\\/]+/).filter(Boolean).join('/');
      return `${folder ? folder + '/' : ''}datasets/${meta.id}.ifc`;
    }
    /** A part of a branch name from the model's name: letters a–z, digits and hyphens. @param {string} name */
    function slug(name) {
      const s = String(name || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 40).replace(/-+$/, '');
      return s || 'model';
    }
    /** The new branch: dataspatium/<model>-<yyyymmdd-hhmmss> (UTC). @param {string} name @param {Date} date */
    const branchName = (name, date) => `dataspatium/${slug(name)}-${date.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)}`;
    const message = (err) => String((err && err.message) || err);

    /** The pull request's title and description and the commit's message, with short defaults; null when cancelled. */
    async function askWords(ctx, meta, info, was) {
      const defaults = was || { title: t('github.propose.default.title', { name: meta.name }).slice(0, 200), description: [t('github.propose.default.description', { name: meta.name }), info.said].filter(Boolean).join('\n\n'), message: t('github.propose.default.message', { name: meta.name }).slice(0, 200) };
      const input = (attrs, value) => { const el = /** @type {any} */ (h('dm-input', attrs)); el.value = value; return el; };
      const title = input({ label: t('github.propose.pr.title'), 'data-github-propose-title': '' }, defaults.title);
      const description = input({ type: 'textarea', rows: '4', label: t('github.propose.pr.description'), 'data-github-propose-description': '' }, defaults.description);
      const commitMessage = input({ label: t('github.commit.message'), help: t('github.commit.help'), 'data-github-propose-message': '' }, defaults.message);
      const ok = await ctx.ui.dialog.open({ title: t('github.propose.dialog.title'), help: 'dela#github',
        body: h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help', text: t('github.propose.dialog.hint', info) }), title, description, commitMessage),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('github.propose.send'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      return { title: String(title.value || '').trim() || defaults.title, description: String(description.value || ''), message: String(commitMessage.value || '').trim() || defaults.message };
    }

    /** The reviewed copy of the model's file, as it leaves: the review's choices applied in a copy, or the file as it is. */
    async function reviewedBytes(ctx, meta, tr) {
      const format = kinds.of(meta).wholeFormat;
      const out = shareScan.changes(tr) ? await shareScan.exportCopy(meta, format, tr, { filename: null }) : await ctx.services.exporter.exportDataset(meta.id, format);
      return new Uint8Array(await out.blob.arrayBuffer());
    }

    /**
     * The model on the base branch's file before it goes: nothing to do when the branch has no file there, or its file is the
     * model's base or what was last proposed; without a known base the merge is skipped and said; otherwise IfcMerge merges the base
     * blob, the model and the branch's file in a worker, a clean merge becomes the model (and its base the branch's file), and
     * conflicts or a merge that cannot run stop the proposal.
     * @returns {Promise<boolean>} whether the proposal may go on
     */
    async function upToDate(ctx, s, id, target, where, theirs) {
      const meta = await datasets.get(id);
      const own = ownOf(meta, where.repo);
      if (!theirs.sha || (own && (theirs.sha === own.blob || theirs.sha === own.pushed))) return true;
      const baseBytes = own && own.blob ? await github.readBlob(target, own.blob).catch((err) => { if (err && err.status === 404) return null; throw err; }) : null;
      if (!baseBytes) {
        const text = t('github.merge.unknown', { branch: where.base, path: where.path });
        if (!s.notes.includes(text)) s.notes.push(text);
        return true;
      }
      const theirsBytes = await github.readBlob(target, theirs.sha);
      let result = null; let mark = null;
      s.merging = 0; refresh();
      try {
        // The choices were made for the branch's file as it was then; another file shows its conflicts anew.
        if (s.choices && s.choices.sha !== theirs.sha) s.choices = null;
        await datasets.ensureOpen(id); mark = datasets.contentMarker(id);
        result = await ifcMerge.mergeModel(id, baseBytes, theirsBytes, { transfer: true, encodings: s.encodings || {}, ...(s.choices ? { choices: s.choices.map } : {}), onProgress: (share) => { s.merging = share; refresh(); } });
      } catch (err) {
        D.log('github', 'the merge with the base branch', err);
        s.merge = { state: 'failed', branch: where.base, detail: message(err) };
        return false;
      } finally { s.merging = null; }
      s.merge = { state: result.ok ? 'clean' : 'conflicts', branch: where.base, details: ifcMerge.details(result.conflicts), resolved: ifcMerge.details(result.resolved), renumbered: result.renumbered.length, reading: ifcMerge.reading(result.stats), encodings: s.encodings || {}, chosen: result.chosen || [], tells: ifcMerge.tells(result, false), fits: D.require('ui/bearbeta/room-fit').rowsOf(result), picks: s.choices ? Object.assign({}, s.choices.map) : {}, sha: theirs.sha };
      if (!result.ok) { ctx.shell.log(t('github.merge.conflict.title', { n: i18n.formatNumber(result.conflicts.length), branch: where.base }), 'warn'); return false; }
      if (s.merge.reading.lost > 0) {
        const ask = await cdeSend.confirmLoss(ctx.ui, s.merge, mergeWords(s.merge).theirs);
        if (ask !== true) { s.merge.state = 'held'; s.merge.open = ask === 'choose'; ctx.shell.log(t('cde.merge.held'), 'warn'); return false; }
      }
      s.encodings = null;
      const kept = await ifcMerge.saveFirst(id, result, { version: where.base, mark }); s.merge.saved = kept.saved;
      const what = t('github.merge.log', { branch: where.base, commit: theirs.commit.slice(0, 7) }) + kept.text;
      // What was chosen goes with the proposal, also when it is sent later (P-3083).
      const chose = s.choices ? D.require('ui/share/conflict-groups').noteOf(s.choices.list, s.choices.map, mergeWords(s.merge).theirs) : ''; s.choices = null;
      await ifcMerge.adopt(id, result, { description: what });
      s.merge.mark = D.require('data/recipes').undoMark(id);
      await cdeSend.settleRooms(id, result, s.merge, false);
      const after = await datasets.get(id);
      await datasets.updateMeta(id, { source: Object.assign({}, after.source || {}, { github: Object.assign({}, own, { blob: theirs.sha }, chose ? { chose: [own && own.chose, chose].filter(Boolean).join('\n') } : {}) }) });
      ctx.shell.log(what, 'ok');
      return true;
    }

    /**
     * Propose the model: the words, the review, then for at most two heads of the base branch its file, the merge when needed, the
     * reviewed copy, one commit on the head, and, when the branch has not moved meanwhile, the new branch and the pull request. The
     * dataset then remembers the repository, the path, its base and the proposal (`source.github`), and its history has the share.
     * @param {any} ctx @param {any} d the model's meta
     * @param {{words?: {title: string, description: string, message: string}, fetch?: Function, now?: () => Date}} [options] words
     *   given skip the dialog; fetch and now are for tests
     */
    const propose = (/** @type {any} */ ctx, /** @type {any} */ d, /** @type {any} */ options) => D.require('platform/consent').during(() => proposeNow(ctx, d, options));
    async function proposeNow(ctx, d, options = {}) {
      const s = stateOf(d.id); let tell = '';
      if (s.busy) return;
      Object.assign(s, { busy: true, error: '', notes: [], done: null, merge: null, merging: null });
      refresh();
      try {
        const cfg = await ctx.services.workspace.githubConfig();
        const repo = github.parseRepo(cfg.repo);
        if (!repo) throw new Error(t('github.err.repo'));
        const values = secrets.get(GITHUB_KEY);
        const token = values && values.token ? String(values.token) : '';
        if (!token) throw new Error(t('github.err.notoken'));
        const base = cfg.branch || 'main';
        const target = Object.assign({}, repo, { token, fetch: options.fetch });
        const path = pathOf(await datasets.get(d.id), cfg, repo);
        let branch = branchName(d.name, options.now ? options.now() : new Date());
        const who = await D.require('data/version-words').line(d, (ownOf(await datasets.get(d.id), repo) || {}).at);
        // Nothing leaves before the review: the copy it decides on is what goes. Words given have no dialog to go back to.
        let written = /** @type {any} */ (null); const look = (/** @type {any} */ back) => review.review(ctx, [d.id], { to: { kind: `github:${repoName(repo)}` }, back });
        const went = await review.after(async () => (options.words ? Object.assign({}, options.words) : (written = await askWords(ctx, d, { repo: repoName(repo), base, branch, path, said: who }, written))), (_words, back) => look(options.words ? undefined : back));
        if (!went) return; const { answer: words, reviewed } = went;
        const tr = reviewed.transform[d.id] || {};
        // The words were written before the review: the model's name in them, and in the branch, goes as the review lets it.
        for (const k of ['title', 'description', 'message']) words[k] = await shareScan.inWords(d, tr, words[k]);
        branch = branchName(await shareScan.nameOf(d, tr), options.now ? options.now() : new Date());
        s.words = words;
        const note = review.summary(reviewed.transform);
        if (note) ctx.shell.log(note, 'info');
        let sent = null;
        for (let attempt = 0; attempt < 2 && !sent; attempt++) {
          const theirs = await github.fileAt(target, base, path);
          if (!(await upToDate(ctx, s, d.id, target, { repo, base, path }, theirs))) return;
          if (!(await cdeSend.roomsFirst(ctx.ui, d.id, s.merge)).go) { s.notes.push(t('mergerooms.ask.stopped')); return; }
          const bytes = await reviewedBytes(ctx, await datasets.get(d.id), tr);
          if (bytes.byteLength > github.MAX_FILE) throw new Error(t('github.propose.err.toolarge', { size: i18n.formatBytes(bytes.byteLength) }));
          const sha = await github.blobSha(bytes);
          if (theirs.sha === sha) { s.notes = [t('github.propose.same', { base })]; return; }
          const chose = await shareScan.inWords(d, tr, String((ownOf(await datasets.get(d.id), repo) || {}).chose || ''));
          const said = (/** @type {string} */ text) => (chose && !text.includes(chose) ? [text, chose].filter(Boolean).join('\n\n') : text);
          const commit = await github.commit(target, theirs.commit, { [path]: bytes }, said(words.message + (who && words.description.includes(who) ? '\n\n' + who : '')), { tree: theirs.tree });
          // The base branch moved while the commit was made: once more on its new head, so that the pull request is against it.
          if ((await github.head(target, base)) !== theirs.commit) {
            if (attempt > 0) throw new Error(t('github.propose.err.moved', { base }));
            ctx.shell.log(t('github.propose.retry', { base }), 'info');
            continue;
          }
          await github.createBranch(target, branch, commit);
          const pr = await github.pullRequest(target, { head: branch, base, title: words.title, body: said(words.description) });
          sent = { pr, commit, sha, theirs };
        }
        if (!sent) return;
        const meta = await datasets.get(d.id);
        const own = ownOf(meta, repo) || {};
        const record = { repo: repoName(repo), branch: base, path, blob: sent.theirs.sha || own.blob || null, pushed: sent.sha, proposal: { number: sent.pr.number, url: sent.pr.url, branch, commit: sent.commit }, at: new Date().toISOString() };
        await datasets.updateMeta(d.id, { source: Object.assign({}, meta.source || {}, { github: record }) });
        try { await datasets.appendLog(await datasets.ensureOpen(d.id), 'shared', { name: t('github.propose.log', { number: String(sent.pr.number), repo: repoName(repo) }) }); datasets.scheduleSave(d.id); } catch (err) { D.log('github', err); }
        s.done = { number: sent.pr.number, url: sent.pr.url, branch, base };
        const done = t('github.propose.done', { number: String(sent.pr.number), base, branch });
        ctx.shell.log(done, 'ok');
        tell = done;
      } catch (err) {
        s.error = message(err);
        ctx.shell.log(s.error, 'error');
      } finally { s.busy = false; refresh(); }
      if (tell && ctx.ui.toast) ctx.ui.toast.show(tell, { kind: 'ok', timeout: 8000, seenIn: document.querySelector('[data-github-propose-done]') });
    }

    /** The sentences of the merge with the base branch, for the list Till CDE shows too. @param {any} m */
    const mergeWords = (m) => ({ theirs: t('github.merge.side.theirs', { branch: m.branch }), done: t('github.merge.done', { branch: m.branch }), failed: t('github.merge.failed', { branch: m.branch, detail: m.detail || '' }),
      title: t('github.merge.conflict.title', { n: D.require('ui/share/conflict-groups').groupsOf(m.details || []).length, branch: m.branch }), hint: t('github.merge.conflict.hint', { branch: m.branch }), fileHint: t('github.merge.file.hint', { branch: m.branch }) });

    /**
     * The panel under the GitHub card for the chosen model: what goes where, the button, and what the last proposal gave (the merge,
     * a note, an error or the pull request's link).
     * @param {any} ctx @param {{dataset: () => any, config: () => any, before?: () => Promise<any>, fetch?: Function, now?: () => Date}} hooks
     *   config: the card's repository, branch and folder; before: run before a proposal (the card saves its fields)
     */
    function create(ctx, hooks) {
      const el = h('div', { class: 'dm-card dm-stack', 'data-github-propose-card': '' });
      function render() {
        const d = hooks.dataset();
        if (!offers(d)) { replace(el); return; }
        const s = stateOf(d.id);
        const cfg = hooks.config() || {};
        const repo = github.parseRepo(cfg.repo);
        const values = secrets.get(GITHUB_KEY);
        const base = cfg.branch || 'main';
        const where = repo ? t('github.propose.hint', { name: d.name, repo: repoName(repo), base, path: pathOf(d, cfg, repo) }) : t('github.propose.needs.repo');
        replace(el,
          h('h3', null, ctx.ui.icon ? ctx.ui.icon('share-2', 18) : null, ' ', t('github.propose.title')),
          h('p', { class: 'dm-help', text: where }),
          repo && !(values && values.token) ? h('p', { class: 'dm-help dm-small', 'data-github-propose-token': '', text: t('github.propose.needs.token') }) : null,
          h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ label: t('github.propose'), icon: 'share-2', loading: s.busy, disabled: !repo, title: t('github.propose.button.hint'), 'data-github-propose': '', onClick: () => run(d) })),
          s.merging !== null ? h('dm-progress', { value: String(Math.round(s.merging * 100)), label: t('github.merge.running', { branch: base }), 'data-github-merging': '' }) : null,
          s.merge ? h('div', { 'data-github-merge': s.merge.state }, cdeSend.mergeView(s.merge, mergeWords(s.merge), { again: (map) => mergeAgain(d, map), redo: ifcMerge.standing(d.id, s.merge.mark), fits: () => D.require('ui/bearbeta/room-fit').view(d.id, s.merge.fits, { mark: s.merge.mark, redraw: refresh, disabled: !!s.busy }), rooms: () => roomsAgain(d, s), resolve: (map) => chosen(d, s, map) })) : null,
          s.notes.map((text) => h('p', { class: 'dm-help dm-small', 'data-github-propose-note': '', text })),
          s.error ? h('p', { class: 'dm-error', 'data-github-propose-error': '', text: s.error }) : null,
          s.done ? h('p', { class: 'dm-success', 'data-github-propose-done': String(s.done.number) },
            t('github.propose.done', { number: String(s.done.number), base: s.done.base, branch: s.done.branch }), ' ',
            h('a', { href: s.done.url, target: '_blank', rel: 'noopener noreferrer', 'data-github-pr': String(s.done.number), text: t('github.propose.open') })) : null);
      }
      /** The surfaces of the rooms both sides changed around, on the person's button. @param {any} d @param {any} s the model's state */
      async function roomsAgain(d, s) {
        if (s.busy || !s.merge) return;
        s.busy = true;
        const running = D.require('data/merge-rooms').recompute(d.id, s.merge.rooms, ifcMerge.standing(d.id, s.merge.mark) ? s.merge.mark : null); refresh();
        try { await running; } finally { s.busy = false; refresh(); }
      }
      /** The proposal again with the side chosen for each conflict. @param {any} d @param {any} s the model's state @param {Record<string, string>} map */
      function chosen(d, s, map) {
        if (s.busy || !s.merge) return null;
        const list = new Map(((s.choices && s.choices.list) || []).concat(s.merge.details || []).map((/** @type {any} */ x) => [String(x.key), x])); s.choices = { map, list: Array.from(list.values()), sha: s.merge.sha };
        return run(d, s.words || undefined);
      }
      /** Merge again with the encodings the person named, a merge that became the model taken back first. @param {any} d @param {Record<string, string>} map */
      async function mergeAgain(d, map) {
        const s = stateOf(d.id);
        if (s.busy) return;
        if (s.merge && s.merge.state === 'clean') {
          s.busy = true; refresh();
          try { await ifcMerge.takeBack(d.id, s.merge.mark); ctx.shell.log(t('cde.merge.takenback'), 'info'); } catch (err) { s.error = message(err); return; } finally { s.busy = false; refresh(); }
        }
        s.encodings = map;
        await run(d, s.words || undefined);
      }
      async function run(d, words) {
        if (hooks.before) { try { await hooks.before(); } catch (err) { D.log('github', err); } }
        return propose(ctx, d, { words, fetch: hooks.fetch, now: hooks.now });
      }
      live.add(render);
      const unsubscribe = secrets.subscribe(render);
      render();
      return { el, render, state: (id) => stateOf(id), propose: (words) => { const d = hooks.dataset(); return offers(d) ? run(d, words) : Promise.resolve(); }, destroy: () => { live.delete(render); unsubscribe(); } };
    }

    return { create, offers, propose, branchName, GITHUB_KEY };
  });
})();
