// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * EXIF for JPEG files, without a library: the APP1 segment holds a TIFF structure with IFD0 (camera, orientation,
 * date), the Exif IFD (original date, pixel size) and the GPS IFD (position, altitude). `parse` reads what image
 * collections need; `buildApp1`/`insertApp1` write a minimal segment (tests, and later exports).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/exif', [], () => {
    const TAGS = { 0x010E: 'description', 0x010F: 'make', 0x0110: 'model', 0x0112: 'orientation', 0x0132: 'dateTime', 0x013B: 'artist', 0x8298: 'copyright', 0xA430: 'owner', 0xA431: 'serial', 0x8769: 'exifIfd', 0x8825: 'gpsIfd', 0x9003: 'dateTimeOriginal', 0x9004: 'dateTimeDigitized', 0x9011: 'offsetOriginal', 0xA002: 'pixelWidth', 0xA003: 'pixelHeight',
      0x920A: 'focalLength', 0xA405: 'focalLength35', 0xA20E: 'focalPlaneX', 0xA20F: 'focalPlaneY', 0xA210: 'focalPlaneUnit' };
    const GPS = { 0x0001: 'latRef', 0x0002: 'lat', 0x0003: 'lonRef', 0x0004: 'lon', 0x0005: 'altRef', 0x0006: 'alt', 0x0010: 'directionRef', 0x0011: 'direction', 0x001D: 'dateStamp', 0x001F: 'accuracy' };
    const SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

    /** "2024:06:01 12:30:00" -> "2024-06-01 12:30:00" (the app's datetime text). */
    function isoDate(s) {
      const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(String(s || '').trim());
      return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}` : null;
    }
    const dms = (v, ref) => (Array.isArray(v) && v.length >= 3 ? (v[0] + v[1] / 60 + v[2] / 3600) * (/[SW]/i.test(ref || '') ? -1 : 1) : null);
    const positive = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

    /**
     * Read the EXIF fields of a JPEG. Returns null when there is no EXIF segment.
     * @param {ArrayBuffer|Uint8Array} input
     * @returns {{dateTime?: string|null, dateTimeOriginal?: string|null, offsetOriginal?: string|null, make?: string|null, model?: string|null, orientation?: number|null, description?: string|null, lat?: number|null, lon?: number|null, altitude?: number|null, pixelWidth?: number|null, pixelHeight?: number|null, focalLength?: number|null, focalLength35?: number|null, focalPlaneX?: number|null, focalPlaneY?: number|null, focalPlaneUnit?: number|null, direction?: number|null, directionRef?: string|null}|null}
     */
    function parse(input) {
      const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
      if (bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return null;
      let offset = 2;
      while (offset + 4 <= bytes.length && bytes[offset] === 0xFF) {
        const marker = bytes[offset + 1];
        if (marker === 0xDA || marker === 0xD9) break;
        const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
        if (marker === 0xE1 && length > 8 && String.fromCharCode(...bytes.subarray(offset + 4, offset + 10)) === 'Exif\0\0') {
          return parseTiff(bytes.subarray(offset + 10, offset + 2 + length));
        }
        offset += 2 + length;
      }
      return null;
    }

    function parseTiff(tiff) {
      const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
      const little = tiff[0] === 0x49 && tiff[1] === 0x49;
      if (!little && !(tiff[0] === 0x4D && tiff[1] === 0x4D)) return null;
      if (view.getUint16(2, little) !== 42) return null;
      const out = {};
      const readIfd = (start, names, target) => {
        if (start < 0 || start + 2 > tiff.byteLength) return;
        const count = view.getUint16(start, little);
        for (let i = 0; i < count; i++) {
          const e = start + 2 + i * 12;
          if (e + 12 > tiff.byteLength) break;
          const tag = view.getUint16(e, little); const type = view.getUint16(e + 2, little); const n = view.getUint32(e + 4, little);
          const name = names[tag];
          if (!name) continue;
          const size = (SIZES[type] || 1) * n;
          const at = size <= 4 ? e + 8 : view.getUint32(e + 8, little);
          if (at + size > tiff.byteLength) continue;
          target[name] = readValue(view, tiff, at, type, n, little);
        }
      };
      readIfd(view.getUint32(4, little), TAGS, out);
      if (typeof out.exifIfd === 'number') readIfd(out.exifIfd, TAGS, out);
      const gps = {};
      if (typeof out.gpsIfd === 'number') readIfd(out.gpsIfd, GPS, gps);
      delete out.exifIfd; delete out.gpsIfd;
      const result = {
        dateTime: isoDate(out.dateTime), dateTimeOriginal: isoDate(out.dateTimeOriginal || out.dateTimeDigitized), offsetOriginal: /^[+-]\d{2}:\d{2}$/.test(String(out.offsetOriginal || '').trim()) ? String(out.offsetOriginal).trim() : null,
        make: out.make ? String(out.make).trim() : null, model: out.model ? String(out.model).trim() : null,
        orientation: typeof out.orientation === 'number' ? out.orientation : null,
        description: out.description ? String(out.description).trim() : null,
        pixelWidth: typeof out.pixelWidth === 'number' ? out.pixelWidth : null, pixelHeight: typeof out.pixelHeight === 'number' ? out.pixelHeight : null,
        artist: out.artist ? String(out.artist) : null, owner: out.owner ? String(out.owner) : null, copyright: out.copyright ? String(out.copyright) : null,
        lat: dms(gps.lat, gps.latRef), lon: dms(gps.lon, gps.lonRef),
        altitude: typeof gps.alt === 'number' ? (gps.altRef === 1 ? -gps.alt : gps.alt) : null,
        // How far wrong the position may be, in metres, as the camera itself says it (GPSHPositioningError).
        accuracy: positive(gps.accuracy),
        // The camera's lens, for the field of view of a photo placed in a model (data/photo-camera): the focal length in mm, its
        // 35 mm equivalent, and the sensor's pixels per unit (2 inch, 3 cm, 4 mm); and the compass direction the camera faced.
        focalLength: positive(out.focalLength), focalLength35: positive(out.focalLength35),
        focalPlaneX: positive(out.focalPlaneX), focalPlaneY: positive(out.focalPlaneY), focalPlaneUnit: typeof out.focalPlaneUnit === 'number' ? out.focalPlaneUnit : null,
        direction: typeof gps.direction === 'number' && Number.isFinite(gps.direction) ? gps.direction : null, directionRef: gps.directionRef ? String(gps.directionRef).trim() : null,
      };
      return result;
    }

    function readValue(view, tiff, at, type, n, little) {
      if (type === 2) {
        // ASCII by the standard, but cameras and editors write UTF-8 or Latin-1; try UTF-8 first.
        let end = at; while (end < at + n && tiff[end] !== 0) end++;
        const raw = tiff.subarray(at, end);
        try { return new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch (_err) { return new TextDecoder('windows-1252').decode(raw); }
      }
      const one = (i) => {
        switch (type) {
          case 1: case 7: return tiff[at + i];
          case 3: return view.getUint16(at + i * 2, little);
          case 4: return view.getUint32(at + i * 4, little);
          case 9: return view.getInt32(at + i * 4, little);
          case 5: { const num = view.getUint32(at + i * 8, little); const den = view.getUint32(at + i * 8 + 4, little); return den ? num / den : 0; }
          case 10: { const num = view.getInt32(at + i * 8, little); const den = view.getInt32(at + i * 8 + 4, little); return den ? num / den : 0; }
          default: return null;
        }
      };
      if (n === 1) return one(0);
      const arr = []; for (let i = 0; i < n; i++) arr.push(one(i));
      return arr;
    }

    /**
     * A minimal APP1 Exif segment (little-endian TIFF) with the given fields, as bytes including the marker.
     * @param {{dateTimeOriginal?: string, offsetOriginal?: string, make?: string, model?: string, description?: string, lat?: number, lon?: number, altitude?: number, accuracy?: number, focalLength?: number, focalLength35?: number, direction?: number, directionRef?: 'T'|'M', orientation?: number}} f
     */
    function buildApp1(f) {
      const enc = new TextEncoder();
      const ascii = (s) => { const b = enc.encode(String(s)); const out = new Uint8Array(b.length + 1); out.set(b); return out; };
      const toExif = (iso) => String(iso).replace(/^(\d{4})-(\d{2})-(\d{2})[ T]/, '$1:$2:$3 ').slice(0, 19);
      const rationals = (vals) => { const b = new Uint8Array(vals.length * 8); const v = new DataView(b.buffer); vals.forEach(([num, den], i) => { v.setUint32(i * 8, num, true); v.setUint32(i * 8 + 4, den, true); }); return b; };
      const dmsOf = (deg) => { const a = Math.abs(deg); const d = Math.floor(a); const m = Math.floor((a - d) * 60); const s = Math.round(((a - d) * 60 - m) * 60 * 10000); return [[d, 1], [m, 1], [s, 10000]]; };
      // Entries: {tag, type, count, data (Uint8Array) or value (number)}
      const ifd0 = []; const exifIfd = []; const gpsIfd = [];
      if (f.description) ifd0.push({ tag: 0x010E, type: 2, data: ascii(f.description) });
      if (f.artist) ifd0.push({ tag: 0x013B, type: 2, data: ascii(f.artist) });
      if (f.make) ifd0.push({ tag: 0x010F, type: 2, data: ascii(f.make) });
      if (f.model) ifd0.push({ tag: 0x0110, type: 2, data: ascii(f.model) });
      if (f.dateTimeOriginal) { ifd0.push({ tag: 0x0132, type: 2, data: ascii(toExif(f.dateTimeOriginal)) }); exifIfd.push({ tag: 0x9003, type: 2, data: ascii(toExif(f.dateTimeOriginal)) }); if (f.offsetOriginal) exifIfd.push({ tag: 0x9011, type: 2, data: ascii(f.offsetOriginal) }); }
      const short = (v) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, Math.round(v), true); return b; };
      if (typeof f.orientation === 'number') ifd0.push({ tag: 0x0112, type: 3, data: short(f.orientation), count: 1 });
      if (typeof f.focalLength === 'number') exifIfd.push({ tag: 0x920A, type: 5, data: rationals([[Math.round(f.focalLength * 100), 100]]), count: 1 });
      if (typeof f.focalLength35 === 'number') exifIfd.push({ tag: 0xA405, type: 3, data: short(f.focalLength35), count: 1 });
      if (typeof f.direction === 'number') gpsIfd.push({ tag: 0x0010, type: 2, data: ascii(f.directionRef || 'T') }, { tag: 0x0011, type: 5, data: rationals([[Math.round(f.direction * 100), 100]]), count: 1 });
      if (typeof f.lat === 'number' && typeof f.lon === 'number') {
        gpsIfd.push({ tag: 0x0001, type: 2, data: ascii(f.lat < 0 ? 'S' : 'N') }, { tag: 0x0002, type: 5, data: rationals(dmsOf(f.lat)), count: 3 }, { tag: 0x0003, type: 2, data: ascii(f.lon < 0 ? 'W' : 'E') }, { tag: 0x0004, type: 5, data: rationals(dmsOf(f.lon)), count: 3 });
        if (typeof f.altitude === 'number') gpsIfd.push({ tag: 0x0005, type: 1, value: f.altitude < 0 ? 1 : 0 }, { tag: 0x0006, type: 5, data: rationals([[Math.round(Math.abs(f.altitude) * 100), 100]]), count: 1 });
        if (typeof f.accuracy === 'number') gpsIfd.push({ tag: 0x001F, type: 5, data: rationals([[Math.round(f.accuracy * 100), 100]]), count: 1 });
      }
      // Layout: header (8) | IFD0 | Exif IFD | GPS IFD | data area. Pointers are filled once sizes are known.
      const ifdSize = (list) => 2 + list.length * 12 + 4;
      const pointerCount = (exifIfd.length ? 1 : 0) + (gpsIfd.length ? 1 : 0);
      const ifd0Start = 8; const ifd0Size = 2 + (ifd0.length + pointerCount) * 12 + 4;
      const exifStart = ifd0Start + ifd0Size; const exifSize = exifIfd.length ? ifdSize(exifIfd) : 0;
      const gpsStart = exifStart + exifSize; const gpsSize = gpsIfd.length ? ifdSize(gpsIfd) : 0;
      let dataAt = gpsStart + gpsSize;
      const blobs = [];
      const place = (e) => { const bytes = e.data; if (!bytes) return; e.count = e.count || (e.type === 2 ? bytes.length : 1); if (bytes.length <= 4) return; e.offset = dataAt; blobs.push({ at: dataAt, bytes }); dataAt += bytes.length + (bytes.length % 2); };
      for (const list of [ifd0, exifIfd, gpsIfd]) for (const e of list) place(e);
      const total = dataAt;
      const tiff = new Uint8Array(total); const view = new DataView(tiff.buffer);
      tiff[0] = 0x49; tiff[1] = 0x49; view.setUint16(2, 42, true); view.setUint32(4, ifd0Start, true);
      const writeIfd = (start, list, pointers) => {
        const all = list.concat(pointers).sort((a, b) => a.tag - b.tag);
        view.setUint16(start, all.length, true);
        all.forEach((e, i) => {
          const at = start + 2 + i * 12;
          view.setUint16(at, e.tag, true); view.setUint16(at + 2, e.type, true); view.setUint32(at + 4, e.count || 1, true);
          if (e.data) { if (e.data.length <= 4) tiff.set(e.data, at + 8); else view.setUint32(at + 8, e.offset, true); }
          else if (e.type === 1) tiff[at + 8] = e.value;
          else view.setUint32(at + 8, e.value, true);
        });
        view.setUint32(start + 2 + all.length * 12, 0, true);
      };
      const pointers = [];
      if (exifIfd.length) pointers.push({ tag: 0x8769, type: 4, count: 1, value: exifStart });
      if (gpsIfd.length) pointers.push({ tag: 0x8825, type: 4, count: 1, value: gpsStart });
      writeIfd(ifd0Start, ifd0, pointers);
      if (exifIfd.length) writeIfd(exifStart, exifIfd, []);
      if (gpsIfd.length) writeIfd(gpsStart, gpsIfd, []);
      for (const b of blobs) tiff.set(b.bytes, b.at);
      const header = enc.encode('Exif\0\0');
      const length = 2 + header.length + tiff.length;
      const seg = new Uint8Array(2 + length);
      seg[0] = 0xFF; seg[1] = 0xE1; seg[2] = (length >> 8) & 0xFF; seg[3] = length & 0xFF;
      seg.set(header, 4); seg.set(tiff, 4 + header.length);
      return seg;
    }

    /** A JPEG with the APP1 segment inserted right after SOI (any existing APP1 Exif segment is left in place after it). */
    function insertApp1(jpeg, app1) {
      const bytes = jpeg instanceof Uint8Array ? jpeg : new Uint8Array(jpeg);
      const out = new Uint8Array(bytes.length + app1.length);
      out.set(bytes.subarray(0, 2), 0); out.set(app1, 2); out.set(bytes.subarray(2), 2 + app1.length);
      return out;
    }

    /** Room for the metadata at a picture's head: a JPEG's segment holds 64 KB. */
    const HEAD = 262144;
    /**
     * What a picture says of who took it and with what, read from its first HEAD bytes, or null when it holds no metadata that
     * `strip` takes away; what an encoder writes of the picture's storage alone is none. `who`: the names (author, owner, rights) and the camera, none for metadata of another kind (XMP, texts).
     * @param {Uint8Array} head @returns {{who: string[]}|null}
     */
    function told(head) {
      let ex = null; try { ex = parse(head); } catch (_err) { /* EXIF that is broken says nothing */ }
      const text = (v) => (typeof v === 'string' ? v.trim() : '');
      const who = ex ? [ex.artist, ex.owner, ex.copyright, [ex.make, ex.model].filter(Boolean).join(' ')].map(text).filter(Boolean) : [];
      return who.length || (strip(head).byteLength !== head.byteLength && !encoderOnly(head)) ? { who: Array.from(new Set(who)) } : null;
    }
    /** The tags that tell only how the picture is stored: size, resolution, which way up, colours and the format's versions. */
    const STORED = new Set([0x0100, 0x0101, 0x0102, 0x0103, 0x0106, 0x0112, 0x0115, 0x011A, 0x011B, 0x0128, 0x0213, 0x8769, 0x9000, 0x9101, 0xA000, 0xA001, 0xA002, 0xA003, 0xA406]);
    /** Whether a TIFF block holds nothing but such tags; one larger than those need holds something else. @param {Uint8Array} tiff */
    function storedOnly(tiff) {
      if (tiff.length < 8 || tiff.length > 512) return false;
      const little = tiff[0] === 0x49 && tiff[1] === 0x49; if (!little && !(tiff[0] === 0x4D && tiff[1] === 0x4D)) return false;
      const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength); const starts = [view.getUint32(4, little)];
      for (let k = 0; k < starts.length; k++) {
        const start = starts[k]; if (k > 1 || start < 8 || start + 2 > tiff.length) return false;
        const count = view.getUint16(start, little); const end = start + 2 + count * 12; if (end > tiff.length) return false;
        for (let e = start + 2; e < end; e += 12) { const tag = view.getUint16(e, little); if (!STORED.has(tag)) return false; if (tag === 0x8769) starts.push(view.getUint32(e + 8, little)); }
        if (end + 4 <= tiff.length && view.getUint32(end, little)) return false;
      }
      return true;
    }
    /** Whether a Photoshop segment holds only an empty text record and its checksum. @param {Uint8Array} part */
    function emptyRecord(part) {
      const intro = 'Photoshop 3.0\0'; if (part.length > 128 || String.fromCharCode(...part.subarray(0, 14)) !== intro) return false;
      let at = 14; const view = new DataView(part.buffer, part.byteOffset, part.byteLength);
      while (at + 12 <= part.length) {
        if (String.fromCharCode(...part.subarray(at, at + 4)) !== '8BIM' || view.getUint16(at + 6)) return false;
        const id = view.getUint16(at + 4); const size = view.getUint32(at + 8); if (!(id === 0x0404 && !size) && !(id === 0x0425 && size === 16)) return false;
        at += 12 + size;
      }
      return at === part.length;
    }
    /** Whether all that `strip` takes from a JPEG or PNG is what an encoder writes by itself: Safari's canvas does, also in the app's own previews. @param {Uint8Array} bytes */
    function encoderOnly(bytes) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (bytes[0] === 0xFF) {
        for (let at = 2; at + 4 <= bytes.length && bytes[at] === 0xFF && bytes[at + 1] !== 0xDA;) {
          const marker = bytes[at + 1]; const end = at + 2 + view.getUint16(at + 2); const part = bytes.subarray(at + 4, end);
          if (marker === 0xFE || (marker === 0xE1 && !(String.fromCharCode(...part.subarray(0, 6)) === 'Exif\0\0' && storedOnly(part.subarray(6)))) || (marker === 0xED && !emptyRecord(part))) return false;
          at = end;
        }
        return true;
      }
      if (bytes[0] !== 0x89) return false;
      for (let at = 8; at + 12 <= bytes.length;) {
        const size = view.getUint32(at); const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
        if (['tEXt', 'iTXt', 'zTXt', 'tIME'].includes(type) || (type === 'eXIf' && !storedOnly(bytes.subarray(at + 8, at + 8 + size)))) return false;
        at += 12 + size;
      }
      return true;
    }

    /** Which way up a picture is by its EXIF, 2 to 8; 0 for one that stands as it is stored, or does not say. @param {() => any} read */
    function turned(read) { let x = null; try { x = read(); } catch (_err) { /* EXIF that is broken says nothing */ } const v = x && x.orientation; return v && Number.isInteger(v) && v > 1 && v <= 8 ? v : 0; }
    /** The same for the TIFF block of a PNG's eXIf chunk or a WebP's EXIF chunk, which some programs begin as a JPEG's. @param {Uint8Array} block */
    function turnedTiff(block) { return turned(() => parseTiff(String.fromCharCode(...block.subarray(0, 6)) === 'Exif\0\0' ? block.subarray(6) : block)); }
    /** A TIFF block that says only which way up. @param {number} orientation */
    const wayTiff = (orientation) => buildApp1({ orientation }).slice(10);
    /** PNG's checksum (CRC-32) of a chunk's type and data. */
    function crc32(bytes) {
      let c = 0xFFFFFFFF;
      for (const b of bytes) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; }
      return (c ^ 0xFFFFFFFF) >>> 0;
    }
    /** A JPEG without its EXIF, XMP, IPTC and comment segments; the picture, its colour profile and, for one stored turned, which way up it is stay. */
    function stripJpeg(bytes) {
      const kept = [bytes.subarray(0, 2)];
      let at = 2;
      while (at + 4 <= bytes.length && bytes[at] === 0xFF) {
        const marker = bytes[at + 1];
        if (marker === 0xDA) break;
        const size = (bytes[at + 2] << 8) | bytes[at + 3];
        if (marker !== 0xE1 && marker !== 0xED && marker !== 0xFE) kept.push(bytes.subarray(at, at + 2 + size));
        at += 2 + size;
      }
      kept.push(bytes.subarray(at));
      const way = turned(() => parse(bytes)); if (way) kept.splice(1, 0, buildApp1({ orientation: way }));
      return join(kept);
    }
    /** A PNG without its text, time and EXIF chunks; one stored turned keeps which way up it is. */
    function stripPng(bytes) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const kept = [bytes.subarray(0, 8)];
      let at = 8; let way = 0;
      while (at + 12 <= bytes.length) {
        const size = view.getUint32(at);
        const type = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]);
        if (!['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME'].includes(type)) kept.push(bytes.subarray(at, at + 12 + size));
        else if (type === 'eXIf' && !way) way = turnedTiff(bytes.subarray(at + 8, at + 8 + size));
        at += 12 + size;
      }
      if (way) {
        const tiff = wayTiff(way); const chunk = new Uint8Array(12 + tiff.length); const v = new DataView(chunk.buffer);
        v.setUint32(0, tiff.length); chunk.set([0x65, 0x58, 0x49, 0x66], 4); chunk.set(tiff, 8);
        v.setUint32(8 + tiff.length, crc32(chunk.subarray(4, 8 + tiff.length)));
        // After the header, before the picture.
        kept.splice(2, 0, chunk);
      }
      return join(kept);
    }
    /** A WebP without its EXIF and XMP chunks, with the header's size and flags in step; one stored turned keeps which way up it is. */
    function stripWebp(bytes) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const kept = [];
      let at = 12; let way = 0;
      while (at + 8 <= bytes.length) {
        const type = String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
        const size = view.getUint32(at + 4, true);
        const end = at + 8 + size + (size % 2);
        if (type !== 'EXIF' && type !== 'XMP ') kept.push(bytes.slice(at, end));
        else if (type === 'EXIF' && !way) way = turnedTiff(bytes.subarray(at + 8, at + 8 + size));
        at = end;
      }
      const head = kept.find((chunk) => String.fromCharCode(chunk[0], chunk[1], chunk[2], chunk[3]) === 'VP8X');
      if (head) head[8] &= ~0x0C;
      // Only a file with the extended header may say it.
      if (way && head) {
        const tiff = wayTiff(way); const chunk = new Uint8Array(8 + tiff.length + (tiff.length % 2));
        chunk.set([0x45, 0x58, 0x49, 0x46]); new DataView(chunk.buffer).setUint32(4, tiff.length, true); chunk.set(tiff, 8);
        kept.push(chunk); head[8] |= 0x08;
      }
      const body = join(kept);
      const out = new Uint8Array(12 + body.length);
      out.set(bytes.subarray(0, 12));
      out.set(body, 12);
      new DataView(out.buffer).setUint32(4, out.length - 8, true);
      return out;
    }
    function join(parts) {
      const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
      let at = 0;
      for (const p of parts) { out.set(p, at); at += p.length; }
      return out;
    }
    /**
     * A picture without the metadata that can say where and by whom it was taken. One stored turned keeps which way up it is, so that it does not lie down. Other formats come back as they are.
     * @param {Uint8Array|ArrayBuffer} input @returns {Uint8Array}
     */
    function strip(input) {
      const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
      if (bytes[0] === 0xFF && bytes[1] === 0xD8) return stripJpeg(bytes);
      if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) return stripPng(bytes);
      if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45) return stripWebp(bytes);
      return bytes;
    }

    return { parse, told, HEAD, buildApp1, insertApp1, isoDate, strip };
  });
})();
