// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The background map each map view last had for each dataset: chosen on Bearbeta's map, on the plan map or at the place of a
 * new building, it is there again when the person comes back to the dataset, later in the session and after a reload. A choice
 * made in this session comes back as it was. One kept from an earlier session comes back only when nothing would be asked for
 * it: no background map, a raster of the workspace, or a background map from the net when the consent for background maps is
 * kept for good (an orthophoto with a key only when its key is already in the session). Otherwise the view starts without a
 * background map, so that a link opened at start asks nothing and fetches nothing.
 * The setting `basemaps.remembered` holds one object by dataset id, {<id>: {at, <view>: choice, layers}}, for the MAX datasets
 * chosen last that still exist. A choice holds the background map's id and what the person entered with it (a WMS, OGC API –
 * Tiles, the plan map's grid), never a key: an orthophoto's key stays in api/secrets. `layers` is the map's layers the person
 * hid ({hidden: [key]}, ui/viz/layer-list), kept the same way; a layer not named there shows.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/basemap-memory', ['platform/storage/idb', 'platform/consent', 'viz/orthophotos', 'data/datasets', 'ui/viz/basemap-choice'], (idb, consent, orthophotos, datasets, basemapChoice) => {
    const SETTING = 'basemaps.remembered';
    /** The datasets whose choices the setting keeps, the latest first. */
    const MAX = 200;
    /** What the person chose in this session: view and dataset id → choice. @type {Map<string, any>} */
    const session = new Map();
    /** The setting, read once a session. @type {Promise<Record<string, any>>|null} */
    let stored = null;
    /** The writes in order, so that two choices close together both arrive. */
    let writing = Promise.resolve();
    const keyOf = (view, id) => view + '\n' + id;
    const copy = (v) => JSON.parse(JSON.stringify(v));
    const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
    /** A choice that keeps nothing: no background map and nothing else set. */
    const empty = (choice) => Object.values(choice).every((v) => v === null || v === undefined || v === 'none');

    function read() {
      if (!stored) stored = idb.getSetting(SETTING, null).then((v) => (isObject(v) ? v : {})).catch((err) => { D.log('basemaps', err); return {}; });
      return stored;
    }

    /**
     * The setting's entries for the datasets that exist (all of them when `ids` is null), the latest first and at most `max`.
     * @param {Record<string, any>} all @param {Set<string>|null} ids @param {number} [max]
     * @returns {Record<string, any>}
     */
    function trim(all, ids, max = MAX) {
      const entries = Object.entries(isObject(all) ? all : {}).filter(([id, e]) => isObject(e) && (!ids || ids.has(id)));
      entries.sort((a, b) => (Number(b[1].at) || 0) - (Number(a[1].at) || 0));
      return Object.fromEntries(entries.slice(0, max));
    }
    async function persist(view, id, choice) {
      let ids = null;
      try { ids = new Set((await datasets.list('all')).map((d) => d.id)); } catch (err) { D.log('basemaps', err); }
      stored = Promise.resolve(await idb.changeSetting(SETTING, {}, (was) => {
        const all = Object.assign({}, isObject(was) ? was : {}); const entry = Object.assign({}, all[id]);
        if (empty(choice)) delete entry[view]; else entry[view] = choice;
        delete all[id];
        if (Object.keys(entry).some((k) => k !== 'at')) all[id] = Object.assign(entry, { at: Date.now() });
        return trim(all, ids);
      }));
    }

    /**
     * Remember the person's choice of background map for a dataset in a view ('map', 'plan', 'site'): at once for this session,
     * then in the setting. Resolves when it is written; a failed write is logged, and the session keeps the choice.
     * @param {string} view @param {string} datasetId @param {{basemap: string, [key: string]: any}} choice
     * @returns {Promise<void>}
     */
    function remember(view, datasetId, choice) {
      if (!view || !datasetId || !choice || typeof choice.basemap !== 'string') return Promise.resolve();
      const kept = copy(choice);
      session.set(keyOf(view, datasetId), kept);
      writing = writing.then(() => persist(view, datasetId, kept)).catch((err) => D.log('basemaps', err));
      return writing;
    }

    /** True when a background map kept from an earlier session can be drawn without asking anything. @param {string} id */
    async function quiet(id) {
      if (id === 'none' || id.startsWith(basemapChoice.RASTER)) return true;
      if ((await consent.state('basemaps')) !== 'granted') return false;
      if (!orthophotos.isPreset(id)) return true;
      const preset = await orthophotos.get(id).catch(() => null);
      return !!preset && orthophotos.ready(preset);
    }
    /**
     * The choice to restore for a dataset in a view, or null when none is remembered. One made in this session comes as it was;
     * one from the setting keeps its background map only when nothing would be asked for it (see the top), else its background
     * map is 'none' and the rest of it (the plan map's grid, a WMS entered) comes as it was. Never asks and never fetches.
     * @param {string} view @param {string} datasetId @returns {Promise<any|null>}
     */
    async function recall(view, datasetId) {
      if (!view || !datasetId) return null;
      const own = session.get(keyOf(view, datasetId));
      if (own) return copy(own);
      const entry = (await read())[datasetId];
      const kept = isObject(entry) && isObject(entry[view]) && typeof entry[view].basemap === 'string' ? copy(entry[view]) : null;
      if (!kept) return null;
      if (!(await quiet(kept.basemap).catch(() => false))) kept.basemap = 'none';
      return kept;
    }

    /**
     * The latest choice in a view, of any dataset, with a background map that `fits` (such as the plan view's for the map's grid,
     * F512 a), when that map can be drawn without asking anything (as recall); null otherwise. Never asks and never fetches.
     * @param {string} view @param {(choice: any) => boolean} fits @returns {Promise<any|null>}
     */
    async function latest(view, fits) {
      await writing;
      const all = await read();
      const found = Object.values(all).filter((e) => isObject(e) && isObject(e[view]) && typeof e[view].basemap === 'string' && e[view].basemap !== 'none' && fits(e[view]))
        .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))[0];
      if (!found) return null;
      const kept = copy(found[view]);
      return (await quiet(kept.basemap).catch(() => false)) ? kept : null;
    }

    /**
     * The background map when a view offers it now (`choices` as its select's options), else 'none': a remembered one that is
     * gone or does not cover the dataset is not drawn. @param {string} id @param {Array<{value: string}>} choices
     */
    function within(id, choices) { return id === 'none' || choices.some((c) => c.value === id) ? id : 'none'; }

    /** The field of a dataset's entry that holds the layers the person hid (a view name never takes it). */
    const LAYERS = 'layers';
    /**
     * Remember the layers the person hid on a dataset's map (ui/viz/layer-list): at once for this session, then in the setting;
     * none hidden leaves nothing in the setting. @param {string} datasetId @param {Iterable<string>} hidden @returns {Promise<void>}
     */
    function rememberLayers(datasetId, hidden) {
      if (!datasetId) return Promise.resolve();
      const kept = { hidden: Array.from(hidden || [], String).slice(0, 2000) };
      session.set(keyOf(LAYERS, datasetId), kept);
      writing = writing.then(() => persist(LAYERS, datasetId, kept.hidden.length ? kept : {})).catch((err) => D.log('basemaps', err));
      return writing;
    }
    /**
     * The layers hidden on a dataset's map, this session's or the setting's, or null when none are remembered. Never asks.
     * @param {string} datasetId @returns {Promise<string[]|null>}
     */
    async function recallLayers(datasetId) {
      if (!datasetId) return null;
      const own = session.get(keyOf(LAYERS, datasetId));
      if (own) return own.hidden.slice();
      const entry = (await read())[datasetId];
      const kept = isObject(entry) && isObject(entry[LAYERS]) && Array.isArray(entry[LAYERS].hidden) ? entry[LAYERS].hidden : null;
      return kept ? kept.map(String) : null;
    }

    /** Forget this session's choices and read the setting again on the next recall, as after a reload (for the tests). */
    function reset() { session.clear(); stored = null; }

    /** The part of each dataset's map last in view, this session only (never in the setting): dataset id → box in degrees. */
    const views = new Map();
    /**
     * Remember the part of a dataset's map in view, [west, south, east, north] in degrees, for this session only (the plan sheet's
     * *Kartvyn i Bearbeta*, F519 a). @param {string} datasetId @param {number[]} box
     */
    function rememberView(datasetId, box) {
      if (datasetId && Array.isArray(box) && box.length === 4 && box.every(Number.isFinite) && box[2] > box[0] && box[3] > box[1]) views.set(datasetId, box.slice());
    }
    /** The part of a dataset's map last in view in this session, or null. @param {string} datasetId @returns {number[]|null} */
    function recallView(datasetId) { const b = views.get(datasetId); return b ? b.slice() : null; }

    return { SETTING, MAX, remember, recall, latest, within, trim, reset, rememberLayers, recallLayers, rememberView, recallView };
  });
})();
