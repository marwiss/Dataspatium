// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The default values of a Dataregium project's BCF lists (Issue, Open, High, Architecture …) in the person's language (P-2473). Only what
 * is shown: the data, the choices' values, what is sent, the filters and the files keep the value as the project has it. A value is one of
 * the defaults only when it is written exactly as the server writes it, in the very list it belongs to; one the project has named itself is
 * shown as it is, and so is a default whose word is another value of the same list, so that two values never look the same.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/bcf-words', [], () => {
    /** The defaults of each list, by the BCF API's extension keys (Dataregium's DEFAULT_EXTENSIONS). @type {Record<string, string[]>} */
    const DEFAULTS = Object.freeze({
      topic_type: ['Issue', 'Request', 'Question', 'Information', 'Inspection'],
      topic_status: ['Open', 'In progress', 'Resolved', 'Closed'],
      topic_label: ['Architecture', 'Structural', 'MEP', 'Safety', 'Reuse'],
      priority: ['Low', 'Medium', 'High', 'Critical'],
      stage: ['Design', 'Construction', 'Completion', 'Operation'],
    });
    /** The list a topic's field takes its values from, where it is not named as the field. @type {Record<string, string>} */
    const LIST = { labels: 'topic_label', responsible: 'topic_label' };
    const wordOf = (/** @type {string} */ list, /** @type {string} */ v) => D.t(`bcf.word.${list}.${v.toLowerCase().replace(/ /g, '_')}`);
    /**
     * A value of a topic's field as it is shown.
     * @param {string} field topic_type, topic_status, labels (or topic_label), responsible, priority or stage; any other gives the value as it is
     * @param {any} value @param {Iterable<any>|null} [others] the values it is shown among: the project's list, or those in the table
     * @returns {string} '' without a value
     */
    function word(field, value, others) {
      if (value === null || value === undefined) return '';
      const v = String(value); const list = LIST[field] || field;
      if (!Object.prototype.hasOwnProperty.call(DEFAULTS, list) || !DEFAULTS[list].includes(v)) return v;
      const said = wordOf(list, v); const low = said.toLowerCase();
      for (const x of others || []) if (x !== null && x !== undefined && String(x) !== v && String(x).trim().toLowerCase() === low) return v;
      return said;
    }
    /** A list of values, as the labels, in words. @param {string} field @param {any[]} values @param {Iterable<any>|null} [others] */
    const words = (field, values, others) => (values || []).map((v) => word(field, v, others)).filter(Boolean).join(', ');
    return { DEFAULTS, word, words };
  });
})();
