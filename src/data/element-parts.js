// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the parts of an element are made of and called (P-713): the model's IfcMaterialConstituentSets with their constituents and what
 * has them, and its IfcShapeAspects, which name solids of a Body, read from the file; what of it concerns one element or the type its
 * shape and material come from; and the steps set_constituents and set_shape_aspect that change it. Pure but for `load`: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/element-parts', ['data/step-pick'], (stepPick) => {
    const { refsOf, plain } = stepPick;
    const WHAT = { classes: ['IFCMATERIALCONSTITUENTSET', 'IFCSHAPEASPECT', 'IFCRELASSOCIATESMATERIAL'], follow: ['IFCMATERIALCONSTITUENT', 'IFCMATERIAL', 'IFCSHAPEREPRESENTATION'] };
    const text = (v) => { const x = plain(v); return x === null ? '' : String(x).trim(); };
    /**
     * @typedef {{name: string, material: string, fraction: number|null, category: string, description: string}} Constituent
     * @typedef {{id: number, name: string, description: string, parts: Constituent[], on: number[]}} ConstituentSet on: the elements and types that have it
     * @typedef {{name: string, description: string, home: number, items: number[]}} Aspect home: the shape, or the type's representation map, it is a part of; items: STEP ids
     */
    /** @param {any} got picked records @returns {{schema: string, sets: ConstituentSet[], aspects: Aspect[]}} */
    function read(got) {
      const byId = new Map(got.records.map((r) => [r[0], r])); const of = (v) => refsOf(v).map((id) => byId.get(id)).filter(Boolean);
      const sets = got.records.filter((r) => r[1] === 'IFCMATERIALCONSTITUENTSET').map(([id, , a]) => ({ id, name: text(a[0]), description: text(a[1]), on: /** @type {number[]} */ ([]), parts: of(a[2]).map((c) => {
        const x = c[2]; const material = of(x[2])[0]; const share = plain(x[3]);
        return { name: text(x[0]), material: material ? text(material[2][0]) : '', fraction: typeof share === 'number' ? share : null, category: text(x[4]), description: text(x[1]) };
      }) }));
      for (const r of got.records) if (r[1] === 'IFCRELASSOCIATESMATERIAL') { const s = sets.find((x) => x.id === refsOf(r[2][5])[0]); if (s) s.on.push(...refsOf(r[2][4])); }
      const aspects = got.records.filter((r) => r[1] === 'IFCSHAPEASPECT').map(([, , a]) => ({ name: text(a[1]), description: text(a[2]), home: refsOf(a[4])[0] || 0,
        items: of(a[0]).filter((x) => /^(body)?$/i.test(text(x[2][1]))).flatMap((x) => refsOf(x[2][3])) }));
      return { schema: String(got.schema || ''), sets, aspects };
    }
    /** @param {Uint8Array} bytes */
    const load = async (bytes) => read(await stepPick.pick(bytes, WHAT));

    /**
     * What concerns an element. @param {any} model load's answer @param {any} facts data/ifc-shape's of the element
     * @returns {{set: ConstituentSet|null, own: boolean, typed: boolean, solids: Array<{place: number, item: any, aspect: string}>, aspects: Array<{name: string, description: string, places: number[]}>, why: string}}
     *   own: the set is the element's, not its type's; typed: the shape is the type's, whose parts are then named; why: the end of a text
     *   key when no part can be named
     */
    function of(model, facts) {
      const direct = model.sets.find((s) => s.on.includes(facts.id)) || null; const type = facts.typeId || 0;
      const items = facts.items || []; const typed = items.some((x) => x.kind === 'mapped');
      const from = !typed ? { home: facts.shape, items } : items.length === 1 ? { home: items[0].map, items: items[0].items || [] } : { home: 0, items: [] };
      const why = !from.items.length ? (typed ? 'mapped' : 'none') : typed && !type ? 'mapped' : typed && /^IFC2X/.test(model.schema) ? 'old' : '';
      const place = new Map(from.items.map((x, i) => [x.id, i + 1]));
      const aspects = why ? [] : model.aspects.filter((a) => a.home === from.home).map((a) => ({ name: a.name, description: a.description, places: a.items.map((id) => place.get(id)).filter(Boolean) }));
      return { set: direct || model.sets.find((s) => type && s.on.includes(type)) || null, own: !!direct, typed, why, aspects,
        solids: why ? [] : from.items.map((item, i) => ({ place: i + 1, item, aspect: (aspects.find((a) => a.places.includes(i + 1)) || { name: '' }).name })) };
    }

    /** @typedef {{name: string, rows: Array<{name: string, material: string, share: string, category: string, description: string}>}} Values share: in per cent, as typed */
    /** @param {ConstituentSet|null} set @returns {Values} */
    const valuesOf = (set) => ({ name: set ? set.name : '', rows: set ? set.parts.map((p) => ({ name: p.name, material: p.material, share: p.fraction === null ? '' : String(Number((p.fraction * 100).toPrecision(10))), category: p.category, description: p.description })) : [] });
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    /**
     * The step that makes a set, or gives one what differs. @param {Values} v @param {ConstituentSet|null} set @param {{to: number|null, sets: ConstituentSet[], most: number}} o
     *   to: the element or type that takes the set; sets: the model's; most: the constituents a set may have
     * @returns {{step?: {tool: string, args: any}, why?: string}} why: the end of a text key
     */
    function constituentStep(v, set, o) {
      const name = v.name.trim(); const rows = v.rows.filter((r) => [r.name, r.material, r.share].some((x) => x.trim()));
      if (!name && (!set || set.name)) return { why: 'name' };
      if (o.sets.some((x) => x !== set && x.name === name)) return { why: 'taken' };
      if (!rows.length) return { why: 'rows' };
      if (rows.length > o.most) return { why: 'most' };
      if (rows.some((r) => !r.material.trim())) return { why: 'material' };
      const shares = rows.map((r) => (r.share.trim() ? Number(r.share.replace(/[\s%]/g, '').replace(',', '.')) : null));
      if (shares.some((x) => x !== null && !(x > 0 && x <= 100))) return { why: 'share' };
      if (shares.reduce((a, b) => a + (b || 0), 0) > 100 + 1e-4) return { why: 'sum' };
      const parts = rows.map((r, i) => ({ name: r.name.trim() || null, material: r.material.trim(), fraction: shares[i] === null ? null : Number((shares[i] / 100).toPrecision(12)), category: r.category || null, description: r.description || null }));
      if (new Set(parts.map((p) => p.name || p.material)).size < parts.length) return { why: 'twice' };
      const was = set ? set.parts.map((p) => ({ name: p.name || null, material: p.material, fraction: p.fraction === null ? null : Number(p.fraction.toPrecision(12)), category: p.category || null, description: p.description || null })) : null;
      const alone = set && set.name && o.sets.filter((x) => x.name === set.name).length === 1;
      const args = /** @type {any} */ ({ set: set ? (alone ? set.name : set.id) : null, name: set && name === set.name ? null : name || null, description: null, constituents: set && same(parts, was) ? null : parts, ids: o.to !== null && !(set && set.on.includes(o.to)) ? [o.to] : null });
      return set && !args.name && !args.constituents && !args.ids ? { why: 'same' } : { step: { tool: 'set_constituents', args } };
    }
    /** The step that names solids. @param {number} id the element or type @param {string} name @param {number[]} places @param {number} all how many solids there are @returns {{step?: {tool: string, args: any}, why?: string}} */
    function aspectStep(id, name, places, all) {
      if (!name.trim()) return { why: 'part' };
      if (!places.length) return { why: 'solids' };
      return { step: { tool: 'set_shape_aspect', args: { id, name: name.trim(), description: null, items: places.slice(0, all).sort((a, b) => a - b), remove: null } } };
    }
    return { WHAT, read, load, of, valuesOf, constituentStep, aspectStep };
  });
})();
