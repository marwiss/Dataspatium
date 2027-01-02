// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The consumption by the year and by the month (P-2178) as a part of the building's logbook (P-2011; analysis/logbook-parts, data/consumption). What one home uses may be personal data, so
 * the handover (ui/share/logbook-dialog) leaves this part out unless the person takes it along, and the months, which say more of those who live there, are chosen for themselves.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/logbook-consumption', ['data/consumption', 'ui/i18n'], (consumption, i18n) => {
    const t = i18n.t; const col = (key, type = 'text') => ({ name: t('logbook.consumption.col.' + key), type }); const kindText = (/** @type {string} */ kind) => t('logbook.consumption.kind.' + kind); const unitText = (/** @type {string} */ unit) => (unit === 'm3' ? 'm³' : unit);
    /** A row per history, kind and year, or month. @param {any[]} histories @param {'values'|'months'} [by] */
    const rowsOf = (histories, by = 'values') => histories.flatMap((h) => h.series.flatMap((s) => (s[by] || []).map((v) => ({ guid: h.on[0] ? h.on[0].guid : '', on: h.on.map((x) => x.name).filter(Boolean).join('; '), kind: s.kind, year: by === 'months' ? v.month : v.year, value: v.value, unit: s.unit, origin: s.origin, sources: h.sources.map((x) => x.location || x.name || x.identification) }))));
    /** A series as a chart shows it: energy in kWh, as on the bill, whatever the model has it in (P-2327); the model and the tables keep their unit. @param {any} s */
    const inKwh = (s) => { if (s.unit !== 'GJ') return s; const of = (/** @type {any[]} */ list) => (list || []).map((v) => Object.assign({}, v, { value: Math.round(v.value / 0.00036) / 10 })); return Object.assign({}, s, { unit: 'kWh', values: of(s.values), months: of(s.months) }); };
    const gather = async (/** @type {string} */ id) => { const list = await consumption.load(id); return { rows: rowsOf(list), months: rowsOf(list, 'months'), finer: list.flatMap((h) => h.series.filter((s) => s.finer).map((s) => kindText(s.kind))) }; };
    const originText = (/** @type {string} */ x) => (['MEASURED', 'PREDICTED', 'SIMULATED'].includes(x) ? t('logbook.consumption.origin.' + x) : '');
    /** The kind with where its values come from, since a building may have what was measured and what was simulated for the same year (P-2421). @param {string} kind @param {string} origin */
    const kindOrigin = (kind, origin) => kindText(kind) + (originText(origin) ? ', ' + D.inline(originText(origin)) : '');
    /** @param {any} x what `gather` gives, or the part of it that goes along */
    const tables = (x) => [{ id: 'consumption', at: col('year', 'integer'), list: x.rows }, { id: 'consumptionmonths', at: col('month'), list: x.months || [] }].filter((y) => y.list.length).map((y) => ({ id: y.id, columns: [{ name: 'guid', type: 'text' }, col('on'), col('kind'), y.at, col('value', 'number'), col('unit'), col('origin'), col('source')],
      rows: y.list.map((r) => [r.guid || null, r.on || null, kindText(r.kind), r.year, r.value, unitText(r.unit), originText(r.origin) || null, r.sources.join('; ') || null]) }));
    const text = (/** @type {any} */ x) => [{ title: t('logbook.consumption.title'), at: 'year', list: x.rows }, { title: t('logbook.table.consumptionmonths'), at: 'month', list: x.months || [] }].filter((y) => y.list.length).map((y) => ({ title: y.title, lead: '', head: ['on', 'kind', y.at, 'value', 'source'].map((k) => t('logbook.consumption.col.' + k)), rows: y.list.map((r) => [r.on || '–', kindOrigin(r.kind, r.origin), String(r.year), `${i18n.formatNumber(r.value)} ${unitText(r.unit)}`, r.sources.join('; ') || '–']) }));
    const missing = (/** @type {any} */ x) => (x.finer.length ? [{ code: 'consumptionfiner', n: x.finer.length, examples: x.finer.slice(0, 5) }] : []);
    /** The part with what the person takes along; null for nothing. @param {any} x @param {{years: boolean, months: boolean}} o */
    const chosen = (x, o) => (o.years || o.months ? { rows: o.years ? x.rows : [], months: o.months ? x.months || [] : [], finer: x.finer } : null);
    /** What is left out of a year's comparison, in words: the months that one side lacks, and the ones it has two values for (analysis/energy-difference). @param {any} y a year of `compare` @returns {string} '' when all twelve are counted */
    const leftText = (y) => (y.by === 'year' || (y.counted === 12 && !y.left.length) ? '' : [t('logbook.difference.counted', { year: String(y.year), n: y.counted }), ...['measured', 'simulated', 'sure'].map((k) => { const list = y.left.filter((/** @type {any} */ x) => x.lacks === k); return list.length ? t('logbook.difference.left.' + k, { months: i18n.listOf(list.map((/** @type {any} */ x) => x.month)) }) : ''; }).filter(Boolean)].join(' '));
    /** The years that cannot be compared, in words. @param {any[]} alone */
    const aloneText = (alone) => ['measured', 'simulated', 'both'].map((k) => { const list = alone.filter((x) => x.side === k); return list.length ? t('logbook.difference.alone.' + k, { years: i18n.listOf(list.map((x) => String(x.year))) }) : ''; }).filter(Boolean).join(' ');
    return { id: 'consumption', leftText, aloneText, chosen, rowsOf, inKwh, kindText, kindOrigin, unitText, originText, gather, tables, text, missing };
  });
})();
