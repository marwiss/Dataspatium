// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The checks of the kinds that are not tables or IFC models (F169 b, PLAN 8 b), for Kontrollera: data/kinds gives a kind
 * `checks: 'kind'` and `checker` (the set below); `run(ds)` reads the dataset and gives its sections, each a list of findings.
 * A finding has its status (fail, warn, info, ok), an i18n key with its numbers, and the objects it is about as their values
 * (the columns the kind's `hit` reads), so that the mode opens each in the kind's own view.
 *
 * - plan, a detailed plan: the catalogue check (data/plan.checkCatalog, as the tab Plan in Analysera has it), and the structure of
 *   BFS 2020:6 as far as the data shows it: every use area inside the plan boundary, the plan area covered by uses without gaps,
 *   overlaps of uses (a small or narrow one fails, a larger one is said: they hold together there; uses on one geometry are a
 *   combination such as BD, and uses whose heights do not meet never overlap), every property area inside a use and linked to the
 *   uses it applies to (BFS 2020:5 2 kap. 7 §, warned), provisions without an area, a designation used for two wordings in one kind.
 * - plan, a comprehensive plan: the themes of BFS 2024:2 (tables 1–14) present or missing, objects without a category, and
 *   geometry outside the plan's boundary; the county administrative board's review statement (data/plan-statement), and the links to
 *   the text that a delivery asks for (data/op-sections-check), and the rules of the national specification (data/op-check).
 * - layers: geometry that is empty, broken (an open or too short ring), crossing itself, or outside the degrees' range; the
 *   outer rings' winding (said, not an error); the same geometry twice in a layer; layers without a coordinate system.
 * - graph: edges whose end is no node, nodes without edges, ids used twice, and nodes that look alike (data/graph-ops.duplicates).
 * - document: pages without text (to be read with OCR) and documents without any. - images: pictures without place or time.
 *
 * Areas are compared in SWEREF 99 TM by points: the vertices of the area checked, or a grid of at most SAMPLES points over the
 * plan area, with a tolerance of 5 cm at borders. What of a detailed plan lies in no use is reckoned exactly (data/plan-gaps).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/kind-checks', ['data/datasets', 'data/geo', 'data/plan', 'data/plan-geometry', 'viz/op-symbols', 'data/op-catalog', 'data/plan-slivers', 'data/plan-statement', 'data/op-sections-check', 'data/plan-legend', 'data/plan-exchange', 'data/op-check', 'data/plan-work', 'data/plan-gaps', 'data/plan-xplan-fp'], (datasets, geo, plan, pg, opSymbols, opCatalog, slivers, planStatement, opSections, legend, exchange, opCheck, work, planGaps, fp) => {
    const SAMPLES = 4000;
    /** Metres within which a vertex counts as on a border. */
    const TOLERANCE = 0.05;
    /** The share of the plan area in no use, in percent, from which the gaps are told as a share; smaller ones as so many gaps. */
    const GAP_SHARE = 0.5;
    /** An overlap of two uses under this many m² is unintended (as the national platform flags it). */
    const SMALL_OVERLAP = 5;
    /** An overlap this many times as long as it is wide is a sliver along a border, unintended too. */
    const NARROW = 20;
    /** At most this many objects are named per finding. */
    const NAMED = 200;
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));

    /** The dataset's rows as objects. @param {string} id */
    async function rowsOf(id) {
      const names = (await datasets.columns(id)).map((c) => c.name);
      return plan.fromRows(names, await datasets.allRows(id));
    }
    /** A finding. @param {string} status @param {string} key @param {any} [params] @param {any[]} [objects] */
    const finding = (status, key, params, objects) => ({ status, key, params: params || {}, objects: (objects || []).slice(0, NAMED), count: (objects || []).length });

    // ---- geometry in metres ------------------------------------------------------------------------------------------
    /** A row's polygons in SWEREF 99 TM with their box, or null. */
    function polygonsOf(row) {
      const g = geo.parseGeometry(row.geometri);
      if (!g || !/Polygon$/.test(g.type)) return null;
      const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((rings) => rings.map((ring) => ring.map((p) => geo.wgs84ToSweref(p[0], p[1]))));
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const rings of polys) for (const p of rings[0]) { box[0] = Math.min(box[0], p[0]); box[1] = Math.min(box[1], p[1]); box[2] = Math.max(box[2], p[0]); box[3] = Math.max(box[3], p[1]); }
      return { row, polys, box };
    }
    const inBox = (a, x, y, tol) => x >= a.box[0] - tol && x <= a.box[2] + tol && y >= a.box[1] - tol && y <= a.box[3] + tol;
    const inside = (a, x, y) => inBox(a, x, y, 0) && a.polys.some((rings) => pg.inRing(x, y, rings[0]) && !rings.slice(1).some((h) => pg.inRing(x, y, h)));
    /** Distance from a point to a ring's edges. */
    function edgeDistance(x, y, ring) {
      let best = Infinity;
      for (let i = 0; i + 1 < ring.length; i++) {
        const [ax, ay] = ring[i]; const [bx, by] = ring[i + 1];
        const dx = bx - ax; const dy = by - ay; const l = dx * dx + dy * dy;
        const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
        best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
      }
      return best;
    }
    /** Whether a point lies in any of the areas, or on one's border. */
    const covered = (areas, x, y) => areas.some((a) => inBox(a, x, y, TOLERANCE) && (inside(a, x, y) || a.polys.some((rings) => rings.some((ring) => edgeDistance(x, y, ring) <= TOLERANCE))));
    /** The vertices of an area that lie in none of the others (outer rings and holes). */
    const outsideOf = (a, others) => a.polys.some((rings) => rings[0].some(([x, y]) => !covered(others, x, y)));
    /** Points on a grid over areas, at most about `max`. */
    function gridOver(areas, max) {
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const a of areas) { box[0] = Math.min(box[0], a.box[0]); box[1] = Math.min(box[1], a.box[1]); box[2] = Math.max(box[2], a.box[2]); box[3] = Math.max(box[3], a.box[3]); }
      if (!Number.isFinite(box[0])) return [];
      const step = Math.max(0.5, Math.sqrt(((box[2] - box[0]) * (box[3] - box[1])) / max));
      const out = [];
      for (let x = box[0] + step / 2; x < box[2]; x += step) for (let y = box[1] + step / 2; y < box[3]; y += step) if (areas.some((a) => inside(a, x, y))) out.push([x, y]);
      return out;
    }
    /** The values the plan's `hit` reads for a row. */
    const planObject = (r) => ({ objektid: str(r.objektid), label: [pg.subscript(r.beteckning), plan.shownTemplate(r.formulering || r.namn || r.innehallstyp)].filter(Boolean).join(' ') || str(r.objektid) });

    // ---- German plans in XPlanGML ---------------------------------------------------------------------------------------
    /** Whether a dataset is a plan in XPlanGML whose file the app has, with Germany's country package chosen (P-2792). @param {any} meta */
    const inXplan = (meta) => D.has('data/xplan-ops') && D.require('data/country').shows('view:xplan-edit') && D.require('data/xplan-ops').holds(meta);
    /** The app's own checks of the plan's file (data/xplan-check): what was found by what is wrong, what was tried and what was not. @param {any} meta @param {any[]} rows */
    async function xplanFile(meta, rows) {
      const file = await D.require('data/xplan-ops').fileOf(meta.id); const got = await D.ensure(['xplan'], () => D.require('data/xplan-check')).then((/** @type {any} */ c) => c.check(file.text));
      const ids = new Set(got.findings.map((/** @type {any} */ f) => f.id)); const byId = new Map();
      for (const r of rows) { let id = str(r.objektid); while (id && !ids.has(id)) id = id.includes(':') ? id.slice(0, id.lastIndexOf(':')) : ''; if (id && !byId.has(id)) byId.set(id, r); }
      const groups = new Map();
      for (const f of got.findings) {
        const said = D.t('xplan.find.' + f.what, { name: f.name || '', value: typeof f.value === 'number' ? metres(f.value) : str(f.value) }); const key = f.level + '|' + said; const g = groups.get(key) || { f, said, at: [] }; groups.set(key, g);
        const row = byId.get(f.id); if (row) g.at.push(planObject(row)); else if (f.id) g.at.push({ objektid: '', label: D.require('data/xplan-words').findingAt(f) });
      }
      const list = Array.from(groups.values(), (g) => finding(g.f.level === 'wrong' ? 'fail' : 'warn', 'kindcheck.xplan.find', { what: g.said.charAt(0).toUpperCase() + g.said.slice(1), rule: g.f.what }, g.at));
      if (got.more) list.push(finding('warn', 'xplan.more.rows', { n: got.more }));
      if (!list.some((f) => f.status === 'fail')) list.push(finding('ok', 'xplan.check.none'));
      const words = (/** @type {string} */ k, /** @type {string[]} */ names) => ({ what: names.map((x) => D.t(k + x)).join(', ') });
      list.push(finding('ok', 'xplan.check.tried', words('xplan.tried.', got.tried.filter((/** @type {string} */ k) => k !== 'cover' || got.cover === 'tried'))));
      if (got.cover !== 'tried') list.push(finding('info', 'xplan.cover.' + got.cover));
      for (const [key, n] of /** @type {Array<[string, number]>} */ ([['objects', got.unknown.objects], ['props', got.unknown.props], ['curved', got.seen.curved]])) if (n) list.push(finding('info', 'xplan.check.unknown.' + key, { n }));
      list.push(finding('info', 'xplan.check.untried', words('xplan.untried.', got.untried)));
      return { id: 'xplan', title: 'kindcheck.plan.xplan', findings: list, file: got };
    }

    // ---- detailed plan ------------------------------------------------------------------------------------------------
    /**
     * A detailed plan's structure (BFS 2020:6) as far as the rows show it, for Kontrollera and for the plan editor while it draws
     * (B-105 c): `boundary` whether it has a plan boundary; `outside` the use areas outside it; `gaps` the share in percent of the
     * plan area in no use (null without a boundary), `holes` the gaps that DP-0002 counts (data/plan-gaps; null before Turf is loaded); `overlaps` the pairs of uses that overlap by mistake (under SMALL_OVERLAP m²,
     * or narrow for their length), `shared` those that overlap more (they hold together there: said, not wrong); `propsOutside` the
     * property areas in no use. The uses on one geometry are one area (a combination such as BD), and uses whose heights do not meet
     * (GATA up to +5, B from +5) do not overlap. The rows are the plan's objects with `objekttyp`, `objektid` and `geometri` (GeoJSON in WGS 84).
     * @param {any[]} rows
     * @param {number} [samples] the points over the plan area for the gaps and overlaps (fewer while drawing)
     * @returns {{boundary: boolean, uses: number, props: number, outside: any[], gaps: number|null, holes: any, overlaps: any[][], shared: any[][], propsOutside: any[]}}
     */
    function planStructure(rows, samples = SAMPLES) {
      const boundary = rows.filter((r) => r.objekttyp === 'planomrade').map(polygonsOf).filter(Boolean);
      // The uses on one geometry are one area with several uses (a combination such as BD), never an overlap.
      const uses = pg.groupAreas(rows.filter((r) => r.objekttyp === 'anvandning')).map((g) => { const a = polygonsOf(g.rows[0]); return a ? Object.assign(a, { rows: g.rows }) : null; }).filter(Boolean);
      const props = rows.filter((r) => r.objekttyp === 'egenskap').map(polygonsOf).filter(Boolean);
      const out = { boundary: boundary.length > 0, uses: uses.length, props: props.length, outside: /** @type {any[]} */ ([]), gaps: /** @type {number|null} */ (null), holes: /** @type {any} */ (null), overlaps: /** @type {any[][]} */ ([]), shared: /** @type {any[][]} */ ([]), propsOutside: /** @type {any[]} */ ([]) };
      if (boundary.length) {
        out.outside = uses.filter((a) => outsideOf(a, boundary)).flatMap((a) => a.rows);
        // Gaps: exactly where Turf is loaded, else by points over the plan area.
        const turf = /** @type {any} */ (globalThis).turf; try { out.holes = turf ? planGaps.find(turf, /** @type {any[]} */ (boundary), /** @type {any[]} */ (uses)) : null; } catch (err) { D.log('kind-checks', err); }
        if (out.holes) out.gaps = Math.round(out.holes.area / Math.max(1e-9, planGaps.areaOf(boundary)) * 1000) / 10;
        else {
          const pts = gridOver(boundary, samples); let gaps = 0;
          for (const [x, y] of pts) if (!uses.some((a) => inside(a, x, y))) gaps++;
          out.gaps = pts.length ? Math.round((gaps / pts.length) * 1000) / 10 : 0;
        }
        // Overlaps (Lantmäteriet's guidance 3.2.4–3.2.5): provisions may overlap and then hold together; a small or narrow overlap
        // is a border drawn twice by mistake, a larger one is said. Uses whose heights do not meet never overlap.
        const n = Math.max(12, Math.min(32, Math.round(Math.sqrt(samples) / 2)));
        for (let i = 0; i < uses.length; i++) for (let j = i + 1; j < uses.length; j++) {
          const a = uses[i]; const b = uses[j];
          if (!a.rows.some((x) => b.rows.some((y) => pg.heightsMeet(x, y)))) continue;
          const o = overlapOf(a, b, n);
          if (!o) continue;
          (o.area < SMALL_OVERLAP || o.long ? out.overlaps : out.shared).push([a.row, b.row]);
        }
      }
      if (uses.length) out.propsOutside = props.filter((a) => outsideOf(a, uses)).map((a) => a.row);
      return out;
    }
    /**
     * The overlap of two areas, sampled on an n × n grid over the boxes' common part: its area in m², and whether it is narrow for
     * its length (a sliver along a border); null when they do not overlap, or only within the border's tolerance.
     */
    function overlapOf(a, b, n) {
      const box = [Math.max(a.box[0], b.box[0]), Math.max(a.box[1], b.box[1]), Math.min(a.box[2], b.box[2]), Math.min(a.box[3], b.box[3])];
      const w = box[2] - box[0]; const h = box[3] - box[1];
      if (!(w > TOLERANCE && h > TOLERANCE)) return null;
      const dx = w / n; const dy = h / n;
      let hits = 0; const ext = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x = box[0] + (i + 0.5) * dx; const y = box[1] + (j + 0.5) * dy;
        if (!inside(a, x, y) || !inside(b, x, y)) continue;
        hits++; ext[0] = Math.min(ext[0], x); ext[1] = Math.min(ext[1], y); ext[2] = Math.max(ext[2], x); ext[3] = Math.max(ext[3], y);
      }
      if (!hits) return null;
      const area = hits * dx * dy;
      const length = Math.hypot(ext[2] - ext[0] + dx, ext[3] - ext[1] + dy);
      return { area, long: (length * length) / area > NARROW };
    }
    /**
     * The requirements of Lantmäteriet's national specification Detaljplan 4.1 (data/natspec-dp, the ids Dataregium's check uses,
     * SA-317) that a finding answers to; a finding of another source (BFS 2020:5 and 2020:6) has none.
     */
    const NATSPEC = {
      'catalog.missing': ['DP-Krav-0017'], 'catalog.unknown': ['DP-Krav-0017'], 'catalog.wording': ['DP-Krav-0017'], 'catalog.ok': ['DP-Krav-0017'], noboundary: ['DP-Krav-0002'],
      'use.outside': ['DP-0003'], 'use.inside': ['DP-0003'], gaps: ['DP-0002'], 'gaps.small': ['DP-0002'], nogaps: ['DP-0002'], placeless: ['DP-Krav-0003'],
    };
    /** The requirements the check tries, wholly or by what it can see: those above, the overlaps', a boundary that crosses itself and what a plan in force lacks (data/plan-exchange `missing`). */
    const NATSPEC_TRIED = new Set(Object.values(NATSPEC).flat().concat(['DP-Krav-0013', 'DP-Krav-0014', 'DP-Krav-0018', 'DP-0005', 'DP-0014', 'DP-0017']));
    /** Those of them that are tried only in part: what is not tried is said in `ngpsend.partly.<id>` (P-1675). */
    const NATSPEC_PARTLY = Object.freeze(['DP-0005', 'DP-0014', 'DP-0017']);
    /** The ids for a finding of a plan begun on a day: an overlap by mistake has one requirement before 2022 and one from it. */
    function requirementsOf(key, begun) {
      const k = key.replace('kindcheck.plan.', '');
      if (k !== 'overlaps') return NATSPEC[k] || [];
      const day = str(begun).slice(0, 10);
      return !/^\d{4}-\d{2}-\d{2}$/.test(day) ? ['DP-Krav-0013', 'DP-Krav-0014'] : [day < '2022-01-01' ? 'DP-Krav-0014' : 'DP-Krav-0013'];
    }
    /** An area in words: one decimal under ten square metres, two under one. @param {number} v */
    const metres = (v) => D.require('ui/i18n').formatNumber(Number(v.toFixed(v < 1 ? 2 : v < 10 ? 1 : 0)));
    /** The slivers of a detailed plan's uses and boundary (data/plan-slivers), the pairs already said as overlaps left out. @param {any[]} rows @param {any[][]} said */
    function sliversOf(rows, said) {
      const uses = pg.groupAreas(rows.filter((r) => r.objekttyp === 'anvandning')).map((g) => polygonsOf(g.rows[0])).filter(Boolean);
      const found = slivers.find(/** @type {any[]} */ (uses), /** @type {any[]} */ (rows.filter((r) => r.objekttyp === 'planomrade').map(polygonsOf).filter(Boolean)));
      found.pairs = found.pairs.filter((p) => p.kind === 'gap' || !said.some(([a, b]) => (a === p.a && b === p.b) || (a === p.b && b === p.a)));
      return found;
    }
    /** Areas that other programs refuse, or measure wrong (P-1347, P-1399), each with why. @param {any[]} rows a plan's objects @returns {Promise<any>} the finding */
    async function validity(rows) {
      const broken = []; let crossed = false;
      for (let i = 0; i < rows.length; i++) {
        const why = rows[i].geometri ? opCheck.invalid(geo.parseGeometry(rows[i].geometri)) : '';
        if (why === 'crossed') crossed = true;
        if (why) { const o = planObject(rows[i]); broken.push(Object.assign(o, { label: o.label + ' (' + D.t('kindcheck.op.invalid.' + why) + ')' })); }
        if (i % 50 === 49) await turn();
      }
      // A detailed plan's own requirement is of the boundary that crosses itself only.
      return broken.length ? Object.assign(finding('warn', 'kindcheck.op.invalid', { n: broken.length }, broken), crossed ? { needs: ['DP-Krav-0018'] } : {}) : finding('ok', 'kindcheck.op.invalid.none');
    }
    async function detailedPlan(rows, meta) {
      const sections = [];
      // The catalogue: as the tab Plan in Analysera checks it; Swedish plans only.
      const land = meta && meta.plan ? str(meta.plan.land) : '';
      const abroad = !!land && land !== 'SE'; const german = abroad && inXplan(meta); if (german) sections.push(await xplanFile(meta, rows));
      const cat = abroad ? null : await plan.checkCatalog(rows).catch(() => null);
      if (cat) {
        const by = (state) => cat.items.filter((i) => i.state === state).map((i) => planObject(i.row));
        const mismatch = cat.items.filter((i) => i.state === 'ok' && i.formulationMatches === false).map((i) => planObject(i.row));
        const list = [];
        if (by('saknas').length) list.push(finding('warn', 'kindcheck.plan.catalog.missing', { n: by('saknas').length }, by('saknas')));
        if (by('okand').length) list.push(finding('fail', 'kindcheck.plan.catalog.unknown', { n: by('okand').length }, by('okand')));
        if (by('ersatt').length) list.push(finding('warn', 'kindcheck.plan.catalog.replaced', { n: by('ersatt').length }, by('ersatt')));
        if (by('upphord').length) list.push(finding('warn', 'kindcheck.plan.catalog.ended', { n: by('upphord').length }, by('upphord')));
        if (mismatch.length) list.push(finding('warn', 'kindcheck.plan.catalog.wording', { n: mismatch.length }, mismatch));
        if (!list.length) list.push(finding('ok', 'kindcheck.plan.catalog.ok', { n: cat.items.length, release: cat.release || '' }));
        sections.push({ id: 'catalog', title: 'kindcheck.plan.catalog', findings: list });
      }
      // The structure of BFS 2020:6.
      const list = [];
      if (!(/** @type {any} */ (globalThis).turf)) await D.assets.loadVendorScript('vendor/turf/turf.min.js').catch((err) => D.log('kind-checks', err));
      const structure = planStructure(rows);
      const placeless = rows.filter((r) => (r.objekttyp === 'anvandning' || r.objekttyp === 'egenskap') && !geo.parseGeometry(r.geometri)).map(planObject);
      list.push(await validity(rows));
      if (!structure.boundary) list.push(finding('warn', 'kindcheck.plan.noboundary'));
      else {
        const out = structure.outside.map(planObject);
        list.push(out.length ? finding('fail', 'kindcheck.plan.use.outside', { n: out.length }, out) : finding('ok', 'kindcheck.plan.use.inside', { n: structure.uses }));
        const share = /** @type {number} */ (structure.gaps);
        // Each gap by the use beside it, which opens where the gap is.
        const at = structure.holes ? structure.holes.gaps.map((g) => { const by = g.near || rows.find((r) => r.objekttyp === 'planomrade'); return { objektid: str(by && by.objektid), label: D.t('kindcheck.plan.gap.at', { area: metres(g.area), name: g.near ? planObject(g.near).label : D.t('kindcheck.plan.gap.boundary') }) }; }) : [];
        const holes = structure.holes ? structure.holes.n : 0;
        // A plan checked in its own file is held against its cover there.
        if (german) { /* data/xplan-check */ } else if (share >= GAP_SHARE) list.push(finding('fail', 'kindcheck.plan.gaps', { share }, at));
        else if (holes) list.push(finding('fail', 'kindcheck.plan.gaps.small', { n: holes, area: metres(structure.holes.area) }, at));
        else if (structure.uses) list.push(finding('ok', 'kindcheck.plan.nogaps'));
        if (structure.overlaps.length && !german) list.push(finding('fail', 'kindcheck.plan.overlaps', { n: structure.overlaps.length }, structure.overlaps.flatMap((p) => p.map(planObject))));
        if (structure.shared.length && !german) list.push(finding('warn', 'kindcheck.plan.overlaps.shared', { n: structure.shared.length }, structure.shared.flatMap((p) => p.map(planObject))));
      }
      if (structure.uses) {
        const thin = sliversOf(rows, structure.overlaps.concat(structure.shared));
        const about = thin.pairs.flatMap((p) => [p.a, p.b]); const cm = (list) => Math.max(1, Math.round(Math.max(...list.map((p) => p.width)) * 100));
        if (thin.pairs.length) list.push(finding('warn', 'kindcheck.plan.slivers', { n: thin.pairs.length, cm: cm(thin.pairs) }, Array.from(new Set(about)).map(planObject)));
        if (thin.narrow.length) list.push(finding('warn', 'kindcheck.plan.narrow', { n: thin.narrow.length }, thin.narrow.map((p) => planObject(p.a))));
        if (!thin.pairs.length && !thin.narrow.length) list.push(finding('ok', 'kindcheck.plan.slivers.ok'));
        const out = structure.propsOutside.map(planObject);
        if (!abroad) list.push(out.length ? finding('fail', 'kindcheck.plan.prop.outside', { n: out.length }, out) : finding('ok', 'kindcheck.plan.prop.inside', { n: structure.props }));
      }
      // Each property provision linked to the uses it applies to (BFS 2020:5 2 kap. 7 §): said, never failed (older plans lack it).
      const usesById = new Map(rows.filter((r) => r.objekttyp === 'anvandning').map((r) => [pg.idKey(r.objektid), r]));
      if (usesById.size && !abroad) {
        const unlinked = []; const apart = []; let linked = 0;
        for (const r of rows) {
          if (r.objekttyp !== 'egenskap' || !geo.parseGeometry(r.geometri)) continue;
          const links = pg.linksOf(r);
          if (!links.length) { unlinked.push(planObject(r)); continue; }
          if (links.some((x) => { const u = usesById.get(pg.idKey(x)); return !u || !pg.meets(u, r); })) apart.push(planObject(r)); else linked++;
        }
        if (unlinked.length) list.push(finding('warn', 'kindcheck.plan.prop.unlinked', { n: unlinked.length }, unlinked));
        if (apart.length) list.push(finding('warn', 'kindcheck.plan.prop.linkapart', { n: apart.length }, apart));
        if (linked && !unlinked.length && !apart.length) list.push(finding('ok', 'kindcheck.plan.prop.linked', { n: linked }));
      }
      // The genomförandetid (PBL 4 kap. 21 §: five to fifteen years; 23 §: fifteen when the plan does not say). A stadsplan or
      // byggnadsplan has none of its own, and a plan may give it as a provision.
      const info = (meta && meta.plan) || null;
      if (info && (!land || land === 'SE') && /^(detaljplan)?$/i.test(str(info.typ).trim()) && !rows.some(legend.isTime)) {
        const months = Number(str(info.genomforandetid).replace(',', '.'));
        list.push(!(months > 0) ? finding('warn', 'kindcheck.plan.time.missing') : finding(months < 60 || months > 180 ? 'warn' : 'ok', months < 60 || months > 180 ? 'kindcheck.plan.time.range' : 'kindcheck.plan.time.ok', { n: months }));
      }
      // What a plan in force lacks for a delivery (the national specification), each with the requirement that would stop it.
      const lacking = info && (!land || land === 'SE') ? exchange.missing(info) : [];
      if (lacking.length) list.push(Object.assign(finding('warn', 'kindcheck.plan.facts.missing', { n: lacking.length, names: lacking.map((x) => D.t('plan.need.' + x.key)).join(', ') }), { needs: Array.from(new Set(lacking.map((x) => x.requirement))) }));
      // A status that does not tell whether the plan is in force, or a day that says against it: those requirements are not tried.
      else if (info && (!land || land === 'SE') && str(info.status).trim() && exchange.legalForce(info) === null) list.push(finding('info', 'kindcheck.plan.force.unsure', { status: str(info.status).trim() }));
      else if (info && (!land || land === 'SE') && !str(info.status).trim() && exchange.legalForce(info) === null) list.push(finding('info', 'kindcheck.plan.status.empty'));
      // What a delivery has no place for: documents without a reference, and the type övergångsbestämmelse.
      const papers = info && (!land || land === 'SE') ? exchange.leftOut(info) : []; const overgang = rows.filter((r) => r.objekttyp === 'overgang');
      if (papers.length) list.push(finding('warn', 'kindcheck.plan.papers.left', { n: papers.length, names: papers.join(', ') }));
      if (overgang.length && (!land || land === 'SE')) list.push(finding('info', 'kindcheck.plan.overgang', { n: overgang.length }, overgang.map(planObject)));
      const others = rows.filter((r) => r.objekttyp === 'annan');
      if (others.length && (!land || land === 'SE')) list.push(finding('warn', 'kindcheck.plan.other', { n: others.length }, others.map(planObject)));
      // An older plan being digitised (data/plan-work): what the person has still to say of it.
      const notes = work.normalize(meta && meta.planWork);
      if (work.begun(notes)) {
        const o = notes.outside; const open = notes.provisions.filter((p) => !p.choice);
        if (!o.drawn || (o.drawn === 'yes' && !o.moved)) list.push(finding('warn', o.drawn ? 'kindcheck.plan.outside.unmoved' : 'kindcheck.plan.outside.unasked', { m: o.distance }));
        if (open.length) list.push(finding('warn', 'kindcheck.plan.undecided', { n: open.length }));
        // The review: what nobody has looked at, what is marked as unsure, and what cannot be followed back to the document.
        const all = work.reviews(notes, rows); const left = all.filter((x) => !x.state); const unsure = all.filter((x) => x.state === 'unsure'); const lost = notes.provisions.filter((p) => p.choice && !p.place);
        const objects = (xs) => xs.filter((x) => x.row).map((x) => planObject(x.row));
        const whole = [info && info.kvalitet, ...rows.map((r) => work.factsOf(r).kvalitetsbeskrivning)].some((q) => { const k = exchange.quality(q); return !!k && k.digitaliseringsniva === 'komplett'; });
        if (left.length) list.push(finding(whole ? 'fail' : 'warn', whole ? 'kindcheck.plan.review.early' : 'kindcheck.plan.review.left', { n: left.length }, objects(left)));
        else if (all.length) list.push(finding('ok', 'kindcheck.plan.review.done', { n: all.length }));
        if (unsure.length) list.push(finding('warn', 'kindcheck.plan.review.unsure', { n: unsure.length }, objects(unsure)));
        if (lost.length) list.push(finding('warn', 'kindcheck.plan.review.place', { n: lost.length }));
      }
      if (placeless.length) list.push(finding('warn', 'kindcheck.plan.placeless', { n: placeless.length }, placeless));
      // A designation is one provision in its kind: the same one for two wordings is a mistake.
      const words = new Map();
      for (const r of rows) {
        const k = str(r.beteckning).trim();
        if (!k || !(r.objekttyp === 'anvandning' || r.objekttyp === 'egenskap')) continue;
        const key = r.objekttyp + '\u0000' + k;
        if (!words.has(key)) words.set(key, new Map());
        const w = words.get(key); const text = str(r.formulering).trim().toLowerCase();
        if (!w.has(text)) w.set(text, r);
      }
      const twice = Array.from(words.entries()).filter(([, w]) => w.size > 1);
      if (abroad) { /* a designation in another country's plan is that country's own */ } else if (twice.length) list.push(finding('fail', 'kindcheck.plan.designation', { n: twice.length, names: twice.map(([k]) => pg.subscript(k.split('\u0000')[1])).slice(0, 8).join(', ') }, twice.flatMap(([, w]) => Array.from(w.values()).map(planObject))));
      else list.push(finding('ok', 'kindcheck.plan.designation.ok'));
      const built = { id: 'structure', title: 'kindcheck.plan.structure', findings: list }; if (abroad) built.title = 'kindcheck.plan.structure.abroad';
      sections.push(built);
      if (!land || land === 'SE') for (const s of sections) for (const f of s.findings) f.requirements = f.needs || requirementsOf(f.key, meta && meta.plan ? meta.plan.datumPaborjat : '');
      return sections;
    }

    // ---- comprehensive plan -------------------------------------------------------------------------------------------
    async function comprehensivePlan(rows, meta) {
      const op = opSymbols;
      const sections = [];
      const groupOf = (r) => (op ? op.groupOf(r) : str(r.tema));
      const abroad = !!(meta && meta.plan && meta.plan.land && meta.plan.land !== 'SE');
      const isBoundary = (r) => groupOf(r) === 'plangeometri' || str(r.tema) === fp.OUTLINE;
      if (op && !abroad) {
        // The themes of BFS 2024:2, tables 1–14, in their order: present with their count, or missing.
        const counts = new Map();
        for (const r of rows) { const g = groupOf(r); counts.set(g, (counts.get(g) || 0) + 1); }
        const list = op.GROUPS.filter((g) => g.law).map((g) => (counts.get(g.id)
          ? finding('ok', 'kindcheck.op.theme.present', { theme: op.groupLabel(g.id), law: g.law, n: counts.get(g.id) })
          : finding('info', 'kindcheck.op.theme.missing', { theme: op.groupLabel(g.id), law: g.law })));
        sections.push({ id: 'themes', title: 'kindcheck.op.themes', findings: list });
      }
      const list = [];
      const uncategorised = rows.filter((r) => { const g = groupOf(r); return !isBoundary(r) && g !== 'underlag' && (!str(r.innehallstyp).trim() || g === 'annan'); }).map(planObject);
      list.push(uncategorised.length ? finding('warn', 'kindcheck.op.nocategory', { n: uncategorised.length }, uncategorised) : finding('ok', 'kindcheck.op.category.ok'));
      list.push(await validity(rows));
      const boundary = rows.filter(isBoundary).map(polygonsOf).filter(Boolean);
      if (!boundary.length) list.push(finding('warn', 'kindcheck.op.noboundary'));
      else {
        const out = [];
        for (const r of rows) {
          if (isBoundary(r) || str(r.tema) === 'underlag') continue;
          const g = geo.parseGeometry(r.geometri);
          if (!g) continue;
          const pts = [];
          const walk = (c) => { if (typeof c[0] === 'number') pts.push(geo.wgs84ToSweref(c[0], c[1])); else for (const x of c) walk(x); };
          walk(g.coordinates || []);
          if (pts.some(([x, y]) => !covered(boundary, x, y))) out.push(planObject(r));
        }
        const outside = out.length ? finding('fail', 'kindcheck.op.outside', { n: out.length }, out) : finding('ok', 'kindcheck.op.inside');
        if (!(meta && meta.plan && meta.plan.land) || meta.plan.land === 'SE') outside.requirements = ['OP-055'];
        list.push(outside);
      }
      if (abroad && inXplan(meta)) sections.unshift(await xplanFile(meta, rows));
      sections.push({ id: 'content', title: 'kindcheck.op.content', findings: list });
      const land = meta && meta.plan ? str(meta.plan.land) : '';
      if (meta && meta.id && (!land || land === 'SE')) {
        const said = await planStatement.of(meta, rows.filter((r) => groupOf(r) === 'lansstyrelsensinvandning'));
        if (said.length) sections.push({ id: 'statement', title: 'kindcheck.op.statement', findings: said.map((f) => finding(f.status, f.key, f.params, f.rows.map(planObject))) });
      }
      // The content types against ÖP-katalogen in the version in force when the plan began; Swedish plans only.
      const cat = land && land !== 'SE' ? null : await opCatalog.check(rows, opCatalog.startOf(meta && meta.plan)).catch(() => null);
      if (cat) {
        const started = str(meta && meta.plan && meta.plan.datumPaborjat).slice(0, 10); const v = { version: cat.version, started, date: opCatalog.startOf(meta && meta.plan).slice(0, 10), newest: cat.newest };
        const found = [finding('info', cat.byDate ? 'kindcheck.op.catalog.version' : /^\d{4}-\d{2}-\d{2}$/.test(started) ? 'kindcheck.op.catalog.version.undigital' : 'kindcheck.op.catalog.version.nodate', v)];
        const named = (u, extra) => Object.assign(planObject(u.row), { label: planObject(u.row).label + ' (' + extra + ')' });
        const renamed = cat.unknown.filter((u) => u.renamed).map((u) => named(u, D.t('kindcheck.op.catalog.as', { name: u.renamed })));
        const later = cat.unknown.filter((u) => u.later).map((u) => named(u, D.t('kindcheck.op.catalog.from', { version: u.later })));
        const none = cat.unknown.filter((u) => !u.renamed && !u.later).map((u) => planObject(u.row));
        if (renamed.length) found.push(finding('warn', 'kindcheck.op.catalog.renamed', Object.assign({ n: renamed.length }, v), renamed));
        if (later.length) found.push(finding('warn', 'kindcheck.op.catalog.later', Object.assign({ n: later.length }, v), later));
        if (none.length) found.push(finding('fail', 'kindcheck.op.catalog.unknown', Object.assign({ n: none.length }, v), none));
        if (!cat.unknown.length) found.push(finding('ok', 'kindcheck.op.catalog.ok', Object.assign({ n: cat.checked }, v)));
        sections.push({ id: 'catalog', title: 'kindcheck.op.catalog', findings: found });
      }
      const text = meta && meta.id ? await opSections.run(meta.id) : null;
      if (text) {
        const said = [];
        if (text.applies !== 'yes') said.push(finding('info', 'kindcheck.op.sections.' + text.applies));
        if (text.applies !== 'no') {
          for (const r of text.rules) {
            const p = { rule: r.id, type: r.type, n: r.missing.length, of: r.tried };
            if (!r.tried) { said.push(finding('info', 'kindcheck.op.sections.none', p)); continue; }
            said.push(r.missing.length ? finding(text.applies === 'yes' ? 'fail' : text.applies === 'origin' ? 'warn' : 'info', 'kindcheck.op.sections.missing', p, r.missing.map(planObject)) : finding('ok', 'kindcheck.op.sections.ok', p));
            if (r.untyped.length) said.push(finding('warn', 'kindcheck.op.sections.untyped', Object.assign({}, p, { n: r.untyped.length }), r.untyped.map(planObject)));
          }
        }
        sections.push({ id: 'sections', title: 'kindcheck.op.sections', findings: said });
      }
      const rules = meta && meta.id ? await opCheck.run(meta, rows) : null;
      if (rules) {
        const words = (id) => (opCheck.requirement(id) || { text: '' }).text;
        const said = rules.found.map((r) => {
          const key = 'kindcheck.op.rule' + (r.as ? '.' + r.as : r.id === 'ÖP-X01' ? '.missing' : r.what ? '.what' : r.rows.length ? '.objects' : '');
          return finding(r.as ? 'info' : r.level === 'stop' ? 'fail' : 'warn', key, { rule: r.id, text: words(r.id), what: r.what, n: r.rows.length }, r.rows.map(planObject));
        });
        const order = ['fail', 'warn', 'info'];
        said.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
        if (rules.kept.length) said.push(finding('ok', 'kindcheck.op.rules.kept', { n: rules.kept.length, rules: rules.kept.join(', ') }));
        said.push(finding('info', 'kindcheck.op.rules.untried', { rules: rules.untried.join(', ') }));
        sections.push({ id: 'rules', title: 'kindcheck.op.rules', findings: said });
      }
      return sections;
    }

    // ---- geometry of map layers ---------------------------------------------------------------------------------------
    /** Whether two segments cross (not just touch at shared ends). */
    function crosses(a, b, c, d) {
      const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
      return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
    }
    /** Whether a ring crosses itself; a long one by a sweep (data/op-check). */
    function selfCrossing(ring) {
      const n = ring.length - 1;
      if (n > 2000) return opCheck.crossing({ points: ring.slice(0, n), ring: true });
      for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (crosses(ring[i], ring[i + 1], ring[j], ring[j + 1])) return true; }
      return false;
    }
    /**
     * What is wrong with a GeoJSON geometry in degrees: 'empty', 'broken' (an open ring, a ring under four points, a line under two),
     * 'range' (a coordinate outside ±180, ±90 or not a number), 'crossing' (a ring that crosses itself), or '' — and whether an outer
     * ring winds clockwise (RFC 7946 asks counter-clockwise). @param {any} g @returns {{problem: string, clockwise: boolean}}
     */
    function geometryProblem(g) {
      if (!g || !g.type) return { problem: 'empty', clockwise: false };
      let problem = ''; let clockwise = false;
      const pts = [];
      const walk = (c) => { if (!Array.isArray(c)) return; if (typeof c[0] === 'number' || c[0] === null) pts.push(c); else for (const x of c) walk(x); };
      walk(g.coordinates);
      if (g.type === 'GeometryCollection') return { problem: (g.geometries || []).length ? '' : 'empty', clockwise: false };
      if (!pts.length) return { problem: 'empty', clockwise: false };
      if (pts.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90)) return { problem: 'range', clockwise: false };
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      for (const rings of polys) {
        for (const ring of rings) {
          const closed = ring.length > 0 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];
          if (ring.length < 4 || !closed) problem = problem || 'broken';
          else if (selfCrossing(ring)) problem = problem || 'crossing';
        }
        if (rings[0] && rings[0].length >= 4 && pg.ringArea(rings[0]) < 0) clockwise = true;
      }
      if (/LineString$/.test(g.type)) { const lines = g.type === 'LineString' ? [g.coordinates] : g.coordinates; if (lines.some((l) => l.length < 2)) problem = problem || 'broken'; }
      return { problem, clockwise };
    }
    async function layers(meta, rows) {
      const obj = (r) => ({ lager: str(r.lager), objektid: str(r.objektid), label: `${str(r.lager)}: ${str(r.objektid)}` });
      const by = { empty: [], broken: [], range: [], crossing: [] };
      const clockwise = [];
      const seen = new Map(); const dup = [];
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const g = r.geometri ? geo.parseGeometry(r.geometri) : null;
        const res = geometryProblem(g);
        if (res.problem) by[res.problem].push(obj(r));
        if (res.clockwise) clockwise.push(obj(r));
        if (r.geometri) { const k = str(r.lager) + '\u0000' + str(r.geometri); if (seen.has(k)) dup.push(obj(r), seen.get(k)); else seen.set(k, obj(r)); }
        if (i % 2000 === 1999) await turn();
      }
      const list = [];
      for (const k of ['empty', 'broken', 'crossing', 'range']) if (by[k].length) list.push(finding(k === 'empty' ? 'warn' : 'fail', 'kindcheck.layers.' + k, { n: by[k].length }, by[k]));
      if (!list.length) list.push(finding('ok', 'kindcheck.layers.valid', { n: rows.length }));
      if (clockwise.length) list.push(finding('info', 'kindcheck.layers.clockwise', { n: clockwise.length }, clockwise));
      if (dup.length) list.push(finding('warn', 'kindcheck.layers.duplicates', { n: dup.length / 2 }, dup));
      const info = meta.layers && Array.isArray(meta.layers.lager) ? meta.layers.lager : [];
      const nocrs = info.filter((l) => !str(l.crs).trim());
      if (nocrs.length) list.push(finding('warn', 'kindcheck.layers.nocrs', { n: nocrs.length, names: nocrs.map((l) => l.titel || l.namn).slice(0, 8).join(', ') }));
      return [{ id: 'geometry', title: 'kindcheck.layers.geometry', findings: list }];
    }

    // ---- graph --------------------------------------------------------------------------------------------------------
    async function graph(id, rows) {
      const handle = await datasets.ensureOpen(id);
      let edges = [];
      try { const r = await handle.engine.exec('select id, kalla, mal from _edges'); edges = r[0] ? r[0].values : []; } catch (_e) { edges = []; }
      const node = (r) => ({ id: str(r.id), etikett: str(r.etikett), namn: str(r.namn), egenskaper: str(r.egenskaper), label: str(r.namn || r.id) });
      const ids = new Map(); const twice = [];
      for (const r of rows) { const k = str(r.id); if (ids.has(k)) twice.push(node(r)); else ids.set(k, r); }
      const touched = new Set(); const dangling = []; const edgeIds = new Set(); const edgeTwice = [];
      for (const [eid, a, b] of edges) {
        touched.add(str(a)); touched.add(str(b));
        if (!ids.has(str(a)) || !ids.has(str(b))) dangling.push({ label: `${str(eid)}: ${str(a)} → ${str(b)}`, id: ids.has(str(a)) ? str(a) : ids.has(str(b)) ? str(b) : '' });
        if (edgeIds.has(str(eid))) edgeTwice.push({ label: str(eid) }); else edgeIds.add(str(eid));
      }
      const isolated = Array.from(ids.values()).filter((r) => !touched.has(str(r.id))).map(node);
      const list = [];
      list.push(dangling.length ? finding('fail', 'kindcheck.graph.dangling', { n: dangling.length }, dangling.filter((d) => d.id).map((d) => Object.assign(node(ids.get(d.id)), { label: d.label }))) : finding('ok', 'kindcheck.graph.edges.ok', { n: edges.length }));
      if (dangling.some((d) => !d.id)) list.push(finding('fail', 'kindcheck.graph.nowhere', { n: dangling.filter((d) => !d.id).length, names: dangling.filter((d) => !d.id).slice(0, 6).map((d) => d.label).join('; ') }));
      if (isolated.length) list.push(finding('info', 'kindcheck.graph.isolated', { n: isolated.length }, isolated));
      if (twice.length) list.push(finding('fail', 'kindcheck.graph.ids', { n: twice.length }, twice));
      if (edgeTwice.length) list.push(finding('fail', 'kindcheck.graph.edgeids', { n: edgeTwice.length, names: edgeTwice.slice(0, 8).map((e) => e.label).join(', ') }));
      const alike = await D.require('data/graph-ops').duplicates(id).catch((err) => { D.log('kind-checks', err); return null; });
      if (!alike) list.push(finding('info', 'kindcheck.graph.alike.untried'));
      else if (alike.length) list.push(finding('info', 'kindcheck.graph.alike', { n: alike.length, names: alike.slice(0, 6).map((g) => `${g.name} (${g.ids.length})`).join(', ') }, alike.flatMap((g) => g.ids.map((x) => ids.get(x)).filter(Boolean).map(node))));
      return [{ id: 'graph', title: 'kindcheck.graph.title', findings: list }];
    }

    // ---- documents and pictures --------------------------------------------------------------------------------------
    function documents(meta, rows) {
      const withText = new Map();
      for (const r of rows) if (str(r.text).trim()) { const d = str(r.dokument); if (!withText.has(d)) withText.set(d, new Set()); withText.get(d).add(Number(r.sida) || 0); }
      const noText = []; const pagesWithout = [];
      for (const d of Array.isArray(meta.documents) ? meta.documents : []) {
        const name = str(d.name); const pages = Number(d.pages) || 0;
        const got = withText.get(name);
        if (!got || !got.size) { noText.push({ dokument: name, sida: 1, label: name }); continue; }
        for (let p = 1; p <= pages; p++) if (!got.has(p)) pagesWithout.push({ dokument: name, sida: p, label: `${name}, ${p}` });
      }
      const list = [];
      if (noText.length) list.push(finding('warn', 'kindcheck.document.notext', { n: noText.length }, noText));
      if (pagesWithout.length) list.push(finding('info', 'kindcheck.document.pages', { n: pagesWithout.length }, pagesWithout));
      if (!list.length) list.push(finding('ok', 'kindcheck.document.ok', { n: (meta.documents || []).length }));
      return [{ id: 'text', title: 'kindcheck.document.title', findings: list }];
    }
    function images(rows) {
      const obj = (r) => ({ fil: str(r.fil), label: str(r.fil) });
      const noPlace = rows.filter((r) => !(Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lon)) && str(r.lat) !== '' && str(r.lon) !== '')).map(obj);
      const noTime = rows.filter((r) => !str(r.datum).trim()).map(obj);
      const list = [];
      if (noPlace.length) list.push(finding('info', 'kindcheck.images.noplace', { n: noPlace.length }, noPlace));
      if (noTime.length) list.push(finding('info', 'kindcheck.images.notime', { n: noTime.length }, noTime));
      if (!list.length) list.push(finding('ok', 'kindcheck.images.ok', { n: rows.length }));
      return [{ id: 'pictures', title: 'kindcheck.images.title', findings: list }];
    }

    /**
     * The checks of a dataset's kind (data/kinds' `checker`): its sections of findings.
     * @param {any} meta the dataset @param {string} checker plan, layers, graph, document or images
     * @returns {Promise<Array<{id: string, title: string, findings: any[]}>>}
     */
    async function run(meta, checker) {
      const rows = await rowsOf(meta.id);
      // The plan's facts as they are now: the shell's record of them follows a moment after a change.
      if (checker === 'plan') meta = Object.assign({}, meta, await datasets.ensureOpen(meta.id).then((x) => ({ plan: x.meta.plan || meta.plan, planWork: x.meta.planWork })));
      if (checker === 'plan') return meta.plan && meta.plan.slag === 'oversiktsplan' ? comprehensivePlan(rows, meta) : detailedPlan(rows, meta);
      if (checker === 'layers') return layers(meta, rows);
      if (checker === 'graph') return graph(meta.id, rows);
      if (checker === 'document') return documents(meta, rows);
      if (checker === 'images') return images(rows);
      return [];
    }
    return { NATSPEC_TRIED, NATSPEC_PARTLY, inXplan, run, geometryProblem, selfCrossing, detailedPlan, planStructure, comprehensivePlan, layers, graph, documents, images, SAMPLES, GAP_SHARE, metres };
  });
})();
