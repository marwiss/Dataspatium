// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * IsExternal where the file does not say it, for the climate tools (P-2891): derived from the building's topology once per state of the
 * model (data/ifc-ops topologyOf) and kept while the app is open. `decide` is the one way to a climate figure (analysis/climate-figures),
 * so that the tool, the commands, the overview, the live figures, the logbook, an element's impact and the comparison of versions count
 * the same. The reading needs the app's Python, which only the person starts: `derive` is for the panel's button, the rest never starts it.
 * An answer the person or an AI has asked for reads the walls at once (`read`). A view that only shows a figure never does: it tells that it is
 * open (`watch`), and the walls are read once the model has stood still a while, a storey at a time and behind whatever else Python is asked
 * for, so that drawing is not held up. Until then what was derived last counts, and the view says so.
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
    /** What was derived last for each model, for the views until its walls have been read again. @type {Map<string, Map<number, boolean>>} */ const last = new Map();
    /** The views that show a climate figure of a model, and the reading they wait for: `refused` the state of the model for which a package was missing. @type {Map<string, {views: Map<Element, {alive: () => boolean, done: () => void}>, timer: number, reading: {key: string, wanted: boolean}|null, refused: string}>} */ const waits = new Map();
    /** How long the model stands still before its walls are read for a view (ms). */ const quiet = { pause: 4000 };
    const placeOf = (/** @type {string} */ id, /** @type {Saved|null|undefined} */ saved) => (saved ? `${id}@${saved.snapshot}` : id);
    datasets.subscribe((/** @type {string} */ type, /** @type {any} */ x) => { if (!x || !x.id) return;
      if (type === 'deleted') { for (const k of Array.from(kept.keys())) if (k === x.id || k.startsWith(x.id + '@')) kept.delete(k); last.delete(x.id); const w = waits.get(x.id); if (w) { clearTimeout(w.timer); w.views.clear(); } } else if (['dirty', 'updated', 'replaced'].includes(type)) void stepped(x.id);
    });
    /** What the model's walls are as they are now: its last step but what is said for the climate tools, which moves no wall. A saved version does not change. @param {string} id @param {Saved|null} [saved] */
    async function keyOf(id, saved) {
      if (saved) return 'saved';
      const { engine, meta } = await datasets.ensureOpen(id); const r = await engine.exec("select rowid, ts from _log where coalesce(details, '') not like '%\"climate_choice\"%' and coalesce(details, '') not like '%\"climate_data\"%' order by rowid desc limit 1");
      return [r[0] ? r[0].values[0].join() : '', (meta.model || {}).maxId || '', meta.rowCount || 0].join('|');
    }
    /** What has been derived for the model as it is now, null when nothing has. @param {string} id @param {Saved|null} [saved] @returns {Promise<Map<number, boolean>|null>} */
    async function of(id, saved) { const k = kept.get(placeOf(id, saved)); return k && k.key === await keyOf(id, saved) ? k.map : null; }
    /** Derive it, which starts Python when it does not run and may ask to fetch IfcOpenShell: on the person's press only, unless `ask` is false. @param {string} id @param {{ask?: boolean, saved?: Saved|null}} [o] @returns {Promise<Map<number, boolean>>} */
    async function derive(id, o = {}) {
      const place = placeOf(id, o.saved); const key = await keyOf(id, o.saved); const was = kept.get(place); if (was && was.key === key && !was.failed) return was.work;
      const now = { key, map: /** @type {Map<number, boolean>|null} */ (null), failed: '', work: D.require('data/ifc-ops').topologyOf(id, Object.assign({}, o.saved ? { engine: o.saved.engine } : {}, o.ask === false ? { ask: false } : {})).then(climate.externalFromTopology) }; kept.set(place, now);
      const w = o.saved ? null : waits.get(id); if (w) { clearTimeout(w.timer); w.timer = 0; if (w.reading) w.reading.wanted = false; w.refused = ''; }
      try { now.map = await now.work; if (!o.saved) { last.set(id, now.map); tell(id); } return now.map; } catch (err) {
        // A model whose walls cannot be read is not read again by every figure; a package that waits for the person's yes is asked for again.
        if (kept.get(place) === now) { if (err && /** @type {any} */ (err).name === 'ConsentError') kept.delete(place); else now.failed = 'topology_failed'; }
        throw err;
      }
    }
    /** Whether the app's Python runs, without loading or starting anything. */
    const bridgeNow = () => (D.groups.loaded('engines') ? D.require('data/python-bridge').bridge : null); const running = () => { const bridge = bridgeNow(); return !!bridge && ['ready', 'busy'].includes(bridge.state); };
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
    /** What only a view that waits for the reading says: that the walls are not read yet, and that they were read before the last change. */ const WAITS = ['topology_waits', 'topology_earlier'];

    /** The view in `el` shows a climate figure of the model for as long as it is `alive`; `done` draws it anew once the walls have been read. @param {string} id @param {Element} el @param {{alive: () => boolean, done: () => void}} view */
    function watch(id, el, view) {
      let w = waits.get(id); if (!w) { w = { views: new Map(), timer: 0, reading: null, refused: '' }; waits.set(id, w); }
      for (const [k, v] of Array.from(w.views)) if (!v.alive()) w.views.delete(k);
      w.views.set(el, view);
    }
    const seen = (/** @type {string} */ id) => { const w = waits.get(id); return !!w && Array.from(w.views.values()).some((v) => v.alive()); };
    /** Every open view draws its figure anew, but none while the person writes in it. @param {string} id */
    function tell(id) {
      const w = waits.get(id); if (!w) return;
      for (const [el, v] of Array.from(w.views)) {
        const go = () => { if (w.views.get(el) !== v) return; if (!v.alive()) { w.views.delete(el); return; } const at = document.activeElement; if (at && el.contains(at) && at.matches('textarea, input:not([type="checkbox"]):not([type="radio"])')) { setTimeout(go, 500); return; } v.done(); };
        go();
      }
    }
    /** The walls are to be read when the model has stood still from now. @param {string} id @param {boolean} [again] the quiet time begins anew */
    function later(id, again = false) {
      const w = waits.get(id); if (!w || (w.timer && !again)) return;
      clearTimeout(w.timer); w.timer = 0; if (w.reading && w.reading.wanted) return;
      if (seen(id)) w.timer = window.setTimeout(() => { w.timer = 0; void readBehind(id).catch((err) => D.log('climate', 'the topology could not be read', err)); }, quiet.pause);
    }
    /** The model has got a step: a reading of what it was is of no use, and the quiet time begins anew. @param {string} id */
    async function stepped(id) {
      const w = waits.get(id); if (!w) return;
      if (w.timer) { later(id, true); return; }
      const r = w.reading; if (r && r.wanted && r.key !== await keyOf(id).catch(() => '')) { r.wanted = false; later(id, true); }
    }
    /** @param {string} id */
    async function readBehind(id) {
      const w = waits.get(id); if (!w || w.reading || !seen(id) || !running()) return;
      const bridge = bridgeNow(); if (!bridge || bridge.state !== 'ready' || bridge.waiting) { later(id); return; }
      const key = await keyOf(id); const was = kept.get(id); if ((was && was.key === key) || w.reading) return;
      const mine = w.reading = { key, wanted: true }; let done = false;
      try {
        const storeys = await D.require('data/ifc-ops').topologyBehind(id, () => mine.wanted && seen(id));
        if (storeys && mine.wanted && key === await keyOf(id)) { const map = climate.externalFromTopology(storeys); kept.set(id, { key, work: Promise.resolve(map), map, failed: '' }); last.set(id, map); done = true; }
      } catch (err) {
        const name = err && /** @type {any} */ (err).name; if (!mine.wanted) return;
        // Told once for each state of the model: a view that draws it anew must not ask for the reading for ever.
        if (name === 'ConsentError') { done = w.refused !== key; w.refused = key; } else if (name !== 'AbortError') { D.log('climate', 'the topology could not be read', err); kept.set(id, { key, work: Promise.reject(err), map: null, failed: 'topology_failed' }); kept.get(id).work.catch(() => {}); done = true; }
      } finally { w.reading = null; if (!done && w.refused !== key) later(id); }
      if (done) tell(id);
    }
    /** What a view counts with: never a reading of its own, but what was derived last, while the walls are to be read behind it. @param {string} id @param {{elements: any[]}} data @returns {Promise<{map: Map<number, boolean>|null, why: string|null}>} */
    async function shown(id, data) {
      const map = await of(id); if (map || !missing(data)) return { map, why: null };
      if (!running()) return { map: null, why: 'python_not_running' };
      const key = await keyOf(id); const was = kept.get(id); if (was && was.failed && was.key === key) return { map: null, why: was.failed };
      const w = waits.get(id); if (w && w.refused === key) return { map: null, why: 'packages_not_fetched' };
      later(id); const before = last.get(id) || null; return { map: before, why: before ? 'topology_earlier' : 'topology_waits' };
    }
    /** climate.decide of a model as the app counts it everywhere: `outside` says how many walls, doors and windows have IsExternal from where, and why some have none. @param {string} id @param {any} data climate.gather's @param {Record<string, string>|null} settled @param {{saved?: Saved|null, read?: boolean}} [o] `read`: the answer is asked for, so the walls are read at once; else it is a view's (`watch`) @returns {Promise<any>} */
    async function decide(id, data, settled, o = {}) {
      const { map, why } = o.read || o.saved ? await ifRunning(id, data, o.saved) : await shown(id, data); const decided = await turns.through(climate.decideSteps(data, { settled, derived: map }), turns.SHORT);
      const n = counts(decided.elements); return Object.assign(decided, { derived: map, outside: Object.assign(n, { why: n.unknown || why === 'topology_earlier' ? why : null }) });
    }
    /** That the derivation was not made, said the same wherever a climate figure is shown; '' when nothing lacks it. @param {{unknown: number, why: string|null}|null|undefined} outside decide's */
    const note = (outside) => (outside && outside.why ? D.t('climate.external.' + outside.why, { n: D.require('ui/i18n').formatNumber(outside.unknown) }) : '');
    /** What a figure read earlier rests on here: it is read anew once Python has started or the walls have been read. @param {string} id */
    const mark = async (id) => { if (await of(id)) return 2; const w = waits.get(id); const was = kept.get(id); if ((was && was.failed) || (w && w.refused)) { const key = await keyOf(id); if (was && was.failed && was.key === key) return 3; if (w && w.refused === key) return 4; } return running() ? 1 : 0; };
    /** How many walls, doors and windows have IsExternal from where. @param {any[]} elements climate.decide's */
    function counts(elements) {
      const out = { file: 0, topology: 0, host: 0, unknown: 0 };
      for (const e of elements) if (asked(e)) out[/** @type {'file'} */ (e.external === null ? 'unknown' : e.externalFrom || 'file')]++;
      return out;
    }
    return { WHY, WAITS, quiet, missing, keyOf, of, derive, ifRunning, watch, counts, decide, note, mark };
  });
})();
