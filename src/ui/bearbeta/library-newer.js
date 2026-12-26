// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Sök nyare version in the panel Typer (P-3048): what the address in the library's file has (data/library-version), told in words, and when
 * it is another file, what the two say of themselves side by side, for the person to take it in or leave it. Which of them is the newer is
 * not claimed: an earlier day, the same version, changes of one's own and another licence are said, and the licence has to be accepted.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/library-newer', ['ui/base', 'ui/overlays', 'data/library-version'], (base, overlays, libraryVersion) => {
    const { h, t } = base;
    const ROWS = ['name', 'version', 'date', 'publisher', 'license'];
    const textOf = (/** @type {any} */ said, /** @type {string} */ key) => { const v = said[key]; return (key === 'license' ? v && (v.name || v.id) : v) || '–'; };

    /** @param {any} got what `look` found, another file @returns {Promise<boolean>} whether it is to be taken in */
    async function ask(got) {
      const warn = (/** @type {string} */ key, /** @type {any} */ params) => h('p', { class: 'dm-warn dm-small', ['data-library-newer-' + key]: '', text: t('library.version.' + key, params) });
      const accept = got.license_changed ? /** @type {any} */ (h('dm-switch', { label: t('library.version.license'), 'data-library-newer-license': '' })) : null;
      const missed = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: true, text: t('library.version.license.first') });
      const body = h('div', { class: 'dm-stack-sm', 'data-library-newer': '' },
        h('p', { class: 'dm-help', text: t('library.version.hint', { host: got.host }) }),
        h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table' },
          h('thead', null, h('tr', null, h('th', { scope: 'col', text: t('library.version.col.what') }), h('th', { scope: 'col', text: t('library.version.col.here') }), h('th', { scope: 'col', text: t('library.version.col.there') }))),
          h('tbody', null, ...ROWS.map((k) => h('tr', { 'data-library-newer-row': k }, h('th', { scope: 'row', text: t('library.facts.' + k) }), h('td', { text: textOf(got.here, k) }), h('td', { text: textOf(got.there, k) })))))),
        got.older ? warn('older') : null, got.same_version ? warn('sameversion') : null, got.own_changes ? warn('own', { n: got.own_changes }) : null,
        accept, accept ? missed : null, h('p', { class: 'dm-help dm-small', text: t('library.version.after') }));
      const check = () => { const ok = !accept || !!accept.checked; missed.hidden = ok; return ok; };
      return await overlays.dialog.open({ title: t('library.version.title', { name: got.name }), body, actions: [{ label: t('common.cancel'), value: false }, { label: t('library.version.go'), variant: 'primary', value: true, primary: true, attrs: { 'data-library-newer-go': '' }, check }] }) === true;
    }

    /**
     * Looks, tells and, when the person wants it, takes the file in. @param {string} id the library's dataset @param {object} view the panel, where a yes for once holds
     * @returns {Promise<{said: string, taken: boolean}|null>} what came of it, or null when the person leaves it
     */
    async function run(id, view) {
      const got = await libraryVersion.look(id, { view });
      if (got.state === 'none' || got.state === 'same') return { said: t('library.version.' + got.state, { host: got.host }), taken: false };
      if (got.state === 'other_library') throw new Error(t('library.version.other', { host: got.host, name: (got.there && got.there.name) || '–' }));
      if (!(await ask(got))) return null;
      await libraryVersion.take(got);
      return { said: t('library.version.done', { name: got.name, version: textOf(got.there, 'version') }), taken: true };
    }
    return { ask, run };
  });
})();
