// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The person's own rules for Möbelkontroll (P-429): the free depth in front of a kind of furniture or fitting, told by a word in its name
 * or its type's, by its IFC class or by its PredefinedType. The first rule that fits holds; what no rule fits takes the general depth, and
 * the depth 0 asks for no free space. Kept in this browser for every model, never in the file. The app has no rules of its own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/furniture-rules', ['platform/storage/idb'], (idb) => {
    const SETTING = 'furniture.rules';
    const MOST = 40; const LONGEST = 80;
    const plain = (s) => String(s ?? '').trim().toLowerCase();
    /** A depth in metres to the centimetre within bounds, or null. @param {any} v @param {number} least */
    const depth = (v, least) => { const n = v === '' || v === null || v === undefined ? NaN : Number(v); return Number.isFinite(n) ? Math.round(Math.min(5, Math.max(least, n)) * 100) / 100 : null; };
    /** What is kept, with all that is no rule left out. @param {any} raw @returns {{front: number|null, pass: number|null, rules: Array<{what: string, front: number}>}} */
    function clean(raw) {
      const o = raw && typeof raw === 'object' ? raw : {};
      const rules = (Array.isArray(o.rules) ? o.rules : []).map((r) => ({ what: String((r && r.what) ?? '').trim().slice(0, LONGEST), front: depth(r && r.front, 0) }));
      return { front: depth(o.front, 0.2), pass: depth(o.pass, 0.2), rules: /** @type {any} */ (rules.filter((r) => r.what && r.front !== null).slice(0, MOST)) };
    }
    /**
     * The first rule that fits a piece, or null. @param {Array<{what: string, front: number}>} rules
     * @param {{typ: string, kind?: string, names: any[]}} piece kind: its PredefinedType; names: its name, its type's and its ObjectType
     */
    function of(rules, piece) {
      const whole = [plain(piece.typ), plain(piece.kind)].filter(Boolean); const names = piece.names.map(plain).filter(Boolean);
      return (rules || []).find((r) => { const w = plain(r.what); return whole.includes(w) || names.some((n) => n.includes(w)); }) || null;
    }
    async function read() { return clean(await idb.getSetting(SETTING, null)); }
    /** @param {any} value @returns {Promise<any>} what was kept */
    async function write(value) {
      const kept = clean(value);
      if (kept.front === null && kept.pass === null && !kept.rules.length) await idb.deleteSetting(SETTING); else await idb.setSetting(SETTING, kept);
      return kept;
    }
    return { SETTING, MOST, clean, of, read, write };
  });
})();
