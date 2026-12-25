// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Seven rooms of 4 × 5 × 2.6 m a hundred metres apart (P-1614), whose cooling can be counted by hand, in IFC2X3, IFC4 and IFC4X3: one without
 * windows, one with a window of 2 × 1.2 m to the south, one with it to the north, one to the south behind a tall screen, one to the south
 * whose glass does not say its solar factor, one whose outer wall does not say its U-value and which is bounded by a window without a shape, and one without a shape. The people come
 * from the zone, the lighting and the design day's temperature from the building. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/cooling-rooms', [], () => {
    const WALL = "'Ytterv\\X2\\00E4\\X0\\gg'"; const WINDOW = "'F\\X2\\00F6\\X0\\nster'"; const SCREEN = "'Sk\\X2\\00E4\\X0\\rm'";
    /**
     * @param {string} [schema] IFC2X3, IFC4 or IFC4X3_ADD2 @param {{astray?: boolean, loads?: boolean, hourly?: boolean}} [more] astray: a window without a shape that no room bounds; loads: IFC2X3's own heat loads
     *   on the first two rooms; hourly: the first room's air as 36 m³/h with a unit of its own
     * @returns {{text: string, rooms: Record<string, number>}} */
    function make(schema = 'IFC4', more = {}) {
      const old = schema === 'IFC2X3'; const new43 = schema === 'IFC4X3_ADD2'; /** @type {string[]} */ const lines = []; let next = 1; let g = 1;
      const add = (/** @type {string} */ s) => { const id = next++; lines.push(`#${id}=${s};`); return id; };
      const G = () => `'${('0Kylrum' + String(g++).padStart(15, '0')).slice(0, 22)}'`;
      const list = (/** @type {number[]} */ ids) => '(' + ids.map((i) => '#' + i).join(',') + ')'; const n = (/** @type {number} */ v) => v.toFixed(3);
      const org = add("IFCORGANIZATION($,'Prov',$,$,$)"); const person = add("IFCPERSON($,'Prov',$,$,$,$,$,$)"); const who = add(`IFCPERSONANDORGANIZATION(#${person},#${org},$)`);
      const app = add(`IFCAPPLICATION(#${org},'1','Prov','prov')`); const H = '#' + add(`IFCOWNERHISTORY(#${who},#${app},$,.ADDED.,1797992996,$,$,1797992996)`);
      const origin = add('IFCCARTESIANPOINT((0.,0.,0.))'); const world = add(`IFCAXIS2PLACEMENT3D(#${origin},$,$)`); const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${world},$)`); const up = add('IFCDIRECTION((0.,0.,1.))');
      const kinds = [['LENGTHUNIT', 'METRE'], ['AREAUNIT', 'SQUARE_METRE'], ['VOLUMEUNIT', 'CUBIC_METRE'], ['POWERUNIT', 'WATT'], ['THERMODYNAMICTEMPERATUREUNIT', 'KELVIN']];
      const units = add(`IFCUNITASSIGNMENT(${list(kinds.map(([kind, name]) => add(`IFCSIUNIT(*,.${kind}.,$,.${name}.)`)))})`);
      const place = (x = 0, y = 0, z = 0) => { const point = add(`IFCCARTESIANPOINT((${n(x)},${n(y)},${n(z)}))`); const axis = add(`IFCAXIS2PLACEMENT3D(#${point},$,$)`); return add(`IFCLOCALPLACEMENT($,#${axis})`); };
      /** The placement and the shape of a box from one corner to the other. @param {number[]} a @param {number[]} b */
      const box = (a, b) => {
        const point = add('IFCCARTESIANPOINT((0.,0.))'); const mid = add(`IFCAXIS2PLACEMENT2D(#${point},$)`); const profile = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${mid},${n(b[0] - a[0])},${n(b[1] - a[1])})`);
        const solid = add(`IFCEXTRUDEDAREASOLID(#${profile},#${world},#${up},${n(b[2] - a[2])})`); const body = add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${solid}))`); const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${body}))`);
        return `#${place((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2])},#${shape}`;
      };
      const sets = (/** @type {number[]} */ ids, /** @type {string} */ name, /** @type {Record<string, string>} */ values) => {
        const props = Object.entries(values).map(([key, v]) => add(`IFCPROPERTYSINGLEVALUE('${key}',$,${v},$)`)); const set = add(`IFCPROPERTYSET(${G()},${H},'${name}',$,${list(props)})`); return add(`IFCRELDEFINESBYPROPERTIES(${G()},${H},$,$,${list(ids)},#${set})`);
      };
      const parts = (/** @type {number} */ whole, /** @type {number[]} */ ids) => add(`IFCRELAGGREGATES(${G()},${H},$,$,#${whole},${list(ids)})`);
      const project = add(`IFCPROJECT(${G()},${H},'Kylrum',$,$,$,$,(#${ctx}),#${units})`); const site = add(`IFCSITE(${G()},${H},'Tomt',$,$,#${place()},$,$,.ELEMENT.,(59,19,48),(18,3,36),0.,$,$)`);
      const building = add(`IFCBUILDING(${G()},${H},'Hus',$,$,#${place()},$,$,.ELEMENT.,$,$,$)`); const storey = add(`IFCBUILDINGSTOREY(${G()},${H},'Plan 1',$,$,#${place()},$,$,.ELEMENT.,0.)`);
      parts(project, [site]); parts(site, [building]); parts(building, [storey]);
      /** @type {Record<string, number>} */ const rooms = {}; /** @type {number[]} */ const inside = []; /** @type {number[]} */ const outer = [];
      const room = (/** @type {string} */ key, /** @type {string} */ name, /** @type {string} */ faces, /** @type {any} */ more = {}) => {
        const i = Object.keys(rooms).length; const x = i * 100; const shape = more.bare ? `#${place(x)},$` : box([x, 0, 0], [x + 4, 5, 2.6]);
        rooms[key] = add(`IFCSPACE(${G()},${H},'${i + 1}',$,$,${shape},'${name}',.ELEMENT.,.INTERNAL.,$)`); if (!faces) return;
        // The window stands at the outer face of the wall, so that the wall itself shades nothing.
        const y = faces === 'south' ? [-0.2, 0, -0.2, -0.1] : [5, 5.2, 5.1, 5.2];
        const walls = [[0, 4, 0, 0.9], [0, 4, 2.1, 2.6], [0, 1, 0.9, 2.1], [3, 4, 0.9, 2.1]].map(([a, b, lo, hi]) => add(`IFCWALL(${G()},${H},${WALL},$,$,${box([x + a, y[0], lo], [x + b, y[1], hi])},$${old ? '' : ',.STANDARD.'})`));
        inside.push(...walls); if (more.noU) sets(walls, 'Pset_WallCommon', { IsExternal: 'IFCBOOLEAN(.T.)' }); else outer.push(...walls);
        const pane = add(`IFCWINDOW(${G()},${H},${WINDOW},$,$,${box([x + 1, y[2], 0.9], [x + 3, y[3], 2.1])},$,1.2,2.${old ? '' : ',.WINDOW.,.SINGLE_PANEL.,$'})`); inside.push(pane);
        sets([pane], 'Pset_WindowCommon', { IsExternal: 'IFCBOOLEAN(.T.)', ThermalTransmittance: 'IFCTHERMALTRANSMITTANCEMEASURE(1.2)', GlazingAreaFraction: 'IFCPOSITIVERATIOMEASURE(0.8)' });
        if (!more.noG) sets([pane], 'Pset_DoorWindowGlazingType', { SolarHeatGainTransmittance: old ? 'IFCPOSITIVERATIOMEASURE(0.5)' : 'IFCNORMALISEDRATIOMEASURE(0.5)' });
        if (more.noU) { const blank = add(`IFCWINDOW(${G()},${H},${WINDOW},$,$,#${place(x)},$,$,1.2,2.${old ? '' : ',.WINDOW.,.SINGLE_PANEL.,$'})`); inside.push(blank); add(`IFCRELSPACEBOUNDARY(${G()},${H},$,$,#${rooms[key]},#${blank},$,.PHYSICAL.,.EXTERNAL.)`); }
        if (more.screen) inside.push(add(`${old ? 'IFCBUILDINGELEMENTPROXY' : 'IFCSHADINGDEVICE'}(${G()},${H},${SCREEN},$,${SCREEN},${box([x - 18, -1.4, 0], [x + 22, -1.2, 30])},$,${old ? '$' : '.USERDEFINED.'})`));
      };
      room('inner', 'Inre', ''); room('south', 'S\\X2\\00F6\\X0\\der', 'south'); room('north', 'Norr', 'north'); room('shaded', 'Skugga', 'south', { screen: true });
      room('noG', 'Utan g', 'south', { noG: true }); room('noU', 'Utan U', 'south', { noU: true }); room('bare', 'Utan form', '', { bare: true });
      sets(outer, 'Pset_WallCommon', { IsExternal: 'IFCBOOLEAN(.T.)', ThermalTransmittance: 'IFCTHERMALTRANSMITTANCEMEASURE(0.2)' });
      parts(storey, Object.values(rooms)); add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},${H},$,$,${list(inside)},#${storey})`);
      // Ten square metres a person and 25 °C at the most, by the rooms' zone; five watts a square metre of lighting and 27 °C outdoors, by the building.
      const zone = add(`IFCZONE(${G()},${H},'Kontor',$,$${old ? '' : ',$'})`); add(`IFCRELASSIGNSTOGROUP(${G()},${H},$,$,${list(Object.values(rooms))},$,#${zone})`);
      sets([zone], 'Pset_SpaceOccupancyRequirements', { AreaPerOccupant: 'IFCAREAMEASURE(10.)' });
      sets([zone], new43 ? 'Pset_SpaceHVACDesign' : 'Pset_SpaceThermalRequirements', { [new43 ? 'TemperatureSummerMax' : 'SpaceTemperatureSummerMax']: 'IFCTHERMODYNAMICTEMPERATUREMEASURE(298.15)' });
      sets([building], new43 ? 'Pset_ThermalLoad' : 'Pset_ThermalLoadDesignCriteria', { LightingLoadIntensity: new43 ? 'IFCHEATFLUXDENSITYMEASURE(5.)' : 'IFCREAL(5.)' });
      sets([building], 'Pset_OutsideDesignCriteria', { CoolingDryBulb: 'IFCTHERMODYNAMICTEMPERATUREMEASURE(300.15)', WeatherDataStation: "IFCTEXT('Provort')" });
      if (more.astray) { const blank = add(`IFCWINDOW(${G()},${H},${WINDOW},$,$,#${place(900)},$,$,1.2,2.${old ? '' : ',.WINDOW.,.SINGLE_PANEL.,$'})`); add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},${H},$,$,(#${blank}),#${storey})`); }
      if (more.loads) {
        const load = (/** @type {number} */ room, /** @type {string} */ source, /** @type {string} */ from, /** @type {number} */ watt, /** @type {string} */ kind, ratio = '$') => { const s = add(`IFCSPACETHERMALLOADPROPERTIES(${G()},${H},$,$,${ratio},.${source}.,.${from}.,$,${n(watt)},$,$,$,$,.${kind}.)`); add(`IFCRELDEFINESBYPROPERTIES(${G()},${H},$,$,(#${room}),#${s})`); };
        // 90 W to the air and 50 W radiated from people, their moisture and a measured value beside; the second room's equipment has a share of use.
        load(rooms.inner, 'PEOPLE', 'DESIGN', 90, 'SENSIBLE'); load(rooms.inner, 'PEOPLE', 'DESIGN', 50, 'RADIANT'); load(rooms.inner, 'PEOPLE', 'DESIGN', 60, 'LATENT'); load(rooms.inner, 'PEOPLE', 'MEASURED', 999, 'SENSIBLE'); load(rooms.inner, 'EQUIPMENT', 'DESIGN', 300, 'SENSIBLE'); load(rooms.south, 'EQUIPMENT', 'DESIGN', 500, 'SENSIBLE', '0.5');
      }
      if (more.hourly) {
        const second = add('IFCSIUNIT(*,.TIMEUNIT.,$,.SECOND.)'); const time = add('IFCDIMENSIONALEXPONENTS(0,0,1,0,0,0,0)'); const long = add(`IFCMEASUREWITHUNIT(IFCTIMEMEASURE(3600.),#${second})`); const hour = add(`IFCCONVERSIONBASEDUNIT(#${time},.TIMEUNIT.,'HOUR',#${long})`); const cubic = add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)');
        const flow = add(`IFCDERIVEDUNIT((#${add(`IFCDERIVEDUNITELEMENT(#${cubic},1)`)},#${add(`IFCDERIVEDUNITELEMENT(#${hour},-1)`)}),.VOLUMETRICFLOWRATEUNIT.,$${new43 ? ',$' : ''})`);
        const air = add(`IFCPROPERTYSINGLEVALUE('${new43 ? 'VentilationDesignAirFlow' : 'VentilationAirFlowrate'}',$,IFCVOLUMETRICFLOWRATEMEASURE(36.),#${flow})`); const set = add(`IFCPROPERTYSET(${G()},${H},'${new43 ? 'Pset_SpaceAirHandlingDimensioning' : 'Pset_SpaceThermalDesign'}',$,(#${air}))`); add(`IFCRELDEFINESBYPROPERTIES(${G()},${H},$,$,(#${rooms.inner}),#${set})`);
      }
      const head = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", "FILE_NAME('kylrum.ifc','2026-12-23T12:00:00',(''),(''),'Prov','Prov','');", `FILE_SCHEMA(('${schema}'));`, 'ENDSEC;', 'DATA;'];
      return { text: head.concat(lines, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n') + '\n', rooms };
    }
    return { make };
  });
})();
