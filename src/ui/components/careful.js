// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Every question whose yes hands something out of the app or lets an AI or a program on (P-2913), in one list. Such a dialog is
 * opened with its name from here (`careful` in ui/overlays), starts on its no, and tests/careful.test.js opens each of them.
 * tools/check_careful.py refuses a name that is not here, one that nothing asks, and a dialog whose button sends or lets in but
 * that is neither here nor among the tool's exceptions.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/careful', ['ui/i18n'], (i18n) => {
    /**
     * A question in words has its keys: `text`, `yes` and mostly `title`, and `like`, made-up values to show it with. One with a body
     * of its own says where it is asked (`at`).
     * @type {Record<string, {text?: string, yes?: string, title?: string, like?: Record<string, string>, at?: string}>}
     */
    const QUESTIONS = {
      'remote.on': { text: 'remote.confirm', title: 'remote.switch' },
      'chat.offer': { text: 'chat.offer', title: 'chat.title', yes: 'chat.offer.yes', like: { address: '127.0.0.1:8765' } },
      'relay.on': { text: 'relay.confirm', title: 'relay.title', yes: 'relay.confirm.yes', like: { server: 'Prov', host: 'example.org' } },
      'relay.client': { at: 'ui/settings/relay' },
      'relay.move': { text: 'relay.move', title: 'relay.title', yes: 'relay.move.yes', like: { server: 'Prov' } },
      'ai.propose': { title: 'ai.change.propose.title', yes: 'ai.change.propose.send' },
      'ai.approve.unchecked': { text: 'changes.check.confirm', yes: 'ai.change.approve' },
      'ai.approve.server': { text: 'ai.change.approve.server.confirm', like: { title: 'Prov', project: 'Prov' } },
      'server.run': { text: 'serverrun.confirm', title: 'serverrun.run', yes: 'serverrun.run', like: { server: 'Prov', project: 'Prov', version: '1' } },
      'ifcx.propose': { yes: 'ifcxserver.propose' },
      'manage.role': { text: 'manage.role.confirm', like: { name: 'Prov', role: 'Prov' } },
      'clash.send': { text: 'clash.send.confirm', yes: 'clash.send', like: { n: '2', project: 'Prov', host: 'example.org' } },
      'voids.send': { text: 'voidprov.send.confirm', yes: 'clash.send', like: { n: '2', project: 'Prov', host: 'example.org' } },
      approve: { at: 'ui/approve' },
      picture: { at: 'ui/picture-ask' },
      consent: { at: 'ui/consent-dialog' },
      'template.others': { text: 'doc.others.ask', title: 'doc.others.title', yes: 'doc.others.yes', like: { name: 'Prov', datasets: 'Prov' } },
      'bridge.sql': { at: 'ui/api/bridge-view' },
      'ngp.send': { at: 'ui/share/ngp-dialog' },
      'share.ready': { text: 'dela.share.ready.text', title: 'dela.share.ready', yes: 'dela.share.button', like: { name: 'prov.csv' } },
      publish: { at: 'ui/kinds/insight-cards' },
      'devices.incoming': { at: 'ui/share/devices' },
      'mobile.incoming': { at: 'mobile/app' },
      'defects.send': { at: 'ui/share/defect-send' },
      'mobile.send': { at: 'mobile/app' },
      'review.issue': { at: 'ui/share/issue-review' },
      'review.copy': { at: 'ui/share/review' },
      'review.back': { at: 'ui/share/review' },
      'review.warn': { at: 'ui/share/review' },
      'review.material': { at: 'ui/share/review' },
      'review.changes': { at: 'ui/share/review' },
      'review.steps': { at: 'ui/share/review' },
      'review.points': { at: 'ui/share/review' },
      'review.entries': { at: 'ui/share/review' },
      'review.handover': { at: 'ui/share/review' },
      'review.ifcx': { at: 'ui/share/review' },
    };
    const has = (/** @type {string} */ name) => Object.prototype.hasOwnProperty.call(QUESTIONS, name);
    /**
     * What `dialog.confirm` is given for a question in words: `ui.dialog.confirm(...careful.of('clash.send', { n, project, host }))`.
     * @param {string} name @param {any} [values] the text's values, or the text itself where it is put together by the one who asks
     * @returns {[string, {title?: string, okLabel?: string, careful: string}]}
     */
    function of(name, values) {
      const q = QUESTIONS[name]; const t = i18n.t;
      return [typeof values === 'string' || !q.text ? String(values || '') : t(q.text, values), { title: q.title ? t(q.title) : undefined, okLabel: q.yes ? t(q.yes) : undefined, careful: name }];
    }
    return { QUESTIONS, has, of };
  });
})();
