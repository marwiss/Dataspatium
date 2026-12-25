// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * SOSI (IB-14): Norway's plain-text exchange format for geodata, as SOSI 4.5 writes it, with the plan files (reguleringsplan,
 * kommuneplan) foremost. A file is a head (.HODE: the character set, the coordinate system with its origin and unit, the extent) and
 * numbered groups (.PUNKT, .KURVE, .BUEP, .FLATE, .TEKST, .SYMBOL, .OBJEKT) ending with .SLUTT. Within a group, `..NAME value` is an
 * attribute and `...NAME value` a part of the attribute above it; `..NØ` (or `..NØH`) is followed by integer positions, northing
 * first, that become ORIGO + integer × ENHET; `..REF :1 :-5 (:48 :-47)` builds a surface's boundary from curves, a minus turning a
 * curve round and a parenthesis making a hole. `!` starts a comment outside quotes. A BUEP is an arc through three points, drawn as
 * short chords. Pure logic: text in, features out as GeoJSON in [easting, northing] with the EPSG code of the zone (KOORDSYS 21–25 =
 * EUREF89 UTM 31–35).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/sosi', [], () => {
    /** KOORDSYS → EPSG for EUREF89 UTM zones 31–35, the systems Norwegian plans are delivered in. */
    const KOORDSYS = { 21: 25831, 22: 25832, 23: 25833, 24: 25834, 25: 25835 };
    /** ND7 / DECN7: the 7-bit Norwegian set, where six ASCII signs stand for Æ Ø Å æ ø å. */
    const ND7 = { '[': 'Æ', '\\': 'Ø', ']': 'Å', '{': 'æ', '|': 'ø', '}': 'å' };
    const GROUPS = /^(PUNKT|KURVE|BUEP|FLATE|TEKST|SYMBOL|OBJEKT|SVERM|LINJE|BOGE|SIRKELP)$/;

    /** True when a text looks like a SOSI file: comments and blank lines, then `.HODE`. @param {string} head */
    function sniff(head) { return /^﻿?(?:\s*![^\n]*\n|\s*\n)*\s*\.HODE\b/.test(String(head || '').slice(0, 4096)); }

    /**
     * The character set a file declares in its head (`..TEGNSETT`), as a name TextDecoder knows; ISO-8859-10 when none is given, as
     * the standard says. ND7 and DOSN8 come back as 'nd7' and 'dosn8' for decode() below.
     * @param {Uint8Array} bytes
     */
    function charsetOf(bytes) {
      if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return 'utf-8';
      const head = new TextDecoder('latin1').decode(bytes.subarray(0, 8192));
      const m = /\.\.TEGNSETT\s+"?([A-Za-z0-9-]+)/.exec(head);
      const name = (m ? m[1] : 'ISO8859-10').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (name === 'UTF8') return 'utf-8';
      if (name === 'ISO885910') return 'iso-8859-10';
      if (name === 'ISO88591') return 'iso-8859-1';
      if (name === 'ANSI') return 'windows-1252';
      if (name === 'ND7' || name === 'DECN7') return 'nd7';
      if (name === 'DOSN8') return 'dosn8';
      return 'iso-8859-10';
    }
    /** The file's text in its own character set. DOSN8 (code page 865) is read as 850's letters that matter: æ ø å Æ Ø Å. @param {Uint8Array} bytes */
    function decode(bytes) {
      const cs = charsetOf(bytes);
      if (cs === 'nd7') return new TextDecoder('latin1').decode(bytes).replace(/[[\\\]{|}]/g, (c) => ND7[c]);
      if (cs === 'dosn8') {
        const map = { 0x91: 'æ', 0x92: 'Æ', 0x9b: 'ø', 0x9d: 'Ø', 0x86: 'å', 0x8f: 'Å' };
        let out = '';
        for (let i = 0; i < bytes.length; i++) out += map[bytes[i]] || String.fromCharCode(bytes[i] < 0x80 ? bytes[i] : 0xfffd);
        return out;
      }
      return new TextDecoder(cs).decode(bytes).replace(/^﻿/, '');
    }

    /** A line without its comment (`!` outside quotes). */
    function uncomment(line) {
      let q = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"') q = !q;
        else if (c === '!' && !q) return line.slice(0, i);
      }
      return line;
    }
    /** The value of an attribute line: a quoted string as it is, otherwise the words joined by a space. */
    function valueOf(rest) {
      const s = rest.trim();
      const q = /^"([^"]*)"/.exec(s);
      if (q) return q[1];
      return s;
    }

    /**
     * Parse SOSI text: {head, groups}, with head = {koordsys, epsg, origo: [n, e], enhet, tegnsett, attrs} and each group
     * {kind, id, attrs: {NAME: value | {PART: value}}, positions: [[n, e, h?]…] (real coordinates), refs: [[ids…] outer, [holes]…]}.
     * @param {string} text
     */
    function parse(text) {
      const lines = String(text || '').split(/\r?\n/);
      const head = { koordsys: null, epsg: null, origo: [0, 0], enhet: 1, tegnsett: '', attrs: {} };
      const groups = [];
      let cur = null; let inHead = false; let parent = null; let mode = '';
      let enhetH = null;
      const scale = (n, e, h) => [head.origo[0] + n * head.enhet, head.origo[1] + e * head.enhet].concat(h === undefined ? [] : [h * (enhetH || head.enhet)]);
      const pushNumbers = (tokens) => {
        const nums = [];
        for (const t of tokens) { if (/^\.\.\./.test(t)) break; const v = Number(t); if (Number.isFinite(v)) nums.push(v); }
        const step = mode === 'NØH' ? 3 : 2;
        for (let i = 0; i + step - 1 < nums.length; i += step) cur.positions.push(step === 3 ? scale(nums[i], nums[i + 1], nums[i + 2]) : scale(nums[i], nums[i + 1]));
      };
      const pushRefs = (s) => {
        for (const tok of s.match(/\(|\)|:-?\d+/g) || []) {
          if (tok === '(') { cur.refs.push([]); cur.inHole = true; } else if (tok === ')') cur.inHole = false;
          else (cur.inHole ? cur.refs[cur.refs.length - 1] : cur.refs[0]).push(Number(tok.slice(1)));
        }
      };
      for (const raw of lines) {
        const line = uncomment(raw).trim();
        if (!line) continue;
        const dots = /^(\.+)/.exec(line);
        if (!dots) {
          // A continuation: positions after ..NØ, references after ..REF.
          if (cur && (mode === 'NØ' || mode === 'NØH')) pushNumbers(line.split(/\s+/));
          else if (cur && mode === 'REF') pushRefs(line);
          continue;
        }
        const level = dots[1].length;
        const m = /^\.+([^\s]+)\s*(.*)$/.exec(line);
        if (!m) continue;
        const name = m[1].toUpperCase(); const rest = m[2];
        if (level === 1) {
          mode = ''; parent = null;
          if (name === 'HODE') { inHead = true; cur = null; continue; }
          inHead = false;
          if (name === 'SLUTT') break;
          const kind = name.replace(/:$/, '');
          if (!GROUPS.test(kind)) { cur = null; continue; }
          const id = Number(/^(-?\d+)/.exec(rest) ? /^(-?\d+)/.exec(rest)[1] : NaN);
          cur = { kind, id, attrs: {}, positions: [], refs: [[]], inHole: false };
          groups.push(cur);
          continue;
        }
        if (inHead) {
          if (level === 2) { parent = name; head.attrs[name] = valueOf(rest); if (name === 'TEGNSETT') head.tegnsett = valueOf(rest); continue; }
          if (name === 'KOORDSYS') { head.koordsys = Number(rest.trim().split(/\s+/)[0]); head.epsg = KOORDSYS[head.koordsys] || null; }
          else if (name === 'ORIGO-NØ') { const v = rest.trim().split(/\s+/).map(Number); head.origo = [v[0] || 0, v[1] || 0]; }
          else if (name === 'ENHET') head.enhet = Number(rest.trim()) || 1;
          else if (name === 'ENHET-H') enhetH = Number(rest.trim()) || null;
          continue;
        }
        if (!cur) continue;
        if (level === 2) {
          mode = ''; parent = null;
          if (name === 'NØ' || name === 'NØH') { mode = name; if (rest.trim()) pushNumbers(rest.trim().split(/\s+/)); continue; }
          if (name === 'REF') { mode = 'REF'; pushRefs(rest); continue; }
          if (rest.trim()) { const v = valueOf(rest); cur.attrs[name] = cur.attrs[name] === undefined ? v : cur.attrs[name] + '; ' + v; } else { cur.attrs[name] = {}; parent = name; }
          continue;
        }
        // ...PART under the attribute above it (a ...KP after a position is a node mark, not a part).
        if (name === 'KP') continue;
        if (parent && cur.attrs[parent] && typeof cur.attrs[parent] === 'object') cur.attrs[parent][name] = valueOf(rest);
      }
      for (const g of groups) delete g.inHole;
      return { head, groups };
    }

    /** Points along the arc through a, b, c ([n, e]), the ends included; three points in a line give the line. */
    function arc(a, b, c, segments = 16) {
      const [ay, ax] = a; const [by, bx] = b; const [cy, cx] = c;
      const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
      if (Math.abs(d) < 1e-9) return [a, b, c];
      const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
      const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
      const r = Math.hypot(ax - ux, ay - uy);
      const t0 = Math.atan2(ay - uy, ax - ux); const t1 = Math.atan2(by - uy, bx - ux); const t2 = Math.atan2(cy - uy, cx - ux);
      const norm = (t) => { while (t < 0) t += 2 * Math.PI; return t; };
      // Counter-clockwise from a when b lies on that way to c, else clockwise.
      const ccw = norm(t1 - t0) < norm(t2 - t0);
      const sweep = ccw ? norm(t2 - t0) : -norm(t0 - t2);
      const out = [];
      for (let i = 0; i <= segments; i++) { const t = t0 + (sweep * i) / segments; out.push([uy + r * Math.sin(t), ux + r * Math.cos(t)]); }
      return out;
    }
    /** A curve's positions ([n, e]), an arc drawn as chords. */
    function lineOf(g) {
      if (g.kind === 'BUEP' && g.positions.length === 3) return arc(g.positions[0], g.positions[1], g.positions[2]);
      return g.positions;
    }
    /** A ring from curve references: each curve turned as its sign says, joined end to start, closed. */
    function ringOf(ids, curves) {
      const out = [];
      for (const id of ids) {
        const c = curves.get(Math.abs(id));
        if (!c) return null;
        const pts = lineOf(c).slice();
        if (id < 0) pts.reverse();
        if (out.length && pts.length && same(out[out.length - 1], pts[0])) pts.shift();
        for (const p of pts) out.push(p);
      }
      if (out.length < 3) return null;
      if (!same(out[0], out[out.length - 1])) out.push(out[0]);
      return out;
    }
    const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
    /** [n, e, h?] → GeoJSON position [e, n, h?]. */
    const en = (p) => (p.length > 2 ? [p[1], p[0], p[2]] : [p[1], p[0]]);

    /**
     * The groups as features: {type (the OBJTYPE), kind, id, props (attributes; parts as NAME.PART), geometry (GeoJSON, [e, n])}.
     * A surface takes its boundary from its curves; a text or point its position; a curve its line.
     * @param {{head: any, groups: any[]}} parsed
     */
    function features(parsed) {
      const curves = new Map();
      for (const g of parsed.groups) if (g.kind === 'KURVE' || g.kind === 'BUEP' || g.kind === 'LINJE') curves.set(g.id, g);
      const out = [];
      for (const g of parsed.groups) {
        const props = {};
        for (const [k, v] of Object.entries(g.attrs)) {
          if (k === 'OBJTYPE') continue;
          if (v && typeof v === 'object') for (const [pk, pv] of Object.entries(v)) props[k + '.' + pk] = pv;
          else props[k] = v;
        }
        let geometry = null;
        if (g.kind === 'FLATE') {
          const outer = ringOf(g.refs[0] || [], curves);
          if (outer) geometry = { type: 'Polygon', coordinates: [outer.map(en)].concat(g.refs.slice(1).map((r) => ringOf(r, curves)).filter(Boolean).map((r) => r.map(en))) };
          else if (g.positions.length) geometry = { type: 'Point', coordinates: en(g.positions[0]) };
        } else if (g.kind === 'KURVE' || g.kind === 'BUEP' || g.kind === 'LINJE') {
          const pts = lineOf(g);
          if (pts.length >= 2) geometry = { type: 'LineString', coordinates: pts.map(en) };
        } else if (g.positions.length === 1) geometry = { type: 'Point', coordinates: en(g.positions[0]) };
        else if (g.positions.length > 1) geometry = g.kind === 'TEKST' ? { type: 'Point', coordinates: en(g.positions[0]) } : { type: 'MultiPoint', coordinates: g.positions.map(en) };
        out.push({ type: String(g.attrs.OBJTYPE || g.kind), kind: g.kind, id: g.id, props, geometry });
      }
      return out;
    }
    /** The EPSG name of the file's system ('EPSG:25832'), or '' for one the app does not convert. @param {{head: any}} parsed */
    const crsOf = (parsed) => (parsed.head.epsg ? 'EPSG:' + parsed.head.epsg : '');

    return { KOORDSYS, sniff, charsetOf, decode, parse, features, crsOf, arc };
  });
})();
