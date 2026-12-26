// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Changes in a plan in XPlanGML, made as splices of the file's own text (data/xplan-doc, P-2792). `change(text, list)` makes them in
 * order and gives the new text, the splices that take them back and one line per change. The changes, by `do`:
 *
 * - `set` {id, name, value}: a property of the plan, an area or a text (data/xplan-names says which); null takes it away.
 * - `purpose` {id, codes}: what a use is for, in the form the version has.
 * - `height` {id, index, values}: a height of an object (index from 0; one more adds), null takes it away.
 * - `shape` {id, geometry}: the shape, in the file's own system as easting and northing. A corner that did not move keeps its digits.
 * - `corners` {moves}: corners moved in every object that has them, so that neighbours still meet: [[from, to], …].
 * - `add` {class, geometry, values, purpose, bereich}: a new area in the plan, with an id of its own.
 * - `text` {values, for}: a new written provision, for the areas named or for the whole plan. `link` {id, text, on}: a text for an area.
 * - `remove` {id}: an area or a text, with every reference to it and the labels that were only its.
 *
 * - `split`, `join`, `cut` and `straighten`: areas divided, joined and cut, and arcs as short edges (data/xplan-shapes; `ready` first).
 * - `whole` {id}: a map service's answer written as a plan file (data/xplan-whole); id is the file's own.
 *
 * What the app does not know in a file is never moved. A shape with arcs is not redrawn, for corners cannot say an arc; an arc whose end
 * moves keeps its form. An edge borrowed from another object is copied before it changes for one of them. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/xplan-edit', ['data/xplan-doc', 'data/xplan-names', 'io/importers/gml', 'data/xplan-words'], (docs, names, gml, said) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** Metres within which two corners are the same one: half of the millimetre the app writes. */
    const SAME = 0.0005;
    const CURVED = /^(Arc|ArcByBulge|ArcByCenterPoint|ArcString|ArcStringByBulge|Bezier|BSpline|Circle|CircleByCenterPoint|Clothoid|CubicSpline|Geodesic|GeodesicString|OffsetCurve)$/;
    const uuid = () => 'GML_' + (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16)));

    /** A file opened for change: its tree, version, prefixes and objects by id. @param {string} text @param {string} [crs] the system of a plan that has no shape yet to say it (EPSG:25832) */
    function open(text, crs = '') {
      const root = docs.scan(text); const version = docs.versionOf(root); const x = docs.prefixOf(root, /^http:\/\/www\.xplanung\.de\/xplangml\//); const g = docs.prefixOf(root, /^http:\/\/www\.opengis\.net\/gml\/3\.2$/);
      if (!version || x === null || g === null) throw new Error(t('xplan.err.root'));
      const list = docs.objects(root); const byId = new Map(list.filter((n) => docs.idOf(n)).map((n) => [docs.idOf(n), n]));
      return { text, root, version, crs, x, g, list, byId, link: docs.prefixOf(root, /^http:\/\/www\.w3\.org\/1999\/xlink$/) };
    }
    /** Whether the app changes plans of a version. @param {string} version */
    const edits = (version) => names.VERSIONS.includes(version);
    const own = (/** @type {any} */ doc, /** @type {any} */ n) => n.name === doc.x + n.local;
    const props = (/** @type {any} */ doc, /** @type {any} */ n, /** @type {string} */ name) => n.children.filter((/** @type {any} */ c) => c.local === name && own(doc, c));
    const nodeOf = (/** @type {any} */ doc, /** @type {any} */ id) => { const n = doc.byId.get(String(id)); if (!n) throw new Error(t('xplan.err.noobject', { id: String(id) })); return n; };

    // ---- values -----------------------------------------------------------------------------------------------------------------
    /** A value as the file writes it, or an error that says what was wrong. @param {any} p data/xplan-names propOf @param {string} name @param {any} value @param {string} version */
    function written(p, name, value, version) {
      const s = String(value).trim(); const bad = (/** @type {string} */ key, /** @type {any} */ more) => { throw new Error(t('xplan.err.' + key, Object.assign({ name, value: s }, more))); };
      if (p.sort === 'date') { const d = new Date(s + 'T00:00:00Z'); if (!/^\d{4}-\d\d-\d\d$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) bad('date'); return s; }
      if (p.sort === 'number' || p.sort === 'whole') {
        const n = s.replace(/[\s\u00a0]/g, '').replace(',', '.'); if (!/^\d+(\.\d+)?$/.test(n) || (p.sort === 'whole' && !/^\d+$/.test(n))) bad(p.sort);
        return n.replace(/^0+(?=\d)/, '');
      }
      if (p.sort === 'code') { if (!names.codesOf(p.list, version).includes(s)) bad('code', { version }); return s; }
      return docs.escape(s);
    }
    /** An element's tags round a value. @param {any} doc @param {string} name @param {string} value written @param {string} [uom] */
    const element = (doc, name, value, uom) => `<${doc.x}${name}${uom ? ` uom="${uom}"` : ''}>${value}</${doc.x}${name}>`;
    /** Where a new property goes: after the last of those that come before it, else first. @param {any} doc @param {any} n @param {string} name @param {string[]} order @returns {{at: number, pad: string}} */
    function placeFor(doc, n, name, order) {
      if (n.bare) throw new Error(t('xplan.err.root'));
      const mine = order.indexOf(name); let after = null;
      for (const c of n.children) if (c.name === doc.g + c.local || (own(doc, c) && order.indexOf(c.local) >= 0 && order.indexOf(c.local) <= mine)) after = c;
      const first = n.children[0]; const pad = first ? docs.indentAt(doc.text, first.start) : '';
      return { at: after ? after.end : n.open, pad };
    }
    const insert = (/** @type {any} */ doc, /** @type {any} */ n, /** @type {string} */ name, /** @type {string[]} */ order, /** @type {string[]} */ list) => { const p = placeFor(doc, n, name, order); return { at: p.at, del: '', ins: list.map((x) => p.pad + x).join('') }; };
    /** An element taken away with the line it stands on. @param {any} doc @param {any} n */
    function gone(doc, n) { const pad = docs.indentAt(doc.text, n.start); const from = n.start - pad.length; return { at: from, del: doc.text.slice(from, n.end), ins: '' }; }
    const orderFor = (/** @type {any} */ doc, /** @type {any} */ n) => names.orderOf(n.local, doc.version);

    function setValue(/** @type {any} */ doc, /** @type {any} */ c) {
      const n = nodeOf(doc, c.id); const p = names.propOf(n.local, c.name, doc.version); if (!p) throw new Error(t('xplan.err.prop', { name: String(c.name), cls: n.local, version: doc.version }));
      const had = props(doc, n, c.name); if (had.length > 1) throw new Error(t('xplan.err.several', { name: c.name }));
      if (c.value === null || c.value === undefined || String(c.value).trim() === '') { if (p.must) throw new Error(t('xplan.err.must', { name: c.name })); return had.map((/** @type {any} */ x) => gone(doc, x)); }
      const value = written(p, c.name, c.value, doc.version); const x = had[0];
      if (!x) return [insert(doc, n, c.name, orderFor(doc, n), [element(doc, c.name, value, p.uom)])];
      if (x.bare) return [{ at: x.start, del: doc.text.slice(x.start, x.end), ins: element(doc, c.name, value, p.uom) }];
      if (p.uom && x.attrs.uom && !sameUnit(x.attrs.uom, p.uom)) throw new Error(t('xplan.err.uom', { name: c.name, uom: x.attrs.uom }));
      const old = doc.text.slice(x.open, x.close); return old === value ? [] : [{ at: x.open, del: old, ins: value }];
    }
    /** Units that say the same: m2, m², qm and the like. @param {string} a @param {string} b */
    const sameUnit = (a, b) => { const u = (/** @type {string} */ s) => s.trim().toLowerCase().replace(/^.*[#:/]/, '').replace('²', '2').replace('³', '3').replace(/^qm$/, 'm2').replace(/^cbm$/, 'm3').replace(/^grad$/, 'deg'); return u(a) === u(b); };

    function setPurpose(/** @type {any} */ doc, /** @type {any} */ c) {
      const n = nodeOf(doc, c.id); const p = names.purposeOf(n.local, doc.version); if (!p) throw new Error(t('xplan.err.prop', { name: 'zweckbestimmung', cls: n.local, version: doc.version }));
      const codes = Array.from(new Set((c.codes || []).map(String))); for (const x of codes) written({ sort: 'code', list: p.list }, p.name, x, doc.version);
      const at = names.purposeProps(n.local, doc.version, codes); if (!at) throw new Error(t(names.manyPurposes(n.local, doc.version) ? 'xplan.err.room' : 'xplan.err.one', { name: p.name, version: doc.version }));
      const had = purposesOf(doc, n); const kept = new Set(); const out = []; const stay = new Set(at.map((x) => x.join()));
      // What is written where it should be stays as it is; in 4.0 each has a place of its own.
      for (const x of had) { const k = [x.el.local, x.code].join(); if (stay.has(k) && !kept.has(k)) kept.add(k); else out.push(gone(doc, x.el)); }
      const order = orderFor(doc, n); const fresh = at.filter((x) => !kept.has(x.join())); const put = []; for (const name of order.filter((k) => fresh.some((x) => x[0] === k))) put.push(insert(doc, n, name, order, fresh.filter((x) => x[0] === name).map((x) => element(doc, name, purposeText(doc, p, x[1])))));
      // What comes in stands before what goes at the same place.
      return put.concat(out);
    }
    /** What an area is for: each code with its element, from every property that may hold one. @param {any} doc @param {any} n @returns {Array<{el: any, code: string}>} */
    function purposesOf(doc, n) { const p = names.purposeOf(n.local, doc.version); return !p ? [] : p.all.flatMap((name) => props(doc, n, name)).map((/** @type {any} */ el) => { const v = p.wrap ? docs.child(el.children[0] || null, 'allgemein') : el; return { el, code: v ? docs.textOf(doc.text, v) : '' }; }); }
    const purposeText = (/** @type {any} */ doc, /** @type {any} */ p, /** @type {string} */ code) => (p.wrap ? element(doc, p.wrap, element(doc, 'allgemein', code)) : code);

    /** The parts of a height that the app writes. */
    const HEIGHT_PARTS = { h: { sort: 'number', uom: 'm' }, hMin: { sort: 'number', uom: 'm' }, hMax: { sort: 'number', uom: 'm' }, hZwingend: { sort: 'number', uom: 'm' }, bezugspunkt: { sort: 'code', list: 'top' }, hoehenbezug: { sort: 'code', list: 'from' } };
    function setHeight(/** @type {any} */ doc, /** @type {any} */ c) {
      const n = nodeOf(doc, c.id); if (!names.isArea(n.local)) throw new Error(t('xplan.err.prop', { name: 'hoehenangabe', cls: n.local, version: doc.version }));
      const had = props(doc, n, 'hoehenangabe'); const x = had[Number(c.index)]; if (!x && Number(c.index) !== had.length) throw new Error(t('xplan.err.noheight'));
      if (!c.values) return x ? [gone(doc, x)] : [];
      for (const k of Object.keys(c.values)) if (!HEIGHT_PARTS[/** @type {'h'} */ (k)]) throw new Error(t('xplan.err.prop', { name: k, cls: 'XP_Hoehenangabe', version: doc.version }));
      const box = x ? x.children[0] : null; if (x && !box) throw new Error(t('xplan.err.noheight')); const out = []; const fresh = [];
      if (!box && doc.version < '4.1' && !String(c.values.hoehenbezug || '').trim()) throw new Error(t('xplan.err.from'));
      for (const name of names.HEIGHT) {
        if (!Object.prototype.hasOwnProperty.call(c.values, name)) continue;
        const p = HEIGHT_PARTS[/** @type {'h'} */ (name)]; const v = c.values[name]; const old = box ? props(doc, box, name)[0] : null; const empty = v === null || v === undefined || String(v).trim() === '';
        // A height may lie below the zero of its system.
        const minus = !empty && /^\s*-/.test(String(v)) && p.sort === 'number'; const value = empty ? '' : (minus ? '-' : '') + written(p, name, minus ? String(v).replace('-', '') : v, doc.version);
        if (!box) { if (!empty) fresh.push(element(doc, name, value, /** @type {any} */ (p).uom)); continue; }
        if (old) out.push(empty ? gone(doc, old) : { at: old.start, del: doc.text.slice(old.start, old.end), ins: element(doc, name, value, /** @type {any} */ (p).uom) });
        else if (!empty) out.push(insert(doc, box, name, names.HEIGHT, [element(doc, name, value, /** @type {any} */ (p).uom)]));
      }
      if (!x) { if (!fresh.some((s) => /<[^>]*\bh(Min|Max|Zwingend)?[ >]/.test(s))) throw new Error(t('xplan.err.noheight')); out.push(insert(doc, n, 'hoehenangabe', orderFor(doc, n), [element(doc, 'hoehenangabe', element(doc, 'XP_Hoehenangabe', fresh.join('')))])); }
      return out;
    }

    // ---- shapes -----------------------------------------------------------------------------------------------------------------
    /** An attribute of an element or the nearest above it. @param {any} n @param {string} name @returns {string} */
    const inherited = (n, name) => { for (let e = n; e; e = e.parent) if (e.attrs[name]) return e.attrs[name]; return ''; };
    /** How positions are written under an element: whether northing comes first, and how many numbers each has. The first position may say otherwise than the name, as in the reader. @param {any} doc @param {any} n @param {number[]} first */
    function writing(doc, n, first) {
      const srs = inherited(n, 'srsName') || envelopeSrs(doc); const info = gml.srsInfo(srs); let swap = info.yx; const dim = Number(inherited(n, 'srsDimension')) || 2;
      if (first && first.length >= 2) { const [a, b] = first; const as = (/** @type {boolean} */ s) => (s ? gml.plausible(b, a, info.code) : gml.plausible(a, b, info.code)); if (!as(swap) && as(!swap)) swap = !swap; }
      return { srs, swap, dim, degrees: !!info.code && info.code >= 4000 && info.code < 5000 };
    }
    const envelopeSrs = (/** @type {any} */ doc) => { const b = docs.child(doc.root, 'boundedBy'); return (b && b.children[0] && b.children[0].attrs.srsName) || doc.crs || ''; };
    const digits = (/** @type {number} */ v, /** @type {boolean} */ degrees) => String(Number(v.toFixed(degrees ? 9 : 3)));
    const near = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.abs(a[0] - b[0]) <= SAME && Math.abs(a[1] - b[1]) <= SAME;
    /** The runs of positions under an element in the file's order: a posList, or a row of pos. @param {any} n @returns {Array<{list: any[], owner: any}>} */
    function runs(n) {
      const out = []; const walk = (/** @type {any} */ e) => {
        const list = e.children.filter((/** @type {any} */ c) => c.local === 'posList' || c.local === 'pos'); if (list.length) out.push({ list, owner: e });
        for (const c of e.children) if (!list.includes(c)) walk(c);
      };
      walk(n); return out;
    }
    const tokens = (/** @type {string} */ s) => s.trim().split(/\s+/).filter(Boolean);
    /** A run's positions with their digits: [{xy, words}]. @param {any} doc @param {any} run */
    function points(doc, run) {
      const all = run.list.flatMap((/** @type {any} */ e) => tokens(docs.textOf(doc.text, e))); const how = writing(doc, run.list[0], all.slice(0, 2).map(Number));
      const out = []; for (let i = 0; i + how.dim <= all.length; i += how.dim) { const words = all.slice(i, i + how.dim); const [a, b] = words.map(Number); out.push({ xy: how.swap ? [b, a] : [a, b], words }); }
      return { how, list: out };
    }
    /** New positions as words: a corner that is where one was keeps its digits, and its height; a new one gets the height of the nearest. */
    function words(/** @type {number[][]} */ line, /** @type {any} */ had) {
      return line.map((xy) => {
        const same = had.list.find((/** @type {any} */ p) => near(p.xy, xy)); if (same) return same.words;
        const w = [digits(xy[0], had.how.degrees), digits(xy[1], had.how.degrees)]; if (had.how.swap) w.reverse();
        if (had.how.dim > 2) { let best = had.list[0]; for (const p of had.list) if (Math.hypot(p.xy[0] - xy[0], p.xy[1] - xy[1]) < Math.hypot(best.xy[0] - xy[0], best.xy[1] - xy[1])) best = p; w.push(...(best ? best.words.slice(2) : ['0'])); }
        return w;
      });
    }
    /** A run written with new positions: in place with the white space it had when their number is the same. @param {any} doc @param {any} run @param {number[][]} line */
    function writeRun(doc, run, line) {
      const had = points(doc, run); const next = words(line, had);
      if (next.length === had.list.length) {
        const flat = next.flat(); let i = 0; const out = [];
        for (const e of run.list) { const old = doc.text.slice(e.open, e.close); const ins = old.replace(/[^\s]+/g, (/** @type {string} */ w) => (i < flat.length ? flat[i++] : w)); if (ins !== old) out.push({ at: e.open, del: old, ins }); }
        return out;
      }
      const first = run.list[0]; const last = run.list[run.list.length - 1];
      if (first.local === 'posList') return [{ at: first.open, del: doc.text.slice(first.open, first.close), ins: next.map((w) => w.join(' ')).join(' ') }];
      const pad = docs.indentAt(doc.text, first.start); return [{ at: first.start, del: doc.text.slice(first.start, last.end), ins: next.map((w) => `<${first.name}>${w.join(' ')}</${first.name}>`).join(pad) }];
    }
    /** Every element of the file by its id, reckoned once. @param {any} doc @returns {Map<string, any>} */
    function elements(doc) { if (!doc.every) { doc.every = new Map(); for (const e of docs.all(doc.root)) { const id = docs.idOf(e); if (id && !doc.every.has(id)) doc.every.set(id, e); } } return doc.every; }
    /** The element a member borrows; null when it borrows none. A file made to follow without end stops. @param {any} doc @param {any} x */
    function follow(doc, x) { const from = x.children.length ? null : elements(doc).get(target(x)); if (from && (doc.followed = (doc.followed || 0) + 1) > 200000) throw new Error(t('xplan.err.shape')); return from || null; }
    /** The runs of a shape with those of the edges it borrows. @param {any} doc @param {any} node @param {number} deep @returns {any[]} */
    function allRuns(doc, node, deep = 0) { const out = runs(node); if (deep < 12) for (const x of docs.all(node)) { const from = follow(doc, x); if (from) out.push(...allRuns(doc, from, deep + 1)); } return out; }
    /** How a shape's positions are written, with the corners it has. @param {any} doc @param {any} node @returns {{how: any, list: any[]}} */
    function howOf(doc, node) { const all = allRuns(doc, node).map((r) => points(doc, r)); const how = all[0] ? all[0].how : writing(doc, node, []); return { how: Object.assign({}, how, { srs: node.attrs.srsName || how.srs }), list: all.filter((x) => x.how.dim === how.dim && x.how.swap === how.swap).flatMap((x) => x.list) }; }
    const degreesOf = (/** @type {any} */ doc) => { const { code } = crsOf(doc); return code >= 4000 && code < 5000; };
    /** The lines of a geometry in GML's order: for each area its edge and its holes. @param {any} g GeoJSON @returns {number[][][]} */
    const linesOf = (g) => (g.type === 'Point' ? [[g.coordinates]] : g.type === 'MultiPoint' ? g.coordinates.map((/** @type {any} */ p) => [p]) : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' || g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : []);
    const areaOf = (/** @type {number[][]} */ ring) => { let a = 0; for (let i = 0; i < ring.length - 1; i++) a += (ring[i][0] - ring[0][0]) * (ring[i + 1][1] - ring[0][1]) - (ring[i + 1][0] - ring[0][0]) * (ring[i][1] - ring[0][1]); return a / 2; };
    /** A geometry fit to be written: numbers only, closed rings of at least three corners with an area. @param {any} g */
    function fit(g) {
      const line = (/** @type {any} */ l, /** @type {boolean} */ ring) => {
        if (!Array.isArray(l) || l.some((p) => !Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) throw new Error(t('xplan.err.shape'));
        const out = l.map((p) => [Number(p[0]), Number(p[1])]).filter((p, i, a) => !i || !near(p, a[i - 1])); if (!ring) { if (out.length < 2) throw new Error(t('xplan.err.shape')); return out; }
        if (out.length && !near(out[0], out[out.length - 1])) out.push(out[0].slice()); else if (out.length) out[out.length - 1] = out[0].slice();
        if (out.length < 4 || Math.abs(areaOf(out)) < 0.01) throw new Error(t('xplan.err.shape')); return out;
      };
      const c = g && g.coordinates;
      if (g && g.type === 'Polygon' && c.length) return { type: g.type, coordinates: c.map((/** @type {any} */ r) => line(r, true)) };
      if (g && g.type === 'MultiPolygon' && c.length) return c.length === 1 ? fit({ type: 'Polygon', coordinates: c[0] }) : { type: g.type, coordinates: c.map((/** @type {any} */ p) => p.map((/** @type {any} */ r) => line(r, true))) };
      if (g && g.type === 'LineString') return { type: g.type, coordinates: line(c, false) };
      if (g && g.type === 'MultiLineString' && c.length) return c.length === 1 ? fit({ type: 'LineString', coordinates: c[0] }) : { type: g.type, coordinates: c.map((/** @type {any} */ l) => line(l, false)) };
      if (g && g.type === 'Point' && Number.isFinite(c[0]) && Number.isFinite(c[1])) return { type: g.type, coordinates: [Number(c[0]), Number(c[1])] };
      throw new Error(t('xplan.err.shape'));
    }
    /** A whole geometry in GML, for a new object or one whose parts changed: an outer edge counter-clockwise, holes clockwise. @param {any} doc @param {any} g @param {any} how @param {any} had */
    function geometryText(doc, g, how, had = { how, list: [] }) {
      const G = doc.g; const attrs = () => ` ${G || 'gml:'}id="${uuid()}"${how.srs ? ` srsName="${docs.escape(how.srs)}"` : ''}${how.dim > 2 ? ` srsDimension="${how.dim}"` : ''}`; const list = (/** @type {any} */ l) => words(l, had).map((w) => w.join(' ')).join(' ');
      const turned = (/** @type {any} */ r, /** @type {boolean} */ outer) => ((areaOf(r) > 0) === outer ? r : r.slice().reverse());
      const poly = (/** @type {any} */ p) => `<${G}Polygon${attrs()}>${p.map((/** @type {any} */ r, /** @type {number} */ i) => { const tag = i ? 'interior' : 'exterior'; return `<${G}${tag}><${G}LinearRing><${G}posList>${list(turned(r, !i))}</${G}posList></${G}LinearRing></${G}${tag}>`; }).join('')}</${G}Polygon>`;
      const line = (/** @type {any} */ l) => `<${G}LineString${attrs()}><${G}posList>${list(l)}</${G}posList></${G}LineString>`;
      if (g.type === 'Polygon') return poly(g.coordinates);
      if (g.type === 'MultiPolygon') return `<${G}MultiSurface${attrs()}>${g.coordinates.map((/** @type {any} */ p) => `<${G}surfaceMember>${poly(p)}</${G}surfaceMember>`).join('')}</${G}MultiSurface>`;
      if (g.type === 'LineString') return line(g.coordinates);
      if (g.type === 'MultiLineString') return `<${G}MultiCurve${attrs()}>${g.coordinates.map((/** @type {any} */ l) => `<${G}curveMember>${line(l)}</${G}curveMember>`).join('')}</${G}MultiCurve>`;
      return `<${G}Point${attrs()}><${G}pos>${list([g.coordinates])}</${G}pos></${G}Point>`;
    }
    const SHAPED = ['position', 'raeumlicherGeltungsbereich', 'geltungsbereich'];
    const shapeNode = (/** @type {any} */ doc, /** @type {any} */ n) => { for (const k of SHAPED) { const p = props(doc, n, k)[0]; if (p && p.children[0]) return p.children[0]; } return null; };
    /** Whether an object's shape has arcs, which corners cannot say. @param {any} node */
    const curved = (node) => { for (const e of docs.all(node)) if (CURVED.test(e.local)) return true; return false; };
    /** Whether an object's shape borrows an edge from another object (xlink:href), as a surface built of shared curves does, or turns one: its corners do not stand in the order of the edge. @param {any} node */
    const borrowed = (node) => { for (const e of docs.all(node)) if (e.attrs.orientation === '-' || Object.keys(e.attrs).some((a) => /(^|:)href$/.test(a))) return true; return false; };
    function shapeOf(/** @type {any} */ doc, /** @type {any} */ n, /** @type {any} */ given) {
      const node = shapeNode(doc, n); if (!node) throw new Error(t('xplan.err.noshape')); if (curved(node)) throw new Error(t('xplan.err.arc'));
      const g = fit(given); const had = runs(node); const lines = linesOf(g); const kind = (/** @type {string} */ s) => (/Polygon/.test(s) || /Surface/.test(s) ? 'area' : /Point/.test(s) ? 'point' : 'line'); if (kind(g.type) !== kind(node.local)) throw new Error(t('xplan.err.kind'));
      const simple = !borrowed(node) && had.every((r) => /^(LinearRing|LineString|LineStringSegment|Point)$/.test(r.owner.local)) && had.length === lines.length && ringsAlike(doc, node, g);
      if (simple) return had.flatMap((r, i) => writeRun(doc, r, lines[i])).concat(envelope(doc, n, g));
      const all = howOf(doc, node);
      return [{ at: node.start, del: doc.text.slice(node.start, node.end), ins: geometryText(doc, g, all.how, all) }].concat(envelope(doc, n, g));
    }
    /** Whether a geometry has as many areas as the element, each with as many holes, and one straight ring each. @param {any} doc @param {any} node @param {any} g */
    function ringsAlike(doc, node, g) {
      const polys = []; for (const e of docs.all(node)) if (/^(Polygon|PolygonPatch)$/.test(e.local)) polys.push(e.children.filter((/** @type {any} */ c) => /^(exterior|interior)$/.test(c.local)).length);
      const want = g.type === 'Polygon' ? [g.coordinates.length] : g.type === 'MultiPolygon' ? g.coordinates.map((/** @type {any} */ p) => p.length) : []; return polys.length === want.length && polys.every((n, i) => n === want[i]);
    }
    /** The boxes the file gives: the object's own written anew, the plan's and the file's widened when the shape reaches outside. @param {any} doc @param {any} n @param {any} g */
    function envelope(doc, n, g) {
      const pts = linesOf(g).flat(); const box = [0, 1].map((i) => [Math.min(...pts.map((p) => p[i])), Math.max(...pts.map((p) => p[i]))]); const out = [];
      const targets = new Set([n, doc.root].concat(doc.list.filter((/** @type {any} */ x) => names.isPlan(x.local) && x === n)));
      for (const e of targets) {
        const b = docs.child(e, 'boundedBy'); const env = b && b.children[0]; if (!env) continue; const lo = docs.child(env, 'lowerCorner'); const hi = docs.child(env, 'upperCorner'); if (!lo || !hi) continue;
        const at = [lo, hi].map((c) => { const w = tokens(docs.textOf(doc.text, c)); const how = writing(doc, c, w.slice(0, 2).map(Number)); const [a, b2] = w.map(Number); return { c, w, how, xy: how.swap ? [b2, a] : [a, b2] }; });
        const next = [0, 1].map((side) => [0, 1].map((i) => (e === n ? box[i][side] : side ? Math.max(box[i][1], at[1].xy[i]) : Math.min(box[i][0], at[0].xy[i]))));
        at.forEach((x, side) => { if (near(x.xy, next[side])) return; const w = [digits(next[side][0], x.how.degrees), digits(next[side][1], x.how.degrees)]; if (x.how.swap) w.reverse(); out.push({ at: x.c.open, del: doc.text.slice(x.c.open, x.c.close), ins: w.concat(x.w.slice(2)).join(' ') }); });
      }
      return out;
    }
    /** An arc whose ends moved keeps its form: the point between turns and grows with them. Only arcs given by three points. @param {string} kind @param {number[][]} had @param {number[][]} next changed in place */
    function bend(kind, had, next) {
      if (!/^(Arc|ArcString)$/.test(kind)) throw new Error(t('xplan.err.arc.kind', { name: kind }));
      for (let i = 0; i + 2 < had.length; i += 2) { const [a, m, b] = [had[i], had[i + 1], had[i + 2]]; const [p, q, r] = [next[i], next[i + 1], next[i + 2]]; if (!near(m, q) || (near(a, p) && near(b, r))) continue; const [dx, dy] = [b[0] - a[0], b[1] - a[1]]; const l = dx * dx + dy * dy; if (!l) throw new Error(t('xplan.err.shape')); const [u, v] = [((m[0] - a[0]) * dx + (m[1] - a[1]) * dy) / l, ((m[1] - a[1]) * dx - (m[0] - a[0]) * dy) / l]; const [ex, ey] = [r[0] - p[0], r[1] - p[1]]; next[i + 1] = [p[0] + u * ex - v * ey, p[1] + u * ey + v * ex]; }
    }
    /** Corners moved wherever they stand: in the areas, the lines and points, the plan's edge and its parts'. @param {any} doc @param {any} c */
    function moveCorners(doc, c) {
      const moves = (c.moves || []).filter((/** @type {any} */ m) => Array.isArray(m) && m.length === 2 && m.flat().every(Number.isFinite)); if (!moves.length) throw new Error(t('xplan.err.shape')); const out = []; let hit = 0;
      for (const n of doc.list) {
        const node = shapeNode(doc, n); if (!node) continue; let touched = false; const lines = [];
        for (const r of runs(node)) { let here = false; const had = points(doc, r).list.map((/** @type {any} */ p) => p.xy); const next = had.map((/** @type {any} */ p) => { const m = moves.find((/** @type {any} */ x) => near(x[0], p)); if (m) { touched = true; here = true; return m[1].slice(); } return p; }); if (here && CURVED.test(r.owner.local)) bend(r.owner.local, had, next); lines.push([r, next]); }
        if (!touched) continue; hit++;
        for (const [r, next] of lines) out.push(...writeRun(doc, r, next));
        out.push(...envelope(doc, n, { type: 'MultiLineString', coordinates: lines.map((x) => x[1]) }).filter((s) => !out.some((o) => o.at === s.at)));
      }
      if (!hit) throw new Error(t('xplan.err.nocorner')); return out;
    }
    /** The edge of a plan that has none: the first thing drawn in a new one, with the box of the file. @param {any} doc @param {any} n @param {any} given */
    function firstEdge(doc, n, given) {
      const g = fit(given); if (!/Polygon/.test(g.type)) throw new Error(t('xplan.err.kind')); const how = writing(doc, n, []); if (!how.srs) throw new Error(t('xplan.err.crs')); const out = [insert(doc, n, 'raeumlicherGeltungsbereich', orderFor(doc, n), [element(doc, 'raeumlicherGeltungsbereich', geometryText(doc, g, how))])];
      if (docs.child(doc.root, 'boundedBy')) return out.concat(envelope(doc, { children: [] }, g)); const pts = linesOf(g).flat(); const corner = (/** @type {string} */ name, /** @type {(...x: number[]) => number} */ pick) => { const w = [0, 1].map((i) => digits(pick(...pts.map((/** @type {any} */ p) => p[i])), how.degrees)); if (how.swap) w.reverse(); return `<${doc.g}${name}>${w.join(' ')}</${doc.g}${name}>`; };
      const first = doc.root.children[0]; return out.concat({ at: doc.root.open, del: '', ins: `${docs.indentAt(doc.text, first.start)}<${doc.g}boundedBy><${doc.g}Envelope srsName="${docs.escape(how.srs)}">${corner('lowerCorner', Math.min)}${corner('upperCorner', Math.max)}</${doc.g}Envelope></${doc.g}boundedBy>` });
    }
    /** A shape, and with the plan's own edge that of the parts that had the same. @param {any} doc @param {any} c */
    function setShape(doc, c) {
      const n = nodeOf(doc, c.id); if (names.isPlan(n.local) && !shapeNode(doc, n)) return firstEdge(doc, n, c.geometry); const out = shapeOf(doc, n, c.geometry); if (!names.isPlan(n.local)) return out; const spots = (/** @type {any} */ x) => { const s = shapeNode(doc, x); return s ? runs(s).flatMap((r) => points(doc, r).list.map((/** @type {any} */ p) => p.xy)) : []; };
      const was = spots(n); for (const b of doc.list) if (/_Bereich$/.test(b.local)) { const its = spots(b); if (its.length === was.length && its.length && its.every((/** @type {any} */ p) => was.some((/** @type {any} */ q) => near(p, q)))) for (const s of shapeOf(doc, b, c.geometry)) if (!out.some((/** @type {any} */ o) => o.at === s.at)) out.push(s); }
      return out;
    }

    /** The system the plan's shapes are in, by the plan's own or the file's first. @param {any} doc @returns {{code: number, srs: string}} */
    function crsOf(doc) { const n = doc.list.find((/** @type {any} */ x) => names.isPlan(x.local) && shapeNode(doc, x)) || doc.list.find((/** @type {any} */ x) => shapeNode(doc, x)); const run = n ? runs(shapeNode(doc, n))[0] : null; const srs = run ? points(doc, run).how.srs : envelopeSrs(doc); return { code: gml.srsInfo(srs).code || 0, srs }; }
    /** How far, in metres, a corner of the map may lie from the file's and still be the same: the way there and back through another system. */
    const MAP = 0.02;
    /** A geometry from the map with its corners put on those the file has where they are the same; the others in whole millimetres. @param {any} doc @param {any} g GeoJSON in the file's system */
    function settle(doc, g) {
      const deg = crsOf(doc).code >= 4000 && crsOf(doc).code < 5000; const reach = deg ? MAP / 100000 : MAP; const cells = new Map(); const key = (/** @type {number} */ x, /** @type {number} */ y) => Math.round(x / reach) + '/' + Math.round(y / reach);
      for (const n of doc.list) { const node = shapeNode(doc, n); if (node) for (const r of runs(node)) for (const p of points(doc, r).list) { const k = key(p.xy[0], p.xy[1]); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p.xy); } }
      const one = (/** @type {number[]} */ c) => { let best = null; let d = reach; for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) for (const q of cells.get(key(c[0] + dx * reach, c[1] + dy * reach)) || []) { const e = Math.hypot(q[0] - c[0], q[1] - c[1]); if (e < d || (!best && e <= d)) { best = q; d = e; } } return best ? best.slice() : [Number(c[0].toFixed(deg ? 9 : 3)), Number(c[1].toFixed(deg ? 9 : 3))]; };
      const walk = (/** @type {any} */ c) => (typeof c[0] === 'number' ? one(c) : c.map(walk)); return { type: g.type, coordinates: walk(g.coordinates) };
    }

    // ---- objects that come and go -----------------------------------------------------------------------------------------------
    /** A reference's attribute, with xlink declared where the root does not. @param {any} doc @param {string} id */
    const href = (doc, id) => (doc.link === null ? ` xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#${id}"` : ` ${doc.link}href="#${id}"`);
    /** The part of the plan a new object belongs to. @param {any} doc @param {any} given */
    function partOf(doc, given) {
      const parts = doc.list.filter((/** @type {any} */ n) => /^(BP|FP)_Bereich$/.test(n.local)); const n = given ? parts.find((/** @type {any} */ p) => docs.idOf(p) === String(given)) : parts.length === 1 ? parts[0] : null;
      if (!n) throw new Error(t(parts.length ? 'xplan.err.bereich' : 'xplan.err.nobereich', { list: parts.map((/** @type {any} */ p) => docs.idOf(p)).join(', ') })); return n;
    }
    /** A new object after the last one, in the same sort of member. @param {any} doc @param {string} body */
    function member(doc, body) {
      const last = doc.list[doc.list.length - 1]; const m = last.parent; const each = m.children.length === 1 && !/Members$|Objects$/.test(m.local); const at = each ? m : last; const pad = docs.indentAt(doc.text, at.start); const inner = pad ? docs.indentAt(doc.text, last.start) : '';
      return { at: at.end, del: '', ins: each ? `${pad}<${m.name}>${inner}${body}${pad}</${m.name}>` : pad + body };
    }
    function addArea(/** @type {any} */ doc, /** @type {any} */ c) {
      const cls = String(c.class || ''); const { version } = doc; if (!ADDABLE.includes(cls) || names.absent(cls, version)) throw new Error(t('xplan.err.class', { name: cls, version }));
      const plan = doc.list.find((/** @type {any} */ n) => names.isPlan(n.local)); if (!plan || plan.local.slice(0, 2) !== cls.slice(0, 2)) throw new Error(t('xplan.err.class', { name: cls, version }));
      const part = partOf(doc, c.bereich); const id = c.id ? String(c.id) : uuid(); if (doc.byId.has(id) || !/^[A-Za-z_][\w.-]*$/.test(id)) throw new Error(t('xplan.err.id', { id })); const g = fit(c.geometry); if (!/Polygon/.test(g.type)) throw new Error(t('xplan.err.kind'));
      const model = shapeNode(doc, plan) || shapeNode(doc, doc.list.find((/** @type {any} */ n) => shapeNode(doc, n)) || plan); if (!model) throw new Error(t('xplan.err.noedge'));
      const run = runs(model)[0]; const how = run ? points(doc, run).how : writing(doc, model, []); const values = Object.assign({ rechtscharakter: '1000' }, version >= '6' && /^FP_/.test(cls) ? { rechtscharakter: '3000' } : {}, c.values || {}); const order = names.orderOf(cls, version);
      const [up, down] = [names.partProp(cls, version), names.contentProp(cls, version)]; const made = new Map([[up, [`<${doc.x}${up}${href(doc, docs.idOf(part))}/>`]], ['position', [element(doc, 'position', geometryText(doc, g, Object.assign({}, how, { srs: model.attrs.srsName || how.srs, dim: 2 })))]], ['flaechenschluss', [element(doc, 'flaechenschluss', String(c.covers === undefined ? cls !== 'BP_UeberbaubareGrundstuecksFlaeche' : !!c.covers))]]]);
      for (const [k, v] of Object.entries(values)) { if (v === null || v === undefined || String(v).trim() === '') continue; const p = names.propOf(cls, k, version); if (!p) throw new Error(t('xplan.err.prop', { name: k, cls, version })); made.set(k, [element(doc, k, written(p, k, v, version), p.uom)]); }
      const pu = names.purposeOf(cls, version); const codes = (c.purpose || []).map(String); if (codes.length) { if (!pu) throw new Error(t('xplan.err.prop', { name: 'zweckbestimmung', cls, version })); const at = names.purposeProps(cls, version, codes); if (!at) throw new Error(t(names.manyPurposes(cls, version) ? 'xplan.err.room' : 'xplan.err.one', { name: pu.name, version })); for (const [name, x] of at) made.set(name, (made.get(name) || []).concat(element(doc, name, purposeText(doc, pu, written({ sort: 'code', list: pu.list }, pu.name, x, version))))); }
      const last = doc.list[doc.list.length - 1]; const pad = last.children[0] ? docs.indentAt(doc.text, last.children[0].start) : ''; const close = pad ? docs.indentAt(doc.text, last.start) : '';
      const body = `<${doc.x}${cls} ${doc.g || 'gml:'}id="${id}">${order.flatMap((k) => made.get(k) || []).map((s) => pad + s).join('')}${close}</${doc.x}${cls}>`;
      return { id, splices: [insert(doc, part, down, names.orderOf(part.local, version), [`<${doc.x}${down}${href(doc, id)}/>`]), member(doc, body)].concat(envelope(doc, { children: [] }, g)) };
    }
    /** The areas the app makes new. */
    const ADDABLE = ['BP_BaugebietsTeilFlaeche', 'BP_UeberbaubareGrundstuecksFlaeche', 'BP_GruenFlaeche', 'BP_GemeinbedarfsFlaeche', 'BP_StrassenVerkehrsFlaeche', 'BP_WaldFlaeche', 'BP_LandwirtschaftsFlaeche', 'FP_BebauungsFlaeche', 'FP_Gruen', 'FP_Gemeinbedarf', 'FP_WaldFlaeche', 'FP_LandwirtschaftsFlaeche', 'FP_Landwirtschaft'];
    function addText(/** @type {any} */ doc, /** @type {any} */ c) {
      const plan = doc.list.find((/** @type {any} */ n) => names.isPlan(n.local)); if (!plan) throw new Error(t('xplan.err.root')); const cls = names.textClass(plan.local, doc.version); const id = c.id ? String(c.id) : uuid(); if (doc.byId.has(id) || !/^[A-Za-z_][\w.-]*$/.test(id)) throw new Error(t('xplan.err.id', { id }));
      const values = Object.assign(names.propOf(cls, 'rechtscharakter', doc.version) ? { rechtscharakter: doc.version >= '6' && plan.local[0] === 'F' ? '3000' : '1000' } : {}, c.values || {}); if (!String(values.text || '').trim()) throw new Error(t('xplan.err.notext'));
      const made = names.orderOf(cls, doc.version).filter((k) => values[k] !== undefined && values[k] !== null && String(values[k]).trim() !== '').map((k) => { const p = names.propOf(cls, k, doc.version); if (!p) throw new Error(t('xplan.err.prop', { name: k, cls, version: doc.version })); return element(doc, k, written(p, k, values[k], doc.version)); });
      const last = doc.list[doc.list.length - 1]; const pad = last.children[0] ? docs.indentAt(doc.text, last.children[0].start) : ''; const close = pad ? docs.indentAt(doc.text, last.start) : '';
      const areas = (c.for || []).map((/** @type {any} */ a) => nodeOf(doc, a)); const to = areas.length ? areas.map((/** @type {any} */ a) => insert(doc, a, 'refTextInhalt', orderFor(doc, a), [`<${doc.x}refTextInhalt${href(doc, id)}/>`])) : [insert(doc, plan, 'texte', orderFor(doc, plan), [`<${doc.x}texte${href(doc, id)}/>`])];
      return { id, splices: to.concat(member(doc, `<${doc.x}${cls} ${doc.g || 'gml:'}id="${id}">${made.map((s) => pad + s).join('')}${close}</${doc.x}${cls}>`)) };
    }
    const target = (/** @type {any} */ e) => { for (const [a, v] of Object.entries(e.attrs)) if (/(^|:)href$/.test(a) && /^#/.test(String(v))) return String(v).slice(1); return ''; };
    function linkText(/** @type {any} */ doc, /** @type {any} */ c) {
      const n = nodeOf(doc, c.id); const x = nodeOf(doc, c.text); if (!names.isText(x.local) || !names.isArea(n.local)) throw new Error(t('xplan.err.link')); const had = props(doc, n, 'refTextInhalt').filter((/** @type {any} */ r) => target(r) === String(c.text));
      if (c.on === false) return had.map((/** @type {any} */ r) => gone(doc, r)); return had.length ? [] : [insert(doc, n, 'refTextInhalt', orderFor(doc, n), [`<${doc.x}refTextInhalt${href(doc, String(c.text))}/>`])];
    }
    function remove(/** @type {any} */ doc, /** @type {any} */ c) {
      const n = nodeOf(doc, c.id); if (!names.isArea(n.local) && !names.isText(n.local)) throw new Error(t('xplan.err.remove', { cls: n.local })); const away = new Set([String(c.id)]);
      // A label drawn for this object alone goes with it.
      for (const p of doc.list) if (/^XP_(PPO|PTO|LPO|LTO|FPO|PraesentationsObjekt|Nutzungsschablone|AbstraktesPraesentationsobjekt)$/.test(p.local)) { const of = props(doc, p, 'dientZurDarstellungVon'); if (of.length && of.every((/** @type {any} */ r) => target(r) === String(c.id))) away.add(docs.idOf(p)); }
      const out = []; for (const o of doc.list) { if (away.has(docs.idOf(o))) { const m = o.parent; out.push(gone(doc, m.children.length === 1 && !/Members$|Objects$/.test(m.local) ? m : o)); continue; } for (const r of o.children) if (target(r) && away.has(target(r))) out.push(gone(doc, r)); }
      return out;
    }

    const shapes = () => D.require('data/xplan-shapes');
    /** A shape changed or an object gone: those that borrow an edge of it get their own first. */
    const lent = (/** @type {any} */ fn) => (/** @type {any} */ doc, /** @type {any} */ c) => { const out = fn(doc, c); return shapes().once(out.concat(shapes().lendNoMore(doc, nodeOf(doc, c.id)))); };
    /** Loads what some of the changes need (Turf), before `change`. @param {any[]} changes */
    const ready = (changes) => shapes().ready(changes);
    const MADE = { add: addArea, text: addText, split: (/** @type {any} */ doc, /** @type {any} */ c) => shapes().split(doc, c), join: (/** @type {any} */ doc, /** @type {any} */ c) => shapes().join(doc, c), cut: (/** @type {any} */ doc, /** @type {any} */ c) => shapes().cut(doc, c) };
    const DO = { set: setValue, purpose: setPurpose, height: setHeight, shape: lent(setShape), corners: moveCorners, link: linkText, remove: lent(remove), straighten: (/** @type {any} */ doc, /** @type {any} */ c) => shapes().straighten(doc, c), whole: (/** @type {any} */ doc, /** @type {any} */ c) => D.require('data/xplan-whole').whole(doc, c) };
    /**
     * Make changes in order. `back` takes them back, one set of splices per change, the last first; `ids` are those of what was added.
     * @param {string} text @param {any[]} changes @param {string} [crs] as in `open` @returns {{text: string, back: any[][], ids: string[]}}
     */
    function change(text, changes, crs = '') {
      let now = text; const back = []; const ids = [];
      for (const c of changes) {
        const doc = open(now, crs); if (!edits(doc.version)) throw new Error(t('xplan.err.version', { version: doc.version, versions: names.VERSIONS[0] + '–' + names.VERSIONS[names.VERSIONS.length - 1] }));
        const kind = String((c && c.do) || ''); let splices;
        const make = Object.prototype.hasOwnProperty.call(MADE, kind) ? MADE[/** @type {'add'} */ (kind)] : null;
        if (make) { const made = /** @type {any} */ (make(doc, c)); ids.push(...(made.ids || [made.id])); splices = made.splices; }
        else { const fn = DO[/** @type {'set'} */ (kind)]; if (!fn) throw new Error(t('xplan.err.do', { name: kind || '–', list: Object.keys(DO).concat(Object.keys(MADE)).join(', ') })); splices = fn(doc, c); }
        if (!splices.length) continue; const r = docs.splice(now, splices); now = r.text; back.unshift(r.back);
      }
      return { text: now, back, ids };
    }
    /** Splices made, set after set. @param {string} text @param {any[][]} sets @returns {{text: string, back: any[][]}} */
    function patch(text, sets) { let now = text; const back = []; for (const s of sets) { const r = docs.splice(now, s); now = r.text; back.unshift(r.back); } return { text: now, back }; }

    /** A property as it can be read in a list: its words, the object it points to, or how many corners it has. @param {any} doc @param {any} p */
    function shown(doc, p) { const at = target(p); if (at) { const there = doc.byId.get(at); return there ? (names.isText(there.local) ? 'Textabschnitt' : said.classWord(there.local)) : at; }
      // A ring that ends where it began has that corner once.
      const n = runs(p).reduce((s, r) => { const l = points(doc, r).list; return s + l.length - (l.length > 2 && near(l[0].xy, l[l.length - 1].xy) ? 1 : 0); }, 0); if (n) return t('xplan.diff.shape', { n }); const s = docs.unescape(doc.text.slice(p.open, p.close).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(); return s.length > 200 ? s.slice(0, 200) + '…' : s; }
    /**
     * What differs between two texts of a plan, object by object: {id, cls, what: added, removed or changed, props: [{name, from, to}]}.
     * @param {string} before @param {string} after
     */
    function compare(before, after) {
      if (before === after) return []; const a = open(before); const b = open(after); const out = a.root.local === b.root.local ? [] : [{ id: '', cls: b.root.local, what: 'whole', props: /** @type {any[]} */ ([]) }]; const raw = (/** @type {any} */ doc, /** @type {any} */ n) => doc.text.slice(n.start, n.end);
      for (const [id, n] of a.byId) if (!b.byId.has(id)) out.push({ id, cls: n.local, what: 'removed', props: [] });
      for (const [id, n] of b.byId) {
        const was = a.byId.get(id); if (!was) { out.push({ id, cls: n.local, what: 'added', props: [] }); continue; } if (raw(a, was) === raw(b, n)) continue;
        const list = []; for (const name of new Set(was.children.concat(n.children).map((/** @type {any} */ c) => c.name))) {
          const x = was.children.filter((/** @type {any} */ c) => c.name === name); const y = n.children.filter((/** @type {any} */ c) => c.name === name); if (x.map((/** @type {any} */ c) => raw(a, c)).join() === y.map((/** @type {any} */ c) => raw(b, c)).join() || /(^|:)boundedBy$/.test(name)) continue;
          const rest = (/** @type {any[]} */ p, /** @type {any} */ dp, /** @type {any[]} */ q, /** @type {any} */ dq) => p.filter((c) => !q.some((d) => raw(dp, c) === raw(dq, d))).map((c) => shown(dp, c)).join('; '); list.push({ name: name.slice(name.indexOf(':') + 1), from: rest(x, a, y, b), to: rest(y, b, x, a) });
        }
        out.push({ id, cls: n.local, what: 'changed', props: list });
      }
      return out;
    }
    return { newId: uuid, crsOf, settle, open, edits, change, patch, compare, ADDABLE, purposesOf, curved, borrowed, shapeNode, props, target, runs, points, sameUnit, near, areaOf, ready, nodeOf, inherited, words, fit, writeRun, geometryText, howOf, degreesOf, elements, follow, href, member, insert, gone, remove, redraw: shapeOf, CURVED };
  });
})();
