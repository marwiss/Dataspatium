// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a change of a model puts in the way of something (P-3029, P-3040): the elements the steps made or moved, tried against the others of the
 * changed model as soon as it is made, so that a duct through a beam or a wall in front of a door is told of then and not first when
 * somebody looks for clashes. The wheel says which elements to try, which of them belong together and where the doors and windows open
 * (_ifc_near); the clash engine measures. The parts a building is made of, walls and slabs and beams, lie in each other where they meet:
 * those pairs are counted and not told, and *Krockar* shows them. A whole and its parts are told as Krockar tells them (analysis/clash-wholes):
 * a duct through a roof of two slabs is one clash with the roof, with the slabs as its `parts`. A clash the model had before the change is not the change's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/change-clashes', ['data/datasets', 'data/model', 'engines/ifc-said'], (datasets, model, ifc) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** How far two bodies must lie in each other to be told of (m), how many are told, and the largest file tried (bytes). */
    const DEEP = 0.02; const TOLD = 10; const LARGEST = 40e6;
    /** What a building is made of. */
    const FABRIC = /^Ifc(Wall|Slab|Roof|Column|Beam|Footing|Pile|Plate|Member|Covering|CurtainWall|Stair|Railing|Ramp|BuildingElementPart|Reinforcing|Tendon|ElementAssembly|Earthworks|GeographicElement|CivilElement|Course|Pavement|Kerb|Bearing)/i;
    const mm = (/** @type {number} */ v) => Math.round(v * 1000);

    /** The elements' names and classes: as the change says them, else as the model has them. @param {string} id @param {any} report @param {number[]} ids */
    async function named(id, report, ids) {
      const out = new Map(); for (const x of (report.changed || []).concat(report.created || [])) if (Number(x.id)) out.set(Number(x.id), { guid: x.guid || null, ifc_class: x.ifc_class || '', name: x.name || null });
      const left = ids.filter((x) => !out.has(x)); if (!left.length) return out; const { engine } = await datasets.ensureOpen(id);
      for (let i = 0; i < left.length; i += 500) { const res = await engine.exec(`select id, guid, typ, namn from data where id in (${left.slice(i, i + 500).map(Number).join(', ')})`); for (const r of res[0] ? res[0].values : []) out.set(Number(r[0]), { guid: r[1] || null, ifc_class: r[2] || '', name: r[3] || null }); }
      return out;
    }
    const wordsOf = (/** @type {any} */ x) => (x.name ? `${x.name} (${x.ifc_class})` : x.ifc_class);

    /**
     * What the changed model has in the way. @param {string} id the dataset @param {Uint8Array} bytes the changed model @param {any} report the wheel's, with `near`
     * @returns {Promise<{said: string[], clashes: {tried: number, count: number, left_out: number, untried: string|null, list: Array<{kind: 'clash'|'opening', a: any, b: any, depth: number, parts?: Array<{side: 'a'|'b', guid: string|null, ifc_class: string, name: string|null}>}>}}|null>} null when nothing was made or moved; parts: of a clash told on a whole, the parts that were hit
     */
    async function of(id, bytes, report) {
      const near = report && report.near; if (near && near.error) D.log('change-clashes', near.error); if (!near || (!near.error && !near.tried.length && !near.openings.length)) return null;
      const none = (/** @type {string} */ why) => ({ said: [t('changes.near.' + why)], clashes: { tried: 0, count: 0, left_out: 0, untried: why, list: [] } });
      if (near.error) return none('failed'); if (bytes.length > LARGEST) return none('large');
      try {
        const pair = (/** @type {any} */ a, /** @type {any} */ b) => (Number(a) < Number(b) ? a + ' ' + b : b + ' ' + a); const together = new Set(near.joined.map((/** @type {any} */ x) => pair(x[0], x[1])));
        const got = await ifc.clash([{ bytes, a: near.tried, b: null, passages: near.openings }], { mode: 'intersection', tolerance: DEEP, spaces: false });
        const seen = new Map(); for (const c of got.clashes) if (c.a !== c.b && !together.has(pair(c.a, c.b)) && !seen.has(pair(c.a, c.b))) seen.set(pair(c.a, c.b), c);
        const rule = seen.size ? await D.ensure(['kontrollera'], () => D.require('analysis/clash-wholes')) : null; const tree = rule ? await rule.fromBytes(bytes) : null;
        const as = (/** @type {any} */ c) => { const [a, b] = [c.a, c.b].map((x) => rule.toldAs(tree, x)); return a === b ? [c.a, c.b] : [a, b]; };
        const names = await named(id, report, Array.from(new Set(Array.from(seen.values()).flatMap((c) => [c.a, c.b].concat(as(c))).concat((got.passages || []).flatMap((x) => [x.a, x.b])))));
        const at = (/** @type {any} */ x) => names.get(Number(x)) || { guid: null, ifc_class: '', name: null }; const left = new Set(); let hits = /** @type {any[]} */ ([]);
        const fabric = (/** @type {any[]} */ two, /** @type {any} */ c) => !c.twin && two.every((x) => FABRIC.test(at(x).ifc_class)) && !!left.add(pair(two[0], two[1]));
        for (const c of seen.values()) if (!fabric(as(c), c)) hits.push({ kind: 'clash', ids: [c.a, c.b], depth: c.depth || 0, c });
        // What was there before is not the change's: an element that was moved had perhaps the same in its way.
        const moved = new Set(near.moved); const older = hits.filter((x) => x.kind === 'clash' && x.ids.every((/** @type {number} */ y) => !near.made.includes(y)) && x.ids.some((/** @type {number} */ y) => moved.has(y)));
        if (older.length) {
          const was = await model.original(id); const before = was ? (await ifc.clash([{ bytes: new Uint8Array(was.bytes), a: Array.from(new Set(older.map((x) => x.ids[0]))), b: Array.from(new Set(older.map((x) => x.ids[1]))) }], { mode: 'intersection', tolerance: DEEP, spaces: false })).clashes : [];
          const deep = new Map(before.map((/** @type {any} */ c) => [pair(c.a, c.b), c.depth || 0])); hits = hits.filter((x) => !older.includes(x) || !(Number(deep.get(pair(x.ids[0], x.ids[1]))) > x.depth - 0.005));
        }
        // What is left is told as Krockar tells it: once for a whole, with the parts that were hit.
        if (hits.length) hits = rule.told(hits.map((x) => x.c), [tree]).list.filter((/** @type {any} */ c) => !fabric([c.a, c.b], c)).map((/** @type {any} */ c) => ({ kind: 'clash', ids: [c.a, c.b], depth: c.depth || 0, parts: (c.ap || []).map((/** @type {number} */ x) => ['a', x]).concat((c.bp || []).map((/** @type {number} */ x) => ['b', x])) }));
        for (const x of got.passages || []) hits.push({ kind: 'opening', ids: [x.a, x.b], depth: x.depth });
        hits.sort((x, y) => Number(y.kind === 'opening') - Number(x.kind === 'opening') || y.depth - x.depth);
        const list = hits.slice(0, TOLD).map((x) => Object.assign({ kind: x.kind, a: at(x.ids[0]), b: at(x.ids[1]), depth: Math.round(x.depth * 1000) / 1000 }, x.parts && x.parts.length ? { parts: x.parts.map((/** @type {any[]} */ p) => Object.assign({ side: p[0] }, at(p[1]))) } : {}));
        const said = list.map((x) => t('changes.near.' + x.kind, { a: wordsOf(x.a), b: wordsOf(x.b), mm: mm(x.depth) })); if (hits.length > TOLD) said.push(t('changes.near.more', { n: hits.length - TOLD }));
        return { said, clashes: { tried: near.tried.length, count: hits.length, left_out: left.size, untried: null, list } };
      } catch (err) { D.log('change-clashes', err); return none('failed'); } finally { ifc.release(); }
    }
    return { of, DEEP, FABRIC };
  });
})();
