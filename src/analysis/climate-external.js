// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * IsExternal where the file does not say it, for the climate tools (P-2891): derived from the building's topology once per state of the
 * model (data/ifc-ops topologyOf) and kept while the app is open, so that Klimatpåverkan and the command compute_climate count the
 * same. The reading needs the app's Python, which only the person starts: `derive` is for the panel's button, `ifRunning` for a command.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-external', ['data/datasets', 'analysis/climate'], (datasets, climate) => {
    const OPENINGS = /^IFC(WALL|WALLSTANDARDCASE|WALLELEMENTEDCASE|DOOR|DOORSTANDARDCASE|WINDOW|WINDOWSTANDARDCASE)$/;
    const asked = (/** @type {any} */ e) => !e.left && OPENINGS.test(String(e.cls || '').toUpperCase());
    /** Walls, doors and windows whose IsExternal the file does not give. @param {{elements: any[]}} data climate.gather's */
    const missing = (data) => data.elements.filter((e) => asked(e) && e.external === null).length;
    /** @type {Map<string, {key: string, work: Promise<Map<number, boolean>>, map: Map<number, boolean>|null}>} */ const kept = new Map();
    datasets.subscribe((/** @type {string} */ type, /** @type {any} */ x) => { if (type === 'deleted' && x && x.id) kept.delete(x.id); });
    /** What the model's walls are as they are now: its last step but a choice of climate resources, which moves no wall. @param {string} id */
    async function keyOf(id) {
      const { engine, meta } = await datasets.ensureOpen(id); const r = await engine.exec("select rowid, ts from _log where coalesce(details, '') not like '%\"climate_choice\"%' order by rowid desc limit 1");
      return [r[0] ? r[0].values[0].join() : '', (meta.model || {}).maxId || '', meta.rowCount || 0].join('|');
    }
    /** What has been derived for the model as it is now, null when nothing has. @param {string} id @returns {Promise<Map<number, boolean>|null>} */
    async function of(id) { const k = kept.get(id); return k && k.key === await keyOf(id) ? k.map : null; }
    /** Derive it, which starts Python when it does not run: on the person's press only. @param {string} id @returns {Promise<Map<number, boolean>>} */
    async function derive(id) {
      const key = await keyOf(id); const was = kept.get(id); if (was && was.key === key) return was.work;
      const now = { key, map: /** @type {Map<number, boolean>|null} */ (null), work: D.require('data/ifc-ops').topologyOf(id).then(climate.externalFromTopology) }; kept.set(id, now);
      try { now.map = await now.work; return now.map; } catch (err) { if (kept.get(id) === now) kept.delete(id); throw err; }
    }
    /** What is derived, or can be now without starting anything, and else why not. @param {string} id @param {{elements: any[]}} data @returns {Promise<{map: Map<number, boolean>|null, why: string|null}>} */
    async function ifRunning(id, data) {
      const map = await of(id); if (map || !missing(data)) return { map, why: null };
      const bridge = D.groups.loaded('engines') ? D.require('data/python-bridge').bridge : null; if (!bridge || !['ready', 'busy'].includes(bridge.state)) return { map: null, why: 'python_not_running' };
      try { return { map: await derive(id), why: null }; } catch (err) { D.log('climate', 'the topology could not be read', err); return { map: null, why: String((err && /** @type {any} */ (err).message) || err).trim().split('\n').pop() || 'error' }; }
    }
    /** How many walls, doors and windows have IsExternal from where. @param {any[]} elements climate.decide's */
    function counts(elements) {
      const out = { file: 0, topology: 0, host: 0, unknown: 0 };
      for (const e of elements) if (asked(e)) out[/** @type {'file'} */ (e.external === null ? 'unknown' : e.externalFrom || 'file')]++;
      return out;
    }
    return { missing, of, derive, ifRunning, counts };
  });
})();
