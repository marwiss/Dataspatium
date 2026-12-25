// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What an IFC model rests on (P-78): the units of its IfcProject (IfcUnitAssignment) with their symbols and what one of each is in
 * SI, its representation contexts and subcontexts with their precision, true north and target view, and what stands between the file
 * and another schema (IFC2X3, IFC4, IFC4X3): the classes it uses that the other lacks. Read from the file's records
 * (data/step-pick). The units are also what the costs count with (data/model-costs). Pure but for `load`: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-basis', ['data/step-pick'], (stepPick) => {
    const { refsOf, enumOf, plain } = stepPick;
    const UNITS = ['IFCSIUNIT', 'IFCCONVERSIONBASEDUNIT', 'IFCCONVERSIONBASEDUNITWITHOFFSET', 'IFCCONTEXTDEPENDENTUNIT', 'IFCDERIVEDUNIT', 'IFCDERIVEDUNITELEMENT', 'IFCMONETARYUNIT', 'IFCMEASUREWITHUNIT', 'IFCDIMENSIONALEXPONENTS'];
    const WHAT = { classes: ['IFCPROJECT', 'IFCUNITASSIGNMENT', 'IFCGEOMETRICREPRESENTATIONCONTEXT', 'IFCGEOMETRICREPRESENTATIONSUBCONTEXT', 'IFCREPRESENTATIONCONTEXT'], follow: UNITS.concat('IFCDIRECTION') };
    const PREFIX = { EXA: ['E', 18], PETA: ['P', 15], TERA: ['T', 12], GIGA: ['G', 9], MEGA: ['M', 6], KILO: ['k', 3], HECTO: ['h', 2], DECA: ['da', 1], DECI: ['d', -1], CENTI: ['c', -2], MILLI: ['m', -3], MICRO: ['µ', -6], NANO: ['n', -9], PICO: ['p', -12], FEMTO: ['f', -15], ATTO: ['a', -18] };
    /** IfcSIUnitName: the symbol, and the power a prefix goes by (a square millimetre is a millionth of a square metre). */
    const SI = { AMPERE: ['A'], BECQUEREL: ['Bq'], CANDELA: ['cd'], COULOMB: ['C'], CUBIC_METRE: ['m³', 3], DEGREE_CELSIUS: ['°C'], FARAD: ['F'], GRAM: ['g'], GRAY: ['Gy'], HENRY: ['H'], HERTZ: ['Hz'], JOULE: ['J'], KELVIN: ['K'], LUMEN: ['lm'], LUX: ['lx'],
      METRE: ['m'], MOLE: ['mol'], NEWTON: ['N'], OHM: ['Ω'], PASCAL: ['Pa'], RADIAN: ['rad'], SECOND: ['s'], SIEMENS: ['S'], SIEVERT: ['Sv'], SQUARE_METRE: ['m²', 2], STERADIAN: ['sr'], TESLA: ['T'], VOLT: ['V'], WATT: ['W'], WEBER: ['Wb'] };

    /** @typedef {{id: number, cls: string, kind: string, symbol: string, factor: number|null}} Unit factor: one of it in SI (a mass in kilograms), null when it has none (a currency, an offset) */
    /**
     * The units of picked records, by id. @param {any[]} records @returns {(id: number) => Unit|null}
     */
    function unitsOf(records) {
      const byId = new Map(records.map((r) => [r[0], r])); const known = new Map();
      const text = (v) => { const x = plain(v); return x === null ? '' : String(x); };
      const measure = (id) => { const r = byId.get(id); const u = r && r[1] === 'IFCMEASUREWITHUNIT' ? unit(refsOf(r[2][1])[0]) : null; const v = r ? plain(r[2][0]) : null; return u && u.factor !== null && typeof v === 'number' ? v * u.factor : null; };
      function unit(id) {
        if (known.has(id)) return known.get(id);
        known.set(id, null);
        const r = byId.get(id);
        if (!r) return null;
        const [, cls, a] = r;
        /** @type {Unit|null} */ let out = null;
        if (cls === 'IFCSIUNIT') {
          const [symbol, power = 1] = SI[enumOf(a[3]) || ''] || [String(enumOf(a[3]) || '').toLowerCase()];
          const p = PREFIX[enumOf(a[2]) || ''];
          // IFC writes the kilogram as KILO GRAM; a mass counts in kilograms.
          const kg = enumOf(a[3]) === 'GRAM' ? -3 : 0;
          out = { id, cls, kind: enumOf(a[1]) || '', symbol: (p ? p[0] : '') + symbol, factor: Math.pow(10, (p ? p[1] * power : 0) + kg) };
          if (enumOf(a[3]) === 'DEGREE_CELSIUS') out.factor = null;
        } else if (cls === 'IFCCONVERSIONBASEDUNIT' || cls === 'IFCCONVERSIONBASEDUNITWITHOFFSET') out = { id, cls, kind: enumOf(a[1]) || '', symbol: text(a[2]), factor: cls === 'IFCCONVERSIONBASEDUNIT' ? measure(refsOf(a[3])[0]) : null };
        else if (cls === 'IFCCONTEXTDEPENDENTUNIT') out = { id, cls, kind: enumOf(a[1]) || '', symbol: text(a[2]), factor: null };
        else if (cls === 'IFCMONETARYUNIT') out = { id, cls, kind: 'MONETARYUNIT', symbol: text(a[0]) || enumOf(a[0]) || '', factor: null };
        else if (cls === 'IFCDERIVEDUNIT') {
          const parts = refsOf(a[0]).map((x) => byId.get(x)).filter((x) => x && x[1] === 'IFCDERIVEDUNITELEMENT').map((x) => ({ u: unit(refsOf(x[2][0])[0]), e: Number(plain(x[2][1])) || 0 }));
          const up = (e) => (Math.abs(e) === 1 ? '' : String(Math.abs(e)).replace(/\d/g, (c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)]));
          const side = (list) => list.map((x) => (x.u ? x.u.symbol : '?') + up(x.e)).join('·');
          const over = parts.filter((x) => x.e > 0); const under = parts.filter((x) => x.e < 0);
          const kind = enumOf(a[1]) || '';
          out = { id, cls, kind: kind === 'USERDEFINED' ? text(a[2]) || kind : kind, symbol: (side(over) || '1') + (under.length ? '/' + (under.length > 1 ? `(${side(under)})` : side(under)) : ''),
            factor: parts.every((x) => x.u && x.u.factor !== null) ? parts.reduce((n, x) => n * Math.pow(/** @type {number} */ (x.u.factor), x.e), 1) : null };
        }
        known.set(id, out);
        return out;
      }
      return unit;
    }
    /** The units the IfcProject assigns, by their kind. @param {any[]} records @returns {Unit[]} */
    function assigned(records) {
      const unit = unitsOf(records);
      const project = records.find((r) => r[1] === 'IFCPROJECT');
      const own = project ? refsOf(project[2][8])[0] : 0;
      const list = records.find((r) => r[1] === 'IFCUNITASSIGNMENT' && r[0] === own) || (project ? null : records.find((r) => r[1] === 'IFCUNITASSIGNMENT'));
      return /** @type {Unit[]} */ (list ? refsOf(list[2][0]).map(unit).filter(Boolean) : []);
    }

    /**
     * @typedef {{id: number, cls: string, identifier: string, type: string, dimension: number|null, precision: number|null, north: number|null, northId: number|null, parent: number|null, view: string, scale: number|null, own: boolean}} Context
     *   north: true north's degrees clockwise from the model's y; own: held by the IfcProject (or by a context that is)
     * @param {any} got the picked records @returns {{schema: string, project: {id: number, name: string}|null, units: Unit[], contexts: Context[], counts: Record<string, number>}}
     */
    function read(got) {
      const byId = new Map(got.records.map((r) => [r[0], r]));
      const project = got.records.find((r) => r[1] === 'IFCPROJECT');
      const held = new Set(project ? refsOf(project[2][7]) : []);
      const num = (v) => (typeof plain(v) === 'number' ? plain(v) : null); const text = (v) => { const x = plain(v); return x === null ? '' : String(x); };
      const contexts = got.records.filter((r) => /CONTEXT$/.test(r[1])).map(([id, cls, a]) => {
        const sub = cls === 'IFCGEOMETRICREPRESENTATIONSUBCONTEXT'; const northId = sub ? null : refsOf(a[5])[0] || null; const dir = northId ? byId.get(northId) : null;
        const v = dir ? (dir[2][0] || []).map(plain) : null;
        const parent = sub ? refsOf(a[6])[0] || null : null;
        return { id, cls, identifier: text(a[0]), type: text(a[1]), dimension: sub ? null : num(a[2]), precision: sub ? null : num(a[3]), north: v && v.length > 1 ? Math.round(Math.atan2(v[0], v[1]) * 18e7 / Math.PI) / 1e6 : null, northId,
          parent, view: sub ? enumOf(a[8]) || '' : '', scale: sub ? num(a[7]) : null, own: held.has(id) || (parent !== null && held.has(parent)) };
      });
      const top = contexts.filter((c) => c.parent === null);
      const order = top.flatMap((c) => [c].concat(contexts.filter((x) => x.parent === c.id))).concat(contexts.filter((x) => x.parent !== null && !top.some((c) => c.id === x.parent)));
      return { schema: got.schema, project: project ? { id: project[0], name: text(project[2][2]) } : null, units: assigned(got.records), contexts: order, counts: got.counts };
    }
    /** @param {Uint8Array} bytes */
    const load = async (bytes) => read(await stepPick.pick(bytes, WHAT));

    /**
     * What another schema lacks of the classes a file uses, with their number of records, the most used first.
     * @param {Record<string, number>} counts @param {Record<string, {entities: Record<string, {n: string}>}>} tables data/ids-lint's @param {string} from the file's release @param {string} to
     * @returns {Array<{cls: string, n: number}>}
     */
    function lacking(counts, tables, from, to) {
      const there = (tables[to] || { entities: {} }).entities; const here = (tables[from] || { entities: {} }).entities;
      return Object.entries(counts).filter(([c]) => !there[c]).map(([c, n]) => ({ cls: here[c] ? here[c].n : c, n })).sort((a, b) => b.n - a.n || (a.cls < b.cls ? -1 : 1));
    }
    return { WHAT, UNITS, unitsOf, assigned, read, load, lacking };
  });
})();
