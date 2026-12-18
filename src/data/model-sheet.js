// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Kalkylark (PLAN 15 c, K2): an IFC model's elements as a spreadsheet, and the cells changed in it back as steps of the change set
 * (Ändringar), matched by GlobalId. `rowsOf` builds the sheet: the GlobalId first, then the class, the name, the description, the
 * object type and the tag (those the model's table has), the storey, the type name, the properties as "Set.Property" columns and the
 * quantities. Read-only columns are written in square brackets ([typnamn], [Qto_WallBaseQuantities.NetVolume]; a complex property's
 * parts too) and are never read back. `stepsFrom` compares each row with the model as it is now: an empty cell, "–" and "NA" change
 * nothing, a row whose GlobalId the model lacks is counted and skipped, and the changes become change_class (by the class written),
 * set_attributes (Name, Description, ObjectType, Tag), assign (by storey) and set_properties (by set and the same values), each with at
 * most the catalogue's ids per step. More steps than a change set holds is refused, so that a sheet goes in whole or not at all.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-sheet', ['data/datasets', 'ai/model-ops'], (datasets, catalogue) => {
    const t = (k, p) => D.t(k, p);
    const { LIMITS } = catalogue;
    /** The most steps in a change set and ids in one step (ifc-model-ops's catalogue). */
    const MAX_STEPS = LIMITS.max_steps;
    const MAX_IDS = LIMITS.max_ids;
    /** The element table's columns the sheet carries, in order, and set_attributes's field for each that can be written back. */
    const ATTRIBUTE_COLUMNS = ['typ', 'namn', 'beskrivning', 'objekttyp', 'tagg', 'vaning'];
    const ATTRIBUTE_FIELDS = { namn: 'name', beskrivning: 'description', objekttyp: 'object_type', tagg: 'tag' };
    /** A cell that changes nothing: empty, a dash or NA (R's and Excel's word for no value). */
    const BLANKS = new Set(['', '–', '—', 'NA', 'N/A', '#N/A']);
    /** The words a cell may say a boolean with, in any case. */
    const BOOLEANS = new Map([['true', true], ['false', false], ['sant', true], ['falskt', false]]);
    const NUMBER = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i;
    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** A read-only column's header: in square brackets. @param {string} name */
    const readOnly = (name) => `[${name}]`;
    const isReadOnly = (header) => /^\[.*\]$/.test(header);
    /** A part of a complex property (data/ifc-step names it "Whole / Part"): shown, never written back. */
    const isPart = (name) => String(name).includes(' / ');

    /** A property's value as the sheet shows it: a boolean, a number or a text. @param {{varde: any, tal: any}} r */
    function valueOf(r) {
      if (r.tal !== null && r.tal !== undefined) return Number(r.tal);
      if (r.varde === 'true' || r.varde === 'false') return r.varde === 'true';
      return r.varde === null || r.varde === undefined ? null : String(r.varde);
    }

    /**
     * The model's elements as a sheet: those of `ids`, else those `where` finds (a clause of data/model whereOf, with or without
     * `where`), else all, ordered by their STEP id. Properties from the type show where the element has none of its own.
     * @param {string} datasetId
     * @param {{ids?: number[], where?: string}} [options]
     * @returns {Promise<{columns: string[], rows: any[][], ids: number[]}>}
     */
    async function rowsOf(datasetId, options = {}) {
      const handle = await datasets.ensureOpen(datasetId);
      const e = handle.engine;
      const have = new Set(handle.columns.map((c) => c.name));
      const attrs = ATTRIBUTE_COLUMNS.filter((c) => have.has(c));
      const typeName = have.has('typnamn');
      let filter = '';
      if (Array.isArray(options.ids)) filter = options.ids.length ? `id in (${options.ids.map(Number).filter(Number.isInteger).join(', ') || '0'})` : '0';
      else if (options.where) filter = String(options.where).replace(/^\s*where\s+/i, '').trim();
      const where = filter ? ` where ${filter}` : '';
      const res = await e.exec(`select id, guid${attrs.map((c) => ', ' + c).join('')}${typeName ? ', typnamn' : ''} from data${where} order by id`);
      const base = res[0] ? res[0].values : [];
      const ids = base.map((r) => Number(r[0]));
      const at = new Map(ids.map((id, i) => [id, i]));
      const inData = filter ? ` where id in (select id from data${where})` : '';
      /** "Set.Name" → {own: Map(id → value), typed: Map(id → value)} for the properties; quantities in their own map. */
      const props = new Map(); const quantities = new Map();
      const read = async (sql) => { try { const r = await e.exec(sql); return r[0] ? r[0].values : []; } catch (_err) { return []; } };
      const propRows = await read(`select id, uppsattning, namn, varde, tal, kalla from _properties${inData}`);
      for (let i = 0; i < propRows.length; i++) {
        const [id, set, name, varde, tal, kalla] = propRows[i];
        if (!set || !name || !at.has(Number(id))) continue;
        const key = `${set}.${name}`;
        let col = props.get(key);
        if (!col) { col = { set: String(set), name: String(name), own: new Map(), typed: new Map() }; props.set(key, col); }
        (kalla === 'typ' ? col.typed : col.own).set(Number(id), valueOf({ varde, tal }));
        if (i % 20000 === 19999) await turn();
      }
      const quantityRows = await read(`select id, uppsattning, namn, varde from _quantities${inData}`);
      for (let i = 0; i < quantityRows.length; i++) {
        const [id, set, name, varde] = quantityRows[i];
        if (!name || !at.has(Number(id))) continue;
        const key = set ? `${set}.${name}` : String(name);
        if (!quantities.has(key)) quantities.set(key, new Map());
        quantities.get(key).set(Number(id), typeof varde === 'number' ? varde : Number(varde));
        if (i % 20000 === 19999) await turn();
      }
      const order = (a, b) => a.localeCompare(b, 'sv');
      const propKeys = Array.from(props.keys()).sort((a, b) => order(props.get(a).set, props.get(b).set) || order(props.get(a).name, props.get(b).name));
      const quantityKeys = Array.from(quantities.keys()).sort(order);
      const columns = ['guid'].concat(attrs, typeName ? [readOnly('typnamn')] : [], propKeys.map((k) => (isPart(props.get(k).name) ? readOnly(k) : k)), quantityKeys.map(readOnly));
      const propCols = propKeys.map((k) => props.get(k)); const quantityCols = quantityKeys.map((k) => quantities.get(k));
      const rows = [];
      for (let i = 0; i < base.length; i++) {
        const id = ids[i];
        const row = base[i].slice(1);
        for (const col of propCols) row.push(col.own.has(id) ? col.own.get(id) : (col.typed.has(id) ? col.typed.get(id) : null));
        for (const col of quantityCols) { const v = col.get(id); row.push(v === undefined || Number.isNaN(v) ? null : v); }
        rows.push(row);
        if (i % 2000 === 1999) await turn();
      }
      return { columns, rows, ids };
    }

    /** A cell that changes nothing. @param {any} v */
    const blank = (v) => v === null || v === undefined || (typeof v === 'string' && BLANKS.has(v.trim())) || (typeof v === 'number' && Number.isNaN(v));
    /** A text's number, with a point or a comma for the decimals; null when it is none. @param {string} s */
    const numberIn = (s) => (NUMBER.test(s) ? Number(s.replace(',', '.')) : null);
    /**
     * A cell's value for a property: a boolean from a boolean or TRUE/FALSE/sant/falskt (and 1/0 where the property is a boolean),
     * a number where the property is numeric (or the cell is a number and the property is new), else a text.
     * @param {any} cell @param {{numeric: boolean, boolean: boolean, known: boolean}} col
     */
    function typed(cell, col) {
      if (typeof cell === 'boolean') return cell;
      if (cell instanceof Date) return cell.toISOString().slice(0, 10);
      const text = String(cell).trim();
      if (BOOLEANS.has(text.toLowerCase())) return BOOLEANS.get(text.toLowerCase());
      if (col.boolean && (cell === 1 || cell === 0 || text === '1' || text === '0')) return Number(text) === 1;
      if (typeof cell === 'number') return col.numeric || !col.known ? cell : text;
      if (col.numeric) { const n = numberIn(text); if (n !== null) return n; }
      return text;
    }
    /** Whether a value written equals the one the element has. @param {any} now @param {any} next */
    function same(now, next) {
      if (now === null || now === undefined) return false;
      if (typeof now === 'boolean' || typeof next === 'boolean') return now === next;
      if (typeof now === 'number' && typeof next === 'number') return Math.abs(now - next) <= 1e-9 * Math.max(1, Math.abs(now));
      return String(now).trim() === String(next).trim();
    }
    const chunks = (list, size) => { const out = []; for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size)); return out; };

    /**
     * A sheet's table: {columns, rows} as the importers give it, or rows as objects by header.
     * @param {{columns: string[], rows: any[][]}|Array<Record<string, any>>} table
     */
    function tableOf(table) {
      if (Array.isArray(table)) {
        const columns = [];
        for (const r of table) for (const k of Object.keys(r || {})) if (!columns.includes(k)) columns.push(k);
        return { columns, rows: table.map((r) => columns.map((c) => (r ? r[c] : null))) };
      }
      return { columns: (table && table.columns) || [], rows: (table && table.rows) || [] };
    }

    /**
     * @typedef {{steps: Array<{tool: string, args: any}>, changed: number, unchanged: number, unknown: number, noGuid: number,
     *   ignored: string[], error?: string}} SheetDiff
     */
    /**
     * The steps a sheet's changes make, compared with the model as it is now by GlobalId (see the file's head). A header the sheet
     * cannot write back (not the GlobalId, an attribute, the class, the storey or "Set.Property", nor read-only) is listed in
     * `ignored`; more than a change set's steps gives `error` with the counts.
     * @param {string} datasetId
     * @param {{columns: string[], rows: any[][]}|Array<Record<string, any>>} table
     * @returns {Promise<SheetDiff>}
     */
    async function stepsFrom(datasetId, table) {
      const { columns, rows } = tableOf(table);
      const out = /** @type {SheetDiff} */ ({ steps: [], changed: 0, unchanged: 0, unknown: 0, noGuid: 0, ignored: [] });
      const headers = columns.map((c) => String(c === null || c === undefined ? '' : c).trim());
      const guidAt = headers.findIndex((c) => /^(guid|globalid)$/i.test(c));
      if (guidAt < 0) return Object.assign(out, { error: t('model.sheet.err.noguid') });
      const handle = await datasets.ensureOpen(datasetId);
      const e = handle.engine;
      const have = new Set(handle.columns.map((c) => c.name));
      const read = async (sql, params) => { try { const r = await e.exec(sql, params); return r[0] ? r[0].values : []; } catch (_err) { return []; } };
      // The sets and properties the model has, so that "Set.Name" is split where the model splits it even when a name has a point.
      const known = new Map((await read('select distinct uppsattning, namn from _properties where uppsattning is not null and namn is not null')).map(([set, name]) => [`${set}.${name}`, { set: String(set), name: String(name) }]));
      /** What each column writes: an attribute, the class, the storey or a property. */
      const plan = [];
      for (const [i, header] of headers.entries()) {
        if (i === guidAt || !header || isReadOnly(header)) continue;
        const lower = header.toLowerCase();
        if (lower === 'typ') { plan.push({ i, kind: 'class' }); continue; }
        if (lower === 'vaning') { plan.push({ i, kind: 'storey' }); continue; }
        if (lower in ATTRIBUTE_FIELDS) { plan.push({ i, kind: 'attribute', column: lower, field: ATTRIBUTE_FIELDS[lower] }); continue; }
        const pair = known.get(header) || (header.indexOf('.') > 0 && header.indexOf('.') < header.length - 1 ? { set: header.slice(0, header.indexOf('.')), name: header.slice(header.indexOf('.') + 1) } : null);
        if (!pair || isPart(pair.name)) { out.ignored.push(header); continue; }
        plan.push({ i, kind: 'property', set: pair.set, name: pair.name });
      }
      // The elements as they are now, by GlobalId.
      const attrs = ATTRIBUTE_COLUMNS.filter((c) => have.has(c));
      const elements = new Map();
      for (const r of await read(`select id, guid${attrs.map((c) => ', ' + c).join('')} from data where guid is not null`)) {
        const el = { id: Number(r[0]) };
        attrs.forEach((c, k) => { el[c] = r[k + 2]; });
        elements.set(String(r[1]), el);
      }
      // Each property column's values now (the element's own over its type's) and whether it holds numbers or booleans.
      for (const col of plan) {
        if (col.kind !== 'property') continue;
        const values = await read('select id, varde, tal, kalla from _properties where uppsattning = ? and namn = ?', [col.set, col.name]);
        const own = new Map(); const fromType = new Map();
        for (const [id, varde, tal, kalla] of values) (kalla === 'typ' ? fromType : own).set(Number(id), valueOf({ varde, tal }));
        col.now = new Map([...fromType, ...own]);
        const list = Array.from(col.now.values()).filter((v) => v !== null);
        col.known = values.length > 0;
        col.numeric = list.some((v) => typeof v === 'number');
        col.boolean = list.length > 0 && list.every((v) => typeof v === 'boolean');
      }
      const classes = new Map(); const storeys = new Map(); const items = []; const sets = new Map();
      for (let r = 0; r < rows.length; r++) {
        if (r % 2000 === 1999) await turn();
        const row = rows[r] || [];
        const guid = blank(row[guidAt]) ? '' : String(row[guidAt]).trim();
        if (!guid) { out.noGuid++; continue; }
        const el = elements.get(guid);
        if (!el) { out.unknown++; continue; }
        let changed = false;
        const item = { id: el.id };
        const props = new Map();
        for (const col of plan) {
          // The apostrophe that the CSV export puts before text a spreadsheet would run as a formula is not part of the value.
          const raw = row[col.i];
          const cell = typeof raw === 'string' && /^'[=+\-@\t\r]/.test(raw) ? raw.slice(1) : raw;
          if (blank(cell)) continue;
          if (col.kind === 'property') {
            const next = typed(cell, col);
            if (same(col.now.get(el.id), next)) continue;
            if (!props.has(col.set)) props.set(col.set, []);
            props.get(col.set).push({ name: col.name, value: next });
            changed = true;
            continue;
          }
          const text = String(cell).trim();
          if (col.kind === 'class') {
            if (text.toLowerCase() === String(el.typ || '').toLowerCase()) continue;
            if (!classes.has(text)) classes.set(text, []);
            classes.get(text).push(el.id); changed = true;
          } else if (col.kind === 'storey') {
            if (text === String(el.vaning || '').trim()) continue;
            if (!storeys.has(text)) storeys.set(text, []);
            storeys.get(text).push(el.id); changed = true;
          } else if (text !== String(el[col.column] || '').trim()) { item[col.field] = text; changed = true; }
        }
        if (Object.keys(item).length > 1) items.push(item);
        // The same set with the same values for many elements is one step.
        for (const [set, list] of props) {
          list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
          const key = JSON.stringify([set, list]);
          if (!sets.has(key)) sets.set(key, { set, properties: list, ids: [] });
          sets.get(key).ids.push(el.id);
        }
        if (changed) out.changed++; else out.unchanged++;
      }
      // The class first (its sets follow the new class), then the attributes, the storey and the properties.
      for (const [cls, ids] of classes) for (const part of chunks(ids, MAX_IDS)) out.steps.push({ tool: 'change_class', args: { ids: part, ifc_class: cls, predefined_type: null } });
      for (const part of chunks(items, MAX_IDS)) out.steps.push({ tool: 'set_attributes', args: { items: part } });
      for (const [storey, ids] of storeys) for (const part of chunks(ids, MAX_IDS)) out.steps.push({ tool: 'assign', args: { ids: part, storey, material: null } });
      for (const g of sets.values()) for (const part of chunks(g.ids, MAX_IDS)) out.steps.push({ tool: 'set_properties', args: { ids: part, pset: g.set, properties: g.properties } });
      if (out.steps.length > MAX_STEPS) out.error = t('model.sheet.err.toomany', { n: out.steps.length, max: MAX_STEPS });
      return out;
    }

    return { rowsOf, stepsFrom, MAX_STEPS, MAX_IDS };
  });
})();
