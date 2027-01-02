// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The status that a model's phases give its elements (P-3337), with what IFC has and nothing else: an element of a phase that takes down
 * (IfcTask DEMOLITION, DISMANTLE, REMOVAL or DISPOSAL) is DEMOLISH, one of a phase that builds (CONSTRUCTION or INSTALLATION) is NEW, as
 * PEnum_ElementStatus has them. Any other kind of phase gives none. What is both built and taken down may be temporary or moved: the
 * phases do not say which, so it is told and left to the person, as is an element that has another status already. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/phase-status', [], () => {
    const DOWN = ['DEMOLITION', 'DISMANTLE', 'REMOVAL', 'DISPOSAL']; const UP = ['CONSTRUCTION', 'INSTALLATION'];
    /** What a kind of phase gives, '' for none. @param {string} type an IfcTaskTypeEnum */
    const gives = (type) => (DOWN.includes(type) ? 'DEMOLISH' : UP.includes(type) ? 'NEW' : '');
    /** Whether an element says nothing of its status. @param {any} status */
    const unsaid = (status) => ['', 'UNSET', 'NOTKNOWN'].includes(String(status || '').trim().toUpperCase());
    /**
     * @param {any} facts phase_facts: the phases with their type and elements, and the elements' status, by GlobalId
     * @param {{phases?: string[], statused?: Set<string>, takes?: (guid: string) => boolean}} [o] phases: those that count, all when left out; statused: those a step gives a status already; takes: whether an element's class has a Status
     * @returns {Map<string, {status: string, give: string[], other: string[], both: string[]}>} by phase, only those that give a status; give: the elements without one, other: with another, both: in phases that build and in phases that take down
     */
    function of(facts, o = {}) {
      const list = ((facts && facts.phases) || []).filter((/** @type {any} */ p) => !o.phases || o.phases.includes(String(p.id))); const all = /** @type {Map<string, Set<string>>} */ (new Map()); const out = new Map();
      for (const p of list) { const status = gives(String(p.predefined_type || '')); if (status) for (const g of p.elements || []) { if (!all.has(g)) all.set(g, new Set()); /** @type {Set<string>} */ (all.get(g)).add(status); } }
      for (const p of list) {
        const status = gives(String(p.predefined_type || '')); if (!status) continue; const got = { status, give: /** @type {string[]} */ ([]), other: /** @type {string[]} */ ([]), both: /** @type {string[]} */ ([]) };
        for (const g of Array.from(new Set(/** @type {string[]} */ (p.elements || [])))) {
          if ((o.statused && o.statused.has(g)) || (o.takes && !o.takes(g))) continue; const has = ((facts.elements || {})[g] || {}).status;
          if (!unsaid(has)) { if (String(has).toUpperCase() !== status) got.other.push(g); } else if (/** @type {Set<string>} */ (all.get(g)).size > 1) got.both.push(g); else got.give.push(g);
        }
        out.set(String(p.id), got);
      }
      return out;
    }
    return { gives, unsaid, of };
  });
})();
