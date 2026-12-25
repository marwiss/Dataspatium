// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The upkeep and the warranties as a part of the building's logbook (P-2004; analysis/logbook-parts): what is to be done, how often, when next and when last
 * (data/upkeep), and the elements' warranties by their last day (Pset_Warranty). Who to call about a warranty may name a person and is never read.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/logbook-upkeep', ['data/datasets', 'data/upkeep', 'data/log-events', 'ui/i18n'], (datasets, upkeep, logEvents, i18n) => {
    const t = i18n.t; const col = (key, type = 'text') => ({ name: t('logbook.upkeep.col.' + key), type }); const guid = { name: 'guid', type: 'text' };
    const FIELDS = { WarrantyStartDate: 'start', WarrantyEndDate: 'end', WarrantyPeriod: 'period', WarrantyIdentifier: 'ident' };
    /** @typedef {{end: string, start: string, ident: string, ids: number[], guids: string[], names: string[]}} Warranty end: '' when the model does not tell the last day */
    /** The warranties of a model's elements, those with the same days and number together, the first to end first. @param {string} id @returns {Promise<Warranty[]>} */
    async function warranties(id) {
      const { engine } = await datasets.ensureOpen(id); const r = await engine.exec("select p.id, p.namn, p.varde, d.guid, d.namn from _properties p left join data d on d.id = p.id where p.uppsattning = 'Pset_Warranty' and p.varde is not null and p.varde <> '' order by p.kalla"); const by = new Map();
      for (const [eid, key, value, g, name] of r[0] ? r[0].values : []) { const field = FIELDS[key]; if (!field) continue; const one = by.get(eid) || { id: Number(eid), guid: String(g || ''), name: String(name || '') }; if (one[field] === undefined) one[field] = String(value).trim(); by.set(eid, one); }
      const out = new Map();
      for (const x of by.values()) { const end = upkeep.warrantyEnd(x); const key = JSON.stringify([end, x.start, x.ident]); const own = out.get(key) || { end, start: logEvents.dayOf(x.start), ident: x.ident || '', ids: [], guids: [], names: [] }; own.ids.push(x.id); own.guids.push(x.guid); own.names.push(x.name); out.set(key, own); }
      return Array.from(out.values()).sort((a, b) => (a.end || '9999').localeCompare(b.end || '9999'));
    }
    const gather = async (/** @type {string} */ id, /** @type {any} */ read) => ({ rows: read ? upkeep.rowsOf(read).map((r) => Object.assign({}, r, { elements: undefined })) : [], warranties: (await warranties(id)).map((w) => Object.assign({}, w, { ids: undefined })) });
    const state = (/** @type {any} */ r) => (r.unread ? t('logbook.upkeep.unread') : r.state ? t('logbook.upkeep.state.' + r.state) : t('logbook.upkeep.state.done'));
    const tables = (/** @type {any} */ x) => [
      { id: 'upkeep', columns: [guid, col('name'), col('kind'), col('about'), col('every'), col('due'), col('last'), col('state'), col('actors'), col('skills'), col('count', 'number')], rows: x.rows.map((r) => [r.guid, r.name || null, logEvents.kindText(r.kind), r.about || null, upkeep.everyText(r.repeat) || t('logbook.upkeep.every.once'), r.due || null, r.last || null, state(r), r.actors.join('; ') || null, r.skills.join('; ') || null, r.guids.length]) },
      { id: 'warranties', columns: [guid, col('name'), col('start'), col('end'), col('ident')], rows: x.warranties.flatMap((w) => w.guids.map((g, i) => [g, w.names[i] || null, w.start || null, w.end || null, w.ident || null])) },
    ].filter((y) => y.rows.length);
    const text = (/** @type {any} */ x) => [
      { title: t('logbook.upkeep.title'), lead: '', head: ['name', 'every', 'due', 'last'].map((k) => t('logbook.upkeep.col.' + k)), rows: x.rows.map((r) => [r.name, upkeep.everyText(r.repeat) || t('logbook.upkeep.every.once'), r.due || state(r), r.last || '–']) },
      { title: t('logbook.upkeep.warranties'), lead: '', head: ['end', 'count', 'ident'].map((k) => t('logbook.upkeep.col.' + k)), rows: x.warranties.map((w) => [w.end || t('logbook.upkeep.noend'), i18n.formatNumber(w.guids.length), w.ident || '–']) }].filter((y) => y.rows.length);
    function missing(/** @type {any} */ x) {
      const late = x.rows.filter((r) => r.state === 'overdue'); const open = x.warranties.filter((w) => !w.end);
      return (late.length ? [{ code: 'upkeeplate', n: late.length, examples: late.slice(0, 5).map((r) => r.name) }] : []).concat(open.length ? [{ code: 'warrantyend', n: open.reduce((n, w) => n + w.guids.length, 0), examples: open.flatMap((w) => w.names).filter(Boolean).slice(0, 5) }] : []);
    }
    return { id: 'upkeep', warranties, state, gather, tables, text, missing };
  });
})();
