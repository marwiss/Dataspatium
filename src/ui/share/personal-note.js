// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What an exported file holds of personal data, on the export card (B-319, K32). The file goes to the person's own computer, so nothing is
 * asked and nothing is stopped: the card names what the review before sharing would name of what the format carries, and one choice
 * replaces or takes it out in the copy the file is written from (data/share-scan exportCopy). The dataset is never changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/personal-note', ['ui/base', 'data/share-scan', 'ui/share/review'], (base, shareScan, review) => {
    const { h, t, replace } = base;
    /** What a dataset holds, by dataset and version: the card is drawn again at every choice. @type {Map<string, Promise<any>>} */
    const seen = new Map();
    /** @param {any} ds @returns {Promise<{columns: any[], parts: any[]}>} */
    function look(ds) {
      const key = `${ds.id}|${D.require('data/datasets').changedAt(ds)}|${shareScan.pythonRuns()}`;
      let found = seen.get(key);
      if (!found) { found = shareScan.inspect(ds.id); found.catch(() => seen.delete(key)); if (seen.size > 8) seen.clear(); seen.set(key, found); }
      return found;
    }
    /** Files that go as they are, which the review does not read: they are no finding, and a file of originals without them would be empty. */
    const FILES = new Set(['originals', 'pictures', 'surfaces', 'logbookfiles', 'attached', 'words']);
    /** Formats that tell of a dataset, not its rows. */
    const ABOUT = new Set(['dcat', 'quality']);
    const TABLE = new Set(['text']);
    /**
     * What of it goes along in a format: a table its columns, an IFC file the model's people and texts, a drawing who drew it, the
     * dataset's own file everything. @param {{columns: any[], parts: any[]}} found @param {any} ds @param {any} fmt io/export FORMATS @returns {{columns: any[], parts: any[]}}
     */
    function carried(found, ds, fmt) {
      const parts = (/** @type {(p: any) => boolean} */ fn) => found.parts.filter((p) => !FILES.has(p.id) && fn(p));
      if (fmt.id === 'sqlite') return { columns: found.columns, parts: parts(() => true) };
      if (ABOUT.has(fmt.id)) return { columns: [], parts: parts((p) => p.id === 'filename') };
      if (fmt.kind === 'model') {
        const file = /ifc/.test(fmt.ext) || fmt.id === 'model-storeys';
        return { columns: [], parts: parts((p) => (file ? p.kind.startsWith('ifc.') : /^model-drawings/.test(fmt.id) ? p.id === 'signers' : /^model-properties/.test(fmt.id) ? p.id === 'ifc:text' : false)) };
      }
      if (!fmt.kind) return { columns: found.columns, parts: parts((p) => TABLE.has(p.kind)) };
      return { columns: found.columns, parts: parts((p) => !['comments', 'clashes', 'builder', 'reasons'].includes(p.kind)) };
    }
    /** The choice a finding gets for the one choice of the card; '' when it stays. @param {any} offer {choices} @param {string} want hash or remove */
    const choiceOf = (offer, want) => (want === 'hash' ? ['hash', 'mask'].concat(offer.choices.includes('drop') ? [] : ['remove']) : ['drop', 'remove', 'mask']).find((c) => offer.choices.includes(c)) || '';
    /**
     * The review's transform for the card's choice, or null when the file is written as it is. @param {any} ds @param {any} fmt @param {string} want keep, hash or remove @returns {Promise<any|null>}
     */
    async function transform(ds, fmt, want) {
      if (want !== 'hash' && want !== 'remove') return null;
      const got = carried(await look(ds), ds, fmt);
      const picks = got.columns.map((f) => ({ type: 'column', what: f.column, choice: choiceOf(shareScan.columnChoices(f), want), part: null }))
        .concat(got.parts.map((p) => ({ type: 'part', what: p.id, choice: choiceOf(p.withPython || p, want), part: p }))).filter((x) => x.choice);
      if (!picks.length) return null;
      if (picks.some((x) => x.what.startsWith('ifc:')) && !shareScan.pythonRuns()) await D.ensure(['engines'], () => D.require('data/python-bridge').bridge.start());
      const tr = { drop: [], hash: [], mask: [], side: {}, salt: shareScan.randomSalt() };
      for (const x of picks) review.put(tr, x.type, x.what, x.choice, x.part);
      return tr;
    }
    /**
     * @param {any} ds @param {any} fmt @param {{choice?: string}} state the card's, kept while the form is drawn again
     * @returns {HTMLElement}
     */
    function create(ds, fmt, state) {
      // A plan given back as it came is not read, and nothing in it is replaced.
      if (fmt.id === 'plan-original' || fmt.id === 'plan-xplan') { state.choice = 'keep'; return h('div', { 'data-export-personal': 'asis' }, h('p', { class: 'dm-help dm-small', text: t(fmt.id === 'plan-xplan' ? 'export.personal.asis.changed' : 'export.personal.asis') })); }
      // The review before sharing asks about the people, the texts and the pictures of the issues when the file is made.
      if (fmt.id === 'bcf') { state.choice = 'keep'; return h('div', { 'data-export-personal': 'asked' }, h('p', { class: 'dm-help dm-small', text: t('export.personal.asked') })); }
      const el = h('div', { class: 'dm-stack-sm', 'data-export-personal': '' }, h('p', { class: 'dm-help dm-small', text: t('export.personal.looking') }));
      look(ds).then((found) => {
        const got = carried(found, ds, fmt); const n = got.columns.length + got.parts.length;
        el.setAttribute('data-export-personal', String(n));
        if (!n) { state.choice = 'keep'; replace(el, h('p', { class: 'dm-help dm-small', text: t('export.personal.none') })); return; }
        const sel = /** @type {any} */ (h('dm-select', { label: t('export.personal.choice'), 'data-export-personal-choice': '' }));
        sel.options = [{ value: 'keep', label: t('export.personal.keep') }, { value: 'hash', label: t('export.personal.hash') }, { value: 'remove', label: t('export.personal.remove') }];
        sel.value = state.choice || 'keep';
        sel.addEventListener('change', () => { state.choice = sel.value; });
        const python = got.parts.some((p) => p.needsPython); const place = got.columns.some((f) => f.kind === 'position');
        replace(el, h('p', { class: 'dm-warn dm-small', text: t('export.personal.found') }),
          h('ul', { class: 'dm-small dm-stack-xs' }, got.columns.map((f) => h('li', { 'data-export-personal-item': f.column, text: `${t('review.kind.' + f.kind)}: ${f.column}` })), got.parts.map((p) => h('li', { 'data-export-personal-item': p.id, text: review.partLabel(p) }))),
          sel, h('p', { class: 'dm-help dm-small', text: [t('export.personal.help'), place ? t('export.personal.place') : '', python ? t('export.personal.python') : ''].filter(Boolean).join(' ') }));
      }).catch((err) => { D.log('personal-note', err); el.setAttribute('data-export-personal', 'unread'); replace(el, h('p', { class: 'dm-warn dm-small', text: t('export.personal.unread') })); });
      return el;
    }
    return { create, transform, carried };
  });
})();
