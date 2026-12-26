// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A cost calculation or a price list from a spreadsheet (P-955): CSV, Excel or OpenDocument read into items in order and nesting. The
 * heading is looked for among the first rows and the columns are known by their names, as calculation programs and people write them;
 * the app's own table of a cost schedule (Som tabell) is read back the same. An item is a part of the one a level, a column or its code
 * (1.2 under 1) names; without any of these a row with a name and no numbers is the heading of those after it. Rows of sums are left
 * out: IFC counts them. Nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/cost-files', [], () => {
    const LIMITS = { bytes: 50 * 1024 * 1024, items: 10000, text: 200, top: 30 };
    const ACCEPT = '.csv,.tsv,.txt,.xlsx,.xlsm,.xls,.ods';
    const err = (key, params) => new Error(D.t('costfile.err.' + key, params));
    /**
     * @typedef {{code: string, name: string, guid: string, category: string, parent: number|null, quantity: number|null, unit: string|null, unitText: string, rate: number|null, total: number|null, row: number}} FileItem
     *   parent: a place in the list; unit: as the operations write it, '' without one, null for one they do not have; row: its row in the sheet
     * @typedef {{name: string, sheet: string, currency: string, items: FileItem[], sums: number, columns: Record<string, string>, unread: number[]}} CostFile sums: how many rows of sums were left out; unread: the rows with a quantity, a price or a sum that is no number
     */
    // eslint-disable-next-line no-control-regex
    const clean = (v) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim().slice(0, LIMITS.text).trim();
    /** What a column may be called, the likeliest first: in Swedish, English, German, Danish and Norwegian. */
    const NAMES = {
      guid: ['globalid', 'guid', 'ifcguid'],
      code: ['beteckning', 'identification', 'kod', 'code', 'post nr', 'postnr', 'postnummer', 'item no', 'nr', 'no', 'pos', 'position', 'littera', 'id', 'oz', 'ordnungszahl', 'positionsnummer', 'pos nr', 'kennung', 'kennzeichen', 'post'],
      name: ['namn', 'name', 'benämning', 'postnamn', 'item', 'text', 'beskrivning', 'description', 'aktivitet', 'activity', 'navn', 'betegnelse', 'beskrivelse', 'byggdel', 'resurs', 'bezeichnung', 'kurztext', 'leistung', 'beschreibung', 'bauteil', 'langtext', 'post'],
      quantity: ['mangd', 'mängd', 'quantity', 'qty', 'antal', 'mängder', 'mengde', 'mængde', 'menge', 'anzahl', 'stückzahl'],
      unit: ['enhet', 'unit', 'enh', 'sort', 'enhed', 'uom', 'einheit', 'mengeneinheit', 'me', 'eh'],
      rate: ['a pris', 'apris', 'a priser', 'enhetspris', 'pris/enhet', 'pris per enhet', 'unit price', 'unit rate', 'unit cost', 'rate', 'pris', 'price', 'enhedspris', 'einheitspreis', 'ep', 'preis je einheit', 'preis pro einheit', 'preis/einheit', 'preis'],
      total: ['summa', 'belopp', 'total', 'totalt', 'sum', 'kostnad', 'cost', 'amount', 'total cost', 'beløb', 'beløp', 'gesamtpreis', 'gp', 'gesamtbetrag', 'gesamtkosten', 'gesamt', 'betrag', 'summe', 'kosten'],
      level: ['niva', 'nivå', 'level', 'niveau', 'ebene', 'stufe'], parent: ['del av', 'parent', 'överordnad', 'del af', 'teil von', 'übergeordnet'], category: ['kostnadsslag', 'kategori', 'category', 'slag', 'kostenart', 'kategorie', 'kostengruppe'], currency: ['valuta', 'currency', 'währung'],
    };
    /** Units as they are written, as the operations write them. */
    const UNITS = { m: 'm', lm: 'm', lpm: 'm', löpm: 'm', löpmeter: 'm', meter: 'm', m2: 'm2', 'm²': 'm2', kvm: 'm2', 'm^2': 'm2', m3: 'm3', 'm³': 'm3', kbm: 'm3', 'm^3': 'm3', kg: 'kg', t: 't', ton: 't', tonne: 't', h: 'h', tim: 'h', timme: 'h', timmar: 'h', hour: 'h', hours: 'h',
      time: 'h', timer: 'h', d: 'd', dag: 'd', dagar: 'd', day: 'd', days: 'd', st: 'pcs', styck: 'pcs', stk: 'pcs', pcs: 'pcs', pc: 'pcs', ea: 'pcs', each: 'pcs', no: 'pcs',
      lfm: 'm', lfdm: 'm', 'lfd m': 'm', 'lfd. m': 'm', 'lfd.m': 'm', qm: 'm2', cbm: 'm3', tonnen: 't', std: 'h', stunde: 'h', stunden: 'h', tag: 'd', tage: 'd', stück: 'pcs', stck: 'pcs' };
    /** A heading without its case, accents on a, dots, what stands in brackets and the money it is in. */
    const heading = (v) => String(v === null || v === undefined ? '' : v).toLowerCase().replace(/[([].*?[)\]]/g, ' ').replace(/[àá]/g, 'a').replace(/[_\-.:\s]+/g, ' ').trim().replace(/(\S) (?:in )?(?:eur|euro|€)$/, '$1');
    /** Which column is which. @param {any[]} row @returns {Record<string, number>} */
    function columnsOf(row) {
      const names = row.map(heading); const out = /** @type {Record<string, number>} */ ({});
      for (const [key, list] of Object.entries(NAMES)) for (const n of list) { const i = names.findIndex((x, at) => x === heading(n) && !Object.values(out).includes(at)); if (i >= 0) { out[key] = i; break; } }
      // A single column of a name such as Post is the name.
      if (out.name === undefined && out.code !== undefined) { out.name = out.code; delete out.code; }
      return out;
    }
    const usable = (c) => c.name !== undefined && (c.rate !== undefined || c.quantity !== undefined || c.total !== undefined);
    /** A number written with a comma for its decimals, and one that its points may divide in thousands. */
    const COMMA = /^[^,]*\d,\d{1,2}(?!\d)[^,]*$/; const THOUSANDS = /^-?[1-9]\d{0,2}\.\d{3}$/;
    /** A number of a cell: 1 234,50, 1.234,50, 1,234.50 or 1234.5, with or without a currency; null for anything else. @param {any} v @param {boolean} [commas] whether the sheet writes decimals with a comma, so that 1.234 is a thousand and more @returns {number|null} */
    function numberOf(v, commas = false) {
      if (typeof v === 'number') return Number.isFinite(v) ? v : null;
      let s = String(v === null || v === undefined ? '' : v).replace(/[\s\u00a0\u202f']/g, '').replace(/−/g, '-').replace(/^(?:sek|nok|dkk|eur|kr|€|\$|£)|(?:sek|nok|dkk|eur|kr\.?|:-|€|\$|£)$/gi, '');
      if (!/^-?[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
      const comma = s.lastIndexOf(','); const dot = s.lastIndexOf('.');
      if (comma >= 0 && dot >= 0) s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
      else if (comma >= 0) s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.');
      else if (s.split('.').length > 2 || (commas && THOUSANDS.test(s))) s = s.replace(/\./g, '');
      const n = Number(s); return Number.isFinite(n) ? n : null;
    }
    const unitOf = (text) => { const u = clean(text).toLowerCase().replace(/\.$/, ''); return !u ? '' : Object.prototype.hasOwnProperty.call(UNITS, u) ? UNITS[u] : null; };
    const SUM = /^(?:del|slut)?(?:summa|total(?:t|en|summa)?|sum|subtotal|grand total|(?:zwischen|teil|gesamt|end|netto|brutto)?summe|gesamt(?:betrag|kosten|preis)?|übertrag)(?![\p{L}\d])/iu;

    /** A sheet's rows as items. @param {any[][]} rows @param {string} name @param {string} [sheet] @returns {CostFile|null} null when it has no heading of a calculation */
    function readRows(rows, name, sheet = '') {
      let at = -1; let c = /** @type {Record<string, number>} */ ({});
      for (let i = 0; i < Math.min(rows.length, LIMITS.top); i++) { const got = columnsOf(rows[i] || []); if (usable(got) && Object.keys(got).length > Object.keys(c).length) { at = i; c = got; } }
      if (at < 0) return null;
      if (rows.length - at - 1 > LIMITS.items) throw err('items', { n: LIMITS.items });
      const cell = (r, key) => (c[key] === undefined ? null : r[c[key]]); 
      const commas = rows.slice(at + 1).some((r) => ['quantity', 'rate', 'total'].some((key) => typeof cell(r, key) === 'string' && COMMA.test(cell(r, key))));
      const num = (r, key) => numberOf(cell(r, key), commas);
      const odd = (/** @type {any} */ r) => ['quantity', 'rate', 'total'].some((key) => /[^\s.–—-]/.test(clean(cell(r, key))) && num(r, key) === null);
      const out = { name, sheet, currency: '', items: /** @type {FileItem[]} */ ([]), sums: 0, unread: /** @type {number[]} */ ([]), columns: Object.fromEntries(Object.entries(c).map(([key, i]) => [key, clean(rows[at][i])])) };
      const levels = /** @type {Array<{level: number, i: number}>} */ ([]); const codes = new Map(); let nested = false;
      rows.slice(at + 1).forEach((r, n) => {
        const code = clean(cell(r, 'code')); const name_ = clean(cell(r, 'name')) || code;
        if (!name_) return;
        if (!code && SUM.test(name_)) { out.sums++; return; }
        if (odd(r)) out.unread.push(at + n + 2);
        const i = out.items.length; const level = num(r, 'level'); let parent = /** @type {number|null} */ (null); const over = clean(cell(r, 'parent'));
        if (level !== null) { while (levels.length && levels[levels.length - 1].level >= level) levels.pop(); if (levels.length) parent = levels[levels.length - 1].i; levels.push({ level, i }); } else if (over && codes.has(over)) parent = codes.get(over);
        else if (code) for (let x = code; parent === null && /[.\-/]/.test(x);) { x = x.replace(/[.\-/][^.\-/]*$/, ''); if (codes.has(x)) parent = codes.get(x); }
        if (parent !== null) nested = true;
        if (code && !codes.has(code)) codes.set(code, i);
        const unitText = clean(cell(r, 'unit')); const money = clean(cell(r, 'currency')).toUpperCase(); if (!out.currency && /^[A-Z]{3}$/.test(money)) out.currency = money;
        out.items.push({ code, name: name_, guid: clean(cell(r, 'guid')), category: clean(cell(r, 'category')), parent, quantity: num(r, 'quantity'), unit: unitOf(unitText), unitText, rate: num(r, 'rate'), total: num(r, 'total'), row: at + n + 2 });
      });
      // Without levels: a row with no numbers heads those after it.
      if (!nested && c.level === undefined) { let head = /** @type {number|null} */ (null); out.items.forEach((k, i) => { if (k.quantity === null && k.rate === null && k.total === null && !k.unitText) head = i; else k.parent = head; }); }
      return out;
    }
    /** @param {File} file @returns {Promise<CostFile>} */
    async function read(file) {
      const name = clean(String(file.name || '').replace(/\.[^.]+$/, ''));
      if (file.size > LIMITS.bytes) throw err('size', { n: Math.round(LIMITS.bytes / 1048576) });
      let got = /** @type {CostFile|null} */ (null);
      if (/\.(xlsx|xlsm|xls|ods)$/i.test(file.name)) {
        const excel = D.require('io/importers/excel');
        // The first sheet with a calculation: the front page often comes before it.
        for (const sheet of (await excel.preview(file, { previewRows: 1 })).sheets.slice(0, 50)) { const found = readRows((await excel.parse(file, { sheet, header: false })).rows, name, sheet); if (found && found.items.length) { got = found; break; } got = got || found; }
      } else got = readRows((await D.require('io/importers/csv').parse(file, { header: false })).rows, name);
      if (!got) throw err('columns');
      if (!got.items.length) throw err('empty');
      return got;
    }
    return { LIMITS, ACCEPT, read, readRows, columnsOf, numberOf, unitOf };
  });
})();
