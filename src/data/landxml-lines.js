// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The lines of roads and railways between LandXML 1.2 and IfcAlignment (P-1090), both ways by the design parameters, in the form
 * data/ifc-details gives an IfcAlignment: the segments in plan, in profile and of the cant, and the referents with the stations.
 *
 * - `read`: each Alignment of a file. CoordGeom's Line, Curve and Spiral; the first ProfAlign (the proposed one before others) with
 *   its PVI, ParaCurve, UnsymParaCurve (two parabolas) and CircCurve; Cant; staStart and StaEquation. Metres, whatever the file's unit.
 *   The cross sections (P-1958) by their outlines, offsets plus to the left as IFC has them, where LandXML has plus to the right.
 * - `write`: the alignments of a model as a file, on the map when the model has its place there, and of a road (data/road-edges) the
 *   edges of its layers as PlanFeatures, its formation level as a TIN surface and its CrossSects.
 * - `carried`: an alignment moved, turned and scaled, so that it goes from the map to a model.
 *
 * Both say what does not come along, as `left`: [{key, …values}] with a text `landxml.left.<key>` each. Stations in LandXML are the
 * internal ones, staStart and the distance along the line, and a StaEquation says what is written along the road from there on.
 * Where the crossfall and the width change (data/line-events) goes as Features, which LandXML keeps for what it has no element for: its
 * own Superelevation knows neither sides nor ways between two values. Only Features this app wrote are read back.
 * Points are north first. Pure functions, except that `parse` reads the text with DOMParser, unless it is given its document (io/xml-scan
 * documentOf reads a long one without holding the page).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/landxml-lines', ['data/alignment'], (alignment) => {
    const LINEAR = { millimeter: 0.001, centimeter: 0.01, meter: 1, kilometer: 1000, foot: 0.3048, USSurveyFoot: 1200 / 3937, inch: 0.0254, mile: 1609.344 };
    /** LandXML's kinds of spiral that IFC has by the same law; the others are taken as clothoids, and it is said. */
    const SPIRALS = { clothoid: 'CLOTHOID', bloss: 'BLOSSCURVE', revBloss: 'BLOSSCURVE', cosine: 'COSINECURVE', revCosine: 'COSINECURVE', sinusoid: 'SINECURVE', revSinusoid: 'SINECURVE', biquadratic: 'HELMERTCURVE', revBiquadratic: 'HELMERTCURVE', weinerBogen: 'VIENNESEBEND' };
    const NAMED = { CLOTHOID: 'clothoid', BLOSSCURVE: 'bloss', COSINECURVE: 'cosine', SINECURVE: 'sinusoid', HELMERTCURVE: 'biquadratic', VIENNESEBEND: 'weinerBogen', CUBIC: 'cubic' };
    const LEAST = 0.001;
    /** The Features that are the app's own, by their code. */
    const EVENT = { superelevation: 1, width: 1 }; const SOURCE = 'Dataspatium';
    const isEvent = (/** @type {Element} */ el) => el.getAttribute('source') === SOURCE && Object.hasOwn(EVENT, el.getAttribute('code') || '');
    /** The turn (radians) between two segments that is a corner and not a rounding. */
    const CORNER = 0.002;
    const given = (v) => v !== null && v !== undefined;
    const kids = (el, name) => Array.from(el.children).filter((c) => c.localName === name);
    const all = (el, name) => Array.from(el.getElementsByTagNameNS('*', name));
    const nums = (s) => String(s || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
    const numOf = (el, name) => { const v = el.getAttribute(name); if (!given(v) || String(v).trim() === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

    // ---- reading ----------------------------------------------------------------------------------------------------------------
    /** The system as "EPSG:<code>" from `epsgCode`, else its name, or ''. @param {Element} root */
    function crsOf(root) {
      const cs = kids(root, 'CoordinateSystem')[0];
      if (!cs) return '';
      const code = String(cs.getAttribute('epsgCode') || '').trim();
      return /^\d+$/.test(code) ? 'EPSG:' + code : String(cs.getAttribute('horizontalCoordinateSystemName') || cs.getAttribute('name') || '').trim();
    }
    /** The name of the height system, or ''. @param {Element} root */
    const heightsOf = (root) => { const cs = kids(root, 'CoordinateSystem')[0]; return cs ? String(cs.getAttribute('verticalDatum') || '').trim() : ''; };
    /** The linear unit of the file, or ''. @param {Element} root */
    const unitOf = (root) => { const units = kids(root, 'Units')[0]; const u = units ? units.children[0] : null; return u ? String(u.getAttribute('linearUnit') || '') : ''; };

    /** The segments in plan, and the points the file has them between, each with its distance along the line. @param {Element} geom @param {number} u @param {(el: Element) => number[]|null} pointOf @param {any[]} left */
    function planOf(geom, u, pointOf, left) {
      const rows = []; const marks = []; const strange = new Set(); let along = 0; const no = (key, more) => { left.push(Object.assign({ key, stops: true }, more || {})); return { rows: [], marks: [] }; };
      for (const el of Array.from(geom.children)) {
        if (el.localName === 'Feature') continue;
        if (!['Line', 'Curve', 'Spiral'].includes(el.localName)) return no('segment', { kind: el.localName });
        const at = (name) => { const p = kids(el, name)[0]; const v = p ? pointOf(p) : null; return v ? [v[0] * u, v[1] * u] : null; };
        const a = at('Start'); const b = at('End');
        if (!a || !b) return no('points', { at: along });
        const chord = Math.hypot(b[0] - a[0], b[1] - a[1]); const side = String(el.getAttribute('rot') || '').toLowerCase() === 'cw' ? -1 : 1;
        const g = { type: 'LINE', x: a[0], y: a[1], direction: Math.atan2(b[1] - a[1], b[0] - a[0]), k0: 0, k1: 0, length: chord, centre: 0 };
        if (el.localName === 'Curve') {
          const c = at('Center');
          if (!c) return no('points', { at: along });
          const drawn = Math.hypot(a[0] - c[0], a[1] - c[1]); const said = numOf(el, 'radius'); const r = said && Math.abs(said * u - drawn) < 0.01 ? said * u : drawn;
          let sweep = side * (Math.atan2(b[1] - c[1], b[0] - c[0]) - Math.atan2(a[1] - c[1], a[0] - c[0])); while (sweep < 0) sweep += 2 * Math.PI;
          const own = numOf(el, 'length'); const l = sweep * r;
          Object.assign(g, { type: 'CIRCULARARC', direction: Math.atan2(a[1] - c[1], a[0] - c[0]) + side * Math.PI / 2, k0: side / r, k1: side / r, length: own && Math.abs(own * u - l) < 0.01 ? own * u : l });
        } else if (el.localName === 'Spiral') {
          const kind = String(el.getAttribute('spiType') || 'clothoid'); const k = (name) => { const v = numOf(el, name); return v ? side / (Math.abs(v) * u) : 0; };
          if (!SPIRALS[kind]) strange.add(kind);
          Object.assign(g, { type: SPIRALS[kind] || 'CLOTHOID', k0: k('radiusStart'), k1: k('radiusEnd'), length: (numOf(el, 'length') || 0) * u });
          if (!(g.length > 0)) return no('points', { at: along });
          // Its way in: towards the point where the tangents meet; else the one that ends in its end.
          const pi = at('PI');
          if (pi && Math.hypot(pi[0] - a[0], pi[1] - a[1]) > 0.01) g.direction = Math.atan2(pi[1] - a[1], pi[0] - a[0]);
          else { const e = alignment.inPlan(Object.assign({}, g, { x: 0, y: 0, direction: 0 }), g.length); g.direction -= Math.atan2(e.y, e.x); }
          if (Math.abs(g.k0 - g.k1) < 1e-12) g.type = g.k0 ? 'CIRCULARARC' : 'LINE';
        }
        if (g.length < LEAST) continue;
        marks.push([a[0], a[1], along]); along += g.length; rows.push(g); marks.push([b[0], b[1], along]);
      }
      if (strange.size) left.push({ key: 'spiral', kinds: Array.from(strange).join(', ') });
      const corners = /** @type {any[]} */ ([]);
      for (let i = 1; i < rows.length; i++) {
        const e = alignment.inPlan(rows[i - 1], rows[i - 1].length); const where = marks[2 * i][2];
        if (Math.hypot(rows[i].x - e.x, rows[i].y - e.y) > 0.1) return no('gap', { at: where, d: Math.hypot(rows[i].x - e.x, rows[i].y - e.y) });
        const angle = Math.abs(wrap(rows[i].direction - e.heading)); if (angle > CORNER) corners.push({ at: where, angle: angle * 180 / Math.PI });
      }
      // A corner comes along as it is: IFC joins two segments there without a common tangent. The sharpest is named.
      if (corners.length) left.push(Object.assign({ key: 'corner', n: corners.length }, corners.reduce((m, c) => (c.angle > m.angle ? c : m))));
      return { rows, marks };
    }

    /** How far before and after its point an arc of the level length `l` reaches. */
    function reach(arc, g0, g1, l) {
      if (!arc) return [l / 2, l / 2];
      const c0 = 1 / Math.hypot(1, g0); const c1 = 1 / Math.hypot(1, g1);
      return [l * c0 / (c0 + c1), l * c1 / (c0 + c1)];
    }
    const sinOf = (g) => g / Math.hypot(1, g);
    /**
     * The segments of a ProfAlign, from its first point to its last. @param {Element} el @param {number} u @param {number} start the line's first station (m)
     * @returns {{rows: any[], bad: {at: number}|null}} bad: where two curves run into each other or the stations turn back
     */
    function profileOf(el, u, start) {
      const pts = [];
      for (const p of Array.from(el.children)) {
        if (!['PVI', 'ParaCurve', 'UnsymParaCurve', 'CircCurve'].includes(p.localName)) continue;
        const v = nums(p.textContent);
        if (v.length >= 2 && v.slice(0, 2).every(Number.isFinite)) pts.push({ el: p, kind: p.localName, at: v[0] * u - start, height: v[1] * u });
      }
      const rows = []; const grades = [];
      for (let i = 1; i < pts.length; i++) { if (!(pts[i].at - pts[i - 1].at > LEAST)) return { rows: [], bad: { at: pts[i].at } }; grades.push((pts[i].height - pts[i - 1].height) / (pts[i].at - pts[i - 1].at)); }
      if (pts.length < 2) return { rows, bad: null };
      let done = pts[0].at; const level = (to, i) => { if (to - done > LEAST) { rows.push({ type: 'CONSTANTGRADIENT', from: done, length: to - done, height: pts[i].height + grades[i] * (done - pts[i].at), g0: grades[i], g1: grades[i] }); done = to; } };
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i]; const g0 = grades[i - 1]; const g1 = grades[i]; const size = (name) => (numOf(p.el, name) || 0) * u;
        if (p.kind === 'PVI' || Math.abs(g1 - g0) < 1e-9) { level(p.at, i - 1); continue; }
        const arc = p.kind === 'CircCurve'; const r = arc ? Math.abs(size('radius')) : 0;
        const [before, after] = p.kind === 'UnsymParaCurve' ? [size('lengthIn'), size('lengthOut')] : reach(arc, g0, g1, r ? r * Math.abs(sinOf(g1) - sinOf(g0)) : size('length'));
        if (!(before + after > LEAST)) { level(p.at, i - 1); continue; }
        if (p.at - before < done - 0.02 || p.at + after > pts[i + 1].at + 0.02) return { rows: [], bad: { at: p.at } };
        level(p.at - before, i - 1);
        const height = p.height - g0 * before;
        if (p.kind === 'UnsymParaCurve') {
          // Its two parabolas touch each other under the point, on the line between the middles of its two tangents.
          const gm = (g0 * before + g1 * after) / (before + after);
          rows.push({ type: 'PARABOLICARC', from: p.at - before, length: before, height, g0, g1: gm }, { type: 'PARABOLICARC', from: p.at, length: after, height: height + (g0 + gm) / 2 * before, g0: gm, g1 });
        } else rows.push({ type: arc ? 'CIRCULARARC' : 'PARABOLICARC', from: p.at - before, length: before + after, height, g0, g1 });
        done = p.at + after;
      }
      level(pts[pts.length - 1].at, pts.length - 2);
      return { rows, bad: null };
    }
    /** A profile's segments within the line, and whether some went beyond it. @param {any[]} rows @param {number} length */
    function within(rows, length) {
      const out = []; let cut = false;
      for (const v of rows) {
        const a = Math.max(v.from, 0); const b = Math.min(v.from + v.length, length);
        if (a - v.from <= LEAST && v.from + v.length - b <= LEAST) { out.push(v); continue; }
        cut = cut || a - v.from > 0.01 || v.from + v.length - b > 0.01;
        if (b - a <= LEAST) continue;
        const s = alignment.inProfile(v, a - v.from); const e = alignment.inProfile(v, b - v.from);
        out.push(Object.assign({}, v, { from: a, length: b - a, height: s.height, g0: s.gradient, g1: e.gradient }));
      }
      return { rows: out, cut };
    }

    /** A Cant's segments: between its stations, by the kind of transition the first of the two names. @param {Element} el @param {number} u @param {number} start @param {boolean} imperial @param {any[]} left */
    function cantOf(el, u, start, imperial, left) {
      const small = imperial ? 0.0254 : 0.001; const point = String(el.getAttribute('rotationPoint') || 'insideRail').toLowerCase(); const strange = new Set();
      const stations = kids(el, 'CantStation').map((s) => {
        const way = (String(s.getAttribute('curvature') || '').toLowerCase() === 'ccw' ? -1 : 1) * (/^(true|1)$/.test(String(s.getAttribute('adverse') || '')) ? -1 : 1);
        // The left rail over the right one: in a curve to the right (cw) the left one is the outer.
        const d = way * (numOf(s, 'appliedCant') || 0) * small; const kind = String(s.getAttribute('transitionType') || 'clothoid');
        const [l, r] = point === 'center' ? [d / 2, -d / 2] : point === 'leftrail' ? [0, -d] : point === 'rightrail' ? [d, 0] : point === 'outsiderail' ? [Math.min(d, 0), Math.min(-d, 0)] : [Math.max(d, 0), Math.max(-d, 0)];
        return { at: (numOf(s, 'station') || 0) * u - start, l: l + 0, r: r + 0, kind };
      }).sort((a, b) => a.at - b.at);
      const rows = [];
      for (let i = 1; i < stations.length; i++) {
        const [a, b] = [stations[i - 1], stations[i]];
        if (b.at - a.at <= LEAST) continue;
        const same = Math.abs(a.l - b.l) + Math.abs(a.r - b.r) < 1e-9; if (!same && !SPIRALS[a.kind]) strange.add(a.kind);
        const kind = SPIRALS[a.kind] || 'CLOTHOID';
        rows.push({ type: same ? 'CONSTANTCANT' : kind === 'CLOTHOID' ? 'LINEARTRANSITION' : kind, from: a.at, length: b.at - a.at, left0: a.l, left1: b.l, right0: a.r, right1: b.r });
      }
      if (strange.size) left.push({ key: 'canttype', kinds: Array.from(strange).join(', ') });
      if (kids(el, 'SpeedStation').length || kids(el, 'CantStation').some((s) => given(s.getAttribute('speed')))) left.push({ key: 'speed' });
      return rows;
    }
    /** A cant's segments within the line. @param {any[]} rows @param {number} length */
    const cantWithin = (rows, length) => rows.map((c) => {
      const a = Math.max(c.from, 0); const b = Math.min(c.from + c.length, length); const share = (k, d) => c[k + '0'] + (c[k + '1'] - c[k + '0']) * (d - c.from) / c.length;
      return b - a <= LEAST ? null : a === c.from && b === c.from + c.length ? c : Object.assign({}, c, { from: a, length: b - a, left0: share('left', a), left1: share('left', b), right0: share('right', a), right1: share('right', b) });
    }).filter(Boolean);

    /**
     * An Alignment of a file in the form of data/ifc-details, metres on the map (x east, y north).
     * @param {Element} el @param {{unit: number, imperial: boolean, pointOf: (el: Element) => number[]|null}} o
     * @returns {{name: string, a: any, marks: number[][], left: any[], stops: any|null}} marks: [east, north, distance] of the file's
     *   own points; left: what does not come along; stops: the one of them that keeps the line from being made at all, or null
     */
    function lineOf(el, o) {
      const left = /** @type {any[]} */ ([]); const u = o.unit; const name = String(el.getAttribute('name') || '').trim(); const start = (numOf(el, 'staStart') || 0) * u;
      const a = { name, description: String(el.getAttribute('desc') || '').trim(), shared: null, gauge: null, frame: null, placed: true, horizontal: [], vertical: [], cant: [], referents: [] };
      const geom = kids(el, 'CoordGeom')[0]; let marks = [];
      if (geom) { const got = planOf(geom, u, o.pointOf, left); a.horizontal = got.rows; marks = got.marks; }
      if (!a.horizontal.length && !left.some((x) => x.stops)) left.push({ key: 'noplan', stops: true });
      const length = a.horizontal.reduce((n, g) => n + g.length, 0);
      if (length) {
        const said = numOf(el, 'length'); if (said && Math.abs(said * u - length) > 0.05) left.push({ key: 'length', said: said * u, length });
        const profiles = kids(el, 'Profile'); const list = profiles.flatMap((p) => kids(p, 'ProfAlign')); const main = list.find((p) => p.getAttribute('state') === 'proposed') || list[0];
        if (main) {
          const got = profileOf(main, u, start); const cut = within(got.rows, length); a.vertical = cut.rows;
          if (got.bad) left.push({ key: 'profile', at: got.bad.at });
          if (cut.cut) left.push({ key: 'beyond' });
        }
        if (list.length > 1) left.push({ key: 'profiles', names: list.filter((p) => p !== main).map((p) => p.getAttribute('name') || '').filter(Boolean).join(', ') || String(list.length - 1) });
        const ground = profiles.reduce((n, p) => n + kids(p, 'ProfSurf').length, 0); if (ground) left.push({ key: 'ground', n: ground });
        const cant = kids(el, 'Cant')[0];
        if (cant) {
          a.gauge = (numOf(cant, 'gauge') || 0) * u || null; a.cant = cantWithin(cantOf(cant, u, start, o.imperial, left), length);
          if (a.cant.length && (!a.vertical.length || !a.gauge)) { a.cant = []; left.push({ key: 'cantalone' }); }
        }
        // The first station, and each place from where the station is another than the distance says.
        a.referents.push({ name: '', at: 0, station: start, incoming: null, falling: false });
        for (const e of kids(el, 'StaEquation')) {
          const at = numOf(e, 'staInternal'); const ahead = numOf(e, 'staAhead'); const back = numOf(e, 'staBack');
          if (at === null || ahead === null || at * u - start < -LEAST || at * u - start > length + LEAST) { left.push({ key: 'equation' }); continue; }
          const r = { name: '', at: Math.min(Math.max(at * u - start, 0), length), station: ahead * u, incoming: back === null ? null : back * u, falling: e.getAttribute('staIncrement') === 'decreasing' };
          const same = a.referents.findIndex((x) => Math.abs(x.at - r.at) < LEAST);
          if (same >= 0) a.referents[same] = Object.assign(r, r.at < LEAST ? { incoming: null } : {}); else a.referents.push(r);
        }
        a.referents.sort((x, y) => x.at - y.at);
      }
      a.events = eventsOf(el, u, start, length, left);
      const count = (key, tag, fit = (_x) => true) => { const n = all(el, tag).filter(fit).length; if (n) left.push({ key, n }); };
      count('sections', 'CrossSect'); count('super', 'Superelevation'); count('feature', 'Feature', (x) => !(isEvent(x) && x.parentNode === el));
      return { name, a, marks, left, sections: sectionsOf(el, u, start), stops: left.find((x) => x.stops) || null };
    }
    /**
     * An alignment's cross sections that have outlines, each at its distance along the line. @param {Element} el @param {number} u @param {number} start
     * @returns {Array<{name: string, at: number, surfaces: Array<{name: string, designed: boolean, closed: boolean, points: number[][]}>}>} points: [offset plus to the left, height]
     */
    function sectionsOf(el, u, start) {
      return kids(el, 'CrossSects').flatMap((x) => kids(x, 'CrossSect')).map((x) => {
        const pair = (/** @type {number[]} */ v) => [-v[0] * u + 0, v[1] * u]; const fine = (/** @type {number[]} */ v) => v.length >= 2 && v.slice(0, 2).every(Number.isFinite);
        const designed = kids(x, 'DesignCrossSectSurf').map((s) => ({ name: s.getAttribute('name') || '', designed: true, closed: /^(true|1)$/.test(String(s.getAttribute('closedArea') || '')),
          points: kids(s, 'CrossSectPnt').filter((p) => !given(p.getAttribute('dataFormat')) || p.getAttribute('dataFormat') === 'Offset Elevation').map((p) => nums(p.textContent)).filter(fine).map(pair) }));
        const found = kids(x, 'CrossSectSurf').map((s) => ({ name: s.getAttribute('name') || '', designed: false, closed: false, points: kids(s, 'PntList2D').flatMap((l) => { const v = nums(l.textContent); return v.flatMap((_n, i) => (i % 2 ? [] : [v.slice(i, i + 2)])).filter(fine).map(pair); }) }));
        const sta = numOf(x, 'sta'); return sta === null ? null : { name: x.getAttribute('name') || '', at: sta * u - start, surfaces: found.concat(designed).filter((s) => s.points.length > 1) };
      }).filter((x) => x && x.surfaces.length);
    }
    /** The crossfall's and the width's events that this app wrote as Features. @param {Element} el @param {number} u @param {number} start @param {number} length @param {any[]} left */
    function eventsOf(el, u, start, length, left) {
      const out = []; let bad = 0;
      for (const f of kids(el, 'Feature').filter(isEvent)) {
        const p = Object.fromEntries(kids(f, 'Property').map((x) => [x.getAttribute('label') || '', x.getAttribute('value') || ''])); const kind = String(f.getAttribute('code')); const number = (v) => (String(v || '').trim() ? Number(v) : NaN);
        const at = number(p.station) * u - start; const value = number(p.value) * (kind === 'width' ? u : 1);
        if (!(at >= -LEAST && at <= length + LEAST) || !Number.isFinite(value) || !/^(LEFT|RIGHT|BOTH)$/.test(p.side || '')) { bad++; continue; }
        out.push({ name: f.getAttribute('name') || '', kind, distance: Math.min(Math.max(at, 0), length), side: p.side, value, transition: p.transition === 'LINEAR' || (kind === 'width' && p.transition === 'CONST') ? p.transition : null });
      }
      if (bad) left.push({ key: 'events', n: bad });
      return out.sort((x, y) => x.distance - y.distance);
    }
    /** What a LandXML file holds of lines. @param {Element} root */
    function linesOf(root) {
      const name = unitOf(root); const units = kids(root, 'Units')[0]; const points = new Map();
      const plain = (el) => { const v = nums(el.textContent); return v.length >= 2 && v.slice(0, 2).every(Number.isFinite) ? [v[1], v[0]] : null; };
      const els = all(root, 'Alignment');
      if (els.some((el) => all(el, 'Start').concat(all(el, 'End'), all(el, 'Center'), all(el, 'PI')).some((p) => p.hasAttribute('pntRef')))) for (const p of all(root, 'CgPoint')) { const at = p.getAttribute('name'); const v = plain(p); if (at && v) points.set(at, v); }
      const o = { unit: LINEAR[name] || 1, imperial: !!units && kids(units, 'Imperial').length > 0, pointOf: (el) => points.get(el.getAttribute('pntRef') || '') || plain(el) };
      return els.map((el) => lineOf(el, o));
    }
    /**
     * A LandXML file's text. Null when it is none. @param {string} text @param {Document|null} [read] the text's document, when it has been read already
     * @returns {{crs: string, heights: string, unit: string, lines: ReturnType<typeof lineOf>[], left: any[]}|null} left: what the file holds beside its lines
     */
    function parse(text, read) {
      const doc = read || new DOMParser().parseFromString(String(text || '').replace(/^\uFEFF/, ''), 'application/xml'); const root = doc.documentElement;
      if (doc.getElementsByTagName('parsererror').length || !root || root.localName !== 'LandXML') return null;
      const left = [['surfaces', 'Surface'], ['cgpoints', 'CgPoint'], ['parcels', 'Parcel'], ['pipes', 'Pipe'], ['features', 'PlanFeature']].map(([key, tag]) => ({ key, n: all(root, tag).length })).filter((x) => x.n);
      return { crs: crsOf(root), heights: heightsOf(root), unit: unitOf(root), lines: linesOf(root), left };
    }

    // ---- between the map and a model --------------------------------------------------------------------------------------------
    /**
     * An alignment with every point through `put` and every height `lift` higher: the turn and the scale are read from how far apart
     * its ends come, and lengths, radii and gradients follow the scale. The stations stay what they are where they stand.
     * @param {any} a @param {(x: number, y: number) => number[]} put @param {number} lift @param {number[][]} marks points of the line, [x, y, distance]
     * @returns {{a: any, scale: number, off: number}} off: the most a mark lies from the line made (m)
     */
    function carried(a, put, lift, marks) {
      const first = a.horizontal[0]; const p0 = [first.x, first.y];
      const far = marks.reduce((best, m) => (Math.hypot(m[0] - p0[0], m[1] - p0[1]) > Math.hypot(best[0] - p0[0], best[1] - p0[1]) ? m : best), p0);
      const q0 = put(p0[0], p0[1]); const q = put(far[0], far[1]); const was = Math.hypot(far[0] - p0[0], far[1] - p0[1]) || 1;
      let k = Math.hypot(q[0] - q0[0], q[1] - q0[1]) / was || 1; if (Math.abs(k - 1) < 1e-8) k = 1;
      const turn = Math.atan2(q[1] - q0[1], q[0] - q0[0]) - Math.atan2(far[1] - p0[1], far[0] - p0[0]);
      let at = { x: q0[0], y: q0[1], heading: first.direction + turn };
      const horizontal = a.horizontal.map((g, i) => { const corner = i ? wrap(g.direction - alignment.inPlan(a.horizontal[i - 1], a.horizontal[i - 1].length).heading) : 0;
        const own = Object.assign({}, g, { x: at.x, y: at.y, direction: wrap(at.heading + (Math.abs(corner) > CORNER ? corner : 0)), k0: g.k0 / k, k1: g.k1 / k, length: g.length * k }); at = alignment.inPlan(own, own.length); return own; });
      const out = Object.assign({}, a, { frame: null, horizontal, vertical: a.vertical.map((v) => Object.assign({}, v, { from: v.from * k, length: v.length * k, height: v.height + lift, g0: v.g0 / k, g1: v.g1 / k })),
        cant: a.cant.map((c) => Object.assign({}, c, { from: c.from * k, length: c.length * k })), referents: a.referents.map((r) => Object.assign({}, r, given(r.at) ? { at: r.at * k } : {})),
        events: (a.events || []).map((x) => Object.assign({}, x, { distance: x.distance * k, value: x.kind === 'width' ? x.value * k : x.value / k })) });
      const line = alignment.lineOf(out);
      const off = marks.reduce((most, m) => { const p = line.at(Math.min(m[2] * k, line.length)); const t = put(m[0], m[1]); return p ? Math.max(most, Math.hypot(p.x - t[0], p.y - t[1])) : most; }, 0);
      return { a: out, scale: k, off };
    }

    // ---- writing ----------------------------------------------------------------------------------------------------------------
    const esc = (s) => String(given(s) ? s : '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const num = (v, n = 9) => String(Number(v.toFixed(n)) + 0);
    const attrs = (o) => Object.entries(o).filter(([, v]) => given(v) && v !== '').map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
    /**
     * An alignment of data/ifc-details as an Alignment element. @param {any} a @param {string} name
     * @param {{put: (x: number, y: number) => number[], lift: number, scale: number, road?: any}} o from the project's coordinates to the file's
     * @returns {{xml: string, left: any[]}|null} null for one without a line in plan
     */
    function elementOf(a, name, o) {
      const line = alignment.lineOf(a);
      if (!line) return null;
      const left = /** @type {any[]} */ ([]); const k = o.scale; const f = a.frame; const say = (key, more) => { if (!left.some((x) => x.key === key)) left.push(Object.assign({ key }, more || {})); };
      const put = (x, y) => (f ? o.put(f.o[0] + f.x[0] * x + f.y[0] * y, f.o[1] + f.x[1] * x + f.y[1] * y) : o.put(x, y)); const lift = o.lift + (f ? f.o[2] : 0);
      const point = (tag, x, y) => { const p = put(x, y); return `<${tag}>${num(p[1])} ${num(p[0])}</${tag}>`; };
      const start = line.station(0); const sta = (d) => num(start + d * k); const radius = (c) => (c ? num(Math.abs(k / c)) : 'INF');
      const geom = line.plan.map((g) => {
        const e = alignment.inPlan(g, g.length); const ends = [point('Start', g.x, g.y), point('End', e.x, e.y)]; const own = { length: num(g.length * k), staStart: sta(g.from) };
        if (g.type === 'LINE' || (!g.k0 && !g.k1)) return `<Line${attrs(own)}>${ends.join('')}</Line>`;
        if (g.type === 'CIRCULARARC') { const c = g.k0 || g.k1; return `<Curve${attrs(Object.assign({ rot: c > 0 ? 'ccw' : 'cw', crvType: 'arc', radius: radius(c) }, own))}>${ends[0]}${point('Center', g.x - Math.sin(g.direction) / c, g.y + Math.cos(g.direction) / c)}${ends[1]}</Curve>`; }
        if (!NAMED[g.type] || g.type === 'CUBIC') say('ifcspiral', { kinds: g.type || '?' });
        if (g.k0 * g.k1 < 0) say('ifcturn');
        if (g.centre) say('gravity');
        // Where the tangents of its ends meet.
        const turn = Math.sin(e.heading - g.direction); const d = Math.abs(turn) > 1e-9 ? ((e.x - g.x) * Math.sin(e.heading) - (e.y - g.y) * Math.cos(e.heading)) / turn : g.length / 2;
        return `<Spiral${attrs(Object.assign({ radiusStart: radius(g.k0), radiusEnd: radius(g.k1), rot: g.k0 + g.k1 > 0 ? 'ccw' : 'cw', spiType: NAMED[g.type] || 'clothoid' }, own))}>${ends[0]}${point('PI', g.x + Math.cos(g.direction) * d, g.y + Math.sin(g.direction) * d)}${ends[1]}</Spiral>`;
      });
      if (line.gap > 0.01) say('ifcgap', { d: line.gap });

      // The profile: a point where the gradient changes, and a vertical curve where one goes over into another.
      const points = []; let done = /** @type {any} */ (null); const pvi = (d, h, tag, more) => points.push(`<${tag || 'PVI'}${attrs(more || {})}>${sta(d)} ${num(h + lift)}</${tag || 'PVI'}>`);
      for (const v of line.profile) {
        if (done && v.from - done.at > 0.01) { pvi(done.at, done.height); say('ifcprofile'); done = null; }
        if (!done) pvi(v.from, v.height); else if (Math.abs(v.g0 - done.grade) > 1e-9) pvi(v.from, v.height);
        const end = alignment.inProfile(v, v.length);
        if (Math.abs(v.g1 - v.g0) > 1e-12 && v.type !== 'CONSTANTGRADIENT') {
          const arc = v.type === 'CIRCULARARC'; const [before] = reach(arc, v.g0, v.g1, v.length); const l = v.length * k; const r = l / Math.abs(sinOf(v.g1 / k) - sinOf(v.g0 / k));
          if (!arc && v.type !== 'PARABOLICARC') say('ifccurve', { kinds: v.type || '?' });
          pvi(v.from + before, v.height + v.g0 * before, arc ? 'CircCurve' : 'ParaCurve', arc ? { length: num(r * Math.abs(Math.atan(v.g1 / k) - Math.atan(v.g0 / k))), radius: num(r) } : { length: num(l) });
        }
        done = { at: v.from + v.length, height: end.height, grade: v.type === 'CONSTANTGRADIENT' ? v.g0 : v.g1 };
      }
      if (done) pvi(done.at, done.height);

      // The stations: the first is staStart, and an equation stands where the station is another than the distance says.
      const marks = a.referents.map((r) => Object.assign({}, r, { at: given(r.at) ? r.at : a.referents.length === 1 ? 0 : null })); const placed = marks.filter((r) => given(r.at) && given(r.station)).sort((x, y) => x.at - y.at); const equations = [];
      let was = { at: 0, station: start, sign: 1 }; let plain = marks.length - placed.length;
      for (const r of placed) {
        const sign = r.falling ? -1 : 1; const back = was.station + (r.at - was.at) * k * was.sign;
        if (Math.abs(back - r.station) > 1e-4 || sign !== was.sign) equations.push(`<StaEquation${attrs({ staAhead: num(r.station), staBack: r.at > LEAST ? num(back) : null, staInternal: sta(r.at), staIncrement: sign < 0 ? 'decreasing' : 'increasing' })}/>`);
        else if (r.at > LEAST) plain++;
        was = { at: r.at, station: r.station, sign };
      }
      if (plain) say('ifcreferents', { n: plain });

      // Where the crossfall and the width change.
      const events = (a.events || []).filter((x) => given(x.distance) && given(x.value) && /^(LEFT|RIGHT|BOTH)$/.test(x.side)); const property = (label, value) => (given(value) ? `<Property${attrs({ label, value })}/>` : '');
      const features = events.map((x) => `<Feature${attrs({ name: x.name, code: x.kind, source: SOURCE })}>${property('station', sta(x.distance))}${property('side', x.side)}${property('value', num(x.kind === 'width' ? x.value * k : x.value / k))}${property('transition', x.transition)}</Feature>`);
      if (events.length) say('ifcevents', { n: events.length }); if (events.length < (a.events || []).length) say('ifceventsbad', { n: (a.events || []).length - events.length });

      // The cant: a station where a part begins and where the last one ends, two where it jumps.
      const cant = []; const rails = line.cants; const drop = (l, r) => l - r;
      if (rails.length) {
        const every = rails.flatMap((c) => [[c.left0, c.right0], [c.left1, c.right1]]); const zero = (fn) => every.every(([l, r]) => Math.abs(fn(l, r)) < 1e-6);
        const turning = zero((l, r) => Math.min(l, r)) ? 'insideRail' : zero((l, r) => l + r) ? 'center' : zero((l, r) => Math.max(l, r)) ? 'outsideRail' : zero((l) => l) ? 'leftRail' : zero((_l, r) => r) ? 'rightRail' : '';
        if (!turning) say('ifccant');
        const station = (d, v, kind) => {
          const p = line.at(Math.min(d + LEAST, line.length)); const q = line.at(Math.max(d - LEAST, 0)); const bend = (p && p.radius) || (q && q.radius) || 0; const way = Math.abs(v) < 1e-9 ? bend < 0 ? 1 : -1 : v > 0 ? 1 : -1; const against = Math.abs(v) >= 1e-9 && bend !== 0 && (bend < 0) !== (way > 0);
          cant.push(`<CantStation${attrs({ station: sta(d), appliedCant: num(Math.abs(v) * 1000, 6), transitionType: kind || null, curvature: (way > 0) !== against ? 'cw' : 'ccw', adverse: against ? 'true' : null })}/>`);
        };
        rails.forEach((c, i) => {
          const before = rails[i - 1]; const next = rails[i + 1]; const type = c.type === 'CONSTANTCANT' ? null : NAMED[c.type] || 'clothoid';
          if (before && Math.abs(drop(before.left1, before.right1) - drop(c.left0, c.right0)) > 1e-6) station(c.from, drop(before.left1, before.right1));
          station(c.from, drop(c.left0, c.right0), type);
          if (!next || next.from - c.from - c.length > 0.01) station(c.from + c.length, drop(c.left1, c.right1));
        });
        cant.unshift(`<Cant${attrs({ name, gauge: num(a.gauge || 1.5), rotationPoint: turning || 'insideRail' })}>`); cant.push('</Cant>');
      }
      const xml = `<Alignment${attrs({ name, length: num(line.length * k), staStart: num(start), desc: a.description })}>\n<CoordGeom>\n${geom.join('\n')}\n</CoordGeom>\n${cant.length ? cant.join('\n') + '\n' : ''}${equations.length ? equations.join('\n') + '\n' : ''}`
        + `${points.length ? `<Profile${attrs({ name })}>\n<ProfAlign${attrs({ name })}>\n${points.join('\n')}\n</ProfAlign>\n</Profile>\n` : ''}${o.road ? crossed(o.road.sections, (d) => sta(d), k, o.lift) : ''}${features.length ? features.join('\n') + '\n' : ''}</Alignment>`;
      return { xml, left };
    }
    /** A road's cross sections, in the form of CrossSects. @param {any[]} list data/road-edges' @param {(d: number) => string} sta @param {number} k the scale @param {number} lift */
    const crossed = (list, sta, k, lift) => (!list || !list.length ? '' : `<CrossSects>\n${list.map((x) => `<CrossSect${attrs({ sta: sta(x.at) })}>${x.layers.map((l) => `<DesignCrossSectSurf${attrs({ name: l.name, closedArea: 'true' })}>${l.points.map((p) => `<CrossSectPnt>${num(-p[0] * k, 5)} ${num(p[1] + lift, 5)}</CrossSectPnt>`).join('')}</DesignCrossSectSurf>`).join('')}</CrossSect>`).join('\n')}\n</CrossSects>\n`);
    /**
     * The edges of the roads' layers and their formation levels, as they lie outside the alignments. @param {Array<{name: string, road: any}>} roads
     * @param {{put: (x: number, y: number) => number[], lift: number}} way @param {{side: (name: string, side: string) => string, terrace: (name: string) => string}} say their names
     */
    function besides(roads, way, say) {
      const at = (/** @type {number[]} */ p) => { const q = way.put(p[0], p[1]); return `${num(q[1], 5)} ${num(q[0], 5)} ${num(p[2] + way.lift, 5)}`; };
      const edges = roads.filter((x) => x.road.edges.length).map(({ name, road }) => `<PlanFeatures${attrs({ name })}>\n${road.edges.map((/** @type {any} */ e) => `<PlanFeature${attrs({ name: say.side(e.name, e.side) })}><CoordGeom><IrregularLine><Start>${at(e.points[0])}</Start><End>${at(e.points[e.points.length - 1])}</End><PntList3D>${e.points.map(at).join(' ')}</PntList3D></IrregularLine></CoordGeom></PlanFeature>`).join('\n')}\n</PlanFeatures>\n`).join('');
      const nets = roads.filter((x) => x.road.terrace.faces.length).map(({ name, road }) => `<Surface${attrs({ name: say.terrace(name) })}><Definition surfType="TIN">\n<Pnts>${road.terrace.points.map((/** @type {number[]} */ p, /** @type {number} */ i) => `<P id="${i + 1}">${at(p)}</P>`).join('')}</Pnts>\n<Faces>${road.terrace.faces.map((/** @type {number[]} */ x) => `<F>${x.map((i) => i + 1).join(' ')}</F>`).join('')}</Faces>\n</Definition></Surface>`);
      return edges + (nets.length ? `<Surfaces>\n${nets.join('\n')}\n</Surfaces>\n` : '');
    }
    /**
     * A LandXML 1.2 file of a model's alignments. @param {any[]} alignments data/ifc-details'
     * @param {{name: string, place?: any, crs?: {code: string, name: string, heights: string}|null, version?: string, now?: Date, roads?: Map<number, any>, say?: any}} o place: data/georef's
     *   placementOf, or null for the project's own coordinates; crs: the system it names; roads: data/road-edges' by the alignment's id, with the words for their names
     * @returns {{xml: string, lines: Array<{name: string, left: any[]}>, scale: number}} an empty list without a line that has a plan
     */
    function write(alignments, o) {
      const p = o.place || null; const r = p ? p.rotation * Math.PI / 180 : 0; const k = p ? p.scale : 1; const near = Math.abs(k - 1) < 1e-9 ? 1 : k;
      const way = { scale: near, lift: p ? p.height : 0, put: p ? (x, y) => [p.eastings + near * (Math.cos(r) * x - Math.sin(r) * y), p.northings + near * (Math.sin(r) * x + Math.cos(r) * y)] : (x, y) => [x, y] };
      const taken = new Set(); const parts = []; const lines = []; const roads = /** @type {any[]} */ ([]);
      for (const a of alignments) {
        const base = a.name || 'IfcAlignment ' + a.id; let name = base; for (let n = 2; taken.has(name); n++) name = `${base} (${n})`;
        const road = o.roads && o.roads.get(a.id); const got = elementOf(a, name, road ? Object.assign({ road }, way) : way);
        if (!got) { lines.push({ name, left: [{ key: 'ifcnoplan', stops: true }] }); continue; }
        taken.add(name); parts.push(got.xml); lines.push({ name, left: got.left }); if (road) roads.push({ name, road });
      }
      const now = (o.now || new Date()).toISOString(); const c = p ? o.crs : null;
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2" date="${now.slice(0, 10)}" time="${now.slice(11, 19)}">\n`
        + '<Units><Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars" angularUnit="radians" directionUnit="radians"/></Units>\n'
        + `${c ? `<CoordinateSystem${attrs({ name: c.name, epsgCode: c.code, verticalDatum: c.heights })}/>\n` : ''}<Project${attrs({ name: o.name })}/>\n<Application${attrs({ name: 'Dataspatium', version: o.version })}/>\n<Alignments>\n${parts.join('\n')}\n</Alignments>\n${roads.length ? besides(roads, way, o.say) : ''}</LandXML>\n`;
      return { xml, lines, scale: near };
    }
    return { parse, linesOf, crsOf, unitOf, carried, write, LINEAR };
  });
})();
