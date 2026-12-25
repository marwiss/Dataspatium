// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The mouths of a body made of flat faces (P-1756, P-1757): where a pipe, a duct or a fitting drawn as surfaces may meet another. A
 * mouth is a flat part of the body with a round or rectangular edge, as the lid or the ring of sheet at the end of a pipe, or an open
 * edge of that form. It is what the body looks like and no more: a flange or a valve's wheel has them too, so a mouth counts only
 * when another part is at it. Pure, and also in data/ifc-shape's worker, so without outer references.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {number[][]} pts in metres @param {number[][]} faces each the corners of its outer edge, as places in pts
   * @returns {Array<{at: number[], way: number[], w: number, h: number, round: boolean, inner: number, side: number[]|null}>} `way` out of the
   *   body, `inner` the diameter of a round hole in the middle (0 none), `side` along w of a rectangular one
   */
  function dataspatiumMouths(pts, faces) {
    var MOST = 40000; var FLAT = 0.9995; var ROUND = 0.03; var LEAST = 0.004; var NARROW = 0.02;
    if (faces.length > MOST) return [];
    var sub = function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }; var dot = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
    var cross = function (a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }; var len = function (a) { return Math.sqrt(dot(a, a)); };
    // Corners at the same place are one, however many times the file has them.
    var one = new Map(); var P = []; var at = pts.map(function (p) { var key = Math.round(p[0] * 2e4) + ',' + Math.round(p[1] * 2e4) + ',' + Math.round(p[2] * 2e4); var k = one.get(key); if (k === undefined) { k = P.length; P.push(p); one.set(key, k); } return k; });
    var F = []; var N = []; var had = new Set();
    faces.forEach(function (face) {
      var c = face.map(function (i) { return at[i]; }).filter(function (v, i, all) { return v !== undefined && v !== all[(i + 1) % all.length]; }); if (c.length < 3) return;
      // Some programs write each face twice.
      var same = c.slice().sort(function (x, y) { return x - y; }).join(); if (had.has(same)) return; had.add(same);
      var n = [0, 0, 0]; for (var i = 0; i < c.length; i++) { var x = cross(sub(P[c[i]], P[c[0]]), sub(P[c[(i + 1) % c.length]], P[c[0]])); n = [n[0] + x[0], n[1] + x[1], n[2] + x[2]]; }
      var l = len(n); if (l < 1e-12) return; F.push(c); N.push([n[0] / l, n[1] / l, n[2] / l]);
    });
    var edges = new Map(); var W = P.length;
    F.forEach(function (c, k) { for (var i = 0; i < c.length; i++) { var a = c[i]; var b = c[(i + 1) % c.length]; var key = a < b ? a * W + b : b * W + a; var l = edges.get(key); if (l) l.push(k); else edges.set(key, [k]); } });
    // The faces that lie in one plane and share an edge are one part.
    var up = F.map(function (_c, i) { return i; }); var top = function (x) { while (up[x] !== x) { up[x] = up[up[x]]; x = up[x]; } return x; };
    edges.forEach(function (l) { for (var i = 1; i < l.length; i++) if (Math.abs(dot(N[l[0]], N[l[i]])) > FLAT) up[top(l[i])] = top(l[0]); });
    var sum = [0, 0, 0]; P.forEach(function (p) { sum = [sum[0] + p[0], sum[1] + p[1], sum[2] + p[2]]; }); var mid = sum.map(function (v) { return v / (P.length || 1); });

    /** Edges as closed rings of corners. */
    var ringsOf = function (list) {
      var next = new Map(); var put = function (a, b) { var l = next.get(a); if (l) l.push(b); else next.set(a, [b]); }; list.forEach(function (e) { put(e[0], e[1]); put(e[1], e[0]); });
      var seen = new Set(); var out = [];
      next.forEach(function (l, start) {
        if (seen.has(start)) return; var ring = [start]; seen.add(start); var before = -1; var now = start; var whole = l.length === 2;
        for (;;) { var to = next.get(now); if (to.length !== 2) whole = false; var go = to[0] !== before ? to[0] : to[1]; if (go === undefined || go === start || seen.has(go)) { whole = whole && go === start; break; } seen.add(go); ring.push(go); before = now; now = go; }
        if (whole && ring.length > 2) out.push(ring);
      });
      return out;
    };
    /** A flat ring as a circle or a rectangle; null for another form. */
    var formOf = function (ring, n) {
      var q = ring.map(function (i) { return P[i]; });
      // A corner on the line between its neighbours is none.
      q = q.filter(function (p, i) { var a = sub(p, q[(i || q.length) - 1]); var b = sub(q[(i + 1) % q.length], p); return len(cross(a, b)) > 1e-3 * len(a) * len(b); });
      if (q.length < 4 || q.some(function (p) { return Math.abs(dot(sub(p, q[0]), n)) > 0.001; })) return null;
      if (q.length === 4) {
        var s = q.map(function (p, i) { return sub(q[(i + 1) % 4], p); }); var l = s.map(len); if (Math.abs(dot(s[0], s[1])) > 0.01 * l[0] * l[1] || Math.abs(l[0] - l[2]) > 0.01 * l[0] || Math.abs(l[1] - l[3]) > 0.01 * l[1]) return null;
        var big = l[0] >= l[1] ? 0 : 1; if (l[1 - big] < NARROW) return null;
        return { at: [0, 1, 2].map(function (k) { return (q[0][k] + q[2][k]) / 2; }), w: l[big], h: l[1 - big], round: false, side: s[big].map(function (v) { return v / l[big]; }) };
      }
      if (q.length < 8) return null;
      // The middle of the box in the plane, for the corners need not lie evenly around it.
      var u = sub(q[1], q[0]); var ul = len(u); u = u.map(function (v) { return v / ul; }); var v = cross(n, u); var a0 = Infinity; var a1 = -Infinity; var b0 = Infinity; var b1 = -Infinity;
      q.forEach(function (p) { var a = dot(p, u); var b = dot(p, v); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); });
      var h = dot(q[0], n); var c = [0, 1, 2].map(function (k) { return u[k] * (a0 + a1) / 2 + v[k] * (b0 + b1) / 2 + n[k] * h; }); var far = q.map(function (p) { return len(sub(p, c)); }); var r = Math.max.apply(null, far);
      return 2 * r < LEAST || Math.min.apply(null, far) < r * (1 - ROUND) ? null : { at: c, w: 2 * r, h: 2 * r, round: true, side: null };
    };
    var out = []; var add = function (rings, n) {
      var forms = rings.map(function (r) { return formOf(r, n); }).filter(Boolean).sort(function (a, b) { return b.w * b.h - a.w * a.h; });
      forms.forEach(function (x, i) {
        // A ring in a larger one about the same middle is its hole.
        for (var k = 0; k < i; k++) if (len(sub(forms[k].at, x.at)) <= 0.05 * forms[k].w) { if (x.round && forms[k].round && !forms[k].inner) forms[k].inner = x.w; return; }
        x.inner = 0; x.way = dot(n, sub(x.at, mid)) < 0 ? n.map(function (v) { return -v; }) : n; out.push(x);
      });
    };
    var parts = new Map(); var open = [];
    edges.forEach(function (l, key) {
      var e = [Math.floor(key / W), key % W]; if (l.length === 1) open.push(e); var by = new Map(); l.forEach(function (k) { var t = top(k); by.set(t, (by.get(t) || 0) + 1); });
      by.forEach(function (n, t) { if (n === 1) { var p = parts.get(t); if (p) p.push(e); else parts.set(t, [e]); } });
    });
    parts.forEach(function (list, t) { if (list.length >= 4) add(ringsOf(list), N[t]); });
    var free = out.length; ringsOf(open).forEach(function (r) {
      var n = [0, 0, 0]; for (var i = 1; i + 1 < r.length; i++) { var x = cross(sub(P[r[i]], P[r[0]]), sub(P[r[i + 1]], P[r[0]])); n = [n[0] + x[0], n[1] + x[1], n[2] + x[2]]; } var l = len(n); if (l < 1e-12) return;
      n = n.map(function (v) { return v / l; }); var f = formOf(r, n); if (!f || out.slice(0, free).some(function (o) { return len(sub(o.at, f.at)) <= 0.05 * f.w && Math.abs(dot(o.way, n)) > 0.99; })) return; add([r], n);
    });
    return out.map(function (x) { return { at: x.at, way: x.way, w: x.w, h: x.h, round: x.round, inner: x.inner, side: x.side }; });
  }

  D.define('data/body-mouths', [], () => ({ mouthsOf: dataspatiumMouths, source: `${dataspatiumMouths.toString()}\n` }));
})();
