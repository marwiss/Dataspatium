// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The IDS files that come with the app (presets/ids/*.ids, embedded by tools/wrap_local.py so that file:// can read them), for the
 * tool IDS-kontroll in Analysera: every such file is listed by the title in its info, and a chosen one is checked exactly as a
 * file the person picks. Only the files the national package applies to are listed (data/country, B-131, F590 a: a file name that
 * begins with a code, SE-Dataspatium_Grund.ids, belongs to that package, and one without a code is international); `load` takes any,
 * for the checks that name their file. Nothing is fetched from the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/ids-presets', ['data/country'], (country) => {
    const PREFIX = 'presets/ids/';
    /**
     * IDS files their issuer publishes without an open licence (P-751): the app carries none of them, only the way to the page, and the person picks the
     * file fetched there. Shown with the same country's rules as the files that come with the app.
     */
    const ELSEWHERE = Object.freeze([{ file: 'NO-Statsbygg_SIMBA.ids', label: 'model.ids.simba', hint: 'model.ids.simba.hint', url: 'https://simba.statsbygg.no/innsikt/bim-ekspertenes-beste-tips' }]);
    const elsewhere = () => ELSEWHERE.filter((x) => country.idsShown(PREFIX + x.file));
    /** @type {Map<string, string>} name → title */
    const titles = new Map();
    const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    /** The title in an IDS file's info, or ''. @param {string} xml */
    function titleOf(xml) {
      const m = /<(?:[\w-]+:)?title>([\s\S]*?)<\/(?:[\w-]+:)?title>/.exec(String(xml || ''));
      return m ? m[1].replace(/&(amp|lt|gt|quot|apos);/g, (_x, e) => ENTITIES[e]).replace(/\s+/g, ' ').trim() : '';
    }
    /** The asset names of the IDS files that come with the app. @returns {string[]} */
    const names = () => D.assets.names(PREFIX).filter((n) => /\.ids$/i.test(n)).sort();
    /** The file name of an asset name. @param {string} name */
    const fileOf = (name) => String(name).slice(PREFIX.length);
    /**
     * The IDS files with their titles (the file name when a file has none), read once.
     * @returns {Promise<Array<{name: string, file: string, title: string}>>}
     */
    async function list() {
      const out = [];
      for (const name of names().filter((n) => country.idsShown(n))) {
        if (!titles.has(name)) titles.set(name, titleOf(await D.assets.loadText(name)) || fileOf(name));
        out.push({ name, file: fileOf(name), title: titles.get(name) });
      }
      return out;
    }
    /**
     * One IDS file as the tool takes a picked file: its file name and its bytes. @param {string} name an asset name from list()
     * @returns {Promise<{name: string, title: string, text: string, bytes: Uint8Array}>}
     */
    async function load(name) {
      if (!names().includes(name)) throw new Error('Unknown IDS file: ' + name);
      const text = await D.assets.loadText(name);
      return { name: fileOf(name), title: titleOf(text) || fileOf(name), text, bytes: new TextEncoder().encode(text) };
    }
    return { PREFIX, list, load, titleOf, elsewhere };
  });
})();
