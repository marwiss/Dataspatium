// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The foldable section *Listor på bladet* of a drawing's form (ui/viz/drawing-form; P-842): what the drawing's keynotes say, whether
 * the sheet has a legend, and the table of revisions, whose rows from the model (IfcDocumentInformation) are shown and to which the
 * person adds those the model lacks. The lists themselves are viz/sheet-notes'.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-lists', ['ui/base', 'ui/basic', 'data/model-drawings'], (base, basic, drawings) => {
    const { h, t } = base;
    /** The revision after another: the next letter or number, or none when it is neither. @param {string} v */
    function nextOf(v) {
      const text = String(v || '').trim();
      if (!text) return 'A';
      const number = /^(.*?)(\d+)$/.exec(text);
      if (number) return number[1] + String(Number(number[2]) + 1).padStart(number[2].length, '0');
      const last = text.slice(-1);
      return /[A-Ya-y]/.test(last) ? text.slice(0, -1) + String.fromCharCode(last.charCodeAt(0) + 1) : '';
    }
    /**
     * `form`: changed() after a setting, render() to draw the form again, select and text as its fields, and revisions() the model's documents
     * (data/model-drawings revisionsOf), writable(d) its revisionStep, and write(d), when there is a model view to hand the step to. @param {any} form @returns {{sections: (d: any) => HTMLElement[]}}
     */
    function create(form) {
      /** The section as it was drawn last: open or not, as the person left it. @type {any} */
      let last = null;
      const small = (options) => basic.button(Object.assign({ size: 'sm' }, options));
      const toggle = (label, on, set, attrs) => { const el = /** @type {any} */ (h('dm-switch', Object.assign({ label }, attrs))); el.checked = !!on; el.addEventListener('change', () => { set(el.checked); form.changed(); form.render(); }); return el; };

      /** The table to the model (P-877): the button, what stays where it is, or why it cannot be written. */
      function toModel(d) {
        if (!form.write || !d.document) return [];
        const got = form.writable(d);
        if (got.why === 'empty') return [];
        const said = got.why ? t('drawing.lists.write.' + got.why, got.facts) : got.left.length ? t('drawing.lists.write.left', { names: got.left.join(', ') }) : '';
        return [h('div', { class: 'dm-row-wrap' }, small({ label: t('drawing.lists.write'), icon: 'save', title: t('drawing.lists.write.hint'), disabled: !got.step, 'data-drawing-revisions-write': '', onClick: () => form.write(d) })),
          said ? h('p', { class: 'dm-help dm-xs', 'data-drawing-revisions-why': got.why || 'left', text: said }) : null];
      }
      /** A row's new name goes to its clouds on the sheet too (P-951). */
      function rename(d, row, to) {
        const was = row.revision; row.revision = to; if (!was || !to || d.revisions.rows.some((r) => r.revision === was)) return;
        for (const x of drawings.flat([d])) for (const s of x.signs || []) if (s.kind === 'cloud' && s.revision === was) s.revision = to;
        form.render();
      }
      function revisions(d) {
        if (!d.revisions) return [];
        const rows = d.revisions.rows; const all = drawings.revisionRows(form.revisions(), d.document, rows);
        const inModel = drawings.revisionRows(form.revisions(), d.document);
        const field = (row, key, attrs) => form.text(t('drawing.revisions.' + key), row[key], (v) => { row[key] = v || ''; }, attrs);
        return [
          inModel.length ? h('ul', { class: 'dm-drawing-rows', 'data-drawing-revisions-model': '' }, inModel.map((r) => h('li', { text: [r.revision, r.date, r.text].filter(Boolean).join(' · ') }))) : null,
          h('p', { class: 'dm-help dm-xs', text: t(inModel.length ? 'drawing.lists.revisions.model' : d.document ? 'drawing.lists.revisions.empty' : 'drawing.lists.revisions.nodoc') }),
          rows.map((r, i) => h('fieldset', { class: 'dm-stack-xs', 'data-drawing-revision-row': String(i) }, h('legend', { class: 'dm-small', text: t('drawing.lists.revisions.row', { name: r.revision || String(i + 1) }) }),
            h('div', { class: 'dm-form-grid' }, form.text(t('drawing.revisions.revision'), r.revision, (v) => rename(d, r, v || ''), { 'data-drawing-revision': '' }), field(r, 'date', { type: 'date', 'data-drawing-revision-date': '' }),
              form.select(t('drawing.revisions.status'), [{ value: '', label: t('drawing.revisions.status.none') }].concat(drawings.DOCUMENT_STATUSES.slice(0, 4).map((v) => ({ value: v, label: t('drawing.doc.status.' + v.toLowerCase()) }))), r.status || '',
                (v) => { r.status = v || undefined; }, { 'data-drawing-revision-status': '' }), field(r, 'text', { 'data-drawing-revision-text': '' })),
            h('div', { class: 'dm-row-wrap' }, small({ label: t('drawing.lists.revisions.remove'), icon: 'trash-2', title: t('drawing.lists.revisions.remove.hint', { name: r.revision || String(i + 1) }), 'data-drawing-revision-remove': '', onClick: () => { rows.splice(i, 1); form.changed(); form.render(); } })))),
          h('div', { class: 'dm-row-wrap' }, small({ label: t('drawing.lists.revisions.add'), icon: 'plus', title: t('drawing.lists.revisions.add.hint'), disabled: rows.length >= drawings.MOST_REVISIONS, 'data-drawing-revision-add': '',
            onClick: () => { rows.push({ revision: nextOf(all.length ? all[0].revision : ''), date: new Date().toLocaleDateString('sv-SE'), text: '' }); form.changed(); form.render(); } })),
          toModel(d),
        ].flat().filter(Boolean);
      }
      const section = (d) => (last = h('details', { class: 'dm-more', open: last && last.open ? true : null, 'data-drawing-section': 'lists' },
        h('summary', { text: t('drawing.lists.group') }),
        h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-xs', text: t('drawing.lists.about') }),
          form.select(t('drawing.keynotes'), [{ value: '', label: t('drawing.lists.keynotes.off') }].concat(drawings.KEYNOTES.map((v) => ({ value: v, label: t('drawing.lists.keynotes.' + v) }))), d.keynotes || '',
            (v) => { d.keynotes = v || undefined; }, { help: t('drawing.lists.keynotes.help'), 'data-drawing-keynotes': '' }),
          toggle(t('drawing.legend'), d.legend, (on) => { d.legend = on || undefined; }, { title: t('drawing.lists.legend.tip'), 'data-drawing-legend': '' }),
          toggle(t('drawing.revisions'), d.revisions, (on) => { d.revisions = on ? { rows: [] } : undefined; }, { title: t('drawing.lists.revisions.tip'), 'data-drawing-revisions': '' }),
          ...revisions(d))));
      return { sections: (d) => (d.kind === 'schedule' ? [] : [section(d)]) };
    }
    return { create, nextOf };
  });
})();
