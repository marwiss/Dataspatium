// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The person in an approval (P-1758, B-310), or with a role for elements (P-1621): two fields, given name and family name, for a role of an IfcApproval
 * (the one who asks or the one who gives) or of an IfcRelAssignsToActor. They are empty until the person at the keyboard writes in them, nothing fills them in and nothing is kept for the next time, since a
 * name written here goes into the IFC file and with it to all who get it. Shown only when the core writes persons.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/approval-person', ['ui/base', 'data/model-approvals'], (base, approvals) => {
    const { h, t } = base;
    /** @returns {{given: string, family: string}} a person not named */
    const blank = () => ({ given: '', family: '' });
    /**
     * The fields. @param {{given: string, family: string}} state what is written, kept here as it is typed
     * @param {'requested_by'|'given_by'|'role'} role @param {string} [who] whose organisation it stands under, told in the label @returns {HTMLElement|null} null when the core writes no person
     */
    function fields(state, role, who = '') {
      if (!approvals.takesPerson()) return null;
      const one = (/** @type {'given'|'family'} */ key, more = {}) => {
        const i = /** @type {any} */ (h('dm-input', Object.assign({ label: t('approval.person.' + key), maxlength: '200', autocomplete: 'off', 'data-approval-person': `${role}.${key}` }, more))); i.value = state[key];
        i.addEventListener('input', () => { state[key] = String(i.value || ''); }); return i;
      };
      return h('fieldset', { class: 'dm-stack-xs', 'data-approval-person-of': role }, h('legend', { class: 'dm-small', text: t('approval.person.' + role) + (who ? ': ' + who : '') }), one('given'), one('family', { help: t('approval.person.hint') }));
    }
    return { blank, fields };
  });
})();
