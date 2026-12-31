// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Rätta for the elements on no storey (H04) and without a type (H07) in the card Brister (P-874): the steps for the model's change
 * set, for what the model itself settles. An element goes to the storey it stands on, by the lowest point of its body (a slab by its
 * top), and gets the type that elements like it have (data/health-mends). What stands between two storeys, under the lowest, has no
 * body, or has several types or none to take, is left to the person and counted with why.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/health-mends', ['data/datasets', 'data/model', 'data/ifc-step', 'engines/ifc-said', 'ui/i18n'], (datasets, model, ifcStep, ifc, i18n) => {
    const { t } = i18n;
    const MOST_IDS = 500;
    /** Metres: how far under a storey's level its elements may begin, how near the next one makes it unsure, how far a slab's top may lie from its level, and how high over the last storey one may stand. */
    const UNDER = 0.1; const NEAR = 0.5; const TOP = 0.3; const OVER = 4;

    /**
     * The storey an element stands on. @param {string} type its class in capitals @param {{low: number, high: number}|null} span its body's lowest and highest point, metres
     * @param {Array<{id: number, name: string, z: number|null, building: number}>} storeys
     * @returns {{storey: any}|{why: 'storeys'|'buildings'|'shape'|'below'|'above'|'between'}}
     */
    function storeyOf(type, span, storeys) {
      if (!storeys.length || storeys.some((s) => s.z === null)) return { why: 'storeys' };
      if (new Set(storeys.map((s) => s.building)).size > 1) return { why: 'buildings' };
      if (!span) return { why: 'shape' };
      const list = storeys.slice().sort((a, b) => Number(a.z) - Number(b.z)); const z = (i) => Number(list[i].z);
      if (list.some((_s, i) => i > 0 && z(i) - z(i - 1) < NEAR)) return { why: 'storeys' };
      if (/^IFCSLAB/.test(type)) { const own = list.find((s) => Math.abs(Number(s.z) - span.high) <= TOP); if (own) return { storey: own }; return { why: span.high < z(0) ? 'below' : 'between' }; }
      let i = list.length - 1; while (i >= 0 && span.low < z(i) - UNDER) i--;
      if (i < 0) return { why: 'below' };
      if (i === list.length - 1) return span.low - z(i) > OVER ? { why: 'above' } : { storey: list[i] };
      return z(i + 1) - span.low < NEAR ? { why: 'between' } : { storey: list[i] };
    }
    const stepsOf = (ids, make) => { const out = []; for (let i = 0; i < ids.length; i += MOST_IDS) out.push(make(ids.slice(i, i + MOST_IDS))); return out; };

    /**
     * Proposals from what the worker and the bodies say. @param {any} raw data/health-mends' answer @param {Map<number, {low: number, high: number}>} spans by STEP id
     * @returns {{H04: {proposals: any[], left: any[]}, H07: {proposals: any[], left: any[]}}} a proposal is {key, to, typ, n, steps}, what is left {why, n}
     */
    function proposalsOf(raw, spans) {
      const left = /** @type {Record<string, number>} */ ({}); const to = new Map();
      if (raw.lost) left.part = raw.lost;
      for (const e of raw.place) {
        const own = e.bodies.map((b) => spans.get(b.id)).filter(Boolean);
        const span = own.length ? { low: Math.min(...own.map((s) => s.low)), high: Math.max(...own.map((s) => s.high)) } : null;
        const got = /** @type {any} */ (storeyOf(e.type, span, raw.storeys));
        if (got.why) { left[got.why] = (left[got.why] || 0) + e.n; continue; }
        const x = to.get(got.storey.id) || { storey: got.storey, ids: [], n: 0 }; x.ids.push(e.id); x.n += e.n; to.set(got.storey.id, x);
      }
      const list = (o) => Object.entries(o).filter(([, n]) => n).map(([why, n]) => ({ why, n }));
      return {
        H04: { left: list(left), proposals: Array.from(to.values()).sort((a, b) => a.storey.z - b.storey.z).map((x) => ({ key: 'storey', to: x.storey.name, typ: 'IfcBuildingStorey', n: x.n, steps: stepsOf(x.ids, (ids) => ({ tool: 'assign', args: { ids, storey: null, material: null, container: x.storey.id } })) })) },
        H07: { left: list(raw.left), proposals: raw.types.map((x) => ({ key: 'type', to: x.name, typ: x.type, n: x.ids.length, steps: stepsOf(x.ids, (ids) => ({ tool: 'change_type', args: { ids, type: x.id } })) })) },
      };
    }

    /**
     * Model health's result with `proposals` and `left` on H04 and H07. A model that someone else answers for gets none.
     * @param {string} datasetId @param {any} result analysis/model-health `run` @returns {Promise<any>} the same result
     */
    async function propose(datasetId, result) {
      const of = (id) => result.checks.find((c) => c.id === id && c.count); const out = of('H04'); const bare = of('H07');
      if (!out && !bare) return result;
      const ds = await datasets.get(datasetId); if (!ds || (ds.source && ds.source.owner === 'other')) return result;
      const original = await model.original(datasetId); if (!original) return result;
      const bytes = original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes);
      const raw = await ifcStep.healthMends(bytes, { outside: out ? out.ids : [], untyped: bare ? bare.ids : [] });
      const wanted = raw.place.flatMap((e) => e.bodies); const spans = new Map();
      if (wanted.length && raw.storeys.length) for (const b of await ifc.bodies(bytes, Array.from(new Set(wanted.map((x) => x.type))), { ids: wanted.map((x) => x.id) })) {
        let low = Infinity; let high = -Infinity; for (let i = 2; i < b.pos.length; i += 3) { if (b.pos[i] < low) low = b.pos[i]; if (b.pos[i] > high) high = b.pos[i]; }
        spans.set(b.id, { low, high });
      }
      const made = proposalsOf(raw, spans);
      if (out) Object.assign(out, made.H04);
      if (bare) Object.assign(bare, made.H07);
      return result;
    }
    /** A proposal in one line. @param {any} p @returns {string} */
    const rowText = (p) => t('defects.mend.row.' + p.key, { to: p.to, typ: p.typ, n: p.n });
    /** What is left and why, in one line each. @param {Array<{why: string, n: number}>|undefined} left @returns {string[]} */
    const leftText = (left) => (left || []).map((x) => t('defects.mend.left.' + x.why, { n: x.n }));
    return { storeyOf, proposalsOf, propose, rowText, leftText };
  });
})();
