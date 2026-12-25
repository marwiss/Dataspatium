// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The fields of a new issue that review practice asks for, as form fields for the dialog Nytt ärende and the AI check's issues: type,
 * status, priority, a label, the responsible party (which BCF has no field for, so it goes in as a label), the assignee, the stage and
 * the due date. With a project's own lists (the BCF API's extensions) a field is a choice among the project's values and a list the
 * project lacks gives no field; without a project (a BCF file) status, assignee, stage and responsible party are free text. Nothing is
 * filled in for the person but what the caller gives as `initial`: the responsible party starts on the model's own when it names one
 * (ui/bearbeta/party labels), matched in the project's list without regard to case.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/issue-fields', ['ui/base', 'data/bcf-xml', 'data/bcf-words'], (base, bcfXml, bcfWords) => {
    const { h, t } = base;
    /** The project's list behind each field (BCF API extension keys). */
    const LISTS = { topic_type: 'topic_type', topic_status: 'topic_status', priority: 'priority', labels: 'topic_label', responsible: 'topic_label', assigned_to: 'users', stage: 'stage' };
    const FREE = new Set(['topic_status', 'responsible', 'assigned_to', 'stage']);
    const ALL = ['topic_type', 'topic_status', 'priority', 'labels', 'responsible', 'assigned_to', 'stage', 'due_date'];

    /**
     * @param {any} ext the project's extensions, or null for a file
     * @param {{fields?: string[], required?: string[], initial?: Record<string, any>, free?: boolean}} [options] `free` (a file's receiver's lists) gives a free text where the list is missing; `required` fields start on the
     *   project's first value and have no "none"; the others start empty (or on `initial`, where a field may give candidates as a
     *   list, best first)
     * @returns {{nodes: HTMLElement[], values: () => any, inputs: Record<string, any>}}
     */
    function create(ext, options = {}) {
      const wanted = options.fields || ALL;
      const required = new Set(options.required || []);
      const initial = options.initial || {};
      /** @type {Record<string, any>} */
      const inputs = {};
      for (const name of wanted) {
        // The assignee in review practice's own word, apart from the responsible party.
        const label = t('issues.field.' + (name === 'assigned_to' ? 'assignee' : name));
        const help = name === 'responsible' ? t('issues.field.responsible.help') : name === 'due_date' ? t('issues.field.due_date.help') : '';
        if (name === 'due_date') {
          const el = /** @type {any} */ (h('dm-input', { type: 'date', label, help, 'data-issue-field': name }));
          el.value = initial.due_date ? String(initial.due_date).slice(0, 10) : '';
          inputs[name] = el;
          continue;
        }
        const list = ext && Array.isArray(ext[LISTS[name]]) ? ext[LISTS[name]].filter((v) => v !== null && v !== undefined && String(v).trim()) : null;
        // The responsible party may start on the model's (ui/bearbeta/party labels: its designation, then its organisation).
        const wish = (Array.isArray(initial[name]) ? initial[name] : [initial[name]]).filter((v) => v !== null && v !== undefined && String(v).trim()).map(String);
        if (list && list.length) {
          const sel = /** @type {any} */ (h('dm-select', Object.assign({ label, 'data-issue-field': name }, help ? { help } : {})));
          sel.options = (required.has(name) ? [] : [{ value: '', label: t('issues.field.none') }]).concat(list.map((v) => ({ value: String(v), label: bcfWords.word(name, v, list) })));
          const same = (a, b) => (name === 'responsible' ? a.trim().toLowerCase() === b.trim().toLowerCase() : a === b);
          const hit = wish.map((w) => list.find((v) => same(String(v), w))).find((v) => v !== undefined);
          sel.value = hit !== undefined ? String(hit) : sel.options[0].value;
          inputs[name] = sel;
        } else if ((!ext || options.free) && FREE.has(name)) {
          const el = /** @type {any} */ (h('dm-input', Object.assign({ label, 'data-issue-field': name }, help ? { help } : {})));
          el.value = wish.length ? wish[0] : '';
          inputs[name] = el;
        }
      }
      /** The topic's fields from what is chosen; empty fields are left out, and the responsible party joins the labels. */
      function values() {
        const out = {};
        const get = (name) => (inputs[name] ? String(inputs[name].value || '').trim() : '');
        for (const name of ['topic_type', 'topic_status', 'priority', 'assigned_to', 'stage']) if (get(name)) out[name] = get(name);
        const labels = Array.from(new Set([get('labels'), get('responsible')].filter(Boolean)));
        if (labels.length) out.labels = labels;
        const due = bcfXml.dateTime(get('due_date'));
        if (due) out.due_date = due;
        return out;
      }
      return { nodes: Object.values(inputs), values, inputs };
    }
    return { create, ALL };
  });
})();
