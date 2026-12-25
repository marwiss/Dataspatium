// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What elements refer to, in Ändra de markerade and in one element's Ändra (P-471): the organisation that has a role for them (assign_actor, an
 * IfcRelAssignsToActor) and a document that stays outside the model (set_document, an IfcDocumentReference), each given to the
 * elements or taken off them. Both were only the AI's and the code's before (B-109). With a revision or a day it is the document itself, an
 * IfcDocumentInformation (P-1621). A person is named only when somebody writes the name (B-310).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/batch-relations', ['ui/base', 'ui/basic', 'ai/write-tools', 'ai/model-ops', 'ui/approval-person'], (base, basic, writeTools, catalogue, people) => {
    const { h, t } = base;
    const DOC = ['name', 'identification', 'location']; const ISSUE = ['revision', 'created', 'revised'];
    /** The roles offered; one in the project's own words is the responsible party's form and the AI's. */
    const ROLES = writeTools.ROLES.filter((r) => r !== 'USERDEFINED');
    const start = () => ({ organization: '', person: people.blank(), role: '', actorOff: false, name: '', identification: '', location: '', revision: '', created: '', revised: '', docOff: false });
    const text = (v) => String(v || '').trim();
    /** Whether anything is filled in. @param {any} s */
    const given = (s) => !!(text(s.organization) || named(s) || s.role || DOC.concat(ISSUE).some((k) => text(s[k])));
    /** The person written, as a step has one. @param {any} s */
    const named = (s) => { const [given_name, family_name] = [text(s.person.given), text(s.person.family)]; return given_name || family_name ? { given_name: given_name || null, family_name: family_name || null } : null; };

    /**
     * The steps for the marked elements, at most max_ids elements in each.
     * @param {Array<{id: number}>} elements @param {any} s @returns {{steps: Array<{tool: string, args: any}>, error: string}}
     */
    function stepsFor(elements, s) {
      const steps = []; const ids = elements.map((e) => Number(e.id)); const most = catalogue.LIMITS.max_ids;
      const who = named(s);
      if (s.role && !text(s.organization) && !who) return { steps, error: t('party.err.organization') };
      const each = (tool, args) => { for (let i = 0; i < ids.length; i += most) steps.push({ tool, args: Object.assign({ ids: ids.slice(i, i + most) }, args) }); };
      if (text(s.location) && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\S+$/.test(text(s.location))) return { steps, error: t('model.batch.document.err.location') };
      if (ISSUE.some((k) => text(s[k])) && !text(s.identification)) return { steps, error: t('model.batch.document.err.issue') };
      if (text(s.organization) || who) each('assign_actor', { organization: text(s.organization) || null, role: s.role || null, user_role: null, remove: s.actorOff ? true : null, ...(who ? { person: who } : {}) });
      if (DOC.some((k) => text(s[k]))) each('set_document', { ...Object.fromEntries(DOC.concat(ISSUE).map((k) => [k, text(s[k]) || null])), description: null, remove: s.docOff ? true : null });
      return { steps, error: '' };
    }

    /** The two folds of the form, open while something in them is filled in. @param {any} s @returns {HTMLElement[]} */
    function fields(s) {
      const input = (key, label, attrs) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ label, 'data-model-batch-relation': key }, attrs)));
        el.value = s[key];
        el.addEventListener('input', () => { s[key] = el.value; });
        return el;
      };
      const off = (key, label, tip) => {
        const el = /** @type {any} */ (h('dm-switch', { label, title: tip, 'data-model-batch-relation': key }));
        el.checked = s[key];
        el.addEventListener('change', () => { s[key] = !!el.checked; });
        return el;
      };
      const fold = (id, title, open, ...nodes) => h('details', { class: 'dm-more', open: open ? true : null, 'data-model-batch-fold': id }, h('summary', { text: title }), h('div', { class: 'dm-stack-sm' }, ...nodes));
      return [
        writeTools.has('assign_actor') ? fold('actor', t('model.batch.actor'), !!(text(s.organization) || named(s) || s.role),
          input('organization', t('party.organization'), { title: t('model.batch.actor.tip') }), people.fields(s.person, 'role'),
          basic.select(t('party.role'), [{ value: '', label: t('party.role.none') }].concat(ROLES.map((r) => ({ value: r, label: t('party.role.' + r.toLowerCase()) }))), s.role, (v) => { s.role = v; }, { 'data-model-batch-relation': 'role' }),
          off('actorOff', t('model.batch.off'), t('model.batch.actor.off.tip'))) : null,
        writeTools.has('set_document') ? fold('document', t('model.batch.document'), DOC.concat(ISSUE).some((k) => text(s[k])),
          input('name', t('model.batch.document.name'), { title: t('model.batch.document.tip') }),
          input('identification', t('record.attr.Identification'), { title: t('model.batch.document.id.tip') }),
          input('location', t('model.batch.document.location'), { placeholder: 'https://', title: t('model.batch.document.location.tip') }),
          input('revision', t('model.batch.document.revision'), { title: t('model.batch.document.issue.tip') }),
          input('created', t('model.batch.document.created'), { type: 'date', title: t('model.batch.document.issue.tip') }), input('revised', t('model.batch.document.revised'), { type: 'date', title: t('model.batch.document.issue.tip') }),
          off('docOff', t('model.batch.off'), t('model.batch.document.off.tip'))) : null,
      ].filter(Boolean);
    }
    return { start, given, stepsFor, fields };
  });
})();
