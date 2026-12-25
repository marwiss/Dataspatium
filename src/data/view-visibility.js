// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a view of a model hides, as BCF says it (P-2550): `{default_visibility, exceptions: [{ifc_guid}]}`, the exceptions being the
 * elements hidden when the rest shows and those shown when the rest is hidden. The views saved with a model and with a coordination
 * model keep it beside their camera, and an issue's viewpoint carries it to other programs; nothing is written in the IFC file. The
 * elements go by GlobalId, so that a view holds over the file's versions: one renamed since is followed (data/guid-moves), one that
 * is gone is told.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/view-visibility', ['data/datasets', 'data/guid-moves', 'data/federation'], (datasets, guidMoves, fed) => {
    /** The elements asked for in one query. */
    const PORTION = 500;

    /** The GlobalIds of the exceptions. @param {any} vis @returns {string[]} */
    const guidsIn = (vis) => [...new Set((vis && Array.isArray(vis.exceptions) ? vis.exceptions : []).map((/** @type {any} */ x) => String((x && x.ifc_guid) || '')).filter(Boolean))];
    /** Whether a visibility narrows the view: everything shown, and nothing shown at all, are what programs write that say nothing. @param {any} vis */
    const narrows = (vis) => guidsIn(vis).length > 0;

    /**
     * Which elements are the exceptions. Those shown when the person chose what to see alone, else those hidden, so that what is
     * added to the model later shows; a filter goes by the shorter list.
     * @param {number[]} all what is drawn @param {number[]} shown @param {'alone'|'filter'|''} how @returns {{others: boolean, ids: number[]}} others: whether the rest shows
     */
    function exceptionsOf(all, shown, how) {
      const on = new Set(shown.map(Number)); const own = all.map(Number); const hidden = own.filter((id) => !on.has(id)); const seen = own.filter((id) => on.has(id));
      if (!hidden.length) return { others: true, ids: [] };
      return how === 'alone' || (how === 'filter' && seen.length && seen.length < hidden.length) ? { others: false, ids: seen } : { others: true, ids: hidden };
    }

    /** @param {string} id @param {string} sql with IN_LIST where the values go @param {any[]} values @returns {Promise<any[][]>} */
    async function ask(id, sql, values) {
      const { engine } = await datasets.ensureOpen(id); const out = [];
      for (let i = 0; i < values.length; i += PORTION) { const part = values.slice(i, i + PORTION); const res = await engine.exec(sql.replace('IN_LIST', part.map(() => '?').join(', ')), part); if (res[0]) out.push(...res[0].values); }
      return out;
    }

    /**
     * A visibility in BCF's form. An element without a GlobalId in the table (a preview's new one) cannot be named.
     * @param {Array<{slot: number, id: string}>} files the model first @param {{others: boolean, ids: number[]}} what the exceptions, by the ids drawn
     * @returns {Promise<{default_visibility: boolean, exceptions: Array<{ifc_guid: string}>}>}
     */
    async function visibilityOf(files, what) {
      const guids = new Set();
      for (const f of files) {
        const own = what.ids.map((id) => fed.split(id)).filter((x) => x.slot === f.slot).map((x) => x.id);
        if (own.length) for (const [guid] of await ask(f.id, 'select guid from data where id in (IN_LIST)', own).catch((err) => { D.log('view-visibility', err); return []; })) if (guid) guids.add(String(guid));
      }
      return guids.size ? { default_visibility: what.others, exceptions: [...guids].map((g) => ({ ifc_guid: g })) } : { default_visibility: true, exceptions: [] };
    }

    /**
     * The elements of the files with these GlobalIds. @param {Array<{slot: number, id: string}>} files the model first @param {string[]} guids
     * @returns {Promise<{ids: number[], missing: string[]}>} ids as they are drawn; missing: the GlobalIds no file has
     */
    async function find(files, guids) {
      const ids = []; const left = new Set(guids);
      for (const f of files) {
        try {
          const moves = await guidMoves.of(f.id); const names = new Map(); for (const g of guids) for (const n of [g, moves[g]]) if (n) names.set(n, (names.get(n) || []).concat(g));
          for (const [id, guid] of await ask(f.id, 'select id, guid from data where guid in (IN_LIST)', [...names.keys()])) { ids.push(fed.idOf(f.slot, Number(id))); for (const g of names.get(String(guid)) || []) left.delete(g); }
        } catch (err) { D.log('view-visibility', f.id, err); } // a linked cloud or mesh has no elements
      }
      return { ids: [...new Set(ids)], missing: [...left] };
    }
    return { guidsIn, narrows, exceptionsOf, visibilityOf, find };
  });
})();
