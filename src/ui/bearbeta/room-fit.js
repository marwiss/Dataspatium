// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Anpassa rummet till väggarna (P-3106): after a merge in which both sides changed walls round a room, its outline and area come from one
 * of them only (data/ifc-merge `outlines`). Each such room is told of with a button: the core's fit_spaces is tried on a copy, the person is
 * asked with the area before and after, and the step is laid in the model's history, where it can be undone. What the core refuses is said
 * in the app's words, and the room stays as it is.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/room-fit', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/thing-words', 'data/datasets'], (base, basic, overlays, thingWords, datasets) => {
    const { h, t, i18n } = base;
    const MOST = 20;
    /** @typedef {{guid: string, name: string, walls: string[], state: 'due'|'busy'|'done'|'failed', text: string, step?: any}} Row */
    /** The rooms of a merge that wait. @param {any} result data/ifc-merge's, or a join's with `outlines` @returns {Row[]} */
    const rowsOf = (result) => ((result && result.outlines) || []).map((/** @type {any} */ x) => ({ guid: x.guid, name: thingWords.plain(x.name || '') || x.guid, walls: x.walls.map((/** @type {string} */ w) => thingWords.plain(w)), state: 'due', text: '' }));

    /** The areas in the core's note of a fitted room, in m². @param {string[]} notes @returns {{now: number, was: number}|null} */
    function areasOf(notes) {
      for (const x of notes) { const m = /was fitted to the walls round it: ([\d.]+) m² where it had ([\d.]+) m²/.exec(x); if (m) return { now: Number(m[1]), was: Number(m[2]) }; }
      return null;
    }
    /** A room's area before and after, in words. @param {string} room @param {{now: number, was: number}} a @returns {string} */
    function areaWords(room, a) {
      const m2 = (/** @type {number} */ v) => i18n.formatNumber(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); const more = Math.round((a.now - a.was) * 100) / 100;
      return t(more > 0 ? 'roomfit.area.more' : more < 0 ? 'roomfit.area.less' : 'roomfit.area.same', { room, now: m2(a.now), was: m2(a.was), diff: m2(Math.abs(more)) });
    }

    /** The finishes by the app's words, not IFC's. @param {string} text @returns {string} */
    const finishes = (text) => text.replace(/\b[A-Z]{5,}\b/g, (k) => (i18n.has('model.edit.covering.kind.' + k) ? t('model.edit.covering.kind.' + k) : k));
    /** The room by its name where the core names it by class and STEP number. @param {string} text @param {string} name @returns {string} */
    const named = (text, name) => text.replace(/<?IfcSpace #\d+(?: '(?:[^'\\]|\\.)*'| "[^"]*")?>?/, () => name);

    /**
     * Fit one room, when the person has said yes to what it becomes. Never throws: the row says how it went.
     * @param {string} datasetId @param {Row} row @param {{mark?: any, redraw?: () => void}} [options] mark: the merge's undo mark, which the step goes with while the merge is the model's last change
     */
    async function fit(datasetId, row, options = {}) {
      if (row.state === 'busy' || row.state === 'done') return;
      const redraw = options.redraw || (() => {}); row.state = 'busy'; row.text = ''; redraw();
      try {
        await D.ensure(['recipes', 'ai']); const ops = D.require('data/ifc-ops'); const recipes = D.require('data/recipes'); const words = D.require('ai/core-words');
        const changes = JSON.stringify([{ tool: 'fit_spaces', ids: [row.guid] }]); const { report } = await ops.previewChangeset(datasetId, changes);
        const notes = (report.notes || []).map(String); const areas = areasOf(notes);
        if (!areas && notes.some((/** @type {string} */ x) => /fitted the walls already/.test(x))) { ops.forgetPreview(); row.state = 'done'; row.text = t('roomfit.fits', { room: row.name }); return; }
        const said = notes.filter((/** @type {string} */ x) => !/was fitted to the walls round it/.test(x)).map((/** @type {string} */ x) => finishes(words.noteOf(x)));
        const ok = await overlays.dialog.confirm([areas ? areaWords(row.name, areas) : t('roomfit.quantities', { room: row.name }), ...said, t('roomfit.ask')].join('\n'), { title: t('roomfit.button'), okLabel: t('roomfit.do') });
        if (!ok) { ops.forgetPreview(); row.state = 'due'; return; }
        const { standing, follows } = D.require('data/ifc-merge'); const after = options.mark && standing(datasetId, options.mark);
        await recipes.apply(datasetId, 'ifc_changeset', { changes, provenance: JSON.stringify({ card: 'room-fit', at: new Date().toISOString() }) }, { description: t('roomfit.step', { room: row.name }) });
        row.step = recipes.undoMark(datasetId); if (after) follows(options.mark, row.step);
        row.state = 'done'; row.text = areas ? areaWords(row.name, areas) : t('roomfit.done', { room: row.name });
      } catch (err) {
        D.log('room-fit', err); row.state = 'failed';
        row.text = named(await D.ensure(['ai'], () => D.require('ai/core-words').refusalOf(err)).catch(() => String((err && err.message) || err)), row.name);
      } finally { redraw(); }
    }

    /**
     * The rooms with their buttons. @param {string} datasetId @param {Row[]|undefined} rows @param {{mark?: any, redraw: () => void, disabled?: boolean}} options @returns {HTMLElement[]}
     */
    function view(datasetId, rows, options) {
      const busy = (rows || []).some((x) => x.state === 'busy'); const recipes = D.has('data/recipes') ? D.require('data/recipes') : null;
      return (rows || []).slice(0, MOST).map((x) => {
        // Taken back with Ångra: the room waits again.
        if (x.state === 'done' && x.step && recipes && !recipes.undoMarks(datasetId).includes(x.step)) Object.assign(x, { state: 'due', text: '', step: null });
        const told = t('cde.merge.outline', { room: x.name, walls: x.walls.slice(0, 8).join(', ') + (x.walls.length > 8 ? ' …' : '') });
        return h('div', { class: 'dm-stack-xs', 'data-room-fit': x.state, 'data-room-fit-guid': x.guid },
          x.state === 'done' ? h('p', { class: 'dm-help dm-xs', role: 'status', text: x.text }) : h('p', { class: 'dm-warn dm-xs', text: told }),
          x.state === 'failed' ? h('p', { class: 'dm-error dm-xs', role: 'status', 'data-room-fit-why': '', text: t('roomfit.failed', { why: x.text }) }) : null,
          x.state === 'done' ? null : h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('roomfit.button'), icon: 'refresh-cw', size: 'sm', title: t('roomfit.tip'), loading: x.state === 'busy', disabled: !!options.disabled || (busy && x.state !== 'busy'), 'data-room-fit-do': '', onClick: () => { void fit(datasetId, x, options); } })));
      });
    }
    /** The rooms of a join in Jämför versioner by their model: the panel begins anew on the version joined, and is closed and opened. @type {Map<string, {rows: Row[], mark: any}>} */
    const held = new Map(); /** @type {Set<(id: string) => void>} */ const drawn = new Set();
    /** @param {string} datasetId @param {any} joined data/work-copies join's answer */
    function hold(datasetId, joined) { const rows = rowsOf(joined); if (rows.length) held.set(datasetId, { rows, mark: joined.mark }); else held.delete(datasetId); for (const fn of drawn) fn(datasetId); }
    /** The rooms held for a model, drawn again when they or the model change; none once the join is taken back. @param {string} datasetId @param {string} attribute the box's own @returns {{el: HTMLElement, stop: () => void}} */
    function box(datasetId, attribute) {
      const el = h('div', { class: 'dm-stack-sm', [attribute]: '' });
      const draw = () => {
        const now = held.get(datasetId); const stands = !!now && D.require('data/recipes').undoMarks(datasetId).includes(now.mark); el.hidden = !stands;
        el.replaceChildren(...(now && stands ? view(datasetId, now.rows, { mark: now.mark, redraw: () => { for (const fn of drawn) fn(datasetId); } }) : []));
      };
      const own = (/** @type {string} */ id) => { if (id === datasetId) draw(); }; drawn.add(own); draw();
      const off = datasets.subscribe((/** @type {string} */ type, /** @type {any} */ x) => { if (x && x.id === datasetId && held.has(datasetId) && (type === 'updated' || type === 'saved')) draw(); else if (type === 'deleted' && x) held.delete(x.id); });
      return { el, stop: () => { drawn.delete(own); off(); } };
    }
    return { rowsOf, areasOf, areaWords, fit, view, hold, box };
  });
})();
