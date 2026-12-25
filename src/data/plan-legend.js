// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The list of provisions of a detailed plan as data (PLAN 19, B-123.1): the parts, headings, categories, swatches and texts that
 * the section *Planbestämmelser* in the inspector (ui/bearbeta/plan-provisions) shows as buttons and the plan sheet
 * (viz/plan-sheet) writes beside the map, so both say the same in the same order, after BFS 2020:6: the standard sentences;
 * Gränslinjer with the boundaries the plan has; Användning av allmän plats, kvartersmark and vattenområde with their colours and
 * designations; Egenskapsbestämmelser by form and category; Administrativa bestämmelser; Genomförandetid last. A swatch is a
 * description that viz/plan-symbols draws ({kind: line|use|pattern|symbol|block}); headings are i18n keys.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-legend', ['data/plan', 'data/plan-geometry', 'data/geo', 'ui/i18n'], (plan, pg, geo, i18n) => {
    const FORMS = ['allman', 'kvarter', 'vatten'];
    /** The line types of BFS 2020:6 3.1–3.4, highest first, with their names (as viz/plan-symbols' LINE_TYPES). */
    const LINES = ['plan', 'use', 'prop', 'sec', 'both'];
    const str = (v) => (v === null || v === undefined ? '' : String(v));

    /** Text for comparing: lower case, single spaces, no closing punctuation. */
    const plain = (v) => str(v).toLowerCase().replace(/\s+/g, ' ').replace(/[.;:,\s]+$/, '').trim();
    /** Whether a value says nothing the wording does not (a text value repeating it, as many plans keep it: "Körbar utfart"). */
    const inWording = (value, wording) => { const v = plain(value); return !!v && plain(wording).includes(v); };
    /** Whether a provision is about the plan's genomförandetid. @param {any} r */
    const isTime = (r) => /genomförandetid/i.test(str(r.kategori) + ' ' + str(r.underkategori));
    /**
     * The plan's genomförandetid (NS Detaljplan: a number of months; PBL 4 kap. 21 § allows 5 to 15 years): its length, the day it
     * starts (genomforandetidStartar when it is a date, else the day the plan gained legal force) and the day it ends, with the
     * sentence a plan map has (Boverket's catalogue: "Genomförandetiden är … år från den dag planen vinner laga kraft").
     * @param {any} info the plan's facts
     * @param {string} [today] YYYY-MM-DD
     * @returns {{months: number, years: number|null, start: string, end: string, over: boolean, text: string}|null}
     */
    function timeOf(info, today = i18n.formatDate()) {
      const months = Number(str(info && info.genomforandetid).replace(',', '.'));
      if (!Number.isFinite(months) || months <= 0) return null;
      const years = months % 12 === 0 ? months / 12 : null;
      const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(str(v)) ? str(v).slice(0, 10) : '');
      const own = day(info.genomforandetidStartar);
      const start = own || day(info.datumLagakraft);
      let end = '';
      if (start) {
        const [y, m, d] = start.split('-').map(Number);
        const e = new Date(Date.UTC(y, m - 1 + months, d));
        end = e.toISOString().slice(0, 10);
      }
      const length = years !== null ? i18n.t('plan.time.years', { n: years }) : i18n.t('plan.time.months', { n: months });
      const text = own ? i18n.t('plan.time.from', { length, start: own }) : i18n.t('plan.time.lagakraft', { length });
      return { months, years, start, end, over: !!end && end <= today, ahead: !!start && start > today, text };
    }
    /** The boundaries a plan has (data/plan-geometry), its rows projected to SWEREF 99 TM. @param {any[]} rows @returns {string[]} */
    function lineTypesOf(rows) {
      const { areas } = pg.featuresOf(rows, (p) => geo.wgs84ToSweref(p[0], p[1]));
      return pg.boundaries(areas).types;
    }
    /** One entry per provision (designation and wording), with all its rows. @param {any[]} rows */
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
     * The list of a plan.
     * @param {{rows: any[], info?: any, lineTypes?: string[]|null, entryOf?: (row: any) => any}} o lineTypes the boundaries the map
     *   drew (else computed here), entryOf the catalogue's entry of a row (its symbol)
     * @returns {{unmarked: boolean, parts: Array<{id: string, headingKey: string, subKey?: string, items?: any[], groups?: Array<{id: string, category: string, items: any[]}>, text?: string}>}}
     *   items: {swatch, text, note, value, part, rows, line?}; `line` a boundary's type; `note` the use's huvudmannaskap, `value` the value with its unit where the
     *   wording has no number, `part` the uses a property provision applies to when only some of an area's
     */
    function sections(o) {
      const all = o.rows || [];
      const rows = all.filter((r) => r.objekttyp && r.objekttyp !== 'planomrade');
      const info = o.info || {};
      const entryOf = o.entryOf || (() => null);
      const codes = pg.designations(all);
      const types = o.lineTypes || lineTypesOf(all);
      /** A provision's swatch: its pattern, symbol or designation (with its height in a romb), or null. */
      const swatchOf = (row) => {
        const entry = entryOf(row);
        const pattern = pg.patternOf(row, entry);
        if (pattern) return { kind: 'pattern', pattern };
        const symbol = pg.lineSymbolOf(row, entry);
        if (symbol) return { kind: 'symbol', symbol, height: pg.heightOf(row) || undefined };
        const code = codes.has(row) ? codes.get(row) : pg.subscript(row.beteckning);
        const height = pg.heightOf(row);
        if (code || height) return { kind: 'block', block: Object.assign(code ? { rows: [code] } : {}, height ? { height } : {}) };
        return null;
      };
      /** The uses a property provision applies to when only some of its area's (BFS 2020:6 2.5: "gäller B"), or ''. */
      const partOf = (e) => {
        const part = Array.from(new Set(e.rows.flatMap((r) => pg.partOf(all, r))));
        return part.map((u) => pg.subscript(u.beteckning) || plan.shownTemplate(u.formulering)).join(', ');
      };
      const item = (e, extra = {}) => Object.assign({ swatch: swatchOf(e.row), text: plan.shownTemplate(e.row.formulering) || str(e.row.beteckning), note: '', value: '', part: '', rows: e.rows }, extra);
      /** A list's provisions under their categories (in italics), the categories in alphabetical order. */
      const categories = (prefix, list) => {
        const byCat = new Map();
        for (const r of list) { const k = str(r.kategori).trim() || i18n.t('plan.provisions.uncategorised'); if (!byCat.has(k)) byCat.set(k, []); byCat.get(k).push(r); }
        return Array.from(byCat.entries()).sort((a, b) => a[0].localeCompare(b[0], 'sv')).map(([category, rs]) => ({ id: prefix + ':' + category, category, items: distinct(rs).map((e) => {
          const v = valueText(e.row);
          // The value only where the wording has no number and does not already say it.
          return item(e, { value: v && !/\d/.test(str(e.row.formulering)) && !inWording(v, e.row.formulering) ? `${v}${e.row.enhet ? ' ' + e.row.enhet : ''}` : '', part: partOf(e) });
        }) }));
      };
      const parts = [];
      // The standard sentences (BFS 2020:6), the last only when some provision holds where there is no designation.
      const unmarked = rows.some((r) => !str(r.beteckning).trim() && r.objekttyp !== 'anvandning' && !pg.patternOf(r, entryOf(r)) && !pg.lineSymbolOf(r, entryOf(r)));
      const lines = LINES.filter((id) => types.includes(id));
      if (lines.length) parts.push({ id: 'lines', headingKey: 'plan.provisions.lines', items: lines.map((id) => ({ swatch: { kind: 'line', id }, line: id, text: i18n.t('plan.line.' + id), note: '', value: '', part: '', rows: [] })) });
      const uses = rows.filter((r) => r.objekttyp === 'anvandning');
      for (const form of FORMS) {
        const list = distinct(uses.filter((r) => pg.formOf(r) === form));
        // One heading for the uses, Användning av mark och vatten, with the forms below it, as Boverket's plan maps have it.
        if (list.length) parts.push({ id: 'use.' + form, headingKey: 'plan.provisions.use', subKey: 'plan.provisions.use.' + form, items: list.map((e) => item(e, { swatch: { kind: 'use', color: plan.fillOf(e.row), code: codes.has(e.row) ? codes.get(e.row) : pg.subscript(e.row.beteckning) }, note: str(e.row.huvudmannaskap) })) });
      }
      const props = rows.filter((r) => r.objekttyp === 'egenskap');
      for (const form of FORMS) {
        const mine = props.filter((r) => pg.formOf(r) === form);
        if (mine.length) parts.push({ id: 'prop.' + form, headingKey: 'plan.provisions.prop.' + form, groups: categories('prop.' + form, mine) });
      }
      const admin = rows.filter((r) => r.objekttyp === 'administrativ' || r.objekttyp === 'overgang');
      const otherAdmin = admin.filter((r) => !isTime(r));
      if (otherAdmin.length) parts.push({ id: 'admin', headingKey: 'plan.provisions.admin', groups: categories('admin', otherAdmin) });
      const time = admin.filter(isTime);
      if (time.length || info.genomforandetid) parts.push({ id: 'time', headingKey: 'plan.provisions.time', items: distinct(time).map((e) => item(e, { text: plan.shownTemplate(e.row.formulering) })), text: time.length ? '' : (timeOf(info) || { text: str(info.genomforandetid) }).text });
      const other = rows.filter((r) => !['anvandning', 'egenskap', 'administrativ', 'overgang'].includes(r.objekttyp));
      if (other.length) parts.push({ id: 'other', headingKey: 'plan.type.annan', items: distinct(other).map((e) => item(e)) });
      return { unmarked, parts };
    }
    return { sections, lineTypesOf, distinct, timeOf, isTime, inWording, FORMS };
  });
})();
