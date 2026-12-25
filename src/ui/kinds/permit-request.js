// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Föreläggande om komplettering* from the card Granska lovmodellen: the dialog that says what an application lacks and by when, and
 * the draft saved as Word or PDF on the person's own computer (docgen/completion-request). Nothing is sent, and the decision kept
 * with the model is the card's own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/permit-request', ['ui/base', 'docgen/completion-request', 'data/datasets'], (base, request, datasets) => {
    const { h, t, i18n } = base;

    /** What the review already says is missing: the note's lines, and the package's files that are gone. @param {any} permit @param {string} note */
    function known(permit, note) {
      return request.linesOf(note).concat((permit.files || []).filter((f) => f.missing).map((f) => t('completion.known.file', { path: f.path })))
        .concat((permit.missing || []).filter((m) => m.part === 'drawings').map(() => t('completion.known.drawings'))).join('\n');
    }
    /**
     * The dialog, and the draft saved. @param {any} ctx @param {any} ds the model received
     * @param {{permit: any, note: string, caseNumber: string, authority: string, date: string, time?: any}} now the review card's fields as they stand
     * @returns {Promise<{name: string, received: string, changed: string, order: string}|null>} the file's name and the days, or null when the person cancels
     */
    async function open(ctx, ds, now) {
      const had = await D.require('data/control-plan').info(ds.id).catch(() => null);
      const project = (had && had.project) || {};
      const field = (key, value, more) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('completion.fact.' + key), 'data-completion': key }, more || {}))); el.value = value || ''; return el; };
      const f = {
        applicant: field('applicant', ''), property: field('property', project.property), caseNumber: field('case', now.caseNumber || project.caseNumber), authority: field('authority', now.authority || project.committee),
        received: field('received', (now.time && now.time.received) || String(now.permit.received || '').slice(0, 10), { type: 'date', help: t('completion.received.help') }), changed: field('changed', now.time && now.time.changed, { type: 'date', help: t('completion.changed.help') }), date: field('date', now.date || i18n.formatDate(), { type: 'date' }),
        last: field('last', '', { type: 'date', help: t('completion.last.help') }), contact: field('contact', ''),
        more: field('more', known(now.permit, now.note), { type: 'textarea', rows: '4', help: t('completion.more.help') }),
      };
      const boxes = request.PARTS.map((id) => h('input', { type: 'checkbox', 'data-completion-part': id }));
      const labels = boxes.map((b, i) => h('label', { class: 'dm-check' }, b, h('span', { text: t('completion.part.' + request.PARTS[i]) })));
      const legend = h('legend', {});
      // A package from a place without a plan says neither which it is: the person does.
      const kind = /** @type {any} */ (h('dm-select', { label: t('completion.kind'), 'data-completion-kind': '' }));
      kind.options = ['permit', 'notice'].map((k) => ({ value: k, label: t('completion.kind.' + k) })); kind.value = now.permit.kind === 'notice' ? 'notice' : 'permit';
      const offered = () => request.partsOf(kind.value, f.date.value);
      const sort = () => { const list = offered(); labels.forEach((el, i) => { el.hidden = !list.includes(request.PARTS[i]); }); legend.textContent = t(kind.value === 'notice' && request.own(f.date.value) ? 'completion.parts.notice' : 'completion.parts'); };
      const format = /** @type {any} */ (h('dm-select', { label: t('controlplan.doc.format'), 'data-completion-format': '' }));
      format.options = [{ value: 'docx', label: 'Word (DOCX)' }, { value: 'pdf', label: 'PDF' }]; format.value = 'docx';
      const late = h('p', { class: 'dm-warn dm-small', 'data-completion-late': '' }); const wrong = h('p', { class: 'dm-error dm-small', 'data-completion-error': '' });
      const values = () => ({ kind: kind.value, parts: boxes.filter((b) => /** @type {any} */ (b).checked).map((b) => String(b.getAttribute('data-completion-part'))).filter((x) => offered().includes(x)), more: f.more.value, last: f.last.value, date: f.date.value, received: f.received.value, changed: f.changed.value,
        applicant: f.applicant.value, property: f.property.value, caseNumber: f.caseNumber.value, authority: f.authority.value, contact: f.contact.value, model: now.permit.model || ds.name });
      const told = () => { const three = request.lastOfThree(f.received.value, f.changed.value); late.hidden = !three || !f.date.value || f.date.value <= three; late.textContent = late.hidden ? '' : t('completion.late', { day: three }); };
      for (const el of [f.received, f.changed, f.date]) for (const type of ['input', 'change']) el.addEventListener(type, told);
      for (const el of [kind, f.date]) el.addEventListener('change', sort);
      sort(); told(); wrong.hidden = true;
      const row = (...els) => h('div', { class: 'dm-form-grid' }, ...els);
      const ok = await ctx.ui.dialog.open({ title: t('completion.title'), size: 'md', body: h('div', { class: 'dm-stack', 'data-completion-dialog': '' }, h('p', { class: 'dm-help', text: t('completion.help') }), kind,
        h('fieldset', { class: 'dm-stack-xs' }, legend, labels), f.more,
        row(f.received, f.changed), row(f.date, f.last), late, row(f.caseNumber, f.authority), row(f.applicant, f.property), f.contact, format, wrong),
      actions: [{ label: t('common.cancel'), value: false }, { label: t('completion.make'), variant: 'primary', value: true, primary: true,
        check: () => { const list = request.lacks(values()); wrong.hidden = !list.length; wrong.textContent = list.map((x) => t('completion.err.' + x)).join(' '); return !list.length; } }] });
      if (ok !== true) return null;
      const blob = await request.toBlob(values(), format.value);
      const meta = await datasets.get(ds.id);
      const name = ctx.services.files.safeName(t('completion.file', { model: (meta || ds).name }), format.value);
      ctx.services.files.download(blob, name);
      return { name, received: f.received.value, changed: f.changed.value, order: f.date.value };
    }
    return { open };
  });
})();
