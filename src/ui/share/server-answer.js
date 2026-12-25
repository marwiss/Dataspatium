// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The answer about personal data on a server (data/server-privacy, P-2410) where the server is set up: what was answered, with the way
 * to change it or to be asked again. The question itself is asked by the review before sharing (ui/share/review).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/server-answer', ['ui/base', 'data/server-privacy'], (base, privacy) => {
    const { h, t, replace } = base;
    /** The answer of a source's server, read when it is shown; nothing for a source without an address. @param {string} connectorId */
    function row(connectorId) {
      const el = h('div', { 'data-server-answer': '' });
      const draw = async () => {
        const server = await privacy.serverOf(connectorId); if (!server) return;
        const a = await privacy.get(server.address);
        el.setAttribute('data-server-answer', a ? a.answer : 'ask');
        if (!a) { replace(el, h('p', { class: 'dm-help dm-small', text: t('review.server.none') })); return; }
        const sel = /** @type {any} */ (h('dm-select', { label: t('review.server.choice'), help: t('review.server.setting'), 'data-server-answer-choice': '' }));
        sel.options = ['keep', 'replace', ...(a.answer === 'own' ? ['own'] : []), 'ask'].map((v) => ({ value: v, label: t('review.server.' + v) }));
        sel.value = a.answer;
        sel.addEventListener('change', async () => {
          const v = sel.value; if (v === 'own') return;
          try { if (v === 'ask') await privacy.forget(server.address); else await privacy.change(server.address, v); await draw(); } catch (err) { D.log('server-answer', err); D.require('ui/overlays').failed(D.shell || null, err); }
        });
        replace(el, sel);
      };
      draw().catch((err) => D.log('server-answer', err));
      return el;
    }
    /** The same in a dialog of its own, from the message that says what the answer did. @param {string} connectorId @param {string} label */
    const open = (connectorId, label) => D.require('ui/overlays').dialog.open({ title: label, body: h('div', { class: 'dm-stack' }, row(connectorId)), actions: [{ label: t('common.close'), value: true, variant: 'primary', primary: true }] });
    return { row, open };
  });
})();
