// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The question before a script of the AI's runs (ai/change-script): what the AI says it does, marked as the AI's words, and the whole
 * code, wrapped and counted in lines. Enter answers no, as the first button is the one that runs nothing; Run is taken only when the
 * end of the code has been in view, and otherwise shows it. Stopping the AI closes the question.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/script-approval', ['ui/base', 'ui/overlays'], (base, overlays) => {
    const { h, t } = base;
    /** @param {{purpose: string, code: string, signal?: AbortSignal}} q @returns {Promise<boolean>} */
    async function approve(q) {
      let seen = false;
      const end = h('div', { 'aria-hidden': 'true' });
      const more = h('p', { class: 'dm-help', role: 'status' });
      /** Whether the end of the code is in the part of the dialog that shows. */
      const inView = () => {
        const box = end.closest('.dm-dialog-body'); if (!box) return false;
        const at = end.getBoundingClientRect(); const frame = box.getBoundingClientRect();
        return at.top >= frame.top - 1 && at.bottom <= Math.min(frame.bottom, globalThis.innerHeight) + 1;
      };
      const look = () => { if (!seen && inView()) seen = true; return seen; };
      const mayRun = () => {
        if (look()) return true;
        more.textContent = t('ai.script.unread'); end.scrollIntoView({ block: 'center' });
        return false;
      };
      const answer = await overlays.dialog.open({ title: t('ai.script.title'), size: 'lg', body: (done) => {
        if (q.signal) { if (q.signal.aborted) setTimeout(() => done(false), 0); q.signal.addEventListener('abort', () => done(false), { once: true }); }
        const el = h('div', { class: 'dm-stack-sm', 'data-ai-script': '' }, h('p', { text: t('ai.script.says', { text: q.purpose }) }),
          h('p', { class: 'dm-help', text: t('ai.script.lines', { n: q.code.split('\n').length }) }),
          h('pre', { class: 'dm-regex-snippet', tabindex: '0', 'aria-label': t('ai.script.code'), text: q.code }), end, h('p', { class: 'dm-help', text: t('ai.script.help') }), more);
        // The scroll of the dialog's body does not bubble, so it is heard on its way down.
        setTimeout(() => { const dlg = el.closest('dialog'); if (dlg) dlg.addEventListener('scroll', look, true); look(); }, 0);
        return el;
      }, actions: [{ label: t('ai.script.no'), value: false }, { label: t('ai.script.run'), value: true, check: mayRun }] });
      return answer === true;
    }
    return { approve };
  });
})();
