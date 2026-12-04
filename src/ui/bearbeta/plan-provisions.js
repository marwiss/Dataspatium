// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The section *Planbestämmelser* of a detailed plan in the inspector (PLAN 19, UL-85), as the list of provisions on a paper plan
 * map after BFS 2020:6: the standard sentences; Gränslinjer with only the boundaries the plan has, drawn by the map's own functions
 * (viz/plan-symbols); Användning av allmän plats, av kvartersmark and av vattenområde as coloured squares with the designation;
 * Egenskapsbestämmelser för allmän plats, kvartersmark and vattenområde under their categories in italics, with the designations'
 * indices below the line, prickmark, korsmark and ringmark as patterns and the symbols of height and exit; Administrativa
 * bestämmelser and Genomförandetid last. Every heading and every category folds in and out (dm-collapsible), remembered in the
 * browser. A provision shown once stands for all its areas; choosing it chooses them on the map. A provision without a
 * designation has none here either (never a dash). A property provision linked to only some of a use area's uses says which
 * (BFS 2020:6 2.5: "gäller B").
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-provisions', ['ui/base', 'ui/collapsible', 'data/plan', 'data/plan-geometry', 'viz/plan-symbols', 'data/geo'], (base, collapsible, plan, pg, symbols, geo) => {
    const { h, t, i18n } = base;
    /** The browser setting the folds are kept under. */
    const MEMORY = 'plan.provisions';
    const FORMS = ['allman', 'kvarter', 'vatten'];
    const str = (v) => (v === null || v === undefined ? '' : String(v));

    /** The use form of a row (BFS 2020:6: allmän plats, kvartersmark, vattenområde): data/plan-geometry's, shared with the check of a building. */
    const formOf = pg.formOf;
    /** The boundaries a plan has (data/plan-geometry), its rows projected to SWEREF 99 TM when the map has not told them. */
    function lineTypesOf(rows) {
      const { areas } = pg.featuresOf(rows, (p) => geo.wgs84ToSweref(p[0], p[1]));
      return pg.boundaries(areas).types;
    }
    /** One entry per provision (designation and wording), with all its rows. */
    function distinct(rows) {
      const out = new Map();
      for (const r of rows) {
        const k = str(r.beteckning).trim() + '\u0000' + str(r.formulering).trim();
        if (!out.has(k)) out.set(k, { row: r, rows: [] });
        out.get(k).rows.push(r);
      }
      return Array.from(out.values()).sort((a, b) => str(a.row.beteckning).localeCompare(str(b.row.beteckning), 'sv', { numeric: true }) || str(a.row.formulering).localeCompare(str(b.row.formulering), 'sv'));
    }

    /**
     * The section for a plan.
     * @param {{rows: any[], info?: any, lineTypes?: string[]|null, entryOf?: (row: any) => any, pick?: (rows: any[]) => void}} o
     *   lineTypes the boundaries the map drew (else computed here), entryOf the catalogue's entry of a row (its symbol), pick
     *   chooses the areas of a provision on the map
     * @returns {HTMLElement}
     */
    function create(o) {
      const rows = (o.rows || []).filter((r) => r.objekttyp && r.objekttyp !== 'planomrade');
      const info = o.info || {};
      const entryOf = o.entryOf || (() => null);
      const types = o.lineTypes || lineTypesOf(o.rows || []);
      const fold = (id, heading, level, children, count) => collapsible.create({ heading, level, memory: MEMORY, fold: id, count: count === undefined ? null : count, attrs: { 'data-plan-provisions-part': id } }, children);
      /** A provision's line: its swatch, its wording, and the way to its areas on the map. */
      const line = (swatch, text, entry, extra) => h('button', { type: 'button', class: 'dm-plan-provision', title: entry && entry.rows.length > 1 ? t('plan.provisions.areas', { n: entry.rows.length }) : t('plan.provisions.show'), 'data-plan-provision': entry ? str(entry.row.objektid) : null,
        onclick: entry && o.pick ? () => o.pick(entry.rows) : null },
        h('span', { class: 'dm-plan-provision-swatch' }, swatch), h('span', { class: 'dm-plan-provision-text' }, h('span', { text }), extra || null));
      const parts = [];
      // The standard sentences (BFS 2020:6), the last only when some provision holds where there is no designation.
      const unmarked = rows.some((r) => !str(r.beteckning).trim() && r.objekttyp !== 'anvandning' && !pg.patternOf(r, entryOf(r)) && !pg.lineSymbolOf(r, entryOf(r)));
      parts.push(h('p', { class: 'dm-help dm-small', 'data-plan-provisions-lead': '' }, t('plan.provisions.lead'), unmarked ? ' ' + t('plan.provisions.lead.all') : ''));
      // Gränslinjer: the line types the plan has, highest first.
      const lineTypes = symbols.LINE_TYPES.filter((d) => types.includes(d.id));
      if (lineTypes.length) parts.push(fold('lines', t('plan.provisions.lines'), 1, lineTypes.map((d) => line(symbols.lineSwatch(d.id), t(d.labelKey), null))));
      // Användning av allmän plats, kvartersmark, vattenområde.
      const uses = rows.filter((r) => r.objekttyp === 'anvandning');
      for (const form of FORMS) {
        const list = distinct(uses.filter((r) => formOf(r) === form));
        if (!list.length) continue;
        parts.push(fold('use.' + form, t('plan.provisions.use.' + form), 1, list.map((e) => line(symbols.useSwatch(plan.fillOf(e.row), pg.subscript(e.row.beteckning)), str(e.row.formulering) || str(e.row.beteckning), e, e.row.huvudmannaskap ? h('span', { class: 'dm-faint', text: ' ' + e.row.huvudmannaskap }) : null))));
      }
      // Egenskapsbestämmelser för allmän plats, kvartersmark, vattenområde, by category.
      const props = rows.filter((r) => r.objekttyp === 'egenskap');
      for (const form of FORMS) {
        const mine = props.filter((r) => formOf(r) === form);
        if (!mine.length) continue;
        parts.push(fold('prop.' + form, t('plan.provisions.prop.' + form), 1, categories('prop.' + form, mine)));
      }
      // Administrativa bestämmelser, then Genomförandetid last.
      const admin = rows.filter((r) => r.objekttyp === 'administrativ' || r.objekttyp === 'overgang');
      const isTime = (r) => /genomförandetid/i.test(str(r.kategori) + ' ' + str(r.underkategori));
      const otherAdmin = admin.filter((r) => !isTime(r));
      if (otherAdmin.length) parts.push(fold('admin', t('plan.provisions.admin'), 1, categories('admin', otherAdmin)));
      const time = admin.filter(isTime);
      if (time.length || info.genomforandetid) {
        const items = distinct(time).map((e) => line(swatchOf(e.row), str(e.row.formulering), e));
        if (!time.length) items.push(h('p', { class: 'dm-small', text: str(info.genomforandetid) }));
        parts.push(fold('time', t('plan.provisions.time'), 1, items));
      }
      const other = rows.filter((r) => !['anvandning', 'egenskap', 'administrativ', 'overgang'].includes(r.objekttyp));
      if (other.length) parts.push(fold('other', t('plan.type.annan'), 1, distinct(other).map((e) => line(swatchOf(e.row), str(e.row.formulering) || str(e.row.beteckning), e))));
      const el = collapsible.create({ heading: t('plan.provisions'), memory: MEMORY, fold: 'section', attrs: { 'data-plan-provisions': String(rows.length) } }, parts);
      return el;

      /** A provision's swatch: its pattern, symbol or designation (with its height in a romb), or nothing. */
      function swatchOf(row) {
        const entry = entryOf(row);
        const pattern = pg.patternOf(row, entry);
        if (pattern) return symbols.patternSwatch(pattern);
        const sym = pg.lineSymbolOf(row, entry);
        if (sym) return symbols.symbolSwatch(sym, pg.heightOf(row) || undefined);
        const code = pg.subscript(row.beteckning);
        const height = pg.heightOf(row);
        if (code || height) return symbols.blockSwatch(Object.assign(code ? { rows: [code] } : {}, height ? { height } : {}));
        return null;
      }
      /**
       * A provision's value as text: a number in the user's form, other text as it stands, and nothing for an empty value or a list or
       * object the file keeps as JSON (which once showed as NaN). @param {any} row
       */
      function valueText(row) {
        const raw = str(row.varde).trim();
        if (!raw || /^[[{]/.test(raw)) return '';
        const n = Number(raw.replace(',', '.'));
        return Number.isFinite(n) ? i18n.formatNumber(n) : raw;
      }
      /**
       * A property provision that applies to only some of a use area's uses (BFS 2020:6 2.5), said after it: "(gäller B)".
       * @param {{rows: any[]}} e
       */
      function partText(e) {
        const part = Array.from(new Set(e.rows.flatMap((r) => pg.partOf(o.rows || [], r))));
        if (!part.length) return null;
        const uses = part.map((u) => pg.subscript(u.beteckning) || str(u.formulering)).join(', ');
        return h('span', { class: 'dm-faint', 'data-plan-provision-part': uses, text: ` (${t('plan.dp.applies.part', { uses })})` });
      }
      /** A list's provisions under their categories (in italics), each category folding on its own. */
      function categories(prefix, list) {
        const byCat = new Map();
        for (const r of list) { const k = str(r.kategori).trim() || t('plan.provisions.uncategorised'); if (!byCat.has(k)) byCat.set(k, []); byCat.get(k).push(r); }
        return Array.from(byCat.entries()).map(([cat, rs]) => fold(prefix + ':' + cat, cat, 2, distinct(rs).map((e) => {
          const value = valueText(e.row) ? h('span', { class: 'dm-faint', text: ` ${valueText(e.row)}${e.row.enhet ? ' ' + e.row.enhet : ''}` }) : null;
          const part = partText(e);
          const extra = /\d/.test(str(e.row.formulering)) ? null : value;
          return line(swatchOf(e.row), str(e.row.formulering) || str(e.row.beteckning), e, extra && part ? h('span', null, extra, part) : extra || part);
        })));
      }
    }
    return { create, formOf, lineTypesOf, MEMORY };
  });
})();
