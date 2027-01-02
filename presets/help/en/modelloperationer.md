# The modelling operations

These are the operations that the AI panel, `dm_changeset` in Analyse and the modelling tools in Draw put in a change
set (see [Modelling](modellera.md) and [Analyse](analysera.md)). They come from the catalogue of
[ifc-model-ops](https://github.com/marwiss/IFC-Model-Ops), catalogue 1.146.0 in the form `dataspatium-tools/1`, and this page is written from it.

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
| [`split_space`](#splitspace) | Give each room its own space when a wall divides a space. | creates | one per item listed |
| [`join_spaces`](#joinspaces) | Make rooms one space when the wall between them is gone. | changes | – |
| [`fit_spaces`](#fitspaces) | Fit rooms to the walls round them as they stand now. | changes | – |
| [`set_properties`](#setproperties) | Set properties of one property or quantity set on elements, types, materials or profiles. | changes | – |
| [`set_classification`](#setclassification) | Classify elements with a class of a named classification system. | changes | – |
| [`remove_classification`](#removeclassification) | Take a class of a named classification system off elements or types. | changes | – |
| [`assign`](#assign) | Move elements to a storey, give them a material, or both. | changes | – |
| [`set_material`](#setmaterial) | Give a material of the model its category, its density or the library resource it stands for. | changes | – |
| [`edit_element`](#editelement) | Change a wall, slab, room's height, opening, door, window, roof, stair, terrain, column, beam, plate or footing in place, keeping its GlobalId. | changes | – |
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
| [`edit_fill_type`](#editfilltype) | Change a door or window type's lining and panels, and a door's transom, threshold, casings and the gap under its leaf. | changes | – |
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
| [`create_assembly`](#createassembly) | Group elements, or parts of a whole, into an assembly (IfcElementAssembly), such as a floor's joists and sheathing. | creates | one |
| [`array_elements`](#arrayelements) | Repeat elements along a line as ordinary copies, such as joists at a spacing. | creates | one per item listed |
| [`remove_assembly`](#removeassembly) | Dissolve assemblies, putting their parts back in the storey. | changes | – |
| [`create_coverings`](#createcoverings) | Cover rooms with a flooring or a ceiling, walls' outer faces with cladding, slabs with insulation or a membrane, or pipes and ducts with insulation (IfcCovering). | creates | one per item listed |
| [`create_slab_opening`](#createslabopening) | Cut an opening or a recess in a slab or a roof's slab, such as a stairwell (IfcOpeningElement). | creates | one |
| [`define_type_from_element`](#definetypefromelement) | Make a type of an element, with its shape and material, which the element then takes (Bonsai's convert to type). | creates | one |
| [`update_type_from_element`](#updatetypefromelement) | Make a type as one of its occurrences is now, or give a type that has no form yet an element's. | changes | – |
| [`create_separation_line`](#createseparationline) | Draw a room separation line where no wall divides two rooms (IfcVirtualElement). | creates | one |
| [`create_terrain`](#createterrain) | Make the ground of the site from a grid of heights or from triangles (IfcGeographicElement TERRAIN). | creates | one |
| [`cut_terrain`](#cutterrain) | Take the ground away under a building's footprint, or lay it flat there, in a terrain (IfcGeographicElement TERRAIN). | changes | – |
| [`grade_terrain`](#gradeterrain) | Form a terrain (IfcGeographicElement TERRAIN) under and beside a road along a line. | changes | – |
| [`create_building`](#createbuilding) | Add another building on the site, with its own place and storeys (IfcBuilding). | creates | one |
| [`create_existing_building`](#createexistingbuilding) | Add a building that stands already, such as a neighbour's house, as a simple volume with its status (IfcBuildingElementProxy). | creates | one |
| [`create_property_line`](#createpropertyline) | Draw the plot's boundary, a setback line or an easement on the site (IfcAnnotation SURVEY). | creates | one |
| [`copy_building`](#copybuilding) | Copy a building with its storeys and everything in them to another place on the site, mirrored if asked (IfcBuilding). | creates | one |
| [`remove_properties`](#removeproperties) | Take properties or quantities of given names out of one set of objects, types, materials or profiles. | deletes | – |
| [`set_quantities`](#setquantities) | Write quantities of a method of measurement of the person's own in a quantity set of its own on objects. | changes | – |
| [`remove_psets`](#removepsets) | Take property sets of given names off objects, types, materials or profiles, such as a program's own set once its content is written IFC's way. | deletes | – |
| [`compute_quantities`](#computequantities) | Measure base quantities on the geometry of elements, or of the whole model, and write them in their Qto_ sets. | changes | – |
| [`tidy_owner_history`](#tidyownerhistory) | Merge alike owner histories, applications, people and organisations, and anonymise the people if asked. | changes | – |
| [`tidy_relations`](#tidyrelations) | Take the parts of an element out of a spatial container of their own, as IFC keeps a part in its whole alone. | changes | – |
| [`create_drawing`](#createdrawing) | Store a plan, section or elevation in the model as IFC holds a drawing: its camera, view volume, scale, labels, grid axes, signs and sheet. | creates | one |
| [`update_drawing`](#updatedrawing) | Change a drawing in place, keeping its GlobalIds: its name, view, scale, camera, volume, storey, members, labels, grid axes, signs or sheet. | changes | – |
| [`set_revisions`](#setrevisions) | Write the revisions of a sheet's or a drawing's document in the model, the earlier ones too. | changes | – |
| [`remove_drawing`](#removedrawing) | Remove a drawing with its labels, group, documents and place on a sheet; the elements it shows stay. | deletes | – |
| [`set_material_style`](#setmaterialstyle) | Give a material how a drawing draws it where it is cut: its outline, its hatching and its fill (IfcMaterialDefinitionRepresentation). | changes | – |
| [`set_status`](#setstatus) | Mark elements as new, existing, to be demolished or temporary, in each one's common property set. | changes | – |
| [`create_phase`](#createphase) | Create a phase of the work, such as the demolition before a rebuilding, as a task of the project's work schedule. | creates | one |
| [`assign_phase`](#assignphase) | Give elements to a phase, the one that builds or takes them down, or take them out of it. | changes | – |
| [`remove_phase`](#removephase) | Remove a phase with its dates, its sequences and its assignments; the elements stay. | deletes | – |
| [`edit_type`](#edittype) | Change a type's layers, or a column, beam or footing type's profile and material, its name or predefined type in place, and its elements with it. | changes | – |
| [`create_site`](#createsite) | Add another site to the project, with its own place (IfcSite). | creates | one |
| [`create_grid`](#creategrid) | Add a grid of its own to a site, a building or a storey, rectangular, radial or axis by axis (IfcGrid). | creates | one |
| [`edit_grid`](#editgrid) | Move, rename, add or remove a grid's axes. | changes | – |
| [`create_dimension`](#createdimension) | Write a measurement into the model as a dimension that other programs draw (IfcAnnotation DIMENSION). | creates | one |
| [`create_spatial`](#createspatial) | Add a site, building, storey, space, zone or facility under the project or a spatial element, where IFC allows it. | creates | one |
| [`set_entity_attributes`](#setentityattributes) | Set explicit attributes of any instance, rooted or not, to values its schema allows, as the file's records hold them. | changes | – |
| [`add_to_assembly`](#addtoassembly) | Make existing elements parts of an existing assembly, roof, stair or other whole on its storey. | changes | – |
| [`create_group`](#creategroup) | Make a group, system, zone, distribution system or circuit, or built system, with or without members, where IFC allows it. | creates | one |
| [`create_port`](#createport) | Add a distribution port (an inlet or outlet) to a pipe, duct, cable, terminal or other distribution element. | creates | one |
| [`connect_ports`](#connectports) | Connect two ports of two elements, from the source to the sink, or take their connection away. | changes | – |
| [`normalize_georeference`](#normalizegeoreference) | Move the site's turn and offset into the map conversion, so the building lies square in the project and stays put on the map. | changes the project | – |
| [`attach_fill`](#attachfill) | Put doors, windows and openings that lie loose into the wall, slab or roof they stand in. | changes | – |
| [`rebase_coordinates`](#rebasecoordinates) | Move the model's coordinates near the project's origin, the offset kept in the map conversion. | changes the project | – |
| [`merge_storeys`](#mergestoreys) | Merge storeys that are one into one of them, everything kept where it stands. | changes | – |
| [`edit_storey`](#editstorey) | Change a storey's name, description, long name or elevation in place. | changes | – |
| [`adopt_guids`](#adoptguids) | Give elements back the GlobalIds they had in an earlier version of the model. | changes | – |
| [`renew_guids`](#renewguids) | Give new GlobalIds to objects that share one, or whose GlobalId is not one. | changes | – |
| [`remove_representation`](#removerepresentation) | Take a shape off elements whose parts have it already, so nothing is drawn and counted twice. | changes | – |
| [`rebuild_as_extrusion`](#rebuildasextrusion) | Make shapes of facets that are prisms into extrusions, which can then be edited. | changes | – |
| [`merge_stacked`](#mergestacked) | Merge walls or columns that a program split by storey into one from foot to top. | changes | – |
| [`repair_geometry`](#repairgeometry) | Take away repeated points, empty faces and empty shapes that change nothing of the look. | changes | – |
| [`set_group_parent`](#setgroupparent) | Put a group, zone or system that exists into another, or take it out. | changes | – |
| [`set_asset`](#setasset) | Give an asset or an inventory its identification, owner, user, values and date. | changes | – |
| [`nest_elements`](#nestelements) | Attach components to an element (IfcRelNests), such as a tap to a basin, or take them out again. | changes | – |
| [`move_spatial`](#movespatial) | Move a site, building, storey, space or other spatial element to another parent. | changes | – |
| [`join_walls`](#joinwalls) | Join walls with a mitre, a butt or a tee, extending or trimming them to where they meet. | changes | – |
| [`clip_elements`](#clipelements) | Clip elements by another one: take away what lies inside it, or keep what lies below or above a slab or a roof. | changes | – |
| [`create_work_schedule`](#createworkschedule) | Create a work schedule, which the tasks of the work belong to. | creates | one |
| [`create_task`](#createtask) | Create a task or a milestone of a work schedule, also as a part of another task. | creates | one |
| [`set_task_time`](#settasktime) | Set a task's scheduled and actual days, its duration and how much of it is done. | changes | – |
| [`link_tasks`](#linktasks) | Set the order of two tasks, its kind and its lag, or take it away. | changes | – |
| [`move_task`](#movetask) | Move a task, with what is nested in it, to another place in its plan. | changes | – |
| [`create_cost_schedule`](#createcostschedule) | Create a cost schedule, such as an estimate or a bill of quantities, which the cost items belong to. | creates | one |
| [`create_cost_item`](#createcostitem) | Create a cost item with its unit prices and quantities, in a cost schedule or under another item. | creates | one |
| [`assign_cost`](#assigncost) | Give a cost item the elements it covers, and their quantities, or take them away. | changes | – |
| [`set_units`](#setunits) | Set the project's units, with every number recalculated or the units alone, and its currency. | changes the project | – |
| [`create_context`](#createcontext) | Create a representation context or a sub-context, such as a plan's or a footprint's. | creates | one |
| [`set_true_north`](#settruenorth) | Set the way to true north, or take it off. | changes the project | – |
| [`assign_actor`](#assignactor) | Name the organisation that answers for elements, in a role, or take them from it. | changes | – |
| [`create_elements`](#createelements) | Make many walls, openings, columns, slabs or the like in one step. | creates | one per item listed |
| [`create_geographic_element`](#creategeographicelement) | Make a road, water, a tree or another thing of the landscape on the site (IfcGeographicElement). | creates | one |
| [`edit_curtain_wall`](#editcurtainwall) | Change a curtain wall's grid: move, add and remove its lines, and give its panels other types or classes. | changes | – |
| [`edit_cost_item`](#editcostitem) | Change a cost item in place: its place, name, texts, unit prices and own quantities. | changes | – |
| [`remove_cost_item`](#removecostitem) | Remove a cost item, with the items nested in it or not. | deletes | – |
| [`create_work_calendar`](#createworkcalendar) | Create a work calendar: when work goes on, and the days off. | creates | one |
| [`edit_work_calendar`](#editworkcalendar) | Change a work calendar in place. | changes | – |
| [`assign_work_calendar`](#assignworkcalendar) | Give a work calendar to work schedules, tasks or resources. | changes | – |
| [`move_opening`](#moveopening) | Move an opening with its door or window to another wall. | changes | – |
| [`flip_fill`](#flipfill) | Flip doors and windows: which face they open toward, or at which jamb their hinges are. | changes | – |
| [`swap_fill`](#swapfill) | Make a door a window or a window a door in its opening, or give it another type. | changes | – |
| [`update_coverings`](#updatecoverings) | Fit floorings and ceilings to their rooms again, claddings to their walls, insulation and membranes to their slabs, and insulation to its pipes and ducts. | changes | – |
| [`set_constituents`](#setconstituents) | Make or change a set of material constituents: what each part of an element is made of. | changes | – |
| [`set_clearance`](#setclearance) | Say how much free space an element needs for its use and care, such as in front of a boiler or a fan. | changes | – |
| [`set_shape_aspect`](#setshapeaspect) | Name the parts of an element's or a type's shape, such as the framing and the glazing. | changes | – |
| [`set_surface_texture`](#setsurfacetexture) | Lay a picture on a terrain or another triangulated surface, such as an orthophoto, by its file name. | changes | – |
| [`create_plan_symbols`](#createplansymbols) | Give doors and windows the symbols other programs draw them with in a plan, such as a door's leaf and swing. | changes | – |
| [`edit_array`](#editarray) | Change the count or the distances of a row or a grid of like elements that an assembly or a group holds. | changes | – |
| [`assign_layer`](#assignlayer) | Put elements on a presentation layer, or take them off their layers. | changes | – |
| [`edit_layer`](#editlayer) | Rename a presentation layer, or change its description or identifier. | changes | – |
| [`remove_layer`](#removelayer) | Take a presentation layer away; what lies on it stays. | changes | – |
| [`set_face_style`](#setfacestyle) | Colour single faces of a tessellated body or a faceted brep. | changes | – |
| [`split_segment`](#splitsegment) | Cut a pipe, duct or cable segment in two. | creates | one |
| [`create_fitting`](#createfitting) | A bend, a transition, a tee, a cross or a cap for pipe, duct or cable segments. | creates | one |
| [`insert_in_segment`](#insertinsegment) | Put a valve, damper, pump or other element in a pipe, duct or cable segment. | creates | one |
| [`resize_run`](#resizerun) | Give pipe, duct or cable segments another section, with their fittings. | changes | – |
| [`set_run_fall`](#setrunfall) | Give pipes a fall toward an outlet. | changes | – |
| [`set_port_sizes`](#setportsizes) | Give the ports of pipes, ducts and fittings the sizes they lack, as they are drawn. | changes | – |
| [`append_element`](#appendelement) | Copy an element of another open file into the model, with its own body. | creates | one |
| [`append_flat`](#appendflat) | Fetch a whole flat with its rooms, walls, doors, windows and fittings from another open file. | creates | one per item listed |
| [`create_wall_framing`](#createwallframing) | The studs, plates, headers and trimmers of a wall, as an assembly. | creates | one |
| [`layers_to_parts`](#layerstoparts) | Walls, floors and roofs of layers built up in studs or joists, insulation, sheets and what else each layer is. | changes | – |
| [`parts_to_layers`](#partstolayers) | Walls and slabs built up in parts taken back to one body of layers. | changes | – |
| [`fill_to_parts`](#filltoparts) | A door or window type divided into frame, leaves or sashes, glass, handles and casings. | changes | – |
| [`parts_to_fill`](#partstofill) | A door or window type that is divided into parts drawn as one body again. | changes | – |
| [`create_reinforcing_bar`](#createreinforcingbar) | A reinforcing bar bent along a path, one or several at a spacing. | creates | one |
| [`create_stirrups`](#createstirrups) | Closed stirrups at a spacing along a beam or a column. | creates | one |
| [`create_alignment`](#createalignment) | Make the line of a road or a railway from its design parameters. | creates | one |
| [`edit_alignment`](#editalignment) | Change the line of an alignment, or its name. | changes | – |
| [`set_stationing`](#setstationing) | Set the stations of an alignment. | changes | – |
| [`place_along`](#placealong) | Place elements along an alignment. | changes | – |
| [`compute_space_boundaries`](#computespaceboundaries) | Write the boundaries of spaces, at the second level that energy programs read. | changes | – |
| [`create_structural_model`](#createstructuralmodel) | Make a structural analysis model of a building. | creates | one |
| [`create_structural_connection`](#createstructuralconnection) | Make a node of a structural analysis model, with its support. | creates | one |
| [`create_structural_member`](#createstructuralmember) | Make a member of a structural analysis model: a line or a surface. | creates | one |
| [`create_load_group`](#createloadgroup) | Make a load case, a load group or a load combination. | creates | one |
| [`create_structural_load`](#createstructuralload) | Put a load on a node or a member of a structural analysis model. | creates | one |
| [`edit_structural_item`](#editstructuralitem) | Change a node, a member, a load, a load group or a structural analysis model. | changes | – |
| [`create_resource`](#createresource) | Make a resource of the work: labour, equipment, material, products, a crew or a subcontractor. | creates | one |
| [`edit_resource`](#editresource) | Change a resource of the work. | changes | – |
| [`assign_resource`](#assignresource) | Assign a resource to tasks, or take it off them. | changes | – |
| [`create_objective`](#createobjective) | Make an objective, such as a requirement, with the values it is measured by. | creates | one |
| [`edit_objective`](#editobjective) | Change an objective or the values it is measured by. | changes | – |
| [`assign_objective`](#assignobjective) | Make an objective hold for objects, or take it off them. | changes | – |
| [`remove_objective`](#removeobjective) | Remove an objective with its metrics. | deletes | – |
| [`add_classification`](#addclassification) | Put a classification system into the model without classifying anything yet. | creates | one |
| [`remove_from_assembly`](#removefromassembly) | Take one or several parts out of the whole they are parts of, keeping where they lie. | changes | – |
| [`update_alike_assemblies`](#updatealikeassemblies) | Make the other assemblies of an assembly's type like it, each where it stands. | changes | – |
| [`release_assemblies`](#releaseassemblies) | Let assemblies go of their type, so that they are no longer updated with those alike. | changes | – |
| [`split_slab`](#splitslab) | Split a slab in two along a line. | creates | one |
| [`reference_elements`](#referenceelements) | Let elements belong to further storeys beside the one that contains them. | changes | – |
| [`set_performance_history`](#setperformancehistory) | Write what a building or a meter used of electricity, heat, water, fuel and steam each year or month. | changes | – |
| [`set_measured_air_flow`](#setmeasuredairflow) | Write the air flow measured at air terminals, beside the designed one. | changes | – |
| [`set_service_life`](#setservicelife) | Say how many years elements are expected to last, in every schema. | changes | – |
| [`copy_work_schedule`](#copyworkschedule) | Copy a whole work schedule with its tasks, such as to keep it as a baseline. | creates | one |
| [`edit_property_line`](#editpropertyline) | Draw a plot's boundary, setback line or easement anew in place. | changes | – |
| [`edit_port`](#editport) | Change a port that is there: its flow direction, kind, system type, name or place, and with it the port it is connected to. | changes | – |
| [`change_group_class`](#changegroupclass) | Give systems and groups another class, such as an IfcSystem made an IfcDistributionSystem, keeping their GlobalIds. | changes | – |
| [`relate_interference`](#relateinterference) | Say that two elements meet or cross, such as a wall and the pipe through it, or take that away. | changes | – |
| [`set_library`](#setlibrary) | Refer objects and types to an entry of a library outside the model, such as a product in a product database. | changes | – |
| [`set_library_information`](#setlibraryinformation) | Say the name, version, date, publisher, address and license of the library that this file is. | changes | – |
| [`create_line`](#createline) | Draw a line in space that tells of something, such as the way the water runs (IfcAnnotation). | creates | one |
| [`set_line_events`](#setlineevents) | Set where a road's crossfall and width change along an alignment, and draw its edges. | changes | – |
| [`create_surface_feature`](#createsurfacefeature) | Put a marking or another surface feature on an element, such as a road's lane line. | creates | one |
| [`create_pavement`](#createpavement) | Make a road's courses one pavement (IfcPavement), with their quantities together. | creates | one |
| [`split_along`](#splitalong) | Cut what is swept along a line into stretches. | creates | one per item listed |
| [`array_along`](#arrayalong) | Repeat an element along a line, such as sleepers. | creates | one per item listed |
| [`create_surface_layer`](#createsurfacelayer) | Add an element of even thickness under a surface of triangles, such as a course in a junction. | creates | one |
| [`mark_junction`](#markjunction) | Mark where a junction or a roundabout lies on the road lines that meet in it. | changes | – |
| [`edit_surface_feature`](#editsurfacefeature) | Draw a marking or another surface feature anew in place, keeping its GlobalId. | changes | – |
| [`edit_sections`](#editsections) | Give what is swept along a line other sections in place, keeping its GlobalId. | changes | – |
| [`edit_surface_layer`](#editsurfacelayer) | Give a layer under a surface of triangles another surface in place, keeping its GlobalId. | changes | – |
| [`create_annotation`](#createannotation) | Write points or an area that tell of something, such as surveyed points or the ground a vehicle sweeps (IfcAnnotation). | creates | one |
| [`fill_wall_opening`](#fillwallopening) | Close an opening in a wall with a piece of wall, or show the piece that is sawn out for a new opening (IfcWall that fills the opening). | creates | one |
| [`create_action_request`](#createactionrequest) | Write what someone has asked for, such as a fault reported in a room. | creates | one |
| [`create_project_order`](#createprojectorder) | Write an order for work, such as the work order a reported fault leads to. | creates | one |
| [`create_type`](#createtype) | Make a type that has a name and a class but no form yet, such as something planned but not drawn. | creates | one |
| [`move_origin`](#moveorigin) | Move the origin of a type or an element and turn its axes, while everything stays where it stands. | changes | – |
| [`set_type_solids`](#settypesolids) | Draw a type's form freely, as one or more outlines on planes of their own, extruded or turned, with cuts and rounded edges. | changes | – |
| [`create_run`](#createrun) | A whole run of pipe, duct or cable along points, with its bends and connected ports. | creates | one per item listed |

## create_storeys_and_grid

Add building storeys, a rectangular grid or both.

Add building storeys (name and elevation in metres above the first) and/or a grid to the change set. Name the storeys with one numbering for the whole project that follows their height from the lowest up (such as Plan 1, Plan 2 …, a basement below them), and say the entrance level in the description, such as "Plan 2 (Entré)"; description and long_name (a longer name) are optional, null when not given. The grid has x_count bays of x_spacing metres along X (axes A, B, …) and y_count bays of y_spacing along Y (axes 1, 2, …), with A1 at (0, 0). A storey that already exists is kept, and gets the description and long_name given. Either may be null. Since catalogue 1.30.0 building (null: the model's first building, made under the site when it has none) names the building the storeys go into, by its name, GlobalId, id or a ref of create_building; a storey exists already when that building has one of its name. Storeys of different buildings may have the same name; an operation that takes a storey then names it as building/storey, such as "House B/Plan 1", or by its GlobalId, and a name that storeys of two buildings have is refused. Elevations are metres above the building's own placement.

Arguments: `storeys` (list of object | null), `building` (text | whole number | null), `grid` (object | null).

Limits: `text_length` 200 characters, `grid_max_bays` 100.

## define_type

Define a wall, slab, roof, covering, column, beam, footing, railing, door, window or curtain wall type.

Define a type before the elements that use it. kind is wall (an IfcWallType), slab (an IfcSlabType), roof (an IfcSlabType ROOF for the roof slabs of create_roof) or covering (an IfcCoveringType), each with its material layers; or column, beam, footing, railing, door, window or curtain_wall (an IfcColumnType, IfcBeamType, IfcFootingType, IfcRailingType, IfcDoorType, IfcWindowType or IfcCurtainWallType; IfcDoorStyle and IfcWindowStyle in IFC2X3) with layers null and, when known, its material as material and material_category. name is the type's name, such as YV1. layers are its material layers, each {material, thickness in metres, category, role}: for a wall from its right side to its left as seen from its start toward its end (so the outside first when the outer walls run counter-clockwise), for a slab, a roof or a covering from the top down (a cladding from its outer face in). category (and material_category) is the material's IFC category (concrete, steel, aluminium, block, brick, stone, wood, glass, gypsum, plastic or earth) and role the layer's (load_bearing, insulation, inner_finish or outer_finish); give them only when known, else null. predefined_type is the type's PredefinedType from its class's list, such as SOLIDWALL or PARTITIONING for a wall, FLOOR or BASESLAB for a slab, FLOORING, CEILING or CLADDING for a covering, PAD_FOOTING or STRIP_FOOTING for a footing and HANDRAIL or GUARDRAIL for a railing (null: FLOOR for a slab, COLUMN, BEAM, DOOR and WINDOW, NOTDEFINED for the others; a roof type is ROOF). A door type has operation, its OperationType: SINGLE_SWING_LEFT (the default), SINGLE_SWING_RIGHT, DOUBLE_SWING_LEFT, DOUBLE_SWING_RIGHT, DOUBLE_DOOR_SINGLE_SWING, DOUBLE_DOOR_DOUBLE_SWING, SLIDING_TO_LEFT, SLIDING_TO_RIGHT, DOUBLE_DOOR_SLIDING or, since catalogue 1.58.0, NOTDEFINED when it is not known how the leaf moves, LEFT with the hinges on the left as seen in the direction it opens. A window type has partitioning, its PartitioningType: SINGLE_PANEL (the default), DOUBLE_PANEL_VERTICAL, DOUBLE_PANEL_HORIZONTAL, TRIPLE_PANEL_VERTICAL, TRIPLE_PANEL_HORIZONTAL, TRIPLE_PANEL_BOTTOM, TRIPLE_PANEL_TOP, TRIPLE_PANEL_LEFT or TRIPLE_PANEL_RIGHT. Both have width and height in metres (null: 0.9 × 2.1 for a door, 1.2 × 1.2 for a window) and lining_depth, the depth of the lining across the wall (at least 0.05 m, the default; the wall's thickness fills the reveal), and get their geometry from these. A curtain wall type's material and material_category are its frame's, the mullions' and transoms' (null: Aluminium), panel_material is its panels' glass (null: Glass), member_width and member_depth the members' width in the façade and depth across it (null: 0.05 and 0.15 m), transom_width and transom_depth the transoms' when they differ from the mullions' (null: member_width and member_depth) and panel_thickness the panels' (null: 0.03 m, less than both depths); predefined_type stays null, and the app gives its panels an IfcPlateType CURTAIN_PANEL and its mullions and transoms an IfcMemberType MULLION of its name, with a second one of ElementType TRANSOM for transoms of their own size. A column or beam type can carry its profile as profile, a rectangle, a circle or a section with the fields of create_element's shape (IFC4 and later; null otherwise); its elements then take it with create_element's shape {profile: type, depth, along}. Answers the ref of the type, which create_wall, create_slab, create_roof, create_element and create_opening take as type; put shared properties on the type with set_properties and its ref. A layer's role may also be a text of the person's own, and a membrane's thickness 0 (IFC4 and later; at least one layer has a thickness) (catalogue 1.48.0). Since catalogue 1.52.0 profile takes outer_fillet, the outer corners' radius of rectangle_hollow, and edge_radius, that of the ends of an l's legs. Since catalogue 1.53.0 kind is also member (an IfcMemberType), pipe_segment, pipe_fitting, duct_segment, duct_fitting, cable_carrier_segment, cable_carrier_fitting, cable_segment or cable_fitting (IfcPipeSegmentType, IfcPipeFittingType ...), each with its material and, in IFC4 and later, a profile, which its elements take with create_element's shape {profile: type}, along a depth or a path; predefined_type is such as RIGIDSEGMENT or FLEXIBLESEGMENT for a segment and BEND, JUNCTION or TRANSITION for a fitting. Since catalogue 1.63.0 a door type takes a light above the leaf, a threshold and casings, in metres: transom_offset is the height of the underside of a transom above the floor (at least 1.1 m), with a light above it in the same lining, and transom_thickness the transom's height (null: the lining's thickness; 0: no transom); threshold_depth is the threshold's depth across the wall (null: the lining's) and threshold_thickness its height (null: 0.025; 0: no threshold); casing_thickness is the casings' width along the wall, on both faces of the lining (null or 0: no casings), and casing_depth how far they stand out from it (null: 0.02). Since catalogue 1.69.0 a sliding door takes them too, its transom_thickness at most twice lining_thickness and its casings on the face its leaf does not run along alone, and in a wall thicker than the lining the casing on the other side stands on the wall's own face, when all doors of the type stand in walls of one thickness. They are written as TransomOffset, TransomThickness, ThresholdDepth, ThresholdThickness, CasingDepth and CasingThickness of the door's lining properties. Since catalogue 1.86.0 kind junction_box makes an IfcJunctionBoxType, for a box in a cable: IFC2X3 has no class for the box itself, which there is an IfcFlowFitting (create_element) with this type and is known by it. Since catalogue 1.139.0 leaf_gap is the gap under a door's leaf in metres (0 to 0.1; null: none), from the top of the threshold, or from the floor without one: the leaf's underside is raised and its top stays. IFC has no property for it, so it is in the type's form alone and is read from there.

Arguments: `kind` (text), `name` (text), `layers` (list of object | null), `predefined_type` (text | null), `material` (text | null), `material_category` (text | null), `operation` (text | null), `partitioning` (text | null), `width` (number | null), `height` (number | null), `transom_offset` (number | null), `transom_thickness` (number | null), `threshold_depth` (number | null), `threshold_thickness` (number | null), `casing_depth` (number | null), `casing_thickness` (number | null), `leaf_gap` (number | null), `lining_depth` (number | null), `panel_material` (text | null), `member_width` (number | null), `member_depth` (number | null), `transom_width` (number | null), `transom_depth` (number | null), `panel_thickness` (number | null), `profile` (object | null).

Limits: `text_length` 200 characters, `max_layers` 20, `max_layers_thickness` 5 m, `fill_min_size` 0.3 m, `fill_max_size` 20 m, `lining_min_depth` 0.05 m, `lining_max_depth` 2 m, `member_min_width` 0.02 m, `member_max_width` 0.5 m, `member_min_depth` 0.02 m, `member_max_depth` 1 m, `panel_min_thickness` 0.004 m.

## create_wall

Add a straight wall along an axis on a storey.

Add a wall on a storey (null: the lowest) from start [x, y] to end [x, y] in metres in the storey's plane, with its thickness centred on that line and its height from its base, base metres above the storey (catalogue 1.25.0; negative below it, as a basement wall that stands on the underside of the slab whose top is the storey; null: 0, at most 20 m either way). Defaults: thickness 0.2, height 3. partition true makes a non-load-bearing interior wall (PredefinedType PARTITIONING) when the wall has no type; otherwise the wall is SOLIDWALL or takes its PredefinedType from the type. With type (the ref of a define_type wall type, or a wall type's GlobalId or id) the wall takes its thickness from the type's layers, so leave thickness null. Walls whose lines meet at a corner, or that end on another wall's line, are joined by the app when the change set is applied: let them meet on their lines, and never lengthen or overlap them to close a corner. load_bearing is true for a wall that bears load and false for one that does not, as the brief or the person says; null when they do not say, never assumed. status is NEW, EXISTING, DEMOLISH or TEMPORARY as the brief says (EXISTING for a wall of an existing building), else null. The app sets IsExternal itself from the storey's topology. Answers the ref of the wall. slant leans the wall (catalogue 1.48.0): degrees from the vertical, at most 45, positive toward its left seen from start to end, negative toward its right, null for an upright wall; start and end are its line at its base, thickness is measured at right angles to its faces and height straight up. Its openings, doors and windows lean with it, sill measured straight up and their height along the lean; a recess is refused. through makes a curved wall (catalogue 1.48.0): a third point [x, y] of its circular arc between start and end, null for a straight one; a wall round more than a half circle is drawn the same way. Its openings, doors and windows lie across the arc, offset and width measured along its middle line; it cannot lean, and recesses, split_wall, merge_walls, align_walls, extend_walls, create_footings and cladding do not take it. Since catalogue 1.73.0 like (a wall's ref, GlobalId or id) makes the new wall as that wall is: its type or its own layers and on which side of the line they lie, PredefinedType, property sets, classes, groups, thickness, height, base and slant, but not its openings, coverings or roof. Give start and end, and through for a curved one; leave the rest null, or give what is to differ. Without storey it stands in the same storey. thickness, height and name are given without like. Since catalogue 1.90.0 storey may in IFC 4.3 be a facility or a facility's part (IfcRoad, IfcBridge, IfcRailwayPart ...) by its name, GlobalId or ref, as create_element's; in a model without storeys null is its only facility.

Arguments: `storey` (text | null), `start` ([x, y] | null), `end` ([x, y] | null), `thickness` (number | null), `height` (number | null), `name` (text | null), `type` (whole number | text | null), `base` (number | null), `partition` (true or false | null), `load_bearing` (true or false | null), `status` (text | null), `slant` (number | null), `through` ([x, y] | null), `like` (whole number | text | null).

Limits: `text_length` 200 characters, `min_wall_length` 0.01 m, `type_tolerance` 0.0005 m, `wall_max_slant` 45°, `wall_max_arc_radius` 1000 m.

## create_slab

Add a floor slab with an outline on a storey.

Add a floor slab on a storey, with its top at the storey's elevation. outline is a list of [x, y] corners in metres, or null to follow the grid's extent. Default thickness 0.25. With type (the ref of a define_type slab type, or a slab type's GlobalId or id) the slab takes its thickness from the type's layers, so leave thickness null. load_bearing is true for a slab that bears load and false for one that does not, as the brief or the person says; null when they do not say, never assumed. status is NEW, EXISTING, DEMOLISH or TEMPORARY as the brief says, else null. Answers the ref of the slab. Since catalogue 1.34.0 slope makes a slab whose top slopes, such as a ramp or a terrace with a fall to a drain: direction is the way it rises, degrees counter-clockwise from x; angle its slope in degrees (at most slab_max_slope), or rise the metres its top rises across the outline in that direction, one of the two; at the [x, y] point where its top lies at the storey's elevation (null: the outline's lowest corner). The top is drawn in the sloping plane and the slab extruded straight down, so that its edges stay plumb and it is thickness thick at right angles to its top; a note states the slope. edit_element changes its outline, thickness and slope. slope is null for a level slab. Since catalogue 1.45.0 part_of (a ref, GlobalId or id) makes the slab a part of a whole on the whole's storey, as create_element's part_of does: aggregated in it (IfcRelAggregates) and not contained in the storey itself, so leave storey null; its outline is still in the storey's plane and its top at the storey's elevation, and its placement relative to the whole's. A slab of a roof (IfcRoof, such as create_roof makes) is a ROOF slab, of a stair or a ramp a LANDING, of any other whole a FLOOR. add_to_assembly makes an existing slab a part. Since catalogue 1.48.0 falls makes a slab whose top falls toward drains, as a roof deck or a wet room's floor: drains are their [x, y] places, fall the least fall in percent (1 is 1:100) along the longest way to each drain, or depth the metres every drain lies below the edges, one of the two; the slab's edges stay level at the storey's elevation, and between two drains runs a level ridge midway. underside level (null too) keeps the underside plain and thickness is that at the edges; parallel lays the underside thickness below the top, as a layer of one thickness. With a type and a level underside (catalogue 1.130.0) the type's layers are as thick as it says at the edges only, so the slab gets no layer set usage; layers_to_parts builds it up with taper on the layer that takes up the fall. A part of the slab whose nearest drain it cannot see past an inner corner is refused: add a drain. Not with slope; edit_element changes only its name, and create_slab_opening makes openings through it but no recess. top, metres the slab's top lies above the storey (negative below it, null 0), places a landing in a stair or a roof deck at a height of its own; with slope it is the height the slope starts from, with falls its edges' (catalogue 1.48.0). Since catalogue 1.73.0 a corner of the outline may be [x, y, tx, ty]: the side from it to the next corner is then a circular arc by the point [tx, ty], drawn as a true arc (IfcArcIndex; in IFC2X3 a trimmed circle), with exact areas and lengths, and get_parameters gives it back so. In a slab with slope or falls, and where split_slab divides one, the arcs become straight pieces, which a note says. Since catalogue 1.90.0 storey may in IFC 4.3 be a facility or a facility's part (IfcRoad, IfcBridge, IfcRailwayPart ...) by its name, GlobalId or ref, as create_element's; in a model without storeys null is its only facility.

Arguments: `storey` (text | null), `outline` (list of [x, y] | null), `thickness` (number | null), `name` (text | null), `type` (whole number | text | null), `load_bearing` (true or false | null), `status` (text | null), `part_of` (whole number | text | null), `slope` (object | null), `falls` (object | null), `top` (number | null).

Limits: `text_length` 200 characters, `min_outline_corners` 3, `type_tolerance` 0.0005 m, `slab_max_slope` 60°, `slab_max_drains` 50.

## create_roof

Add a gable, hip, shed, flat, gambrel or mansard roof of roof slabs over a rectangle or an outline.

Add a roof on the walls of a storey (null: the top storey), as an IfcRoof of roof slabs: shape is gable, hip, shed, flat, gambrel or mansard. outline is the [x, y] corners in metres of the rectangle it covers, or null for the bounding box of the storey's walls. Since catalogue 1.34.0 an outline that is not a rectangle along x and y is followed: flat and shed roofs over any outline that does not cross itself, gable and hip roofs over a convex one (hip: a face from every side, the hips where two sides' faces meet). Since catalogue 1.72.0 no outline is covered by its bounding box any more: a hip roof goes over any outline, with a valley at each inner corner, and so does a mansard, with its break all the way round; a gable or gambrel roof goes over an outline with inner corners and right angles only, with a ridge along each wing and a gable at the wing's end (ridge and direction null), a gambrel also over a turned rectangle. Another outline is refused with why: make a hip or mansard roof, give pitches, or one roof for each part of it. The eaves lie at base where the outline reaches farthest out, the overhang widens the whole outline, and edit_element changes such a roof as one over a rectangle. direction (degrees counter-clockwise from x, or null) turns a gable's ridge or the way a shed roof falls down to any direction, over the outline or the rectangle (null: as ridge says, a gable's ridge along the outline's longest side); give ridge or direction, not both. pitch is degrees, more than 0 and at most 75 (defaults: 30 for gable and hip, 10 for shed; flat ignores it). overhang is metres beyond the outline at the eaves (default 0.4, for flat 0), thickness metres (default 0.25). ridge is x or y: for gable the direction of the ridge (null: along the longer side), for shed the axis it falls along, down toward negative x or y (null: y, so to the south when y points north); hip and flat ignore it. gambrel (two sides with gable ends, ridge as for gable) and mansard (four sides, hipped) have two pitches on every side: a steep lower face at lower_pitch (default 60 degrees, steeper than pitch, at most 85) from the eaves to the break, break metres in from the eaves (default a third of half the span), and a gentler upper face at pitch (default 25) above it; lower_pitch and break are null for the other shapes. edit_element changes both pitches and the break. base is the eaves height in metres above the storey (null: the top of the storey's walls, else 2.7). With type (the ref of a define_type roof type, or a roof type's GlobalId or id) every roof slab takes its thickness from the type's layers, so leave thickness null. status is NEW, EXISTING, DEMOLISH or TEMPORARY as the brief says, else null; the app marks the roof external itself. Answers the ref of the roof. pitches (catalogue 1.48.0) gives a hip roof a slope of its own for each side of its outline, in degrees in the order of the corners: the first for the side from the first corner to the second, null for a side with a gable instead of a slope; pitch is not used then, and shape is hip with an outline given, which may have inner corners (an L, a T or a U, with valleys where the slopes meet). All eaves lie at base, and each face is thickness thick at right angles, so that the tops of two faces of different pitch meet with a small step over the hip while their undersides meet exactly. A roof whose slopes do not close over the outline is refused, and extend_walls refuses a wall that crosses a valley (split it there first). Since catalogue 1.73.0 a corner of the outline may be [x, y, tx, ty], from which a circular arc by [tx, ty] goes to the next corner: true arcs in a flat roof, straight pieces in a shed roof (a note says so), refused for the other shapes. Since catalogue 1.90.0 storey may in IFC 4.3 be a facility or a facility's part (IfcRoad, IfcBridge, IfcRailwayPart ...) by its name, GlobalId or ref, as create_element's; in a model without storeys null is its only facility.

Arguments: `storey` (text | null), `shape` (text), `outline` (list of [x, y] | null), `pitch` (number | null), `overhang` (number | null), `thickness` (number | null), `ridge` (text | null), `base` (number | null), `name` (text | null), `type` (whole number | text | null), `status` (text | null), `lower_pitch` (number | null), `break` (number | null), `direction` (number | null), `pitches` (list of number | null | null).

Limits: `text_length` 200 characters, `min_outline_corners` 3, `roof_max_pitch` 75°, `roof_min_span` 0.1 m, `type_tolerance` 0.0005 m, `roof_max_sides` 100.

## create_opening

Cut an opening in a wall, filled with a door or a window or empty.

Cut an opening in a wall (wall_id: its id or ref), offset metres from the wall's start, width by height metres, sill metres above the storey, and fill it with a door or a window (fill: door, window or null). Defaults: width 0.9, height 2.1, sill 0. With type (the ref of a define_type door or window type, or such a type's GlobalId or id, with fill door or window) the door or window takes its width, height and geometry from the type, so leave width and height null; it stands flush, with its lining's depth, with the wall's left face as seen from the wall's start toward its end (the inside of an outer wall drawn counter-clockwise), and a door opens toward that side, a LEFT door with its hinges at the opening's side nearest the wall's start; side right turns it around, flush with the right face and opening toward it (side null: left). Answers the ref of the door or window, or of the opening. Since catalogue 1.27.0 depth (metres, less than the wall's thickness) makes the opening a recess (IfcOpeningElement RECESS) cut that deep into the wall from its left face (side right: its right face), not through it, such as a pocket for a ledger or a niche; it holds no door or window (fill and type null), and the wall's net volume loses it while its side area stays whole. Since catalogue 1.76.0 diameter (metres) makes a round opening or recess instead, a circle through the wall (IfcCircleProfileDef), such as for a pipe or a duct: width and height are then null and it holds no door or window; offset and sill are where the square around the circle starts, so its centre lies half the diameter further along and up. Since catalogue 1.88.0 operation says how a door opens (its OperationType, a value of IfcDoorTypeOperationEnum as the file's schema has it, such as SINGLE_SWING_LEFT, SINGLE_SWING_RIGHT, DOUBLE_DOOR_SINGLE_SWING, SLIDING_TO_LEFT, FOLDING_TO_RIGHT, REVOLVING or ROLLINGUP): LEFT and RIGHT are the hinges' side as seen looking the way the door opens, and side (left or right, also without a type) is the face it opens toward. create_plan_symbols then draws its leaf. Leave it null with a type that says how it opens; in IFC2X3 only a type can. A door or window type made of parts (define_type_from_element) sets out its parts in the opening too, and the opening takes their size. Since catalogue 1.141.0 a type that another program drew stands in its opening too, also when its shape lies about its middle; one that gives no lining depth stands where its shape says, flush with the face, or in the middle of the wall when it is deeper than the wall, and a note says which.

Arguments: `wall_id` (whole number | text), `offset` (number | null), `width` (number | null), `height` (number | null), `sill` (number | null), `fill` (text | null), `name` (text | null), `type` (whole number | text | null), `side` (text | null), `depth` (number | null), `diameter` (number | null), `operation` (text | null).

Limits: `text_length` 200 characters, `type_tolerance` 0.0005 m.

## create_element

Add a building element without a tool of its own, a stair, a straight ramp, a railing or a curtain wall.

Add a building element that has no tool of its own, of the most specific IFC class (since catalogue 1.49.0 any concrete IfcElement class of the file's schema): IfcColumn, IfcBeam, IfcMember, IfcFooting, IfcPile, IfcCovering, IfcRailing, IfcChimney, IfcShadingDevice, IfcSanitaryTerminal, IfcFurniture (IfcFurnishingElement in IFC2X3), IfcStair for a straight stair, IfcRamp for a straight ramp or IfcCurtainWall for a glass façade; IfcBuildingElementProxy only when no class says what it is. predefined_type is a value of the class's list (search_ifc_class gives them), such as COLUMN; BEAM or LINTEL; STUD or RAFTER; PAD_FOOTING or STRIP_FOOTING; BORED or DRIVEN; FLOORING, CEILING, CLADDING, ROOFING or INSULATION; HANDRAIL, GUARDRAIL or BALUSTRADE; JALOUSIE or AWNING; WASHHANDBASIN or TOILETPAN; TABLE or BED; null for NOTDEFINED or the type's, and USERDEFINED only with object_type. type is the ref of a define_type step of the class's kind (column, beam, footing, covering, railing or curtain_wall) or a type's GlobalId or id. at is [x, y] metres in the storey's plane, z metres above the storey and rotation degrees counter-clockwise from x. shape is the body: profile rectangle (x by y metres), circle (radius) or polygon (outline, [x, y] corners in the storey's plane; at and rotation are then ignored), extruded depth metres. A steel or timber section is IFC's own profile: i (an I or H section: x the flanges' width, y the depth, wall the web's thickness, flange the flanges'), u (a channel, as i), t (a tee, as i with one flange), l (an angle: x and y the legs, wall their thickness), rectangle_hollow (a rectangular tube, x by y, wall its thickness) or circle_hollow (a round tube, radius outside, wall); fillet is the root radius or null, and section the designation, such as HEA 200, IPE 300 or VKR 100x100x5, with its sizes as the standard tables give them in metres (the core looks up no tables); leave wall, flange, fillet and section out or null for the other profiles. With a column or beam type that carries a profile (define_type profile), give shape {profile: type, depth, along} and the element takes the type's profile, IFC's own way. along z (the default) stands the profile in the plan centred on at and extrudes it up from z: a column, footing, pile, covering, chimney, sanitary terminal or furniture (give a footing or a pile a negative z to reach down). along x lays the profile across, centred on a line at height z, and extrudes it from at in the direction of rotation, x its width and y its height: a beam, member or railing. A covering with a type takes its depth from the type's layers, so leave depth null. part_of (a ref, GlobalId or id) makes the element a part of a whole, such as a railing of a stair: aggregated in it and on its storey, not in the storey itself, so leave storey null. host (only for IfcCovering) is the element or space it covers. For IfcStair shape is null and stair is the flight: risers (the number of risers, from 2), riser_height and tread_length in metres, width (default 1), thickness (the waist at right angles to the slope, at least riser_height; default 0.2) and landing (the length in metres of a landing at the top, or null); at is the foot of the first riser's middle and rotation the direction it rises, and the last riser is the front edge of the landing or of the floor above. With turn left or right it is a quarter-turn stair (predefined_type QUARTER_TURN_STAIR or null): its first `first` risers (null: half of them; at least two in each flight) rise to a square landing as wide as the flights, and the rest rise from that landing's left or right side, turned a quarter that way; landing then follows the second flight. With angle 180 as well it is a half-turn stair (predefined_type HALF_TURN_STAIR or null): the landing is as long as the flights are wide and twice as wide, and the rest rise from its near edge back beside the first flight, on its left or right; angle 90 or null is the quarter turn. Since catalogue 1.34.0 risers and riser_height may be null: the stair then rises rise metres (null: to the storey above, from z), with the fewest risers no higher than max_riser (null: 0.18), or with risers or riser_height as given (a riser_height must divide the rise); tread_length null takes 2R + G = 0.63 m (Blondel's step), and end, an [x, y] point for a straight stair, puts its top (the last riser) there: the stair rises from at toward end (rotation null) and, with tread_length null, its treads share the run. A rise given with both risers and riser_height must be their product. The stair gets Pset_StairCommon (risers, treads, riser height, tread length and, in IFC4 and later, waist thickness), its flights Pset_StairFlightCommon, and a note states its measures (risers, treads, rise, run, 2R + G and pitch) for the checks. For IfcRamp shape and stair are null and ramp is the flight: length (metres on the plan, at most max_ramp_length) and rise (metres, less than the length), width (default 1.2), thickness (at right angles to the slope, default 0.2) and landing (the length in metres of a landing at the top, or null); at is the foot of the ramp's middle and rotation the direction it rises; the slope is stated in Pset_RampFlightCommon, and whether it is allowed (such as at most 1:12) is for the checks to say. For an IfcRailing along an edge, such as a slab's, a balcony's or a stair opening's, at, rotation and shape are null and railing is its run: path, [x, y] points in the storey's plane (two or more; end on the first point to close it around), height of the rail's top above z (default 1.1, at most max_railing_height), rail, the top rail's width and depth (default 0.05), spacing, the most between posts (default 1.2), and panel, the thickness of a panel under the rail between the posts (such as 0.01 for glass), or null for none; the app makes the rail, a post at every point and between them, and the panel in one body, with the path as its axis, Pset_RailingCommon.Height and its length in Qto_RailingBaseQuantities. Since catalogue 1.34.0 a railing part_of a stair takes path null to follow the stair: sides is left, right or both (null: both) as the stair rises, inset the metres from the flight's side to the rail's centre (null: 0.05); its rail, round and rail across, runs at height above the nosings' line on the flights and above the landings round their outer edges (straight across the inner corner of a turn), its posts stand on the treads and landings at most spacing apart, and panel fills under the rail as on an edge; Pset_RailingCommon has Height and Diameter, and the length along the slope is in Qto_RailingBaseQuantities. start and end, at the stair's foot and its top, are how its rails end there: floor (down to the tread or landing, in the end post's stead), wall (out to the flight's side, where the wall is) or open (null: open). Whether the openings are small enough is for the checks to say. For IfcCurtainWall at, z, rotation, shape and stair are null and curtain is the façade, along its axis as a wall is: start and end [x, y] metres in the storey's plane, height (default 3) and base metres above the storey (default 0), and its even grid: bays, the number of bays along it, or bay_width, the most a bay is wide in metres, and rows or row_height up it the same way (both null: 1.5 m); predefined_type is null. The app makes its mullions and transoms (IfcMember MULLION) and its glass panels (IfcPlate CURTAIN_PANEL) as its parts, with the sizes and materials of its type (define_type curtain_wall; without one 0.05 × 0.15 m aluminium and 0.03 m glass), and sets its IsExternal from the topology, where it counts as a wall: let it meet the walls on their lines, as walls meet. Answers the ref of the element. Since catalogue 1.45.0 also IfcPlate (a flat plate or sheet: SHEET, CURTAIN_PANEL, in IFC 4.3 BASE_PLATE, GUSSET_PLATE and more), IfcBuildingElementPart (a part of a built element, such as a layer of insulation or a precast panel: INSULATION, PRECASTPANEL; no PredefinedType and no type in IFC2X3) and IfcMechanicalFastener (a bolt, screw, dowel, nail plate or anchor bolt: BOLT, SCREW, DOWEL, NAILPLATE, ANCHORBOLT ...; no PredefinedType in IFC2X3), each with a shape as a column's or a beam's, mostly as a part of a whole (part_of), such as an insulation layer of a wall or a bolt of a frame. Since catalogue 1.48.0 an IfcBeam or IfcMember may bend: shape.path is the polyline its profile's centre follows, [x, y] or [x, y, z] metres in the storey's plane and above the storey (z 0 when left out), ending on the first point to close it round; at, z, rotation, shape.depth and shape.along are then null, and the profile stands upright, x across and y up. The stretches meet in mitres, each bend level or in one vertical plane, at most 150 degrees. Its length, and for a profile that is symmetric about the bends its volume and surface, are in its base quantities. Since catalogue 1.49.0 ifc_class may be any concrete IfcElement class of the file's schema, such as IfcBoiler, IfcValve, IfcPipeSegment, IfcTransportElement, IfcElementAssembly, IfcGeographicElement or IfcVirtualElement (search_ifc_class finds them), and shape may be null for all but IfcStair, IfcRamp and IfcCurtainWall: the element then has the shape of its type (the type's representation maps), or a place alone, at null being the storey's origin. An IfcWall, IfcSlab, IfcRoof, IfcDoor or IfcWindow made here is the element and its shape alone; create_wall, create_slab, create_roof and create_opening make them with their layers, joints and openings. Refused with the reason: an opening or another feature of an element, a StandardCase or ElementedCase class, an abstract class, and a class whose required attributes are not taken (IfcReinforcingBar in IFC2X3). Since catalogue 1.51.0 a flight is made as a part of its own: IfcStairFlight with stair (risers, riser_height, tread_length, rise, max_riser, end, width and thickness as for a stair; no landing, turn, first or angle) or IfcRampFlight with ramp (length, rise, width, thickness), its foot at `at` and z in the storey's plane, rising in the direction of rotation, with a ref, as a part_of an IfcStair or IfcRamp or in the storey by itself; it gets Pset_StairFlightCommon or Pset_RampFlightCommon, and a stair's Pset_StairCommon counts its flights together. The stair or ramp they are parts of can be made without any: IfcStair or IfcRamp with predefined_type given (such as TWO_QUARTER_TURN_STAIR, THREE_QUARTER_TURN_STAIR or TWO_STRAIGHT_RUN_RAMP) and shape, stair and ramp null; its landings are create_slab's with part_of. Since catalogue 1.51.0 too a stair or a stair flight can be of boards: tread_thickness (null: a solid flight with its waist) makes each tread a board of that thickness, riser_thickness a board under each tread from the one below (null: an open stair), and stringers {thickness, depth, sides} an IfcMember STRINGER (IFC2X3: ObjectType Stringer) on the left, the right or both (null) sides of each flight, within the stair's width, its upper edge along the nosings and depth at right angles to the slope (null: at least 0.25 m and enough to carry the treads); they are parts of the stair, so a flight with stringers needs part_of. thickness is then only the landings'. A railing's posts are drawn in its body (railing.spacing). nested_in (a ref, GlobalId or id; IFC4 and later, refused in IFC2X3) makes the element a component nested in another element (IfcRelNests), such as a basin in a unit or a valve in a boiler, as nest_elements does: give one of nested_in, part_of and host, and leave storey null. Since catalogue 1.52.0 a stair is also a spiral (stair.spiral: SPIRAL_STAIR, or CURVED_RUN_STAIR when predefined_type says so) or winds through its turn (stair.winders: QUARTER_WINDING_STAIR or HALF_WINDING_STAIR; since catalogue 1.128.0 with stair.more_turns TWO_QUARTER_WINDING_STAIR or THREE_QUARTER_WINDING_STAIR, and an IfcStairFlight with part_of takes them too, for a stair with a landing besides), and a railing without a path follows it. Since catalogue 1.52.0 shape.outer_fillet is the outer corners' radius of rectangle_hollow and shape.edge_radius that of the ends of an l's legs: the standard tables give both, and without them a thick cold-formed tube (KKR) is up to 18 percent too large in area. Since catalogue 1.53.0 shape.path is also for pipe, duct, cable carrier and cable segments and fittings (IfcPipeSegment, IfcDuctSegment, IfcPipeFitting ...; IfcFlowSegment and IfcFlowFitting in IFC2X3), and shape.bend is the radius in metres of round bends at the path's points, measured to the profile's axis (at least half the profile's width in the bend; null: mitred corners): each bend is then an IfcRevolvedAreaSolid between straight IfcExtrudedAreaSolids, and the Axis has its arcs. With bend, or with a round profile, the path may turn both sideways and in height. ports {flow, system_type} gives a segment or fitting drawn along a line a port at its start and one at its end: flow along (in at the start, out at the end), against, both or null (not told), and system_type the ports' SystemType, such as DOMESTICCOLDWATER or VENTILATION (IFC4 and later). Since catalogue 1.53.0 shape.path is also for IfcCovering (such as a SKIRTINGBOARD or a MOLDING), IfcKerb and IfcRail, the last two in IFC 4.3, with their Length and Volume in Qto_KerbBaseQuantities and Qto_RailBaseQuantities; a covering type's layers must then be as thick as x or y of the profile. Since catalogue 1.53.0 too storey may in IFC 4.3 be a facility or a facility's part (IfcRoad, IfcBridge, IfcRailway, IfcMarineFacility, IfcFacility, IfcRoadPart ..., as create_spatial makes them) by its name, GlobalId or ref: the element is then placed in its plane and contained in it. A storey goes before a facility of the same name. Null in a model without storeys is its only facility. A stair there needs its rise, as there is no storey above. Since catalogue 1.53.0 shape.alignment sweeps the profile along an alignment (IFC 4.3): id is its name, ref, id or GlobalId, from and to metres along it (null: the whole line), offset_lateral metres to its left and offset_vertical over it, and follow profile (null: level across) or cant (leaning with the track); the profile stands across the line, x to its left and y up, a polygon's outline too, and at, z, rotation, depth and path are null. storey may then name another spatial element, such as an IfcRoadPart or an IfcRailway. A rail, a ballast bed, a kerb, a pavement course or a noise barrier is made so (IfcSectionedSolidHorizontal), and follows the line when it is changed; at a corner of the line (turn) it is mitred, up to 120 degrees, and a note names a corner too close to an end or another for its width; the line must have heights (vertical), as IFC sweeps along a line in space only. Since catalogue 1.98.0 shape.alignment.sections gives a shape that changes along the line, such as a road that widens or leans into a curve: a list of {distance, outline}, the distances in metres along the line rising by at least 0.01 m, and each outline the corners [x, y] in metres across the line there, x to its left and y up, as many in every section and in the same order round. Since catalogue 1.104.0 a corner [x, y, tx, ty] starts an arc by [tx, ty] to the next one, at the same corner in every section, and holes are outlines inside the polygon, as many in every section, such as a culvert's or a tunnel's; the arcs are drawn as straight pieces of at most 7.5 degrees each, with a note, since programs do not draw a profile with arcs along a line. Since catalogue 1.105.0 that holds for every profile swept along an alignment: a circle, a tube, a polygon with arcs and a section with rounded corners. From one section to the next each corner goes evenly. Give profile polygon and leave outline, from and to null, as the first and the last section say where it begins and ends. It follows the line, at the same distances, when that is changed, and its volume is reckoned exactly; that it was made after a line's widths is not kept in the file. Since catalogue 1.55.0 the profile along shape.path may be a polygon: outline is then its corners [x, y] in metres in the plane across the path, x to the left of the way the path runs and y up, and the path runs through [0, 0], so an outline drawn from its corner keeps that corner on the path; its volume and surface are in its base quantities. Since catalogue 1.55.0 too shape.path is for any class create_element makes a body for, such as IfcColumn, IfcFooting (a strip footing), IfcRailing, IfcPlate, IfcBuildingElementPart, IfcFurniture, IfcGeographicElement (a hedge) or IfcImpactProtectionDevice, but not a wall, a slab, a roof, a door, a window, a curtain wall, a stair, a ramp or a flight of one, an assembly, a virtual element or reinforcement, which have a form or a tool of their own. Since catalogue 1.67.0 shape.line says which part of a straight, lying profile (along x) lies on the line through at and z: its top, middle or bottom (null is middle). For a profile of a type it is written as the CardinalPoint of the IfcMaterialProfileSetUsage. Since catalogue 1.71.0 it goes with path as well: the path is then the line along the profile's top, middle or bottom, square to the path where it slopes. Since catalogue 1.73.0 wall in railing makes a handrail along a wall, one IfcRailing HANDRAIL with its brackets: path is the points along the wall's face, [x, y], or [x, y, tx, ty] where an arc by [tx, ty] goes to the next point, side (left or right) the side of the path the rail lies on, distance the metres of air between the wall and the rail (null: 0.05), start and end how each end stops (wall: it turns in to the wall, floor: down to the floor, open: straight off; null: wall) and rise the metres its last point lies above its first, such as beside a ramp (null: 0); height is the top of the rail above z (null: 0.9), rail its diameter (null: 0.04) and spacing the most between two brackets (null: 1, 0: none). get_parameters reads them and edit_element changes them. Since catalogue 1.84.0 shape.outline takes corners [x, y, tx, ty], where the side to the next corner is an arc by [tx, ty], as create_slab's does: an element with rounded corners, a round end or a curved side, also along a path or an alignment. Since catalogue 1.84.0 nosing in stair is how far each tread board reaches out over the one below, in front of its riser (metres; null: none), for a stair with tread_thickness and straight flights; tread_length stays the metres from riser to riser, and NosingLength is in Pset_StairFlightCommon and, in IFC4 and later, Pset_StairCommon. Since catalogue 1.86.0 nosing also goes with a solid flight, whose risers then lean out from their feet so that each tread begins that far in front of the riser below it, and with spiral and winding stairs, whose front edges lie as far in front of their risers and parallel to them; it is at most a spiral's inner radius. Since catalogue 1.102.0 storey may also name the site (its name, GlobalId or ref) for what lies in the ground or the plot, such as an IfcBorehole with its strata as parts: at and z are then in the site's plane, and the element is contained in the IfcSite. With type, a type made of parts (define_type_from_element) gives the element its parts, each placed as in the type and drawn by its own type; the element then has no shape of its own.

Arguments: `storey` (text | null), `ifc_class` (text), `predefined_type` (text | null), `object_type` (text | null), `type` (whole number | text | null), `name` (text | null), `at` ([x, y] | null), `z` (number | null), `rotation` (number | null), `shape` (object | null), `stair` (object | null), `curtain` (object | null), `ramp` (object | null), `railing` (object | null), `part_of` (whole number | text | null), `host` (whole number | text | null), `nested_in` (whole number | text | null), `ports` (object | null).

Limits: `text_length` 200 characters, `min_outline_corners` 3, `max_outline` 500, `max_depth` 200 m, `type_tolerance` 0.0005 m, `min_risers` 2, `max_risers` 60, `max_ramp_length` 100 m, `max_railing_height` 3 m, `curtain_min_length` 0.3 m, `curtain_max_height` 200 m, `curtain_max_bays` 100, `curtain_max_rows` 40, `curtain_max_panels` 200, `curtain_min_panel` 0.05 m, `part_name_length` 60 characters, `path_max_points` 100, `max_cross_sections` 500, `max_section_holes` 20.

## create_spaces

Make the rooms the walls enclose into spaces.

Create the rooms the walls enclose as spaces (IfcSpace), from the topology of the model as it stands at this step, so that walls created earlier in the change set count. Each space gets the room's outline extruded to its height, is aggregated in its storey, gets Qto_SpaceBaseQuantities, and gets space boundaries to the walls along its edge and to the doors and windows in them (a door created later in such a wall joins them). storey is the storey's name; null makes every room on every storey with rooms, and then rooms must be null. rooms lists the rooms: each by at, an [x, y] point inside it in metres in the storey's plane, or by index, its index in get_topology, or by outline (the other two null), with name from the room programme (such as Kitchen) and long_name or null; null makes every room, named Room 1, Room 2 … in the person's language. Give each listed room a number, unique in the building (such as the storey's number and two digits: 101, 102 … on Plan 1): the number becomes the space's Name, the name its LongName and long_name its description; with number null the name is the Name and long_name the LongName. room_type is the room's type when the brief gives one (such as Bedroom), written as ObjectType with PredefinedType USERDEFINED; null when not given. A room that a space covers already is left out. height is metres (null: up to the next storey, or the walls' height on the top storey). Answers one ref per listed room, in order; with rooms null the spaces get no refs. Since catalogue 1.29.0 the space reaches the walls' inner faces, as IFC defines a space and its floor area: its outline is the room the walls' axes enclose less the walls' bodies, so that its body does not overlap them, and its Qto_SpaceBaseQuantities are measured on that outline (GrossFloorArea and NetFloorArea alike, GrossPerimeter along the faces, the volumes of the body); before, the outline and the gross quantities followed the walls' axes. The topology (get_topology) still reads the rooms from the axes. A space follows a wall along it that moves or changes its thickness to its new face, also one drawn to the axes before. Since catalogue 1.48.0 a courtyard is no room: a closed area that lies inside the building with nothing above it (no slab, roof, covering or plate) while something covers every other room of the storey, or that an external space stands in. It gets no space with rooms null, which a note says, the walls and doors along it are external, and the topology lists it under courtyards. A listed room with external true (null: false) becomes an outdoor space, such as a courtyard or a light well (EXTERNAL, in IFC 4.3 IsExternal in Pset_SpaceCommon), and its area is a courtyard from then on. Since catalogue 1.50.0 a listed room may be drawn by its own outline, [[x, y], ...] in metres in the storey's plane, where the walls close none or there are none: its corners are the room's own edge, inside the walls, and nothing is taken off it. The walls, slabs, doors and windows that stand along it bound it. It may not overlap another listed room or a space of the storey. Since catalogue 1.67.0 walls made in the same change set are joined to each other before the rooms are read. Since catalogue 1.86.0 a corner of a room's outline may be [x, y, tx, ty]: the side from it to the next corner is then a circular arc by the point [tx, ty], as create_slab's outline has it, and the space's profile and quantities follow the arc exactly; a space with arcs is not fitted to walls that move, which a note says.

Arguments: `storey` (text | null), `rooms` (list of object | null), `height` (number | null).

Limits: `text_length` 200 characters, `max_rooms` 200, `room_number_length` 60 characters, `max_outline` 500.

## split_space

Give each room its own space when a wall divides a space.

Make one space for each room of a space (IfcSpace) that walls now divide, as after create_wall across a room, also earlier in the same change set. id is the space. Its largest part keeps the space with its GlobalId, number, name, properties, classes and relations, so that whatever names it still finds it; two parts of the same area are told apart by their place. Every other part becomes a new space between the same heights, in the same storey, indoors or outdoors as the old one is, and under what the old one is under: its zones, groups, systems and assets, tasks, cost items, requests, orders, permits and actors, and its classes, documents and objectives. A cost item that follows a quantity of the space follows that of each part. rooms names the new spaces, the largest first: number (unique in the building) becomes the space's Name and name its LongName, and with number null the name is the Name; a room with both null, one not listed, and all of them with rooms null get the next number that is free after the old one's (101 gives 102, Kitchen gives Kitchen 2). The old one's properties and type are not copied to a new space, since only the person knows what the room is. Furniture and other elements in the space follow the part they stand in; floorings, ceilings and wall finishes are divided, the other part getting its own of the same type; the outlines run along the walls' faces, and Qto_SpaceBaseQuantities and the space boundaries are made for each. The walls must divide the space from edge to edge; a room separation line (create_separation_line) divides it too. A space whose body is not one outline extruded straight up is refused. create_wall does not do this by itself: a note of the change set says when a new wall divides a space, and the person decides. Answers one ref per listed room, in order; with rooms null the new spaces get no refs.

Arguments: `id` (whole number | text), `rooms` (list of object | null).

Limits: `text_length` 200 characters, `max_rooms` 200, `room_number_length` 60 characters.

## join_spaces

Make rooms one space when the wall between them is gone.

Make two spaces (IfcSpace) or more one, when no wall parts them any more, as after delete_elements on the wall between two rooms, also earlier in the same change set. ids names the spaces; all that lie in the room must be named. The largest keeps its GlobalId, number, name, properties, classes, zones and height, and gets the whole room; the others are deleted with their properties. Furniture and other elements in them move to it. Its flooring and ceiling reach over the whole room when the others' are of the same type; those of another type keep the part they cover and move to it. Qto_SpaceBaseQuantities and the space boundaries are made anew. Spaces that a wall still parts, on different storeys, or in a room whose walls do not close are refused. Deleting a wall does not do this by itself: a note of the change set says when rooms have become one, and the person decides.

Arguments: `ids` (list of whole number | text).

Limits: `max_ids` 500.

## fit_spaces

Fit rooms to the walls round them as they stand now.

Draw spaces (IfcSpace) anew to the walls round them as they stand now, as after a merge in which both sides moved walls of the same room, or in a file from another program whose rooms did not follow its walls. ids names the spaces. Each gets the outline inside the walls' faces that create_spaces would give it, between its own floor and top, and keeps its GlobalId, name, number, properties, classes, zones, height and what it contains; Qto_SpaceBaseQuantities is measured on the new outline and the space boundaries are made anew. A note says the new area, the old one and the difference. Floorings, ceilings and wall finishes keep their outline, which a note says; update_coverings with the same ids fits them. Nothing is guessed: refused, with why, is a space whose walls do not close a room (with the open wall ends near it), one that lies in one room with another space (join_spaces, or draw the wall between them), one that walls now part into several rooms (split_space), one that is a storey's gross area (GFA), and one whose body is not one outline extruded straight up. When one of ids is refused none is changed. A space that fits already is left alone, which a note says. Walls moved with edit_element or transform_elements take their rooms along by themselves, so this is not needed after them.

Arguments: `ids` (list of whole number | text).

Limits: `max_ids` 500.

## set_properties

Set properties of one property or quantity set on elements, types, materials or profiles.

Set properties in one property set (pset) on elements or types (ids: ids or refs): properties is a list of {name, value} with string, number or boolean values. Use IFC's own sets first (Pset_… for properties, Qto_… for quantities, such as Pset_WallCommon): the app checks them against the schema's templates when the change set is applied, so give the template's property names; a boolean is true or false, a measure a number without its unit (40, not "40 dB"; lengths in metres, areas m², volumes m³, angles degrees, other measures in the file's units, such as kelvin), an enumeration one of its values. A set of your own must never start with Pset_ or Qto_: name it country-origin-project_Name (such as SE-ACME-42_Acoustics), its properties in PascalCase without å, ä or ö, and its values without units. Never set IsExternal on walls, doors, windows or roofs, which the app sets from the topology, nor the base quantities, which it computes. Missing sets are created. Since catalogue 1.26.0 a set whose template the project library holds (define_pset_template) is checked against that template as the Pset_ sets are, only on the classes the template applies to, and related to it by an IfcRelDefinesByTemplate. Status in an element's common set (Pset_WallCommon and the like) is IFC's enumeration (PEnum_ElementStatus: NEW, EXISTING, DEMOLISH, TEMPORARY, OTHER, NOTKNOWN, UNSET) in any case, and since catalogue 1.33.0 a Status or LoadBearing it writes stays, also on an element whose create step in the same change set gave another. Since catalogue 1.41.0 a value is of the kind its template names, and a set of your own takes each kind too: a single value as above (a complex number, IfcComplexNumber, as [real, imaginary]); an enumeration one of its values, or a list of them for several; a bounded value {"lower": ..., "upper": ..., "set_point": ...} (at least one of them, since catalogue 1.76.0 a set_point alone too, the lower not above the upper; no set_point in IFC2X3); a list {"list": [...]} of values of one kind; a table {"defining": [...], "defined": [...]}, two lists of equal length, each defining value once; a reference {"material": name or STEP id} to a material of the model, or {"reference": STEP id} to an entity of the model that IFC lets a property name (a person, an organization, a document or library reference, a time series ...), of the template's class; nothing is made for a reference, so name only what the model has. A complex property {"properties": {name: value}} is written whole, each value of its own template's kind, one level deep. A value of another kind than the template's is refused, naming the template. Since catalogue 1.41.0 the set may also go on materials (materials: their names, each naming every material of the name, or STEP ids) and profiles (profiles: their ProfileNames or STEP ids), beside or instead of ids: a Pset_ set only where its template applies (Pset_MaterialCommon, Pset_MaterialThermal ... on materials, Pset_ProfileMechanical ... on profiles), and never a Qto_ set; a material's and a profile's sets are refused on elements. IFC2X3 writes a material's set as an IfcExtendedMaterialProperties and has no sets on profiles, which is refused.

Arguments: `ids` (list of whole number | text), `materials` (list of text | whole number | null), `profiles` (list of text | whole number | null), `pset` (text), `properties` (list of object).

Limits: `max_ids` 500, `text_length` 200 characters, `property_value_length` 1000 characters, `max_property_values` 250.

## set_classification

Classify elements with a class of a named classification system.

Classify elements (ids or refs) with a class of the classification system the person names; never assume a system. The IFC class with its PredefinedType is the classification itself (choose it with search_ifc_class); this adds a system on top. system is that system's name, name the class name, code its code and uri its address (for a bSDD class its uri). Written as an IfcClassificationReference under the system's IfcClassification, shared only when the system, the code and the uri match. parents (since catalogue 1.3.0) are the classes above it, from the top of the system down, each {code, name, uri} with a code or a name: the class then hangs in the system's hierarchy, each parent the system's class of its code (of its name without one), found or made; null or left out hangs it under the system. Give parents only as the system or the person gives them. edition, source and dictionary_uri describe the system (its edition, its publisher and the dictionary's address) and are written on its IfcClassification; the same system with another edition or dictionary_uri is another IfcClassification. search_bsdd finds a class in a free bSDD dictionary: take its dictionary as system with its edition, source and dictionary_uri. Never invent a code or an edition; null when not known. materials (since catalogue 1.4.0) are names of the model's materials: the class goes on every material of each name too, written as an IfcExternalReferenceRelationship from the same IfcClassificationReference (IFC2X3 has no place for it, which a note says). profiles (since catalogue 1.18.0) are names (ProfileName) of the model's profiles, such as a beam's or a column's section: the class goes on every profile of each name the same way. Give ids, materials, profiles or a mix. Since catalogue 1.51.0 system_description (such as the licence the person uses the system under, in the person's words) is written as the IfcClassification's Description and description (the class's definition) as the IfcClassificationReference's, each at most 2000 characters; one given replaces the one there, which a note says, and null leaves it. IFC2X3 has neither, and a note says that they were left out. Never copy a definition the person has not given.

Arguments: `ids` (list of whole number | text), `materials` (list of text | null), `profiles` (list of text | null), `system` (text), `name` (text), `code` (text | null), `uri` (text | null), `edition` (text | null), `source` (text | null), `dictionary_uri` (text | null), `parents` (list of object | null), `system_description` (text | null), `description` (text | null).

Limits: `max_ids` 500, `max_parents` 16, `text_length` 200 characters.

## remove_classification

Take a class of a named classification system off elements or types.

Take a class of a classification system off elements or types (ids or refs): the class with the code when code is given, else the class named name, else every class of the system. system is the system's name as the element's classes give it; never assume a system. Only a class the element itself has goes: a class its type gives stays with the type, so give the type's id to take it off there. A class nothing else has any more is removed from the model; the system stays. materials (since catalogue 1.4.0) are names of the model's materials, and profiles (since catalogue 1.18.0) names (ProfileName) of its profiles, whose class of the system goes the same way. Give ids, materials, profiles or a mix.

Arguments: `ids` (list of whole number | text), `materials` (list of text | null), `profiles` (list of text | null), `system` (text), `code` (text | null), `name` (text | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## assign

Move elements to a storey, give them a material, or both.

Move elements (ids or refs) to a storey (by name) and/or give them a material (by name, created when missing). Either may be null. category is the material's IFC category (concrete, steel, aluminium, block, brick, stone, wood, glass, gypsum, plastic or earth), given with the material when known, else null. Since catalogue 1.48.0 container names any spatial element instead of a storey (storey null then): the building for what belongs to no one storey, such as a lift, the site, a space or a part of a facility, by its name (a storey also as building/storey), GlobalId, id or ref. The elements stay where they stand; a part of a whole and an opening are refused, as they are where their whole or wall is.

Arguments: `ids` (list of whole number | text), `storey` (text | null), `material` (text | null), `category` (text | null), `container` (text | whole number | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## set_material

Give a material of the model its category, its density or the library resource it stands for.

Facts of the model's material of that name (every material of the name): category is its IFC category (concrete, steel, aluminium, block, brick, stone, wood, glass, gypsum, plastic or earth) and replaces the one it has; density is kg/m³, written as Pset_MaterialCommon.MassDensity; resource is the entry of a library or database the material stands for, such as a building product of a climate database: library is the library's name, version and date (YYYY-MM-DD) its edition, library_uri its address, code the entry's identifier in it, name the entry's name and uri its own address. A resource replaces the material's earlier one from the same library. Give at least one of category, density and resource, the others null. Never invent a resource, a version or a density; take them from the library. Since catalogue 1.32.0 rename gives every material of the name a new name, refused when another material has it, and description its IfcMaterial.Description (an empty text clears it; IFC2X3 has none, which a note says), so that a specification another program wrote into a material's name, such as Concrete C30/37 XC4, can move into its description. Give at least one of category, density, resource, rename and description.

Arguments: `material` (text), `category` (text | null), `density` (number | null), `resource` (object | null), `rename` (text | null), `description` (text | null).

Limits: `text_length` 200 characters.

## edit_element

Change a wall, slab, room's height, opening, door, window, roof, stair, terrain, column, beam, plate or footing in place, keeping its GlobalId.

Change an existing element in place, keeping its GlobalId: id is its id, GlobalId or ref, and every other field is null to keep it. A wall takes start and end ([x, y] metres in its storey's plane), thickness, height and type; its openings keep their place along it while its direction stays the same (else their offset from its start), the app joins it anew with the walls it meets, and the spaces along it follow the rooms the walls then enclose (the report names one they no longer enclose). A slab takes outline (its [x, y] corners in metres), thickness and type, its top staying where it is. An opening, or the door or window in it, takes offset (metres from the wall's start), width, height and sill; the opening and its door or window change together and must stay within the wall. A roof takes pitch, overhang and base (the eaves' height above the storey), and its roof slabs follow. Any element takes name. A typed wall or slab takes its thickness from its type, so give another wall or slab type (define_type) to change it. get_parameters reads an element's current measures. Change elements with this instead of deleting and recreating them. A mitred end of a wall stays mitred where that end and the wall's direction stay, and is cut square where it moves (catalogue 1.48.0; join_walls mitres it again). A straight wall also takes slant, the degrees it leans toward its left (negative toward its right, 0 upright; catalogue 1.48.0), and its openings, doors and windows lean with it. A curved wall also takes through, a point its arc goes by between start and end (catalogue 1.48.0); an end moved alone keeps how far the arc turns. A straight wall takes no through, nor a curved one slant. Since catalogue 1.48.0 a roof also takes outline, its [x, y] corners in metres without the overhang, and pitches, a pitch for each side of its outline in order, null for a gable, as create_roof's; a roof whose sides differ needs pitches with a new outline. The IfcRoof and its slabs keep their GlobalIds, a slab is added or taken away where the faces are more or fewer, roof lights stay where they lie in the plan and dormers where they stand; a new outline that changes the face under a dormer is refused. A gambrel or mansard roof takes pitch for its upper faces, and lower_pitch and break as create_roof's, but not pitches; its ridge keeps its direction. A roof over a rectangle along its own x and y takes a new pitch or overhang with its dormers: each keeps its measures, its place along the eaves and its front wall with the window, and its roof and cheek walls reach to the new face; one that does not fit there is refused. A slab whose top slopes takes outline (over the same plane), thickness and type as a level one, and slope as create_slab's makes any slab's top slope that way (catalogue 1.48.0). An opening in a slab takes outline, its corners in metres in the storey's plane, and a recess, in a slab or a wall, depth, metres from the face it is cut from. A stair of create_element takes start (alone it moves the stair, whose direction stays), end (a straight one's; the run is shared between its treads), width, base (its foot's height above the storey) and stair, its other measures as create_element's, null to keep: risers or riser_height alone keeps the rise, landing 0 takes the top landing away and turn straight the turn. The stair and the flights and landings it still has keep their GlobalIds; a railing along it does not follow. A terrain takes heights, [x, y, z] points in metres in the project's plan and height: a point the ground has there is moved to the height, else one is put in (catalogue 1.48.0). A slab also takes top, its top's height above the storey (catalogue 1.48.0). Since catalogue 1.50.0 a wall also takes base, its foot's height above the storey: its top stays unless height is given with it, and its openings stay where they are, so none may lie below the new foot. And any other element whose body is one profile extruded at right angles to it, standing or lying level (a column, beam, member, plate, footing, pile, covering and the like), takes shape: the sizes of its profile that change, or with profile another profile with its sizes, and depth, its height or length, null for what stays (x across and y up a lying one, as in create_element). A standing one grows from its foot and takes base, its foot's height above the storey, and a polygon's outline, its corners in the storey's plane; a lying one grows from its start and takes start and end, the ends of its axis in the storey's plane, and base, its axis's height. New sizes without section take the old designation off. A profile that is its type's, a thickness its type's layers give and a shape mapped from its type are the type's to change (edit_type, change_type); one that slopes or runs along a path, and parts of a curtain wall (edit_curtain_wall), stair, ramp or roof, are refused. A slab also takes falls, create_slab's {drains, fall, depth, underside}: its top falls toward the drains from edges that stay where its top was, whether it was level, sloped or had falls; outline, thickness and type then keep the falls, and level true makes it level at its edges' height again. A slab whose type has layers may have a level underside since catalogue 1.130.0, and has then no layer set usage; one with a recess takes no falls. A curved wall takes straight true: it runs straight from its start to its end, given or not, and its openings, doors and windows keep their size and the share of its length they stood at. Since catalogue 1.51.0 stair takes tread_thickness, riser_thickness and stringers too: 0 for tread_thickness makes the flights solid, 0 for riser_thickness opens the stair, and stringers.sides none takes the stringers away; the flights and stringers that stay keep their GlobalIds. Since catalogue 1.52.0 stair takes spiral and winders as create_element's, what is not given of spiral kept; winders 0 gives the turn its landing back, more_turns (catalogue 1.128.0) replaces the turns after the first and [] takes them away, and turn straight makes it one straight flight. The foot stays when a stair becomes a spiral or stops being one, though start is a spiral's centre. Since catalogue 1.52.0 shape takes outer_fillet, the outer corners' radius of rectangle_hollow, and edge_radius, that of the ends of an l's legs. Since catalogue 1.67.0 follow true takes along the walls joined to a wall whose start or end changes: an end drawn out along the wall's own line moves the wall it meets in a corner, with what that one is joined to, and an end taken elsewhere takes the corner there with every wall that ends in it; what ends against the side of a wall that turns reaches its new line. Since catalogue 1.67.0 shape.line moves the line of a lying element to its profile's top, middle or bottom, which base then counts to, while the element stays where it is; get_parameters gives the line it has. What is on the line stays there when the profile gets another height. Since catalogue 1.72.0 what is nested in a roof or its slabs keeps its place in the plan and follows the face it sits on, and moves over to the slab there now when its own goes. Since catalogue 1.72.1 the ports at the ends of a pipe, duct, cable or other element of one extruded profile go with the end they are at when its length, start, end or base changes; follow true then takes what is connected to that end along through the network, as transform_elements does since catalogue 1.75.0: what does not lie along the move goes along whole, the first segment that does gets longer or shorter, and the step is refused where the move reaches what keeps its place or a loop comes round to an end that does not move alike; without it a note tells what no longer meets. Since catalogue 1.76.0 a segment that turns gives a round bend at its ends the new angle and gets a bend where it ran on in one line with the next; a tee, a transition or a valve there refuses it. Since catalogue 1.73.0 a handrail along a wall (create_element's railing.wall) takes railing, with path, height, rail, spacing and wall as there and null for what stays; the rail and its brackets are drawn anew, and the IfcRailing keeps its GlobalId. Since catalogue 1.73.0 the outline of a slab, of a flat or shed roof and of an opening in a slab takes corners [x, y, tx, ty] with an arc by [tx, ty] to the next corner, as create_slab does. Since catalogue 1.73.0 through on a straight wall bends it along the arc by that point, with its GlobalId, type, layers, property sets and openings; each opening keeps its size, and its middle the share of the length it lay at. Since catalogue 1.76.0 a round opening or recess, in a wall or a slab, takes diameter (metres) instead of width and height, about its centre unless offset or sill says otherwise. Since catalogue 1.81.0 a railing along a stair (create_element's railing with path null) takes railing, with height, rail, spacing, panel (0 takes the panels away), sides, inset, start and end, how its rails end at the stair's foot and top: floor, wall or open; get_parameters gives them, with the kind stair_railing. A stair that changes takes its railings along. What is nested in an ordinary slab keeps its place in the plan and follows the face it sits on as in a roof; what lies along a slope turns with it, and what hangs plumb stays plumb. Since catalogue 1.84.0 follow also gives the last segment before what keeps its place an offset with two bends, as transform_elements does; the outline of a standing polygon takes corners [x, y, tx, ty] with an arc by [tx, ty] to the next corner; and stair takes nosing (0 takes it away). Since catalogue 1.86.0 nosing also goes with a solid flight, whose risers then lean out from their feet so that each tread begins that far in front of the riser below it, and with spiral and winding stairs, whose front edges lie as far in front of their risers and parallel to them; it is at most a spiral's inner radius. Since catalogue 1.102.0 a wall that a roof cuts (extend_walls) keeps the cut with a height of its own: the top is level there and follows the roof where the roof is lower. A height above the highest point the roof leaves, and a length along the wall's line that does not fit under the roof, are refused; uncut true takes the cut and the connection to the roof off, alone or with a height. get_parameters gives the most height as cut. Since catalogue 1.107.0 a curved wall that a roof cuts is edited in the same way, and a wall bent with through or made straight is fitted under its roof again. Since catalogue 1.109.0 the outline of a slab, or of a standing element, whose profile has holes keeps the holes where they are, and is refused where one of them would come outside the new outline or touch its edge; get_parameters gives them as holes. Since catalogue 1.131.0 a room (an IfcSpace whose body is one outline extruded straight up) takes height, metres from its floor: its volumes, its other quantities that follow the height and its boundaries go along, and it keeps its GlobalId. Its walls, ceiling and other coverings stay, and a note names the coverings that keep the old height (update_coverings fits them; with under_slab true when the room became higher). When a slab is made or moved so that rooms below reach into it, a note says how far and the height that ends under the slab: give the rooms that height when the person wants them to. Since catalogue 1.132.0 the walls that extend_walls connected to a roof follow it when the roof's pitch, outline, base or another measure changes: each keeps its GlobalId, openings, joins and a level top of its own below the roof, and a note names them. A wall that cannot follow, as when an opening in it would reach above the roof, keeps its shape, and a note says why and gives the extend_walls step that fits it. Since catalogue 1.133.0 the walls connected to a slab follow it in the same way when its thickness, top, outline or type changes, and the walls connected to a roof or a slab follow it when it is moved, turned or mirrored, unless they move with it or the same change set gives them another height. Since catalogue 1.141.0 slabs, openings, doors and windows that another program drew are changed too. A slab whose body is one outline of straight edges and arcs extruded straight up or down, as create_slab draws it and as Revit and ArchiCAD write level slabs, takes outline, thickness, top, slope, falls and type; one of only faces (rebuild_as_extrusion first makes one that is a prism an extrusion), one cut by another program, one that stands on edge and one that slopes with its edges at right angles to its top are refused with the reason. A door or window whose shape is its type's or another program's takes width, height, offset and sill with its opening: its panes and leaves grow, while its frame, lining and handle keep their sizes, and a door's handle its height above the floor. The other doors and windows of its type keep their size and shape: it gets a copy of the type of its own, with the new size in its name, or the type that is already alike, which a note says; when it is alone of its type the type changes, and a type that has several sizes gets one more shape. Give each door or window that is to change. Refused with the reason: one that fills no opening, an opening that is not a rectangular box through a straight, upright wall, a wall of another program that is cut along a roof, one made of parts, and a form with a slanting or curved edge where it would grow. A plan drawing that cannot follow, such as a door's swing, is taken off, which a note says; create_plan_symbols draws one. Sizes that another program wrote as properties are left, and a note names them.

Arguments: `id` (whole number | text), `name` (text | null), `start` ([x, y] | null), `end` ([x, y] | null), `thickness` (number | null), `height` (number | null), `type` (whole number | text | null), `outline` (list of [x, y] | null), `offset` (number | null), `width` (number | null), `sill` (number | null), `pitch` (number | null), `overhang` (number | null), `lower_pitch` (number | null), `break` (number | null), `base` (number | null), `slant` (number | null), `through` ([x, y] | null), `pitches` (list of number | null | null), `slope` (object | null), `depth` (number | null), `diameter` (number | null), `stair` (object | null), `heights` (list of [x, y] | null), `top` (number | null), `shape` (object | null), `falls` (object | null), `level` (true or false | null), `follow` (true or false | null), `straight` (true or false | null), `uncut` (true or false | null), `railing` (object | null).

Limits: `text_length` 200 characters, `min_outline_corners` 3, `min_wall_length` 0.01 m, `roof_max_pitch` 75°, `type_tolerance` 0.0005 m, `wall_max_slant` 45°, `wall_max_arc_radius` 1000 m, `roof_max_sides` 100, `slab_max_slope` 60°, `max_outline` 500, `terrain_max_heights` 100, `max_depth` 200 m, `slab_max_drains` 50.

## transform_elements

Move elements by a displacement in their storey's plane.

Move elements (ids or refs) by dx, dy, dz metres in their storey's plane. A door or window moves with its opening and must stay within its wall; to slide one along its wall, edit_element with offset is better. In a curved wall a door, a window or an opening that moves without its wall is laid along the wall's arc where its middle then stands, turned with the wall; give dx and dy to a point on the wall's line, since the step is refused when the middle would leave the wall's thickness, and the error names the offset of the nearest place that holds it, for move_opening. A moved wall takes its doors and windows along, is joined anew with the walls it then meets, and the spaces along it follow the rooms the walls then enclose; the report names a space they no longer enclose, which keeps its outline until the person decides. The site, the building and the storeys are never moved: their place and heights are the whole project's. Since catalogue 1.67.0 follow true takes along the walls joined to a wall that moves: each is drawn out or cut along its own line to where the moved wall then stands, and a moved wall's own ends stay on the lines of the walls that hold it, so that corners stay closed and rooms whole. A wall moved alone that others hold at both ends moves only across itself. A move that would leave nothing of a joined wall is refused. Since catalogue 1.72.0 follow true also takes along what is connected through ports to a pipe, duct or cable, a fitting or equipment that moves. Since catalogue 1.75.0 the move goes on through the network from port to port: fittings, valves and segments that do not lie along the move go along whole, and the first segment that lies along it takes it up by getting longer or shorter; what is beyond stays. A straight pipe with a slight fall takes up a level move with its other end staying, and a note names every pipe whose fall changed, from what to what in per mille. The step is refused, and nothing changes, when the move reaches equipment, a terminal, something nested in or filling what stays or something another organisation answers for (assign_actor; its own, else its systems'), when a segment would be shorter than its connections allow, and when a loop would have to go two ways; name what is in the way in ids too, or move less. The notes name what went along and what became longer or shorter. Without follow (null) only what is named moves, and a note names the connected elements that no longer meet. Since catalogue 1.84.0 a move that reaches equipment, a terminal or something nested in or filling what stays is not refused when the last straight segment before it can take it up: the segment keeps that end and gets an offset, two round bends (create_fitting's, their radius three times half the segment's width) with a piece between them, each bend turning 90 degrees or, where there is no room for that, 60, 45, 30, 22.5 or 15. The segment is then three; the first keeps its GlobalId, each keeps what lies on it, insulation too, and a note names it. Without room for an offset the step is refused as before.

Arguments: `ids` (list of whole number | text), `dx` (number | null), `dy` (number | null), `dz` (number | null), `follow` (true or false | null).

Limits: `max_ids` 500.

## delete_elements

Delete elements with what depends on them.

Delete elements (ids or refs) with what depends on them. Since catalogue 1.28.0 that includes the coverings of a space or an element (those a space contains, and those an IfcRelCoversSpaces or IfcRelCoversBldgElements relates to it), as it includes the parts of a whole. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. Since catalogue 1.33.0 a drawing (create_drawing) is refused: remove_drawing removes it with its group, labels and documents; a deleted element leaves the drawings that showed or labelled it. Since catalogue 1.35.0 a phase (create_phase) or its work schedule is refused: remove_phase removes a phase with its dates, sequences and assignments; a deleted element leaves the phases it was in. Since catalogue 1.47.0 contents says what becomes of what a site, a building, a storey, a space or another spatial element holds, and of the parts of a whole: delete, everything goes with it, all the way down, or move, it is put in container and stays where it stands in the world. container (with move only) names a spatial element by its name (a storey also as building/storey), GlobalId, id or ref; null is the nearest that may hold it: for a space its storey, for a storey the storey of the same building nearest in height, for a whole the whole or the container it is in. Where IFC does not allow it (such as a storey under a site) the step is refused. A spatial element that holds something is refused without contents (null), since its contents would be left without a container; the parts of a whole and the coverings of a space then go with it, as before. Ask the person which they want before giving contents. Since catalogue 1.48.0 ids may also name materials, documents and their references, classes, classifications and library references (by STEP id): each goes with the references under it and with what gave it to elements, types and materials, which a note counts, a material with its properties and style; a material in a layer set, a profile set, a constituent set or a list is refused until the type or the element has another, and a drawing's document belongs to its drawing. Since catalogue 1.58.0 ids may also name, by STEP id, any other record that is broken (an attribute its class requires is missing) when nothing refers to it, such as an IfcShapeRepresentation without context and items; one that something refers to is refused with what refers to it, and so is one that is whole. A cost item goes with the cost items nested in it; the items of a deleted cost schedule stay, and a note names them. Since catalogue 1.68.0 a drawing's label that names only what is deleted goes with it. Since catalogue 1.91.0 a note names each task (its name and GlobalId) of an ACTUAL work schedule, such as an event of a logbook, that loses a part: a part taken down in reality is better given the status DEMOLISH (set_status), so that what was done still has it.

Arguments: `ids` (list of whole number | text), `confirm` (true or false | null), `contents` (text | null), `container` (text | whole number | null).

The app's own argument: `opening` (text | null). The hole in the wall is deleted with the door or the window that alone filled it, on every way into the app, and the answer says so. `keep` leaves the hole, `delete` or null takes it. Other holes are never touched. The core does not have the argument: there the hole stays unless the opening is among `ids`.

Limits: `max_ids` 500, `text_length` 200 characters.

## set_site

Place the model on earth: the site's position and the map conversion.

Set the model's place on earth: the site's latitude and longitude in WGS 84 degrees (south and west negative), its elevation in metres above sea level, and, when the model is drawn in a projected coordinate system, the map conversion: crs is the EPSG code (such as EPSG:3006 for SWEREF 99 TM), eastings and northings the coordinates of the model's origin in metres, and rotation the angle in degrees from grid east (the map's x axis, along the eastings) to the model's X axis, counter-clockwise positive, as IfcMapConversion measures it (0 when null: the model's X axis points east and its Y axis north). crs, eastings and northings go together; site_name renames the site. For a building in Sweden prefer the local SWEREF 99 zone with RH 2000 heights as one compound code, EPSG:5846 to EPSG:5857 for the zones 12 00 to 23 15 in the order of EPSG:3007 to EPSG:3018 (such as EPSG:5850 for SWEREF 99 18 00 + RH 2000), when the eastings and northings are in that zone; coordinates in SWEREF 99 TM take EPSG:5845 (TM + RH 2000). Never convert coordinates between zones yourself: use the code of the coordinates you were given. vertical_datum is the height system of the elevation when the code does not give one (null: RH 2000 for EPSG:3006 to EPSG:3018). One call per model is enough: a second call replaces the first. IFC2X3 has no IfcMapConversion: since catalogue 1.47.0 the conversion and its CRS are written there as the property sets ePSet_MapConversion and ePSet_ProjectedCRS on the IfcProject, as buildingSMART's guide for georeferencing in IFC2X3 has them (before, they were left out with a note).

Arguments: `latitude` (number), `longitude` (number), `elevation` (number | null), `crs` (text | null), `eastings` (number | null), `northings` (number | null), `rotation` (number | null), `site_name` (text | null), `vertical_datum` (text | null).

Limits: `text_length` 200 characters, `max_latitude` 90°, `max_longitude` 180°, `vertical_datum_length` 60 characters.

## set_responsible_party

Name the organisation that answers for the model, with its role.

Set the model's responsible party: the organisation (company or authority) that answers for this model file, only as the person or the brief names it; never guess one, and never write a person's name. organization is its name; role its discipline in IFC's list: ARCHITECT, STRUCTURALENGINEER, MECHANICALENGINEER, ELECTRICALENGINEER, CIVILENGINEER, ENGINEER, CONSULTANT, COSTENGINEER, COMMISSIONINGENGINEER, PROJECTMANAGER, CONSTRUCTIONMANAGER, FIELDCONSTRUCTIONMANAGER, CONTRACTOR, SUBCONTRACTOR, SUPPLIER, MANUFACTURER, RESELLER, CLIENT, OWNER, BUILDINGOWNER, BUILDINGOPERATOR, FACILITIESMANAGER, USERDEFINED (MECHANICALENGINEER for heating, ventilation and plumbing), USERDEFINED with user_role the role's own name, or null when not given. designation is the short designation the project gives the party, such as A for the architect, and contact_role whom to contact there as a role, such as project lead; null when not given. Written in IFC as an IfcActor of the IfcOrganization with its IfcActorRole, assigned to the IfcProject. One call per model is enough: a second call changes the party.

Arguments: `organization` (text), `role` (text | null), `user_role` (text | null), `designation` (text | null), `contact_role` (text | null).

Limits: `party_text_length` 255 characters.

## set_document

Refer elements to a document outside the model, such as the detailed plan a site lies in.

Refer elements, types or the spatial structure (ids or refs) to a document that stays outside the model: location is its address (a URI such as https://...), identification its identity in its register (such as the plan's designation), name its title and description what it is; null when not known, and never guessed. Since catalogue 1.74.0 a field left out or null keeps what the reference has already, and an empty text takes it off. Give at least one of name, identification and location. Such as the detailed plan on the IfcSite: the plan stays a plan in its own standard, and the model only points at it. Written in IFC as an IfcDocumentReference related to the elements by an IfcRelAssociatesDocument (ItemReference for identification in IFC2X3, which has no description). The model's reference of the same identification, else of the same location, else of the same name, is changed in place, so a second call adds elements and changes the reference's fields. With remove true the reference comes off the elements given, and a reference on nothing any more is removed. Since catalogue 1.85.0 revision, created and revised (days, YYYY-MM-DD) write the document itself, for one whose issue matters, such as a letter with its day or the model as it was issued: an IfcDocumentInformation with its Revision, CreationTime and LastRevisionTime, which needs identification and, when the model does not have it, name. Each revision is a document of its own, found by its identification and revision (an empty text is none): elements that get one leave the document's others, one on nothing any more is removed, and a new one takes over the name, description, address and creation day it is not given. IFC2X3's has no location. With remove true the identification alone names it too when the model has no reference of it. Since catalogue 1.91.0 valid_from and valid_until (days) and purpose, what the document is for, write the document itself too, such as an inspection's certificate or a warranty; a new revision takes over the purpose but not the days, which are its own.

Arguments: `ids` (list of whole number | text), `name` (text | null), `identification` (text | null), `location` (text | null), `description` (text | null), `revision` (text | null), `created` (text | null), `revised` (text | null), `valid_from` (text | null), `valid_until` (text | null), `purpose` (text | null), `remove` (true or false | null).

Limits: `max_ids` 500, `document_text_length` 255 characters, `location_length` 2000 characters.

## set_group

Group spaces into a zone, such as a flat or a fire compartment, or elements into a system, such as a heating system.

Group elements (ids or refs) under a name: kind zone makes an IfcZone of spaces (IfcSpace, also spatial zones and other zones), such as a flat, a fire compartment or a tenancy; kind system makes a system of elements. predefined_type is the system's type in IFC's words when the brief gives it: a value of IfcDistributionSystemEnum (such as HEATING, VENTILATION, DOMESTICCOLDWATER, DRAINAGE, ELECTRICAL, LIGHTING, FIREPROTECTION) makes an IfcDistributionSystem of distribution elements (ducts, pipes, cables, terminals and the like), a value of IfcBuildingSystemEnum (such as LOADBEARING, OUTERSHELL, FENESTRATION, SHADING) an IfcBuildingSystem of elements; null makes an IfcSystem, and a zone takes null. long_name is the group's long name (LongName; IfcSystem and IFC2X3's zones have none, which a note says), or null. Written in IFC as an IfcRelAssignsToGroup, and for a system an IfcRelServicesBuildings to the buildings its members stand in. The model's zone or system of the same name is changed in place, so a second call adds members and changes the long name or type given. With remove true the members given leave the group, and a group without members is removed with its relations. Since catalogue 1.45.0 a distribution system also takes ports (create_port) as members, each directly in one distribution system at most; in IFC 4.3 a system of LOADBEARING, OUTERSHELL and the like is an IfcBuiltSystem, as IFC 4.3 deprecates IfcBuildingSystem, and the buildings are served by IfcRelReferencedInSpatialStructure, as it deprecates IfcRelServicesBuildings (spatial elements other than buildings that create_group gave the system stay). To make a group of another class, an empty group, a group in a group or one that serves a spatial element, use create_group. Since catalogue 1.48.0 id names the group instead (kind and name null then): a group of any class, also an empty one or one that shares its name, and kind group is a group of the class IfcGroup by its name, made when the model has none. Each member is checked against what the group's class groups, as create_group does, and such a group stays when its last member leaves, except in IFC2X3, which has no empty group and refuses it. set_group_parent puts a group in a group.

Arguments: `kind` (text | null), `name` (text | null), `ids` (list of whole number | text), `predefined_type` (text | null), `long_name` (text | null), `remove` (true or false | null), `id` (whole number | text | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## set_approval

Approve or release objects under a name, such as a control area released for construction, with a status, level and date.

Relate objects (ids or refs: elements, spaces, zones, storeys) to an approval (IfcApproval) by an IfcRelAssociatesApproval: name is the approval's name, such as Release of control area B2; identifier its identifier, such as a number in the project's register, or null; status its status in the project's words, such as Released, Approved or Not approved, or null; level its level, such as a maturity level (MMI 400) or the purpose it is approved for, or null; description a longer text, or null; date the day of the approval as YYYY-MM-DD, or null. IFC2X3 needs a date, and takes the name as the identifier when none is given. The model's approval of the identifier, or without one of the name, is changed in place, so a second call adds objects and changes the status, level, description or date given. With remove true the objects given leave the approval, and an approval that approves nothing is removed with its relations. requested_by and given_by (catalogue 1.74.0) are the organisations that ask for the approval and give it (RequestingApproval and GivingApproval; in IFC2X3 an IfcApprovalActorRelationship with that role), by name, the model's or new ones; null keeps, and an empty text takes one off. requested_by_person and given_by_person (catalogue 1.83.0), each {given_name, family_name} with at least one of them, are the person at that organisation (IfcPersonAndOrganization) or, without one, the person alone (IfcPerson); null keeps the one there unless the organisation becomes another, and {} takes the person off. A person is written only when the user typed one in a form of their own, never by an AI: who approved is the server's journal and signature. A control area is best a zone (set_group) whose GlobalId the approval names. objective (its name, id or ref) ties the approval to the requirement it answers, by an IfcResourceApprovalRelationship, and metric (its name, or its id where several have the name) to one of its metrics, so that each aspect of a requirement can be judged by itself: give each requirement, aspect and object an approval of its own, with an identifier of its own. null keeps what it is tied to and an empty objective unties it. IFC2X3 has no such relationship and refuses them.

Arguments: `name` (text), `identifier` (text | null), `status` (text | null), `level` (text | null), `description` (text | null), `date` (text | null), `requested_by` (text | null), `given_by` (text | null), `objective` (whole number | text | null), `metric` (whole number | text | null), `ids` (list of whole number | text), `remove` (true or false | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## append_type

Take a type from a library into the model, with its origin.

Copy a type of a library (an IFC file of types that the program applying the change set has opened, named by library) into the model: type is the type's GlobalId in the library, or its name when that is unique there. The type comes with its property sets, material, layers and representation maps (IfcOpenShell's append_asset) and keeps the library's GlobalId, so that it can be updated from the library later. Its origin is written in IFC as an IfcLibraryReference (Location the library's address, Identification the type's GlobalId, Name its name) related to the type by an IfcRelAssociatesLibrary. A type the model holds already is refused: update_type takes the library's newer version of it. The owner history, people and organisations of the library are not copied. A type made of parts comes with them and with the types they are of, each with its own GlobalId and origin; a type of a part that the model has already is used as it is, and a note says so when the library's is otherwise. Parts without a type, or with a shape of their own, are refused.

Arguments: `library` (text), `type` (text).

Limits: `library_length` 2000 characters, `text_length` 200 characters.

## update_type

Update a type in the model from the library it came from.

Make the model's type (id) as the library's type of the same GlobalId is now, in place and keeping its GlobalId: its attributes, property sets and material; the occurrences' layer set usages move to the new layers, and walls and slabs of the type are made anew to its thickness. Its library reference names the library's version afterwards. Its form follows the library's too, and the elements drawn by it, while an element with a shape of its own keeps that, which a note says. The parts of a type made of parts are moved, added, removed and given other types as in the library, and its occurrences follow but for what is their own, as in update_type_from_element; the types its parts are of are updated too when they came from the same library, and are otherwise kept, which a note says. A door or window type of another size is refused while doors or windows of it stand in openings, and so is a type of another class, or one made of parts where the other has a shape.

Arguments: `id` (whole number | text), `library` (text).

Limits: `library_length` 2000 characters.

## change_type

Give occurrences another type of their class.

Give elements (ids or refs) another type (type, an id or ref) of a class their own class takes, in place and keeping their GlobalIds: a wall drawn as create_wall draws it, and a slab whose body is one outline extruded straight up or down, whichever program drew it, take the type's layers and thickness, and other elements, whose shape is their own, the type alone. A door or window, whose shape is its type's, is refused: swap_fill gives it another door or window type in its opening. Written in IFC as the elements' IfcRelDefinesByType. Since catalogue 1.67.0 an element drawn with its type's profile, such as a column, a beam or a footing, gets the new type's profile, a footing keeping its top, and a covering or a roof slab the new type's thickness; a wall or a slab of another form takes a type as thick as its own alone, and a note names what kept its shape. An element whose type is made of parts, and such a type, are refused: create the element anew with the type.

Arguments: `ids` (list of whole number | text), `type` (whole number | text).

Limits: `max_ids` 500.

## purge_unused

Remove types, material sets, materials and profiles that nothing uses.

Remove what nothing in the model uses any more: types without occurrences that no library declares, material layer, profile and constituent sets and material lists, then materials that only their own properties, representations or references point to, then profiles. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. Each type removed is listed as deleted, and a note gives the counts. Since catalogue 1.32.0 it first removes distribution ports (IfcDistributionPort) that nothing nests, connects to another port or connects to an element, and relationships that relate no object: IfcRelNests, IfcRelAggregates, IfcRelContainedInSpatialStructure, IfcRelDefinesByType, IfcRelDefinesByProperties (with its property set when nothing else has it) and IfcRelAssociates of every kind; each port removed is listed as deleted.

Arguments: `confirm` (true or false | null).

## rotate_elements

Turn elements about a vertical line in their storey's plane.

Turn elements (ids or refs) by angle degrees, counter-clockwise seen from above, about the vertical line through about ([x, y] metres in their storey's plane), keeping their GlobalIds; their shapes are their own and only their placements turn. What goes along is as for transform_elements: a door or window turns with its opening and the opening with its doors and windows, and must stay within its wall, so turn the wall with them (in a curved wall one turned about the arc's centre goes along the wall, and one turned half round where it stands looks the other way; one that would stand across the wall, or whose middle would leave the wall's thickness, is refused); a turned wall is joined anew with the walls it then meets, and the spaces along it follow the rooms the walls then enclose; the report names a space they no longer enclose. The site, the building and the storeys are never turned. Since catalogue 1.76.0 follow true keeps what is connected through ports to a pipe, duct or cable that turns connected to it: a connected segment keeps its line where the turned one can meet it with at most a quarter of its length gained or lost, else it goes along through the network as transform_elements takes it; a round bend between them keeps its GlobalId and radius and gets the new angle, and where two ran on in one line a bend is put in between them. Fittings and valves connected to nothing else turn with it. The step is refused, and nothing changes, when a tee, a transition or a valve would no longer lie in the line of what turns, when the bend would turn more than 150 degrees or has no room, when the sections of a rectangular duct would lie turned to each other, and as transform_elements refuses; name what is in the way in ids too. The notes name each new angle, each bend put in and what became longer or shorter; without follow (null) a note names what no longer meets.

Arguments: `ids` (list of whole number | text), `angle` (number), `about` ([x, y]), `follow` (true or false | null).

Limits: `max_ids` 500.

## mirror_elements

Mirror elements in place across a line in their storey's plane.

Mirror elements (ids or refs) in place, keeping their GlobalIds, in the vertical plane through the line from start to end ([x, y] metres in their storey's plane). A wall made as create_wall makes it then runs from the mirror image of its end to that of its start, so that its layers lie on the mirrored side, and its openings, doors and windows lie where their mirror images lie along it; a slab whose body is one outline extruded straight up or down, whichever program drew it, and a space made as create_spaces makes it get their outlines mirrored. A door or window keeps its type, whose shape is not mirrored, so it opens as its type does; a door, window or opening is mirrored only with its wall. Any other element, such as a column or a stair, is turned to lie as its mirror image would, its shape not mirrored, which a note says. A roof (IfcRoof with its slabs) becomes its exact mirror image, with its openings, dormers and windows. Mirrored walls are joined anew, and the spaces along them follow the rooms. To keep the original as well, copy_elements first with dx, dy and dz 0 and mirror the copies. The site, the building and the storeys are never mirrored. Since catalogue 1.32.0 a door or window whose type states its hand (OperationType or PartitioningType with LEFT or RIGHT, such as SINGLE_SWING_LEFT, DOUBLE_SWING_LEFT or SLIDING_TO_LEFT; IFC4 and later) becomes its exact mirror image: it takes a type of the other hand, made once and found again by its name, a copy of its type named with Left and Right swapped where the name says one and with (mirrored) after it otherwise, stating the other hand, with its panels' positions swapped and its shape mirrored; the door then maps that shape as it mapped its type's, and states the other hand itself where it states one. A type whose shape the app cannot mirror item by item stays, with a note. Since catalogue 1.51.0 this holds in IFC2X3 too, for the styles that state a hand there. Since catalogue 1.70.0 an assembly (IfcElementAssembly) is mirrored part by part, with the assemblies in it: its walls, slabs, doors and other parts each as they are mirrored on their own, and a part that does not stand upright with its shape.

Arguments: `ids` (list of whole number | text), `start` ([x, y]), `end` ([x, y]).

Limits: `max_ids` 500.

## copy_elements

Copy elements, moved by a displacement in their storey's plane.

Copy elements (ids or refs) by dx, dy, dz metres in their storey's plane (null: 0), each copy with new GlobalIds, its own placement, shape and property sets and the same type, material, storey, classes and groups. A wall is copied with its openings, doors and windows, a whole (a roof, a stair, a curtain wall) with its parts, and a door or window with its opening in the same wall, where the copy must stay within the wall. In a curved wall a door, a window or an opening copied without its wall is laid along the wall's arc where its middle then stands, turned with the wall; give dx and dy to a point on the wall's line, since the step is refused when the middle would leave the wall's thickness, and the error names the offset of the nearest place that holds it, for move_opening. Spaces can be copied too. Connections are made anew: copied walls are joined where they meet other walls, and spaces get their boundaries. Each element given gets a ref to its copy, in the order given, for later steps. With dx, dy and dz all 0 the copies lie on the originals, to be mirrored or turned next. The site, the building, the storeys, grids and types are never copied; of annotations only dimensions are (catalogue 1.50.0). Since catalogue 1.29.0 the copies can also be turned: angle degrees, counter-clockwise seen from above, about the vertical line through about ([x, y] metres in the storey's plane), as rotate_elements turns, before they are moved by dx, dy and dz, so that a wing, a stair or a bay can be copied to a turned place in one step. Without angle (null or 0, or a whole turn) nothing turns and about may be left out; with a turn about is required. Since catalogue 1.33.0 a copy joins none of the drawings (create_drawing) its original is a member of, and no label names it. Since catalogue 1.35.0 a copy is in the phases (assign_phase) its original is in, as it has its status. Since catalogue 1.48.0 an element's ports (create_port) are copied with it, and elements copied together are connected as their originals are (connect_ports); a port connected to an element that is not copied stands open, which a note says. Since catalogue 1.51.0 the copy keeps the shape aspects of its original, naming the copy's own solids, and the colours and the picture its solids have of their own. Since catalogue 1.57.0 elements copied together are to each other as their originals are: walls kept apart stay apart, a mitre or a butt joint is one in the copies too, and a covering's copy covers the copy of what the original covers. Since catalogue 1.58.0 storeys lists storeys to copy to (names, building/storey, GlobalIds or refs of create_storeys_and_grid's; at most max_ids copies in all): each element then gets one copy in each of them, in the same place in its plane as the original has in its own storey's, contained there and with the height it has, and dx, dy, dz and about are in that storey's plane. A wall brings its openings, doors and windows and a whole its parts; a door, a window, an opening or a part alone is refused, as is the element's own storey without dx, dy, dz or angle. The refs come a storey at a time, in the order of storeys, and in each in the order of ids. Since catalogue 1.68.0 the parts of an assembly that stands in several storeys, and the doors and windows in its walls, get the storey as far from the copy's as the original's was from its own; where there is none, the nearest, with a note.

Arguments: `ids` (list of whole number | text), `dx` (number | null), `dy` (number | null), `dz` (number | null), `angle` (number | null), `about` ([x, y] | null), `storeys` (list of text | whole number | null).

Limits: `max_ids` 500.

## lift_type

Lift a type of another model into this model, a library of types.

When this model is a library of types: copy a type of another model (library, which the program applying the change set has opened like a library) into it, as append_type does, keeping its GlobalId so that the model it came from can take later versions of it with update_type. type is the type's GlobalId there, or its name when that is unique. The type is declared to this library's IfcProjectLibrary by an IfcRelDeclares, and the library gets one, named as its project, when it has none. No origin is written for that model, since the library is where the type comes from now, but the libraries it came from before that, and their terms, stay. A type the library holds already is refused: update it with update_type, the other model named as its library. IFC2X3 has no project library. A type made of parts comes with them, as in append_type.

Arguments: `library` (text), `type` (text).

Limits: `library_length` 2000 characters, `text_length` 200 characters.

## edit_fill_type

Change a door or window type's lining and panels, and a door's transom, threshold, casings and the gap under its leaf.

Change a door or window type (type, an id or ref) in place, keeping its GlobalId: a door's operation (OperationType; NOTDEFINED since catalogue 1.58.0 when it is not known) or a window's partitioning (PartitioningType), the lining's depth and thickness (lining_depth, lining_thickness, metres) and the depth of its panels or frames (frame_depth, metres, less than the lining's depth, or equal to it when the lining is at most 0.025 m thick); what is not given stays as the type has it. The type's geometry is made anew in its Body representation map, so all its doors or windows change with it, its lining and panel properties are written anew, and the doors and windows stay flush with the face of their wall. width and height (metres) only for a type without doors or windows whose size the change set does not know; a door's or window's size is changed with edit_element on it. Since catalogue 1.63.0 a door type's light above the leaf, threshold and casings change too, in metres: transom_offset is the height of the underside of a transom above the floor (at least 1.1 m), with a light above it in the same lining, and transom_thickness the transom's height (null: the lining's thickness; 0: no transom); threshold_depth is the threshold's depth across the wall (null: the lining's) and threshold_thickness its height (null: 0.025; 0: no threshold); casing_thickness is the casings' width along the wall, on both faces of the lining (null or 0: no casings), and casing_depth how far they stand out from it (null: 0.02). Since catalogue 1.69.0 a sliding door takes them too, its transom_thickness at most twice lining_thickness and its casings on the face its leaf does not run along alone, and in a wall thicker than the lining the casing on the other side stands on the wall's own face, when all doors of the type stand in walls of one thickness. They are written as TransomOffset, TransomThickness, ThresholdDepth, ThresholdThickness, CasingDepth and CasingThickness of the door's lining properties. What is not given stays, and a threshold as deep as the lining follows it. Since catalogue 1.139.0 leaf_gap is the gap under a door's leaf in metres (0 to 0.1; null: as it is; a type whose form does not say it is drawn with none, and a note says so), from the top of the threshold, or from the floor without one: the leaf's underside is raised and its top stays. IFC has no property for it, so it is in the type's form alone and is read from there. The type is drawn as define_type draws one, so a type that another program drew loses that program's shape: do that only when the person wants it. Since catalogue 1.141.0 such a type is refused when its shape lies about its middle or its doors or windows have several sizes, as ArchiCAD's may; give the door or window another type with swap_fill, or its size with edit_element.

Arguments: `type` (whole number | text), `operation` (text | null), `partitioning` (text | null), `lining_depth` (number | null), `lining_thickness` (number | null), `frame_depth` (number | null), `transom_offset` (number | null), `transom_thickness` (number | null), `threshold_depth` (number | null), `threshold_thickness` (number | null), `casing_depth` (number | null), `casing_thickness` (number | null), `leaf_gap` (number | null), `width` (number | null), `height` (number | null).

## create_dormer

Add a gable or shed dormer on a face of a gable, hip or shed roof, with its walls, the hole in the roof and a window.

Add a dormer on one face of a roof that create_roof made (gable, hip or shed; roof_id is its ref, GlobalId or id). It is an IfcRoof aggregated into the roof, as IFC places a dormer, with its own roof slabs and its front and two cheek walls as its parts; the roof's slab gets an opening between the cheek walls, and with window_width a window fills an opening in the front wall. side is the direction the face falls toward: -x, +x, -y or +y in the storey's plane (a gable roof with its ridge along x has the faces -y and +y). center is where the dormer's middle lies along the eaves, as a coordinate of the storey's plane: x for a face toward -y or +y, else y (null: the middle of the roof). shape is gable (its ridge runs into the roof at right angles to the eaves) or shed (one face falling toward the eaves; default gable). width is the dormer's outer width in metres (default 1.8), height its front wall's height above the roof's surface (default 1.3), setback metres in from the wall line, the edge of the roof's rectangle, to the front wall (default 0.5). pitch is degrees: a gable dormer's 5 to 75 (default 35), a shed dormer's more than 0 and at least 2 gentler than the roof's (default 10). overhang is metres beyond the dormer's walls (default 0.2), thickness its roof's (null: the roof's), wall_thickness its walls' (default 0.15). window_width, window_height and sill (metres, sill from the front wall's foot) give the window; window_width null leaves the front wall without one, window_height null makes it reach 0.15 m below the wall's top, sill null is 0.2. The dormer must stay on its face: below the ridge and between the face's hips or ends. edit_element changes the pitch and overhang of a roof with its dormers, which follow the new face, lifts it with them, and only renames the dormer and its parts. part_names {front, cheek, opening, window} are the words for its parts in the person's language (since catalogue 1.87.0; null: front wall, cheek wall, opening, window), which follow the dormer's name; one that begins with a comma follows it without a space. A dormer that does not fit is refused with the greatest height or width it may have there. status is NEW, EXISTING, DEMOLISH or TEMPORARY as the brief says, else null. Answers the ref of the dormer.

Arguments: `roof_id` (whole number | text), `side` (text), `center` (number | null), `shape` (text | null), `width` (number | null), `height` (number | null), `setback` (number | null), `pitch` (number | null), `overhang` (number | null), `thickness` (number | null), `wall_thickness` (number | null), `window_width` (number | null), `window_height` (number | null), `sill` (number | null), `name` (text | null), `part_names` (object | null), `status` (text | null).

Limits: `text_length` 200 characters, `roof_max_pitch` 75°, `part_name_length` 60 characters.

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

Extend walls that create_wall made (ids, each an id, GlobalId or ref) up to the underside of the slab to (an id, GlobalId or ref of a slab whose body is one outline extruded straight up or down, whichever program drew it, or of create_slab's sloping forms, on their storey or one above), which must lie above each wall and over it: each gets the height that takes its top to the slab, its openings staying where they are and within it, and an IfcRelConnectsElements from the wall to the slab, which replaces one the wall had to another slab or roof. Since catalogue 1.25.0 to may also be a roof create_roof made, or one of its roof slabs, which stands for the roof: each wall must stand wholly under it, gets the height that takes its top to the highest point of the roof's underside over it, and its body is clipped along the underside of each face that comes below that (an IfcBooleanClippingResult with an IfcHalfSpaceSolid per face, the representation Clipping), its openings staying below the faces; the IfcRelConnectsElements goes to the IfcRoof. A wall so fitted is fitted under the roof again when it is moved, mirrored, split or merged, and loses the cut and the connection when edit_element gives it a height. Since catalogue 1.67.0 walls made in the same change set are joined to each other before they are extended, and two walls that meet at a corner under a valley of the roof are mitred, which a note says. Since catalogue 1.107.0 a curved wall is extended too, to a slab or a roof; one that crosses a valley of the roof is refused, so draw it as two that meet there.

Arguments: `ids` (list of whole number | text), `to` (whole number | text).

Limits: `max_ids` 500, `min_wall_length` 0.01 m.

## create_footings

Put a strip footing under each of the walls given.

Put a strip footing (IfcFooting STRIP_FOOTING) under each wall that create_wall made (ids, each an id, GlobalId or ref): width wide and depth deep in metres, from the wall's start to its end, centred under the wall's body with its top at the wall's base, in the wall's storey, named name (null: Footing). type (catalogue 1.24.0; null: none) is a footing type that define_type gave a rectangular profile: the footings take it, their width and depth are its profile's (width and depth null, or the same), and their bodies are the profile swept along the walls with an IfcMaterialProfileSetUsage and an Axis. Footings of one step whose walls meet are joined as walls are: at a corner the footing of the longer wall reaches past it and the other stops short, at a T the abutting one stops at the other's side, each joint with an IfcRelConnectsPathElements. Each wall given gets a ref to its footing, in the order given. Since catalogue 1.67.0 below puts the footing's top that many metres under the wall's base; since 1.136.0 null puts it at the base, or at the underside of a slab the wall stands on (a slab on ground), and a note says how far down, while 0 keeps it at the base. The end of a footing that meets no other of the step reaches as far as the wall's body.

Arguments: `ids` (list of whole number | text), `width` (number | null), `depth` (number | null), `below` (number | null), `name` (text | null), `type` (whole number | text | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## change_class

Give building elements another IFC class in place, such as a proxy made a door.

Give elements (ids, each an id, GlobalId or ref) another class (ifc_class, a concrete class of IfcElement such as IfcDoor or IfcSlab, never an opening or another feature, nor a site, storey or space), keeping their GlobalIds and STEP ids, placement, shape, storey or whole, material, classes and every other relationship. predefined_type is a value of the new class's PredefinedType (null keeps the element's when the new class has it); object_type names a user-defined type and makes it USERDEFINED. An element's type must be of a class its new class takes: a type whose every element the step names changes its class with them, keeping its ids, and gets the predefined_type; when the type has other elements the step is refused, unless detach is true, which takes the elements off their type (their material stays; never an element whose shape is its type's, such as a door made with create_opening and a type). The standard property sets IFC does not apply to the new class are taken off: a property goes to the new class's set of the same property (Reference, Status, IsExternal, FireRating ... from Pset_BuildingElementProxyCommon to Pset_DoorCommon), and the rest and the old class's quantity sets are left out, which a note names with their values; sets of the model's own stay. The base quantities are made anew where the app computes them. Since catalogue 1.119.0 ids may name types too: a type changes its class with all its occurrences and with the parts of other types that are of it, keeping its GlobalId, name, properties, material, shape and parts, and one that has no occurrences by itself; ifc_class is then the element's class or the type's (IfcFurniture or IfcFurnitureType).

Arguments: `ids` (list of whole number | text), `ifc_class` (text), `predefined_type` (text | null), `object_type` (text | null), `detach` (true or false | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## define_pset_template

Define a property set of the project's own as a template in the project library.

Define a property set of the project's own for when IFC's sets have no place for a property: an IfcPropertySetTemplate named name, with its properties (each an IfcSimplePropertyTemplate: name, description, measure, the IFC measure its values are of, such as IfcLabel, IfcText, IfcBoolean, IfcInteger, IfcLengthMeasure or IfcAreaMeasure (null: IfcLabel), and values, a list of the texts it may take, or null), declared in the model's project library (IfcProjectLibrary, the one named library, made and declared to the project when missing) by an IfcRelDeclares. applicable_entity lists the classes it applies to (IfcSpace, or IfcDoor/GATE with a PredefinedType; null: IfcObject) and template_type whether it goes on occurrences and types (PSET_TYPEDRIVENOVERRIDE, the default), occurrences only (PSET_OCCURRENCEDRIVEN) or types only (PSET_TYPEDRIVENONLY). Never name it Pset_ or Qto_, which are buildingSMART's: name it country-origin-project_Name, such as SE-ACME-42_Cleaning, its properties in PascalCase without å, ä or ö. set_properties then takes the set by its name, checks each value against the template (its measure, without a unit; one of its values) and relates the set to the template by an IfcRelDefinesByTemplate. A template of the same name is changed in place: the properties given are added or changed and the others stay, and once sets are made from it a property keeps its measure and its values (more may be added). IFC4 and later.

Arguments: `name` (text), `description` (text | null), `applicable_entity` (list of text | null), `template_type` (text | null), `library` (text | null), `properties` (list of object).

Limits: `text_length` 200 characters, `template_properties` 100.

## set_attributes

Set the name, description, long name, object type or tag of objects, each its own, as a table brought back by GlobalId gives them.

Set attributes of elements, types and the spatial structure, each item its own (id, a GlobalId, id or ref), as the rows of a table brought back by GlobalId: name (Name), description (Description), long_name (LongName, which a site, building, storey, space or zone has, such as a room's name), object_type (ObjectType, the name of a user-defined type) and tag (Tag), texts of at most 255 characters, a description of at most 2000. "" clears an attribute, and null or a field left out keeps it. An attribute the object does not have is refused (a space has no Tag: give it a property), and so is clearing the ObjectType of a USERDEFINED PredefinedType. A reference designation goes with set_reference_designation, which checks its form; properties go with set_properties.

Arguments: `items` (list of object).

Limits: `max_ids` 500, `attribute_length` 255 characters.

## create_assembly

Group elements, or parts of a whole, into an assembly (IfcElementAssembly), such as a floor's joists and sheathing.

Make an assembly (IfcElementAssembly) whose parts are the elements given (ids: ids, GlobalIds or refs), such as a floor's joists and its sheathing, a truss or a wall with its studs. The parts must be parts of no whole, or all of the same one, and be neither openings nor doors or windows in them. As IFC prescribes, the assembly aggregates them (IfcRelAggregates) and is contained in their storey, and they are no longer contained there themselves; their placements become relative to the assembly's, which lies at the first part's origin, so nothing moves. The assembly has no shape of its own. predefined_type is a value of IFC's IfcElementAssemblyTypeEnum (such as BEAM_GRID, TRUSS, RIGID_FRAME, BRACED_FRAME, SLAB_FIELD, GIRDER; null: NOTDEFINED); USERDEFINED needs object_type. type_name types it with the model's IfcElementAssemblyType of that name, or a new one with the predefined type, so that assemblies that are alike, such as copies of one floor assembly, share their type (not in IFC2X3). A wall that is a part no longer counts as a storey's wall in the plan's topology. Since catalogue 1.28.0 it counts again: a wall that is a part of an assembly contained in a storey (or of an assembly in such an assembly) is one of that storey's walls for the topology, the joins, IsExternal, create_spaces and create_coverings, as a wall with its ledger still encloses its rooms; the parts of other wholes, such as a dormer's walls, are not. Since catalogue 1.62.0 parts that all are parts of one whole make an assembly inside that whole, in the first one's place, so that wholes may lie in wholes to any depth; and parts may lie on several storeys of one building, such as a stair tower or a frame: the assembly is contained in the lowest of them, or in storey (its name, building/storey or GlobalId; null: the lowest), and each part on another storey is referenced there (IfcRelReferencedInSpatialStructure), so that it still counts as that storey's. copy_elements copies an assembly with its parts; remove_assembly dissolves it again. Answers the ref of the assembly.

Arguments: `ids` (list of whole number | text), `name` (text | null), `predefined_type` (text | null), `object_type` (text | null), `type_name` (text | null), `storey` (text | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## array_elements

Repeat elements along a line as ordinary copies, such as joists at a spacing.

Make a row of count elements along a line (count: the elements in the row, the original included, 2 or more): each element given (ids: ids, GlobalIds or refs) and count - 1 copies of it, the k-th moved k times dx, dy, dz metres in its storey's plane, such as joists 0.6 m apart. The copies are made as copy_elements makes them: ordinary elements with their own GlobalIds, the same type, material and material usage, storey, classes and groups, a wall with its openings and a whole with its parts. Nothing in the model records the row (IFC has no place for it, and no property set of the app's own is written), so each copy can later be moved, changed or deleted on its own; edit_array (since catalogue 1.51.0) changes the count and the distances of a row that an assembly or a group holds. With assembly (an IfcElementAssembly: its id, GlobalId or ref) the elements given are made its parts first, as create_assembly does, and their copies are parts of it too; copies of a part of any whole are parts of that whole. Each copy gets a ref, the first copies of all the elements given first, then the second ones, and so on.

Arguments: `ids` (list of whole number | text), `count` (whole number), `dx` (number | null), `dy` (number | null), `dz` (number | null), `assembly` (whole number | text | null).

Limits: `max_ids` 500, `max_array` 200.

## remove_assembly

Dissolve assemblies, putting their parts back in the storey.

Dissolve assemblies (ids: the IfcElementAssembly's id, GlobalId or ref): their parts are contained in the assembly's storey again (each in its own, for an assembly over several storeys), or, for an assembly inside another whole, become parts of that whole in its place, their placements made relative to the storey's or that whole's where they lie, and the assembly and its IfcRelAggregates are removed; the parts keep their GlobalIds and everything else. The assembly's type stays, for purge_unused. An assembly that an opening or recess voids is refused. Use remove_from_assembly to take single parts out.

Arguments: `ids` (list of whole number | text).

Limits: `max_ids` 500.

## create_coverings

Cover rooms with a flooring or a ceiling, walls' outer faces with cladding, slabs with insulation or a membrane, or pipes and ducts with insulation (IfcCovering).

Make a covering (IfcCovering) for each space or wall given (ids: ids, GlobalIds or refs), such as a room's floor finish and ceiling, or a facade's cladding. predefined_type FLOORING or CEILING covers spaces (IfcSpace), CLADDING covers walls that create_wall made; null takes the type's when it is one of the three. type (null: none) is a covering type (IfcCoveringType, such as define_type's covering): the coverings take it, their thickness is its layers' (thickness null, or the same) and they get its layers as an IfcMaterialLayerSetUsage with the first layer at the exposed face (a flooring's top, a ceiling's underside, a cladding's outside); a type of FLOORING, CEILING or CLADDING carries the kind and must be the one asked for. Without a type thickness (metres) is required. A flooring or ceiling takes the space's own outline less the footprints of its storey's walls, so it reaches the walls' faces: a flooring lies on the space's floor, thickness up; a ceiling's underside is height metres above the floor, or with height null it hangs under the lowest slab above that covers at least half of it (the space's top without one). A cladding lies on the wall's outer face, the side away from the rooms its storey's walls enclose, or on side (left or right seen from the wall's start toward its end; needed for a wall that bounds no room or bounds rooms on both sides), from the wall's base up its height (or height metres), with holes where its openings go through (recesses stay covered) and under the roof a wall reaches by extend_walls; it runs along the face over the end faces of walls joined to it, and past the corner at the wall's end by its thickness where the face turns away, so that walls drawn one after another clad each outer corner once. The covering covers its host as IFC prescribes: in IFC4 and later it is contained in the space (IfcRelContainedInSpatialStructure) or is a part of the wall (IfcRelAggregates), since IfcRelCoversSpaces and IfcRelCoversBldgElements are deprecated there (buildingSMART's rule IFC102); in IFC2X3 it is contained in the storey and related by IfcRelCoversSpaces or IfcRelCoversBldgElements. Each gets Qto_CoveringBaseQuantities (Width, GrossArea, NetArea), and a cladding on the outer face Pset_CoveringCommon.IsExternal true. Deleting the space or the wall deletes its coverings. The covering does not follow later changes of the room, the wall or the slab by itself; update_coverings fits it again. Each space or wall given gets a ref to its covering, in the order given. Since catalogue 1.29.0 the walls drawn or moved earlier in the same change set are joined before the step reads them, so a cladding goes round their outer corners as it does on walls joined in an earlier change set, and a cladding stops where another wall stands in front of the face, such as the walls beside a wall set back in a recess, or an outer wall that turns away where the face runs on in line with an inner wall. Since catalogue 1.29.0 a cladding can also lie between two levels: base and top, metres above the wall's storey (null: the wall's base and its top, or base plus height), which must lie on the wall's body, such as a sheet metal band along the top of a basement wall; it is a covering with its quantities, IsExternal and its type's layers like any other, with holes only where openings go through it. top and height are not given together, and base and top are for CLADDING only. Since catalogue 1.29.0 predefined_type INSULATION or MEMBRANE covers slabs (IfcSlab, a roof's slabs too, as create_slab and create_roof draw them): the covering lies on the slab's top, or with side bottom under its underside, thickness metres at right angles to the slab, as large as that face less the openings through the slab (create_slab_opening's; recesses stay covered), such as insulation on a floor slab or under a roof's slab, or an underlay on a roof's slab. It is a part of the slab (IfcRelAggregates) in IFC4 and later, and in IFC2X3 contained in the storey and related by IfcRelCoversBldgElements; it gets Qto_CoveringBaseQuantities and its type's layers with the first layer at the exposed face, and no IsExternal, which the person sets. height, base and top are not for these. Since catalogue 1.51.0 update_coverings fits a flooring or a ceiling to its room again, keeping its GlobalId. Since catalogue 1.51.0 CLADDING also covers rooms: with spaces (IfcSpace) in ids each gets one covering, the finish on the walls round it (tiles, panelling, wallpaper on boards), thickness into the room along every face of its outline that a wall stands behind, with mitred corners and with holes where openings go through the walls (recesses stay covered; a side open to another room gets none). It goes from the floor, or base metres above the storey, to the underside of the room's ceiling (its CEILING covering, the slab above or the space's top), or to top metres above the storey or height metres above its lower edge, so that tiles 2 m high are height 2. side is not for rooms. It is contained in the space (IFC2X3: IfcRelCoversSpaces), gets Qto_CoveringBaseQuantities (Width, GrossArea and NetArea of the wall faces) and takes a type's thickness and material from the type. update_coverings fits it to its room again. Since catalogue 1.68.0 CLADDING also covers walls that curve, as rings between the openings, and walls that lean, square to their faces. Since catalogue 1.108.0 the cladding of a curved wall under a roof is cut along the roof's faces, as that of a straight one. Since catalogue 1.80.0 INSULATION also goes round pipe, duct and cable segments and fittings (IfcFlowSegment, IfcFlowFitting): each gets one covering, `thickness` metres outside its section, along a segment's whole line with its bends, round a bend, a transition, a tee, a cross and over a cap as create_fitting draws them. It is a part of what it goes round (IFC2X3: IfcRelCoversBldgElements), takes a type's material and thickness from the type, and gets Qto_CoveringBaseQuantities: Width, and the area it covers where what it covers has one section. It goes along when that is moved, cut, lengthened or resized. What has insulation already is refused, and update_coverings changes its thickness; height, side, base and top are null.

Arguments: `ids` (list of whole number | text), `predefined_type` (text | null), `type` (whole number | text | null), `thickness` (number | null), `height` (number | null), `side` (text | null), `name` (text | null), `base` (number | null), `top` (number | null).

Limits: `max_ids` 500, `max_layers_thickness` 5 m, `max_depth` 200 m, `text_length` 200 characters.

## create_slab_opening

Cut an opening or a recess in a slab or a roof's slab, such as a stairwell (IfcOpeningElement).

Cut an opening through a slab, or a recess into it, such as a stairwell, a shaft or a pocket in a floor build-up (slab_id: the id, GlobalId or ref of an IfcSlab; for a roof, one of its roof slabs, not the IfcRoof). The opening is outline, its [x, y] corners in metres in the plane of the slab's storey (a roof's slab: the roof's storey), or the rectangle from at (its corner of the least x and y) width metres along x and length metres along y; give one or the other. It is seen from above: the outline is projected straight down onto the slab, and the opening's body (an IfcOpeningElement that voids the slab by an IfcRelVoidsElement, placed in the slab) is extruded at right angles to the slab's faces, so that in a sloping roof slab it goes square through the slope. With depth null it goes through the slab (PredefinedType OPENING); with depth (metres, less than the slab's thickness) it is a recess (RECESS; IFC2X3: ObjectType Recess) cut that deep from the slab's top, or with side bottom from its underside. The slab's net area loses an opening through it, and its net volume both openings and recesses (Qto_SlabBaseQuantities). The opening keeps its place in the plan when edit_element changes the slab's outline or thickness or the roof's pitch, overhang or base, and is mirrored with the slab; it moves, turns and is copied with the slab, and goes when the slab is deleted. Answers the ref of the opening. Since catalogue 1.51.0 the opening for a stair is found from the clear height: give stair (an IfcStair as create_element makes it, or of flights made one by one) and clear_height (metres to keep free, which the person or the requirements give), and leave outline, at, width, length, depth and side null. The opening is where the slab's underside would lie lower than clear_height above the line through a flight's nosings or above a landing, as wide as the stair and margin metres (null: 0) more on each side of the flights, and ends at the stair's last riser, the front edge of the floor; a note says how far from the first riser it begins. A slab that keeps the clear height all the way is refused. The opening does not follow the stair afterwards: delete it and make it anew. Since catalogue 1.73.0 a corner of the outline may be [x, y, tx, ty], from which a circular arc by [tx, ty] goes to the next corner, so a round hole is three or more arcs; in a sloping slab they become straight pieces, which a note says. Since catalogue 1.76.0 diameter (metres) with at as its centre makes it round (IfcCircleProfileDef), such as for a pipe; outline, width and length are then null. In a slab that slopes the circle is drawn in straight pieces.

Arguments: `slab_id` (whole number | text), `outline` (list of [x, y] | null), `at` ([x, y] | null), `width` (number | null), `length` (number | null), `depth` (number | null), `side` (text | null), `name` (text | null), `stair` (whole number | text | null), `clear_height` (number | null), `margin` (number | null), `diameter` (number | null).

Limits: `max_outline` 500, `text_length` 200 characters.

## define_type_from_element

Make a type of an element, with its shape and material, which the element then takes (Bonsai's convert to type).

Make a type of an element that has none (id: its id, GlobalId or ref), so that more of it can be copied or placed as occurrences of one type: the type class IFC gives the element's class (such as IfcFurnitureType for an IfcFurniture, IfcBuildingElementProxyType for a proxy, IfcColumnType for a column; IfcDoorStyle and IfcWindowStyle in IFC2X3), named name (null: the element's name), with the element's PredefinedType (USERDEFINED with its ObjectType as the type's ElementType; one the type's class lacks becomes NOTDEFINED, with a note). The element's shape moves to the type: each of its representations becomes one of the type's representation maps, in the element's own coordinates, and the element, keeping its GlobalId and STEP id, maps it by an IfcMappedItem, so that it lies where it lay. The element's material moves to the type; an element whose material is a layer or profile set usage keeps its usage and its own shape, which IFC derives from them, and the type gets the layer or profile set. The type is related to the element by an IfcRelDefinesByType and carries its kind (the element's PredefinedType and ObjectType are cleared), and in IFC4 and later it is declared to the project by an IfcRelDeclares. Copies of the element (copy_elements, array_elements) are occurrences of the same type, mapping the same shape. Refused: an element that has a type already (change_type gives it another), an opening, a wall or slab drawn by create_wall or create_slab without layers (give it a layered type with define_type and edit_element's type), an element without a shape of its own, and a shape that other elements share or that maps a shape already. Answers the ref of the type. In IFC4 and later a whole without a shape of its own, such as an assembly, or a door drawn as a frame, a leaf and a handle and put together with create_assembly, gets a type made of its parts (IFC's Type Element Aggregation): each part without a type gets one, alike parts the same, the type holds a part without a shape for each, which says where it stands, and the element's parts are tied to them by IfcRelDefinesByObject; nothing moves, and parts of the same name are numbered. Draw a door or window that is to be placed in openings with its width along x and the side it opens toward facing +y; it gets its size from its parts. A whole is refused when a part has openings, has a shape that follows its length and layers, or shares its shape, or has a type that does not hold it.

Arguments: `id` (whole number | text), `name` (text | null).

Limits: `text_length` 200 characters.

## update_type_from_element

Make a type as one of its occurrences is now, or give a type that has no form yet an element's.

Make the type of a whole that is drawn as parts (define_type_from_element) as one of its occurrences is now (id: the occurrence's id, GlobalId or ref), after its parts were moved, turned, added to it (add_to_assembly), taken away or given another type. The type's parts get the places and types of the occurrence's, and the type's other occurrences follow, part by part, tied by IfcRelDefinesByObject; they keep their GlobalIds, properties and all else they have. What an occurrence has of its own stays: a part that stood elsewhere than the type had it, was of another type or shape or was taken away already, and a part that goes from the type but has properties, a class, a cost, a task or a connection of its own. Notes say how many occurrences follow and which parts are kept. A part's own shape is its type's: edit_type changes it everywhere. For a whole within a whole, such as a plate with its bolts in a steel node, name the plate, and every plate of its type follows. Everything is read before anything is written. Refused: an element without a type, a type that is not made of parts, an occurrence that is as its type already, a part that a type cannot hold (as define_type_from_element says), a type within itself, and a door or window whose parts no longer fill its width and height, since its openings would not fit. It needs IFC4 or later. Since catalogue 1.119.0 a type without a form (create_type) gets the element's instead: type names it when the element has no type (null: the element's own), and the element, keeping its GlobalId and its place, becomes an occurrence of it as with define_type_from_element, with its shape, its parts or its layers. A proxy, whose class is not settled, takes the other's class: a proxy type without occurrences the class of the element's types, and a proxy element that of the type. The type keeps its name, properties, and the material and predefined type it has; occurrences of it that have no form get it too, and those with a form of their own keep it, which a note names. Refused: a type that has a form already, an element of another type, and classes that IFC does not let belong together.

Arguments: `id` (whole number | text), `type` (whole number | text | null).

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

Cut a terrain (id: create_terrain's ref, or the id or GlobalId of an IfcGeographicElement TERRAIN whose body is one triangulated surface) along an outline [[x, y]] in metres in the project's plan, such as a building's footprint, in place: it keeps its GlobalId. The triangles the outline crosses are split along it, the new points on the triangles' own planes so that the ground keeps its shape, and a triangle beside them that a new point lies on the edge of is divided at it, so that the surface stays closed. level null takes the ground inside away: in IFC 4.3 the triangles inside stay, flagged -2, the void that IFC's IfcTriangulatedIrregularNetwork gives the ground under a building, and in IFC4 they are left out. A level (metres in the project's height, as create_terrain's heights) lays the ground inside flat at that height: the points inside and on the outline are moved to it, and the triangles outside slope from the ground to it. The breaklines of a triangle that is split are not kept in its pieces. The outline may not cross itself, must cover part of the terrain and may not lie inside a single triangle; cutting all of it away is refused (delete the terrain instead). Since catalogue 1.31.0 slope or margin, given with a level, shapes the ground round it instead of letting it reach the ground at the next triangle's edge: the outline is offset outward (with rounded corners) by margin metres, or as far as a slope of slope (a gradient, rise over run, such as 0.33 for 1:3) from the level needs to meet the ground, and that offset line is cut into the surface as the outline is, so that the band between them is a part of the surface of its own. Each point in the band gets its height by its distance d from the outline: with margin, from the level at the outline in a straight line to the ground's height at the band's outer edge; with slope, the level plus or minus slope times d, up where the ground is higher and down where it is lower, until it meets the ground, where it keeps the ground's height. The surface stays closed, no triangle overlaps another seen from above, and the terrain keeps its GlobalId; between the points the band is as fine as its triangles, so the line where a slope meets the ground runs straight across a triangle. Give slope or margin, not both, and only with a level. Since catalogue 1.31.0 too, within (a closed outline [[x, y]] in metres, such as the plot's boundary) ends the band at it: its line is cut into the surface where the band reaches it, and the ground on it and beyond it stays as it is; and keep (a list of closed outlines, such as the footprints of pads that earlier cuts laid flat) leaves the ground inside them and on them as it is. Both need slope or margin. A cut never leaves a triangle thinner seen from above than create_terrain takes: a new point within 0.1 mm of one the surface has is that point, and a sliver that remains is flipped away or, on the border, taken out. Since catalogue 1.51.0 a cut to a level says in a note how much ground it takes away and how much it fills, in cubic metres, measured exactly between the surface before and after it, the band of slope or margin included, with neither swelling nor compaction. With earthworks true, in IFC 4.3 and with a level, the volumes are written in the model as IFC has them: an IfcEarthworksCut that voids the terrain with Qto_EarthworksCutBaseQuantities.UndisturbedVolume, and an IfcEarthworksFill in the site with Qto_EarthworksFillBaseQuantities.CompactedVolume, each only when there is any, and neither with a shape of its own, since the surface has it already. IFC4 has neither class and refuses earthworks.

Arguments: `id` (whole number | text), `outline` (list of [x, y]), `level` (number | null), `slope` (number | null), `margin` (number | null), `within` (list of [x, y] | null), `keep` (list of list of [x, y] | null), `earthworks` (true or false | null).

Limits: `max_outline` 500, `max_terrain_slope` 10 ratio, `max_depth` 200 m, `max_keep` 100.

## grade_terrain

Form a terrain (IfcGeographicElement TERRAIN) under and beside a road along a line.

Form the ground of a terrain (id: create_terrain's ref, or the id or GlobalId of an IfcGeographicElement TERRAIN whose body is one triangulated surface) along a line, in place: it keeps its GlobalId. The line is alignment (an IfcAlignment's name, ref, id or GlobalId, IFC 4.3, with heights), or path ([[x, y, z]] in metres in the project's coordinates, for a drive or a ditch in IFC4 too); give one of them. section [[x, y]] is the ground across the line, metres to the left of it and metres over it, such as the underside of a road's lowest layer, [[-4.2, -0.7], [0, -0.6], [4.2, -0.7]]; its points lie apart across the line. sections (1.103.0) is given in its place where the road widens or leans: 2 to 500 {distance, outline}, metres along the line, rising, and the ground across it there, points like those of section and not a closed polygon, as many in every one; from one to the next each point goes evenly, counted from the right, and the first and the last say where the stretch begins and ends, so that from and to are null. Give one of section and sections. The ground lies as the section from the distance from to the distance to along the line (metres; null: the whole line), and from the section's edges, and past both its ends, a slope of slope (rise over run, 0.667 for 1:1.5) goes up where the ground is higher and down where it is lower, until it meets it. The ground inside is laid anew, a row of points every two metres, against the ground that is left, so that the surface stays closed; outside it the terrain is as it was. The road itself is not made: sweep its layers with create_element's shape.alignment. A note gives the volumes taken away and filled, in all and for the road's own stretch without the slopes past its ends; earthworks true writes them in IFC 4.3 as cut_terrain does, an IfcEarthworksCut and an IfcEarthworksFill with their volumes. Refused where the terrain does not reach, or its ground is taken away (from and to give another stretch), where a slope does not meet the ground within 50 metres, and where a bend is tighter than the road and its slopes are wide.

Arguments: `id` (whole number | text), `alignment` (whole number | text | null), `path` (list of [x, y] | null), `from` (number | null), `to` (number | null), `section` (list of [x, y] | null), `sections` (list of object | null), `slope` (number), `earthworks` (true or false | null).

Limits: `max_outline` 500, `max_terrain_section` 50, `max_cross_sections` 500, `max_terrain_slope` 10 ratio, `max_terrain_points` 100000, `max_terrain_triangles` 200000.

## create_building

Add another building on the site, with its own place and storeys (IfcBuilding).

Add a building of its own on the site, such as a second house, a garage or one of several housing types laid out on a plot: an IfcBuilding aggregated in the IfcSite (made when the model has none), placed with its origin at at [x, y] (null: [0, 0]) and elevation metres (null: 0) in the project's coordinates, its x axis turned rotation degrees counter-clockwise (null: 0) from the project's. Give it storeys with create_storeys_and_grid's building; each storey's plane is then the building's, so that walls, slabs and everything else drawn on them in that plane lie where the building stands, turned with it. name is required and unique among the model's buildings, without a slash, since a storey of a building is named building/storey (such as "House B/Plan 1") where storeys of two buildings have the same name; long_name and description (optional) are the building's LongName and Description. In IFC4 and IFC2X3 the building gets ElevationOfRefHeight from the site's elevation that set_site gave. Answers the ref of the building. Since catalogue 1.39.0 site names the site the building goes into, by its name, GlobalId, id or a ref of create_site; null (or left out) is the model's first site, made when it has none, as before. at and elevation stay in the project's coordinates whichever site it is.

Arguments: `name` (text), `long_name` (text | null), `description` (text | null), `at` ([x, y] | null), `elevation` (number | null), `rotation` (number | null), `site` (text | whole number | null).

Limits: `text_length` 200 characters.

## create_existing_building

Add a building that stands already, such as a neighbour's house, as a simple volume with its status (IfcBuildingElementProxy).

Add a building that stands already, such as a neighbour's house or a shed that is to be demolished, as a simple volume from its footprint and its height, as a map gives them: an IfcBuildingElementProxy whose body is outline [[x, y]] (metres in the project's plan, at least three corners, not crossing itself) extruded from base to its top. base (null: the lowest height of the site's terrain at the outline's corners, else 0) and top are metres in the project's height, as create_terrain's heights; give height (metres above base) or top, one of them; it is 0.1 to max_depth metres high. status (null: EXISTING) is NEW, EXISTING, DEMOLISH or TEMPORARY, written in Pset_BuildingElementProxyCommon.Status, the proxy's common set (IFC2X3's has no Status, which a note says); the proxy gets Qto_BuildingElementProxyQuantities NetVolume and NetSurfaceArea. With building true or null it is contained in an IfcBuilding of its own named name, aggregated in the IfcSite and placed at the footprint, so that the building is found by its name; name is then unique among the model's buildings and has no slash. With building false it is contained in the IfcSite itself. Deleting the volume deletes its building too when nothing else is in it. Answers the ref of the volume. Since catalogue 1.31.0 roof {shape, eaves, ridge_along} gives the volume a roof as a map gives its eaves and ridge: shape gable (null) or hip, eaves the project's height of the eaves (at least 0.1 m above base and below the top), the top being the ridge; the walls stand to the eaves and the roof's faces rise from them to the ridge, which runs along the longer side of the footprint's smallest rotated rectangle (ridge_along long or null) or along its shorter side (short; a gable roof only). A hip roof has the same pitch on all four sides, so its ridge is shorter than the rectangle by the rectangle's width. The body is the outline extruded from base to top and clipped by the roof's faces (an IfcBooleanClippingResult with an IfcHalfSpaceSolid per face, the representation Clipping), and the quantities count the roof. A gable or hip roof needs a footprint that is (nearly) its rectangle, leaving at most 1 % of it out; any other shape is refused, to be given as a mesh. shape flat is the volume without a roof, as before, with eaves and ridge_along null. Since catalogue 1.31.0 mesh {points [[x, y, z]], triangles [[i, j, k]]} gives the volume itself instead of outline, base, height, top and roof, which are then null, such as a building of a 3D city model, in metres in the project's coordinates: points within a micrometre of each other are one, every triangle needs an area, and the triangles must close the volume, every edge belonging to exactly two of them (an open set is refused; one that crosses itself is not looked for). They are turned so that they all face outward. The body is an IfcTriangulatedFaceSet with Closed true (Tessellation), in IFC2X3 an IfcFacetedBrep (Brep); the volume is placed at the lowest corner of the points' box, and its quantities are the mesh's volume and area. At most max_mesh_points points and max_mesh_triangles triangles. Since catalogue 1.31.0 building may also name a building the model has, by its name, GlobalId, id or a ref of create_building, to add this volume to it, such as a lower wing beside a neighbour's house: the volume is contained in that building and placed relative to it, and its name need not be unique.

Arguments: `name` (text), `outline` (list of [x, y] | null), `base` (number | null), `height` (number | null), `top` (number | null), `status` (text | null), `building` (true or false | text | whole number | null), `roof` (object | null), `mesh` (object | null).

Limits: `text_length` 200 characters, `max_outline` 500, `max_depth` 200 m, `max_mesh_points` 20000, `max_mesh_triangles` 40000.

## create_property_line

Draw the plot's boundary, a setback line or an easement on the site (IfcAnnotation SURVEY).

Draw a line of the plot on the site, as the cadastral map or the detailed plan gives it: kind boundary (null) is the property boundary, kind setback a line buildings keep behind, such as a building line or the edge of land that may not be built on. outline [[x, y]] is a closed line, such as the boundary round the plot, and points [[x, y]] an open one, such as a setback along one side; give one of them, in metres in the project's plan. It is an IfcAnnotation contained in the IfcSite, placed in the project's coordinates, with ObjectType PROPERTYLINE or SETBACK by kind and, in IFC 4.3, PredefinedType SURVEY (annotation of survey lines and areas); IFC4 and IFC2X3 have no PredefinedType there. Its shape is an 'Annotation' representation of type Curve2D, a polyline in the 'Annotation' sub-context (PLAN_VIEW) of the Plan context, which is made when the model has none, with the model context's map conversion. The IfcSite itself gets no shape, which buildingSMART's rule SPS008 forbids it. land_id (optional), the property's designation in the land register, is written in the site's Pset_LandRegistration.LandID (IFC4 and later; IFC2X3 has no such set, which a note says). name null: Property boundary or Setback line. Answers the ref of the line. Since catalogue 1.67.0 kind easement draws an easement (ObjectType EASEMENT), and a setback line may name the boundary it keeps its distances to (boundary, an id or ref of a closed one): it moves with that boundary and is worked out anew when edit_property_line changes it. With distances, outline and points null, the line itself is worked out: metres from each side of the boundary, one for all sides or one for each, counter-clockwise from the corner drawn first (0 for none). Since catalogue 1.71.0 a setback line goes round several areas when the distances leave several, a curve for each, and further_outlines gives the areas of a drawn one beside that in outline. Since catalogue 1.86.0 a corner may be [x, y, tx, ty]: the side from it to the next corner is then a circular arc by the point [tx, ty], as create_slab's outline has it, in outline, points and further_outlines (the last point of points has none); an arc is one side of the boundary, and the setback line worked out from it has its parallel arc.

Arguments: `outline` (list of [x, y] | null), `points` (list of [x, y] | null), `further_outlines` (list of list of [x, y] | null), `boundary` (whole number | text | null), `distances` ([x, y] | null), `kind` (text | null), `name` (text | null), `land_id` (text | null).

Limits: `text_length` 200 characters, `max_outline` 500.

## copy_building

Copy a building with its storeys and everything in them to another place on the site, mirrored if asked (IfcBuilding).

Copy a building (id: its name, GlobalId, id or a ref of create_building), such as one housing type laid out again on a plot: a new IfcBuilding named name (required, unique among the model's buildings, without a slash), aggregated in the IfcSite and placed as create_building places one, its origin at at [x, y] (null: [0, 0]) and elevation metres (null: 0) in the project's coordinates and its x axis turned rotation degrees counter-clockwise (null: 0), with the original's other attributes, property sets and classes. Each storey of the original gets a copy of the same name, attributes and property sets, placed in the new building as the original stands in its own, so that the copy stands at at and elevation, turned by rotation. Everything contained in the storeys or in the building itself is copied into the copies, with new GlobalIds: walls with their openings, doors and windows, slabs with their openings, roofs and other wholes with their parts (a dormer's too), assemblies with their parts, coverings, columns, stairs, railings and the rest, and the spaces aggregated in the storeys with what they contain; each copy has its original's place relative to the copy of what its original is placed in. Types are shared, not copied (the copies are occurrences of the same types), and so are materials (a material set an element has of its own too), classes and groups; property sets and quantities are copied; owner histories are the change set's. Walls are joined anew and spaces bounded anew; a connection between two copied elements (IfcRelConnectsElements, and IfcRelConnectsPathElements between elements other than walls, such as joined footings) is made between their copies. mirror true makes every copy the exact mirror image of its original in the vertical plane through the new building's local y axis (its x turned to -x): each is placed in the mirror image of its original's frame and its shape is mirrored item by item in its own coordinates (points, profiles, extrusions, clippings, face sets and breps), so that walls with their joins and openings, slabs, roofs, columns, beams, footings, coverings, spaces and the parts of assemblies lie where their mirror images lie. A wall runs from the mirror image of its end to that of its start, keeping create_wall's form with its layers on the mirrored side, and its connections at start and end are swapped. A door or window maps its type's shape through a mirroring transformation operator (IfcCartesianTransformationOperator3D with its x axis negated), and one with a shape of its own has that shape mirrored, so that a door that opened to the left opens to the right; an occurrence that states its hand states the other one, and a type that states one stays shared as it is, which a note says. A shape with an item of another form (such as an L profile) is mapped mirrored as a whole through such an operator, with a note. Grids, and spatial elements in the building other than storeys, are not copied (a note). A building with nothing in it is refused. Answers the ref of the new building, and a note counts the storeys and elements copied (since catalogue 1.58.0; before, it listed each original's GlobalId with its copy's). Since catalogue 1.32.0 a mirrored door or window whose type states its hand takes a type of the other hand instead, as mirror_elements gives one, and maps its shape as it mapped its type's; the original type stays the original building's. Since catalogue 1.33.0 drawings (create_drawing) and their labels in the building are not copied, which a note says, and no copy joins a drawing of its original's.

Arguments: `id` (whole number | text), `name` (text), `at` ([x, y] | null), `elevation` (number | null), `rotation` (number | null), `mirror` (true or false | null).

Limits: `text_length` 200 characters, `max_depth` 200 m.

## remove_properties

Take properties or quantities of given names out of one set of objects, types, materials or profiles.

Take the properties (or quantities) named in properties out of the set named pset that each object or type of ids has of its own, never its type's set through it: a set the object shares with other objects is first made its own, so that the others keep theirs, and a set left without properties is removed. Since catalogue 1.43.0 also out of the sets of materials (materials: the model's materials by name, every material of a name, or STEP id) and profiles (profiles: by ProfileName or STEP id), named as set_properties names them, beside or instead of ids; a material's or a profile's set (IfcMaterialProperties, IFC2X3's IfcExtendedMaterialProperties, IfcProfileProperties) is its own alone, and one left without properties is removed. ids, materials, profiles or a mix are given. Each object, type, material and profile named must have its own set of the name holding every name given; otherwise the step is refused. A property of any kind goes, a list, a bounded value, a table, a reference or a complex property too. Since catalogue 1.56.0 quantities are taken out of a set of quantities whatever its name, such as BaseQuantities or a program's own; where an object has a set of properties and one of quantities of the same name, a name that begins with Qto_ and BaseQuantities mean the quantities, any other the properties. To change a value write it with set_properties instead; to take a whole set off use remove_psets. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. A note gives the counts.

Arguments: `ids` (list of whole number | text), `materials` (list of text | whole number | null), `profiles` (list of text | whole number | null), `pset` (text), `properties` (list of text), `confirm` (true or false | null).

Limits: `max_ids` 500, `max_properties` 50, `text_length` 200 characters.

## set_quantities

Write quantities of a method of measurement of the person's own in a quantity set of its own on objects.

Write quantities measured by a method of the person's own (an area after a national standard such as SS 21054:2020, say) in the quantity set named qto on the objects and types of ids: an IfcElementQuantity with MethodOfMeasurement method, which each object has of its own (one shared with others is made its own first). The base quantities (Qto_..., MethodOfMeasurement BaseQuantities) are measured on the geometry (compute_quantities, and the core for what it makes) and are not written here; a set of another method is never measured over. qto must not begin with Qto_ or Pset_, and method must not be BaseQuantities. Each quantity is {kind, value}: kind one of length, area, volume (in metres, square metres, cubic metres, written in the file's units), count (a whole number), weight, time and number (IFC4X3); value is zero or more.

Arguments: `ids` (list of whole number | text), `qto` (text), `method` (text), `quantities` (object).

Limits: `max_ids` 500, `max_quantities` 50, `text_length` 200 characters.

## remove_psets

Take property sets of given names off objects, types, materials or profiles, such as a program's own set once its content is written IFC's way.

Take the property sets (or quantity sets) named in psets off the objects and types of ids (elements, types, the spatial structure), or with ids null off every object and type that has one, such as a modelling program's own set (BBIM_Array, EPset_Status) once what it held is written the standard's way. A set that no other object or type has is removed with its properties and its relationships; one that others share stays theirs. Since catalogue 1.43.0 sets are taken off materials (materials: the model's materials by name, every material of a name, or STEP id) and profiles (profiles: by ProfileName or STEP id) too, named as set_properties names them, beside or instead of ids; a material's or a profile's set is its own alone and goes with its properties, and other materials and profiles keep theirs. With materials or profiles given and ids null only they lose sets; with all three null every object and type that has one does, never a material or a profile. A standard set of buildingSMART (a name that begins with Pset_ or Qto_) is taken only off the objects, materials and profiles named, never off the whole model at once. A name no object has is no error as long as one of them is found; none found is refused. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. A note gives the counts.

Arguments: `ids` (list of whole number | text | null), `materials` (list of text | whole number | null), `profiles` (list of text | whole number | null), `psets` (list of text), `confirm` (true or false | null).

Limits: `max_ids` 500, `max_psets` 50, `text_length` 200 characters.

## compute_quantities

Measure base quantities on the geometry of elements, or of the whole model, and write them in their Qto_ sets.

Measure the base quantities (Qto_...BaseQuantities) of the elements and spaces of ids, or with ids null of every element and space of the model that has a representation, on their geometry, as Bonsai's Calculate quantities does with IfcOpenShell's calculator (ifc5d, IfcOpenShell's quantity take-off, which the host installs beside IfcOpenShell): gross without the openings and net with them, written in each element's own quantity set of the template's name with MethodOfMeasurement BaseQuantities, in the file's units. A set an element shares with others is left alone. Lengths, areas and volumes are written, not weights. A slab's Width is its thickness, as the template says; for the classes ifc5d's rules give no formula the volume and the surface are measured; a door or window gets Width, Height, Area and Perimeter from its overall size. The elements this change set made or changed in the core's own forms get their exact values from their parameters afterwards. Not for IFC2X3's classes that IFC4 lacks. A note counts the elements measured. Since catalogue 1.58.0 a slab whose body is swept another way than up is measured as it lies, a covering that stands (a board or a sheet on a wall) has its thickness across it, a part that its whole cuts is measured without what is cut, and a door or window that states no overall size takes its opening's.

Arguments: `ids` (list of whole number | text | null).

Limits: `max_ids` 500.

## tidy_owner_history

Merge alike owner histories, applications, people and organisations, and anonymise the people if asked.

Make the model's owner histories and what they name one of each: IfcOwnerHistory, IfcApplication, IfcPersonAndOrganization, IfcPerson, IfcOrganization, IfcActorRole and IfcAddress instances alike in every attribute become one, as a program that writes a new owner history for every change leaves thousands of the same. Applications of the same identifier and version, or of the same full name and version, are one application, as IFC's rules UR1 and UR2 of IfcApplication make them; an application that shares its identifier with another but has another version is identified with its version too (such as Bonsai 0.8.1). An owner history is kept for every change, its user, application, dates and action, since they record who changed what and when; only alike ones merge, and no object loses its owner history. anonymise true (null: false) makes every person the neutral user the core writes itself: Identification user, FamilyName User, no other names or titles, as IfcPerson's rule IdentifiablePerson takes it, and removes the people's addresses (telephone, e-mail and post); organisations stay as they are, and the people then merge into one; since catalogue 1.49.0 the file header's author, organisation and authorisation are emptied too. What of these nothing refers to any more is removed. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. A note gives the counts.

Arguments: `anonymise` (true or false | null), `confirm` (true or false | null).

## tidy_relations

Take the parts of an element out of a spatial container of their own, as IFC keeps a part in its whole alone.

Make the model's spatial relationships as IFC prescribes them: a part of an element (aggregated by an IfcRelAggregates whose whole is an element, such as an assembly's member, a stair's flight or a roof's slab) is in its storey through its whole alone, so it is taken out of a spatial container of its own (IfcRelContainedInSpatialStructure, removed when it contains nothing else). A whole that is in no spatial structure and is no part itself is contained where its first such part was. A reference to a spatial structure (IfcRelReferencedInSpatialStructure) stays. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. The parts are listed as changed, and a note gives the count.

Arguments: `confirm` (true or false | null).

## create_drawing

Store a plan, section or elevation in the model as IFC holds a drawing: its camera, view volume, scale, labels, grid axes, signs and sheet.

A drawing as IFC provides for one, as Bonsai stores it but without a property set of its own: an IfcAnnotation named name (unique among the model's drawings, without a slash) with ObjectType DRAWING (and PredefinedType USERDEFINED in IFC 4.3), placed at the camera: camera.location [x, y, z] in metres, camera.axis the direction it looks in and camera.ref_direction the drawing's right (made square to the axis), so that the annotation's local x is the drawing's right, its y the drawing's up and its z points back toward the viewer, as a camera of OpenGL or Blender looks along its -z. Its 'Box' representation is the view volume, an IfcBoundingBox volume.width by volume.height across the view, centred on the camera, from volume.near to volume.far metres in front of it: the face at near is the cut plane, the face at far the depth seen. It lies in the Annotation sub-context of the model context whose TargetView is target_view (PLAN_VIEW, SECTION_VIEW, ELEVATION_VIEW or REFLECTED_PLAN_VIEW) and whose TargetScale is 1/target_scale (target_scale 100 for 1:100), one sub-context for each view and scale, shared by every drawing of them. storey (a name, building/storey or a GlobalId) puts the drawing in that storey, its camera and labels in the storey's coordinates (x and y in its plane, z up from it); null puts it in the IfcSite, in the project's coordinates. An IfcGroup of ObjectType DRAWING and the drawing's name groups the drawing with its labels by an IfcRelAssignsToGroup, and with members, the elements (ids or refs) the drawing shows, only when that selection differs from what lies in its volume; null when it shows what lies there. Each label is an IfcAnnotation of ObjectType TEXT with an IfcTextLiteralWithExtent (its text, extent [width, height] in metres, centred at position [x, y, z] in the drawing's plane) in the same sub-context, assigned to the element it names (element, optional) by an IfcRelAssignsToProduct. The drawing as a document is an IfcDocumentInformation (Scope DRAWING, Identification identification, null: the name) that an IfcDocumentReference refers to, associated with the drawing by an IfcRelAssociatesDocument. sheet puts it on a sheet, an IfcDocumentInformation of Scope SHEET found by its identification or made, with its name, revision and status (IfcDocumentStatusEnum; null keeps what it has), which relates the documents of the drawings on it by an IfcDocumentInformationRelationship. IFC2X3 is refused: upgrade the model first. Answers the ref of the drawing; the group, the labels and the relationships are listed as created with their GlobalIds. Since catalogue 1.51.0 a label can have a leader: leader is 2 to 20 points [x, y, z] in the drawing's coordinates, as position is, from the label to what it points at, written as a curve (IfcIndexedPolyCurve in an IfcGeometricCurveSet, representation 'Annotation', GeometricSet) in the same IfcAnnotation as the text; null for none. Since catalogue 1.59.0 axes are the lines of a grid's axes on the drawing, as Bonsai stores them: each {grid (an IfcGrid by its name, GlobalId, id or ref), tag (the AxisTag of one of its axes), points (2 to max_dimension_points [x, y, z] in the drawing's coordinates, as a label's position is; an arc by points along it)} is an IfcAnnotation of ObjectType GRID named by the tag, its line a curve (IfcIndexedPolyCurve in an IfcGeometricCurveSet) in the drawing's sub-context, in the drawing's group and assigned to the grid by an IfcRelAssignsToProduct whose Name is the tag, since IFC relates a product to the grid and not to its axis. They are the drawing's own, never members: the grid itself is not to be among members for its axes to be drawn, as Bonsai then leaves its axes out. Since catalogue 1.68.0 annotations are the drawing's signs: each {type, points, closed, text, position, extent} is an IfcAnnotation of its own with the ObjectType type (BREAKLINE, REVISION_CLOUD, STAIR_ARROW, FALL, PLAN_LEVEL, SECTION_LEVEL, ANGLE, RADIUS, DIAMETER, LINEWORK or HIDDEN_LINE, the words Bonsai uses), in the drawing's sub-context and group. points are 1 to max_annotation_points [x, y, z] in the drawing's coordinates, written as a curve (IfcIndexedPolyCurve in an IfcGeometricCurveSet), or as the point when there is one; closed true closes the line, given without its first point again. A sign that says something, such as a cloud's revision or a level's height, has text with its position (the middle) and extent as a label has, in the same IfcAnnotation; null for one without. What a program draws at the line, a zigzag, bows or an arrowhead, is given in points or left to the program that shows the type. Since catalogue 1.82.0 the type SYMBOL is what stands for an element on the drawing, such as an outlet or a valve in an installation drawing, and an annotation takes element (id, ref or GlobalId), the product it stands for, to which it is assigned by an IfcRelAssignsToProduct and with which it is deleted; and lines instead of points, 1 to max_annotation_lines lines of 2 or more points each and at most max_annotation_points together, all in the one IfcGeometricCurveSet, a closed one ending in its first point. One line reads back as points.

Arguments: `name` (text | null), `identification` (text | null), `target_view` (text | null), `target_scale` (number | null), `camera` (object | null), `volume` (object | null), `storey` (text | null), `members` (list of whole number | text | null), `labels` (list of object | null), `axes` (list of object | null), `annotations` (list of object | null), `sheet` (object | null).

Limits: `max_drawing_scale` 100000 ratio, `max_drawing_extent` 10000 m, `max_labels` 500, `max_drawing_axes` 500, `max_drawing_annotations` 500, `max_annotation_points` 500, `max_annotation_lines` 20, `max_dimension_points` 100, `max_ids` 500, `text_length` 200 characters.

## update_drawing

Change a drawing in place, keeping its GlobalIds: its name, view, scale, camera, volume, storey, members, labels, grid axes, signs or sheet.

Change a drawing that create_drawing made (id: the GlobalId, id or ref of its IfcAnnotation or its IfcGroup, or its name) in place, keeping the GlobalIds of its annotation, group, labels and relationships. Each field is as create_drawing takes it; a field left out or null keeps its value, where the drawing is in the model too: a storey alone moves the drawing and its labels into that storey where they stand. A new target_view or target_scale moves its volume and labels into that sub-context, and the one it leaves goes when nothing else uses it. name renames the annotation, the group and the document; identification the document. labels replace its labels in order, the first given changing its first label (a label beyond them is removed, one more is made); [] removes them all. members replace the elements grouped with it; [] leaves none, so that it shows what lies in its volume. sheet moves its document onto that sheet and off the one it was on, which goes when it holds no drawing and nothing else refers to it. Give at least one field besides id. Since catalogue 1.58.0 a drawing that Bonsai made can be changed too, and is then written IFC's way: its view volume gets the IfcBoundingBox create_drawing writes, in the sub-context of its view and scale (read from its EPset_Drawing), beside the solid Bonsai opens its camera from, and both that solid and EPset_Drawing are kept in step, it is contained in its storey or the site, and its sheet relates its document; its own texts, dimensions and markers stay as they are, but for the texts that labels replaces. One in perspective needs volume, and one whose view is none of target_view's needs target_view. Since catalogue 1.51.0 a label's leader is given as in create_drawing: labels replaces each label whole, so one given without leader loses its line, and a new camera or storey leaves the lines where they are. Since catalogue 1.59.0 axes replace the drawing's axes, given as in create_drawing: one of the same grid and tag keeps its GlobalId, the others go, and [] removes them all, also those Bonsai drew. They stay where they are when the camera, the view or the scale changes, so give them anew when they should follow. Since catalogue 1.68.0 annotations replace the drawing's signs, given as in create_drawing: the first of a type changes the first the drawing has of that type and keeps its GlobalId, those left over go, and [] removes them all, also those of these types another program drew; its dimensions and other markers stay. Since catalogue 1.82.0 the first of a type that names the same element (element) is the one changed; a SYMBOL that another program draws by a name in EPset_Annotation, as Bonsai does, is not among them and stays.

Arguments: `id` (whole number | text | null), `name` (text | null), `identification` (text | null), `target_view` (text | null), `target_scale` (number | null), `camera` (object | null), `volume` (object | null), `storey` (text | null), `members` (list of whole number | text | null), `labels` (list of object | null), `axes` (list of object | null), `annotations` (list of object | null), `sheet` (object | null).

Limits: `max_drawing_scale` 100000 ratio, `max_drawing_extent` 10000 m, `max_labels` 500, `max_drawing_axes` 500, `max_drawing_annotations` 500, `max_annotation_points` 500, `max_annotation_lines` 20, `max_dimension_points` 100, `max_ids` 500, `text_length` 200 characters.

## set_revisions

Write the revisions of a sheet's or a drawing's document in the model, the earlier ones too.

The issues of a document (document: the Identification of the IfcDocumentInformation of a sheet, else of a drawing), the oldest first and the one in force last: revision its mark (each once), date the day it was made (YYYY-MM-DD), description what changed and status its IfcDocumentStatusEnum value (since catalogue 1.59.0); null keeps what the document says. The last is written on the document itself. Each earlier one has an IfcDocumentInformation of its own with the same Identification and no Scope, so that it is taken for no sheet and no drawing, and an IfcDocumentInformationRelationship of RelationshipType Replacement relates it (RelatingDocument, the original) to the document (RelatedDocuments, the replacing one). Since catalogue 1.59.0 what a document says follows its revision: when a new issue is written, the one before keeps its status, owner, times and all else on its own record, and the new one starts without a status and validity unless status is given; and a document of the Identification that is neither sheet nor drawing and has a revision of the list becomes that issue's record. Several sheets with the Identification, as other programs write new issues, are refused unless adopt is true: the latest of them in the list is then in force and takes over the drawings on the others, which keep all they say but their Scope. Then every one of their revisions must be in the list. The list replaces what this operation wrote before, so give every revision; one of the same mark keeps its record, and [] takes the earlier ones away and leaves the document as it is. The earlier ones follow when update_drawing changes a drawing's identification, and go with a sheet or a drawing that goes. IFC2X3 is refused: upgrade the model first.

Arguments: `document` (text), `revisions` (list of object), `adopt` (true or false | null).

Limits: `max_revisions` 50, `text_length` 200 characters.

## remove_drawing

Remove a drawing with its labels, group, documents and place on a sheet; the elements it shows stay.

Remove a drawing (id: the GlobalId, id or ref of its IfcAnnotation or its IfcGroup, or its name) with what is its own: its labels and their relationships, its group and the group's relationship, its document (IfcDocumentInformation, IfcDocumentReference and IfcRelAssociatesDocument), its place on a sheet (a sheet left without drawings goes unless something else refers to it) and its sub-context when nothing else uses it. The elements it shows or labels stay. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. The drawing, its labels and its group are listed as deleted. Since catalogue 1.58.0 the annotations another program made for the drawing alone (Bonsai's texts, dimensions and markers), in no other drawing and no spatial structure, go with it, and so does a dimension attached to it (create_dimension's drawing); one that is on another drawing too stays there.

Arguments: `id` (whole number | text), `confirm` (true or false | null).

## set_material_style

Give a material how a drawing draws it where it is cut: its outline, its hatching and its fill (IfcMaterialDefinitionRepresentation).

How every material of the name (material) is drawn where a drawing cuts it, kept in the model: an IfcMaterialDefinitionRepresentation of the material whose IfcStyledRepresentation ('Style', 'Material') holds one IfcStyledItem with an IfcCurveStyle for the cut's outline (curve: colour #rrggbb and width in millimetres on the sheet) and an IfcFillAreaStyle for its area: hatching, up to four sets of parallel lines (IfcFillAreaStyleHatching: angle degrees counter-clockwise from the drawing's x axis, spacing between the lines and width in millimetres on the sheet, colour), and fill, a colour behind them. The styles are of draughting (ModelOrDraughting false): their widths and spacings stay the same on the sheet at every scale. With target_view null the style is the material's in every view (the model context); with target_view, and target_scale for one scale, it is the material's in that view's Annotation sub-context, which create_drawing's drawings of that view and scale share, so a material can be drawn otherwise at 1:50 than at 1:100. It replaces the material's style in the same context; remove true takes that style off (curve, hatching and fill null). Give curve, hatching or fill, or remove true. IFC2X3 is refused. Since catalogue 1.48.0 surface is how the material looks in 3D, in every schema, IFC2X3 too: colour #rrggbb, transparency from 0 (opaque) to 1, reflectance (FLAT, MATT, METAL, GLASS, PLASTIC ...) and roughness from 0 to 1, written as an IfcSurfaceStyle of the material in the model context (target_view null), which the elements of the material get where their shapes have no colour of their own; a note names those that have. The surface and the drawing of the cut are given apart: a step with only one leaves the other as it is, and remove_surface true takes the surface alone off (remove true takes both).

Arguments: `material` (text | null), `target_view` (text | null), `target_scale` (number | null), `curve` (object | null), `hatching` (list of object | null), `fill` (text | null), `remove` (true or false | null), `surface` (object | null), `remove_surface` (true or false | null).

Limits: `max_drawing_scale` 100000 ratio, `text_length` 200 characters.

## set_status

Mark elements as new, existing, to be demolished or temporary, in each one's common property set.

The status of elements (ids or refs) in a renovation or a rebuilding: status is IFC's PEnum_ElementStatus, NEW (to be built), EXISTING (stands and stays), DEMOLISH (stands and is taken down), TEMPORARY (stands for a while, such as a site hut), OTHER, NOTKNOWN or UNSET. It is written as Status in each element's own common property set, whichever its class has, so walls, doors, windows, slabs, roofs, stairs, railings, coverings and proxies are marked in one step: from the element's class up through its superclasses, the first Pset_<Class>Common, else Pset_<Class>TypeCommon (distribution elements and furniture), whose template has Status, such as Pset_WallCommon, Pset_DoorCommon or Pset_BuildingElementProxyCommon. It is set_properties with the set found for each element: the element's own set is written, never its type's, and it stays over a create step's status. A type (which stands for elements of every status), an element whose class has no such set (a space, a storey, an annotation) and an IFC2X3 model, whose common sets have no Status, are refused. The doors and windows of a wall are not marked with it: give them too. A drawing of a phase shows elements by their status (phase_facts).

Arguments: `ids` (list of whole number | text), `status` (text).

Limits: `max_ids` 500.

## create_phase

Create a phase of the work, such as the demolition before a rebuilding, as a task of the project's work schedule.

A phase of the work (B3: what is built, kept and taken down, and when), as IFC4 and later hold one: an IfcTask named name (such as Demolition or Stage 1), with identification (such as E1) and description, or null; predefined_type is its IfcTaskTypeEnum, such as DEMOLITION, DISMANTLE, REMOVAL, CONSTRUCTION, INSTALLATION or RENOVATION (NOTDEFINED for none; IFC4 lacks ADJUSTMENT, CALIBRATION, EMERGENCY, INSPECTION, SAFETY, SHUTDOWN, STARTUP, TESTING and TROUBLESHOOTING). start and finish are its scheduled days as YYYY-MM-DD, or null, written as an IfcTaskTime (ScheduleStart at the start of the first day, ScheduleFinish at the end of the last, ScheduleDuration the days between them). schedule names the IfcWorkSchedule it belongs to as a root task (by an IfcRelAssignsToControl); null is the model's one schedule, or a new one named Phases when it has none, and a schedule of a name the model lacks is made: PredefinedType PLANNED, declared to the IfcProject by an IfcRelDeclares, its StartTime and FinishTime spanning its phases. sequence_after names the phase it follows (its GlobalId, id, ref or name), by an IfcRelSequence FINISH_START, or null. The ref is the phase. A schedule takes one phase of a name. Give elements to the phase with assign_phase and their status with set_status. IFC2X3 is refused. Since catalogue 1.91.0 a logbook, an ACTUAL work schedule whose Identification is LOGBOOK, is never the schedule meant by null, and a note says that it was passed over; name it to write in it.

Arguments: `name` (text), `identification` (text | null), `description` (text | null), `schedule` (text | null), `predefined_type` (text), `start` (text | null), `finish` (text | null), `sequence_after` (whole number | text | null).

Limits: `text_length` 200 characters.

## assign_phase

Give elements to a phase, the one that builds or takes them down, or take them out of it.

Give elements (ids or refs: walls, doors, slabs, proxies, spaces and other products) to a phase (phase: its GlobalId, id, ref or name, as create_phase made it or another program wrote it): the phase's IfcTask operates on them by an IfcRelAssignsToProcess, one for each phase, as IFC relates the objects a process operates on. An element may be in more than one phase, such as one built in one phase and taken down in a later one. With remove true the elements leave the phase, and an assignment left without elements goes. Types, processes, controls and drawings are refused. What the phase does with an element is its status (set_status): DEMOLISH in a demolition, NEW in a construction. IFC2X3 is refused. Since catalogue 1.91.0 ids may name groups too, an IfcGroup or one of its kinds such as a system, for what was done to the whole and not to its parts one by one; a drawing's group is refused.

Arguments: `ids` (list of whole number | text), `phase` (whole number | text), `remove` (true or false | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## remove_phase

Remove a phase with its dates, its sequences and its assignments; the elements stay.

Remove a phase (id: the GlobalId, id or ref of its IfcTask, or its name) with what is its own: its IfcTaskTime, the IfcRelSequence relationships to the phases before and after it, its place in its schedule (IfcRelAssignsToControl), its assignment of elements (IfcRelAssignsToProcess) and the tasks nested in it (IfcRelNests), as another program may have made them. The elements stay, with their status. A schedule left without phases goes too, when nothing but its declaration refers to it. Only when the person asked for it in this conversation; confirm must be true to say so, and the person confirms again before approval. The phase is listed as deleted. IFC2X3's tasks are removed too since 1.49.0.

Arguments: `id` (whole number | text), `confirm` (true or false | null).

Limits: `text_length` 200 characters.

## edit_type

Change a type's layers, or a column, beam or footing type's profile and material, its name or predefined type in place, and its elements with it.

Change a layered type (id: its GlobalId, id or ref; a wall, slab, roof or covering type, or any type whose material is an IfcMaterialLayerSet) in place, as Bonsai edits one, keeping its GlobalId and its layer set. name renames it (and its layer set when that has its name); predefined_type is its PredefinedType from its class's list (a roof type stays ROOF, a slab type does not become one); layers is the full new list of its layers in define_type's form and order, each {material, thickness in metres, category, role}: for a wall from its right side to its left, for a slab, a roof or a covering from the top down (a cladding from its outer face in). The layers are written into the set in place, materials found or made by name as define_type does; null keeps what the type has. When the layers' thickness changes, every element whose layer set usage uses them is fitted to it, and its usage keeps the layers' place about its reference line or plane (OffsetFromReferenceLine scaled in proportion, DirectionSense as it is: a centred wall stays centred, a wall drawn from one face keeps that face), a covering keeping the face against what it covers instead: walls as edit_element changes their thickness (also walls drawn by Bonsai, squared first, with openings that must reach through the new thickness already; create_opening's openings follow), slabs of create_slab's form as edit_element does, and other elements (roof slabs, coverings, slabs drawn by other programs) by their extrusions, whose openings must reach through the new body already. Every element is checked first: when one cannot take the new thickness the step is refused, naming it and why, and nothing changes. An element of the type without a layer set usage of its layers keeps its body, which a note says; a slab that falls over a level underside, which has none, follows them too. Doors and windows are edit_fill_type's; a type that shares its layer set with another type is refused. Since catalogue 1.48.0 a layer whose role is left out keeps the role the set's layer of that material has (null takes it away), and a column, beam or footing type takes name, predefined_type, profile (define_type's, IFC4 and later), material and material_category instead of layers: every element drawn with the type's profile gets the new one, a footing under a wall keeping its top, and an element with a shape of its own keeps it, which a note says. Since catalogue 1.52.0 profile takes outer_fillet, the outer corners' radius of rectangle_hollow, and edge_radius, that of the ends of an l's legs. Since catalogue 1.53.0 a member, pipe, duct, cable carrier or cable type of define_type takes a new profile and material as a beam type does.

Arguments: `id` (whole number | text), `name` (text | null), `predefined_type` (text | null), `layers` (list of object | null), `profile` (object | null), `material` (text | null), `material_category` (text | null).

Limits: `text_length` 200 characters, `max_layers` 20, `max_layers_thickness` 5 m.

## create_site

Add another site to the project, with its own place (IfcSite).

Add a site of its own to the project, such as a second plot: an IfcSite aggregated in the IfcProject (IfcRelAggregates), placed with its origin at at [x, y] (null: [0, 0]) and elevation metres (null: 0) in the project's coordinates, its x axis turned rotation degrees counter-clockwise (null: 0) from the project's, relative to no other placement, as IFC places a site. name is required and unique among the model's sites; long_name and description (optional) are the site's LongName and Description. Put buildings in it with create_building's site, and a grid with create_grid's container. set_site still sets the place on earth of the model's first site. Answers the ref of the site.

Arguments: `name` (text), `long_name` (text | null), `description` (text | null), `at` ([x, y] | null), `elevation` (number | null), `rotation` (number | null).

Limits: `text_length` 200 characters.

## create_grid

Add a grid of its own to a site, a building or a storey, rectangular, radial or axis by axis (IfcGrid).

Add a grid named name (required, unique among the model's grids): an IfcGrid contained (IfcRelContainedInSpatialStructure) in container, a site, a building or a storey, named by its name (a storey as building/storey, such as "House B/Plan 1", where storeys of two buildings have its name), GlobalId, id or a ref of create_site or create_building; a name that more than one of them has is refused, to be given by GlobalId. IFC puts a grid in the spatial structure, never directly in the project (bSI rule SPS007), so the project is refused. storeys (optional) lists other storeys the grid applies to as well, by name, building/storey or GlobalId; it is referenced in each (IfcRelReferencedInSpatialStructure). The axes are either rectangular {x_spacing, x_count, y_spacing, y_count}, as create_storeys_and_grid draws its grid: x_count bays of x_spacing metres along x (U axes A, B, ...) and y_count bays of y_spacing along y (V axes 1, 2, ...), with A1 at the grid's origin (PredefinedType RECTANGULAR in IFC4 and later); or radial (catalogue 1.43.0) {center [x, y] (null: the grid's origin), radii, angles, start_angle, end_angle, inner, outer}, a radial grid as Revit exports one: the U axes are circles about center of the radii (1 to max_grid_axes metres, increasing, each at least 0.01 m beyond the one before), tagged A, B, ... from the inside out, full circles when start_angle and end_angle are null, else arcs running counter-clockwise from start_angle to end_angle (degrees counter-clockwise from the grid's x, end_angle above start_angle by less than 360); the V axes are radial lines at the angles (1 to max_grid_axes degrees, increasing, within less than a full turn, and within the arcs when they are arcs), tagged 1, 2, ..., each from inner (null: 0, the center) to outer (null: the largest radius) metres from the center (PredefinedType RADIAL in IFC4 and later); or u_axes and v_axes, lists of 1 to max_grid_axes axes, each {tag, start [x, y], end [x, y]}, a straight line at least 0.01 m long, or (catalogue 1.43.0) {tag, arc {center [x, y] (null: [0, 0]), radius, start_angle, end_angle}}, a full circle with both angles null or an arc at least 0.01 m long. One of rectangular, radial, or u_axes and v_axes is given. Tags are unique within the grid. Every axis is an IfcGridAxis with SameSense true: a straight one has an IfcPolyline AxisCurve, a full circle an IfcCircle (IFC names the IfcCircle for radial grids, and IfcGridAxis takes any 2D curve), an arc an IfcTrimmedCurve of an IfcCircle trimmed by parameter, its angle in the file's plane angle unit (SenseAgreement true, MasterRepresentation PARAMETER); the circle's own x is the grid's x. The axes' coordinates are metres in the grid's own plane, which lies at origin [x, y] (null: [0, 0]) in the container's plane, turned rotation degrees counter-clockwise (null: 0). The grid gets a FootPrint representation (GeometricCurveSet) of its axes' curves, so that viewers draw it. Answers the ref of the grid.

Arguments: `name` (text), `container` (text | whole number), `storeys` (list of text | whole number | null), `rectangular` (object | null), `radial` (object | null), `u_axes` (list of object | null), `v_axes` (list of object | null), `origin` ([x, y] | null), `rotation` (number | null).

Limits: `text_length` 200 characters, `grid_max_bays` 100, `max_grid_axes` 101, `max_ids` 500.

## edit_grid

Move, rename, add or remove a grid's axes.

Change the axes of grid, named by its name, GlobalId, id or a ref of create_grid, by the changes in order, each one of: {tag, move [dx, dy]}, which moves the axis tagged tag by dx and dy metres in the grid's plane (across it to keep it parallel; along it slides it), {tag, rename}, which gives it the tag rename, {add, tag, start [x, y], end [x, y]}, which adds a straight axis to the grid's U axes (add u) or V axes (add v), {add, tag, arc {center, radius, start_angle, end_angle}} (catalogue 1.43.0), which adds a circular axis as create_grid's u_axes take one, and {remove}, which takes out the axis tagged remove. A circular axis moves as a straight one does (its circle's center moves), and a grid of PredefinedType RECTANGULAR that gets a circular axis becomes IRREGULAR. Every change is checked before anything changes, and the step is refused for an unknown tag, a tag that two of the grid's axes have, a new tag the grid has already, an axis shorter than 0.01 m, a direction (U or V) that would be left without an axis or would get more than max_grid_axes, an axis drawn otherwise than as a polyline, a circle or an arc of a circle to move, and an axis to remove that an element is placed on through an IfcGridPlacement (the elements are named; place them otherwise first). The axes that stay keep their identity (the same IfcGridAxis), so that grid placements on them stay valid, and an element placed on a moved axis moves with it. With extend true (since catalogue 1.87.0) the straight axes that crossed a moved one go on crossing it: one that no longer reaches it is made longer, with the length it had past its outermost crossing, and none is made shorter; null leaves them as long as they are. The grid's FootPrint follows its axes.

Arguments: `grid` (text | whole number), `changes` (list of object), `extend` (true or false | null).

Limits: `text_length` 200 characters, `max_grid_axes` 101.

## create_dimension

Write a measurement into the model as a dimension that other programs draw (IfcAnnotation DIMENSION).

Write a measurement, such as one taken in plan or in 3D, into the model as a dimension, as Bonsai writes one: an IfcAnnotation with ObjectType DIMENSION (and PredefinedType DIMENSION in IFC 4.3; IFC4 and IFC2X3 have no PredefinedType on an annotation), contained in container, a site, a building or a storey, named by its name (a storey as building/storey, such as "House B/Plan 1", where storeys of two buildings have its name), GlobalId, id or a ref of create_site or create_building; never the project. points are 2 to max_dimension_points [x, y, z] in metres in the project's coordinates, each at least 1 mm from the one before; the dimension measures along them, one stretch between each two. Its representation is a polyline through the points (an IfcIndexedPolyCurve, in IFC2X3 an IfcPolyline) in an IfcGeometricCurveSet: when all the points lie at one height (within 0.1 mm) it is 2D in the Plan context's Annotation sub-context (Annotation2D, PLAN_VIEW), else 3D in the Model context's Annotation sub-context (GeometricSet, MODEL_VIEW); the sub-contexts are made when the model has none. It is placed at its first point, its axes the project's, relative to the container. name and description (optional, null when not given) are its Name and Description. delete_elements removes it. Since catalogue 1.58.0 drawing (optional) attaches it to a drawing, by its name, GlobalId, id or a ref of create_drawing: it is then in the drawing's IfcGroup and drawn in 3D in the sub-context of the drawing's view and scale, as the drawing's labels are, and remove_drawing removes it with the drawing; not in IFC2X3, which has no drawings. Answers the ref of the dimension.

Arguments: `container` (text | whole number), `points` (list of [x, y]), `name` (text | null), `description` (text | null), `drawing` (text | whole number | null).

Limits: `text_length` 200 characters, `max_dimension_points` 100.

## create_spatial

Add a site, building, storey, space, zone or facility under the project or a spatial element, where IFC allows it.

Add a spatial element of the class ifc_class (one of spatial_classes that the model's schema has) aggregated (IfcRelAggregates) in parent: the IfcProject (null or "project") or a spatial element named by its name (a storey also as building/storey, such as "House B/Plan 1"), GlobalId, id or a ref of create_site, create_building or create_spatial; a name that more than one spatial element has is refused, to be given by GlobalId. Only what the IFC standards allow under the parent is made, and anything else is refused with the classes that may go there: under IfcProject IfcSite and IfcBuilding (every schema), IfcSpatialZone, IfcExternalSpatialElement and IfcSpace (IFC4, IFC 4.3) and the facilities (IFC 4.3), and in IFC2X3 at most one site; under IfcSite IfcSite, IfcBuilding and IfcSpace (every schema), IfcExternalSpatialElement (IFC4, IFC 4.3) and the facilities (IFC 4.3); under IfcBuilding IfcBuilding and IfcBuildingStorey (every schema) and IfcSpace (IFC 4.3); under IfcBuildingStorey IfcBuildingStorey and IfcSpace; under IfcSpace IfcSpace; in IFC 4.3 under a facility the same facility class, its own part class and IfcSpace, under a part IfcSpace, the same part class and the facilities, under IfcExternalSpatialElement IfcExternalSpatialElement and under IfcSpatialZone IfcSpatialZone. The facilities are IfcFacility, IfcBridge, IfcRoad, IfcRailway and IfcMarineFacility, and their part classes IfcFacilityPartCommon (IfcFacilityPart itself is abstract), IfcBridgePart, IfcRoadPart, IfcRailwayPart and IfcMarinePart. An element of its parent's own class (a site in a site, a building in a building, a part storey in a storey, a space in a space, a part in a part) has CompositionType PARTIAL, any other ELEMENT, where its class has the attribute (zones and external elements have none). Its origin lies at at [x, y] and elevation metres in the project's coordinates, its x axis turned rotation degrees counter-clockwise from the project's; each left out (null) is its parent's own origin, height and turn, and 0 under the project. Under the project it is placed relative to no other placement, as IFC places a site, else relative to its parent's. A storey gets Elevation, its height above its building's origin, in IFC4 and IFC2X3 (IFC 4.3 deprecates it), and a building ElevationOfRefHeight from its site's RefElevation, as create_building gives it. name is required: a site's unique among the model's sites, a building's among its buildings and without a slash, a storey's among the storeys of its building, any other's among its parent's children of its class; long_name, description and object_type (optional) are its LongName, Description and ObjectType. predefined_type (optional) is a value of the class's PredefinedType enumeration in the model's schema, checked, USERDEFINED with object_type; a class without one refuses it. usage_type (optional) is a facility part's UsageType (IfcFacilityUsageEnum: LATERAL, LONGITUDINAL, REGION, VERTICAL, USERDEFINED, NOTDEFINED), which IFC requires: NOTDEFINED when left out. A space made here has no shape (create_spaces makes rooms from the walls that enclose them); IFC2X3's space gets InteriorOrExteriorSpace NOTDEFINED. Answers the ref of the element. Since catalogue 1.53.0 outline draws an IfcSpace or an IfcSpatialZone: 3 to 500 corners [x, y] in metres in the project's coordinates, as at is, without crossing itself, extruded height metres up from elevation (null: up to the next storey, as create_spaces does; 3 m outside a storey). A space gets its Qto_SpaceBaseQuantities and its boundaries to the walls, slabs, doors and windows that touch it, and must not overlap another space of its storey. Without outline it has no shape. Since catalogue 1.86.0 a corner may be [x, y, tx, ty]: the side from it to the next corner is then a circular arc by the point [tx, ty], as create_slab's outline has it, and the shape and a space's quantities follow the arc exactly. Since catalogue 1.93.0 an IfcSpatialZone also goes under the project in IFC 4.3, and with a site, a building, a storey or, in IFC 4.3, a road or another facility as parent it lies under the project and is referenced there (IfcRelReferencedInSpatialStructure), since a zone is no part of the tree of sites and buildings; what is left out of its place is then that parent's own.

Arguments: `ifc_class` (text), `parent` (text | whole number | null), `name` (text), `long_name` (text | null), `description` (text | null), `predefined_type` (text | null), `object_type` (text | null), `usage_type` (text | null), `at` ([x, y] | null), `elevation` (number | null), `rotation` (number | null), `outline` (list of [x, y] | null), `height` (number | null).

Limits: `text_length` 200 characters.

## set_entity_attributes

Set explicit attributes of any instance, rooted or not, to values its schema allows, as the file's records hold them.

Set 1 or more explicit attributes of one instance of any class (an element, a relationship, a placement, a point, a profile, a property ...), named by id (its STEP id, GlobalId or a ref), in place, as an editor of the file's records does. attributes gives each attribute by its name in the model's schema with its value in the JSON form of a STEP value: a number (an integer for an INTEGER, any number for a REAL or NUMBER), a text, true or false for a BOOLEAN and also "UNKNOWN" for a LOGICAL, {"enum": "VALUE"} for an enumeration, {"ref": id} for an instance (a STEP id, GlobalId or ref), a list [...] for an aggregate (a list of lists for a nested one), {"type": "IfcLabel", "value": ...} for a value of a defined type where the attribute is a select (IfcValue, IfcMeasureValue ...), and null for $. Each value is checked against the attribute's type: the right simple type, a text of at most attribute_length characters for an IfcLabel or IfcIdentifier and entity_text_length for any other, an enumeration's own items, a reference only to an instance of a class the type allows (or a subclass), an aggregate within its bounds and a SET or a LIST OF UNIQUE without repeats, a typed value only in a select that holds its type, a text without U+0000 or a lone surrogate (which ISO 10303-21 cannot carry), and null only where the attribute is OPTIONAL; the schema is the file's own (FILE_SCHEMA). Refused, with what is allowed: an attribute the class lacks (the message lists those it has), an inverse or a derived one, the GlobalId (any IfcGloballyUniqueId), a change of class (change_class gives a building element another class), a reference to the instance itself or to one the model lacks, the STEP id guard, and more than max_entity_values values. Every value is checked before any is written, and a failure leaves the instance as it was. Once written, the step must break none of the schema's rules that held before it, or it is refused with the rule's name: the WHERE rules of the instance's entity and of its values' types, those of the instances that refer to it (at most rule_instances) and that it refers to before or after, the global rules (IfcRepresentationContextSameWCS, IfcSingleProjectInstance), the UNIQUE rules (IfcApplication's, IfcPropertyEnumeration's) and the INVERSE counts of the instances it refers to before or after; a rule the file broke already does not count. The WHERE and global rules are IfcOpenShell's compiled EXPRESS and are left out where IfcOpenShell lacks them. No instance is made or removed, so every STEP id stays, and the file's header is not touched; an instance others share (a point, a placement) changes for all of them.

Arguments: `id` (whole number | text), `attributes` (object).

Limits: `attribute_length` 255 characters, `entity_text_length` 10000 characters, `max_entity_values` 10000, `rule_instances` 20000.

## add_to_assembly

Make existing elements parts of an existing assembly, roof, stair or other whole on its storey.

Make existing elements (ids: ids, GlobalIds or refs) parts of an existing whole: an assembly (IfcElementAssembly, as create_assembly makes one) or another element that has parts, such as a roof, a stair, a ramp, a railing or a curtain wall (any element but an opening, a door or a window), named by whole (its id, GlobalId or ref). The whole must stand in a storey (or another spatial element), itself or through the whole it is a part of, and the parts in the same one or another storey of its building; an opening, a door or window in one, and the whole or a whole it is a part of are refused, with what to do instead. A part of another whole is refused too unless move is true: then it goes straight from that whole to this one, and an assembly left without parts is removed, which a note says. As IFC prescribes, the whole aggregates the parts (its IfcRelAggregates, which they join in the order given) and they are no longer contained in the storey themselves, but stand in it through the whole; their placements become relative to the whole's, so nothing moves. Use it to add a slab to a roof that create_roof made, a beam to a frame, or a landing to a stair; create_element's and create_slab's part_of make a new element a part at once. remove_from_assembly takes a part out again, and remove_assembly dissolves an assembly.

Arguments: `whole` (whole number | text), `ids` (list of whole number | text), `move` (true or false | null).

Limits: `max_ids` 500.

## create_group

Make a group, system, zone, distribution system or circuit, or built system, with or without members, where IFC allows it.

Make a group of the class ifc_class (one of group_classes that the model's schema has; null: IfcGroup) named name, with or without members, as the IFC standards allow it in the model's schema, and answer its ref, which set_group, create_group's parent and set_entity_attributes then take. IfcGroup is any collection; IfcSystem a system of elements; IfcZone a zone of spaces, such as a flat or a fire compartment; IfcDistributionSystem a distribution system (heating, ventilation, drainage, electrical ...) and IfcDistributionCircuit a switched part of one, such as an electrical circuit (IFC4 and IFC 4.3); IfcBuiltSystem a system of built elements (load-bearing, outer shell, fenestration ...) in IFC 4.3, which deprecates IfcBuildingSystem, the class of IFC4; IfcStructuralAnalysisModel a structural analysis model. IFC2X3 has IfcGroup, IfcSystem, IfcZone and IfcStructuralAnalysisModel, and a class the schema lacks or deprecates is refused with the one to make instead. name is unique among the model's zones, systems, structural analysis models or IfcGroups, as the class is one; description, object_type and long_name (optional) are its Description, ObjectType and LongName, refused where the class has no LongName (IfcGroup, IfcSystem, IFC2X3's zone). predefined_type (optional) is a value of the class's PredefinedType enumeration in the model's schema (such as HEATING, VENTILATION or ELECTRICAL for a distribution system, LOADBEARING or OUTERSHELL for a built system, LOADING_3D for an analysis model), USERDEFINED with object_type; a class without one refuses it, and an analysis model gets NOTDEFINED, which IFC requires. ids (optional, null for none) are its members, by id, GlobalId or ref, assigned by one IfcRelAssignsToGroup and checked against what the class groups: a zone spaces, spatial zones and zones (IfcZone's rule WR1); a distribution system or circuit distribution elements and ports (create_port), a port in no other distribution system and an element in no other one of the same type; a built system built elements, furnishing, element assemblies and transport elements; an analysis model structural members and connections; a system elements, never openings; a group any object or type, never the project. IFC2X3 requires a group to have members. parent (optional) is a group the new one goes into: a zone into a zone and any group into a group of the class IfcGroup as a member (IfcRelAssignsToGroup; zones are not hierarchical), a distribution system or circuit into a distribution system or circuit and a built system into one of its class as a part (IfcRelAggregates, IFC's partial systems); anything else is refused with what goes where. spatial (optional) is a spatial element the group serves or belongs to, named as create_spatial's parent is (a name, building/storey, GlobalId, id or ref; never the project): in IFC 4.3 any group by an IfcRelReferencedInSpatialStructure, as IFC 4.3 deprecates IfcRelServicesBuildings; in IFC4 and IFC2X3 a system (in IFC4 a zone too, which is one there) by an IfcRelServicesBuildings, and a group that is no system is refused. origin_port (optional) is the port a distribution system or circuit comes from or is hosted by, such as a boiler's outlet or a distribution board's, assigned to it by an IfcRelAssignsToProduct. No IfcRelDeclares is made: it declares the project's types and libraries, not its groups. Everything is checked before anything is made. Since catalogue 1.48.0 also IfcAsset, the elements managed as one with a value, and IfcInventory, a list of assets, spaces or furniture (predefined_type ASSETINVENTORY, SPACEINVENTORY or FURNITUREINVENTORY, which says what its members are), in IFC4 and IFC 4.3; an asset goes into an inventory of assets as a member (parent). set_asset gives them their facts. IFC2X3 requires values and persons of them and is refused.

Arguments: `ifc_class` (text | null), `name` (text), `description` (text | null), `object_type` (text | null), `long_name` (text | null), `predefined_type` (text | null), `ids` (list of whole number | text | null), `parent` (whole number | text | null), `spatial` (text | whole number | null), `origin_port` (whole number | text | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## create_port

Add a distribution port (an inlet or outlet) to a pipe, duct, cable, terminal or other distribution element.

Add a port (IfcDistributionPort) to a distribution element (IfcDistributionElement: a pipe, duct, cable, fitting, terminal, piece of equipment or the like) named by element (its id, GlobalId or ref), where it connects to another element's port (connect_ports), and answer its ref. name is required, such as In, Out or Supply. flow_direction is SOURCE (the flow leaves the element there), SINK (it enters), SOURCEANDSINK (both ways) or null for NOTDEFINED. predefined_type (IfcDistributionPortTypeEnum: CABLE, CABLECARRIER, DUCT, PIPE, in IFC 4.3 also WIRELESS; USERDEFINED with object_type) and system_type (IfcDistributionSystemEnum, such as HEATING, VENTILATION or ELECTRICAL) are checked against the model's schema; IFC2X3's port has neither and refuses them. at is [x, y, z] metres in the element's own coordinates (null: its origin); the port is placed relative to the element's placement, so it moves with it. In IFC4 and IFC 4.3 the element nests the port (IfcRelNests, its relationship of ports, made when it has none), in IFC2X3 an IfcRelConnectsPortToElement relates them; a port is not contained in a storey, it is where its element is. A port may be a member of a distribution system (create_group's or set_group's ids) or the port a system comes from (create_group's origin_port). delete_elements deletes an element's ports with it. Since catalogue 1.73.0 the port is turned as IFC4 and IFC 4.3 have it: its Axis points the way the flow goes, out of the element for SOURCE, SOURCEANDSINK and NOTDEFINED and into it for SINK, and its RefDirection along the profile's x. The way out is read from the element's shape, along its line at an end and out of its face elsewhere; where the shape does not tell, or at is null, the port keeps the element's axes. Since catalogue 1.89.0 a PIPE or DUCT port at an end of a segment or fitting drawn along a line gets the section's size in the standard's set, Pset_DistributionPortTypePipe (OuterDiameter, InnerDiameter) or Pset_DistributionPortTypeDuct (NominalWidth, NominalHeight, NominalThickness); one beside the line, on another element or in IFC2X3 gets none.

Arguments: `element` (whole number | text), `name` (text), `flow_direction` (text | null), `predefined_type` (text | null), `system_type` (text | null), `object_type` (text | null), `at` ([x, y] | null).

Limits: `text_length` 200 characters, `max_depth` 200 m.

## connect_ports

Connect two ports of two elements, from the source to the sink, or take their connection away.

Connect the port port to the port other (ids, GlobalIds or refs of create_port) by an IfcRelConnectsPorts, or with remove true take their connection away. The ports are on two elements; a port connects to one other port at most (IFC's ConnectedTo and ConnectedFrom are SET [0:1]), so one connected already is refused, with the port it is connected to. The flow runs from the relating port to the related one: a SOURCE is the relating port and a SINK the related one, and when neither is directed, port is the relating one. Refused: a SOURCE with a SOURCE and a SINK with a SINK, a port that flows both ways (SOURCEANDSINK) with one that flows one way (NOTDEFINED goes with any), and in IFC4 and IFC 4.3 ports of two kinds (PredefinedType, such as DUCT and PIPE) or of two system types (SystemType), where both are given. realizing_element (optional) is the element the connection runs through, such as the duct between a fan and a terminal when the ducts have no ports of their own (RealizingElement).

Arguments: `port` (whole number | text), `other` (whole number | text), `realizing_element` (whole number | text | null), `remove` (true or false | null).

## normalize_georeference

Move the site's turn and offset into the map conversion, so the building lies square in the project and stays put on the map.

Make the model's georeferencing the native IFC way that buildingSMART advises: the building is modelled square to the project's axes, and its true turn and place on the map are in the map conversion (IfcMapConversion; ePSet_MapConversion in IFC2X3), not in the IfcSite's placement. The top IfcSite's turn about the vertical and its offset are moved into the map conversion (the new conversion is the old one after the site's placement), the site's placement becomes the identity, and what is placed relative to the site keeps its relative placement, so every element keeps its place on the map; a placement relative to nothing else and a shape without a placement keep their places too. Every parent representation context gets the same conversion, and TrueNorth is set to true north by it (the conversion's turn less the meridian convergence at its origin, as the map's north is not true north; in a system whose convergence is not known one that is there is kept). The notes give the turn in degrees and the offset in metres that moved. A model that has a conversion takes no fields. A model without one needs crs (an EPSG code, as set_site takes it), eastings and northings: the map coordinates of the project's origin in metres, with height (null: 0) the origin's height, and rotation the turn from grid east to the project's X axis, counter-clockwise positive, before the site's (null: the turn TrueNorth gives, else 0). Give rotation 0 when TrueNorth only repeats the site's turn, a known export fault (georeference_report warns of it). Without a conversion and without crs the step is refused: an IfcMapConversion needs a target CRS. With several top sites the first one's placement goes into the conversion and the others keep their places. Refused: a tilted site, a site placed relative to another placement, a placement along an alignment, and a coordinate operation other than a plain IfcMapConversion.

Arguments: `crs` (text | null), `eastings` (number | null), `northings` (number | null), `height` (number | null), `rotation` (number | null).

Limits: `text_length` 200 characters.

## attach_fill

Put doors, windows and openings that lie loose into the wall, slab or roof they stand in.

Repair of an imported file: doors and windows without an opening, and openings without a host, are put in the wall, slab or roof they stand in (IfcOpeningElement, IfcRelVoidsElement, IfcRelFillsElement). ids: the doors, windows and openings. host (null: found by where their bodies lie) names the element they are in, for all of them; an element with no host round it, or more than one, is left and named, never guessed, and when none can be attached the step is refused. An unfilled opening that is there already is used; else one of the door's or window's size is made through the host's thickness. Each keeps its GlobalId, its storey and its place. Where the host's own shape already lacks material there, the opening is made all the same and a note says so: run rebuild_as_extrusion with openings true first, and the wall becomes whole with real openings. The notes say what was found, changed and left.

Arguments: `ids` (list of whole number | text), `host` (whole number | text | null).

Limits: `max_ids` 500.

## rebase_coordinates

Move the model's coordinates near the project's origin, the offset kept in the map conversion.

Repair of an imported file whose coordinates are far from the project's origin (georeference_report tells): point ([x, y, z] in metres in the project's coordinates; null: the building's south-west corner rounded down to whole hundreds of metres, height 0) becomes the origin. Every element moves by the same offset, and shapes whose own points lie far from their placement get them moved to it; one that cannot be moved whole is left and named. conversion move (null) puts the offset in the map conversion, so the building stays put on the map; keep leaves the conversion as it is, for a model whose coordinates hold the map's offset although the conversion gives it too. A model without a conversion needs crs, the EPSG code its coordinates are in. Other models of the same federation must be moved by the same point. confirm must be true: ask the person first. Refused: a building within 1000 m of the origin when point is null, and placements along an alignment.

Arguments: `point` ([x, y] | null), `conversion` (text | null), `crs` (text | null), `confirm` (true or false | null).

Limits: `text_length` 200 characters, `rebase_far` 1000 m.

## merge_storeys

Merge storeys that are one into one of them, everything kept where it stands.

Repair of an imported file with storeys that are no storeys (help levels of the exporting program): the storeys in ids are merged into into, a storey of the same building (its name, building/storey, GlobalId or id). What they hold keeps its GlobalId and its place in the world, and the empty storeys are deleted. The notes give the height between them and what was theirs alone and went with them (property sets, classes, documents). confirm must be true: ask the person first.

Arguments: `ids` (list of whole number | text), `into` (text | whole number), `confirm` (true or false | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## edit_storey

Change a storey's name, description, long name or elevation in place.

Change a storey (storey: its name, building/storey, GlobalId, id or ref) in place: name (unique in its building), description, long_name and elevation, metres above its building's origin; null keeps what it has, and an empty description or long_name clears it. The elevation is written in the storey's placement and, except in IFC 4.3, in its Elevation; a storey whose Elevation disagrees with its placement is put right by giving the elevation again. When the storey holds something and would move, contents is needed: move, it goes along, or stay, it keeps its place in the world. Ask the person which.

Arguments: `storey` (text | whole number), `name` (text | null), `description` (text | null), `long_name` (text | null), `elevation` (number | null), `contents` (text | null).

Limits: `text_length` 200 characters.

## adopt_guids

Give elements back the GlobalIds they had in an earlier version of the model.

Repair of a file that a program exported with new GlobalIds: the elements that are the same as in an earlier version get their GlobalIds back, so that issues, phases and changes tied to them go on. Give pairs, [{id, global_id}] (the element here and the GlobalId it is to have; two may change places), or library, the name of the earlier version that the host opened. With library an element whose GlobalId the earlier version lacks is paired by by: tag (null; Tag, where programs write their own element id) or name, with the same class, unique in both and no farther away than distance metres (null: 0.5); ids limits it to some elements. What is not certain is left and named, never guessed. Two objects never get the same GlobalId. confirm must be true: ask the person first.

Arguments: `pairs` (list of object | null), `library` (text | null), `by` (text | null), `distance` (number | null), `ids` (list of whole number | text | null), `confirm` (true or false | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## renew_guids

Give new GlobalIds to objects that share one, or whose GlobalId is not one.

Repair of a file that breaks IFC's rule that every GlobalId is unique. ids null: of the objects that share a GlobalId one keeps it (the project and the spatial structure before elements, elements before types, those before groups, property sets and relationships, then the lowest id), and the others, and those whose GlobalId is no valid one, get new ones; a model without the fault is left as it is. ids: these objects get new GlobalIds, such as those of a project that a program gives the same in every file; name duplicates by STEP id. References from outside the model (issues, links) to a changed GlobalId are lost, which is why confirm must be true: ask the person first.

Arguments: `ids` (list of whole number | text | null), `confirm` (true or false | null).

Limits: `max_ids` 500.

## remove_representation

Take a shape off elements whose parts have it already, so nothing is drawn and counted twice.

Repair of a whole (a curtain wall, a roof, a stair, an assembly) that has a shape although its parts have theirs: the representation of the given identifier (null: Body) is taken off the elements in ids. An element that would be left without a shape, itself and in its parts, is left and named unless empty is true. A shape that is the type's goes from the element alone. The element keeps its GlobalId, properties, type and other representations. confirm must be true: ask the person first.

Arguments: `ids` (list of whole number | text), `identifier` (text | null), `empty` (true or false | null), `confirm` (true or false | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## rebuild_as_extrusion

Make shapes of facets that are prisms into extrusions, which can then be edited.

Repair of an imported file whose walls, slabs, columns and beams are drawn as facets (BREP, triangulated face sets): a closed shape that is a prism, all its corners on two parallel planes within tolerance metres (null: 0.001), becomes one extrusion (IfcExtrudedAreaSolid) in the same place, which edit_element and the other operations can change. A shape that is no prism, is not closed or has too many triangles is left and named with why. openings true: a wall drawn with its holes is made whole and each hole becomes an IfcOpeningElement, which attach_fill then puts the doors and windows in. first_layer says where the first of the element's material layers lies when they do not read the same both ways: right or left of a wall seen from its start to its end, top or bottom of a slab; without it the layers get no usage and a note says so, since the file does not tell. A shape that comes from the type is rebuilt for all its occurrences. The notes give the volume before and after.

Arguments: `ids` (list of whole number | text), `tolerance` (number | null), `openings` (true or false | null), `first_layer` (text | null).

Limits: `max_ids` 500, `max_prism_tolerance` 0.05 m, `max_prism_triangles` 50000.

## merge_stacked

Merge walls or columns that a program split by storey into one from foot to top.

Repair of walls, columns or other elements that a program split at every storey: the elements in ids (two or more of the same class and type, each one upright extrusion of the same outline beginning where the one below ends) become one, the lowest, which keeps its GlobalId, storey and properties and reaches over all of them; the other storeys reference it. Openings, doors, windows and coverings go to it with their GlobalIds. The other elements are deleted, and the notes name them and the properties in which they differed. A gap, an overlap or another outline is refused. confirm must be true: ask the person first.

Arguments: `ids` (list of whole number | text), `confirm` (true or false | null).

Limits: `max_ids` 500.

## repair_geometry

Take away repeated points, empty faces and empty shapes that change nothing of the look.

Repair of faults in shapes that validation finds and that change nothing of what they look like: a point repeated after itself in a polyline or a face's loop (within tolerance metres; null: 0.000001, at most 0.001), faces and triangles that have fewer than three corners, and representations without items. ids: the elements; null: the whole model. The notes count what was changed and name elements that are left without a shape, which must be drawn again in the program they came from.

Arguments: `ids` (list of whole number | text | null), `tolerance` (number | null).

Limits: `max_ids` 500, `max_repair_tolerance` 0.001 m.

## set_group_parent

Put a group, zone or system that exists into another, or take it out.

Put an existing group (id) into another (parent) where IFC allows it: a zone into a zone and any group into a group of the class IfcGroup as a member (IfcRelAssignsToGroup), a distribution system or circuit into a distribution system or circuit and a built system into one of its class as a part (IfcRelAggregates, IFC's partial systems); anything else is refused with what goes where. It leaves the groups it was in, which a note names, unless keep is true: a member may be in several groups, a part in one whole only. parent null takes it out of every group it is in. A group never goes into itself or into a group that is in it. In IFC2X3, where a group cannot be empty, the last member of a group does not leave it. create_group's parent does the same for a new group.

Arguments: `id` (whole number | text), `parent` (whole number | text | null), `keep` (true or false | null).

## set_asset

Give an asset or an inventory its identification, owner, user, values and date.

The facts of an asset (IfcAsset) or an inventory (IfcInventory) that create_group made and set_group gave members, in IFC4 and IFC 4.3. For an asset: identification (its number in the asset register), owner and user (organisations by name, the model's or new ones, never persons), date (the day it was taken into use, YYYY-MM-DD) and the values original_value, current_value, replacement_value and depreciated_value. For an inventory: owner (the organisation responsible for it, its Jurisdiction), date (the day it was last updated), original_value and current_value. The values are in the project's currency; a model without one needs currency (ISO 4217, such as SEK), and another than the model's is refused, since a project has one. null leaves a fact as it is, and an empty text takes it off. A responsible person is never written.

Arguments: `id` (whole number | text), `identification` (text | null), `owner` (text | null), `user` (text | null), `date` (text | null), `original_value` (number | null), `current_value` (number | null), `replacement_value` (number | null), `depreciated_value` (number | null), `currency` (text | null).

Limits: `text_length` 200 characters.

## nest_elements

Attach components to an element (IfcRelNests), such as a tap to a basin, or take them out again.

Nest elements (ids) in another (host): IFC's relation for a component attached to its host, such as a tap on a basin, a sensor on a duct or fasteners on a beam, unlike a part that makes up a whole (create_assembly). They leave their former host, come after what the host nests already in the order given, and are placed relative to it so that they follow it; nothing moves. Since catalogue 1.72.0 they stay contained in their storey, or are contained where the host is when they lie in none; naming the host they are nested in already mends one that an earlier version took out of its storey. buildingSMART's validation rules disagree on nested elements (issue 497 of ifc-gherkin-rules is open): one that keeps its storey is remarked on by SPS005, and one without would be by SPS007; it is kept, as other programs find the element on its storey and the standard exempts only parts of a whole from containment. host null takes them out: they stay contained where they are. Openings, doors and windows in them, ports (add_port) and parts of a whole are refused, as is an element that the host belongs to. copy_elements copies an element with what is nested in it, and delete_elements deletes it with it. IFC2X3 nests only objects of one class in each other, so there the operation is refused.

Arguments: `ids` (list of whole number | text), `host` (whole number | text | null).

Limits: `max_ids` 500.

## move_spatial

Move a site, building, storey, space or other spatial element to another parent.

Put a spatial element (id: its name, a storey also as building/storey, its GlobalId, id or ref) with everything it holds under another parent (null or "project": the project; otherwise named as id), where IFC allows it, as create_spatial says for each class. keep_place true, or null, leaves it and what it holds where they stand in the world; false keeps their place relative to the parent, so that they move as the new parent lies to the old: a storey put wrongly in the neighbouring house of a copy goes to the same place in its own. Its CompositionType, a storey's Elevation and a building's height above the sea follow. Refused: a parent inside it, a name that is taken there, and in IFC2X3 a second site under the project. GlobalIds are kept. Ask the person whether it should move when the two parents lie apart.

Arguments: `id` (text | whole number), `parent` (text | whole number | null), `keep_place` (true or false | null).

## join_walls

Join walls with a mitre, a butt or a tee, extending or trimming them to where they meet.

Join walls the way the person says; walls whose lines meet are joined by the app anyway, a corner at right angles with the thicker, then the longer, wall running through, one at another angle with a mitre (since catalogue 1.107.0; it was left as drawn before), and an end against the side of another wall cut along its face, so use this for another kind of joint, and to extend or trim two walls to each other. ids names walls of one storey (ids, GlobalIds or refs). With two walls mitre and butt first move the nearest end of each along its line to where the lines cross (ends names the end, start or end, that moves in each instead), and tee the nearest end of the first to the second's line, which must reach there. join is mitre (both ends cut along the corner's diagonal, at any angle; since catalogue 1.108.0 a sharp corner of upright straight walls, under 60 degrees when they are as thick, has its point cut off square where it would reach further than the thicker wall's thickness from where the walls' centre lines cross, and since catalogue 1.109.0 one where a wall leans or curves too, which is then mitred also when the app joins the walls by itself), butt (the first runs through to the second's outer face and the second stops at the first's inner face), tee (the first stops at the second's face) or none (their joint is taken apart and their ends are square again; since catalogue 1.53.0 they also stay apart when they or others are changed later, which an IfcRelConnectsElements named Apart between them says, until they are joined again, and walls that are not joined yet are taken too). With more than two walls mitre and butt join every corner where two of them meet already, the one named first in ids running through each butt; since catalogue 1.55.0 corners says otherwise of single corners: walls is the corner's two (as ids names them), through the one of them that runs through a butt joint, and join mitre, butt or none for that corner (null: butt when through is given, else the step's join). The joint is an IfcRelConnectsPathElements whose Description is MITRE or BUTT, the wall that runs through relating, and a wall edited or moved later is joined the same way again where it still meets the other. Walls in line or side by side are refused. A curved wall is neither extended nor trimmed: its end must lie at the other's already. Openings keep their place.

Arguments: `ids` (list of whole number | text), `join` (text), `ends` (list of text | null | null), `corners` (list of object | null).

Limits: `max_ids` 500, `min_wall_length` 0.01 m.

## clip_elements

Clip elements by another one: take away what lies inside it, or keep what lies below or above a slab or a roof.

Clip elements where they overlap another one, as a wall round a column that passes through it, a beam under a roof or a column up to a sloping slab. ids are the elements that lose a part, by the element that clips them (ids, GlobalIds or refs). keep null takes away what lies inside by's body (its parts' too, its openings not taken into account); below keeps what lies below the underside of by, a slab or a roof, and above what lies above the top of by, a slab: the plane goes on past the slab's edges. The clipping is made of the bodies as they stand: it moves with the element, but does not follow by when that changes, and the element's measures change only once it is taken off. remove true, with by and keep null, takes all such clipping off the elements of ids. Extend walls under a roof with extend_walls instead, which also gives them their height. Elements that do not overlap by, doors, windows and openings, and elements whose shape is mapped from a type are refused.

Arguments: `ids` (list of whole number | text), `by` (whole number | text | null), `keep` (text | null), `remove` (true or false | null).

Limits: `max_ids` 500.

## create_work_schedule

Create a work schedule, which the tasks of the work belong to.

A work schedule (an IfcWorkSchedule) named name, with identification, description and predefined_type: PLANNED, BASELINE (a plan kept to compare with), ACTUAL (what was done) or NOTDEFINED, or null. start and finish are its days as YYYY-MM-DD, or null; once its tasks have days its start and finish span them, but a start given before the first of them stays, and so does a finish given after the last, and IFC requires a start, so without one it is the time the schedule is made. plan names the work plan it is a part of (IfcWorkPlan, by an IfcRelAggregates), made when the model has none of the name, or null; without a plan the schedule is declared to the project. The ref is the schedule. Its tasks are made with create_task. A name the model has is refused. IFC2X3 requires identification.

Arguments: `name` (text), `identification` (text | null), `description` (text | null), `predefined_type` (text | null), `start` (text | null), `finish` (text | null), `plan` (text | null).

Limits: `text_length` 200 characters.

## create_task

Create a task or a milestone of a work schedule, also as a part of another task.

A task of the work (an IfcTask) named name, with identification (such as 2.1), description and predefined_type (its IfcTaskTypeEnum, such as CONSTRUCTION, INSTALLATION or DEMOLITION), or null. schedule names the work schedule it belongs to; null is the model's only one. parent names the task it is a part of instead, whose schedule it is then in (IfcRelNests); it comes last in it. milestone true makes it a point in time: its day is start or finish, and it has no duration. start and finish are its scheduled days as YYYY-MM-DD, both included, and duration its whole days (elapsed time); two of the three give the third, and null leaves out what is not known. after lists the tasks it follows (each FINISH_START; another type or a lag is given with link_tasks). Tasks and schedules are named by GlobalId, id, ref or name. The ref is the task: assign_phase gives it its elements, set_task_time its times, and remove_phase removes it. create_phase is the shorter way to a phase of a renovation. IFC2X3 requires identification and has no predefined_type. Since catalogue 1.67.0 worktime true counts the duration in the days the task's work calendar works (its whole's or its schedule's, given with assign_work_calendar) instead of elapsed time; not in IFC2X3. Since catalogue 1.91.0 a logbook, an ACTUAL work schedule whose Identification is LOGBOOK, is never the schedule meant by null, and a note says that it was passed over; name it to write in it. Since catalogue 1.112.0 procedures lists the points of the task in order, such as what must be done before a work order is closed, each a name written as an IfcProcedure nested in the task; remove_phase takes them with it. IFC2X3 is refused them.

Arguments: `schedule` (whole number | text | null), `parent` (whole number | text | null), `name` (text), `identification` (text | null), `description` (text | null), `predefined_type` (text | null), `milestone` (true or false | null), `start` (text | null), `finish` (text | null), `duration` (whole number | null), `worktime` (true or false | null), `after` (list of whole number | text | null), `procedures` (list of text | null).

Limits: `text_length` 200 characters, `max_ids` 500, `max_days` 36500.

## set_task_time

Set a task's scheduled and actual days, its duration and how much of it is done.

The times of a task (task: its GlobalId, id, ref or name), as its IfcTaskTime holds them, made when it has none: start and finish, its scheduled days as YYYY-MM-DD, both included, and duration, its whole days (elapsed time), two of which give the third; actual_start and actual_finish; and completion, how much is done from 0 to 1 (0.5 is half). null leaves a value as it is; an empty text takes a day off, and completion 0 takes the completion off, since IFC holds only a share above zero. A milestone has one day and no duration. The schedule's start and finish follow. No other task moves: days that break a sequence, or lie outside the task it is a part of, are said in a note. Since catalogue 1.67.0 worktime true makes the duration working days, counted by the task's work calendar (its own, its whole's or its schedule's), and false elapsed time; null keeps what it is, so that a task whose duration is working time keeps it when it gets other days. Since catalogue 1.72.0 a task moved as a whole, its start and finish by as many days, keeps its duration as it is written, also in hours. IFC2X3 has only elapsed time. Since catalogue 1.91.0 recurrence makes it a task that comes back, such as an inspection every third year: type YEARLY_BY_DAY_OF_MONTH with months (1 to 12) and days (of the month), or MONTHLY_BY_DAY_OF_MONTH with days alone; interval the years or months between, 1 when null, counted from the task's start; occurrences how many times, null without end. Written as an IfcTaskTimeRecurring with an IfcRecurrencePattern, every other value of the time kept; with every value null (or {}) the task no longer comes back. IFC2X3 has none. Since catalogue 1.100.0 also WEEKLY with weekdays (1 Monday to 7 Sunday), MONTHLY_BY_POSITION with one weekday in weekdays and position, which of them in the month (1 the first, -1 the last), such as the first Monday, and DAILY with neither; interval is then the weeks, months or days between. A type takes the fields named for it here, all of them and no other.

Arguments: `task` (whole number | text), `start` (text | null), `finish` (text | null), `duration` (whole number | null), `worktime` (true or false | null), `completion` (number | null), `actual_start` (text | null), `actual_finish` (text | null), `recurrence` (object | null).

Limits: `text_length` 200 characters, `max_days` 36500.

## link_tasks

Set the order of two tasks, its kind and its lag, or take it away.

The order of two tasks (an IfcRelSequence): to follows from (each a GlobalId, id, ref or name) by type: FINISH_START (to starts when from is finished, the default), START_START, FINISH_FINISH or START_FINISH, with lag whole days between them (elapsed time, negative for a lead), or null. A sequence the two have already is changed and keeps its GlobalId: null leaves its type or its lag, and lag 0 takes the lag off. remove true takes the sequence away. No task moves: days that break the sequence are said in a note. A sequence that goes in a circle, or between a task and one it is a part of, is refused. Since catalogue 1.67.0 worktime true counts the lag in working days, by the work calendar of to, and false in elapsed time; null keeps what a sequence has. IFC2X3 has only elapsed time.

Arguments: `from` (whole number | text), `to` (whole number | text), `type` (text | null), `lag` (whole number | null), `worktime` (true or false | null), `remove` (true or false | null).

Limits: `text_length` 200 characters, `max_days` 36500.

## move_task

Move a task, with what is nested in it, to another place in its plan.

A task (task: its GlobalId, id, ref or name when only one has it) moved with everything nested in it by one of parent (the task it comes last in), schedule (the work schedule whose root tasks it comes last among) and before (the task it comes just before, in that task's place in the tree); the others are null. It keeps its GlobalId, days, sequences, calendar and elements, and comes under the schedule of its new place. A task cannot be moved into itself, nor into a task that it, or a task in it, has a sequence with: take that away with link_tasks first. No day changes: days outside the new whole, a broken sequence, and working time that the work calendar of the new place counts otherwise are said in a note.

Arguments: `task` (whole number | text), `parent` (whole number | text | null), `schedule` (whole number | text | null), `before` (whole number | text | null).

Limits: `text_length` 200 characters.

## create_cost_schedule

Create a cost schedule, such as an estimate or a bill of quantities, which the cost items belong to.

A cost schedule (an IfcCostSchedule) named name, with identification, description, status (a text, such as DRAFT or APPROVED) and predefined_type: BUDGET, COSTPLAN, ESTIMATE, TENDER, PRICEDBILLOFQUANTITIES, UNPRICEDBILLOFQUANTITIES, SCHEDULEOFRATES or NOTDEFINED, or null. currency (ISO 4217, such as SEK) sets the project's currency when it has none; another than the project's is refused, since a project has one. The ref is the schedule, declared to the project. Its items are made with create_cost_item. A name the model has is refused, and delete_elements removes a schedule. IFC2X3 requires identification.

Arguments: `name` (text), `identification` (text | null), `description` (text | null), `predefined_type` (text | null), `status` (text | null), `currency` (text | null).

Limits: `text_length` 200 characters.

## create_cost_item

Create a cost item with its unit prices and quantities, in a cost schedule or under another item.

A cost item (an IfcCostItem) named name, with identification (such as 1.2) and description. schedule names the cost schedule it is a root item of; null is the model's only one. parent names the cost item it is a part of instead (IfcRelNests); it comes last in it. values are its unit prices, each {amount, category, unit_basis}: amount in the project's currency (set by create_cost_schedule's or set_units' currency), category such as Material or Labour, and unit_basis what the amount is for, such as {value 1, unit m2} or {value 100, unit m}, or null for one of the item's quantity. A value of a category without an amount is the sum of what the items nested in it cost of the category (* for all). quantities are {name, value, unit} of one kind, which add up: unit m, m2, m3, kg, t, h, d or pcs. The item's cost is its amounts times its quantity (once when it has none). assign_cost gives it the elements it covers, and their own quantities. Schedules and items are named by GlobalId, id, ref or name. The ref is the item; delete_elements removes it with the items nested in it. IFC2X3 requires an amount and a category of each value and has no identification and no quantities of an item.

Arguments: `schedule` (whole number | text | null), `parent` (whole number | text | null), `name` (text), `identification` (text | null), `description` (text | null), `values` (list of object | null), `quantities` (list of object | null).

Limits: `text_length` 200 characters, `max_cost_values` 50, `max_quantities` 50.

## assign_cost

Give a cost item the elements it covers, and their quantities, or take them away.

The elements a cost item covers (item: its GlobalId, id, ref or name; ids: elements, spaces, tasks or resources), by an IfcRelAssignsToControl. quantity_name makes the elements' own quantities of that name the item's quantities, such as NetSideArea, or Qto_WallBaseQuantities.NetSideArea when an element has the name in more than one set: the item then follows the elements, also when they are measured anew. Every element must have the quantity (compute_quantities and set_quantities give one), all of one kind and unit, and an item with a quantity of its own is refused, since the two would be added. Nothing is counted twice: where the item covers a whole and all the parts that make it up, the parts' quantities are taken and not the whole's, and where only some of them are there, the whole's and not theirs. A whole without a shape of its own is its parts; one with a shape is them when its walls, slabs, plates, members and other building parts have at least 80 % of its volume. Claddings, reinforcement and fittings are always added. The elements stay under the item, and a note says what was left out, also where a volume is not known and the parts were taken for the whole. null covers the elements without quantities. An element may be covered by several items. When something it counts is deleted the item is counted again, and when an element gets another shape a note names the items that count it by a quantity the core does not measure anew, such as one of set_quantities. remove true takes the elements off the item, with their quantities. IFC2X3 has no quantities of an item, so quantity_name is refused there.

Arguments: `item` (whole number | text), `ids` (list of whole number | text), `quantity_name` (text | null), `remove` (true or false | null).

Limits: `text_length` 200 characters, `max_ids` 500.

## set_units

Set the project's units, with every number recalculated or the units alone, and its currency.

The units the project counts in: length (m, dm, cm, mm, km, ft, in), area (m2, dm2, cm2, mm2, ft2, in2), volume (m3, dm3, cm3, mm3, ft3, in3), angle (rad, deg: the plane angles) and currency (ISO 4217, such as SEK); null leaves one as it is, and one the project lacks is added. When a unit is changed and the model holds numbers in it, convert says what becomes of them: true recalculates every one, so that everything keeps its size and place: geometry, placements, profiles, heights, the contexts' precision, a map conversion's scale, and the properties and quantities that name no unit of their own; false leaves the numbers and changes the unit alone, which puts right a file whose numbers were never in the unit it names, and changes the size of everything else. Without a choice such a step is refused. A number a program wrote without a measure (a plain real or a text) cannot be known to be a length and stays. Area and volume are units of their own and do not follow length. A form that cannot be converted with certainty (a curve in the parameters of a curved surface, a table's or a time series' values, IFC2X3's ePSet_MapConversion) is refused before anything is changed. convert true goes first in a change set. Amounts of money are never recalculated: another currency than the project's needs convert false when the model holds amounts. The operations themselves always take metres and degrees. Since catalogue 1.102.0 pressure (Pa, kPa, MPa) is the unit of every IfcPressureMeasure, such as the CohesionBehaviour (shear strength from cohesion) of Pset_SolidStratumCapacity; pressures in a model without the unit are in Pa. A property's value counts in the project's unit, so set the unit before writing 25 for 25 kPa. Since catalogue 1.122.2 a model whose unit of length is there and cannot be read (it has no size in metres, or there are two) refuses every change until this operation, first in the change set with length and convert false, names the unit its numbers are in; a model that names no unit of length counts in metres, and the notes say so.

Arguments: `length` (text | null), `area` (text | null), `volume` (text | null), `angle` (text | null), `pressure` (text | null), `currency` (text | null), `convert` (true or false | null).

## create_context

Create a representation context or a sub-context, such as a plan's or a footprint's.

What representations are drawn in. type is Model (three dimensions) or Plan (two). Alone it makes the project's own context of the type (an IfcGeometricRepresentationContext at the origin), with precision, the distance in metres within which two points are one, such as 0.00001, or null; the model has one of each type at most. With identifier (Body, Axis, Box, FootPrint, Annotation, Profile, Clearance ...) and target_view (MODEL_VIEW, PLAN_VIEW, GRAPH_VIEW, SKETCH_VIEW, REFLECTED_PLAN_VIEW, SECTION_VIEW, ELEVATION_VIEW or NOTDEFINED) it makes a sub-context of it (IfcGeometricRepresentationSubContext), or of the context parent (its id); its precision and its true north are its parent's, and a parent that is lacking is made. One the model has is refused. The ref is the context.

Arguments: `type` (text), `identifier` (text | null), `target_view` (text | null), `parent` (whole number | text | null), `precision` (number | null).

Limits: `text_length` 200 characters.

## set_true_north

Set the way to true north, or take it off.

The way to true north (TrueNorth of the project's own representation contexts): angle is how many degrees it lies clockwise from the model's +y, seen from above, as set_site's rotation counts a turn; null takes it off. The direction is written as one of its own, never one that placements share. With a map conversion true north only informs and must agree with it: the conversion's turn less the meridian convergence at its origin (the map's north is not true north), within 0.1 degrees. Another angle is refused: set_site's rotation turns the conversion, and true north with it.

Arguments: `angle` (number | null).

## assign_actor

Name the organisation that answers for elements, in a role, or take them from it.

The organisation (company or authority) that has a role for elements (ids: elements, spaces, storeys, groups or tasks), such as the contractor of the ventilation or the supplier of the windows, by an IfcRelAssignsToActor from its IfcActor, only as the person or a document names it; never guess one, and never write a person's name. organization is its name: the actor the model has of it, such as its responsible party, is used, else one is made. role and user_role are as for set_responsible_party, or null when not given; an element may have several organisations, and one organisation several roles. remove true takes the elements from the organisation, in the role given or in every one; an actor that then answers for nothing goes. The organisation that answers for the whole model is set_responsible_party's.

Arguments: `ids` (list of whole number | text), `organization` (text), `role` (text | null), `user_role` (text | null), `remove` (true or false | null).

Limits: `party_text_length` 255 characters, `max_ids` 500.

## create_elements

Make many walls, openings, columns, slabs or the like in one step.

Make up to max_ids elements of one create operation in one step, such as the walls of a storey read from a drawing, a grid's columns or the openings of a facade: a change set holds max_steps steps, and this is one. operation is the create operation repeated. common holds the fields all of them have, and items one object an element with its own; a field an item gives, also as null, goes before common's. Together they are a step of that operation, held to that operation's own schema and limits, where a required field that may be null and that neither gives is null. Since catalogue 1.77.0 also create_port, and connect_ports, whose items give no ref. Since 1.111.0 also create_annotation, such as a surveyor's points with a name each. Since 1.123.0 also create_drawing, such as a plan of each storey. The items are made in order and each gives one ref, in the items' order, so an item may name the ref of an earlier one. An item that cannot be made refuses the whole step, and with it the change set: nothing is left half made, and the message names the item by its place in items, counted from 0.

Arguments: `operation` (text), `common` (object | null), `items` (list of object).

Limits: `max_ids` 500.

## create_geographic_element

Make a road, water, a tree or another thing of the landscape on the site (IfcGeographicElement).

Make what lies or stands on the site beside its terrain: a road, a path, water, land cover or a tree of the surroundings, an IfcGeographicElement contained in the IfcSite, in metres in the project's coordinates as create_terrain's, z above the project's zero. Give one form. points [[x, y, z]] with triangles [[i, j, k]] (indices into points from 0) is a surface, such as one laid on the terrain; no triangle may stand on edge seen from above. outline [[x, y, z]] is a surface over its corners, such as a pond. path [[x, y, z]] with width is a band of that width along a centre line, mitred at its bends and level across, such as a road; a bend too sharp for the width is refused. tree {at, height, crown, trunk} is a tree with its foot at [x, y, z]: height to its top, crown its crown's diameter and trunk its trunk's; with trunk null the crown reaches the ground, as a shrub's or a spruce's does. The surfaces have no thickness. object_type says what it is, such as ROAD, WATER or LANDCOVER, and gives PredefinedType USERDEFINED; predefined_type is IFC's own where it has one, VEGETATION or SOIL_BORING_POINT, both of IFC 4.3 alone: in IFC4 give them as object_type. The ground itself is create_terrain's. IFC2X3 has no such element and is refused. Many at once, such as an avenue's trees, go in one create_elements. Answers the ref of the element.

Arguments: `name` (text | null), `description` (text | null), `object_type` (text | null), `predefined_type` (text | null), `points` (list of [x, y] | null), `triangles` (list of list of whole number | null), `outline` (list of [x, y] | null), `path` (list of [x, y] | null), `width` (number | null), `tree` (object | null).

Limits: `text_length` 200 characters, `max_terrain_points` 100000, `max_terrain_triangles` 200000, `max_outline` 500.

## edit_curtain_wall

Change a curtain wall's grid: move, add and remove its lines, and give its panels other types or classes.

Change the grid of a curtain wall (id, its id, GlobalId or ref) in one step. Its grid is read from its parts: the upright members make the vertical lines, the level ones the horizontal, numbered from 1 at its start and at its foot as get_parameters gives them, and what stands in a field between them is the panel of a bay and a row. lines, null for none: each is {direction, line, at, remove}. A line with at, metres from the curtain wall's start (a vertical one) or foot (a horizontal one) to the line's middle, is moved there; with remove true it is taken away, and its member and the parts of the field after it are deleted, the field before it taking its place; line null with at adds a line there, whose member and the parts of the new field after it are copies of those beside them, with their type and material. The numbers are those before the step. The outer lines stay, the lines keep their order, and every field stays at least 0.05 m wide. panels, null for none: each is {bay, row, type, ifc_class}, numbered after the lines have changed: type gives the panel a plate type (IfcPlateType), laid about the middle of the old thickness; ifc_class makes it an IfcDoor, an IfcWindow or an IfcPlate again in place, off its type. The parts that stay keep their GlobalIds and materials; parts named by their place get their new numbers; the parts made and deleted are in the change set's result. A door or a window changes size with its field when its shape is one extruded profile; one with its type's shape keeps its field as it is, and neither is divided by a new line. A curtain wall whose parts do not each fill one field, or whose members slope, is refused.

Arguments: `id` (whole number | text), `lines` (list of object | null), `panels` (list of object | null).

Limits: `curtain_max_bays` 100, `curtain_max_rows` 40, `curtain_max_panels` 200, `curtain_min_panel` 0.05 m.

## edit_cost_item

Change a cost item in place: its place, name, texts, unit prices and own quantities.

A cost item (item: its GlobalId, id, ref or name when only one has it) changed in place, keeping its GlobalId, its place among the items, the items nested in it and the elements it covers. null leaves a field. name is its new name; an empty identification or description takes it off. values and quantities are as create_cost_item takes them and replace all the item had of its own; an empty list takes them off. The quantities of the elements it covers (assign_cost's quantity_name) stay and are theirs: take them off with assign_cost's remove before giving the item its own. IFC2X3 has no identification and no quantities of an item. Since catalogue 1.67.0 an item is moved with everything nested in it by one of parent (the cost item it comes last in), schedule (the cost schedule whose root items it comes last among) and before (the item it comes just before, in that item's place in the tree). An item cannot be moved into itself.

Arguments: `item` (whole number | text), `parent` (whole number | text | null), `schedule` (whole number | text | null), `before` (whole number | text | null), `name` (text | null), `identification` (text | null), `description` (text | null), `values` (list of object | null), `quantities` (list of object | null).

Limits: `text_length` 200 characters, `max_cost_values` 50, `max_quantities` 50.

## remove_cost_item

Remove a cost item, with the items nested in it or not.

Remove a cost item (item: its GlobalId, id, ref or name when only one has it) with its unit prices and own quantities; the elements it covered stay. confirm must be true, which the person gives. When other items are nested in it, nested says what becomes of them: delete, they go too, all the way down, or move, they come where it was, in its parent item or its cost schedule. Ask the person which.

Arguments: `item` (whole number | text), `nested` (text | null), `confirm` (true or false).

## create_work_calendar

Create a work calendar: when work goes on, and the days off.

A work calendar (an IfcWorkCalendar, IFC4 and later) named name, with identification, description and predefined_type: FIRSTSHIFT, SECONDSHIFT, THIRDSHIFT or NOTDEFINED, or null. work_times says when work goes on: each is {name, weekdays, hours, start, finish}, weekdays a list of the days of the week, 1 for Monday to 7 for Sunday (null: every day), hours the periods of the day as {start, finish} in HH:MM (null: the whole day; a night's work is two periods), start and finish the days it holds from and to as YYYY-MM-DD (null: always). days_off are the days work does not go on: each is {name, start, finish, yearly}, from start to finish (null: the one day), or with yearly true that day of every year. assign_work_calendar gives it to schedules, tasks and resources. Do not guess working hours or public holidays; ask the person.

Arguments: `name` (text), `identification` (text | null), `description` (text | null), `predefined_type` (text | null), `work_times` (list of object), `days_off` (list of object | null).

Limits: `text_length` 200 characters, `max_work_times` 200, `max_day_periods` 24.

## edit_work_calendar

Change a work calendar in place.

A work calendar (calendar: its GlobalId, id, ref or name when only one has it) changed in place, keeping its GlobalId and what works by it. null leaves a field; an empty identification or description takes it off. work_times and days_off are as create_work_calendar takes them and replace all it had; an empty days_off takes them off. get the calendar's times first (schedule_facts, calendars) and give them all again with the change. delete_elements removes a calendar.

Arguments: `calendar` (whole number | text), `name` (text | null), `identification` (text | null), `description` (text | null), `predefined_type` (text | null), `work_times` (list of object | null), `days_off` (list of object | null).

Limits: `text_length` 200 characters, `max_work_times` 200, `max_day_periods` 24.

## assign_work_calendar

Give a work calendar to work schedules, tasks or resources.

Give a work calendar (calendar: its GlobalId, id, ref or name when only one has it) to the work schedules, work plans, tasks and resources in ids. Each has one calendar, so what had another leaves it, which the notes say; a task without one of its own works by its schedule's. With remove true they leave this calendar instead. The tasks' dates and durations are not moved: give them with set_task_time.

Arguments: `calendar` (whole number | text), `ids` (list of whole number | text), `remove` (true or false | null).

Limits: `max_ids` 500.

## move_opening

Move an opening with its door or window to another wall.

Move an opening (id: its id or GlobalId, or that of the door or window in it) with its doors and windows to another wall (wall_id: a wall drawn as create_wall draws one, also a leaning or curved one, on any storey). offset is metres from that wall's start and sill metres above its base, as in create_opening; null keeps the value it had in the old wall. The opening, the door and the window keep their GlobalIds, sizes, types and shapes; the opening goes through the new wall whatever its thickness, a recess stays as deep from the face on the same side, and a door or window that stood flush with a face of the old wall stands flush with the new wall's face on the same side, seen from each wall's start toward its end; flip_fill turns it round. The quantities of both walls, the rooms the door or window bounds and its storey follow, and IsExternal where it was the old wall's. With the wall it is in already it moves along that wall as edit_element moves it. An opening that does not fit is refused with the extent of the wall, and so is one that was not drawn as create_opening draws it, such as one from Revit or ArchiCAD; edit_element moves that along the wall it is in, with offset and sill.

Arguments: `id` (whole number | text), `wall_id` (whole number | text), `offset` (number | null), `sill` (number | null).

## flip_fill

Flip doors and windows: which face they open toward, or at which jamb their hinges are.

Flip doors and windows (ids: theirs, or those of the openings they fill) where they stand in their walls, keeping their GlobalIds, openings and sizes. flip side: they open toward the wall's other face, the hinges at the same jamb; hand: the hinges move to the other jamb and they open toward the same face; both: a half turn, which changes no shape. side and hand give the door's mirror image: one whose type states a hand (OperationType or PartitioningType with LEFT or RIGHT, such as SINGLE_SWING_LEFT) takes the type of the other hand, made once and found again by its name, as mirror_elements gives it; any other has its own shape mirrored unless it is its own mirror image, and what it states itself is swapped. A type whose shape cannot be mirrored is refused for side and hand. Of several doors or windows in one opening only side flips one of them.

Arguments: `ids` (list of whole number | text), `flip` (text).

Limits: `max_ids` 500.

## swap_fill

Make a door a window or a window a door in its opening, or give it another type.

Make a door a window, or a window a door, in the opening it stands in, or give a door or window another type of its own kind (id: the door's or window's id or GlobalId, or its opening's). Both it and the opening keep their GlobalIds, and it keeps its name, storey, classes, groups and the rooms it bounds. fill is door or window; null takes the type's kind, or without a type the other kind. type (the ref, GlobalId or id of a door or window type) gives the size, the shape and the lining; without one it is drawn as a plain panel, as create_opening draws it. width, height and sill in metres, the sill above the wall's base: leave them null with a type that has a size; null keeps the opening's width and the height its top has. Another width goes around the same middle; a window becoming a door reaches down to the wall's base, and a door becoming a window keeps its height unless sill, height or the type says otherwise, so give a sill such as 0.9. It opens toward the same face of the wall as before unless side (left or right, seen from the wall's start toward its end) says otherwise. Properties that both classes have move to the new class's standard set, and the rest of the old standard sets are left out, which a note names. The wall's quantities and the rooms follow. The door or window and the type may be another program's, and a type that gives no lining depth is placed as in create_opening; but the opening must be drawn as create_opening draws it, in a wall of create_wall's form: one that Revit or ArchiCAD drew is refused, though edit_element changes its size, and so is one that holds more than one door or window. Since catalogue 1.88.0 operation says how the door opens, as in create_opening; given for a door that stays a door, without type, width, height, sill and side, it changes that alone. A door or window whose type is made of parts, and such a type, are refused: delete it and create the other one.

Arguments: `id` (whole number | text), `fill` (text | null), `type` (whole number | text | null), `width` (number | null), `height` (number | null), `sill` (number | null), `side` (text | null), `name` (text | null), `operation` (text | null).

Limits: `text_length` 200 characters, `type_tolerance` 0.0005 m.

## update_coverings

Fit floorings and ceilings to their rooms again, claddings to their walls, insulation and membranes to their slabs, and insulation to its pipes and ducts.

Fit floorings and ceilings (IfcCovering FLOORING and CEILING, as create_coverings makes them) to their rooms as the rooms are now, in place: ids names the coverings, or rooms (IfcSpace), whose floorings and ceilings are then all taken. Each keeps its GlobalId, type, properties and colours; its outline becomes the room's less the walls in it, its thickness its layers' (without layers what it was), and Qto_CoveringBaseQuantities is measured anew. A flooring lies on the room's floor. A ceiling keeps the level it hangs at, lowered with a note when it would reach past the slab above or the room's top; height gives its underside in metres above the floor instead, and under_slab true hangs it under the lowest slab above, or at the room's top without one, as create_coverings does with height null. In a change set that also moves walls the coverings follow the rooms once those have followed the walls. Coverings that fit already are left alone, which a note says. Ones not drawn as create_coverings draws them are refused. Since catalogue 1.68.0 insulation and membranes on slabs are fitted too (ids names them, or the slab): to the slab's outline, openings, slope and thickness, on the side they lie on. A wall's cladding (CLADDING on an IfcWall; ids names it, or the wall, whose claddings are then all taken) is fitted to the wall on the side it lies on: along the face as it is now and past its outer corners, with holes where the openings go through, between its lower and upper edge but never past the wall, under the roof the wall is extended to when it followed one before, and with under_slab true up to the wall's top; a cladding that began at the foot of a wall whose foot the same change set lowers (edit_element base) goes down with it, and with from_foot true a cladding begins at its wall's foot now, also when the foot was lowered before; take the claddings of the walls that meet a moved wall too, since their ends move. A room's wall finish (CLADDING covering a space) is fitted too: it keeps its lower and upper edge, never past the ceiling, and with under_slab true it reaches up to it; height is for ceilings only. Since catalogue 1.68.0 the claddings of walls that curve or lean are fitted too, also when the wall got another curve or lean. Since catalogue 1.72.0 what is nested in a covering (lamps, detectors) keeps its place in the plan and follows the face it sits on. Since catalogue 1.80.0 insulation round pipe, duct and cable segments and fittings (ids names it, or the segment or fitting) is drawn anew round them, and thickness (metres) makes it another thickness; it is refused for other coverings, and for one whose type's layers give its thickness.

Arguments: `ids` (list of whole number | text), `height` (number | null), `under_slab` (true or false | null), `from_foot` (true or false | null), `thickness` (number | null).

Limits: `max_ids` 500, `max_depth` 200 m.

## set_constituents

Make or change a set of material constituents: what each part of an element is made of.

Make an IfcMaterialConstituentSet, or change one in place, and give it to elements or types: the materials of the parts of something that is not layered or one profile, such as a window's framing and glazing or a concrete with its reinforcement. set null makes a new one, which needs name and constituents; set is otherwise its name, or its id when several have the name. constituents are {name, material, fraction, category, description}: name the part (null: the material's name), each once, and the same name as a shape aspect's (set_shape_aspect) says which part of the shape it is; material the name of a material, the model's or a new one; fraction its share of the whole, more than 0 and at most 1, together at most 1; category such as concrete or Load-bearing. The list replaces the old one, and a constituent of a name the set has keeps its place in the file and its properties. ids are elements or types that take the set as their material instead of the one they had; a type's holds for its elements, so give it to the type when there is one. null leaves a field, and an empty description takes it off. IFC2X3 has no constituents and is refused.

Arguments: `set` (whole number | text | null), `name` (text | null), `description` (text | null), `constituents` (list of object | null), `ids` (list of whole number | text | null).

Limits: `max_constituents` 50, `max_ids` 500, `text_length` 200 characters.

## set_clearance

Say how much free space an element needs for its use and care, such as in front of a boiler or a fan.

Write the free space that an element (id) needs for its use, service and care as IFC has it: a representation of its shape with the identifier Clearance, beside its Body, which may lie in the Clearance of another element but not in its Body (IFC4 and later; IFC2X3 has none, and is refused). box is the space, in metres and in the element's own axes, so it moves and turns with it: x and y are its sides along the element's x and y, depth its height along the element's z, and at [x, y, z] the middle of its underside. name says what the space is for (an IfcShapeAspect), null for none. A second call puts another space in the place of the first, and box null takes it away. The element's body, quantities and opening are not touched. get_parameters gives the space back as clearance. The sizes are the manufacturer's or a rule's: never guess them.

Arguments: `id` (whole number | text), `box` (object | null), `name` (text | null).

Limits: `max_depth` 200 m, `text_length` 200 characters.

## set_shape_aspect

Name the parts of an element's or a type's shape, such as the framing and the glazing.

Name some parts of the shape of an element or a type (id) with an IfcShapeAspect: name is the part's, the same as a constituent's (set_constituents) when it says what the part is made of, and items are the places of its solids in the Body representation, from 1 (null: all of them). A second call with the name changes its items or description; a part belongs to one aspect, so it leaves the one it was in, which goes when it is empty. remove true takes the aspect away, and the shape stays. An element whose shape is its type's is refused: name the parts on the type (IFC4 and later; IFC2X3 has aspects of elements alone). A note says when the material has constituents but none of the name.

Arguments: `id` (whole number | text), `name` (text), `description` (text | null), `items` (list of whole number | null), `remove` (true or false | null).

Limits: `text_length` 200 characters.

## set_surface_texture

Lay a picture on a terrain or another triangulated surface, such as an orthophoto, by its file name.

Lay a picture on the surface of a terrain or another element (id) whose Body is one triangulated surface (IfcTriangulatedFaceSet, or the IfcTriangulatedIrregularNetwork of an IFC 4.3 terrain), IFC's own way: an IfcImageTexture in the IfcSurfaceStyle of the surface, beside the colour it has, and an IfcIndexedTriangleTextureMap with a texture coordinate for each point. image is the picture's file name relative to the IFC file, such as ortho.jpg or textures/ortho.png (png, jpg, jpeg, gif or bmp; written percent-encoded, so a space is %20): an address, a path from the root or upwards and a backslash are refused, and the picture is neither read, fetched nor embedded, so it must be kept with the IFC file. Give where it lies: extent {origin, width, height, rotation}, its lower left corner [x, y] and its size in metres in the project's coordinates (as create_terrain's; a map's easting and northing less the map conversion), its lower edge turned rotation degrees counter-clockwise from x (null: 0), the picture then seen from straight above; or coordinates, one [u, v] for each point of the surface in the order it has them, u from 0 to 1 from the picture's left to its right and v from its bottom to its top. repeat true tiles the picture outside 0 to 1; null or false draws its edge out. A picture the surface has is replaced, and remove true takes it off, the colour staying. cut_terrain keeps a picture that lies straight in the plan, and a copied element takes it along. IFC2X3 has no such map and is refused.

Arguments: `id` (whole number | text), `image` (text | null), `extent` (object | null), `coordinates` (list of [x, y] | null), `repeat` (true or false | null), `remove` (true or false | null).

Limits: `max_terrain_points` 100000.

## create_plan_symbols

Give doors and windows the symbols other programs draw them with in a plan, such as a door's leaf and swing.

Give doors and windows their plan symbols in the file, so that other programs draw them in a plan: a 2D representation ('Annotation', GeometricCurveSet) in the Plan context's Annotation sub-context for plan views. A door's symbol is its two jambs and its leaf open at right angles with the arc it swings in, drawn from its OperationType on the side it opens to: one leaf or two, swinging both ways, one fixed beside one that swings, or a sliding or folding leaf with an arrow toward where it goes; a door of another operation (such as a roller shutter), or that states none, gets no symbol and is named in a note. A window's is its jambs, the faces of its frame and its glass. ids are doors, windows or their types (null: every door and window of the model, and every type of them with a shape). A type with a shape gets the symbol in an IfcRepresentationMap of its own that all its doors and windows map, so naming one of them gives it to them all; one without a type gets its own. The symbols follow in later steps: a door flipped, moved, copied, mirrored or changed, and a type changed, is drawn anew. A door or a window made with a type that has a symbol gets it too, and one of a new type gets one when this is called again. A symbol another program drew stays, which a note says, unless replace is true; remove true takes the symbols off. The app's own drawings read the 3D shape and need none.

Arguments: `ids` (list of whole number | text | null), `replace` (true or false | null), `remove` (true or false | null).

Limits: `max_ids` 500.

## edit_array

Change the count or the distances of a row or a grid of like elements that an assembly or a group holds.

Change a row or a grid of like elements afterwards: how many they are and how far apart. IFC has no array of elements, so what holds the row is an assembly (IfcElementAssembly, such as array_elements' assembly) or a group (IfcGroup, whose members keep their storey), and its count and step are read from where its elements stand: all of one class and one type, turned the same way, evenly in a line or in a grid without gaps; anything else is refused with the reason. id is the assembly or the group. count is the elements along the row, the first included, and step [dx, dy, dz] metres from one to the next in the storey's plane; rows {count, step} is the other direction, so that a row given rows becomes a grid and rows.count 1 makes a grid a row. What is null stays as it is; a direction with one element has no distance to keep, so it needs its step. The first element stays where it is, the others that remain are moved and keep their GlobalIds, new ones are copies of the first as copy_elements makes them, parts of the assembly or members of the group too and listed as created without refs, and those too many are deleted, which needs confirm true. To change what the elements are, change their type.

Arguments: `id` (whole number | text), `count` (whole number | null), `step` ([x, y] | null), `rows` (object | null), `confirm` (true or false | null).

Limits: `max_array` 200, `max_ids` 500.

## assign_layer

Put elements on a presentation layer, or take them off their layers.

Put the shapes of elements, and of their parts, on the presentation layer of a name (IfcPresentationLayerAssignment, which programs show, hide and export by, such as the layers of a CAD standard), made when the model has none of that name, and off the layers they were on. name null takes them off every layer. description and identifier are the layer's own, null to leave them. A layer says how things are shown and grouped in a drawing program; what a thing is belongs in its class, type and classification.

Arguments: `ids` (list of whole number | text), `name` (text | null), `description` (text | null), `identifier` (text | null).

Limits: `max_ids` 500.

## edit_layer

Rename a presentation layer, or change its description or identifier.

Change a presentation layer found by its name (layer): a new name, description or identifier, null to leave as it is and an empty text to take a description or an identifier away. The name of another layer is refused unless merge is true, which makes one layer of the two. What lies on the layer stays on it.

Arguments: `layer` (text), `name` (text | null), `description` (text | null), `identifier` (text | null), `merge` (true or false | null).

## remove_layer

Take a presentation layer away; what lies on it stays.

Remove a presentation layer by its name (layer). The elements on it stay as they are, on no layer.

Arguments: `layer` (text).

## set_face_style

Colour single faces of a tessellated body or a faceted brep.

Give single faces of an element's body, or of a type's for every element of the type, a colour of their own: faces are numbers from 1 through the triangles or polygons of an IfcTriangulatedFaceSet or IfcPolygonalFaceSet, or the faces of an IfcFacetedBrep, in the order of the Body and its items; null is every face. colour is #rrggbb and transparency 0 (opaque, also null) to 1. A face set gets an IfcIndexedColourMap with an IfcColourRgbList, whose one opacity holds for all its faces, a brep an IfcStyledItem on each IfcFace. remove true takes the faces' colours off again. A body made from measures, such as an extruded wall, column or slab, has no faces of its own and is refused, and is not redrawn, since its measures would be lost; so is an element that shows its type's shape, whose type takes the colour. Face sets are IFC4 and later, breps also IFC2X3.

Arguments: `id` (whole number | text), `faces` (list of whole number | null), `colour` (text | null), `transparency` (number | null), `remove` (true or false | null).

Limits: `max_faces` 100000.

## split_segment

Cut a pipe, duct or cable segment in two.

Cut a flow segment (id: IfcPipeSegment, IfcDuctSegment, IfcCableCarrierSegment, IfcCableSegment or any other IfcFlowSegment, drawn along a line or a path as create_element draws one) in two at `at` metres along its axis from its start, measured round its bends. gap (null: 0) is how many metres are taken away round the cut, half on each side, for a valve, a damper or another thing put there. The segment keeps its GlobalId and runs from its start to the cut; the answer's ref is the new segment, which runs on from there to the old end with the same name, type, material, properties, groups and storey. Every port stays at its place in the model and goes with the part it is on, with its connections. When the segment has ports, or there is no gap, each part gets a port at the cut, its flow going on as at the segment's other ports, and without a gap the two are connected (IfcRelConnectsPorts). The cut and its gap lie on one straight stretch, not in a bend. A segment with openings, one that closes on itself and one with another shape are refused. Since catalogue 1.89.0 the new ports carry the section's size in the standard's port set, as create_port's do.

Arguments: `id` (whole number | text), `at` (number), `gap` (number | null).

Limits: `max_depth` 200 m.

## create_fitting

A bend, a transition, a tee, a cross or a cap for pipe, duct or cable segments.

Make a fitting with a body of its own between flow segments that create_element drew (segments: their refs, GlobalIds or ids), move their ends along their own axes to it, and connect it to them with ports. kind bend: two segments of the same section whose axes meet at an angle (0.5 to 150 degrees of turn) get a round bend of `radius` metres to its axis (null: 1.5 times the section's width in the bend), an IfcRevolvedAreaSolid. kind transition: two segments that run in one direction, in one line or beside each other, with different round or rectangular sections, also a round to a rectangular one, get a body of `length` metres from the first's end to the second's (null: it fills the gap between them, or when they meet four times what they differ, at least 0.1 m); the second segment's end moves to fit the length. kind tee: name the segment that runs through and then the branch, whose axis meets it at 30 to 150 degrees; the run is cut in two, its beginning keeping its GlobalId and the rest a new segment, which the notes name (or name both parts when it is cut already, then the branch); length is the tee's along the run (null: the branch's width and a quarter more on each side). kind cross (since catalogue 1.77.0): the segment that runs through, or its two parts, and then two branches that meet it at one point from each side in one line, each of its own size; length as a tee's. kind cap (since catalogue 1.77.0): one segment, whose open end gets a plate `length` metres thick (null: its wall); end says which, start or end (null: the only open one). The segments are lengthened or shortened as needed, and what is connected to their other ends stays. Ports: each segment's end gets one when it has none, and each is connected to one of the fitting's (In, Out, Branch and Branch 2) with its flow going on; an end connected to something else is refused. The class goes with the first segment's: IfcPipeFitting, IfcDuctFitting, IfcCableCarrierFitting or IfcCableFitting, with predefined_type BEND, TRANSITION or JUNCTION (or the class's nearest) when null, IfcFlowFitting in IFC2X3. type is a fitting type without a shape of its own, null for none; the fitting takes the first segment's storey, material, groups and systems. Sections are round or rectangular, hollow or full. Since catalogue 1.89.0 each new port carries the size of the segment it joins in the standard's port set, as create_port's do.

Arguments: `kind` (text), `segments` (list of whole number | text), `radius` (number | null), `length` (number | null), `end` (text | null), `name` (text | null), `type` (whole number | text | null), `predefined_type` (text | null).

Limits: `max_depth` 200 m.

## insert_in_segment

Put a valve, damper, pump or other element in a pipe, duct or cable segment.

Put an element that is there already (element: a valve, a damper, a pump, a meter; any IfcDistributionElement that is no segment) in a flow segment (id) with its middle at `at` metres along the segment's axis from its start. The segment is cut and as much of it taken away as the element is long: between its two ports when it has two of the segment's kind, else along its own x through the middle of its body, and then it gets two ports. The element is moved into the gap, in line with the segment and with the side up that was up, in the direction of the flow when its ports have one; reverse true turns one without a flow end for end. Its ports are connected to a port at the cut on each part, what a port lacks of flow and system type filled from the other, and it joins the segment's systems. The segment keeps its GlobalId and runs from its start to the element; the answer's ref is the new segment beyond it. Refused: an element with one port or more than two, with ports that do not face away from each other in one line, already connected or part of another element, and a place in a bend or too near an end. Since catalogue 1.89.0 the ports it makes carry the segment's size in the standard's port set, as create_port's do; ports the element had are left as they are.

Arguments: `id` (whole number | text), `at` (number), `element` (whole number | text), `reverse` (true or false | null).

Limits: `max_depth` 200 m.

## resize_run

Give pipe, duct or cable segments another section, with their fittings.

Give flow segments (ids) another section, shape: circle or circle_hollow with radius, rectangle or rectangle_hollow with x and y, metres outside, and wall for the hollow ones. extent says how far it goes: given (also null) only the segments named; run on from them through bends, valves and the straight of tees and crosses while the section is the same; system through every fitting and valve, up to equipment and terminals. What joins the segments goes along and keeps its GlobalId: bends (each with its radius, or radius for all), tees, crosses and caps are made anew. Where the new section meets one that stays, the transition there is made anew, one that nothing needs any longer is taken away, and where there is none one is put at the segment's end, length metres long (null: four times what the sections differ, at least 0.1 m). Insulation round a segment (an IfcCovering drawn along it) keeps its thickness. Valves in the run and the equipment and terminals where it ends keep their size and are named in the notes. Refused, with nothing changed: a segment with its type's profile (change the type), a bend too tight for the section, a branch wider than its run, and a segment too short for its fittings, each named. Since catalogue 1.89.0 the sizes on the ports of the segments and of the fittings made anew follow; a value that did not say the old section is left and named in the notes. edit_element, edit_type, update_type and change_type keep a segment's port sizes up to date too.

Arguments: `ids` (list of whole number | text), `shape` (object), `extent` (text | null), `radius` (number | null), `length` (number | null).

Limits: `max_ids` 500, `max_depth` 200 m.

## set_run_fall

Give pipes a fall toward an outlet.

Give pipes a fall of per_mille (0 to 100) toward an outlet, which stays where it is. outlet is a port, the last segment, or the equipment or terminal that the run flows to; null finds it from the flow of the segments in ids, where it leaves them, and is refused when that does not tell. ids are the segments that get the fall (null: all that the outlet is reached from). From the outlet and against the flow every level stretch rises by the fall along its length in the plan, and keeps its place there; one that already rises more than 100 per mille keeps its slope and goes along, and a standing one becomes shorter and takes up the difference, so that what is beyond it stays. Bends, tees, crosses, transitions and caps are made anew with their GlobalIds, valves in the run lean with it, and insulation, ports and nested elements go along. A note says how high the highest point was and is. Refused, with nothing changed and what is in the way named: equipment or a terminal that would have to move, a segment that is not named and would have to, a loop that would lie at two heights, a tee reached by its branch from the outlet, and a stretch that would go through a storey's floor.

Arguments: `outlet` (whole number | text | null), `per_mille` (number), `ids` (list of whole number | text | null).

Limits: `max_ids` 500.

## set_port_sizes

Give the ports of pipes, ducts and fittings the sizes they lack, as they are drawn.

Give ports that were made without them the sizes that the ports made since catalogue 1.89.0 have, so that a check can tell whether connected ends fit: Pset_DistributionPortTypePipe (OuterDiameter, InnerDiameter) or Pset_DistributionPortTypeDuct (NominalWidth, NominalHeight, NominalThickness). ids names ports, or pipe and duct segments and fittings, whose ports are then taken; null takes every segment and fitting of the model. A port at an end of a segment gets the segment's section. A fitting's port gets the size that the fitting's own body shows there, never merely that of what it is connected to. A port that already says another size than its drawing is left as it is and named in the notes, and so is one whose shape does not tell, one on the side of a segment, and one without predefined_type PIPE or DUCT (edit_port gives it). A valve's or a piece of equipment's ports are the manufacturer's to say. When no port lacks a size, a note says so and nothing changes. Refused in IFC2X3, which has no such sets.

Arguments: `ids` (list of whole number | text | null).

Limits: `max_ids` 500.

## append_element

Copy an element of another open file into the model, with its own body.

Copy one element (element: its GlobalId, or a name only it has) out of a library or another file that is open (library, as in append_type; of the model's schema), into a storey: with its body, openings, material, property sets, ports, type and the parts it aggregates, such as a whole assembly, and since catalogue 1.55.0 with the doors and windows that fill its openings, with their types and parts, contained in the same storey. Use it for an element with a shape of its own; append_type takes a type. The copy and all that comes with it but the type get new GlobalIds, so it can be copied more than once, and an IfcLibraryReference keeps where it came from. A type the model holds already, by its GlobalId, is used as it is in the model. at [x, y], z and rotation (degrees, counter-clockwise) place its origin in the storey, turned from how it lies in its file; at null keeps its place and direction in the project's coordinates, and z null its height above its storey. name renames it. A door or a window that fills an opening is refused: take its type. What it was grouped with, connected to or hosted by stays behind. Lengths are converted when the files' units differ.

Arguments: `library` (text), `element` (text), `storey` (text | null), `at` ([x, y] | null), `z` (number | null), `rotation` (number | null), `name` (text | null).

Limits: `text_length` 200 characters, `max_ids` 500.

## append_flat

Fetch a whole flat with its rooms, walls, doors, windows and fittings from another open file.

Copy a flat out of another file that is open (library, as in append_element), into a storey, in one step: the rooms, the walls round and between them, the doors and windows that open into them, and the fittings, furniture and pipes that stand in them. rooms lists its rooms (IfcSpace), or its zone (IfcZone), each by GlobalId or a name only it has; they lie on one storey. Slabs, roofs, columns, beams, stairs, railings and glazed fronts are the building's own and stay behind; a note names them. at [x, y] is where anchor lies in the storey, and rotation (degrees, counter-clockwise) turns the flat about it; anchor is a point [x, y] in the plane of the flat's own storey in its file, null the least x and y of its rooms. at null keeps the flat where it lies in the project's coordinates. Where a wall stands here already in the place of one of the flat's, such as the one a neighbour shares, it stays as it is and the flat's is left out for as far as it reaches; the flat's doors and windows there are moved into it, unless one as wide stands there. A wall that goes on past the flat is cut at the flat's corner. A flat that would lie over a room here, or over a wall here that is none of its own, is refused. The first ref is the flat, an IfcElementAssembly of the walls between its rooms and what stands in them, of an IfcElementAssemblyType of its own in IFC4 and later (without any such part it is the IfcZone), then come the rooms, in the order of their file. The rooms are in their storey and in an IfcZone named name, or as the zone in the file; the walls round the flat stand beside the assembly. Everything but the types gets new GlobalIds, so the same flat can be fetched again; a type the model has, by GlobalId, and a material it has, by name, are the model's own. A file of an earlier schema and other units is converted in a copy; a later schema is refused. Each thing keeps an IfcLibraryReference with its GlobalId in the file and a print of what the file said of it, by which read_flat_sources tells later whether the source has changed. The file it comes from is never changed.

Arguments: `library` (text), `rooms` (list of text), `storey` (text | null), `at` ([x, y] | null), `anchor` ([x, y] | null), `rotation` (number | null), `name` (text | null).

Limits: `text_length` 200 characters, `max_ids` 500.

## create_wall_framing

The studs, plates, headers and trimmers of a wall, as an assembly.

Make the frame of a wall (id) as an IfcElementAssembly (the answer's ref) in the wall's storey, whose parts are IfcMembers STUD and PLATE and IfcBeams LINTEL with rectangular sections. Studs stand `spacing` metres apart between their middles (null: 0.6), counted from the wall's start, with one at each end; thickness is a stud's along the wall and a plate's height (null: 0.045 m). Their depth across the wall is the layer's they lie in: layer, its number from the wall's right side as seen from its start toward its end; null is the load-bearing layer when the wall's type has one, else the whole wall. There is a plate under them and top_plates (1, or 2) over them. Round each opening come a full stud and a trimmer on each side, a header of `header` metres' height (null: 0.195, less when the top plate is nearer) that rests on the trimmers, a sill under a window, and short studs over and under in step with the rest; the bottom plate stops at a door. material and material_category are the members'. The wall keeps its shape and layers, and an IfcRelInterferesElements (ImpliedOrder true) says that the frame lies within it, so that the wall's NetVolume is counted without the frame (IFC2X3 lacks the relationship, and a note says that the wall counts the frame too); a frame made by an earlier version is tied the same way with relate_interference: element the wall, other the frame, implied_order true. The frame does not follow when the wall is changed later: delete it and make it anew. Since catalogue 1.68.0 walls under a roof (extend_walls) and walls that lean are framed too: the top plates follow the roof's slopes along the wall and meet upright under a ridge, the studs are cut to them, under a roof that slopes across the wall the plates lie level below it, and in a leaning wall the frame leans with it, square in itself. Openings of another shape than a box, openings closer to each other or the wall's end than two studs, and more than 500 parts are refused. Since catalogue 1.70.0 the frame of an upright wall too runs as far as the wall's body does once its corners are joined, not as far as the line it was drawn along, so that the frames of two walls that meet do not lie in each other; a note says where the two differ. Where the ends of a leaning wall slant, the frame ends in a stud along the slant. A wall that curves gets a frame too: its studs stand across the arc, spaced along the middle of the frame, and its plates, headers and sills follow the arc. Since catalogue 1.81.0 the first of two walls framed takes a corner they are mitred in at a right angle: its frame goes out to the outside of the corner, with a stud where the other's frame ends against it; a wall that is higher than the other leaves the corner to the lower one's frame, and at another angle, or where a curved wall is mitred, a note says that the outside of the corner has no stud. A curved wall under a roof is framed level below the roof's lowest point over it, with a note.

Arguments: `id` (whole number | text), `spacing` (number | null), `thickness` (number | null), `layer` (whole number | null), `top_plates` (whole number | null), `header` (number | null), `name` (text | null), `material` (text | null), `material_category` (text | null).

Limits: `max_frame_parts` 500.

## layers_to_parts

Walls, floors and roofs of layers built up in studs or joists, insulation, sheets and what else each layer is.

Build walls and slabs of layers up in parts, by a rule for each layer, for when a wall, a floor or a roof has to be drawn, counted or planned stud by stud and sheet by sheet; parts_to_layers takes them back. To change the form of what is built up, take it back, change it and build it up again in one change set, with layers null the last time (catalogue 1.142.0): each element then gets the same rule per layer as it had, read from its parts by parts_to_layers, with the joists the way they ran. layers null is refused for an element that parts_to_layers did not take back earlier in the same change set, for one whose layers are others since, and where the parts do not tell a rule, as for a frame that was changed by hand. ids are walls, or slabs, a roof's too, whose type has material layers. layers has a rule per layer: layer is its place in the type's layer set, from 1, and as what it becomes: frame (IfcMember STUD and PLATE and IfcBeam LINTEL, laid as create_wall_framing lays them with spacing, thickness, top_plates and header), sheet (IfcPlate SHEET, one, or one for each width metres from the wall's start of its own x axis), insulation (IfcBuildingElementPart INSULATION), cladding or membrane (IfcCovering), solid (IfcBuildingElementPart named after its material) or none (no part, as an air gap). In a frame with fill true the layer's own material fills the bays between the studs as one part, and material, with material_category, says what the studs are of, which is then required; without fill the frame is of material, or the layer's when it is null. A layer without a rule is solid, or none when it is ventilated or has no material, and one 0 m thick is no part. The parts belong to the wall (IfcRelAggregates), each with its class, material and quantities. The wall keeps its GlobalId, name, properties, openings, doors, windows, joints and rooms, and its type with the layers as the recipe; its own body, layer set usage and volume go, since its parts are its body now, and its outline stays as a FootPrint and a Box. An untyped wall gets a type that keeps its layers, and an IfcWallStandardCase becomes an IfcWall, both with a note. Afterwards the wall and its parts move, turn and are copied together, and its name, properties and documents change as before, but what changes its form or its openings is refused until parts_to_layers. A wall that leans or curves (catalogue 1.126.0) gets parts that do so too, as thick at right angles to its faces as the layers; the width of a sheet in a curved wall is measured along the middle of its layer. Its solid stays under the name Reference, which is not drawn, and so does that of a wall under a roof or with slanting ends (catalogue 1.129.0), whose layers are cut along the same planes. A frame there is laid as create_wall_framing lays it: leaning with the wall and square in itself, with its studs along the arc, or cut to the roof, with what fills its bays. Refused: walls without layers or whose layers do not fill them, and one that has a frame of create_wall_framing (delete that first). In a slab a frame is joists, in a slope rafters (IfcBeam JOIST; IfcMember RAFTER and MEMBER): a member along each edge, joists at spacing, and trimmers and headers round each opening. They run along direction, degrees in the storey's plane from its x axis, or, when it is null, across the slab's shorter side; rafters run up the slope. top_plates and header are for walls, direction for level slabs. A sheet's width is measured along the joists. Along a curved edge (catalogue 1.144.0) joists and sheets end at the arc and one member is bent along it. Cladding becomes FLOORING or ROOFING on the upper side and CEILING on the lower. The slab's own solid stays under the name Reference, which is not drawn. A slab that another element or a plane cuts, as clip_elements does (catalogue 1.143.0), is laid out as if it were whole, and each part is cut as the slab is there, in the same planes and by a copy of the same bodies; a part of which nothing would be left is not made, and no member is laid along the cut. A slab that falls toward drains with a parallel underside (catalogue 1.129.0) gets layers that follow its top, each whole or, with width (catalogue 1.144.0), in sheets that are sawn along the lines between the drains too. One with a level underside (catalogue 1.130.0) needs taper true on exactly one layer, the one that takes up the fall, such as tapered insulation or a screed: the layers over it follow the top, it is as thick as the type says at the slab's edges and thinner toward the drains, and the layers under it are level and may have joists and sheets of a width (catalogue 1.144.0) as in a level slab. It must be thicker than the deepest drain lies below the edges. Refused for slabs: a frame in a layer that follows a fall toward drains, where a joist would have to bend, and sheets of a width in the one that takes up the fall, a slab that falls toward drains and is cut too, one joined to another body or intersected with one, and an IfcRoof itself, whose slabs are named instead. All elements are checked before one is changed.

Arguments: `ids` (list of whole number | text), `layers` (list of object | null).

Limits: `max_frame_parts` 500.

## parts_to_layers

Walls and slabs built up in parts taken back to one body of layers.

Take walls and slabs that layers_to_parts built up back to one body with the layers of their type: the same body, layer set usage, openings and quantities as before, with the element's GlobalId all the way. The parts that lie within it are deleted, and others, such as a shelf or a cladding outside it, stay parts of it. What the layers cannot say is refused first, by name: parts with properties, classification, documents, tasks, a type or parts of their own, a part that is none of the wall's layers, another material than the layer's, and a frame or sheets that no longer stand as the rules laid them. With lose true, which the person agrees to, that is lost, and a note says what. What the studs were of is only noted. The rule each layer was built up by is kept in the change set, for layers_to_parts with layers null (catalogue 1.142.0). Refused too when the type has no layers or they are of another thickness than the wall. All elements are checked before one is changed.

Arguments: `ids` (list of whole number | text), `lose` (true or false | null).

## fill_to_parts

A door or window type divided into frame, leaves or sashes, glass, handles and casings.

Divide a door or window type (type: its GlobalId, id or ref) that define_type drew as one body into parts, for when the leaf, the glass or the handle needs a type, a material or a shape of its own: a door's frame, leaves, handles, threshold and casings, and the sash and glass of the light over its transom, or a window's frame and the sash and glass of each pane, numbered when there are several. Each becomes a type of its own, drawn from its own corner so that it can be used elsewhere, and a part of the type; those alike are of one type; every door or window of the type gets its parts and keeps its GlobalId, opening, properties and colours. A part takes the material the type has for it: a constituent of its name (Lining, Framing, Glazing), or the type's one material for all but the glass and the handles, which a note then says have none. The type keeps its operation or partitioning and its lining's properties, and parts_to_fill draws it as one body again. Refused with the reason: IFC2X3, a sliding or folding door, a body that is not as its properties say, and a type or occurrence with other shapes.

Arguments: `type` (whole number | text).

## parts_to_fill

A door or window type that is divided into parts drawn as one body again.

Draw a door or window type that fill_to_parts divided (type: its GlobalId, id or ref) as one body again, by its operation or partitioning and its lining's properties, and so all its doors or windows, which keep their GlobalIds; the parts and their types go, but a type that is used elsewhere or has something of its own stays. What the one form cannot say is refused first, by name: a part of the type that is changed, added or gone, a part of another material, and a part of a door or window that stands elsewhere, is of another type or has properties, a task or anything else of its own. With lose true, which the person agrees to, that is lost, and a note says what. A part that only one door or window has, and that the type has not, stays its part.

Arguments: `type` (whole number | text), `lose` (true or false | null).

## create_reinforcing_bar

A reinforcing bar bent along a path, one or several at a spacing.

Make an IfcReinforcingBar with a bar bent along path, 2 to 100 points [x, y] or [x, y, z] metres in the storey's plane at the bar's axis, a swept disk (IfcSweptDiskSolid) with round bends at the points. count (null: 1) bars are repeated `spacing` metres apart along direction [x, y, z] in the same element, as a layer of bars of one mark is, with their number and whole length in Qto_ReinforcingElementBaseQuantities. diameter is the bar's nominal diameter in metres (0.012), and mandrel the diameter it is bent round (null: 4 diameters up to 16 mm, 7 above). mark is the bar mark: it becomes the bar's Tag and, in IFC4 and later, the name of its IfcReinforcingBarType, which keeps the diameter, the cut length along the axis, shape_code (BendingShapeCode, the code of the standard the person uses, such as 21) and parameters (BendingParameters, that code's measures in metres in its order); a mark the model has already must be the same bar. The core does not know the standards' codes, so the shape is drawn from the measures given and the code is only kept. IFC2X3 has no bar types: shape_code and parameters stay null there. surface is plain or textured, material such as B500B. predefined_type is MAIN (the default), SHEAR, LIGATURE, EDGE, RING, PUNCHING or another of the schema's bar roles. part_of makes it a part of an element or an assembly, such as the beam or a reinforcement unit; null puts it in the storey.

Arguments: `storey` (text | null), `path` (list of [x, y]), `diameter` (number), `mandrel` (number | null), `mark` (text | null), `shape_code` (text | null), `parameters` ([x, y] | null), `count` (whole number | null), `spacing` (number | null), `direction` ([x, y] | null), `surface` (text | null), `predefined_type` (text | null), `material` (text | null), `part_of` (whole number | text | null), `name` (text | null).

Limits: `path_max_points` 100, `max_bars` 500.

## create_stirrups

Closed stirrups at a spacing along a beam or a column.

Make the stirrups (links) of a straight element with a rectangular section (id: a beam, column, member or pile that create_element drew) as one IfcReinforcingBar LIGATURE: closed bars round the section with cover metres of concrete outside them (null: 0.03), spacing metres apart from start to end metres along the element (null: the cover and a bar's width from each end), each with its two ends turned in at one corner as hooks of 135 degrees, hook metres straight (null: 10 diameters, at least 0.07). diameter is the bar's nominal diameter in metres (0.012), and mandrel the diameter it is bent round (null: 4 diameters up to 16 mm, 7 above). mark is the bar mark: it becomes the bar's Tag and, in IFC4 and later, the name of its IfcReinforcingBarType, which keeps the diameter, the cut length along the axis, shape_code (BendingShapeCode, the code of the standard the person uses, such as 21) and parameters (BendingParameters, that code's measures in metres in its order); a mark the model has already must be the same bar. The core does not know the standards' codes, so the shape is drawn from the measures given and the code is only kept. IFC2X3 has no bar types: shape_code and parameters stay null there. surface is plain or textured, material such as B500B. part_of makes them a part of an element or an assembly, also the beam itself; null puts them in the element's storey. They do not follow when the element is changed later. Since catalogue 1.68.0 a beam or column whose body its type draws takes them too.

Arguments: `id` (whole number | text), `spacing` (number), `diameter` (number), `mandrel` (number | null), `mark` (text | null), `shape_code` (text | null), `parameters` ([x, y] | null), `cover` (number | null), `hook` (number | null), `start` (number | null), `end` (number | null), `surface` (text | null), `predefined_type` (text | null), `material` (text | null), `part_of` (whole number | text | null), `name` (text | null).

Limits: `max_bars` 500.

## create_alignment

Make the line of a road or a railway from its design parameters.

Make an IfcAlignment (IFC 4.3 alone; refused in IFC4 and IFC2X3) from its design parameters, with a ref. start is [x, y] metres of its first point in the project's coordinates, and direction its heading there, degrees counter-clockwise from x. horizontal is the segments in plan in order, each beginning where the one before it ends and in its direction: line (length), arc (length and start_radius) and the transitions clothoid, bloss, cosine, sine, helmert and viennese from start_radius to end_radius over length; a radius is in metres, positive to the left and negative to the right, and null is straight. gravity_height is a viennese bend's, the height of the train's centre of gravity over the rails, which gives the cant a share in the curve. turn is a corner where the segment begins: how many degrees it goes to the left of the way the one before ended (negative to the right), null for none, as for a path of straight lines; the first segment has none. vertical, null for a line in plan alone, is the segments in profile from start_height (metres in the project, default 0): gradient, parabola and arc, with length measured level along the line in plan, and start_gradient and end_gradient as ratios, 0.02 for two per cent up; start_gradient null is what the segment before ended with, so only the first needs one. cant, null without, is the segments of the rails' heights over the line: constant and the transitions linear, bloss, cosine, sine, helmert and viennese, with left and right each [start, end] in metres, null for as the segment before ended (0 at first), and rail_head_distance, the metres between the middles of the rail heads (1.5 on standard gauge), required with it. The last segment of vertical and cant may have length null, the rest of the line; both must end where horizontal does. start_station gives it a station at its start (set_stationing for more). The layouts are written as IFC's own (IfcAlignmentHorizontal, IfcAlignmentVertical, IfcAlignmentCant with their segments), and the same line as geometry. IFC's CUBIC and a clothoid in profile are not made, since programs draw them differently. Radii, gradients and transitions come from the person or the project's design standard, never by guess.

Arguments: `name` (text), `description` (text | null), `start` ([x, y]), `direction` (number | null), `horizontal` (list of object), `start_height` (number | null), `vertical` (list of object | null), `cant` (list of object | null), `rail_head_distance` (number | null), `start_station` (number | null).

Limits: `max_alignment_segments` 500, `max_alignment_length` 1000000 m, `min_alignment_radius` 1 m.

## edit_alignment

Change the line of an alignment, or its name.

Change an alignment found by its name, ref, id or GlobalId (id): a new name or description (empty to take it away), and the parts of its line that are given, as create_alignment takes them: start, direction, horizontal, start_height, vertical, cant and rail_head_distance. A new start or direction moves and turns the line as it is, and a list replaces the whole layout and null leaves it; a line with corners keeps those that horizontal gives as turn; an empty vertical or cant takes that layout away. A new horizontal of another length needs vertical and cant that end with it. The alignment, its layouts and its segments keep their GlobalIds as far as they remain. Its stations, what is placed along it (place_along) and what is swept along it (create_element with shape.alignment) stay at their distances along the line and follow it; a line made shorter than where one of them is, is refused.

Arguments: `id` (whole number | text), `name` (text | null), `description` (text | null), `start` ([x, y] | null), `direction` (number | null), `horizontal` (list of object | null), `start_height` (number | null), `vertical` (list of object | null), `cant` (list of object | null), `rail_head_distance` (number | null).

Limits: `max_alignment_segments` 500, `max_alignment_length` 1000000 m, `min_alignment_radius` 1 m.

## set_stationing

Set the stations of an alignment.

Set all the stations of an alignment (id: its name, ref, id or GlobalId): referents is a list of {distance, station, incoming_station, name, increasing}, distance in metres along the line from its start and station in metres, such as 12400 for 12+400. Along the line the station counts on from each referent. incoming_station is given where the station jumps: the station that the line before the referent has there. increasing false lets the stations fall along the line from there. name null is the station as 12+400.000. Each is an IfcReferent STATION with Pset_Stationing, nested in the alignment and placed on its line, and one at the same distance as before keeps its GlobalId. The list replaces what was there, and an empty list takes them all away.

Arguments: `id` (whole number | text), `referents` (list of object).

Limits: `max_referents` 1000.

## place_along

Place elements along an alignment.

Place elements along an alignment (its name, ref, id or GlobalId): the first of ids at distance metres along the line from its start, or at station, and each next one spacing metres further (spacing is needed for more than one). offset_lateral is metres to the line's left (negative to its right) and offset_vertical metres over it, at right angles to it. follow is what they lean with: plan (the default) stands them plumb, such as masts and signs, profile leans them with the gradient, and cant with the track's cant too, such as sleepers. Their x axis lies along the line, turned rotation degrees counter-clockwise. The placement is an IfcLinearPlacement with its CartesianPosition, for programs that do not read the line (a rotation, since catalogue 1.85.0, an IfcLocalPlacement of its own beneath it, which every program reads alike), and follows the line when edit_alignment changes it. What is placed in an element, such as its parts, goes with it. An element placed so is moved with place_along, not with transform_elements. Doors, windows, openings and walls joined to others are refused.

Arguments: `ids` (list of whole number | text), `alignment` (whole number | text), `distance` (number | null), `station` (number | null), `spacing` (number | null), `offset_lateral` (number | null), `offset_vertical` (number | null), `rotation` (number | null), `follow` (text | null).

Limits: `max_ids` 500.

## compute_space_boundaries

Write the boundaries of spaces, at the second level that energy programs read.

Write the boundaries of spaces (null: all of the model's) at the end of the change set. level 2 (also null) writes the second level beside the first: each face of a space parted by what lies on the other side of the wall, slab, door or window, as IfcRelSpaceBoundary2ndLevel (IfcRelSpaceBoundary in IFC2X3) named 2ndLevel, with the Description 2a where heat passes, to another space, whose boundary is then its CorrespondingBoundary, or to the outside, and 2b where a part of the building lies behind. A door's, window's or opening's has the wall's boundary round it as ParentBoundary. level 1 writes the first level alone, one face for each element, which the app keeps up to date by itself. Since catalogue 1.68.0 the second level this operation wrote follows later changes of the walls, slabs, openings and rooms by itself, for rooms that are added too, the boundaries keeping their GlobalIds as far as they remain; one that another program wrote stays as it was, which a note says, until this operation writes it anew. Name all the spaces, since the boundaries towards a space that is left out have no CorrespondingBoundary. Spaces need a body extruded straight up from a polygon, as create_spaces makes them.

Arguments: `spaces` (list of whole number | text | null), `level` (whole number | null).

Limits: `max_ids` 500.

## create_structural_model

Make a structural analysis model of a building.

Make an IfcStructuralAnalysisModel, the structure of a building as it is analysed, with a ref: name, description, predefined_type (LOADING_3D when null, or IN_PLANE_LOADING_2D or OUT_PLANE_LOADING_2D for a plane one) and building, the building it is of (its name, id or ref; null is the first). Its members, nodes and loads are made by the steps after, in the building's own coordinates: x and y as the walls of its storeys have them and z in metres from the building's zero. It is the analytical model beside the physical one; beams, columns and slabs stay as they are. The core analyses nothing: another program does. IFC2X3 requires the model to have members.

Arguments: `name` (text), `description` (text | null), `predefined_type` (text | null), `building` (whole number | text | null).

## create_structural_connection

Make a node of a structural analysis model, with its support.

Make a node (IfcStructuralPointConnection) of a structural analysis model (model: its name, id, GlobalId or ref; null is the file's only one) at at, [x, y, z] metres, with a ref. support says how it is held in x, y, z and turning about them (rx, ry, rz): true held, false or null free, or a stiffness in kN/m or kNm/rad; support null is a node that is not a support. A fixed support is all six true, a pinned one x, y and z. A member whose end lies at the node takes it as its own, so make the supports before the members; a member's end without a node gets a free one. members names members the node is on between their ends, such as a column a beam is joined to. Supports, loads, factors and releases come from the person, the structural engineer or the project's documents, never by guess.

Arguments: `model` (whole number | text | null), `name` (text | null), `description` (text | null), `at` ([x, y]), `support` (object | null), `members` (list of whole number | text | null).

Limits: `max_ids` 500.

## create_structural_member

Make a member of a structural analysis model: a line or a surface.

Make a member of a structural analysis model (model null: the file's only one), with a ref: a line member (IfcStructuralCurveMember: a beam, a column, a brace) from start to end, [x, y, z] metres, or a surface member (IfcStructuralSurfaceMember: a slab, a wall) of the outline of its middle plane, three corners or more in one plane, and its thickness. A line member gets a node at each end, the model's own where there is one; draw it along the element's centre line to the points where the lines of the structure meet, so that members share nodes. node_names [start, end] (since catalogue 1.87.0) names the nodes made at its ends, in the person's language; null, or null for one, gives Node and the next number, and a node of the model keeps its name. start_release and end_release list what is free at an end, of x, y, z, rx, ry and rz in the member's own axes (x along it), such as ["ry", "rz"] for a hinge; null is rigidly joined. axis is the direction of its local z, null for up (along x for an upright member). predefined_type is, for a line, RIGID_JOINED_MEMBER (null), PIN_JOINED_MEMBER (a truss's), CABLE, TENSION_MEMBER or COMPRESSION_MEMBER, and for a surface SHELL (null), BENDING_ELEMENT or MEMBRANE_ELEMENT. element names the beam, column, slab or wall it stands for, whose profile or material it then takes, and a layered element's thickness. Supports, loads, factors and releases come from the person, the structural engineer or the project's documents, never by guess.

Arguments: `model` (whole number | text | null), `name` (text | null), `description` (text | null), `start` ([x, y] | null), `end` ([x, y] | null), `axis` ([x, y] | null), `start_release` (list of text | null), `end_release` (list of text | null), `outline` (list of [x, y] | null), `thickness` (number | null), `predefined_type` (text | null), `element` (whole number | text | null), `node_names` (list of text | null | null).

Limits: `max_outline` 500, `max_depth` 200 m.

## create_load_group

Make a load case, a load group or a load combination.

Make a load group of a structural analysis model (model null: the file's only one), with a ref: type LOAD_CASE (null), LOAD_GROUP, loads that go together in a case, or LOAD_COMBINATION. action_type is PERMANENT_G, VARIABLE_Q or EXTRAORDINARY_A, action_source what gives the loads, such as DEAD_LOAD_G, LIVE_LOAD_Q, SNOW_S or WIND_W, coefficient a number its loads are multiplied by, and purpose its use in words, such as ULS. groups lists what it holds, {id, factor}: a combination its load cases with the factor of each, a case its load groups without. self_weight, for a case in IFC4 and later, is the part of the members' own weight in x, y and z, [0, 0, -1] for all of it downwards; their densities are then the materials'. Supports, loads, factors and releases come from the person, the structural engineer or the project's documents, never by guess.

Arguments: `model` (whole number | text | null), `name` (text), `description` (text | null), `type` (text | null), `action_type` (text | null), `action_source` (text | null), `coefficient` (number | null), `purpose` (text | null), `self_weight` ([x, y] | null), `groups` (list of object | null).

Limits: `max_ids` 500.

## create_structural_load

Put a load on a node or a member of a structural analysis model.

Make a load with a ref, on a node or a member (on: its id, GlobalId or ref) in the load case or load group group (its name, id or ref). On a node it is a point load; on a line member an even load along it, one that changes from force at its start to end_force at its end (IFC4 and later), or with distance (metres from its start) a point load there; on a surface member an even load over it. force, end_force and moment are [x, y, z]. Forces are kN on a node or at a point, kN/m along a line and kN/m2 over a surface, moments kNm, and downwards is negative z. coordinates global (null) is the axes of the building the model serves (since catalogue 1.57.0, however the file places the model) and local the member's own. projected true counts a load per metre seen along the force, as snow on a sloping roof is given; it is for global loads. Supports, loads, factors and releases come from the person, the structural engineer or the project's documents, never by guess.

Arguments: `on` (whole number | text), `group` (whole number | text), `name` (text | null), `description` (text | null), `force` ([x, y] | null), `end_force` ([x, y] | null), `moment` ([x, y] | null), `distance` (number | null), `coordinates` (text | null), `projected` (true or false | null).

## edit_structural_item

Change a node, a member, a load, a load group or a structural analysis model.

Change a part of a structural analysis model in place (id: its id, GlobalId or ref); null leaves a field as it is. All take name and description. A node takes at, and its members' ends, the loads along them and the surfaces it is a corner of follow, and support whole (all false or null frees it). A line member takes axis, start_release and end_release (an empty list joins it rigidly again), a surface member thickness, and both predefined_type and element. A load takes force, end_force, moment, distance, coordinates, projected and group, the case it is moved to. A load group takes action_type, action_source, coefficient, purpose, self_weight and groups, whole. A model takes predefined_type. A member is moved by its nodes. delete_elements removes any of them: a node or a member with the loads on it, a load group with its loads, and a model with all it holds; a node goes only with its members. Forces are kN on a node or at a point, kN/m along a line and kN/m2 over a surface, moments kNm, and downwards is negative z. Supports, loads, factors and releases come from the person, the structural engineer or the project's documents, never by guess.

Arguments: `id` (whole number | text), `name` (text | null), `description` (text | null), `at` ([x, y] | null), `support` (object | null), `predefined_type` (text | null), `axis` ([x, y] | null), `start_release` (list of text | null), `end_release` (list of text | null), `thickness` (number | null), `element` (whole number | text | null), `force` ([x, y] | null), `end_force` ([x, y] | null), `moment` ([x, y] | null), `distance` (number | null), `coordinates` (text | null), `projected` (true or false | null), `group` (whole number | text | null), `action_type` (text | null), `action_source` (text | null), `coefficient` (number | null), `purpose` (text | null), `self_weight` ([x, y] | null), `groups` (list of object | null).

Limits: `max_ids` 500, `max_depth` 200 m.

## create_resource

Make a resource of the work: labour, equipment, material, products, a crew or a subcontractor.

Make a construction resource with a ref: kind labor, equipment, material, product, crew or subcontract, name, identification, description and predefined_type (of its class, such as CARPENTRY or CONCRETE for labor, LIFTING for equipment; IFC4 and later). parent names the crew or the resource it is a part of (IfcRelNests; in IFC2X3 one of its own kind alone). tasks names the tasks it works on, by name, id or ref, each by an IfcRelAssignsToProcess. work is its scheduled hours in all, usage how many are used at a time (3 for three carpenters), both in IFC4 and later. quantity {value, unit} is what the costs count per: time (h, d) for labour, equipment, crews and subcontractors, pcs for products and a measure for materials. costs is its unit costs, {amount, category, unit_basis {value, unit}}, as in create_cost_item, in the project's currency. Name no person: a resource is a trade, a machine or a material. delete_elements removes a resource with those nested in it.

Arguments: `name` (text), `kind` (text), `identification` (text | null), `description` (text | null), `predefined_type` (text | null), `parent` (whole number | text | null), `tasks` (list of whole number | text | null), `work` (number | null), `usage` (number | null), `quantity` (object | null), `costs` (list of object | null).

Limits: `max_ids` 500, `max_cost_values` 50.

## edit_resource

Change a resource of the work.

Change a resource in place (resource: its name, id, GlobalId or ref): name, identification, description, work (0 takes it off), usage, quantity and costs, which replace those it had, as create_resource takes them. null leaves a field, and an empty text takes a text off.

Arguments: `resource` (whole number | text), `name` (text | null), `identification` (text | null), `description` (text | null), `work` (number | null), `usage` (number | null), `quantity` (object | null), `costs` (list of object | null).

Limits: `max_cost_values` 50.

## assign_resource

Assign a resource to tasks, or take it off them.

Assign a resource (its name, id, GlobalId or ref) to tasks (likewise), or with remove true take it off them. The tasks keep the elements they build, which assign_phase gives them.

Arguments: `resource` (whole number | text), `tasks` (list of whole number | text), `remove` (true or false | null).

Limits: `max_ids` 500.

## create_objective

Make an objective, such as a requirement, with the values it is measured by.

Make an objective (IfcObjective) with a ref: name, description, source (where it comes from, such as a brief or a regulation), grade HARD (must be met), SOFT or ADVISORY, qualifier what sort it is, such as REQUIREMENT, CODECOMPLIANCE, DESIGNINTENT or SPECIFICATION, and ids the objects it holds for: elements, types, rooms, storeys, tasks; null is the whole project. metrics lists what it is measured by (IfcMetric), each {name, benchmark, value, unit, source, property}: value a number, a text, true or false, unit its unit when it is a measure, benchmark how the real value is compared with it (GREATERTHANOREQUALTO, LESSTHAN, EQUALTO ...; INCLUDES and the like in IFC4 and later), and property {set, name} the property that holds the real value, such as Pset_WallCommon and FireRating (IFC4 and later). aggregator says how several count together, LOGICALAND or LOGICALOR (IFC4 and later). IFC2X3 holds one metric, with a value. intent is what the objective is for, such as a use of the information, and creating_actor the organisation that sets it, by its name: never a person or an e-mail address. standard is the document it comes from, {identification, name, edition, location, status}: identification its designation, edition its version, location its address (a URI) and status DRAFT, FINALDRAFT, FINAL or REVISION, null when not known; objectives of the same identification and edition share the model's document, and what the document says already is kept. IFC2X3 cannot tie a document to an objective: there source tells it, and a note says so. An objective says what is aimed at; it checks nothing: rules to check by are an IDS. Do not copy a standard's text into it.

Arguments: `name` (text), `description` (text | null), `source` (text | null), `grade` (text | null), `qualifier` (text | null), `aggregator` (text | null), `intent` (text | null), `creating_actor` (text | null), `standard` (object | null), `metrics` (list of object | null), `ids` (list of whole number | text | null).

Limits: `max_metrics` 50, `max_ids` 500.

## edit_objective

Change an objective or the values it is measured by.

Change an objective in place (objective: its name, id or ref): name, description, source, grade, qualifier, aggregator, intent, creating_actor, standard and metrics, which replace those it had, as create_objective takes them. null leaves a field, an empty text takes a text off, and an empty standard {} takes the document off, which goes from the model when nothing else has it.

Arguments: `objective` (whole number | text), `name` (text | null), `description` (text | null), `source` (text | null), `grade` (text | null), `qualifier` (text | null), `aggregator` (text | null), `intent` (text | null), `creating_actor` (text | null), `standard` (object | null), `metrics` (list of object | null).

Limits: `max_metrics` 50.

## assign_objective

Make an objective hold for objects, or take it off them.

Make an objective (its name, id or ref) hold for objects (ids: elements, types, rooms, storeys, tasks), or with remove true take it off them. One that holds for none any more is kept on the project.

Arguments: `objective` (whole number | text), `ids` (list of whole number | text), `remove` (true or false | null).

Limits: `max_ids` 500.

## remove_objective

Remove an objective with its metrics.

Remove an objective (its name, id or ref) with its metrics; the objects it held for stay. confirm must be true, which the person gives.

Arguments: `objective` (whole number | text), `confirm` (true or false).

## add_classification

Put a classification system into the model without classifying anything yet.

Put a classification system the person names into the model with nothing classified yet, so that the file says which system is used: an IfcClassification with system (its name), edition, source (its publisher), dictionary_uri (the address of its dictionary, such as a bSDD dictionary's) and system_description (such as the licence it is used under, in the person's words), related to the project. Never assume a system and never invent an edition; null when not known. Never made twice: a system of the same name that has no other edition or address is the one the ref gives, it gets the facts it lacks, and a note says that the model had it. The same name with another edition or dictionary_uri is another system. IFC2X3 has no address or description of a system and relates none to the project, which a note says. set_classification then puts the system's classes on elements, given the same system, edition and dictionary_uri; it makes the system too, so this is not needed before it.

Arguments: `system` (text), `edition` (text | null), `source` (text | null), `dictionary_uri` (text | null), `system_description` (text | null).

Limits: `text_length` 200 characters.

## remove_from_assembly

Take one or several parts out of the whole they are parts of, keeping where they lie.

Take parts (ids: ids, GlobalIds or refs) out of the whole they are parts of: an assembly (IfcElementAssembly) or another whole such as a roof, a stair or a curtain wall. Nothing moves, and the parts keep their GlobalIds and all their data. to says where they go: storey (null), and each is contained in the storey its whole stands in again (its own, for an assembly over several storeys); whole, and they become parts of the whole that theirs is a part of, one level up, which is refused when theirs is a part of none. An assembly left without parts is removed, and so is one that had only that one in it, which a note says; its type stays, for purge_unused. A roof, a stair or another whole without a shape of its own keeps at least one part, since IFC gives it its shape through its parts. A door or a window belongs to its wall by its opening and is no part. To move parts straight to another whole, use add_to_assembly with move: true; to dissolve a whole assembly, remove_assembly.

Arguments: `ids` (list of whole number | text), `to` (text | null).

Limits: `max_ids` 500.

## update_alike_assemblies

Make the other assemblies of an assembly's type like it, each where it stands.

Make the other assemblies that share an assembly's type (IfcElementAssemblyType, create_assembly's type_name; copies of an assembly share it) like the one id names, after it was changed: parts that it has and they lack are copied into them, parts that only they have are deleted, and the parts both have get its parts' places, shapes, types and materials, with their openings, doors and windows. ids names some of the others; null is all of them. Each assembly stays where it stands and turned as it is, and a part with a counterpart keeps its GlobalId, name, property sets, classes and groups, which are each one's own. The counterparts are found by where the parts lie in their assemblies, their class, type and name: nothing in the model records them, and no property set of the app's own is written. Since catalogue 1.68.0 a mirrored assembly is known by where its parts lie and stays mirrored, since catalogue 1.70.0 also one with assemblies among its parts. Deleting parts needs confirm: true, which the person gives. A note says how many assemblies were changed and how many parts were added, removed, moved and changed, and how many were alike already. An assembly without a type is refused. release_assemblies lets one go, so that it is left alone.

Arguments: `id` (whole number | text), `ids` (list of whole number | text | null), `confirm` (true or false | null).

Limits: `max_ids` 500.

## release_assemblies

Let assemblies go of their type, so that they are no longer updated with those alike.

Let assemblies (ids: ids, GlobalIds or refs) go of their type (IfcElementAssemblyType), so that update_alike_assemblies no longer changes them with the others of it. What the type said of them becomes their own: its predefined type (USERDEFINED with its element type as their object type) and its property sets, where they have none of the same name. Their parts and places stay as they are, and the type stays, for the others or for purge_unused. change_type gives an assembly a type again. An assembly without a type is refused.

Arguments: `ids` (list of whole number | text).

Limits: `max_ids` 500.

## split_slab

Split a slab in two along a line.

Split a slab (id is its id, GlobalId or ref), made by the app or by another program, in two along a line, two points [x, y] in metres in its storey's plane. The line is carried on from both points to the slab's edges; draw it over the stretch to be cut when a slab with inner corners would be crossed in more places than one. The larger part keeps the slab with its GlobalId (of two alike the one to the left of the line, seen from its first point to its second); the other part becomes a new slab, the step's ref, with the same name, type, material, property sets, classes, groups, status and storey, at the same height or on the same slope. Openings and recesses that lie in the new slab move to it with their GlobalIds, doors and windows, and one that reaches across the line is refused. A covering across the line is divided, and since catalogue 1.69.0 a plate and a building element part that are flat, with straight edges; another part across it, such as a beam or a reinforcing bar, is refused, or with across whole stays whole with the slab that keeps its GlobalId, also where it reaches out of it. A slab with falls falls to the drains in each part, and each part must have one: drains gives further drains, [x, y] in the storey's plane (null: none). A slab that clip_elements clipped is clipped again in each part by the same elements as they stand now (since catalogue 1.69.0). The walls and other elements connected to the slab are connected to the part they stand by. Each part must be at least 0.01 m². A roof's slabs follow the roof and are not split. Answers the ref of the new slab. The slab's body is one outline of straight edges and arcs extruded straight up or down, as create_slab draws it and as Revit and ArchiCAD write level slabs, or one of create_slab's own forms with a slope or falls. Refused, with the reason: a body of only faces (rebuild_as_extrusion first makes one that is a prism an extrusion), one that is extruded and then cut by another program, one that stands on edge, and one whose own profile has a hole, since the cut would open it.

Arguments: `id` (whole number | text), `line` (list of [x, y]), `across` (text | null), `drains` (list of [x, y] | null).

## reference_elements

Let elements belong to further storeys beside the one that contains them.

Let elements or spaces (ids or refs) belong to further storeys or other spatial elements beside the one that contains them (IfcRelReferencedInSpatialStructure), such as a column, a shaft or a facade that goes through several storeys. structures names them: names (a storey also as building/storey), GlobalIds, ids or refs. remove true takes the elements out of those named, or with structures null out of all; false or null adds. What contains them stays (assign changes that) and nothing moves. A storey that an element stands in already, or the building or site around it, is refused, as are openings, types and groups. An element that assign puts in a storey it was referenced in is no longer referenced there. Since catalogue 1.93.0 ids may name an IfcSpatialZone too.

Arguments: `ids` (list of whole number | text), `structures` (list of whole number | text | null), `remove` (true or false | null).

Limits: `max_ids` 500.

## set_performance_history

Write what a building or a meter used of electricity, heat, water, fuel and steam each year or month.

What a building, or a meter in it, used each year, such as in its logbook: an IfcPerformanceHistory named name, given to the buildings and meters (IfcFlowMeter) of ids by an IfcRelAssignsToControl, with the standard's Pset_UtilityConsumptionPHistory. consumption has one entry for each kind: Electricity and Heat in kWh or GJ, Water and Fuel in m3, Steam in kg; origin MEASURED, PREDICTED or SIMULATED, null when not known; and values, a year and what was used in it, never guessed. Each is an IfcIrregularTimeSeries in its own unit with a value at the end of each year. life_cycle_phase is the text IFC asks for, such as OPERATION. source is the document or the service the values come from, with a name, an identification or an address, as set_document takes them. A new history needs ids, life_cycle_phase, consumption and source. The model's history of the name is changed in place: the years given are put in or replace what they had, a value of null takes a year off, every other year stays, and ids adds buildings and meters; a kind keeps its unit. What one home uses may be personal data: ask before writing it. delete_elements removes a history. The buildings and meters it is of are told as changed. IFC2X3 is refused, since its standard has no such set. Since catalogue 1.100.0 a value may be of a month instead, month as 2025-03 in place of year, with a value at the end of each month; a kind has years or months, never both, and months of a kind that the history has by the year go into a history of another name.

Arguments: `name` (text), `ids` (list of whole number | text | null), `identification` (text | null), `description` (text | null), `life_cycle_phase` (text | null), `consumption` (list of object | null), `source` (object | null).

Limits: `max_ids` 500, `text_length` 200 characters, `document_text_length` 255 characters, `location_length` 2000 characters, `max_history_years` 200.

## set_measured_air_flow

Write the air flow measured at air terminals, beside the designed one.

What was measured at air terminals, such as when a ventilation system was adjusted: for each terminal an IfcPerformanceHistory named Measured air flow and the terminal's GlobalId, given to it by an IfcRelAssignsToControl, with the standard's Pset_AirTerminalPHistory, whose AirFlowRate (AirFlowRateHistory in IFC 4.3) is an IfcIrregularTimeSeries of measured values in its own unit. readings has one entry for each value: id, an IfcAirTerminal; time, when it was measured, local time without a zone; and value in unit, as it was measured and never guessed. A time that has a value gets the new one, a value of null takes the value of that time off, and every other value stays; a null for a time without a value is refused. A series without values goes, and its history with it when it holds nothing else. The values of a terminal keep their unit. source is the document or the instrument the values come from, with at least one of a name, an identification and an address, as set_document takes them; who measured is personal data and does not belong there. A terminal's first value needs source and life_cycle_phase, the text IFC asks for, such as OPERATION. The designed air flow (AirFlowRate of Pset_AirTerminalOccurrence) is never changed, and the values say nothing of whether the ventilation is as it should be. Each terminal in readings is told as changed. IFC2X3 is refused, since its standard has no such set.

Arguments: `readings` (list of object), `unit` (text), `source` (object | null), `life_cycle_phase` (text | null).

Limits: `max_readings` 2000, `text_length` 200 characters, `document_text_length` 255 characters, `location_length` 2000 characters.

## set_service_life

Say how many years elements are expected to last, in every schema.

Write the expected service life of elements or types (ids or refs) in whole years, 1 to 999, or with years null take it off them. From IFC4 it is ServiceLifeDuration in their own Pset_ServiceLife, its lower bound, upper bound and set point alike; an element's own goes before its type's. IFC2X3 has no such set: there it is an IfcServiceLife that controls the elements (IfcRelAssignsToControl), shared by all of the same life, and a type's elements get it, since a control holds for elements. Openings, spaces and groups are refused. source says where the years come from, written to the property's own Description (Specification in IFC 4.3; in IFC2X3 the IfcServiceLife's Description); left out it stays as it is, and an empty text takes it off. Give only a life that a source or the person states.

Arguments: `ids` (list of whole number | text), `years` (whole number | null), `source` (text | null).

Limits: `max_ids` 500.

## copy_work_schedule

Copy a whole work schedule with its tasks, such as to keep it as a baseline.

Copy a work schedule (schedule: its GlobalId, id, ref or name) whole under another name, in one step: its tasks with their texts, nesting, milestones, scheduled days, durations, sequences with their lags, property sets and work calendars. predefined_type is the copy's (BASELINE for the plan kept as it stood), and null keeps the original's, as identification and description do. The elements stay with the original's tasks alone, and what has been done (actual days, completion) is left out unless progress is true. Sequences to tasks of other schedules are not copied, which a note says. The ref is the new schedule.

Arguments: `schedule` (whole number | text), `name` (text), `identification` (text | null), `description` (text | null), `predefined_type` (text | null), `progress` (true or false | null).

Limits: `text_length` 200 characters.

## edit_property_line

Draw a plot's boundary, setback line or easement anew in place.

Change a line that create_property_line drew (id: its GlobalId, id or ref) and keep its GlobalId: outline (a closed line's corners) or points (an open line's), [x, y] in metres in the project's plan coordinates, the whole line and not only what changes, and name; null leaves what stays. The setback lines that name the boundary (create_property_line's boundary) are worked out anew, each keeping the distance it had to the side of the same number; when the boundary gets another number of sides, only a line with one distance to all of them is, which a note says of the others. Since catalogue 1.71.0 a setback line can be drawn anew with further_outlines, its areas beside that in outline, or worked out from distances (as create_property_line takes them), and boundary names the boundary it keeps its distances to from then on, an empty text none. Since catalogue 1.86.0 a corner may be [x, y, tx, ty]: the side from it to the next corner is then a circular arc by the point [tx, ty], as create_slab's outline has it, in outline, points and further_outlines.

Arguments: `id` (whole number | text), `outline` (list of [x, y] | null), `points` (list of [x, y] | null), `further_outlines` (list of list of [x, y] | null), `boundary` (whole number | text | null), `distances` ([x, y] | null), `name` (text | null).

Limits: `text_length` 200 characters, `max_outline` 500.

## edit_port

Change a port that is there: its flow direction, kind, system type, name or place, and with it the port it is connected to.

Change an existing port (IfcDistributionPort, named by port: its id, GlobalId or ref) in place: name, flow_direction (SOURCE, SINK, SOURCEANDSINK or NOTDEFINED), predefined_type (IfcDistributionPortTypeEnum, such as DUCT or PIPE; USERDEFINED with object_type), system_type (IfcDistributionSystemEnum, such as HEATING), object_type and at, [x, y, z] metres in its element's own coordinates. null keeps what the port has; give at least one. IFC2X3's port has neither predefined_type nor system_type and refuses them. A connected port must still go with the port it is connected to, as connect_ports has it: a SOURCE with a SINK, one kind and one system type. With connected true the port it is connected to gets the counterpart in the same step: the opposite flow, and the same kind and system type; without it a change that no longer goes with that port is refused. The connection (IfcRelConnectsPorts) is turned when the flow asks for it, so that it still runs from the source to the sink. A port with a new flow or place is turned as create_port turns a new one: its Axis points the way the flow goes. A connected port that at moves away from the port it is connected to stays connected, and a note says how far apart they are. Since catalogue 1.84.0 along true, with flow_direction, carries the flow on both ways through the run the port is on: every segment, fitting and valve with two ports takes it in at one end and lets it out at the other, and each connected port gets the counterpart. It stops at a branch, which a note names since the flows there are not told, at equipment, whose own port gets the counterpart, and where the run ends.

Arguments: `port` (whole number | text), `name` (text | null), `flow_direction` (text | null), `predefined_type` (text | null), `system_type` (text | null), `object_type` (text | null), `at` ([x, y] | null), `connected` (true or false | null), `along` (true or false | null).

Limits: `text_length` 200 characters.

## change_group_class

Give systems and groups another class, such as an IfcSystem made an IfcDistributionSystem, keeping their GlobalIds.

Give systems and groups (ids, GlobalIds or refs) another class in place: ifc_class is IfcDistributionSystem, IfcDistributionCircuit, IfcBuiltSystem (IFC 4.3) or IfcBuildingSystem (IFC4), IfcSystem or IfcGroup, and the groups are of one of these classes, never a zone, an analysis model, an asset or a drawing. The GlobalId, the name, the members, the buildings served, the parts and the wholes stay. Such as another program's IfcSystem of ducts, which has no place for what kind of system it is, made an IfcDistributionSystem with predefined_type VENTILATION. predefined_type is a value of the new class's enumeration, or null for none; USERDEFINED needs object_type. Refused before anything changes: a class the schema lacks (IFC2X3 has only IfcGroup and IfcSystem), a member the new class does not group (a distribution system groups distribution elements and ports; the message names them, and set_group with remove takes them out), a member that is in another distribution system of the same type, and a whole or a part that does not take the new class; name a system and its parts together to change them all.

Arguments: `ids` (list of whole number | text), `ifc_class` (text), `predefined_type` (text | null), `object_type` (text | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## relate_interference

Say that two elements meet or cross, such as a wall and the pipe through it, or take that away.

Relate two elements that meet or cross, such as a wall and the pipe through it, or a proposed hole and the pipe it is for, by an IfcRelInterferesElements: element is the relating element and other the related one (ids, GlobalIds or refs; in IFC 4.3 also spatial elements). interference_type is IFC's InterferenceType, a text such as Clash or ProvisionForVoid; implied_order says whose shape gives way where they meet: true the relating element's, false either's, null (unknown) that it is not said. name and description are optional. A pair has one relationship of a type: a second call changes that one, whichever way round it was written, null keeps what it has, and an implied_order given puts element first. With remove true the relationship of the type, or without interference_type every one between the two, goes. It also goes when either element is deleted, and a copy of one of them does not get it unless both are copied together. IFC4 and IFC 4.3 only: IFC2X3 has no such relationship and refuses it. It is a statement and cuts nothing: create_opening makes the hole.

Arguments: `element` (whole number | text), `other` (whole number | text), `interference_type` (text | null), `implied_order` (true or false | null), `name` (text | null), `description` (text | null), `remove` (true or false | null).

Limits: `text_length` 200 characters.

## set_library

Refer objects and types to an entry of a library outside the model, such as a product in a product database.

Refer objects and types (ids, GlobalIds or refs) to an entry of a library outside the model, such as a product in a product database or an object in an object library: library is the library's name, identification the entry's identity in it (such as an article number), name the entry's name and location its address (a URI such as https://...); never guessed. Give at least one of identification, name and location. Written in IFC as an IfcLibraryReference (ItemReference for identification in IFC2X3) of the IfcLibraryInformation with the library's name, related by an IfcRelAssociatesLibrary. The library's reference of the same identification, else of the same location, else of the same name, is changed in place, so a second call adds objects: a field left out or null keeps what the reference has, and an empty text takes it off. An object may refer to several entries. With remove true the reference comes off the objects given, or without identification, name and location every reference to the library; a reference on nothing is removed, and then its library.

Arguments: `ids` (list of whole number | text), `library` (text), `identification` (text | null), `name` (text | null), `location` (text | null), `remove` (true or false | null).

Limits: `max_ids` 500, `document_text_length` 255 characters, `location_length` 2000 characters.

## set_library_information

Say the name, version, date, publisher, address and license of the library that this file is.

Say what the library this file is, is called and which version it is, so that the file can be shared as it stands: name, description, version (a text such as 3 or 2026-B), date (the version's day, YYYY-MM-DD), publisher (the organisation's name, never a person's), location (the address the library is published at, https alone, without a user name or password in it; left out when there is none) and license: {id, name, location}, where id is the license's SPDX id, such as CC-BY-4.0, or LicenseRef-... for one without, and location the address of its text. Never guessed: a license is given only when the publisher has said it. Written in IFC as an IfcLibraryInformation and, for the license, an IfcDocumentInformation whose Purpose is License, both related to the file's IfcProjectLibrary, which is made, and named so, when there is none; in IFC2X3, which has no project library, to its IfcProject, and there a description has no place. What the library says already is changed in place, unless it is related to types or anything else too, which then keep it while the library gets its own; the same step twice changes nothing. A library that says more than once what it is, or has several licenses, is refused with a list of them. A person who was the publisher is replaced by the organisation. A field left out or null keeps what it has, and an empty text takes it off; license is given whole, and {} takes it off. project_library, the GlobalId of an IfcProjectLibrary, is needed only when the file has several. Where the types in the library came from (append_type, set_library) is not changed. read_library_information reads it all.

Arguments: `name` (text | null), `description` (text | null), `version` (text | null), `date` (text | null), `publisher` (text | null), `location` (text | null), `license` (object | null), `project_library` (text | null).

Limits: `document_text_length` 255 characters, `location_length` 2000 characters, `description_length` 2000 characters.

## create_line

Draw a line in space that tells of something, such as the way the water runs (IfcAnnotation).

Draw a line in space that tells of something and is no part that is built, such as the way the water runs over a road to a gully: an IfcAnnotation named name, with a ref, through points, 2 to 500 [x, y, z] in metres in the project's coordinates, each with its own height and at least 1 mm from the one before. element says what it belongs to: a spatial element (its name, a storey also as building/storey, GlobalId, id or ref), such as the site, a road or a storey, contains the line; an element, an alignment or a spatial zone (GlobalId, id or ref) has the line assigned to it (IfcRelAssignsToProduct), and the line is contained where the element is, else in the site; null is the site. object_type (optional), its ObjectType, says what the line is, such as Flow path, with PredefinedType USERDEFINED in IFC 4.3, and NOTDEFINED without it; IFC4 and IFC2X3 have no PredefinedType there. description (optional) is its Description. The shape is an 'Annotation' representation of type GeometricSet in the Model context's 'Annotation' sub-context, made when the model has none. A note says how long it is and how far it falls from its first point to its last. create_property_line draws a plot's lines, create_dimension a measurement and create_alignment a road's or a railway's line. set_attributes changes its texts and delete_elements removes it. Answers the ref of the line.

Arguments: `name` (text), `points` (list of [x, y]), `element` (whole number | text | null), `description` (text | null), `object_type` (text | null).

Limits: `text_length` 200 characters, `max_outline` 500.

## set_line_events

Set where a road's crossfall and width change along an alignment, and draw its edges.

Set where the crossfall and the width of a road change along an alignment (id: its name, ref, id or GlobalId), in IFC 4.3. superelevation and width are each the whole list of that kind's events, {distance, side, value, transition, name}: distance in metres along the line from its start; side LEFT, RIGHT or BOTH as seen along the line; transition how the value came there from the event before it on that side, LINEAR or, for a width, CONST, which keeps the width before and changes it at once at the event (null for the first event, or when it is not said). A superelevation's value is the crossfall as a ratio, 0.025 for 2.5 %, positive where the road rises to the left, as in a curve to the right, and negative where it rises to the right, on either side of the line, so a road that falls to both sides has a negative value LEFT and a positive one RIGHT. A width's value is metres from the line to the edge on that side. Two events of a kind for the same side do not stand at the same place. null leaves the events of a kind as they are and an empty list takes them away; one at the same distance and side as before keeps its GlobalId. Each is an IfcReferent SUPERELEVATIONEVENT with Pset_Superelevation or WIDTHEVENT with Pset_Width, nested in the alignment after its stations and placed on its line; name null is its value and side. The stations of set_stationing are not touched. edges is the list of the road's edges that are drawn as lines of their own, {side LEFT or RIGHT, name}: each is an IfcAlignment without design parameters whose Axis is an IfcOffsetCurveByDistances from this alignment, as far out as the widths of its side say, and as high as the crossfall gives when the alignment has heights. It is drawn anew when the events or the line change. It needs width events on its side, each with a transition where the value changes; before the first event and after the last the value stays the same. null leaves the edges, a side left out goes. No road body changes: create_element sweeps one.

Arguments: `id` (whole number | text), `superelevation` (list of object | null), `width` (list of object | null), `edges` (list of object | null).

Limits: `max_referents` 1000.

## create_surface_feature

Put a marking or another surface feature on an element, such as a road's lane line.

Put a marking or another surface feature on an element, such as a road's lane line, stop line or symbol, in IFC 4.3: an IfcSurfaceFeature named name, with a ref. element (GlobalId, id or ref) is what it lies on, such as a pavement, a course or a slab, never a spatial element or an opening; it adheres to it (IfcRelAdheresToElement), is placed in its place, moves, is copied and is deleted with it, and has by the standard no spatial container of its own. kind is its PredefinedType: LINEMARKING for lines along the road, TRANSVERSERUMBLESTRIP and RUMBLESTRIP, SYMBOLMARKING for arrows and letters, HATCHMARKING, PAVEMENTSURFACEMARKING for another marking on the surface, NONSKIDSURFACING, MARK, TAG, TREATMENT, DEFECT, NOTDEFINED, or USERDEFINED with object_type saying what it is. faces is what is painted, 1 to 5000 faces, each a ring of 3 to 500 corners [x, y, z] in metres in the project's coordinates, on the surface and not above it: each face lies in one plane within 1 mm, encloses an area and does not cross itself, so a stripe on a warped surface is given as triangles, and a dashed line as one face or more for each dash. No size is guessed: the faces are drawn as given and are not laid on the element. The shape is a surface without thickness (Body, SurfaceModel: an IfcShellBasedSurfaceModel, one shell for each group of faces with common corners). Qto_SurfaceFeatureBaseQuantities gets the Area, counted on the faces, and the Length when length, the metres painted, is given. set_properties adds Pset_RoadMarkingCommon (material, colour, thickness, method, diagram number) and, for a symbol, Pset_RoadSymbolsCommon. IFC4 and IFC2X3 have no such relationship and are refused. Answers the ref of the feature.

Arguments: `name` (text), `element` (whole number | text), `kind` (text), `faces` (list of list of [x, y]), `length` (number | null), `object_type` (text | null), `description` (text | null).

Limits: `text_length` 200 characters, `max_outline` 500, `max_feature_faces` 5000.

## create_pavement

Make a road's courses one pavement (IfcPavement), with their quantities together.

Make the courses of a road one pavement, in IFC 4.3: an IfcPavement named name, with a ref, whose parts are the courses given (ids: ids, GlobalIds or refs of IfcCourse elements, such as the wearing course, the base and the subbase of one stretch), which must be parts of no whole and stand in one storey, road part or building. As IFC prescribes it aggregates them (IfcRelAggregates), is contained where they were and has no shape of its own; nothing moves, and each course keeps its GlobalId, material and quantities and follows its line as before. kind is its PredefinedType: FLEXIBLE for asphalt, RIGID for concrete, NOTDEFINED (null), or USERDEFINED with object_type saying what it is. Its Qto_PavementBaseQuantities are its courses' volumes together, with the length and the depth when they lie on each other along the same stretch, so count either the pavement or its courses, not both. set_properties writes Pset_PavementCommon on it and Pset_CourseCommon on its courses. Add a course later with add_to_assembly, and dissolve the pavement with delete_elements and contents: move. IFC4 and IFC2X3 have no pavements.

Arguments: `ids` (list of whole number | text), `name` (text), `kind` (text | null), `object_type` (text | null), `description` (text | null).

Limits: `max_ids` 500, `text_length` 200 characters.

## split_along

Cut what is swept along a line into stretches.

Cut what is swept along an alignment (id: the id, GlobalId or ref of an element that create_element drew with shape.alignment, such as a course, a kerb, a railing or a rail, or of a pavement or another whole made only of such) at one or several distances along the line, at, in metres from the line's start as shape.alignment's from and to are given, not stations. The element keeps its GlobalId and runs from its start to the first cut; each of the others is a new element, the refs in the line's order, swept with the same profile and offsets on the same alignment up to the next cut or the old end, so that the parts meet exactly in curves and on slopes and all follow the line when it is changed. The new ones have the same name, type, material, property sets, classes, groups, phase and place in the structure, and every part's quantities are counted anew. Each opening lies wholly between two cuts and goes with that part, with its doors and windows, place and GlobalId; one across a cut is refused. Since catalogue 1.112.0 a marking that reaches across a cut is divided there: the first part keeps the GlobalId, and each of the others is a new marking on its own part, with the same name, kind, material, colour and property sets, its Area counted anew, and its Length too where the whole is a line along the road; else the Length is taken away, and a note says so. A dash across a cut becomes shorter on each side, and a note counts them. A symbol (SYMBOLMARKING, TAG, MARK) and a shape other than flat faces go whole with the part their middle lies on, and a note says why. A pavement is cut with all its courses, and the refs are then the new pavements. Each cut leaves at least 0.01 m on both sides. A cut in or next to a corner of the line where the profile is mitred, and an element of another shape, are refused. IFC 4.3 alone has alignments. Answers one ref for each distance.

Arguments: `id` (whole number | text), `at` ([x, y]).

Limits: `max_ids` 500.

## array_along

Repeat an element along a line, such as sleepers.

Make a row of count elements along an alignment (its name, ref, id or GlobalId): the element id (an id, GlobalId or ref) is placed at distance metres along the line from its start, or at station, and count - 1 copies of it follow, each spacing metres further along the line, such as sleepers 0.6 m apart. outer_offset (1.104.0) measures spacing in a bend so many metres out from the line on the bend's outer side, such as 0.75 for the outer rail, where the elements then stand a little closer along the line; null measures it along the line itself. offset_lateral, offset_vertical, rotation and follow place every one as place_along does: follow plan (the default) stands them plumb, profile leans them with the gradient and cant with the track's cant too. The copies are ordinary elements with their own GlobalIds, the same type, material, property sets, classes, groups and place in the structure, and an element with its shape in its type shares that shape with its copies, so give a long row a type first (define_type_from_element). Each copy gets a ref, in the line's order, and all follow the line when edit_alignment changes it. A row that would go past the line's end is refused; use place_along for elements there are.

Arguments: `id` (whole number | text), `alignment` (whole number | text), `count` (whole number), `spacing` (number), `distance` (number | null), `station` (number | null), `offset_lateral` (number | null), `offset_vertical` (number | null), `rotation` (number | null), `follow` (text | null), `outer_offset` (number | null).

Limits: `max_along` 2000.

## create_surface_layer

Add an element of even thickness under a surface of triangles, such as a course in a junction.

Add an element that is as thick everywhere, measured plumb, under a surface given as triangles: a course of a road in a junction, a kerb round a corner or an island, whose top follows no profile swept along a line. Use create_element with shape.alignment for what runs along a line. surface is {points, triangles}: points are [x, y, z] in metres in the project's coordinates and triangles three indices of points, from 0; it is the element's top, exactly as given. The underside is the same surface thickness metres lower and the sides stand plumb, unless underside (since catalogue 1.106.0) is given: a list of points [x, y, z], one for each of the surface's points in the same order, joined by the same triangles. Give it where the sides slope, as the courses of the road beside a junction do, so that neither gap nor overlap is left between them; every point must lie below the surface, and thickness is then only written as the Thickness, while the volume is counted from the body. The surface may have holes and several pieces, but no triangle stands upright and none folds back over the next. Give the courses of a road one step each, each surface as much lower as the courses above it are thick, and make them one pavement with create_pavement. ifc_class is any class create_element takes that is not made of parts, such as IfcCourse (predefined_type PAVEMENT, or USERDEFINED with object_type), IfcKerb or IfcSlab; storey is a storey, a facility or a facility's part, such as the IfcRoadPart of the junction, null for the lowest storey. length is a course's or a kerb's length in metres along its middle, which the surface does not tell, or null. The body is a closed IfcTriangulatedFaceSet. The base quantities of a course and a kerb are counted exactly: the thickness, and the volume as the area seen from above times it when the sides are plumb. No heights are reckoned and nothing is laid on the ground. IFC2X3 is refused. Answers the ref of the element.

Arguments: `storey` (text | null), `ifc_class` (text), `predefined_type` (text | null), `object_type` (text | null), `name` (text), `surface` (object), `underside` (list of [x, y] | null), `thickness` (number), `length` (number | null), `description` (text | null).

Limits: `text_length` 200 characters, `max_depth` 200 m, `max_mesh_points` 20000, `max_mesh_triangles` 40000.

## mark_junction

Mark where a junction or a roundabout lies on the road lines that meet in it.

Mark where a junction or a roundabout lies on the road lines that meet in it, in IFC 4.3. part names the road's part the junction is (GlobalId, id, ref or name of an IfcRoadPart INTERSECTION or ROUNDABOUT, or another facility's part; create_spatial makes it). lines is all the alignments that meet in it, each with the distance along it in metres from its start, not its station, where the junction's middle is. Each gets an IfcReferent INTERSECTION with the part's name, nested in the alignment after its stations, placed on the line and related to it, and the part is related to the referent (IfcRelPositions). A mark the part had already moves and keeps its GlobalId, and one on a line that is left out goes; an empty list takes them all away. The marks follow their line when it is changed, but the part, its courses and its kerbs do not: a junction is made anew when a road is moved. set_stationing and set_line_events leave the marks as they are.

Arguments: `part` (whole number | text), `lines` (list of object).

## edit_surface_feature

Draw a marking or another surface feature anew in place, keeping its GlobalId.

Draw a surface feature that is there anew in place, such as a marking when the line it follows was changed, in IFC 4.3. id (GlobalId, id or ref) is an IfcSurfaceFeature, as create_surface_feature makes one, or another program's with a body alone. faces is its whole shape now, under create_surface_feature's rules: 1 to 5000 faces, each a ring of 3 to 500 corners [x, y, z] in metres in the project's coordinates, flat within 1 mm, on the surface and not above it. It keeps its GlobalId, the element it adheres to, its kind, materials, property sets, classes and styles; the shape becomes a surface (Body, SurfaceModel) placed at the first corner, relative to its element. Another feature that shared its shape keeps the old one. The Area of Qto_SurfaceFeatureBaseQuantities is counted anew; length is the metres painted now, and null takes the old Length away, with a note, since it was of the old shape. name and description change those, and null keeps them; a description of "" takes it away. Refused with nothing changed: a feature that adheres to no element, one with another representation than its body, and faces that create_surface_feature refuses.

Arguments: `id` (whole number | text), `faces` (list of list of [x, y]), `length` (number | null), `name` (text | null), `description` (text | null).

Limits: `text_length` 200 characters, `max_outline` 500, `max_feature_faces` 5000.

## edit_sections

Give what is swept along a line other sections in place, keeping its GlobalId.

Give what is swept along an alignment other sections, in place, in IFC 4.3, as when the line was changed and the road now widens or leans in other places. id (GlobalId, id or ref) is an element that create_element drew with shape.alignment, such as a course or a fill, with one profile or with sections. sections are its whole shape now, as in shape.alignment.sections: 2 to 500 {distance, outline}, the distances in metres along the line and rising, and at each the polygon across the line, [[x, y]] in metres to the left of the element's offsets from the line and over them, with as many corners in every section and in the same order. A corner [x, y, tx, ty] (1.104.0) starts an arc that goes by [tx, ty] to the next corner, at the same corner in every section, drawn as straight pieces, and holes (1.104.0) are outlines inside the polygon, as many in every section. The first and the last say where the element begins and ends. It is drawn on the same line with the offsets and follow it had, and keeps its GlobalId, name, type, material, property sets, classes, styles, place in the structure and the whole it is a part of. Its base quantities are counted anew, and those that the new shape does not give are taken away, with a note. Openings and markings stay where they lie; a note tells of the markings, which edit_surface_feature draws anew. A pavement has no shape of its own: give the sections of each of its courses. Refused with nothing changed: an element of another shape, one with another representation than its body or that shares its shape, a profile that comes from the material or the type, a stretch outside the line, an opening that the new stretch does not hold, and sections that create_element refuses.

Arguments: `id` (whole number | text), `sections` (list of object).

Limits: `max_outline` 500, `max_cross_sections` 500, `max_section_holes` 20.

## edit_surface_layer

Give a layer under a surface of triangles another surface in place, keeping its GlobalId.

Give what create_surface_layer made another surface, in place, in IFC4 and later, as when the roads that meet in a junction were moved: a course, a kerb round a corner or an island. id (GlobalId, id or ref) is the element. surface {points, triangles}, underside and length are as in create_surface_layer and held to the same rules, and are the whole of its shape now. thickness null keeps the thickness it has. underside null gives sides that stand plumb; an element whose sides slope then needs a thickness, since its old underside does not fit another surface, so give underside to keep the slope. length is the new length along its middle; a length written for the old surface is taken away with a note when it is null. The element keeps its GlobalId, name, class, type, material, property sets, classifications, styles, place in the structure and the whole it is a part of, such as its pavement, and its base quantities are counted anew. Openings and markings stay where they lie; a note tells of the markings, which edit_surface_feature draws anew. A pavement has no shape of its own: give each of its courses a step. Refused with nothing changed: an element of another shape, one with another representation than its body or that shares its shape, a thickness that differs from that of its material layers, an opening that would lie outside the new surface, and a surface that create_surface_layer refuses.

Arguments: `id` (whole number | text), `surface` (object), `thickness` (number | null), `underside` (list of [x, y] | null), `length` (number | null).

Limits: `max_depth` 200 m, `max_mesh_points` 20000, `max_mesh_triangles` 40000.

## create_annotation

Write points or an area that tell of something, such as surveyed points or the ground a vehicle sweeps (IfcAnnotation).

Write points or an area that tell of something and are no part that is built, as an IfcAnnotation named name, with a ref. Give points or faces, one of them. points is 1 to 5000 points [x, y, z] in metres in the project's coordinates, such as those a surveyor measured; they are one annotation and have no names of their own, so give those that belong together, such as one code of a survey, a step. faces is an area, such as the ground a vehicle sweeps in a turn: 1 to 5000 flat faces, each a ring of 3 to 500 corners [x, y, z], under create_surface_feature's rules. kind survey is what was surveyed: PredefinedType SURVEY in IFC 4.3, and in IFC4 and IFC2X3, whose annotations have no PredefinedType, ObjectType SURVEY unless object_type says another. kind null is anything else, and object_type then says what, such as Swept path. element says what it belongs to, as for create_line: a spatial element contains it, and an element, an alignment or a spatial zone has it assigned to it (IfcRelAssignsToProduct), such as the IfcVehicle whose sweep the area is; null is the site. The shape is an 'Annotation' representation in the Model context's 'Annotation' sub-context, of type GeometricSet for points and SurfaceModel for an area. IFC has no base quantities for an annotation, so a note says the area. In IFC 4.3 set_properties adds Pset_AnnotationSurveyArea, with how the points were measured. create_line draws a line, also a line of sight, whose distances and angles set_properties writes in Pset_AnnotationLineOfSight. set_attributes changes its texts and delete_elements removes it. Answers the ref of the annotation.

Arguments: `name` (text), `kind` (text | null), `points` (list of [x, y] | null), `faces` (list of list of [x, y] | null), `element` (whole number | text | null), `description` (text | null), `object_type` (text | null).

Limits: `text_length` 200 characters, `max_outline` 500, `max_feature_faces` 5000, `max_survey_points` 5000.

## fill_wall_opening

Close an opening in a wall with a piece of wall, or show the piece that is sawn out for a new opening (IfcWall that fills the opening).

Close an opening in a wall with a piece of wall, or show the piece of wall that is sawn out for a new opening, when a building is altered. id is the opening, or the door or window in it, by GlobalId, id or ref, also one that create_opening or copy_elements made in the same change set. status is NEW for a piece that closes the opening and DEMOLISH for one that is sawn out; it is written as the piece's Status in Pset_WallCommon. The opening gets a Status too when it has none, DEMOLISH with a NEW piece and NEW with a DEMOLISH piece, which a note says; one that has a Status keeps it, and a note says when it disagrees, for set_status to change. Mark the door or window that goes with set_status DEMOLISH and leave it in its opening. The piece is an IfcWall with a ref that fills the opening (IfcRelFillsElement) and has the opening's shape, round too, through the thickness of the wall and no further. It has the wall's type or material layers, its PredefinedType, IsExternal and classes, and stands in the wall's storey. type (a wall type's ref, GlobalId or id, as define_type makes one) gives another build-up, centred in the wall when it is of another thickness. A piece sawn out has the wall's LoadBearing; a new one has none unless load_bearing says it, since nobody has said that it carries. name null gives Infill or Cut-out. The piece joins no wall and changes neither the wall's quantities nor the rooms' outlines; it has base quantities of its own. It follows when the wall or the opening is moved, turned, mirrored or changed in size; a copy of the wall has it too, a copy of the opening or its door or window alone does not. edit_element on the piece changes the opening. It goes when the opening or its last door or window is deleted; delete_elements on the piece alone leaves the opening open. A new piece bounds the rooms in place of a door or window whose status is DEMOLISH. create_opening makes a smaller opening in the piece itself: give the piece as wall_id. An opening may hold one piece of each status. A recess, an opening in something else than a wall, an opening of a shape the core cannot read and IFC2X3, whose walls have no Status, are refused.

Arguments: `id` (whole number | text), `status` (text), `type` (whole number | text | null), `load_bearing` (true or false | null), `name` (text | null).

Limits: `text_length` 200 characters.

## create_action_request

Write what someone has asked for, such as a fault reported in a room.

Something asked for (an IfcActionRequest), such as the report of a fault, named name, with identification (its number), description (a line), long_description (all that was said), status (a text, such as Reported or Closed), predefined_type how the request came: EMAIL, FAX, PHONE, POST or VERBAL, or null, and ids what it is about: elements, rooms, storeys, buildings, sites or groups. It is declared to the project, and the ref is the request: create_project_order's requests names it, and set_entity_attributes changes its Status. Who asked is personal data and has no field here: never write a person's name, address or telephone number in the texts. delete_elements removes it. IFC2X3 requires identification and has only the name, the identification and the description.

Arguments: `name` (text), `identification` (text | null), `description` (text | null), `long_description` (text | null), `predefined_type` (text | null), `status` (text | null), `ids` (list of whole number | text | null).

Limits: `text_length` 200 characters, `entity_text_length` 10000 characters, `max_ids` 500.

## create_project_order

Write an order for work, such as the work order a reported fault leads to.

An order for work (an IfcProjectOrder) named name, with identification (its number), description, long_description (what is to be done), status (a text, such as Ordered or Completed), predefined_type MAINTENANCEWORKORDER, WORKORDER, CHANGEORDER, MOVEORDER, PURCHASEORDER or NOTDEFINED, or null, and ids what it is about: elements, rooms, storeys, buildings, sites or groups. requests names the requests it answers (create_action_request), and tasks the tasks that carry it out (create_task), which stay in their work schedule: their days, their points (procedures) and what they are done to are the tasks' own. It is declared to the project, and the ref is the order. assign_actor with the order in ids gives the organisation that carries it out, set_properties its priority in Pset_ProjectOrderMaintenanceWorkOrder, and set_entity_attributes changes its Status. Never write a person's name in the texts. delete_elements removes it and leaves its tasks and requests. IFC2X3 requires identification and has no long_description.

Arguments: `name` (text), `identification` (text | null), `description` (text | null), `long_description` (text | null), `predefined_type` (text | null), `status` (text | null), `ids` (list of whole number | text | null), `requests` (list of whole number | text | null), `tasks` (list of whole number | text | null).

Limits: `text_length` 200 characters, `entity_text_length` 10000 characters, `max_ids` 500.

## create_type

Make a type that has a name and a class but no form yet, such as something planned but not drawn.

Make a type before it is drawn: name, and optionally ifc_class, the class of the element or of its type (IfcFurniture or IfcFurnitureType; null: IfcBuildingElementProxyType, IFC's way to say that what it is has not been settled), predefined_type, a value of the class's PredefinedType (null: NOTDEFINED), object_type, which names a user-defined type and makes it USERDEFINED, and description. It is declared to the project in IFC4 and later, and takes properties, classes, documents and a material as any type. change_class gives it another class later, keeping its GlobalId, name, properties and all else; update_type_from_element with type gives it the form of an element that is drawn, its shape or its parts. Until then nothing can be placed by it: create_element refuses such a type without a shape. Refused: a name that another type of the class has, and a class that is no building element's. Answers the ref of the type.

Arguments: `name` (text), `ifc_class` (text | null), `predefined_type` (text | null), `object_type` (text | null), `description` (text | null).

Limits: `text_length` 200 characters.

## move_origin

Move the origin of a type or an element and turn its axes, while everything stays where it stands.

Move the origin of a type (id: its id, GlobalId or ref), or of an element whose shape or parts are its own, to point, and turn its axes so that x points along x_axis and z along z_axis: all [x, y, z] in the coordinates the type or the element has now, point in metres and the axes as directions of any length, each left as it is when null, and at least one given. x_axis is made square to the z axis. Nothing moves in the world: the shape, or the type's parts, are written in the new coordinates with the origin of the type's representation maps at 0, 0, 0, and the placement of each of the type's occurrences takes the difference, a mirrored or scaled one too. An occurrence's parts, openings and what fills them, ports, coverings and what else is placed in it, its own representations (Axis, Box, FootPrint) and its connections to other elements are counted anew with it, and so are the parts of other types that are of the type. An occurrence whose placement is not its own to change, such as one along an alignment, keeps its origin and is drawn from the type's new one, which a note names. Use it to give a drawn thing the origin it is best placed by, such as the middle of its underside, after asking which. Refused, with the reason: doors and windows and their types, whose origin IFC sets at the corner of the opening; types with layers or a profile, and walls, slabs, roofs, stairs and railings, which are drawn along a line of their own; an element whose type has its shape (name the type); a type without a form; a shape of a kind the app cannot give other coordinates; and a plan symbol that would be tilted.

Arguments: `id` (whole number | text), `point` ([x, y] | null), `x_axis` ([x, y] | null), `z_axis` ([x, y] | null).

## set_type_solids

Draw a type's form freely, as one or more outlines on planes of their own, extruded or turned, with cuts and rounded edges.

Draw the form of a type (type: its GlobalId, id or ref) as solids, 1 to 200, each an outline extruded straight or turned about an axis, less what is cut out of it: what the type is from now on, in this order. A new solid has outline, [x, y] corners in metres in its plane, or [x, y, tx, ty] where the side to the next corner is an arc by (tx, ty); holes, a list of such outlines inside it, or null; the plane by point, [x, y, z] in metres in the type's own coordinates, and the directions x_axis and z_axis there, null for the type's own origin and axes; and depth, how far in metres it is extruded along the plane's z axis. So to draw on a face, give a point on it and the direction it faces as z_axis. Instead of depth a solid takes axis, two points [x, y] in metres in the same plane, and is turned about the line through them by angle, 0.1 to 360 degrees counterclockwise seen from the second point toward the first, null for all the way round; the outline may touch that line but not cross it. cuts is a list of what is cut out of the solid, up to 50, each drawn as a solid is, with outline, holes, a plane in the type's own coordinates and depth, or axis and angle: a pocket goes as deep as its depth, so to cut into a face, give a point on it and the direction into the solid as z_axis. cuts given takes the place of all cuts the solid has, null leaves them, and [] takes them away. edges (catalogue 1.129.0) rounds or bevels the edges between the sides of an extruded solid and its ends, and is a list of {at: end, where the extrusion ends, start, the outline's own plane, or both, null for end; radius in metres, or bevel, how far in a cut at 45 degrees goes, one of the two; sides, numbers of the outline's sides from 0, the first corner to the second, or null for all; holes true for the edges round the holes too}; what they take is added to the cuts, and is told and changed as cuts from then on. A solid the type has now stays by keep, its number from 0 in the order they are drawn, as it is when keep is given alone, or with the fields given changed and the null ones as they are; it keeps its colour. A solid that no keep names goes. Every element drawn by the type follows, and one with a form of its own keeps it, which a note says. A type that create_type made without a form gets one so, and its elements that have none get it too. Everything is refused before anything is written. Refused, with the reason: a type drawn by layers or a profile (edit_type), a door or window type (edit_fill_type, or fill_to_parts and then the types of its parts), a type made of parts (draw the types of its parts), an outline that crosses itself, holes outside it or that touch, a cut that takes nothing out of its solid or leaves nothing of it, a change of a solid that is not drawn by outlines of lines and arcs, or that is cut by a plane, which can only stay or go, and new solids beside items that are no solids, such as a mesh.

Arguments: `type` (whole number | text), `solids` (list of object).

Limits: `max_type_solids` 200, `max_type_cuts` 50, `max_outline` 500, `max_section_holes` 20, `max_depth` 200 m.

## create_run

A whole run of pipe, duct or cable along points, with its bends and connected ports.

Lay a whole run of pipe, duct, cable carrier or cable along points in one step: a segment on each straight stretch, a round bend at each point where the run turns, and ports connected all the way. path is the run's centre line, two to path_max_points points [x, y] or [x, y, z] in metres in the storey's plane and above the storey (z 0 when left out); it must not end where it begins. ifc_class is IfcPipeSegment, IfcDuctSegment, IfcCableCarrierSegment or IfcCableSegment (IfcFlowSegment in IFC2X3), and the bends become IfcPipeFitting, IfcDuctFitting, IfcCableCarrierFitting or IfcCableFitting with predefined_type BEND (or the class's nearest). shape is the section: profile circle or circle_hollow with radius (the outer one), rectangle or rectangle_hollow with x, across, and y, up, or type for the profile of the segment type; wall is a hollow section's thickness, and section its designation. bend is the bends' radius in metres to the centre line, at least half the section's width in the bend (null: 1.5 times that width). Where a point turns the run by less than min_bend_angle degrees the two segments meet there and are connected to each other, so a point in a line divides the run. A bend turns at most 150 degrees and needs its room: between two bends at least 0.01 m stays straight, and where it does not fit the step is refused and says which points, how much is missing and which radius would fit. type is a segment type and bend_type a fitting type without a shape of its own, both null for none. name is given to the segments and the bends alike. flow is along (in at the start, out at the end), against, both or null (not told), and system_type the ports' SystemType, such as DOMESTICCOLDWATER or VENTILATION (IFC4 and later). from_port and to_port are open ports of other elements (a ref, GlobalId or id, null for none) that the run's beginning and end are connected to: the path begins or ends where the port lies, and a flow or system_type left null is taken from them. The section is carried round the bends without twisting, so a rectangular duct that turns both in height and sideways may come to lie on its side, which a note tells. The answer has a ref for each segment, in order along the run, then one for each bend in the same order, and last one for the port at the run's beginning and one for that at its end, so that a later step of the same change set can branch off from a segment (create_fitting) or connect something to an end (connect_ports). An outer port without from_port or to_port is left open. Each part can be changed by itself afterwards, and what is connected follows as it does for other segments.

Arguments: `storey` (text | null), `ifc_class` (text), `path` (list of [x, y]), `shape` (object), `bend` (number | null), `type` (whole number | text | null), `bend_type` (whole number | text | null), `predefined_type` (text | null), `object_type` (text | null), `name` (text | null), `flow` (text | null), `system_type` (text | null), `from_port` (whole number | text | null), `to_port` (whole number | text | null).

Limits: `min_bend_angle` 0.5°, `path_max_points` 100, `max_depth` 200 m, `text_length` 200 characters.

## manage_changeset

The change set itself. List the open change set's steps, remove the last one, or clear it.

Arguments: `action` (text).
