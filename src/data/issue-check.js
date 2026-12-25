// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Issues checked before they are sent or saved (P-434, P-435): four templates of practice, each with the fields it needs filled in
 * and the headings of its description, and the receiver's own lists of types, statuses, priorities, labels, stages and users: a
 * project's on a server (the BCF API's extensions) or those in a BCF file the receiver has given (extensions.xml). A value that is
 * not in the receiver's list is said before the issue goes; nothing is changed by itself. No DOM and no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/issue-check', [], () => {
    /** The receiver's list behind each field of a topic (the BCF API's extension keys). */
    const LISTS = { topic_type: 'topic_type', topic_status: 'topic_status', priority: 'priority', stage: 'stage', assigned_to: 'users', labels: 'topic_label' };
    /**
     * The templates: `types` and `priorities` the words tried in the receiver's lists, best first; `needs` the fields to fill in;
     * `parts` the headings of the description (i18n keys under issues.part); `elements` whether marked elements are needed.
     */
    const TEMPLATES = Object.freeze([
      { id: 'clash', types: ['Clash', 'Kollision', 'Krock', 'Konflikt', 'Issue', 'Problem'], priorities: [], needs: ['responsible'], parts: ['what', 'proposal'], elements: true },
      { id: 'question', types: ['Request', 'Inquiry', 'Question', 'Fråga', 'RFI', 'Information'], priorities: [], needs: ['assigned_to', 'due_date'], parts: ['question', 'basis'], elements: false },
      { id: 'defect', types: ['Defect', 'Fault', 'Avvikelse', 'Brist', 'Fel', 'Error', 'Issue'], priorities: ['High', 'Hög', 'Major', 'Normal'], needs: ['priority', 'responsible', 'due_date'], parts: ['requirement', 'found', 'fix'], elements: true },
      { id: 'change', types: ['Change', 'Ändring', 'Ändringsbegäran', 'Request', 'Remark'], priorities: [], needs: ['responsible', 'due_date'], parts: ['change', 'reason', 'effect'], elements: false },
    ]);
    const templateOf = (id) => TEMPLATES.find((x) => x.id === id) || null;
    const norm = (v) => String(v === null || v === undefined ? '' : v).trim();
    const listOf = (ext, key) => (ext && Array.isArray(ext[key]) ? ext[key].map(norm).filter(Boolean) : []);

    /** A heading in words: a person's own template (`own`, data/issue-templates) has its own. @param {any} template @param {string} p */
    const headOf = (template, p) => (template.own ? p : D.t('issues.part.' + p));
    /** The description a template starts on: its headings, one a paragraph. @param {any} template @returns {string} */
    const skeletonOf = (template) => (template && template.parts.length ? template.parts.map((p) => headOf(template, p) + ':').join('\n\n') + '\n' : '');
    /** The headings of a template with nothing written under them (a heading taken away counts as empty). */
    function emptyParts(template, description) {
      const heads = template.parts.map((p) => ({ part: p, head: headOf(template, p) + ':' }));
      const text = String(description || '');
      const at = heads.map((x) => ({ part: x.part, from: text.indexOf(x.head), len: x.head.length }));
      return at.filter((x) => {
        if (x.from < 0) return true;
        const next = at.filter((y) => y.from > x.from).reduce((m, y) => Math.min(m, y.from), text.length);
        return !text.slice(x.from + x.len, next).trim();
      }).map((x) => x.part);
    }

    /**
     * The values of a topic that are not in the receiver's lists; a list the receiver lacks says nothing.
     * @param {any} topic @param {any} ext @returns {Array<{field: string, value: string}>}
     */
    function outside(topic, ext) {
      const out = [];
      for (const [field, key] of Object.entries(LISTS)) {
        const list = listOf(ext, key);
        if (!list.length) continue;
        for (const v of [].concat(topic && topic[field] !== undefined ? topic[field] : []).map(norm).filter(Boolean)) if (!list.includes(v)) out.push({ field, value: v });
      }
      return out;
    }
    /** The topics of a file against the receiver's lists: each value once, with how many topics have it. @param {any[]} topics @param {any} ext */
    function outsideAll(topics, ext) {
      const by = new Map();
      for (const tp of topics || []) for (const x of outside(tp, ext)) { const k = x.field + '\u0000' + x.value; const had = by.get(k); if (had) had.n++; else by.set(k, Object.assign({ n: 1 }, x)); }
      return Array.from(by.values());
    }

    /**
     * What is left to fill in or put right before an issue goes. `offered` are the fields the form has (a project without a list of
     * priorities has none to ask for).
     * @param {{title: string, description: string, fields: any, responsible?: string, marked: number}} issue
     * @param {{template?: any, ext?: any, offered: string[]}} against @returns {Array<{code: 'title'|'field'|'part'|'elements'|'list', field?: string, value?: string}>}
     */
    function check(issue, against) {
      const out = [];
      if (!norm(issue.title)) out.push({ code: /** @type {const} */ ('title') });
      const tpl = against.template;
      if (tpl) {
        if (tpl.elements && !issue.marked) out.push({ code: /** @type {const} */ ('elements') });
        for (const field of tpl.needs) if (against.offered.includes(field) && !norm(field === 'responsible' ? issue.responsible : issue.fields[field])) out.push({ code: /** @type {const} */ ('field'), field });
        for (const part of emptyParts(tpl, issue.description)) out.push(Object.assign({ code: /** @type {const} */ ('part'), field: part }, tpl.own ? { own: true } : {}));
      }
      for (const x of outside(issue.fields, against.ext)) out.push(Object.assign({ code: /** @type {const} */ ('list') }, x));
      return out;
    }
    /** A field's name in the form's words. @param {string} field */
    const fieldName = (field) => D.t('issues.field.' + (field === 'assigned_to' ? 'assignee' : field));
    /** A finding of `check` or `outsideAll` as a sentence; a value outside a list as it is written, since that is what is compared. @param {any} x */
    const wordsOf = (x) => (x.code === 'field' ? D.t('issues.check.field', { field: fieldName(x.field) }) : x.code === 'part' ? D.t('issues.check.part', { part: headOf(x, x.field) })
      : x.code === 'title' || x.code === 'elements' ? D.t('issues.check.' + x.code) : D.t('issues.check.list', { field: fieldName(x.field), value: x.value }));
    /** The receiver's lists of a BCF file, or null when it has none. @param {Uint8Array} bytes @returns {Promise<any|null>} */
    async function listsOf(bytes) {
      const read = await D.require('data/bcf-xml').read(bytes);
      const ext = read.extensions || {};
      return Object.values(LISTS).some((key) => listOf(ext, key).length) ? ext : null;
    }
    return { LISTS, TEMPLATES, templateOf, skeletonOf, emptyParts, outside, outsideAll, check, wordsOf, listsOf };
  });
})();
