// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The *Wohnfläche* of a model by Germany's Wohnflächenverordnung (WoFlV §§ 2–4, P-2737), room by room, from what analysis/area-measure
 * measures between the walls. What a room is, is read from its name, as the model seldom says more; where the name leaves it open the
 * area is a span, never a guess:
 * - § 4: full from 2 m clear height, half from 1 m to 2 m, nothing under it;
 * - § 4 nos. 3 and 4: a Wintergarten or a swimming pool that cannot be heated by half; a balcony, loggia, roof garden or terrace by a
 *   quarter as a rule and never by more than half;
 * - § 2 (3): cellars, laundries, lofts, drying and heating rooms, garages and business rooms do not count; an Abstellraum counts only
 *   inside the dwelling, which its name does not say;
 * - § 3 (3), measured by analysis/area-core: left out are stairs, walls, columns and chimneys over 1.50 m and 0.1 m², door niches, other
 *   niches that do not reach the floor or are at most 0.13 m deep, and the hole a stair comes up through. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/living-area', [], () => {
    /** Metres of clear height from which the floor counts whole, and by half (§ 4 nos. 1 and 2). */
    const HEIGHTS = [2, 1];
    const word = (/** @type {string} */ list) => new RegExp('(' + list + ')', 'i');
    /** In order: the first that fits the room's names. `lo` and `hi`: the share that counts; `as`: the share counted where the act names one as the rule. */
    const KINDS = [
      { id: 'out', re: word('balkon|loggia|terrasse|dachgarten|freisitz|altan|uteplats|balcony|terrace|roof garden|patio'), lo: 0.25, hi: 0.5, as: 0.25 },
      { id: 'closed', re: word('wintergarten|schwimmbad|schwimmhalle|vinterträdgård|winter ?garden|conservatory|swimming|inglasad'), lo: 0.5, hi: 1 },
      { id: 'none', re: word('keller|waschküche|waschraum|trockenraum|trockenboden|dachboden|bodenraum|speicher|heizungsraum|heizraum|technikraum|hausanschluss|garage|carport|geschäftsraum|laden|treppenhaus|hausflur|källare|tvättstuga|pannrum|teknik|trapphus|cellar|basement|laundry|boiler|plant room|stairwell|(^|[^a-zäöüß])attic|loft storage'), lo: 0, hi: 0 },
      { id: 'store', re: word('abstell|vorratsraum|förråd|storage|store ?room'), lo: 0, hi: 1 },
      { id: 'room', re: word('wohn|schlaf|kind|küche|kochen|bad|dusch|speise|(^|[^a-z])wc|toilette|diele|flur|essen|esszimmer|zimmer|gäste|ankleide|arbeit|galerie|hauswirtschaft|(^|[^a-z])hwr|sovrum|kök|vardagsrum|allrum|matplats|toalett|hall|entré|klädkammare|bedroom|kitchen|living|dining|bathroom|toilet|wardrobe|(^|[^a-z])study'), lo: 1, hi: 1 },
    ];
    /** What a room is by its names. @param {{name?: string, longName?: string, external?: boolean, category?: string, temperature?: number|null}} r @returns {{id: string, lo: number, hi: number, as?: number}} */
    function kindOf(r) {
      const said = [r.longName, r.name].filter(Boolean).join(' '); const hit = KINDS.find((k) => k.re.test(said));
      if (r.external && (!hit || hit.id !== 'none')) return KINDS[0];
      if (!hit) return { id: r.category === 'BOA' ? 'room' : 'unknown', lo: r.category === 'BOA' ? 1 : 0, hi: 1 };
      // A temperature of its own says that the room is heated.
      if (hit.id === 'closed' && typeof r.temperature === 'number') return Object.assign({}, hit, r.temperature > 10 ? { lo: 1 } : { hi: 0.5 });
      return hit;
    }
    const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;

    /**
     * The rooms with what counts of them, and the sums per dwelling. @param {any[]} rooms area-measure's rooms, each with `bands`: {full, half, low, stair, post, niche, hole, whole} in m²
     * @returns {{rooms: any[], units: Array<{name: string, lo: number, hi: number}>, lo: number, hi: number, stairs: number, posts: number, niches: number, holes: number, open: number, missing: number}}
     */
    function reckon(rooms) {
      const list = []; let stairs = 0; let posts = 0; let niches = 0; let holes = 0; let missing = 0;
      for (const r of rooms) {
        const kind = kindOf(r); if (!r.bands) { if (kind.hi > 0) missing++; continue; }
        // What lies outside has no clear height to go by.
        const base = kind.id === 'out' ? r.bands.whole : r.bands.full + r.bands.half / 2; if (kind.hi > 0 && kind.id !== 'out') { stairs += r.bands.stair; posts += r.bands.post || 0; niches += r.bands.niche || 0; holes += r.bands.hole || 0; }
        const lo = r2((kind.as === undefined ? kind.lo : kind.as) * base); const hi = r2((kind.as === undefined ? kind.hi : kind.as) * base);
        list.push({ id: r.id, storey: r.storey, name: r.name, longName: r.longName, unit: r.unitName || '', kind: kind.id, full: r.bands.full, half: r.bands.half, low: r.bands.low, whole: r.bands.whole, lo, hi });
      }
      const units = new Map(); for (const r of list) { if (!r.unit) continue; const u = units.get(r.unit) || { name: r.unit, lo: 0, hi: 0 }; u.lo = r2(u.lo + r.lo); u.hi = r2(u.hi + r.hi); units.set(r.unit, u); }
      const sum = (/** @type {'lo'|'hi'} */ k) => r2(list.reduce((s, r) => s + r[k], 0));
      return { rooms: list, units: Array.from(units.values()).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), lo: sum('lo'), hi: sum('hi'), stairs: r2(stairs), posts: r2(posts), niches: r2(niches), holes: r2(holes), open: list.filter((r) => r.lo !== r.hi).length, missing };
    }

    /** The table: per room, then per dwelling and in all. @param {ReturnType<typeof reckon>} got @param {(key: string, p?: any) => string} t */
    function tableOf(got, t) {
      const col = (/** @type {string[]} */ [name, type]) => ({ name, type, label: t('livingarea.col.' + name) });
      const columns = [['vaning', 'text'], ['bostad', 'text'], ['rum', 'text'], ['bostadsyta_m2', 'number'], ['bostadsyta_hogst_m2', 'number'], ['slag', 'text'], ['hog_m2', 'number'], ['halv_m2', 'number'], ['lag_m2', 'number']].map(col);
      const rows = got.rooms.map((r) => [r.storey, r.unit, [r.name, r.longName].filter(Boolean).join(' '), r.lo, r.hi, t('livingarea.kind.' + r.kind), r.full, r.half, r.low]);
      if (got.rooms.length) { for (const u of got.units) rows.push(['', u.name, t('livingarea.unit'), u.lo, u.hi, '', null, null, null]); rows.push([t('areas.total'), '', '', got.lo, got.hi, '', null, null, null]); }
      return { columns, rows };
    }
    /** What the numbers rest on. @param {ReturnType<typeof reckon>} got @param {(key: string, p?: any) => string} t @param {(n: number) => string} num */
    function noteOf(got, t, num) {
      if (!got.rooms.length) return t('areas.none');
      return [t('livingarea.note'), got.open ? t('livingarea.open', { n: num(got.open) }) : '', got.stairs ? t('livingarea.stairs', { area: num(got.stairs) }) : '', ...[['posts', got.posts], ['niches', got.niches], ['holes', got.holes]].map(([k, v]) => (v ? t('livingarea.' + k, { area: num(/** @type {number} */ (v)) }) : '')), got.missing ? t('livingarea.missing', { n: num(got.missing) }) : '', t('livingarea.rest')].filter(Boolean).join(' ');
    }
    return { HEIGHTS, KINDS, kindOf, reckon, tableOf, noteOf };
  });
})();
