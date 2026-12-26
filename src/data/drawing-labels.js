// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the labels on a drawing's elements can say (P-950, P-1464): the classes of a model and the paths of each (an attribute, a property
 * or a quantity), and which of them stand behind the texts that a drawing in IFC has at its elements. IFC keeps such a text as it was
 * written (an IfcAnnotation assigned to the element by IfcRelAssignsToProduct); found again, the value is read anew each time the drawing is made.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/drawing-labels', ['data/datasets', 'analysis/schedule', 'ui/i18n', 'data/ifc-names'], (datasets, schedule, i18n, ifcNames) => {
    /** What every element can say of itself, before its own properties, and what a room can. */
    const OWN = ['Name', 'Tag', 'type.Name', 'PredefinedType', 'material.Name', 'classification.Identification']; const ROOM = ['LongName'];
    /** The most properties of a class, and the most steps in the search for the paths behind some texts. */
    const MOST = 300; const STEPS = 3000; const DEEPEST = 6;

    /** The model's classes that a drawing can show, by their upper-case names, with how many of each. @param {string} id @returns {Promise<Array<{cls: string, name: string, n: number}>>} */
    async function classesOf(id) {
      const { engine } = await datasets.ensureOpen(id); const got = await engine.exec('select typ, count(*) from data group by typ order by typ');
      return (got[0] ? got[0].values : []).map((r) => ({ cls: String(r[0]).toUpperCase(), name: String(r[0]), n: Number(r[1]) })).filter((x) => !/^IFC(PROJECT|SITE|BUILDING|BUILDINGSTOREY|ANNOTATION|GRID|OPENINGELEMENT)$/.test(x.cls));
    }
    /** The paths a class's labels can say: its own, and the properties and quantities its elements have, the commonest first. @param {string} id @param {string} cls @returns {Promise<string[]>} */
    async function pathsOf(id, cls) {
      const { engine } = await datasets.ensureOpen(id); const out = OWN.concat(cls === 'IFCSPACE' ? ROOM : []);
      for (const table of ['_properties', '_quantities']) {
        const got = await engine.exec(`select uppsattning, namn, count(*) as n from ${table} where id in (select id from data where upper(typ) = '${cls.replace(/[^A-Z0-9]/g, '')}') group by uppsattning, namn order by n desc, uppsattning, namn limit ${MOST}`).catch(() => []);
        for (const r of got[0] ? got[0].values : []) if (r[0] && r[1] && !String(r[0]).includes('.')) out.push(`${r[0]}.${r[1]}`);
      }
      return Array.from(new Set(out));
    }
    /** A value as a label says it. @param {any} v */
    const wordsOf = (v) => (typeof v === 'number' ? i18n.formatNumber(v, { maximumFractionDigits: 3 }) : /^(true|false)$/.test(String(v)) ? schedule.yesNo(String(v) === 'true') : v);
    /** What each element of a class says by the paths, by id. @param {string} id @param {string} cls @param {string[]} paths @returns {Promise<Map<number, any[]>>} */
    async function valuesOf(id, cls, paths) {
      const got = await schedule.run(id, { applicability: [{ entity: { name: cls } }], columns: paths.map((path) => ({ path })) }, { provisions: true });
      return new Map(Array.from(got.byId, ([el, v]) => [Number(el), v.slice(0, paths.length).map(wordsOf)]));
    }
    /** What of a label says nothing: a class without elements, and a path no element has a value for, which a name written wrong looks like. In words. @param {string} cls @param {string[]} paths @param {Map<number, any[]>} values valuesOf's */
    function lacks(cls, paths, values) {
      const name = ifcNames.of(cls) || cls; const rows = Array.from(values.values());
      if (!rows.length) return [i18n.t('drawing.tags.noclass', { cls: name })];
      return paths.filter((_p, i) => !rows.some((v) => String(v[i] === null || v[i] === undefined ? '' : v[i]).trim())).map((path) => i18n.t('drawing.tags.novalue', { cls: name, path }));
    }
    /** The same in words of a sheet's `tags` before it is drawn, '' when each label says something. @param {string} id @param {Array<{cls: string, paths: string[]}>} [tags] */
    async function lackingOf(id, tags = []) { const out = []; for (const g of tags) out.push(...lacks(g.cls, g.paths, await valuesOf(id, g.cls, g.paths))); return out.join(' '); }

    /**
     * The paths whose values, one after the other with a comma between, are the most of the texts: at least half, since a value may have changed after the text
     * was written. A single text is taken for a property only when no other property says the same. Pure.
     * @param {Array<{text: string, values: string[]}>} rows each text with its element's value of every path, '' for none @param {string[]} paths @param {number} [own] how many of the first paths are the element's own
     * @returns {{paths: string[], hits: boolean[]}|null}
     */
    function pathsBehind(rows, paths, own = OWN.length) {
      if (!rows.length) return null;
      const least = Math.ceil(rows.length / 2); const few = new Set(rows.map((r) => r.text)).size < 2; let steps = 0; let best = /** @type {any} */ (null);
      const alone = (i) => !few || i < own || rows.every((r) => !r.values[i] || r.values.filter((v, j) => j >= own && v === r.values[i]).length === 1);
      const usable = paths.map((_p, i) => i).filter((i) => rows.some((r) => r.values[i]) && alone(i));
      /** @param {Array<string|null>} rest what is left of each text, null where it says something else @param {number[]} chosen */
      const search = (rest, chosen) => {
        const n = rest.filter((r) => r === '').length; if (chosen.length && n >= least && (!best || n > best.n)) best = { n, chosen, hits: rest.map((r) => r === '') };
        if ((best && best.n === rows.length) || chosen.length >= DEEPEST) return;
        for (const i of usable) {
          if (chosen.includes(i) || ++steps > STEPS) continue; let moved = false;
          const next = rest.map((r, k) => { const v = rows[k].values[i]; if (r === null || !v) return r; if (r === v) { moved = true; return ''; } if (r && r.startsWith(v + ', ')) { moved = true; return r.slice(v.length + 2); } return null; });
          if (moved && next.filter((r) => r !== null).length >= least) search(next, chosen.concat(i));
          if (best && best.n === rows.length) return;
        }
      };
      search(rows.map((r) => r.text), []);
      return best ? { paths: best.chosen.map((i) => paths[i]), hits: best.hits } : null;
    }
    /** The paths a text names itself, as Bonsai writes them ({{type.Name}}); null for a text of plain words. @param {string} text @returns {string[]|null} */
    function namedIn(text) {
      const names = Array.from(String(text).matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g), (m) => m[1]); if (!names.length) return null;
      try { const all = [...new Set(names)].map((x) => schedule.textOf(schedule.parsePath(x))); return all.length <= DEEPEST ? all : null; } catch (_e) { return null; }
    }
    /**
     * The labels of a drawing in IFC as the definition's `tags`, and those that no value stands behind. @param {string} id the model
     * @param {Array<{of: number, text: string}>} labels each with the element's id @param {(id: number) => {cls: string, guid: string}|null} who
     * @param {(cls: string) => number[]} shown the elements of a class that the drawing could label: when some have none, only the others are chosen
     * @returns {Promise<{tags: any[], rest: any[]}>}
     */
    async function fromFile(id, labels, who, shown) {
      const groups = new Map(); const rest = [];
      for (const x of labels) { const el = x.of ? who(x.of) : null; if (!el || !el.guid || !x.text) { rest.push(x); continue; } const cls = el.cls.toUpperCase(); if (!groups.has(cls)) groups.set(cls, []); groups.get(cls).push(x); }
      const tags = [];
      for (const [cls, list] of groups) {
        const named = namedIn(list[0].text); let paths = named; let mine = named ? list.filter((x) => namedIn(x.text)) : list;
        if (!paths) {
          const all = await pathsOf(id, cls); const values = await valuesOf(id, cls, all); const word = (v) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim();
          const got = pathsBehind(list.map((x) => ({ text: word(x.text), values: (values.get(x.of) || []).map(word) })), all, cls === 'IFCSPACE' ? OWN.length + ROOM.length : OWN.length);
          if (got) { paths = got.paths; mine = list.filter((_x, i) => got.hits[i] || list.length > 2); }
        }
        if (!paths) { rest.push(...list); continue; }
        rest.push(...list.filter((x) => !mine.includes(x)));
        const has = new Set(mine.map((x) => x.of)); const part = shown(cls).some((el) => !has.has(el));
        tags.push(Object.assign({ cls, paths }, part ? { only: Array.from(has, (el) => /** @type {any} */ (who(el)).guid) } : {}));
      }
      return { tags, rest };
    }
    return { OWN, ROOM, classesOf, pathsOf, valuesOf, lacks, lackingOf, pathsBehind, namedIn, fromFile };
  });
})();
