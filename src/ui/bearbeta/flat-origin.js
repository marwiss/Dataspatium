// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Hämtad lägenhet (P-3340), a part of the inspector for what was fetched with Lägenhet från annan fil: whether the file it came from has
 * changed since, and what is changed, new and gone there. That the file is not in the workspace, or has not been written to, is read
 * without Python (data/flat-source quickly); the rest when Python already runs, else when the person presses the button. Nothing is read
 * before something is chosen, and nothing of a model without references to a library's entries.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/flat-origin', ['ui/base', 'ui/basic', 'data/flat-source'], (base, basic, source) => {
    const { h, t, i18n } = base;
    /** How many things a list names. */ const SHOWN = 8;
    const KINDS = ['changed', 'added', 'removed'];

    /**
     * @param {{dataset: () => any, changed: () => void, choose?: (ids: number[]) => void, python?: () => boolean, log?: (err: any) => void}} host
     *   dataset: the model shown, as saved; changed: the inspector is to be drawn again; python: whether it runs; choose: these are chosen in the views
     */
    function create(host) {
      let at = ''; /** @type {any} */ let marks = null; /** What is known of each flat. @type {Map<number, {state: string, row: any, busy: boolean, error: string}>} */ const known = new Map();
      const running = host.python || (() => { const b = D.has('data/python-bridge') ? D.require('data/python-bridge').bridge : null; return !!b && (b.state === 'ready' || b.state === 'busy'); });
      const hasRefs = (/** @type {any} */ ds) => ((ds.model && ds.model.types) || []).some((/** @type {any} */ x) => /^IfcLibraryReference$/i.test(String(x.name)) && Number(x.count) > 0);

      /** The part for what is chosen, or null when it is no part of such a flat; drawn again when more is known. @param {number} id @returns {HTMLElement|null} */
      function section(id) {
        const ds = host.dataset(); if (!ds || !hasRefs(ds)) return null; const key = `${ds.id}:${ds.updatedAt || ''}`;
        if (at !== key) { at = key; marks = null; known.clear(); source.marksOf(ds.id).then((got) => { if (at !== key) return; marks = got; if (got.of.size) host.changed(); }, (err) => { D.log('flat-origin', err); }); }
        const of = marks ? marks.of.get(Number(id)) || [] : []; if (!of.length) return null;
        for (const f of of) if (!known.has(f)) look(ds, key, f);
        const said = new Set(); const parts = of.flatMap((/** @type {number} */ f) => { const el = one(ds, key, f, of.length > 1); const same = el.textContent || ''; if (said.has(same)) return []; said.add(same); return [el]; });
        return h('div', { class: 'dm-stack-sm', 'data-flat-origin': of.join(' ') }, ...parts);
      }
      /** What can be said at once of a flat's file, and the rest when Python runs. @param {any} ds @param {string} key @param {number} f */
      function look(ds, key, f) {
        const mine = { state: '', row: null, busy: false, error: '' }; known.set(f, mine); const file = marks.from.get(f) || { library: '', version: '' };
        source.quickly(ds.id, file).then((state) => { if (at !== key) return; mine.state = state || ''; if (state !== 'not_open' && running()) { void read(ds, key); return; } if (!state) mine.state = 'written'; host.changed(); }, (err) => { D.log('flat-origin', err); mine.state = 'written'; if (at === key) host.changed(); });
      }
      /** The core's answer for every flat of the model. @param {any} ds @param {string} key */
      async function read(ds, key) {
        for (const x of known.values()) { x.busy = true; x.error = ''; } host.changed();
        try { const got = await source.stateOf(ds.id); if (at !== key) return; for (const row of got.flats) known.set(Number(row.id), { state: row.state, row, busy: false, error: '' }); } catch (err) {
          if (at !== key) return; if (host.log) host.log(err); for (const x of known.values()) { x.error = D.has('ai/core-words') ? D.require('ai/core-words').refusalOf(err) : String((/** @type {any} */ (err) || {}).message || err); if (!x.state) x.state = 'written'; }
        }
        for (const x of known.values()) x.busy = false; host.changed();
      }
      /** @param {any} ds @param {string} key @param {number} f @param {boolean} several */
      function one(ds, key, f, several) {
        const x = /** @type {any} */ (known.get(f)) || { state: '', row: null, busy: true, error: '' }; const file = marks.from.get(f) || { library: '' }; const row = x.row; const name = row && row.name; const state = x.busy ? 'busy' : x.state || 'busy';
        const button = () => basic.button({ label: t('flatorigin.read'), icon: 'refresh-cw', size: 'sm', title: t('flatorigin.read.tip'), 'data-flat-origin-read': '', onClick: () => { void read(ds, key); } });
        return h('div', { class: 'dm-stack-sm', 'data-flat-origin-state': state },
          h('p', { class: 'dm-small', text: t('flatorigin.from', { name: file.library || t('model.types.unnamed') }) + (several && name ? ` (${name})` : '') }),
          h('p', { class: state === 'changed' || state === 'gone' ? 'dm-warn' : 'dm-small', role: 'status', text: t('flatorigin.' + state) + (state === 'unread' && row && row.why && D.has('ai/core-words') ? ' ' + D.require('ai/core-words').wordsOf(row.why) : '') }),
          row && KINDS.some((k) => (row[k] || []).length) ? Object.assign(/** @type {any} */ (h('dm-kv', { 'data-flat-origin-lists': '' })), { items: KINDS.filter((k) => (row[k] || []).length).map((k) => ({ label: t('flatorigin.list.' + k), value: names(row[k]) })) }) : null,
          x.error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: x.error }) : null,
          state === 'changed' || state === 'gone' ? h('p', { class: 'dm-help dm-xs', text: t('flatorigin.take') }) : null, state === 'written' ? button() : null);
      }
      /** The things of a list, by name or what they are. @param {any[]} list */
      function names(list) {
        const words = D.has('ui/thing-words') ? D.require('ui/thing-words') : null; const all = list.map((x) => [x.ifc_class && words ? words.classWord(String(x.ifc_class)) : '', x.name || ''].filter(Boolean).join(' ') || x.global_id);
        return all.slice(0, SHOWN).join(', ') + (all.length > SHOWN ? ' ' + t('flat.more', { n: i18n.formatNumber(all.length - SHOWN) }) : '');
      }
      return { section, known };
    }
    return { create };
  });
})();
