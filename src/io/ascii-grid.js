// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Height grids written as text (ESRI ASCII Grid: a head of ncols, nrows, the lower left corner, the cell size and the value of
 * nothing, then the rows from the north) become GeoTIFF files of one band of floats, so that everything that reads a height raster
 * reads them: the map, the measurements, the checks and the plan in 3D (P-2605). The text is read in a worker, a part at a time. A
 * .prj of the same name beside the grid gives its coordinate system; without one the raster's rule for unnamed systems holds
 * (data/raster crsOf). io/import-pipeline asks here before a file's name decides, since .asc and .txt say little.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/ascii-grid', ['data/geo'], (geo) => {
    const EXT = /\.(asc|agr|grd|txt)$/i;
    /** The most cells of one grid: 256 MB of floats. */
    const limits = { cells: 64e6 };
    /** The systems that came beside a grid, by the grid. @type {WeakMap<File, File>} */
    const systems = new WeakMap();
    const pathOf = (f) => String(/** @type {any} */ (f).dmPath || /** @type {any} */ (f).webkitRelativePath || f.name).toLowerCase();

    /** Each grid gets the .prj of the same name and folder beside it, which is no file of its own any more. @param {File[]} files @returns {File[]} */
    function bundle(files) {
      const grids = new Map();
      for (const f of files) if (/\.(asc|agr|grd)$/i.test(f.name)) grids.set(pathOf(f).replace(EXT, ''), f);
      if (!grids.size) return files;
      return files.filter((f) => {
        const grid = /\.prj$/i.test(f.name) ? grids.get(pathOf(f).slice(0, -4)) : null;
        if (grid) systems.set(grid, f);
        return !grid;
      });
    }

    /** Whether a file starts as a height grid does. @param {Blob} file @returns {Promise<boolean>} */
    async function sniff(file) {
      const head = new TextDecoder('latin1').decode(await file.slice(0, 1024).arrayBuffer()).replace(/^\u00ef\u00bb\u00bf/, '');
      return /^\s*(ncols|nrows)\s+\d+\s+(ncols|nrows)\s+\d+\s+[xy]ll(corner|center)\s/i.test(head);
    }

    /** The worker: the text of `file` as a GeoTIFF, or the code of what is wrong with it. */
    function dataspatiumAsciiGrid() {
      const scope = /** @type {any} */ (self);
      const NONE = -9999; const ROWS = 64;
      const fail = (code, more) => Object.assign(new Error(code), { code }, more || {});
      async function read(file, most, system) {
        const head = {}; let key = ''; let out = null; let n = 0; let total = 0; let nodata = NONE; let grid = null; let rest = '';
        const start = () => {
          const nx = head.ncols; const ny = head.nrows; const dx = head.cellsize || head.dx; const dy = head.cellsize || head.dy;
          const x = head.xllcorner !== undefined ? head.xllcorner : head.xllcenter - dx / 2; const y = head.yllcorner !== undefined ? head.yllcorner : head.yllcenter - dy / 2;
          if (!(nx > 0 && ny > 0 && Number.isInteger(nx) && Number.isInteger(ny) && dx > 0 && dy > 0 && Number.isFinite(x) && Number.isFinite(y))) throw fail('head');
          total = nx * ny;
          if (total > most) throw fail('big', { n: total });
          if (Number.isFinite(head.nodata_value)) nodata = head.nodata_value;
          grid = tiff(nx, ny, x, y + ny * dy, dx, dy, system);
          out = grid.values;
        };
        const take = (word) => {
          if (key) { head[key] = Number(word.replace(',', '.')); key = ''; return; }
          if (!out) { if (/^[a-z]/i.test(word) && !/^nan$/i.test(word)) { key = word.toLowerCase(); return; } start(); }
          if (n >= total) { n++; return; }
          let v = Number(word);
          if (Number.isNaN(v)) { v = Number(word.replace(',', '.')); if (Number.isNaN(v)) { if (!/^([+-]?nan|\*)$/i.test(word)) throw fail('value', { value: word.slice(0, 40), row: Math.floor(n / head.ncols) + 1 }); v = nodata; } }
          out[n++] = v === nodata || !Number.isFinite(v) ? NONE : v;
        };
        const reader = file.stream().getReader(); const decoder = new TextDecoder('latin1');
        for (let first = true; ;) {
          const part = await reader.read();
          let text = rest + (part.done ? '' : decoder.decode(part.value));
          if (first) { text = text.replace(/^\u00ef\u00bb\u00bf/, ''); first = false; }
          const words = text.split(/\s+/);
          rest = part.done ? '' : /** @type {string} */ (words.pop());
          for (const word of words) if (word) take(word);
          if (part.done) break;
        }
        if (!out) throw fail('head');
        if (n !== total) throw fail('count', { n, total });
        return grid.bytes;
      }
      /** The head of a GeoTIFF of one band of floats in strips, with room for its values. */
      function tiff(nx, ny, west, north, dx, dy, system) {
        const strips = Math.ceil(ny / ROWS); const ascii = (s) => Array.from(s + '\0', (c) => c.charCodeAt(0) & 255);
        const keys = !system ? null : system.code ? [1, 1, 0, 3, 1024, 0, 1, system.degrees ? 2 : 1, 1025, 0, 1, 1, system.degrees ? 2048 : 3072, 0, 1, system.code]
          : [1, 1, 0, 3, 1024, 0, 1, system.degrees ? 2 : 1, 1025, 0, 1, 1, 1026, 34737, system.name.length + 1, 0];
        const row = nx * 4; const list = [
          [256, 4, [nx]], [257, 4, [ny]], [258, 3, [32]], [259, 3, [1]], [262, 3, [1]], [273, 4, new Array(strips).fill(0)], [277, 3, [1]], [278, 4, [ROWS]],
          [279, 4, Array.from({ length: strips }, (_x, i) => row * Math.min(ROWS, ny - i * ROWS))], [339, 3, [3]], [33550, 12, [dx, dy, 0]], [33922, 12, [0, 0, 0, west, north, 0]],
          keys ? [34735, 3, keys] : null, keys && !system.code ? [34737, 2, ascii(system.name + '|')] : null, [42113, 2, ascii(String(NONE))],
        ].filter(Boolean);
        const size = { 2: 1, 3: 2, 4: 4, 12: 8 };
        let at = 8 + 2 + list.length * 12 + 4;
        for (const tag of list) { const bytes = tag[2].length * size[tag[1]]; tag.push(bytes > 4 ? (at = Math.ceil(at / 8) * 8) : 0); if (bytes > 4) at += bytes; }
        const data = Math.ceil(at / 8) * 8;
        list[5][2] = list[5][2].map((_x, i) => data + i * ROWS * row);
        const buffer = new ArrayBuffer(data + nx * ny * 4); const view = new DataView(buffer);
        view.setUint16(0, 0x4949); view.setUint16(2, 42, true); view.setUint32(4, 8, true); view.setUint16(8, list.length, true);
        list.forEach(([tag, type, values, far], i) => {
          const entry = 10 + i * 12; const to = far || entry + 8;
          view.setUint16(entry, tag, true); view.setUint16(entry + 2, type, true); view.setUint32(entry + 4, values.length, true);
          if (far) view.setUint32(entry + 8, far, true);
          values.forEach((v, k) => { if (type === 2) view.setUint8(to + k, v); else if (type === 3) view.setUint16(to + k * 2, v, true); else if (type === 4) view.setUint32(to + k * 4, v, true); else view.setFloat64(to + k * 8, v, true); });
        });
        return { bytes: buffer, values: new Float32Array(buffer, data) };
      }
      scope.onmessage = (/** @type {any} */ ev) => {
        read(ev.data.file, ev.data.most, ev.data.system).then((bytes) => scope.postMessage({ ok: true, bytes }, [bytes]),
          (err) => scope.postMessage({ ok: false, code: err.code || 'read', message: String((err && err.message) || err), n: err.n, total: err.total, value: err.value, row: err.row }));
      };
    }

    /** The system of the .prj beside a grid: its code when the app knows it, else its name. @param {File} file */
    async function systemOf(file) {
      const prj = systems.get(file);
      const m = prj ? /^\s*(PROJCS|GEOGCS|PROJCRS|GEOGCRS)\s*\[\s*"([^"]+)"/i.exec(await prj.text()) : null;
      if (!m) return null;
      return { code: geo.crsCode(m[2]), name: m[2].replace(/[^\x20-\x7e]/g, '?'), degrees: /^GEOG/i.test(m[1]) };
    }

    /**
     * A height grid as the GeoTIFF the raster importer reads, under its own name with .tif. Throws in words what is wrong with it.
     * @param {File} file @returns {Promise<File>}
     */
    async function convert(file) {
      const system = await systemOf(file);
      const worker = D.workers.create({ namespace: 'ascii-grid', source: D.workers.functionSource(dataspatiumAsciiGrid), name: 'ascii-grid', net: 'none' });
      const got = await new Promise((resolve, reject) => {
        worker.onmessage = (ev) => { if (ev.data && ev.data.ok !== undefined) resolve(ev.data); };
        worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'worker')));
        worker.postMessage({ file, most: limits.cells, system });
      }).finally(() => worker.terminate());
      if (!got.ok) {
        const n = D.require('ui/i18n').formatNumber;
        throw Object.assign(new Error(D.t('asciigrid.err.' + got.code, { name: file.name, message: got.message, value: got.value, row: n(got.row || 0), n: n(got.n || 0), total: n(got.total || 0), max: n(limits.cells) })), { code: 'grid-' + got.code });
      }
      const name = (file.name || D.t('datasets.default.name')).replace(EXT, '') + '.tif';
      const out = new File([got.bytes], name, { type: 'image/tiff', lastModified: file.lastModified });
      const path = /** @type {any} */ (file).webkitRelativePath || /** @type {any} */ (file).dmPath;
      if (path) /** @type {any} */ (out).dmPath = path.replace(/[^/]*$/, '') + name;
      return out;
    }
    return { EXT, limits, bundle, sniff, convert };
  });
})();
