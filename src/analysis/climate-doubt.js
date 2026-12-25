// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What looks wrong in a climate calculation (P-2551, decision B-361). Each finding is of one material, or of the whole, with its elements:
 *   - `size`: a layer's volume is not its area times its thickness; `weight`: the file's weight and volume give another density than the resource's;
 *     `density`: the material's own MassDensity (Pset_MaterialCommon) does;
 *   - `epdunit`: a declaration whose unit answers to no quantity of the row; `epdvalue`: one far from the database's value of the same material;
 *   - `copies`: the same element twice at the same place (H05 of data/ifc-step.health); `covered`: a covering (IfcRelCoversBldgElements) whose material
 *     is also a layer of what it covers;
 *   - `thin`: a thin layer that is heavier than the rest of its element together;
 *   - `zero`: counted rows that give no figure or nought, with why;
 *   - `far`: the figure per square metre far outside the person's own other models. Those are a digest that the browser keeps of each model the tool
 *     has counted here (`klimat:tidigare`); a model that is no longer here does not count, nor one mostly without figures, and no one else's do.
 * The limits are wide on purpose: a factor of five is a unit or a decimal, not a matter of judgement. They are the app's own and come of no rule.
 * A finding is a question and changes no figure. The person answers that it is right, with a reason, kept with the model (analysis/climate-kept
 * `right`); the answer holds while the figure it was given of does, `of`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-doubt', ['analysis/climate', 'data/datasets', 'platform/storage/idb', 'platform/turns', 'ui/i18n'], (climate, datasets, idb, turns, i18n) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    const KEY = 'klimat:tidigare';
    /** How many times too much or too little is told of. */ const OFF = 5; const EPD_OFF = 10; const FAR = 2;
    /** A thin layer, in metres, and how many times thicker another has to be. */ const THIN = 0.03; const THICKER = 3;
    /** The fewest other models to compare with, and the share of the rows that must have a figure. */ const FEWEST = 2; const MOSTLY = 0.8;
    const KINDS = ['size', 'weight', 'density', 'epdunit', 'epdvalue', 'copies', 'covered', 'thin', 'zero', 'far'];
    const pos = (/** @type {any} */ v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
    const short = (/** @type {any} */ v) => i18n.formatNumber(v, { maximumSignificantDigits: 3 });
    const sign = (/** @type {any} */ v) => (typeof v === 'number' ? v.toPrecision(2) : '');
    /** How many times apart two figures are, 1 or more. @param {number} a @param {number} b */
    const apart = (a, b) => Math.max(a / b, b / a);
    /** Why a row gives nothing. @param {any} r */
    const whyOf = (r) => (r.asks ? 'asks' : !r.resource ? 'resource' : !r.basis ? 'quantity' : !r.gwp ? 'unit' : 'nought');

    /**
     * @typedef {{id: string, kind: string, ids: number[], n: number, text: string, of: string}} Finding
     * @param {any[]} rows climate.compute's
     * @param {{copies?: number[], covers?: Array<{host: number, items: number[]}>, density?: Map<number, number>}} facts factsOf
     * @param {{db?: any, basis?: string, value?: string, choices?: Record<string, string>, counts?: (row: any) => boolean, now?: any, others?: any[]}} [o] `counts` which rows
     *   are in the sums, `now` digest of this model and `others` those of the person's other models
     * @returns {Generator<undefined, Finding[], any>}
     */
    function* findSteps(rows, facts, o = {}) {
      /** @type {Map<string, any>} */ const found = new Map(); const counted = /** @type {any[]} */ ([]); for (const r of rows) if (!o.counts || o.counts(r)) counted.push(r); yield;
      const basis = o.basis || ''; const value = o.value === 'typical' ? 'typical' : 'conservative';
      /** The same material's rows are one finding, told with the figures that are furthest apart. */
      const put = (/** @type {string} */ kind, /** @type {any} */ r, /** @type {string} */ more, /** @type {any} */ said, worse = 0) => {
        const id = [kind, r ? r.key : '', more].join('|'); let f = found.get(id); if (!f) { f = { id, kind, ids: new Set(), worse: -1, said: {}, label: r ? r.label : '' }; found.set(id, f); }
        if (r) f.ids.add(r.id); if (worse > f.worse) { f.worse = worse; f.said = said; }
      };
      /** @type {Map<number, any[]>} */ const by = new Map();
      for (const r of counted) {
        yield; const own = by.get(r.id); if (own) own.push(r); else by.set(r.id, [r]);
        const res = r.resource; const dense = res && pos(res.density) && res.unit === 'kg' ? res.density : null;
        if (pos(r.thickness) && pos(r.area) && pos(r.volume) && !r.rest) { const b = r.area * r.thickness; if (apart(r.volume, b) >= OFF) put('size', r, '', { a: r.volume, b }, apart(r.volume, b)); }
        if (dense && r.basis === 'mass' && pos(r.mass) && pos(r.volume)) { const a = r.mass / r.volume; if (apart(a, dense) >= OFF) put('weight', r, basis, { a, b: dense }, apart(a, dense)); }
        const own2 = dense && facts.density && r.material !== null && !r.rest ? facts.density.get(r.material) : null;
        if (dense && pos(own2) && apart(/** @type {number} */ (own2), dense) >= OFF) put('density', r, basis, { a: own2, b: dense }, apart(/** @type {number} */ (own2), dense));
        if (r.epdReason === 'unit') put('epdunit', r, '', {});
        if (r.specific && !r.specific.whole && res && pos(r.specific.a1a3)) { const x = climate.amountOf(r, res); const per = res.a1a3 ? res.a1a3[value] : null; const b = x && pos(per) ? x.amount * per : null; if (pos(b) && apart(r.specific.a1a3, /** @type {number} */ (b)) >= EPD_OFF) put('epdvalue', r, basis + '.' + value, { a: r.specific.a1a3, b }, apart(r.specific.a1a3, /** @type {number} */ (b))); }
        // None is a choice too: what the person has said has no resource is no slip.
        const none = o.choices && o.choices[r.key] === '';
        if (o.db && !none && !(r.gwp && r.gwp.total)) put('zero', r, whyOf(r) + '|' + basis, {});
      }
      const copies = (facts.copies || []).filter((id) => by.has(id)); if (copies.length) { put('copies', null, '', { a: copies.length }); found.get('copies||').ids = new Set(copies); }
      for (const c of facts.covers || []) { yield; const layers = new Set((by.get(c.host) || []).map((r) => r.key).filter((k) => String(k).startsWith('m:'))); if (layers.size) for (const id of c.items) for (const r of by.get(id) || []) if (id !== c.host && layers.has(r.key)) put('covered', r, '', {}); }
      for (const own of by.values()) {
        yield; const layers = own.filter((r) => pos(r.thickness) && !r.rest); if (layers.length < 2 || !own.every((r) => pos(r.mass))) continue; const all = own.reduce((s, r) => s + r.mass, 0);
        for (const r of layers) if (r.thickness <= THIN && r.mass > all - r.mass && layers.some((x) => x.thickness >= r.thickness * THICKER)) put('thin', r, basis, { a: r.mass, b: all - r.mass, mm: r.thickness * 1000 }, r.mass / (all - r.mass));
      }
      const now = o.now; const others = now ? (o.others || []).filter((x) => x.kind === now.kind) : [];
      if (now && others.length >= FEWEST) for (const [group, a] of Object.entries(now.per)) {
        const list = others.map((x) => x.per[group]).filter(pos); if (!pos(a) || list.length < FEWEST) continue; const lo = Math.min(...list); const hi = Math.max(...list);
        if (a > hi * FAR || a < lo / FAR) put('far', null, group + '|' + now.kind, { a, lo, hi, group, m: list.length });
      }
      yield; const rank = (/** @type {any} */ f) => KINDS.indexOf(f.kind);
      return Array.from(found.values()).sort((a, b) => rank(a) - rank(b) || b.ids.size - a.ids.size).map((f) => { const ids = Array.from(f.ids); return { id: f.id, kind: f.kind, ids, n: ids.length, text: words(f, ids.length), of: [ids.length, sign(f.said.a), sign(f.said.b)].join('|') }; });
    }
    /** `findSteps` at once, for the tests. @param {any[]} rows @param {any} facts @param {any} [o] @returns {Finding[]} */
    const find = (rows, facts, o) => turns.whole(findSteps(rows, facts, o));
    /** A finding in a sentence. @param {any} f @param {number} n */
    function words(f, n) {
      const s = f.said; const p = /** @type {any} */ ({ name: f.label, n: i18n.formatNumber(n) }); for (const k of ['a', 'b', 'lo', 'hi', 'mm', 'm']) if (typeof s[k] === 'number') p[k] = short(s[k]);
      if (f.kind === 'zero') return t('climate.doubt.zero.' + f.id.split('|').slice(-2)[0], p);
      if (f.kind === 'far') return t('climate.doubt.far', Object.assign(p, { what: s.group === 'total' ? t('climate.doubt.far.total') : t('climate.cat.' + s.group) }));
      return t('climate.doubt.' + f.kind, p);
    }

    /**
     * The findings that wait and those the person has answered. An answer of another figure than now waits again, with its reason (`before`).
     * @param {Finding[]} found @param {Record<string, {reason: string, of: string}>} right climate-kept's
     */
    function split(found, right) {
      const open = /** @type {any[]} */ ([]); const said = /** @type {any[]} */ ([]);
      for (const f of found) { const x = right[f.id]; if (x && x.of === f.of) said.push(Object.assign({ reason: x.reason }, f)); else open.push(Object.assign({ before: x ? x.reason : '' }, f)); }
      return { open, said };
    }

    // ---- what the model says beside its quantities --------------------------------------------------------------------------
    /** The copies, the coverings and the materials' densities of a model. @param {string} id @param {any} data climate.gather's */
    async function factsOf(id, data) {
      const density = new Map(); for (const [mid, set, name, v] of data.materialProps || []) if (set === 'Pset_MaterialCommon' && name === 'MassDensity' && pos(v)) density.set(mid, v);
      const { engine } = await datasets.ensureOpen(id); const args = D.require('analysis/schedule').argsOf; const ref = (/** @type {any} */ v) => (v && typeof v === 'object' ? Number(v.r) : NaN);
      const got = (await engine.exec("select attribut from _entities where upper(typ) = 'IFCRELCOVERSBLDGELEMENTS'"))[0]; const pace = turns.pace(turns.SHORT); const covers = [];
      for (const [text] of got ? got.values : []) { if (pace.due()) await pace.rest(); const a = args(String(text || '')); covers.push({ host: ref(a[4]), items: (Array.isArray(a[5]) ? a[5] : []).map(ref).filter(Number.isFinite) }); }
      let copies = /** @type {number[]} */ ([]);
      try { const file = data.hasFile ? await D.require('data/model').original(id) : null; if (file) copies = Array.from(new Set((await D.require('data/ifc-step').health(file.bytes)).checks.H05.ids.map(Number))); } catch (err) { D.log('climate-doubt', err); }
      return { density, covers, copies };
    }

    // ---- the person's own other models --------------------------------------------------------------------------------------
    /**
     * A model's figures in kg CO₂e per square metre, all and per category; null without an area or when too few rows have a figure to compare.
     * `kind` tells which figures may be set beside each other: the same database, value and rules.
     * @param {any[]} rows @param {{area: number|null, basis?: string, value?: string, groups?: string[]|null}} o `groups` the declared categories, null when every row counts
     * @returns {{kind: string, per: Record<string, number>}|null}
     */
    function digest(rows, o) {
      const mine = o.groups ? rows.filter((r) => /** @type {string[]} */ (o.groups).includes(r.category)) : rows; const has = mine.filter((r) => r.gwp);
      if (!pos(o.area) || !mine.length || has.length < mine.length * MOSTLY) return null; const per = /** @type {Record<string, number>} */ ({ total: 0 });
      for (const r of has) { per.total += r.gwp.total; if (o.groups) per[r.category] = (per[r.category] || 0) + r.gwp.total; }
      for (const k of Object.keys(per)) per[k] = Number((per[k] / /** @type {number} */ (o.area)).toPrecision(4));
      return { kind: [o.basis || 'boverket', o.value === 'typical' ? 'typical' : 'conservative', o.groups ? 'SE' : ''].join('.'), per };
    }
    /** Keep a model's digest and give those of the others that are still here. @param {string} id @param {any} own digest's, null to only read @returns {Promise<any[]>} */
    async function others(id, own) {
      const all = (await idb.getSetting(KEY, null)) || {}; const here = new Set((await datasets.list()).map((/** @type {any} */ d) => d.id));
      if (own && JSON.stringify((all[id] || {})[own.kind]) !== JSON.stringify(own.per)) await idb.changeSetting(KEY, {}, (/** @type {any} */ was) => {
        const now = Object.fromEntries(Object.entries(was || {}).filter(([k]) => here.has(k))); now[id] = Object.assign({}, now[id], { [own.kind]: own.per }); return now;
      });
      return Object.entries(all).filter(([k]) => k !== id && here.has(k)).flatMap(([, kinds]) => Object.entries(kinds || {}).map(([kind, per]) => ({ kind, per: per && typeof per === 'object' ? per : {} })));
    }
    return { KEY, KINDS, find, findSteps, split, factsOf, digest, others };
  });
})();
