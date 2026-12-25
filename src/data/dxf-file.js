// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A DXF file as bytes, changed without loss (P-454, decision F631 a). A DXF file is pairs of lines, a group code and its value. The
 * reader (data/dxf) understands some of the objects and turns them into a table and a picture; this module never writes a file
 * from that. It finds where each object lies in the file and replaces only the lines an edit is about, so that everything else (the
 * objects the reader does not know, blocks, dimensions, layouts, dictionaries, proxies, comments, blanks and line ends) follows byte
 * for byte. An edit of nothing gives the same bytes.
 *
 * A binary DXF is changed the same way and stays one: its pairs are a code and a value in the bytes that code has.
 *
 * `dataspatiumDxfFile` is a standalone function without outer references but data/dxf-more's (`more`: the code pages and the binary
 * form), run in a worker for an edit. Object n is row n of the reader's table (`READ`: the kinds the reader gives a row, in the file's order). The operations:
 * `delete`, `move`, `copy`, `layer`, `text` on objects, and `add` a line, a polyline, a circle or a text. A moved dimension takes the block
 * its picture is with it; what cannot be done to an object is refused with a code, never half done. New objects get handles above the
 * file's highest, and a new layer a record cloned from one the file has. The file is untrusted: its size, the pairs and the
 * operations are limited, and a binary DXF that is cut short or damaged is refused.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** @param {any} more */
  function dataspatiumDxfFile(more) {
    'use strict';
    /** Bytes in a file, pairs in it, operations and objects per edit, characters of a text, and points of a new polyline. */
    const LIMITS = { bytes: 268435456, pairs: 60000000, ops: 1000, objects: 200000, text: 20000, points: 10000 };
    /** The kinds the reader (data/dxf) gives a row; the others are kept as they are. */
    const READ = new Set(['3DFACE', 'ARC', 'ATTDEF', 'CIRCLE', 'DIMENSION', 'ELLIPSE', 'HATCH', 'INSERT', 'LINE', 'LWPOLYLINE', 'MTEXT', 'POINT', 'POLYLINE', 'SOLID', 'SPLINE', 'TEXT']);
    const fail = (code) => { throw new Error('dxf:' + code); };
    /** Bytes as one character each, and back. */
    const chars = (bytes, from, to) => { let s = ''; for (let i = from; i < to; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(to, i + 8192))); return s; };
    const bytesOf = (s) => { const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };

    /** \U+XXXX in a value as its character. */
    const unescapeU = (s) => s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));

    /**
     * The pairs of a binary file: where each begins, its code, and its value as the text form has it. A file that ends before its EOF, or
     * has a code whose value nobody can tell the length of, is refused: what comes after could not be kept whole. @param {Uint8Array} bytes
     */
    function binaryPairs(bytes) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const old = more.isOld(bytes);
      let starts = new Int32Array(1 << 14); let n = 0;
      const add = (at) => { if (n === starts.length) { if (n > LIMITS.pairs) fail('size'); const bigger = new Int32Array(n * 2); bigger.set(starts); starts = bigger; } starts[n++] = at; };
      const wide = (at) => (old ? (bytes[at] === 255 ? 3 : 1) : 2);
      const codeAt = (at) => (!old ? view.getInt16(at, true) : bytes[at] === 255 ? view.getInt16(at + 1, true) : bytes[at]);
      const SIZE = { double: 8, int16: 2, int32: 4, int64: 8, bool: 1 };
      let at = 22; let ended = false;
      while (!ended) {
        if (at + 4 > bytes.length) fail('binary');
        const c = codeAt(at); const from = at + wide(at); const form = more.formOf(c); let to = from;
        add(at);
        if (form === 'text') { while (to < bytes.length && bytes[to] !== 0) to++; to++; ended = c === 0 && to - from === 4 && chars(bytes, from, to - 1) === 'EOF'; } else if (form === 'chunk') to = from + 1 + bytes[from]; else if (form) to = from + SIZE[form]; else fail('binary');
        if (to > bytes.length) fail('binary');
        at = to;
      }
      add(at);
      const count = n - 1;
      const from = (p) => starts[Math.min(p, count)];
      const code = (p) => codeAt(starts[p]);
      const raw = (p) => {
        const i = starts[p] + wide(starts[p]); const form = more.formOf(code(p));
        if (form === 'text') return chars(bytes, i, starts[p + 1] - 1);
        if (form === 'double') return String(view.getFloat64(i, true));
        if (form === 'int16') return String(view.getInt16(i, true));
        if (form === 'int32') return String(view.getInt32(i, true));
        if (form === 'int64') return String(view.getBigInt64(i, true));
        if (form === 'bool') return bytes[i] ? '1' : '0';
        let s = ''; for (let k = i + 1; k < starts[p + 1]; k++) s += bytes[k].toString(16).padStart(2, '0').toUpperCase(); return s;
      };
      /** A pair as its bytes: those it had when its value is the same. */
      const written = (x) => {
        if (x.b !== undefined && x.v === x.o) return x.b;
        const form = more.formOf(x.c); const b = new Uint8Array(8); const d = new DataView(b.buffer);
        d.setInt16(0, x.c, true);
        const head = !old ? chars(b, 0, 2) : x.c > 254 ? '\xff' + chars(b, 0, 2) : String.fromCharCode(x.c);
        if (form === 'text') return head + x.v.replace(/\0/g, ' ') + '\0';
        const v = Number(x.v); const most = form === 'int16' ? 32767 : 2147483647;
        if (!Number.isFinite(v) || (form !== 'double' && Math.abs(v) > most) || form === 'chunk' || !form) fail('number');
        if (form === 'double') d.setFloat64(0, v, true); else if (form === 'int16') d.setInt16(0, v, true); else if (form === 'int32') d.setInt32(0, v, true); else if (form === 'int64') d.setBigInt64(0, BigInt(Math.trunc(v)), true); else b[0] = v ? 1 : 0;
        return head + chars(b, 0, SIZE[form]);
      };
      return { count, from, code, raw, value: (p) => raw(p).trim(), pair: (p) => { const v = raw(p); return { c: code(p), a: '', v, o: v, e: '', b: chars(bytes, starts[p], starts[p + 1]) }; }, write: (pairs) => pairs.map(written).join('') };
    }

    /** The pairs of a file in its text form: its lines, two and two. @param {Uint8Array} bytes */
    function textPairs(bytes) {
      let starts = new Int32Array(1 << 16); let n = 0;
      const add = (at) => { if (n === starts.length) { if (n > LIMITS.pairs * 2) fail('size'); const more = new Int32Array(n * 2); more.set(starts); starts = more; } starts[n++] = at; };
      add(0);
      for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i];
        if (b === 10) add(i + 1); else if (b === 13 && bytes[i + 1] !== 10) add(i + 1);
      }
      const lines = starts[n - 1] === bytes.length ? n - 1 : n;
      const count = lines >> 1;
      const from = (line) => (line >= lines ? bytes.length : starts[line]);
      /** A line's end without its line break. */
      const end = (line) => { let e = from(line + 1); const s = from(line); if (e > s && bytes[e - 1] === 10) e--; if (e > s && bytes[e - 1] === 13) e--; return e; };
      const value = (p) => chars(bytes, from(p * 2 + 1), end(p * 2 + 1)).trim();
      const code = (p) => {
        let i = from(p * 2); const e = end(p * 2); let v = 0; let neg = false; let any = false;
        while (i < e && bytes[i] <= 32) i++;
        if (bytes[i] === 45) { neg = true; i++; }
        for (; i < e && bytes[i] >= 48 && bytes[i] <= 57 && v < 1e6; i++) { v = v * 10 + bytes[i] - 48; any = true; }
        return any ? (neg ? -v : v) : NaN;
      };
      const cr = n > 1 && bytes[starts[1] - 1] === 10 ? (starts[1] > 1 && bytes[starts[1] - 2] === 13 ? '\r\n' : '\n') : '\r';
      const eol = n > 1 ? cr : '\r\n';
      return { count, code, value, from: (p) => from(p * 2), raw: (p) => chars(bytes, from(p * 2 + 1), end(p * 2 + 1)),
        /** A pair to be changed: its code, the code's line as it stands, the value and the value's line end. */
        pair: (p) => ({ c: code(p), a: chars(bytes, from(p * 2), from(p * 2 + 1)), v: chars(bytes, from(p * 2 + 1), end(p * 2 + 1)), e: chars(bytes, end(p * 2 + 1), from(p * 2 + 2)) }),
        write: (pairs) => pairs.map((x) => (x.a || String(x.c).padStart(3) + eol) + x.v + (x.e || eol)).join('') };
    }

    /** Where the file's pairs, sections and objects lie. @param {Uint8Array} bytes */
    function scan(bytes) {
      if (bytes.length > LIMITS.bytes) fail('size');
      const binary = chars(bytes, 0, 18) === 'AutoCAD Binary DXF';
      const f = binary ? binaryPairs(bytes) : textPairs(bytes);
      const { count, code, value } = f;
      const sections = {};
      const vars = {};
      let maxHandle = 0; let eof = count;
      let name = '';
      for (let p = 0; p < count; p++) {
        const c = code(p);
        if (c === 5 || c === 105) { const h = parseInt(value(p), 16); if (h > maxHandle) maxHandle = h; continue; }
        if (c === 9 && name === 'HEADER') { vars[value(p)] = p + 1; continue; }
        if (c !== 0) continue;
        const v = value(p);
        if (v === 'SECTION') { name = p + 1 < count && code(p + 1) === 2 ? value(p + 1) : ''; if (name && !sections[name]) sections[name] = { from: p + 2, to: count }; } else if (v === 'ENDSEC') { if (sections[name] && sections[name].to === count) sections[name].to = p; name = ''; } else if (v === 'EOF') { eof = p; break; }
      }
      if (!sections.ENTITIES) fail('notdxf');
      return Object.assign(f, { binary, eof, sections, vars, maxHandle });
    }

    /**
     * The objects between two pairs: a polyline with its vertices and an insertion with its attributes are one each.
     * @returns {Array<{type: string, from: number, to: number}>}
     */
    function objectsIn(f, from, to) {
      const out = [];
      let open = '';
      for (let p = from; p < to; p++) {
        if (f.code(p) !== 0) continue;
        const type = f.value(p);
        const last = out[out.length - 1];
        const part = (open === 'POLYLINE' && (type === 'VERTEX' || type === 'SEQEND')) || (open === 'INSERT' && (type === 'ATTRIB' || type === 'SEQEND'));
        if (last && !part) last.to = p;
        if (part) { if (type === 'SEQEND') open = 'done'; continue; }
        out.push({ type, from: p, to });
        open = type;
      }
      return out;
    }

    /** An object's pairs, to be changed. */
    function pairsOf(f, o) { const out = []; for (let p = o.from; p < o.to; p++) out.push(f.pair(p)); return out; }
    const pair = (_f, c, v) => ({ c, a: '', v: String(v), e: '' });
    /** A number as a file writes it: no exponent, sixteen figures. */
    const figure = (v) => { const s = String(Number(Number(v).toPrecision(16))); return /e/i.test(s) ? Number(v).toFixed(16).replace(/\.?0+$/, '') : s; };
    const shift = (x, d) => { const v = Number(x.v); if (d && Number.isFinite(v)) x.v = figure(v + d); };

    /** The codes whose x (and y ten above) are places, by kind; the others are directions, sizes or the reader's concern below. */
    const PLACES = { LINE: [10, 11], POINT: [10], CIRCLE: [10], ARC: [10], ELLIPSE: [10], TEXT: [10, 11], ATTRIB: [10, 11], ATTDEF: [10, 11], INSERT: [10], SOLID: [10, 11, 12, 13], TRACE: [10, 11, 12, 13], '3DFACE': [10, 11, 12, 13], LWPOLYLINE: [10], VERTEX: [10], MTEXT: [10], SPLINE: [10, 11], DIMENSION: [10, 11, 13, 14, 15, 16] };
    /** The kinds whose places are in the object's own plane, where a mirrored extrusion (0, 0, -1) turns x round. */
    const OWN_PLANE = new Set(['CIRCLE', 'ARC', 'TEXT', 'ATTRIB', 'ATTDEF', 'INSERT', 'SOLID', 'TRACE', 'LWPOLYLINE', 'HATCH', 'POLYLINE']);

    /** Moves an object's pairs, records and all. @param {Array<any>} pairs @param {number} dx @param {number} dy */
    function movePairs(pairs, dx, dy) {
      const records = [];
      for (const x of pairs) { if (x.c === 0) records.push({ type: x.v.trim(), list: [] }); else if (records.length) records[records.length - 1].list.push(x); }
      let sx = 1;
      for (const r of records) {
        const get = (c) => { const x = r.list.find((y) => y.c === c); return x ? Number(x.v) : 0; };
        const flat = r.type === 'POLYLINE' && !(get(70) & 0x58);
        if (r.type !== 'VERTEX') {
          const z = r.list.find((x) => x.c === 230);
          const tilted = (OWN_PLANE.has(r.type) && r.type !== 'POLYLINE') || flat || r.type === 'DIMENSION';
          sx = 1;
          if (z && tilted) {
            if (Math.abs(get(210)) > 1e-9 || Math.abs(get(220)) > 1e-9) fail('tilted');
            if (Number(z.v) < 0) { if (r.type === 'DIMENSION') fail('tilted'); sx = -1; }
          }
        }
        if (r.type === 'POLYLINE' || r.type === 'SEQEND') continue;
        // A mesh's face lists vertices by number; its own place is always 0, 0.
        if (r.type === 'VERTEX' && (get(70) & 128) && !(get(70) & 64)) continue;
        if (r.type === 'HATCH') { moveHatch(r.list, dx * sx, dy); continue; }
        const places = PLACES[r.type];
        if (!places) fail('kind');
        let embedded = false;
        for (const x of r.list) {
          // The columns of an MTEXT repeat its place as 11 and its direction as 10.
          if (x.c === 101) { embedded = true; continue; }
          if (x.c >= 1000) break;
          const c = embedded ? x.c - 1 : x.c;
          if (embedded && c !== 10 && c !== 20) continue;
          if (places.includes(c)) shift(x, dx * sx); else if (places.includes(c - 10)) shift(x, dy);
        }
      }
    }
    /** A hatch: its boundaries' points and its seeds; an ellipse's axis is a direction, and the head's point its height. */
    function moveHatch(list, dx, dy) {
      let on = false; let poly = false; let edge = 0; let edges = false;
      for (const x of list) {
        if (x.c >= 1000) break;
        if (x.c === 91) { on = true; continue; }
        if (!on) continue;
        if (x.c === 92) { poly = (Number(x.v) & 2) !== 0; edge = 0; edges = !poly; } else if (x.c === 72 && edges) edge = Number(x.v); else if (x.c === 75 || x.c === 97) { if (x.c === 75) { edges = false; edge = 0; } } else if (x.c === 10) shift(x, dx); else if (x.c === 20) shift(x, dy);
        else if (edge === 1 || edge === 4) { if (x.c === 11) shift(x, dx); else if (x.c === 21) shift(x, dy); }
      }
    }

    /**
     * A file changed by operations on its objects. @param {Uint8Array} bytes
     * @param {Array<any>} ops {op: 'delete'|'move'|'copy'|'layer'|'text'|'add', ids?, dx?, dy?, layer?, text?, type?, points?, closed?, radius?, height?}
     * @returns {{bytes: Uint8Array, from: number[], added: number, kept: number}} `from` the row each row of the new file was (0 a new
     *   one), `kept` the objects the reader has no row for
     */
    function edit(bytes, ops) {
      if (!Array.isArray(ops) || ops.length > LIMITS.ops) fail('ops');
      const f = scan(bytes);
      const plainText = f.binary ? more.fromBinary(bytes) : bytes;
      const { label: encoding, table: dos } = more.encodingOf(plainText);
      const version = f.vars.$ACADVER !== undefined ? f.value(f.vars.$ACADVER) : 'AC1009';
      const own = /^AC10(1[2-9]|[2-9]\d)/.test(version);
      const utf8 = encoding === 'utf-8' && version >= 'AC1021';
      const all = objectsIn(f, f.sections.ENTITIES.from, f.sections.ENTITIES.to);
      const rows = all.filter((o) => READ.has(o.type));
      const raw = (p) => { const s = f.raw(p); return unescapeU(/[\x80-\xff]/.test(s) ? more.decodeIn(bytesOf(s), encoding, dos) : s).trim(); };
      /** The letters of a file of MS-DOS's time, which knows no other way to write them: its page's, when it is in it or names it. */
      const page = dos || (!utf8 && !own && !plainText.some((b) => b > 127) ? more.pageOf(plainText).table : '');
      /** A file that says it is in ANSI_1252 and is: its texts take that page's letters as they are, which QGIS reads and \U+XXXX it does not. */
      const latin = !utf8 && f.vars.$DWGCODEPAGE !== undefined && /^ansi_1252$/i.test(f.value(f.vars.$DWGCODEPAGE).trim()) && (encoding === 'windows-1252' || !plainText.some((b) => b > 127));
      /** Text as this file holds it, one character per byte: UTF-8 from AutoCAD 2007, before that ASCII with \U+XXXX (in a layer's name always), but in a page of MS-DOS that page's own letters. */
      const put = (s, name = false) => {
        const clean = String(s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\^/g, '^ ');
        if (utf8) { const b = new TextEncoder().encode(clean); return chars(b, 0, b.length); }
        return Array.from(clean).map((ch) => { const cp = ch.codePointAt(0) || 0; const at = cp > 127 && page ? page.indexOf(ch) : -1; return at >= 0 ? String.fromCharCode(128 + at) : cp < 127 || (latin && !name && cp >= 160 && cp < 256) ? ch : cp > 0xffff ? '?' : '\\U+' + cp.toString(16).toUpperCase().padStart(4, '0'); }).join('');
      };
      let handle = Math.max(f.maxHandle, f.vars.$HANDSEED !== undefined ? parseInt(f.value(f.vars.$HANDSEED), 16) - 1 || 0 : 0);
      let handled = false;
      const nextHandle = () => { handled = true; handle++; if (handle > Number.MAX_SAFE_INTEGER) fail('handles'); return handle.toString(16).toUpperCase(); };

      /** Pairs put in the place of pairs from–to. @type {Array<{from: number, to: number, text: string}>} */
      const patches = [];
      /** @type {Map<number, any[]>} */ const touched = new Map();
      const gone = new Set();
      /** @type {Array<{pairs: any[], from: number}>} */ const appended = [];
      const at = (id) => { const o = rows[id - 1]; if (!o || gone.has(id)) fail('object'); if (!touched.has(id)) touched.set(id, pairsOf(f, o)); return touched.get(id); };
      let used = 0;
      const each = (op) => { const ids = Array.isArray(op.ids) ? Array.from(new Set(op.ids.map(Number))) : []; used += ids.length; if (!ids.length) fail('object'); if (used > LIMITS.objects) fail('ops'); for (const id of ids) if (!Number.isInteger(id) || id < 1 || id > rows.length) fail('object'); return ids; };
      const number = (v, max = 1e12) => { const n = Number(v); if (v === null || v === undefined || v === '' || !Number.isFinite(n) || Math.abs(n) > max) fail('number'); return n; };

      // ---- blocks: a dimension's picture, moved with it ------------------------------------------------------------------
      let blocks = null;
      const blockOf = (name) => {
        if (!blocks) {
          blocks = new Map();
          const s = f.sections.BLOCKS;
          let cur = null;
          for (let p = s ? s.from : 0; s && p < s.to; p++) {
            if (f.code(p) === 0) { const v = f.value(p); if (v === 'BLOCK') cur = { name: '', head: p, from: 0, to: 0 }; else if (cur && !cur.from) cur.from = p; if (v === 'ENDBLK' && cur) { cur.to = p; if (!cur.from) cur.from = p; blocks.set(cur.name.toUpperCase(), cur); cur = null; } } else if (cur && !cur.from && f.code(p) === 2) cur.name = f.value(p);
          }
        }
        return blocks.get(String(name).toUpperCase()) || null;
      };
      /** @type {Map<string, {block: any, dx: number, dy: number}>} */ const pictures = new Map();
      const moveOne = (pairs, dx, dy) => {
        movePairs(pairs, dx, dy);
        if (pairs[0].v.trim() !== 'DIMENSION') return;
        const name = (pairs.find((x) => x.c === 2) || { v: '' }).v.trim();
        const block = name ? blockOf(name) : null;
        if (!block) return;
        const was = pictures.get(name) || { block, dx: 0, dy: 0 };
        pictures.set(name, { block, dx: was.dx + dx, dy: was.dy + dy });
      };

      // ---- layers --------------------------------------------------------------------------------------------------------
      let table = null; const newLayers = [];
      const layers = () => {
        if (table) return table;
        table = { names: new Map(), end: -1, count: -1, first: null };
        const s = f.sections.TABLES; let inside = false; let rec = null;
        for (let p = s ? s.from : 0; s && p < s.to; p++) {
          const c = f.code(p);
          if (c === 0) {
            const v = f.value(p);
            if (v === 'TABLE') inside = p + 1 < s.to && f.code(p + 1) === 2 && f.value(p + 1) === 'LAYER';
            if (rec) { rec.to = p; rec = null; }
            if (inside && v === 'LAYER') { rec = { type: 'LAYER', from: p, to: p }; table.first = table.first || rec; }
            if (inside && v === 'ENDTAB') { table.end = p; break; }
          } else if (inside && c === 70 && !rec && table.count < 0) table.count = p;
          else if (rec && c === 2) table.names.set(raw(p).toUpperCase(), f.raw(p));
        }
        return table;
      };
      /** The layer's name as the file writes it; one the file has no record of gets a record like the first's, white and continuous. */
      const layerOf = (name) => {
        const clean = String(name === undefined || name === null ? '' : name).replace(/[\u0000-\u001f\u007f<>/\\":;?*|=`,]/g, '_').trim().slice(0, 255);
        if (!clean) fail('layer');
        const t = layers();
        const key = clean.toUpperCase();
        if (t.names.has(key)) return t.names.get(key);
        const written = put(clean, true);
        t.names.set(key, written);
        if (t.end >= 0) {
          if (t.first) {
            const rec = plain(pairsOf(f, t.first)).filter((x) => x.c < 1000);
            for (const x of rec) { if (x.c === 2) x.v = written; else if (x.c === 70) x.v = '0'; else if (x.c === 62) x.v = '7'; else if (x.c === 5) x.v = nextHandle(); else if (x.c === 6) x.v = 'CONTINUOUS'; }
            newLayers.push(rec.filter((x) => x.c !== 420 && x.c !== 430));
          } else if (!own) newLayers.push([pair(f, 0, 'LAYER'), pair(f, 2, written), pair(f, 70, 0), pair(f, 62, 7), pair(f, 6, 'CONTINUOUS')]);
        }
        return written;
      };
      /** A copy without what is the original's own: reactors and its dictionary (the groups in 102). */
      const plain = (pairs) => { let inside = false; return pairs.filter((x) => { if (x.c === 102) { inside = x.v.trim().startsWith('{'); return false; } return !inside; }).map((x) => Object.assign({}, x)); };

      /** A copied hatch no longer follows the outline the first one was made from. */
      const loose = (pairs) => {
        let refs = 0;
        for (let i = 0; i < pairs.length; i++) {
          const x = pairs[i];
          if (x.c === 71) x.v = '0'; else if (x.c === 97 && pairs[i + 1] && pairs[i + 1].c === 330) { refs = Number(x.v) || 0; x.v = '0'; while (refs-- > 0 && pairs[i + 1] && pairs[i + 1].c === 330) pairs.splice(i + 1, 1); } else if (x.c === 75) break;
        }
      };

      // ---- texts ---------------------------------------------------------------------------------------------------------
      const setText = (pairs, text) => {
        const type = pairs[0].v.trim();
        const s = String(text === undefined || text === null ? '' : text);
        if (!s.trim() || s.length > LIMITS.text) fail('text');
        if (type === 'TEXT') { const x = pairs.find((y) => y.c === 1); if (!x) fail('text'); x.v = put(s); return; }
        if (type !== 'MTEXT') fail('kind');
        const coded = s.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/[\\{}]/g, (c) => '\\' + c)).map((l) => put(l)).join('\\P');
        // At most 250 characters in a group, never cut inside a \U+XXXX or a character of several bytes.
        const parts = coded.match(/\\U\+[0-9A-F]{4}|\\.|[\xc0-\xff][\x80-\xbf]+|[^]/g) || [];
        const chunks = ['']; for (const part of parts) { if (chunks[chunks.length - 1].length + part.length > 250) chunks.push(''); chunks[chunks.length - 1] += part; }
        const first = pairs.findIndex((y) => y.c === 3 || y.c === 1);
        if (first < 0) fail('text');
        const stop = pairs.findIndex((y) => y.c === 101 || y.c >= 1000);
        for (let i = (stop < 0 ? pairs.length : stop) - 1; i >= first; i--) if (pairs[i].c === 3 || pairs[i].c === 1) pairs.splice(i, 1);
        pairs.splice(first, 0, ...chunks.map((c, i) => pair(f, i < chunks.length - 1 ? 3 : 1, c)));
      };

      // ---- new objects ---------------------------------------------------------------------------------------------------
      let owner;
      const ownerOf = () => {
        if (owner !== undefined) return owner;
        owner = '';
        const s = f.sections.TABLES; let h = ''; let inside = false;
        for (let p = s ? s.from : 0; s && p < s.to; p++) {
          const c = f.code(p);
          if (c === 0) { inside = f.value(p) === 'BLOCK_RECORD'; h = ''; } else if (inside && c === 5) h = f.value(p); else if (inside && c === 2 && /^\*MODEL_SPACE$/i.test(f.value(p))) { owner = h; break; }
        }
        return owner;
      };
      const make = (op) => {
        const type = String(op.type || '');
        const layer = layerOf(op.layer === undefined || op.layer === null || op.layer === '' ? '0' : op.layer);
        const pts = (Array.isArray(op.points) ? op.points : []).map((q) => [number(q && q[0]), number(q && q[1])]);
        if (pts.length > LIMITS.points) fail('ops');
        const lw = type === 'POLYLINE' && version >= 'AC1014';
        const out = [];
        const head = (kind, sub, parent) => {
          const h = own ? nextHandle() : '';
          out.push(pair(f, 0, kind));
          if (own) { out.push(pair(f, 5, h)); if (parent || ownerOf()) out.push(pair(f, 330, parent || ownerOf())); out.push(pair(f, 100, 'AcDbEntity')); }
          out.push(pair(f, 8, layer));
          if (own) for (const name of sub) out.push(pair(f, 100, name));
          return h;
        };
        const point = (c, q) => { out.push(pair(f, c, figure(q[0])), pair(f, c + 10, figure(q[1]))); };
        if (type === 'LINE') { if (pts.length !== 2) fail('points'); head('LINE', ['AcDbLine']); point(10, pts[0]); out.push(pair(f, 30, 0)); point(11, pts[1]); out.push(pair(f, 31, 0)); } else if (type === 'CIRCLE') {
          if (pts.length !== 1) fail('points');
          const r = number(op.radius); if (r <= 0) fail('number');
          head('CIRCLE', ['AcDbCircle']); point(10, pts[0]); out.push(pair(f, 30, 0), pair(f, 40, figure(r)));
        } else if (type === 'TEXT') {
          if (pts.length !== 1) fail('points');
          const height = number(op.height); if (height <= 0) fail('number');
          const s = String(op.text || ''); if (!s.trim() || s.length > LIMITS.text) fail('text');
          head('TEXT', ['AcDbText']); point(10, pts[0]); out.push(pair(f, 30, 0), pair(f, 40, figure(height)), pair(f, 1, put(s)));
          if (own) out.push(pair(f, 100, 'AcDbText'));
        } else if (type === 'POLYLINE') {
          if (pts.length < 2) fail('points');
          if (lw) { head('LWPOLYLINE', ['AcDbPolyline']); out.push(pair(f, 90, pts.length), pair(f, 70, op.closed ? 1 : 0)); for (const q of pts) point(10, q); } else {
            const h = head('POLYLINE', ['AcDb2dPolyline']); out.push(pair(f, 66, 1), pair(f, 10, 0), pair(f, 20, 0), pair(f, 30, 0), pair(f, 70, op.closed ? 1 : 0));
            for (const q of pts) { head('VERTEX', ['AcDbVertex', 'AcDb2dVertex'], h); point(10, q); out.push(pair(f, 30, 0)); }
            head('SEQEND', [], h);
          }
        } else fail('kind');
        return out;
      };

      // ---- the operations ------------------------------------------------------------------------------------------------
      for (const op of ops) {
        switch (op && op.op) {
          case 'delete': for (const id of each(op)) { at(id); gone.add(id); touched.delete(id); } break;
          case 'move': { const dx = number(op.dx); const dy = number(op.dy); for (const id of each(op)) moveOne(at(id), dx, dy); break; }
          case 'copy': {
            const dx = number(op.dx); const dy = number(op.dy);
            for (const id of each(op)) {
              const pairs = plain(at(id));
              // Its picture is a block of its own; a copy would show the first's.
              if (pairs[0].v.trim() === 'DIMENSION') fail('dimension');
              if (pairs[0].v.trim() === 'HATCH') loose(pairs);
              // A text in columns names its other columns in AutoCAD's own extra data: the copy is a text of its own.
              if (pairs[0].v.trim() === 'MTEXT') { const a = pairs.findIndex((x) => x.c === 1001 && x.v.trim() === 'ACAD'); if (a >= 0) { let b = a + 1; while (b < pairs.length && pairs[b].c !== 1001) b++; pairs.splice(a, b - a); } }
              movePairs(pairs, dx, dy);
              const mine = new Map();
              let kind = '';
              for (const x of pairs) {
                if (x.c === 0) kind = x.v.trim();
                else if (x.c === 5) { const old = x.v.trim().toUpperCase(); x.v = nextHandle(); mine.set(old, x.v); } else if (x.c === 330 && kind !== 'HATCH' && mine.has(x.v.trim().toUpperCase())) x.v = mine.get(x.v.trim().toUpperCase());
              }
              appended.push({ pairs, from: 0 });
            }
            break;
          }
          case 'layer': { const layer = layerOf(op.layer); for (const id of each(op)) for (const x of at(id)) if (x.c === 8) x.v = layer; break; }
          case 'text': for (const id of each(op)) setText(at(id), op.text); break;
          case 'add': used++; appended.push({ pairs: make(op), from: 0 }); break;
          default: fail('ops');
        }
      }

      // ---- the new file --------------------------------------------------------------------------------------------------
      for (const [id, pairs] of touched) patches.push({ from: rows[id - 1].from, to: rows[id - 1].to, text: f.write(pairs) });
      for (const id of gone) patches.push({ from: rows[id - 1].from, to: rows[id - 1].to, text: '' });
      for (const { block, dx, dy } of pictures.values()) {
        for (const o of objectsIn(f, block.from, block.to)) { const pairs = pairsOf(f, o); if (o.type === 'DIMENSION') fail('dimension'); movePairs(pairs, dx, dy); patches.push({ from: o.from, to: o.to, text: f.write(pairs) }); }
      }
      if (appended.length) patches.push({ from: f.sections.ENTITIES.to, to: f.sections.ENTITIES.to, text: appended.map((x) => f.write(x.pairs)).join('') });
      if (newLayers.length) {
        patches.push({ from: table.end, to: table.end, text: newLayers.map(f.write).join('') });
        if (table.count >= 0) { const [x] = pairsOf(f, { from: table.count, to: table.count + 1 }); if (Number(x.v) >= 0) { x.v = String(Number(x.v) + newLayers.length); patches.push({ from: table.count, to: table.count + 1, text: f.write([x]) }); } }
      }
      if (handled && f.vars.$HANDSEED !== undefined) { const p = f.vars.$HANDSEED; const [x] = pairsOf(f, { from: p, to: p + 1 }); x.v = (handle + 1).toString(16).toUpperCase(); patches.push({ from: p, to: p + 1, text: f.write([x]) }); }
      patches.sort((a, b) => a.from - b.from || a.to - b.to);
      const parts = []; let last = 0; let size = 0;
      const push = (b) => { if (b.length) { parts.push(b); size += b.length; } };
      for (const x of patches) {
        const start = f.from(x.from);
        if (start < last) fail('overlap');
        push(bytes.subarray(last, start)); push(bytesOf(x.text));
        last = f.from(x.to);
      }
      push(bytes.subarray(last));
      if (size > LIMITS.bytes) fail('size');
      const out = new Uint8Array(size); let o = 0;
      for (const b of parts) { out.set(b, o); o += b.length; }
      return { bytes: out, from: rows.map((_o, i) => i + 1).filter((id) => !gone.has(id)).concat(appended.map((x) => x.from)), added: appended.length, kept: all.length - rows.length };
    }

    /** The kinds of a file's objects in the order of the rows, and the ones without a row counted by kind. */
    function kindsOf(bytes) {
      const f = scan(bytes);
      const other = {}; const rows = [];
      for (const o of objectsIn(f, f.sections.ENTITIES.from, f.sections.ENTITIES.to)) if (READ.has(o.type)) rows.push(o.type); else other[o.type] = (other[o.type] || 0) + 1;
      return { rows, other };
    }
    return { LIMITS, edit, kindsOf };
  }

  function dataspatiumDxfFileWorker() {
    'use strict';
    const g = /** @type {any} */ (globalThis);
    const lib = g.__dmDxfFile();
    self.onmessage = (ev) => {
      const msg = ev.data || {};
      if (!msg.bytes) return;
      try {
        const out = lib.edit(msg.bytes, msg.ops);
        g.postMessage({ ok: true, result: out }, [out.bytes.buffer]);
      } catch (err) { g.postMessage({ ok: false, error: String((err && err.message) || err) }); }
    };
    g.__dataspatium.ready.then(() => g.postMessage({ ready: true }));
  }

  D.define('data/dxf-file', ['data/dxf-more', 'platform/turns'], (more, turns) => {
    const lib = dataspatiumDxfFile(more);
    /** What a refusal says, by its code. */
    const words = (message) => { const m = /dxf:(\w+)/.exec(String(message).replace('toobig', 'dxf:size')); return m ? D.t('dxf.err.' + m[1]) : String(message); };
    const saying = (fn) => { try { return fn(); } catch (err) { throw new Error(words((err && err.message) || err)); } };

    /**
     * A file changed, in a worker of its own. @param {Uint8Array} bytes @param {any[]} ops see dataspatiumDxfFile's edit
     * @returns {Promise<{bytes: Uint8Array, from: number[], added: number, kept: number}>}
     */
    async function edit(bytes, ops) {
      const copy = await turns.copy(bytes);
      return new Promise((resolve, reject) => {
        const source = `${more.source}\nglobalThis.__dmDxfFile = () => (${dataspatiumDxfFile.toString()})(dataspatiumDxfMore());\n${D.workers.functionSource(dataspatiumDxfFileWorker)}`;
        const worker = D.workers.create({ namespace: 'dxf-file', source, name: 'dxf-file', net: 'none' });
        const done = (fn, v) => { worker.terminate(); fn(v); };
        worker.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.ready) { worker.postMessage({ bytes: copy, ops }, [copy.buffer]); return; }
          if (msg.ok) done(resolve, msg.result); else if (msg.ok === false) done(reject, new Error(words(msg.error)));
        };
        worker.onerror = (ev) => done(reject, new Error(String((ev && ev.message) || 'DXF worker')));
      });
    }
    return { LIMITS: lib.LIMITS, edit, words, decode: (bytes) => saying(() => more.decode(bytes)), kindsOf: (bytes) => saying(() => lib.kindsOf(bytes)) };
  });
})();
