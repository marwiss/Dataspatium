// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Loggbok in the inspector (P-2001): what has happened to the chosen element and the documents tied to it (P-3050), with the way to a new event, and what is asked before an element with
 * events is deleted: the events would stay without what they were about, so it can be marked as demolished instead. The diary is read once per
 * saved version, and only of a model that has a work schedule or documents.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/log-section', ['ui/base', 'ui/basic', 'ui/overlays', 'data/datasets', 'data/model', 'data/log-events'], (base, basic, overlays, datasets, model, logEvents) => {
    const { h, t, replace } = base;
    /** The diary read last. @type {{key: string, read: any, done?: boolean, coming: Promise<any>|null}} */ let held = { key: '', read: null, coming: null };
    const keyOf = (ds) => `${ds.id}:${ds.updatedAt || ''}`;
    /** What the saved model's diary says, null without one. @param {any} ds the model's dataset @returns {Promise<any>} */
    function read(ds) {
      const key = keyOf(ds); if (held.key === key && held.coming) return held.coming;
      const mine = { key, read: /** @type {any} */ (null), done: false, coming: /** @type {any} */ (null) }; held = mine;
      mine.coming = (async () => {
        const { engine } = await datasets.ensureOpen(ds.id); const r = await engine.exec("select 1 from _entities where upper(typ) in ('IFCWORKSCHEDULE', 'IFCEVENT', 'IFCRELASSOCIATESDOCUMENT') limit 1").catch(() => []);
        const file = r[0] && r[0].values.length ? await model.original(ds.id) : null; mine.read = file ? await logEvents.load(file.bytes) : null; mine.done = true; return mine.read;
      })();
      mine.coming.catch(() => { if (held === mine) held = { key: '', read: null, coming: null }; });
      return mine.coming;
    }
    /** Read ahead, so that Ta bort knows at once. @param {any} ds */ const prime = (ds) => { read(ds).catch((err) => D.log('log-section', 'the diary was not read', err)); };
    /** The events that are about any of some elements, of what has been read; the days of entry left out. @param {any} ds @param {any[]} ids */
    function eventsOn(ds, ids) {
      const got = ds && held.key === keyOf(ds) ? held.read : null; if (!got) return [];
      const on = new Set(ids.map(Number)); return logEvents.done(got).filter((e) => e.kind !== 'LOGBOOKENTRY' && e.elements.some((x) => on.has(x.id)));
    }
    /** The documents tied to an element itself, of what has been read: a certificate, a manual. @param {any} ds @param {number} id @returns {any[]} */
    function papersOn(ds, id) { const got = ds && held.key === keyOf(ds) ? held.read : null; return got ? (got.papers || []).filter((x) => x.on.includes(Number(id))) : []; }
    /** A document in a line: what it is called, and its number or link when that says more. @param {any} p */
    const paperText = (p) => { const name = p.name || (p.sum ? '' : p.identification) || p.location; return [name, p.sum || p.identification === name ? '' : p.identification, p.until ? `${t('logbook.papers.until')} ${p.until}` : ''].filter(Boolean).join(' · '); };
    /**
     * What becomes of elements with events. One pressed before the diary has been read waits for it; a diary that cannot be read stops nothing.
     * @param {any} ds @param {any[]} ids @returns {Promise<'delete'|'mark'|null>|null} null at once when none is known to have any; in the promise when nothing is to be done
     */
    function askKeep(ds, ids) {
      if (!(held.key === keyOf(ds) && held.done)) return read(ds).catch((err) => { D.log('log-section', 'the diary was not read', err); }).then(() => question(ds, ids) || 'delete');
      return question(ds, ids);
    }
    /** The question itself, null when no event is about them. @param {any} ds @param {any[]} ids @returns {Promise<'delete'|'mark'|null>|null} */
    function question(ds, ids) {
      const list = eventsOn(ds, ids); if (!list.length) return null;
      return overlays.dialog.open({ title: t('logbook.keep.title'), body: h('div', { class: 'dm-stack-sm', 'data-log-keep': String(list.length) }, h('p', { text: t('logbook.keep.text', { n: list.length }) }),
        h('ul', { class: 'dm-list dm-small' }, list.slice(0, 5).map((e) => h('li', { text: [e.day, logEvents.kindText(e.kind), e.name].filter(Boolean).join(' · ') })))),
        actions: [{ label: t('common.cancel'), value: null }, { label: t('logbook.keep.delete'), variant: 'danger', value: 'delete', title: t('logbook.keep.delete.tip') }, { label: t('logbook.keep.mark'), variant: 'primary', value: 'mark', primary: true, title: t('logbook.keep.mark.tip') }] }).then((x) => x || null);
    }

    /** @param {{dataset: () => any, element: () => {id: number}|null, add: () => void}} o add: a new event about the element */
    function create(o) {
      const el = h('div', { class: 'dm-stack-sm', 'data-log-section': '' }); let turn = 0; let drawn = '';
      async function sync() {
        const fold = /** @type {any} */ (el.closest('dm-collapsible')); const ds = o.dataset(); const x = o.element(); if (!ds || !x || (fold && !fold.open)) return;
        const key = `${keyOf(ds)}:${x.id}`; if (key === drawn) return;
        const my = ++turn; if (!(held.key === keyOf(ds) && held.read)) replace(el, h('dm-progress', { indeterminate: true, label: t('logbook.diary.loading') }));
        let error = ''; await read(ds).catch((err) => { error = String((err && err.message) || err); }); if (my !== turn) return;
        drawn = error ? '' : key; const list = eventsOn(ds, [x.id]); const papers = papersOn(ds, x.id);
        replace(el, error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: error }) : list.length ? h('ol', { class: 'dm-list dm-stack-xs dm-small', 'data-log-section-events': String(list.length) }, list.map((e) => h('li', { 'data-log-section-event': e.guid }, h('strong', { text: [e.from ? `${e.from} – ${e.day}` : e.day, logEvents.kindText(e.kind)].filter(Boolean).join(' · ') }), h('div', { text: [e.name, e.about].filter(Boolean).join(': ') }),
          e.documents.length ? h('div', { class: 'dm-help', text: e.documents.map((d) => d.name || d.identification || d.location).join(', ') }) : null))) : h('p', { class: 'dm-help dm-small', 'data-log-section-none': '', text: t('logbook.section.none') }),
        papers.length ? h('div', { class: 'dm-stack-xs dm-small', 'data-log-section-papers': String(papers.length) }, h('strong', { text: t('logbook.papers.title') }), h('ul', { class: 'dm-list' }, papers.map((p) => h('li', { text: paperText(p) })))) : null,
        h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('logbook.form.open'), icon: 'plus', size: 'sm', title: t('logbook.section.add.tip'), 'data-log-section-add': '', onClick: () => o.add() })));
      }
      return { el, sync, destroy: () => { turn++; el.remove(); } };
    }
    return { read, prime, eventsOn, papersOn, askKeep, create };
  });
})();
