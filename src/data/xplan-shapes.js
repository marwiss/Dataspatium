// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Areas of a German plan divided, joined and cut in the plan's own file (P-2822), and shapes with arcs or edges borrowed from another
 * object made ones that corners can change (P-2824). Changes of data/xplan-edit, by `do`:
 *
 * - `split` {id, line, as}: an area divided along a line. The largest part stays the object; the others are copies of it with all it says.
 * - `join` {ids}: areas of one class that touch made one. The first stays, with what it says; the others go.
 * - `cut` {id, geometry, keep, as}: a piece taken out of an area; with `keep` the piece becomes an area of its own with the same data, so
 *   that the plan is still covered.
 * - `straighten` {id, step}: an object's arcs as short straight edges that lie within `step` metres of them (0.01), in every object that
 *   has the same arc, so that neighbours still meet.
 *
 * `as` is the id of the first new object. The corners a change makes on an edge go into the neighbours that share it. An edge another
 * object borrows is copied to the borrower before its owner changes. Turf must be loaded (`ready`). Pure otherwise.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/xplan-shapes', ['data/xplan-doc', 'data/xplan-names', 'data/xplan-edit', 'io/importers/gml', 'data/clip-shapes', 'data/plan-geometry'], (docs, names, edit, gml, clipShapes, planGeometry) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p); const { props, target, near, areaOf, shapeNode } = edit;
    /** Metres an arc may lie from the straight edges that take its place, and the edges at most for one arc. */
    const STEP = 0.01; const EDGES = 720;
    /** Metres from an edge a corner may lie and still be on it: what rounding to millimetres leaves. */
    const ON = 0.0012;
    const turf = () => { const g = /** @type {any} */ (globalThis); if (!g.turf) throw new Error('turf'); return clipShapes.safe(g.turf); };
    /** Whether a change needs Turf, and Turf loaded for those that do. @param {any[]} changes */
    async function ready(changes) { if (changes.some((c) => /^(split|join|cut)$/.test(String((c && c.do) || ''))) && !(/** @type {any} */ (globalThis).turf)) await D.assets.loadVendorScript('vendor/turf/turf.min.js'); }

    // ---- a shape read whole -----------------------------------------------------------------------------------------------------
    const idsOf = edit.elements;
    const spots = (/** @type {any} */ doc, /** @type {any} */ e) => edit.runs(e).flatMap((r) => edit.points(doc, r).list.map((/** @type {any} */ p) => p.xy));
    /** An arc through three points as corners, always reckoned from the same end so that both neighbours get the same ones. @param {number[]} a @param {number[]} b @param {number[]} c @param {number} step @param {boolean} [whole] */
    function chords(a, b, c, step, whole = false) {
      if (whole) return gml.arcPoints(a, b, c, true, step, EDGES); const turned = a[0] > c[0] || (a[0] === c[0] && a[1] > c[1]); const [from, to] = turned ? [c, a] : [a, c]; const line = gml.arcPoints(from, b, to, false, step, EDGES).map((/** @type {number[]} */ p, /** @type {number} */ i, /** @type {any[]} */ all) => (i === 0 || i === all.length - 1 ? p : p.map((v) => Number(v.toFixed(3))))); return turned ? line.reverse() : line;
    }
    /** What a member holds: its own element, or the one it borrows. @param {any} doc @param {any} m */
    const held = (doc, m) => m.children[0] || edit.follow(doc, m);
    /** A line's corners, arcs as short edges. @param {any} doc @param {any} e @param {number} step @param {number} deep @returns {number[][]} */
    function lineOf(doc, e, step, deep = 0) {
      if (!e || deep > 12) throw new Error(t('xplan.err.noshape')); const all = (/** @type {any[]} */ list) => { const out = /** @type {number[][]} */ ([]); for (const x of list) for (const p of lineOf(doc, x, step, deep + 1)) if (!out.length || !near(out[out.length - 1], p)) out.push(p); return out; };
      switch (e.local) {
        case 'LinearRing': case 'LineString': case 'LineStringSegment': return spots(doc, e);
        case 'Arc': case 'ArcString': case 'Circle': { const p = spots(doc, e); if (p.length < 3) throw new Error(t('xplan.err.shape')); if (e.local === 'Circle') return chords(p[0], p[1], p[2], step, true); const out = [p[0]]; for (let i = 0; i + 2 < p.length; i += 2) out.push(...chords(p[i], p[i + 1], p[i + 2], step).slice(1)); return out; }
        case 'Curve': { const s = docs.child(e, 'segments'); return all(s ? s.children : []); }
        case 'Ring': case 'CompositeCurve': return all(e.children.filter((/** @type {any} */ m) => m.local === 'curveMember').map((/** @type {any} */ m) => held(doc, m)));
        case 'OrientableCurve': { const b = docs.child(e, 'baseCurve'); const line = lineOf(doc, b ? held(doc, b) : null, step, deep + 1); return e.attrs.orientation === '-' ? line.reverse() : line; }
        default: throw new Error(t('xplan.err.arc.kind', { name: e.local }));
      }
    }
    /** An area element's polygons. @param {any} doc @param {any} e @param {number} step @param {number} deep @returns {number[][][][]} */
    function polysOf(doc, e, step, deep = 0) {
      if (!e || deep > 12) throw new Error(t('xplan.err.noshape'));
      if (/^(Polygon|PolygonPatch)$/.test(e.local)) return [['exterior', 'interior'].flatMap((k) => e.children.filter((/** @type {any} */ c) => c.local === k)).map((/** @type {any} */ c) => { const r = lineOf(doc, held(doc, c), step).slice(); if (r.length && !near(r[0], r[r.length - 1])) r.push(r[0]); return r; })];
      if (e.local === 'Surface') { const p = docs.child(e, 'patches'); return (p ? p.children : []).flatMap((/** @type {any} */ x) => polysOf(doc, x, step, deep + 1)); }
      return e.children.filter((/** @type {any} */ c) => /^(surfaceMembers?|polygonMember)$/.test(c.local)).flatMap((/** @type {any} */ m) => (m.local === 'surfaceMembers' ? m.children : [held(doc, m)])).flatMap((/** @type {any} */ x) => polysOf(doc, x, step, deep + 1));
    }
    /** An object's shape in the file's system, arcs as short edges and borrowed edges followed; null without one. @param {any} doc @param {any} n @param {number} [step] @returns {any} */
    function geometryOf(doc, n, step = STEP) {
      const e = shapeNode(doc, n); if (!e) return null; if (/Point/.test(e.local)) { const p = spots(doc, e); return p.length === 1 ? { type: 'Point', coordinates: p[0] } : { type: 'MultiPoint', coordinates: p }; }
      if (/Surface|Polygon/.test(e.local)) { const p = polysOf(doc, e, step); return !p.length ? null : p.length === 1 ? { type: 'Polygon', coordinates: p[0] } : { type: 'MultiPolygon', coordinates: p }; }
      const lines = /^Multi/.test(e.local) ? e.children.map((/** @type {any} */ m) => lineOf(doc, held(doc, m), step)) : [lineOf(doc, e, step)]; return lines.length === 1 ? { type: 'LineString', coordinates: lines[0] } : { type: 'MultiLineString', coordinates: lines };
    }

    // ---- borrowed edges ---------------------------------------------------------------------------------------------------------
    /** The objects that borrow a part of an element. @param {any} doc @param {any} e @returns {any[]} */
    function borrowersOf(doc, e) { const mine = new Set(); for (const x of docs.all(e)) if (docs.idOf(x)) mine.add(docs.idOf(x)); if (!mine.size) return []; return doc.list.filter((/** @type {any} */ n) => { const s = shapeNode(doc, n); if (!s || s === e) return false; for (const x of docs.all(s)) if (mine.has(target(x))) return true; return false; }); }
    /** Each borrowed member of an object's shape with a copy of what it borrows, so that nothing outside the object is part of it. @param {any} doc @param {any} n @returns {any[]} */
    function owned(doc, n) {
      const out = []; const s = shapeNode(doc, n); if (!s) return [];
      const fill = (/** @type {any} */ e, deep = 0) => {
        if (deep > 12) throw new Error(t('xplan.err.noshape')); let text = doc.text.slice(e.start, e.end); const inner = []; for (const x of docs.all(e)) { const from = x === e ? null : edit.follow(doc, x); if (from) inner.push({ at: x.start - e.start, del: doc.text.slice(x.start, x.end), ins: `<${x.name}>${fill(from, deep + 1)}</${x.name}>` }); }
        if (inner.length) text = docs.splice(text, inner).text; return text.replace(/(\s(?:\w+:)?id=)(["'])[^"']*\2/g, (_all, /** @type {string} */ a) => `${a}"${edit.newId()}"`);
      };
      for (const x of docs.all(s)) { const id = target(x); if (!id || x.children.length) continue; const from = idsOf(doc).get(id); if (!from) throw new Error(t('xplan.err.lost', { id })); const srs = from.attrs.srsName ? '' : edit.inherited(from, 'srsName'); let copy = fill(from); if (srs && !edit.inherited(x, 'srsName')) copy = copy.replace(/^<[^\s/>]+/, (m) => `${m} srsName="${docs.escape(srs)}"`); out.push({ at: x.start, del: doc.text.slice(x.start, x.end), ins: `<${x.name}>${copy}</${x.name}>` }); }
      return out;
    }
    /** Copies for those that borrow from an object whose shape is about to change or go. @param {any} doc @param {any} n */
    const lendNoMore = (doc, n) => { const e = shapeNode(doc, n); return e ? borrowersOf(doc, e).flatMap((x) => owned(doc, x)) : []; };

    // ---- arcs -------------------------------------------------------------------------------------------------------------------
    const ARC = /^(Arc|ArcString|Circle)$/;
    /** An object's arcs as short edges where they stand, and the same arcs in the others. @param {any} doc @param {any} c */
    function straighten(doc, c) {
      const n = edit.nodeOf(doc, c.id); const step = c.step === undefined || c.step === null ? STEP : Number(c.step); if (!(step >= 0.001 && step <= 1)) throw new Error(t('xplan.err.step'));
      const arcs = (/** @type {any} */ o) => { const s = shapeNode(doc, o); const out = []; const seen = new Set(); const walk = (/** @type {any} */ e) => { if (seen.has(e)) return; seen.add(e); if (edit.CURVED.test(e.local)) out.push(e); for (const x of e.children) walk(x); const from = edit.follow(doc, e); if (from) walk(from); }; if (s) walk(s); return out; };
      const mine = arcs(n); if (!mine.length) throw new Error(t('xplan.err.noarc')); const odd = mine.find((e) => !ARC.test(e.local)); if (odd) throw new Error(t('xplan.err.arc.kind', { name: odd.local }));
      const key = (/** @type {any} */ e) => { const p = spots(doc, e).map((/** @type {number[]} */ q) => q.map((v) => v.toFixed(2)).join(',')); const a = p.join(' '); const b = p.slice().reverse().join(' '); return a < b ? a : b; }; const wanted = new Set(mine.map(key)); const out = new Map();
      for (const o of doc.list) for (const e of arcs(o)) {
        if (out.has(e) || !wanted.has(key(e))) continue; const had = edit.points(doc, edit.runs(e)[0]); const line = lineOf(doc, e, step); const words = edit.words(line, had).map((w) => w.join(' ')).join(' ');
        // The segment keeps its place in the curve, so the rest of the shape stays as it is written.
        out.set(e, { at: e.start, del: doc.text.slice(e.start, e.end), ins: `<${doc.g}LineStringSegment><${doc.g}posList${e.attrs.srsDimension || edit.inherited(edit.runs(e)[0].list[0], 'srsDimension') ? ` srsDimension="${had.how.dim}"` : ''}>${words}</${doc.g}posList></${doc.g}LineStringSegment>` });
      }
      return Array.from(out.values());
    }

    // ---- divided, joined and cut ------------------------------------------------------------------------------------------------
    const polygons = (/** @type {any} */ g) => (!g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []); const size = (/** @type {any} */ p) => p.reduce((/** @type {number} */ s, /** @type {any} */ r, /** @type {number} */ i) => s + (i ? -1 : 1) * Math.abs(areaOf(r)), 0); const feature = (/** @type {any} */ g) => ({ type: 'Feature', properties: {}, geometry: g }); const both = (/** @type {any[]} */ list) => ({ type: 'FeatureCollection', features: list.map(feature) });
    /** An area that can be changed by its corners. @param {any} doc @param {any} id */
    function areaIn(doc, id) {
      const n = edit.nodeOf(doc, id); const e = shapeNode(doc, n); if (!names.isArea(n.local) || !e) throw new Error(t('xplan.err.noarea')); if (edit.degreesOf(doc)) throw new Error(t('xplan.err.degrees')); const g = geometryOf(doc, n); if (!/Polygon/.test(g ? g.type : '')) throw new Error(t('xplan.err.noarea')); const walk = [e]; const seen = new Set();
      while (walk.length) { const x = walk.pop(); if (seen.has(x)) continue; seen.add(x); if (edit.CURVED.test(x.local)) throw new Error(t('xplan.err.arc')); walk.push(...x.children); const from = edit.follow(doc, x); if (from) walk.push(from); }
      return { n, g };
    }
    /** Corners in whole millimetres, and on the file's own where they are the same; what falls together goes. @param {any} doc @param {any} g */
    const tidy = (doc, g) => edit.fit(edit.settle(doc, g));
    /**
     * The corners two shapes should share where one's edge meets the other's: put into the new shapes from the file's, and into the
     * file's straight edges from the new ones. @param {any} doc @param {any[]} made the new geometries, changed in place @param {Set<any>} own the objects that change anyway
     * @returns {any[]} splices of the neighbours
     */
    function meet(doc, made, own) {
      const rings = made.flatMap((g) => polygons(g).flat()); const fresh = rings.flat(); const [x0, y0, x1, y1] = [Math.min(...fresh.map((p) => p[0])), Math.min(...fresh.map((p) => p[1])), Math.max(...fresh.map((p) => p[0])), Math.max(...fresh.map((p) => p[1]))]; const inside = (/** @type {number[]} */ p) => p[0] >= x0 - 1 && p[0] <= x1 + 1 && p[1] >= y0 - 1 && p[1] <= y1 + 1;
      const others = doc.list.filter((/** @type {any} */ o) => !own.has(o) && shapeNode(doc, o)); const theirs = others.flatMap((/** @type {any} */ o) => (/Point/.test(shapeNode(doc, o).local) ? [] : spots(doc, shapeNode(doc, o)).filter(inside))); for (const r of rings) { planGeometry.insertOnEdges(r, theirs, ON); planGeometry.insertOnEdges(r, fresh, ON); }
      const corners = made.flatMap((g) => polygons(g).flat(2)); const out = [];
      for (const o of others) for (const run of edit.runs(shapeNode(doc, o))) { if (!/^(LinearRing|LineString|LineStringSegment)$/.test(run.owner.local)) continue; const line = edit.points(doc, run).list.map((/** @type {any} */ p) => p.xy.slice()); if (planGeometry.insertOnEdges(line, corners, ON)) out.push(...edit.writeRun(doc, run, line)); }
      return out;
    }
    /** An object once more with another shape and an id of its own, in its part of the plan; the labels drawn for the first stay its. @param {any} doc @param {any} n @param {any} g @param {string} id */
    function copyOf(doc, n, g, id) {
      const e = shapeNode(doc, n); const inner = []; const drop = (/** @type {any} */ x) => { const pad = docs.indentAt(doc.text, x.start); inner.push({ at: x.start - pad.length - n.start, del: doc.text.slice(x.start - pad.length, x.end), ins: '' }); }; const how = edit.howOf(doc, e);
      for (const x of n.children) { if (x === e.parent) inner.push({ at: e.start - n.start, del: doc.text.slice(e.start, e.end), ins: edit.geometryText(doc, g, how.how, how) }); else if (x.local === 'boundedBy' || (x.local === 'wirdDargestelltDurch' && target(x))) drop(x); else for (const y of docs.all(x)) if (docs.idOf(y)) { const tag = doc.text.slice(y.start, y.bare ? y.end : y.open); const at = /(\s(?:\w+:)?id=)(["'])[^"']*\2/.exec(tag); if (at) inner.push({ at: y.start - n.start + at.index, del: at[0], ins: `${at[1]}"${edit.newId()}"` }); } }
      const text = docs.splice(doc.text.slice(n.start, n.end), inner).text.replace(/^(<[^>]*?\s(?:\w+:)?id=)(["'])[^"']*\2/, (_all, /** @type {string} */ a) => `${a}"${id}"`);
      const parts = n.children.filter((/** @type {any} */ r) => names.isPartProp(r.local)).map((/** @type {any} */ r) => doc.byId.get(target(r))).filter(Boolean); return { body: text, parts };
    }
    /** The new objects written, each in its member and named by its part. @param {any} doc @param {any} n @param {Array<{id: string, g: any}>} list */
    function copies(doc, n, list) {
      if (!list.length) return []; const made = list.map((x) => Object.assign(copyOf(doc, n, x.g, x.id), x)); const out = []; const parts = new Set(made.flatMap((x) => x.parts));
      const down = names.contentProp(n.local, doc.version); for (const b of parts) out.push(edit.insert(doc, b, down, names.orderOf(b.local, doc.version), made.map((x) => `<${doc.x}${down}${edit.href(doc, x.id)}/>`))); const first = edit.member(doc, made[0].body); out.push(Object.assign(first, { ins: made.map((x) => edit.member(doc, x.body).ins).join('') })); return out;
    }
    const idsFor = (/** @type {any} */ doc, /** @type {any} */ c, /** @type {number} */ n) => Array.from({ length: n }, (_v, i) => { const id = c.as ? String(c.as) + (i ? '_' + (i + 1) : '') : edit.newId(); if (doc.byId.has(id) || !/^[A-Za-z_][\w.-]*$/.test(id)) throw new Error(t('xplan.err.id', { id })); return id; });
    const kept = (/** @type {any[]} */ parts) => parts.length === 1 ? { type: 'Polygon', coordinates: parts[0] } : { type: 'MultiPolygon', coordinates: parts };
    /** An object's new shape with what follows of it: its borrowers and neighbours. @param {any} doc @param {any} n @param {any} g @param {any[]} rest */
    const remade = (doc, n, g, rest) => edit.redraw(doc, n, g).concat(lendNoMore(doc, n), rest);
    /** Splices without two for one place, the first standing: a neighbour that borrows is written whole. @param {any[]} list */
    function once(list) {
      const meets = (/** @type {any} */ a, /** @type {any} */ b) => { const [p, q] = [a.at + a.del.length, b.at + b.del.length]; return a.del && b.del ? a.at < q && b.at < p : a.del ? b.at > a.at && b.at < p : b.del ? a.at > b.at && a.at < q : false; };
      const out = /** @type {any[]} */ ([]); for (const s of list) if (!out.some((o) => meets(o, s))) out.push(s); return out;
    }

    function split(/** @type {any} */ doc, /** @type {any} */ c) {
      const { n, g } = areaIn(doc, c.id); const line = edit.fit(edit.settle(doc, c.line)); if (line.type !== 'LineString') throw new Error(t('xplan.err.line')); const parts = clipShapes.cutAlong(turf(), g, line.coordinates).map((/** @type {any} */ p) => tidy(doc, p)); if (parts.length < 2) throw new Error(t('xplan.err.split'));
      parts.sort((/** @type {any} */ a, /** @type {any} */ b) => size(b.coordinates) - size(a.coordinates)); const near1 = meet(doc, parts, new Set([n])); const ids = idsFor(doc, c, parts.length - 1);
      return { ids, splices: once(remade(doc, n, parts[0], near1).concat(copies(doc, n, parts.slice(1).map((/** @type {any} */ p, /** @type {number} */ i) => ({ id: ids[i], g: p }))))) };
    }
    function cut(/** @type {any} */ doc, /** @type {any} */ c) {
      const { n, g } = areaIn(doc, c.id); const piece = tidy(doc, c.geometry); if (!/Polygon/.test(piece.type)) throw new Error(t('xplan.err.kind')); const T = turf(); const taken = T.intersect(both([g, piece])); if (!taken) throw new Error(t('xplan.err.cut.none')); const left = T.difference(both([g, piece])); if (!left) throw new Error(t('xplan.err.cut.all'));
      const made = [tidy(doc, left.geometry)].concat(c.keep ? [tidy(doc, taken.geometry)] : []); const near1 = meet(doc, made, new Set([n])); const ids = c.keep ? idsFor(doc, c, 1) : [];
      return { ids, splices: once(remade(doc, n, made[0], near1).concat(copies(doc, n, ids.map((id) => ({ id, g: made[1] }))))) };
    }
    function join(/** @type {any} */ doc, /** @type {any} */ c) {
      const list = Array.from(new Set((Array.isArray(c.ids) ? c.ids : []).map(String))).map((id) => areaIn(doc, id)); if (list.length < 2) throw new Error(t('xplan.err.join.two')); if (list.some((x) => x.n.local !== list[0].n.local)) throw new Error(t('xplan.err.join.class'));
      const before = list.reduce((s, x) => s + polygons(x.g).length, 0); const got = turf().union(both(list.map((x) => x.g))); const parts = polygons(got && got.geometry); if (!parts.length || parts.length > before - list.length + 1) throw new Error(t('xplan.err.join.apart')); const g = tidy(doc, kept(parts)); const rest = list.slice(1);
      const near1 = meet(doc, [g], new Set(list.map((x) => x.n))); const gone = rest.flatMap((x) => edit.remove(doc, { id: docs.idOf(x.n) }));
      return { ids: [], splices: once(gone.concat(remade(doc, list[0].n, g, rest.flatMap((x) => lendNoMore(doc, x.n)).concat(near1)))) };
    }
    return { split, join, cut, straighten, ready, geometryOf, owned, lendNoMore, borrowersOf, chords, once, STEP };
  });
})();
