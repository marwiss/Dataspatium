// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Someone else's lock before a new version goes through the Documents API (P-525): every document of a Dataregium server is a
 * container that can be locked, but the Documents API 1.0 does not look at the lock, so the server takes the upload without a word.
 * The app reads the lock first, says who has it and until when, and the person stops or sends anyway. The server's own operations
 * (a container's version, going back, approving a proposal) refuse with 423 by themselves and are not asked about here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/upload-lock', ['ui/base'], (base) => {
    const { h, t, i18n } = base;
    /**
     * Someone else's lock on a document, or null: none, the person's own, past its time, a server without locks, or one that does not
     * answer (the upload itself then says what is wrong). @param {any} connector @param {string} project @param {string} documentId
     * @returns {Promise<{heldBy: string, until: string, note: string}|null>}
     */
    async function heldByOther(connector, project, documentId) {
      const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
      if (!project || !documentId) return null;
      try {
        const c = await opencde.containersOf(connector);
        if (!c || !c.parts.includes('lock')) return null;
        const got = await opencde.container(connector, project, documentId);
        const lock = opencde.lockOf(got && got.data);
        return lock && !lock.mine ? lock : null;
      } catch (err) { D.log('upload-lock', 'the lock was not read', err); return null; }
    }
    /**
     * Whether a new version may go up: true without someone else's lock, else the person's answer.
     * @param {any} ui the shell's ui @param {any} connector @param {string} project @param {string} documentId @param {string} name the document's
     * @returns {Promise<boolean>}
     */
    async function ask(ui, connector, project, documentId, name) {
      const lock = await heldByOther(connector, project, documentId);
      if (!lock) return true;
      const until = lock.until && !Number.isNaN(Date.parse(lock.until)) ? i18n.formatDateTime(lock.until) : '?';
      const ok = await ui.dialog.open({ title: t('cde.lock.upload.title', { name }), size: 'sm',
        body: h('div', { class: 'dm-stack-sm', 'data-upload-lock': '' }, h('p', { text: t('cde.lock.upload.who', { who: lock.heldBy || '?', until }) }),
          lock.note ? h('p', { class: 'dm-help', 'data-upload-lock-note': '', text: lock.note }) : null, h('p', { class: 'dm-help', text: t('cde.lock.upload.hint') })),
        actions: [{ label: t('cde.lock.upload.stop'), variant: 'primary', value: false, primary: true }, { label: t('cde.lock.upload.anyway'), value: true }] });
      return ok === true;
    }
    return { heldByOther, ask };
  });
})();
