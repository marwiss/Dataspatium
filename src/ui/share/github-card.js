// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * GitHub card (Dela): repository, branch and folder, the key, and push or pull of the whole workspace through
 * data/workspace and platform/storage/github-store. For a chosen IFC model, a panel under it proposes the model as a branch
 * and a pull request against the card's branch (ui/share/github-propose). With a repository and a key the settings are one line, and
 * the fields come back with Ändra (D5).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/github', ['ui/base', 'ui/share/bundle', 'ui/share/github-propose', 'ui/consent-way'], (base, share, proposing, consentWay) => {
    const { h, t, i18n } = base;
    /** Key-store id of the GitHub token (api/secrets; encrypted when saved). */
    const GITHUB_KEY = proposing.GITHUB_KEY;

    /**
     * @param {any} ctx the mode context
     * @param {{onChanged?: () => void, onConfig?: () => void, dataset?: () => any}} [hooks] onConfig: called when the repository, branch or folder is saved; onChanged: called after a push or pull so the caller can
     *   re-render; dataset: the dataset chosen in the list, proposed on GitHub when it is an IFC model
     * @returns {Promise<{el: HTMLElement, destroy: () => void, proposal: any}>}
     */
    async function create(ctx, hooks = {}) {
      const { ui, services, shell } = ctx;
      const onChanged = hooks.onChanged || (() => {});
      const cfg = await services.workspace.githubConfig();
      const secrets = D.require('api/secrets');
      const connector = { id: GITHUB_KEY, name: 'GitHub', auth: { type: 'bearer', help: t('github.token.help') } };
      const repoIn = /** @type {any} */ (h('dm-input', { label: t('github.repo'), placeholder: t('github.repo.placeholder'), value: cfg.repo }));
      const branchIn = /** @type {any} */ (h('dm-input', { label: t('github.branch'), value: cfg.branch }));
      const pathIn = /** @type {any} */ (h('dm-input', { label: t('github.path'), help: t('github.path.help'), value: cfg.path }));
      const saveConfig = () => services.workspace.setGithubConfig({ repo: repoIn.value.trim(), branch: branchIn.value.trim() || 'main', path: pathIn.value.trim() });
      for (const input of [repoIn, branchIn, pathIn]) input.addEventListener('change', () => { saveConfig().then(() => { if (hooks.onConfig) hooks.onConfig(); }).catch((err) => D.require('ui/overlays').failed(shell, err)); });
      const panel = D.require('ui/api/auth-panel').create(connector, { quiet: true });
      const token = () => { const values = secrets.get(GITHUB_KEY); return values ? values.token : ''; };
      const status = [cfg.lastPush ? t('github.last.push', { date: i18n.formatDateTime(cfg.lastPush) }) : '', cfg.lastPull ? t('github.last.pull', { date: i18n.formatDateTime(cfg.lastPull) }) : ''].filter(Boolean).join(' · ');
      /** What stopped, when it was the internet access refused, with the way on beside it (J152). */
      const refusal = h('div', { class: 'dm-row-wrap', role: 'status', hidden: true });
      const calm = () => { refusal.replaceChildren(); refusal.hidden = true; };
      /** @param {any} err @param {() => any} again what stopped, done again */
      const fail = (err, again) => {
        const said = String((err && err.message) || err); shell.log(said, 'error'); const way = consentWay.button(err, () => D.require('platform/consent').during(again));
        if (way) { refusal.replaceChildren(h('p', { class: 'dm-warn', text: said }), way); refusal.hidden = false; } else ui.toast.show(said, { kind: 'error', timeout: 12000 });
      };

      /** Whether there is a repository and a key to go on with; what is missing is said before anything is asked. */
      const ready = () => {
        const missing = !D.require('platform/storage/github').parseRepo(repoIn.value.trim()) ? 'github.err.repo' : !token() ? 'github.err.notoken' : '';
        if (missing) ui.toast.show(t(missing), { kind: 'warn' });
        return !missing;
      };
      async function push() {
        calm();
        if (!ready()) return;
        // A pushed workspace must come back exactly as it was, so nothing can be pseudonymised: the user decides with the facts.
        if (!(await D.require('ui/share/review').warn(ctx, ctx.store.get().datasets.map((d) => d.id)))) return;
        const message = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', label: t('github.commit.message'), help: t('github.commit.help') }));
        message.value = t('github.commit.default');
        // Who it is from is not needed for it to come back, so the name goes only when the person says so.
        const by = await D.require('ui/share/review').issue(ctx, { author: await D.require('data/comments').author(), server: 'GitHub', project: repoIn.value.trim() });
        if (!by) return;
        const ok = await ui.dialog.open({ title: t('github.push'), help: 'dela#github', body: message, actions: [{ label: t('common.cancel'), value: false }, { label: t('github.push'), variant: 'primary', value: true, primary: true }] });
        if (ok !== true) return;
        await saveConfig();
        shell.setStatus('saving');
        try {
          const res = await services.workspace.pushToGitHub({ token: token(), message: message.value.trim() || t('github.commit.default'), author: by.author });
          const text = res.commit ? t('github.pushed', { written: res.written, removed: res.removed }) : t('github.pushed.none');
          shell.log(text, 'ok'); ui.toast.show(text, { kind: 'ok' });
          onChanged();
        } catch (err) { fail(err, push); }
        shell.setStatus('saved');
      }
      async function pull() {
        calm();
        if (!ready()) return;
        await saveConfig();
        try {
          const fetched = await services.workspace.fetchFromGitHub({ token: token() });
          // What is here already is compared by its history: comments are always kept, and the user chooses where both changed the data.
          const merge = D.require('ui/share/github-merge');
          const choice = await merge.ask(ctx, fetched, t('github.pull.title', { repo: repoIn.value.trim() }));
          if (!choice) return;
          share.reportRestore(ctx, await services.workspace.restoreFromGitHub(fetched, { replaceIds: [] }));
          merge.report(ctx, await D.require('data/collab').apply(fetched, choice.planned, choice.choices, { from: (fetched.manifest && fetched.manifest.author) || repoIn.value.trim() }));
          onChanged();
        } catch (err) { fail(err, pull); }
      }
      const github = D.require('platform/storage/github');
      const repo = github.parseRepo(cfg.repo);
      // With a repository and a key there is nothing to fill in: one line says what holds, and Ändra brings the fields back.
      const settings = h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help', text: t('github.hint') }), h('div', { class: 'dm-form-grid' }, repoIn, branchIn, pathIn), panel.el);
      const said = h('span'); const line = h('div', { class: 'dm-row-wrap', 'data-github-line': '' }, said, ui.button({ label: t('common.edit'), title: t('github.edit.tip'), icon: 'pencil', size: 'sm', 'data-github-edit': '', onClick: () => { fold(false); repoIn.focus(); } }));
      const filled = () => !!github.parseRepo(repoIn.value.trim()) && !!token();
      /** @param {boolean} on */
      function fold(on) { said.textContent = [repoIn.value.trim(), branchIn.value.trim() || 'main', pathIn.value.trim(), t('github.key.there')].filter(Boolean).join(' · '); settings.hidden = on; line.hidden = !on; }
      fold(filled());
      // A key given or unlocked here folds the settings, and one that is gone brings them back.
      let had = !!token(); const unsubscribe = secrets.subscribe(() => { const has = !!token(); if (has !== had) { had = has; fold(filled()); } });
      const card = h('div', { class: 'dm-card dm-stack' },
        h('h3', null, ui.icon('git-branch', 18), ' ', t('github.title')),
        line, settings,
        h('div', { class: 'dm-row-wrap' },
          ui.button({ label: t('github.push'), title: t('tip.github.push'), icon: 'upload', onClick: () => D.require('platform/consent').during(push) }),
          ui.button({ label: t('github.pull'), title: t('tip.github.pull'), icon: 'download', onClick: () => D.require('platform/consent').during(pull) }),
          repo && cfg.lastCommit ? h('a', { href: github.webUrl(Object.assign({}, repo, { branch: cfg.branch, path: cfg.path }), cfg.lastCommit), target: '_blank', rel: 'noopener noreferrer', text: t('github.open') }) : null),
        refusal,
        status ? h('p', { class: 'dm-help', text: status }) : null);
      // The chosen IFC model as a pull request against the card's branch, with the card's fields as they stand.
      const chosen = hooks.dataset ? hooks.dataset() : null;
      const fields = () => ({ repo: repoIn.value.trim(), branch: branchIn.value.trim() || 'main', path: pathIn.value.trim() });
      const proposal = proposing.offers(chosen) ? proposing.create(ctx, { dataset: () => chosen, config: fields, before: saveConfig }) : null;
      for (const input of [repoIn, branchIn, pathIn]) if (proposal) input.addEventListener('change', () => proposal.render());
      const el = proposal ? h('div', { class: 'dm-stack' }, card, proposal.el) : card;
      return { el, proposal, destroy: () => { unsubscribe(); panel.destroy(); if (proposal) proposal.destroy(); } };
    }

    return { create, GITHUB_KEY };
  });
})();
