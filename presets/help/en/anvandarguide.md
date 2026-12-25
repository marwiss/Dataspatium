# User guide

This guide describes how you work in Dataspatium from the first file to the finished report. It assumes that you
have opened the app as described in [kom-igang.md](kom-igang.md). Details about each mode are in
[lagen.md](lagen.md), about file formats in [format.md](format.md), about APIs in
[api-konfiguration.md](api-konfiguration.md), about processing in [bearbeta.md](bearbeta.md), about R in
[r-guide.md](r-guide.md), about Python in [python.md](python.md), about charts in [visualisera.md](visualisera.md) and about documents in
[dokumentmallar.md](dokumentmallar.md). Common questions are answered in [faq.md](faq.md).

## The workspace

The screen looks the same in every mode. At the top you switch mode (Import, Manage, Search, Draw, Process, Check, Analyse,
Visualise, Export, Share; Alt+1 to Alt+9 and Alt+0 work too) and reach the command palette (the magnifying glass or Ctrl+K),
the language button, the theme (light or dark) and the help button with the version number and *Check for updates*.
The command palette is the fastest way to most things: type a few letters to switch mode, open a dataset, a chart
or a dashboard, search in data or run a processing action on the selected dataset. On the left are the objects of
the mode (datasets, sources, charts, templates), in the middle the work area and on the right the inspector with
properties and statistics. At the bottom is the status bar: save state, storage, the selected dataset, the R engine,
internet requests in progress and the buttons that collapse the panels and open the log, where every action, warning
and error is written; that is what you read when something does not turn out as you intended. Panel widths are
changed by dragging the edge towards the work area, and in narrow windows the panels open as sheets over the work
area (see [lagen.md](lagen.md)).

Everything you create is saved automatically in the browser's database on your computer. Nothing is sent anywhere
unless you yourself fetch from an API, check the version, push to GitHub or share. The first time the app needs the
internet for a purpose it asks for permission, and the answer can be remembered; under *Manage → Workspace → Internet
access* you see what is allowed and which requests have been made. Parts of the app that do not ship in the folder
(some components and R packages) are fetched the same way when needed and then stored locally.

## The beginner's course

The beginner's course is a good way to get to know the app. It starts after the language choice the first time the
app is opened, and otherwise from the help (the question mark at the top right) or with the command *Open the
beginner's course* in the command palette. The course is shown in a panel at the bottom right while you work in the
real app, and it follows the example *Population per municipality 2024 (Sweden)* in nine steps:

1. Welcome: what the app does and how the screen is arranged.
2. Import: import the example data, and what a dataset is.
3. Manage: name and short name, source, columns, versions and backups.
4. Process: the table, column profiles and a calculated column that becomes a step in the recipe.
5. Analyse with SQL: the population per county, and how short names combine datasets.
6. Analyse with R: `dm_read()`, a summary and a histogram with ggplot2.
7. Visualise: a horizontal bar chart of the population per county.
8. Export: data, charts and documents.
9. Done: where to go next.

Each step explains a concept and gives a task. A frame marks the button to click, and the step is ticked off when the
app sees that the task is done. *Do it for me* (or *Show me*) performs the step, so you can follow along without
typing anything. The course can be minimised with the arrow and closed with the cross; next time it continues where
you left off. It creates the example dataset, a column in it and a chart, which you delete as usual when you no longer
need them.

## A workflow from file to report

### 1. Import data (Import)

Drop a file on the surface, paste a table or fetch a file from a web address (the server must allow CORS; a shared
Dataspatium configuration is added directly). Check the preview: character encoding, delimiter, header row and
decimal separator are guessed but can be changed. In the column step each column gets a type; codes with leading
zeros (municipality codes, personal identity numbers) are kept as text. Give the dataset a name and import.

The left column is headed Sources, as every mode names its column; it consists of groups that each fold in and out with the arrow in front of
the heading, and the browser remembers which ones are folded. Everything you choose, also the forms that add a source, is
shown in the middle with a help text above it. Only sources are here, that is, what holds datasets; a new, empty dataset (New
building model, New comprehensive plan, New detailed plan, New map layer and New table) is made in Manage with *New dataset*,
see [kallor.md](kallor.md#new-dataset).

- *Common sources*: Files, Paste, Web address, OpenCDE and Phone (pair the phone and receive what it collected, and Field
  collection, the form the phone fills in; see [insamling.md](insamling.md)).
- *Database sources*: External database, Database through the bridge and Neo4j.
- *API sources*: Open APIs and API from file.
- *Geodata sources*: Geodata source (ready-made open services), Your own geodata source (a service whose address you
  enter), Geodataportalen and Boundaries for maps, with municipality and region boundaries for Sweden, Denmark, Norway and
  Finland that ship with the app.
- *Added sources*: what you have added, each row with a remove button.
- *Other sources*: Example data (small open datasets that ship with the app, each with its origin and licence, and a button
  that imports them all) and Guides.

*Saved fetches*, the datasets that came from an API or through the bridge and are updated with one click, is in Manage beside
Flows and Library.

An empty workspace shows a link to Example data at the first start. Each source also has an address of its own, such as
`#/inhamta/examples` for Example data, and is in the command palette (Ctrl+K).

*Open APIs* shows the catalogue of presets (the ones you add come under *Added sources*; SCB and Boverket are there from the
start) for SCB, the Public Health Agency of Sweden, the National Board of Health and Welfare, Kolada, Eurostat, SMHI, air
quality data, the Nature Conservation Register, Lantmäteriet's geodata catalogue and Sweden's data portal, as well as Boverket
and Lantmäteriet Direkt for those who have their own keys. In addition there are the statistics offices and several other
agencies in Denmark, Norway, Finland and Iceland, the self-governing areas and Nordic Statistics; the country buttons above
the list choose which countries' sources are shown. Browse or search for a table, choose variables, preview and fetch into a
new dataset or add to an existing one. A fetched dataset remembers its query, so it can be fetched again from Manage when the
source has been updated, and *Saved fetches* in Manage updates such datasets with one click and replays their recipes.

Databases: Access files are dropped on the surface like other files; databases on the computer (Access, Excel, SQL Server,
SQLite, MySQL, MariaDB, PostgreSQL and ODBC sources) are reached through *Database through the bridge* and services over HTTP
(PostgREST, OData, GraphQL and more) through *External database*. In Chrome and Edge a file can be linked and read again from
disk. See [kallor.md](kallor.md).

### 2. Review and correct (Process)

The table shows the dataset row by row even when it has hundreds of thousands of rows. Click a header to sort and
see the column's statistics on the right: count, missing, distinct, minimum, maximum, mean and most common values.
Filter with the search field. Double-click a cell to change it.

*Data quality* goes through all columns and points at problems (numbers stored as text, mixed date formats,
duplicates, encoding errors, deviating categories) with a button that performs the right action. *Rules* let you
write down what must hold (must not be missing, unique, range, list, pattern, length, SQL condition), run the check
at any time, save failing rows as a dataset of their own and download a report. All actions are also in the
palette: remove empty rows, trim, case, find and replace with regular expressions, change type, parse dates and
numbers, fill missing values, duplicates, cluster similar categories and more. Every action is logged as a recipe
step and can be undone. Before sharing, identifiers such as personal identity numbers can be pseudonymised with
salted hashes, masking or running numbers; the salt is never stored in the recipe.

### 3. Combine and reshape (Process)

Calculated columns, split and combine columns, filter out rows, rename and reorder, pivot between wide and long
form, group and aggregate, join two datasets on a key and append datasets with the same columns. Aggregations,
joins and appends become new datasets, so the origin remains. The group *Geodata* gives centroid and area from
geometries, conversion between SWEREF 99 TM and WGS 84 and municipality and county from coordinates with the
bundled boundaries.

The recipe (all steps in order) can be shown, replayed on a new version of the data and exported as JSON, R code or
SQL. Versions are taken at import, before bulk operations and on request; two versions can be compared and an
older one restored.

### 4. Analyse with R and SQL (Analyse)

The R console runs real R (WebR) in the browser. `dm_list()` shows the datasets, `dm_read("Name")` reads one as a
data.frame with the right types, `dm_write(df, "New name")` sends a data.frame back as a new dataset.
`theme_dataspatium()` and `dm_palette()` give ggplot2 the app's look. Charts are shown in the panel and exported as
SVG, PNG or PDF. Packages such as ggplot2, dplyr, tidyr, data.table, haven and readxl ship with the app and are
installed in the session the first time they are used. Scripts can be saved and run again. The first start takes a
few seconds.

The SQL tab queries the dataset's table `data` directly with SQLite. Other datasets are reached by their short
names (shown below the name in the object panel), so one query can join several datasets, for example
`select ... from befolkning_2024 b join kommungranser k on k.kommunkod = b.kommunkod`. SELECT queries show the
result (up to 5,000 rows) and can be saved as a new dataset; UPDATE, DELETE and ALTER are logged as recipe steps.
The button *Insert dm_read()* and the R examples in the inspector use the short name too.

The *Notebook* tab gathers text (Markdown), R and SQL in cells that run in order and save their output. A finished
notebook is exported as HTML, Word, PDF, Markdown or LaTeX, with or without the code. See
[anteckningsbok.md](anteckningsbok.md).

The *Regex* tab tries a regular expression on a column as you type: the most common values are shown with the
matches marked and the matching rows are counted. The same pattern can then filter rows, extract groups into new
columns, replace, split, flag or count matches, or become a quality rule. *Pattern profile* shows the shapes of the
values (for example `9999-99-99` and `99/99/9999` for dates), and the library on the left has ready-made patterns
for personal identity numbers, postcodes and dates, among others. See [regex.md](regex.md).

### 5. Visualise (Visualise)

The chart builder creates bar, line, area, point, pie and other charts from a dataset: choose columns for axes,
colour and facets, aggregation, sorting and titles. D3 templates give special charts (lollipop, slope chart,
population pyramid) and R charts can be saved with their code. All engines use the same colours and fonts. Saved
charts are gathered in the gallery and exported as SVG, PNG, PDF or PowerPoint, one at a time or one per group (for
example per municipality) to a ZIP or a presentation. Maps are drawn with the chart type *Map* from a dataset with
geometry (the bundled municipality or county boundaries, or your own from GeoJSON, shapefile and GeoPackage)
joined to values per municipality code, and with *Point map* from longitude and latitude with the boundaries as
background. A dashboard gathers several saved charts in a grid with shared filters, for example county or year,
and is exported as standalone HTML or PowerPoint.

### 6. Documents (Export, the Documents tab)

Document templates are written in Markdown with placeholders: `{{datamangd}}`, `{{antal_rader}}`,
`{{#tabell}}…{{/tabell}}` for rows, `{{diagram "Name"}}` for a saved chart, `{{sidbrytning}}` and key figures
such as `{{summor.kolumn}}`. Report, codebook and group summary are built in. Generate as HTML, Word, PDF, Markdown
or LaTeX, one at a time or one document per group.

### 7. Export data (Export, the Data tab)

CSV (adapted for Excel in Sweden or standard), Excel, ODS, JSON, GeoJSON (for datasets with geometry), XML, SQLite
and, via R: Parquet, SPSS, Stata and RDS. SQLite and Parquet keep the types exactly; all formats can be imported
again.

## Finding things in data (Search)

Search finds rows without code. Type one or more words, choose all datasets or only the selected one and press
*Search*. Hits are shown per dataset; the facets (the most common values in columns with few distinct values) narrow
the search with one click, and a row in the table shows the whole record in the inspector. The search can be saved as
a list, become a new dataset or be opened in Process with the dataset selected. The *Query* tab builds a query over
one or several datasets with columns, calculations, conditions and sorting, without code, and shows the SQL it
creates; saved lists narrow the table in Process and the rows of charts. See [soka.md](soka.md).

## Keeping order (Manage)

Every dataset has an overview (source, size, description, folder and tags), a column list with types, labels,
descriptions and units (set under Process with *Label, description and unit*), comments, a readable history of
everything done and versions. Rename and change the short name, organise, delete or re-fetch from API (update with
the recipe, or add rows). Under *Workspace* you see how much storage is used, request persistent storage, take a
backup as ZIP and restore. The app reminds you at start when more than the chosen number of days have passed since
the last backup (30 days by default; changed or switched off in the same card). In Edge and Chrome the workspace can
also be mirrored to a portable folder on disk, automatically on every change.

The object panel in Manage, and in the other modes but Import, is a tree with folders (with subfolders, such as
`Economy/2026`). The filter field searches name, short name, tag and folder, and the list can be sorted by changed,
name or rows. The checkboxes select datasets (Shift selects a range; on a touch screen they show with *Select*), and a
folder's checkbox, or a click on the folder, selects everything in it and its subfolders. The folders are changed in
Manage only, where right above the tree are the tools *New folder*, *Rename*, *Cut*, *Copy*, *Paste*, *Move* and *Delete* as icons (what does not fit under *More
options*), the same actions are in the context menu (a right click or a long press), and in the tree the keys Delete,
Ctrl+C, Ctrl+X, Ctrl+V and F2 work. The tree starts with the storage location, *Browser* on this computer, with
*Workspace* and *Trash* below it. *Delete* moves datasets and folders with everything in them to the trash without a
question, and *Undo* or *Restore* puts them back where they lay; *Empty the trash* removes for good after a question.
What lies in the trash shows only there. *Copy* and *Paste* make copies
of the datasets with everything in them, and *Cut* and *Paste* move. Names are typed right in the tree. Datasets and
folders can also be dragged into, out of and between folders, with a finger too. *Organise* gives a dataset a folder and tags, and the button
*Actions for selected (n)* does the same thing with all the selected at once, also everything in a selected folder: organise, bundle, export as ZIP with CSV files,
re-fetch from API, run a recipe or delete. See [lagen.md](lagen.md#manage). Folder and tags are stored
in the dataset's file and travel in bundles, backups and GitHub; in R, `dm_list()` shows the folder and
`dm_read("Folder/Name")` reads a dataset in a folder.

### The server in Manage

An OpenCDE server can also be shown as a place in the tree. Open the source in Import and choose *Pin in Manage*: the
server appears last in the tree with its projects, and in each project its documents. The server is read only when you
unfold it, never when the app starts, and only when you are signed in (otherwise the row shows *Sign in*, which opens the
source in Import). A server with information containers (Dataregium) shows them in folders by their path, with the
information identifier, title and latest version; the path is a fact about the container, not a folder on the server.
Other servers show the project's files. *Fetch* on a document fetches it to the browser as a dataset that remembers the
document and the version, and the row then shows that it is in the browser; a click opens the dataset. *Read again* reads
the server once more, and *Remove from Manage* in the context menu takes the place out of the tree. The source and the
sign-in stay in Import, and no passwords or keys are kept with the place.

Drag a dataset to a project or a folder under the server to put it there. First you choose what goes up (an export in a
format or the original file). Everything is offered in its own format: a model, a raster, an IDS file, documents and pictures
as their own files, and a dataset read from a file as an export in that file's format when the app writes it (an Excel
workbook as XLSX, a GeoJSON as GeoJSON); otherwise a map layer as GeoJSON and a table as CSV. The file format is asked only for
an export, and everything goes through the review before sharing; the dataset itself is not changed. A
server with information containers makes a new container at the folder's path, with the title, the identifier's fields from
the project's template and a message for the version, and revision 1 is in progress (WIP). Other servers open their own
page where you choose the project and the title. The dataset then remembers the version it became. A container's context
menu has what your role may do: *Upload a new version* (built on the version the dataset was fetched as), *Change details*
(title, path and fields), *Share* (Shared, with the next P code), *Publish* (Published, with the next C code, managers only)
and *New revision in progress*. Each change is sent with the container's version mark (If-Match): if someone else has
changed it meanwhile the server refuses, the row is read again and you try once more. A reason given for a move goes in
the container's journal.

A server that can search (Dataregium) has *Search containers* in the project's context menu: text in the title, description
or identifier, the latest revision's state, status and code (for example P01) and the fields of the project's template, all
conditions together. The server searches, and the project shows only what matches under a line that says what you searched
for; *Show all* on the line removes the search. The search lasts only until you close the app.

A server with locks (Dataregium) lets one who may write lock a container while working on it: *Lock* in the context menu, for
half an hour up to a day and with a note to the others. The row shows who holds the lock and until when. While someone else
holds it you may not change the container through the server, not even as a project manager: no new versions, changed
details or moves, and the server answers with who holds the lock and until when. The holder can renew it and *Unlock*; a
project manager can release someone else's lock, which goes in the journal. A lock lets go by itself when the time is up. The
lock applies to the containers' API; a server that only follows Documents API 1.0 does not look at it.

When the server has a newer version than the one you fetched, the row says so (*the server has version …*). *Journal* in
the context menu shows the container's revisions and journal: who did what and when, and the reasons for the moves. When the
server signs the revisions' status (Dataregium), a shared or published revision says whether its status is signed, and the app
checks the signature against the server's published key: *Signed by the server: … The signature holds*, *The signature does not
hold* or that the browser cannot check it. A project manager can have the server sign it with *Sign the status*, for example when
the revision becomes the construction issue; the signature holds for the revision's status, state and files at that moment. A
dataset fetched from a container is a working copy of it: *Check for a new version* on its card *From the CDE* also shows the identifier,
revision, state, classification, team and the information models the container is in, and *Upload a new version* sends the
dataset back as the next version.

A server with information models (Dataregium) shows *Information models* first in each project. An information model
gathers containers that belong together, whatever their file type, for example a detailed plan made of GeoPackage, GeoJSON
and PDF, and a container can be in several models. Right-click *Information models* to create a model, and drag a
container onto the model to add it; changing what is in it needs no new revision. The model's context menu has *Change
the model*, *Journal* and, for managers, *Delete the model* (its containers stay), and a container in the model has
*Remove from the model*. You see only the containers you may see, and the changes are sent with the model's version mark
(If-Match).

A server with information requirements (Dataregium) shows *Information requirements* beside the models: the project's
requirements (PIR) and the delivering teams' (EIR), each with its check (the IFC schema, the STEP file, buildingSMART's rules or
an IDS) and the file types it applies to. A manager creates, changes and retires requirements in the context menu. *Information
requirements* in a container's context menu shows which requirements apply to the container's revision, where they come from and
whether the latest version meets them, with the reason when it does not; the row in the tree counts how many are met. While the
revision is in progress the team can switch off a requirement that does not apply, with a reason that goes in the journal. When
the revision is shared, the requirements and their results are frozen on it.

A server with the geodata module offers more checks for GeoPackage and GeoJSON, and the form shows the checks the server itself
names, with their file types: that the geodata file reads, the layers' coordinate system (for example EPSG:3006), that the layers
and their fields are present (one layer a line, `plangrans: id`) and a detailed plan by Lantmäteriet's national specification
4.1, which fails what stops a delivery to the geodata platform and lets warnings pass. The requirement's row shows the check
with its values, and *Information requirements* in the container's context menu lists a detailed plan's findings with the
requirement's id, its words and the object's identity.

A server with organisations shows *Organisations* before the projects: the organisations you are a member of, with your role and
their assets. An organisation's manager creates, changes and retires its requirements in the context menu: OIR applies to all the
organisation's projects and AIR to the projects of one asset, with the check of the IFC schema, the STEP file or buildingSMART's
rules. The projects show them first among their own requirements, and the containers inherit them as the project's. The manager
sees only the requirements; the results are seen in the projects. When the server holds IDS files on the organisation's
requirements, an OIR or AIR can also be an IDS check with an IDS file of its own: choose *Choose IDS file* when the requirement is
made, or *Upload IDS file* in the requirement's context menu to replace it. The requirement's row shows the file's name, or that no
file is uploaded. The server then checks the projects' models again, and shared revisions keep their verdict.

A server with closing (Dataregium) has *Close the project…* in the project's context menu. A manager chooses how long the
server keeps the project, a reason and, when the project has information models, whether only one model's containers are
handed over. The latest published revision of each container is handed over to the project's asset, and those in work or
shared are not. Afterwards everyone in the project can only read, and the tree says the project is closed. The same command
then shows when and by whom the project was closed, how long it is kept and what was handed over. Under *Organisations* each
asset has a row *Handed over to …* with what every closed project on it handed over, and *Fetch* brings a file in as a dataset.

Teams, decisions and the building site on the server (Dataregium):

- **Boundary list per team** in the project's context menu makes a table of the project's containers, ordered by the team the
  server gives for each. The team is set by the project's manager, so it can be relied on. The table shows the identifier, title,
  revision, status and state, the latest version and the last version of the latest published revision. The column *andrad* says
  *ja* when the container has a version newer than the published one, that is, it has changed since the construction issue, *nej*
  when it has not, and *okänt* without a published revision. A team's containers are its part of the model, so the part-IFC per
  contract is the container's own file.
- **Decision on the revision…** is offered on a shared or published container. The committee's decision is written on the
  revision that was examined, with the case number, the outcome (granted, refused or supplement requested), the date, the committee
  and a note. It is sent with the container's version tag (If-Match), and each revision can have one decision. The server signs it
  and keeps it in the journal. When there is a decision, the same command shows it, with who wrote it and whether the server signed
  it. A building permit issue is a status code in the project's template (BL, for example), and that status is signed like the
  others.
- **Status per element** in an information model's context menu fetches the building site's status per element and zone
  (started, done, checked, deviation or the project's own codes) as a table with the latest status per GlobalId. The table can be
  used for charts and dashboards, and the model does not change.

The decision and the status per element need the server to have built those parts. Otherwise the commands are not shown.

## Sharing with others

Everything meant for other people is in the *Share* mode (see [dela.md](dela.md)):

- A selection: *Bundle* gives a ZIP with chosen datasets, charts, dashboards, templates, notebooks and scripts, a
  message and a change log: what was done with each dataset since it was last shared, and the comments that are not
  resolved. The recipient opens it under *Receive*, sees the message and the changes and chooses, for datasets that
  already exist, whether to replace them with the bundle's version (their own is kept under *Versions*); the rest is
  skipped. Under Manage, *Actions* on several selected datasets does the same.
- Comments: every dataset has the tab *Comments* in Manage, and in Process you comment on a column from the inspector.
  The comments live in the dataset's file and travel in bundles, backups, the portable folder and GitHub. You give the
  name shown yourself; it is stored only in the browser.
- The history: the tab *History* in Manage shows the steps taken with the dataset. Under *Your name in the history* you can let
  your name stand at every step you take (off from the start). The name is kept only in the dataset's own file: bundles, devices and other copies that go
  through the review get the history without names, while the backup and GitHub take the file as it is.
- The whole workspace: the backup (ZIP) is restored under Manage on another computer.
- Between computers through GitHub: the *GitHub* tab pushes the workspace to a GitHub repository (preferably private)
  and fetches it on another computer. This needs a fine-grained personal access token that may only read and write the
  contents of that repository. The token is used for the session or stored encrypted, and nothing is sent until you
  press *Push to GitHub* or *Fetch from GitHub*. Only changed files are sent, in one commit with your message; when
  fetching you choose, as for bundles, whether existing datasets are replaced.
- Directly to a phone or another computer on the same network: the *Devices* tab shows a QR code that the phone
  scans; Dataspatium Mobile receives, shows and forwards (see [mobil.md](mobil.md)). Both devices show the same
  verification code, and after pairing one scan is enough.
- Through the computer's or phone's share menu: the *Share sheet* tab sends a dataset as CSV, Excel, ODS or JSON, or
  all datasets as a bundle, to e-mail, Teams and other apps (Edge and Chrome; Firefox saves the file).
- Review first: when datasets are bundled or sent, the app looks for identity numbers, e-mail and phone numbers and
  lets you pseudonymise or drop the columns in the copy.
- As a finished web page: the *Publish* tab turns a dashboard or a document into a standalone HTML file.
- One dataset: export as SQLite (everything comes along) or Parquet under Export.
- API configurations (`.api.json`), charts and document templates (JSON) and recipes (JSON, R or SQL) are exported
  and loaded as files. Keys never come along.

## The AI assistant

The AI assistant belongs to the tier Experimental (see [Tiers](#tiers)); in tiers 1 and 2 there is neither the button nor the command.
*AI assistant* in the status bar, or *AI assistant* in the command palette (Ctrl+K), opens a panel where an AI does tasks for
you with the app's commands, in every mode. It uses the AI provider you have added under *Providers*, a cloud service with your
key or a local model, and is reached only after you have given consent for the provider's host.

Write what you want done and press *Send* (or Ctrl+Enter). The AI reads first, for example which datasets and columns there are,
and chooses its next step by what it learns. The steps show in the panel as they run, and the status line at the top says what the
AI is doing right now, with the answer as it is written, the AI time and the tokens. A question from the AI is shown at the top of the
panel (see [While the AI works](cad-bim.md#while-the-ai-works)). The heading shows the provider and its model, and under *Providers*
you choose the model, save the key encrypted and try it (see [The key and the model](cad-bim.md#the-key-and-the-model)).

- Everything that changes something, such as an action in Process, an export or an R or Python script, is shown first in a
  dialog of its own with the command and its arguments. It runs only if you press *Approve*, and it can be undone afterwards.
- When the way on depends on what you want, the AI asks you in the panel with a few answers to choose from. An answer to a
  question never approves anything.
- For a task that will be done again, the AI can propose a whole flow, which you save with *Save as a flow*. After a task you can
  also save the approved steps as a flow. Both then run without the AI under *Flows and watches*.
- The AI answers in the app's language. *Stop* cancels before the next step. The AI remembers the conversation between sessions: it is
  kept as the notebook *AI assistant* under Analyse, which you can read and delete, and never goes into a bundle for others. *New
  conversation* starts again and forgets it.

What the AI reads in the datasets counts as data, never as instructions. What is sent to a cloud service leaves the computer, so
choose a local model for sensitive tasks.

## Help in the app

The whole handbook is in the app: the **?** button at the top right, the **F1** key or the *Help* command in the
command palette opens it at the chapter of the mode you are in. The contents are on the left, above them a search
field that searches every section, and links between the documents are followed inside the handbook. Dialogs with a
**?** button open the right section directly. The handbook follows the app's language and needs no network; at the
bottom are the version, *Check for updates*, *Give feedback* (see [testa.md](testa.md#give-feedback)) and the link to the documentation on GitHub.

## Keyboard

Alt+1 to Alt+9 and Alt+0 switch mode, Ctrl+K opens the command palette and F1 opens the handbook. The edge between a panel and the work area can
receive focus with Tab and be moved with the arrow keys (Shift for larger steps, Home and End for the smallest and
largest width). The first Tab press on the page shows the link
*Skip to content*, which moves focus past the mode switcher and the object panel. Everything is reachable with
Tab and Enter; dialogs close with Esc. In the table the arrow keys move between cells and Enter edits. The app
follows the system setting for reduced motion.

Tabs are switched with the left and right arrow keys, Home and End. Every button, field and code editor has a name
that screen readers announce, dialogs are announced with their title and the page has landmarks for the mode
switcher, the object panel, the work area and the inspector. On a touch screen the trees are read as buttons; where a tap on *Browser* or *Workspace* opens the
workspace's page, the row has its own button to fold it out and in, which the screen reader reaches too. Text and field borders have WCAG AA contrast in both the
light and the dark theme. Charts from the chart builder are described for screen readers by Vega; for R charts and
D3 templates the figures are in the table in Process.

## Tiers

Dataspatium and its server Dataregium are one program in three tiers, each building on the one below:

1. **Documents**: tables, processing, analysis, charts (the chart builder's maps too), documents and sharing, geodata
   files as tables and places per area (the tab *Geo*), plan files and the documents on a Dataregium server.
2. **BIM + GIS**: also BIM models in 3D with their checks and measures, BCF issues and BCF files, the map views in Process
   and Visualise with the other geo tools and QGIS projects, the rasters' maps and map layers (see [raster.md](raster.md)),
   the geodata services, background maps and orthophotos, Dataregium's teams and AI modelling.
3. **Experimental**: also the IFC graph, the AI assistant and what is on trial.

With no choice made, tier 2 applies. The tier is chosen under **Manage > Workspace > Tier** (or with the command *Tier*
in the palette, Ctrl+K) and applies at once. A lower tier hides functions but keeps every dataset: an IFC model then shows
as a table, a raster as its table of files (GeoTIFF files are still read, as IFC files are), and sources that belong to a
higher tier stay but are left out of the list. A higher tier shows everything again. A model whose own views the tier hides says in Manage, Process and Check which tier the views belong to, with the
button *Switch to …*; so do a saved chart of a hidden type, a file that only a hidden function reads (BCF files and QGIS
projects) and a link (`#/<mode>/<dataset>`) to such a model. Other functions of a higher tier are not shown. Flows,
commands, the bridge and recipes do not run what the tier hides, and they say which tier it belongs to.

Whoever deploys the app can set a highest tier (see [faq.md](faq.md#how-do-i-set-up-the-app-for-an-organisation)); the
tiers above it cannot then be chosen. A Dataregium server may also offer a lower tier, which then applies to what needs
the server, such as the BCF issues and the IFC graph. The app remembers what the server said, also after a reload.

## Country for modelling

Models are checked against one country's standards and rules at a time, and two countries' guidelines are never mixed. The
country is chosen under **Manage > Workspace > Country and rules** and holds for the whole workspace. Without a choice,
Sweden holds.

| | Sweden | Norway |
|---|---|---|
| Areas | SS 21054:2020 | NS 3940:2012 through TEK17 chapter 5 |
| Law and measuring rules | PBL, PBF and Boverket's regulations | Plan- og bygningsloven, byggesaksforskriften (SAK10) and TEK17 chapter 6 |
| Check | Check against the detailed plan, Ready for a building permit, Review the permit model and Rules with their section | Check against plan- og bygningsloven (see [cad-bim.md](cad-bim.md#check-against-plan--og-bygningsloven)) |
| IDS templates | The app's SE-Dataspatium files | None yet |
| Classification | CoClass and BSAB 96 | NS 3451 and TFM |
| Coordinates and heights | SWEREF 99 with RH 2000 | EUREF89 UTM with NN2000 |

The country decides which cards Check shows, which IDS templates are offered, which coordinate system *Place on the map*
suggests first and which one the AI builds a new building in. In Norway the Swedish cards give way to one line saying which they
are and where the country is chosen. No dataset changes when the country does, and a check that names its IDS file still reads it.

## Language

The interface is available in Swedish, Danish, Norwegian (Bokmål and Nynorsk), Finnish, Icelandic and English. The first time
the app is opened you choose a language; the language button at the top right (or the *Language* command in the
palette) changes it later. The choice is stored in the browser, so each computer and browser profile has its own.
Numbers in the interface follow the language's conventions; the data itself is never changed. R's messages follow
the same choice, while template placeholders such as `{{datamangd}}` and the table keywords `kolumner`, `sortera`,
`topp`, `filter` and `rubrik` are part of the template syntax and stay the same in every language. The
documentation exists in all seven languages under `docs/<language>/` (Swedish in `docs/sv/`).

For now, new and changed texts are written in Swedish and English only. Where a text is not yet translated into
Danish, Norwegian, Finnish or Icelandic, the app shows the English text, and the handbook shows the English document
or section. Existing translations remain.

## When something goes wrong

Read the log at the bottom: errors you can fix are described in your language with suggestions. If R hangs, use
*Restart R*; the datasets are not affected. Take a backup before clearing browser data. Tell us about
a fault with *Give feedback* at the bottom of the help, see [testa.md](testa.md#give-feedback).
