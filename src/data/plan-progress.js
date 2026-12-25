// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Several older plans being digitised (P-1060): where each plan stands, what it leaves to answer, how it lies to its neighbours, plans
 * made from the rows of a table or an open list, and the machine's own step run one plan at a time. The list is no file of its own:
 * each plan is a dataset with its working notes (data/plan-work), and the list is read out of them each time.
 *
 * What the machine finds is proposals in each plan's notes (data/plan-proposals). A person approves them in the plan itself, one plan
 * at a time; nothing here changes what a plan says.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-progress', ['data/datasets', 'data/plan-work', 'data/plan-exchange', 'data/geo', 'data/clip-shapes', 'data/plan-slivers'], (datasets, work, exchange, geo, clipShapes, slivers) => {
    const t = (key, params) => D.t(key, params);
    const STEPS = Object.freeze(['papers', 'read', 'sheet', 'provisions', 'find', 'boundary', 'uses', 'properties', 'review', 'facts', 'check']);
    /** The steps the person ticks off; the others are done when the plan has what they ask for. */
    const TICKED = Object.freeze(['read', 'check']);
    /** Metres: plans without a common boundary lie at least this far apart (Lantmäteriet's requirements on a plan file). */
    const APART = 3;
    /** Metres: boundaries nearer than this are the same, as far as a plan file asks. */
    const SAME = 0.1;
    /** Rows of a list made into plans in one go at most, and rows of it looked at. */
    const MOST = 50; const ROWS = 20000;
    const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
    const metres = (v) => `${D.require('ui/i18n').formatNumber(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;
    const isArea = (r) => /Polygon$/.test(String((geo.parseGeometry(r.geometri) || {}).type || ''));
    /** The plan's boundary among its rows, or null. @param {any[]} rows */
    const boundaryOf = (rows) => rows.find((r) => r.objekttyp === 'planomrade' && isArea(r)) || null;

    // ---- where a plan stands ----------------------------------------------------------------------------------------
    /** What there is to review, and how much of it is left and unsure. @param {{notes: any, rows: any[]}} plan */
    function counts(plan) { const list = work.reviews(plan.notes, plan.rows); return { all: list.length, left: list.filter((x) => !x.state).length, unsure: list.filter((x) => x.state === 'unsure').length }; }
    /**
     * A step's state: `done`, `warn` something the person has to answer, or neither; with a few words.
     * @param {string} id one of STEPS @param {{notes: any, rows: any[], info: any}} plan the notes from data/plan-work, the plan's rows and `_meta.plan`
     * @returns {{state: ''|'done'|'warn', text: string}}
     */
    function stateOf(id, plan) {
      const n = plan.notes; const info = plan.info || {}; const rows = plan.rows;
      if (TICKED.includes(id)) return { state: n.steps[id] ? 'done' : '', text: '' };
      if (id === 'papers') { const has = exchange.writeDecisionDocuments(info).some((d) => d.innehall.includes('plankarta')); return { state: has ? 'done' : '', text: '' }; }
      if (id === 'sheet') { const last = n.scans[n.scans.length - 1]; return !last ? { state: '', text: '' } : { state: 'done', text: last.sigma === null ? t('plandig.sheet.noerror') : t('plandig.sheet.error', { m: metres(last.sigma) }) }; }
      if (id === 'provisions') { const left = n.provisions.filter((p) => !p.choice).length; return { state: n.provisions.length && !left ? 'done' : left ? 'warn' : '', text: n.provisions.length ? t('plandig.provisions.count', { n: n.provisions.length - left, all: n.provisions.length }) : '' }; }
      if (id === 'find') { const all = n.found.filter((f) => f.key !== 'read').flatMap((f) => f.areas); return { state: '', text: all.length ? t('planfind.state', { n: all.filter((a) => (a.as || []).length || a.out).length, all: all.length }) : '' }; }
      if (id === 'boundary') {
        if (!boundaryOf(rows)) return { state: '', text: '' };
        const out = n.outside; return !out.drawn ? { state: 'warn', text: t('plandig.boundary.unasked') } : out.drawn === 'yes' && !out.moved ? { state: 'warn', text: t('plandig.boundary.unmoved') } : { state: 'done', text: '' };
      }
      if (id === 'uses' || id === 'properties') {
        const kind = id === 'uses' ? 'anvandning' : 'egenskap'; const list = n.provisions.filter((p) => p.kind === kind && p.choice && p.choice !== 'out'); const left = list.filter((p) => !work.drawn(rows, p).length).length;
        return list.length ? { state: left ? '' : 'done', text: t('plandig.drawn.count', { n: list.length - left, all: list.length }) } : { state: id === 'uses' && rows.some((r) => r.objekttyp === kind) ? 'done' : '', text: '' };
      }
      if (id === 'review') { const c = counts(plan); return { state: !c.all ? '' : c.left ? 'warn' : 'done', text: c.all ? t('planreview.step', { n: c.all - c.left, all: c.all }) + (c.unsure ? ', ' + t('planreview.step.unsure', { n: c.unsure }) : '') : '' }; }
      const missing = exchange.missing(info).length; return { state: missing ? '' : 'done', text: missing ? t('plandig.facts.count', { n: missing }) : '' };
    }
    /** The step to go on with: the first that is not done, '' when all are. The machine's search is a help, no step that holds up. @param {any} plan */
    const next = (plan) => STEPS.find((id) => id !== 'find' && stateOf(id, plan).state !== 'done') || '';
    /** How many things of a plan wait for an answer: provisions, the boundary's place, and what is not reviewed or is marked as unsure. @param {any} plan */
    function questions(plan) { const c = counts(plan); return plan.notes.provisions.filter((p) => !p.choice).length + (stateOf('boundary', plan).state === 'warn' ? 1 : 0) + c.left + c.unsure; }

    /** Whether a dataset is an older plan in force made to be digitised, or one that is being so. @param {any} ds */
    const isOld = (ds) => !!ds && ds.kind === 'plan' && !!ds.plan && ds.plan.slag === 'detaljplan' && ds.plan.format === 'detaljplan-ny' && str(ds.plan.status) === 'laga kraft';
    /** One plan with its notes and rows. @param {string} id @returns {Promise<{id: string, name: string, info: any, notes: any, rows: any[]}>} */
    async function read(id) {
      const handle = await datasets.ensureOpen(id); const names = (await datasets.columns(id)).map((c) => c.name);
      return { id, name: handle.meta.name, info: handle.meta.plan || {}, notes: work.normalize(handle.meta.planWork), rows: (await datasets.allRows(id)).map((r) => /** @type {any} */ (Object.fromEntries(names.map((n, i) => [n, r[i]])))) };
    }
    const dayOf = (info) => str((info || {}).datumLagakraft || (info || {}).datumAntagande).slice(0, 10);

    // ---- neighbours -------------------------------------------------------------------------------------------------
    async function turfOf() { const g = /** @type {any} */ (globalThis); if (!g.turf) await D.assets.loadVendorScript('vendor/turf/turf.min.js'); if (!g.turf) throw new Error(t('geo.err.load')); return clipShapes.safe(g.turf, 1); }
    const ringArea = (r) => { let s = 0; for (let i = 0; i + 1 < r.length; i++) s += (r[i][0] - r[0][0]) * (r[i + 1][1] - r[0][1]) - (r[i + 1][0] - r[0][0]) * (r[i][1] - r[0][1]); return Math.abs(s) / 2; };
    const around = (polys) => polys.reduce((v, rings) => v + rings.reduce((u, r) => u + r.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - r[i - 1][0], p[1] - r[i - 1][1]) : 0), 0), 0), 0);
    const sizeOf = (polys) => polys.reduce((v, rings) => v + rings.reduce((u, r, i) => u + (i ? -1 : 1) * ringArea(r), 0), 0);
    /** A plan's boundary in metres (SWEREF 99 TM), before it is drawn the open list's outline (`rough`), or null. @param {{id: string, name: string, info: any, notes?: any, rows: any[]}} plan */
    function shapeOf(plan) {
      const row = boundaryOf(plan.rows); const rough = !row; const g = /** @type {any} */ (row ? geo.parseGeometry(row.geometri) : plan.notes && plan.notes.outline); if (!g) return null;
      const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((rings) => rings.map((ring) => ring.map((p) => geo.wgs84ToSweref(p[0], p[1])))); const box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const rings of polys) for (const p of rings[0]) { box[0] = Math.min(box[0], p[0]); box[1] = Math.min(box[1], p[1]); box[2] = Math.max(box[2], p[0]); box[3] = Math.max(box[3], p[1]); }
      return { id: plan.id, name: plan.name, day: dayOf(plan.info), rough, polys, box, area: sizeOf(polys) };
    }
    /** The least distance between two boundaries that do not cross: from each corner to the other's sides. */
    function between(a, b) {
      let best = Infinity;
      for (const [p, q] of [[a, b], [b, a]]) for (const rings of p.polys) for (const ring of rings) for (const [x, y] of ring) {
        if (x < q.box[0] - APART || x > q.box[2] + APART || y < q.box[1] - APART || y > q.box[3] + APART) continue;
        for (const rs of q.polys) for (const r of rs) for (let i = 0; i + 1 < r.length; i++) { const [dx, dy] = [r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1]]; const l = dx * dx + dy * dy; const k = l ? Math.max(0, Math.min(1, ((x - r[i][0]) * dx + (y - r[i][1]) * dy) / l)) : 0; const d = Math.hypot(x - r[i][0] - k * dx, y - r[i][1] - k * dy); if (d < best) best = d; }
      }
      return best;
    }
    /**
     * How plans lie to one another, for each pair that overlaps, that has a gap along a common boundary drawn twice (P-1293), or that lies
     * nearer than 3 metres without a common boundary. Where one of them has only the open list's outline (P-1292), which is an overview,
     * the pair is `rough`: an overlap wider than those 3 metres, or `beside`, and nothing is said of gaps and distances.
     * @param {Array<{id: string, name: string, info: any, notes?: any, rows: any[]}>} plans plans in force
     * @returns {Promise<Array<{kind: 'overlap'|'gap'|'near'|'beside', rough: boolean, a: any, b: any, area: number, share: number, distance: number}>>} a is the older of the two where
     *   their days tell; area: the overlap in square metres; share: how much of the older plan it is, 0 to 1;
     *   distance: between the boundaries, or the gap's widest
     */
    async function neighbours(plans) {
      const shapes = /** @type {any[]} */ (plans.map(shapeOf).filter(Boolean)); const out = []; let turf = /** @type {any} */ (null); let since = performance.now();
      for (let i = 0; i < shapes.length; i++) for (let j = i + 1; j < shapes.length; j++) {
        let [a, b] = [shapes[i], shapes[j]]; if (a.box[0] > b.box[2] + APART || b.box[0] > a.box[2] + APART || a.box[1] > b.box[3] + APART || b.box[1] > a.box[3] + APART) continue;
        if (a.day && b.day && a.day > b.day) [a, b] = [b, a];
        if (performance.now() - since > 30) { await new Promise((res) => setTimeout(res, 0)); since = performance.now(); }
        const rough = a.rough || b.rough; turf = turf || await turfOf(); const feature = (s) => turf.feature({ type: 'MultiPolygon', coordinates: s.polys }); const got = turf.intersect(turf.featureCollection([feature(a), feature(b)]));
        const parts = got ? (got.geometry.type === 'Polygon' ? [got.geometry.coordinates] : got.geometry.coordinates).filter((p) => 2 * sizeOf([p]) / Math.max(1, around([p])) > (rough ? APART : SAME)) : []; const area = sizeOf(parts);
        if (area >= 1) { out.push({ kind: /** @type {'overlap'} */ ('overlap'), rough, a, b, area, share: Math.min(1, area / Math.max(1, a.area)), distance: 0 }); continue; }
        const distance = got ? 0 : between(a, b);
        if (rough) { if (distance <= APART) out.push({ kind: /** @type {'beside'} */ ('beside'), rough, a, b, area: 0, share: 0, distance }); continue; }
        // Boundaries that meet somewhere are one boundary drawn twice: what is open between them is no distance between plans but a gap.
        if (distance <= SAME) { const of = (s) => ({ row: s, polys: s.polys, box: s.box }); const gap = slivers.find([of(a), of(b)], []).pairs.find((x) => x.kind === 'gap'); if (gap && gap.width > SAME) out.push({ kind: /** @type {'gap'} */ ('gap'), rough, a, b, area: 0, share: 0, distance: gap.width }); continue; }
        if (distance < APART) out.push({ kind: /** @type {'near'} */ ('near'), rough, a, b, area: 0, share: 0, distance });
      }
      return out;
    }

    // ---- plans from a table or an open list -------------------------------------------------------------------------
    const FIELDS = Object.freeze(['beteckning', 'namn', 'typ', 'lagakraft', 'yta']);
    const NAMES = { beteckning: /^(akt(bet(eckning)?|nr|nummer|id)?|plan(nr|nummer|beteckning|id)|beteckning)$/, namn: /^(popul(a|ä)rnamn?|plannamn|namn|name)$/, typ: /^(kategori|plantyp|typ|slag|planslag)$/, lagakraft: /^(lagakraft(s?datum)?|laga_kraft(_?datum)?|datum_?laga_?kraft)$/, yta: /^(geometri|geometry|geom|the_geom|geo_shape|shape|wkt)$/ };
    /** The columns of a table that name the plan, by their names; '' for those not told: a day that does not say what it is the day of is left to the person. @param {Array<{name: string}>} columns @returns {Record<string, string>} */
    function guess(columns) { const plain = (n) => n.toLowerCase().replace(/[\s-]+/g, '_'); return Object.fromEntries(FIELDS.map((f) => [f, (columns.find((c) => NAMES[f].test(plain(c.name))) || { name: '' }).name])); }
    /** A day out of a cell: 1966-05-04, 19660504, 1966/05/04 or a time after it; '' for anything else. @param {any} v */
    function day(v) { const m = /^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})(?!\d)/.exec(str(v)); if (!m) return ''; const d = `${m[1]}-${m[2]}-${m[3]}`; const at = new Date(d + 'T00:00:00Z'); return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === d ? d : ''; }
    /**
     * The plans a table lists: those with a designation or a name, each once; a plan on several rows has the areas of them all.
     * @param {string} id the table's dataset @param {Record<string, string>} by from guess, or as the person chose
     * @returns {Promise<Array<{beteckning: string, namn: string, typ: string, lagakraft: string, yta: any}> & {unplaced: number}>} yta: the area in WGS 84 (data/plan-work outline) or null; typ '' when the cell says none of a plan's types;
     *   undated: what the cell for the day says when it is no whole day, as only a year (G635); unplaced: how many areas are in a coordinate system that neither the cell nor the table names, or that the app does not know (P-1363)
     */
    async function listed(id, by) {
      const names = (await datasets.columns(id)).map((c) => c.name); const at = Object.fromEntries(FIELDS.map((f) => [f, by[f] ? names.indexOf(by[f]) : -1])); const seen = new Map(); const out = Object.assign(/** @type {any[]} */ ([]), { unplaced: 0 }); const system = geo.crsOfMeta(await datasets.get(id));
      const areaOf = (v) => {
        let g = null; try { g = geo.parseGeometry(v); } catch (_e) { /* no area */ } if (!g) return null;
        if (geo.isProjected([g])) { const own = /^\s*SRID=(\d+)/i.exec(str(v)); const crs = own ? Number(own[1]) : system; g = crs && geo.knownCrs(crs) ? geo.toWgs84(g, crs) : null; if (!g || geo.isProjected([g])) { out.unplaced++; return null; } }
        return work.outline(g);
      };
      for (const r of await datasets.query(id, { limit: ROWS })) {
        const cell = (f) => (at[f] < 0 ? '' : str(r[at[f]])); const typ = cell('typ').toLowerCase(); const one = { beteckning: cell('beteckning').slice(0, 64), namn: cell('namn').replace(/\s+/g, ' ').slice(0, 200), typ: exchange.PLAN_TYPES.includes(typ) ? typ : '', lagakraft: day(cell('lagakraft')), yta: areaOf(cell('yta')) }; if (cell('lagakraft') && !one.lagakraft) /** @type {any} */ (one).undated = cell('lagakraft').slice(0, 40);
        const key = one.beteckning || one.namn; if (!key) continue; const had = seen.get(key); if (!had) { seen.set(key, one); out.push(one); continue; }
        if (one.yta) had.yta = work.outline({ type: 'MultiPolygon', coordinates: (had.yta ? had.yta.coordinates : []).concat(one.yta.coordinates.filter((p) => !had.yta || !had.yta.coordinates.some((q) => JSON.stringify(q) === JSON.stringify(p)))) }) || had.yta;
      }
      return out;
    }
    /**
     * Older plans made from what a list says, one dataset each; a designation the workspace already has is passed over.
     * @param {Array<{beteckning: string, namn: string, typ: string, lagakraft: string, yta?: any}>} list from listed
     * @param {{kommunkod?: string, signal?: AbortSignal, onStep?: (done: number, all: number) => void}} [o]
     * @returns {Promise<{made: any[], had: string[]}>}
     */
    async function make(list, o = {}) {
      if (list.length > MOST) throw new Error(t('planlist.err.most', { n: MOST }));
      const have = new Set((await datasets.list()).filter((d) => d.kind === 'plan' && d.plan).map((d) => str(d.plan.beteckning)).filter(Boolean)); const made = []; const had = [];
      for (const x of list) {
        if (o.signal && o.signal.aborted) break;
        if (x.beteckning && have.has(x.beteckning)) { had.push(x.beteckning); continue; }
        const one = await D.require('data/plan-new').createDetailed({ name: x.namn || x.beteckning, beteckning: x.beteckning, kommunkod: o.kommunkod || '', kind: 'older', typ: x.typ || 'detaljplan', datumLagakraft: x.lagakraft });
        if (x.yta) await work.write(one.id, { outline: x.yta });
        made.push(one);
        if (x.beteckning) have.add(x.beteckning); if (o.onStep) o.onStep(made.length + had.length, list.length);
      }
      return { made, had };
    }

    // ---- the machine's step ------------------------------------------------------------------------------------------
    /** The sheets of a plan that have their place and where no areas have been looked for. @param {any} notes */
    const waiting = (notes) => { const { keyOf } = D.require('data/plan-scan'); return notes.scans.filter((x) => x.raster && !notes.found.some((f) => f.key === keyOf(x))); };
    /**
     * The areas looked for in the sheets of several plans, one plan at a time. What is found are proposals in each plan's notes; a
     * plan that fails is said and the next goes on. Stopped, the plans already done keep what was found.
     * @param {string[]} ids @param {{signal?: AbortSignal, onStep?: (x: {id: string, at: number, all: number}) => void}} [o]
     * @returns {Promise<{done: Array<{id: string, n: number}>, failed: Array<{id: string, error: string}>, none: string[], stopped: boolean}>} none: the plans without a sheet to look in
     */
    async function run(ids, o = {}) {
      const out = { done: /** @type {any[]} */ ([]), failed: /** @type {any[]} */ ([]), none: /** @type {string[]} */ ([]), stopped: false }; const proposals = D.require('data/plan-proposals'); let at = 0;
      for (const id of ids) {
        if (o.signal && o.signal.aborted) { out.stopped = true; break; }
        if (o.onStep) o.onStep({ id, at: at++, all: ids.length });
        try {
          const sheets = waiting(await work.read(id)); if (!sheets.length) { out.none.push(id); continue; }
          let n = 0; for (const kept of sheets) n += (await proposals.find(id, kept, { signal: o.signal })).areas.filter((a) => a.id !== 'plan').length;
          out.done.push({ id, n });
        } catch (err) { if (err && err.name === 'AbortError') { out.stopped = true; break; } out.failed.push({ id, error: String((err && err.message) || err) }); }
      }
      return out;
    }

    return { STEPS, TICKED, APART, MOST, FIELDS, stateOf, counts, next, questions, isOld, read, dayOf, boundaryOf, neighbours, guess, day, listed, make, waiting, run };
  });
})();
