// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A made-up older plan's map sheet, drawn by the tests: a block of flats and a street in a plan area of 200 × 150 m, on paper at
 * 1:1000 read at DPI, turned by 2 degrees. The boundary is drawn 3 m outside the area, as many older town plans have it. `at` tells
 * where a point of the area (metres from its south-west corner) is on the sheet, so that a test knows the answer.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/plan-sheet', ['data/geo'], (geo) => {
    /** The area's south-west corner in SWEREF 99 TM, a pixel on the ground in metres, and the sheet's size. */
    const E = 512000; const N = 6571000; const PIXEL = 0.25; const DPI = 0.0254 / (PIXEL / 1000); const WIDTH = 1040; const HEIGHT = 800;
    const TURN = 2 * Math.PI / 180;
    /** @param {number} e @param {number} n metres from the corner @returns {[number, number]} pixels from the sheet's upper left corner */
    const at = (e, n) => { const x = (e - 100) / PIXEL; const y = (n - 75) / PIXEL; return [WIDTH / 2 + x * Math.cos(TURN) + y * Math.sin(TURN), HEIGHT / 2 + x * Math.sin(TURN) - y * Math.cos(TURN)]; };
    const en = (e, n) => [E + e, N + n];
    const lonLat = (e, n) => /** @type {any} */ (geo.toWgs84({ type: 'Point', coordinates: en(e, n) }, 'EPSG:3006')).coordinates;
    const ring = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
    function canvas() {
      const c = document.createElement('canvas'); c.width = WIDTH; c.height = HEIGHT; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
      const area = (r, fill, stroke, width) => { g.beginPath(); r.forEach(([e, n], i) => { const p = at(e, n); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); } };
      const word = (s, e, n, size) => { const p = at(e, n); g.fillStyle = 'rgb(20, 20, 20)'; g.font = `${size}px sans-serif`; g.fillText(s, p[0], p[1]); };
      g.fillStyle = 'rgb(246, 240, 222)'; g.fillRect(0, 0, WIDTH, HEIGHT);
      area(ring(0, 0, 120, 150), 'rgb(222, 184, 120)', 'rgb(20, 20, 20)', 2); area(ring(120, 0, 200, 150), 'rgb(250, 250, 250)', 'rgb(20, 20, 20)', 2);
      // One patch in a colour of its own: where it lands tells that the sheet lies right.
      area(ring(30, 30, 60, 50), 'rgb(200, 30, 30)', 'rgb(20, 20, 20)', 2);
      area(ring(-3, -3, 203, 153), '', 'rgb(20, 20, 20)', 4);
      word('B II', 75, 90, 40); word('STORGATAN', 135, 75, 26); word('Stadsplan för kvarteret Provet', 0, 160, 24); word('Skala 1:1000', 130, 160, 20);
      return c;
    }
    /** The sheet as a PNG file. @param {string} [name] @returns {Promise<File>} */
    async function file(name = 'stadsplan.png') {
      const blob = /** @type {Blob} */ (await new Promise((resolve) => canvas().toBlob(resolve, 'image/png')));
      return new File([blob], name, { type: 'image/png' });
    }
    /** The property boundaries of today as GeoJSON: the two properties and the building. */
    function base() {
      const feature = (namn, ...r) => ({ type: 'Feature', properties: { namn }, geometry: { type: 'Polygon', coordinates: [ring(.../** @type {[number, number, number, number]} */ (r)).map(([e, n]) => lonLat(e, n))] } });
      return new File([JSON.stringify({ type: 'FeatureCollection', features: [feature('Provet 1', 0, 0, 120, 150), feature('Provet 2', 120, 0, 200, 150), feature('Byggnad', 30, 30, 60, 50)] })], 'fastigheter.geojson', { type: 'application/geo+json' });
    }
    /** Control points at places of the area. @param {number[][]} places */
    const pairs = (places) => places.map(([e, n]) => { const p = at(e, n); return { u: p[0], v: p[1], e: E + e, n: N + n }; });
    return { E, N, PIXEL, DPI, WIDTH, HEIGHT, at, en, lonLat, ring, canvas, file, base, pairs };
  });
})();
