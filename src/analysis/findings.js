// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The single findings behind a model's defects (P-908), so that each can be approved on its own (data/approvals) and marked where it is
 * (P-918). A finding has its key, `<check>/<GlobalId>`, the element in words, and its value: what the check measured, the element's
 * class and storey and, for the design, its form's place and size, so that an approval ends when any of it changes. A finding about
 * the file as a whole has the check as its key and the count as its value. Clashes keep the key their own tool gives them.
 * `settle` parts the open from the approved. No text of the model is copied into a key or a value, only its GlobalIds.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/findings', ['data/approvals', 'ui/i18n'], (approvals, i18n) => {
    const { t } = i18n;
    const { sum, measure } = approvals;
    /** What is said of a finding elsewhere than in its value. */
    const NOT_MEASURED = new Set(['id', 'guid', 'typ', 'namn', 'storey', 'rooms', 'point', 'box', 'with', 'ids']);
    /** Numbers that count something, which are compared exactly. */
    const COUNTED = new Set(['others', 'open', 'of', 'pieces', 'outside']);

    /** A measured thing as the words of a value. @param {any} v @param {string} [name] @returns {string[]} */
    function wordsOf(v, name = '') {
      if (v === null || v === undefined || v === '') return [];
      if (typeof v === 'number') return [COUNTED.has(name) ? String(v) : measure(v)];
      if (Array.isArray(v)) return v.flatMap((x) => wordsOf(x, name));
      if (typeof v === 'object') return Object.keys(v).sort().filter((k) => !NOT_MEASURED.has(k)).flatMap((k) => wordsOf(v[k], k));
      return [sum(v)];
    }
    /**
     * What a check measured in an element, with the element's state. @param {any} x the check's finding: `with` are the GlobalIds of what is named in `others`,
     *   `box` the form's least and greatest corner @param {any} row the element's class and storey @returns {string}
     */
    function valueOf(x, row) {
      const measured = x.with ? wordsOf(Object.assign({}, x, { others: null })).concat(x.with.slice().sort().map(sum)) : wordsOf(x);
      return measured.concat(sum([(row && row.typ) || x.typ || '', (row && row.vaning) || x.storey || ''].join('|')), wordsOf(x.box || null)).join(' ');
    }
    /** Findings with the same key as one: an element that a check finds twice is approved for both. */
    function gathered(list) {
      const by = new Map();
      for (const f of list) {
        const one = by.get(f.key);
        if (!one) by.set(f.key, Object.assign({ values: [f.value] }, f));
        else { one.n += f.n; one.values.push(f.value); one.ids = one.ids.concat(f.ids); if (f.detail && !one.detail.includes(f.detail)) one.detail = [one.detail, f.detail].filter(Boolean).join('; '); }
      }
      return Array.from(by.values()).map(({ values, ...f }) => Object.assign(f, { value: values.sort().join(' ') }));
    }

    /**
     * The findings of a check in model health's form. A check made on the page has them all in `found`; one made in the file's worker has `ids` and, beside each,
     * its GlobalId and detail in `said`. @param {string} key the defect's @param {any} c the check @param {Map<number, any>} rows the elements by id
     * @param {(c: any, x: any) => string} detail in words @returns {any[]}
     */
    function ofCheck(key, c, rows, detail) {
      const list = c.found || (c.examples || []).filter((x) => x.id === null).concat((c.ids || []).map((id, i) => { const [guid, said] = (c.said || [])[i] || ['', '']; return { id, guid, detail: said }; }));
      return gathered(list.map((x) => {
        const row = x.id === null ? null : rows.get(x.id); const guid = x.guid || (row && row.guid) || '';
        // A room is known by its number, so two that have the same are not the finding they were when it changes.
        const value = valueOf(/^rooms\/R02$/.test(key) ? Object.assign({ number: x.namn }, x) : x, row);
        return { key: `${key}/${guid || (x.id === null ? sum([x.typ, x.namn].join('|')) : '#' + x.id)}`, id: x.id, ids: x.ids || (x.id === null ? [] : [x.id]), guid, typ: x.typ || (row && row.typ) || '', namn: x.namn || (row && row.namn) || '', detail: detail(c, x), value, n: 1, box: x.box || null };
      }));
    }
    /** A finding about the file as a whole. @param {string} key @param {number} count @returns {any} */
    const ofFile = (key, count) => ({ key, id: null, ids: [], guid: '', typ: '', namn: '', detail: '', value: String(count), n: count });

    /** A defect with the findings that are open: what is counted, marked, named and mended is what is left. */
    function withOpen(d, open, shut) {
      if (!shut.length) return Object.assign({}, d, { open });
      const left = new Set(open.flatMap((f) => f.ids)); const gone = new Set(shut.flatMap((f) => f.ids).filter((id) => !left.has(id)));
      return Object.assign({}, d, { open, count: d.count - shut.reduce((n, f) => n + f.n, 0), examples: open.slice(0, 20), where: d.whereOf ? d.whereOf(open, gone) : d.where, mend: d.mend && d.mendOf ? d.mendOf(gone) : d.mend });
    }
    /**
     * The open defects and the approved findings. @param {any[]} all defects with their `findings` @param {Map<string, any>} given data/approvals'
     * @returns {{defects: any[], approved: any[]}} a defect gets `open`, its open findings, each with `before` when it was approved with
     *   another value; approved: {defect, finding, by}
     */
    function settle(all, given) {
      const defects = []; const approved = [];
      for (const d of all) {
        const open = []; const shut = [];
        for (const f of d.findings) {
          const by = given.get(f.key);
          if (by && approvals.holds(by.value, f.value)) { shut.push(f); approved.push({ defect: d, finding: f, by }); } else open.push(by ? Object.assign({}, f, { before: by }) : f);
        }
        const kept = withOpen(d, open, shut);
        if (kept.count > 0) defects.push(kept);
      }
      return { defects, approved };
    }
    /** Where the words of the checks are, by the first part of a finding's key. */
    const WORDS = { health: 'modelhealth', import: 'importcheck', suspects: 'suspects', design: 'designcheck', rooms: 'roomcheck', network: 'netcheck', native: 'kontrollera.native' };
    /** The check and the elements a key names, for one who has the approval but not the run. @param {string} key @returns {{check: string, guids: string[]}} */
    function readKey(key) {
      const parts = key.split('/'); const source = parts[0];
      if (source === 'clash') return { check: t('defects.clash'), guids: parts.slice(2).map((x) => x.split('@')[0]) };
      // A specification's name may have a slash of its own; what a finding is about is always last.
      const code = parts.slice(1, Math.max(2, parts.length - 1)).join('/'); const last = parts.length > 2 ? parts[parts.length - 1] : '';
      const word = WORDS[source] && i18n.has(`${WORDS[source]}.${code}`) ? t(`${WORDS[source]}.${code}`) : '';
      return { check: source === 'ids' ? t('defects.ids.spec', { name: code }) : source === 'native' ? word : word ? `${code} ${word}` : i18n.has('defects.' + source) ? t('defects.' + source) : key, guids: /^[0-9A-Za-z_$]{22}$/.test(last) ? [last] : [] };
    }
    /** An approval in a line: why, by whom and when. @param {{why: string, who: string, at: string}} by @returns {string} */
    const saidOf = (by) => t('approve.said', { why: by.why || t('approve.noreason'), who: by.who || t('comments.anonymous'), date: i18n.formatDateTime(by.at) });
    /** Approved findings as the end of an issue's text, '' for none. @param {Array<{name: string, by: any}>} list @param {number} [most] @returns {string} */
    const noteOf = (list, most = 10) => (list.length ? [t('approve.note')].concat(list.slice(0, most).map((x) => `- ${x.name}: ${saidOf(x.by)}`), list.length > most ? [t('kontrollera.classes.more', { n: i18n.formatNumber(list.length - most) })] : []).join('\n') : '');
    return { valueOf, ofCheck, ofFile, settle, readKey, saidOf, noteOf };
  });
})();
