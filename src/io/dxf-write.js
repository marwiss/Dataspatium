// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A DXF file written from the start (P-455, decision F631 a): release 12 (AC1009), the form every CAD and GIS program reads. The caller
 * draws lines, polylines with arcs, circles, arcs, points, filled triangles, texts, dimensions and blocks on named layers, in the drawing's
 * own unit; the tables (line types, layers, dimension styles, applications) are written from what was used. A dimension is a real one:
 * its measure is the program's own, in millimetres, and its picture is a block. Values of an object follow as extended data (XDATA)
 * under the application DATASPATIUM. The coordinate system's name goes into the comment that opens the file. Text is ANSI_1252, with
 * what it lacks as \U+XXXX; a layer's name has only the letters release 12 allows (å is a), since FreeCAD drops a layer named in any
 * other. Used by viz/model-dxf (a model's drawings) and io/dxf-places (tables and geodata). DWG is not written
 * (CLAUDE.md, rule 6). Nothing here reads a file or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/dxf-write', [], () => {
    /** The units of a drawing: $INSUNITS, how many there are in a metre, and the decimals written (a tenth of a millimetre or finer). */
    const UNITS = { mm: { code: 4, perMetre: 1000, decimals: 2 }, m: { code: 6, perMetre: 1, decimals: 5 } };
    /** Release 12 has names of at most 31 characters. */
    const NAME = 31;
    /** An object's extended data: the most characters of a value and of all of an object's (AutoCAD's limits are 255 and 16 kB). */
    const VALUE = 250; const VALUES = 12000;
    const APP = 'DATASPATIUM';
    const LETTERS = { æ: 'ae', Æ: 'AE', ø: 'o', Ø: 'O', ð: 'd', Ð: 'D', þ: 'th', Þ: 'Th', ß: 'ss', ł: 'l', Ł: 'L' };
    /** Coordinates beyond this are not places. */
    const FAR = 1e12;

    /** One line of text as the file holds it: no line breaks or control characters, no control codes of AutoCAD's; ANSI_1252's Latin letters as they are, the rest as \U+XXXX. */
    function textOf(s, most = 2000) {
      let out = '';
      for (const ch of String(s === null || s === undefined ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/%%/g, '% %').replace(/\^/g, '^ ')) {
        const cp = ch.codePointAt(0) || 0;
        const add = cp < 127 || (cp >= 160 && cp < 256) ? ch : cp > 0xffff ? '?' : '\\U+' + cp.toString(16).toUpperCase().padStart(4, '0');
        if (out.length + add.length > most) break;
        out += add;
      }
      return out;
    }
    /** The file's text as bytes: every character is below 256 (textOf), one byte each. */
    function bytesOf(text) { const out = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i); return out; }

    /**
     * A new drawing.
     * @param {{unit: 'mm'|'m', comments?: string[]}} o the unit of its coordinates; comments the lines that open the file
     */
    function create(o) {
      const unit = UNITS[o.unit] || UNITS.mm;
      const step = 10 ** unit.decimals;
      /** @type {string[]} the lines of the objects, of the blocks, and where the next object goes */
      const entities = []; const blocks = []; let out = entities;
      const layers = new Map(); const used = new Set(['0']); const types = new Map(); const styles = new Map();
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      let count = 0; let anonymous = 0; let applied = false;
      const num = (v) => { const r = Math.round(v * step) / step; if (!Number.isFinite(r) || Math.abs(r) > FAR) throw new Error('dxf: a coordinate is not a number'); return String(r === 0 ? 0 : r); };
      const plain = (v) => String(Math.round(v * 1e8) / 1e8 || 0);
      const see = (x, y) => { if (out !== entities) return; if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y; };
      /** A name that a table may hold, its own: without the characters that names may not have, at most 31 long. */
      function nameOf(name, taken) {
        const clean = String(name || '').replace(/[æÆøØðÐþÞßłŁ]/g, (c) => LETTERS[c]).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9$.-]+/g, '_').slice(0, NAME).replace(/^_+|_+$/g, '') || '_';
        let got = clean;
        for (let i = 2; taken.has(got.toUpperCase()); i++) got = clean.slice(0, NAME - 1 - String(i).length) + '_' + i;
        taken.add(got.toUpperCase());
        return got;
      }
      /** The layer of a name, made when it is new. @param {string} name @param {number} [colour] AutoCAD's index colour @returns {string} its name in the file */
      function layer(name, colour = 7) {
        const key = String(name);
        let l = layers.get(key);
        if (!l) { l = { name: key === '0' ? '0' : nameOf(key, used), colour }; layers.set(key, l); }
        return l.name;
      }
      layer('0');
      /** A dashed line type by its lengths along the line in the drawing's unit (dash, gap, …), or '' for a whole line. @param {number[]} dash */
      function lineType(dash) {
        if (!dash || !dash.length || !dash.some((v) => v > 0)) return '';
        const key = dash.map(num).join(' ');
        if (!types.has(key)) types.set(key, { name: `${dash.length > 2 ? 'DASHDOT' : 'DASHED'}_${types.size + 1}`, dash: dash.slice() });
        return types.get(key).name;
      }
      /** An object's first lines. @param {string} kind @param {any} p {layer, colour, dash} */
      function head(kind, p) {
        out.push('0', kind, '8', layer(p.layer || '0'));
        const type = lineType(p.dash);
        if (type) out.push('6', type);
        if (p.colour && p.colour !== 7) out.push('62', String(p.colour));
        if (out === entities) count++;
      }
      /** An object's values as extended data: "name: value" each. @param {Array<[string, any]>|undefined} values */
      function data(values) {
        if (!values || !values.length) return;
        let size = 0; const lines = [];
        for (const [name, value] of values) {
          if (value === null || value === undefined || value === '') continue;
          const s = textOf(`${name}: ${value}`, VALUE);
          size += s.length + 8;
          if (size > VALUES) break;
          lines.push('1000', s);
        }
        if (lines.length) { applied = true; out.push('1001', APP, ...lines); }
      }
      /** @param {number[]} a @param {number[]} b @param {any} [p] {layer, colour, dash, values} */
      function line(a, b, p = {}) { head('LINE', p); out.push('10', num(a[0]), '20', num(a[1]), '30', '0', '11', num(b[0]), '21', num(b[1]), '31', '0'); see(a[0], a[1]); see(b[0], b[1]); data(p.values); }
      /** A polyline of points [x, y, bulge?]; closed joins its ends; z its height. @param {number[][]} points @param {any} [p] {layer, colour, dash, closed, z, values} */
      function polyline(points, p = {}) {
        if (points.length < 2) return;
        head('POLYLINE', p);
        const z = num(p.z || 0);
        out.push('66', '1', '10', '0', '20', '0', '30', z, '70', p.closed ? '1' : '0');
        data(p.values);
        const own = layer(p.layer || '0');
        for (const q of points) { out.push('0', 'VERTEX', '8', own, '10', num(q[0]), '20', num(q[1]), '30', z); if (p.bulges !== false && q[2]) out.push('42', plain(q[2])); see(q[0], q[1]); }
        out.push('0', 'SEQEND', '8', own);
      }
      function circle(c, r, p = {}) { head('CIRCLE', p); out.push('10', num(c[0]), '20', num(c[1]), '30', '0', '40', num(r)); see(c[0] - r, c[1] - r); see(c[0] + r, c[1] + r); data(p.values); }
      /** An arc of a circle, counter-clockwise from one angle to another (radians). @param {number[]} c @param {number} r @param {number} from @param {number} to @param {any} [p] */
      function arc(c, r, from, to, p = {}) {
        const deg = (a) => plain(((((a * 180) / Math.PI) % 360) + 360) % 360);
        head('ARC', p); out.push('10', num(c[0]), '20', num(c[1]), '30', '0', '40', num(r), '50', deg(from), '51', deg(to));
        const span = (((to - from) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        for (let i = 0; i <= 16; i++) see(c[0] + r * Math.cos(from + (span * i) / 16), c[1] + r * Math.sin(from + (span * i) / 16));
        data(p.values);
      }
      function point(c, p = {}) { head('POINT', p); out.push('10', num(c[0]), '20', num(c[1]), '30', num(c[2] || 0)); see(c[0], c[1]); data(p.values); }
      /** A filled triangle. */
      function solid(a, b, c, p = {}) { head('SOLID', p); [a, b, c, c].forEach((q, i) => { out.push('1' + i, num(q[0]), '2' + i, num(q[1]), '3' + i, '0'); see(q[0], q[1]); }); }
      /** A line of text. @param {number[]} at @param {string} s @param {any} p {layer, colour, height, angle (degrees), align 0-2 (left, middle, right), valign 0-3 (the line, bottom, middle, top), values} */
      function text(at, s, p) {
        const words = textOf(s);
        if (!words.trim()) return;
        head('TEXT', p);
        // An aligned text's first point is where its first letter stands, by a guessed width: programs that read the alignment work it out anew.
        const turn = ((p.angle || 0) * Math.PI) / 180; const back = (p.align || 0) * 0.5 * words.length * 0.7 * p.height; const down = [0, 0, 0.5, 1][p.valign || 0] * p.height;
        out.push('10', num(at[0] - Math.cos(turn) * back + Math.sin(turn) * down), '20', num(at[1] - Math.sin(turn) * back - Math.cos(turn) * down), '30', '0', '40', num(p.height), '1', words);
        if (p.angle) out.push('50', plain(p.angle));
        if (p.align) out.push('72', String(p.align));
        if (p.align || p.valign) out.push('11', num(at[0]), '21', num(at[1]), '31', '0');
        if (p.valign) out.push('73', String(p.valign));
        see(at[0], at[1]); data(p.values);
      }
      /** An anonymous block of what `draw` draws, on the layer 0 it takes the insertion's colour from. @param {string} letter 'D' or 'X' */
      function anonymousBlock(letter, draw) {
        const name = `*${letter}${++anonymous}`; const back = out;
        out = blocks;
        out.push('0', 'BLOCK', '8', '0', '2', name, '70', '1', '10', '0', '20', '0', '30', '0', '3', name);
        try { draw(); } finally { out.push('0', 'ENDBLK', '8', '0'); out = back; }
        return name;
      }
      /** What `draw` draws as one object: the lines of a hatch. @param {() => void} draw @param {any} [p] {layer, colour, values} */
      function group(draw, p = {}) { const name = anonymousBlock('X', draw); head('INSERT', p); out.push('2', name, '10', '0', '20', '0', '30', '0'); data(p.values); }
      /**
       * An aligned dimension from a to b, its line from da to db (both across from their point), with a slash at each end.
       * @param {{a: number[], b: number[], da: number[], db: number[], text: string, scale: number, size?: number, layer?: string, at?: number[]}} m at the text's middle when it does not stand over the line's; scale the drawing's (100 for
       *   1:100): the text and the slashes are sized for paper; size how many times larger the text is than usual; text what the picture says until the program measures again
       */
      function dimension(m) {
        const mm = (unit.perMetre / 1000) * m.scale;  // a millimetre on the paper
        const size = Math.round((m.size || 1) * 100) / 100; const tall = DIM.text * size;
        const key = m.scale + (size === 1 ? '' : 'x' + size);
        if (!styles.has(key)) styles.set(key, { name: 'M' + key.replace(/[^0-9]/g, '_'), scale: mm, tall });
        const len = Math.hypot(m.db[0] - m.da[0], m.db[1] - m.da[1]) || 1;
        const u = [(m.db[0] - m.da[0]) / len, (m.db[1] - m.da[1]) / len];
        let angle = Math.atan2(u[1], u[0]);
        if (angle > Math.PI / 2 + 0.01) angle -= Math.PI; else if (angle <= -Math.PI / 2 + 0.01) angle += Math.PI;
        // The text above the line as it is read.
        const up = (/** @type {number[]} */ p, /** @type {number} */ d) => [p[0] - Math.sin(angle) * d * mm, p[1] + Math.cos(angle) * d * mm];
        const mid = m.at ? up(m.at, -tall / 2) : up([(m.da[0] + m.db[0]) / 2, (m.da[1] + m.db[1]) / 2], DIM.gap);
        const centre = up(mid, tall / 2);
        const name = anonymousBlock('D', () => {
          for (const [p, q] of [[m.a, m.da], [m.b, m.db]]) {
            const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 1e-9) continue;
            const v = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
            if (l > DIM.from * mm) line([p[0] + v[0] * DIM.from * mm, p[1] + v[1] * DIM.from * mm], [q[0] + v[0] * DIM.past * mm, q[1] + v[1] * DIM.past * mm]);
          }
          line(m.da, m.db);
          for (const q of [m.da, m.db]) { const t = DIM.tick * mm; const s = [(u[0] - u[1]) * t, (u[1] + u[0]) * t]; line([q[0] - s[0], q[1] - s[1]], [q[0] + s[0], q[1] + s[1]]); }
          text(mid, m.text, { height: tall * mm, angle: (angle * 180) / Math.PI, align: 1, valign: 1 });
        });
        head('DIMENSION', { layer: m.layer });
        out.push('2', name, '3', styles.get(key).name, '10', num(m.db[0]), '20', num(m.db[1]), '30', '0', '11', num(centre[0]), '21', num(centre[1]), '31', '0', '70', m.at ? '129' : '1',
          '13', num(m.a[0]), '23', num(m.a[1]), '33', '0', '14', num(m.b[0]), '24', num(m.b[1]), '34', '0');
        see(m.da[0], m.da[1]); see(m.db[0], m.db[1]);
      }

      /** The whole file. @returns {{bytes: Uint8Array, entities: number, layers: string[], bounds: number[]}} */
      function finish() {
        const b = box[0] <= box[2] ? box : [0, 0, 1, 1];
        const lines = [];
        for (const c of o.comments || []) lines.push('999', textOf(c, 250));
        lines.push('0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$DWGCODEPAGE', '3', 'ANSI_1252', '9', '$INSUNITS', '70', String(unit.code), '9', '$MEASUREMENT', '70', '1',
          '9', '$EXTMIN', '10', num(b[0]), '20', num(b[1]), '30', '0', '9', '$EXTMAX', '10', num(b[2]), '20', num(b[3]), '30', '0', '9', '$LTSCALE', '40', '1', '9', '$LUNITS', '70', '2', '9', '$LUPREC', '70', o.unit === 'm' ? '3' : '0', '0', 'ENDSEC',
          '0', 'SECTION', '2', 'TABLES');
        const table = (name, rows) => { lines.push('0', 'TABLE', '2', name, '70', String(rows.length)); for (const r of rows) lines.push('0', name, ...r.map(String)); lines.push('0', 'ENDTAB'); };
        // The view the file opens with: all of it.
        const w = Math.max(b[2] - b[0], 1); const h = Math.max(b[3] - b[1], 1);
        table('VPORT', [['2', '*ACTIVE', '70', '0', '10', '0', '20', '0', '11', '1', '21', '1', '12', num((b[0] + b[2]) / 2), '22', num((b[1] + b[3]) / 2), '13', '0', '23', '0', '14', '1', '24', '1', '15', '0', '25', '0',
          '16', '0', '26', '0', '36', '1', '17', '0', '27', '0', '37', '0', '40', num(Math.max(h, w / 1.6) * 1.05), '41', '1.6', '42', '50', '43', '0', '44', '0', '50', '0', '51', '0', '71', '0', '72', '100', '73', '1', '74', '1', '75', '0', '76', '0', '77', '0', '78', '0']]);
        table('LTYPE', [['2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0']].concat(Array.from(types.values()).map((t) => ['2', t.name, '70', '0', '3', t.dash.length > 2 ? '__ . __' : '__ __ __', '72', '65', '73', String(t.dash.length),
          '40', num(t.dash.reduce((s, v) => s + v, 0)), ...t.dash.flatMap((v, i) => ['49', num(i % 2 ? -v : v)])])));
        table('LAYER', Array.from(layers.values()).map((l) => ['2', l.name, '70', '0', '62', String(l.colour), '6', 'CONTINUOUS']));
        table('STYLE', [['2', 'STANDARD', '70', '0', '40', '0', '41', '1', '50', '0', '71', '0', '42', '2.5', '3', 'txt', '4', '']]);
        table('APPID', [['2', 'ACAD', '70', '0']].concat(applied ? [['2', APP, '70', '0']] : []));
        table('DIMSTYLE', Array.from(styles.values()).map((s) => ['2', s.name, '70', '0', '3', '', '4', '', '5', '', '6', '', '7', '', '40', plain(s.scale), '41', '2.5', '42', DIM.from, '43', '6', '44', DIM.past, '45', '1', '46', '0', '47', '0', '48', '0',
          '140', plain(s.tall), '141', '0', '142', DIM.tick, '143', '1', '144', plain(1000 / unit.perMetre), '145', '0', '146', '1', '147', DIM.gap, '71', '0', '72', '0', '73', '0', '74', '0', '75', '0', '76', '0', '77', '1', '78', '8',
          '170', '0', '171', '2', '172', '1', '173', '0', '174', '1', '175', '0', '176', '0', '177', '0', '178', '0']));
        lines.push('0', 'ENDSEC', '0', 'SECTION', '2', 'BLOCKS');
        const tail = ['0', 'ENDSEC', '0', 'EOF', ''];
        const all = [lines, blocks, ['0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'], entities, tail].filter((x) => x.length).map((x) => x.join('\r\n')).join('\r\n');
        return { bytes: bytesOf(all), entities: count, layers: Array.from(layers.values()).map((l) => l.name), bounds: b.slice() };
      }
      return { layerCount: () => layers.size, unit: o.unit === 'm' ? 'm' : 'mm', perMetre: unit.perMetre, layer, line, polyline, circle, arc, point, solid, text, group, dimension, finish, get count() { return count; } };
    }
    /** A dimension's sizes on the paper (mm): its text, the space under it, its slash, and its cross lines' start and end. */
    const DIM = { text: 1.8, gap: 0.6, tick: 0.9, from: 1.5, past: 1.2 };
    /** The comment that names the drawing's coordinate system, as the app's reader finds it again. @param {string} name @param {number|string} code */
    const crsComment = (name, code) => `Coordinate system: ${name} EPSG:${code}`;

    return { UNITS, create, textOf, crsComment };
  });
})();
