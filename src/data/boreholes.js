// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Boreholes out of a table (Väg 23): one row a layer, with the hole's name, place and ground level, read into holes and layers and
 * made the steps of a change set. A hole is an IfcBorehole without a shape and its layers are its parts, IfcGeotechnicalStratum SOLID,
 * WATER (open water) or VOID, each an upright cylinder from its top to its bottom (IFC 4.3). What the table does not say is never
 * filled in: a stretch between two layers without a row is told of as a gap. Anything that cannot be right (layers over each other,
 * a bottom above its top, a cell that is no number) is a fault with the row's number, and then nothing is made. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/boreholes', [], () => {
    /** The most elements a step takes (the core's max_ids). */
    const MOST = 500;
    /** What a column can be, and the names it goes by in Swedish, English and German. Those of NEEDED must be there. */
    const ROLES = {
      hole: /^(borrh[åa]l|h[åa]l|punkt|unders[öo]kningspunkt|borehole|hole|point|bohrung|bohrloch|bohrpunkt|bohrungs?[- ]?nr|sondierung|aufschluss|bh|hole ?id|borehole ?id)$/,
      x: /^(x|e|east|easting|[öo]st|[öo]stlig|ostwert|rechtswert)$/, y: /^(y|n|north|northing|nord|norr|nordlig|nordwert|hochwert)$/,
      z: /^(z|h|markniv[åa]|markyta|h[öo]jd|ground|ground ?level|surface ?level|elevation|level|ansatzh[öo]he|ansatzpunkt|gel[äa]ndeh[öo]he|gel[äa]ndeoberkante|gok|h[öo]he)$/,
      from: /^(fr[åa]n|fr[åa]n ?djup|djup ?fr[åa]n|[öo]verkant|topp|from|from ?depth|depth ?from|top|von|von ?tiefe|tiefe ?von|oberkante)$/,
      to: /^(till|till ?djup|djup ?till|underkant|botten|to|to ?depth|depth ?to|bottom|base|bis|bis ?tiefe|tiefe ?bis|unterkante)$/,
      soil: /^(jordart|jord|lager|jordlager|material|ben[äa]mning|soil|soil ?type|layer|stratum|geology|bodenart|boden|bodenschicht|schicht)$/,
      water: /^(grundvatten|grundvattenniv[åa]|grundvattendjup|gvy|gw|groundwater|groundwater ?depth|water ?table|grundwasser|grundwasserstand|grundwassertiefe)$/,
      friction: /^(friktionsvinkel|friction ?angle|reibungswinkel|phi)$/, cohesion: /^((odr[äa]nerad |korrigerad |dr[äa]nerad )?(skjuvh[åa]llfasthet|kohesion)|cohesion|(undr[äa]nierte |dr[äa]nierte )?(koh[äa]sion|scherfestigkeit)|((un)?drained )?shear ?strength|c ?u|s ?u)$/, blows: /^(n|n[- ]?v[äa]rde|spt|spt ?n|n[- ]?value|n[- ]?wert|schlagzahl|blow ?count)$/,
      grain: /^(kornstorlek|grain ?size|korngr[öo](ß|ss)e|d50)$/, range: /^([åa]rlig ?variation|vattenst[åa]ndsvariation|annual ?range|j[äa]hrliche ?schwankung)$/,
    };
    /** The units of a cohesion a column's name can say, in pascals; kilopascals when it says none. */
    const PRESSURES = { Pa: 1, hPa: 100, kPa: 1e3, MPa: 1e6, 'kN/m2': 1e3, 'N/mm2': 1e6 };
    const NEEDED = ['hole', 'x', 'y', 'z', 'from', 'to', 'soil'];
    /** Common soil names and the schema's word for each (Pset_SolidStratumComposition.CompositeFractions); others are kept as the layer's name alone. */
    const FRACTIONS = { fyllning: 'FILL', fyllnadsmassor: 'FILL', fill: 'FILL', 'made ground': 'FILL', lera: 'CLAY', clay: 'CLAY', silt: 'SILT', sand: 'SAND', grus: 'GRAVEL', gravel: 'GRAVEL', sten: 'COBBLES', cobbles: 'COBBLES', block: 'BOULDERS', boulders: 'BOULDERS',
      'siltig lera': 'SILTY_CLAY', 'silty clay': 'SILTY_CLAY', 'lerig silt': 'CLAYEY_SILT', 'clayey silt': 'CLAYEY_SILT', 'sandig silt': 'SANDY_SILT', 'sandy silt': 'SANDY_SILT', 'grusig sand': 'GRAVELLY_SAND', 'gravelly sand': 'GRAVELLY_SAND',
      'sandigt grus': 'SANDY_GRAVEL', 'sandy gravel': 'SANDY_GRAVEL', 'organisk lera': 'ORGANIC_CLAY', 'organic clay': 'ORGANIC_CLAY', 'organisk silt': 'ORGANIC_SILT', 'organic silt': 'ORGANIC_SILT', 'sandig torv': 'SANDY_PEAT', 'sandy peat': 'SANDY_PEAT',
      // German, as said in one and as the logs write it, the main soil first.
      auffüllung: 'FILL', ton: 'CLAY', schluff: 'SILT', kies: 'GRAVEL', steine: 'COBBLES', blöcke: 'BOULDERS', 'schluffiger ton': 'SILTY_CLAY', 'ton, schluffig': 'SILTY_CLAY', 'toniger schluff': 'CLAYEY_SILT', 'schluff, tonig': 'CLAYEY_SILT', 'sandiger schluff': 'SANDY_SILT', 'schluff, sandig': 'SANDY_SILT',
      'kiesiger sand': 'GRAVELLY_SAND', 'sand, kiesig': 'GRAVELLY_SAND', 'sandiger kies': 'SANDY_GRAVEL', 'kies, sandig': 'SANDY_GRAVEL', 'organischer ton': 'ORGANIC_CLAY', 'ton, organisch': 'ORGANIC_CLAY', 'organischer schluff': 'ORGANIC_SILT', 'schluff, organisch': 'ORGANIC_SILT', 'sandiger torf': 'SANDY_PEAT', 'torf, sandig': 'SANDY_PEAT' };
    const WATER = /^(vatten|[öo]ppet vatten|water|open water|wasser|offenes wasser)$/; const VOID = /^(h[åa]lrum|void|cavity|hohlraum)$/;
    /** The colours the soils get in 3D, the app's own choice, no standard's; the rest in turn. */
    const COLOURS = { FILL: '#6F6A63', CLAY: '#6E8FA8', SILTY_CLAY: '#84A0AE', ORGANIC_CLAY: '#5D7466', SILT: '#A9B08A', CLAYEY_SILT: '#97A894', SANDY_SILT: '#BDB787', ORGANIC_SILT: '#77805F', SAND: '#DCC27A', GRAVELLY_SAND: '#CFA765', GRAVEL: '#BC8A54', SANDY_GRAVEL: '#C59A5E', COBBLES: '#9A7B62', BOULDERS: '#7E6A5C', SANDY_PEAT: '#5B4636', WATER: '#4C8FD6', VOID: '#E6E6EA' };
    const OTHERS = ['#A8705F', '#8C7AA3', '#5F9187', '#B58AA0', '#7D8750', '#9C9C9C'];
    /** Lengths nearer than this are the same (metres). */
    const NEAR = 1e-3;
    const tidy = (v) => Math.round(v * 1e6) / 1e6 + 0;
    const plain = (v) => String(v === null || v === undefined ? '' : v).trim();
    const keyOf = (v) => plain(v).toLowerCase().replace(/\s+/g, ' ');
    /** A cell's number with a decimal comma or point; NaN for a text, null for an empty cell. @param {any} v @returns {number|null} */
    function numberOf(v) {
      if (typeof v === 'number') return v;
      const s = plain(v).replace(/[\s\u00a0\u202f]/g, '').replace(/[\u2212\u2013]/g, '-').replace(',', '.');
      return s === '' ? null : /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? Number(s) : NaN;
    }

    /** The columns by their names, '' for a role no column is named as; a column stands for one role. @param {string[]} names @returns {Record<string, string>} */
    function guess(names) {
      const out = {}; const taken = new Set();
      for (const [role, re] of Object.entries(ROLES)) { const hit = names.find((n) => !taken.has(n) && re.test(keyOf(n).replace(/[_.]/g, ' ').replace(/\s*[([].*$/, ''))); out[role] = hit || ''; if (hit) taken.add(hit); }
      return out;
    }
    /** The unit of the cohesion, as its column's name says it in brackets or last. @param {string} name @returns {string} */
    function pressureOf(name) {
      const said = plain(name).replace('²', '2').match(/(?:^|[\s_([])([kMh]?Pa|kN\/m2|N\/mm2)[)\]]?\s*$/); return said ? said[1] : 'kPa';
    }
    /** What a soil's name says: its kind, and the schema's word for it or null. @param {string} soil */
    function soilOf(soil) {
      const key = keyOf(soil); const word = key.toUpperCase().replace(/ /g, '_');
      const kind = WATER.test(key) ? 'WATER' : VOID.test(key) ? 'VOID' : 'SOLID';
      return { kind, fraction: kind !== 'SOLID' ? null : Object.prototype.hasOwnProperty.call(FRACTIONS, key) ? FRACTIONS[key] : Object.values(FRACTIONS).includes(word) ? word : null };
    }

    /**
     * The table's rows as holes with their layers, from the top. @param {Array<{row: number} & Record<string, any>>} rows each with its number and a cell per role
     * @param {{levels?: boolean}} [o] levels: from, to and water are heights in the table's height system, else depths under the ground
     * @returns {{holes: any[], faults: Array<{key: string, params: Record<string, any>}>, gaps: Array<{hole: string, from: number, to: number}>, unnamed: string[], left: number}}
     *   a hole {name, row, x, y, z, water, layers: [{row, top, bottom, soil, kind, fraction, friction, cohesion, blows, grain, range}]}, top and bottom depths under
     *   the ground; gaps in depth; unnamed the soils without a word in the schema; left the values that say nothing where they stand
     */
    function read(rows, o = {}) {
      const faults = []; const by = new Map(); let left = 0;
      const fault = (key, params) => { faults.push({ key, params }); };
      for (const r of rows) {
        const cells = Object.keys(ROLES).filter((k) => plain(r[k]) !== ''); if (!cells.length) continue;
        const name = plain(r.hole); if (!name) { fault('noname', { row: r.row }); continue; }
        const num = {}; let ok = true;
        for (const k of ['x', 'y', 'z', 'from', 'to', 'water', 'friction', 'cohesion', 'blows', 'grain', 'range']) { num[k] = numberOf(r[k]); if (num[k] !== null && !Number.isFinite(num[k])) { fault('number', { row: r.row, role: k }); num[k] = null; ok = false; } }
        let hole = by.get(keyOf(name)); if (!hole) { hole = { name, row: r.row, x: null, y: null, z: null, water: null, waterRow: 0, layers: [], raw: [] }; by.set(keyOf(name), hole); }
        for (const k of ['x', 'y', 'z']) if (num[k] !== null) { if (hole[k] === null) hole[k] = num[k]; else if (Math.abs(hole[k] - num[k]) > NEAR) fault('moved', { row: r.row, hole: name, role: k, first: hole.row }); }
        if (num.water !== null) { if (hole.water === null) { hole.water = num.water; hole.waterRow = r.row; } else if (Math.abs(hole.water - num.water) > NEAR) fault('moved', { row: r.row, hole: name, role: 'water', first: hole.waterRow }); }
        const soil = plain(r.soil).replace(/\s+/g, ' ');
        // A row that names the hole and its place alone is a hole, not a layer.
        if (!soil && num.from === null && num.to === null && ok) { if (['friction', 'cohesion', 'blows', 'grain', 'range'].some((k) => num[k] !== null)) fault('nolayer', { row: r.row }); continue; }
        if (!ok) continue;
        if (num.from === null || num.to === null || !soil) { for (const k of ['from', 'to', 'soil']) if (k === 'soil' ? !soil : num[k] === null) fault('missing', { row: r.row, role: k }); continue; }
        hole.raw.push(Object.assign({ row: r.row, soil }, num, soilOf(soil)));
      }
      const gaps = []; const unnamed = new Map(); const holes = [];
      for (const hole of by.values()) {
        const lacking = ['x', 'y', 'z'].filter((k) => hole[k] === null); for (const role of lacking) fault('place', { row: hole.row, hole: hole.name, role });
        if (o.levels && hole.z === null) continue;
        const depth = (v) => tidy(o.levels ? hole.z - v : v);
        for (const l of hole.raw) {
          const top = depth(l.from); const bottom = depth(l.to);
          if (!(bottom - top > NEAR)) { fault('turned', { row: l.row, hole: hole.name }); continue; }
          if (top < -NEAR) { fault('above', { row: l.row, hole: hole.name }); continue; }
          if (l.friction !== null && !(l.friction >= 0 && l.friction < 90)) { fault('range', { row: l.row, role: 'friction' }); continue; }
          const under = ['cohesion', 'blows', 'grain', 'range'].find((k) => l[k] !== null && (k === 'cohesion' ? !(l[k] >= 0) : k === 'blows' ? !(l[k] >= 0 && Number.isInteger(l[k])) : !(l[k] > 0))); if (under) { fault('range', { row: l.row, role: under }); continue; }
          for (const k of l.kind === 'SOLID' ? ['range'] : l.kind === 'WATER' ? ['friction', 'cohesion', 'blows', 'grain'] : ['friction', 'cohesion', 'blows', 'grain', 'range']) if (l[k] !== null) { left++; l[k] = null; }
          if (l.kind === 'SOLID' && !l.fraction) unnamed.set(keyOf(l.soil), l.soil);
          hole.layers.push({ row: l.row, top: Math.max(0, top), bottom, soil: l.soil, kind: l.kind, fraction: l.fraction, friction: l.friction, cohesion: l.cohesion, blows: l.blows, grain: l.grain, range: l.range });
        }
        hole.layers.sort((a, b) => a.top - b.top || a.bottom - b.bottom);
        // Each against the deepest before it, so that a layer inside another is found too.
        let deep = null;
        for (const l of hole.layers) {
          const from = deep ? deep.bottom : 0;
          if (deep && l.top < from - NEAR) fault('overlap', { row: Math.max(l.row, deep.row), hole: hole.name, other: Math.min(l.row, deep.row) });
          else if (l.top > from + NEAR) gaps.push({ hole: hole.name, from, to: l.top });
          if (!deep || l.bottom > deep.bottom) deep = l;
        }
        if (hole.water !== null) { const w = depth(hole.water); if (w > 0) hole.water = w; else { hole.water = null; left++; } }
        holes.push({ name: hole.name, row: hole.row, x: hole.x, y: hole.y, z: hole.z, water: hole.water, layers: hole.layers });
      }
      faults.sort((a, b) => a.params.row - b.params.row);
      return { holes, faults, gaps, unnamed: [...unnamed.values()], left };
    }

    /**
     * The steps of the holes, and of the surfaces interpreted between them. The arguments of a step may be a function of the refs the
     * step before it gave (ui/bearbeta/model-tools addAll).
     * @param {any[]} holes `read`'s, with `at` [x, y, z], the ground's point in the project's coordinates
     * @param {{storey: string|null, site: string|number|null, onSite?: boolean, pressure?: {of: number, is: number|null}|null, plane: (p: number[]) => number[], radius: number, has?: (material: string) => boolean, surfaces?: any[],
     *   words?: {model: string, surface: (soil: string) => string, basis: string, method: string}}} o onSite: storey is the site itself, where the holes then lie (core 1.118.0);
     *   pressure: the table's unit of cohesion (`of`) and the project's (`is`), in pascals, null when it has none and gets kilopascals; plane: a point of the project in the storey's plane; has: whether a material has its look already
     * @returns {Array<{tool: string, args: any}>}
     */
    function steps(holes, o) {
      const out = []; const refs = { holes: [], layers: [], model: [], surfaces: [] }; let took = /** @type {string|null} */ (null);
      /**
       * A step whose own refs, if it gives any, go to a list; every step first takes what the one before it gave: the refs of many, or the one of a single
       * element, which stands last among all. The first step forgets those of an earlier try, whose elements were taken back.
       */
      const put = (tool, make, into = /** @type {string|null} */ (null)) => { const before = took; const first = !out.length; took = into; out.push({ tool, args: (all, last) => { if (first) for (const list of Object.values(refs)) list.length = 0; if (before) refs[before].push(...(last && last.length ? last : all.slice(-1).filter(Boolean))); return make(); } }); };
      const many = (operation, common, items, into) => { for (let i = 0; i < items.length; i += MOST) { const part = items.slice(i, i + MOST); put('create_elements', () => ({ operation, common, items: part.map((x) => (typeof x === 'function' ? x() : x)) }), into); } };
      const each = (tool, ids, more) => { const n = ids.n; for (let i = 0; i < n; i += MOST) put(tool, () => Object.assign({ ids: ids.of().slice(i, i + MOST) }, more)); };
      const list = (kind, places) => ({ n: places.length, of: () => places.map((i) => refs[kind][i]) }); const both = (a, b) => ({ n: a.n + b.n, of: () => a.of().concat(b.of()) });
      const moved = o.site !== null && !o.onSite; const pressure = holes.some((x) => x.layers.some((l) => typeof l.cohesion === 'number')) ? o.pressure || { of: PRESSURES.kPa, is: null } : null;
      if (pressure && pressure.is === null) put('set_units', () => ({ pressure: 'kPa', convert: true }));
      const cohesion = (l) => (typeof l.cohesion === 'number' && pressure ? tidy(l.cohesion * pressure.of / (pressure.is || PRESSURES.kPa)) : null);
      const foot = holes.map((x) => o.plane(x.at)); const round = (p) => p.map(tidy);
      many('create_element', { storey: o.storey, ifc_class: 'IfcBorehole', shape: null }, holes.map((x, i) => ({ name: x.name, at: round(foot[i].slice(0, 2)), z: tidy(foot[i][2]) })), 'holes');
      const flat = holes.flatMap((x, i) => x.layers.map((l) => ({ l, i })));
      const shape = (depth) => ({ profile: 'circle', x: null, y: null, radius: o.radius, outline: null, depth, along: 'z' });
      many('create_element', { ifc_class: 'IfcGeotechnicalStratum' }, flat.map(({ l, i }) => () => ({ predefined_type: l.kind, name: l.soil, at: round(foot[i].slice(0, 2)), z: tidy(foot[i][2] - l.bottom), shape: shape(tidy(l.bottom - l.top)), part_of: refs.holes[i] })), 'layers');
      // The holes belong to the site: made on a storey or in a facility, when where the site lies is not known, they go there last.
      if (moved) each('assign', list('holes', holes.map((_x, i) => i)), { storey: null, material: null, container: o.site });
      const surfaces = o.surfaces || []; const words = o.words;
      if (surfaces.length && words) {
        put('create_element', () => ({ storey: o.storey, ifc_class: 'IfcGeomodel', name: words.model, at: round(o.plane([0, 0, 0]).slice(0, 2)), z: tidy(o.plane([0, 0, 0])[2]), shape: null }), 'model');
        if (moved) each('assign', list('model', [0]), { storey: null, material: null, container: o.site });
        for (const x of surfaces) put('create_geographic_element', () => ({ name: words.surface(x.soil), points: x.points.map(round), triangles: x.triangles }), 'surfaces');
        for (const kind of ['SOLID', 'WATER', 'VOID']) { const of = surfaces.map((x, i) => (x.kind === kind ? i : -1)).filter((i) => i >= 0); if (of.length) each('change_class', list('surfaces', of), { ifc_class: 'IfcGeotechnicalStratum', predefined_type: kind }); }
        const all = list('surfaces', surfaces.map((_x, i) => i));
        put('add_to_assembly', () => ({ whole: refs.model[0], ids: all.of() }));
      }
      /** One step for all that share the same values of a set. @param {string} pset @param {Array<[number, string, Array<[string, any]>]>} rows an index, the list it is in and its properties */
      const sets = (pset, rows) => {
        const by = new Map();
        for (const [i, kind, props] of rows) { const given = props.filter(([, v]) => v !== null && v !== undefined); if (!given.length) continue; const key = JSON.stringify(given); const one = by.get(key) || { given, holes: [], layers: [], model: [], surfaces: [] }; one[kind].push(i); by.set(key, one); }
        for (const x of by.values()) each('set_properties', ['holes', 'layers', 'model', 'surfaces'].map((k) => list(k, x[k])).reduce(both), { pset, properties: x.given.map(([name, value]) => ({ name, value })) });
      };
      sets('Pset_BoreholeCommon', holes.map((x, i) => [i, 'holes', [['GroundwaterDepth', x.water]]]));
      sets('Pset_SolidStratumComposition', flat.map(({ l }, i) => /** @type {any} */ ([i, 'layers', [['CompositeFractions', l.fraction]]])).concat(words ? surfaces.map((x, i) => [i, 'surfaces', [['CompositeFractions', x.fraction]]]) : []));
      sets('Pset_SolidStratumCapacity', flat.map(({ l }, i) => [i, 'layers', [['FrictionAngle', l.friction], ['CohesionBehaviour', cohesion(l)], ['NValue', l.blows], ['GrainSize', l.grain]]]));
      sets('Pset_WaterStratumCommon', flat.map(({ l }, i) => [i, 'layers', [['AnnualRange', l.range]]]));
      if (surfaces.length && words) {
        sets('Pset_Uncertainty', [[0, 'model', [['UncertaintyBasis', 'INTERPRETATION'], ['UncertaintyDescription', words.basis]]], ...surfaces.map((_x, i) => /** @type {any} */ ([i, 'surfaces', [['UncertaintyBasis', 'INTERPRETATION'], ['UncertaintyDescription', words.basis]]]))]);
        sets('Pset_GeotechnicalAssemblyCommon', [[0, 'model', [['Methodology', words.method]]]]);
      }
      // A material a soil, so that the layers are told apart; one the model has already keeps its look.
      const soils = new Map(); flat.forEach(({ l }, i) => { const key = keyOf(l.soil); const one = soils.get(key) || { name: l.soil, l, layers: [], surfaces: [] }; one.layers.push(i); soils.set(key, one); });
      if (words) surfaces.forEach((x, i) => { const one = soils.get(keyOf(x.soil)); if (one) one.surfaces.push(i); });
      let other = 0;
      for (const x of soils.values()) {
        if (x.l.kind === 'VOID') continue;
        each('assign', both(list('layers', x.layers), list('surfaces', x.surfaces)), { storey: null, material: x.name, category: null });
        const colour = COLOURS[x.l.fraction || x.l.kind] || OTHERS[other++ % OTHERS.length];
        if (!(o.has && o.has(x.name))) put('set_material_style', () => ({ material: x.name, surface: { colour } }));
      }
      return out;
    }
    return { ROLES, NEEDED, FRACTIONS, PRESSURES, NEAR, guess, pressureOf, soilOf, numberOf, read, steps, keyOf };
  });
})();
