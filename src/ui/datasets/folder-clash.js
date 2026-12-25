// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Files that another computer has written in the portable folder since this one last did (data/workspace, P-2347): it is said with a message that
 * stays, also when the folder is saved by itself, and for each file the person chooses to keep both, take the folder's or keep the one here.
 * Nothing is written over before that.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/folder-clash', ['ui/base', 'ui/overlays', 'data/workspace', 'platform/storage/folder'], (base, overlays, workspace, folder) => {
    const { h, t, i18n } = base;
    const CHOICES = /** @type {const} */ (['both', 'theirs', 'mine']);
    /** The dialog; what is chosen is done, and the folder saved. @param {any} shell @returns {Promise<any>} what the save gave, or null when it was put off */
    async function ask(shell) {
      const clashes = workspace.folderStatus().clashes; const root = await folder.current();
      if (!clashes.length || !root) return null;
      const selects = clashes.map((c) => {
        const sel = /** @type {any} */ (h('dm-select', { label: c.name, help: c.modified ? t('folder.clash.when', { time: i18n.formatDateTime(new Date(c.modified).toISOString()) }) : undefined, 'data-folder-clash': c.path }));
        sel.options = [...CHOICES.map((key) => ({ value: key, label: t('folder.clash.' + key) })), { value: '', label: t('folder.clash.later') }]; sel.value = 'both';
        return sel;
      });
      const row = (/** @type {string} */ key) => h('li', {}, h('strong', { text: t(`folder.clash.${key}`) }), ' ', t(`folder.clash.${key}.what`));
      const go = await overlays.dialog.open({
        title: t('folder.clash.title', { name: root.name }),
        body: h('div', { class: 'dm-stack-sm', 'data-folder-clashes': String(clashes.length) }, h('p', { text: t('folder.clash.body') }), h('ul', {}, CHOICES.map(row)), selects),
        actions: [{ label: t('folder.clash.later'), title: t('folder.clash.later.hint'), value: null }, { label: t('folder.clash.go'), title: t('folder.clash.go.hint'), value: 'go', variant: 'primary', attrs: { 'data-folder-clash-go': '' } }],
      });
      if (go !== 'go') return null;
      const choices = /** @type {Record<string, any>} */ ({}); clashes.forEach((c, i) => { if (selects[i].value) choices[c.path] = selects[i].value; });
      if ((await folder.permission(root, true)) !== 'granted') throw new Error(t('folder.permission.prompt'));
      const got = await workspace.settleFolder(root, choices);
      shell.log(t(got.clashes.length ? 'folder.clash.left' : 'folder.clash.done', { n: got.clashes.length, name: root.name }), got.clashes.length ? 'warn' : 'ok');
      return got;
    }
    /**
     * What a shell does with the folder's state (workspace.onFolder): says it once, and takes the message away when nothing is left to choose.
     * @param {any} shell @returns {(status: any) => void}
     */
    function watcher(shell) {
      let toast = /** @type {any} */ (null); let asking = false; let said = '';
      const look = (/** @type {any} */ s) => {
        if (s.busy || asking) return;
        const now = s.clashes.map((/** @type {any} */ c) => c.path + c.sig).join();
        if (now && now === said && toast && toast.isConnected) return;
        if (toast) toast.remove(); toast = null;
        if (!now) { said = ''; return; }
        const text = t('folder.clash', { n: s.clashes.length, names: i18n.listOf(s.clashes.slice(0, 3).map((/** @type {any} */ c) => c.name), 0, s.clashes.length) });
        if (now !== said) shell.log(text, 'warn');
        said = now;
        toast = overlays.toast.show(text, { kind: 'warn', timeout: 0, action: { label: t('datasets.clash.choose'), title: t('folder.clash.choose.hint'), onClick: () => {
          asking = true; ask(shell).catch((err) => overlays.failed(shell, err)).finally(() => { asking = false; look(workspace.folderStatus()); });
        } } });
      };
      return look;
    }
    return { watcher, ask };
  });
})();
