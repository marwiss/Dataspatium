// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ny … in Struktur (PLAN 27 b and c, F621 a, B-196): what may be made under a row of the model's structure, and the small form that
 * makes it. A choice is offered where both IFC allows the class under the row's class in the model's schema (data/ifc-structure-rules)
 * and the core can make it there (the catalogue has the operation, ai/write-tools `has`), in the structure Struktur shows.
 *
 * The spatial structure: a site under the IfcProject (create_site), a building in a site (create_building, in the site given when the
 * catalogue takes `site`, else only where the model has one site), a storey in a building (create_storeys_and_grid with its
 * building), the spaces the walls enclose on a storey (create_spaces) and a rectangular grid in a site, a building or a storey
 * (create_grid, referenced to the building's storeys). Every other spatial class the rules allow under the row (a site in a site, a
 * building in a building, a part storey, a space in a space, IFC 4.3's facilities and their parts, spatial zones, external spatial
 * elements) is made by create_spatial (catalogue 1.42.0), with no shape, at the row's own place unless one is given, with the
 * PredefinedType of its class in the model's schema (IFClite's tables, data/ids-lint) and a facility part's UsageType. A storey also
 * offers an assembly of the elements marked on it (create_assembly, IfcElementAssembly contained in the storey).
 * Element composition (strukturerna.md 3), in Sammansättning and for the wholes by nature (an assembly, a stair, a curtain wall) in
 * the spatial structure too: a railing along a stair (create_element's IfcRailing part_of the stair with no path, catalogue 1.34.0)
 * and a member, beam or column of a rectangular section where the rules allow it in the whole (create_element part_of).
 * Zones and systems (strukturerna.md 6): an IfcSpatialZone in a spatial zone (create_spatial, IFC 4.3), and the marked spaces and
 * zones into a zone, the marked elements into a system (set_group by the group's name, which adds members to it).
 * Since catalogue 1.45.0 (core 1.52.0): a zone or a system that serves a building or a storey (create_group's spatial: IFC 4.3's
 * spatial references as the rules have them, IFC4's and IFC2X3's IfcRelServicesBuildings, which relates a system only and in IFC2X3
 * needs members), a zone in a zone and a distribution system or circuit in a distribution system (its parent), each with the marked
 * objects of its kind as members; a port on a distribution element in Systems, Nesting and Ports (create_port) and a port connected to
 * another port of the model on another element (connect_ports; a port cannot be marked, so the form lists the others); the marked
 * elements made parts of a whole in Sammansättning (add_to_assembly); a roof's slab and a stair's or ramp's landing (create_slab
 * part_of); and plates, building element parts and fasteners as parts where the rules allow them.
 * A road part of a kind with design facts has their fields too (ui/bearbeta/road-part-form), a step after the part's own.
 * The form's button makes one step in Ändringar through the same path as the modelling tools; nothing is written in the model
 * until the change set is approved, and the new object shows in Struktur once the change set is previewed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/structure-new', ['ui/base', 'ui/basic', 'data/ifc-structure-rules', 'ai/write-tools', 'data/measure-text', 'ui/bearbeta/measure-input', 'data/run-line', 'ui/thing-words'], (base, basic, rules, writeTools, measureText, measureInput, runLine, thingWords) => {
    const { h, t, replace } = base;
    /**
     * The choices, in the menu's order: the class made, its relationship to the row, the row classes the core makes it under and the
     * operation that makes it.
     * @type {Array<{id: string, cls: string, relationship: 'aggregates'|'contains', under: string[], tool: string, icon: string}>}
     */
    const CHOICES = [
      { id: 'site', cls: 'IfcSite', relationship: 'aggregates', under: ['IfcProject'], tool: 'create_site', icon: 'map' },
      { id: 'building', cls: 'IfcBuilding', relationship: 'aggregates', under: ['IfcSite'], tool: 'create_building', icon: 'building-2' },
      { id: 'storey', cls: 'IfcBuildingStorey', relationship: 'aggregates', under: ['IfcBuilding'], tool: 'create_storeys_and_grid', icon: 'layers' },
      { id: 'spaces', cls: 'IfcSpace', relationship: 'aggregates', under: ['IfcBuildingStorey'], tool: 'create_spaces', icon: 'box' },
      { id: 'grid', cls: 'IfcGrid', relationship: 'contains', under: ['IfcSite', 'IfcBuilding', 'IfcBuildingStorey'], tool: 'create_grid', icon: 'layout-grid' },
      { id: 'assembly', cls: 'IfcElementAssembly', relationship: 'contains', under: ['IfcBuildingStorey'], tool: 'create_assembly', icon: 'grid-2x2' },
    ];
    /** The classes create_spatial makes (catalogue 1.42.0), in the menu's order, with their icons. */
    const SPATIAL = [['IfcSite', 'map'], ['IfcBuilding', 'building-2'], ['IfcBuildingStorey', 'layers'], ['IfcSpace', 'box'], ['IfcFacility', 'building-2'],
      ['IfcBridge', 'route'], ['IfcRoad', 'route'], ['IfcRailway', 'route'], ['IfcMarineFacility', 'route'], ['IfcFacilityPartCommon', 'package'],
      ['IfcBridgePart', 'package'], ['IfcRoadPart', 'package'], ['IfcRailwayPart', 'package'], ['IfcMarinePart', 'package'], ['IfcSpatialZone', 'square-dashed'],
      ['IfcExternalSpatialElement', 'map']];
    /** The row classes something may be made under in the spatial structure: the IfcProject and the spatial classes. */
    const PARENTS = new Set(['IfcProject', ...SPATIAL.map(([c]) => c)]);
    /**
     * The parts create_element makes in a whole from a rectangular section and a length (part_of): the class, its icon, how it lies
     * (shape.along: x lying from the point in the direction of rotation, z standing on it) and the form's first values in metres.
     * @type {Array<[string, string, 'x'|'z', {section_x: string, section_y: string, length: string}]>}
     */
    const PARTS = [['IfcMember', 'minus', 'x', { section_x: '0.045', section_y: '0.145', length: '2.4' }],
      ['IfcBeam', 'move-horizontal', 'x', { section_x: '0.09', section_y: '0.27', length: '4' }],
      ['IfcColumn', 'columns-3', 'z', { section_x: '0.2', section_y: '0.2', length: '3' }],
      ['IfcPlate', 'square', 'z', { section_x: '1.2', section_y: '0.012', length: '2.4' }],
      ['IfcBuildingElementPart', 'layers', 'z', { section_x: '1.2', section_y: '0.1', length: '2.4' }],
      ['IfcMechanicalFastener', 'grip-vertical', 'x', { section_x: '0.016', section_y: '0.016', length: '0.2' }]];
    /** The wholes of element composition the rules name (strukturerna.md 3), whose rows may offer parts in Sammansättning. */
    const WHOLES = new Set(['IfcElementAssembly', 'IfcStair', 'IfcRamp', 'IfcRoof', 'IfcCurtainWall', 'IfcSlab', 'IfcSlabElementedCase', 'IfcWall', 'IfcWallElementedCase']);
    /**
     * The wholes by nature, which offer their parts in the spatial structure as well; a wall or a slab does only in Sammansättning,
     * where it stands when it has parts already (a model's every wall would otherwise carry the button).
     */
    const COMPOSITE = new Set(['IfcElementAssembly', 'IfcStair', 'IfcCurtainWall']);
    /** The systems of the structure Systems (data/ifc-step's SYSTEMS), whose members set_group adds by the system's name. */
    const SYSTEMS = new Set(['IfcSystem', 'IfcDistributionSystem', 'IfcDistributionCircuit', 'IfcBuildingSystem', 'IfcBuiltSystem']);
    /** The groups create_group makes from Struktur (catalogue 1.45.0), in the menu's order, with their icons. */
    const GROUPS = [['IfcZone', 'square-dashed'], ['IfcSystem', 'network'], ['IfcDistributionSystem', 'network'], ['IfcDistributionCircuit', 'network'],
      ['IfcBuildingSystem', 'network'], ['IfcBuiltSystem', 'network']];
    /**
     * The groups that serve a building or a storey in IFC4 and IFC2X3: IfcRelServicesBuildings relates a system only (a zone is one in
     * IFC4, not in IFC2X3). IFC 4.3 references groups in the spatial structure as the rules have it (data/ifc-structure-rules).
     */
    const SERVED = { IFC2X3: ['IfcSystem'], IFC4: ['IfcZone', 'IfcSystem', 'IfcDistributionSystem', 'IfcBuildingSystem'] };
    /** The groups that have a LongName in IFC4 and IFC 4.3; IFC2X3's have none. */
    const GROUP_LONG = ['IfcZone', 'IfcDistributionSystem', 'IfcDistributionCircuit', 'IfcBuildingSystem', 'IfcBuiltSystem'];
    const DISTRIBUTION = runLine.DISTRIBUTION;
    /** The ports of Struktur's rows (IfcDistributionPort, and IFC2X3's and IFC4's IfcPort as read). */
    const PORTS = new Set(['IfcDistributionPort', 'IfcPort']);
    /** A port's flow (IfcFlowDirectionEnum) as the form offers it; none left empty is NOTDEFINED. */
    const FLOWS = ['SOURCE', 'SINK', 'SOURCEANDSINK'];
    /**
     * The classes the menu knows by their upper case: matched without regard to case, as the tree's
     * names come from data/ifc-step's words. @type {Map<string, string>}
     */
    const KNOWN = new Map([...PARENTS, ...WHOLES, ...SYSTEMS, 'IfcZone', ...DISTRIBUTION, ...PORTS].map((c) => [c.toUpperCase(), c]));
    /** A row's class as the menu knows it, else as given. @param {any} c */
    const classOf = (c) => KNOWN.get(String(c || '').toUpperCase()) || String(c || '');
    /** IFC's IfcElementAssemblyTypeEnum as Bygg's Sammansättning offers it (ui/bearbeta/model-tools), and a railing's kinds. */
    const ASSEMBLY_TYPES = ['BEAM_GRID', 'BRACED_FRAME', 'GIRDER', 'REINFORCEMENT_UNIT', 'RIGID_FRAME', 'SLAB_FIELD', 'TRUSS', 'USERDEFINED'];
    const RAILING_TYPES = ['HANDRAIL', 'GUARDRAIL', 'BALUSTRADE'];
    /** A facility part's UsageType (IfcFacilityUsageEnum) as the form offers it: the catalogue's, but USERDEFINED and NOTDEFINED (left empty). */
    const USAGE = (writeTools.USAGE_TYPES || ['LATERAL', 'LONGITUDINAL', 'REGION', 'VERTICAL']).filter((x) => x !== 'USERDEFINED' && x !== 'NOTDEFINED');
    /** Whether a class is one of IFC 4.3's facility parts, which carry a UsageType. @param {string} cls */
    const isFacilityPart = (cls) => /^Ifc(FacilityPartCommon|BridgePart|RoadPart|RailwayPart|MarinePart)$/.test(cls);
    /** A choice of create_spatial: `part-` a part of the row's own class (PARTIAL), `spatial-` another class. @param {string} id */
    const spatialOf = (id) => { const m = /^(part|spatial)-(Ifc\w+)$/.exec(String(id)); return m ? { part: m[1] === 'part', cls: m[2] } : null; };
    /** A part of a whole made by create_element: its class and how it lies. @param {string} id */
    const elementOf = (id) => { const m = /^element-(Ifc\w+)$/.exec(String(id)); const p = m ? PARTS.find(([c]) => c === m[1]) : null; return p ? { cls: p[0], along: p[2], values: p[3] } : null; };
    /** A group made by create_group: its class. @param {string} id */
    const groupOf = (id) => { const m = /^group-(Ifc\w+)$/.exec(String(id)); return m && GROUPS.some(([c]) => c === m[1]) ? { cls: m[1] } : null; };
    /** The operations of the choices that are neither spatial, groups, parts nor CHOICES. */
    const TOOL_OF = { port: 'create_port', connect: 'connect_ports', join: 'add_to_assembly', roofslab: 'create_slab', landing: 'create_slab' };
    /** The operation a choice makes. @param {string} id */
    const toolOf = (id) => (spatialOf(id) ? 'create_spatial' : groupOf(id) ? 'create_group' : elementOf(id) || id === 'railing' ? 'create_element'
      : /^members-/.test(String(id)) ? 'set_group' : TOOL_OF[id] || (CHOICES.find((c) => c.id === id) || { tool: '' }).tool);
    /** The words' key of a choice that is not create_spatial's: model.structure.new.<id with dots>. @param {string} id */
    const keyOf = (id) => 'model.structure.new.' + String(id).replace(/-/g, '.');
    /** A choice's words: the menu's label and tip and the form's heading. @param {string} id */
    function wordsOf(id) {
      const sp = spatialOf(id);
      if (!sp) return { label: t(keyOf(id)), tip: t(keyOf(id) + '.tip') };
      const key = 'model.structure.new.' + (sp.part ? 'part' : 'cls') + '.' + sp.cls;
      return { label: t(key), tip: t('model.structure.new.spatial.tip', { cls: sp.cls }) };
    }
    /** Whether the catalogue's operation takes an argument (create_building's site, catalogue after 1.38.0). @param {string} tool @param {string} arg */
    function takes(tool, arg) {
      const found = (writeTools.TOOLS || []).find((x) => x && x.name === tool);
      return !!(found && found.parameters && found.parameters.properties && Object.prototype.hasOwnProperty.call(found.parameters.properties, arg));
    }
    /** The catalogue as the menu asks it: write-tools' own, or a test's stand-in. */
    const CATALOGUE = { has: (name) => writeTools.has(name), takes };

    /**
     * The values of a class's PredefinedType in a schema from IFClite's tables as data/ids-lint reduces them (`entities` by the class
     * in upper case, `p` its values), NOTDEFINED left out; null for a class without one, or one the tables lack.
     * @param {any} tables @param {string|null} schema IFC2X3, IFC4 or IFC4X3 @param {string} cls @returns {string[]|null}
     */
    function typesIn(tables, schema, cls) {
      const e = tables && schema && tables[schema] && tables[schema].entities ? tables[schema].entities[String(cls).toUpperCase()] : null;
      return e && Array.isArray(e.p) ? e.p.filter((x) => x !== 'NOTDEFINED') : null;
    }
    /**
     * The values of a class's PredefinedType in a model's schema, read from IFClite's tables (data/ids-lint `tables`, a worker of its
     * own once per session); null without them. @param {string|null} schema the model's FILE_SCHEMA @param {string} cls
     * @returns {Promise<string[]|null>}
     */
    function predefinedTypes(schema, cls) {
      const key = rules.schemaOf(schema);
      if (!key || !D.has('data/ids-lint')) return Promise.resolve(null);
      return D.require('data/ids-lint').tables().then((tables) => typesIn(tables, key, cls));
    }

    /**
     * The choices of Ny … for a row of Struktur: those IFC allows under the row's class in the schema, in the structure shown, and the
     * core can make there.
     * @param {{c: string, n?: string}} row the tree's node (its class in `c`, its name in `n`)
     * @param {{schema: string|null, sites?: number, structure?: string, has?: (name: string) => boolean, takes?: (tool: string, arg: string) => boolean}} o
     *   schema: the model's (rules.schemaOf); sites: how many sites the model has; structure: the one Struktur shows (data/model-structure,
     *   by default spatial); has and takes: the catalogue (by default write-tools')
     * @returns {Array<{id: string, cls: string, relationship: string, tool: string, icon: string}>}
     */
    function choicesFor(row, o) {
      const cls = classOf(row && row.c);
      const structure = (o && o.structure) || 'spatial';
      // Most rows are elements: those are let go before the rules are read (a large model's tree asks for every row).
      const named = !!String((row && row.n) || '').trim();
      const wanted = structure === 'spatial' ? PARENTS.has(cls) || COMPOSITE.has(cls)
        : structure === 'assemblies' ? WHOLES.has(cls)
          : structure === 'zones' ? cls === 'IfcSpatialZone' || cls === 'IfcZone'
            : structure === 'systems' ? SYSTEMS.has(cls) || DISTRIBUTION.has(cls) || PORTS.has(cls)
              : structure === 'nesting' ? DISTRIBUTION.has(cls) || PORTS.has(cls)
                : structure === 'ports' ? DISTRIBUTION.has(cls) : false;
      const schema = wanted && o && o.schema ? rules.schemaOf(o.schema) : null;
      if (!schema) return [];
      const has = (o && o.has) || CATALOGUE.has;
      const tk = (o && o.takes) || CATALOGUE.takes;
      const sites = o && typeof o.sites === 'number' ? o.sites : 0;
      // A port connected to another (connect_ports), a port on a distribution element (create_port), where they stand.
      if (PORTS.has(cls)) return has('connect_ports') ? [{ id: 'connect', cls, relationship: 'connects', tool: 'connect_ports', icon: 'link' }] : [];
      if (DISTRIBUTION.has(cls)) return has('create_port') ? [{ id: 'port', cls: 'IfcDistributionPort', relationship: 'nests', tool: 'create_port', icon: 'circle-dot' }] : [];
      const allowed = rules.childrenOf(schema, cls);
      if (structure === 'zones' && cls === 'IfcSpatialZone') return spatialChoices(cls, allowed, sites, has, tk).filter((x) => x.cls === 'IfcSpatialZone');
      if (structure === 'zones' || structure === 'systems') {
        // set_group finds the group by its kind and name, so only a named one takes the marked; create_group goes by the row's id.
        const zone = cls === 'IfcZone';
        const members = named && has('set_group') && allowed.some((x) => x.relationship === 'assigns')
          ? [{ id: zone ? 'members-zone' : 'members-system', cls: zone ? 'IfcSpace' : 'IfcElement', relationship: 'assigns', tool: 'set_group', icon: zone ? 'square-dashed' : 'network' }] : [];
        return members.concat(groupsUnder(cls, schema, structure, has));
      }
      if (PARENTS.has(cls)) return spatialChoices(cls, allowed, sites, has, tk).concat(groupsUnder(cls, schema, structure, has));
      // A whole's parts (create_element part_of): a railing along a stair, a member, beam, column, plate, building element part or
      // fastener where the rules allow one in the whole and the catalogue makes the class; a roof's slab and a stair's or ramp's
      // landing (create_slab part_of); and in Sammansättning the marked elements as parts (add_to_assembly).
      const may = (c) => allowed.some((x) => x.relationship === 'aggregates' && (x.cls === c || x.cls === 'IfcElement'));
      const makes = (c) => !Array.isArray(writeTools.ELEMENT_CLASSES) || writeTools.ELEMENT_CLASSES.includes(c);
      const out = [];
      if (has('create_element')) {
        if (cls === 'IfcStair' && may('IfcRailing')) out.push({ id: 'railing', cls: 'IfcRailing', relationship: 'aggregates', tool: 'create_element', icon: 'rows-3' });
        for (const [c, icon] of PARTS) if (may(c) && makes(c)) out.push({ id: 'element-' + c, cls: c, relationship: 'aggregates', tool: 'create_element', icon });
      }
      if (/^Ifc(Roof|Stair|Ramp)$/.test(cls) && may('IfcSlab') && has('create_slab')) out.push({ id: cls === 'IfcRoof' ? 'roofslab' : 'landing', cls: 'IfcSlab', relationship: 'aggregates', tool: 'create_slab', icon: 'layers' });
      if (structure === 'assemblies' && allowed.some((x) => x.relationship === 'aggregates') && has('add_to_assembly')) out.push({ id: 'join', cls, relationship: 'aggregates', tool: 'add_to_assembly', icon: 'combine' });
      return out;
    }
    /**
     * The groups create_group makes under a row: under a building or a storey in the spatial structure those that serve it (IFC 4.3:
     * the rules' spatial references; IFC4 and IFC2X3: SERVED), under a zone in Zoner a zone (a member), under a distribution system in
     * Systems a distribution system or circuit (a part), as the rules have them.
     * @param {string} cls the row's class @param {string} schema IFC2X3, IFC4 or IFC4X3 @param {string} structure
     * @param {(name: string) => boolean} has @returns {Array<{id: string, cls: string, relationship: string, tool: string, icon: string}>}
     */
    function groupsUnder(cls, schema, structure, has) {
      if (!has('create_group')) return [];
      let classes = /** @type {string[]} */ ([]);
      let relationship = 'aggregates';
      if (structure === 'spatial' && (cls === 'IfcBuilding' || cls === 'IfcBuildingStorey')) {
        relationship = 'references';
        classes = schema === 'IFC4X3' ? rules.childrenOf(schema, cls).filter((x) => x.relationship === 'references').map((x) => x.cls) : SERVED[schema] || [];
      } else if (structure === 'zones' && cls === 'IfcZone') {
        relationship = 'assigns';
        classes = rules.allows(schema, cls, 'IfcZone', 'assigns') ? ['IfcZone'] : [];
      } else if (structure === 'systems') {
        classes = rules.childrenOf(schema, cls).filter((x) => x.relationship === 'aggregates').map((x) => x.cls);
      }
      return GROUPS.filter(([c]) => classes.includes(c)).map(([c, icon]) => ({ id: 'group-' + c, cls: c, relationship, tool: 'create_group', icon }));
    }
    /**
     * The spatial structure's choices under a spatial row: the operations named (CHOICES), then the rest the rules allow by
     * create_spatial. @param {string} cls @param {any[]} allowed the rules' children of the row's class @param {number} sites
     * @param {(name: string) => boolean} has @param {(tool: string, arg: string) => boolean} tk
     */
    function spatialChoices(cls, allowed, sites, has, tk) {
      const own = CHOICES.filter((c) => {
        if (!c.under.includes(cls) || !has(c.tool)) return false;
        // An assembly is an IfcElement contained in the storey.
        const rule = allowed.find((x) => (x.cls === c.cls || (c.id === 'assembly' && x.cls === 'IfcElement')) && x.relationship === c.relationship);
        if (!rule) return false;
        if (rule.one && sites > 0) return false;
        // Without its site argument create_building goes into the model's site, so only where there is one.
        if (c.id === 'building' && !tk('create_building', 'site') && sites !== 1) return false;
        return true;
      }).map(({ id, cls: c, relationship, tool, icon }) => ({ id, cls: c, relationship, tool, icon }));
      if (!has('create_spatial')) return own;
      // The rest of what the rules allow, by create_spatial: a class the own choices make under this row is left to them (the rooms
      // from the walls are another thing than an empty IfcSpace, so a storey offers both).
      const more = SPATIAL.filter(([c]) => {
        const rule = allowed.find((x) => x.cls === c && x.relationship === 'aggregates');
        if (!rule || (rule.one && sites > 0)) return false;
        return !own.some((x) => x.cls === c && x.id !== 'spaces');
      }).map(([c, icon]) => ({ id: (c === cls ? 'part-' : 'spatial-') + c, cls: c, relationship: 'aggregates', tool: 'create_spatial', icon }));
      // The assembly of the marked elements last, after what is spatial.
      const assembly = own.filter((x) => x.id === 'assembly');
      return own.filter((x) => x.id !== 'assembly').concat(more, assembly);
    }

    /** A row's object as the steps name it: its GlobalId, else its STEP id. @param {{g?: string, id: any}} row */
    const refOf = (row) => (row.g ? String(row.g) : Number(row.id));

    /**
     * The marked objects a choice takes under its row: for an assembly the elements standing directly on the storey (the row's
     * children that are not spatial), for a zone its spaces and zones (as the rules allow in the schema), for a system the elements
     * (a distribution system or circuit its distribution elements, a building or built system the others), for add_to_assembly the
     * elements the rules allow in the whole that are not its parts already; never the row itself.
     * @param {string} id @param {{c: string, id: any, children?: any[]}} row @param {any[]} marked @param {string|null} schema
     * @returns {any[]}
     */
    function takenOf(id, row, marked, schema) {
      const list = (marked || []).filter((m) => m && String(m.id) !== String(row.id));
      const key = rules.schemaOf(schema);
      const group = groupOf(id);
      if (id === 'assembly') {
        const on = new Set((row.children || []).filter((c) => !c.s).map((c) => String(c.id)));
        return list.filter((m) => on.has(String(m.id)) && !m.s);
      }
      if (id === 'members-zone' || (group && group.cls === 'IfcZone')) {
        const ok = key ? rules.childrenOf(key, 'IfcZone').filter((x) => x.relationship === 'assigns').map((x) => x.cls) : ['IfcZone', 'IfcSpace', 'IfcSpatialZone'];
        return list.filter((m) => ok.includes(classOf(m.c)));
      }
      const elements = list.filter((m) => m.x && !m.s);
      if (id === 'members-system') return elements;
      if (group) {
        if (group.cls === 'IfcDistributionSystem' || group.cls === 'IfcDistributionCircuit') return elements.filter((m) => DISTRIBUTION.has(classOf(m.c)));
        if (group.cls === 'IfcBuildingSystem' || group.cls === 'IfcBuiltSystem') return elements.filter((m) => !DISTRIBUTION.has(classOf(m.c)));
        return elements;
      }
      if (id === 'join') {
        // A wall's or slab's StandardCase and ElementedCase are the class the rules name.
        const ok = key ? rules.childrenOf(key, classOf(row.c)).filter((x) => x.relationship === 'aggregates').map((x) => x.cls) : [];
        const own = new Set((row.children || []).map((c) => String(c.id)));
        const fits = (c) => ok.includes('IfcElement') || ok.includes(String(c).replace(/(StandardCase|ElementedCase)$/, ''));
        return elements.filter((m) => !own.has(String(m.id)) && fits(classOf(m.c)));
      }
      return [];
    }

    /**
     * Why nothing marked can become a part of a whole (G362): nothing is marked, it is there already, or IFC has no such part in it, with those it has.
     * @param {any} row @param {any[]} marked @param {string|null} schema @returns {string}
     */
    function joinNone(row, marked, schema) {
      const name = row.n || row.c; const list = (marked || []).filter((m) => m && String(m.id) !== String(row.id) && m.c);
      if (!list.length) return t('model.structure.new.join.none', { name });
      const said = list.slice(0, 3).map((m) => m.n || thingWords.classWord(classOf(m.c))).join(', ') + (list.length > 3 ? ' …' : '');
      const own = new Set((row.children || []).map((c) => String(c.id)));
      if (list.every((m) => own.has(String(m.id)))) return t('model.structure.new.join.there', { names: said, name });
      const key = rules.schemaOf(schema);
      const kinds = (key ? rules.childrenOf(key, classOf(row.c)) : []).filter((x) => x.relationship === 'aggregates').map((x) => { const w = thingWords.classWord(x.cls); return w && w !== x.cls ? `${w.toLowerCase()} (${x.cls})` : x.cls; });
      return t('model.structure.new.join.unfit', { names: said, name, kinds: kinds.join(', ') || '–' });
    }
    /** The objects a group of a class takes as members: a zone its spaces and zones, a distribution system its distribution elements, … @param {string} cls @param {any[]} list @param {string|null} schema */
    function membersFor(cls, list, schema) {
      const id = GROUPS.some(([c]) => c === cls) ? 'group-' + cls : '';
      return id ? takenOf(id, {}, list, schema) : list;
    }
    /**
     * The model's ports with the element each is on, from Struktur's reading (data/ifc-step `structures`: the nesting's edges, which
     * hold IFC2X3's ports on their elements too), for connect_ports' other port.
     * @param {{nodes?: Object<string, any>, structures?: Object<string, any[][]>}|null} read
     * @returns {Array<{id: number, g?: string, n?: string, owner: number, on: string}>}
     */
    function portsOf(read) {
      const nodes = (read && read.nodes) || {};
      const out = [];
      for (const e of ((read && read.structures && read.structures.nesting) || [])) {
        const port = nodes[e[1]]; const owner = nodes[e[0]];
        if (!port || !PORTS.has(classOf(port.c)) || out.some((p) => p.id === Number(e[1]))) continue;
        out.push({ id: Number(e[1]), g: port.g, n: port.n, owner: Number(e[0]), on: owner ? String(owner.n || owner.c || '') : '', p: port.p, at: port.at, joined: port.j });
      }
      return out;
    }
    /** The ports a port may be connected to: the model's others that are free, not on its own element, the nearest first. @param {{id: any}} row @param {any[]} ports */
    function othersOf(row, ports) {
      const own = (ports || []).find((p) => String(p.id) === String(row.id)); const far = (p) => (own && own.at && p.at ? Math.hypot(...own.at.map((v, i) => v - p.at[i])) : Infinity);
      return (ports || []).filter((p) => String(p.id) !== String(row.id) && p.joined === undefined && (!own || String(p.owner) !== String(own.owner)))
        .map((p) => ({ p, d: far(p) })).sort((a, b) => (a.d === b.d ? 0 : a.d - b.d)).map((x) => x.p);
    }
    /** What tells a port from the others in the list: its name and element, what it is of, and where it is, else its number in the file. @param {any} p @returns {string} */
    function portLabel(p) {
      const i18n = D.require('ui/i18n'); const at = p.at ? p.at.map((/** @type {number} */ v) => i18n.formatNumber(v, { maximumFractionDigits: 2 })) : null;
      return [t('model.structure.new.connect.port', { port: p.n || '#' + p.id, element: p.on || '#' + p.owner }), p.p && p.p !== 'NOTDEFINED' ? D.require('data/model-structure').kindWords('IfcDistributionPort', p.p) : '',
        at ? t('model.structure.new.connect.at', { x: at[0], y: at[1], z: at[2] }) : p.n ? '#' + p.id : ''].filter(Boolean).join(', ');
    }

    /**
     * The step a choice's form makes, checked: {tool, args}, or {error} in the person's words.
     * @param {string} id the choice @param {{c: string, n?: string, g?: string, id: any, children?: any[]}} row
     * @param {Record<string, any>} v the form's values: name, x, y, elevation, rotation, height, predefined, object_type, usage, sides,
     *   section_x, section_y, length, z, kind, x_count, x_spacing, y_count, y_spacing, long_name, flow, system_type, other, width, thickness
     * @param {{takes?: (tool: string, arg: string) => boolean, storeys?: Array<{n?: string, g?: string, id: any}>, marked?: any[], schema?: string|null, ports?: any[]}} [o]
     *   storeys: the row's storeys (a building's), named apart from a new one and referenced by a grid in the building; marked: the
     *   objects marked in the model ({id, c, g, s, x}, the tree's nodes), which an assembly, a group's members or a whole's new parts
     *   take; schema: the model's; ports: the model's ports (portsOf), of which a connection takes the one chosen (v.other)
     * @returns {{tool: string, args: any}|{error: string}}
     */
    function stepFor(id, row, v, o = {}) {
      const tk = o.takes || CATALOGUE.takes;
      const name = String(v.name || '').trim();
      const blank = (x) => String(x === undefined || x === null ? '' : x).trim() === '';
      const num = (x, fallback, length = true) => (blank(x) ? fallback : measureText.valueOf(x, length));
      const place = () => ({ at: [num(v.x, 0), num(v.y, 0)], elevation: num(v.elevation, 0) });
      const bad = (...xs) => xs.some((x) => typeof x !== 'number' || !Number.isFinite(x));
      if (id === 'site' || id === 'building') {
        if (!name) return { error: t('model.structure.new.noname') };
        if (id === 'building' && name.includes('/')) return { error: t('model.edit.building.slash') };
        const p = place();
        if (bad(p.at[0], p.at[1], p.elevation)) return { error: t('model.structure.new.number') };
        const args = Object.assign({ name, long_name: null, description: null }, p, { rotation: null });
        if (id === 'building' && tk('create_building', 'site')) args.site = refOf(row);
        return { tool: id === 'site' ? 'create_site' : 'create_building', args };
      }
      if (id === 'storey') {
        if (!name) return { error: t('model.structure.new.noname') };
        const elevation = num(v.elevation, 0);
        if (bad(elevation)) return { error: t('model.structure.new.number') };
        const same = (a) => String(a || '').trim().toLowerCase() === name.toLowerCase();
        if ((o.storeys || []).some((x) => same(x.n))) return { error: t('model.edit.storey.twin', { name }) };
        return { tool: 'create_storeys_and_grid', args: { storeys: [{ name, elevation }], grid: null, building: refOf(row) } };
      }
      if (id === 'spaces') {
        const height = num(v.height, null);
        if (height !== null && (bad(height) || height <= 0)) return { error: t('model.structure.new.number') };
        // Without a list of rooms the write tools name them, the person's word for a room and its number (Rum 1, Rum 2 …).
        return { tool: 'create_spaces', args: { storey: refOf(row), rooms: null, height } };
      }
      const sp = spatialOf(id);
      if (sp) {
        if (!name) return { error: t('model.structure.new.noname') };
        if ((sp.cls === 'IfcBuilding' || sp.cls === 'IfcSite') && name.includes('/')) return { error: t('model.edit.building.slash') };
        // A place left empty is the row's own (the core's default), so that a part storey or a room lies where its parent lies.
        const at = blank(v.x) && blank(v.y) ? null : [num(v.x, 0), num(v.y, 0)];
        const elevation = blank(v.elevation) ? null : num(v.elevation, 0);
        const rotation = blank(v.rotation) ? null : num(v.rotation, 0, false);
        if ((at && bad(at[0], at[1])) || (elevation !== null && bad(elevation)) || (rotation !== null && bad(rotation))) return { error: t('model.structure.new.number') };
        // The class's PredefinedType (the core checks it against the schema), USERDEFINED with its kind in words (ObjectType).
        const predefined = String(v.predefined || '').trim().toUpperCase() || null;
        const objectType = predefined === 'USERDEFINED' ? String(v.object_type || '').trim() || null : null;
        if (predefined === 'USERDEFINED' && !objectType) return { error: t('model.structure.new.objecttype') };
        const usage = isFacilityPart(sp.cls) && USAGE.includes(String(v.usage || '').toUpperCase()) ? String(v.usage).toUpperCase() : null;
        return { tool: 'create_spatial', args: { ifc_class: sp.cls, parent: row.c === 'IfcProject' ? null : refOf(row), name, long_name: null, description: null,
          predefined_type: predefined, object_type: objectType, usage_type: usage, at, elevation, rotation } };
      }
      if (id === 'grid') {
        const xc = num(v.x_count, 1, false); const yc = num(v.y_count, 1, false); const xs = num(v.x_spacing, 0); const ys = num(v.y_spacing, 0);
        if (bad(xc, yc, xs, ys) || !Number.isInteger(xc) || !Number.isInteger(yc) || xc < 1 || yc < 1 || xc > 100 || yc > 100) return { error: t('model.structure.new.grid.counts') };
        if (xs <= 0 || ys <= 0) return { error: t('model.structure.new.grid.spacing') };
        const args = { name: name || t('model.structure.new.grid.default'), container: refOf(row), rectangular: { x_spacing: xs, x_count: xc, y_spacing: ys, y_count: yc } };
        // A grid in a building holds for its storeys (IfcRelReferencedInSpatialStructure); one on a storey is contained there already.
        const storeys = row.c === 'IfcBuilding' ? (o.storeys || []).map(refOf) : [];
        if (storeys.length) args.storeys = storeys;
        return { tool: 'create_grid', args };
      }
      if (id === 'railing') {
        // Along the stair's flights and landings, a part of it (catalogue 1.34.0): no path, place or turn of its own.
        const height = num(v.height, 0.9);
        if (bad(height) || height <= 0) return { error: t('model.structure.new.number') };
        const sides = ['both', 'left', 'right'].includes(v.sides) ? v.sides : 'both';
        const predefined = RAILING_TYPES.includes(v.predefined) ? v.predefined : null;
        return { tool: 'create_element', args: { ifc_class: 'IfcRailing', storey: null, predefined_type: predefined, object_type: null, name: name || null,
          at: null, z: null, rotation: null, shape: null, stair: null, part_of: refOf(row), host: null,
          railing: Object.assign({ path: null, sides, inset: null, height, rail: null, spacing: null, panel: null }, ...['start', 'end'].map((k) => (['floor', 'wall'].includes(v[k]) ? { [k]: v[k] } : {}))) } };
      }
      const part = elementOf(id);
      if (part) {
        const sx = num(v.section_x, NaN); const sy = num(v.section_y, NaN); const length = num(v.length, NaN);
        const x = num(v.x, 0); const y = num(v.y, 0); const z = num(v.z, 0); const rotation = num(v.rotation, 0, false);
        if (bad(sx, sy, length, x, y, z, rotation) || sx <= 0 || sy <= 0 || length <= 0) return { error: t('model.structure.new.number') };
        return { tool: 'create_element', args: { ifc_class: part.cls, storey: null, predefined_type: null, object_type: null, name: name || null,
          at: [x, y], z, rotation, shape: { profile: 'rectangle', x: sx, y: sy, depth: length, along: part.along }, stair: null, part_of: refOf(row), host: null } };
      }
      if (id === 'assembly') {
        const parts = takenOf(id, row, o.marked || [], o.schema || null);
        if (!parts.length) return { error: t('model.structure.new.assembly.none', { name: row.n || row.c }) };
        const kind = ASSEMBLY_TYPES.includes(v.kind) ? v.kind : null;
        const objectType = kind === 'USERDEFINED' ? String(v.object_type || '').trim() || null : null;
        if (kind === 'USERDEFINED' && !objectType) return { error: t('model.structure.new.objecttype') };
        return { tool: 'create_assembly', args: { ids: parts.map(refOf), name: name || null, predefined_type: kind, object_type: objectType, type_name: null } };
      }
      const made = groupOf(id);
      if (made) {
        if (!name) return { error: t('model.structure.new.noname') };
        const key = rules.schemaOf(o.schema || null);
        const members = takenOf(id, row, o.marked || [], o.schema || null);
        // IFC2X3's IfcGroup is grouped by exactly one IfcRelAssignsToGroup (IsGroupedBy [1:1]).
        if (!members.length && key === 'IFC2X3') return { error: t('model.structure.new.group.members') };
        const predefined = String(v.predefined || '').trim().toUpperCase() || null;
        const objectType = predefined === 'USERDEFINED' ? String(v.object_type || '').trim() || null : null;
        if (predefined === 'USERDEFINED' && !objectType) return { error: t('model.structure.new.objecttype') };
        const longName = GROUP_LONG.includes(made.cls) && key !== 'IFC2X3' ? String(v.long_name || '').trim() || null : null;
        // Under a building or a storey the group serves it (spatial); under a group it goes into it (parent).
        const spatial = PARENTS.has(classOf(row.c)) ? refOf(row) : null;
        return { tool: 'create_group', args: { ifc_class: made.cls, name, description: null, object_type: objectType, long_name: longName, predefined_type: predefined,
          ids: members.length ? members.map(refOf) : null, parent: spatial === null ? refOf(row) : null, spatial, origin_port: null } };
      }
      if (id === 'port') {
        if (!name) return { error: t('model.structure.new.noname') };
        const at = blank(v.x) && blank(v.y) && blank(v.z) ? null : [num(v.x, 0), num(v.y, 0), num(v.z, 0)];
        if (at && bad(...at)) return { error: t('model.structure.new.number') };
        const predefined = String(v.predefined || '').trim().toUpperCase() || null;
        const objectType = predefined === 'USERDEFINED' ? String(v.object_type || '').trim() || null : null;
        if (predefined === 'USERDEFINED' && !objectType) return { error: t('model.structure.new.objecttype') };
        return { tool: 'create_port', args: { element: refOf(row), name, flow_direction: FLOWS.includes(v.flow) ? v.flow : null, predefined_type: predefined,
          system_type: String(v.system_type || '').trim().toUpperCase() || null, object_type: objectType, at } };
      }
      if (id === 'connect') {
        const other = othersOf(row, o.ports || []).find((p) => String(p.id) === String(v.other));
        if (!other) return { error: t('model.structure.new.connect.none') };
        return { tool: 'connect_ports', args: { port: refOf(row), other: refOf(other), realizing_element: null, remove: null } };
      }
      if (id === 'join') {
        const parts = takenOf(id, row, o.marked || [], o.schema || null);
        if (!parts.length) return { error: joinNone(row, o.marked || [], o.schema || null) };
        return { tool: 'add_to_assembly', args: { whole: refOf(row), ids: parts.map(refOf) } };
      }
      if (id === 'roofslab' || id === 'landing') {
        // A rectangle over the storey's plane, its top at the height given (a sloping one's lowest edge), a part of the whole (G361).
        const x = num(v.x, 0); const y = num(v.y, 0); const w = num(v.width, NaN); const l = num(v.length, NaN); const th = num(v.thickness, NaN);
        if (bad(x, y, w, l, th) || w <= 0 || l <= 0 || th <= 0) return { error: t('model.structure.new.number') };
        const top = num(v.top, 0); const angle = id === 'roofslab' ? num(v.angle, 0, false) : 0;
        if (bad(top, angle) || angle < 0) return { error: t('model.structure.new.number') };
        return { tool: 'create_slab', args: Object.assign({ storey: null, outline: [[x, y], [x + w, y], [x + w, y + l], [x, y + l]], thickness: th, name: name || null,
          type: null, load_bearing: null, status: null, part_of: refOf(row) }, top ? { top } : {}, angle ? { slope: { direction: Number(v.toward) || 0, angle, rise: null, at: null } } : {}) };
      }
      if (id === 'members-zone' || id === 'members-system') {
        const group = String(row.n || '').trim();
        if (!group) return { error: t('model.structure.new.unknown') };
        const members = takenOf(id, row, o.marked || [], o.schema || null);
        if (!members.length) return { error: t(keyOf(id) + '.none', { name: group }) };
        // set_group finds the group by its kind and name and adds the members it lacks; null leaves its type and long name.
        return { tool: 'set_group', args: { kind: id === 'members-zone' ? 'zone' : 'system', name: group, ids: members.map(refOf), predefined_type: null, long_name: null } };
      }
      return { error: t('model.structure.new.unknown') };
    }

    /**
     * The form of a choice in the inspector: its few values and Lägg till, which makes the step in Ändringar (a default button, as
     * Ny våning's: the view's one primary button is Ändringar's).
     * @param {{choice: string, row: {c: string, n?: string, g?: string, id: any, children?: any[]}, storeys?: Array<{n?: string, g?: string, id: any}>,
     *   schema?: string|null, marked?: () => any[], ports?: () => any[], predefined?: (schema: string|null, cls: string) => Promise<string[]|null>,
     *   source?: {key: string, bytes: () => Promise<Uint8Array|null>},
     *   add: (name: string, args: any) => any, onDone?: () => void, onClose?: () => void}} options
     *   schema: the model's FILE_SCHEMA; marked: the objects marked in the model now (the tree's nodes); ports: the model's ports
     *   (portsOf), for a connection; predefined: a class's
     *   PredefinedType values (by default IFClite's tables, predefinedTypes); add: a step into Ändringar ({error} when refused, {pending}
     *   while the tools load); onDone: after the step is in
     * @returns {{el: HTMLElement, state: any, make: () => Promise<boolean>, destroy: () => void}}
     */
    function create(options) {
      const id = options.choice;
      const row = options.row;
      const sp = spatialOf(id);
      const part = elementOf(id);
      const group = groupOf(id);
      // The class whose PredefinedType the form offers: a spatial element's, a group's or a port's.
      const typed = sp ? sp.cls : group ? group.cls : id === 'port' ? 'IfcDistributionPort' : null;
      const s = { gone: false, error: '', speedUnit: /** @type {number|null} */ (null), types: /** @type {string[]|null} */ (null), systems: /** @type {string[]|null} */ (null),
        values: /** @type {Record<string, any>} */ ({ name: '', x: '0', y: '0', elevation: '0', rotation: '', height: '',
          predefined: '', object_type: '', usage: '', sides: 'both', kind: '', section_x: '', section_y: '', length: '', z: '0',
          x_count: '4', x_spacing: '6', y_count: '3', y_spacing: '6', long_name: '', flow: '', system_type: '', other: '', width: '', thickness: '' }) };
      if (id === 'grid') s.values.name = t('model.structure.new.grid.default');
      if (sp) Object.assign(s.values, { x: '', y: '', elevation: '' });
      if (id === 'railing') Object.assign(s.values, { height: '0.9', predefined: 'HANDRAIL' });
      if (part) Object.assign(s.values, part.values, { rotation: '0' });
      if (id === 'port') Object.assign(s.values, { x: '', y: '', z: '' });
      if (id === 'roofslab') Object.assign(s.values, { width: '4', length: '6', thickness: '0.25', top: '0', angle: '0', toward: '90' });
      if (id === 'landing') Object.assign(s.values, { width: '1.2', length: '1.2', thickness: '0.2', top: '0' });
      const marked = () => (options.marked ? options.marked() || [] : []);
      const ports = () => (options.ports ? options.ports() || [] : []);
      const others = id === 'connect' ? othersOf(row, ports()) : [];
      if (others.length) s.values.other = String(others[0].id);
      const el = h('div', { class: 'dm-stack-sm dm-field-rows', 'data-structure-new': id });
      // The class's type and usage in a box of their own, filled when IFClite's tables have come, without drawing the form anew.
      const typeBox = h('div', { class: 'dm-row-wrap', 'data-structure-new-types': '' });
      /** Whether the form makes a road part of a kind with design facts. */
      const designs = () => !!sp && D.has('ui/bearbeta/road-part-form') && D.require('data/road-parts').takes(sp.cls === 'IfcRoadPart' ? sp.cls : '', s.values.predefined);
      /** What one of the file's unit of speed is in metres a second, null when it names none (data/ifc-details roadparts). @type {Promise<number|null>} */
      const speedUnit = sp && sp.cls === 'IfcRoadPart' && options.source ? D.require('data/ifc-step').details('roadparts', options.source.key, options.source.bytes).then((/** @type {any} */ got) => got.speedUnit, (/** @type {any} */ err) => { D.log('structure-new', err); return null; }) : Promise.resolve(null);
      speedUnit.then((v) => { if (v !== null && !s.gone) { s.speedUnit = v; fillTypes(); } });
      /** Lägg till: the step made, or the refusal shown; a click while the tools load is made once they have come. */
      async function make() {
        if (placing) { await placing; if (s.gone) return false; }
        const step = stepFor(id, row, s.values, { storeys: options.storeys || [], marked: marked(), schema: options.schema || null, ports: ports() });
        if ('error' in step) { s.error = step.error; render(); return false; }
        const facts = designs() ? D.require('ui/bearbeta/road-part-form').stepOfNew(s.values, s.values.predefined, await speedUnit) : null;
        if (facts && 'error' in facts) { s.error = facts.error; render(); return false; }
        let out = options.add(step.tool, step.args) || {};
        if (out.pending && typeof out.pending.then === 'function') {
          s.error = String(out.error || ''); render();
          await out.pending.catch(() => null);
          if (s.gone) return false;
          out = options.add(step.tool, step.args) || {};
        }
        if (out.error) { s.error = D.has('ai/core-words') ? D.require('ai/core-words').wordsOf(String(out.error)) : String(out.error); render(); return false; }
        if (facts && out.ref) {
          const more = options.add('set_properties', facts.args(out.ref)) || {};
          // The part is there; its facts can be given again in Ändra.
          if (more.error) { s.error = D.has('ai/core-words') ? D.require('ai/core-words').wordsOf(String(more.error)) : String(more.error); render(); return false; }
        }
        s.error = '';
        if (options.onDone) options.onDone();
        return true;
      }
      /** A refusal is of the values as they were: it goes when one of them is changed. */
      const change = (key, v) => { if (s.values[key] === v) return; s.values[key] = v; s.error = ''; const x = el.querySelector('[data-structure-new-error]'); if (x) x.remove(); };
      const field = (key, label, attrs, measure = /** @type {any} */ (null)) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, inline: '', 'data-structure-new-field': key }, attrs || {})));
        input.value = String(s.values[key] === undefined ? '' : s.values[key]);
        if (measure) measureInput.wire(input, measure);
        const keep = () => { change(key, String(input.value === undefined || input.value === null ? '' : input.value)); };
        input.addEventListener('input', keep);
        input.addEventListener('change', keep);
        return input;
      };
      const metres = (key, label, tip) => field(key, label, { inputmode: 'decimal', title: tip }, { step: 0.1 });
      const choose = (key, label, tip, opts, then) => basic.select(label, opts, s.values[key], (x) => { change(key, x); if (then) then(); }, { inline: '', title: tip, 'data-structure-new-field': key });
      /**
       * The class's PredefinedType (with ObjectType for USERDEFINED), a facility part's UsageType and a port's system type (its
       * distribution system's PredefinedType), into the type box.
       */
      /** A PredefinedType in words with IFC's own in brackets, as the tree's rows have the words; the constant alone without any. */
      function kindLabel(cls, value) {
        const words = D.require('data/model-structure').kindWords(cls, value);
        return words && words !== value && !words.includes(value) ? `${words} (${value})` : words || value;
      }
      function fillTypes() {
        if (s.gone) return;
        const none = { value: '', label: t('model.edit.part.predefined.none') };
        const list = s.types || [];
        const systems = (s.systems || []).filter((x) => x !== 'USERDEFINED');
        replace(typeBox,
          list.length ? choose('predefined', t('model.structure.new.predefined'), t('model.structure.new.predefined.tip', { cls: typed || '' }), [none].concat(list.map((x) => ({ value: x, label: kindLabel(typed || '', x) }))), fillTypes) : null,
          s.values.predefined === 'USERDEFINED' ? field('object_type', t('model.structure.new.objecttype.label'), { title: t('model.structure.new.objecttype.tip') }) : null,
          systems.length ? choose('system_type', t('model.structure.new.port.system'), t('model.structure.new.port.system.tip'), [none].concat(systems.map((x) => ({ value: x, label: kindLabel('IfcDistributionSystem', x) })))) : null,
          // The design facts of a road part of a kind that has them (P-1947).
          ...(designs() ? D.require('ui/bearbeta/road-part-form').fields(s.speedUnit).map((f) => field(f.key, f.label, { title: f.tip, inputmode: f.type === 'number' ? 'decimal' : null })) : []),
          sp && isFacilityPart(sp.cls) ? choose('usage', t('model.structure.new.usage'), t('model.structure.new.usage.tip'), [none].concat(USAGE.map((x) => ({ value: x, label: t('model.structure.new.usage.' + x) })))) : null);
      }
      if (typed) {
        fillTypes();
        const ask = options.predefined || predefinedTypes;
        const failed = (err) => { D.log('structure-new', err); return []; };
        Promise.all([ask(options.schema || null, typed).catch(failed), id === 'port' ? ask(options.schema || null, 'IfcDistributionSystem').catch(failed) : Promise.resolve([])])
          .then(([list, systems]) => { s.types = list || []; s.systems = systems || []; fillTypes(); });
      }
      /** The form's rows of fields, each a row of its own (a help text alone). @returns {Array<HTMLElement[]|HTMLElement>} */
      function fields() {
        if (id === 'site' || id === 'building') {
          return [[field('name', t('model.structure.new.name'), { title: t('model.structure.new.' + id + '.name.tip') }),
            metres('x', t('model.structure.new.x'), t('model.structure.new.at.tip')), metres('y', t('model.structure.new.y'), t('model.structure.new.at.tip')),
            metres('elevation', t('model.structure.new.elevation'), t('model.structure.new.' + id + '.elevation.tip'))]];
        }
        if (id === 'storey') return [[field('name', t('model.structure.new.name'), { title: t('model.structure.new.storey.name.tip') }), metres('elevation', t('model.structure.new.elevation'), t('model.structure.new.storey.elevation.tip'))]];
        if (id === 'spaces') return [h('p', { class: 'dm-help dm-xs', text: t('model.structure.new.spaces.help') }), [metres('height', t('model.edit.space.height'), t('model.edit.space.height.tip'))]];
        if (sp) {
          // The name and the class's type first, then the place: left empty it is the row's own.
          return [[field('name', t('model.structure.new.name'), { title: t('model.structure.new.spatial.name.tip') })], typeBox,
            h('p', { class: 'dm-help dm-xs', 'data-structure-new-place': '', text: t('model.structure.new.spatial.place.help') }),
            [metres('x', t('model.structure.new.x'), t('model.structure.new.spatial.at.tip')), metres('y', t('model.structure.new.y'), t('model.structure.new.spatial.at.tip')),
              metres('elevation', t('model.structure.new.elevation'), t('model.structure.new.spatial.elevation.tip')),
              field('rotation', t('model.structure.new.rotation'), { inputmode: 'decimal', title: t('model.structure.new.spatial.rotation.tip') }, { step: 1, length: false })]];
        }
        if (id === 'railing') {
          return [h('p', { class: 'dm-help dm-xs', text: t('model.structure.new.railing.help') }),
            [field('name', t('model.structure.new.name'), { title: t('model.structure.new.part.name.tip') }),
              choose('predefined', t('model.edit.part.predefined'), t('model.edit.part.predefined.tip'), RAILING_TYPES.map((x) => ({ value: x, label: t('model.edit.railing.kind.' + x) }))),
              choose('sides', t('model.edit.stair.rail'), t('model.edit.stair.rail.tip'), ['both', 'left', 'right'].map((x) => ({ value: x, label: t('model.edit.stair.rail.' + x) }))),
              metres('height', t('model.edit.stair.railheight'), t('model.edit.stair.railheight.tip')),
              ...['start', 'end'].map((k) => choose(k, t('model.edit.stair.rail' + k), t(`model.edit.stair.rail${k}.tip`), [{ value: '', label: t('model.structure.new.railing.end.none') }].concat(['open', 'floor', 'wall'].map((x) => ({ value: x, label: t('model.edit.railing.wall.ends.' + x) })))))]];
        }
        if (part) {
          return [[field('name', t('model.structure.new.name'), { title: t('model.structure.new.part.name.tip') }),
            metres('section_x', t('model.structure.new.section_x'), t('model.structure.new.section_x.tip')), metres('section_y', t('model.structure.new.section_y'), t('model.structure.new.section_y.tip')),
            metres('length', t('model.structure.new.length'), t('model.structure.new.length.' + part.along + '.tip'))],
          h('p', { class: 'dm-help dm-xs', text: t('model.structure.new.part.place.' + part.along, { what: t('model.structure.new.part.place.of.' + (['IfcColumn', 'IfcPlate'].includes(part.cls) ? part.cls : 'other')) }) }),
          [metres('x', t('model.structure.new.x'), t('model.structure.new.part.at.tip')), metres('y', t('model.structure.new.y'), t('model.structure.new.part.at.tip')),
            metres('z', t('model.structure.new.z'), t('model.structure.new.part.z.tip')),
            field('rotation', t('model.structure.new.rotation'), { inputmode: 'decimal', title: t('model.structure.new.part.rotation.tip') }, { step: 1, length: false })]];
        }
        if (id === 'assembly') {
          const n = takenOf(id, row, marked(), options.schema || null).length;
          return [h('p', { class: 'dm-help dm-xs', 'data-structure-new-taken': String(n), text: t('model.structure.new.assembly.help', { n, name: row.n || row.c }) }),
            [field('name', t('model.structure.new.name'), { title: t('model.structure.new.assembly.name.tip') }),
              choose('kind', t('model.edit.assembly.type'), t('model.edit.assembly.type.tip'), [{ value: '', label: t('model.edit.assembly.type.none') }].concat(ASSEMBLY_TYPES.map((x) => ({ value: x, label: t('model.edit.assembly.type.' + x) }))), render),
              s.values.kind === 'USERDEFINED' ? field('object_type', t('model.edit.assembly.object_type'), { title: t('model.structure.new.objecttype.tip') }) : null].filter(Boolean)];
        }
        if (id === 'members-zone' || id === 'members-system') {
          const n = takenOf(id, row, marked(), options.schema || null).length;
          return [h('p', { class: 'dm-help dm-xs', 'data-structure-new-taken': String(n), text: t(keyOf(id) + '.help', { n, name: row.n || row.c }) })];
        }
        if (group) {
          const n = takenOf(id, row, marked(), options.schema || null).length;
          const long = GROUP_LONG.includes(group.cls) && rules.schemaOf(options.schema || null) !== 'IFC2X3';
          return [[field('name', t('model.structure.new.name'), { title: t('model.structure.new.group.name.tip') }),
            long ? field('long_name', t('model.structure.new.group.long'), { title: t('model.structure.new.group.long.tip') }) : null].filter(Boolean), typeBox,
          h('p', { class: 'dm-help dm-xs', 'data-structure-new-taken': String(n), text: n ? t('model.structure.new.group.help', { n, cls: group.cls }) : t('model.structure.new.group.help.none') })];
        }
        if (id === 'port') {
          return [[field('name', t('model.structure.new.name'), { title: t('model.structure.new.port.name.tip') }),
            choose('flow', t('model.structure.new.port.flow'), t('model.structure.new.port.flow.tip'), [{ value: '', label: t('model.edit.part.predefined.none') }].concat(FLOWS.map((x) => ({ value: x, label: t('model.structure.new.port.flow.' + x) }))))],
          typeBox, h('p', { class: 'dm-help dm-xs', text: t('model.structure.new.port.place') }),
          [metres('x', t('model.structure.new.x'), t('model.structure.new.port.at.tip')), metres('y', t('model.structure.new.y'), t('model.structure.new.port.at.tip')),
            metres('z', t('model.structure.new.z.own'), t('model.structure.new.port.at.tip'))]];
        }
        if (id === 'connect') {
          if (!others.length) return [h('p', { class: 'dm-help dm-xs', 'data-structure-new-taken': '0', text: t('model.structure.new.connect.none') })];
          return [h('p', { class: 'dm-help dm-xs', 'data-structure-new-taken': String(others.length), text: t('model.structure.new.connect.help') }),
            [choose('other', t('model.structure.new.connect.other'), t('model.structure.new.connect.other.tip'),
              others.map((p) => ({ value: String(p.id), label: portLabel(p) })))]];
        }
        if (id === 'join') {
          const n = takenOf(id, row, marked(), options.schema || null).length;
          return [h('p', { class: 'dm-help dm-xs', 'data-structure-new-taken': String(n), text: n ? t('model.structure.new.join.help', { n, name: row.n || row.c }) : joinNone(row, marked(), options.schema || null) })];
        }
        if (id === 'roofslab' || id === 'landing') {
          const roof = id === 'roofslab';
          return [h('p', { class: 'dm-help dm-xs', text: t(roof ? 'model.structure.new.slab.help.roof' : 'model.structure.new.slab.help') }),
            [field('name', t('model.structure.new.name'), { title: t('model.structure.new.part.name.tip') }),
              metres('x', t('model.structure.new.x'), t('model.structure.new.part.at.tip')), metres('y', t('model.structure.new.y'), t('model.structure.new.part.at.tip'))],
            [metres('width', t('model.structure.new.slab.width'), t('model.structure.new.slab.width.tip')), metres('length', t('model.structure.new.slab.length'), t('model.structure.new.slab.length.tip')),
              metres('thickness', t('model.structure.new.slab.thickness'), t('model.structure.new.slab.thickness.tip'))],
            [metres('top', t('model.structure.new.slab.top'), t(roof ? 'model.structure.new.slab.top.roof.tip' : 'model.structure.new.slab.top.tip')),
              roof ? field('angle', t('model.structure.new.slab.angle'), { inputmode: 'decimal', title: t('model.structure.new.slab.angle.tip') }, { step: 1, length: false }) : null,
              roof ? choose('toward', t('model.structure.new.slab.toward'), t('model.structure.new.slab.toward.tip'), ['0', '90', '180', '270'].map((x) => ({ value: x, label: t('model.structure.new.slab.toward.' + x) }))) : null].filter(Boolean)];
        }
        return [[field('name', t('model.structure.new.name'), { title: t('model.structure.new.grid.name.tip') }),
          field('x_count', t('model.structure.new.grid.x_count'), { type: 'number', step: '1', min: '1', max: '100', title: t('model.structure.new.grid.x_count.tip') }),
          metres('x_spacing', t('model.structure.new.grid.x_spacing'), t('model.structure.new.grid.x_spacing.tip')),
          field('y_count', t('model.structure.new.grid.y_count'), { type: 'number', step: '1', min: '1', max: '100', title: t('model.structure.new.grid.y_count.tip') }),
          metres('y_spacing', t('model.structure.new.grid.y_spacing'), t('model.structure.new.grid.y_spacing.tip'))]];
      }
      function render() {
        if (s.gone) return;
        const under = row.n || row.c;
        // The heading names the row it goes under; in the inspector it heads the section (ui/bearbeta/inspector-sections fromCard).
        replace(el,
          h('h4', { text: sp ? t('model.structure.new.spatial.title', { what: wordsOf(id).label.replace(/\s*…$/, ''), name: under }) : t(keyOf(id) + '.title', { name: under }) }),
          ...fields().map((x) => (Array.isArray(x) ? h('div', { class: 'dm-row-wrap' }, x) : x)),
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('model.structure.new.add'), icon: 'plus', size: 'sm', title: t('model.structure.new.add.tip', { tool: toolOf(id) }), 'data-structure-new-add': '',
              onClick: () => { make().catch((err) => D.require('ui/overlays').failed(null, err)); } }),
            basic.button({ label: t('common.cancel'), size: 'sm', variant: 'ghost', title: t('model.structure.new.cancel.tip'), 'data-structure-new-cancel': '', onClick: () => { if (options.onClose) options.onClose(); } })),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-structure-new-error': '', text: s.error }) : null);
      }
      render();
      /** A part is proposed where its whole stands, not in the storey's origin; what the person has written meanwhile stays. */
      const placing = part && options.standOf ? Promise.resolve(options.standOf(row)).then((/** @type {any} */ at) => {
        if (!at || s.gone) return;
        const [x, y] = part.along === 'z' ? at.middle : at.start;
        for (const [key, v] of Object.entries({ x, y, z: at.z, rotation: at.rotation })) if (s.values[key] === '0') { s.values[key] = String(v); const input = /** @type {any} */ (el.querySelector(`[data-structure-new-field="${key}"]`)); if (input) input.value = s.values[key]; }
      }).catch((/** @type {any} */ err) => D.log('structure-new', err)) : null;
      /** What is marked has changed: the count follows, and a refusal for want of it goes. */
      function sync() {
        const x = el.querySelector('[data-structure-new-taken]');
        if (x && id !== 'connect' && Number(x.getAttribute('data-structure-new-taken')) !== takenOf(id, row, marked(), options.schema || null).length) { s.error = ''; render(); }
      }
      return { el, state: s, make, sync, destroy: () => { s.gone = true; el.remove(); } };
    }

    return { CHOICES, SPATIAL, PARTS, GROUPS, FLOWS, ASSEMBLY_TYPES, USAGE, portLabel, choicesFor, stepFor, takenOf, membersFor, portsOf, takes, typesIn, predefinedTypes, wordsOf, create };
  });
})();
