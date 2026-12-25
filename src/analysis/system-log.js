// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building's systems as a part of its logbook (P-2009; analysis/logbook-parts): each IfcSystem, distribution system, circuit and built system with its parts,
 * those of the systems in it too, its documents, its upkeep and what has happened to it. An event is a system's when it was done to the system itself or to any of
 * its parts, and which of the two is always said. Read from data/log-events; pure: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/system-log', ['data/log-events', 'data/upkeep', 'ui/i18n'], (logEvents, upkeep, i18n) => {
    const t = i18n.t; const col = (key, type = 'text') => ({ name: t('logbook.systems.col.' + key), type });
    /**
     * @typedef {{id: number, guid: string, name: string, kind: string, inside: string, parts: number[], groups: number[]}} OneSystem inside: the system it is in; parts: its elements, however deep; groups: itself and the systems in it
     * @typedef {{event: any, whole: boolean, on: number}} SystemEvent whole: done to the system itself, or to one in it; on: how many of the parts it was done to
     */
    const kindText = (/** @type {{cls: string, kind: string}} */ g) => (g.kind && g.kind !== 'NOTDEFINED' && g.kind !== 'USERDEFINED' ? (['model.edit.pipe.system.', 'model.structure.system.'].map((x) => x + g.kind).filter((x) => i18n.has(x)).map((x) => t(x))[0] || g.kind) : '');
    /** The model's systems by name. @param {any} read data/log-events' @returns {OneSystem[]} */
    function systemsOf(read) {
      const own = ((read && read.groups) || []).filter((g) => logEvents.SYSTEMS.includes(g.cls)); const by = new Map(own.map((g) => [g.id, g])); const inside = new Map(); for (const g of own) for (const id of g.members) if (by.has(id) && id !== g.id && !inside.has(id)) inside.set(id, g.name);
      return own.map((g) => {
        const groups = new Set([g.id]); const parts = new Set(); for (const id of groups) for (const x of by.get(id).members) if (by.has(x)) groups.add(x); else parts.add(x);
        return { id: g.id, guid: g.guid, name: g.name || g.guid, kind: kindText(g), inside: inside.get(g.id) || '', parts: Array.from(parts), groups: Array.from(groups) };
      }).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    }
    /** What the logbook has of a system: what was done, the latest first, its upkeep by the next day, and the documents on it or its parts. @param {any} read @param {OneSystem} system @param {string} [today] */
    function logOf(read, system, today) {
      const parts = new Set(system.parts); const groups = new Set(system.groups); const hits = (ids) => ({ whole: ids.some((id) => groups.has(id)), on: ids.filter((id) => parts.has(id)).length }); const mine = (x) => x.whole || x.on > 0;
      const events = /** @type {SystemEvent[]} */ (logEvents.done(read).map((event) => Object.assign({ event }, hits(event.elements.map((e) => e.id)))).filter(mine));
      return { events, upkeep: upkeep.rowsOf(read, today).filter((r) => mine(hits(r.elements))), papers: (read.papers || []).map((p) => Object.assign({}, p, hits(p.on || []))).filter(mine) };
    }
    /** What an event was done to, in words. @param {{whole: boolean, on: number}} x @param {OneSystem} system */
    const onText = (x, system) => (x.whole ? t('logbook.systems.on.whole') : t('logbook.systems.on.parts', { n: x.on, of: system.parts.length }));

    const gather = (/** @type {string} */ _id, /** @type {any} */ read) => ({ rows: systemsOf(read).map((s) => { const log = logOf(read, s); const due = log.upkeep.find((r) => r.due);
      return { guid: s.guid, name: s.name, kind: s.kind, inside: s.inside, parts: s.parts.length, events: log.events.length, last: log.events.map((x) => x.event.day).filter(Boolean).sort().pop() || '', due: due ? due.due : '', task: due ? due.name : '', papers: log.papers.map((p) => p.name || p.identification || p.location) }; }) });
    const tables = (/** @type {any} */ x) => (x.rows.length ? [{ id: 'systems', columns: [{ name: 'guid', type: 'text' }, col('name'), col('kind'), col('inside'), col('parts', 'number'), col('events', 'number'), col('last'), col('due'), col('task'), col('papers')],
      rows: x.rows.map((r) => [r.guid, r.name, r.kind || null, r.inside || null, r.parts, r.events, r.last || null, r.due || null, r.task || null, r.papers.join('; ') || null]) }] : []);
    const text = (/** @type {any} */ x) => (x.rows.length ? [{ title: t('logbook.systems.title'), lead: '', head: ['name', 'kind', 'parts', 'last', 'due'].map((k) => t('logbook.systems.col.' + k)), rows: x.rows.map((r) => [r.name, r.kind || '–', i18n.formatNumber(r.parts), r.last || '–', r.due || '–']) }] : []);
    const missing = () => [];
    return { id: 'systems', systemsOf, logOf, onText, gather, tables, text, missing };
  });
})();
