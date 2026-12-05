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

## Digital plans

![A digital comprehensive plan in Process mode, with its areas on the map and the plan's layers beside it](../images/oversiktsplan.png)

- **Detailed plans** following the Swedish national specification 4.1 are fetched from Lantmäteriet's geodata platform, a
  municipality's WFS or a file, and shown as a plan map with Boverket's colours, designations and legend. The provisions are read
  against Boverket's catalogue of plan provisions.
- **A new detailed plan:** draw the plan boundary, the land-use areas and the property areas with snapping and exact measures,
  choose the provisions from the catalogue and export the plan as a delivery.
- **The plan in 3D:** each area becomes a volume up to the highest permitted height, on Lantmäteriet's elevation model and with an
  orthophoto or background map on the ground. Other datasets can be laid on the ground, and areas are selected with a rectangle.
- **Comprehensive plans** following Boverket's model: GeoPackage, plan description and metadata are kept together as one plan.
  Choose a position and its areas are marked; click an area and the positions that apply there are shown. A new comprehensive plan
  can be built with AI from a description.
- **Check** the plan against the specification's requirements and the catalogue, in the app and on the server, and open it in
  QGIS with the app's styles. Plans from the other Nordic countries are read too.

![A detailed plan as a plan map with Boverket's colours and labels](../images/detaljplan.png)

## Building models and BIM

![An IFC model in 3D in Process mode, with the inspector and the modelling tools](../images/byggnadsmodell.png)

- **See and understand:** IFC2X3, IFC4 and IFC4X3 in 3D with storeys, properties, quantities, classification, sections, a view
  cube and walking through the building, and filters by system, responsible party and status. DXF drawings are read too.
- **Model:** walls, slabs, doors, windows and types with layers are drawn in a plan view per storey, with snapping, exact measures
  and undo step by step. The inspector changes properties, materials and classification. The same operations are there in Python
  (`dm_changeset`) and for the AI. Each change is previewed, checked and approved by you, and the app writes native IFC with
  IfcOpenShell.
- **Check:** against the IFC schema, IDS and buildingSMART's rules, clashes between building elements and differences between
  versions.
- **The site and the permit:** place the building on the map, check it against the detailed plan while you model (placement,
  height and building area) and gather the basis with *Ready for a building permit*.
- **The whole building process:** climate declaration and material inventory from the model, the control plan under the Swedish
  Planning and Building Act as control points in the model, and the phone on the building site. The model can be opened in
  FreeCAD or Bonsai and merged back.
- **AI:** ask about the model, let the AI propose changes or build from a description, with your own key or a model on your own
  computer. The AI proposes; you approve.

## Dataregium and OpenCDE

[Dataregium](https://github.com/marwiss/Dataregium) is the server where a building project gathers its models, documents and issues,
and it is built together with the app. With it:

- the project's information containers following ISO 19650 are shown in *Manage*, with id, status, revision and state. You fetch a
  version, work in the app's copy and send back a new version or a change proposal that the server merges;
- you point out problems in 3D as issues, and the phone makes issues with photos on the building site;
- models and plans are checked against the project's information requirements, and control plans are signed on the server;
- you query the server's IFC graph, fetch the project's geodata and close the project with a handover to operation.

The app follows buildingSMART's open OpenCDE APIs and works with any server that does:

| API | What the app does |
|---|---|
| Foundation API 1.0 | Sign-in with OAuth2 and PKCE, and what the server offers |
| BCF API 3.0 and 2.1 | Issues with comments and views in 3D |
| Documents API 1.0 | Documents and versions as datasets, and new versions back |

Dataregium's extensions are shown only when the server announces them. The server must allow CORS from the app's origin and have the
app registered as a public client.

## Levels and releases

The app has three levels that build on each other: *Documents* (data, analysis, charts and documents), *BIM + GIS* (also maps, plans,
graphs, models and issues) and *Experimental* (also modelling, AI and the newest). A lower level hides features but keeps all data.
The releases are betas from one series, and Dataspatium and Dataregium are released on the same day; a client and a server of the
same level work together. The app tells you when there is a newer release.

## Help, bugs and suggestions

Everything about how to use the app is in the handbook in the app, in seven languages and with search: press **?** at the top right
or **F1**. The beginner's course is there too, and **Ctrl+K** opens the command palette, which finds everything. Many dialogs have
a ? button of their own that leads to the right section.

Report bugs and wishes as *Issues* here on GitHub, with the browser, Dataspatium's version (under ?) and what you did, but without
personal data and secrets. How contributions are received is in [CONTRIBUTING.md](../../CONTRIBUTING.md).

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
