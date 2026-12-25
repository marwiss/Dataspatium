# Formats and import

## Files and folders in Import

Under *Files* in Import you drop one or several files on the area, or click it to choose. You can also drop one or several
**folders**: the app then reads every file in them, in the folders further down too, and sorts them by what they are (see
*Several different files* in [lagen.md](lagen.md)). The button *Choose a folder* under *More options* does the same with the
keyboard. A shapefile in a folder is read together with the files of the same name beside it: the attributes in `.dbf`, the
coordinate system in `.prj` and the code page in `.cpg`; the index files (`.shx` and the like) are not needed and are not shown
as files the app does not read.

Under the area are the formats the app reads, grouped by what they are used for:

- **Building models and drawings**: IFC, IFCZIP, IFCX (IFC5, made an IFC 4.3 file when it is read), DXF, OBJ, STL, glTF and LAS point clouds (the kind model) BCF issues (a table of issues) and IDS files with information requirements (the kind IDS).
- **Plans**: detailed and comprehensive plans in GeoJSON and GeoPackage, archive packages with a plan and a comprehensive plan in
  several files (the kind plan).
- **Geodata and maps**: GeoJSON, GeoJSON Lines, TopoJSON, KML, KMZ, GPX, GML, CityGML, CityJSON, LandXML, FlatGeobuf, GeoParquet, OpenStreetMap (XML, PBF and bzip2), MapInfo MIF/MID and TAB, shapefile and GeoPackage (tables with
  geometry that the map draws), GeoTIFF (the kind raster) and QGIS projects (a map view in Visualise).
- **Tables**: CSV and other delimited text, TSV, fixed-width text, Excel, ODS, FODS, Excel 2003 XML, older spreadsheets, JSON,
  JSON Lines, XML, tables in HTML and LaTeX, Parquet and data packages.
- **Databases**: SQLite, SQL scripts and Access.
- **Statistics**: SPSS, Stata, SAS, PC-Axis (PX), R (RDS, RData), JSON-stat and SDMX-JSON.
- **Documents**: PDF, Word, OpenDocument and Markdown (the kind document).
- **Images**: JPEG, PNG, WebP, GIF, BMP and AVIF (the kind images).
- **Graphs**: GraphML, GEXF, Cypher and JSON with nodes and edges (the kind graph).

The list and the file picker's filter come from the same table in the app that the import uses, so that they never differ. The
table below says more about each format.

## Supported file formats

| Format | Import | Export | Comment |
|---|---|---|---|
| CSV, TSV, TXT with delimiters | Yes | Yes | Delimiter, character encoding and header row are detected automatically and can be changed; on export, text starting with =, +, -, @ (other than numbers) gets an apostrophe in front, so that spreadsheets do not run it as a formula |
| Fixed-width text | Yes | No | Choose the format in the import step (files named .fwf or .prn are recognised). Column starts are found from spaces present on every line, or given as positions |
| Excel xlsx, xlsm, xls, xlsb | Yes | xlsx | Choose sheet; dates and yes/no become real types |
| ODS and FODS (LibreOffice) | Yes | ods | Same type handling as Excel |
| Older spreadsheet formats: Excel 2003 XML, SYLK (slk), DIF, dBase (dbf), Lotus 1-2-3 (wk1, wk3, wk4, wks), Quattro Pro (wq1, wq2, wb1, wb2, wb3, qpw) | Yes | No | Read by the same spreadsheet reader as Excel; choose sheet. Excel 2003 XML is recognised by its content even when the file is called .xml |
| Tables in documents: HTML (html, htm, xhtml), Markdown (md), Word (docx), LaTeX (tex) | Yes | No | All tables in the file are listed with their heading or caption and their number of rows and columns. Merged cells (colspan and rowspan, Word's merged cells, `\multicolumn`) are filled in on every row and column they cover. The header row comes from `th`, `thead`, Markdown's delimiter row, Word's header row or `booktabs` (`\midrule`) |
| KML and KMZ (Google Earth) | Yes | Yes | One row per place with name, description, folder path, time and extended data as columns; points, lines, polygons and multi-geometries become GeoJSON |
| GPX (GPS tracks) | Yes | Yes | Choose a layer: waypoints, routes, tracks (with number of points and length in km) or track points (one row per point with time and elevation) |
| GML (gml; GML 3.2, 3.1.1 and 2.1.2, for example an answer from a WFS) | Yes | No | One row per feature with its properties as columns (a property holding an object gives names with a dot) and the geometry as GeoJSON: points, lines, surfaces, multi-geometries and simplified curves. Choose the feature type when the file has several. The coordinate system is kept and the axis order follows `srsName` (see [kallor.md](kallor.md#open-geodata)). Recognised by its content even when the file is called .xml |
| TopoJSON | Yes | No | Each object in the topology is a layer; the arcs are decoded into ordinary GeoJSON geometries. Recognised by its content even when the file is called .json |
| CityJSON and CityJSONSeq (3D city models, version 1.1 and 2.0; `.city.json`, `.city.jsonl`) | Yes | No | A map layer: one row per city object with id, type, parents, LoD, lowest and highest height (`z_min`, `z_max`) and the attributes as columns, and the footprint on the ground as GeoJSON: the surfaces marked GroundSurface, otherwise the lowest surface that is not vertical when it covers at least half of the object's extent, otherwise the convex hull around the vertices. The file's `transform` is applied, and the coordinate system is taken from `metadata.referenceSystem` and kept, as for GeoJSON and GML. A compound system with height (for example EPSG:5845, SWEREF 99 TM + RH 2000, or OGC's `crs-compound` address with a plan and a height part) is drawn by its plan part, and the heights are kept as they are. The Nordic compound codes are read: SWEREF 99 with RH 2000 (5845–5857), ETRS89 / UTM with NN2000 (5972–5975) and with DVR90 (7416, 7417). A CityJSONSeq (one line per object: first a line with the file's `transform` and system, then one CityJSONFeature per line with its own vertices) is read as one file. With *As a 3D model* the file instead becomes a model that opens in 3D: one element per city object with its attributes as properties, its surfaces at the level of detail (LoD) you choose (the highest by default; an object without it is shown in the nearest lower one, else the nearest higher), with holes such as window openings, coloured by roofs, walls and ground, and templates (GeometryInstance) placed (see [cad-bim.md](cad-bim.md#3d-meshes-without-ifc)). Textures and materials are not read. Recognised by its content even when the file is called .json, and a sequence even when it is called .jsonl |
| CityGML (3D city models, version 1.0, 2.0 and 3.0; `.gml` or `.xml`) | Yes | No | Read as CityJSON (the row above) and becomes the same map layer of footprints, or with *As a 3D model* the same kind of model at the level of detail (LoD) you choose. Each member of the city model (`cityObjectMember`) becomes a city object, and its parts (BuildingPart, BridgePart, TunnelPart) objects of their own with their parent. The surfaces are the object's polygons by level of detail: under the properties lod0FootPrint (as ground), lod0RoofEdge (as roof), lod1Solid, lod2MultiSurface and the others, and under the boundary surfaces (GroundSurface, RoofSurface, WallSurface, windows and doors), which give the polygons their meaning and colour; a polygon reached twice (a solid that links to the boundary surfaces' polygons) counts once. XLinks are followed within the file only. The attributes are `gml:name`, the simple properties (measuredHeight, function, yearOfConstruction and others) and the generic attributes of 2.0 and 3.0. The coordinates are read from `gml:posList` and `gml:pos` (with `srsDimension`, else three values a point) in the system of the file's first `srsName`, in the order as for GML; a compound system with height (for example `urn:ogc:def:crs,crs:EPSG::3006,crs:EPSG::5613`) keeps its horizontal part. Rooms, furniture, templates (ImplicitGeometry), appearances (textures) and curves are not read. A file larger than 100 MB is not read; split the model into smaller tiles. Recognised by its contents (a `CityModel` in the CityGML namespace) |
| LandXML (version 1.x; `.xml` or `.landxml`) | Yes | No | Surveys and road and civil design. A map layer: one row per survey point (`CgPoint`, with its code, description and height `z`), per alignment (`Alignment`, with its length and start station; lines as they are, circular curves in steps of at most two degrees and spirals as a straight chord) and per TIN surface (its outline: the edges that only one triangle has, with holes where the surface has holes, and its number of triangles and lowest and highest height). LandXML writes points north first; the rows have east first, as GeoJSON. The coordinate system comes from `CoordinateSystem` (`epsgCode`) and is kept. With *As a 3D model* the TIN surfaces instead become a model that opens in 3D, one element per surface (see [cad-bim.md](cad-bim.md#3d-meshes-without-ifc)). Profiles, cross sections, parcels and pipe networks are not read. Recognised by its contents even when the file is called .xml |
| FlatGeobuf (version 3; `.fgb`) | Yes | No | A map layer: one row per feature with the file's columns (texts, numbers, booleans, dates and JSON as they are; binary values as base64) and the geometry as GeoJSON: points, lines, polygons, their multi forms and collections, with the height as a third coordinate when the file has heights. The coordinate system is taken from the header's EPSG code and kept. The spatial index is skipped (the app reads every feature). Curves, polyhedral surfaces and TINs give no geometry. Recognised by its first bytes, also without an extension |
| OpenStreetMap XML (`.osm`, or `.xml` with the root element `osm`, for example an Overpass answer) | Yes | No | A map layer in WGS 84 with longitude first: a node with tags becomes a point; a way with tags becomes a line, or a polygon when it is closed and its tags make it an area (`area=yes`, or keys such as building, landuse, natural, leisure and amenity; `area=no` keeps it a line); a relation of the type multipolygon or boundary becomes a polygon whose outer and inner ways are joined into rings, each inner ring placed in the outer ring around it. Tags that at least one feature in twenty has become columns (at most 40, `name` first), and the other tags go into the column `tags` as JSON. Nodes without tags of their own are corners and become no rows; other relations (public transport routes, turn restrictions) are not read. The editors' names and ids (`user`, `uid`, `changeset`) are personal data and are not read. Ways and rings that lack nodes (an extract cut at its edge) keep the nodes they have, or are left out of the polygon. An extract larger than 100 MB is not read; fetch a smaller area or cut it with osmium. Compressed extracts (`.osm.pbf`, `.osm.bz2`) are not read |
| OpenStreetMap PBF (`.osm.pbf`, `.pbf`) and XML in bzip2 (`.osm.bz2`) | Yes | No | The same map layer as OpenStreetMap XML. PBF is read up to 25 MB, with dense and plain nodes and blocks that are unpacked or packed with zlib; blocks packed with LZMA, LZ4 or Zstandard are refused with a message, and the file can then be repacked with osmium. A bzip2 file is unpacked in the browser (up to 100 MB of XML) and read as XML; a bzip2 file that is not OpenStreetMap is refused. Extracts from, for example, Geofabrik are often larger than the limits; cut them with osmium then |
| MapInfo MIF/MID (`.mif` with `.mid` beside it) | Yes | No | A map layer: a row per object with the MID file's columns in the types the MIF file names (Char as text, Integer, SmallInt and LargeInt as integers, Float and Decimal as numbers, Logical as yes/no, Date as dates) and the geometry as GeoJSON: points, lines, polylines (several sections become a MultiLineString), regions (each polygon an outer ring or a hole by how the rings lie inside one another, several outer rings a MultiPolygon), multipoints, rectangles, rounded rectangles and ellipses as polygons, arcs as lines, texts as a point in the middle of the text's box with the text in `mif_text`, and collections. The style lines (Pen, Brush, Symbol and more) are not read. Choose or drop the two files together, or choose the folder; a MIF file with columns but without its MID is not read. The coordinate system is taken from `CoordSys`: longitude and latitude (and a file without CoordSys) become WGS 84, Transverse Mercator becomes SWEREF 99 TM, a local SWEREF 99 zone, RT 90 2,5 gon V or a UTM zone (ETRS89, or WGS 84 with datum 104), and Mercator with datum 157 becomes Web Mercator. For any other system (NonEarth, for instance) Import asks. `Charset` chooses the text encoding of both files. Files of more than 100 MB together are not read |
| MapInfo TAB (`.tab` with `.map`, `.dat` and `.id` beside it) | Yes | No | MapInfo's own binary format is read without MapInfo and gives the same map layer as the same layer saved as MIF/MID: the fields in the types the TAB file names (Time and DateTime as text), the same kinds of object (compressed objects and objects of MapInfo 4.5 to 8.0 too), and the coordinate system from the MAP file's header, read as a MIF file's `CoordSys`. Rows deleted in MapInfo are left out. Choose or drop the four files together, or choose the folder; a TAB file without its files is not read. Only ordinary tables (NATIVE) are read: raster images, seamless tables, views and tables with their values in a DBF file are not. Files of more than 100 MB together are not read. A `.tab` that is tab-separated text is read as a table |
| JSON | Yes | Yes | List of objects, an object containing a list (a path can be given), list of lists |
| NDJSON, JSON Lines | Yes | No | One object per line. GeoJSON Lines (`.geojsonl`, `.geojsons`, `.geojsonseq`), with one feature per line or with record separators as in RFC 8142, become one row per feature with the geometry as GeoJSON |
| JSON-stat | Yes | No | Recognised automatically (`class: dataset`, versions 1.x and 2.0); one row per cell with codes, texts and value |
| SDMX-JSON | Yes | No | Data messages in SDMX-JSON 1.0 and 2.0 (for example from the ECB and the OECD) are recognised automatically; one row per observation with a code and text column per dimension, the time period, the value and the attributes |
| GeoJSON | Yes | Yes | One row per feature; the properties become columns, the geometry a text column with GeoJSON that the map chart draws (the map also reads WKT text in a column, for example from CSV). At export the geometry column (GeoJSON or WKT) becomes each feature's geometry and the other columns its properties |
| Shapefile (ZIP with shp, dbf, prj, cpg, shp with the other files beside it in a folder or a choice of files, or shp alone) | Yes | No | The attributes become typed columns according to the dbf schema, the geometry GeoJSON in the column `geometry`. Choose the layer if the ZIP file has several, and simplify the geometry with a tolerance in map units. The coordinates are kept (for example SWEREF 99 TM or longitude/latitude) |
| XML | Yes | Yes | One row per repeated element (chosen in the import step); attributes and child elements become columns, nested elements get dotted names such as `lage.lan` |
| SQLite | Yes | Yes | Dataspatium's own file is restored with types, labels and history; in other databases you choose a table and the types are taken from the schema |
| SQL script (sql) | Yes | No | A script with `CREATE TABLE` and `INSERT`, for example a database dump, is run in an empty SQLite database and the tables are offered for selection. MySQL-specific lines (`SET`, `LOCK TABLES`, `USE`, `/*!…*/` and table options such as `ENGINE=`) are removed first; other dialects work as far as they follow SQLite's syntax |
| GeoPackage (gpkg) | Yes | Yes | The layers (feature and attribute tables) are chosen as tables; the geometry column becomes GeoJSON that the map chart draws, the reference system is shown. The whole file can also become one dataset of the kind map layers ([kartor.md](kartor.md#map-layers-a-geopackage-with-all-its-layers)), and with its text document a digital comprehensive plan ([planer.md](planer.md#a-digital-comprehensive-plan-in-several-files)) |
| Access (mdb, accdb) | Yes | No | Read directly in the browser with mdb-reader; the table is chosen in the Settings step and the types come from Access. Queries, linked tables and passwords need the [database bridge](kallor.md). |
| Documents: PDF, Word (docx), OpenDocument (odt), Markdown (md), text (txt) | Yes | No | Becomes a document collection with one paragraph per row (document, page, paragraph, type, text, characters); several files at once become one collection and the originals travel along. See [dokument.md](dokument.md) |
| Images: JPEG, PNG, WebP, GIF, BMP, AVIF | Yes | No | Becomes an image collection with one row per picture (dimensions, size, date, camera and position from EXIF); a preview and a thumbnail are stored, and the originals only with *Keep the originals*. See [dokument.md](dokument.md) |
| GeoTIFF and cloud-optimised GeoTIFF (tif, tiff) | Yes | Yes | Becomes a raster with one row per file (pixels, bands, data type, resolution, coordinate system and extent); a preview in Web Mercator and a thumbnail are stored, and the originals when each is at most 32 MB and all together at most 40 MB. Exported as the original file or as the image on the map in Web Mercator with `kreditering.txt`. See [raster.md](raster.md) |
| BCF (bcf, bcfzip) | Yes | Yes | BCF-XML 3.0 and 2.1, also from other programs. The issues become a table, comments and viewpoint components tables beside it, and the file is kept with the issues so that viewpoints, snapshots and documents stay. Export as BCF 3.0 of a project's issues from the Issues panel of the model view, of clashes and of the AI check's findings; see [cad-bim.md](cad-bim.md#bcf-files) |
| IDS (`.ids`, buildingSMART IDS 1.0 and 0.9) | Yes | Yes | Information requirements for IFC models. The file becomes a dataset of the kind IDS with a row per specification: number (`nr`), name, identifier, IFC versions, cardinality (`required`, `optional` or `prohibited`, the words of IDS, from the applicability's minOccurs and maxOccurs), what it applies to (`tillampning`) and what it requires (`krav`), a line per facet (class and type, attribute, property with property set, value and data type, classification, material and part of) in the language the app shows at the import, the number of requirements, description and instructions. Values are written as they are, choices as `a | b`, patterns, bounds and lengths in words. The file's title, version, author, date, purpose and milestone show in Manage and Process. The file is kept as it came and exported back as `.ids`; in Check you check an IFC model against it (see [lagen.md](lagen.md#check)). An IDS file larger than 20 MB is not read. Recognised by its contents even when the file is named .xml |
| QGIS project (qgs, qgz) | Yes | No | Becomes a map view in Visualise with the project's layer order, visibility and symbols (colours, line widths, point sizes); the layers are matched to datasets with the same file name and bundled data files are imported. See [kartor.md](kartor.md) |
| SPSS sav, zsav, por | Yes | sav | Through the R package haven. Variable labels become column labels and value labels column metadata (see below) |
| Stata dta | Yes | dta | Through haven. Value labels as for SPSS. At export the column names are shortened to Stata's rules (32 characters, ASCII) |
| SAS sas7bdat, xpt | Yes | No | Through haven |
| PX (PC-Axis, used by the Nordic statistics offices) | Yes | No | Through the R package pxR; the character encoding is read from the file's CODEPAGE or CHARSET. The result is a long table with one value column |
| Parquet | Yes | Yes | Through the R package nanoparquet; keeps types exactly |
| GeoParquet (1.0 and 1.1; `.parquet`) | Yes | No | A Parquet file with the key `geo` in its footer becomes a map layer: R reads the table, and the geometry columns (encoded as WKB) become GeoJSON in the coordinate system the primary column gives (the EPSG code from PROJJSON; WGS 84 when none is given). A primary column called anything but geometry, geom or shape is named geometry. GeoArrow's own encodings (point, polygon and so on) are refused with a message; save the file with WKB then, for example with GDAL or GeoPandas. Heights are not read |
| RDS, RData | Yes | rds | R objects; an RData file must contain a data.frame |
| Pasted text | Yes | | The format is recognised as for a file without an extension; see [Pasted text](#pasted-text) |

Delimited text files of 64 MB or more are read in chunks: the preview shows the first rows as usual, and at import
the rows are written to the dataset while the file is read, so that the whole text never needs to be in memory. The
column types are taken from the column step or guessed from the first chunk. Progress is shown as the rows read.

All file formats can also be fetched from a web address under *Web address* in Import, if the server allows
requests from the browser (CORS). Dataspatium's own configuration files (API source, chart, dashboard, document
template, notebook) are recognised by the field `format` and added directly. A file's page on github.com is fetched from the
file's raw address, and the dataset remembers the address; a model also remembers the repository, branch and path, so that it
can be proposed back to the same file (*Propose on GitHub* in Share).

The formats that go through R start the R session when needed (a few seconds the first time) and have no preview:
the file is read by R and handed over with `dm_write()`, so the column types come from R. Yes/no becomes 0/1 in SPSS
and Stata, which lack a logical type.

Value labels (codes with names, such as `1 = Man` and `2 = Woman`) travel with the column as metadata in the SQLite
file (`_columns.value_labels`). When importing SPSS, Stata and SAS you choose in the settings step whether the column
shows the labels as text (the default) or keeps the codes; the labels are kept either way. They can be set, changed
and swapped for the codes in Process, are shown in the codebook, reach R as `haven::labelled` and are written to .sav
and .dta, where a column with the labels as text gets its codes back.

Data that is added in Import also ships with the app: the example data (a table, a comprehensive plan, a detailed
plan, a building model, a JSON file and a graph, see [kallor.md](kallor.md#example-data) and `presets/exempeldata/KALLA.md`)
and boundaries for maps as GeoJSON in longitude and latitude: municipalities and counties in Sweden (SCB, CC0),
municipalities and regions in Denmark (DAGI), municipalities and counties in Norway (Kartverket, CC BY 4.0) and
municipalities and regions in Finland (Statistics Finland, CC BY 4.0). Sources and licences are in
`presets/geo/KALLA.md`. Nothing is fetched from the internet.

**Digital plans** (kind plan): Swedish detailed plans per Lantmäteriet's national specification (GeoJSON,
`feature:typ`), reference objects from the national geodata platform, comprehensive plans per the specification's test
version (GeoJSON) and Boverket's ÖP model (GeoPackage with `innehall_op_*`). Recognised by their contents and opened
as a plan map; see [planer.md](planer.md). A **planbeskrivning** per Lantmäteriet's specification Planbeskrivning 2.0 (a Word
file with a customXML part `Planbeskrivning`) becomes a map table with a row per place of each extent: the bookmark's
text, the nearest heading, theme, group and subgroup, the geometry and the references to the plan's objects, provisions
and the plan area. A Word file without that part opens as a document.

**Nordic plans** (kind plan): Plandata.dk GeoJSON (local plans, sub-areas, building fields, municipal plan frames),
Finland's plan data model (Ryhti JSON), Skipulagsstofnun's stafrænt skipulag (GeoJSON or the GeoPackage template) and
Norwegian reguleringsplaner/kommuneplaner as GeoPackage (Rp/Kp tables), as SOSI text (`.sos`, SOSI 4.5) and as plan GML
(Reguleringsplan and Kommuneplan, also 5.0). Recognised by their contents; a SOSI file that is not a plan is not read; GeoPackage files
get the choice *The whole plan as a plan*. See [planer.md](planer.md).

**Graphs** (kind graph): GraphML, GEXF, JSON with nodes and edges (D3, networkx, Cytoscape, Neo4j) and Cypher scripts
(APOC export). Read and written; recognised by their contents. See [grafer.md](grafer.md).

**Building models and drawings** (kind model): IFC (`.ifc`, `.ifczip`; IFC2X3, IFC4, IFC4X3) and DXF. The original file is
kept; elements, properties and quantities become tables, and the DXF drawing becomes SVG. See [cad-bim.md](cad-bim.md).

**3D meshes** (kind model): Wavefront OBJ (`.obj`) and STL (`.stl`, ASCII and binary) open in 3D as models without IFC, one element
per object: in OBJ per `o`, or per group (`g`) when the file has no objects; in STL per `solid` (a binary file is one element).
Faces with more than three corners are split into triangles in their plane, and the materials `usemtl` names are in the column
material (the `.mtl` file with the colours is not read). OBJ has Y up and STL Z up, and both are shown so. The formats have no
units, so the numbers are kept as they are (STL from 3D printers is often in millimetres). The file is kept with the dataset and
can be exported as the original or as glTF. See [cad-bim.md](cad-bim.md#3d-meshes-without-ifc).

**LAS point clouds** (kind model; `.las`, versions 1.0 to 1.4, point formats 0 to 10): the points open in 3D, a part per
class (the ASPRS classes, for example Ground, Building and Water), and the table has a row per class with its number of points and
lowest and highest x, y and z as properties, not a row per point. The colour is the file's RGB when it has any, else the class's
colour when the points are classified, else the height. At most 2 million points are shown; a larger file is thinned evenly
(every nth point), and Import and the model's facts say how many are shown of how many, while the counts and bounds per class
count every point. The coordinate system is taken from the file's GeoKeys or WKT (also in the extended records of LAS 1.4) and
kept; in a compound system (for example SWEREF 99 TM + RH 2000) the horizontal part counts. The points are read from the file in
pieces, so large files can be read without the whole file in memory; the file is kept with the dataset when it is at most 100 MB.
LAZ (compressed LAS) is unpacked in the browser with laz-perf, which is fetched after your consent the first time (about 300 kB)
and then stays under Components in Manage; a LAZ file of at most 400 MB is read, and its points are then read as from a LAS file.
When the file is larger, or cannot be unpacked, unpack it to LAS with laszip, PDAL, QGIS or CloudCompare. Waveforms, intensity, returns and GPS
time are not read. Recognised by `LASF` at the start of the file. See [cad-bim.md](cad-bim.md#point-clouds).

**glTF 2.0** (kind model): as JSON (`.gltf`) or binary (`.glb`). Each node with a mesh becomes an element; meshes in the node's
children belong to the same element. The node's name becomes the element's name and a property, and its `extras` become
properties in the set *extras* (numbers also as numbers); `extras.class` becomes the type, otherwise *Node*. The nodes'
translations, rotations and scales are applied, and the materials' base colour comes along (textures are not read). glTF has Y up
and is shown so. The data must be in the file: the GLB file's binary part or `data:` URIs in a `.gltf`. A `.gltf` that takes its
data from a file beside it (`.bin`) is not read, since the app fetches no files; save it again as GLB. Meshes compressed with
Draco or meshopt and glTF 1.0 are not read either. A glTF saved as `.json` is recognised by its contents.

## ZIP and gzip

A ZIP file that the app does not read as a whole (that is, not a shapefile, a data package, an archive package, an ÖP delivery,
KMZ, BCF, IFCZIP, a QGIS project or an Office file) is read file by file: Import unpacks the files in the archive that the app
reads, by their extension or, for a file without one, by their contents, and sorts them as a folder with the archive's name. You
choose which to fetch, and each file goes through the same reader as if you had chosen it yourself; the parts of a shapefile and of
a MIF file find one another as in a folder. Files the app does not read are listed. A file larger than 200 MB, more than 500 MB
unpacked from one archive and more than 2,000 files are skipped with the reason written out, as are encrypted files and files
packed otherwise than stored or with deflate. ZIP64 (archives larger than 4 GB) is not read. A package or a backup from
Dataspatium (a `manifest.json` from the app) is received as under Share › Receive.

A gzip file (`.gz`, and `.tgz`) is unpacked and read as the file inside it: `kommuner.csv.gz` as a CSV file and `svar.gz` by its
contents. The unpacked file may be at most 200 MB. A tar file inside is not read. The unpacking is done by the browser's
DecompressionStream without holding the page; a browser that lacks it says so, and then you unpack the file on the computer.

## Files without a known extension

The file extension decides which reader takes a file, as before. When it is missing, or the app does not know it (a file
called `export` or `report.bin`), the start of the file is read, at most 16 kB (for a ZIP file also the directory at its
end), and the file is recognised by its contents when the signature is sure. The formats are tried in this order:

| Format | Recognised by | Becomes |
|---|---|---|
| SQLite, GeoPackage | `SQLite format 3`; GeoPackage by its application_id `GPKG` | `.sqlite`, `.gpkg` |
| ZIP | The files in the archive: Excel (`xl/workbook.xml`), Word (`word/document.xml`), ODS and ODT (`mimetype`), data package, archive package and ÖP delivery, shapefiles, BCF, QGIS project, IFC and KML, and the app's own packages by their `manifest.json` (a bundle, a backup, a form or rows from the field, which go to *Receive* whatever the file is called). Another ZIP file is read file by file (see [ZIP and gzip](#zip-and-gzip)) | `.xlsx`, `.docx`, `.ods`, `.odt`, `.zip`, `.bcfzip`, `.qgz`, `.ifczip`, `.kmz` |
| PDF, TIFF and pictures | `%PDF-`; `II*` or `MM*` (becomes a raster); PNG, JPEG, GIF, WebP, BMP and AVIF by their first bytes | `.pdf`, `.tif`, the picture's extension |
| Excel 97–2003, Access, shapefile | An OLE2 file with the stream `Workbook`; `Standard Jet DB` or `Standard ACE DB`; file code 9994 with version 1000 | `.xls`, `.mdb`, `.accdb`, `.shp` |
| SPSS, Stata, SAS, Parquet, RData | `$FL2`, `<stata_dta>`, the SAS file's signature, `HEADER RECORD` (transport file), `PAR1` at both ends, `RDX3` | the format's extension |
| IFC, DXF | `ISO-10303-21;` with a `FILE_SCHEMA` that is IFC; `0 SECTION 2 HEADER` (or another section) | `.ifc`, `.dxf` |
| OBJ, STL | Only OBJ statements (`v`, `f`, `o`, `g`, `usemtl` and the like) with at least three vertices; `solid` followed by `facet normal`; a binary STL by its size (84 bytes and 50 per triangle) | `.obj`, `.stl` |
| FlatGeobuf | `fgb`, the version and `fgb` again at the start of the file | `.fgb` |
| OpenStreetMap PBF | The length of the first blob header and the type `OSMHeader` | `.pbf` |
| LAS, LAZ | `LASF` at the start of the file | `.las`, `.laz` |
| glTF | Binary glTF by `glTF` and version 2 at the start of the file; glTF as JSON by an `asset` with a `version` and a list of nodes, meshes, scenes, accessors or buffers | `.glb`, `.gltf` |
| JSON | `{` or `[` that holds as JSON through the whole start that is read; GeoJSON, TopoJSON, JSON Lines and the app's own formats (the field `format`, for example `dataspatium-viz/1`) | `.json`, `.geojson`, `.topojson`, `.ndjson` |
| XML, HTML | The root element: KML, GPX, GraphML, GEXF, QGIS, LandXML, OpenStreetMap (`osm`, becomes `.osm`), IDS (`ids` in buildingSMART's IDS namespace, becomes `.ids`), HTML, FODS and Excel 2003 XML; CityGML (a `CityModel` in the CityGML namespace, becomes `.gml`); GML with features (a FeatureCollection or features with `gml:id`); other XML with an XML declaration or a namespace | the format's extension (`.gml` for GML), otherwise `.xml` |
| SQL, LaTeX, PC-Axis, Cypher | `CREATE TABLE` (after `PRAGMA`, `BEGIN` and the like), `\documentclass`, `CHARSET=` with `STUB=` or `HEADING=`, `CREATE (:…)` | `.sql`, `.tex`, `.px`, `.cypher` |
| Markdown | A table with pipes and a line of dashes, a code block within three backticks, a heading (`# …`) first with an empty line or another mark of Markdown after it, or three kinds of marks (headings, lists, quotes, links, bold text) | `.md` |
| CSV, TSV (last) | The same number of one delimiter (tab, semicolon, comma or pipe) on every line, on at least three lines or with at least two delimiters; with tabs two lines are enough | `.csv`, `.tsv` |

The file gets the extension in the app (`export` becomes `export.gpkg`), and the preview says *Recognised by its contents
as …*; the file on the computer is not changed. The name changes only when the format is sure. A text that no signature
fits, not even CSV or TSV, is read as a text document, paragraph by paragraph, and gets the extension `.txt`; the preview
says so, and the format can be chosen in the import step. A file that is neither text nor a known format is not read, and the
app asks you to rename it with the right extension; in a choice of several files it is among those the app does not read. A
file from a web address without an extension gets one only when the server names the format (JSON, CSV, XML, ZIP, Excel or
GeoPackage); otherwise the contents decide. In the file picker, files without an extension show under
*All files*; dragging the file onto the area always works.

## Pasted text

Under *Paste* in Import any text can be pasted. The format is recognised in the same way as for a file without an extension (see
above), and the view lists what the app recognises, grouped as the list under the file area and from the same table that the
recognition uses:

- **Building models and drawings**: IFC (STEP text with a `FILE_SCHEMA` that is IFC), DXF, OBJ, STL (ASCII), glTF (JSON) and IDS.
- **Plans**: detailed and comprehensive plans in GeoJSON.
- **Geodata and maps**: GeoJSON, TopoJSON, CityJSON, CityGML, LandXML, OpenStreetMap XML, KML, GPX, GML and QGIS projects.
- **Tables**: CSV, TSV, FODS, Excel 2003 XML, JSON, JSON Lines, XML, tables in HTML and
  LaTeX.
- **Databases**: SQL scripts.
- **Statistics**: PC-Axis (PX), JSON-stat and SDMX-JSON.
- **Documents**: Markdown.
- **Graphs**: GraphML, GEXF, Cypher and JSON with nodes and edges.

The options step says *The text is recognised as …*, and the format can be changed there. A table (CSV or TSV) is read as
before, with the choice of delimiter, and a text that none of the formats fits becomes a text document, paragraph by paragraph.
A pasted table, JSON or XML gets the source *Paste*; a model, a document or a graph becomes a dataset of its kind as if the text
were a file named *Pasted*.

## Character encoding

Text files are checked in this order: byte order mark (UTF-8, UTF-16), UTF-16 without BOM (many zero bytes), plain
ASCII, strict UTF-8 validation of the first megabyte, otherwise Windows-1252. Windows-1252 is common for files saved
from older Nordic Excel versions. You can always change the encoding in the import step.

## Delimiters and decimal separators

The delimiter is guessed among semicolon, comma, tab and pipe. Nordic CSV files usually use semicolons, since the
comma is the decimal separator. The decimal separator is decided per column: if comma decimals are at least as
common as point decimals, comma is chosen. Thousands separators (space, non-breaking space, point with comma
decimals) are removed.

## Column types

| Type | Recognised as | Stored as |
|---|---|---|
| Text | Everything that fits nothing else, and all numbers with a leading zero (municipality codes, postcodes, personal identity numbers) | TEXT |
| Integer | `12`, `-3`, `1 234` | INTEGER |
| Decimal number | `1 234,5`, `1.5`, `2,0`, `1.5e3` | REAL |
| Date | `2024-01-31`, `31/12/2024`, `31.12.2024`, `31-12-2024` | TEXT, ISO 8601 `YYYY-MM-DD` |
| Date and time | `2024-01-31 10:05`, `2024-01-31T10:05:00Z`, Excel dates with time | TEXT, `YYYY-MM-DD HH:MM:SS` |
| Yes/no | `ja`, `nej`, `true`, `false`, `sant`, `falskt`, `j`, `n`, `yes`, `no` | INTEGER 0/1 |

A column gets a type only if all filled-in values in the sample fit. Empty values always become "empty" (NULL). Values
that cannot be interpreted with a type you choose manually also become empty.

## The dataset's file

Each dataset is an SQLite file with the tables `data` (the rows), `_columns` (name, type, label, original name,
description, unit and value labels; the last three are added when an older file is opened), `_meta` (name, short name,
description, timestamps, source, import settings), `_log` (everything done with the dataset) and, once someone has
commented, `_comments` (time, name, text, column and whether the comment is resolved). The file can be opened in R
with RSQLite, in DB Browser for SQLite and in most other tools. A raster also has the table `_files` with each file's
original, preview (`preview`) and thumbnail (`thumb`) under the file's name, and `_meta.raster` with the files' facts:
coordinate system, extent, resolution, bands, what became of the original, attribution and licence.

## The workspace's files

The backup (ZIP), the portable folder (Edge and Chrome) and the folder in a GitHub repository have the same
structure: `manifest.json` with a list of the contents, `datasets/<id>.sqlite` per dataset, `charts/<id>.viz.json` per
saved chart, `documents/<id>.doc.json` per document template of your own, `dashboards/<id>.dash.json` per dashboard,
`notebooks/<id>.nb.json` per notebook and `scripts/<id>.script.json` per saved R script, SQL script or regex pattern. A
bundle (*Bundle* in the Share mode) has the same structure but contains only what you chose. Its manifest has
`kind: bundle`, the sender's name (`author`), the message (`message`) and the changes in each dataset since it was last
shared or received (`changes`), and the bundle also has `CHANGELOG.md` with the same and the unresolved comments in
readable form. When a bundle is loaded, the message and the changes are shown, and everything that already exists is
skipped (datasets with the same id, charts, dashboards, templates and notebooks with the same name), except the
datasets you choose to replace with the bundle's version; your version is then kept under *Versions*. With automatic
saving on, changed datasets are written to the portable folder shortly after each save and files for deleted datasets
are removed. The folder can be loaded on another computer in the same way as a bundle.

The manifest has `format: 2` since version 2.0: every dataset in the list has, besides `id`, `name` and `shortName`,
also `folder` (the folder, such as `Economy/2026`, or empty) and `tags` (a list). Older bundles and backups (without
`format`) are read as before. Folder and tags are also in the dataset's own file (`_meta`), so they come along
wherever the file goes, as does `kind` (`table`, `graph`, `document`, `images`, `model`, `plan`, `raster`).

The rows in `_log` have a timestamp, action type and details as JSON. The action types are among others `import`, `op`
(a recipe step with `op`, `params`, `result` and `description`; these rows make up the recipe), `undo`, `snapshot`,
`restore`, `comment` (a new comment), `shared` and `received` (when the dataset was shared or received in a bundle or
from GitHub; the change log of the next bundle starts after the latest of them). Manage shows the rows as readable
text. The recipe export in Process builds on the `op` rows, see [bearbeta.md](bearbeta.md).
