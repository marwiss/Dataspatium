// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Links to where an IFC class or type is described (P-99): buildingSMART's standard, and IFC-Schema-Viewer's graph of the schema.
 * Only addresses are here, never the standard's text, and nothing is fetched: a link opens in a tab of its own when it is clicked.
 * Addresses after IFC-Schema-Viewer's src/docs.js: a name goes into one only when it is a plain EXPRESS name. IFC2X3's pages have
 * no address made of the name alone, so its link goes to the list of its entities or types.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ifc-links', ['ui/base'], (base) => {
    const { h, t } = base;
    const STANDARD = 'https://standards.buildingsmart.org/IFC/RELEASE/';
    const IFC43 = 'https://ifc43-docs.standards.buildingsmart.org/IFC/RELEASE/IFC4x3/HTML/lexical/';
    const VIEWER = 'https://marwiss.github.io/IFC-Schema-Viewer/';
    const isName = (name) => typeof name === 'string' && /^Ifc[A-Za-z0-9_]{1,80}$/.test(name);
    /**
     * The addresses for a name in a release of IFClite's tables (IFC2X3, IFC4, IFC4X3); null where there is none.
     * @param {string|null} release @param {string} name @returns {{standard: string, viewer: string, list: boolean}|null}
     */
    function of(release, name) {
      if (!isName(name)) return null;
      const viewer = `${VIEWER}#/${release}/${name}`;
      if (release === 'IFC4X3') return { standard: `${IFC43}${name}.htm`, viewer, list: false };
      if (release === 'IFC4') return { standard: `${STANDARD}IFC4/ADD2_TC1/HTML/link/${name.toLowerCase()}.htm`, viewer, list: false };
      if (release === 'IFC2X3') return { standard: `${STANDARD}IFC2x3/TC1/HTML/alphabeticalorder_entities.htm`, viewer, list: true };
      return null;
    }
    /** The two links of a class as a row, or null. @param {string|null} release @param {string} name @returns {HTMLElement|null} */
    function row(release, name) {
      const to = of(release, name);
      if (!to) return null;
      const link = (href, text, tip, kind) => h('a', { href, target: '_blank', rel: 'noopener noreferrer', text, title: tip, 'aria-label': `${text}: ${name}`, 'data-ifc-link': kind });
      return h('div', { class: 'dm-row-wrap dm-small', 'data-ifc-links': name },
        link(to.standard, t('ifc.link.standard'), t(to.list ? 'ifc.link.standard.list' : 'ifc.link.standard.tip', { name }), 'standard'),
        link(to.viewer, t('ifc.link.viewer'), t('ifc.link.viewer.tip', { name }), 'viewer'));
    }
    return { of, row };
  });
})();
