// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A scan against a model, element by element (P-239, P-155): the points of a point cloud (LAS, LAZ, E57, PLY; at most the
 * two million it shows, the noise classes left out) or a phone's scanned surface (OBJ, STL, glTF, USDZ, PLY …), on which points are laid, laid in the model's coordinates and measured against its surfaces in a worker
 * (analysis/cloud-core). An element is within, a warning or outside by the distance 95 percent of its points keep (P95), so that a
 * few stray points decide nothing; with fewer than FEW points it is not judged. The answer has the form of model health, and `tableOf`
 * gives every element as a row.
 *
 * What it cannot tell is said with it: a point beyond the reach is taken for something else, so an element that stands further off
 * than that, or was hidden from the scanner, has few points or none. The limits are the app's own values, which the person can change.
 *
 * A cloud with a coordinate system is laid on the model by the model's georeference (data/plan-check placementOf); one without is
 * taken to be in the model's own coordinates. One linked to the model and placed by hand (data/model-links, P-436) lies where it was placed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/cloud-checks', ['data/datasets', 'data/model', 'data/geo', 'analysis/model-health', 'engines/ifc-said', 'analysis/cloud-core', 'platform/worker-parts'], (datasets, model, geo, health, ifc, core, workerParts) => {
    const CHECKS = [{ id: 'C01', severity: 'major' }, { id: 'C02', severity: 'minor' }, { id: 'C03', severity: 'minor' }];
    const STATUS = { C01: ['outside'], C02: ['warning'], C03: ['none', 'few'] };
    /** The app's own values in metres: within, a warning up to, and how far from an element a point still is of it. */
    const LIMITS = { ok: 0.02, warn: 0.05, reach: 0.15 };
    /** The least points an element is judged by. */
    const FEW = 30;
    const EXAMPLES = 20;
    /** Low noise and high noise (LAS 1.4). */
    const NOISE = new Set([7, 18]);
    const LEFT_OUT = new Set(['IFCSPACE', 'IFCOPENINGELEMENT', 'IFCOPENINGSTANDARDCASE', 'IFCANNOTATION', 'IFCGRID', 'IFCVIRTUALELEMENT', 'IFCSPATIALZONE', 'IFCSITE']);
    /** How far from a surface a point is taken to be of it when the scan is laid on the model, in metres: a scan placed by eye. */
    const FIT_REACH = 0.5;
    /** Coordinates over this are a map's, not a model's own (m). */
    const LARGE = 50000;
    const CLOUDS = new Set(['las', 'laz', 'e57', 'ply']);
    const SURFACES = new Set(['obj', 'stl', 'gltf', 'glb', 'usd', 'dae', '3mf', 'ply']);

    /** The scans of a list of datasets, the point clouds before the surfaces; Gaussian splats are no measured points. @param {any[]} list */
    function cloudsOf(list) {
      const models = (list || []).filter((d) => d && !d.trashed && d.kind === 'model' && d.model && !d.model.splats);
      const surface = (d) => Number(d.model.triangles) > 0;
      return models.filter((d) => CLOUDS.has(d.model.format) && !surface(d)).concat(models.filter((d) => SURFACES.has(d.model.format) && surface(d)));
    }
    /**
     * What takes a scan placed by hand to the model, as three rows of four for analysis/cloud-core. @param {number[]} m the matrix the 3D
     * view draws it with (data/model-links movedMatrix: Y up, column by column) @param {any} facts the scan's `model`: what its points were moved by
     */
    function placedBy(m, facts) {
      const o = (facts && facts.origin) || [0, 0, 0]; const from = facts && facts.up === 'y' ? [o[0], -o[2], o[1]] : o;
      const rows = [[m[0], -m[8], m[4], m[12]], [-m[2], m[10], -m[6], -m[14]], [m[1], -m[9], m[5], m[13]]];
      return rows.flatMap((r) => [r[0], r[1], r[2], r[3] - r[0] * from[0] - r[1] * from[1] - r[2] * from[2]]);
    }
    /** The place given by hand to a scan linked to the model, null without one, and what its own coordinates give (`base`), as the 3D view has them. @param {string} modelId @param {any} cloud @param {boolean} [always] the base also without a place */
    async function placing(modelId, cloud, always = false) {
      const [links, draw] = await D.ensure(['draw'], () => [D.require('data/model-links'), D.require('viz/model-draw')]);
      const given = (await links.places(modelId))[cloud.id];
      const linked = (await links.read(modelId)).includes(cloud.id); const place = linked && given ? given : null;
      if (!place && !always) return { place, base: null, links };
      const placed = (await links.placedFiles(modelId, { ids: [cloud.id] }))[1].placed.matrix;
      const moved = (cloud.model.origin || []).some((v) => Number(v));
      const base = placed || (moved ? links.meshShift(cloud, await draw.meshesOf(modelId), await links.meshesOf(cloud.id)) : null);
      return { place, base, links };
    }
    /** A place moved by what the core's fit gives, so that the scan lies there when it is drawn and measured again. @param {any} at placing's answer @param {any} cloud @param {any} fit */
    function movedPlace(at, cloud, fit) {
      const place = Object.assign({}, at.links.NO_PLACE, at.place || {}); const rows = (p) => placedBy(at.links.movedMatrix(at.base, p), cloud.model);
      const was = rows(place); const c = Math.cos(fit.turn); const s = Math.sin(fit.turn); const o = fit.about; const x = was[3] - o[0]; const y = was[7] - o[1];
      const to = [o[0] + c * x - s * y + fit.move[0], o[1] + s * x + c * y + fit.move[1], was[11] + fit.move[2]];
      const next = Object.assign({}, place, { turn: place.turn + fit.turn * 180 / Math.PI }); const now = rows(next);
      return Object.assign(next, { x: next.x + to[0] - now[3], y: next.y + to[1] - now[7], z: next.z + to[2] - now[11] });
    }

    /**
     * What takes a point of the cloud to the model: [a, b, c, d, e, f, dz] (analysis/cloud-core), or null when the systems cannot be
     * joined. @param {any} place data/plan-check placementOf, or null @param {number|null} code the cloud's plane system, or null
     * @param {number[]} about a point of the model, near which the maps are taken as plane
     */
    function frameOf(place, code, about = [0, 0]) {
      if (!code) return [1, 0, 0, 0, 1, 0, 0];
      if (!place) return null;
      const to = (x, y) => { const tm = place.toTM(x, y); if (code === 3006) return tm; const ll = geo.swerefToWgs84(tm[0], tm[1], 3006); return geo.fromWgs84(ll[0], ll[1], code); };
      const R = 100; const p = to(about[0], about[1]); const q = to(about[0] + R, about[1]); const r = to(about[0], about[1] + R);
      if (!p || !q || !r || ![...p, ...q, ...r].every(Number.isFinite)) return null;
      const a = (q[0] - p[0]) / R; const b = (r[0] - p[0]) / R; const c = (q[1] - p[1]) / R; const d = (r[1] - p[1]) / R; const det = a * d - b * c;
      if (!(Math.abs(det) > 1e-9)) return null;
      const m = [d / det, -b / det, -c / det, a / det];
      return [m[0], m[1], about[0] - m[0] * p[0] - m[1] * p[1], m[2], m[3], about[1] - m[2] * p[0] - m[3] * p[1], -(Number(place.z0) || 0)];
    }
    /** The core in a worker of its own, which ends with the answer. @param {any} input @param {ArrayBuffer[]} transfer @returns {Promise<any>} */
    const compute = (input, transfer) => workerParts.compute('cloud-checks', core.source, 'dataspatiumCloudCore', input, transfer);

    /**
     * Measure a cloud against a model. @param {string} modelId @param {{cloudId: string, ok?: number, warn?: number, reach?: number}} o metres
     * @returns {Promise<any>} as analysis/model-health `run`, with `elements` (the core's, with class, name, storey and GlobalId),
     *   `cloud`, `cloudId`, `limits`, `points`, `inside`, `near`, `placed` (whether the cloud was laid by its coordinate system), `byHand` and `surface`
     */
    async function run(modelId, o) {
      const t0 = performance.now();
      const got = await gather(modelId, o); const { ds, cloud, rows, code, matrix, input } = got; const { ok, warn, reach } = input;
      const raw = await compute(input, got.transfer);
      if (!raw.inside) throw new Error(got.away);
      return resultOf(raw, { datasetId: modelId, name: ds.name, seconds: Math.round((performance.now() - t0) / 100) / 10, rows, cloud: cloud.name, cloudId: cloud.id, limits: { ok, warn, reach }, placed: !!code, byHand: !!matrix, surface: !!input.triangles,
        thinned: Number(cloud.model.step) > 1 ? Number(cloud.model.step) : 0 });
    }
    /**
     * How the scan would lie best on the model (P-835): a small move and a turn about the vertical from where the 3D view has it. Nothing
     * is changed; `lay` keeps the place when the person has said yes. @param {string} modelId @param {{cloudId: string, ok?: number}} o
     * @returns {Promise<{place: any, move: number[], distance: number, turn: number, before: any, after: any, loose: boolean[], points: number, better: boolean, sure: boolean, ok: number}>}
     *   `move` that of the scan's middle in metres, `turn` in degrees; before and after: the `middle` distance and the share `within` ok
     */
    async function fit(modelId, o) {
      const got = await gather(modelId, Object.assign({}, o, { reach: FIT_REACH }), true);
      const raw = await compute(Object.assign(got.input, { fit: true, most: 200000 }), got.transfer); const f = raw.fit;
      if (!raw.inside) throw new Error(got.away);
      if (!f || !f.move) throw new Error(D.t('cloudcheck.fit.err.few', { reach: FIT_REACH * 1000 }));
      return { place: movedPlace(got.at, got.cloud, f), move: f.move, distance: Math.hypot(f.move[0], f.move[1], f.move[2]), turn: f.turn * 180 / Math.PI, before: f.before, after: f.after, loose: f.loose, points: f.points,
        better: f.after.middle < f.before.middle - 0.0005 || f.after.within > f.before.within + 0.01, sure: f.after.middle <= LIMITS.warn && f.after.within >= 0.25, ok: got.input.ok };
    }
    /** Keeps a scan's place in the model, linking it when it is not. @param {string} modelId @param {string} cloudId @param {any} place @returns {Promise<() => Promise<void>>} what puts it back */
    async function lay(modelId, cloudId, place) {
      const links = await D.ensure(['draw'], () => D.require('data/model-links'));
      const before = await links.read(modelId); const had = (await links.places(modelId))[cloudId] || null;
      if (!before.includes(cloudId) && !(await links.write(modelId, before.concat(cloudId))).includes(cloudId)) throw new Error(D.t('cloudcheck.fit.err.links', { n: links.MOST }));
      await links.setPlace(modelId, cloudId, place);
      return async () => { await links.setPlace(modelId, cloudId, had); if (!before.includes(cloudId)) await links.write(modelId, (await links.read(modelId)).filter((id) => id !== cloudId)); };
    }
    /**
     * A table's measured points: `left` the rows that could not be read, `large` whether the numbers are a map's, and `turned` when the
     * first column held the north, as x does in Swedish surveying. That is only taken so where it cannot be anything else in Sweden.
     * @param {any} terrain data/terrain-source @param {any} ds
     */
    async function tablePoints(terrain, ds) {
      const { points, left } = await terrain.readTable(ds); if (!points.length) throw new Error(D.t('linedev.err.table.empty'));
      let turned = true; let large = false;
      for (let i = 0; i < points.length; i += 3) { if (!(points[i] > 6000000 && points[i] < 7800000 && points[i + 1] > 0 && points[i + 1] < 1900000)) turned = false; if (Math.abs(points[i]) > LARGE || Math.abs(points[i + 1]) > LARGE) large = true; }
      if (turned) for (let i = 0; i < points.length; i += 3) { const x = points[i]; points[i] = points[i + 1]; points[i + 1] = x; }
      return { points, left, turned, large };
    }
    /** What the core needs of a model and a scan (also for analysis/line-deviation). @param {string} modelId @param {any} o as `run` @param {boolean} [viewed] the scan from where the 3D view has it, also without a place by hand */
    async function gather(modelId, o, viewed = false) {
      const [ds, cloud] = await Promise.all([datasets.get(modelId), datasets.get(o.cloudId)]);
      const original = ds ? await model.original(modelId) : null;
      if (!original) throw new Error(D.t('clash.err.nofile', { name: ds ? ds.name : modelId }));
      if (!cloud) throw new Error(D.t('cloudcheck.err.cloud'));
      const bytes = original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes);
      const [terrain, planCheck] = await D.ensure(['kontrollera'], () => [D.require('data/terrain-source'), D.require('data/plan-check')]);
      const table = terrain.kindOf(cloud) === 'table' ? await tablePoints(terrain, cloud) : null;
      const at = table ? { place: null, base: null, links: null } : await placing(modelId, cloud, viewed);
      const matrix = at.place || viewed ? placedBy(at.links.movedMatrix(at.base, at.place || at.links.NO_PLACE), cloud.model) : null;
      let crs = matrix ? '' : terrain.crsOf(cloud);
      if (crs && !geo.knownCrs(crs)) throw new Error(D.t(table ? 'linedev.err.table.crs' : 'cloudcheck.err.crs', { crs }));
      let code = crs ? geo.crsCode(crs) : null; const own = !crs;
      let place = code || (table && table.large) ? await planCheck.placeOf(modelId) : null;
      // An address gives a place to some ten metres, which is no place to hold measured points against.
      if (code && (!place || (table && place.from !== 'map'))) throw new Error(D.t(table ? 'linedev.err.table.place' : 'cloudcheck.err.place'));

      const { engine } = await datasets.ensureOpen(modelId);
      const r = await engine.exec('select id, guid, typ, namn, vaning from data');
      const rows = new Map(((r[0] && r[0].values) || []).map((x) => [Number(x[0]), { guid: String(x[1] || ''), typ: String(x[2] || ''), namn: String(x[3] || ''), storey: String(x[4] || '') }]));
      const types = Array.from(new Set(Array.from(rows.values(), (x) => x.typ.toUpperCase()))).filter((x) => x && !LEFT_OUT.has(x));
      const items = (await ifc.bodies(bytes, types)).filter((b) => b.ix.length >= 3);
      if (!items.length) throw new Error(D.t('cloudcheck.err.empty'));
      const about = [items[0].pos[0], items[0].pos[1]];
      // A table without a system whose numbers are the map's, beside a model that has small ones, is in the model's map system.
      if (table && own) { if (place && place.from === 'map' && !about.some((v) => Math.abs(v) > LARGE)) { crs = place.crs; code = geo.crsCode(crs); } else place = null; }
      const frame = frameOf(place, code, about);
      if (!frame) throw new Error(D.t('cloudcheck.err.crs', { crs }));

      const mesh = table ? { points: table.points, codes: null, triangles: [] } : await terrain.meshOf(cloud);
      let points = mesh.points;
      if (mesh.codes && mesh.codes.some((c) => NOISE.has(c))) {
        const kept = new Float64Array(points.length); let n = 0;
        for (let i = 0; i < mesh.codes.length; i++) if (!NOISE.has(mesh.codes[i])) { kept[n++] = points[i * 3]; kept[n++] = points[i * 3 + 1]; kept[n++] = points[i * 3 + 2]; }
        points = kept.slice(0, n);
      }
      const ok = Number(o.ok) || LIMITS.ok; const warn = Math.max(ok, Number(o.warn) || LIMITS.warn); const reach = Math.max(warn, Number(o.reach) || LIMITS.reach);
      const triangles = !mesh.codes && mesh.triangles.length ? mesh.triangles : null;
      const input = { items: items.map((b) => ({ id: b.id, pos: b.pos, ix: b.ix })), points, triangles, matrix, frame, ok, warn, reach, few: FEW };
      const transfer = [points.buffer].concat(triangles ? [triangles.buffer] : []).concat(items.flatMap((b) => [b.pos.buffer, b.ix.buffer]));
      return { ds, cloud, rows, code, crs, table: table ? { left: table.left, turned: table.turned, guessed: own && !!code } : null, matrix, at, input, transfer, away: D.t(code ? 'cloudcheck.err.away' : at.place ? 'cloudcheck.err.away.hand' : 'cloudcheck.err.away.own') };
    }
    /** The core's answer in model health's form, the farthest first. @param {any} raw @param {any} [info] */
    function resultOf(raw, info = {}) {
      const rows = info.rows || new Map();
      const elements = raw.elements.map((e) => Object.assign({}, e, rows.get(e.id) || { guid: '', typ: '', namn: '', storey: '' })).sort((a, b) => b.p95 - a.p95 || b.n - a.n);
      const checks = {};
      for (const c of CHECKS) {
        const list = elements.filter((e) => STATUS[c.id].includes(e.status));
        checks[c.id] = { count: list.length, level: c.id === 'C03' ? 'info' : undefined, ids: list.map((e) => e.id),
          examples: list.slice(0, EXAMPLES).map((e) => ({ id: e.id, guid: e.guid, typ: e.typ, namn: [e.namn, e.storey].filter(Boolean).join(', '), n: e.n, p95: e.p95, shift: e.shift })) };
      }
      return Object.assign(health.resultOf({ checks }, info, CHECKS), { elements, points: raw.points, inside: raw.inside, near: raw.near, cloud: info.cloud || '', cloudId: info.cloudId || '', limits: info.limits || LIMITS, placed: !!info.placed, byHand: !!info.byHand, surface: !!info.surface, thinned: info.thinned || 0,
        judged: elements.filter((e) => e.status !== 'none' && e.status !== 'few').length });
    }
    /** Every element as a row, distances in millimetres. @param {any} r run's answer */
    function tableOf(r) {
      const col = (name, type = 'number') => ({ name, type, label: D.t('cloudcheck.col.' + name) });
      const mm = (v) => Math.round(v * 10000) / 10;
      return {
        columns: [col('guid', 'text'), col('typ', 'text'), col('namn', 'text'), col('vaning', 'text'), col('bedomning', 'text'), col('punkter', 'integer'), col('p95_mm'), col('medel_mm'), col('max_mm'), col('andel_inom'), col('andel_varning'), col('andel_utanfor'), col('dx_mm'), col('dy_mm'), col('dz_mm')],
        rows: r.elements.map((e) => {
          const share = (n) => (e.n ? Math.round((n / e.n) * 1000) / 10 : null); const v = (x) => (e.n ? mm(x) : null);
          return [e.guid, e.typ, e.namn, e.storey, D.t('cloudcheck.status.' + e.status), e.n, v(e.p95), v(e.mean), v(e.max), share(e.ok), share(e.warn), share(e.n - e.ok - e.warn), v(e.shift[0]), v(e.shift[1]), v(e.shift[2])];
        }),
      };
    }
    return { CHECKS, LIMITS, FEW, cloudsOf, frameOf, placedBy, gather, run, fit, lay, resultOf, tableOf };
  });
})();
