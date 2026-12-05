[Svenska](../../README.md) · [Dansk](../da/README.md) · [Norsk bokmål](../nb/README.md) · [Norsk nynorsk](../nn/README.md) · [Suomi](../fi/README.md) · [Íslenska](../is/README.md) · **English**

<img src="../../src/ui/design/icon-192.png" alt="" width="64" height="64" align="left">

# Dataspatium OpenCDE client

Dataspatium is a program for data, plans and building models that you open in your ordinary web browser. You bring in a table, a
map, a detailed plan, an IFC model or statistics from a public authority, process and check it, make charts and reports and share
the result. Everything happens on your own computer, with no installation, account or server, and the app asks before it uses the
internet. Against an OpenCDE server such as [Dataregium](https://github.com/marwiss/Dataregium) you share models, documents and
issues with a building project.

![Dataspatium in Process mode with a table of Swedish municipalities](../images/bearbeta.png)

## Download and get started

1. **Download.** Get the ZIP file under *Assets* in the [latest release](https://github.com/marwiss/Dataspatium/releases/latest).
2. **Unpack.** Right-click and choose *Extract all* (Windows) or double-click (macOS). The app does not work from inside the ZIP file.
3. **Open.** Double-click `index.html` and choose Edge, Chrome or Firefox if Windows asks. The first time you choose a language, and
   then the **Beginner's course** is offered, a walk through all modes with example data in about ten minutes.
4. **Bring in data.** In *Import* mode, drop a file on the surface, or choose *Example data* and click *Import*. A table first shows
   its rows and then its columns with *Next*.
5. **Carry on.** The modes at the top are the steps of the work: *Manage*, *Search*, *Process*, *Check*, *Analyse*, *Visualise*,
   *Export* and *Share*.

The datasets are stored in the browser on your computer. Make a backup regularly under *Manage > Workspace*; it is a ZIP file that
can be restored on the same or another computer. The app is also on the web, <https://marwiss.github.io/Dataspatium/>, where it can
be installed as an app of its own and then works without a network.

## What you need

- Edge or Chrome 120 or later, or Firefox 128 or later, on Windows, macOS or Linux. Safari is not supported.
- About 300 MB of disk and 4 GB of memory (8 GB for large models). No administrator rights.
- Internet only for what you choose yourself, after your consent: open APIs and maps, a server, GitHub, an AI service and parts
  fetched when needed (Python, IfcOpenShell and more R packages).

## What you can do

- **Import** files in more than fifty formats (tables, geodata, plans, models, point clouds, documents and pictures), statistics and
  geodata from open APIs in the Nordic countries and Europe, databases through a bridge on the computer, and data from a phone.
- **Manage** the datasets in folders and with tags, in the places the browser, a folder on the computer and an OpenCDE server.
- **Search** and list rows without code.
- **Process** tables, maps, plans, graphs, models, documents and pictures with buttons. Each step is kept in a recipe that can be
  undone and run again on new data.
- **Check** tables against rules, models against the IFC schema and IDS, clashes between building elements, differences between
  versions and plans against the regulations.
- **Analyse** with R, Python, SQL, regular expressions and notebooks, or with statistics forms that write the code for you.
- **Visualise** with charts, maps, dashboards and documents from templates (Word, PDF, HTML, PowerPoint, Markdown and LaTeX).
- **Export** files to the computer and **Share** packages, web pages, GitHub, the server and phones, always after a review of the
  personal data.

## Plans, buildings and the building process

- **Plans:** detailed and comprehensive plans following the Swedish National Board of Housing's specifications are read, drawn,
  edited, shown in 3D on the ground and exported; Nordic plans are read too.
- **Building models:** IFC in 3D with properties, quantities, sections and comparison between versions. You model with the mouse in
  a plan view per storey (walls, slabs, doors, windows and types), with code in Python or with AI, and the app writes native IFC.
  Each change is previewed and checked before you approve it.
- **The site and the permit:** the building is placed on the map and checked against the detailed plan while you model, and *Ready for a
  building permit* gathers the checks before an application.
- **The building site:** the control plan under the Planning and Building Act becomes control points in the model, and the phone
  reads the model from the server and makes issues with photos on site.
- **AI:** ask about the model, let the AI propose changes or build from a description, with your own key or a model on your own
  computer. The AI proposes; you approve.

## Against a server

Dataspatium is a client for buildingSMART's open OpenCDE APIs and works with any server that follows them:

| API | What the app does |
|---|---|
| Foundation API 1.0 | Sign-in with OAuth2 and PKCE, and what the server offers |
| BCF API 3.0 and 2.1 | Issues with comments and views in 3D |
| Documents API 1.0 | Documents and versions as datasets, and new versions back |

[Dataregium](https://github.com/marwiss/Dataregium) is the server built together with the app. Its extensions (information
containers following ISO 19650, change proposals for models, the IFC graph, geodata, control plans and administration) are shown only
when the server announces them. The server must allow CORS from the app's origin and have the app registered as a public client.

## Levels and releases

The app has three levels that build on each other: *Documents* (data, analysis, charts and documents), *BIM + GIS* (also maps, plans,
graphs, models and issues) and *Experimental* (also modelling, AI and the newest). A lower level hides features but keeps all data.
The releases are betas from one series, and Dataspatium and Dataregium are released on the same day; a client and a server of the
same level work together. The app tells you when there is a newer release.

## The handbook and help

Everything about how to use the app is in the handbook in the app, in seven languages and with search: press **?** at the top right
or **F1**. The beginner's course is there too, and **Ctrl+K** opens the command palette, which finds everything. Many dialogs have
a ? button of their own that leads to the right section.

## Security and personal data

- No calls to the network without your action and your consent per purpose. Starting the app never asks.
- Keys and passphrases are stored only encrypted, never in clear text.
- What you save stays in the browser until you export or share it. Everything that leaves the app is reviewed first, and personal
  data can be kept, pseudonymised or removed in the copy.
- The threat model and the controls are in the handbook under Security. Report a vulnerability as [SECURITY.md](../../SECURITY.md)
  says.

## Limitations

- The app must be opened from an unpacked folder or a web server.
- Web services that do not allow calls from browsers (CORS) are reached only through the bridge.
- Memory sets the limit: a couple of million rows per dataset, and very large models can be too heavy for the browser.
- From a folder, R and Python cannot be stopped in the middle of a calculation, only restarted.
- The full app is made for computers; on the phone there is Dataspatium Mobile, <https://marwiss.github.io/Dataspatium/m/>.

## Bugs and suggestions

Report bugs and wishes as *Issues* here on GitHub, with the browser, Dataspatium's version (under ?) and what you did, but without
personal data and secrets. How contributions are received is in [CONTRIBUTING.md](../../CONTRIBUTING.md).

## Development

- A static web app with no build step and no node.js, which runs from `file://` or from any static web server, for example
  `python -m http.server 8080 --bind 127.0.0.1`.
- Each dataset is an SQLite file (sql.js) in IndexedDB. R runs in WebR and Python in Pyodide, both in workers, and IFC is read with
  web-ifc and IfcOpenShell.
- All of the app's own code is classic scripts in the order in `src/boot.js`; third-party parts are fetched with
  `python tools/fetch_vendor.py` and `python tools/wrap_assets.py`.
- The tests run with `powershell -File tools/run-tests.ps1` or `tools/run-tests.sh` in headless Edge and Firefox and never go to the
  network.

## Licence

Dataspatium's own code, documentation and presets are licensed under [PolyForm Strict 1.0.0](../../LICENSE): free to use for
non-commercial purposes, also in public authorities and public institutions, but not to change or pass on without written
permission. The licensor is the author behind the GitHub account [marwiss](https://github.com/marwiss). The settings file
`dataspatium.config.js` has the 0BSD licence. The third-party parts in `vendor/` have their own licences, see
[THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md); R and the GPL-licensed R packages are distributed unchanged.
