// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Whether a model of a road or a railway can be delivered (P-1936), one check a question: the version of IFC, the road or railway
 * itself, that its parts and layers lie in it, each line's stations, that what the file ties to a line has a place along it, the
 * georeference, the joints of the lines (data/line-report) and the IDS chosen. A file of an older IFC is told that and nothing more,
 * since IFC has roads from 4.3 on. What could not be tried is in `unread` with why. Only looks: nothing is changed in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/road-delivery', ['data/datasets', 'data/road-reading', 'data/line-report', 'data/ifc-step', 'data/model-links', 'data/ifc-validation', 'analysis/model', 'analysis/model-health', 'analysis/defects', 'ui/i18n'], (datasets, reading, lineReport, ifcStep, links, validation, analysis, health, defects, i18n) => {
    const { t } = i18n;
    /** The checks in the order of the card. */
    const CHECKS = [{ id: 'D01', severity: 'critical' }, { id: 'D02', severity: 'critical' }, { id: 'D03', severity: 'major' }, { id: 'D04', severity: 'major' }, { id: 'D05', severity: 'major' }, { id: 'D06', severity: 'major' }, { id: 'D07', severity: 'minor' }, { id: 'D08', severity: 'major' }];
    /** The most findings a check names. */
    const EXAMPLES = 50;
    /** The classes that a model of a road or a railway has, in 4.3 and in the versions before it. */
    const OURS = /^Ifc(Alignment|CivilElement|Course|Pavement|Kerb|Rail|TrackElement|Earthworks(Cut|Fill|Element))$/;
    const ROAD = /^Ifc(Road|Railway)$/i;
    /** Whether the check is for this model. @param {any} ds */
    const offered = (ds) => { const m = (ds && ds.model) || {}; return (m.types || []).some((/** @type {any} */ x) => x && OURS.test(x.name) && x.count > 0) || (m.facilities || []).some((/** @type {any} */ x) => x && /^Ifc(Road|Railway)/i.test(x.type)); };

    /** Class, name and GlobalId of elements by their ids. @param {string} id @param {number[]} ids @returns {Promise<Map<number, {id: number, guid: string, typ: string, namn: string}>>} */
    async function rowsOf(id, ids, where = 'id') {
      if (!ids.length) return new Map();
      const r = await (await datasets.ensureOpen(id)).engine.exec(`select id, guid, typ, namn from data where ${where} in (select value from json_each(?))`, [JSON.stringify(ids)]);
      return new Map((r[0] ? r[0].values : []).map((/** @type {any[]} */ x) => [where === 'id' ? Number(x[0]) : String(x[1]), { id: Number(x[0]), guid: String(x[1] || ''), typ: String(x[2] || ''), namn: String(x[3] || '') }]));
    }

    /**
     * Try a model. @param {string} modelId @param {{ids?: {name: string, title: string, bytes: Uint8Array, pick: string}|null}} [o] the IDS chosen
     * @returns {Promise<any>} analysis/model-health's form, with `unread` ({key, name, checks}), `lines` and `tied`, how many the model has, and `ids`, the IDS result as data/ifc-validation keeps it
     */
    async function run(modelId, o = {}) {
      const t0 = performance.now(); const ds = await datasets.get(modelId); const facts = (ds && ds.model) || {}; const schema = String(facts.schema || '').toUpperCase();
      const checks = /** @type {Record<string, any>} */ ({}); const unread = /** @type {any[]} */ ([]); const out = { lines: 0, tied: 0, ids: /** @type {any} */ (null), idsName: '', idsPick: '' };
      const found = (/** @type {string} */ id, /** @type {any[]} */ list) => { checks[id] = { count: list.length, ids: Array.from(new Set(list.map((x) => x.id).filter((x) => x !== null))), examples: list.slice(0, EXAMPLES) }; };
      const not = (/** @type {string} */ key, /** @type {string[]} */ list, name = '') => { unread.push({ key, name, checks: list }); };
      const whole = (/** @type {any} */ more) => Object.assign({ id: null, guid: String(facts.projectGuid || ''), typ: 'IfcProject', namn: String(facts.project || '') }, more);
      if (!/^IFC4X3/.test(schema)) { found('D01', [whole({ said: 'schema', v: schema || '–' })]); not('schema', CHECKS.slice(1).map((c) => c.id)); } else {
        const src = await reading.sourceOf(modelId); const { parts, loose } = await ifcStep.details('roadparts', src.key, src.bytes); const road = parts.some((/** @type {any} */ x) => ROAD.test(x.cls));
        found('D02', road ? [] : [whole({ said: 'road' })]);
        // Without a road everything lies outside it, which D02 has said already.
        if (road) { const byId = new Map(parts.map((/** @type {any} */ x) => [x.id, { id: x.id, guid: x.guid, typ: x.cls, namn: x.name }])); const rows = await rowsOf(modelId, loose); found('D03', loose.map((/** @type {number} */ id) => rows.get(id) || byId.get(id) || { id, guid: '', typ: '', namn: '' })); } else not('road', ['D03']);

        const lines = await reading.linesOf(src); out.lines = lines.length; const lined = lines.filter((x) => x.line); const ofLine = (/** @type {any} */ x, /** @type {any} */ more) => Object.assign({ id: x.id, guid: x.guid, typ: 'IfcAlignment', namn: x.name }, more);
        if (!lines.length) not('lines', ['D04', 'D05', 'D07']); else {
          for (const x of lines) if (!x.line) not('plan', ['D04', 'D07'], x.name);
          found('D04', lined.filter((x) => !x.line.stations).map((x) => ofLine(x, { said: 'station' })));
          const got = (await ifcStep.details('along', src.key, src.bytes, [])).related; const rows = await rowsOf(modelId, got.map((/** @type {number[]} */ x) => x[0])); const tied = got.filter((/** @type {number[]} */ x) => rows.has(x[0]) && !/^IfcReferent$/i.test(/** @type {any} */ (rows.get(x[0])).typ)); out.tied = tied.length;
          if (!tied.length) not('tied', ['D05']); else {
            const places = await reading.placesOf(src, await D.require('viz/model-draw').meshesOf(modelId), tied.map((/** @type {number[]} */ x) => x[0])); const byLine = new Map(lines.map((x) => [x.id, x]));
            found('D05', tied.flatMap((/** @type {number[]} */ [id, line]) => { const at = places.get(id); const own = byLine.get(line); const said = !own || !own.line ? 'noplan' : !at || !at.at ? 'noform' : at.place ? '' : 'beside'; return said ? [Object.assign({}, rows.get(id), { said, v: own ? own.name : '' })] : []; }));
          }
          if (lined.length) { const r = await lineReport.run(modelId); found('D07', r.lines.flatMap((/** @type {any} */ x) => lineReport.CHECKS.flatMap((c) => { const n = x.finds.filter((/** @type {any} */ f) => f.check === c.id).length; return n ? [ofLine(x, { said: 'joint', v: c.id, n })] : []; }))); }
        }

        const geo = await links.georefOf(modelId, { ids: [] }); const host = geo && geo.host; const has = (/** @type {string} */ code) => !!host && host.findings.some((/** @type {any} */ f) => f.code === code);
        found('D06', host && host.placement ? (has('scale_unit') ? [whole({ said: 'scale' })] : []) : [whole({ said: has('map_in_site') || has('map_in_geometry') ? 'numbers' : 'georef' })]);

        if (!o.ids) not('ids', ['D08']); else {
          const r = await analysis.idsCheck(modelId, o.ids.bytes); const kept = validation.localResult('ids', r, { file: o.ids.title, fileName: o.ids.name }); out.idsName = o.ids.title; out.idsPick = o.ids.pick;
          const all = await validation.record(modelId, 'ids', kept); out.ids = Object.assign({ at: (validation.latestOf(all, 'ids') || {}).at || '' }, kept);
          const failures = validation.failuresOf(r); const rows = await rowsOf(modelId, /** @type {any} */ (failures.map((f) => f.guid)), 'guid');
          // A specification that asks for an element and finds none fails without one to name.
          const bare = validation.verdicts(r).filter((v) => v.verdict === 'fail' && !failures.some((f) => f.spec === v.name)).map((v) => whole({ said: 'missing', v: v.name }));
          found('D08', bare.concat(failures.map((f) => Object.assign({ id: null, guid: f.guid, typ: '', namn: '' }, rows.get(/** @type {any} */ (f.guid)), { said: 'ids', v: [f.spec, f.req, f.why].filter(Boolean).join(': ') }))));
          if (kept.why) not('ids.' + kept.why, ['D08'], o.ids.title); else if (kept.python) not('ids.some', ['D08'], o.ids.title);
        }
      }
      const r = health.resultOf({ checks, schema }, { datasetId: modelId, name: ds ? ds.name : '', seconds: Math.round((performance.now() - t0) / 100) / 10 }, CHECKS); const left = new Set(unread.flatMap((u) => u.checks));
      for (const c of r.checks) if (c.status === 'pass' && left.has(c.id)) c.status = 'unread';
      return Object.assign(r, { at: new Date().toISOString(), unread }, out);
    }
    /** What a check found, in words. @param {any} _c @param {any} x @returns {string} */
    const detail = (_c, x) => (!x.said ? '' : x.said === 'ids' ? x.v : t('road.delivery.found.' + x.said, { v: x.said === 'joint' ? `${x.v} ${t('road.report.' + x.v)}` : x.v || '', n: x.n || 0 }));
    /** The findings as defects, for ui/share/defect-send: those of the IDS as its own tool makes them, so that no issue is made twice. @param {string} modelId @param {any} r run's */
    const defectsOf = (modelId, r) => defects.ofRun(modelId, 'road', 'road.delivery', Object.assign({}, r, { checks: r.checks.filter((/** @type {any} */ c) => c.id !== 'D08') }), detail, r.ids ? { ids: r.ids } : {});
    return { CHECKS, offered, run, detail, defectsOf };
  });
})();
