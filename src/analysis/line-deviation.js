// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A scan of a built road against the designed one, section by section along its line (P-1959): the points of a point cloud, a scanned
 * surface or a table of measured points (P-2151), laid in the model as analysis/cloud-checks lays them, are held against the upper side of the model's surfaces, and each
 * section gets its mean and largest deviation, the share within the tolerance and a section across (analysis/deviation-core, in a worker).
 * A table's points were each measured on the road on purpose, so none is left out for lying far from the surface, and the least number
 * of them that judges a section is the person's choice. The tolerance is the person's: no requirement is taken from a text. The answer has the form of model health; it only reads.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/line-deviation', ['data/datasets', 'analysis/cloud-checks', 'analysis/line-clearance', 'analysis/line-sight', 'analysis/model-health', 'analysis/deviation-core', 'platform/worker-parts'], (datasets, clouds, clearance, sight, health, core, workerParts) => {
    const CHECKS = [{ id: 'L01', severity: 'major' }, { id: 'L02', severity: 'info' }];
    const DEFAULTS = { cloudId: '', line: '', of: 'road', left: 3.5, right: 3.5, length: 20, ok: 0.02, reach: 0.15, few: 3, only: /** @type {any} */ (null) };
    /** The road's own layers, whose upper side is what is driven on. */ const LAYERS = /^Ifc(Course|Pavement|Kerb)$/;
    const OF = ['road', 'all', 'only']; /** The least points a section is judged by, and the share of them that is to be within. */ const FEW = 30; const SHARE = 0.95; const EXAMPLES = 20; const STEP = 0.5;
    /** Whether a dataset is a table with columns for x, y and height. @param {any} ds */
    const isTable = (ds) => (D.has('data/terrain-source') ? D.require('data/terrain-source').kindOf(ds) === 'table' : false);
    /** What can be held against the model: the scans, then the tables of points. @param {any[]} all */
    const sourcesOf = (all) => clouds.cloudsOf(all).concat((all || []).filter(isTable));
    /** Whether there is both a line and something measured. @param {any} ds @param {any[]} all */
    const offered = (ds, all) => clearance.offered(ds) && sourcesOf(all).length > 0;
    /** The choices within what they may be. @param {any} o */
    function within(o) {
      const v = Object.assign({}, DEFAULTS, o); const num = (/** @type {string} */ k, /** @type {number} */ lo, /** @type {number} */ hi) => { const x = Number(v[k]); v[k] = Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : DEFAULTS[k]; };
      num('left', 0, 100); num('right', 0, 100); num('length', 1, 1000); num('ok', 0.001, 1); num('reach', 0.001, 5); num('few', 1, 1000); v.few = Math.round(v.few); v.reach = Math.max(v.reach, v.ok); return v;
    }
    /** The line's points as the core takes them. @param {any} line */
    function sampled(line) { const pts = line.points(STEP); const col = (/** @type {(p: any) => number} */ of) => Float64Array.from(pts.map(of)); return { x: col((p) => p.x), y: col((p) => p.y), z: col((p) => (p.z === null ? NaN : p.z)), d: col((p) => p.distance) }; }
    /** What takes a point of the scan to the model, as three rows of four. @param {any} input analysis/cloud-checks gather's */
    const matrixOf = (input) => { const f = input.frame; return input.matrix || [f[0], f[1], 0, f[2], f[3], f[4], 0, f[5], 0, 0, 1, f[6]]; };

    /**
     * Hold a scan against a road's design, section by section. @param {string} modelId @param {any} [choices] as DEFAULTS; `only`: the condition of the parts chosen (data/selection `whereOf`), for `of: 'only'`
     * @returns {Promise<any>} as analysis/model-health `run`, with `sections` (the core's, with their stations), `line`, `lines`, `choices`, `points`, `ends`, `beside`, `away`, `used`
     */
    async function run(modelId, choices = {}) {
      const t0 = performance.now(); const o = within(choices); const { lines } = await clearance.linesOf(modelId); if (!lines.length) throw new Error(D.t('linedev.err.noline')); if (!(o.left + o.right > 0)) throw new Error(D.t('linedev.err.width'));
      const chosen = lines.find((x) => x.key === o.line) || lines[0]; const got = await clouds.gather(modelId, { cloudId: o.cloudId, ok: o.ok, warn: o.ok, reach: o.reach });
      let items = got.input.items; let of = o.of;
      if (of === 'only') { if (!o.only) throw new Error(D.t('linedev.err.only')); const { engine } = await datasets.ensureOpen(modelId); const r = await engine.exec('select id from data where ' + o.only.sql, o.only.params); const ids = new Set(((r[0] && r[0].values) || []).map((x) => Number(x[0]))); items = items.filter((x) => ids.has(x.id)); } else if (of === 'road') {
        const layers = items.filter((x) => LAYERS.test((got.rows.get(x.id) || { typ: '' }).typ)); if (layers.length) items = layers; else of = 'all';
      }
      if (!items.length) throw new Error(D.t('linedev.err.surface'));
      const raw = await workerParts.compute('line-deviation', core.source, 'dataspatiumDeviationCore', { items, points: got.input.points, matrix: matrixOf(got.input), line: sampled(chosen.line), left: o.left, right: o.right, length: o.length, ok: o.ok, reach: o.reach, few: got.table ? o.few : FEW, share: SHARE, meant: !!got.table }, [got.input.points.buffer]);
      if (!raw.used && got.table) throw new Error(D.t('linedev.err.table.beside'));
      if (!raw.used) throw new Error(D.t(raw.away ? 'linedev.err.away' : 'linedev.err.beside', { reach: Math.round(o.reach * 1000) }));
      return resultOf(raw, { datasetId: modelId, name: got.ds.name, seconds: Math.round((performance.now() - t0) / 100) / 10, cloud: got.cloud.name, station: chosen.line.station, line: { key: chosen.key, name: chosen.name, length: chosen.line.length }, lines: lines.map((x) => ({ key: x.key, name: x.name })),
        choices: Object.assign({}, o, { line: chosen.key, cloudId: got.cloud.id, only: null }), of, surface: !!got.input.triangles, thinned: got.cloud.model && Number(got.cloud.model.step) > 1 ? Number(got.cloud.model.step) : 0, table: got.table ? Object.assign({ crs: got.crs }, got.table) : null });
    }
    /** The core's answer as the card shows it. @param {any} raw @param {any} info */
    function resultOf(raw, info) {
      const sections = raw.sections.map((s) => Object.assign({}, s, { first: info.station(s.from), last: info.station(s.to), d: (s.from + s.to) / 2, station: info.station((s.from + s.to) / 2) }));
      const of = (/** @type {string[]} */ states, level = '') => { const list = sections.filter((s) => states.includes(s.state)).sort((a, b) => Math.abs(b.mean || 0) - Math.abs(a.mean || 0)); return { count: list.length, level, ids: [], examples: list.slice(0, EXAMPLES).map((s) => Object.assign({ id: null, guid: '', typ: placeText(s), namn: '' }, s)) }; };
      const out = health.resultOf({ checks: { L01: of(['outside']), L02: of(['few', 'none'], 'info') }, parts: sections.length }, info, CHECKS);
      // With no section judged nothing has passed.
      if (!sections.some((s) => s.state === 'ok' || s.state === 'outside')) for (const c of out.checks) if (c.status === 'pass') c.status = 'unread';
      return Object.assign(out, { sections, line: info.line, lines: info.lines || [], choices: info.choices, cloud: info.cloud || '', of: info.of, surface: !!info.surface, thinned: info.thinned || 0, table: info.table || null, points: raw.points, ends: raw.ends, beside: raw.beside, away: raw.away, used: raw.used });
    }
    const said = (/** @type {number} */ v, d = 0) => D.require('ui/i18n').formatNumber(v, { maximumFractionDigits: d });
    /** A deviation in millimetres with its sign. @param {number} v metres */
    const signed = (v) => { const mm = Math.round(v * 10000) / 10; return (mm > 0 ? '+' : mm < 0 ? '−' : '') + said(Math.abs(mm), 1); };
    /** The stretch of a section in words. @param {any} s */
    const placeText = (s) => D.t('linedev.at', { from: sight.stationOf(s.first), to: sight.stationOf(s.last) });
    /** What was found in a section. @param {any} s */
    const detailOf = (s) => (s.n ? D.t('linedev.found', { mean: signed(s.mean), worst: signed(s.worst), share: said(s.ok / s.n * 100), n: said(s.n) }) : D.t('linedev.found.none'));
    /** Every section as a row, deviations in millimetres. @param {any} r @returns {{columns: any[], rows: any[][]}} */
    function tableOf(r) {
      const col = (/** @type {string} */ key, type = 'number') => ({ name: D.t('linedev.col.' + key), type }); const mm = (/** @type {any} */ v) => (v === null ? null : Math.round(v * 10000) / 10); const m = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;
      return { columns: [col('from'), col('to'), col('d'), col('state', 'text'), col('n', 'integer'), col('mean'), col('worst'), col('share')], rows: r.sections.map((s) => [m(s.first), m(s.last), m(s.from), D.t('linedev.state.' + s.state), s.n, mm(s.mean), mm(s.worst), s.n ? Math.round(s.ok / s.n * 1000) / 10 : null]) };
    }
    return { CHECKS, DEFAULTS, OF, FEW, SHARE, offered, sourcesOf, isTable, sampled, matrixOf, run, resultOf, placeText, detailOf, signed, tableOf };
  });
})();
