// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a change does to the ways into the rooms (P-3025): a room that loses its last way in, one that is no longer reached from outside
 * and one that is reached only through another room, for the trial of an AI's steps. The model as it is and the changed file are both
 * tried by the design checks' own core (D01, D03 and D04, analysis/design-core), and only what the change made so is told: what was so
 * before it is Brister's to say. A hall, a corridor or a stairwell is there to be passed and is not told of.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/room-reach', ['data/datasets', 'analysis/design-checks', 'analysis/ways', 'analysis/rule-geometry'], (datasets, design, ways, rules) => {
    /** The largest file tried on its own, in bytes, and the most warnings of an answer. */
    const LARGEST = 60e6; const MOST = 20;
    /** The steps that touch neither rooms, walls nor what stands in them. */
    const HARMLESS = /^(set_|compute_|remove_(psets|properties|classification|drawing|phase)|create_(task|work|cost|resource|action|project_order|drawing|annotation|dimension|line|port)|manage_)/;
    /** @typedef {{guid: string, name: string, storey: string, passage: boolean, way: 'ok'|'shut'|'cut', through: string[]}} Room @typedef {{entrances: number, rooms: Map<string, Room>}} Reach */
    /** The model's own, until its file changes. @type {{key: string, got: Promise<Reach>}|null} */ let last = null;

    /** @param {any} raw the core's @param {Map<number, any>} rows @param {any[]} listed the rooms with their long names @returns {Reach} */
    function reachOf(raw, rows, listed) {
      const more = new Map(listed.map((r) => [Number(r.id), r])); const guid = (/** @type {number} */ id) => (rows.get(id) || {}).guid || '#' + id;
      return { entrances: raw.entrances, rooms: new Map(raw.rooms.map((/** @type {any} */ r) => {
        const x = more.get(r.id) || {}; const name = Array.from(new Set([(rows.get(r.id) || {}).namn, x.longName].filter(Boolean))).join(' ');
        return [guid(r.id), { guid: guid(r.id), name: name || '#' + r.id, storey: r.storey, passage: rules.PASSAGE.test(name), way: r.way, through: r.through.map(guid) }];
      })) };
    }
    /** @param {string} datasetId @returns {Promise<Reach>} */
    function before(datasetId) {
      const key = datasetId + ':' + datasets.contentMarker(datasetId);
      if (!last || last.key !== key) { const mine = { key, got: design.reach(datasetId).then((/** @type {any} */ r) => reachOf(r.raw, r.rows, [])) }; last = mine; mine.got.catch(() => { if (last === mine) last = null; }); }
      return last.got;
    }

    /**
     * What the change made so. @param {Reach} was @param {Reach} now
     * @returns {Array<{kind: 'entrance'|'shut'|'cut'|'through', rooms: Array<{guid: string, name: string, storey: string}>, by: {guid: string, name: string}|null}>}
     */
    function compare(was, now) {
      const out = /** @type {any[]} */ ([]); const brief = (/** @type {Room} */ r) => ({ guid: r.guid, name: r.name, storey: r.storey }); const by = new Map();
      if (was.entrances && !now.entrances && now.rooms.size) out.push({ kind: 'entrance', rooms: [], by: null });
      const kinds = /** @type {Record<string, any[]>} */ ({ shut: [], cut: [] });
      for (const r of now.rooms.values()) {
        const old = was.rooms.get(r.guid);
        if (r.way !== 'ok') { if (r.way === 'shut' ? !old || old.way !== 'shut' : was.entrances ? !old || old.way === 'ok' : !old) kinds[r.way].push(brief(r)); continue; }
        // Without a door from outside before, nothing is known of how one came to the room.
        if (old && !was.entrances) continue;
        const had = new Set(old && old.way === 'ok' ? old.through : []);
        const next = r.through.map((g) => now.rooms.get(g)).filter((x) => x && !x.passage && !had.has(x.guid)).pop(); if (!next) continue;
        if (!by.has(next.guid)) by.set(next.guid, { kind: 'through', rooms: [], by: { guid: next.guid, name: next.name } }); by.get(next.guid).rooms.push(brief(r));
      }
      for (const kind of ['shut', 'cut']) if (kinds[kind].length) out.push({ kind, rooms: kinds[kind], by: null });
      return out.concat(Array.from(by.values()));
    }
    /** @param {any} w one of `compare`'s @returns {string} */
    const words = (w) => D.t('roomreach.' + w.kind, { n: w.rooms.length, rooms: D.require('ui/i18n').listOf(w.rooms.map((/** @type {any} */ r) => r.name), 6), by: w.by ? w.by.name : '' });

    /**
     * The warnings of a change set tried on a copy. @param {string} datasetId @param {Uint8Array} bytes the changed file @param {any[]} ops its steps
     * @returns {Promise<Array<{kind: string, text: string, rooms: any[], by: any}>>} none when no step can have changed a way, or the model has no rooms
     */
    async function told(datasetId, bytes, ops) {
      if (ops.every((op) => HARMLESS.test(op.tool))) return [];
      if (bytes.byteLength > LARGEST) return [{ kind: 'untried', text: D.t('roomreach.untried'), rooms: [], by: null }];
      const { listed, f } = await ways.unsaved(bytes); if (!listed.length) return [];
      const was = await before(datasetId); const r = await design.reach(datasetId, { bytes, f });
      return compare(was, reachOf(r.raw, r.rows, listed)).slice(0, MOST).map((w) => ({ kind: w.kind, text: words(w), rooms: w.rooms.slice(0, MOST), by: w.by }));
    }
    return { told, compare, words, HARMLESS };
  });
})();
