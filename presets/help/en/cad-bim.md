# CAD and BIM: building models and drawings

Dataspatium opens building models in IFC and drawings in DXF as a kind of dataset of their own. The model is drawn in 3D,
the building elements become a table, and properties and quantities can be searched, counted and exported. Everything
happens in the browser: the file never leaves the computer. The original file is kept in the dataset and travels with
bundles and backups.

## Opening a model

Drop an `.ifc`, `.ifczip`, `.ifcx` or `.dxf` file in Import. The facts of the file are shown (schema, project, program, storeys and
counts per type), and *Import* creates the dataset. IFC2X3, IFC4 and IFC4X3 in STEP format are supported. A model of about
50 MB takes around a quarter of a minute to import and then opens in a few seconds.

### IFC5 (IFCX)

An `.ifcx` file (IFC5, still a draft at buildingSMART) is read with IFClite's IFCX reader and made an IFC 4.3 file, so that the
tables, the 3D view, the checks and the Python tools work as for other models. The IFCX file goes with the dataset as an attachment,
and the facts show that the model comes from IFCX. The reader (8 MB) is fetched the first time as a component from the app's own
address on GitHub Pages after your consent, checked against its SHA-256 and is then in the list of components; it is not in the ZIP.
The file is never sent anywhere: it is read in the browser, and schemas the file points to are not fetched.

What comes along is written on IFC's own places: the project, sites, buildings, storeys and spaces, the elements with their class,
triangles and colours, the properties (IFCX's properties under `bsi::ifc::prop` become the class's `Pset_…Common`), the quantities,
the materials, classifications with code and address, and the georeferencing. A class the reader does not know becomes
`IfcBuildingElementProxy` with the class as object type. Types, openings and point clouds are counted but not written. The same
IFCX file gives the same GlobalIds every time. The author in the IFCX file's header is never written in.

## Large models from the server

A model too large to read in the browser can be fetched from Dataregium without the IFC file. In the source's file list under
*Import → OpenCDE*, a model has the button **Large model** when the server has the geometry API (`ifc_geometry`). Choose the level
of detail: *The whole geometry* gives the elements' meshes, *Boxes per element* just a box each for a quick overview. The app fetches the
geometry as binary glTF, reads it in a background thread and makes a model dataset with a row per element (id, GlobalId, class, name
and storey from the server's named queries). The geometry is kept with the dataset, so the 3D view, highlighting, selections and issues
work as for a model from a file. Properties and quantities do not come along, and what needs the IFC file, such as the clash check in
the app and the export of the original, is missing; the server's clash test and queries work as usual. The card in Manage shows
*Geometry: From the server*. **Read on the server** in the inspector fetches the chosen element's attributes from the server, and its
properties where the server gives them; nothing is fetched until you press it. The properties come in the server's order, the
occurrence's before the type's; a list value is shown as a list, and a compound value (bounds, table, reference) is said to be one.
When the server has not sent all the properties, it says so below them.

## 3D meshes without IFC

3D meshes from OBJ, STL and glTF become models in 3D without an IFC file, one element per object (in glTF per node with a mesh) (see [format.md](format.md)). City
models from CityJSON and CityGML and terrain models from LandXML do too when you switch on *As a 3D model* in the import step: in CityJSON and CityGML each
city object becomes an element with its attributes as properties, at the level of detail (LoD) you choose, and in LandXML each TIN
surface an element with its points, triangles and lowest and highest height as properties. The surfaces are kept as
binary glTF with the dataset and drawn as a model from the server: the 3D view, highlighting, selections, hidden elements and the
export to glTF work, while quantities, the IFC tools and the clash check in the app are not there. The file read is kept with the
dataset and exported as *The original file*. Coordinates far from zero (a coordinate system's metres) are moved near zero before
they are drawn, and the move is in the model's facts (`origin`). The card in Manage shows the format, for example *LandXML 1.2*.

## Point clouds

LAS files (`.las`) become models of points in 3D, a part per class, instead of a table of millions of rows (see
[format.md](format.md)). The table has a row per class with the class's number (the column klassificering) and name, and the
properties number of points, points shown and lowest and highest x, y and z in the file's coordinate system. The 3D view draws the
points two pixels wide whatever the distance. A click chooses the class under the pointer, a row in the table marks the class's
points, and a class can be hidden and coloured as an element; a double click turns about the point nearest the pointer. The colour
is chosen when the file is read: RGB, else class, else height, and the model's facts say which. At most 2 million points are shown;
more are thinned evenly (every nth point), and the facts say how many are shown of how many. The points export as glTF with points
and colours. Quantities, the IFC tools and the clash detection are not available for point clouds. LAZ is unpacked with laz-perf, which is fetched after consent the first time (see
[format.md](format.md)).

## The model in Process

Here you read the model: the views, the table, the filters and the facts. The form is changed in the mode *Draw*, which has the same
views; the button *Draw* at the top of the view opens the model there with the same thing marked.

The model opens in a frame without margins, like the plan map: the name with the tabs *3D* (*Drawing* for a DXF drawing) and *Table* and the buttons at the top, then the 3D view with its bar. Drag to turn, scroll to zoom towards the
pointer, and drag with the right button or with Shift to move; on a touch screen one finger turns, and two pinch and move.
Double-click an element to turn about that very point. *Fit to all* in the bar under the view shows everything shown; the odd object far from the
building is not counted. More ways to look at the model are under [Views and the keyboard](#views-and-the-keyboard).

- **Select**: click an element in the model, or a row in the *Table* tab or in the table that *Detach* lays over the view
  (see [Process](bearbeta.md#documents-images-and-maps)). The selection follows, and the inspector shows the
  type, storey, material, classification, properties and quantities, and the surface and volume measured on the geometry.
- **Filter**: choose a type or a storey, or search for a name, material or property; the model shows the selection.
  When the model has them you can also choose a system (IfcSystem, such as IfcDistributionSystem and IfcBuildingSystem, through
  IfcRelAssignsToGroup), a party (an IfcActor through IfcRelAssignsToActor, by its organisation's name, else the actor's designation
  or role, never a person's name) and a status (Status in the element's or its type's Pset_*Common, such as NEW, EXISTING and
  DEMOLISH). *See-through* shows what the filter leaves out see-through instead of hiding it, so that the selection is seen in its setting.
- **Table**: the tab with every column as an ordinary table with all the tools of Process, the element chosen as the row marked.
- **Save as chart**: the view with its filter and camera angle becomes a chart in Visualise.
- **Colour by status** in the inspector: the elements are coloured by Status in their Pset_*Common, new green, existing from the
  palette, demolish red and temporary amber, and other values the project uses, for example a production status, from the palette.
  The legend shows the count per value. Elements without a status keep their colour, and the model does not change.

The geometry is computed from the original file the first time the model opens in a session, and it is used only for
drawing and measuring. The tables remain even if the computer has no WebGL, and a message then replaces the 3D view.

### Views and the keyboard

- **The view cube** in the corner turns with the model. Click a face to see the model from above, the front, the right, the
  back, the left or below, and the button under the cube to see it from above at an angle. The front view looks along the
  model's Y axis, that is north when the model is drawn with north up. The views show what the filter shows.
- **Orthographic view**: the button with the square switches between perspective and an orthographic view, where elements do
  not shrink with distance. The view from above becomes a plan and the front view an elevation. A chart and a viewpoint keep
  which view it was.
- **Section**: the button with the layers opens the section in the inspector. Drag the sliders for east–west, south–north and
  height to cut away what lies outside a box, or choose a storey under *Section at storey* to see it from its floor up to 1.2 m as
  a plan. *Remove the section* shows everything again. The section goes along with a chart and a viewpoint, and a viewpoint from
  another program shows its section.
- **Zoom to marked** shows the marked elements, and **Show only marked** hides everything else so that you can turn around
  them; click again to show everything.
- **The keyboard** works when the 3D view has focus: click in it or go there with Tab.

| Key | Does |
|---|---|
| Arrows | move the view in small steps |
| Ctrl or Shift and the arrows | turn |
| + and − | zoom |
| F | zooms to the marked |
| Home | shows everything |
| 1–7 | from above, front, right, back, left, below, from above at an angle |
| O | switches the orthographic view |
| R and Shift+R | turn the model clockwise and anticlockwise |
| Esc | clears the choice |

Under the 3D view is the same slim bar as under the plan map: pan left, right, up and down, zoom in and out, *Fit to all*, turn
clockwise and anticlockwise about the vertical axis, *Choose* (gives the 3D view the keyboard; click an element to choose it),
*Choose with a rectangle*, *Mark several* and *Clear the choice*. Every button has a tip with its shortcut. The buttons move a third
of the view, while the arrows in the 3D view move in small steps. A DXF drawing has a bar of its own without turning and choosing
tools: pan, zoom, *Fit to all* and *Clear the choice*.

At the top of the inspector is the list *Pointed out and chosen*, as on the plan map. When you click with *Choose*, everything under
the point through the whole model is listed, as in a section, what lies nearest you first. The nearest is chosen and ticked.
*Choose with a rectangle* makes the next drag draw a rectangle instead of turning the view, and everything the rectangle touches,
also what lies behind, is listed and chosen. Tick something to choose it as well and untick it to let it go; the list stays. With
*Mark several* or Shift what you click is added, and the list grows. What a filter hides is not listed, and a section cuts the list
as it cuts the picture. A new click gives a new list, and Esc or *Clear the elements* empties it. When one element is chosen its
facts are shown under the list.

**Choose similar.** Beside *Change* for a chosen element is the menu *Choose similar*. It chooses every element that shares something
with it: *Same class*, *Same type* (class and type name), *Same material*, *Same storey*, or the same value of one of its properties
or quantities (up to 15 are in the menu, for example Qto_WallBaseQuantities.NetVolume). A choice the element has no value for is
greyed out. Only what the filter shows is chosen, and a note says how many. The chosen elements are listed in *Pointed out and
chosen* and can then be changed together with *Change the marked*, used in *Model* or become a selection
with *Use as selection*.

**Detail level for large models.** Below the model's facts in the inspector, *Detail level* chooses whether the smallest parts are
drawn: *All details*, *Without the smallest parts* (elements smaller than 2 pixels on the screen) or *Only larger parts* (from 6
pixels). The graphics card leaves the parts out in every picture from the element's bounding sphere and its distance to the camera,
so that screws, fittings and small installation parts far away cost nothing, and they come back as you get closer. What is not
drawn cannot be chosen in the view either. A model with more than two million triangles starts without the smallest parts. This
holds for models from a file and large models from the server.

**Geometry: the IFC engine or IfcOpenShell.** For an IFC model from a file, *Geometry* in the inspector chooses who makes the
triangles. *The IFC engine* (IFClite or web-ifc, see below) is fast and is used from the start. *IfcOpenShell* also makes what the
engine misses, for example kerbs and courses swept
along an alignment in IFC4X3, but it starts Python (after consent the first time the components are fetched) and takes longer.
Measuring, filters, choosing, sections and quantities work the same with both. When the model lies far from the origin, as in
SWEREF 99, it is moved near the origin for drawing without losing precision, and the coordinates in the view are still the model's.
Elements that IfcOpenShell could not make are counted under the choice. The choice holds for the dataset until the app is closed.

**IFC engine: IFClite or web-ifc.** The app has two geometry engines, and both come with the app. IFClite, which also reads IFC5
(IFCX), is the default; web-ifc stays as a choice while the two are tried in practice. Under *Manage → Workspace → Components →
More options*, *IFC engine* chooses which one makes the triangles in the 3D view, clash detection, duplicates and plans. Some
files are still drawn differently: bodies in a context for plans (Plan) are drawn by web-ifc but not by IFClite. The card
**Compare the engines** in Check makes the model's geometry with both and shows time, elements, triangles and
memory side by side, and the elements where the engines differ: drawn by one only, in another box (more than 2 mm apart) or with
another area or volume (more than 1 %). The choice and the card go when web-ifc goes.

IFClite splits a large file (from 40 MB) over several workers at once, at most four, as many as the computer's cores and memory
allow: the file is read through once and the jobs are dealt out. Each worker takes about three times the file's size in memory, so
on a building services model of 176 MB four workers took 6–8 seconds against 13–14 with one, and web-ifc took 8–9. With IFClite
chosen there is also *Detail of curved surfaces*: *Coarser, faster* gives fewer triangles in pipes and cylinders (on the same model a
fifth fewer and a second or so faster). The change applies the next time a model is drawn.

The summary of an IFC4X3 model shows the road, bridge, railway or marine facility when the model has no building, and lists its
elements, for example IfcCourse and IfcKerb.

**glTF and OBJ through IfcOpenShell.** In Export an IFC model from a file can also become *The 3D model as glTF with its elements
(IfcOpenShell)* or *The 3D model as OBJ (IfcOpenShell, ZIP)*. Both start Python and make the geometry with IfcOpenShell, so that
elements along an alignment come along too. Every element becomes a node of its own in glTF or a group in OBJ named by its GlobalId,
in glTF with the IFC class and the name as extras, and with a part per material and colour; OBJ's materials are in a .mtl file beside
it in the ZIP. Y is up, as the formats expect. When the model lies more than 10 km from the origin, as in SWEREF 99, it is moved by
whole kilometres so that the millimetres are kept, and the move is written in the file: in glTF under `asset.extras.dataspatium.offset`,
in OBJ on the first line. The usual glTF export, a part per colour as in the 3D view, remains and needs no Python. A large model from
the server and a 3D mesh without IFC have no IFC file, and then the choice says what it needs.

**Walk and fly.** The list *Movement* in the model's head switches between *Turn* (as above), *Walk* and *Fly*. When you walk the
camera stands at eye height, 1.6 m over the floor below it, and follows the floor when its height changes: W, A, S and D or the
arrows walk and turn, Shift runs, and a drag with the mouse looks around. From outside you start on the lowest floor in the middle
of what is shown, from inside where the camera stands; "the middle" is reckoned on most of the elements, so that a lone element
far away does not put you in the empty space beside the house. Should the model still be gone, press F (*Fit to all*). When you fly you move freely, and E rises and Q sinks. Walls do not stop
the camera. Back in *Turn* the view goes on the way you looked.

### Spreadsheet

The menu *Spreadsheet* in the model's head takes the elements out to a spreadsheet and reads back what you changed there, matched
by GlobalId.

**To spreadsheet** saves an Excel file (*To spreadsheet (CSV)* a CSV file with semicolons and decimal commas, as Export does) on
your computer. It takes the chosen elements, and when none is chosen all that the filter shows; the menu says which. Each element
is a row: first `guid` (the GlobalId), then `typ` (the class), `namn` (name), `beskrivning` (description), `objekttyp` (object
type), `tagg` (tag) and `vaning` (storey), then a column per property with the set and the property's name, such as
`Pset_WallCommon.FireRating`. A property from the type shows where the element has none of its own. Columns in square brackets are
not read back: `[typnamn]` (the type name), the quantities (such as `[Qto_WallBaseQuantities.NetVolume]`) and the parts of a complex
property.

**Read back** opens a dialog where you choose a file (Excel, OpenDocument or CSV) or a table of the workspace. The rows are compared
with the model as it is now, and a line says how many elements change, in how many steps, how many are unchanged and how many rows
have a GlobalId the model lacks (they are skipped, as are rows without a GlobalId). *Add to Changes* puts the steps in *Changes*,
where you preview and approve them as other modelling; the model changes only when you approve.

- An empty cell, "–" and "NA" change nothing, so a property or a name is not removed from here.
- A changed class becomes `change_class` (the GlobalId is kept), a changed name, description, object type or tag `set_attributes`,
  a changed storey `assign` and changed properties `set_properties`. Elements that get the same values in the same set share a
  step, with at most 500 elements per step.
- A number stays a number where the property was a number (decimal comma or decimal point). TRUE, FALSE, sant and falskt become yes
  and no. A new column with a set and a name adds the property.
- A change set holds at most 200 steps. When there are more, the whole spreadsheet is refused; split it, or approve what is in
  *Changes* first.
- A column that cannot be written back, such as `material`, is named in the line and not read.

## Issues from a selection

Mark elements in the 3D view, for example through a selection in Search, with the rectangle or with *Mark several*, and press
**Issues to a BCF file** under Issues in the inspector. No server is needed. Write a title and a description and choose the fields
that review usually has (status, responsible party, assignee, stage and due date); the type is Issue. Without *An issue per
element* it is one issue with the view as it is as the viewpoint, with the picture of the view and the marked elements as components.
With the choice every element gets an issue of its own whose title is followed by the element's type and name, with a camera on the
element and the element as the component; the first 50 get a picture of the element. At most 500 elements go at a time. The file is
BCF 3.0 with the model's file in the header and is saved on the computer; it opens in Bonsai and other BCF programs and can be read
into the app as a table of issues.

## Issues from a CDE

A model fetched from an OpenCDE server, or any model when such a server is a source, can show its issues: the button
*Issues* in the model view opens a panel in the inspector with the project's BCF topics. Those that point at elements in
this model come first, with their status and the number of elements. Click an issue and the elements are marked in the 3D
view, and the panel shows the description, the snapshot and the comments. The issues are fetched when you ask and are not
stored in the dataset; to count on them, save them as a table in Import. When the issue has a viewpoint with a camera, the view goes there, in perspective or orthographic and with its section.

With the rights for it, you can also write. *New issue* creates an issue on the server with title, type, status and labels
from the project's lists, and the view goes along as the viewpoint: the camera (perspective or orthographic) with the section, a snapshot and the marked elements as components.
In a chosen issue you can write a comment, change the status and add the current view as a new viewpoint. Before anything goes to
the server it goes through the review before sharing: personal data in what you wrote (an e-mail address or a phone number, for
example) is masked by default or kept, and the snapshot of the view goes along or is left out. The picture is not reviewed. A new
status is a word from the project's own list, so there the review asks nothing. *Save as BCF* gives all
the project's issues with comments, viewpoints and snapshots as a BCF file, which tools without an API can open. A BCF file can
also be read in Import: the issues become a table, comments and components tables beside it.
**Photo** in the dialog takes a photo with the phone's camera or chooses a picture (JPEG or PNG); it goes with the issue as a
viewpoint of its own with the marked elements, and the photo's metadata (where, when and with what it was taken) is always removed
before it is sent. When the server cannot be reached the issue is kept as a draft in the browser, with what already got through; the
panel shows how many drafts are waiting, and *Send the drafts* sends the rest when there is a connection, without sending anything
twice.

*Colour by status* gives the elements the colour of their most open issue: red for open, amber for in progress, green for closed,
with a legend under the list. *Save as table* gives the project's issues as a table with one row per issue and element (type, name
and storey come along), which Manage recognises as issues: the card *Issues* shows how they stand and creates the dashboard *Issue
status* with status, type, assignee, priority and month behind shared filters, and the button *Show in the model* goes back to the
panel. The tool *Issues* in the Quantities tab of Analyse counts issues, open issues and elements per status, type, priority,
assignee, element type or storey from such a table, and the SQL starters get queries for the join. *Save as chart* saves the view
with its colours as a model chart, which dashboards, documents and Publish show with a legend.

The model's graph on the server is drawn and queried from *Import*, and the button *IFC-DB* (formerly IFC-LPG) takes you there, see [grafer.md](grafer.md#ifc-db-on-a-dataregium-server).

The graph's model, relations and the queries from Dataspatium's side are in Dataregium's [ifc-db.md](https://github.com/marwiss/Dataregium/blob/main/docs/en/ifc-db.md).

### Issue fields and the model file

*New issue* takes the fields that Swedish review practice asks for, all from the project's own lists: type and status (always set),
priority, label, responsible party, assignee, stage and due date. BCF has no field of its own for the responsible party, so it is
added as a label. The snapshot is at most 1,500 pixels on its longest side, as BCF says. When the server lets you, the app ties the
issue to the model file (the BCF API's `PUT /topics/{guid}/files`): with the project's own entry for the version the model was
fetched from, and otherwise with the file's name, time stamp and IfcProject from the IFC file's header.

### BCF files

The app writes BCF files as BCF-XML 3.0, buildingSMART's format for issues:

- Every issue has a type and a status, a title, a date and an author. Without a type or status they become Issue and Open. The author
  is your account on the server when you are signed in, otherwise the name you have entered for comments (*Your name*), otherwise
  Dataspatium; the app never makes up a name.
- Comments and viewpoints are inside the issue, and labels, links, document references and related issues are in their lists. The
  file has `extensions.xml` with the types, statuses, priorities, labels, assignees and stages it uses.
- The header of each issue names the model file: the name from the IFC file's header, the file's time stamp and the IfcProject's
  GlobalId, and the address for a model from a server.
- Snapshots are at most 1,500 pixels on the longest side; a larger picture is drawn again at that size.
- Documents, such as the AI check's photos, are in the folder Documents and listed in `documents.xml`.

The app reads BCF 3.0 and 2.1 from other programs, and its own earlier files. Comments, viewpoints with camera and section,
snapshots, selected, hidden and coloured components, and documents come along. Read a BCF file in Import: the issues become a table
with comments and components in tables beside it, and the file is kept with the issues so that the pictures and views stay.

### Review in Swedish practice

In Swedish practice for reviewing models with BCF an issue has one of six statuses. The app recognises them in the project's own
list of statuses and gives them the same colours as other statuses:

- *Ny kommentar* (new comment) counts as open, like Open.
- *Ska åtgärdas* (to be fixed) and *Ny granskning* (new review) count as in progress, like In progress: the issue is to be fixed, or
  is taken up in the next review.
- *Har åtgärdats* (fixed), *Avvisad* (rejected) and *Godkänd* (approved) count as done: fixed like Resolved, the other two like Closed.

The statuses are used only when the project on the server has them in its list; the app does not offer them itself. A Dataregium
project has Open, In progress, Resolved and Closed by default, which correspond to them as above. In Dataregium an administrator sets
a project's list of statuses (`topic_status`) on the project's page under `/admin`. There the button *Använd Praxis statusar* (use
Praxis statuses) gives the list the six statuses above and leaves the project's other lists as they are. The fields of a review issue
are in *New issue* and under *More options* in the AI check: title, description, status, assignee, responsible party (as a label),
stage and due date, and the reviewer is the person signed in.

### Control plan

The control plan can be placed in the model, as the Planning and Building Act requires it from 1 July 2026 (chapter 10 section 6)
and as Boverket proposes in its report on the circular economy (proposal B1, a digital control system). The plan says which checks
are made and which requirements they concern, who makes them and how, which notices go to the building committee and which site
visits the committee should make. The columns follow the municipalities' templates (Kalmar, Knivsta and Haninge, for example).

**A control point** is made in the 3D view:

1. Open the IFC model in Process, mark the elements in the 3D view and set the view as it should show.
2. Choose *Control point* in the toolbar and fill in:
   - what is checked (the critical moment);
   - which property requirements of PBL 8:4 (1–11) the check concerns, for example 1 load-bearing capacity or 2 fire;
   - the requirement, for example BBR 6:5 or EKS, and the basis, for example a drawing number or an AMA code;
   - the method: visual, measurement, testing, pressure test, photo, inspection, comparison with a standard or self-inspection;
   - who checks and in which role, the stage and the date;
   - the documentation to be made, for example a measurement report or an inspection certificate.
3. Choose *Add*. The point is kept in the model's dataset with the marked elements, the camera, any section and a picture of the
   view.

**The risk assessment** is what the plan rests on. *Risk assessment* on the card goes through the property requirements 1–11, each
with the question from Boverket's checklist for reviewing control plans, the model's elements that belong there (load-bearing parts,
fire-rated parts, wet rooms, stairs and railings, the envelope, doors, installations for water and drains and more) and common
critical moments as suggestions, for example reinforcement before casting, fire stopping of penetrations, moisture measurement before
closing in or an airtightness test. Say for each requirement whether it has critical moments and why not, and choose the moments to
become control points; the title can be changed afterwards. The moments become control points about those elements. The assessment
is kept with the plan, and *Checks of the plan* says when it is missing or when a requirement with critical moments has no control
point.

**The card Control plan** in Check holds the rest:

- *Project and organisation*: property, case number, action, when the application or notification was made, start and finish, and
  the people with their role, initials, company, certificate and what they designed. The date of the application decides whether
  the wording before or after 1 July 2026 applies.
- Under the organisation there are links to the certification bodies' registers (Kiwa and RISE), where a certificate can be
  checked. Neither has an open API, so the app fetches nothing itself; the page opens in a new tab.
- *Checks of the plan* say what is missing: control points without who, how, requirement, property requirement or documentation, no
  notices or site visits, no client, and whether the controlling official has also designed. A controlling official may not check
  the execution of what they designed themselves, so a control point they are to check is marked. Under the older wording how and
  requirement are warnings, under the new one errors.
- The rows with their status: *Not checked*, *Approved*, *Deviation*, *Deviation put right* or *Cancelled*.
- *Verification* records the result: approved or not, measured value and unit, method, remark, who and when, and attachments such as
  photos, protocols or certificates. An approved verification makes the point approved, a failed one makes it a deviation.
- *Deviation* makes an issue of its own linked to the control point, with the same elements and view, the action, who puts it right
  and when. When the deviation's verification is approved it is put right, and the control point with it.
- *Notice to the committee* and *Site visit* add those, and a verification of them says they were carried out, with the observations
  from the visit.
- *Show in the model* opens the model in Process with the point's elements marked, seen from the point's view.

**Requirements from Boverket's statute book.** *Requirement from BFS* on a control point fetches the requirement from Boverket's
statute book (Boverkets författningssamling, BFS) through its open API, after your consent for the purpose API and the host
api.boverket.se. The list shows the regulations in force on the day the application or notification was made (today when the day is
not given under *Project and organisation*), those of the point's property requirements first. A case applied for before 1 October
2026 therefore gets Boverket's building rules (BBR, BFS 2011:6), and a newer one the new regulations per property requirement, for
example BFS 2024:7 on fire or BFS 2026:9 on energy economy. The transitional provisions of each regulation decide what may be applied.
Search for a word, choose the section and read the text, and choose *Use the requirement*. The point gets the regulation and the
section as its requirement, and the text goes with it as plain text, with the date of entry into force, when the service updated it
and when it was fetched. The source stands under the text with a link: Boverkets författningssamling. The text in the service has no
legal force, and the printed regulation applies. In the BCF file and on the server the text and the source are in the description,
and the link to the regulation's document is a reference link.

*Download BCF* saves the plan as a BCF file with one issue per row: the type Kontrollpunkt, Avvikelse, Anmälan till nämnden or
Arbetsplatsbesök, the labels Kontrollplan, the property requirements, the method and the role, the view and the picture, the
verifications as comments and the attachments as documents. A deviation is related to its control point. What BCF has no place
for is also on a machine-readable line at the end of the description.

**Document and exchange file.** *Document* makes the control plan as PDF or Word in one of the municipal templates' columns: Kalmar
(what, type of check, checked against, who, documentation, stage, date and signature), Knivsta (control point, checked against,
method, initials, document, result, remark, signed off) or Haninge (what, checked by, method, checked against, signature and date,
action and result). The document has the project, the organisation, the control points, the notices, the site visits, the
deviations, the checks of the plan and a paragraph for the client's certification. The templates are also under Export, where they
can be copied and changed. *Download JSON* saves the plan in the exchange format `kontrollplan.json`, which follows the information set
of Boverket's proposal for digital control plans (2023) until a national format exists. The file is checked against its schema
(`presets/kontrollplan/kontrollplan.schema.json`) before it is saved; the attachments are listed by name, type and size, and their
content is in the BCF file. Both go through the review before sharing, where the names in the organisation can also be kept (the
default), pseudonymised or removed in the copy.

*Send to CDE* sends the rows to an OpenCDE server, for example Dataregium, as BCF issues with their views and pictures, the
verifications as comments and the attachments as the project's documents referred to from the issue. The issue's type, status,
labels, stage and assigned person come from the project's own lists; what the lists lack is written in the description instead. A
row already on the server gets only its new status, and a verification is sent once. *Fetch status* reads the issues' status on the
server and gives it to the rows. When the model came from the same project, the issues are linked to the model's file.

**Control points from IDS.** *From IDS* makes a control point of each specification in an IDS file of the workspace, with what
it requires and the method *Check against IDS*. Run the IDS check on the model in Analyse (Quantities, IDS check) and then choose
*Verifications from IDS*: each point whose specification was tried gets a verification, approved when no check failed, with how many
passed, when the check ran and the model's version. The same check gives verifications once. When there is no check yet, it opens.

**The waste management plan.** *Waste management plan* on the card makes the plan under PBL 10:8 a from the model's material
inventory (see [Material inventory for the waste management plan](#material-inventory-for-the-waste-management-plan)) as a table of its
own: the waste per fraction of the Waste Ordinance with its waste code from the list of waste (chapter 17), number of elements,
mass, volume and area, the building products that can be reused with manufacturer and GTIN, and the hazardous substances the model
names. The columns receiver, carrier, consignment note and date are filled in when the waste is handed over, as Naturvårdsverket's
waste register and a consignment note ask for. The table exports as other tables do, for example as Excel, PDF or JSON. Each fraction
also gets a control point about its sorting, with the plan's mass as its basis; write the sorted mass in kilograms in the
verifications, and *Checks of the plan* says when it is more than a quarter off the plan's.

**The building committee.** A control plan that comes as `kontrollplan.json` is read in under Import. The file is checked against
its schema and refused when it does not match; otherwise it becomes a table with one row per control point, deviation, notice and
visit, with the project, the organisation and the plan's own checks kept beside it. In Check the card *The committee's review* shows
the questions of Boverket's checklist for reviewing a proposed control plan, each answered from the plan: the risk assessment, the
property requirements 1–11, what, requirement, who and role, how, when and documentation for each point, notices, site visits and
whether the controlling official checks their own design. The points that lack something stand under the question, and the number of
open deviations last. The plan as a BCF file is read in as other BCF files are, and a committee that is a member of the project on the
server reads and comments there.

**Before the final consultation.** *Document* also has *Summary for the final consultation*: every verification with measured
value, method, who, date, attachments and signature, the deviations with action and status, what is not checked, the site visits
with observations and the notices, and *Statement of the controlling official (draft)*: a draft from the plan with the controlling
official's name and certificate, how many points are approved, the deviations and what is not done, and the visits. The draft is a
help; the statement is the controlling official's own and is to be read through, changed and signed.

**On the building site.** *To the phone*, *From the phone* and *QR codes* take the control plan to Dataspatium Mobil and back, see [mobil.md](mobil.md#the-control-plan-on-the-building-site).

**Control plans in Dataregium.** A server with Dataregium's extension for control plans (`extensions.kpl`) gives more:

- The card shows your role in the project after *Send to CDE* or *Fetch status*, for example *performer*, which reaches only the
  control points assigned to you.
- What BCF has no place for is also kept on the server for each control point: the property requirements, the requirement with
  regulation and section, the method, the stage, the basis, the documentation, the measured value with its unit from the latest
  verification and the certificate number of the one who checks. The fields are sent only when they differ from the server's, and
  with the server's version (ETag), so that a change someone else made meanwhile is not overwritten.
- Each verification sent is signed by the server for you who wrote it, once. *Fetch status* checks the signature with the server's
  published key (Ed25519) and compares what was signed with what the app sent: the comment's text, the control point and the key. The
  verification gets the badge *Signed and verified*, *The signature does not hold* or, in a browser without Ed25519, *cannot be
  verified in this browser*.
- A server that gives its keys as a JWK set signs in open standards instead: the server puts each verification's signature as a
  BCF document (`<the comment's guid>.jws`, a JWS with EdDSA) that the topic refers to. *Fetch status* fetches it with the BCF API
  and checks it against the server's keys, the comment's text and the attachments' SHA-256. When the model is sent as a new version
  with the control plan, the app first makes the control plan's own topic, with the label Kontrollplan and the control plan's
  GlobalId as its guid, and the server signs the version there; *Fetch status* also checks the versions' signatures. The signature
  then stands in the model's IFC at the verification's IfcApproval, so that the other parties can check it with *Check the
  signatures*, only against a server they are signed in to. A signature that does not hold is not passed on.
- An administrator can make a new project with the template *Kontrollplan PBL* under Administration, which gives the project the
  lists of a control plan.
- When the model's version is published, the building committee's decision can go with it: case number and day of decision.

Before anything leaves the app, to the server or in the BCF file, the rows go through the review before sharing. It shows how many
go and where, and lets you choose for the copy: the names under Who and in the verifications are pseudonymised (the default),
removed or kept, personal data in the texts and remarks is masked (the default) or kept, and the pictures and attachments go along
or are removed. The pictures and attachments are not reviewed. The choices apply only to the copy; the control plan in the model is
not changed. A pseudonymised name is not in the project's list of users and is therefore written in the description.

The names, verifications and attachments are kept only in the model's dataset. When the dataset is shared, the review before
sharing shows the control plan's tables with personal data, which you can keep, mask or remove in the copy.

## The tables

| Table | Contents |
|---|---|
| `data` | One row per building element, room and storey: id, guid, typ (type), kategori (byggdel, rum, struktur), namn (name), beskrivning (description), objekttyp, tagg, vaning (storey), typnamn, material, klassificering, egenskaper (properties) and mangder (quantities) as JSON |
| `_properties` | One row per property: id, uppsattning (set), namn, varde (value), tal (number), enhet (unit), kalla (objekt or typ) |
| `_quantities` | One row per quantity in SI units: id, uppsattning, namn, varde, slag (langd, area, volym, vikt, tid, antal), enhet |
| `_entities` | The file's non-geometric entities with raw attributes: id, typ, attribut |

Properties found only on the element's type are included and marked `typ`. Quantities are converted to metres, square
metres, cubic metres and kilograms with the project's units. Openings and connection ports are not building elements and
are found only in `_entities`.

The tables can be queried with SQL in Analyse:

```sql
SELECT d.vaning, d.typ, count(*) AS antal, sum(q.varde) AS volym
FROM data d JOIN _quantities q ON q.id = d.id
WHERE q.namn = 'NetVolume'
GROUP BY 1, 2 ORDER BY 1, 2
```

In R and Python `dm_read()` gives the elements, `dm_read_properties()` the properties and `dm_read_quantities()` the quantities.

## The Quantities tab in Analyse

- **Summary**: the facts and contents of the file.
- **Quantities**: count, length, area, volume and weight grouped by type, storey, material, type name or classification.
  The source *The file's quantities* takes one value per element and kind: net before others and gross last, so that a
  wall is not counted twice. The source *Measured on the geometry* counts on the triangles and works when the file has no
  quantities. Per group it then gives the *length* along the element's main direction (a wall's or a beam's length), the *height*
  vertically (summed it is the columns' length), the *side area* as one side of the vertical faces (a wall's side area, net of
  doors and windows), the *plan area* seen from above (a slab's or a room's area), the *surface* around the element and the
  *volume*. The main direction is the one the largest vertical faces stand perpendicular to, and the length is read along one
  of 16 fixed directions, so it can be at most half a percent short. Sloping and curved elements and open shells give
  approximate values.
- **Quantity list**: every quantity name in the file per type, with a sum. Here you see exactly what the file states.
- **Properties**: which values a property has, and on how many elements of each type.
- **Entities**: how many entities of each kind the file consists of.
- **IFC graph**: the model as a graph in IFC-DB's form, made in the browser, see *The IFC graph without a server* below.
- **Climate declaration**: a preliminary climate declaration from the model per category and layer, see *Preliminary climate declaration* below.
- **Material inventory**: a basis for the waste management plan from the model, with the building products that can be reused, the
  waste per fraction and layer and the hazardous substances the model names, see *Material inventory for the waste management plan*
  below.

Every result can be saved as a dataset.

**The quantity list follows the model.** A table from *Quantities* saved as a dataset knows which model, groups and source it was
counted from, and the model file's SHA-256. In Manage it has the card *Quantity list from the model*, which says whether the model
has changed since the list was counted. *Count again* counts the quantities again from the model as it is now and runs the steps you
added in Process again, for example a new column name or a filter; the list keeps its name and log. Quantities copied to a
spreadsheet lose their version, but the list does not.

**The IFC graph without a server.** The tab *IFC graph* makes the same graph of the model as IFC-DB makes in a server's database,
but here in the browser and without a server. Every instance that is no geometry becomes a node with its class and all its
superclasses as labels, so an IfcWallStandardCase is also found as IfcWall, IfcProduct and Entity. Every reference becomes a
relationship named after its attribute in capitals with underscores (`RELATED_OBJECTS`, with `position` in the list), and every
inverse attribute a relationship the other way (`IS_DECOMPOSED_BY`, `CONTAINS_ELEMENTS`, `IS_DEFINED_BY`). Typed values have their
type beside them (`NominalValue__type`). Geometry is left out; a reference to it keeps the STEP number, for example
`Representation__step`. IfcOwnerHistory hangs on IfcProject only. The graph is saved as a new dataset and selected, so the Graph tab
shows it; there the same Cypher as against the server can be asked. Back on the model, *Open the graph* opens it again. For example:

```cypher
MATCH (s:IfcBuildingStorey)-[:CONTAINS_ELEMENTS]->(:IfcRelContainedInSpatialStructure)-[:RELATED_ELEMENTS]->(e:IfcElement)
RETURN s.Name, count(*) AS elements
```

The schema (IFC2X3, IFC4 and IFC 4.3) is read from IFClite's schema tables, which come with the app in its validation; IFC4X1 and IFC4X2 are read as
IFC 4.3. The graph is a snapshot: when the model changes, make the graph again.

## IfcOpenShell in the app

The app reads, checks and changes IFC models with IfcOpenShell, the library Dataregium is built on. It runs in Python
in the browser, is fetched the first time it is used (about 13 MB, after your consent for components) and is then kept in the
browser. Nothing is sent anywhere; the model does not leave the computer.

The change sets (from the AI panel and the tools under *Model*), the model's topology and the guard of the STEP ids are carried
out by a shared core, [ifc-model-ops](https://github.com/marwiss/IFC-Model-Ops), which Dataregium builds on as well: the same steps
give the same model in the app and on the server. Uses ifc-model-ops, <https://github.com/marwiss/IFC-Model-Ops>, licensed under
AGPL-3.0-or-later (see *Licences*).

**In Analyse, the Quantities tab**, an IFC model has five more tools:

- **Validation** checks the model against its IFC schema: attributes, types and references, optionally the schema's rules too.
  The findings can be saved as a dataset. Under *Engine* you choose what checks: *IFClite* does it in the browser without Python,
  with every rule of the EXPRESS schemas of IFC2X3, IFC4 and IFC 4.3 (WHERE, UNIQUE, INVERSE and global rules), and *IfcOpenShell*
  does it in Python, which is fetched the first time. IFClite is the default. On 142 real files both gave the same findings for
  every rule, except that IfcOpenShell wrongly fails the weights of rational B-spline surfaces and that IFClite also finds the same
  point twice in a list that requires unique points. Other schemas, such as the drafts of IFC 4.3, are checked by IfcOpenShell only.
- **Spatial structure** shows project, site, building, storeys and spaces as a tree with the number of elements per part.
- **Property sets** gives every property set of an element type as one wide table: a row per element, a column per property
  (`Set.Property`), optionally the quantity sets too.
- **IFC selection** fetches elements with IfcOpenShell's selector language, for example `IfcWall, Pset_WallCommon.FireRating=EI60`
  or `IfcElement, material=Concrete`.
- **Geometry measures** measures volume, surface and bounding box per element on the geometry (OpenCASCADE). Slow for big
  models.
- **IDS check** checks the model against an IDS file (buildingSMART Information Delivery Specification) with
  ifctester, IfcOpenShell's own checker: choose the .ids file and you get a row per requirement and element with passed, failed
  or not applicable and the reason, plus a tally. The file stays in the browser. ifctester travels with the app without its web
  app, so nothing is fetched beyond Python itself.
  Under *IDS in the app* you choose one of the app's own IDS files instead, for instance *Waste management* (see *Material inventory
  for the waste management plan*), which is checked the same way; *Save the IDS file* saves the chosen one on the computer. An IDS file imported in Import (the
  kind IDS) is in the same list, and Check opens the tool with it chosen.
  For a model fetched from a project on a server, *The project's IDS* fetches the IDS file that the project's requirements (PIR) set
  for the model's file type, in its latest version, and runs the check with it; the organisation's requirements (OIR and AIR) that
  reach the project with an IDS file of their own count too, and their file is fetched from the organisation, which needs you to be
  a member there. When the project has several such requirements you choose among them. No reference to the requirement is written into the IFC file: the project's requirements say which IDS
  applies. When the project has no such requirement the app says so, and you choose an IDS by hand.
  The latest IDS check here, also the one in *Ready for a building permit*, keeps which requirements each element does not meet.
  When you choose an element in Process, the inspector shows them under **Requirements not met** with the reason, or that it meets
  them, and which IDS file and when the check ran. Run the check again after a change; it does not change the model.

**In Process** the model has two actions under *Actions* (the button is in the model view and in the table view), in the group
*Model*:

- **Write a table into the model** writes a table's values into the model. Rows are matched on GUID; the columns `Name`,
  `Description`, `ObjectType` and `Tag` (or `namn`, `beskrivning`, `objekttyp`, `tagg`) become attributes, and columns like
  `Pset_WallCommon.FireRating` become properties (the set is created when missing). The workflow: save *Property sets* as a
  dataset, edit it in Process and write it back.
- **Python on the model** runs a function `step(model)` with IfcOpenShell's API on the whole model.

Both are steps in the recipe: the changed model becomes the dataset's new content (the original file is replaced and the tables
rebuilt), the step is logged and can be undone, and the original file is always the current version when you export the model
or send it to a CDE. A model from Dataregium can instead send the changes as a change proposal, see [Share](dela.md#to-the-cde).

**In Python** (the Python tab in Analyse and code cells in the notebook) `dm_ifc("name")` opens the model as an
`ifcopenshell.file`. The helpers `dm_ifc_elements`, `dm_ifc_psets`, `dm_ifc_tree`, `dm_ifc_validate`, `dm_ifc_select` and
`dm_ifc_geometry` give tables, `dm_ifc_set(model, df)` writes a table into the model and `dm_ifc_write(model, "name")` sends the
model to the app as a new dataset; see [Python in Dataspatium](python.md). The tools in Analyse and Python never change the
dataset; only the actions in Process make a new version. `dm_changeset("name")` instead builds steps with the same operations
as the AI, and `preview()` puts them in the model's change set in Draw, where you preview and approve them; see
[Python in Dataspatium](python.md#change-sets-with-the-modelling-operations). Every operation with its arguments and limits is in
[The modelling operations](modelloperationer.md).

IfcOpenShell is LGPL-3.0 and is fetched unchanged as pinned wheels from IfcOpenShell's own index, see [Licences](licenser.md).

## Validate the model

The card **Validate the model** in Manage gathers the checks of an IFC model, with the latest result of each.

- **The server's check** is there for a model fetched as a document version from a CDE. Dataregium (from 3.0.0) checks every
  uploaded IFC file against the IFC schema and, when the server has them installed, against buildingSMART's rules
  (ifc-gherkin-rules), and puts the result in the version's metadata. *Fetch the server's check* reads it: no findings, findings that
  are only warnings, findings with errors, waiting to be checked or could not be checked, and when and with which rules. The app asks
  the server only when you press the button. When there are findings, *Show the findings* shows the server's report: the number of
  findings and errors, which checks were made and which rules could not run, and every finding with its rule, its instance (`#123`)
  and the element's GlobalId. *Mark in the model* then marks the elements in the model view in Process, and *Save as table* saves the
  findings as a table with the columns `kind`, `rule`, `severity`, `message`, `step_id`, `global_id` and `attribute`. The report is fetched with the same sign-in from an address the app
  builds itself on the same server; an address from the metadata is never followed.
- **IDS files that apply to the project**: when the server also checks the file against the project's IDS documents (the latest version of every
  document whose name ends in `.ids`), the report shows how many specifications passed, failed or did not apply to the file, and which
  failed, with the document's name and the number of findings. An IDS document that could not be read is among the rules that could not
  run. The IDS files of the organisation's requirements (OIR and AIR) that reach the project are checked too, and their specifications
  are shown with the requirement's level, code and title.
- **What no GlobalId reaches**: when the server’s check graph finds instances that nothing with a GlobalId reaches, the report
  shows the button *Remove what no GlobalId reaches*. The server then proposes, after your confirmation, a change set that removes
  them; the proposal becomes a topic that is tried and approved like others, and the version keeps everything.
- **Checks here** shows the latest *Validation*, *IDS check* and clash check run in the app, and the buttons open them in Analyse.
  The results are kept in the app's settings, not in the dataset.

The findings concern the file as it was uploaded, and the server never stops a file for them. A file whose findings are all warnings
counts as valid with buildingSMART's validation service. When the server has no such check, the card says that the server has not
checked the version.

## Project profile

The card **Project profile** in the source's view under *Import → OpenCDE* shows the chosen project's profile: the project's IDS
documents (files ending in `.ids` among the project's files) and the bSDD dictionaries you have chosen for the project, kept in this
browser per server and project.

- **Write IDS with AI** writes an Information Delivery Specification from a description in words. Choose the provider, the model the
  requirements are checked against, and describe the requirements. The AI hands the file to the app, which checks it (the structure
  first, then with ifctester against the model, in Python in the browser) and answers with the error to fix or the outcome per
  specification. It goes round by round until the file runs, at most four rounds, and the requirements are never softened to pass.
  The result can be saved as an `.ids` file or uploaded to the project as a document.
- **Search bSDD** looks up classes in the buildingSMART Data Dictionary after the consent for the host `api.bsdd.buildingsmart.org`,
  in the chosen dictionaries or all; *Dictionaries* lists the dictionaries so that you can add them to the profile. bSDD
  answers only websites that buildingSMART has registered, so the lookup needs the bridge on your own computer, started with
  `--allow-host api.bsdd.buildingsmart.org`, and *Fetch through the bridge* under *Internet access* in Manage. In *Change with
  AI* the AI can search with the tool `search_bsdd` and classify elements with `set_classification`, written as an
  `IfcClassificationReference` in the change set you approve.
  `search_bsdd` searches only free dictionaries whose licence has been read (IFC 4.3, Uniclass 2015 and ETIM 10.1) and answers each
  class with its dictionary and licence, and `set_classification` writes the system's edition, publisher and address on its
  `IfcClassification`.

The server's buildingSMART rules show on the card *Validate the model* in Manage; choose a rule in the list beside *Mark in the model* to
mark only the elements that rule hits.

## Clash check

The tool **Clashes** in Analyse (the tab Quantities) finds building parts that run into each other or come too close to each other. It
works on the same triangles the 3D view shows, in a thread of its own, and needs neither Python nor the network.

- **Set A and set B** are all building parts or one type, for example ducts against beams. B can be in the same model or in another
  model of the same project, and the models must then share a coordinate system. Openings do not count.
- **On the server**: for a model from Dataregium (from 3.0.0, when the server has its clash check turned on) *Where* chooses
  whether the app does the work or the server checks the versions the same way. The server works through a queue; the app waits
  and shows the report as its own, with the same table, marking and BCF file, and *Send as issues* lets the server make the issues
  with a viewpoint each. The other model must then be a version in the same project.
- **Intersection** counts pairs where one element reaches into the other deeper than the tolerance (2 mm unless set otherwise). The
  depth is how far corners and edges reach into the other element, so faces that only meet do not count. *Containment* is an element
  that lies wholly inside another.
- **Clearance** counts pairs closer to each other than the distance (50 mm unless set otherwise), intersections included.

The result is a table with the id, GlobalId, type and name of both elements, the kind, the depth or distance in millimetres and a
point in the model's own coordinates. From there:

- *Mark in the model* marks the elements in the model view in Process.
- *Save as BCF* saves one issue per clash in a BCF file, with a view that looks at the point and both elements selected and coloured.
  Camera and point are in the model's coordinates with Z up, so other BCF tools show the same place.
- *Send as issues* creates the issues directly in the project on the server through the BCF API, for a model fetched from a CDE. There
  every client sees them, Bonsai for example.
- *Create dataset* saves the table.

The latest result shows on the card Validate the model in Manage, and whether the app or the server did it. The measuring assumes closed surfaces: an element with open or
broken surfaces can give uncertain depths. Curved surfaces are split into triangles, so a tolerance below a millimetre is uncertain. Elements the 3D view cannot draw take no part, and the result says how many there are; in a sample model from Tekla that was every reinforcing bar.

## Preliminary climate declaration

The tool **Climate declaration** in Analyse (the tab Quantities) works out a preliminary climate declaration from the model: the climate
impact for A1–A3, A4 and A5 in kg CO₂e per category and per layer of the building. It supports the design work; it is not a
declaration to register with Boverket.

**Category and layer.** Every building element gets one of Boverket's four categories (load-bearing parts – foundation, load-bearing
parts – other, building envelope, interior walls) or *Not included*, and one of the six layers of a building from Boverket's report
2024:26: 1 site and foundation, 2 frame and other load-bearing structures, 3 envelope, roof and facade, 4 building services, 5 ceilings,
interior walls and interior surface layers, 6 fixed furnishings. The rules read only the IFC class, the PredefinedType (the element's or
its type's) and LoadBearing and IsExternal in Pset_*Common; no classification is read. They follow Boverket's list of the parts that
are included: piles, groundworks, services, fixed furnishings, movable interior walls, interior surface layers and shading are not;
stairs, ramps and railings are load-bearing; ceilings, suspended ceilings and interior doors belong to the interior walls. The column
*Rule* shows what decided.

- **Uncertain**: the element is included but its category is uncertain, for example an interior wall without LoadBearing or a door
  without IsExternal. It counts in the category shown and is listed under *To settle*. An external wall is envelope whatever
  LoadBearing says.
- **Cannot be decided**: the rules cannot say whether the element is included, for example a proxy element or solar cells (which are
  included only when integrated in the roof or facade). It does not count until you have settled it.
- **Derived IsExternal**: when the file does not give IsExternal, a door or a window takes the value of the wall it sits in. *Derive
  IsExternal* reads the building's topology with the app's Python, which starts then (the first time its components are fetched with
  your consent): the walls along a storey's outer boundary are external, and on a closed storey the rooms' other walls are internal.
  The rule says when a value is derived.
- A composite element, for example a roof made of roof slabs, is counted in its parts, and a part the rules cannot decide takes the
  category of its whole. A glass wall inside the building, a curtain wall (IfcCurtainWall) whose IsExternal is false in the file or
  from the topology, takes its mullions, transoms and panels with it to the interior walls, while a part the rules place outside the
  building envelope, such as a moulding or a load-bearing post, keeps its category; in an external curtain wall, and in one without
  IsExternal, the mullions, transoms and panels are building envelope.

Under **To settle** you choose the category for a whole group of elements with the same class, type and rule. The choice is kept per
element (GlobalId) in the browser until you let the rules decide again.

**Write into the model** puts the decisions that have a place in IFC as steps in *Changes* in Draw, where you preview and approve
them: the IsExternal derived from the topology or the wall, and what your choice of category says about IsExternal and LoadBearing in
the element's own Pset_*Common. A value is written only where the file lacks it, and a choice only when the rules, given the value,
decide the same category for sure: an interior wall you make load-bearing gets LoadBearing true and IsExternal false, a door in the
envelope IsExternal true. After that the rules decide the same from the file, in other programs too. The resource you chose in the
climate database for a material becomes the material's resource in a library (IfcLibraryReference, with the database's version in
its address), and the product's density becomes the material's MassDensity in Pset_MaterialCommon where the file lacks one. Choices
IFC has no place for, such as *Not included*, stay in the browser, as do proposals you have not accepted.

**Quantities.** Volume, area and weight come from the file's quantity sets, net before gross and a wall's side area. When the file has
no quantities, the volume is counted from the geometry when the element is a simple extrusion: the profile's area times the depth
(rectangle, circle, I-profile, polyline and more), also through the type's representation and before a clipping. Openings are then
not deducted, and the column *Source of the quantity* says so. Doors and windows are counted per square metre from their size. An
element with material layers is split per material by the layers' thickness. Otherwise the row has no quantity and is not counted.

**Climate data.** *Fetch the climate database* fetches Boverket's climate database (about 0.9 MB) from api.boverket.se with your
consent for API fetches and keeps it in the browser; nothing about the model is sent. Under *Materials and resources* you choose a
resource for every material. The proposals rest first on the material's category in IFC (IfcMaterial.Category, for example concrete,
steel, wood, glass or gypsum) and then on its name; doors and windows are proposed by their type's name. *Accept the proposals* keeps
the proposals as your choices, which apply to every model. The climate impact is the mass (the volume times the density, or the area
times the weight per square metre) times the database's values for A1–A3, A4 and A5 (waste). Boverket states that its climate data for
building products are set conservatively, about 25 per cent above the average; the tool counts with the conservative value and shows
the typical one when asked.

Every view can be saved as a dataset. Source: Boverket, the climate database (open data, see [licenser.md](licenser.md)).

## Material inventory for the waste management plan

The tool **Material inventory** in Analyse (the Quantities tab) gathers what the model knows as a basis for the waste management
plan (avfallshanteringsplan). Under the Swedish PBL 10 kap. 8 a §, in force since 1 July 2026, the developer must make sure there is
a waste management plan stating

1. which building products can be reused and how they are taken care of, and
2. which waste the measure can give rise to and how it is taken care of, in particular how the developer intends to make possible a)
   high-quality material recycling and b) the safe handling and removal of hazardous substances.

No plan is needed when it is obviously not needed, and the certified inspector (kontrollansvarig) has the same task for it as for
the control plan. Boverket proposed the plan in its report 2024:26 under the name resource management plan. The tool gives the
basis; the plan and the assessments are the developer's. The views follow the provision's two points.

**1. Building products that can be reused.** The elements with a type, those with product data first: the manufacturer
(Manufacturer), the model (ModelLabel) and the GTIN (GlobalTradeItemNumber) from Pset_ManufacturerTypeInformation, preferably on the
type, and the serial number (SerialNumber) and barcode (BarCode) from Pset_ManufacturerOccurrence on the element. The GTIN's check
digit is checked by GS1's rule; an error is shown but never mended. Every row has the layer of the building, the materials, the
fractions and the hazardous substances the model names. IFC2X3 has no GTIN.

**2 a. Waste per fraction and per layer and fraction.** Every material of every element gets a waste fraction of the Swedish Waste
Ordinance (avfallsförordningen 3 kap. 10 §), which, besides hazardous waste, requires wood, mineral (concrete, brick, clinker,
ceramics and stone), metal, glass, plastic and gypsum to be sorted out. The fraction comes first from the material's category in IFC
(IfcMaterial.Category, for instance concrete, steel, wood, glass, gypsum or plastic) and otherwise from the material's name
(concrete, glulam, plasterboard, insulating glass and the like, in the Nordic languages and English). Mineral wool, glass wool and
stone wool belong to neither mineral nor glass, and composites such as glass-fibre reinforced plastic, names that name several
fractions (wood/aluminium) or none, and elements without a material become *Other / to decide*. The column *Rule* shows what
decided. The sums give elements, rows, volume, area and mass per fraction, and per layer of the building (the climate declaration's
six layers) and fraction. No classification is read.

**2 b. Hazardous substances.** Only what a property in the model says: a property whose name or set is about hazardous substances or
hazardous waste (for instance Pset_EnvironmentalImpactValues.HazardousWaste, or an own set with asbestos or PCB) and whose value
says yes, on the element, the type or the material. IFC 4.3's set for risks, Pset_Risk, counts when RiskType names a substance
(asbestos, lead, chemicals, hazardous dust, silica dust or other in the material), as the field *Hazardous substance* in *Change*
writes it; NatureOfRisk then goes in the same row. Risks of the work, such as a fall, do not count. The app never guesses. When the
model names no hazardous substances the tool says so, and an inventory of hazardous substances is still needed.

**All elements and materials** are the rows behind the sums: the quantity, the material's category, the thickness, the fraction with
its rule, the layer, the density and the mass.

**Quantities and mass.** The quantities are the climate declaration's: the file's quantities, otherwise the geometry of simple
extrusions, and an element with material layers is split by the layers' thickness; doors and windows are counted per material here.
The mass is the file's weight, otherwise the volume times the material's density (Pset_MaterialCommon.MassDensity in kg/m³). Without
a density the row has no mass, and the note says how many rows that is.

**IDS for waste management.** *IDS waste management* opens the IDS check with the app's IDS file
`SE-Dataspatium_Avfallshantering.ids` and checks the model against it in the app's Python: a material with one of IFC's recommended
categories on every element; the base quantity for volume on walls, slabs, beams, columns, members and plates, footings and stair
flights, and for area on doors, windows, coverings, roofs and curtain walls; the manufacturer and the model on doors, windows and
installations, and a GTIN of the right form when there is one. The file is for IFC4 and IFC4.3, since IFC2X3 has no material
category, no templates for base quantities and no GTIN. ifctester passes the material requirement when at least one of the element's
materials has a category, and composed elements (roofs, stairs, ramps and curtain walls) are checked in their parts.

Every view can be saved as a dataset. Nothing is fetched from the network.

## DXF drawings

A DXF file becomes a table with one drawing object per row (type, layer, colour, length, area, text and position) and an
SVG drawing. The drawing opens in Process, where you zoom with the wheel or by pinching and pan by dragging; when the drawing has focus the arrows move, + and − zoom, Home shows everything and F zooms to the marked object. The bar under the drawing pans a third of the view, zooms, shows everything and clears the choice. A row in the table zooms to its object. Layers are turned on and off
in the inspector, and a click selects the object and its row. The Quantities tab gives count, length and area per layer and type.

Lines, polylines with arcs, circles, arcs, ellipses, splines, points, texts, solids, 3D faces, blocks and the blocks of
dimensions are drawn. Hatching (HATCH) is drawn as filled areas with their islands open, a solid fill fuller than a pattern (the pattern is not drawn line by line), and the row gets the area, the outer loops less the holes.

The drawing is rebuilt from what the app's DXF reader writes (layers, objects, lines, points and texts with numbers and colours) each
time it is shown, so that a drawing in a received dataset cannot carry scripts, pictures, links or styles. In Visualise and in published
HTML the drawing is shown as a picture.

## Open in FreeCAD and Bonsai

An IFC model can be opened in FreeCAD (the BIM workbench, which reads and writes the IFC file directly with NativeIFC) or in Blender
with Bonsai on your own computer and changed there. It goes through the [database bridge](kallor.md#the-database-bridge) started with
`--allow-edit` (`-AllowEdit` in the PowerShell bridge); without the flag no buttons show. Android and iOS have neither the bridge nor
the programs.

1. Start the bridge with `python tools/db_bridge.py --allow-edit` and connect it under Import → Database through the bridge. The
   bridge looks for FreeCAD 1.x and Blender in the usual places on Windows, macOS and Linux; a program elsewhere is given with
   `--freecad <path>` or `--blender <path>`. Bonsai must be installed in Blender.
2. Open the model in Process and press **Open in FreeCAD** or **Open in Bonsai** in the inspector. Only the programs the bridge
   found show. The bridge writes the file into its own work folder and starts the program with it: FreeCAD with a small macro that
   opens the file with NativeIFC, Blender with one line of Python that loads it as a Bonsai project.
3. Change the model and save the IFC file in the same place, in FreeCAD with Save and in Bonsai with Save Project. The app looks in
   the bridge every other second and after every save asks whether the saved file becomes a new version of the dataset.

If you answer **Take in as a new version**, the file replaces the model as a step in the history that you can undo; the step is not
in the recipe, since the file comes from the program. If you answer *Not now*, the app asks again at the next save, and **Take in
the latest save** asks about the latest again. **End the edit** makes the app stop following the file; the program is not closed,
and the dataset keeps the versions you have taken in. The app remembers the edit only while the page is open.

Before the file goes to the program, the app always writes the id guard into it (see [Change with AI](#change-with-ai)) last in
the file, of the highest id the model or the file has had, unless the file already ends on a guard. The program then numbers new
instances above every id the model has had, and never gives an id again that it deleted itself, when the file is saved and opened
anew. On
what comes back the app checks the ids against the model, and the question warns when new instances have got ids the model has
already had (IFC Three-Way Merge reads them as changes of what was deleted), when an id has got a different GlobalId or none, when the file has
lost the guard (the app remembers the highest id anyway).

When the model has changed in the app meanwhile, the app merges the program's save with the changes in the app with IFC Three-Way
Merge, from the file the program last had, and the question says so. The model in the app keeps its ids, and the program's new
instances get ids above every id the model has had. When the program wrote the file anew with new ids, its records are first paired
with the file it was given. When the changes conflict, or cannot be merged, the question says so, and the new version then
replaces the changes in the app.

You then send a proposal to the CDE or GitHub as usual under Share: through the review, and when the server has a newer version the
app first merges with IFC Three-Way Merge. The bridge starts only the two programs, without a shell, and the app can never name a program, a
command or a path; the file name is cleaned and the file always lands in the bridge's work folder. The working copy is removed when
the edit ends and the program is closed, or when the bridge stops.

## Export

Export gives the original file, the properties and quantities as CSV (one row per value) and the drawing as SVG, in
addition to the usual table formats for `data`. Charts of models are exported as PNG, SVG and PDF; a 3D model then becomes a picture.

### Plans, sections and elevations from the model

The format **Plans, sections and elevations (PDF)** in Export draws the model's own drawings on A3 sheets, one sheet per drawing in the same
PDF file:

| Drawing | What it shows |
|---|---|
| Floor plan, one per storey | What is cut 1.2 m above the storey's floor, drawn heavy; the rooms (IfcSpace) with their names and floor areas and the total per storey; the building's overall measures and every wall's length along its axis in millimetres; the doors' leaves and swings after their OperationType; the doors' and windows' tags (Tag, else the name); where the sections A-A and B-B go |
| Section A-A | An upright cut along the model's X through the middle of the building, seen towards +Y, with the storeys' floor levels |
| Section B-B | An upright cut along the model's Y through the middle of the building, seen towards −X, with the storeys' floor levels |
| Elevation, one per side | The building seen from outside from each of its four sides, named by the compass direction it faces; each element with its outline, corners and openings, what is nearest hiding what lies behind; the storeys' floor levels and the building's width |

Each sheet has a frame, scale, scale bar and title block. The scale is the largest of 1:50, 1:100, 1:200, 1:400, 1:500 and 1:1000
that holds the building. The north arrow is turned after the model's map conversion or TrueNorth; when the model gives no north the
arrow shows the model's +Y, and the sheet says so. The title block names the model file and its SHA-256, as the site plan does, so
that the drawing can be shown to say what the model says.

The app draws them itself from the model's geometry, since IfcOpenShell's drawing needs parts of OpenCASCADE that the browser lacks.
The plans and sections show the cut, not what is seen beyond it. The elevations draw each element's edges where its surface turns
by more than 25 degrees and hide with whole elements, the nearest last, so an element that lies both in front of and behind another
can be hidden wrongly. A wall's length is measured along its axis (IFC's Axis representation), or along its middle line when the wall has only a
rectangular body, and stands on the side away from the building's middle. A door is drawn open square to its opening with its swing,
the way IFC gives it (+y in the door's own system; a LEFT door has its hinges on the left as seen in the direction it opens); a door
whose operation is not given gets its tag only.
The rooms' areas are their floor areas in the model seen from above, not measured after SS 21054. Nothing is sent.

### The control plan in the model

The control plan can go between the parties of the control under the Planning and Building Act as a new version of the model,
with all it holds on IFC's own places. The format **The control plan in the model (IFC)** in Export gives a copy of the model's
IFC file with the control plan in it, and **Read from the model** on the Control plan card reads a control plan from the model's
file, for instance from a version another party sent through the CDE. The control points are issues (BCF) too, with the view and
the conversation.

**Send with the model** on the Control plan card sends the model with the control plan in it as the next version of the model's
document or container in the CDE, when the model was fetched from there. The same format is there when the model is sent as a new
version from Manage or Share. The model's file goes through the review before sharing as when the model is sent as it is, and the
control plan through the control plan's review: the names under Who, personal data in the texts, the pictures and the
organisation. The control plan's own GlobalIds are the same in every version you send. Whoever receives it fetches the version
and presses **Read from the model**. No API of our own is needed: the control plan goes as IFC through OpenCDE's Documents API,
and the control points as issues through the BCF API.

| In the control plan | In IFC |
|---|---|
| The control plan | IfcWorkPlan (PLANNED, ObjectType ControlPlan) with an IfcWorkSchedule, declared to the IfcProject; the project's start and end as StartTime and FinishTime |
| The permit: case number and action | IfcPermit (BUILDING) that controls the control plan; the case number as Identification, the action as Name |
| The adoption: the day, the decision and the building committee (the fields *Adopted*, *Decision* and *Building committee* under Project and organisation) | IfcApproval on IfcWorkPlan (IfcRelAssociatesApproval) with the decision as Identifier, the day as TimeOfApproval, Status Approved and the committee as an IfcOrganization in GivingApproval |
| The organisation | One IfcActor per person, assigned to the control plan (IfcRelAssignsToActor) with the role as IfcActorRole: the client CLIENT, the contractor CONTRACTOR, the others USERDEFINED (the controlling official ControllingOfficial). The person is an IfcPerson with the initials as Identification and telephone and e-mail as IfcTelecomAddress; the company an IfcOrganization |
| A control point | IfcTask: INSPECTION, or TESTING when it is checked by test or pressure test; the title as Name, the requirement as Description, the requirement's text as LongDescription, the point's number, status and method, the due date as ScheduleFinish |
| A site visit and a notice | An IfcTask that is a milestone; the visit is ATTENDANCE |
| A deviation | An IfcTask in its control point (IfcRelNests), with what is to be done as Description |
| The stage | A summary IfcTask per stage that the points are nested in (IfcRelNests) |
| Who, and in what role | IfcRelAssignsToActor from the point to the person, with the role |
| The building elements | Assigned to the point (IfcRelAssignsToProcess), found in the file by their GlobalIds |
| The property requirements 1–11 | IfcClassificationReference in the classification PBL 8 kap. 4 § |
| The requirement from Boverket's statute book | IfcDocumentReference with the link, the section and its heading, and IfcDocumentInformation with the regulation, when it came into force and when it last changed |
| A requirement the rule library has as a number (the same regulation and section: free passage, free height, a ramp's slope, a lift's short side; not the requirements of lifts, whose conditions a measure cannot say) | IfcObjective (CODECOMPLIANCE, HARD) with the section as Name and its words as Description, and the limit as an IfcMetric: at most (LESSTHANOREQUALTO) or at least (GREATERTHANOREQUALTO), a slope as a ratio and a length in metres; associated with the points through IfcRelAssociatesConstraint, one per rule |
| The basis and the IDS specification | IfcDocumentReference |
| The waste fraction | Its code from annex 3 of the waste ordinance as IfcClassificationReference, the planned mass as IfcQuantityWeight |
| A verification | IfcApproval on the point: the result as Status, the day, the method as Qualifier, the note as Description and who as GivingApproval |
| The measured value | IfcMetric with its unit (IfcContextDependentUnit) |
| An attachment | IfcDocumentReference with the attachment's guid, name, type and SHA-256; the file itself goes as a document of its own |

What IFC has no place for goes in property sets of the app's own, named as Praxi asks: the property and the day of the application
(`SE-Dataspatium-KPL_Plan`), the risk assessment (`SE-Dataspatium-KPL_Risk`), the certificate and what a person designed
(`SE-Dataspatium-KPL_Actor`) and the documentation to be made (`SE-Dataspatium-KPL_Point`).

IFC4 has neither INSPECTION nor TESTING; there the point is USERDEFINED with the word in ObjectType. A model in IFC2X3 cannot take
the control plan. The same control plan gives the same GlobalIds in every export: a control point's IfcTask has the point's BCF guid
as its GlobalId, so that the issue and the task are known as the same and two versions can be compared. When the model's file already holds a
control plan, for instance one read in from another party, it is replaced: the old control plan's entities are taken out, and those
with a GlobalId keep their STEP id, so that what refers to them from outside the control plan still does. What something outside
refers to and the new control plan lacks stays. No GlobalId is there twice.

When a control plan is read in, it is merged point by point: a point or a verification that is already here is brought up to date,
a new one is added with its guid, and points only this plan has stay. What IFC does not carry is kept: the view and its picture,
when the requirement was fetched, the IDS dataset and the links to the server. Attachments that are not here are counted and shown
by their name.

An attachment sent to the server with its control point is a document of the project's BCF API, and its address is in the model
together with its SHA-256. Whoever read the control plan in presses **Fetch the attachments**: they are fetched with the BCF API from
the server they are on, only when you are signed in there and the address is a BCF document on that server, and each is taken in
only when its SHA-256 is the one the model gives. An attachment without a known SHA-256 is not taken in.

Names, initials, telephone, e-mail and certificates go with it, since the control under the Planning and Building Act needs them.
All that is shared goes through the review before sharing. The export changes nothing in the dataset and sends nothing.

## Limitations

- The tables cannot be edited directly. The model is changed with the IfcOpenShell recipe steps, with *Change with AI*, which
  write a new version of the IFC file, and in FreeCAD or Bonsai through the bridge.
- A model is drawn again from the original file in each new session. The 57 MB model the app was tried with takes 4–6 seconds.
- The first drawing of a very large model can lock the page for a moment while the graphics card takes in the triangles.
- The quantities are not a take-off under any set of rules. Check them against the source before relying on them.
- *Open in Bonsai* is tried with Blender 4.5 and Bonsai. When the computer has several Blenders, the bridge takes the newest that
  has Bonsai. *Open in FreeCAD* is tried with FreeCAD 1.0.1, whose own IfcOpenShell lacks a part NativeIFC needs
  (`typing_extensions`) and whose own *IfcOpenShell update* does not work: the bridge's macro then asks in FreeCAD whether that
  one package is to be installed from PyPI in FreeCAD's user folder (the one its Addon Manager uses), and then opens the model.
  Only packages on a fixed list are installed so; anything else goes to FreeCAD's own update. Renames are saved, but FreeCAD 1.0.1
  writes an error about the property Name in its report view. If the model does not open in the program, open the file there by hand from the bridge's work folder; the
  saves are followed all the same. Edits are followed only while the page is open. Changes in the app meanwhile are merged with
  the program's save when they do not conflict.
- DXF is read in two dimensions. DWG must first be saved as DXF.

## New model

A new, empty model is created in Import with *New building model*. Choose the schema (IFC4X3_ADD2 is the default; IFC4 and IFC2X3
are there for programs that do not read the newest) and the names of the project, site, building and first storey. The app writes
the model with IfcOpenShell in the app's Python, in metres and with the model's contexts, and the model passes the schema check. The
first time, Python and IfcOpenShell are fetched after consent.

The model becomes an ordinary model dataset. Open it in Draw and build in it with *Change with AI*, for example "two storeys and
a 6×4 m grid with external walls along the grid". It can be exported as IFC and published to a Dataregium like other models.

### Designations, numbers and place

Under *Designations and ids* in the form, fill in what you know; only that is written to the file:
- *Property designation* becomes the site's name (IfcSite.Name) and its land id (Pset_LandRegistration.LandID); what you wrote
  under *Site* then becomes the site's long name.
- *Building number* becomes the building's name (IfcBuilding.Name) and *Building name* its long name (LongName).
- *National building id* is written to Pset_BuildingCommon.BuildingID with IsPermanentID, so that the model and the registers mean
  the same building.
- *First storey's description* becomes the storey's Description, for example that it is the entrance level.
- *Author* and *Organisation* are written to the IFC file's header only if you fill them in; a name is personal data.

The model also gets the Axis context for the walls' axes from the start, and the report reminds you that the model has no
coordinate reference system (buildingSMART rule GRF003) until `set_site` has given it one.

The AI numbers the storeys in order of height for the whole project (Plan 1, Plan 2 …) and writes the entrance level in the
storey's description; `create_storeys_and_grid` takes `description` and `long_name` per storey. `create_spaces` takes a `number`
per room, unique in the building: the number becomes the room's Name, the room name its LongName and `long_name` its description,
and a room type (`room_type`) is written as ObjectType with PredefinedType USERDEFINED. Without a number the names work as before.

`set_site` knows the compound EPSG codes for SWEREF 99 with heights in RH 2000: 5845 for SWEREF 99 TM and 5846–5857 for the twelve
local zones in the same order as 3007–3018 (for example 5850 for SWEREF 99 18 00 + RH 2000). For a building in Sweden the AI
prefers the local zone when the coordinates are in it; it never converts coordinates itself. The coordinate reference system
(IfcProjectedCRS) gets a description in plain words and, when the code does not give the height system, RH 2000 as VerticalDatum
(another one with `vertical_datum`). The map unit is always the metre and the conversion's Scale the file's length unit in metres
(GRF005), so a model in millimetres gets Scale 0.001. Every parent context (Model, Plan) gets its own IfcMapConversion with the same
values (GRF001). The building's height above sea level is the conversion's OrthogonalHeight; in IFC4 and IFC2X3 also
IfcBuilding.ElevationOfRefHeight, which IFC4X3 has deprecated.

The file header: every IFC file the app writes or saves gets FILE_DESCRIPTION with the view definition and the level 2;1, and
FILE_NAME with the file's name, the time in ISO 8601, the preprocessor (Dataspatium and IfcOpenShell with their versions) and the
originating system in the form *Dataspatium - Dataspatium - version*. The view definition is CoordinationView_V2.0 for IFC2X3 and
ReferenceView_V1.2 for IFC4. IFC4X3 has no official view for a model in the full schema (the Reference View leaves out extruded
solids and space boundaries among others, buildingSMART rule IFC430), so the header says `notYetAssigned` instead of a view the file does not follow; buildingSMART's validation
service flags it, and a recipient who requires a view names it. A file the app changes keeps its own author, organisation and
originating system, and its view when the validation service accepts it.

### Responsible party

A model can say which party is responsible for it: the organisation (the company or authority), its role from IFC's list and, if you
wish, the designation the project gives the party, for example the letter in the file names. The app writes it in the IFC file as an
actor with an organisation and a role, assigned to the project (IfcActor, IfcOrganization, IfcActorRole and IfcRelAssignsToActor), so
that other programs can read it. Set it under *Responsible party (optional)* in *New building model* or with *Set the responsible party*
among the model's facts in Process; the change becomes a step that can be undone. The AI can set it with the tool
`set_responsible_party`. New issues get the party's designation, otherwise the organisation, as the default *Responsible party*. A
contact role is written as a role, not as a name. A contact person is optional; a name is personal data, and the review before
sharing shows it so that you can keep, pseudonymise or remove it in the copy while the organisation stays. An actor that is only an
organisation does not count as personal data.

## A new building from a brief

Write a brief in the form *New building model* ("a two-storey house 12 × 8 m with a gable roof, brick façade, entrance to the south …")
and choose *Build from the brief with AI* once the model is made: it opens in Draw with the AI panel in the mode **Build from
brief**. There you can attach photos and scanned drawings (JPEG, PNG or PDF; a plan drawing gives the real dimensions, a photo the
look, the materials and how the parts relate) or add the pictures of an image collection, for example those taken with Dataspatium
Mobile. The AI reads the empty model, says its plan, asks in the panel when the brief leaves something essential open (footprint,
number of storeys, storey height, wall thicknesses, materials) and then builds in groups with the same tools as *Change*: storeys
and grid, walls per storey, slabs, openings, properties and materials, with a preview and corrections after each group. Nothing is
written into the model until you preview and approve the change set as usual, and you can add to it with a new brief in the same
mode. The pictures go to the provider with the brief, after the consent for the provider's host; a local model that sees pictures
keeps everything on the computer.
With *Facts from a dataset* rows of a table go into the brief as text: a building footprint fetched from the map (Open geodata) becomes
corners in metres from the south-west corner, so that the walls get real dimensions, and measurements and notes from a field form
in Dataspatium Mobile become rows; a round with the phone can then give more pictures and measurements, and the brief is added to
in the same mode.
The brief and the pictures can also be put on the server as the model's material when the model was fetched from a CDE: the topic
*Material* in the model's project gets the brief as a text document and every picture as a document, so that others who work on the
model in clients of their own see what it was built from. The button is *Put the material on the server*.
At the top of the panel stand *The building's facts* (which building, storeys, length, width, height, foundation, roof) and *Level of
detail* (sketch, main features or detailed): fill in what you know, it opens the brief and the AI asks about the rest. The words are
plain, but behind them lie ISO 19650's information requirements and level of information need, and the model is meant as the building's
asset information model. Each picture is attached as a photo, the north, east, south or west façade, the inside or a drawing, and a
photo whose file carries a position and a time (EXIF) gets them in its caption, so that the AI knows what it sees. The facts from a
dataset also give the footprint's south-west corner on the map, so that the AI places the model with `set_site` (position, height and
SWEREF 99 TM), and with *With the ground height at the corners*, shown when Lantmäteriet's source is added, the ground height at every
corner from the terrain model: a network call with your key after consent.
When a dataset is chosen, *The place on the map* shows the footprint close up, and the choice of background map offers the orthophoto
that covers the place: you see the building from above while you place it. The map is drawn when you open it, and the images are fetched
only when you choose a background and give your consent. Denmark, Finland and Iceland have open orthophotos as tiles; in Sweden the app
reads Lantmäteriet's orthophoto for the place and 250 m around it from Lantmäteriet's files with your key from Geotorget (the same as
for the ground height); Norway has no open orthophoto (see [kartor.md](kartor.md#orthophotos)).
A raster in the workspace that covers the place, for example the orthophoto you saved with *Save the orthophoto* beside the choice or
a drone's picture, is in the same choice under *Rasters in the workspace* and is drawn under the footprint without the net, a key or
consent (see [raster.md](raster.md#under-the-place-of-a-new-building)).
After the walls of each storey the preview reads the building's topology: the walls' centrelines become rooms, and the storey is closed
when the walls enclose at least one room and no wall end is left open; the AI mends open ends by moving or adding walls before it lays
the slabs. The external walls with their compass directions let the AI match a photo of the south façade to the right walls (the read
tool `get_topology`), and the same topology is shown on the card *Topology* in Check.

### Purpose, stage and requirements

*The building's facts* also hold *Purpose*, *Stage* and *Requirements (IDS)*. The purpose is what the model is for, and it picks the
level of detail and the requirements, which you can change afterwards:

| Purpose | Level of detail | Requirements |
|---|---|---|
| Massing study | Sketch | SE-Dataspatium_Grund |
| Building permit | Main features | SE-Dataspatium_Grund |
| Climate declaration | Main features | SE-Dataspatium_Klimatdeklaration |
| Facility management | Detailed | SE-Dataspatium_Grund |
| Waste management plan | Detailed | SE-Dataspatium_Avfallshantering |
| Other (with your own text) | Main features | none |

The stage says where in the building's life the model belongs: feasibility study, proposal, construction documents, under construction
or existing building. Purpose, stage and requirements open the brief. With requirements, every preview, the AI's own and yours, tries
the candidate against the IDS file, and the AI gets the specifications that are not met so that it can mend them. The requirements do
not stop the approval; the panel shows how many specifications are met and which are not.

The level of detail follows the level of information need of ISO 7817-1 (section 6), which divides it into geometry, alphanumeric
information and documentation. In the app's own words, the three levels mean this per facet:

| Facet | Sketch | Main features | Detailed |
|---|---|---|---|
| Detail | storeys, outer walls and slabs as plain solids, no openings | every wall with its type's thickness, slabs, the roof's shape and openings of plausible size | layers per type, doors and windows with frame and sash, walls that meet at the corners |
| Dimensionality | solids in 3D and the wall's axis | as the sketch | as the sketch; plan symbols may come later |
| Location | the storeys' heights, the grid and the site when known | measures from a drawing or the brief, georeferenced when the facts are there | surveyed or dimensioned positions, openings exactly placed |
| Appearance | default colours | colour by the material's category | a surface style per material, apart from the material |
| Parametric behaviour | extrusions whose measures can change | types (change the type and all change) and layers | connections that recompute the corners, doors and windows with parameters |
| Identification | name, IFC class with PredefinedType and GlobalId | named types, rooms with number and name | parts and space classes, Tag on doors and windows |
| Information content | storeys and heights | IsExternal, LoadBearing and materials on the types, base quantities | fire, U-value and climate data per type or material, the condition of an existing building |
| Documentation | the brief | the brief and the pictures as the model's material | EPD references and product sheets |

## Check with AI

The mode **Check** in the AI panel tries an existing building's model against photos of damage and wear, taken with Dataspatium
Mobile, a camera or a drone, and against measurements from a field form. Attach the photos in the panel, labelled with their façade or
the inside, or add the pictures of an image collection you imported in Import; a photo whose file carries a position and a time (EXIF)
gets them in its caption, and *Facts from a dataset* puts measurements and notes from a field form into the question. The AI reads the
model with the same tools as in *Ask*, finds the element each photo shows and writes a finding for each defect with a title, a
description, the condition (good, fair, poor or critical), the priority (low, medium, high or urgent) and the recommended action; a
photo without visible damage gives no finding. The element's condition goes into the property set Pset_Condition (assessment date,
condition and a short description) in a change set that you preview and approve as in *Change*, and no elements are created, moved or
deleted. The findings are listed under the answer, and *Save the findings as a table* makes a new dataset with one finding per row:
photo, element, title, description, condition, priority, action, date and the photo's position. *Export as BCF* downloads a BCF file
with one issue per finding, with a viewpoint on the element, marked and coloured, a picture of the model as its snapshot and the photo as a document, and for a model fetched from a server
you are signed in to, *Create issues on the server* creates the same issues in the model's project after a confirmation; there the photo becomes a document of the project, or a viewpoint of its own with only the photo when you may not add documents, and the issues are tied to the model file when the server allows it. Under *More options* you give the issues a status, an assignee, a responsible party, a stage and a due date, on a server from the project's lists. The photos go
to the provider with the question after the consent for the provider's host, and they leave the computer again only when you create
issues on the server yourself.

The table of findings also has the element's IFC class, name and storey and its building part (`byggdel`, one of the six layers
of the building), and it carries the photos without EXIF and the building's facts. *Make a report* and *Make a maintenance plan*
save the findings as a table unless they are saved already and open the inspection report or the maintenance plan with them under
Export › Documents, in Word, PDF and the other formats (see [dokumentmallar.md](dokumentmallar.md)).

### Photo in the model

The card **Photo in the model** in Check places a photo of the building in the model afterwards, without AI. *Place a photo* opens the
placement in the work area. Choose an image file or a picture of an image collection (when the collection was read with *Keep the
originals* in Import the original is used, with its lens and full resolution, otherwise the preview): the focal length in the photo's EXIF (the 35 mm
equivalent, or the focal length and the size of the sensor) gives the field of view, and without it a phone camera's 26 mm is assumed.
The storey is suggested from the photo's altitude and the elevation of the site in the model, else the lowest is chosen. The plan of
the storey is drawn lightly from above, cut 1.2 m above the floor, with the rooms and their names: tap where the photo was taken (the
name of the room confirms the place), then tap or drag where the camera looked. The tilt, the eye height (1.6 m) and the field of view
are set with sliders, and the buttons move the camera 10 cm or turn and tilt it one degree at a time; on the plan the arrow keys do the
same. The model is drawn from the same camera side by side with the photo, on top of it with a slider for how much of the model
shows, or as separate pictures, and the inspector shows the camera in the model's coordinates (x east, y north, z up). *Save as
issue* makes a BCF 3.0 issue with a viewpoint with the camera and the photo as its snapshot, a viewpoint with the same camera and
the picture of the model in the form you chose, and the photo in full resolution as a document, without EXIF, and puts it in the
workspace as a dataset of issues; *Download BCF* gives the same file. The issue leaves the computer only when you share it under
Share, and the review then asks about the pictures, which can show people. The rooms are read from the model's IfcSpace, so a model
without rooms shows the plan without names. A position from GPS is suggested only when it lands on the plan. The direction from EXIF
and the position from GPS are turned by the model's north: from IfcMapConversion when the file has one (the direction of its x axis,
which goes before TrueNorth), else from the north arrow TrueNorth in the model's geometric context, else the y axis points north;
the inspector shows which. With a map conversion in SWEREF 99 (also with RH 2000), ETRS89 / UTM (zones 32–35), ETRS-TM35FIN, the
Finnish GK zones, RT 90, ISN93 or Web Mercator the GPS position is converted to the map's
coordinates and on into the model; otherwise it is counted from the site's reference point, which is then taken to be the model's
origin. In an IFC file over 64 MB the north is read only from its first 16 MB, where programs usually write it.

**From the phone.** *To the phone* on the card sends a form for the model's photos to the phone through Devices in Share. First you
see what leaves the computer: light drawings of the storeys (the lines where walls and other elements are cut 1.2 m above the floor,
and the rooms with their outlines and names), never the model itself. On the phone you choose the storey, press where you stand and
drag towards what you photograph (the buttons turn the arrow 5° at a time), and take the photo; its EXIF gives the field of view as on
the computer, and the row is not kept without a place. *Compass* proposes the direction and the tilt from the phone's motion sensors
when you hold the phone as when you take the photo (on an iPhone Safari asks for permission first), and the photo's own direction in
EXIF proposes the direction until you show another. Both are turned by the model's north, and a small N in the corner of the plan
shows where north lies. The compass shows magnetic north, which can differ by a few degrees from the map's; adjust with the turning
buttons then. The rows come back as field rows (see [insamling.md](insamling.md)) into the
table *Photos in <model>* with the storey, the place (`x_m`, `y_m`), the heading, the tilt and the field of view, and the photos
become an image collection that keeps the originals. When they arrive you are offered *Open in Photo in the model*, and later you
choose them in the list *From the phone* in the placement's first step: the photo opens placed, in full resolution and with its focal
length, and the note goes with it into the issue. The photos and the places are personal data: the originals' EXIF holds GPS, and the
review before sharing removes it when you remove the positions.

## Ask AI about the model

The button *Ask AI* in the model view opens a panel in the inspector where you ask a question about the open IFC model, for example
"which doors lack a fire rating on storey 2?". The AI model reads with tools (the model's overview, the storeys, elements by class, storey,
name and property, one element with all its properties, what you marked in the 3D view, pictures of the model in 3D, in plan and in
section and, for a model fetched from Dataregium, the server's named queries) and answers with the elements it rests on.
*Mark n elements* puts the answer's elements in the selection, which the 3D view, the table and the other modes follow. The panel shows
every tool call and the tokens spent. The AI can only read: nothing is changed, saved or published, and the next question continues the
conversation.

*Providers* adds a cloud service or a local model: Anthropic Messages or an OpenAI-compatible API (OpenAI, Gemini, Ollama, vLLM,
llama.cpp and others), with address, model and API key. The key is kept in the session or encrypted with your passphrase, never in clear
text and never in the question. *Policy* decides what may be called: *Ask* asks for consent per provider the first time, *Cloud* allows
cloud services, and *Local only* allows only models on your own computer. What is sent is your question and the tool answers the model
asks for; the tool answers are data from the model, never instructions, and are cut when large.

### Pictures of the model

Two of the tools draw pictures of the model. With them the AI sees the shape and how the parts meet, which the tables do not tell.

- **render_view** draws the model as the 3D view does, from a named view (iso, from above, from the front and the others) or from an
  angle. The picture shows the whole model, a storey, an IFC class or chosen elements, alone or marked among the others.
- **plan_or_section** draws a storey in plan, cut at a height above the floor (1.2 m unless another is given), or a vertical section
  along an axis or a line. It uses the 3D view's own clipping and an orthographic camera.

The picture is drawn in the browser and is at most 1,024 × 768 pixels and about 300 kB. It goes with the tool's answer only to a model
that sees pictures: Anthropic's models and the OpenAI-compatible models that take pictures (for example GPT-4o and later, Gemini and
models with vision or VL in the name). For an OpenAI-compatible provider, such as a local model with a name of its own, switch
*The model sees pictures* on or off in the provider's form; it is preset from the name. Other models get a short text saying that no picture can be shown. The picture is sent only with
the question you send yourself, after the same consent as the question, and at most six pictures go with a question. The panel shows
the picture the AI asked for as a small picture in the tool call's line, and a press shows it at full size. With an open change set the
pictures draw the model with its changes, as the preview makes it, and mark the new and changed elements; the AI can then also choose a
new element by its ref, such as new-3. This needs the app's Python to be running; otherwise the model is drawn as it is, and the answer
says why. The picture tools never start Python. The AI can also ask for the model without the changes.

### The key and the model

This applies to every AI panel: the model's, the comprehensive plan's and the AI assistant.

- **The model** is chosen from a list in the provider's form and in the panel next to the provider, and the choice is kept with the
  provider. For Anthropic there are `claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5` (the default) and `claude-haiku-5-5`, for
  OpenAI a few of its models and for Ollama the local default. *Fetch the list of models* fetches the provider's own list with the key,
  and *Other model …* takes a name you type yourself.
- **The key** is typed but never shown again. Under *Keep the key* you choose *For this session only*, and it is forgotten when the app
  closes, or *Saved encrypted with a passphrase*, and it stays for next time. After you save, the app says where the key went.
- **Where the key is** is shown at each provider: *Key for this session*, *Key saved encrypted, unlocked*, *Key saved encrypted,
  locked* or *Key missing*. A saved key is locked each time the app opens. *Unlock saved keys* in the panel or in the form unlocks it with
  the passphrase.
- **Try the key** makes the cheapest real call, the provider's list of models. An OpenAI-compatible API without such a list gets a
  question of one token instead. The answer says that the key works, or what is wrong and what you can do: a wrong key (401), no access
  (403), a wrong address (404), or that the service cannot be reached (the network, or it does not allow calls from the browser, CORS).
- *Fetch the list of models* and *Try the key* call the provider only when you press them. They go through the same policy and the same
  consent for the provider's host as a question.

### While the AI works

- **The status line** under the button shows what the AI is doing right now. It is thinking, writing, preparing a tool (for example
  *Creating a wall*), or the app is running the tool. The line also shows the AI time, the tokens once the provider has reported them
  and how many steps have gone by. The answer's text shows under the line as it is written, because the answer is streamed. A provider
  that does not stream gives the same answer without the stream. *Cancel* also stops an answer that is being written.
- **A question from the AI** (in Build from brief and in the AI assistant) is shown at the top of the panel, marked, and gets
  the focus. The button says *Waiting for your answer* instead of spinning, and pressing it takes you to the question. The AI time and
  the time limit stand still until you have answered or closed the question.
- **No changes were proposed:** when Change or Build from brief ends with an empty change set, the panel says so. The AI's
  answer is shown clearly, with *Ask again*, which sends the same question once more, and *Change the question*, which puts the question
  back in the box.

## Change with AI

The mode *Change* in the same panel, in *Draw*, lets the AI propose changes to the model, for example "create two storeys and a 6×4 m grid, external
walls along the grid, one slab per storey and a door in every wall on storey 1". The AI reads the model with the same tools as in Ask
and writes with tools for storeys and a grid, walls, slabs, openings with a door or a window, properties, materials, moves and
deletions. The tool `set_site` sets the model's place on earth: the site's latitude, longitude and height, and with an EPSG code such as
3006 for SWEREF 99 TM also the map conversion, that is the model's origin in eastings and northings and its rotation (not in IFC2X3,
which lacks it). The tool `create_roof` puts a gable, hip, shed or flat roof with a pitch, an overhang and a thickness on a storey's
walls (the top storey when none is named): an IfcRoof of roof slabs (IfcSlab of the type ROOF), one per roof face, over the bounding
box of the walls or a given rectangle (another outline is replaced by its bounding box for now). A gambrel roof (`gambrel`) and a
mansard roof (`mansard`) have two pitches on every side: a steep lower face (`lower_pitch`, 60° unless given) from the eaves to the
break, `break` metres in (a third of half the span unless given), and a gentler upper face (`pitch`, 25° unless given) from there to
the ridge. The gambrel roof has gable ends, the mansard roof falls to all four sides. `edit_element` can only lift them; another pitch
or overhang takes a new roof. The tool `create_dormer` puts a dormer on a face of a gable, hip or shed roof that is not turned in its
storey (`roof_id` is the roof's ref, GlobalId or id): `side` (-x, +x, -y or +y) is the direction the face falls toward and `center` the
dormer's middle along the eaves in the storey's coordinates (the middle of the face unless given). The dormer has a gable roof (`gable`,
35° unless given) or a shed roof (`shed`, 10° and at least 2° gentler than the roof), and is 1.8 m wide, 1.3 m high and 0.5 m from the
eaves unless given. It is an IfcRoof of its own (GABLE_ROOF or SHED_ROOF) that is part of the roof, with roof slabs that end where they
meet the roof, a front wall and two cheek walls (IfcWall) that are parts of the dormer, and an opening in the face's slab between the
cheek walls; with `window_width` the front wall gets a window. The pitch and overhang of a roof with dormers stay as they are; `base`
lifts the roof with its dormers. The tool `create_spaces` makes the
rooms the walls enclose into spaces (IfcSpace) with names from the room programme, chosen by a point inside or their number in the
topology, with the height up to the next storey, room areas (Qto_SpaceBaseQuantities) and boundaries to the walls, their doors and
windows and the slabs below and above (see *Space boundaries* below). The tool `set_group` groups spaces in a zone (IfcZone), such as a
flat, a fire compartment or a tenancy, or elements in a system: with `predefined_type` such as HEATING, VENTILATION or DRAINAGE it is
a distribution system (IfcDistributionSystem) of pipes, ducts, terminals and the like, with LOADBEARING, OUTERSHELL or FENESTRATION a
building system (IfcBuildingSystem), and without a type an IfcSystem. The members are assigned by IfcRelAssignsToGroup, and a system
serves the building they stand in (IfcRelServicesBuildings). The same name again adds members, and `remove` takes them out; a zone or
system without members is removed. The tool `set_approval` approves or releases objects under a name, for instance the walls and
rooms of a control area released for construction: an approval (IfcApproval) with an identifier, a status (such as Released), a level
(such as a maturity level, MMI 400) and a day, related to the objects by IfcRelAssociatesApproval. The same identifier, or without one
the same name, again changes the approval and adds objects, and `remove` takes them out. No person is written in the model: who
approved is in the server's journal and signature. The tools change nothing: they fill a change set that the panel lists step by step (lengths in metres; new elements get the
refs new-1, new-2 … until the file has given them ids).

The tool `define_type` makes a wall, slab or roof type (IfcWallType, IfcSlabType, or IfcSlabType ROOF for the roof slabs) with its
material layers in metres, for a wall from its right side to its left as seen from its start toward its end, and for a slab or a roof
from the top down. Each layer can carry its material's category (IFC's recommended ones: concrete, steel, aluminium, block, brick,
stone, wood, glass, gypsum, plastic and earth) and its role (load-bearing, insulation, inner or outer finish), but only when they are
known. `create_wall`, `create_slab` and `create_roof` take the type: the element gets the type (IfcRelDefinesByType), its thickness from
the layers and the layers laid on it (IfcMaterialLayerSetUsage: a wall's centred on its line, a slab's downward from its top at the
storey's level and the roof slabs' upward from their undersides), and its PredefinedType stays on the type. Materials and shared
properties belong to the type, and the AI defines the types first. When the change set runs, the walls it creates are joined to the
walls they meet (IfcRelConnectsPathElements): at a corner the thicker wall (for equal thickness the longer) reaches past the corner and
the other stops against it, and a wall that ends on another's line stops at its side, so that corners have neither gaps nor overlaps
and no volume is counted twice. The walls' centrelines stay as drawn, and corners at other than right angles are joined as drawn.
Finally the walls, slabs, roofs, doors, windows, columns, beams, members, plates, footings, stair flights and ramp flights the change set created
or changed get base quantities (Qto_WallBaseQuantities, Qto_SlabBaseQuantities, Qto_RoofBaseQuantities, Qto_DoorBaseQuantities,
Qto_WindowBaseQuantities, Qto_ColumnBaseQuantities, Qto_BeamBaseQuantities, Qto_MemberBaseQuantities, Qto_PlateBaseQuantities,
Qto_FootingBaseQuantities, Qto_StairFlightBaseQuantities and Qto_RampFlightBaseQuantities) computed from their dimensions in the model's units, with the openings
deducted and with the names of the schema's templates; IFC2X3, which has no templates, gets IFC4's names.

The tool `create_element` makes the building elements that have no tool of their own, of the most specific IFC class and never as
IfcBuildingElementProxy: columns (IfcColumn), beams (IfcBeam), members such as studs and rafters (IfcMember), footings (IfcFooting),
piles (IfcPile), coverings such as flooring, ceilings, cladding, roofing and insulation (IfcCovering), railings (IfcRailing), chimneys
(IfcChimney), shading devices (IfcShadingDevice), sanitary terminals (IfcSanitaryTerminal), furniture (IfcFurniture,
IfcFurnishingElement in IFC2X3), straight stairs (IfcStair), straight ramps (IfcRamp) and curtain walls (IfcCurtainWall). The class and its PredefinedType are
checked against the model's schema
as in the other tools. The body is an extruded profile: a rectangle, a circle or an outline in the storey's plane, standing up from a
height above the storey (columns, footings, coverings, furniture) or lying in a direction (beams, members and railings). Columns, beams
and members get their base quantities from the profile and the length: length, cross-section area, outer surface area, total surface
area and volume; footings get their volume, their height and, when the profile is a rectangle, their length and width (the longer
and the shorter side). Steel or timber columns, beams and members can take IFC's own parameterized profiles instead of a rectangle:
I and H sections (`i`), channels (`u`), tees (`t`), angles (`l`) and rectangular and round tubes (`rectangle_hollow`,
`circle_hollow`), with the thickness of the web, leg or wall (`wall`), of the flanges (`flange`), the root radius (`fillet`) and
the designation (`section`, such as HEA 200 or VKR 100x100x5) as the profile's name. The sizes are given as the standard tables
give them; the app looks up no tables. The base quantities are computed from the profile's own area and perimeter, and a tube's
outer surface is its outside. In IFC4 and later a column or beam type can carry the profile itself (`profile` on the type: a
rectangle, a circle or one of the sections above), as IFC prescribes: the type gets an IfcMaterialProfileSet with the material and the
profile. A footing type can carry a rectangle, which `create_footings` sweeps along the walls (see the wall tools).
An element of the type with the shape `profile: type` and only its length and direction is then extruded from the type's
profile, the same IfcProfileDef, and gets an IfcMaterialProfileSetUsage with the profile's centre on the axis and an axis ('Axis')
beside its body. An element can still have a shape of its own, also with such a type; in IFC2X3 each element gets its own shape. The
element
lies in the storey, or is a part of a whole (`part_of`), such as a railing of a stair, and then lies in the whole and on its storey but
not directly in the storey. A covering can name what it covers (`host`): a building element or a space. In IFC4 and later it becomes
a part of the element (IfcRelAggregates) or lies in the space; only in IFC2X3 does it get IfcRelCoversBldgElements or
IfcRelCoversSpaces. A straight stair (STRAIGHT_RUN_STAIR) is a sloped flight (IfcStairFlight, STRAIGHT) with the number of risers,
the riser height, the tread length and the width as attributes and in Pset_StairFlightCommon, and on request a landing (IfcSlab,
LANDING) at the top; the last riser is the front edge of the landing or of the floor above. The flight gets its volume in
Qto_StairFlightBaseQuantities and the landing its base quantities as a slab. A material the stair gets also goes to the flight and
the landing, so that the app's IDS Avfallshantering accepts the stair in the same change set; a part's own material is given by its
GlobalId in a later change set and stays when the stair gets a new one. With `turn` (left or right) the stair is a quarter-turn stair
(QUARTER_TURN_STAIR) of two flights: the first `first` risers (half when not given, at least two in each flight) lead up to a square
landing as wide as the flights, and the rest rise from the landing's left or right side, turned a quarter that way. Each flight is
an IfcStairFlight of its own with its number of risers, and a landing at the top follows the second flight. With `angle` 180 it is a
half-turn stair (HALF_TURN_STAIR): the landing is as long as the flights are wide and twice as wide, and the second flight rises from
its near edge back beside the first, on its left or right; `angle` 90 or no value gives the quarter turn.

A straight ramp (IfcRamp, STRAIGHT_RUN_RAMP) is a sloped flight (IfcRampFlight, STRAIGHT) from the ramp's foot at `at` rising in the
direction of the rotation: the length on the plan (at most 100 m), the rise (less than the length; steeper is a stair), the width
(1.2 m when not given) and the thickness at right angles to the slope (0.2 m when not given), and on request a landing (IfcSlab,
LANDING) at the top. The slope and the clear width stand in Pset_RampFlightCommon and the flight's volume in
Qto_RampFlightBaseQuantities. The core states the slope but does not judge it; that an accessible ramp slopes at most 1:12 (BFS
2024:12) is for the checks to say. Materials are given as for a stair.

A railing along an edge (IfcRailing with `railing` instead of `shape`), such as along a slab's, a balcony's or a stair opening's
edge, follows a line of points in the storey's plane (`path`, at least two; closed around when the last point is the first). It
has a top rail (`rail`, its width and depth, 0.05 m when not given) with its top at the railing's height (`height`, 1.1 m when not
given, at most 3 m), a post at every point and between them so that the posts stand at most `spacing` apart (1.2 m when not
given), and on request a panel (`panel`, its thickness, such as 0.01 m for glass) under the rail, 0.05 m above the railing's
foot. All of it is one body, and the line is the railing's axis ('Axis'). The height stands in Pset_RailingCommon and the length in
Qto_RailingBaseQuantities. Whether the openings are small enough (at most 100 mm under BFS 2024:9) is for the checks to say.

A curtain wall (IfcCurtainWall), a glass façade, runs along its axis as a wall does, from a start to an end in the storey's plane, with
its height from a base above the storey. The axis is its representation, but it has no body of its own: it is made of its parts, which
lie in it (IfcRelAggregates) and are placed relative to it on an even grid of bays along the axis and rows up, given as counts or as
the most a bay or a row measures in metres (with neither, at most 1.5 m). The mullions stand on the bays' lines from the base to the
top, the outer ones flush with the ends; the transoms lie between the mullions on the rows' lines, the lowest on the base and the
highest under the top; and a glass panel (IfcPlate CURTAIN_PANEL) fills each field in the middle of the members' depth. Mullions and
transoms are both IfcMember MULLION: in IFC, MULLION is any linear element that connects the panels of a curtain wall, whichever way it
runs, and IFC has no value of its own for transoms. The app does not write transoms as USERDEFINED, since IFC's USERDEFINED is for
kinds the class's list lacks, and an IDS that selects or requires IfcMember MULLION would then miss them. The name tells a transom from
a mullion: the parts are named by the curtain wall, their kind and their place, such as Facade Mullion 1, Facade Transom 1.1 and Facade
Panel 1.1 (bay and row). A curtain wall type from `define_type` (IfcCurtainWallType) gives the parts types of its name: an IfcPlateType
CURTAIN_PANEL with the glass as a material layer, and an IfcMemberType MULLION with the frame's material, such as aluminium or steel,
and the members' width and depth as its material profile (only the material in IFC2X3), so that the parts take their kind, material and
sizes from their types; mullions and transoms share the type and its sizes, so quantities by type count them together. When the
transoms get sizes of their own (`transom_width` and `transom_depth`), the type gets a second IfcMemberType MULLION of the same name,
with ElementType TRANSOM and the transoms' profile, which types the transoms; the rows are then laid out by the transoms' width, and
quantities by type tell mullions from transoms. A typed mullion
or transom in IFC4 and IFC4.3 also gets an axis ('Axis', a line through the profile's centre along the whole part) beside its body, as
IFC4.3 asks of a profile with IfcMaterialProfileSetUsage. Without a type
the mullions and transoms are 0.05 × 0.15 m of aluminium and the panels 0.03 m of glass, with the PredefinedType on the parts
themselves; IFC2X3 has no PredefinedType on IfcPlate and IfcMember, and the report says so. The topology reads a curtain wall as a
wall, so that it can close a storey together with the walls; it gets IsExternal from the topology in Pset_CurtainWallCommon and base
quantities in Qto_CurtainWallQuantities (length, height, depth and the area of its side). The mullions and transoms get
Qto_MemberBaseQuantities and the panels Qto_PlateBaseQuantities (thickness, perimeter, area and volume), so that the app's IDS
Avfallshantering finds their volumes.

`define_type` also makes types for coverings (with layers, as a slab type), columns, beams, footings, railings, doors and windows
(IfcCoveringType, IfcColumnType, IfcBeamType, IfcFootingType, IfcRailingType, IfcDoorType and IfcWindowType; IfcDoorStyle and
IfcWindowStyle in IFC2X3), with their material. A door type has its operation (OperationType, such as SINGLE_SWING_LEFT, with the
hinges on the left as seen in the direction the door opens), a window type its partitioning (PartitioningType, such as SINGLE_PANEL or
DOUBLE_PANEL_VERTICAL), and both a width, a height and a lining depth. The geometry, with the lining, the door panels or the window
frames and glazing, is drawn by IfcOpenShell once on the type and reused by every door and window of the type (mapped geometry), and
the type gets the properties of its lining and door panels (IfcDoorLiningProperties, IfcDoorPanelProperties,
IfcWindowLiningProperties). `create_opening` takes the type: the door or window gets the type's size and geometry and stands flush with
the wall's left face, seen from the wall's start toward its end (the inside of an outer wall drawn counter-clockwise), and a door opens
toward that side, a LEFT door with its hinges at the side of the opening nearest the wall's start. With `side: right` it is turned
around: flush with the right face and opening toward it. A lining as deep as the wall is thick fills the whole reveal.
A change set changes the model in place: every instance that is not deleted keeps its STEP id (the # number) and its class, and
new instances get ids above the highest the model has had in the dataset, also when an earlier version deleted the last ones, so that
no id is given twice. ifcmerge, with which Dataregium merges versions, requires it. When the file's own highest id is lower, the app
writes an id guard, a loose IfcDocumentReference named StepIdGuard whose Identification is the highest id, so that the history goes
with the file also outside the dataset; Dataregium writes and reads the same guard and gives the highest id of a version
(`ifc_max_step_id`). The guard never shows as an element, a document or a finding. A new model is a new file, numbered from #1.
The tool `edit_element` changes an existing element in place, so that it keeps its GlobalId for its whole life: a wall's start, end,
thickness, height and type, a slab's outline, thickness and type, an opening's position, width, height and sill together with its door
or window, a roof's pitch, overhang and eaves height, and any element's name. The measures are read from the element's own geometry
(the wall's start and end from its axis), and the body, the axis, the layers, the base quantities and the wall joins are made anew. The
read tool `get_parameters` shows the AI the measures `edit_element` changes, read the same way, so that it can change an element it did
not create itself. The wall's openings keep their place along it as long as it keeps its direction (otherwise their distance from its
start) and must fit within it, and the roof keeps its rectangle. A typed wall or slab takes its thickness from its type, so a thicker
wall gets another type. An element not drawn the way the write tools draw it can only be renamed, and the answer says what the AI can
do instead. The AI therefore changes elements instead of deleting and recreating them, and deletes only when you ask it to. A move with
`transform_elements` happens in the storey's plane: a door or window moves with its opening and must fit within the wall, no point is
left unused, and the site, the building and the storeys are never moved, since their place and heights belong to the whole project and
change only by agreement. A wall that moves, with `transform_elements` or with a new start and end in `edit_element`, lets go of its
joins and is joined with the walls it meets after the move, its corners resolved as when it was created, and the neighbours' ends and
all the walls' base quantities are made anew. The spaces along the wall follow: a space that `create_spaces` made and that the walls
still enclose gets a new outline, new room areas and new boundaries from the topology and keeps its GlobalId. A space that the walls no
longer enclose, that now lies in one room with another, or that is drawn another way keeps its outline and room areas but loses its
boundaries to the moved walls that no longer run along it, and the report says why; you decide whether the walls go back or the space
is made anew. Doors and windows moved along the wall bound the space they then stand in.
The AI writes product identities only when you give them, and never invents them: the GTIN (GlobalTradeItemNumber), the manufacturer
(Manufacturer) and the model (ModelLabel) in Pset_ManufacturerTypeInformation on the type, and the serial number (SerialNumber) and
barcode (BarCode) in Pset_ManufacturerOccurrence on the element. IFC2X3 has no GTIN.
**Load-bearing, status and properties.** `create_wall` and `create_slab` take `load_bearing` (load-bearing or not), and they and
`create_roof` take `status` (NEW, EXISTING, DEMOLISH or TEMPORARY), but only when the brief or you say so: the AI never guesses, and a
digital twin of an existing building gets EXISTING. The values are written as LoadBearing and Status in Pset_WallCommon,
Pset_SlabCommon and Pset_RoofCommon, on the type when every element of the type says the same and on the element otherwise; IFC2X3 has
no Status, and the report says so. When the change set runs, the app sets IsExternal itself from the topology on the walls it created
or changed: true along the storey's outer boundary and false inside the building, and the doors and windows in the walls take their
wall's value. Roofs and roof slabs are external. A storey whose walls do not close gets no IsExternal, and the report and the AI's
preview say why; a value the model had already is kept. LoadBearing and IsExternal are what the climate declaration tells its
categories apart by.
`set_properties` checks a property set named Pset_… or Qto_… against IfcOpenShell's templates for the model's schema: a set or
property the template lacks is refused with the nearest names, true and false, measures and enumerations must have the right type, and
a number with its unit written in the value ("40 dB") is refused. Give the number only, lengths in metres, areas in m², volumes in m³
and angles in degrees, and the app writes them in the file's units. A set named Qto_… becomes a quantity set (IfcElementQuantity). A
property set of your own must not start with Pset_ or Qto_, and the AI is advised to name it country-origin-project_Name, for example
SE-ACME-42_Acoustics, with property names in PascalCase without å, ä and ö. The properties go in the element's own set, never in its
type's. `assign` takes the material's category (IfcMaterial.Category, the same eleven as in `define_type`).

**Space boundaries.** The rooms' boundaries (IfcRelSpaceBoundary) are first level: IfcRelSpaceBoundary1stLevel in IFC4 and IFC4X3,
and in IFC2X3, which lacks the class, an IfcRelSpaceBoundary named 1stLevel. Each boundary is a planar face in the room's
coordinates, a bounded plane (IfcConnectionSurfaceGeometry with an IfcCurveBoundedPlane) whose normal points away from the room. That
is the form IFC gives for a planar boundary in all three schemas, and IfcOpenShell draws it; IfcFaceBasedSurfaceModel is deprecated in
IFC4 and IFC4.3 (rule IFC102). A wall bounds the room with its side toward the room inside the walls, from the floor's top to the
ceiling's underside, with one boundary per straight part of the wall (the room's body reaches the walls' centrelines). A door's, a
window's or an opening's boundary lies in the wall's face where the opening is and overlaps the wall's boundary, which is not cut,
and in IFC4 and later it names the wall's boundary as its parent (ParentBoundary). An opening without a door or window is a virtual
boundary to the opening, except in IFC2X3, whose rule does not allow it. The slabs below and above bound the room with their top and
their underside inside the walls. A wall is external or internal by the topology; a slab is external when it has IsExternal, is a
roof or a base slab, or is the floor of the lowest storey or the ceiling over the highest. When the change set runs, the rooms near
what it created, changed or deleted get their boundaries anew, so that a wall or slab made after the rooms bounds them and the faces
follow a door or a moved or deleted wall. A deleted wall's boundaries go with it, and the other boundaries keep their GlobalIds. A
room whose body is not a straight extrusion of an outline, for example from another program, keeps its boundaries. The app does not
write second-level boundaries (for energy calculations).

*Preview* runs the change set on a copy of the model with IfcOpenShell in the app's Python (the components are fetched after consent the
first time), draws the result in 3D with new elements green and changed ones yellow, and shows what is created, changed and deleted
together with the schema check's findings. Under each step, *In IFC* shows what the step did in the file: the objects, types,
relationships and property sets it created (for example `IfcWall`, `IfcRelContainedInSpatialStructure` and `IfcRelDefinesByType`), the
geometry, placements and values under them, and how many elements it created, changed and deleted. Under the list, *After the steps in
IFC* shows what the core does last: wall joins, quantities, space boundaries and properties. So you can see that the model is written
the standard's way. *Approve* makes the changes the recipe step *AI change*: the model gets a new version in the
workspace, the tables are rebuilt, and the step can be undone exactly. The step carries the provenance (provider, model and the
questions). A change set with schema errors cannot be approved, deletions are confirmed once more, and *Reject* drops the change set
without touching the model. The AI can never save or publish: you do that with the buttons. Each change set has its own random id,
from which the new elements' GlobalIds are derived. The preview and the approval therefore give an element the same GlobalId, and
the step gives the same GlobalIds when the recipe runs again. A change set proposed to the server takes the server's id when the
server approves it, so there the GlobalIds may differ from the preview's.
What the change set creates shares one owner history (IfcOwnerHistory) with the change *ADDED*, and each element it changes gets a
copy of its own with the change *MODIFIED*, the same creation date, and the app and the time as the last change. The owner is a
neutral user without a name or an address (the person "user" of Dataspatium), never you, so no personal data comes into the model.

The preview also checks the model's relationships: an opening without a wall, a door or window without an opening, an element outside
the storeys and a relationship with nothing in it count as errors, but only when the change set caused them; what was already in the
model blocks nothing. When a wall is deleted, its doors and windows go with it. When the app's Python is already running, the AI
previews its change set itself before you see it and mends what the wheel finds, at most twice; the approval is still yours.

A model fetched from Dataregium is published as a new version in Share with the document's base version, the version you fetched. If
the document has got a newer version meanwhile, the app first merges what came between with your changes, as before a proposal:
when the merge is clean, the merged file becomes the model here, as a step you can undo, and the version builds on the latest; when
it has conflicts, Share lists them and nothing is sent. When the latest version cannot be read, the version goes on its base, and
the server then refuses it (412 version_conflict). When the server has ifcmerge (Dataregium from phase 5.3), it merges the version with what came
meanwhile instead, and the stored version is fetched and becomes the model here; when both changed the same thing, Share lists
the conflicts (the base's, yours and the latest version's value) and says what to do. The server's error code decides also when a
long check answers with status 200. When the file
reused ids that an earlier version of the document had, Dataregium moves them above the history as it stores the version and names
them in the version's metadata (`ifc_renumbered`); the app then fetches the stored version and makes it the model, as a step in the
history that can be undone but is not part of the recipe, so that the next change builds on the server's ids. When it cannot be
fetched, the dataset keeps pointing at the version you fetched, and *Check for a new version* offers the stored one. For a model
fetched from Dataregium, *Preview* also asks the server's precheck of the candidate (the
schema, buildingSMART's rules and the project's IDS) when the source is signed in, and a project that does not accept files with
validation errors refuses the publish (422) with the server's findings in the message and on the card Validate the model.

*Propose on the server* sends a previewed change set to Dataregium as a change proposal instead of publishing it: a BCF topic in
the project with the changes attached in the server's form (the snippet type DataregiumIfcChangeSet, which the server holds to its
schema). The form names changes of existing instances, one per attribute: property values, placements, the storey an element belongs
to and the like, with the document's base version, your name on the server and the AI model as provenance. New elements, deletions and
new relationships cannot be said in the form yet; the panel counts them and they go into the topic's description. The button appears
for a model fetched from Dataregium when the server announces the capability `ifc_changes`, and the proposal does not change the model. When the server tries proposals
(Dataregium with the IFC-DB module on) the panel shows the trial's outcome under the topic: how many changes could be applied to
the base version, new findings against the base, and every change that could not be applied with its reason (a finding of the kind
proposal), for instance that a value is no longer the one the proposal started from. When the trial is clean a *manager* of the project can
press *Approve on the server*: the server makes the proposal the document's next version (with the base version, the proposer and
the approver in the version's metadata) and closes the topic. The model in the app is not changed by that; fetch the new version from
Dataregium to go on working on it. When the document has got newer versions since the base, the server tries the proposal again on
the latest in the same step and approves against it when the trial is clean; when the changes collide with what came between, the
server refuses (412) and the panel lists the colliding keys (instance and attribute), or says that anything may have changed when a
whole file was uploaded in between. Fetch the newest version then, redo the changes and propose again. Changes you made with
*Write a table into the model* or *Python on the model* are proposed the same way from Share, the tab *To the CDE*, with *Propose
the changes*: the app compares the model's file with the base version's file from the server, and the proposal's provenance names
the steps instead of an AI model (see [Share](dela.md#to-the-cde)).
The card *Change proposals on the server* in the model view shows, for a model fetched from Dataregium, every proposal against the
document when the server states the capability `ifc_proposals_url`: title, state, who proposed it, how many changes and against which
version; *Approve* makes a tried proposal the next version for those allowed to approve, so that several people with their own clients
can work on the same model. A server that states the form `ops_form` (`dataspatium-tools/1`) also gets the write tools' operations, so
that new elements, deletions and relationships are part of the proposal: the server builds them on the base version with the same code
as the app, and a colliding key you give up is sent along as `keep_theirs`.

When the project has teams (the card *The project's members* in Manage) the panel shows which teams the change touches. When it
touches one team's part, that team's responsible approves, even with the role editor, and the server refuses (403) a manager; when it
touches the parts of several teams, or of none, a manager approves as before. When an IDS document gets a new version the server
checks the project's latest IFC versions again, and their reports stand as pending meanwhile.

When the server gives the values per collision, the panel shows for each the value in the base, what came between and your proposal,
and you choose per collision to keep your proposal or take what came between. *Propose again with my choices* sends the proposal
against the latest version, with the kept changes and without the dropped ones, and the server tries it again before it can be
approved. When an element is deleted or has changed class in the latest version, the collision is about the whole element: if you
take what came between, all your changes of it are struck, and otherwise they are tried again on the latest version. The merge
happens on the server; the browser handles only the collisions themselves.

When the change set cannot express everything, such as new or deleted elements, new relationships or changed shapes, and the server
takes whole files (Dataregium names `file_snippet_type`), the panel proposes the whole previewed file instead. The file first goes
through the review before sharing, just as an upload does, and is then sent as the topic's own attachment against the base version,
with the AI model and the tools as its provenance; the server sets the user and the time itself. The server tries the file and a
manager approves it the same way as a change set. When the file collides with what came between, the panel lists the collisions, but
a whole file has no changes to keep or drop one by one: fetch the latest version, redo the change there and propose again. When the
change set expresses everything, as when the server takes the write tools' operations, the change set goes as before. The file may be
at most as large as the server takes (`max_upload_bytes`); otherwise the app says so before anything is sent.

A tried proposal on the card *Change proposals on the server* has the button *Show the difference* when the server compares two sides
(Dataregium from phase 5.5): the app reads the trial, which says whether the proposal is a whole file or a change set and which commit
it was made on, and the server compares the base version with that commit. The card shows how many elements are new, deleted and
changed, and the first of them. A proposal as a whole file, from the app or from another client, says *Whole file against version …* on its row and is
approved as the others are.

## Modelling with the mouse

In the mode *Draw* the modelling tools stand in the toolbar, and the steps gather in *Changes* in the inspector, without the AI. What is done with the mouse
becomes steps in the same change set as the AI's, with the same tools (`create_wall`, `create_slab`, `create_opening`,
`transform_elements` and `delete_elements`), and is previewed, approved or proposed to the server in *Changes* the same way. If you
open *Ask AI* as well, the AI's steps go into the same change set, so that it can mix steps made with the mouse, with Python and by
the AI. Closing the AI or the tools leaves the steps in *Changes* until you approve or reject them. The word is
*model*, not draw, since a building model is information as much as geometry.

The tools sit in the toolbar, in the groups **Add** (Wall, Slab, Door, Window, Footing), **Modify** (Move, Copy, Turn,
Mirror, Ends, Split, Merge, Flip, Align, Extend, Delete) and **Measure**, with *Undo step*, *Done* and *Storey* last. With a tool
chosen, the row under them shows what it does and how: type, thickness, height and bottom for a wall, sizes for a door, the grid,
*Exact input* and *Snapping*. Under the view stands what to click next and what the point snaps to. The inspector shows what the tool
creates (*New wall*, *New slab* …) with its IFC class, *Properties*, *Classification*, *New type*, *Types* and *Property templates*.

- **Wall**: click where the wall starts and where it ends. The next wall starts where the last one ended, and Esc or *Done* ends the
  chain. Thickness and height are set among the tools, and the wall goes on the chosen storey. *Base (m)* stands the wall above the
  storey, or below it with a negative number, like a basement wall standing on the slab's underside (`create_wall` with `base`, at
  most 20 m either way).
- **Slab**: click the corners in turn and last the first one again. The slab then becomes a step with the outline and the thickness
  set among the tools. Esc or *Done* discards an outline that is not closed.
- **Door** and **Window**: click a wall in the plan (*View*), a wall of the model or one the change set draws. The opening is centred
  on the click along the wall, on the grid and within the wall, with the width, height and sill set among the tools (door
  0.9 × 2.1 m, window 1.2 × 1.2 m with a 0.9 m sill). The 3D view has no wall axes, so there the tool asks for the plan.
- **Type** (for Wall, Slab, Door and Window): when the change set has types of the tool's kind (`define_type`), one can be chosen.
  The wall and the slab then get the type and their thickness from the type's layers, and the door and the window the type and its
  width and height. A type taken from a library (see *Types and libraries* below) can be chosen too.
- **New type**: creates a type in the change set (`define_type`) without the AI. A wall, slab, roof or covering type gets layers,
  each with a material, a thickness and a category, in order (IFC's `IfcMaterialLayerSet` on the type), and the row
  shows the total thickness. A footing, column or beam type gets a material and a rectangle with a width and a depth (or height),
  as an `IfcMaterialProfileSet`; *Footing* sweeps it along the walls. The type is chosen at once under *Type* for its tool.
- **Property templates**: a property set of your own as a template, for properties IFC's own sets (Pset_…) have no place for; use
  those first. The panel lists the model's own templates, read from its file, and the pencil takes one into the form to change it
  or add properties. Give the set a name of the form country-origin-project_Name, such as `SE-ACME-42_Cleaning` (never Pset_ or
  Qto_, which are buildingSMART's), a description, what it **Applies to** (*Occurrence*, *Type* or *Type an occurrence may
  override*, the default) and **Class**, the IFC classes it applies to, such as `IfcSpace` or `IfcDoor/GATE` (empty for all). Each
  property gets a name in PascalCase, a description, a **Kind of value** (text, long text, yes or no, integer, number, length, area
  or volume) and for a text the **Values** it may take, separated by commas. *Add to Changes* makes the template a step
  (`define_pset_template`): an `IfcPropertySetTemplate` in the model's `IfcProjectLibrary`. Once the changes are approved, *Change*
  under the element (below) offers the template's properties for the elements it applies to, and the values are checked against it.
- **New storey** (the plus beside *Storey*): a name and an elevation in metres above the project's zero level, negative for a
  basement, become a step in the change set (`create_storeys_and_grid`). The tools model on the new storey at once, and it is
  listed as *(new)* until the change set is approved. The plan view shows it only after the approval.
- **Classification** (for Wall, Slab, Door and Window): system, code and class, for example CoClass, NB and external wall
  construction. Each element created then gets the class in a step of its own right after (`set_classification`), with IFC's own
  classification and no property of its own, and *Undo step* takes both back. The line under the tools says which IFC class the tool
  creates and which class the element gets.
- **Properties** (for Wall and Slab): *Load-bearing* (yes or no), *Status* (new, existing, demolish or temporary) and for the
  wall *Partition (not load-bearing)*. What is chosen is written in IFC's common property set (`Pset_WallCommon` and `Pset_SlabCommon`), and a partition
  without a type gets PredefinedType PARTITIONING. What is not chosen is left out and never guessed. A load-bearing partition is refused.
- **Move**: click the element, then a point to move from, such as a corner, and the point it should go to. A wall that moves takes
  its doors and windows along. If you click one of the elements marked in the view, all the marked ones move; the same holds for
  *Copy*, *Turn* and *Mirror*.
- **Copy**: as *Move*, but the elements stay and copies with new GlobalIds go to the new place (`copy_elements`). A wall is copied
  with its openings, doors and windows, and a whole such as a roof or a stair with its parts. The copies get the same type,
  material, storey, classification and groups, and the walls are joined where they meet other walls.
- **Turn**: click the element, then the centre of the turn, a point to turn from and where that point should go
  (`rotate_elements`). With Shift the angle goes in steps of 45°. Doors and windows go along with their walls, and the walls are
  joined anew.
- **Mirror**: click the element and then two points of the mirror line (`mirror_elements`). The elements are mirrored in place and
  keep their GlobalIds. A wall then runs from the mirror image of its end to that of its start, so that its layers lie on the
  mirrored side, and its openings lie where their mirror images lie. Slabs and spaces get mirrored outlines. A door or a window keeps
  its type, whose shape is not mirrored, and is mirrored only with its wall. Other elements, such as columns, are turned to lie as
  their mirror images would, their shapes not mirrored, which the step says. To have both the originals and their mirror images, copy first
  with the same point twice, so that the copies stay where the originals stood, and then mirror the originals.
- **Ends** (in plan): click a wall, then near the end to move and where it should go (`edit_element` with `start` or `end`). The
  wall's openings stay along it and must fit, and the wall is joined anew.
- **Split, Merge, Flip, Align, Extend and Footing** (the wall tools): *Split* takes a wall in plan and then the point where it
  is split; *Merge* the wall that stays and then the other; *Flip* mirrors a wall in plan about its own axis, so that it runs the
  other way with its layers on the other side; *Align* takes the side chosen (left, centre or right), the wall to align with and
  then the walls to move; *Extend* takes the walls and then the slab or roof above; *Footing* puts a strip footing of the width and depth
  chosen, or of the footing type with a rectangular profile chosen under *Type*, under the wall clicked.
  *Align*, *Extend* and *Footing* take the marked walls when the one clicked is among them. The same
  steps are there for the AI panel and code. `split_wall` splits a wall in two at a distance from
  its start: the wall keeps its GlobalId and runs to the split, and the new part runs from there to the end with the same type,
  layers, height and storey. Openings after the split follow the new part, and an opening that would cross the split makes the step
  refused. `merge_walls` merges two walls that lie on one line, run the same way, meet end to end and have the same storey,
  thickness, height and type: the first keeps its GlobalId and gets the whole length and the other's openings, and the other is
  removed. If the other runs the other way, flip it first with *Flip*. `align_walls` moves walls parallel to another wall
  on the same storey across their axes, so that their face to the left or right of that wall (seen from its start toward its end),
  or their centre, lines up with that wall's; for walls drawn counter-clockwise around a building, right is outside.
  `extend_walls` extends walls up to the underside of a slab or a roof above them and connects each wall to it with IFC's own
  `IfcRelConnectsElements`. Under a roof the wall reaches the roof's highest face above its plan and is clipped along the roof's
  faces, with IFC's own clipping (`IfcBooleanClippingResult` with an `IfcHalfSpaceSolid` per face), so that a gable gets its point.
  A wall that is moved, split, merged or mirrored follows the roof; a wall given a new height without the roof leaves it, and the
  step says so. A wall that does not stand under the roof, that would go down, or whose openings reach above the roof is refused.
  `create_footings` puts a strip footing (`IfcFooting`
  with `STRIP_FOOTING`) under each wall, of the width and depth given, centred under the wall with its top at the wall's base.
  With `type`, a footing type that `define_type` gave a rectangular profile (`profile: {profile: rectangle, x: width, y: depth}`),
  the footings take the type and its width and depth: the profile is swept along the wall, with IFC's own profile usage
  (`IfcMaterialProfileSetUsage`) and an axis. Footings of one step whose walls meet are joined as walls are: at a corner the
  longer wall's footing reaches past the corner and the other stops against it, at a T the abutting one stops at the other's side,
  and each joint gets an `IfcRelConnectsPathElements`.
- **Delete**: click the element. The deletion is confirmed again before the change is approved.
- **Measure**: click the points. The line under the tools shows the last stretch (to the pointer while it moves), the whole chain's
  length and the stretch's difference in X and Y, in metres in the storey's plane, with the same snapping and exact input as the
  tools. A measurement makes no step. Esc starts again, and *Done* keeps the measurement drawn until another tool is chosen. When the
  storey has a grid (IfcGrid), the line in the plan also shows the point's distance to the nearest grid line, at right angles to it,
  with the line's tag. When the view is saved to an issue (*New issue* or *Add the view as a viewpoint*), the measurements go with it as BCF lines
  in the model's own coordinates, and when the issue is opened again they are drawn in the 3D view and their lengths shown under the
  snapshot.
- **Undo step** (or Ctrl+Z in the view) removes the last step of the change set, also one the AI put there. When it was a wall of the
  chain being drawn, the chain goes back to the wall's start, so the next click draws it anew.

**Snapping.** A click snaps to what lies within ten pixels of the pointer, however far the view is zoomed in or out, in this order: an
**endpoint** (the end of a wall, a corner of an element's outline, that is the corner between a wall's faces, and points you have
already placed), an **intersection** of two lines, a **midpoint**, **perpendicular** from the last point and last the **nearest**
point on a line. This holds both in plan and in the 3D view, where the storey's axes and outlines are read from the model when the
tools open. Otherwise the point snaps to the **grid** (5 cm, 1 dm, 5 dm or 1 m). At the pointer a sign shows where the point lands and
its name, such as a square and *Endpoint* or a triangle and *Midpoint*. The buttons under *Snapping* turn each kind on and off, and
*Snapping* (or F3 in the view) turns all snapping off; the point is then taken where the pointer is, to the millimetre. The choices are
kept for next time. With Shift the line keeps to a multiple of 45° from the last point. The points lie in the storey's plane, with the
storey's place and rotation from the model; a model imported before this version gets its points at the storey's height without an offset
until it is imported again. The preview needs the app's Python, as for the AI's changes.

*Exact input* among the tools gives the next point as numbers instead of a click, for *Wall*, *Slab* and *Measure* and, once the element is
chosen, for *Move*, *Copy*, *Turn*, *Mirror* and *Ends*: X and Y in metres in the storey's plane (*Add the point*), or a length and an angle from the last point, counter-clockwise from
the storey's X axis (*From the last point*). Enter in a field does the same as the button beside it, and a decimal comma is fine.

### Types and libraries

Every IFC model of the workspace that has types can be a type library: the library of an organisation or a project (an IFC file with
IfcProjectLibrary and types with layers, properties and geometry) or another model. *Types* among the modelling tools shows the
libraries and the model's own types. Everything becomes steps in *Changes*, like the rest you model, and nothing is fetched from the
net.

The library's types are also shown as pictures in a grid, and the type you choose is shown larger in 3D, where it can be turned. A
type with a geometry of its own (RepresentationMaps) is shown as an occurrence of it would look. A type with only layers, like most
wall and slab types, is shown as a metre of wall or a square metre of slab with each layer in a colour of its own, the outermost
first. A type with neither stays without a picture. The pictures are drawn in the browser from the library's file and kept while
the app is open; the library is not changed. Click a picture to choose the type, and it is in the list *Type* too.

A model fetched from a Dataregium server gets the button *Libraries on the server*. It fetches the list of the type libraries the
model's file reaches there: the file's, your own, the team's, the project's, the asset's (the
asset the project belongs to), the organisation's and the server's. They are then
in the list *Library* with their level, and the types are read from the server's list without fetching the file. The pictures
and the preview need the library's file, which is fetched when you choose the library, once a session and version: only from the
same server and only when it matches the server's checksum (SHA-256). When the server has a picture of its own of a type (glTF), the
type is shown with it, and the file is fetched only for the types without one. When the changes are proposed to the server, the server takes
the type from its own library. You need to be signed in to the server.

Under *Type libraries on the net* the buttons open manufacturers' type libraries, such as BIMobject, in a new tab; the app fetches
nothing from them by itself. Download the type as an IFC file there and read it in with *Read in a library*, which goes to Import:
as a file, or as an address when the library gives a direct link. It is then a library here. Read in from an address, the
address, without its query, is written as the origin (IfcLibraryReference) of the types you take from it. Follow the terms of
the library for how the file may be used and shared, especially before you put it in a shared library.

- **Take type** copies a type from the library into the model (`append_type`) with its layers, materials, properties and geometry.
  The type keeps the library's GlobalId and gets its origin the IFC way: an IfcLibraryReference with the library's name, version and
  day and the type's GlobalId, related by IfcRelAssociatesLibrary. A type the model already holds is refused; it is updated instead.
- **Update from the library** shows for the model's types that the library holds too (the same GlobalId). The type becomes as the
  library's is now, in place and with its GlobalId (`update_type`): name, properties and layers. Walls and slabs of the type follow in
  the new thickness, and the origin names the library's new version.
- **Change type of marked** gives the elements marked in the view another type (`change_type`), the model's own or one the changes
  make or take.
- **Purge unused** removes the types, materials, profiles and styles no element uses (`purge_unused`), after a question.
- **Lift here** copies the type chosen from the model chosen into this model as into a type library (`lift_type`). Open the
  library, choose the model the type is in and the type. The type keeps its GlobalId, is declared to the library's
  IfcProjectLibrary (made with the project's name when the library has none) and gets no origin, since the library is its origin now.
  The model it came from can then update it from here with *Update from the library*. IFC2X3 has no project library.
- **Changed in the library** lists the model's types taken from a library of the workspace that has changed since: the type's
  origin names the library and its version, and the library now has another version and the same type. *Update* beside the type
  takes it as it is now. The version is when the library last changed, so the type itself may be unchanged.

The AI reaches the same libraries with the tool `list_type_libraries` and the same steps. The library is a dataset with its own
history, so a new version of the library is read in or changed like other models.

### Changing an element

In *Draw*, *Change* under the chosen element in the inspector changes an element that exists already, with steps in the same *Changes*. The
app's Python starts and reads the element with IfcOpenShell: its name and measures, the model's types it may take, IfcOpenShell's
property templates for its class, the storey it stands on, its material and its classification. Fill in what is to change; what you
leave as it is does not change.

- **Name**, **Description** and, on building elements, **Tag** (IFC's own mark, the step `set_attributes`), and for a wall *Thickness*, *Height* and *Type* (the model's wall types), for a slab *Thickness* and *Type*, for a door, a
  window or an opening *Width*, *Height*, *Sill* and *Offset along the wall*, and for a roof *Pitch* and *Overhang* (`edit_element`).
  Another kind of element can only be renamed.
- **Storey**, when the model has several, and **Material** with **Category** for an element with one material or none (`assign`; the
  material is created when missing). A wall's or a slab's layers are shown with their materials and thicknesses; they come from the
  type, as IFC prescribes, and the element gets other layers through another *Type*. Profiles and other material sets are shown too
  and change through the type.
- **Lining and panels** for a door or a window that has a type: the door type's **Operation** (such as a single door swinging to
  the left, or a double door) or the window type's **Partitioning** into panels, **Lining depth**, **Lining thickness** and **Panel
  depth** in metres (`edit_fill_type`). The change is made in the type and so applies to all its doors or windows, as the line above
  the fields says with their number. The type keeps its GlobalId, the geometry is made anew in the type's representation, which the
  doors and windows show, the lining's and panels' properties are written anew, and the doors and windows stay flush with the wall's
  face, so a deeper lining reaches further into the wall. Only what you change goes into the step.
- **Status** (new, existing, demolish or temporary) in the class's common set, such as Pset_WallCommon.
- **Hazardous substance** (asbestos, lead, a chemical such as PCB, hazardous dust, silica dust or other in the material) with **What
  and where**, for example *PCB in the sealant around the windows*, on the element or on the type. The substance is written as
  RiskType and the text as NatureOfRisk in Pset_Risk, IFC's set for risks (`set_properties`), and the material inventory reads
  them. The field is there only where IfcOpenShell's templates offer Pset_Risk for the class, that is in IFC 4.3; in IFC4 the set
  applies to processes only.
- **Property set**, **Property** and **Value**: a property of IfcOpenShell's templates for the class, with yes or no, one of the
  template's values, a number without its unit or a text, or in *A set of your own* with a name of your own, such as
  `SE-ACME-42_Acoustics` (`set_properties`). The model's own templates (*Property templates* above) that apply to the element are
  listed too, marked *own template*, with their properties as yes or no, one of the template's values, a number or a text.
  IsExternal on walls, doors, windows and roofs is not offered, since the app sets it from
  the topology.
- **Classification**: the element's classes stand on a line, those that come from its type marked. A new class gets **System**,
  **Code** and **Class** (`set_classification`). The system is one of the model's or a *New system*, one system per table named as
  Praxi does, `[system]_[table]`, for example `CoClass_KO`. **Classify** puts the class on *The type* when the element has one, so that
  every element of the type gets it; *The element* gives the element a class of its own, which goes before the type's in the same
  system. The app writes IFC's own classification (IfcClassification, IfcClassificationReference and
  IfcRelAssociatesClassification), never a code in a property. **Take off a class** takes one of the element's classes off it
  (`remove_classification`). A class that comes from the type is taken off the type, and so off every element of the type. A class
  no other element has any more leaves the model, but the system stays.
- **The material's class**: the element's materials also stand in **Classify**, one per name, for example *The material Betong* for
  a layer of the wall's type. The class then goes on the material (`materials` in `set_classification`) and holds for the material
  everywhere in the model, in every element and type that has it. IFC relates a class to a material through
  IfcExternalReferenceRelationship, since IfcRelAssociatesClassification takes objects and types only. The material's classes stand on
  the line as *on the material Betong*, and **Take off a class** takes them off too. IFC2X3 has no place for a material's class.
- **The profile's class**: the profiles in the element's or type's profile material and in its swept solids also stand in
  **Classify**, one per name (IfcProfileDef.ProfileName), for example *The profile L40 90x225* for a beam. The class goes on the
  profile (`profiles` in `set_classification`) and holds for the profile in every element that has it, through
  IfcExternalReferenceRelationship as for materials. It stands on the line as *on the profile L40 90x225*, and **Take off a class**
  takes it off too. A profile without a name cannot be classified, and IFC2X3 has no place for a profile's class.
- **From a library** takes the class from a model in the workspace that has classification systems with classes, such as a
  classification file (IfcProjectLibrary with IfcClassification and a tree of IfcClassificationReference) or another model already
  classified. A classification file without elements is brought in as a model, like other IFC files. This model comes first when it has classes. **Find a class** searches the code from its start or part of the name, and
  **Class** shows what it found in the order of the tree. The class fills in the system with its edition, publisher and address, the
  code, the name and the class's address; when the model already has the system, that is taken. **With the classes above it** also
  puts the classes above it into the model, so that the class hangs in the system's hierarchy as in the library (`parents`); without
  them it hangs right under the system. When the code or the name is changed after the choice, only the system's facts come along.
  Nothing is fetched from the network: the library is a dataset you have brought in. IFC2X3 has no hierarchy, so there the class
  always hangs under the system.
  For the building, **Boverket's catalogue of purposes** comes first among the libraries. It is fetched from Boverket's open API only
  when you choose it, after consent for API fetches to api.boverket.se, and the building's purpose (for instance 010101 Friliggande
  enbostadshus) becomes a class in the system `Boverket_Andamalskatalogen` with the catalogue's date as the edition and the concept's
  address, so that the use can be checked against the plan. The source is Boverket and Ändamålskatalogen.
- **The site, the building and the storeys** cannot be chosen in 3D: choose their row in the table that *Detach* lays over the
  view (search for the type if needed) and open *Change*. They take a name, properties and classes like other elements, so that they too are classified as
  Praxi wants, but neither a storey nor a material, since they are the spatial structure themselves. The same holds for the rooms.
- **IFC class**: the line shows the element's IFC class with its predefined type and object type. **Find an IFC class** searches in
  English IFC words, such as *beam* or *handrail*, in the model's schema, and **Change class** shows the building element classes
  that fit. **Predefined type** shows the chosen class's values, and for USERDEFINED you give the **Object type**, the name of the
  type of your own. When the element has a type, **Take off the type** shows: if the element is the type's only one, the type changes
  its class with it, but if the type has more elements the preview refuses the step unless the element is taken off the type. The
  change of class (`change_class`) goes last among the steps and names the element by its GlobalId. The element keeps its GlobalId
  and id in the file, placement, shape, storey, material, classes and every other relationship. Properties in IFC's standard sets
  that do not apply to the new class go to the new class's set with a property of the same name, and the rest are left out with a
  note naming their values; sets of your own stay. The new class's sets show when the changes are approved and you open *Change*
  again.

*Add to Changes* puts the steps in the change set and closes the box; there you preview and approve them as other steps. If the write
tools refuse one of the steps, none of them is put in, and the box says why.

Two changes have no fields in the box yet but are there for the AI panel and `dm_changeset` (ifc-model-ops 1.30.0, see
[The modelling operations](modelloperationer.md)). There **Change class** can also take many elements in one step, such as every
IfcBuildingElementProxy that is a door, and a type whose every element the step names changes its class with them.

- **A property set template of your own** (`define_pset_template`) defines a property set of the project's own, such as
  `SE-ACME-42_Cleaning`, as an IfcPropertySetTemplate in the model's project library (IfcProjectLibrary), with the properties'
  measures and allowed values and the classes it applies to. `set_properties` then checks a set of the same name against the template
  and relates it to the template by an IfcRelDefinesByTemplate. Names that start with Pset_ or Qto_ are buildingSMART's and refused.
- **Attributes per object** (`set_attributes`) sets Name, Description, LongName, ObjectType and Tag, each object its own, on up to 500
  objects in one step, as a table brought back by GlobalId gives them; `""` clears an attribute and `null` keeps it.

### Changing the marked

When several elements are marked, in the list *Pointed out and chosen* in the inspector, **Change the marked** gives them a
**Status** (new, existing, demolish or temporary) and a **Hazardous substance** with **What and where** at once, for example
*Demolish* and *Asbestos* for all sealed windows in an inventory before demolition. Python reads IfcOpenShell's templates for one
element of each class, and the steps are as in *Change*: the status in the class's common set (Pset_WallCommon and so on) and the
substance as RiskType and NatureOfRisk in Pset_Risk, on the elements. There is one step per class and set with all the marked
elements of the class. Elements whose class has no Status in its set, or no Pset_Risk with the substance (IFC4), get nothing, and
the box says how many they are; the app never makes a set of its own for them. *Add to Changes* puts the steps in the change set,
where you preview and approve them, and if a step is refused none is put in. The material inventory and the waste management plan
read the status and the substances.

### Placing on the map

*Place on the map* in the model's toolbar gives the model its place on the map, without the AI. The box in the inspector first
shows what the model has: a map conversion to a coordinate system (LoGeoRef 50), only the latitude and longitude of its site
(LoGeoRef 20) or nothing, and what is wrong:

- the conversion is not in every parent context or has different values (GRF001);
- Scale looks like the scale factor of the projection, such as 0.9996, or is not the length unit of the file in metres;
- the middle of the building lies more than a kilometre from the origin of the model. Praxi puts the building near the origin and
  lets the map conversion give the place.

Choose the **Coordinate system** (SWEREF 99 TM, the twelve local zones, RT 90, the UTM zones, ETRS-TM35FIN or ISN93) and click on
the map where the origin of the model is to lie, or type the **Eastings** and **Northings**. **Height** is the height of the zero
level of the model in the height system, RH 2000 for SWEREF 99. **Rotation** is the angle from grid east to the X axis of the
model, counter-clockwise; **Bearing** is the same seen as the direction of project north clockwise from grid north. Under the
fields stands how far project north points from grid north and from true north, and the meridian convergence: how far grid north
lies from true north where the origin is. The map shows the extent of the model as a box at the place; a background map is fetched
only when you choose one and have given your consent.

**Fit to measured points** finds the rotation and the origin from two or more points: the coordinates of the model and the same
points measured in the coordinate system. The app fits by least squares, with the scale held at 1, and shows the residual of each
point, their root mean square and the scale a free fit would give; a scale far from 1 means a wrong point or different units.
*Use* fills in the origin and the rotation.

*Add to Changes* puts in the step `set_site`: the latitude and longitude of the site at the origin and the map conversion to the
system, in every context and with Scale as the length unit of the file. There you preview and approve it as other steps.

Under the checks stands the place's **planning basis** at the middle of the model as it is placed: detailed plan, area regulations, no
plan or unknown, from the plans in the workspace and with source and date. It follows when you move the origin. Where no plan in the
workspace covers the place you can fetch plans or confirm that the municipality says there is none (see
[planer.md](planer.md#the-planning-basis-of-the-place)).

**Take from the detailed plan** writes what applies at the place on IFC's own places, as steps in Changes. The plan itself stays in the
workspace, and the model only points at it:

- the plan that binds the place (a detailed plan or area regulations) as a document reference on the site (IfcSite), with the plan's
  designation and name (`set_document`: IfcDocumentReference through IfcRelAssociatesDocument);
- the plan's limits where the middle of the model stands, in `Pset_SiteCommon`: **BuildingHeightLimit** (the least highest height
  above the ground), **BuildableArea** (the largest building area in m²) and **SiteCoverageRatio** (the largest building area as a
  share). A height over the zero plane, a lowest height, the number of storeys and the distance to the boundary have no place in
  IFC; they stay in the plan and are tried in *Check against the detailed plan*;
- the property from a property layer of the workspace whose area covers the place, in `Pset_LandRegistration.LandID`. The register
  map is not the boundary on the ground, and the box says which layer the designation came from.

The site's outline is not written: where it belongs in IFC is not decided. The AI reads the same facts with the tool
`get_site_rules`, as facts and never as a decision. With the tool `check_plan` it tries the model against the plan as the card
*Check against the detailed plan* does, with the change set's walls and slabs not yet previewed, so that it can see what a change does to
the height, the building area and the distances before you approve it. The findings are a support: *Unknown* is never a pass, and
the building board decides.

### The storey in plan

*View* in the model's toolbar shows the model in 3D or a storey in plan. The plan shows the walls' axes and the elements' outlines in
the storey's own plane, in metres, from the model's own representations (Axis, FootPrint and the profile of an extruded body); an
element without them is counted under the plan. A grid's lines (IfcGridAxis) are drawn thinly under the elements, on their storey
or, when the grid stands on the building or the site, on every storey. While a change is previewed, the plan shows the preview's
model. Walls and slabs of the change set not yet previewed are drawn dashed in the plan, the walls with their thickness, and their
lines snap as the model's do. A click chooses the
element as in 3D, and the table and the inspector follow. The tools under *Model* then work in the plan on the storey shown: a click
is a point in the storey's plane, and choosing another storey among the tools takes the plan along. In the plan a click also snaps to
the axes, outlines and grid lines within ten pixels, in this order: an end or a corner, a crossing of two lines, a middle, the foot of a perpendicular
from the last point and last the nearest point on a line. With Shift only the first three count, otherwise the angle is kept. The
line under the tools says what the point snapped to. *Movement*, *Section*, *Show only marked* and the orthographic view belong to
the 3D view and are turned off in the plan.

When the model lies on the map, the plan at the place is drawn under the storey, from the plans in the workspace: a detailed plan or
area regulations that cover the model's origin, with the plan boundary, the uses (kvartersmark, public place and water) and
prickmark, and otherwise the comprehensive plan's areas as guidance. Only what lies within 500 m of the origin is drawn. The plan is
converted from SWEREF 99 TM to the model's own coordinates through the map conversion, so it lands right also when the model is
turned. Points snap to the plan's corners and edges as to the model's lines, but a click never chooses the plan. The line under the
plan says which plan is shown, and *Hide the plan under the storey* takes it away. The planning basis of the place stands in *Check against the
detailed plan* (see [planer.md](planer.md#the-planning-basis-of-the-place)).

The building right meter stands on the line below: the building area and the height, with the plan's limits when a detailed plan
or area regulations cover the place, whether the building stands on prickmark or off kvartersmark, and the least distance to the
plan boundary and to prickmark. The walls and slabs in *Changes* are counted while you draw, before they are previewed: a wall as a
box along its axis (0.2 m thick and 3 m high when the type decides), a slab with its top at the storey (0.25 m thick). The numbers
are counted as in *Check against the detailed plan*, so they are the same there, and a value over its limit shows in red. The
distances are measured to the plan's drawn lines, not to a surveyed property boundary. Without a detailed plan the numbers stand
without limits.

*Map layer under the storey's plan* on the same line shows property boundaries or existing buildings from a dataset in the workspace under
the storey, for example Lantmäteriet's property division and buildings that you fetched in Import (open geodata) or a
municipality's WFS. What lies within 500 m of the model's origin is carried into the model's coordinates, and points snap to the
corners and edges. A layer whose name or columns say building is drawn as grey areas, everything else as dashed boundaries. When the
source has a column for positional uncertainty or accuracy it stands on the line; otherwise the line says that the source does not
give it, and the lines are then the register's, not surveyed. The cross takes the layer away.

*The plan at the place* (the map icon above the 3D view) shows the detailed plan's highest heights as translucent volumes where the
model stands, in the plan's colours, so that you see where the building goes over them. A height over the ground stands on the
ground at the middle of the area; a height over the zero plane (+45,0) shows only when the model gives the height of its zero plane
(the map conversion's height or the site's elevation). *Ground from the terrain model* reads the ground's heights around the
building from Lantmäteriet's terrain model, with consent and key as in the plan's 3D view. The ground is laid in the model's
heights, and then *Check against the detailed plan* and the building right meter measure the height over that ground. When the
model does not give its height, the ground is laid so that it is the model's lowest point under the building's middle.

## The right IFC class

In IFC the class is the first classification: the most specific class with its PredefinedType, an ObjectType only when the
PredefinedType is USERDEFINED, and a type object; other classification systems come on top. The AI looks up the class for a thing with
the read tool `search_ifc_class`, in English IFC words such as *sink* or *handrail*, in the documentation of the model's schema that
comes with IfcOpenShell, and the change set takes only classes that exist and are not abstract in the model's schema, and
PredefinedTypes from the class's list. The card *IFC classes* in Check (and the read tool `get_class_report`) counts proxy elements
(IfcBuildingElementProxy), USERDEFINED without a name, elements without a type, PredefinedType on both type and element (rule OJT001)
and elements outside the spatial structure (SPS007), with examples.

That card reads only what the file says. *Suspected wrong class* in the same list also reads the shape, place, relationships and names of
the elements, in the app's Python: what fills an opening without being a door or a window, a slab that stands, a wall that lies, a body as
large as a room, a place without a room and a name that says another class. The findings are suspicions, each with its certainty.
*Create dataset* saves them as a table with a row per finding: the class, the class it may be, the certainty and what was measured. What
you tick is put among the model's changes, and nothing changes until you approve. Step by step, with what the check does not see:
[Are the IFC classes right?](ifc-klasser.md#4-look-for-suspected-wrong-classes).

## buildingSMART's rules in the preview

The preview also tries what the change set creates or changes against a selection of buildingSMART's normative rules, the rules that
buildingSMART's validation service uses (ifc-gherkin-rules), ported to the app's own Python:

- **IFC102**: no deprecated entities, attributes or values of the file's schema, such as IfcWallStandardCase, the wall STANDARD or
  IfcBuildingStorey.Elevation in IFC 4.3;
- **GEM111**: no repeated points in polylines and polyloops, and a closed polyline ends on its own first point;
- **SWE001**: profiles that do not cross themselves (tried with shapely);
- **PSE001** and **PSE002**: a standard set (Pset_) has the name, properties, types and classes of the schema's template, and a set of
  your own does not start like Pset;
- **QTY001**: a quantity set (Qto_) follows its template and has MethodOfMeasurement BaseQuantities;
- **GRF001**, **GRF003** and **GRF005**: every context has the same coordinate operation, a model with a building has a coordinate
  system, and the map conversion's scale fits the units;
- **SPS007**: building elements lie in the spatial structure, and a part of an element does not also lie in a storey;
- **OJT001**: the PredefinedType is on the type or on the element, not both, and USERDEFINED has a name;
- **PJS003**: every GlobalId has 22 allowed characters and starts with 0–3, and no GlobalId is used twice.

Every finding carries its rule's code. What buildingSMART counts as agreements gives errors, which stop the approval just as schema
errors do; industry practice (PSE002, GRF003 and GRF005) gives warnings, which stand apart. Only what the change set causes counts:
what the model had already blocks nothing. The AI gets the rules that fail after every preview and mends them, as it does with the
topology. The app does not have the whole suite: GRF005 knows a coordinate system's unit for the Nordic codes the app writes or from
its MapUnit, and SWE001 follows polylines, indexed curves and composite curves of them. The whole suite belongs on the server.

That is also why the app itself does not write what IFC102 deprecates. In IFC4 and later a covering with a `host` becomes a part
of the element it covers (IfcRelAggregates) or lies in the space, instead of IfcRelCoversBldgElements and IfcRelCoversSpaces, and the
stair's number of steps and measures stand in Pset_StairFlightCommon only. In IFC 4.3 the properties of the lining and the door panels
stand in Pset_DoorLiningProperties, Pset_DoorPanelProperties and Pset_WindowLiningProperties, which replace IfcDoorLiningProperties and
the others.
A standard set that came with IFC4, such as Pset_Condition in an IFC2X3 file, gives PSE001 only a warning.

*Approve* also runs the schema's EXPRESS rules (WHERE rules and functions) with IfcOpenShell; pytest is fetched for them as a component
the first time. A change set that breaks a rule the model met before is not approved, and the message names the rule; ask the AI to
mend the change set and approve again. In a model of more than 300,000 instances the EXPRESS rules are left out, and the log says so.

## Native IFC

The card **Native IFC** in Check finds what a model writes in a way of its own where IFC has a place of its own, common in models
from other programs, and proposes the steps that write it IFC's way:

- a status (new, existing, demolish, temporary) in a property set of its own, such as Bonsai's `EPset_Status`, becomes Status in the
  class's Pset_*Common (`set_properties`);
- a class as text in a property named after its system (CoClass, BSAB, Uniclass, OmniClass, NS 3451, CCI, Talo 2000 and others)
  becomes an IfcClassificationReference in the system (`set_classification`); a property only called Classification does not say
  which system it belongs to and gets no step;
- a material as text becomes an IfcMaterial on the element (`assign`);
- the property designation in `IfcSite.LandTitleNumber`, which IFC 4.3 deprecates, becomes `Pset_LandRegistration.LandID`;
- georeferencing in properties without an IfcMapConversion is shown, but written with *Place on the map* in Draw.

What stands in IFC's place already is left alone. *Put 3 steps in the change set* opens the model in Draw with the steps in the
change set, where you preview and approve them; the properties of the model's own stay until you remove them.

## Basic requirements

The card **Basic requirements** in Check tries a model against the basic rules of Praxi, BIM Alliance's guidance for IFC, here in the
app's own words; no text, value list or template of Praxi comes with the app. The card reads the model when you press its button:

- the file header names the view (MVD), the program that wrote the file, the preprocessor and the time (author and organisation are not
  shown);
- the model has a projected coordinate system with a single EPSG code, a map conversion and a height system;
- the project, the site, the building and the storeys have names, the building also a long name and the storeys a description;
- every room has a number in Name, and no number is used twice in one building;
- a property set of your own does not start like IFC's (Pset_, Qto_), starts with a country code (SE-…), has only A–Z, digits, - and _,
  and names its properties in PascalCase without å, ä and ö;
- no value carries its unit: 40, not "40 dB".

Each check is shown as met, to look at or an error, with the first examples. IDS cannot try the file header or that something is
unique, which is why this is a card of its own.

## Designations and systems

A reference designation after IEC 81346 says which function, product or location an object has in the facility, such as `=A1-UAA001`
(the function A1, the product UAA001) or `+B1=A1-QQA1` (the location first). IFC has no place of its own for it, and Praxi puts it in
the element's or type's Tag. The class goes with the classification as usual.

**Giving designations.** Change with AI in Draw and `dm_changeset` in Analyse have the operation `set_reference_designation`,
which writes a designation per element or type in its Tag. Spaces are taken out, an empty designation clears it, and a designation of
another form is refused. The form is checked (aspects that begin with =, -, +, % or #, followed by letters, digits and points, and a
terminal after :), not the classes, which follow the project's table (such as CoClass or IEC 81346-2). Spaces, zones, systems and
storeys have no Tag; give them a property instead.

**Checking the designations.** The card **Designations and systems** in Check reads the elements' Tag and the systems the file
gives elements (IfcSystem, IfcDistributionSystem, IfcBuildingSystem and others) when you press its button, and shows:

- Tags that begin as a designation but have another form;
- designations that several elements have;
- per system how many elements it has and how many have a designation, with the elements that lack one when the model uses
  designations at all (a model without designations gets no remarks);
- the designations, with the elements that carry them.

A Tag of another kind, such as a number the authoring tool wrote, is only counted.

**Proposing designations.** Below the result the card proposes designations for the elements without one, for the systems' elements
or for all building elements (spaces, zones, storeys, systems, openings and ports get none). A proposal is made of:

- the location (+) from the storey's name, when *With the storey* is on;
- the function (=) from the system's name, when *With the system* is on; an element in several systems gets the first by name;
- the product (-) from the element's class in the file (the first classification's code), else from the IFC class's capitals
  (IfcDuctSegment gives DS), and a running number of three digits per beginning that no designation in the model has already.

A name's code is its first word when that holds a digit (`VS01` from "VS01 Värme"), else the whole name, in letters and digits
(`PLAN1` from "Plan 1", `PLANM1` from "Plan -1"). A Tag that begins as a designation but has the wrong form gets a proposal; a Tag
of another kind is kept. **Write in the model** writes the proposals as a change set with `set_reference_designation`, a step in the
dataset's history that can be undone, and then reads the model again. The proposals are a start, not the project's table: replace
the codes with the project's classes where needed.

## The app's IDS files

The app has IDS files of its own in `presets/ids/`, written from open rules:

- **SE-Dataspatium_Grund.ids**: names on the site, the building, the storeys and the rooms, no proxy elements, and a PredefinedType on
  slabs, roofs, doors, windows and coverings (USERDEFINED passes with a name).
- **SE-Dataspatium_Klimatdeklaration.ids**: LoadBearing on walls, slabs, roofs, columns and beams, IsExternal on walls, doors and
  windows, materials on the building elements, a category on every material and base quantities: what the preliminary climate
  declaration reads.
- **SE-Dataspatium_Bygglov.ids**: what the countries that take models in building permits ask for in common: SWEREF 99 (preferably
  compound with RH 2000) and a map conversion, the property in `Pset_LandRegistration.LandID`, the building's id in
  `Pset_BuildingCommon.BuildingID`, the building's purpose from Boverket's catalogue of purposes, `AboveGround` on the storeys, rooms
  with `LongName` and net area, `IsExternal` and `Status` (new, existing, demolished) on the walls. It is the app's proposal until
  Boverket publishes a national specification for permit models.

IDS names a class without its subclasses, so the IFC4 classes …StandardCase have specifications of their own, and a specification
applies only to the IFC versions it names. The brief picks a file by its purpose (the purpose Building permit picks
SE-Dataspatium_Bygglov), and the IDS check in Analyse can run them.

## Ready for a building permit

The card **Ready for a building permit** in Check tries at once whether the model can go with an application for a building permit.
*Check* starts Python and runs the IDS file SE-Dataspatium_Bygglov, the schema check and the georeference's checks from Basic
requirements, and reads what applies where the model stands. The card says whether the model is ready or how many things remain, and
shows each requirement of the IDS file as met, missing or not applying, with what to do and some of the elements when it is missing;
the schema's errors (the warnings do not stand in the way), the georeference and the place. Within a detailed plan or area
regulations the card shows the plan and its limits and points to *Check against the detailed plan*. When the place has no detailed
plan according to the municipality the card says that the building committee tries the location against chapters 2 and 8 of the
Planning and Building Act and that an advance ruling can try it first, and the comprehensive plan is shown as guidance. When no plan
is found at all, the card says that this does not mean the place has none. The card is a support, not a decision: the committee
decides on the application. The model is not changed.

After the trial **Application package (ZIP)** saves what the model brings to the application in one file to attach to the
municipality's e-service:

| File | Contents |
|---|---|
| Model/… .ifc | The permit model as it is |
| Drawings/Drawings … .pdf | Plans, sections and elevations from the model (see *Plans, sections and elevations from the model* under Export) |
| Ready for a building permit … .txt | The trial's report, as the card shows it |
| Contents.txt and Contents.json | The files with their size and SHA-256, so that the board can see that the drawings and the report were made from the model in the package |

Where the place has no detailed plan the button is **Package for an advance notice or a permit**, and the table of contents says that
the board tries the location and that an advance notice can try it first. The site plan is saved with the card *Try against the
detailed plan* and attached on its own. Since the model goes as it is, the review before sharing is shown first, with personal data in
the model and the sensitivity marking. Nothing is sent.

## Rules with their section

The card **Rules with their section** in Check tries the model against the rules of Boverket's building regulations that give a
measure, and each rule shows the section it rests on. *Try the rules* starts Python and measures the model's ramps, doors, storeys and lifts with
IfcOpenShell (the rules from BFS 2024:7, 2024:9 and 2024:12):

| Rule | Section | What is measured |
|---|---|---|
| A ramp slopes at most 1:12 | BFS 2024:12 chapter 2 section 4 | `Pset_RampFlightCommon.Slope` for each ramp flight |
| Free passage at least 0.80 m | BFS 2024:12 chapter 1 section 6 | The door's overall width (`OverallWidth`): under 0.80 m the rule is not met, under 0.90 m you judge the frame and leaf |
| Free height at least 2.00 m in doors | BFS 2024:9 chapter 2 section 25 | The door's overall height (`OverallHeight`): under 2.00 m the rule is not met, under 2.10 m you judge the frame |
| A lift where the difference in level is more than 1 m | BFS 2024:12 chapter 2 section 2 | The difference between the building's highest and lowest storey (`Elevation`): with more than 1 m and without a lift (`IfcTransportElement` of the type `ELEVATOR`) the rule is not met |
| The free space of a lift has a short side of at least 1.10 m | BFS 2024:12 chapter 2 section 5 | The shorter of `ClearWidth` and `ClearDepth` in `Pset_TransportElementElevator` |
| More than one lift in buildings with more than ten storeys | BFS 2024:12 chapter 2 section 5 | The number of lifts in buildings with more than ten storeys (`IfcBuildingStorey`); other buildings are not tried |
| The car of a firefighting lift at least 1.1 × 2.1 m | BFS 2024:7 chapter 2 section 43 | `ClearWidth` and `ClearDepth` on lifts whose `FireFightingLift` is true: the short side at least 1.1 m and the long side at least 2.1 m |

Each rule shows its status, how many elements meet it, are to be judged or lack the measure, and the elements that do not meet it,
worst first. A measure missing in the model is not guessed from the geometry. *Show the section* fetches the section's text in force
from Boverket's statute book (after consent to API fetching from api.boverket.se) and shows whether the rule's words still stand
there. When the wording has changed since the rule was written the card says so, and you should then read the new text before you
trust the rule. Which doors and ramps a section applies to, for example those that must be accessible, is for you to say. The card is
a support, not a decision, and the model is not changed.

The AI has the same trial with the tool `check_rules` (when the app's Python is already running) and reads a section's text in force
with `read_section`, either for one of the rules or for a regulation and section, for example BFS 2024:12 2 kap. 4 §. It quotes the
section, asks you about what the model does not show and never decides.

**As an IDS file** makes the rules an IDS file among the datasets, `SE-Dataspatium_Regler`: one specification per rule and IFC class (not the lift, whose exception IDS cannot say),
with the section as its name, the section's words as its description and what the rule reads as its instructions. It can be checked
against models like other IDS files and made into control points in the control plan. The limits are in SI units as IDS requires, a
ramp's slope as an angle in radians. A door's width and height are read from its quantities (`Qto_DoorBaseQuantities`), since the IDS
check converts a property's value to metres but not an attribute's; a door without the quantities is not checked by the IDS file,
but the card reads its dimensions. An element that lacks the value is not failed, and what the card says you judge passes in the IDS
file.

**Make control points** is shown when the rules have been tried and makes a control point in the model's control plan for each rule
that found elements: the section as the requirement from Boverket's statute book, the section's words as the requirement's text, the
property requirement of PBL 8 kap. 4 § the section belongs to, measuring as the method, a protocol as the documentation and the
elements the rule found. The basis says how many elements did not meet the rule, how many you judge and how many lacked dimensions. A
rule that has a control point already gets no new one, so the button can be pressed again when the model has changed. Which of the
elements the section applies to, for example which doors are to be accessible, you narrow down yourself in the control plan.

A control point whose requirement from Boverket's statute book is one of the rules (the same regulation and section) takes the rule
with it when the control plan is written into the model's IFC: the limit as an IfcObjective with an IfcMetric, see *The control plan
in the model*.

### Building class

Below the rules the card shows each building's **building class** Br0–Br3 under the fire rules, BFS 2024:7 chapter 2 sections 5–8 as
worded by BFS 2025:10. The class is counted from the storeys above and below ground and the building area:

| Class | Buildings | Section |
|---|---|---|
| Br0 | More than twenty storeys above ground, or more than two below ground | 2 kap. 5 § |
| Br1 | Three to twenty storeys above ground, except three storeys in a one- or two-dwelling house or a complementary building to one | 2 kap. 6 § |
| Br2 | Two storeys above ground and a building area larger than 200 m², or three storeys in a one- or two-dwelling house or a complementary building to one | 2 kap. 7 § |
| Br3 | At most one storey above ground, two storeys and at most 200 m² building area, or two storeys in a one- or two-dwelling house or a complementary building to one | 2 kap. 8 § |

The storeys are read from `Pset_BuildingStoreyCommon.AboveGround`. Where the model does not say, a storey counts as above ground when
its level is nought or higher, and the card says how many storeys were counted so. The building area is read from
`Qto_BuildingBaseQuantities.FootPrintArea`, and whether the building is a one- or two-dwelling house or a complementary building is
guessed from `Pset_BuildingCommon.OccupancyType`. You can change all of it in the card. Neither the regulation, Boverket's term bank
nor its guidance defines a storey, so you say:

- which storeys are below ground where the ground slopes;
- whether people stay for long on the top storey; a storey where no one does, such as a fan room or a storage attic, is not counted;
- how many entresols are not counted: at most half the storey below and at most 100 m², in Br3 at most 200 m² or 500 m² in storage
  and industry.

The class is shown with the section it rests on. With two storeys above ground and no building area the card says the area is
needed. **Write in the model** writes the class in `Pset_BuildingCommon.FireProtectionClass` on the building, IFC's place for it, as
a step that can be undone. The class supports the fire safety and the control plan; it is no decision. The AI's `check_rules` gives
the same class per building, counted as if people stay on every storey and every entresol counts.

## Review the permit model

The committee receives the application package (ZIP) in Import like any other file. The app knows the package by its table of
contents (`Contents.json`, or `Innehåll.json` from a Swedish app), checks each listed file against its size and SHA-256 and reads the
model as a model dataset. The drawings and the report are kept beside the model as attachments. A file that has changed, is missing
or is not in the table of contents is told, but the package is not refused.

Such a model has the card **Review the permit model** first in Check:

- what the package applies for (a building permit, or an advance notice or a building permit outside a detailed plan), when it was
  compiled and received;
- whether the files match the table of contents, and if not, which do not;
- what the applicant's report Ready for a building permit said, and buttons to save the drawings and the report from the package;
- *Changed since the last submission*: choose an earlier submission of the same application and press *Compare*, and the added,
  removed and changed elements are listed by GlobalId;
- *The committee's decision*: case number, decision (supplement requested, granted or refused), date and a note, which *Save the
  decision* keeps in the dataset.

The same checks as the applicant's, Ready for a building permit, Check against the detailed plan and Rules with their section, are in
the cards below and run on the same version. Write remarks on elements as issues (BCF) in Process and send them with Share. The card
marks the steps of the process guide's *Review of a permit application*. The decision is kept only in the dataset; setting it on the
server's version waits for Dataregium.

## Check against plan- og bygningsloven

While the country for modelling is Norway (see [anvandarguide.md](anvandarguide.md#country-for-modelling)), an IFC model has the
card **Check against plan- og bygningsloven** in Check instead of the Swedish cards. *Check* measures the building from the
model the way Check against the detailed plan does, and checks it against Norwegian law where no plan says otherwise:

| Check | Rule | What the card says |
|---|---|---|
| Height without support in a plan | pbl § 29-4 first paragraph, TEK17 § 6-2 | *Gesimshøyde* at most 8 m and *mønehøyde* at most 9 m |
| Distance to the neighbour's boundary | pbl § 29-4 second paragraph, TEK17 § 6-2 third paragraph | The distance each facade needs: half the facade's mean eaves height and never under 4 m |
| Free-standing building without application | byggesaksforskriften (SAK10) § 4-1 first paragraph a | BYA at most 50 m², ridge at most 4.0 m and eaves at most 3.0 m; BRA, one storey without cellar, 1.0 m to the boundary and other buildings and not for living in are for a person to judge |

The heights are measured over the mean level of the finished ground round the building when the model draws the ground, and
otherwise over the building's lowest point, which the card says. *Gesimshøyde* is read where the roof meets the wall's outer face
along the facades whose top is level; a gable gives no eaves. The app has no Norwegian property boundaries, so a person measures
the distance, from the facade (TEK17 § 6-3). The municipality may allow less with the neighbour's written consent or for a small
free-standing building (pbl § 29-4 third paragraph). The areas are measured from the model and not under NS 3940 itself, which is
not freely available. A value within 5 cm of a limit is *To judge*. A plan may give other heights and then goes before the law. The
check is a support, not a decision: the municipality decides. The model does not change, and nothing is fetched.

## Built as permitted

The card **Built as permitted** in Check compares the model, what was built, with the version the building permit was granted
for, as support before the final notice. Add the granted version as a dataset of its own, for example the model sent with the
application or the signed version from the server, and choose it under *The granted version*. *Compare* measures both buildings from
above in the same way as Check against the detailed plan and compares the elements on GlobalId:

| Measure | What is compared | As granted when the difference is at most |
|---|---|---|
| Place | How far the building's footprint has moved, at its middle and at the corner that moved the most (SWEREF 99 TM) | 0.1 m |
| Building area | The footprint's area | 1 m² or 1 % |
| Gross area | The storeys' area | 1 m² or 1 % |
| Height | The building's height above its lowest point | 0.1 m |
| Highest point | The highest point in RH 2000, when the model is georeferenced | 0.1 m |
| Elements | Added, removed and changed elements, with the first of each | No differences |

A measure that cannot be taken, for example because a model has no georeference, is shown as *Unknown* and never as passed. The card
marks the step *Built as permitted* in the process guide's control plan. The comparison is a support, not a decision: the building
committee decides whether the building agrees with the permit and whether a difference needs a new permit. Neither model changes.

## Compare versions

The button *Compare* in the model view compares the open model with a saved version of the same dataset (Versions in Process) or with
another IFC model in the workspace, for example a newer version fetched from a CDE. Elements are matched on GlobalId; the panel lists
what is only here, only in the other and what changed, attribute by attribute and property by property. In 3D what is only here is
green and what changed yellow; *Show the other version* draws the other file instead, with what is only there red. *Mark* puts the
differences in the selection. Nothing is changed; the same comparison will later take Dataregium's diff API as a source.

For a model fetched from Dataregium the panel also shows *The server's change set*: the changes that gave the fetched version on the
server, when it was approved from a change proposal, with the topic, who proposed and approved it, the base version (the version the
proposal was tried against) and every change with instance, attribute, old and new value. *Mark* marks the instances in the model. A
version uploaded as a whole file has no change set. It is a third source beside the snapshots and the other models.

*The server's versions* fetches the document's other versions on Dataregium as choices in *Compare with*. When you choose one, the
comparison is computed by the server (its diff between versions, by GlobalId and attribute, with placement, shape, container and type
as fields of their own) and shown as the same lists and colours here, but without the other version in 3D; fetch that version to see it.
When the STEP ids belong together in both versions, the server also compares instance by instance (Dataregium from phase 5.1): each
element then names the instances added or changed in the other version and those removed from this one, by STEP id, and an element
under which only instances changed, such as a point in a wall's profile, is among the changed ones. Instances that no object reaches,
such as an owner history, are under *Without an object*, and instances that more than 100 objects reach, such as a style or a unit,
under *Shared instances*, marking no objects. When one version is a re-export, or you compare with another document, the panel says
that the comparison was made by GlobalId.

When the server keeps revisions of the container (Dataregium), the latest published revision before this version comes first and is
chosen, for example *Since revision C01 (published, A1), version 2*, or the latest shared one when none is published: the comparison
then shows what changed since the last construction issue or the last delivery.

When the server keeps the document's history in the project's git (Dataregium from phase 5.5), *The server's versions* fetches the
history instead, newest first and a hundred points at a time with *Newer* and *Older*: the versions, uploads as they came before the
server merged them, the proposals' trials and uploads that could not be merged. Each point shows when it was made, by whom and its
subject. The chosen point is compared with this version through the server's comparison of two sides, where a side is a version
number or a commit, and shown as the lists and colours above. A conflict is kept only for a while; after that the panel says it is
gone. Without the history on the server the button fetches the versions as before.

When the server can go back to an older version (Dataregium's revert), *Go back to version …* stands under the list while an older
version of the document is chosen. After your yes the server adds a new version with the older version's content, built on the
version this copy came from. Nothing is lost: the versions after the older one stay in the history. When someone has added a newer
version meanwhile the server refuses, and the panel asks you to fetch the latest first. The dataset here is not changed; fetch the new
version to go on working in it.

## Duplicates between models

The card **Duplicates between models** in Check tries the chosen IFC model against other IFC models of the same building in the
workspace, the architect's against the structural engineer's for example, when they are to be coordinated. Choose the models under
*Try against* and press *Find duplicates*. The check works on the same triangles as the 3D view and the clash check, in a thread of
its own, and needs neither Python nor the network. The models must share a coordinate system.

- **Same GlobalId**: a building part or a room has the same GlobalId in more than one model. Every object should have its own; it
  happens, for example, when a model has taken in elements from another. When both have geometry, their overlap is measured too.
  A project, site, building or storey with the same GlobalId in several models is only counted, since models that start from the
  same base keep them.
- **The same building part twice**: building parts of the same class in two models that overlap by at least *Overlap* (90 % unless
  you choose otherwise). StandardCase and ElementedCase count as their class, and a roof counts as a slab and a stair flight as a
  stair, since they can stand for the same thing. The overlap is the shared volume divided by the larger element's volume, measured
  with rays through points on a grid where the surfaces are closed; when the volume cannot be measured, the boxes around the
  elements decide. A 200 mm wall inside a 250 mm one thus overlaps by 80 %. Pairs with the same GlobalId belong to the first check.
- **Storeys at different elevations**: a storey of the same name (regardless of capitals and spaces) has elevations more than a
  millimetre apart in two models.

The findings show in a table with both elements' model, id, GlobalId, type and name, the overlap by volume and by the boxes, the
storeys' elevations and a point in the models' coordinates. Choose a row to see the finding in the inspector, where *Show in* opens
each of the elements in the model view in Process. From there:

- *Mark in* marks one model's elements in the findings in the model view in Process.
- *Save as BCF* saves one issue per finding in a BCF file, with a view of the place and the elements selected and coloured, and both
  models' files in the issue's header. Storeys have no place and get no view.
- *Send as issues* creates the issues in the model's project on the server, for a model fetched from a CDE.
- *Create dataset* saves the table.

Building parts the 3D view cannot draw are not tried as duplicates, and the result says how many they are.
