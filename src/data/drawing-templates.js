// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * View templates and print sets of a model's drawings (P-433; data/model-drawings). A template is a drawing's settings in up to three
 * groups, *sheet* (paper, orientation, scale, text height, hatching, look), *cut* (the cut's height, what lies below, beyond or above it) and
 * *content* (the rule, the phases, what is measured and labelled, and the lists of keynotes and signs), that another drawing takes over: a setting the template lacks is
 * put back to its usual, and one that the other drawing's kind does not have is passed over. A drawing's own line, side, storey, area,
 * texts and document are never of a template. The templates are the app's settings (`drawing.templates`), so that they serve every
 * model. A print set is a name on the drawings that belong to it (`sets` of a drawing), so that it follows them when drawings are added, moved
 * or removed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/drawing-templates', ['platform/storage/idb'], (idb) => {
    const SETTING = 'drawing.templates';
    const MOST = 100;
    const GROUPS = { sheet: ['paper', 'orientation', 'scale', 'text', 'styles', 'look'], cut: ['cut', 'depth', 'above'], content: ['include', 'phase', 'phases', 'measures', 'labels', 'colours', 'grid', 'keynotes', 'legend', 'tags', 'services'] };
    /** The kinds that have a setting, where not every kind but the schedule has it. */
    const ONLY = { cut: ['plan', 'ceiling'], depth: ['plan', 'ceiling', 'section'], above: ['plan'], measures: ['plan', 'ceiling'], labels: ['plan'], colours: ['plan'], services: ['plan'] };
    const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
    const has = (kind, key) => kind !== 'schedule' && (!ONLY[key] || ONLY[key].includes(kind));

    /** A drawing's settings as a template. @param {any} d @param {string[]} groups @param {string} [name] */
    function from(d, groups, name = '') {
      const values = {};
      for (const g of Object.keys(GROUPS)) if (groups.includes(g)) for (const k of GROUPS[g]) if (has(d.kind, k) && d[k] !== undefined) values[k] = copy(d[k]);
      return { name: String(name).trim().slice(0, 100), kind: d.kind, groups: Object.keys(GROUPS).filter((g) => groups.includes(g)), values };
    }
    /**
     * A drawing with a template's settings, changed in place. The cut's heights go only between drawings of the same kind: a
     * plan's depth is measured down and a section's beyond it.
     * @param {any} template @param {any} d @returns {boolean} whether anything changed
     */
    function apply(template, d) {
      if (d.kind === 'schedule') return false;
      const before = JSON.stringify(d);
      for (const g of template.groups) {
        if (g === 'cut' && template.kind !== d.kind) continue;
        for (const k of GROUPS[g] || []) {
          // What the template's own kind cannot say is left as the drawing has it.
          if (!has(d.kind, k) || !has(template.kind, k)) continue;
          if (template.values[k] === undefined) delete d[k]; else d[k] = copy(template.values[k]);
        }
      }
      return JSON.stringify(d) !== before;
    }
    /** The saved templates, by name. @returns {Promise<any[]>} */
    async function list() { return listOf(await idb.getSetting(SETTING, [])); }
    /** @param {any} all @returns {any[]} */
    function listOf(all) {
      return (Array.isArray(all) ? all : []).filter((x) => x && x.name && Array.isArray(x.groups) && x.values).sort((a, b) => a.name.localeCompare(b.name));
    }
    /** Keep a template, in place of one of the same name. @param {any} template */
    async function save(template) {
      if (!template.name) return;
      await idb.changeSetting(SETTING, [], (was) => listOf(was).filter((x) => x.name !== template.name).concat([template]).slice(-MOST));
    }
    /** @param {string} name */
    async function remove(name) { await idb.changeSetting(SETTING, [], (was) => listOf(was).filter((x) => x.name !== name)); }

    /** The print sets of a definition with their drawings' places in it. @param {any[]} drawings @returns {Map<string, number[]>} */
    function setsOf(drawings) {
      const out = new Map();
      drawings.forEach((d, i) => { for (const s of d.sets || []) out.set(s, (out.get(s) || []).concat([i])); });
      return new Map(Array.from(out).sort((a, b) => a[0].localeCompare(b[0])));
    }
    /** Put a drawing in a print set or take it out. @param {any} d @param {string} name @param {boolean} on */
    function member(d, name, on) {
      const rest = (d.sets || []).filter((x) => x !== name);
      if (on) rest.push(name);
      if (rest.length) d.sets = rest; else delete d.sets;
    }
    return { GROUPS, from, apply, list, save, remove, setsOf, member };
  });
})();
