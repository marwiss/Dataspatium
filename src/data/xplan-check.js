// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The app's own checks of a plan in XPlanGML (P-2792), of the file that is written: its namespace and version, that every object has an
 * id of its own and every reference inside the file leads to an object of the right sort, the order of the properties and the codes,
 * dates, numbers and units the app knows (data/xplan-names), closed edges that do not cross themselves and run the right way, and that
 * the areas said to cover the plan neither overlap nor leave a gap.
 *
 * It is not the standard's schema validation nor the coordinating office's validator, whose schemas and texts may not be spread
 * (B-405): `TRIED` and `UNTRIED` say what is looked at and what is not, and the answer never calls a plan valid. Objects and
 * properties the app does not know are counted (`unknown`), so that it is seen how much was not tried.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/xplan-check', ['data/xplan-doc', 'data/xplan-names', 'data/xplan-edit', 'data/clip-shapes', 'data/xplan-shapes'], (docs, names, edit, clipShapes, shapes) => {
    /** What is looked at, and what is not: the ends of i18n keys (xplan.tried.*, xplan.untried.*). */
    const TRIED = ['version', 'ids', 'refs', 'order', 'values', 'shapes', 'cover'];
    /** The shapes that carry an id; a ring and an edge within one have none. */
    const SHAPES = /^(Point|LineString|Polygon|(Orientable|Composite)?(Curve|Surface)|Multi(Point|Curve|Surface|LineString|Polygon|Geometry))$/;
    const UNTRIED = ['schema', 'rules', 'documents', 'law'];
    /** How many findings are kept one by one, and how many corners a ring may have to be held against itself. */
    const MOST = 200; const CORNERS = 3000;
    /** A gap or an overlap smaller than this, in m², is the rounding of corners. */
    const SLIVER = 0.05;

    async function turfOf() { const g = /** @type {any} */ (globalThis); if (!g.turf) await D.assets.loadVendorScript('vendor/turf/turf.min.js'); return clipShapes.safe(g.turf, 1e-4); }

    /** What is wrong with a value of a property the app knows, '' for nothing. @param {any} doc @param {any} c @param {any} p @param {string} version */
    function wrongValue(doc, c, p, version) {
      const s = docs.textOf(doc.text, c); if (p.sort === 'text') return ''; if (p.sort === 'date') return /^\d{4}-\d\d-\d\d(Z|[+-]\d\d:\d\d)?$/.test(s) && !Number.isNaN(Date.parse(s.slice(0, 10))) ? '' : 'date';
      if (p.sort === 'whole') return /^[+-]?\d+$/.test(s) ? '' : 'whole'; if (p.sort === 'number') return !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s) ? 'number' : p.uom && !c.attrs.uom ? 'nouom' : p.uom && !edit.sameUnit(c.attrs.uom, p.uom) ? 'uom' : '';
      return names.codesOf(p.list, version).includes(s) ? '' : 'code';
    }
    /** Whether a closed line crosses or touches itself elsewhere than between neighbours. @param {number[][]} r */
    function crosses(r) {
      const n = r.length - 1; const side = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue; const [a, b, c, d] = [r[i], r[i + 1], r[j], r[j + 1]];
        if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) || Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) continue;
        if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
      }
      return false;
    }
    /** An area element as polygons of straight edges, with what is wrong of them. @param {any} doc @param {any} node */
    function polygons(doc, node) {
      const out = []; const wrong = new Set();
      for (const e of docs.all(node)) {
        if (!/^(Polygon|PolygonPatch)$/.test(e.local)) continue; const rings = [];
        for (const part of e.children) {
          if (!/^(exterior|interior)$/.test(part.local)) continue; const line = [];
          for (const run of edit.runs(part)) for (const p of edit.points(doc, run).list) if (!line.length || !edit.near(line[line.length - 1], p.xy)) line.push(p.xy);
          if (line.length < 4 || !line.flat().every(Number.isFinite)) { wrong.add('few'); continue; } if (!edit.near(line[0], line[line.length - 1])) { wrong.add('open'); continue; }
          const size = edit.areaOf(line); if (Math.abs(size) < 1e-6) { wrong.add('few'); continue; } if ((size > 0) !== (part.local === 'exterior')) wrong.add('turned'); if (line.length <= CORNERS && crosses(line)) wrong.add('crossed');
          line[line.length - 1] = line[0]; rings.push(line);
        }
        if (rings.length) out.push(rings);
      }
      return { polys: out, wrong: Array.from(wrong) };
    }

    /**
     * Try a plan's text. `findings` hold {level: 'wrong' or 'look', what, id, cls, name, value}: `what` is the end of the i18n key
     * xplan.find.*. A large one is tried in a worker (data/xplan-worker), which leaves the covering areas to the page: Turf is here.
     * @param {string} text @param {boolean} [there] in the worker: what covers is told, not tried @returns {Promise<any>}
     */
    async function check(text, there = false) {
      if (!there && D.has('data/xplan-worker') && D.require('data/xplan-worker').large(text.length)) {
        const got = await D.require('data/xplan-worker').ask('check', { text });
        if (got) { const { rest } = got; delete got.rest; got.cover = await covered(rest.plans, rest.covers, rest.whole, (/** @type {string} */ level, /** @type {string} */ what, /** @type {any} */ n, /** @type {any} */ extra) => { if (got.findings.length >= MOST) { got.more++; return; } got.findings.push(Object.assign({ level, what, id: docs.idOf(n), cls: n.local, called: n.called || '' }, extra)); }); return got; }
      }
      const calledOf = (/** @type {any} */ n) => { for (const k of ['name', 'nummer', 'schluessel']) { const x = n.children.find((/** @type {any} */ c) => c.name === doc.x + k); const v = x ? docs.textOf(doc.text, x).trim() : ''; if (v) return v.length > 80 ? v.slice(0, 79) + '…' : v; } return ''; };
      const findings = []; let more = 0; const say = (/** @type {string} */ level, /** @type {string} */ what, /** @type {any} */ n, /** @type {any} */ extra = {}) => { if (findings.length >= MOST) { more++; return; } findings.push(Object.assign({ level, what, id: n ? docs.idOf(n) : '', cls: n ? n.local : '', called: n ? calledOf(n) : '' }, extra)); };
      const doc = edit.open(text); const { version, root } = doc; const known = names.VERSIONS.includes(version); const unknown = { objects: 0, props: 0 }; const seen = { objects: doc.list.length, version, shapes: 0, curved: 0 };
      if (root.local === 'FeatureCollection') say('look', 'service', null); else if (root.local !== 'XPlanAuszug' || root.name !== doc.x + root.local) say('wrong', 'root', null, { name: root.name }); if (!known) say('look', 'version', null, { value: version });
      // Ids and references.
      const ids = new Map(); for (const e of docs.all(root)) { const id = docs.idOf(e); if (!id) continue; if (ids.has(id)) say('wrong', 'twice', e, { value: id }); else ids.set(id, e); }
      // A shape has an id of its own, which GML's profile for XPlanGML asks for up to 6.0; how many lack one is said once.
      if (known && version < '6.1') { const bare = doc.list.flatMap((/** @type {any} */ n) => Array.from(docs.all(n)).filter((/** @type {any} */ e) => e.name === doc.g + e.local && SHAPES.test(e.local) && !docs.idOf(e)).map(() => n)); if (bare.length) say('wrong', 'noshapeid', bare[0], { value: bare.length }); }
      for (const n of doc.list) {
        if (!docs.idOf(n)) say('wrong', 'noid', n);
        for (const e of docs.all(n)) {
          const at = edit.target(e); if (!at) { const out = e.parent === n && e.name === doc.x + e.local && (names.isPartProp(e.local) || names.isContentProp(e.local) || /^(bereich|refTextInhalt|texte|gehoertZuPlan)$/.test(e.local)) ? Object.entries(e.attrs).find(([a, v]) => /(^|:)href$/.test(a) && String(v)) : null; if (out) say('look', 'away', n, { name: e.local, value: String(out[1]).slice(0, 200) }); continue; } const to = ids.get(at); if (!to) { say('wrong', 'lost', n, { name: e.local, value: at }); continue; } if (e.parent !== n || e.name !== doc.x + e.local) continue;
          const right = names.isPartProp(e.local) || e.local === 'bereich' ? /_Bereich$/.test(to.local) : e.local === 'refTextInhalt' || e.local === 'texte' ? names.isText(to.local) : e.local === 'gehoertZuPlan' ? names.isPlan(to.local) || /_Plan$/.test(to.local) : true; if (!right) say('wrong', 'sort', n, { name: e.local, value: to.local });
        }
        // An object of a part of the plan is named by both, for the standard has the reference both ways.
        for (const e of n.children.filter((/** @type {any} */ c) => c.name === doc.x + c.local && names.isPartProp(c.local) && !names.isText(n.local))) { const b = ids.get(edit.target(e)); if (b && !b.children.some((/** @type {any} */ x) => names.isContentProp(x.local) && edit.target(x) === docs.idOf(n))) say('look', 'oneway', n, { value: docs.idOf(b) }); }
      }
      // Properties: their order and values, for the classes the app knows.
      for (const n of doc.list) {
        if (known && names.absent(n.local, version)) say('wrong', 'class', n, { value: version }); const order = known ? names.orderOf(n.local, version) : []; if (!order.length) { unknown.objects++; continue; } let at = -1; let last = '';
        for (const c of n.children) {
          if (c.name !== doc.x + c.local) continue; const i = order.indexOf(c.local); if (i < 0) { unknown.props++; continue; } if (i < at) say('wrong', 'order', n, { name: c.local, value: last }); else { at = i; last = c.local; }
          const p = names.propOf(n.local, c.local, version); if (p) { const bad = wrongValue(doc, c, p, version); if (bad) say('wrong', 'value.' + bad, n, { name: c.local, value: docs.textOf(doc.text, c) || c.attrs.uom || '' }); }
          if (c.local === 'hoehenangabe' && c.children[0]) for (const h of c.children[0].children) if (/^h(Min|Max|Zwingend)?$/.test(h.local)) { const bad = wrongValue(doc, h, { sort: 'number', uom: 'm' }, version); if (bad) say('wrong', 'value.' + bad, n, { name: h.local, value: docs.textOf(doc.text, h) || h.attrs.uom || '' }); }
        }
        for (const name of names.writable(n.local, version)) if (names.propOf(n.local, name, version).must && !edit.props(doc, n, name).length) say('wrong', 'missing', n, { name });
        const pu = names.purposeOf(n.local, version); if (pu) for (const x of edit.purposesOf(doc, n)) { const fine = pu.all.length > 1 && pu.all.includes('besondereZweckbestimmung') ? /Besond|besondere/.test(x.el.local) === x.code.length > 4 : true; if (x.code && (!fine || !names.codesOf(pu.list, version).includes(x.code))) say('wrong', 'value.code', n, { name: x.el.local, value: x.code }); }
      }
      // Shapes, and whether the covering areas cover.
      const plans = []; const covers = []; let whole = true;
      for (const n of doc.list) {
        const node = edit.shapeNode(doc, n); if (!node) { if (names.isPlan(n.local)) say('wrong', 'noshape', n); continue; } seen.shapes++; const covering = names.isArea(n.local) && edit.props(doc, n, 'flaechenschluss').some((/** @type {any} */ x) => /^(true|1)$/.test(docs.textOf(doc.text, x))) && !edit.props(doc, n, 'ebene').some((/** @type {any} */ x) => Number(docs.textOf(doc.text, x)) !== 0);
        if (edit.curved(node) || edit.borrowed(node)) {
          // Arcs as short edges and borrowed edges followed: the same in both neighbours. What the app cannot read so is counted.
          let g = null; try { g = shapes.geometryOf(doc, n); } catch (_e) { g = null; } const polys = !g || !/Polygon/.test(g.type) ? null : g.type === 'Polygon' ? [g.coordinates] : g.coordinates; if (!polys && (!g || covering || names.isPlan(n.local))) { seen.curved++; if (covering || names.isPlan(n.local)) whole = false; } else if (polys && names.isPlan(n.local)) plans.push({ n, polys }); else if (polys && covering) covers.push({ n, polys }); continue;
        }
        const run = edit.runs(node)[0]; if (run && !edit.points(doc, run).how.srs) say('look', 'nosrs', n); const got = polygons(doc, node); for (const w of got.wrong) say(w === 'turned' ? 'look' : 'wrong', 'shape.' + w, n);
        if (got.wrong.some((w) => w !== 'turned')) { if (covering || names.isPlan(n.local)) whole = false; continue; } if (names.isPlan(n.local)) plans.push({ n, polys: got.polys }); else if (covering) covers.push({ n, polys: got.polys });
      }
      const plain = (/** @type {any[]} */ list) => list.map((x) => ({ n: { local: x.n.local, called: calledOf(x.n), attrs: { 'gml:id': docs.idOf(x.n) } }, polys: x.polys })); if (there) return { version, known, seen, unknown, findings, more, cover: '', tried: TRIED, untried: UNTRIED, rest: { plans: plain(plans), covers: plain(covers), whole } };
      const cover = await covered(plans, covers, whole, say);
      return { version, known, seen, unknown, findings, more, cover, tried: TRIED, untried: UNTRIED };
    }
    /** @param {any[]} plans @param {any[]} covers @param {boolean} whole @param {Function} say @returns {Promise<string>} 'tried', or why not: 'none', 'curved', 'many', 'failed' */
    async function covered(plans, covers, whole, say) {
      if (!covers.length || !plans.length) return 'none'; if (!whole) return 'curved'; if (plans.length > 1 || covers.length > 3000) return 'many';
      try {
        const turf = await turfOf(); const origin = plans[0].polys[0][0][0]; const shape = (/** @type {any} */ x) => turf.multiPolygon(x.polys.map((/** @type {any} */ p) => p.map((/** @type {any} */ r) => r.map((/** @type {number[]} */ q) => [q[0] - origin[0], q[1] - origin[1]]))));
        const size = (/** @type {any} */ f) => (f ? turf.flatten(f).features.reduce((/** @type {number} */ s, /** @type {any} */ g) => s + g.geometry.coordinates.reduce((/** @type {number} */ a, /** @type {any} */ r, /** @type {number} */ i) => a + (i ? -1 : 1) * Math.abs(edit.areaOf(r)), 0), 0) : 0);
        const list = covers.map((x) => { const f = shape(x); const pts = x.polys.flat(2).map((/** @type {number[]} */ q) => [q[0] - origin[0], q[1] - origin[1]]); return { x, f, box: [Math.min(...pts.map((/** @type {any} */ p) => p[0])), Math.min(...pts.map((/** @type {any} */ p) => p[1])), Math.max(...pts.map((/** @type {any} */ p) => p[0])), Math.max(...pts.map((/** @type {any} */ p) => p[1]))] }; });
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const [a, b] = [list[i], list[j]]; if (a.box[0] >= b.box[2] || b.box[0] >= a.box[2] || a.box[1] >= b.box[3] || b.box[1] >= a.box[3]) continue; const m = size(turf.intersect(turf.featureCollection([a.f, b.f]))); if (m > SLIVER) say('wrong', 'overlap', a.x.n, { name: docs.idOf(b.x.n), value: m }); }
        const edge = shape(plans[0]); const all = list.length > 1 ? turf.union(turf.featureCollection(list.map((x) => x.f))) : list[0].f;
        const gap = size(turf.difference(turf.featureCollection([edge, all]))); if (gap > SLIVER) say('wrong', 'gap', plans[0].n, { value: gap }); const out = size(turf.difference(turf.featureCollection([all, edge]))); if (out > SLIVER) say('wrong', 'outside', plans[0].n, { value: out });
        return 'tried';
      } catch (err) { D.log('xplan-check', err); return 'failed'; }
    }
    return { check, TRIED, UNTRIED, SLIVER };
  });
})();
