// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Gaussian splats (P-436), a scene of soft ellipsoids made from photos, read by hand for io/importers/cloud from three open layouts:
 * a PLY whose vertices have the trained values (f_dc, opacity, scale_, rot_), .splat (32 bytes a splat) and .spz up to version 3
 * (gzip; the layout of Niantic's MIT-licensed spz). The whole reading is in a worker. No more splats are kept than the device has
 * memory for: the ones that cover the most come first, so that a smaller device can also draw the first of a file kept on a larger.
 * Only the colour seen from everywhere is read, not how it changes with the direction (the spherical harmonics above degree 0).
 * What comes out is in the view's frame (Y up): a trained PLY and .splat have Y down, .spz has Y up, and a file whose coordinates
 * lie far from zero is taken to be on the map, with Z up. How they are drawn: viz/model-splats.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** The worker: a standalone named function, serialised as source; nothing outside it is referenced. */
  function dataspatiumSplatWorker() {
    const CHUNK = 8 << 20; const BUCKETS = 65536; const C0 = 0.28209479177387814; const HALF = Math.SQRT1_2;
    const GET = { i1: 'getInt8', u1: 'getUint8', i2: 'getInt16', u2: 'getUint16', i4: 'getInt32', u4: 'getUint32', f4: 'getFloat32', f8: 'getFloat64' };
    const fail = (code) => Object.assign(new Error(code), { code });
    /** The records of `len` bytes from `at` in a file, a slice at a time: `one(view, offset)`. */
    async function records(file, at, count, len, one) {
      const per = Math.max(1, Math.floor(CHUNK / len));
      for (let done = 0; done < count; done += per) {
        const n = Math.min(per, count - done); const dv = new DataView(await file.slice(at + done * len, at + (done + n) * len).arrayBuffer());
        for (let r = 0; r < n; r++) one(dv, r * len);
      }
    }
    /** A trained PLY: the logarithm of the scale, the logit of the opacity, the turn with w first. */
    function plyReader(m) {
      const { offsets: o, types: k, little } = m; const at = (name) => ({ o: o[name], get: GET[k[name]] });
      const P = ['x', 'y', 'z'].map(at); const S = ['scale_0', 'scale_1', 'scale_2'].map(at); const R = ['rot_1', 'rot_2', 'rot_3', 'rot_0'].map(at); const F = ['f_dc_0', 'f_dc_1', 'f_dc_2'].map(at); const A = at('opacity');
      return (put, v) => records(m.file, m.start, m.count, m.len, (dv, b) => {
        for (let i = 0; i < 3; i++) { v[i] = dv[P[i].get](b + P[i].o, little); v[3 + i] = Math.exp(dv[S[i].get](b + S[i].o, little)); v[10 + i] = (0.5 + C0 * dv[F[i].get](b + F[i].o, little)) * 255; }
        for (let i = 0; i < 4; i++) v[6 + i] = dv[R[i].get](b + R[i].o, little);
        v[13] = 1 / (1 + Math.exp(-dv[A.get](b + A.o, little)));
        put();
      });
    }
    /** .splat: the place and the scale as floats, the colour with the opacity, and the turn (w first) as bytes about 128. */
    const splatReader = (m) => (put, v) => records(m.file, 0, m.count, 32, (dv, b) => {
      for (let i = 0; i < 3; i++) { v[i] = dv.getFloat32(b + i * 4, true); v[3 + i] = dv.getFloat32(b + 12 + i * 4, true); v[10 + i] = dv.getUint8(b + 24 + i); v[6 + i] = (dv.getUint8(b + 29 + i) - 128) / 128; }
      v[9] = (dv.getUint8(b + 28) - 128) / 128; v[13] = dv.getUint8(b + 27) / 255;
      put();
    });
    function half(h) { const e = (h >> 10) & 31; const f = h & 1023; const s = h & 0x8000 ? -1 : 1; return e === 31 ? NaN : s * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024)); }
    /** .spz unpacked no further than what is read: the header, then every splat's place, opacity, colour, scale and turn. */
    async function spzReader(m) {
      const magic = new Uint8Array(await m.file.slice(0, 2).arrayBuffer());
      if (magic[0] === 0x4e && magic[1] === 0x47) throw fail('spz.version');
      if (magic[0] !== 0x1f || magic[1] !== 0x8b) throw fail('spz');
      const reader = m.file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
      let got = new Uint8Array(0);
      const upTo = async (need) => {
        if (got.length >= need) return got;
        const parts = [got]; let n = got.length;
        while (n < need) { let r; try { r = await reader.read(); } catch (_e) { throw fail('short'); } if (r.done) throw fail('short'); parts.push(r.value); n += r.value.length; }
        const all = new Uint8Array(n); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
        got = all; return got;
      };
      const h = new DataView((await upTo(16)).buffer); const version = h.getUint32(4, true); const n = h.getUint32(8, true);
      if (h.getUint32(0, true) !== 0x5053474e || version < 1) throw fail('spz');
      if (version > 3) throw fail('spz.version');
      const pos = version === 1 ? 6 : 9; const rot = version === 3 ? 4 : 3; const len = pos + 7 + rot;
      // gzip packs at most about a thousand to one, so a count beyond that is no count.
      if (!n || n * len > m.file.size * 1100) throw fail('short');
      m.count = n; m.degree = h.getUint8(12); const unit = 2 ** -h.getUint8(13);
      const b = await upTo(16 + n * len); reader.cancel().catch(() => {});
      const dv = new DataView(b.buffer);
      const A = 16 + n * pos; const C = A + n; const S = C + n * 3; const R = S + n * 3;
      return async (put, v) => {
        for (let i = 0; i < n; i++) {
          for (let k = 0; k < 3; k++) {
            const p = 16 + i * pos + k * (version === 1 ? 2 : 3);
            v[k] = version === 1 ? half(dv.getUint16(p, true)) : ((b[p] | (b[p + 1] << 8) | (b[p + 2] << 16)) << 8 >> 8) * unit;
            v[10 + k] = (0.5 + C0 * ((b[C + i * 3 + k] / 255 - 0.5) / 0.15)) * 255;
            v[3 + k] = Math.exp(b[S + i * 3 + k] / 16 - 10);
          }
          v[13] = b[A + i] / 255;
          if (version < 3) {
            for (let k = 0; k < 3; k++) v[6 + k] = b[R + i * 3 + k] / 127.5 - 1;
            v[9] = Math.sqrt(Math.max(0, 1 - v[6] * v[6] - v[7] * v[7] - v[8] * v[8]));
          } else {
            // The three smallest parts of the turn, ten bits each with the sign first, and which one was left out.
            let c = dv.getUint32(R + i * 4, true); const left = c >>> 30; let sum = 0;
            for (let k = 3; k >= 0; k--) { if (k === left) continue; const q = HALF * (c & 511) / 511 * (c & 512 ? -1 : 1); v[6 + k] = q; sum += q * q; c >>>= 10; }
            v[6 + left] = Math.sqrt(Math.max(0, 1 - sum));
          }
          put();
        }
      };
    }
    const linear = new Uint8Array(256).map((_v, i) => { const c = i / 255; return Math.round(255 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); });
    async function read(m) {
      const each = m.kind === 'spz' ? await spzReader(m) : m.kind === 'splat' ? splatReader(m) : plyReader(m);
      const v = new Float64Array(14);
      /** How much a splat covers, as a bucket with the largest first; -1 for one that is not seen or not a number. */
      const bucket = () => {
        for (let i = 0; i < 14; i++) if (!Number.isFinite(v[i])) return -1;
        const [a, b, c] = [v[3], v[4], v[5]]; const area = a * b * c / Math.max(1e-30, Math.min(a, b, c));
        if (v[13] < 1 / 255 || !(area > 0) || !(Math.hypot(v[6], v[7], v[8], v[9]) > 1e-6)) return -1;
        return BUCKETS - 1 - Math.max(0, Math.min(BUCKETS - 1, Math.floor((Math.log2(area * v[13]) + 64) * 512)));
      };
      const counts = new Uint32Array(BUCKETS); let seen = 0; const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
      await each(() => { const b = bucket(); if (b < 0) return; counts[b]++; seen++; for (let k = 0; k < 3; k++) { if (v[k] < min[k]) min[k] = v[k]; if (v[k] > max[k]) max[k] = v[k]; } }, v);
      if (!seen) throw fail('empty');
      const shown = Math.min(seen, m.most);
      for (let i = 0, at = 0; i < BUCKETS; i++) { const n = counts[i]; counts[i] = at; at += n; }
      const middle = min.map((x, k) => (x + max[k]) / 2); const far = middle.some((x) => Math.abs(x) > m.far);
      const up = far ? 'z' : m.kind === 'spz' ? 'y' : '-y'; const origin = far ? middle.map(Math.round) : [0, 0, 0];
      const positions = new Float32Array(shown * 3); const scales = new Float32Array(shown * 3); const turns = new Int16Array(shown * 4); const colors = new Uint8Array(shown * 4); const points = new Uint8Array(shown * 4);
      // The turn of the file's frame into the view's, about X: half a turn for Y down, a quarter for Z up.
      const [tx, tw] = up === 'y' ? [0, 1] : up === '-y' ? [1, 0] : [-HALF, HALF];
      await each(() => {
        const b = bucket(); if (b < 0) return;
        const i = counts[b]++; if (i >= shown) return;
        const x = v[0] - origin[0]; const y = v[1] - origin[1]; const z = v[2] - origin[2];
        positions[i * 3] = x; positions[i * 3 + 1] = up === 'y' ? y : up === '-y' ? -y : z; positions[i * 3 + 2] = up === 'y' ? z : up === '-y' ? -z : -y;
        const l = 32767 / Math.hypot(v[6], v[7], v[8], v[9]); const [a, c, d, w] = [v[6] * l, v[7] * l, v[8] * l, v[9] * l];
        turns[i * 4] = Math.round(tw * a + tx * w); turns[i * 4 + 1] = Math.round(tw * c - tx * d); turns[i * 4 + 2] = Math.round(tw * d + tx * c); turns[i * 4 + 3] = Math.round(tw * w - tx * a);
        for (let k = 0; k < 3; k++) { scales[i * 3 + k] = v[3 + k]; const g = Math.max(0, Math.min(255, Math.round(v[10 + k]))); colors[i * 4 + k] = g; points[i * 4 + k] = linear[g]; }
        colors[i * 4 + 3] = Math.max(1, Math.min(255, Math.round(v[13] * 255))); points[i * 4 + 3] = 255;
      }, v);
      // The box most of them lie in: a trained scene has strays hundreds of metres away, and the view should not fit to them.
      const step = Math.max(1, Math.floor(shown / 50000)); const box = [[], []];
      for (let k = 0; k < 3; k++) {
        const list = []; for (let i = 0; i < shown; i += step) list.push(positions[i * 3 + k]);
        const s = Float32Array.from(list).sort(); const cut = s.length < 200 ? 0 : 0.02;
        box[0].push(s[Math.floor((s.length - 1) * cut)]); box[1].push(s[Math.ceil((s.length - 1) * (1 - cut))]);
      }
      return { total: m.count, seen, shown, origin, up, min, max, box, degree: m.degree || 0, positions, scales, turns, colors, points };
    }
    self.onmessage = (ev) => {
      read(ev.data).then((r) => self.postMessage({ ok: true, result: r }, [r.positions.buffer, r.scales.buffer, r.turns.buffer, r.colors.buffer, r.points.buffer]),
        (err) => self.postMessage({ ok: false, code: err && err.code, error: String((err && err.message) || err) }));
    };
  }

  D.define('io/importers/splats', ['data/mesh-model'], (mesh) => {
    const { t } = D;
    const EXT = /\.(splat|spz)$/i;
    /** The values a trained PLY has for every splat. */
    const NEEDED = ['f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
    /** Whether a PLY's header (io/importers/ply) is of splats. @param {any} h */
    const isSplatPly = (h) => h.format !== 'ascii' && h.elements[0] === h.vertex && !h.face && NEEDED.every((n) => h.vertex.props.some((p) => p.name === n)) && h.vertex.props.every((p) => !p.counter);
    /**
     * The splats of a file. @param {File} file @param {any} [header] a PLY's, when it is one @param {{most?: number}} [o]
     * @returns {Promise<{total: number, seen: number, shown: number, origin: number[], up: 'y'|'-y'|'z', min: number[], max: number[], box: number[][], degree: number,
     *   positions: Float32Array, scales: Float32Array, turns: Int16Array, colors: Uint8Array, points: Uint8Array}>}
     */
    async function read(file, header, o = {}) {
      /** @type {any} */ const msg = { file, most: o.most || mesh.splatsMost(), far: mesh.FAR };
      if (header) {
        const offsets = {}; const types = {}; let len = 0;
        for (const p of header.vertex.props) { offsets[p.name] = len; types[p.name] = p.type; len += Number(p.type[1]); }
        Object.assign(msg, { kind: 'ply', start: header.start, count: header.vertex.count, len, offsets, types, little: header.format === 'binary_little_endian', degree: Math.round(Math.sqrt(header.vertex.props.filter((p) => /^f_rest_/.test(p.name)).length / 3 + 1) - 1) });
        if (header.start + msg.count * len > file.size) throw new Error(t('cloud.err.splat.short'));
      } else if (/\.spz$/i.test(file.name)) msg.kind = 'spz';
      else {
        if (!file.size || file.size % 32) throw new Error(t('cloud.err.splat.size'));
        Object.assign(msg, { kind: 'splat', count: file.size / 32 });
      }
      const worker = D.workers.create({ namespace: 'splats', source: D.workers.functionSource(dataspatiumSplatWorker), name: 'splats', net: 'none' });
      try {
        return await new Promise((resolve, reject) => {
          worker.onmessage = (ev) => {
            const m = ev.data || {};
            if (m.ok === undefined) return;
            if (m.ok) resolve(m.result); else reject(new Error(m.code ? t('cloud.err.splat.' + m.code) : m.error));
          };
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'splats')));
          worker.postMessage(msg);
        });
      } finally { worker.terminate(); }
    }
    return { EXT, isSplatPly, read };
  });
})();
