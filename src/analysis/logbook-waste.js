// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The waste as a part of the building's logbook (P-2003; analysis/logbook-parts): per kind of waste what was planned and weighed, every load with its
 * treatment, carrier, receiver and weighing note, and what became of it all (data/waste-log). A load without a mass or an end is said to be unknown.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/logbook-waste', ['data/waste-log', 'data/waste-codes', 'ui/i18n'], (wasteLog, wasteCodes, i18n) => {
    const t = i18n.t; const col = (key, type = 'text') => ({ name: t('logbook.waste.col.' + key), type }); const guid = { name: 'guid', type: 'text' };
    const word = (kind, v) => (v ? t(`logbook.waste.${kind}.${v}`) : null); const kg = (v) => (v === null ? '–' : `${i18n.formatNumber(Math.round(v))} kg`); const part = (v) => `${i18n.formatNumber(Math.round(v * 100))} %`;
    const gather = (/** @type {string} */ _id, /** @type {any} */ read) => ({ rows: read ? wasteLog.rowsOf(read).map((r) => Object.assign({}, r, { elements: undefined, guids: undefined })) : [], goal: read && read.goal ? read.goal.share : null });
    function tables(/** @type {any} */ x) {
      const got = wasteLog.account(x.rows);
      return [
        { id: 'waste', columns: [guid, col('code'), col('codetext'), col('hazardous'), col('name'), col('planned', 'number'), col('weighed', 'number'), col('meant')],
          rows: x.rows.map((r) => [r.guid, wasteCodes.written(r.code) || null, wasteCodes.textOf(r.code, i18n.language()) || null, r.code ? t(r.hazardous ? 'common.yes' : 'common.no') : null, r.name || null, r.planned, r.weighed, word('outcome', r.plan.outcome)]) },
        { id: 'wasteloads', columns: [guid, col('code'), col('name'), col('day'), col('weighed', 'number'), col('treatment'), col('outcome'), col('transport'), col('transporter'), col('receiver'), col('documents')],
          rows: x.rows.flatMap((r) => r.loads.map((l) => [l.guid, wasteCodes.written(l.code) || null, r.name || null, l.day || null, l.kg, l.treatment || null, word('outcome', l.outcome), word('transport', l.transport), l.transporter || null, l.receiver || null, l.documents.join('; ') || null])) },
        { id: 'wasteoutcomes', columns: [col('outcome'), col('weighed', 'number'), col('part', 'number')],
          rows: got.outcomes.map((o) => [t('logbook.waste.outcome.' + o.outcome), o.kg, Math.round(o.part * 1000) / 1000]).concat(got.unknown ? [[t('logbook.waste.unknown'), got.unknown, Math.round((got.unknown / Number(got.weighed)) * 1000) / 1000]] : []) },
      ].filter((y) => y.rows.length);
    }
    function text(/** @type {any} */ x) {
      if (!x.rows.length) return [];
      const got = wasteLog.account(x.rows); const sums = got.outcomes.map((o) => [t('logbook.waste.outcome.' + o.outcome), kg(o.kg), part(o.part)]).concat(got.unknown ? [[t('logbook.waste.unknown'), kg(got.unknown), part(got.unknown / Number(got.weighed))]] : []);
      const share = got.share === null ? '' : t(got.unsure ? 'logbook.waste.recovered.least' : 'logbook.waste.recovered', { n: part(got.share) }) + (x.goal === null ? '' : ' ' + t(got.share >= x.goal ? 'logbook.waste.goal.met' : 'logbook.waste.goal.short', { n: part(x.goal) }));
      return [{ title: t('logbook.waste.title'), lead: '', head: ['code', 'name', 'planned', 'weighed'].map((k) => t('logbook.waste.col.' + k)), rows: x.rows.map((r) => [wasteCodes.written(r.code) || '–', r.name, kg(r.planned), kg(r.weighed)]) }]
        .concat(sums.length ? [{ title: t('logbook.waste.account'), lead: share, head: ['outcome', 'weighed', 'part'].map((k) => t('logbook.waste.col.' + k)), rows: sums }] : []);
    }
    function missing(/** @type {any} */ x) {
      const out = []; const loads = x.rows.flatMap((r) => r.loads.map((l) => Object.assign({ name: r.name }, l))); const say = (code, list, of) => { if (list.length) out.push({ code, n: list.length, of, examples: Array.from(new Set(list.map((y) => y.name).filter(Boolean))).slice(0, 3) }); };
      say('wastecode', x.rows.filter((r) => !r.code), x.rows.length); say('wasteweight', loads.filter((l) => l.kg === null), loads.length); say('wasteoutcome', loads.filter((l) => !l.outcome || l.outcome === 'interim'), loads.length);
      say('wastereceiver', loads.filter((l) => !l.receiver), loads.length); say('wastenote', loads.filter((l) => !l.documents.length), loads.length); return out;
    }
    return { id: 'waste', gather, tables, text, missing };
  });
})();
