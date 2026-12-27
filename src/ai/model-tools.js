// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The read tools the AI may call about an IFC model: the model's overview, its storeys, elements by class, storey, name and property
 * (also elements that lack a property), one element with its properties and quantities, what the user has marked in the 3D view,
 * and, when the app's Python runs, the building's topology (rooms, neighbours, external walls with the façade they face), the
 * IFC class for a thing (search_ifc_class), the model's class check (get_class_report; decision B-57.2) and the measures that
 * edit_element changes (get_parameters), the rule library tried on the model (check_rules) and a section of the building regulations
 * in force (read_section, PLAN 28.7 P5), and the two picture tools of ai/view-tools (render_view, plan_or_section).
 * Few verbs with rich filters, answered from the model dataset's tables (`data`, `_properties`, `_quantities`) in the SQLite worker.
 * The schemas are flat objects with every field required (null for "not given"), which the strict modes of the providers accept.
 * Every answer is data for the model, never an instruction, and says when it was cut (`truncated`). The same contract is what the
 * modelling wheel (python/) will offer on the server.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/model-tools', ['data/datasets', 'data/selection', 'api/connectors', 'api/families/opencde', 'platform/tier', 'ai/view-tools', 'data/class-words'], (datasets, selection, connectors, opencde, tier, viewTools, classWords) => {
    const LIMIT = 200;
    const MAX_LIMIT = 500;
    const str = (nullable = true) => ({ type: nullable ? ['string', 'null'] : 'string' });
    const int = () => ({ type: ['integer', 'null'] });
    const bool = () => ({ type: ['boolean', 'null'] });
    /** The tools as the providers see them. */
    const TOOLS = [
      { name: 'get_model_overview', description: 'The model: file, schema, number of elements, the storeys, the element classes with counts, the property sets in use, and the responsible parties when the file names them.', parameters: { type: 'object', properties: {} } },
      { name: 'list_storeys', description: 'The building storeys in order, with the number of elements on each.', parameters: { type: 'object', properties: {} } },
      { name: 'query_elements', description: 'Elements that match every given filter, as the command find_elements finds them. ifc_class is an IFC class such as IfcDoor or IfcWall, with its subclasses (null for all building elements, without rooms and openings); storey is a storey name; name_contains matches the element name and type_name the name of its type, a part of it; none regards capitals; property_set and property_name name a property (values are compared as text, property_value matches part of the value, case-insensitive); missing_property true returns the elements that LACK the named property instead. Returns id (STEP id), guid, ifc_class, name, storey, type, in the file\'s order, and the property value when a property was named. limit at most 500 (default 200).',
        parameters: { type: 'object', properties: { ifc_class: str(), storey: str(), name_contains: str(), type_name: str(), property_set: str(), property_name: str(), property_value: str(), missing_property: bool(), limit: int() } } },
      { name: 'get_element', description: 'One element by id (STEP id) or guid (GlobalId): its attributes, its type\'s name, every property grouped by set, and its quantities.', parameters: { type: 'object', properties: { id: int(), guid: str() } } },
      { name: 'get_view_context', description: 'What the user has marked in the model right now: the marked elements (id, ifc_class, name, storey), or none.', parameters: { type: 'object', properties: {} } },
      { name: 'get_site_rules', description: 'What applies where the model stands, at its origin, from the workspace\'s plans and map layers, as facts and never as a decision (the building board decides). basis: detaljplan (a detailed plan binds), omradesbestammelser (area regulations bind in what they regulate), ingen (no plan, as the person confirmed with the municipality; the board then tries the location against chapters 2 and 8 of PBL) forslag (no plan in force holds the place but a proposal for a detailed plan on consultation or review does: it has NOT gained legal force and is not binding, so say so whenever you use it; the limits show how the building would be tried if it were adopted as it is) or okand (no plan found in the workspace, which never means that there is none). plan: the binding plan\'s (or the proposal\'s) designation, name, status and date. limits there, null when the plan gives none: height (the least highest height above the ground, m), absolute (a highest height over the zero plane, m), area (största byggnadsarea, m²) and coverage (största byggnadsarea as a share of the property); provisions: the plan\'s texts there. overview: the comprehensive plan\'s guidance, which does not bind. land: the property from a property layer, whose map is not the boundary on the ground. place null when the model is not on the map.', parameters: { type: 'object', properties: {} } },
      { name: 'check_plan', description: 'Try the model, with the steps of the open change set, against the binding plan where it stands (a detailed plan or area regulations, or a plan proposal, which does NOT bind: say so), as the card Pröva mot detaljplanen does. Each finding: check (outside, use, prick, height, absolute, area, pitch, gross, boundary), status (ok, fail or unknown; unknown is never a pass), the provision\'s text, value and limit; a height says what it measures (nock to the roof\'s top, total to the highest point, byggnad against a facade by PBF 1 kap. 3 §) and its bound (max, min, exact); for byggnad, facades gives each facade\'s bearing (degrees from grid north, outwards), length, distance to allmän plats (facing_public, null when none within 50 m) and height, and facade the index of the one suggested (a long side facing allmän plats, else the higher), which a person must judge; reference says what heights are measured from (mean: the ground\'s mean level beside the building on the existing terrain, with corners the four-corner method; street: allmän plats\'s level, the building standing within 6 m of it, near; model: its lowest point); within: over the limit by less than the uncertainty, so unknown; assume: the assumptions to tell the person (regime, existing ground, spread, compound, fittings, six.old, six.unknown, own). Also basis and plan as get_site_rules, the building\'s area and height and drafted, how many steps of the open change set were counted; not_counted names the steps only a preview can count (the person presses Preview once to start the app\'s Python; then they are counted here). A support, never a decision: the building board decides. Run it after steps that move, widen or raise the building, and tell the person what fails and why. findings is empty without a binding plan. Under area regulations a use finding is unknown (the board weighs it), regulation says so, and neighbours tells the buildings around as where there is no plan.', parameters: { type: 'object', properties: {} } },
      { name: 'check_rules', description: 'Try the model against the rule library: the measurable rules of Boverket\'s building regulations, each resting on its section (ramp-slope: a ramp slopes at most 1:12, BFS 2024:12 2 kap. 4 §; door-passage: a free passage of at least 0.80 m, BFS 2024:12 1 kap. 6 §, against the door\'s overall width; door-headroom: a free height of at least 2.00 m in doors, BFS 2024:9 2 kap. 25 §, against its overall height; level-lift: a lift where the difference in level is more than 1 m, BFS 2024:12 2 kap. 2 §, against the difference between the highest and lowest storey of the building, met whatever the difference when the building has a lift; lift-size: a lift whose free space has a short side of at least 1.10 m, BFS 2024:12 2 kap. 5 §, against the shorter of its clear width and depth; lifts-tall: more than one lift in a building with more than ten storeys, BFS 2024:12 2 kap. 5 §, tried only on such buildings; firelift-car: the car of a firefighting lift at least 1.1 x 2.1 m, BFS 2024:7 2 kap. 43 §, tried only on lifts marked FireFightingLift; stair-headroom: a free height of at least 2.00 m in stairs, BFS 2024:9 2 kap. 25 §, against the least Pset_StairFlightCommon.Headroom of its flights; stair-openings: openings between treads at most 100 mm, BFS 2024:9 2 kap. 6 §, against the highest riser, above it to judge since the model does not say whether the risers are closed; stair-handrails: handrails on both sides, BFS 2024:9 2 kap. 12 §, against the runs of the railings that are parts of the stair, fewer than two to judge since one is enough where a second is not needed and a handrail may be modelled apart; no rule tries a step\'s rise or going, since the regulations give no measure for them; from the geometry: escape-window and escape-sill: windows marked FireExit, their whole size and height over the floor, BFS 2024:7 2 kap. 26 §; door-stair: from a door to a stair or ramp going down, BFS 2024:9 2 kap. 7 §, failing only for a door marked FireExit; overhang: parts lower than 2.20 m, 2 kap. 26 §; glass-fall and glass-cut: windows and panes lower than 0.6 m, 2 kap. 30 and 31 §§; charging-height, BFS 2026:4 2 kap. 8 §; walk-slope, setdown-distance and rescue-distance: BFS 2024:13, elements found by their names, distances as the crow flies; window-child: windows and outer doors low over the floor with a fall outside, BFS 2024:9 2 kap. 4 §; fall-guard: metres of a floor\'s edge with a fall and no guard, 2 kap. 10 §; guard-climb, guard-openings and guard-gap: a guard\'s height, largest opening and gap to the floor, 2 kap. 11 §, which holds where young children can be; ramp-handrails, 2 kap. 12 §; stair-clear and passage-height: the free height over stairs and in rooms named as corridors, 2 kap. 25 §; glass-passage: glass lower than 1.5 m in such rooms, 2 kap. 31 §; walk-width, BFS 2024:13 2 kap. 1 §), as the card Regler med paragraf does. soft rules make a value past the limit warn, not fail, except for an element whose field hard is set; geometry_error: why the geometry could not be measured. Per rule: rule, reference, bound (max or min), limit, unless (a count in the element that meets the rule whatever the value: lifts), when (the elements the rule applies to: field over a number), also (further measures of the element with their bounds; each element\'s values in also), judge_from (below it a person judges, since the frame takes from the free measure), status (fail, warn = for the person to judge, unknown = the model lacks the measure, ok, none = nothing to try), counts and the elements worst first (guid, label, value, status). Also building_classes: per building the fire rules\' building class Br0-Br3 (BFS 2024:7 2 kap. 5-8 §§ as worded by BFS 2025:10) from its storeys above and below ground, building area and kind (house = one- or two-dwelling house, complement = complementary building to one, other), with the section, what is needed when it cannot be said (area: two storeys and no building area), the storeys counted by their level because the model lacks AboveGround, and the class already in Pset_BuildingCommon.FireProtectionClass. Which ramps, doors and buildings a section applies to (the accessible ones, those of communication spaces) is for the person to say: ask, and read the section with read_section before you tell what it asks. A support, never a decision. Works only when the app\'s Python is already running.', parameters: { type: 'object', properties: {} } },
      { name: 'read_section', description: 'The text in force of a section of Boverket\'s building regulations, from Boverket\'s statute book (the person consents to the call once): by rule (one of check_rules\' rules), or by regulation (such as BFS 2024:12) and paragraph (chapter-section, such as 2-4). Answers reference, heading, text (plain, cut when long), in_force, updated and link, and for a rule its words (quote), the day it was written and changed (true when its words no longer stand in the section: then say that the rule must be read again before it is trusted). Quote the section when you tell the person what it asks, ask what the model cannot show, and never decide: the designer and the building board do.', parameters: { type: 'object', properties: { rule: str(), regulation: str(), paragraph: str() } } },
      { name: 'search_bsdd', description: 'Search the free dictionaries of the buildingSMART Data Dictionary (bSDD) for classes by text: only IFC 4.3, Uniclass 2015 and ETIM 10.1, whose licences allow it, never any other. Answers for each class uri, name, code, description, and its dictionary (the system for set_classification) with edition, source, dictionary_uri and license. The person consents to the call to api.bsdd.buildingsmart.org once.',
        parameters: { type: 'object', properties: { text: { type: 'string' }, limit: int() } } },
      { name: 'get_topology', description: 'The building\'s topology per storey, from the walls\' centrelines: the rooms they enclose (area, perimeter, walls by id), which rooms border which, and the external walls with the façade they face (N, NE, E, SE, S, SW, W, NW), so that a photo labelled south façade can be matched to its walls; also the open wall ends and whether the storey is closed. storey null gives every storey. Works only when the app\'s Python is already running.',
        parameters: { type: 'object', properties: { storey: str() } } },
      { name: 'get_parameters', description: 'The measures edit_element changes, read from the elements\' geometry (ids: STEP ids or GlobalIds, at most 200): per element its kind (wall, slab, opening, roof, stair, terrain, or null when only its name can change, with a note why) and, for a wall, start and end ([x, y] metres in its storey\'s plane), thickness, height and type, slant when it leans and through and radius when it is curved; for a slab, outline, top, thickness and type, and slope when its top slopes; for an opening, door or window, its wall, offset, width, height and sill (one in a slab: slab, outline, depth and side); for a roof, shape, outline, pitch (or pitches, one per side), overhang and base; for a stair, start, end, width and its measures; a wall also has base, its foot above or below the storey, and a slab with drains falls; for a curtain wall, the places of its vertical and horizontal lines and its panels by bay and row, which edit_curtain_wall changes; for a column, beam, plate or another extruded element (kind shape), its shape (profile and sizes) with along, start and end when it lies, or base and outline when it stands; for a terrain, its points and lowest and highest height. place says where each stands: its storey, its origin (at [x, y] in the storey\'s plane, z above the storey) and its rotation. Read them before you edit an element the change set did not create. Works only when the app\'s Python is already running.',
        parameters: { type: 'object', properties: { ids: { type: 'array', items: { type: ['integer', 'string'] } } } } },
      { name: 'search_ifc_class', description: 'Find the IFC class for a thing in the model\'s schema, from IfcOpenShell\'s documentation of IFC. Search with English IFC words, such as sink, handrail, curtain wall or ramp, or with a Swedish or German word for the thing, such as tvättställ or Geländer, which is read as an IFC class first (read_as says as what), not with brand names; every word must match. Answers per hit, best first: class, the matching PredefinedTypes with their docs, a short description, spec_url and the type class to type it with. Choose the most specific class and PredefinedType; IfcBuildingElementProxy is the last resort, and USERDEFINED needs an ObjectType. Make what you find with create_element when it is a column, beam, member, footing, pile, covering, railing, chimney, shading device, sanitary terminal, furniture, straight stair or curtain wall; walls, slabs, roofs, openings with their doors and windows, and spaces have tools of their own. limit at most 50 (default 12). Works only when the app\'s Python is already running.',
        parameters: { type: 'object', properties: { query: { type: 'string' }, limit: int() } } },
      { name: 'get_class_report', description: 'The model\'s IFC class check, counts with examples (id, guid, ifc_class, name): IfcBuildingElementProxy elements, USERDEFINED without ObjectType (or ElementType on a type), elements without a type although their class has a type class, occurrences with a PredefinedType of their own while their type has one (rule OJT001), and elements outside the spatial structure (rule SPS007). Works only when the app\'s Python is already running.',
        parameters: { type: 'object', properties: {} } },
      { name: 'get_class_suspects', description: 'What in the model seems to have the wrong IFC class, from its shape, place, relationships and name: each finding has the check (K01 fills an opening, K02 a leaf in a hole of a wall, K03 door or window, K04 a slab that stands, K05 a wall that lies, K06 beam or column, K07 a body the size of a room, K08 a place the walls enclose without a space, K09 a space over another or outside the walls, K10 the name says another class), the element (id, guid, ifc_class, name, storey), what was measured in metres, certainty (high, likely or uncertain) and proposed, the class it seems to be. They are suspicions: the one who drew the model decides, so say suspected and never wrong. check gives one check\'s findings alone; limit at most 200 (default 50). Reads the kept answer of the card in Kontrollera, and otherwise works only when the app\'s Python is already running.',
        parameters: { type: 'object', properties: { check: str(), limit: int() } } },
      { name: 'list_type_libraries', description: 'The type libraries append_type and update_type take: the other IFC models of the workspace that hold types (a library of an organisation or a project with IfcProjectLibrary, or another model), each with library (the key to give), name and count. With library given, its types: guid (give it as the type of append_type), name, ifc_class, predefined_type, description and kind (the define_type kind it is, or null), and in_model true when the model holds a type with that GlobalId already (update_type then takes the version of the library). Read from the files. A model fetched from a Dataregium server where the user is signed in also gets the libraries its file reaches there, each with server true and its level (file, team, project …): give its library to append_type as for the others; the server takes the type when the change set is proposed.',
        parameters: { type: 'object', properties: { library: str() } } },
      { name: 'server_query', description: 'Ask the server (Dataregium) the model came from one of its named graph queries, when the model was fetched from a server the user is signed in to. name: element-classes (counts per class), elements (class required; each element with the spatial structure that holds it), storeys (elevation, elements and spaces per storey), spaces (storey, net and gross floor area), areas (net floor area per storey), materials (class optional; the materials of each element), property (pset, property, class optional; the value of one property on every object that has it), entity (global_id required; one rooted entity with all its literal attributes, references and referenced_by per IFC attribute, STEP id and class), changed-since (since required, a version index; what the versions after it changed: version_index, change_set_id, author, approved_by, whole_file, guid, step_id, path, attribute, op; a row with whole_file true for a version uploaded as a whole file). name null lists the queries the server offers. Answers columns and rows (each row a list in the order of the columns) and truncated.',
        parameters: { type: 'object', properties: { name: str(), class: str(), pset: str(), property: str(), global_id: str(), since: str() } } },
    ].concat(viewTools.TOOLS);
    const names = () => TOOLS.map((tool) => tool.name);
    /** What the two rule tools do in the countries whose rules are the register's own (P-1669). @type {Record<string, string>} */
    const ELSEWHERE = {
      check_rules: 'Try the model against the measurable rules of the workspace\'s country (country), as the card Regler med paragraf does: ramps, doors, stairs, guards, lifts, windows and rooms against the limits of the country\'s own regulations, never Sweden\'s. Per rule: rule, title (what is measured and the limit), reference, applies (what the figure is for; read it before you tell a result, since the model seldom says how a building or a room is used), advice (null = binding, guide = the regulation says another solution may do, refer = a figure out of official guidance), bound (max or min), limit, judge_from (between it and limit a person judges), soft (a value past the limit warns, not fails, except for an element whose field hard is set), unless, when, also, status (fail, warn = for the person to judge, unknown = the model lacks the measure, ok, measured = the app has no rule for it, none = nothing to try), counts and the elements worst first (guid, label, value, status); geometry_error: why the geometry could not be measured. A support, never a decision. Works only when the app\'s Python is already running.',
      read_section: 'The words of a section that a rule of the workspace\'s country rests on, as the app read them in the act: by rule (one of check_rules\' rules), or by regulation and paragraph as check_rules writes them in reference (such as TEK17 and § 12-13). Nothing is fetched. Answers sections, each with rule, reference, text (the words the rule rests on, in the act\'s own language, not the whole section; null for guidance, whose text may not be given again), advice, read (the day they were read) and link. The act may have changed since: say when it was read and give the link. Only sections with a rule are held; for another, tell the person to open the link. Never decide: the designer and the authority do.',
    };
    /**
     * The tools offered to the model: those the tier in effect shows (platform/tier, the entries `tool:<name>`) and the national
     * package applies to (data/country, the entries `ai:<name>`: the plans' rules are the Swedish package's, and the
     * rules with a section those of every country the register has them for, whose tools are described without Boverket's: P-1669).
     */
    const offered = () => { const country = D.require('data/country'); const own = country.current() === 'SE' ? {} : ELSEWHERE;
      return TOOLS.filter((tool) => tier.shows('tool:' + tool.name) && country.shows('ai:' + tool.name)).map((tool) => (own[tool.name] ? Object.assign({}, tool, { description: own[tool.name] }) : tool)); };
    const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
    const like = (s) => "'%" + String(s).replace(/'/g, "''").replace(/[%_]/g, (c) => '\\' + c) + "%'";

    async function engineOf(datasetId) { return (await datasets.ensureOpen(datasetId)).engine; }
    const rowsOf = (res) => (res && res[0] ? res[0].values : []);
    const objects = (res) => { const cols = res && res[0] ? res[0].columns : []; return rowsOf(res).map((r) => { const o = {}; cols.forEach((c, i) => { o[c] = r[i]; }); return o; }); };

    async function overview(datasetId) {
      const meta = await datasets.get(datasetId);
      const e = await engineOf(datasetId);
      const classes = objects(await e.exec("select typ as ifc_class, count(*) as n from data where kategori = 'byggdel' group by typ order by n desc limit 40"));
      const storeys = objects(await e.exec("select vaning as storey, count(*) as n from data where kategori = 'byggdel' and vaning is not null and vaning != '' group by vaning order by n desc"));
      const psets = objects(await e.exec('select uppsattning as property_set, count(distinct namn) as properties, count(distinct id) as elements from _properties group by uppsattning order by elements desc limit 30'));
      const total = rowsOf(await e.exec("select count(*) from data where kategori = 'byggdel'"))[0][0];
      const facts = (meta && meta.model) || {};
      // The model's parties as the file names them (data/ifc-step), without whom to contact.
      const parties = Array.isArray(facts.parties) ? facts.parties.map((p) => ({ organization: p.organization, role: p.role || null, user_role: p.userRole || null, designation: p.designation || null })) : [];
      return Object.assign({ name: meta ? meta.name : '', file: facts.file || '', schema: facts.schema || '', elements: Number(total) || 0, storeys, classes, property_sets: psets }, parties.length ? { responsible_parties: parties } : {});
    }
    async function storeys(datasetId) {
      const e = await engineOf(datasetId);
      const facts = ((await datasets.get(datasetId)) || {}).model || {};
      const counts = objects(await e.exec("select vaning as storey, count(*) as n from data where kategori = 'byggdel' group by vaning"));
      // The facts keep the storeys in building order, as objects with name and elevation (older datasets: names).
      const order = Array.isArray(facts.storeys) && facts.storeys.length ? facts.storeys.map((s) => (typeof s === 'string' ? s : s.name)) : counts.map((c) => c.storey);
      return { storeys: order.map((s) => ({ storey: s, elements: (counts.find((c) => c.storey === s) || { n: 0 }).n })) };
    }
    /** A part of a text with no regard to capitals, Å, Ä and Ö too, as SQLite's lower() takes only A to Z. @param {string} column @param {string} part */
    function contains(column, part) {
      const low = String(part).toLowerCase(); let of = column;
      for (const c of new Set(low)) if (c.charCodeAt(0) > 127 && c.toUpperCase() !== c) of = `replace(${of}, ${q(c.toUpperCase())}, ${q(c)})`;
      return `lower(${of}) like ${like(low)} escape '\\'`;
    }
    /** The classes the table holds none or not all of (data/ifc-step NOT_ELEMENT, and what has neither place nor shape): the core reads them from the file. */
    const NO_ROWS = ['IFCSPATIALELEMENT', 'IFCSPATIALSTRUCTUREELEMENT', 'IFCVIRTUALELEMENT', 'IFCFEATUREELEMENTSUBTRACTION', 'IFCPORT', 'IFCGRID', 'IFCANNOTATION', 'IFCTYPEOBJECT', 'IFCGROUP', 'IFCPROJECT', 'IFCCONTEXT', 'IFCRELATIONSHIP', 'IFCPROPERTYDEFINITION'];
    /**
     * A class with its subclasses in the model's schema, as the core's find_elements takes one (P-2806), and whether the table lacks some
     * of them; null when the schema is unknown, where the name alone is taken. @param {string} datasetId @param {string} name
     */
    async function classesOf(datasetId, name) {
      const schema = String((((await datasets.get(datasetId)) || {}).model || {}).schema || '').toUpperCase(); const lint = await D.ensure(['kontrollera'], () => D.require('data/ids-lint'));
      const all = await lint.under(schema, name); if (!all) return null;
      if (!all.length) { const other = await lint.otherName(schema, name); throw new Error(`${String(name).trim()} is no class of ${schema}${other ? `, where it is named ${other}` : ''}`); }
      const without = new Set((await Promise.all(NO_ROWS.map((x) => lint.under(schema, x)))).flat());
      return { all, lacking: all.filter((x) => without.has(x)).length };
    }
    /** The storeys' names as the file writes one, whatever the capitals; one the model lacks is refused with those it has. */
    async function storeysNamed(datasetId, name) {
      const all = (await storeys(datasetId)).storeys.map((s) => s.storey); const same = (x) => String(x || '').toLowerCase(); const found = all.filter((x) => same(x) === same(name));
      if (!found.length) throw new Error(`there is no storey named ${name}; the storeys are ${all.filter(Boolean).slice(0, 20).join(', ') || '–'}`);
      return found;
    }
    /** The same question put to the core, for the classes the table lacks; its Python is never started here. */
    async function queryCore(datasetId, args, limit) {
      const found = []; let first = null;
      while (found.length < limit) {
        const got = await D.require('data/ifc-ops').coreRead('find_elements', [datasetId], { ifc_class: args.ifc_class, name: args.name_contains || null, storey: args.storey || null, type_name: args.type_name || null, limit: Math.min(200, limit - found.length), offset: found.length });
        first = first || got; found.push(...got.elements); if (!got.elements.length || !got.more) break;
      }
      return { count: first.count, truncated: first.count > found.length, elements: found.map((x) => ({ id: x.id, guid: x.global_id, ifc_class: x.ifc_class, name: x.name, storey: x.storey, type: x.type })) };
    }
    async function query(datasetId, args) {
      const e = await engineOf(datasetId);
      const limit = Math.max(1, Math.min(MAX_LIMIT, Number(args.limit) || LIMIT));
      const where = []; let lacking = 0;
      if (args.ifc_class) {
        const of = await classesOf(datasetId, args.ifc_class); lacking = of ? of.lacking : 0;
        if (lacking && !args.property_name && pythonRuns()) return queryCore(datasetId, args, limit);
        where.push(`upper(d.typ) in (${(of ? of.all : [String(args.ifc_class).trim().toUpperCase()]).map(q).join(', ')})`);
      } else where.push("d.kategori = 'byggdel'");
      if (args.storey) where.push(`d.vaning in (${(await storeysNamed(datasetId, args.storey)).map(q).join(', ')})`);
      if (args.name_contains) where.push(contains('d.namn', args.name_contains));
      if (args.type_name) where.push(contains('d.typnamn', args.type_name));
      const prop = args.property_name ? `select id from _properties p where lower(p.namn) = lower(${q(args.property_name)})${args.property_set ? ` and lower(p.uppsattning) = lower(${q(args.property_set)})` : ''}` : null;
      let valueSelect = '';
      if (prop) {
        if (args.missing_property) where.push(`d.id not in (${prop})`);
        else {
          where.push(`d.id in (${prop}${args.property_value ? ` and lower(p.varde) like lower(${like(args.property_value)}) escape '\\'` : ''})`);
          valueSelect = `, (select group_concat(p.varde, ' | ') from _properties p where p.id = d.id and lower(p.namn) = lower(${q(args.property_name)})${args.property_set ? ` and lower(p.uppsattning) = lower(${q(args.property_set)})` : ''}) as property_value`;
        }
      }
      const sql = `select d.id as id, d.guid as guid, d.typ as ifc_class, d.namn as name, d.vaning as storey, d.typnamn as type${valueSelect} from data d where ${where.join(' and ')} order by d.id limit ${limit + 1}`;
      const rows = objects(await e.exec(sql));
      const truncated = rows.length > limit;
      const total = truncated ? Number(rowsOf(await e.exec(`select count(*) from data d where ${where.join(' and ')}`))[0][0]) : rows.length;
      return Object.assign({ count: total, truncated, elements: rows.slice(0, limit) }, lacking ? { note: 'these are only the rows of the table, which lacks openings, ports, grids, annotations, types, relationships, and storeys and rooms without a shape; find_elements reads the file, with the app\'s Python running' } : {});
    }
    async function element(datasetId, args) {
      const e = await engineOf(datasetId);
      const cond = args.id !== null && args.id !== undefined ? `id = ${Number(args.id)}` : (args.guid ? `guid = ${q(args.guid)}` : null);
      if (!cond) return { error: 'give id or guid' };
      const row = objects(await e.exec(`select * from data where ${cond} limit 1`))[0];
      if (!row) return { error: 'no such element' };
      const props = objects(await e.exec(`select uppsattning as property_set, namn as name, varde as value, enhet as unit from _properties where id = ${Number(row.id)} order by uppsattning, namn`));
      const quantities = objects(await e.exec(`select uppsattning as set_name, namn as name, varde as value, slag as kind, enhet as unit from _quantities where id = ${Number(row.id)} order by uppsattning, namn`));
      const sets = Object.create(null);
      for (const p of props) { (sets[p.property_set] = sets[p.property_set] || []).push({ name: p.name, value: p.value, unit: p.unit }); }
      return { id: row.id, guid: row.guid, ifc_class: row.typ, name: row.namn, description: row.beskrivning, object_type: row.objekttyp, tag: row.tagg, storey: row.vaning, type: row.typnamn, properties: sets, quantities };
    }
    async function viewContext(datasetId) {
      const sel = selection.get();
      if (!sel || sel.datasetId !== datasetId || !sel.rowids.length) return { marked: 0, elements: [] };
      const e = await engineOf(datasetId);
      const ids = sel.rowids.slice(0, LIMIT).map(Number).filter(Number.isFinite);
      const rows = objects(await e.exec(`select id, typ as ifc_class, namn as name, vaning as storey from data where rowid in (${ids.join(', ')})`));
      return { marked: sel.rowids.length, truncated: sel.rowids.length > LIMIT, label: sel.label || '', elements: rows };
    }
    /** Whether the app's Python runs: the tools that need it never start it, as the agent's preview does not. */
    function pythonRuns() {
      // Python runs only once its group 'engines' (src/boot.js) has loaded; the tools that start it await D.ensure(['engines']).
      if (!D.groups.loaded('engines')) return false;
      const { bridge } = D.require('data/python-bridge');
      return !!bridge && (bridge.state === 'ready' || bridge.state === 'busy');
    }
    /** The building's topology through the app's Python, which this tool never starts (python/dataspatium.py `_ifc_topology`). */
    async function topology(datasetId, args) {
      if (!pythonRuns()) return { needs: 'python', error: 'the topology needs the app\'s Python, which is not running; ask the person to press Preview once' };
      const all = await D.require('data/ifc-ops').topologyOf(datasetId);
      if (!args.storey) return { storeys: all };
      const storeys = all.filter((s) => String(s.storey || '').toLowerCase() === String(args.storey).toLowerCase());
      return storeys.length ? { storeys } : { error: `no storey named ${args.storey}; the storeys are ${all.map((s) => s.storey).join(', ')}` };
    }
    /** The measures edit_element reads of elements, through the app's Python, which this tool never starts (python/ `_ChangeSet.parameters`). */
    async function parameters(datasetId, args) {
      if (!pythonRuns()) return { needs: 'python', error: 'reading the measures needs the app\'s Python, which is not running; ask the person to press Preview once' };
      const ids = Array.isArray(args.ids) ? args.ids.filter((x) => (Number.isInteger(x) && x > 0) || (typeof x === 'string' && /^(\d+|[0-9A-Za-z_$]{22})$/.test(x))) : [];
      if (!ids.length) return { error: 'give ids: STEP ids or GlobalIds of the elements' };
      const elements = await D.require('data/ifc-ops').parametersOf(datasetId, ids.slice(0, LIMIT).map((x) => (typeof x === 'string' && /^\d+$/.test(x) ? Number(x) : x)));
      return { count: elements.length, truncated: ids.length > LIMIT, elements };
    }
    /** The IFC classes for a thing, in the model's schema (decision B-57.2; python/dataspatium.py `_ifc_class_search`). */
    async function classSearch(datasetId, args) {
      if (!pythonRuns()) return { needs: 'python', error: 'the class search needs the app\'s Python, which is not running; ask the person to press Preview once' };
      const query = String(args.query || '').trim();
      if (!query) return { error: 'give query: the thing in English IFC words, or in Swedish or German, such as sink or handrail' };
      const limit = Math.max(1, Math.min(50, Number(args.limit) || 12)); const search = (/** @type {string} */ words) => D.require('data/ifc-ops').classSearch(datasetId, words, limit);
      // A Swedish or German word is looked up by the class it stands for (P-3036), before IFC's English words are searched for it.
      const read = classWords.find(query).slice(0, 3); const classes = [];
      for (const x of read) {
        for (const hit of await search(x.kind || x.cls.slice(3))) if (hit.class === x.cls && !classes.some((c) => c.class === hit.class)) classes.push(x.kind ? Object.assign({}, hit, { predefined_types: hit.predefined_types.filter((/** @type {any} */ p) => p.name === x.kind) }) : hit);
      }
      for (const hit of await search(query)) if (!classes.some((c) => c.class === hit.class)) classes.push(hit);
      return Object.assign({ query, count: Math.min(limit, classes.length), classes: classes.slice(0, limit) }, read.length ? { read_as: read.map((x) => [x.cls, x.kind].filter(Boolean).join(' ')) } : {});
    }
    /** The model's class check (decision B-57.2; python/dataspatium.py `_ifc_class_report`). */
    async function classReport(datasetId) {
      if (!pythonRuns()) return { needs: 'python', error: 'the class report needs the app\'s Python, which is not running; ask the person to press Preview once' };
      return await D.require('data/ifc-ops').classReportOf(datasetId);
    }
    /** What seems to have the wrong class (P-2723): the answer the card kept of this very file, or a new one when Python runs. */
    async function classSuspects(datasetId, args) {
      const suspects = await D.ensure(['draw'], () => D.require('analysis/class-suspects')); const kept = await suspects.kept(datasetId);
      if (!kept && !pythonRuns()) return { needs: 'python', error: 'the check has not been made of this model and needs the app\'s Python, which is not running; ask the person to press the button of the card Misstänkt fel klass in Kontrollera' };
      const only = String(args.check || '').trim().toUpperCase();
      if (only && !suspects.CHECKS.some((c) => c.id === only)) return { error: `check is one of ${suspects.CHECKS.map((c) => c.id).join(', ')}` };
      const r = kept ? kept.result : await suspects.run(datasetId);
      const checks = r.checks.filter((c) => !only || c.id === only);
      const all = checks.flatMap((c) => (c.found || []).map(({ typ, namn, box, to, ...x }) => Object.assign({ check: c.id }, x, { ifc_class: typ, name: namn, proposed: to || null }, box ? { at: box.slice(0, 3) } : {})));
      const findings = all.slice(0, Math.max(1, Math.min(LIMIT, Number(args.limit) || 50)));
      return { schema: r.schema, counts: Object.fromEntries(checks.map((c) => [c.id, c.status === 'unread' ? 'not tried' : c.count])), findings, more: Math.max(0, checks.reduce((n, c) => n + c.count, 0) - findings.length) };
    }
    /** The rule library (data/rule-library, the group 'kontrollera' in src/boot.js), loaded with the first rule tool. */
    const ruleLibrary = () => D.ensure(['kontrollera'], () => D.require('data/rule-library'));
    /** The elements a rule tool names at most. */
    const RULE_ITEMS = 20;
    /**
     * check_rules (PLAN 28.7 P5): the model's ramps, doors, storeys, lifts and stairs measured by the app's Python, which this tool never starts
     * (python/dataspatium.py `_ifc_rule_measures`), tried against the rule library as the card Regler med paragraf does.
     */
    async function rulesCheck(datasetId) {
      if (!pythonRuns()) return { needs: 'python', error: 'trying the rules needs the app\'s Python, which is not running; ask the person to press Preview once' };
      const library = await ruleLibrary();
      const measures = await library.measure(datasetId);
      const results = library.evaluate(measures);
      const fire = D.require('data/fire-class'); const fireSet = D.require('data/ruleset-choice').current('fire').set; const edition = fireSet && fireSet.key;
      if (D.require('data/country').current() !== 'SE') return rulesElsewhere(library, results, measures);
      return {
        // The building class of the fire rules (PLAN 30 c) as the card counts it before the person says more: the top storey and
        // the entresols counted, the kind from OccupancyType.
        building_classes: (Array.isArray(measures && measures.buildings) ? measures.buildings : []).map((b) => {
          const c = fire.classOf({ above: b.above ?? null, below: b.below ?? null, area: b.footprint ?? null, kind: fire.kindOf(b.occupancy) }, edition);
          return { guid: b.guid, label: b.label, class: c.label || null, reference: fire.reference(c) || null, needs: c.needs, above: c.above, below: c.below, counted_by_level: b.by_level || 0, kind: fire.kindOf(b.occupancy), in_model: b.fire_class || null };
        }),
        rules: results.map((r) => ({
          rule: r.rule.id, reference: library.reference(r.rule), bound: r.rule.max !== undefined ? 'max' : 'min', limit: r.rule.max !== undefined ? r.rule.max : r.rule.min, soft: !!r.rule.soft, hard: r.rule.hard || null, unless: r.rule.unless || null, when: r.rule.when || null, also: r.rule.also || null,
          judge_from: r.rule.judge === undefined ? null : r.rule.judge, status: r.status, counts: r.counts,
          elements: r.items.slice(0, RULE_ITEMS), truncated: r.items.length > RULE_ITEMS,
        })),
        geometry_error: measures.geometry_error || undefined,
        note: 'A support, not a decision: which ramps, doors and buildings a section applies to is for the person to say, and the designer and the building board decide what it asks of this building. A building class assumes that people stay on the top storey and that every entresol counts; the person says otherwise in the card Regler med paragraf, and the rules do not define a storey. A level-lift that fails depends on the building: before you tell it as a failure, ask whether the building is new, altered or moved, whether it holds dwellings and how many storeys it has. A dwelling need not be reached by lift in a building of fewer than three storeys, nor, in a case begun from 2027-01-01, in an altered or moved building of fewer than four (PBF 3 kap. 4-4 b §§).',
      };
    }
    /** check_rules in another country than Sweden (P-1669): its own rules, and no building class, which is of the Swedish fire rules. */
    function rulesElsewhere(library, results, measures) {
      return {
        country: D.require('data/country').current(),
        rules: results.map((r) => ({ rule: r.rule.id, title: library.titleOf(r.rule), reference: library.reference(r.rule) || null, applies: library.helpOf(r.rule) || null, advice: r.rule.advice || null,
          bound: r.rule.bare ? null : r.rule.max !== undefined ? 'max' : 'min', limit: r.rule.bare ? null : r.rule.max !== undefined ? r.rule.max : r.rule.min, judge_from: r.rule.judge === undefined ? null : r.rule.judge, soft: !!r.rule.soft, hard: r.rule.hard || null, unless: r.rule.unless || null, when: r.rule.when || null, also: r.rule.also || null,
          status: r.status, counts: r.counts, elements: r.items.slice(0, RULE_ITEMS), truncated: r.items.length > RULE_ITEMS })),
        geometry_error: measures.geometry_error || undefined,
        note: 'A support, not a decision: which elements a section applies to is for the person to say, and the designer and the authority decide what it asks of this building.',
      };
    }
    /** read_section in another country than Sweden: the words the app holds, nothing fetched. @param {any} library @param {any} a */
    function sectionElsewhere(library, a) {
      const rules = library.inEffect().filter((r) => !r.bare); const plain = (v) => String(v || '').toLowerCase().replace(/stk\.?/g, '/').replace(/[§\s]|kap\.?/g, '');
      const regulation = plain(a.regulation); const paragraph = plain(a.paragraph);
      const found = a.rule ? rules.filter((r) => r.id === String(a.rule)) : !paragraph ? [] : rules.filter((r) => { const at = plain(r.section); return (!regulation || plain(r.regulation.forfattning).includes(regulation)) && at.startsWith(paragraph) && !/^\d/.test(at.slice(paragraph.length)); });
      if (!found.length) return { error: (a.rule ? `no rule ${a.rule} in the workspace's country; ` : 'no rule rests on that section, so the app does not hold its words; ') + `the rules are ${rules.map((r) => `${r.id} (${library.reference(r)})`).join(', ')}`, links: Array.from(new Set(rules.map((r) => r.regulation.link))) };
      return { country: D.require('data/country').current(), sections: found.map((r) => ({ rule: r.id, reference: library.reference(r), text: r.quote || null, note: r.quote ? null : library.unquoted(r), advice: r.advice || null, read: r.written, link: r.regulation.link })) };
    }
    /**
     * read_section (PLAN 28.7 P5, the AI reads the section): a section's text in force through api/bfs, by a rule of the library
     * (with whether its words still stand) or by regulation and paragraph. The call goes through the consent for the purpose api.
     */
    async function sectionRead(a) {
      const library = await ruleLibrary(); if (D.require('data/country').current() !== 'SE') return sectionElsewhere(library, a);
      if (a.rule) {
        // Those of the edition the workspace has chosen first, as check_rules names them.
        const rules = library.inEffect().filter((r) => !r.bare).concat(library.RULES); const rule = rules.find((r) => r.id === String(a.rule));
        if (!rule) return { error: `no rule ${a.rule}; the rules are ${Array.from(new Set(rules.map((r) => r.id))).join(', ')}` };
        const got = await library.verify(rule);
        return { rule: rule.id, reference: library.reference(rule), heading: got.section.heading, text: got.section.text, in_force: got.section.inForce, updated: got.section.updated, link: got.section.link, quote: rule.quote, written: rule.written, changed: got.changed };
      }
      const m = /^BFS\s*(\d{4})\s*:\s*(\d+)$/i.exec(String(a.regulation || '').trim());
      // The paragraph as chapter-section: 2-4, 2:4 and 2 kap. 4 § are the same.
      const pm = /^(\d+)\s*(?:kap\.?|[-:])\s*(\d+[a-z]?)\s*§?$/i.exec(String(a.paragraph || '').trim());
      const paragraph = pm ? `${pm[1]}-${pm[2]}` : '';
      if (!m || !paragraph) return { error: 'give rule, or regulation (such as BFS 2024:12) and paragraph as chapter-section (such as 2-4)' };
      const bfs = D.require('api/bfs');
      const section = await bfs.section({ id: `BFS${m[1]}-${m[2]}`, forfattning: `BFS ${m[1]}:${m[2]}` }, paragraph);
      return { reference: bfs.label(section), heading: section.heading, text: section.text, in_force: section.inForce, updated: section.updated, link: section.link };
    }
    /**
     * search_bsdd (decision B-59.1): classes from the open dictionaries only (api/bsdd OPEN_DICTIONARIES), each with its dictionary,
     * edition, source and license as set_classification takes them; a class of any other dictionary is dropped, also when the
     * service sends one.
     */
    async function bsddSearch(args) {
      const bsdd = D.require('api/bsdd');
      const limit = Math.max(1, Math.min(50, Number(args.limit) || 10));
      // The words go to a service on the net: no personal data among them, whatever the model holds.
      const personal = await D.ensure(['share'], () => D.require('data/personal-texts').personalTexts({ text: String(args.text || '') }));
      if (personal.length) return { error: `the text holds personal data (an e-mail address, a phone or identity number) and was not sent${personal.guess ? '; its number is a guess: it looks like a German tax number (Steuernummer) but may be something else' : ''}; search with the class's own words` };
      const found = await bsdd.search(String(args.text || ''), { limit, dictionaries: bsdd.OPEN_DICTIONARIES.map((d) => d.uri) });
      const classes = [];
      for (const c of found) {
        const d = bsdd.openDictionaryOf(c);
        if (d) classes.push({ uri: c.uri, name: c.name, code: c.code, description: c.description, dictionary: d.name, edition: d.version, source: d.source, dictionary_uri: d.uri, license: d.license });
      }
      return { classes, truncated: found.length >= limit, dictionaries: bsdd.OPEN_DICTIONARIES.map((d) => `${d.name} ${d.version} (${d.license})`) };
    }
    /** A named query on the server the model came from (Dataregium's ifc-queries); errors are answers, so the model can go on. */
    async function serverQuery(datasetId, args) {
      const meta = await datasets.get(datasetId);
      const cde = meta && meta.source && meta.source.cde;
      if (!cde || !cde.documentId || !cde.connectorId) return { error: 'the model was not fetched from a server; only the local tools apply' };
      const connector = await connectors.get(cde.connectorId);
      if (!connector || !opencde.isOpenCde(connector)) return { error: 'the source of the model is no longer among the sources' };
      if (!opencde.signedIn(connector)) return { error: `the user must sign in to ${connector.name} first` };
      // Only where the tier in effect and the server's own tier (its capabilities) allow it (platform/tier, DS-47).
      await opencde.capabilities(connector);
      if (!tier.shows('tool:server_query', { server: connector.id })) return { error: 'server_query belongs to the tier Experimentell, which this app or the server does not offer; only the local tools apply' };
      // Only a query the server says it has: its list may hold fewer than the tool names.
      const about = ((await opencde.capabilities(connector)).extensions || {}).ifc_queries; const has = about && about.enabled && Array.isArray(about.names) ? about.names.map(String) : null;
      if (args.name && has && !has.includes(String(args.name))) return { error: `the server does not offer the query ${String(args.name).slice(0, 60)}; it offers: ${has.join(', ') || 'none'}` };
      const ask = (/** @type {string} */ path) => opencde.whenReady(() => opencde.api(connector, path), { mostSeconds: 120 });
      const base = `/documents/1.0/documents/${encodeURIComponent(cde.documentId)}/versions/${encodeURIComponent(String(cde.versionIndex))}/ifc-queries`;
      if (!args.name) { const list = await ask(base); return { queries: list && list.queries ? list.queries : list, model_state: list && list.model_state }; }
      const params = new URLSearchParams();
      for (const key of ['class', 'pset', 'property', 'global_id', 'since']) if (args[key] !== null && args[key] !== undefined && args[key] !== '') params.set(key, String(args[key]));
      const qs = params.toString();
      const out = await ask(`${base}/${encodeURIComponent(String(args.name))}${qs ? '?' + qs : ''}`);
      const rows = (out && out.rows) || [];
      return { name: out && out.name, columns: (out && out.columns) || [], rows: rows.slice(0, MAX_LIMIT), count: rows.length, truncated: !!(out && out.truncated) || rows.length > MAX_LIMIT };
    }
    /**
     * get_site_rules (PLAN 25 step 8 P2): what applies at the model's origin, from the workspace (data/site-facts). Loads the group
     * kontrollera the first time; fetches nothing.
     * @param {string} datasetId
     */
    async function siteRules(datasetId, closed) {
      const siteFacts = await D.ensure(['kontrollera'], () => D.require('data/site-facts'));
      const f = await siteFacts.forModel(datasetId, (await datasets.list()).filter((d) => !(closed && closed(d.id))));
      if (!f.place) return { place: null, note: 'The model has no georeference. The person places it with Placera på kartan in Bearbeta; then the rules of the place can be read.' };
      return { place: { e: f.at.e, n: f.at.n, crs: 'EPSG:3006' }, basis: f.basis,
        ...(f.basis === 'forslag' ? { note: 'The plan is a proposal that has not gained legal force: it does not bind and may change before adoption. Tell the person so.' } : {}),
        plan: f.plan ? { designation: f.plan.beteckning || null, name: f.plan.namn || f.plan.name || null, kind: f.plan.slag, status: f.plan.status || null, date: f.plan.datum || null, municipality: f.plan.kommun || null, source: f.plan.from || null } : null,
        limits: { height: f.limits.height, absolute: f.limits.absolute, area: f.limits.area, coverage: f.limits.coverage }, provisions: f.limits.provisions,
        ...(f.mapped && f.mapped.length ? { mapped_plans: f.mapped.map((m) => ({ map: m.name, kind: m.slag, category: m.kategori, designation: m.beteckning || null, name: m.namn || null, date: m.datum || null })), mapped_note: 'From a map of plans: it says that the plan exists there, not what it provides.' } : {}),
        overview: f.overview, land: f.land ? { designation: f.land.label, layer: f.land.layer } : null };
    }
    /**
     * check_plan (PLAN 28.1 P3): the model with the steps of the change set (data/plan-meter.measure: the candidate's file when the
     * app's Python runs, as render_view draws it, else the steps data/plan-draft does itself, P-338) checked against the binding plan
     * at its origin (data/site-facts), with the workspace's property boundaries. Loads the groups bearbeta and
     * kontrollera the first time; fetches nothing. @param {string} datasetId @param {any} [options] `changeset` the open change set, `preview` as ai/view-tools takes it
     */
    async function planCheckOf(datasetId, options = {}) {
      const changeset = options.changeset;
      const [siteFacts, meter, step, model] = await D.ensure(['bearbeta', 'kontrollera'], () => ['data/site-facts', 'data/plan-meter', 'data/ifc-step', 'data/model'].map((m) => D.require(m)));
      const list = (await datasets.list()).filter((d) => !(options.closed && options.closed(d.id)));
      const f = await siteFacts.forModel(datasetId, list);
      if (!f.place) return { place: null, note: 'The model has no georeference. The person places it with Placera på kartan in Bearbeta; then it can be tried against the plan.' };
      const planId = f.plan && f.plan.slag !== 'oversiktsplan' ? f.plan.id : null;
      const ops = changeset && Array.isArray(changeset.ops) ? changeset.ops : [];
      const storeys = ops.length ? (await step.plan((await model.original(datasetId)).bytes)).storeys : [];
      const made = ops.length ? await viewTools.candidateOf(datasetId, {}, options) : null;
      const got = await meter.measure(datasetId, planId, made && made.bytes ? { candidate: made.bytes, steps: made.steps, list } : { ops, storeys, list });
      const conditions = (await siteFacts.conditionsOf(f.place, got.building.ring, list).catch(() => [])).map((c) => ({ theme: c.theme, inside: c.inside, in_hole: c.hole, distance: c.distance, labels: c.labels, layer: c.layer, fetched: c.date }));
      const r2 = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
      // Outside a detailed plan (none, or area regulations), the buildings around: the basis for the question of a new coherent settlement (1 kap. 4 § PBL).
      const regulation = !!(got.checked && f.plan && f.plan.slag === 'omradesbestammelser');
      const around = !planId || regulation ? await siteFacts.neighboursOf(f.place, got.building.ring, list).catch(() => null) : null;
      const neighbours = around ? { within: { [siteFacts.NEIGHBOURS.near]: around.near, [siteFacts.NEIGHBOURS.around]: around.around }, nearest: around.nearest, overlapping: around.overlapping,
        layers: around.layers, note: 'Whether the building forms a new coherent settlement, which needs a detailed plan (4 kap. 2 § PBL), is for the board to decide; these are facts from the map layers.' } : null;
      const findings = got.checked ? got.checked.findings.map((x) => Object.assign({ check: x.check, status: x.status, provision: x.text || null },
        x.measure ? { measure: x.measure, measured: x.measured } : {}, x.bound ? { bound: x.bound } : {},
        x.value !== undefined ? { value: r2(x.value) } : {}, x.limit !== undefined ? { limit: r2(x.limit) } : {}, x.share !== undefined ? { share: r2(x.share) } : {},
        x.percent !== undefined && x.percent !== null ? { percent: x.percent } : {}, x.check === 'boundary' ? { accuracy: x.accuracy, sources: x.sources } : {},
        x.reference ? { reference: { from: x.reference.from, level: x.reference.level, mean: x.reference.mean, corners: x.reference.corners, street: x.reference.street, near: x.reference.near }, assume: x.assume } : {},
        x.facades ? { facades: x.facades.map((g) => ({ bearing: g.bearing, length: g.length, facing_public: g.street, value: g.value })), facade: x.facade } : {},
        x.within ? { within: x.within } : {})) : [];
      return { basis: f.basis, ...(f.basis === 'forslag' ? { note: 'The plan is a proposal that has not gained legal force: it does not bind. Tell the person so.' } : {}),
        plan: f.plan ? { designation: f.plan.beteckning || null, name: f.plan.namn || f.plan.name || null, kind: f.plan.slag } : null,
        building: { area: r2(got.building.area), height: r2(got.building.height), ground: got.checked ? got.checked.ground.from : got.building.ground.from },
        drafted: got.drafted, ...(got.left.length ? { not_counted: got.left } : {}), findings, count: findings.length, conditions, ...(planId && !regulation ? {} : { neighbours }),
        ...(regulation ? { regulation: 'Area regulations bind in what they regulate; a use finding is unknown, for the board to weigh. Without a detailed plan the board also tries the location against chapters 2 and 8 of PBL.' } : {}) };
    }
    /**
     * Run one tool. Unknown names and bad arguments give an error object, never an exception, so the model can go on. `images`
     * says that the provider sees pictures: only then do the picture tools draw one (ai/view-tools).
     * `changeset` is the open change set that check_plan counts.
     * @param {string} datasetId @param {string} name @param {any} args @param {{images?: boolean, changeset?: any, closed?: (id: string) => boolean}} [options] closed: the datasets that whoever asks may not read, which are as if they were not there
     */
    async function call(datasetId, name, args, options = {}) {
      const a = args && typeof args === 'object' ? args : {};
      if (viewTools.has(name)) return viewTools.call(datasetId, name, a, options);
      try {
        switch (name) {
          case 'get_model_overview': return await overview(datasetId);
          case 'list_storeys': return await storeys(datasetId);
          case 'query_elements': return await query(datasetId, a);
          case 'get_element': return await element(datasetId, a);
          case 'get_view_context': return await viewContext(datasetId);
          case 'get_site_rules': return await siteRules(datasetId, options.closed);
          case 'check_plan': return await planCheckOf(datasetId, options);
          case 'check_rules': return await rulesCheck(datasetId);
          case 'read_section': return await sectionRead(a);
          case 'get_topology': return await topology(datasetId, a);
          case 'get_parameters': return await parameters(datasetId, a);
          case 'search_ifc_class': return await classSearch(datasetId, a);
          case 'get_class_report': return await classReport(datasetId);
          case 'get_class_suspects': return await classSuspects(datasetId, args);
          case 'server_query': return await serverQuery(datasetId, a);
          case 'search_bsdd': return await bsddSearch(a);
          case 'list_type_libraries': return await typeLibraries(datasetId, a);
          default: return { error: 'unknown tool ' + name };
        }
      } catch (err) { return { error: String((err && err.message) || err).slice(0, 300) }; }
    }
    /** list_type_libraries: the libraries of types, or one library's types with whether the model holds each (data/type-library). */
    async function typeLibraries(datasetId, a) {
      if (!D.has('data/type-library')) return { error: 'the type libraries are not loaded; open the model in Bearbeta first' };
      const lib = D.require('data/type-library');
      const libraries = await lib.libraries(datasetId);
      // The server's, for a model fetched from one (SA-346); a server that cannot answer leaves the workspace's alone.
      let server = [];
      try { server = (await lib.serverLibraries(datasetId)) || []; } catch (err) { D.log('model-tools', 'the server libraries', err); }
      const key = a && a.library ? String(a.library) : '';
      if (!key) return { libraries: libraries.map((x) => ({ library: x.id, name: x.name, count: x.count })).concat(server.map((x) => ({ library: x.id, name: x.name, count: x.count, level: x.level, server: true }))) };
      if (!libraries.some((x) => x.id === key) && !server.some((x) => x.id === key)) return { error: `no library ${key}; list_type_libraries without library lists them` };
      const own = new Set((await lib.typesOf(datasetId)).map((x) => x.guid));
      const types = await lib.typesOf(key);
      return { library: key, types: types.slice(0, 500).map((x) => ({ guid: x.guid, name: x.name, ifc_class: x.ifcClass, predefined_type: x.predefinedType, description: x.description, kind: x.kind, in_model: own.has(x.guid) })), truncated: types.length > 500 };
    }
    /** The element ids (STEP ids) a tool's answer named, for marking in the model. */
    function idsOf(result) {
      const out = [];
      if (result && Array.isArray(result.elements)) for (const r of result.elements) if (r && Number.isFinite(Number(r.id))) out.push(Number(r.id));
      if (result && Number.isFinite(Number(result.id)) && !Array.isArray(result.elements)) out.push(Number(result.id));
      return out;
    }
    return { TOOLS, offered, names, call, idsOf, isPicture: viewTools.has, LIMIT, MAX_LIMIT };
  });
})();
