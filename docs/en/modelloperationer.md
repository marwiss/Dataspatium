# The modelling operations

These are the operations that the AI panel, `dm_changeset` in Analyse and the modelling tools in Process put in a change
set (see [CAD and BIM](cad-bim.md) and [Python](python.md)). They come from the catalogue of
[ifc-model-ops](https://github.com/marwiss/ifc-model-ops), catalogue 1.35.0 in the form `dataspatium-tools/1`, and this page is written from it.

- Lengths are metres and angles degrees. x and y lie in the storey's plane, and z counts up from the storey.
- An element or a type is named by its GlobalId, its id in the file or a ref `new-1`, `new-2` … that an earlier step of the same change set gave.
- A change set holds at most 200 steps. An argument that is `null` is not given.

| Operation | Does | Effect | Ref |
|---|---|---|---|
| [`create_storeys_and_grid`](#createstoreysandgrid) | Add building storeys, a rectangular grid or both. | creates | – |
| [`define_type`](#definetype) | Define a wall, slab, roof, covering, column, beam, footing, railing, door, window or curtain wall type. | creates | one |
| [`create_wall`](#createwall) | Add a straight wall along an axis on a storey. | creates | one |
| [`create_slab`](#createslab) | Add a floor slab with an outline on a storey. | creates | one |
| [`create_roof`](#createroof) | Add a gable, hip, shed, flat, gambrel or mansard roof of roof slabs over a rectangle or an outline. | creates | one |
| [`create_opening`](#createopening) | Cut an opening in a wall, filled with a door or a window or empty. | creates | one |
| [`create_element`](#createelement) | Add a building element without a tool of its own, a stair, a straight ramp, a railing or a curtain wall. | creates | one |
| [`create_spaces`](#createspaces) | Make the rooms the walls enclose into spaces. | creates | one per item listed |
| [`set_properties`](#setproperties) | Set properties of one property or quantity set on elements or types. | changes | – |
| [`set_classification`](#setclassification) | Classify elements with a class of a named classification system. | changes | – |
| [`remove_classification`](#removeclassification) | Take a class of a named classification system off elements or types. | changes | – |
| [`assign`](#assign) | Move elements to a storey, give them a material, or both. | changes | – |
| [`set_material`](#setmaterial) | Give a material of the model its category, its density or the library resource it stands for. | changes | – |
| [`edit_element`](#editelement) | Change a wall, slab, opening or roof in place, keeping its GlobalId. | changes | – |
| [`transform_elements`](#transformelements) | Move elements by a displacement in their storey's plane. | changes | – |
| [`delete_elements`](#deleteelements) | Delete elements with what depends on them. | deletes | – |
| [`set_site`](#setsite) | Place the model on earth: the site's position and the map conversion. | changes the project | – |
| [`set_responsible_party`](#setresponsibleparty) | Name the organisation that answers for the model, with its role. | changes the project | – |
| [`set_document`](#setdocument) | Refer elements to a document outside the model, such as the detailed plan a site lies in. | changes | – |
| [`set_group`](#setgroup) | Group spaces into a zone, such as a flat or a fire compartment, or elements into a system, such as a heating system. | changes | – |
| [`set_approval`](#setapproval) | Approve or release objects under a name, such as a control area released for construction, with a status, level and date. | changes | – |
| [`append_type`](#appendtype) | Take a type from a library into the model, with its origin. | creates | one |
| [`update_type`](#updatetype) | Update a type in the model from the library it came from. | changes | – |
| [`change_type`](#changetype) | Give occurrences another type of their class. | changes | – |
| [`purge_unused`](#purgeunused) | Remove types, material sets, materials and profiles that nothing uses. | deletes | – |
| [`rotate_elements`](#rotateelements) | Turn elements about a vertical line in their storey's plane. | changes | – |
| [`mirror_elements`](#mirrorelements) | Mirror elements in place across a line in their storey's plane. | changes | – |
| [`copy_elements`](#copyelements) | Copy elements, moved by a displacement in their storey's plane. | creates | one per item listed |
| [`lift_type`](#lifttype) | Lift a type of another model into this model, a library of types. | creates | one |
| [`edit_fill_type`](#editfilltype) | Change a door or window type's lining and panels. | changes | – |
| [`create_dormer`](#createdormer) | Add a gable or shed dormer on a face of a gable, hip or shed roof, with its walls, the hole in the roof and a window. | creates | one |
| [`set_reference_designation`](#setreferencedesignation) | Give elements and types their reference designations in their Tag, or clear them. | changes | – |
| [`split_wall`](#splitwall) | Split a wall in two at a distance from its start. | creates | one |
| [`merge_walls`](#mergewalls) | Merge two walls that meet end to end on one line into the first. | changes | – |
| [`align_walls`](#alignwalls) | Move walls across their axes so that a face lines up with a face of a parallel wall. | changes | – |
| [`extend_walls`](#extendwalls) | Extend walls up to the underside of a slab or a roof above them. | changes | – |
| [`create_footings`](#createfootings) | Put a strip footing under each of the walls given. | creates | one per item listed |
| [`change_class`](#changeclass) | Give building elements another IFC class in place, such as a proxy made a door. | changes | – |
| [`define_pset_template`](#definepsettemplate) | Define a property set of the project's own as a template in the project library. | changes the project | – |
| [`set_attributes`](#setattributes) | Set the name, description, long name, object type or tag of objects, each its own, as a table brought back by GlobalId gives them. | changes | – |
| [`create_assembly`](#createassembly) | Group elements of one storey into an assembly (IfcElementAssembly), such as a floor's joists and sheathing. | creates | one |
| [`array_elements`](#arrayelements) | Repeat elements along a line as ordinary copies, such as joists at a spacing. | creates | one per item listed |
| [`remove_assembly`](#removeassembly) | Dissolve assemblies, putting their parts back in the storey. | changes | – |
| [`create_coverings`](#createcoverings) | Cover rooms with a flooring or a ceiling, walls' outer faces with cladding, or slabs with insulation or a membrane (IfcCovering). | creates | one per item listed |
| [`create_slab_opening`](#createslabopening) | Cut an opening or a recess in a slab or a roof's slab, such as a stairwell (IfcOpeningElement). | creates | one |
| [`define_type_from_element`](#definetypefromelement) | Make a type of an element, with its shape and material, which the element then takes (Bonsai's convert to type). | creates | one |
| [`create_separation_line`](#createseparationline) | Draw a room separation line where no wall divides two rooms (IfcVirtualElement). | creates | one |
| [`create_terrain`](#createterrain) | Make the ground of the site from a grid of heights or from triangles (IfcGeographicElement TERRAIN). | creates | one |
| [`cut_terrain`](#cutterrain) | Take the ground away under a building's footprint, or lay it flat there, in a terrain (IfcGeographicElement TERRAIN). | changes | – |
| [`create_building`](#createbuilding) | Add another building on the site, with its own place and storeys (IfcBuilding). | creates | one |
| [`create_existing_building`](#createexistingbuilding) | Add a building that stands already, such as a neighbour's house, as a simple volume with its status (IfcBuildingElementProxy). | creates | one |
| [`create_property_line`](#createpropertyline) | Draw the plot's boundary or a setback line on the site (IfcAnnotation SURVEY). | creates | one |
| [`copy_building`](#copybuilding) | Copy a building with its storeys and everything in them to another place on the site, mirrored if asked (IfcBuilding). | creates | one |
| [`remove_psets`](#removepsets) | Take property sets of given names off objects and types, such as a program's own set once its content is written IFC's way. | deletes | – |
| [`tidy_owner_history`](#tidyownerhistory) | Merge alike owner histories, applications, people and organisations, and anonymise the people if asked. | changes | – |
| [`tidy_relations`](#tidyrelations) | Take the parts of an element out of a spatial container of their own, as IFC keeps a part in its whole alone. | changes | – |
| [`create_drawing`](#createdrawing) | Store a plan, section or elevation in the model as IFC holds a drawing: its camera, view volume, scale, labels and sheet. | creates | one |
| [`update_drawing`](#updatedrawing) | Change a drawing in place, keeping its GlobalIds: its name, view, scale, camera, volume, storey, members, labels or sheet. | changes | – |
| [`remove_drawing`](#removedrawing) | Remove a drawing with its labels, group, documents and place on a sheet; the elements it shows stay. | deletes | – |
| [`set_material_style`](#setmaterialstyle) | Give a material how a drawing draws it where it is cut: its outline, its hatching and its fill (IfcMaterialDefinitionRepresentation). | changes | – |
| [`set_status`](#setstatus) | Mark elements as new, existing, to be demolished or temporary, in each one's common property set. | changes | – |
| [`create_phase`](#createphase) | Create a phase of the work, such as the demolition before a rebuilding, as a task of the project's work schedule. | creates | one |
| [`assign_phase`](#assignphase) | Give elements to a phase, the one that builds or takes them down, or take them out of it. | changes | – |
| [`remove_phase`](#removephase) | Remove a phase with its dates, its sequences and its assignments; the elements stay. | deletes | – |

## create_storeys_and_grid

Add building storeys, a rectangular grid or both.

Add building storeys (name and elevation in metres above the first) and/or a grid to the change set. Name the storeys with one numbering for the whole project that follows their height from the lowest up (such as Plan 1, Plan 2 …, a basement below them), and say the entrance level in the description, such as "Plan 2 (Entré)"; description and long_name (a longer name) are optional, null when not given. The grid has x_count bays of x_spacing metres along X (axes A, B, …) and y_count bays of y_spacing along Y (axes 1, 2, …), with A1 at (0, 0). A storey that already exists is kept, and gets the description and long_name given. Either may be null. Since catalogue 1.30.0 building (null: the model's first building, made under the site when it has none) names the building the storeys go into, by its name, GlobalId, id or a ref of create_building; a storey exists already when that building has one of its name. Storeys of different buildings may have the same name; an operation that takes a storey then names it as building/storey, such as "House B/Plan 1", or by its GlobalId, and a name that storeys of two buildings have is refused. Elevations are metres above the building's own placement.

Arguments: `storeys` (list of object | null), `building` (text | whole number | null), `grid` (object | null).

Limits: `text_length` 200 characters, `grid_max_bays` 100.

## define_type

Define a wall, slab, roof, covering, column, beam, footing, railing, door, window or curtain wall type.

Define a type before the elements that use it. kind is wall (an IfcWallType), slab (an IfcSlabType), roof (an IfcSlabType ROOF for the roof slabs of create_roof) or covering (an IfcCoveringType), each with its material layers; or column, beam, footing, railing, door, window or curtain_wall (an IfcColumnType, IfcBeamType, IfcFootingType, IfcRailingType, IfcDoorType, IfcWindowType or IfcCurtainWallType; IfcDoorStyle and IfcWindowStyle in IFC2X3) with layers null and, when known, its material as material and material_category. name is the type's name, such as YV1. layers are its material layers, each {material, thickness in metres, category, role}: for a wall from its right side to its left as seen from its start toward its end (so the outside first when the outer walls run counter-clockwise), for a slab, a roof or a covering from the top down (a cladding from its outer face in). category (and material_category) is the material's IFC category (concrete, steel, aluminium, block, brick, stone, wood, glass, gypsum, plastic or earth) and role the layer's (load_bearing, insulation, inner_finish or outer_finish); give them only when known, else null. predefined_type is the type's PredefinedType from its class's list, such as SOLIDWALL or PARTITIONING for a wall, FLOOR or BASESLAB for a slab, FLOORING, CEILING or CLADDING for a covering, PAD_FOOTING or STRIP_FOOTING for a footing and HANDRAIL or GUARDRAIL for a railing (null: FLOOR for a slab, COLUMN, BEAM, DOOR and WINDOW, NOTDEFINED for the others; a roof type is ROOF). A door type has operation, its OperationType: SINGLE_SWING_LEFT (the default), SINGLE_SWING_RIGHT, DOUBLE_SWING_LEFT, DOUBLE_SWING_RIGHT, DOUBLE_DOOR_SINGLE_SWING, DOUBLE_DOOR_DOUBLE_SWING, SLIDING_TO_LEFT, SLIDING_TO_RIGHT or DOUBLE_DOOR_SLIDING, LEFT with the hinges on the left as seen in the direction it opens. A window type has partitioning, its PartitioningType: SINGLE_PANEL (the default), DOUBLE_PANEL_VERTICAL, DOUBLE_PANEL_HORIZONTAL, TRIPLE_PANEL_VERTICAL, TRIPLE_PANEL_HORIZONTAL, TRIPLE_PANEL_BOTTOM, TRIPLE_PANEL_TOP, TRIPLE_PANEL_LEFT or TRIPLE_PANEL_RIGHT. Both have width and height in metres (null: 0.9 × 2.1 for a door, 1.2 × 1.2 for a window) and lining_depth, the depth of the lining across the wall (at least 0.05 m, the default; the wall's thickness fills the reveal), and get their geometry from these. A curtain wall type's material and material_category are its frame's, the mullions' and transoms' (null: Aluminium), panel_material is its panels' glass (null: Glass), member_width and member_depth the members' width in the façade and depth across it (null: 0.05 and 0.15 m), transom_width and transom_depth the transoms' when they differ from the mullions' (null: member_width and member_depth) and panel_thickness the panels' (null: 0.03 m, less than both depths); predefined_type stays null, and the app gives its panels an IfcPlateType CURTAIN_PANEL and its mullions and transoms an IfcMemberType MULLION of its name, with a second one of ElementType TRANSOM for transoms of their own size. A column or beam type can carry its profile as profile, a rectangle, a circle or a section with the fields of create_element's shape (IFC4 and later; null otherwise); its elements then take it with create_element's shape {profile: type, depth, along}. Answers the ref of the type, which create_wall, create_slab, create_roof, create_element and create_opening take as type; put shared properties on the type with set_properties and its ref.

Arguments: `kind` (text), `name` (text), `layers` (list of object | null), `predefined_type` (text | null), `material` (text | null), `material_category` (text | null), `operation` (text | null), `partitioning` (text | null), `width` (number | null), `height` (number | null), `lining_depth` (number | null), `panel_material` (text | null), `member_width` (number | null), `member_depth` (number | null), `transom_width` (number | null), `transom_depth` (number | null), `panel_thickness` (number | null), `profile` (object | null).

Limits: `text_length` 200 characters, `max_layers` 20, `max_layers_thickness` 5 m, `fill_min_size` 0.3 m, `fill_max_size` 20 m, `lining_min_depth` 0.05 m, `lining_max_depth` 2 m, `member_min_width` 0.02 m, `member_max_width` 0.5 m, `member_min_depth` 0.02 m, `member_max_depth` 1 m, `panel_min_thickness` 0.004 m.

## create_wall

Add a straight wall along an axis on a storey.

Add a wall on a storey (null: the lowest) from start [x, y] to end [x, y] in metres in the storey's plane, with its thickness centred on that line and its height from its base, base metres above the storey (catalogue 1.25.0; negative below it, as a basement wall that stands on the underside of the slab whose top is the storey; null: 0, at most 20 m either way). Defaults: thickness 0.2, height 3. partition true makes a non-load-bearing interior wall (PredefinedType PARTITIONING) when the wall has no type; otherwise the wall is SOLIDWALL or takes its PredefinedType from the type. With type (the ref of a define_type wall type, or a wall type's GlobalId or id) the wall takes its thickness from the type's layers, so leave thickness null. Walls whose lines meet at a corner, or that end on another wall's line, are joined by the app when the change set is applied: let them meet on their lines, and never lengthen or overlap them to close a corner. load_bearing is true for a wall that bears load and false for one that does not, as the brief or the person says; null when they do not say, never assumed. status is NEW, EXISTING, DEMOLISH or TEMPORARY as the brief says (EXISTING for a wall of an existing building), else null. The app sets IsExternal itself from the storey's topology. Answers the ref of the wall.

Arguments: `storey` (text | null), `start` ([x, y] | null), `end` ([x, y] | null), `thickness` (number | null), `height` (number | null), `name` (text | null), `type` (whole number | text | null), `base` (number | null), `partition` (true or false | null), `load_bearing` (true or false | null), `status` (text | null).

Limits: `text_length` 200 characters, `min_wall_length` 0.01 m, `type_tolerance` 0.0005 m.

## create_slab

Add a floor slab with an outline on a storey.

Add a floor slab on a storey, with its top at the storey's elevation. outline is a list of [x, y] corners in metres, or null to follow the grid's extent. Default thickness 0.25. With type (the ref of a define_type slab type, or a slab type's GlobalId or id) the slab takes its thickness from the type's layers, so leave thickness null. load_bearing is true for a slab that bears load and false for one that does not, as the brief or the person says; null when they do not say, never assumed. status is NEW, EXISTING, DEMOLISH or TEMPORARY as the brief says, else null. Answers the ref of the slab. Since catalogue 1.34.0 slope makes a slab whose top slopes, such as a ramp or a terrace with a fall to a drain: direction is the way it rises, degrees counter-clockwise from x; angle its slope in degrees (at most slab_max_slope), or rise the metres its top rises across the outline in that direction, one of the two; at the [x, y] point where its top lies at the storey's elevation (null: the outline's lowest corner). The top is drawn in the sloping plane and the slab extruded straight down, so that its edges stay plumb and it is thickness thick at right angles to its top; a note states the slope. edit_element changes only its name; delete it and draw it anew for other measures. slope is null for a level slab.

Arguments: `storey` (text | null), `outline` (list of [x, y] | null), `thickness` (number | null), `name` (text | null), `type` (whole number | text | null), `load_bearing` (true or false | null), `status` (text | null), `slope` (object | null).

Limits: `text_length` 200 characters, `min_outline_corners` 3, `type_tolerance` 0.0005 m, `slab_max_slope` 60°.

## create_roof

Add a gable, hip, shed, flat, gambrel or mansard roof of roof slabs over a rectangle or an outline.

Add a roof on the walls of a storey (null: the top storey), as an IfcRoof of roof slabs: shape is gable, hip, shed, flat, gambrel or mansard. outline is the [x, y] corners in metres of the rectangle it covers, or null for the bounding box of the storey's walls. Since catalogue 1.34.0 an outline that is not a rectangle along x and y is followed: flat and shed roofs over any outline that does not cross itself, gable and hip roofs over a convex one (hip: a face from every side, the hips where two sides' faces meet); a gable or hip roof over an outline that is not convex, and a gambrel or mansard roof, cover its bounding box, as every such outline did before, with a note: make one roof for each rectangle of it. The eaves lie at base where the outline reaches farthest out, the overhang widens the whole outline, and edit_element only lifts such a roof. direction (degrees counter-clockwise from x, or null) turns a gable's ridge or the way a shed roof falls down to any direction, over the outline or the rectangle (null: as ridge says, a gable's ridge along the outline's longest side); give ridge or direction, not both. pitch is degrees, more than 0 and at most 75 (defaults: 30 for gable and hip, 10 for shed; flat ignores it). overhang is metres beyond the outline at the eaves (default 0.4, for flat 0), thickness metres (default 0.25). ridge is x or y: for gable the direction of the ridge (null: along the longer side), for shed the axis it falls along, down toward negative x or y (null: y, so to the south when y points north); hip and flat ignore it. gambrel (two sides with gable ends, ridge as for gable) and mansard (four sides, hipped) have two pitches on every side: a steep lower face at lower_pitch (default 60 degrees, steeper than pitch, at most 85) from the eaves to the break, break metres in from the eaves (default a third of half the span), and a gentler upper face at pitch (default 25) above it; lower_pitch and break are null for the other shapes. edit_element only lifts a gambrel or mansard roof. base is the eaves height in metres above the storey (null: the top of the storey's walls, else 2.7). With type (the ref of a define_type roof type, or a roof type's GlobalId or id) every roof slab takes its thickness from the type's layers, so leave thickness null. status is NEW, EXISTING, DEMOLISH or TEMPORARY as the brief says, else null; the app marks the roof external itself. Answers the ref of the roof.

Arguments: `storey` (text | null), `shape` (text), `outline` (list of [x, y] | null), `pitch` (number | null), `overhang` (number | null), `thickness` (number | null), `ridge` (text | null), `base` (number | null), `name` (text | null), `type` (whole number | text | null), `status` (text | null), `lower_pitch` (number | null), `break` (number | null), `direction` (number | null).

Limits: `text_length` 200 characters, `min_outline_corners` 3, `roof_max_pitch` 75°, `roof_min_span` 0.1 m, `type_tolerance` 0.0005 m.

## create_opening

Cut an opening in a wall, filled with a door or a window or empty.

Cut an opening in a wall (wall_id: its id or ref), offset metres from the wall's start, width by height metres, sill metres above the storey, and fill it with a door or a window (fill: door, window or null). Defaults: width 0.9, height 2.1, sill 0. With type (the ref of a define_type door or window type, or such a type's GlobalId or id, with fill door or window) the door or window takes its width, height and geometry from the type, so leave width and height null; it stands flush with the wall's left face as seen from the wall's start toward its end (the inside of an outer wall drawn counter-clockwise), and a door opens toward that side, a LEFT door with its hinges at the opening's side nearest the wall's start; side right turns it around, flush with the right face and opening toward it (side null: left). Answers the ref of the door or window, or of the opening. Since catalogue 1.27.0 depth (metres, less than the wall's thickness) makes the opening a recess (IfcOpeningElement RECESS) cut that deep into the wall from its left face (side right: its right face), not through it, such as a pocket for a ledger or a niche; it holds no door or window (fill and type null), and the wall's net volume loses it while its side area stays whole.

Arguments: `wall_id` (whole number | text), `offset` (number | null), `width` (number | null), `height` (number | null), `sill` (number | null), `fill` (text | null), `name` (text | null), `type` (whole number | text | null), `side` (text | null), `depth` (number | null).

Limits: `text_length` 200 characters, `type_tolerance` 0.0005 m.

## create_element

Add a building element without a tool of its own, a stair, a straight ramp, a railing or a curtain wall.

Add a building element that has no tool of its own, of the most specific IFC class: IfcColumn, IfcBeam, IfcMember, IfcFooting, IfcPile, IfcCovering, IfcRailing, IfcChimney, IfcShadingDevice, IfcSanitaryTerminal, IfcFurniture (IfcFurnishingElement in IFC2X3), IfcStair for a straight stair, IfcRamp for a straight ramp or IfcCurtainWall for a glass façade; never IfcBuildingElementProxy. predefined_type is a value of the class's list (search_ifc_class gives them), such as COLUMN; BEAM or LINTEL; STUD or RAFTER; PAD_FOOTING or STRIP_FOOTING; BORED or DRIVEN; FLOORING, CEILING, CLADDING, ROOFING or INSULATION; HANDRAIL, GUARDRAIL or BALUSTRADE; JALOUSIE or AWNING; WASHHANDBASIN or TOILETPAN; TABLE or BED; null for NOTDEFINED or the type's, and USERDEFINED only with object_type. type is the ref of a define_type step of the class's kind (column, beam, footing, covering, railing or curtain_wall) or a type's GlobalId or id. at is [x, y] metres in the storey's plane, z metres above the storey and rotation degrees counter-clockwise from x. shape is the body: profile rectangle (x by y metres), circle (radius) or polygon (outline, [x, y] corners in the storey's plane; at and rotation are then ignored), extruded depth metres. A steel or timber section is IFC's own profile: i (an I or H section: x the flanges' width, y the depth, wall the web's thickness, flange the flanges'), u (a channel, as i), t (a tee, as i with one flange), l (an angle: x and y the legs, wall their thickness), rectangle_hollow (a rectangular tube, x by y, wall its thickness) or circle_hollow (a round tube, radius outside, wall); fillet is the root radius or null, and section the designation, such as HEA 200, IPE 300 or VKR 100x100x5, with its sizes as the standard tables give them in metres (the core looks up no tables); leave wall, flange, fillet and section out or null for the other profiles. With a column or beam type that carries a profile (define_type profile), give shape {profile: type, depth, along} and the element takes the type's profile, IFC's own way. along z (the default) stands the profile in the plan centred on at and extrudes it up from z: a column, footing, pile, covering, chimney, sanitary terminal or furniture (give a footing or a pile a negative z to reach down). along x lays the profile across, centred on a line at height z, and extrudes it from at in the direction of rotation, x its width and y its height: a beam, member or railing. A covering with a type takes its depth from the type's layers, so leave depth null. part_of (a ref, GlobalId or id) makes the element a part of a whole, such as a railing of a stair: aggregated in it and on its storey, not in the storey itself, so leave storey null. host (only for IfcCovering) is the element or space it covers. For IfcStair shape is null and stair is the flight: risers (the number of risers, from 2), riser_height and tread_length in metres, width (default 1), thickness (the waist at right angles to the slope, at least riser_height; default 0.2) and landing (the length in metres of a landing at the top, or null); at is the foot of the first riser's middle and rotation the direction it rises, and the last riser is the front edge of the landing or of the floor above. With turn left or right it is a quarter-turn stair (predefined_type QUARTER_TURN_STAIR or null): its first `first` risers (null: half of them; at least two in each flight) rise to a square landing as wide as the flights, and the rest rise from that landing's left or right side, turned a quarter that way; landing then follows the second flight. With angle 180 as well it is a half-turn stair (predefined_type HALF_TURN_STAIR or null): the landing is as long as the flights are wide and twice as wide, and the rest rise from its near edge back beside the first flight, on its left or right; angle 90 or null is the quarter turn. Since catalogue 1.34.0 risers and riser_height may be null: the stair then rises rise metres (null: to the storey above, from z), with the fewest risers no higher than max_riser (null: 0.18), or with risers or riser_height as given (a riser_height must divide the rise); tread_length null takes 2R + G = 0.63 m (Blondel's step), and end, an [x, y] point for a straight stair, puts its top (the last riser) there: the stair rises from at toward end (rotation null) and, with tread_length null, its treads share the run. A rise given with both risers and riser_height must be their product. The stair gets Pset_StairCommon (risers, treads, riser height, tread length and, in IFC4 and later, waist thickness), its flights Pset_StairFlightCommon, and a note states its measures (risers, treads, rise, run, 2R + G and pitch) for the checks. For IfcRamp shape and stair are null and ramp is the flight: length (metres on the plan, at most max_ramp_length) and rise (metres, less than the length), width (default 1.2), thickness (at right angles to the slope, default 0.2) and landing (the length in metres of a landing at the top, or null); at is the foot of the ramp's middle and rotation the direction it rises; the slope is stated in Pset_RampFlightCommon, and whether it is allowed (such as at most 1:12) is for the checks to say. For an IfcRailing along an edge, such as a slab's, a balcony's or a stair opening's, at, rotation and shape are null and railing is its run: path, [x, y] points in the storey's plane (two or more; end on the first point to close it around), height of the rail's top above z (default 1.1, at most max_railing_height), rail, the top rail's width and depth (default 0.05), spacing, the most between posts (default 1.2), and panel, the thickness of a panel under the rail between the posts (such as 0.01 for glass), or null for none; the app makes the rail, a post at every point and between them, and the panel in one body, with the path as its axis, Pset_RailingCommon.Height and its length in Qto_RailingBaseQuantities. Since catalogue 1.34.0 a railing part_of a stair takes path null to follow the stair: sides is left, right or both (null: both) as the stair rises, inset the metres from the flight's side to the rail's centre (null: 0.05); its rail, round and rail across, runs at height above the nosings' line on the flights and above the landings round their outer edges (straight across the inner corner of a turn), its posts stand on the treads and landings at most spacing apart, and panel fills under the rail as on an edge; Pset_RailingCommon has Height and Diameter, and the length along the slope is in Qto_RailingBaseQuantities. Whether the openings are small enough is for the checks to say. For IfcCurtainWall at, z, rotation, shape and stair are null and curtain is the façade, along its axis as a wall is: start and end [x, y] metres in the storey's plane, height (default 3) and base metres above the storey (default 0), and its even grid: bays, the number of bays along it, or bay_width, the most a bay is wide in metres, and rows or row_height up it the same way (both null: 1.5 m); predefined_type is null. The app makes its mullions and transoms (IfcMember MULLION) and its glass panels (IfcPlate CURTAIN_PANEL) as its parts, with the sizes and materials of its type (define_type curtain_wall; without one 0.05 × 0.15 m aluminium and 0.03 m glass), and sets its IsExternal from the topology, where it counts as a wall: let it meet the walls on their lines, as walls meet. Answers the ref of the element.

Arguments: `storey` (text | null), `ifc_class` (text), `predefined_type` (text | null), `object_type` (text | null), `type` (whole number | text | null), `name` (text | null), `at` ([x, y] | null), `z` (number | null), `rotation` (number | null), `shape` (object | null), `stair` (object | null), `curtain` (object | null), `ramp` (object | null), `railing` (object | null), `part_of` (whole number | text | null), `host` (whole number | text | null).

Limits: `text_length` 200 characters, `min_outline_corners` 3, `max_outline` 500, `max_depth` 200 m, `type_tolerance` 0.0005 m, `min_risers` 2, `max_risers` 60, `max_ramp_length` 100 m, `max_railing_height` 3 m, `curtain_min_length` 0.3 m, `curtain_max_height` 200 m, `curtain_max_bays` 100, `curtain_max_rows` 40, `curtain_max_panels` 200, `curtain_min_panel` 0.05 m, `part_name_length` 60 characters.

## create_spaces

Make the rooms the walls enclose into spaces.

Create the rooms the walls enclose as spaces (IfcSpace), from the topology of the model as it stands at this step, so that walls created earlier in the change set count. Each space gets the room's outline extruded to its height, is aggregated in its storey, gets Qto_SpaceBaseQuantities, and gets space boundaries to the walls along its edge and to the doors and windows in them (a door created later in such a wall joins them). storey is the storey's name; null makes every room on every storey with rooms, and then rooms must be null. rooms lists the rooms: each by at, an [x, y] point inside it in metres in the storey's plane, or by index, its index in get_topology (the other null), with name from the room programme (such as Kitchen) and long_name or null; null makes every room, named Room 1, Room 2 … in the person's language. Give each listed room a number, unique in the building (such as the storey's number and two digits: 101, 102 … on Plan 1): the number becomes the space's Name, the name its LongName and long_name its description; with number null the name is the Name and long_name the LongName. room_type is the room's type when the brief gives one (such as Bedroom), written as ObjectType with PredefinedType USERDEFINED; null when not given. A room that a space covers already is left out. height is metres (null: up to the next storey, or the walls' height on the top storey). Answers one ref per listed room, in order; with rooms null the spaces get no refs. Since catalogue 1.29.0 the space reaches the walls' inner faces, as IFC defines a space and its floor area: its outline is the room the walls' axes enclose less the walls' bodies, so that its body does not overlap them, and its Qto_SpaceBaseQuantities are measured on that outline (GrossFloorArea and NetFloorArea alike, GrossPerimeter along the faces, the volumes of the body); before, the outline and the gross quantities followed the walls' axes. The topology (get_topology) still reads the rooms from the axes. A space follows a wall along it that moves or changes its thickness to its new face, also one drawn to the axes before.

Arguments: `storey` (text | null), `rooms` (list of object | null), `height` (number | null).

Limits: `text_length` 200 characters, `max_rooms` 200, `room_number_length` 60 characters.

## set_properties

Set properties of one property or quantity set on elements or types.

Set properties in one property set (pset) on elements or types (ids: ids or refs): properties is a list of {name, value} with string, number or boolean values. Use IFC's own sets first (Pset_… for properties, Qto_… for quantities, such as Pset_WallCommon): the app checks them against the schema's templates when the change set is applied, so give the template's property names; a boolean is true or false, a measure a number without its unit (40, not "40 dB"; lengths in metres, areas m², volumes m³, angles degrees), an enumeration one of its values. A set of your own must never start with Pset_ or Qto_: name it country-origin-project_Name (such as SE-ACME-42_Acoustics), its properties in PascalCase without å, ä or ö, and its values without units. Never set IsExternal on walls, doors, windows or roofs, which the app sets from the topology, nor the base quantities, which it computes. Missing sets are created. Since catalogue 1.26.0 a set whose template the project library holds (define_pset_template) is checked against that template as the Pset_ sets are, only on the classes the template applies to, and related to it by an IfcRelDefinesByTemplate. Status in an element's common set (Pset_WallCommon and the like) is IFC's enumeration (PEnum_ElementStatus: NEW, EXISTING, DEMOLISH, TEMPORARY, OTHER, NOTKNOWN, UNSET) in any case, and since catalogue 1.33.0 a Status or LoadBearing it writes stays, also on an element whose create step in the same change set gave another.

Arguments: `ids` (list of whole number | text), `pset` (text), `properties` (list of object).

Limits: `max_ids` 500, `text_length` 200 characters, `property_value_length` 1000 characters.

## set_classification

Classify elements with a class of a named classification system.

Classify elements (ids or refs) with a class of the classification system the person names; never assume a system. The IFC class with its PredefinedType is the classification itself (choose it with search_ifc_class); this adds a system on top. system is that system's name, name the class name, code its code and uri its address (for a bSDD class its uri). Written as an IfcClassificationReference under the system's IfcClassification, shared only when the system, the code and the uri match. parents (since catalogue 1.3.0) are the classes above it, from the top of the system down, each {code, name, uri} with a code or a name: the class then hangs in the system's hierarchy, each parent the system's class of its code (of its name without one), found or made; null or left out hangs it under the system. Give parents only as the system or the person gives them. edition, source and dictionary_uri describe the system (its edition, its publisher and the dictionary's address) and are written on its IfcClassification; the same system with another edition or dictionary_uri is another IfcClassification. search_bsdd finds a class in a free bSDD dictionary: take its dictionary as system with its edition, source and dictionary_uri. Never invent a code or an edition; null when not known. materials (since catalogue 1.4.0) are names of the model's materials: the class goes on every material of each name too, written as an IfcExternalReferenceRelationship from the same IfcClassificationReference (IFC2X3 has no place for it, which a note says). profiles (since catalogue 1.18.0) are names (ProfileName) of the model's profiles, such as a beam's or a column's section: the class goes on every profile of each name the same way. Give ids, materials, profiles or a mix.

Arguments: `ids` (list of whole number | text), `materials` (list of text | null), `profiles` (list of text | null), `system` (text), `name` (text), `code` (text | null), `uri` (text | null), `edition` (text | null), `source` (text | null), `dictionary_uri` (text | null), `parents` (list of object | null).

Limits: `max_ids` 500, `max_parents` 16, `text_length` 200 characters.

## remove_classification

Take a class of a named classification system off elements or types.

Take a class of a classification system off elements or types (ids or refs): the class with the code when code is given, else the class named name, else every class of the system. system is the system's name as the element's classes give it; never assume a system. Only a class the element itself has goes: a class its type gives stays with the type, so give the type's id to take it off there. A class nothing else has any more is removed from the model; the system stays. materials (since catalogue 1.4.0) are names of the model's materials, and profiles (since catalogue 1.18.0) names (ProfileName) of its profiles, whose class of the system goes the same way. Give ids, materials, profiles or a mix.

Arguments: `ids` (list of whole number | text), `materials` (list of text | null), `profiles` (list of text | null), `system` (text), `code` (text | null), `name` (text | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## assign

Move elements to a storey, give them a material, or both.

Move elements (ids or refs) to a storey (by name) and/or give them a material (by name, created when missing). Either may be null. category is the material's IFC category (concrete, steel, aluminium, block, brick, stone, wood, glass, gypsum, plastic or earth), given with the material when known, else null.

Arguments: `ids` (list of whole number | text), `storey` (text | null), `material` (text | null), `category` (text | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## set_material

Give a material of the model its category, its density or the library resource it stands for.

Facts of the model's material of that name (every material of the name): category is its IFC category (concrete, steel, aluminium, block, brick, stone, wood, glass, gypsum, plastic or earth) and replaces the one it has; density is kg/m³, written as Pset_MaterialCommon.MassDensity; resource is the entry of a library or database the material stands for, such as a building product of a climate database: library is the library's name, version and date (YYYY-MM-DD) its edition, library_uri its address, code the entry's identifier in it, name the entry's name and uri its own address. A resource replaces the material's earlier one from the same library. Give at least one of category, density and resource, the others null. Never invent a resource, a version or a density; take them from the library. Since catalogue 1.32.0 rename gives every material of the name a new name, refused when another material has it, and description its IfcMaterial.Description (an empty text clears it; IFC2X3 has none, which a note says), so that a specification another program wrote into a material's name, such as Concrete C30/37 XC4, can move into its description. Give at least one of category, density, resource, rename and description.

Arguments: `material` (text), `category` (text | null), `density` (number | null), `resource` (object | null), `rename` (text | null), `description` (text | null).

Limits: `text_length` 200 characters.

## edit_element

Change a wall, slab, opening or roof in place, keeping its GlobalId.

Change an existing element in place, keeping its GlobalId: id is its id, GlobalId or ref, and every other field is null to keep it. A wall takes start and end ([x, y] metres in its storey's plane), thickness, height and type; its openings keep their place along it while its direction stays the same (else their offset from its start), the app joins it anew with the walls it meets, and the spaces along it follow the rooms the walls then enclose (the report names one they no longer enclose). A slab takes outline (its [x, y] corners in metres), thickness and type, its top staying where it is. An opening, or the door or window in it, takes offset (metres from the wall's start), width, height and sill; the opening and its door or window change together and must stay within the wall. A roof takes pitch, overhang and base (the eaves' height above the storey), and its roof slabs follow. Any element takes name. A typed wall or slab takes its thickness from its type, so give another wall or slab type (define_type) to change it. get_parameters reads an element's current measures. Change elements with this instead of deleting and recreating them.

Arguments: `id` (whole number | text), `name` (text | null), `start` ([x, y] | null), `end` ([x, y] | null), `thickness` (number | null), `height` (number | null), `type` (whole number | text | null), `outline` (list of [x, y] | null), `offset` (number | null), `width` (number | null), `sill` (number | null), `pitch` (number | null), `overhang` (number | null), `base` (number | null).

Limits: `text_length` 200 characters, `min_outline_corners` 3, `min_wall_length` 0.01 m, `roof_max_pitch` 75°, `type_tolerance` 0.0005 m.

## transform_elements

Move elements by a displacement in their storey's plane.

Move elements (ids or refs) by dx, dy, dz metres in their storey's plane. A door or window moves with its opening and must stay within its wall; to slide one along its wall, edit_element with offset is better. A moved wall takes its doors and windows along, is joined anew with the walls it then meets, and the spaces along it follow the rooms the walls then enclose; the report names a space they no longer enclose, which keeps its outline until the person decides. The site, the building and the storeys are never moved: their place and heights are the whole project's.

Arguments: `ids` (list of whole number | text), `dx` (number | null), `dy` (number | null), `dz` (number | null).

Limits: `max_ids` 500.

## delete_elements

Delete elements with what depends on them.

Delete elements (ids or refs) with what depends on them. Since catalogue 1.28.0 that includes the coverings of a space or an element (those a space contains, and those an IfcRelCoversSpaces or IfcRelCoversBldgElements relates to it), as it includes the parts of a whole. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. Since catalogue 1.33.0 a drawing (create_drawing) is refused: remove_drawing removes it with its group, labels and documents; a deleted element leaves the drawings that showed or labelled it. Since catalogue 1.35.0 a phase (create_phase) or its work schedule is refused: remove_phase removes a phase with its dates, sequences and assignments; a deleted element leaves the phases it was in.

Arguments: `ids` (list of whole number | text), `confirm` (true or false | null).

Limits: `max_ids` 500.

## set_site

Place the model on earth: the site's position and the map conversion.

Set the model's place on earth: the site's latitude and longitude in WGS 84 degrees (south and west negative), its elevation in metres above sea level, and, when the model is drawn in a projected coordinate system, the map conversion: crs is the EPSG code (such as EPSG:3006 for SWEREF 99 TM), eastings and northings the coordinates of the model's origin in metres, and rotation the angle in degrees from grid east (the map's x axis, along the eastings) to the model's X axis, counter-clockwise positive, as IfcMapConversion measures it (0 when null: the model's X axis points east and its Y axis north). crs, eastings and northings go together; site_name renames the site. For a building in Sweden prefer the local SWEREF 99 zone with RH 2000 heights as one compound code, EPSG:5846 to EPSG:5857 for the zones 12 00 to 23 15 in the order of EPSG:3007 to EPSG:3018 (such as EPSG:5850 for SWEREF 99 18 00 + RH 2000), when the eastings and northings are in that zone; coordinates in SWEREF 99 TM take EPSG:5845 (TM + RH 2000). Never convert coordinates between zones yourself: use the code of the coordinates you were given. vertical_datum is the height system of the elevation when the code does not give one (null: RH 2000 for EPSG:3006 to EPSG:3018). One call per model is enough: a second call replaces the first.

Arguments: `latitude` (number), `longitude` (number), `elevation` (number | null), `crs` (text | null), `eastings` (number | null), `northings` (number | null), `rotation` (number | null), `site_name` (text | null), `vertical_datum` (text | null).

Limits: `text_length` 200 characters, `max_latitude` 90°, `max_longitude` 180°, `vertical_datum_length` 60 characters.

## set_responsible_party

Name the organisation that answers for the model, with its role.

Set the model's responsible party: the organisation (company or authority) that answers for this model file, only as the person or the brief names it; never guess one, and never write a person's name. organization is its name; role its discipline in IFC's list: ARCHITECT, STRUCTURALENGINEER, MECHANICALENGINEER, ELECTRICALENGINEER, CIVILENGINEER, ENGINEER, CONSULTANT, COSTENGINEER, COMMISSIONINGENGINEER, PROJECTMANAGER, CONSTRUCTIONMANAGER, FIELDCONSTRUCTIONMANAGER, CONTRACTOR, SUBCONTRACTOR, SUPPLIER, MANUFACTURER, RESELLER, CLIENT, OWNER, BUILDINGOWNER, BUILDINGOPERATOR, FACILITIESMANAGER, USERDEFINED (MECHANICALENGINEER for heating, ventilation and plumbing), USERDEFINED with user_role the role's own name, or null when not given. designation is the short designation the project gives the party, such as A for the architect, and contact_role whom to contact there as a role, such as project lead; null when not given. Written in IFC as an IfcActor of the IfcOrganization with its IfcActorRole, assigned to the IfcProject. One call per model is enough: a second call changes the party.

Arguments: `organization` (text), `role` (text | null), `user_role` (text | null), `designation` (text | null), `contact_role` (text | null).

Limits: `party_text_length` 255 characters.

## set_document

Refer elements to a document outside the model, such as the detailed plan a site lies in.

Refer elements, types or the spatial structure (ids or refs) to a document that stays outside the model: location is its address (a URI such as https://...), identification its identity in its register (such as the plan's designation), name its title and description what it is; null when not known, and never guessed. Give at least one of name, identification and location. Such as the detailed plan on the IfcSite: the plan stays a plan in its own standard, and the model only points at it. Written in IFC as an IfcDocumentReference related to the elements by an IfcRelAssociatesDocument (ItemReference for identification in IFC2X3, which has no description). The model's reference of the same identification, else of the same location, else of the same name, is changed in place, so a second call adds elements and changes the reference's fields. With remove true the reference comes off the elements given, and a reference on nothing any more is removed.

Arguments: `ids` (list of whole number | text), `name` (text | null), `identification` (text | null), `location` (text | null), `description` (text | null), `remove` (true or false | null).

Limits: `max_ids` 500, `document_text_length` 255 characters, `location_length` 2000 characters.

## set_group

Group spaces into a zone, such as a flat or a fire compartment, or elements into a system, such as a heating system.

Group elements (ids or refs) under a name: kind zone makes an IfcZone of spaces (IfcSpace, also spatial zones and other zones), such as a flat, a fire compartment or a tenancy; kind system makes a system of elements. predefined_type is the system's type in IFC's words when the brief gives it: a value of IfcDistributionSystemEnum (such as HEATING, VENTILATION, DOMESTICCOLDWATER, DRAINAGE, ELECTRICAL, LIGHTING, FIREPROTECTION) makes an IfcDistributionSystem of distribution elements (ducts, pipes, cables, terminals and the like), a value of IfcBuildingSystemEnum (such as LOADBEARING, OUTERSHELL, FENESTRATION, SHADING) an IfcBuildingSystem of elements; null makes an IfcSystem, and a zone takes null. long_name is the group's long name (LongName; IfcSystem and IFC2X3's zones have none, which a note says), or null. Written in IFC as an IfcRelAssignsToGroup, and for a system an IfcRelServicesBuildings to the buildings its members stand in. The model's zone or system of the same name is changed in place, so a second call adds members and changes the long name or type given. With remove true the members given leave the group, and a group without members is removed with its relations.

Arguments: `kind` (text), `name` (text), `ids` (list of whole number | text), `predefined_type` (text | null), `long_name` (text | null), `remove` (true or false | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## set_approval

Approve or release objects under a name, such as a control area released for construction, with a status, level and date.

Relate objects (ids or refs: elements, spaces, zones, storeys) to an approval (IfcApproval) by an IfcRelAssociatesApproval: name is the approval's name, such as Release of control area B2; identifier its identifier, such as a number in the project's register, or null; status its status in the project's words, such as Released, Approved or Not approved, or null; level its level, such as a maturity level (MMI 400) or the purpose it is approved for, or null; description a longer text, or null; date the day of the approval as YYYY-MM-DD, or null. IFC2X3 needs a date, and takes the name as the identifier when none is given. The model's approval of the identifier, or without one of the name, is changed in place, so a second call adds objects and changes the status, level, description or date given. With remove true the objects given leave the approval, and an approval that approves nothing is removed with its relations. No person is written: who approved is the server's journal and signature. A control area is best a zone (set_group) whose GlobalId the approval names.

Arguments: `name` (text), `identifier` (text | null), `status` (text | null), `level` (text | null), `description` (text | null), `date` (text | null), `ids` (list of whole number | text), `remove` (true or false | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## append_type

Take a type from a library into the model, with its origin.

Copy a type of a library (an IFC file of types that the program applying the change set has opened, named by library) into the model: type is the type's GlobalId in the library, or its name when that is unique there. The type comes with its property sets, material, layers and representation maps (IfcOpenShell's append_asset) and keeps the library's GlobalId, so that it can be updated from the library later. Its origin is written in IFC as an IfcLibraryReference (Location the library's address, Identification the type's GlobalId, Name its name) related to the type by an IfcRelAssociatesLibrary. A type the model holds already is refused: update_type takes the library's newer version of it. The owner history, people and organisations of the library are not copied.

Arguments: `library` (text), `type` (text).

Limits: `library_length` 2000 characters, `text_length` 200 characters.

## update_type

Update a type in the model from the library it came from.

Make the model's type (id) as the library's type of the same GlobalId is now, in place and keeping its GlobalId: its attributes, property sets and material; the occurrences' layer set usages move to the new layers, and walls and slabs of the type are made anew to its thickness. Its library reference names the library's version afterwards. Representation maps are not replaced, which a note says. A type of another class in the library is refused.

Arguments: `id` (whole number | text), `library` (text).

Limits: `library_length` 2000 characters.

## change_type

Give occurrences another type of their class.

Give elements (ids or refs) another type (type, an id or ref) of a class their own class takes, in place and keeping their GlobalIds: a wall or slab made as create_wall or create_slab makes it takes the type's layers and thickness, and other elements, whose shape is their own, the type alone. A door or window, whose shape is its type's, is refused: delete it and make it anew with create_opening and the type. Written in IFC as the elements' IfcRelDefinesByType.

Arguments: `ids` (list of whole number | text), `type` (whole number | text).

Limits: `max_ids` 500.

## purge_unused

Remove types, material sets, materials and profiles that nothing uses.

Remove what nothing in the model uses any more: types without occurrences that no library declares, material layer, profile and constituent sets and material lists, then materials that only their own properties, representations or references point to, then profiles. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. Each type removed is listed as deleted, and a note gives the counts. Since catalogue 1.32.0 it first removes distribution ports (IfcDistributionPort) that nothing nests, connects to another port or connects to an element, and relationships that relate no object: IfcRelNests, IfcRelAggregates, IfcRelContainedInSpatialStructure, IfcRelDefinesByType, IfcRelDefinesByProperties (with its property set when nothing else has it) and IfcRelAssociates of every kind; each port removed is listed as deleted.

Arguments: `confirm` (true or false | null).

## rotate_elements

Turn elements about a vertical line in their storey's plane.

Turn elements (ids or refs) by angle degrees, counter-clockwise seen from above, about the vertical line through about ([x, y] metres in their storey's plane), keeping their GlobalIds; their shapes are their own and only their placements turn. What goes along is as for transform_elements: a door or window turns with its opening and the opening with its doors and windows, and must stay within its wall, so turn the wall with them; a turned wall is joined anew with the walls it then meets, and the spaces along it follow the rooms the walls then enclose; the report names a space they no longer enclose. The site, the building and the storeys are never turned.

Arguments: `ids` (list of whole number | text), `angle` (number), `about` ([x, y]).

Limits: `max_ids` 500.

## mirror_elements

Mirror elements in place across a line in their storey's plane.

Mirror elements (ids or refs) in place, keeping their GlobalIds, in the vertical plane through the line from start to end ([x, y] metres in their storey's plane). A wall made as create_wall makes it then runs from the mirror image of its end to that of its start, so that its layers lie on the mirrored side, and its openings, doors and windows lie where their mirror images lie along it; a slab and a space made as create_slab and create_spaces make them get their outlines mirrored. A door or window keeps its type, whose shape is not mirrored, so it opens as its type does; a door, window or opening is mirrored only with its wall. Any other element, such as a column or a stair, is turned to lie as its mirror image would, its shape not mirrored, which a note says. Mirrored walls are joined anew, and the spaces along them follow the rooms. To keep the original as well, copy_elements first with dx, dy and dz 0 and mirror the copies. The site, the building and the storeys are never mirrored. Since catalogue 1.32.0 a door or window whose type states its hand (OperationType or PartitioningType with LEFT or RIGHT, such as SINGLE_SWING_LEFT, DOUBLE_SWING_LEFT or SLIDING_TO_LEFT; IFC4 and later) becomes its exact mirror image: it takes a type of the other hand, made once and found again by its name, a copy of its type named with Left and Right swapped where the name says one and with (mirrored) after it otherwise, stating the other hand, with its panels' positions swapped and its shape mirrored; the door then maps that shape as it mapped its type's, and states the other hand itself where it states one. A type whose shape the app cannot mirror item by item stays, with a note.

Arguments: `ids` (list of whole number | text), `start` ([x, y]), `end` ([x, y]).

Limits: `max_ids` 500.

## copy_elements

Copy elements, moved by a displacement in their storey's plane.

Copy elements (ids or refs) by dx, dy, dz metres in their storey's plane (null: 0), each copy with new GlobalIds, its own placement, shape and property sets and the same type, material, storey, classes and groups. A wall is copied with its openings, doors and windows, a whole (a roof, a stair, a curtain wall) with its parts, and a door or window with its opening in the same wall, where the copy must stay within the wall. Spaces can be copied too. Connections are made anew: copied walls are joined where they meet other walls, and spaces get their boundaries. Each element given gets a ref to its copy, in the order given, for later steps. With dx, dy and dz all 0 the copies lie on the originals, to be mirrored or turned next. The site, the building, the storeys, grids and types are never copied. Since catalogue 1.29.0 the copies can also be turned: angle degrees, counter-clockwise seen from above, about the vertical line through about ([x, y] metres in the storey's plane), as rotate_elements turns, before they are moved by dx, dy and dz, so that a wing, a stair or a bay can be copied to a turned place in one step. Without angle (null or 0, or a whole turn) nothing turns and about may be left out; with a turn about is required. Since catalogue 1.33.0 a copy joins none of the drawings (create_drawing) its original is a member of, and no label names it. Since catalogue 1.35.0 a copy is in the phases (assign_phase) its original is in, as it has its status.

Arguments: `ids` (list of whole number | text), `dx` (number | null), `dy` (number | null), `dz` (number | null), `angle` (number | null), `about` ([x, y] | null).

Limits: `max_ids` 500.

## lift_type

Lift a type of another model into this model, a library of types.

When this model is a library of types: copy a type of another model (library, which the program applying the change set has opened like a library) into it, as append_type does, keeping its GlobalId so that the model it came from can take later versions of it with update_type. type is the type's GlobalId there, or its name when that is unique. The type is declared to this library's IfcProjectLibrary by an IfcRelDeclares, and the library gets one, named as its project, when it has none. No origin is written, since the library is where the type comes from now. A type the library holds already is refused: update it with update_type, the other model named as its library. IFC2X3 has no project library.

Arguments: `library` (text), `type` (text).

Limits: `library_length` 2000 characters, `text_length` 200 characters.

## edit_fill_type

Change a door or window type's lining and panels.

Change a door or window type (type, an id or ref) in place, keeping its GlobalId: a door's operation (OperationType) or a window's partitioning (PartitioningType), the lining's depth and thickness (lining_depth, lining_thickness, metres) and the depth of its panels or frames (frame_depth, metres, no more than the lining's depth); what is not given stays as the type has it. The type's geometry is made anew in its Body representation map, so all its doors or windows change with it, its lining and panel properties are written anew, and the doors and windows stay flush with the face of their wall. width and height (metres) only for a type without doors or windows whose size the change set does not know; a door's or window's size is changed with edit_element on it.

Arguments: `type` (whole number | text), `operation` (text | null), `partitioning` (text | null), `lining_depth` (number | null), `lining_thickness` (number | null), `frame_depth` (number | null), `width` (number | null), `height` (number | null).

## create_dormer

Add a gable or shed dormer on a face of a gable, hip or shed roof, with its walls, the hole in the roof and a window.

Add a dormer on one face of a roof that create_roof made (gable, hip or shed; roof_id is its ref, GlobalId or id). It is an IfcRoof aggregated into the roof, as IFC places a dormer, with its own roof slabs and its front and two cheek walls as its parts; the roof's slab gets an opening between the cheek walls, and with window_width a window fills an opening in the front wall. side is the direction the face falls toward: -x, +x, -y or +y in the storey's plane (a gable roof with its ridge along x has the faces -y and +y). center is where the dormer's middle lies along the eaves, as a coordinate of the storey's plane: x for a face toward -y or +y, else y (null: the middle of the roof). shape is gable (its ridge runs into the roof at right angles to the eaves) or shed (one face falling toward the eaves; default gable). width is the dormer's outer width in metres (default 1.8), height its front wall's height above the roof's surface (default 1.3), setback metres in from the wall line, the edge of the roof's rectangle, to the front wall (default 0.5). pitch is degrees: a gable dormer's 5 to 75 (default 35), a shed dormer's more than 0 and at least 2 gentler than the roof's (default 10). overhang is metres beyond the dormer's walls (default 0.2), thickness its roof's (null: the roof's), wall_thickness its walls' (default 0.15). window_width, window_height and sill (metres, sill from the front wall's foot) give the window; window_width null leaves the front wall without one, window_height null makes it reach 0.15 m below the wall's top, sill null is 0.2. The dormer must stay on its face: below the ridge and between the face's hips or ends. Pitch and overhang of a roof with dormers are not edited any more; edit_element still lifts it with them, and only renames the dormer and its parts. status is NEW, EXISTING, DEMOLISH or TEMPORARY as the brief says, else null. Answers the ref of the dormer.

Arguments: `roof_id` (whole number | text), `side` (text), `center` (number | null), `shape` (text | null), `width` (number | null), `height` (number | null), `setback` (number | null), `pitch` (number | null), `overhang` (number | null), `thickness` (number | null), `wall_thickness` (number | null), `window_width` (number | null), `window_height` (number | null), `sill` (number | null), `name` (text | null), `status` (text | null).

Limits: `text_length` 200 characters, `roof_max_pitch` 75°.

## set_reference_designation

Give elements and types their reference designations in their Tag, or clear them.

Write each item's reference designation, such as =VS01-RB001 (function and product aspect) or +B1=A1-QQA1 (location first), in the Tag of the element or type it names (id, GlobalId or ref), where Praxi puts it; null clears the Tag. A designation is aspects that each begin with = (function), - (product), + (location), % (type) or # (other), followed by letters, digits and points, with a terminal after : at the end; spaces are taken out. Its form is checked, not its classes, which follow the table the project uses; the class itself goes with set_classification. Spaces, zones, systems and storeys have no Tag: give them a property with set_properties. A designation that another object of the model has already is written all the same, and a note says so.

Arguments: `designations` (list of object).

Limits: `max_ids` 500, `text_length` 200 characters.

## split_wall

Split a wall in two at a distance from its start.

Split a wall that create_wall made (id is its id, GlobalId or ref) in two at at metres from its start. The wall keeps its GlobalId and runs from its start to the split; the new wall, the step's ref, runs on to the old end with the same name, type, material, property sets, classes, groups and storey. Each opening must lie wholly on one side of the split: the openings beyond it move to the new wall with their doors and windows, keeping their place and GlobalIds, and an opening across the split is refused. at leaves at least 0.01 m on each side. The two walls are joined where they meet. Answers the ref of the new wall.

Arguments: `id` (whole number | text), `at` (number).

Limits: `min_wall_length` 0.01 m.

## merge_walls

Merge two walls that meet end to end on one line into the first.

Merge two walls that create_wall made into the first of ids (each an id, GlobalId or ref): they lie on one line, run the same way, meet end to end and have the same storey, thickness, height, base, type and side of their layers. The first keeps its GlobalId and reaches over both; the second's openings move to it with their doors and windows, keeping their place and GlobalIds, and the second is deleted with its own property sets, classes and groups. A wall that runs the other way is refused: mirror it first across its own axis with mirror_elements, so that its layers lie on the same side.

Arguments: `ids` (list of whole number | text).

## align_walls

Move walls across their axes so that a face lines up with a face of a parallel wall.

Align walls that create_wall made (ids, each an id, GlobalId or ref) with the wall to on the same storey, which they must be parallel to: each moves across its own axis, keeping its length, direction, GlobalId and openings, so that its face on side lies on that face of to. side is left or right of to seen from its start toward its end, or centre for the middle of the thickness; for walls drawn counter-clockwise around a building, right is outside. Walls already in line are left as they are. Joins are made anew.

Arguments: `ids` (list of whole number | text), `to` (whole number | text), `side` (text).

Limits: `max_ids` 500.

## extend_walls

Extend walls up to the underside of a slab or a roof above them.

Extend walls that create_wall made (ids, each an id, GlobalId or ref) up to the underside of the slab to (an id, GlobalId or ref of a slab create_slab made, on their storey or one above), which must lie above each wall and over it: each gets the height that takes its top to the slab, its openings staying where they are and within it, and an IfcRelConnectsElements from the wall to the slab, which replaces one the wall had to another slab or roof. Since catalogue 1.25.0 to may also be a roof create_roof made, or one of its roof slabs, which stands for the roof: each wall must stand wholly under it, gets the height that takes its top to the highest point of the roof's underside over it, and its body is clipped along the underside of each face that comes below that (an IfcBooleanClippingResult with an IfcHalfSpaceSolid per face, the representation Clipping), its openings staying below the faces; the IfcRelConnectsElements goes to the IfcRoof. A wall so fitted is fitted under the roof again when it is moved, mirrored, split or merged, and loses the cut and the connection when edit_element gives it a height.

Arguments: `ids` (list of whole number | text), `to` (whole number | text).

Limits: `max_ids` 500, `min_wall_length` 0.01 m.

## create_footings

Put a strip footing under each of the walls given.

Put a strip footing (IfcFooting STRIP_FOOTING) under each wall that create_wall made (ids, each an id, GlobalId or ref): width wide and depth deep in metres, from the wall's start to its end, centred under the wall's body with its top at the wall's base, in the wall's storey, named name (null: Footing). type (catalogue 1.24.0; null: none) is a footing type that define_type gave a rectangular profile: the footings take it, their width and depth are its profile's (width and depth null, or the same), and their bodies are the profile swept along the walls with an IfcMaterialProfileSetUsage and an Axis. Footings of one step whose walls meet are joined as walls are: at a corner the footing of the longer wall reaches past it and the other stops short, at a T the abutting one stops at the other's side, each joint with an IfcRelConnectsPathElements. Each wall given gets a ref to its footing, in the order given.

Arguments: `ids` (list of whole number | text), `width` (number | null), `depth` (number | null), `name` (text | null), `type` (whole number | text | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## change_class

Give building elements another IFC class in place, such as a proxy made a door.

Give elements (ids, each an id, GlobalId or ref) another class (ifc_class, a concrete class of IfcElement such as IfcDoor or IfcSlab, never an opening or another feature, nor a site, storey or space), keeping their GlobalIds and STEP ids, placement, shape, storey or whole, material, classes and every other relationship. predefined_type is a value of the new class's PredefinedType (null keeps the element's when the new class has it); object_type names a user-defined type and makes it USERDEFINED. An element's type must be of a class its new class takes: a type whose every element the step names changes its class with them, keeping its ids, and gets the predefined_type; when the type has other elements the step is refused, unless detach is true, which takes the elements off their type (their material stays; never an element whose shape is its type's, such as a door made with create_opening and a type). The standard property sets IFC does not apply to the new class are taken off: a property goes to the new class's set of the same property (Reference, Status, IsExternal, FireRating ... from Pset_BuildingElementProxyCommon to Pset_DoorCommon), and the rest and the old class's quantity sets are left out, which a note names with their values; sets of the model's own stay. The base quantities are made anew where the app computes them.

Arguments: `ids` (list of whole number | text), `ifc_class` (text), `predefined_type` (text | null), `object_type` (text | null), `detach` (true or false | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## define_pset_template

Define a property set of the project's own as a template in the project library.

Define a property set of the project's own for when IFC's sets have no place for a property: an IfcPropertySetTemplate named name, with its properties (each an IfcSimplePropertyTemplate: name, description, measure, the IFC measure its values are of, such as IfcLabel, IfcText, IfcBoolean, IfcInteger, IfcLengthMeasure or IfcAreaMeasure (null: IfcLabel), and values, a list of the texts it may take, or null), declared in the model's project library (IfcProjectLibrary, the one named library, made and declared to the project when missing) by an IfcRelDeclares. applicable_entity lists the classes it applies to (IfcSpace, or IfcDoor/GATE with a PredefinedType; null: IfcObject) and template_type whether it goes on occurrences and types (PSET_TYPEDRIVENOVERRIDE, the default), occurrences only (PSET_OCCURRENCEDRIVEN) or types only (PSET_TYPEDRIVENONLY). Never name it Pset_ or Qto_, which are buildingSMART's: name it country-origin-project_Name, such as SE-ACME-42_Cleaning, its properties in PascalCase without å, ä or ö. set_properties then takes the set by its name, checks each value against the template (its measure, without a unit; one of its values) and relates the set to the template by an IfcRelDefinesByTemplate. A template of the same name is changed in place: the properties given are added or changed and the others stay, and once sets are made from it a property keeps its measure and its values (more may be added). IFC4 and later.

Arguments: `name` (text), `description` (text | null), `applicable_entity` (list of text | null), `template_type` (text | null), `library` (text | null), `properties` (list of object).

Limits: `text_length` 200 characters, `template_properties` 100.

## set_attributes

Set the name, description, long name, object type or tag of objects, each its own, as a table brought back by GlobalId gives them.

Set attributes of elements, types and the spatial structure, each item its own (id, a GlobalId, id or ref), as the rows of a table brought back by GlobalId: name (Name), description (Description), long_name (LongName, which a site, building, storey, space or zone has, such as a room's name), object_type (ObjectType, the name of a user-defined type) and tag (Tag), texts of at most 255 characters. "" clears an attribute, and null or a field left out keeps it. An attribute the object does not have is refused (a space has no Tag: give it a property), and so is clearing the ObjectType of a USERDEFINED PredefinedType. A reference designation goes with set_reference_designation, which checks its form; properties go with set_properties.

Arguments: `items` (list of object).

Limits: `max_ids` 500, `attribute_length` 255 characters.

## create_assembly

Group elements of one storey into an assembly (IfcElementAssembly), such as a floor's joists and sheathing.

Make an assembly (IfcElementAssembly) whose parts are the elements given (ids: ids, GlobalIds or refs), such as a floor's joists and its sheathing, a truss or a wall with its studs. The parts must lie in one storey, be parts of no other whole, and be neither openings nor doors or windows in them. As IFC prescribes, the assembly aggregates them (IfcRelAggregates) and is contained in their storey, and they are no longer contained there themselves; their placements become relative to the assembly's, which lies at the first part's origin, so nothing moves. The assembly has no shape of its own. predefined_type is a value of IFC's IfcElementAssemblyTypeEnum (such as BEAM_GRID, TRUSS, RIGID_FRAME, BRACED_FRAME, SLAB_FIELD, GIRDER; null: NOTDEFINED); USERDEFINED needs object_type. type_name types it with the model's IfcElementAssemblyType of that name, or a new one with the predefined type, so that assemblies that are alike, such as copies of one floor assembly, share their type (not in IFC2X3). A wall that is a part no longer counts as a storey's wall in the plan's topology. Since catalogue 1.28.0 it counts again: a wall that is a part of an assembly contained in a storey (or of an assembly in such an assembly) is one of that storey's walls for the topology, the joins, IsExternal, create_spaces and create_coverings, as a wall with its ledger still encloses its rooms; the parts of other wholes, such as a dormer's walls, are not. copy_elements copies an assembly with its parts; remove_assembly dissolves it again. Answers the ref of the assembly.

Arguments: `ids` (list of whole number | text), `name` (text | null), `predefined_type` (text | null), `object_type` (text | null), `type_name` (text | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## array_elements

Repeat elements along a line as ordinary copies, such as joists at a spacing.

Make a row of count elements along a line (count: the elements in the row, the original included, 2 or more): each element given (ids: ids, GlobalIds or refs) and count - 1 copies of it, the k-th moved k times dx, dy, dz metres in its storey's plane, such as joists 0.6 m apart. The copies are made as copy_elements makes them: ordinary elements with their own GlobalIds, the same type, material and material usage, storey, classes and groups, a wall with its openings and a whole with its parts. Nothing in the model records the row (IFC has no place for it, and no property set of the app's own is written), so each copy can later be moved, changed or deleted on its own; to change the row, delete the copies and make it anew. With assembly (an IfcElementAssembly: its id, GlobalId or ref) the elements given are made its parts first, as create_assembly does, and their copies are parts of it too; copies of a part of any whole are parts of that whole. Each copy gets a ref, the first copies of all the elements given first, then the second ones, and so on.

Arguments: `ids` (list of whole number | text), `count` (whole number), `dx` (number | null), `dy` (number | null), `dz` (number | null), `assembly` (whole number | text | null).

Limits: `max_ids` 500, `max_array` 200.

## remove_assembly

Dissolve assemblies, putting their parts back in the storey.

Dissolve assemblies (ids: the IfcElementAssembly's id, GlobalId or ref): their parts are contained in the assembly's storey again, their placements made relative to the storey's where they lie, and the assembly and its IfcRelAggregates are removed; the parts keep their GlobalIds and everything else. The assembly's type stays, for purge_unused. An assembly that is itself a part of a whole, or that an opening or recess voids, is refused.

Arguments: `ids` (list of whole number | text).

Limits: `max_ids` 500.

## create_coverings

Cover rooms with a flooring or a ceiling, walls' outer faces with cladding, or slabs with insulation or a membrane (IfcCovering).

Make a covering (IfcCovering) for each space or wall given (ids: ids, GlobalIds or refs), such as a room's floor finish and ceiling, or a facade's cladding. predefined_type FLOORING or CEILING covers spaces (IfcSpace), CLADDING covers walls that create_wall made; null takes the type's when it is one of the three. type (null: none) is a covering type (IfcCoveringType, such as define_type's covering): the coverings take it, their thickness is its layers' (thickness null, or the same) and they get its layers as an IfcMaterialLayerSetUsage with the first layer at the exposed face (a flooring's top, a ceiling's underside, a cladding's outside); a type of FLOORING, CEILING or CLADDING carries the kind and must be the one asked for. Without a type thickness (metres) is required. A flooring or ceiling takes the space's own outline less the footprints of its storey's walls, so it reaches the walls' faces: a flooring lies on the space's floor, thickness up; a ceiling's underside is height metres above the floor, or with height null it hangs under the lowest slab above that covers at least half of it (the space's top without one). A cladding lies on the wall's outer face, the side away from the rooms its storey's walls enclose, or on side (left or right seen from the wall's start toward its end; needed for a wall that bounds no room or bounds rooms on both sides), from the wall's base up its height (or height metres), with holes where its openings go through (recesses stay covered) and under the roof a wall reaches by extend_walls; it runs along the face over the end faces of walls joined to it, and past the corner at the wall's end by its thickness where the face turns away, so that walls drawn one after another clad each outer corner once. The covering covers its host as IFC prescribes: in IFC4 and later it is contained in the space (IfcRelContainedInSpatialStructure) or is a part of the wall (IfcRelAggregates), since IfcRelCoversSpaces and IfcRelCoversBldgElements are deprecated there (buildingSMART's rule IFC102); in IFC2X3 it is contained in the storey and related by IfcRelCoversSpaces or IfcRelCoversBldgElements. Each gets Qto_CoveringBaseQuantities (Width, GrossArea, NetArea), and a cladding on the outer face Pset_CoveringCommon.IsExternal true. Deleting the space or the wall deletes its coverings. The covering is made once and does not follow later changes of the room or the wall; delete it and make it anew. Each space or wall given gets a ref to its covering, in the order given. Since catalogue 1.29.0 the walls drawn or moved earlier in the same change set are joined before the step reads them, so a cladding goes round their outer corners as it does on walls joined in an earlier change set, and a cladding stops where another wall stands in front of the face, such as the walls beside a wall set back in a recess, or an outer wall that turns away where the face runs on in line with an inner wall. Since catalogue 1.29.0 a cladding can also lie between two levels: base and top, metres above the wall's storey (null: the wall's base and its top, or base plus height), which must lie on the wall's body, such as a sheet metal band along the top of a basement wall; it is a covering with its quantities, IsExternal and its type's layers like any other, with holes only where openings go through it. top and height are not given together, and base and top are for CLADDING only. Since catalogue 1.29.0 predefined_type INSULATION or MEMBRANE covers slabs (IfcSlab, a roof's slabs too, as create_slab and create_roof draw them): the covering lies on the slab's top, or with side bottom under its underside, thickness metres at right angles to the slab, as large as that face less the openings through the slab (create_slab_opening's; recesses stay covered), such as insulation on a floor slab or under a roof's slab, or an underlay on a roof's slab. It is a part of the slab (IfcRelAggregates) in IFC4 and later, and in IFC2X3 contained in the storey and related by IfcRelCoversBldgElements; it gets Qto_CoveringBaseQuantities and its type's layers with the first layer at the exposed face, and no IsExternal, which the person sets. height, base and top are not for these.

Arguments: `ids` (list of whole number | text), `predefined_type` (text | null), `type` (whole number | text | null), `thickness` (number | null), `height` (number | null), `side` (text | null), `name` (text | null), `base` (number | null), `top` (number | null).

Limits: `max_ids` 500, `max_layers_thickness` 5 m, `max_depth` 200 m, `text_length` 200 characters.

## create_slab_opening

Cut an opening or a recess in a slab or a roof's slab, such as a stairwell (IfcOpeningElement).

Cut an opening through a slab, or a recess into it, such as a stairwell, a shaft or a pocket in a floor build-up (slab_id: the id, GlobalId or ref of an IfcSlab; for a roof, one of its roof slabs, not the IfcRoof). The opening is outline, its [x, y] corners in metres in the plane of the slab's storey (a roof's slab: the roof's storey), or the rectangle from at (its corner of the least x and y) width metres along x and length metres along y; give one or the other. It is seen from above: the outline is projected straight down onto the slab, and the opening's body (an IfcOpeningElement that voids the slab by an IfcRelVoidsElement, placed in the slab) is extruded at right angles to the slab's faces, so that in a sloping roof slab it goes square through the slope. With depth null it goes through the slab (PredefinedType OPENING); with depth (metres, less than the slab's thickness) it is a recess (RECESS; IFC2X3: ObjectType Recess) cut that deep from the slab's top, or with side bottom from its underside. The slab's net area loses an opening through it, and its net volume both openings and recesses (Qto_SlabBaseQuantities). The opening keeps its place in the plan when edit_element changes the slab's outline or thickness or the roof's pitch, overhang or base, and is mirrored with the slab; it moves, turns and is copied with the slab, and goes when the slab is deleted. Answers the ref of the opening.

Arguments: `slab_id` (whole number | text), `outline` (list of [x, y] | null), `at` ([x, y] | null), `width` (number | null), `length` (number | null), `depth` (number | null), `side` (text | null), `name` (text | null).

Limits: `max_outline` 500, `text_length` 200 characters.

## define_type_from_element

Make a type of an element, with its shape and material, which the element then takes (Bonsai's convert to type).

Make a type of an element that has none (id: its id, GlobalId or ref), so that more of it can be copied or placed as occurrences of one type: the type class IFC gives the element's class (such as IfcFurnitureType for an IfcFurniture, IfcBuildingElementProxyType for a proxy, IfcColumnType for a column; IfcDoorStyle and IfcWindowStyle in IFC2X3), named name (null: the element's name), with the element's PredefinedType (USERDEFINED with its ObjectType as the type's ElementType; one the type's class lacks becomes NOTDEFINED, with a note). The element's shape moves to the type: each of its representations becomes one of the type's representation maps, in the element's own coordinates, and the element, keeping its GlobalId and STEP id, maps it by an IfcMappedItem, so that it lies where it lay. The element's material moves to the type; an element whose material is a layer or profile set usage keeps its usage and its own shape, which IFC derives from them, and the type gets the layer or profile set. The type is related to the element by an IfcRelDefinesByType and carries its kind (the element's PredefinedType and ObjectType are cleared), and in IFC4 and later it is declared to the project by an IfcRelDeclares. Copies of the element (copy_elements, array_elements) are occurrences of the same type, mapping the same shape. Refused: an element that has a type already (change_type gives it another), an opening, a wall or slab drawn by create_wall or create_slab without layers (give it a layered type with define_type and edit_element's type), an element without a shape of its own, and a shape that other elements share or that maps a shape already. Answers the ref of the type.

Arguments: `id` (whole number | text), `name` (text | null).

Limits: `text_length` 200 characters.

## create_separation_line

Draw a room separation line where no wall divides two rooms (IfcVirtualElement).

Draw a room separation line on a storey (null: the lowest) from start [x, y] to end [x, y] in metres in the storey's plane, such as between a kitchen and a living room that no wall divides, or across an opening that leaves a room open: an IfcVirtualElement, IFC's imaginary boundary between spaces (PredefinedType BOUNDARY in IFC 4.3; IFC4 and IFC2X3 have none), contained in the storey, with the line as its 'Axis' and no body, material or quantities. The topology and create_spaces read it as a wall of no thickness: it closes a room the walls leave open or divides one in two, the rooms reach the line itself, and each space it bounds gets a virtual first-level space boundary (IfcRelSpaceBoundary VIRTUAL) to it. Let it meet the walls' axes at its ends, as walls meet. Draw the lines before create_spaces; a space made earlier is not divided. Answers the ref of the line.

Arguments: `storey` (text | null), `start` ([x, y]), `end` ([x, y]), `name` (text | null).

Limits: `text_length` 200 characters, `min_wall_length` 0.01 m.

## create_terrain

Make the ground of the site from a grid of heights or from triangles (IfcGeographicElement TERRAIN).

Make the site's terrain: an IfcGeographicElement TERRAIN contained in the IfcSite, its 'Body' a triangulated surface through the heights given, in metres in the project's coordinates (x and y in the plan that a building at the origin and its storeys share, z above the project's zero: a height above the sea less the height of the map conversion). grid {origin: [x, y], step, rows} is a grid of heights, such as a height model of 1 m squares: rows[0] lies at the origin's y, each next row step metres further along y, and each row's heights lie step metres apart along x from the origin's x; a null is a point the grid has no height for. Each square of four heights becomes two triangles, divided from its corner nearest the origin to the opposite one, and a triangle with a null corner is left out. Or give points [[x, y, z]] with triangles [[i, j, k]], indices into points from 0, such as a surveyor's triangulation; no triangle may stand on edge seen from above, and they may not overlap seen from above. Points no triangle uses are left out. In IFC 4.3 the surface is an IfcTriangulatedIrregularNetwork, IFC's own for a terrain, each triangle counter-clockwise seen from above and flagged 0; in IFC4 an IfcTriangulatedFaceSet that is not closed. IFC2X3 has neither the class nor the surface and is refused. At most max_terrain_points points and max_terrain_triangles triangles, such as a grid of 1 m squares 300 m by 300 m. The terrain is placed so that its coordinates are the project's wherever the site is placed. Answers the ref of the terrain, which cut_terrain cuts under a building.

Arguments: `grid` (object | null), `points` (list of [x, y] | null), `triangles` (list of list of whole number | null), `name` (text | null).

Limits: `max_terrain_points` 100000, `max_terrain_triangles` 200000, `text_length` 200 characters.

## cut_terrain

Take the ground away under a building's footprint, or lay it flat there, in a terrain (IfcGeographicElement TERRAIN).

Cut a terrain (id: create_terrain's ref, or the id or GlobalId of an IfcGeographicElement TERRAIN whose body is one triangulated surface) along an outline [[x, y]] in metres in the project's plan, such as a building's footprint, in place: it keeps its GlobalId. The triangles the outline crosses are split along it, the new points on the triangles' own planes so that the ground keeps its shape, and a triangle beside them that a new point lies on the edge of is divided at it, so that the surface stays closed. level null takes the ground inside away: in IFC 4.3 the triangles inside stay, flagged -2, the void that IFC's IfcTriangulatedIrregularNetwork gives the ground under a building, and in IFC4 they are left out. A level (metres in the project's height, as create_terrain's heights) lays the ground inside flat at that height: the points inside and on the outline are moved to it, and the triangles outside slope from the ground to it. The breaklines of a triangle that is split are not kept in its pieces. The outline may not cross itself, must cover part of the terrain and may not lie inside a single triangle; cutting all of it away is refused (delete the terrain instead). Since catalogue 1.31.0 slope or margin, given with a level, shapes the ground round it instead of letting it reach the ground at the next triangle's edge: the outline is offset outward (with rounded corners) by margin metres, or as far as a slope of slope (a gradient, rise over run, such as 0.33 for 1:3) from the level needs to meet the ground, and that offset line is cut into the surface as the outline is, so that the band between them is a part of the surface of its own. Each point in the band gets its height by its distance d from the outline: with margin, from the level at the outline in a straight line to the ground's height at the band's outer edge; with slope, the level plus or minus slope times d, up where the ground is higher and down where it is lower, until it meets the ground, where it keeps the ground's height. The surface stays closed, no triangle overlaps another seen from above, and the terrain keeps its GlobalId; between the points the band is as fine as its triangles, so the line where a slope meets the ground runs straight across a triangle. Give slope or margin, not both, and only with a level. Since catalogue 1.31.0 too, within (a closed outline [[x, y]] in metres, such as the plot's boundary) ends the band at it: its line is cut into the surface where the band reaches it, and the ground on it and beyond it stays as it is; and keep (a list of closed outlines, such as the footprints of pads that earlier cuts laid flat) leaves the ground inside them and on them as it is. Both need slope or margin. A cut never leaves a triangle thinner seen from above than create_terrain takes: a new point within 0.1 mm of one the surface has is that point, and a sliver that remains is flipped away or, on the border, taken out.

Arguments: `id` (whole number | text), `outline` (list of [x, y]), `level` (number | null), `slope` (number | null), `margin` (number | null), `within` (list of [x, y] | null), `keep` (list of list of [x, y] | null).

Limits: `max_outline` 500, `max_terrain_slope` 10 ratio, `max_depth` 200 m, `max_keep` 100.

## create_building

Add another building on the site, with its own place and storeys (IfcBuilding).

Add a building of its own on the site, such as a second house, a garage or one of several housing types laid out on a plot: an IfcBuilding aggregated in the IfcSite (made when the model has none), placed with its origin at at [x, y] (null: [0, 0]) and elevation metres (null: 0) in the project's coordinates, its x axis turned rotation degrees counter-clockwise (null: 0) from the project's. Give it storeys with create_storeys_and_grid's building; each storey's plane is then the building's, so that walls, slabs and everything else drawn on them in that plane lie where the building stands, turned with it. name is required and unique among the model's buildings, without a slash, since a storey of a building is named building/storey (such as "House B/Plan 1") where storeys of two buildings have the same name; long_name and description (optional) are the building's LongName and Description. In IFC4 and IFC2X3 the building gets ElevationOfRefHeight from the site's elevation that set_site gave. Answers the ref of the building.

Arguments: `name` (text), `long_name` (text | null), `description` (text | null), `at` ([x, y] | null), `elevation` (number | null), `rotation` (number | null).

Limits: `text_length` 200 characters.

## create_existing_building

Add a building that stands already, such as a neighbour's house, as a simple volume with its status (IfcBuildingElementProxy).

Add a building that stands already, such as a neighbour's house or a shed that is to be demolished, as a simple volume from its footprint and its height, as a map gives them: an IfcBuildingElementProxy whose body is outline [[x, y]] (metres in the project's plan, at least three corners, not crossing itself) extruded from base to its top. base (null: the lowest height of the site's terrain at the outline's corners, else 0) and top are metres in the project's height, as create_terrain's heights; give height (metres above base) or top, one of them; it is 0.1 to max_depth metres high. status (null: EXISTING) is NEW, EXISTING, DEMOLISH or TEMPORARY, written in Pset_BuildingElementProxyCommon.Status, the proxy's common set (IFC2X3's has no Status, which a note says); the proxy gets Qto_BuildingElementProxyQuantities NetVolume and NetSurfaceArea. With building true or null it is contained in an IfcBuilding of its own named name, aggregated in the IfcSite and placed at the footprint, so that the building is found by its name; name is then unique among the model's buildings and has no slash. With building false it is contained in the IfcSite itself. Deleting the volume deletes its building too when nothing else is in it. Answers the ref of the volume. Since catalogue 1.31.0 roof {shape, eaves, ridge_along} gives the volume a roof as a map gives its eaves and ridge: shape gable (null) or hip, eaves the project's height of the eaves (at least 0.1 m above base and below the top), the top being the ridge; the walls stand to the eaves and the roof's faces rise from them to the ridge, which runs along the longer side of the footprint's smallest rotated rectangle (ridge_along long or null) or along its shorter side (short; a gable roof only). A hip roof has the same pitch on all four sides, so its ridge is shorter than the rectangle by the rectangle's width. The body is the outline extruded from base to top and clipped by the roof's faces (an IfcBooleanClippingResult with an IfcHalfSpaceSolid per face, the representation Clipping), and the quantities count the roof. A gable or hip roof needs a footprint that is (nearly) its rectangle, leaving at most 1 % of it out; any other shape is refused, to be given as a mesh. shape flat is the volume without a roof, as before, with eaves and ridge_along null. Since catalogue 1.31.0 mesh {points [[x, y, z]], triangles [[i, j, k]]} gives the volume itself instead of outline, base, height, top and roof, which are then null, such as a building of a 3D city model, in metres in the project's coordinates: points within a micrometre of each other are one, every triangle needs an area, and the triangles must close the volume, every edge belonging to exactly two of them (an open set is refused; one that crosses itself is not looked for). They are turned so that they all face outward. The body is an IfcTriangulatedFaceSet with Closed true (Tessellation), in IFC2X3 an IfcFacetedBrep (Brep); the volume is placed at the lowest corner of the points' box, and its quantities are the mesh's volume and area. At most max_mesh_points points and max_mesh_triangles triangles. Since catalogue 1.31.0 building may also name a building the model has, by its name, GlobalId, id or a ref of create_building, to add this volume to it, such as a lower wing beside a neighbour's house: the volume is contained in that building and placed relative to it, and its name need not be unique.

Arguments: `name` (text), `outline` (list of [x, y] | null), `base` (number | null), `height` (number | null), `top` (number | null), `status` (text | null), `building` (true or false | text | whole number | null), `roof` (object | null), `mesh` (object | null).

Limits: `text_length` 200 characters, `max_outline` 500, `max_depth` 200 m, `max_mesh_points` 20000, `max_mesh_triangles` 40000.

## create_property_line

Draw the plot's boundary or a setback line on the site (IfcAnnotation SURVEY).

Draw a line of the plot on the site, as the cadastral map or the detailed plan gives it: kind boundary (null) is the property boundary, kind setback a line buildings keep behind, such as a building line or the edge of land that may not be built on. outline [[x, y]] is a closed line, such as the boundary round the plot, and points [[x, y]] an open one, such as a setback along one side; give one of them, in metres in the project's plan. It is an IfcAnnotation contained in the IfcSite, placed in the project's coordinates, with ObjectType PROPERTYLINE or SETBACK by kind and, in IFC 4.3, PredefinedType SURVEY (annotation of survey lines and areas); IFC4 and IFC2X3 have no PredefinedType there. Its shape is an 'Annotation' representation of type Curve2D, a polyline in the 'Annotation' sub-context (PLAN_VIEW) of the Plan context, which is made when the model has none, with the model context's map conversion. The IfcSite itself gets no shape, which buildingSMART's rule SPS008 forbids it. land_id (optional), the property's designation in the land register, is written in the site's Pset_LandRegistration.LandID (IFC4 and later; IFC2X3 has no such set, which a note says). name null: Property boundary or Setback line. Answers the ref of the line.

Arguments: `outline` (list of [x, y] | null), `points` (list of [x, y] | null), `kind` (text | null), `name` (text | null), `land_id` (text | null).

Limits: `text_length` 200 characters, `max_outline` 500.

## copy_building

Copy a building with its storeys and everything in them to another place on the site, mirrored if asked (IfcBuilding).

Copy a building (id: its name, GlobalId, id or a ref of create_building), such as one housing type laid out again on a plot: a new IfcBuilding named name (required, unique among the model's buildings, without a slash), aggregated in the IfcSite and placed as create_building places one, its origin at at [x, y] (null: [0, 0]) and elevation metres (null: 0) in the project's coordinates and its x axis turned rotation degrees counter-clockwise (null: 0), with the original's other attributes, property sets and classes. Each storey of the original gets a copy of the same name, attributes and property sets, placed in the new building as the original stands in its own, so that the copy stands at at and elevation, turned by rotation. Everything contained in the storeys or in the building itself is copied into the copies, with new GlobalIds: walls with their openings, doors and windows, slabs with their openings, roofs and other wholes with their parts (a dormer's too), assemblies with their parts, coverings, columns, stairs, railings and the rest, and the spaces aggregated in the storeys with what they contain; each copy has its original's place relative to the copy of what its original is placed in. Types are shared, not copied (the copies are occurrences of the same types), and so are materials (a material set an element has of its own too), classes and groups; property sets and quantities are copied; owner histories are the change set's. Walls are joined anew and spaces bounded anew; a connection between two copied elements (IfcRelConnectsElements, and IfcRelConnectsPathElements between elements other than walls, such as joined footings) is made between their copies. mirror true makes every copy the exact mirror image of its original in the vertical plane through the new building's local y axis (its x turned to -x): each is placed in the mirror image of its original's frame and its shape is mirrored item by item in its own coordinates (points, profiles, extrusions, clippings, face sets and breps), so that walls with their joins and openings, slabs, roofs, columns, beams, footings, coverings, spaces and the parts of assemblies lie where their mirror images lie. A wall runs from the mirror image of its end to that of its start, keeping create_wall's form with its layers on the mirrored side, and its connections at start and end are swapped. A door or window maps its type's shape through a mirroring transformation operator (IfcCartesianTransformationOperator3D with its x axis negated), and one with a shape of its own has that shape mirrored, so that a door that opened to the left opens to the right; an occurrence that states its hand states the other one, and a type that states one stays shared as it is, which a note says. A shape with an item of another form (such as an L profile) is mapped mirrored as a whole through such an operator, with a note. Grids, and spatial elements in the building other than storeys, are not copied (a note). A building with nothing in it is refused. Answers the ref of the new building, and a note lists each original's GlobalId with its copy's. Since catalogue 1.32.0 a mirrored door or window whose type states its hand takes a type of the other hand instead, as mirror_elements gives one, and maps its shape as it mapped its type's; the original type stays the original building's. Since catalogue 1.33.0 drawings (create_drawing) and their labels in the building are not copied, which a note says, and no copy joins a drawing of its original's.

Arguments: `id` (whole number | text), `name` (text), `at` ([x, y] | null), `elevation` (number | null), `rotation` (number | null), `mirror` (true or false | null).

Limits: `text_length` 200 characters, `max_depth` 200 m.

## remove_psets

Take property sets of given names off objects and types, such as a program's own set once its content is written IFC's way.

Take the property sets (or quantity sets) named in psets off the objects and types of ids (elements, types, the spatial structure), or with ids null off every object and type that has one, such as a modelling program's own set (BBIM_Array, EPset_Status) once what it held is written the standard's way. A set that no other object or type has is removed with its properties and its relationships; one that others share stays theirs. A standard set of buildingSMART (a name that begins with Pset_ or Qto_) is taken only off the objects named in ids, never off the whole model at once. A name no object has is no error as long as one of them is found; none found is refused. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. A note gives the counts.

Arguments: `ids` (list of whole number | text | null), `psets` (list of text), `confirm` (true or false | null).

Limits: `max_ids` 500, `max_psets` 50, `text_length` 200 characters.

## tidy_owner_history

Merge alike owner histories, applications, people and organisations, and anonymise the people if asked.

Make the model's owner histories and what they name one of each: IfcOwnerHistory, IfcApplication, IfcPersonAndOrganization, IfcPerson, IfcOrganization, IfcActorRole and IfcAddress instances alike in every attribute become one, as a program that writes a new owner history for every change leaves thousands of the same. Applications of the same identifier and version, or of the same full name and version, are one application, as IFC's rules UR1 and UR2 of IfcApplication make them; an application that shares its identifier with another but has another version is identified with its version too (such as Bonsai 0.8.1). An owner history is kept for every change, its user, application, dates and action, since they record who changed what and when; only alike ones merge, and no object loses its owner history. anonymise true (null: false) makes every person the neutral user the core writes itself: Identification user, FamilyName User, no other names or titles, as IfcPerson's rule IdentifiablePerson takes it, and removes the people's addresses (telephone, e-mail and post); organisations stay as they are, and the people then merge into one. What of these nothing refers to any more is removed. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. A note gives the counts.

Arguments: `anonymise` (true or false | null), `confirm` (true or false | null).

## tidy_relations

Take the parts of an element out of a spatial container of their own, as IFC keeps a part in its whole alone.

Make the model's spatial relationships as IFC prescribes them: a part of an element (aggregated by an IfcRelAggregates whose whole is an element, such as an assembly's member, a stair's flight or a roof's slab) is in its storey through its whole alone, so it is taken out of a spatial container of its own (IfcRelContainedInSpatialStructure, removed when it contains nothing else). A whole that is in no spatial structure and is no part itself is contained where its first such part was. A reference to a spatial structure (IfcRelReferencedInSpatialStructure) stays. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. The parts are listed as changed, and a note gives the count.

Arguments: `confirm` (true or false | null).

## create_drawing

Store a plan, section or elevation in the model as IFC holds a drawing: its camera, view volume, scale, labels and sheet.

A drawing as IFC provides for one, as Bonsai stores it but without a property set of its own: an IfcAnnotation named name (unique among the model's drawings, without a slash) with ObjectType DRAWING (and PredefinedType USERDEFINED in IFC 4.3), placed at the camera: camera.location [x, y, z] in metres, camera.axis the direction it looks in and camera.ref_direction the drawing's right (made square to the axis), so that the annotation's local x is the drawing's right, its y the drawing's up and its z points back toward the viewer, as a camera of OpenGL or Blender looks along its -z. Its 'Box' representation is the view volume, an IfcBoundingBox volume.width by volume.height across the view, centred on the camera, from volume.near to volume.far metres in front of it: the face at near is the cut plane, the face at far the depth seen. It lies in the Annotation sub-context of the model context whose TargetView is target_view (PLAN_VIEW, SECTION_VIEW, ELEVATION_VIEW or REFLECTED_PLAN_VIEW) and whose TargetScale is 1/target_scale (target_scale 100 for 1:100), one sub-context for each view and scale, shared by every drawing of them. storey (a name, building/storey or a GlobalId) puts the drawing in that storey, its camera and labels in the storey's coordinates (x and y in its plane, z up from it); null puts it in the IfcSite, in the project's coordinates. An IfcGroup of ObjectType DRAWING and the drawing's name groups the drawing with its labels by an IfcRelAssignsToGroup, and with members, the elements (ids or refs) the drawing shows, only when that selection differs from what lies in its volume; null when it shows what lies there. Each label is an IfcAnnotation of ObjectType TEXT with an IfcTextLiteralWithExtent (its text, extent [width, height] in metres, centred at position [x, y, z] in the drawing's plane) in the same sub-context, assigned to the element it names (element, optional) by an IfcRelAssignsToProduct. The drawing as a document is an IfcDocumentInformation (Scope DRAWING, Identification identification, null: the name) that an IfcDocumentReference refers to, associated with the drawing by an IfcRelAssociatesDocument. sheet puts it on a sheet, an IfcDocumentInformation of Scope SHEET found by its identification or made, with its name, revision and status (IfcDocumentStatusEnum; null keeps what it has), which relates the documents of the drawings on it by an IfcDocumentInformationRelationship. IFC2X3 is refused: upgrade the model first. Answers the ref of the drawing; the group, the labels and the relationships are listed as created with their GlobalIds.

Arguments: `name` (text | null), `identification` (text | null), `target_view` (text | null), `target_scale` (number | null), `camera` (object | null), `volume` (object | null), `storey` (text | null), `members` (list of whole number | text | null), `labels` (list of object | null), `sheet` (object | null).

Limits: `max_drawing_scale` 100000 ratio, `max_drawing_extent` 10000 m, `max_labels` 500, `max_ids` 500, `text_length` 200 characters.

## update_drawing

Change a drawing in place, keeping its GlobalIds: its name, view, scale, camera, volume, storey, members, labels or sheet.

Change a drawing that create_drawing made (id: the GlobalId, id or ref of its IfcAnnotation or its IfcGroup, or its name) in place, keeping the GlobalIds of its annotation, group, labels and relationships. Each field is as create_drawing takes it; a field left out or null keeps its value, where the drawing is in the model too: a storey alone moves the drawing and its labels into that storey where they stand. A new target_view or target_scale moves its volume and labels into that sub-context, and the one it leaves goes when nothing else uses it. name renames the annotation, the group and the document; identification the document. labels replace its labels in order, the first given changing its first label (a label beyond them is removed, one more is made); [] removes them all. members replace the elements grouped with it; [] leaves none, so that it shows what lies in its volume. sheet moves its document onto that sheet and off the one it was on, which goes when it holds no drawing and nothing else refers to it. Give at least one field besides id.

Arguments: `id` (whole number | text | null), `name` (text | null), `identification` (text | null), `target_view` (text | null), `target_scale` (number | null), `camera` (object | null), `volume` (object | null), `storey` (text | null), `members` (list of whole number | text | null), `labels` (list of object | null), `sheet` (object | null).

Limits: `max_drawing_scale` 100000 ratio, `max_drawing_extent` 10000 m, `max_labels` 500, `max_ids` 500, `text_length` 200 characters.

## remove_drawing

Remove a drawing with its labels, group, documents and place on a sheet; the elements it shows stay.

Remove a drawing (id: the GlobalId, id or ref of its IfcAnnotation or its IfcGroup, or its name) with what is its own: its labels and their relationships, its group and the group's relationship, its document (IfcDocumentInformation, IfcDocumentReference and IfcRelAssociatesDocument), its place on a sheet (a sheet left without drawings goes unless something else refers to it) and its sub-context when nothing else uses it. The elements it shows or labels stay. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. The drawing, its labels and its group are listed as deleted.

Arguments: `id` (whole number | text), `confirm` (true or false | null).

## set_material_style

Give a material how a drawing draws it where it is cut: its outline, its hatching and its fill (IfcMaterialDefinitionRepresentation).

How every material of the name (material) is drawn where a drawing cuts it, kept in the model: an IfcMaterialDefinitionRepresentation of the material whose IfcStyledRepresentation ('Style', 'Material') holds one IfcStyledItem with an IfcCurveStyle for the cut's outline (curve: colour #rrggbb and width in millimetres on the sheet) and an IfcFillAreaStyle for its area: hatching, up to four sets of parallel lines (IfcFillAreaStyleHatching: angle degrees counter-clockwise from the drawing's x axis, spacing between the lines and width in millimetres on the sheet, colour), and fill, a colour behind them. The styles are of draughting (ModelOrDraughting false): their widths and spacings stay the same on the sheet at every scale. With target_view null the style is the material's in every view (the model context); with target_view, and target_scale for one scale, it is the material's in that view's Annotation sub-context, which create_drawing's drawings of that view and scale share, so a material can be drawn otherwise at 1:50 than at 1:100. It replaces the material's style in the same context; remove true takes that style off (curve, hatching and fill null). Give curve, hatching or fill, or remove true. IFC2X3 is refused.

Arguments: `material` (text | null), `target_view` (text | null), `target_scale` (number | null), `curve` (object | null), `hatching` (list of object | null), `fill` (text | null), `remove` (true or false | null).

Limits: `max_drawing_scale` 100000 ratio, `text_length` 200 characters.

## set_status

Mark elements as new, existing, to be demolished or temporary, in each one's common property set.

The status of elements (ids or refs) in a renovation or a rebuilding: status is IFC's PEnum_ElementStatus, NEW (to be built), EXISTING (stands and stays), DEMOLISH (stands and is taken down), TEMPORARY (stands for a while, such as a site hut), OTHER, NOTKNOWN or UNSET. It is written as Status in each element's own common property set, whichever its class has, so walls, doors, windows, slabs, roofs, stairs, railings, coverings and proxies are marked in one step: from the element's class up through its superclasses, the first Pset_<Class>Common, else Pset_<Class>TypeCommon (distribution elements and furniture), whose template has Status, such as Pset_WallCommon, Pset_DoorCommon or Pset_BuildingElementProxyCommon. It is set_properties with the set found for each element: the element's own set is written, never its type's, and it stays over a create step's status. A type (which stands for elements of every status), an element whose class has no such set (a space, a storey, an annotation) and an IFC2X3 model, whose common sets have no Status, are refused. The doors and windows of a wall are not marked with it: give them too. A drawing of a phase shows elements by their status (phase_facts).

Arguments: `ids` (list of whole number | text), `status` (text).

Limits: `max_ids` 500.

## create_phase

Create a phase of the work, such as the demolition before a rebuilding, as a task of the project's work schedule.

A phase of the work (B3: what is built, kept and taken down, and when), as IFC4 and later hold one: an IfcTask named name (such as Demolition or Stage 1), with identification (such as E1) and description, or null; predefined_type is its IfcTaskTypeEnum, such as DEMOLITION, DISMANTLE, REMOVAL, CONSTRUCTION, INSTALLATION or RENOVATION (NOTDEFINED for none; IFC4 lacks ADJUSTMENT, CALIBRATION, EMERGENCY, INSPECTION, SAFETY, SHUTDOWN, STARTUP, TESTING and TROUBLESHOOTING). start and finish are its scheduled days as YYYY-MM-DD, or null, written as an IfcTaskTime (ScheduleStart at the start of the first day, ScheduleFinish at the end of the last, ScheduleDuration the days between them). schedule names the IfcWorkSchedule it belongs to as a root task (by an IfcRelAssignsToControl); null is the model's one schedule, or a new one named Phases when it has none, and a schedule of a name the model lacks is made: PredefinedType PLANNED, declared to the IfcProject by an IfcRelDeclares, its StartTime and FinishTime spanning its phases. sequence_after names the phase it follows (its GlobalId, id, ref or name), by an IfcRelSequence FINISH_START, or null. The ref is the phase. A schedule takes one phase of a name. Give elements to the phase with assign_phase and their status with set_status. IFC2X3 is refused.

Arguments: `name` (text), `identification` (text | null), `description` (text | null), `schedule` (text | null), `predefined_type` (text), `start` (text | null), `finish` (text | null), `sequence_after` (whole number | text | null).

Limits: `text_length` 200 characters.

## assign_phase

Give elements to a phase, the one that builds or takes them down, or take them out of it.

Give elements (ids or refs: walls, doors, slabs, proxies, spaces and other products) to a phase (phase: its GlobalId, id, ref or name, as create_phase made it or another program wrote it): the phase's IfcTask operates on them by an IfcRelAssignsToProcess, one for each phase, as IFC relates the objects a process operates on. An element may be in more than one phase, such as one built in one phase and taken down in a later one. With remove true the elements leave the phase, and an assignment left without elements goes. Types, processes, controls and drawings are refused. What the phase does with an element is its status (set_status): DEMOLISH in a demolition, NEW in a construction. IFC2X3 is refused.

Arguments: `ids` (list of whole number | text), `phase` (whole number | text), `remove` (true or false | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## remove_phase

Remove a phase with its dates, its sequences and its assignments; the elements stay.

Remove a phase (id: the GlobalId, id or ref of its IfcTask, or its name) with what is its own: its IfcTaskTime, the IfcRelSequence relationships to the phases before and after it, its place in its schedule (IfcRelAssignsToControl), its assignment of elements (IfcRelAssignsToProcess) and the tasks nested in it (IfcRelNests), as another program may have made them. The elements stay, with their status. A schedule left without phases goes too, when nothing but its declaration refers to it. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. The phase is listed as deleted. IFC2X3 is refused.

Arguments: `id` (whole number | text), `confirm` (true or false | null).

Limits: `text_length` 200 characters.

## manage_changeset

The change set itself. List the open change set's steps, remove the last one, or clear it.

Arguments: `action` (text).
