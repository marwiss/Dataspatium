// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The app's sheets as DXF (G8, B-143: drawings to CAD programs in Exportera). A sheet is SVG in millimetres on the paper, drawn by
 * viz/svg-context with its transforms already applied: paths of lines and circular arcs, filled or stroked, with dashes, and texts
 * with their size, alignment and turn. Each becomes a DXF entity of release 12 (AC1009), which every CAD program reads: a path's
 * parts are POLYLINEs whose arcs are bulges, a text is a TEXT. The sheets lie side by side in millimetres with y up, on the layers
 * LINES (what is stroked), FILLS (the outline of what is filled: a cut wall, a hatch's area) and TEXT; the colour is the nearest of
 * AutoCAD's index colours, a dashed line has the linetype DASHED. The white paper, the patterns' tiles and pictures are left
 * out. A group with `data-hatch` (viz/room-colours) is a room's colour: its area is written as that hatching's lines in its ink, on the
 * layer it names. What a rectangular clip path hides (beyond a sheet's frame or the part of a drawing it shows) is cut away. Text beyond ASCII is written as \U+XXXX, which AutoCAD and
 * the free CAD programs read. DWG is not written: no library under a licence the app may use writes it (CLAUDE.md, rule 6).
 * Nothing here reads a file or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/svg-dxf', ['viz/model-hatch'], (hatch) => {
    /** The layers, in the order the table lists them. */
    const LAYERS = ['LINES', 'FILLS', 'TEXT'];
    /** Millimetres between two sheets side by side. */
    const GAP = 20;
    /** A DXF text's height is that of its capitals; SVG's font-size is the em, about 1.4 times as high. */
    const CAP = 0.7;
    /** AutoCAD's index colours that a sheet's inks come near: red, yellow, green, cyan, blue, magenta, black (7), the greys and orange. */
    const ACI = [[1, 255, 0, 0], [2, 255, 255, 0], [3, 0, 255, 0], [4, 0, 255, 255], [5, 0, 0, 255], [6, 255, 0, 255], [7, 0, 0, 0],
      [8, 128, 128, 128], [9, 192, 192, 192], [30, 255, 127, 0], [250, 51, 51, 51], [252, 130, 130, 130], [254, 190, 190, 190]];

    /** A number in the file: at most four decimals, no "-0". @param {number} v */
    const num = (v) => { const r = Math.round(v * 10000) / 10000; return Object.is(r, -0) || !Number.isFinite(r) ? '0' : String(r); };
    /** Text for a group code: ASCII as it is, the rest as \U+XXXX, no line breaks. @param {string} s */
    const ascii = (s) => Array.from(String(s).replace(/[\r\n]+/g, ' ')).map((c) => {
      const code = c.codePointAt(0) || 0;
      if (code >= 32 && code < 127) return c;
      if (code < 32) return ' ';
      return code > 0xffff ? '?' : '\\U+' + code.toString(16).toUpperCase().padStart(4, '0');
    }).join('');

    /**
     * The nearest index colour of a paint, or null for none, white or a pattern. @param {string|null} paint
     * @returns {number|null}
     */
    function colourOf(paint) {
      const p = String(paint || '').trim().toLowerCase();
      if (!p || p === 'none' || p.startsWith('url(')) return null;
      let rgb = null;
      const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(p);
      if (hex) {
        const h = hex[1].length === 3 ? hex[1].split('').map((c) => c + c).join('') : hex[1];
        rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
      } else {
        const m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(p);
        if (m) rgb = [Number(m[1]), Number(m[2]), Number(m[3])];
        else if (p === 'black') rgb = [0, 0, 0];
        else if (p === 'white') rgb = [255, 255, 255];
        else rgb = [0, 0, 0];
      }
      if (rgb[0] > 245 && rgb[1] > 245 && rgb[2] > 245) return null;
      let best = 7; let dist = Infinity;
      for (const [i, r, g, b] of ACI) {
        const d = (r - rgb[0]) ** 2 + (g - rgb[1]) ** 2 + (b - rgb[2]) ** 2;
        if (d < dist) { dist = d; best = i; }
      }
      return best;
    }

    /**
     * A path's d as its parts: points with the bulge of the arc that starts at each, and whether the part is closed. Absolute
     * M, L, H, V, A and Z as viz/svg-context writes them; a curve (C, S, Q, T) goes straight to its end.
     * @param {string} d @returns {Array<{points: Array<[number, number, number]>, closed: boolean}>}
     */
    function partsOf(d) {
      const tokens = String(d || '').match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || [];
      const parts = [];
      let part = null; let cmd = ''; let i = 0;
      let x = 0; let y = 0;
      const next = () => Number(tokens[i++]);
      const isNum = () => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i]);
      const to = (nx, ny, bulge = 0) => {
        if (!part) { part = { points: [[x, y, 0]], closed: false }; parts.push(part); }
        part.points[part.points.length - 1][2] = bulge;
        part.points.push([nx, ny, 0]);
        x = nx; y = ny;
      };
      while (i < tokens.length) {
        if (/^[a-zA-Z]$/.test(tokens[i])) cmd = tokens[i++];
        const rel = cmd === cmd.toLowerCase();
        const C = cmd.toUpperCase();
        if (C === 'Z') { if (part) { part.closed = true; const first = part.points[0]; x = first[0]; y = first[1]; } part = null; continue; }
        if (!isNum()) { i++; continue; }
        if (C === 'M') { const nx = next() + (rel ? x : 0); const ny = next() + (rel ? y : 0); x = nx; y = ny; part = { points: [[x, y, 0]], closed: false }; parts.push(part); cmd = rel ? 'l' : 'L'; }
        else if (C === 'L') { const nx = next() + (rel ? x : 0); const ny = next() + (rel ? y : 0); to(nx, ny); }
        else if (C === 'H') to(next() + (rel ? x : 0), y);
        else if (C === 'V') to(x, next() + (rel ? y : 0));
        else if (C === 'A') {
          const rx = Math.abs(next()); const ry = Math.abs(next()); next(); const large = next(); const sweep = next();
          const nx = next() + (rel ? x : 0); const ny = next() + (rel ? y : 0);
          const r = (rx + ry) / 2;
          const chord = Math.hypot(nx - x, ny - y);
          let bulge = 0;
          if (r > 0 && chord > 0) {
            const half = Math.asin(Math.min(1, chord / (2 * r)));
            const angle = large ? 2 * Math.PI - 2 * half : 2 * half;
            // SVG's y runs down, the file's up: a sweep that turns the positive way on the paper turns counter-clockwise in the file.
            bulge = Math.tan(angle / 4) * (sweep ? 1 : -1);
          }
          to(nx, ny, bulge);
        } else if (C === 'C') { next(); next(); next(); next(); to(next() + (rel ? x : 0), next() + (rel ? y : 0)); }
        else if (C === 'S' || C === 'Q') { next(); next(); to(next() + (rel ? x : 0), next() + (rel ? y : 0)); }
        else if (C === 'T') to(next() + (rel ? x : 0), next() + (rel ? y : 0));
        else i++;
      }
      return parts.filter((p) => p.points.length > 1);
    }

    /** A layer's name as release 12 takes it (at most 31 of A-Z, 0-9, - and _), one of its own per name. @param {string} name @param {Map<string, string>} named */
    function layerOf(name, named) {
      const had = named.get(name); if (had) return had;
      const plain = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9_]+/g, '-').replace(/^-|-$/g, '').slice(0, 31) || 'HATCH';
      const taken = new Set(Array.from(named.values()).concat(LAYERS)); let made = plain;
      for (let i = 2; taken.has(made); i++) made = `${plain.slice(0, 27)}-${i}`;
      named.set(name, made); return made;
    }

    /** Two boxes' common part. @param {number[]|null} a @param {number[]|null} b */
    const common = (a, b) => (a && b ? [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])] : a || b);
    /**
     * What of a part lies in a box: the part itself when it is wholly inside; an area (`fill`) cut along the box's sides; a line as
     * the pieces of it inside, its arcs as short chords. @param {{points: Array<[number, number, number]>, closed: boolean}} part
     * @param {number[]|null} box [x0, y0, x1, y1] @param {boolean} [fill] @returns {Array<{points: Array<[number, number, number]>, closed: boolean}>}
     */
    function clipped(part, box, fill) {
      if (!box) return [part];
      const pts = [];
      const all = part.closed ? part.points.concat([part.points[0]]) : part.points;
      for (let i = 0; i < all.length; i++) {
        const p = all[i]; pts.push([p[0], p[1]]);
        const q = all[i + 1];
        if (!q || !p[2]) continue;
        // The arc from p to q, a quarter of whose angle has the bulge for its tangent.
        const b = p[2]; const a = 4 * Math.atan(b); const n = Math.max(2, Math.ceil(Math.abs(a) / (Math.PI / 36)));
        const h = (1 - b * b) / (4 * b); const cx = (p[0] + q[0]) / 2 - h * (q[1] - p[1]); const cy = (p[1] + q[1]) / 2 + h * (q[0] - p[0]);
        for (let k = 1; k < n; k++) { const t = (a * k) / n; const c = Math.cos(t); const e = Math.sin(t); const dx = p[0] - cx; const dy = p[1] - cy; pts.push([cx + c * dx - e * dy, cy + e * dx + c * dy]); }
      }
      const inBox = (p) => p[0] >= box[0] - 1e-6 && p[0] <= box[2] + 1e-6 && p[1] >= box[1] - 1e-6 && p[1] <= box[3] + 1e-6;
      if (pts.every(inBox)) return [part];
      const plain = (list, closed) => ({ points: list.map((p) => /** @type {[number, number, number]} */ ([p[0], p[1], 0])), closed });
      if (fill) {
        let poly = pts;
        for (const [k, lim, sign] of [[0, box[0], 1], [1, box[1], 1], [0, box[2], -1], [1, box[3], -1]]) {
          const next = [];
          for (let i = 0; i < poly.length; i++) {
            const p = poly[i]; const q = poly[(i + 1) % poly.length]; const dp = sign * (p[k] - lim); const dq = sign * (q[k] - lim);
            if (dp >= 0) next.push(p);
            if ((dp >= 0) !== (dq >= 0)) { const f = dp / (dp - dq); next.push([p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])]); }
          }
          poly = next;
        }
        return poly.length >= 3 ? [plain(poly, true)] : [];
      }
      const out = []; let run = null;
      for (let i = 0; i + 1 < pts.length; i++) {
        const p = pts[i]; const q = pts[i + 1]; let from = 0; let to = 1;
        for (const [k, lim, sign] of [[0, box[0], 1], [1, box[1], 1], [0, box[2], -1], [1, box[3], -1]]) {
          const dp = sign * (p[k] - lim); const dq = sign * (q[k] - lim);
          if (dp < 0 && dq < 0) { to = -1; break; }
          if (dp < 0) from = Math.max(from, dp / (dp - dq)); else if (dq < 0) to = Math.min(to, dp / (dp - dq));
        }
        if (to <= from) { run = null; continue; }
        const at = (f) => [p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])];
        if (!run || from > 0) { run = [at(from)]; out.push(run); }
        run.push(at(to));
        if (to < 1) run = null;
      }
      return out.map((list) => plain(list, false));
    }

    /** The value of an attribute on the element or the nearest group around it. @param {Element} el @param {string} name */
    function inherited(el, name) {
      for (let e = /** @type {Element|null} */ (el); e && e.nodeType === 1; e = e.parentElement) {
        const v = e.getAttribute(name);
        if (v !== null) return v;
        const style = e.getAttribute('style');
        if (style) { const m = new RegExp('(?:^|;)\\s*' + name + '\\s*:\\s*([^;]+)').exec(style); if (m) return m[1].trim(); }
      }
      return null;
    }

    /**
     * One sheet's entities: its SVG (a whole page, millimetres in its viewBox) read and written at dx along x, y turned up.
     * @param {string} svg @param {number} dx @param {string[]} out the entities' lines @param {Map<string, string>} named the layers the sheets name, by their names
     * @returns {{width: number, height: number, count: number}}
     */
    function sheetInto(svg, dx, out, named) {
      const doc = new DOMParser().parseFromString(String(svg), 'image/svg+xml');
      const root = doc.documentElement;
      if (!root || root.nodeName.toLowerCase() !== 'svg') return { width: 0, height: 0, count: 0 };
      const box = String(root.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
      const width = box.length === 4 && box[2] > 0 ? box[2] : parseFloat(root.getAttribute('width') || '0') || 0;
      const height = box.length === 4 && box[3] > 0 ? box[3] : parseFloat(root.getAttribute('height') || '0') || 0;
      const X = (v) => num(v + dx);
      const Y = (v) => num(height - v);
      let count = 0;
      const polyline = (layer, colour, dashed, part) => {
        out.push('0', 'POLYLINE', '8', layer, '62', String(colour));
        if (dashed) out.push('6', 'DASHED');
        out.push('66', '1', '10', '0', '20', '0', '30', '0', '70', part.closed ? '1' : '0');
        for (const [px, py, bulge] of part.points) {
          out.push('0', 'VERTEX', '8', layer, '10', X(px), '20', Y(py), '30', '0');
          if (bulge) out.push('42', num(bulge));
        }
        out.push('0', 'SEQEND', '8', layer);
        count++;
      };
      /** The rectangles of the clip paths by id, and the box an element's own clip path leaves of the one around it. */
      const clips = new Map(Array.from(root.getElementsByTagName('clipPath')).filter((c) => c.children.length === 1 && c.children[0].localName === 'rect')
        .map((c) => { const v = ['x', 'y', 'width', 'height'].map((n) => Number(c.children[0].getAttribute(n) || 0)); return [c.getAttribute('id'), [v[0], v[1], v[0] + v[2], v[1] + v[3]]]; }));
      const boxOf = (el, around) => { const m = /url\(#([^)]+)\)/.exec(el.getAttribute('clip-path') || ''); return common(m ? clips.get(m[1]) || null : null, around); };
      /** A room's colour as its hatching: the group's areas under lines at each of its angles. @param {Element} group @param {number[]|null} clip */
      const hatched = (group, clip) => {
        const colour = colourOf(group.getAttribute('data-ink')); const layer = layerOf(group.getAttribute('data-layer') || '', named); if (colour === null) return;
        for (const el of Array.from(group.children)) {
          if (el.localName !== 'path' || colourOf(el.getAttribute('fill')) === null) continue;
          const rings = partsOf(el.getAttribute('d') || '').map((p) => p.points.map((q) => [q[0], q[1]]));
          for (const angle of String(group.getAttribute('data-hatch')).split(' ').map(Number)) {
            const segs = hatch.linesOver(rings, { angle, spacing: Number(group.getAttribute('data-spacing')) || 2 });
            for (let i = 0; i + 3 < segs.length; i += 4) for (const c of clipped({ points: [[segs[i], segs[i + 1], 0], [segs[i + 2], segs[i + 3], 0]], closed: false }, clip)) {
              const [a, b] = [c.points[0], c.points[c.points.length - 1]];
              out.push('0', 'LINE', '8', layer, '62', String(colour), '10', X(a[0]), '20', Y(a[1]), '30', '0', '11', X(b[0]), '21', Y(b[1]), '31', '0');
              count++;
            }
          }
        }
      };
      /** @param {Element} el @param {number[]|null} clip */
      const walk = (el, clip) => {
        for (const child of Array.from(el.children)) {
          const tag = child.localName;
          if (tag === 'defs' || tag === 'clipPath' || tag === 'pattern' || tag === 'image' || tag === 'mask' || tag === 'style') continue;
          if (tag === 'g' && child.hasAttribute('data-hatch')) { hatched(child, boxOf(child, clip)); continue; }
          if (tag === 'g' || tag === 'svg' || tag === 'a') { walk(child, boxOf(child, clip)); continue; }
          if (tag === 'path' || tag === 'rect' || tag === 'line' || tag === 'polyline' || tag === 'polygon') {
            let d = '';
            const a = (n) => Number(child.getAttribute(n) || 0);
            if (tag === 'path') d = child.getAttribute('d') || '';
            else if (tag === 'rect') d = `M${a('x')} ${a('y')}L${a('x') + a('width')} ${a('y')}L${a('x') + a('width')} ${a('y') + a('height')}L${a('x')} ${a('y') + a('height')}Z`;
            else if (tag === 'line') d = `M${a('x1')} ${a('y1')}L${a('x2')} ${a('y2')}`;
            else d = 'M' + String(child.getAttribute('points') || '').trim().replace(/\s+/g, ' ') + (tag === 'polygon' ? 'Z' : '');
            const parts = partsOf(d);
            const stroke = colourOf(inherited(child, 'stroke'));
            const fillPaint = inherited(child, 'fill');
            // A path without a fill attribute is filled black in SVG; a pattern fill keeps its outline, in black.
            const fill = fillPaint === null ? 7 : String(fillPaint).trim().startsWith('url(') ? 7 : colourOf(fillPaint);
            const dash = inherited(child, 'stroke-dasharray');
            const dashed = !!dash && dash !== 'none' && /\d/.test(dash) && !/^\s*0(\s|,|$)/.test(dash);
            if (stroke !== null) for (const p of parts) for (const c of clipped(p, clip)) polyline('LINES', stroke, dashed, c);
            else if (fill !== null) for (const p of parts) for (const c of clipped(Object.assign({}, p, { closed: true }), clip, true)) polyline('FILLS', fill, false, c);
            continue;
          }
          if (tag === 'text') {
            const words = (child.textContent || '').trim();
            if (!words) continue;
            const colour = colourOf(inherited(child, 'fill')) ?? 7;
            const size = parseFloat(inherited(child, 'font-size') || '3') || 3;
            const x = Number(child.getAttribute('x') || 0); const y = Number(child.getAttribute('y') || 0);
            if (clip && (x < clip[0] || x > clip[2] || y < clip[1] || y > clip[3])) continue;
            const turn = /rotate\(\s*(-?[\d.]+)/.exec(child.getAttribute('transform') || '');
            const anchor = inherited(child, 'text-anchor') || 'start';
            const justify = anchor === 'middle' ? 1 : anchor === 'end' ? 2 : 0;
            out.push('0', 'TEXT', '8', 'TEXT', '62', String(colour), '10', X(x), '20', Y(y), '30', '0', '40', num(size * CAP), '1', ascii(words));
            if (turn) out.push('50', num(-Number(turn[1])));
            const wide = /matrix\(\s*([\d.]+)\s+0\s+0\s+1\s/.exec(child.getAttribute('transform') || ''); if (wide) out.push('41', num(Number(wide[1])));
            if (inherited(child, 'font-style') === 'italic') out.push('51', '15');
            if (justify) out.push('72', String(justify), '11', X(x), '21', Y(y), '31', '0');
            count++;
          }
        }
      };
      walk(root, null);
      return { width, height, count };
    }

    /** The file's header and tables: millimetres, the linetypes CONTINUOUS and DASHED, the layers, the style STANDARD. */
    function headOf(extent, layers) {
      const lines = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '9', '$DWGCODEPAGE', '3', 'ANSI_1252',
        '9', '$EXTMIN', '10', '0', '20', '0', '30', '0', '9', '$EXTMAX', '10', num(extent[0]), '20', num(extent[1]), '30', '0', '0', 'ENDSEC',
        '0', 'SECTION', '2', 'TABLES',
        '0', 'TABLE', '2', 'LTYPE', '70', '2',
        '0', 'LTYPE', '2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0',
        '0', 'LTYPE', '2', 'DASHED', '70', '0', '3', '__ __ __', '72', '65', '73', '2', '40', '4.5', '49', '3', '49', '-1.5',
        '0', 'ENDTAB',
        '0', 'TABLE', '2', 'LAYER', '70', String(layers.length)];
      for (const name of layers) lines.push('0', 'LAYER', '2', name, '70', '0', '62', '7', '6', 'CONTINUOUS');
      lines.push('0', 'ENDTAB',
        '0', 'TABLE', '2', 'STYLE', '70', '1',
        '0', 'STYLE', '2', 'STANDARD', '70', '0', '40', '0', '41', '1', '50', '0', '71', '0', '42', '2.5', '3', 'txt', '4', '',
        '0', 'ENDTAB', '0', 'ENDSEC');
      return lines;
    }

    /**
     * Sheets of SVG as one DXF file, side by side, each in its millimetres. Yields between sheets so that the page stays free.
     * @param {string[]} pages whole SVG pages (viz/plan-sheet's build(...).pages)
     * @returns {Promise<{text: string, sheets: number, entities: number}>}
     */
    async function toDxf(pages) {
      const body = []; const named = new Map();
      let dx = 0; let height = 0; let entities = 0;
      for (const page of pages) {
        const got = sheetInto(page, dx, body, named);
        entities += got.count;
        height = Math.max(height, got.height);
        dx += got.width + GAP;
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const lines = headOf([Math.max(0, dx - GAP), height], LAYERS.concat(Array.from(named.values()))).concat(['0', 'SECTION', '2', 'ENTITIES'], body, ['0', 'ENDSEC', '0', 'EOF']);
      return { text: lines.join('\r\n') + '\r\n', sheets: pages.length, entities };
    }

    return { LAYERS, partsOf, clipped, colourOf, toDxf };
  });
})();
