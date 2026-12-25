// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A plan or map layers edited in QGIS on the computer (PLAN 22 a, F160 b): the GeoPackage that goes out and the one that comes back,
 * as data/ifc-edit is for a model in FreeCAD or Bonsai. What goes: the dataset's own GeoPackage when it came from one (a plan from
 * RITA PLAN, a map layer file; `sent: 'original'`) and the dataset still holds what that file holds (an edit in the app since would
 * otherwise be lost), else the dataset written as one (`sent: 'export'`): a Swedish detailed plan in
 * Rita Detaljplan's model with the national specification's fields (io/exporters/detaljplan), a comprehensive plan as its delivery's
 * plan map in Boverket's ÖP model (io/exporters/plan-delivery), map layers a table per layer with the features' own ids. `check`
 * reads a saved file as the importer would and counts what it holds; `adopt` makes it the dataset as the undoable step `geo_edited`
 * (in the history, not the recipe): the rows read anew, the rows the file never held kept (an administrative provision, an
 * underlag), the plan's facts or the layers' description updated, and the original file replaced when that was what went. No
 * merge: the saved file replaces the dataset's rows. The bridge and the questions are ui/bearbeta/edit-apps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/geo-edit', ['data/datasets', 'data/dataset-files', 'data/plan', 'data/geo', 'data/operations', 'data/plan-catalog', 'viz/plan-qml', 'data/plan-exchange', 'data/plan-edit', 'data/whole-tables'], (datasets, dsFiles, plan, geo, ops, catalog, planQml, exchange, planEdit, wholeTables) => {
    const t = (k, p) => D.t(k, p);
    /** The program, by the name the bridge knows it. */
    const APPS = Object.freeze(['qgis']);
    const GPKG = 'application/geopackage+sqlite3';
    const SQLITE = 'SQLite format 3\u0000';
    const LAYER_FIELDS = ['lager', 'fil', 'objektid', 'geometrityp', 'geometri', 'egenskaper', 'ordning'];
    /** The facts of a plan that stay the app's whatever a saved GeoPackage says: its identity, municipality, format and system. */
    const STAYS = ['slag', 'objektid', 'kommun', 'kommunkod', 'land', 'format', 'crs', 'antal'];
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    /** A Swedish detailed or comprehensive plan, which the app writes as a GeoPackage. */
    const writable = (info) => (info.slag === 'detaljplan' || info.slag === 'oversiktsplan') && (!info.land || info.land === 'SE');

    /**
     * True for a dataset QGIS can edit here: map layers, a plan from a GeoPackage, or a Swedish detailed or comprehensive plan
     * (written as a GeoPackage). @param {any} meta
     */
    function handles(meta) {
      if (!meta) return false;
      if (meta.kind === 'layers') return true;
      if (meta.kind !== 'plan') return false;
      const info = meta.plan || {};
      return fromGeoPackage(meta) || writable(info);
    }
    const fromGeoPackage = (meta) => /gpkg$/.test(str((meta.plan || {}).format)) || str((meta.source || {}).format) === 'geopackage';

    /** The dataset's own GeoPackage when it is the one file it came from, else null. @param {any} meta */
    async function originalOf(meta) {
      if (meta.kind === 'layers' && meta.layers && Array.isArray(meta.layers.filer) && meta.layers.filer.length > 1) return null;
      const list = (await dsFiles.list(meta.id)).filter((f) => f.kind === 'original' && /\.gpkg$/i.test(f.name));
      return list.length === 1 ? list[0] : null;
    }

    /**
     * The GeoPackage to open in QGIS: {name, bytes, sent, file (the original's name and kind), sentIds (an exported plan's rows in
     * the file by objektid), map (an exported layer's table → its layer and file), styles (QML per layer, a plan's in the app's own
     * symbols, viz/plan-qml, F168 a; none for layers of the kind layers), stale (the original was there but no longer holds the
     * dataset)}. @param {string} datasetId @returns {Promise<any>}
     */
    async function outgoing(datasetId) {
      const meta = await datasets.get(datasetId);
      if (!handles(meta)) throw new Error(t('editapp.err.geo.kind'));
      const own = await originalOf(meta);
      let stale = false;
      if (own) {
        const got = await dsFiles.read(datasetId, own.name, own.kind);
        if (got && new TextDecoder().decode(got.bytes.subarray(0, 16)) === SQLITE) {
          const out = { name: own.name, bytes: got.bytes, sent: 'original', file: { name: own.name, kind: own.kind }, sentIds: null, map: null, styles: [], stale: false };
          if (meta.kind === 'plan') out.styles = await stylesFor(datasetId, meta, true);
          if (await holdsNow(datasetId, meta, out)) return out;
          stale = true;
        }
      }
      // A plan the app cannot write as a GeoPackage (a Nordic one) goes only as its own file, and only while that is current.
      if (meta.kind === 'plan' && !writable(meta.plan || {})) throw new Error(t('editapp.err.geo.stale', { name: meta.name }));
      await D.ensure(['export']);
      const name = str(meta.name).trim() + '.gpkg';
      if (meta.kind === 'layers') {
        const out = await layersPackage(datasetId, meta);
        return { name, bytes: out.bytes, sent: 'export', file: null, sentIds: null, map: out.map, styles: [], stale };
      }
      const info = meta.plan || {};
      const out = info.slag === 'oversiktsplan' ? await D.require('io/exporters/plan-delivery').planMap(datasetId) : await D.require('io/exporters/detaljplan').toGeoPackage(datasetId);
      return { name, bytes: out.bytes, sent: 'export', file: null, sentIds: out.sent, map: null, styles: await stylesFor(datasetId, meta, false), stale };
    }
    /**
     * A Swedish plan's layer styles for QGIS in the app's own symbols (viz/plan-qml): a detailed plan's five layers, or a
     * comprehensive plan's tables as the export names them (its own layers when the original file goes). None for a Nordic plan,
     * whose file has other layers, and none when the plan cannot be read: QGIS then draws its own.
     * @param {string} id @param {any} meta @param {boolean} original @returns {Promise<Array<{layer: string, qml: string}>>}
     */
    async function stylesFor(id, meta, original) {
      const info = meta.plan || {};
      if (info.land && info.land !== 'SE') return [];
      try {
        const names = (await datasets.columns(id)).map((c) => c.name);
        const handle = await datasets.ensureOpen(id);
        const r = await handle.engine.exec(`select ${names.map((n) => '"' + n.replace(/"/g, '""') + '"').join(', ')} from data order by ${plan.orderOf(names)}`);
        const rows = plan.fromRows(names, r[0] ? r[0].values : []);
        if (info.slag === 'oversiktsplan') {
          await D.ensure(['export']);
          const delivery = D.require('io/exporters/plan-delivery');
          const tableOf = (row) => (original && str(row.lager)) || delivery.tableOf(row, geo.parseGeometry(row.geometri));
          return planQml.comprehensivePlan(rows, tableOf);
        }
        const cat = await catalog.load().catch(() => null);
        return planQml.detailedPlan(rows, (row) => (row.katalogreferens && cat ? cat.byId.get(String(row.katalogreferens).toLowerCase()) || null : null));
      } catch (err) {
        D.log('geo-edit', 'styles', err);
        return [];
      }
    }
    /** What a row is, for telling whether the dataset still holds what its original file holds (the order and `fil` aside). */
    const signature = (meta, r) => JSON.stringify((meta.kind === 'layers' ? ['lager', 'objektid', 'geometri', 'egenskaper'] : ['objektid', 'objekttyp', 'beteckning', 'formulering', 'katalogreferens', 'varde', 'underkant', 'overkant', 'egenskaper', 'geometri'].concat((meta.plan || {}).slag === 'oversiktsplan' ? ['farg'] : [])).map((k) => str(r[k])));
    /** True when the dataset's rows are those its original GeoPackage reads as: nothing was changed in the app since. */
    async function holdsNow(datasetId, meta, out) {
      let got;
      try { got = await read(meta, out.bytes, out); } catch (_err) { return false; }
      const names = (await datasets.columns(datasetId)).map((c) => c.name);
      const now = plan.fromRows(names, await datasets.allRows(datasetId)).filter((r) => str(r.tema) !== 'underlag');
      if (now.length !== got.rows.length) return false;
      const a = now.map((r) => signature(meta, r)).sort();
      const b = got.rows.map((r) => signature(meta, r)).sort();
      return a.every((x, i) => x === b[i]) && (meta.kind !== 'plan' || !(await linkedHere(datasetId, got) || await sectionsChanged(datasetId)));
    }

    /** Whether a comprehensive plan has links made in the app that its original does not hold, or lost some that it does (P-1397). @param {string} datasetId @param {any} got the original as `read` gives it */
    async function linkedHere(datasetId, got) {
      const { engine, meta } = await datasets.ensureOpen(datasetId); if ((meta.plan || {}).slag !== 'oversiktsplan') return false;
      const rowsOf = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      if (!(await rowsOf(`select 1 from pragma_table_info('${planEdit.LINKS}') where name = 'kalla'`)).length) return false;
      const key = (mark, id) => str(mark).toLowerCase() + '\u0000' + plan.normId(id); const now = await rowsOf(`select avsnitt, coalesce(objektid, ''), coalesce(typ, ''), coalesce(kalla, '') from ${planEdit.LINKS}`);
      const here = new Set(now.map((r) => key(r[0], r[1]))); const file = new Map(got.links.map((l) => [key(l.bokmarke, l.objektid), str(l.typ)]));
      if (now.some((r) => str(r[3]) === planEdit.EDITED && file.get(key(r[0], r[1])) !== str(r[2]))) return true;
      const sections = new Set((await rowsOf(`select avsnitt from ${planEdit.SECTIONS}`)).map((r) => str(r[0]).toLowerCase()));
      return got.links.some((l) => l.known !== false && sections.has(str(l.bokmarke).toLowerCase()) && !here.has(key(l.bokmarke, l.objektid)));
    }
    /**
     * Whether sections came, went or got another heading or type in the app since the original was written (P-1416). The steps say it, not the file: a heading
     * may differ from the file's from the start, as the text document has it. @param {string} datasetId
     */
    async function sectionsChanged(datasetId) {
      await D.ensure(['recipes']); const list = await D.require('data/recipes').standing(datasetId);
      // A save taken in from the original became the original; one from a written file left the original as it was.
      const from = list.findLastIndex((e) => e.details.op === 'geo_edited' && (e.details.result || {}).sent !== 'export');
      return list.slice(from + 1).some((e) => e.details.result && Number(e.details.result.bookmarks) > 0);
    }
    /**
     * Map layers as a GeoPackage: a table per layer (named as the layer, made unique), the attributes as columns, the ids kept. A
     * feature without a whole number as its id gets the next one, so that the others keep theirs, and a layer without
     * features goes as an empty table of its type, with the attributes it had in its file (`kolumner`), which keep their order.
     */
    async function layersPackage(datasetId, meta) {
      const names = (await datasets.columns(datasetId)).map((c) => c.name);
      const all = plan.fromRows(names, await datasets.allRows(datasetId));
      const described = meta.layers && Array.isArray(meta.layers.lager) ? meta.layers.lager : [];
      const groups = new Map();
      const keyOf = (fil, namn) => str(fil) + '\u0000' + str(namn);
      for (const l of described) if (l && l.namn && !groups.has(keyOf(l.fil, l.namn))) groups.set(keyOf(l.fil, l.namn), { namn: str(l.namn), fil: str(l.fil), titel: str(l.titel), typ: str(l.geometrityp), crs: l.crs, kolumner: Array.isArray(l.kolumner) ? l.kolumner : [], rows: [] });
      for (const r of all) {
        const k = keyOf(r.fil, r.lager);
        if (!groups.has(k)) groups.set(k, { namn: str(r.lager) || 'lager', fil: str(r.fil), titel: '', typ: '', crs: null, kolumner: [], rows: [] });
        groups.get(k).rows.push(r);
      }
      const used = new Set(); const map = {};
      const unique = (base) => { let n = base; let i = 2; while (used.has(n.toLowerCase())) n = base + '_' + i++; used.add(n.toLowerCase()); return n; };
      const list = Array.from(groups.values());
      const srs = list.length && list.every((g) => geo.crsCode(g.crs) === 3006) ? 3006 : 4326;
      const features = list.map((g) => {
        const table = unique(g.namn.replace(/^gpkg_/i, '') || 'lager');
        map[table] = { namn: g.namn, fil: g.fil };
        const props = g.rows.map((r) => { try { const o = r.egenskaper ? JSON.parse(r.egenskaper) : {}; return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (_e) { return {}; } });
        const known = new Map(g.kolumner.map((c) => [str(c.name), str(c.type)]));
        const keys = Array.from(known.keys());
        for (const p of props) for (const k of Object.keys(p)) if (!keys.includes(k)) keys.push(k);
        const columnName = (k) => (/^(fid|geom)$/i.test(k) ? k + '_' : k);
        const columns = keys.map((k) => {
          const values = props.map((p) => p[k]).filter((v) => v !== null && v !== undefined && v !== '');
          const type = values.length && values.every((v) => typeof v === 'number') ? (values.every((v) => Number.isInteger(v)) ? 'integer' : 'number') : (!values.length && known.get(k)) || 'text';
          return { name: columnName(k), type };
        });
        const shapes = g.rows.map((r) => geo.parseGeometry(r.geometri));
        const idOf = (r) => (/^\d{1,15}$/.test(str(r.objektid)) ? Number(r.objektid) : null);
        let last = g.rows.reduce((m, r) => Math.max(m, idOf(r) || 0), 0);
        const kinds = new Set(shapes.filter((s) => s && s.type).map((s) => s.type.toUpperCase()));
        return {
          table, identifier: g.titel || table, geometryType: kinds.size === 1 ? Array.from(kinds)[0] : (!kinds.size && g.typ.toUpperCase()) || 'GEOMETRY', columns,
          rows: g.rows.map((r, i) => ({ fid: idOf(r) === null ? ++last : idOf(r), geometry: shapes[i] && shapes[i].type ? shapes[i] : null, values: keys.map((k) => { const v = props[i][k]; return v === undefined ? null : v !== null && typeof v === 'object' ? JSON.stringify(v) : v; }) })),
        };
      });
      const bytes = await D.require('io/export-kinds').writeGeoPackage({ srs, userVersion: 10400, features });
      return { bytes, map };
    }

    /**
     * A saved GeoPackage read as the importer reads it: {rows (row objects), plan (a plan's facts) or layers (their description)}.
     * @param {any} meta @param {Uint8Array} bytes @param {any} out what `outgoing` gave
     */
    async function read(meta, bytes, out) {
      if (new TextDecoder().decode(bytes.subarray(0, 16)) !== SQLITE) throw new Error(t('editapp.err.geo.notgpkg'));
      const file = new File([bytes], out.file ? out.file.name : out.name, { type: GPKG });
      if (meta.kind === 'layers') {
        const arrays = [];
        const layers = await D.require('data/plan-delivery').readLayers(file, { fileName: file.name }, (batch) => { arrays.push(...batch); });
        const rows = arrays.map((a) => { const o = {}; LAYER_FIELDS.forEach((n, i) => { o[n] = a[i]; }); return o; });
        // An exported layer's table is its layer again, in the file it came from.
        if (out.map) {
          for (const r of rows) { const m = out.map[r.lager]; if (m) { r.lager = m.namn; r.fil = m.fil; } }
          for (const l of layers.lager) { const m = out.map[l.namn]; if (m) { l.namn = m.namn; l.fil = m.fil; } }
        }
        return { rows, layers };
      }
      const { parsed, tables } = await D.require('io/importers/detaljplan').readGeoPackage(file, { fileName: file.name });
      const slag = (meta.plan || {}).slag;
      if (slag && parsed.plan.slag !== slag) throw new Error(t('editapp.err.geo.slag', { name: meta.name }));
      return { rows: parsed.rows, plan: parsed.plan, tables, links: parsed.links || [], headings: parsed.headings || {} };
    }

    /** The dataset's rows the saved file never held, kept as they are: an export's left-out rows, a plan's underlag. */
    async function keptRows(datasetId, meta, out) {
      if (meta.kind === 'layers' || (out.sent === 'original' && (meta.plan || {}).slag !== 'oversiktsplan')) return [];
      const names = (await datasets.columns(datasetId)).map((c) => c.name);
      const rows = plan.fromRows(names, await datasets.allRows(datasetId));
      const sent = out.sentIds ? new Set(out.sentIds.map(str)) : null;
      return rows.filter((r) => (sent ? !sent.has(str(r.objektid)) : str(r.tema) === 'underlag'));
    }

    /**
     * What a saved file holds, against the dataset now: `before` and `after` objects, `kept` (rows the file never held), and the
     * `warnings` the question shows (changes left in a -wal file, rows kept). @param {string} datasetId @param {Uint8Array} bytes
     * @param {{out: any, base?: Uint8Array, wal?: number}} options @returns {Promise<any>}
     */
    async function check(datasetId, bytes, options) {
      const meta = await datasets.get(datasetId);
      if (!handles(meta)) throw new Error(t('editapp.err.geo.kind'));
      const got = await read(meta, bytes, options.out);
      const kept = await keptRows(datasetId, meta, options.out);
      const warnings = [];
      if (Number(options.wal) > 0) warnings.push(t('editapp.warn.wal'));
      if (kept.length) warnings.push(t('editapp.warn.kept', { n: kept.length }));
      const had = meta.kind === 'layers' ? null : await read(meta, options.base || options.out.bytes, options.out);
      const facts = had ? factsChanged(meta.plan || {}, had, got).concat(linkChanges(had, got).length ? ['links'] : [], headingChanges(had, got).length ? ['headings'] : []) : [];
      if (facts.length) warnings.push(t('editapp.warn.facts', { what: facts.map((k) => t('editapp.facts.' + k)).join(', ') }));
      return { before: Number(meta.rowCount) || 0, after: got.rows.length + kept.length, kept: kept.length, warnings };
    }

    /** Which of a plan's facts belong to its documents, its decisions and its underlag; the rest are its other facts. */
    const PARTS = [['documents', ['handlingar', 'planbeskrivning', 'dokument', 'dokumentreferenser']],
      ['decisions', ['beslut', 'beslutsfakta', 'beslutslista', 'beslutId', 'beslutstyp', 'instans', 'diarienummer', 'beslutandeOrganisation', 'beslutandeOrgnr', 'beslutsinstans', 'datumPaborjat', 'datumAntagande', 'datumLagakraft', 'genomforandetid', 'genomforandetidStartar', 'datumOverklagat']],
      ['underlag', ['underlag']]];
    /** What a save changes beside the objects (P-1332), as keys of editapp.facts.* in a fixed order. @returns {string[]} */
    function factsChanged(now, had, got) {
      const facts = takeFacts(now, had, got); const found = new Set();
      for (const k of new Set(Object.keys(now).concat(Object.keys(facts)))) {
        if (JSON.stringify(said(now[k])) === JSON.stringify(said(facts[k]))) continue;
        const part = PARTS.find(([, keys]) => keys.includes(k)); found.add(part ? part[0] : 'other');
      }
      return PARTS.map(([name]) => name).concat(['other']).filter((name) => found.has(name));
    }

    /** Files held for the next `geo_edited` step on a dataset, by dataset id. */
    const held = new Map();
    /**
     * The saved GeoPackage becomes the dataset: an undoable step (`geo_edited`, in the history but not the recipe).
     * @param {string} datasetId @param {Uint8Array} bytes @param {{app: string, saves?: number, out: any, base?: Uint8Array, description?: string}} options
     * `base` the file the program had before this save (what went out, else the last save taken in)
     * @returns {Promise<any>} the dataset
     */
    async function adopt(datasetId, bytes, options) {
      const meta = await datasets.get(datasetId);
      if (!handles(meta)) throw new Error(t('editapp.err.geo.kind'));
      const got = await read(meta, bytes, options.out);
      const kept = await keptRows(datasetId, meta, options.out);
      const had = meta.kind === 'layers' ? null : await read(meta, options.base || options.out.bytes, options.out);
      held.set(datasetId, { got, had, kept, bytes, out: options.out });
      await D.ensure(['recipes']);
      await D.require('data/recipes').apply(datasetId, 'geo_edited', { app: 'qgis', saves: Number(options.saves) || 0 },
        { logAction: 'refresh', description: options.description || t('editapp.step.description', { app: t('editapp.app.qgis') }) });
      await datasets.save(datasetId);
      return datasets.get(datasetId);
    }

    const said = (v) => (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) ? null : v);
    /**
     * A plan's facts, documents, decisions and underlag after a save (P-1252): what the save changed against the file the program
     * had is taken, also what was removed; all else stays as the app has it now, with what the file has no place for. A file that has
     * lost tables (written anew with some of its layers) takes nothing away. @param {any} now @param {any} had both as `read` gives them
     * @param {any} got @returns {any}
     */
    function takeFacts(now, had, got) {
      const facts = Object.assign({}, now);
      const whole = had.tables.every((x) => got.tables.includes(x));
      for (const k of new Set(Object.keys(had.plan).concat(Object.keys(got.plan)))) {
        if (STAYS.includes(k) || JSON.stringify(said(had.plan[k])) === JSON.stringify(said(got.plan[k]))) continue;
        if (said(got.plan[k]) === null) { if (whole) delete facts[k]; continue; }
        // A document without a name never went into the file.
        facts[k] = k === 'handlingar' ? exchange.documents(got.plan[k]).concat((Array.isArray(now[k]) ? now[k] : []).filter((d) => d && !d.namn)) : got.plan[k];
      }
      return facts;
    }
    /**
     * What a save changed of a comprehensive plan's links between the text's sections and the areas (`dokumentavsnitt`, P-1361), against the file the program
     * had, as data/plan-edit takeLinks takes them: the links put in, those with another type, and those taken away, also with their area. A file that has
     * lost the table changes nothing. @param {any} had both as `read` gives them @param {any} got @returns {any[]}
     */
    function linkChanges(had, got) {
      if (![had, got].every((x) => (x.tables || []).some((n) => n.toLowerCase() === 'dokumentavsnitt'))) return [];
      const id = (l) => str(l.bokmarke).toLowerCase() + '\u0000' + plan.normId(l.objektid); const byId = (x) => new Map(x.links.map((l) => [id(l), l]));
      const areas = (x) => new Set(x.rows.map((r) => plan.normId(r.objektid))); const [before, after] = [byId(had), byId(got)]; const [then, now] = [areas(had), areas(got)];
      const lost = (l) => !!l.objektid && then.has(plan.normId(l.objektid)) && !now.has(plan.normId(l.objektid));
      const one = (l, gone) => ({ avsnitt: str(l.bokmarke), objektid: str(l.objektid), typ: str(l.typ), rubrik: str(l.rubrik), gone });
      return Array.from(before.values()).filter((l) => !after.has(id(l)) || lost(l)).map((l) => one(l, true))
        .concat(Array.from(after.values()).filter((l) => !lost(l) && l.known !== false && (!before.has(id(l)) || str(before.get(id(l)).typ) !== str(l.typ))).map((l) => one(l, false)));
    }
    /** The bookmarks whose heading a save changed (P-1397); one made empty is left as it was. @param {any} had @param {any} got @returns {Array<{avsnitt: string, rubrik: string}>} */
    function headingChanges(had, got) {
      const then = new Map(Object.entries(had.headings || {}).map(([k, v]) => [k.toLowerCase(), str(v)]));
      return Object.entries(got.headings || {}).filter(([k, v]) => str(v) && then.has(k.toLowerCase()) && then.get(k.toLowerCase()) !== str(v)).map(([avsnitt, v]) => ({ avsnitt, rubrik: str(v) }));
    }
    /** How many objects of each kind a plan has (its `antal`). */
    function counted(rows) {
      const out = {};
      for (const r of rows) { const k = r.objekttyp || r.tema || 'annan'; out[k] = (out[k] || 0) + 1; }
      return out;
    }

    /**
     * A GeoPackage saved in QGIS on the computer (through the bridge; data/geo-edit) becomes the plan or map layers: the rows read
     * anew with the rows it never held kept, the facts updated and, when the original went, the original replaced. Held like
     * `ifc_edited`'s file: undoable, in the history but never in a recipe, hidden from the assistant's operations.
     */
    ops.define({
      id: 'geo_edited', group: 'plan', manualPreview: true, internal: true,
      params: [{ name: 'app', type: 'text' }, { name: 'saves', type: 'number' }],
      async prepare(ctx) {
        const job = held.get(ctx.datasetId);
        held.delete(ctx.datasetId);
        if (!job) throw new Error(t('op.err.geo_edited.nofile'));
        ctx._geo = job;
      },
      async apply(ctx) {
        const job = ctx._geo;
        ctx._geo = null;
        if (!job) throw new Error(t('op.err.step.noresult'));
        const e = ctx.engine;
        const handle = await datasets.ensureOpen(ctx.datasetId);
        const isLayers = handle.meta.kind === 'layers';
        const rows = job.got.rows.concat(job.kept);
        rows.forEach((r, i) => { r.ordning = i; });
        const names = ctx.columns.map((c) => c.name);
        const next = await wholeTables.staged(e, { data: names });
        for (let i = 0; i < rows.length; i += 2000) await next.insert('data', plan.toRows(rows.slice(i, i + 2000), ctx.columns));
        let facts;
        if (isLayers) {
          const before = handle.meta.layers || {};
          facts = job.out.sent === 'original' ? job.got.layers : Object.assign({}, before, { lager: job.got.layers.lager });
        } else {
          facts = takeFacts(handle.meta.plan || {}, job.had, job.got);
          facts.antal = counted(rows);
        }
        // The rows, the facts and the file sent back change place in one moment; the links and the areas' lists follow from the rows.
        const key = isLayers ? 'layers' : 'plan'; const back = job.out.sent === 'original' && job.out.file; if (back) await dsFiles.ensureTable(e);
        await next.swap([{ sql: 'insert or replace into _meta (key, value) values (?, ?)', params: [key, JSON.stringify(facts)] }, ...(back ? [{ sql: `delete from ${dsFiles.TABLE} where name = ? and kind = ?`, params: [back.name, back.kind] },
          { sql: `insert into ${dsFiles.TABLE} (name, kind, type, size, bytes) values (?, ?, ?, ?, ?)`, params: [back.name, back.kind, GPKG, job.bytes.byteLength, job.bytes] }] : [])]);
        handle.meta[key] = facts; if (back) dsFiles.clearUrls(ctx.datasetId);
        if (!isLayers) {
          const links = linkChanges(job.had, job.got); await planEdit.takeLinks(e, links); const named = await planEdit.takeHeadings(e, headingChanges(job.had, job.got));
          // The areas' own list of their sections follows, with what was linked in the app meanwhile.
          await planEdit.refreshAreaDocs(ctx, links.map((l) => str(l.objektid)).filter(Boolean).concat(named));
        }
        return { rows: rows.length, kept: job.kept.length, sent: job.out.sent };
      },
      toSQL: () => ['-- ' + t('op.geo_edited.note')],
      toR: () => '# ' + t('op.geo_edited.note'),
    });

    return { APPS, handles, outgoing, check, adopt, layersPackage };
  });
})();
