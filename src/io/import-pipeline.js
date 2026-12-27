// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Import pipeline: pick an importer for a file, preview with inferred column types, let the user
 * adjust names and types, then parse everything and create a dataset. It loads with the importers as the group 'import'
 * (src/boot.js); the start reaches it through io/import, which waits for the group.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/import-pipeline', ['io/import', 'io/importers/csv', 'io/importers/excel', 'io/importers/json', 'io/importers/xml', 'io/importers/sqlite', 'io/importers/r-formats', 'io/importers/shapefile', 'io/importers/fixed-width', 'io/importers/tables', 'io/importers/geo', 'io/importers/gml', 'io/importers/cityjson', 'io/importers/landxml', 'io/importers/fgb', 'io/importers/osm', 'io/importers/citygml', 'io/importers/ids', 'io/importers/mif', 'io/importers/access', 'io/importers/documents', 'io/importers/images', 'io/importers/raster', 'io/importers/detaljplan', 'io/importers/graph', 'io/importers/model', 'io/importers/mesh', 'io/importers/las', 'io/importers/cloud', 'io/importers/plan-delivery', 'io/importers/planbeskrivning', 'io/sniff', 'io/ascii-grid', 'io/archive', 'io/formats', 'data/plan-delivery', 'data/plan', 'data/types', 'data/datasets', 'platform/tier'], (thin, csv, excel, json, xml, sqliteImp, rFormats, shapefile, fixedWidth, tables, geo, gml, cityjson, landxml, fgb, osm, citygml, idsImp, mif, access, documents, images, raster, detaljplanImp, graphImp, modelImp, meshImp, lasImp, cloudImp, deliveryImp, planDescImp, sniffer, grids, archive, formats, delivery, plan, types, datasets, tier) => {
    // Documents go before the table-in-document importer: a Word or Markdown file is a document unless "tables" is chosen.
    // A TIFF is a raster before it is a picture (the browsers cannot draw TIFF files).
    // The plan importer never detects by extension (resolveImporter sniffs JSON heads for it); it is listed for forced formats.
    // The meshes go before JSON and XML, which also know a file by its media type (COLLADA is XML, glTF is JSON).
    const importers = [excel, documents, raster, images, tables, geo, gml, cityjson, landxml, fgb, osm, citygml, idsImp, mif, meshImp, json, xml, sqliteImp, access, shapefile, rFormats, fixedWidth, csv, D.require('io/importers/icdd'), detaljplanImp, graphImp, modelImp, lasImp, cloudImp, planDescImp];
    /** Importers that turn one or several files into one dataset of their own kind (documents, rasters, images). */
    const collections = [documents, raster, images];

    /** Whether an importer (or the BCF or QGIS reader) knows the extension of a name; the file's type is not looked at. */
    function knownName(name) {
      const bare = { name: String(name || ''), type: '' };
      return /\.(bcf|bcfzip|qgs|qgz|sos)$/i.test(bare.name) || importers.some((i) => i.detect(bare));
    }
    /** Files renamed by their contents, with what they were recognised as; and the recognitions under way. */
    const recognised = new WeakMap();
    const pending = new WeakMap();
    /**
     * The file as the importers see it (decision F83 a). A name with an extension an importer knows decides, as before.
     * Otherwise the start of the file is read (io/sniff), and a sure signature gives the file the extension and type of what it
     * is: the same file under its own name with the extension added (a nameless one under the default name). An unsure one is
     * returned as it is, and keeps today's way (the person's choice, CSV by default).
     * @param {File} file @returns {Promise<File>}
     */
    function recognise(file) {
      // A gzip file is the file inside it, unpacked (io/archive), and recognised as that file.
      if (file && typeof file.slice === 'function' && /\.(gz|tgz)$/i.test(file.name || '') && !recognised.has(file)) {
        if (!pending.has(file)) pending.set(file, archive.gunzip(file).then((inner) => recognise(inner)));
        return pending.get(file);
      }
      // A height grid written as text is read as the GeoTIFF it says (io/ascii-grid); .txt is also a table's name, so its start decides.
      const known = !!file && knownName(file.name);
      if (!file || typeof file.slice !== 'function' || recognised.has(file) || (known && !/\.txt$/i.test(file.name))) return Promise.resolve(file);
      if (!pending.has(file)) {
        pending.set(file, (async () => {
          if (await grids.sniff(file).catch(() => false)) {
            try { const out = await grids.convert(file); recognised.set(out, { ext: 'tif', format: D.t('import.formats.asciigrid'), type: 'image/tiff', grid: true }); return out; } catch (err) { recognised.set(file, { unknown: true, error: err }); return file; }
          }
          if (known) return file;
          let found = null;
          try { found = await sniffer.sniff(file); } catch (err) { D.log('import', err); }
          // No sure signature: a text is read as a text document, paragraph by paragraph, rather than guessed as a table (decision
          // F119 a), and anything else is not read at all; the name is not changed for a guess (F120 a).
          if (!found) {
            let text = false;
            try { text = await sniffer.isText(file); } catch (err) { D.log('import', err); }
            if (!text) { recognised.set(file, { unknown: true }); return file; }
            found = { ext: 'txt', format: D.t('import.recognised.text.format'), type: 'text/plain', document: true };
          }
          const renamed = new File([file], `${file.name || D.t('datasets.default.name')}.${found.ext}`, { type: found.type || file.type, lastModified: file.lastModified });
          const path = /** @type {any} */ (file).webkitRelativePath || /** @type {any} */ (file).dmPath;
          if (path) /** @type {any} */ (renamed).dmPath = `${path}.${found.ext}`;
          recognised.set(renamed, found);
          return renamed;
        })());
      }
      return pending.get(file);
    }
    /**
     * What a .zip is besides the ZIPs the app reads whole (shapefiles, data packages, plan deliveries, KMZ, BCF and the like, which
     * io/sniff knows by their entries): `bundle` for a Dataspatium bundle or backup (a manifest.json of the app) or a package from
     * the field (a form or rows, data/field-form), whatever the file is called, `unknown` for any other ZIP, whose files are read one
     * by one (unpack); null for the rest and for a file that is no ZIP.
     * @param {File} file @returns {Promise<'bundle'|'unknown'|null>}
     */
    async function zipKind(file) {
      if (!file || !/\.zip$/i.test(file.name || '')) return null;
      let list;
      try { list = await archive.entries(file); } catch (_err) { return null; }
      // An empty ZIP has nothing to sort; the shapefile reader says what it lacks, as before.
      if (!list.length) return null;
      // An application's package (io/importers/permit-package) is read whole, by its table of contents.
      if (list.some((e) => !e.path.includes('/') && /\.json$/i.test(e.path)) && await D.require('io/importers/permit-package').sniff(file)) return null;
      // A linked container (io/importers/icdd) is read whole; its documents are opened from it.
      if (list.some((e) => /^([^/]+\/)?index\.rdf$/i.test(e.path))) return null;
      // An environmental product declaration with the data sets it refers to (io/importers/epd) is read whole.
      if (list.some((e) => /\.xml$/i.test(e.path)) && await D.require('io/importers/epd').sniffZip(file)) return null;
      // A German plan with its documents (io/importers/xplan-archive) is read whole.
      if (list.some((e) => /\.(gml|xml)$/i.test(e.path)) && await D.require('io/importers/xplan-archive').sniff(file)) return null;
      const manifest = list.find((e) => e.path === 'manifest.json');
      if (manifest && manifest.size < 1048576) {
        try {
          const m = JSON.parse(await (await archive.entryFile(file, manifest)).text());
          if (m && (m.app === 'Dataspatium' || m.kind === 'field-form' || m.kind === 'field-rows')) return 'bundle';
        } catch (_err) { /* not the app's */ }
      }
      // io/sniff's guess from a manifest.json alone is no ZIP the app reads whole.
      const found = await sniffer.sniff(file);
      return found && found.id !== 'manifest' ? null : 'unknown';
    }
    /** The extensions of files read beside another (a shapefile's dbf and prj, a MIF's mid). */
    const PARTS = new Set(formats.FORMATS.flatMap((f) => f.parts || []));
    /**
     * A ZIP's files that the app reads (by their name, or by their contents when the name has no extension), unpacked one at a
     * time, and the others with the reason they are left out (io/archive choose).
     * @param {File} file @returns {Promise<{files: File[], skipped: Array<{name: string, reason: string}>}>}
     */
    async function unpack(file) {
      const list = await archive.entries(file);
      const base = String(/** @type {any} */ (file).dmPath || file.name).replace(/\.zip$/i, '');
      const wanted = (path) => {
        const name = path.split('/').pop() || '';
        const ext = (/\.([^./]+)$/.exec(name) || ['', ''])[1].toLowerCase();
        return !ext || knownName(name) || grids.EXT.test(name) || PARTS.has(ext) || ext === 'ipynb' || ext === 'gz' || ext === 'tgz';
      };
      const { take, left } = archive.choose(list, wanted);
      const files = [];
      for (const e of take) {
        try { files.push(await archive.entryFile(file, e, base)); } catch (err) { D.log('import', err); left.push({ name: e.path, reason: 'error' }); }
      }
      return { files, skipped: left };
    }

    /** What a file's contents were recognised as ({ext, format, type}), or null when its name decided. @param {File} file */
    function recognisedAs(file) { const found = recognised.get(file); return found && !found.unknown ? found : null; }

    /** @param {File} file @param {string} [forced] importer id */
    function importerFor(file, forced) {
      if (forced) { const found = importers.find((i) => i.id === forced); if (found) return found; }
      // A file without a known extension that no signature knows (recognise): a text is a document, anything else is not read.
      const guess = recognised.get(file);
      if (guess && guess.document) return documents;
      if (guess && guess.error) throw guess.error;
      if (guess && guess.unknown) throw new Error(D.t('import.err.unrecognised', { name: file.name || D.t('datasets.default.name') }));
      // The name goes before the media type, which another program may have given: an .ifcx file sent as application/json is a model (P-855).
      const named = { name: String(file.name || ''), type: '' };
      return importers.find((i) => i.detect(named)) || importers.find((i) => i.detect(file)) || csv;
    }

    /**
     * Like importerFor, but looks at the start of the file where the extension is ambiguous: a TopoJSON
     * topology saved as .json goes to the map importer, an Excel 2003 XML workbook saved as .xml to the
     * spreadsheet importer.
     * @param {File} file @param {string} [forced] importer id
     */
    async function resolveImporter(file, forced) {
      if (forced === 'datapackage') return D.require('io/datapackage');
      if (forced === 'bcf' || (!forced && /\.(bcf|bcfzip)$/i.test(file.name || ''))) {
        // The BCF importer loads with the group 'cde' (src/boot.js); a tier that reads no BCF files refuses them before that.
        tier.guard('import:bcf');
        return D.ensure(['cde'], () => D.require('io/importers/bcf'));
      }
      // An IFC5 file as a graph of its layers, only when asked for (P-799); the file is otherwise read as a building model.
      if (forced === 'ifcx') {
        tier.guard('import:ifcx');
        return D.ensure(['ifcx'], () => D.require('io/importers/ifcx-graph'));
      }
      // MapInfo's binary table (a .tab text that starts with !table, with .map, .dat and .id beside it) is read by the MIF importer.
      if (!forced && await mif.isTab(file)) return mif;
      if (!forced && /\.zip$/i.test(file.name) && await D.require('io/datapackage').sniff(file)) return D.require('io/datapackage');
      // An application's package for a building permit: the model with the package's checks (PLAN 28.8, L4).
      if (forced === 'permitpackage' || (!forced && /\.zip$/i.test(file.name) && await D.require('io/importers/permit-package').sniff(file))) return D.require('io/importers/permit-package');
      // The preview answers with the importer's name, and the import then asks for it by that name.
      if (forced === 'kontrollplan') return D.require('io/importers/kontrollplan');
      // A linked container (ICDD) saved as .zip, by its index.rdf.
      if (!forced && /\.zip$/i.test(file.name) && await D.require('io/importers/icdd').sniffZip(file)) return D.require('io/importers/icdd');
      if (forced === 'epd' || (!forced && /\.zip$/i.test(file.name) && await D.require('io/importers/epd').sniffZip(file))) return D.require('io/importers/epd');
      if (forced === 'xplanarchive' || (!forced && /\.zip$/i.test(file.name) && await D.require('io/importers/xplan-archive').sniff(file))) return D.require('io/importers/xplan-archive');
      // A ZIP of other files is read file by file (sortFiles); asked for as one file, it says so.
      if (!forced && await zipKind(file) === 'unknown') throw new Error(D.t('import.err.zip.many', { name: file.name }));
      // An archive package of a plan (metadata/PREMIS.xml with the plan in content/), zipped as a whole.
      if (forced === 'planarchive' || (!forced && /\.zip$/i.test(file.name) && await D.require('io/importers/plan-archive').sniff(file))) return D.require('io/importers/plan-archive');
      // A digital översiktsplan delivered as a ZIP: GeoPackages with their Word files, a manifest.xml or a metadata.xml.
      if (forced === 'opdelivery' || (!forced && /\.zip$/i.test(file.name) && await deliveryImp.sniff(file))) return deliveryImp;
      // A planbeskrivning after Lantmäteriet's specification is a Word file with a custom XML part; it becomes a map table (IB-14 c).
      if (!forced && /\.docx$/i.test(file.name || '') && await planDescImp.sniff(file)) return planDescImp;
      // A Norwegian plan as SOSI text (.sos) or as plan GML goes to the plan importer (IB-14); other SOSI files are not read.
      if (!forced && /\.sos$/i.test(file.name || '')) {
        const head = new TextDecoder('latin1').decode(new Uint8Array(await file.slice(0, 65536).arrayBuffer()));
        if (detaljplanImp.sniffNorwegian(head)) return detaljplanImp;
        throw new Error(D.t('import.err.sosi'));
      }
      const importer = importerFor(file, forced);
      // A Markdown or Word file that is one table is a table; one with other text is a document.
      if (!forced && importer === documents && await tables.onlyTable(file)) return tables;
      if (forced || (importer !== json && importer !== xml && importer !== geo && importer !== gml)) return importer;
      const head = await file.slice(0, 65536).text();
      // An IFC model written as ifcXML or ifcJSON, saved as .xml or .json.
      if ((importer === json && sniffer.ifcJson(head)) || (importer === xml && sniffer.ifcXml(head))) return modelImp;
      // A glTF saved as .json is a mesh model.
      if (importer === json && sniffer.gltfJson(head)) return meshImp;
      // A CityJSON city model saved as .json goes to its own reader.
      if (importer === json && cityjson.sniff(head)) return cityjson;
      // A control plan in the exchange format (KPL-12): checked against its schema and read as a table for the committee.
      if (importer === json && D.require('io/importers/kontrollplan').sniff(head)) return D.require('io/importers/kontrollplan');
      // Digital plans (national specification, NGP reference objects, ÖP exchange model) are GeoJSON with markers; NGP reference
      // objects of several plans (a municipality's plan areas) are a map of the plans, read as the GeoJSON they are (FU-3230).
      if ((importer === json || importer === geo) && detaljplanImp.sniff(head)) return (await detaljplanImp.plansIn(file)) > 1 ? importer : detaljplanImp;
      // Graphs: node-link JSON, GraphML and GEXF (XML) are recognised by their contents.
      if ((importer === json || importer === xml) && graphImp.sniff(head)) return graphImp;
      if (importer === json && /"type"\s*:\s*"Topology"/.test(head)) return geo;
      if (importer === xml && /urn:schemas-microsoft-com:office:spreadsheet/.test(head)) return excel;
      if ((importer === xml || importer === gml) && (detaljplanImp.sniffNorwegian(head) || detaljplanImp.sniffXplan(head))) return detaljplanImp;
      // A CityGML city model, as .gml or .xml, goes to its own reader before the GML reader.
      if ((importer === xml || importer === gml) && citygml.sniff(head)) return citygml;
      // GML saved as .xml (a WFS answer, an INSPIRE download) goes to the GML reader.
      if (importer === xml && gml.sniff(head)) return gml;
      // LandXML (surveys, alignments, terrain) saved as .xml.
      if (importer === xml && landxml.sniff(head)) return landxml;
      // An environmental product declaration in ILCD+EPD.
      if (importer === xml && D.require('io/importers/epd').sniff(head)) return D.require('io/importers/epd');
      // An IDS file saved as .xml.
      if (importer === xml && idsImp.sniff(head)) return idsImp;
      // OpenStreetMap XML saved as .xml (an Overpass answer).
      if (importer === xml && osm.sniff(head)) return osm;
      return importer;
    }

    /** Parse a file to a raw table with the importer its options name (a linked file read again keeps its options). */
    async function parse(file, options = {}) {
      file = await recognise(file);
      const importer = await resolveImporter(file, options.format);
      if (importer.viaR) throw new Error(D.t('linked.err.viar'));
      return importer.parse(file, options);
    }
    // The pure helpers live in io/import at start, so that the start reaches them without the importers.
    const { baseName, materialize, intoDataset, typingAhead, folderOf, notesOf, withNotes } = thin;

    /** A file of no bytes is said to be empty, before an importer stumbles on it. @param {File} file */
    const filled = (file) => { if (file && file.size === 0) throw new Error(D.t('import.err.empty')); };
    /**
     * Preview a file: columns, sample rows and inferred types.
     * @param {File} file
     * @param {Record<string, any>} [options] format, encoding, delimiter, header, sheet, path, decimal
     */
    async function preview(file, options = {}) {
      filled(file); file = await recognise(file);
      const importer = await resolveImporter(file, options.format);
      // A file that only a feature of a higher tier reads (platform/tier, `import:<id>`: BCF files) is refused before it is read.
      tier.guard('import:' + importer.id);
      const p = await importer.preview(file, options);
      // An NGP file of several plans, read as a map: the preview says how many plans it has and why it is no plan.
      if (importer === json && detaljplanImp.plansCounted(file) > 1) p.planMany = detaljplanImp.plansCounted(file);
      // A GeoPackage in Boverket's ÖP model can be imported whole as a comprehensive plan.
      if (importer === sqliteImp && p.gpkg && plan.isOpGeoPackage(p.tables)) { p.oversiktsplan = true; p.planGpkg = 'oversiktsplan'; }
      // A detaljplan in Rita Detaljplan's GeoPackage, and the Nordic plan GeoPackages (Norwegian reguleringsplan/kommuneplan,
      // Icelandic stafrænt deiliskipulag) likewise.
      else if (importer === sqliteImp && p.gpkg && plan.isDpGeoPackage(p.tables)) p.planGpkg = 'detaljplan';
      else if (importer === sqliteImp && p.gpkg && plan.nordic.gpkgKind(p.tables)) p.planGpkg = plan.nordic.gpkgKind(p.tables);
      // Any GeoPackage with several feature layers can also be imported whole, as one dataset of the kind layers.
      if (importer === sqliteImp && p.gpkg) p.layerCount = (p.featureTables || []).length;
      // A coordinate system the app cannot convert: the places are kept as they are, but not drawn (Inhämta says so).
      const named = p.crs || (p.plan && p.plan.crs) || '';
      if (named && D.require('data/geo').crsUnknown(named)) p.crsUnknown = String(named);
      const columns = types.cleanColumnNames(p.columns);
      const inferred = types.inferColumns(columns, p.dataRows, { decimal: options.decimal });
      // Declared types (SQLite schemas) win over inference for empty or ambiguous columns.
      if (p.declaredTypes) inferred.forEach((c, i) => { if (p.declaredTypes[i] && (p.declaredTypes[i] !== 'text' || c.type === 'text')) c.type = p.declaredTypes[i]; });
      // A file recognised by its contents says so in the preview, with the format it was recognised as.
      const found = recognisedAs(file);
      if (found) p.recognised = found.format;
      if (found && found.document) p.recognisedText = true;
      if (found && found.grid) p.recognisedGrid = true;
      return Object.assign(p, { importer: importer.id, columns, inferred: inferred.map((c, i) => Object.assign({ include: true, label: columns[i], sourceName: p.columns[i] }, c)) });
    }

    /** Delimited files at least this large are streamed in chunks instead of being read as one string. */
    const STREAM_BYTES = 64 * 1024 * 1024;

    /** Files that come along with a folder and hold no data. */
    const JUNK = /^(thumbs\.db|desktop\.ini|\.ds_store)$|^\._/i;
    /**
     * A mixed choice of files, sorted: pictures become one collection, documents another, and every other file a dataset of
     * its own. What the app cannot read is listed, not guessed at. When the choice holds one or more GeoPackages with Word files,
     * a manifest.xml or a metadata.xml, `delivery` offers all of them as one digital översiktsplan (data/plan-delivery); `op`
     * says whether a GeoPackage follows the ÖP model, which makes it the choice by default.
     * @param {File[]} files
     * @returns {Promise<{groups: Array<{importer: string, collection: boolean, files: File[], name?: string}>, skipped: File[], delivery: {importer: string, collection: boolean, files: File[], op: boolean, name: string}|null}>}
     */
    async function sortFiles(files) {
      const collected = new Map(); const singles = []; const skipped = [];
      // A ZIP of other files is its files (unpack), each sorted as if it lay in a folder of the ZIP's name.
      const all = [];
      for (const file of Array.from(files)) {
        if (await zipKind(file) !== 'unknown') { all.push(file); continue; }
        const got = await unpack(file);
        all.push(...got.files);
        skipped.push(...got.skipped);
      }
      files = all;
      // An archive package of a plan (a folder with metadata/PREMIS.xml) is read whole: its files are one plan, not a mix.
      const packages = [];
      const archive = D.require('io/importers/plan-archive');
      while (archive.isPackage(files)) {
        const { map, root } = archive.byPath(files);
        const inPackage = new Set(map.values());
        packages.push({ importer: 'planarchive', collection: false, files: Array.from(inPackage), name: root });
        files = files.filter((f) => !inPackage.has(f));
      }
      // The app's own files and Jupyter notebooks are no data: each is added as what it is (io/url-import).
      const ownFiles = []; const urlImport = D.require('io/url-import');
      for (const f of files) if (!JUNK.test(f.name) && await urlImport.configText(f)) ownFiles.push(f);
      if (ownFiles.length) files = files.filter((f) => !ownFiles.includes(f));
      for (const f of ownFiles) singles.push({ importer: 'own', collection: false, files: [f] });
      // A shapefile's parts go with its .shp (io/importers/shapefile bundle), an IFCX model's layers with its base (ifcx-layers). The other files by their contents where their names
      // say nothing; a package keeps its paths for its checksums.
      files = await D.require('io/importers/ifcx-layers').bundle(await Promise.all(grids.bundle(mif.bundle(shapefile.bundle(files))).map(recognise)));
      // An IFC file's pictures lie in its own folder or below it: those it names go with the model and are no images of their own.
      const pathOf = (f) => String(f.webkitRelativePath || f.dmPath || f.name); const beside = files.filter((f) => /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name));
      if (beside.length) for (const f of files.filter((x) => /\.ifc$/i.test(x.name))) { const dir = pathOf(f).replace(/[^/]*$/, ''); const near = beside.filter((p) => pathOf(p).startsWith(dir));
        /** @type {any} */ (f).dmPictures = near.length ? await D.require('data/model-surfaces').named(new Uint8Array(await f.arrayBuffer()), near).catch((err) => { D.log('import', err); return []; }) : []; }
      const withModel = new Set(files.flatMap((f) => /** @type {any} */ (f).dmPictures || []));
      for (const file of files) {
        if (JUNK.test(file.name) || withModel.has(file)) continue;
        if (/\.zip$/i.test(file.name) && await D.require('io/importers/permit-package').sniff(file)) { singles.push({ importer: 'permitpackage', collection: false, files: [file] }); continue; }
        // A height grid that is broken is left out with the others the app cannot read, a .txt too.
        if ((recognised.get(file) || {}).error) { D.log('import', recognised.get(file).error); skipped.push(file); continue; }
        // BCF's importer is not among those loaded at start (resolveImporter), so its files are known by their name.
        if (!/\.(bcf|bcfzip)$/i.test(file.name) && !importers.some((i) => i.detect(file)) && !(await D.require('io/datapackage').sniff(file))) { skipped.push(file); continue; }
        let importer;
        try { importer = await resolveImporter(file); } catch (err) { D.log('import', err); skipped.push(file); continue; }
        if (importer.collection) {
          if (!collected.has(importer.id)) collected.set(importer.id, { importer: importer.id, collection: true, files: [] });
          collected.get(importer.id).files.push(file);
        } else singles.push(Object.assign({ importer: importer.id, collection: false, files: [file] }, importer === sqliteImp ? await wholeOf(file) : null));
      }
      const groups = Array.from(collected.values());
      const folder = folderOf(files);
      for (const g of groups) g.name = groups.length === 1 && folder ? folder : g.files.length === 1 ? g.files[0].name.replace(/\.[^.]+$/, '') : D.t('import.collection.' + g.importer, { n: g.files.length });
      return { groups: packages.concat(groups, singles), skipped, delivery: files.length > 1 ? await delivery.candidate(files) : null };
    }
    /**
     * How a GeoPackage among other files is read: a plan as a plan, as when it is chosen alone, and one of several layers whole, since
     * one table of it would leave the rest out without a word (J145). @param {File} file
     * @returns {Promise<{options: any, whole: {plan?: string, layers?: number}}|null>} null: its table
     */
    async function wholeOf(file) {
      try {
        const p = await preview(file, { format: 'sqlite', previewRows: 1 });
        if (p.planGpkg) return { options: { plan: true }, whole: { plan: p.planGpkg } };
        if ((p.layerCount || 0) > 1) return { options: { layers: true }, whole: { layers: p.layerCount } };
      } catch (err) { D.log('import', err); /* told again, with the file's name, when it is read */ }
      return null;
    }
    /**
     * Read the groups one at a time. A file that fails does not stop the others.
     * @param {any[]} groups @param {Function} [progress]
     * @returns {Promise<Array<{group: any, meta: any, own?: any, error: string|null}>>} own: what one of the app's own files became (io/url-import importConfig)
     */
    async function runSorted(groups, progress) {
      const out = []; const few = datasets.fewOpen();
      for (let i = 0; i < groups.length; i++) {
        const group = groups[i];
        const at = { index: i, total: groups.length, file: group.files[0].name }; let step = '';
        if (progress) progress(at);
        /** Of one file only a model's long steps are told, with the way to stop them (data/model-intake). */
        const long = (/** @type {any} */ p) => { const is = ['upgrade', 'repair'].includes(p.step) ? p.step : ''; if (progress && is !== step) progress(is ? p : at); step = is; };
        try {
          if (group.importer === 'own') { out.push({ group, meta: null, own: await D.require('io/url-import').importConfig(await group.files[0].text(), group.files[0].name), error: null }); continue; }
          const meta = group.importer === 'planarchive' ? await D.require('io/importers/plan-archive').importFiles(group.files, {})
            : group.importer === 'opdelivery' ? await delivery.importDelivery(group.files, { folder: folderOf(group.files) })
            : group.collection ? await runFiles(group.files, { format: group.importer }, group.name) : await run(group.files[0], Object.assign({ format: group.importer }, group.options || {}), null, group.name, long);
          out.push({ group, meta, error: null });
        } catch (err) { out.push({ group, meta: null, error: String((err && err.message) || err) }); }
        await few.trim();
      }
      few.stop();
      return out;
    }

    /**
     * Full import.
     * @param {File} file
     * @param {Record<string, any>} options importer options (format, encoding, delimiter, header, sheet, path, decimal)
     * @param {Array<any>|null} specs column specs from the wizard, or null to use inferred types
     * @param {string} [name]
     */
    /** The collection importer that takes every one of the files (all documents, or all images), or null. */
    function collectionFor(files, forced) {
      if (!files || !files.length) return null;
      if (forced) { const found = collections.find((i) => i.id === forced); return found || null; }
      return collections.find((i) => files.every((f) => i.accepts(f))) || null;
    }

    /**
     * Import several files as one dataset of a collection kind (documents or images).
     * @param {File[]} files @param {any} options @param {string} [name] @param {Function} [progress]
     */
    async function runFiles(files, options = {}, name, progress) {
      files = await Promise.all(Array.from(files || []).map(recognise));
      const importer = collectionFor(files, options.format);
      if (!importer) throw new Error(D.t('import.err.collection'));
      return importer.importFiles(files, options, name, progress);
    }

    /** The columns left out at the import, kept with its options: a later version from a server does not bring them in again (P-772). */
    const leftOut = (columnSpecs, names) => { const out = columnSpecs.map((c, i) => (c.include === false ? names[i] : '')).filter(Boolean); return out.length ? { leftOut: out } : {}; };

    async function run(file, options, specs, name, progress) {
      filled(file); file = await recognise(file);
      const importer = await resolveImporter(file, options.format);
      tier.guard('import:' + importer.id);
      // A document or image keeps its kind and its files; the column step does not apply to it.
      if (importer.collection) return importer.importFiles([file], options, name, progress);
      // A digital plan becomes a plan dataset (rows per provision, the original kept); so does an ÖP-model GeoPackage when asked.
      // A mesh (OBJ, STL) is a model dataset; so are CityJSON, CityGML and LandXML when Inhämta's switch asks for them in 3D.
      // A LandXML file with nothing but terrain is its terrain, unless the map layer was asked for (P-2606).
      if (importer.id === 'landxml' && options.model === undefined && await landxml.onlySurfaces(file)) options = Object.assign({}, options, { model: true });
      if (importer.id === 'mesh' || importer.id === 'las' || importer.id === 'cloud' || (options.model && (importer.id === 'cityjson' || importer.id === 'citygml' || importer.id === 'landxml'))) return importer.importFile(file, options, name, progress);
      if (importer.id === 'detaljplan' || importer.id === 'planarchive' || importer.id === 'xplanarchive' || importer.id === 'opdelivery' || importer.id === 'graph' || importer.id === 'ifcx' || importer.id === 'model' || importer.id === 'datapackage' || importer.id === 'bcf' || importer.id === 'ids' || importer.id === 'kontrollplan' || importer.id === 'epd' || importer.id === 'icdd' || importer.id === 'permitpackage') return importer.importFile(file, options, name, progress);
      // A plan GeoPackage whole: an ÖP-model one through data/plan-delivery (a delivery of one file, with its sections and
      // links), the others as their plan (data/plan-delivery hands them to the plan importer).
      if (importer.id === 'sqlite' && options.plan) return delivery.importDelivery([file], options, name, progress);
      // Any GeoPackage whole: every feature layer in one dataset of the kind layers.
      if (importer.id === 'sqlite' && options.layers) return delivery.importLayers(file, options, name, progress);
      // A GeoParquet file is read by R but comes back as a table with its geometry, which goes the way below (PLAN 12 c).
      const geoTable = importer.viaR && importer.geoTable ? await importer.geoTable(file) : null;
      if (importer.viaR && !geoTable) return importer.importViaR(file, name || baseName(file.name), options);
      if (importer.id === 'sqlite') {
        // A Dataspatium file is restored with its metadata, log and versions intact.
        const info = await sqliteImp.preview(file, Object.assign({}, options, { previewRows: 1 }));
        if (info.dataspatium) return datasets.importBytes(await file.arrayBuffer(), name ? { name } : {});
      }
      if (importer.id === 'csv' && (options.stream || file.size >= STREAM_BYTES)) return runStream(file, options, specs, name, progress);
      const inputOf = (/** @type {string[]} */ names, /** @type {any[]} */ columnSpecs, /** @type {any} */ meta) => ({
        name: name || baseName(file.name),
        // A pasted text read as the format it was recognised as (Klistra in in Inhämta) is still a pasted text.
        source: options.pasted ? { kind: 'paste', format: meta.format } : { kind: 'file', fileName: file.name, size: file.size, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null, format: meta.format, linked: !!options.linked, ...(options.beside ? { beside: true } : {}) },
        importOptions: Object.assign({}, options, meta, leftOut(columnSpecs, names)),
      });
      const ahead = importer.id === 'csv' && !options.reproject ? typingAhead(specs, options, inputOf) : null; let made;
      try {
        const table = geoTable || await importer.parse(file, options, ahead || undefined);
        table.columns = types.cleanColumnNames(table.columns);
        if (ahead) made = await ahead.finish(table);
        else {
          const columnSpecs = specs || types.inferColumns(table.columns, table.rows, { decimal: options.decimal }).map((c) => Object.assign({ include: true }, c));
          made = await intoDataset(table, columnSpecs, options, inputOf(table.columns, columnSpecs, table.meta));
        }
      } catch (err) { if (ahead) ahead.drop(); throw err; }
      const { meta, typed } = made;
      return withNotes(meta, notesOf([typed]));
    }

    /**
     * Chunked import of a large delimited file: PapaParse streams the File, each chunk is typed and
     * inserted into the new dataset's engine, and the text never sits in memory as a whole. Column types
     * come from the wizard (specs) or are inferred from the first chunk. `progress({rows})` after each chunk.
     */
    async function runStream(file, options, specs, name, progress) {
      let handle = null; let names = null; let columnSpecs = specs;
      /** What each part says beside its rows (notesOf), and the zone a column got in it, kept for the parts that follow. */
      const parts = [];
      const took = (part) => {
        parts.push({ columns: part.columns, lost: part.lost, mixed: part.mixed, rows: [], read: part.rows.length });
        const zones = new Map(part.columns.filter((c) => c.zone).map((c) => [c.name, c.zone]));
        if (zones.size) columnSpecs = columnSpecs.map((s) => (zones.has(s.name) ? Object.assign({}, s, { zone: zones.get(s.name) }) : s));
      };
      try {
        const result = await csv.parseStream(file, options, async (rows, info) => {
          if (!handle) {
            names = types.cleanColumnNames(info.columns);
            // Without specs from the wizard the types are inferred from the first chunk that has rows.
            if (!columnSpecs && !rows.length) return;
            if (!columnSpecs) columnSpecs = types.inferColumns(names, rows, { decimal: options.decimal }).map((c) => Object.assign({ include: true }, c));
            const first = materialize({ columns: names, rows }, columnSpecs, options);
            if (first.decimals.size) columnSpecs = columnSpecs.map((s) => (first.decimals.has(s.name) ? Object.assign({}, s, { decimal: first.decimals.get(s.name) }) : s));
            took(first);
            handle = await datasets.createEmpty({
              name: name || baseName(file.name), columns: first.columns,
              source: { kind: 'file', fileName: file.name, size: file.size, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null, format: 'csv', linked: !!options.linked, ...(options.beside ? { beside: true } : {}) },
              importOptions: Object.assign({}, options),
            });
            await datasets.appendImportRows(handle, first.rows);
          } else {
            // A value that does not fit first in this part: the column changes type in the rows already in, and in those that follow.
            const now = new Map(handle.columns.map((c) => [c.name, c.type]));
            const next = materialize({ columns: names, rows }, columnSpecs.map((s) => Object.assign({}, s, { type: now.get(s.name) || s.type })), options);
            if (next.decimals.size) columnSpecs = columnSpecs.map((s) => (next.decimals.has(s.name) ? Object.assign({}, s, { decimal: next.decimals.get(s.name) }) : s));
            if (next.widened.length) await datasets.widen(handle, Object.fromEntries(next.widened.map((i) => [handle.columns[i].name, next.columns[i].type])));
            took(next); await datasets.setZones(handle, next.columns);
            await datasets.appendImportRows(handle, next.rows);
          }
          if (progress) progress({ rows: info.total, bytes: file.size });
        });
        if (!handle) {
          // An empty file: create the dataset from the header alone.
          if (!result.columns.length) throw new Error(D.t('import.err.nocolumns'));
          names = types.cleanColumnNames(result.columns);
          columnSpecs = columnSpecs || names.map((n) => ({ name: n, type: 'text', include: true }));
          handle = await datasets.createEmpty({ name: name || baseName(file.name), columns: materialize({ columns: names, rows: [] }, columnSpecs, options).columns, source: { kind: 'file', fileName: file.name, size: file.size, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null, format: 'csv', linked: !!options.linked, ...(options.beside ? { beside: true } : {}) }, importOptions: Object.assign({}, options) });
        }
        return withNotes(await datasets.finishImport(handle, { importOptions: Object.assign({}, options, result.meta, leftOut(columnSpecs, names)), streamed: true }), notesOf(parts));
      } catch (err) {
        if (handle) datasets.abortImport(handle);
        throw err;
      }
    }

    /** Import pasted text as a dataset. */
    async function runText(text, options, specs, name) {
      const table = await csv.parseText(text, options);
      table.columns = types.cleanColumnNames(table.columns);
      const columnSpecs = specs || types.inferColumns(table.columns, table.rows, { decimal: options.decimal }).map((c) => Object.assign({ include: true }, c));
      const typed = materialize(table, columnSpecs, options); const { columns, rows } = typed;
      return withNotes(await datasets.create({ name: name || D.t('import.paste.name'), columns, rows, source: { kind: 'paste', format: 'text' }, importOptions: Object.assign({}, options, table.meta) }), notesOf([typed]));
    }

    /** The formats of bundled examples that are read by their importer as the file itself would be: plans, models, graphs, JSON. */
    const PRESET_FILES = new Set(['detaljplan', 'model', 'graph', 'json']);
    /**
     * Import one of the bundled example datasets (see presets/presets.js). A plan, a model, a graph or a JSON file goes through its
     * importer as the file would, and keeps the example's short name, description and origin. A sample model fetched on request
     * (ui/import/sample-models) comes with its bytes, its description with the credit and what its source adds (the file's
     * address and SHA-256).
     * @param {{id: string, name: string, asset?: string, remote?: {fileName: string}, format?: string, options?: any, source?: any, description?: string}} preset
     * @param {{bytes?: ArrayBuffer, description?: string, source?: any}} [extra]
     */
    async function runPreset(preset, extra = {}) {
      const text = extra.bytes || await D.assets.loadText(/** @type {string} */ (preset.asset));
      if (preset.format && PRESET_FILES.has(preset.format)) {
        const fileName = (preset.remote && preset.remote.fileName) || String(preset.asset).split('/').pop() || preset.id;
        const title = preset.nameKey ? D.t(preset.nameKey) : preset.name;
        const meta = await run(new File([text], fileName), Object.assign({ format: preset.format }, preset.options || {}), null, title);
        return datasets.updateMeta(meta.id, {
          shortName: await datasets.uniqueShortName(preset.shortName || title, meta.id),
          description: extra.description || (preset.descriptionKey ? D.t(preset.descriptionKey) : (preset.description || '')),
          source: Object.assign({}, meta.source || {}, { kind: 'preset', preset: preset.id }, preset.source || {}, extra.source || {}),
        });
      }
      const options = Object.assign({ header: true }, preset.options || {});
      let table;
      if (preset.format === 'geojson') {
        // Bundled boundaries: a FeatureCollection becomes one row per feature with a geometry text column.
        table = Object.assign(json.tabulate(json.toRecords(json.parseJsonText(text), '')), { meta: { format: 'geojson' } });
      } else {
        table = await csv.parseText(text, options);
      }
      table.columns = types.cleanColumnNames(table.columns);
      const specs = types.inferColumns(table.columns, table.rows, { decimal: options.decimal }).map((c) => Object.assign({ include: true }, c));
      const { columns, rows } = materialize(table, specs, options);
      const name = preset.nameKey ? D.t(preset.nameKey) : preset.name;
      const description = preset.descriptionKey ? D.t(preset.descriptionKey) : (preset.description || '');
      return datasets.create({ name, shortName: preset.shortName, description, columns, rows, source: Object.assign({ kind: 'preset', preset: preset.id }, preset.source || {}), importOptions: Object.assign({}, options, table.meta) });
    }

    async function previewText(text, options = {}) {
      const table = await csv.parseText(text, options);
      const columns = types.cleanColumnNames(table.columns);
      const inferred = types.inferColumns(columns, table.rows, { decimal: options.decimal });
      return { kind: 'text', columns, dataRows: table.rows.slice(0, 100), header: table.meta.header, delimiter: table.meta.delimiter, totalRows: table.rows.length, importer: 'csv', inferred: inferred.map((c, i) => Object.assign({ include: true, label: columns[i], sourceName: table.columns[i] }, c)) };
    }

    return { importers, importerFor, resolve: resolveImporter, recognise, recognisedAs, zipKind, unpack, preview, parse, run, runText, runFiles, collectionFor, sortFiles, runSorted, runPreset, previewText };
  });
})();
