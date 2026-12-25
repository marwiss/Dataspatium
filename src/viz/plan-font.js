// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The plan map's own typeface (B-123.1): Liberation Sans (SIL OFL 1.1), metrically the same as Arial and Helvetica, the type of
 * Swedish plan maps. The plan view, the list of provisions, the plan sheet in SVG and the PDF all set the designations in it, so a
 * designation is equally wide on the screen and on the paper. The faces are pdf.js's own (vendor/pdfjs/standard_fonts, with
 * their licence), loaded once through the FontFace API when a plan map is first drawn; the PDF embeds the same faces (viz/pdfa).
 * The family comes from the token --dm-plan-font, with Arial and Helvetica after it for an SVG opened where it is not installed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-font', [], () => {
    /** The face's name as the page and the PDF know it. */
    const NAME = 'Liberation Sans';
    /** The four faces: [weight, style, the asset]. */
    const FACES = [
      ['normal', 'normal', 'pdfjs/standard_fonts/LiberationSans-Regular.ttf'],
      ['bold', 'normal', 'pdfjs/standard_fonts/LiberationSans-Bold.ttf'],
      ['normal', 'italic', 'pdfjs/standard_fonts/LiberationSans-Italic.ttf'],
      ['bold', 'italic', 'pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf'],
    ];
    const FALLBACK = `"${NAME}", Arial, Helvetica, sans-serif`;
    /** The family list of the plan map's text, from the token. @returns {string} */
    function family() {
      try {
        const v = typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue('--dm-plan-font').trim() : '';
        return v || FALLBACK;
      } catch (_e) { return FALLBACK; }
    }
    let loading = null;
    /**
     * Load the faces once (the first plan map); resolves true when they are usable. A failure is logged and the fallback stays.
     * @returns {Promise<boolean>}
     */
    function load() {
      if (loading) return loading;
      if (typeof FontFace !== 'function' || typeof document === 'undefined' || !document.fonts) return (loading = Promise.resolve(false));
      loading = Promise.all(FACES.map(async ([weight, style, asset]) => {
        try {
          const face = new FontFace(NAME, /** @type {ArrayBuffer} */ (await D.assets.load(asset)), { weight, style, display: 'swap' });
          document.fonts.add(await face.load());
          return true;
        } catch (err) { D.log('plan-font', 'could not load', asset, err); return false; }
      })).then((ok) => ok.every(Boolean));
      return loading;
    }
    let measurer = null;
    /** A text's width on the paper (mm). @param {string} s @param {number} size points @param {boolean} [bold] */
    function widthOf(s, size, bold = false) {
      measurer = measurer || /** @type {any} */ (document.createElement('canvas')).getContext('2d');
      // Measured large and scaled down: a canvas rounds fonts of a few pixels.
      measurer.font = `${bold ? 'bold ' : ''}100px ${family()}`;
      return (measurer.measureText(s).width / 100) * size * 25.4 / 72;
    }
    return { NAME, family, load, widthOf };
  });
})();
