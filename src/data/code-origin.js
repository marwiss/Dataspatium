// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which datasets code in R or Python has read, so that what it writes carries its origin (data/project-ties, data/ai-policy). A session
 * keeps its variables between the runs, so what one run read belongs to what a later one writes. Datasets read by their written name
 * are known; when none is, or when the code finds its data some other way (a name in a variable, the files, a command), all that the
 * engine holds count as read, for the code could have read any of them.
 * While what is read is followed for an AI (datasets.watched) the engine is given only the datasets that the code names.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/code-origin', ['data/datasets'], (datasets) => {
    /** A dataset read by its name as written. */
    const NAMED = /\bdm_(?:read(?:_edges|_nodes|_properties|_quantities)?|ifc)\(\s*(["'])[^"'\n]+\1/g;
    /** What else reaches a dataset: the helpers with a name worked out, the index, a command, and the files themselves. */
    const OTHERWISE = /\bdm_(?:read\w*|ifc|index|list|find|run|changeset)\b|\/data\b|sqlite|\bdataspatium\b|DATA_DIR|listdir|\bglob\b|\bwalk\(|list\.files|dir_ls/i;
    /** Whether code reaches data in another way than by the names that were found. @param {string} code @param {number} found */
    const otherwise = (code, found) => (code.match(NAMED) || []).length > found || OTHERWISE.test(code.replace(NAMED, ''));
    /** @returns {{known: (code: string, found: number) => boolean, note: (code: string, ids: string[], list?: any[]) => void, wrote: (all: string[]) => string[], step: (all: string[]) => string[], clear: () => void}} what one session has read */
    function session() {
      const named = new Set(); let any = false;
      return {
        /** Whether all that code can read is the datasets it names, by what stands in it and what ran before it. */
        known: (code, found) => !any && !otherwise(String(code), found),
        /** Code that is about to run, and the datasets its names stand for; of several with the same name any may be the one. */
        note(code, ids, list = []) {
          const low = (/** @type {any} */ d) => String(d.name).toLowerCase(); const names = new Set(list.filter((d) => ids.includes(d.id)).map(low));
          for (const id of ids) named.add(id); for (const d of list) if (names.has(low(d))) named.add(d.id);
          if (otherwise(String(code), ids.length)) any = true;
        },
        /** What a dataset written by the code was made of. */
        wrote: (all) => (any || !named.size ? all : Array.from(named)),
        /** What a step on a dataset took in beside that dataset, which it always gets. */
        step: (all) => (any ? all : Array.from(named)),
        clear() { named.clear(); any = false; },
      };
    }
    /**
     * What an engine holds before code runs. A person's own run has all of the workspace, as from the engine's start. While an AI's reading
     * is followed only the datasets that the code names are there, the others' files are taken away, and what the session can still
     * reach from earlier runs counts as read. Code that finds its data in another way gets all of it, and all of it counts.
     * @param {any} bridge @param {string} code @param {string[]} ids what the run reads @param {number} found how many of them the code names @param {any[]} list
     */
    async function bring(bridge, code, ids, found, list) {
      const asked = datasets.watched(); const count = (/** @type {string} */ left) => { for (const id of bridge.origin.step([...bridge.mirrored.keys()])) datasets.took(id, left); };
      if (asked) count(bridge.called);
      const only = asked && bridge.origin.known(code, found);
      bridge.origin.note(code, ids, only ? list.filter((d) => ids.includes(d.id)) : list);
      if (only) {
        bridge.narrow = true;
        for (const id of [...bridge.mirrored.keys()]) if (!ids.includes(id)) { try { await bridge.unmirror(id); } catch (err) { datasets.took(id); D.log('code-origin', 'a file stays', id, err); } }
      } else if (bridge.narrow) await bridge.mirrorAll();
      await bridge.mirror(ids, { only });
      // Code that may read any dataset does so in a new session too; what the session alone has is gone from one.
      if (asked && !only) count(otherwise(String(code), found) ? '' : bridge.called);
    }
    /**
     * The same before a recipe's step, whose error has as much of what it read as its table: it counts before it runs, as for `bring`. A
     * step of the person's own has beside its dataset what the engine held, and after an AI's run what its code reads is there again.
     * @param {any} bridge @param {string} code
     */
    async function bringStep(bridge, code) {
      const list = await datasets.list(); const ids = bridge.resolveIds(bridge.referencedNames(code), list);
      if (datasets.watched()) { await bring(bridge, code, ids, ids.length, list); return; }
      if (!bridge.narrow) return;
      if (bridge.origin.known(code, ids.length)) await bridge.mirror(ids); else await bridge.mirrorAll();
    }
    return { session, bring, bringStep };
  });
})();
