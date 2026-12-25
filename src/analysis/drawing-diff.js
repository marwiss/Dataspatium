// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two issues of a DXF drawing compared object by object (P-356): what is new, gone, moved and changed. The drawings are the pictures
 * the app made when it read the files (`ritning.svg`, data/dxf), where every object is one group with its lines after blocks and
 * curves, so that a block counts as one object. An object is the same when it lies on the same layer with the same shape within the
 * tolerance; moved when the same shape lies elsewhere, at most REACH of the drawing's diagonal away, the nearest pairs first; and
 * changed when it lies where it lay on another layer, in another colour or with another text. A drawing set out from another origin is
 * recognised by most of its unique shapes having moved alike, and is laid on the other before the comparison.
 * `dataspatiumDrawingDiff` runs in a worker of its own and refers to nothing outside itself.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumDrawingDiff() {
    var REACH = 0.1; var MOST = 5e6; var MOST_TEXTS = 4000;
    function plain(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'); }
    /** Every object of a picture: its layer, layout, colour, texts and points (y turned up, `k` the new unit over the picture's). */
    function read(svg, k) {
      var out = []; var layer = ''; var layout = '';
      var re = /<g (data-layer|data-layout|data-id)="([^"]*)"[^>]*>/g; var m;
      while ((m = re.exec(svg))) {
        if (m[1] === 'data-layer') { layer = plain(m[2]); continue; }
        if (m[1] === 'data-layout') { layout = plain(m[2]); continue; }
        var from = re.lastIndex; var depth = 1; var tag = /<g\b|<\/g>/g; tag.lastIndex = from; var t; var end = svg.length;
        while ((t = tag.exec(svg))) { depth += t[0] === '</g>' ? -1 : 1; if (!depth) { end = t.index; break; } }
        re.lastIndex = end;
        out.push(object(Number(m[2]), layer, layout, svg.slice(from, end), k));
      }
      return out;
    }
    function object(id, layer, layout, body, k) {
      var o = { id: id, layer: layer, layout: layout, color: '', text: '', sig: '', pts: [], paths: [], texts: [], x: 0, y: 0, w: 0, h: 0 };
      var re = /<path d="([^"]*)"([^>]*)>|<circle cx="([^"]*)" cy="([^"]*)"|<text ([^>]*)>([^<]*)<\/text>|<g stroke="([^"]*)"/g; var m;
      while ((m = re.exec(body))) {
        if (m[1] !== undefined) {
          m[1].split('M').forEach(function (s) {
            if (!s) return;
            var closed = s.charAt(s.length - 1) === 'Z'; var at = o.pts.length;
            (closed ? s.slice(0, -1) : s).split('L').forEach(function (p) { var q = p.split(' '); o.pts.push(Number(q[0]) * k, -Number(q[1]) * k); });
            o.paths.push([at, o.pts.length, closed]);
            o.sig += (closed ? 'Z' : 'L') + (o.pts.length - at);
          });
          if (m[2].indexOf('fill="currentColor"') >= 0) o.sig += 'f';
        } else if (m[3] !== undefined) { o.pts.push(Number(m[3]) * k, -Number(m[4]) * k); o.sig += 'C'; o.paths.push([o.pts.length - 2, o.pts.length, null]); }
        else if (m[5] !== undefined) {
          var at2 = /matrix\(([^)]*)\)/.exec(m[5]); var x; var y; var turn = 0;
          if (at2) { var mm = at2[1].split(/[ ,]+/).map(Number); x = mm[4]; y = mm[5]; turn = Math.atan2(mm[1], mm[0]) * 180 / Math.PI; } else {
            x = Number((/(?:^| )x="([^"]*)"/.exec(m[5]) || [0, 0])[1]); y = Number((/(?:^| )y="([^"]*)"/.exec(m[5]) || [0, 0])[1]);
            turn = Number((/rotate\((-?[\d.]+)/.exec(m[5]) || [0, 0])[1]);
          }
          var size = Number((/font-size="([^"]*)"/.exec(m[5]) || [0, 1])[1]) * k;
          o.pts.push(x * k, -y * k); o.sig += (at2 ? 'M' : 'T') + Math.round(turn) + '/' + Number(size.toPrecision(3)); o.text += (o.text ? '\n' : '') + plain(m[6]);
          o.texts.push({ x: x * k, y: -y * k, size: size, turn: turn, text: plain(m[6]) });
        } else if (m[7] !== undefined && !o.color) o.color = m[7];
      }
      var a = Infinity; var b = Infinity; var c = -Infinity; var d = -Infinity;
      for (var i = 0; i < o.pts.length; i += 2) { a = Math.min(a, o.pts[i]); c = Math.max(c, o.pts[i]); b = Math.min(b, o.pts[i + 1]); d = Math.max(d, o.pts[i + 1]); }
      if (o.pts.length) { o.x = a; o.y = b; o.w = c - a; o.h = d - b; }
      return o;
    }
    /** Whether two objects have the same points, the second drawn from its own corner when `free`. */
    function alike(a, b, tol, free) {
      if (a.pts.length !== b.pts.length) return false;
      var dx = free ? b.x - a.x : 0; var dy = free ? b.y - a.y : 0;
      for (var i = 0; i < a.pts.length; i += 2) if (Math.abs(b.pts[i] - dx - a.pts[i]) > tol || Math.abs(b.pts[i + 1] - dy - a.pts[i + 1]) > tol) return false;
      return true;
    }
    /** A grid of the objects by two of their measures, whose `near` looks in the cells around. */
    function grid(list, size, key, of) {
      var cells = new Map();
      list.forEach(function (o, i) { var q = of(o); var k = key(o) + '|' + Math.floor(q[0] / size) + '|' + Math.floor(q[1] / size); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); });
      return function (o, visit) {
        var q = of(o); var cx = Math.floor(q[0] / size); var cy = Math.floor(q[1] / size); var name = key(o);
        for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) { var c = cells.get(name + '|' + (cx + i) + '|' + (cy + j)); if (c) for (var n = 0; n < c.length; n++) if (visit(c[n]) === false) return; }
      };
    }
    var corner = function (o) { return [o.x, o.y]; }; var extent = function (o) { return [o.w, o.h]; };
    var full = function (o) { return o.layout + '\n' + o.layer + '\n' + o.sig + '\n' + o.text; };
    /** How the later drawing's origin differs, when most shapes there is only one of in each have moved alike; else null. */
    function shiftOf(a, b, tol) {
      var once = function (list) { var m = new Map(); list.forEach(function (o) { if (o.layout || !o.pts.length) return; var k = full(o) + '|' + Math.round(o.w / tol / 10) + '|' + Math.round(o.h / tol / 10); m.set(k, m.has(k) ? null : o); }); return m; };
      var ma = once(a); var mb = once(b); var moves = [];
      ma.forEach(function (o, k) { var p = o && mb.get(k); if (p && alike(o, p, tol, true)) moves.push([p.x - o.x, p.y - o.y]); });
      if (moves.length < 3) return null;
      var mid = function (n) { var v = moves.map(function (x) { return x[n]; }).sort(function (x, y) { return x - y; }); return v[v.length >> 1]; };
      var s = [mid(0), mid(1)];
      if (Math.hypot(s[0], s[1]) <= tol) return null;
      var alikeMoves = moves.filter(function (x) { return Math.abs(x[0] - s[0]) <= tol * 2 && Math.abs(x[1] - s[1]) <= tol * 2; }).length;
      return alikeMoves > moves.length / 2 ? s : null;
    }
    /** @param {{a: string, b: string, k?: number, tol: number}} o a the earlier picture, b the later, k the later's unit over the earlier's */
    function compare(o) {
      var tol = o.tol; var a = read(o.a, 1); var b = read(o.b, o.k || 1);
      var shift = shiftOf(a, b, tol);
      if (shift) b.forEach(function (x) { if (x.layout) return; for (var i = 0; i < x.pts.length; i += 2) { x.pts[i] -= shift[0]; x.pts[i + 1] -= shift[1]; } x.x -= shift[0]; x.y -= shift[1]; x.texts.forEach(function (t) { t.x -= shift[0]; t.y -= shift[1]; }); });
      var takenA = new Array(a.length); var takenB = new Array(b.length); var changes = []; var same = [];
      var cell = tol * 4;
      var pass = function (key, make) {
        var near = grid(a, cell, key, corner);
        b.forEach(function (y, j) {
          if (takenB[j] || !y.pts.length) return;
          var hit = -1; near(y, function (i) { if (!takenA[i] && alike(a[i], y, tol, false)) { hit = i; return false; } return true; });
          if (hit < 0) return;
          takenA[hit] = true; takenB[j] = true; make(a[hit], y);
        });
      };
      var alter = function (x, y) { changes.push({ status: 'changed', before: x, after: y, layer: x.layer !== y.layer, color: x.color !== y.color, text: x.text !== y.text }); };
      pass(function (x) { return full(x) + '\n' + x.color; }, function (x, y) { same.push(y); });
      pass(full, alter);
      pass(function (x) { return x.layout + '\n' + x.sig + '\n' + x.text; }, alter);
      pass(function (x) { return x.layout + '\n' + x.layer + '\n' + x.sig; }, alter);
      // The rest: the same shape elsewhere, the nearest pairs first.
      var restA = a.filter(function (x, i) { return !takenA[i] && x.pts.length; }); var restB = b.filter(function (x, j) { return !takenB[j] && x.pts.length; });
      var box = new Map(); a.concat(b).forEach(function (x) { if (!x.pts.length) return; var q = box.get(x.layout); if (!q) { q = [Infinity, Infinity, -Infinity, -Infinity]; box.set(x.layout, q); } q[0] = Math.min(q[0], x.x); q[1] = Math.min(q[1], x.y); q[2] = Math.max(q[2], x.x + x.w); q[3] = Math.max(q[3], x.y + x.h); });
      var pairs = []; var tried = 0; var cut = false;
      var near2 = grid(restA, cell, full, extent);
      restB.forEach(function (y, j) {
        var q = box.get(y.layout); var reach = Math.hypot(q[2] - q[0], q[3] - q[1]) * REACH;
        near2(y, function (i) {
          if (++tried > MOST) { cut = true; return false; }
          var dist = Math.hypot(y.x - restA[i].x, y.y - restA[i].y);
          if (dist <= reach && alike(restA[i], y, tol, true)) pairs.push([dist, i, j]);
          return true;
        });
      });
      pairs.sort(function (p, q) { return p[0] - q[0]; });
      var goneA = new Array(restA.length); var goneB = new Array(restB.length);
      pairs.forEach(function (p) { var x = restA[p[1]]; var y = restB[p[2]]; if (goneA[p[1]] || goneB[p[2]]) return; goneA[p[1]] = true; goneB[p[2]] = true; changes.push({ status: 'moved', before: x, after: y, distance: p[0], dx: y.x - x.x, dy: y.y - x.y }); });
      restB.forEach(function (y, j) { if (!goneB[j]) changes.push({ status: 'new', before: null, after: y }); });
      restA.forEach(function (x, i) { if (!goneA[i]) changes.push({ status: 'gone', before: x, after: null }); });
      var order = { 'new': 0, gone: 1, moved: 2, changed: 3 };
      changes.sort(function (p, q) { return order[p.status] - order[q.status] || (p.after || p.before).id - (q.after || q.before).id; });
      var counts = { same: same.length, 'new': 0, gone: 0, moved: 0, changed: 0 }; changes.forEach(function (c) { counts[c.status]++; });
      return {
        counts: counts, shift: shift, cut: cut,
        // Per layout ('' the model): its extent, and the unchanged as one path with the first of its texts.
        sheets: Array.from(box.keys()).map(function (l) {
          var texts = []; var d = same.filter(function (x) { return x.layout === l; }).map(function (x) { x.texts.forEach(function (t) { if (texts.length < MOST_TEXTS) texts.push(t); }); return pathOf(x, box.get(l)); }).join('');
          return { name: l, box: box.get(l), d: d, texts: texts };
        }),
        changes: changes.map(function (c) { return Object.assign({}, c, { layout: (c.after || c.before).layout, before: shown(c.before, box), after: shown(c.after, box) }); }),
      };
    }
    var num = function (v) { return String(Math.round(v * 1e6) / 1e6); };
    /** An object's lines as SVG path data from the sheet's upper left corner, y down again (a browser draws with too few digits for
     * SWEREF 99 coordinates in millimetres); a point is a dot of no length. */
    function pathOf(o, q) {
      return o.paths.map(function (p) {
        var d = ''; for (var i = p[0]; i < p[1]; i += 2) d += (i === p[0] ? 'M' : 'L') + num(o.pts[i] - q[0]) + ' ' + num(q[3] - o.pts[i + 1]);
        return p[2] === null || p[2] ? d + 'Z' : d;
      }).join('');
    }
    function shown(o, box) { return o ? { id: o.id, layer: o.layer, color: o.color, text: o.text, box: [o.x, o.y, o.x + o.w, o.y + o.h], d: pathOf(o, box.get(o.layout)), texts: o.texts } : null; }
    return { read: read, compare: compare };
  }

  D.define('analysis/drawing-diff', ['data/datasets', 'data/dataset-files', 'data/dxf-geo'], (datasets, files, dxfGeo) => {
    const COLUMNS = [['status', 'text'], ['objekt', 'integer'], ['typ', 'text'], ['lager', 'text'], ['lager_fore', 'text'], ['text', 'text'], ['text_fore', 'text'], ['farg', 'text'], ['farg_fore', 'text'], ['flytt', 'number'], ['dx', 'number'], ['dy', 'number'], ['x', 'number'], ['y', 'number'], ['layout', 'text']];
    /** The drawings of a list of datasets another can be compared with, the latest first. @param {any[]} list @param {any} ds */
    const others = (list, ds) => (list || []).filter((d) => d && !d.trashed && d.id !== ds.id && d.kind === 'model' && d.model && d.model.format === 'dxf')
      .sort((p, q) => String(q.updatedAt || '').localeCompare(String(p.updatedAt || '')));
    const unitOf = (meta) => (meta.model.place && meta.model.place.units) || meta.model.units || '';
    async function pictureOf(id) {
      const f = await files.read(id, 'ritning.svg', 'preview');
      if (!f) throw new Error(D.t('model.err.nofile'));
      return new TextDecoder().decode(f.bytes);
    }
    /** The objects' DXF types by their numbers. */
    async function typesOf(id) {
      const r = await (await datasets.ensureOpen(id)).engine.exec('select id, typ from data');
      return new Map(((r[0] && r[0].values) || []).map((x) => [Number(x[0]), String(x[1] || '')]));
    }
    /** @param {any} message @returns {Promise<any>} */
    function inWorker(message) {
      return new Promise((resolve, reject) => {
        const source = D.workers.functionSource(dataspatiumDrawingDiff) + '\nself.onmessage = function (ev) { try { self.postMessage({ ok: true, result: dataspatiumDrawingDiff().compare(ev.data) }); } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); } };';
        const worker = D.workers.create({ namespace: 'drawing-diff', source, name: 'drawing-diff', net: 'none' });
        worker.onmessage = (ev) => { if (!ev.data || ev.data.ok === undefined) return; worker.terminate(); if (ev.data.ok) resolve(ev.data.result); else reject(new Error(ev.data.error)); };
        worker.onerror = (ev) => { worker.terminate(); reject(new Error(String((ev && ev.message) || 'worker'))); };
        worker.postMessage(message);
      });
    }
    /**
     * Compares a drawing with an earlier issue of it. Lengths in the answer are in the earlier one's unit.
     * @param {string} beforeId @param {string} afterId
     * @returns {Promise<any>} compare's answer with each side's `type`, the `units`, and `scaled` when the two have different units
     */
    async function run(beforeId, afterId) {
      const [before, after] = await Promise.all([datasets.get(beforeId), datasets.get(afterId)]);
      if (![before, after].every((m) => m && m.model && m.model.format === 'dxf')) throw new Error(D.t('model.err.nofile'));
      const [a, b, ta, tb] = await Promise.all([pictureOf(beforeId), pictureOf(afterId), typesOf(beforeId), typesOf(afterId)]);
      const ma = dxfGeo.METRES[unitOf(before)] || 0; const mb = dxfGeo.METRES[unitOf(after)] || 0; const bounds = before.model.bounds || [0, 0, 1, 1];
      // A millimetre, or a millionth of the drawing when it does not say its unit.
      const tol = ma ? 0.001 / ma : Math.max(1e-6, Math.hypot(bounds[2] - bounds[0], bounds[3] - bounds[1]) * 1e-6);
      const k = ma && mb ? mb / ma : 1;
      const r = await inWorker({ a, b, k, tol });
      for (const c of r.changes) { if (c.before) c.before.type = ta.get(c.before.id) || ''; if (c.after) c.after.type = tb.get(c.after.id) || ''; }
      return Object.assign(r, { units: unitOf(before), tol, scaled: k !== 1, before: before.name, after: after.name });
    }
    /** The changes as a table. @param {any} r run's answer */
    function tableOf(r) {
      const t = D.t; const round = (v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : null);
      return {
        columns: COLUMNS.map(([name, type]) => ({ name, type, label: t('drawdiff.col.' + name) })),
        rows: r.changes.map((c) => {
          const now = c.after || c.before; const was = c.before && c.after ? c.before : null;
          const old = (key) => (was && was[key] !== now[key] ? was[key] || null : null);
          return [t('drawdiff.status.' + c.status), now.id, now.type || '', now.layer, old('layer'), now.text || null, old('text'), now.color || null, old('color'), round(c.distance), round(c.dx), round(c.dy), round(now.box[0]), round(now.box[1]), c.layout || null];
        }),
      };
    }
    return { others, run, tableOf, compare: (o) => dataspatiumDrawingDiff().compare(o), read: (svg) => dataspatiumDrawingDiff().read(svg, 1) };
  });
})();
