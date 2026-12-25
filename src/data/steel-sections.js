// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The ready sizes of the common steel sections (P-77): IPE, HEA, HEB, UPE, angles (L), and the square and rectangular tubes, hot
 * finished (VKR) and cold formed (KKR), in millimetres. The dimensions are taken from the open Steel Section Database,
 * https://github.com/ulmewix/Steel_Section_Database, commit 524172a3fff6a2c4da03f56a577402aa3a88876a, whose tables are nominal and
 * no claim that a size is in a standard or on sale. The tables below are the project's data, arranged anew, under its licence:
 *
 * MIT License
 *
 * Copyright (c) 2026 Adam Koudelka
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/steel-sections', [], () => {
    /**
     * Rolled: name, height, width, web, flange, root radius. Angles: the legs: thickness/root radius … Tubes: the sides: thicknesses …
     * @type {Record<string, string>}
     */
    const TABLES = {
      IPE: '80 80 46 3.8 5.2 5; 100 100 55 4.1 5.7 7; 120 120 64 4.4 6.3 7; 140 140 73 4.7 6.9 7; 160 160 82 5 7.4 9; 180 180 91 5.3 8 9; ' +
        '200 200 100 5.6 8.5 12; 220 220 110 5.9 9.2 12; 240 240 120 6.2 9.8 15; 270 270 135 6.6 10.2 15; 300 300 150 7.1 10.7 15; ' +
        '330 330 160 7.5 11.5 18; 360 360 170 8 12.7 18; 400 400 180 8.6 13.5 21; 450 450 190 9.4 14.6 21; 500 500 200 10.2 16 21; ' +
        '550 550 210 11.1 17.2 24; 600 600 220 12 19 24',
      HEA: '100 96 100 5 8 12; 120 114 120 5 8 12; 140 133 140 5.5 8.5 12; 160 152 160 6 9 15; 180 171 180 6 9.5 15; ' +
        '200 190 200 6.5 10 18; 220 210 220 7 11 18; 240 230 240 7.5 12 21; 260 250 260 7.5 12.5 24; 280 270 280 8 13 24; ' +
        '300 290 300 8.5 14 27; 320 310 300 9 15.5 27; 340 330 300 9.5 16.5 27; 360 350 300 10 17.5 27; 400 390 300 11 19 27; ' +
        '450 440 300 11.5 21 27; 500 490 300 12 23 27; 550 540 300 12.5 24 27; 600 590 300 13 25 27; 650 640 300 13.5 26 27; ' +
        '700 690 300 14.5 27 27; 800 790 300 15 28 30; 900 890 300 16 30 30; 1000 990 300 16.5 31 30',
      HEB: '100 100 100 6 10 12; 120 120 120 6.5 11 12; 140 140 140 7 12 12; 160 160 160 8 13 15; 180 180 180 8.5 14 15; ' +
        '200 200 200 9 15 18; 220 220 220 9.5 16 18; 240 240 240 10 17 21; 260 260 260 10 17.5 24; 280 280 280 10.5 18 24; ' +
        '300 300 300 11 19 27; 320 320 300 11.5 20.5 27; 340 340 300 12 21.5 27; 360 360 300 12.5 22.5 27; 400 400 300 13.5 24 27; ' +
        '450 450 300 14 26 27; 500 500 300 14.5 28 27; 550 550 300 15 29 27; 600 600 300 15.5 30 27; 650 650 300 16 31 27; ' +
        '700 700 300 17 32 27; 800 800 300 17.5 33 30; 900 900 300 18.5 35 30; 1000 1000 300 19 36 30',
      UPE: '80 80 50 4 7 10; 100 100 55 4.5 7.5 10; 120 120 60 5 8 12; 140 140 65 5 9 12; 160 160 70 5.5 9.5 12; 180 180 75 5.5 10.5 12; ' +
        '200 200 80 6 11 13; 220 220 85 6.5 12 13; 240 240 90 7 12.5 15; 270 270 95 7.5 13.5 15; 300 300 100 9.5 15 15; ' +
        '330 330 105 11 16 18; 360 360 110 12 17 18; 400 400 115 13.5 18 18',
      L: '40x40: 4/6 5/6; 45x45: 5/7; 50x30: 4/5 5/5; 50x50: 5/7 6/7 8/7; 55x55: 6/8; 60x30: 5/5 7/5; 60x40: 5/6 6/6 7/6; ' +
        '60x60: 6/8 8/8 10/8; 65x65: 7/9; 70x50: 6/7; 70x70: 7/9 9/9; 75x50: 6/7 7/7; 75x75: 8/9; 80x40: 6/7 8/7; ' +
        '80x80: 8/10 10/10 12/10; 90x60: 6/7 8/7; 90x90: 9/11; 100x50: 6/8 8/8 10/8; 100x65: 7/10 9/10 11/10; 100x75: 9/10; ' +
        '100x100: 10/12 12/12 14/12; 110x110: 10/13; 120x80: 8/11 10/11 12/11; 120x120: 10/13 12/13 15/13; 130x65: 8/11 10/11 12/11; ' +
        '130x130: 12/14; 140x140: 13/15 15/15; 150x75: 9/12 11/10.5; 150x100: 10/12 12/12 14/12; 150x150: 14/16 16/16; ' +
        '160x80: 10/13 12/13 14/13; 160x160: 15/17 17/17 20/17; 180x180: 16/18 18/18 20/18; 200x100: 10/15 12/15 14/15 16/15; ' +
        '200x200: 16/18 18/18 20/18 22/18 24/18 26/18',
      VKR: '40x40: 2.6 2.9 3 3.2 3.6 4 4.5 5 5.6 6.3 7.1; 50x30: 2.6 2.9 3.2 3.6 4 4.5 5 5.6 6.3 7.1; ' +
        '50x50: 2.6 2.9 3 3.2 3.6 4 4.5 5 5.6 6.3 7.1 8; 60x40: 2.6 2.9 3 3.2 3.6 4 4.5 5 5.6 6.3 7.1 8; ' +
        '60x60: 2.6 2.9 3 3.2 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5; 70x40: 2.9 3.2 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10; ' +
        '70x50: 2.9 3.2 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5; 70x70: 3 3.2 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5; ' +
        '80x40: 2.9 3.2 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10; 80x50: 3.2 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5; ' +
        '80x60: 3.2 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5; 80x80: 3.2 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5; ' +
        '90x50: 3.2 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5; 90x90: 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5; ' +
        '100x50: 3 3.2 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5; 100x60: 3.2 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5; ' +
        '100x80: 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5; 100x100: 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5 14.2; ' +
        '110x60: 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5; 110x110: 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5 14.2; ' +
        '120x60: 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5; 120x80: 3.6 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5 14.2; ' +
        '120x120: 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5 14.2 16; 130x130: 5 5.6 6.3 7.1 8 8.8 10 11 12.5 14.2 16; ' +
        '140x70: 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5 14.2; 140x80: 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5 14.2; ' +
        '140x140: 5 5.6 6.3 7.1 8 8.8 10 11 12.5 14.2 16 17.5; 150x50: 4 4.5 5 5.6 6.3 7.1 8 8.8 10; ' +
        '150x100: 4 4.5 5 5.6 6.3 7.1 8 8.8 10 12 12.5 14.2 16; 150x150: 5 5.6 6.3 7.1 8 8.8 10 11 12.5 14.2 16 17.5; ' +
        '160x80: 4 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12 12.5 14.2 16; 160x90: 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5 14.2 16; ' +
        '160x160: 5 5.6 6.3 7.1 8 8.8 10 11 12.5 14.2 16 17.5; 180x60: 4.5 5 5.6 6.3 7.1; 180x80: 4.5 5 5.6 6.3 7.1 8 8.8 10 11 12.5; ' +
        '180x100: 4 5 5.6 6.3 7.1 8 8.8 10 11 12.5 14.2 16 17.5; 180x180: 5 6.3 7.1 8 8.8 10 11 12.5 14.2 16; ' +
        '200x100: 4 5 6.3 7.1 8 8.8 10 11 12.5 14.2 16 17.5; 200x120: 5 6.3 7.1 8 8.8 10 11 12.5 14.2 16 17.5; ' +
        '200x150: 5 6.3 7.1 8 8.8 10 11 12.5 14.2 16; 200x200: 5 5.6 6.3 7.1 8 8.8 10 11 12.5 14.2 16; ' +
        '220x120: 6.3 7.1 8 8.8 10 11 12.5 14.2 16 17.5; 220x220: 6.3 7.1 8 8.8 10 11 12.5 14.2 16; ' +
        '250x100: 5 6.3 7.1 8 8.8 10 11 12.5 14.2 16; 250x150: 5 6.3 7.1 8 8.8 10 11 12.5 14.2 16; ' +
        '250x250: 5 5.6 6.3 7.1 8 8.8 10 11 12.5 14.2 16 17.5; 260x140: 6.3 7.1 8 8.8 10 11 12.5 14.2 16; ' +
        '260x180: 6.3 7.1 8 10 11 12.5 14.2 16; 260x260: 6.3 7.1 8 8.8 10 11 12.5 14.2 16 17.5; ' +
        '280x250: 6.3 7.1 8 8.8 10 11 12.5 14.2 16; 300x100: 6.3 7.1 8 8.8 10 11 12.5 14.2 16; ' +
        '300x150: 7.1 8 8.8 10 11 12.5 14.2 16 17.5; 300x200: 6.3 7.1 8 8.8 10 11 12.5 14.2 16 17.5; ' +
        '300x250: 6.3 7.1 8 8.8 10 12.5 14.2 16; 300x300: 6.3 7.1 8 8.8 10 11 12.5 14.2 16; 350x150: 6.3 7.1 8 8.8 10 12.5 14.2 16; ' +
        '350x250: 6.3 7.1 8 8.8 10 11 12.5 14.2 16; 350x300: 6.3 7.1 8 8.8 10 11 12.5 14.2 16; ' +
        '350x350: 6.3 7.1 8 8.8 10 11 12.5 14.2 16; 400x120: 6.3 7.1 8 8.8 10 12.5 14.2 16; 400x150: 6.3 7.1 8 8.8 10 12.5 14.2 16; ' +
        '400x200: 6.3 7.1 8 8.8 10 11 12.5 14.2 16; 400x300: 6.3 7.1 8 8.8 10 12.5 14.2 16; ' +
        '400x400: 6.3 7.1 8 8.8 10 11 12.5 14.2 16 20; 440x350: 6.3 7.1 8 8.8 10 11 12.5 14.2 16; ' +
        '450x250: 6.3 7.1 8 8.8 10 11 12.5 14.2 16; 500x200: 6.3 7.1 8 8.8 10 11 12.5 14.2 16; ' +
        '500x300: 6.3 7.1 8 8.8 10 11 12.5 14.2 16 20',
      KKR: '15x15: 2; 20x10: 2; 20x20: 1.5 2 3; 25x15: 1.5; 25x25: 1.5 2 2.5 3; 30x10: 2; 30x15: 1.5 2; 30x20: 1.5 2 3; 30x25: 2; ' +
        '30x30: 1.5 2 2.5 3; 35x15: 2; 35x20: 1.5 2; 35x25: 2; 35x35: 2 3; 40x10: 2; 40x20: 1.5 2 2.5 3; 40x25: 2; 40x30: 2 3; ' +
        '40x35: 2; 40x40: 2 2.5 3 4; 45x25: 2; 45x45: 2 3 4; 50x20: 1.5 2 3; 50x25: 2 3; 50x30: 1.5 2 2.5 3 4; 50x35: 2 3; 50x40: 2 3; ' +
        '50x50: 2 2.5 3 4 5; 60x20: 2 3; 60x30: 2 2.5 3 4; 60x40: 2 2.5 3 4 5; 60x50: 3; 60x60: 2 2.5 3 4 5 6 6.3; 70x30: 2 3; ' +
        '70x35: 2 3; 70x40: 2 3 4; 70x50: 2 2.5 3 4 5; 70x70: 2 2.5 3 4 5 6 6.3; 80x20: 2; 80x30: 2 3; 80x35: 2 3; ' +
        '80x40: 2 2.5 3 4 5 6; 80x50: 2 3 4 5; 80x60: 2 2.5 3 4 5 6; 80x80: 2 3 4 5 6 6.3 8; 90x40: 3; 90x50: 2 2.5 3 4 5; ' +
        '90x90: 3 4 5 6 6.3 8; 100x30: 2; 100x40: 2.5 3 4 5; 100x50: 2 2.5 3 4 5 6 6.3; 100x60: 2.5 3 4 5 6 6.3; ' +
        '100x80: 2.5 3 4 5 6 6.3; 100x100: 3 4 5 6 6.3 8 10 12 12.5; 110x110: 4 5; 120x40: 3 4; 120x50: 4 5; ' +
        '120x60: 2 2.5 3 4 5 6 6.3 8; 120x80: 3 4 5 6 6.3 8; 120x100: 6 8; 120x120: 3 4 5 6 6.3 8 10 12 12.5; 140x40: 5; ' +
        '140x60: 3 4 5 6; 140x70: 3 4 5; 140x80: 3 4 5 6 6.3 8; 140x100: 5 8; 140x140: 3 4 5 6 6.3 8 10 12 12.5; 150x50: 3 4 5; ' +
        '150x100: 3 4 5 6 6.3 8 10 12 12.5; 150x150: 4 5 6 6.3 8 10 12 12.5 16; 160x80: 4 5 6 6.3 8 10 12 12.5; 160x90: 5 8; ' +
        '160x160: 4 5 6 6.3 8 10 12 12.5 16; 180x80: 3 4; 180x100: 4 5 6 6.3 8 10 12 12.5; 180x120: 5; ' +
        '180x180: 4 5 6 6.3 8 10 12 12.5 16; 200x80: 3 4 5 6 8; 200x100: 4 5 6 6.3 8 10 12 12.5; 200x120: 4 5 6 6.3 8 10 12 12.5; ' +
        '200x150: 5 6 8; 200x200: 4 5 6 6.3 8 10 12 12.5 16; 220x220: 5 6 6.3 8 10 12 12.5 16; 250x100: 5 6 8; ' +
        '250x150: 4 5 6 6.3 8 10 12 12.5 16; 250x250: 5 6 6.3 8 10 12 12.5 16; 260x180: 5 6.3 8 10 12 12.5 16; ' +
        '260x260: 6 6.3 8 10 12 12.5 16; 300x100: 6 6.3 8 10 12 12.5 16; 300x150: 6 6.3 8 10 12 12.5 16; ' +
        '300x200: 6 6.3 8 10 12 12.5 16; 300x300: 6 6.3 8 10 12 12.5 16; 350x250: 6 6.3 8 10 12 12.5 16; 350x350: 8 10 12 12.5 16; ' +
        '400x200: 8 12.5 16; 400x300: 8 10 12 12.5 16; 400x400: 10 12 12.5 16; 500x500: 12.5 16 20; 600x600: 12.5 16 20',
    };
    /** The profile of create_element and define_type each series is (IFC's own parameterized profiles). */
    const PROFILE = { IPE: 'i', HEA: 'i', HEB: 'i', UPE: 'u', L: 'l', VKR: 'rectangle_hollow', KKR: 'rectangle_hollow' };
    const SERIES = Object.keys(TABLES);
    /** @type {Map<string, {name: string, series: string, size: string, thickness: string, mm: number[]}>|null} */ let all = null;
    /** Every section by its name, read from the tables once. */
    function sections() {
      if (all) return all;
      all = new Map();
      for (const series of SERIES) {
        for (const row of TABLES[series].split('; ')) {
          if (!row.includes(':')) { const [size, h, b, tw, tf, r] = row.split(' '); const name = `${series} ${size}`; all.set(name, { name, series, size, thickness: '', mm: [h, b, tw, tf, r].map(Number) }); continue; }
          const [size, list] = row.split(': '); const [h, b] = size.split('x').map(Number);
          for (const one of list.split(' ')) { const [t, r] = one.split('/'); const name = `${series} ${size}x${t}`; all.set(name, { name, series, size, thickness: t, mm: [h, b, Number(t), 0, Number(r) || 0] }); }
        }
      }
      return all;
    }
    /** A section by its name (IPE 200, L 100x100x10, VKR 100x50x5), or null. @param {string} name */
    const find = (name) => sections().get(name) || null;
    /** The sizes of a series, in the order of the table. @param {string} series @returns {string[]} */
    const sizesOf = (series) => [...new Set([...sections().values()].filter((x) => x.series === series).map((x) => x.size))];
    /** The thicknesses a size comes in; none for a rolled section, whose size says it all. @param {string} series @param {string} size @returns {string[]} */
    const thicknessesOf = (series, size) => [...sections().values()].filter((x) => x.series === series && x.size === size && x.thickness).map((x) => x.thickness);
    /** The name of a size. @param {string} series @param {string} size @param {string} [thickness] */
    const nameOf = (series, size, thickness) => `${series} ${size}${thickness ? 'x' + thickness : ''}`;
    /**
     * A section as the profile of create_element's shape and of define_type, in metres, with every key: x the width, y the height. A
     * tube has its corners rounded outside and inside (core 1.61.0): 1.5 t and t when hot finished, and 2 t and t, 2.5 t and 1.5 t over
     * 6 mm, or 3 t and 2 t over 10 mm when cold formed (the database's rule for its series). An angle's legs end square, as the database
     * has no radius for them.
     * @param {string} name @returns {{profile: string, x: number, y: number, radius: null, wall: number, flange: number|null, fillet: number|null, section: string, outer_fillet?: number}|null}
     */
    function profileOf(name) {
      const s = find(name);
      if (!s) return null;
      const m = (v) => Math.round(v * 1e3) / 1e6; const [h, b, wall, flange, r] = s.mm;
      const out = { profile: PROFILE[s.series], x: m(b), y: m(h), radius: null, wall: m(wall), flange: flange ? m(flange) : null, fillet: r ? m(r) : null, section: s.name };
      if (out.profile !== 'rectangle_hollow') return out;
      const [outer, inner] = s.series === 'VKR' ? [1.5, 1] : wall <= 6 ? [2, 1] : wall <= 10 ? [2.5, 1.5] : [3, 2];
      return Object.assign(out, { fillet: m(inner * wall), outer_fillet: m(outer * wall) });
    }
    /** The radii of a profile's corners that may be given, by its kind: the inner one, a tube's outer one and that of the ends of an angle's legs. @type {Record<string, string[]>} */
    const CORNERS = { i: ['fillet'], u: ['fillet'], t: ['fillet'], l: ['fillet', 'edge_radius'], rectangle_hollow: ['fillet', 'outer_fillet'] };
    return { SERIES, PROFILE, sections, find, sizesOf, thicknessesOf, nameOf, profileOf, CORNERS };
  });
})();
