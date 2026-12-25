# The ten modes

Dataspatium is divided into ten modes that follow the flow of the work, in the spirit of statistics production's
collect, process, analyse and disseminate: Import, Manage, Search, Draw, Process, Check, Analyse, Visualise, Export, Share. All
modes share the same skeleton: the mode switcher at the top, the object panel on the left (headed with the mode's own title: Sources in Import, Datasets elsewhere), the work area in the
middle, the inspector on the right and the status bar at the bottom, with the log folded in above it. The panels
never change places. Alt+1 to Alt+9 and Alt+0 switch mode, in the order of the modes. An empty workspace opens in Import, a workspace with datasets in
Manage. The buttons at the top right open the command palette, change language, change theme (light, dark, follow
the system) and open the help.

**The status bar** shows the save state, how much storage the workspace uses, the selected dataset (name, rows and
columns; a click opens it in Manage), the state of the R engine (off, starting, ready, busy; a click starts it),
internet requests in progress (a click shows the log of requests), the buttons that collapse and expand the object
panel, the inspector and the log, and the number of lines in the log.

**Panel widths** are changed by dragging the edge between a panel and the work area; a double-click resets, and with
the keyboard the arrow keys move the edge (Shift for larger steps, Home and End for the smallest and largest width).
The widths are remembered. In narrower windows (below 1,100 px) the mode switcher shows only icons, with text on
the active mode, and the inspector opens as a sheet over the work area; below 760 px the object panel does the same.
A sheet closes with Esc or a click in the work area.

**Tooltips** appear for all buttons when the pointer rests on them or when they receive keyboard focus; on a touch
screen by holding a finger on the button.

The command palette (Ctrl+K or the magnifying glass at the top) reaches everything from one search field: switch
mode, open a dataset, a chart or a dashboard, run a processing action on the selected dataset, export, open the
workspace, search in data, create a bundle, copy a link to here, change theme or check for updates. Links have the
form `index.html#/<mode>/<short name>` (or a chart name in Visualise, a search text in Search) and work from a
folder too. Arrow up and down select, Enter runs
and Esc closes; the most recently run commands are at the top.

You change the height of the log panel by dragging its top edge, or with the arrow keys when the edge has focus. A double click resets the height, and the height is saved.

## Import

Here data comes in: files dropped on the surface, pasted text, web addresses and open APIs. File import goes in
steps: file, settings with preview, columns with types, done. Formats: CSV and other delimited text, fixed-width
text, Excel, ODS, JSON (including JSON-stat and GeoJSON), XML, SQLite, GeoPackage, shapefile and, via R, SPSS,
Stata, SAS, PX, Parquet, RDS and RData (see [format.md](format.md)); the R formats are imported in one step without
preview. The left column is headed Sources in its pane head, as in every mode. The groups fold in and out with the arrow in front of the heading, and the browser remembers how they were. Only sources are here: a source holds datasets, and a new, empty dataset is made in Manage with *New dataset*. *Common sources*: Files, Paste, Web address, OpenCDE and Phone. *Database sources*: External database, Database through the bridge and Neo4j. *API sources*: Open APIs and API from file. *Geodata sources*: Geodata source, Your own geodata source, Geodataportalen and Boundaries for maps. *Added sources*: what you have added, each row with a remove button; from the start SCB's and Boverket's open APIs are there. *Other sources*: Example data and Guides. Everything opens in the middle, also the forms that add a source, with the help text above them; the same form is shown as a dialog when it is opened from another mode or a card. Each source has an address of its own (`#/inhamta/<source>`, such as `#/inhamta/examples`) and a command in the palette. *Open APIs* shows the catalogue of presets for Statistics Sweden (browse the subject tree or search for a table), the
Public Health Agency of Sweden, the National Board of Health and Welfare, Kolada, Eurostat, SMHI, air quality data,
the nature conservation register, Lantmäteriet's geodata catalogue and Sweden's data portal, as well as Boverket and
Lantmäteriet Direkt for those who have keys, and in addition sources in Denmark, Norway, Finland, Iceland, Greenland,
the Faroe Islands and Åland and Nordic Statistics in the workspace, with country buttons and a search. *Add* moves a preset to Added sources and opens it; remove it there and it goes back to the catalogue and can be added again. Your own configurations are added with *API from file* and can be shared; a source of your own that is removed is deleted with its saved keys. *Saved fetches* in Manage lists the datasets
that came from an API and updates them with one click, one at a time or all. The first time the app needs to
contact the internet for a purpose (APIs, web addresses, GitHub, components) it asks for permission; the answer can
be remembered. See [api-konfiguration.md](api-konfiguration.md).

*Database through the bridge* opens the bridge view, which first says why the bridge is needed and what it is for (Access, Excel,
SQL Server, SQLite, MySQL, MariaDB, PostgreSQL and ODBC sources on the computer through a small local script); every database you connect appears under Added sources and opens the bridge view again with that database chosen. *External database* makes a source of an address and a key (PostgREST, OData, GraphQL,
CouchDB, ClickHouse, Elasticsearch, SPARQL, InfluxDB, Google Sheets and Airtable over HTTP); MySQL, MariaDB and PostgreSQL are reached through the bridge. OpenCDE and Neo4j have ways of their own. Access files are also
read directly as files, and in Chrome and Edge a file can be linked so that the dataset is read again from disk.
See [kallor.md](kallor.md).

QGIS projects (.qgs, .qgz) become map views: layer order, visibility and symbols come along, the layers are matched to datasets with the same file name and data files dropped with the project are imported first (see [kartor.md](kartor.md)).

*Geodata source* under Geodata sources lists ready-made open geodata services, and *Your own geodata source* beside it
makes a source of the address of another WFS, OGC API Features or ArcGIS service. The layers are fetched as GeoJSON and
open as maps, and the source *Geodataportalen (sök geodata)* searches the Swedish
national geodata catalogue and adds services with one click. Preset geodata sources exist for SCB, SGU, the Agency for
Marine and Water Management, the National Heritage Board, the Forest Agency, Kartverket, Statistics Finland and SYKE,
plus Lantmäteriet's geodata platform for those with a key. See [kallor.md](kallor.md#open-geodata).

Digital plans are imported as plans: a Swedish detailed plan per the national specification (GeoJSON) or
Lantmäteriet's reference objects, a comprehensive plan per the specification or Boverket's ÖP model (GeoPackage, the
choice *The whole comprehensive plan as a plan*). The file is recognised by its contents, the plan's facts are shown
and the plan opens as a plan map in Process with Boverket's colours (see [planer.md](planer.md)).

Graphs (networks of nodes and edges) are imported as graphs from GraphML, GEXF, JSON with nodes and edges or Cypher
scripts; the file is recognised by its contents, the graph's facts are shown and the graph opens as a graph view in
Process (see [grafer.md](grafer.md)). Two tables become a graph with *Make graph from tables* in Manage.

Building models in IFC and drawings in DXF become datasets of the kind model. The facts of the file are shown and the model
opens in 3D or as a drawing in Process (see [cad-bim.md](cad-bim.md)).

**Phone** in the list of sources gathers everything from the phone: the tab *Pair and receive* pairs the phone and receives
collected rows, photos and files directly over the local network, and the tab *Field collection* builds a form on a dataset's
columns and rules and sends it to the phone. The rows come back as a new version (see [insamling.md](insamling.md)).
*Boundaries for maps* under Geodata sources are municipality and region boundaries of the Nordic countries that ship with the
app, each with its origin and licence, and *Example data* under Other sources are small open datasets to try the app with (see
[kallor.md](kallor.md#example-data)).

All sources in the list look the same, with a mark for their type and a line under the name.

**The app first says what the file is**, for example a table with places, a graph or a building model, and shows it in its own form: a map, the pictures, a sketch of the graph, the drawing or the first page. If something is worth asking about, it asks: coordinates that seem to have changed places, which coordinate system they are in, and whether a list of links should be read as a graph. Nothing changes until you answer, and the map shows what the answer does.

**Several different files** are sorted by what they are: pictures become one collection, documents another, and every other file a dataset of its own. You see the list first and can leave something out. You can also drop one or several folders, and the app then reads every file in them, in the folders further down too; *Choose a folder* under *More options* does the same with the keyboard. A shapefile is read with its files beside it (`.dbf`, `.prj`, `.cpg`). A file that cannot be read does not stop the others. Under the area are the formats the app reads, grouped by what they are used for: building models and drawings, plans, geodata and maps, tables, databases, statistics, documents, images and graphs (see [format.md](format.md#files-and-folders-in-import)).

**Paste** takes any text and recognises the format as for a file without an extension: JSON, GeoJSON, XML, HTML, IFC, DXF, Markdown, CSV, TSV, SQL, LaTeX and more, which the view lists grouped in the same way. A table gets its delimiter chosen in the next step, and other text becomes a text document (see [format.md](format.md#pasted-text)).

**Guides.** Under Guides there are four short ways from a question to a result with real data: compare municipalities through Kolada, a population pyramid through Statistics Sweden, weather over a long time through SMHI and price development through the European Central Bank. A guide fetches, cleans and saves a chart. You get the table, the chart and the steps to build on. It fetches from the network only when you press *Run the guide*.

**Data packages.** A ZIP file with `datapackage.json` (Frictionless Data Package) is read with the types and titles from its schema, and each table becomes a dataset.

**Files from a CDE.** An OpenCDE source lists the project's models and documents, and *Fetch* makes a dataset of the file's own kind that remembers where it came from. See [kallor.md](kallor.md).

**BCF files.** A BCF file (bcf, bcfzip) becomes a table of issues, with comments and components beside it. See [format.md](format.md).

## Manage

The datasets' home. The object panel is a tree, and the same tree is in every mode but Import: datasets can live in
folders with subfolders (`Economy/2026`) and have tags; a filter field searches name, short name, tag and folder and
shows the matches with their folders, and the list can be sorted by changed, name or rows. Folders and datasets have the
same row height; a dataset has its short name and size on a second line (hidden in windows narrower than 760 px). The
arrow in front of a folder collapses and expands it, and the tree remembers which folders are collapsed. A click on a
dataset opens it.

**The storage location.** At the top of the tree stands where the workspace lies: *Browser*, with the line *on this
computer*, or the folder's name when the workspace is saved to a portable folder after every change. Below it are two
nodes: *Workspace* with the folders and the datasets, indented so that you see what lies where, and *Trash* with what
was deleted. The tree remembers whether the nodes are expanded or collapsed; the trash starts collapsed. The same
structure shows in every mode but Import, but it is changed in Manage only. In Manage a click on *Workspace* or
*Browser* opens the workspace's page. The data is stored in the browser's database on this computer and does not follow
you to another computer or another browser, except through a backup, a bundle or a portable folder.

**Sensitivity.** In the inspector a dataset can be marked by how sensitive the information is (ISO 19650-5): *Open*, *Internal*
or *Sensitive*; it starts as *Not assessed*. The mark is saved in the dataset's file, and the review before sharing names a
sensitive dataset on every way out and an internal one too when it is published to anyone (see
[dela.md](dela.md#review-before-sharing)).

**Places beyond the browser.** A dataset can also lie in a folder on the computer and be read and saved where it lies. Press the
folder button at *Browser* (or *Add a place: a folder on the computer* in its context menu). In Edge and Chrome you choose the
folder yourself; the browser remembers it but asks after a reload whether the app may use it again: then press the key at the
place (*Give access*). Where folder access is missing (Firefox) the bridge's folder is used: start the bridge with `--folder` and
the folder, connect it under Import › *Database via the bridge* and add the place; the page can never name a path, only file
names in that folder. The place stands in the tree beside *Browser* with a *Workspace* and a *Trash* of its own.

- Each dataset is a SQLite file in the folder, `<name>__<id>.dataspatium.sqlite`, the same file the app otherwise keeps in the
  browser, with the original files inside it. The folder can therefore be opened on another computer: add it as a place there,
  and its datasets are read in where they lie.
- *Move to …* and *Copy to …* in a dataset's context menu move or copy it between *Browser* and the place. What is moved out of a
  folder goes into the folder's trash. The versions stay in the browser.
- *Delete* moves the file to the folder's own trash, the subfolder `Papperskorg`, never to the browser's. Only what lies there is
  removed for good.
- *Forget the place* takes the place and its datasets out of the list; the files stay in the folder.
- The status line says where the chosen dataset lies. Nothing is fetched from the net, and no keys are written to the folder.

**The trash.** *Delete* moves datasets and whole folders with everything in them to the trash, without a question. The
data stays, marked with when it was deleted and where it lay. The log says what was moved, and *Undo* in the message
puts it all back in the same place. In the trash stands each deleted folder with what it held and each dataset deleted
on its own, the latest first, with where it lay and when. *Restore* (the button on the row, or the context menu) puts it
back where it lay, also when the folder no longer exists. *Delete permanently* in the context menu, or Delete, removes an
entry after a question. *Empty the trash* (the button on the row *Trash*, its context menu or the workspace's page)
removes everything after a question that says how much it concerns; it cannot be undone. You can also drag datasets and
folders to the trash.

What lies in the trash does not show in the modes' lists and choices, in search, SQL, R, maps and the like, only in the
trash. It is not counted in the workspace's size in the status bar, which shows the trash's size on its own. A backup
takes the trash along only if you switch on *Include the trash*, and then it goes back into the trash when the backup is
restored; in a bundle you choose datasets from the trash under *The trash* in the dialog. The portable folder has the
trash with it.

**Selecting.** The checkboxes stand in a column of their own right of the names, and the arrow at the far left opens and
closes a folder. The checkboxes select datasets. A folder's checkbox, or a click on the folder, selects everything in the
folder and its subfolders; a folder of which only a part is selected shows a dash in its box. Ctrl and a click select
one more row, and Shift and a click select all rows from the previous one. On a touch screen the checkboxes show only
after you tap *Select* at the top of the panel; a tap then selects instead of opening, and *Done* goes back.

**The tools right above the tree**: *New folder*, *Rename*, *Cut*, *Copy*, *Paste*, *Move* and *Delete*, as icons on
one line with the name in the tip. What does not fit in a narrow panel is under *More options* (the three dots). The
tools act on what is selected, or on the current dataset when nothing is selected, and they are on when they can be
used. The folders are changed in Manage only: the tools, the context menu, their keys and drag and drop are here alone.
In the other modes the tree shows the datasets and the folders with the filter, the sort order and checkboxes for the
mode's own actions.

- *Delete* on a folder moves the folder with everything in it, its subfolders too (empty or not) and their datasets, to
  the trash at once (see *The trash* above).
- *Copy* and then *Paste* make copies of the datasets with everything in them (rows, columns, files, details and
  history); a copy in the same folder is called *(copy)*, and a copied folder takes its subfolders along. *Cut* and then
  *Paste* move instead. What is cut is shown faded until it is pasted.
- *Paste* puts things in the selected folder, beside the selected datasets, and otherwise in the root; the button's tip
  says where. A folder pasted while it is itself selected lands beside itself.
- *Move* shows a list of folders right below the tools; choose one and click *Move here*.
- *New folder* and *Rename* take the name right in the tree: Enter saves and Esc cancels. A new folder stays, empty,
  until something is put in it.

**The context menu.** A right click on a row, or a long press on a touch screen, opens a menu with the same actions as
the tools. The menu acts on the row you pressed, or on everything selected when the row is one of them. With the
keyboard it opens with the menu key or Shift+F10.

**Drag and drop.** Datasets and folders can be dragged into a folder, out of it to another level or to the root (drop on
*Workspace*, or at the top of the panel on the filter field), with the same result as *Cut* and *Paste*. Dropped on
*Trash*, what you drag is deleted. Dropped on a dataset, what you drag
lands in its folder. The folder that receives it is outlined. A folder cannot be dragged into itself. With a finger:
hold the row until it is marked, then drag; near the top or bottom of the panel it scrolls. *Move to …* in the context
menu does the same without dragging.

**Keys in the tree** (as in other trees, following WAI-ARIA): arrow up and down move between the rows, Home and End to
the first and last, arrow right expands a folder and then goes into it, arrow left collapses it or goes to the folder
above, Enter opens, space selects, Shift+arrow up and down select while moving, Ctrl+A selects everything, `*` expands
the folders beside, and a letter jumps to the next name that starts with it. Delete moves to the trash (in the trash
Delete removes permanently, after a question), Ctrl+C copies, Ctrl+X
cuts, Ctrl+V pastes into the folder where the cursor is (or beside the dataset) and F2 renames, in Manage. Screen readers get the
tree as a tree with level, position and collapsed or expanded state; on touch screens, where screen readers read trees
unevenly, each row is a button that says whether it is expanded.

Large trees (thousands of rows) draw only the rows in view, so that scrolling is as quick with 20,000 rows.

The button *Actions for selected (n)* in Manage opens the batch actions for the selected: organise (folder and tags),
bundle, export as ZIP with CSV files, re-fetch from API, run a recipe and delete. A selected folder gives the actions
everything in it, in its subfolders too, and *Delete* there does the same as the tool: a folder selected as a whole is
moved to the trash with its subfolders. Folder and tags travel with the dataset in its file, in
bundles and in backups.

The filter field lies right under the panel's heading. Below the tree it says how many are selected and what is cut
or copied, so that no row moves when you select.

The overview of a dataset shows metadata, the column list, comments, a history of what has been done with the
dataset and versions, and here you rename and change the short name (the short name is used in SQL, R and chart
files), organise, delete and re-fetch from API. The workspace's page (a click on *Workspace* in the tree) says where
the workspace is stored and what that means, and shows how much storage is used (the trash on its own), persistent
storage, backup to ZIP (with the trash if you choose so) and restore, *Empty the trash*, in Edge and Chrome a portable
folder (the workspace is saved as ordinary files in
a folder you choose, automatically after every change if you like, and can be loaded on another computer),
*Internet access* (which purposes may contact the internet, the hosts Python code and plotly figures have an answer
for, each with a button that removes the answer, and the log of requests) and *Components* (parts of the
app and R packages that are fetched when needed, with size, source and buttons to fetch in advance or remove, and under
*More options* the IFC engine).
Bundles and GitHub have moved to the Share mode.

A document or image collection is shown with its number of documents and pages or pictures, with the document list or
the first thumbnails on the overview tab, and with the button *Read* or *Show pictures* that opens the reading view or
the gallery in Process (see [dokument.md](dokument.md)).

**Flows and watches** are in the object panel: saved chains that run with one click or at start, and sources that say when they have
new data (see [floden.md](floden.md)).

**What the app sees.** The overview shows what the dataset can also be used as: places on a map, a time series, regions that can be coloured, a network or running text. Each line says why, and you can switch off what is wrong or switch on what the app missed. The choice is saved in the dataset, and the modes follow it. Below it **Worth checking** lists what the kind of data needs: pages without text, pictures without a position, edges pointing at nodes that do not exist, elements without quantities or rows without a place.

**Selection.** The button *Use as selection* is in Search and in the views of Process. What you see then follows between the modes and shows in the status bar. In Process you show it through the list choice, in Export you choose whether only the selection goes along, and in bundles you can send only the selection. From the status bar you save it as a list, make it a dataset or clear it. If the rows of the dataset change the selection goes away, since it would no longer mean the same thing.

**Picture.** The overview shows a picture of the dataset: the first page, a map of its places, a sketch of the graph, the drawing, what the model is made of, or a line over time. A plain table has no picture.

**Several datasets.** When you have chosen several, *What they can do together* shows what is possible: one map when all have places, one table when all have the same columns, and one collection when all are pictures or all are documents. The chosen ones do not change. On export each gets its own form, for example pictures as a ZIP and graphs as GraphML.

**Versions** say what they hold in the dataset's own units, and the comparison shows which pictures, documents, nodes, edges or elements came and went.

**Code lists.** Columns that hold codes from a known list are shown on the overview: SNI, SSYK, NACE, ISCED, COFOG, NUTS, the Nordic equivalents, countries and municipalities. A click adds the names as value labels, and the values do not change. A short code only counts when the column's name agrees. The lists come with the app, and their sources and licences are in `presets/kodlistor/KALLA.md`.

**Description.** The Description tab holds what a data portal wants to know by DCAT-AP-SE: title, publisher, contact, theme, licence and period. The description follows the dataset, says what is missing and can be saved as RDF/XML or read from such a file. Nothing is sent from here.

**Provenance.** The Provenance tab shows where a dataset comes from and what it has become: the source, the datasets it was made from, the recipe and versions, and the datasets, charts, dashboards, documents, notebooks, lists, flows and shares that build on it. A click opens what you click on, and *Download as text* gives the same to put in a report.

**Library.** Under Library there are ready-made recipes, templates, scripts and notebooks, each with its licence. You see what something does before you add it. More libraries are fetched from an address, and *Save your own as a library file* makes a file of what you have made, to put in a GitHub repository or anywhere.

**From the CDE.** A dataset fetched from an OpenCDE server shows server, project and version, can ask for a newer version and open
the model's issues. *Publication* shows whether a version is published on the server, and a manager of the project can publish it
once after a confirmation; the archive with its checksum can then be fetched. For a model, *Bring in a building* opens a dialog
where the server brings a building of another model in as the next version: the report shows what comes along and which objects
both have, you choose A’s, B’s or both for what differs, a model with another schema or length unit is prepared first, and a
manager of the project starts the merge.

**Issues.** A table of issues from a CDE gets the card Issues: how they stand per status, the dashboard Issue status and the way to the model. See [cad-bim.md](cad-bim.md).

**Process guide.** A model has the card Process guide with a checklist for the process the model goes through: *Building permit
application* (georeference, try against the detailed plan or the place, Ready for a building permit, rules with their section, site
plan, plans and sections, application package), *Construction documents* (IDS, clash detection, rules with their section, approvals
per control area, comparison with the last issued revision and issue on the server) or *Control plan* (draw up, publish, to the phone,
built as permitted and summary before the final consultation) or, for the committee, *Review of a permit application* (receive the package, the
same checks, changed since the last submission and the decision). A step is marked *Done* when its check or action has run here and *To fix* when the check
did not pass; you can also tick a step yourself. *Open* goes to the mode and the card where the step is done, with the model chosen.
The guide adds no modes, and the marks are kept in this browser, not in the model.

## Search

Find and list without code. The *Search* tab searches all columns in one or all datasets; every word must occur on
the row, regardless of case. Hits are shown per dataset with counts, facets (the most common values in columns with
few distinct values, which narrow the search with one click) and a table where a row opens the whole record in the
inspector. A search can be saved as a list, become a new dataset or be opened in Process. The *Query* tab builds a
query over one or several datasets (columns, calculations, conditions, sorting) without code and shows the SQL it
creates; it can be opened in Analyse, saved as a list or become a dataset. The *Lists* tab collects saved searches
and queries per dataset and runs them again on today's data; lists also narrow the table in Process and the rows of
charts. See [soka.md](soka.md).

## Draw

Here you change the form of a building model, a drawing, a plan or a map layer. With no dataset chosen, the mode asks what you want to draw.
In a model the changes are gathered as steps in *Changes*, where you preview and approve them; only then is a new version written. See
[CAD and BIM](cad-bim.md), [plans](planer.md) and [maps](kartor.md). The contents of a table are changed in Process.

## Process

Everything you do with the table through buttons and dialogs: edit cells directly in the table, sort, filter and
see column statistics; actions for cleaning (search and replace with regular expressions, trim, case, encoding
repair, replace value, fill missing, duplicates, category cleaning), types (number, date, yes/no), structure
(calculated columns, split and combine, delete rows, pivot) and new datasets (group and aggregate, join, append).
The data quality profile points at what should be corrected, and quality rules (must not be missing, unique, range,
list, pattern, length, SQL condition) check the data on request with a report and the failing rows as a dataset of
their own. Everything is logged as a recipe that can be undone, replayed on another dataset and exported as R or
SQL code. Versions save snapshots to go back to. See [bearbeta.md](bearbeta.md).

**Document collections** (PDF, Word, OpenDocument, Markdown, text) open as a reading view: choose a document,
turn the pages, show the PDF page as an image, search the whole collection and download the original. **Image collections** open as a gallery with thumbnails, a filter, a sort order and the picture's EXIF details in the
inspector, where the description can be edited. The *Table* tab gives the ordinary table with every action in both
cases. See [dokument.md](dokument.md).

Datasets with geometry or coordinates open as a **map** to zoom and pan in; a click on a feature shows its attributes, a background map after consent, *Save as map view* for Visualise. The *Table* tab gives the table, and *Detach* lays it over the map (see [bearbeta.md](bearbeta.md#documents-images-and-maps) and see [kartor.md](kartor.md)).

A selection from Search is marked in the 3D model, and the camera turns to it.

**Reading text in pictures.** Pages in a scanned PDF and pictures in a gallery can be read with text recognition, which runs in the browser. See [dokument.md](dokument.md).

**Issues.** The model view shows the project's BCF issues from a CDE and marks the elements they point at. See [cad-bim.md](cad-bim.md).

**Writing issues.** The model view creates issues from the selection with the view as viewpoint, comments and changes status, and saves the project's issues as a BCF file. See [cad-bim.md](cad-bim.md).

## Check

Try data against requirements. A table is tried against simple rules: every column's type and number of empty values (missing or
only spaces) and the number of duplicate rows. A small table is checked as soon as it is chosen, a table with 10,000 rows or more
only when you press *Run the check*. The inspector shows the chosen finding with its share of the rows, and *Open in Process*
takes you there to correct it. An IFC model shows the card *Validate the model* and the panel *Compare versions* (see
[cad-bim.md](cad-bim.md)). A raster's table of files is checked as a table (see [raster.md](raster.md)). An IDS file (the kind IDS, see
[format.md](format.md#supported-file-formats)) shows its facts and the card *Check a model against the IDS file*: choose an IFC
model in the workspace and press *Check the model*, and the IDS check opens in Analyse for the model with the file chosen; the
result shows there and on the card *Validate the model* (see [cad-bim.md](cad-bim.md)). The card *Information need (LOIN)* shows the
file's need per specification in ISO 7817-1's three parts against what a model has achieved in its latest IDS check against the file:
the alphanumeric is the specification's requirements, counted in elements that meet them and do not, and the geometry (detail,
dimensionality, location, appearance and parametric behaviour) and the documentation you write under *Information need (LOIN)* on
each specification in the IDS file's view in Process and judge yourself, since IDS 1.0 has no place for them. The purpose and
milestone come from the file's facts. *Save as a table* makes a dataset of the need and what was achieved. The other kinds have their own checks, as cards with findings: a detailed plan against Planbestämmelsekatalogen and against how the plan is to be built up, a comprehensive plan against the themes of Boverket's regulations, map layers for valid geometries, a graph for edges and ids, documents for text and pictures for place and time. Choose a finding and the inspector shows its objects, and an object opens in its view in Process (see [planer.md](planer.md#check-the-plan), [kartor.md](kartor.md#check-map-layers), [grafer.md](grafer.md#check-the-graph) and [dokument.md](dokument.md#check-documents-and-pictures)). The AI panel's fourth mode, *Check*, tries the model against photos of
damage and saves the findings as a table (see [cad-bim.md](cad-bim.md)). Such a table of findings gets the card *Report and
maintenance plan*, whose buttons *Make a report* and *Make a maintenance plan* open the inspection report and the maintenance plan
under Export › Documents (see [dokumentmallar.md](dokumentmallar.md)).
The card *Topology* reads the model's walls with *Check the topology* (the app's Python starts the first time) and shows per storey how
many rooms the walls enclose, whether the storey is closed, wall ends left open and the external walls per compass direction.
The card *Duplicates between models* tries the model against other IFC models of the same building in the workspace: the same
GlobalId in several models, the same building part in two models and storeys of the same name at different elevations, with the
findings as a table, a mark in the model view and BCF issues (see [cad-bim.md](cad-bim.md)).
The card *Photo in the model* places a photo in the model: you tap where the photo was taken on the plan of the storey and show the
direction, the model is drawn from the same camera beside or over the photo, and the placement is saved as a BCF issue with the
photo (see [cad-bim.md](cad-bim.md)).
The card *Check against the detailed plan* checks the building against a detailed plan in the workspace: that it stands on kvartersmark
and not on prickmark or a public place, that its heights, roof pitch, building area, gross area and distance to the property boundary keep within the plan's limits. Each finding shows
the provision and the numbers, *Show in the detailed plan* opens the plan map at the area and *Show in 3D* shows the building on the plan in
3D (see [planer.md](planer.md#check-a-building-against-the-plan)). At the top stands the place's planning basis: detailed plan, area
regulations, no plan or unknown, with source and date. No plan in the workspace covering the place is unknown, not no plan, until you
have confirmed the municipality's word (see [planer.md](planer.md#the-planning-basis-of-the-place)).

## Analyse

Code and statistics. The tools come in a fixed order: R, Python, SQL, Regex and last the Notebook, which joins pieces from
the others. The Python console has pandas, matplotlib, seaborn and plotly and is fetched as a component the first time you start it (see
[python.md](python.md)). The R console has ggplot2, dplyr, tidyr and other packages,
saved scripts, charts with export to SVG, PNG and PDF, and `dm_read()`/`dm_write()` to move data between the app and
R (see [r-guide.md](r-guide.md)); packages that do not ship with the app are fetched from webR's package repository
when the code needs them, after you have given permission. The SQL console works against the selected dataset
(`data`), where other datasets are reached by their short names so that a query can join several datasets; queries
show results that can be saved as a new dataset, modifying statements are logged as recipe steps (see
[bearbeta.md](bearbeta.md)). The Regex tab tries regular expressions on a column with the matches highlighted and
uses them to filter, extract, replace, split, mark, count or create a quality rule, with a pattern profile and a
library of Nordic patterns (see [regex.md](regex.md)). The notebook mixes text (Markdown), R and SQL in cells that
run in order and become a report in HTML, Word, PDF, Markdown or LaTeX (see
[anteckningsbok.md](anteckningsbok.md)). Later: statistical models.

When a document collection is selected there is the tab **Text** (word frequency with stopwords, keywords in context,
co-occurrences and an overview per document), and when an image collection is selected the tab **Images** (overview
by type, camera, year or month and duplicates by image hash). Both come after Regex and before the Notebook, and
every result can be saved as a new dataset. See [dokument.md](dokument.md).

For datasets with geometry there is the tab **Geo** (after Regex): measures, points in areas, nearest, buffer, overlay, dissolve and simplification, with Turf in the browser; the results become datasets that open as maps.

Graphs get the tab **Cypher** right after SQL (a Cypher subset translated to SQL, with the SQL shown) and the tab
**Graph** after Regex (summary, degree, components, shortest path, subgraph, nodes and edges as tables).

The tab **Statistics** after Regex does common analyses with forms that write and show the code (see [statistik.md](statistik.md)).

Models and drawings get the tab **Quantities** after Regex (count, length, area and volume per type, storey and material, from
the file or measured on the geometry).

Analyse opens in the tool that fits the dataset: Text for documents, Pictures for image collections, Graph for graphs, Quantities for models, Plan for plans, SQL for rasters, Geo for tables with places and otherwise Statistics. When you choose a tab yourself you stay there. R starts only when you open the tab R.

**Code to start from.** In R, Python and SQL there is a list of code written for the chosen dataset: a graph's edges, a model's quantities, pictures per month, the sum per period or the places as points. The choice pastes the code where the cursor is. A new notebook starts the same way. In SQL the side tables are shown with their columns, and a click writes a question about the table.

**Trend.** Statistics has the tool *Trend*, which gives one value per period and a straight line through them and says how much the value changes per period. A dataset that is a time series opens there.

**Count per area.** Under Geo, *Points in areas* counts places per area, with the area and the number per square kilometre. The places can be pictures with positions, and the areas can be a plan, a table with shapes or the municipal and county boundaries that come with the app.

**Issues.** The tool Issues in the Quantities tab counts issues and elements per status, type, element type or storey. See [cad-bim.md](cad-bim.md).

## Visualise

Charts with three engines and one look: the chart builder (Vega-Lite) with bars, lines, areas, points, histograms,
heat maps, box plots, pies and maps (choropleth maps from GeoJSON or shapefile data); D3 templates for ranking, slope
charts and population pyramids; and R scripts with ggplot2. Saved charts can be exported as SVG, PNG, PDF and
PowerPoint, shared as viz files, shown in a gallery and created in batch per group. Dashboards gather saved charts
in a grid with shared filters and are exported as HTML or PowerPoint. See [visualisera.md](visualisera.md).

The chart kind **Map** is a map view with several layers from datasets with geometry or coordinates and the bundled boundaries, colour by category or class, labels, a saved view and a background map after consent; interactive in dashboards, presentations and published HTML, exported to SVG, PNG and PDF without the background map (see [kartor.md](kartor.md)).

**Issue status.** The dashboard Issue status is created from an issue table, and a model chart can carry colours by issue status. See [cad-bim.md](cad-bim.md).

## Export

Files to your own computer, in three tabs. **Data**: CSV (Excel-friendly or standard), Excel, ODS, JSON, XML,
SQLite and, via R, Parquet, SPSS, Stata and RDS. **Charts**: saved charts and dashboards (also all charts as one
PowerPoint) as SVG, PNG and PDF, singly or in batch per group to ZIP. **Documents**: reports, codebooks and
compilations from templates in Markdown with placeholders, as HTML, Word, PDF, Markdown or LaTeX, singly or in batch
per group (see [dokumentmallar.md](dokumentmallar.md)). What is meant for other people is in Share.

A dataset that is more than a table divides the formats into **The whole dataset** and **Only the table**, and says what does not go along. Documents can be had as original files or plain text, pictures as a ZIP and graphs as two CSV files.

**By the kind of dataset.** Tables with places can be saved as KML, GPX and GeoPackage, in degrees. In GPX, points become waypoints, and lines and the outlines of areas become tracks. Picture collections can become a contact sheet in PDF with pictures and names. A detailed plan can become a plan map to scale in PDF or SVG, with the plan provisions and the title block, and a comprehensive plan a map in PDF with a legend. A plan can also give the plan provisions in Word and the original file, if the plan came from a file. An IFC model can give its quantities in Excel, with sums per type and all values, and its geometry as glTF. With IfcOpenShell, which starts Python, the geometry becomes glTF with a node per element or OBJ with materials in a ZIP, both named by the element's GlobalId (see [cad-bim.md](cad-bim.md)). A DXF drawing can become a PDF. If you export several datasets in Manage, each gets its own form.

**Batch per storey or document.** Batch per group works with any column. A model is divided by the column `vaning`, and the picture of the model then shows only that storey. A document is divided by the column `dokument`.

**Other tools.** *Data package* gives a ZIP with CSV files and `datapackage.json`, which many tools can read. A graph's edges and a model's properties follow as tables of their own. *Quality declaration* gives a Word document in the form Statistics Sweden uses, filled in from the profile, rules, comments, changes and description, with places to write what only a person can say.

## Share

Give data to others. **Bundle**: a ZIP with chosen datasets, charts, dashboards, templates, notebooks and scripts, a
message and a change log, which the recipient opens under *Receive* and can replace their own versions with.
**GitHub**: the workspace as a folder in a repository, push and fetch, with an access token stored encrypted.
**Share sheet**: the computer's or phone's own share menu for a file or a bundle (e-mail, Teams, messaging apps).
**Publish**: dashboards and documents as standalone HTML files. **Devices**: direct transfer to phones and other computers on the same network with a QR code, a
verification code and pairing, and Dataspatium Mobile on the phone (see [mobil.md](mobil.md)). **Receive**:
bundles from a file or a web address, with sender and changes visible before anything is taken in. Datasets that
leave the app are reviewed for personal data first. See [dela.md](dela.md).

**To the CDE.** A dataset or its original file to a project on an OpenCDE server, through the Documents API or as a BCF document. See [dela.md](dela.md).

**Workspace bundle via the CDE.** The tab To the CDE sends a bundle as a document; the recipient receives it in the source's file list. See [dela.md](dela.md).
