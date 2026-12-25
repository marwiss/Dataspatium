// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What has happened to the building, as a part of its logbook (P-1999; analysis/logbook-parts): what the model's diary and plans say has been done
 * (data/log-events), in one table with a row per event and one with a row per event and element. The days products were entered in the logbook
 * are events too, but are told at the products (analysis/logbook `entered`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/logbook-events', ['data/log-events', 'ui/i18n'], (logEvents, i18n) => {
    const t = i18n.t; const ENTRY = 'LOGBOOKENTRY';
    const col = (key, type = 'text') => ({ name: t('logbook.event.col.' + key), type }); const guid = { name: 'guid', type: 'text' };
    const join = (list) => list.filter(Boolean).join('; ') || null;
    const amount = (a) => [a.code, a.name, a.value === null ? '' : `${i18n.formatNumber(a.value)} ${a.unit}`.trim()].filter(Boolean).join(' ');
    const actor = (a) => (a.person ? t('logbook.event.person') : a.name) + (a.role ? ` (${a.role})` : '');
    const approval = (a) => (a ? [a.name, a.status, a.day].filter(Boolean).join(', ') : '');
    const days = (e) => (e.from ? `${e.from} – ${e.day}` : e.day);
    const gather = (/** @type {string} */ _id, /** @type {any} */ read) => ({ events: read ? logEvents.done(read).filter((e) => e.kind !== ENTRY).map((e) => Object.assign({}, e, { id: undefined, elements: e.elements.map((x) => ({ guid: x.guid, cls: x.cls, name: x.name })) })) : [] });
    function tables(/** @type {any} */ x) {
      return [
        { id: 'events', columns: [guid, col('from'), col('day'), col('kind'), col('name'), col('about'), { name: t('logbook.event.col.count'), type: 'number' }, col('documents'), col('actors'), col('codes'), col('amounts'), col('approval')],
          rows: x.events.map((e) => [e.guid, e.from || null, e.day || null, logEvents.kindText(e.kind), e.name || null, e.about || null, e.elements.length, join(e.documents.map((d) => [d.name, d.location].filter(Boolean).join(' '))), join(e.actors.map(actor)), join(e.codes.map((c) => [c.system, c.code, c.name].filter(Boolean).join(' '))), join(e.amounts.map(amount)), approval(e.approval) || null]) },
        { id: 'eventelements', columns: [{ name: 'guid', type: 'text' }, col('class'), col('element'), col('day'), col('kind'), col('name'), { name: t('logbook.event.col.event'), type: 'text' }],
          rows: x.events.flatMap((e) => e.elements.map((y) => [y.guid, y.cls, y.name || null, e.day || null, logEvents.kindText(e.kind), e.name || null, e.guid])) },
      ].filter((y) => y.rows.length);
    }
    const text = (/** @type {any} */ x) => [{ title: t('logbook.event.title'), lead: x.events.length ? '' : t('logbook.diary.none') + '.', head: ['day', 'kind', 'name', 'what', 'documents'].map((k) => t('logbook.event.col.' + k)),
      rows: x.events.map((e) => [days(e), logEvents.kindText(e.kind), [e.name, e.about].filter(Boolean).join(': '), e.elements.length === 1 && e.elements[0].name ? e.elements[0].name : e.elements.length ? t('logbook.event.elements', { n: e.elements.length }) : '', e.documents.map((d) => d.name || d.identification).join('; ')]) }];
    const missing = (/** @type {any} */ x) => (x.events.length ? [] : [{ code: 'events', n: 1 }]);
    return { id: 'events', ENTRY, gather, data: (/** @type {any} */ x) => x.events, tables, text, missing };
  });
})();
