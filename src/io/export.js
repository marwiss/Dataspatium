// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Exporters: CSV (Swedish Excel profile or standard), Excel (xlsx via SheetJS), JSON and the raw
 * SQLite file. Every format can be re-imported; SQLite keeps types and metadata exactly.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/export', ['data/datasets', 'platform/files', 'data/geo', 'data/kinds', 'platform/turns', 'io/spreadsheet-writer', 'data/credit'], (datasets, files, geo, kinds, turns, spreadsheet, credit) => {
    const FORMATS = [
      // The three most ask for first (P-2399).
      { id: 'xlsx', key: 'export.format.xlsx', ext: 'xlsx' },
      { id: 'csv', key: 'export.format.csv', ext: 'csv' },
      { id: 'pdf', key: 'export.format.pdf', ext: 'pdf' },
      { id: 'ods', key: 'export.format.ods', ext: 'ods' },
      { id: 'json', key: 'export.format.json', ext: 'json' },
      { id: 'geojson', key: 'export.format.geojson', ext: 'geojson', places: true },
      { id: 'kml', key: 'export.format.kml', ext: 'kml', places: true },
      { id: 'gpx', key: 'export.format.gpx', ext: 'gpx', places: true },
      { id: 'gpkg', key: 'export.format.gpkg', ext: 'gpkg', places: true },
      { id: 'dxf', key: 'export.format.dxf', ext: 'dxf', places: true },
      { id: 'xml', key: 'export.format.xml', ext: 'xml' },
      { id: 'sqlite', key: 'export.format.sqlite', ext: 'sqlite' },
      { id: 'datapackage', key: 'export.format.datapackage', ext: 'zip' },
      { id: 'dcat', key: 'export.format.dcat', ext: 'rdf' },
      { id: 'quality', key: 'export.format.quality', ext: 'docx' },
      // Issues read from a BCF file or made here (io/exporters/bcf-file, P-2881), reviewed as the file is made.
      { id: 'bcf', key: 'export.format.bcf', ext: 'bcfzip', issues: true },
      { id: 'parquet', key: 'export.format.parquet', ext: 'parquet', viaR: true },
      { id: 'sav', key: 'export.format.sav', ext: 'sav', viaR: true },
      { id: 'dta', key: 'export.format.dta', ext: 'dta', viaR: true },
      { id: 'rds', key: 'export.format.rds', ext: 'rds', viaR: true },
      // Graph datasets: the whole graph (nodes and edges) in the exchange formats of data/graph.
      { id: 'graphml', key: 'export.format.graphml', ext: 'graphml', kind: 'graph' },
      { id: 'gexf', key: 'export.format.gexf', ext: 'gexf', kind: 'graph' },
      { id: 'graph-json', key: 'export.format.graph-json', ext: 'json', kind: 'graph' },
      { id: 'cypher', key: 'export.format.cypher', ext: 'cypher', kind: 'graph' },
      { id: 'graph-csv', key: 'export.format.graph-csv', ext: 'zip', kind: 'graph' },
      // An IFC5 model: its layers' files byte for byte, one as it is and several in a ZIP.
      { id: 'ifcx-original', key: 'export.format.ifcx-original', ext: 'ifcx', kind: 'ifcx', original: true },
      // Documents and pictures: the files themselves rather than the table about them.
      { id: 'document-originals', key: 'export.format.document-originals', ext: 'zip', kind: 'document' },
      { id: 'document-text', key: 'export.format.document-text', ext: 'txt', kind: 'document' },
      { id: 'images-zip', key: 'export.format.images-zip', ext: 'zip', kind: 'images' },
      { id: 'images-sheet', key: 'export.format.images-sheet', ext: 'pdf', kind: 'images' },
      { id: 'plan-sheet', key: 'export.format.plan-sheet', ext: 'pdf', kind: 'plan' },
      { id: 'plan-sheet-svg', key: 'export.format.plan-sheet-svg', ext: 'svg', kind: 'plan', planSlag: 'detaljplan' },
      { id: 'plan-provisions', key: 'export.format.plan-provisions', ext: 'docx', kind: 'plan', planSlag: 'detaljplan', namedKey: 'export.named.plan-provisions' },
      // A Swedish detailed plan's description begun (docgen/plan-description): Boverket's themes, filled with what the plan holds.
      { id: 'plan-description', key: 'export.format.plan-description', ext: 'docx', kind: 'plan', planSlag: 'detaljplan', planLand: 'SE', namedKey: 'export.named.plan-description' },
      // An older plan's interpretation, provision by provision (docgen/plan-interpretation): only a plan with provisions decided in the app.
      { id: 'plan-interpretation', key: 'export.format.plan-interpretation', ext: 'docx', kind: 'plan', planSlag: 'detaljplan', planLand: 'SE', digitised: true, namedKey: 'export.named.plan-interpretation' },
      { id: 'plan-original', key: 'export.format.plan-original', ext: 'zip', kind: 'plan' },
      // A German plan as it is after changes in the app (data/xplan-ops), its file or its archive with the file in it: offered once there are any, whatever the country.
      { id: 'plan-xplan', key: 'export.format.plan-xplan', ext: 'gml', kind: 'plan', whole: true },
      // A comprehensive plan as a delivery: its GeoPackage in Boverket's ÖP model, its plan description with bookmarks and its other files.
      { id: 'plan-delivery', key: 'export.format.plan-delivery', ext: 'zip', kind: 'plan', planSlag: 'oversiktsplan' },
      // A Swedish detailed plan in the national specification's GeoJSON (io/exporters/detaljplan), which the app reads back the same.
      { id: 'plan-detaljplan', key: 'export.format.plan-detaljplan', ext: 'geojson', kind: 'plan', planSlag: 'detaljplan', planLand: 'SE' },
      // A Swedish comprehensive plan in the national specification Översiktsplan 2.0 (GeoJSON), which the app reads back the same.
      { id: 'plan-oversiktsplan', key: 'export.format.plan-oversiktsplan', ext: 'geojson', kind: 'plan', planSlag: 'oversiktsplan', planLand: 'SE' },
      // Model datasets: the original file, the long tables of an IFC model, the drawing of a DXF file. `original` marks the format
      // that carries the file as it came, which is offered also where the tier shows the kind as a table.
      { id: 'model-original', key: 'export.format.model-original', ext: 'ifc', kind: 'model', original: true, whole: true },
      // Copies after buildingSMART's model views (io/exporters/model-view, P-1515), of IFC4 only, as the views are; the plain file above names none.
      { id: 'model-view-reference', key: 'export.format.model-view-reference', ext: 'ifc', kind: 'model', modelFormat: 'ifc', ifcFile: true, fromFile: true, notSchema: /^(?!IFC4$)./i, schemaNeed: 'export.needs.ifc4only', named: 'Reference View' },
      { id: 'model-view-transfer', key: 'export.format.model-view-transfer', ext: 'ifc', kind: 'model', modelFormat: 'ifc', ifcFile: true, fromFile: true, notSchema: /^(?!IFC4$)./i, schemaNeed: 'export.needs.ifc4only', named: 'Design Transfer View' },
      // The selection's elements as an IFC file of their own (data/ifc-step part, P-482); `selection`: only when there is one.
      // IFC's other forms (io/exporters/ifc-forms, P-431): packed, as ifcXML and as ifcJSON.
      { id: 'model-ifczip', key: 'export.format.model-ifczip', ext: 'ifczip', kind: 'model', modelFormat: 'ifc', ifcFile: true, fromFile: true },
      { id: 'model-ifcxml', key: 'export.format.model-ifcxml', ext: 'ifcxml', kind: 'model', modelFormat: 'ifc', ifcFile: true, fromFile: true, notSchema: /^IFC2X/i },
      { id: 'model-ifcjson', key: 'export.format.model-ifcjson', ext: 'ifcjson', kind: 'model', modelFormat: 'ifc', ifcFile: true, fromFile: true },
      { id: 'model-selection', key: 'export.format.model-selection', ext: 'ifc', kind: 'model', modelFormat: 'ifc', ifcFile: true, selection: true },
      // Each storey's elements as an IFC file of their own, in one ZIP (io/exporters/storey-files, P-961).
      { id: 'model-storeys', key: 'export.format.model-storeys', ext: 'zip', kind: 'model', modelFormat: 'ifc', ifcFile: true, whole: true },
      // The model's lines, in plan and profile, offered when it has some (io/exporters/landxml, P-1090).
      { id: 'model-landxml', key: 'export.format.model-landxml', ext: 'xml', kind: 'model', modelFormat: 'ifc', ifcFile: true, whole: true, has: 'IfcAlignment' },
      { id: 'model-properties', key: 'export.format.model-properties', ext: 'csv', kind: 'model', modelFormat: 'ifc' },
      { id: 'model-quantities', key: 'export.format.model-quantities', ext: 'csv', kind: 'model', modelFormat: 'ifc' },
      { id: 'model-svg', key: 'export.format.model-svg', ext: 'svg', kind: 'model', modelFormat: 'dxf', whole: true },
      { id: 'model-pdf', key: 'export.format.model-pdf', ext: 'pdf', kind: 'model', modelFormat: 'dxf', whole: true },
      { id: 'model-quantities-xlsx', key: 'export.format.model-quantities-xlsx', ext: 'xlsx', kind: 'model', modelFormat: 'ifc' },
      { id: 'model-glb', key: 'export.format.model-glb', ext: 'glb', kind: 'model', modelFormat: 'ifc', fromFile: true },
      // Written by IfcOpenShell's own serializers, which starts Python (IB-03): glTF with a node per element, and OBJ with its .mtl.
      { id: 'model-glb-elements', key: 'export.format.model-glb-elements', ext: 'glb', kind: 'model', modelFormat: 'ifc', ifcFile: true, fromFile: true },
      { id: 'model-obj', key: 'export.format.model-obj', ext: 'zip', kind: 'model', modelFormat: 'ifc', ifcFile: true, fromFile: true },
      // The triangles the app draws, without Python (io/exporters/model-shapes, P-431): STL, USD with names, tree and colours, and 3MF with names and colours.
      { id: 'model-stl', key: 'export.format.model-stl', ext: 'stl', kind: 'model', modelFormat: 'ifc', fromFile: true },
      { id: 'model-usdz', key: 'export.format.model-usdz', ext: 'usdz', kind: 'model', modelFormat: 'ifc', fromFile: true },
      { id: 'model-3mf', key: 'export.format.model-3mf', ext: '3mf', kind: 'model', modelFormat: 'ifc', fromFile: true },
      // The model's own drawings after its definition (data/model-drawings), A3 sheets in one PDF (viz/model-sheets, PLAN 28.6, K7).
      { id: 'model-drawings', key: 'export.format.model-drawings', ext: 'pdf', kind: 'model', modelFormat: 'ifc', fromFile: true },
      // The same drawings as one SVG, the sheets one under the other (K7).
      { id: 'model-drawings-svg', key: 'export.format.model-drawings-svg', ext: 'svg', kind: 'model', modelFormat: 'ifc', fromFile: true },
      // The same sheets as DXF for CAD programs (viz/svg-dxf; G8). DWG is not written: no library under an allowed licence writes it.
      { id: 'model-drawings-dxf', key: 'export.format.model-drawings-dxf', ext: 'dxf', kind: 'model', modelFormat: 'ifc', fromFile: true },
      // A copy of the model in which the drawings open as drawings in Bonsai (io/exporters/bonsai-drawings, P-864); it starts Python.
      { id: 'model-drawings-bonsai', key: 'export.format.model-drawings-bonsai', ext: 'ifc', kind: 'model', modelFormat: 'ifc', ifcFile: true, fromFile: true, notSchema: /^IFC2X/i, named: 'Bonsai' },
      // A copy with the Swedish property set BIP worked out from the model's own places (data/bip-places, P-1623).
      { id: 'model-bip', key: 'export.format.model-bip', ext: 'ifc', kind: 'model', modelFormat: 'ifc', ifcFile: true, fromFile: true, land: 'SE', named: 'BIP' },
      // A copy of a bridge's model with Trafikverket's 19 facts in the annex's group (data/bridge-list, P-1582); the card in Kontrollera makes it of any model.
      { id: 'model-trafikverket', key: 'export.format.model-trafikverket', ext: 'ifc', kind: 'model', modelFormat: 'ifc', ifcFile: true, fromFile: true, has: 'IfcBridge', land: 'SE', named: 'Trafikverket' },
      // The buildings' outer shells as geodata (io/exporters/building, P-416): CityJSON, and the national specification Byggnad.
      { id: 'model-cityjson', key: 'export.format.model-cityjson', ext: 'city.json', kind: 'model', modelFormat: 'ifc', ifcFile: true, fromFile: true, whole: true, asks: ['placed', 'raised'] },
      { id: 'model-byggnad', key: 'export.format.model-byggnad', ext: 'geojson', kind: 'model', modelFormat: 'ifc', ifcFile: true, fromFile: true, whole: true, asks: ['placed', 'raised'] },
      // The model's control plan written into a copy of its IFC file as IfcWorkPlan, IfcTask and IfcApproval (io/exporters/control-plan-ifc, T5).
      { id: 'model-control-plan', key: 'export.format.model-control-plan', ext: 'ifc', kind: 'model', modelFormat: 'ifc', asks: ['planned'] },
      // IFC5's alpha format (io/exporters/ifcx): what has changed in a model read from IFCX, as a layer on its files (`from`: only for
      // such a model, P-257), and any IFC model as a base with a layer per discipline or party (P-88).
      { id: 'model-ifcx-changes', key: 'export.format.model-ifcx-changes', ext: 'ifcx', kind: 'model', modelFormat: 'ifc', from: 'ifcx', whole: true },
      { id: 'model-ifcx-layers', key: 'export.format.model-ifcx-layers', ext: 'zip', kind: 'model', modelFormat: 'ifc', ifcFile: true, fromFile: true },
      // Rasters: the original GeoTIFF files, and the image on the map as a GeoTIFF in Web Mercator with its attribution beside it.
      { id: 'raster-original', key: 'export.format.raster-original', ext: 'tif', kind: 'raster', original: true },
      { id: 'raster-image', key: 'export.format.raster-image', ext: 'zip', kind: 'raster' },
      // IDS files (kind ids): the file itself, as it came.
      { id: 'ids-original', key: 'export.format.ids-original', ext: 'ids', kind: 'ids', original: true },
      // A schedule of a model (analysis/schedule, K6) as a table on A4, marked with the model's version; CSV and Excel are the table's.
      { id: 'schedule-pdf', key: 'export.format.schedule-pdf', ext: 'pdf', tool: 'model:schedule' },
    ];
    /** A raster's formats as its files allow: the originals in a ZIP when there are several, and what each needs when it cannot work. */
    function rasterFormat(f, meta) {
      if (f.kind !== 'raster') return f;
      const list = meta && meta.raster && Array.isArray(meta.raster.files) ? meta.raster.files : [];
      if (f.id === 'raster-original') {
        const kept = list.filter((x) => x && x.kept === 'original').length;
        if (!kept) return Object.assign({}, f, { unavailable: 'export.needs.original' });
        return kept > 1 ? Object.assign({}, f, { ext: 'zip' }) : f;
      }
      return list.some((x) => x && x.preview && Array.isArray(x.preview.bounds)) ? f : Object.assign({}, f, { unavailable: 'export.needs.geometry' });
    }
    /**
     * What a German plan in XPlanGML gives back as it came (B-405): 'gml' its file, 'archive' the archive it came in, 'files' its files
     * in a new ZIP when the archive itself is not there, 'none' in a copy shared without them; '' for every other plan. @param {any} meta
     */
    function xplanKeeps(meta) {
      const s = (meta && meta.source) || {};
      if (!/xplan$/.test(String((meta && meta.plan && meta.plan.format) || ''))) return '';
      return s.original === false ? 'none' : s.format !== 'xplan-archive' ? 'gml' : s.archive ? 'archive' : 'files';
    }
    /** A plan drawn in the app holds no file it came from, until a delivery's files are added to it (data/plan-delivery). @param {any} meta */
    const drawnHere = (meta) => { const filer = meta && meta.plan && meta.plan.leverans && meta.plan.leverans.filer; return !!(meta && meta.source && meta.source.kind === 'new') && !xplanKeeps(meta) && !(Array.isArray(filer) && filer.length); };
    /** The original of a plan in XPlanGML named for what it is, and always whole. */
    function xplanFormat(f, meta) {
      const keeps = f.id === 'plan-original' || f.id === 'plan-xplan' ? xplanKeeps(meta) : '';
      if (!keeps) return f;
      if (f.id === 'plan-xplan') return keeps === 'none' ? Object.assign({}, f, { unavailable: 'export.needs.original' }) : keeps === 'archive' ? Object.assign({}, f, { key: 'export.format.plan-xplan.archive', ext: 'zip' }) : f;
      if (keeps === 'none') return Object.assign({}, f, { whole: true, unavailable: 'export.needs.original' });
      if (keeps === 'files') return Object.assign({}, f, { whole: true });
      return Object.assign({}, f, { whole: true, key: 'export.format.plan-original.' + keeps, ext: keeps === 'gml' ? 'gml' : 'zip', namedKey: 'export.named.plan-original' });
    }
    /** A German plan's file or archive byte for byte, marked as the original in its name and in what is told of it. */
    async function toXplanOriginal(id, meta, fmt, options) {
      const dsFiles = D.require('data/dataset-files'); const kind = fmt.ext === 'gml' ? 'original' : dsFiles.ARCHIVE;
      const [first] = await dsFiles.list(id, kind); const got = first ? await dsFiles.read(id, first.name, kind) : null;
      if (!got) throw new Error(D.t('export.err.nofiles'));
      return { blob: await turns.blob(got.bytes, fmt.ext === 'gml' ? 'application/gml+xml' : 'application/zip'), filename: options.filename || files.safeName(nameOf(fmt, meta.name), fmt.ext), note: D.t('export.original.note', { name: first.name }) };
    }
    /**
     * Whether a format can hold the selection alone (P-643). A model's IFC file, a DXF drawing and a control plan are always the whole;
     * what is made from the model's file (`fromFile`: glTF, OBJ, the drawings) needs an IFC file to take the selection's part from.
     * @param {any} fmt one of `FORMATS` @param {any} meta the dataset @returns {boolean}
     */
    function takesSelection(fmt, meta) {
      if (fmt.whole || (fmt.kind === 'model' && fmt.ext === 'ifc')) return false;
      const m = (meta && meta.model) || {};
      return !fmt.fromFile || !(m.format === 'dxf' || m.geometry === 'server' || m.geometry === 'mesh');
    }
    /**
     * The formats offered for a dataset: graph, model and raster formats only for those kinds, a tool's (`tool`) only for what the tool
     * made (a schedule's PDF), what goes back to another format (`from`) only for a model that came from it; tables for every dataset. A kind
     * whose own views the tier hides (platform/tier: a model or a raster in Dokument) keeps only its original file beside the table's
     * formats.
     */
    function formatsFor(meta, facts = {}) {
      const dxf = !!(meta && meta.model && meta.model.format === 'dxf');
      const own = kinds.shown(meta);
      const from = meta && meta.model && meta.model.converted && meta.model.converted.from;
      const holds = (type) => !!(meta && meta.model && (meta.model.types || []).some((x) => x && String(x.name).toLowerCase() === type.toLowerCase()));
      const has = (name) => ((meta && meta.columns) || []).some((c) => c.name === name); const issues = !!(meta && meta.source && meta.source.format === 'bcf' && has('guid') && has('title') && !has('topic_guid'));
      return FORMATS.filter((f) => !f.issues || issues).filter((f) => f.id !== 'plan-original' || !drawnHere(meta)).filter((f) => f.id !== 'plan-xplan' || !!(meta && meta.plan && meta.plan.andrad)).filter((f) => !f.from || f.from === from).filter((f) => !f.has || holds(f.has)).filter((f) => !f.land || D.require('data/country').applies(f.land)).filter((f) => !f.tool || (meta && meta.source && meta.source.tool === f.tool))
        .filter((f) => !f.kind || (meta && (meta.kind === f.kind || (f.kind === 'graph' && kinds.isGraph(meta))) && (!f.modelFormat || f.modelFormat === (dxf ? 'dxf' : 'ifc')) && (!f.planSlag || (meta.plan && meta.plan.slag === f.planSlag)) && (!f.planLand || !meta.plan || !meta.plan.land || meta.plan.land === f.planLand) && (!f.digitised || !!(meta.planWork && (meta.planWork.provisions || []).length)) && (own || f.original)))
        .map((f) => (f.id === 'model-original' && dxf ? Object.assign({}, f, { ext: 'dxf' }) : f))
        // A mesh model (data/mesh-model: OBJ, STL, CityJSON, LandXML) keeps the file it was read from, under its own extension.
        .map((f) => (f.id === 'model-original' && meta.model && meta.model.geometry === 'mesh' ? Object.assign({}, f, { ext: (/\.([^.]+)$/.exec(String(meta.model.file || '')) || ['', 'bin'])[1].toLowerCase() }) : f))
        .map((f) => rasterFormat(f, meta))
        .map((f) => xplanFormat(f, meta))
        .map((f) => (f.id !== 'ifcx-original' || !meta.ifcx ? f : meta.ifcx.left ? Object.assign({}, f, { unavailable: 'export.needs.original' }) : Math.max(meta.ifcx.layers, meta.ifcx.changes || 0) > 1 ? Object.assign({}, f, { ext: 'zip' }) : f))
        // A format that cannot work stays visible and says what it needs.
        .map((f) => (f.places && facts.geometry === false ? Object.assign({}, f, { unavailable: 'export.needs.geometry' }) : f))
        // What the person can give the model: the format can be chosen, and the form has the way there (E6).
        .map((f) => { const lacks = (f.asks || []).find((/** @type {string} */ x) => facts[x] === false); return lacks ? Object.assign({}, f, { lacks }) : f; })
        .map((f) => (f.selection && !facts.selection ? Object.assign({}, f, { unavailable: 'export.needs.selection' }) : f))
        .map((f) => (f.notSchema && meta.model && f.notSchema.test(String(meta.model.schema || '')) ? Object.assign({}, f, { unavailable: f.schemaNeed || 'export.needs.ifc4' }) : f))
        // IfcOpenShell needs the IFC file: a large model from the server and a mesh model have none.
        .map((f) => (f.ifcFile && meta.model && (meta.model.geometry === 'server' || meta.model.geometry === 'mesh') ? Object.assign({}, f, { unavailable: 'export.needs.ifcfile' }) : f));
    }
    /**
     * A raster: the originals of the files its table still lists, one as it is under its own name (or the name asked for, as a .tif),
     * several in a ZIP (the name asked for as a .zip), or the map image as GeoTIFF files in Web Mercator with `kreditering.txt`
     * (data/raster geoTiffZip). The name asked for follows the formats of the whole dataset, so a selection that holds one original,
     * or several, still gets the extension of what is written.
     */
    async function toRaster(id, fmt, meta, options) {
      if (fmt.id === 'raster-image') {
        const raster = await D.ensure(['raster'], () => D.require('data/raster'));
        return { blob: await raster.geoTiffZip(id, meta), filename: options.filename || files.safeName(meta ? meta.name : 'raster', 'zip') };
      }
      const dsFiles = D.require('data/dataset-files');
      const names = await dsFiles.listed(id);
      const originals = (await dsFiles.list(id, 'original')).filter((f) => !names || names.has(f.name));
      if (!originals.length) throw new Error(D.t('export.err.nofiles'));
      if (originals.length > 1) {
        const filename = options.filename ? String(options.filename).replace(/\.tiff?$/i, '.zip') : files.safeName(meta ? meta.name : 'raster', 'zip');
        return { blob: await toFilesZip(id, 'original', originals), filename };
      }
      const got = await dsFiles.read(id, originals[0].name, 'original');
      if (!got) throw new Error(D.t('export.err.nofiles'));
      return { blob: await turns.blob(got.bytes, 'image/tiff'), filename: options.filename ? String(options.filename).replace(/\.zip$/i, '.tif') : originals[0].name };
    }
    /** A dataset's files of one sort in a ZIP, as they are stored; only those in `list` when it is given. */
    async function toFilesZip(id, sort, list) {
      const dsFiles = D.require('data/dataset-files');
      const out = {};
      for (const f of list || await dsFiles.list(id, sort)) {
        const got = await dsFiles.read(id, f.name, sort);
        if (got) out[f.name] = got.bytes;
      }
      if (!Object.keys(out).length) throw new Error(D.t('export.err.nofiles'));
      return D.require('platform/storage/zip').createZip(out, { level: 0 });
    }
    /** A plan's own files, whatever their role (a delivery keeps the plan map, the text document … as their kind), in one ZIP. */
    async function toPlanFiles(id) {
      const dsFiles = D.require('data/dataset-files');
      const out = {};
      for (const f of (await dsFiles.list(id)).filter((x) => dsFiles.ORIGINAL_KINDS.includes(x.kind))) {
        const got = await dsFiles.read(id, f.name, f.kind);
        if (got) out[f.name] = got.bytes;
      }
      if (!Object.keys(out).length) throw new Error(D.t('export.err.nofiles'));
      return D.require('platform/storage/zip').createZip(out, { level: 0 });
    }
    /** The text of a document collection, one heading per document. */
    async function toDocumentText(id) {
      const cols = await datasets.columns(id);
      const at = (name) => cols.findIndex((c) => c.name === name);
      const parts = [];
      let current = null;
      for (const row of await datasets.allRows(id)) {
        const doc = row[at('dokument')];
        if (doc !== current) { parts.push(`${current === null ? '' : '\n'}# ${doc}\n`); current = doc; }
        if (row[at('text')]) parts.push(String(row[at('text')]));
      }
      return new Blob([parts.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    }
    /** A graph as two tables: nodes and edges, for tools that read node and edge lists. */
    async function toGraphCsv(id, options = {}) {
      const handle = await datasets.ensureOpen(id);
      const delimiter = options.delimiter || ',';
      const table = async (from) => {
        const r = await handle.engine.exec(`select * from ${from}`);
        const head = r[0] ? r[0].columns : [];
        const rows = r[0] ? r[0].values : [];
        const cell = (v) => csvEscape(v === null || v === undefined ? '' : typeof v === 'string' ? csvSafe(v) : String(v), delimiter);
        return [head].concat(rows).map((row) => row.map(cell).join(delimiter)).join('\r\n') + '\r\n';
      };
      return D.require('platform/storage/zip').createZip({ 'noder.csv': await table('data'), 'kanter.csv': await table('_edges') }, { level: 6 });
    }
    /**
     * What a model has of what its formats ask for: a place on the map, the height of its zero there, and a control plan with a point to write. Nothing for one without its IFC file.
     * @param {any} meta @returns {Promise<{placed?: boolean, raised?: boolean, planned?: boolean}>}
     */
    async function modelFacts(meta) {
      const m = meta && meta.kind === 'model' && meta.model; if (!m || m.format === 'dxf' || m.geometry === 'server' || m.geometry === 'mesh') return {};
      return D.ensure(['draw'], async () => {
        const plan = D.require('data/control-plan'); const head = await D.require('data/model-links').headOf(meta.id); const place = head === null ? null : D.require('data/georef').groundPlaceOf(head);
        return { placed: head === null ? undefined : !!place, raised: place ? Number.isFinite(place.z0) : undefined, planned: await plan.has(meta.id) && (await plan.list(meta.id)).some((/** @type {any} */ p) => p.status !== 'void') };
      });
    }
    /** The column GeoJSON can be written from: a geometry, found by name or by its first value, or else coordinates. */
    async function geometrySource(id) {
      const cols = await datasets.columns(id);
      const text = cols.filter((c) => c.type === 'text');
      const named = text.find((c) => /^(geometry|geom|wkt|shape|the_geom|geometri)$/i.test(c.name));
      if (named) return { column: named.name };
      const handle = await datasets.ensureOpen(id);
      for (const c of text) {
        const name = '"' + c.name.replace(/"/g, '""') + '"';
        const r = await handle.engine.exec(`select ${name} from data where ${name} is not null and ${name} != '' limit 1`);
        const value = r[0] && r[0].values[0] ? r[0].values[0][0] : null;
        const parsed = value === null ? null : geo.parseGeometry(value);
        if (parsed && parsed.type) return { column: c.name };
      }
      // The map's helpers are the group 'maps' (src/boot.js).
      const leaflet = await D.ensure(['maps'], () => D.require('viz/leaflet'));
      const coords = leaflet.coordinateColumns(cols);
      return coords && await leaflet.drawable(id) ? { lon: coords.lon, lat: coords.lat } : null;
    }
    /** How many rows have no place at all, so that a file of places can say what it leaves out before it is made. @param {string} id @param {number[]|null} [only] the rows of a part @returns {Promise<number>} */
    async function withoutPlace(id, only) {
      const source = await geometrySource(id); if (!source) return 0;
      const q = (/** @type {string} */ name) => '"' + name.replace(/"/g, '""') + '"'; const number = (/** @type {string} */ name) => `typeof(${q(name)}) in ('integer', 'real')`;
      const bare = source.column ? `${q(source.column)} is null or trim(${q(source.column)}) = ''` : `not (${number(source.lon)} and ${number(source.lat)})`;
      const { engine } = await datasets.ensureOpen(id); const ask = async (/** @type {string} */ what) => { const r = await engine.exec(`select ${what} from data where ${bare}`); return r[0] ? r[0].values : []; };
      if (!only) return Number((await ask('count(*)'))[0][0]);
      const part = new Set(only.map(Number)); return (await ask('rowid')).filter((r) => part.has(Number(r[0]))).length;
    }
    /** A model dataset: the original file, its long tables as CSV, or a DXF drawing as SVG. */
    async function toModel(id, format, options = {}) {
      // A model's files are read by data/model, the group 'model' (src/boot.js).
      const model = await D.ensure(['model'], () => D.require('data/model'));
      if (format === 'model-original') {
        const file = (await model.original(id)) || (await D.require('data/mesh-model').source(id));
        if (!file) throw new Error(D.t('model.err.nofile'));
        return { blob: await turns.blob(file.bytes, 'application/octet-stream'), filename: file.name };
      }
      if (format === 'model-selection') {
        const now = D.require('data/selection').get();
        const only = options.only || (now && now.datasetId === id ? now.rowids : []);
        if (!only.length) throw new Error(D.t('selection.none'));
        const file = await model.original(id);
        if (!file) throw new Error(D.t('model.err.nofile'));
        const res = await (await datasets.ensureOpen(id)).engine.exec(`select id from data where rowid in (${only.map(Number).join(',')})`);
        const part = await D.require('data/ifc-step').part(file.bytes, res[0] ? res[0].values.map((r) => Number(r[0])) : []);
        if (!part.bytes) throw new Error(D.t('selection.none'));
        return { blob: await turns.blob(part.bytes, 'application/octet-stream') };
      }
      if (format === 'model-svg') {
        const meta = await datasets.get(id);
        const blob = await D.ensure(['draw'], () => D.require('viz/model-draw').toBlob({ kind: 'model', datasetId: id, name: meta ? meta.name : '' }, 'svg', { width: 1600, height: 1200 }));
        return { blob };
      }
      const properties = format === 'model-properties';
      const sql = properties
        ? 'select d.id, d.guid, d.typ, d.namn as element, d.vaning, p.uppsattning, p.namn, p.varde, p.enhet, p.kalla from _properties p join data d on d.id = p.id order by d.id, p.uppsattning, p.namn'
        : 'select d.id, d.guid, d.typ, d.namn as element, d.vaning, q.uppsattning, q.namn, q.varde, q.enhet, q.slag from _quantities q join data d on d.id = q.id order by d.id, q.uppsattning, q.namn';
      const res = await (await datasets.ensureOpen(id)).engine.exec(sql);
      const delimiter = options.delimiter || ';';
      const decimal = options.decimal || 'comma';
      const cols = res[0] ? res[0].columns : [];
      const text = await turns.texts(res[0] ? res[0].values : [], (row) => row.map((v) => (v === null || v === undefined ? '' : csvEscape(typeof v === 'number' ? (decimal === 'comma' ? String(v).replace('.', ',') : String(v)) : csvSafe(String(v)), delimiter))).join(delimiter) + '\r\n');
      return { blob: new Blob(['\ufeff' + cols.map((c) => csvEscape(c, delimiter)).join(delimiter) + '\r\n', ...text], { type: 'text/csv;charset=utf-8' }) };
    }
    /** A graph dataset in GraphML, GEXF, node-link JSON or a Cypher script. */
    async function toGraph(id, format) {
      // A graph's exchange formats are data/graph, the group 'graph' (src/boot.js).
      const graph = await D.ensure(['graph'], () => D.require('data/graph'));
      const g = await graph.whole(id);
      const text = graph.write(format === 'graph-json' ? 'nodelink' : format, g);
      const type = format === 'graph-json' ? 'application/json' : format === 'cypher' ? 'text/plain' : 'application/xml';
      return new Blob([text], { type });
    }
    // SPSS and Stata take only letters, digits and _ in a name, beginning with a letter: "Energi (kWh)" goes as Energi_kWh, and the name
    // it had goes along as the variable's label when it has none.
    const plainNames = (letters, spelled = 'was') => `was <- names(df); now <- sub("_+$", "", gsub("[^${letters}0-9_]+", "_", ${spelled})); odd <- !grepl("^[${letters}]", now) | toupper(now) %in% c("ALL", "AND", "BY", "EQ", "GE", "GT", "LE", "LT", "NE", "NOT", "OR", "TO", "WITH"); now[odd] <- paste0("v_", now[odd]); now <- make.unique(substr(now, 1, 28), sep = "_"); for (i in which(now != was)) if (is.null(attr(df[[i]], "label", exact = TRUE))) attr(df[[i]], "label") <- was[i]; names(df) <- now`;
    const R_WRITERS = {
      parquet: (out) => `nanoparquet::write_parquet(df, ${out})`,
      // SPSS and Stata have no logical type; haven expects numbers. Value labels are written as such: columns
      // that hold the labels as text get their codes back first (see .dm_labels_for_export in r/dataspatium.R).
      sav: (out) => `df <- .dm_labels_for_export(df); df[] <- lapply(df, function(x) if (is.logical(x)) as.integer(x) else x); ${plainNames('[:alpha:]')}; haven::write_sav(df, ${out})`,
      dta: (out) => `df <- .dm_labels_for_export(df); df[] <- lapply(df, function(x) if (is.logical(x)) as.integer(x) else x); ${plainNames('A-Za-z', 'iconv(was, to = "ASCII//TRANSLIT", sub = "_")')}; haven::write_dta(df, ${out})`,
      rds: (out) => `saveRDS(df, ${out})`,
    };
    const R_PACKAGES = { parquet: 'nanoparquet', sav: 'haven', dta: 'haven' };
    const xmlName = (s) => { const n = String(s).replace(/[^A-Za-z0-9_.-]/g, '_'); return /^[A-Za-z_]/.test(n) ? n : '_' + n; };
    // XML 1.0 has no place for control characters, and one makes the whole file unreadable.
    const escXml = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    /**
     * Text that a spreadsheet would run as a formula (=, +, -, @, a tab or a carriage return first) gets an apostrophe in front,
     * so that opening the CSV in Excel or Calc shows the text instead of running it (CSV injection). A number written as text
     * (-5, +1,5) and a lone dash stay as they are. Only text goes through here; numbers and booleans never do. The CSV importer
     * takes one apostrophe off again, so a text that has one before such a sign gets another.
     * @param {string} s @returns {string}
     */
    function csvSafe(s) {
      if (/^'+[=+\-@\t\r]/.test(s)) return "'" + s;
      if (!/^[=+\-@\t\r]/.test(s) || s.length < 2) return s;
      return /^[+-]?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s.trim()) ? s : "'" + s;
    }
    function csvEscape(value, delimiter) {
      const s = String(value);
      return (s.includes(delimiter) || /["\r\n]/.test(s)) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    function csvValue(v, col, options) {
      if (v === null || v === undefined) return '';
      // A column of mixed values (tableBlob's) writes each value as what it is.
      if (col.type === 'boolean' || (col.type === 'text' && typeof v === 'boolean')) return v ? 'true' : 'false';
      if (col.type === 'number' || col.type === 'integer' || typeof v === 'number') return options.decimal === 'comma' ? String(v).replace('.', ',') : String(v);
      return csvSafe(String(v));
    }

    /**
     * @param {string} id
     * @param {{delimiter?: string, decimal?: 'comma'|'point', bom?: boolean, newline?: string}} [options]
     */
    async function toCsv(id, options = {}) { return csvOf(await datasets.columns(id), await datasets.allRows(id), options); }
    /**
     * CSV of columns and rows. @param {Array<{name: string, type?: string}>} cols @param {any[][]} rows
     * @param {{delimiter?: string, decimal?: 'comma'|'point', bom?: boolean, newline?: string}} [options] @returns {Promise<Blob>}
     */
    async function csvOf(cols, rows, options = {}) {
      const delimiter = options.delimiter || ';';
      const newline = options.newline || '\r\n';
      const text = await turns.texts(rows, (r) => r.map((v, i) => csvEscape(csvValue(v, cols[i], options), delimiter)).join(delimiter) + newline);
      return new Blob([options.bom ? '\ufeff' : '', cols.map((c) => csvEscape(csvSafe(String(c.name)), delimiter)).join(delimiter) + newline, ...text], { type: 'text/csv;charset=utf-8' });
    }

    async function toJson(id) {
      const cols = await datasets.columns(id);
      const rows = await datasets.allRows(id);
      // As JSON.stringify(records, null, 2) writes it, a record at a time.
      const text = await turns.texts(rows, (r, n) => {
        // Key by key: an object would put a column named 2023 before the others.
        const pairs = cols.map((c, i) => `    ${JSON.stringify(c.name)}: ${JSON.stringify(c.type === 'boolean' && r[i] !== null ? !!r[i] : r[i] === undefined ? null : r[i])}`);
        return (n ? ',\n  ' : '\n  ') + `{\n${pairs.join(',\n')}\n  }`;
      });
      return new Blob(rows.length ? ['[', ...text, '\n]'] : ['[]'], { type: 'application/json' });
    }

    /** The most rows, columns and characters in a cell of a sheet in Excel. */
    const XLSX_ROWS = 1048576; const XLSX_COLUMNS = 16384; const XLSX_TEXT = 32767;
    function excelValue(v, col) {
      if (v === null || v === undefined) return null;
      // Excel counts days from 1900, wrongly before March; an earlier day, and an hour the change to summer time skips, stay text.
      if (col.type === 'date') { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v)); return m && m[0] >= '1900-03-01' ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : v; }
      if (col.type === 'datetime') { const s = String(v); const d = new Date(s.replace(' ', 'T')); return Number.isNaN(d.getTime()) || s < '1900-03-01' || d.getHours() !== Number(s.slice(11, 13)) ? v : d; }
      if (col.type === 'boolean') return !!v;
      return v;
    }

    async function toXlsx(id, options = {}) {
      // A list counted from a model says what it covers on a second sheet (analysis/quantity-coverage, P-420).
      const meta = await datasets.get(id); const covers = meta && meta.source && meta.source.kind === 'derived' && meta.source.coverage;
      const about = covers ? { name: D.t('coverage.title'), lines: (await D.ensure(['model'], () => D.require('analysis/quantity-coverage'))).lines(covers) } : null;
      // Whom to credit and the licence stand on a sheet of their own, so that the table is read back as it is (P-2474).
      const c = credit.of(meta);
      const terms = c ? { name: D.t('credit.sheet'), lines: [[D.t('raster.field.attribution'), c.attribution], [D.t('api.license'), c.license], [D.t('credit.text'), c.url]].filter((l) => l[1]) } : null;
      return xlsxOf(await datasets.columns(id), await datasets.allRows(id), Object.assign({ about: [about, terms].filter(Boolean) }, options));
    }
    /**
     * An Excel or OpenDocument workbook of columns and rows, one sheet, and `about` as lines on sheets of their own. @param {Array<{name: string, type?: string}>} cols
     * @param {any[][]} rows @param {{sheetName?: string, bookType?: string, about?: Array<{name: string, lines: Array<string|string[]>}>}} [options]
     */
    async function xlsxOf(cols, rows, options = {}) {
      if (options.bookType !== 'ods') {
        // What a sheet of Excel cannot hold is said before anything is written, with the formats that can.
        if (rows.length >= XLSX_ROWS || cols.length > XLSX_COLUMNS) throw new Error(D.t('export.err.xlsx.size', { rows: XLSX_ROWS - 1, columns: XLSX_COLUMNS }));
        for (const r of rows) for (let i = 0; i < cols.length; i++) if (typeof r[i] === 'string' && r[i].length > XLSX_TEXT) throw new Error(D.t('export.err.xlsx.text', { column: cols[i].name, n: r[i].length, max: XLSX_TEXT }));
      }
      /** @type {Array<{name: string, rows: any[][], cellOf?: (v: any, column: number) => any}>} */
      const sheets = [{ name: String(options.sheetName || 'Data').slice(0, 31), rows: [cols.map((c) => c.name)].concat(rows), cellOf: (v, i) => excelValue(v, cols[i]) }];
      for (const about of options.about || []) sheets.push({ name: String(about.name).slice(0, 31), rows: about.lines.map((line) => [].concat(line)) });
      return spreadsheet.write(sheets, options.bookType === 'ods' ? 'ods' : 'xlsx');
    }
    async function toOds(id, options = {}) { return toXlsx(id, Object.assign({}, options, { bookType: 'ods' })); }

    /** XML with one <rad> per row; element names are sanitised and the original kept in `namn`. */
    async function toXml(id) {
      const meta = await datasets.get(id);
      const cols = await datasets.columns(id);
      const rows = await datasets.allRows(id);
      // Two columns never share an element (å and ä are both _).
      const used = new Set();
      const names = cols.map((c) => { const base = xmlName(c.name); let n = base; for (let k = 2; used.has(n); k++) n = `${base}_${k}`; used.add(n); return n; });
      const c = credit.of(meta);
      const parts = [`<?xml version="1.0" encoding="UTF-8"?>\n<dataspatium datamangd="${escXml(meta ? meta.name : '')}" skapad="${new Date().toISOString()}"${c ? ` kreditering="${escXml(c.attribution)}" licens="${escXml([c.license, c.url].filter(Boolean).join(' '))}"` : ''}>\n`];
      parts.push('  <kolumner>' + cols.map((c, i) => `<kolumn namn="${escXml(c.name)}" element="${names[i]}" typ="${c.type}"${c.label && c.label !== c.name ? ` etikett="${escXml(c.label)}"` : ''}${c.description ? ` beskrivning="${escXml(c.description)}"` : ''}${c.unit ? ` enhet="${escXml(c.unit)}"` : ''}${c.valueLabels ? ` vardeetiketter="${escXml(datasets.valueLabelsText(c.valueLabels))}"` : ''}/>`).join('') + '</kolumner>\n  <rader>\n');
      for (const r of rows) {
        parts.push('    <rad>' + r.map((v, i) => (v === null || v === undefined ? `<${names[i]}/>` : `<${names[i]}>${escXml(cols[i].type === 'boolean' ? (v ? 'true' : 'false') : v)}</${names[i]}>`)).join('') + '</rad>\n');
      }
      parts.push('  </rader>\n</dataspatium>\n');
      return new Blob(parts, { type: 'application/xml;charset=utf-8' });
    }

    /** Formats written by R packages (haven, nanoparquet, base): the dataset is mirrored into R first. */
    async function toViaR(id, format) {
      const writer = R_WRITERS[format];
      if (!writer) throw new Error(D.t('export.err.rformat', { format }));
      const meta = await datasets.get(id);
      // The R engine is the group 'engines' (src/boot.js).
      const bridge = await D.ensure(['engines'], () => D.require('data/r-bridge').bridge);
      const dir = '/tmp/dataspatium-export';
      const out = `${dir}/${Date.now().toString(36)}.${format}`;
      await bridge.mkdir(dir);
      // library() goes through webR's shim, which installs a bundled package on first use; `pkg::` alone does not.
      const pkg = R_PACKAGES[format];
      const libs = pkg ? `suppressPackageStartupMessages(library(${pkg}))\n` : '';
      const code = `${libs}df <- dm_read(${JSON.stringify(meta.id)})\n${writer(JSON.stringify(out))}\ncat("ok\\n")`;
      const res = await bridge.run(code);
      const error = res.entries.find((e) => e.kind === 'error');
      if (error) throw new Error(error.text);
      const bytes = await bridge.readFile(out);
      await bridge.removeFile(out);
      const type = format === 'parquet' ? 'application/vnd.apache.parquet' : 'application/octet-stream';
      return turns.blob(bytes, type);
    }

    async function toSqlite(id) {
      // A table filled in on phones leaves its own working notes at home (data/datasets tidyField).
      const meta = await datasets.get(id); const bytes = meta && meta.field ? await datasets.exportBytesTransformed(id) : await datasets.exportBytes(id);
      return turns.blob(bytes, 'application/vnd.sqlite3');
    }

    /**
     * What a file is called before its ending: the dataset's name, and what the file is where a dataset gives several of one ending (K31).
     * @param {{named?: string, namedKey?: string}} fmt @param {string} name
     */
    const nameOf = (fmt, name) => { const more = fmt.namedKey ? D.t(fmt.namedKey) : fmt.named; return more ? `${name} ${more}` : name; };

    /**
     * @param {string} id
     * @param {string} format one of FORMATS ids
     * @param {Record<string, any>} [options]
     * @returns {Promise<{blob: Blob, filename: string}>}
     */
    const exportDataset = (id, format, options = {}) => datasets.whole(id, () => exportNow(id, format, options));
    async function exportNow(id, format, options = {}) {
      const meta = await datasets.get(id);
      const fmt = xplanFormat(FORMATS.find((f) => f.id === format) || /** @type {any} */ (FORMATS.find((f) => f.id === 'csv')), meta);
      if (fmt.namedKey === 'export.named.plan-original') return toXplanOriginal(id, meta, fmt, options);
      const filename = options.filename || files.safeName(nameOf(fmt, meta ? meta.name : 'dataspatium'), fmt.ext);
      let blob;
      // The exports that follow what a dataset is are the group 'export' (src/boot.js), loaded with the first export.
      const own = await D.ensure(['export'], () => D.require('io/export-kinds'));
      if (own.handles(fmt.id)) {
        // An export may have something to say beside its file (`note`).
        const made = await own.make(id, fmt.id, options);
        return made instanceof Blob ? { blob: made, filename } : { blob: made.blob, filename, note: made.note };
      }
      if (fmt.kind === 'model') {
        const out = await toModel(id, fmt.id, options);
        return { blob: out.blob, filename: options.filename || out.filename || filename };
      }
      if (fmt.kind === 'raster') return toRaster(id, fmt, meta, options);
      if (fmt.id === 'ids-original') {
        const dsFiles = D.require('data/dataset-files');
        const first = (await dsFiles.list(id, 'original'))[0];
        const got = first ? await dsFiles.read(id, first.name) : null;
        if (!got) throw new Error(D.t('ids.err.nofile'));
        return { blob: await turns.blob(got.bytes, 'application/xml'), filename: options.filename || first.name };
      }
      if (fmt.id === 'ifcx-original') {
        const dsFiles = D.require('data/dataset-files');
        const all = await dsFiles.list(id, 'original');
        if (all.length > 1) return { blob: await toFilesZip(id, 'original', all), filename: options.filename ? String(options.filename).replace(/\.ifcx$/i, '.zip') : files.safeName(meta ? meta.name : 'ifcx', 'zip') };
        const got = all.length ? await dsFiles.read(id, all[0].name) : null;
        if (!got) throw new Error(D.t('export.err.nofiles'));
        return { blob: await turns.blob(got.bytes, 'application/json'), filename: options.filename || all[0].name };
      }
      if (fmt.id === 'graph-csv') blob = await toGraphCsv(id, options);
      else if (fmt.id === 'document-originals') blob = await toFilesZip(id, 'original');
      else if (fmt.id === 'plan-original') blob = await toPlanFiles(id);
      else if (fmt.id === 'images-zip') blob = await toFilesZip(id, 'preview');
      else if (fmt.id === 'document-text') blob = await toDocumentText(id);
      else if (fmt.kind === 'graph') blob = await toGraph(id, fmt.id);
      else if (fmt.id === 'csv') blob = await toCsv(id, options);
      else if (fmt.id === 'xlsx') blob = await toXlsx(id, options);
      else if (fmt.id === 'ods') blob = await toOds(id, options);
      else if (fmt.id === 'json') blob = await toJson(id);
      else if (fmt.id === 'geojson') blob = await toGeoJson(id);
      else if (fmt.id === 'xml') blob = await toXml(id);
      else if (fmt.viaR) blob = await toViaR(id, fmt.id);
      else blob = await toSqlite(id);
      return { blob, filename };
    }

    /** The formats that carry a dataset's credit and licence in the file (P-2474). In the others (CSV, JSON, DXF, statistics programs) the person says it. */
    const CREDITED = new Set(['xlsx', 'ods', 'geojson', 'xml', 'kml', 'gpx', 'gpkg', 'sqlite', 'datapackage', 'dcat', 'quality', 'raster-image']);
    /**
     * What an export says of the dataset's credit: that it follows in the file, or that the format has no place for it; '' when nobody is
     * to be credited. @param {any} meta @param {string} format
     */
    const creditNote = (meta, format) => { const who = meta && meta.source && meta.source.shareAlike ? '' : credit.line(meta); return who ? D.t(CREDITED.has(format) ? 'credit.follows' : 'credit.missing', { credit: who }) : ''; };

    /**
     * A table that is no dataset (a model's elements as a spreadsheet, data/model-sheet) in a format of the table exports: CSV with
     * the options of toCsv, XLSX or ODS. A column's type may be left out; each value is then written as what it is.
     * @param {Array<{name: string, type?: string}>} cols @param {any[][]} rows @param {'csv'|'xlsx'|'ods'} format
     * @param {Record<string, any>} [options] @returns {Promise<Blob>}
     */
    async function tableBlob(cols, rows, format, options = {}) {
      const typed = cols.map((c) => ({ name: c.name, type: c.type || 'text' }));
      if (format === 'csv') return csvOf(typed, rows, options);
      if (format === 'xlsx' || format === 'ods') return xlsxOf(typed, rows, Object.assign({}, options, { bookType: format }));
      throw new Error(D.t('export.err.format', { format }));
    }

    /**
     * GeoJSON FeatureCollection from a dataset with a geometry column (GeoJSON or WKT text, found by
     * name or by parsing the first non-empty value); the other columns become feature properties.
     */
    async function toGeoJson(id) {
      const cols = await datasets.columns(id);
      const rows = await datasets.allRows(id);
      const source = await geometrySource(id);
      if (!source) throw new Error(D.t('export.err.nogeometry'));
      const at = (name) => cols.findIndex((c) => c.name === name);
      const skip = new Set(source.column ? [at(source.column), at('geometry_type')] : [at('geometry_type')]);
      // GeoJSON is in WGS 84 (RFC 7946): metres are converted from the dataset's own system (SWEREF 99 TM when the file named
      // none); a system the app cannot convert gives a feature without geometry rather than one in the wrong place.
      const crs = geo.crsOfMeta(await datasets.get(id)) || undefined;
      const degrees = (g) => (g && g.type ? (geo.isProjected([g]) ? geo.toWgs84(g, crs) : g) : null);
      // A column `id` with a value of its own on every row is the features' id too, as a file read with ids has it.
      const own = cols.findIndex((c) => c.name === 'id' && ['text', 'integer'].includes(c.type)); const ids = own < 0 ? [] : rows.map((r) => r[own]);
      const known = own >= 0 && ids.every((v) => v !== null && v !== undefined && v !== '') && new Set(ids).size === ids.length;
      const parts = rows.map((r) => {
        // Key by key: an object would put a column named 2023 before the others.
        const properties = cols.map((c, i) => (skip.has(i) ? '' : `${JSON.stringify(c.name)}:${JSON.stringify(r[i] === undefined ? null : (c.type === 'boolean' && r[i] !== null ? !!r[i] : r[i]))}`)).filter(Boolean).join(',');
        let geometry = null;
        if (source.column) geometry = degrees(geo.parseGeometry(r[at(source.column)]));
        else if (typeof r[at(source.lon)] === 'number' && typeof r[at(source.lat)] === 'number') geometry = degrees({ type: 'Point', coordinates: [r[at(source.lon)], r[at(source.lat)]] });
        return `{"type":"Feature",${known ? `"id":${JSON.stringify(r[own])},` : ''}"properties":{${properties}},"geometry":${JSON.stringify(geometry)}}`;
      });
      // Members of its own beside the features, as RFC 7946 (6.1) lets a file have.
      const c = credit.of(await datasets.get(id));
      const terms = c ? `"attribution":${JSON.stringify(c.attribution)},` + (c.license ? `"license":${JSON.stringify([c.license, c.url].filter(Boolean).join(' '))},` : '') : '';
      return new Blob([`{"type":"FeatureCollection",${terms}"features":[`, parts.join(','), ']}'], { type: 'application/geo+json' });
    }

    /** The export of the importer's format (`source.format` in the dataset's meta) where the two ids differ. */
    const OWN_FORMAT = { tsv: 'csv', excel: 'xlsx', geopackage: 'gpkg', spss: 'sav', stata: 'dta', rdata: 'rds', nodelink: 'graph-json', ndjson: 'json' };
    /**
     * The formats a dataset can leave in as a file sent elsewhere (a server, a share): every format that can work for it, except the
     * one that carries its original file, which is a choice of its own. @param {any} meta @param {{geometry?: boolean}} [facts]
     */
    function sendFormats(meta, facts = {}) { return formatsFor(meta, facts).filter((f) => !f.unavailable && !f.issues && !CARRIES.has(f.id)); }
    /** The whole formats that carry a dataset's own files as they came, rather than something written from its tables. */
    const CARRIES = new Set(['model-original', 'raster-original', 'ids-original', 'document-originals', 'images-zip', 'ifcx-original']);
    /**
     * The format that carries the dataset's own file (or files) as it came, when its kind keeps them and they are there: the model's
     * IFC or DXF, the raster's GeoTIFF, the IDS file, the documents, the pictures. Null otherwise.
     * @param {any} meta @param {{geometry?: boolean}} [facts]
     */
    function originalFormat(meta, facts = {}) {
      if (['gml', 'archive'].includes(xplanKeeps(meta))) return formatsFor(meta, facts).find((f) => f.id === 'plan-original') || null;
      const profile = kinds.of(meta);
      if (!profile.files || !CARRIES.has(profile.wholeFormat)) return null;
      const whole = formatsFor(meta, facts).find((f) => f.id === profile.wholeFormat);
      return whole && !whole.unavailable ? whole : null;
    }
    /**
     * What a dataset leaves as by default, in its own format (decided 2026-12-04): the file itself for a kind that keeps it as it
     * came (an IFC or DXF model, a raster, an IDS file, documents, pictures); otherwise an export in the format it was read from, when the app writes that
     * format (by the importer's format, then by the file's extension); then its kind's whole format; then GeoJSON for one with
     * geometry; then CSV.
     * @param {any} meta @param {{geometry?: boolean}} [facts] @returns {{what: 'original'|'dataset', format: string}}
     */
    function ownChoice(meta, facts = {}) {
      const profile = kinds.of(meta);
      // A German plan that has been changed leaves as it is now; the original is still a choice.
      if (formatsFor(meta, facts).some((f) => f.id === 'plan-xplan' && !f.unavailable)) return { what: 'dataset', format: 'plan-xplan' };
      const whole = originalFormat(meta, facts);
      if (whole) return { what: 'original', format: whole.id };
      const list = sendFormats(meta, facts);
      const has = (id) => !!id && list.some((f) => f.id === id);
      const source = (meta && meta.source) || {};
      const byFormat = source.format ? (OWN_FORMAT[source.format] || source.format) : '';
      const ext = (String(source.fileName || '').split('/').pop().split('.').slice(1).pop() || '').toLowerCase();
      // A kind's own format before a table's with the same extension (a graph's JSON before the table's); a ZIP says nothing.
      const byExt = ext && ext !== 'zip' ? (list.filter((f) => f.ext === ext).sort((a, b) => (b.kind ? 1 : 0) - (a.kind ? 1 : 0))[0] || {}).id : '';
      const format = [byFormat, byExt, profile.wholeFormat, facts.geometry ? 'geojson' : '', 'csv'].find(has) || (list[0] ? list[0].id : '');
      return { what: 'dataset', format };
    }
    return { FORMATS, nameOf, formatsFor, takesSelection, sendFormats, originalFormat, ownChoice, geometrySource, modelFacts, withoutPlace, toModel, toGraph, toCsv, csvOf, toJson, toGeoJson, toXlsx, toOds, toXml, toSqlite, toViaR, exportDataset, tableBlob, csvSafe, creditNote };
  });
})();
