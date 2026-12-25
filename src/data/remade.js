// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A dataset that a tool makes anew takes the place of the one it made before (P-1519, G96): the earlier one goes to the trash when
 * nothing has been done with it since it was made, and is kept beside the new one when the person has worked in it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/remade', ['data/datasets'], (datasets) => {
    /**
     * Make a dataset in place of the earlier ones. `create` gets the name to use: `name`, numbered when a kept one has it.
     * @param {(d: any) => boolean} same which datasets the tool has made before @param {string} name
     * @param {(name: string) => Promise<any>} create @returns {Promise<any>} what `create` gave
     */
    async function make(same, name, create) {
      const old = [];
      const kept = new Set();
      for (const d of (await datasets.list()).filter(same)) {
        const steps = (d.versions || []).length ? null : await datasets.log(d.id).catch(() => null);
        if (steps && steps.every((s) => s.action === 'import')) old.push(d.id); else kept.add(d.name);
      }
      let n = 1;
      while (kept.has(n > 1 ? `${name} (${n})` : name)) n++;
      const made = await create(n > 1 ? `${name} (${n})` : name);
      if (old.length) await datasets.trash(old);
      return made;
    }
    return { make };
  });
})();
