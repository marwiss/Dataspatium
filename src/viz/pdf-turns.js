// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An SVG picture drawn in a PDF in turns (P-1750), so that the page can answer meanwhile: svg2pdf draws all that it is given at once,
 * which takes most of a second for a sheet of installations. The picture is given to it in slices, a large group as several groups with
 * the same clip and turn, and a long path as several paths of whole strokes. The order of what is painted stays the same.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/pdf-turns', [], () => {
    /** What a slice may weigh, an element without content weighing 1: about 15 ms. */
    const MOST = 60;
    /** The letters of a path that weigh as much as an element. */
    const LETTERS = 200;
    /** Of a group or a path that is one picture whatever it is made of: drawn in parts it would shine through itself or lose its mask. */
    const WHOLE = ['opacity', 'stroke-opacity', 'mask', 'filter', 'style', 'marker-start', 'marker-mid', 'marker-end'];
    /** @param {Element} el @param {number} [enough] where the count may end */
    function weigh(el, enough = MOST) {
      let sum = el.localName === 'text' ? 3 : 1;
      const d = el.getAttribute('d') || el.getAttribute('points'); if (d) sum += d.length / LETTERS;
      for (let c = el.firstElementChild; c && sum <= enough; c = c.nextElementSibling) sum += weigh(c, enough - sum);
      return sum;
    }
    const alone = (/** @type {Element} */ el) => !WHOLE.some((name) => el.hasAttribute(name));
    /** A long path of lines as paths of whole strokes; itself alone when it is filled or its strokes do not each say where they begin. @param {Element} el @returns {Element[]} */
    function strokes(el) {
      const d = el.getAttribute('d') || '';
      if (el.localName !== 'path' || el.getAttribute('fill') !== 'none' || !alone(el) || /m/.test(d)) return [el];
      const out = []; let held = '';
      const put = () => { const one = /** @type {Element} */ (el.cloneNode(false)); one.setAttribute('d', held); out.push(one); held = ''; };
      for (const part of d.split(/(?=M)/)) { if (held && held.length + part.length > MOST * LETTERS) put(); held += part; }
      if (held) put();
      return out.length ? out : [el];
    }
    /**
     * Elements in slices of at most MOST, as far as they can be parted; a group that is parted gives its content away.
     * @param {Element[]} nodes @returns {Generator<Element[]>}
     */
    function* slices(nodes) {
      /** @type {Element[]} */ let held = []; let sum = 0;
      for (const node of nodes) {
        const own = weigh(node);
        if (held.length && sum + own > MOST) { yield held; held = []; sum = 0; }
        if (own <= MOST) { held.push(node); sum += own; continue; }
        if (node.localName === 'g' && alone(node)) {
          for (const part of slices(Array.from(node.children))) { const shell = /** @type {Element} */ (node.cloneNode(false)); shell.removeAttribute('id'); shell.append(...part); yield [shell]; }
        } else for (const one of strokes(node)) yield [one];
      }
      if (held.length) yield held;
    }
    /**
     * Draw the nodes in the picture, slice by slice.
     * @param {Element} svg the picture, with its definitions and none of the nodes @param {Element[]} nodes
     * @param {() => Promise<any>} put draws what the picture holds just then @param {{due: () => boolean, rest: () => Promise<void>}} pace platform/turns.pace()
     */
    async function draw(svg, nodes, put, pace) {
      for (const part of slices(nodes)) {
        svg.append(...part);
        try { await put(); } finally { part.forEach((n) => n.remove()); }
        if (pace.due()) await pace.rest();
      }
    }
    /** Every definition of a picture put first in it, where each slice finds it. @param {Element} svg */
    function gather(svg) { svg.prepend(...Array.from(svg.querySelectorAll('defs'))); }
    return { draw, slices, gather };
  });
})();
