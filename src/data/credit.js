// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Whom to credit for a dataset, and under which licence (P-2474): what the source's terms ask to be said wherever its data are used.
 * It stands in the source (`attribution`, `license`: api/files, api/runner) or, for a raster, with its files; what is made from a
 * dataset inherits it (data/datasets createEmpty), so that it follows into exported tables, map pictures and documents.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/credit', [], () => {
    /** Where the licences the presets name are written, by their name. @type {Record<string, string>} */
    const TEXTS = {
      'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/', 'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/', 'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
    };
    const text = (/** @type {any} */ v) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim();
    /**
     * A dataset's credit, or null when its source asks for none.
     * @param {any} meta @returns {{attribution: string, license: string, url: string}|null}
     */
    function of(meta) {
      const from = [meta && meta.kind === 'raster' ? meta.raster : null, meta && meta.source].find((x) => x && text(x.attribution));
      if (!from) return null;
      const lic = from.license; const license = text(lic && typeof lic === 'object' ? lic.name : lic);
      const url = text(lic && typeof lic === 'object' ? lic.url : '');
      return { attribution: text(from.attribution), license, url: /^https?:\/\//i.test(url) ? url : TEXTS[license] || '' };
    }
    /** A credit as one line, '' without one. @param {{attribution: string, license: string}|null} c */
    const words = (c) => (c ? c.attribution + (c.license ? ` (${c.license})` : '') : '');
    /** A dataset's credit as one line, '' without one. @param {any} meta */
    const line = (meta) => words(of(meta));
    /** The credits of several datasets, each line once. @param {any[]} metas @returns {string[]} */
    const lines = (metas) => Array.from(new Set(metas.map(line).filter(Boolean)));
    /**
     * The source of a dataset made from others, with their credit: the ids of datasets in it say which. One with a credit of its own,
     * or made from none that has one, is given back as it is. @param {any} source @param {(id: string) => Promise<any>} get
     */
    async function inherit(source, get) {
      if (!source || typeof source !== 'object' || source.attribution) return source;
      const ids = Array.from(new Set(JSON.stringify(source).match(/\bds_[a-z0-9]{8,}\b/g) || [])).slice(0, 20);
      const found = new Map();
      for (const id of ids) {
        const meta = await get(id).catch(() => null);
        // A raster's own credit may be a name written in the file, which the sharing review looks for in rasters only: it goes on when a licence stands with it.
        const c = of(meta && meta.source && meta.source.attribution ? { source: meta.source } : meta && meta.raster && !meta.raster.license ? null : meta);
        if (c) found.set(words(c), c);
      }
      const all = Array.from(found.values());
      if (!all.length) return source;
      const same = new Set(all.map((c) => c.license)).size === 1;
      // Under different licences each says its own.
      return Object.assign({}, source, { attribution: (same ? all.map((c) => c.attribution) : all.map(words)).join('; ') }, same && all[0].license ? { license: all[0].license } : {});
    }
    return { TEXTS, of, words, line, lines, inherit };
  });
})();
