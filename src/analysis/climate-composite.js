// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A layer that is several materials at once (G640): studs or trusses with insulation between them are one material in the file, by
 * a name such as "Träreglar med isolering", and its volume is the whole layer's. A resource of the climate database chosen for it
 * is one of the two, so the whole volume counted as sawn timber is several times too much. Which layers they are is told by the
 * name; how much of the volume the resource is, is for the person to say (`share`, kept beside the choices of resource under a
 * key of its own) and is never made up here. What the rest is can be said too (`restOf`, P-2199), and is then counted by itself.
 * No DOM, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-composite', [], () => {
    const PREFIX = 'andel:'; const REST = 'rest:';
    const INSULATION = '(?:isoler|insulat|isolasjon|eriste|eristy|einangr|mineral\\s?(?:ull|wool)|glasull|glass\\s?wool|stenull|stone\\s?wool|rock\\s?wool|cellulosa|cellulose)';
    const MEMBER = '(?:regl|regel|stud(?:s|(?!\\p{L}))|joist|rafter|truss|takstol|balk|läkt|batten|stolp|stend|spær|sperre|ranka)';
    /** Members with insulation, insulation between members, or members by their spacing (cc 600, s600). */
    const FORMS = [
      new RegExp(`(?<!\\p{L})(?:med|with|och|and|og|samt|i|in)\\s+(?:\\p{L}+\\s+)?${INSULATION}`, 'iu'),
      new RegExp(`${INSULATION}\\p{L}*\\s+(?:mellan|between|mellom|mellem|i|in|med|with|och|and|og)\\s+(?:\\p{L}+\\s+)?\\p{L}*${MEMBER}`, 'iu'),
      new RegExp(`${MEMBER}\\p{L}*.*?(?<!\\p{L})(?:c\\/?c|s)\\s?-?(?:300|400|450|600|1200)(?!\\d)`, 'iu'),
      new RegExp(`${MEMBER}\\p{L}*\\s*[+/&]\\s*\\p{L}*${INSULATION}`, 'iu'),
    ];
    /** Whether a material's name says that it is a layer of several materials. @param {any} name @returns {boolean} */
    const named = (name) => FORMS.some((re) => re.test(String(name || '')));
    /** Where the share of a material is kept among the choices. @param {string} key the material's */
    const keyOf = (key) => PREFIX + key;
    /** The share the person gave, above 0 and at most 1, or null. @param {Record<string, string>|null|undefined} choices @param {string} key @returns {number|null} */
    function shareOf(choices, key) {
      const text = choices && Object.prototype.hasOwnProperty.call(choices, PREFIX + key) ? choices[PREFIX + key] : '';
      const n = Number(text); return text !== '' && n > 0 && n <= 1 ? n : null;
    }
    /** Where the resource of the rest of a layer is kept among the choices, which is the key of the rest's own posts. @param {string} key the material's */
    const restKeyOf = (key) => REST + key;
    /** The resource chosen for the rest, or ''. @param {Record<string, string>|null|undefined} choices @param {string} key */
    const restOf = (choices, key) => (choices && Object.prototype.hasOwnProperty.call(choices, REST + key) ? String(choices[REST + key]) : '');
    /**
     * The posts with each layer that has a share as the resource's `part`, and after it the rest as a post of its own (`rest`) when
     * the person has said what that is. @param {any[]} posts @param {Record<string, string>|null|undefined} choices @param {(label: string) => string} named the rest's label
     */
    const divide = (posts, choices, named) => posts.flatMap((p) => {
      const part = shareOf(choices, p.key); if (part === null) return [p];
      const main = Object.assign({}, p, { part }); if (!restOf(choices, p.key) || part >= 1 || typeof p.volume !== 'number') return [main];
      return [main, Object.assign({}, p, { key: restKeyOf(p.key), label: named(p.label), name: '', materialCategory: null, volume: p.volume * (1 - part), area: null, mass: null, rest: true })];
    });
    /** The rows without a rest that is counted already: the element's own EPD, per area or piece, holds the whole layer. @param {any[]} rows as compute makes them of `divide`'s posts */
    const once = (rows) => rows.filter((r, i) => { const m = r.rest ? rows[i - 1] : null; return !(m && m.specific && !m.specific.whole && m.epd && m.epd.from === 'model' && !['kg', 'm3'].includes(m.epd.unitId)); });
    const TIMES = 'antal:';
    /** Where the count of a material is kept among the choices, for a resource whose value is per something else than the piece (a storey, a kW; P-2240). @param {string} key the material's */
    const timesKeyOf = (key) => TIMES + key;
    /** How many storeys, kW or kWh the person says that each piece has, or null. @param {Record<string, string>|null|undefined} choices @param {string} key @returns {number|null} */
    function timesOf(choices, key) { const n = Number(choices && Object.prototype.hasOwnProperty.call(choices, TIMES + key) ? choices[TIMES + key] : 0); return n > 0 && Number.isFinite(n) ? n : null; }
    /** All the keys that the choices of one material are kept under. @param {string} key the material's */
    const keysOf = (key) => [key, keyOf(key), restKeyOf(key), timesKeyOf(key), timesKeyOf(restKeyOf(key))];
    /** What the person wrote in per cent as a share, null for an empty field, NaN for what is no share. @param {any} text @returns {number|null} */
    function read(text) {
      const s = String(text === null || text === undefined ? '' : text).replace(/[\s\u00a0%]/g, '').replace(',', '.'); if (!s) return null;
      const n = Number(s) / 100; return n > 0 && n <= 1 ? n : NaN;
    }
    return { named, keyOf, shareOf, restKeyOf, restOf, timesKeyOf, timesOf, keysOf, divide, once, read };
  });
})();
