// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which of a person's answers to a requirement list no longer fit what the app reads (P-2690): the model has changed since the answer, or an
 * object is not as the one its type's answer was given for. They are counted beside the answers and never taken away: the person looks again.
 *
 * An answer about one object is read again only when the model is newer than the answer. One about a type is read for each object that goes by it.
 * At most MOST objects are read, a few at a time, and it is told when some were left. What was read of an object is kept for the version of the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/loin-stale', ['data/datasets', 'data/model', 'data/ifc-step', 'data/loin-model', 'data/loin-review'], (datasets, model, ifcStep, inModel, review) => {
    const MOST = 300; const AT_ONCE = 8;
    /** The facts read, for one version of one model and one list. @type {{key: string, facts: Map<number, any>}} */ let kept = { key: '', facts: new Map() };

    /**
     * @param {string} id the model @param {any[]} list the requirements @param {{most?: number, live?: () => boolean}} [o] live: false stops the reading
     * @returns {Promise<{rows: Array<{given: number, stale: number}>, read: number, of: number, keys: Set<string>}|null>} per requirement, how many answers hold for its objects and how many of them are to be
     *   looked at again; of: the objects there were to read; keys: the answers to be looked at again; null when stopped
     */
    async function count(id, list, o = {}) {
      const given = await review.answers(id); const rows = list.map(() => ({ given: new Set(), stale: new Set() })); const live = o.live || (() => true);
      const done = (/** @type {number} */ read, /** @type {number} */ of) => ({ rows: rows.map((r) => ({ given: r.given.size, stale: r.stale.size })), read, of, keys: new Set(rows.flatMap((r) => Array.from(r.stale))) });
      if (!given.size) return done(0, 0);
      const changedAt = String((await datasets.get(id) || {}).updatedAt || ''); const { types, guids } = await review.links(id);
      /** What is to be read again, by object. @type {Map<number, Array<{row: number, aspect: string, key: string}>>} */ const ask = new Map();
      for (let i = 0; i < list.length; i++) {
        const aspects = review.aspectsOf(list[i]); if (!aspects.length) continue;
        for (const x of await inModel.elementsFor(id, list[i].element, list[i].predefinedtype)) for (const aspect of aspects) {
          const got = review.answerOf(given, list[i], aspect, guids.get(x) || '', guids.get(types.get(x) || -1) || ''); if (!got) continue;
          rows[i].given.add(got.key); if (!got.type && changedAt <= got.at) continue;
          const l = ask.get(x); const one = { row: i, aspect, key: got.key }; if (l) l.push(one); else ask.set(x, [one]);
        }
      }
      const key = JSON.stringify([id, changedAt, list]); if (kept.key !== key) kept = { key, facts: new Map() };
      const { facts } = kept; const all = Array.from(ask.keys()); const ids = all.slice(0, o.most || MOST); const bytes = async () => ((await model.original(id)) || {}).bytes || null;
      const read = async (/** @type {number} */ x) => { if (!facts.has(x)) facts.set(x, await review.factsOf(id, x, await ifcStep.shape(id + ':' + changedAt, bytes, x), list)); };
      // The first alone: it brings the file to the worker, which the others then find there.
      for (let i = 0; i < ids.length; i += i ? AT_ONCE : 1) { if (!live()) return null; await Promise.all(ids.slice(i, i ? i + AT_ONCE : 1).map(read)); }
      for (const x of ids) for (const a of ask.get(x) || []) { const got = review.answerOf(given, list[a.row], a.aspect, guids.get(x) || '', guids.get(types.get(x) || -1) || '', facts.get(x)); if (got && got.changed) rows[a.row].stale.add(a.key); }
      return done(ids.length, all.length);
    }
    return { MOST, count };
  });
})();
