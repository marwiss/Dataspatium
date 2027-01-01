// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The free height and the free space along a road's line (P-1942): the model's parts over the carriageway and a stretch beside it are
 * measured square to the surface (analysis/clearance-core, in a worker) and held against the height that what is passed asks for. The
 * surface is the alignment's profile (data/alignment) with the crossfall given. The figures are requirements of the Swedish Transport
 * Administration, read in VGU, TRVINFRA-00396 version 2.0, 4.2.1: K232783 the heights, K232784 snow, ice and frost heave over 0.1 m, K232785
 * the addition in a sag. The answer has the form of model health; it only reads. `spaceStep` is the space as an IfcVirtualElement CLEARANCE.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/line-clearance', ['data/datasets', 'data/model', 'data/ifc-step', 'data/alignment', 'analysis/model-health', 'analysis/clearance-core', 'platform/worker-parts'], (datasets, model, ifcStep, alignment, health, core, workerParts) => {
    const SOURCE = 'TRVINFRA-00396 2.0, 4.2.1 (K232783–K232785)';
    /** The least free height (m) by what is passed; `own` is the person's figure and `auto` goes by the part's class. A conductor over 55 kV asks for more, by its voltage. */
    const NEEDS = { bridge: 4.7, light: 5.2, gantry: 5.5, tunnel: 4.8, wire: 6, phase: 7, crossing: 4.7, riding: 3, walking: 2.5, walksign: 2.2 };
    const KINDS = ['auto', ...Object.keys(NEEDS), 'own'];
    /** The height is asked for at least this far outside the carriageway's edges (m). */
    const BESIDE = 1;
    const CHECKS = [{ id: 'F01', severity: 'critical' }, { id: 'F02', severity: 'major' }, { id: 'F03', severity: 'info' }];
    const DEFAULTS = { line: '', kind: 'auto', need: 4.7, left: 3.5, right: 3.5, beside: BESIDE, snow: 0, fall: 0, way: 'both', only: false };
    const STEP = 0.5; const EXAMPLES = 20; const TOL = 0.0005;
    /** What is the road, the ground, a space or no body, and is not passed. */
    const NOT_PASSED = /^Ifc(Course|Pavement|Kerb|Rail|TrackElement|Earthworks\w*|ReinforcedSoil|Geo(slice|model|technical\w*|science\w*)|SurfaceFeature|Space|Spatial\w*|ExternalSpatial\w*|Opening\w*|VoidingFeature|ProjectionElement|VirtualElement|Annotation|Grid|Alignment\w*|Referent|Linear\w*|PositioningElement|Site|Building|BuildingStorey|Road\w*|Railway\w*|Bridge|BridgePart|Marine\w*|Facility\w*|Vehicle|Borehole|Project\w*|ElementAssembly)$/;
    /** Whether a model has a line to go along. @param {any} ds */
    const offered = (ds) => !!(ds && ds.model && ds.model.geometry !== 'server' && (ds.model.types || []).some((x) => x && /^IfcAlignment$/i.test(String(x.name)) && x.count > 0));
    /** The kind a class is taken for. @param {string} typ */
    const kindOf = (typ) => (/^Ifc(Sign|Signal)$/.test(typ) ? 'gantry' : /^IfcCable(Segment|Fitting)$/.test(typ) ? 'wire' : 'bridge');
    /** What a sag of a radius (m) adds to the need (m). @param {number} r */
    const sagOf = (r) => (r < 200 ? 0.15 : r < 300 ? 0.1 : r <= 700 ? 0.05 : 0);
    /** The radius of the profile at a distance where it is a sag, Infinity where it is not. @param {any} line @param {number} d */
    function sagAt(line, d) {
      const v = (line.profile || []).find((x) => d >= x.from - 1e-9 && d <= x.from + x.length + 1e-9 && x.g1 > x.g0 + 1e-9 && x.type !== 'CONSTANTGRADIENT');
      if (!v) return Infinity;
      const sin = (g) => g / Math.hypot(1, g); return v.type === 'CIRCULARARC' ? v.length / (sin(v.g1) - sin(v.g0)) : v.length / (v.g1 - v.g0);
    }
    /** The falls outwards to the left and to the right. @param {{fall: number, way: string}} o fall in per cent */
    function fallsOf(o) { const f = (Number(o.fall) || 0) / 100; return o.way === 'left' ? [f, -f] : o.way === 'right' ? [-f, f] : [f, f]; }
    /** The line as the core takes it, null when its profile does not reach along any of it. @param {any} line @param {number} snow */
    function sampled(line, snow) {
      const pts = line.points(STEP).filter((p) => p.z !== null); if (pts.length < 2) return null;
      const col = (/** @type {(p: any) => number} */ of) => Float64Array.from(pts.map(of));
      return { x: col((p) => p.x), y: col((p) => p.y), z: col((p) => p.z), d: col((p) => p.distance), add: col((p) => sagOf(sagAt(line, p.distance)) + snow) };
    }
    /** The model's lines with a geometry. @param {string} modelId @returns {Promise<{bytes: Uint8Array, lines: Array<{key: string, guid: string, id: number, name: string, line: any}>}>} */
    async function linesOf(modelId) {
      const [ds, original] = await Promise.all([datasets.get(modelId), model.original(modelId)]);
      if (!original) throw new Error(D.t('clash.err.nofile', { name: ds ? ds.name : modelId }));
      const bytes = original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes);
      const got = await ifcStep.details('alignments', `${modelId}:clearance:${ds ? ds.updatedAt : ''}${datasets.waits(modelId)}`, async () => bytes.slice());
      return { bytes, lines: got.alignments.map((a) => ({ key: a.guid || String(a.id), guid: a.guid || '', id: a.id, name: a.name || '#' + a.id, line: alignment.lineOf(a) })).filter((x) => x.line && x.line.length > 0) };
    }
    /**
     * Every part of a file that has a body and can stand in a vehicle's way (P-1961), with its triangles in the project's coordinates. A kerb is driven over by some and
     * counts; the ground is driven on, not into, and is left out, though a tree is an IfcGeographicElement too and stands in the way.
     * @param {Uint8Array} bytes @param {string[]} classes the classes in the file @param {(ids: number[]) => Promise<any[]>} rowsOf the rows {id, typ, namn} of ids
     */
    async function standing(bytes, classes, rowsOf) {
      const types = classes.filter((x) => /^IfcKerb$/i.test(x) || !NOT_PASSED.test(x)).map((x) => x.toUpperCase()); if (!types.length) return [];
      const ifc = await D.ensure(['draw'], () => D.require('engines/ifc-said'));
      try {
        const got = (await ifc.bodies(bytes, types)).filter((b) => b.ix.length >= 3); const rows = new Map((await rowsOf(got.map((b) => b.id))).map((r) => [Number(r.id), r]));
        const land = new Set(types.includes('IFCGEOGRAPHICELEMENT') ? (await ifcStep.terrains(bytes)).terrains.map((x) => Number(x.id)) : []);
        return got.filter((b) => !land.has(Number(b.id))).map((b) => { const r = rows.get(Number(b.id)) || {}; return { id: b.id, typ: String(r.typ || b.type || ''), namn: String(r.namn || ''), pos: b.pos, ix: b.ix }; });
      } finally { ifc.release(); }
    }
    /** The need of an element before what its place adds. @param {any} o @param {string} typ */
    const needOf = (o, typ) => (o.kind === 'own' ? Number(o.need) : NEEDS[o.kind === 'auto' ? kindOf(typ) : o.kind]);
    /** The choices within what they may be. @param {any} o */
    function within(o) {
      const v = Object.assign({}, DEFAULTS, o); const num = (/** @type {string} */ k, /** @type {number} */ lo, /** @type {number} */ hi) => { const x = Number(v[k]); v[k] = Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : DEFAULTS[k]; };
      num('need', 0.5, 30); num('left', 0, 60); num('right', 0, 60); num('beside', BESIDE, 20); num('snow', 0, 2); num('fall', 0, 20);
      return v;
    }

    /**
     * Try a model's parts along a line. @param {string} modelId @param {any} [choices] as DEFAULTS; `only`: the condition of the parts chosen (data/selection `whereOf`), or false for them all
     * @returns {Promise<any>} as analysis/model-health `run`, with `passed` (every part over or beside the road, the worst first), `line`, `choices` and `cut`, that the profile does not reach along it all
     */
    async function run(modelId, choices = {}) {
      const t0 = performance.now(); const o = within(choices); const ds = await datasets.get(modelId); const { bytes, lines } = await linesOf(modelId);
      if (!lines.length) throw new Error(D.t('clearance.err.noline'));
      if (!(o.left + o.right > 0)) throw new Error(D.t('clearance.err.width'));
      const chosen = lines.find((x) => x.key === o.line) || lines[0]; const line = sampled(chosen.line, o.snow);
      if (!line) throw new Error(D.t('clearance.err.noprofile', { name: chosen.name }));
      const rows = new Map(); const { engine } = await datasets.ensureOpen(modelId);
      const got = await engine.exec(`select id, guid, typ, namn from data${o.only ? ' where ' + o.only.sql : ''}`, o.only ? o.only.params : []);
      for (const r of got[0] ? got[0].values : []) if (!NOT_PASSED.test(String(r[2]))) rows.set(Number(r[0]), { guid: String(r[1] || ''), typ: String(r[2] || ''), namn: String(r[3] || '') });
      // The ground is an IfcGeographicElement as a tree is: only what is read as a terrain is left out.
      if (Array.from(rows.values()).some((r) => r.typ === 'IfcGeographicElement')) for (const x of (await ifcStep.terrains(bytes)).terrains) rows.delete(Number(x.id));
      const types = Array.from(new Set(Array.from(rows.values(), (r) => r.typ.toUpperCase()))); let bodies = /** @type {any[]} */ ([]);
      if (types.length) { const ifc = await D.ensure(['draw'], () => D.require('engines/ifc-said')); try { bodies = (await ifc.bodies(bytes, types)).filter((b) => rows.has(b.id) && b.ix.length >= 3); } finally { ifc.release(); } }
      const items = bodies.map((b) => ({ id: b.id, pos: b.pos, ix: b.ix, need: needOf(o, rows.get(b.id).typ) }));
      const raw = await workerParts.compute('line-clearance', core.source, 'dataspatiumClearanceCore', { items, line, left: o.left, right: o.right, beside: o.beside, fall: fallsOf(o) });
      return resultOf(raw, { datasetId: modelId, name: ds ? ds.name : '', seconds: Math.round((performance.now() - t0) / 100) / 10, rows, choices: Object.assign({}, o, { only: !!o.only, line: chosen.key }), line: { key: chosen.key, name: chosen.name, length: chosen.line.length }, lines: lines.map((x) => ({ key: x.key, name: x.name })),
        station: (d) => chosen.line.station(d), cut: line.d[0] > 0.001 || line.d[line.d.length - 1] < chosen.line.length - 0.001, bodiless: rows.size - bodies.length });
    }
    /** The core's answer as the card shows it. @param {any} raw @param {any} info */
    function resultOf(raw, info) {
      const passed = raw.found.map((x) => Object.assign({}, info.rows.get(x.id) || { guid: '', typ: '', namn: '' }, x, { station: info.station(x.d), state: x.in ? 'in' : x.beside ? 'beside' : x.short > TOL ? 'low' : 'ok' }));
      const of = (/** @type {string} */ state, level = '') => { const list = passed.filter((x) => x.state === state); return { count: list.length, level, ids: list.map((x) => x.id), examples: list.slice(0, EXAMPLES) }; };
      const out = health.resultOf({ checks: { F01: of('in'), F02: of('low'), F03: of('beside', 'info') }, parts: raw.looked }, info, CHECKS);
      // Nothing with a shape was there to try, so nothing has passed.
      if (!raw.looked) for (const c of out.checks) c.status = 'unread';
      return Object.assign(out, { passed, line: info.line, lines: info.lines || [], choices: info.choices, cut: !!info.cut, looked: raw.looked, bodiless: info.bodiless || 0 });
    }
    /** What was found of a part in words. @param {any} x */
    function detailOf(x) {
      const m = (/** @type {number} */ v, d = 2) => D.require('ui/i18n').formatNumber(v, { minimumFractionDigits: d, maximumFractionDigits: d }); const at = D.t('clearance.at', { station: alignment.stationText(Math.round(x.station * 10) / 10, (v) => D.require('ui/i18n').formatNumber(v)), side: sideText(x.left) });
      return x.state === 'in' || x.state === 'beside' ? at : D.t('clearance.found', { free: m(x.free, 3), need: m(x.need), at });
    }
    /** A side measure as it is written: V or H with metres. @param {number} left */
    function sideText(left) { const v = Math.round(Math.abs(left) * 10) / 10; return v ? D.t(left > 0 ? 'clearance.side.left' : 'clearance.side.right', { m: D.require('ui/i18n').formatNumber(v) }) : D.t('clearance.middle'); }
    /** Every part passed as a row. @param {any} r @returns {{columns: any[], rows: any[][]}} */
    function tableOf(r) {
      const col = (/** @type {string} */ key, type = 'number') => ({ name: D.t('clearance.col.' + key), type }); const n = (/** @type {number} */ v) => (Number.isFinite(v) ? Number(v.toFixed(3)) : null); const high = (x) => x.state === 'ok' || x.state === 'low';
      return { columns: [col('state', 'text'), col('class', 'text'), col('name', 'text'), col('guid', 'text'), col('station'), col('d'), col('side'), col('free'), col('need'), col('margin'), col('from'), col('to'), { name: 'x', type: 'number' }, { name: 'y', type: 'number' }, { name: 'z', type: 'number' }],
        rows: r.passed.map((x) => [D.t('clearance.state.' + x.state), x.typ, x.namn, x.guid, n(x.station), n(x.d), n(x.left), high(x) ? n(x.free) : null, high(x) ? n(x.need) : null, high(x) ? n(-x.short) : null, n(x.from), n(x.to), n(x.at[0]), n(x.at[1]), n(x.at[2])]) };
    }
    /** The faults as defects, one for each part, for ui/share/defect-send. @param {any} r @returns {any[]} */
    function defectsOf(r) {
      return r.passed.filter((x) => x.state === 'in' || x.state === 'low').map((x) => {
        const id = x.state === 'in' ? 'F01' : 'F02'; const it = { id: x.id, guid: x.guid, typ: x.typ, namn: x.namn, detail: detailOf(x) };
        return { key: `clearance/${id}/${x.guid || '#' + x.id}`, source: 'clearance', code: id, severity: CHECKS.find((c) => c.id === id).severity, count: 1, title: `${D.t('clearance.' + id)}: ${x.namn || x.typ}`, why: D.t(`clearance.${id}.why`), fix: D.t(`clearance.${id}.fix`),
          where: `id = ${Number(x.id)}`, examples: [it], findings: [] };
      });
    }
    /**
     * The space as a step of ifc_changeset: an IfcVirtualElement CLEARANCE swept along the line, over the carriageway and beside it, as
     * high as the largest need along the line. @param {any} r an answer @param {number} most the height (m) @returns {{tool: string, args: any}}
     */
    function spaceStep(r, most) {
      const o = r.choices; const [fl, fr] = fallsOf(o); const w = [-(o.right + o.beside), 0, o.left + o.beside]; const y = (/** @type {number} */ x) => (x > 0 ? -fl * x : fr * x); const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
      const outline = w.map((x) => [tidy(x), tidy(y(x))]).concat(w.slice().reverse().map((x) => [tidy(x), tidy(y(x) + most)]));
      // Straight across, the point on the line is none.
      const flat = Math.abs(fl + fr) < 1e-9; const pts = outline.filter((p) => !(flat && p[0] === 0));
      const shape = { profile: 'polygon', x: null, y: null, radius: null, outline: pts, depth: null, along: null, alignment: { id: r.line.key, from: null, to: null, offset_lateral: null, offset_vertical: null, follow: 'profile' } };
      return { tool: 'create_element', args: { storey: null, ifc_class: 'IfcVirtualElement', predefined_type: 'CLEARANCE', type: null, name: D.t('clearance.space.name', { m: D.require('ui/i18n').formatNumber(most, { maximumFractionDigits: 2 }) }), at: null, z: null, rotation: null, shape, stair: null, part_of: null, host: null } };
    }
    /** The largest need along a line for a kind. @param {any} o the choices @param {any} line data/alignment's */
    function mostOf(o, line) { const s = sampled(line, o.snow); return needOf(o, '') + (s ? s.add.reduce((a, b) => Math.max(a, b), 0) : 0); }
    return { SOURCE, NOT_PASSED, standing, NEEDS, KINDS, BESIDE, CHECKS, DEFAULTS, offered, linesOf, sampled, sagAt, sagOf, fallsOf, needOf, run, resultOf, detailOf, tableOf, defectsOf, spaceStep, mostOf };
  });
})();
