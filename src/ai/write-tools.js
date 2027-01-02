// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The write tools of "Ändra med AI": the AI proposes, the person decides. A call never touches the model; it is checked and put into
 * an open change set (a list of operations, JSON) that the person previews and approves in the model view, where it becomes the recipe
 * step ifc_changeset (python/dataspatium.py applies it with IfcOpenShell, checks the schema and reports). Lengths are metres. A created
 * wall, slab, roof or opening gets a ref (new-1, new-2, …) so that later calls can name it before the file has given it an id; the wheel
 * gives the same refs in the same order. Deleting needs confirm: true from the AI and is confirmed again by the person before approval.
 * create_roof covers an outline (or the storey's walls' rectangle) with a gable, hip, shed, flat, gambrel or mansard roof of roof slabs.
 * create_spaces makes the rooms the walls enclose into spaces (decision B-57.1) with names from the room programme, from the topology
 * the wheel computes at that step; it gets one ref per listed room (op.refs), and none when every room is made.
 * set_site places the model on earth (the site's WGS 84 position and, with an EPSG code, the map conversion); it is a change, not a
 * create, so it gets no ref. define_type makes a wall, slab or roof type with its material layers and a ref, which create_wall,
 * create_slab and create_roof take as type: the element gets the type, its thickness from the layers and the layers laid on it, and the
 * wheel joins the walls whose axes meet and writes the base quantities when it applies the change set (recommendations 3, 5 and 6 of
 * the native IFC study). Publishing is never a tool. The schemas are flat where they can be, with every field required (null for
 * "not given"). create_wall and create_slab take load_bearing, and they and create_roof take status, never guessed; the wheel writes
 * them in the common set and sets IsExternal itself from the topology. set_properties refuses a number with its unit in the value and
 * advises the guidance's naming for a set of the model's own, and the wheel checks IFC's own sets against the schema's templates;
 * assign takes the material's category (recommendation 13 of the native IFC study, 4, 8 and 9 of the Praxi study).
 * Since recommendations 2 and 3 of the Praxi study a storey takes a description and a long name, a listed room a number
 * (its Name, with the name as its long name) and a room type, and set_site a vertical datum and the compound codes of SWEREF 99 with
 * RH 2000; each lands on the operation only when given, so older change sets keep their form (dataspatium-tools/1, additive).
 * edit_element changes an existing wall, slab, opening with its door or window, or roof in place and keeps its
 * GlobalId (recommendation 7 of the Praxi study, 17 of the native IFC study); its step holds only the fields given, and the wheel reads
 * the rest from the element. transform_elements moves a door or window with its opening and never a site, building or storey; a wall
 * either moves is joined anew and the spaces along it are fitted to the rooms or noted by the wheel (fit_spaces).
 * Since recommendations 4 and 11 of the study, create_element makes the building elements that have no tool of their
 * own (columns, beams, members, footings, piles, coverings, railings, chimneys, shading devices, sanitary terminals, furniture and
 * straight stairs, and straight ramps since catalogue 1.9.0) of the most specific IFC class, with a ref; define_type also makes covering, column, beam, footing, railing, door
 * and window types, and create_opening takes a door or window type, whose size and geometry the filling gets.
 * Since recommendation 8 of the study of the IFC and BCF guidelines, set_responsible_party names the organisation that answers for
 * the model with its role (IfcRoleEnum), a change without a ref; the model's own form (ui/bearbeta/party) builds the same operation
 * with partyOp, and only there may it carry a contact person's name.
 * A glass façade is create_element's IfcCurtainWall: `curtain` gives its axis like a wall's and its grid of bays and rows, and the
 * wheel makes its mullions, transoms and panels as its parts; define_type's curtain_wall type gives their materials and sizes. The
 * op carries `curtain` and `part_names` (the parts' words in the person's language) only for a curtain wall (additive).
 * Since catalogue 1.26.0 (core 1.30.0) change_class gives elements another class of IfcElement in place (their GlobalIds and STEP
 * ids kept), define_pset_template defines a property set of the project's own in its project library, which set_properties then
 * checks against, and set_attributes sets Name, Description, LongName, ObjectType and Tag per object (items, each its id).
 * Since catalogue 1.27.0 (core 1.31.0) create_assembly groups elements of one storey into an IfcElementAssembly with a ref,
 * remove_assembly dissolves assemblies, array_elements repeats elements along a line as ordinary copies (a ref per copy, as
 * copy_elements; with assembly the elements become its parts first), and create_opening's depth cuts a recess (IfcOpeningElement
 * RECESS) from the wall's left or right face, holding no door or window.
 * Since catalogue 1.28.0 (core 1.32.0) create_coverings gives spaces a flooring or a ceiling and walls a cladding on their outer face
 * (IfcCovering), a ref per space or wall given, and delete_elements takes a space's or an element's coverings with it.
 * Since catalogue 1.29.0 (core 1.33.0) create_slab_opening cuts an opening or a recess in a slab or a roof's slab, define_type_from_element
 * makes a type of an element that has none, and create_separation_line draws a room separation line (IfcVirtualElement), each with a
 * ref; copy_elements turns its copies by angle about a point, and create_coverings clads a wall between two levels (base, top) and
 * lays INSULATION or MEMBRANE on a slab's top or underside (side top or bottom).
 * Since catalogue 1.30.0 (core 1.34.0) create_terrain makes the site's ground (IfcGeographicElement TERRAIN) from a grid of heights
 * or from points and triangles, cut_terrain takes the ground away under an outline or lays it flat there, create_building adds a
 * building of its own on the site (IfcBuilding), create_existing_building a building that stands already as a volume with its
 * status (IfcBuildingElementProxy), and create_property_line the plot's boundary or a setback line (IfcAnnotation, decision B-146),
 * each with a ref but cut_terrain; create_storeys_and_grid's building names the building the storeys go into, and a storey may be
 * named building/storey or by its GlobalId.
 * Since catalogue 1.31.0 (core 1.35.0) cut_terrain shapes the ground round a level with a slope or a band (margin), within an outline
 * and keeping the ground inside others (keep); create_existing_building takes a gable or hip roof or a closed mesh instead of its
 * outline and heights, and may name a building of the model or the change set to go into; and copy_building copies a building with
 * its storeys and all in them to another place, turned or mirrored, with a ref. The new fields are on a step only when given, so that
 * older change sets keep their form.
 * Since catalogue 1.32.0 (core 1.36.0) the fixes for what another program wrote: remove_psets takes property sets of given names off
 * the objects named, or off every object (never a standard Pset_ or Qto_ set at once), tidy_owner_history merges alike owner
 * histories, applications and people and with anonymise makes the people the neutral user, and tidy_relations takes a part out of a
 * spatial container of its own; each needs confirm: true like delete_elements and purge_unused, and remove_psets counts as a deletion.
 * set_material takes rename and description, so that a specification written into a material's name moves into its description.
 * Since catalogue 1.33.0 (core 1.37.0) the drawings as IFC holds them: create_drawing stores a plan, section or elevation with its
 * camera, view volume, scale, labels and sheet, with a ref; update_drawing changes one in place and remove_drawing removes one (confirm
 * true, a deletion); set_material_style gives a material its outline, hatching and fill where a drawing cuts it. A drawing's
 * members and its labels' elements name elements by id, GlobalId or ref, as ids do (rebase, withGuids).
 * Since catalogue 1.34.0 (core 1.38.0) a stair is found from its rise (stair.rise, max_riser and end, risers, riser_height and
 * tread_length null), a railing with path null follows a stair it is part_of (sides, inset), create_slab takes a slope and
 * create_roof a direction, and follows an outline that is not a rectangle (every shape since 1.72.0).
 * Since catalogue 1.35.0 (core 1.39.0) renovation: set_status marks elements NEW, EXISTING, DEMOLISH … in their own common set,
 * create_phase makes a phase of the work with a ref, assign_phase gives it elements (or takes them out), and remove_phase removes
 * one (confirm true, a deletion); a phase is named by its ref, GlobalId, id or name (phase, sequence_after: rebase, withGuids).
 * Since catalogue 1.36.0 (core 1.43.0) edit_type changes a layered type in place, as Bonsai does: its name, PredefinedType or layers
 * (define_type's form), only what is given on the step; the core fits the elements of the type to the layers' new thickness.
 * Since catalogue 1.44.0 (core 1.51.0) set_entity_attributes sets explicit attributes of any instance in place, each value in the
 * JSON form of a STEP value (STEP-kod's editor, F612 a); the core refuses a step that breaks a rule of the file's schema.
 * Since catalogue 1.45.0 (core 1.52.0, Struktur's Ny …, PLAN 27 c) create_group makes a group, system, zone, distribution system or
 * circuit or built system with a ref, with or without members, in a parent group and serving a spatial element; create_port puts a
 * port with a ref on a distribution element, connect_ports connects two ports (or takes their connection away), add_to_assembly makes
 * existing elements parts of a whole, create_slab takes part_of, and create_element makes plates, building element parts and
 * mechanical fasteners. Each is checked here as far as the change set shows it; the schema's rules are the core's.
 * Since catalogue 1.46.0 (core 1.54.0, B-201) normalize_georeference moves the site's turn and offset into the map conversion; crs,
 * eastings and northings only for a model without one, which the core checks.
 * Since catalogue 1.47.0 (core 1.56.0) delete_elements says with contents what becomes of what the deleted holds; the core refuses a
 * deletion that would leave it without a container.
 * Since catalogue 1.48.0 (core 1.57.0) a wall leans or is curved, a roof has a pitch per side, a slab falls to drains and lies at a
 * height of its own, a beam follows a path, and edit_element changes a stair, a terrain, a slab's openings and a roof's outline
 * (ai/write-forms); sixteen operations repair what another program wrote, move groups and spatial elements, nest components, keep
 * an asset's facts and join and clip walls (ai/write-repairs). A field an operation does not have is refused, as the core refuses it.
 * Since catalogue 1.49.0 (core 1.58.0) the work's schedule, the costs, the units, the contexts, true north and who answers for what
 * have operations of their own (ai/write-planning), and create_element makes any class of IfcElement, also without a shape.
 * Since catalogue 1.50.0 (core 1.59.0) create_elements makes many elements in one step, each item checked as a call of its operation,
 * create_geographic_element makes roads, water and trees and edit_curtain_wall changes a façade's grid (ai/write-many); cost items are
 * changed and removed and the schedule has work calendars (ai/write-planning); edit_element changes columns, beams and plates, a
 * wall's foot and a slab's falls, and makes a curved wall straight; an empty text clears where the catalogue says so.
 * Since catalogue 1.51.0 (core 1.60.0) an opening moves to another wall, doors flip, coverings follow their rooms and an element's parts
 * have materials and names of their own (ai/write-parts).
 * Since catalogue 1.52.0 a stair is also a spiral or winds through its turn, elements lie on presentation layers and faces have colours
 * of their own (ai/write-turns).
 * Since catalogue 1.53.0 pipes, ducts and cables run along paths with bends and ports, are cut and get fittings; elements come from other
 * files, spaces are drawn, walls are framed and reinforcing bars bent (ai/write-runs), and alignments are made and followed (ai/write-lines).
 * Since catalogue 1.54.0 (core 1.63.0) the structure as it is analysed, with its loads, the resources of the work and the project's
 * objectives have operations of their own (ai/write-analysis).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/write-tools', ['ai/model-ops', 'ai/ref-paths', 'ai/write-forms', 'ai/write-repairs', 'ai/write-planning', 'ai/many-steps', 'ai/write-many', 'ai/write-parts', 'ai/write-turns', 'ai/write-runs', 'ai/write-lines', 'ai/write-analysis', 'ai/step-names', 'data/arc-outline', 'ai/person-only'], (_catalogue, refPaths, writeForms, writeRepairs, writePlanning, many, writeMany, writeParts, writeTurns, writeRuns, writeLines, writeAnalysis, stepNames, arcs, personOnly) => {
    const t = (k, p) => D.t(k, p);
    /** ifc-model-ops's catalogue (tools/model_ops.py writes it): the tools, the limits and the value lists come from there. */
    const CATALOGUE = D.require('ai/model-ops');
    const { LIMITS, ENUMS } = CATALOGUE;
    const MAX_OPS = LIMITS.max_steps;
    const MAX_IDS = LIMITS.max_ids;
    /** set_classification's parents, the classes above the class (catalogue 1.3.0, core 1.7.0). */
    const MAX_PARENTS = LIMITS.max_parents;
    const TEXT = LIMITS.text_length;
    const CREATES = ['create_wall', 'create_slab', 'create_roof', 'create_dormer', 'create_opening', 'fill_wall_opening', 'create_spaces', 'split_space', 'define_type', 'create_element', 'append_type', 'copy_elements', 'lift_type', 'split_wall', 'split_slab', 'create_footings', 'create_assembly', 'array_elements', 'array_along', 'create_coverings', 'create_slab_opening', 'define_type_from_element', 'create_type', 'create_separation_line', 'create_terrain', 'create_building', 'create_existing_building', 'create_property_line', 'copy_building', 'create_drawing', 'create_phase', 'create_site', 'create_grid', 'create_dimension', 'create_line', 'create_annotation', 'create_surface_feature', 'create_pavement', 'create_surface_layer', 'split_along', 'create_spatial', 'create_group', 'create_port', 'create_geographic_element', 'create_elements', ...writePlanning.CREATES, ...writeRuns.CREATES, ...writeLines.CREATES, ...writeAnalysis.CREATES, 'add_classification'];
    const ROOF_SHAPES = ENUMS.roof_shapes;
    /**
     * create_coverings' predefined types: FLOORING and CEILING cover spaces, CLADDING covers walls (catalogue 1.28.0), and INSULATION
     * and MEMBRANE cover slabs (SLAB_COVERINGS, catalogue 1.29.0).
     */
    const COVERING_KINDS = ['FLOORING', 'CEILING', 'CLADDING', 'INSULATION', 'MEMBRANE'];
    const SLAB_COVERINGS = ['INSULATION', 'MEMBRANE'];
    /** The steps whose refs name walls (create_coverings' and define_type_from_element's checks of a ref). */
    const WALL_STEPS = ['create_wall', 'split_wall'];
    /** The steps whose refs name types, from which define_type_from_element makes none. */
    const TYPE_STEPS = ['define_type', 'append_type', 'lift_type', 'define_type_from_element', 'create_type'];
    const GROUP_KINDS = ENUMS.group_kinds;
    const MAX_ROOMS = LIMITS.max_rooms;
    /** The kinds of define_type: with material layers, and without (a material at most; doors and windows with their geometry). */
    const LAYERED_KINDS = ['wall', 'slab', 'roof', 'covering'];
    const PROFILED_KINDS = ['column', 'beam', 'footing', ...Object.values(writeRuns.KINDS)];
    const TYPE_KINDS = ENUMS.type_kinds;
    /** The type class of each kind (IFC4 and later); slab and roof types are both IfcSlabType, so their names must differ. */
    const TYPE_CLASS = { wall: 'IfcWallType', slab: 'IfcSlabType', roof: 'IfcSlabType', covering: 'IfcCoveringType', column: 'IfcColumnType', beam: 'IfcBeamType', footing: 'IfcFootingType', railing: 'IfcRailingType', door: 'IfcDoorType', window: 'IfcWindowType', curtain_wall: 'IfcCurtainWallType', ...Object.fromEntries(Object.entries(writeRuns.KINDS).map(([cls, kind]) => [kind, cls + 'Type'])) };
    /** The door OperationTypes and window PartitioningTypes whose geometry IfcOpenShell draws; the first is the default. */
    const DOOR_OPERATIONS = ENUMS.door_operations;
    const WINDOW_PARTITIONS = ENUMS.window_partitions;
    /** The classes create_element makes (IfcFurniture is IfcFurnishingElement in IFC2X3), and the define_type kind of those that have one. */
    const ELEMENT_CLASSES = ENUMS.element_classes;
    const CLASS_KIND = { IfcColumn: 'column', IfcBeam: 'beam', IfcFooting: 'footing', IfcCovering: 'covering', IfcRailing: 'railing', IfcCurtainWall: 'curtain_wall', ...writeRuns.KINDS };
    const MAX_RISERS = LIMITS.max_risers;
    const MAX_RAMP_LENGTH = LIMITS.max_ramp_length;
    const MAX_RAILING_HEIGHT = LIMITS.max_railing_height;
    /** A curtain wall's members' width and depth and its panels' thickness in metres without a type, as python/ CURTAIN_SIZES. */
    const CURTAIN_SIZES = { member_width: 0.05, member_depth: 0.15, panel_thickness: 0.03 };
    /** The most a bay is wide or a row high without a count or a spacing, and the most bays, rows and panels (python/ the same). */
    const CURTAIN_SPACING = 1.5;
    const MAX_BAYS = LIMITS.curtain_max_bays;
    const MAX_ROWS = LIMITS.curtain_max_rows;
    const MAX_PANELS = LIMITS.curtain_max_panels;
    const MAX_OUTLINE = LIMITS.max_outline;
    const MAX_LAYERS = LIMITS.max_layers;
    /** IfcMaterial.Category as IfcOpenShell recommends it, and the roles of IfcMaterialLayer.Category (the wheel spells them per schema). */
    const MATERIAL_CATEGORIES = ENUMS.material_categories;
    /** set_material's density: kg/m³ above zero and at most this (the catalogue's maximum, above the densest metal). */
    const MAX_DENSITY = 30000;
    /** The fields of set_material's resource, the entry of a library a material stands for. */
    const RESOURCE_KEYS = ['library', 'version', 'date', 'library_uri', 'code', 'name', 'uri'];
    const LAYER_ROLES = ENUMS.layer_roles;
    /** Pset_*Common.Status: the schema's values for an element's life (the wheel checks them against the template). */
    const STATUSES = ENUMS.statuses;
    /** IfcRoleEnum as IFC4 and IFC4X3 spell it, the disciplines that design first (the wheel spells COMMISSIONINGENGINEER as IFC2X3 does there). */
    const ROLES = ENUMS.roles;
    /** Units a value might carry after its number ("40 dB"), in lower case without spaces, as python/dataspatium.py `_CS_UNITS`. */
    const UNITS = new Set(ENUMS.value_units);
    /** A set of the model's own as the guidance names it: country, origin and project, then the set's name (SE-ACME-42_Acoustics). */
    const OWN_SET = /^[A-Z]{2}-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)?(?:_[A-Za-z0-9]+)?$/;
    const PASCAL = /^[A-Z][A-Za-z0-9]*$/;
    /**
     * What the app takes beside the core's fields and never sends to it: the hole of a door or a window deleted (B-456). The core deletes
     * what is named and leaves the opening, so the app names the opening too (data/open-holes) unless the call says keep.
     */
    const OPENING = ' In this app the opening that a deleted door or window alone filled is deleted with it, on every way in, and the answer names it in openings_deleted; opening keep leaves the hole in the wall, delete or null takes it. An opening that belongs to no deleted door or window is never touched.';
    /** The tools as the providers see them: the catalogue's, and the app's own field on delete_elements. */
    const TOOLS = CATALOGUE.TOOLS.map((tool) => (tool.name !== 'delete_elements' ? tool : Object.assign({}, tool, { description: tool.description + OPENING,
      parameters: Object.assign({}, tool.parameters, { properties: Object.assign({}, tool.parameters.properties, { opening: { type: ['string', 'null'] } }) }) })));
    /** Those an AI gets: approving and signing are the person's (ai/person-only). */
    const AI_TOOLS = personOnly.without(TOOLS);
    const has = (name) => TOOLS.some((tool) => tool.name === name);

    /**
     * A change set's own id, 32 random hex digits, from which the wheel derives the GlobalIds its steps make (ifc-model-ops's
     * derived_global_id, Dataregium's ADR 0036), so that the preview and the approval give an element the same GlobalId.
     */
    const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    /** An empty change set for one model, with its own id. @param {string} datasetId */
    const create = (datasetId) => ({ datasetId, ops: [], refs: 0, id: newId() });

    /**
     * A change set as it was kept in a draft (data/model-drafts), with the id its steps' GlobalIds come from; null when this version of
     * the app cannot read its steps. @param {string} datasetId @param {{id: string, ops: any[], refs: number}} kept
     */
    function restore(datasetId, kept) {
      try {
        if (!/^[0-9a-f]{32}$/.test(kept.id) || !kept.ops.length || kept.ops.length > MAX_OPS || !kept.ops.every((op) => has(op.tool) && op.tool !== 'manage_changeset' && describe(op))) return null;
        return { datasetId, ops: kept.ops.slice(), refs: Math.max(0, Math.floor(Number(kept.refs)) || 0), id: kept.id };
      } catch (_err) { return null; }
    }

    const finite = (v) => typeof v === 'number' && Number.isFinite(v);
    /** A value given: a text of spaces only counts as none, as the wheel reads it. */
    const given = (v) => v !== null && v !== undefined && v !== '' && !(typeof v === 'string' && !v.trim());
    /** A ref of this change set: new-1, new-2 … (never new-01, which the wheel would not find). */
    const REF = /^new-[1-9]\d*$/;
    /** The arguments that name an element or a type, and so may name it by a ref. */
    const REF_KEYS = ['id', 'ids', 'like', 'before', 'boundary', 'type', 'wall_id', 'roof_id', 'slab_id', 'part_of', 'host', 'assembly', 'to', 'building', 'members', 'phase', 'sequence_after', 'site', 'container', 'grid', 'parent',
      // catalogue 1.45.0: add_to_assembly's whole, create_group's spatial and origin_port, create_port's element, connect_ports' ports and realizing element
      'whole', 'spatial', 'origin_port', 'element', 'port', 'other', 'realizing_element',
      // catalogue 1.48.0: merge_storeys' into, edit_storey's storey (and a create step's, a storey create_spatial made) and clip_elements' by
      'into', 'storey', 'by',
      // catalogue 1.49.0: a task's or a cost item's schedule, link_tasks' from, create_task's after, set_task_time's task, assign_cost's item and a work plan
      'schedule', 'from', 'after', 'task', 'item', 'plan',
      // catalogue 1.50.0: assign_work_calendar's and edit_work_calendar's calendar
      'calendar',
      // catalogue 1.51.0: create_element's nested_in, and create_slab_opening's stair (create_element's stair is its measures)
      'nested_in', 'stair',
      // catalogue 1.53.0: create_fitting's
      'segments', ...writeLines.NAMING,
      // catalogue 1.123.0: create_run's
      'bend_type', 'from_port', 'to_port',
      // catalogue 1.77.0: set_run_fall's
      'outlet',
      // catalogue 1.54.0: a member's or a load's model, on and group, and a resource's and an objective's; a combination's groups are rows
      ...writeAnalysis.NAMING, 'tasks',
      // catalogue 1.112.0: create_project_order's
      'requests'];
    /**
     * A tool's arguments made elsewhere (Python's dm_changeset), whose refs count from their own first step, for a change set that
     * has made `offset` refs already: new-1 becomes new-(1 + offset) in the arguments that name elements, and nothing else changes.
     * @param {any} args @param {number} offset @returns {any}
     */
    function rebase(args, offset) {
      if (!args || typeof args !== 'object' || Array.isArray(args) || !(offset > 0)) return args;
      const shift = (v) => (typeof v === 'string' && REF.test(v) ? `new-${Number(v.slice(4)) + offset}` : v);
      return shiftRefs(refPaths.shift(Object.assign({}, args), offset), shift);
    }
    /** What a step says in words of the person's own, where a text like new-3 is no ref. */
    const WORDS = ['name', 'description', 'long_description', 'procedures', 'text', 'note', 'value', 'ref', 'refs', 'app'];
    /** Every ref in a step, at any depth, through f; the person's own words and the step's own refs stay. @param {any} v @param {(ref: string) => string} f @returns {any} */
    const throughRefs = (v, f) => (typeof v === 'string' ? (REF.test(v) ? f(v) : v) : Array.isArray(v) ? v.map((x) => throughRefs(x, f))
      : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, WORDS.includes(k) ? x : throughRefs(x, f)])) : v);
    const refsOf = (op) => (op.refs && op.refs.length ? op.refs : op.ref ? [op.ref] : []);
    /**
     * The steps without one of them: those that build on what it makes go with it, and the refs of the steps after are counted anew,
     * as the core counts them. @param {any[]} ops @param {number} at the step's place, from 0
     * @returns {{ops: any[], gone: number[], moved: (ref: string) => string}} gone: the places of those that go, in order
     */
    function without(ops, at) {
      const gone = new Set([at]); const lost = new Set(refsOf(ops[at])); const renamed = new Map(); let n = 0;
      for (let i = at + 1; i < ops.length; i++) {
        let leans = false; throughRefs(ops[i], (ref) => { if (lost.has(ref)) leans = true; return ref; });
        if (leans) { gone.add(i); refsOf(ops[i]).forEach((ref) => lost.add(ref)); }
      }
      const moved = (ref) => renamed.get(ref) || ref; const kept = [];
      ops.forEach((op, i) => {
        if (gone.has(i)) return;
        for (const ref of refsOf(op)) renamed.set(ref, `new-${++n}`);
        const out = throughRefs(op, moved);
        if (op.ref) out.ref = moved(op.ref);
        if (op.refs) out.refs = op.refs.map(moved);
        kept.push(out);
      });
      return { ops: kept, gone: [...gone], moved };
    }
    /** The refs of a tool's arguments, but not its paths, each through shift; `out` is the caller's own copy. @param {any} out @param {(v: any) => any} shift */
    function shiftRefs(out, shift) {
      // create_elements' fields are those of its operation, so each item is read as a call of it.
      if (typeof out.operation === 'string' && Array.isArray(out.items)) {
        const own = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? shiftRefs(Object.assign({}, x), shift) : x);
        return Object.assign(out, { items: out.items.map(own) }, 'common' in out ? { common: own(out.common) } : {});
      }
      if (Array.isArray(out.panels)) out.panels = out.panels.map((d) => (d && typeof d === 'object' && 'type' in d ? Object.assign({}, d, { type: shift(d.type) }) : d));  // edit_curtain_wall's
      for (const key of REF_KEYS) if (key in out) out[key] = Array.isArray(out[key]) ? out[key].map(shift) : shift(out[key]);
      if (out.shape && out.shape.alignment) out.shape = Object.assign({}, out.shape, { alignment: Object.assign({}, out.shape.alignment, { id: shift(out.shape.alignment.id) }) });  // create_element's
      if (Array.isArray(out.lines)) out.lines = out.lines.map((d) => (d && typeof d === 'object' && 'alignment' in d ? Object.assign({}, d, { alignment: shift(d.alignment) }) : d));  // mark_junction's
      if (Array.isArray(out.groups)) out.groups = out.groups.map((d) => (d && typeof d === 'object' && 'id' in d ? Object.assign({}, d, { id: shift(d.id) }) : d));  // a load combination's
      if (Array.isArray(out.designations)) out.designations = out.designations.map((d) => (d && typeof d === 'object' ? Object.assign({}, d, { id: shift(d.id) }) : d));  // set_reference_designation's
      if (Array.isArray(out.items)) out.items = out.items.map((d) => (d && typeof d === 'object' ? Object.assign({}, d, { id: shift(d.id) }) : d));  // set_attributes's
      if (Array.isArray(out.pairs)) out.pairs = out.pairs.map((d) => (d && typeof d === 'object' ? Object.assign({}, d, { id: shift(d.id) }) : d));  // adopt_guids's
      if (Array.isArray(out.labels)) out.labels = out.labels.map((d) => (d && typeof d === 'object' && 'element' in d ? Object.assign({}, d, { element: shift(d.element) }) : d));  // a drawing's
      if (Array.isArray(out.axes)) out.axes = out.axes.map((d) => (d && typeof d === 'object' && 'grid' in d ? Object.assign({}, d, { grid: shift(d.grid) }) : d));  // and its axes' grids
      if (out.attributes && typeof out.attributes === 'object' && !Array.isArray(out.attributes)) out.attributes = mapRefs(out.attributes, shift);  // set_entity_attributes's {ref}
      return out;
    }
    /**
     * Every {ref} in set_entity_attributes' values (catalogue 1.44.0), at any depth, through f; nothing else changes.
     * @param {any} v @param {(x: any) => any} f @returns {any}
     */
    function mapRefs(v, f) {
      if (Array.isArray(v)) return v.map((x) => mapRefs(x, f));
      if (!v || typeof v !== 'object') return v;
      if ('ref' in v && Object.keys(v).length === 1) return { ref: f(v.ref) };
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapRefs(x, f)]));
    }
    const err = (message) => ({ error: message });
    function number(args, key, options = {}) {
      const v = args[key];
      const unit = options.unit || 'metres';
      if (!given(v)) { if (options.required) throw new Error(`${key} is required (${unit})`); return options.fallback === undefined ? null : options.fallback; }
      if (!finite(v)) throw new Error(`${key} must be a number (${unit})`);
      if (options.positive && v <= 0) throw new Error(`${key} must be greater than zero`);
      return v;
    }
    function point(v, key) {
      if (!Array.isArray(v) || v.length !== 2 || !finite(v[0]) || !finite(v[1])) throw new Error(`${key} must be [x, y] in metres`);
      return [v[0], v[1]];
    }
    function text(args, key, options = {}) {
      const v = args[key];
      if (!given(v)) { if (options.required) throw new Error(`${key} is required`); return null; }
      return String(v).slice(0, TEXT);
    }
    /** set_material's resource checked: null, or every field of RESOURCE_KEYS as a text or null, with library and name given. */
    function resourceOf(v) {
      if (!given(v)) return null;
      if (typeof v !== 'object' || Array.isArray(v)) throw new Error(`resource is an object {${RESOURCE_KEYS.join(', ')}}, or null`);
      const unknown = Object.keys(v).filter((k) => !RESOURCE_KEYS.includes(k));
      if (unknown.length) throw new Error(`resource has no field ${unknown.join(', ')}; its fields are ${RESOURCE_KEYS.join(', ')}`);
      const out = {};
      for (const k of RESOURCE_KEYS) out[k] = text(v, k);
      if (!out.library || !out.name) throw new Error("a resource needs the library's name (library) and its own name (name)");
      if (out.date && !/^\d{4}-\d{2}-\d{2}$/.test(out.date)) throw new Error('resource.date is a date, YYYY-MM-DD');
      return out;
    }
    /**
     * set_classification's parents checked as the core checks them: null, or a list from the top of the system down of {code, name,
     * uri}, each with a code or a name, none repeating another or the class itself. @returns {Array<{code: ?string, name: ?string, uri: ?string}>|null}
     */
    function parentsOf(v, code, name) {
      if (!given(v)) return null;
      if (!Array.isArray(v)) throw new Error('parents is a list of {code, name, uri}, from the top of the system down, or null');
      if (v.length > MAX_PARENTS) throw new Error(`at most ${MAX_PARENTS} parents`);
      if (!v.length) return null;
      const out = v.map((p, i) => {
        if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).some((k) => !['code', 'name', 'uri'].includes(k))) throw new Error(`parent ${i + 1} is an object {code, name, uri}`);
        const x = { code: text(p, 'code'), name: text(p, 'name'), uri: text(p, 'uri') };
        if (!x.code && !x.name) throw new Error(`parent ${i + 1} needs a code or a name`);
        return x;
      });
      const marks = out.map((x) => (x.code ? 'c:' + x.code : 'n:' + x.name));
      if (new Set(marks).size !== marks.length || marks.includes(code ? 'c:' + code : 'n:' + name)) throw new Error('each parent is another class: none may repeat another or the class itself');
      return out;
    }
    /**
     * set_classification's and remove_classification's targets (catalogue 1.4.0, core 1.8.0): ids, the names of the model's materials
     * (materials), the names of its profiles (profiles, catalogue 1.18.0, core 1.22.0) or a mix, each only when given. The core finds
     * the materials and profiles by name and refuses one the model lacks.
     */
    function targetsOf(cs, a) {
      const out = {};
      if (given(a.ids)) out.ids = idList(cs, a.ids);
      if (given(a.materials)) {
        if (!Array.isArray(a.materials) || !a.materials.length || a.materials.some((m) => typeof m !== 'string' || !m.trim())) throw new Error("materials must be a list of the names of the model's materials, or null");
        if (a.materials.length > MAX_IDS) throw new Error(`at most ${MAX_IDS} materials in one step`);
        out.materials = [...new Set(a.materials.map((m) => m.trim().slice(0, TEXT)))];
      }
      if (given(a.profiles)) {
        if (!Array.isArray(a.profiles) || !a.profiles.length || a.profiles.some((m) => typeof m !== 'string' || !m.trim())) throw new Error("profiles must be a list of the names (ProfileName) of the model's profiles, or null");
        if (a.profiles.length > MAX_IDS) throw new Error(`at most ${MAX_IDS} profiles in one step`);
        out.profiles = [...new Set(a.profiles.map((m) => m.trim().slice(0, TEXT)))];
      }
      if (!out.ids && !out.materials && !out.profiles) throw new Error("give ids (elements, types or the spatial structure), materials (the names of the model's materials), profiles (the names of its profiles) or a mix");
      return out;
    }
    function idList(cs, v) {
      if (!Array.isArray(v) || !v.length) throw new Error('ids must be a list of element ids or refs');
      if (v.length > MAX_IDS) throw new Error(`at most ${MAX_IDS} ids in one step`);
      return v.map((x) => idOrRef(cs, x, 'ids'));
    }
    /** An IFC GlobalId: 22 characters of IFC's base 64 (a proposal to a server names elements so; decision F34 a at Dataregium). */
    const GUID = /^[0-9A-Za-z_$]{22}$/;
    /** An IEC 81346 reference designation without spaces: aspects = - + % # with letters, digits and points, a terminal after : (core 1.25.0). */
    const REFERENCE_DESIGNATION = /^(?:[=+%#-][A-Za-z0-9.]+)+(?::[A-Za-z0-9.]+)?$/;
    function idOrRef(cs, x, key) {
      if (typeof x === 'string' && REF.test(x)) {
        if (Number(x.slice(4)) < 1 || Number(x.slice(4)) > cs.refs) throw new Error(`${x} is not a ref of this change set (${cs.refs ? 'new-1 to new-' + cs.refs : 'none yet'})`);
        return x;
      }
      const n = typeof x === 'string' && /^\d+$/.test(x) ? Number(x) : x;
      if (typeof n === 'string' && GUID.test(n)) return n;
      if (!Number.isInteger(n) || n < 1) throw new Error(`${key} must hold element ids (integers), GlobalIds or refs (new-1, …)`);
      return n;
    }
    /** A corner of an outline that may have arcs (catalogue 1.73.0): [x, y], or [x, y, tx, ty] with a point the arc to the next goes by. @param {any} v @param {string} key */
    function corner(v, key) {
      if (!Array.isArray(v) || (v.length !== 2 && v.length !== 4) || !v.every(finite)) throw new Error(`${key} must be [x, y] in metres, or [x, y, tx, ty] where an arc by [tx, ty] goes to the next corner`);
      return v.slice();
    }
    /** [x, y] corners without a repeat of the first one at the end: the wheel closes an outline on its first point (GEM111). @param {number[][]} pts */
    function corners(pts) {
      const out = pts.slice();
      while (out.length > 1 && out[out.length - 1][0] === out[0][0] && out[out.length - 1][1] === out[0][1]) out.pop();
      return out;
    }
    /** The bounding box [x0, y0, x1, y1] of [x, y] points. @param {number[][]} pts */
    const bounds = (pts) => pts.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
    /** The total of a type's layers in metres. @param {Array<{thickness: number}>} layers */
    const layersThickness = (layers) => Math.round(layers.reduce((s, l) => s + l.thickness, 0) * 1e6) / 1e6;
    /**
     * Whether a step makes a type whose class and layers only the wheel knows and checks: a library's (append_type, lift_type), or
     * one made of an element (define_type_from_element, catalogue 1.29.0). @param {any} def
     */
    const appended = (def) => Boolean(def && (def.tool === 'append_type' || def.tool === 'lift_type' || def.tool === 'define_type_from_element'));
    /**
     * The type a create step names, as {ref, thickness}: the ref of a define_type step of the kind, checked here and with its layers'
     * thickness, or a type's id or GlobalId in the model, which the wheel checks (thickness null); null without a type.
     * @param {{ops: any[], refs: number}} cs @param {any} a @param {string} kind @param {string} tool
     */
    function typeOf(cs, a, kind, tool) {
      if (!given(a.type)) return null;
      const ref = idOrRef(cs, a.type, 'type');
      if (typeof ref !== 'string' || !REF.test(ref)) return { ref, thickness: null };
      const def = stepOf(cs, ref);
      if (appended(def)) return { ref, thickness: null };  // a library's type, checked by the wheel like the model's own
      if (!def || def.tool !== 'define_type') throw new Error(`type ${ref} is not a type; give the ref of a define_type or append_type step, or a type's id`);
      if (def.kind !== kind) throw new Error(`type ${ref} is a ${def.kind} type; ${tool} takes a ${kind} type`);
      return { ref, thickness: layersThickness(def.layers) };
    }
    /** A typed step's thickness: the layers', which a thickness given must match (within half a millimetre). */
    function typedThickness(a, typed) {
      const own = number(a, 'thickness', { positive: true });
      if (own !== null && typed.thickness !== null && Math.abs(own - typed.thickness) > 0.0005) throw new Error(`thickness ${fmt(own)} m differs from the ${fmt(typed.thickness)} m of the layers of type ${typed.ref}; leave thickness null`);
      return typed.thickness !== null ? typed.thickness : own;
    }
    /**
     * The load_bearing (walls and slabs) and status of a create step, checked and put on the op only when given: the wheel writes them
     * in the common set, on the type when every occurrence agrees (python/ `write_marked`). A partition is not load-bearing.
     * @param {any} a @param {any} op @param {boolean} bearing
     */
    function common(a, op, bearing) {
      if (bearing && given(a.load_bearing)) {
        if (typeof a.load_bearing !== 'boolean') throw new Error('load_bearing must be true, false or null (not given)');
        if (a.load_bearing && a.partition === true) throw new Error('partition true makes a non-load-bearing wall; leave partition null for a load-bearing wall');
        op.load_bearing = a.load_bearing;
      }
      if (given(a.status)) {
        const status = String(a.status).trim().toUpperCase();
        if (!STATUSES.includes(status)) throw new Error(`status must be ${STATUSES.join(', ')} or null`);
        op.status = status;
      }
      return op;
    }
    /** [number, unit] of a text that is a number with its unit written after it ("40 dB"); null otherwise. @param {any} v */
    function unitIn(v) {
      if (typeof v !== 'string') return null;
      const m = /^\s*([-+]?\d+(?:[.,]\d+)?(?:[eE][-+]?\d+)?)\s*([^\d\s.,+-].*?)\s*$/.exec(v);
      return m && UNITS.has(m[2].replace(/\s+/g, '').toLowerCase()) ? [m[1], m[2]] : null;
    }
    /** Whether a set is IFC's own (Pset_…, Qto_…), which the wheel checks against the schema's templates. @param {string} pset */
    const standardSet = (pset) => /^(pset|qto)_/i.test(pset);
    /**
     * Advice, not a refusal, for a set of the model's own: the guidance's naming (country-origin-project_Name) and PascalCase property
     * names in plain letters; null when both are kept. @param {{pset: string, properties: object}} op
     */
    function ownSetAdvice(op) {
      if (standardSet(op.pset)) return null;
      const tips = [];
      if (!OWN_SET.test(op.pset)) tips.push(`name a set of your own country-origin-project_Name in letters a-z, digits and hyphens, such as SE-ACME-42_Acoustics, rather than ${op.pset}`);
      const odd = Object.keys(op.properties).filter((n) => !PASCAL.test(n));
      if (odd.length) tips.push(`give its properties PascalCase names without spaces, å, ä or ö, such as SoundReduction, rather than ${odd.join(', ')}`);
      return tips.length ? `advice: ${tips.join('; ')}. Use IFC's own sets (Pset_…) first when one has the property.` : null;
    }
    /**
     * A storey's optional description and long_name on its operation, each only when given, so that older change sets keep their
     * form (recommendation 2 of the Praxi study). @param {any} s the call's storey @param {{name: string, elevation: number}} op
     */
    function storeyTexts(s, op) {
      for (const key of ['description', 'long_name']) { const v = text(s, key); if (v && v.trim()) op[key] = v.trim(); }
      return op;
    }
    /**
     * A listed room's optional number and room_type on its operation, each only when given: with a number the wheel names the space
     * by it, with the name as its long name (recommendation 2 of the Praxi study). @param {any} r the call's room @param {any} room
     */
    function roomExtras(r, room) {
      const number = given(r.number) ? String(r.number).trim().slice(0, LIMITS.room_number_length) : '';
      if (number) room.number = number;
      const type = text(r, 'room_type');
      if (type && type.trim()) room.room_type = type.trim();
      // An outdoor space, such as a courtyard (catalogue 1.48.0); false is what a room is without it.
      if (given(r.external) && typeof r.external !== 'boolean') throw new Error('external must be true, false or null');
      if (r.external === true) room.external = true;
      return room;
    }
    /** The compound EPSG codes of SWEREF 99 with RH 2000 heights: 5845 (TM) to 5857 (the local zones in the order of 3007 to 3018). */
    const RH2000_CODES = ENUMS.rh2000_codes;
    /**
     * set_site's optional vertical_datum on its operation, only when given (recommendation 3 of the Praxi study): the height system of
     * the elevation for a code without heights. A compound code names its own, so RH 2000 with one is dropped and another refused.
     * @param {any} a the call @param {string|null} crs @param {any} op
     */
    function verticalDatum(a, crs, op) {
      const v = text(a, 'vertical_datum');
      const datum = v ? v.trim() : '';
      if (!datum) return op;
      if (!crs) throw new Error('vertical_datum goes with a crs, such as EPSG:3006 with RH 2000');
      const code = Number(String(crs).slice(5));
      if (RH2000_CODES.includes(code)) {
        if (datum.replace(/\s+/g, '').toUpperCase() === 'RH2000') return op;
        throw new Error(`${crs.toUpperCase()} gives its heights in RH 2000 already; leave vertical_datum null, or give the plan code EPSG:${code - 2839} with this vertical_datum`);
      }
      op.vertical_datum = datum.slice(0, LIMITS.vertical_datum_length);
      return op;
    }
    /**
     * create_wall's like (catalogue 1.73.0): the wall the new one is a copy of along its own line, with its type or layers, property sets and
     * measures; only what is given beside it is on the step, since it changes that. @param {any} cs @param {any} a @param {number[]} start @param {number[]} end
     */
    function likeWall(cs, a, start, end) {
      const like = idOrRef(cs, a.like, 'like'); const tool = madeBy(cs, like);
      if (tool && !['create_wall', 'split_wall', 'copy_elements', 'array_elements', 'append_element'].includes(tool)) throw new Error(`like must name a wall, not ${like}, which ${tool} makes`);
      const op = { tool: 'create_wall', storey: text(a, 'storey'), start, end, like };
      for (const key of ['thickness', 'height']) { const v = number(a, key, { positive: true }); if (v !== null) op[key] = v; }
      const base = number(a, 'base'); if (base !== null) { if (Math.abs(base) > 20) throw new Error('base must be at most 20 m above or below the storey'); op.base = base; }
      const name = text(a, 'name'); if (name !== null) op.name = name;
      if (given(a.type)) { const typed = typeOf(cs, a, 'wall', 'create_wall'); if (typed) op.type = typed.ref; }
      const slant = forms.slant(a); if (slant !== null) op.slant = slant;
      const through = forms.through(a, start, end); if (through) op.through = through;
      if (op.slant && op.through) throw new Error('a curved wall stands upright; leave slant or through null');
      if (a.partition === true) op.partition = true;
      return common(a, op, true);
    }
    /** The fields edit_element takes per kind of element besides name (python/ _ChangeSet.EDITS), and the kind a create step makes. */
    const EDITS = { wall: ['start', 'end', 'through', 'thickness', 'height', 'slant', 'base', 'straight', 'uncut', 'type'], slab: ['outline', 'thickness', 'slope', 'falls', 'level', 'top', 'type'], opening: ['offset', 'width', 'height', 'sill', 'outline', 'depth', 'diameter'],
      roof: ['outline', 'pitch', 'lower_pitch', 'break', 'pitches', 'overhang', 'base'], stair: ['start', 'end', 'width', 'base', 'stair'], terrain: ['heights'],
      shape: ['shape', 'outline', 'start', 'end', 'base'], handrail: ['railing'], stair_railing: ['railing'] };
    const EDIT_OF = { create_wall: 'wall', create_slab: 'slab', create_opening: 'opening', fill_wall_opening: 'opening', create_slab_opening: 'opening', create_roof: 'roof', create_terrain: 'terrain', create_footings: 'shape' };
    /** The kind of element a create step makes, for edit_element; undefined for one that takes only name. @param {any} made */
    const editOf = (made) => (made.tool === 'create_element' ? (made.ifc_class === 'IfcStair' ? 'stair' : made.shape && !made.shape.path ? 'shape' : made.railing && made.railing.wall ? 'handrail' : made.railing && !made.railing.path ? 'stair_railing' : undefined) : EDIT_OF[made.tool]);
    const EDIT_KINDS = 'a wall takes start, end, through (a point the arc goes by; a straight one is bent), thickness, height, slant (a straight one), straight (true, a curved one), uncut (true, one that a roof cuts), base and type; a slab outline, thickness, one of slope, falls and level (true), top and type; an opening, door or window offset, width, height and sill, a recess depth too, a round opening diameter in place of width and height, and an opening in a slab outline or diameter, and depth; a roof outline, pitch or pitches, overhang and base, a gambrel or mansard roof lower_pitch and break too, in place of pitches; a stair start, end, width, base and stair; a terrain heights; a column, beam, plate, footing or other element of one profile shape, base, outline, start and end; a handrail along a wall or a railing along a stair railing; any element name';
    /**
     * An edit_element step: only the fields given, checked as the create steps check them, of one kind of element (EDITS) and, for an
     * element of this change set, of its kind; a type's ref must be a wall or slab type, whose layers give the thickness.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function editOp(cs, a) {
      if (!given(a.id)) throw new Error('id is required: the element\'s id, GlobalId or ref (new-1, …)');
      const op = { tool: 'edit_element', id: idOrRef(cs, a.id, 'id') };
      // A name of spaces only is no name, and here that is said rather than read as nothing to change.
      if (typeof a.name === 'string' && a.name !== '' && !a.name.trim()) throw new Error('name must not be empty; null keeps it');
      const label = text(a, 'name');
      if (label !== null) op.name = label.trim();
      if (given(a.start)) op.start = point(a.start, 'start');
      if (given(a.end)) op.end = point(a.end, 'end');
      if (op.start && op.end && Math.hypot(op.end[0] - op.start[0], op.end[1] - op.start[1]) < 0.01) throw new Error('start and end are the same point');
      if (given(a.outline)) {
        const outline = Array.isArray(a.outline) ? corners(a.outline.map((p) => corner(p, 'outline'))) : null;
        if (!outline || outline.length < 3) throw new Error('outline must be at least three [x, y] points, or null to keep it');
        op.outline = outline;
      }
      for (const key of ['thickness', 'height', 'width', 'diameter']) { const v = number(a, key, { positive: true }); if (v !== null) op[key] = v; }
      if (op.diameter !== undefined && (op.width !== undefined || op.height !== undefined || op.outline)) throw new Error('a round opening takes diameter, another width and height or outline: give one of them');
      for (const key of ['offset', 'sill', 'base']) { const v = number(a, key); if (v !== null) op[key] = v; }
      const pitch = number(a, 'pitch', { unit: 'degrees' });
      if (pitch !== null && (pitch <= 0 || pitch > 75)) throw new Error('pitch must be more than 0 and at most 75 degrees');
      if (pitch !== null) op.pitch = pitch;
      // Core 1.90.0: the steep lower faces of a gambrel or mansard roof and how far in from the eaves they reach.
      const lower = number(a, 'lower_pitch', { unit: 'degrees' });
      if (lower !== null && (lower <= 0 || lower > 85 || (pitch !== null && lower <= pitch))) throw new Error('lower_pitch must be steeper than pitch and at most 85 degrees');
      if (lower !== null) op.lower_pitch = lower;
      const inset = number(a, 'break', { positive: true }); if (inset !== null) op.break = inset;
      const overhang = number(a, 'overhang');
      if (overhang !== null && overhang < 0) throw new Error('overhang must be zero or more (metres)');
      if (overhang !== null) op.overhang = overhang;
      // Catalogue 1.48.0: a wall's lean and arc, a slab's slope and top, a recess's depth, a roof's pitch per side, a stair's measures and a terrain's points.
      const slant = forms.slant(a); if (slant !== null) op.slant = slant;
      const through = forms.through(a, op.start, op.end); if (through) op.through = through;
      if (op.slant !== undefined && op.through) throw new Error('a curved wall stands upright, so slant and through do not go together');
      if (given(a.slope)) op.slope = slopeOf(a.slope, op.outline || null);
      // Catalogue 1.50.0: a slab's falls or level again, a curved wall made straight, and the sizes of an element of one profile.
      const falls = forms.falls(a.falls); if (falls) op.falls = falls;
      // Catalogue 1.102.0: uncut takes a roof's cut off a wall.
      for (const key of ['level', 'straight', 'uncut']) if (forms.yes(a, key)) op[key] = true;
      if ([op.slope, op.falls, op.level].filter(Boolean).length > 1) throw new Error('give one of slope, falls and level');
      if (op.straight && op.through) throw new Error('give through, a point the arc goes by, or straight, not both');
      const shape = forms.shape(a.shape);
      if (shape) {
        if (op.outline && Object.keys(shape).some((k) => k !== 'depth')) throw new Error("give either shape's profile and sizes or outline, the corners of a polygon");
        op.shape = shape;
      }
      const top = number(a, 'top'); if (top !== null) op.top = top;
      const depth = number(a, 'depth', { positive: true }); if (depth !== null) op.depth = depth;
      const pitches = forms.pitches(a.pitches, op.outline || null);
      if (pitches && op.pitch !== undefined) throw new Error('give pitch, the same on every side, or pitches, one for each side, not both');
      if (pitches && (lower !== null || inset !== null)) throw new Error('a gambrel or mansard roof has one pitch and one lower_pitch for all its sides, not pitches');
      if (pitches) op.pitches = pitches;
      const stair = forms.stair(a.stair); if (stair) op.stair = stair;
      const heights = forms.heights(a.heights); if (heights) op.heights = heights;
      if (given(a.railing)) op.railing = forms.railing(a.railing);
      following(a, op);
      const measures = Object.keys(op).filter((k) => !['tool', 'id', 'name', 'follow'].includes(k)).concat(given(a.type) ? ['type'] : []);
      if (!measures.length && label === null) throw new Error(`nothing to change: ${EDIT_KINDS}; give at least one, and null for the rest`);
      let kinds = Object.keys(EDITS).filter((k) => measures.every((m) => EDITS[k].includes(m)));
      if (measures.length && !kinds.length) throw new Error(`${measures.join(', ')} do not go together: ${EDIT_KINDS}`);
      const made = typeof op.id === 'string' && REF.test(op.id) ? stepOf(cs, op.id) : null;
      const madeAs = made ? editOf(made) : undefined;
      if (made && measures.length && !kinds.includes(madeAs)) throw new Error(`${op.id} is made by ${made.tool}, so it takes ${madeAs ? EDITS[madeAs].join(', ') + ' or name' : 'only name'}`);
      if (madeAs === 'roof' && (lower !== null || inset !== null) && !['gambrel', 'mansard'].includes(/** @type {any} */ (made).shape)) throw new Error(`lower_pitch and break are for a gambrel or mansard roof; ${op.id} is a ${/** @type {any} */ (made).shape} roof`);
      if (op.railing && madeAs && (madeAs === 'handrail' ? forms.alongStair(op.railing) : op.railing.path || op.railing.wall)) throw new Error(madeAs === 'handrail' ? `${op.id} is a handrail along a wall, whose railing takes path, height, rail, spacing and wall` : `${op.id} is a railing along a stair, whose railing takes height, rail, spacing, panel, sides, inset, start and end`);
      if (madeAs) kinds = [madeAs];
      if (op.follow && !op.start && !op.end && op.base === undefined && !(op.shape && op.shape.depth)) throw new Error('follow takes along the walls joined to a wall whose start or end changes, and what is connected to a pipe, duct or cable whose ends move; give start or end, or shape.depth');
      if (given(a.type)) {
        const kind = kinds.length === 1 ? kinds[0] : null;
        const ref = idOrRef(cs, a.type, 'type');
        if (typeof ref === 'string' && REF.test(ref)) {
          const def = stepOf(cs, ref);
          if (appended(def)) { op.type = ref; return op; }
          if (!def || def.tool !== 'define_type') throw new Error(`type ${ref} is not a type; give the ref of a define_type or append_type step, or a type's id`);
          if (!kinds.includes(def.kind)) throw new Error(`type ${ref} is a ${def.kind} type; edit_element gives ${kind ? 'a ' + kind : 'a wall or a slab'} a type of its own kind`);
          const layers = layersThickness(def.layers);
          if (op.thickness !== undefined && Math.abs(op.thickness - layers) > 0.0005) throw new Error(`thickness ${fmt(op.thickness)} m differs from the ${fmt(layers)} m of the layers of type ${ref}; leave thickness null`);
          op.thickness = layers;
        }
        op.type = ref;
      }
      return op;
    }
    /** follow (catalogue 1.67.0), on the step only when given: the walls joined to a moved one go with it. @param {any} a @param {any} op */
    function following(a, op) {
      if (a.follow === null || a.follow === undefined) return;
      if (typeof a.follow !== 'boolean') throw new Error('follow is true, false or null');
      op.follow = a.follow;
    }
    /** 'a, b or c'. @param {string[]} words */
    const either = (words) => words.slice(0, -1).join(', ') + ' or ' + words[words.length - 1];
    /** A ref of this change set and the step that made it (a space of create_spaces by its refs), or null for an id or GlobalId. */
    function stepOf(cs, ref) {
      if (typeof ref !== 'string' || !REF.test(ref)) return null;
      return many.maker(cs.ops, ref);
    }
    /**
     * The door or window type of create_opening, as {ref, fill, width, height}: a define_type ref of kind door or window with its size,
     * or a type of the model, whose size the wheel reads (fill must then be given); null without a type.
     * @param {{ops: any[], refs: number}} cs @param {any} a @param {string|null} fill
     */
    function fillType(cs, a, fill) {
      if (!given(a.type)) return null;
      const ref = idOrRef(cs, a.type, 'type');
      const def = stepOf(cs, ref);
      if (typeof ref !== 'string' || !REF.test(ref) || appended(def)) {
        if (!fill) throw new Error('with a type of the model or a library, give fill door or window');
        return { ref, fill, width: null, height: null };
      }
      if (!def || def.tool !== 'define_type') throw new Error(`type ${ref} is not a type; give the ref of a define_type step, or a type's id or GlobalId`);
      if (def.kind !== 'door' && def.kind !== 'window') throw new Error(`type ${ref} is a ${def.kind} type; create_opening takes a door or window type`);
      if (fill && fill !== def.kind) throw new Error(`type ${ref} is a ${def.kind} type, so fill must be ${def.kind} or null`);
      return { ref, fill: def.kind, width: def.width, height: def.height };
    }
    /**
     * The footing type of create_footings, as {ref, profile}: a define_type ref of kind footing with a rectangular profile, or a type
     * of the model, whose profile the wheel reads (profile null); null without a type.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function footingType(cs, a) {
      if (!given(a.type)) return null;
      const ref = idOrRef(cs, a.type, 'type');
      const def = stepOf(cs, ref);
      if (typeof ref !== 'string' || !REF.test(ref) || appended(def)) return { ref, profile: null };
      if (!def || def.tool !== 'define_type') throw new Error(`type ${ref} is not a type; give the ref of a define_type step, or a type's id or GlobalId`);
      if (def.kind !== 'footing') throw new Error(`type ${ref} is a ${def.kind} type; create_footings takes a footing type`);
      if (!def.profile || def.profile.profile !== 'rectangle') throw new Error(`type ${ref} has no rectangular profile, which gives the footings their width and depth; give define_type profile {profile: rectangle, x: width, y: depth}`);
      return { ref, profile: def.profile };
    }
    /** A typed opening's width or height: the type's, which one given must match; null for a type of the model without one given. */
    function fillSize(a, typed, key) {
      const own = number(a, key, { positive: true });
      if (own !== null && typed[key] !== null && Math.abs(own - typed[key]) > 0.0005) throw new Error(`${key} ${fmt(own)} m differs from the ${fmt(typed[key])} m of type ${typed.ref}; leave width and height null`);
      return typed[key] !== null ? typed[key] : own;
    }
    /**
     * The type of create_element, as {ref, kind, thickness, member_width}: a define_type ref of the class's kind (a covering's with
     * its layers' thickness, a curtain wall's with its members' width), or a type of the model, which the wheel checks; null without
     * a type.
     * @param {{ops: any[], refs: number}} cs @param {any} a @param {string} cls
     */
    function elementType(cs, a, cls) {
      // IFC2X3 has one class for every segment and one for every fitting; the type says which it is (P-1895).
      const flows = { IfcFlowSegment: /_segment$/, IfcFlowFitting: /_fitting$|^junction_box$/ }[cls];
      if (!given(a.type)) return null;
      const ref = idOrRef(cs, a.type, 'type');
      const kind = CLASS_KIND[cls] || null;
      if (typeof ref !== 'string' || !REF.test(ref)) return { ref, kind, thickness: null, member_width: null, profile: undefined };
      const def = stepOf(cs, ref);
      if (appended(def)) return { ref, kind, thickness: null, member_width: null, profile: undefined };
      if (!def || def.tool !== 'define_type') throw new Error(`type ${ref} is not a type; give the ref of a define_type or append_type step, or a type's id or GlobalId`);
      if (flows && flows.test(def.kind)) return { ref, kind: def.kind, thickness: null, member_width: null, profile: def.profile || null };
      if (!kind) throw new Error(`define_type makes no type for ${cls}; give a type of the model by its GlobalId or id, or null`);
      if (def.kind !== kind) throw new Error(`type ${ref} is a ${def.kind} type; ${cls} takes a ${kind} type`);
      return { ref, kind, thickness: def.layers ? layersThickness(def.layers) : null, member_width: def.member_width || null, transom_width: def.transom_width || def.member_width || null, profile: def.profile || null };
    }
    /** How many bays (or rows) divide a span evenly: the count, else as many as keep each within the spacing (python/ curtain_count). */
    const curtainCount = (count, spacing, span) => (Number.isInteger(count) ? count : Math.max(1, Math.ceil(span / (finite(spacing) && spacing > 0 ? spacing : CURTAIN_SPACING) - 1e-9)));
    /** A curtain's [bays, rows]. @param {any} c */
    const curtainGrid = (c) => [curtainCount(c.bays, c.bay_width, Math.hypot(c.end[0] - c.start[0], c.end[1] - c.start[1])), curtainCount(c.rows, c.row_height, c.height)];
    /**
     * create_element's curtain, checked: the axis from start to end, height and base, and per direction a count or a spacing (both
     * null: CURTAIN_SPACING), with room for the panels between members of the type's width (or the default).
     * @param {any} c @param {{member_width: number|null, transom_width?: number|null}|null} typed
     */
    function curtainOf(c, typed) {
      if (!c || typeof c !== 'object' || Array.isArray(c)) throw new Error('an IfcCurtainWall needs curtain: {start, end, height, base, bays, bay_width, rows, row_height}');
      const num = (key, options) => { try { return number(c, key, options); } catch (e) { throw new Error('curtain.' + String((e && e.message) || e)); } };
      const start = point(c.start, 'curtain.start'); const end = point(c.end, 'curtain.end');
      const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
      if (length < 0.3) throw new Error('curtain.start and curtain.end must be at least 0.3 m apart');
      const out = { start, end, height: num('height', { fallback: 3, positive: true }), base: num('base', { fallback: 0 }), bays: null, bay_width: null, rows: null, row_height: null };
      if (out.height > 200) throw new Error('curtain.height must be at most 200 m');
      for (const [countKey, spacingKey, span, most] of [['bays', 'bay_width', length, MAX_BAYS], ['rows', 'row_height', out.height, MAX_ROWS]]) {
        if (given(c[countKey]) && given(c[spacingKey])) throw new Error(`give curtain.${countKey} or curtain.${spacingKey}, not both`);
        if (given(c[countKey])) {
          if (!Number.isInteger(c[countKey]) || c[countKey] < 1 || c[countKey] > most) throw new Error(`curtain.${countKey} must be a whole number from 1 to ${most}`);
          out[countKey] = c[countKey];
          continue;
        }
        const spacing = out[spacingKey] = num(spacingKey, { fallback: CURTAIN_SPACING, positive: true });
        const n = curtainCount(null, spacing, span);
        if (n > most) throw new Error(`curtain.${spacingKey} ${fmt(spacing)} m divides ${fmt(span)} m into ${n}; at most ${most}, so give a larger spacing`);
      }
      const [n, m] = curtainGrid(out);
      if (n * m > MAX_PANELS) throw new Error(`${n} bays by ${m} rows are ${n * m} panels; at most ${MAX_PANELS} in one curtain wall, so give fewer or make several`);
      const w = typed && typed.member_width ? typed.member_width : CURTAIN_SIZES.member_width;
      const wt = typed && typed.transom_width ? typed.transom_width : w;
      const width = (length - w) / n - w; const high = (out.height - wt) / m - wt;
      if (width < 0.05 || high < 0.05) throw new Error(`the panels would be ${fmt(width)} m wide and ${fmt(high)} m high between mullions ${fmt(w)} m and transoms ${fmt(wt)} m wide; give fewer bays or rows`);
      return out;
    }
    /** The classes with a form or a tool of their own, which follow no path (the core's NO_PATH). */
    const NO_PATH = { IfcWall: 'create_wall draws a wall along its line', IfcSlab: 'create_slab draws a slab by its outline', IfcRoof: 'create_roof makes a roof', IfcDoor: 'create_opening makes a door', IfcWindow: 'create_opening makes a window',
      IfcCurtainWall: 'curtain says where it runs', IfcStair: 'stair says how it runs', IfcStairFlight: 'stair says how it runs', IfcRamp: 'ramp says how it runs', IfcRampFlight: 'ramp says how it runs', IfcElementAssembly: 'its parts have the shapes',
      IfcVirtualElement: 'it has no body', IfcReinforcingBar: 'create_reinforcing_bar bends a bar along a path', IfcReinforcingMesh: 'it is no profile along a line', IfcTendon: 'it is no profile along a line' };
    /** create_element's shape, checked; its depth from a covering type's layers. @param {any} s @param {{kind: string|null, thickness: number|null, ref: any}|null} typed */
    function shapeOf(s, typed) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('shape must be {profile, x, y, radius, outline, depth, along}');
      const num = (key, options) => { try { return number(s, key, options); } catch (e) { throw new Error('shape.' + String((e && e.message) || e)); } };
      const profile = given(s.profile) ? String(s.profile).trim().toLowerCase() : '';
      if (given(s.alignment)) {
        if (given(s.line)) throw new Error('shape.line is for a straight, lying profile; leave it null for one along an alignment');
        // Along an alignment (catalogue 1.53.0): the profile stands across the line, whose length is the element's.
        if (given(s.path) || given(s.bend) || given(s.depth)) throw new Error('a profile along shape.alignment is as long as the stretch of the line, so shape.depth, shape.path and shape.bend must be null');
        // Sections of its own (catalogue 1.98.0) say the polygon at each distance: the first is checked as the outline, and none is on the step.
        const many = typeof s.alignment === 'object' && given(s.alignment.sections); const first = many && Array.isArray(s.alignment.sections) ? s.alignment.sections[0] : null;
        if (many && (profile !== 'polygon' || given(s.outline))) throw new Error('shape.alignment.sections are the polygons of the shape along the line: give shape.profile polygon and leave shape.outline null');
        return lines.along(s.cs, s.alignment, Object.assign(shapeOf(Object.assign({}, s, { alignment: null, depth: 1, along: null }, many ? { outline: first && first.outline } : {}), typed), { depth: null }));
      }
      if (given(s.path)) {
        // The path is the line of the profile's top or underside (catalogue 1.71.0), never with round bends.
        const held = forms.line(s);
        if (held && given(s.bend)) throw new Error('shape.line is for a path with sharp corners; leave it null for one with round bends');
        // A beam along a path (catalogue 1.48.0): as long as the path, its profile upright along it. A polygon's outline lies across it, x to its left and y up (1.55.0).
        if (given(s.depth) || (given(s.along) && s.along !== 'x')) throw new Error('a beam along shape.path is as long as the path, so shape.depth and shape.along must be null');
        const path = forms.path(s.path);
        return runs.bend(s, Object.assign(shapeOf(Object.assign({}, s, { path: null, bend: null, line: null, depth: 1 }, profile === 'polygon' ? { along: null } : {}), typed), { depth: null, along: s.along === 'x' ? 'x' : null, path }, held ? { line: held } : {}));
      }
      runs.bend(s, null);
      // The part of a lying profile its line runs along (catalogue 1.67.0), on the step only when given.
      const held = forms.line(s);
      if (held) {
        if (!given(s.along) || String(s.along).trim().toLowerCase() !== 'x') throw new Error('shape.line is the part of a straight, lying profile (along x) that its line runs along; leave it null for one that stands');
        return Object.assign(shapeOf(Object.assign({}, s, { line: null }), typed), { line: held });
      }
      const along = given(s.along) ? String(s.along).trim().toLowerCase() : 'z';
      if (along !== 'z' && along !== 'x') throw new Error('shape.along must be z (standing, extruded up from z) or x (lying, extruded in the direction of rotation)');
      const out = { profile, x: null, y: null, radius: null, outline: null, depth: null, along };
      if (profile === 'type') {
        if (!typed) throw new Error('shape.profile type takes the profile of the element\'s column or beam type; give type, or a shape of its own');
        if (typed.profile === null) throw new Error(`type ${typed.ref} carries no profile; give define_type a profile, or the element a shape of its own`);
        out.depth = num('depth', { required: true, positive: true });
        if (out.depth > 200) throw new Error('shape.depth must be at most 200 m');
        return out;
      }
      if (profile === 'rectangle') { out.x = num('x', { required: true, positive: true }); out.y = num('y', { required: true, positive: true }); }
      else if (profile === 'circle') out.radius = num('radius', { required: true, positive: true });
      else if (SECTIONS.includes(profile)) Object.assign(out, sectionOf(s, profile, num));
      else if (profile === 'polygon') {
        if (along !== 'z') throw new Error('a polygon is an outline in the plan, so shape.along must be z');
        if (!Array.isArray(s.outline)) throw new Error('shape.outline must be [x, y] corners in metres in the storey\'s plane');
        out.outline = corners(s.outline.map((p) => corner(p, 'shape.outline')));
        if (out.outline.length < 3 || out.outline.length > MAX_OUTLINE) throw new Error(`shape.outline must be 3 to ${MAX_OUTLINE} different [x, y] corners`);
      } else throw new Error('shape.profile must be rectangle, circle, polygon, i, l, u, t, rectangle_hollow, circle_hollow or type');
      const depth = num('depth', { positive: true });
      if (typed && typed.thickness !== null) {
        if (depth !== null && Math.abs(depth - typed.thickness) > 0.0005) throw new Error(`shape.depth ${fmt(depth)} m differs from the ${fmt(typed.thickness)} m of the layers of type ${typed.ref}; leave depth null`);
        out.depth = typed.thickness;
      } else if (depth === null && !(typed && typed.kind === 'covering')) throw new Error('shape.depth is required (metres)');
      else out.depth = depth;
      if (out.depth !== null && out.depth > 200) throw new Error('shape.depth must be at most 200 m');
      return out;
    }
    /** The profile sections of create_element's shape (catalogue 1.10.0): IFC's parameterized profiles. */
    const SECTIONS = ['i', 'l', 'u', 't', 'rectangle_hollow', 'circle_hollow'];
    /**
     * A section's sizes, checked as the core checks them (element_section): x, y (radius for a round tube), wall, flange for I, U and T,
     * fillet and section (the designation) or null. Only a section carries wall, flange, fillet and section.
     * @param {any} s @param {string} profile @param {(key: string, options: object) => any} num
     */
    function sectionOf(s, profile, num) {
      const out = { wall: num('wall', { required: true, positive: true }), flange: null, fillet: num('fillet', { positive: true }),
        section: given(s.section) ? String(s.section).trim().slice(0, 60) || null : null };
      const { wall, fillet } = out;
      if (profile === 'circle_hollow') {
        out.radius = num('radius', { required: true, positive: true });
        if (wall >= out.radius) throw new Error(`shape.wall ${fmt(wall)} m must be less than the radius ${fmt(out.radius)} m`);
        if (fillet !== null) throw new Error('a round tube has no fillet; leave shape.fillet null');
        return Object.assign(out, turns.corners(s, profile, num, { wall, fillet }));
      }
      const x = num('x', { required: true, positive: true }); const y = num('y', { required: true, positive: true });
      Object.assign(out, { x, y });
      let room;
      if (['i', 'u', 't'].includes(profile)) {
        const flange = out.flange = num('flange', { required: true, positive: true });
        const flanges = profile === 't' ? 1 : 2;
        if (flanges * flange >= y) throw new Error(`shape.flange ${fmt(flange)} m is too thick for the depth y ${fmt(y)} m`);
        if (wall >= x) throw new Error(`shape.wall (the web) ${fmt(wall)} m must be less than the width x ${fmt(x)} m`);
        room = Math.min((x - wall) / (profile === 'u' ? 1 : 2), (y - flanges * flange) / 2);
      } else if (profile === 'l') {
        if (given(s.flange)) throw new Error('an L shape has one thickness, wall; leave shape.flange null');
        if (wall >= Math.min(x, y)) throw new Error(`shape.wall ${fmt(wall)} m must be less than both legs, ${fmt(x)} and ${fmt(y)} m`);
        room = Math.min(x, y) - wall;
      } else {
        if (given(s.flange)) throw new Error('a tube has one thickness, wall; leave shape.flange null');
        if (2 * wall >= Math.min(x, y)) throw new Error(`shape.wall ${fmt(wall)} m leaves no hollow in ${fmt(x)} × ${fmt(y)} m`);
        room = Math.min(x, y) / 2 - wall;
      }
      if (fillet !== null && fillet > room + 1e-9) throw new Error(`shape.fillet ${fmt(fillet)} m does not fit; at most ${fmt(Math.round(room * 1e6) / 1e6)} m`);
      return Object.assign(out, turns.corners(s, profile, num, { wall, fillet, x, y, room }));
    }
    /**
     * define_type's profile, checked as create_element's shape takes it: a rectangle (x, y), a circle (radius) or a section.
     * @param {any} s
     */
    function typeProfileOf(s) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('profile must be {profile, x, y, radius, wall, flange, fillet, outer_fillet, edge_radius, section}');
      const num = (key, options) => { try { return number(s, key, options); } catch (e) { throw new Error('profile.' + String((e && e.message) || e)); } };
      const profile = given(s.profile) ? String(s.profile).trim().toLowerCase() : '';
      const out = { profile, x: null, y: null, radius: null, wall: null, flange: null, fillet: null, section: null };
      if (profile === 'rectangle') { out.x = num('x', { required: true, positive: true }); out.y = num('y', { required: true, positive: true }); }
      else if (profile === 'circle') out.radius = num('radius', { required: true, positive: true });
      else if (SECTIONS.includes(profile)) {
        // sectionOf names the fields shape.<field>, as create_element's shape has them; here they are profile.<field>.
        try { Object.assign(out, sectionOf(s, profile, (key, options) => { try { return number(s, key, options); } catch (e) { throw new Error('shape.' + String((e && e.message) || e)); } })); }
        catch (e) { throw new Error(String((e && e.message) || e).replace(/\bshape\./g, 'profile.')); }
      }
      else throw new Error('profile.profile must be rectangle, circle, i, l, u, t, rectangle_hollow or circle_hollow');
      if (profile === 'rectangle' || profile === 'circle') out.section = given(s.section) ? String(s.section).trim().slice(0, 60) || null : null;
      return out;
    }
    /**
     * create_slab's slope (catalogue 1.34.0), checked as the core's slab_slope: direction the way it rises in degrees counter-clockwise
     * from x; angle in degrees (at most slab_max_slope) or rise the metres its top rises across the outline in that direction, one of
     * the two; at the [x, y] point where its top lies at the storey, or null for the outline's lowest corner. Every field stays on
     * the step, null when not given, as the catalogue's example. @param {any} v @param {number[][]|null} outline
     */
    function slopeOf(v, outline) {
      if (typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((k) => !['direction', 'angle', 'rise', 'at'].includes(k))) throw new Error('slope must be {direction, angle, rise, at}, or null for a level slab');
      const num = (key, options) => { try { return number(v, key, options); } catch (e) { throw new Error('slope.' + String((e && e.message) || e)); } };
      const direction = num('direction', { required: true, unit: 'degrees' });
      const angle = num('angle', { positive: true, unit: 'degrees' });
      const rise = num('rise', { positive: true });
      if ((angle === null) === (rise === null)) throw new Error('give slope.angle (degrees) or slope.rise (metres across the outline), one of the two');
      let steep = angle;
      if (rise !== null && outline) {
        const d = [Math.cos(direction * Math.PI / 180), Math.sin(direction * Math.PI / 180)];
        const along = outline.map((p) => p[0] * d[0] + p[1] * d[1]);
        steep = Math.atan2(rise, Math.max(...along) - Math.min(...along)) * 180 / Math.PI;
      }
      if (steep !== null && steep > LIMITS.slab_max_slope) throw new Error(`a slab slopes at most ${LIMITS.slab_max_slope} degrees, not ${fmt(Math.round(steep * 100) / 100)}; a steeper one is a wall or a roof`);
      return { direction, angle, rise, at: given(v.at) ? point(v.at, 'slope.at') : null };
    }
    /**
     * create_element's stair, checked: the flight of a straight stair. Since catalogue 1.34.0 risers, riser_height and tread_length
     * may be null, found by the core from rise (null: up to the storey above, which only the core knows), max_riser (only with risers
     * and riser_height null) and end (a straight stair's top, checked against at in create_element); rise, max_riser and end are on
     * the step only when given, so that older change sets keep their form. What needs the storey's height is the core's to check.
     * @param {any} s
     */
    function stairOf(s) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('an IfcStair needs stair: {risers, riser_height, tread_length, width, thickness, landing}');
      const num = (key, options) => { try { return number(s, key, options); } catch (e) { throw new Error('stair.' + String((e && e.message) || e)); } };
      const risers = given(s.risers) ? s.risers : null;
      if (risers !== null && (!Number.isInteger(risers) || risers < 2 || risers > MAX_RISERS)) throw new Error(`stair.risers must be a whole number from 2 to ${MAX_RISERS}, or null to find them from the rise`);
      const riserGiven = num('riser_height', { positive: true });
      let riser = riserGiven;
      const rise = num('rise', { positive: true });
      const most = num('max_riser', { positive: true });
      if (most !== null && (risers !== null || riser !== null)) throw new Error('stair.max_riser chooses the risers when risers and riser_height are null; leave it null');
      const tread = num('tread_length', { positive: true });
      if (risers !== null && riser !== null) {
        if (rise !== null && Math.abs(rise - risers * riser) > 0.001) throw new Error(`stair.rise ${fmt(rise)} m is not risers × riser_height (${risers} × ${fmt(riser)} = ${fmt(Math.round(risers * riser * 1000) / 1000)} m); give two of the three`);
      } else if (rise !== null && risers !== null) riser = rise / risers;
      else if (rise !== null && riser !== null) {
        const n = Math.max(1, Math.round(rise / riser));
        if (Math.abs(n * riser - rise) > 0.001) throw new Error(`stair.riser_height ${fmt(riser)} m does not divide the rise ${fmt(rise)} m into whole risers; give risers or max_riser`);
        if (n < 2 || n > MAX_RISERS) throw new Error(`the stair would have ${n} risers; from 2 to ${MAX_RISERS}`);
      } else if (rise !== null) {
        const n = Math.ceil(rise / (most === null ? 0.18 : most) - 1e-9);
        if (n < 2 || n > MAX_RISERS) throw new Error(`the stair would have ${n} risers to rise ${fmt(rise)} m; from 2 to ${MAX_RISERS}`);
        riser = rise / n;
      }
      // The waist defaults to 0.2 m, or the riser where it is higher: the highest a riser found from the rise may be when none is known.
      const highest = riser !== null ? riser : most !== null ? most : 0.18;
      const out = { risers, riser_height: riserGiven, tread_length: tread, width: num('width', { fallback: 1, positive: true }),
        thickness: num('thickness', { fallback: Math.max(0.2, highest), positive: true }), landing: num('landing', { positive: true }) };
      partsOps.stairBuild(s, out, riser, tread);
      if (riser !== null && !out.tread_thickness && out.thickness < riser - 1e-9) throw new Error(`stair.thickness ${fmt(out.thickness)} m (the waist at right angles to the slope) must be at least the riser height, ${fmt(Math.round(riser * 1000) / 1000)} m`);
      if (rise !== null) out.rise = rise;
      if (most !== null) out.max_riser = most;
      if (given(s.end)) out.end = point(s.end, 'stair.end');
      // Only a quarter-turn stair carries turn and first (additive, catalogue 1.13.0).
      const turn = given(s.turn) ? String(s.turn).trim().toLowerCase() || null : null;
      if (turn !== null && turn !== 'left' && turn !== 'right') throw new Error('stair.turn must be left, right or null (straight)');
      // A spiral, or steps that wind through the turn instead of a landing (additive, catalogue 1.52.0).
      if (given(s.more_turns) && s.more_turns.length && !given(s.spiral) && !s.winders) throw new Error('stair.more_turns are the turns after one that winds: give stair.turn and stair.winders too, or make a stair with landings of flights with part_of');
      if (given(s.spiral) || (given(s.winders) && s.winders !== 0)) return turns.stair(s, out, turn);
      if (turn === null) {
        if (given(s.first)) throw new Error('stair.first is the risers before the turn; leave it null for a straight stair');
        if (given(s.angle)) throw new Error('stair.angle is how far the stair turns; leave it null for a straight stair');
        return out;
      }
      if (out.end) throw new Error('stair.end is for a straight stair; a stair that turns takes at and rotation');
      // A half-turn stair turns 180 degrees (additive, catalogue 1.16.0); 90, the default, is kept as null.
      if (given(s.angle) && s.angle !== 90 && s.angle !== 180) throw new Error('stair.angle must be 90 (a quarter turn), 180 (a half turn) or null');
      // The risers before the turn: half of them when known; else the core takes half of those it finds.
      const first = given(s.first) ? s.first : risers !== null ? Math.floor(risers / 2) : null;
      if (first !== null && (!Number.isInteger(first) || first < 2 || (risers !== null && first > risers - 2))) throw new Error(`stair.first must be a whole number from 2${risers !== null ? ' to ' + (risers - 2) : ''}, so that each flight has at least two risers`);
      return Object.assign(out, { turn, first }, s.angle === 180 ? { angle: 180 } : {});
    }
    /** create_element's ramp, checked: the flight of a straight ramp (catalogue 1.9.0). @param {any} s */
    function rampOf(s) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('an IfcRamp needs ramp: {length, rise, width, thickness, landing}');
      const num = (key, options) => { try { return number(s, key, options); } catch (e) { throw new Error('ramp.' + String((e && e.message) || e)); } };
      const out = { length: num('length', { required: true, positive: true }), rise: num('rise', { required: true, positive: true }), width: num('width', { fallback: 1.2, positive: true }),
        thickness: num('thickness', { fallback: 0.2, positive: true }), landing: num('landing', { positive: true }) };
      if (out.length > MAX_RAMP_LENGTH) throw new Error(`ramp.length is at most ${MAX_RAMP_LENGTH} m on the plan`);
      if (out.rise >= out.length) throw new Error(`ramp.rise ${fmt(out.rise)} m must be less than its length, ${fmt(out.length)} m: a steeper way up is a stair`);
      return out;
    }
    /** create_element's railing, checked: an IfcRailing along an edge, as the core's element_railing (catalogue 1.12.0). @param {any} s */
    /**
     * Since catalogue 1.34.0 path may be null for a railing along a stair (part_of, checked in create_element): sides left, right or
     * both (the default) as the stair rises, and inset the metres from the flight's side to the rail's centre (default 0.05); both
     * are on the step only then, as the catalogue's example has them.
     */
    function railingOf(s) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('an IfcRailing along an edge needs railing: {path, height, rail, spacing, panel}');
      // Along a wall (catalogue 1.73.0): one element with its brackets and the ways it ends.
      if (given(s.wall)) return forms.handrail(s, false);
      const num = (key, options) => { try { return number(s, key, options); } catch (e) { throw new Error('railing.' + String((e && e.message) || e)); } };
      let path = null;
      let along = null;
      if (s.path === null || s.path === undefined) {
        const sides = given(s.sides) ? String(s.sides).trim().toLowerCase() : 'both';
        if (!['left', 'right', 'both'].includes(sides)) throw new Error('railing.sides must be left, right or both (the default) of the stair, seen as it rises');
        const inset = num('inset', { fallback: 0.05 });
        if (inset < 0) throw new Error('railing.inset must be zero or more (metres from the flight\'s side to the rail\'s centre)');
        along = /** @type {any} */ ({ sides, inset });
        // How its rails end at the stair's foot and top (core 1.90.0), on the step only when given.
        for (const key of ['start', 'end']) {
          if (!given(s[key])) continue;
          const way = String(s[key]).trim().toLowerCase(); if (!['wall', 'floor', 'open'].includes(way)) throw new Error(`railing.${key} must be wall or floor or open`);
          if (way === 'wall' && inset < 0.01) throw new Error("railing.inset must be at least 0.01 m for a rail that turns to the wall at the flight's side");
          along[key] = way;
        }
      } else {
        if (given(s.sides) || given(s.inset)) throw new Error('railing.sides and railing.inset are for a railing along a stair, with path null');
        if (given(s.start) || given(s.end)) throw new Error('railing.start and railing.end are for a railing along a stair, with path null; a handrail along a wall has its ends in railing.wall');
        if (!Array.isArray(s.path) || s.path.length < 2 || s.path.length > MAX_OUTLINE) throw new Error(`railing.path must be two to ${MAX_OUTLINE} [x, y] points in metres in the storey's plane, or null along a stair (part_of)`);
        path = s.path.map((p) => point(p, 'railing.path'));
        path.forEach((p, i) => { const q = path[i + 1]; if (q && Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.01) throw new Error(`railing.path's points ${i + 1} and ${i + 2} are the same; give each corner once`); });
        const last = path[path.length - 1];
        if (path[0][0] === last[0] && path[0][1] === last[1] && path.length < 4) throw new Error('a closed railing.path needs at least three corners and its first point again at the end');
      }
      const out = { path, height: num('height', { fallback: 1.1, positive: true }), rail: num('rail', { fallback: 0.05, positive: true }), spacing: num('spacing', { fallback: 1.2, positive: true }), panel: num('panel', { positive: true }) };
      if (along) Object.assign(out, along);
      if (out.height > MAX_RAILING_HEIGHT) throw new Error(`railing.height is at most ${MAX_RAILING_HEIGHT} m`);
      if (2 * out.rail >= out.height) throw new Error(`railing.rail ${fmt(out.rail)} m must be less than half the height, ${fmt(out.height)} m`);
      if (out.spacing < out.rail) throw new Error(`railing.spacing ${fmt(out.spacing)} m must be at least the rail's width, ${fmt(out.rail)} m`);
      if (out.panel !== null && out.panel > out.rail) throw new Error(`railing.panel ${fmt(out.panel)} m must be at most the rail's width, ${fmt(out.rail)} m, so that it stands under the rail`);
      return out;
    }
    /** part_of or host of create_element: a ref of a step that makes such a whole or host, or an id or GlobalId the wheel checks. */
    function wholeRef(cs, x, key, tools) {
      const ref = idOrRef(cs, x, key);
      const def = stepOf(cs, ref);
      if (def && !tools.includes(def.tool)) throw new Error(`${key} ${ref} is the ${def.tool} step; ${key} takes ${either(tools)}`);
      return ref;
    }
    /**
     * A layered type's layers (define_type and edit_type): 1 to max_layers {material, thickness, category, role}, the thickness in
     * metres, the category and role in lower case with underscores, together at most 5 m.
     * Since catalogue 1.48.0 a role is one of LAYER_ROLES or the person's own words, and a membrane may be 0 m thick (IFC4 and later).
     * @param {any} v @param {boolean} [keep] edit_type's: a role left out is kept as the type's layer has it
     * @returns {{material: string, thickness: number, category: string|null, role?: string|null}[]}
     */
    function layersOf(v, keep) {
      if (!Array.isArray(v) || !v.length || v.length > MAX_LAYERS) throw new Error(`layers must be a list of 1 to ${MAX_LAYERS} {material, thickness, category, role}, the thickness in metres`);
      const layers = v.map((l, i) => {
        const which = `layer ${i + 1}`;
        if (!l || typeof l !== 'object' || !given(l.material) || !String(l.material).trim()) throw new Error(`${which} needs a material`);
        if (!finite(l.thickness) || l.thickness < 0) throw new Error(`${which}: thickness must be a number of metres, 0 only for a membrane`);
        const category = given(l.category) ? String(l.category).trim().toLowerCase() : null;
        if (category && !MATERIAL_CATEGORIES.includes(category)) throw new Error(`${which}: category must be ${MATERIAL_CATEGORIES.join(', ')} or null`);
        const own = given(l.role) ? String(l.role).trim().slice(0, TEXT) : null;
        const known = own ? own.toLowerCase().replace(/[\s-]+/g, '_') : null;
        const layer = { material: String(l.material).trim().slice(0, TEXT), thickness: l.thickness, category: category || null };
        return keep && l.role === undefined ? layer : Object.assign(layer, { role: known && LAYER_ROLES.includes(known) ? known : own });
      });
      if (!layers.some((l) => l.thickness > 0)) throw new Error('a type needs a layer with a thickness; only its membranes may be 0 m thick');
      if (layersThickness(layers) > LIMITS.max_layers_thickness) throw new Error(`the layers add up to more than ${fmt(LIMITS.max_layers_thickness)} m`);
      return layers;
    }
    /**
     * A layered type's PredefinedType (define_type and edit_type): in capitals, never USERDEFINED, ROOF for a roof type; null when not given.
     * @param {any} v @param {boolean} roof @param {string} tool @returns {string|null}
     */
    function layeredPredefined(v, roof, tool) {
      const predefined = given(v) ? String(v).trim().toUpperCase() || null : null;
      if (predefined && !/^[A-Z][A-Z0-9_]*$/.test(predefined)) throw new Error('predefined_type must be a PredefinedType such as SOLIDWALL, PARTITIONING, FLOOR or BASESLAB, or null');
      if (predefined === 'USERDEFINED') throw new Error(`USERDEFINED needs the name of a kind of its own, which ${tool} does not take; choose a value from the class's list, or NOTDEFINED`);
      if (roof && predefined && predefined !== 'ROOF') throw new Error('a roof type is an IfcSlabType ROOF; leave predefined_type null');
      return predefined;
    }
    /** No two define_type steps of one type class with the same name (in any case). */
    function noTwin(cs, kind, typeName) {
      const twin = cs.ops.find((op) => op.tool === 'define_type' && TYPE_CLASS[op.kind] === TYPE_CLASS[kind] && op.name.toLowerCase() === typeName.toLowerCase());
      if (twin) throw new Error(`${twin.ref} is a ${twin.kind} type of the same name already; give its ref as type, or choose another name`);
    }
    /**
     * define_type's curtain wall type: NOTDEFINED (its parts' types carry CURTAIN_PANEL and MULLION), the panels' material when given,
     * and the members' width and depth, the transoms' (the members' when not given) and the panels' thickness (CURTAIN_SIZES when not
     * given), as python/ curtain_sizes checks them.
     * @param {any} a the call @param {any} op @param {string|null} predefined
     */
    function curtainTypeOp(a, op, predefined) {
      if (predefined && predefined !== 'NOTDEFINED') throw new Error('a curtain wall type is NOTDEFINED: the app gives its panels CURTAIN_PANEL and its mullions and transoms MULLION on types of their own; leave predefined_type null');
      const panel = text(a, 'panel_material') ? text(a, 'panel_material').trim() : '';
      if (panel) op.panel_material = panel;
      for (const key of ['member_width', 'member_depth']) op[key] = number(a, key, { fallback: CURTAIN_SIZES[key], positive: true });
      if (op.member_width < 0.02 || op.member_width > 0.5 || op.member_depth < 0.02 || op.member_depth > 1) throw new Error('member_width must be 0.02 to 0.5 m and member_depth 0.02 to 1 m');
      op.transom_width = number(a, 'transom_width', { fallback: op.member_width, positive: true });
      op.transom_depth = number(a, 'transom_depth', { fallback: op.member_depth, positive: true });
      op.panel_thickness = number(a, 'panel_thickness', { fallback: CURTAIN_SIZES.panel_thickness, positive: true });
      if (op.transom_width < 0.02 || op.transom_width > 0.5 || op.transom_depth < 0.02 || op.transom_depth > 1) throw new Error('transom_width must be 0.02 to 0.5 m and transom_depth 0.02 to 1 m');
      const depth = Math.min(op.member_depth, op.transom_depth);
      if (op.panel_thickness < 0.004 || op.panel_thickness >= depth) throw new Error(`panel_thickness must be at least 0.004 m and less than member_depth and transom_depth (${fmt(depth)} m)`);
      return op;
    }
    /** define_type for a kind without layers: its material, and a door's operation or a window's partitioning with the size and lining. */
    function elementTypeOp(cs, tool, kind, typeName, a) {
      if (Array.isArray(a.layers) ? a.layers.length : given(a.layers)) throw new Error(`a ${kind} type has no layers; give its material as material, or null`);
      const predefined = given(a.predefined_type) ? String(a.predefined_type).trim().toUpperCase() || null : null;
      if (predefined && !/^[A-Z][A-Z0-9_]*$/.test(predefined)) throw new Error('predefined_type must be a PredefinedType such as COLUMN, BEAM, PAD_FOOTING, HANDRAIL, DOOR or WINDOW, or null');
      if (predefined === 'USERDEFINED') throw new Error('USERDEFINED needs the name of a kind of its own, which define_type does not take; choose a value from the class\'s list, or NOTDEFINED');
      noTwin(cs, kind, typeName);
      const op = { tool, kind, name: typeName, layers: null, predefined_type: predefined || null };
      const material = text(a, 'material') ? text(a, 'material').trim() : '';
      const category = given(a.material_category) ? String(a.material_category).trim().toLowerCase() : null;
      if (category && !MATERIAL_CATEGORIES.includes(category)) throw new Error(`material_category must be ${MATERIAL_CATEGORIES.join(', ')} or null`);
      if (material) { op.material = material; op.material_category = category || null; }
      // Only a column or beam type (catalogue 1.11.0) or a footing type (1.24.0) carries profile: its IfcMaterialProfileSet.
      if (given(a.profile)) {
        if (!PROFILED_KINDS.includes(kind)) throw new Error('profile is for a column, beam, member, footing, pipe, duct or cable type; leave it null');
        op.profile = typeProfileOf(a.profile);
      }
      if (kind === 'curtain_wall') return curtainTypeOp(a, op, predefined);
      if (kind !== 'door' && kind !== 'window') return op;
      const key = kind === 'door' ? 'operation' : 'partitioning';
      const values = kind === 'door' ? DOOR_OPERATIONS : WINDOW_PARTITIONS;
      const value = given(a[key]) ? String(a[key]).trim().toUpperCase().replace(/[\s-]+/g, '_') : values[0];
      if (!values.includes(value)) throw new Error(`${key} must be ${either(values)}`);
      op[key] = value;
      op.width = number(a, 'width', { fallback: kind === 'door' ? 0.9 : 1.2, positive: true });
      op.height = number(a, 'height', { fallback: kind === 'door' ? 2.1 : 1.2, positive: true });
      op.lining_depth = number(a, 'lining_depth', { fallback: 0.05, positive: true });
      if (op.width < 0.3 || op.width > 20 || op.height < 0.3 || op.height > 20) throw new Error('width and height must be 0.3 to 20 m');
      if (op.lining_depth < 0.05 || op.lining_depth > 2) throw new Error('lining_depth must be 0.05 to 2 m');
      doorExtras(a, op, kind);
      if (op.transom_thickness !== 0 && op.transom_thickness !== undefined && op.transom_offset === undefined) throw new Error('a transom needs transom_offset, the height of its underside above the floor');
      if (op.casing_depth !== undefined && op.casing_thickness === undefined) throw new Error('casings need casing_thickness, their width along the wall');
      return op;
    }
    /** A door type's transom, threshold and casings (catalogue 1.63.0) and the gap under its leaf (1.139.0), and their ranges in metres; a thickness or a gap of 0 takes one away. */
    const DOOR_EXTRAS = { transom_offset: [1.1, 20], transom_thickness: [0, 0.5], threshold_depth: [0.01, 2], threshold_thickness: [0, 0.2], leaf_gap: [0, 0.1], casing_depth: [0.001, 0.2], casing_thickness: [0, 0.5] };
    /** Those given, checked, on the step: only what is given lands there. @param {any} a @param {any} op @param {string} kind the type's when it is known */
    function doorExtras(a, op, kind) {
      const keys = Object.keys(DOOR_EXTRAS).filter((k) => given(a[k]));
      if (keys.length && kind !== 'door') throw new Error(`a window type has no ${keys.join(', ')}; they are a door type's`);
      for (const key of keys) {
        const [lo, hi] = DOOR_EXTRAS[key]; const v = number(a, key);
        if (v < lo || v > hi) throw new Error(`${key} must be ${lo} to ${hi} m`);
        op[key] = v;
      }
    }
    /** Those of a step in words. @param {any} op @returns {string[]} */
    const extrasSaid = (op) => Object.keys(DOOR_EXTRAS).filter((k) => op[k] !== undefined).map((k) => t(`ai.change.edit_fill_type.${k}` + (op[k] === 0 ? '.none' : ''), { value: fmt(op[k]) }));
    /** A text of a party's, its spaces single. @param {any} a @param {string} key */
    const partyText = (a, key) => (given(a[key]) ? String(a[key]).replace(/\s+/g, ' ').trim().slice(0, LIMITS.party_text_length) : '');
    /**
     * An organisation and its role, checked: {organization, role, user_role}, the role a value of ROLES or null (left out without
     * `nothing`), user_role only with USERDEFINED. @param {any} a @param {boolean} [nothing] @param {boolean} [alone] whether a person has the role, so that no organisation is needed
     */
    function actorRole(a, nothing, alone) {
      const organization = partyText(a, 'organization');
      if (!organization && !alone) throw new Error('organization is required: the name of the company or authority that answers for the model');
      const typed = partyText(a, 'role').toUpperCase().replace(/[\s_-]+/g, '');
      const role = typed === 'COMISSIONINGENGINEER' ? 'COMMISSIONINGENGINEER' : typed;  // IFC2X3's spelling
      if (role && !ROLES.includes(role)) throw new Error(`role must be ${either(ROLES)}, or null`);
      const userRole = partyText(a, 'user_role');
      if (role === 'USERDEFINED' && !userRole) throw new Error('role USERDEFINED needs user_role, the name of the role');
      if (userRole && role !== 'USERDEFINED') throw new Error('user_role goes with role USERDEFINED; leave it null for a role of the list');
      return Object.assign({ organization: organization || null }, role || nothing ? { role: role || null } : {}, userRole ? { user_role: userRole } : {});
    }
    /**
     * The operation set_responsible_party, checked, in the shape the wheel reads (recommendation 8 of the study of the IFC and BCF
     * guidelines): organization required, role a value of ROLES or null, user_role only with USERDEFINED, and designation and
     * contact_role only when given. contact_person, a person's name, is taken only from the person's own form (`person`), never
     * from the AI. A message never quotes what was sent.
     * @param {any} a @param {{person?: boolean}} [options]
     */
    function partyOp(a, options = {}) {
      const clean = (key) => partyText(a, key);
      const op = Object.assign({ tool: 'set_responsible_party' }, actorRole(a, true));
      for (const key of ['designation', 'contact_role']) { const v = clean(key); if (v) op[key] = v; }
      // A name sets the contact person, '' removes it, and leaving it out keeps the one the party has (python/ op_set_responsible_party).
      const person = clean('contact_person');
      if (person && !options.person) throw new Error('contact_person is not taken here: a person\'s name is personal data that only the person enters, in the model\'s form');
      if (options.person && (person || a.contact_person === '')) op.contact_person = person;
      return op;
    }
    /** A party's role in the person's language: the role's own name for USERDEFINED, '' without one. @param {{role?: string|null, user_role?: string, userRole?: string}} p */
    function partyRole(p) {
      if (!p || !p.role) return '';
      if (p.role === 'USERDEFINED') return String(p.user_role || p.userRole || '') || t('party.role.userdefined');
      return ROLES.includes(p.role) ? t('party.role.' + p.role.toLowerCase()) : p.role;
    }
    /**
     * Classes change_class never makes (catalogue 1.26.0): the spatial structure and the features the core refuses by name, so the
     * AI hears it before the person approves; the core checks the rest against the schema (a concrete class of IfcElement).
     */
    const NOT_ELEMENTS = /^Ifc(Project|Site|Building|BuildingStorey|Space|SpatialZone|ExternalSpatialElement|Facility|FacilityPart|Bridge|Road|Railway|MarineFacility|OpeningElement|OpeningStandardCase|VoidingFeature|ProjectionElement|SurfaceFeature|EarthworksCut|[A-Za-z]*Type)$/;
    /** An IFC class or measure as IFC spells it, and a PredefinedType's value. */
    const IFC_CLASS = /^Ifc[A-Za-z]+$/;
    const ENUM_VALUE = /^[A-Z0-9_]+$/;
    /** define_pset_template's TemplateType (IfcPropertySetTemplateTypeEnum, the core's TEMPLATE_TYPES); null is the first. */
    const TEMPLATE_TYPES = ['PSET_TYPEDRIVENOVERRIDE', 'PSET_OCCURRENCEDRIVEN', 'PSET_TYPEDRIVENONLY'];
    /** A description's length in define_pset_template (the catalogue's maxLength; IfcText has none). */
    const DESCRIPTION = 1000;
    /** set_attributes's fields and the attributes they set (the core's ATTRIBUTE_FIELDS). */
    const ATTRIBUTES = { name: 'Name', description: 'Description', long_name: 'LongName', object_type: 'ObjectType', tag: 'Tag' };
    /**
     * change_class (catalogue 1.26.0): ids, ifc_class a class of IfcElement as IFC spells it (never a type, the spatial structure or a
     * feature), predefined_type in capitals or null (kept on the step, as the catalogue's examples), object_type only when given and
     * then with USERDEFINED or no predefined_type, and detach only when true. The core checks the class against the schema, the
     * predefined type against its enumeration and the elements' types.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function changeClassOp(cs, a) {
      const cls = given(a.ifc_class) ? String(a.ifc_class).trim() : '';
      if (!cls) throw new Error('ifc_class is required: the class the elements become, such as IfcDoor');
      if (cls.length > TEXT || !IFC_CLASS.test(cls)) throw new Error('ifc_class is an IFC class as IFC spells it, such as IfcDoor or IfcMember');
      // Since catalogue 1.119.0 a type may be given a class too, named as the element's or its own.
      if (NOT_ELEMENTS.test(cls.replace(/Type$/, ''))) throw new Error('ifc_class must be a building element\'s class (IfcElement) or its type\'s, never an opening or another feature, nor a site, building, storey or space; a type changes its class with the elements it types');
      const op = { tool: 'change_class', ids: idList(cs, a.ids), ifc_class: cls, predefined_type: null };
      if (given(a.predefined_type)) {
        const predefined = String(a.predefined_type).trim().toUpperCase();
        if (predefined.length > TEXT || !ENUM_VALUE.test(predefined)) throw new Error('predefined_type is a value of the class\'s PredefinedType in capitals, such as BRACE or GATE, or null');
        op.predefined_type = predefined;
      }
      if (given(a.object_type)) {
        if (op.predefined_type && op.predefined_type !== 'USERDEFINED') throw new Error('object_type names a user-defined type: it goes with predefined_type USERDEFINED or null');
        op.object_type = String(a.object_type).trim().slice(0, TEXT);
      } else if (op.predefined_type === 'USERDEFINED') throw new Error('predefined_type USERDEFINED needs object_type, the name of the user-defined type');
      if (a.detach !== undefined && a.detach !== null && typeof a.detach !== 'boolean') throw new Error('detach must be true, false or null');
      if (a.detach === true) op.detach = true;
      return op;
    }
    /**
     * define_pset_template (catalogue 1.26.0): a set of the project's own, never Pset_ or Qto_, with 1 to template_properties
     * properties {name, description, measure, values}, each name once, a list of values only for IfcLabel (null: IfcLabel), and
     * applicable_entity, template_type and library as given or null. Every field stays on the step, null when not given, as the
     * catalogue's example; the core checks the classes and the measures against the schema.
     * @param {any} a
     */
    function psetTemplateOp(a) {
      const most = LIMITS.template_properties;
      const setName = given(a.name) ? String(a.name).trim() : '';
      if (!setName) throw new Error('name is required: the property set\'s name, such as SE-ACME-42_Cleaning');
      if (setName.length > TEXT) throw new Error(`name is at most ${TEXT} characters`);
      if (standardSet(setName)) throw new Error('names that start with Pset_ or Qto_ are buildingSMART\'s own sets: name a set of your own country-origin-project_Name, such as SE-ACME-42_Cleaning');
      const description = (v, where) => {
        if (v === null || v === undefined) return null;
        if (typeof v !== 'string') throw new Error(`${where} is a text or null`);
        return v.trim().slice(0, DESCRIPTION);
      };
      let applies = null;
      if (given(a.applicable_entity)) {
        const list = a.applicable_entity;
        if (!Array.isArray(list) || !list.length || list.length > 50) throw new Error('applicable_entity is a list of 1 to 50 classes, such as ["IfcSpace"] or ["IfcDoor/GATE"], or null for every object');
        applies = list.map((x, i) => {
          const entry = typeof x === 'string' ? x.trim() : '';
          const [cls, pre, more] = entry.split('/');
          if (more !== undefined || entry.length > TEXT || !IFC_CLASS.test(cls) || (pre !== undefined && !/^[A-Za-z0-9_]+$/.test(pre))) throw new Error(`applicable_entity ${i + 1} is a class, such as IfcSpace, or a class with its PredefinedType, such as IfcDoor/GATE`);
          return pre === undefined ? cls : `${cls}/${pre.toUpperCase()}`;
        });
      }
      let templateType = null;
      if (given(a.template_type)) {
        templateType = String(a.template_type).trim().toUpperCase();
        if (!TEMPLATE_TYPES.includes(templateType)) throw new Error(`template_type must be ${either(TEMPLATE_TYPES)}, or null for ${TEMPLATE_TYPES[0]}`);
      }
      const library = text(a, 'library');
      if (!Array.isArray(a.properties) || !a.properties.length || a.properties.length > most) throw new Error(`properties is a list of 1 to ${most} {name, description, measure, values}`);
      const names = new Set();
      const properties = a.properties.map((p, i) => {
        const which = `property ${i + 1}`;
        if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).some((k) => !['name', 'description', 'measure', 'values'].includes(k))) throw new Error(`${which} is an object {name, description, measure, values}`);
        const propName = given(p.name) ? String(p.name).trim() : '';
        if (!propName || propName.length > TEXT || names.has(propName.toLowerCase())) throw new Error(`${which} needs a name of 1 to ${TEXT} characters that no other property of the set has`);
        names.add(propName.toLowerCase());
        const measure = given(p.measure) ? String(p.measure).trim() : null;
        if (measure !== null && (measure.length > TEXT || !IFC_CLASS.test(measure))) throw new Error(`${which}: measure is an IFC measure, such as IfcLabel, IfcBoolean or IfcLengthMeasure, or null for IfcLabel`);
        let values = null;
        if (p.values !== null && p.values !== undefined) {
          if (measure !== null && measure.toLowerCase() !== 'ifclabel') throw new Error(`${which}: a list of values is of IfcLabel; give measure IfcLabel or null`);
          if (!Array.isArray(p.values) || !p.values.length || p.values.length > most) throw new Error(`${which}: values is a list of 1 to ${most} texts, or null`);
          values = p.values.map((v) => (typeof v === 'string' ? v.trim() : ''));
          if (values.some((v) => !v || v.length > TEXT) || new Set(values.map((v) => v.toLowerCase())).size !== values.length) throw new Error(`${which}: the values are texts of 1 to ${TEXT} characters, each once`);
        }
        return { name: propName, description: description(p.description, `${which}: description`), measure, values };
      });
      return { tool: 'define_pset_template', name: setName, description: description(a.description, 'description'), applicable_entity: applies, template_type: templateType, library, properties };
    }
    /**
     * set_attributes (catalogue 1.26.0): 1 to max_ids items {id, name, description, long_name, object_type, tag}, each with at least
     * one attribute given; a text of at most attribute_length characters sets it ("" clears it) and null keeps it. Each item keeps
     * the fields it gives, null included, as the catalogue's example; the core refuses an attribute the object lacks.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function attributesOp(cs, a) {
      const list = a.items;
      const most = LIMITS.attribute_length;
      if (!Array.isArray(list) || !list.length) throw new Error('items must be a list of {id, name, description, long_name, object_type, tag}');
      if (list.length > MAX_IDS) throw new Error(`at most ${MAX_IDS} items in one step`);
      const items = list.map((item, i) => {
        const which = `item ${i + 1}`;
        if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`${which} is an object {id, name, description, long_name, object_type, tag}`);
        if (Object.keys(item).some((k) => k !== 'id' && !(k in ATTRIBUTES))) throw new Error(`${which}: only id, ${Object.keys(ATTRIBUTES).join(', ')} are set here; properties go with set_properties`);
        const out = { id: idOrRef(cs, item.id, 'items') };
        for (const key of Object.keys(ATTRIBUTES)) {
          if (!(key in item) || item[key] === undefined) continue;
          const v = item[key];
          if (v !== null && (typeof v !== 'string' || v.trim().length > most)) throw new Error(`${which}: ${key} is a text of at most ${most} characters, "" to clear it or null to keep it`);
          out[key] = v === null ? null : v.trim();
        }
        if (!Object.keys(ATTRIBUTES).some((key) => typeof out[key] === 'string')) throw new Error(`${which} gives no attribute to set`);
        return out;
      });
      return { tool: 'set_attributes', items };
    }
    /** An attribute's name as IFC spells it (Name, ObjectPlacement, Coordinates …), for set_entity_attributes. */
    const ATTRIBUTE_NAME = /^[A-Z][A-Za-z0-9_]{0,63}$/;
    /**
     * set_entity_attributes (catalogue 1.44.0, core 1.51.0): id, any instance of the file by its STEP id, GlobalId or ref; attributes,
     * 1 or more of its explicit attributes by IFC's name, each a value in the JSON form of a STEP value (entityValue) or null for $.
     * This checks the form, the texts' length and characters, the refs and the count (max_entity_values); the core checks each value
     * against the attribute's type in the file's schema, refuses what the class lacks, and refuses a step that breaks a rule of the
     * schema that held before it (WHERE, global, UNIQUE, INVERSE). GlobalId never changes.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function entityAttributesOp(cs, a) {
      if (a.id === null || a.id === undefined || a.id === '') throw new Error('id is required: the STEP id, GlobalId or ref of the instance');
      const id = idOrRef(cs, a.id, 'id');
      const list = a.attributes;
      if (!list || typeof list !== 'object' || Array.isArray(list) || !Object.keys(list).length) throw new Error('attributes is an object of 1 or more of the instance\'s attributes by name, each with its value, such as {"Name": "Wall A"}');
      const count = { n: 0 };
      const attributes = {};
      for (const [name, v] of Object.entries(list)) {
        if (!ATTRIBUTE_NAME.test(name)) throw new Error(`${name} is no attribute's name: give IFC's, such as Name, ObjectPlacement or Coordinates`);
        if (name === 'GlobalId') throw new Error('GlobalId never changes');
        attributes[name] = v === null || v === undefined ? null : entityValue(cs, v, name, count);
      }
      return { tool: 'set_entity_attributes', id, attributes };
    }
    /**
     * A value of set_entity_attributes checked for its form: a number, a text of at most entity_text_length characters, true or false,
     * "UNKNOWN", {enum}, {ref} (an id, a GlobalId or a ref of this change set), a list (no null in it) or {type, value} in a select.
     * Each value, list and item counts once, a typed value as its value (the core's count). @param {any} v @param {string} where @param {{n: number}} count
     */
    function entityValue(cs, v, where, count) {
      if (++count.n > LIMITS.max_entity_values) throw new Error(`at most ${LIMITS.max_entity_values} values in one step, each list and each of its items counted`);
      if (v === null || v === undefined) throw new Error(`${where}: a list holds no $ (null)`);
      if (typeof v === 'boolean') return v;
      if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error(`${where} must be a finite number`); return v; }
      if (typeof v === 'string') {
        if (v.length > LIMITS.entity_text_length) throw new Error(`${where} is a text of at most ${LIMITS.entity_text_length} characters`);
        // ISO 10303-21 carries no U+0000, and a lone surrogate is no character (the core refuses both too).
        if (/\u0000|[\ud800-\udbff](?![\udc00-\udfff])|(?:^|[^\ud800-\udbff])[\udc00-\udfff]/.test(v)) throw new Error(`${where} is a text without U+0000 or a lone surrogate, which ISO 10303-21 cannot carry`);
        return v;
      }
      if (Array.isArray(v)) return v.map((x, i) => entityValue(cs, x, `${where}[${i}]`, count));
      const keys = v && typeof v === 'object' ? Object.keys(v).sort().join(',') : '';
      if (keys === 'enum') {
        if (typeof v.enum !== 'string' || !ENUM_VALUE.test(v.enum)) throw new Error(`${where}: an enumeration's value is a text in capitals, such as {"enum": "PARTIAL"}`);
        return { enum: v.enum };
      }
      if (keys === 'ref') return { ref: idOrRef(cs, v.ref, `${where}'s ref`) };
      if (keys === 'type,value') {
        if (typeof v.type !== 'string' || !IFC_CLASS.test(v.type)) throw new Error(`${where}: a typed value names its IFC type, such as {"type": "IfcLabel", "value": "EI 60"}`);
        count.n--;
        return { type: v.type, value: entityValue(cs, v.value, `${where} (${v.type})`, count) };
      }
      throw new Error(`${where}: a value is a number, a text, true or false, "UNKNOWN", {"enum": "VALUE"}, {"ref": id}, a list [...], {"type": "IfcLabel", "value": …} or null`);
    }
    /**
     * create_assembly (catalogue 1.27.0): ids, the parts; name, object_type and type_name texts or null; predefined_type a value of
     * IfcElementAssemblyTypeEnum in capitals or null, USERDEFINED with object_type. Every field stays on the step, null when not
     * given, as the catalogue's example; the core checks the parts (one storey, no other whole, no openings, doors or windows in
     * them) and the predefined type against the schema's enumeration.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function assemblyOp(cs, a) {
      const op = { tool: 'create_assembly', ids: idList(cs, a.ids), name: text(a, 'name'), predefined_type: null, object_type: text(a, 'object_type'), type_name: text(a, 'type_name') };
      if (given(a.predefined_type)) {
        const predefined = String(a.predefined_type).trim().toUpperCase();
        if (predefined.length > TEXT || !ENUM_VALUE.test(predefined)) throw new Error('predefined_type is a value of IfcElementAssemblyTypeEnum in capitals, such as BEAM_GRID, TRUSS or BRACED_FRAME, or null');
        op.predefined_type = predefined;
      }
      if (op.predefined_type === 'USERDEFINED' && !op.object_type) throw new Error('predefined_type USERDEFINED needs object_type, the name of the user-defined kind of assembly');
      const storey = text(a, 'storey'); if (storey) op.storey = storey;  // the one it stands in, when its parts lie in several (catalogue 1.62.0)
      return op;
    }
    /**
     * array_elements (catalogue 1.27.0): ids; count the elements in the row, the original included, a whole number from 2 to
     * max_array; dx, dy, dz the step in metres (null: 0), not all 0; at most max_ids copies in one step; assembly an
     * IfcElementAssembly's id, GlobalId or ref, or null (kept on the step, as the catalogue's example).
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function arrayOp(cs, a) {
      const ids = idList(cs, a.ids);
      const most = LIMITS.max_array;
      if (!Number.isInteger(a.count) || a.count < 2 || a.count > most) throw new Error(`count is the elements in the row, the original included: a whole number from 2 to ${most}`);
      const op = { tool: 'array_elements', ids, count: a.count, dx: number(a, 'dx', { fallback: 0 }), dy: number(a, 'dy', { fallback: 0 }), dz: number(a, 'dz', { fallback: 0 }), assembly: null };
      if (Math.hypot(op.dx, op.dy, op.dz) < 0.001) throw new Error('the step dx, dy, dz is 0, so the copies would lie on the elements: give the distance from one to the next in metres');
      if ((op.count - 1) * ids.length > MAX_IDS) throw new Error(`at most ${MAX_IDS} copies in one step; this row makes ${(op.count - 1) * ids.length}`);
      if (given(a.assembly)) op.assembly = idOrRef(cs, a.assembly, 'assembly');
      return op;
    }
    /**
     * The step that made a ref of this change set, by its tool, or null for an id or GlobalId, and for a ref that a change_class of
     * the change set gives another class, which only the core can read.
     * @param {{ops: any[]}} cs @param {any} id @returns {string|null}
     */
    function madeBy(cs, id) {
      const def = stepOf(cs, id);
      if (!def || cs.ops.some((op) => op.tool === 'change_class' && (op.ids || []).includes(id))) return null;
      return def.tool;
    }
    /**
     * create_coverings (catalogue 1.28.0, 1.29.0): ids, the spaces (FLOORING, CEILING), walls (CLADDING) or slabs (INSULATION,
     * MEMBRANE) to cover, none twice; predefined_type one of COVERING_KINDS or null for the type's; type a covering type (a
     * define_type covering's ref, checked here with its layers' thickness and kind, or a type's id or GlobalId, which the core checks)
     * or null; thickness required without a type, at most max_layers_thickness; height for CEILING and CLADDING, at most max_depth;
     * side left or right for CLADDING, top or bottom for INSULATION and MEMBRANE; base and top for CLADDING, metres above the wall's
     * storey within max_depth, top at least 0.01 m above base and not with height. Every field up to name stays on the step, null when
     * not given, and base and top only when given, as the catalogue's examples; a ref per space, wall or slab, in their order. With a
     * type of the model the kind is the core's to read, so the fields that depend on it are left to the core.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function coveringsOp(cs, a) {
      const ids = idList(cs, a.ids);
      if (new Set(ids.map(String)).size !== ids.length) throw new Error('ids must not name a space, a wall or a slab twice');
      let kind = null;
      if (given(a.predefined_type)) {
        kind = String(a.predefined_type).trim().toUpperCase();
        if (!COVERING_KINDS.includes(kind)) throw new Error(`predefined_type must be ${either(COVERING_KINDS)}: FLOORING and CEILING cover spaces, CLADDING covers walls or a space's walls, INSULATION and MEMBRANE cover slabs; or null for the type's`);
      }
      const op = { tool: 'create_coverings', ids, predefined_type: kind, type: null, thickness: null, height: null, side: null, name: text(a, 'name') };
      let layers = null;
      if (given(a.type)) {
        const ref = idOrRef(cs, a.type, 'type');
        const def = stepOf(cs, ref);
        if (def && !appended(def)) {
          if (def.tool !== 'define_type') throw new Error(`type ${ref} is not a type; give the ref of a define_type covering step, or a covering type's id or GlobalId`);
          if (def.kind !== 'covering') throw new Error(`type ${ref} is a ${def.kind} type; create_coverings takes a covering type`);
          const own = def.predefined_type || '';
          if (!kind && !COVERING_KINDS.includes(own)) throw new Error(`type ${ref} is ${own || 'NOTDEFINED'}, so give predefined_type ${either(COVERING_KINDS)}`);
          if (kind && own && own !== 'NOTDEFINED' && own !== kind) throw new Error(`type ${ref} is a covering of ${own}, not ${kind}; give a type of ${kind} or leave predefined_type null`);
          kind = kind || own;
          layers = layersThickness(def.layers || []) || null;
        }
        op.type = ref;
      } else if (!kind) throw new Error(`predefined_type is required without a type: ${either(COVERING_KINDS)}`);
      const onSlab = SLAB_COVERINGS.includes(kind); // INSULATION also goes round pipes and ducts from core 1.92.0, which knows which the ids are.
      const thickness = number(a, 'thickness', { required: !op.type, positive: true });
      if (thickness !== null && layers !== null && Math.abs(thickness - layers) > 0.0005) throw new Error(`thickness ${fmt(thickness)} m differs from the ${fmt(layers)} m of the layers of type ${op.type}; leave thickness null`);
      if (thickness !== null && thickness > LIMITS.max_layers_thickness) throw new Error(`thickness is at most ${fmt(LIMITS.max_layers_thickness)} m`);
      op.thickness = thickness;
      op.height = number(a, 'height', { positive: true });
      if (op.height !== null && kind === 'FLOORING') throw new Error('a flooring lies on the space\'s floor; height is for CEILING (its underside above the floor) and CLADDING');
      if (op.height !== null && onSlab) throw new Error(`${kind} lies on the slab's face; height is for CEILING (its underside above the floor) and CLADDING`);
      if (op.height !== null && op.height > LIMITS.max_depth) throw new Error(`height is at most ${fmt(LIMITS.max_depth)} m`);
      if (given(a.side)) {
        const side = String(a.side).trim().toLowerCase();
        if (onSlab) { if (side !== 'top' && side !== 'bottom') throw new Error(`side is top or bottom for ${kind}: the face of the slab it lies on, or null for its top`); }
        else if (kind === 'CLADDING') { if (side !== 'left' && side !== 'right') throw new Error('side must be left or right, seen from the wall\'s start toward its end, or null for its outer face'); }
        else if (kind) throw new Error('side is left or right for CLADDING and top or bottom for INSULATION and MEMBRANE; leave it null for a flooring or a ceiling');
        else if (!['left', 'right', 'top', 'bottom'].includes(side)) throw new Error('side must be left or right for CLADDING, top or bottom for INSULATION and MEMBRANE, or null');
        op.side = side;
      }
      // base and top (catalogue 1.29.0): a cladding between two levels above the wall's storey, on the step only when given.
      const levels = { base: number(a, 'base'), top: number(a, 'top') };
      if (levels.base !== null || levels.top !== null) {
        if (kind && kind !== 'CLADDING') throw new Error('base and top are for CLADDING only: the levels, metres above the wall\'s storey, between which it covers the wall');
        if (levels.top !== null && op.height !== null) throw new Error('give top or height, not both: top is the cladding\'s upper edge above the storey, height its height from its base');
        if ([levels.base, levels.top].some((v) => v !== null && Math.abs(v) > LIMITS.max_depth)) throw new Error(`base and top are at most ${fmt(LIMITS.max_depth)} m from the storey`);
        if (levels.base !== null && levels.top !== null && levels.top - levels.base < 0.01) throw new Error('top must lie at least 0.01 m above base');
        if (levels.base !== null) op.base = levels.base;
        if (levels.top !== null) op.top = levels.top;
      }
      // A ref of this change set must name the host the kind covers: a space for FLOORING and CEILING, a wall for CLADDING, a slab
      // for INSULATION and MEMBRANE; a roof's ref names the IfcRoof, whose slabs are named by their ids or GlobalIds.
      const hosts = kind === 'CLADDING' ? 'CLADDING covers walls or a space\'s walls' : onSlab ? `${kind} covers slabs` : `${kind} covers spaces`;
      for (const id of ids) {
        const tool = kind ? madeBy(cs, id) : null;
        if (!tool) continue;
        const what = WALL_STEPS.includes(tool) ? 'wall' : tool === 'create_spaces' || tool === 'split_space' ? 'space' : tool === 'create_slab' || tool === 'split_slab' ? 'slab' : tool === 'create_roof' ? 'roof' : null;
        if (!what || (what === 'wall' && kind === 'CLADDING') || (what === 'space' && !onSlab) || (what === 'slab' && onSlab)) continue;
        if (what === 'roof' && onSlab) throw new Error(`${id} is a roof; ${kind} covers its roof slabs (IfcSlab), named by their ids or GlobalIds`);
        throw new Error(`${id} is a ${what}; ${hosts}`);
      }
      return op;
    }
    /** The tools whose refs name no slab: an opening is cut in a slab (create_slab_opening), a roof's slabs by their ids. */
    const NOT_SLAB = [...WALL_STEPS, ...TYPE_STEPS, 'create_spaces', 'split_space', 'create_opening', 'fill_wall_opening', 'create_slab_opening', 'create_coverings', 'create_footings', 'create_separation_line',
      'create_alignment', 'create_terrain', 'create_building', 'create_existing_building', 'create_property_line', 'copy_building', 'create_site', 'create_grid', 'create_dimension', 'create_line', 'create_annotation', 'create_surface_feature', 'create_pavement', 'create_surface_layer', 'split_along', 'create_spatial', 'create_group', 'create_port', 'create_geographic_element', ...writePlanning.CREATES, ...writeAnalysis.CREATES, ...writeRuns.CREATES.filter((x) => x !== 'append_element'), 'add_classification'];
    /**
     * create_slab_opening (catalogue 1.29.0): slab_id an IfcSlab's id, GlobalId or ref (a roof's ref names the IfcRoof, so its
     * slabs are named by their ids); outline, at least three different [x, y] corners and at most max_outline, or at with width and
     * length, both above zero; depth null (through the slab) or above zero (a recess, which the core keeps inside the slab's
     * thickness); side top or bottom, only with depth. Every field stays on the step, null when not given, as the catalogue's examples.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function slabOpeningOp(cs, a) {
      if (!given(a.slab_id)) throw new Error('slab_id is required: the ref, GlobalId or id of the slab (IfcSlab, a roof\'s slab too)');
      const slab = idOrRef(cs, a.slab_id, 'slab_id');
      const tool = madeBy(cs, slab);
      if (tool === 'create_roof') throw new Error(`slab_id ${slab} is a roof; name the roof slab (IfcSlab ROOF) the opening goes through by its id or GlobalId`);
      if (tool && NOT_SLAB.includes(tool)) throw new Error(`slab_id ${slab} is not a slab; an opening in a wall is create_opening's`);
      const op = { tool: 'create_slab_opening', slab_id: slab, outline: null, at: null, width: null, length: null, depth: null, side: null, name: text(a, 'name') };
      const round = number(a, 'diameter', { positive: true });
      if (round !== null && given(a.stair)) throw new Error('an opening over a stair is made after the stair: leave diameter null');
      if (partsOps.stairway(cs, a, op, wholeRef)) return op;
      if (round !== null) {
        // Catalogue 1.76.0: a true circle, at its centre.
        if (given(a.outline) || given(a.width) || given(a.length)) throw new Error('a round opening takes at, its centre, and diameter: leave outline, width and length null');
        if (!given(a.at)) throw new Error('at is required: the centre of the round opening');
        op.at = point(a.at, 'at');
        op.diameter = round;
      } else if (given(a.outline)) {
        if (given(a.at) || given(a.width) || given(a.length)) throw new Error('give outline, or at with width and length, not both');
        if (!Array.isArray(a.outline)) throw new Error('outline must be at least three [x, y] points in metres in the storey\'s plane');
        op.outline = corners(a.outline.map((p) => corner(p, 'outline')));
        if (new Set(op.outline.map((p) => p.join(','))).size < 3) throw new Error('an outline needs at least three different corners');
        if (op.outline.length > MAX_OUTLINE) throw new Error(`an outline has at most ${MAX_OUTLINE} corners`);
      } else {
        if (!given(a.at)) throw new Error('give outline, or at (the corner of the least x and y) with width along x and length along y');
        op.at = point(a.at, 'at');
        op.width = number(a, 'width', { required: true, positive: true });
        op.length = number(a, 'length', { required: true, positive: true });
      }
      op.depth = number(a, 'depth', { positive: true });
      if (given(a.side)) {
        const side = String(a.side).trim().toLowerCase();
        if (op.depth === null) throw new Error('side is the face a recess is cut from: give depth too, or leave side null for an opening through the slab');
        if (side !== 'top' && side !== 'bottom') throw new Error('side is top or bottom, the face of the slab the recess is cut from, or null for its top');
        op.side = side;
      }
      return op;
    }
    /**
     * update_type_from_element (catalogue 1.115.0): id the occurrence that its type of parts becomes like, its id, GlobalId or ref. What it is
     * and whether it differs is the file's to say, so the core refuses the rest. @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function typeFollowOp(cs, a) {
      if (!given(a.id)) throw new Error('id is required: the ref, GlobalId or id of the occurrence that its type becomes like');
      const id = idOrRef(cs, a.id, 'id'); const tool = madeBy(cs, id);
      if (tool && TYPE_STEPS.includes(tool)) throw new Error(`${id} is a type: name one of its occurrences`);
      const op = { tool: 'update_type_from_element', id }; if (given(a.type)) op.type = idOrRef(cs, a.type, 'type');
      return op;
    }
    /**
     * create_type (catalogue 1.119.0): a type with a name and a class alone, before it has a form; ifc_class an element's or a type's class, null
     * when it is not known, predefined_type and object_type as change_class has them. The core checks the class and that the name is free.
     * @param {any} a
     */
    function createTypeOp(a) {
      const op = { tool: 'create_type', name: text(a, 'name', { required: true }) }; const cls = given(a.ifc_class) ? String(a.ifc_class).trim() : '';
      if (cls && (cls.length > TEXT || !IFC_CLASS.test(cls))) throw new Error('ifc_class is an IFC class as IFC spells it, such as IfcDoor or IfcSignType, or null');
      if (cls) op.ifc_class = cls;
      if (given(a.predefined_type)) op.predefined_type = text(a, 'predefined_type').trim().toUpperCase();
      for (const key of ['object_type', 'description']) if (given(a[key])) op[key] = text(a, key);
      if (op.object_type && op.predefined_type && op.predefined_type !== 'USERDEFINED') throw new Error('object_type names a user-defined type: it goes with predefined_type USERDEFINED or null');
      return op;
    }
    /**
     * move_origin (catalogue 1.119.0): id a type, or an element whose shape or parts are its own; point the new origin and x_axis and z_axis the
     * new axes, in the coordinates it has now, at least one of them. The core refuses what must keep its origin. @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function moveOriginOp(cs, a) {
      if (!given(a.id)) throw new Error('id is required: the ref, GlobalId or id of the type or the element whose origin is moved');
      const op = { tool: 'move_origin', id: idOrRef(cs, a.id, 'id') };
      for (const key of ['point', 'x_axis', 'z_axis']) if (given(a[key])) op[key] = vector3(a[key], key);
      for (const key of ['x_axis', 'z_axis']) if (op[key] && !op[key].some((/** @type {number} */ v) => v !== 0)) throw new Error(`${key} must point somewhere`);
      if (!op.point && !op.x_axis && !op.z_axis) throw new Error('give point, x_axis or z_axis');
      return op;
    }
    /**
     * set_type_solids (catalogue 1.121.0; axis, angle and cuts 1.125.0; edges 1.129.0): type a type, and its solids: those it has by keep, as they are or with what is
     * given changed, and new ones by their outline, plane and depth, or axis and angle, less their cuts, drawn the same way. The core refuses a type drawn in another way. @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function typeSolidsOp(cs, a) {
      if (!given(a.type)) throw new Error('type is required: the ref, GlobalId or id of the type to draw');
      if (!Array.isArray(a.solids) || !a.solids.length || a.solids.length > LIMITS.max_type_solids) throw new Error(`solids must be 1 to ${LIMITS.max_type_solids} solids {keep, outline, holes, point, x_axis, z_axis, depth, axis, angle, cuts, edges}; a type keeps at least one`);
      const FORM = ['outline', 'holes', 'point', 'x_axis', 'z_axis', 'depth', 'axis', 'angle']; const CUTS = /** @type {any} */ (LIMITS).max_type_cuts || 50; const kept = new Set();
      const one = (/** @type {any} */ s, /** @type {string} */ what, /** @type {string[]} */ KEYS) => {
        const out = /** @type {any} */ ({}); if (!s || typeof s !== 'object' || Array.isArray(s) || Object.keys(s).some((k) => !KEYS.includes(k))) throw new Error(`${what} must be {${KEYS.join(', ')}}`);
        const ring = (/** @type {any} */ v, /** @type {string} */ key) => { const pts = Array.isArray(v) ? corners(v.map((p) => corner(p, `${what}.${key}`))) : []; if (pts.length < 3 || pts.length > LIMITS.max_outline) throw new Error(`${what}.${key} must be 3 to ${LIMITS.max_outline} [x, y] corners in metres, in the solid's plane`); return pts; };
        if (given(s.keep)) { if (!Number.isInteger(s.keep) || s.keep < 0) throw new Error(`${what}.keep must be the number of a solid the type has now, from 0`); if (kept.has(s.keep)) throw new Error('solids names the same solid twice in keep; give the second one by its outline'); kept.add(s.keep); out.keep = s.keep; }
        if (given(s.outline)) out.outline = ring(s.outline, 'outline');
        if (given(s.holes)) { if (!Array.isArray(s.holes) || s.holes.length > LIMITS.max_section_holes) throw new Error(`${what}.holes must be at most ${LIMITS.max_section_holes} outlines`); out.holes = s.holes.map((/** @type {any} */ v) => ring(v, 'holes')); }
        for (const key of ['point', 'x_axis', 'z_axis']) if (given(s[key])) out[key] = vector3(s[key], `${what}.${key}`);
        for (const key of ['x_axis', 'z_axis']) if (out[key] && !out[key].some((/** @type {number} */ v) => v !== 0)) throw new Error(`${what}.${key} must point somewhere`);
        if (given(s.depth)) { if (!finite(s.depth) || s.depth < 0.0005 || s.depth > LIMITS.max_depth) throw new Error(`${what}.depth must be 0.0005 to ${LIMITS.max_depth} m`); out.depth = s.depth; }
        if (given(s.axis)) { if (!Array.isArray(s.axis) || s.axis.length !== 2 || !s.axis.every((/** @type {any} */ p) => Array.isArray(p) && p.length === 2 && p.every(finite)) || Math.hypot(s.axis[0][0] - s.axis[1][0], s.axis[0][1] - s.axis[1][1]) < 1e-6) throw new Error(`${what}.axis must be two different points [x, y] in metres, in the solid's plane`); out.axis = s.axis; }
        if (given(s.angle)) { if (!finite(s.angle) || s.angle < 0.1 || s.angle > 360) throw new Error(`${what}.angle must be 0.1 to 360 degrees`); out.angle = s.angle; }
        if (out.depth !== undefined && (out.axis || out.angle !== undefined)) throw new Error(`${what}: give depth to extrude the outline, or axis and angle to turn it, not both`);
        if (given(s.cuts)) { if (!Array.isArray(s.cuts) || s.cuts.length > CUTS) throw new Error(`${what}.cuts must be at most ${CUTS} {${FORM.join(', ')}}`); out.cuts = s.cuts.map((/** @type {any} */ c, /** @type {number} */ k) => one(c, `${what}.cuts[${k}]`, FORM)); }
        if (given(s.edges)) {
          if (!Array.isArray(s.edges) || !s.edges.length || s.edges.length > CUTS) throw new Error(`${what}.edges must be 1 to ${CUTS} {at, radius, bevel, sides, holes}`);
          if (out.axis) throw new Error(`${what}: a turned solid has no edges across an extrusion: round the corners of its outline instead`);
          out.edges = s.edges.map((/** @type {any} */ e, /** @type {number} */ k) => {
            const here = `${what}.edges[${k}]`; const EDGE = ['at', 'radius', 'bevel', 'sides', 'holes']; if (!e || typeof e !== 'object' || Object.keys(e).some((x) => !EDGE.includes(x))) throw new Error(`${here} must be {${EDGE.join(', ')}}`);
            if (given(e.at) && !['start', 'end', 'both'].includes(e.at)) throw new Error(`${here}: at must be end, start or both`);
            if (given(e.radius) === given(e.bevel)) throw new Error(`${here}: give radius, for a rounded edge, or bevel, for one cut at 45 degrees, one of the two`);
            const size = given(e.radius) ? e.radius : e.bevel; if (!finite(size) || size <= 0 || size > 100) throw new Error(`${here}: radius and bevel are metres, above 0`);
            if (given(e.sides) && (!Array.isArray(e.sides) || !e.sides.length || !e.sides.every((/** @type {any} */ n) => Number.isInteger(n) && n >= 0))) throw new Error(`${here}: sides must be numbers of the outline's sides, from 0`);
            if (given(e.holes) && typeof e.holes !== 'boolean') throw new Error(`${here}: holes is true, false or null`);
            return Object.fromEntries(EDGE.filter((x) => given(e[x])).map((x) => [x, e[x]]));
          });
        }
        if (out.keep === undefined && (!out.outline || out.depth === undefined && !out.axis)) throw new Error(`${what}: a new solid needs outline, its corners in the plane, and depth, or axis to be turned about`);
        return out;
      };
      const solids = a.solids.map((/** @type {any} */ s, /** @type {number} */ i) => one(s, `solids[${i}]`, ['keep'].concat(FORM, 'cuts', 'edges')));
      return { tool: 'set_type_solids', type: idOrRef(cs, a.type, 'type'), solids };
    }
    /**
     * define_type_from_element (catalogue 1.29.0): id an element's id, GlobalId or ref, name a text or null (the element's). A ref of
     * a type, a space or a slab's opening names no element, a wall or a slab of create_wall or create_slab keeps its own shape (with
     * a type it has one already, without one it has no layers), and an element made with a type has one: the core refuses all of
     * them. create_opening's refs are left to the core.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function typeFromElementOp(cs, a) {
      if (!given(a.id)) throw new Error('id is required: the ref, GlobalId or id of the element to make a type of');
      const id = idOrRef(cs, a.id, 'id');
      const tool = madeBy(cs, id);
      // create_opening's ref (its door or window, or the opening when it holds none) is left to the core, as the catalogue's
      // examples name one.
      if (tool && (TYPE_STEPS.includes(tool) || ['create_spaces', 'split_space', 'create_slab_opening', 'create_building', 'copy_building', 'create_property_line'].includes(tool))) throw new Error(`${id} is not a building element: a type is made from an element, not from a type, a space or an opening`);
      if (tool && (WALL_STEPS.includes(tool) || tool === 'create_slab' || tool === 'split_slab')) throw new Error(`${id} keeps its own shape, which IFC derives from material layers: give it a layered type with define_type and edit_element's type`);
      if (tool === 'create_element' && given(stepOf(cs, id).type)) throw new Error(`${id} has a type already; change_type gives it another`);
      return { tool: 'define_type_from_element', id, name: text(a, 'name') };
    }
    /**
     * create_separation_line (catalogue 1.29.0): storey a name or null (the lowest), start and end [x, y] at least min_wall_length
     * apart, name a text or null. Every field stays on the step, as the catalogue's example.
     * @param {any} a
     */
    function separationLineOp(a) {
      const start = point(a.start, 'start'); const end = point(a.end, 'end');
      if (Math.hypot(end[0] - start[0], end[1] - start[1]) < LIMITS.min_wall_length) throw new Error(`start and end must be at least ${fmt(LIMITS.min_wall_length)} m apart`);
      return { tool: 'create_separation_line', storey: text(a, 'storey'), start, end, name: text(a, 'name') };
    }
    /**
     * Whether a line of [x, y] points crosses or touches itself, as shapely's validity reads it: two segments that are not neighbours
     * meet, or two neighbours fold back along each other. closed: the last point joins the first.
     * @param {number[][]} pts @param {boolean} closed
     */
    function crossesItself(pts, closed) {
      const segs = [];
      for (let i = 0; i + 1 < pts.length; i++) segs.push([pts[i], pts[i + 1]]);
      if (closed && pts.length > 2) segs.push([pts[pts.length - 1], pts[0]]);
      const side = (a, b, c) => { const v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); return Math.abs(v) < 1e-12 ? 0 : Math.sign(v); };
      const within = (a, b, c) => Math.min(a[0], b[0]) - 1e-9 <= c[0] && c[0] <= Math.max(a[0], b[0]) + 1e-9 && Math.min(a[1], b[1]) - 1e-9 <= c[1] && c[1] <= Math.max(a[1], b[1]) + 1e-9;
      const meet = ([p, q], [r, s]) => {
        const o = [side(p, q, r), side(p, q, s), side(r, s, p), side(r, s, q)];
        if (o[0] !== o[1] && o[2] !== o[3]) return true;
        return (!o[0] && within(p, q, r)) || (!o[1] && within(p, q, s)) || (!o[2] && within(r, s, p)) || (!o[3] && within(r, s, q));
      };
      const n = segs.length;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const next = j === i + 1 || (closed && i === 0 && j === n - 1);
          if (!next) { if (meet(segs[i], segs[j])) return true; continue; }
          // Neighbours share a corner; they fold back when they lie on one line and turn round at it.
          const [a, b] = j === i + 1 ? [segs[i], segs[j]] : [segs[j], segs[i]];
          const u = [a[1][0] - a[0][0], a[1][1] - a[0][1]]; const v = [b[1][0] - b[0][0], b[1][1] - b[0][1]];
          if (!side(a[0], a[1], b[1]) && u[0] * v[0] + u[1] * v[1] < 0) return true;
        }
      }
      return false;
    }
    /** The area of a closed outline of [x, y] corners, in square metres. @param {number[][]} pts */
    const areaOf = (pts) => Math.abs(pts.reduce((sum, p, i) => { const q = pts[(i + 1) % pts.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    /**
     * A closed outline as the core reads it for cut_terrain, create_existing_building and create_property_line: three to max_outline
     * [x, y] corners in the project's plan, the closing corner dropped, not crossing itself and enclosing at least 0.01 × 0.01 m
     * (cut_terrain) or 0.01 m² (the others). A room's and a line's of the plot may have arcs (catalogue 1.86.0).
     * @param {any} v @param {string} key @param {number} least the least area in square metres @param {boolean} [bows]
     */
    function outlineOf(v, key, least, bows = false) {
      if (!Array.isArray(v) || v.length < 3) throw new Error(`${key} must be at least three [x, y] points in metres in the project's plan`);
      if (v.length > MAX_OUTLINE) throw new Error(`an outline has at most ${MAX_OUTLINE} corners`);
      const pts = corners(v.map((p) => (bows ? corner(p, key) : point(p, key)))); const line = arcs.chords(pts);
      if (new Set(line.map((p) => p.join(','))).size < 3 || crossesItself(line, true) || areaOf(line) < least) throw new Error(`the ${key} crosses itself or encloses no area`);
      return pts;
    }
    /**
     * create_terrain (catalogue 1.30.0): grid {origin, step, rows}, or points [[x, y, z]] with triangles [[i, j, k]], not both, as the
     * core's terrain_input checks them before it makes anything: a grid's step above zero and at most 100 m, at least two rows of as
     * many heights, at least two, each a number or null; the points and triangles within max_terrain_points and max_terrain_triangles,
     * every index a point's, no triangle on edge seen from above, and at least one triangle. Every field stays on the step, null when
     * not given, as the catalogue's examples. IFC2X3, which has no terrain, is the core's to refuse.
     * @param {any} a
     */
    function terrainOp(a) {
      const op = { tool: 'create_terrain', grid: null, points: null, triangles: null, name: text(a, 'name') };
      const most = LIMITS.max_terrain_points; const mostTriangles = LIMITS.max_terrain_triangles;
      const height = (z) => z === null || finite(z);
      if (given(a.grid)) {
        if (given(a.points) || given(a.triangles)) throw new Error('give a grid, or points with triangles, not both');
        const g = a.grid;
        if (typeof g !== 'object' || Array.isArray(g)) throw new Error('grid must be {origin: [x, y], step, rows}');
        const origin = point(g.origin, "grid's origin");
        const step = number(g, 'step', { required: true, positive: true });
        if (step > 100) throw new Error("a grid's step is at most 100 m");
        const rows = g.rows;
        if (!Array.isArray(rows) || rows.length < 2 || !rows.every(Array.isArray)) throw new Error('rows must be at least two rows of heights');
        const n = rows[0].length;
        if (n < 2 || rows.some((r) => r.length !== n)) throw new Error('every row must have as many heights, at least two');
        if (rows.length * n > most) throw new Error(`a terrain has at most ${most} points; this grid has ${rows.length * n}`);
        if (!rows.every((r) => r.every(height))) throw new Error('a height must be a number of metres, or null where the grid has none');
        // Two triangles a square, each only when its three corners have heights: the core's count.
        let triangles = 0;
        for (let i = 0; i + 1 < rows.length; i++) {
          for (let j = 0; j + 1 < n; j++) {
            const z = [rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]].map((v) => v !== null);
            if (z[0] && z[1] && z[2]) triangles++;
            if (z[0] && z[2] && z[3]) triangles++;
          }
        }
        if (triangles > mostTriangles) throw new Error(`a terrain has at most ${mostTriangles} triangles; this grid makes ${triangles}`);
        if (!triangles) throw new Error('the heights make no triangle: a grid needs a square of four heights, or three of a triangle');
        op.grid = { origin, step, rows: rows.map((r) => r.slice()) };
        return op;
      }
      if (!given(a.points) || !given(a.triangles)) throw new Error('give a grid {origin, step, rows}, or points [[x, y, z]] with triangles [[i, j, k]]');
      if (!Array.isArray(a.points) || !Array.isArray(a.triangles) || a.points.length < 3 || !a.triangles.length) throw new Error('points must be at least three [x, y, z] and triangles at least one [i, j, k]');
      if (a.points.length > most || a.triangles.length > mostTriangles) throw new Error(`a terrain has at most ${most} points and ${mostTriangles} triangles`);
      const points = a.points.map((p) => {
        if (!Array.isArray(p) || p.length !== 3 || !p.every(finite)) throw new Error('each point must be [x, y, z] in metres');
        return [p[0], p[1], p[2]];
      });
      const triangles = a.triangles.map((tri) => {
        if (!Array.isArray(tri) || tri.length !== 3 || !tri.every((i) => Number.isInteger(i) && i >= 0 && i < points.length)) throw new Error(`each triangle must be [i, j, k], three indices of points from 0 to ${points.length - 1}`);
        const [p, q, r] = tri.map((i) => points[i]);
        if (Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) < 1e-8) throw new Error(`triangle [${tri.join(', ')}] stands on edge seen from above (its points lie on a line or coincide)`);
        return [tri[0], tri[1], tri[2]];
      });
      op.points = points; op.triangles = triangles;
      return op;
    }
    /**
     * cut_terrain (catalogue 1.30.0): id a terrain, create_terrain's ref or the id or GlobalId of an IfcGeographicElement TERRAIN of
     * the model (which the core checks); outline a closed outline in the project's plan (outlineOf); level metres or null (take the
     * ground away). Whether the outline covers the terrain, or all of it, is the core's to read.
     * Since catalogue 1.31.0 slope (a gradient above zero and at most max_terrain_slope) or margin (metres above zero and at most
     * max_depth), not both and only with a level, shapes the ground round the level; within, a closed outline (outlineOf), ends that
     * band there, and keep, at most max_keep closed outlines, leaves the ground inside them as it is; both only with slope or margin.
     * Each of the four is on the step only when given, as the catalogue's examples.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function cutTerrainOp(cs, a) {
      if (!given(a.id)) throw new Error("id is required: create_terrain's ref, or the id or GlobalId of a terrain (IfcGeographicElement TERRAIN)");
      const id = idOrRef(cs, a.id, 'id');
      const tool = madeBy(cs, id);
      if (tool && tool !== 'create_terrain') throw new Error(`${id} is not a terrain: cut_terrain cuts the ground that create_terrain made, or a terrain of the model (IfcGeographicElement TERRAIN)`);
      const op = { tool: 'cut_terrain', id, outline: outlineOf(a.outline, 'outline', 1e-4), level: number(a, 'level') };
      const slope = number(a, 'slope', { positive: true, unit: 'a gradient, rise over run' });
      const margin = number(a, 'margin', { positive: true });
      if (slope !== null && margin !== null) throw new Error('give slope or margin, not both');
      if ((slope !== null || margin !== null) && op.level === null) throw new Error('slope and margin shape the ground round a level: give level too');
      if (slope !== null && slope > LIMITS.max_terrain_slope) throw new Error(`slope must be greater than 0 and at most ${fmt(LIMITS.max_terrain_slope)}`);
      if (margin !== null && margin > LIMITS.max_depth) throw new Error(`margin must be greater than 0 and at most ${fmt(LIMITS.max_depth)} m`);
      if ((given(a.within) || given(a.keep)) && slope === null && margin === null) throw new Error('within and keep bound the band that slope or margin shapes: give one of them too');
      if (slope !== null) op.slope = slope;
      if (margin !== null) op.margin = margin;
      if (given(a.within)) op.within = outlineOf(a.within, 'within', 1e-4);
      if (given(a.keep)) {
        if (!Array.isArray(a.keep) || a.keep.length > LIMITS.max_keep) throw new Error(`keep must be a list of at most ${LIMITS.max_keep} closed outlines, each at least three [x, y] points`);
        if (a.keep.length) op.keep = a.keep.map((ring) => outlineOf(ring, 'keep', 1e-4));
      }
      if (given(a.earthworks) && a.earthworks !== false) {
        if (a.earthworks !== true) throw new Error('earthworks must be true, false or null');
        if (op.level === null) throw new Error('earthworks are the volumes cut and filled to a level: give level too');
        op.earthworks = true;
      }
      return op;
    }
    /**
     * The buildings this change set names already, in small letters: create_building's and copy_building's, and create_existing_building's
     * own (building true or null; false and a building named make none). @param {{ops: any[]}} cs
     */
    const buildingsOf = (cs) => many.each(cs.ops).filter((op) => op.tool === 'create_building' || op.tool === 'copy_building'
      || (op.tool === 'create_existing_building' && (op.building === null || op.building === undefined || op.building === true))).map((op) => String(op.name).trim().toLowerCase());
    /**
     * A building's name for create_building and create_existing_building: required, without a slash (a storey of a building is named
     * building/storey) and not one that this change set gives another building already; the model's own buildings are the core's.
     * @param {{ops: any[]}} cs @param {any} a @param {boolean} own whether the name is a building's @param {string} what the thing named
     */
    function buildingName(cs, a, own, what) {
      const name = given(a.name) ? String(a.name).trim().slice(0, TEXT) : '';
      if (!name) throw new Error(`${what} needs a name`);
      if (own && name.includes('/')) throw new Error("a building's name cannot have a slash, which names a storey as building/storey");
      if (own && buildingsOf(cs).includes(name.toLowerCase())) throw new Error(`this change set makes a building named ${name} already; give the new one another name`);
      return name;
    }
    /**
     * create_storeys_and_grid's building (catalogue 1.30.0): a create_building ref, an IfcBuilding's id or GlobalId, or its name. A
     * ref of create_existing_building names its volume, not its building, and a ref of any other step names no building. Since
     * catalogue 1.31.0 a copy_building ref names a building too, and the same reading names the building that copy_building copies
     * and that create_existing_building adds a volume to. @param {{ops: any[], refs: number}} cs @param {any} v @param {string} [key]
     */
    function buildingRef(cs, v, key = 'building') {
      if (Number.isInteger(v) || (typeof v === 'string' && REF.test(v.trim()))) {
        const ref = idOrRef(cs, typeof v === 'string' ? v.trim() : v, key);
        const tool = madeBy(cs, ref);
        if (tool === 'create_existing_building') throw new Error(`${key} ${ref} is the volume of an existing building, not its IfcBuilding; name that building by its name`);
        // A building create_spatial makes (catalogue 1.42.0) is one too.
        const spatialBuilding = tool === 'create_spatial' && (stepOf(cs, ref) || {}).ifc_class === 'IfcBuilding';
        if (tool && tool !== 'create_building' && tool !== 'copy_building' && !spatialBuilding) throw new Error(`${key} ${ref} is not a building; give the ref of a create_building or copy_building step, or a building's name, GlobalId or id`);
        return ref;
      }
      if (typeof v !== 'string') throw new Error(`${key} is a building's name, GlobalId or id, or the ref of a create_building or copy_building step`);
      return v.trim().slice(0, TEXT);
    }
    /**
     * create_building (catalogue 1.30.0): name (buildingName), long_name and description texts or null, at [x, y] or null (the
     * origin), elevation metres within max_depth of the project's zero or null, rotation degrees or null. Every field stays on the
     * step, null when not given, as the catalogue's example.
     * @param {{ops: any[]}} cs @param {any} a
     */
    function buildingOp(cs, a) {
      const op = { tool: 'create_building', name: buildingName(cs, a, true, 'a building'), long_name: text(a, 'long_name'), description: text(a, 'description'),
        at: given(a.at) ? point(a.at, 'at') : null, elevation: number(a, 'elevation'), rotation: number(a, 'rotation', { unit: 'degrees' }) };
      if (op.elevation !== null && Math.abs(op.elevation) > LIMITS.max_depth) throw new Error(`elevation must be at most ${fmt(LIMITS.max_depth)} m above or below the project's zero`);
      // The site the building goes into (catalogue 1.39.0), on the step only when given, so that older change sets keep their form.
      if (given(a.site)) op.site = placeRef(cs, a.site, 'site', ['create_site', 'create_spatial'], 'a site');
      return op;
    }
    /**
     * A place a step names (catalogue 1.39.0): a ref of one of the tools that make such a place, or an id, a GlobalId or a name,
     * which the core reads. @param {{ops: any[], refs: number}} cs @param {any} v @param {string} key @param {string[]} tools
     * @param {string} what the place, for the message
     */
    function placeRef(cs, v, key, tools, what) {
      if (Number.isInteger(v) || (typeof v === 'string' && REF.test(v.trim()))) {
        const ref = idOrRef(cs, typeof v === 'string' ? v.trim() : v, key);
        const tool = madeBy(cs, ref);
        if (tool && !tools.includes(tool)) throw new Error(`${key} ${ref} is not ${what}; give the ref of a ${tools.join(' or ')} step, or its name, GlobalId or id`);
        return ref;
      }
      if (typeof v !== 'string' || !v.trim()) throw new Error(`${key} is ${what}'s name, GlobalId or id, or the ref of a ${tools.join(' or ')} step`);
      return v.trim().slice(0, TEXT);
    }
    /** The names this change set gives sites or grids already, in small letters. @param {{ops: any[]}} cs @param {string} tool */
    const namesOf = (cs, tool) => many.each(cs.ops).filter((op) => op.tool === tool).map((op) => String(op.name).trim().toLowerCase());
    /**
     * create_site (catalogue 1.39.0): name required and not one this change set gives another site, long_name and description texts
     * or null, at [x, y] or null, elevation metres within max_depth or null, rotation degrees or null; every field on the step.
     * @param {{ops: any[]}} cs @param {any} a
     */
    function siteOp(cs, a) {
      const name = given(a.name) ? String(a.name).trim().slice(0, TEXT) : '';
      if (!name) throw new Error('a site needs a name');
      if (namesOf(cs, 'create_site').includes(name.toLowerCase())) throw new Error(`this change set makes a site named ${name} already; give the new one another name`);
      // A rotation of 0 is none, as the catalogue's example writes it.
      const op = { tool: 'create_site', name, long_name: text(a, 'long_name'), description: text(a, 'description'),
        at: given(a.at) ? point(a.at, 'at') : null, elevation: number(a, 'elevation'), rotation: number(a, 'rotation', { unit: 'degrees' }) || null };
      if (op.elevation !== null && Math.abs(op.elevation) > LIMITS.max_depth) throw new Error(`elevation must be at most ${fmt(LIMITS.max_depth)} m above or below the project's zero`);
      return op;
    }
    /** The classes create_spatial makes (catalogue 1.42.0, the enumeration spatial_classes); the core says which the schema has. */
    const SPATIAL_CLASSES = ['IfcSite', 'IfcBuilding', 'IfcBuildingStorey', 'IfcSpace', 'IfcSpatialZone', 'IfcExternalSpatialElement', 'IfcFacility', 'IfcBridge', 'IfcRoad',
      'IfcRailway', 'IfcMarineFacility', 'IfcFacilityPartCommon', 'IfcBridgePart', 'IfcRoadPart', 'IfcRailwayPart', 'IfcMarinePart'];
    const USAGE_TYPES = ['LATERAL', 'LONGITUDINAL', 'REGION', 'VERTICAL', 'USERDEFINED', 'NOTDEFINED'];
    /**
     * create_spatial (catalogue 1.42.0, PLAN 27 c): ifc_class one of SPATIAL_CLASSES; parent null or "project" (the IfcProject), or
     * a spatial element by name (a storey also as building/storey), GlobalId, id or the ref of a step that makes one; name required;
     * long_name, description and object_type texts or null; predefined_type an enumeration's word (USERDEFINED with object_type) or
     * null; usage_type one of USAGE_TYPES, only for a facility's part, or null; at [x, y], elevation within max_depth and rotation
     * degrees or null (the parent's own). Which classes go under which parent the core checks per schema. Every field on the step.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function spatialOp(cs, a) {
      const raw = given(a.ifc_class) ? String(a.ifc_class).trim().toLowerCase() : '';
      const ifcClass = SPATIAL_CLASSES.find((c) => c.toLowerCase() === raw);
      if (!ifcClass) throw new Error(`ifc_class is one of ${SPATIAL_CLASSES.join(', ')}${raw === 'ifcfacilitypart' ? '; IfcFacilityPart is abstract: use IfcFacilityPartCommon or the facility\'s own part class' : ''}`);
      const name = given(a.name) ? String(a.name).trim().slice(0, TEXT) : '';
      if (!name) throw new Error(`an ${ifcClass} needs a name`);
      const toProject = !given(a.parent) || (typeof a.parent === 'string' && /^\s*project\s*$/i.test(a.parent));
      const parent = toProject ? null : placeRef(cs, a.parent, 'parent', ['create_site', 'create_building', 'copy_building', 'create_storeys_and_grid', 'create_spatial'], 'the project or a spatial element');
      const predefined = given(a.predefined_type) ? String(a.predefined_type).trim().toUpperCase() : '';
      if (predefined && !/^[A-Z][A-Z0-9_]*$/.test(predefined)) throw new Error('predefined_type is a word of the class\'s enumeration, such as SPACE or CARRIAGEWAY');
      const objectType = text(a, 'object_type');
      if (predefined === 'USERDEFINED' && !objectType) throw new Error('predefined_type USERDEFINED needs object_type, the kind in words');
      const usage = given(a.usage_type) ? String(a.usage_type).trim().toUpperCase() : '';
      if (usage && !USAGE_TYPES.includes(usage)) throw new Error(`usage_type is one of ${USAGE_TYPES.join(', ')}`);
      if (usage && !/Part(Common)?$/.test(ifcClass)) throw new Error('usage_type is given only for a facility\'s part (IfcFacilityPartCommon, IfcBridgePart, IfcRoadPart, IfcRailwayPart, IfcMarinePart)');
      const op = { tool: 'create_spatial', ifc_class: ifcClass, parent, name, long_name: text(a, 'long_name'), description: text(a, 'description'),
        predefined_type: predefined || null, object_type: objectType, usage_type: usage || null,
        at: given(a.at) ? point(a.at, 'at') : null, elevation: number(a, 'elevation'), rotation: number(a, 'rotation', { unit: 'degrees' }) };
      if (op.elevation !== null && Math.abs(op.elevation) > LIMITS.max_depth) throw new Error(`elevation must be at most ${fmt(LIMITS.max_depth)} m above or below the project's zero`);
      return runs.outline(a, op);
    }
    /** The classes create_group makes (catalogue 1.45.0, group_classes) and create_port's flow directions; the core says which the schema has. */
    const GROUP_CLASSES = ENUMS.group_classes;
    const FLOW_DIRECTIONS = ENUMS.flow_directions;
    /** The group classes with a PredefinedType, and those with a LongName (IFC2X3's zone has none, which the core says). */
    const GROUP_TYPED = ['IfcDistributionSystem', 'IfcDistributionCircuit', 'IfcBuildingSystem', 'IfcBuiltSystem', 'IfcStructuralAnalysisModel', 'IfcInventory'];
    const GROUP_LONG = ['IfcZone', 'IfcDistributionSystem', 'IfcDistributionCircuit', 'IfcBuildingSystem', 'IfcBuiltSystem'];
    /** The classes create_element makes that are distribution elements, on which a port goes. */
    const DISTRIBUTION_CLASSES = ['IfcSanitaryTerminal'];
    /** Whether create_element's class is one known to be no distribution element; another class (catalogue 1.49.0) is the core's to judge. */
    const undistributed = (cls) => ELEMENT_CLASSES.includes(cls) && !DISTRIBUTION_CLASSES.includes(cls);
    /** The group classes a group's name is unique among, as the core's group_family: zones, analysis models, groups of IfcGroup itself, systems. */
    const groupFamily = (cls) => (['IfcZone', 'IfcStructuralAnalysisModel', 'IfcGroup', 'IfcAsset', 'IfcInventory'].includes(cls) ? cls : 'IfcSystem');
    /** Whether a ref's step makes no element: a type, a space, the spatial structure, a drawing, a phase, a group, a port or a slab's opening. */
    const noElement = (tool) => Boolean(tool && (TYPE_STEPS.includes(tool) || NOT_STATUSED.includes(tool) || tool === 'create_slab_opening'));
    /**
     * A member of create_group named by a ref, checked against what the class groups as the core's group_member_rule has it: a zone
     * spaces, spatial zones and zones; a distribution system or circuit distribution elements and ports; a built system built
     * elements; a structural analysis model structural members, which are made in it; a system elements; a group anything. An id or a
     * GlobalId, and a ref change_class gives another class, are the core's to check. @param {{ops: any[]}} cs @param {string} cls @param {any} id
     */
    function groupMember(cs, cls, id) {
      const tool = madeBy(cs, id);
      if (!tool || cls === 'IfcGroup') return;
      const made = stepOf(cs, id).ifc_class;
      const said = `${id} is made by ${tool}${made ? ' (' + made + ')' : ''}`;
      if (cls === 'IfcZone') {
        if (tool === 'create_spaces' || tool === 'split_space' || (tool === 'create_spatial' && (made === 'IfcSpace' || made === 'IfcSpatialZone')) || (tool === 'create_group' && made === 'IfcZone')) return;
        throw new Error(`${said}: a zone groups spaces, spatial zones and zones (IfcZone's rule WR1)`);
      }
      if (cls === 'IfcDistributionSystem' || cls === 'IfcDistributionCircuit') {
        if (['create_port', 'split_segment', 'create_fitting', 'insert_in_segment', 'append_element'].includes(tool) || tool === 'copy_elements' || tool === 'array_elements' || (tool === 'create_element' && !undistributed(made))) return;
        throw new Error(`${said}: a distribution system or circuit groups distribution elements (ducts, pipes, cables, terminals and the like) and ports`);
      }
      if (cls === 'IfcInventory' && (tool === 'create_spaces' || tool === 'split_space' || made === 'IfcSpace' || made === 'IfcAsset')) return;  // assets, spaces or elements; which, its type says to the core
      if (cls === 'IfcStructuralAnalysisModel') throw new Error(`${said}: a structural analysis model groups structural members and connections`);
      if (noElement(tool)) throw new Error(`${said}: an ${cls} groups elements, not types, spaces, groups, ports, openings or the spatial structure`);
      if ((cls === 'IfcBuiltSystem' || cls === 'IfcBuildingSystem') && (tool === 'create_terrain' || tool === 'create_separation_line' || (tool === 'create_element' && DISTRIBUTION_CLASSES.includes(made)))) {
        throw new Error(`${said}: an ${cls} groups built elements, furnishing, element assemblies and transport elements`);
      }
    }
    /**
     * How a group of class cls goes into a parent of class parentCls, as the core's group_parent: a zone into a zone and any group
     * into an IfcGroup as a member, a distribution system or circuit into a distribution system or circuit and a built system into one
     * of its own class as a part; anything else refused with what goes where. @param {string} cls @param {string} parentCls @param {any} ref
     */
    function groupParent(cls, parentCls, ref) {
      if (parentCls === 'IfcGroup' || (cls === 'IfcZone' && parentCls === 'IfcZone')) return;
      const distribution = (c) => c === 'IfcDistributionSystem' || c === 'IfcDistributionCircuit';
      if (cls === 'IfcAsset' && parentCls === 'IfcInventory') return;
      if (distribution(cls) && distribution(parentCls)) return;
      if ((cls === 'IfcBuiltSystem' || cls === 'IfcBuildingSystem') && parentCls === cls) return;
      throw new Error(`IFC does not put an ${cls} in the ${parentCls} ${ref}: a zone goes into a zone (as a member), a distribution system or circuit into a distribution system or circuit and a built system into a built system (as parts), an asset into an inventory of assets, and any group into a group of the class IfcGroup`);
    }
    /**
     * create_group (catalogue 1.45.0, PLAN 27 c): ifc_class one of GROUP_CLASSES (null: IfcGroup), as the catalogue spells it; name
     * required and not one this change set gives another group of its family; description, object_type and long_name texts (long_name
     * only for a class with LongName); predefined_type a word in capitals for a class with a PredefinedType, USERDEFINED with
     * object_type; ids its members (groupMember), each once; parent a group (groupParent for one of this change set), never one of the
     * members; spatial a spatial element by name, GlobalId, id or the ref of a step that makes one, never the project; origin_port a
     * port, only for a distribution system or circuit. What is given is on the step, as the catalogue's examples; which classes the
     * schema has, IFC2X3's members and the spatial relationship per schema are the core's. @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function groupOp(cs, a) {
      const raw = given(a.ifc_class) ? String(a.ifc_class).trim().toLowerCase() : 'ifcgroup';
      const cls = GROUP_CLASSES.find((c) => c.toLowerCase() === raw);
      if (!cls) throw new Error(`ifc_class is one of ${GROUP_CLASSES.join(', ')}, or null for IfcGroup`);
      const name = given(a.name) ? String(a.name).trim().slice(0, TEXT) : '';
      if (!name) throw new Error('a group needs a name, such as Lgh 1101 or VS1');
      const family = groupFamily(cls);
      if (cs.ops.some((op) => op.tool === 'create_group' && op.name === name && groupFamily(op.ifc_class || 'IfcGroup') === family)) throw new Error(`this change set makes an ${family === 'IfcSystem' ? 'system' : family} named ${name} already; give the new one another name`);
      // As the catalogue writes it: null leaves ifc_class out, which the core reads as IfcGroup.
      const op = Object.assign({ tool: 'create_group' }, given(a.ifc_class) ? { ifc_class: cls } : {}, { name });
      for (const key of ['description', 'object_type', 'long_name']) { const v = text(a, key); if (v && v.trim()) op[key] = v.trim(); }
      if (op.long_name && !GROUP_LONG.includes(cls)) throw new Error(`${cls} has no LongName; leave long_name null`);
      if (given(a.predefined_type)) {
        const predefined = String(a.predefined_type).trim().toUpperCase();
        if (!/^[A-Z][A-Z0-9_]*$/.test(predefined)) throw new Error('predefined_type is a word of the class\'s enumeration in capitals, such as HEATING or LOADBEARING, or null');
        if (!GROUP_TYPED.includes(cls)) throw new Error(`${cls} has no PredefinedType; leave predefined_type null${cls === 'IfcSystem' ? ', or make an IfcDistributionSystem or a built system of that type' : ''}`);
        if (predefined === 'USERDEFINED' && !op.object_type) throw new Error('predefined_type USERDEFINED needs object_type, the kind in words');
        op.predefined_type = predefined;
      }
      if (given(a.ids)) {
        const ids = idList(cs, a.ids).filter((x, i, all) => all.findIndex((y) => String(y) === String(x)) === i);
        for (const id of ids) groupMember(cs, cls, id);
        op.ids = ids;
      }
      if (given(a.parent)) {
        const parent = idOrRef(cs, typeof a.parent === 'string' ? a.parent.trim() : a.parent, 'parent');
        const tool = madeBy(cs, parent);
        if (tool && tool !== 'create_group') throw new Error(`parent ${parent} is made by ${tool}; parent names a group (a zone, a system, a group …), by its ref, GlobalId or id`);
        if (tool) groupParent(cls, stepOf(cs, parent).ifc_class || 'IfcGroup', parent);
        if ((op.ids || []).some((x) => String(x) === String(parent))) throw new Error(`${parent} is the group the new ${cls} goes into, so it cannot be its member`);
        op.parent = parent;
      }
      if (given(a.spatial)) {
        if (typeof a.spatial === 'string' && /^\s*project\s*$/i.test(a.spatial)) throw new Error('spatial names a spatial element the group serves (a site, a building, a storey, a space …), not the project');
        op.spatial = placeRef(cs, a.spatial, 'spatial', ['create_site', 'create_building', 'copy_building', 'create_spatial'], 'a spatial element');
      }
      if (given(a.origin_port)) {
        if (cls !== 'IfcDistributionSystem' && cls !== 'IfcDistributionCircuit') throw new Error(`origin_port is the port a distribution system or circuit comes from; an ${cls} has none`);
        const port = idOrRef(cs, a.origin_port, 'origin_port');
        const tool = madeBy(cs, port);
        if (tool && tool !== 'create_port') throw new Error(`origin_port ${port} is made by ${tool}; give a port (create_port's ref, or a port's GlobalId or id)`);
        op.origin_port = port;
      }
      return op;
    }
    /**
     * create_port (catalogue 1.45.0): element a distribution element (a ref of create_element's IfcSanitaryTerminal or of a copy, or
     * an id or GlobalId, which the core checks); name required; flow_direction one of FLOW_DIRECTIONS or null; predefined_type and
     * system_type words in capitals or null (IFC2X3's port has neither, which the core says), USERDEFINED with object_type; at [x, y, z]
     * within max_depth of the element's origin or null. What is given is on the step, as the catalogue's examples.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function portOp(cs, a) {
      if (!given(a.element)) throw new Error('element is required: the distribution element (a pipe, duct, cable, terminal …) the port goes on, by its ref, GlobalId or id');
      const element = idOrRef(cs, a.element, 'element');
      const tool = madeBy(cs, element);
      const made = tool ? stepOf(cs, element).ifc_class : null;
      if (tool && tool !== 'copy_elements' && tool !== 'array_elements' && !(tool === 'create_element' && !undistributed(made))) {
        throw new Error(`element ${element} is made by ${tool}${made ? ' (' + made + ')' : ''}: a port goes on a distribution element, such as a duct, pipe, cable, terminal or piece of equipment (IfcDistributionElement)`);
      }
      const name = given(a.name) ? String(a.name).trim().slice(0, TEXT) : '';
      if (!name) throw new Error('a port needs a name, such as In, Out or Supply');
      const op = { tool: 'create_port', element, name };
      if (given(a.flow_direction)) {
        const flow = String(a.flow_direction).trim().toUpperCase();
        if (!FLOW_DIRECTIONS.includes(flow)) throw new Error(`flow_direction is ${either(FLOW_DIRECTIONS)}, or null for NOTDEFINED`);
        op.flow_direction = flow;
      }
      for (const [key, like] of [['predefined_type', 'DUCT or PIPE'], ['system_type', 'HEATING or VENTILATION']]) {
        if (!given(a[key])) continue;
        const v = String(a[key]).trim().toUpperCase();
        if (!/^[A-Z][A-Z0-9_]*$/.test(v)) throw new Error(`${key} is a word of IFC's enumeration in capitals, such as ${like}, or null`);
        op[key] = v;
      }
      const objectType = text(a, 'object_type');
      if (objectType && objectType.trim()) op.object_type = objectType.trim();
      if (op.predefined_type === 'USERDEFINED' && !op.object_type) throw new Error('predefined_type USERDEFINED needs object_type, the kind in words');
      if (given(a.at)) {
        if (!Array.isArray(a.at) || a.at.length !== 3 || !a.at.every(finite)) throw new Error('at must be [x, y, z], metres in the element\'s own coordinates, or null for its origin');
        if (a.at.some((v) => Math.abs(v) > LIMITS.max_depth)) throw new Error(`at lies at most ${fmt(LIMITS.max_depth)} m from the element's origin`);
        op.at = a.at.slice();
      }
      return op;
    }
    /**
     * connect_ports (catalogue 1.45.0): port and other two ports (refs of create_port, GlobalIds or ids), never the same; remove true
     * takes their connection away, without realizing_element. Two ports of this change set are checked as the core checks them: on
     * two elements, a SOURCE with a SINK (NOTDEFINED with any, SOURCEANDSINK with SOURCEANDSINK), one kind and one system type; and
     * a port connects to one other at most, as this change set has connected them. realizing_element an element, or null.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function connectOp(cs, a) {
      const portOf = (key) => {
        if (!given(a[key])) throw new Error(`${key} is required: a port's ref (create_port), GlobalId or id`);
        const id = idOrRef(cs, a[key], key);
        const tool = madeBy(cs, id);
        if (tool && tool !== 'create_port') throw new Error(`${key} ${id} is made by ${tool}; ${key} names a port (create_port's ref, or a port's GlobalId or id)`);
        return id;
      };
      const port = portOf('port'); const other = portOf('other');
      if (String(port) === String(other)) throw new Error('a port cannot be connected to itself');
      if (given(a.remove) && typeof a.remove !== 'boolean') throw new Error('remove must be true, false or null');
      const op = { tool: 'connect_ports', port, other };
      if (a.remove === true) {
        if (given(a.realizing_element)) throw new Error('realizing_element is for a connection made; leave it null with remove');
        op.remove = true;
        return op;
      }
      const made = (id) => (madeBy(cs, id) === 'create_port' ? stepOf(cs, id) : null);
      const pa = made(port); const pb = made(other);
      if (pa && pb) {
        if (String(pa.element) === String(pb.element)) throw new Error(`both ports are on ${pa.element}; a connection joins the ports of two elements`);
        const fa = pa.flow_direction || 'NOTDEFINED'; const fb = pb.flow_direction || 'NOTDEFINED';
        if (fa === fb && (fa === 'SOURCE' || fa === 'SINK')) throw new Error(`both ports are ${fa}: a SOURCE connects to a SINK`);
        if (fa !== 'NOTDEFINED' && fb !== 'NOTDEFINED' && (fa === 'SOURCEANDSINK') !== (fb === 'SOURCEANDSINK')) throw new Error(`${port} flows ${fa} and ${other} ${fb}: a port that flows both ways (SOURCEANDSINK) connects to another that does`);
        for (const [key, what] of [['predefined_type', 'kind'], ['system_type', 'system type']]) {
          const va = pa[key]; const vb = pb[key];
          if (va && vb && !['NOTDEFINED', 'USERDEFINED'].includes(va) && !['NOTDEFINED', 'USERDEFINED'].includes(vb) && va !== vb) throw new Error(`${port} is of the ${what} ${va} and ${other} of ${vb}: the ports of a connection are of one ${what}`);
        }
      }
      // A port connects to one other at most (IfcPort's ConnectedTo and ConnectedFrom are SET [0:1]), as this change set leaves them.
      const linked = new Map();
      for (const o of many.each(cs.ops)) {
        if (o.tool !== 'connect_ports') continue;
        const [x, y] = [String(o.port), String(o.other)];
        if (o.remove) { if (linked.get(x) === y) { linked.delete(x); linked.delete(y); } } else { linked.set(x, y); linked.set(y, x); }
      }
      for (const p of [port, other]) if (linked.has(String(p))) throw new Error(`${p} is connected to ${linked.get(String(p))} already: a port connects to one other port at most; take that connection away first (connect_ports with remove true)`);
      if (given(a.realizing_element)) {
        const element = idOrRef(cs, a.realizing_element, 'realizing_element');
        const tool = madeBy(cs, element);
        if (noElement(tool)) throw new Error(`realizing_element ${element} is made by ${tool}; it names an element the connection runs through, such as a duct or a cable`);
        op.realizing_element = element;
      }
      return op;
    }
    /**
     * add_to_assembly (catalogue 1.45.0): whole an element that has parts (an assembly, a roof, a stair …), by its ref, GlobalId or
     * id; ids the elements made its parts, each once, never the whole. A ref of a step that makes no element, or an opening with its
     * door or window, is refused; the storeys and the wholes the parts are in already are the core's to check.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function addToAssemblyOp(cs, a) {
      if (!given(a.whole)) throw new Error('whole is required: the assembly, roof, stair or other whole, by its ref, GlobalId or id');
      const whole = idOrRef(cs, a.whole, 'whole');
      const tool = madeBy(cs, whole);
      if (noElement(tool) || tool === 'create_opening') throw new Error(`whole ${whole} is made by ${tool}: whole names an element that has parts, such as an assembly, a roof or a stair, not ${tool === 'create_opening' ? 'an opening, a door or a window' : 'a type, a space, a group, a port or the spatial structure'}`);
      const ids = idList(cs, a.ids).filter((x, i, all) => all.findIndex((y) => String(y) === String(x)) === i);
      if (ids.some((x) => String(x) === String(whole))) throw new Error(`${whole} is the whole, so it cannot be one of its parts`);
      for (const id of ids) {
        const made = madeBy(cs, id);
        if (noElement(made) || made === 'create_opening') throw new Error(`${id} is made by ${made}: a part is an element, not ${made === 'create_opening' ? 'an opening, a door or a window in one' : 'a type, a space, a group, a port or the spatial structure'}`);
      }
      if (given(a.move) && typeof a.move !== 'boolean') throw new Error('move is true (the parts go straight from the wholes they are in to this one), false or null');
      return Object.assign({ tool: 'add_to_assembly', whole, ids }, a.move ? { move: true } : {});
    }
    /**
     * An arc axis's arc (catalogue 1.43.0): {center [x, y] or null (the grid's origin), radius at least 0.01 m, start_angle and
     * end_angle degrees counter-clockwise (both null: a full circle; else end above start by less than 360), at least 0.01 m long}.
     * @param {any} v @param {string} what
     */
    function gridArc(v, what) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(`${what}: arc is {center, radius, start_angle, end_angle}`);
      const radius = number(v, 'radius', { required: true });
      if (radius < 0.01) throw new Error(`${what}: radius must be at least 0.01 m`);
      const startAngle = number(v, 'start_angle', { unit: 'degrees' }); const endAngle = number(v, 'end_angle', { unit: 'degrees' });
      if ((startAngle === null) !== (endAngle === null)) throw new Error(`${what}: give start_angle and end_angle both, or neither for a full circle`);
      if (startAngle !== null && !(endAngle > startAngle && endAngle - startAngle < 360)) throw new Error(`${what}: end_angle must lie above start_angle, by less than 360 degrees`);
      if (startAngle !== null && radius * (endAngle - startAngle) * Math.PI / 180 < 0.01) throw new Error(`${what}: the arc must be at least 0.01 m long`);
      return { center: given(v.center) ? point(v.center, `${what}: center`) : null, radius, start_angle: startAngle, end_angle: endAngle };
    }
    /** A grid axis {tag, start, end}, a straight line at least 0.01 m long, or {tag, arc} (catalogue 1.43.0). @param {any} x @param {string} key */
    function gridAxis(x, key) {
      if (!x || typeof x !== 'object') throw new Error(`${key} is {tag, start [x, y], end [x, y]} or {tag, arc}`);
      const tag = given(x.tag) ? String(x.tag).trim().slice(0, TEXT) : '';
      if (!tag) throw new Error(`${key} needs a tag, such as A or 1`);
      if (given(x.arc)) {
        if (given(x.start) || given(x.end)) throw new Error(`axis ${tag}: give start and end, or arc, not both`);
        return { tag, arc: gridArc(x.arc, `axis ${tag}`) };
      }
      const start = point(x.start, `${key} ${tag}: start`);
      const end = point(x.end, `${key} ${tag}: end`);
      if (Math.hypot(end[0] - start[0], end[1] - start[1]) < 0.01) throw new Error(`axis ${tag} must be at least 0.01 m long`);
      return { tag, start, end };
    }
    /** The axes of one direction of create_grid: 1 to max_grid_axes, tags unique in the grid (seen). */
    function gridAxes(v, key, seen) {
      const most = LIMITS.max_grid_axes || 101;
      if (!Array.isArray(v) || !v.length || v.length > most) throw new Error(`${key} is a list of 1 to ${most} axes`);
      return v.map((x) => {
        const axis = gridAxis(x, key);
        if (seen.has(axis.tag)) throw new Error(`the grid has two axes tagged ${axis.tag}; tags are unique within a grid`);
        seen.add(axis.tag);
        return axis;
      });
    }
    /**
     * create_grid (catalogue 1.39.0): name required and not one this change set gives another grid; container a site, a building
     * or a storey (a ref of create_site or create_building, or a name, GlobalId or id); storeys null or the other storeys it applies
     * to; rectangular {x_spacing, x_count, y_spacing, y_count} or u_axes and v_axes, not both; origin [x, y] or null, rotation
     * degrees or null. Every field on the step, null when not given. @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function gridOp(cs, a) {
      const name = given(a.name) ? String(a.name).trim().slice(0, TEXT) : '';
      if (!name) throw new Error('a grid needs a name');
      if (namesOf(cs, 'create_grid').includes(name.toLowerCase())) throw new Error(`this change set makes a grid named ${name} already; give the new one another name`);
      if (!given(a.container)) throw new Error('container is required: the site, building or storey the grid lies in');
      const container = placeRef(cs, a.container, 'container', ['create_site', 'create_building', 'copy_building', 'create_spatial'], 'a site, a building or a storey');
      let storeys = null;
      if (given(a.storeys)) {
        if (!Array.isArray(a.storeys) || a.storeys.length > LIMITS.max_ids) throw new Error(`storeys is a list of at most ${LIMITS.max_ids} storeys, by name, building/storey or GlobalId`);
        storeys = a.storeys.map((x) => { if (Number.isInteger(x) && x > 0) return x; if (typeof x !== 'string' || !x.trim()) throw new Error('every storey of storeys is a name, building/storey, GlobalId or id'); return x.trim().slice(0, TEXT); });
      }
      const rect = given(a.rectangular) && typeof a.rectangular === 'object';
      const round = given(a.radial) && typeof a.radial === 'object';
      const axes = given(a.u_axes) || given(a.v_axes);
      if ([rect, round, axes].filter(Boolean).length !== 1) throw new Error('give rectangular {x_spacing, x_count, y_spacing, y_count}, radial {radii, angles, …} or u_axes and v_axes: one of them');
      let rectangular = null; let radial = null; let uAxes = null; let vAxes = null;
      if (round) radial = radialOf(a.radial);
      else if (rect) {
        const r = a.rectangular;
        rectangular = { x_spacing: number(r, 'x_spacing', { required: true, positive: true }), x_count: number(r, 'x_count', { required: true, positive: true }),
          y_spacing: number(r, 'y_spacing', { required: true, positive: true }), y_count: number(r, 'y_count', { required: true, positive: true }) };
        const most = LIMITS.grid_max_bays || 100;
        if (![rectangular.x_count, rectangular.y_count].every((n) => Number.isInteger(n) && n <= most)) throw new Error(`x_count and y_count must be whole numbers, at most ${most}`);
      } else {
        const seen = new Set();
        uAxes = gridAxes(a.u_axes, 'u_axes', seen);
        vAxes = gridAxes(a.v_axes, 'v_axes', seen);
      }
      // radial only when given (catalogue 1.43.0), so that the other grids' steps keep their form.
      return { tool: 'create_grid', name, container, storeys, rectangular, ...(radial ? { radial } : {}), u_axes: uAxes, v_axes: vAxes,
        origin: given(a.origin) ? point(a.origin, 'origin') : null, rotation: number(a, 'rotation', { unit: 'degrees' }) };
    }
    /**
     * create_grid's radial form (catalogue 1.43.0): center [x, y] or null; radii, 1 to max_grid_axes circles, the first at least 0.01 m,
     * each at least 0.01 m beyond the one before; angles, 1 to max_grid_axes radial lines in degrees, increasing, spanning less than
     * 360; start_angle and end_angle both null (full circles) or the arcs' extent, every angle within it; inner null or from 0, outer
     * null or above inner. @param {any} r
     */
    function radialOf(r) {
      const most = LIMITS.max_grid_axes || 101;
      const list = (key) => {
        const v = r[key];
        if (!Array.isArray(v) || !v.length || v.length > most || !v.every(finite)) throw new Error(`radial.${key} is a list of 1 to ${most} numbers`);
        return v.slice();
      };
      const radii = list('radii'); const angles = list('angles');
      if (radii[0] < 0.01 || radii.some((x, i) => i && x < radii[i - 1] + 0.01)) throw new Error('radial.radii are metres, the first at least 0.01 and each at least 0.01 beyond the one before');
      if (angles.some((x, i) => i && x <= angles[i - 1]) || angles[angles.length - 1] - angles[0] >= 360) throw new Error('radial.angles are degrees, increasing, within less than 360');
      const startAngle = number(r, 'start_angle', { unit: 'degrees' }); const endAngle = number(r, 'end_angle', { unit: 'degrees' });
      if ((startAngle === null) !== (endAngle === null)) throw new Error('radial: give start_angle and end_angle both, or neither for full circles');
      if (startAngle !== null) {
        if (!(endAngle > startAngle && endAngle - startAngle < 360)) throw new Error('radial: end_angle must lie above start_angle, by less than 360 degrees');
        if (angles.some((x) => x < startAngle || x > endAngle)) throw new Error('radial: every one of angles must lie within start_angle and end_angle');
      }
      const inner = number(r, 'inner'); const outer = number(r, 'outer');
      if (inner !== null && inner < 0) throw new Error('radial.inner is metres from 0');
      if (outer !== null && outer <= (inner || 0)) throw new Error('radial.outer must lie beyond inner');
      return { center: given(r.center) ? point(r.center, 'radial.center') : null, radii, angles, start_angle: startAngle, end_angle: endAngle, inner, outer };
    }
    /**
     * edit_grid (catalogue 1.39.0): grid a ref of create_grid or a grid's name, GlobalId or id; changes, 1 to max_grid_axes in order,
     * each {tag, move [dx, dy]}, {tag, rename}, {add u|v, tag, start, end} or {remove}. The core checks the tags against the grid.
     * extend true makes the axes that cross a moved one longer where they no longer reach it (catalogue 1.87.0).
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function editGridOp(cs, a) {
      if (!given(a.grid)) throw new Error('grid is required: the grid to change, by its name, GlobalId, id or a ref of create_grid');
      const grid = placeRef(cs, a.grid, 'grid', ['create_grid'], 'a grid');
      const most = LIMITS.max_grid_axes || 101;
      if (!Array.isArray(a.changes) || !a.changes.length || a.changes.length > most) throw new Error(`changes is a list of 1 to ${most} changes`);
      const tagOf = (v, key) => { const tag = given(v) ? String(v).trim().slice(0, TEXT) : ''; if (!tag) throw new Error(`${key} is an axis's tag`); return tag; };
      const changes = a.changes.map((c) => {
        if (!c || typeof c !== 'object') throw new Error('every change is {tag, move}, {tag, rename}, {add, tag, start, end} or {remove}');
        if (given(c.remove)) return { remove: tagOf(c.remove, 'remove') };
        if (given(c.add)) {
          const add = String(c.add).trim().toLowerCase();
          if (add !== 'u' && add !== 'v') throw new Error('add is u or v, the direction the new axis joins');
          const axis = gridAxis(c, 'add');
          return axis.arc ? { add, tag: axis.tag, arc: axis.arc } : { add, tag: axis.tag, start: axis.start, end: axis.end };
        }
        const tag = tagOf(c.tag, 'tag');
        if (given(c.move)) {
          const move = point(c.move, `move of ${tag}`);
          if (!move[0] && !move[1]) throw new Error(`move of ${tag} is [0, 0]; give how far to move it`);
          return { tag, move };
        }
        if (given(c.rename)) return { tag, rename: tagOf(c.rename, 'rename') };
        throw new Error(`the change of ${tag} needs move [dx, dy] or rename`);
      });
      return Object.assign({ tool: 'edit_grid', grid, changes }, a.extend === true ? { extend: true } : {});
    }
    /**
     * create_dimension (catalogue 1.40.0, F623 a): a measurement kept in the model, an IfcAnnotation DIMENSION in container (a site, a
     * building or a storey), along points, 2 to max_dimension_points [x, y, z] in the project's coordinates, each at least 1 mm from
     * the one before; name and description texts or null. Every field on the step. @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function dimensionOp(cs, a) {
      if (!given(a.container)) throw new Error('container is required: the site, building or storey the dimension lies in');
      const container = placeRef(cs, a.container, 'container', ['create_site', 'create_building', 'copy_building', 'create_spatial'], 'a site, a building or a storey');
      const most = LIMITS.max_dimension_points || 100;
      if (!Array.isArray(a.points) || a.points.length < 2 || a.points.length > most) throw new Error(`points is a list of 2 to ${most} points [x, y, z] in metres`);
      const points = a.points.map((p, i) => {
        if (!Array.isArray(p) || p.length !== 3 || !p.every(finite)) throw new Error(`point ${i + 1} must be [x, y, z] in metres`);
        return [p[0], p[1], p[2]];
      });
      for (let i = 1; i < points.length; i++) {
        if (Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1], points[i][2] - points[i - 1][2]) < 0.001) throw new Error(`points ${i} and ${i + 1} are less than 1 mm apart`);
      }
      return Object.assign({ tool: 'create_dimension', container, points, name: text(a, 'name'), description: text(a, 'description') }, given(a.drawing) ? { drawing: drawingId(cs, a.drawing) } : {});
    }
    /**
     * create_line (catalogue 1.93.0, P-1962): a line in space, such as the way the water runs, an IfcAnnotation named name through
     * points, 2 to max_outline [x, y, z] in the project's coordinates, each at least 1 mm from the one before; element what it belongs to
     * (a spatial element by its name, or any by its id, GlobalId or ref; null the site), description and object_type texts or null.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function lineOp(cs, a) {
      const name = text(a, 'name');
      if (!name) throw new Error('a line needs a name');
      if (!Array.isArray(a.points) || a.points.length < 2 || a.points.length > LIMITS.max_outline) throw new Error(`points is a list of 2 to ${LIMITS.max_outline} points [x, y, z] in metres`);
      const points = a.points.map((/** @type {any} */ p, /** @type {number} */ i) => {
        if (!Array.isArray(p) || p.length !== 3 || !p.every(finite)) throw new Error(`point ${i + 1} must be [x, y, z] in metres`);
        if (i && Math.hypot(...p.map((v, k) => v - a.points[i - 1][k])) < 0.001) throw new Error(`points ${i} and ${i + 1} are less than 1 mm apart`);
        return p.slice();
      });
      return { tool: 'create_line', name, points, element: ownerOf(cs, a), description: text(a, 'description'), object_type: text(a, 'object_type') };
    }
    /** What a line or an annotation belongs to: a spatial element by its name, or any by its id, GlobalId or ref; null the site. @param {{ops: any[], refs: number}} cs @param {any} a */
    function ownerOf(cs, a) {
      const named = typeof a.element === 'string' && !REF.test(a.element.trim()) ? a.element.trim().slice(0, TEXT) || null : null;
      return named !== null || !given(a.element) || (typeof a.element === 'string' && !a.element.trim()) ? named : idOrRef(cs, typeof a.element === 'string' ? a.element.trim() : a.element, 'element');
    }
    /**
     * create_annotation (catalogue 1.110.0, P-2150): points or an area that tell of something, an IfcAnnotation named name: points, 1 to max_survey_points
     * [x, y, z] in the project's coordinates, or faces, flat rings of corners; kind survey for what was surveyed, or null; element, description and
     * object_type as for create_line. @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function annotationOp(cs, a) {
      const name = text(a, 'name'); if (!name) throw new Error('an annotation needs a name');
      const kind = text(a, 'kind'); if (given(kind) && kind !== 'survey') throw new Error('kind must be survey, or null');
      if (given(a.points) === given(a.faces)) throw new Error('give points or faces, one of them');
      if (given(a.points) && (!Array.isArray(a.points) || !a.points.length || a.points.length > LIMITS.max_survey_points)) throw new Error(`points is a list of 1 to ${LIMITS.max_survey_points} points [x, y, z] in metres`);
      const points = !given(a.points) ? null : a.points.map((/** @type {any} */ p, /** @type {number} */ i) => {
        if (!Array.isArray(p) || p.length !== 3 || !p.every(finite)) throw new Error(`point ${i + 1} must be [x, y, z] in metres`); return p.slice();
      });
      return { tool: 'create_annotation', name, kind: kind || null, points, faces: given(a.faces) ? lines.faces(a.faces) : null, element: ownerOf(cs, a), description: text(a, 'description'), object_type: text(a, 'object_type') };
    }
    /**
     * create_existing_building (catalogue 1.30.0): name (buildingName; a building's name unless building is false), outline a closed
     * outline (outlineOf), base metres or null (the terrain's lowest height at the corners, which only the core reads), height or
     * top, one of them, the volume 0.1 to max_depth m high where it can be read here, status one of STATUSES or null (EXISTING),
     * building true, false or null. Every field stays on the step, null when not given, as the catalogue's examples.
     * Since catalogue 1.31.0 building may also name a building of the model or of the change set (buildingRef) to add the volume to,
     * whose name then need not be unique; roof {shape, eaves, ridge_along} (existingRoof) gives the volume a gable or hip roof; and
     * mesh {points, triangles} (meshOf) gives the volume itself, with outline, base, height, top and roof null. roof and mesh are on
     * the step only when given.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function existingBuildingOp(cs, a) {
      const named = given(a.building) && typeof a.building !== 'boolean';
      const own = !named && a.building !== false;
      const name = buildingName(cs, a, own, 'an existing building');
      const building = named ? buildingRef(cs, a.building) : typeof a.building === 'boolean' ? a.building : null;
      let status = null;
      if (given(a.status)) {
        status = String(a.status).trim().toUpperCase();
        if (!STATUSES.includes(status)) throw new Error(`status must be ${STATUSES.join(', ')}, or null for EXISTING`);
      }
      if (given(a.mesh)) {
        if (['outline', 'base', 'height', 'top', 'roof'].some((k) => given(a[k]))) throw new Error('a mesh is the whole volume: give outline, base, height, top and roof null with it');
        return { tool: 'create_existing_building', name, outline: null, base: null, height: null, top: null, status, building, mesh: meshOf(a.mesh) };
      }
      const op = { tool: 'create_existing_building', name, outline: outlineOf(a.outline, 'outline', 0.01), base: number(a, 'base'),
        height: number(a, 'height', { positive: true }), top: number(a, 'top'), status, building };
      if ((op.height === null) === (op.top === null)) throw new Error("give height (metres above the base) or top (the project's height of the top), one of them");
      const deep = LIMITS.max_depth;
      if (op.base !== null && Math.abs(op.base) > deep) throw new Error(`base must be at most ${fmt(deep)} m above or below the project's zero`);
      if (op.top !== null && (op.top < -deep || op.top > 2 * deep)) throw new Error(`top must be ${fmt(-deep)} to ${fmt(2 * deep)} m`);
      const high = op.height !== null ? op.height : op.base !== null ? op.top - op.base : null;
      if (high !== null && (high < 0.1 || high > deep)) throw new Error(`the building must be 0.1 to ${fmt(deep)} m high; ${fmt(high)} m is not`);
      if (given(a.roof)) op.roof = existingRoof(a.roof, op.base, op.top !== null ? op.top : op.base !== null ? op.base + op.height : null);
      return op;
    }
    /** create_existing_building's roof eaves keep this far (metres) from the base and from the top, as the core's ROOF_EAVES_MIN. */
    const ROOF_EAVES_MIN = 0.1;
    /**
     * create_existing_building's roof (catalogue 1.31.0), as the core's existing_roof checks it before anything is made: an object of
     * shape (flat, gable or hip; null: gable), eaves (the project's height of the eaves, at least ROOF_EAVES_MIN above the base and
     * below the top where they can be read here) and ridge_along (long or short; null: long). A flat roof has neither eaves nor
     * ridge_along, and a hip roof's ridge runs along the longer side. Whether the footprint is (nearly) a rectangle is the core's to
     * read. Every field stays on the roof, null when not given. @param {any} v @param {number|null} base @param {number|null} top
     */
    function existingRoof(v, base, top) {
      if (typeof v !== 'object' || Array.isArray(v)) throw new Error('roof must be {shape, eaves, ridge_along}');
      const unknown = Object.keys(v).filter((k) => !['shape', 'eaves', 'ridge_along'].includes(k));
      if (unknown.length) throw new Error(`roof takes shape, eaves and ridge_along, not ${unknown.join(', ')}`);
      const roof = { shape: given(v.shape) ? String(v.shape).trim().toLowerCase() : null, eaves: number(v, 'eaves'), ridge_along: given(v.ridge_along) ? String(v.ridge_along).trim().toLowerCase() : null };
      if (roof.shape !== null && !['flat', 'gable', 'hip'].includes(roof.shape)) throw new Error("roof's shape must be flat, gable or hip");
      if (roof.ridge_along !== null && roof.ridge_along !== 'long' && roof.ridge_along !== 'short') throw new Error("roof's ridge_along must be long, short or null");
      if (roof.shape === 'flat') {
        if (roof.eaves !== null || roof.ridge_along !== null) throw new Error("a flat roof has no eaves and no ridge: its top is the building's top");
        return roof;
      }
      const shape = roof.shape || 'gable';
      if (shape === 'hip' && roof.ridge_along === 'short') throw new Error('a hip roof has the same pitch on every side, so its ridge runs along the longer side; give ridge_along long or null');
      if (roof.eaves === null) throw new Error(`a ${shape} roof needs eaves, the project's height of the eaves in metres`);
      if ((base !== null && roof.eaves - base < ROOF_EAVES_MIN) || (top !== null && top - roof.eaves < ROOF_EAVES_MIN)) {
        throw new Error(`the eaves must lie at least ${fmt(ROOF_EAVES_MIN)} m above the base and below the top; ${fmt(roof.eaves)} m does not`);
      }
      return roof;
    }
    /**
     * create_existing_building's mesh (catalogue 1.31.0), as the core's existing_mesh checks it: {points [[x, y, z]], triangles
     * [[i, j, k]]}, at least four of each and at most max_mesh_points and max_mesh_triangles; points within a micrometre of each other
     * count as one, every triangle has three different corners and an area, and every edge belongs to exactly two triangles, so that
     * they close a volume 0.1 to max_depth m high. Which way they face is the core's to turn. @param {any} v
     */
    function meshOf(v) {
      if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((k) => k !== 'points' && k !== 'triangles') || !Array.isArray(v.points) || !Array.isArray(v.triangles)) throw new Error('mesh must be {points: [[x, y, z]], triangles: [[i, j, k]]}');
      if (v.points.length < 4 || v.triangles.length < 4) throw new Error('a mesh needs at least four points and four triangles to close a volume');
      if (v.points.length > LIMITS.max_mesh_points || v.triangles.length > LIMITS.max_mesh_triangles) throw new Error(`a mesh has at most ${LIMITS.max_mesh_points} points and ${LIMITS.max_mesh_triangles} triangles`);
      const points = v.points.map((p) => {
        if (!Array.isArray(p) || p.length !== 3 || !p.every(finite)) throw new Error('each point of the mesh must be [x, y, z] in metres');
        return [p[0], p[1], p[2]];
      });
      // Points within a micrometre are one, as the core merges them, before the triangles' corners and edges are read.
      const key = new Map(); const merged = points.map((p) => { const k = p.map((c) => Math.round(c * 1e6)).join(','); if (!key.has(k)) key.set(k, key.size); return key.get(k); });
      const edges = new Map();
      const triangles = v.triangles.map((tri) => {
        if (!Array.isArray(tri) || tri.length !== 3 || !tri.every((i) => Number.isInteger(i) && i >= 0 && i < points.length)) throw new Error(`each triangle must be [i, j, k], three indices of points from 0 to ${points.length - 1}`);
        const [p, q, r] = tri.map((i) => points[i]);
        const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; const w = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        const m = tri.map((i) => merged[i]);
        if (new Set(m).size < 3 || Math.hypot(n[0], n[1], n[2]) < 1e-8) throw new Error(`triangle [${tri.join(', ')}] of the mesh has no area (its corners coincide or lie on a line)`);
        for (let k = 0; k < 3; k++) { const e = [m[k], m[(k + 1) % 3]].sort((x, y) => x - y).join('-'); edges.set(e, (edges.get(e) || 0) + 1); }
        return [tri[0], tri[1], tri[2]];
      });
      const open = [...edges.values()].filter((count) => count !== 2).length;
      if (open) throw new Error(`the mesh does not close a volume: ${open} edges belong to one or more than two triangles; every edge must belong to exactly two`);
      const zs = [...new Set(triangles.flat())].map((i) => points[i][2]);
      const high = Math.max(...zs) - Math.min(...zs);
      if (high < 0.1 || high > LIMITS.max_depth) throw new Error(`the mesh must be 0.1 to ${fmt(LIMITS.max_depth)} m high`);
      return { points, triangles };
    }
    /**
     * copy_building (catalogue 1.31.0): id the building to copy (buildingRef: its name, GlobalId or id, or a ref of create_building or
     * copy_building), name the copy's (buildingName), at [x, y], elevation metres within max_depth of the project's zero, rotation
     * degrees and mirror true or false. Only what moves the copy is on the step, as the catalogue's examples: at and elevation when
     * given, rotation when it turns, and mirror when true.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function copyBuildingOp(cs, a) {
      if (!given(a.id) || typeof a.id === 'boolean') throw new Error('id names the building to copy: its ref, GlobalId, id or name');
      const op = { tool: 'copy_building', id: buildingRef(cs, a.id, 'id'), name: buildingName(cs, a, true, 'the copy of a building') };
      if (given(a.at)) op.at = point(a.at, 'at');
      const elevation = number(a, 'elevation');
      if (elevation !== null && Math.abs(elevation) > LIMITS.max_depth) throw new Error(`elevation must be at most ${fmt(LIMITS.max_depth)} m above or below the project's zero`);
      if (elevation !== null) op.elevation = elevation;
      const rotation = number(a, 'rotation', { unit: 'degrees' });
      if (rotation !== null && rotation % 360 !== 0) op.rotation = rotation;
      if (given(a.mirror) && typeof a.mirror !== 'boolean') throw new Error('mirror must be true, false or null');
      if (a.mirror === true) op.mirror = true;
      return op;
    }
    /**
     * create_property_line (catalogue 1.30.0): kind boundary, setback or easement (null: boundary); a setback line may name the boundary
     * it belongs to and be worked out of distances to its sides (catalogue 1.67.0), and goes round several areas with further_outlines
     * beside outline (1.71.0); outline, a closed line (outlineOf), or
     * points, an open one of two to max_outline [x, y] points, not crossing itself and at least min_wall_length long, one of them;
     * no two points in a row the same; name and land_id texts or null. Every field stays on the step, null when not given, as the
     * catalogue's examples.
     * @param {any} a
     */
    function propertyLineOp(cs, a) {
      let kind = null;
      if (given(a.kind)) {
        kind = String(a.kind).trim().toLowerCase();
        if (!['boundary', 'setback', 'easement'].includes(kind)) throw new Error('kind must be boundary, setback or easement');
      }
      const op = { tool: 'create_property_line', outline: null, points: null, kind, name: text(a, 'name'), land_id: text(a, 'land_id') };
      if (given(a.boundary)) {
        if (kind !== 'setback') throw new Error('boundary is what a setback line keeps its distances to; give it with kind setback');
        op.boundary = lineOf(cs, a.boundary, 'boundary');
      }
      if (given(a.distances)) {
        if (op.boundary === undefined || given(a.outline) || given(a.points)) throw new Error('distances work out a setback line from its boundary: give boundary, and leave outline and points null');
        op.distances = distancesGiven(a.distances); return areas(a, op);
      }
      lineShape(a, op); return areas(a, op);
    }
    /** @param {any} all */
    function distancesGiven(all) {
      if (!Array.isArray(all) || !all.length || all.length > MAX_OUTLINE || all.some((d) => !finite(d) || d < 0) || !all.some((d) => d > 0)) throw new Error('distances is metres from the sides: one for all, or one for each, at least one above 0');
      return all.slice();
    }
    /** further_outlines, the areas of a setback line beside the one in outline, on the step when given. @param {any} a @param {any} op */
    function areas(a, op) {
      const more = a.further_outlines; if (!given(more) || (Array.isArray(more) && !more.length)) return op;
      if (!op.outline || (op.tool === 'create_property_line' && op.kind !== 'setback')) throw new Error('further_outlines are the areas of a setback line beside the one in outline: give outline with them');
      if (!Array.isArray(more) || more.length >= MAX_OUTLINE) throw new Error('further_outlines is a list of outlines, each of [x, y] corners');
      op.further_outlines = more.map((r, i) => outlineOf(r, `further_outlines[${i}]`, 0.01, true));
      return op;
    }
    /** A line of create_property_line by its ref, GlobalId or id. @param {any} cs @param {any} v @param {string} key */
    function lineOf(cs, v, key) {
      const id = idOrRef(cs, v, key); const made = stepOf(cs, id);
      if (made && (made.tool !== 'create_property_line' || (key === 'boundary' && made.kind && made.kind !== 'boundary'))) throw new Error(`${key} ${id} is not a ${key === 'boundary' ? 'boundary' : 'line'} of create_property_line`);
      return id;
    }
    /** edit_property_line (catalogue 1.67.0): the line drawn anew, closed (outline) or open (points), and its name; a setback line's boundary ('' for none) and distances (1.71.0). @param {any} cs @param {any} a */
    function editLineOp(cs, a) {
      if (!given(a.id)) throw new Error('id is required: the ref, GlobalId or id of the line');
      const op = { tool: 'edit_property_line', id: lineOf(cs, a.id, 'id') };
      if (given(a.outline) || given(a.points)) lineShape(a, op);
      areas(a, op);
      // null leaves the boundary; an empty text lets the line go from it.
      if (typeof a.boundary === 'string' && !a.boundary.trim()) op.boundary = ''; else if (given(a.boundary)) op.boundary = lineOf(cs, a.boundary, 'boundary');
      if (given(a.distances)) {
        if (op.boundary === '' || op.outline || op.points) throw new Error('distances work out a setback line from its boundary: leave outline and points null, and keep the boundary');
        op.distances = distancesGiven(a.distances);
      }
      const name = text(a, 'name'); if (name) op.name = name;
      if (Object.keys(op).length < 3) throw new Error('nothing to change: give outline, points, boundary, distances or name');
      return op;
    }
    /** outline or points of a line of the plot, checked, on the step. @param {any} a @param {any} op */
    function lineShape(a, op) {
      if (given(a.outline) === given(a.points)) throw new Error('give outline (a closed boundary) or points (an open line), one of them');
      const line = given(a.outline) ? a.outline : a.points;
      if (Array.isArray(line) && line.length > MAX_OUTLINE) throw new Error(`a line has at most ${MAX_OUTLINE} corners`);
      if (Array.isArray(line) && line.some((p, i) => i && Array.isArray(p) && Array.isArray(line[i - 1]) && p[0] === line[i - 1][0] && p[1] === line[i - 1][1])) throw new Error('two points in a row are the same');
      if (given(a.outline)) { op.outline = outlineOf(a.outline, 'outline', 0.01, true); return op; }
      if (!Array.isArray(a.points) || a.points.length < 2) throw new Error('points must be at least two [x, y] points');
      const pts = a.points.map((p) => corner(p, 'points')); if (pts[pts.length - 1].length > 2) throw new Error('the last point of points has no next one for an arc to go to; give it as [x, y]');
      const way = arcs.chords(pts, false); const length = way.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - way[i][0], p[1] - way[i][1]), 0);
      if (crossesItself(way, false) || length < LIMITS.min_wall_length) throw new Error(`the line crosses itself or is shorter than ${fmt(LIMITS.min_wall_length)} m`);
      op.points = pts;
      return op;
    }
    /**
     * copy_elements: ids and dx, dy, dz (null: 0); since catalogue 1.29.0 angle, degrees counter-clockwise, which turns the copies
     * about the vertical line through about before they move, about required with a turn (a whole turn turns nothing). angle and
     * about land on the step only when given, as the catalogue's examples. Since 1.58.0 storeys, the storeys to copy to, one copy in each.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function copyOp(cs, a) {
      const op = { tool: 'copy_elements', ids: idList(cs, a.ids), dx: number(a, 'dx', { fallback: 0 }), dy: number(a, 'dy', { fallback: 0 }), dz: number(a, 'dz', { fallback: 0 }) };
      const angle = number(a, 'angle', { unit: 'degrees' });
      const about = given(a.about) ? point(a.about, 'about') : null;
      const rest = angle === null ? 0 : Math.abs(angle % 360);
      if (rest >= 1e-9 && Math.abs(rest - 360) >= 1e-9 && !about) throw new Error('about is missing: the copies turn about the vertical line through a point [x, y] (metres) in the storey\'s plane');
      if (angle !== null) op.angle = angle;
      if (about) op.about = about;
      if (given(a.storeys)) {
        if (!Array.isArray(a.storeys) || !a.storeys.length) throw new Error('storeys is a list of the storeys to copy to, by name, building/storey or GlobalId; leave it out to copy within the elements\' own');
        const names = a.storeys.map((x) => { if (Number.isInteger(x) && x > 0) return x; if (typeof x !== 'string' || !x.trim()) throw new Error('every storey of storeys is a name, building/storey, GlobalId or id'); return x.trim().slice(0, TEXT); });
        if (new Set(names).size < names.length) throw new Error('a storey is listed twice in storeys');
        if (names.length * op.ids.length > MAX_IDS) throw new Error(`at most ${MAX_IDS} copies in one step; ${op.ids.length} elements to ${names.length} storeys make ${names.length * op.ids.length}`);
        op.storeys = names;
      }
      return op;
    }
    /**
     * create_element's class: one of ELEMENT_CLASSES in any case, or since catalogue 1.49.0 any other class of IfcElement as IFC spells
     * it; what the schema has is the core's to say, as is which features and deprecated cases it makes. @param {any} v @returns {string}
     */
    function elementClass(v) {
      const raw = given(v) ? String(v).trim() : '';
      const own = ELEMENT_CLASSES.find((c) => c.toLowerCase() === raw.toLowerCase());
      if (own) return own;
      if (!raw || raw.length > 60 || !/^ifc[A-Za-z0-9]+$/i.test(raw)) throw new Error(`ifc_class must be a class of IfcElement as IFC spells it, such as ${ELEMENT_CLASSES.slice(0, 4).join(', ')} (search_ifc_class finds them)`);
      const cls = 'Ifc' + raw.charAt(3).toUpperCase() + raw.slice(4);
      if (cls !== 'IfcSurfaceFeature' && NOT_ELEMENTS.test(cls)) throw new Error('ifc_class must be a building element\'s class (IfcElement): openings, spaces, storeys, buildings and types have tools of their own');
      if (/(Standard|Elemented)Case$/.test(cls)) throw new Error('the StandardCase and ElementedCase classes are deprecated; give the plain class');
      return cls;
    }
    /** The operation for one call, checked, in the shape the wheel reads. */
    function build(cs, name, args) {
      const a = args || {};
      if (repairs.has(name)) return repairs.build(name, cs, a);
      if (planning.has(name)) return planning.build(name, cs, a);
      if (lots.has(name)) return lots.build(name, cs, a);
      if (partsOps.has(name)) return partsOps.build(name, cs, a);
      if (turns.has(name)) return turns.build(name, cs, a);
      if (runs.has(name)) return runs.build(name, cs, a);
      if (lines.has(name)) return lines.build(name, cs, a);
      if (analysis.has(name)) return analysis.build(name, cs, a);
      switch (name) {
        case 'create_storeys_and_grid': {
          const storeys = Array.isArray(a.storeys) ? a.storeys.map((s) => { if (!s || !given(s.name)) throw new Error('every storey needs a name'); return storeyTexts(s, { name: String(s.name).slice(0, TEXT), elevation: finite(s.elevation) ? s.elevation : 0 }); }) : [];
          let grid = null;
          if (a.grid && typeof a.grid === 'object') {
            grid = { x_spacing: number(a.grid, 'x_spacing', { required: true, positive: true }), x_count: number(a.grid, 'x_count', { fallback: 1, positive: true }), y_spacing: number(a.grid, 'y_spacing', { required: true, positive: true }), y_count: number(a.grid, 'y_count', { fallback: 1, positive: true }) };
            if (!Number.isInteger(grid.x_count) || !Number.isInteger(grid.y_count) || grid.x_count > 100 || grid.y_count > 100) throw new Error('x_count and y_count must be whole numbers, at most 100');
          }
          if (!storeys.length && !grid) throw new Error('give storeys, a grid or both');
          const op = { tool: name, storeys, grid };
          // The building the storeys go into (catalogue 1.30.0), on the step only when given, so that older change sets keep their form.
          if (given(a.building)) op.building = buildingRef(cs, a.building);
          return op;
        }
        case 'define_type': {
          const kind = given(a.kind) ? String(a.kind).trim().toLowerCase() : '';
          if (!TYPE_KINDS.includes(kind)) throw new Error(`kind must be ${either(TYPE_KINDS)}`);
          const typeName = text(a, 'name', { required: true }).trim();
          if (!typeName) throw new Error('name is required');
          if (!LAYERED_KINDS.includes(kind)) return elementTypeOp(cs, name, kind, typeName, a);
          if (given(a.profile)) throw new Error('profile is for a column, beam, member, footing, pipe, duct or cable type; leave it null');
          const layers = layersOf(a.layers);
          const predefined = layeredPredefined(a.predefined_type, kind === 'roof', name);
          noTwin(cs, kind, typeName);
          return { tool: name, kind, name: typeName, layers, predefined_type: predefined || null };
        }
        // A layered type changed in place, and its elements with it (catalogue 1.36.0, core 1.43.0): only what is given is on the step.
        case 'edit_type': {
          const op = { tool: name, id: idOrRef(cs, a.id, 'id') };
          const def = typeof op.id === 'string' && REF.test(op.id) ? cs.ops.find((o) => o.ref === op.id) : null;
          const profiled = Boolean(def && def.tool === 'define_type' && PROFILED_KINDS.includes(def.kind));
          if (def && !appended(def) && !profiled && !(def.tool === 'define_type' && LAYERED_KINDS.includes(def.kind))) throw new Error(`id ${op.id} is not a layered type or a type with a profile; give the ref of a define_type step of a wall, slab, roof, covering, column, beam or footing type, or a type's id or GlobalId`);
          if (given(a.name)) {
            const typeName = text(a, 'name').trim();
            if (!typeName) throw new Error('name must not be empty; leave it null to keep the type\'s name');
            op.name = typeName;
          }
          const predefined = layeredPredefined(a.predefined_type, Boolean(def && def.kind === 'roof'), name);
          if (predefined) op.predefined_type = predefined;
          if (a.layers !== undefined && a.layers !== null) op.layers = layersOf(a.layers, true);
          // A column, beam or footing type's profile and material (catalogue 1.48.0).
          if (given(a.profile)) op.profile = typeProfileOf(a.profile);
          const material = text(a, 'material');
          if (material) op.material = material.trim();
          if (given(a.material_category)) {
            if (!op.material) throw new Error('material_category goes with material');
            op.material_category = String(a.material_category).trim().toLowerCase();
            if (!MATERIAL_CATEGORIES.includes(op.material_category)) throw new Error(`material_category must be ${MATERIAL_CATEGORIES.join(', ')} or null`);
          }
          if (op.layers && (op.profile || op.material)) throw new Error('layers are a wall, slab, roof or covering type\'s, profile and material a column, beam or footing type\'s: give one or the other');
          if (profiled ? op.layers : def && !appended(def) && (op.profile || op.material)) throw new Error(`${op.id} is a ${def.kind} type, so it takes ${profiled ? 'profile and material, not layers' : 'layers, not profile or material'}`);
          if (Object.keys(op).length === 2) throw new Error('nothing to change: give at least one of name, predefined_type and layers, or profile and material');
          return op;
        }
        case 'create_element': {
          const cls = elementClass(a.ifc_class);
          const predefined = given(a.predefined_type) ? String(a.predefined_type).trim().toUpperCase() || null : null;
          if (predefined && !/^[A-Z][A-Z0-9_]*$/.test(predefined)) throw new Error('predefined_type must be a value of the class\'s list, such as COLUMN or STRIP_FOOTING (search_ifc_class gives them), or null');
          const objectType = text(a, 'object_type') ? text(a, 'object_type').trim() : null;
          if (predefined === 'USERDEFINED' && !objectType) throw new Error('USERDEFINED needs object_type, the name of its kind; or choose a value of the class\'s list (search_ifc_class)');
          const typed = elementType(cs, a, cls);
          const op = { tool: name, storey: text(a, 'storey'), ifc_class: cls, predefined_type: predefined, object_type: objectType || null, name: text(a, 'name'), at: null,
            z: number(a, 'z', { fallback: 0 }), rotation: number(a, 'rotation', { fallback: 0, unit: 'degrees' }), shape: null, stair: null, part_of: null, host: null };
          if (typed) op.type = typed.ref;
          if (partsOps.element(cs, a, op, { stairOf, rampOf, wholeRef, typed })) return op;
          if (given(a.ramp) && cls !== 'IfcRamp') throw new Error(`ramp is for IfcRamp; ${cls} takes ${cls === 'IfcStair' ? 'stair' : cls === 'IfcCurtainWall' ? 'curtain' : 'shape'}`);
          if (cls === 'IfcRamp') {
            if (given(a.shape) || given(a.stair) || given(a.curtain)) throw new Error('an IfcRamp takes ramp, not shape, stair or curtain');
            if (given(a.part_of) || given(a.host)) throw new Error('a ramp is not part_of another element and covers nothing, so part_of and host must be null');
            if (predefined && predefined !== 'STRAIGHT_RUN_RAMP') throw new Error('create_element makes straight ramps of one flight: predefined_type STRAIGHT_RUN_RAMP or null');
            op.at = point(a.at, 'at');
            // Only a ramp carries ramp (additive, catalogue 1.9.0).
            op.ramp = rampOf(a.ramp);
            return op;
          }
          if (cls === 'IfcStair') {
            if (given(a.shape) || given(a.curtain)) throw new Error('an IfcStair takes stair, not shape or curtain');
            if (given(a.part_of) || given(a.host)) throw new Error('a stair is not part_of another element and covers nothing, so part_of and host must be null');
            op.at = point(a.at, 'at');
            op.stair = stairOf(a.stair);
            if (op.stair.end) {
              // A straight stair from at to end (catalogue 1.34.0): it rises toward end, so rotation is null or that direction.
              const [ex, ey] = op.stair.end;
              const run = Math.hypot(ex - op.at[0], ey - op.at[1]);
              if (run < 0.1) throw new Error('stair.end must lie at least 0.1 m from at');
              const toward = Math.atan2(ey - op.at[1], ex - op.at[0]) * 180 / Math.PI;
              if (given(a.rotation) && Math.abs((((a.rotation - toward) % 360) + 540) % 360 - 180) > 0.01) throw new Error(`rotation ${fmt(a.rotation)} degrees is not the direction from at to stair.end (${fmt(Math.round((((toward % 360) + 360) % 360) * 100) / 100)} degrees); leave rotation null`);
              op.rotation = given(a.rotation) ? a.rotation : null;
              const s = op.stair;
              const n = s.risers !== null ? s.risers : s.rise !== null && s.rise !== undefined && s.riser_height !== null ? Math.round(s.rise / s.riser_height) : null;
              if (s.tread_length !== null && n !== null && Math.abs((n - 1) * s.tread_length - run) > 0.001) throw new Error(`stair.end lies ${fmt(Math.round(run * 1000) / 1000)} m from at, but ${n - 1} treads of ${fmt(s.tread_length)} m run ${fmt(Math.round((n - 1) * s.tread_length * 1000) / 1000)} m; leave tread_length null to fit them`);
            }
            const own = turns.formsOf(op.stair);
            if (own && predefined && !own.includes(predefined)) throw new Error(`a stair of this form is a ${own.join(' or a ')}: predefined_type that or null`);
            if (own) return op;
            const shape = !op.stair.turn ? 'STRAIGHT_RUN_STAIR' : op.stair.angle === 180 ? 'HALF_TURN_STAIR' : 'QUARTER_TURN_STAIR';
            if (predefined && predefined !== shape) throw new Error(`create_element makes straight stairs of one flight and, with stair.turn, quarter-turn and half-turn stairs of two: predefined_type ${shape} or null`);
            return op;
          }
          if (cls === 'IfcCurtainWall') {
            if (given(a.shape) || given(a.stair)) throw new Error('an IfcCurtainWall takes curtain, not shape or stair');
            if (given(a.at) || (given(a.z) && a.z !== 0) || (given(a.rotation) && a.rotation !== 0)) throw new Error('a curtain wall runs along its axis as a wall does: give curtain.start, curtain.end and curtain.base, and at, z and rotation null');
            if (given(a.part_of) || given(a.host)) throw new Error('a curtain wall is not part_of another element and covers nothing, so part_of and host must be null');
            if (predefined && predefined !== 'NOTDEFINED' && predefined !== 'USERDEFINED') throw new Error('an IfcCurtainWall is NOTDEFINED (null), or USERDEFINED with object_type; the app gives its panels CURTAIN_PANEL and its mullions and transoms MULLION');
            Object.assign(op, { z: null, rotation: null, curtain: curtainOf(a.curtain, typed) });
            // The parts' names in the person's language, as create_spaces names its rooms (the wheel falls back on English).
            op.part_names = { panel: t('ai.change.curtain.panel'), mullion: t('ai.change.curtain.mullion'), transom: t('ai.change.curtain.transom') };
            return op;
          }
          if (given(a.curtain)) throw new Error(`curtain is for IfcCurtainWall; ${cls} takes shape`);
          if (given(a.stair)) throw new Error(`stair is for IfcStair; ${cls} takes shape`);
          if (given(a.railing)) {
            if (cls !== 'IfcRailing') throw new Error(`railing is for IfcRailing; ${cls} takes shape`);
            if (given(a.shape)) throw new Error('an IfcRailing along an edge takes railing, not shape; for a straight railing give shape and leave railing null');
            if (given(a.host)) throw new Error('host is for IfcCovering; a railing on a stair or a slab is its part_of');
            // Only a railing along an edge carries railing (additive, catalogue 1.12.0); its path is in the storey's plane, so it has no at.
            op.rotation = 0;
            op.railing = railingOf(a.railing);
            if (given(a.part_of)) op.part_of = wholeRef(cs, a.part_of, 'part_of', ['create_element', 'create_roof']);
            if (op.railing.path === null) {
              // Along a stair (catalogue 1.34.0): a part of it that follows its flights, so no z or rotation of its own.
              if (!op.part_of) throw new Error('railing.path is null only for a railing along a stair: give part_of the stair, or give the path');
              const whole = stepOf(cs, op.part_of);
              if (whole && whole.ifc_class !== 'IfcStair') throw new Error(`part_of ${op.part_of} is a ${whole.ifc_class || whole.tool}; a railing with path null follows a stair`);
              if (given(a.z) && a.z !== 0) throw new Error('a railing along a stair follows its flights, so z must be null or 0');
              if (whole && whole.stair && op.railing.inset >= turns.widthOf(whole.stair) / 2) throw new Error(`railing.inset ${fmt(op.railing.inset)} m must be less than half the flight's width, ${fmt(turns.widthOf(whole.stair))} m`);
              Object.assign(op, { z: a.z === 0 ? 0 : null, rotation: a.rotation === 0 ? 0 : null });
            }
            return op;
          }
          // Without a shape (catalogue 1.49.0) the element has its type's, or a place alone; at null is then the storey's origin.
          if (!given(a.shape)) { if (given(a.at)) op.at = point(a.at, 'at'); if (!given(a.rotation)) op.rotation = null; } else op.shape = shapeOf(a.shape && typeof a.shape === 'object' && !Array.isArray(a.shape) && given(a.shape.alignment) ? Object.assign({}, a.shape, { cs }) : a.shape, typed);
          if (op.shape && op.shape.alignment) {
            if (['at', 'z', 'rotation', 'part_of', 'host', 'nested_in', 'ports'].some((k) => given(a[k]) && a[k] !== 0)) throw new Error('an element along shape.alignment lies where the line does, so at, z, rotation, part_of, host, nested_in and ports must be null');
            Object.assign(op, { at: null, z: null, rotation: null });
            return op;
          }
          if (op.shape && op.shape.path) {
            const why = Object.entries(NO_PATH).find(([x]) => cls === x || cls === x + 'StandardCase' || cls === x + 'ElementedCase');
            if (why) throw new Error(`shape.path is not for ${cls}: ${why[1]}`);
            if (given(a.at) || (given(a.z) && a.z !== 0) || (given(a.rotation) && a.rotation !== 0)) throw new Error('a beam along shape.path lies where the path does, so at, z and rotation must be null');
            Object.assign(op, { z: null, rotation: null });
          } else if (op.shape && op.shape.profile !== 'polygon') op.at = point(a.at, 'at');
          if (given(a.part_of)) op.part_of = wholeRef(cs, a.part_of, 'part_of', ['create_element', 'create_roof', 'create_assembly', 'create_slab', 'create_wall', 'create_wall_framing', 'append_element']);
          runs.ports(a, op, cls);
          if (given(a.host)) {
            if (cls !== 'IfcCovering') throw new Error('host is for IfcCovering: the element or space it covers; a part of a whole is part_of');
            op.host = wholeRef(cs, a.host, 'host', ['create_wall', 'create_slab', 'create_roof', 'create_element', 'create_spaces', 'split_space']);
          }
          return op;
        }
        case 'create_wall': {
          const start = point(a.start, 'start'); const end = point(a.end, 'end');
          if (Math.hypot(end[0] - start[0], end[1] - start[1]) < 0.01) throw new Error('start and end are the same point');
          if (given(a.like)) return likeWall(cs, a, start, end);
          const typed = typeOf(cs, a, 'wall', name);
          const op = { tool: name, storey: text(a, 'storey'), start, end, thickness: typed ? typedThickness(a, typed) : number(a, 'thickness', { fallback: 0.2, positive: true }), height: number(a, 'height', { fallback: 3, positive: true }), name: text(a, 'name') };
          if (typed) op.type = typed.ref;
          // base (catalogue 1.25.0): the wall's underside above or below its storey, as a basement wall on the slab's underside.
          const base = number(a, 'base');
          if (base !== null && Math.abs(base) > 20) throw new Error('base must be at most 20 m above or below the storey');
          if (base) op.base = base;
          const slant = forms.slant(a); if (slant) op.slant = slant;
          const through = forms.through(a, start, end); if (through) op.through = through;
          if (op.slant && op.through) throw new Error('a curved wall stands upright; leave slant or through null');
          if (a.partition === true) op.partition = true;  // PARTITIONING in the wheel when untyped; SOLIDWALL otherwise
          return common(a, op, true);
        }
        case 'create_slab': {
          const outline = given(a.outline) ? (Array.isArray(a.outline) ? corners(a.outline.map((p) => corner(p, 'outline'))) : null) : null;
          if (given(a.outline) && (!outline || outline.length < 3)) throw new Error('outline must be at least three [x, y] points, or null for the grid\'s extent');
          const typed = typeOf(cs, a, 'slab', name);
          const op = { tool: name, storey: text(a, 'storey'), outline, thickness: typed ? typedThickness(a, typed) : number(a, 'thickness', { fallback: 0.25, positive: true }), name: text(a, 'name') };
          if (typed) op.type = typed.ref;
          common(a, op, true);
          if (given(a.slope)) op.slope = slopeOf(a.slope, outline);
          const falls = forms.falls(a.falls);
          if (falls && op.slope) throw new Error('give slope or falls, not both');
          if (falls) op.falls = falls;
          const top = number(a, 'top'); if (top) op.top = top;
          // A part of a whole (catalogue 1.45.0): a roof's slab, a stair's or a ramp's landing, on the step only when given.
          if (given(a.part_of)) op.part_of = wholeRef(cs, a.part_of, 'part_of', ['create_element', 'create_roof', 'create_assembly']);
          return op;
        }
        case 'create_roof': {
          const shape = given(a.shape) ? String(a.shape).toLowerCase() : '';
          if (!ROOF_SHAPES.includes(shape)) throw new Error('shape must be gable, hip, shed, flat, gambrel or mansard');
          const tiered = shape === 'gambrel' || shape === 'mansard';
          if (!tiered && (given(a.lower_pitch) || given(a.break))) throw new Error('lower_pitch and break are for a gambrel or mansard roof; leave them null');
          const outline = given(a.outline) ? (Array.isArray(a.outline) ? corners(a.outline.map((p) => corner(p, 'outline'))) : null) : null;
          if (outline && !['flat', 'shed'].includes(shape) && arcs.curved(outline)) throw new Error(`arcs in the outline are for a flat or a shed roof, not a ${shape} roof; give [x, y] corners`);
          if (given(a.outline) && (!outline || outline.length < 3)) throw new Error('outline must be at least three [x, y] points, or null for the bounding box of the storey\'s walls');
          if (outline) { const b = bounds(arcs.chords(outline)); if (b[2] - b[0] < 0.1 || b[3] - b[1] < 0.1) throw new Error('outline must span at least 0.1 m along x and along y'); }
          const flat = shape === 'flat';
          const pitch = flat ? 0 : number(a, 'pitch', { fallback: shape === 'shed' ? 10 : tiered ? 25 : 30, unit: 'degrees' });
          if (!flat && (pitch <= 0 || pitch > 75)) throw new Error('pitch must be more than 0 and at most 75 degrees; use shape flat for a flat roof');
          const overhang = number(a, 'overhang', { fallback: flat ? 0 : 0.4 });
          if (overhang < 0) throw new Error('overhang must be zero or more (metres)');
          const ridge = given(a.ridge) ? String(a.ridge).toLowerCase() || null : null;
          if (ridge && ridge !== 'x' && ridge !== 'y') throw new Error('ridge must be x, y or null');
          // direction (catalogue 1.34.0): a gable's ridge or the way a shed roof falls, degrees counter-clockwise from x, instead of ridge.
          const direction = number(a, 'direction', { unit: 'degrees' });
          if (direction !== null && ridge) throw new Error('give ridge or direction, not both');
          if (direction !== null && shape !== 'gable' && shape !== 'shed') throw new Error(`direction is a gable's ridge or the way a shed roof falls; leave it null for a ${shape} roof`);
          const typed = typeOf(cs, a, 'roof', name);
          const op = { tool: name, storey: text(a, 'storey'), shape, outline, pitch, overhang, thickness: typed ? typedThickness(a, typed) : number(a, 'thickness', { fallback: 0.25, positive: true }), ridge: shape === 'gable' || shape === 'shed' || shape === 'gambrel' ? ridge : null, base: number(a, 'base'), name: text(a, 'name') };
          if (typed) op.type = typed.ref;
          if (direction !== null) op.direction = direction;
          if (given(a.pitches)) {
            if (shape !== 'hip' || !outline) throw new Error('pitches, one for each side of the outline, are for shape hip with an outline given');
            op.pitches = forms.pitches(a.pitches, outline);
          }
          if (tiered) {
            // Only a gambrel or mansard roof carries lower_pitch and break (additive, catalogue 1.14.0); the core takes a third of
            // half the span as the break when it is null, since only it knows the walls' extent.
            op.lower_pitch = number(a, 'lower_pitch', { fallback: 60, unit: 'degrees' });
            if (op.lower_pitch <= pitch || op.lower_pitch > 85) throw new Error(`lower_pitch must be steeper than pitch (${fmt(pitch)} degrees) and at most 85 degrees`);
            op.break = number(a, 'break', { positive: true });
            if (op.break !== null && outline) {
              const b = bounds(outline); const half = (shape === 'mansard' || !ridge ? Math.min(b[2] - b[0], b[3] - b[1]) : ridge === 'x' ? b[3] - b[1] : b[2] - b[0]) / 2;
              if (op.break > half - 0.05) throw new Error(`break must leave at least 0.05 m to the middle of the roof: less than ${fmt(Math.round((half - 0.05) * 1000) / 1000)} m`);
            }
          }
          return common(a, op, false);
        }
        case 'create_dormer': {
          // A dormer on a face of a roof (catalogue 1.19.0): the core fits it to the roof's faces, which only it can read.
          if (!given(a.roof_id)) throw new Error("roof_id is required: the ref, GlobalId or id of the roof");
          const roofId = idOrRef(cs, a.roof_id, 'roof_id');
          if (typeof roofId === 'string' && REF.test(roofId)) {
            const def = cs.ops.find((o) => o.ref === roofId);
            if (!def || def.tool !== 'create_roof') throw new Error(`roof_id ${roofId} is not a roof; give the ref of a create_roof step, or a roof's GlobalId or id`);
            if (!['gable', 'hip', 'shed'].includes(def.shape)) throw new Error(`a dormer goes on a gable, hip or shed roof, not on ${roofId}, a ${def.shape} roof`);
          }
          const side = given(a.side) ? String(a.side).trim().toLowerCase() : '';
          if (!['-x', '+x', '-y', '+y'].includes(side)) throw new Error("side must be -x, +x, -y or +y: the direction the roof's face falls toward");
          const shape = given(a.shape) ? String(a.shape).trim().toLowerCase() : 'gable';
          if (shape !== 'gable' && shape !== 'shed') throw new Error('shape must be gable or shed');
          const pitch = number(a, 'pitch', { fallback: shape === 'gable' ? 35 : 10, unit: 'degrees' });
          if (shape === 'gable' && (pitch < 5 || pitch > 75)) throw new Error("a gable dormer's pitch must be 5 to 75 degrees");
          if (shape === 'shed' && (pitch <= 0 || pitch > 73)) throw new Error("a shed dormer's pitch must be more than 0 degrees and at least 2 degrees gentler than the roof's");
          const wall = number(a, 'wall_thickness', { fallback: 0.15, positive: true });
          const width = number(a, 'width', { fallback: 1.8, positive: true });
          if (width < 2 * wall + 0.3) throw new Error(`width must leave at least 0.3 m between the cheek walls (${fmt(wall)} m thick)`);
          const setback = number(a, 'setback', { fallback: 0.5 });
          const overhang = number(a, 'overhang', { fallback: 0.2 });
          if (setback < 0 || overhang < 0) throw new Error('setback and overhang must be zero or more (metres)');
          const windowWidth = number(a, 'window_width', { positive: true });
          if (windowWidth === null && (given(a.window_height) || given(a.sill))) throw new Error('window_height and sill come only with window_width; leave them null for a dormer without a window');
          const sill = number(a, 'sill');
          if (sill !== null && sill < 0) throw new Error('sill must be zero or more (metres)');
          const op = { tool: name, roof_id: roofId, side, center: number(a, 'center'), shape, width, height: number(a, 'height', { fallback: 1.3, positive: true }), setback, pitch, overhang,
            thickness: number(a, 'thickness', { positive: true }), wall_thickness: wall, window_width: windowWidth, window_height: number(a, 'window_height', { positive: true }), sill, name: text(a, 'name') };
          // The parts' names in the person's language, after the dormer's own (P-1988).
          op.part_names = { front: t('ai.change.dormer.part.front'), cheek: t('ai.change.dormer.part.cheek'), opening: t('ai.change.dormer.part.opening'), window: t('ai.change.dormer.part.window') };
          return common(a, op, false);
        }
        // Catalogue 1.111.0: a piece of wall in an opening, that closes it or is sawn out for it (P-2546).
        case 'fill_wall_opening': {
          if (!given(a.id)) throw new Error('id is required: the opening, or the door or window in it');
          const status = given(a.status) ? String(a.status).trim().toUpperCase() : '';
          if (status !== 'NEW' && status !== 'DEMOLISH') throw new Error('status must be NEW (the piece closes the opening) or DEMOLISH (it is sawn out for the opening)');
          if (given(a.load_bearing) && typeof a.load_bearing !== 'boolean') throw new Error('load_bearing must be true, false or null (not given)');
          const typed = typeOf(cs, a, 'wall', name);
          return { tool: name, id: idOrRef(cs, a.id, 'id'), status, type: typed ? typed.ref : null, load_bearing: given(a.load_bearing) ? a.load_bearing : null, name: text(a, 'name') };
        }
        case 'create_opening': {
          let fill = given(a.fill) ? String(a.fill).toLowerCase() || null : null;
          if (fill && fill !== 'door' && fill !== 'window') throw new Error('fill must be door, window or null');
          if (!given(a.wall_id)) throw new Error('wall_id is required');
          const typed = fillType(cs, a, fill);
          if (typed) fill = typed.fill;
          // Catalogue 1.76.0: a round opening or recess, offset and sill where the square round it starts.
          const round = number(a, 'diameter', { positive: true });
          if (round !== null && (fill || typed)) throw new Error('a round opening holds no door or window: leave fill and type null, or give width and height');
          if (round !== null && (given(a.width) || given(a.height))) throw new Error('give diameter for a round opening, or width and height, not both');
          const op = round !== null ? { tool: name, wall_id: idOrRef(cs, a.wall_id, 'wall_id'), offset: number(a, 'offset', { fallback: 0 }), width: null, height: null, diameter: round, sill: number(a, 'sill', { fallback: 0 }), fill, name: text(a, 'name') }
            : { tool: name, wall_id: idOrRef(cs, a.wall_id, 'wall_id'), offset: number(a, 'offset', { fallback: 0 }), width: typed ? fillSize(a, typed, 'width') : number(a, 'width', { fallback: 0.9, positive: true }),
            height: typed ? fillSize(a, typed, 'height') : number(a, 'height', { fallback: 2.1, positive: true }), sill: number(a, 'sill', { fallback: 0 }), fill, name: text(a, 'name') };
          const recess = number(a, 'depth', { positive: true });
          if (recess !== null && (fill || typed)) throw new Error('a recess (depth) holds no door or window: leave fill and type null, or depth null for an opening through the wall');
          // Catalogue 1.88.0: how a door opens, and the face it opens toward also without a type.
          const operation = given(a.operation) ? String(a.operation).trim().toUpperCase() : '';
          if (operation && fill !== 'door') throw new Error('operation is how a door opens: give it with fill door, or leave it null');
          if (operation && !/^[A-Z][A-Z_]{0,59}$/.test(operation)) throw new Error('operation is a value of IfcDoorTypeOperationEnum, such as SINGLE_SWING_LEFT');
          if (typed || recess !== null || (fill && given(a.side))) {
            const side = given(a.side) ? String(a.side).trim().toLowerCase() : 'left';
            if (side !== 'left' && side !== 'right') throw new Error('side must be left or right, seen from the wall\'s start toward its end, or null for left');
            if (typed) op.type = typed.ref;
            op.side = side;
          }
          // A recess cut that deep from the side's face; the core refuses one as deep as the wall is thick.
          if (recess !== null) op.depth = recess;
          if (operation) op.operation = operation;
          return op;
        }
        case 'create_spaces': {
          const storey = text(a, 'storey');
          let rooms = null;
          if (given(a.rooms)) {
            if (!Array.isArray(a.rooms) || !a.rooms.length) throw new Error('rooms must be a list of {at or index, name, long_name}, or null for every room');
            if (a.rooms.length > MAX_ROOMS) throw new Error(`at most ${MAX_ROOMS} rooms in one step`);
            if (!storey) throw new Error('name the storey the rooms are on; storey null goes with rooms null (every room on every storey)');
            const indexes = new Set();
            rooms = a.rooms.map((r, i) => {
              const which = `room ${i + 1}`;
              if (!r || typeof r !== 'object') throw new Error(`${which} must be {at or index, name, long_name}`);
              // Drawn by its outline (catalogue 1.50.0), inside the walls or where there are none.
              if (given(r.outline) && (given(r.at) || given(r.index))) throw new Error(`${which} has an outline: leave at and index null`);
              if (!given(r.outline) && given(r.at) === given(r.index)) throw new Error(`${which} needs either at, an [x, y] point inside it in metres, or index, its index in get_topology`);
              if (!given(r.name)) throw new Error(`${which} needs a name`);
              if (given(r.index) && (!Number.isInteger(r.index) || r.index < 1)) throw new Error(`${which}: index must be a whole number from 1`);
              if (given(r.index) && indexes.has(r.index)) throw new Error(`${which}: index ${r.index} is listed twice`);
              if (given(r.index)) indexes.add(r.index);
              return roomExtras(r, Object.assign(given(r.outline) ? { outline: outlineOf(r.outline, `${which}: outline`, 0.01, true) } : {}, { at: given(r.at) ? point(r.at, `${which}: at`) : null, index: given(r.index) ? r.index : null, name: String(r.name).slice(0, TEXT), long_name: text(r, 'long_name') }));
            });
            // Said by position, not by the number itself: a message never quotes what the AI sent (prompt injection, SA-94).
            const twice = rooms.findIndex((r, i) => r.number && rooms.findIndex((o) => o.number === r.number) !== i);
            if (twice >= 0) throw new Error(`room ${twice + 1} has the number of room ${rooms.findIndex((o) => o.number === rooms[twice].number) + 1}; a room number is unique in the building`);
          }
          // Without a list the wheel names the rooms itself: the person's word for a room with {n} for its index.
          return { tool: name, storey, rooms, height: number(a, 'height', { positive: true }), default_name: rooms ? null : t('ai.change.spaces.name') };
        }
        case 'set_properties': {
          // (resourceTargets below gives materials and profiles their form.)
          const pset = text(a, 'pset', { required: true });
          if (!Array.isArray(a.properties) || !a.properties.length) throw new Error('properties must be a list of {name, value}');
          if (/^(pset|qto)_$/i.test(pset.trim())) throw new Error(`${pset} is no set's name: give IFC's set, such as Pset_WallCommon, or a set of your own, such as SE-ACME-42_Acoustics`);
          const properties = {};
          for (const [k, p] of a.properties.entries()) {
            if (!p || !given(p.name) || p.value === null || p.value === undefined) throw new Error('every property needs a name and a value');
            properties[String(p.name).slice(0, TEXT)] = propertyValue(p.value, `property ${k + 1}`);
          }
          // The objects, and since catalogue 1.41.0 materials and profiles by name or STEP id: at least one of the three.
          const op = { tool: name };
          if (given(a.ids) && (!Array.isArray(a.ids) || a.ids.length)) op.ids = idList(cs, a.ids);
          resourceTargets(a, op);
          if (!op.ids && !op.materials && !op.profiles) throw new Error('give ids, materials or profiles: what the set goes on');
          return Object.assign(op, { pset, properties });
        }
        case 'add_classification': {  // a system with nothing classified yet (catalogue 1.61.0)
          const op = { tool: name, system: text(a, 'system', { required: true }) };
          for (const key of ['edition', 'source', 'dictionary_uri']) { const v = text(a, key); if (v) op[key] = v; }
          const says = partsOps.longText(a, 'system_description'); if (says) op.system_description = says;
          return op;
        }
        case 'set_classification': {
          const system = text(a, 'system', { required: true });
          const className = text(a, 'name', { required: true });
          const op = { tool: name, ...targetsOf(cs, a), system, code: text(a, 'code'), name: className, uri: text(a, 'uri') };
          for (const key of ['edition', 'source', 'dictionary_uri']) { const v = text(a, key); if (v) op[key] = v; }
          for (const key of ['system_description', 'description']) { const v = partsOps.longText(a, key); if (v) op[key] = v; }  // the system's facts, when given
          const parents = parentsOf(a.parents, op.code, className);
          if (parents) op.parents = parents;  // the classes above it, when given (core 1.7.0)
          return op;
        }
        case 'set_reference_designation': {  // IEC 81346 in the Tag (catalogue 1.21.0); the core checks the form again
          const list = a.designations;
          if (!Array.isArray(list) || !list.length) throw new Error('designations must be a list of {id, designation}');
          if (list.length > MAX_IDS) throw new Error(`at most ${MAX_IDS} designations in one step`);
          const designations = list.map((d, i) => {
            if (!d || typeof d !== 'object') throw new Error('each designation is {id, designation}');
            const id = idOrRef(cs, d.id, 'designations');
            if (d.designation === null || d.designation === undefined || String(d.designation).trim() === '') return { id, designation: null };
            const designation = String(d.designation).replace(/\s+/g, '');
            if (designation.length > TEXT || !REFERENCE_DESIGNATION.test(designation)) throw new Error(`designations, item ${i + 1}: the designation is not a reference designation: aspects that begin with =, -, +, % or # (such as =A1-UAA001)`);
            return { id, designation };
          });
          return { tool: name, designations };
        }
        case 'remove_classification':  // the class of the code, else of the name, else every class of the system (core 1.6.0)
          return { tool: name, ...targetsOf(cs, a), system: text(a, 'system', { required: true }), code: text(a, 'code'), name: text(a, 'name') };
        case 'assign': {
          const storey = text(a, 'storey'); const material = text(a, 'material');
          // Any other spatial element than a storey (catalogue 1.48.0), such as the building for a lift.
          const container = given(a.container) ? placeRef(cs, a.container, 'container', ['create_site', 'create_building', 'copy_building', 'create_spatial'], 'a spatial element') : null;
          if (storey && container !== null) throw new Error('give storey or container, not both');
          if (!storey && !material && container === null) throw new Error('give a storey or another container, a material or both');
          const op = Object.assign({ tool: name, ids: idList(cs, a.ids), storey, material }, container !== null ? { container } : {});
          if (given(a.category)) {
            const category = String(a.category).trim().toLowerCase();
            if (!material) throw new Error('category goes with a material');
            if (!MATERIAL_CATEGORIES.includes(category)) throw new Error(`category must be ${MATERIAL_CATEGORIES.join(', ')} or null`);
            op.category = category;  // IfcMaterial.Category
          }
          return op;
        }
        case 'set_material': {
          const material = text(a, 'material', { required: true });
          let category = null;
          if (given(a.category)) {
            category = String(a.category).trim().toLowerCase();
            if (!MATERIAL_CATEGORIES.includes(category)) throw new Error(`category must be ${MATERIAL_CATEGORIES.join(', ')} or null`);
          }
          const density = number(a, 'density', { unit: 'kg/m³', positive: true });
          if (density !== null && density > MAX_DENSITY) throw new Error(`density is kg/m³, at most ${MAX_DENSITY}`);
          const resource = resourceOf(a.resource);
          const op = { tool: name, material, category, density, resource };  // IfcMaterial.Category, Pset_MaterialCommon.MassDensity, IfcLibraryReference
          // A new name and IfcMaterial.Description (catalogue 1.32.0), on the step only when given; an empty description clears it.
          if (given(a.rename)) {
            if (typeof a.rename !== 'string' || a.rename.trim().length > TEXT) throw new Error(`rename is the material's new name, at most ${TEXT} characters`);
            op.rename = a.rename.trim();
          }
          if (a.description !== undefined && a.description !== null) {
            if (typeof a.description !== 'string' || a.description.length > TEXT) throw new Error(`description is a text of at most ${TEXT} characters, or null`);
            op.description = a.description;
          }
          if (category === null && density === null && !resource && op.rename === undefined && op.description === undefined) throw new Error('give a category, a density, a resource, a new name (rename), a description or more of them');
          return op;
        }
        case 'edit_element': return editOp(cs, a);
        case 'transform_elements': {
          const op = { tool: name, ids: idList(cs, a.ids), dx: number(a, 'dx', { fallback: 0 }), dy: number(a, 'dy', { fallback: 0 }), dz: number(a, 'dz', { fallback: 0 }) };
          if (!op.dx && !op.dy && !op.dz) throw new Error('nothing to move: dx, dy and dz are all zero');
          following(a, op);
          return op;
        }
        // Turn, mirror and copy (core 1.11.0, fas 4): in the storey's plane, in metres and degrees.
        case 'rotate_elements': {
          const op = { tool: name, ids: idList(cs, a.ids), angle: number(a, 'angle', { required: true, unit: 'degrees' }), about: point(a.about, 'about') };
          const rest = op.angle % 360;
          if (Math.abs(rest) < 1e-9 || Math.abs(Math.abs(rest) - 360) < 1e-9) throw new Error('nothing to turn: angle is a whole turn');
          following(a, op);  // catalogue 1.76.0: what a pipe, duct or cable is connected to
          return op;
        }
        case 'mirror_elements': {
          const op = { tool: name, ids: idList(cs, a.ids), start: point(a.start, 'start'), end: point(a.end, 'end') };
          if (Math.hypot(op.end[0] - op.start[0], op.end[1] - op.start[1]) < 0.01) throw new Error('start and end are the same point: give two points of the mirror line');
          return op;
        }
        case 'copy_elements': return copyOp(cs, a);
        case 'split_wall': {
          // Split a wall at a distance from its start (catalogue 1.22.0): the core checks the openings, which only it can read.
          if (!given(a.id)) throw new Error('id is required: the ref, GlobalId or id of the wall to split');
          const at = number(a, 'at', { required: true, positive: true });
          if (at < LIMITS.min_wall_length) throw new Error(`at must leave at least ${fmt(LIMITS.min_wall_length)} m of the wall before the split`);
          return { tool: name, id: idOrRef(cs, a.id, 'id'), at };
        }
        case 'split_slab': {
          // Split a slab along a line (catalogue 1.63.0): the core carries the line on to the slab's edges, and checks what stands across it.
          if (!given(a.id)) throw new Error('id is required: the ref, GlobalId or id of the slab to split');
          if (!Array.isArray(a.line) || a.line.length !== 2) throw new Error('line must be two [x, y] points');
          const line = a.line.map((q) => point(q, 'line'));
          if (Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]) < 0.001) throw new Error('the two points of line are the same');
          const op = /** @type {any} */ ({ tool: name, id: idOrRef(cs, a.id, 'id'), line });
          // Since catalogue 1.69.0, on the step only when given.
          if (given(a.across)) {
            if (String(a.across).trim().toLowerCase() !== 'whole') throw new Error('across must be whole, or null');
            op.across = 'whole';
          }
          if (a.drains !== undefined && a.drains !== null) {
            if (!Array.isArray(a.drains) || !a.drains.length || a.drains.length > LIMITS.slab_max_drains) throw new Error(`drains must be 1 to ${LIMITS.slab_max_drains} [x, y] points`);
            op.drains = a.drains.map((q) => point(q, 'drains'));
          }
          return op;
        }
        case 'merge_walls': {
          const ids = idList(cs, a.ids);
          if (ids.length !== 2) throw new Error('ids must be two walls: the one that stays, then the one merged into it');
          if (String(ids[0]) === String(ids[1])) throw new Error('ids must be two different walls');
          return { tool: name, ids };
        }
        case 'align_walls': {
          // Align walls with a parallel wall (catalogue 1.23.0): the core checks that they are walls, parallel and on its storey.
          const side = given(a.side) ? String(a.side).trim().toLowerCase() : '';
          if (!['left', 'centre', 'right'].includes(side)) throw new Error('side must be left, centre or right: the face of the wall to, seen from its start toward its end');
          if (!given(a.to)) throw new Error('to is required: the ref, GlobalId or id of the wall the others are aligned with');
          const op = { tool: name, ids: idList(cs, a.ids), to: idOrRef(cs, a.to, 'to'), side };
          if (op.ids.some((x) => String(x) === String(op.to))) throw new Error('ids must not hold the wall to, which the others are aligned with');
          return op;
        }
        case 'extend_walls': {
          if (!given(a.to)) throw new Error('to is required: the ref, GlobalId or id of the slab or roof above the walls');
          return { tool: name, ids: idList(cs, a.ids), to: idOrRef(cs, a.to, 'to') };
        }
        case 'create_footings': {
          const ids = idList(cs, a.ids);
          if (new Set(ids.map(String)).size !== ids.length) throw new Error('ids must not name a wall twice');
          // A footing type (catalogue 1.24.0) gives the width and depth by its rectangular profile; without one both are required.
          const typed = footingType(cs, a);
          const size = (key) => {
            const own = number(a, key, { required: !typed, positive: true });
            const of = typed && typed.profile ? (key === 'width' ? typed.profile.x : typed.profile.y) : null;
            if (own !== null && of !== null && Math.abs(own - of) > 0.0005) throw new Error(`${key} ${fmt(own)} m differs from the ${fmt(of)} m of type ${typed.ref}'s profile; leave width and depth null`);
            return of !== null ? of : own;
          };
          const op = { tool: name, ids, width: size('width'), depth: size('depth'), name: text(a, 'name') };
          if (typed) op.type = typed.ref;
          const below = number(a, 'below'); // How far under the walls' base its top lies (catalogue 1.67.0).
          if (below !== null && (below < 0 || below > LIMITS.max_depth)) throw new Error(`below is 0 to ${LIMITS.max_depth} m, or null`);
          if (below !== null) op.below = below; // 0 is at the base also over a slab, null under the slab (catalogue 1.136.0)
          return op;
        }
        case 'delete_elements': {
          if (a.confirm !== true) throw new Error('deleting needs confirm: true, and only when the person asked for it in this conversation');
          // Since catalogue 1.47.0 what the deleted holds: contents delete or move, and container, by name or as an element.
          const contents = given(a.contents) ? String(a.contents).trim() : null;
          if (contents !== null && contents !== 'delete' && contents !== 'move') throw new Error('contents is delete (what the deleted holds goes too) or move (it is put in container, or in the nearest container), or null');
          const to = given(a.container) && String(a.container).trim() ? a.container : null;
          if (to !== null && contents !== 'move') throw new Error('container goes with contents: move; it names where the contents are put');
          const container = to === null ? null : typeof to === 'number' || REF.test(String(to).trim()) ? idOrRef(cs, typeof to === 'number' ? to : String(to).trim(), 'container') : String(to).trim();
          if (typeof container === 'string' && container.length > TEXT) throw new Error(`container is longer than ${TEXT} characters`);
          if (given(a.opening) && a.opening !== 'delete' && a.opening !== 'keep') throw new Error('opening is delete (the hole goes with the door or the window) or keep (the hole stays open), or null for delete');
          return Object.assign({ tool: name, ids: idList(cs, a.ids), confirm: true }, contents ? { contents } : {}, container !== null ? { container } : {});
        }
        case 'set_site': {
          const latitude = number(a, 'latitude', { required: true, unit: 'degrees' });
          const longitude = number(a, 'longitude', { required: true, unit: 'degrees' });
          if (latitude < -90 || latitude > 90) throw new Error('latitude must be between -90 and 90 degrees');
          if (longitude < -180 || longitude > 180) throw new Error('longitude must be between -180 and 180 degrees');
          const crs = text(a, 'crs');
          const eastings = number(a, 'eastings'); const northings = number(a, 'northings');
          if (crs) {
            if (!/^EPSG:\d+$/i.test(crs)) throw new Error('crs must be an EPSG code such as EPSG:3006');
            if (eastings === null || northings === null) throw new Error('eastings and northings (metres) are required with crs');
          } else if (eastings !== null || northings !== null) throw new Error('eastings and northings need a crs such as EPSG:3006');
          return verticalDatum(a, crs, { tool: name, latitude, longitude, elevation: number(a, 'elevation'), crs: crs ? crs.toUpperCase() : null, eastings, northings, rotation: number(a, 'rotation', { fallback: 0, unit: 'degrees' }), site_name: text(a, 'site_name') });
        }
        case 'normalize_georeference': {  // the site's placement into the map conversion (catalogue 1.46.0); only what is given is on the step
          const crs = text(a, 'crs');
          if (crs && !/^EPSG:\d+$/i.test(crs.trim())) throw new Error('crs must be an EPSG code such as EPSG:3006');
          const eastings = number(a, 'eastings'); const northings = number(a, 'northings');
          const height = number(a, 'height'); const rotation = number(a, 'rotation', { unit: 'degrees' });
          if (crs && (eastings === null || northings === null)) throw new Error('eastings and northings (metres) are required with crs');
          if (!crs && [eastings, northings, height, rotation].some((v) => v !== null)) throw new Error('eastings, northings, height and rotation need a crs such as EPSG:3006, and are only for a model without a map conversion');
          return crs ? Object.assign({ tool: name, crs: crs.trim().toUpperCase(), eastings, northings }, height !== null ? { height } : {}, rotation !== null ? { rotation } : {}) : { tool: name };
        }
        case 'set_responsible_party': return partyOp(a);
        case 'set_document': {  // a reference to a document outside the model, such as the plan on the IfcSite (core 1.9.0)
          // null keeps what the reference has, an empty text takes it off (core 1.85.0).
          const cut = (key, n) => (typeof a[key] === 'string' || given(a[key]) ? String(a[key]).trim().slice(0, n) : null);
          // The address is never cut: a cut address points somewhere else (as the server, SA-311).
          const location = typeof a.location === 'string' ? a.location.trim() : null;
          if (location && location.length > LIMITS.location_length) throw new Error(`location is longer than ${LIMITS.location_length} characters`);
          const op = { tool: name, ids: idList(cs, a.ids), name: cut('name', LIMITS.document_text_length), identification: cut('identification', LIMITS.document_text_length),
            location, description: cut('description', LIMITS.document_text_length) };
          // The document itself, with its revision and its days (core 1.97.0); an empty text is none.
          if (cut('revision', 1) !== null) op.revision = cut('revision', LIMITS.document_text_length);
          for (const key of ['created', 'revised', 'valid_from', 'valid_until']) if (typeof a[key] === 'string' && !a[key].trim()) op[key] = ''; else if (given(a[key])) op[key] = dayOf(a[key], key);
          if (cut('purpose', 1) !== null) op.purpose = cut('purpose', LIMITS.document_text_length);
          if (['revision', 'created', 'revised', 'valid_from', 'valid_until', 'purpose'].some((k) => op[k] !== undefined) && !op.identification) throw new Error('identification is required with revision, created, revised, valid_from, valid_until or purpose: the document\'s identity in its register');
          if (op.valid_from && op.valid_until && op.valid_until < op.valid_from) throw new Error(`valid_until ${op.valid_until} is before valid_from ${op.valid_from}`);
          if (op.location && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\S+$/.test(op.location)) throw new Error('location must be an address (a URI such as https://...), or null');
          if (!op.name && !op.identification && !op.location) throw new Error('name, identification or location is required: say which document');
          if (a.remove !== undefined && a.remove !== null && typeof a.remove !== 'boolean') throw new Error('remove must be true, false or null');
          if (a.remove === true) op.remove = true;
          return op;
        }
        case 'set_group': {  // a zone of spaces or a system of elements (core 1.19.0); which class a system becomes, the core says
          // Since catalogue 1.48.0 id names a group of any class instead of kind and name.
          const id = given(a.id) ? idOrRef(cs, a.id, 'id') : null;
          const kind = given(a.kind) ? String(a.kind).trim().toLowerCase() : id !== null ? null : '';
          if (id !== null && (kind !== null || given(a.name))) throw new Error('id names the group, so kind and name must be null');
          if (id !== null && madeBy(cs, id) && madeBy(cs, id) !== 'create_group') throw new Error(`id ${id} is made by ${madeBy(cs, id)}; id names a group`);
          if (id === null && !GROUP_KINDS.includes(kind)) throw new Error(`kind must be ${either(GROUP_KINDS)}, or null with id`);
          const groupName = given(a.name) ? String(a.name).trim().slice(0, TEXT) : id !== null ? null : '';
          if (groupName === '') throw new Error('name is required: the zone\'s or system\'s name, such as Lgh 1101 or VS1');
          const predefined = given(a.predefined_type) ? String(a.predefined_type).trim().toUpperCase() : null;
          if (predefined !== null && !/^[A-Z]+$/.test(predefined)) throw new Error('predefined_type is a value of IFC\'s enumeration in capitals, such as HEATING or LOADBEARING, or null');
          if (predefined !== null && kind === 'zone') throw new Error('a zone takes no predefined_type; leave it null');
          if (predefined === 'USERDEFINED' || predefined === 'NOTDEFINED') throw new Error('predefined_type must name the system\'s type, such as HEATING or LOADBEARING; null for a system of no type');
          if (a.remove !== undefined && a.remove !== null && typeof a.remove !== 'boolean') throw new Error('remove must be true, false or null');
          const long = given(a.long_name) ? String(a.long_name).trim().slice(0, TEXT) || null : null;
          const op = { tool: name, kind, name: groupName, ids: idList(cs, a.ids), predefined_type: predefined, long_name: long };
          if (id !== null) op.id = id;
          if (a.remove === true) op.remove = true;
          return op;
        }
        case 'set_approval': {  // an approval of objects, such as a control area released for construction (core 1.21.0); no person
          const approvalName = given(a.name) ? String(a.name).trim().slice(0, TEXT) : '';
          if (!approvalName) throw new Error('name is required: the approval\'s name, such as Release of control area B2');
          const opt = (key) => given(a[key]) ? String(a[key]).trim().slice(0, TEXT) || null : null;
          const date = opt('date');
          if (date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date must be YYYY-MM-DD, or null');
          if (a.remove !== undefined && a.remove !== null && typeof a.remove !== 'boolean') throw new Error('remove must be true, false or null');
          const op = { tool: name, name: approvalName, identifier: opt('identifier'), status: opt('status'), level: opt('level'), description: given(a.description) ? String(a.description).trim().slice(0, LIMITS.description_length || TEXT) || null : null, date, ids: idList(cs, a.ids) };
          if (given(a.identifier) && String(a.identifier).trim().length > TEXT) throw new Error(`identifier has at most ${TEXT} characters, as the approval is found by it`);
          // The requirement it answers, and one of its metrics (catalogue 1.116.0); an empty objective unties it.
          for (const key of ['objective', 'metric']) if (typeof a[key] === 'string' && (a[key].trim() || key === 'objective')) op[key] = a[key].trim().slice(0, TEXT); else if (Number.isInteger(a[key]) && a[key] > 0) op[key] = a[key];
          if (op.metric !== undefined && !op.objective) throw new Error("metric names one of an objective's metrics: give the objective too");
          for (const key of ['requested_by', 'given_by']) if (typeof a[key] === 'string') op[key] = a[key].trim().slice(0, TEXT);  // organisations; an empty text takes one off (core 1.85.0)
          // The person of a role, only as somebody wrote it (B-310); an empty object takes one off.
          for (const key of ['requested_by_person', 'given_by_person']) if (given(a[key])) {
            op[key] = personOf(a[key], key);
          }
          if (a.remove === true) op.remove = true;
          return op;
        }
        // Types from libraries (core 1.10.0, fas 4): a library is named by its dataset's id, which the app opens for the wheel.
        case 'append_type': return { tool: name, library: libraryOf(a), type: text(a, 'type', { required: true }).trim() };
        case 'update_type': return { tool: name, id: idOrRef(cs, a.id, 'id'), library: libraryOf(a) };
        case 'change_type': return { tool: name, ids: idList(cs, a.ids), type: idOrRef(cs, a.type, 'type') };
        case 'lift_type': return { tool: name, library: libraryOf(a), type: text(a, 'type', { required: true }).trim() };
        // A door's or window's lining and panels (core 1.12.0): only what is given lands on the step; the core keeps the rest.
        case 'edit_fill_type': {
          const op = { tool: name, type: idOrRef(cs, a.type, 'type') };
          if (given(a.operation) && given(a.partitioning)) throw new Error('give operation for a door type or partitioning for a window type, not both');
          for (const [key, values] of [['operation', DOOR_OPERATIONS], ['partitioning', WINDOW_PARTITIONS]]) {
            if (!given(a[key])) continue;
            const value = String(a[key]).trim().toUpperCase().replace(/[\s-]+/g, '_');
            if (!values.includes(value)) throw new Error(`${key} must be ${either(values)}`);
            op[key] = value;
          }
          for (const [key, lo, hi] of [['lining_depth', 0.05, 2], ['lining_thickness', 0.01, 0.5], ['frame_depth', 0.01, 0.5], ['width', 0.3, 20], ['height', 0.3, 20]]) {
            const v = number(a, key, { positive: true });
            if (v === null) continue;
            if (v < lo || v > hi) throw new Error(`${key} must be ${lo} to ${hi} m`);
            op[key] = v;
          }
          doorExtras(a, op, op.partitioning ? 'window' : 'door');
          if (Object.keys(op).length < 3) throw new Error('nothing to change: give operation or partitioning, lining_depth, lining_thickness, frame_depth, or a door type\'s transom, threshold or casings');
          return op;
        }
        case 'purge_unused': {
          if (a.confirm !== true) throw new Error('purging needs confirm: true, and only when the person asked for it in this conversation');
          return { tool: name, confirm: true };
        }
        case 'remove_psets': return removePsetsOp(cs, a);
        case 'remove_properties': return removePropertiesOp(cs, a);
        case 'set_quantities': return setQuantitiesOp(cs, a);
        // compute_quantities (catalogue 1.37.0, PLAN 19 a): base quantities measured on the geometry for the elements of ids, or with
        // ids null for every element and space of the model; the step holds ids only when given, as remove_psets.
        case 'compute_quantities': return given(a.ids) ? { tool: name, ids: idList(cs, a.ids) } : { tool: name };
        case 'tidy_owner_history': {
          if (a.confirm !== true) throw new Error('tidying the owner histories needs confirm: true, and only when the person asked for it in this conversation');
          if (given(a.anonymise) && typeof a.anonymise !== 'boolean') throw new Error('anonymise is true, false or null');
          return a.anonymise === true ? { tool: name, anonymise: true, confirm: true } : { tool: name, confirm: true };
        }
        case 'tidy_relations': {
          if (a.confirm !== true) throw new Error('tidying the relationships needs confirm: true, and only when the person asked for it in this conversation');
          return { tool: name, confirm: true };
        }
        case 'change_class': return changeClassOp(cs, a);
        case 'define_pset_template': return psetTemplateOp(a);
        case 'set_attributes': return attributesOp(cs, a);
        case 'set_entity_attributes': return entityAttributesOp(cs, a);
        case 'create_assembly': return assemblyOp(cs, a);
        case 'remove_assembly': return { tool: name, ids: idList(cs, a.ids) };
        case 'array_elements': return arrayOp(cs, a);
        case 'create_coverings': return coveringsOp(cs, a);
        case 'create_slab_opening': return slabOpeningOp(cs, a);
        case 'define_type_from_element': return typeFromElementOp(cs, a);
        case 'update_type_from_element': return typeFollowOp(cs, a);
        case 'create_type': return createTypeOp(a);
        case 'move_origin': return moveOriginOp(cs, a);
        case 'set_type_solids': return typeSolidsOp(cs, a);
        case 'create_separation_line': return separationLineOp(a);
        case 'create_terrain': return terrainOp(a);
        case 'cut_terrain': return cutTerrainOp(cs, a);
        case 'create_building': return buildingOp(cs, a);
        case 'create_site': return siteOp(cs, a);
        case 'create_grid': return gridOp(cs, a);
        case 'edit_grid': return editGridOp(cs, a);
        case 'create_dimension': return dimensionOp(cs, a);
        case 'create_line': return lineOp(cs, a);
        case 'create_annotation': return annotationOp(cs, a);
        case 'create_spatial': return spatialOp(cs, a);
        case 'create_group': return groupOp(cs, a);
        case 'create_port': return portOp(cs, a);
        case 'connect_ports': return connectOp(cs, a);
        case 'add_to_assembly': return addToAssemblyOp(cs, a);
        case 'create_existing_building': return existingBuildingOp(cs, a);
        case 'create_property_line': return propertyLineOp(cs, a);
        case 'edit_property_line': return editLineOp(cs, a);
        case 'copy_building': return copyBuildingOp(cs, a);
        case 'create_drawing': return drawingOp(cs, a, false);
        case 'update_drawing': return drawingOp(cs, a, true);
        case 'remove_drawing': {
          const id = drawingId(cs, a.id);
          if (a.confirm !== true) throw new Error('removing a drawing needs confirm: true, and only when the person asked for it in this conversation');
          return { tool: name, id, confirm: true };
        }
        case 'set_material_style': return materialStyleOp(a);
        case 'set_status': {
          const status = given(a.status) ? String(a.status).trim().toUpperCase() : '';
          if (!ELEMENT_STATUSES.includes(status)) throw new Error(`status must be ${either(ELEMENT_STATUSES)} (IFC's PEnum_ElementStatus)`);
          const ids = idList(cs, a.ids);
          for (const id of ids) {
            const tool = madeBy(cs, id);
            if (tool && (TYPE_STEPS.includes(tool) || NOT_STATUSED.includes(tool))) throw new Error(`${id} is made by ${tool}: a status is an element's own, and ${TYPE_STEPS.includes(tool) ? 'a type stands for elements of every status' : 'it has no common set with Status'}`);
          }
          return { tool: name, ids: [...new Set(ids)], status };
        }
        case 'create_phase': return phaseOp(cs, a);
        case 'assign_phase': {
          const ids = idList(cs, a.ids);
          for (const id of ids) {
            const tool = madeBy(cs, id);
            if (tool && (TYPE_STEPS.includes(tool) || tool === 'create_phase' || tool === 'create_drawing' || writePlanning.CREATES.includes(tool) || writeAnalysis.CREATES.includes(tool))) throw new Error(`${id} is made by ${tool}; a phase builds or takes down elements, never types, phases or drawings, nor schedules, costs or the analysis`);
          }
          const op = { tool: name, ids: [...new Set(ids)], phase: phaseId(cs, a.phase, 'phase') };
          if (given(a.remove) && typeof a.remove !== 'boolean') throw new Error('remove must be true, false or null');
          if (a.remove === true) op.remove = true;
          return op;
        }
        case 'remove_phase': {
          const id = phaseId(cs, a.id, 'id');
          if (a.confirm !== true) throw new Error('removing a phase needs confirm: true, and only when the person asked for it in this conversation');
          return { tool: name, id, confirm: true };
        }
        default: throw new Error(`unknown tool ${name}`);
      }
    }
    /** set_status's values, IFC's PEnum_ElementStatus (catalogue 1.35.0), and create_phase's IfcTaskTypeEnum without USERDEFINED. */
    const ELEMENT_STATUSES = ENUMS.element_statuses;
    const TASK_TYPES = ENUMS.task_types;
    /** The steps whose refs have no common set with Status: spaces, drawings, phases, buildings, the lines of a plot, groups and ports. */
    const NOT_STATUSED = ['create_spaces', 'split_space', 'create_alignment', 'create_drawing', 'create_phase', 'create_building', 'copy_building', 'create_property_line', 'create_site', 'create_grid', 'create_dimension', 'create_line', 'create_annotation', 'create_surface_feature', 'create_pavement', 'create_spatial',
      'create_group', 'create_port', ...writePlanning.CREATES, ...writeAnalysis.CREATES, 'add_classification'];
    /** A day YYYY-MM-DD that is one of the calendar's. @param {any} v @param {string} key */
    function dayOf(v, key) {
      if (!given(v)) return null;
      const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim()) : null;
      const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
      if (!d || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) throw new Error(`${key} is a day, YYYY-MM-DD, or null`);
      return v.trim();
    }
    /** assign_phase's phase, remove_phase's id and create_phase's sequence_after: a phase's GlobalId, id, ref of create_phase or name. */
    function phaseId(cs, v, key) {
      if (!given(v) || typeof v === 'boolean') throw new Error(`${key} names the phase: its ref, GlobalId, id or name`);
      if (Number.isInteger(v) || (typeof v === 'string' && (REF.test(v.trim()) || /^\d+$/.test(v.trim())))) {
        const id = idOrRef(cs, typeof v === 'string' ? v.trim() : v, key);
        const tool = madeBy(cs, id);
        if (tool && tool !== 'create_phase' && tool !== 'create_task') throw new Error(`${key} ${id} is not a phase; give the ref of a create_phase or create_task step, or a phase's GlobalId, id or name`);
        return id;
      }
      if (typeof v !== 'string' || v.trim().length > TEXT) throw new Error(`${key} is a phase's ref, GlobalId, id or name of at most ${TEXT} characters`);
      return v.trim();
    }
    /**
     * create_phase (catalogue 1.35.0): name required, not one this change set gives another phase of the same schedule;
     * identification, description and schedule texts or null; predefined_type one of TASK_TYPES (NOTDEFINED for none); start and
     * finish days, finish not before start; sequence_after the phase it follows. Only what is given is on the step, as the
     * catalogue's examples. IFC2X3, and IFC4's missing task types, are the core's to refuse.
     * @param {{ops: any[], refs: number}} cs @param {any} a
     */
    function phaseOp(cs, a) {
      const name = given(a.name) ? String(a.name).trim() : '';
      if (!name) throw new Error('name is required: the phase\'s name, such as Demolition or Stage 1');
      if (name.length > TEXT) throw new Error(`name is at most ${TEXT} characters`);
      const type = given(a.predefined_type) ? String(a.predefined_type).trim().toUpperCase() : '';
      if (!TASK_TYPES.includes(type)) throw new Error(`predefined_type must be ${either(TASK_TYPES)}`);
      const op = { tool: 'create_phase', name };
      for (const key of ['identification', 'description', 'schedule']) if (given(a[key])) op[key] = text(a, key).trim();
      op.predefined_type = type;
      const schedule = (op.schedule || '').toLowerCase();
      if (cs.ops.some((o) => o.tool === 'create_phase' && (o.schedule || '').toLowerCase() === schedule && o.name.toLowerCase() === name.toLowerCase())) throw new Error(`this change set makes a phase named ${name} in that schedule already; a schedule takes one phase of a name`);
      const start = dayOf(a.start, 'start'); const finish = dayOf(a.finish, 'finish');
      if (start && finish && finish < start) throw new Error(`finish ${finish} is before start ${start}`);
      if (start) op.start = start;
      if (finish) op.finish = finish;
      if (given(a.sequence_after)) op.sequence_after = phaseId(cs, a.sequence_after, 'sequence_after');
      return op;
    }
    const DRAWING_VIEWS = ENUMS.drawing_views;
    const DOCUMENT_STATUSES = ENUMS.document_statuses;
    /** Three numbers [x, y, z]. */
    function vector3(v, key) {
      if (!Array.isArray(v) || v.length !== 3 || v.some((x) => !finite(x))) throw new Error(`${key} must be [x, y, z] in metres`);
      return [v[0], v[1], v[2]];
    }
    /** A drawing's view (target_view): one of DRAWING_VIEWS, in capitals. */
    function viewOf(v) {
      const view = String(v).trim().toUpperCase();
      if (!DRAWING_VIEWS.includes(view)) throw new Error(`target_view must be ${either(DRAWING_VIEWS)}`);
      return view;
    }
    /** A scale's denominator (target_scale): more than 0 and at most max_drawing_scale (100 for 1:100, 0.5 for 2:1). */
    function scaleOf(v) {
      if (!finite(v) || v <= 0 || v > LIMITS.max_drawing_scale) throw new Error(`target_scale is the scale's denominator, more than 0 and at most ${LIMITS.max_drawing_scale} (100 for 1:100)`);
      return v;
    }
    /** A drawing's camera: location, axis (the view direction, not 0) and ref_direction (the drawing's right, not along the axis). */
    function cameraOf(v) {
      if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).sort().join() !== 'axis,location,ref_direction') throw new Error('camera must be {location: [x, y, z], axis: [x, y, z] (the view direction), ref_direction: [x, y, z] (the drawing\'s right)}');
      const location = vector3(v.location, 'camera.location'); const axis = vector3(v.axis, 'camera.axis'); const ref = vector3(v.ref_direction, 'camera.ref_direction');
      const len = Math.hypot(...axis);
      if (len < 1e-9) throw new Error('camera.axis, the view direction, must not be [0, 0, 0]');
      const along = (ref[0] * axis[0] + ref[1] * axis[1] + ref[2] * axis[2]) / len;
      const rest = Math.sqrt(Math.max(0, ref[0] ** 2 + ref[1] ** 2 + ref[2] ** 2 - along * along));
      if (rest < 1e-6 * Math.max(1, Math.hypot(...ref))) throw new Error('camera.ref_direction, the drawing\'s right, must not be [0, 0, 0] or along the view direction');
      return { location, axis, ref_direction: ref };
    }
    /** A drawing's view volume: width and height more than 0, near 0 or more, far more than near, each at most max_drawing_extent. */
    function volumeOf(v) {
      if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).sort().join() !== 'far,height,near,width') throw new Error('volume must be {width, height, near, far} in metres');
      const most = LIMITS.max_drawing_extent;
      for (const k of ['width', 'height', 'near', 'far']) if (!finite(v[k])) throw new Error(`volume.${k} must be a number (metres)`);
      if (v.width <= 0 || v.height <= 0) throw new Error('volume.width and volume.height must be greater than zero');
      if (v.near < 0 || v.far <= v.near) throw new Error('volume.near must be 0 or more and volume.far more than near: the view volume lies from near to far in front of the camera');
      if (Math.max(v.width, v.height, v.far) > most) throw new Error(`a view volume is at most ${fmt(most)} m wide, high and far`);
      return { width: v.width, height: v.height, near: v.near, far: v.far };
    }
    /** A drawing's name: required for create_drawing, without a slash, not one this change set gives another drawing. */
    function drawingName(cs, v, self) {
      const name = given(v) ? String(v).trim() : '';
      if (!name) throw new Error('name is required: the drawing\'s name, unique among the model\'s drawings');
      if (name.length > TEXT) throw new Error(`name is at most ${TEXT} characters`);
      if (name.includes('/')) throw new Error('name must not have a slash');
      if (cs.ops.some((op) => op !== self && op.tool === 'create_drawing' && String(op.name).toLowerCase() === name.toLowerCase())) throw new Error(`this change set makes a drawing named ${name} already; give another name, or change that one with update_drawing`);
      return name;
    }
    /** update_drawing's and remove_drawing's id: a drawing's id, GlobalId, a ref of create_drawing, or its name. */
    function drawingId(cs, v) {
      if (!given(v) || typeof v === 'boolean') throw new Error('id names the drawing: its ref, GlobalId, id or name');
      if (Number.isInteger(v) || (typeof v === 'string' && (REF.test(v.trim()) || /^\d+$/.test(v.trim())))) {
        const id = idOrRef(cs, typeof v === 'string' ? v.trim() : v, 'id');
        const tool = madeBy(cs, id);
        if (tool && tool !== 'create_drawing') throw new Error(`id ${id} is not a drawing; give the ref of a create_drawing step, or a drawing's GlobalId, id or name`);
        return id;
      }
      if (typeof v !== 'string' || v.trim().length > TEXT) throw new Error(`id is a drawing's ref, GlobalId, id or name of at most ${TEXT} characters`);
      return v.trim();
    }
    /** An element a drawing shows or a label names: an id, GlobalId or ref, never a drawing of this change set. */
    function drawingElement(cs, x, key) {
      const id = idOrRef(cs, x, key);
      if (madeBy(cs, id) === 'create_drawing') throw new Error(`${key}: ${id} is a drawing; a drawing shows and labels elements`);
      return id;
    }
    /** A drawing's labels: at most max_labels {element (or null), text, position [x, y, z], extent [width, height]}. */
    function labelsOf(cs, v) {
      if (!Array.isArray(v)) throw new Error('labels must be a list of {element, text, position, extent}, or null');
      if (v.length > LIMITS.max_labels) throw new Error(`a drawing has at most ${LIMITS.max_labels} labels`);
      const most = LIMITS.max_drawing_extent;
      return v.map((x, i) => {
        const key = `labels[${i}]`;
        if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).some((k) => !['element', 'text', 'position', 'extent', 'leader'].includes(k))) throw new Error(`${key} must be {element, text, position: [x, y, z], extent: [width, height], leader}`);
        const text = given(x.text) ? String(x.text) : '';
        if (!text.trim() || text.length > TEXT) throw new Error(`${key}.text is required, at most ${TEXT} characters`);
        const extent = x.extent;
        if (!Array.isArray(extent) || extent.length !== 2 || extent.some((e) => !finite(e) || e <= 0 || e > most)) throw new Error(`${key}.extent must be [width, height] in metres, each more than 0 and at most ${fmt(most)}`);
        const out = { element: null, text, position: vector3(x.position, key + '.position'), extent: [extent[0], extent[1]] };
        if (given(x.element)) out.element = drawingElement(cs, x.element, key + '.element');
        else delete out.element;
        if (given(x.leader)) {
          if (!Array.isArray(x.leader) || x.leader.length < 2 || x.leader.length > LIMITS.max_leader) throw new Error(`${key}.leader must be 2 to ${LIMITS.max_leader} points [x, y, z] in metres, or null`);
          out.leader = x.leader.map((p) => vector3(p, key + '.leader'));
        }
        return out;
      });
    }
    /** A grid's axes on a drawing (catalogue 1.59.0): at most max_drawing_axes {grid, tag, points}, the line 2 to max_dimension_points [x, y, z]. */
    function axesOf(cs, v) {
      if (!Array.isArray(v)) throw new Error('axes must be a list of {grid, tag, points}, or null');
      if (v.length > LIMITS.max_drawing_axes) throw new Error(`a drawing has at most ${LIMITS.max_drawing_axes} axes`);
      return v.map((x, i) => {
        const key = `axes[${i}]`; const most = LIMITS.max_dimension_points;
        if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).sort().join() !== 'grid,points,tag') throw new Error(`${key} must be {grid, tag, points: [[x, y, z]]}`);
        const tag = given(x.tag) ? String(x.tag).trim() : '';
        if (!tag || tag.length > TEXT) throw new Error(`${key}.tag is the axis's tag, at most ${TEXT} characters`);
        if (!Array.isArray(x.points) || x.points.length < 2 || x.points.length > most) throw new Error(`${key}.points must be 2 to ${most} points [x, y, z] in metres`);
        const points = x.points.map((p) => vector3(p, key + '.points'));
        if (points.some((p, k) => k && Math.hypot(...p.map((c, j) => c - points[k - 1][j])) < 1e-6)) throw new Error(`${key}.points has the same point twice in a row`);
        return { grid: placeRef(cs, x.grid, key + '.grid', ['create_grid'], 'a grid'), tag, points };
      });
    }
    /** The most lines a drawing's symbol has. */
    const MOST_LINES = LIMITS.max_annotation_lines || 20;
    /**
     * A drawing's signs (catalogue 1.68.0; a symbol's `lines` and the `element` it stands for when the catalogue has SYMBOL): at most max_drawing_annotations {type, points, closed, text, position, extent}, the type one of
     * drawing_annotations, 1 to max_annotation_points [x, y, z], and with a text its place and size. What is not given is not on the step.
     * @param {any} cs @param {any} v @returns {any[]}
     */
    function annotationsOf(cs, v) {
      if (!Array.isArray(v)) throw new Error('annotations must be a list of {type, points, closed, text, position, extent}, or null');
      if (v.length > LIMITS.max_drawing_annotations) throw new Error(`a drawing has at most ${LIMITS.max_drawing_annotations} annotations`);
      const same = (/** @type {number[]} */ p, /** @type {number[]} */ q) => Math.hypot(...p.map((c, j) => c - q[j])) < 1e-6; const symbolic = ENUMS.drawing_annotations.includes('SYMBOL') ? ['element', 'lines'] : [];
      return v.map((x, i) => {
        const key = `annotations[${i}]`; const most = LIMITS.max_annotation_points;
        if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).some((k) => !['type', 'points', 'closed', 'text', 'position', 'extent', ...symbolic].includes(k))) throw new Error(`${key} must be {type, points: [[x, y, z]], closed, text, position: [x, y, z], extent: [width, height]}`);
        const type = String(x.type || '').trim().toUpperCase();
        if (!ENUMS.drawing_annotations.includes(type)) throw new Error(`${key}.type must be ${either(ENUMS.drawing_annotations)}`);
        const lines = given(x.lines) ? x.lines : null; const element = given(x.element) ? { element: drawingElement(cs, x.element, key + '.element') } : {};
        if (lines) {
          if (given(x.points) || given(x.closed)) throw new Error(`${key}: give lines or points, not both; a closed line of lines ends in its first point`);
          if (!Array.isArray(lines) || !lines.length || lines.length > MOST_LINES || lines.some((l) => !Array.isArray(l) || l.length < 2) || lines.reduce((n, l) => n + l.length, 0) > most) throw new Error(`${key}.lines must be 1 to ${MOST_LINES} lines of 2 or more points [x, y, z] in metres, at most ${most} points together`);
        } else if (!Array.isArray(x.points) || !x.points.length || x.points.length > most) throw new Error(`${key}.points must be 1 to ${most} points [x, y, z] in metres`);
        const out = /** @type {any} */ (Object.assign({ type }, element, lines ? { lines: lines.map((l) => l.map((p) => vector3(p, key + '.lines'))) } : { points: x.points.map((p) => vector3(p, key + '.points')) })); const points = out.points || [];
        if ((out.lines || [points]).some((l) => l.some((p, k) => k && same(p, l[k - 1])))) throw new Error(`${key}.points has the same point twice in a row`);
        if (given(x.closed)) {
          if (typeof x.closed !== 'boolean') throw new Error(`${key}.closed must be true or false`);
          if (x.closed && (points.length < 3 || same(points[0], points[points.length - 1]))) throw new Error(`${key}: a closed line has at least 3 points and is given without its first point again`);
          out.closed = x.closed;
        }
        if (given(x.text)) {
          const said = String(x.text); const e = x.extent;
          if (said.length > TEXT) throw new Error(`${key}.text is at most ${TEXT} characters`);
          if (!given(x.position) || !Array.isArray(e) || e.length !== 2 || e.some((n) => !finite(n) || n <= 0 || n > LIMITS.max_drawing_extent)) throw new Error(`${key}: a text needs its position [x, y, z] and its extent [width, height] in metres, at most ${fmt(LIMITS.max_drawing_extent)}`);
          Object.assign(out, { text: said, position: vector3(x.position, key + '.position'), extent: [e[0], e[1]] });
        } else if (given(x.position) || given(x.extent)) throw new Error(`${key}: position and extent are the text's; leave them null without one`);
        return out;
      });
    }
    /** The kinds of signs of a drawing's step, each once, in words. @param {any[]} list @returns {string} */
    const signsSaid = (list) => [...new Set(list.map((x) => x.type))].map((k) => t('ai.change.drawing.sign.' + String(k).toLowerCase())).join(', ');
    /** A drawing's sheet: {identification, name, revision, status}, the last two text or null. */
    function drawingSheetOf(v) {
      if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((k) => !['identification', 'name', 'revision', 'status'].includes(k))) throw new Error('sheet must be {identification, name, revision, status}, or null');
      const out = { identification: text(v, 'identification', { required: true }), name: text(v, 'name', { required: true }), revision: text(v, 'revision'), status: null };
      if (given(v.status)) {
        const status = String(v.status).trim().toUpperCase();
        if (!DOCUMENT_STATUSES.includes(status)) throw new Error(`sheet.status must be ${either(DOCUMENT_STATUSES)}, or null`);
        out.status = status;
      }
      return out;
    }
    /**
     * create_drawing and update_drawing (catalogue 1.33.0): name (drawingName), identification a text or null, target_view one of
     * DRAWING_VIEWS, target_scale (scaleOf), camera (cameraOf), volume (volumeOf), storey a name or null, members ids or refs, labels
     * (labelsOf), axes (axesOf), annotations (annotationsOf), sheet (drawingSheetOf). create_drawing needs the first five besides identification; update_drawing takes id and at
     * least one of the others. A field is on the step only when given, as the catalogue's examples; members, labels, axes and annotations may be [] on
     * update_drawing, which removes them. IFC2X3 is the core's to refuse.
     * @param {{ops: any[], refs: number}} cs @param {any} a @param {boolean} update
     */
    function drawingOp(cs, a, update) {
      const op = update ? { tool: 'update_drawing', id: drawingId(cs, a.id) } : { tool: 'create_drawing' };
      if (!update || given(a.name)) op.name = drawingName(cs, a.name, null);
      if (given(a.identification)) op.identification = text(a, 'identification');
      for (const key of ['target_view', 'target_scale', 'camera', 'volume']) if (!update && !given(a[key])) throw new Error(`${key} is required`);
      if (given(a.target_view)) op.target_view = viewOf(a.target_view);
      if (given(a.target_scale)) op.target_scale = scaleOf(a.target_scale);
      if (given(a.camera)) op.camera = cameraOf(a.camera);
      if (given(a.volume)) op.volume = volumeOf(a.volume);
      if (given(a.storey)) op.storey = text(a, 'storey');
      if (a.members !== undefined && a.members !== null) {
        if (!Array.isArray(a.members)) throw new Error('members must be a list of element ids or refs, or null');
        if (a.members.length > MAX_IDS) throw new Error(`at most ${MAX_IDS} members`);
        op.members = [...new Set(a.members.map((x) => drawingElement(cs, x, 'members')))];
      }
      if (a.labels !== undefined && a.labels !== null) op.labels = labelsOf(cs, a.labels);
      if (a.axes !== undefined && a.axes !== null) op.axes = axesOf(cs, a.axes);
      if (a.annotations !== undefined && a.annotations !== null) op.annotations = annotationsOf(cs, a.annotations);
      if (given(a.sheet)) op.sheet = drawingSheetOf(a.sheet);
      if (update && Object.keys(op).length === 2) throw new Error('nothing to change: give at least one of name, identification, target_view, target_scale, camera, volume, storey, members, labels, axes, annotations and sheet');
      return op;
    }
    /** A colour #rrggbb. */
    function colourOf(v, key) {
      if (typeof v !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(v)) throw new Error(`${key} must be a colour #rrggbb`);
      return v;
    }
    /** A line's width in millimetres on the sheet: more than 0, at most 10. */
    function lineWidthOf(v, key) {
      if (!finite(v) || v <= 0 || v > 10) throw new Error(`${key} is millimetres on the sheet, more than 0 and at most 10`);
      return v;
    }
    /**
     * set_material_style (catalogue 1.33.0): material a name, target_view one of DRAWING_VIEWS or null (every view), target_scale only
     * with a view; curve {colour, width}, hatching at most four {angle, spacing, colour, width} and fill a colour, at least one of
     * them, or remove true with none of them. Only what is given is on the step, as the catalogue's examples.
     * @param {any} a
     */
    function materialStyleOp(a) {
      const op = { tool: 'set_material_style', material: text(a, 'material', { required: true }) };
      if (given(a.target_view)) op.target_view = viewOf(a.target_view);
      if (given(a.target_scale)) {
        if (!op.target_view) throw new Error('target_scale needs a target_view');
        op.target_scale = scaleOf(a.target_scale);
      }
      if (given(a.curve)) {
        if (typeof a.curve !== 'object' || Array.isArray(a.curve) || Object.keys(a.curve).sort().join() !== 'colour,width') throw new Error('curve must be {colour: #rrggbb, width: millimetres}');
        op.curve = { colour: colourOf(a.curve.colour, 'curve.colour'), width: lineWidthOf(a.curve.width, 'curve.width') };
      }
      if (given(a.hatching)) {
        if (!Array.isArray(a.hatching) || a.hatching.length > 4) throw new Error('hatching must be a list of at most four {angle, spacing, colour, width}');
        op.hatching = a.hatching.map((x, i) => {
          const key = `hatching[${i}]`;
          if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).sort().join() !== 'angle,colour,spacing,width') throw new Error(`${key} must be {angle, spacing, colour, width}`);
          if (!finite(x.angle) || Math.abs(x.angle) > 180) throw new Error(`${key}.angle is degrees from -180 to 180`);
          if (!finite(x.spacing) || x.spacing <= 0 || x.spacing > 100) throw new Error(`${key}.spacing is millimetres on the sheet, more than 0 and at most 100`);
          return { angle: x.angle, spacing: x.spacing, colour: colourOf(x.colour, key + '.colour'), width: lineWidthOf(x.width, key + '.width') };
        });
      }
      if (given(a.fill)) op.fill = colourOf(a.fill, 'fill');
      if (given(a.remove) && typeof a.remove !== 'boolean') throw new Error('remove must be true, false or null');
      // How it looks in 3D (catalogue 1.48.0), apart from the cut: a step with only one of them leaves the other as it is.
      const surface = forms.surface(a.surface); if (surface) op.surface = surface;
      if (given(a.remove_surface) && typeof a.remove_surface !== 'boolean') throw new Error('remove_surface must be true, false or null');
      if (a.remove_surface === true) op.remove_surface = true;
      if ((surface || op.remove_surface) && op.target_view) throw new Error('surface is the look in 3D and belongs to no drawing view; leave target_view null');
      if (op.remove_surface && (surface || a.remove === true)) throw new Error('remove_surface takes the surface off; leave surface and remove null');
      const styled = op.curve || (op.hatching && op.hatching.length) || op.fill || surface || op.remove_surface;
      if (a.remove === true) {
        if (op.curve || op.hatching || op.fill || surface) throw new Error('remove takes the style off: leave curve, hatching, fill and surface null');
        op.remove = true;
      } else if (!styled) throw new Error('give curve, hatching or fill, surface, or remove or remove_surface true');
      return op;
    }
    /**
     * materials and profiles (catalogue 1.41.0, 1.43.0): each 1 to MAX_IDS names or STEP ids, put on op when given.
     * @param {any} a @param {any} op
     */
    function resourceTargets(a, op) {
      for (const key of ['materials', 'profiles']) {
        if (!given(a[key])) continue;
        if (!Array.isArray(a[key]) || !a[key].length || a[key].length > MAX_IDS) throw new Error(`${key} is a list of 1 to ${MAX_IDS} names or ids`);
        op[key] = a[key].map((x) => { if (Number.isInteger(x) && x > 0) return x; if (typeof x !== 'string' || !x.trim()) throw new Error(`every one of ${key} is a name or an id`); return x.trim().slice(0, TEXT); });
      }
      return op;
    }
    /**
     * remove_psets (catalogue 1.32.0): psets the names of 1 to max_psets property sets, ids the objects and types to take them off or
     * null for every one that has one, which a standard set (Pset_, Qto_) never takes; confirm true, as delete_elements.
     */
    function removePsetsOp(cs, a) {
      if (a.confirm !== true) throw new Error('removing property sets needs confirm: true, and only when the person asked for it in this conversation');
      if (!Array.isArray(a.psets) || !a.psets.length || a.psets.some((n) => typeof n !== 'string' || !n.trim() || n.length > TEXT)) throw new Error(`psets must be a list of the names of property sets, each at most ${TEXT} characters`);
      if (a.psets.length > LIMITS.max_psets) throw new Error(`at most ${LIMITS.max_psets} property sets in one step`);
      const psets = [...new Set(a.psets.map((n) => n.trim()))];
      const op = { tool: 'remove_psets' };
      if (given(a.ids)) op.ids = idList(cs, a.ids);
      // Materials' and profiles' sets (catalogue 1.43.0): with them alone only they lose the sets.
      resourceTargets(a, op);
      if (!op.ids && !op.materials && !op.profiles) {
        const standard = psets.filter((n) => /^(Pset_|Qto_)/.test(n));
        if (standard.length) throw new Error(`${standard.join(', ')} ${standard.length === 1 ? 'is' : 'are'} buildingSMART's standard: name the objects to take ${standard.length === 1 ? 'it' : 'them'} off in ids, never the whole model at once`);
      }
      op.psets = psets;
      op.confirm = true;
      return op;
    }
    /**
     * remove_properties, offered only once the core's catalogue has it (B-194; ifc-model-ops lacks it so far): the properties of the
     * names given taken out of the set pset of the objects and types of ids, confirm true, as remove_psets.
     */
    function removePropertiesOp(cs, a) {
      if (a.confirm !== true) throw new Error('removing properties needs confirm: true, and only when the person asked for it in this conversation');
      const pset = text(a, 'pset', { required: true });
      if (!Array.isArray(a.properties) || !a.properties.length || a.properties.some((n) => typeof n !== 'string' || !n.trim() || n.length > TEXT)) throw new Error(`properties must be a list of the names of properties, each at most ${TEXT} characters`);
      // The objects, and since catalogue 1.43.0 materials and profiles: at least one of the three.
      const op = { tool: 'remove_properties' };
      if (given(a.ids)) op.ids = idList(cs, a.ids);
      resourceTargets(a, op);
      if (!op.ids && !op.materials && !op.profiles) throw new Error('give ids, materials or profiles: what the properties come off');
      return Object.assign(op, { pset, properties: [...new Set(a.properties.map((n) => n.trim()))], confirm: true });
    }
    /**
     * A property's value as set_properties takes it (catalogue 1.41.0): a text, number or true/false (a single value, or an enumeration's
     * value), a list of them (an enumeration's several values, or a complex number's two numbers), or an object of one kind:
     * {lower, upper, set_point} a bounded value, {list} a list value, {defining, defined} a table, {material} or {reference, ifc_class}
     * a reference, {properties} a complex property. The core checks them against the template. @param {any} v @param {string} what
     */
    function propertyValue(v, what) {
      const most = LIMITS.max_property_values || 250;
      const scalar = (x) => ['string', 'number', 'boolean'].includes(typeof x) && (typeof x !== 'number' || Number.isFinite(x));
      const one = (x) => {
        if (!scalar(x)) throw new Error(`${what}: a value is a text, a number or true/false`);
        const unit = typeof x === 'string' ? null : unitIn(x);
        if (unit) throw new Error(`${what}: give the number only, without its unit (${unit[0].replace(',', '.')}): IFC gives the property its unit`);
        return typeof x === 'string' ? x.slice(0, LIMITS.property_value_length) : x;
      };
      const list = (x, key) => {
        if (!Array.isArray(x) || !x.length || x.length > most) throw new Error(`${what}: ${key} is a list of 1 to ${most} values`);
        return x.map(one);
      };
      if (scalar(v)) {
        // 100M is one of IFC's own values (Pset_RailTypeRail.RailElementaryLength); the core refuses it where the template has no such one.
        const unit = /^\d+M$/.test(String(v)) ? null : unitIn(v);
        if (unit) throw new Error(`${what}: give the number only, without its unit (${unit[0].replace(',', '.')}): IFC gives the property its unit`);
        return one(v);
      }
      if (Array.isArray(v)) return list(v, 'the value');
      if (!v || typeof v !== 'object') throw new Error(`${what}: a value is a text, a number, true/false, a list or an object of one kind`);
      const keys = Object.keys(v);
      const kind = ['lower', 'upper', 'set_point'].some((k) => k in v) ? 'bounded' : 'list' in v ? 'list' : ('defining' in v || 'defined' in v) ? 'table'
        : ('material' in v || 'reference' in v) ? 'reference' : 'properties' in v ? 'complex' : '';
      const allowed = { bounded: ['lower', 'upper', 'set_point'], list: ['list'], table: ['defining', 'defined'], reference: ['material', 'reference', 'ifc_class'], complex: ['properties'] }[kind];
      if (!allowed || keys.some((k) => !allowed.includes(k))) throw new Error(`${what}: a value given as an object is one of {lower, upper, set_point}, {list}, {defining, defined}, {material} or {reference, ifc_class}, and {properties}`);
      if (kind === 'bounded') {
        const out = {};
        for (const k of allowed) if (given(v[k])) { if (typeof v[k] === 'string' ? !v[k].trim() : typeof v[k] !== 'number' || !Number.isFinite(v[k])) throw new Error(`${what}: ${k} is a number, or a text where the template's measure is one`); out[k] = typeof v[k] === 'string' ? v[k].trim().slice(0, TEXT) : v[k]; }
        if (!Object.keys(out).length) throw new Error(`${what}: a bounded value needs a lower bound, an upper bound or a set point`);
        if (typeof out.lower === 'number' && typeof out.upper === 'number' && out.lower > out.upper) throw new Error(`${what}: the lower bound ${out.lower} is above the upper ${out.upper}`);
        return out;
      }
      if (kind === 'list') return { list: list(v.list, 'list') };
      if (kind === 'table') {
        const defining = list(v.defining, 'defining'); const defined = list(v.defined, 'defined');
        if (defining.length !== defined.length) throw new Error(`${what}: a table is two lists of equal length`);
        if (new Set(defining.map(String)).size !== defining.length) throw new Error(`${what}: each defining value is given once`);
        return { defining, defined };
      }
      if (kind === 'reference') {
        if ('material' in v === 'reference' in v) throw new Error(`${what}: a reference is {material} or {reference}, not both`);
        const out = {};
        if ('material' in v) { if (!(Number.isInteger(v.material) && v.material > 0) && !(typeof v.material === 'string' && v.material.trim())) throw new Error(`${what}: material is a material's name or id`); out.material = typeof v.material === 'string' ? v.material.trim().slice(0, TEXT) : v.material; }
        else { if (!Number.isInteger(v.reference) || v.reference < 1) throw new Error(`${what}: reference is the STEP id of an entity the model has`); out.reference = v.reference; }
        if (given(v.ifc_class)) out.ifc_class = String(v.ifc_class).trim().slice(0, TEXT);
        return out;
      }
      const inner = v.properties;
      if (!inner || typeof inner !== 'object' || Array.isArray(inner) || !Object.keys(inner).length) throw new Error(`${what}: properties is an object of names and values`);
      const out = {};
      for (const [k, x] of Object.entries(inner)) {
        if (x && typeof x === 'object' && !Array.isArray(x) && 'properties' in x) throw new Error(`${what}: a complex property inside a complex property is not written`);
        out[String(k).slice(0, TEXT)] = propertyValue(x, `${what}.${k}`);
      }
      return { properties: out };
    }
    /** The kinds of a quantity of one's own method (set_quantities, catalogue 1.38.0). */
    const QUANTITY_KINDS = ['length', 'area', 'volume', 'count', 'weight', 'time', 'number'];
    /**
     * set_quantities (catalogue 1.38.0, F624 a): quantities of a method of measurement of the person's own in a quantity set of its
     * own, apart from the base quantities, which are measured on the geometry: not a Qto_ or Pset_ name, not the method BaseQuantities.
     */
    function setQuantitiesOp(cs, a) {
      const qto = text(a, 'qto', { required: true });
      if (/^(qto|pset)_/i.test(qto)) throw new Error(`${qto}: Qto_ and Pset_ are buildingSMART's sets, and the base quantities are measured on the geometry; name a set of your own, such as SE-ACME-42_Areas`);
      const method = text(a, 'method', { required: true });
      if (method.toLowerCase() === 'basequantities') throw new Error('BaseQuantities is the base quantities\' method; name the method of your own, such as SS 21054:2020');
      const q = a.quantities;
      if (!q || typeof q !== 'object' || Array.isArray(q) || !Object.keys(q).length || Object.keys(q).length > (LIMITS.max_quantities || 50)) throw new Error(`quantities is an object of 1 to ${LIMITS.max_quantities || 50} name: {kind, value}`);
      const quantities = {};
      for (const [name, v] of Object.entries(q)) {
        const key = String(name).trim();
        if (!key || key.length > TEXT) throw new Error(`a quantity's name is 1 to ${TEXT} characters`);
        if (!v || !QUANTITY_KINDS.includes(v.kind)) throw new Error(`${key} needs kind, one of ${QUANTITY_KINDS.join(', ')}, and value`);
        const value = Number(v.value);
        if (typeof v.value === 'boolean' || !Number.isFinite(value) || value < 0) throw new Error(`${key} is a quantity of zero or more`);
        if (v.kind === 'count' && !Number.isInteger(value)) throw new Error(`${key} is a count, a whole number`);
        quantities[key] = { kind: v.kind, value };
      }
      return { tool: 'set_quantities', ids: idList(cs, a.ids), qto, method, quantities };
    }
    /** A library named by a step: a text of at most library_length characters (the id of a model of the workspace). */
    function libraryOf(a) {
      const v = given(a.library) ? String(a.library).trim() : '';
      if (!v) throw new Error('library is required: a library that list_type_libraries gives');
      if (v.length > LIMITS.library_length) throw new Error(`library is longer than ${LIMITS.library_length} characters`);
      return v;
    }
    /** The name a library goes by for the person: the model's name from data/type-library when its group is loaded, else its id. */
    const libraryName = (id) => (D.has('data/type-library') ? D.require('data/type-library').nameOf(id) : String(id));
    /** The fields for the person of a role: set_approval's (core 1.95.0) and assign_actor's (core 1.97.0). @type {Record<string, string[]>} */
    const PERSONS = { set_approval: ['requested_by_person', 'given_by_person'], assign_actor: ['person'] };
    /** The fields that name a person, which never go to a server (P-1900): those above and the contact person of the model's party. @type {Record<string, string[]>} */
    const NAMES = Object.assign({ set_responsible_party: ['contact_person'] }, PERSONS);
    /** The refs of what a step makes (new-1 …), counted on from those the change set has given. @param {{refs: number}} cs @param {any} op */
    function giveRefs(cs, op) {
      const name = op.tool;
      // create_spaces gets a ref per listed room, and copy_elements, create_footings and create_coverings one per element given, in their
      // order, as the wheel numbers them; array_elements one per copy; the other creates one each.
      if (name === 'create_spaces' || name === 'split_space') op.refs = (op.rooms || []).map(() => `new-${++cs.refs}`);
      // copy_elements to storeys gives them a storey at a time.
      else if (name === 'copy_elements') op.refs = (op.storeys || [null]).flatMap(() => op.ids.map(() => `new-${++cs.refs}`));
      else if (name === 'create_footings' || name === 'create_coverings') op.refs = op.ids.map(() => `new-${++cs.refs}`);
      // split_along one per cut: the parts after the first, in the line's order.
      else if (name === 'split_along') op.refs = op.at.map(() => `new-${++cs.refs}`);
      // array_elements one per copy: the first copies of all the elements given, then the second ones, and so on.
      else if (name === 'array_elements') op.refs = Array.from({ length: (op.count - 1) * op.ids.length }, () => `new-${++cs.refs}`);
      else if (name === 'array_along') op.refs = Array.from({ length: op.count - 1 }, () => `new-${++cs.refs}`);
      // append_flat: the flat, then each of its rooms.
      else if (name === 'append_flat') op.refs = Array.from({ length: D.require('data/flat-source').refsOf(op) }, () => `new-${++cs.refs}`);
      else if (name === 'create_run') op.refs = Array.from({ length: D.require('data/run-steps').count(op) }, () => `new-${++cs.refs}`);
      // create_elements one per item, in the items' order, and none for the ports it connects.
      else if (name === 'create_elements') { if (many.gives(op.operation)) op.refs = op.items.map(() => `new-${++cs.refs}`); }
      else if (CREATES.includes(name)) { cs.refs++; op.ref = `new-${cs.refs}`; }
    }
    /**
     * The steps as a server gets them: without the names of persons, whose organisations go along. A step that says nothing but a person
     * is left out, never sent as an empty one. The steps given are not changed.
     * @param {any[]} ops @returns {{ops: any[], from: number[], named: number, left: number[]}} from: each one's place among those given; named: how many named a person; left: the places of those left out
     */
    function forServer(ops) {
      const out = { ops: /** @type {any[]} */ ([]), from: /** @type {number[]} */ ([]), named: 0, left: /** @type {number[]} */ ([]) };
      const SAYS_NOTHING = ['tool', 'ref', 'refs', 'app', 'name', 'ids'];
      ops.forEach((op, i) => {
        const names = (NAMES[op.tool] || []).filter((k) => op[k] !== undefined);
        if (names.length) {
          out.named += 1; const rest = Object.assign({}, op); for (const k of names) delete rest[k];
          const empty = op.tool === 'set_approval' ? !Object.keys(rest).some((k) => !SAYS_NOTHING.includes(k) && rest[k] !== null && rest[k] !== undefined) : !given(rest.organization);
          if (empty) { out.left.push(i); return; }
          op = rest;
        }
        out.ops.push(op); out.from.push(i);
      });
      return out;
    }
    /** What the AI gives a tool on a server, at any depth without the fields that name a person. @param {any} v @returns {any} */
    function nameless(v) {
      if (Array.isArray(v)) return v.map(nameless); if (!v || typeof v !== 'object') return v;
      const keys = Object.values(NAMES).flat().filter((k) => k !== 'person');
      return Object.fromEntries(Object.entries(v).filter(([k, x]) => !keys.includes(k) && !(k === 'person' && x && typeof x === 'object')).map(([k, x]) => [k, nameless(x)]));
    }
    /** A person as a step has one, with the names given and nothing else; {} without a name. @param {any} v @param {string} key */
    function personOf(v, key) {
      if (typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((k) => !['given_name', 'family_name'].includes(k))) throw new Error(`${key} is {given_name, family_name}`);
      const out = /** @type {any} */ ({}); for (const k of ['given_name', 'family_name']) { const s = given(v[k]) ? String(v[k]).trim().slice(0, TEXT) : ''; if (s) out[k] = s; }
      return out;
    }
    /** Whether the core writes the person of an approval's role: from catalogue 1.83.0. */
    const takesPerson = () => { const [a, b] = String(CATALOGUE.VERSION).split('.').map(Number); return a > 1 || (a === 1 && b >= 83); };
    /**
     * A call held to the tool's own fields, as the core holds a step to them (catalogue 1.48.0): a field it does not have, passed
     * over, would do something else than was asked for. The error names the tool's fields, never what was sent.
     * The person of a role stands in the catalogue's operation alone, not in the AI's tool, and is taken only by hand (B-310).
     * @param {string} name @param {any} args @param {{by?: string}} [app]
     */
    function fieldsKnown(name, args, app) {
      if (!args || typeof args !== 'object') return;
      const own = Object.keys(TOOLS.find((tool) => tool.name === name).parameters.properties || {});
      const people = PERSONS[name] && takesPerson() ? PERSONS[name].filter((k) => given(args[k])) : [];
      if (people.length && !(app && app.by === 'hand')) throw new Error(`${people[0]} is not taken here: a person's name is personal data that only the person enters, in the model's form`);
      const odd = Object.keys(args).filter((k) => !own.includes(k) && !people.includes(k) && given(args[k]));
      if (!odd.length) return;
      // A field is named as it was sent only when it is a plain word, since the answer goes back to the AI.
      const said = odd.filter((k) => PLAIN.test(k)).slice(0, 5); const more = odd.length - said.length;
      const others = near().taking ? near().taking(Object.keys(args).filter((k) => given(args[k])), AI_TOOLS.filter((tool) => tool.name !== name).map(rowOf)) : [];
      throw new Error(`${name} has no such field${said.length ? ': ' + said.join(', ') : ''}${said.length && more ? ` and ${more} more of those given` : ''}; its fields are ${own.join(', ')}${others.length ? `; ${others.join(', ')} ${others.length > 1 ? 'take' : 'takes'} all that was given` : ''}`);
    }
    const PLAIN = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
    /** The search among the operations (data/operation-search), when it is loaded. */
    const near = () => (D.has('data/operation-search') ? D.require('data/operation-search') : {});
    const rowOf = (/** @type {any} */ tool) => ({ name: tool.name, title: '', about: tool.description, args: Object.keys(tool.parameters.properties || {}) });
    /** The operations nearest to a name that none has, for the one who asked (P-3030). @param {string} name @returns {string[]} */
    const nearest = (name) => (near().near ? near().near(name, AI_TOOLS.filter((tool) => tool.name !== 'manage_changeset').map(rowOf)) : []);
    /** That an operation does not exist, with those that may be meant. @param {string} name */
    const unknown = (name) => { const list = nearest(name); return `there is no operation ${PLAIN.test(name) ? name : 'of that name'}${list.length ? `; nearest are ${list.join(', ')}` : ''}`; };
    /** The steps of the person and the app as they were given, for Gör om after remove_last (P-1882); kept while the page is. @type {WeakMap<any, {name: string, args: any, app: any}>} */
    const asGiven = new WeakMap();
    /**
     * Run one write tool against a change set: the operation is checked and appended, never applied. Errors are answers, so the model
     * can mend the call.
     * @param {{datasetId: string, ops: any[], refs: number}} cs @param {string} name @param {any} args
     * @param {{by?: 'hand'|'code'|'ai', table?: string, opening?: string}} [app] what the app keeps with the step and the core never gets: who made it (P-419)
     */
    function call(cs, name, args, app) {
      if (!cs) return err('no change set is open');
      if (name === 'manage_changeset') {
        const action = args && args.action ? String(args.action) : 'list';
        if (action === 'clear') { cs.ops = []; cs.refs = 0; return { ok: true, steps: 0 }; }
        if (action === 'remove_last') {
          const last = cs.ops.pop();
          if (last) cs.refs -= last.refs ? last.refs.length : last.ref ? 1 : 0;
          return Object.assign({ ok: true, removed: last ? describe(last) : null, steps: cs.ops.length }, last && asGiven.has(last) ? { again: asGiven.get(last) } : {});
        }
        if (action !== 'list') return err('action must be list, remove_last or clear');
        return { steps: cs.ops.map((op, i) => ({ step: i + 1, tool: op.tool, ref: op.ref || (op.refs && op.refs.length ? op.refs.join(', ') : null), description: describe(op) })) };
      }
      if (!has(name)) return err(unknown(String(name)));
      const persons = app && app.by === 'ai' ? personOnly.refusal(name, args) : null;
      if (persons) return err(persons);
      if (cs.ops.length >= MAX_OPS) return err(`the change set holds ${MAX_OPS} steps already; ask the person to approve it first`);
      let op;
      try { fieldsKnown(name, args, app); op = build(cs, name, refPaths.resolve(args, cs.ops)); } catch (e) { return err(String((e && e.message) || e)); }
      giveRefs(cs, op);
      if (app) op.app = app;
      if (name === 'delete_elements' && args.opening === 'keep') op.app = Object.assign({}, app, { opening: 'keep' });
      if (app && app.by !== 'ai') asGiven.set(op, { name, args, app });
      cs.ops.push(op);
      const out = { ok: true, step: cs.ops.length, description: describe(op) };
      if (op.ref) out.ref = op.ref;
      if (op.refs && op.refs.length) out.refs = op.refs;
      // The guidance's naming for a set of the project's own, in set_properties and in define_pset_template's template alike.
      const advice = op.tool === 'set_properties' ? ownSetAdvice(op)
        : op.tool === 'define_pset_template' ? ownSetAdvice({ pset: op.name, properties: Object.fromEntries(op.properties.map((p) => [p.name, null])) }) : null;
      if (advice) out.note = advice;
      // The person must read that the contents go too, from the step and from the AI.
      if (op.tool === 'delete_elements' && op.contents === 'delete') out.note = 'everything the deleted holds goes with it: only when the person asked for that; say in your answer what goes';
      return out;
    }
    /** All that a look in 3D sets, each in words. @param {any} x @returns {string[]} */
    const surfaceFacts = (x) => [t('ai.change.set_material_style.surface', { colour: x.colour || x }), given(x.transparency) ? t('ai.change.set_material_style.transparency', { n: fmt(Math.round(x.transparency * 1000) / 10) }) : '',
      given(x.roughness) ? t('ai.change.set_material_style.roughness', { n: fmt(x.roughness) }) : '', x.reflectance ? t('ai.change.set_material_style.reflectance', { name: D.inline(t('model.structure.change.reflectance.' + x.reflectance)) }) : ''].filter(Boolean);
    /** A property's value of any kind as text: a range, a list, a table, a reference or a complex property. @param {any} v @returns {string} */
    const propertyText = (v) => (Array.isArray(v) ? v.map(propertyText).join(' | ') : v && typeof v === 'object'
      ? ('list' in v ? `[${listText(v.list.map(fmt))}]` : 'defining' in v ? listText(v.defining.map((d, i) => `${fmt(d)} → ${fmt(v.defined[i])}`))
        : 'material' in v ? fmt(v.material) : 'reference' in v ? `#${v.reference}` : 'properties' in v ? `{${Object.entries(v.properties).map(([k, x]) => `${k} ${propertyText(x)}`).join(', ')}}`
          : `${'lower' in v ? fmt(v.lower) : '…'}–${'upper' in v ? fmt(v.upper) : '…'}${'set_point' in v ? ` (${fmt(v.set_point)})` : ''}`) : fmt(v));
    /** The heights a straight part runs between, over its storey. @param {any} op */
    function riseText(op) {
      const p = op.shape.path;
      return p.length !== 2 || !Number.isFinite(p[0][2]) || !Number.isFinite(p[1][2]) ? '' : p[0][2] === p[1][2] ? t('ai.change.shape.height', { z: fmt(p[0][2]) }) : t('ai.change.shape.rise', { from: fmt(p[0][2]), to: fmt(p[1][2]) });
    }
    /** A number with at most three decimals; the decimal point, except while describe writes for the person. @param {any} v */
    const fmt = (v) => (typeof v === 'number' ? spoken(String(Math.round(v * 1000) / 1000)) : String(v === null || v === undefined ? '' : v));
    /** The language's decimal comma while describe runs, else '' (P-444): fmt's other texts go to the AI and keep the point. */
    let comma = '';
    /**
     * How a word of the app stands in the place of IFC's own name while describeParts runs for a person (P-2297): the word, with IFC's name as its
     * tip. Null while describe runs for the AI and the log, which keep IFC's names. @type {((word: string, tip: string) => string)|null}
     */
    let people = null;
    /** IFC's names in a step: in the app's words for a person, else as they are. */
    const ifcSaid = {
      /** A class with its predefined type and, for one of the person's own, its object type; `name` when the name says the thing already. @param {string} cls @param {string|null|undefined} kind @param {string} [own] @param {string} [name] */
      cls(cls, kind, own, name) {
        const raw = `${cls}${kind ? ' ' + kind : ''}`; if (!people) return raw + (name ? ' ' + name : '');
        const word = own || D.require('ui/thing-words').kindOf(cls, kind); const low = word.toLowerCase(); const first = name ? name.toLowerCase().split(/\s/)[0] : '';
        // A name that begins with a part of the word ("Hål 250 × 250", hålförslag) is not said twice: the word stands after it.
        return people(!name ? word : name.toLowerCase().includes(low) ? name : first.length > 2 && low.includes(first) ? `${name} (${word})` : `${word} ${name}`, own ? `${raw} ${own}` : raw);
      },
      /** A predefined type alone. @param {string} kind */
      kind: (kind) => { const word = people && D.require('ui/thing-words').kindWord(kind); return people && word ? people(word, kind) : kind; },
      /** A property or a quantity of a set. @param {string} set @param {string} name */
      property: (set, name) => { const word = people && /^(Pset_|Qto_)/.test(set || '') ? D.require('ui/thing-words').propertyWord(name) : ''; return people && word ? people(word, `${set}.${name}`) : name; },
      /** A property's value. @param {string} name @param {any} v @param {number} [speed] what one of the file's unit of speed is in metres a second, where the file says it */
      value: (name, v, speed) => {
        // The form asks for a road's speed in km/h (G810), and the step has it in the file's own unit: without one, the value alone.
        if (people && name === 'DesignSpeed' && typeof v === 'number' && speed) {
          const kmh = Math.round(v * speed * 36) / 10;
          return Math.abs(speed * 3.6 - 1) < 1e-6 ? `${propertyText(v)} km/h` : `${propertyText(v)}${speed === 1 ? ' m/s' : ''} (${fmt(kmh)} km/h)`;
        }
        const word = people && (typeof v === 'boolean' || typeof v === 'string') ? D.require('ui/thing-words').valueWord(name, v) : ''; return people && word ? people(word, String(v)) : propertyText(v);
      },
      /** An attribute. @param {string} name */
      attribute: (name) => { const word = people ? D.require('ui/thing-words').attributeWord(name) : name; return people && word !== name ? people(word, name) : name; },
      /** What fits a material's category. @param {string} category */
      category: (category) => { const key = 'element.edit.category.' + category; const word = people ? t(key) : key; return people && word !== key ? people(D.inline(word), category) : category; },
      /** The set a step writes, for a standard set only that these are properties. @param {string} set */
      set: (set) => (people && /^Pset_/.test(set || '') ? people(t('ai.change.pset'), set) : set),
      /** A set that a step names whole, to take it off or to write its quantities. @param {string} set */
      whole: (set) => { const word = people ? D.require('ui/thing-words').setWord(set) : ''; return people && word ? people(word, set) : set; },
      /** The kind of value a property has. @param {string} type */
      measure: (type) => { const word = people ? D.require('ui/thing-words').measureWord(type) : ''; return people && word ? people(word, type) : type; },
      /** How two things meet, IFC's InterferenceType, which is a text of anyone's choice. @param {string} v */
      interference: (v) => { const key = 'ai.change.interference.' + v; const word = people ? t(key) : key; return people && word !== key ? people(word, v) : v; },
      /** An attribute of any record with its value, for a person without the file's signs. @param {string} name @param {any} v */
      entity: (name, v) => {
        const raw = stepValueText(v); if (!people) return `${name} = ${raw}`;
        const words = D.require('ui/thing-words');
        const text = (/** @type {any} */ x) => {
          if (x === null || x === undefined) return '–';
          if (typeof x === 'boolean') return t(x ? 'common.yes' : 'common.no').toLowerCase();
          if (x === 'UNKNOWN') return t('ai.change.attribute.unknown');
          if (typeof x === 'number') return fmt(x);
          if (Array.isArray(x)) return `(${listText(x.map(text))})`;
          if (typeof x !== 'object') return String(x);
          if ('enum' in x) return words.kindWord(x.enum) || words.valueWord(name, x.enum) || x.enum;
          return 'ref' in x ? (typeof x.ref === 'number' ? '#' + x.ref : String(x.ref)) : 'type' in x ? text(x.value) : '?';
        };
        // The number's marks are read here, for what has a tip is not part of the line that describe reads them in.
        const said = tellApart(text(v)); const short = said.length > 80 ? said.slice(0, 79) + '…' : said;
        return ifcSaid.pair(ifcSaid.attribute(name), short === raw || stepNames.MARKS.test(short) ? short : people(short, raw));
      },
      /** A value as "name = value", for a person "name: value". @param {any} name @param {any} value */
      pair: (name, value) => (people ? `${name}: ${value}` : `${name} = ${value}`),
    };
    /** A number's text as describe writes it: marked until tellApart has read it. @param {string} text */
    const spoken = (text) => (comma ? '\u0001' + text.replace('.', comma) : text);
    /** With a decimal comma a point's coordinates stand apart by semicolons, (1,5; 2), and so do the values of a list with decimals. @param {string} text */
    const tellApart = (text) => text.replace(/\(\u0001[-\d,]+(?:, \u0001[-\d,]+)+\)/g, (point) => point.replace(/, /g, '; ')).replace(/, \u0002/g, '; ').replace(/[\u0001\u0002]/g, '');
    /** @param {string[]} items texts with numbers from fmt */
    const listText = (items) => items.join(comma && items.some((x) => /\d,\d/.test(x)) ? '; ' : ', ');
    /** The elements of a step, the first of many. @param {any[]} list */
    const idsText = (list) => { const all = (list || []).map(fmt); return all.length > 8 ? t('ai.change.ids.more', { ids: all.slice(0, 6).join(', '), n: all.length - 6 }) : all.join(', '); };
    /**
     * A value of set_entity_attributes as the file writes it, shortened: 'text', 1.5, .T., .U., .ENUM., #12 (a ref as it is), (a, b),
     * IFCLABEL('x') and $. @param {any} v @returns {string}
     */
    function stepValueText(v) {
      const text = (x) => {
        if (x === null || x === undefined) return '$';
        if (typeof x === 'boolean') return x ? '.T.' : '.F.';
        if (x === 'UNKNOWN') return '.U.';
        if (typeof x === 'number') return String(Math.round(x * 1000) / 1000);
        if (typeof x === 'string') return `'${x.replace(/'/g, "''")}'`;
        if (Array.isArray(x)) return `(${x.map(text).join(', ')})`;
        if ('enum' in x) return `.${x.enum}.`;
        if ('ref' in x) return typeof x.ref === 'number' ? `#${x.ref}` : String(x.ref);
        if ('type' in x) return `${String(x.type).toUpperCase()}(${text(x.value)})`;
        return '?';
      };
      const out = text(v);
      return out.length > 80 ? out.slice(0, 79) + '…' : out;
    }
    /** What set_entity_attributes sets: the critical path's floats and a cost value's price in words (G330, G339), else as the file writes them. @param {Record<string, any>} attributes */
    function attributesText(attributes) {
      const word = (k, v) => {
        if (k === 'IsCritical' && typeof v === 'boolean') return t(v ? 'ai.change.task.critical' : 'ai.change.task.uncritical');
        const days = k === 'TotalFloat' || k === 'FreeFloat' ? /^(-?)P(\d+)D$/.exec(String(v)) : null;
        if (days) return t(k === 'TotalFloat' ? 'ai.change.task.float.total' : 'ai.change.task.float.free', { n: Number(days[1] + days[2]) });
        if (k === 'AppliedValue' && v && typeof v === 'object' && String(v.type).toUpperCase() === 'IFCMONETARYMEASURE' && typeof v.value === 'number') return t('ai.change.cost.price', { n: fmt(v.value) });
        // A designation and a name say themselves; the rest by IFC's own names.
        if ((k === 'Name' || k === 'LongName') && (v === null || typeof v === 'string')) {
          // With a name in words beside it, Name is a designation: VS-01, Värme hus A.
          const as = k === 'Name' && attributes.LongName ? 'designation' : k; return v ? t('ai.change.attribute.' + as, { value: v.length > 80 ? v.slice(0, 79) + '…' : v }) : t('ai.change.attribute.none.' + k);
        }
        return ifcSaid.entity(k, v);
      };
      return Object.entries(attributes).map(([k, v]) => word(k, v)).join(', ');
    }
    /** The materials and profiles a step names, as set_properties says them. @param {any} op */
    const resourcesText = (op) => (op.materials ? t('ai.change.set_properties.materials', { names: op.materials.map(fmt).join(', ') }) : '') + (op.profiles ? t('ai.change.set_properties.profiles', { names: op.profiles.map(fmt).join(', ') }) : '');
    /** A classification step's targets: its ids, its materials by name (catalogue 1.4.0) and its profiles by name (1.18.0). */
    const targetsText = (op) => [idsText(op.ids), op.materials && op.materials.length ? t('ai.change.classification.materials', { n: op.materials.length, names: op.materials.join(', ') }) : '',
      op.profiles && op.profiles.length ? t('ai.change.classification.profiles', { n: op.profiles.length, names: op.profiles.join(', ') }) : ''].filter(Boolean).join(', ');
    /** The thickness of a step, a dash when the wheel takes it from a type of the model. */
    /** The model's type a step names by its GlobalId, as describe's caller knows it ({name, width}), or null. @type {((guid: string) => any)|null} */
    let typeOfNow = null;
    const typeFact = (op) => (typeOfNow && op.type !== null && op.type !== undefined ? typeOfNow(String(op.type)) || null : null);
    const thick = (op) => {
      if (op.thickness !== null && op.thickness !== undefined) return fmt(op.thickness);
      const f = typeFact(op);
      return f && typeof f.width === 'number' && f.width > 0 ? fmt(f.width) : '–';
    };
    /** ", type new-1" after a typed wall, slab or roof; a type of the model by its name where the caller knows it. */
    /** How a door opens, in words where the app has them. @param {string} v */
    const opensAs = (v) => (DOOR_OPERATIONS.includes(v) ? D.inline(t('model.typemaker.operation.' + v)) : v);
    /** A door's operation or a window's panes, in words for a person. @param {any} op */
    const fillSaid = (op) => { const [key, v] = op.operation ? ['operation', op.operation] : ['partitioning', op.partitioning]; const at = `model.typemaker.${key}.${v}`; const word = people && v ? t(at) : at; return people && word !== at ? people(D.inline(word), v) : v; };
    const typedText = (op) => (op.type !== undefined && op.type !== null ? t('ai.change.typed', { type: (typeFact(op) || {}).name || fmt(op.type) }) : '');
    /** ", load-bearing" and ", existing" after a step that gives them (a partition says it bears no load already). */
    const commonText = (op) => (typeof op.load_bearing === 'boolean' && !(op.partition && !op.load_bearing) ? t('ai.change.bearing.' + op.load_bearing) : '')
      + (op.status ? t('ai.change.status.' + String(op.status).toLowerCase()) : '');
    /** What an edit_element step changes, in the person's language, in the order of the tool's fields. @param {any} op */
    function editText(op) {
      const at = (p) => `(${fmt(p[0])}, ${fmt(p[1])})`;
      const parts = [];
      if (op.name) parts.push(t('ai.change.edit.name', { name: op.name }));
      if (op.start) parts.push(t('ai.change.edit.start', { point: at(op.start) }));
      if (op.end) parts.push(t('ai.change.edit.end', { point: at(op.end) }));
      if (op.thickness !== undefined) parts.push(t('ai.change.edit.thickness', { value: fmt(op.thickness) }));
      if (op.type !== undefined) parts.push(t('ai.change.edit.type', { type: fmt(op.type) }));
      if (op.outline) parts.push(t('ai.change.edit.outline', { n: String(op.outline.length) }));
      for (const key of ['offset', 'width', 'height', 'diameter', 'sill', 'pitch', 'lower_pitch', 'break', 'overhang', 'base']) if (op[key] !== undefined) parts.push(t('ai.change.edit.' + key, { value: fmt(op[key]) }));
      return parts.concat(forms.editParts(op)).join(', ') + (op.follow ? t('ai.change.follow') : '');
    }
    /** A line of the plot in words: closed or open, and of how many points. @param {any} op */
    const lineText = (op) => (op.further_outlines ? t('ai.change.create_property_line.areas', { n: String(op.further_outlines.length + 1) }) : op.outline ? t('ai.change.create_property_line.outline', { corners: String(op.outline.length) }) : t('ai.change.create_property_line.points', { points: String((op.points || []).length) }));
    /** A profile in words: its section, then its kind and sizes (thicknesses and a tube's radius in millimetres). @param {any} s */
    const profileText = (s) => (s.section ? s.section + ', ' : '') + t('ai.change.shape.' + s.profile, { x: fmt(s.x), y: fmt(s.y), radius: fmt(s.profile === 'circle_hollow' ? s.radius * 1000 : s.radius),
      n: String((s.outline || (s.alignment && s.alignment.sections && s.alignment.sections[0].outline) || []).length), wall: fmt(s.wall * 1000), flange: fmt(s.flange * 1000) });
    /** One line about an operation, for the panel's list and the log. @param {any} op */
    /** A curtain wall type's sizes for describe: the transoms apart when they have sizes of their own. @param {any} op */
    function curtainText(op) {
      const sizes = { width: fmt(op.member_width), depth: fmt(op.member_depth), thickness: fmt(op.panel_thickness) };
      const own = op.transom_width && (op.transom_width !== op.member_width || op.transom_depth !== op.member_depth);
      return own ? t('ai.change.define_type.curtain.own', { ...sizes, transom_width: fmt(op.transom_width), transom_depth: fmt(op.transom_depth) }) : t('ai.change.define_type.curtain', sizes);
    }
    /** A stair whose risers or treads the core finds (catalogue 1.34.0): its width, rise and highest riser, and where it goes. @param {any} op */
    function stairFoundText(op) {
      const s = op.stair;
      const rise = s.rise !== undefined && s.rise !== null ? t('ai.change.stair.rise', { rise: fmt(s.rise) }) : t('ai.change.stair.rise.storey');
      const risers = s.risers !== null ? t('ai.change.stair.risers', { n: s.risers }) : s.riser_height !== null ? t('ai.change.stair.riser', { riser: fmt(s.riser_height) })
        : t('ai.change.stair.max_riser', { riser: fmt(s.max_riser !== undefined && s.max_riser !== null ? s.max_riser : 0.18) });
      if (turns.formsOf(s)) return turns.stairText(op, { rise: s.rise === undefined && s.risers !== null && s.riser_height !== null ? t('ai.change.stair.rise', { rise: fmt(Math.round(s.risers * s.riser_height * 1000) / 1000) }) : rise, risers, tread: s.tread_length !== null ? t('ai.change.stair.tread', { tread: fmt(s.tread_length) }) : '' });
      const where = s.end ? t('ai.change.stair.end', { x: fmt(s.end[0]), y: fmt(s.end[1]) }) : t('ai.change.stair.direction', { rotation: fmt(op.rotation) });
      return t(s.turn ? 'ai.change.stair.found.quarter' : 'ai.change.stair.found', { width: fmt(s.width), rise, risers, tread: s.tread_length !== null ? t('ai.change.stair.tread', { tread: fmt(s.tread_length) }) : '', where })
        + (s.turn ? t((s.angle === 180 ? 'ai.change.stair.back.' : 'ai.change.stair.turn.') + s.turn, { first: s.first !== null ? fmt(s.first) : '–' }) : '') + (s.landing ? t('ai.change.stair.landing', { landing: fmt(s.landing) }) : '');
    }
    /** A name without the word that stands before it already: "Dörr 1" after "Dörr" is "1". @param {any} name @param {string} said */
    const unsaid = (name, said) => { const n = String(name || ''); return n === said ? '' : n.startsWith(said + ' ') ? n.slice(said.length + 1) : n; };
    /** A step that names what it makes by the words it begins with says them once, as the name has them: "Byglar Byglar runt" (G594), "Strip footing Strip footing 1 under" (P-3130). @param {string} s */
    const once = (s) => s.replace(/^((?:new-\d+(?:, )?)* *)(\p{L}{3,}(?: \p{L}+){0,2}) (\2)(?=[ ,:]|$)/iu, '$1$3');
    /** What a document is called: its name with its number after, a sum of its bytes being no number to read. @param {any} op */
    function documentName(op) { const sum = /^sha256:/.test(op.identification || ''); return op.name ? op.name + (op.identification && !sum && op.identification !== op.name ? ` (${op.identification})` : '') : sum ? op.location || op.identification : op.identification || op.location; }
    /**
     * A step in the person's language. typeOf, when given, names a type (or a road or bridge) of the model that a step refers to by its GlobalId, and gives
     * its thickness where the step takes it from the type (the tools' Typ, B-168). @param {any} op @param {(guid: string) => any} [typeOf]
     * @returns {string}
     */
    function describe(op, typeOf) {
      typeOfNow = typeof typeOf === 'function' ? typeOf : null;
      const sign = D.require('ui/i18n').formatNumber(1.5).charAt(1);
      comma = sign === '.' ? '' : sign;
      try { return once(tellApart(describeOp(op))); } finally { typeOfNow = null; comma = ''; }
    }
    /**
     * A step in the person's language with its things named in the place of their ids, as parts: `of` gives an id's name and the tip that
     * says the id, or null where it is not known, and the id then stands as it is. The step's own ref is left out: the steps stand in their order.
     * @param {any} op @param {(guid: string) => any} [typeOf] as describe's @param {(id: number|string) => ({text: string, tip?: string, name?: string, word?: string}|null)} [of]
     * @returns {Array<string|{text: string, tip: string}>}
     */
    function describeParts(op, typeOf, of) {
      // A step that already holds a character of the marks' is said as it is.
      if (!of || stepNames.MARKS.test(JSON.stringify(op))) return [describe(op, typeOf)];
      const named = []; const ids = [];
      const marked = stepNames.map(op, (id) => {
        const got = named.length < stepNames.MOST ? of(id) : null;
        if (!got) return id;
        ids.push(id);
        return stepNames.mark(named.push(got) - 1);
      });
      if (marked.ref) marked.ref = '';
      if (marked.refs) { if (marked.tool === 'append_flat') marked.planned_refs = marked.refs.length; marked.refs = []; } // how many rooms is said all the same
      // A word of the app's in the place of IFC's own name has that as its tip.
      const own = new Set(); people = (word, tip) => { if (named.length >= stepNames.MOST) return word; const x = { text: word, tip }; own.add(x); return stepNames.mark(named.push(/** @type {any} */ (x)) - 1); };
      let text = ''; try { text = describe(marked, typeOf && ((key) => { const i = stepNames.MARKS.test(key) ? key.charCodeAt(0) - 0xE000 : -1; const fact = typeOf(i < 0 ? key : String(ids[i])); return fact && i >= 0 ? Object.assign({}, fact, { name: key }) : fact; })); } finally { people = null; }
      const said = text.replace(/ {2,}/g, ' ').replace(/ (?=[,:;](?: |$))/g, '').trim();
      const head = stepNames.MARKS.test(said.charAt(0)) ? named[said.charCodeAt(0) - 0xE000] : null; if (head && own.has(head)) head.text = head.text.charAt(0).toUpperCase() + head.text.slice(1);
      const parts = stepNames.parts(said.charAt(0).toUpperCase() + said.slice(1), named);
      // "i vägg Vägg (steg 1)" says it once: the word before a name that begins with it goes (P-1245).
      return parts.map((/** @type {any} */ x, /** @type {number} */ i) => {
        const next = parts[i + 1]; const word = typeof x === 'string' && next && typeof next !== 'string' ? /(^|\s)(\p{L}+) $/u.exec(x) : null;
        return word && String(next.text).split(/[\s,:;]/)[0].toLowerCase() === word[2].toLowerCase() ? x.slice(0, x.length - word[2].length - 1) : x;
      }).filter((/** @type {any} */ x) => x !== '');
    }
    /** What a step makes, for the steps after it that take it: its name, else what it is. @param {any[]} ops @param {string} ref @returns {{name: string, cls: string, step: number}|null} */
    function madeAs(ops, ref) {
      const step = ops.findIndex((o) => o.ref === ref || (o.refs || []).includes(ref)); const op = step < 0 ? null : many.maker(ops, ref);
      return op ? { name: String(op.name || '').trim() || defaultName(op), cls: op.ifc_class || '', step: step + 1 } : null;
    }
    /** @param {any} op @returns {string} */
    function describeOp(op) {
      // A road or a bridge an element lies in is named by its GlobalId in the step, and by its name here.
      const home = typeOfNow && /^[0-9A-Za-z_$]{22}$/.test(String(op.storey || '')) ? typeOfNow(String(op.storey)) : null;
      if (home && home.name) op = Object.assign({}, op, { storey: home.name });
      if (repairs.has(op.tool)) return repairs.describe(op);
      if (planning.has(op.tool)) return planning.describe(op);
      if (lots.has(op.tool)) return lots.describe(op);
      if (partsOps.has(op.tool)) return partsOps.describe(op);
      if (turns.has(op.tool)) return turns.describe(op);
      if (runs.has(op.tool)) return runs.describe(op);
      if (lines.has(op.tool)) return lines.describe(op);
      if (analysis.has(op.tool)) return analysis.describe(op);
      switch (op.tool) {
        case 'create_storeys_and_grid': return t('ai.change.create_storeys_and_grid', { storeys: (op.storeys || []).map((s) => `${s.name}${s.description ? ` – ${s.description}` : ''} (${fmt(s.elevation)} m)`).join(', ') || '–', grid: op.grid ? t('ai.change.grid', { x: fmt(op.grid.x_spacing), y: fmt(op.grid.y_spacing), nx: fmt(op.grid.x_count), ny: fmt(op.grid.y_count) }) : '' })
          + (given(op.building) ? t('ai.change.create_storeys_and_grid.building', { building: fmt(op.building) }) : '');
        case 'define_type': {
          const base = { ref: op.ref || '', kind: t('ai.change.type.' + op.kind), name: op.name, predefined: op.predefined_type ? (people ? ` (${ifcSaid.kind(op.predefined_type)})` : ' ' + op.predefined_type) : '' };
          if (!op.layers) {
            return t('ai.change.define_type.element', base) + (op.width ? t('ai.change.define_type.size', { operation: fillSaid(op), width: fmt(op.width), height: fmt(op.height) }) : '')
              + (extrasSaid(op).length ? t('ai.change.define_type.extras', { extras: extrasSaid(op).join(', ') }) : '') + (op.member_width ? curtainText(op) : '')
              + (op.material ? t('ai.change.define_type.material', { material: op.material }) : '')
              + (op.profile ? t('ai.change.define_type.profile', { profile: profileText(op.profile) }) : '')
              + (op.panel_material ? t('ai.change.define_type.panel', { material: op.panel_material }) : '');
          }
          return t('ai.change.define_type', Object.assign(base, { layers: op.layers.map((l) => `${l.material} ${fmt(l.thickness)} m`).join(', '), thickness: fmt(layersThickness(op.layers)) }));
        }
        case 'create_element': {
          const s = op.shape;
          const depth = s && s.depth !== null ? fmt(s.depth) : '–';
          const c = op.curtain;
          const grid = c ? curtainGrid(c) : null;
          const body = !s && !op.stair && !op.ramp && !c && !op.railing && partsOps.isWhole(op)
            ? t('ai.change.whole.empty')
            : c
            ? t('ai.change.curtain', { x1: fmt(c.start[0]), y1: fmt(c.start[1]), x2: fmt(c.end[0]), y2: fmt(c.end[1]), height: fmt(c.height), bays: fmt(grid[0]), rows: fmt(grid[1]) }) + (c.base ? t('ai.change.curtain.base', { base: fmt(c.base) }) : '')
            : op.railing && op.railing.path === null
            ? t('ai.change.railing.stair', { sides: t('ai.change.railing.sides.' + op.railing.sides), height: fmt(op.railing.height), inset: fmt(op.railing.inset) }) + ['start', 'end'].map((k) => (op.railing[k] ? ', ' + t(`ai.change.handrail.${k}.${op.railing[k]}`) : '')).join('') + (op.railing.panel ? t('ai.change.railing.panel', { panel: fmt(op.railing.panel * 1000) }) : '')
            : op.railing && op.railing.wall
            ? forms.handrailText(op.railing)
            : op.railing
            ? t('ai.change.railing', { n: String(op.railing.path.length), length: fmt(Math.round(op.railing.path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - op.railing.path[i][0], p[1] - op.railing.path[i][1]), 0) * 1000) / 1000),
              height: fmt(op.railing.height), spacing: fmt(op.railing.spacing) }) + (op.railing.panel ? t('ai.change.railing.panel', { panel: fmt(op.railing.panel * 1000) }) : '')
            : op.ramp
            ? t('ai.change.ramp', { length: fmt(op.ramp.length), rise: fmt(op.ramp.rise), width: fmt(op.ramp.width), slope: fmt(Math.round((op.ramp.length / op.ramp.rise) * 10) / 10), rotation: fmt(op.rotation) }) + (op.ramp.landing ? t('ai.change.stair.landing', { landing: fmt(op.ramp.landing) }) : '')
            : op.stair && (turns.formsOf(op.stair) || op.stair.risers === null || op.stair.riser_height === null || op.stair.tread_length === null)
            ? stairFoundText(op)
            : op.stair
            ? t(op.stair.turn ? 'ai.change.stair.quarter' : 'ai.change.stair', { risers: fmt(op.stair.risers), riser: fmt(op.stair.riser_height), tread: fmt(op.stair.tread_length), width: fmt(op.stair.width), rotation: fmt(op.rotation) })
              + (op.stair.turn ? t((op.stair.angle === 180 ? 'ai.change.stair.back.' : 'ai.change.stair.turn.') + op.stair.turn, { first: fmt(op.stair.first) }) : '') + (op.stair.landing ? t('ai.change.stair.landing', { landing: fmt(op.stair.landing) }) : '')
            : !s ? t(op.type ? 'ai.change.shape.oftype' : 'ai.change.shape.none')
            : (s.profile === 'type' ? t('ai.change.shape.type') : profileText(s)) + (s.alignment ? lines.alongText(s.alignment) : s.path ? t('ai.change.shape.path', { n: s.path.length }) + riseText(op) + (s.line ? t('ai.change.shape.line.' + s.line) : '') : s.along === 'x' ? t('ai.change.shape.along', { depth, rotation: fmt(op.rotation) }) + (s.line ? t('ai.change.shape.line.' + s.line) : '') : t('ai.change.shape.up', { depth })) + runs.elementText(op);
          return t('ai.change.create_element', { ref: op.ref || '', cls: ifcSaid.cls(op.ifc_class, op.predefined_type, people ? op.object_type : '', op.name), predefined: '', name: '',
            storey: op.storey || (op.part_of ? t('ai.change.storey.whole') : t('ai.change.storey.lowest')), at: op.at ? t('ai.change.at', { x: fmt(op.at[0]), y: fmt(op.at[1]) }) : '', body })
            + partsOps.buildText(op.stair) + typedText(op) + (op.part_of ? t('ai.change.part_of', { whole: fmt(op.part_of) }) : '') + (given(op.nested_in) ? t('ai.change.nested_in', { host: fmt(op.nested_in) }) : '') + (op.host ? t('ai.change.host', { host: fmt(op.host) }) : '');
        }
        case 'create_wall': if (given(op.like)) return t('ai.change.create_wall.like', { ref: op.ref || '', name: op.name || '', storey: op.storey || t('ai.change.storey.lowest'), like: fmt(op.like), x1: fmt(op.start[0]), y1: fmt(op.start[1]), x2: fmt(op.end[0]), y2: fmt(op.end[1]) }) + (op.height ? t('ai.change.wall.high', { height: fmt(op.height) }) : '') + typedText(op) + forms.wallText(op) + commonText(op);
          return t('ai.change.create_wall', { ref: op.ref || '', name: op.name || '', storey: op.storey || t('ai.change.storey.lowest'), x1: fmt(op.start[0]), y1: fmt(op.start[1]), x2: fmt(op.end[0]), y2: fmt(op.end[1]), thickness: thick(op), height: fmt(op.height) }) + typedText(op) + (op.partition ? t('ai.change.wall.partition') : '') + forms.wallText(op) + commonText(op);
        case 'create_slab': return t('ai.change.create_slab', { ref: op.ref || '', name: op.name || '', storey: op.storey || (op.part_of ? t('ai.change.storey.whole') : t('ai.change.storey.lowest')), thickness: thick(op), outline: op.outline ? t('ai.change.outline.points', { n: String(op.outline.length) }) : t('ai.change.outline.grid') }) + typedText(op) + commonText(op)
          + (op.slope ? t(op.slope.angle !== null ? 'ai.change.slab.slope.angle' : 'ai.change.slab.slope.rise', { angle: fmt(op.slope.angle), rise: fmt(op.slope.rise), direction: fmt(op.slope.direction) }) : '')
          + forms.slabText(op) + (op.part_of ? t('ai.change.part_of', { whole: fmt(op.part_of) }) : '');
        case 'create_roof': {
          const b = op.outline ? bounds(arcs.chords(op.outline)) : null;
          return t('ai.change.create_roof', { ref: op.ref || '', name: op.name ? ' ' + op.name : '', storey: op.storey || t('ai.change.storey.top'), shape: t('ai.change.roof.' + op.shape), pitch: op.shape === 'flat' ? '' : op.pitches ? ' ' + forms.pitchesText(op.pitches) : ` ${fmt(op.pitch)}°` + (op.lower_pitch ? t('ai.change.roof.lower', { lower: fmt(op.lower_pitch), break: op.break ? fmt(op.break) : '–' }) : ''),
            extent: b ? t('ai.change.roof.size', { x: fmt(b[2] - b[0]), y: fmt(b[3] - b[1]) }) : t('ai.change.roof.walls'), overhang: op.overhang ? t('ai.change.roof.overhang', { overhang: fmt(op.overhang) }) : '' }) + typedText(op) + commonText(op)
            + (op.direction !== undefined && op.direction !== null ? t('ai.change.roof.direction.' + op.shape, { direction: fmt(op.direction) }) : '');
        }
        case 'create_dormer': return t('ai.change.create_dormer', { ref: op.ref || '', name: op.name ? ' ' + op.name : '', roof: fmt(op.roof_id), shape: t('ai.change.dormer.' + op.shape), side: op.side,
          width: fmt(op.width), height: fmt(op.height), pitch: fmt(op.pitch) }) + (op.window_width ? t('ai.change.dormer.window', { width: fmt(op.window_width) }) : '') + commonText(op);
        case 'fill_wall_opening': return t('ai.change.fill_wall_opening.' + op.status, { ref: op.ref || '', name: op.name || defaultName(op), id: fmt(op.id) }) + typedText(op) + (given(op.load_bearing) ? t('ai.change.bearing.' + op.load_bearing) : '');
        case 'create_opening': return t(op.diameter ? 'ai.change.create_opening.round' : given(op.width) || given(op.height) ? 'ai.change.create_opening' : 'ai.change.create_opening.typed', { diameter: fmt(op.diameter), ref: op.ref || '', fill: t('ai.change.fill.' + (op.fill || 'none')), name: unsaid(op.name, t('ai.change.fill.' + (op.fill || 'none'))), wall: fmt(op.wall_id), width: op.width === null ? '–' : fmt(op.width), height: op.height === null ? '–' : fmt(op.height), offset: fmt(op.offset) })
          + typedText(op) + (op.depth ? t('ai.change.recess.' + (op.side || 'left'), { depth: fmt(op.depth) }) : op.side === 'right' ? t('ai.change.side.right') : '') + (op.operation ? ', ' + t('ai.change.opens', { operation: opensAs(op.operation) }) : '');
        case 'create_spaces': {
          const roomName = (r) => (r.number ? `${r.number} ${r.name}` : r.name);
          const rooms = op.rooms ? op.rooms.map((r) => (r.outline ? t('ai.change.spaces.outline', { name: roomName(r), n: r.outline.length }) : r.at ? t('ai.change.spaces.at', { name: roomName(r), x: fmt(r.at[0]), y: fmt(r.at[1]) }) : t('ai.change.spaces.index', { name: roomName(r), index: fmt(r.index) }))).join(', ')
            : t('ai.change.spaces.all', { names: [1, 2].map((n) => t('ai.change.spaces.name', { n })).join(', ') });
          const refs = op.refs || [];
          return t('ai.change.create_spaces', { ref: refs.length > 1 ? `${refs[0]}–${refs[refs.length - 1]}` : refs[0] || '', storey: op.storey || t('ai.change.spaces.every'), rooms, height: op.height ? t('ai.change.spaces.height', { height: fmt(op.height) }) : '' });
        }
        case 'set_properties': return t('ai.change.set_properties', { pset: ifcSaid.set(op.pset), ids: op.ids ? idsText(op.ids) : '–', props: Object.entries(op.properties || {}).map(([k, v]) => ifcSaid.pair(ifcSaid.property(op.pset, k), ifcSaid.value(k, v, op.speedUnit))).join(', ') })
          + resourcesText(op);
        case 'add_classification': return t('ai.change.add_classification', { system: [op.system, op.edition].filter(Boolean).join(' ') });
        case 'set_classification': {
          const cls = [op.code, op.name === op.code ? null : op.name].filter(Boolean).join(' ');
          const path = (op.parents || []).map((p) => p.code || p.name).join(' › ');
          return t('ai.change.set_classification', { ids: targetsText(op), system: [op.system, op.edition].filter(Boolean).join(' '), cls: path ? `${cls} (${t('ai.change.set_classification.under', { path })})` : cls })
            + (op.description || op.system_description ? t('ai.change.set_classification.described') : '');
        }
        case 'set_reference_designation': return t('ai.change.set_reference_designation', { items: (op.designations || []).map((d) => `${fmt(d.id)} ${d.designation === null ? t('ai.change.set_reference_designation.none') : d.designation}`).join(', ') });
        case 'remove_classification': return t('ai.change.remove_classification', { ids: targetsText(op), system: op.system, cls: op.code || op.name ? [op.code, op.code ? null : op.name].filter(Boolean).join(' ') : t('ai.change.remove_classification.all') });
        case 'assign': return t('ai.change.assign', { ids: idsText(op.ids), storey: given(op.container) ? t('ai.change.assign.container', { container: typeof op.container === 'number' ? '#' + op.container : op.container }) : op.storey ? t('ai.change.assign.storey', { storey: op.storey }) : '', material: op.material ? t('ai.change.assign.material', { material: op.category && ![op.category, D.inline(t('element.edit.category.' + op.category))].some((x) => x.toLowerCase() === String(op.material).toLowerCase()) ? `${op.material} (${ifcSaid.category(op.category)})` : op.material }) : '' });
        case 'set_material': {
          const r = op.resource;
          const facts = [op.category ? t('ai.change.set_material.category', { category: ifcSaid.category(op.category) }) : null,
            op.density !== null && op.density !== undefined ? t('ai.change.set_material.density', { density: fmt(op.density) }) : null,
            r ? t('ai.change.set_material.resource', { resource: [r.code, r.name].filter(Boolean).join(' '), library: [r.library, r.version].filter(Boolean).join(' ') }) : null,
            op.rename ? t('ai.change.set_material.rename', { name: op.rename }) : null,
            op.description !== undefined ? (op.description ? t('ai.change.set_material.description', { description: op.description }) : t('ai.change.set_material.nodescription')) : null];
          return t('ai.change.set_material', { material: op.material, facts: facts.filter(Boolean).join(', ') });
        }
        case 'edit_element': return t('ai.change.edit_element', { id: fmt(op.id), changes: editText(op) });
        case 'transform_elements': return given(op.along) ? t('ai.change.transform_elements.along', { ids: idsText(op.ids), d: fmt(op.along) }) : t('ai.change.transform_elements', { ids: idsText(op.ids), dx: fmt(op.dx), dy: fmt(op.dy), dz: fmt(op.dz) }) + (op.follow ? t('ai.change.follow') : '');
        case 'delete_elements': return op.contents === 'delete' ? t('ai.change.delete_elements.contents', { ids: idsText(op.ids) })
          : op.contents === 'move' ? t(op.container ? 'ai.change.delete_elements.move' : 'ai.change.delete_elements.nearest', { ids: idsText(op.ids), container: typeof op.container === 'number' ? '#' + op.container : op.container || '' })
          : t('ai.change.delete_elements', { ids: idsText(op.ids) });
        case 'set_site': {
          const deg = (v) => spoken(String(Math.round(v * 1e6) / 1e6));
          const crs = op.crs ? t('ai.change.set_site.crs', { crs: op.vertical_datum ? `${op.crs} + ${op.vertical_datum}` : op.crs, eastings: fmt(op.eastings), northings: fmt(op.northings) }) + (op.rotation ? t('ai.change.set_site.rotation', { rotation: fmt(op.rotation) }) : '') : '';
          return t('ai.change.set_site', { name: op.site_name ? ' ' + op.site_name : '', lat: deg(op.latitude), lon: (comma ? '\u0002' : '') + deg(op.longitude), elevation: op.elevation === null ? '' : t('ai.change.set_site.elevation', { elevation: fmt(op.elevation) }), crs });
        }
        case 'normalize_georeference': return t('ai.change.normalize_georeference')
          // From E 0 N 0 the site's own coordinates become the conversion's (G346).
          + (op.crs ? (op.eastings || op.northings ? t('ai.change.set_site.crs', { crs: op.crs, eastings: fmt(op.eastings), northings: fmt(op.northings) }) : t('ai.change.normalize_georeference.site', { crs: op.crs })) : '');
        // The contact person is said, never named: the line goes to the log.
        case 'set_responsible_party': return t('ai.change.set_responsible_party', { organization: op.organization, role: op.role ? ` (${partyRole(op)})` : '' })
          + (op.designation ? t('ai.change.party.designation', { designation: op.designation }) : '') + (op.contact_role ? t('ai.change.party.contact', { contact: op.contact_role }) : '')
          + (op.contact_person ? t('ai.change.party.person') : op.contact_person === '' ? t('ai.change.party.noperson') : '');
        case 'set_document': return t(op.remove ? 'ai.change.set_document.remove' : 'ai.change.set_document', { ids: idsText(op.ids), doc: documentName(op) }) + (op.location && op.location !== documentName(op) ? t('ai.change.set_document.location', { value: op.location }) : '')
          + ['revision', 'created', 'revised', 'valid_from', 'valid_until', 'purpose'].filter((k) => op[k]).map((k) => t('ai.change.set_document.' + k, { value: op[k] })).join('');
        case 'set_group': if (given(op.id)) return t(op.remove ? 'ai.change.set_group.id.remove' : 'ai.change.set_group.id', { ids: idsText(op.ids), id: typeof op.id === 'number' ? '#' + op.id : op.id }) + (op.long_name ? `, ${op.long_name}` : '');
          return op.remove ? t(`ai.change.set_group.${op.kind}.remove`, { ids: idsText(op.ids), name: op.name })
          : t(`ai.change.set_group.${op.kind}`, { ids: idsText(op.ids), name: op.name }) + (op.predefined_type ? ` (${ifcSaid.kind(op.predefined_type)})` : '') + (op.long_name ? `, ${op.long_name}` : '');
        case 'set_approval': return op.remove ? t('ai.change.set_approval.remove', { ids: idsText(op.ids), name: op.name })
          // A name that says the status and the day itself, as Ej verifierat 2026-12-23, is not told twice.
          : t(op.status && String(op.name).startsWith(op.status) ? 'ai.change.set_approval.marked' : op.status ? 'ai.change.set_approval.status' : 'ai.change.set_approval', { ids: idsText(op.ids), name: op.name, status: op.status }) + [op.level, String(op.name).includes(op.date) ? null : op.date].filter(Boolean).map((x) => `, ${x}`).join('')
          + ['requested_by', 'given_by'].map((k) => { const p = op[k + '_person']; const named = p && (p.given_name || p.family_name) ? t('ai.change.set_approval.person') : ''; const said = [op[k], named].filter(Boolean).join(', '); return said ? t('ai.change.set_approval.' + k, { name: said }) : ''; }).join('')
          + (op.objective === '' ? t('ai.change.set_approval.untied') : op.objective ? t('ai.change.set_approval.objective', { name: [op.objective, op.metric].filter(Boolean).join(' / ') }) : '');
        case 'append_type': return t('ai.change.append_type', { type: op.type, library: libraryName(op.library) });
        case 'update_type': return t('ai.change.update_type', { id: fmt(op.id), library: libraryName(op.library) });
        case 'edit_type': {
          const parts = [op.name ? t('ai.change.edit_type.name', { name: op.name }) : null, op.predefined_type ? t('ai.change.edit_type.predefined', { predefined: ifcSaid.kind(op.predefined_type) }) : null,
            op.layers ? t('ai.change.edit_type.layers', { layers: op.layers.map((l) => `${l.material} ${fmt(l.thickness)} m`).join(', '), thickness: fmt(layersThickness(op.layers)) }) : null,
            op.profile ? t('ai.change.edit_type.profile', { profile: profileText(op.profile) }) : null, op.material ? t('ai.change.edit_type.material', { material: op.material }) : null].filter(Boolean);
          return t('ai.change.edit_type', { id: fmt(op.id), changes: parts.join(', ') });
        }
        case 'change_type': return t('ai.change.change_type', { ids: idsText(op.ids), type: fmt(op.type) });
        case 'purge_unused': return t('ai.change.purge_unused');
        case 'remove_psets': return t(op.ids || op.materials || op.profiles ? 'ai.change.remove_psets' : 'ai.change.remove_psets.all', { psets: op.psets.map(ifcSaid.whole).join(', '), ids: op.ids ? idsText(op.ids) : '–' }) + resourcesText(op);
        case 'remove_properties': return t('ai.change.remove_properties' + (people && /^Pset_/.test(op.pset || '') ? '.said' : ''), { props: op.properties.map((/** @type {string} */ k) => ifcSaid.property(op.pset, k)).join(', '), pset: ifcSaid.set(op.pset), ids: op.ids ? idsText(op.ids) : '–' }) + resourcesText(op);
        case 'set_quantities': return t('ai.change.set_quantities', { names: Object.keys(op.quantities).map((k) => ifcSaid.property(op.qto, k)).join(', '), qto: ifcSaid.whole(op.qto), method: op.method, ids: idsText(op.ids) });
        case 'compute_quantities': return op.ids ? t('ai.change.compute_quantities', { ids: idsText(op.ids) }) : t('ai.change.compute_quantities.all');
        case 'tidy_owner_history': return t(op.anonymise ? 'ai.change.tidy_owner_history.anonymise' : 'ai.change.tidy_owner_history');
        case 'tidy_relations': return t('ai.change.tidy_relations');
        case 'rotate_elements': return t('ai.change.rotate_elements', { ids: idsText(op.ids), angle: fmt(op.angle), x: fmt(op.about[0]), y: fmt(op.about[1]) }) + (op.follow ? t('ai.change.follow') : '');
        case 'mirror_elements': return t('ai.change.mirror_elements', { ids: idsText(op.ids), x1: fmt(op.start[0]), y1: fmt(op.start[1]), x2: fmt(op.end[0]), y2: fmt(op.end[1]) });
        case 'copy_elements': {
          const rest = finite(op.angle) ? Math.abs(op.angle % 360) : 0;
          const turned = rest >= 1e-9 && Math.abs(rest - 360) >= 1e-9 && op.about;
          if (op.storeys) {
            return t('ai.change.copy_elements.storeys', { ids: idsText(op.ids), storeys: op.storeys.map(String).join(', ') })
              + (op.dx || op.dy || op.dz ? t('ai.change.copy_elements.moved', { dx: fmt(op.dx), dy: fmt(op.dy), dz: fmt(op.dz) }) : '')
              + (turned ? t('ai.change.copy_elements.turned', { angle: fmt(op.angle), x: fmt(op.about[0]), y: fmt(op.about[1]) }) : '');
          }
          return t('ai.change.copy_elements', { ids: idsText(op.ids), dx: fmt(op.dx), dy: fmt(op.dy), dz: fmt(op.dz) })
            + (turned ? t('ai.change.copy_elements.turned', { angle: fmt(op.angle), x: fmt(op.about[0]), y: fmt(op.about[1]) }) : '');
        }
        case 'split_slab': return [op.across ? 'whole' : '', op.drains ? 'drains' : ''].filter(Boolean).reduce((out, k) => out + t('ai.change.split_slab.' + k, { n: (op.drains || []).length }), t('ai.change.split_slab', { ref: op.ref || '', id: fmt(op.id), x1: fmt(op.line[0][0]), y1: fmt(op.line[0][1]), x2: fmt(op.line[1][0]), y2: fmt(op.line[1][1]) }));
        case 'split_wall': return t('ai.change.split_wall', { ref: op.ref || '', id: fmt(op.id), at: fmt(op.at) });
        case 'merge_walls': return t('ai.change.merge_walls', { a: fmt(op.ids[0]), b: fmt(op.ids[1]) });
        case 'align_walls': return t('ai.change.align_walls.' + op.side, { ids: idsText(op.ids), to: fmt(op.to) });
        case 'extend_walls': return t('ai.change.extend_walls', { ids: idsText(op.ids), to: fmt(op.to) });
        case 'create_footings': {
          const size = op.width !== null && op.depth !== null ? t('ai.change.create_footings.size', { width: fmt(op.width), depth: fmt(op.depth) }) : '';
          return t(op.type ? 'ai.change.create_footings.typed' : 'ai.change.create_footings', { refs: (op.refs || []).join(', '), ids: idsText(op.ids), type: op.type || '', size, width: fmt(op.width), depth: fmt(op.depth), name: op.name ? ' ' + op.name : '' })
            + (given(op.below) ? t('ai.change.create_footings.below', { value: fmt(op.below) }) : '');
        }
        case 'lift_type': return t('ai.change.lift_type', { type: op.type, library: libraryName(op.library) });
        case 'edit_fill_type': {
          const parts = [];
          if (op.operation || op.partitioning) parts.push(fillSaid(op));
          for (const key of ['lining_depth', 'lining_thickness', 'frame_depth', 'width', 'height']) if (op[key] !== undefined) parts.push(t(`ai.change.edit_fill_type.${key}`, { value: fmt(op[key]) }));
          parts.push(...extrasSaid(op));
          return t('ai.change.edit_fill_type', { type: fmt(op.type), changes: parts.join(', ') });
        }
        case 'change_class': return t('ai.change.change_class', { ids: idsText(op.ids), cls: ifcSaid.cls(op.ifc_class, op.predefined_type) + (op.object_type ? ` (${op.object_type})` : '') })
          + (op.detach ? t('ai.change.change_class.detach') : '');
        case 'define_pset_template': return t('ai.change.define_pset_template', { name: op.name, applies: (op.applicable_entity || ['IfcObject']).map((/** @type {string} */ x) => ifcSaid.cls(x, null)).join(', '),
          props: (op.properties || []).map((p) => `${p.name} (${[ifcSaid.measure(p.measure || 'IfcLabel'), (p.values || []).join('/')].filter(Boolean).join(': ')})`).join(', ') });
        case 'set_attributes': return t('ai.change.set_attributes', { n: (op.items || []).length, items: (op.items || []).map((item) => `${fmt(item.id)} ` + Object.entries(ATTRIBUTES)
          .filter(([key]) => typeof item[key] === 'string').map(([key, attr]) => (item[key] ? ifcSaid.pair(ifcSaid.attribute(attr), item[key]) : t('ai.change.set_attributes.cleared', { attr: ifcSaid.attribute(attr) }))).join(', ')).join('; ') });
        case 'create_assembly': return t('ai.change.create_assembly', { ref: op.ref || '', name: op.name ? ' ' + op.name : '', ids: idsText(op.ids),
          cls: ((c) => (c ? ` (${c})` : ''))(people ? op.object_type || (op.predefined_type && op.predefined_type !== 'NOTDEFINED' ? ifcSaid.kind(op.predefined_type) : '') : [op.predefined_type, op.object_type ? `(${op.object_type})` : null].filter(Boolean).join(' ')) }) + (op.type_name ? t('ai.change.create_assembly.type', { type: op.type_name }) : '') + (op.storey ? t('ai.change.create_assembly.storey', { storey: op.storey }) : '');
        case 'remove_assembly': return t('ai.change.remove_assembly', { ids: idsText(op.ids) });
        case 'array_elements': {
          const refs = op.refs || [];
          return t('ai.change.array_elements', { n: op.count, ids: idsText(op.ids), dx: fmt(op.dx), dy: fmt(op.dy), dz: fmt(op.dz), refs: refs.length > 1 ? `${refs[0]}–${refs[refs.length - 1]}` : refs[0] || '' })
            + (op.assembly !== null && op.assembly !== undefined ? t('ai.change.array_elements.assembly', { assembly: fmt(op.assembly) }) : '');
        }
        case 'create_coverings': {
          const kind = COVERING_KINDS.includes(op.predefined_type) ? op.predefined_type : null;
          const extra = [op.type !== null && op.type !== undefined ? t('ai.change.create_coverings.type', { type: fmt(op.type) }) : '',
            op.thickness !== null && op.thickness !== undefined ? t('ai.change.create_coverings.thickness', { thickness: fmt(op.thickness) }) : '',
            op.height !== null && op.height !== undefined ? t(kind === 'CEILING' ? 'ai.change.create_coverings.ceiling_height' : 'ai.change.create_coverings.height', { height: fmt(op.height) }) : '',
            op.side ? t('ai.change.create_coverings.' + op.side) : '',
            op.base !== undefined && op.top !== undefined ? t('ai.change.create_coverings.levels', { base: fmt(op.base), top: fmt(op.top) })
              : op.base !== undefined ? t('ai.change.create_coverings.from', { base: fmt(op.base) }) : op.top !== undefined ? t('ai.change.create_coverings.up_to', { top: fmt(op.top) }) : ''];
          return t('ai.change.create_coverings', { refs: (op.refs || []).join(', '), kind: t(kind ? 'ai.change.create_coverings.' + kind : 'ai.change.create_coverings.typed'),
            name: op.name ? ' ' + op.name : '', ids: idsText(op.ids) }) + extra.join('');
        }
        case 'create_slab_opening': {
          const shape = given(op.stair) ? t('ai.change.create_slab_opening.stair', { stair: fmt(op.stair), clear: fmt(op.clear_height) }) + (op.margin ? t('ai.change.create_slab_opening.margin', { margin: fmt(op.margin) }) : '')
            : op.diameter ? t('ai.change.create_slab_opening.round', { diameter: fmt(op.diameter), x: fmt(op.at[0]), y: fmt(op.at[1]) })
            : op.outline ? t('ai.change.create_slab_opening.outline', { n: String(op.outline.length) })
            : t('ai.change.create_slab_opening.rectangle', { width: fmt(op.width), length: fmt(op.length), x: fmt(op.at[0]), y: fmt(op.at[1]) });
          const args = { ref: op.ref || '', name: op.name ? ' ' + op.name : '', slab: fmt(op.slab_id), shape };
          return op.depth !== null && op.depth !== undefined
            ? t('ai.change.create_slab_opening.recess.' + (op.side === 'bottom' ? 'bottom' : 'top'), Object.assign(args, { depth: fmt(op.depth) }))
            : t('ai.change.create_slab_opening', args);
        }
        case 'update_type_from_element': return op.type ? t('ai.change.update_type_from_element.form', { id: fmt(op.id), type: fmt(op.type) }) : t('ai.change.update_type_from_element', { id: fmt(op.id) });
        case 'create_type': return t('ai.change.create_type', { name: op.name, cls: op.ifc_class ? ifcSaid.cls(String(op.ifc_class).replace(/Type$/, ''), op.predefined_type) : t('ai.change.create_type.unknown') });
        case 'set_type_solids': return t('ai.change.set_type_solids', { type: fmt(op.type), n: op.solids.length });
        case 'move_origin': return t('ai.change.move_origin', { id: fmt(op.id) }) + (op.point ? t('ai.change.move_origin.point', { x: fmt(op.point[0]), y: fmt(op.point[1]), z: fmt(op.point[2]) }) : '') + (op.x_axis || op.z_axis ? t('ai.change.move_origin.turned') : '');
        case 'define_type_from_element': return t('ai.change.define_type_from_element', { ref: op.ref || '', name: op.name ? ' ' + op.name : '', id: fmt(op.id) });
        case 'create_separation_line': return t('ai.change.create_separation_line', { ref: op.ref || '', name: op.name ? ' ' + op.name : '', storey: op.storey || t('ai.change.storey.lowest'),
          x1: fmt(op.start[0]), y1: fmt(op.start[1]), x2: fmt(op.end[0]), y2: fmt(op.end[1]) });
        case 'create_terrain': {
          const g = op.grid;
          const shape = g ? t('ai.change.create_terrain.grid', { rows: String(g.rows.length), columns: String(g.rows[0].length), step: fmt(g.step), x: fmt(g.origin[0]), y: fmt(g.origin[1]) })
            : t('ai.change.create_terrain.points', { points: String((op.points || []).length), triangles: String((op.triangles || []).length) });
          return t('ai.change.create_terrain', { ref: op.ref || '', name: op.name ? ' ' + op.name : '', shape });
        }
        case 'cut_terrain': return t(op.level === null || op.level === undefined ? 'ai.change.cut_terrain' : 'ai.change.cut_terrain.level', { id: fmt(op.id), corners: String(op.outline.length), level: fmt(op.level) })
          + (op.slope !== null && op.slope !== undefined ? t('ai.change.cut_terrain.slope', { slope: fmt(op.slope) }) : '')
          + (op.margin !== null && op.margin !== undefined ? t('ai.change.cut_terrain.margin', { margin: fmt(op.margin) }) : '')
          + (op.within ? t('ai.change.cut_terrain.within', { corners: String(op.within.length) }) : '') + (op.earthworks ? t('ai.change.cut_terrain.earthworks') : '')
          + (op.keep && op.keep.length ? t('ai.change.cut_terrain.keep', { n: op.keep.length }) : '');
        case 'create_building': return t('ai.change.create_building', { ref: op.ref || '', name: op.name + (op.long_name ? ` (${op.long_name})` : ''), x: fmt(op.at ? op.at[0] : 0), y: fmt(op.at ? op.at[1] : 0), elevation: fmt(op.elevation || 0) })
          + (op.rotation ? t('ai.change.create_building.rotation', { angle: fmt(op.rotation) }) : '')
          + (given(op.site) ? t('ai.change.create_building.site', { site: fmt(op.site) }) : '');
        case 'create_site': return t('ai.change.create_site', { ref: op.ref || '', name: op.name + (op.long_name ? ` (${op.long_name})` : ''), x: fmt(op.at ? op.at[0] : 0), y: fmt(op.at ? op.at[1] : 0), elevation: fmt(op.elevation || 0) })
          + (op.rotation ? t('ai.change.create_building.rotation', { angle: fmt(op.rotation) }) : '');
        case 'create_grid': {
          const r = op.rectangular;
          const rd = op.radial;
          const axes = r ? t('ai.change.grid', { x: fmt(r.x_spacing), y: fmt(r.y_spacing), nx: fmt(r.x_count), ny: fmt(r.y_count) })
            : rd ? t(rd.start_angle === null ? 'ai.change.create_grid.radial' : 'ai.change.create_grid.radial.arcs', { radii: listText(rd.radii.map(fmt)), angles: listText(rd.angles.map(fmt)), from: fmt(rd.start_angle), to: fmt(rd.end_angle) })
              : t('ai.change.create_grid.axes', { u: (op.u_axes || []).map((x) => x.tag).join(', '), v: (op.v_axes || []).map((x) => x.tag).join(', ') });
          return t('ai.change.create_grid', { ref: op.ref || '', name: op.name, container: fmt(op.container) }) + axes
            + (op.storeys && op.storeys.length ? t('ai.change.create_grid.storeys', { storeys: op.storeys.map(fmt).join(', ') }) : '');
        }
        case 'set_entity_attributes': return t('ai.change.set_entity_attributes', { id: fmt(op.id), attributes: attributesText(op.attributes || {}) });
        case 'create_spatial': return t('ai.change.create_spatial', { ref: op.ref || '', what: people ? ifcSaid.cls(op.ifc_class, op.predefined_type, op.predefined_type === 'USERDEFINED' ? op.object_type : '') : op.ifc_class + (op.predefined_type ? ` (${op.predefined_type === 'USERDEFINED' && op.object_type ? op.object_type : op.predefined_type})` : ''),
          name: op.name + (op.long_name ? ` (${op.long_name})` : ''), parent: given(op.parent) ? fmt(op.parent) : t('ai.change.create_spatial.project') })
          + (op.at || given(op.elevation) ? t('ai.change.create_spatial.at', { x: fmt(op.at ? op.at[0] : 0), y: fmt(op.at ? op.at[1] : 0), elevation: fmt(op.elevation || 0) }) : '')
          + (op.rotation ? t('ai.change.create_building.rotation', { angle: fmt(op.rotation) }) : '') + runs.spatialText(op);
        case 'create_group': return t('ai.change.create_group', { ref: op.ref || '', cls: people ? ifcSaid.cls(op.ifc_class || 'IfcGroup', op.predefined_type, op.predefined_type === 'USERDEFINED' ? op.object_type : '') : (op.ifc_class || 'IfcGroup') + (op.predefined_type ? ` (${op.predefined_type === 'USERDEFINED' && op.object_type ? op.object_type : op.predefined_type})` : ''),
          name: op.name + (op.long_name ? ` (${op.long_name})` : '') })
          + (op.ids && op.ids.length ? t('ai.change.create_group.members', { ids: idsText(op.ids) }) : '') + (given(op.parent) ? t('ai.change.create_group.parent', { parent: fmt(op.parent) }) : '')
          + (given(op.spatial) ? t('ai.change.create_group.spatial', { spatial: fmt(op.spatial) }) : '') + (given(op.origin_port) ? t('ai.change.create_group.port', { port: fmt(op.origin_port) }) : '');
        case 'create_port': {
          const kinds = [op.predefined_type === 'USERDEFINED' && op.object_type ? op.object_type : op.predefined_type, op.system_type].filter(Boolean).join(', ');
          return t('ai.change.create_port', { ref: op.ref || '', name: op.name, element: fmt(op.element) }) + (kinds ? ` (${kinds})` : '')
            + (op.flow_direction && op.flow_direction !== 'NOTDEFINED' ? t('ai.change.create_port.flow.' + op.flow_direction) : '')
            + (op.at ? t('ai.change.create_port.at', { x: fmt(op.at[0]), y: fmt(op.at[1]), z: fmt(op.at[2]) }) : '');
        }
        case 'connect_ports': return op.remove ? t('ai.change.connect_ports.remove', { port: fmt(op.port), other: fmt(op.other) })
          : t('ai.change.connect_ports', { port: fmt(op.port), other: fmt(op.other) }) + (given(op.realizing_element) ? t('ai.change.connect_ports.through', { element: fmt(op.realizing_element) }) : '');
        case 'add_to_assembly': return t(op.move ? 'ai.change.add_to_assembly.move' : 'ai.change.add_to_assembly', { n: op.ids.length, ids: idsText(op.ids), whole: fmt(op.whole) });
        case 'create_annotation': return t('ai.change.create_annotation', { ref: op.ref || '', what: op.object_type || t('ai.change.create_annotation.' + (op.kind || 'what')), name: op.name }) + ' '
          + (op.points ? t('ai.change.create_annotation.points', { n: op.points.length }) : t('ai.change.create_annotation.faces', { n: op.faces.length }))
          + (given(op.element) ? t('ai.change.create_line.element', { element: fmt(op.element) }) : '') + (op.description ? ` (${op.description})` : '');
        case 'create_line': return t('ai.change.create_line', { ref: op.ref || '', what: op.object_type || t('ai.change.create_line.what'), name: op.name, n: op.points.length })
          + (given(op.element) ? t('ai.change.create_line.element', { element: fmt(op.element) }) : '') + (op.description ? ` (${op.description})` : '');
        case 'create_dimension': {
          let length = 0;
          for (let i = 1; i < op.points.length; i++) length += Math.hypot(...[0, 1, 2].map((k) => op.points[i][k] - op.points[i - 1][k]));
          return t('ai.change.create_dimension', { ref: op.ref || '', length: fmt(length), n: op.points.length - 1, container: fmt(op.container) }) + (op.name ? ` (${op.name})` : '') + (given(op.drawing) ? t('ai.change.create_dimension.drawing', { drawing: fmt(op.drawing) }) : '');
        }
        case 'edit_grid': return t('ai.change.edit_grid', { grid: fmt(op.grid), changes: op.changes.map((c) => (c.remove ? t('ai.change.edit_grid.remove', { tag: c.remove })
          : c.add ? t(c.arc ? 'ai.change.edit_grid.add.arc' : 'ai.change.edit_grid.add', { tag: c.tag, dir: c.add.toUpperCase(), radius: c.arc ? fmt(c.arc.radius) : '' }) : c.rename ? t('ai.change.edit_grid.rename', { tag: c.tag, to: c.rename })
            : t('ai.change.edit_grid.move', { tag: c.tag, dx: fmt(c.move[0]), dy: fmt(c.move[1]) }))).join(', ') });
        case 'create_existing_building': {
          const status = op.status && op.status !== 'EXISTING' ? t('ai.change.status.' + op.status.toLowerCase()) : '';
          const size = op.height !== null && op.height !== undefined ? t('ai.change.create_existing_building.height', { height: fmt(op.height) }) : t('ai.change.create_existing_building.top', { top: fmt(op.top) });
          const base = op.base !== null && op.base !== undefined ? t('ai.change.create_existing_building.base', { base: fmt(op.base) }) : t('ai.change.create_existing_building.ground');
          const into = op.building === false ? t('ai.change.create_existing_building.site')
            : op.building !== null && op.building !== undefined && op.building !== true ? t('ai.change.create_existing_building.in', { building: fmt(op.building) }) : '';
          // A mesh is the whole volume (catalogue 1.31.0); a roof's eaves and shape follow the heights.
          if (op.mesh) return t('ai.change.create_existing_building.mesh', { ref: op.ref || '', name: op.name, points: String(op.mesh.points.length), triangles: String(op.mesh.triangles.length) }) + status + into;
          const roof = op.roof && op.roof.shape !== 'flat' ? t('ai.change.create_existing_building.roof.' + (op.roof.shape === 'hip' ? 'hip' : 'gable'), { eaves: fmt(op.roof.eaves) })
            + (op.roof.ridge_along === 'short' ? t('ai.change.create_existing_building.roof.short') : '') : '';
          return t('ai.change.create_existing_building', { ref: op.ref || '', name: op.name, corners: String(op.outline.length) }) + size + base + roof + status + into;
        }
        case 'copy_building': return t('ai.change.copy_building', { ref: op.ref || '', id: fmt(op.id), name: op.name, x: fmt(op.at ? op.at[0] : 0), y: fmt(op.at ? op.at[1] : 0), elevation: fmt(op.elevation || 0) })
          + (op.rotation ? t('ai.change.create_building.rotation', { angle: fmt(op.rotation) }) : '') + (op.mirror ? t('ai.change.copy_building.mirror') : '');
        case 'create_property_line': {
          const shape = op.distances ? t('ai.change.create_property_line.distances', { value: op.distances.map(fmt).join(' / '), boundary: fmt(op.boundary) }) : lineText(op);
          return t('ai.change.create_property_line.' + (op.kind || 'boundary'), { ref: op.ref || '', name: op.name && op.name !== t('model.edit.easement.name') ? ' ' + op.name : '', shape })
            + (op.land_id ? t('ai.change.create_property_line.land', { land: op.land_id }) : '');
        }
        case 'edit_property_line': return t('ai.change.edit_property_line', { id: fmt(op.id), changes: [op.name ? t('ai.change.edit.name', { name: op.name }) : '', op.outline || op.points ? lineText(op) : '', op.distances ? t('ai.change.edit_property_line.distances', { value: op.distances.map(fmt).join(' / ') }) : '',
          op.boundary ? t('ai.change.edit_property_line.boundary', { boundary: fmt(op.boundary) }) : op.boundary === '' ? t('ai.change.edit_property_line.free') : ''].filter(Boolean).join(', ') });
        case 'create_drawing':
        case 'update_drawing': {
          const facts = [op.target_view ? t('ai.change.drawing.view.' + op.target_view.toLowerCase()) : null, op.target_scale ? t('ai.change.drawing.scale', { scale: fmt(op.target_scale) }) : null,
            op.camera ? t('ai.change.drawing.camera') : null, op.storey ? t('ai.change.drawing.storey', { storey: op.storey }) : null,
            op.labels ? t(op.labels.length ? 'ai.change.drawing.labels' : 'ai.change.drawing.labels.none', { n: op.labels.length }) : null,
            op.axes ? t(op.axes.length ? 'ai.change.drawing.axes' : 'ai.change.drawing.axes.none', { n: op.axes.length }) : null,
            op.annotations ? t(op.annotations.length ? 'ai.change.drawing.signs' : 'ai.change.drawing.signs.none', { n: op.annotations.length, kinds: signsSaid(op.annotations) }) : null,
            op.members ? t(op.members.length ? 'ai.change.drawing.members' : 'ai.change.drawing.members.none', { n: op.members.length }) : null,
            op.sheet ? t('ai.change.drawing.sheet', { sheet: [op.sheet.identification, op.sheet.name].join(' ') }) : null].filter(Boolean).join(', ');
          return op.tool === 'create_drawing' ? t('ai.change.create_drawing', { ref: op.ref || '', name: op.name, facts })
            : t('ai.change.update_drawing', { id: fmt(op.id), name: op.name ? t('ai.change.drawing.rename', { name: op.name }) : '', facts });
        }
        case 'remove_drawing': return t('ai.change.remove_drawing', { id: fmt(op.id) });
        case 'set_status': return t('ai.change.set_status', { n: op.ids.length, ids: idsText(op.ids), status: t('model.edit.props.status.' + op.status) });
        case 'create_phase': {
          const facts = [op.identification || null, t('model.phase.type.' + op.predefined_type), op.start || op.finish ? t('ai.change.phase.days', { start: op.start || '–', finish: op.finish || '–' }) : null,
            op.schedule ? t('ai.change.phase.schedule', { schedule: op.schedule }) : null, op.sequence_after ? t('ai.change.phase.after', { phase: fmt(op.sequence_after) }) : null].filter(Boolean).join(', ');
          return t('ai.change.create_phase', { ref: op.ref || '', name: op.name, facts });
        }
        case 'assign_phase': return t(op.remove ? 'ai.change.assign_phase.remove' : 'ai.change.assign_phase', { n: op.ids.length, ids: idsText(op.ids), phase: fmt(op.phase) });
        case 'remove_phase': return t('ai.change.remove_phase', { id: fmt(op.id) });
        case 'set_material_style': {
          const where = op.target_view ? t('ai.change.drawing.view.' + op.target_view.toLowerCase()) + (op.target_scale ? ' ' + t('ai.change.drawing.scale', { scale: fmt(op.target_scale) }) : '') : t('ai.change.set_material_style.every');
          if (op.remove) return t('ai.change.set_material_style.remove', { material: op.material, where });
          const facts = [op.curve ? t('ai.change.set_material_style.curve', { width: fmt(op.curve.width) }) : null,
            op.hatching && op.hatching.length ? t('ai.change.set_material_style.hatching', { n: op.hatching.length }) : null, op.fill ? t('ai.change.set_material_style.fill', { fill: op.fill }) : null,
            ...(op.surface ? surfaceFacts(op.surface) : [])].filter(Boolean).join(', ');
          if (op.remove_surface && !facts) return t('ai.change.set_material_style.nosurface', { material: op.material });
          return t('ai.change.set_material_style', { material: op.material, where, facts });
        }
        default: return String(op.tool);
      }
    }
    /** What a change set holds, in numbers. @param {{ops: any[]}} cs */
    const summary = (cs) => ({ steps: cs.ops.length, creates: cs.ops.filter((op) => CREATES.includes(op.tool) || op.tool === 'create_storeys_and_grid').length, deletes: cs.ops.filter((op) => DELETES.includes(op.tool)).length });
    /** The steps that take something away, which the person confirms again before approval (effect delete, and purge_unused). */
    const DELETES = ['delete_elements', 'purge_unused', 'remove_psets', 'remove_properties', 'remove_drawing', 'remove_phase', ...writePlanning.DELETES, ...writeRepairs.DELETES, ...writeAnalysis.DELETES];
    /** The operations as the wheel reads them (without the refs the panel shows). @param {{ops: any[]}} cs */
    /**
     * The operations with every element named by its GlobalId where one is known, the STEP id where none is, and the refs as they
     * are: a server applies a proposal to its own copy of the file, whose STEP ids need not be the app's (decision F34 a at Dataregium).
     * @param {any[]} ops toWheel's list @param {(id: number) => (string|null)} guidOf
     */
    function withGuids(ops, guidOf) {
      const swap = (x) => (Number.isInteger(x) ? (guidOf(x) || x) : x);
      return ops.map((op) => {
        const o = Object.assign({}, op);
        // create_elements (catalogue 1.50.0): the common fields and each item as a step of its operation.
        if (o.tool === many.TOOL) {
          const own = (x) => { const [y] = withGuids([Object.assign({}, x, { tool: o.operation })], guidOf); delete y.tool; return y; };
          return Object.assign(o, { items: o.items.map(own) }, o.common ? { common: own(o.common) } : {});
        }
        if (Array.isArray(o.panels)) o.panels = o.panels.map((d) => (d.type !== undefined ? Object.assign({}, d, { type: swap(d.type) }) : d));  // edit_curtain_wall's
        if (Array.isArray(o.ids)) o.ids = o.ids.map(swap);
        if (Array.isArray(o.segments)) o.segments = o.segments.map(swap);  // create_fitting's
        for (const key of writeLines.NAMING) if (o[key] !== undefined && o[key] !== null) o[key] = swap(o[key]);
        if (o.shape && o.shape.alignment) o.shape = Object.assign({}, o.shape, { alignment: Object.assign({}, o.shape.alignment, { id: swap(o.shape.alignment.id) }) });
        if (o.tool === 'mark_junction') o.lines = o.lines.map((d) => Object.assign({}, d, { alignment: swap(d.alignment) }));
        if (o.tool === 'compute_space_boundaries' && o.spaces) o.spaces = o.spaces.map(swap);
        if (o.wall_id !== undefined && o.wall_id !== null) o.wall_id = swap(o.wall_id);
        if (o.roof_id !== undefined && o.roof_id !== null) o.roof_id = swap(o.roof_id);  // create_dormer's roof
        if (o.slab_id !== undefined && o.slab_id !== null) o.slab_id = swap(o.slab_id);  // create_slab_opening's slab
        if (o.id !== undefined && o.id !== null) o.id = swap(o.id);  // edit_element's element
        if (o.boundary !== undefined && o.boundary !== null) o.boundary = swap(o.boundary);  // create_property_line's
        if (o.type !== undefined && o.type !== null) o.type = swap(o.type);
        if (Array.isArray(o.readings)) o.readings = o.readings.map((d) => Object.assign({}, d, { id: swap(d.id) }));  // set_measured_air_flow's
        if (Array.isArray(o.designations)) o.designations = o.designations.map((d) => Object.assign({}, d, { id: swap(d.id) }));  // set_reference_designation's
        if (Array.isArray(o.items)) o.items = o.items.map((d) => (d && typeof d === 'object' ? Object.assign({}, d, { id: swap(d.id) }) : d));  // set_attributes's (set_shape_aspect's are places)
        // A drawing's members and its labels' elements (catalogue 1.33.0).
        if (Array.isArray(o.members)) o.members = o.members.map(swap);
        if (Array.isArray(o.labels)) o.labels = o.labels.map((d) => (d.element !== undefined && d.element !== null ? Object.assign({}, d, { element: swap(d.element) }) : d));
        if (Array.isArray(o.axes)) o.axes = o.axes.map((d) => (d && d.grid !== undefined ? Object.assign({}, d, { grid: swap(d.grid) }) : d));
        // assembly: array_elements's; to: align_walls's and extend_walls's; building: create_storeys_and_grid's (swap leaves a name, and
        // create_existing_building's true or false, as they are; grade_terrain's to is a distance); phase: assign_phase's, sequence_after: create_phase's (catalogue 1.35.0).
        for (const key of ['part_of', 'host', 'nested_in', 'stair', 'assembly', 'to', 'building', 'phase', 'sequence_after']) if (o[key] !== undefined && o[key] !== null && !(key === 'to' && o.tool === 'grade_terrain')) o[key] = swap(o[key]);
        // catalogue 1.45.0: add_to_assembly's whole, create_port's element, connect_ports' ports and realizing element, and create_group's
        // parent, spatial element and port (the core reads a GlobalId in each).
        for (const key of ['whole', 'element', 'port', 'other', 'realizing_element', 'origin_port', 'outlet', 'bend_type', 'from_port', 'to_port']) if (o[key] !== undefined && o[key] !== null) o[key] = swap(o[key]);
        // catalogue 1.48.0: the storeys, hosts, parents and clippers of ai/write-repairs, adopt_guids' elements and assign's container.
        if (repairs.has(o.tool)) for (const key of writeRepairs.NAMING) if (o[key] !== undefined && o[key] !== null) o[key] = swap(o[key]);
        if (planning.has(o.tool)) for (const key of writePlanning.NAMING) if (o[key] !== undefined && o[key] !== null) o[key] = swap(o[key]);
        if (o.tool === 'create_task' && o.after) o.after = o.after.map(swap);
        if (o.tool === 'create_project_order') for (const key of ['requests', 'tasks']) if (o[key]) o[key] = o[key].map(swap);
        if (analysis.has(o.tool)) analysis.names(o, swap);
        if (Array.isArray(o.pairs)) o.pairs = o.pairs.map((d) => Object.assign({}, d, { id: swap(d.id) }));
        if ((o.tool === 'delete_elements' || o.tool === 'assign') && o.container !== undefined) o.container = swap(o.container);  // catalogue 1.47.0
        if (o.tool === 'create_group') for (const key of ['parent', 'spatial']) if (o[key] !== undefined && o[key] !== null) o[key] = swap(o[key]);
        // set_entity_attributes' references in its values (catalogue 1.44.0); an instance without a GlobalId keeps its STEP id.
        if (o.tool === 'set_entity_attributes' && o.attributes) o.attributes = mapRefs(o.attributes, swap);
        return o;
      });
    }
    const helpers = { given, finite, number, point, corner, text, idOrRef, idList, libraryOf, libraryName, idsText, fmt, REF, madeBy, stepOf, dayOf, actorRole, personOf, elementClass, roleText: partyRole, opensAs, slopeOf, describeOp, ifcSaid,
      single: (/** @type {any} */ cs, /** @type {string} */ name, /** @type {any} */ args) => { fieldsKnown(name, args); return build(cs, name, args); } };
    /** The fields and the operations of catalogue 1.48.0 to 1.54.0, with this module's own helpers. */
    const forms = writeForms.create(helpers); const repairs = writeRepairs.create(helpers); const planning = writePlanning.create(helpers); const lots = writeMany.create(helpers); const partsOps = writeParts.create(Object.assign({ forms }, helpers));
    const turns = writeTurns.create(helpers); forms.use(turns); const runs = writeRuns.create(helpers); const lines = writeLines.create(helpers);
    const analysis = writeAnalysis.create(Object.assign({ noElement, prices: planning.prices, priceText: planning.priceText }, helpers));
    const toWheel = (cs) => cs.ops.map((op) => { const o = Object.assign({}, op); delete o.ref; delete o.refs; delete o.app; return o; });

    /** The steps that make an element which the core names in English when no name is given, and the name in the person's language. */
    const NAMED = { create_wall: () => 'wall', create_slab: () => 'slab', create_roof: () => 'roof', create_dormer: () => 'dormer', create_footings: () => 'footing', create_separation_line: () => 'separation',
      create_assembly: () => 'assembly', create_terrain: () => 'terrain', create_opening: (op) => op.fill || (given(op.depth) ? 'recess' : 'opening'), create_slab_opening: (op) => (given(op.depth) ? 'recess' : 'opening'), fill_wall_opening: (op) => 'piece.' + op.status,
      create_property_line: (op) => op.kind, create_element: (op) => op.ifc_class };
    /** The name of what a step makes when none is given, '' for one that the core names itself (a covering after its type). @param {any} op */
    function defaultName(op) {
      if (op.tool === 'create_coverings') return op.predefined_type && !given(op.type) ? t('ai.change.create_coverings.' + op.predefined_type) : '';
      const key = NAMED[op.tool] ? 'model.name.' + NAMED[op.tool](op) : '';
      return key && D.require('ui/i18n').has(key) ? t(key) : '';
    }
    /**
     * The operations as the app sends them to a model: as toWheel gives them, with a name in the person's language on each element
     * without one. The names are written in the operations, so that a step applied again gives the same model.
     * @param {{ops: any[]}} cs @returns {any[]}
     */
    function toModel(cs) {
      const named = (op, whole) => { const name = String(whole.name || '').trim() ? '' : defaultName(whole); return name ? Object.assign({}, op, { name }) : op; };
      // append_flat tells how many refs the steps after it were numbered by; a file with more or fewer rooms since then is refused (python/dataspatium.py).
      return toWheel(cs).map((op, i) => (op.tool === 'append_flat' ? Object.assign({}, op, { planned_refs: (cs.ops[i].refs || []).length }) : op)).map((op) => (op.tool === many.TOOL && Array.isArray(op.items)
        ? Object.assign({}, op, { items: op.items.map((x) => named(x, Object.assign({}, op.common, x, { tool: op.operation, name: x.name || (op.common || {}).name }))) }) : named(op, op)));
    }
    return { takesPerson, giveRefs, forServer, nameless, toModel, withGuids, TOOLS, AI_TOOLS, CREATES, DELETES, MAX_OPS, USAGE_TYPES, MATERIAL_CATEGORIES, LAYER_ROLES, STATUSES, ROLES, EDITS, TYPE_KINDS, ELEMENT_CLASSES, DOOR_OPERATIONS, WINDOW_PARTITIONS, CURTAIN_SIZES, NOT_ELEMENTS, has, create, restore, call, rebase, without, throughRefs, describe, describeParts, madeAs, summary, toWheel, unitIn, partyOp, partyRole };
  });
})();
