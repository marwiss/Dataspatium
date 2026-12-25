// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * E57 (ASTM E2807), the open file format of laser scanners, read by hand as io/importers/cloud's points. The file is pages (1024
 * bytes) that each end with a CRC-32C of the rest, which is checked; between them lie the scans' points and, last, an XML section
 * that says what they are. A scan's points are a CompressedVector: packets with a stream of bits per field of its prototype, a
 * Float as it is and an Integer or ScaledInteger as so many bits as its minimum and maximum need (value = minimum + bits, times scale plus
 * offset), a stream running on from one packet to the next. Read are the coordinates, Cartesian or spherical, moved by the scan's
 * pose (a unit quaternion and a translation) to the file's own system; the colour or else the intensity, by their limits, and the
 * intensity beside it, from 0 to 65535 between its scan's limits, so that scans of different scanners can be shown together; points
 * marked invalid are left out. The coordinate system is the file's coordinateMetadata (WKT). Pictures (images2D) are not read.
 * The file is read a few megabytes at a time, and the main thread breathes between the packets.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/e57', [], () => {
    const SLICE_MS = 25;
    /** The pages read at a time, in bytes (about). */
    const CHUNK = 4 << 20;
    /** The largest XML section read. */
    const XML_MAX = 64 << 20;
    const FIELDS = ['cartesianX', 'cartesianY', 'cartesianZ', 'cartesianInvalidState', 'sphericalRange', 'sphericalAzimuth', 'sphericalElevation', 'sphericalInvalidState',
      'colorRed', 'colorGreen', 'colorBlue', 'isColorInvalid', 'intensity', 'isIntensityInvalid'];
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    const bad = (detail) => new Error(D.t('cloud.err.e57', { detail }));
    const u64 = (dv, at) => dv.getUint32(at, true) + dv.getUint32(at + 4, true) * 4294967296;

    /** @type {Uint32Array|null} */ let table = null;
    /** CRC-32C (Castagnoli) of bytes from `from` to `to`. @param {Uint8Array} b @param {number} from @param {number} to */
    function crc32c(b, from, to) {
      if (!table) table = new Uint32Array(256).map((_v, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0x82f63b78 : c >>> 1; return c >>> 0; });
      let c = 0xffffffff;
      for (let i = from; i < to; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    }
    /** Whether bytes begin with E57's signature. @param {Uint8Array} b */
    const isE57 = (b) => b.length >= 8 && String.fromCharCode(...b.subarray(0, 8)) === 'ASTM-E57';

    /**
     * The file without its pages' checksums: `read(at, n)` gives n bytes from a logical offset, and `logical(p)` an offset from a
     * physical one. A page whose checksum is wrong is refused.
     * @param {Blob} file @param {number} page
     */
    function pages(file, page) {
      const use = page - 4; const per = Math.max(1, Math.floor(CHUNK / page));
      let first = -1; let have = new Uint8Array(0);
      const logical = (p) => Math.floor(p / page) * use + (p % page);
      async function load(k) {
        const raw = new Uint8Array(await file.slice(k * page, (k + per) * page).arrayBuffer());
        const n = Math.floor(raw.length / page);
        if (!n) throw bad(D.t('cloud.err.e57.short'));
        have = new Uint8Array(n * use); first = k;
        const dv = new DataView(raw.buffer);
        let since = performance.now();
        for (let i = 0; i < n; i++) {
          if (crc32c(raw, i * page, i * page + use) !== dv.getUint32(i * page + use, false)) throw bad(D.t('cloud.err.e57.crc', { page: k + i + 1 }));
          have.set(raw.subarray(i * page, i * page + use), i * use);
          if ((i & 63) === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
        }
      }
      async function read(at, n) {
        const from = first * use;
        if (first >= 0 && at >= from && at + n <= from + have.length) return have.subarray(at - from, at - from + n);
        const out = new Uint8Array(n);
        for (let done = 0; done < n;) {
          const p = at + done;
          if (first < 0 || p < first * use || p >= first * use + have.length) await load(Math.floor(p / use));
          const o = p - first * use;
          const m = Math.min(n - done, have.length - o);
          if (m <= 0) throw bad(D.t('cloud.err.e57.short'));
          out.set(have.subarray(o, o + m), done); done += m;
        }
        return out;
      }
      return { logical, read };
    }

    const child = (el, name) => (el ? Array.from(el.children).find((c) => c.localName === name) || null : null);
    const attr = (el, name, other) => { const v = el ? el.getAttribute(name) : null; return v === null || v === '' ? other : Number(v); };
    /** An element's number: its text (0 when it is empty, as the standard says), scaled when it is a ScaledInteger. */
    const valueOf = (el, other) => {
      if (!el) return other;
      const v = Number(String(el.textContent || '').trim() || 0);
      return el.getAttribute('type') === 'ScaledInteger' ? v * attr(el, 'scale', 1) + attr(el, 'offset', 0) : v;
    };
    const textOf = (el) => (el ? String(el.textContent || '').trim() : '');

    /** A field of a prototype: how it is stored, and the values it can have. @param {any} el */
    function fieldOf(el) {
      const type = el.getAttribute('type');
      if (type === 'Float') {
        const single = el.getAttribute('precision') === 'single';
        return { name: el.localName, bits: single ? 32 : 64, float: true, single, min: attr(el, 'minimum', 0), max: attr(el, 'maximum', 1), low: 0, scale: 1, offset: 0 };
      }
      if (type !== 'Integer' && type !== 'ScaledInteger') return null;
      // The limits as whole 64-bit numbers: a range over 2^53 has its own number of bits still.
      const lo = BigInt(el.getAttribute('minimum') || '-9223372036854775808'); const hi = BigInt(el.getAttribute('maximum') || '9223372036854775807');
      const scale = type === 'ScaledInteger' ? attr(el, 'scale', 1) : 1; const offset = type === 'ScaledInteger' ? attr(el, 'offset', 0) : 0;
      const range = hi - lo;
      return { name: el.localName, bits: range > 0n ? range.toString(2).length : 0, float: false, single: false, low: Number(lo), scale, offset, min: Number(lo) * scale + offset, max: Number(hi) * scale + offset };
    }

    /** The values of one stream so far, unpacked and not yet used. */
    function column(field) {
      let carry = new Uint8Array(0); let bit = 0;
      const c = { vals: new Float64Array(0), at: 0,
        left: () => (field.bits ? c.vals.length - c.at : Infinity),
        next: () => (field.bits ? c.vals[c.at++] : field.low * field.scale + field.offset),
        /** @param {Uint8Array} bytes @param {number} most the values still wanted, so that the last byte's padding is none */
        add(bytes, most) {
          if (!field.bits) return;
          const b = new Uint8Array(carry.length + bytes.length); b.set(carry); b.set(bytes, carry.length);
          const n = Math.min(Math.max(0, most - c.left()), Math.floor((b.length * 8 - bit) / field.bits));
          const old = c.left(); const vals = new Float64Array(old + n);
          vals.set(c.vals.subarray(c.at)); c.vals = vals; c.at = 0;
          if (field.float) {
            const dv = new DataView(b.buffer); const w = field.bits / 8;
            for (let i = 0; i < n; i++) vals[old + i] = field.single ? dv.getFloat32(i * w, true) : dv.getFloat64(i * w, true);
          } else {
            for (let i = 0; i < n; i++) {
              // Least significant bit first, whatever the number of bits.
              let p = bit + i * field.bits; let need = field.bits; let v = 0; let unit = 1;
              while (need > 0) {
                const take = Math.min(8 - (p & 7), need);
                v += ((b[p >> 3] >> (p & 7)) & ((1 << take) - 1)) * unit;
                unit *= 1 << take; p += take; need -= take;
              }
              vals[old + i] = (field.low + v) * field.scale + field.offset;
            }
          }
          const used = bit + n * field.bits;
          carry = b.slice(Math.floor(used / 8)); bit = used % 8;
        } };
      return c;
    }

    /** What the file says of itself and its scans. @param {Blob} file */
    async function open(file) {
      const head = new Uint8Array(await file.slice(0, 48).arrayBuffer());
      if (!isE57(head) || head.length < 48) throw bad(D.t('cloud.err.e57.signature'));
      const dv = new DataView(head.buffer);
      const page = u64(dv, 40); const length = u64(dv, 32);
      if (!(page >= 64 && page <= (1 << 20)) || length > XML_MAX) throw bad(D.t('cloud.err.e57.signature'));
      const io = pages(file, page);
      const doc = new DOMParser().parseFromString(new TextDecoder('utf-8').decode(await io.read(io.logical(u64(dv, 24)), length)).replace(/^\uFEFF/, ''), 'application/xml');
      const root = doc.documentElement;
      if (!root || root.localName !== 'e57Root') throw bad(D.t('cloud.err.e57.xml'));
      const data = child(root, 'data3D');
      const scans = (data ? Array.from(data.children) : []).map((el, i) => {
        const points = child(el, 'points'); const pose = child(el, 'pose');
        const q = child(pose, 'rotation'); const m = child(pose, 'translation');
        const limits = (name, keys) => { const l = child(el, name); return keys.map((k) => (l ? valueOf(child(l, k), NaN) : NaN)); };
        return {
          index: i, name: textOf(child(el, 'name')), vendor: textOf(child(el, 'sensorVendor')), sensor: textOf(child(el, 'sensorModel')),
          count: points ? attr(points, 'recordCount', 0) : 0, at: points ? attr(points, 'fileOffset', 0) : 0,
          fields: Array.from((child(points, 'prototype') || { children: [] }).children).map(fieldOf),
          rotation: q ? [valueOf(child(q, 'w'), 1), valueOf(child(q, 'x'), 0), valueOf(child(q, 'y'), 0), valueOf(child(q, 'z'), 0)] : [1, 0, 0, 0],
          translation: m ? [valueOf(child(m, 'x'), 0), valueOf(child(m, 'y'), 0), valueOf(child(m, 'z'), 0)] : [0, 0, 0],
          color: limits('colorLimits', ['colorRedMinimum', 'colorRedMaximum', 'colorGreenMinimum', 'colorGreenMaximum', 'colorBlueMinimum', 'colorBlueMaximum']),
          grey: limits('intensityLimits', ['intensityMinimum', 'intensityMaximum']),
        };
      });
      return { version: `${valueOf(child(root, 'versionMajor'), 1)}.${valueOf(child(root, 'versionMinor'), 0)}`, wkt: textOf(child(root, 'coordinateMetadata')), software: textOf(child(root, 'e57LibraryVersion')),
        pictures: (child(root, 'images2D') || { children: [] }).children.length, scans, io, total: scans.reduce((n, s) => n + s.count, 0) };
    }

    /**
     * A scan's points, one after the other, to `put(x, y, z, r, g, b, light)` in the file's system; the colours are 0 to 255 and the intensity 0 to 65535, or absent.
     * @param {any} e57 what open gave @param {any} scan @param {(x: number, y: number, z: number, r?: number, g?: number, b?: number, light?: number) => void} put
     * @param {(done: number) => void} [onProgress]
     */
    async function points(e57, scan, put, onProgress) {
      if (!scan.count) return;
      const { io } = e57;
      if (scan.fields.some((f) => !f)) throw bad(D.t('cloud.err.e57.field', { name: scan.name || scan.index + 1 }));
      const start = io.logical(scan.at);
      const head = (await io.read(start, 32)).slice(); const hv = new DataView(head.buffer);
      if (head[0] !== 1) throw bad(D.t('cloud.err.e57.section', { name: scan.name || scan.index + 1 }));
      const end = start + u64(hv, 8);
      const cols = scan.fields.map((f) => (FIELDS.includes(f.name) ? column(f) : null));
      const col = (name) => { const i = scan.fields.findIndex((f) => f.name === name); return i < 0 ? null : cols[i]; };
      const field = (name) => scan.fields.find((f) => f.name === name);
      const cart = ['cartesianX', 'cartesianY', 'cartesianZ'].map(col); const ball = ['sphericalRange', 'sphericalAzimuth', 'sphericalElevation'].map(col);
      const spherical = !cart.every(Boolean);
      const xyz = spherical ? ball : cart;
      if (!xyz.every(Boolean)) throw bad(D.t('cloud.err.e57.xyz', { name: scan.name || scan.index + 1 }));
      const invalid = col(spherical ? 'sphericalInvalidState' : 'cartesianInvalidState');
      const rgb = ['colorRed', 'colorGreen', 'colorBlue'].map(col); const grey = col('intensity');
      const noColor = col('isColorInvalid'); const unlit = grey ? col('isIntensityInvalid') : null;
      const coloured = rgb.every(Boolean);
      // A value between its limits as 0 to 255 (or `top`); the limits are the scan's own, else those of the field.
      const span = (lo, hi, f, top = 255) => { const a = Number.isFinite(lo) ? lo : f.min; const z = Number.isFinite(hi) ? hi : f.max; const k = z > a ? top / (z - a) : 0; return (v) => Math.max(0, Math.min(top, Math.round((v - a) * k))); };
      const tone = coloured ? ['colorRed', 'colorGreen', 'colorBlue'].map((n, k) => span(scan.color[k * 2], scan.color[k * 2 + 1], field(n))) : null;
      const strength = grey ? span(scan.grey[0], scan.grey[1], field('intensity'), 65535) : null;
      const [w, x, y, z] = scan.rotation; const [tx, ty, tz] = scan.translation;
      const m = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
      const used = cols.filter(Boolean);
      let at = io.logical(u64(hv, 16)); let done = 0; let since = performance.now();
      while (done < scan.count) {
        if (at + 4 > end) throw bad(D.t('cloud.err.e57.points', { name: scan.name || scan.index + 1, n: done, m: scan.count }));
        const top = await io.read(at, 4);
        const kind = top[0]; const size = (top[2] | (top[3] << 8)) + 1;
        if (kind === 1) {
          const p = await io.read(at, size);
          const n = p[4] | (p[5] << 8);
          if (n !== cols.length) throw bad(D.t('cloud.err.e57.section', { name: scan.name || scan.index + 1 }));
          let o = 6 + n * 2;
          for (let i = 0; i < n; i++) {
            const len = p[6 + i * 2] | (p[7 + i * 2] << 8);
            if (o + len > size) throw bad(D.t('cloud.err.e57.section', { name: scan.name || scan.index + 1 }));
            if (cols[i]) cols[i].add(p.subarray(o, o + len), scan.count - done);
            o += len;
          }
          const rows = Math.min(scan.count - done, ...used.map((c) => c.left()));
          for (let i = 0; i < rows; i++) {
            let a = xyz[0].next(); let b = xyz[1].next(); let c = xyz[2].next();
            const off = invalid ? invalid.next() : 0;
            let R; let G; let B; let light;
            if (strength) { const v = grey.next(); light = unlit && unlit.next() ? 0 : strength(v); }
            if (coloured) { R = tone[0](rgb[0].next()); G = tone[1](rgb[1].next()); B = tone[2](rgb[2].next()); if (noColor && noColor.next()) R = G = B = 128; } else if (strength) R = G = B = Math.round(light / 257);
            if (off) continue;
            if (spherical) { const f = a * Math.cos(c); const h = a * Math.sin(c); a = f * Math.cos(b); b = f * Math.sin(b); c = h; }
            put(m[0] * a + m[1] * b + m[2] * c + tx, m[3] * a + m[4] * b + m[5] * c + ty, m[6] * a + m[7] * b + m[8] * c + tz, R, G, B, light);
          }
          // The fields read past but not used (a flag without its value) keep step with the others.
          for (const c of used) if (c !== xyz[0] && c.vals.length && !(xyz.includes(c) || c === invalid || (coloured && (rgb.includes(c) || c === noColor)) || c === grey || c === unlit)) c.at += rows;
          done += rows;
        } else if (kind !== 0 && kind !== 2) throw bad(D.t('cloud.err.e57.section', { name: scan.name || scan.index + 1 }));
        at += size;
        if (performance.now() - since > SLICE_MS) { if (onProgress) onProgress(done); await breathe(); since = performance.now(); }
      }
    }

    return { isE57, crc32c, open, points };
  });
})();
