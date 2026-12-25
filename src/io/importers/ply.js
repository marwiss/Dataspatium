// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * PLY (the Stanford polygon format), ASCII and binary of either byte order, read by hand for io/importers/cloud: a header that names the
 * elements and their properties, then the elements' values. A file with faces is a mesh, one without is a point cloud. Of the
 * vertices are read x, y and z, the colour (red, green, blue), else the intensity, and the class (classification, as CloudCompare
 * writes LAS's), of the faces their corners. The values of a point cloud are read a few megabytes at a time.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/ply', [], () => {
    const SLICE_MS = 25;
    const CHUNK = 8 << 20;
    const TYPES = { char: 'i1', int8: 'i1', uchar: 'u1', uint8: 'u1', short: 'i2', int16: 'i2', ushort: 'u2', uint16: 'u2', int: 'i4', int32: 'i4', uint: 'u4', uint32: 'u4', float: 'f4', float32: 'f4', double: 'f8', float64: 'f8' };
    const GET = { i1: 'getInt8', u1: 'getUint8', i2: 'getInt16', u2: 'getUint16', i4: 'getInt32', u4: 'getUint32', f4: 'getFloat32', f8: 'getFloat64' };
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    const bad = (detail) => new Error(D.t('cloud.err.ply', { detail }));

    /** Whether bytes begin as PLY. @param {Uint8Array} b */
    const isPly = (b) => b.length >= 4 && b[0] === 0x70 && b[1] === 0x6c && b[2] === 0x79 && (b[3] === 10 || b[3] === 13);

    /** The header. @param {Blob} file */
    async function header(file) {
      const b = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
      const s = new TextDecoder('latin1').decode(b);
      const stop = /(?:^|[\r\n])end_header[ \t]*(\r\n|\n|\r)/.exec(s);
      if (!isPly(b) || !stop) throw bad(D.t('cloud.err.ply.header'));
      const h = { format: '', start: stop.index + stop[0].length, /** @type {any[]} */ elements: [] };
      for (const line of s.slice(0, stop.index).split(/\r\n|\n|\r/).slice(1)) {
        const w = line.trim().split(/\s+/);
        if (w[0] === 'format') h.format = w[1];
        else if (w[0] === 'element') h.elements.push({ name: w[1], count: Number(w[2]), props: [] });
        else if (w[0] === 'property' && h.elements.length) {
          const list = w[1] === 'list';
          const type = TYPES[list ? w[3] : w[1]]; const counter = list ? TYPES[w[2]] : null;
          if (!type || (list && !counter)) throw bad(D.t('cloud.err.ply.type', { line: line.trim().slice(0, 80) }));
          h.elements[h.elements.length - 1].props.push({ name: w[list ? 4 : 2], type, counter });
        }
      }
      if (!['ascii', 'binary_little_endian', 'binary_big_endian'].includes(h.format) || h.elements.some((e) => !(e.count >= 0))) throw bad(D.t('cloud.err.ply.header'));
      const vertex = h.elements.find((e) => e.name === 'vertex');
      if (!vertex || !['x', 'y', 'z'].every((n) => vertex.props.some((p) => p.name === n && !p.counter))) throw bad(D.t('cloud.err.ply.xyz'));
      const face = h.elements.find((e) => e.name === 'face');
      return Object.assign(h, { vertex, face: face && face.count && face.props.some((p) => p.counter) ? face : null });
    }

    /** Which of a vertex's values are its place, its colour, its intensity and its class. @param {any[]} props */
    function places(props) {
      const at = (...names) => props.findIndex((p) => !p.counter && names.includes(p.name.toLowerCase()));
      const rgb = [at('red', 'r', 'diffuse_red'), at('green', 'g', 'diffuse_green'), at('blue', 'b', 'diffuse_blue')];
      // A colour as a whole byte, as 16 bits, or as a decimal from 0 to 1.
      const factor = rgb.every((i) => i >= 0) ? ({ u1: 1, u2: 1 / 257, f4: 255, f8: 255 })[props[rgb[0]].type] || 1 : 0;
      return { xyz: [at('x'), at('y'), at('z')], rgb: factor ? rgb : null, factor, grey: at('intensity', 'scalar_intensity'), cls: at('classification', 'scalar_classification') };
    }

    /**
     * The values of an element's rows from the file, for a row of fixed length, a slice at a time.
     * @param {Blob} file @param {any} h @param {any} el @param {number} at where its rows begin
     * @param {(row: number[]) => void} put the same array each time @param {(done: number) => void} [onProgress]
     */
    async function rows(file, h, el, at, put, onProgress) {
      const row = new Array(el.props.length).fill(0);
      let since = performance.now();
      const rest = async (done) => { if (performance.now() - since > SLICE_MS) { if (onProgress) onProgress(done); await breathe(); since = performance.now(); } };
      if (h.format === 'ascii') {
        const decoder = new TextDecoder('latin1'); let tail = ''; let done = 0;
        for (let from = at; from < file.size && done < el.count; from += CHUNK) {
          const lines = (tail + decoder.decode(await file.slice(from, from + CHUNK).arrayBuffer())).split('\n');
          tail = from + CHUNK < file.size ? lines.pop() || '' : '';
          for (const line of lines) {
            const w = line.trim();
            if (!w || done >= el.count) continue;
            const v = w.split(/\s+/);
            for (let i = 0; i < row.length; i++) row[i] = Number(v[i]);
            put(row); done++;
            if ((done & 4095) === 0) await rest(done);
          }
        }
        if (done < el.count) throw bad(D.t('cloud.err.ply.short', { n: el.count, m: done }));
        return;
      }
      const little = h.format === 'binary_little_endian';
      const offs = []; let len = 0;
      for (const p of el.props) { offs.push(len); len += Number(p.type[1]); }
      const get = el.props.map((p) => GET[p.type]);
      if (at + el.count * len > file.size) throw bad(D.t('cloud.err.ply.short', { n: el.count, m: Math.max(0, Math.floor((file.size - at) / len)) }));
      const per = Math.max(1, Math.floor(CHUNK / len));
      for (let done = 0; done < el.count; done += per) {
        const n = Math.min(per, el.count - done);
        const dv = new DataView(await file.slice(at + done * len, at + (done + n) * len).arrayBuffer());
        for (let r = 0; r < n; r++) {
          for (let i = 0; i < row.length; i++) row[i] = dv[get[i]](r * len + offs[i], little);
          put(row);
          if ((r & 8191) === 0) await rest(done + r);
        }
      }
    }
    const fixed = (el) => el.props.every((p) => !p.counter);
    const sizeOf = (el) => el.props.reduce((n, p) => n + Number(p.type[1]), 0);
    /** Where the vertices begin: after the header and the elements before them, whose rows must be of fixed length. */
    function vertexStart(h) {
      let at = h.start;
      for (const el of h.elements) {
        if (el === h.vertex) break;
        if (!el.count) continue;
        if (h.format === 'ascii' || !fixed(el)) throw bad(D.t('cloud.err.ply.order'));
        at += el.count * sizeOf(el);
      }
      if (!fixed(h.vertex)) throw bad(D.t('cloud.err.ply.order'));
      return at;
    }

    /**
     * A point cloud's points to `put(x, y, z, r, g, b, class)`; the colours are 0 to 255, or absent.
     * @param {Blob} file @param {any} h what header gave
     * @param {(x: number, y: number, z: number, r?: number, g?: number, b?: number, cls?: number) => void} put @param {(done: number) => void} [onProgress]
     */
    async function points(file, h, put, onProgress) {
      const at = vertexStart(h); const p = places(h.vertex.props);
      const [ix, iy, iz] = p.xyz;
      let lo = 0; let k = 0;
      if (!p.rgb && p.grey >= 0) {
        // The intensity has no limits in the file: the lowest and the highest value are read first.
        let a = Infinity; let z = -Infinity;
        await rows(file, h, h.vertex, at, (v) => { const g = v[p.grey]; if (g < a) a = g; if (g > z) z = g; });
        lo = a; k = z > a ? 255 / (z - a) : 0;
      }
      await rows(file, h, h.vertex, at, (v) => {
        let r; let g; let b;
        if (p.rgb) { r = v[p.rgb[0]] * p.factor; g = v[p.rgb[1]] * p.factor; b = v[p.rgb[2]] * p.factor; } else if (k) r = g = b = (v[p.grey] - lo) * k;
        put(v[ix], v[iy], v[iz], r, g, b, p.cls >= 0 ? v[p.cls] : undefined);
      }, onProgress);
    }

    /**
     * A mesh's corners and triangles; a face with more than three corners is laid out by `triangulate` (data/mesh-model).
     * @param {Blob} file @param {any} h @param {(rings: number[][][]) => number[]} triangulate
     * @returns {Promise<{positions: Float64Array, index: Uint32Array}>}
     */
    async function mesh(file, h, triangulate) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const positions = new Float64Array(h.vertex.count * 3); let n = 0;
      const [ix, iy, iz] = places(h.vertex.props).xyz;
      let since = performance.now();
      const words = h.format === 'ascii' ? (() => { const re = /\S+/g; const s = new TextDecoder('latin1').decode(bytes.subarray(h.start)); return () => { const m = re.exec(s); if (!m) throw bad(D.t('cloud.err.ply.short', { n: h.vertex.count, m: n })); return Number(m[0]); }; })() : null;
      const dv = new DataView(bytes.buffer); const little = h.format === 'binary_little_endian';
      let at = h.start;
      const next = words || null;
      const value = (type) => { if (next) return next(); if (at + Number(type[1]) > bytes.length) throw bad(D.t('cloud.err.ply.short', { n: h.vertex.count, m: n })); const v = dv[GET[type]](at, little); at += Number(type[1]); return v; };
      let index = new Uint32Array(h.face.count * 3); let k = 0;
      const keep = (a, b, c) => { if (k + 3 > index.length) { const more = new Uint32Array(index.length * 2 + 3); more.set(index); index = more; } index[k++] = a; index[k++] = b; index[k++] = c; };
      for (const el of h.elements) {
        const corners = el === h.face ? el.props.find((p) => p.counter && /^vert(ex|ices)?_?ind(ex|ices)$/i.test(p.name)) || el.props.find((p) => p.counter) : null;
        for (let i = 0; i < el.count; i++) {
          /** @type {number[]|null} */ let face = null; const row = [];
          for (const p of el.props) {
            if (!p.counter) { row.push(value(p.type)); continue; }
            const list = []; const m = value(p.counter);
            for (let j = 0; j < m; j++) list.push(value(p.type));
            row.push(NaN);
            if (p === corners) face = list;
          }
          if (el === h.vertex) { positions[n * 3] = row[ix]; positions[n * 3 + 1] = row[iy]; positions[n * 3 + 2] = row[iz]; n++; } else if (face && face.length >= 3) {
            if (face.some((v) => !(v >= 0 && v < h.vertex.count))) throw bad(D.t('cloud.err.ply.face', { n: i + 1 }));
            if (face.length === 3) keep(face[0], face[1], face[2]);
            else { const f = face; const t = triangulate([f.map((v) => [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]])]); for (let j = 0; j + 2 < t.length; j += 3) keep(f[t[j]], f[t[j + 1]], f[t[j + 2]]); }
          }
          if ((i & 4095) === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
        }
      }
      return { positions, index: index.subarray(0, k) };
    }

    return { isPly, header, points, mesh, places };
  });
})();
