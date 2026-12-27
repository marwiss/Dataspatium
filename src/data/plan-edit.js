// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Editing a digital comprehensive plan (B-73, F65): its sections (the plan description's ställningstaganden and other sections,
 * `_sections`), its areas (the plan's rows in `data`) and the links between them (`_section_links`, a row per bookmark and object,
 * typ the section's type; objektid '' is the whole plan). Every edit is an operation of data/operations (group "plan"), applied
 * through data/recipes, so that it is logged in the dataset's `_log` and undone with the app's own undo; each operation brings its
 * inverse, so an undo never has to copy the whole file (a plan keeps its delivery's files with it). `_meta.plan` follows: the
 * counts per theme and per layer, and an area's sections (`egenskaper.dokument`) as the links now say.
 *
 * Text is plain text: a section's heading is one line and its text lines are its paragraphs, cleaned the way data/plan-delivery
 * reads a Word file's bookmarks, so that what is exported comes back the same. A new section gets a bookmark name by the exchange
 * model's rule (OP-JSON-003: a letter, then at most 39 letters, digits or underscores), unique in the plan; a new area gets a new
 * objektidentitet (a UUID).
 *
 * A detailed plan (PLAN 12 e, Inhämta's Ny detaljplan) is edited with the same area operations: its rows are its plan area,
 * use areas and property areas (DP_COLUMNS), each provision from Boverket's catalogue (`provisionRow`); a plan area and a use
 * take only areas, and a detailed plan has no plan description, so its areas have no links. The uses on one geometry are one
 * use area with several uses (BFS 2020:6 allmänt råd 2.5: BD, each use a row of its own): a new shape is given to all of them,
 * `plan_area_delete` with `area` removes them all, and `addUse`/`removeUse` add one and take one of several away. A property
 * provision's link to the uses it applies to (`egenskaper.reglerarAnvandningsbestammelse`, BFS 2020:5 2 kap. 7 §) is set when it
 * is made (the uses it lies in), changed with `setLinks`, and kept whole: a use removed leaves every list in the same step, and a
 * use area split or joined links its property provisions to the parts they lie in.
 *
 * A change set (B-78: the edits the plan's AI proposes) is a list of those edits that is tried on a copy of the plan first
 * (`tryChanges`) and, once approved, applied as the one step plan_changeset (`applyChanges`): one entry in the log with its
 * provenance, and one undo, whose inverse is every step's own, taken in turn on a copy and run backwards.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-edit', ['data/operations', 'data/datasets', 'data/plan', 'data/geo', 'data/plan-links', 'engines/sqlite', 'data/plan-geometry', 'data/plan-exchange', 'data/plan-catalog'], (ops, datasets, plan, geo, planLinks, sqlite, pg, exchange, catalog) => {
    const t = (key, params) => D.t(key, params);
    /** The side tables, as data/plan-delivery writes them. */
    const SECTIONS = '_sections';
    const LINKS = '_section_links';
    const SECTION_SQL = 'avsnitt text, dokument text, rubrik text, text text, typ text, ordning integer';
    const LINK_SQL = 'avsnitt text, objektid text, dokument text, typ text, kalla text';
    /** Where a link made or changed here was read (`_section_links.kalla`, beside data/plan-links' modell, tabell, attribut, text). */
    const EDITED = 'redigerad';
    /** The bookmark names the exchange model allows (OP-JSON-003). */
    const BOOKMARK_NAME = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
    const MAX_BOOKMARK = 40;
    /** The section type Ställningstagande in Boverket's ÖP catalogue. */
    const STATEMENT = 'Ställningstagande';
    const STATEMENT_UUID = '56d85084-b9d9-43c4-8243-1fbd3b6d3205';
    /** The text document's name when the plan has none yet. */
    const DEFAULT_DOCUMENT = 'planbeskrivning.docx';
    /** The columns of an area that its attributes may change. */
    const AREA_FIELDS = ['innehallstyp', 'namn', 'precisering', 'anvandningsstatus', 'kompletterande', 'utbyggnadsordning', 'planhandelse', 'planhandelse_datum', 'beslut', 'farg', 'egenskaper'];
    /** What a new area of a comprehensive plan says of itself: a comprehensive plan's boundaries are illustrative (the schema allows nothing else), and it is not being replaced. */
    const NEW_AREA_FACTS = JSON.stringify({ underErsattning: false, illustrativaGranser: true });
    /** The columns of a detailed plan's provision that its attributes may change (data/plan DP_COLUMNS). */
    const DP_FIELDS = ['beteckning', 'formulering', 'katalogreferens', 'kod', 'kategori', 'underkategori', 'anvandningsform', 'varde', 'vardetyp', 'enhet', 'underkant', 'overkant', 'farg', 'etikett', 'egenskaper'];
    /** The object types of a detailed plan that take only areas: the plan area and the uses. */
    const DP_AREA_ONLY = new Set(['planomrade', 'anvandning']);
    // The kinds an object can change between, which moves it to another level of the plan map (B-128): a detailed plan's use and
    // property provisions; a comprehensive plan's groups (themes) except the plan's own geometry and the basis.
    const KIND_SWAP = new Set(['anvandning', 'egenskap']);
    const NO_GROUP = new Set(['plangeometri', 'underlag']);
    /** Themes whose content may only be areas (ÖP catalogue: Område; the plan's boundary). */
    const AREA_ONLY = new Set(['omrade', 'plangeometri']);
    const FAMILY = { Point: 'point', MultiPoint: 'point', LineString: 'line', MultiLineString: 'line', Polygon: 'polygon', MultiPolygon: 'polygon' };
    const SUFFIX_FAMILY = { polygon: 'polygon', line: 'line', linje: 'line', point: 'point', punkt: 'point' };

    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    /** An id as stored: trimmed, as the plan's rows have it. */
    const idOf = (v) => str(v).trim();
    /** An id as compared (data/plan-links): without braces and quotes, in lower case. */
    const keyOf = (v) => planLinks.key(v);
    /** The same comparison in SQL, for a column. */
    const KEY = (col) => `lower(trim(replace(replace(replace(coalesce(${col}, ''), '{', ''), '}', ''), '"', '')))`;
    const parse = (v) => { if (typeof v !== 'string') return v; const s = v.trim(); if (!/^[[{]/.test(s)) return v; try { return JSON.parse(s); } catch (_e) { return v; } };
    const list = (v) => { const p = parse(v); return Array.isArray(p) ? p.map(str) : str(v).split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean); };
    const rowsOf = (r) => (r[0] ? r[0].values : []);

    // ---- text ----------------------------------------------------------------------------------------------
    // C0 control characters other than tab and line breaks cannot be written to a Word file.
    const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
    /** One line: control characters and runs of white space become a space, trimmed. @param {any} s @returns {string} */
    const cleanLine = (s) => str(s).replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
    /**
     * Plain text with paragraphs: a line per paragraph, each cleaned, empty lines left out (as a Word file's bookmark is read).
     * @param {any} s @returns {string}
     */
    const cleanText = (s) => str(s).replace(/\r\n?/g, '\n').split('\n').map(cleanLine).filter(Boolean).join('\n');
    /** Whether a section's text begins with its own heading (its bookmark spans the heading, as Word files often have it). */
    const spansHeading = (s) => !!(s && s.rubrik && str(s.text).split('\n')[0] === s.rubrik);
    /** A section's text without its heading line, for editing. @param {{rubrik?: string, text?: string}} s @returns {string} */
    const bodyOf = (s) => (spansHeading(s) ? str(s.text).split('\n').slice(1).join('\n') : str(s && s.text));
    /**
     * The text to keep for a section edited as heading and body: with the heading as its first line again when the section's
     * bookmark spanned it before. @param {{rubrik?: string, text?: string}} s @param {string} rubrik @param {string} body
     */
    function composeText(s, rubrik, body) {
      const head = cleanLine(rubrik); const text = cleanText(body);
      return spansHeading(s) && head ? [head, text].filter(Boolean).join('\n') : text;
    }
    /** True for a section of the type Ställningstagande (by name in any case, or by the catalogue's id). */
    const isStatement = (s) => planLinks.isStatement(s && s.typ);

    // ---- names and ids -------------------------------------------------------------------------------------
    /** Whether a bookmark name follows the exchange model's rule. @param {any} name @returns {boolean} */
    const validBookmark = (name) => BOOKMARK_NAME.test(str(name));
    /**
     * A new bookmark name from a heading: `op_` and the heading's words in ASCII (å, ä → a, ö → o), at most 40 characters, made
     * unique among `taken` (compared without case, as Word compares them) with _2, _3 …
     * @param {string} heading @param {Iterable<string>} [taken] @returns {string}
     */
    function bookmarkName(heading, taken) {
      const used = new Set(Array.from(taken || [], (x) => str(x).toLowerCase()));
      const words = str(heading).toLowerCase().replace(/æ/g, 'ae').replace(/[øö]/g, 'o').replace(/ð/g, 'd').replace(/þ/g, 'th').replace(/ß/g, 'ss')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      const base = ('op_' + (words || 'avsnitt')).slice(0, MAX_BOOKMARK).replace(/_+$/, '');
      if (!used.has(base.toLowerCase())) return base;
      for (let n = 2; ; n++) {
        const tail = '_' + n;
        const name = base.slice(0, MAX_BOOKMARK - tail.length).replace(/_+$/, '') + tail;
        if (!used.has(name.toLowerCase())) return name;
      }
    }
    /** A new objektidentitet: a random UUID in lower case, as the plan's rows keep them. @returns {string} */
    function newId() {
      const c = globalThis.crypto;
      if (c && typeof c.randomUUID === 'function') return c.randomUUID();
      const b = new Uint8Array(16);
      c.getRandomValues(b);
      b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
      const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }

    // ---- the tables -------------------------------------------------------------------------------------------
    async function ensureTables(engine) {
      await engine.run(`create table if not exists ${SECTIONS} (${SECTION_SQL})`);
      await engine.run(`create table if not exists ${LINKS} (${LINK_SQL})`);
      // A plan read before the links' sources were kept has four columns; the fifth is added (empty is 'modell').
      const cols = rowsOf(await engine.exec(`pragma table_info(${LINKS})`)).map((r) => str(r[1]));
      if (!cols.includes('kalla')) await engine.run(`alter table ${LINKS} add column kalla text`);
      await engine.run(`create index if not exists ${q(SECTIONS + '_avsnitt')} on ${SECTIONS} (avsnitt)`);
      await engine.run(`create index if not exists ${q(LINKS + '_avsnitt')} on ${LINKS} (avsnitt)`);
      await engine.run(`create index if not exists ${q(LINKS + '_objektid')} on ${LINKS} (objektid)`);
    }
    const sectionOf = (r) => ({ avsnitt: str(r[0]), dokument: str(r[1]), rubrik: str(r[2]), text: str(r[3]), typ: str(r[4]), ordning: Number(r[5]) || 0 });
    async function findSection(engine, avsnitt, dokument) {
      const r = await engine.exec(`select avsnitt, dokument, rubrik, text, typ, ordning from ${SECTIONS} where avsnitt = ? and coalesce(dokument, '') = ?`, [str(avsnitt), str(dokument)]);
      const row = rowsOf(r)[0];
      return row ? sectionOf(row) : null;
    }
    async function sectionOrFail(engine, avsnitt, dokument) {
      const s = await findSection(engine, avsnitt, dokument);
      if (!s) throw new Error(t('plan.edit.err.section', { name: str(avsnitt) }));
      return s;
    }
    /** The links of a section: [{objektid, typ, kalla}]. */
    async function linksOf(engine, avsnitt, dokument) {
      const r = await engine.exec(`select coalesce(objektid, ''), coalesce(typ, ''), coalesce(kalla, '') from ${LINKS} where avsnitt = ? and coalesce(dokument, '') = ? order by rowid`, [str(avsnitt), str(dokument)]);
      return rowsOf(r).map((x) => ({ objektid: str(x[0]), typ: str(x[1]), kalla: str(x[2]) }));
    }
    /** A link written with named columns; one made here has the source 'redigerad', one put back by an undo its own. */
    const insertLink = (engine, l) => engine.run(`insert into ${LINKS} (avsnitt, objektid, dokument, typ, kalla) values (?, ?, ?, ?, ?)`, [str(l.avsnitt), idOf(l.objektid), str(l.dokument), str(l.typ), str(l.kalla) || EDITED]);
    /**
     * The links between the text's sections and the areas as a program saved them (data/geo-edit): each of `changes` is one bookmark and object, put in, taken
     * away or given another type; a bookmark that no section has becomes a section with its heading. @param {any} engine
     * @param {Array<{avsnitt: string, objektid: string, typ: string, rubrik: string, gone: boolean}>} changes @returns {Promise<number>} how many links changed
     */
    async function takeLinks(engine, changes) {
      if (!changes.length) return 0;
      await ensureTables(engine); let n = 0;
      const sections = rowsOf(await engine.exec(`select avsnitt, coalesce(dokument, ''), coalesce(typ, '') from ${SECTIONS} order by ordning, rowid`)).map((r) => ({ avsnitt: str(r[0]), dokument: str(r[1]), typ: str(r[2]) }));
      for (const c of changes) {
        let s = sections.find((x) => x.avsnitt.toLowerCase() === str(c.avsnitt).toLowerCase()); const same = [s ? s.avsnitt : str(c.avsnitt), keyOf(c.objektid)]; const where = `avsnitt = ? and ${KEY('objektid')} = ?`;
        if (c.gone) { n += Number(await engine.run(`delete from ${LINKS} where ${where}`, same)) || 0; continue; }
        if (!s) {
          s = { avsnitt: str(c.avsnitt), dokument: await defaultDocument(engine), typ: str(c.typ) }; sections.push(s);
          await engine.run(`insert into ${SECTIONS} (avsnitt, dokument, rubrik, text, typ, ordning) values (?, ?, ?, '', ?, (select coalesce(max(ordning), -1) + 1 from ${SECTIONS}))`, [s.avsnitt, s.dokument, cleanLine(c.rubrik), s.typ]);
        }
        if (rowsOf(await engine.exec(`select 1 from ${LINKS} where ${where} limit 1`, same)).length) await engine.run(`update ${LINKS} set typ = ? where ${where}`, [str(c.typ) || s.typ, ...same]);
        else await insertLink(engine, { avsnitt: s.avsnitt, objektid: c.objektid, dokument: s.dokument, typ: str(c.typ) || s.typ, kalla: EDITED });
        n++;
      }
      return n;
    }
    /**
     * The headings of sections as a program saved them (data/geo-edit, P-1397): a section's heading becomes what the bookmark's now is.
     * @param {any} engine @param {Array<{avsnitt: string, rubrik: string}>} changes @returns {Promise<string[]>} the areas linked to those sections
     */
    async function takeHeadings(engine, changes) {
      if (!changes.length) return [];
      await ensureTables(engine); const ids = new Set(); const names = rowsOf(await engine.exec(`select distinct avsnitt from ${SECTIONS}`)).map((r) => str(r[0]));
      for (const c of changes) for (const name of names.filter((n) => n.toLowerCase() === str(c.avsnitt).toLowerCase())) {
        await engine.run(`update ${SECTIONS} set rubrik = ? where avsnitt = ?`, [cleanLine(c.rubrik), name]);
        for (const r of rowsOf(await engine.exec(`select distinct coalesce(objektid, '') from ${LINKS} where avsnitt = ?`, [name]))) if (str(r[0])) ids.add(str(r[0]));
      }
      return Array.from(ids);
    }
    /** The text document a new section goes to: the plan's text document, else the one its sections use most, else a new one. */
    async function defaultDocument(engine) {
      const files = await engine.exec("select count(*) from sqlite_master where type = 'table' and name = '_files'");
      if (Number(rowsOf(files)[0][0])) {
        const doc = rowsOf(await engine.exec("select name from _files where kind = 'textdokument' order by name limit 1"))[0];
        if (doc) return str(doc[0]);
      }
      const used = rowsOf(await engine.exec(`select dokument, count(*) from ${SECTIONS} where coalesce(dokument, '') != '' group by dokument order by 2 desc, 1 limit 1`))[0];
      return used ? str(used[0]) : DEFAULT_DOCUMENT;
    }
    const hasColumn = (ctx, name) => ctx.columns.some((c) => c.name === name);
    /** The column for a row's own colour, which a plan imported before the app kept them has not. */
    async function ensureColour(ctx) { if (!hasColumn(ctx, 'farg')) { await ctx.engine.run('alter table data add column farg TEXT'); ctx.addColumn({ name: 'farg', type: 'text', label: t('plan.col.farg') }); } }
    /** True for a detailed plan's rows (data/plan DP_COLUMNS: an object type, no theme). */
    const isDp = (ctx) => hasColumn(ctx, 'objekttyp') && hasColumn(ctx, 'objektid') && !hasColumn(ctx, 'tema');
    function requireArea(ctx) { if (isDp(ctx)) return; if (!hasColumn(ctx, 'tema') || !hasColumn(ctx, 'innehallstyp') || !hasColumn(ctx, 'objektid')) throw new Error(t('plan.edit.err.notop')); }
    /** A plan row as an object, by its objektid in any form. */
    async function areaOf(ctx, objektid) {
      const names = ctx.columns.map((c) => c.name);
      const r = await ctx.engine.exec(`select ${names.map(q).join(', ')} from data where objektid = ? or ${KEY('objektid')} = ? limit 1`, [idOf(objektid), keyOf(objektid)]);
      const row = rowsOf(r)[0];
      if (!row) return null;
      const out = {};
      names.forEach((n, i) => { out[n] = row[i]; });
      return out;
    }
    async function areaOrFail(ctx, objektid) {
      const a = await areaOf(ctx, objektid);
      if (!a) throw new Error(t('plan.edit.err.area', { id: str(objektid) }));
      return a;
    }
    /** The plan's rows as objects, all columns, in the plan's order (those `where` takes). */
    async function rowsWhere(ctx, where = '', params = []) {
      const names = ctx.columns.map((c) => c.name);
      const order = plan.orderOf(names);
      const r = await ctx.engine.exec(`select ${names.map(q).join(', ')} from data ${where} order by ${order}`, params);
      return rowsOf(r).map((row) => { const o = {}; names.forEach((n, i) => { o[n] = row[i]; }); return o; });
    }
    /**
     * The rows of the area a row of a detailed plan belongs to (data/plan-geometry areaKey): the uses on the same geometry, a
     * use area with several uses (BD); every other row alone.
     */
    async function areaRowsOf(ctx, a) {
      if (!isDp(ctx) || str(a.objekttyp) !== 'anvandning') return [a];
      return pg.areaRows(await rowsWhere(ctx, "where objekttyp = 'anvandning'"), a);
    }
    /**
     * The property provisions linked to uses that go (`reglerarAnvandningsbestammelse`, BFS 2020:5 2 kap. 7 §) with those ids left
     * out of their lists, written; returns their facts as they were ({objektid key: text}), for an undo to put back.
     * @param {any} ctx @param {string[]} gone the uses' ids
     */
    async function dropLinks(ctx, gone) {
      const keys = new Set(gone.map(pg.idKey));
      const was = {};
      if (!isDp(ctx) || !hasColumn(ctx, 'egenskaper') || !keys.size) return was;
      for (const r of await rowsWhere(ctx, "where coalesce(egenskaper, '') like '%reglerarAnvandningsbestammelse%'")) {
        const links = pg.linksOf(r);
        if (!links.some((x) => keys.has(pg.idKey(x)))) continue;
        was[keyOf(r.objektid)] = r.egenskaper === undefined ? null : r.egenskaper;
        await ctx.engine.run('update data set egenskaper = ? where objektid = ?', [linkedTo(r, links.filter((x) => !keys.has(pg.idKey(x)))) || null, r.objektid]);
      }
      return was;
    }
    /**
     * A provision's facts (`egenskaper`) as text with its link to the uses (`reglerarAnvandningsbestammelse`) set to `list` (gone
     * when empty), the link first, as the import writes it; '' when no fact is left. @param {any} row @param {string[]} list
     */
    function linkedTo(row, list) {
      const rest = Object.assign({}, pg.factsOf(row));
      delete rest.reglerarAnvandningsbestammelse;
      const e = Object.assign(list.length ? { reglerarAnvandningsbestammelse: list.map(str) } : {}, rest);
      return Object.keys(e).length ? JSON.stringify(e) : '';
    }
    /** The facts of the property provisions linked to any of these uses, as they are ({objektid key: text}). @param {any} ctx @param {string[]} ids */
    async function linkedFacts(ctx, ids) {
      const keys = new Set(ids.map(pg.idKey));
      const out = {};
      if (!hasColumn(ctx, 'egenskaper') || !keys.size) return out;
      for (const r of await rowsWhere(ctx, "where coalesce(egenskaper, '') like '%reglerarAnvandningsbestammelse%'")) {
        if (pg.linksOf(r).some((x) => keys.has(pg.idKey(x)))) out[keyOf(r.objektid)] = r.egenskaper === undefined ? null : r.egenskaper;
      }
      return out;
    }

    // ---- geometry -----------------------------------------------------------------------------------------
    const finite = (c) => Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90;
    const ring = (r) => Array.isArray(r) && r.length >= 4 && r.every(finite);
    const line = (l) => Array.isArray(l) && l.length >= 2 && l.every(finite);
    const VALID = {
      Point: finite, MultiPoint: (c) => Array.isArray(c) && c.length > 0 && c.every(finite),
      LineString: line, MultiLineString: (c) => Array.isArray(c) && c.length > 0 && c.every(line),
      Polygon: (c) => Array.isArray(c) && c.length > 0 && c.every(ring), MultiPolygon: (c) => Array.isArray(c) && c.length > 0 && c.every((p) => Array.isArray(p) && p.length > 0 && p.every(ring)),
    };
    /**
     * A geometry for a plan row: GeoJSON (object or text) in WGS 84, a point, line or area (single or multi) with usable positions.
     * @param {any} value @returns {any} the geometry
     */
    function checkGeometry(value) {
      const g = geo.parseGeometry(value);
      if (!g || !VALID[g.type] || !VALID[g.type](g.coordinates)) throw new Error(t('plan.edit.err.geometry'));
      return { type: g.type, coordinates: g.coordinates };
    }
    /** The kind of geometry a layer takes by its table name (…_polygon, _line, _point, _linje, _punkt), or '' when it does not say. */
    function layerFamily(lager, tema) {
      if (AREA_ONLY.has(str(tema))) return 'polygon';
      const m = /_(polygon|line|point|linje|punkt)$/i.exec(str(lager));
      return m ? SUFFIX_FAMILY[m[1].toLowerCase()] : /^innehall_op_(omrade|plangeometri)$/i.test(str(lager)) ? 'polygon' : '';
    }
    /** The family of a geometry: 'polygon', 'line' or 'point'. */
    const familyOf = (g) => FAMILY[g && g.type] || '';
    function fitsLayer(g, lager, tema) {
      const want = layerFamily(lager, tema);
      if (want && familyOf(g) !== want) throw new Error(t('plan.edit.err.geometry.layer', { mark: t('layers.mark.' + want) }));
    }
    /** A geometry that fits a row: its layer's kind (a comprehensive plan), or an area for a detailed plan's plan area and uses. */
    function fitsRow(ctx, g, row) {
      if (!isDp(ctx)) { fitsLayer(g, row.lager, row.tema); return; }
      if (DP_AREA_ONLY.has(str(row.objekttyp)) && familyOf(g) !== 'polygon') throw new Error(t('plan.edit.err.geometry.layer', { mark: t('layers.mark.polygon') }));
    }
    /**
     * The layer (table) and file a new area of a theme and kind of geometry goes to in a plan whose rows name their layers:
     * `innehall_op_<tema>_<polygon|line|point>` (the area and the plan boundary have tables of their own), in the plan map's file.
     * @param {string} tema @param {string} family 'polygon', 'line' or 'point' @param {string} fil
     */
    function tableFor(tema, family, fil) {
      const key = plan.themeKey(tema) || 'omrade';
      if (AREA_ONLY.has(key)) return { lager: 'innehall_op_' + key, fil };
      return { lager: `innehall_op_${key}_${family || 'polygon'}`, fil };
    }

    // ---- _meta.plan ---------------------------------------------------------------------------------------
    async function planInfo(engine) {
      const r = rowsOf(await engine.exec("select value from _meta where key = 'plan'"))[0];
      try { const o = r ? JSON.parse(r[0]) : {}; return o && typeof o === 'object' ? o : {}; } catch (_e) { return {}; }
    }
    /**
     * The plan's counts after an edit: objects per theme (`antal`) and per layer and file (`lager`, a layer new to the plan added
     * with its kind of geometry), in `_meta.plan` and on the open dataset.
     */
    async function refreshMeta(ctx) {
      const info = await planInfo(ctx.engine);
      const antal = {};
      const by = isDp(ctx) ? 'objekttyp' : 'tema';
      for (const [tema, n] of rowsOf(await ctx.engine.exec(`select coalesce(nullif(${by}, ''), 'annan'), count(*) from data group by 1 order by 1`))) antal[str(tema)] = Number(n);
      info.antal = antal;
      if (hasColumn(ctx, 'lager')) {
        const fil = hasColumn(ctx, 'fil') ? "coalesce(fil, '')" : "''";
        const counted = rowsOf(await ctx.engine.exec(`select lager, ${fil}, count(*), max(geometrityp) from data where coalesce(lager, '') != '' group by 1, 2 order by 1, 2`));
        const lager = Array.isArray(info.lager) ? info.lager.map((l) => Object.assign({}, l)) : [];
        for (const l of lager) { const hit = counted.find((c) => str(c[0]) === str(l.namn) && str(c[1]) === str(l.fil)); l.antal = hit ? Number(hit[2]) : 0; }
        for (const [namn, f, n, typ] of counted) {
          if (lager.some((l) => str(l.namn) === str(namn) && str(l.fil) === str(f))) continue;
          lager.push({ namn: str(namn), titel: str(namn), fil: str(f), roll: 'plankarta', geometrityp: str(typ), antal: Number(n), crs: str(info.crs) || 'EPSG:3006' });
        }
        info.lager = lager;
      }
      await ctx.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['plan', JSON.stringify(info)]);
      if (ctx.datasetId) { try { (await datasets.ensureOpen(ctx.datasetId)).meta.plan = info; } catch (_e) { /* not open */ } }
      return info;
    }
    /**
     * The sections an area's facts name (`egenskaper.dokument`, as the import gave them), as its links now say: their headings in
     * the order of the plan description; the fact goes when the area has none. @param {any} ctx @param {string[]} ids
     */
    async function refreshAreaDocs(ctx, ids) {
      if (!hasColumn(ctx, 'egenskaper')) return;
      for (const id of Array.from(new Set(ids.map(keyOf).filter(Boolean)))) {
        const heads = rowsOf(await ctx.engine.exec(`select coalesce(nullif(s.rubrik, ''), s.avsnitt) from ${SECTIONS} s join (select distinct avsnitt, coalesce(dokument, '') as dokument from ${LINKS} where ${KEY('objektid')} = ?) l on l.avsnitt = s.avsnitt and l.dokument = coalesce(s.dokument, '') order by s.ordning`, [id])).map((r) => str(r[0]));
        const r = rowsOf(await ctx.engine.exec(`select rowid, egenskaper from data where ${KEY('objektid')} = ?`, [id]));
        for (const [rowid, text] of r) {
          let e = {};
          try { e = text ? JSON.parse(text) : {}; } catch (_e) { e = {}; }
          if (!e || typeof e !== 'object' || Array.isArray(e)) e = {};
          if (heads.length) e.dokument = Array.from(new Set(heads)); else delete e.dokument;
          await ctx.engine.run('update data set egenskaper = ? where rowid = ?', [Object.keys(e).length ? JSON.stringify(e) : null, rowid]);
        }
      }
    }
    /** The facts (`egenskaper`) of areas as they are now, for an undo to put back exactly: JSON {objektid: text or null}. */
    async function factsOf(ctx, ids) {
      const out = {};
      if (!hasColumn(ctx, 'egenskaper')) return JSON.stringify(out);
      for (const id of Array.from(new Set(ids.map(keyOf).filter(Boolean)))) {
        const r = rowsOf(await ctx.engine.exec(`select egenskaper from data where ${KEY('objektid')} = ? limit 1`, [id]))[0];
        if (r) out[id] = r[0] === undefined ? null : r[0];
      }
      return JSON.stringify(out);
    }
    /** After a change of links: the areas' facts put back as an undo gives them (`p.egenskaper`), else made anew from the links. */
    async function areaFacts(ctx, ids, p) {
      const given = parse(p && p.egenskaper);
      if (!given || typeof given !== 'object' || Array.isArray(given)) return refreshAreaDocs(ctx, ids);
      if (!hasColumn(ctx, 'egenskaper')) return undefined;
      for (const [id, text] of Object.entries(given)) await ctx.engine.run(`update data set egenskaper = ? where ${KEY('objektid')} = ?`, [text === undefined ? null : text, keyOf(id)]);
      return undefined;
    }

    /** The columns an area's attributes may change: a detailed plan's provision fields, else a comprehensive plan's. */
    // The place in the plan's drawing order (`ordning`) may be set on any plan's object (the list in the plan view's inspector).
    const fieldsOf = (ctx) => (isDp(ctx) ? DP_FIELDS.concat(['objekttyp']) : AREA_FIELDS.concat(['tema', 'lager', 'fil'])).concat(['ordning']);
    /** An object's facts (`egenskaper`) as JSON text of an object, or '' when there are none; anything else is refused. */
    function factsText(v) {
      const o = typeof v === 'string' ? parse(v) : v;
      if (o === '' || o === null || o === undefined) return '';
      if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error(t('plan.edit.err.facts'));
      return Object.keys(o).length ? JSON.stringify(o) : '';
    }

    // A step's result says in `bookmarks` how many sections came, went or got another heading or type: a GeoPackage has those, not the text (data/geo-edit).
    // ---- operations: sections ---------------------------------------------------------------------------------
    /** A step written as SQL or R is a comment: the edit's name and what it changed. */
    const noteOf = (op, p) => (op === 'plan_facts_set' ? factsNote(p) : `${t('op.' + op)}: ${str(p.avsnitt || p.objektid || (parse(p.row) || {}).objektid)}`);
    const comment = (op) => (p) => [ops.remark('-- ', noteOf(op, p))];
    const rComment = (op) => (p) => ops.remark('# ', noteOf(op, p));

    ops.define({
      id: 'plan_section_set', group: 'plan', manualPreview: true,
      params: [{ name: 'avsnitt', type: 'text', required: true }, { name: 'dokument', type: 'text' }, { name: 'rubrik', type: 'text' }, { name: 'text', type: 'lines' }, { name: 'typ', type: 'text' }, { name: 'egenskaper', type: 'lines' }],
      async inverse(ctx, p) {
        await ensureTables(ctx.engine);
        const s = await sectionOrFail(ctx.engine, p.avsnitt, p.dokument);
        const ids = (await linksOf(ctx.engine, s.avsnitt, s.dokument)).map((l) => l.objektid);
        return { op: 'plan_section_set', params: { avsnitt: s.avsnitt, dokument: s.dokument, rubrik: s.rubrik, text: s.text, typ: s.typ, egenskaper: await factsOf(ctx, ids) } };
      },
      async apply(ctx, p) {
        await ensureTables(ctx.engine);
        const s = await sectionOrFail(ctx.engine, p.avsnitt, p.dokument);
        const next = { rubrik: p.rubrik === undefined ? s.rubrik : cleanLine(p.rubrik), text: p.text === undefined ? s.text : cleanText(p.text), typ: p.typ === undefined ? s.typ : cleanLine(p.typ) };
        await ctx.engine.run(`update ${SECTIONS} set rubrik = ?, text = ?, typ = ? where avsnitt = ? and coalesce(dokument, '') = ?`, [next.rubrik, next.text, next.typ, s.avsnitt, s.dokument]);
        const bookmarks = next.rubrik !== s.rubrik || next.typ !== s.typ ? { bookmarks: 1 } : {};
        // The links carry the section's type (dokumentavsnitt.avsnittstyp_varde).
        if (next.typ !== s.typ) await ctx.engine.run(`update ${LINKS} set typ = ? where avsnitt = ? and coalesce(dokument, '') = ?`, [next.typ, s.avsnitt, s.dokument]);
        if (next.rubrik !== s.rubrik || p.egenskaper) await areaFacts(ctx, (await linksOf(ctx.engine, s.avsnitt, s.dokument)).map((l) => l.objektid), p);
        return Object.assign({ rows: 1 }, bookmarks);
      },
      toSQL: comment('plan_section_set'), toR: rComment('plan_section_set'),
    });

    ops.define({
      id: 'plan_section_add', group: 'plan', manualPreview: true,
      params: [{ name: 'avsnitt', type: 'text', required: true }, { name: 'dokument', type: 'text' }, { name: 'rubrik', type: 'text' }, { name: 'text', type: 'lines' }, { name: 'typ', type: 'text' }, { name: 'ordning', type: 'text' }, { name: 'after', type: 'text' }, { name: 'links', type: 'lines' }, { name: 'egenskaper', type: 'lines' }],
      async inverse(ctx, p) {
        const ids = (Array.isArray(parse(p.links)) ? parse(p.links) : []).map((l) => idOf(l && typeof l === 'object' ? l.objektid : l));
        return { op: 'plan_section_delete', params: { avsnitt: str(p.avsnitt), dokument: str(p.dokument), egenskaper: await factsOf(ctx, ids) } };
      },
      async apply(ctx, p) {
        await ensureTables(ctx.engine);
        const avsnitt = str(p.avsnitt).trim();
        if (!validBookmark(avsnitt)) throw new Error(t('plan.edit.err.bookmark', { name: avsnitt }));
        const taken = rowsOf(await ctx.engine.exec(`select 1 from ${SECTIONS} where lower(avsnitt) = ? limit 1`, [avsnitt.toLowerCase()]));
        if (taken.length) throw new Error(t('plan.edit.err.bookmark.taken', { name: avsnitt }));
        const dokument = str(p.dokument) || await defaultDocument(ctx.engine);
        let ordning = Number(p.ordning);
        if (!Number.isFinite(ordning) || p.ordning === '' || p.ordning === undefined || p.ordning === null) {
          const after = p.after ? await findSection(ctx.engine, p.after, dokument) : null;
          if (after) {
            ordning = after.ordning + 1;
            await ctx.engine.run(`update ${SECTIONS} set ordning = ordning + 1 where ordning >= ?`, [ordning]);
          } else ordning = Number(rowsOf(await ctx.engine.exec(`select coalesce(max(ordning), -1) + 1 from ${SECTIONS}`))[0][0]) || 0;
        }
        const typ = cleanLine(p.typ);
        await ctx.engine.run(`insert into ${SECTIONS} (avsnitt, dokument, rubrik, text, typ, ordning) values (?, ?, ?, ?, ?, ?)`, [avsnitt, dokument, cleanLine(p.rubrik), cleanText(p.text), typ, ordning]);
        const links = (Array.isArray(parse(p.links)) ? parse(p.links) : []).map((l) => (l && typeof l === 'object' ? { objektid: idOf(l.objektid), typ: str(l.typ) || typ, kalla: str(l.kalla) } : { objektid: idOf(l), typ, kalla: '' }));
        for (const l of links) await insertLink(ctx.engine, Object.assign({ avsnitt, dokument }, l));
        await areaFacts(ctx, links.map((l) => l.objektid), p);
        return { rows: 1, links: links.length, avsnitt, dokument, bookmarks: 1 };
      },
      toSQL: comment('plan_section_add'), toR: rComment('plan_section_add'),
    });

    ops.define({
      id: 'plan_section_delete', group: 'plan', manualPreview: true,
      params: [{ name: 'avsnitt', type: 'text', required: true }, { name: 'dokument', type: 'text' }, { name: 'egenskaper', type: 'lines' }],
      async inverse(ctx, p) {
        await ensureTables(ctx.engine);
        const s = await sectionOrFail(ctx.engine, p.avsnitt, p.dokument);
        const links = await linksOf(ctx.engine, s.avsnitt, s.dokument);
        return { op: 'plan_section_add', params: Object.assign({}, s, { links: JSON.stringify(links), egenskaper: await factsOf(ctx, links.map((l) => l.objektid)) }) };
      },
      async apply(ctx, p) {
        await ensureTables(ctx.engine);
        const s = await sectionOrFail(ctx.engine, p.avsnitt, p.dokument);
        const linked = await linksOf(ctx.engine, s.avsnitt, s.dokument);
        await ctx.engine.run(`delete from ${LINKS} where avsnitt = ? and coalesce(dokument, '') = ?`, [s.avsnitt, s.dokument]);
        await ctx.engine.run(`delete from ${SECTIONS} where avsnitt = ? and coalesce(dokument, '') = ?`, [s.avsnitt, s.dokument]);
        await areaFacts(ctx, linked.map((l) => l.objektid), p);
        return { rows: 1, links: linked.length, bookmarks: 1 };
      },
      toSQL: comment('plan_section_delete'), toR: rComment('plan_section_delete'),
    });

    // ---- operations: links ------------------------------------------------------------------------------------
    ops.define({
      id: 'plan_link', group: 'plan', manualPreview: true,
      params: [{ name: 'avsnitt', type: 'text', required: true }, { name: 'dokument', type: 'text' }, { name: 'objekt', type: 'lines' }, { name: 'typ', type: 'text' }, { name: 'links', type: 'lines' }, { name: 'egenskaper', type: 'lines' }],
      async inverse(ctx, p) {
        await ensureTables(ctx.engine);
        const had = new Set((await linksOf(ctx.engine, p.avsnitt, p.dokument)).map((l) => keyOf(l.objektid)));
        const wanted = Array.from(new Set(linkRows(p, '').map((l) => l.objektid).filter((id) => !had.has(keyOf(id)))));
        return { op: 'plan_unlink', params: { avsnitt: str(p.avsnitt), dokument: str(p.dokument), objekt: JSON.stringify(wanted), egenskaper: await factsOf(ctx, wanted) } };
      },
      async apply(ctx, p) {
        await ensureTables(ctx.engine);
        const s = await sectionOrFail(ctx.engine, p.avsnitt, p.dokument);
        const had = new Set((await linksOf(ctx.engine, s.avsnitt, s.dokument)).map((l) => keyOf(l.objektid)));
        let added = 0; const ids = [];
        for (const l of linkRows(p, s.typ)) {
          if (had.has(keyOf(l.objektid))) continue;
          had.add(keyOf(l.objektid)); ids.push(l.objektid);
          await insertLink(ctx.engine, { avsnitt: s.avsnitt, objektid: l.objektid, dokument: s.dokument, typ: l.typ, kalla: l.kalla });
          added++;
        }
        await areaFacts(ctx, ids, p);
        return { rows: added };
      },
      toSQL: comment('plan_link'), toR: rComment('plan_link'),
    });
    /** The links an operation names: `links` [{objektid, typ}] as they were, else `objekt` (ids) with the type given or the section's. */
    function linkRows(p, typ) {
      const given = parse(p.links);
      if (Array.isArray(given) && given.length) return given.map((l) => (l && typeof l === 'object' ? { objektid: idOf(l.objektid), typ: str(l.typ) || str(p.typ) || typ, kalla: str(l.kalla) } : { objektid: idOf(l), typ: str(p.typ) || typ, kalla: '' }));
      return objektList(p.objekt).map((x) => ({ objektid: x, typ: str(p.typ) || typ, kalla: '' }));
    }

    ops.define({
      id: 'plan_unlink', group: 'plan', manualPreview: true,
      params: [{ name: 'avsnitt', type: 'text', required: true }, { name: 'dokument', type: 'text' }, { name: 'objekt', type: 'lines' }, { name: 'egenskaper', type: 'lines' }],
      async inverse(ctx, p) {
        await ensureTables(ctx.engine);
        const wanted = new Set(objektList(p.objekt).map(keyOf));
        const removed = (await linksOf(ctx.engine, p.avsnitt, p.dokument)).filter((l) => wanted.has(keyOf(l.objektid)));
        return { op: 'plan_link', params: { avsnitt: str(p.avsnitt), dokument: str(p.dokument), links: JSON.stringify(removed), egenskaper: await factsOf(ctx, removed.map((l) => l.objektid)) } };
      },
      async apply(ctx, p) {
        await ensureTables(ctx.engine);
        const s = await sectionOrFail(ctx.engine, p.avsnitt, p.dokument);
        const ids = objektList(p.objekt);
        let removed = 0;
        for (const id of ids) removed += await ctx.engine.run(`delete from ${LINKS} where avsnitt = ? and coalesce(dokument, '') = ? and ${KEY('objektid')} = ?`, [s.avsnitt, s.dokument, keyOf(id)]);
        await areaFacts(ctx, ids, p);
        return { rows: removed };
      },
      toSQL: comment('plan_unlink'), toR: rComment('plan_unlink'),
    });
    /** Object ids from a list, the whole plan ('') kept when the list is JSON. */
    function objektList(v) {
      const p = parse(v);
      return (Array.isArray(p) ? p.map(str) : list(v)).map(idOf);
    }

    // ---- operations: areas ------------------------------------------------------------------------------------
    ops.define({
      id: 'plan_area_add', group: 'plan', manualPreview: true,
      // `rows` adds several rows at once (the uses of a use area put back by an undo); `egenskaper` puts back other rows' facts.
      params: [{ name: 'row', type: 'lines' }, { name: 'rows', type: 'lines' }, { name: 'links', type: 'lines' }, { name: 'egenskaper', type: 'lines' }],
      async inverse(_ctx, p) {
        const many = parse(p.rows);
        if (Array.isArray(many) && many.length) return { op: 'plan_area_delete', params: { objektid: str(many[0] && many[0].objektid), area: '1' } };
        const row = parse(p.row) || {};
        return { op: 'plan_area_delete', params: { objektid: str(row.objektid) } };
      },
      async apply(ctx, p) {
        requireArea(ctx);
        const many = parse(p.rows);
        if (Array.isArray(many) && many.length) {
          for (const r of many) await addRow(ctx, r, {});
          if (isDp(ctx) && p.egenskaper) await areaFacts(ctx, [], p);
          await refreshMeta(ctx);
          return { rows: many.length, objektid: str(many[0].objektid) };
        }
        if (!p.row) throw new Error(t('plan.edit.err.id'));
        const id = await addRow(ctx, parse(p.row) || {}, p);
        await refreshMeta(ctx);
        return { rows: 1, objektid: id };
      },
      toSQL: comment('plan_area_add'), toR: rComment('plan_area_add'),
    });
    /** One row of plan_area_add, with its links (a comprehensive plan's). @returns {Promise<string>} its objektidentitet */
    async function addRow(ctx, given, p) {
      // A detailed plan has no plan description, and so no side tables for it.
      if (!isDp(ctx)) await ensureTables(ctx.engine);
      const row = Object.assign({}, given || {});
      const id = idOf(row.objektid);
      if (!id) throw new Error(t('plan.edit.err.id'));
      // An object of a detailed plan has its object type (a comprehensive plan's area of a theme has none).
      if (isDp(ctx) && !plan.OBJECT_TYPES.includes(str(row.objekttyp))) throw new Error(t('plan.edit.err.notdp'));
      if (await areaOf(ctx, id)) throw new Error(t('plan.edit.err.id.taken', { id }));
      row.objektid = id;
      if (row.geometri !== null && row.geometri !== undefined && row.geometri !== '') {
        const g = checkGeometry(row.geometri);
        fitsRow(ctx, g, row);
        row.geometri = JSON.stringify(g);
        row.geometrityp = g.type;
      } else { row.geometri = null; row.geometrityp = row.geometrityp || ''; }
      if (row.ordning === undefined || row.ordning === null || row.ordning === '') row.ordning = Number(rowsOf(await ctx.engine.exec('select coalesce(max(ordning), -1) + 1 from data'))[0][0]) || 0;
      const names = ctx.columns.map((c) => c.name);
      await ctx.engine.run(`insert into data (${names.map(q).join(', ')}) values (${names.map(() => '?').join(', ')})`, names.map((n) => (row[n] === undefined || row[n] === '' ? null : row[n])));
      const links = Array.isArray(parse(p.links)) && !isDp(ctx) ? parse(p.links) : [];
      for (const l of links) await insertLink(ctx.engine, Object.assign({}, l, { objektid: l.objektid || id }));
      if (links.length) await areaFacts(ctx, [id], p);
      // A detailed plan's property provisions put back as they were linked to this use (an undo of its removal).
      else if (isDp(ctx) && p.egenskaper) await areaFacts(ctx, [], p);
      return id;
    }

    ops.define({
      id: 'plan_area_set', group: 'plan', manualPreview: true,
      params: [{ name: 'objektid', type: 'text', required: true }, { name: 'fields', type: 'lines', required: true }],
      async inverse(ctx, p) {
        requireArea(ctx);
        const a = await areaOrFail(ctx, p.objektid);
        const fields = {};
        for (const k of Object.keys(parse(p.fields) || {})) if (fieldsOf(ctx).includes(k) && hasColumn(ctx, k)) fields[k] = a[k] === null || a[k] === undefined ? '' : a[k];
        return { op: 'plan_area_set', params: { objektid: str(a.objektid), fields: JSON.stringify(fields) } };
      },
      async apply(ctx, p) {
        requireArea(ctx);
        const a = await areaOrFail(ctx, p.objektid);
        const fields = parse(p.fields) || {};
        const keys = Object.keys(fields).filter((k) => fieldsOf(ctx).includes(k) && hasColumn(ctx, k));
        if (!keys.length) return { rows: 0 };
        // A change of kind only between the kinds that may change (KIND_SWAP, a group outside NO_GROUP), with a geometry that fits.
        const g = a.geometri ? checkGeometry(a.geometri) : null;
        if (keys.includes('objekttyp') && str(fields.objekttyp) !== str(a.objekttyp)) {
          if (!KIND_SWAP.has(str(fields.objekttyp)) || !KIND_SWAP.has(str(a.objekttyp))) throw new Error(t('plan.kind.err.dp'));
          if (g) fitsRow(ctx, g, Object.assign({}, a, { objekttyp: str(fields.objekttyp) }));
        }
        if (keys.includes('tema') && plan.themeKey(fields.tema) !== plan.themeKey(a.tema)) {
          if (NO_GROUP.has(plan.themeKey(fields.tema)) || NO_GROUP.has(plan.themeKey(a.tema))) throw new Error(t('plan.kind.err.op'));
          if (g) fitsLayer(g, keys.includes('lager') ? str(fields.lager) : a.lager, str(fields.tema));
        }
        const whole = (v) => { const n = v === null || v === undefined || v === '' ? NaN : Number(v); return Number.isFinite(n) ? String(Math.trunc(n)) : ''; };
        const values = keys.map((k) => { const v = k === 'ordning' ? whole(fields[k]) : k === 'underkant' || k === 'overkant' ? heightIn(fields[k]) : k === 'egenskaper' ? factsText(fields[k]) : k === 'precisering' || k === 'etikett' ? cleanText(fields[k]) : cleanLine(fields[k]); return v === '' ? null : v; });
        await ctx.engine.run(`update data set ${keys.map((k) => q(k) + ' = ?').join(', ')} where objektid = ?`, values.concat([a.objektid]));
        return { rows: 1 };
      },
      toSQL: comment('plan_area_set'), toR: rComment('plan_area_set'),
    });

    /** Colours of a comprehensive plan's areas from JSON [[colour, [objektid …]] …], '' for the app's own. @param {any} v @returns {Array<[string, string[]]>} */
    const colourSets = (v) => (Array.isArray(parse(v)) ? parse(v) : []).filter((x) => Array.isArray(x) && Array.isArray(x[1])).map((x) => [str(x[0]) && catalog.colorText(x[0]), x[1].map(str)]);
    ops.define({
      id: 'plan_area_colours', group: 'plan', manualPreview: true,
      params: [{ name: 'farger', type: 'lines', required: true }],
      async inverse(ctx, p) {
        requireArea(ctx);
        const wanted = new Set(colourSets(p.farger).flatMap(([, ids]) => ids)); const by = new Map();
        for (const [id, colour] of rowsOf(await ctx.engine.exec(`select objektid, ${hasColumn(ctx, 'farg') ? "coalesce(farg, '')" : "''"} from data`))) if (wanted.has(str(id))) by.set(str(colour), (by.get(str(colour)) || []).concat(str(id)));
        return { op: 'plan_area_colours', params: { farger: JSON.stringify(Array.from(by.entries())) } };
      },
      async apply(ctx, p) {
        requireArea(ctx);
        await ensureColour(ctx);
        let rows = 0;
        for (const [colour, ids] of colourSets(p.farger)) for (let i = 0; i < ids.length; i += 500) { const some = ids.slice(i, i + 500); rows += Number(await ctx.engine.run(`update data set farg = ? where objektid in (${some.map(() => '?').join(', ')})`, [colour].concat(some))) || 0; }
        return { rows };
      },
      toSQL: (p) => [ops.remark('-- ', `${t('op.plan_area_colours')}: ${colourSets(p.farger).map(([c, ids]) => `${c || '–'} (${ids.length})`).join(', ')}`)],
      toR: (p) => ops.remark('# ', `${t('op.plan_area_colours')}: ${colourSets(p.farger).map(([c, ids]) => `${c || '–'} (${ids.length})`).join(', ')}`),
    });

    ops.define({
      id: 'plan_area_geometry', group: 'plan', manualPreview: true,
      params: [{ name: 'objektid', type: 'text', required: true }, { name: 'geometri', type: 'lines', required: true }],
      async inverse(ctx, p) {
        requireArea(ctx);
        const a = await areaOrFail(ctx, p.objektid);
        return { op: 'plan_area_geometry', params: { objektid: str(a.objektid), geometri: str(a.geometri) } };
      },
      async apply(ctx, p) {
        requireArea(ctx);
        const a = await areaOrFail(ctx, p.objektid);
        const g = checkGeometry(p.geometri);
        fitsRow(ctx, g, a);
        // A use area with several uses changes as one: every use on its geometry gets the new one.
        const all = await areaRowsOf(ctx, a);
        for (const r of all) {
          if (hasColumn(ctx, 'geometrityp')) await ctx.engine.run('update data set geometri = ?, geometrityp = ? where objektid = ?', [JSON.stringify(g), g.type, r.objektid]);
          else await ctx.engine.run('update data set geometri = ? where objektid = ?', [JSON.stringify(g), r.objektid]);
        }
        return { rows: all.length };
      },
      toSQL: comment('plan_area_geometry'), toR: rComment('plan_area_geometry'),
    });

    ops.define({
      id: 'plan_area_delete', group: 'plan', manualPreview: true,
      // `area` '1': the whole area of a detailed plan, every use on its geometry (else the row alone, one use of several).
      params: [{ name: 'objektid', type: 'text', required: true }, { name: 'area', type: 'text' }],
      async inverse(ctx, p) {
        requireArea(ctx);
        const a = await areaOrFail(ctx, p.objektid);
        if (isDp(ctx)) {
          const all = str(p.area) === '1' ? await areaRowsOf(ctx, a) : [a];
          // The property provisions linked to the uses that go are put back as they were.
          const linked = await linkedFacts(ctx, all.map((r) => str(r.objektid)));
          const extra = Object.keys(linked).length ? { egenskaper: JSON.stringify(linked) } : {};
          return { op: 'plan_area_add', params: Object.assign(all.length > 1 ? { rows: JSON.stringify(all) } : { row: JSON.stringify(a) }, extra) };
        }
        await ensureTables(ctx.engine);
        const links = rowsOf(await ctx.engine.exec(`select avsnitt, coalesce(dokument, ''), coalesce(typ, ''), coalesce(kalla, ''), objektid from ${LINKS} where ${KEY('objektid')} = ? order by rowid`, [keyOf(a.objektid)])).map((r) => ({ avsnitt: str(r[0]), dokument: str(r[1]), typ: str(r[2]), kalla: str(r[3]), objektid: str(r[4]) }));
        return { op: 'plan_area_add', params: { row: JSON.stringify(a), links: JSON.stringify(links), egenskaper: await factsOf(ctx, [idOf(a.objektid)]) } };
      },
      async apply(ctx, p) {
        requireArea(ctx);
        const a = await areaOrFail(ctx, p.objektid);
        let links = 0;
        if (!isDp(ctx)) { await ensureTables(ctx.engine); links = await ctx.engine.run(`delete from ${LINKS} where ${KEY('objektid')} = ?`, [keyOf(a.objektid)]); }
        const all = isDp(ctx) && str(p.area) === '1' ? await areaRowsOf(ctx, a) : [a];
        for (const r of all) await ctx.engine.run('delete from data where objektid = ?', [r.objektid]);
        // Links kept whole (BFS 2020:5 2 kap. 7 §): no property provision stays linked to a use that is gone.
        if (isDp(ctx)) links = Object.keys(await dropLinks(ctx, all.map((r) => str(r.objektid)))).length;
        await refreshMeta(ctx);
        return { rows: all.length, links };
      },
      toSQL: comment('plan_area_delete'), toR: rComment('plan_area_delete'),
    });

    // ---- a change set: several edits as one step (the plan's AI panel, ui/bearbeta/plan-ai) ------------------------------
    /** The edits a change set may hold, and nothing else. */
    const STEPS = ['plan_section_set', 'plan_section_add', 'plan_section_delete', 'plan_link', 'plan_unlink', 'plan_area_add', 'plan_area_set', 'plan_area_geometry', 'plan_area_delete', 'plan_facts_set'];
    /** A change set's steps [{op, params}] from JSON, each one of STEPS. @param {any} v @returns {Array<{op: string, params: Record<string, any>}>} */
    function stepsOf(v) {
      const list = parse(v);
      if (!Array.isArray(list)) throw new Error(t('plan.edit.err.steps'));
      return list.map((s, i) => {
        if (!s || typeof s !== 'object' || !STEPS.includes(s.op) || !s.params || typeof s.params !== 'object') throw new Error(t('plan.edit.err.step', { n: i + 1 }));
        return { op: s.op, params: Object.assign({}, s.params) };
      });
    }
    /**
     * Run steps on a copy of the plan, as recipes.apply would run them one by one: each step's inverse taken just before it runs,
     * then what it gave, or the error that stopped it (a step that fails is left out and the next tried). The plan is not touched.
     * @param {any} engine the plan's @param {any[]} columns @param {Array<{op: string, params: any}>} steps
     * @returns {Promise<Array<{op: string, ok: boolean, inverse?: any, result?: any, error?: string}>>}
     */
    async function trial(engine, columns, steps) {
      const copy = new sqlite.SqliteEngine();
      await copy.start();
      try {
        await copy.open(await engine.export());
        // Without a dataset id the steps keep `_meta.plan` of the copy only (refreshMeta).
        const ctx = ops.makeContext(copy, columns);
        const out = [];
        for (const s of steps) {
          const op = ops.get(s.op);
          try {
            await copy.run('savepoint dm_trial');
            const inverse = await op.inverse(ctx, s.params);
            const result = await op.apply(ctx, s.params);
            await copy.run('release dm_trial');
            out.push({ op: s.op, ok: true, inverse, result });
          } catch (err) {
            try { await copy.run('rollback to dm_trial'); await copy.run('release dm_trial'); } catch (_e) { /* already closed */ }
            out.push({ op: s.op, ok: false, error: String((err && err.message) || err) });
          }
        }
        return out;
      } finally { copy.terminate(); }
    }
    ops.define({
      id: 'plan_changeset', group: 'plan', manualPreview: true,
      params: [{ name: 'steps', type: 'lines', required: true }, { name: 'provenance', type: 'lines' }],
      // The inverse of the whole: every step's own, taken on a copy in turn and run backwards; a step that fails stops it all.
      async inverse(ctx, p) {
        const done = await trial(ctx.engine, ctx.columns, stepsOf(p.steps));
        const bad = done.find((d) => !d.ok);
        if (bad) throw new Error(bad.error);
        return { op: 'plan_changeset', params: { steps: JSON.stringify(done.map((d) => d.inverse).reverse()) } };
      },
      async apply(ctx, p) {
        const steps = stepsOf(p.steps);
        let rows = 0; let bookmarks = 0;
        for (const s of steps) { const r = await ops.get(s.op).apply(ctx, s.params); rows += Number(r && r.rows) || 0; bookmarks += Number(r && r.bookmarks) || 0; }
        return Object.assign({ rows, steps: steps.length }, bookmarks ? { bookmarks } : {});
      },
      toSQL: (p) => [ops.remark('-- ', `${t('op.plan_changeset')}: ${stepsOf(p.steps).map((s) => noteOf(s.op, s.params)).join('; ')}`)],
      toR: (p) => ops.remark('# ', `${t('op.plan_changeset')}: ${stepsOf(p.steps).map((s) => noteOf(s.op, s.params)).join('; ')}`),
    });

    // ---- rows written whole (a merge of two copies of the plan, data/plan-merge) -----------------------------------------
    /** The tables a merge may write, and nothing else. */
    const ROW_TABLES = ['data', SECTIONS, LINKS];
    /** The rows to write [{table, rowid, row}], row null for one removed. @param {any} v */
    function rowPatch(v) {
      const list = parse(v);
      if (!Array.isArray(list) || list.some((x) => !x || !ROW_TABLES.includes(x.table) || !Number.isInteger(x.rowid))) throw new Error(t('plan.edit.err.steps'));
      return list;
    }
    ops.define({
      id: 'plan_rows', group: 'plan', manualPreview: true, internal: true,
      params: [{ name: 'patch', type: 'lines', required: true }, { name: 'facts', type: 'lines' }],
      // The same rows and facts as they are now.
      async inverse(ctx, p) {
        const back = [];
        for (const x of rowPatch(p.patch)) {
          let r = null;
          try { r = (await ctx.engine.exec(`select * from ${x.table} where rowid = ?`, [x.rowid]))[0]; } catch (_err) { r = null; }
          back.push({ table: x.table, rowid: x.rowid, row: r && r.values[0] ? Object.fromEntries(r.columns.map((c, i) => [c, r.values[0][i]])) : null });
        }
        const info = await planInfo(ctx.engine); const facts = parse(p.facts) || {};
        return { op: 'plan_rows', params: { patch: JSON.stringify(back.reverse()), facts: JSON.stringify(Object.fromEntries(Object.keys(facts).map((k) => [k, info[k] === undefined ? null : info[k]]))) } };
      },
      async apply(ctx, p) {
        const patch = rowPatch(p.patch);
        if (patch.some((x) => x.table !== 'data')) await ensureTables(ctx.engine);
        if (patch.some((x) => x.table === 'data' && x.row && 'farg' in x.row)) await ensureColour(ctx);
        for (const x of patch) {
          await ctx.engine.run(`delete from ${x.table} where rowid = ?`, [x.rowid]);
          if (!x.row) continue;
          const cols = Object.keys(x.row);
          await ctx.engine.run(`insert into ${x.table} (rowid, ${cols.map(q).join(', ')}) values (?, ${cols.map(() => '?').join(', ')})`, [x.rowid, ...cols.map((c) => x.row[c])]);
        }
        const info = await planInfo(ctx.engine);
        for (const [k, v] of Object.entries(parse(p.facts) || {})) if (v === null) delete info[k]; else info[k] = v;
        await ctx.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['plan', JSON.stringify(info)]);
        await refreshMeta(ctx); const bookmarks = patch.filter((x) => x.table === SECTIONS).length;
        return Object.assign({ rows: patch.length }, bookmarks ? { bookmarks } : {});
      },
      toSQL: () => ['-- ' + t('op.plan_rows')], toR: () => '# ' + t('op.plan_rows'),
    });

    // ---- the plan's own facts (status, dates, genomförandetid …; ui/bearbeta/plan-facts) ----------------------------------
    /** The facts that may be changed: words about the plan, never its kind, identity, system or what the app counts (data/op-model has the comprehensive plan's). */
    const FACTS = ['beteckning', 'namn', 'syfte', 'status', 'datumStatusforandring', 'diarienummer', 'beslutstyp', 'datumPaborjat', 'datumAntagande', 'datumLagakraft', 'datumPlanhandelse', 'genomforandetid', 'genomforandetidStartar', 'instans', 'typ', 'planbeskrivning', 'anvandbarhet', 'beskrivningAnvandbarhet', 'anteckning', 'datumOverklagat', 'beslutandeOrganisation', 'beslutandeOrgnr', 'beslutsinstans', 'digitaltUrsprung', 'digitaliseringsbeskrivning', 'underlag', 'beslutId'];
    /** The underlag of a comprehensive plan: a kind and its documents' references, words only. */
    const underlagIn = (v) => (Array.isArray(v) ? v : []).filter((u) => u && typeof u === 'object').map((u) => ({ typ: cleanLine(u.typ), dokument: (Array.isArray(u.dokument) ? u.dokument : []).map((d) => (d && typeof d === 'object' ? Object.fromEntries(Object.entries(d).filter(([k]) => /^[A-Za-z]+$/.test(k)).map(([k, x]) => [k, cleanLine(x)])) : cleanLine(d))) }));
    const TEXT_FACTS = new Set(['syfte', 'anteckning', 'digitaliseringsbeskrivning']);
    const factIn = (k, x) => (x === null ? null : k === 'underlag' ? underlagIn(x) : k === 'digitaltUrsprung' ? (typeof x === 'boolean' ? x : null) : TEXT_FACTS.has(k) ? cleanText(x) : cleanLine(x));
    /** Data of words, lists and objects alone, as it comes out of the plan's own files; everything else is left out. @param {any} v @param {number} [deep] */
    const plainIn = (v, deep = 0) => (typeof v === 'string' ? cleanText(v) : typeof v === 'number' || typeof v === 'boolean' ? v : deep > 6 || !v || typeof v !== 'object' ? null
      : Array.isArray(v) ? v.map((x) => plainIn(x, deep + 1)).filter((x) => x !== null) : Object.fromEntries(Object.entries(v).filter(([k]) => /^[A-Za-z]+$/.test(k)).map(([k, x]) => [k, plainIn(x, deep + 1)]).filter(([, x]) => x !== null)));
    /** The facts that are more than words, each cleaned by what the national specification has (data/plan-exchange). */
    const FACT_FORMS = { beslutslista: (v) => (Array.isArray(v) ? plainIn(v) : []), andring: (v) => (v && typeof v === 'object' && !Array.isArray(v) ? plainIn(v) : null),
      handlingar: (v) => exchange.documents(v), kvalitet: (v) => exchange.quality(v), lagesbestamning: (v) => exchange.position(v) };
    const factsIn = (v) => {
      const o = parse(v);
      if (!o || typeof o !== 'object' || Array.isArray(o) || Object.keys(o).some((k) => !FACTS.includes(k) && !FACT_FORMS[k])) throw new Error(t('plan.edit.err.facts'));
      return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, x !== null && FACT_FORMS[k] ? FACT_FORMS[k](x) : factIn(k, x)]));
    };
    const factsNote = (p) => `${t('op.plan_facts_set')}: ${Object.keys(factsIn(p.facts)).join(', ')}`;
    ops.define({
      id: 'plan_facts_set', group: 'plan', manualPreview: true,
      params: [{ name: 'facts', type: 'lines', required: true }],
      // A fact the plan did not have goes again (null).
      async inverse(ctx, p) {
        const info = await planInfo(ctx.engine);
        return { op: 'plan_facts_set', params: { facts: JSON.stringify(Object.fromEntries(Object.keys(factsIn(p.facts)).map((k) => [k, info[k] === undefined ? null : info[k]]))) } };
      },
      async apply(ctx, p) {
        const info = await planInfo(ctx.engine);
        for (const [k, v] of Object.entries(factsIn(p.facts))) if (v === null) delete info[k]; else info[k] = v;
        await ctx.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['plan', JSON.stringify(info)]);
        await refreshMeta(ctx);
        return { rows: 0 };
      },
      toSQL: (p) => [ops.remark('-- ', factsNote(p))], toR: (p) => ops.remark('# ', factsNote(p)),
    });

    // ---- the edits, as the view and the tests make them ---------------------------------------------------------
    /** What to ask before a plan is changed (askFirst), by the plan's id. @type {Map<string, () => Promise<boolean>>} */
    const asks = new Map();
    /** Asked before every edit of the plan made here: with a no the plan stays as it is and the edit throws `KeptAsIs`. @param {string} id @param {(() => Promise<boolean>)|null} fn null: ask no more */
    const askFirst = (id, fn) => { if (fn) asks.set(id, fn); else asks.delete(id); };
    /** Apply an edit as a recipe step and save the plan at once (the view draws it again from the saved plan). */
    async function run(id, op, params) {
      const recipes = D.require('data/recipes');
      const ask = asks.get(id);
      if (ask && !(await ask())) { const err = new Error(t('plan.edit.adopted.kept')); err.name = 'KeptAsIs'; throw err; }
      const result = await recipes.apply(id, op, params);
      await datasets.flushSaves();
      return result;
    }
    /** Change facts of the plan ({status, datumLagakraft, genomforandetid …}) as one step of its log. @param {string} id @param {Record<string, any>} facts */
    const setFacts = (id, facts) => run(id, 'plan_facts_set', { facts: JSON.stringify(facts) });
    /** Undo the plan's last edit (or any step) with the app's undo, saved at once. @param {string} id @returns {Promise<string>} its label */
    async function undo(id) {
      const label = await D.require('data/recipes').undo(id);
      await datasets.flushSaves();
      return label;
    }
    /** Do again the last change undone (B-129). @param {string} id @returns {Promise<string>} its label */
    async function redo(id) {
      const label = await D.require('data/recipes').redo(id);
      await datasets.flushSaves();
      return label;
    }
    /** Remove several areas at once, as one step of the plan's log (B-129). @param {string} id @param {string[]} objektids */
    async function deleteAreas(id, objektids) {
      if (objektids.length === 1) return deleteArea(id, objektids[0]);
      const handle = await datasets.ensureOpen(id);
      const ctx = ops.makeContext(handle.engine, handle.columns);
      const dp = isDp(ctx);
      // A detailed plan's use area goes with all its uses: one step for each area, not for each use on it.
      const gone = new Set(); const steps = [];
      for (const objektid of objektids) {
        if (gone.has(pg.idKey(objektid))) continue;
        const a = await areaOrFail(ctx, objektid);
        for (const r of dp ? await areaRowsOf(ctx, a) : [a]) gone.add(pg.idKey(r.objektid));
        steps.push({ op: 'plan_area_delete', params: dp ? { objektid: str(a.objektid), area: '1' } : { objektid: str(a.objektid) } });
      }
      return applyChanges(id, steps, { tool: 'plan-edit', at: new Date().toISOString() });
    }
    /**
     * Change a section's heading, text or type. @param {string} id @param {{avsnitt: string, dokument?: string}} key
     * @param {{rubrik?: string, text?: string, typ?: string}} values
     */
    const editSection = (id, key, values) => run(id, 'plan_section_set', Object.assign({ avsnitt: key.avsnitt, dokument: str(key.dokument) }, values));
    /**
     * A new section: its bookmark from its heading unless one is given, in the plan's text document unless another is named, at
     * the end or after the section `after`, linked to `objekt` when given. Answers its bookmark and document.
     * @param {string} id @param {{rubrik?: string, text?: string, typ?: string, avsnitt?: string, dokument?: string, after?: string, objekt?: string[]}} section
     * @returns {Promise<{avsnitt: string, dokument: string}>}
     */
    async function addSection(id, section) {
      const handle = await datasets.ensureOpen(id);
      await ensureTables(handle.engine);
      const taken = rowsOf(await handle.engine.exec(`select avsnitt from ${SECTIONS}`)).map((r) => str(r[0]));
      const avsnitt = str(section.avsnitt).trim() || bookmarkName(section.rubrik || '', taken);
      const dokument = str(section.dokument) || await defaultDocument(handle.engine);
      const typ = section.typ === undefined ? STATEMENT : section.typ;
      const res = await run(id, 'plan_section_add', { avsnitt, dokument, rubrik: str(section.rubrik), text: str(section.text), typ, after: str(section.after), links: JSON.stringify((section.objekt || []).map((o) => ({ objektid: o, typ }))) });
      return { avsnitt: res.avsnitt || avsnitt, dokument: res.dokument || dokument };
    }
    /** Remove a section with its links. @param {string} id @param {{avsnitt: string, dokument?: string}} key */
    const deleteSection = (id, key) => run(id, 'plan_section_delete', { avsnitt: key.avsnitt, dokument: str(key.dokument) });
    /** Link areas ('' for the whole plan) to a section. @param {string} id @param {{avsnitt: string, dokument?: string}} key @param {string[]} objekt */
    const link = (id, key, objekt) => run(id, 'plan_link', { avsnitt: key.avsnitt, dokument: str(key.dokument), objekt: JSON.stringify(objekt) });
    /** Unlink areas from a section. @param {string} id @param {{avsnitt: string, dokument?: string}} key @param {string[]} objekt */
    const unlink = (id, key, objekt) => run(id, 'plan_unlink', { avsnitt: key.avsnitt, dokument: str(key.dokument), objekt: JSON.stringify(objekt) });
    /**
     * A new area: a new objektidentitet, the theme and its layer (`lager` and `fil` given, or the theme's table for the geometry
     * when the plan's rows name their layers), the content type, name and precision, and the geometry in WGS 84.
     * @param {string} id @param {{tema: string, geometry: any, lager?: string, fil?: string, innehallstyp?: string, namn?: string, precisering?: string, objektid?: string}} area
     * @returns {Promise<string>} the new objektidentitet
     */
    async function addArea(id, area) {
      const row = await areaRow(id, area);
      await run(id, 'plan_area_add', { row: JSON.stringify(row) });
      return row.objektid;
    }
    /**
     * The row a new area becomes (addArea's, without adding it): its objektidentitet, theme, layer and file, texts and geometry.
     * @param {string} id @param {Parameters<typeof addArea>[1]} area @returns {Promise<Record<string, any>>}
     */
    async function areaRow(id, area) {
      const handle = await datasets.ensureOpen(id);
      const g = checkGeometry(area.geometry);
      const tema = plan.themeKey(area.tema) || 'omrade';
      const place = area.lager !== undefined ? { lager: str(area.lager), fil: str(area.fil) } : await placeFor(handle, tema, familyOf(g));
      const objektid = area.objektid ? idOf(area.objektid) : newId();
      const innehallstyp = cleanLine(area.innehallstyp !== undefined ? area.innehallstyp : plan.OP_CATEGORIES[tema] || ''); const farg = await colourOfUse(handle, tema, innehallstyp);
      return Object.assign({ objektid, tema, innehallstyp, namn: cleanLine(area.namn), precisering: cleanText(area.precisering), geometri: JSON.stringify(g), geometrityp: g.type, lager: place.lager, fil: place.fil, egenskaper: NEW_AREA_FACTS }, farg ? { farg } : {});
    }
    /**
     * The colour the areas of a use have when they all have the same one (P-1572), which a new area of it gets too; '' for the app's own.
     * @param {any} handle @param {string} tema @param {string} innehallstyp @returns {Promise<string>}
     */
    async function colourOfUse(handle, tema, innehallstyp) {
      if (!['farg', 'tema', 'innehallstyp'].every((k) => handle.columns.some((c) => c.name === k))) return '';
      const got = rowsOf(await handle.engine.exec("select distinct coalesce(farg, '') from data where lower(tema) = lower(?) and lower(innehallstyp) = lower(?)", [tema, innehallstyp]));
      return got.length === 1 ? str(got[0][0]) : '';
    }
    /** The areas in a colour of the municipality's own, '' for the app's again; one step of the log. @param {string} id @param {string[]} objektids @param {string} colour */
    const setColour = (id, objektids, colour) => run(id, 'plan_area_colours', { farger: JSON.stringify([[colour, objektids]]) });
    /** The text document a new section of the plan goes to (the plan's, else the one its sections use most, else a new one). @param {string} id */
    async function documentFor(id) {
      const { engine } = await datasets.ensureOpen(id);
      // A plan without the side tables (read from GeoJSON) gets them with its first section; nothing is written here.
      try { return await defaultDocument(engine); } catch (_err) { return DEFAULT_DOCUMENT; }
    }
    /**
     * Where a new area of a theme goes in a plan: the layer of the plan map that already holds that theme and kind of geometry,
     * else the theme's table in the plan map's file; nothing for a plan whose rows do not name their layers (a layer per theme).
     */
    async function placeFor(handle, tema, family) {
      const cols = handle.columns.map((c) => c.name);
      if (!cols.includes('lager')) return { lager: '', fil: '' };
      const fil = cols.includes('fil') ? 'coalesce(fil, \'\')' : "''";
      const layers = rowsOf(await handle.engine.exec(`select lager, ${fil}, tema, count(*) from data where coalesce(lager, '') != '' and coalesce(tema, '') != 'underlag' group by 1, 2, 3 order by 4 desc`));
      if (!layers.length) return { lager: '', fil: '' };
      const same = layers.find((l) => str(l[2]) === tema && layerFamily(str(l[0]), tema) === family);
      if (same) return { lager: str(same[0]), fil: str(same[1]) };
      const files = rowsOf(await handle.engine.exec("select count(*) from sqlite_master where type = 'table' and name = '_files'"));
      let mapFile = '';
      if (Number(files[0][0])) { const f = rowsOf(await handle.engine.exec("select name from _files where kind = 'plankarta' order by name limit 1"))[0]; if (f) mapFile = str(f[0]); }
      return tableFor(tema, family, mapFile || str(layers[0][1]));
    }
    // ---- a detailed plan's provisions --------------------------------------------------------------------------
    const VARIABLE = /\[([^\]:]+):([^\]]+)\]/g;
    /** A provision's variables as the catalogue writes them in its formulation (`[höjd:decimaltal]`): [{name, type}]. */
    const variablesOf = (template) => Array.from(str(template).matchAll(VARIABLE), (m) => ({ name: m[1].trim(), type: m[2].trim() }));
    const { shownTemplate } = plan;
    /** A variable's name as a field's label, with the unit the formulation names after it: `Höjd (m)`. @param {string} template @param {{name: string}} v */
    function variableLabel(template, v) {
      const m = Array.from(str(template).matchAll(VARIABLE)).find((x) => x[1].trim() === v.name);
      const unit = m ? /^\s*(m²|meter|grader|%)/.exec(str(template).slice(m.index + m[0].length)) : null;
      return v.name.charAt(0).toUpperCase() + v.name.slice(1) + (unit ? ` (${unit[1] === 'meter' ? 'm' : unit[1] === 'grader' ? '°' : unit[1]})` : '');
    }
    /** What is wrong with a variable's value as written: a number asked for that is none; '' when it will do, also when empty. @param {{type: string}} v @param {any} value */
    function valueError(v, value) {
      const s = str(value).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.').replace('\u2212', '-');
      return v.type === 'decimaltal' && s && !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s) ? t('plan.dp.variable.err.number') : '';
    }
    /** The units the catalogue's formulations name right after a value, as the national specification's `enhet`. */
    const UNITS = [[/^\s*m²/, 'kvadratmeter'], [/^\s*meter/, 'meter'], [/^\s*grader/, 'grader'], [/^\s*%/, 'procent']];
    function unitOf(template) {
      const m = /\[[^\]:]+:decimaltal\]/.exec(str(template));
      if (!m) return '';
      const rest = str(template).slice(m.index + m[0].length);
      const hit = UNITS.find(([re]) => re.test(rest));
      return hit ? hit[1] : '';
    }
    /**
     * The fields of a provision from its catalogue row, with its variables filled in from `values` ({name: value}): designation,
     * formulation (the template kept in `egenskaper.formuleringsmall` when it has variables), the catalogue's reference, code,
     * category, use form and colour, the value, its kind and unit. A variable without a value stays in the formulation.
     * @param {any} entry a row of data/plan-catalog @param {Record<string, any>} [values] @param {Record<string, any>} [facts] the row's other facts
     * @returns {Record<string, any>}
     */
    function provisionFields(entry, values = {}, facts = {}) {
      const template = str(entry.formulering);
      const vars = variablesOf(template);
      const given = vars.map((v) => ({ beskrivning: v.name, variabelvarde: cleanLine(values[v.name]) }));
      const filled = given.filter((v) => v.variabelvarde);
      const text = plan.filledFormulation(template, filled);
      // As the import keeps it: the template only when a value fills it, the kind and unit of a value only when there is one.
      const e = Object.assign({}, facts);
      if (text !== template) e.formuleringsmall = template; else delete e.formuleringsmall;
      const farg = str(entry.farg);
      return {
        beteckning: str(entry.beteckning).replace(/#/g, '').trim(), formulering: text, katalogreferens: str(entry.uuid).toLowerCase(), kod: str(entry.kod),
        kategori: str(entry.kategori), underkategori: str(entry.underkategori), anvandningsform: str(entry.form),
        varde: filled.map((v) => v.variabelvarde).join('; '), vardetyp: filled.length ? str(entry.varde).toLowerCase() : '', enhet: filled.length ? unitOf(template) : '',
        farg: farg ? farg.charAt(0).toUpperCase() + farg.slice(1) : '', egenskaper: Object.keys(e).length ? JSON.stringify(e) : '',
      };
    }
    /** A height as a person writes it (12,5 or +12.5) as a number, '' for none; anything else is refused. @param {any} v @returns {number|''} */
    function heightIn(v) {
      const s = str(v).trim().replace(/\s/g, '').replace(',', '.').replace('\u2212', '-');
      if (!s) return '';
      const n = Number(s);
      if (!Number.isFinite(n)) throw new Error(t('plan.dp.heights.err.number', { value: str(v) }));
      return Math.round(n * 1000) / 1000;
    }
    /**
     * The fields of a provision delimited vertically (BFS 2020:5 3 kap.: a use or property provision may be, and one that is not
     * applies up and down without limit): its lower and upper edge over the height system's zero, each may be left open. The fact
     * `vertikalAvgransning` of the national specification, which says which way a single height delimits, follows them.
     * @param {any} lower @param {any} upper @param {string|Record<string, any>} facts the row's `egenskaper` as they become
     * @returns {{underkant: number|'', overkant: number|'', egenskaper: string}}
     */
    function heightFields(lower, upper, facts) {
      const lo = heightIn(lower); const hi = heightIn(upper);
      if (lo !== '' && hi !== '' && !(lo < hi)) throw new Error(t('plan.dp.heights.err.order'));
      const e = Object.assign({}, typeof facts === 'string' ? parse(facts) || {} : facts || {});
      delete e.vertikalAvgransning;
      if (lo === '' && hi !== '') e.vertikalAvgransning = 'uppåt'; else if (lo !== '' && hi === '') e.vertikalAvgransning = 'nedåt';
      return { underkant: lo, overkant: hi, egenskaper: Object.keys(e).length ? JSON.stringify(e) : '' };
    }
    /**
     * The values a provision's formulation gives its template's variables ({name: value}), read back from the text: what a
     * variable that was never filled in shows is left out. @param {string} template @param {string} text
     */
    function valuesIn(template, text) {
      const vars = variablesOf(template);
      if (!vars.length) return {};
      const parts = str(template).split(VARIABLE);
      // split() keeps the two captures of each variable: literal, name, type, literal, …
      let re = '^';
      for (let i = 0; i < parts.length; i += 3) { re += parts[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (i + 1 < parts.length) re += '(.*?)'; }
      const m = new RegExp(re + '$', 's').exec(str(text));
      const out = {};
      if (!m) return out;
      vars.forEach((v, i) => { const x = m[i + 1]; if (x !== undefined && !/^\[[^\]]*\]$/.test(x)) out[v.name] = x; });
      return out;
    }
    /**
     * A new object of a detailed plan: the plan area (its objektidentitet is the plan's, its texts the plan's designation and
     * name), or a use or property area with a provision from the catalogue (`entry`) and the values of its variables.
     * @param {string} id @param {{objekttyp: string, geometry: any, entry?: any, values?: Record<string, any>, etikett?: string, facts?: any, fields?: any}} spec
     *   `facts` more facts of its own (the older plan's wording), `fields` what goes before the catalogue's (its designation)
     * @returns {Promise<Record<string, any>>} the row
     */
    async function provisionRow(id, spec) {
      const handle = await datasets.ensureOpen(id);
      const info = handle.meta.plan || {};
      const g = checkGeometry(spec.geometry);
      const typ = str(spec.objekttyp);
      if (typ === 'planomrade') return { objektid: idOf(info.objektid) || newId(), objekttyp: typ, beteckning: cleanLine(info.beteckning), formulering: cleanLine(info.namn), status: cleanLine(info.status), etikett: cleanLine(info.namn || info.beteckning), geometri: JSON.stringify(g) };
      const fields = spec.entry ? provisionFields(spec.entry, spec.values || {}, spec.facts || {}) : {};
      const row = Object.assign({ objektid: newId(), objekttyp: typ, status: cleanLine(info.status) }, fields, spec.fields || {}, { etikett: cleanText(spec.etikett), geometri: JSON.stringify(g) });
      // A property provision is linked at once to the uses its geometry lies in (BFS 2020:5 2 kap. 7 §); the person may change it.
      if (typ === 'egenskap') {
        const ctx = ops.makeContext(handle.engine, handle.columns);
        const uses = pg.usesOf(await rowsWhere(ctx, "where objekttyp = 'anvandning'"), row);
        if (uses.length) row.egenskaper = linkedTo(row, uses.map((u) => str(u.objektid)));
      }
      return row;
    }
    /**
     * Another use on a use area (BFS 2020:6 allmänt råd 2.5: a combination such as BD): a provision of its own from the catalogue
     * on the same geometry as the use named, added as a step. @param {string} id @param {string} objektid one of the area's uses
     * @param {any} entry the catalogue's row @param {Record<string, any>} [values] its variables @param {{facts?: any, fields?: any}} [more] as provisionRow's @returns {Promise<string>} its objektidentitet
     */
    async function addUse(id, objektid, entry, values, more = {}) {
      const handle = await datasets.ensureOpen(id);
      const ctx = ops.makeContext(handle.engine, handle.columns);
      const a = await areaOrFail(ctx, objektid);
      if (str(a.objekttyp) !== 'anvandning') throw new Error(t('plan.dp.use.err.type'));
      const row = await provisionRow(id, { objekttyp: 'anvandning', geometry: a.geometri, entry, values, facts: more.facts, fields: more.fields });
      row.geometri = str(a.geometri);
      await run(id, 'plan_area_add', { row: JSON.stringify(row) });
      return row.objektid;
    }
    /**
     * One use taken off a use area with several; the last use is changed, never removed alone (Ta bort området removes the area).
     * The property provisions linked to it lose that link in the same step. @param {string} id @param {string} objektid
     */
    async function removeUse(id, objektid) {
      const handle = await datasets.ensureOpen(id);
      const ctx = ops.makeContext(handle.engine, handle.columns);
      const a = await areaOrFail(ctx, objektid);
      if ((await areaRowsOf(ctx, a)).length < 2) throw new Error(t('plan.dp.use.err.last'));
      return run(id, 'plan_area_delete', { objektid: str(a.objektid) });
    }
    /**
     * The use provisions a property provision applies to (`reglerarAnvandningsbestammelse`, BFS 2020:5 2 kap. 7 §), as a step.
     * @param {string} id @param {string} objektid the property provision @param {string[]} uses the uses' objektidentiteter
     */
    async function setLinks(id, objektid, uses) {
      const handle = await datasets.ensureOpen(id);
      const a = await areaOrFail(ops.makeContext(handle.engine, handle.columns), objektid);
      const list = Array.from(new Set((uses || []).map(str).filter(Boolean)));
      return run(id, 'plan_area_set', { objektid: str(a.objektid), fields: JSON.stringify({ egenskaper: linkedTo(a, list) }) });
    }
    /** A new object of a detailed plan (provisionRow), added as a step. @returns {Promise<string>} its objektidentitet */
    async function addProvision(id, spec) {
      const row = await provisionRow(id, spec);
      await run(id, 'plan_area_add', { row: JSON.stringify(row) });
      return row.objektid;
    }

    /** Change an area's attributes (innehållstyp, namn, precisering …). @param {string} id @param {string} objektid @param {Record<string, string>} fields */
    async function editArea(id, objektid, fields) {
      const next = Object.assign({}, fields);
      if (next.innehallstyp !== undefined && next.farg === undefined) {
        // An area in its use's own colour takes the new use's with the use; one in a colour of its own keeps it.
        const handle = await datasets.ensureOpen(id); const ctx = ops.makeContext(handle.engine, handle.columns);
        if (!isDp(ctx) && hasColumn(ctx, 'farg')) {
          const a = await areaOrFail(ctx, objektid); const now = await colourOfUse(handle, str(a.tema), str(a.innehallstyp));
          if (str(a.innehallstyp) !== str(next.innehallstyp) && str(a.farg) === now) { const farg = await colourOfUse(handle, plan.themeKey(next.tema === undefined ? a.tema : next.tema), str(next.innehallstyp)); if (farg !== now) next.farg = farg; }
        }
      }
      return run(id, 'plan_area_set', { objektid, fields: JSON.stringify(next) });
    }
    /** Give an area a new geometry (its vertices edited, or moved). @param {string} id @param {string} objektid @param {any} geometry */
    const setGeometry = (id, objektid, geometry) => run(id, 'plan_area_geometry', { objektid, geometri: JSON.stringify(checkGeometry(geometry)) });
    /**
     * Remove an area with its links; a detailed plan's use area with every use on it (and its uses' links from the property
     * provisions). @param {string} id @param {string} objektid
     */
    async function deleteArea(id, objektid) {
      const handle = await datasets.ensureOpen(id);
      return run(id, 'plan_area_delete', isDp(ops.makeContext(handle.engine, handle.columns)) ? { objektid, area: '1' } : { objektid });
    }
    /**
     * A change set tried on a copy of the plan: per step whether it would run and the error when not. The plan is not touched.
     * @param {string} id @param {Array<{op: string, params: any}>} steps
     * @returns {Promise<Array<{op: string, ok: boolean, error?: string, result?: any}>>}
     */
    async function tryChanges(id, steps) {
      const handle = await datasets.ensureOpen(id);
      return (await trial(handle.engine, handle.columns, stepsOf(steps))).map((d) => (d.ok ? { op: d.op, ok: true, result: d.result } : { op: d.op, ok: false, error: d.error }));
    }
    /**
     * A change set made one step of the plan's log (plan_changeset), with where it came from, undone at once with the app's undo.
     * @param {string} id @param {Array<{op: string, params: any}>} steps @param {Record<string, any>} [provenance]
     */
    /**
     * Change an object's kind, which moves it to another level of the plan map as well (B-128): a comprehensive plan's area to
     * another group (its theme, a content type, and the layer that holds that theme and geometry), a detailed plan's provision
     * between use and property with a provision from the catalogue for the new type (its own facts kept, its links to uses
     * dropped, and links to it from property provisions when it was a use). One step of the plan's log, undone at once.
     * @param {string} id @param {string} objektid
     * @param {{tema?: string, innehallstyp?: string, objekttyp?: string, entry?: any}} to
     */
    async function changeKind(id, objektid, to) {
      const handle = await datasets.ensureOpen(id);
      const ctx = ops.makeContext(handle.engine, handle.columns);
      requireArea(ctx);
      const a = await areaOrFail(ctx, objektid);
      const set = (r, fields) => ({ op: 'plan_area_set', params: { objektid: str(r.objektid), fields: JSON.stringify(fields) } });
      const steps = [];
      if (isDp(ctx)) {
        const typ = str(to.objekttyp);
        if (typ === str(a.objekttyp) || !KIND_SWAP.has(typ) || !KIND_SWAP.has(str(a.objekttyp)) || !to.entry) throw new Error(t('plan.kind.err.dp'));
        const facts = Object.assign({}, pg.factsOf(a));
        delete facts.reglerarAnvandningsbestammelse;
        const fields = Object.assign(provisionFields(to.entry, {}, facts), { objekttyp: typ });
        steps.push(set(a, fields));
        if (str(a.objekttyp) === 'anvandning' && hasColumn(ctx, 'egenskaper')) {
          const key = pg.idKey(a.objektid);
          for (const r of await rowsWhere(ctx, "where coalesce(egenskaper, '') like '%reglerarAnvandningsbestammelse%'")) {
            const list = pg.linksOf(r);
            if (list.some((x) => pg.idKey(x) === key)) steps.push(set(r, { egenskaper: linkedTo(r, list.filter((x) => pg.idKey(x) !== key)) }));
          }
        }
      } else {
        const tema = plan.themeKey(to.tema);
        if (!tema || tema === plan.themeKey(a.tema) || NO_GROUP.has(tema) || NO_GROUP.has(plan.themeKey(a.tema))) throw new Error(t('plan.kind.err.op'));
        const fields = { tema, innehallstyp: cleanLine(to.innehallstyp !== undefined ? to.innehallstyp : plan.OP_CATEGORIES[tema] || '') };
        if (hasColumn(ctx, 'lager') && a.geometri) {
          const place = await placeFor(handle, tema, familyOf(checkGeometry(a.geometri)));
          if (place.lager) Object.assign(fields, place);
        }
        steps.push(set(a, fields));
      }
      await applyChanges(id, steps, { tool: 'plan-edit', at: new Date().toISOString() });
      return steps.length;
    }
    const applyChanges = (id, steps, provenance) => run(id, 'plan_changeset', { steps: JSON.stringify(stepsOf(steps)), provenance: JSON.stringify(provenance || {}) });

    /** The sections a comprehensive plan's area is linked to [{avsnitt, dokument, typ, kalla}], without making the tables. */
    async function areaLinks(ctx, a) {
      if (isDp(ctx)) return [];
      const has = rowsOf(await ctx.engine.exec("select 1 from sqlite_master where type = 'table' and name = ?", [LINKS])).length > 0;
      if (!has) return [];
      return rowsOf(await ctx.engine.exec(`select avsnitt, coalesce(dokument, ''), coalesce(typ, ''), coalesce(kalla, '') from ${LINKS} where ${KEY('objektid')} = ? order by rowid`, [keyOf(a.objektid)]))
        .map((r) => ({ avsnitt: str(r[0]), dokument: str(r[1]), typ: str(r[2]), kalla: str(r[3]) }));
    }
    /**
     * The steps that make an area into parts (B-105 b, split with a line): the first part becomes the area's shape, and each other
     * part a new area with the same fields, facts and (in a comprehensive plan) links, and an objektidentitet of its own; applied
     * as one change set (`applyChanges`).
     * @param {string} id @param {string} objektid @param {any[]} parts GeoJSON geometries in WGS 84
     * @returns {Promise<{steps: Array<{op: string, params: any}>, ids: string[]}>} the steps, and the parts' objektidentiteter
     */
    async function partSteps(id, objektid, parts) {
      const handle = await datasets.ensureOpen(id);
      const ctx = ops.makeContext(handle.engine, handle.columns);
      requireArea(ctx);
      const a = await areaOrFail(ctx, objektid);
      const links = await areaLinks(ctx, a);
      const shapes = parts.map((g) => JSON.stringify(checkGeometry(g)));
      const steps = [{ op: 'plan_area_geometry', params: { objektid: str(a.objektid), geometri: shapes[0] } }];
      const ids = [str(a.objektid)];
      // Each part keeps every use of a use area with several (BD), as a row of its own per use.
      const all = await areaRowsOf(ctx, a);
      const kept = all.map((r) => Object.assign({}, r, { geometri: shapes[0] }));
      const copies = [];
      for (const g of shapes.slice(1)) {
        const made = all.map((r) => Object.assign({}, r, { objektid: newId(), geometri: g, ordning: null }));
        made.forEach((row, i) => {
          steps.push({ op: 'plan_area_add', params: links.length ? { row: JSON.stringify(row), links: JSON.stringify(links) } : { row: JSON.stringify(row) } });
          copies.push({ from: str(all[i].objektid), row });
        });
        ids.push(made[0].objektid);
      }
      if (isDp(ctx) && str(a.objekttyp) === 'anvandning') steps.push(...await relinkSteps(ctx, kept, copies));
      return { steps, ids };
    }
    /**
     * The property provisions linked to a use area that was split, linked anew (BFS 2020:5 2 kap. 7 §): to the parts their own
     * geometry lies in, the part that kept the uses' ids and the new parts' copies of the uses they were linked to.
     * @param {any} ctx @param {any[]} kept the uses with their new shape @param {Array<{from: string, row: any}>} copies
     */
    async function relinkSteps(ctx, kept, copies) {
      const keys = new Set(kept.map((r) => pg.idKey(r.objektid)));
      const steps = [];
      for (const prop of await rowsWhere(ctx, "where objekttyp != 'anvandning' and coalesce(egenskaper, '') like '%reglerarAnvandningsbestammelse%'")) {
        const links = pg.linksOf(prop);
        const had = new Set(links.map(pg.idKey));
        if (!links.some((x) => keys.has(pg.idKey(x)))) continue;
        const next = links.filter((x) => !keys.has(pg.idKey(x)) || pg.meets(kept.find((r) => pg.idKey(r.objektid) === pg.idKey(x)), prop));
        for (const c of copies) if (had.has(pg.idKey(c.from)) && pg.meets(c.row, prop)) next.push(str(c.row.objektid));
        if (next.length === links.length && next.every((x, i) => x === links[i])) continue;
        steps.push({ op: 'plan_area_set', params: { objektid: str(prop.objektid), fields: JSON.stringify({ egenskaper: linkedTo(prop, next) }) } });
      }
      return steps;
    }
    /**
     * The steps that join areas into the first (B-105 b): it gets the shape given, the links of the others (a comprehensive plan's)
     * and keeps its own fields; the others are removed. Only areas of one kind join: a detailed plan's of one object type, a
     * comprehensive plan's of one theme. @param {string} id @param {string[]} objektids @param {any} geometry GeoJSON in WGS 84
     * @returns {Promise<Array<{op: string, params: any}>>}
     */
    async function joinSteps(id, objektids, geometry) {
      const handle = await datasets.ensureOpen(id);
      const ctx = ops.makeContext(handle.engine, handle.columns);
      requireArea(ctx);
      const areas = [];
      // A use area with several uses counts once, whichever of its uses is named.
      const seen = new Set();
      for (const o of objektids) { const a = await areaOrFail(ctx, o); const k = isDp(ctx) ? pg.areaKey(a) : keyOf(a.objektid); if (!seen.has(k)) { seen.add(k); areas.push(a); } }
      const kind = (a) => str(isDp(ctx) ? a.objekttyp : a.tema);
      if (areas.length < 2 || areas.some((a) => kind(a) !== kind(areas[0]))) throw new Error(t('plan.edit.join.err.kind'));
      const first = areas[0];
      const steps = [];
      for (const a of areas.slice(1)) {
        for (const l of await areaLinks(ctx, a)) steps.push({ op: 'plan_link', params: { avsnitt: l.avsnitt, dokument: l.dokument, typ: l.typ, objekt: JSON.stringify([str(first.objektid)]) } });
      }
      // The property provisions linked to a use that goes are linked to the same provision on the area that stays.
      if (isDp(ctx) && str(first.objekttyp) === 'anvandning') {
        const stays = await areaRowsOf(ctx, first);
        const same = (r) => stays.find((x) => (str(x.katalogreferens) && str(x.katalogreferens) === str(r.katalogreferens)) || (str(x.beteckning) === str(r.beteckning) && str(x.formulering) === str(r.formulering)));
        const map = new Map();
        for (const a of areas.slice(1)) for (const r of await areaRowsOf(ctx, a)) map.set(pg.idKey(r.objektid), same(r));
        for (const prop of await rowsWhere(ctx, "where objekttyp != 'anvandning' and coalesce(egenskaper, '') like '%reglerarAnvandningsbestammelse%'")) {
          const links = pg.linksOf(prop);
          if (!links.some((x) => map.has(pg.idKey(x)))) continue;
          const next = [];
          for (const x of links) { const to = map.has(pg.idKey(x)) ? map.get(pg.idKey(x)) : { objektid: x }; if (to && !next.some((y) => pg.idKey(y) === pg.idKey(to.objektid))) next.push(str(to.objektid)); }
          steps.push({ op: 'plan_area_set', params: { objektid: str(prop.objektid), fields: JSON.stringify({ egenskaper: linkedTo(prop, next) }) } });
        }
      }
      steps.push({ op: 'plan_area_geometry', params: { objektid: str(first.objektid), geometri: JSON.stringify(checkGeometry(geometry)) } });
      for (const a of areas.slice(1)) steps.push({ op: 'plan_area_delete', params: isDp(ctx) ? { objektid: str(a.objektid), area: '1' } : { objektid: str(a.objektid) } });
      return steps;
    }

    /**
     * The content types to choose from per theme: the value lists of the plan's GeoPackage in Boverket's model (the ÖP catalogue,
     * tables `innehall_op_<tema>_lookup`), the land uses the app knows, and those the plan's rows already use.
     * @param {string} id @returns {Promise<Map<string, string[]>>}
     */
    async function catalogue(id) {
      const handle = await datasets.ensureOpen(id);
      const out = new Map();
      const add = (tema, v) => { const words = cleanLine(v); if (!words || !tema) return; const l = out.get(tema) || []; if (!l.some((x) => x.toLowerCase() === words.toLowerCase())) l.push(words); out.set(tema, l); };
      try {
        const files = rowsOf(await handle.engine.exec("select count(*) from sqlite_master where type = 'table' and name = '_files'"));
        const maps = Number(files[0][0]) ? rowsOf(await handle.engine.exec("select name, bytes from _files where kind in ('plankarta', 'original') and (lower(name) like '%.gpkg' or kind = 'plankarta')")) : [];
        for (const [name, bytes] of maps) {
          if (!bytes) continue;
          for (const [tema, values] of await lookupValues(new File([bytes], str(name)))) for (const v of values) add(tema, v);
        }
      } catch (err) { D.log('plan-edit', 'the value lists could not be read', err); }
      for (const use of Object.keys(plan.OP_USE_COLORS)) add('markochvattenanvandning', use.charAt(0).toUpperCase() + use.slice(1));
      for (const [tema, typ] of rowsOf(await handle.engine.exec("select tema, innehallstyp from data where coalesce(innehallstyp, '') != '' group by 1, 2 order by 1, 2"))) add(str(tema), typ);
      for (const [tema, words] of Object.entries(plan.OP_CATEGORIES)) if (!out.has(tema) || AREA_ONLY.has(tema) || tema === 'utvecklingsinriktning') add(tema, words);
      return out;
    }
    /** The value lists of an ÖP GeoPackage: `innehall_op_<tema>_lookup` → its words (a column innehallstyp_varde, else its first text). */
    async function lookupValues(file) {
      // The GeoPackage reader loads with the group 'plan' (src/boot.js).
      const sqliteImp = await D.ensure(['plan'], () => D.require('io/importers/sqlite'));
      const out = new Map();
      const { engine } = await sqliteImp.openFile(file);
      try {
        const names = rowsOf(await engine.exec("select name from sqlite_master where type = 'table' and name like 'innehall_op_%_lookup'")).map((r) => str(r[0]));
        for (const name of names) {
          const m = /^innehall_op_(.+?)(?:_(?:polygon|line|point|linje|punkt))?_lookup$/i.exec(name);
          if (!m) continue;
          const cols = rowsOf(await engine.exec(`pragma table_info(${q(name)})`)).map((r) => str(r[1]));
          const col = cols.find((c) => /^innehallstyp(_varde)?$/i.test(c)) || cols.find((c) => /varde|value|namn|name/i.test(c));
          if (!col) continue;
          const values = rowsOf(await engine.exec(`select distinct ${q(col)} from ${q(name)} where ${q(col)} is not null limit 500`)).map((r) => str(r[0])).filter((v) => v && !/^\{?[0-9a-f-]{36}\}?$/i.test(v));
          if (values.length) out.set(plan.themeKey(m[1]), values);
        }
      } finally { engine.terminate(); }
      return out;
    }

    return {
      SECTIONS, LINKS, BOOKMARK_NAME, STATEMENT, STATEMENT_UUID, DEFAULT_DOCUMENT, AREA_FIELDS, NEW_AREA_FACTS, DP_FIELDS, EDITED,
      variablesOf, variableLabel, shownTemplate, valueError, provisionFields, heightFields, valuesIn, provisionRow, addProvision, addUse, removeUse, setLinks,
      validBookmark, bookmarkName, newId, cleanLine, cleanText, bodyOf, composeText, spansHeading, isStatement, checkGeometry, layerFamily, familyOf, tableFor,
      askFirst, setFacts, editSection, addSection, deleteSection, link, unlink, takeLinks, takeHeadings, refreshAreaDocs, addArea, editArea, setGeometry, deleteArea, deleteAreas, undo, redo, catalogue,
      STEPS, setColour, areaRow, documentFor, trial, tryChanges, applyChanges, partSteps, joinSteps, changeKind, linkedTo, KIND_SWAP, NO_GROUP,
    };
  });
})();
