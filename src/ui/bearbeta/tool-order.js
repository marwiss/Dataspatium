// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The order of the modelling tools (P-943, B-246): how Bygg and Ändra are grouped, which tools an element of each class gets first
 * in the bar and which under Fler alternativ, and the buttons of them. The same for 3D and 2D, since both ask here.
 *
 * It knows no view and no mode: what is chosen, what a tool looks like and what a press does are given to it, so that another view
 * or mode can have the same order. Names are ui/bearbeta/model-tools' tools and panels.
 *
 * WAYS are the ways into something chosen, to work within it alone: Redigera form (`shape`) now. They stand first in the bar with
 * their name written, and `inside` makes the bar while one is on: its name pressed, its own buttons and Klar, the way out. Another
 * way in, such as working within an assembly, is a name in WAYS and an `inside` of its own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/tool-order', ['ui/base', 'ui/basic', 'ui/menu'], (base, basic, _menu) => {
    const { h, t } = base;
    const WAYS = ['shape'];
    /** Bygg, by what one builds, the commonest first; each section is [key, tools]. */
    const BUILD = [
      ['walls', ['wall', 'door', 'window', 'curtain_wall', 'recess']],
      ['slabs', ['slab', 'roof', 'slabhole', 'dormer']],
      ['rooms', ['space', 'roomoutline', 'separator', 'flat', 'grossarea']],
      ['stairs', ['stair', 'railing', 'ramp']],
      ['finishes', ['covering', 'trim', 'fitout']],
      ['frame', ['column', 'beam', 'footing', 'framing', 'portal', 'analysis']],
      ['guides', ['grid', 'guideline']],
      ['services', ['pipe', 'fitting', 'insulate', 'servicespace', 'devices']],
      ['whole', ['house', 'building', 'copybuilding', 'existing', 'volumeparts']],
      ['site', ['terrain', 'ground', 'cutterrain', 'propertyline', 'boreholes']],
      ['rebar', ['rebar', 'stirrups']],
      ['lines', ['alignment', 'sweep', 'junction', 'along', 'swept', 'sleepers', 'turnout', 'roadsign', 'splitalong', 'lineredraw', 'roadmark', 'spaceline', 'survey']],
      ['any', ['anyclass', 'placetype', 'copyin', 'flatin']],
    ];
    /** Lägg till's two tabs (F878 a): the roads and the ground, and all the rest, which are the buildings. */
    const LAND = ['site', 'lines'];
    const tabOf = (/** @type {string} */ section) => (LAND.includes(section) ? 'land' : 'building');
    const ON_LAND = /^Ifc(Alignment|Road|RoadPart|Railway|RailwayPart|Course|Pavement|Kerb|Rail|TrackElement|EarthworksCut|EarthworksFill|EarthworksElement|ReinforcedSoil|GeographicElement|Borehole|Geomodel|Geoslice|GeotechnicalStratum|SolidStratum|VoidStratum|WaterStratum)$/i;
    const BUILT = /^Ifc(Wall|WallStandardCase|WallElementedCase|CurtainWall|Slab|SlabStandardCase|SlabElementedCase|Roof|Door|DoorStandardCase|Window|WindowStandardCase|Column|ColumnStandardCase|Beam|BeamStandardCase|Member|MemberStandardCase|Plate|PlateStandardCase|Stair|StairFlight|Ramp|RampFlight|Space|Covering|Footing|Pile|DeepFoundation|Furniture|FurnishingElement|SystemFurnitureElement|SanitaryTerminal|Bridge|BridgePart|MarineFacility|MarinePart|(Pipe|Duct|Cable|CableCarrier|Flow)(Segment|Fitting)|\w+Terminal)$/i;
    /** The tab Lägg till opens on: the roads' and the ground's only where the model has nothing else. @param {string[]} classes the IFC classes of the model @returns {'building'|'land'} */
    const opensOn = (classes) => (classes.some((x) => ON_LAND.test(x)) && !classes.some((x) => BUILT.test(x)) ? 'land' : 'building');
    /** Ändra: what any element takes, what walls take, what doors and windows take, and the information. */
    const MODIFY = [
      ['transform', ['move', 'copy', 'rotate', 'mirror', 'array', 'delete']],
      ['walls', ['ends', 'join', 'split', 'merge', 'extend', 'align', 'flip', 'clip', 'layerparts']],
      ['openings', ['reseat', 'turn', 'symbols']],
      ['info', ['batch', 'totype', 'assembly', 'refit', 'repair']],
      ['phases', ['phases']],
    ];
    /** Måttsätt vägg has its button beside Mät, so a wall's own tools leave it out: not twice in Fler alternativ when the bar folds. */
    const MEASURE = [['measure', ['measure', 'walldims']]];
    /** The tools whose elements have a status of their own: the one chosen for what is drawn is said while one of them is on (P-2545). */
    const MAKING = ['wall', 'door', 'window', 'curtain_wall', 'recess', 'slab', 'roof', 'slabhole', 'dormer', 'stair', 'railing', 'ramp', 'covering', 'trim', 'fitout', 'column', 'beam', 'footing', 'portal', 'pipe', 'fitting', 'devices', 'rebar', 'stirrups', 'roadsign', 'placetype', 'copy', 'array'];
    const makes = (/** @type {string} */ name) => MAKING.includes(name);
    /** The menus [group, sections], without the tools `missing` names. @param {string[]} missing @returns {Array<[string, Array<[string, string[]]>]>} */
    const menus = (missing) => /** @type {any} */ ([['build', BUILD], ['modify', MODIFY], ['measure', MEASURE]]
      .map(([group, list]) => [group, /** @type {any[]} */ (list).map(([key, names]) => [key, names.filter((n) => !missing.includes(n))]).filter(([, names]) => names.length)]));

    /** The installations' equipment, which is served and tended (Betjäningsutrymme). */
    const SERVED = /^Ifc(UnitaryEquipment|Fan|Pump|Boiler|Chiller|Coil|Filter|AirToAirHeatRecovery|CoolingTower|Compressor|Tank|HeatExchanger|Humidifier|Burner|Condenser|Evaporator|ElectricDistributionBoard|DistributionBoard|Transformer|ElectricGenerator|ElectricFlowStorageDevice|FlowMeter|FlowController|FlowMovingDevice|FlowStorageDevice|FlowTreatmentDevice|EnergyConversionDevice|Valve|Damper|Interceptor)$/;
    /** What every other class gets. */
    const OTHER = [['move', 'copy', 'rotate', 'delete'], ['mirror', 'array', 'clip', 'assembly', 'totype']];
    /**
     * What an element chosen alone gets, by its class: `first` in the bar in order, `rest` under Fler alternativ. The first that
     * fits counts. A door is neither turned nor mirrored without its wall, which the core refuses.
     */
    const CLASSES = [
      [/^IfcWall/, ['ends', 'split', 'flip', 'extend', 'move', 'copy', 'delete'],
        ['door', 'window', 'recess', 'join', 'merge', 'align', 'clip', 'rotate', 'mirror', 'array', 'covering', 'framing', 'layerparts', 'footing', 'totype']],
      [/^Ifc(Door|Window)/, ['reseat', 'turn', 'copy', 'delete'], ['move', 'symbols', 'totype']],
      [/^IfcOpening/, ['reseat', 'copy', 'delete'], ['move']],
      [/^IfcRoof/, ['dormer', 'slabhole', 'move', 'copy', 'delete'], ['rotate', 'mirror', 'array', 'clip', 'totype']],
      [/^IfcSlab/, ['slabhole', 'split', 'move', 'copy', 'delete'], ['rotate', 'mirror', 'array', 'covering', 'refit', 'clip', 'layerparts', 'totype']],
      [/^IfcStair/, ['slabhole', 'railing', 'move', 'copy', 'delete'], ['rotate', 'mirror', 'array', 'totype']],
      [/^IfcRamp/, ['railing', 'move', 'copy', 'delete'], ['rotate', 'mirror', 'array', 'totype']],
      [/^IfcSpace$/, ['covering', 'refit', 'separator', 'delete'], ['flat', 'trim', 'fitout', 'move', 'copy', 'rotate', 'mirror', 'array']],
      [/^Ifc(Column|Beam|Member|Pile)/, ['move', 'copy', 'array', 'rotate', 'delete'], ['mirror', 'clip', 'stirrups', 'assembly', 'totype']],
      [/^IfcFooting/, ['move', 'copy', 'delete'], ['rotate', 'mirror', 'array', 'stirrups', 'totype']],
      [/^Ifc(Pipe|Duct|CableCarrier|Cable|Flow)(Segment|Fitting)/, ['fitting', 'move', 'copy', 'delete'], ['insulate', 'rotate', 'mirror', 'array', 'totype']],
      [SERVED, ['move', 'copy', 'rotate', 'delete'], ['fitting', 'servicespace', 'mirror', 'array', 'clip', 'assembly', 'totype']],
      // What the installations end in: Rördelar's Portar gives it the ports it lacks.
      [/^Ifc(\w*Terminal|\w*Appliance|Outlet|LightFixture|Lamp|SpaceHeater|SwitchingDevice|ProtectiveDevice|JunctionBox|Sensor|Alarm|Actuator|Controller)$/, OTHER[0], ['fitting', ...OTHER[1]]],
      // What lies along a road's line is cut into stretches there.
      [/^Ifc(Course|Pavement|Kerb|Rail|EarthworksFill|ReinforcedSoil)$/, ['splitalong', 'move', 'copy', 'delete'], ['rotate', 'mirror', 'array', 'clip', 'assembly', 'totype']],
      [/^IfcRailing$/, OTHER[0], ['splitalong', ...OTHER[1]]],
      [/^IfcGeographicElement/, ['ground', 'cutterrain', 'delete'], ['move', 'copy', 'rotate', 'mirror', 'array']],
      [/^IfcBuildingElementProxy/, ['volumeparts', 'move', 'copy', 'rotate', 'delete'], ['mirror', 'array', 'clip', 'totype']],
      [/^IfcCovering/, ['refit', 'move', 'copy', 'delete'], ['rotate', 'mirror', 'array', 'totype']],
      [/^IfcElementAssembly/, ['assembly', 'totype', 'move', 'copy', 'rotate', 'delete'], ['mirror', 'array']],
    ];
    /** Several marked: what they share, and for walls, openings and rooms alone their own first. */
    const MANY = [
      [/^IfcWall/, ['join', 'extend'], ['align', 'clip', 'covering', 'layerparts', 'footing']],
      [/^IfcSlab/, [], ['covering', 'layerparts']],
      [/^Ifc(Door|Window)/, ['turn'], ['symbols'], ['rotate', 'mirror', 'array', 'assembly']],
      [/^IfcSpace$/, ['covering', 'refit'], [], ['assembly']],
      [/^Ifc(Pipe|Duct|Flow)(Segment|Fitting)$/, [], ['insulate']],
    ];

    /** The tools that the core has no operation for, which model-tools says at start. */ let lacking = /** @type {string[]} */ ([]);
    const there = (/** @type {string[]} */ names) => names.filter((n) => !lacking.includes(n));
    /** @param {string[]} names */ const lacks = (names) => { lacking = names.slice(); };

    /**
     * An element's tools. A project, a site, a building or a storey (chosen in Struktur, B-193) has none: moving or removing it with
     * what it holds is not offered. An annotation can only be removed, and a dimension moved and copied by its points (P-477, P-651).
     * @param {{type?: string, form?: boolean, points?: number[][]|null}|null} one @param {boolean} shape whether Redigera form takes it
     * @returns {{first: string[], rest: string[]}}
     */
    function forOne(one, shape) {
      const type = String((one && one.type) || '');
      if (!one || /^Ifc(Project|ProjectLibrary|Site|Building|BuildingStorey|Facility|FacilityPart|Bridge|Road|Railway|MarineFacility)$/i.test(type)) return { first: [], rest: [] };
      if (/^IfcAnnotation$/i.test(type)) return { first: one.points ? ['move', 'copy', 'delete'] : ['delete'], rest: [] };
      const own = CLASSES.find(([re]) => new RegExp(/** @type {RegExp} */ (re).source, 'i').test(type));
      const [first, rest] = /** @type {string[][]} */ (own ? own.slice(1) : OTHER).map(there);
      return { first: (shape ? ['shape'] : []).concat(first), rest: rest.slice() };
    }
    /** The tools of several elements by their classes ('' where one is not known). @param {string[]} types @returns {{first: string[], rest: string[]}} */
    function forMany(types) {
      const own = types.length ? MANY.find(([re]) => types.every((x) => /** @type {RegExp} */ (re).test(x))) : null;
      const [first, rest, not] = /** @type {string[][]} */ (own ? own.slice(1).map(there) : [[], []]);
      const all = rest.concat(['rotate', 'mirror', 'array', 'assembly', 'phases']).filter((n) => !(not || []).includes(n));
      return { first: first.concat(['move', 'copy', 'batch', 'delete']), rest: all };
    }

    /**
     * The bar's group of what is chosen: its first tools as buttons, the rest in a menu that the view bar lists in its one Fler
     * alternativ (`data-bar-more`; on its own where the strip stands in no bar).
     * @param {{order: {first: string[], rest: string[]}, label: string, mark: string, button: (name: string) => any, item: (name: string) => any, after?: any[]}} o
     *   button: a tool's button; item: its menu item; after: what stands after the buttons @returns {HTMLElement|null}
     */
    function group(o) {
      if (!o.order.first.length) return null;
      const more = /** @type {any} */ (o.order.rest.length ? h('dm-menu-button', { label: t('common.more'), icon: 'more-horizontal', 'icon-only': true, size: 'sm', variant: 'ghost', title: o.label, 'data-bar-more': '', 'data-model-own-more': '' }) : null);
      if (more) more.items = () => [{ id: 'section:own', separator: true, label: o.label }].concat(o.order.rest.map(o.item));
      return h('div', { class: 'dm-model-tools-group', role: 'group', 'aria-label': o.label, 'data-model-tools-own': o.mark }, ...o.order.first.map(o.button), more, ...(o.after || []));
    }
    /** What a way in's button has beside a tool's: its name written while the bar has room, folded last. @param {string} name */
    const wayAttrs = (name) => (WAYS.includes(name) ? { short: t('model.edit.tool.' + name), 'data-model-way': name } : {});
    /**
     * The bar while one works within something: the way's name, pressed, its buttons, and Klar, both of which lead out.
     * @param {{name: string, icon: string, tip: string, done: string, leave: () => void, buttons?: any[], doneAttrs?: Record<string, any>}} o @returns {HTMLElement}
     */
    function inside(o) {
      const label = t('model.edit.tool.' + o.name);
      const worded = (more) => Object.assign({ 'icon-only': true, size: 'sm', 'data-bar-overflow': '', onClick: o.leave }, more);
      return h('div', { class: 'dm-model-tools-group', role: 'group', 'aria-label': label, 'data-model-tools-own': o.name },
        basic.button(worded({ label, icon: o.icon, variant: 'ghost', pressed: 'true', title: o.tip, 'data-model-own-tool': o.name, ...wayAttrs(o.name) })),
        ...(o.buttons || []),
        basic.button(worded({ label: t('model.edit.finish'), short: t('model.edit.finish'), icon: 'check', title: o.done, 'data-model-way-out': o.name, ...(o.doneAttrs || {}) })));
    }
    return { WAYS, makes, lacks, menus, tabOf, opensOn, forOne, forMany, group, wayAttrs, inside };
  });
})();
