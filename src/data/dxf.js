// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * DXF drawings: dxf-parser (MIT) reads the file to JSON in a shimmed worker, and the same worker turns it into a table
 * (one row per entity with layer, colour, length, area, text and position) and an SVG drawing grouped per layer and
 * per entity, so that the view can hide layers and mark what is selected. Curves are drawn as short line segments
 * after the block transforms, which also gives lengths and areas. HATCH, which dxf-parser does not read, is read here by a handler
 * of its own (the boundary loops: polylines with bulges, and edges of lines, arcs, ellipses and splines) and drawn as a filled path
 * (even-odd, so that islands stay open), solid fills fuller than patterns; its area is the outer loops less the holes.
 * The objects dxf-parser has no reader for, the text of older and binary files and the layouts are data/dxf-more's, put before this worker.
 * For Bygg delar (data/drawing-parts) the worker reads the drawing a third way (`partsOf`): every entity with its layer, the block it
 * came with and its points, kept in the worker (`createWorker`) while the parts are looked for.
 * Standalone worker function: no outer references. The file is untrusted: `harden` replaces the library's readers of polylines, whose
 * counts could make it loop or fill the memory, a hatch's counts are held to what the file has, and what blocks in blocks multiply to
 * is drawn up to `MAX_POINTS`, then cut (`summary.cut`). What no reader takes is counted (`summary.unread`) and kept by data/dxf-file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumDxfWorker() {
    'use strict';
    var UNITS = { 0: '', 1: 'in', 2: 'ft', 3: 'mi', 4: 'mm', 5: 'cm', 6: 'm', 7: 'km', 8: 'µin', 9: 'mil', 10: 'yd', 14: 'dm' };
    var CIRCLE_STEPS = 128;
    var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
    var num = function (v) { return Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : '0'; };
    var hex = function (c) { return '#' + (c & 0xffffff).toString(16).padStart(6, '0'); };

    var IDENTITY = [1, 0, 0, 1, 0, 0];
    function multiply(a, b) { return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]; }
    function apply(m, p) { return [m[0] * p.x + m[2] * p.y + m[4], m[1] * p.x + m[3] * p.y + m[5]]; }
    function placement(x, y, sx, sy, rotation) { var c = Math.cos(rotation); var s = Math.sin(rotation); return [c * sx, s * sx, -s * sy, c * sy, x, y]; }

    function arcPoints(cx, cy, r, from, to) {
      var span = to - from;
      if (span <= 0) span += Math.PI * 2;
      var steps = Math.max(4, Math.ceil(CIRCLE_STEPS * span / (Math.PI * 2)));
      var out = [];
      for (var i = 0; i <= steps; i++) { var a = from + span * i / steps; out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }); }
      return out;
    }
    /** A polyline's points with its bulges drawn as arcs. */
    function bulged(vertices, closed) {
      var out = [];
      var n = vertices.length;
      for (var i = 0; i < n; i++) {
        var a = vertices[i];
        out.push({ x: a.x, y: a.y });
        if (i === n - 1 && !closed) break;
        var b = vertices[(i + 1) % n];
        var bulge = a.bulge || 0;
        if (!bulge) continue;
        var angle = 4 * Math.atan(bulge);
        var dx = b.x - a.x; var dy = b.y - a.y;
        var chord = Math.sqrt(dx * dx + dy * dy);
        if (!chord) continue;
        var r = chord / (2 * Math.sin(Math.abs(angle) / 2));
        var mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        var h = Math.sqrt(Math.max(0, r * r - chord * chord / 4)) * (Math.abs(angle) > Math.PI ? -1 : 1) * (bulge > 0 ? 1 : -1);
        var cx = mid.x - dy / chord * h; var cy = mid.y + dx / chord * h;
        var from = Math.atan2(a.y - cy, a.x - cx);
        var steps = Math.max(4, Math.ceil(CIRCLE_STEPS * Math.abs(angle) / (Math.PI * 2)));
        for (var k = 1; k < steps; k++) { var t = from + angle * k / steps; out.push({ x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) }); }
      }
      return out;
    }
    function ellipsePoints(e) {
      var mx = e.majorAxisEndPoint.x; var my = e.majorAxisEndPoint.y;
      var major = Math.sqrt(mx * mx + my * my);
      var minor = major * (e.axisRatio || 1);
      var rot = Math.atan2(my, mx);
      var from = e.startAngle || 0; var to = e.endAngle === undefined ? Math.PI * 2 : e.endAngle;
      var span = to - from;
      if (span <= 0) span += Math.PI * 2;
      var steps = Math.max(8, Math.ceil(CIRCLE_STEPS * span / (Math.PI * 2)));
      var out = [];
      var c = Math.cos(rot); var s = Math.sin(rot);
      for (var i = 0; i <= steps; i++) { var a = from + span * i / steps; var x = major * Math.cos(a); var y = minor * Math.sin(a); out.push({ x: e.center.x + x * c - y * s, y: e.center.y + x * s + y * c }); }
      return out;
    }
    /** Whether an object lacks its place, as one a cut file ends in the middle of can. */
    function placeless(e) { return (!e.center && /^(CIRCLE|ARC|ELLIPSE)$/.test(e.type)) || (e.type === 'ELLIPSE' && !e.majorAxisEndPoint) || (e.type === 'POINT' && !e.position); }
    function splinePoints(e) {
      var cp = e.controlPoints || [];
      var deg = e.degreeOfSplineCurve || 3;
      var knots = e.knotValues || [];
      if (cp.length <= deg || knots.length < cp.length + deg + 1) return (e.fitPoints && e.fitPoints.length ? e.fitPoints : cp).slice();
      var out = [];
      var lo = knots[deg]; var hi = knots[cp.length];
      if (deg > 25 || cp.length > 100000) return cp.slice();
      var steps = Math.min(2000, (cp.length - deg) * 16);
      for (var s = 0; s <= steps; s++) {
        var u = lo + (hi - lo) * s / steps;
        var span = deg;
        while (span < cp.length - 1 && u >= knots[span + 1]) span++;
        var d = [];
        for (var j = 0; j <= deg; j++) d.push({ x: cp[span - deg + j].x, y: cp[span - deg + j].y });
        for (var r = 1; r <= deg; r++) {
          for (var q = deg; q >= r; q--) {
            var i = span - deg + q;
            var den = knots[i + deg - r + 1] - knots[i];
            var al = den ? (u - knots[i]) / den : 0;
            d[q] = { x: (1 - al) * d[q - 1].x + al * d[q].x, y: (1 - al) * d[q - 1].y + al * d[q].y };
          }
        }
        out.push(d[deg]);
      }
      return out;
    }
    /**
     * dxf-parser's handler for HATCH: the entity's group codes read in order, with the boundary loops by their counts (the seed
     * points after them also use 10/20 and are left out). Layer, colour (ACI 62, true colour 420) and handle as other entities.
     */
    function HatchHandler() { this.ForEntityName = 'HATCH'; }
    HatchHandler.prototype.parseEntity = function (scanner, curr) {
      var pairs = [];
      for (var a = scanner.next(); !scanner.isEOF() && a.code !== 0; a = scanner.next()) pairs.push(a);
      var e = { type: 'HATCH', loops: [], solid: false, pattern: '' };
      var i = 0;
      var peek = function () { return pairs[i]; };
      var take = function () { return pairs[i++]; };
      var num = function (code) { var p = peek(); if (p && p.code === code) { i++; return Number(p.value); } return null; };
      var point = function () { var x = num(10); var y = num(20); return { x: x || 0, y: y || 0 }; };
      var point2 = function () { var x = num(11); var y = num(21); return { x: x || 0, y: y || 0 }; };
      /** A count in the file, never more than there are pairs left. */
      var counted = function (code) { return Math.min(num(code) || 0, pairs.length - i); };
      var skipRefs = function () { var n = num(97) || 0; for (var k = 0; k < n && peek() && peek().code === 330; k++) i++; };
      // The head, up to the number of boundary paths.
      while (i < pairs.length && pairs[i].code !== 91) {
        var h = take();
        if (h.code === 8) e.layer = String(h.value);
        else if (h.code === 62) e.colorIndex = Number(h.value);
        else if (h.code === 420) e.color = Number(h.value);
        else if (h.code === 5) e.handle = String(h.value);
        else if (h.code === 60) e.visible = Number(h.value) === 0;
        else if (h.code === 2) e.pattern = String(h.value);
        else if (h.code === 70) e.solid = Number(h.value) === 1;
      }
      paint(e, pairs.slice(0, i));
      var paths = num(91) || 0; var before = -1;
      for (var pth = 0; pth < paths && i < pairs.length && i !== before; pth++) {
        before = i;
        var flags = num(92) || 0;
        var loop = { external: !!(flags & 1), points: [] };
        if (flags & 2) {
          var hasBulge = num(72); var closedFlag = num(73); var nv = counted(93);
          var verts = [];
          for (var v = 0; v < nv; v++) { var pt = point(); if (hasBulge) { var bg = num(42); if (bg) pt.bulge = bg; } verts.push(pt); }
          loop.points = bulged(verts, true); loop.closed = closedFlag !== 0 || true;
        } else {
          var ne = counted(93);
          for (var ed = 0; ed < ne; ed++) {
            var kind = num(72);
            var pts = [];
            if (kind === 1) { pts = [point(), point2()]; }
            else if (kind === 2) {
              // A clockwise edge (73 = 0) stores its angles mirrored: the arc from 360 - end to 360 - start, walked backwards.
              var c = point(); var r = num(40) || 0; var d0 = num(50) || 0; var d1 = num(51) || 0; var ccw = num(73);
              if (ccw === 0) pts = arcPoints(c.x, c.y, r, (360 - d1) * Math.PI / 180, (360 - d0) * Math.PI / 180).reverse();
              else pts = arcPoints(c.x, c.y, r, d0 * Math.PI / 180, d1 * Math.PI / 180);
            } else if (kind === 3) {
              var ce = point(); var mj = point2(); var ratio = num(40) || 1; var s0 = (num(50) || 0) * Math.PI / 180; var s1 = (num(51) || 0) * Math.PI / 180; var ccwE = num(73);
              pts = ccwE === 0 ? ellipsePoints({ center: ce, majorAxisEndPoint: mj, axisRatio: ratio, startAngle: 2 * Math.PI - s1, endAngle: 2 * Math.PI - s0 }).reverse()
                : ellipsePoints({ center: ce, majorAxisEndPoint: mj, axisRatio: ratio, startAngle: s0, endAngle: s1 });
            } else if (kind === 4) {
              var degree = num(94) || 3; num(73); num(74); var nk = counted(95); var nc = counted(96);
              var knots = []; for (var kk = 0; kk < nk; kk++) knots.push(num(40) || 0);
              var cps = []; for (var cc = 0; cc < nc; cc++) { cps.push(point()); num(42); }
              var nf = counted(97); var fits = []; for (var ff = 0; ff < nf; ff++) fits.push(point2());
              for (var tg = 0; tg < 4 && peek() && (peek().code === 12 || peek().code === 22 || peek().code === 13 || peek().code === 23); tg++) i++;
              pts = splinePoints({ controlPoints: cps, degreeOfSplineCurve: degree, knotValues: knots, fitPoints: fits });
            }
            // Each edge goes on from where the last one ended.
            for (var q = 0; q < pts.length; q++) { var last = loop.points[loop.points.length - 1]; if (!last || Math.abs(last.x - pts[q].x) > 1e-9 || Math.abs(last.y - pts[q].y) > 1e-9) loop.points.push(pts[q]); }
          }
          loop.closed = true;
        }
        skipRefs();
        if (loop.points.length >= 3) e.loops.push(loop);
      }
      return e;
    };
    /** An object's common facts (layer, colour, handle, whether it shows) read from its pairs by the library's own reader of lines. */
    var lineReader = null;
    function paint(e, pairs) {
      if (!lineReader) return;
      var list = pairs.filter(function (p) { return p.code === 5 || p.code === 6 || p.code === 8 || p.code === 60 || p.code === 62 || p.code === 67 || p.code === 420; }); var at = 0;
      var got = lineReader.parseEntity({ next: function () { return at < list.length ? list[at++] : { code: 0, value: '' }; }, isEOF: function () { return false; }, rewind: function () { at--; } }, { value: e.type });
      for (var k in got) if (k !== 'type' && k !== 'vertices') e[k] = got[k];
    }
    /** LWPOLYLINE and POLYLINE by what the file has, not by the counts it states; vertex numbers (91) and curves' frames are passed over. */
    function PolylineHandler() { this.ForEntityName = 'POLYLINE'; }
    function LwPolylineHandler() { this.ForEntityName = 'LWPOLYLINE'; }
    PolylineHandler.prototype.parseEntity = LwPolylineHandler.prototype.parseEntity = function (scanner, curr) {
      var e = { type: curr.value, vertices: [], shape: false };
      var read = function () { var out = []; var p = scanner.next(); while (!scanner.isEOF() && p.code !== 0) { out.push(p); p = scanner.next(); } return { pairs: out, end: p }; };
      var head = read(); var v = null;
      var part = function (p) { if (p.code === 10) { v = { x: p.value, y: 0 }; e.vertices.push(v); } else if (v && p.code === 20) v.y = p.value; else if (v && p.code === 42 && p.value) v.bulge = p.value; };
      paint(e, head.pairs);
      var flags = 0;
      head.pairs.forEach(function (p) { if (p.code === 70) flags = p.value; });
      e.shape = (flags & 1) === 1;
      if (e.type === 'LWPOLYLINE') { head.pairs.forEach(part); return e; }
      while (head.end.code === 0 && head.end.value === 'VERTEX' && !scanner.isEOF()) {
        head = read();
        var kind = 0; head.pairs.forEach(function (p) { if (p.code === 70) kind = p.value; });
        // The control points of a curve that is given by its fitted points, and a mesh's faces, are no points of the line.
        if (((flags & 4) && (kind & 16)) || ((kind & 128) && !(kind & 64))) continue;
        v = null; head.pairs.forEach(part);
      }
      if (head.end.value === 'SEQEND' && !scanner.isEOF()) read();
      return e;
    };
    /** The library with these readers in every parser. */
    function harden(Lib) {
      var parse = Lib.prototype.parseSync;
      if (parse.hardened) return;
      Lib.prototype.parseSync = function (text) {
        this.registerEntityHandler(PolylineHandler); this.registerEntityHandler(LwPolylineHandler);
        var own = this._entityHandlers; lineReader = own.LINE; if (this.tilt) this.tilt();
        return parse.call(this, text);
      };
      Lib.prototype.parseSync.hardened = true;
    }
    /** \\U+XXXX as its character, and AutoCAD's own signs (%%c, %%d, %%p) and caret. */
    function uni(s) { s = String(s); return s.indexOf('\\U+') < 0 ? s : s.replace(/\\U\+([0-9A-Fa-f]{4})/g, function (_m, h) { var c = parseInt(h, 16); return c < 32 ? _m : String.fromCharCode(c); }); }
    function signs(s) { return uni(s).replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[uUoO]/g, '').replace(/\^ /g, '^'); }
    function cleanMtext(text) {
      // What is escaped is a sign of its own, not a code: it is put aside while the codes are taken out.
      return signs(text || '').replace(/\\([\\{}])/g, function (_m, c) { return c === '\\' ? '\u0001' : c === '{' ? '\u0002' : '\u0003'; }).replace(/\\~/g, ' ').replace(/\\S([^;]*);/g, function (_m, x) { return x.replace(/[#^]/, '/'); })
        .replace(/\\[PN]/g, '\n').replace(/\\[A-Za-z][^;\\]*;/g, '').replace(/\\[LlOoKk]/g, '').replace(/[{}]/g, '').replace(/\u0001/g, '\\').replace(/\u0002/g, '{').replace(/\u0003/g, '}');
    }

    /** The most coordinates (x and y each) the lines of an underlay give (`lines`); the rest of the drawing is left out. */
    var MAX_LINE_COORDS = 4000000;
    /** The most points a drawing is drawn with, blocks in blocks counted as often as they are drawn. */
    var MAX_POINTS = 6000000;

    function convert(text, wantLines) {
      var Lib = self.DxfParser && self.DxfParser.default ? self.DxfParser.default : self.DxfParser;
      var parser = new Lib();
      if (typeof parser.registerEntityHandler === 'function') parser.registerEntityHandler(HatchHandler);
      // @ts-ignore data/dxf-more stands beside this function in the worker
      var more = dataspatiumDxfMore();
      more.register(parser, cleanMtext);
      var dxf = parser.parseSync(more.prepare(text));
      if (!dxf || !dxf.entities) throw new Error('notdxf');
      var extra = more.arrange(dxf); var known = more.facts(dxf.entities);
      var layerTable = (dxf.tables && dxf.tables.layer && dxf.tables.layer.layers) || {};
      layerTable = Object.keys(layerTable).reduce(function (all, n) { all.set(uni(n), layerTable[n]); return all; }, new Map());
      var points = 0; var tooMuch = false;
      var blocks = dxf.blocks || {};
      var minX = Infinity; var minY = Infinity; var maxX = -Infinity; var maxY = -Infinity;
      // The model's drawing, and one for each layout with its own extent: { groups, box }.
      var sheets = new Map(); var sheet = null;
      var enter = function (name) {
        if (sheet) sheet.box = [minX, minY, maxX, maxY];
        if (!sheets.has(name)) sheets.set(name, { groups: new Map(), box: [Infinity, Infinity, -Infinity, -Infinity], endless: [], waiting: [] });
        sheet = sheets.get(name); minX = sheet.box[0]; minY = sheet.box[1]; maxX = sheet.box[2]; maxY = sheet.box[3];
      };
      enter(null);
      // The polylines as flat [x0, y0, x1, y1, …] after the block transforms, for an underlay in the plan (K5); none when not asked.
      var sink = wantLines ? [] : null; var sinkCoords = 0; var sinkCut = false;
      // Its texts beside them, a line of text each: where its foot stands, its height, its turn in degrees and how it hangs on its place.
      var texts = []; var MAX_TEXTS = 20000;
      var extend = function (x, y) { if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; };
      var colorOf = function (e, inherited) {
        if (e.color !== undefined && e.color !== null) return e.color;
        var l = layerTable.get(uni(e.layer));
        if (l && l.color !== undefined && l.color !== null) return l.color;
        return inherited === undefined ? 0 : inherited;
      };

      /**
       * How an MTEXT hangs on its place by its attachment point (1 to 9: from the left, from the top): the SVG attribute for along the
       * line and how far down the first line stands; `wide` and `share` are its width and how much of it lies before the place.
       */
      function hung(e, str, size) {
        var lines = str.split('\n'); var ap = e.type === 'MTEXT' ? Math.min(9, Math.max(1, Math.floor(e.attachmentPoint) || 1)) - 1 : -1;
        if (ap < 0) return { attr: '', down: 0, share: 0, top: size, low: 0, wide: size * str.length * 0.5 };
        var high = size * (0.7 + 1.2 * (lines.length - 1)); var above = high * Math.floor(ap / 3) / 2; var k = ap % 3;
        return { attr: k ? ' text-anchor="' + (k === 1 ? 'middle' : 'end') + '"' : '', down: size * 0.7 - above, share: k / 2, top: above, low: above - high, wide: size * 0.5 * lines.reduce(function (a, l) { return Math.max(a, l.length); }, 0) };
      }
      /** A text that reads backwards, as in a mirrored block: its lines in a plane of their own. */
      function mirrored(e, m, at, turn, str) {
        var a = (e.rotation || 0) * Math.PI / 180; var t = multiply(multiply([m[0], m[1], m[2], m[3], 0, 0], [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]), [turn[0], 0, 0, turn[1], 0, 0]);
        var scale = Math.hypot(t[0], t[1]); var size = (e.textHeight || e.height || 1) * scale;
        if (!(scale > 0) || !Number.isFinite(scale) || !Number.isFinite(at[0]) || !Number.isFinite(at[1])) return '';
        t = t.map(function (v) { return v / scale; });
        var hang = hung(e, str, size);
        [[-hang.share, hang.low], [1 - hang.share, hang.top]].forEach(function (c) { var end = apply(t, { x: c[0] * hang.wide, y: c[1] }); extend(at[0] + end[0], at[1] + end[1]); });
        var six = function (v) { return String(Math.round(v * 1e6) / 1e6 || 0); };
        var matrix = [t[0], -t[1], -t[2], t[3]].map(six).concat([num(at[0]), num(-at[1])]).join(' ');
        return str.split('\n').map(function (line, i) { return '<text x="0" y="' + num(hang.down + i * size * 1.2) + '" font-size="' + num(size) + '"' + hang.attr + ' transform="matrix(' + matrix + ')">' + esc(line) + '</text>'; }).join('');
      }
      /** The part of a line without an end that lies in a box, as two points; null for none (Liang and Barsky). */
      function within(l, b) {
        var t0 = l.both ? -Infinity : 0; var t1 = Infinity;
        for (var k = 0; k < 2; k++) {
          if (!l.d[k]) { if (l.p[k] < b[k] || l.p[k] > b[k + 2]) return null; continue; }
          var u = (b[k] - l.p[k]) / l.d[k]; var w = (b[k + 2] - l.p[k]) / l.d[k];
          t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w));
        }
        return t0 < t1 && Number.isFinite(t0) && Number.isFinite(t1) ? [t0, t1].map(function (s) { return [l.p[0] + l.d[0] * s, l.p[1] + l.d[1] * s]; }) : null;
      }
      /** The lines without an end drawn across the extent of their sheet and its edge, which they do not widen. */
      function finish(own) {
        var b = own.box; var list = own.endless.filter(function (l) { return Number.isFinite(l.p[0]) && Number.isFinite(l.p[1]); });
        if (!list.length) return;
        if (!Number.isFinite(b[0])) {
          var xs = list.map(function (l) { return l.p[0]; }); var ys = list.map(function (l) { return l.p[1]; });
          var low = function (v) { return v.reduce(function (a, c) { return Math.min(a, c); }); }; var high = function (v) { return v.reduce(function (a, c) { return Math.max(a, c); }); };
          var room = Math.max(high(xs) - low(xs), high(ys) - low(ys), 1) / 2;
          b = own.box = [low(xs) - room, low(ys) - room, high(xs) + room, high(ys) + room];
        }
        var edge = Math.max(b[2] - b[0], b[3] - b[1], 1e-6) * 0.02; b = [b[0] - edge, b[1] - edge, b[2] + edge, b[3] + edge];
        own.waiting.forEach(function (w) {
          w.list[w.at] = w.list[w.at].replace(/<path data-endless="(\d+)"\/>/g, function (_m, k) {
            var ends = within(own.endless[k], b);
            if (!ends) return '';
            if (sink && sinkCoords + 4 <= MAX_LINE_COORDS) { sink.push([ends[0][0], ends[0][1], ends[1][0], ends[1][1]]); sinkCoords += 4; }
            return '<path d="M' + num(ends[0][0]) + ' ' + num(-ends[0][1]) + 'L' + num(ends[1][0]) + ' ' + num(-ends[1][1]) + '"/>';
          });
        });
      }

      /** Whether the file has a layer switched off or frozen. */
      function away(name) { var l = layerTable.get(name); return !!l && l.visible === false; }
      /** An object in a block: one on a layer that does not show is drawn as hidden, measures nothing and is not in an underlay. */
      function inBlock(e, m, measure, color, depth) {
        var name = e.layer === undefined || e.layer === null ? '0' : uni(e.layer);
        if (name === '0' || !away(name)) return draw(e, m, measure, color, depth);
        if (sink) return '';
        var svg = draw(e, m, { length: 0, area: 0 }, color, depth);
        return svg ? '<g data-layer="' + esc(name) + '" display="none">' + svg + '</g>' : '';
      }
      /** Draws one entity: returns SVG text and adds to the measures. */
      function draw(e, m, measure, inheritedColor, depth) {
        if (e.visible === false || placeless(e)) return '';
        // An arrowhead is a sign, not a part of its line's length.
        if (e.mark) measure = { length: 0, area: 0 };
        if (++points > MAX_POINTS) { tooMuch = true; return ''; }
        if (e.ocs) m = multiply(m, e.ocs);
        // A line without an end is drawn when the rest has its extent; until then its number stands in its place.
        if (e.endless) {
          var from = apply(m, e.endless.p); var v = e.endless.d;
          sheet.endless.push({ p: from, d: [m[0] * v.x + m[2] * v.y, m[1] * v.x + m[3] * v.y], both: e.endless.both });
          e = Object.assign({}, e, { type: 'ENDLESS' });
        }
        var path = function (list, closed) {
          if (!list || list.length < 1) return '';
          points += list.length;
          var d = ''; var len = 0; var area = 0; var prev = null; var first = null;
          var flat = sink && !sinkCut ? [] : null;
          for (var i = 0; i < list.length; i++) {
            var p = apply(m, list[i]);
            if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
            if (flat) flat.push(p[0], p[1]);
            extend(p[0], p[1]);
            d += (prev ? 'L' : 'M') + num(p[0]) + ' ' + num(-p[1]);
            if (prev) { len += Math.hypot(p[0] - prev[0], p[1] - prev[1]); area += (prev[0] - first[0]) * (p[1] - first[1]) - (p[0] - first[0]) * (prev[1] - first[1]); } else first = p;
            prev = p;
          }
          if (closed && prev && first) { len += Math.hypot(first[0] - prev[0], first[1] - prev[1]); d += 'Z'; measure.area += Math.abs(area) / 2; }
          if (flat && closed && first) flat.push(first[0], first[1]);
          if (flat && flat.length >= 4) { if (sinkCoords + flat.length > MAX_LINE_COORDS) sinkCut = true; else { sink.push(flat); sinkCoords += flat.length; } }
          measure.length += len;
          return d ? '<path d="' + d + '"/>' : '';
        };
        var color = colorOf(e, inheritedColor);
        var body = '';
        switch (e.type) {
          case 'ENDLESS': body = '<path data-endless="' + (sheet.endless.length - 1) + '"/>'; break;
          case 'LINE': body = path(e.vertices, false); break;
          case 'LWPOLYLINE': case 'POLYLINE': {
            if (e.sub) { for (var mi = 0; mi < e.sub.length; mi++) body += draw(e.sub[mi], m, measure, color, depth + 1); break; }
            var closed = !!e.shape; body = path(bulged(e.vertices || [], closed), closed); break; }
          case 'CIRCLE': body = path(arcPoints(e.center.x, e.center.y, e.radius, 0, Math.PI * 2).slice(0, -1), true); break;
          case 'ARC': body = path(arcPoints(e.center.x, e.center.y, e.radius, e.startAngle || 0, e.endAngle || 0), false); break;
          case 'ELLIPSE': { var full = (e.endAngle === undefined || Math.abs((e.endAngle - (e.startAngle || 0)) - Math.PI * 2) < 1e-6); body = path(ellipsePoints(e), full); break; }
          case 'SPLINE': body = path(splinePoints(e), !!e.closed); break;
          case 'POINT': { var pt = apply(m, e.position); extend(pt[0], pt[1]); body = '<circle cx="' + num(pt[0]) + '" cy="' + num(-pt[1]) + '" r="0.5"/>'; break; }
          case 'HATCH': {
            // Every loop in one path, even-odd so that the islands stay open; the area is the outer loops less the holes.
            var d = ''; var outer = 0; var holes = 0; var perimeter = 0;
            for (var li = 0; li < (e.loops || []).length; li++) {
              var lp = e.loops[li].points; var a2 = 0; var prevH = null; var firstH = null;
              for (var pi = 0; pi < lp.length; pi++) {
                var hp = apply(m, lp[pi]); extend(hp[0], hp[1]);
                d += (pi ? 'L' : 'M') + num(hp[0]) + ' ' + num(-hp[1]);
                if (prevH) { a2 += (prevH[0] - firstH[0]) * (hp[1] - firstH[1]) - (hp[0] - firstH[0]) * (prevH[1] - firstH[1]); perimeter += Math.hypot(hp[0] - prevH[0], hp[1] - prevH[1]); } else firstH = hp;
                prevH = hp;
              }
              if (prevH && firstH) { perimeter += Math.hypot(firstH[0] - prevH[0], firstH[1] - prevH[1]); }
              d += 'Z';
              if (e.loops[li].external || li === 0) outer += Math.abs(a2) / 2; else holes += Math.abs(a2) / 2;
            }
            if (!d) break;
            measure.area += Math.max(0, outer - holes); measure.length += perimeter;
            body = '<path d="' + d + '" fill="currentColor" fill-rule="evenodd" fill-opacity="' + (e.solid ? '0.55' : '0.2') + '" stroke="currentColor" stroke-width="0.6" vector-effect="non-scaling-stroke"/>';
            break;
          }
          case 'SOLID': case '3DFACE': {
            var v = e.points || e.vertices || [];
            var ordered = e.type === 'SOLID' && v.length === 4 ? [v[0], v[1], v[3], v[2]] : v;
            body = path(ordered.map(function (q) { return { x: q.x, y: q.y }; }), true);
            break;
          }
          case 'TEXT': case 'MTEXT': case 'ATTRIB': case 'ATTDEF': {
            var pos = e.startPoint || e.position;
            // What an insert asks for is not drawn with its block, but for a constant; in the drawing itself it shows its name.
            if (!pos || (e.type === 'ATTDEF' && (e.invisible || (depth && !e.constant)))) break;
            var str = e.type === 'MTEXT' ? cleanMtext(e.text) : signs((e.type === 'ATTDEF' && !depth ? e.tag : e.text) || '');
            if (!str) break;
            var at = apply(m, pos);
            var turn = e.turn || [e.flags & 2 ? -1 : 1, e.flags & 4 ? -1 : 1];
            if (sink) {
              // Read from the left also where a mirrored block turns it: an underlay is there to be read.
              var tall = (e.textHeight || e.height || 1) * Math.hypot(m[0], m[1]); var held = hung(e, str, tall); var way = (e.rotation || 0) * Math.PI / 180;
              var ax = m[0] * Math.cos(way) + m[2] * Math.sin(way); var ay = m[1] * Math.cos(way) + m[3] * Math.sin(way); var angle = Math.atan2(ay, ax);
              str.split('\n').forEach(function (one, i) {
                if (!one.trim() || !(tall > 0) || !Number.isFinite(at[0] + at[1] + tall)) return;
                if (texts.length >= MAX_TEXTS) { sinkCut = true; return; }
                var under = held.down + i * tall * 1.2;
                texts.push({ text: one, at: [at[0] + under * Math.sin(angle), at[1] - under * Math.cos(angle)], size: tall, turn: angle * 180 / Math.PI, share: held.share });
              });
            }
            if (m[0] * m[3] - m[1] * m[2] < 0 || turn[0] * turn[1] < 0) { body = mirrored(e, m, at, turn, str); break; }
            var scale = Math.hypot(m[0], m[1]);
            var size = (e.textHeight || e.height || 1) * scale;
            var rot = (e.rotation || 0) + Math.atan2(m[1], m[0]) * 180 / Math.PI + (turn[0] < 0 ? 180 : 0);
            var hang = hung(e, str, size); var lean = e.type === 'MTEXT' ? rot * Math.PI / 180 : 0;
            [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(function (c) { var hx = (c[0] - hang.share) * hang.wide; var hy = c[1] ? hang.top : hang.low; extend(at[0] + hx * Math.cos(lean) - hy * Math.sin(lean), at[1] + hx * Math.sin(lean) + hy * Math.cos(lean)); });
            body = str.split('\n').map(function (line, i) {
              return '<text x="' + num(at[0]) + '" y="' + num(-at[1] + hang.down + i * size * 1.2) + '" font-size="' + num(size) + '"' + hang.attr + (rot ? ' transform="rotate(' + num(-rot) + ' ' + num(at[0]) + ' ' + num(-at[1]) + ')"' : '') + '>' + esc(line) + '</text>';
            }).join('');
            break;
          }
          case 'INSERT': {
            var block = blocks[e.name];
            if (!block || !block.entities || depth > 16) break;
            var cols = Math.min(e.columnCount || 1, 1000); var rowsN = Math.min(e.rowCount || 1, 1000);
            var base = block.position ? placement(-block.position.x, -block.position.y, 1, 1, 0) : IDENTITY;
            var pos2 = e.position || { x: 0, y: 0 };
            for (var cx = 0; cx < cols; cx++) for (var cy = 0; cy < rowsN && !tooMuch; cy++) {
              var place = placement(pos2.x, pos2.y, e.xScale === undefined ? 1 : e.xScale, e.yScale === undefined ? 1 : e.yScale, (e.rotation || 0) * Math.PI / 180);
              var offset = placement(cx * (e.columnSpacing || 0), cy * (e.rowSpacing || 0), 1, 1, 0);
              var inner = multiply(multiply(multiply(m, place), offset), base);
              for (var bi = 0; bi < block.entities.length; bi++) body += inBlock(block.entities[bi], inner, measure, color, depth + 1);
            }
            break;
          }
          case 'DIMENSION': {
            var dim = e.block ? blocks[e.block] : null;
            if (dim && dim.entities && depth <= 16) for (var di = 0; di < dim.entities.length; di++) body += inBlock(dim.entities[di], m, measure, color, depth + 1);
            break;
          }
          // An object data/dxf-more read, drawn as the plain ones it stands for.
          default: if (e.sub && depth <= 16) for (var si = 0; si < e.sub.length; si++) body += draw(e.sub[si], m, measure, color, depth + 1); break;
        }
        if (!body) return '';
        var rgb = color === 0 || color === 16777215 ? null : hex(color);
        return rgb ? '<g stroke="' + rgb + '" fill="none" color="' + rgb + '">' + body + '</g>' : body;
      }

      /** What the hatching drawn as a nameless block is of, as the app writes it (viz/model-dxf); such a block's own name says nothing. */
      function hatched(e) {
        var all = (e.extendedData && e.extendedData.customStrings) || [];
        for (var i = 0; i < all.length; i++) { var m = /^Hatch: ([^]+)$/.exec(signs(all[i])); if (m) return m[1]; }
        return null;
      }

      var rows = []; var layerStats = new Map(); var typeCounts = new Map();
      for (var i = 0; i < dxf.entities.length; i++) {
        var e = dxf.entities[i];
        if (sink && e.layout) continue;
        enter(e.layout); var groups = sheet.groups;
        var measure = { length: 0, area: 0 };
        var layer = e.layer === undefined || e.layer === null ? '0' : uni(e.layer);
        var svg = sink && away(layer) ? '' : draw(e, IDENTITY, measure, undefined, 0);
        var id = i + 1;
        if (svg) {
          if (!groups.has(layer)) groups.set(layer, []);
          groups.get(layer).push('<g data-id="' + id + '">' + svg + '</g>');
          if (svg.indexOf('data-endless') >= 0) sheet.waiting.push({ list: groups.get(layer), at: groups.get(layer).length - 1 });
        }
        var anchor = more.placed(e, e.position || e.startPoint || e.center || (e.vertices && e.vertices[0])) || null;
        var color = colorOf(e);
        var label = e.type === 'INSERT' ? (/^\*X/i.test(e.name) ? hatched(e) : uni(e.name)) : e.type === 'HATCH' ? e.pattern || null : (e.type === 'MTEXT' ? cleanMtext(e.text) : (e.text === undefined ? null : signs(e.text)));
        var round = function (v) { return Math.round(v * 1e6) / 1e6; };
        rows.push([id, String(e.type || ''), layer, color === 0 || color === undefined ? null : hex(color), measure.length ? round(measure.length) : null, measure.area ? round(measure.area) : null, label, anchor ? round(anchor.x) : null, anchor ? round(anchor.y) : null].concat(known.layouts ? [e.layout] : []));
        typeCounts.set(e.type, (typeCounts.get(e.type) || 0) + 1);
        var st = layerStats.get(layer) || { count: 0, length: 0, area: 0 };
        st.count++; st.length += measure.length; st.area += measure.area;
        layerStats.set(layer, st);
      }
      if (!rows.length) throw new Error('emptydxf');
      enter(null);
      sheets.forEach(finish); minX = sheet.box[0]; minY = sheet.box[1]; maxX = sheet.box[2]; maxY = sheet.box[3];
      if (!Number.isFinite(minX)) { minX = 0; minY = 0; maxX = 1; maxY = 1; }
      var w = Math.max(maxX - minX, 1e-6); var h = Math.max(maxY - minY, 1e-6); var pad = Math.max(w, h) * 0.02;
      var parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + num(minX - pad) + ' ' + num(-maxY - pad) + ' ' + num(w + pad * 2) + ' ' + num(h + pad * 2) + '" stroke="currentColor" fill="none" stroke-width="1" font-family="sans-serif">',
        '<style>path,circle{vector-effect:non-scaling-stroke}text{fill:currentColor;stroke:none}</style>'];
      var write = function (list, name) {
        var info = layerTable.get(name);
        parts.push('<g data-layer="' + esc(name) + '"' + (info && info.visible === false ? ' display="none"' : '') + '>' + list.join('') + '</g>');
      };
      sheet.groups.forEach(write);
      if (!sink) (known.layouts || []).forEach(function (l) {
        var own = sheets.get(l.name); var b = Number.isFinite(own.box[0]) ? own.box : [0, 0, 1, 1]; var bw = Math.max(b[2] - b[0], 1e-6); var bh = Math.max(b[3] - b[1], 1e-6); var edge = Math.max(bw, bh) * 0.02;
        parts.push('<g data-layout="' + esc(l.name) + '" data-box="' + [b[0] - edge, -b[3] - edge, bw + edge * 2, bh + edge * 2].map(num).join(' ') + '" display="none">');
        own.groups.forEach(write);
        parts.push('</g>');
      });
      parts.push('</svg>');
      var layers = Array.from(layerStats.keys()).sort().map(function (name) {
        var info = layerTable.get(name); var st = layerStats.get(name);
        return { name: name, color: info && info.color ? hex(info.color) : null, count: st.count, length: Math.round(st.length * 1e6) / 1e6, area: Math.round(st.area * 1e6) / 1e6, visible: !(info && info.visible === false) };
      });
      var header = dxf.header || {};
      var summary = { format: 'dxf', version: header.$ACADVER ? String(header.$ACADVER) : '', units: UNITS[header.$INSUNITS] || '', entities: rows.length, layers: layers, blocks: Object.keys(blocks).filter(function (n) { return n.charAt(0) !== '*'; }).length, types: Array.from(typeCounts.entries()).map(function (x) { return { name: x[0], count: x[1] }; }).sort(function (a, b) { return b.count - a.count; }), bounds: [minX, minY, maxX, maxY] };
      Object.assign(summary, known);
      if (extra) summary.extra = extra;
      if (tooMuch) summary.cut = true;
      // The coordinate system, when the file's first comments name it (io/dxf-write writes it there).
      var system = /^\s*999\s*\r?\n[^\r\n]*EPSG:(\d{4,5})/.exec(text.slice(0, 2000));
      if (system) summary.crs = 'EPSG:' + system[1];
      if (sink) return { summary: summary, lines: sink, texts: texts, cut: sinkCut };
      return { summary: summary, rows: rows, svg: parts.join(''), extra: extra };
    }

    /**
     * The drawing as data/drawing-parts reads it: items in the drawing's units after the block transforms, each {id (the entity's row),
     * layer, ins (its innermost insert or -1), kind: path | curve | arc | circle | hatch | text, pts, closed, curves (the stretches of
     * pts that are bent), c and r, sweep (an arc's, radians), text and h, dashed (true for one with a line type of its own that is not
     * whole)}, and the inserts {name, layer, m, parent, items}. An entity on
     * layer 0 in a block lies on its insert's layer, as CAD draws it; layers switched off in the file and the layouts are left out.
     */
    function partsOf(text) {
      var Lib = self.DxfParser && self.DxfParser.default ? self.DxfParser.default : self.DxfParser;
      var parser = new Lib();
      if (typeof parser.registerEntityHandler === 'function') parser.registerEntityHandler(HatchHandler);
      // @ts-ignore data/dxf-more stands beside this function in the worker
      var more = dataspatiumDxfMore();
      more.register(parser, cleanMtext);
      var dxf = parser.parseSync(more.prepare(text));
      if (!dxf || !dxf.entities) throw new Error('notdxf');
      more.arrange(dxf);
      var layerTable = new Map(Object.entries((dxf.tables && dxf.tables.layer && dxf.tables.layer.layers) || {}));
      var blocks = dxf.blocks || {}; var items = []; var inserts = []; var coords = 0; var cut = false;
      function walk(e, id, m, insert, outer, depth) {
        if (e.visible === false || e.mark || cut || placeless(e)) return;
        var own = e.layer === undefined || e.layer === null ? '0' : String(e.layer);
        var layer = own === '0' && outer !== null ? outer : own;
        if (layerTable.has(layer) && layerTable.get(layer).visible === false) return;
        var add = function (kind, points, extra) {
          var it = { id: id, layer: layer, ins: insert, kind: kind, pts: points.map(function (p) { return apply(m, p); }), closed: false };
          if (e.lineType && !/^(bylayer|byblock|continuous)$/i.test(e.lineType)) it.dashed = true;
          for (var k in extra) it[k] = extra[k];
          coords += it.pts.length * 2;
          if (coords > MAX_LINE_COORDS) { cut = true; return null; }
          for (var up = insert; up >= 0; up = inserts[up].parent) inserts[up].items.push(items.length);
          items.push(it); return it;
        };
        if (e.ocs) m = multiply(m, e.ocs);
        // An object data/dxf-more read is the plain ones it stands for.
        if (e.sub) { if (depth <= 16) e.sub.forEach(function (one) { walk(one, id, m, insert, layer, depth + 1); }); return; }
        // An arc stays one when the block is scaled alike both ways.
        var sx = Math.hypot(m[0], m[1]); var sy = Math.hypot(m[2], m[3]); var even = Math.abs(sx - sy) <= 1e-6 * Math.max(sx, sy) && Math.abs(m[0] * m[2] + m[1] * m[3]) <= 1e-6 * sx * sy;
        switch (e.type) {
          case 'LINE': add('path', e.vertices || [], {}); break;
          case 'LWPOLYLINE': case 'POLYLINE': {
            var vs = e.vertices || []; var closed = !!e.shape; var curves = []; var pts = [];
            for (var i = 0; i < vs.length; i++) {
              var last = i === vs.length - 1;
              var part = vs[i].bulge && (!last || closed) ? bulged([vs[i], last ? vs[0] : vs[i + 1]], false).slice(0, -1) : [{ x: vs[i].x, y: vs[i].y }];
              if (part.length > 1) curves.push([pts.length, pts.length + part.length]);
              pts = pts.concat(part);
            }
            if (pts.length > 1) add('path', pts, { closed: closed, curves: curves });
            break;
          }
          case 'CIRCLE': add(even ? 'circle' : 'curve', arcPoints(e.center.x, e.center.y, e.radius, 0, Math.PI * 2).slice(0, -1), { closed: true, c: apply(m, e.center), r: e.radius * sx }); break;
          case 'ARC': {
            var from = e.startAngle || 0; var span = (e.endAngle || 0) - from; if (span <= 0) span += Math.PI * 2;
            add(even ? 'arc' : 'curve', arcPoints(e.center.x, e.center.y, e.radius, from, e.endAngle || 0), { c: apply(m, e.center), r: e.radius * sx, sweep: span }); break;
          }
          case 'ELLIPSE': { var full = e.endAngle === undefined || Math.abs((e.endAngle - (e.startAngle || 0)) - Math.PI * 2) < 1e-6; add('curve', ellipsePoints(e), { closed: full }); break; }
          case 'SPLINE': add('curve', splinePoints(e), { closed: !!e.closed }); break;
          case 'HATCH': (e.loops || []).forEach(function (loop) { if (loop.external || e.loops.length === 1) add('hatch', loop.points, { closed: true }); }); break;
          case 'SOLID': case '3DFACE': { var v = e.points || e.vertices || []; add('hatch', e.type === 'SOLID' && v.length === 4 ? [v[0], v[1], v[3], v[2]] : v, { closed: true }); break; }
          case 'TEXT': case 'MTEXT': case 'ATTRIB': {
            if (e.hidden) break;
            var str = (e.type === 'MTEXT' ? cleanMtext(e.text) : signs(e.text === undefined ? '' : e.text)).trim();
            var pos = e.startPoint || e.position;
            if (!str || !pos) break;
            // The text's middle: its own point says where it begins, or with an alignment the point it is laid out from.
            var lines = str.split('\n'); var size = e.textHeight || e.height || 1; var wide = size * 0.8 * Math.max.apply(null, lines.map(function (l) { return l.length; }));
            var dx = wide / 2; var dy = size / 2;
            if (e.type === 'MTEXT') { var ap = e.attachmentPoint || 1; dx = [wide / 2, 0, -wide / 2][(ap - 1) % 3]; dy = [-1, 0, 1][Math.floor((ap - 1) / 3)] * size * 0.7 * lines.length; } else if ((e.halign || e.valign) && e.endPoint) {
              pos = e.endPoint; dx = e.halign === 2 ? -wide / 2 : e.halign ? 0 : wide / 2; dy = e.valign === 2 || e.halign === 4 ? 0 : e.valign === 3 ? -size / 2 : size / 2;
            }
            var a = (e.rotation || 0) * Math.PI / 180;
            add('text', [], { text: str, h: size * sx, c: apply(m, { x: pos.x + dx * Math.cos(a) - dy * Math.sin(a), y: pos.y + dx * Math.sin(a) + dy * Math.cos(a) }) });
            break;
          }
          case 'INSERT': {
            var block = blocks[e.name];
            if (!block || !block.entities || depth > 16) break;
            var cols = Math.min(e.columnCount || 1, 1000); var rowsN = Math.min(e.rowCount || 1, 1000); var p2 = e.position || { x: 0, y: 0 };
            var base = block.position ? placement(-block.position.x, -block.position.y, 1, 1, 0) : IDENTITY;
            for (var cx = 0; cx < cols; cx++) for (var cy = 0; cy < rowsN; cy++) {
              var place = placement(p2.x, p2.y, e.xScale === undefined ? 1 : e.xScale, e.yScale === undefined ? 1 : e.yScale, (e.rotation || 0) * Math.PI / 180);
              var inner = multiply(multiply(multiply(m, place), placement(cx * (e.columnSpacing || 0), cy * (e.rowSpacing || 0), 1, 1, 0)), base);
              var at = inserts.length; inserts.push({ name: String(e.name), layer: layer, m: inner, parent: insert, items: [] });
              for (var bi = 0; bi < block.entities.length; bi++) walk(block.entities[bi], id, inner, at, layer, depth + 1);
            }
            break;
          }
          default: break;
        }
      }
      for (var i = 0; i < dxf.entities.length; i++) if (!dxf.entities[i].layout) walk(dxf.entities[i], i + 1, IDENTITY, -1, null, 0);
      if (!items.length) throw new Error('emptydxf');
      // Where the file's first comments say that its drawings lie, in metres (data/drawings-apart).
      var said = []; var line = /^\s*999\s*\r?\nDrawing at ([-\d. ]+) m, moved ([-\d. ]+) m\s*$/gm; var head = text.slice(0, 20000);
      for (var hit = line.exec(head); hit; hit = line.exec(head)) { var box = hit[1].split(' ').map(Number); var move = hit[2].split(' ').map(Number); if (box.length === 4 && move.length === 2 && box.concat(move).every(Number.isFinite)) said.push({ box: box, offset: move }); }
      return { units: UNITS[(dxf.header || {}).$INSUNITS] || '', items: items, inserts: inserts, cut: cut, said: said };
    }

    /** The drawing held for data/drawing-parts, whose recognition comes with the worker's source (createWorker). */
    var HELD = null;
    function answer(msg) {
      if (!msg.type) return convert(msg.text, !!msg.lines);
      // @ts-ignore the recognition stands beside this function in the worker
      var kernel = dataspatiumDrawingParts(dataspatiumDrawingShapes, dataspatiumLowWalls, dataspatiumStairs);
      // A drawing read elsewhere (a PDF page, a scan; data/drawing-parts open) comes in lots.
      if (msg.type === 'hold') { if (msg.first) HELD = msg.drawing; for (var i = 0; i < msg.items.length; i++) HELD.items.push(msg.items[i]); return HELD.items.length; }
      if (msg.type === 'parts') { if (msg.text !== undefined) HELD = partsOf(msg.text); 
        // @ts-ignore data/drawings-apart stands beside this function too; a page has its views, and so has a scanned sheet
        return Object.assign(kernel.summarise(HELD, msg.factor || 1), { cut: HELD.cut, drawings: msg.text === undefined && ((HELD.units !== 'pt' && !HELD.scanned) || HELD.joined) ? [] : dataspatiumDrawingsApart(HELD, msg.factor || 1) });
      }
      // The straight lines, the circles (a grid's bubbles) and the texts alone, for what a plan says of its storey (data/drawing-storey).
      if (msg.type === 'lines' && msg.all) return { items: HELD.items.filter(function (x) { return x.kind !== 'hatch'; }), inserts: HELD.inserts.map(function (x) { return { name: x.name, layer: x.layer, parent: x.parent }; }) };
      if (msg.type === 'lines') return { items: HELD.items.filter(function (x) { return x.kind === 'text' || x.kind === 'circle' || (x.kind === 'path' && !(x.curves && x.curves.length)); }) };
      return msg.type === 'pick' ? kernel.pick(HELD, msg.query) : kernel.recognise(HELD, msg.options);
    }
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      // @ts-ignore data/dxf-more stands beside this function in the worker
      try { if (msg.bytes) msg.text = dataspatiumDxfMore().decode(msg.bytes); self.postMessage({ id: msg.id, ok: true, result: answer(msg) }); } catch (err) { self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) }); }
    };
    self.__dataspatium.ready.then(function () {
      importScripts('dataspatium-asset://dxf-parser/dxf-parser.js');
      harden(self.DxfParser && self.DxfParser.default ? self.DxfParser.default : self.DxfParser);
      self.postMessage({ ready: true });
    });
  }

  // The page's side is data/dxf (src/data/dxf-client.js), which loads this file with the group 'dxf' when a drawing is read (P-440).
  D.define('data/dxf-worker', ['data/dxf-more'], (more) => ({ source: (/** @type {string} */ before) => more.source + '\n' + before + '\n' + D.workers.functionSource(dataspatiumDxfWorker) }));
})();
