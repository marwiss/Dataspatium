// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Classification tables (P-112): the person's own table of a classification system, from a CSV or XLSX file or a table of the
 * workspace, as a library of classes beside the IFC models' (data/class-library). The app ships no such table and no text of one:
 * what the file says is the person's. A dataset is a classification table when its `classTable` metadata says which columns hold the
 * code, the name, the code of the class above, the class's address and its definition, and the system's name, edition, publisher,
 * address and licence (its text or name, and where it stands); the
 * rows stay ordinary rows, so the table is edited in Bearbeta like any other and travels with its file.
 *
 * - `sheets(file)` / `read(source)`: a file's sheets, and its columns and rows as text (codes such as 01.10 keep their zeros), the
 *   heading row found below any title rows;
 * - `guess(columns, rows)`: which column is which, from the headings;
 * - `build(columns, rows, spec)`: the classes and what was wrong with the rows (no code, a code twice, an unknown or circular class
 *   above), each class's parent resolved;
 * - `save(input)`: the table as a dataset, or the marking of one; `list()`, `classesOf(id)`, `release(id)`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/class-tables', ['data/datasets', 'ui/i18n'], (datasets, i18n) => {
    /** The most rows a table may have. */
    const MAX_ROWS = 50000;
    /** How many rows from the top are looked through for the headings. */
    const HEAD_ROWS = 20;
    /** The class above is the longest other code the code begins with, instead of a column. */
    const BY_PREFIX = ':prefix';
    /** The columns a table can have, in the order they are asked for. */
    const FIELDS = ['code', 'name', 'parent', 'uri', 'description'];
    /** The system's facts, each with the most characters kept. */
    const FACTS = { system: 250, edition: 250, source: 250, uri_system: 1000, license: 4000, license_uri: 1000 };
    /** The most characters of a definition. */
    const MAX_DEFINITION = 2000;
    /** Headings by what they say, exact ones first; the class above before the code, since its heading often holds the word code. */
    const HEADINGS = {
      parent: [/^(parent|broader|överordnad|förälder)$/, /(parent|broader|superior|överordn|förälder|overordn|over ?kode|forælder|forelder|ylempi|übergeordn|uebergeordn|ober(klasse|gruppe|begriff))/],
      code: [/^(kod|kode|code|klasskod|klass?ekode|class ?code|notation|beteckning|koodi|schlüssel|kennung|kennzeichen)$/, /(kod|code|notation|beteckning|schlüssel|kennung|kennzeichen)/, /^(id|nr|nummer|number)$/],
      name: [/^(namn|name|klass|klasse|class|klassnamn|class ?name|benämning|benævnelse|benevnelse|benevning|betegnelse|titel|tittel|title|rubrik|term|navn|nimi|bezeichnung|benennung)$/, /(namn|navn|name|benämning|benævnelse|benevn|betegnelse|titel|tittel|title|rubrik|term|bezeichnung|benennung)/],
      uri: [/^(uri|url|iri)$/, /(uri|url|adress|address|länk|link)/],
      description: [/^(definition|definisjon|description|beskrivning|beskrivelse|förklaring|forklaring|määritelmä|kuvaus|beschreibung|erläuterung|erklärung)$/, /(defini|descri|beskriv|förklar|forklar|beschreib|erläuter|erklär)/],
    };
    const cellText = (v) => (v === null || v === undefined ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v)).replace(/\s+/g, ' ').trim();
    const clean = (v, max = 250) => cellText(v).slice(0, max);

    /** Which column is which by the headings (the column's index, or -1). @param {string[]} columns */
    function headings(columns) {
      const names = columns.map((c) => cellText(c).toLocaleLowerCase());
      const taken = new Set();
      const out = { code: -1, name: -1, parent: -1, uri: -1, description: -1 };
      for (const key of ['parent', 'code', 'name', 'uri', 'description']) {
        for (const re of HEADINGS[key]) {
          const at = names.findIndex((n, i) => !taken.has(i) && re.test(n));
          if (at >= 0) { out[key] = at; taken.add(at); break; }
        }
      }
      // A table of codes and descriptions alone: the description is what the class is called.
      if (out.name < 0) { out.name = out.description; out.description = -1; }
      return out;
    }

    /**
     * The spec a table's headings and codes suggest: the columns by name, and the class above by the codes' beginnings when no
     * column says it and at least half of the longer codes begin with another code.
     * @param {string[]} columns @param {string[][]} rows
     * @returns {{code: string, name: string, parent: string, uri: string, description: string}}
     */
    function guess(columns, rows) {
      const at = headings(columns);
      const of = (key) => (at[key] >= 0 ? columns[at[key]] : '');
      let parent = of('parent');
      if (!parent && at.code >= 0) {
        const codes = new Set(rows.slice(0, 2000).map((r) => cellText(r[at.code])).filter(Boolean));
        const shortest = Math.min(...Array.from(codes, (c) => c.length));
        const longer = Array.from(codes).filter((c) => c.length > shortest);
        if (longer.length && longer.filter((c) => prefixOf(c, codes)).length * 2 >= longer.length) parent = BY_PREFIX;
      }
      return { code: of('code'), name: of('name'), parent, uri: of('uri'), description: of('description') };
    }
    /** The longest code of the table that this one begins with, or ''. @param {string} code @param {Set<string>|Map<string, any>} codes */
    function prefixOf(code, codes) {
      for (let n = code.length - 1; n > 0; n--) { const p = code.slice(0, n); if (codes.has(p)) return p; }
      return '';
    }

    /** The sheets of a file: a workbook's names, none for a CSV file. @param {File} file @returns {Promise<string[]>} */
    async function sheets(file) {
      const excel = await D.ensure(['import'], () => D.require('io/importers/excel'));
      return excel.detect(file) ? (await excel.preview(file, { header: false, previewRows: 1 })).sheets : [];
    }
    /**
     * A table read as text: from a file (CSV, TSV, XLSX, ODS), or a table dataset by its id.
     * @param {File|string} source @param {{sheet?: string}} [options]
     * @returns {Promise<{columns: string[], rows: string[][], numeric: boolean[]}>} numeric: per column, whether a cell was a number
     */
    async function read(source, options = {}) {
      let all; let columns;
      if (typeof source === 'string') {
        columns = (await datasets.columns(source)).map((c) => String(c.name));
        all = await datasets.allRows(source);
      } else {
        const [csv, excel] = await D.ensure(['import'], () => [D.require('io/importers/csv'), D.require('io/importers/excel')]);
        if (!excel.detect(source) && !csv.detect(source)) throw new Error(D.t('classtable.err.format', { name: source.name }));
        const got = excel.detect(source) ? await excel.parse(source, { header: false, sheet: options.sheet }) : await csv.parse(source, { header: false });
        all = got.rows;
        // Title rows above the headings: the first row that names both a code and a name, else the first with two cells filled.
        const head = all.slice(0, HEAD_ROWS);
        let at = head.findIndex((r) => { const g = headings(r); return g.code >= 0 && g.name >= 0; });
        if (at < 0) at = head.findIndex((r) => r.filter((v) => cellText(v)).length > 1);
        const seen = new Set();
        columns = (all[at] || []).map((v, i) => { let n = cellText(v) || D.t('classtable.column', { n: i + 1 }); while (seen.has(n)) n += ' *'; seen.add(n); return n; });
        all = at < 0 ? [] : all.slice(at + 1);
      }
      if (all.length > MAX_ROWS) throw new Error(D.t('classtable.err.rows', { max: i18n.formatNumber(MAX_ROWS) }));
      const numeric = columns.map((_, i) => all.some((r) => typeof r[i] === 'number'));
      return { columns, rows: all.map((r) => columns.map((_, i) => cellText(r[i]))).filter((r) => r.some(Boolean)), numeric };
    }

    /**
     * The classes of the rows, each with the id of the class above it. A row without a code or a name, a code seen before and a class
     * above that is not in the table or goes in a circle are counted; the class of the last two hangs right under the system.
     * @param {string[]} columns @param {string[][]} rows @param {{code: string, name: string, parent?: string, uri?: string, description?: string}} spec
     * @returns {{classes: Array<{id: number, code: string, name: string, uri: string|null, system: number, parent: number|null, description?: string}>, report: {rows: number, noCode: number, noName: number, twice: string[], unknown: string[], circular: string[]}}}
     */
    function build(columns, rows, spec) {
      const at = {};
      for (const key of FIELDS) at[key] = spec[key] ? columns.indexOf(spec[key]) : -1;
      const report = { rows: rows.length, noCode: 0, noName: 0, twice: [], unknown: [], circular: [] };
      const classes = []; const byCode = new Map(); const above = [];
      if (at.code < 0 || at.name < 0) return { classes, report };
      rows.forEach((r) => {
        const code = clean(r[at.code]); const name = clean(r[at.name]);
        if (!code) { report.noCode++; return; }
        if (!name) { report.noName++; return; }
        if (byCode.has(code)) { report.twice.push(code); return; }
        const c = { id: classes.length + 1, code, name, uri: at.uri >= 0 && /^(https?|urn):/i.test(cellText(r[at.uri])) ? clean(r[at.uri], 1000) : null, system: 1, parent: null };
        const about = at.description >= 0 ? clean(r[at.description], MAX_DEFINITION) : '';
        if (about) /** @type {any} */ (c).description = about;
        byCode.set(code, c); classes.push(c);
        above.push(at.parent >= 0 ? clean(r[at.parent]) : '');
      });
      classes.forEach((c, i) => {
        const code = spec.parent === BY_PREFIX ? prefixOf(c.code, byCode) : above[i];
        if (!code) return;
        const p = byCode.get(code);
        if (p) c.parent = p.id; else report.unknown.push(c.code);
      });
      // A circle is broken where it is first met. `done` holds the classes known to reach the top.
      const done = new Set();
      for (const c of classes) {
        const path = new Set(); let x = c;
        while (x && !done.has(x.id)) {
          if (path.has(x.id)) { report.circular.push(x.code); x.parent = null; break; }
          path.add(x.id); x = x.parent === null ? null : classes[x.parent - 1];
        }
        for (const id of path) done.add(id);
      }
      return { classes, report };
    }

    /** The system's facts and the columns as kept in the metadata; the system's name is required. @param {any} spec */
    function specOf(spec) {
      const out = {};
      for (const key of FIELDS) out[key] = spec[key] ? String(spec[key]) : '';
      for (const key of Object.keys(FACTS)) out[key] = clean(spec[key], FACTS[key]);
      return out;
    }
    /**
     * Saves a table: a file's rows become a dataset of text columns, a dataset of the workspace is marked as it is.
     * @param {{name?: string, datasetId?: string, fileName?: string, columns: string[], rows: string[][], spec: any}} input
     * @returns {Promise<string>} the dataset's id
     */
    async function save(input) {
      const spec = specOf(input.spec);
      if (!spec.system) throw new Error(D.t('classtable.err.system'));
      if (!spec.code || !spec.name) throw new Error(D.t('classtable.err.columns'));
      if (!build(input.columns, input.rows, spec).classes.length) throw new Error(D.t('classtable.err.empty'));
      let id = input.datasetId || '';
      if (!id) {
        // Beside the model whose panel it is read in, which stays the one shown (G307).
        const made = await datasets.create({ name: input.name || [spec.system, spec.edition].filter(Boolean).join(' '), columns: input.columns.map((c) => ({ name: c, type: 'text', label: c })), rows: input.rows, source: { kind: 'file', fileName: input.fileName || '', beside: true }, tags: [D.t('classtable.tag')] });
        id = made.id;
        // The dataset's column names are made safe for SQL; the spec follows them.
        const names = (await datasets.columns(id)).map((c) => String(c.name));
        for (const key of FIELDS) { const i = input.columns.indexOf(spec[key]); if (i >= 0) spec[key] = names[i]; }
      }
      await datasets.updateMeta(id, { classTable: spec });
      return id;
    }
    /** A dataset is a classification table no longer; its rows stay. @param {string} id */
    async function release(id) { await datasets.updateMeta(id, { classTable: null }); }

    /** The workspace's classification tables. @returns {Promise<Array<{id: string, name: string, count: number, spec: any}>>} */
    async function list() {
      return (await datasets.list()).filter((r) => r && r.classTable && r.classTable.system)
        .map((r) => ({ id: String(r.id), name: String(r.name || r.id), count: Number(r.rowCount) || 0, spec: r.classTable }));
    }
    /**
     * A table's system and classes as data/ifc-step gives a model's, for data/class-library's tree; none when the dataset is not a
     * table or lost its columns. @param {string} id @returns {Promise<{systems: any[], classes: any[]}|null>}
     */
    async function classesOf(id) {
      const record = (await datasets.list()).find((r) => r && r.id === id);
      const spec = record && record.classTable;
      if (!spec || !spec.system) return null;
      const got = await read(id);
      return { systems: [{ id: 1, name: spec.system, edition: spec.edition || null, source: spec.source || null, uri: spec.uri_system || null }], classes: build(got.columns, got.rows, spec).classes };
    }
    return { sheets, read, guess, build, save, release, list, classesOf, BY_PREFIX, MAX_ROWS };
  });
})();
