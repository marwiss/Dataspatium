// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Färdiga mått (P-77): the fields that choose a common steel section (data/steel-sections) for a beam, a column or their types, by
 * series, size and, for angles and tubes, thickness; own sizes when none is chosen.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ready-sizes', ['ui/base', 'ui/basic', 'data/steel-sections'], (base, basic, steel) => {
    const { t } = base;
    /** The size a series starts on: one in ordinary use. */
    const START = { IPE: 'IPE 200', HEA: 'HEA 200', HEB: 'HEB 200', UPE: 'UPE 200', L: 'L 100x100x10', VKR: 'VKR 100x100x5', KKR: 'KKR 100x100x5' };
    /**
     * @param {string} name the section chosen, or '' for own sizes @param {(name: string) => void} choose
     * @returns {any[]} the fields, for a form of dm-model-tool-fields
     */
    function fields(name, choose) {
      const now = steel.find(name);
      const attr = (key) => ({ inline: '', title: t('readysizes.' + key + '.tip'), 'data-ready-sizes': key });
      const out = [basic.select(t('readysizes.series'), [{ value: '', label: t('readysizes.own') }].concat(steel.SERIES.map((v) => ({ value: v, label: t('readysizes.series.' + v) }))), now ? now.series : '', (v) => choose(v ? START[v] : ''), attr('series'))];
      if (!now) return out;
      const list = steel.thicknessesOf(now.series, now.size);
      out.push(basic.select(t('readysizes.size'), steel.sizesOf(now.series).map((v) => ({ value: v, label: v })), now.size, (v) => {
        // The thickness stays when the new size comes in it, else the nearest.
        const own = steel.thicknessesOf(now.series, v); const near = own.slice().sort((a, b) => Math.abs(Number(a) - Number(now.thickness)) - Math.abs(Number(b) - Number(now.thickness)))[0];
        choose(steel.nameOf(now.series, v, near));
      }, attr('size')));
      if (list.length) out.push(basic.select(t('readysizes.thickness'), list.map((v) => ({ value: v, label: `${v} mm` })), now.thickness, (v) => choose(steel.nameOf(now.series, now.size, v)), attr('thickness')));
      return out;
    }
    return { fields };
  });
})();
