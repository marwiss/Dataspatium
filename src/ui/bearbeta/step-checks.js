// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The queue of a change set's checks (B-437): every step is drawn at once, and is then checked behind the picture in the order it was made.
 * The whole of what is drawn is tried in one go, which clears every step of it when nothing is found. When something is, the steps are
 * tried from the first on until the one at fault is found: it is named, what builds on it is told apart from it, and the others are tried
 * without them, so that one bad step says nothing of the rest and takes none of them along. A step the core refuses, which cannot be
 * drawn, is set aside from the picture in the same way. Nothing is taken out of the change set here: the person does that.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/step-checks', ['ai/write-tools'], (writeTools) => {
    /**
     * @typedef {{state: 'waiting'|'done'|'failed'|'rests'|'untried', why?: string, cause?: string, on?: number, refused?: boolean}} Mark `cause`: why without the thing it is about; `on`: the place of the step it builds on; `refused`: the core could not do it
     * @typedef {{errors: number, why?: string, cause?: string, step?: number, failed?: boolean}} Outcome `step`: the place, from 1, of the step that the core refused; `failed`: the check itself could not be made
     */
    const text = (/** @type {any} */ op) => JSON.stringify(op);

    /** @param {{attempt: (ops: any[]) => Promise<Outcome>, changed: () => void, key: () => string}} o attempt: tries steps on a copy of the model without drawing them; changed: a mark is another; key: the change set and the model's file, for a mark is of them alone */
    function create(o) {
      /** The steps the marks were given for, as text, and the marks. @type {{ops: string[], marks: Mark[]}} */ let said = { ops: [], marks: [] };
      /** The last steps that nothing was found in, tried together. @type {string[]} */ let clear = [];
      let turn = 0; let looking = false; let key = '';
      const fresh = () => { const now = o.key(); if (now !== key) { key = now; said = { ops: [], marks: [] }; clear = []; } };

      const alike = (/** @type {string[]} */ a, /** @type {string[]} */ b) => { let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n++; return n; };
      /** The mark of every step: what was found of it as long as it and those before it are as they were, else that it waits. @param {any[]} ops @returns {Mark[]} */
      function of(ops) {
        fresh(); const now = ops.map(text); const known = alike(now, said.ops); const good = alike(now, clear);
        const out = now.map((_x, i) => (i < known && said.marks[i].state !== 'waiting' ? said.marks[i] : i < good ? /** @type {Mark} */ ({ state: 'done' }) : /** @type {Mark} */ ({ state: 'waiting' })));
        // What came since and builds on a step at fault is told at once.
        out.forEach((m, i) => { if (m.state === 'failed') for (const k of writeTools.without(ops, i).gone.slice(1)) if (out[k].state === 'waiting') out[k] = { state: 'rests', on: i }; });
        return out;
      }
      /**
       * The steps without some of them, with the place each had and the ref it was known by there. @param {any[]} ops @param {(m: Mark, i: number) => boolean} away
       * @returns {{ops: any[], at: number[], refs: (ref: string) => string}}
       */
      function rest(ops, away) {
        const marks = of(ops); let kept = ops; let at = ops.map((_op, i) => i); let names = new Map();
        for (let i = 0; i < ops.length; i++) {
          const k = at.indexOf(i); if (k < 0 || !away(marks[i], i)) continue;
          const left = writeTools.without(kept, k); const next = new Map();
          kept.forEach((op, j) => { if (!left.gone.includes(j)) for (const ref of op.refs && op.refs.length ? op.refs : op.ref ? [op.ref] : []) next.set(left.moved(ref), names.get(ref) || ref); });
          at = at.filter((_x, j) => !left.gone.includes(j)); kept = left.ops; names = next;
        }
        return { ops: kept, at, refs: (ref) => names.get(ref) || ref };
      }
      /** What can be drawn: all but what the core refused and what builds on that. @param {any[]} ops */
      const drawn = (ops) => rest(ops, (m) => !!m.refused);
      /** The steps at fault, by their places. @param {any[]} ops @returns {number[]} */
      const bad = (ops) => of(ops).map((m, i) => (m.state === 'failed' ? i : -1)).filter((i) => i >= 0);

      /** @param {any[]} ops @param {Mark[]} marks */
      const keep = (ops, marks) => { said = { ops: ops.map(text), marks }; o.changed(); };
      /** The mark of a step at fault, and of what builds on it. @param {any[]} ops @param {number} i @param {Mark} mark */
      function blame(ops, i, mark) {
        const marks = of(ops); marks[i] = mark; for (const k of writeTools.without(ops, i).gone.slice(1)) if (marks[k].state !== 'failed') marks[k] = { state: 'rests', on: i };
        keep(ops, marks);
      }
      /** The core refused a step, so that it is not in the picture. @param {any[]} ops @param {number} i its place, from 0 @param {string} why */
      function refuse(ops, i, why) { turn++; blame(ops, i, { state: 'failed', why, refused: true }); }
      /** What the core refused is tried once more, when the person asks for it. @param {any[]} ops */
      function retry(ops) { const marks = of(ops); if (!marks.some((m) => m.refused)) return; const again = marks.flatMap((m, i) => (m.refused ? writeTools.without(ops, i).gone : [])); keep(ops, marks.map((m, i) => (again.includes(i) ? { state: 'waiting' } : m))); }
      /** Nothing was found in these of the steps, tried together. @param {any[]} ops @param {{ops: any[], at: number[]}} part */
      function pass(ops, part) { const marks = of(ops); part.at.forEach((i) => { marks[i] = { state: 'done' }; }); clear = part.ops.map(text); keep(ops, marks); }

      /**
       * What the check of the picture found: every step is cleared, or the one at fault is looked for, in the order they were made.
       * @param {any[]} ops the change set's steps, as they were drawn @param {Outcome} found of all that is drawn
       * @returns {Promise<void>} when every step has its mark, or another step has come and the search is given up
       */
      async function settle(ops, found) {
        const mine = ++turn; const is = () => mine === turn; let whole = /** @type {Outcome|null} */ (found);
        looking = false; if (found.failed) { untried(ops); return; }
        if (!found.errors) { pass(ops, drawn(ops)); return; }
        if (bad(ops).some((i) => !of(ops)[i].refused)) whole = null; // the picture has a step known to be at fault in it: the others are tried by themselves
        looking = true; o.changed();
        try {
          for (let left = ops.length; left > 0; left--) {
            const part = rest(ops, (m) => m.state === 'failed'); if (!part.ops.length) return;
            if (!whole && alike(part.ops.map(text), clear) === part.ops.length) { pass(ops, part); return; } // tried on the way here
            const got = whole || await o.attempt(part.ops); whole = null; if (!is()) return;
            if (got.failed) { untried(ops); return; }
            if (!got.errors && !got.step) { pass(ops, part); return; }
            const one = got.step ? { k: got.step - 1, got } : await first(ops, part, got, is); if (!one) return;
            if (one.got.failed) { untried(ops); return; }
            blame(ops, part.at[one.k], { state: 'failed', why: one.got.why || '', cause: one.got.cause || '', refused: !!one.got.step });
          }
        } finally { if (is()) { looking = false; o.changed(); } }
      }
      /** The first step at fault, by its place among those tried; null when another step has come. @param {any[]} ops @param {{ops: any[], at: number[]}} part @param {Outcome} all @param {() => boolean} is */
      async function first(ops, part, all, is) {
        const n = part.ops.length;
        for (let k = alike(part.ops.map(text), clear) + 1; k < n; k++) {
          const got = await o.attempt(part.ops.slice(0, k)); if (!is()) return null;
          if (got.failed || got.errors || got.step) return { k: got.step ? got.step - 1 : k - 1, got };
          pass(ops, { ops: part.ops.slice(0, k), at: part.at.slice(0, k) });
        }
        return { k: n - 1, got: all };
      }
      function untried(/** @type {any[]} */ ops) { keep(ops, of(ops).map((m) => (m.state === 'waiting' ? { state: 'untried' } : m))); }
      return { of, drawn, bad, refuse, retry, settle, /** A step came or went: a search under way is of steps that are no longer all there is. */ stop: () => { turn++; looking = false; }, looking: () => looking };
    }
    return { create };
  });
})();
