// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The elements of two versions that are the same part with another GlobalId (P-1938, Väg 4 in the road programme): a road program that
 * gives only its corridor's parts new ids makes the whole road look removed and added. What no GlobalId
 * pairs is paired in steps, each with what the ones before left:
 * - tag: in a file exported anew (`remade`) the one of its class with a Tag, in both. Sure.
 * - place: the same class, place and shape, by the file's own words (its mark and placement) or by its surface (box, area, volume);
 *   where several stand so the Tag tells them apart, then the name, and the last one left on each side is a pair. Sure.
 * - name: in a file exported anew the one of its class with a name in a storey. Sure only of what has no shape, such as a storey.
 * - shape, moved: another shape in nearly the same room, or the same shape a short way off, and only when nothing else fits. Unsure.
 * The core's compare_versions pairs by these very rules (its `_version_pairs`, P-2921): a change here is made there too.
 * Two that fit alike are left as they are: nobody can say which became which. Nothing is written; the ids stay what the files say.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/diff-pairs', ['platform/turns'], (turns) => {
    /** Metres that two versions of one place or box may differ, thousandths of a radian for a turn, and the share of an area or a volume. */
    const AT = 0.001; const BOX = 0.002; const TURN = 0.001; const PART = 0.001;
    /** A part is looked for this far away, or as far as it is long itself. */
    const REACH = 25;
    /** The room two shapes share, of what they take up together, for them to be one part changed; the next best may have half of it. */
    const SHARED = 0.5;
    /** A thin sheet has this thickness (m) when rooms are compared. */
    const THIN = 0.005;
    /** So many comparisons of rooms at most; what is not reached stays unpaired. */
    const MOST = 2e7;

    /**
     * An element left over. @typedef {{guid: string, id: number, typ: string, name: string, tag: string, storey?: string, mark: string|undefined, place: number[]|null, size?: {lo: number[], hi: number[], area: number, volume: number|null}|null}} Left
     */
    const gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const angle = (u, v) => Math.atan2(Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]), u[0] * v[0] + u[1] * v[1] + u[2] * v[2]);
    const samePlace = (a, b) => gap(a.place, b.place) <= AT && angle(a.place.slice(3, 6), b.place.slice(3, 6)) <= TURN && angle(a.place.slice(6, 9), b.place.slice(6, 9)) <= TURN;
    const close = (x, y) => Math.abs(x - y) <= PART * Math.max(Math.abs(x), Math.abs(y), 1e-9);
    const sameSize = (a, b) => [0, 1, 2].every((q) => Math.abs(a.size.lo[q] - b.size.lo[q]) <= BOX && Math.abs(a.size.hi[q] - b.size.hi[q]) <= BOX)
      && close(a.size.area, b.size.area) && (a.size.volume === null || b.size.volume === null || close(a.size.volume, b.size.volume));
    const middle = (x) => (x.size ? [0, 1, 2].map((q) => (x.size.lo[q] + x.size.hi[q]) / 2) : x.place);
    const longest = (x) => (x.size ? Math.max(...[0, 1, 2].map((q) => x.size.hi[q] - x.size.lo[q])) : 0);

    /** The room two boxes share, of the room of both together. @param {Left} a @param {Left} b */
    function shared(a, b) {
      let both = 1; let one = 1; let two = 1;
      for (let q = 0; q < 3; q++) {
        const [al, ah, bl, bh] = [/** @type {any} */ (a.size).lo[q] - THIN / 2, /** @type {any} */ (a.size).hi[q] + THIN / 2, /** @type {any} */ (b.size).lo[q] - THIN / 2, /** @type {any} */ (b.size).hi[q] + THIN / 2];
        both *= Math.max(0, Math.min(ah, bh) - Math.max(al, bl)); one *= ah - al; two *= bh - bl;
      }
      return both / (one + two - both);
    }
    /** The things of a list by a key. @template T @param {T[]} list @param {(x: T) => string} keyOf @returns {Map<string, T[]>} */
    function by(list, keyOf) {
      const out = new Map();
      for (const x of list) { const k = keyOf(x); const had = out.get(k); if (had) had.push(x); else out.set(k, [x]); }
      return out;
    }

    /**
     * @param {Left[]} here @param {Left[]} there what is left over on each side
     * @param {((a: Left[], b: Left[]) => Promise<{here: Map<number, any>, there: Map<number, any>}>)|null} [measure] the box, area and volume of
     *   elements by their id (engines/ifc `measures`); asked for once, with what the files' own words did not settle
     * @param {boolean} [remade] whether one of the files is an export made anew, whose Tags and names pair too
     * @returns {Promise<{pairs: Array<{here: string, there: string, sure: boolean, why: 'tag'|'place'|'name'|'moved'|'shape'}>, unmeasured: number}>}
     */
    async function pair(here, there, measure, remade = false) {
      const pairs = /** @type {any[]} */ ([]); const gone = new Set(); const turn = turns.pace(); let unmeasured = 0;
      const free = (list) => list.filter((x) => !gone.has(x));
      const take = (a, b, sure, why) => { gone.add(a); gone.add(b); pairs.push({ here: a.guid, there: b.guid, sure, why }); };
      /** The pairs that a key names once in each list. @param {Left[]} A @param {Left[]} B @param {(x: Left) => string} keyOf */
      const once = (A, B, keyOf) => {
        const named = by(B, keyOf);
        return Array.from(by(A, keyOf)).filter(([k, some]) => k && some.length === 1 && (named.get(k) || []).length === 1).map(([k, some]) => [some[0], /** @type {Left[]} */ (named.get(k))[0]]);
      };
      /** Those that stand in one place with one shape. @param {Left[]} A @param {Left[]} B */
      function settle(A, B) {
        for (const key of ['tag', 'name']) if (A.length > 1 || B.length > 1) for (const [a, b] of once(A, B, (x) => /** @type {any} */ (x)[key])) take(a, b, true, 'place');
        const [mine, theirs] = [free(A), free(B)];
        if (mine.length === 1 && theirs.length === 1) take(mine[0], theirs[0], true, 'place');
      }
      /**
       * `settle` of each group of those that fit, looked for round a point.
       * @param {Left[]} A @param {Left[]} B @param {(x: Left) => string} kindOf @param {(x: Left) => number[]} pointOf @param {number} reach @param {(a: Left, b: Left) => boolean} fits
       */
      async function atPoint(A, B, kindOf, pointOf, reach, fits) {
        const cell = (v) => Math.floor(v / 0.1); const nets = by(B, (x) => kindOf(x) + '|' + pointOf(x).slice(0, 3).map(cell).join('|')); const fit = new Map(); const back = new Map();
        for (const a of A) {
          if (turn.due()) await turn.rest();
          const [xs, ys, zs] = pointOf(a).map((v) => Array.from(new Set([cell(v - reach), cell(v + reach)]))); const hits = [];
          for (const x of xs) for (const y of ys) for (const z of zs) for (const b of nets.get(`${kindOf(a)}|${x}|${y}|${z}`) || []) if (fits(a, b)) hits.push(b);
          if (hits.length) { fit.set(a, hits); for (const b of hits) { if (!back.has(b)) back.set(b, []); back.get(b).push(a); } }
        }
        for (const [a, all] of fit) {
          const hits = free(all);
          if (!gone.has(a) && hits.length) settle(free(back.get(hits[0])), hits);
        }
      }

      if (remade) for (const [a, b] of once(here, there, (x) => (x.tag ? x.typ + '|' + x.tag : ''))) take(a, b, true, 'tag');

      // The file says the same shape in the same place.
      const said = (x) => !!x.mark && !!x.place;
      await atPoint(free(here).filter(said), free(there).filter(said), (x) => x.typ + '|' + x.mark, (x) => /** @type {number[]} */ (x.place).slice(0, 3), AT, samePlace);

      // The surfaces of the rest, of the classes both versions have left.
      let A = free(here).filter((x) => x.mark); let B = free(there).filter((x) => x.mark);
      const classes = new Set(A.map((x) => x.typ)); const both = new Set(B.map((x) => x.typ).filter((c) => classes.has(c)));
      A = A.filter((x) => both.has(x.typ)); B = B.filter((x) => both.has(x.typ));
      if (measure && A.length && B.length) {
        const got = await measure(A, B);
        for (const [list, sizes] of /** @type {Array<[Left[], Map<number, any>]>} */ ([[A, got.here], [B, got.there]])) for (const x of list) { x.size = sizes.get(x.id) || null; if (!sizes.has(x.id)) unmeasured++; }
        const sized = (x) => !!x.size;
        await atPoint(A.filter(sized), B.filter(sized), (x) => x.typ, /** @type {any} */ (middle), BOX, sameSize);
      }

      if (remade) for (const [a, b] of once(free(here), free(there), (x) => (x.name ? `${x.typ}|${x.name}|${x.storey || ''}` : ''))) take(a, b, !a.mark && !b.mark, 'name');

      // A part in nearly the same room, changed or pushed aside: the best fit both ways, with nothing else near as good, and no other name.
      let left = MOST; const classesThere = by(free(B).filter((x) => x.size), (x) => x.typ);
      for (const [typ, some] of by(free(A).filter((x) => x.size), (x) => x.typ)) {
        const others = classesThere.get(typ);
        if (!others) continue;
        const spread = (q) => others.reduce((m, x) => Math.max(m, x.size.hi[q]), -Infinity) - others.reduce((m, x) => Math.min(m, x.size.lo[q]), Infinity);
        const q = spread(0) >= spread(1) ? 0 : 1; const wide = others.reduce((m, x) => Math.max(m, x.size.hi[q] - x.size.lo[q]), 0);
        others.sort((x, y) => x.size.lo[q] - y.size.lo[q]);
        const best = new Map(); const note = (x, y, v) => { const m = best.get(x); if (!m) best.set(x, { to: y, v, next: 0 }); else if (v > m.v) { m.next = m.v; m.v = v; m.to = y; } else if (v > m.next) m.next = v; };
        for (const a of some) {
          let lo = 0; let hi = others.length; const from = /** @type {any} */ (a.size).lo[q] - wide;
          while (lo < hi) { const m = (lo + hi) >> 1; if (others[m].size.lo[q] < from) lo = m + 1; else hi = m; }
          for (let i = lo; i < others.length && others[i].size.lo[q] <= /** @type {any} */ (a.size).hi[q] && left > 0; i++) {
            left--; if (!(left % 256) && turn.due()) await turn.rest();
            const b = others[i];
            if (a.name && b.name && a.name !== b.name) continue;
            const v = shared(a, b);
            if (v > 0) { note(a, b, v); note(b, a, v); }
          }
        }
        for (const a of some) {
          const m = best.get(a); const n = m && best.get(m.to);
          if (m && m.v >= SHARED && n.to === a && Math.max(m.next, n.next) <= m.v / 2) take(a, m.to, false, a.mark === m.to.mark ? 'moved' : 'shape');
        }
      }

      // The same shape elsewhere: only when one is left of it in each version, or one of the name.
      const move = (a, b) => {
        const [p, q] = [middle(a), middle(b)];
        if ((a.tag && a.tag === b.tag) || (p && q && gap(p, q) <= Math.max(REACH, longest(a)))) take(a, b, false, 'moved');
      };
      const marks = by(free(B), (x) => x.typ + '|' + x.mark);
      for (const [key, some] of by(free(A), (x) => x.typ + '|' + x.mark)) {
        if (turn.due()) await turn.rest();
        const others = marks.get(key);
        if (!others) continue;
        if (some.length === 1 && others.length === 1) { move(some[0], others[0]); continue; }
        const names = by(others, (x) => x.name);
        for (const [name, mine] of by(some, (x) => x.name)) { const theirs = names.get(name); if (name && theirs && mine.length === 1 && theirs.length === 1) move(mine[0], theirs[0]); }
      }
      return { pairs, unmeasured };
    }
    return { REACH, SHARED, pair, shared };
  });
})();
