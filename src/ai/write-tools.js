// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The write tools of "Ändra med AI": the AI proposes, the person decides. A call never touches the model; it is checked and put into
 * an open change set (a list of operations, JSON) that the person previews and approves in the model view, where it becomes the recipe
 * step ifc_changeset (python/dataspatium.py applies it with IfcOpenShell, checks the schema and reports). Lengths are metres. A created
 * wall, slab, roof or opening gets a ref (new-1, new-2, …) so that later calls can name it before the file has given it an id; the wheel
 * gives the same refs in the same order. Deleting needs confirm: true from the AI and is confirmed again by the person before approval.
 * create_roof covers a rectangle (the outline's bounding box, or the storey's walls') with a gable, hip, shed or flat roof of roof slabs.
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
 * create_roof a direction, and follows an outline that is not a rectangle (the answer's note says when it covers the bounding box).
 * Since catalogue 1.35.0 (core 1.39.0) renovation: set_status marks elements NEW, EXISTING, DEMOLISH … in their own common set,
 * create_phase makes a phase of the work with a ref, assign_phase gives it elements (or takes them out), and remove_phase removes
 * one (confirm true, a deletion); a phase is named by its ref, GlobalId, id or name (phase, sequence_after: rebase, withGuids).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/write-tools', ['ai/model-ops'], () => {
    const t = (k, p) => D.t(k, p);
    /** ifc-model-ops's catalogue (tools/model_ops.py writes it): the tools, the limits and the value lists come from there. */
    const CATALOGUE = D.require('ai/model-ops');
    const { LIMITS, ENUMS } = CATALOGUE;
    const MAX_OPS = LIMITS.max_steps;
    const MAX_IDS = LIMITS.max_ids;
    /** set_classification's parents, the classes above the class (catalogue 1.3.0, core 1.7.0). */
    const MAX_PARENTS = LIMITS.max_parents;
    const TEXT = LIMITS.text_length;
    const CREATES = ['create_wall', 'create_slab', 'create_roof', 'create_dormer', 'create_opening', 'create_spaces', 'define_type', 'create_element', 'append_type', 'copy_elements', 'lift_type', 'split_wall', 'create_footings', 'create_assembly', 'array_elements', 'create_coverings', 'create_slab_opening', 'define_type_from_element', 'create_separation_line', 'create_terrain', 'create_building', 'create_existing_building', 'create_property_line', 'copy_building', 'create_drawing', 'create_phase'];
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
    const TYPE_STEPS = ['define_type', 'append_type', 'lift_type', 'define_type_from_element'];
    const GROUP_KINDS = ENUMS.group_kinds;
    const MAX_ROOMS = LIMITS.max_rooms;
    /** The kinds of define_type: with material layers, and without (a material at most; doors and windows with their geometry). */
    const LAYERED_KINDS = ['wall', 'slab', 'roof', 'covering'];
    const TYPE_KINDS = ENUMS.type_kinds;
    const ELEMENT_KINDS = TYPE_KINDS.filter((k) => !LAYERED_KINDS.includes(k));
    /** The type class of each kind (IFC4 and later); slab and roof types are both IfcSlabType, so their names must differ. */
    const TYPE_CLASS = { wall: 'IfcWallType', slab: 'IfcSlabType', roof: 'IfcSlabType', covering: 'IfcCoveringType', column: 'IfcColumnType', beam: 'IfcBeamType', footing: 'IfcFootingType', railing: 'IfcRailingType', door: 'IfcDoorType', window: 'IfcWindowType', curtain_wall: 'IfcCurtainWallType' };
    /** The door OperationTypes and window PartitioningTypes whose geometry IfcOpenShell draws; the first is the default. */
    const DOOR_OPERATIONS = ENUMS.door_operations;
    const WINDOW_PARTITIONS = ENUMS.window_partitions;
    /** The classes create_element makes (IfcFurniture is IfcFurnishingElement in IFC2X3), and the define_type kind of those that have one. */
    const ELEMENT_CLASSES = ENUMS.element_classes;
    const CLASS_KIND = { IfcColumn: 'column', IfcBeam: 'beam', IfcFooting: 'footing', IfcCovering: 'covering', IfcRailing: 'railing', IfcCurtainWall: 'curtain_wall' };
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
    /** The tools as the providers see them: the catalogue's. */
    const TOOLS = CATALOGUE.TOOLS;
    const has = (name) => TOOLS.some((tool) => tool.name === name);

    /**
     * A change set's own id, 32 random hex digits, from which the wheel derives the GlobalIds its steps make (ifc-model-ops's
     * derived_global_id, Dataregium's ADR 0036), so that the preview and the approval give an element the same GlobalId.
     */
    const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    /** An empty change set for one model, with its own id. @param {string} datasetId */
    const create = (datasetId) => ({ datasetId, ops: [], refs: 0, id: newId() });

    const finite = (v) => typeof v === 'number' && Number.isFinite(v);
    /** A value given: a text of spaces only counts as none, as the wheel reads it. */
    const given = (v) => v !== null && v !== undefined && v !== '' && !(typeof v === 'string' && !v.trim());
    /** A ref of this change set: new-1, new-2 … (never new-01, which the wheel would not find). */
    const REF = /^new-[1-9]\d*$/;
    /** The arguments that name an element or a type, and so may name it by a ref. */
    const REF_KEYS = ['id', 'ids', 'type', 'wall_id', 'roof_id', 'slab_id', 'part_of', 'host', 'assembly', 'to', 'building', 'members', 'phase', 'sequence_after'];
    /**
     * A tool's arguments made elsewhere (Python's dm_changeset), whose refs count from their own first step, for a change set that
     * has made `offset` refs already: new-1 becomes new-(1 + offset) in the arguments that name elements, and nothing else changes.
     * @param {any} args @param {number} offset @returns {any}
     */
    function rebase(args, offset) {
      if (!args || typeof args !== 'object' || Array.isArray(args) || !(offset > 0)) return args;
      const shift = (v) => (typeof v === 'string' && REF.test(v) ? `new-${Number(v.slice(4)) + offset}` : v);
      const out = Object.assign({}, args);
      for (const key of REF_KEYS) if (key in out) out[key] = Array.isArray(out[key]) ? out[key].map(shift) : shift(out[key]);
      if (Array.isArray(out.designations)) out.designations = out.designations.map((d) => (d && typeof d === 'object' ? Object.assign({}, d, { id: shift(d.id) }) : d));  // set_reference_designation's
      if (Array.isArray(out.items)) out.items = out.items.map((d) => (d && typeof d === 'object' ? Object.assign({}, d, { id: shift(d.id) }) : d));  // set_attributes's
      if (Array.isArray(out.labels)) out.labels = out.labels.map((d) => (d && typeof d === 'object' && 'element' in d ? Object.assign({}, d, { element: shift(d.element) }) : d));  // a drawing's
      return out;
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
    /** [x, y] corners without a repeat of the first one at the end: the wheel closes an outline on its first point (GEM111). @param {number[][]} pts */
    function corners(pts) {
      const out = pts.slice();
      while (out.length > 1 && out[out.length - 1][0] === out[0][0] && out[out.length - 1][1] === out[0][1]) out.pop();
      return out;
    }
    /** The bounding box [x0, y0, x1, y1] of [x, y] points. @param {number[][]} pts */
    const bounds = (pts) => pts.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
    /** Whether [x, y] points are the four corners of their bounding box (a closing corner may repeat the first). @param {number[][]} pts */
    function rectangular(pts) {
      const last = pts[pts.length - 1];
      const p = pts.length > 4 && last[0] === pts[0][0] && last[1] === pts[0][1] ? pts.slice(0, -1) : pts;
      if (p.length !== 4) return false;
      const [x0, y0, x1, y1] = bounds(p);
      const side = (v, lo, hi) => (Math.abs(v - lo) < 1e-3 ? 'lo' : Math.abs(v - hi) < 1e-3 ? 'hi' : '');
      const hit = new Set(p.map((q) => side(q[0], x0, x1) + ',' + side(q[1], y0, y1)));
      return hit.size === 4 && Array.from(hit).every((k) => !k.startsWith(',') && !k.endsWith(','));
    }
    /** Whether [x, y] corners make a convex outline: every turn the same way, straight runs allowed. @param {number[][]} pts */
    function convex(pts) {
      let sign = 0;
      for (let i = 0; i < pts.length; i++) {
        const [p, q, r] = [pts[i], pts[(i + 1) % pts.length], pts[(i + 2) % pts.length]];
        const cross = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
        if (Math.abs(cross) < 1e-9) continue;
        if (sign && Math.sign(cross) !== sign) return false;
        sign = Math.sign(cross);
      }
      return true;
    }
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
      const def = cs.ops.find((op) => op.ref === ref);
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
    /** The fields edit_element takes per kind of element besides name (python/ _ChangeSet.EDITS), and the kind a create step makes. */
    const EDITS = { wall: ['start', 'end', 'thickness', 'height', 'type'], slab: ['outline', 'thickness', 'type'], opening: ['offset', 'width', 'height', 'sill'], roof: ['pitch', 'overhang', 'base'] };
    const EDIT_OF = { create_wall: 'wall', create_slab: 'slab', create_opening: 'opening', create_roof: 'roof' };
    const EDIT_KINDS = 'a wall takes start, end, thickness, height and type; a slab outline, thickness and type; an opening, door or window offset, width, height and sill; a roof pitch, overhang and base; any element name';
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
        const outline = Array.isArray(a.outline) ? corners(a.outline.map((p) => point(p, 'outline'))) : null;
        if (!outline || outline.length < 3) throw new Error('outline must be at least three [x, y] points, or null to keep it');
        op.outline = outline;
      }
      for (const key of ['thickness', 'height', 'width']) { const v = number(a, key, { positive: true }); if (v !== null) op[key] = v; }
      for (const key of ['offset', 'sill', 'base']) { const v = number(a, key); if (v !== null) op[key] = v; }
      const pitch = number(a, 'pitch', { unit: 'degrees' });
      if (pitch !== null && (pitch <= 0 || pitch > 75)) throw new Error('pitch must be more than 0 and at most 75 degrees');
      if (pitch !== null) op.pitch = pitch;
      const overhang = number(a, 'overhang');
      if (overhang !== null && overhang < 0) throw new Error('overhang must be zero or more (metres)');
      if (overhang !== null) op.overhang = overhang;
      const measures = Object.keys(op).filter((k) => !['tool', 'id', 'name'].includes(k)).concat(given(a.type) ? ['type'] : []);
      if (!measures.length && label === null) throw new Error(`nothing to change: ${EDIT_KINDS}; give at least one, and null for the rest`);
      let kinds = Object.keys(EDITS).filter((k) => measures.every((m) => EDITS[k].includes(m)));
      if (measures.length && !kinds.length) throw new Error(`${measures.join(', ')} do not go together: ${EDIT_KINDS}`);
      const made = typeof op.id === 'string' && REF.test(op.id) ? cs.ops.find((o) => o.ref === op.id || (o.refs || []).includes(op.id)) : null;
      if (made && measures.length && !kinds.includes(EDIT_OF[made.tool])) throw new Error(`${op.id} is made by ${made.tool}, so it takes ${EDIT_OF[made.tool] ? EDITS[EDIT_OF[made.tool]].join(', ') + ' or name' : 'only name'}`);
      if (made && EDIT_OF[made.tool]) kinds = [EDIT_OF[made.tool]];
      if (given(a.type)) {
        const kind = kinds.length === 1 ? kinds[0] : null;
        const ref = idOrRef(cs, a.type, 'type');
        if (typeof ref === 'string' && REF.test(ref)) {
          const def = cs.ops.find((o) => o.ref === ref);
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
    /** 'a, b or c'. @param {string[]} words */
    const either = (words) => words.slice(0, -1).join(', ') + ' or ' + words[words.length - 1];
    /** A ref of this change set and the step that made it (a space of create_spaces by its refs), or null for an id or GlobalId. */
    function stepOf(cs, ref) {
      if (typeof ref !== 'string' || !REF.test(ref)) return null;
      return cs.ops.find((op) => op.ref === ref || (op.refs || []).includes(ref)) || null;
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
      if (!given(a.type)) return null;
      const ref = idOrRef(cs, a.type, 'type');
      const kind = CLASS_KIND[cls] || null;
      if (typeof ref !== 'string' || !REF.test(ref)) return { ref, kind, thickness: null, member_width: null, profile: undefined };
      const def = stepOf(cs, ref);
      if (appended(def)) return { ref, kind, thickness: null, member_width: null, profile: undefined };
      if (!def || def.tool !== 'define_type') throw new Error(`type ${ref} is not a type; give the ref of a define_type or append_type step, or a type's id or GlobalId`);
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
    /** create_element's shape, checked; its depth from a covering type's layers. @param {any} s @param {{kind: string|null, thickness: number|null, ref: any}|null} typed */
    function shapeOf(s, typed) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('shape must be {profile, x, y, radius, outline, depth, along}');
      const num = (key, options) => { try { return number(s, key, options); } catch (e) { throw new Error('shape.' + String((e && e.message) || e)); } };
      const profile = given(s.profile) ? String(s.profile).trim().toLowerCase() : '';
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
        out.outline = corners(s.outline.map((p) => point(p, 'shape.outline')));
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
        return out;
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
      return out;
    }
    /**
     * define_type's profile, checked as create_element's shape takes it: a rectangle (x, y), a circle (radius) or a section.
     * @param {any} s
     */
    function typeProfileOf(s) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('profile must be {profile, x, y, radius, wall, flange, fillet, section}');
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
      if (riser !== null && out.thickness < riser - 1e-9) throw new Error(`stair.thickness ${fmt(out.thickness)} m (the waist at right angles to the slope) must be at least the riser height, ${fmt(Math.round(riser * 1000) / 1000)} m`);
      if (rise !== null) out.rise = rise;
      if (most !== null) out.max_riser = most;
      if (given(s.end)) out.end = point(s.end, 'stair.end');
      // Only a quarter-turn stair carries turn and first (additive, catalogue 1.13.0).
      const turn = given(s.turn) ? String(s.turn).trim().toLowerCase() || null : null;
      if (turn !== null && turn !== 'left' && turn !== 'right') throw new Error('stair.turn must be left, right or null (straight)');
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
      const num = (key, options) => { try { return number(s, key, options); } catch (e) { throw new Error('railing.' + String((e && e.message) || e)); } };
      let path = null;
      let along = null;
      if (s.path === null || s.path === undefined) {
        const sides = given(s.sides) ? String(s.sides).trim().toLowerCase() : 'both';
        if (!['left', 'right', 'both'].includes(sides)) throw new Error('railing.sides must be left, right or both (the default) of the stair, seen as it rises');
        const inset = num('inset', { fallback: 0.05 });
        if (inset < 0) throw new Error('railing.inset must be zero or more (metres from the flight\'s side to the rail\'s centre)');
        along = { sides, inset };
      } else {
        if (given(s.sides) || given(s.inset)) throw new Error('railing.sides and railing.inset are for a railing along a stair, with path null');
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
        if (kind !== 'column' && kind !== 'beam' && kind !== 'footing') throw new Error('profile is for a column, beam or footing type; leave it null');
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
      return op;
    }
    /**
     * The operation set_responsible_party, checked, in the shape the wheel reads (recommendation 8 of the study of the IFC and BCF
     * guidelines): organization required, role a value of ROLES or null, user_role only with USERDEFINED, and designation and
     * contact_role only when given. contact_person, a person's name, is taken only from the person's own form (`person`), never
     * from the AI. A message never quotes what was sent.
     * @param {any} a @param {{person?: boolean}} [options]
     */
    function partyOp(a, options = {}) {
      const clean = (key) => (given(a[key]) ? String(a[key]).replace(/\s+/g, ' ').trim().slice(0, LIMITS.party_text_length) : '');
      const organization = clean('organization');
      if (!organization) throw new Error('organization is required: the name of the company or authority that answers for the model');
      const typed = clean('role').toUpperCase().replace(/[\s_-]+/g, '');
      const role = typed === 'COMISSIONINGENGINEER' ? 'COMMISSIONINGENGINEER' : typed;  // IFC2X3's spelling
      if (role && !ROLES.includes(role)) throw new Error(`role must be ${either(ROLES)}, or null`);
      const userRole = clean('user_role');
      if (role === 'USERDEFINED' && !userRole) throw new Error('role USERDEFINED needs user_role, the name of the role');
      if (userRole && role !== 'USERDEFINED') throw new Error('user_role goes with role USERDEFINED; leave it null for a role of the list');
      const op = { tool: 'set_responsible_party', organization, role: role || null };
      if (userRole) op.user_role = userRole;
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
      if (NOT_ELEMENTS.test(cls)) throw new Error('ifc_class must be a building element\'s class (IfcElement), never a type, an opening or another feature, nor a site, building, storey or space; a type changes its class with the elements it types');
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
        if (!COVERING_KINDS.includes(kind)) throw new Error(`predefined_type must be ${either(COVERING_KINDS)}: FLOORING and CEILING cover spaces, CLADDING covers walls, INSULATION and MEMBRANE cover slabs; or null for the type's`);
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
      const onSlab = SLAB_COVERINGS.includes(kind);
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
      const hosts = kind === 'CLADDING' ? 'CLADDING covers walls' : onSlab ? `${kind} covers slabs` : `${kind} covers spaces`;
      for (const id of ids) {
        const tool = kind ? madeBy(cs, id) : null;
        if (!tool) continue;
        const what = WALL_STEPS.includes(tool) ? 'wall' : tool === 'create_spaces' ? 'space' : tool === 'create_slab' ? 'slab' : tool === 'create_roof' ? 'roof' : null;
        if (!what || (what === 'wall' && kind === 'CLADDING') || (what === 'space' && (kind === 'FLOORING' || kind === 'CEILING')) || (what === 'slab' && onSlab)) continue;
        if (what === 'roof' && onSlab) throw new Error(`${id} is a roof; ${kind} covers its roof slabs (IfcSlab), named by their ids or GlobalIds`);
        throw new Error(`${id} is a ${what}; ${hosts}`);
      }
      return op;
    }
    /** The tools whose refs name no slab: an opening is cut in a slab (create_slab_opening), a roof's slabs by their ids. */
    const NOT_SLAB = [...WALL_STEPS, ...TYPE_STEPS, 'create_spaces', 'create_opening', 'create_slab_opening', 'create_coverings', 'create_footings', 'create_separation_line',
      'create_terrain', 'create_building', 'create_existing_building', 'create_property_line', 'copy_building'];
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
      if (given(a.outline)) {
        if (given(a.at) || given(a.width) || given(a.length)) throw new Error('give outline, or at with width and length, not both');
        if (!Array.isArray(a.outline)) throw new Error('outline must be at least three [x, y] points in metres in the storey\'s plane');
        op.outline = corners(a.outline.map((p) => point(p, 'outline')));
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
      if (tool && (TYPE_STEPS.includes(tool) || ['create_spaces', 'create_slab_opening', 'create_building', 'copy_building', 'create_property_line'].includes(tool))) throw new Error(`${id} is not a building element: a type is made from an element, not from a type, a space or an opening`);
      if (tool && (WALL_STEPS.includes(tool) || tool === 'create_slab')) throw new Error(`${id} keeps its own shape, which IFC derives from material layers: give it a layered type with define_type and edit_element's type`);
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
     * (cut_terrain) or 0.01 m² (the others).
     * @param {any} v @param {string} key @param {number} least the least area in square metres
     */
    function outlineOf(v, key, least) {
      if (!Array.isArray(v) || v.length < 3) throw new Error(`${key} must be at least three [x, y] points in metres in the project's plan`);
      if (v.length > MAX_OUTLINE) throw new Error(`an outline has at most ${MAX_OUTLINE} corners`);
      const pts = corners(v.map((p) => point(p, key)));
      if (new Set(pts.map((p) => p.join(','))).size < 3 || crossesItself(pts, true) || areaOf(pts) < least) throw new Error(`the ${key} crosses itself or encloses no area`);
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
      return op;
    }
    /**
     * The buildings this change set names already, in small letters: create_building's and copy_building's, and create_existing_building's
     * own (building true or null; false and a building named make none). @param {{ops: any[]}} cs
     */
    const buildingsOf = (cs) => cs.ops.filter((op) => op.tool === 'create_building' || op.tool === 'copy_building'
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
        if (tool && tool !== 'create_building' && tool !== 'copy_building') throw new Error(`${key} ${ref} is not a building; give the ref of a create_building or copy_building step, or a building's name, GlobalId or id`);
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
      return op;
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
     * create_property_line (catalogue 1.30.0): kind boundary or setback (null: boundary); outline, a closed line (outlineOf), or
     * points, an open one of two to max_outline [x, y] points, not crossing itself and at least min_wall_length long, one of them;
     * no two points in a row the same; name and land_id texts or null. Every field stays on the step, null when not given, as the
     * catalogue's examples.
     * @param {any} a
     */
    function propertyLineOp(a) {
      let kind = null;
      if (given(a.kind)) {
        kind = String(a.kind).trim().toLowerCase();
        if (kind !== 'boundary' && kind !== 'setback') throw new Error('kind must be boundary or setback');
      }
      if (given(a.outline) === given(a.points)) throw new Error('give outline (a closed boundary) or points (an open line), one of them');
      const op = { tool: 'create_property_line', outline: null, points: null, kind, name: text(a, 'name'), land_id: text(a, 'land_id') };
      const line = given(a.outline) ? a.outline : a.points;
      if (Array.isArray(line) && line.length > MAX_OUTLINE) throw new Error(`a line has at most ${MAX_OUTLINE} corners`);
      if (Array.isArray(line) && line.some((p, i) => i && Array.isArray(p) && Array.isArray(line[i - 1]) && p[0] === line[i - 1][0] && p[1] === line[i - 1][1])) throw new Error('two points in a row are the same');
      if (given(a.outline)) { op.outline = outlineOf(a.outline, 'outline', 0.01); return op; }
      if (!Array.isArray(a.points) || a.points.length < 2) throw new Error('points must be at least two [x, y] points');
      const pts = a.points.map((p) => point(p, 'points'));
      const length = pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
      if (crossesItself(pts, false) || length < LIMITS.min_wall_length) throw new Error(`the line crosses itself or is shorter than ${fmt(LIMITS.min_wall_length)} m`);
      op.points = pts;
      return op;
    }
    /**
     * copy_elements: ids and dx, dy, dz (null: 0); since catalogue 1.29.0 angle, degrees counter-clockwise, which turns the copies
     * about the vertical line through about before they move, about required with a turn (a whole turn turns nothing). angle and
     * about land on the step only when given, as the catalogue's examples.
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
      return op;
    }
    /** The operation for one call, checked, in the shape the wheel reads. */
    function build(cs, name, args) {
      const a = args || {};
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
          if (given(a.profile)) throw new Error('profile is for a column, beam or footing type; leave it null');
          if (!Array.isArray(a.layers) || !a.layers.length || a.layers.length > MAX_LAYERS) throw new Error(`layers must be a list of 1 to ${MAX_LAYERS} {material, thickness, category, role}, the thickness in metres`);
          const layers = a.layers.map((l, i) => {
            const which = `layer ${i + 1}`;
            if (!l || typeof l !== 'object' || !given(l.material) || !String(l.material).trim()) throw new Error(`${which} needs a material`);
            if (!finite(l.thickness) || l.thickness <= 0) throw new Error(`${which}: thickness must be a number greater than zero (metres)`);
            const category = given(l.category) ? String(l.category).trim().toLowerCase() : null;
            if (category && !MATERIAL_CATEGORIES.includes(category)) throw new Error(`${which}: category must be ${MATERIAL_CATEGORIES.join(', ')} or null`);
            const role = given(l.role) ? String(l.role).trim().toLowerCase().replace(/[\s-]+/g, '_') : null;
            if (role && !LAYER_ROLES.includes(role)) throw new Error(`${which}: role must be ${LAYER_ROLES.join(', ')} or null`);
            return { material: String(l.material).trim().slice(0, TEXT), thickness: l.thickness, category: category || null, role: role || null };
          });
          if (layersThickness(layers) > 5) throw new Error('the layers add up to more than 5 m');
          const predefined = given(a.predefined_type) ? String(a.predefined_type).trim().toUpperCase() || null : null;
          if (predefined && !/^[A-Z][A-Z0-9_]*$/.test(predefined)) throw new Error('predefined_type must be a PredefinedType such as SOLIDWALL, PARTITIONING, FLOOR or BASESLAB, or null');
          if (predefined === 'USERDEFINED') throw new Error('USERDEFINED needs the name of a kind of its own, which define_type does not take; choose a value from the class\'s list, or NOTDEFINED');
          if (kind === 'roof' && predefined && predefined !== 'ROOF') throw new Error('a roof type is an IfcSlabType ROOF; leave predefined_type null');
          noTwin(cs, kind, typeName);
          return { tool: name, kind, name: typeName, layers, predefined_type: predefined || null };
        }
        case 'create_element': {
          const cls = given(a.ifc_class) ? ELEMENT_CLASSES.find((c) => c.toLowerCase() === String(a.ifc_class).trim().toLowerCase()) : undefined;
          if (!cls) throw new Error(`ifc_class must be ${either(ELEMENT_CLASSES)}; walls, slabs, roofs, openings with their doors and windows, and spaces have tools of their own, and IfcBuildingElementProxy is never used`);
          const predefined = given(a.predefined_type) ? String(a.predefined_type).trim().toUpperCase() || null : null;
          if (predefined && !/^[A-Z][A-Z0-9_]*$/.test(predefined)) throw new Error('predefined_type must be a value of the class\'s list, such as COLUMN or STRIP_FOOTING (search_ifc_class gives them), or null');
          const objectType = text(a, 'object_type') ? text(a, 'object_type').trim() : null;
          if (predefined === 'USERDEFINED' && !objectType) throw new Error('USERDEFINED needs object_type, the name of its kind; or choose a value of the class\'s list (search_ifc_class)');
          const typed = elementType(cs, a, cls);
          const op = { tool: name, storey: text(a, 'storey'), ifc_class: cls, predefined_type: predefined, object_type: objectType || null, name: text(a, 'name'), at: null,
            z: number(a, 'z', { fallback: 0 }), rotation: number(a, 'rotation', { fallback: 0, unit: 'degrees' }), shape: null, stair: null, part_of: null, host: null };
          if (typed) op.type = typed.ref;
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
              if (whole && whole.stair && op.railing.inset >= whole.stair.width / 2) throw new Error(`railing.inset ${fmt(op.railing.inset)} m must be less than half the flight's width, ${fmt(whole.stair.width)} m`);
              Object.assign(op, { z: null, rotation: null });
            }
            return op;
          }
          op.shape = shapeOf(a.shape, typed);
          if (op.shape.profile !== 'polygon') op.at = point(a.at, 'at');
          if (given(a.part_of)) op.part_of = wholeRef(cs, a.part_of, 'part_of', ['create_element', 'create_roof']);
          if (given(a.host)) {
            if (cls !== 'IfcCovering') throw new Error('host is for IfcCovering: the element or space it covers; a part of a whole is part_of');
            op.host = wholeRef(cs, a.host, 'host', ['create_wall', 'create_slab', 'create_roof', 'create_element', 'create_spaces']);
          }
          return op;
        }
        case 'create_wall': {
          const start = point(a.start, 'start'); const end = point(a.end, 'end');
          if (Math.hypot(end[0] - start[0], end[1] - start[1]) < 0.01) throw new Error('start and end are the same point');
          const typed = typeOf(cs, a, 'wall', name);
          const op = { tool: name, storey: text(a, 'storey'), start, end, thickness: typed ? typedThickness(a, typed) : number(a, 'thickness', { fallback: 0.2, positive: true }), height: number(a, 'height', { fallback: 3, positive: true }), name: text(a, 'name') };
          if (typed) op.type = typed.ref;
          // base (catalogue 1.25.0): the wall's underside above or below its storey, as a basement wall on the slab's underside.
          const base = number(a, 'base');
          if (base !== null && Math.abs(base) > 20) throw new Error('base must be at most 20 m above or below the storey');
          if (base) op.base = base;
          if (a.partition === true) op.partition = true;  // PARTITIONING in the wheel when untyped; SOLIDWALL otherwise
          return common(a, op, true);
        }
        case 'create_slab': {
          const outline = given(a.outline) ? (Array.isArray(a.outline) ? corners(a.outline.map((p) => point(p, 'outline'))) : null) : null;
          if (given(a.outline) && (!outline || outline.length < 3)) throw new Error('outline must be at least three [x, y] points, or null for the grid\'s extent');
          const typed = typeOf(cs, a, 'slab', name);
          const op = { tool: name, storey: text(a, 'storey'), outline, thickness: typed ? typedThickness(a, typed) : number(a, 'thickness', { fallback: 0.25, positive: true }), name: text(a, 'name') };
          if (typed) op.type = typed.ref;
          common(a, op, true);
          if (given(a.slope)) op.slope = slopeOf(a.slope, outline);
          return op;
        }
        case 'create_roof': {
          const shape = given(a.shape) ? String(a.shape).toLowerCase() : '';
          if (!ROOF_SHAPES.includes(shape)) throw new Error('shape must be gable, hip, shed, flat, gambrel or mansard');
          const tiered = shape === 'gambrel' || shape === 'mansard';
          if (!tiered && (given(a.lower_pitch) || given(a.break))) throw new Error('lower_pitch and break are for a gambrel or mansard roof; leave them null');
          const outline = given(a.outline) ? (Array.isArray(a.outline) ? corners(a.outline.map((p) => point(p, 'outline'))) : null) : null;
          if (given(a.outline) && (!outline || outline.length < 3)) throw new Error('outline must be at least three [x, y] points, or null for the bounding box of the storey\'s walls');
          if (outline) { const b = bounds(outline); if (b[2] - b[0] < 0.1 || b[3] - b[1] < 0.1) throw new Error('outline must span at least 0.1 m along x and along y'); }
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
          return common(a, op, false);
        }
        case 'create_opening': {
          let fill = given(a.fill) ? String(a.fill).toLowerCase() || null : null;
          if (fill && fill !== 'door' && fill !== 'window') throw new Error('fill must be door, window or null');
          if (!given(a.wall_id)) throw new Error('wall_id is required');
          const typed = fillType(cs, a, fill);
          if (typed) fill = typed.fill;
          const op = { tool: name, wall_id: idOrRef(cs, a.wall_id, 'wall_id'), offset: number(a, 'offset', { fallback: 0 }), width: typed ? fillSize(a, typed, 'width') : number(a, 'width', { fallback: 0.9, positive: true }),
            height: typed ? fillSize(a, typed, 'height') : number(a, 'height', { fallback: 2.1, positive: true }), sill: number(a, 'sill', { fallback: 0 }), fill, name: text(a, 'name') };
          const recess = number(a, 'depth', { positive: true });
          if (recess !== null && (fill || typed)) throw new Error('a recess (depth) holds no door or window: leave fill and type null, or depth null for an opening through the wall');
          if (typed || recess !== null) {
            const side = given(a.side) ? String(a.side).trim().toLowerCase() : 'left';
            if (side !== 'left' && side !== 'right') throw new Error('side must be left or right, seen from the wall\'s start toward its end, or null for left');
            if (typed) op.type = typed.ref;
            op.side = side;
          }
          // A recess cut that deep from the side's face; the core refuses one as deep as the wall is thick.
          if (recess !== null) op.depth = recess;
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
              if (given(r.at) === given(r.index)) throw new Error(`${which} needs either at, an [x, y] point inside it in metres, or index, its index in get_topology`);
              if (!given(r.name)) throw new Error(`${which} needs a name`);
              if (given(r.index) && (!Number.isInteger(r.index) || r.index < 1)) throw new Error(`${which}: index must be a whole number from 1`);
              if (given(r.index) && indexes.has(r.index)) throw new Error(`${which}: index ${r.index} is listed twice`);
              if (given(r.index)) indexes.add(r.index);
              return roomExtras(r, { at: given(r.at) ? point(r.at, `${which}: at`) : null, index: given(r.index) ? r.index : null, name: String(r.name).slice(0, TEXT), long_name: text(r, 'long_name') });
            });
            // Said by position, not by the number itself: a message never quotes what the AI sent (prompt injection, SA-94).
            const twice = rooms.findIndex((r, i) => r.number && rooms.findIndex((o) => o.number === r.number) !== i);
            if (twice >= 0) throw new Error(`room ${twice + 1} has the number of room ${rooms.findIndex((o) => o.number === rooms[twice].number) + 1}; a room number is unique in the building`);
          }
          // Without a list the wheel names the rooms itself: the person's word for a room with {n} for its index.
          return { tool: name, storey, rooms, height: number(a, 'height', { positive: true }), default_name: rooms ? null : t('ai.change.spaces.name') };
        }
        case 'set_properties': {
          const pset = text(a, 'pset', { required: true });
          if (!Array.isArray(a.properties) || !a.properties.length) throw new Error('properties must be a list of {name, value}');
          if (/^(pset|qto)_$/i.test(pset.trim())) throw new Error(`${pset} is no set's name: give IFC's set, such as Pset_WallCommon, or a set of your own, such as SE-ACME-42_Acoustics`);
          const properties = {};
          for (const [k, p] of a.properties.entries()) {
            if (!p || !given(p.name) || !['string', 'number', 'boolean'].includes(typeof p.value)) throw new Error('every property needs a name and a string, number or boolean value');
            const unit = unitIn(p.value);
            if (unit) throw new Error(`property ${k + 1}: give the number only, without its unit (${unit[0].replace(',', '.')}): IFC gives the property its unit`);
            properties[String(p.name).slice(0, TEXT)] = typeof p.value === 'string' ? p.value.slice(0, LIMITS.property_value_length) : p.value;
          }
          return { tool: name, ids: idList(cs, a.ids), pset, properties };
        }
        case 'set_classification': {
          const system = text(a, 'system', { required: true });
          const className = text(a, 'name', { required: true });
          const op = { tool: name, ...targetsOf(cs, a), system, code: text(a, 'code'), name: className, uri: text(a, 'uri') };
          for (const key of ['edition', 'source', 'dictionary_uri']) { const v = text(a, key); if (v) op[key] = v; }  // the system's facts, when given
          const parents = parentsOf(a.parents, op.code, className);
          if (parents) op.parents = parents;  // the classes above it, when given (core 1.7.0)
          return op;
        }
        case 'set_reference_designation': {  // IEC 81346 in the Tag (catalogue 1.21.0); the core checks the form again
          const list = a.designations;
          if (!Array.isArray(list) || !list.length) throw new Error('designations must be a list of {id, designation}');
          if (list.length > MAX_IDS) throw new Error(`at most ${MAX_IDS} designations in one step`);
          const designations = list.map((d) => {
            if (!d || typeof d !== 'object') throw new Error('each designation is {id, designation}');
            const id = idOrRef(cs, d.id, 'designations');
            if (d.designation === null || d.designation === undefined || String(d.designation).trim() === '') return { id, designation: null };
            const designation = String(d.designation).replace(/\s+/g, '');
            if (designation.length > TEXT || !REFERENCE_DESIGNATION.test(designation)) throw new Error(`${designation.slice(0, 40)} is not a reference designation: aspects that begin with =, -, +, % or # (such as =A1-UAA001)`);
            return { id, designation };
          });
          return { tool: name, designations };
        }
        case 'remove_classification':  // the class of the code, else of the name, else every class of the system (core 1.6.0)
          return { tool: name, ...targetsOf(cs, a), system: text(a, 'system', { required: true }), code: text(a, 'code'), name: text(a, 'name') };
        case 'assign': {
          const storey = text(a, 'storey'); const material = text(a, 'material');
          if (!storey && !material) throw new Error('give a storey, a material or both');
          const op = { tool: name, ids: idList(cs, a.ids), storey, material };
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
          return op;
        }
        // Turn, mirror and copy (core 1.11.0, fas 4): in the storey's plane, in metres and degrees.
        case 'rotate_elements': {
          const op = { tool: name, ids: idList(cs, a.ids), angle: number(a, 'angle', { required: true, unit: 'degrees' }), about: point(a.about, 'about') };
          const rest = op.angle % 360;
          if (Math.abs(rest) < 1e-9 || Math.abs(Math.abs(rest) - 360) < 1e-9) throw new Error('nothing to turn: angle is a whole turn');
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
          return op;
        }
        case 'delete_elements': {
          if (a.confirm !== true) throw new Error('deleting needs confirm: true, and only when the person asked for it in this conversation');
          return { tool: name, ids: idList(cs, a.ids), confirm: true };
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
        case 'set_responsible_party': return partyOp(a);
        case 'set_document': {  // a reference to a document outside the model, such as the plan on the IfcSite (core 1.9.0)
          const cut = (key, n) => (given(a[key]) ? String(a[key]).trim().slice(0, n) || null : null);
          // The address is never cut: a cut address points somewhere else (as the server, SA-311).
          const location = given(a.location) ? String(a.location).trim() || null : null;
          if (location && location.length > LIMITS.location_length) throw new Error(`location is longer than ${LIMITS.location_length} characters`);
          const op = { tool: name, ids: idList(cs, a.ids), name: cut('name', LIMITS.document_text_length), identification: cut('identification', LIMITS.document_text_length),
            location, description: cut('description', LIMITS.document_text_length) };
          if (op.location && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\S+$/.test(op.location)) throw new Error('location must be an address (a URI such as https://...), or null');
          if (!op.name && !op.identification && !op.location) throw new Error('name, identification or location is required: say which document');
          if (a.remove !== undefined && a.remove !== null && typeof a.remove !== 'boolean') throw new Error('remove must be true, false or null');
          if (a.remove === true) op.remove = true;
          return op;
        }
        case 'set_group': {  // a zone of spaces or a system of elements (core 1.19.0); which class a system becomes, the core says
          const kind = given(a.kind) ? String(a.kind).trim().toLowerCase() : '';
          if (!GROUP_KINDS.includes(kind)) throw new Error(`kind must be ${GROUP_KINDS.join(' or ')}`);
          const groupName = given(a.name) ? String(a.name).trim().slice(0, TEXT) : '';
          if (!groupName) throw new Error('name is required: the zone\'s or system\'s name, such as Lgh 1101 or VS1');
          const predefined = given(a.predefined_type) ? String(a.predefined_type).trim().toUpperCase() : null;
          if (predefined !== null && !/^[A-Z]+$/.test(predefined)) throw new Error('predefined_type is a value of IFC\'s enumeration in capitals, such as HEATING or LOADBEARING, or null');
          if (predefined !== null && kind === 'zone') throw new Error('a zone takes no predefined_type; leave it null');
          if (predefined === 'USERDEFINED' || predefined === 'NOTDEFINED') throw new Error('predefined_type must name the system\'s type, such as HEATING or LOADBEARING; null for a system of no type');
          if (a.remove !== undefined && a.remove !== null && typeof a.remove !== 'boolean') throw new Error('remove must be true, false or null');
          const long = given(a.long_name) ? String(a.long_name).trim().slice(0, TEXT) || null : null;
          const op = { tool: name, kind, name: groupName, ids: idList(cs, a.ids), predefined_type: predefined, long_name: long };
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
          const op = { tool: name, name: approvalName, identifier: opt('identifier'), status: opt('status'), level: opt('level'), description: opt('description'), date, ids: idList(cs, a.ids) };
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
          if (Object.keys(op).length < 3) throw new Error('nothing to change: give operation or partitioning, lining_depth, lining_thickness or frame_depth');
          return op;
        }
        case 'purge_unused': {
          if (a.confirm !== true) throw new Error('purging needs confirm: true, and only when the person asked for it in this conversation');
          return { tool: name, confirm: true };
        }
        case 'remove_psets': return removePsetsOp(cs, a);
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
        case 'create_assembly': return assemblyOp(cs, a);
        case 'remove_assembly': return { tool: name, ids: idList(cs, a.ids) };
        case 'array_elements': return arrayOp(cs, a);
        case 'create_coverings': return coveringsOp(cs, a);
        case 'create_slab_opening': return slabOpeningOp(cs, a);
        case 'define_type_from_element': return typeFromElementOp(cs, a);
        case 'create_separation_line': return separationLineOp(a);
        case 'create_terrain': return terrainOp(a);
        case 'cut_terrain': return cutTerrainOp(cs, a);
        case 'create_building': return buildingOp(cs, a);
        case 'create_existing_building': return existingBuildingOp(cs, a);
        case 'create_property_line': return propertyLineOp(a);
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
            if (tool && (TYPE_STEPS.includes(tool) || tool === 'create_phase' || tool === 'create_drawing')) throw new Error(`${id} is made by ${tool}; a phase builds or takes down elements, never types, phases or drawings`);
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
    /** The steps whose refs have no common set with Status: spaces, drawings, phases, buildings and the lines of a plot. */
    const NOT_STATUSED = ['create_spaces', 'create_drawing', 'create_phase', 'create_building', 'copy_building', 'create_property_line'];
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
        if (tool && tool !== 'create_phase') throw new Error(`${key} ${id} is not a phase; give the ref of a create_phase step, or a phase's GlobalId, id or name`);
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
        if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).some((k) => !['element', 'text', 'position', 'extent'].includes(k))) throw new Error(`${key} must be {element, text, position: [x, y, z], extent: [width, height]}`);
        const text = given(x.text) ? String(x.text) : '';
        if (!text.trim() || text.length > TEXT) throw new Error(`${key}.text is required, at most ${TEXT} characters`);
        const extent = x.extent;
        if (!Array.isArray(extent) || extent.length !== 2 || extent.some((e) => !finite(e) || e <= 0 || e > most)) throw new Error(`${key}.extent must be [width, height] in metres, each more than 0 and at most ${fmt(most)}`);
        const out = { element: null, text, position: vector3(x.position, key + '.position'), extent: [extent[0], extent[1]] };
        if (given(x.element)) out.element = drawingElement(cs, x.element, key + '.element');
        else delete out.element;
        return out;
      });
    }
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
     * (labelsOf), sheet (drawingSheetOf). create_drawing needs the first five besides identification; update_drawing takes id and at
     * least one of the others. A field is on the step only when given, as the catalogue's examples; members and labels may be [] on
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
      if (given(a.sheet)) op.sheet = drawingSheetOf(a.sheet);
      if (update && Object.keys(op).length === 2) throw new Error('nothing to change: give at least one of name, identification, target_view, target_scale, camera, volume, storey, members, labels and sheet');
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
      const styled = op.curve || (op.hatching && op.hatching.length) || op.fill;
      if (a.remove === true) {
        if (op.curve || op.hatching || op.fill) throw new Error('remove takes the style off: leave curve, hatching and fill null');
        op.remove = true;
      } else if (!styled) throw new Error('give curve, hatching or fill, or remove true');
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
      else {
        const standard = psets.filter((n) => /^(Pset_|Qto_)/.test(n));
        if (standard.length) throw new Error(`${standard.join(', ')} ${standard.length === 1 ? 'is' : 'are'} buildingSMART's standard: name the objects to take ${standard.length === 1 ? 'it' : 'them'} off in ids, never the whole model at once`);
      }
      op.psets = psets;
      op.confirm = true;
      return op;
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
    /**
     * Run one write tool against a change set: the operation is checked and appended, never applied. Errors are answers, so the model
     * can mend the call.
     * @param {{datasetId: string, ops: any[], refs: number}} cs @param {string} name @param {any} args
     */
    function call(cs, name, args) {
      if (!cs) return err('no change set is open');
      if (name === 'manage_changeset') {
        const action = args && args.action ? String(args.action) : 'list';
        if (action === 'clear') { cs.ops = []; cs.refs = 0; return { ok: true, steps: 0 }; }
        if (action === 'remove_last') {
          const last = cs.ops.pop();
          if (last) cs.refs -= last.refs ? last.refs.length : last.ref ? 1 : 0;
          return { ok: true, removed: last ? describe(last) : null, steps: cs.ops.length };
        }
        if (action !== 'list') return err('action must be list, remove_last or clear');
        return { steps: cs.ops.map((op, i) => ({ step: i + 1, tool: op.tool, ref: op.ref || (op.refs && op.refs.length ? op.refs.join(', ') : null), description: describe(op) })) };
      }
      if (!has(name)) return err(`unknown tool ${name}`);
      if (cs.ops.length >= MAX_OPS) return err(`the change set holds ${MAX_OPS} steps already; ask the person to approve it first`);
      let op;
      try { op = build(cs, name, args); } catch (e) { return err(String((e && e.message) || e)); }
      // create_spaces gets a ref per listed room, and copy_elements, create_footings and create_coverings one per element given, in their
      // order, as the wheel numbers them; array_elements one per copy; the other creates one each.
      if (name === 'create_spaces') op.refs = (op.rooms || []).map(() => `new-${++cs.refs}`);
      else if (name === 'copy_elements' || name === 'create_footings' || name === 'create_coverings') op.refs = op.ids.map(() => `new-${++cs.refs}`);
      // array_elements one per copy: the first copies of all the elements given, then the second ones, and so on.
      else if (name === 'array_elements') op.refs = Array.from({ length: (op.count - 1) * op.ids.length }, () => `new-${++cs.refs}`);
      else if (CREATES.includes(name)) { cs.refs++; op.ref = `new-${cs.refs}`; }
      cs.ops.push(op);
      const out = { ok: true, step: cs.ops.length, description: describe(op) };
      if (op.ref) out.ref = op.ref;
      if (op.refs && op.refs.length) out.refs = op.refs;
      // Since catalogue 1.34.0 flat and shed roofs follow any outline, gable and hip roofs a convex one; the others cover its bounding box.
      if (op.tool === 'create_roof' && op.outline && !rectangular(op.outline) && !(op.shape === 'flat' || op.shape === 'shed' || ((op.shape === 'gable' || op.shape === 'hip') && convex(op.outline)))) {
        const b = bounds(op.outline);
        out.note = `a ${op.shape} roof follows ${op.shape === 'gable' || op.shape === 'hip' ? 'a convex outline' : 'only a rectangle along x and y'}, so this one covers the outline's bounding box: ${fmt(b[2] - b[0])} × ${fmt(b[3] - b[1])} m from (${fmt(b[0])}, ${fmt(b[1])}); make one roof for each rectangle of it`;
      }
      // The guidance's naming for a set of the project's own, in set_properties and in define_pset_template's template alike.
      const advice = op.tool === 'set_properties' ? ownSetAdvice(op)
        : op.tool === 'define_pset_template' ? ownSetAdvice({ pset: op.name, properties: Object.fromEntries(op.properties.map((p) => [p.name, null])) }) : null;
      if (advice) out.note = advice;
      return out;
    }
    const fmt = (v) => (typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : String(v === null || v === undefined ? '' : v));
    const idsText = (list) => (list || []).map(fmt).join(', ');
    /** A classification step's targets: its ids, its materials by name (catalogue 1.4.0) and its profiles by name (1.18.0). */
    const targetsText = (op) => [idsText(op.ids), op.materials && op.materials.length ? t('ai.change.classification.materials', { n: op.materials.length, names: op.materials.join(', ') }) : '',
      op.profiles && op.profiles.length ? t('ai.change.classification.profiles', { n: op.profiles.length, names: op.profiles.join(', ') }) : ''].filter(Boolean).join(', ');
    /** The thickness of a step, a dash when the wheel takes it from a type of the model. */
    const thick = (op) => (op.thickness === null || op.thickness === undefined ? '–' : fmt(op.thickness));
    /** ", type new-1" after a typed wall, slab or roof. */
    const typedText = (op) => (op.type !== undefined && op.type !== null ? t('ai.change.typed', { type: fmt(op.type) }) : '');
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
      for (const key of ['offset', 'width', 'height', 'sill', 'pitch', 'overhang', 'base']) if (op[key] !== undefined) parts.push(t('ai.change.edit.' + key, { value: fmt(op[key]) }));
      return parts.join(', ');
    }
    /** A profile in words: its section, then its kind and sizes (thicknesses and a tube's radius in millimetres). @param {any} s */
    const profileText = (s) => (s.section ? s.section + ', ' : '') + t('ai.change.shape.' + s.profile, { x: fmt(s.x), y: fmt(s.y), radius: fmt(s.profile === 'circle_hollow' ? s.radius * 1000 : s.radius),
      n: String((s.outline || []).length), wall: fmt(s.wall * 1000), flange: fmt(s.flange * 1000) });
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
      const where = s.end ? t('ai.change.stair.end', { x: fmt(s.end[0]), y: fmt(s.end[1]) }) : t('ai.change.stair.direction', { rotation: fmt(op.rotation) });
      return t(s.turn ? 'ai.change.stair.found.quarter' : 'ai.change.stair.found', { width: fmt(s.width), rise, risers, tread: s.tread_length !== null ? t('ai.change.stair.tread', { tread: fmt(s.tread_length) }) : '', where })
        + (s.turn ? t((s.angle === 180 ? 'ai.change.stair.back.' : 'ai.change.stair.turn.') + s.turn, { first: s.first !== null ? fmt(s.first) : '–' }) : '') + (s.landing ? t('ai.change.stair.landing', { landing: fmt(s.landing) }) : '');
    }
    function describe(op) {
      switch (op.tool) {
        case 'create_storeys_and_grid': return t('ai.change.create_storeys_and_grid', { storeys: (op.storeys || []).map((s) => `${s.name}${s.description ? ` – ${s.description}` : ''} (${fmt(s.elevation)} m)`).join(', ') || '–', grid: op.grid ? t('ai.change.grid', { x: fmt(op.grid.x_spacing), y: fmt(op.grid.y_spacing), nx: fmt(op.grid.x_count), ny: fmt(op.grid.y_count) }) : '' })
          + (given(op.building) ? t('ai.change.create_storeys_and_grid.building', { building: fmt(op.building) }) : '');
        case 'define_type': {
          const base = { ref: op.ref || '', kind: t('ai.change.type.' + op.kind), name: op.name, predefined: op.predefined_type ? ' ' + op.predefined_type : '' };
          if (!op.layers) {
            return t('ai.change.define_type.element', base) + (op.width ? t('ai.change.define_type.size', { operation: op.operation || op.partitioning, width: fmt(op.width), height: fmt(op.height) }) : '')
              + (op.member_width ? curtainText(op) : '')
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
          const body = c
            ? t('ai.change.curtain', { x1: fmt(c.start[0]), y1: fmt(c.start[1]), x2: fmt(c.end[0]), y2: fmt(c.end[1]), height: fmt(c.height), bays: fmt(grid[0]), rows: fmt(grid[1]) }) + (c.base ? t('ai.change.curtain.base', { base: fmt(c.base) }) : '')
            : op.railing && op.railing.path === null
            ? t('ai.change.railing.stair', { sides: t('ai.change.railing.sides.' + op.railing.sides), height: fmt(op.railing.height), inset: fmt(op.railing.inset) }) + (op.railing.panel ? t('ai.change.railing.panel', { panel: fmt(op.railing.panel * 1000) }) : '')
            : op.railing
            ? t('ai.change.railing', { n: String(op.railing.path.length), length: fmt(Math.round(op.railing.path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - op.railing.path[i][0], p[1] - op.railing.path[i][1]), 0) * 1000) / 1000),
              height: fmt(op.railing.height), spacing: fmt(op.railing.spacing) }) + (op.railing.panel ? t('ai.change.railing.panel', { panel: fmt(op.railing.panel * 1000) }) : '')
            : op.ramp
            ? t('ai.change.ramp', { length: fmt(op.ramp.length), rise: fmt(op.ramp.rise), width: fmt(op.ramp.width), slope: fmt(Math.round((op.ramp.length / op.ramp.rise) * 10) / 10), rotation: fmt(op.rotation) }) + (op.ramp.landing ? t('ai.change.stair.landing', { landing: fmt(op.ramp.landing) }) : '')
            : op.stair && (op.stair.risers === null || op.stair.riser_height === null || op.stair.tread_length === null)
            ? stairFoundText(op)
            : op.stair
            ? t(op.stair.turn ? 'ai.change.stair.quarter' : 'ai.change.stair', { risers: fmt(op.stair.risers), riser: fmt(op.stair.riser_height), tread: fmt(op.stair.tread_length), width: fmt(op.stair.width), rotation: fmt(op.rotation) })
              + (op.stair.turn ? t((op.stair.angle === 180 ? 'ai.change.stair.back.' : 'ai.change.stair.turn.') + op.stair.turn, { first: fmt(op.stair.first) }) : '') + (op.stair.landing ? t('ai.change.stair.landing', { landing: fmt(op.stair.landing) }) : '')
            : (s.profile === 'type' ? t('ai.change.shape.type') : profileText(s)) + (s.along === 'x' ? t('ai.change.shape.along', { depth, rotation: fmt(op.rotation) }) : t('ai.change.shape.up', { depth }));
          return t('ai.change.create_element', { ref: op.ref || '', cls: op.ifc_class, predefined: op.predefined_type ? ' ' + op.predefined_type : '', name: op.name ? ' ' + op.name : '',
            storey: op.storey || (op.part_of ? t('ai.change.storey.whole') : t('ai.change.storey.lowest')), at: op.at ? t('ai.change.at', { x: fmt(op.at[0]), y: fmt(op.at[1]) }) : '', body })
            + typedText(op) + (op.part_of ? t('ai.change.part_of', { whole: fmt(op.part_of) }) : '') + (op.host ? t('ai.change.host', { host: fmt(op.host) }) : '');
        }
        case 'create_wall': return t('ai.change.create_wall', { ref: op.ref || '', name: op.name || '', storey: op.storey || t('ai.change.storey.lowest'), x1: fmt(op.start[0]), y1: fmt(op.start[1]), x2: fmt(op.end[0]), y2: fmt(op.end[1]), thickness: thick(op), height: fmt(op.height) }) + typedText(op) + (op.partition ? t('ai.change.wall.partition') : '') + commonText(op);
        case 'create_slab': return t('ai.change.create_slab', { ref: op.ref || '', name: op.name || '', storey: op.storey || t('ai.change.storey.lowest'), thickness: thick(op), outline: op.outline ? t('ai.change.outline.points', { n: String(op.outline.length) }) : t('ai.change.outline.grid') }) + typedText(op) + commonText(op)
          + (op.slope ? t(op.slope.angle !== null ? 'ai.change.slab.slope.angle' : 'ai.change.slab.slope.rise', { angle: fmt(op.slope.angle), rise: fmt(op.slope.rise), direction: fmt(op.slope.direction) }) : '');
        case 'create_roof': {
          const b = op.outline ? bounds(op.outline) : null;
          return t('ai.change.create_roof', { ref: op.ref || '', name: op.name ? ' ' + op.name : '', storey: op.storey || t('ai.change.storey.top'), shape: t('ai.change.roof.' + op.shape), pitch: op.shape === 'flat' ? '' : ` ${fmt(op.pitch)}°` + (op.lower_pitch ? t('ai.change.roof.lower', { lower: fmt(op.lower_pitch), break: op.break ? fmt(op.break) : '–' }) : ''),
            extent: b ? t('ai.change.roof.size', { x: fmt(b[2] - b[0]), y: fmt(b[3] - b[1]) }) : t('ai.change.roof.walls'), overhang: op.overhang ? t('ai.change.roof.overhang', { overhang: fmt(op.overhang) }) : '' }) + typedText(op) + commonText(op)
            + (op.direction !== undefined && op.direction !== null ? t('ai.change.roof.direction.' + op.shape, { direction: fmt(op.direction) }) : '');
        }
        case 'create_dormer': return t('ai.change.create_dormer', { ref: op.ref || '', name: op.name ? ' ' + op.name : '', roof: fmt(op.roof_id), shape: t('ai.change.dormer.' + op.shape), side: op.side,
          width: fmt(op.width), height: fmt(op.height), pitch: fmt(op.pitch) }) + (op.window_width ? t('ai.change.dormer.window', { width: fmt(op.window_width) }) : '') + commonText(op);
        case 'create_opening': return t('ai.change.create_opening', { ref: op.ref || '', fill: t('ai.change.fill.' + (op.fill || 'none')), name: op.name || '', wall: fmt(op.wall_id), width: op.width === null ? '–' : fmt(op.width), height: op.height === null ? '–' : fmt(op.height), offset: fmt(op.offset) })
          + typedText(op) + (op.depth ? t('ai.change.recess.' + (op.side || 'left'), { depth: fmt(op.depth) }) : op.side === 'right' ? t('ai.change.side.right') : '');
        case 'create_spaces': {
          const roomName = (r) => (r.number ? `${r.number} ${r.name}` : r.name);
          const rooms = op.rooms ? op.rooms.map((r) => (r.at ? t('ai.change.spaces.at', { name: roomName(r), x: fmt(r.at[0]), y: fmt(r.at[1]) }) : t('ai.change.spaces.index', { name: roomName(r), index: fmt(r.index) }))).join(', ')
            : t('ai.change.spaces.all', { names: [1, 2].map((n) => t('ai.change.spaces.name', { n })).join(', ') });
          const refs = op.refs || [];
          return t('ai.change.create_spaces', { ref: refs.length > 1 ? `${refs[0]}–${refs[refs.length - 1]}` : refs[0] || '', storey: op.storey || t('ai.change.spaces.every'), rooms, height: op.height ? t('ai.change.spaces.height', { height: fmt(op.height) }) : '' });
        }
        case 'set_properties': return t('ai.change.set_properties', { pset: op.pset, ids: idsText(op.ids), props: Object.entries(op.properties || {}).map(([k, v]) => `${k} = ${fmt(v)}`).join(', ') });
        case 'set_classification': {
          const cls = [op.code, op.name].filter(Boolean).join(' ');
          const path = (op.parents || []).map((p) => p.code || p.name).join(' › ');
          return t('ai.change.set_classification', { ids: targetsText(op), system: [op.system, op.edition].filter(Boolean).join(' '), cls: path ? `${cls} (${t('ai.change.set_classification.under', { path })})` : cls });
        }
        case 'set_reference_designation': return t('ai.change.set_reference_designation', { items: (op.designations || []).map((d) => `${fmt(d.id)} ${d.designation === null ? t('ai.change.set_reference_designation.none') : d.designation}`).join(', ') });
        case 'remove_classification': return t('ai.change.remove_classification', { ids: targetsText(op), system: op.system, cls: op.code || op.name ? [op.code, op.code ? null : op.name].filter(Boolean).join(' ') : t('ai.change.remove_classification.all') });
        case 'assign': return t('ai.change.assign', { ids: idsText(op.ids), storey: op.storey ? t('ai.change.assign.storey', { storey: op.storey }) : '', material: op.material ? t('ai.change.assign.material', { material: op.category ? `${op.material} (${op.category})` : op.material }) : '' });
        case 'set_material': {
          const r = op.resource;
          const facts = [op.category ? t('ai.change.set_material.category', { category: op.category }) : null,
            op.density !== null && op.density !== undefined ? t('ai.change.set_material.density', { density: fmt(op.density) }) : null,
            r ? t('ai.change.set_material.resource', { resource: [r.code, r.name].filter(Boolean).join(' '), library: [r.library, r.version].filter(Boolean).join(' ') }) : null,
            op.rename ? t('ai.change.set_material.rename', { name: op.rename }) : null,
            op.description !== undefined ? (op.description ? t('ai.change.set_material.description', { description: op.description }) : t('ai.change.set_material.nodescription')) : null];
          return t('ai.change.set_material', { material: op.material, facts: facts.filter(Boolean).join(', ') });
        }
        case 'edit_element': return t('ai.change.edit_element', { id: fmt(op.id), changes: editText(op) });
        case 'transform_elements': return t('ai.change.transform_elements', { ids: idsText(op.ids), dx: fmt(op.dx), dy: fmt(op.dy), dz: fmt(op.dz) });
        case 'delete_elements': return t('ai.change.delete_elements', { ids: idsText(op.ids) });
        case 'set_site': {
          const deg = (v) => String(Math.round(v * 1e6) / 1e6);
          const crs = op.crs ? t('ai.change.set_site.crs', { crs: op.vertical_datum ? `${op.crs} + ${op.vertical_datum}` : op.crs, eastings: fmt(op.eastings), northings: fmt(op.northings) }) + (op.rotation ? t('ai.change.set_site.rotation', { rotation: fmt(op.rotation) }) : '') : '';
          return t('ai.change.set_site', { name: op.site_name ? ' ' + op.site_name : '', lat: deg(op.latitude), lon: deg(op.longitude), elevation: op.elevation === null ? '' : t('ai.change.set_site.elevation', { elevation: fmt(op.elevation) }), crs });
        }
        // The contact person is said, never named: the line goes to the log.
        case 'set_responsible_party': return t('ai.change.set_responsible_party', { organization: op.organization, role: op.role ? ` (${partyRole(op)})` : '' })
          + (op.designation ? t('ai.change.party.designation', { designation: op.designation }) : '') + (op.contact_role ? t('ai.change.party.contact', { contact: op.contact_role }) : '')
          + (op.contact_person ? t('ai.change.party.person') : op.contact_person === '' ? t('ai.change.party.noperson') : '');
        case 'set_document': return t(op.remove ? 'ai.change.set_document.remove' : 'ai.change.set_document', { ids: idsText(op.ids), doc: op.identification || op.name || op.location });
        case 'set_group': return op.remove ? t(`ai.change.set_group.${op.kind}.remove`, { ids: idsText(op.ids), name: op.name })
          : t(`ai.change.set_group.${op.kind}`, { ids: idsText(op.ids), name: op.name }) + (op.predefined_type ? ` (${op.predefined_type})` : '') + (op.long_name ? `, ${op.long_name}` : '');
        case 'set_approval': return op.remove ? t('ai.change.set_approval.remove', { ids: idsText(op.ids), name: op.name })
          : t('ai.change.set_approval', { ids: idsText(op.ids), name: op.name }) + [op.status, op.level, op.date].filter(Boolean).map((x) => `, ${x}`).join('');
        case 'append_type': return t('ai.change.append_type', { type: op.type, library: libraryName(op.library) });
        case 'update_type': return t('ai.change.update_type', { id: fmt(op.id), library: libraryName(op.library) });
        case 'change_type': return t('ai.change.change_type', { ids: idsText(op.ids), type: fmt(op.type) });
        case 'purge_unused': return t('ai.change.purge_unused');
        case 'remove_psets': return t(op.ids ? 'ai.change.remove_psets' : 'ai.change.remove_psets.all', { psets: op.psets.join(', '), ids: op.ids ? idsText(op.ids) : '' });
        case 'tidy_owner_history': return t(op.anonymise ? 'ai.change.tidy_owner_history.anonymise' : 'ai.change.tidy_owner_history');
        case 'tidy_relations': return t('ai.change.tidy_relations');
        case 'rotate_elements': return t('ai.change.rotate_elements', { ids: idsText(op.ids), angle: fmt(op.angle), x: fmt(op.about[0]), y: fmt(op.about[1]) });
        case 'mirror_elements': return t('ai.change.mirror_elements', { ids: idsText(op.ids), x1: fmt(op.start[0]), y1: fmt(op.start[1]), x2: fmt(op.end[0]), y2: fmt(op.end[1]) });
        case 'copy_elements': {
          const rest = finite(op.angle) ? Math.abs(op.angle % 360) : 0;
          const turned = rest >= 1e-9 && Math.abs(rest - 360) >= 1e-9 && op.about;
          return t('ai.change.copy_elements', { ids: idsText(op.ids), dx: fmt(op.dx), dy: fmt(op.dy), dz: fmt(op.dz) })
            + (turned ? t('ai.change.copy_elements.turned', { angle: fmt(op.angle), x: fmt(op.about[0]), y: fmt(op.about[1]) }) : '');
        }
        case 'split_wall': return t('ai.change.split_wall', { ref: op.ref || '', id: fmt(op.id), at: fmt(op.at) });
        case 'merge_walls': return t('ai.change.merge_walls', { a: fmt(op.ids[0]), b: fmt(op.ids[1]) });
        case 'align_walls': return t('ai.change.align_walls.' + op.side, { ids: idsText(op.ids), to: fmt(op.to) });
        case 'extend_walls': return t('ai.change.extend_walls', { ids: idsText(op.ids), to: fmt(op.to) });
        case 'create_footings': {
          const size = op.width !== null && op.depth !== null ? t('ai.change.create_footings.size', { width: fmt(op.width), depth: fmt(op.depth) }) : '';
          return t(op.type ? 'ai.change.create_footings.typed' : 'ai.change.create_footings', { refs: (op.refs || []).join(', '), ids: idsText(op.ids), type: op.type || '', size, width: fmt(op.width), depth: fmt(op.depth), name: op.name ? ' ' + op.name : '' });
        }
        case 'lift_type': return t('ai.change.lift_type', { type: op.type, library: libraryName(op.library) });
        case 'edit_fill_type': {
          const parts = [];
          if (op.operation || op.partitioning) parts.push(op.operation || op.partitioning);
          for (const key of ['lining_depth', 'lining_thickness', 'frame_depth', 'width', 'height']) if (op[key] !== undefined) parts.push(t(`ai.change.edit_fill_type.${key}`, { value: fmt(op[key]) }));
          return t('ai.change.edit_fill_type', { type: fmt(op.type), changes: parts.join(', ') });
        }
        case 'change_class': return t('ai.change.change_class', { ids: idsText(op.ids), cls: op.ifc_class + (op.predefined_type ? ' ' + op.predefined_type : '') + (op.object_type ? ` (${op.object_type})` : '') })
          + (op.detach ? t('ai.change.change_class.detach') : '');
        case 'define_pset_template': return t('ai.change.define_pset_template', { name: op.name, applies: (op.applicable_entity || ['IfcObject']).join(', '),
          props: (op.properties || []).map((p) => `${p.name} (${[p.measure || 'IfcLabel', (p.values || []).join('/')].filter(Boolean).join(': ')})`).join(', ') });
        case 'set_attributes': return t('ai.change.set_attributes', { n: (op.items || []).length, items: (op.items || []).map((item) => `${fmt(item.id)} ` + Object.entries(ATTRIBUTES)
          .filter(([key]) => typeof item[key] === 'string').map(([key, attr]) => (item[key] ? `${attr} = ${item[key]}` : t('ai.change.set_attributes.cleared', { attr }))).join(', ')).join('; ') });
        case 'create_assembly': return t('ai.change.create_assembly', { ref: op.ref || '', name: op.name ? ' ' + op.name : '', ids: idsText(op.ids),
          cls: [op.predefined_type, op.object_type ? `(${op.object_type})` : null].filter(Boolean).join(' ') || 'NOTDEFINED' }) + (op.type_name ? t('ai.change.create_assembly.type', { type: op.type_name }) : '');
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
          const shape = op.outline ? t('ai.change.create_slab_opening.outline', { n: String(op.outline.length) })
            : t('ai.change.create_slab_opening.rectangle', { width: fmt(op.width), length: fmt(op.length), x: fmt(op.at[0]), y: fmt(op.at[1]) });
          const args = { ref: op.ref || '', name: op.name ? ' ' + op.name : '', slab: fmt(op.slab_id), shape };
          return op.depth !== null && op.depth !== undefined
            ? t('ai.change.create_slab_opening.recess.' + (op.side === 'bottom' ? 'bottom' : 'top'), Object.assign(args, { depth: fmt(op.depth) }))
            : t('ai.change.create_slab_opening', args);
        }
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
          + (op.within ? t('ai.change.cut_terrain.within', { corners: String(op.within.length) }) : '')
          + (op.keep && op.keep.length ? t('ai.change.cut_terrain.keep', { n: op.keep.length }) : '');
        case 'create_building': return t('ai.change.create_building', { ref: op.ref || '', name: op.name + (op.long_name ? ` (${op.long_name})` : ''), x: fmt(op.at ? op.at[0] : 0), y: fmt(op.at ? op.at[1] : 0), elevation: fmt(op.elevation || 0) })
          + (op.rotation ? t('ai.change.create_building.rotation', { angle: fmt(op.rotation) }) : '');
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
          const shape = op.outline ? t('ai.change.create_property_line.outline', { corners: String(op.outline.length) }) : t('ai.change.create_property_line.points', { points: String((op.points || []).length) });
          return t('ai.change.create_property_line.' + (op.kind === 'setback' ? 'setback' : 'boundary'), { ref: op.ref || '', name: op.name ? ' ' + op.name : '', shape })
            + (op.land_id ? t('ai.change.create_property_line.land', { land: op.land_id }) : '');
        }
        case 'create_drawing':
        case 'update_drawing': {
          const facts = [op.target_view ? t('ai.change.drawing.view.' + op.target_view.toLowerCase()) : null, op.target_scale ? t('ai.change.drawing.scale', { scale: fmt(op.target_scale) }) : null,
            op.camera ? t('ai.change.drawing.camera') : null, op.storey ? t('ai.change.drawing.storey', { storey: op.storey }) : null,
            op.labels ? t(op.labels.length ? 'ai.change.drawing.labels' : 'ai.change.drawing.labels.none', { n: op.labels.length }) : null,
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
            op.hatching && op.hatching.length ? t('ai.change.set_material_style.hatching', { n: op.hatching.length }) : null, op.fill ? t('ai.change.set_material_style.fill', { fill: op.fill }) : null].filter(Boolean).join(', ');
          return t('ai.change.set_material_style', { material: op.material, where, facts });
        }
        default: return String(op.tool);
      }
    }
    /** What a change set holds, in numbers. @param {{ops: any[]}} cs */
    const summary = (cs) => ({ steps: cs.ops.length, creates: cs.ops.filter((op) => CREATES.includes(op.tool) || op.tool === 'create_storeys_and_grid').length, deletes: cs.ops.filter((op) => DELETES.includes(op.tool)).length });
    /** The steps that take something away, which the person confirms again before approval (effect delete, and purge_unused). */
    const DELETES = ['delete_elements', 'purge_unused', 'remove_psets', 'remove_drawing', 'remove_phase'];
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
        if (Array.isArray(o.ids)) o.ids = o.ids.map(swap);
        if (o.wall_id !== undefined && o.wall_id !== null) o.wall_id = swap(o.wall_id);
        if (o.roof_id !== undefined && o.roof_id !== null) o.roof_id = swap(o.roof_id);  // create_dormer's roof
        if (o.slab_id !== undefined && o.slab_id !== null) o.slab_id = swap(o.slab_id);  // create_slab_opening's slab
        if (o.id !== undefined && o.id !== null) o.id = swap(o.id);  // edit_element's element
        if (o.type !== undefined && o.type !== null) o.type = swap(o.type);
        if (Array.isArray(o.designations)) o.designations = o.designations.map((d) => Object.assign({}, d, { id: swap(d.id) }));  // set_reference_designation's
        if (Array.isArray(o.items)) o.items = o.items.map((d) => Object.assign({}, d, { id: swap(d.id) }));  // set_attributes's
        // A drawing's members and its labels' elements (catalogue 1.33.0).
        if (Array.isArray(o.members)) o.members = o.members.map(swap);
        if (Array.isArray(o.labels)) o.labels = o.labels.map((d) => (d.element !== undefined && d.element !== null ? Object.assign({}, d, { element: swap(d.element) }) : d));
        // assembly: array_elements's; to: align_walls's and extend_walls's; building: create_storeys_and_grid's (swap leaves a name, and
        // create_existing_building's true or false, as they are); phase: assign_phase's, sequence_after: create_phase's (catalogue 1.35.0).
        for (const key of ['part_of', 'host', 'assembly', 'to', 'building', 'phase', 'sequence_after']) if (o[key] !== undefined && o[key] !== null) o[key] = swap(o[key]);
        return o;
      });
    }
    const toWheel = (cs) => cs.ops.map((op) => { const o = Object.assign({}, op); delete o.ref; delete o.refs; return o; });

    return { withGuids, TOOLS, CREATES, DELETES, MAX_OPS, MATERIAL_CATEGORIES, LAYER_ROLES, STATUSES, ROLES, EDITS, TYPE_KINDS, ELEMENT_CLASSES, DOOR_OPERATIONS, WINDOW_PARTITIONS, CURTAIN_SIZES, NOT_ELEMENTS, has, create, call, rebase, describe, summary, toWheel, unitIn, partyOp, partyRole };
  });
})();
