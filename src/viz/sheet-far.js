// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What stands far from the building on a storey of its own (P-887; viz/model-sheets): a cube to place the file by at sea level, as
 * Archicad's and Revit's models have it, would make an elevation of a house some 50 m high. Such a storey is known by having nothing but
 * IfcBuildingElementProxy (or annotations), clear of all the rest of the model in height. Its elements are left out of the sections and
 * the elevations, which say so. A roof or a mast of proxies on the building stays, and so does everything of a class of its own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-far', ['ui/i18n'], (i18n) => {
    const t = (k, p) => i18n.t(k, p);
    /** The metres of air between such a storey and the rest: about a storey's height. */
    const CLEAR = 3;
    /** How many elements are named; more are counted. */
    const NAMED = 3;
    const bare = (cls) => /Proxy$|^IfcAnnotation$/i.test(cls);
    /**
     * The far storeys. @param {Array<{name: string, floor: number, ids: number[]|null, box: {min: number[], max: number[]}}>} storeys data/model-plans'
     * @param {number[]} all every element with a shape @param {(id: number) => string} clsOf @param {(ids: number[]) => {min: number[], max: number[]}} extentOf
     * @returns {{storeys: any[], ids: Set<number>, rest: {min: number[], max: number[]}|null}} rest the box of everything else, null when nothing is far
     */
    function of(storeys, all, clsOf, extentOf) {
      const some = storeys.filter((s) => s.ids && s.ids.length && s.ids.every((id) => bare(clsOf(id))));
      const maybe = new Set(some.flatMap((s) => s.ids || [])); const others = all.filter((id) => !maybe.has(id));
      if (!some.length || !others.length) return { storeys: [], ids: new Set(), rest: null };
      const b = extentOf(others); const far = some.filter((s) => s.box.max[2] < b.min[2] - CLEAR || s.box.min[2] > b.max[2] + CLEAR);
      const ids = new Set(far.flatMap((s) => s.ids || []));
      return { storeys: far, ids, rest: far.length ? extentOf(all.filter((id) => !ids.has(id))) : null };
    }
    /** What a drawing takes, without what is far; a drawing of nothing else has it. @param {number[]} ids @param {Set<number>} far @returns {{ids: number[], left: number[]}} */
    function without(ids, far) {
      const near = far.size ? ids.filter((id) => !far.has(id)) : ids;
      return near.length && near.length < ids.length ? { ids: near, left: ids.filter((id) => far.has(id)) } : { ids, left: [] };
    }
    /** The lines of the sheet that name what was left out, one for each storey. @param {any[]} storeys @param {number[]} left @param {Map<number, string>} names @param {(v: number) => string} signed */
    function linesOf(storeys, left, names, signed) {
      return storeys.map((s) => {
        const mine = left.filter((id) => s.ids.includes(id)); if (!mine.length) return '';
        const said = mine.map((id) => names.get(id) || ''); const what = said.length <= NAMED && said.every(Boolean) ? said.join(', ') : t('drawing.view.far.count', { n: mine.length });
        return t('drawing.view.far', { what, storey: s.name, floor: signed(s.floor) });
      }).filter(Boolean);
    }
    return { CLEAR, of, without, linesOf };
  });
})();
