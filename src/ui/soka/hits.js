// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** What a row found by a search is called and where it opens, for the mode Söka and the command palette (B-439). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/soka/hits', ['ui/base', 'analysis/search', 'data/kinds', 'platform/tier', 'data/column-names', 'ui/table'], (base, search, kinds, tier, colNames, table) => {
    const { t, i18n } = base;
    /** Columns that hold what a row is called, the likeliest first. */
    const NAMES = ['namn', 'name', 'titel', 'title', 'rubrik', 'beteckning', 'text', 'typnamn'];
    /** Columns that number or code a row, the next likeliest to tell it from the others. */
    const NUMBERS = /^(nr|no|kod|code)$|(nummer|number|_nr)$|^(rum|room|raum)/;
    /** Letters shown on each side of the word found. */
    const ROUND = 40;
    const flat = (/** @type {any} */ v) => String(v).replace(/\s+/g, ' ').trim();
    const clip = (/** @type {string} */ s, /** @type {number} */ n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

    /**
     * Where a hit lives: a page, a picture, a node, a building element, a place on a map, or a row in the table. The map view
     * belongs to BIM och GIS (platform/tier); below it a place is its row.
     * @param {any} ds @param {{columns: any[], row: any[]}} found the row with its rowid first
     */
    function targetOf(ds, found) {
      const value = (/** @type {string} */ name) => { const i = found.columns.findIndex((c) => c.name === name); return i < 0 ? undefined : found.row[i + 1]; };
      const rowid = found.row[0]; const own = kinds.shown(ds) ? kinds.of(ds).hit : null;
      if (own) return own(value, ds.id);
      // The map only where the tier shows Bearbeta's map; below it the hit opens its row in the table.
      if (tier.shows('view:map') && D.require('viz/leaflet').mapDefault(found.columns)) return { label: 'soka.open.map', icon: 'map', store: { openMapRow: { datasetId: ds.id, rowid } } };
      return { label: 'soka.open.row', icon: 'table', store: { openRow: { datasetId: ds.id, rowid } } };
    }
    /** Opens it. @param {{store: any, shell: any}} ctx @param {any} ds @param {{columns: any[], row: any[]}} found @param {string} text what the hit answered, not what the field holds since */
    function open(ctx, ds, found, text) {
      const to = /** @type {any} */ (targetOf(ds, found).store);
      // A document opens at the paragraph found, with the words looked for marked (P-1207).
      if (to.openDocument) Object.assign(to.openDocument, { rowid: found.row[0], find: search.words(text) });
      return D.require('data/open-in').open(ctx, ds.id, to);
    }
    /**
     * A hit in two lines: what the row is called, and below it the column the words stand in, one or two more values that tell the row
     * from others like it (its name or number first), and the row's number.
     * @param {any} ds @param {{columns: any[], row: any[]}} found @param {string} text @returns {{label: string, hint: string}}
     */
    function describe(ds, found, text) {
      const words = search.words(text).flatMap((w) => (/^[-+]?\d+,\d+$/.test(w) ? [w, w.replace(',', '.')] : [w.toLowerCase()])); // a number is kept with a point (analysis/search)
      const { columns, row } = found;
      const readable = (/** @type {number} */ i) => row[i + 1] !== null && row[i + 1] !== undefined && flat(row[i + 1]) !== '' && !/^\s*[[{]/.test(String(row[i + 1]));
      const all = columns.map((_c, i) => i).filter(readable);
      const at = all.find((i) => words.some((w) => flat(row[i + 1]).toLowerCase().includes(w)));
      /** A number as the table shows it, any other value on one line. */
      const shownAs = (/** @type {number} */ i) => flat(table.formatCell(row[i + 1], columns[i].type || 'text', { key: columns[i].name })); const numeric = (/** @type {number} */ i) => ['number', 'integer'].includes(columns[i].type);
      const names = NAMES.map((n) => columns.findIndex((c) => String(c.name).toLowerCase() === n)).filter((i) => i >= 0 && all.includes(i));
      const called = names.length ? names[0] : at !== undefined ? at : all.length ? all[0] : -1;
      const line = t('soka.hit.row', { n: i18n.formatNumber(row[0]) });
      /** What one or two of the others say, a value already shown left out. @param {number[]} shown */
      const telling = (shown) => {
        const nameAt = (/** @type {number} */ i) => String(columns[i].name).toLowerCase(); const said = shown.map((i) => flat(row[i + 1]));
        const rank = (/** @type {number} */ i) => (names.includes(i) ? 0 : NUMBERS.test(nameAt(i)) ? 1 : nameAt(i) === 'id' ? 2 : nameAt(i) === 'guid' ? 4 : 3); const out = /** @type {string[]} */ ([]);
        for (const i of all.filter((x) => !shown.includes(x)).sort((a, b) => rank(a) - rank(b) || a - b)) { const v = flat(row[i + 1]); if (said.includes(v)) continue; said.push(v); out.push(`${colNames.labelOf(columns[i], ds)}: ${clip(shownAs(i), ROUND)}`); if (out.length === 2) break; }
        return out;
      };
      const around = (/** @type {number} */ i) => { if (numeric(i)) return shownAs(i); const s = flat(row[i + 1]); const from = Math.max(0, Math.min(...words.map((w) => s.toLowerCase().indexOf(w)).filter((n) => n >= 0)) - ROUND); return (from ? '…' : '') + clip(s.slice(from), 2 * ROUND); };
      if (called < 0) return { label: line, hint: '' };
      const where = at === undefined ? [] : [colNames.labelOf(columns[at], ds) + (at === called ? '' : ': ' + around(at))];
      return { label: clip(called === at ? around(called) : shownAs(called), 100), hint: where.concat(telling(at === undefined ? [called] : [called, at]), line).join(' · ') };
    }
    return { targetOf, open, describe };
  });
})();
