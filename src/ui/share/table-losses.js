// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a table's file leaves out, told before it is made (E4): the rows and columns past a PDF's, the rows without a place in a map's file,
 * and all but the table of a dataset that is more than one. Hidden when the file has it all.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/table-losses', ['ui/base', 'ui/icons', 'io/export', 'data/kinds'], (base, icons, exporter, kinds) => {
    const { h, t, replace } = base;
    /** The map's formats whose file has no row without a place; the others write it without one. */
    const PLACED = ['kml', 'gpx', 'dxf'];
    /** @param {any} ds @param {any} fmt @param {number[]|null} only the rows of a selection, or null for them all @returns {Promise<string>} */
    async function of(ds, fmt, only) {
      if (fmt.id === 'pdf') return (await D.ensure(['export'], () => D.require('docgen/table-pdf'))).leftOut(only ? only.length : ds.rowCount, ds.columnCount);
      if (PLACED.includes(fmt.id)) { const n = await exporter.withoutPlace(ds.id, only); return n ? t('export.note.places', { n }) : ''; }
      return '';
    }
    /**
     * @param {any} ds @param {any} fmt the format chosen @param {() => number[]|null} only the rows of the selection that is exported, or null
     * @returns {{el: HTMLElement, update: () => void, told: () => string}} update: another part is exported
     */
    function create(ds, fmt, only) {
      const el = h('div', { class: 'dm-stack-xs', 'data-export-losses': '', hidden: true }); let text = ''; let asked = 0;
      const whole = !fmt.kind && kinds.of(ds).loses ? t(kinds.of(ds).loses) : '';
      const line = (/** @type {string} */ words, /** @type {any} */ attrs) => h('p', Object.assign({ class: 'dm-row dm-warn dm-small' }, attrs), icons.icon('triangle-alert', 16), h('span', { text: words }));
      const draw = () => { replace(el, whole ? line(whole, { 'data-loses': '' }) : null, text ? line(text, { 'data-export-left': '' }) : null); el.hidden = !(whole || text); };
      const update = () => { const mine = ++asked; of(ds, fmt, only()).then((got) => { if (mine === asked) { text = got; draw(); } }).catch((err) => D.log('table-losses', err)); };
      draw(); update();
      return { el, update, told: () => text };
    }
    return { create };
  });
})();
