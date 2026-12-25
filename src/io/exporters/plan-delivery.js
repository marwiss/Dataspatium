// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A digital comprehensive plan exported as a delivery (B-73, F65): a ZIP that data/plan-delivery's importDelivery reads back into
 * the same areas, sections and links.
 *
 * - The plan map as a GeoPackage in Boverket's ÖP model (database model 1.0, 2026-12-16; data/op-template), with every table and column it has, the
 *   empty ones too, its types and its code lists, and Boverket's project for QGIS (data/op-qgis): a content table per theme and kind of
 *   geometry (`innehall_op_<tema>_<polygon|line|point>`, the area and the plan boundary in tables of their own, a delivered layer
 *   under its own name) with Boverket's column names, in SWEREF 99 TM (EPSG:3006), and the tables `oversiktsplan`,
 *   `beslut_op` with its events and documents, `oversiktsplan_underlag` with its documents, `dokumentavsnitt` (a row per bookmark
 *   and object; the whole plan is the plan's own objektidentitet), `avsnittsbokmärke`, `dokumentreferens_op`,
 *   `innehall_op_extern_referens_ri` and `innehall_op_beror_annat_innehall`. The template has no place for a decision's text and archive id.
 *   UUIDs are written in braces and capitals (TEXT(38)), as the template has them.
 * - The plan description as DOCX, one file per document the sections are in. A Word file the plan came with is changed in place, only
 *   where its sections are (io/exporters/word-sections), and is its own bytes when nothing is; one that the plan does not have, or
 *   that cannot be changed so, is made with the vendored docx library, and the second is said: each section is a heading and its paragraphs, wrapped in a Word bookmark named by its avsnitt (from the heading when the section's text
 *   begins with it, else from its first paragraph), the text plain.
 * - The plan's other original files as they came (appendices, underlag, metadata). The plan map it was read from and the delivery's
 *   manifest are left out: the first is replaced, and the second's checksums no longer hold.
 * The dataset is not changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/plan-delivery', ['data/datasets', 'data/dataset-files', 'data/plan', 'data/geo', 'data/plan-edit', 'io/export-kinds', 'docgen/builders-office', 'platform/storage/zip', 'data/op-model', 'data/plan-delivery', 'io/exporters/word-sections', 'data/op-template'], (datasets, dsFiles, plan, geo, planEdit, exportKinds, office, zip, model, delivery, wordSections, template) => {
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const rowsOf = (r) => (r[0] ? r[0].values : []);
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    /** An id as the GeoPackage template writes it: a UUID in braces and capitals, any other id as it is. */
    const braced = (id) => { const s = plan.normId(id); return UUID.test(s) ? `{${s.toUpperCase()}}` : s; };
    const TEXT = 'text'; const INT = 'integer';
    /** The columns every content table has, from the plan's row. */
    const BASE = [
      ['objektidentitet', TEXT, (r) => braced(r.objektid)], ['oversiktsplan', TEXT, (_r, x) => x.planId], ['innehallstyp_varde', TEXT, (r) => r.innehallstyp],
      ['namn', TEXT, (r) => r.namn], ['precisering', TEXT, (r) => r.precisering], ['anvandningsstatus', TEXT, (r) => r.anvandningsstatus],
      ['kompletterandeinnehallstyp', TEXT, (r) => r.kompletterande], ['utbyggnadsordning', TEXT, (r) => r.utbyggnadsordning],
      ['planhandelse_varde', TEXT, (r) => r.planhandelse], ['planhandelse_datum', TEXT, (r) => r.planhandelse_datum], ['beslut', TEXT, (r) => (model.uuidOf(r.beslut) ? braced(r.beslut) : r.beslut)],
    ];
    const truth = (v) => (v === true ? 1 : v === false ? 0 : null);
    /** The columns some content tables have, from the facts the import kept in `egenskaper`; written when a row has them. */
    const EXTRA = [
      ['sambandsniva_varde', TEXT, (e) => (Array.isArray(e.sambandsniva) ? e.sambandsniva[0] : e.sambandsniva)], ['under_ersattning', INT, (e) => truth(e.underErsattning)], ['illustrativa_granser', INT, (e) => truth(e.illustrativaGranser)],
      ['vertikal_avgransning', TEXT, (e) => e.vertikalAvgransning], ['presentationsskala', TEXT, (e) => e.presentationsskala], ['datum_paborjat', TEXT, (e) => e.datumPaborjat],
      ['objektidentitet_ri', TEXT, (e) => e.riksintresse], ['hamtatdatum', TEXT, (e) => (e.riksintresse ? (externOf(e)[0] || {}).tidsstampel : '')], ['versiongiltigfran', TEXT, (e) => e.versionGiltigFran],
      // The app's own, beside the template's: an older plan's heading and how sure an area's place is, in metres.
      ['ursprunglig_rubrik', TEXT, (e) => e.ursprungligRubrik], ['lagesosakerhet_m', 'real', (e) => e.lagesosakerhet],
      // Every level where an object has several: the template's column holds one, a value of its code list (tried in QGIS, P-1617).
      ['sambandsnivaer', TEXT, (e) => (Array.isArray(e.sambandsniva) && e.sambandsniva.length > 1 ? JSON.stringify(e.sambandsniva.map(str)) : '')],
      // The municipality's own colour (P-1572), as a name or #rrggbb.
      ['farg', TEXT, (_e, r) => r.farg],
    ];
    /** A content object's external references (data/op-model), and those that say more than the id and the day the riksintresse was fetched. */
    const externOf = (e) => (Array.isArray(e.externReferens) ? e.externReferens : []).filter((x) => x && typeof x === 'object');
    const moreThanDay = (x) => ['namn', 'lank', 'namnrymd'].some((k) => str(x[k])) || (str(x.producentensIdentitet) && str(x.producentensIdentitet) !== str(x.identitet));
    const blank = (v) => (v === null || v === undefined || v === '' ? null : typeof v === 'object' ? JSON.stringify(v) : v);
    /** A file name without the characters file systems refuse. */
    const safe = (name, fallback) => str(name).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/\s+/g, ' ').trim() || fallback;
    const stemOf = (name) => str(name).split('/').pop().replace(/\.[^.]+$/, '');
    const unique = (name, used) => { let n = name; for (let k = 2; used.has(n.toLowerCase()); k++) n = name.replace(/(\.[^./]+)?$/, (ext) => ` (${k})${ext}`); used.add(n.toLowerCase()); return n; };

    async function tableIn(engine, name) { return !!Number(rowsOf(await engine.exec("select count(*) from sqlite_master where type = 'table' and name = ?", [name]))[0][0]); }
    const extrasOf = (r) => { try { const e = r.egenskaper ? JSON.parse(r.egenskaper) : {}; return e && typeof e === 'object' && !Array.isArray(e) ? e : {}; } catch (_e) { return {}; } };
    /** The content table a row goes to: its own delivered layer, else its theme's table for its kind of geometry. */
    function tableOf(r, g) {
      if (plan.isContentTable(str(r.lager))) return str(r.lager);
      return planEdit.tableFor(str(r.tema) || 'omrade', planEdit.familyOf(g) || 'polygon', '').lager;
    }
    /** The geometry type a table declares: its rows' one type, else GEOMETRY (any). */
    function declared(rows) {
      const types = new Set(rows.filter((x) => x.geometry).map((x) => x.geometry.type.toUpperCase()));
      return types.size === 1 ? Array.from(types)[0] : 'GEOMETRY';
    }

    /**
     * What the plan holds, read once: its facts, rows, sections, links and files.
     * @param {string} id
     */
    async function read(id) {
      const handle = await datasets.ensureOpen(id);
      const engine = handle.engine;
      const names = handle.columns.map((c) => c.name);
      const rows = plan.fromRows(names, rowsOf(await engine.exec(`select ${names.map((n) => datasets.quoteIdent(n)).join(', ')} from data order by ${plan.orderOf(names)}`)));
      const sections = (await tableIn(engine, planEdit.SECTIONS)) ? rowsOf(await engine.exec(`select avsnitt, coalesce(dokument, ''), coalesce(rubrik, ''), coalesce(text, ''), coalesce(typ, ''), ordning from ${planEdit.SECTIONS} order by ordning, rowid`)).map((r) => ({ avsnitt: str(r[0]), dokument: str(r[1]), rubrik: str(r[2]), text: str(r[3]), typ: str(r[4]), ordning: Number(r[5]) || 0 })) : [];
      const links = (await tableIn(engine, planEdit.LINKS)) ? rowsOf(await engine.exec(`select avsnitt, coalesce(objektid, ''), coalesce(dokument, ''), coalesce(typ, '') from ${planEdit.LINKS} order by rowid`)).map((r) => ({ avsnitt: str(r[0]), objektid: str(r[1]), dokument: str(r[2]), typ: str(r[3]) })) : [];
      // The sections the person linked or made (data/plan-edit), when the links say where they were read.
      const says = (await tableIn(engine, planEdit.LINKS)) && rowsOf(await engine.exec(`pragma table_info(${planEdit.LINKS})`)).some((r) => r[1] === 'kalla');
      const edited = new Set(says ? rowsOf(await engine.exec(`select distinct avsnitt from ${planEdit.LINKS} where kalla = ?`, [planEdit.EDITED])).map((r) => str(r[0])) : []);
      return { meta: handle.meta, info: handle.meta.plan || {}, rows, sections, links, edited, files: await dsFiles.list(id) };
    }

    // ---- the GeoPackage -------------------------------------------------------------------------------------
    /**
     * The plan map in Boverket's ÖP model. @param {any} x what `read` gave, with planId, docs (name → its dokumentreferens id)
     * and docOf (a section → its document's name) @param {{whole?: boolean}} [o] `whole`: every table of the model, the empty ones too, with its
     * own types (the delivery); else only the tables the plan has something in (the plan opened in QGIS with the app's own layers)
     * @returns {Promise<Uint8Array>}
     */
    async function geoPackage(x, o = {}) {
      const info = x.info;
      const content = new Map();
      const touches = []; const externs = [];
      // A row per document of the plan: the one its links use, with what is known of it.
      const references = new Map();
      const reference = (d) => { const own = model.compact(Object.assign({}, d, { id: '' })); const key = JSON.stringify(own); if (!references.has(key)) references.set(key, { id: str(d.id) || braced(model.stableId(x.planId, key)), d: own }); return references.get(key).id; };
      for (const r of x.rows) {
        if (str(r.tema) === 'underlag') continue;
        const g = r.geometri ? geo.parseGeometry(r.geometri) : null;
        const table = tableOf(r, g);
        if (!content.has(table)) content.set(table, []);
        const e = extrasOf(r);
        content.get(table).push({ row: r, e, geometry: g && g.type ? g : null });
        for (const d of externOf(e).filter(moreThanDay)) externs.push([null, braced(r.objektid), reference(d)]);
        for (const other of Array.isArray(e.berorAnnatInnehall) ? e.berorAnnatInnehall : []) if (str(other) && plan.normId(other) !== plan.normId(r.objektid)) touches.push([braced(r.objektid), braced(other)]);
      }
      const used = new Set();
      const titles = new Map((Array.isArray(info.lager) ? info.lager : []).map((l) => [str(l.namn), str(l.titel)]));
      const features = Array.from(content.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([table, list]) => {
        const extra = EXTRA.filter(([, , get]) => list.some((it) => blank(get(it.e, it.row)) !== null));
        const columns = BASE.map(([name, type]) => ({ name, type })).concat(extra.map(([name, type]) => ({ name, type })));
        const title = unique(titles.get(table) || table, used);
        return { table, identifier: title, geometryType: declared(list), columns, rows: list.map((it) => ({ geometry: it.geometry, values: BASE.map(([, , get]) => blank(get(it.row, x))).concat(extra.map(([, , get]) => blank(get(it.e, it.row)))) })) };
      });
      const attributes = [];
      // The plan, and its decisions with their events and documents (data/op-model decisionsOf).
      const decisions = model.decisionsOf(info, plan.normId(x.planId)).map((d) => Object.assign({ key: model.uuidOf(d.id) ? braced(d.id) : str(d.id) || braced(planEdit.newId()) }, d));
      const own = decisions.find((d) => d.own); const decision = own ? own.key : null;
      attributes.push({ table: 'oversiktsplan', columns: ['objektidentitet', 'planens_titel', 'kommunkod', 'kommunnamn', 'planhandelse_varde', 'planhandelse_datum', 'datum_paborjat', 'digitalt_ursprung', 'digitaliseringsbeskrivning', 'beslut'].map((name) => ({ name, type: name === 'digitalt_ursprung' ? INT : TEXT })),
        rows: [[x.planId, blank(info.namn || x.meta.name), blank(info.kommunkod), blank(info.kommun), blank(info.status), blank(info.datumPlanhandelse), blank(info.datumPaborjat), truth(info.digitaltUrsprung), blank(info.digitaliseringsbeskrivning), decision]] });
      if (decisions.length) {
        const cols = [['objektidentitet', 'key'], ['versiongiltigfran', 'versionGiltigFran'], ['beslutande_organisation_namn', 'organisation'], ['beslutande_organisation_nummer', 'orgnr'], ['beslutande_instans', 'instans'], ['diarienummer', 'diarienummer']];
        attributes.push({ table: 'beslut_op', columns: cols.map(([name]) => ({ name })), rows: decisions.map((d) => cols.map(([, k]) => blank(d[k]))) });
        attributes.push({ table: 'beslut_op_handelse', columns: [{ name: 'beslut_op_id' }, { name: 'handelsetyp' }, { name: 'datum' }], rows: decisions.flatMap((d) => (d.handelse || []).map((ev) => [d.key, str(ev.handelsetyp), str(ev.datum)])) });
        attributes.push({ table: 'beslut_op_dokumentreferens', columns: [{ name: 'beslut_op_id' }, { name: 'dokumentreferens_id' }], rows: decisions.flatMap((d) => (d.dokument || []).map((doc) => [d.key, reference(doc)])) });
      }
      const underlag = model.underlagOf(info).map((u, i) => Object.assign({ id: braced(model.stableId(x.planId, 'underlag', i, u.typ)) }, u));
      attributes.push({ table: 'oversiktsplan_underlag', columns: [{ name: 'underlag_id' }, { name: 'underlagstyp_varde' }], rows: underlag.map((u) => [u.id, blank(u.typ)]) });
      attributes.push({ table: 'oversiktsplan_underlag_underlag', columns: [{ name: 'underlag_id' }, { name: 'dokumentreferens_id' }], rows: underlag.flatMap((u) => u.dokument.map((d) => [u.id, reference(d)])) });
      // The links between the plan description's bookmarks and the objects, the bookmarks with their headings, the documents.
      const sectionAt = (l) => delivery.homeOf(x.sections, l).section;
      const parts = [];
      for (const l of x.links) {
        const s = sectionAt(l);
        const doc = s ? x.docOf(s) : x.mainDoc;
        parts.push([blank(l.typ || (s ? s.typ : '')), l.avsnitt, x.docs.get(doc) || null, null, l.objektid ? braced(l.objektid) : x.planId]);
      }
      attributes.push({ table: 'dokumentavsnitt', columns: ['avsnittstyp_varde', 'avsnittsbokmarke_id', 'dokumentreferens_id', 'dokument_id', 'objektidentitet'].map((name) => ({ name })), rows: parts });
      const marks = new Map();
      for (const s of x.sections) if (!marks.has(s.avsnitt)) marks.set(s.avsnitt, s.rubrik);
      // The model has a section's type only where it is linked to an object: the app's own column beside the bookmark keeps the others' (G680).
      const linked = new Set(x.links.map(sectionAt)); const types = new Map();
      for (const s of x.sections) if (s.typ && !linked.has(s) && x.sections.filter((o) => o.avsnitt === s.avsnitt).length === 1) types.set(s.avsnitt, s.typ);
      attributes.push({ table: 'avsnittsbokmärke', key: 'OBJECTID', columns: [{ name: 'avsnittsbokmarke_id' }, { name: 'avsnittsbokmarke_text' }].concat(types.size ? [{ name: 'avsnittstyp_varde' }] : []), rows: Array.from(marks.entries()).map(([a, r]) => [a, blank(r)].concat(types.size ? [types.get(a) || null] : [])) });
      attributes.push({ table: 'dokumentreferens_op', key: null, columns: ['namn', 'kortnamn', 'datumangivelse', 'specifik_referens', 'dokumentreferens_id', 'referens_id', 'lank', 'identitet', 'namespace', 'producentens_identitet', 'tidsstampel', 'avser'].map((name) => ({ name })),
        rows: Array.from(x.docs.entries()).map(([name, ref]) => {
          // A document the sections are in is found again by its file's name (data/plan-delivery), so its address gives way when it does not end with it.
          const d = model.referenceTo(info, name) || {};
          return [str(d.namn) || stemOf(name), blank(d.kortnamn), blank(d.datumangivelse), blank(d.specifikReferens), ref, null, model.plainName(d.lank) === name ? d.lank : name, blank(d.identitet) || ref, blank(d.namnrymd), blank(d.producentensIdentitet) || ref, blank(d.tidsstampel), blank(d.avser)];
        }).concat(Array.from(references.values()).filter((r) => !Array.from(x.docs.values()).includes(r.id)).map(({ id, d }) => [model.labelOf(d), blank(d.kortnamn), blank(d.datumangivelse), blank(d.specifikReferens), id, null, blank(d.lank), blank(d.identitet), blank(d.namnrymd), blank(d.producentensIdentitet), blank(d.tidsstampel), blank(d.avser)])) });
      attributes.push({ table: 'innehall_op_beror_annat_innehall', columns: [{ name: 'objektidentitet' }, { name: 'beror_objektidentitet' }], rows: touches });
      attributes.push({ table: 'innehall_op_extern_referens_ri', columns: ['extern_referens_ri_id', 'objektidentitet', 'dokumentreferens_id'].map((name) => ({ name })), rows: externs.map(([, object, document]) => [braced(model.stableId(object, 'riksintresse', document)), object, document]) });
      // What a page that shows the areas and their sections does not show (P-1705).
      x.beyond = { decisions: decisions.length, underlag: underlag.length, documents: x.docs.size + Array.from(references.values()).filter((r) => !Array.from(x.docs.values()).includes(r.id)).length };
      const spec = { srs: 3006, flat: true, userVersion: 10400, features, attributes };
      return exportKinds.writeGeoPackage(o.whole ? Object.assign(spec, await whole(spec), { projects: [await D.require('data/op-qgis').projectFor(o.whole)] }) : spec);
    }

    /** A value as a column of the model takes it: a day or a time as a DATETIME, a day alone as a DATE. */
    const typed = (sql, v) => (v === null || v === undefined ? null : sql === 'datetime' ? template.moment(v) : sql === 'date' ? template.dayIn(v) : sql.startsWith('text') && typeof v === 'number' ? String(v) : v);
    /** Rows moved to the model's columns, with the columns after them that the model lacks and a row has a value in. */
    function moved(columns, table, values) {
      const at = new Map(table.columns.map((c, i) => [c.name.toLowerCase(), i])); const known = new Set(columns.map((c) => c.name.toLowerCase()));
      const all = columns.map((c) => ({ name: c.name, sql: c.sql, from: at.get(c.name.toLowerCase()) })).concat(table.columns.map((c, i) => /** @type {any} */ ({ name: c.name, type: c.type, sql: undefined, from: i })).filter((c) => !known.has(c.name.toLowerCase()) && values.some((v) => v[c.from] !== null && v[c.from] !== undefined)));
      return { columns: all.map((c) => (c.sql ? { name: c.name, sql: c.sql } : { name: c.name, type: /** @type {any} */ (c).type })), values: values.map((v) => all.map((c) => (c.from === undefined ? null : typed(c.sql || '', v[c.from])))) };
    }
    /**
     * Every table of the model (data/op-template): the plan's rows in the model's columns, the tables it has nothing in, and the code lists.
     * A delivered layer of another name follows as it is. @param {{features: any[], attributes: any[]}} spec
     */
    async function whole(spec) {
      const features = template.contentTables().map(({ table, geometryType, columns }) => {
        const own = spec.features.find((f) => f.table === table);
        if (!own) return { table, identifier: table, geometryType, columns, rows: [] };
        const got = moved(columns, own, own.rows.map((r) => r.values)); const shapes = own.rows.map((r) => template.several(r.geometry));
        const fits = shapes.every((g) => !g || g.type.toUpperCase() === geometryType);
        return { table, identifier: own.identifier, geometryType: fits ? geometryType : declared(shapes.map((geometry) => ({ geometry }))), columns: got.columns, rows: got.values.map((values, i) => ({ geometry: shapes[i], values })) };
      });
      const attributes = Object.entries(template.ATTRIBUTES).map(([table, { key, columns }]) => {
        const own = spec.attributes.find((t) => t.table === table) || { columns: [], rows: [] }; const got = moved(columns, own, own.rows);
        return { table, key, columns: got.columns, rows: got.values };
      });
      return { features: features.concat(spec.features.filter((f) => !features.some((t) => t.table === f.table))), attributes: attributes.concat(await template.lookups()) };
    }

    // ---- the plan description -----------------------------------------------------------------------------------
    /**
     * A plan description as DOCX: a title, then each section as a heading (Heading 2) and its paragraphs inside a Word bookmark
     * named by the section. A section whose text begins with its heading has the heading inside its bookmark (as it was read);
     * an empty one is an empty paragraph with its bookmark. @param {any} lib the docx library @param {string} title @param {any[]} sections
     * @returns {Promise<Uint8Array>}
     */
    async function docx(lib, title, sections) {
      const { Document, Packer, Paragraph, TextRun, HeadingLevel, BookmarkStart, BookmarkEnd, bookmarkUniqueNumericId } = lib;
      const children = [new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(title)] })];
      for (const s of sections) {
        const lines = str(s.text).split('\n').filter(Boolean);
        const link = bookmarkUniqueNumericId();
        const start = new BookmarkStart(s.avsnitt, link);
        const end = new BookmarkEnd(link);
        const heading = (inside) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: (inside ? [start] : []).concat(s.rubrik ? [new TextRun(s.rubrik)] : [], inside && lines.length <= 1 ? [end] : []) });
        if (planEdit.spansHeading(s)) {
          children.push(heading(true));
          const body = lines.slice(1);
          body.forEach((text, i) => children.push(new Paragraph({ children: [new TextRun(text)].concat(i === body.length - 1 ? [end] : []), spacing: { after: 140 } })));
        } else {
          children.push(heading(false));
          if (!lines.length) children.push(new Paragraph({ children: [start, end] }));
          lines.forEach((text, i) => children.push(new Paragraph({ children: (i === 0 ? [start] : []).concat([new TextRun(text)], i === lines.length - 1 ? [end] : []), spacing: { after: 140 } })));
        }
      }
      const doc = new Document({
        creator: 'Dataspatium', title,
        styles: { paragraphStyles: [
          { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 36, bold: true }, paragraph: { spacing: { before: 240, after: 160 } } },
          { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 28, bold: true }, paragraph: { spacing: { before: 280, after: 100 } } },
        ] },
        sections: [{ children }],
      });
      return new Uint8Array(await (await Packer.toBlob(doc)).arrayBuffer());
    }

    /** The name of the database in Boverket's model 1.0: its project for QGIS finds the file by it, in the project's own folder (P-1617). */
    const MODEL_FILE = 'databasmodell_op_1.0.gpkg';
    /**
     * The delivery's files: the GeoPackage, a DOCX per document of the sections and the plan's other original files.
     * @param {string} id
     * @returns {Promise<{files: Array<{name: string, role: string, bytes: Uint8Array}>, title: string, note: string, beyond: {decisions: number, underlag: number, documents: number}}>} beyond: how much the plan map holds beside the areas; note: the Word files
     *   that were made anew as plain text, or whose headings could not all be changed
     */
    async function build(id) {
      const x = await prepare(id);
      const { title, docSections } = x;
      const byRole = (role) => x.files.filter((f) => f.kind === role).map((f) => f.name);
      const used = new Set();
      const out = [];
      const plain = []; const shared = [];
      const word = (f) => /\.docx$/i.test(f.name) && dsFiles.ORIGINAL_KINDS.includes(f.kind);
      for (const f of x.files.filter(word)) if (!docSections.has(f.name) && x.sections.length) docSections.set(f.name, []);
      for (const [name, list] of docSections) {
        const role = name === x.mainDoc ? 'textdokument' : 'bilaga'; let bytes = null;
        const kept = x.files.find((f) => word(f) && f.name === name); const got = kept ? await dsFiles.read(id, kept.name, kept.kind) : null;
        if (got) {
          // A bookmark the file never had, named by a link only and without a text, is not put into it.
          const has = new Set((await delivery.readDocx(got.bytes).catch(() => [])).map((b) => b.name));
          const made = await wordSections.patch(got.bytes, list.filter((s) => has.has(s.avsnitt) || str(s.text) || x.edited.has(s.avsnitt))).catch((err) => { D.log('plan-delivery', name, err); return null; });
          if (made) { bytes = made.bytes; if (made.headings.length) shared.push(name); } else plain.push(name);
        }
        if (!bytes && !list.length) continue;
        out.push({ name: unique(name, used), role, bytes: bytes || await docx(await office.ensureDocx(), name === x.mainDoc ? title : stemOf(name).replace(/_+/g, ' '), list) });
      }
      const maps = byRole('plankarta');
      // A plan that came with no plan map of its own gets the name Boverket's project for QGIS looks for (P-1648).
      const gpkgName = unique(maps.length === 1 ? maps[0] : MODEL_FILE, used);
      out.unshift({ name: gpkgName, role: 'plankarta', bytes: await geoPackage(x, { whole: gpkgName }) });
      // The other original files, as they came: the plan map read and the manifest go, and so does the file a plan was read from.
      const planSource = (f) => f.kind === 'original' && /\.(gpkg|sqlite|json|geojson)$/i.test(f.name);
      for (const f of x.files) {
        if (!dsFiles.ORIGINAL_KINDS.includes(f.kind) || f.kind === 'plankarta' || f.kind === 'manifest' || planSource(f) || used.has(f.name.toLowerCase())) continue;
        const got = await dsFiles.read(id, f.name, f.kind);
        if (got) out.push({ name: unique(f.name, used), role: f.kind, bytes: got.bytes });
      }
      const note = [plain.length ? D.t('plan.delivery.word.plain', { files: plain.join(', ') }) : '', shared.length ? D.t('plan.delivery.word.heading', { files: shared.join(', ') }) : ''].filter(Boolean).join(' ');
      return { files: out, title, note, beyond: x.beyond };
    }
    /**
     * The plan map alone, as the delivery's GeoPackage (PLAN 22 a: the plan opened in QGIS), with `sent` the rows it holds by objektid
     * (an underlag's rows are no part of it). @param {string} id @returns {Promise<{bytes: Uint8Array, sent: string[]}>}
     */
    async function planMap(id) {
      const x = await prepare(id);
      return { bytes: await geoPackage(x), sent: x.rows.filter((r) => str(r.tema) !== 'underlag').map((r) => str(r.objektid)) };
    }
    /**
     * What `read` gave, with the plan's id in braces, its documents (the text document first) and a dokumentreferens for the text
     * document and every document a link points into. @param {string} id
     */
    async function prepare(id) {
      const x = /** @type {any} */ (await read(id));
      const title = str(x.info.namn) || str(x.meta.name);
      const own = plan.normId(x.info.objektid);
      x.planId = braced(own || model.stableId(id, 'plan'));
      const byRole = (role) => x.files.filter((f) => f.kind === role).map((f) => f.name);
      // The documents: every one the sections are in (a name that is not a Word file's gets its ending), the text document first.
      const counted = new Map();
      for (const s of x.sections) if (s.dokument) counted.set(s.dokument, (counted.get(s.dokument) || 0) + 1);
      const asDocx = (name) => (/\.docx$/i.test(name) ? name : name + '.docx');
      x.mainDoc = asDocx(byRole('textdokument')[0] || Array.from(counted.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || planEdit.DEFAULT_DOCUMENT);
      x.docOf = (s) => asDocx(s.dokument || x.mainDoc);
      const docSections = new Map();
      for (const s of x.sections) { const d = x.docOf(s); if (!docSections.has(d)) docSections.set(d, []); docSections.get(d).push(s); }
      // A dokumentreferens for the text document and for every document a link points into (data/plan-delivery gives a document
      // the role of text document by them, the others are appendices).
      x.docs = new Map();
      const linked = new Set(x.links.map((l) => { const s = delivery.homeOf(x.sections, l).section; return s ? x.docOf(s) : x.mainDoc; }));
      const present = new Set(Array.from(docSections.keys()).concat(byRole('textdokument')));
      for (const d of [x.mainDoc].concat(Array.from(docSections.keys()))) if (present.has(d) && (d === x.mainDoc || linked.has(d)) && !x.docs.has(d)) x.docs.set(d, str((model.referenceTo(x.info, d) || {}).id) || braced(model.stableId(x.planId, 'dokument', d)));
      return Object.assign(x, { title, docSections });
    }
    /**
     * The delivery as a ZIP, its files at the top. @param {string} id @returns {Promise<Blob>}
     */
    const toZip = async (id) => (await toFile(id)).blob;
    /** The delivery as a ZIP with what is to be said beside it. @param {string} id @returns {Promise<{blob: Blob, note: string}>} */
    async function toFile(id) {
      const { files, note } = await build(id);
      const entries = {};
      for (const f of files) entries[f.name] = f.bytes;
      return { blob: await zip.createZip(entries), note };
    }

    return { build, toZip, toFile, planMap, braced, tableOf };
  });
})();
