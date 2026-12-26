// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * IsExternal where the file does not say it, for the climate tools (P-2891): derived from the building's topology once per state of the
 * model (data/ifc-ops topologyOf) and kept while the app is open. `decide` is the one way to a climate figure (analysis/climate-figures),
 * so that the tool, the commands, the overview, the live figures, the logbook, an element's impact and the comparison of versions count
 * the same. The reading needs the app's Python, which only the person starts: `derive` is for the panel's button, the rest never starts it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-external', ['data/datasets', 'analysis/climate', 'platform/turns'], (datasets, climate, turns) => {
    const OPENINGS = /^IFC(WALL|WALLSTANDARDCASE|WALLELEMENTEDCASE|DOOR|DOORSTANDARDCASE|WINDOW|WINDOWSTANDARDCASE)$/;
    const asked = (/** @type {any} */ e) => !e.left && OPENINGS.test(String(e.cls || '').toUpperCase());
    /** Walls, doors and windows whose IsExternal the file does not give. @param {{elements: any[]}} data climate.gather's */
    const missing = (data) => data.elements.filter((e) => asked(e) && e.external === null).length;
    /** @typedef {{engine: any, snapshot: number}} Saved a saved version opened beside the model (data/model-diff openOther) */
    /** @type {Map<string, {key: string, work: Promise<Map<number, boolean>>, map: Map<number, boolean>|null, failed: string}>} */ const kept = new Map();
    const placeOf = (/** @type {string} */ id, /** @type {Saved|null|undefined} */ saved) => (saved ? `${id}@${saved.snapshot}` : id);
    datasets.subscribe((/** @type {string} */ type, /** @type {any} */ x) => { if (type === 'deleted' && x && x.id) for (const k of Array.from(kept.keys())) if (k === x.id || k.startsWith(x.id + '@')) kept.delete(k); });
    /** What the model's walls are as they are now: its last step but a choice of climate resources, which moves no wall. A saved version does not change. @param {string} id @param {Saved|null} [saved] */
    async function keyOf(id, saved) {
      if (saved) return 'saved';
      const { engine, meta } = await datasets.ensureOpen(id); const r = await engine.exec("select rowid, ts from _log where coalesce(details, '') not like '%\"climate_choice\"%' order by rowid desc limit 1");
      return [r[0] ? r[0].values[0].join() : '', (meta.model || {}).maxId || '', meta.rowCount || 0].join('|');
    }
    /** What has been derived for the model as it is now, null when nothing has. @param {string} id @param {Saved|null} [saved] @returns {Promise<Map<number, boolean>|null>} */
    async function of(id, saved) { const k = kept.get(placeOf(id, saved)); return k && k.key === await keyOf(id, saved) ? k.map : null; }
    /** Derive it, which starts Python when it does not run and may ask to fetch IfcOpenShell: on the person's press only, unless `ask` is false. @param {string} id @param {{ask?: boolean, saved?: Saved|null}} [o] @returns {Promise<Map<number, boolean>>} */
    async function derive(id, o = {}) {
      const place = placeOf(id, o.saved); const key = await keyOf(id, o.saved); const was = kept.get(place); if (was && was.key === key && !was.failed) return was.work;
      const now = { key, map: /** @type {Map<number, boolean>|null} */ (null), failed: '', work: D.require('data/ifc-ops').topologyOf(id, Object.assign({}, o.saved ? { engine: o.saved.engine } : {}, o.ask === false ? { ask: false } : {})).then(climate.externalFromTopology) }; kept.set(place, now);
      try { now.map = await now.work; return now.map; } catch (err) {
        // A model whose walls cannot be read is not read again by every figure; a package that waits for the person's yes is asked for again.
        if (kept.get(place) === now) { if (err && /** @type {any} */ (err).name === 'ConsentError') kept.delete(place); else now.failed = 'topology_failed'; }
        throw err;
      }
    }
    /** Whether the app's Python runs, without loading or starting anything. */
    const running = () => { const bridge = D.groups.loaded('engines') ? D.require('data/python-bridge').bridge : null; return !!bridge && ['ready', 'busy'].includes(bridge.state); };
    /**
     * What is derived, or can be now without starting or asking anything, and else why not: every climate figure of the app is counted with this.
     * @param {string} id @param {{elements: any[]}} data climate.gather's @param {Saved|null} [saved] @returns {Promise<{map: Map<number, boolean>|null, why: string|null}>} `why` one of WHY
     */
    async function ifRunning(id, data, saved) {
      const map = await of(id, saved); if (map || !missing(data)) return { map, why: null };
      if (!running()) return { map: null, why: 'python_not_running' };
      const was = kept.get(placeOf(id, saved)); if (was && was.failed && was.key === await keyOf(id, saved)) return { map: null, why: was.failed };
      try { return { map: await derive(id, { ask: false, saved }), why: null }; } catch (err) {
        D.log('climate', 'the topology could not be read', err); return { map: null, why: err && /** @type {any} */ (err).name === 'ConsentError' ? 'packages_not_fetched' : 'topology_failed' };
      }
    }
    const WHY = ['python_not_running', 'packages_not_fetched', 'topology_failed'];
    /** climate.decide of a model as the app counts it everywhere: `outside` says how many walls, doors and windows have IsExternal from where, and why some have none. @param {string} id @param {any} data climate.gather's @param {Record<string, string>|null} settled @param {Saved|null} [saved] @returns {Promise<any>} */
    async function decide(id, data, settled, saved) {
      const { map, why } = await ifRunning(id, data, saved); const decided = await turns.through(climate.decideSteps(data, { settled, derived: map }), turns.SHORT);
      const n = counts(decided.elements); return Object.assign(decided, { derived: map, outside: Object.assign(n, { why: n.unknown ? why : null }) });
    }
    /** That the derivation was not made, said the same wherever a climate figure is shown; '' when nothing lacks it. @param {{unknown: number, why: string|null}|null|undefined} outside decide's */
    const note = (outside) => (outside && outside.why ? D.t('climate.external.' + outside.why, { n: D.require('ui/i18n').formatNumber(outside.unknown) }) : '');
    /** What a figure read earlier rests on here: it is read anew once Python has started or the walls have been read. @param {string} id */
    const mark = async (id) => (running() || (await of(id)) ? 1 : 0);
    /** How many walls, doors and windows have IsExternal from where. @param {any[]} elements climate.decide's */
    function counts(elements) {
      const out = { file: 0, topology: 0, host: 0, unknown: 0 };
      for (const e of elements) if (asked(e)) out[/** @type {'file'} */ (e.external === null ? 'unknown' : e.externalFrom || 'file')]++;
      return out;
    }
    return { WHY, missing, keyOf, of, derive, ifRunning, counts, decide, note, mark };
  });
})();
