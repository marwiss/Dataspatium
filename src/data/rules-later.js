// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The schema's EXPRESS rules on the whole of a small model, tried when it has been left alone (P-3166). An approval waits only for the rules near
 * what the change wrote and the few of the file as a whole (the wheel's `_ifc_express_judge`); this tries every instance afterwards, in slices
 * that a new change waits for one of at the most (data/python-bridge `rulesBehind`), and tells what the quick check did not see. The model that
 * a preview keeps open is tried too, so that it is known what the file broke before it was changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/rules-later', ['data/datasets', 'data/model', 'platform/digest'], (datasets, model, digest) => {
    /** A model of more instances than this has its rules tried near the change alone (the wheel's EXPRESS_MAX_ENTITIES). */
    const MOST = 300000;
    /** The approved changes whose whole file is not tried yet, per dataset: the wheel's token, and the sum of the file the change gave. @type {Map<string, {token: string|null, sum: Promise<string>}>} */
    const owed = new Map();
    /** The run under way, or the last. */ let last = Promise.resolve(null);
    const bytesOf = async (/** @type {string} */ id) => (await model.original(id)).bytes;

    /**
     * Begins a run on the model that Python has open. Whatever run was under way gives way to it, and it goes on where that one was when the model is the same.
     * @param {any} bridge @param {string} id @param {number} entities @param {{token: string|null, sum: Promise<string>}|null} [approved] what an approved change gave; null after a preview
     */
    function begin(bridge, id, entities, approved = null) {
      if (entities > MOST) { owed.delete(id); return; }
      if (approved) owed.set(id, approved);
      const mine = owed.get(id); const wanted = () => datasets.isOpen(id);
      last = bridge.rulesBehind({ token: mine ? mine.token : null, changed: !!mine, file: mine ? async () => model.forPython((await datasets.ensureOpen(id)).engine) : null, wanted }).then(async (/** @type {any} */ got) => {
        if (!got || !mine || owed.get(id) !== mine) return got;
        owed.delete(id);
        // Undone or changed in another way since: the answer is of a file that is no more.
        if (!wanted() || await digest.sha256Hex(await bytesOf(id)) !== await mine.sum) return null;
        if (got.n) D.log('rules-later', 'the check at the approval missed', got.new);
        if (got.n || got.unsure) bridge.emit('rules', { id, name: ((await datasets.get(id)) || {}).name || '', n: Number(got.n) || 0, unsure: Number(got.unsure) || 0, rules: Array.from(new Set((got.n ? got.new.map((/** @type {any} */ x) => x.rule) : got.rules) || [])).slice(0, 3) });
        return got;
      }).catch((/** @type {any} */ err) => { if (!err || err.name !== 'AbortError') D.log('rules-later', 'the whole file could not be tried', err); return null; });
    }
    return { begin, settled: () => last, MOST };
  });
})();
