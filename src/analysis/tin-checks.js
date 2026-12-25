// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The terrain check (Väg 20): the ground of a model (IfcGeographicElement TERRAIN, or the shape of an IfcSite; data/ifc-step `grounds`) tried for spikes, holes,
 * triangles over each other and the same triangle twice, in a worker (analysis/tin-core), with each terrain's area, heights and slope.
 * The answer has the form of model health. Each terrain is tried on its own; what could not be read or tried is in `unread` and its
 * checks are never said to have passed. Nothing is written in the file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/tin-checks', ['data/datasets', 'data/model', 'data/ifc-step', 'analysis/model-health', 'analysis/tin-core', 'platform/worker-parts'], (datasets, model, ifcStep, health, core, workerParts) => {
    const CHECKS = [{ id: 'T01', severity: 'major' }, { id: 'T02', severity: 'major' }, { id: 'T03', severity: 'major' }, { id: 'T04', severity: 'minor' }, { id: 'T05', severity: 'minor' }, { id: 'T06', severity: 'minor' }];
    const EXAMPLES = 20;
    /** How far from its neighbours' plane a corner is a spike, in metres: the app's own value, which the person can change. */
    const SPIKE = 1;
    /** Whether a model has ground to look at: a terrain, or a site with a shape of its own. @param {any} ds */
    const offered = (ds) => !!(ds && ds.model && (ds.model.siteShape || (ds.model.types || []).some((x) => x && x.name === 'IfcGeographicElement' && x.count > 0)));

    /**
     * Try a model's terrains. @param {string} modelId @param {{spike?: number}} [o] metres
     * @returns {Promise<any>} as analysis/model-health `run`, with `terrains` (the core's, named), `found` (each check's findings, with
     *   their place in the model), `limit` and `unread`
     */
    async function run(modelId, o = {}) {
      const t0 = performance.now(); const limit = Number(o.spike) > 0 ? Number(o.spike) : SPIKE;
      const [ds, original] = await Promise.all([datasets.get(modelId), model.original(modelId)]);
      if (!original) throw new Error(D.t('clash.err.nofile', { name: ds ? ds.name : modelId }));
      const got = await ifcStep.grounds(original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes));
      if (!got.terrains.length) throw new Error(D.t(got.unread ? 'tincheck.err.unread' : 'tincheck.err.none', { n: got.unread }));
      const items = got.terrains.map((x) => ({ id: x.id, points: Float64Array.from(x.points), triangles: Uint32Array.from(x.triangles), gone: Uint32Array.from(x.gone || []), poly: x.poly || 0 }));
      const raw = await workerParts.compute('tin-checks', core.source, 'dataspatiumTinCore', { items, spike: limit }, items.flatMap((x) => [x.points.buffer, x.triangles.buffer, x.gone.buffer]));
      const rows = new Map((await model.rowsOf(modelId, "select id, guid, namn from data where typ in ('IfcGeographicElement', 'IfcSite')")).map((r) => [Number(r.id), { guid: String(r.guid || ''), namn: String(r.namn || '') }]));
      for (const x of got.terrains) if (!rows.has(Number(x.id))) rows.set(Number(x.id), { guid: '', namn: x.name || '' });
      return resultOf(raw, { datasetId: modelId, name: ds ? ds.name : '', seconds: Math.round((performance.now() - t0) / 100) / 10, rows, limit, left: got.unread });
    }
    /** The core's answer as the card shows it. @param {any} raw @param {{datasetId?: string, name?: string, seconds?: number, rows: Map<number, {guid: string, namn: string}>, limit: number, left?: number}} info */
    function resultOf(raw, info) {
      const of = (id) => info.rows.get(Number(id)) || { guid: '', namn: '' };
      const unread = raw.unread.map((u) => Object.assign({ name: of(u.id).namn || '#' + u.id }, u)).concat(info.left ? [{ id: null, name: '', checks: CHECKS.map((c) => c.id), key: 'items', n: info.left }] : []);
      const left = new Set(unread.flatMap((u) => u.checks));
      const checks = Object.fromEntries(Object.entries(raw.checks).map(([id, c]) => [id, { count: c.count, ids: c.ids, level: id === 'T05' ? 'info' : '',
        examples: c.found.slice(0, EXAMPLES).map((x) => Object.assign({ typ: '', namn: of(x.id).namn, guid: of(x.id).guid }, x)) }]));
      const out = health.resultOf({ checks }, info, CHECKS);
      for (const c of out.checks) if (c.status === 'pass' && left.has(c.id)) c.status = 'unread';
      return Object.assign(out, { limit: info.limit, unread, terrains: raw.terrains.map((x) => Object.assign({}, of(x.id), x)), found: Object.fromEntries(Object.entries(raw.checks).map(([id, c]) => [id, c.found.map((x) => Object.assign({ namn: of(x.id).namn, guid: of(x.id).guid }, x))])) });
    }
    /** Every terrain as a row. @param {any} r @returns {{columns: any[], rows: any[][]}} */
    function tableOf(r) {
      const col = (key, type = 'number') => ({ name: D.t('tincheck.col.' + key), type }); const round = (v, d = 3) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
      return { columns: [col('name', 'text'), col('guid', 'text'), col('triangles', 'number'), col('corners', 'number'), col('area'), col('skin'), col('low'), col('high'), col('slope'), col('steepest'), ...CHECKS.map((c) => ({ name: `${c.id} ${D.t('tincheck.' + c.id)}`, type: 'number' }))],
        rows: r.terrains.map((x) => [x.namn, x.guid, x.triangles, x.corners, round(x.area), round(x.skin), round(x.low), round(x.high), round(x.slope * 100, 2), round(x.steepest * 100, 2), ...CHECKS.map((c) => (r.unread.some((u) => u.checks.includes(c.id) && (u.id === null || u.id === x.id)) && !x.counts[c.id] ? null : x.counts[c.id]))]) };
    }
    /** Every finding kept as a row, with its place in the model's coordinates. @param {any} r @returns {{columns: any[], rows: any[][]}} */
    function findingsOf(r) {
      const col = (key, type = 'number') => ({ name: D.t('tincheck.col.' + key), type }); const round = (v) => (Number.isFinite(v) ? Number(v.toFixed(3)) : null);
      return { columns: [col('check', 'text'), col('name', 'text'), col('guid', 'text'), { name: 'x', type: 'number' }, { name: 'y', type: 'number' }, { name: 'z', type: 'number' }, col('off'), col('size')],
        rows: CHECKS.flatMap((c) => r.found[c.id].map((x) => [`${c.id} ${D.t('tincheck.' + c.id)}`, x.namn, x.guid, round(x.at[0]), round(x.at[1]), round(x.at[2]), round(x.off), round(x.area)])) };
    }
    return { CHECKS, SPIKE, offered, run, resultOf, tableOf, findingsOf };
  });
})();
