// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of viz/pdf-picture (P-1438): a PNG's rows, however each is written, come out as the same colours and the same transparency,
 * and what is not read is left to jsPDF.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = async () => { await D.loadGroup('pdf'); return D.require('viz/pdf-picture'); };
  const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  /** A PNG of 8 bits written here, its rows by each of the five filters in turn and its data in two parts. @param {(x: number, y: number) => number[]} at */
  async function pngOf(w, h, at, colour = 6) {
    const n = colour === 6 ? 4 : 3; const rows = new Uint8Array(h * (w * n + 1)); let to = 0; const v = (x, y, k) => (x < 0 || y < 0 ? 0 : at(x, y)[k]);
    for (let y = 0; y < h; y++) {
      const f = y % 5; rows[to++] = f;
      for (let x = 0; x < w; x++) for (let k = 0; k < n; k++) {
        const [a, b, c] = [v(x - 1, y, k), v(x, y - 1, k), v(x - 1, y - 1, k)]; const p = a + b - c; const [u, o, q] = [a, b, c].map((s) => Math.abs(p - s));
        rows[to++] = v(x, y, k) - [0, a, b, (a + b) >> 1, u <= o && u <= q ? a : o <= q ? b : c][f];
      }
    }
    const packed = await through(rows, new CompressionStream('deflate')); const cut = packed.length >> 1; const four = (x) => [x >>> 24, (x >>> 16) & 255, (x >>> 8) & 255, x & 255];
    const chunk = (type, data) => [...four(data.length), ...Array.from(type, (s) => s.charCodeAt(0)), ...data, 0, 0, 0, 0];
    return Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...chunk('IHDR', [...four(w), ...four(h), 8, colour, 0, 0, 0]), ...chunk('IDAT', packed.subarray(0, cut)), ...chunk('IDAT', packed.subarray(cut)), ...chunk('IEND', [])]);
  }
  /** The values of packed rows of which each is told by the one above it. */
  async function plain(text, line) {
    const rows = await through(Uint8Array.from(text, (c) => c.charCodeAt(0)), new DecompressionStream('deflate')); const out = [];
    for (let i = 0; i < rows.length; i += line + 1) for (let k = 0; k < line; k++) out.push((rows[i + 1 + k] + (i ? out[out.length - line] : 0)) & 255);
    return out;
  }

  test('pdf picture P-1438: the rows of a PNG are the same colours and transparency in the PDF, whatever way each is written', async (assert) => {
    const pictures = await load(); const [w, h] = [37, 53]; const at = (x, y) => [(x * 7 + y * 3) % 256, (x * y) % 256, (250 + x) % 256, x < 20 ? 255 : (y * 5) % 256];
    const got = await pictures.prepare(await pngOf(w, h, at)); const all = Array.from({ length: w * h }, (_v, i) => at(i % w, Math.floor(i / w)));
    assert.deepEqual([got.width, got.height, got.predictor], [w, h, 15]); assert.deepEqual(await plain(got.data, w * 3), all.flatMap((p) => p.slice(0, 3))); assert.deepEqual(await plain(got.sMask, w), all.map((p) => p[3]));
    const whole = await pictures.prepare(await pngOf(w, h, (x, y) => at(x, y).slice(0, 3).concat(255))); assert.ok(!('sMask' in whole), 'none when nothing is seen through'); assert.deepEqual(await plain(whole.data, w * 3), all.flatMap((p) => p.slice(0, 3)));
    // Without transparency a PNG's own packed rows go in.
    const own = await pngOf(w, h, at, 3 - 1); const asIs = await pictures.prepare(own); const packed = pictures.headOf(own).rows; assert.equal(asIs.data.length, packed.reduce((n, b) => n + b.length, 0));
    return 'ok';
  });

  test('pdf picture P-1438: a picture of few colours, a broken one and no picture are left to jsPDF', async (assert) => {
    const pictures = await load(); const good = await pngOf(8, 8, (x, y) => [x, y, 0, 9]); const few = good.slice(); few[25] = 3; const woven = good.slice(); woven[28] = 1;
    // The transform's data ends early: half of the packed rows are gone.
    const parts = pictures.headOf(good).rows; const from = parts[1].byteOffset - 8; const short = Uint8Array.from([...good.subarray(0, from), ...good.subarray(good.length - 12)]);
    assert.deepEqual([await pictures.prepare(few), await pictures.prepare(woven), await pictures.prepare(short), await pictures.prepare(good.subarray(0, 60)), await pictures.prepare(new Uint8Array(100))], [null, null, null, null, null]);
    return 'ok';
  });

  test('pdf picture P-1438: jsPDF draws a picture made ready once, with its transparency, in a document made before the first', async (assert) => {
    const pictures = await load(); await D.require('docgen/builders-office').ensurePdf(); delete globalThis.jspdf.jsPDF.API.processDMPICTURE; const doc = await D.require('viz/pdfa').create({ unit: 'pt', format: 'a4' });
    const png = await pngOf(30, 20, (x, y) => [x * 8, y * 12, 100, 128]); const put = await pictures.drawer(doc, png); put(10, 10, 60, 40); put(10, 60, 60, 40); (await pictures.drawer(doc, await pngOf(30, 20, (x, y) => [x, y, 1], 2)))(10, 120, 60, 40);
    const text = new TextDecoder('latin1').decode(await (await D.require('viz/pdfa').finish(doc, { title: 'Prov' })).arrayBuffer());
    assert.equal((text.match(/\/Subtype \/Image\b/g) || []).length, 3, 'two pictures and one transparency'); assert.equal((text.match(/\/SMask \d+ 0 R/g) || []).length, 1); assert.ok(text.includes('/Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns 30') && text.includes('/Predictor 15 /Colors 1 /BitsPerComponent 8 /Columns 30'));
    assert.ok(text.includes('<pdfaid:part>'), 'still an archive\'s file');
    return 'ok';
  });
})();
