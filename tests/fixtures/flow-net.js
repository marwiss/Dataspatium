// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Small networks of ducts or pipes with ports, flows in cubic metres per hour, for the tests of the air flow and the pressure drop
 * (P-1610, P-1611): parts with their ports and connections, and straight runs drawn with their type's profile. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/flow-net', ['tests/fixtures/small-ifc'], (small) => {
    /** @param {string} name @param {{water?: boolean}} [options] a heating system's pipes instead of ducts */
    function start(name, options = {}) {
      const m = small.start({ name, units: (/** @type {(s: string) => number} */ add) => {
        const second = add('IFCSIUNIT(*,.TIMEUNIT.,$,.SECOND.)'); const hour = add(`IFCCONVERSIONBASEDUNIT(#${add('IFCDIMENSIONALEXPONENTS(0,0,1,0,0,0,0)')},.TIMEUNIT.,'HOUR',#${add(`IFCMEASUREWITHUNIT(IFCTIMEMEASURE(3600.),#${second})`)})`);
        return [add(`IFCDERIVEDUNIT((#${add(`IFCDERIVEDUNITELEMENT(#${add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)')},1)`)},#${add(`IFCDERIVEDUNITELEMENT(#${hour},-1)`)}),.VOLUMETRICFLOWRATEUNIT.,$)`)];
      } });
      const ids = /** @type {Record<string, number>} */ ({}); const port = /** @type {Record<string, number>} */ ({});
      const water = !!options.water; const medium = water ? '.PIPE.,.HEATING.' : '.DUCT.,.VENTILATION.'; const parts = () => Object.keys(ids).filter((k) => !k.startsWith('type ')).map((k) => ids[k]);
      const flow = (/** @type {number} */ v) => `IFCVOLUMETRICFLOWRATEMEASURE(${v.toFixed(9)})`; const metres = (/** @type {number} */ v) => `IFCPOSITIVELENGTHMEASURE(${v.toFixed(4)})`;
      /** A property set of the port's: its set point, only a bound, or its size. @param {string} key @param {Record<string, any>} said */
      const says = (key, said) => {
        const list = Object.entries(said).map(([k, v]) => (k === 'flow' ? m.add(`IFCPROPERTYBOUNDEDVALUE('VolumetricFlowRate',$,$,$,$,${flow(v)})`) : k === 'most' ? m.add(`IFCPROPERTYBOUNDEDVALUE('VolumetricFlowRate',$,${flow(v)},$,$,$)`) : m.add(`IFCPROPERTYSINGLEVALUE('${k}',$,${metres(v)},$)`)));
        m.add(`IFCRELDEFINESBYPROPERTIES('${m.G()}',$,$,$,(#${port[key]}),#${m.add(`IFCPROPERTYSET('${m.G()}',$,'${water ? 'Pset_DistributionPortTypePipe' : 'Pset_DistributionPortTypeDuct'}',$,${m.list(list)})`)})`);
      };
      /** @param {string} key @param {string} cls @param {string} type @param {string} ports such as '<a >b -c': into the part, out of it, not said @param {Record<string, number[]>} [at] their places @param {any} [drawn] */
      const part = (key, cls, type, ports, at = {}, drawn = null) => {
        ids[key] = m.add(`${cls}('${m.G()}',$,'${key}',$,$,#${drawn ? drawn.place : m.place()},${drawn ? '#' + drawn.shape : '$'},$,${type ? `.${type}.` : '$'})`);
        const own = ports.split(' ').map((p) => (port[key + p.slice(1)] = m.add(`IFCDISTRIBUTIONPORT('${m.G()}',$,'${p.slice(1)}',$,$,${at[p.slice(1)] ? '#' + m.place(...at[p.slice(1)]) : '$'},$,.${p[0] === '<' ? 'SINK' : p[0] === '>' ? 'SOURCE' : 'NOTDEFINED'}.,${medium})`)));
        m.add(`IFCRELNESTS('${m.G()}',$,$,$,#${ids[key]},${m.list(own)})`);
      };
      const joins = (/** @type {string} */ list) => { for (const x of list.split(' ')) { const [a, b] = x.split('-'); m.add(`IFCRELCONNECTSPORTS('${m.G()}',$,$,$,#${port[a]},#${port[b]},$)`); } };
      const design = (/** @type {string} */ key, /** @type {number} */ v) => m.properties([ids[key]], 'Pset_AirTerminalOccurrence', { AirFlowRate: flow(v) });
      /** The wall and the outer diameter of a round duct, as its material's profile. @param {string} key @param {number} d @param {number} wall */
      const round = (key, d, wall) => { const p = m.add(`IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,$,$,${(d / 2).toFixed(4)},${wall.toFixed(4)})`); m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,(#${ids[key]}),#${m.add(`IFCMATERIALPROFILESET($,$,(#${m.add(`IFCMATERIALPROFILE($,$,$,#${p},$,$)`)}),$)`)})`); };
      const system = (/** @type {string} */ key, /** @type {number|null} */ most) => {
        const s = m.add(`IFCDISTRIBUTIONSYSTEM('${m.G()}',$,'${key}',$,$,$,.${water ? 'HEATING' : 'VENTILATION'}.)`); m.add(`IFCRELASSIGNSTOGROUP('${m.G()}',$,$,$,${m.list(parts())},$,#${s})`);
        if (most) m.properties([s], 'Pset_DistributionSystemTypeVentilation', { MaximumVelocity: `IFCLINEARVELOCITYMEASURE(${most.toFixed(2)})` });
      };
      const types = /** @type {any[]} */ ([]);  // each with one relationship to all its ducts, which is what the standard allows
      /** A type of duct or pipe with its profile: [diameter] or [width, height] and the wall, in metres. @param {string} key @param {number[]} size @param {number} wall */
      const type = (key, size, wall = 0) => {
        const f = (/** @type {number} */ v) => v.toFixed(6);
        const profile = m.add(size.length > 1 ? `IFCRECTANGLE${wall ? 'HOLLOW' : ''}PROFILEDEF(.AREA.,$,$,${f(size[0])},${f(size[1])}${wall ? `,${f(wall)},$,$` : ''})` : `IFCCIRCLE${wall ? 'HOLLOW' : ''}PROFILEDEF(.AREA.,$,$,${f(size[0] / 2)}${wall ? ',' + f(wall) : ''})`);
        const set = m.add(`IFCMATERIALPROFILESET($,$,(#${m.add(`IFCMATERIALPROFILE($,$,$,#${profile},$,$)`)}),$)`); const id = m.add(`IFC${water ? 'PIPE' : 'DUCT'}SEGMENTTYPE('${m.G()}',$,'${key}',$,$,$,$,$,$,.RIGIDSEGMENT.)`);
        m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,(#${id}),#${set})`); ids['type ' + key] = id; const made = { id, profile, set, users: [] }; types.push(made); return made;
      };
      /** A straight duct or pipe of a type along x from a place, with the port a where it begins and b where it ends. @param {string} key @param {any} of @param {number[]} from @param {number} length @param {string} ports */
      const run = (key, of, from, length, ports = '<a >b') => {
        const point = (/** @type {number[]} */ v) => m.add(`IFCCARTESIANPOINT((${v.map((x) => x.toFixed(4)).join(',')}))`); const way = (/** @type {number[]} */ v) => m.add(`IFCDIRECTION((${v.map((x) => x.toFixed(1)).join(',')}))`);
        const context = m.add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${m.add(`IFCAXIS2PLACEMENT3D(#${point([0, 0, 0])},$,$)`)},$)`);
        const place = m.add(`IFCLOCALPLACEMENT($,#${m.add(`IFCAXIS2PLACEMENT3D(#${point(from)},#${way([1, 0, 0])},#${way([0, 1, 0])})`)})`);
        const shape = m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${context},'Body','SweptSolid',(#${m.add(`IFCEXTRUDEDAREASOLID(#${of.profile},#${m.add(`IFCAXIS2PLACEMENT3D(#${point([0, 0, 0])},$,$)`)},#${way([0, 0, 1])},${length.toFixed(4)})`)}))`)}))`);
        part(key, water ? 'IFCPIPESEGMENT' : 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', ports, { a: from, b: [from[0] + length, from[1], from[2]] }, { place, shape });
        of.users.push(ids[key]); m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,(#${ids[key]}),#${m.add(`IFCMATERIALPROFILESETUSAGE(#${of.set},5,$)`)})`);
      };
      const file = () => { for (const x of types) if (x.users.length) m.add(`IFCRELDEFINESBYTYPE('${m.G()}',$,$,$,${m.list(x.users)},#${x.id})`); m.contain(m.storeys[0], parts()); return m.file(); };
      return { m, ids, port, part, run, type, says, joins, design, round, system, file };
    }
    return { start };
  });
})();
