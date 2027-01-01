# Licences

This is an explanation in English. The full licence text in [LICENSE](../../LICENSE) applies. This text is not legal
advice.

## Dataspatium's own code

Dataspatium's own code, documentation and presets (everything except the folder `vendor/`) are licensed under
**PolyForm Strict 1.0.0** (<https://polyformproject.org/licenses/strict/1.0.0>). The licensor is Dataspatium's
author, who can be reached through the GitHub account [marwiss](https://github.com/marwiss).

The exception is the deployment file `dataspatium.config.js` beside index.html, where whoever deploys the app sets the tier,
the language and the server. It is under **0BSD** (Zero-Clause BSD): you may use, change and share it freely, changed or not.

What the app writes into a website of a comprehensive plan or a building is an exception too: the files `sida.js` and `stil.css` and the markup
of the pages. They are under **CC BY 4.0** (<https://creativecommons.org/licenses/by/4.0/>): they may be used, changed and shared,
also commercially, when Dataspatium is named as the source. The line in the page's footer and the file `licenser.txt` in the website
are enough. The plan's content belongs to whoever made the plan.

PolyForm Strict applies to the rest of Dataspatium.

What you may do:

- Download and use the app for non-commercial purposes: privately, for study, research, education and charity, and
  within public authorities, municipalities, regions and other public institutions, however the activity is funded.
- Use the app on as many computers as you like within your organisation.
- Create your own datasets, recipes, charts, R scripts, API configurations and document templates with the app and
  share them as you like. They are your own works, not part of the app.

What you may not do without written permission from the licensor:

- Use the app in commercial activity, for example in consulting assignments or as part of a product or service.
- Redistribute the app, in whole or in part, or publish your own copies. (GitHub's terms of service allow the
  repository to be forked on GitHub; that gives no rights beyond it.)
- Modify the code or build your own works on it.

If you want to use Dataspatium on other terms, open an issue in the repository or contact the licensor there.

## The AI terms

[LICENSE](../../LICENSE) has a supplement that applies to AI only. What people do themselves, without AI, follows PolyForm Strict.

Without written consent, AI (machine learning, language models, automated agents or similar technology) may not be used to:

- copy or recreate the code, the texts, the graphics or the visual design;
- map the app and its functions, from the code or from the running app;
- train, fine-tune or evaluate AI models on the software, or collect it for that purpose.

The right to text and data mining is reserved under Article 4(3) of Directive (EU) 2019/790 and section 15 a of the Swedish Copyright Act.

Still allowed: the app's own AI functions, AI on your own data and results, letting an AI program of your own choice run the app's commands on your own data (through the command line, the bridge or MCP), asking an AI for help with the app (also with screenshots),
assistive technology, translation, virus protection and security review. Rights that the law gives and that cannot be waived remain, and
parts with their own licences follow those.

## Third-party components

Everything under `vendor/` is third-party code with its own licences, which are not affected by Dataspatium's
licence. Each library, its version and licence are listed in
[THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md), together with the licence texts.

| Component | Licence | What it means |
|---|---|---|
| JavaScript libraries (sql.js, Dexie, D3, Vega, PapaParse, SheetJS, docx, jsPDF, fflate, CodeMirror and others) | MIT, BSD-3-Clause, Apache-2.0, ISC | Free to use and distribute as long as the licence text and notices come along |
| The font Inter | SIL Open Font License 1.1 | May be embedded in the app; may not be sold on its own |
| Lucide icons (also the app's mark and favicon) | ISC | As above |
| webR (the JavaScript part) | MIT | As above |
| R (R.wasm and others) | GPL-2 or GPL-3 | Free software. Distributed unchanged in binary form; the source code is available from the R project and the webR project in the stated versions |
| R packages in `vendor/webr-repo` | Mostly MIT; also LGPL (DBI, RSQLite), MPL-2.0 (data.table), GPL (Rcpp, pxR, knitr, svglite and others) | Distributed unchanged; the source code is available on CRAN in the stated versions |
| Python (Pyodide, CPython and packages such as numpy, pandas and matplotlib; fetched on demand, not in the folder) | MPL-2.0 (Pyodide, micropip), PSF-2.0 (CPython), BSD-3-Clause (numpy, pandas), the matplotlib licence (PSF-based), MIT and similar for the rest | Fetched unchanged from jsDelivr and kept in the browser; the source code is with the Pyodide project and on PyPI in the versions named in the app's catalogue (Pyodide 0.29.5) |
| pdf.js 3.11 (reads PDF files) with its standard fonts | Apache-2.0 (pdf.js), BSD-3-Clause (Foxit fonts), SIL Open Font License 1.1 (Liberation Sans) | Free to use and distribute with the licence text and notices; the fonts may be embedded. Liberation Sans is also the plan map's typeface in the plan view and in the exported plan map, and in every PDF file the app makes, which embed the characters that are used |
| The font Liberation Mono 2.1.5 (code in the app's PDF files) | SIL Open Font License 1.1 | May be embedded in the app and in documents; may not be sold on its own |
| The sRGB colour profile from Compact ICC Profiles (in the app's PDF/A files) | CC0-1.0 (public domain) | Free to use and distribute without conditions |
| The coefficients of the World Magnetic Model WMM2025 by NOAA/NCEI and the British Geological Survey (the declination of photos with a magnetic compass direction; holds 2025–2030) | Public domain | Free to use and distribute without conditions; built in unchanged in `src/data/magnetic.js` |
| Turf 7 (geo tools) | MIT | Free to use and distribute with the licence text and notices |
| jsQR 1.4 (reads QR codes with the computer's camera where the browser has no reader of its own) | Apache-2.0 | Free to use and distribute with the licence text and notices |
| OpenLayers 10.11 (the maps in the app, also drawing and editing plans, and the maps in published pages) | BSD-2-Clause | Free to use and distribute with the licence text and notices |
| proj4js 2.22 (maps in the plan's own coordinate system) | MIT | Free to use and distribute with the licence text and notices |
| Cytoscape 3.34 with fcose, dagre and expand-collapse, sigma 3 and graphology (graphs) | MIT | Free to use and distribute with the licence text and notices |
| neo4j-driver-lite 6.3 (Neo4j over Bolt) | Apache-2.0 | Free to use and distribute with the licence text and notices |
| web-ifc 0.0.81 (geometry from IFC; unchanged files, source at https://github.com/ThatOpen/engine_web-ifc) | MPL-2.0 | Free to use and distribute; changes to the library's own files are shared under the same licence |
| IFClite 20.0.0 (`@ifc-lite/wasm`, geometry from IFC and IFC5, the default before web-ifc; source at https://github.com/LTplus-AG/ifc-lite) | MPL-2.0 | The JavaScript part is in the folder as a classic script in `vendor/ifc-lite/`, changed mechanically by `tools/wrap_assets.py` from ES modules and marked with what changed; nothing else is changed. The WebAssembly part (7.0 MB) is in the same folder unchanged, wrapped like web-ifc's. The Rust crates in it are listed, with their licence texts, in `THIRD_PARTY_NOTICES.txt` in the same folder |
| IFClite's reader of IFC5 (`@ifc-lite/ifcx` 4.8.1 with `@ifc-lite/data`, `@ifc-lite/encoding` and `@ifc-lite/pointcloud`, without the data package's EPSG tables, which the reader never uses) and validation with schema tables (`@ifc-lite/validate` 0.2.0 with `@ifc-lite/encoding`, for the validation and the IFC graph); source at https://github.com/LTplus-AG/ifc-lite | MPL-2.0 (`@noble/hashes` in the reader: MIT) | Classic scripts in `vendor/ifc-lite-ifcx/` and `vendor/ifc-lite-validate/`, changed mechanically by `tools/wrap_assets.py` from ES modules and marked with what changed; nothing else is changed. Of the validation the package's root is used with what it imports, without the zod schemas. The IFC5 reader is not in the folder: it is fetched from the app's address on GitHub Pages after your consent and checked against its checksum |
| buildingSMART's schemas for BCF-XML 3.0 and 2.1 (XSD; only in the tests under `tests/fixtures/bcf-schemas/`, not in the folder) | CC BY-ND 4.0, © buildingSMART International Ltd. | Copied unchanged with source and licence, and used only to test the app's BCF files; the app itself does not use them. Changed schemas may not be shared |
| three.js 0.187 (3D drawing), dxf-parser 1.1 (DXF) | MIT | Free to use and distribute with the licence text and notices |
| three.js' readers of USD 0.187 (`USDAParser` and `USDCParser`) | MIT | Classic scripts in `vendor/three-usd/`, changed mechanically by `tools/wrap_assets.py` from ES modules and marked with it; nothing else is changed |
| Dimensions of steel sections from the Steel Section Database (IPE, HEA, HEB, UPE, angles and tubes; the table in `src/data/steel-sections.js`, source https://github.com/ulmewix/Steel_Section_Database) | MIT | Free to use and distribute; the licence text is in the file. The dimensions are nominal |
| Boverket's Planbestämmelsekatalog (embedded copy, `presets/plan/`) | Open data from Boverket | Free to use and distribute; Boverket and Planbestämmelsekatalogen must be named as the source |
| Boverket's ÖP-katalogen, every version (embedded copy, `presets/plan/op-katalogen.json`) | CC0 1.0 (terms of use of the API service, point 5.3) | Free to use and distribute; Boverket and ÖP-katalogen are named as the source |
| Boverket's QGIS project for the comprehensive plan's database, database model 1.0 (embedded copy fetched 2026-12-24, `presets/plan/op-qgis-projekt.json`; in an exported plan map with the plan map's file name written in it) | Open data from Boverket | May be copied, distributed and reworked; Boverket and the GIS database according to the ÖP model are named as the source |
| Boverket's and SMHI's design winter temperatures (DVUT 1991–2020, embedded copy, `presets/energi/`) | Open data from Boverket | Free to use, distribute and adapt; Boverket and SMHI must be named as the source. The file also holds the geographic adjustment factors of BFS 2026:9, which has no copyright protection |
| Boverket's descriptions of the themes, groups and subgroups of a planbeskrivning, the annex to BFS 2020:8 (embedded copy, reworked into one tree, `presets/plan/planbeskrivning-teman.json`) | Open data from Boverket | May be copied, distributed and reworked; Boverket is named as the source |
| The waste codes of construction and demolition waste (chapter 17 and a selection from other chapters) and the treatments R 1–R 13 and D 1–D 15, the Swedish text from the Waste Ordinance (avfallsförordningen 2020:614) annexes 1–3 as worded in SFS 2026:1447 and the English and the German from Commission Decision 2000/532/EC, for batteries from Decision (EU) 2025/934, and from the annexes to Directive 2008/98/EC (`src/data/waste-codes.js`) | The Swedish text is statute text without copyright (section 9 of the Swedish Copyright Act); the English and the German © European Union, <https://eur-lex.europa.eu>, reused under Decision 2011/833/EU, the consolidated text (here of 1 June 2015) under CC BY 4.0; the footnotes' numbers are left out | Free to use and distribute; the source is named. Only the Swedish ordinance as promulgated and the Official Journal of the European Union are authentic. Which code the app proposes for a material, the selection from chapters other than 17 and what a treatment can lead to are Dataspatium's choice |
| SMHI's normal values 1991–2020 (monthly mean temperature and global radiation, embedded extract, `presets/energi/klimat.json`) | CC BY 4.0 | SMHI must be named as the source. The values are rounded and each place has been given the nearest station's values; the file states the change |
| Boverket's map of the national interests (the viewing service, WMS, at gis2.boverket.se; fetched on demand, not in the folder) | Boverket's page *Kartor riksintressen*, read 2027-01-01: may be shown in systems and applications of one's own, but not processed | Shown only on your action, as the service draws it and with Boverket as the source in the picture. It is not kept and does not go along in documents, packages, exports, prints or to an AI |
| Boverket's climate database (fetched on demand from api.boverket.se, not in the folder) | Open data under Boverket's terms of use (dnr 5913/2024, based on the Swedish API licence) | Free to use; Boverket and the climate database are to be named as the source, the trademark only in the source reference, and the data are used at your own risk |
| Tesseract and tesseract.js-core (reads text in pictures; fetched on demand, not in the folder), language data from tessdata_best | Apache-2.0 (Tesseract, tesseract.js-core, language data) | Fetched unchanged from jsDelivr, pinned to version and digest, and stored in the browser |
| laz-perf 0.0.7 (unpacks LAZ point clouds; fetched on demand, not in the folder; https://github.com/hobuinc/laz-perf) | Apache-2.0 | Fetched unchanged from jsDelivr, pinned to version and digest, and stored in the browser |
| plotly.js (fetched on demand for plotly charts), seaborn and plotly (Python wheels from PyPI, fetched on demand) | MIT (plotly.js, plotly), BSD-3-Clause (seaborn) | Fetched unchanged from jsDelivr and PyPI, pinned to version and digest, and kept in the browser |
| IfcOpenShell 0.9.1 (reads, checks and changes IFC models in Python; fetched on demand as WebAssembly wheels from IfcOpenShell's own index, not in the folder) with the OpenCASCADE kernel plus lark and isodate | LGPL-3.0 (IfcOpenShell; source at https://github.com/IfcOpenShell/IfcOpenShell), LGPL-2.1 with exception (OpenCASCADE), MIT (lark), BSD-3-Clause (isodate) | Fetched unchanged, pinned to version and checksum, and kept in the browser. IfcOpenShell runs as a stand-alone Python package in a worker and can be swapped for another version; the app's code does not link against it. When the browser compiles the schema modules, Dataspatium changes a copy in memory (since 2026-12-26): the local variables of the module's largest function become global variables of the module, so that compiling it does not take gigabytes. The behaviour is the same, the fetched files are not changed, and a build of your own works too: what is not recognised is compiled as it is. The change is made by `src/engines/python/wasm-locals.js` |
| ifc5d 0.9.0 (IfcOpenShell's quantity take-off, measures base quantities on the geometry; fetched only when a change computes quantities or changes a type, an opening or an element, as a pure Python wheel from PyPI, not in the folder) | LGPL-3.0-or-later (source at https://github.com/IfcOpenShell/IfcOpenShell/tree/v0.9.0/src/ifc5d) | Fetched unchanged, pinned to version and checksum, and kept in the browser. It runs as a separate Python package in a worker beside IfcOpenShell and can be replaced by another version; the app's code does not link against it |
| ifctester 0.9.0 (the IDS checker from IfcOpenShell; in the folder under `vendor/ifctester/` with the web app `ifctester/webapp` removed from the wheel by Dataspatium on 2026-11-06), with xmlschema 4.3.2 and elementpath 5.1.4 | LGPL-3.0 (ifctester; source at https://github.com/IfcOpenShell/IfcOpenShell/tree/v0.9.0/src/ifctester), MIT (xmlschema, elementpath) | ifctester is a modified LGPL work: the change (only the removal of the web app, RECORD rewritten) is stated here and in vendor/vendor.json, the licence texts come along and the source is the files in the wheel; the original's checksum is in vendor-src. Runs as a stand-alone Python package in a worker and can be swapped; the app's code does not link against it |
| buildingSMART's rules, ifc-gherkin-rules (a selection ported to the app's Python in `python/dataspatium.py`) | MIT, Copyright (c) buildingSMART International Ltd | Free to use and change; the copyright notice and the licence text stand by the code in the file |
| IFC Three-Way Merge 0.8.1, formerly IfcMerge (merge of IFC versions; `presets/ifc3way/ifc3way.js`, an unchanged copy of `src/ifc3way.js` from the repository marwiss/IFC-3Way-Merge at commit 54fc4296d8e818c2fb0f0a85f90195aaafd0cc9c (tag v0.8.1), SHA-256 5398400a91f866b88df55f922c1d630e84b73776aa1d4775dd05d2f3ce12a695) | PolyForm Strict 1.0.0, as Dataspatium's own code | Written by Dataspatium's own licensor, so no third-party code; the repository is licensed under AGPL-3.0-or-later, and its copyright holder lets Dataspatium use the copy under Dataspatium's own licence (IfcMerge's README), so the AGPL does not apply to the copy (see `presets/ifc3way/LICENSE`). No code of ifcmerge (GPLv3) is included; the method follows its whitepaper |
| ifc-model-ops 1.177.0 (the modelling core: change sets, topology and the guard of the STEP ids; `python/ifc-model-ops/ifc_model_ops.py`, an unchanged copy of `ifc_model_ops.py` from the repository marwiss/IFC-Model-Ops at commit 1e05818b4cf22f634a095d64efd7c087645d4902 (tagged v1.177.0), SHA-256 7bedb95c6fd7df4f54e41a73db71a5652bf32f54e8e716b055cb2b4cf633496a, with its conformance case `conformance/provhuset.json` and its catalogue `model-ops.json` 1.144.0 from the same commit; `src/ai/model-ops.js` is written from the catalogue) | PolyForm Strict 1.0.0, as Dataspatium's own code | Written by Dataspatium's own licensor, so no third-party code; the repository is licensed under AGPL-3.0-or-later with additional terms, and the copyright holder lets Dataspatium use the copy under Dataspatium's own licence (the repository's README), so the AGPL does not apply to the copy (see `python/ifc-model-ops/LICENSE`). The additional term on attribution applies to Dataspatium as well: see the paragraph below the table |

**ifc-model-ops.** Uses ifc-model-ops, <https://github.com/marwiss/IFC-Model-Ops>, licensed under AGPL-3.0-or-later. The app's modelling (the AI panel's change sets, the tools under Modellera and Python in Analyse) is carried out by the core from ifc-model-ops. The attribution stands here with its link, as the repository's additional terms require.

**IFC Three-Way Merge.** Uses IFC Three-Way Merge, <https://github.com/marwiss/IFC-3Way-Merge>, licensed under AGPL-3.0-or-later. The app merges versions of IFC files with it. The attribution stands here with its link, as the repository's additional terms require.

The card Basic requirements builds on the rules of BIM Alliance's guidance Praxi, given in the app's own words; no text, value list or template of Praxi is part of the app. The app's IDS files in `presets/ids/` are written by Dataspatium and fall under the app's licence.

Dataspatium's code does not link against R. R runs as a separate interpreter in a worker and exchanges R code, SQLite
files and images with the app through messages; that is the kind of co-distribution ("mere aggregation") the GPL
allows, and the R parts keep all their GPL rights for you as a user. Example data in `presets/` comes from open
sources and keeps its original licences (CC0 or CC BY according to each agency). The municipality and county
boundaries in `presets/geo/` are SCB's *Digitala gränser* under CC0 1.0, converted to longitude and latitude. The
Danish boundaries are DAGI 1:500 000 from Geodatastyrelsen (now Klimadatastyrelsen), free data that may be used and
shared with attribution; the Norwegian ones come from Kartverket's N1000 Kartdata and the Finnish ones from Statistics
Finland, both under CC BY 4.0 (attribution "© Kartverket" and "Tilastokeskus / Statistics Finland"). Sweden's land border in
`src/data/sweden-edge.js` is joined and simplified from the same two sources, on the same terms. See
`presets/geo/KALLA.md`.

The examples in `presets/exempeldata/` (Import: Example data) are SCB's statistics under CC0, Lomma municipality's open
data (Översiktsplan 2020 and the detailed plans in progress) under CC0 and buildingSMART's sample model
*Building-Architecture* from Sample-Test-Files under CC BY 4.0 with the attribution "© buildingSMART International Ltd.".
Dataspatium has adapted them: the comprehensive plan's layers placed in the categories of the ÖP catalogue, the detailed
plan's provisions drawn as an example in the real plan area, and the model georeferenced to a lot in the plan with the
person's name removed; the model's geometry is unchanged. The graph of neighbouring municipalities is computed from SCB's
boundaries. The sources, the changes and the checksums are in `presets/exempeldata/KALLA.md`. Data fetched from the open APIs is covered by each publisher's licence, which is shown
with the source in the app.

The sample models (Import: Sample models) are free IFC models in IFC4 and IFC4X3. Five come with the app in
`presets/exempeldata/`:

- KIT's *AC20-FZK-Haus*, unchanged. The Karlsruhe Institute of Technology publishes its examples "for unrestricted use" with
  the attribution "Institute for Automation and Applied Informatics (IAI) / Karlsruhe Institute of Technology (KIT)".
- Four parts of buildingSMART's *Simple-Scene* in IFC4X3_ADD2 (structure, ventilation, road and bridge) from Sample-Test-Files
  under CC BY 4.0, "(C) buildingSMART International Ltd.". Dataspatium has replaced the person in IfcPerson with a neutral
  user without a name and stated the change in the file header; everything else is unchanged.

The others do not come with the app. Your browser fetches them unchanged when you ask for them, after consent to Components,
from a fixed version (commit) on raw.githubusercontent.com or media.githubusercontent.com, and checks them against their
SHA-256 before use:

- Simple-Scene's other six parts (CC BY 4.0, "(C) buildingSMART International Ltd.").
- *Old Faithful Interchange* and *Chesapeake Bay Bridge-Tunnel* from buildingSMART Community Sample Test Files under MIT
  (Chesapeake: "Copyright (c) 2026 buildingSMART Community Projects"). Both are synthetic models; roads, land cover and
  geometry partly build on OpenStreetMap ("© OpenStreetMap contributors", ODbL) and for Old Faithful on USGS 3DEP and FHWA
  NBI. Old Faithful was neither produced nor approved by the National Park Service, although its file header names it.
- *Gymzaal Amersfoort* from the same repository under CC BY 4.0, "(C) buildingSMART International Ltd.".
- *IfcOpenHouse* under Apache-2.0.
- KIT's *AC20-Institute-Var-2* and *AC-20-Smiley-West*, with the same terms and attribution as FZK-Haus, from Dataspatium's
  unchanged mirror (the app cannot reach ifcwiki.org).
- Six models from *BIM4LCA* from the same mirror: "BIM4LCA BIM Files © 2024 by Nordic Innovation" under CC BY-SA 4.0
  (https://creativecommons.org/licenses/by-sa/4.0/), designed by Huvila Oy (architecture), Gravicon (structure) and Granlund
  (building services) with VTT leading the project. A model you adapt may only be shared under CC BY-SA 4.0, with a note of
  what was changed.

Each model shows its source, licence and attribution when it is offered, and the same goes in the dataset's description once
it is imported. The addresses, checksums and quotes from the terms are in `presets/exempeldata/KALLA.md`.

The orthophotos in the choice of background map are not shipped with the app: your browser fetches the images from the providers'
services when you choose them, after consent. All three are CC BY 4.0: GeoDanmark ortofoto forår from Klimadatastyrelsen (attribution
"GeoDanmark ortofoto forår © Klimadatastyrelsen"), Ortokuva from Maanmittauslaitos ("Ortokuva © Maanmittauslaitos") and Grunnkort –
Loftmynd from Náttúrufræðistofnun ("Grunnkort – Loftmynd © Náttúrufræðistofnun"). The attribution and the licence are shown in the
corner of the map and must go with a picture of the map that you use further. The presets are in `presets/geodata/orthophotos.json`;
see the app's help (F1).

Lantmäteriet's orthophotos (Sweden) are read from Lantmäteriet's files with your key and are not included in the app either. They are CC
BY 4.0 under Lantmäteriet's terms of use for high-value datasets, which ask for the product name, ©Lantmäteriet, that the information
has been processed and the licence; the corner of the map therefore shows "Ortofoto © Lantmäteriet (year), processed for the map (CC BY
4.0)".

The database bridge's drivers are not included in the app either. Whoever runs the Python bridge installs them when they are
needed (`pip install pymysql pg8000 oracledb pymongo`), and the bridge imports them only when they are there: PyMySQL (MIT),
pg8000 (BSD-3-Clause), python-oracledb (Apache-2.0 or UPL-1.0) and PyMongo (Apache-2.0, with its bson and dnspython, ISC, which it pulls in). The PowerShell bridge uses the ODBC drivers already installed on the
computer, under their own terms. See the app's help (F1).

## Classification systems

Dataspatium ships no classification system that needs a licence and preselects none. You can read in tables that you have the right to use yourself, and the
publisher's licence applies to them. The publisher, the address and the licence that you give are kept with the table.

## Dataregium and Dataspatium

[Dataregium OpenCDE server](https://github.com/marwiss/Dataregium) is a separate work under AGPL-3.0 and no part of Dataspatium. The same person holds the copyright of both works and on 2026-11-05 permitted two things between them: Dataregium reproduces Dataspatium's look (the design tokens in `src/ui/design/tokens.css` and the component styles are transcribed there under the AGPL, so that the two look like one product), and Dataspatium may use code and resources from Dataregium, for example test files, example texts and API descriptions. The licences of each work are otherwise unchanged; everything else they share (glossary, README structure, error codes, capabilities document) is recreated as facts in each repository.

## Contributions

The licence does not allow others to change the app's code or pass it on. Fault reports and suggestions are welcome as issues on GitHub, without
personal data. A change to the code is accepted only after agreement in an issue and when the contributor has given the licensor the right, in writing,
to use, change and license the contribution under any licence (a contributor licence agreement, CLA). API configurations, recipes, charts, scripts and
templates that you make with the app are your own works and are not covered by the app's licence.
