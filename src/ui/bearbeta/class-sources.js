// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where files of classification systems are found (P-720, P-723): publishers that give out their tables on a page of their own, with
 * the licence they give there; the person reads the terms on the page. The app ships no table, chooses no system and fetches nothing: the person
 * opens the page, saves the file and reads it in (ui/bearbeta/class-table-panel), and any other system comes in the same way.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/class-sources', ['ui/base'], (base) => {
    const { h, t } = base;
    /** The publishers named, in the order of their names. */
    const SOURCES = Object.freeze([
      { name: 'CCI Core', url: 'https://cci-collaboration.org/the-standard/', license: 'CC BY 4.0' },
      { name: 'Uniclass', url: 'https://uniclass.thenbs.com/download', license: 'CC BY-ND 4.0' },
    ].map((x) => Object.freeze(x)));
    /** A link that opens beside the app; plain text for anything but a web address. @param {string} url @param {string} text */
    const link = (url, text) => (/^https?:\/\//i.test(url) ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text }) : h('span', { text }));
    /** The folded help: the publishers' pages, how a file comes in, and who answers for the right to use it. @returns {HTMLElement} */
    function node() {
      return h('details', { class: 'dm-more', 'data-class-sources': '' }, h('summary', { text: t('classtable.where') }),
        h('p', { class: 'dm-help dm-xs', text: t('classtable.where.how') }),
        h('ul', { class: 'dm-stack-xs' }, SOURCES.map((x) => h('li', { class: 'dm-small' }, link(x.url, x.name), h('span', { class: 'dm-help', text: ' ' + t('classtable.where.license', { license: x.license }) })))),
        h('p', { class: 'dm-help dm-xs', text: t('classtable.rights') }));
    }
    return { SOURCES, link, node };
  });
})();
