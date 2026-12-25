// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the DXF reader (data/dxf) reads beyond dxf-parser's own objects, as one standalone function put into its worker:
 * - `decode`: a file's bytes as text. A binary DXF becomes its text form first; UTF-8 is told by the bytes, else the code page in
 *   $DWGCODEPAGE holds (files before AutoCAD 2007), MS-DOS's among them, and Windows-1252 when the file names none.
 * - `prepare`: one pass over the text for the kinds of objects, the layouts and the meshes among the polylines; \U+XXXX and \M+nXXXX
 *   become their characters.
 * - `register`: readers for leaders, multilines, faces, meshes, polyfaces, traces, tables, an insert's own texts, lines without an end
 *   (`endless`) and a layout's viewports. An object they read has `sub`, the plain objects it is drawn as. An object drawn in a plane of
 *   its own (a mirrored one lies in the plane seen from behind) has `ocs`, the matrix from there, and a text seen from behind `turn`.
 * - `arrange`: the objects in the order of the table. Those only read here come last, so that the numbers of the others are the same as
 *   before them, and each object on a layout says so (`layout`); the layouts that lie in blocks are taken out of them.
 * - `facts`: the layouts, what could not be read (`unread`, by kind) and what data/dxf-place proposes the unit and the place from.
 * The file is untrusted: its size, the vertices and the edges of a mesh are limited, and a count in it is never trusted.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumDxfMore() {
    'use strict';
    /** Bytes in a file, vertices of a mesh, lines a mesh is drawn with, and kinds told as unread. */
    const LIMITS = { bytes: 268435456, vertices: 1000000, edges: 300000, kinds: 50 };
    const SENTINEL = 'AutoCAD Binary DXF\r\n\x1a\0';
    /** The code pages $DWGCODEPAGE names as the browser knows them; those of MS-DOS, which it does not, as their upper halves. */
    const PAGES = { '874': 'windows-874', '932': 'shift_jis', '936': 'gbk', '949': 'euc-kr', '950': 'big5', '1250': 'windows-1250', '1251': 'windows-1251', '1252': 'windows-1252', '1253': 'windows-1253', '1254': 'windows-1254', '1255': 'windows-1255', '1256': 'windows-1256', '1257': 'windows-1257', '1258': 'windows-1258', '866': 'ibm866', 'iso8859-1': 'windows-1252', 'iso8859-2': 'iso-8859-2', 'iso8859-5': 'iso-8859-5', 'iso8859-7': 'iso-8859-7', 'iso8859-9': 'windows-1254', 'mac-roman': 'macintosh' };
    const DOS437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
    const DOS = { '437': DOS437, '865': DOS437.replace('¢£¥', 'ø£Ø').replace('»', '¤'),
      '850': 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´­±‗¾¶§÷¸°¨·¹³²■ ' };

    // ---- the text --------------------------------------------------------------------------------------------------------
    const isBinary = (b) => { for (let i = 0; i < 18; i++) if (b[i] !== SENTINEL.charCodeAt(i)) return false; return true; };
    /** Before R13 a code is one byte (255 and two bytes for the long ones), since then always two. */
    const isOld = (b) => b[22] === 0 && b[23] !== 0;
    /** How a value is written in a binary file, by its group code; '' for a code that has none. */
    function formOf(c) {
      if (c === 1004 || (c >= 310 && c < 320)) return 'chunk';
      if ((c >= 0 && c < 10) || (c >= 100 && c < 110) || (c >= 300 && c < 370) || (c >= 390 && c < 400) || (c >= 410 && c < 420) || (c >= 430 && c < 440) || (c >= 470 && c < 482) || c === 999 || (c >= 1000 && c < 1010)) return 'text';
      if ((c >= 10 && c < 60) || (c >= 110 && c < 150) || (c >= 210 && c < 240) || (c >= 460 && c < 470) || (c >= 1010 && c < 1060)) return 'double';
      if ((c >= 60 && c < 80) || (c >= 170 && c < 180) || (c >= 270 && c < 290) || (c >= 370 && c < 390) || (c >= 400 && c < 410) || (c >= 1060 && c < 1071)) return 'int16';
      if ((c >= 90 && c < 100) || (c >= 420 && c < 430) || (c >= 440 && c < 460) || c === 1071) return 'int32';
      if (c >= 160 && c < 170) return 'int64';
      return c >= 290 && c < 300 ? 'bool' : '';
    }
    /** A binary DXF as the bytes of its text form; a file cut short as far as it goes. @param {Uint8Array} b */
    function fromBinary(b) {
      const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
      let out = new Uint8Array(b.length * 2 + 64); let n = 0;
      const room = (k) => { if (n + k > out.length) { if (n + k > LIMITS.bytes * 4) throw new Error('toobig'); const more = new Uint8Array((n + k) * 2); more.set(out); out = more; } };
      const put = (s) => { room(s.length + 2); for (let i = 0; i < s.length; i++) out[n++] = s.charCodeAt(i); out[n++] = 10; };
      let i = 22; const old = isOld(b); let ended = false;
      try {
        while (i < b.length && !ended) {
          let code = 0;
          if (!old) { code = view.getInt16(i, true); i += 2; } else if (b[i] === 255) { code = view.getInt16(i + 1, true); i += 3; } else code = b[i++];
          const form = formOf(code); let value = '';
          if (form === 'text') {
            const from = i; while (i < b.length && b[i] !== 0) i++;
            if (i >= b.length) break;
            put(String(code)); room(i - from + 1);
            for (let k = from; k < i; k++) out[n++] = b[k] === 10 || b[k] === 13 ? 32 : b[k];
            out[n++] = 10; i++;
            ended = code === 0 && i - from === 4 && b[from] === 69 && b[from + 1] === 79 && b[from + 2] === 70;
            continue;
          }
          if (form === 'double') { value = String(view.getFloat64(i, true)); i += 8; } else if (form === 'int16') { value = String(view.getInt16(i, true)); i += 2; } else if (form === 'int32') { value = String(view.getInt32(i, true)); i += 4; } else if (form === 'int64') { value = String(view.getBigInt64(i, true)); i += 8; } else if (form === 'bool') value = b[i++] ? '1' : '0';
          else if (form === 'chunk') { const k = b[i++]; for (let q = 0; q < k && i + q < b.length; q++) value += b[i + q].toString(16).padStart(2, '0'); i += k; } else break;
          put(String(code)); put(value);
        }
      } catch (err) { if (!(err instanceof RangeError)) throw err; }
      // SEQEND first: dxf-parser reads on for ever in a polyline that has no end.
      if (!ended) { put('0'); put('SEQEND'); put('0'); put('ENDSEC'); put('0'); put('EOF'); }
      return out.subarray(0, n);
    }
    /** The code page a file's header names: a TextDecoder's label, or for one of MS-DOS `table`, its upper half. @param {Uint8Array} bytes the text form */
    function pageOf(bytes) {
      const head = new TextDecoder('windows-1252').decode(bytes.subarray(0, 65536));
      const named = (/\$DWGCODEPAGE\s+3\s+([\w-]+)/.exec(head) || ['', ''])[1].toLowerCase().replace(/^(ansi_|dos)/, '');
      const own = (o) => Object.prototype.hasOwnProperty.call(o, named);
      return { label: own(DOS) ? '' : own(PAGES) ? PAGES[named] : 'windows-1252', table: own(DOS) ? DOS[named] : '' };
    }
    /** How the text of a file in its text form is written, and that text when it is UTF-8 or UTF-16. @param {Uint8Array} bytes */
    function encodingOf(bytes) {
      if (bytes[0] === 0xff && bytes[1] === 0xfe) return { label: 'utf-16le', table: '' };
      if (bytes[0] === 0xfe && bytes[1] === 0xff) return { label: 'utf-16be', table: '' };
      const utf8 = new TextDecoder('utf-8').decode(bytes);
      let bad = 0; let good = 0;
      for (let i = 0; i < utf8.length; i++) { const c = utf8.charCodeAt(i); if (c === 0xfffd) bad++; else if (c > 127) good++; }
      return !bad || good > bad * 4 ? { label: 'utf-8', table: '', text: utf8 } : pageOf(bytes);
    }
    /** A DXF file's text. @param {Uint8Array} input @returns {string} */
    function decode(input) {
      if (input.length > LIMITS.bytes) throw new Error('toobig');
      const bytes = isBinary(input) ? fromBinary(input) : input;
      const { label, table, text } = encodingOf(bytes);
      return text === undefined ? decodeIn(bytes, label, table) : text;
    }
    /** @param {Uint8Array} bytes @param {string} label @param {string} table */
    function decodeIn(bytes, label, table) {
      if (!table) return new TextDecoder(label).decode(bytes);
      const out = [];
      for (let i = 0; i < bytes.length; i += 8192) {
        const codes = bytes.subarray(i, i + 8192); const chars = new Uint16Array(codes.length);
        for (let k = 0; k < codes.length; k++) chars[k] = codes[k] < 128 ? codes[k] : table.charCodeAt(codes[k] - 128);
        out.push(String.fromCharCode.apply(null, chars));
      }
      return out.join('');
    }
    const MIF = { 1: 'shift_jis', 2: 'big5', 3: 'euc-kr', 5: 'gbk' };
    /** \U+XXXX and \M+nXXXX as their characters; never a control sign or a line break, which would shift the pairs. */
    function unescape(text) {
      const keep = (c) => c >= 0xa0 && c !== 0x2028 && c !== 0x2029;
      let s = text;
      if (s.includes('\\U+')) s = s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, h) => { const c = parseInt(h, 16); return keep(c) ? String.fromCharCode(c) : m; });
      if (s.includes('\\M+')) s = s.replace(/\\M\+([1235])([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})/g, (m, n, a, b) => { const c = new TextDecoder(MIF[n]).decode(Uint8Array.of(parseInt(a, 16), parseInt(b, 16))); return c.length === 1 && keep(c.charCodeAt(0)) && c !== '�' ? c : m; });
      return s;
    }

    // ---- one pass over the text ------------------------------------------------------------------------------------------
    /** A polyline that is a mesh or a polyface goes to its own reader by this name. */
    const MESH = 'DM_POLYMESH';
    const counts = new Map(); const blockOf = new Map(); const frozen = new Set(); const styles = new Map(); let named = []; let parser = null; let sheets = [];
    /** The pairs from a place in the text to the next object. */
    function pairsAt(text, from) {
      const out = []; let i = from;
      const next = () => { let e = i; while (e < text.length && text[e] !== '\n' && text[e] !== '\r') e++; const s = text.slice(i, e).trim(); i = e + (text[e] === '\r' && text[e + 1] === '\n' ? 2 : 1); return s; };
      next();
      while (i < text.length && out.length < 5000) { const code = Number(next()); if (!code) break; out.push([code, next()]); }
      return out;
    }
    /** @param {string} source the file's text @returns {string} the text dxf-parser is to read */
    function prepare(source) {
      const text = unescape(source);
      const at = /(?:^|\n|\r)[ \t]*0[ \t]*(?:\r\n|\n|\r)[ \t]*([A-Za-z0-9_$*]*[A-Za-z_][^\r\n]*)/g;
      let section = ''; let done = 0; const parts = []; let entities = false;
      for (let m = at.exec(text); m; m = at.exec(text)) {
        const name = m[1].trim();
        if (name === 'SECTION') { const p = pairsAt(text, at.lastIndex)[0]; section = p && p[0] === 2 ? p[1] : ''; entities = entities || section === 'ENTITIES'; continue; }
        if (name === 'ENDSEC') { section = ''; continue; }
        if (section === 'ENTITIES' || section === 'BLOCKS') {
          counts.set(name, (counts.get(name) || 0) + 1);
          if (name !== 'POLYLINE') continue;
          const flags = pairsAt(text, at.lastIndex).find((p) => p[0] === 70);
          if (!flags || !(Number(flags[1]) & 80)) continue;
          const start = at.lastIndex - m[1].length;
          parts.push(text.slice(done, start), MESH); done = at.lastIndex;
        } else if (section === 'TABLES' && name === 'BLOCK_RECORD') {
          const p = new Map(pairsAt(text, at.lastIndex));
          if (p.has(5) && p.has(2)) blockOf.set(String(p.get(5)).toUpperCase(), String(p.get(2)).toUpperCase());
        } else if (section === 'TABLES' && name === 'LAYER') {
          // Frozen (1); the library takes frozen in new views (2) for the same.
          const p = new Map(pairsAt(text, at.lastIndex));
          if (p.has(2) && (Number(p.get(70)) & 1)) frozen.add(p.get(2));
        } else if (section === 'TABLES' && name === 'DIMSTYLE') {
          const p = new Map(pairsAt(text, at.lastIndex)); const size = p.has(41) ? Number(p.get(41)) : NaN; const by = Number(p.get(40)) || 1;
          if (p.has(2)) styles.set(p.get(2).toUpperCase(), { size: size * by, head: String(p.get(341) || '').toUpperCase() });
        } else if (section === 'OBJECTS' && name === 'LAYOUT') {
          const p = pairsAt(text, at.lastIndex); const own = p.slice(p.findIndex((x) => x[0] === 100 && x[1] === 'AcDbLayout') + 1);
          const get = (c) => (own.find((x) => x[0] === c) || [0, ''])[1];
          named.push({ name: get(1).slice(0, 255), order: Number(get(71)) || 0, block: get(330).toUpperCase() });
        }
      }
      if (!entities) throw new Error('notdxf');
      named = named.map((l) => Object.assign(l, { block: blockOf.get(l.block) || '' })).sort((a, b) => a.order - b.order);
      if (!parts.length) return text;
      parts.push(text.slice(done));
      return parts.join('');
    }

    // ---- readers ---------------------------------------------------------------------------------------------------------
    const line = (a, b) => ({ type: 'LINE', vertices: [a, b] });
    const poly = (vertices, closed) => ({ type: 'LWPOLYLINE', vertices, shape: !!closed });
    const finite = (p) => Number.isFinite(p.x) && Number.isFinite(p.y);
    /** The points at a code, in order (y is ten above). */
    function points(pairs, code) {
      const out = []; let p = null;
      for (const x of pairs) { if (x.code === code) { p = { x: x.value, y: 0 }; if (out.length < LIMITS.vertices) out.push(p); } else if (p && x.code === code + 10) { p.y = x.value; p = null; } }
      return out.filter(finite);
    }
    const last = (pairs, code, fallback) => { let v = fallback; for (const x of pairs) if (x.code === code) v = x.value; return v; };
    /** The pairs of the object the scanner stands in, and the pair after it. */
    function readPairs(scanner) {
      const pairs = []; let a = scanner.next();
      while (!scanner.isEOF() && a.code !== 0) { pairs.push(a); a = scanner.next(); }
      return { pairs, end: a };
    }
    /** Layer, colour, handle, layout and whether it shows, by the library's own reader of lines. */
    function common(type, pairs) {
      const list = pairs.filter((p) => [5, 6, 8, 60, 62, 67, 330, 420].includes(p.code)); let at = 0;
      const e = parser._entityHandlers.LINE.parseEntity({ next: () => (at < list.length ? list[at++] : { code: 0, value: '' }), isEOF: () => false, rewind: () => { at--; } }, { value: type });
      delete e.vertices;
      return e;
    }
    /** The lines of faces given as rings of vertex numbers, an edge that faces share once. */
    function edges(vertices, rings) {
      const seen = new Set(); const out = [];
      for (const ring of rings) {
        for (let i = 0; i < ring.length && out.length < LIMITS.edges; i++) {
          const a = ring[i]; const b = ring[(i + 1) % ring.length];
          const from = vertices[Math.abs(a) - 1]; const to = vertices[Math.abs(b) - 1];
          if (a < 0 || a === b || !from || !to) continue;  // a negative number hides the edge that begins there
          const key = Math.min(a, Math.abs(b)) * 4294967 + Math.max(a, Math.abs(b));
          if (!seen.has(key)) { seen.add(key); out.push(line(from, to)); }
        }
      }
      return out;
    }
    /**
     * The arrowhead at the first of a leader's points: a filled one, whatever shape the file's own has, but for the one that is none.
     * None either on a first piece shorter than two heads, as in CAD.
     */
    function arrow(p, size) {
      if (p.length < 2 || !(size > 0) || !Number.isFinite(size)) return null;
      const dx = p[1].x - p[0].x; const dy = p[1].y - p[0].y; const l = Math.hypot(dx, dy);
      if (!(l >= size * 2)) return null;
      const x = dx / l * size; const y = dy / l * size;
      return { type: 'HATCH', solid: true, mark: true, loops: [{ external: true, points: [{ x: p[0].x, y: p[0].y }, { x: p[0].x + x - y / 6, y: p[0].y + y + x / 6 }, { x: p[0].x + x + y / 6, y: p[0].y + y - x / 6 }] }] };
    }
    const NONE = '_NONE';
    function multileader(e, pairs) {
      const heads = []; let head = 0; const own = pairs.filter((p) => p.code === 342).pop(); const kind = own ? String(own.value).toUpperCase() : '';
      e.sub = []; const open = []; let leader = null; let run = null; let text = null; let point = null;
      for (const { code, value } of pairs) {
        const v = String(value); const here = open[open.length - 1] || '';
        if (code >= 300 && code < 306 && /\{$/.test(v) && (code !== 304 || /LEADER_LINE\{$/.test(v))) {
          open.push(v.trim());
          if (v.trim() === 'LEADER{') leader = { runs: [], end: null, along: null, length: 0 }; else if (/^LEADER_LINE/.test(v) && leader) { run = []; leader.runs.push(run); }
          continue;
        }
        if (code >= 300 && code < 306 && code !== 304 && v.trim() === '}') {
          if (here === 'LEADER{' && leader) {
            const tail = leader.end ? [leader.end] : [];
            if (leader.end && leader.along && leader.length) tail.push({ x: leader.end.x + leader.along.x * leader.length, y: leader.end.y + leader.along.y * leader.length });
            for (const r of leader.runs) { const all = r.concat(tail).filter(finite); if (all.length > 1) { e.sub.push(poly(all, false)); if (r.length) heads.push(all); } }
            leader = null;
          }
          open.pop(); run = null; continue;
        }
        if (here === 'CONTEXT_DATA{') {
          if (code === 304) text = { type: 'MTEXT', text: v, height: 1, attachmentPoint: 1, rotation: 0, position: { x: 0, y: 0 } };
          else if (code === 140) head = value; else if (code === 171 && text) text.attachmentPoint = value === 2 || value === 3 ? value : 1; else if (code === 41 && !text) e.textSize = value; else if (code === 12 && text) text.position.x = value; else if (code === 22 && text) text.position.y = value; else if (code === 42 && text) text.rotation = value * 180 / Math.PI;
        } else if (here === 'LEADER{' && leader) {
          if (code === 10) leader.end = { x: value, y: 0 }; else if (code === 20 && leader.end) leader.end.y = value; else if (code === 11) leader.along = { x: value, y: 0 }; else if (code === 21 && leader.along) leader.along.y = value; else if (code === 40) leader.length = value;
        } else if (run) { if (code === 10) { point = { x: value, y: 0 }; if (run.length < LIMITS.vertices) run.push(point); } else if (code === 20 && point) point.y = value; }
      }
      e.heads = () => (blockOf.get(kind) === NONE ? [] : heads.map((p) => arrow(p, head)));
      if (text) { text.height = e.textSize || 1; e.sub.push(text); e.text = text.text; e.mtext = true; e.position = text.position; } else if (e.sub[0]) e.position = e.sub[0].vertices[0];
    }
    /** A construction line: a point, a direction, and whether it goes on both ways. */
    function endless(e, pairs, both) {
      const p = points(pairs, 10)[0]; const d = points(pairs, 11)[0];
      e.position = p; if (p && d && (d.x || d.y)) e.endless = { p, d, both };
    }
    // ---- objects in planes of their own ----------------------------------------------------------------------------------
    /** The kinds whose places are in the plane their extrusion direction gives; a polyline only when it is a flat one. */
    const PLANE = new Set(['CIRCLE', 'ARC', 'TEXT', 'ATTRIB', 'ATTDEF', 'INSERT', 'SOLID', 'TRACE', 'LWPOLYLINE', 'POLYLINE', 'HATCH']);
    /** Of an object's pairs those that say how it lies: the direction, the height, a text's flags and which of its turns came last. */
    function lying() {
      const n = { x: 0, y: 0, z: 1 }; let z = null; let flags = 0; let turn = 0; let kind = 0;
      return {
        note(p) { const c = p.code; if (c === 210) n.x = p.value; else if (c === 220) n.y = p.value; else if (c === 230) n.z = p.value; else if (c === 38 || (c === 30 && z === null)) z = p.value; else if (c === 71) flags = p.value; else if (c === 70) kind = p.value; else if (c === 11 || c === 50) turn = c; },
        done(e) {
          if (e.type === 'TEXT' || e.type === 'ATTDEF' || e.type === 'ATTRIB') e.flags = flags;
          if (e.type === 'POLYLINE' && (kind & 0x58)) return e;
          const size = Math.hypot(n.x, n.y, n.z);
          const own = size > 0 && Number.isFinite(size) && !(n.z > 0 && Math.abs(n.x) < 1e-9 * size && Math.abs(n.y) < 1e-9 * size);
          if (e.type === 'MTEXT') {
            // Its place is the drawing's own; its turn is given as a direction in the drawing or as an angle in its plane.
            const v = turn === 11 && e.directionVector; const back = own && n.z < 0;
            if (v && (v.x || v.y)) e.rotation = Math.atan2(v.y, v.x) * 180 / Math.PI; else if (back) e.rotation = 180 - (e.rotation || 0);
            if (back) e.turn = [1, -1];
          } else if (e.type === 'ELLIPSE') { if (own && n.z < 0 && e.endAngle !== undefined) { const from = e.startAngle || 0; e.startAngle = 2 * Math.PI - e.endAngle; e.endAngle = 2 * Math.PI - from; } } else if (own && PLANE.has(e.type)) {
            // AutoCAD's rule for the plane's x: across the drawing's y when the direction is near its z, else across z.
            const N = { x: n.x / size, y: n.y / size, z: n.z / size }; const near = Math.abs(N.x) < 1 / 64 && Math.abs(N.y) < 1 / 64;
            const a = near ? { x: N.z, y: 0, z: -N.x } : { x: -N.y, y: N.x, z: 0 }; const l = Math.hypot(a.x, a.y, a.z); a.x /= l; a.y /= l; a.z /= l;
            const h = Number.isFinite(z) && z !== null ? z : 0;
            e.ocs = [a.x, a.y, N.y * a.z - N.z * a.y, N.z * a.x - N.x * a.z, N.x * h || 0, N.y * h || 0];
          }
          return e;
        },
      };
    }
    /**
     * The readers of these kinds made to tell how their objects lie. The part of a text that AutoCAD adds for its columns (101) repeats
     * its place and its direction under each other's codes and is passed over.
     */
    function tilt(target) {
      for (const name of [...PLANE, 'MTEXT', 'ELLIPSE']) {
        const handler = target._entityHandlers[name];
        if (!handler || handler.tilts || READERS[name]) continue;
        const parse = handler.parseEntity; handler.tilts = true;
        handler.parseEntity = function (scanner, curr) {
          const own = lying(); let open = true;
          const next = () => { let p = scanner.next(); if (open && p.code === 101) while (p.code !== 0 && !scanner.isEOF()) p = scanner.next(); if (p.code === 0) open = false; else if (open) own.note(p); return p; };
          return own.done(parse.call(this, { next, isEOF: () => scanner.isEOF(), rewind: (n) => scanner.rewind(n), peek: () => scanner.peek(), get lastReadGroup() { return scanner.lastReadGroup; } }, curr));
        };
      }
    }

    /** What becomes of an object's pairs, by its kind: `sub`, the plain objects it is drawn as, and its place and text. */
    const READERS = {
      LEADER(e, pairs) { const v = points(pairs, 10); e.sub = v.length > 1 ? [poly(v, false)] : []; e.position = v[0];
        const style = String(last(pairs, 3, '')).toUpperCase();
        if (last(pairs, 71, 1)) e.heads = (header) => {
          const s = styles.get(style); const size = s && s.size === s.size ? s.size : Number(header.$DIMASZ) * (Number(header.$DIMSCALE) || 1);
          return s && blockOf.get(s.head) === NONE ? [] : [arrow(v, size >= 0 ? size : v.length > 1 ? Math.hypot(v[1].x - v[0].x, v[1].y - v[0].y) / 6 : 0)];
        };
      },
      MULTILEADER: multileader,
      XLINE(e, pairs) { endless(e, pairs, true); },
      RAY(e, pairs) { endless(e, pairs, false); },
      MLINE(e, pairs) {
        // Each vertex has its direction, its miter and, for every line of the style, how far along the miter the line lies; then where
        // along the line it is drawn, on and off by turns, when a part has been cut out of it (an opening in a wall).
        const runs = []; const cuts = []; let v = null; let m = null; let d = null; let k = -1; let n = 0; let cut = false;
        for (const { code, value } of pairs) {
          if (code === 11) { v = { x: value, y: 0 }; m = { x: 0, y: 0 }; d = { x: 0, y: 0 }; k = -1; } else if (code === 21 && v) v.y = value; else if (code === 13 && m) m.x = value; else if (code === 23 && m) m.y = value;
          else if (code === 12 && d) d.x = value; else if (code === 22 && d) d.y = value; else if (code === 74) { k++; n = 0; } else if (code === 41 && v && m && k >= 0) {
            if (!n++) {
              const p = { x: v.x + m.x * value, y: v.y + m.y * value };
              if (finite(p)) { (runs[k] = runs[k] || []).push(p); (cuts[k] = cuts[k] || []).push({ d, on: [] }); }
            } else if (cuts[k] && cuts[k].length && Number.isFinite(value)) { cuts[k][cuts[k].length - 1].on.push(value); if (n > 2) cut = true; }
          }
        }
        const closed = (last(pairs, 71, 0) & 2) !== 0;
        e.sub = [];
        runs.forEach((r, i) => {
          if (!r || r.length < 2) return;
          if (!cut) { e.sub.push(poly(r, closed)); return; }
          for (let j = 0; j < r.length - (closed ? 0 : 1); j++) {
            const a = r[j]; const b = r[(j + 1) % r.length]; const { d: along, on } = cuts[i][j]; const at = (s) => ({ x: a.x + along.x * s, y: a.y + along.y * s });
            for (let q = 0; q < Math.max(1, on.length); q += 2) { const from = q && on.length ? at(on[q]) : on[0] ? at(on[0]) : a; e.sub.push(line(from, q + 1 < on.length ? at(on[q + 1]) : b)); }
          }
        });
        e.position = points(pairs, 11)[0] || points(pairs, 10)[0];
      },
      '3DFACE'(e, pairs) {
        const v = [10, 11, 12, 13].map((c) => points(pairs, c)[0]).filter(Boolean);
        const end = v[v.length - 1];
        if (v.length === 4 && end.x === v[2].x && end.y === v[2].y) v.pop();
        e.vertices = v;
      },
      TRACE(e, pairs) { const v = [10, 11, 13, 12].map((c) => points(pairs, c)[0]).filter(Boolean); e.sub = v.length > 2 ? [poly(v, true)] : []; e.position = v[0]; },
      MESH(e, pairs) {
        const v = []; const rings = []; let p = null; let part = 0; let ring = null; let left = 0;
        for (const { code, value } of pairs) {
          if (code === 92 || code === 93 || code === 94) { part = code; continue; }
          if (part === 92) { if (code === 10) { p = { x: value, y: 0 }; if (v.length < LIMITS.vertices) v.push(p); } else if (code === 20 && p) p.y = value; } else if (part === 93 && code === 90) {
            if (!left) { ring = []; rings.push(ring); left = Math.max(0, value); } else { ring.push(value + 1); left--; }
          }
        }
        e.sub = edges(v, rings); e.position = v[0];
      },
      ACAD_TABLE(e, pairs) { const at = points(pairs, 10)[0]; const name = last(pairs, 2, ''); e.sub = name && at ? [{ type: 'INSERT', name, position: at }] : []; e.position = at; },
      ARC_DIMENSION(e, pairs) { e.sub = [{ type: 'DIMENSION', block: last(pairs.slice(0, 40), 2, '') }]; e.position = points(pairs, 10)[0]; },
      ATTRIB(e, pairs) {
        const cut = pairs.findIndex((p) => p.code === 101); const own = cut < 0 ? pairs : pairs.slice(0, cut);
        const get = (code, fallback) => { const p = own.find((x) => x.code === code); return p ? p.value : fallback; };
        e.startPoint = points(own, 10)[0] || { x: 0, y: 0 }; e.text = String(get(1, '')); e.textHeight = get(40, 1); e.rotation = get(50, 0); e.halign = get(72, 0); e.valign = get(74, 0); e.endPoint = points(own, 11)[0];
        e.flags = get(71, 0);
        if (get(70, 0) & 1) { e.hidden = true; e.visible = false; }
      },
      VIEWPORT(e, pairs) {
        const c = points(pairs, 10)[0]; const w = last(pairs, 40, 0) / 2; const h = last(pairs, 41, 0) / 2;
        // Number 1 is the sheet itself; one in the model is how the screen was divided.
        if (!c || !(w > 0) || !(h > 0) || last(pairs, 69, 0) === 1 || !e.inPaperSpace) { e.drop = true; return; }
        e.sub = [poly([[-1, -1], [1, -1], [1, 1], [-1, 1]].map((s) => ({ x: c.x + s[0] * w, y: c.y + s[1] * h })), true)]; e.position = c;
      },
    };
    READERS.MLEADER = READERS.MULTILEADER; READERS.LARGE_RADIAL_DIMENSION = READERS.ARC_DIMENSION;
    /** The kinds dxf-parser reads itself, whose numbers in the table must stay. */
    const OWN = new Set(['3DFACE', MESH]);

    /** A POLYLINE that is a mesh (its rows and columns of points) or a polyface (points, then faces of their numbers). */
    function readMesh(scanner) {
      const head = readPairs(scanner); let end = head.end;
      const e = common('POLYLINE', head.pairs); const flags = last(head.pairs, 70, 0);
      const v = []; const rings = [];
      while (end.value === 'VERTEX' && !scanner.isEOF()) {
        const one = readPairs(scanner); end = one.end;
        const kind = last(one.pairs, 70, 0);
        if ((flags & 64) && (kind & 128) && !(kind & 64)) { if (rings.length < LIMITS.vertices) rings.push([71, 72, 73, 74].map((c) => last(one.pairs, c, 0)).filter(Boolean)); continue; }
        // The frame of a smoothed mesh is not the mesh.
        if ((flags & 4) && (kind & 16)) continue;
        const p = points(one.pairs, 10)[0];
        if (p && v.length < LIMITS.vertices) v.push(p);
      }
      if (end.value === 'SEQEND' && !scanner.isEOF()) readPairs(scanner);
      if (flags & 64) e.sub = edges(v, rings);
      else {
        const smooth = (flags & 4) !== 0; const cols = Math.min(v.length, Math.max(1, last(head.pairs, smooth ? 74 : 72, 1))); const rows = Math.floor(v.length / cols);
        e.sub = [];
        for (let r = 0; r < rows && cols > 1; r++) e.sub.push(poly(v.slice(r * cols, (r + 1) * cols), (flags & 32) !== 0));
        for (let c = 0; c < cols && rows > 1; c++) { const list = []; for (let r = 0; r < rows; r++) list.push(v[r * cols + c]); e.sub.push(poly(list, (flags & 1) !== 0)); }
      }
      e.position = v[0];
      return e;
    }
    /** The readers in a dxf-parser. @param {any} target @param {(text: string) => string} clean a formatted text without its codes */
    function register(target, clean) {
      parser = target;
      for (const name of Object.keys(READERS)) {
        parser.registerEntityHandler(function () {
          this.ForEntityName = name;
          this.parseEntity = (scanner) => {
            const { pairs } = readPairs(scanner);
            const e = common(name, pairs);
            READERS[name](e, pairs);
            if (PLANE.has(name)) { const own = lying(); pairs.every((p) => p.code !== 101 && (own.note(p), true)); const flags = e.flags; own.done(e); e.flags = flags; }
            if (e.mtext) e.text = clean(e.text);
            if (!OWN.has(name)) e.more = true;
            return e;
          };
        });
      }
      parser.registerEntityHandler(function () { this.ForEntityName = MESH; this.parseEntity = readMesh; });
      parser.tilt = () => tilt(parser);
    }

    // ---- the drawing -----------------------------------------------------------------------------------------------------
    /** @param {any} dxf dxf-parser's result, whose `entities` are put in order @returns {number} how many come after those read before */
    function arrange(dxf) {
      const first = []; const more = [];
      const layers = (dxf.tables && dxf.tables.layer && dxf.tables.layer.layers) || {};
      for (const name of frozen) if (Object.prototype.hasOwnProperty.call(layers, name)) layers[name].visible = false;
      // The arrowheads, whose size a table or the header gives.
      const heads = (list) => { for (const e of list || []) if (e.heads) { e.sub.push(...e.heads(dxf.header || {}).filter(Boolean)); delete e.heads; } };
      heads(dxf.entities); for (const name of Object.keys(dxf.blocks || {})) heads(dxf.blocks[name].entities);
      const nameOf = (block, i) => { const l = named.find((x) => x.block === block.toUpperCase()); return (l && l.name) || 'Layout' + (i + 1); };
      const active = nameOf('*PAPER_SPACE', 0);
      for (const e of dxf.entities) { if (e.drop) continue; e.layout = e.inPaperSpace ? active : null; (e.more ? more : first).push(e); }
      Object.keys(dxf.blocks || {}).filter((n) => /^[*$]paper_space./i.test(n)).forEach((n, i) => {
        for (const e of dxf.blocks[n].entities || []) if (e.layout === undefined) { e.inPaperSpace = true; e.layout = nameOf(n, i + 1); more.push(e); }
      });
      dxf.entities = first.concat(more);
      // A drawing with nothing in the model shows its first sheet.
      if (dxf.entities.length && !dxf.entities.some((e) => e.layout === null)) { const show = dxf.entities[0].layout; for (const e of dxf.entities) if (e.layout === show) e.layout = null; }
      const order = named.map((l) => l.name);
      sheets = Array.from(new Set(dxf.entities.map((e) => e.layout).filter((n) => n !== null)));
      sheets.sort((a, b) => (order.indexOf(a) + 1 || 1e9) - (order.indexOf(b) + 1 || 1e9));
      return more.length;
    }
    /** A point of an object in the drawing's own plane. @param {any} e @param {{x: number, y: number}|undefined} p */
    const placed = (e, p) => (e.ocs && p ? { x: e.ocs[0] * p.x + e.ocs[2] * p.y + e.ocs[4], y: e.ocs[1] * p.x + e.ocs[3] * p.y + e.ocs[5] } : p);
    const SILENT = new Set(['SEQEND', 'VERTEX', 'BLOCK', 'ENDBLK', 'VIEWPORT', 'EOF']);
    /** What the summary says beyond the lines. @param {any[]} entities */
    function facts(entities) {
      const out = { unread: [] };
      for (const [name, count] of counts) if (!SILENT.has(name) && !parser._entityHandlers[name] && out.unread.length < LIMITS.kinds) out.unread.push({ name: name.slice(0, 60), count });
      if (sheets.length) out.layouts = sheets.map((name) => ({ name, count: entities.filter((e) => e.layout === name).length }));
      const xs = []; const ys = []; const heights = [];
      for (const e of entities) {
        if (e.layout) continue;
        const p = placed(e, e.position || e.startPoint || e.center || (e.vertices && e.vertices[0]) || (e.points && e.points[0]));
        if (p && finite(p)) { xs.push(p.x); ys.push(p.y); }
        const h = e.textHeight || (e.type === 'MTEXT' && e.height) || e.textSize;
        if (h > 0 && (e.text || e.sub)) heights.push(h);
      }
      const at = (list, share) => { list.sort((a, b) => a - b); return list[Math.floor((list.length - 1) * share)]; };
      if (xs.length) out.core = [at(xs, 0.05), at(ys, 0.05), at(xs, 0.95), at(ys, 0.95)];
      if (heights.length) out.textHeight = at(heights, 0.5);
      return out;
    }
    return { LIMITS, isBinary, isOld, formOf, fromBinary, encodingOf, pageOf, decodeIn, decode, prepare, register, arrange, placed, facts };
  }

  D.define('data/dxf-more', [], () => Object.assign({ source: dataspatiumDxfMore.toString() }, dataspatiumDxfMore()));
})();
