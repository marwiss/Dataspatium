# Plans: digital detailed plans and comprehensive plans

Dataspatium opens digital plans as plans: a Swedish detailed development plan (detaljplan) is drawn as a plan map
with Boverket's colours and designations, its provisions are listed and looked up in Boverket's catalogue of plan
provisions (Planbestämmelsekatalogen), and a comprehensive plan (översiktsplan) is shown theme by theme. The plan is
a dataset of kind *plan*: one plan object per row (the plan area and every provision or content object) with
geometry in WGS 84, the plan's facts in the metadata and the original file kept in the dataset. The table is always
one click away.

## Formats read

| Format | Recognised by | Contents |
|---|---|---|
| National specification Detaljplan (Lantmäteriet, version 4.1) | GeoJSON with `feature:mediatyp application/vnd.lm.detaljplan.v4+json` or `feature:typ` (detaljplan, användningsbestämmelse, egenskapsbestämmelse, administrativ bestämmelse; also written without å, ä and ö) | Plan area, provisions with catalogue reference, formulation, values and motive, geometries as areas, lines, points and bodies (with height in RH 2000), decision information (started, adopted, legal force, implementation period, case number) and the plan description's name |
| Reference objects from the national geodata platform | STAC items with `properties.detaljplan` and `properties.planbestammelse` (the answer of Lantmäteriet's detailed-plan API) | The plan's facts, the provisions' formulation, catalogue reference, category and value |
| National specification Översiktsplan (Lantmäteriet, version 2.0, test version 5 of 2026-10-23) | GeoJSON with `feature:mediatyp application/vnd.lm.oversiktsplan.v2+json` or `feature:typ` oversiktsplan, innehallOP, beslutOP | The plan's facts and decision (taken, legal force), content objects with content type, theme by the ÖP catalogue's category, name, specification, plan event, level of connection and links, also content described only in text |
| Boverket's ÖP model (GeoPackage, database model 0.4) | Tables `innehall_op_<theme>_<geometry type>` and `oversiktsplan` | Every content layer as one plan with a theme per layer, the plan's decision (`beslut_op`), planning data and documents, links between content and the text document's sections (bookmarks), also to the whole plan; with the text document, see [A digital comprehensive plan in several files](#a-digital-comprehensive-plan-in-several-files) |
| Detailed development plan in GeoPackage | The tables `detaljplan`, `bestammelse` and `anvandning_yta`, `egenskap_yta`, `egenskap_linje`, `egenskap_punkt` with the national specification's field names | The plan as the planning tool saves it: plan area, areas, lines and points with their provisions, designations, colours, motives and heights, decision information and documents; areas without a provision yet are shown as drawn |

Coordinates in SWEREF 99 TM and the local SWEREF 99 zones (EPSG:3006–3018, read from `koordinatsystemPlan`) as well
as Web Mercator are converted to WGS 84. A GeoJSON file is recognised by its contents, not its extension: drop it in
Acquire and the plan's facts appear with the button *Import*. A GeoPackage in the ÖP model gets the choice *The
whole comprehensive plan as a plan*; switched off, one table at a time is imported as before. A detailed development plan in GeoPackage gets the choice *The whole plan as a plan*. The coordinate system of a GeoPackage is read from the file, also when it is given only by name (for example *SWEREF99 15 00*).

When an answer from an API or a geodata source is one plan the app reads, *Save as detailed development plan* or *Save as
comprehensive plan* is the default, and *Save as table* saves the answer as an ordinary dataset instead; the plan button's
tip names the format the answer was recognised as. Reference objects from Lantmäteriet's geodata platform (the source
*Lantmäteriet geodataplattformen: detaljplaner*, with a key anyone can get, see [Whole detailed plans from a geodata source](#whole-detailed-plans-from-a-geodata-source)), a lokalplan layer from
Plandata.dk and a deiliskipulag from Skipulagsstofnun are saved as detailed development plans; Plandata.dk's
kommuneplanrammer and an aðalskipulag as comprehensive plans.

An answer with parts of several plans, such as a municipality's layer *NGP_Detaljplan_yta* with the areas of all its
detailed plans, is no plan but a map of the plans. It is saved with *Save as dataset* and opens as a map, and a line above
the buttons says how many plans the answer holds; a whole plan from the layers is fetched in the mode *Whole detailed plans*, see below. Swedish comprehensive plans are not yet fetched from any API; they are
read from files (GeoPackage in Boverket's ÖP model, or GeoJSON).

## Whole detailed plans from a geodata source

A detailed plan in Lantmäteriet's NGP form lies in several layers: one with the plans' areas (a row per plan) and one per
kind of provision. A geodata source with those layers, and the source *Lantmäteriet geodataplattformen: detaljplaner*,
therefore has two modes at the top of the workspace, **Layers** and **Whole detailed plans**, so that you need not choose
the layers yourself:

1. Choose **Whole detailed plans** and type at least two characters of the plan's name or designation in the search box,
   for example *Prästbordet* or *22-HAV-1125*. The list below the box shows the hits as you type: designation, name, status
   and date (in force, else started). The search is sent when you pause briefly, and a new key stops the search before it,
   so the service does not get one request per key. Enter searches at once, without text for the first plans; on the
   geodata platform you can also choose a municipality beside the box; the municipalities are listed by name in alphabetical order.
2. Choose a plan in the list (the arrow keys and Enter work too). The plan's facts appear in **Properties** on the right:
   designation, name, status, date and municipality. In a narrow window Properties opens as a sheet.
3. **Fetch the whole plan** fetches the plan area and every provision and keeps them as a detailed plan with Boverket's
   colours and designations, and *Open in Process* shows the plan map. Progress is shown layer by layer, and **Cancel**
   stops the fetch without saving anything.

**A municipality's WFS.** The mode is there when the service has the layer `NGP_Detaljplan_yta` and one or more
`NGP_…bestammelse…` layers (use, property and administrative provisions), in any workspace (`RIGES:NGP_Detaljplan_yta`).
The plan is fetched from the plan layer and each provision layer with a filter on the plan's identity
(`detaljplan.objektidentitet`): with `CQL_FILTER` on GeoServer and otherwise with an FES 2.0 filter. When the service refuses
one, the other is tried, and when it takes neither the app says so. A layer that lacks the field is skipped and named in
the card. In the search å, ä and ö match any character, since GeoServer can otherwise miss plans with those letters. The
ready source *Sundsvall and neighbouring municipalities: detailed plans in NGP form (WFS)* (Sundsvall's GeoServer, the
workspace RIGES) has about 2,100 plans for Sundsvall, Örnsköldsvik, Härnösand, Timrå, Ånge, Kramfors and Sollefteå and needs
no key.

**Lantmäteriet's geodata platform.** The source *Lantmäteriet geodataplattformen: detaljplaner* searches with `POST /search`
among every municipality's plans or in the municipality you choose, with the answer in WGS 84. When the plan has its file
according to the national specification (Detaljplan 4.1), that file is fetched and kept as the plan's original; otherwise,
or when the file cannot be read, the plan's reference objects are fetched page by page. The key goes only to Lantmäteriet's
own server, never to a file on another host.

**Comprehensive plans from the geodata platform.** Under *Geodata source*, *Översiktsplaner (geodataplattformen)* adds
Lantmäteriet's search for comprehensive plans (version 2, in WGS 84) as a source of its own with the same login and keys as the
detailed plans. The municipalities' collections become layers, and a layer is fetched as a map. The specification for comprehensive
plans is still a test (Test 5), and on 2026-11-28 search version 2 could not be subscribed to in the production API portal (only
GeodatakatalogSökning v1); if it is in the portal's list, subscribe to it too. The verification environment (api-ver.lantmateriet.se, its own portal and keys)
may have test plans when production has none.

**A key to the geodata platform.** Anyone can become a consumer free of charge: a private person, company, association,
municipality or authority. Create an account in Geotorget, apply under *Nationella geodataplattformen* to become a consumer
and accept the terms (for an organisation the account takes about two working days). Then sign in to the API portal
(apimanager.lantmateriet.se) with the same login (an organisation with its system account) and:

1. Choose *Applications* and *ADD NEW APPLICATION*, name the application (for example *Dataspatium*), choose the quota
   *Unlimited* and save.
2. Choose *Subscriptions* and *SUBSCRIBE APIS*, and subscribe to *GeodatakatalogSökning* (the search) and
   *GeodatakatalogNedladdning* (the plan's file).
3. Choose *Application Keys* and *GENERATE KEYS*. *Consumer Key* and *Consumer Secret* are at the top of the page (the eye
   icon shows the secret).

Give the Consumer Key and Consumer Secret in the source's key fields; they are kept like other keys, in the session or
encrypted with a passphrase. The app gets a token from the API portal's token URL (`apimanager.lantmateriet.se/oauth2/token`)
and searches with it in GeodatakatalogSökning; the plan's file is fetched through GeodatakatalogNedladdning, which redirects
to the file. Lantmäteriet recommends
OAuth 2.0; a private person can also use Basic with the Geotorget login, but the source uses OAuth 2.0. The data are CC0.
See Lantmäteriet's pages (in Swedish) [Bli konsument som privatperson](https://www.lantmateriet.se/sv/nationella-geodataplattformen/konsument/bli-konsument-som-privatperson/) and
[Bli konsument som organisation](https://www.lantmateriet.se/sv/nationella-geodataplattformen/konsument/bli-konsument-som-organisation/).

**A file with several plans.** Lantmäteriet's reference objects for several plans in one file, such as a municipality's plan
areas, are no plan but a map of the plans. The file is imported as a map, and the preview says how many plans it holds; a
file of one plan is imported as a detailed plan.

## The plan map in Process

A plan opens as a plan map, drawn as a paper plan map after Boverket's general advice BFS 2020:6. Uses are filled with Boverket's
colours (housing yellow, centre brown, industry blue-grey, street light grey, park light green, water blue and so on; the shades come
from the free QGIS style *Detaljplaner (Bfs 2020:6)*, and the uses of comprehensive plans take the same shades where they match).
Prickmark, korsmark and ringmark are drawn as patterns. The boundary lines have the line types BFS 2020:6 gives: plan area boundary,
use boundary, property boundary and secondary property boundary, and a line of its own where a property boundary and a secondary
property boundary coincide. A lower boundary is not drawn where a higher one lies, so a use boundary hides the property boundary
under it and the plan area boundary hides both. Lines with symbols, such as *No exit allowed* and *A fence is required*, are drawn
with their circles.

In the dark theme the plan map and its legend are turned over: black ink becomes white on a black ground, and every colour becomes
dark in its own hue, so that light green becomes dark green and light yellow dark yellow. The OpenStreetMap background map is
darkened the same way, while orthophotos and WMS maps are shown as they are. This is the plan view in Process. A saved map in
Visualise, the exports as SVG, PNG and PDF, published pages and the QGIS styles always have the paper's light colours.

The designations stand as on a paper plan map. The use stands large in the middle of the area, with the property designations in rows
under it and the height in a rhombus. Indices are written below the line (e₁, GATA₁). A detailed plan is legally binding, so either
every designation in view is shown or none. The app first tries to place each designation inside its area. If it does not fit, it is
moved a short way out with a leader line to the area, and a little overlap is tolerated as long as the text can be read. A
designation outside its area stands in a box, and the leader line ends in a dot inside the area, as on a paper plan map; so u₁ by a
narrow land reservation is read as pointing at the reservation, not as holding in the area it stands on. The box is put where it covers no other designation and its line crosses none, if there is room within reach; only otherwise is a little overlap tolerated. The same goes for the
sheet as PDF and SVG. If any
designation does not fit, none is shown, and the map says *Zoom in to see the plan's designations*. A provision that holds in the
whole plan area has no designation on the map. A comprehensive plan's labels show one by one where they fit. The designations
keep their size on the screen when you zoom; **A−** and **A+** in the bar under the map (the keys < and >) make them a step smaller
or larger, and the size then holds in every plan map in the browser. Larger designations fit only when you zoom in further. The
designations show even when the map is zoomed out a little and they overlap somewhat; if it gets too crowded, make them smaller
with **A−**. When the map is zoomed out too far they are still hidden.

At the top of the work area stand the tabs *2D*, *3D* and *Table* for a detailed plan (see [The plan in 3D](#the-plan-in-3d)), and
*Plan* and *Table* for a comprehensive plan. Beside them stand the plan's name with its kind and status, and the buttons:

- *Save as map view*, for Visualise, dashboards and Publish;
- *Plan provisions*, which opens the plan's provisions in the inspector;
- *Draw*, which opens the plan in the mode Draw (see [Edit the plan](#edit-the-plan));
- *Export*, with *Export as detailed plan* or *Export as a delivery* and *Plan provisions as Markdown*;
- *Ask AI*, for a comprehensive plan.

The map fills the area under the bar without margins. It has the zoom buttons with *Fit to all layers* beside them, a scale and a
north arrow. Turn the map with Alt, Shift and drag (or two fingers), and the north arrow follows. A press on the north arrow turns
north up again.

A detailed plan saved as a map view is drawn with the plan view's own layers, symbols and designations outside Process too. In
Visualise it is shown in the same map as here, with the map view's background map. The export, the thumbnail, the documents and
the published pages draw the plan as a picture with a scale bar and a north arrow, and with the provisions to the right of the map
when the legend is on and the picture is at least 640 pixels wide. The background map is not part of the picture. If you add
another dataset to the map view, the map is drawn as plain layers instead.

At the bottom of the work area is a slim bar with the same buttons in every map view:

- pan left, right, up and down;
- zoom in and out, and fit to all;
- rotate clockwise and anticlockwise;
- *Choose*, *Choose with a rectangle*, *Mark several* and *Clear the choice*;
- while the plan is edited: the tools for the shapes ([The tools under the map](#the-tools-under-the-map)).

Every button has a tip with its shortcut. The shortcuts work while the map has the focus: the arrow keys pan, + and − zoom, F fits,
R rotates (Shift+R the other way), V chooses, B chooses with a rectangle, M turns Mark several on and off and Esc clears the choice.

The background map stands at the bottom of the left panel as a map layer of its own. There the map's coordinate system (web map or
the plan's own, with north up as on the plan map) and the service are chosen. The background map shows only after consent.

Other datasets can be shown over the plan map with the eye *Show on the map* in the list on the left, as on the other maps in Process
(see [Several datasets on the map](kartor.md#several-datasets-on-the-map)): rasters and orthophotos lie under the plan, and other
datasets' features above it. Click such a feature and the inspector shows its facts under its dataset's name, and the plan's choice is
let go; click the plan again and its area is chosen.

Click an object and the inspector shows its facts and what the catalogue says about the provision: code, type, validity and the
catalogue's formulation. What lies on top where you click is chosen: a designation (click B in a block and the use is chosen, e₁
and that property provision), a line or point provision such as an exit, a boundary line, or else the area. A boundary line is shown
with its type and what it bounds after BFS 2020:6. What you clicked is marked under *Plan provisions* too: the headings above it
open and its line is brought into view, so that you can read the provision. Click once more to let the choice go.

The list *Pointed out and chosen* is always at the top of the inspector. When you click with *Choose*, everything under the point
is listed: areas, lines and points, for example two property areas in a block and an exit, what lies on top of the map first.
What the click chose is ticked. Tick something to choose it as well, and untick it to let it go; the map follows and the list
stays. *Choose with a rectangle* lists in the same way everything the rectangle touches, all of it ticked. With *Mark several* or
Shift the new is added to the list, and the list is always in the map's order. The plan area is listed when the point or the rectangle touches it but is never ticked from
the start; you choose it with its box. A new click on the map gives a new list, and Esc or *Clear the areas* empties it.

The list has a heading per level of the map. In a detailed plan these are *Lines and points*, *Property areas*, *Uses* and
*Plan area*, in that order from the top, so that a use's colour never covers the property areas' patterns. In a comprehensive plan
they are the legend's groups, in the order they are drawn, and in each group the points lie over the lines and the lines over the
areas.

While you edit the plan, each line of the list has two arrows. *Put on top* puts the object over the one above it in the list, and
*Put underneath* under the one below it, so that you decide what lies on top where two objects lie on each other. The change is a
step in the plan's history and can be undone. The arrows move only within a heading, never so that the order above is broken. The
order is kept in the plan's column `ordning`.

The map always draws the levels by the rules, whatever order the plan's file has. But another program, QGIS for one, draws the
file's order, and a plan from elsewhere may have a use after a property area in its file. When some of those listed lie so, the
list says it. While you edit the plan, *Put the order right* stores them in the map's order in the file, level by level and in the
same order as before within each level, as one step that can be undone. To put the whole plan right, drag a rectangle with *Choose
with a rectangle* round the whole plan and press *Put the order right*.

An object may also lie under the wrong heading because it has the wrong kind, say a property provision entered as a use, or an
area of a comprehensive plan with the wrong theme. The level always follows from the kind, so moving the object to another heading
is the same as changing its kind, and it works both ways:

- **From the list.** While you edit, an arrow past a heading moves the object to that heading and changes its kind. In a detailed
  plan a use becomes a property provision or the other way round, and you choose the new provision in the catalogue; the object
  keeps its shape and its id. In a comprehensive plan the area moves to the group above or below, its theme changes and the
  content type is chosen from the group's catalogue. Where the kind cannot change, such as the plan area, a detailed plan's lines
  and points or the plan's boundary, the arrow is off, and its tip says why.
- **From the inspector.** In a detailed plan *Make a property provision* or *Make a use provision* makes the same change. In a
  comprehensive plan you choose the group under *Group*. The object then moves to its new heading in the list and its new level
  on the map.

The change is a step in the plan's history and can be undone. When a use becomes a property provision, the links to it are taken
away from the property provisions that applied to it.

The inspector's sections (*Selected object*, *About the plan*, *Layers* and *Plan provisions*) fold in and
out, and the app remembers how they were folded. Under *Layers* the layers are switched on and off per type, and *Designations*
switches the designations on and off.

The catalogue writes some designations as templates. An older plan's number of storeys is `[romerska siffror:text]`, and the app
then shows the number in Roman numerals, for example II. A variable the delivery gives no value for is left out of the
designation. In the formulation it stays as the delivery left it, for example *Bestämmelsen har inte tolkats [orsak:text]*,
since it is the plan's own information that is missing.

*Plan provisions* lists a detailed plan's provisions as on a paper plan map, with the symbols the map draws:

- the standard sentences;
- *Boundary symbols* (*Gränsbeteckningar*), with the boundaries the plan has;
- *Use of land and water* (*Användning av mark och vatten*), under *Public places*, *Development land* and *Water areas*, as
  coloured squares with the designation;
- *Property provisions for public places*, *for development land* and *for water areas*, under their categories in italics, with
  designations, patterns and the symbols of height and exit;
- *Administrative provisions* and *Implementation period* last. The implementation period is written as in Boverket's catalogue,
  for example "The implementation period is 5 years from the day the plan gains legal force." The national specification gives it
  in months (60 is 5 years; the law allows 5–15 years), and it starts the day the plan gained legal force unless the plan gives a
  day of its own. Under *About the plan* it stands with its first and last day and whether it has run out. A value that only
  repeats the wording is not written a second time.

Every heading and every category folds in and out on its own. Click a provision and its areas are chosen on the map.

A comprehensive plan is drawn in its own symbols: land and water use filled per use, new or changed use hatched, national
interests and the other themes as hatched or dashed areas on top, and the plan's boundary uppermost (see [The legend and the
map's symbols](#the-legend-and-the-maps-symbols)).

Lines (no-exit lines, fences, development directions) and points (for example the height of the ground) are drawn as they are. A provision limited in height is drawn by its footprint, and the inspector shows the height in the plan's height system (RH 2000 in plans to NGP): lower limit, upper limit or both. The inspector also shows the plan's identity (its objektidentitet, without braces), a comprehensive plan's planhändelse (plan event) with its date, the plan's decision (adopted, legal force, appealed, implementation period, case number, type of decision), the plan description's name and the documents, and for the chosen object other facts such as the period of validity, a secondary property boundary, which use provisions a property provision regulates, the level of connection, what the content touches and where in the plan document it is described. Content described only in text, without a place on the map, is listed under *objects without a place on the map* and can be chosen there.

### The plan map as a sheet (PDF and SVG)

*Export > Plan map (PDF)* and *Plan map (SVG)* give the detailed plan as a plan map on paper, to scale and with the plan view's own
symbols: the uses' colours, the boundary lines, prickmark, korsmark and ringmark, no-exit lines and fences, and the designations with
indices below the line and heights in a diamond, drawn by the same functions as the map in Process. The sheet is always black on
white, also in the dark theme, and nothing on it is transparent. Its form follows Swedish plan maps (Boverket's general advice
BFS 2020:6, Lantmäteriet's HMK and the municipalities' plan maps):

- **The sheet** is the smallest of A3, A2 and A1 (landscape) on which the plan and its surroundings fit at 1:1000 or larger, as the
  municipalities do: a larger sheet rather than a smaller scale. A larger plan goes on A1. When the provisions do not fit on the
  sheet it becomes a larger one, and only on A1 does the list go on to another sheet. The scale is the largest of 1:500, 1:1000, 1:1500
  and 1:2000 (for larger plans 1:4000, 1:5000 and 1:10,000) at which the plan area with 30 % around it fits, so that the plan is
  seen in its surroundings as on the municipalities' plan maps (1:400 only when chosen). The scale is given per format (*Skala 1:1 000 (A1), 1:2 000 (A3)*; on A2 only its own) with a scale bar in metres and a
  north arrow. The margins are 20 mm on the left and 10 mm elsewhere on A3, 30 and 15 mm on A2, 40 and 20 mm on A1. The sheet,
  the scale, the document's status and the day it was drawn up can be chosen in Export, with a preview of the sheet.
- **The designations** are larger on a larger sheet, as on the municipalities' plan maps: the sheet's size applies at 1:1000 and
  larger scales, and at a smaller scale they shrink as the areas do, down to their base size. The size on the map in Process (A+)
  does not affect the sheet.
- **More options** in Export: *Size of the designations* (by the sheet and the scale, smaller or larger), *Extent* (the whole plan
  with its surroundings or the map view in Process, what the plan map last showed in the session), *Base map* (the datasets over
  the plan or none), *Background map* (none or the one shown in Process, toned down like the background picture and marked as a
  background, not a base map; it is fetched with the consent for background maps and not drawn when the service does not allow
  it), *Sheet orientation* (landscape or portrait) and *Coordinate crosses and values* (on or off).
- **The map** has a frame with coordinate values (*N* and *E*) along its edges and crosses inside, in the plan's coordinate
  system. Its lower left corner gives the base map with its source and date, the coordinate and height systems, and the base map's
  symbols (*Grundkartans beteckningar*).
- **The base map** is the datasets shown over the plan in Process (*Show on the map* in the list), for example properties and
  buildings from Lantmäteriet or the municipality. They are drawn toned down in grey under the plan's boundaries and designations,
  as HMK has it: buildings and property division dark grey, the rest lighter, with property designations where the dataset has
  them. A layer's name tells its kind (building, property). Plans and raster maps do not become base map. With nothing shown over
  the plan the box says that the map has no base map.
- **The background picture** is the raster maps shown over the plan, for example an orthophoto or a scanned map. It lies under
  everything else, in grey and so pale that the plan reads above it, and the box in the lower left corner calls it *Background
  picture (not a base map)* with its dataset, attribution, licence and date, since a picture is no base map. Only pictures the
  datasets hold are used; a background map from a service is drawn only when chosen under *More options*.
- **PLANBESTÄMMELSER** (the plan provisions) stand on the right, with the same content and order as the section *Plan provisions*
  in the inspector: the opening sentences, the boundary lines, the uses of public places, blocks and water with coloured boxes, the
  property provisions under their categories in alphabetical order, the administrative provisions and the implementation period.
  A property provision whose designation lacks its index (*e* instead of *e₁*, as in some municipalities' geodata) gets one on the
  map and in the list, numbered per letter; the dataset is not changed. A use whose designation stands for several wordings is
  told apart the same way (*GATA₁* Huvudgata, *GATA₂* Lokalgata), while the one that is only the use's name keeps its own (*C*
  Centrum beside *C₁*). Several uses on one area are written in alphabetical order (*CH*), and the property designations in a
  use's block in the order of letters and numbers, at most five to a line. A plan name that already begins with "Detaljplan för"
  does not get it twice, and a plan in force has no status heading, only its date in the table.
- **The title block** bottom right has the status (for example *Granskningshandling*), *Detaljplan för* and the plan's name, the
  municipality, the case number, the day it was printed, a table of stage and date of decision for consultation, review, approval,
  adoption and legal force (the dates the plan has, empty rows for the rest), what the plan includes, the legal references and room
  for an archive number.
- **More sheets.** A list that does not fit on A1 or the chosen sheet continues on *PLANKARTA 2(2)* (and further sheets if needed) with the title block
  again, and sheet 1 says so.

The text is set in the plan map's own typeface, Liberation Sans, which has the same widths as Arial and Helvetica. The plan view
uses the same typeface, so the designations take the same room on the screen and on paper. The PDF embeds the typeface and is to
scale when printed at 100 %. The SVG file is in millimetres and names the typeface with Arial and Helvetica after it, for programs
that lack it. A comprehensive plan is exported as before, as a map with a legend.

### The plan in 3D

A detailed plan can also be shown in 3D. The tabs *2D* and *3D* at the top of the work area change between the plan map and the 3D
view in the same place, and *Table* shows the plan's objects as a table. If you choose *3D* while the table is shown, the plan opens
straight in 3D. Each use and property area stands as a translucent volume from the ground up to its highest allowed
height, in the colour of the use it lies in. The height is read from the provision: *Högsta nockhöjd* (ridge height), *totalhöjd*
(total height) or *byggnadshöjd* (building height) in metres. An area without a height lies flat on the ground: a use in
Boverket's colour and a property area as a thin film, so that it can be clicked. The plan area and administrative provisions are
not drawn in 3D.

The choice is the same as on the map. An area chosen on the map is chosen in 3D and the other way round, and the inspector shows
it. Click a volume or an area to choose it, and Shift-click to add or remove one. The view starts with the same part of the plan
as the map showed, and the map shows the part you looked at in 3D when you change back. The bar under the view has the same
buttons as on the map: pan, zoom, fit to the whole plan, rotate about the vertical axis, *Choose*, *Choose with a rectangle*, *Mark
several* and *Clear the choice*. Drag with the mouse to turn and tilt the view, and scroll to zoom. After *Choose with a rectangle*
(B) the next drag draws a rectangle instead of turning the view, and every shown area the rectangle touches is chosen; with Shift
they are added. Layers switched off under *Layers* are not shown in 3D either.

The colours are the same as on the plan map. In the dark theme the uses get the same darker colours as on the map, a street map
(OpenStreetMap) turns dark in the same way, and a background map shown toned down is toned down in 3D too.

When a background map is chosen and consented to, it lies on the ground as a picture. It is the same service and the same
addresses as the plan map uses, and no new requests are made without your consent. Sweden's orthophoto is read for the plan's
extent. A service that does not allow its picture to be read (CORS) gives a ground without a map, and the view says so.

Other datasets shown over the plan map (*Show on the map*) lie on the ground in 3D, above the background map, with the same
symbols and colours as on the map, and the layers switched off are not shown. When you switch a dataset on or off while 3D is
shown, the view is drawn again with the same part of the plan. Raster pictures are shown on the map only.

Limitations in this step:

- The ground is flat (height 0). A height above the zero plane, for example *+45,0*, needs the ground's own height. Such areas are
  shown flat, and the view says how many there are. A height model of the ground comes in a later step.
- Other datasets lie flat on the ground; raster pictures are shown on the map only.
- 3D is not available while the plan is being edited, nor for comprehensive plans, which have no heights.
- A building is checked against the plan in Check, see below.

### Check a building against the plan

In Check an IFC model has the card **Check against the detailed plan**. At the top the card shows the place's planning basis (see
below). Choose a detailed plan in the workspace and press *Check*:

- **The placement** is read from the model's georeference: IfcMapConversion (easting and northing, direction, scale and height in a
  SWEREF 99 system), or else IfcSite (latitude, longitude and elevation, with the model's north). A model without a georeference
  cannot be checked, and the card says so.
- **The building area** is counted by SS 21054:2020 section 6 as far as the model allows. The building's parts are drawn from above on a grid
  (rooms, openings, the site and the terrain do not count), so that a courtyard or the inside corner of a building with wings is not
  counted.
  - Overhanging parts, such as balconies and bay windows, and eaves count in full when their lowest point is under 3 m above the
    ground and they reach more than 0.5 m out from the facade, or when the lowest point is at most 5 m above the ground and they
    reach more than 1.5 m out. Higher than 5 m they do not count. A roof standing on its own (a carport, a canopy on posts) counts
    as an eave. The roof is read from the file: IfcRoof with its parts, IfcSlab with ROOF and IfcCovering with ROOFING.
  - Outdoor stairs and ramps with their railings (IfcStair, IfcRamp and IfcRailing where nothing else stands) do not count, nor do
    parts whose highest point is lower than 0.6 m above the ground and that no roof covers, such as a low deck or a light well.
  - Decks and terraces on posts and canopies over entrances do not count by the standard, but the model cannot tell them apart, so
    they count as other parts. Judge them yourself.
  - Parts wholly under the ground do not count, and for prickmark only when the provision says it covers what is under the ground.
  - The ground is the terrain under the building's middle when you have read it in the plan's 3D view, otherwise the building's
    lowest point.

  The card shows how much is not counted: eaves, overhanging parts, parts under the ground, low parts and outdoor stairs.
- **The height** is the highest point of the building's parts. With the model's elevation (IfcMapConversion or IfcSite) it is also a
  height above sea level (RH 2000, as the plan's heights).
- **Per storey and building part:** the card shows the building area each storey (IfcBuildingStorey) and each kind of building part
  (the IFC class, for example IfcWall or IfcSlab) covers, and each storey's top. The areas overlap, since the storeys stand on each
  other. A check that fails says which storeys and building parts lie in the area, with their m², and a height that fails says which
  storeys reach over the limit.

The checks, each *Passes*, *Fails* or *Unknown*, with the provision's text, the numbers and *Show in the detailed plan*:

- **Use:** the building is to stand on kvartersmark, not on a public place or a water area and not outside the plan's uses.
- **Prickmark:** the land may not have buildings. What decides is the building area, so a balcony more than 3 m above the ground
  does not break the provision (the Land and Environment Court of Appeal, P 6928-17).
- **Height:** the building's height above the ground against the area's ridge height, total height or building height, as the
  highest, the least or the exact height. If you have read the terrain in the plan's 3D view the height is counted from *the ground's
  mean level beside the building*: the mean of the ground along the building's outline, each point weighted by the length it stands
  for, with the corners' mean beside it for comparison (PBF 1 kap. 3 §). Otherwise it is counted from the building's lowest point,
  and the card says it is an assumption. The app never fetches the terrain for the check. If the building stands less than six
  metres from a public place, the building height is counted from the public place's mean level opposite the building instead (the
  six-metre rule); for the ridge and total heights that holds only in plans older than BFS 2020:5, which the card reads from the
  plan's start date and calls an interpretation. The heights are measured differently:
  - the *ridge height* (nockhöjd) to the roof's highest part (IfcRoof, IfcSlab of the kind ROOF and IfcCovering of the kind
    ROOFING), so that a chimney does not count; without a roof the building's highest point stands for the ridge, and the card says so;
  - the *total height* (totalhöjd) to the building's highest point;
  - the *building height* (byggnadshöjd, PBF 1:3) where the facade's plane meets a plane sloping 45° inwards that touches the roof.
    The card measures it against each of the building's four facades: the facade's plane lies where most of the wall stands, so
    that small projections and recesses do not move it, and eaves, balconies and chimneys do not count. It suggests a long side
    facing a public place, otherwise the higher long side, and shows the height against each facade. Which facade the height is
    measured against is for a person to judge, by which one has the greatest public impact.

    When a dormer or a frontispiece raises the height against that facade, the height is given both without them and with each
    one. Each part is described by its width, its share of the facade's length, how far in from the facade it stands, whether it
    reaches the ridge, the roof's pitch, and roughly how much of its front is glass. A dormer is an IfcRoof within another IfcRoof,
    as IFC 4.3 and the app's dormers place it; a frontispiece is recognised by its name. Whether the part makes the building seem
    higher is for a person to judge, and the card shows examples from case law for comparison.

    When the building is compound, at an angle or of several bodies, it is also split into bodies: the largest rectangles of the
    building's body. Each body gets its own facades, where the side against another body does not count, its suggested facade and
    its height from the ground's mean level along its own facades. The building is still counted undivided, since splitting it
    needs special reasons.
  A height over its limit by less than the difference between the mean level and the corners' level is *Unknown*, with the
  uncertainty given. Under each height stand its assumptions: the rules by the plan's start date, that the ground is the existing
  and not the finished one, whether the building is compound and counted undivided, which parts of the roof count, and that the
  plan's own measuring rules come first.

  When the model has its own terrain (IfcGeographicElement), such as the grading plan for the permit, the height is counted from it:
  the finished ground where it has one and the plan's terrain model around it. That also holds without a plan.
- **Number of storeys:** *Högsta*, *Lägsta* or exact *Antal våningar*, also a Roman numeral in older plans (*II*, and *IIv* when
  the attic may be furnished besides). The storeys are counted by PBF 1:4 from their floors, the IfcBuildingStorey's elevation:
  - a storey that lies mostly under the ground's mean level is a basement, and it counts only when the floor above lies more than
    1.5 m over the ground;
  - under a pitched roof, a storey whose floor lies less than 1.5 m under the facade's line is an attic, and it counts only when the
    line lies more than 0.7 m over its floor and it can be furnished as a living room or a workplace;
  - a storey lower than 1.9 m, such as a roof or a foundation modelled as a storey, does not count.

  Whether the attic can be furnished, and whether a basement is still a storey by its make and use, is for a person to judge. The
  finding is then *Unknown*, with both figures. When the building is split into bodies, each body is counted on its own, and no body
  may have more storeys than the plan allows. Without the terrain a basement cannot be told. More storeys than the plan allows
  cannot be a minor deviation. The storeys are shown in the result even without such a provision.
- **Height above the zero level:** the same heights against a height such as *+20,0*; *Unknown* when the model does not give its
  height above sea level.
- **Roof pitch:** the roof's steepest part against *Största takvinkel* and its flattest against *Minsta takvinkel*, in degrees. The
  roof's faces count with at least a quarter of a square metre per half degree, and faces steeper than 80° count as edges. *Unknown*
  when the model has no roof.
- **Largest building area:** the part of the building area in the area against the value in m². A share in per cent is counted on the
  provision's area, since the property is not in the plan.
- **Gross area:** the storeys' areas seen from above, each with its own area (also under the ground and outside the building area,
  not eaves), in the part that lies in the area, against *Största* or *Minsta bruttoarea* in m² or in per cent of the provision's
  area. Where it says *ovan mark* (above the ground) only the storeys whose top lies above the ground count. It is an estimate: SS
  21054 measures to the outside of the enclosing walls on each floor, and mezzanines and attics that are not storeys are not told
  apart. The figure is an upper bound for BTA: the standard counts only the part of a floor that is measurable (sections 5 and 8, as
  a rule at least 1.90 m clear height), and that part under sloping roofs and in low spaces is for a person to judge. *Unknown* when
  the model's parts name no storey.
- **Distance to the property boundary:** the building area's outline against the nearest property boundary, when a provision says
  *minst … meter från fastighetsgräns* (at least … metres from the property boundary) or *inte närmare fastighetsgräns än …*. The
  boundaries are read from the map layers in the workspace that you fetched in Import, for example Lantmäteriet's property division
  or a surveyed boundary from a new-building map; the card reads them only when the plan has such a provision. If the source gives
  its position uncertainty, a distance within it is *Unknown*. If it does not, the finding says so, since the register map's line is
  not the boundary as legally marked (SOU 2025:80). *Unknown* when the workspace has no property boundaries at the model.
- **Distance to the neighbour's boundary (BS 39 §):** in a plan that gained legal force before 1987-07-01 and sets no distance to the
  boundary, section 39 of the old building ordinance may apply. The building must then stand at least the larger of 4.5 m and half
  the plan's highest height from the neighbour's boundary. It is the plan's allowed height that counts, not the measured one, and
  boundaries to a public place do not count. The distance to other buildings on the plot is not tried.
- **Complementary building without a permit:** turn on *Also try as a complementary building without a permit* before the check. The card
  then tries the building area and the ridge height against PBL 9:4 in a detailed plan (at most 30 m² and 4.0 m) and 9:5 outside one
  (at most 50 m² and 4.5 m), also without a plan. The ridge height is measured to the roof's highest point from the ground's mean
  level, with the six-metre rule and no tolerance. What the model does not show is unknown: that the building is smaller than the
  main building, that it stands on the plot and the total area on the plot. A permit may still be needed under 9:8.

A share below one per cent of the building area counts as the building only touching the border. The plan map shows the outline of every building checked against the plan, with the latest check of each model, so that
several houses in the same plan show together. *Show in 3D* opens the
plan in 3D with the building, grey when everything passes and red when some check fails. First the convex hull of the building area raised to
the building's height is shown, and once the model's elements are read the building is shown with its own shape, standing on the
ground. A model with more than 300,000 triangles is shown as the hull only. *Basis for the neighbours' hearing* in the 3D view
saves a page with the building in the plan seen from the south, west, north and east, the plan, the model, the height, the
building area and the result of the check. The page is an HTML file that holds its pictures, has no script and can be sent and
opened in a web browser. It is a basis for the hearing, not a decision.

**Volume model as IFC.** In the plan's 3D view *Volume model as IFC* makes a model of its own of the building rights: every area
whose provision gives a highest height above the ground becomes a zone (IfcSpatialZone of type RESERVATION), raised from the
ground to the height and with the provision's designation and text. The model is IFC 4.3 in metres, georeferenced in SWEREF 99
TM, and becomes a dataset of its own that can be shown, checked and exported as other models. The plan does not say where the
ground lies, so the ground is the model's height 0, and a height over the zero plane is left out. The plan stays the plan: the
volume model is never put into a building's model.

**Proposed provisions.** After the check the card shows, as a volume study, the provisions from Boverket's catalogue of plan
provisions that a new detailed plan could set for the building: highest ridge height (when the model has a roof), highest total
height, largest building area and largest roof pitch (when the roof has a slope). The numbers are measured as the check measures
them and rounded up: heights to half metres, the building area to 5 m² and the pitch to whole degrees. *Create plan proposal*
makes a new detailed plan with the plan boundary ten metres round the building and the provisions as a property area over the
building area. You draw the land use yourself in the plan view. The proposal is a draft to try and change, not a decision.

**The site's conditions.** Under the checks the card shows what the map layers in the workspace say about the place: shore
protection (strandskydd), ancient monuments and cultural remains, protected nature (nature reserves, Natura 2000, national parks,
biotope protection), national interests (riksintressen), flooding, landslides and the ground and geology (soils, bedrock, groundwater). A layer
is recognised by its name, so fetch them in Import from for example the geodata platform's shore protection, the Swedish National
Heritage Board's ancient monuments, the nature conservation register, MCF's
flood and stability mapping (MCF risks and protection) or SGU's soils. For each layer it says whether the building's
footprint lies in one of its areas (*Within*, with the areas' names or soil), how far away the nearest is when it is at most 100 m
(*Near*), or *Outside*, and which layer and which day the fact comes from. They are facts and no decision: the board and the
authorities decide. A hole in an area, such as land taken out of the shore protection, is not part of the area.

If there is no detailed plan in the workspace the button is called **Check the site**. The card then shows the building and the
site's conditions, and that the board tries the location against chapters 2 and 8 of PBL where there is no detailed plan. The AI
gets the same conditions with the tool `check_plan`.

Where there is no detailed plan the card also shows **the buildings around**, from the building layers of the workspace: how many
lie within 50 and 150 metres of the building's outline, how far away the nearest is, and whether an existing building stands where
the new one is to stand. It is the basis for the question whether the building forms a new coherent settlement, which needs a
detailed plan (4 kap. 2 § PBL). The law means buildings on plots that border on each other or are parted only by a road, a street
or a park (1 kap. 4 §), and the board decides.

When the plan is **area regulations** the building is tried against them in what they regulate, for example height and building
area, as against a detailed plan. They give no kvartersmark: their use is the main features of the use, which the board judges,
so it is shown as unknown, and the part of the building outside them is no finding. The card then also shows the buildings around
and the conditions of the site, since without a detailed plan the board tries the location against chapters 2 and 8 of PBL
(9 kap. 57 §). A plan counts as area regulations when its type or name says so.

When something does not pass or is unknown, **Save the findings as issues** saves a BCF file with an issue for each such finding:
the heading, the text of the provision, what was assumed, the name of the plan and the model file in the header of the issue,
labelled *Plan check*. Nothing is sent; open the file in Issues or wherever the issues of the project are.

#### Site plan and areas

**Site plan (PDF)** saves after a check a site plan on A3, at scale 1:500 when the building fits with 25 m around it. It shows
the building filled on the map layers of the workspace with buildings and property division (not the layers of the conditions of
the site), the plan's boundary and prickmark when the building stands in a detailed plan, and **the distances to the property
boundaries**: from the building to each boundary of the property it stands on, within 30 m, at most six. Beside it stands **the
area summary** by SS 21054 as far as the model allows: building area (BYA), gross area (BTA) in all, above the ground and per
storey. The open area (OPA) is the
spaces on the storeys that the model calls external, by IfcSpace of the type EXTERNAL or the property IsExternal in Pset_SpaceCommon,
with the space's quantity (NetFloorArea, else GrossFloorArea) or its shape seen from above. Which spaces are open area is the
modeller's call: a balcony drawn only as a slab is not counted. When the model has no external spaces, the sheet says so. The heights are above the sea (RH 2000) when the
model gives its height, else the height of the building.

The title block carries the property, the model file and the file's checksum (SHA-256), so that it can be shown that the drawing
and the model say the same thing. The distances are taken from the boundaries of the map, which have the map's uncertainty; the
sheet names the source and the accuracy, and a boundary holds where it is lawfully marked out. Nothing is fetched and nothing is
sent. The sheet is a basis for an application; the board decides which documents are needed.

#### The planning basis of the place

At the top of the card stands the place's **planning basis**: what applies at the place, and so what the building can be checked
against. It is read from the plans in the workspace, at the model's origin when the card opens and at the middle of the building after
a check. Nothing is fetched.

- **Detailed plan:** a detailed plan in the workspace covers the place. The plan's provisions bind. The newest plan that applies is
  chosen for the check until you choose a plan yourself.
- **Area regulations:** area regulations in the workspace cover the place, but no detailed plan does. They bind in what they
  regulate. Otherwise the building committee decides whether the place is suitable (chapters 2 and 8 of PBL).
- **Plan proposal – not in force:** no plan in force covers the place, but a proposal for a detailed plan out for consultation or
  review does. The proposal is then used as a detailed plan: the card chooses it, the plan is drawn under the storey and in 3D,
  and *Take from the detailed plan* takes its limits. So you can see how the building would be tried if the plan were adopted as it is.
  The proposal has still **not gained legal force** and is not binding: it may be changed or rejected before adoption. It
  therefore carries a warning wherever it is used: in the planning basis, in the card beside the choice of plan and above the
  result, under the storey and in 3D, in *Ready for a building permit*, in the document reference that *Take from the detailed plan*
  writes in the IFC file, and in what the AI is told. A plan in force always goes before a proposal, and the proposal goes before
  a confirmation that the place has no plan.
- **No plan:** you have confirmed that the municipality says the place has neither a detailed plan nor area regulations. The
  building committee then decides whether the place is suitable. The comprehensive plan and the map layers are a basis for that
  judgement, not limits.
- **Unknown:** no plan in force and no plan proposal in the workspace covers the place. When a repealed or replaced plan covers
  it, the app says so and names the plan with its status; the building is not checked against it. That no plan is found does not mean that the place has no plan, since Lantmäteriet's
  geodata platform has only the plans the municipalities have delivered. *Search at Lantmäteriet* searches detailed plans within
  25 m of the place in the national geodata platform (with consent and a free key from Geotorget) and lists them with status and
  municipality; *Fetch the detailed plan* keeps one of them with all its provisions in the workspace, and the basis is read again. *Fetch
  plans* opens Import, where the municipalities' own plans are too. *No plan according to the municipality* confirms that the
  municipality has said there is no plan.

The confirmation is kept with today's date in the model's dataset and holds within 100 m of the place where it was given. *Take the
confirmation back* removes it. A plan in the workspace that covers the place always goes before a confirmation.

Each plan is shown with its name and designation, its status and date (legal force, else adoption), and with its source and the day it
came to the workspace. Plans that are repealed or replaced do not apply and are never chosen; a proposal (consultation, review) is
chosen only when no plan in force covers the place. If you choose such a plan yourself in the card, the card warns that it is not in
force. Area regulations are recognised by the plan's type or name. An area of a comprehensive plan that covers the place is shown
with its theme and name, as guidance: the comprehensive plan does not bind.

The same planning basis stands in *Place on the map*, at the middle of the model as it is placed (see
[cad-bim.md](cad-bim.md#placing-on-the-map)).

## A digital comprehensive plan: layers, positions and files

A digital comprehensive plan is delivered as one or more GeoPackage files in Boverket's ÖP model, the plan description (the
comprehensive plan's text document) as DOCX and sometimes the files `manifest.xml` and `metadata.xml`. The whole delivery is one
dataset of the kind plan, and the plan view in Process shows it together: the map with its layers, the plan description's
positions (ställningstaganden) and the delivery's files. A single DOCX file is still a document collection and a single layer a
table, as before.

### The layers

Under *Layers* in the inspector the layers are listed per GeoPackage file and then layer by layer, one for each table in the file
(for example land and water use, development direction as areas and as lines, national interests). An older plan without its
source layers has one layer per theme. Each layer has a switch, its number of objects and its symbol.

- Every layer shows at the start, and several can show at once.
- *Show all* and *Hide all* at the top apply to every layer the filter shows. Each file has buttons of its own to show and hide its
  layers, and the eye beside a layer (*Show only this*) shows only that layer.
- A plan with more than twelve layers has a filter that narrows the list by the layer's or the file's name.
- Which layers are hidden is kept per dataset and applies again when you come back to the plan, also after a reload.

The layers stand in the legend's order, file by file, and the symbol beside a layer is the one most of its objects are drawn
in. Each object is drawn in the symbol of its own category.

### The legend and the map's symbols

*Legend* in the inspector is laid out as on a printed plan map. The groups stand in the order of Boverket's regulations on
comprehensive plans (BFS 2024:2 as amended by BFS 2025:15, chapter 3 sections 2–7): development direction (utvecklingsinriktning),
land and water use, national interests (and the municipality's position on them), environmental quality standards, other
conditions of significance, housing provision, goals, plans and programmes, LIS (rural development in shoreline areas),
particularly valuable buildings and built-up areas, climate-related risks, deviation from the regional plan, inter-municipal
and regional interests, the county administrative board's objections and consequences. Then come areas, supporting material,
other and the plan's boundary.

- Each category has the same symbol as on the map: the legend's swatch is drawn by the same function with the same pattern as
  the map. The count follows the name, and for land and water use also the area in hectares.
- Land and water use stands in the order built-up, infrastructure, green, rural and water. New or changed use (the field
  användningsstatus) follows the same use.
- Tap a category to mark all its areas on the map, and tap it again to unmark them. Several categories can be marked at once: a
  new one is added to what is already marked. A marked category has the accent's background, and the inspector shows the areas'
  positions. *Clear the marking* at the top of the legend removes all marking.
- The eye in front of a category shows and hides just that category on the map, regardless of the layers. A hidden category
  stays in the legend, dimmed, so that you can show it again, and its areas cannot be marked. *Show all* under *Layers* also
  shows every hidden category again. Which categories are hidden holds until you open another plan.
- The eye and the category are two buttons of their own, at least 44 px on a touch screen and in narrow windows. With the
  keyboard they are reached with Tab and pressed with Enter or Space.
- Under each group the positions (ställningstaganden) that concern the group's shown areas are listed. Tap one, and its areas
  are marked on the map and its text shows beside it.
- Only what shows on the map is in the legend. Hide a layer and its categories leave it.
- Each group folds in and out on its own, and this is kept in the browser.

The symbols:

| Content | Symbol |
|---|---|
| Land and water use | A filled area per use: housing yellow, mixed-use development brown, services pink, businesses lilac, technical infrastructure and roads grey, green areas and nature green, agriculture and countryside beige, water blue. The same shades as a detailed plan's uses where they correspond. A thin grey edge. |
| New or changed use | The same colour hatched diagonally in a darker tone. |
| Development direction | A hatched area or a heavy line: settlement structure brick red, green and blue structure green, communications dark grey. |
| National interests | Hatching downwards with a solid edge, one colour per kind: nature conservation green, Natura 2000 blue-green, outdoor recreation yellow-green, cultural heritage brown, communications blue-grey, energy orange, total defence dark red and so on. Points as squares. |
| The municipality's position on a national interest | The same colour, hatching upwards and a dashed edge. |
| Other themes | A pattern and colour each: environmental quality standards horizontal, other conditions dots, housing provision vertical, LIS cross-hatched, particularly valuable environments brown hatching, flooding blue horizontal, landslides and erosion red and orange. Goals, plans and programmes, deviation from the regional plan, inter-municipal interests and consequences as dashed edges. |
| The county administrative board's objections | Red cross-hatching with a heavy edge. |
| The plan's boundary | A black dash-dot line on top. |

An object that carries a colour name (the column `farg`, with the colour names of Planbestämmelsekatalogen) is drawn in that
colour with its category's pattern. Plans in another model, with layers such as `sammanhangande_bostadsbebyggelse`, `risk_klimat`
or `riksintresse`, get their categories from the words of the layer's name, the content type and a field `kategori`. What is not
recognised is drawn as a dashed outline under *Other*. The symbols have the paper's colours when printed and
exported and in the light theme; in the dark theme they become dark in their hue in the plan view, as for the detailed plan above.
Over a background map the fills are made semi-transparent.

#### Why the symbols look like this

Boverket gives no colours or symbols for comprehensive plans. The ÖP catalogue and the GIS database model contain none, and the
first ÖP model said its colours were only examples. What is laid down is the content and its order: the tables of Boverket's
regulations. So the legend follows the regulations, and the symbols follow good cartography and what municipalities usually do:

- **Official:** the content and its order in BFS 2024:2 and BFS 2025:15
  ([Boverket's code of statutes](https://forfattningssamling.boverket.se/detaljer/BFS2024-2)), the categories and uses of the ÖP
  catalogue ([opkatalog.boverket.se](https://opkatalog.boverket.se/), version 2.4), and that the main features are shown on a map
  and the municipality's positions in the text (Planning and Building Act chapter 3 sections 3–5, [PBL Kunskapsbanken:
  Översiktsplanens innehåll](https://www.boverket.se/sv/PBL-kunskapsbanken/oversiktsplan/innehall/) and [Digital
  översiktsplan](https://www.boverket.se/sv/PBL-kunskapsbanken/oversiktsplan/digital-oversiktsplan/)).
- **Recommendations:** Lantmäteriet's HMK – Kartografi (draft 2025): colours associated with what they show, blue for water and
  green for vegetation, patterns as a complement to colour for legibility and accessibility, hatching for planned land use, line
  patterns near 45 degrees and gaps wider than the lines.
- **Practice:** municipal digital comprehensive plans in web maps, for example Sjöbo's and Ystad's (filled areas for land use,
  hatching for new use and for national interests with a colour per kind, dashed boundaries) and Kalmar's (land and water use with
  its positions in the same view, the positions by subject).

The colour values are the app's own and can change when Boverket or Lantmäteriet publish a symbology.

#### The same symbols outside the plan view

A comprehensive plan looks the same wherever the app draws it: *Save as map view* saves the plan as one layer in the
comprehensive plan's symbols (in the layer's settings under *Colour by* the division is called *The comprehensive plan's
symbols*), and the map is drawn with the same fills, hatches, dashed edges and point shapes and the same legend in the order of
BFS 2024:2 in Visualise, in dashboards and presentations, in exports as SVG, PNG and PDF, in the plan's map sheet (Export) and
in the documents' maps. Land and water use is drawn under the other themes and the plan's boundary on top, as in the plan view.

A published page (Share > Publish) draws the plan the same way: it hatches with the same patterns as the app, and its legend has
the same swatches. When the plan is shown over another map in Process, the list of its layers has the same swatches. A detailed
plan is drawn as before.

### The plan description beside the map

When the plan has the plan description's sections or the delivery's files, the map and the plan description share the work
area: the map on the left and the text on the right, with a divider between them. Drag the divider, or use the arrow keys when
it has the focus, to change the width. The width is kept for every plan, and a double click resets it. Below 1,100 px the text
is below the map. The plan description and *Files* are tabs above the text. The panels around the work area stay as they were.

The plan description shows the sections with heading and text:

- *Applies to the whole plan* at the top: sections linked to the plan as a whole.
- Then the positions (the section type Ställningstagande), for a comprehensive plan under the theme most of their areas belong
  to, in the legend's order and with the theme's symbol. Positions without areas on the map come last.
- Last the other sections, such as descriptions and consequences.
- The text always shows as text, never as HTML.
- *Show 3 areas on the map* (with the section's number) marks every area the section concerns, in the accent colour and even
  when their layers are hidden, and zooms the map to them. The section is marked in the text, and the inspector shows it with its
  areas, *Show in the plan description* and *Unmark*.

### Areas and their positions

Tap an area on the map and just that area is marked, and the inspector lists at the top, under *In the plan description*, the
positions and other sections that concern it, the positions first. Tap the same area again and it is unmarked. All of it works
with fingers on a tablet. Several areas are marked like this:

- **Press and hold** an area (about half a second): it is added to what is already marked, or taken away if it was marked. If
  your finger moves more than a few pixels, or a second finger touches the screen to pinch and zoom, it is no long press. The
  browser's own menu and text selection are not shown on the map.
- **Mark several** in the toolbar under the map (the key M): while it is pressed, every tap on an area adds it or takes it away.
  Tap the button again to turn it off.
- **Shift-click** or Ctrl-click does the same with a mouse and keyboard on a computer.
- **Choose with a rectangle** in the toolbar: then drag a rectangle on the map, and every shown area the rectangle touches is chosen. The
  plan boundary does not count. Shift and drag does the same without the button and adds the areas to those already chosen.
  Esc cancels.

With several areas chosen the inspector lists them under *Chosen areas* and below them every position and section that concerns
any of them, one section at a time with the chosen areas it concerns (*Applies to Trossö, Lyckeby*). *Show in the plan
description* scrolls the text beside the map to the section and marks it. *Clear the areas* empties the choice.

A link found only in the text, because the text names the area but the files do not link them, is shown as *Named in the text*
(see [How the links are read](#how-the-links-are-read)). When the inspector cannot list anything it says why: the area has no
object identity, no section concerns the area, or the plan has no links at all between the map and the text.

### Files

The *Files* tab first shows how the plan's links between map and text were read: how many and from where, how many areas and
positions have no link and, when there is none, why. *Read the links again* reads them anew from the plan's files, in every way
the app knows now, for example for a plan imported with an older version. Then it lists the delivery's files with their role
(plan map, background material, text document, appendix, manifest, metadata or other) and size, and the warnings the delivery
was read with. Files the delivery names but that were not kept are listed apart.

- Only a PDF or a picture (PNG or JPEG) whose contents agree with its file extension opens in a new tab. Every other file is
  downloaded, so that a file that claims to be something else is never shown in the app.
- *Add a file to the plan* keeps files from the computer with the plan, for example a review statement.

A GeoPackage with many layers that is not a plan can be one dataset in the same way, see
[Map layers](kartor.md#map-layers-a-geopackage-with-many-layers).

## A new comprehensive plan

*New comprehensive plan* among the sources in Import makes an empty digital comprehensive plan to build with AI or by hand, the way
*New building model* does for buildings. The form has:

- the plan's name (else *Comprehensive plan* and the municipality's name);
- the municipality, from the municipal boundaries that ship with the app. With *The whole municipality as the plan area* the
  municipal boundary becomes the plan's plan geometry, so that the map shows the plan area from the start;
- the coordinate system: SWEREF 99 TM unless another is chosen, or one of the local SWEREF 99 zones. It is the system the AI reads
  and writes coordinates in; the delivery is always written in SWEREF 99 TM;
- a description for the AI, which is kept with the plan.

*Create the comprehensive plan* makes a plan in Boverket's ÖP model with a new objektidentitet, empty tables for the plan description and the
links and, with a municipality chosen, the plan geometry. Nothing is fetched from the net. The plan opens in the plan view as a
delivered plan does: it can be edited, built with AI and exported as a delivery. *Build the comprehensive plan with AI* opens it with the AI
panel in the mode *Build from brief* and the description filled in.

## A new detailed plan

*New detailed plan* among the sources in Import makes an empty digital detailed plan per the national specification, in the
same form as the detailed plans the app reads. The form has:

- the plan's name (else *New detailed plan*) and its designation at the municipality, for example DP 2026:4;
- the municipality, from the municipal boundaries that ship with the app. The municipality's code goes with the plan and the
  export;
- the coordinate system: SWEREF 99 TM unless another is chosen, or one of the local SWEREF 99 zones. The plan is exported in it;
- the plan's purpose.

*Create the detailed plan* makes a plan with a new object identity and today's date as begun, without objects. Nothing is fetched from
the network. *Draw the detailed plan* opens it in the mode *Draw* with editing on.

In edit mode the bar above the map chooses what is drawn: *Plan boundary*, *Use area* or *Property area*.

- The plan boundary and the use areas are areas; a property area can also be a line (an exit ban, for example) or a point. The
  plan has one plan boundary: drawn again, the one there is gets the new shape.
- For a use or property area the provision is chosen from Boverket's catalogue of plan provisions (BFS 2020:5). The list has the
  most common provisions first: the uses of kvartersmark, allmän plats and water (B, C, D, E, H, J, K, P, S, T, Z, W, GATA, TORG,
  PARK, NATUR) and the properties prickmark, korsmark, largest building area, highest ridge and total height, largest roof
  angle, smallest plot size, exit ban and lifted shore protection. *Search the catalogue* searches every provision in force.
- The catalogue ships with the app (release 2025-12-01), so all of this works without the network. A newer release can be read
  from Boverket with the source *Boverket Planbestämmelsekatalogen* under Import, after consent.
- Under the bar the plan's structure is shown while you draw, with the same check as Check makes per BFS 2020:6: whether the
  plan boundary is missing, whether a use area goes outside it, how much of the plan area has no use, whether two use areas
  overlap and whether a property area lies outside the use areas. *Show* chooses the objects concerned on the map. Overlaps are
  checked as under [Check the plan](#check-the-plan).
- *Fill the gap* under the map and a click in a part of the plan area with no use makes that part a use area with the provision chosen. It gets
  the same boundaries as the plan boundary and its neighbours, so that no gap or overlap is left.

A new area gets a new object identity and the provision's catalogue reference, code, category, use form, designation and
colour. Click an area to change it in the inspector:

- choose another provision;
- fill in the provision's values, for example the height in *Högsta nockhöjd är [höjd] meter*. The formulation is filled in
  with the value, and the template is kept with the area;
- change the designation on the plan map (e1, for example) and write the motive.

The shape is drawn, changed, moved, split and removed with [the tools under the map](#the-tools-under-the-map), as for a
comprehensive plan. *Join* makes chosen areas of the same kind one: use areas with use areas and property areas with property
areas. Every change is a step in the dataset's log and is undone with *Undo* under the map.

### Several uses on one area

A use area can have several uses, for example housing and care. Per Boverket's general advice to BFS 2020:6 (2.5) such a
combination is shown on the plan map with the uses' designations together, for example **BD**, and the area is coloured with one
of the uses' colours; the app takes the colour of the use that the designation names first (B in BD), also when it was added
last. Each use is a provision of its own with its own designation, wording,
motive, values, validity and vertical delimitation; the combination is no new provision. Without a provision on how they are
distributed, the area may be used for any of the uses or a mix of them. The distribution is regulated with property provisions,
for example *Byggnaders användning* (BFS 2020:5 ch. 7 § 11), put on the area as usual.

- Click the area. The inspector shows *Uses on the area* with each use. Below the list, *Use chosen* holds the provision, values,
  designation and motive of the use marked. Click another use to choose it. *Change provision* and *Save the change* change the use
  chosen and add none.
- *Add use* at the bottom unfolds a choice with the same uses as the edit bar, and *Search the catalogue* for others. *Add* puts
  the use on the same area as a provision of its own.
- The edit bar's choice *Draw* is the provision the next area you draw gets; it does not change the area chosen.
- The cross beside a use removes it from the area; the others stay. The last use cannot be removed alone: change its provision,
  or remove the whole area with *Remove* under the map.
- *Edit the vertices*, *Move*, *Split along a line*, *Hole*, *Join* and *Remove* apply to the whole area with all its uses,
  in one step that is undone at once. On the map the area is one area; a click chooses it.
- A use delimited vertically (with a lower or an upper height, BFS 2020:5 ch. 3 § 2) is written in parentheses on the plan map,
  for example (B), as BFS 2020:6 3.5 allows. Uses whose heights do not meet, for example GATA up to +5 and B from +5, do not
  overlap.

In the files the combination is several provisions with the same geometry: in the national specification's GeoJSON a use
provision per use, and in a GeoPackage in Rita Detaljplan's model one area in `anvandning_yta` with the designation BD and a row
per provision in `bestammelse`. Both are read back as one area with the same uses.

### Which uses a property provision applies to

Property provisions are to be linked digitally to the use provision or provisions they apply to (BFS 2020:5 ch. 2 § 7). In the
files this is the field `reglerarAnvandningsbestammelse`.

- A property provision drawn or added in the app is linked at once to the uses whose area it lies in.
- The inspector shows *Applies to* with a switch per use whose area the provision lies in or overlaps. Each change is kept at
  once as a step.
- Below it is *Uses under the area*. A click in the map chooses the property area, which lies on top; choose the use in the list
  to change it or add more uses to its area.
- A property provision that applies to only some of an area's uses says so in the inspector and in the list *Plan provisions*,
  for example *applies to B*. Per BFS 2020:6 (2.5) the wording should say it too, for example "for housing"; the app does not
  change the wording itself.
- When a use is removed it also leaves the property provisions' links, in the same step. A new use on the area is not added to
  existing property provisions by itself; it shows unchecked under *Applies to*.
- When an area is split or joined, the property provisions are linked to the parts they lie in.
- A plan read from a file keeps its links. The link goes with the national specification's GeoJSON and with the GeoPackage, where
  it is in the column `reglerarAnvandningsbestammelse` of `bestammelse` (a JSON list of the use provisions' object identities),
  since Rita Detaljplan's model has no column of its own for it.

*Export as detailed plan* in the toolbar, and the format *Detailed plan: national specification (GeoJSON)* in Export, save
the plan as the exchange model in GeoJSON (`application/vnd.lm.detaljplan.v4+json`):

- one object `detaljplan` with the plan's facts, the plan boundary and the decision information;
- one object per provision with the catalogue reference, the formulation and its values, the motive and the geometry.

The geometry is written in the plan's coordinate system to the millimetre. The file reads back as the same plan, with the same
objects, provisions and values. The municipality's name then comes from the municipal boundaries, since the specification
gives only its code. A plan without a plan boundary is not exported. Detailed plans read from a file can be edited and exported
the same way, except plans from the other Nordic countries.

A Swedish comprehensive plan is exported the same way with the format *Comprehensive plan: national specification
(GeoJSON)*, as Lantmäteriet's national specification Översiktsplan 2.0 (`application/vnd.lm.oversiktsplan.v2+json`): one
object `oversiktsplan` with the plan's facts, one `beslutOP` with the decision's events (adopted, appealed, in force) and diary
number when the plan has them, and one `innehallOP` per content object with its content type and category, name,
specification, planning event, level of connection and geometry in SWEREF 99. Content without a geometry is written without
one. The app does not know the ÖP catalogue's ids for the values (`vardereferens`), so they are left out. The file reads back
as the same plan.

## Measure in the plan

*Measure* in the inspector measures in the map, both when the plan is viewed and when it is edited. Choose a mode and click in
the map; the points snap to the corners, edges and edge midpoints of the plan and of the datasets shown over it.

- *Length*: click the points along the distance and click the last one again or double-click. The inspector shows the length,
  each segment with its direction (degrees clockwise from grid north) and the straight distance between the first and last point.
- *Area*: click the corners and finish on the first one. The inspector shows the area, the perimeter and the number of corners.
- *Angle*: click a point on the first leg, the vertex and a point on the second leg.
- *Perpendicular*: click a point and then an edge. The distance is the perpendicular one to the edge; when the foot falls outside
  the edge, the inspector says that the distance is to the edge's extension.
- *Point*: the point's N and E in the plan's coordinate system, latitude and longitude, and the meridian convergence.

The value also stands as a short label in the map. *Copy* copies the measurements as text, *Clear* removes the measurement and Esc
ends the mode. Any of the editing tools also ends measuring.

Under the modes, *Measure* measures what you have chosen in the map, without clicking any points:

- **One object**: its area, perimeter or length and the number of corners, holes and parts.
- **Two objects**: the shortest distance between them, as a line in the map. When they touch, cross or lie inside each other
  the distance is 0.
- **One object and one in a dataset over the plan**: Shift-click (or turn on *Mark several* and tap) for example a property
  boundary in a layer shown over the plan, and the shortest distance to it is shown. When the dataset has a column of position
  uncertainty (lägesosäkerhet, noggrannhet, accuracy) it is shown, and a distance within it is unknown, as in *Check against the
  detailed plan*: a boundary in the register map is the register's line, and only a surveyed boundary decides.
- **More objects**: the total of their areas and lengths.
- **Nothing chosen**: *Areas per use* counts the area per use, a detailed plan's by designation and a comprehensive plan's by
  category of land and water use, and the area of the plan area. A detailed plan's property areas are counted on their own
  per provision (designation and wording), since they lie over the uses and may overlap each other.

**How it is measured.** Lengths, areas and angles are computed in a local SWEREF 99 zone, where the map's metres are metres on
the ground to within 0.01 per mille. When the plan is in a local zone, it is measured in the plan's own system. When the plan is
in SWEREF 99 TM, it is measured in the local zone that fits the place, since TM's scale is up to 1.7 per mille off in the east and
west of the country; the coordinates are still shown in the plan's system. Outside the Swedish zones it is measured in a
transverse Mercator with scale 1 along the nearest meridian. The inspector says each time which system the measurement was
computed in. The measurement rests on the points you clicked and is no more certain than what they snap to: a property boundary
in the map has the map's uncertainty.

### Measure in 3D

In the plan's 3D view *Measure* measures heights. First read the ground with *Ground from the terrain model*: the tools take the heights
from Lantmäteriet's terrain model (RH 2000) at the very points measured, not from the view's coarser ground. Choose a mode and click
in the view, on the ground, on a volume or on a building; a click then measures instead of choosing an area. A click near a corner
or an edge of a volume or building snaps to it (within ten pixels, corners first), also when the ground is under the click and a
building stands beside it. The inspector says when the point snapped, and the height is the corner's or the edge's. Hold Alt to
measure exactly where you click.

- *Height at a point*: the ground's height, the point's height when it lies on a volume or building, the highest heights the plan
  allows there (metres above the ground and the height over the zero plane) and the point's N and E.
- *Height difference*: click two points. The inspector shows the height difference, the distance on the plan and in 3D, and the
  slope in per cent and degrees.
- *Height profile*: click points along a line and press *Done*. The ground is read along the line (at most every metre, at most
  300 points), and the inspector shows the height at the start and the end, the lowest and highest height, the climb and fall in
  all and the steepest slope. The profile is drawn as a line over the distance, and pointing at the line shows the height there.
  *Save as dataset and chart* saves the points as a new dataset (linje, avstand_m, hojd_m, ost and nord in SWEREF 99 TM) with a
  line chart, as [Height profile along a line](visualisera.md#height-profile-along-a-line) does; the message opens the chart in
  Visualise.
- *Heights in an area*: click the area's corners and press *Done*. The inspector shows the area, the lowest, highest and mean height
  in it and the ground's mean level along its edge.
- *The ground's mean level beside* a building: each building checked against the plan gets a button. The building height is
  measured from the mean level of the ground beside the building (PBF 1 kap. 3 §), and the level is reckoned as the mean of the
  ground along the building's outline, each point weighted by the length it stands for. The mean of the corners stands beside it
  for comparison, and when they differ by more than 0.3 m the inspector says that the ground slopes or is uneven and that the
  level needs judging.

The terrain model is the ground as it is today. The building height is measured from the finished ground after building, and pits,
ramps and stairs at the facade do not count; that, and which facade governs, a person judges. Esc takes away the last point and
then the mode, and *Clear* takes the measurement away.

## Edit the plan

A digital comprehensive plan can be edited in the plan view in the mode *Draw*: the plan description's sections, the areas on the plan map and
the links between them. The button *Draw* above the plan opens it there, with editing on. Each change is saved at once as a step in
the dataset's log and can be undone with *Undo* under the map, one change at a time, and done again with *Redo*. Versions work
as for other datasets.

### Sections and positions

In edit mode each section of the plan description has the buttons *Edit*, *Link the selected areas*, *Unlink the selected
areas* and *Delete*.

- *Edit* makes the heading, the text and the section type editable where the section stands. The text is plain text: each line
  is a paragraph, empty lines and double spaces are removed, and no formatting or HTML is kept.
- *New position* and *New section* at the top add a section at the end of the text document. It gets a bookmark made from its
  heading, for example `op_verksamheter_vid_hamnen`, which follows the exchange model's rule: a letter, then at most 39 letters
  (a–z), digits or underscores. The bookmark can be changed under *More options* and must be unique in the plan. When areas are
  chosen, the new section can be linked to them at once.
- *Delete* removes the section and all its links, after a question.

### Areas

The edit bar above the map chooses where new objects go: a layer of the plan or a theme of the ÖP model. *Draw an area*, *Draw
a line* and *Draw a point* under the map draw on the map: click the corners and finish on the first corner, with a double click or with
*Finish the shape*. A corner placed near an existing corner or boundary is fixed exactly on it, and a corner on a neighbour's boundary goes into the neighbour too, so that they share it. Corners also snap to the corners and edges of the datasets shown over the plan (*Show on the map* in the
list), such as property boundaries and buildings; *Snap to other layers* under the map turns that off and on. While you draw, the
line under the map's buttons shows the measurements: a line's length, an area's area and perimeter, and the length of the
segment from the last corner to the pointer, computed as in *Measure* (see Measure in the plan). Shift locks the direction in steps of 15° from the last segment (the first from
north). *Exact input* in the bar gives fields for the corners: N and E in the plan's coordinate system and *Add the corner*, or a
length and direction (degrees clockwise from north) and *From the last corner*; for a point the coordinates become the point. A
layer takes only its own kind of geometry, and the themes Area and Plan geometry only areas. The new area
gets a new objektidentitet (UUID) and goes into the theme's table in the plan map's GeoPackage file, for example
`innehall_op_lis_point`, when the plan has no such layer yet.

Click an area and the inspector can change its content type from the list (the ÖP catalogue's values from the plan's GeoPackage
file, Boverket's land uses and the types the plan already has) or another one under *More options*, the name and the precision;
*Save* saves them. The shape is changed with the tools under the map.

The plan's counts of objects per theme and per layer are kept up to date.

### The tools under the map

In edit mode the toolbar under the map has the tools for the shapes after *Choose*. They are shown only while the plan is edited,
and below a width of 1100 pixels they gather in the menu *Edit*, so that the navigation fits. A tool that cannot be used just now
is grey, and the one at work is pressed; pressed again, or with Esc, it stops. The keys work when the map or the bar has the focus, not in a
text field.

| Tool | Key | Does |
|---|---|---|
| *Draw an area*, *Draw a line*, *Draw a point* | O, L, P | Draws a new object in the layer or theme chosen above the map. |
| *Shape from layer* | | The next click in a shape of a dataset shown over the plan, for example a property in the property map or an area of an older plan, makes the shape a new object in the layer chosen. Where several shapes lie, the smallest is taken. A property becomes the plan area with one click this way. |
| *Edit the vertices* | N | Lets you drag the corners of the object chosen. A corner it shares with its neighbours moves in all of them, and a corner put on a shared boundary goes into both. Alt and a click removes a corner. |
| *Move* | | Drags the objects chosen, one or several, to a new place. |
| *Reshape boundary* | | Draw a line from the edge of the area chosen, out or in, and back to the edge. The line takes the place of the edge between. The neighbours on the same level follow: what the area takes from a neighbour is taken out of it, and what the area lets go goes to the neighbour when only one neighbour borders it. It is all one step. |
| *Move boundary line* | | Click an edge of the area chosen and write how many metres to move it, positive outwards and negative inwards. The edge moves square to itself in the plan's coordinate system, that many metres on the ground (computed as in *Measure*), its ends slide along the edges before and after, and every neighbour's corner on the edge follows, so that a street is widened two metres in one go. |
| *Strip along edge* | | In a detailed plan: click an edge of the area chosen, and a property strip is put along the edge inside the area, for example prickmark four metres from the street. The width and the provision are chosen above the map while the tool is pressed, and the tool stays for the next edge. The width is metres on the ground, computed as in *Measure*. The strip's corners go into the area and the neighbours. |
| *Place the designation* | | In a detailed plan: the next click inside the area chosen becomes the place of its designation, kept with the area (in `egenskaper`, as `beteckningLage`). *Automatic placement* above the map lets the place go again. |
| *Split along a line* | | Draw a line across the area chosen. It is split along the line, which is extended straight out from its ends, and each part gets the area's attributes and links; the first part keeps the area's objektidentitet, the others get new ones. |
| *Hole* | | Draw a shape that is taken out of the area chosen, for example a hole in its middle or a corner of it. |
| *Remove holes* | | Removes every hole of the area chosen. |
| *Join* | | Makes two or more areas chosen one. It gets the attributes of the area chosen first and the links of them all, and the areas must share a boundary. |
| *Fill the gap* | | In a detailed plan: the next click in a part of the plan area with no use makes that part a use area. |
| *Remove* | Delete | Removes the objects chosen and their links, after a question. |
| *More tools* | | Opens a menu of the tools used less often, see [More tools](#more-tools). |
| *Snap to other layers* | S | Turns the snapping to the datasets shown over the plan off and on. |
| *Trace along edges* | T | While drawing: click an existing edge and then further along the same edge, and the new object follows the edge between, with all its corners. Off to begin with. |
| *Undo*, *Redo* | Ctrl+Z, Ctrl+Y | Undoes the last change, or does again the one undone; Ctrl+Shift+Z redoes too. A new change after an undo cannot be redone. |

Corners snap to corners, edges and the crossings of edges, for example where a use boundary crosses a property boundary. *Snap
within* under *More options* above the map chooses how close the pointer must be, from 5 to 25 pixels.

The plan's rules decide where a new area goes. In a detailed plan the use areas may not overlap and must lie within the plan
boundary (BFS 2020:6), and in a comprehensive plan the same holds for the land and water use. A new such area is therefore cut
against its neighbours and the plan boundary when it is drawn: draw it roughly over the neighbour, and it gets the neighbour's
boundary exactly, with no gap or overlap. Should it fall apart, the largest part is kept. Property provision areas, property
units and themes that may lie over others are not cut. A split, a hole and a reshape put their new corners into the neighbours
sharing the boundary.

The inspector has under *Corners* the corners of the object chosen as N and E in the plan's coordinate system. Write new values
and choose *Save the corners*; a corner shared with a neighbour moves in both, and all the corners changed are one step. A shape
with more than 200 corners is changed with *Edit the vertices*. With several objects of one kind chosen, uses or property areas in
a detailed plan or areas of one theme in a comprehensive plan, *Give all* under *The same provision on … objects* in the inspector
gives them all the provision or content type chosen, in one step.

In a detailed plan the map shows, while the plan is edited, the gaps, parts of the plan area with no use, with a dashed edge, and
the overlaps between use areas filled, both in the error colour. They are the gaps and overlaps the line above the map counts.

While *Edit the vertices* or *Move* is pressed, *Save the shape* and *Cancel* stand in the bar above the map. *Save the shape*, or
the tool once more, saves every object that changed as one step, and *Cancel* drops the change. Every shape drawn, moved, split,
reshaped, joined or removed is a step undone at once.

#### More tools

The menu *More tools* in the bar under the map has the tools used less often. What cannot be used with what is chosen is grey.
Every distance is metres on the ground, computed in the local SWEREF 99 zone as in *Measure*, and angles are degrees clockwise, as
on a map with north up. Each change is a step undone at once.

| Tool | Does |
|---|---|
| *Draw a rectangle* | Click a corner and then the opposite corner. The rectangle becomes a new object in what is chosen above the map. |
| *Draw a circle* | Click the middle and then the circle's edge; the radius is shown as you drag. The circle is kept as an area of 64 corners with the radius on the ground. |
| *Draw freehand* | Hold the button down and drag. The shape follows the pointer, and vertices closer than half a pixel to the shape are taken away. |
| *Zone round the object* | An area the distance you write round the object chosen, a point, line or area, for example a safety distance round an installation. The zone becomes a new object in what is chosen above the map and is cut by the plan's rules as an area drawn is. |
| *Rotate* | Turns the objects chosen the number of degrees you write, round the middle of them all. |
| *Move a distance* | Moves the objects chosen as many metres east and north as you write; negative numbers move west and south. |
| *Copy* | Adds a copy of each object chosen with its provision or content and links, moved as many metres east and north as you write. With 0 and 0 the copy lies on the original until you move it. |
| *Simplify* | Takes vertices away from the area or line chosen as long as no vertex lies further from the new shape than the tolerance. Vertices the object shares with neighbours stay, so that no gaps open. It suits boundaries taken from the property map with many vertices. |
| *Move the vertices in a rectangle* | Drag a rectangle over the object chosen. The vertices in the rectangle move as many metres east and north as you write, and the neighbours' vertices in the same place follow. |
| *Split into parts* | Makes each part of an object of several parts an object of its own with the same attributes. |
| *Join as one of several parts* | Makes two or more objects of one kind chosen one object of several parts, also when they do not border each other. |
| *Reverse the line* | Turns the line chosen the other way. |
| *Offset the line* | Moves the line chosen square to itself, positive to the left seen along the line and negative to the right. |
| *Extend or shorten at the start* or *at the end* | A positive number extends the line along its outermost segment, a negative one shortens it along the line. |
| *Split the line where you click* | The next click on the line chosen splits it in two; the second part becomes an object of its own with the same attributes. |
| *Join two lines* | Makes two lines chosen that meet at an end one. |

Vertices also snap to the midpoint of every edge while you draw and change shapes.

### Links

Areas are chosen as elsewhere in the plan view: a click, Shift-click, *Choose with a rectangle* or Shift and drag. With areas chosen in edit
mode the inspector has *Link to a position*, which links them to the position or section chosen in the list. From the section's
side *Link the selected areas* does the same, and *Unlink the selected areas* removes the chosen areas' links to the section.
In the inspector's list of the sections that concern the chosen areas, *Remove the link* removes the link.

A link made here is kept in `_section_links` with the section's type and the source `redigerad`. *Read the links again* and *Add
a file to the plan* keep the links and sections made here, but text changed in a section that a Word file has is read from the
file again. Export the plan as a delivery first when the changes are to be in the files.

### With AI

*Ask AI* in the plan view's toolbar opens the AI panel in the inspector, with the same providers and policy as for building models
(see [Ask AI about the model](cad-bim.md#ask-ai-about-the-model)). The model is chosen, the key tried and the status line shows what the
AI is doing as there (see [The key and the model](cad-bim.md#the-key-and-the-model) and [While the AI works](cad-bim.md#while-the-ai-works)). The panel has three modes:

- *Ask*: the AI reads the plan with tools and answers. It reads the plan's facts, the plan description's sections in order, the
  areas with their theme, content type, name and place, the links, what you have chosen on the map and the features of other
  datasets shown on the map. *Choose n areas on the map* chooses the areas the answer rests on. The AI cannot change anything.
- *Change*: the AI proposes changes to the sections, the areas and the links.
- *Build from brief*: the AI plans and builds the plan from the description, with sections such as the plan's purpose and
  positions, areas on the plan map and the links between them. When something essential is missing it asks in the panel.

The AI never changes the plan itself. In the modes *Change* and *Build from brief* it fills a change set of the plan's own edits,
the same as above. The panel lists the steps, with the text of the new and changed sections under *Show the text*.

- *Preview* tries the changes on a copy of the plan and draws the areas on the map: new green, changed yellow and removed red and
  dashed. A step that cannot be made is shown with its error, and the change set cannot then be approved.
- *Approve* makes the changes one step of the dataset's log, with the provider, the model and the questions. *Undo* under the
  map, or in the message shown, removes them at once.
- *Reject* drops the change set without touching the plan.

A change set that removes areas or sections is confirmed once more, and the AI may only remove something when you have asked for
it. The areas' shapes are given in the plan's coordinate system. The AI can also copy the shape of a feature of another dataset
shown on the map (the eye in the list of datasets), for example a detailed plan or a map layer, or of another area of the plan.
The shapes the AI draws itself are drafts: adjust them with *Edit the vertices* and *Move*.

What goes to the AI provider is the plan's facts, texts, names and places and the features of other datasets shown on the map that
the AI reads, after consent for the provider's host. The AI panel belongs to the tier BIM + GIS.

### Export as a delivery

*Export as a delivery* in the toolbar, and the format *Delivery: GeoPackage and plan description (ZIP)* in Export, download a
ZIP file with:

- the plan map as a GeoPackage file in Boverket's ÖP model 0.4: a content table per theme and geometry
  (`innehall_op_<tema>_polygon`, `_line` or `_point`, the area and the plan geometry in tables of their own) with Boverket's
  column names in SWEREF 99 TM, and the tables `oversiktsplan` (with the decision when it is known), `dokumentavsnitt` (a row
  per bookmark and object; a link to the whole plan points to the plan's objektidentitet), `avsnittsbokmärke`,
  `dokumentreferens_op` and `innehall_op_beror_annat_innehall`. Every link is written, whatever its source;
- the plan description as a Word file, one per document the sections are in: each section is a heading and its paragraphs
  inside a Word bookmark with the section's name;
- the plan's other files as they came, for example appendices, background material and metadata. The GeoPackage file the plan
  was read from is replaced, and the manifest is left out, since its checksums no longer hold.

The delivery can be imported again in Import and gives the same areas, sections and links.

## Open in QGIS

A plan or map layers can be opened in QGIS on your own computer and changed there, as a GeoPackage with every layer. It goes through
the [database bridge](kallor.md#the-database-bridge) started with `--allow-edit` (`-AllowEdit` in the PowerShell bridge); without the
flag, or when the bridge does not find QGIS, no button shows. Android and iOS have neither the bridge nor QGIS.

1. Start the bridge with `python tools/db_bridge.py --allow-edit` and connect it under Import → Database through the bridge. The
   bridge looks for QGIS in the usual places and takes the newest when there are several: on Windows `qgis-bin.exe` (or
   `qgis-ltr-bin.exe` for the long-term release) under `Program Files\QGIS …\bin`, on macOS `QGIS.app` in Applications and on Linux
   `qgis`. A QGIS elsewhere is given with `--qgis <path>`; given the launcher `qgis.bat`, the bridge takes the program `qgis-bin.exe`
   beside it, since a batch file runs in a shell.
2. Open the plan or map layers in Process and press **Open in QGIS** in the toolbar. The bridge writes the GeoPackage into its own
   work folder and starts QGIS with a small startup script that adds every layer of the file, the tables without geometry too (the
   provisions, for example), in a group named after the file.
3. Change the layers and save the layer edits in QGIS as usual. The app looks in the bridge every other second and after each save
   asks whether the file becomes a new version of the dataset, with how many objects the saved file has and how many the dataset has now.

This is what QGIS gets:

- A plan that came as a GeoPackage, from RITA PLAN for example (Rita Detaljplan or Rita Översiktsplan), gets its own file as long as
  the dataset still holds what the file holds. When the plan has been changed in the app since, the app writes the plan as a
  GeoPackage instead, so that the changes are in QGIS too, and says so.
- A Swedish detailed plan that came another way, as a delivery file to NGP for example, is written in Rita Detaljplan's model with
  the national specification's field names: the plan boundary in `detaljplan`, the areas, lines and points in `anvandning_yta`,
  `egenskap_yta`, `egenskap_linje` and `egenskap_punkt` (provisions on the same geometry share one area) and the provisions in
  `bestammelse`, in SWEREF 99 TM. Administrative and transitional provisions have no place in that model; they are left out of the
  file and kept as they are.
- A comprehensive plan is written as the plan map of its delivery, in Boverket's ÖP model 0.4 (see [Export as a
  delivery](#export-as-a-delivery)). Underlag is kept as it is.
- Map layers that came as one GeoPackage get their own file, else a table per layer with the features' own ids.

When you answer **Take in as a new version** the app reads the file as an import would and replaces the dataset's objects with the
file's, as a step in the history that you can undo; the step is not in the recipe. Nothing is merged. When the plan's own file was
opened, the original file is replaced too, so that *Upload to the CDE's geodata* sends the new file; *Compare versions* works as
usual. The question warns when the dataset changed in the app meanwhile, when objects the file lacks are kept and when a `-wal`
file with changes lies beside the file. *Not now*, **Take in the latest save** and **End the edit** work as for [FreeCAD and
Bonsai](cad-bim.md#open-in-freecad-and-bonsai).

QGIS is started with `OGR_SQLITE_JOURNAL=DELETE`, so that a save writes the whole GeoPackage and no changes stay in a `-wal` file
beside it. The bridge starts only QGIS, without a shell,
and the app can never name a program, a command or a path; the file name is cleaned and the file always lands in the bridge's work
folder, which is removed when the edit ends and QGIS is closed, or when the bridge stops.

### The same look in QGIS

The app sends a layer style (QML) with each layer of the plan's GeoPackage, written from the app's own symbols, so that the plan
looks the same in QGIS as in the app:

- **Detailed plan:** the plan's boundary with the plan map's dashes and dots, the uses filled with the app's shades of Boverket's
  colours (a rule per colour name in the field `farg`) and the use boundary's dash, prickmark, korsmark and ringmark as point
  patterns as dense as in the app (by the field `symbol` or the designation), the property boundary's dash, utfart and stängsel as
  circles along the line and the cross of the zero level. The designations are written as in the app, a use's in bold 15 px and
  the properties' in 12 px with a white halo. Boundary types that follow only from how areas meet (the secondary property boundary,
  the two property boundaries together and a lower boundary hidden under a higher one) and indices below the line show only in the
  app.
- **Comprehensive plan:** each table of the ÖP model gets the same fills, hatches (line patterns with the same angle, spacing and
  width as the app's), dashed edges and point shapes as the plan view, with a rule per category on the table's fields
  `innehallstyp_varde` and `anvandningsstatus`. A layer in another model gets the symbol most of its objects have.
- The measures are screen pixels (QGIS's unit *Pixel*), as in the app, so that the map looks the same at every scale on the screen.
- Map layers of the kind *Map layers* and Nordic plans get no style; QGIS shows them in its own colours.

## Coordinate and height systems

Detailed development plans to NGP are made in SWEREF 99 TM or in the municipality's local SWEREF 99 zone with heights in
RH 2000, and the file names both (`koordinatsystemPlan` and `hojdsystem`). Comprehensive plans are usually in SWEREF 99 TM.
The inspector shows the plan's coordinate system and, for a plan with heights, the height system; a GeoPackage file names no
height system, and the inspector then says so.

The plan map is drawn as a web map (Web Mercator with north up, where OpenStreetMap or map tiles from OGC API – Tiles can be the background) or in the plan's
own system: choose it in the toolbar, for example *SWEREF 99 16 30*. The grid's north is then up as on the plan map, and
every object lies at its coordinates. The background can then come from a WMS service that offers the same system: choose
*WMS service* as background map and give the address and layer (*Read layers* fetches the service's layer list and says
when the layer lacks the system). OpenStreetMap exists as a web map only. The background is fetched after consent, like
other background maps, and *Save as map view* saves a web map.

A detailed plan shown the first time in Process is drawn as on the plan sheet: in the plan's own system with north up,
with the plan and 30 % of its surroundings in view. The background map is the one you chose last for the same system, in
grey and toned down so that the plan's colours show, when it can be drawn without the app asking; otherwise the plan is
drawn without a background. *Show background map* in the toolbar adds the one you chose last for the system, or
OpenStreetMap on a web map, and asks for consent when it is fetched; when there is none, the choice of background map opens
in the left panel. A background map you choose there yourself is shown in its own colours. What you chose is kept per
plan and applies when you come back.

When the plan names no coordinate system the app assumes one: the municipality's zone cannot be known, so it is the
country's system (SWEREF 99 TM in Sweden). The app warns about it, and in the left panel you choose another under *The
plan's coordinate system (assumed)*. The choice is kept with the plan and is also used when the plan sheet is exported.

A plan in a coordinate system the app cannot convert is read with all its objects, but the objects are not drawn, since
they would land in the wrong place: Import and the inspector say which system the file names, and the objects are listed
under *objects without a place on the map*. Which systems the app converts is listed in [kartor.md](kartor.md#coordinate-systems).

## Plans from planning tools

Plans drawn in a planning tool are read like all plans of the same kind, whichever tool made them. One example is [Rita Detaljplan and Rita Översiktsplan](https://github.com/ritaplan), plug-ins for QGIS. What they save and deliver opens like this:

| File | Opens as |
|---|---|
| The detailed plan's delivery file to NGP (JSON, Detaljplan 4.1) | Plan map with designations and colours from the catalogue |
| Detailed development plan in GeoPackage with the national specification's field names | Plan map with the plan's own designations and colours, the motives and the heights |
| The comprehensive plan's delivery file to NGP (JSON, Översiktsplan 2.0) | Comprehensive plan per theme with its decision |
| Comprehensive plan in GeoPackage (Boverket's database model 0.4) | Comprehensive plan per theme with decision, links and the plan document's sections |
| Archive package (folder or ZIP file with `metadata/PREMIS.xml`) | The plan from the folder `content` with the documents, and the check of the files |

Drop the file in Import, or fetch it with *Web address* when it is on the web (for example a plan the municipality publishes); a file without an extension is recognised by its content type. An archive package is dropped as a folder or as a ZIP file: the app reads the plan from the folder `content` (the GeoPackage first, else the delivery file), keeps the package's files with the plan and compares each file with its checksum (SHA-256) in `PREMIS.xml`. The inspector shows under *Archive package* whether the files match, which have changed or are missing, and opens the documents (plan map and plan description) in a new tab. Only PDF files and pictures (PNG, JPEG) whose extension and content agree open in a tab; other files in the package, such as XML, HTML and SVG, are downloaded instead. A place that points outside the package is not checked and never read. An ordinary folder with the plan's GeoPackage and text document can become one plan (see below); switched off, the documents are opened on their own, as documents.

## A digital comprehensive plan in several files

A digital comprehensive plan is often delivered as a folder, a ZIP file or a few files: one or more GeoPackages (the plan
map in Boverket's ÖP model and perhaps planning data), one or more Word files (the text document and appendices) and
sometimes a `manifest.xml` and a `metadata.xml`. Drop the folder, the ZIP file or the files in Import. The step that sorts
the files then has the choice **Digital comprehensive plan (all files as one plan)**. It is on when a GeoPackage follows
the ÖP model or links its objects to the text in another way (see [How the links are read](#how-the-links-are-read)); off, each
file is imported on its own as before.

On, all the files become one dataset of the kind plan:

- **The files are recognised by their contents**, not their names: a GeoPackage by its SQLite header and its tables, a
  Word file by its parts in the ZIP file and a manifest or metadata file by its root element. Each file is kept in the plan
  with its role: *plan map* (the GeoPackage in the ÖP model, else the one that links its objects to the text), *background material*
  (other GeoPackages), *text document* (the Word file the GeoPackage refers to by name or link, else the only one or the one
  with most of the plan's bookmarks), *appendix* (other Word
  files and PDF files), *manifest*, *metadata* and *other*.
- **Every layer with objects** becomes rows of the plan. The column `lager` says which table of the GeoPackage the row
  comes from and `fil` which file. The layers are recognised by `gpkg_contents` (value lists and link tables are no layers),
  with their names from there. Empty layers are left out. Layers with the endings `_point`, `_line` and `_polygon` are read,
  and so are `_punkt` and `_linje`.
- **The text document's sections**: every bookmark in the Word files becomes a section with its text, also when the
  bookmark spans several paragraphs, and the nearest heading before it. The GeoPackage links the bookmarks to the objects on
  the map, see [How the links are read](#how-the-links-are-read). A ställningstagande (the municipality's position) can
  concern several areas, and an area can have several sections. A section can also concern the whole plan. The section type
  (for example *Ställningstagande*) is read from the GeoPackage, by the ÖP catalogue's id or by its name.
- **Manifest and metadata** have no formal role in an ÖP delivery. They are read when present and never required. The
  plan's facts are always read from the GeoPackage. Checksums in the files (SHA-1, SHA-256, SHA-384 and SHA-512) are
  compared with the files; other algorithms, such as MD5, are said not to be checked.
- **Warnings** are kept with the plan and shown in Import before the import. Examples are a bookmark the GeoPackage names
  but the text document lacks, a text document the GeoPackage refers to but that was not delivered, a checksum that does
  not match and bookmarks whose names do not follow the exchange model's rule. Such a bookmark is read all the same. The
  warnings also say how many links were read, see below.

### How the links are read

Boverket's model links an object to a bookmark in the table `dokumentavsnitt`. Files from other tools, or written by hand or by
an AI, do it in other ways. The app reads the links in this order, and a weaker source only adds links for objects that no
stronger source has linked:

1. **The ÖP model's `dokumentavsnitt`**, also when its columns have other names, for example `objekt_id`, `omrade_id` or
   `objektidentitet_omrade` for the object and `bokmarke` for the bookmark.
2. **Another table of links**: a table with a column for the object's id and one for the bookmark or section, for example
   `objektreferens` with `objekt_id` and `identitet_i_dokument`.
3. **Columns on the areas** that name their bookmarks or positions, for example `bokmarke`, `stallning_id`,
   `stallningstaganden` or `avsnitt`, with one or more values separated by commas or semicolons.
4. **The text**: areas a section names, such as "Kopplade områden: Trossö, Lyckeby" or "gäller områdena A2 och A3". Only
   sections that no other source links are read this way. These links are inferred and shown as *Named in the text*, never as
   links from the files.

Ids are compared without braces, quotes and spaces and regardless of case. An object is found by its id, its other id columns,
`<layer>:<fid>` or a table that gives the layer and feature of each id (such as `kartobjekt`). An object without an object
identity gets `<layer>:<fid>` as its id. A bookmark is found by its name, regardless of case, without a prefix such as `op_`, or
by its heading. A table of the positions' text (such as `stallningstagande` with bookmark and text) makes the sections positions
and gives their text when the Word file is missing, and a table of keys and values (such as `planmetadata`) gives the plan's id,
municipality and status.

The plan's warnings and the *Files* tab say how many links were read and from where, how many areas and positions have no link
and, when the plan has none, why: no text document, no table of links, no columns on the areas, no names in the text, or ids
that no area has.

### The tables and files added later

The sections are in the table `_sections` (avsnitt, dokument, rubrik, text, typ, ordning) and the links in `_section_links`
(avsnitt, objektid, dokument, typ, kalla). An empty objektid is the whole plan, and kalla says where the link was read: modell,
tabell, attribut or text. Both can be read with SQL in Analyse. A GeoPackage in the ÖP model imported on its own with *The whole comprehensive plan as a plan* gets the same tables,
with the headings from the GeoPackage, and a warning that the text document is missing. A text document added to the plan
later is read the same way, and the sections and links are made anew; one with the name of a document in the plan replaces it.

Nothing in the files runs and nothing is fetched. Macros in a Word file are never run, links to other places are not
followed, and the text is only ever shown as text. An XML file with a document type declaration (DOCTYPE) is not read. Nor
is a part of a Word file that unpacks to more than 64 MB.

## The Plan tab in Analyse

A plan gets the tab **Plan** after Regex:

- **Summary**: the plan's facts, the number of objects per type, the state of the catalogue references and the plan's use area.
- **Provisions**: every provision as a table with designation, formulation, category, value, code and catalogue
  state; can be saved as a dataset or downloaded as Markdown. For a comprehensive plan: the contents per theme.
- **Areas**: area per use (sum of the polygons, computed in SWEREF 99 TM) and share of the plan's use area.
- **Catalogue check**: every catalogue reference is looked up in the catalogue: in force, replaced (and by what),
  expired, unknown or missing, and whether the formulation follows the catalogue's template.
- **Search the catalogue**: free-text search among the catalogue's 3,700 provisions filtered by type, use form and
  validity; the result can be saved as a dataset.

## Check the plan

In the mode Check the plan is checked as soon as you choose it. The findings are on cards, and a chosen finding shows its objects in
the inspector; an object opens in the plan view.

- **Detailed plan, Planbestämmelsekatalogen:** provisions without a catalogue reference, with a reference that does not exist, that
  are replaced or have ended, and wordings that do not follow the catalogue's template (the same check as the tab Plan in Analyse).
- **Detailed plan, structure per BFS 2020:6:** use areas outside the plan boundary, parts of the plan area without a use, use areas
  that overlap, property areas outside the use areas, property provisions not linked to a use provision or linked to a use whose
  area they do not lie in (BFS 2020:5 ch. 2 § 7; a warning, so that older plans without the link do not fail), provisions without
  an area and a designation that stands for two different wordings. The areas are compared in SWEREF 99 TM with a 5 cm tolerance
  at borders; gaps are counted on a grid of points over the plan area.
- **Overlaps:** per Lantmäteriet's guidance to the national specification for detailed plans (3.2.4–3.2.5) the provisions'
  geometries may overlap wholly or partly, and they apply together there. What must not be there is small unintended overlaps and
  gaps between provisions that should share a border. So:
  - uses with the same geometry are one area with several uses (BD, for example) and no finding;
  - uses whose heights do not meet do not overlap;
  - an overlap under 5 m², or narrow for its length (more than 20 times as long as it is wide), fails as likely unintended;
  - a larger overlap between use areas is a warning: both uses apply there, and the finding suggests making the common part one
    area with several uses or letting the areas share a border.

  The overlap's area is counted on a grid of points where the areas meet.
- **Comprehensive plan:** each of the themes of Boverket's regulations (BFS 2024:2, tables 1–14), with its number of objects or said
  missing, objects without a category and objects outside the plan's boundary.
- **Comprehensive plan, ÖP catalogue:** the content types are checked against the version of ÖP-katalogen that was in force when
  the plan began (`datumPaborjat`), since a plan may go on in that version. The finding says which version it was and which is the
  newest. A content type the version lacks is given the name it has there when a later version renamed it (the categories are
  known by their UUID), the version it came in, or said unknown. Without the date the plan is checked against the newest version.

## The catalogue of plan provisions

The app ships an embedded copy of Boverket's Planbestämmelsekatalogen (open data; release 20251201) so that lookups,
colours and the catalogue check work without the net. The source must be named: Boverket and
Planbestämmelsekatalogen. The catalogue is also a source in Acquire (*Boverket Planbestämmelsekatalogen*): look up a
provision by its UUID, list releases, colours, use forms, categories and symbols through Boverket's open API. The copy
is refreshed with `python tools/plan_catalog.py` before a new release.

## The ÖP catalogue

The app also ships an embedded copy of Boverket's ÖP-katalogen in every published version (0.1 to 2.4), with each category's
UUID, level and name per version (CC0 under the terms of use of the API service; name Boverket and ÖP-katalogen as the source).
It is used to check a comprehensive plan against the version in force when the plan began. The catalogue is also a source in
Acquire (*Boverket ÖP-katalogen*). The copy is refreshed with `python tools/op_catalog.py` before a new release.

## Plans from the other Nordic countries

The app also reads the neighbours' digital plans and draws them as plans in each country's map colours (the shades
are the app's; the column `farg` carries the colour name). Boverket's catalogue applies to Swedish plans only, so the
Plan tab shows summary, provisions and areas for these.

| Country | Detailed plan / comprehensive plan | How to get them |
|---|---|---|
| Denmark | lokalplan (sub-areas, building fields) / kommuneplanrammer | The source *Plandata.dk (WFS)*: **Fetch plan** with a planid or plan number fetches the local plan with its sub-areas and building fields; a layer (such as kommuneplanrammer) is fetched as a map and kept with *Save as comprehensive plan*. GeoJSON files from Plandata are recognised by their contents. Colour per general use: housing yellow, business purple, centre brown, recreation green, public purposes blue, technical facilities grey, summer houses orange, rural light green. |
| Finland | asemakaava / yleiskaava | A plan in the national plan data model (Ryhti JSON with `planObjects` and `planRegulationGroups`) is imported as a file: the plan objects' use regulations get the map letter (AK, VP …) from the code list RY_Kaavamaarayslaji (embedded copy) and the Finnish plan map colours; other regulations become property provisions. The source *Ryhti kaavatiedot* gives the plan index (valid and pending plans with links to the documents) as table and map; Helsinki's avoindata WFS has the city's plan index and plan units. |
| Iceland | deiliskipulag / aðalskipulag | The source *Skipulagsstofnun skipulagsgögn (ArcGIS)*: **Fetch plan** with the plan number fetches boundary, lots, building rights, restrictions and transport (five layers); `ask:` before the number fetches a master plan with its land-use classes (ÍB, M, VÞ …). A GeoPackage per Skipulagsstofnun's template is imported whole with *The whole plan as a plan*. |
| Norway | reguleringsplan / kommuneplan | Vector data needs a Norge digitalt agreement: download the plan as GeoPackage, SOSI or GML from Geonorge or the municipality and import it whole (the tables or feature types RpOmråde, RpArealformålOmråde, RpBestemmelseOmråde, consideration zones and more). The SOSI file is read in its character set (UTF-8, ISO 8859-10, ND7 and more), its coordinate system (KOORDSYS 21–25 = EUREF89 UTM 31–35), with curves turned round, holes and arcs; in plan GML 5.0 the plan's name and id come from the Arealplan object; the original file is kept with the dataset; the arealformål codes get names from the embedded code list and colours per main purpose (buildings yellow, centre brown, business purple, transport light grey, green structure green, LNFR light green, sea blue). DiBK's WMS `https://nap.ft.dibk.no/services/wms/reguleringsplaner/` can be a background in the map view. |

Coordinates in ETRS89 UTM 32–35, ETRS-TM35FIN, the Finnish GK zones and ISN93 are converted to WGS 84. Limits: Ryhti
holds plans approved from 2024 (nationwide from 2029); Icelandic plans before 2025 have only a boundary; Plandata stores
provisions as codes and numbers, not as text.

## Limitations

- The 3D view has a flat ground; heights above the zero plane are shown flat until the app has a height model (see [The plan in 3D](#the-plan-in-3d)).
- Boverket's colours are named in the regulations; the shades in the app are its own. Symbol designations (dotted
  land, crossed land and others) are drawn as outlines with the designation, not with Boverket's symbols.
- Provision descriptions, planning materials and decision documents come along only as text (motives) or as facts in
  the plan's metadata; the documents are not fetched.
- Areas are planar computations in SWEREF 99 TM; for plans in local zones the error is negligible.
- Lantmäteriet's detailed-plan API requires a key; the search and the fetch from it are tested against the specification's
  examples (version 2.2) with the app's own test data, not against the real service. Whole plans from Sundsvall's WFS are
  tested against the service.
- A section without a link gets no section type in an exported GeoPackage file, since the ÖP model keeps the type on the link;
  its heading and text are in the Word file.
- The export writes the sections one after another; sections whose bookmarks overlapped in the original document then repeat text.
- Decision documents, background material and external references in the original GeoPackage file are not exported, only the
  decision's diary number and dates.
