// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The themes, groups and subgroups a plan description (planbeskrivning) is sorted by, after the annex to Boverket's BFS 2020:8,
 * with Boverket's descriptions of them (P-717): the packed list presets/plan/planbeskrivning-teman.json, written by
 * tools/planbeskrivning_themes.py from Boverket's open data, which may be copied and reworked with Boverket named as the source.
 * io/importers/planbeskrivning tells beside each extent what its place in the sorting holds. Names are met without regard to case,
 * spaces and the word *enligt*, since Boverket's own sheets differ there.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-themes', [], () => {
    const FILE = 'presets/plan/planbeskrivning-teman.json';
    /** @type {Promise<any[]>|null} */ let kept = null;
    /** The themes, read once. @returns {Promise<any[]>} */
    function load() {
      if (!kept) { kept = D.assets.loadText(FILE).then((text) => JSON.parse(text).teman); kept.catch(() => { kept = null; }); }
      return kept;
    }
    const plain = (s) => String(s || '').toLowerCase().replace(/\benligt\b/g, ' ').replace(/\s+/g, ' ').trim();
    const named = (list, name) => (name ? (list || []).find((x) => plain(x.namn) === plain(name)) || null : null);
    /**
     * What a place in the sorting holds: the description of the narrowest level the list knows, and whether every level given is in
     * the list. Pure. @param {any[]} themes load() @param {{tema?: string, grupp?: string, undergrupp?: string}} at
     * @returns {{text: string, known: boolean}}
     */
    function describe(themes, at) {
      const tema = named(themes, at.tema);
      const grupp = tema ? named(tema.grupper, at.grupp) : null;
      const under = grupp ? named(grupp.undergrupper, at.undergrupp) : null;
      const hit = under || grupp || tema;
      return { text: hit ? hit.beskrivning : '', known: !!tema && (!at.grupp || !!grupp) && (!at.undergrupp || !!under) };
    }
    return { load, describe };
  });
})();
