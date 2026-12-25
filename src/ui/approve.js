// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The approval of a writing command in the app's own dialog, with the command and its arguments as text: the AI assistant's and
 * the bridge's (styrning utifrån, DS-26), and that of code in Python and R (data/code-commands). It is in the start list, so that the bridge's approval, which belongs to Dokument, needs
 * neither the assistant's group (Experimentell) nor a network; an installed app under a lower ceiling never loads that group.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/approve', ['ui/base', 'ui/overlays'], (base, overlays) => {
    const { h, t } = base;

    /**
     * Ask the person to approve a writing command; `source` names who asks ('bridge' for a program on the computer, 'code' for the person's Python or R, `language`).
     * @param {{name: string}} cmd @param {any} args @param {{source?: string, language?: string}} [options] @returns {Promise<boolean>}
     */
    async function approve(cmd, args, options = {}) {
      let shown = '';
      // The steps of a change travel as JSON text (change_model, change_plan …): shown as JSON, so that each step reads on its own lines.
      let readable = args;
      if (/^change_(model|plan|layer|drawing)$/.test(cmd.name) && args && typeof args.steps === 'string') { try { readable = Object.assign({}, args, { steps: JSON.parse(args.steps) }); } catch (_e) { readable = args; } }
      try { shown = JSON.stringify(readable, null, 2); } catch (_e) { shown = String(args); }
      // What the step does in words, with every parameter; the command and its arguments as they are lie under Fler alternativ, open
      // where the words do not say it all (code, a model's steps), so that nothing is approved unseen (G642).
      const words = D.require('data/step-words'); const said = words.title(cmd.name, args); const list = words.details(cmd.name, args);
      const ref = args && args.dataset ? String(args.dataset) : ''; let where = ref;
      if (ref) { try { const ds = await D.require('data/datasets').get(ref); if (ds) where = ds.name; } catch (_e) { where = ref; } }
      const yes = await overlays.dialog.open({
        title: t('assistant.approve.title'),
        body: h('div', { class: 'dm-stack-sm', 'data-assistant-approve': cmd.name },
          h('p', { text: t(options.source === 'bridge' ? 'remote.approve.text' : options.source === 'code' ? 'code.approve.text' : 'assistant.approve.text', { language: options.language || 'Python' }) }),
          h('p', { 'data-approve-words': '' }, h('strong', { text: said }), where ? h('span', { text: ' · ' + t('commands.do.in', { name: where }) }) : null),
          list && list.length ? h('ul', { class: 'dm-stack-xs' }, list.map(([label, value]) => h('li', { class: 'dm-small', text: `${label}: ${value.length > 600 ? value.slice(0, 600) + '…' : value}` }))) : null,
          h('details', { class: 'dm-more', open: !list && cmd.name !== 'undo' }, h('summary', { text: t('common.more') }), h('p', { class: 'dm-help dm-small', text: t('commands.do.command', { name: cmd.name }) }),
            h('pre', { class: 'dm-help-code', text: shown.length > 4000 ? shown.slice(0, 4000) + '…' : shown })),
          h('p', { class: 'dm-help dm-small', text: t('assistant.approve.hint') })),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('assistant.approve.ok'), variant: 'primary', value: true, primary: true }],
      });
      return yes === true;
    }

    return { approve };
  });
})();
