// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * DXF drawings: dxf-parser (MIT) reads the file to JSON in a shimmed worker, and the same worker turns it into a table
 * (one row per entity with layer, colour, length, area, text and position) and an SVG drawing grouped per layer and
 * per entity, so that the view can hide layers and mark what is selected. Curves are drawn as short line segments
 * after the block transforms, which also gives lengths and areas. HATCH, which dxf-parser does not read, is read here by a handler
 * of its own (the boundary loops: polylines with bulges, and edges of lines, arcs, ellipses and splines) and drawn as a filled path
 * (even-odd, so that islands stay open), solid fills fuller than patterns; its area is the outer loops less the holes.
 * Standalone worker function: no outer references.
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
    function splinePoints(e) {
      var cp = e.controlPoints || [];
      var deg = e.degreeOfSplineCurve || 3;
      var knots = e.knotValues || [];
      if (cp.length <= deg || knots.length < cp.length + deg + 1) return (e.fitPoints && e.fitPoints.length ? e.fitPoints : cp).slice();
      var out = [];
      var lo = knots[deg]; var hi = knots[cp.length];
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
      var paths = num(91) || 0;
      for (var pth = 0; pth < paths && i < pairs.length; pth++) {
        var flags = num(92) || 0;
        var loop = { external: !!(flags & 1), points: [] };
        if (flags & 2) {
          var hasBulge = num(72); var closedFlag = num(73); var nv = num(93) || 0;
          var verts = [];
          for (var v = 0; v < nv; v++) { var pt = point(); if (hasBulge) { var bg = num(42); if (bg) pt.bulge = bg; } verts.push(pt); }
          loop.points = bulged(verts, true); loop.closed = closedFlag !== 0 || true;
        } else {
          var ne = num(93) || 0;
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
              var degree = num(94) || 3; num(73); num(74); var nk = num(95) || 0; var nc = num(96) || 0;
              var knots = []; for (var kk = 0; kk < nk; kk++) knots.push(num(40) || 0);
              var cps = []; for (var cc = 0; cc < nc; cc++) { cps.push(point()); num(42); }
              var nf = num(97) || 0; var fits = []; for (var ff = 0; ff < nf; ff++) fits.push(point2());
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
    function cleanMtext(text) {
      return String(text || '').replace(/\\[Pp]/g, '\n').replace(/\\[A-Za-z][^;\\]*;/g, '').replace(/\\[LlOoKk]/g, '').replace(/[{}]/g, '').replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±');
    }

    /** The most coordinates (x and y each) the lines of an underlay give (`lines`); the rest of the drawing is left out. */
    var MAX_LINE_COORDS = 4000000;

    function convert(text, wantLines) {
      var Lib = self.DxfParser && self.DxfParser.default ? self.DxfParser.default : self.DxfParser;
      var parser = new Lib();
      if (typeof parser.registerEntityHandler === 'function') parser.registerEntityHandler(HatchHandler);
      var dxf = parser.parseSync(text);
      if (!dxf || !dxf.entities) throw new Error('notdxf');
      var layerTable = (dxf.tables && dxf.tables.layer && dxf.tables.layer.layers) || {};
      var blocks = dxf.blocks || {};
      var minX = Infinity; var minY = Infinity; var maxX = -Infinity; var maxY = -Infinity;
      // The polylines as flat [x0, y0, x1, y1, …] after the block transforms, for an underlay in the plan (K5); none when not asked.
      var sink = wantLines ? [] : null; var sinkCoords = 0; var sinkCut = false;
      var extend = function (x, y) { if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; };
      var colorOf = function (e, inherited) {
        if (e.color !== undefined && e.color !== null) return e.color;
        var l = layerTable[e.layer];
        if (l && l.color !== undefined && l.color !== null) return l.color;
        return inherited === undefined ? 0 : inherited;
      };

      /** Draws one entity: returns SVG text and adds to the measures. */
      function draw(e, m, measure, inheritedColor, depth) {
        if (e.visible === false) return '';
        var path = function (points, closed) {
          if (!points || points.length < 1) return '';
          var d = ''; var len = 0; var area = 0; var prev = null; var first = null;
          var flat = sink && !sinkCut ? [] : null;
          for (var i = 0; i < points.length; i++) {
            var p = apply(m, points[i]);
            if (flat) flat.push(p[0], p[1]);
            extend(p[0], p[1]);
            d += (i ? 'L' : 'M') + num(p[0]) + ' ' + num(-p[1]);
            if (prev) { len += Math.hypot(p[0] - prev[0], p[1] - prev[1]); area += prev[0] * p[1] - p[0] * prev[1]; } else first = p;
            prev = p;
          }
          if (closed && prev && first) { len += Math.hypot(first[0] - prev[0], first[1] - prev[1]); area += prev[0] * first[1] - first[0] * prev[1]; d += 'Z'; measure.area += Math.abs(area) / 2; }
          if (flat && closed && first) flat.push(first[0], first[1]);
          if (flat && flat.length >= 4) { if (sinkCoords + flat.length > MAX_LINE_COORDS) sinkCut = true; else { sink.push(flat); sinkCoords += flat.length; } }
          measure.length += len;
          return '<path d="' + d + '"/>';
        };
        var color = colorOf(e, inheritedColor);
        var body = '';
        switch (e.type) {
          case 'LINE': body = path(e.vertices, false); break;
          case 'LWPOLYLINE': case 'POLYLINE': { var closed = !!e.shape; body = path(bulged(e.vertices || [], closed), closed); break; }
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
                if (prevH) { a2 += prevH[0] * hp[1] - hp[0] * prevH[1]; perimeter += Math.hypot(hp[0] - prevH[0], hp[1] - prevH[1]); } else firstH = hp;
                prevH = hp;
              }
              if (prevH && firstH) { a2 += prevH[0] * firstH[1] - firstH[0] * prevH[1]; perimeter += Math.hypot(firstH[0] - prevH[0], firstH[1] - prevH[1]); }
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
          case 'TEXT': case 'MTEXT': case 'ATTRIB': {
            var pos = e.startPoint || e.position;
            if (!pos) break;
            var str = e.type === 'MTEXT' ? cleanMtext(e.text) : String(e.text === undefined ? '' : e.text);
            if (!str) break;
            var at = apply(m, pos);
            var scale = Math.hypot(m[0], m[1]);
            var size = (e.textHeight || e.height || 1) * scale;
            extend(at[0], at[1]); extend(at[0] + size * str.length * 0.5, at[1] + size);
            var rot = (e.rotation || 0) + Math.atan2(m[1], m[0]) * 180 / Math.PI;
            body = str.split('\n').map(function (line, i) {
              return '<text x="' + num(at[0]) + '" y="' + num(-at[1] + i * size * 1.2) + '" font-size="' + num(size) + '"' + (rot ? ' transform="rotate(' + num(-rot) + ' ' + num(at[0]) + ' ' + num(-at[1]) + ')"' : '') + '>' + esc(line) + '</text>';
            }).join('');
            break;
          }
          case 'INSERT': {
            var block = blocks[e.name];
            if (!block || !block.entities || depth > 16) break;
            var cols = Math.min(e.columnCount || 1, 1000); var rowsN = Math.min(e.rowCount || 1, 1000);
            var base = block.position ? placement(-block.position.x, -block.position.y, 1, 1, 0) : IDENTITY;
            var pos2 = e.position || { x: 0, y: 0 };
            for (var cx = 0; cx < cols; cx++) for (var cy = 0; cy < rowsN; cy++) {
              var place = placement(pos2.x, pos2.y, e.xScale === undefined ? 1 : e.xScale, e.yScale === undefined ? 1 : e.yScale, (e.rotation || 0) * Math.PI / 180);
              var offset = placement(cx * (e.columnSpacing || 0), cy * (e.rowSpacing || 0), 1, 1, 0);
              var inner = multiply(multiply(multiply(m, place), offset), base);
              for (var bi = 0; bi < block.entities.length; bi++) body += draw(block.entities[bi], inner, measure, color, depth + 1);
            }
            break;
          }
          case 'DIMENSION': {
            var dim = e.block ? blocks[e.block] : null;
            if (dim && dim.entities && depth <= 16) for (var di = 0; di < dim.entities.length; di++) body += draw(dim.entities[di], m, measure, color, depth + 1);
            break;
          }
          default: break;
        }
        if (!body) return '';
        var rgb = color === 0 || color === 16777215 ? null : hex(color);
        return rgb ? '<g stroke="' + rgb + '" fill="none" color="' + rgb + '">' + body + '</g>' : body;
      }

      var rows = []; var groups = new Map(); var layerStats = new Map(); var typeCounts = new Map();
      for (var i = 0; i < dxf.entities.length; i++) {
        var e = dxf.entities[i];
        var measure = { length: 0, area: 0 };
        var svg = draw(e, IDENTITY, measure, undefined, 0);
        var layer = e.layer === undefined || e.layer === null ? '0' : String(e.layer);
        var id = i + 1;
        if (svg) {
          if (!groups.has(layer)) groups.set(layer, []);
          groups.get(layer).push('<g data-id="' + id + '">' + svg + '</g>');
        }
        var anchor = e.position || e.startPoint || e.center || (e.vertices && e.vertices[0]) || null;
        var color = colorOf(e);
        var label = e.type === 'INSERT' ? e.name : (e.type === 'MTEXT' ? cleanMtext(e.text) : (e.text === undefined ? null : String(e.text)));
        var round = function (v) { return Math.round(v * 1e6) / 1e6; };
        rows.push([id, String(e.type || ''), layer, color === 0 || color === undefined ? null : hex(color), measure.length ? round(measure.length) : null, measure.area ? round(measure.area) : null, label, anchor ? round(anchor.x) : null, anchor ? round(anchor.y) : null]);
        typeCounts.set(e.type, (typeCounts.get(e.type) || 0) + 1);
        var st = layerStats.get(layer) || { count: 0, length: 0, area: 0 };
        st.count++; st.length += measure.length; st.area += measure.area;
        layerStats.set(layer, st);
      }
      if (!rows.length) throw new Error('emptydxf');
      if (!Number.isFinite(minX)) { minX = 0; minY = 0; maxX = 1; maxY = 1; }
      var w = Math.max(maxX - minX, 1e-6); var h = Math.max(maxY - minY, 1e-6); var pad = Math.max(w, h) * 0.02;
      var parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + num(minX - pad) + ' ' + num(-maxY - pad) + ' ' + num(w + pad * 2) + ' ' + num(h + pad * 2) + '" stroke="currentColor" fill="none" stroke-width="1" font-family="sans-serif">',
        '<style>path,circle{vector-effect:non-scaling-stroke}text{fill:currentColor;stroke:none}</style>'];
      groups.forEach(function (list, name) {
        var info = layerTable[name];
        parts.push('<g data-layer="' + esc(name) + '"' + (info && info.visible === false ? ' display="none"' : '') + '>' + list.join('') + '</g>');
      });
      parts.push('</svg>');
      var layers = Array.from(layerStats.keys()).sort().map(function (name) {
        var info = layerTable[name]; var st = layerStats.get(name);
        return { name: name, color: info && info.color ? hex(info.color) : null, count: st.count, length: Math.round(st.length * 1e6) / 1e6, area: Math.round(st.area * 1e6) / 1e6, visible: !(info && info.visible === false) };
      });
      var header = dxf.header || {};
      var summary = { format: 'dxf', version: header.$ACADVER ? String(header.$ACADVER) : '', units: UNITS[header.$INSUNITS] || '', entities: rows.length, layers: layers, blocks: Object.keys(blocks).filter(function (n) { return n.charAt(0) !== '*'; }).length, types: Array.from(typeCounts.entries()).map(function (x) { return { name: x[0], count: x[1] }; }).sort(function (a, b) { return b.count - a.count; }), bounds: [minX, minY, maxX, maxY] };
      if (sink) return { summary: summary, lines: sink, cut: sinkCut };
      return { summary: summary, rows: rows, svg: parts.join('') };
    }

    self.onmessage = function (ev) {
      var msg = ev.data || {};
      try { self.postMessage({ id: msg.id, ok: true, result: convert(msg.text, !!msg.lines) }); } catch (err) { self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) }); }
    };
    self.__dataspatium.ready.then(function () {
      importScripts('dataspatium-asset://dxf-parser/dxf-parser.js');
      self.postMessage({ ready: true });
    });
  }

  D.define('data/dxf', [], () => {
    let worker = null; let ready = null; let seq = 0;
    const pending = new Map();
    function ensureWorker() {
      if (worker) return ready;
      D.workers.provider('dxf-parser', { initial: async () => ['dxf-parser/dxf-parser.js'] });
      worker = D.workers.create({ namespace: 'dxf-parser', source: D.workers.functionSource(dataspatiumDxfWorker), name: 'dxf' });
      ready = new Promise((resolve) => {
        worker.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.ready) { resolve(true); return; }
          const p = pending.get(msg.id);
          if (!p) return;
          pending.delete(msg.id);
          if (msg.ok) p.resolve(msg.result);
          else p.reject(new Error(/notdxf|emptydxf/.test(msg.error) ? D.t('model.err.notdxf') : msg.error));
        };
        worker.onerror = (ev) => { for (const p of pending.values()) p.reject(new Error(String((ev && ev.message) || 'DXF worker'))); pending.clear(); stop(); };
      });
      return ready;
    }
    function stop() { if (worker) { worker.terminate(); worker = null; ready = null; } }

    /**
     * Reads a DXF drawing.
     * @param {string} text the file's text
     * @returns {Promise<{summary: any, rows: any[][], svg: string}>}
     */
    async function read(text) {
      await ensureWorker();
      return new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, text });
      });
    }
    /**
     * A DXF drawing's lines, for an underlay in the plan (K5, ui/bearbeta/plan-underlays): every line, polyline, arc, circle,
     * ellipse, spline and solid as a polyline of flat coordinates [x0, y0, x1, y1, …] in the drawing's own units after the block
     * transforms (curves as short segments, a closed one ending where it began); text and hatches are left out. `cut` when the
     * drawing has more than the worker gives (4 million coordinates).
     * @param {string} text the file's text
     * @returns {Promise<{summary: any, lines: number[][], cut: boolean}>}
     */
    async function lines(text) {
      await ensureWorker();
      return new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, text, lines: true });
      });
    }
    return { read, lines, stop };
  });
})();
