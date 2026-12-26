// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which datasets code in R or Python has read, so that what it writes carries its origin (data/project-ties, data/ai-policy). A session
 * keeps its variables between the runs, so what one run read belongs to what a later one writes. Datasets read by their written name
 * are known; when none is, or when the code finds its data some other way (a name in a variable, the files, a command), all that the
 * engine holds count as read, for the code could have read any of them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/code-origin', [], () => {
    /** A dataset read by its name as written. */
    const NAMED = /\bdm_(?:read(?:_edges|_nodes|_properties|_quantities)?|ifc)\(\s*(["'])[^"'\n]+\1/g;
    /** What else reaches a dataset: the helpers with a name worked out, the index, a command, and the files themselves. */
    const OTHERWISE = /\bdm_(?:read\w*|ifc|index|list|find|run|changeset)\b|\/data\b|sqlite|\bdataspatium\b|DATA_DIR|listdir|\bglob\b|\bwalk\(|list\.files|dir_ls/i;
    /** @returns {{note: (code: string, ids: string[], list?: any[]) => void, wrote: (all: string[]) => string[], step: (all: string[]) => string[], clear: () => void}} what one session has read */
    function session() {
      const named = new Set(); let any = false;
      return {
        /** Code that is about to run, and the datasets its names stand for; of several with the same name any may be the one. */
        note(code, ids, list = []) {
          const text = String(code); const low = (/** @type {any} */ d) => String(d.name).toLowerCase(); const names = new Set(list.filter((d) => ids.includes(d.id)).map(low));
          for (const id of ids) named.add(id); for (const d of list) if (names.has(low(d))) named.add(d.id);
          if ((text.match(NAMED) || []).length > ids.length || OTHERWISE.test(text.replace(NAMED, ''))) any = true;
        },
        /** What a dataset written by the code was made of. */
        wrote: (all) => (any || !named.size ? all : Array.from(named)),
        /** What a step on a dataset took in beside that dataset, which it always gets. */
        step: (all) => (any ? all : Array.from(named)),
        clear() { named.clear(); any = false; },
      };
    }
    return { session };
  });
})();
