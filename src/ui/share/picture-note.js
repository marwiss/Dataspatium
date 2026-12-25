// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One line in Exportera and Dela about the pictures on a model's surfaces that are files of their own (data/model-surfaces): that the IFC file
 * goes without them, that the ZIP carries them, and which of them the app never got; in Dela with a button that sends the ZIP instead.
 * Hidden for a model that names none.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/picture-note', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, i18n } = base;
    /** The names, the first five when they are more. @param {string[]} list */
    const some = (list) => i18n.listOf(list, 5);
    /** @param {{kept: string[], missing: string[]}} o @param {boolean} zip whether the format carries the pictures @returns {string} */
    const said = (o, zip) => [o.kept.length ? t(zip ? 'export.pictures.with' : 'export.pictures.left', { names: some(o.kept) }) : '', o.missing.length ? t('export.pictures.missing', { names: some(o.missing) }) : ''].filter(Boolean).join(' ');
    /** @param {any} ds the dataset @param {boolean} zip @param {(() => void)|null} [take] chooses the ZIP, where it can go @returns {HTMLElement|null} null for what has no IFC file; else the line, shown once the file has been read */
    function create(ds, zip, take) {
      const m = ds.model || {};
      if (!/^IFC/i.test(String(m.schema || '')) || m.geometry === 'server' || m.geometry === 'mesh') return null;
      const el = h('div', { class: 'dm-row-wrap', 'data-picture-note': '', hidden: true });
      D.ensure(['model'], () => D.require('data/model-surfaces').outside(ds)).then((got) => {
        const words = said(got, zip); if (!words) return;
        el.append(h('span', { class: 'dm-help dm-small', text: words }));
        if (take && !zip && got.kept.length) el.append(basic.button({ label: t('export.pictures.take'), icon: 'package', size: 'sm', title: t('export.pictures.take.tip'), 'data-picture-note-take': '', onClick: take }));
        el.hidden = false;
      }).catch((err) => D.log('picture-note', err));
      return el;
    }
    return { create, said };
  });
})();
