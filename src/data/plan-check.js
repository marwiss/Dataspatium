// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building (an IFC model) checked against a detailed plan (F169 d, PLAN 19): pure logic over the model's points and the plan's
 * rows. The model is placed by its georeference: IfcMapConversion (eastings, northings, the X axis's direction, the scale and the
 * orthogonal height, data/photo-camera.northOf) in a SWEREF 99 grid, else IfcSite's reference latitude, longitude and elevation with
 * the model's true north. Its building area (byggnadsarea, F170 b) follows SS 21054:2020 section 6 as far as the model allows: the
 * elements' triangles are drawn from above on a grid (the union of their projections, so a courtyard or the inside corner of an L is
 * not counted); a part counts where its underside is at most CANTILEVER (3 m) over the ground; an overhanging part or eave counts
 * when its lowest point is under CANTILEVER and it reaches more than EAVE (0.5 m) out from the body, or its lowest point is at most
 * HIGH_TOP (5 m) and it reaches more than HIGH_REACH (1.5 m) out (6.4.2); outdoor stairs, ramps and their railings (IfcStair, IfcRamp,
 * IfcRailing where nothing else stands), and parts whose top is lower than LOW_PART (0.6 m) over the ground and that no roof covers,
 * such as a light well or a low deck, do not count (6.3.1); and a part wholly under the ground counts only for a prickmark provision
 * that says so. Terraces on posts and canopies over an entrance are not told apart in IFC and count as other parts; the card says
 * what was left out. The same area decides prickmark (MÖD 2018-03-26, P 6928-17: a balcony breaks it only when it is building area). The height is the top of the
 * highest element, absolute (RH 2000 as the plan's heights) when the model gives its elevation, else above its own lowest point.
 *
 * The building area is sampled on its grid (at most SAMPLES points) and each point looked up in the plan's areas, in SWEREF 99 TM:
 * - placement: on kvartersmark, not on allmän plats or a water area, not on prickmark (marken får inte förses med byggnad), and
 *   inside the plan;
 * - height: the top over the ground at most each area's highest height (nockhöjd, totalhöjd, byggnadshöjd; viz/plan-3d.heightOf
 *   reads them), and at most an absolute height (+NN,N over the zero plane); the reference is the ground's mean level beside the
 *   building on the terrain the plan's 3D view read (its outline's points weighted by length, the corners' mean beside it), or
 *   allmän plats's level opposite it when the building stands within six metres of it (PBF 1 kap. 3 §: for byggnadshöjd, and
 *   for nockhöjd and totalhöjd only in a plan older than BFS 2020:5), else the model's own lowest point, each said;
 * - building area: the part of the footprint in an area with Största byggnadsarea at most its value in m², or its share in % of
 *   the area (the property is not in the plan: the area stands for it, said so).
 * Each finding has its status (ok, fail, unknown), the provision's rows and the numbers.
 *
 * The provisions with numbers (PLAN 28.1 P3): a height says what it measures, the roof's ridge (nockhöjd: the top of the roof's
 * parts, the building's top where no roof is told), the building's highest point (totalhöjd) or the building height (byggnadshöjd,
 * PBF 1:3: where the facade's plane meets a plane at 45° inwards that touches the roof, for each of the four facades, against the
 * one suggested; facadesOf and levelsOf, PLAN 30 a; without facades the highest point is its upper bound), and
 * whether it is the highest, the least or the exact height; the roof's pitch (takvinkel: the steepest and the flattest of its faces
 * that are not walls, in degrees) against Största and Minsta takvinkel; and the gross area (bruttoarea: the storeys' areas seen from
 * above, all of them or those above the ground, as the provision says) against Största and Minsta bruttoarea in m² or in % of the
 * area. A model whose parts name no storey has no gross area to tell, and a model without a roof no pitch: those are unknown.
 * The least distance to the property boundary (placering: "minst … meter från fastighetsgräns") is measured from the building
 * area's outline to the boundaries of the workspace's map layers (`o.parcels`, data/site-layers): a distance within the source's
 * accuracy is unknown, never a failure or a pass, and without boundaries the finding is unknown and says where to fetch them.
 *
 * Per storey and building part (F170 c): each part may name its storey (IfcBuildingStorey) and its kind (the IFC class), and the
 * building area is then also told per storey and per kind (the counted cells each one covers, so they overlap), and a finding on
 * an area says which storeys and kinds lie in it, with their m²; a height that fails names the storeys whose top is over the limit.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-check', ['data/geo', 'data/plan-geometry', 'data/photo-camera', 'viz/plan-3d', 'data/georef', 'data/rulesets'], (geo, pg, camera, plan3d, georef, rulesets) => {
    /** At most this many points of the footprint are looked up. */
    const SAMPLES = 2500;
    /** A share of the footprint below this (1 %) is a touch on a border, not a finding. */
    const TOUCH = 0.01;
    /** Metres a height may be over its limit before it fails (rounding of a model and a plan). */
    const SLACK = 0.05;
    /**
     * Metres, by the register: how high over the ground an overhanging part's underside makes it building area (CANTILEVER, municipal summaries of
     * SS 21054); how far an eave may reach out without counting; up to where a part over CANTILEVER counts when it reaches more than HIGH_REACH out
     * (SS 21054:2020 6.4.2); and under what a part's top leaves it out unless a roof covers it (6.3.1).
     */
    const { cantilever: CANTILEVER, eave: EAVE, overhangTop: HIGH_TOP, overhangReach: HIGH_REACH, low: LOW_PART, high: MEASURED_HIGH, wide: MEASURED_WIDE } = rulesets.measuresOf('se-area-ss21054');
    /** From floor to top under this is no storey, m (storeysOf, the gross area). */
    const LOW_STOREY = 1.9;
    /** From this pitch in degrees a roof's face is a slope the storey under it is measured by; a flatter one is a flat roof or a terrace. */
    const SLOPE = 5;
    /** What can lie over a storey's floor and make it lower besides the roof: a ceiling (`ceiling` of the part), collar beams, trusses and a floor over them (P-1995). */
    const OVERHEAD = /^Ifc(Beam|BeamStandardCase|Member|MemberStandardCase|Plate|Slab)$/;
    /** Such a part is over the storey and no floor or joist of its own when it lies at least so high over the floor, m; beams so far apart at most are one ceiling. */
    const OVER_FLOOR = 0.5; const BEAM_GAP = 1.3;
    /** What else than its roof a storey may hold and still be only a roof (P-1978). */
    const ROOFWORK = /^Ifc(Roof|Covering|Beam|Member|Plate|Pipe\w*|SolarDevice|ShadingDevice|Chimney)$/;
    /** Outdoor stairs and ramps and their railings are no building area (6.3.1): such parts count only where other parts stand too. */
    const OUTDOOR = /^Ifc(Stair|StairFlight|Ramp|RampFlight|Railing)$/;
    /** At most this many cells on the grid the building is drawn on from above, and the smallest cell in metres. */
    const CELLS = 1500000; const MIN_CELL = 0.05;
    /** Metres over the ground under which a counted part's lowest point makes it the building's body, whose outline gives the facades. */
    const BODY = 2;
    /** Fittings on a roof that do not raise the building height (chimneys, ventilation, antennas; utredning rule 15). */
    const FITTINGS = /^Ifc(Chimney|CommunicationsAppliance|DuctSegment|DuctFitting|AirTerminal|FlowTerminal|Fan|UnitaryEquipment)$/;
    /** What carries the building in the ground: no building area and no floor where it reaches outside the walls (G571). */
    const FOUNDATION = /^Ifc(Footing|Pile|DeepFoundation|CaissonFoundation)$/;
    /** Metres within which the outer edges of a side's strips are one facade plane (small projections and recesses do not move it). */
    const FACADE_TOL = 0.3;
    /** The body's share of its enclosing rectangle under which it is compound (an L, an H, several bodies; rule 10). */
    const COMPOUND = 0.85;
    /** Metres from allmän plats under which its level is the reference (PBF 1 kap. 3 §), and how far out a facade looks for it. */
    const SIX = 6; const PROBE = 50;
    /** Metres between the points where the ground's mean level is read, and at most this many points. */
    const LEVEL_STEP = 1; const LEVEL_MAX = 400;
    /** Metres the mean level and the corners' level may differ before a person should look (as data/measure). */
    const LEVEL_SPREAD = 0.3;
    /** A roof face steeper than this (degrees) is an edge or a wall, not a slope of the roof. */
    const WALL_PITCH = 80;
    /** Degrees a pitch may be past its limit before it fails, and m² of faces a pitch needs to count (not a sliver). */
    const PITCH_SLACK = 0.5; const PITCH_AREA = 0.25;
    /** Under a pitched roof (ATTIC_PITCH degrees or more) a storey whose floor lies less than ATTIC_WALL metres under the facade's
     * line z(S) is bounded by the roof, not by walls: an attic (utredning rule 18). It is a storey when z(S) lies more than
     * ATTIC_STOREY over its floor and it can be furnished (rule 19); a basement is one when the floor above it lies more than
     * BASEMENT_STOREY over the ground's mean level (rule 20, PBF 1 kap. 4 §). */
    const ATTIC_PITCH = 10; const ATTIC_WALL = 1.5; const ATTIC_STOREY = 0.7; const BASEMENT_STOREY = 1.5;
    /** At most this many bodies of a compound building (rule 10), each at least BODY_SHARE of its body; a storey counts in a body
     * when it covers BODY_STOREY of it (rule 21). */
    const BODIES = 4; const BODY_SHARE = 0.15; const BODY_STOREY = 0.1;
    /** BS 39 § (utredning rule 25): in a plan from before 1987-07-01 without a placement provision, at least max(BS39, half the plan's
     * highest height) from the neighbour's boundary. */
    const BS39 = 4.5; const BS39_BEFORE = '1987-07-01';
    /** The tops read along a facade's wall for its eaves line, at most (enough for the median of a long facade). */
    const EDGE_MAX = 20000;
    /** A complementary building without a permit (PBL 9 kap. 4–5 §§, lag 2025:974; utredning rule 17): its building area, its ridge
     * (taknockshöjd, with no tolerance) and the plot's sum, in a detailed plan and outside one. */
    const COMPLEMENT = rulesets.valuesOf('se-permit-2025').complement;
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const r2 = (v) => Math.round(v * 100) / 100;

    // ---- the model's place --------------------------------------------------------------------------------------------
    /**
     * Where a model lies, from its STEP text: a function from its own coordinates (metres, X and Y) to SWEREF 99 TM, and the
     * absolute height of its Z = 0 when the model says it. Null when the model has no georeference.
     * @param {string} text the IFC file, or its statements about its place (data/georef headOf) @returns {{from: 'map'|'site', crs: string, toTM: (x: number, y: number) => number[], z0: number|null}|null}
     */
    function placementOf(text) {
      // A whole file is gone through once for the statements its place is in.
      if (String(text || '').length > 1e6) text = georef.headOf(text);
      const map = georef.mapPlaceOf(text); const north = map ? Object.assign({ from: 'map' }, map, { height: map.z0 }) : camera.northOf(text);
      const r = (Number(north.rotation) || 0) * Math.PI / 180;
      const cos = Math.cos(r); const sin = Math.sin(r);
      if (north.from === 'map') {
        // Metres of the map's height per metre of the model's: a scale so far from 1 that it is a mistake is left out, as in plan (mapPlaceOf).
        const kz = Math.abs((Number(north.scaleZ) || 1) - 1) > georef.GRID_FACTOR ? 1 : Number(north.scaleZ) || 1;
        /** What the file says of its height system, for data/geo compareHeights. */ const heights = { crs: north.crs, vertical: north.vertical || '' };
        let code = geo.crsCode(north.crs);
        if (code && code >= 5845 && code <= 5857) code = code === 5845 ? 3006 : code - 5846 + 3007;
        if (code && geo.SWEREF_ZONES[code]) {
          const k = north.scale || 1;
          const toTM = (x, y) => {
            const e = (north.eastings || 0) + k * (cos * x - sin * y);
            const n = (north.northings || 0) + k * (sin * x + cos * y);
            if (code === 3006) return [e, n];
            const ll = geo.swerefToWgs84(e, n, code);
            return geo.wgs84ToSweref(ll[0], ll[1]);
          };
          return { from: 'map', crs: 'EPSG:' + code, toTM, z0: Number.isFinite(north.height) ? north.height : null, kz, heights };
        }
        // Another projected system the app converts (a neighbour's UTM or TM zone): through WGS 84 (P-719).
        if (code && geo.knownCrs(code) && ![3857, 4258, 4326].includes(code)) {
          const k = north.scale || 1;
          const toTM = (x, y) => {
            const g = /** @type {any} */ (geo.toWgs84({ type: 'Point', coordinates: [(north.eastings || 0) + k * (cos * x - sin * y), (north.northings || 0) + k * (sin * x + cos * y)] }, 'EPSG:' + code));
            return g ? geo.wgs84ToSweref(g.coordinates[0], g.coordinates[1]) : [NaN, NaN];
          };
          return { from: 'map', crs: 'EPSG:' + code, toTM, z0: Number.isFinite(north.height) ? north.height : null, kz, heights };
        }
      }
      const m = /=\s*IFCSITE\s*\(([^;']*(?:'[^']*'[^;']*)*)\)\s*;/i.exec(String(text || ''));
      const site = m ? camera.siteOf(m[1]) : null;
      if (!site || site.lat === null || site.lon === null) return null;
      // The latitude and longitude lie towards true north, not towards the north of a map system the app cannot convert.
      const gamma = north.from === 'map' ? (/** @type {any} */ (georef.northOf(text)) || {}).convergence || 0 : 0;
      const [c, s] = [Math.cos(r - gamma * Math.PI / 180), Math.sin(r - gamma * Math.PI / 180)];
      const toTM = (x, y) => {
        const e = c * x - s * y; const n = s * x + c * y;
        const lat = site.lat + n / 110574; const lon = site.lon + e / (111320 * Math.cos(site.lat * Math.PI / 180));
        return geo.wgs84ToSweref(lon, lat);
      };
      return { from: 'site', crs: 'EPSG:4326', toTM, z0: site.elevation };
    }

    /** A model dataset's place, from its whole file (IFC2X3 may have its sets last); null without one. @param {string} id */
    async function placeOf(id) { const head = await D.require('data/model-links').headOf(id); return head === null ? null : placementOf(head); }

    // ---- the building -------------------------------------------------------------------------------------------------
    /** The convex hull of points [x, y] (Andrew's monotone chain), closed. @param {number[][]} pts */
    function hull(pts) {
      const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      if (p.length < 3) return [];
      const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lower = []; const upper = [];
      for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
      for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
      const ring = lower.slice(0, -1).concat(upper.slice(0, -1));
      return ring.length >= 3 ? ring.concat([ring[0]]) : [];
    }
    /**
     * The STEP ids of a model's roof: IfcRoof and its aggregated parts, IfcSlab with PredefinedType ROOF and IfcCovering ROOFING
     * (the occurrence's own type; a type object's is not read). @param {string} text the IFC file @returns {Set<number>}
     */
    function roofIdsOf(text) {
      const s = String(text || '');
      const ids = new Set(); const roofs = new Set();
      for (const m of s.matchAll(/#(\d+)\s*=\s*IFC(ROOF|SLAB|SLABSTANDARDCASE|SLABELEMENTEDCASE|COVERING)\s*\(([^;']*(?:'[^']*'[^;']*)*)\)\s*;/gi)) {
        const kind = m[2].toUpperCase();
        if (kind === 'ROOF') { roofs.add(Number(m[1])); ids.add(Number(m[1])); } else if (kind === 'COVERING' ? /,\s*\.ROOFING\.\s*$/i.test(m[3]) : /,\s*\.ROOF\.\s*$/i.test(m[3])) ids.add(Number(m[1]));
      }
      if (roofs.size) {
        for (const m of s.matchAll(/=\s*IFCRELAGGREGATES\s*\((?:[^,]*,){4}\s*#(\d+)\s*,\s*\(([^)]*)\)\s*\)\s*;/gi)) {
          if (roofs.has(Number(m[1]))) for (const r of m[2].split(',')) { const id = Number(r.trim().replace('#', '')); if (id) ids.add(id); }
        }
      }
      return ids;
    }
    /**
     * The STEP ids of a model's ceilings: IfcCovering with PredefinedType CEILING (the occurrence's own type). An attic is as high as its ceiling (P-1995).
     * @param {string} text the IFC file @returns {Set<number>}
     */
    function ceilingIdsOf(text) {
      const ids = new Set(); for (const m of String(text || '').matchAll(/#(\d+)\s*=\s*IFCCOVERING\s*\(([^;']*(?:'[^']*'[^;']*)*)\)\s*;/gi)) if (/,\s*\.CEILING\.\s*$/i.test(m[2])) ids.add(Number(m[1]));
      return ids;
    }
    /** The names of a frontispiece, as risesOf looks for them. */
    const RISING = 'frontesp|frontisp|gavelkupa';
    /**
     * The parts of a model that rise from its roof (utredning rule 9): each dormer (an IfcRoof aggregated into another IfcRoof, as
     * IFC 4.3 places one and create_dormer writes it) and each element named a frontispiece (frontespis, frontispice, gavelkupa: IFC
     * has no class for one), with the parts aggregated into it, as STEP id → the dormer's or frontispiece's id. A worker reads by this
     * and the readers beside it for a large file, so they stand alone (data/step-scan); RISING says which names it looks for.
     * @param {string} text the IFC file @returns {Map<number, number>}
     */
    function risesOf(text) {
      const s = String(text || '');
      const roofs = new Set(); const named = [];
      for (const m of s.matchAll(/#(\d+)\s*=\s*IFC([A-Z0-9]+)\s*\(\s*'[^']*'\s*,\s*[^,]*,\s*'([^']*)'/gi)) {
        if (m[2].toUpperCase() === 'ROOF') roofs.add(Number(m[1]));
        if (/frontesp|frontisp|gavelkupa/i.test(m[3])) named.push(Number(m[1]));
      }
      const parts = new Map();
      for (const m of s.matchAll(/=\s*IFCRELAGGREGATES\s*\((?:[^,]*,){4}\s*#(\d+)\s*,\s*\(([^)]*)\)\s*\)\s*;/gi)) {
        parts.set(Number(m[1]), m[2].split(',').map((r) => Number(r.trim().replace('#', ''))).filter(Boolean));
      }
      const out = new Map();
      const add = (id) => { if (out.has(id)) return; out.set(id, id); for (const p of parts.get(id) || []) out.set(p, id); };
      for (const [host, list] of parts) if (roofs.has(host)) for (const id of list) if (roofs.has(id)) add(id);
      for (const id of named) add(id);
      return out;
    }
    /**
     * The spaces the model calls external (IfcSpace with PredefinedType .EXTERNAL. in IFC4, InteriorOrExteriorSpace .EXTERNAL. in
     * IFC2X3: the tenth attribute in both): the open area's candidates (data/plan-meter.openAreaOf). @param {string} text @returns {Set<number>}
     */
    function externalSpacesOf(text) {
      const ids = new Set();
      for (const m of String(text || '').matchAll(/#(\d+)\s*=\s*IFCSPACE\s*\(([^;']*(?:'[^']*'[^;']*)*)\)\s*;/gi)) if (/,\s*\.EXTERNAL\.\s*,[^,]*$/i.test(m[2])) ids.add(Number(m[1]));
      return ids;
    }
    /**
     * What stands in a model without being part of a building: a road's and a railway's layers, rails, kerbs, signs and signals, the lines
     * they follow, earthworks and the ground (G425, G426). In capitals too, as a file writes a class.
     */
    const NOT_BUILDING = /^Ifc(Course|Pavement|Kerb|Rail|TrackElement|Sign|Signal|Alignment\w*|Referent|Linear(Element|PositioningElement)|Earthworks(Cut|Fill|Element)|ReinforcedSoil|Geo(slice|model|technical\w*)|Borehole|(Solid|Void|Water)Stratum|CivilElement|SurfaceFeature|VirtualElement|Annotation|Grid)$/i;
    /** The parts of a building, of a model's. @template {{kind?: string}} P @param {P[]} parts @returns {P[]} */
    const builtOf = (parts) => parts.filter((p) => !NOT_BUILDING.test(str(p.kind)));
    /**
     * The building from its elements' triangles in its own coordinates: its building area (byggnadsarea) as cells on a grid seen
     * from above, sampled in SWEREF 99 TM, the area left out (eaves, parts over 3 m, parts under the ground), an outline for the maps
     * (the hull of the counted cells), its lowest and highest point, absolute where the placement gives the model's elevation.
     * The ground is the terrain under the building's middle when `groundAt` gives it and the model its elevation, else the model's
     * own lowest point. Drawn in slices: `turn` is awaited now and then so that the page is never blocked long.
     * @param {Array<{tris: ArrayLike<number>, roof?: boolean, ceiling?: boolean, storey?: string, kind?: string, rise?: number|string|null}>} parts each
     *   part's triangles as flat x, y, z (three corners each), the storey and kind it belongs to, and the dormer or frontispiece it is
     *   part of (risesOf)
     * @param {{toTM: Function, z0: number|null}} place
     * @param {{groundAt?: ((e: number, n: number) => number|null)|null, turn?: (() => Promise<any>)|null, levels?: Array<{name: string, elevation: number|null}>}} [o]
     *   `levels` the storeys' floor levels in the model's heights (IfcBuildingStorey's elevation), else the top of the storey's lowest slab, and without one its lowest point, stands for its floor
     */
    async function buildingOf(parts, place, o = {}) {
      const turn = o.turn || null;
      // The page's turn by the clock (P-1906): a large model has millions of corners, and a count of them says nothing of the time.
      let since = performance.now(); const breathe = async () => { if (turn && performance.now() - since > 16) { await turn(); since = performance.now(); } };
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; let zMin = Infinity; let zMax = -Infinity;
      // The storeys and kinds the parts name, each with its lowest and highest point.
      const storeys = []; const kinds = []; const sIndex = new Map(); const kIndex = new Map();
      const groupOf = (list, index, name) => { if (!index.has(name)) { index.set(name, list.length); list.push({ name, base: Infinity, top: -Infinity }); } return index.get(name); };
      const partGroups = parts.map((p) => [groupOf(storeys, sIndex, str(p.storey)), groupOf(kinds, kIndex, str(p.kind))]);
      const grounded = parts.map((p) => FOUNDATION.test(str(p.kind)) && !p.roof); if (parts.every((p, i) => grounded[i] || p.roof)) grounded.fill(false);
      const bodied0 = new Set(partGroups.filter((_g, i) => !grounded[i]).map((g) => g[0]));
      let stood = Infinity;
      const riseOf = (p) => (p.rise === null || p.rise === undefined || p.rise === '' ? null : String(p.rise));
      // The roof's top and its faces' pitches (P3): the area of the faces by their slope, edges and walls left out. The roof's top
      // without the parts that rise from it, each of those with its lowest and highest point, and the windows' boxes (rule 9).
      const spans = /** @type {Array<[number, number]>} */ ([]);
      let roofMax = -Infinity; let roofBase = -Infinity; const slopes = new Map(); const riseBox = new Map(); const windows = [];
      for (let pi = 0; pi < parts.length; pi++) {
        await breathe();
        const p = parts[pi]; const v = p.tris; const st = storeys[partGroups[pi][0]]; const rise = riseOf(p);
        const box = rise ? riseBox.get(rise) || { min: Infinity, max: -Infinity, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity } : null;
        if (rise) riseBox.set(rise, box);
        const span = /** @type {[number, number]} */ ([Infinity, -Infinity]); spans.push(span);
        const wb = str(p.kind) === 'IfcWindow' ? [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] : null;
        for (let i = 0; i + 2 < v.length; i += 3) {
          if (i % 9000 === 8997) await breathe();
          const x = v[i]; const y = v[i + 1]; const z = v[i + 2];
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < zMin) zMin = z; if (z > zMax) zMax = z;
          if (z < span[0]) span[0] = z; if (z > span[1]) span[1] = z;
          if (!grounded[pi]) { if (z < stood) stood = z; if (z < st.base) st.base = z; if (z > st.top) st.top = z; }
          if (p.roof && z > roofMax) roofMax = z;
          if (p.roof && !rise && z > roofBase) roofBase = z;
          if (box) { if (z < box.min) box.min = z; if (z > box.max) box.max = z; if (x < box.x0) box.x0 = x; if (x > box.x1) box.x1 = x; if (y < box.y0) box.y0 = y; if (y > box.y1) box.y1 = y; }
          if (wb) { if (x < wb[0]) wb[0] = x; if (y < wb[1]) wb[1] = y; if (z < wb[2]) wb[2] = z; if (x > wb[3]) wb[3] = x; if (y > wb[4]) wb[4] = y; if (z > wb[5]) wb[5] = z; }
        }
        // A storey of nothing but foundations is as high as they are.
        if (grounded[pi] && span[1] >= span[0] && !bodied0.has(partGroups[pi][0])) { st.base = Math.min(st.base, span[0]); st.top = Math.max(st.top, span[1]); }
        if (wb && wb[3] >= wb[0]) windows.push({ pi, x: (wb[0] + wb[3]) / 2, y: (wb[1] + wb[4]) / 2, z: (wb[2] + wb[5]) / 2, area: Math.max(wb[3] - wb[0], wb[4] - wb[1]) * (wb[5] - wb[2]) });
        if (p.roof) {
          for (let t = 0; t + 8 < v.length; t += 9) {
            const ux = v[t + 3] - v[t]; const uy = v[t + 4] - v[t + 1]; const uz = v[t + 5] - v[t + 2];
            const wx = v[t + 6] - v[t]; const wy = v[t + 7] - v[t + 1]; const wz = v[t + 8] - v[t + 2];
            const nx = uy * wz - uz * wy; const ny = uz * wx - ux * wz; const nz = ux * wy - uy * wx;
            const len = Math.hypot(nx, ny, nz);
            if (!(len > 1e-9)) continue;
            const deg = Math.atan2(Math.hypot(nx, ny), Math.abs(nz)) * 180 / Math.PI;
            if (deg >= WALL_PITCH) continue;
            const key = Math.round(deg * 2) / 2;
            slopes.set(key, (slopes.get(key) || 0) + len / 2);
          }
        }
      }
      // A window in a dormer's or frontispiece's front belongs to it (create_dormer fills an opening in the front wall).
      const riseAt = parts.map(riseOf);
      for (const w of windows) {
        if (riseAt[w.pi]) continue;
        for (const [id, b] of riseBox) if (w.x >= b.x0 - 0.3 && w.x <= b.x1 + 0.3 && w.y >= b.y0 - 0.3 && w.y <= b.y1 + 0.3 && w.z >= b.min && w.z <= b.max) { riseAt[w.pi] = id; break; }
      }
      // The steepest and the flattest pitch with at least PITCH_AREA of faces (both faces of a roof slab count, alike).
      const pitches = Array.from(slopes.entries()).filter(([, a]) => a >= PITCH_AREA).map(([d]) => d).sort((a, b) => a - b);
      const pitch = pitches.length ? { max: pitches[pitches.length - 1], min: pitches[0] } : null;
      const z0 = place.z0 === null || place.z0 === undefined ? null : place.z0;
      const abs = (z) => (z0 === null ? null : r2(z0 + z));
      const empty = { buried: null, sunk: false, ring: [], ringLonLat: [], area: 0, samples: [], under: [], excluded: { eave: 0, high: 0, under: 0, low: 0, stairs: 0 }, cell: 0, base: zMin, top: zMax, height: 0, baseAbs: null, topAbs: null, roofTop: null, roofTopAbs: null, pitch: null, gross: null, ground: { from: 'model', height: null }, storeys: [], kinds: [], coverOf: () => ({ storeys: [], kinds: [] }), z0, facades: [], outline: [], compound: false, bodies: [] };
      if (!(x1 >= x0) || !(y1 >= y0)) return empty;
      // The ground in the model's own heights.
      let gz = stood < Infinity ? stood : zMin; let ground = { from: 'model', height: null };
      if (o.groundAt && z0 !== null) {
        const c = place.toTM((x0 + x1) / 2, (y0 + y1) / 2);
        const g = o.groundAt(c[0], c[1]);
        if (Number.isFinite(g)) { gz = /** @type {number} */ (g) - z0; ground = { from: 'terrain', height: g }; }
      }
      // A building wholly under the ground (its height is wrong, or it is a building underground): how far its top lies under. Its area and
      // facades are then measured as if it stood on the ground, for else only a roof here and there would count (G658).
      const level = gz; const buried = ground.from === 'terrain' && zMax <= gz + SLACK ? Math.max(0, r2(gz - zMax)) : null;
      if (buried !== null) gz = zMin;
      // The grid: cells of s metres from the lowest corner, at most CELLS of them.
      const s = Math.max(MIN_CELL, Math.sqrt(((x1 - x0) * (y1 - y0)) / CELLS));
      const nx = Math.max(1, Math.ceil((x1 - x0) / s - 1e-9)); const ny = Math.max(1, Math.ceil((y1 - y0) / s - 1e-9));
      const n = nx * ny;
      const low = new Float32Array(n).fill(Infinity); const high = new Float32Array(n).fill(-Infinity); const roof = new Uint8Array(n);
      // The underside of the sloping roof in each cell, and that of the dormers' roofs (the measurable part of a storey under them).
      const slopeLow = new Float32Array(n).fill(Infinity); const riseLow = new Float32Array(n).fill(Infinity); let sloping = false;
      const roofLow = new Float32Array(n).fill(Infinity); const stair = new Uint8Array(n); const footed = new Uint8Array(n);
      // The top of the parts in each cell, fittings on the roof and outdoor stairs left out (the facades' heights).
      const topz = new Float32Array(n).fill(-Infinity);
      // The same without the parts that rise from the roof, and each of those parts' tops per cell (rule 9).
      const baseTop = new Float32Array(n).fill(-Infinity); const riseTops = new Map();
      // One bit per cell for each storey and kind: the cells its parts cover from above.
      const bytes = Math.ceil(n / 8);
      const sBits = storeys.map(() => new Uint8Array(bytes)); const kBits = kinds.map(() => new Uint8Array(bytes));
      let done = 0;
      for (let pi = 0; pi < parts.length; pi++) {
        const p = parts[pi];
        const v = p.tris; const isRoof = !!p.roof; const isStair = !isRoof && OUTDOOR.test(str(p.kind)); const isFitting = FITTINGS.test(str(p.kind));
        const rise = riseAt[pi]; let tops = rise ? riseTops.get(rise) : null;
        if (rise && !tops) riseTops.set(rise, tops = new Map());
        const sb = sBits[partGroups[pi][0]]; const kb = kBits[partGroups[pi][1]];
        for (let t = 0; t + 8 < v.length; t += 9) {
          if (++done % 500 === 0) await breathe();
          const ax = v[t]; const ay = v[t + 1]; const az = v[t + 2]; const bx = v[t + 3]; const by = v[t + 4]; const bz = v[t + 5]; const cx = v[t + 6]; const cy = v[t + 7]; const cz = v[t + 8];
          const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
          if (!(Math.abs(d) > 1e-12)) continue; // seen from above a wall's side is a line, drawn by its top and bottom
          let slope = null;
          if (isRoof) {
            const wx = (by - ay) * (cz - az) - (bz - az) * (cy - ay); const wy = (bz - az) * (cx - ax) - (bx - ax) * (cz - az); const deg = Math.atan2(Math.hypot(wx, wy), Math.abs(d)) * 180 / Math.PI;
            if (deg >= SLOPE && deg < WALL_PITCH) { slope = rise ? riseLow : slopeLow; sloping = true; }
          }
          const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / s - 0.5 - 1e-9)); const i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / s - 0.5 + 1e-9));
          const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - y0) / s - 0.5 - 1e-9)); const j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - y0) / s - 0.5 + 1e-9));
          for (let j = j0; j <= j1; j++) {
            const py = y0 + (j + 0.5) * s;
            for (let i = i0; i <= i1; i++) {
              const px = x0 + (i + 0.5) * s;
              const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / d; const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / d; const w2 = 1 - w0 - w1;
              if (w0 < -1e-9 || w1 < -1e-9 || w2 < -1e-9) continue;
              const k = j * nx + i;
              kb[k >> 3] |= 1 << (k & 7); if (grounded[pi]) { footed[k] = 1; continue; }
              sb[k >> 3] |= 1 << (k & 7);
              const z = w0 * az + w1 * bz + w2 * cz;
              if (!isStair && !isFitting && z > topz[k]) topz[k] = z;
              if (!isStair && !isFitting) { if (tops) { if (!(tops.get(k) >= z)) tops.set(k, z); } else if (z > baseTop[k]) baseTop[k] = z; }
              if (slope && z < slope[k]) slope[k] = z;
              if (isRoof) { roof[k] = 1; if (z < roofLow[k]) roofLow[k] = z; continue; }
              if (isStair) { stair[k] = 1; continue; }
              if (z < low[k]) low[k] = z; if (z > high[k]) high[k] = z;
            }
          }
        }
      }
      // Each cell: 1 counted, 2 over CANTILEVER (counted below when it reaches far enough out), 3 under the ground, 4 roof only (an
      // eave or a roof of its own), 5 an eave left out, 6 a low part (top under LOW_PART, no roof over it), 7 an outdoor stair or ramp.
      const cls = new Uint8Array(n);
      // A house whose walls and floors lie under the ground while its roof stands over it (P-2186): most of the body has nothing over the ground
      // but the roof. It is measured as if it stood on the ground, and said so; a cellar that reaches out under an eave is but a small part.
      let body = 0; let deep = 0;
      if (ground.from === 'terrain' && buried === null) for (let k = 0; k < n; k++) if (low[k] !== Infinity) { body++; if (roof[k] && high[k] <= gz + SLACK && topz[k] > gz + SLACK) deep++; }
      const sunk = deep > body / 2; if (sunk) gz = zMin;
      for (let k = 0; k < n; k++) {
        if (low[k] !== Infinity) cls[k] = high[k] <= gz + SLACK ? 3 : high[k] - gz < LOW_PART - 1e-6 && !roof[k] ? 6 : low[k] - gz <= CANTILEVER + 1e-6 ? 1 : 2;
        else if (roof[k]) cls[k] = 4;
        else if (stair[k]) cls[k] = 7;
        else if (footed[k]) cls[k] = 3;
      }
      const reaches = (c) => c === 4 || c === 2;
      // How far each roof-only cell is from the counted body (a chamfer distance through roof cells), and each group of them
      // counted when it reaches further out than EAVE, or stands apart (a carport's roof, a canopy on posts).
      const dist = new Float32Array(n).fill(Infinity);
      for (let k = 0; k < n; k++) if (cls[k] === 1) dist[k] = 0;
      // A diagonal step costs as much as a straight one: an eave is measured square to the walls, so its corner is as far out as its sides.
      const diag = s;
      let moved = true; const relax = (k, kk, w) => { if (kk >= 0 && kk < n && dist[kk] + w < dist[k] - 1e-4) { dist[k] = dist[kk] + w; moved = true; } };
      // Over again until nothing changes: the way to an eave's corner may lead round a cellar under it, which one sweep each way does not find.
      for (let round = 0; moved && round < 8; round++) { moved = false; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i; if (!reaches(cls[k])) continue;
        if (i > 0) relax(k, k - 1, s); if (j > 0) { relax(k, k - nx, s); if (i > 0) relax(k, k - nx - 1, diag); if (i < nx - 1) relax(k, k - nx + 1, diag); }
      }
      for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
        const k = j * nx + i; if (!reaches(cls[k])) continue;
        if (i < nx - 1) relax(k, k + 1, s); if (j < ny - 1) { relax(k, k + nx, s); if (i < nx - 1) relax(k, k + nx + 1, diag); if (i > 0) relax(k, k + nx - 1, diag); }
      } }
      if (turn) await turn();
      // Each group of roof-only cells, and each group of parts over CANTILEVER, by its lowest point and how far it reaches (6.4.2).
      const seen = new Uint8Array(n);
      for (let k = 0; k < n; k++) {
        const kind = cls[k];
        if (!reaches(kind) || seen[k]) continue;
        const group = [k]; seen[k] = 1; let far = 0; let lowest = Infinity;
        for (let q = 0; q < group.length; q++) {
          const c = group[q]; if (dist[c] > far) far = dist[c];
          const z = kind === 4 ? roofLow[c] : low[c]; if (z < lowest) lowest = z;
          const i = c % nx;
          for (const kk of [i > 0 ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, c - nx, c + nx]) if (kk >= 0 && kk < n && cls[kk] === kind && !seen[kk]) { seen[kk] = 1; group.push(kk); }
        }
        const over = lowest - gz;
        const keep = (over <= CANTILEVER + 1e-6 && far > EAVE + s / 2) || (over <= HIGH_TOP + 1e-6 && far > HIGH_REACH + s / 2);
        const mark = keep ? 1 : kind === 4 ? 5 : 2;
        for (const c of group) cls[c] = mark;
      }
      // The counted cells: their area, samples in SWEREF 99 TM on a coarser grid, and the outline from each row's ends.
      const counts = [0, 0, 0, 0, 0, 0, 0, 0];
      for (let k = 0; k < n; k++) counts[cls[k]]++;
      const sampleCells = [];
      const stepOf = (total) => Math.max(1, Math.ceil(Math.sqrt(total / SAMPLES)));
      const sampleOf = (want, total) => {
        const g = stepOf(total);
        const out = [];
        const take = (k) => { out.push(place.toTM(x0 + (k % nx + 0.5) * s, y0 + (Math.floor(k / nx) + 0.5) * s)); if (want === 1) sampleCells.push(k); };
        for (let j = Math.floor(g / 2); j < ny; j += g) for (let i = Math.floor(g / 2); i < nx; i += g) if (cls[j * nx + i] === want) take(j * nx + i);
        if (!out.length && total) for (let k = 0; k < n; k++) if (cls[k] === want) { take(k); break; }
        return out;
      };
      const has = (bits, k) => (bits[k >> 3] >> (k & 7)) & 1;
      // The building area each storey and kind covers, and each storey's own area seen from above for the gross area (also over
      // CANTILEVER and under the ground, not eaves).
      const sCount = storeys.map(() => 0); const kCount = kinds.map(() => 0); const gCount = storeys.map(() => 0);
      // Each sample stands for the counted cells about it, and holds how many of them each storey and kind covers: whether the sample's own
      // cell has a wall would say too much or too little of a wall about as thin as the samples lie apart (J161).
      const samples = sampleOf(1, counts[1]); const about = stepOf(counts[1]); const nearest = nearestOf(sampleCells, nx, ny, about);
      const sNear = storeys.map(() => new Uint32Array(samples.length)); const kNear = kinds.map(() => new Uint32Array(samples.length));
      for (let k = 0; k < n; k++) {
        if (turn && k % 100000 === 99999) await turn();
        const c = cls[k];
        if (!c || c > 3) continue;
        const at = c === 1 ? nearest(k) : 0;
        for (let q = 0; q < sBits.length; q++) if (has(sBits[q], k)) { gCount[q]++; if (c === 1) { sCount[q]++; sNear[q][at]++; } }
        if (c === 1) for (let q = 0; q < kBits.length; q++) if (has(kBits[q], k)) { kCount[q]++; kNear[q][at]++; }
      }
      const corners = [];
      for (let j = 0; j < ny; j++) {
        let a = -1; let b = -1;
        for (let i = 0; i < nx; i++) if (cls[j * nx + i] === 1) { if (a < 0) a = i; b = i; }
        if (a < 0) continue;
        for (const [x, y] of [[a, j], [b + 1, j], [a, j + 1], [b + 1, j + 1]]) corners.push(place.toTM(x0 + x * s, y0 + y * s));
      }
      const ring = hull(corners);
      const cell = s * s;
      // The windows by the cell their middle lies in, for the glass share of a dormer's front.
      const glass = windows.map((w) => ({ k: Math.min(ny - 1, Math.max(0, Math.floor((w.y - y0) / s))) * nx + Math.min(nx - 1, Math.max(0, Math.floor((w.x - x0) / s))), area: w.area }));
      const fronts = await facadesOf({ cls, low, topz, nx, ny, s, x0, y0, gz, toTM: place.toTM, turn, baseTop, riseTops, riseBox, roofBase, glass });
      // The storeys each body holds (rule 21): those covering BODY_STOREY of its cells.
      const bodies = fronts ? fronts.bodies : [];
      if (bodies.length) {
        const per = bodies.map(() => storeys.map(() => 0)); const size = bodies.map(() => 0);
        for (let k = 0; k < n; k++) {
          const bi = fronts.bodyOf[k] - 1;
          if (bi < 0 || cls[k] !== 1) continue;
          size[bi]++;
          for (let q = 0; q < sBits.length; q++) if (has(sBits[q], k)) per[bi][q]++;
        }
        bodies.forEach((b, bi) => { b.storeys = storeys.filter((st, q) => size[bi] && per[bi][q] >= BODY_STOREY * size[bi]).map((st) => st.name); });
      }
      // Each storey's floor: its IfcBuildingStorey's elevation when the model gives it, else the top of its lowest slab (one that lies at the storey's
      // foot, not its ceiling), else its lowest point (said).
      const slabs = storeys.map(() => /** @type {[number, number]|null} */ (null));
      parts.forEach((p, i) => { const q = partGroups[i][0]; const x = spans[i]; if (!p.roof && /^IfcSlab/.test(str(p.kind)) && x[1] - x[0] < 1 && x[1] - storeys[q].base < 1.2 && (!slabs[q] || x[0] < slabs[q][0])) slabs[q] = x; });
      const floors = new Map((o.levels || []).filter((l) => l && Number.isFinite(l.elevation)).map((l) => [str(l.name), Number(l.elevation)]));
      const floorOf = (st) => { const slab = slabs[storeys.indexOf(st)]; return r2(floors.has(st.name) ? /** @type {number} */ (floors.get(st.name)) : slab ? slab[1] : st.base); };
      // A storey that holds a roof and nothing but its parts is that roof, however high (P-1978).
      const roofed = storeys.map(() => false); const bodied = storeys.map(() => false);
      parts.forEach((p, i) => { const q = partGroups[i][0]; if (p.roof) roofed[q] = true; else if (!ROOFWORK.test(str(p.kind)) && !FITTINGS.test(str(p.kind))) bodied[q] = true; });
      const leftOf = (st, q) => (r2(st.top) - floorOf(st) < LOW_STOREY ? 'low' : roofed[q] && !bodied[q] ? 'roof' : '');
      /** The cells of what lies over a floor too low to stand under: ceilings, and beams with what is between them. @param {number} floor @param {(k: number) => number} under the roof there @param {(k: number) => any} inside */
      const overheadOf = async (floor, under, inside) => {
        const low0 = floor + OVER_FLOOR; const low1 = floor + MEASURED_HIGH - 1e-3; const mask = new Uint8Array(n); const stood = new Uint8Array(n); let some = false; let beams = false;
        for (let pi = 0; pi < parts.length; pi++) {
          const p = parts[pi]; if (p.roof || !(p.ceiling || OVERHEAD.test(str(p.kind))) || !(spans[pi][1] > low0) || !(spans[pi][0] < low1)) continue;
          const v = p.tris; const beam = !p.ceiling && !/^Ifc(Slab|Plate)$/.test(str(p.kind)); await breathe();
          for (let t = 0; t + 8 < v.length; t += 9) {
            const [ax, ay, az, bx, by, bz, cx, cy, cz] = [v[t], v[t + 1], v[t + 2], v[t + 3], v[t + 4], v[t + 5], v[t + 6], v[t + 7], v[t + 8]]; const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
            // A beam may be thinner than a cell: the cells its edges pass are its own too.
            if (beam) for (const [px, py, pz, qx, qy, qz] of [[ax, ay, az, bx, by, bz], [bx, by, bz, cx, cy, cz], [cx, cy, cz, ax, ay, az]]) {
              const steps = Math.max(1, Math.ceil(Math.hypot(qx - px, qy - py) / s * 2));
              for (let e = 0; e <= steps; e++) { const z = pz + (qz - pz) * e / steps; if (!(z > low0 && z < low1)) continue; const i = Math.floor((px + (qx - px) * e / steps - x0) / s); const j = Math.floor((py + (qy - py) * e / steps - y0) / s); if (i >= 0 && j >= 0 && i < nx && j < ny) { mask[j * nx + i] = mask[j * nx + i] || 2; some = true; beams = true; } }
            }
            if (!(Math.abs(d) > 1e-12)) continue;
            const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / s - 0.5 - 1e-9)); const i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / s - 0.5 + 1e-9));
            const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - y0) / s - 0.5 - 1e-9)); const j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - y0) / s - 0.5 + 1e-9));
            for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
              const px = x0 + (i + 0.5) * s; const py = y0 + (j + 0.5) * s; const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / d; const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / d; const w2 = 1 - w0 - w1;
              if (w0 < -1e-9 || w1 < -1e-9 || w2 < -1e-9) continue;
              const z = w0 * az + w1 * bz + w2 * cz; if (!(z > low0 && z < low1)) continue;
              // A slab with room to stand on it too is a floor of its own, a level higher than the storey's; nobody stands on a ceiling or on bare beams.
              const k = j * nx + i; if (!p.ceiling && !beam && !(under(k) - z < MEASURED_HIGH)) { stood[k] = 1; continue; }
              mask[k] = beam ? mask[k] || 2 : 1; some = true; if (beam) beams = true;
            }
          }
        }
        if (beams) {
          // Beams with no more than BEAM_GAP between them, or to the storey's edge, close the room as a ceiling does: grown by half of it, and shrunk again.
          const lim = BEAM_GAP / 2 / s; let f = await distanceOf((k) => mask[k] === 2 || !inside(k), nx, ny, breathe); const grown = new Uint8Array(n); for (let k = 0; k < n; k++) { const i = k % nx; const j = (k - i) / nx; grown[k] = Math.min(Math.sqrt(f[k]), i + 1, j + 1, nx - i, ny - j) <= lim ? 1 : 0; }
          f = await distanceOf((k) => !grown[k], nx, ny, breathe); for (let k = 0; k < n; k++) if (Math.sqrt(f[k]) > lim && inside(k)) mask[k] = 1;
        }
        if (some) for (let k = 0; k < n; k++) if (stood[k]) mask[k] = 0;
        return some ? mask : null;
      };
      // What of each storey is high enough under the sloping roof, and under the ceiling or the collar beams where they are drawn.
      const measured = gCount.slice();
      if (sloping) {
        for (let q = 0; q < storeys.length; q++) {
          if (!gCount[q] || leftOf(storeys[q], q)) continue;
          const floor = floorOf(storeys[q]); const own = new Uint8Array(n); const tall = new Uint8Array(n); let some = false;
          // A dormer lifts the roof it stands in.
          const under0 = (k) => (riseLow[k] < Infinity ? Math.max(riseLow[k], slopeLow[k] < Infinity ? slopeLow[k] : -Infinity) : slopeLow[k]); const over = await overheadOf(floor, under0, (k) => cls[k] && cls[k] <= 3 && has(sBits[q], k));
          for (let k = 0; k < n; k++) {
            if (!cls[k] || cls[k] > 3 || !has(sBits[q], k)) continue;
            // A roof well under the storey's floor is a lower part's, which the storey goes on over; under a flat roof nothing is judged.
            const under = under0(k);
            own[k] = 1; tall[k] = under === Infinity || under < floor - 1 || (under - floor >= MEASURED_HIGH - 1e-3 && !(over && over[k])) ? 1 : 0; if (!tall[k]) some = true;
          }
          if (some) measured[q] = await measurable(own, tall, nx, ny, s, breathe);
        }
      }
      const storeyList = storeys.map((st, q) => ({ name: st.name, area: r2(sCount[q] * cell), gross: r2(gCount[q] * cell), base: r2(st.base), top: r2(st.top), topAbs: abs(st.top), floor: floorOf(st), measured: r2(measured[q] * cell), left: leftOf(st, q), told: floors.has(st.name) })).sort((a, b) => a.base - b.base || a.name.localeCompare(b.name));
      const kindList = kinds.map((k, q) => ({ name: k.name, area: r2(kCount[q] * cell) })).filter((k) => k.area > 0).sort((a, b) => b.area - a.area || a.name.localeCompare(b.name));
      /** The storeys and kinds about the i-th sample, each with how many of the counted cells it covers there. @param {number} i @returns {{storeys: Array<[string, number]>, kinds: Array<[string, number]>}} */
      const coverOf = (i) => {
        const list = (/** @type {any[]} */ groups, /** @type {Uint32Array[]} */ near) => groups.map((x, q) => /** @type {[string, number]} */ ([x.name, near[q][i] || 0])).filter((x) => x[1]);
        return { storeys: list(storeys, sNear), kinds: list(kinds, kNear) };
      };
      return {
        ring, ringLonLat: ring.map((p) => geo.swerefToWgs84(p[0], p[1])), area: r2(counts[1] * cell), cell: s,
        samples, under: sampleOf(3, counts[3]), storeys: storeyList, kinds: kindList, coverOf, excluded: { eave: r2(counts[5] * cell), high: r2(counts[2] * cell), under: r2(counts[3] * cell), low: r2(counts[6] * cell), stairs: r2(counts[7] * cell) },
        base: zMin, top: zMax, height: r2(zMax - zMin), baseAbs: abs(zMin), topAbs: abs(zMax), ground, buried, sunk,
        roofTop: roofMax > -Infinity ? r2(roofMax) : null, roofTopAbs: roofMax > -Infinity ? abs(roofMax) : null, pitch,
        gross: grossOf(storeyList, level), z0,
        facades: fronts ? fronts.facades : [], outline: fronts ? fronts.outline : [], compound: fronts ? fronts.compound : false,
        bodies: bodies.map((b) => ({ facades: b.facades, outline: b.outline, area: b.area, storeys: b.storeys || [] })),
      };
    }

    /**
     * The building's facades (PBF 1 kap. 3 §, PLAN 30 a) from the grid it was drawn on. The body is the counted cells whose lowest
     * point is under BODY over the ground (a balcony or a bay that does not reach the ground is no wall), seen in the frame of its
     * smallest enclosing rectangle. Each of the rectangle's four sides has its facade plane where most of its wall lies: the
     * strips' outer edges, the most common within FACADE_TOL, so that small projections and recesses do not move it (BOL; P 642-22).
     * Its z(S) is where a plane at 45° inwards from it touches the building: the highest z − d over the parts' tops, d the distance
     * in from the plane, with the parts outside it (eaves, balconies) and the fittings on the roof left out. The body's outline
     * (each strip's two ends, simplified) is where the ground's mean level is read; a courtyard open to a side is filled.
     * Each facade's z(S) is also told without the parts that rise from the roof (`base`), with each dormer or frontispiece that
     * raises it and its measures (`rises`, utredning rule 9). A compound building is also split into bodies (rule 10, `bodies`), each
     * with its own facades, and `bodyOf` gives the body of each counted cell (1-based, 0 for none).
     * @param {{cls: Uint8Array, low: Float32Array, topz: Float32Array, nx: number, ny: number, s: number, x0: number, y0: number, gz: number, toTM: Function, turn: Function|null,
     *   baseTop?: Float32Array, riseTops?: Map<string, Map<number, number>>, riseBox?: Map<string, {min: number, max: number}>, roofBase?: number, glass?: Array<{k: number, area: number}>}} g
     * @returns {Promise<{facades: any[], outline: number[][], compound: boolean, bodies: any[], bodyOf: Uint8Array}|null>}
     */
    async function facadesOf(g) {
      const { cls, low, topz, nx, ny, s, x0, y0, gz, toTM, turn } = g;
      const n = nx * ny;
      const body = (k) => cls[k] === 1 && low[k] - gz < BODY;
      const ends = []; let count = 0;
      for (let j = 0; j < ny; j++) {
        let a = -1; let b = -1;
        for (let i = 0; i < nx; i++) if (body(j * nx + i)) { count++; if (a < 0) a = i; b = i; }
        if (a >= 0) ends.push([x0 + a * s, y0 + j * s], [x0 + (b + 1) * s, y0 + j * s], [x0 + a * s, y0 + (j + 1) * s], [x0 + (b + 1) * s, y0 + (j + 1) * s]);
      }
      const h = hull(ends);
      if (h.length < 4) return null;
      // The smallest rectangle around the hull, along one of its edges.
      let best = null;
      for (let i = 0; i + 1 < h.length; i++) {
        const a = Math.atan2(h[i + 1][1] - h[i][1], h[i + 1][0] - h[i][0]);
        const c = Math.cos(a); const sn = Math.sin(a);
        let u0 = Infinity; let u1 = -Infinity; let v0 = Infinity; let v1 = -Infinity;
        for (const p of h) {
          const u = p[0] * c + p[1] * sn; const v = -p[0] * sn + p[1] * c;
          if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
        }
        const area = (u1 - u0) * (v1 - v0);
        if (!best || area < best.area - 1e-9) best = { c, sn, u0, u1, v0, v1, area };
      }
      const { c, sn, u0, v0 } = best;
      const nu = Math.max(1, Math.ceil((best.u1 - u0) / s)); const nv = Math.max(1, Math.ceil((best.v1 - v0) / s));
      // Per strip across each axis, the body's outer edges.
      const vHi = new Float64Array(nu).fill(-Infinity); const vLo = new Float64Array(nu).fill(Infinity);
      const uHi = new Float64Array(nv).fill(-Infinity); const uLo = new Float64Array(nv).fill(Infinity);
      const uvOf = (k) => { const x = x0 + (k % nx + 0.5) * s; const y = y0 + (Math.floor(k / nx) + 0.5) * s; return [x * c + y * sn, -x * sn + y * c]; };
      const bin = (w, w0, m) => Math.min(m - 1, Math.max(0, Math.floor((w - w0) / s)));
      for (let k = 0; k < n; k++) {
        if (!body(k)) continue;
        const [u, v] = uvOf(k);
        const iu = bin(u, u0, nu); const iv = bin(v, v0, nv);
        if (v > vHi[iu]) vHi[iu] = v; if (v < vLo[iu]) vLo[iu] = v; if (u > uHi[iv]) uHi[iv] = u; if (u < uLo[iv]) uLo[iv] = u;
      }
      if (turn) await turn();
      const xyOf = (u, v) => [u * c - v * sn, u * sn + v * c];
      // Each side: its strips' outer edges as w (outwards larger), the plane where the most of them lie, and its extent.
      const sides = [['v+', vHi, 1, u0], ['v-', vLo, -1, u0], ['u+', uHi, 1, v0], ['u-', uLo, -1, v0]].map(([side, pos, sign, base]) => {
        const list = [];
        for (let i = 0; i < pos.length; i++) if (Number.isFinite(pos[i])) list.push([sign * pos[i], i]);
        list.sort((p, q) => q[0] - p[0]);
        const w = Math.max(FACADE_TOL, 2 * s);
        let top = 0; let most = 0;
        for (let i = 0, j = 0; i < list.length; i++) {
          if (j < i) j = i;
          while (j < list.length && list[j][0] >= list[i][0] - w) j++;
          if (j - i > most) { most = j - i; top = i; }
        }
        const plane = list[top][0] + s / 2;
        let a = Infinity; let b = -Infinity;
        for (let i = top; i < top + most; i++) { if (list[i][1] < a) a = list[i][1]; if (list[i][1] > b) b = list[i][1]; }
        const along = (i) => base + i * s;
        const at = (t) => (side[0] === 'v' ? xyOf(t, sign * plane) : xyOf(sign * plane, t));
        return { side, sign, plane, length: most * s, from: at(along(a)), to: at(along(b + 1)), z: -Infinity };
      });
      // z(S): the highest top − d over the cells inside each plane, first without the parts that rise from the roof (rule 9).
      // Also the tops along the wall just inside each plane (`edge`, d up to 1.5 cells): where the roof meets the wall's outer face,
      // level along an eaves and rising along a gable (PLAN 9 d: the Norwegian gesimshøyde, TEK17 § 6-2).
      const baseTop = g.baseTop || topz;
      const edgeOf = sides.map(() => /** @type {number[]} */ ([]));
      for (const f of sides) f.zb = -Infinity;
      for (let k = 0; k < n; k++) {
        if (turn && k % 200000 === 199999) await turn();
        const z = baseTop[k];
        if (z === -Infinity) continue;
        const [u, v] = uvOf(k);
        sides.forEach((f, fi) => {
          const d = f.plane - f.sign * (f.side[0] === 'v' ? v : u);
          if (d < 0) return;
          if (d <= 1.5 * s && edgeOf[fi].length < EDGE_MAX) edgeOf[fi].push(z);
          const at = z - Math.max(0, d - s / 2);
          if (at > f.zb) f.zb = at;
        });
      }
      sides.forEach((f, fi) => {
        const e = edgeOf[fi].sort((a, b) => a - b);
        f.edge = e.length ? { min: r2(e[0]), mid: r2(e[Math.floor(e.length / 2)]), max: r2(e[e.length - 1]) } : null;
      });
      // Then each dormer and frontispiece that raises a facade's z(S): its width along the facade, its share of the facade's length,
      // how far in from the facade plane it stands, whether it reaches the roof's ridge, and the windows' share of its front.
      for (const f of sides) { f.z = f.zb; f.rises = []; }
      for (const [id, tops] of g.riseTops || []) {
        const box = (g.riseBox && g.riseBox.get(id)) || { min: 0, max: 0 };
        let windows = 0;
        for (const w of g.glass || []) if (tops.has(w.k)) windows += w.area;
        for (const f of sides) {
          let zr = -Infinity; let t0 = Infinity; let t1 = -Infinity; let dMin = Infinity;
          for (const [k, z] of tops) {
            const [u, v] = uvOf(k);
            const d = f.plane - f.sign * (f.side[0] === 'v' ? v : u);
            if (d < 0) continue;
            const t = f.side[0] === 'v' ? u : v;
            if (t < t0) t0 = t; if (t > t1) t1 = t; if (d < dMin) dMin = d;
            const at = z - Math.max(0, d - s / 2);
            if (at > zr) zr = at;
          }
          if (!(zr > f.zb + 0.01)) continue;
          const width = t1 - t0 + s; const front = width * Math.max(box.max - box.min, s);
          f.rises.push({ id, z: zr, width: r2(width), share: f.length > 0 ? r2(width / f.length) : null, setback: r2(Math.max(0, dMin - s / 2)),
            ridge: Number.isFinite(g.roofBase) ? box.max >= /** @type {number} */ (g.roofBase) - 0.1 : null, glass: windows > 0 ? Math.min(1, Math.round((windows / front) * 20) / 20) : 0 });
          if (zr > f.z) f.z = zr;
        }
      }
      // A side in SWEREF 99 TM: its ends, its outward direction and its bearing (grid north, clockwise).
      const inTM = (f) => {
        const a = toTM(f.from[0], f.from[1]); const b = toTM(f.to[0], f.to[1]);
        const mid = [(f.from[0] + f.to[0]) / 2, (f.from[1] + f.to[1]) / 2];
        const dir = f.side[0] === 'v' ? [-sn * f.sign, c * f.sign] : [c * f.sign, sn * f.sign];
        const m = toTM(mid[0], mid[1]); const o = toTM(mid[0] + dir[0], mid[1] + dir[1]);
        const len = Math.hypot(o[0] - m[0], o[1] - m[1]) || 1;
        const out = [(o[0] - m[0]) / len, (o[1] - m[1]) / len];
        const bearing = Math.round(((Math.atan2(out[0], out[1]) * 180 / Math.PI) + 360) % 360);
        return { side: f.side, bearing, length: r2(f.length), from: a, to: b, out, z: r2(f.z) };
      };
      const facades = sides.filter((f) => f.z > -Infinity && f.length > 0).map((f) => Object.assign(inTM(f), {
        base: r2(f.zb), edge: f.edge, rises: f.rises.map((x) => Object.assign({}, x, { z: r2(Math.max(x.z, f.zb)) })) }));
      // The outline: each strip's two ends along u, upper chain forwards and lower backwards, simplified.
      const upper = []; const lower = [];
      for (let i = 0; i < nu; i++) {
        if (!Number.isFinite(vHi[i])) continue;
        upper.push(xyOf(u0 + i * s, vHi[i] + s / 2), xyOf(u0 + (i + 1) * s, vHi[i] + s / 2));
        lower.push(xyOf(u0 + i * s, vLo[i] - s / 2), xyOf(u0 + (i + 1) * s, vLo[i] - s / 2));
      }
      const outline = simplifyRing(upper.concat(lower.reverse()), Math.max(FACADE_TOL, 2 * s)).map((p) => toTM(p[0], p[1]));
      const compound = count * s * s < COMPOUND * best.area;
      // A compound building's bodies (rule 10): the largest rectangles of its body in the frame of its enclosing rectangle, each with
      // its four sides, those against another body inner (no facade), and z(S) over the cells within it.
      const rects = []; const bodyOf = new Uint8Array(compound ? n : 0);
      if (compound) {
        const occ = new Uint8Array(nu * nv); let total = 0;
        for (let k = 0; k < n; k++) if (body(k)) { const [u, v] = uvOf(k); occ[bin(v, v0, nv) * nu + bin(u, u0, nu)] = 1; }
        // A turned grid leaves single empty bins inside the body: filled where both neighbours across them are the body.
        const filled = occ.slice();
        for (let iv = 0; iv < nv; iv++) for (let iu = 0; iu < nu; iu++) {
          const i = iv * nu + iu;
          if (!occ[i] && ((iu > 0 && iu < nu - 1 && occ[i - 1] && occ[i + 1]) || (iv > 0 && iv < nv - 1 && occ[i - nu] && occ[i + nu]))) filled[i] = 1;
        }
        for (let i = 0; i < filled.length; i++) total += filled[i];
        const left = filled.slice();
        while (rects.length < BODIES) {
          const r = largestRect(left, nu, nv);
          if (!r || r.area < BODY_SHARE * total) break;
          for (let iv = r.v0; iv <= r.v1; iv++) for (let iu = r.u0; iu <= r.u1; iu++) left[iv * nu + iu] = 0;
          const uA = u0 + r.u0 * s; const uB = u0 + (r.u1 + 1) * s; const vA = v0 + r.v0 * s; const vB = v0 + (r.v1 + 1) * s;
          const sidesOf = [['v+', 1, vB, uA, uB], ['v-', -1, vA, uA, uB], ['u+', 1, uB, vA, vB], ['u-', -1, uA, vA, vB]].map(([side, sign, pos, a, b]) => {
            let inside = 0; let all = 0;
            if (side[0] === 'v') { const iv = side === 'v+' ? r.v1 + 1 : r.v0 - 1; for (let iu = r.u0; iu <= r.u1; iu++) { all++; if (iv >= 0 && iv < nv && filled[iv * nu + iu]) inside++; } }
            else { const iu = side === 'u+' ? r.u1 + 1 : r.u0 - 1; for (let iv = r.v0; iv <= r.v1; iv++) { all++; if (iu >= 0 && iu < nu && filled[iv * nu + iu]) inside++; } }
            const at = (t) => (side[0] === 'v' ? xyOf(t, pos) : xyOf(pos, t));
            return { side, sign, plane: sign * pos, length: b - a, from: at(a), to: at(b), z: -Infinity, inner: inside > all / 2 };
          });
          rects.push({ uA, uB, vA, vB, area: r.area * s * s, sides: sidesOf, corners: [xyOf(uA, vA), xyOf(uB, vA), xyOf(uB, vB), xyOf(uA, vB)] });
        }
        for (let k = 0; k < n; k++) {
          if (turn && k % 200000 === 199999) await turn();
          const z = topz[k];
          if (z === -Infinity && cls[k] !== 1) continue;
          const [u, v] = uvOf(k);
          for (let bi = 0; bi < rects.length; bi++) {
            const r = rects[bi];
            if (u < r.uA || u >= r.uB || v < r.vA || v >= r.vB) continue;
            if (!bodyOf[k] && cls[k] === 1) bodyOf[k] = bi + 1;
            if (z === -Infinity) continue;
            for (const f of r.sides) { const at = z - Math.max(0, f.plane - f.sign * (f.side[0] === 'v' ? v : u) - s / 2); if (at > f.z) f.z = at; }
          }
        }
      }
      const bodies = rects.length > 1 ? rects.map((r) => ({ area: r2(r.area), facades: r.sides.filter((f) => f.z > -Infinity).map((f) => Object.assign(inTM(f), { inner: f.inner })),
        outline: r.corners.concat([r.corners[0]]).map((p) => toTM(p[0], p[1])), storeys: /** @type {string[]} */ ([]) })) : [];
      return { facades, outline, compound, bodies, bodyOf: bodies.length ? bodyOf : new Uint8Array(n) };
    }
    /**
     * The largest rectangle of ones in a grid of nu × nv cells (rows of nu), by the histogram of each row: its ranges of cells and
     * its area in cells, or null. @param {Uint8Array} grid @param {number} nu @param {number} nv
     * @returns {{u0: number, u1: number, v0: number, v1: number, area: number}|null}
     */
    function largestRect(grid, nu, nv) {
      const hgt = new Int32Array(nu); let best = null;
      for (let iv = 0; iv < nv; iv++) {
        for (let iu = 0; iu < nu; iu++) hgt[iu] = grid[iv * nu + iu] ? hgt[iu] + 1 : 0;
        const stack = [];
        for (let iu = 0; iu <= nu; iu++) {
          const hh = iu < nu ? hgt[iu] : 0;
          let start = iu;
          while (stack.length && stack[stack.length - 1][1] >= hh) {
            const [at, top] = stack.pop();
            const area = top * (iu - at);
            if (area > 0 && (!best || area > best.area)) best = { u0: at, u1: iu - 1, v0: iv - top + 1, v1: iv, area };
            start = at;
          }
          stack.push([start, hh]);
        }
      }
      return best;
    }
    /** An open line simplified to within eps metres (Ramer–Douglas–Peucker). @param {number[][]} pts @param {number} eps */
    function simplifyLine(pts, eps) {
      if (pts.length < 3) return pts.slice();
      const a = pts[0]; const b = pts[pts.length - 1];
      let far = -1; let at = 0;
      for (let i = 1; i < pts.length - 1; i++) { const d = toSegment(pts[i], a, b); if (d > far) { far = d; at = i; } }
      if (far <= eps) return [a, b];
      return simplifyLine(pts.slice(0, at + 1), eps).slice(0, -1).concat(simplifyLine(pts.slice(at), eps));
    }
    /** A ring (open, its points in order) simplified to within eps metres, closed. @param {number[][]} pts @param {number} eps */
    function simplifyRing(pts, eps) {
      if (pts.length < 3) return [];
      let q = 0; let far = -1;
      for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > far) { far = d; q = i; } }
      const one = simplifyLine(pts.slice(0, q + 1), eps); const two = simplifyLine(pts.slice(q).concat([pts[0]]), eps);
      const ring = one.slice(0, -1).concat(two.slice(0, -1));
      return ring.length >= 3 ? ring.concat([ring[0]]) : [];
    }

    // ---- the plan ------------------------------------------------------------------------------------------------------
    /** A row's polygons in SWEREF 99 TM with their box, or null for a row without an area. */
    function areaOf(row) {
      const g = geo.parseGeometry(row.geometri);
      if (!g || !/Polygon$/.test(g.type)) return null;
      const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((rings) => rings.map((ring) => ring.map((p) => geo.wgs84ToSweref(p[0], p[1]))));
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const rings of polys) for (const p of rings[0]) { box[0] = Math.min(box[0], p[0]); box[1] = Math.min(box[1], p[1]); box[2] = Math.max(box[2], p[0]); box[3] = Math.max(box[3], p[1]); }
      const area = polys.reduce((s, rings) => s + Math.abs(pg.ringArea(rings[0])) - rings.slice(1).reduce((h, ring) => h + Math.abs(pg.ringArea(ring)), 0), 0);
      return { row, polys, box, area };
    }
    const inArea = (a, x, y) => x >= a.box[0] && x <= a.box[2] && y >= a.box[1] && y <= a.box[3] && a.polys.some((rings) => pg.inRing(x, y, rings[0]) && !rings.slice(1).some((h) => pg.inRing(x, y, h)));
    /**
     * Which sample a cell belongs to: the one of its own square of `step` cells, else (a square whose sample is no part of the building)
     * the one of the nearest square that has one. @param {number[]} cells the samples' cells @param {number} nx @param {number} ny @param {number} step
     * @returns {(k: number) => number} the sample's place in the list
     */
    function nearestOf(cells, nx, ny, step) {
      const w = Math.ceil(nx / step); const h = Math.ceil(ny / step); const own = new Int32Array(w * h).fill(-1);
      const square = (k) => Math.floor(Math.floor(k / nx) / step) * w + Math.floor((k % nx) / step); const line = [];
      cells.forEach((k, i) => { const b = square(k); if (own[b] < 0) { own[b] = i; line.push(b); } });
      for (let q = 0; q < line.length; q++) {
        const b = line[q]; const x = b % w;
        for (const to of [x ? b - 1 : -1, x < w - 1 ? b + 1 : -1, b - w, b + w]) if (to >= 0 && to < own.length && own[to] < 0) { own[to] = own[b]; line.push(to); }
      }
      return (k) => Math.max(0, own[square(k)]);
    }
    /** Points on a grid inside a ring, at most about `max`. @param {number[][]} ring @param {number} max */
    function samplesIn(ring, max) {
      if (ring.length < 4) return [];
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const p of ring) { box[0] = Math.min(box[0], p[0]); box[1] = Math.min(box[1], p[1]); box[2] = Math.max(box[2], p[0]); box[3] = Math.max(box[3], p[1]); }
      const step = Math.max(0.25, Math.sqrt(((box[2] - box[0]) * (box[3] - box[1])) / max));
      const out = [];
      for (let x = box[0] + step / 2; x < box[2]; x += step) for (let y = box[1] + step / 2; y < box[3]; y += step) if (pg.inRing(x, y, ring)) out.push([x, y]);
      return out;
    }
    /**
     * Whether a prickmark provision covers parts under the ground: only when its words say so ("Marken får inte förses med byggnad,
     * inte heller underjordisk"), not when they allow them ("… får endast förses med underjordiska byggnader"). @param {any} row
     */
    function undergroundCounts(row) {
      const text = [row.formulering, row.underkategori].map(str).join(' ').toLowerCase();
      if (!/underjordisk|under mark/.test(text)) return false;
      return !/endast\s+(?:förses\s+med\s+)?underjordisk|underjordisk[a-zåäö]*\s+(?:byggnad|byggnader|byggnadsdelar|garage|anläggningar)\s+(?:får|tillåts|medges)(?!\s+inte)/.test(text);
    }
    /**
     * The squared distance in cells from each cell to the nearest one of a kind (Felzenszwalb and Huttenlocher).
     * @param {(k: number) => any} is @param {number} nx @param {number} ny @param {() => Promise<void>} breathe @returns {Promise<Float32Array>}
     */
    async function distanceOf(is, nx, ny, breathe) {
      const n = nx * ny; const longest = Math.max(nx, ny); const g = new Float64Array(longest); const v = new Int32Array(longest); const z = new Float64Array(longest + 1);
      const f = new Float32Array(n); for (let k = 0; k < n; k++) f[k] = is(k) ? 0 : 1e9;
      const line = (start, step, len) => {
        let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
        for (let q = 0; q < len; q++) g[q] = f[start + q * step];
        for (let q = 1; q < len; q++) {
          const cut = () => ((g[q] + q * q) - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
          let at = cut(); while (at <= z[k]) { k--; at = cut(); }
          k++; v[k] = q; z[k] = at; z[k + 1] = Infinity;
        }
        k = 0; for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; f[start + q * step] = (q - v[k]) * (q - v[k]) + g[v[k]]; }
      };
      for (let i = 0; i < nx; i++) { if (i % 64 === 63) await breathe(); line(i, nx, ny); }
      for (let j = 0; j < ny; j++) { if (j % 64 === 63) await breathe(); line(j * nx, 1, nx); }
      return f;
    }
    /**
     * How many cells of a storey count: where it is high enough over at least MEASURED_WIDE, and as far past that line.
     * @param {Uint8Array} own the storey's cells @param {Uint8Array} tall those high enough @param {number} nx @param {number} ny
     * @param {number} s a cell in metres @param {() => Promise<void>} breathe @returns {Promise<number>}
     */
    async function measurable(own, tall, nx, ny, s, breathe) {
      const n = nx * ny; const distance = (is) => distanceOf(is, nx, ny, breathe);
      const half = MEASURED_WIDE / 2 / s; const edge = (k) => { const i = k % nx; const j = (k - i) / nx; return Math.min(i, nx - 1 - i, j, ny - 1 - j) + 1; };
      let f = await distance((k) => !tall[k]); const core = new Uint8Array(n); for (let k = 0; k < n; k++) core[k] = tall[k] && Math.min(Math.sqrt(f[k]), edge(k)) >= half - 1e-3 ? 1 : 0;
      f = await distance((k) => core[k]); for (let k = 0; k < n; k++) core[k] = tall[k] && Math.sqrt(f[k]) <= half + 1e-3 ? 1 : 0;
      f = await distance((k) => core[k]); let count = 0; const past = MEASURED_WIDE / s + 1e-3; for (let k = 0; k < n; k++) if (own[k] && Math.sqrt(f[k]) <= past) count++;
      return count;
    }
    /**
     * The gross area (bruttoarea) from the storeys seen from above, but what is no storey (`left`: lower than LOW_STOREY,
     * or only a roof; K29, P-1978), each by its part that is high enough under a sloping roof (`measured`): all of them, and those not wholly under the ground; null when
     * the parts name no storey (a model of one storey still names it). @param {Array<{name: string, gross: number, top: number, measured?: number, left?: string}>} storeys
     * @param {number} gz the ground in the model's heights
     */
    function grossOf(storeys, gz) {
      const named = storeys.filter((st) => st.name);
      if (!named.length) return null;
      const counted = named.filter((st) => !st.left);
      const sum = (list) => r2(list.reduce((a, st) => a + (st.measured === undefined ? st.gross : st.measured), 0));
      return { all: sum(counted), above: sum(counted.filter((st) => st.top > gz + SLACK)), storeys: counted.length };
    }
    const lower = (row) => [row.formulering, row.kategori, row.underkategori].map(str).join(' ').toLowerCase();
    const numberIn = (v) => { const n = Number(String(v === null || v === undefined ? '' : v).trim().replace(/\s/g, '').replace(',', '.')); return String(v === null || v === undefined ? '' : v).trim() && Number.isFinite(n) ? n : null; };
    /**
     * A height provision with a number (P3): what it measures (nock: the ridge, total: the highest point, byggnad: the building
     * height, other), its bound (max, min, exact) and its value above the ground (`height`) or over the zero plane (`absolute`);
     * null for a provision of another kind or without a number. The highest height is read as viz/plan-3d reads it for the volumes.
     * @param {any} row @returns {{measure: string, bound: 'max'|'min'|'exact', height: number|null, absolute: number|null}|null}
     */
    function heightRuleOf(row) {
      const text = lower(row);
      if (!/höjd/.test(text) || /takvinkel|lutning|våning|fri höjd|frihöjd|markens höjd|marknivå|schakt|fyllning|rumshöjd|takfot|bjälklag/.test(text)) return null;
      const measure = /nockhöjd/.test(text) ? 'nock' : /totalhöjd/.test(text) ? 'total' : /byggnadshöjd/.test(text) ? 'byggnad' : 'other';
      const kind = str(row.vardetyp).toLowerCase();
      const bound = /lägsta|minsta/.test(text) || /min/.test(kind) ? 'min' : /exakt/.test(text) || /exakt/.test(kind) ? 'exact' : 'max';
      if (bound === 'max') { const h = plan3d.heightOf(row); return h.height === null && h.absolute === null ? null : { measure, bound, height: h.height, absolute: h.absolute }; }
      const values = str(row.varde).split(';').map(numberIn).filter((v) => v !== null);
      if (!values.length) { const m = text.match(/([+-]?\s?\d+(?:[.,]\d+)?)\s*(?:m\b|meter)/); if (m) values.push(numberIn(m[1])); }
      if (!values.length) return null;
      const v = bound === 'min' ? Math.min(...values) : values[0];
      const absolute = /nollplan|över havet|\+\s?\d/.test(text);
      return absolute ? { measure, bound, height: null, absolute: v } : v > 0 && v < 1000 ? { measure, bound, height: v, absolute: null } : null;
    }
    /** A pitch provision: {bound: max|min, degrees}, or null. @param {any} row */
    function pitchRuleOf(row) {
      const text = lower(row);
      if (!/takvinkel|taklutning/.test(text)) return null;
      const bound = /minsta|lägsta/.test(text) ? 'min' : /största|högsta/.test(text) ? 'max' : null;
      if (!bound) return null;
      let v = numberIn(str(row.varde).split(';')[0]);
      if (v === null) { const m = /(\d+(?:[.,]\d+)?)\s*(?:grader|°)/.exec(text); v = m ? numberIn(m[1]) : null; }
      return v !== null && v >= 0 && v <= 90 ? { bound, degrees: v } : null;
    }
    /** A gross area provision: {bound, m2|percent, above: only above the ground}, or null. @param {any} row */
    function grossRuleOf(row) {
      const text = lower(row);
      if (!/bruttoarea/.test(text)) return null;
      const bound = /minsta/.test(text) ? 'min' : 'max';
      const above = /ovan mark/.test(text);
      const unit = str(row.enhet).toLowerCase();
      const v = numberIn(str(row.varde).split(';')[0]);
      if (v !== null && v > 0) return /%|procent/.test(unit + ' ' + text) && !/m2|m²/.test(unit) ? { bound, percent: v, above } : { bound, m2: v, above };
      const pct = /(\d+(?:[.,]\d+)?)\s*(?:%|procent)/.exec(text);
      if (pct) return { bound, percent: numberIn(pct[1]), above };
      const m2 = /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|kvadratmeter)/.exec(text);
      return m2 ? { bound, m2: numberIn(m2[1]), above } : null;
    }
    /**
     * A placement provision with a least distance to the property boundary ("Byggnad ska placeras minst 4,5 meter från
     * fastighetsgräns", "… får inte placeras närmare fastighetsgräns än 4 meter"): {least: metres}, or null. @param {any} row
     */
    function boundaryRuleOf(row) {
      const text = lower(row);
      if (!/fastighetsgräns|tomtgräns/.test(text) || !/minst|närmare/.test(text)) return null;
      let v = numberIn(str(row.varde).split(';')[0]);
      if (v === null) { const m = /(\d+(?:[.,]\d+)?)\s*(?:m\b|meter)/.exec(text); v = m ? numberIn(m[1]) : null; }
      return v !== null && v >= 0 && v < 1000 ? { least: v } : null;
    }
    /** The distance from a point to a segment. @param {number[]} p @param {number[]} q @param {number[]} r */
    function toSegment(p, q, r) {
      const dx = r[0] - q[0]; const dy = r[1] - q[1]; const l2 = dx * dx + dy * dy;
      const k = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / l2)) : 0;
      return Math.hypot(p[0] - q[0] - k * dx, p[1] - q[1] - k * dy);
    }
    /** Whether two segments cross. */
    function crosses(a, b, c, d) {
      const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
      return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
    }
    /**
     * The least distance between two lines of points (closed rings or open lines), 0 where they cross, or null.
     * @param {number[][]} a @param {number[][]} b @returns {number|null}
     */
    function edgeDistance(a, b) {
      let best = Infinity;
      for (let i = 0; i + 1 < a.length; i++) for (let j = 0; j + 1 < b.length; j++) if (crosses(a[i], a[i + 1], b[j], b[j + 1])) return 0;
      for (const [x, y] of [[a, b], [b, a]]) for (const p of x) for (let i = 0; i + 1 < y.length; i++) best = Math.min(best, toSegment(p, y[i], y[i + 1]));
      return Number.isFinite(best) ? best : null;
    }
    /** A Roman numeral (I–XX) as a number, or null. @param {string} v */
    const roman = (v) => {
      const VAL = { I: 1, V: 5, X: 10 };
      if (!/^[IVX]+$/.test(v)) return null;
      let n = 0;
      for (let i = 0; i < v.length; i++) { const a = VAL[v[i]]; const b = VAL[v[i + 1]] || 0; n += a < b ? -a : a; }
      return n > 0 && n <= 20 ? n : null;
    };
    /**
     * A provision on the number of storeys (utredning rule 21): "Högsta antal våningar är …", "Lägsta …", "Antal våningar är …"
     * (exact), and in older plans a Roman numeral as its sign ("II"; "IIv" or "jämte vindsinredning": an attic may be furnished
     * besides). {bound, count, attic}, or null. @param {any} row
     */
    function storeyRuleOf(row) {
      const text = lower(row);
      if (!/antal våningar|våningsantal|antal våning/.test(text) || /utöver angivet våningsantal|vind icke inredas|vind inte inredas/.test(text)) return null;
      const kind = str(row.vardetyp).toLowerCase();
      const bound = /min/.test(kind) || /lägsta|minsta|minst/.test(text) ? 'min' : /max/.test(kind) || /högsta|högst|största/.test(text) ? 'max' : 'exact';
      const sign = str(row.beteckning).trim();
      const m = /^([IVX]+)(v?)$/.exec(sign);
      let count = numberIn(str(row.varde).split(';')[0]);
      if (count === null && m) count = roman(m[1]);
      if (count === null) { const said = /(?:som|är|högst|lägst)\s+(\d+)/.exec(text); count = said ? Number(said[1]) : null; }
      if (count === null || !(count >= 1 && count <= 100) || Math.round(count) !== count) return null;
      return { bound, count, attic: !!(m && m[2]) || /jämte vind/.test(text) };
    }
    /**
     * The storeys as PBF 1 kap. 4 § counts them (utredning rules 18–20), lowest first, those with no gross area left out: a storey
     * mostly under the ground's mean level is a basement, a storey only when the floor above lies more than 1.5 m over that level (the
     * overall weighing of its make and use is a person's); one lower than 1.9 m from floor to top is no storey (a roof or a
     * foundation drawn as one); under a pitched roof one whose floor lies less than 1.5 m under the facade's line z(S) is an attic, a
     * storey only when z(S) lies more than 0.7 m over its floor and it can be furnished ('habitable', a person's call); any other is a
     * storey. Without the ground (null) no basement is told.
     * @param {any} building buildingOf @param {number|null} zS the suggested facade's z(S) @param {number|null} ground the ground's mean level in the model's heights
     * @returns {Array<{name: string, floor: number, told: boolean, kind: 'storey'|'attic'|'basement'|'low', counts: 'yes'|'no'|'habitable'|'unknown', over: number|null}>}
     */
    function storeysOf(building, zS, ground) {
      const list = (building.storeys || []).filter((st) => st.gross > 0 && Number.isFinite(st.floor)).slice().sort((a, b) => a.floor - b.floor);
      const pitched = !!(building.pitch && building.pitch.max >= ATTIC_PITCH);
      return list.map((st, i) => {
        const at = { name: st.name, floor: st.floor, told: !!st.told };
        const next = list[i + 1];
        if (ground !== null && (st.floor + st.top) / 2 < ground) {
          const overGround = next ? r2(next.floor - ground) : null;
          return Object.assign(at, { kind: 'basement', counts: overGround === null ? 'unknown' : overGround > BASEMENT_STOREY ? 'yes' : 'no', over: overGround });
        }
        if (st.top - st.floor < LOW_STOREY) return Object.assign(at, { kind: 'low', counts: 'no', over: null });
        if (pitched && zS !== null && st.floor > zS - ATTIC_WALL) {
          const line = r2(zS - st.floor);
          return Object.assign(at, { kind: 'attic', counts: line > ATTIC_STOREY ? 'habitable' : 'no', over: line });
        }
        return Object.assign(at, { kind: 'storey', counts: 'yes', over: null });
      });
    }
    /** Whether BS 39 § can hold (rule 25): the plan gained legal force before 1987-07-01. @param {any[]} rows @param {any} facts */
    const bs39Applies = (rows, facts) => { const day = dayOf(facts && facts.datumLagakraft); return !!day && day < BS39_BEFORE && rows.some((r) => { const h = heightRuleOf(r); return !!(h && h.bound === 'max' && h.height !== null); }); };
    /**
     * Whether the check needs the workspace's property boundaries: a provision sets a distance to them, or BS 39 § can hold.
     * @param {any[]} rows @param {any} [facts] the plan's
     */
    const needsParcels = (rows, facts) => rows.some((r) => boundaryRuleOf(r)) || bs39Applies(rows, facts);
    /**
     * The finished ground the model draws (utredning rule 11): its terrain (IfcGeographicElement) as a function from a point in SWEREF
     * 99 TM to its absolute height, the highest of its faces there, null outside it. Null when the model gives no elevation or no
     * terrain. The placement's inverse is taken as affine (exact in SWEREF 99 TM, within millimetres in a zone).
     * @param {ArrayLike<number>} tris flat x, y, z in the model's own coordinates @param {{toTM: Function, z0: number|null}} place
     * @returns {((e: number, n: number) => number|null)|null}
     */
    function groundOfTerrain(tris, place) {
      if (!tris || tris.length < 9 || place.z0 === null || place.z0 === undefined) return null;
      const o = place.toTM(0, 0); const ex = place.toTM(1, 0); const ey = place.toTM(0, 1);
      const a = ex[0] - o[0]; const b = ey[0] - o[0]; const c = ex[1] - o[1]; const d = ey[1] - o[1]; const det = a * d - b * c;
      if (!(Math.abs(det) > 1e-12)) return null;
      const toModel = (e, n) => { const de = e - o[0]; const dn = n - o[1]; return [(d * de - b * dn) / det, (-c * de + a * dn) / det]; };
      const CELL = 2; const index = new Map();
      for (let t = 0; t + 8 < tris.length; t += 9) {
        const xs = [tris[t], tris[t + 3], tris[t + 6]]; const ys = [tris[t + 1], tris[t + 4], tris[t + 7]];
        if (!xs.concat(ys).every(Number.isFinite)) continue;
        for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++) for (let j = Math.floor(Math.min(...ys) / CELL); j <= Math.floor(Math.max(...ys) / CELL); j++) {
          const key = i + ',' + j; let list = index.get(key); if (!list) index.set(key, list = []); list.push(t);
        }
      }
      const z0 = /** @type {number} */ (place.z0);
      return (e, n) => {
        const [x, y] = toModel(e, n);
        let best = null;
        for (const t of index.get(Math.floor(x / CELL) + ',' + Math.floor(y / CELL)) || []) {
          const ax = tris[t]; const ay = tris[t + 1]; const bx = tris[t + 3]; const by = tris[t + 4]; const cx = tris[t + 6]; const cy = tris[t + 7];
          const dd = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
          if (!(Math.abs(dd) > 1e-12)) continue;
          const w0 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / dd; const w1 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / dd; const w2 = 1 - w0 - w1;
          if (w0 < -1e-9 || w1 < -1e-9 || w2 < -1e-9) continue;
          const z = w0 * tris[t + 2] + w1 * tris[t + 5] + w2 * tris[t + 8];
          if (best === null || z > best) best = z;
        }
        return best === null ? null : z0 + best;
      };
    }
    /** The value of Största byggnadsarea: {m2} or {percent}, or null. @param {any} row */
    function buildingAreaLimit(row) {
      const text = [row.formulering, row.kategori, row.underkategori].map(str).join(' ').toLowerCase();
      if (!/byggnadsarea/.test(text) || /minsta/.test(text)) return null;
      const unit = str(row.enhet).toLowerCase();
      const raw = str(row.varde).split(';')[0];
      const v = Number(raw.replace(',', '.'));
      if (raw && Number.isFinite(v) && v > 0) return /%|procent/.test(unit + ' ' + text) && !/m2|m²/.test(unit) ? { percent: v } : { m2: v };
      const pct = /(\d+(?:[.,]\d+)?)\s*(?:%|procent)/.exec(text);
      if (pct) return { percent: Number(pct[1].replace(',', '.')) };
      const m2 = /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|kvadratmeter)/.exec(text);
      return m2 ? { m2: Number(m2[1].replace(',', '.')) } : null;
    }

    /** A date's day (yyyy-mm-dd) or ''. @param {any} v */
    const dayOf = (v) => (/^\d{4}-\d{2}-\d{2}/.test(str(v)) ? str(v).slice(0, 10) : '');
    /**
     * Which rules a plan's heights are measured by (utredning rules 1 and 16): ÄPBF 9 § when the plan was begun before
     * 2011-05-02 (or gained legal force before it), else PBF 1 kap. 3 § (the measuring is the same); and whether BFS 2020:5 holds
     * (begun from 2022-01-01), where nockhöjd and totalhöjd are measured from the ground's mean level without the six-metre rule.
     * @param {any} facts the plan's facts (datumPaborjat, datumLagakraft) @returns {{regime: 'apbf'|'pbf'|null, bfs2020: boolean|null}}
     */
    function regimeOf(facts) {
      const started = dayOf(facts && facts.datumPaborjat); const inForce = dayOf(facts && facts.datumLagakraft);
      const old = (started && started < '2011-05-02') || (inForce && inForce < '2011-05-02');
      return {
        regime: old ? 'apbf' : started ? 'pbf' : null,
        bfs2020: started ? started >= '2022-01-01' : inForce && inForce < '2022-01-01' ? false : null,
      };
    }
    /**
     * The ground's mean level beside a building (PBF 1 kap. 3 §; utredning rules 11–12): the mean of the terrain along its outline,
     * weighted by length, with the mean at its corners (the four-corner method) beside it, and the lowest and highest point.
     * @param {number[][]} ring closed, SWEREF 99 TM @param {(e: number, n: number) => number|null} groundAt
     * @returns {{mean: number|null, corners: number|null, min: number|null, max: number|null, n: number, missing: number}}
     */
    function levelAlong(ring, groundAt) {
      let per = 0;
      for (let i = 0; i + 1 < ring.length; i++) per += Math.hypot(ring[i + 1][0] - ring[i][0], ring[i + 1][1] - ring[i][1]);
      const step = Math.max(LEVEL_STEP, per / LEVEL_MAX);
      let sum = 0; let weight = 0; let min = Infinity; let max = -Infinity; let n = 0; let missing = 0;
      for (let i = 0; i + 1 < ring.length; i++) {
        const a = ring[i]; const b = ring[i + 1]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const m = Math.max(1, Math.ceil(len / step));
        for (let t = 0; t < m; t++) {
          const f = (t + 0.5) / m; const g = groundAt(a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]));
          if (!Number.isFinite(g)) { missing++; continue; }
          sum += /** @type {number} */ (g) * len / m; weight += len / m; n++;
          if (g < min) min = g; if (g > max) max = g;
        }
      }
      const at = ring.slice(0, -1).map((p) => groundAt(p[0], p[1])).filter((g) => Number.isFinite(g));
      return { mean: weight ? r2(sum / weight) : null, corners: at.length ? r2(at.reduce((p, q) => p + q, 0) / at.length) : null, min: n ? r2(min) : null, max: n ? r2(max) : null, n, missing };
    }
    /**
     * How far under the ground a building lies wholly, metres, or null: against the ground's mean level along it when that is known, else
     * as buildingOf found it at the building's middle (G658). No height of such a building is tried.
     * @param {any} building buildingOf @param {number|null} level the mean level, in the height system @returns {number|null}
     */
    function buriedOf(building, level) {
      const by = level !== null && building.z0 !== null && building.z0 !== undefined ? r2(level - building.z0 - building.top) : null;
      return by !== null && by >= 0 ? by : building.buried === undefined ? null : building.buried;
    }
    /**
     * The findings of a building wholly under the ground: no height, storey or area over the ground is tried. One whose walls lie under it with the roof over (sunk) has its area
     * as on the ground, which is tried, but none of its heights (P-2319). @param {any[]} findings @param {number|null} depth null for the walls alone
     */
    function underground(findings, depth) {
      const sunk = depth === null;
      for (const f of findings) {
        const heights = f.check === 'height' || f.check === 'absolute' || f.check === 'complement' || f.check === 'storeys' || (f.check === 'gross' && f.above);
        const areas = !sunk && f.status === 'fail' && (f.check === 'area' || (f.check === 'prick' && !undergroundCounts(f.rows[0])));
        if (!heights && !areas) continue;
        f.status = 'unknown'; f.buried = true; f.within = 0; f.assume = [sunk ? 'sunk' : 'buried'];
        if (f.check === 'height' || f.check === 'absolute' || f.check === 'complement') { f.value = null; f.storeys = []; }
        if (f.list) f.list = [];
        if (f.conditions) f.conditions = f.conditions.map((c) => (c.key === 'ridge' ? Object.assign({}, c, { status: 'unknown', value: null }) : !sunk && c.status === 'fail' ? Object.assign({}, c, { status: 'unknown' }) : c));
        // Its area is measured as on the ground, so one too large still settles it.
        if (sunk && f.conditions && f.conditions.some((c) => c.status === 'fail')) f.status = 'fail';
      }
      findings.unshift(sunk ? { check: 'sunk', status: 'unknown', rows: [], text: '' } : { check: 'buried', status: 'unknown', rows: [], value: depth, text: '' });
    }
    /**
     * The levels a height is measured from, and the facades it is measured against (PLAN 30 a): the ground's mean level beside the
     * building, how near the building stands to allmän plats and that place's mean level opposite it (the six-metre rule, PBF
     * 1 kap. 3 §: the level along the boundary where lines square to the facade reach it), each facade's distance to allmän plats,
     * and the facade suggested as the one the height is measured against: a long side facing allmän plats, else the nearer, else
     * the higher (utredning rule 8); always for a person to judge.
     * @param {any} building buildingOf @param {any[]} allman the plan's allmän plats areas @param {any} o check's options
     */
    function levelsOf(building, allman, o) {
      const inAllman = (x, y) => allman.some((a) => inArea(a, x, y));
      // Where a line out from a point meets allmän plats, within PROBE: its distance, and the point just inside it.
      const meet = (p, out) => {
        for (let d = 0.5; d <= PROBE; d += 0.5) {
          if (!inAllman(p[0] + out[0] * d, p[1] + out[1] * d)) continue;
          let lo = d - 0.5; let hi = d;
          for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2; if (inAllman(p[0] + out[0] * mid, p[1] + out[1] * mid)) hi = mid; else lo = mid; }
          return { d: hi, at: [p[0] + out[0] * (hi + 0.05), p[1] + out[1] * (hi + 0.05)] };
        }
        return null;
      };
      const along = (f, t) => [f.from[0] + t * (f.to[0] - f.from[0]), f.from[1] + t * (f.to[1] - f.from[1])];
      const facades = (building.facades || []).map((f) => {
        const hits = [0.25, 0.5, 0.75].map((t) => meet(along(f, t), f.out)).filter(Boolean);
        return Object.assign({}, f, { street: hits.length ? r2(Math.min(...hits.map((x) => x.d))) : null });
      });
      // The long sides, or all four when they are about as long (within 10 %): the one facing allmän plats, else the highest.
      const suggest = (list) => {
        const longest = Math.max(0, ...list.map((f) => f.length));
        const square = list.every((f) => f.length >= 0.9 * longest);
        const candidates = list.filter((f) => square || f.length >= 0.9 * longest);
        const facing = candidates.filter((f) => f.street !== null).sort((p, q) => p.street - q.street || q.length - p.length);
        const best = facing.length ? facing[0] : candidates.slice().sort((p, q) => q.z - p.z || q.length - p.length)[0] || null;
        return { pick: best, why: !best ? null : facing.length ? 'street' : 'high' };
      };
      const { pick, why } = suggest(facades);
      // The ground's mean level beside the building, on its body's outline (else the building area's).
      const ring = building.outline && building.outline.length >= 4 ? building.outline : building.ring || [];
      const terrain = !!(o.groundAt && ring.length >= 4 && building.z0 !== null && building.z0 !== undefined);
      const level = terrain ? levelAlong(ring, /** @type {any} */ (o.groundAt)) : null;
      const from = level && level.mean !== null ? 'terrain' : 'model';
      // How near allmän plats the building's outer edge is, and that place's level opposite the nearest facades.
      let near = null;
      for (const a of allman) for (const rings of a.polys) { const d = edgeDistance(building.ring || [], rings[0]); if (d !== null && (near === null || d < near)) near = d; }
      if (near !== null) near = r2(near);
      let street = null;
      if (from === 'terrain' && near !== null && near < SIX) {
        const least = Math.min(...facades.filter((f) => f.street !== null).map((f) => f.street));
        const sum = [0, 0];
        for (const f of facades.filter((x) => x.street !== null && x.street <= least + 1)) {
          const len = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]); const m = Math.max(2, Math.min(100, Math.ceil(len / LEVEL_STEP)));
          for (let t = 0; t < m; t++) {
            const hit = meet(along(f, (t + 0.5) / m), f.out);
            const g = hit ? /** @type {any} */ (o.groundAt)(hit.at[0], hit.at[1]) : null;
            if (Number.isFinite(g)) { sum[0] += g; sum[1]++; }
          }
        }
        if (sum[1]) street = r2(sum[0] / sum[1]);
      }
      const spread = level && level.mean !== null && level.corners !== null ? r2(Math.abs(level.mean - level.corners)) : null;
      // Each body of a compound building (rule 10): its outer facades, the one suggested and the ground's mean level along them.
      const bodies = (building.bodies || []).map((b) => {
        const outer = b.facades.filter((f) => !f.inner).map((f) => {
          const hits = [0.25, 0.5, 0.75].map((t) => meet(along(f, t), f.out)).filter(Boolean);
          return Object.assign({}, f, { street: hits.length ? r2(Math.min(...hits.map((x) => x.d))) : null });
        });
        const best = suggest(outer);
        let sum = 0; let weight = 0;
        if (terrain) for (const f of outer) { const m = levelAlong([f.from, f.to], /** @type {any} */ (o.groundAt)); if (m.mean !== null) { sum += m.mean * f.length; weight += f.length; } }
        return { area: b.area, storeys: b.storeys || [], facades: outer, facade: best.pick ? outer.indexOf(best.pick) : -1, why: best.why, level: weight ? r2(sum / weight) : null };
      });
      return Object.assign({ from, level, spread, near, street, facades, facade: pick ? facades.indexOf(pick) : -1, why, compound: !!building.compound, bodies }, regimeOf(o.plan));
    }

    /**
     * The building checked against the plan's rows.
     * @param {any} building buildingOf @param {any[]} rows the plan's rows @param {{entryOf?: (row: any) => any, groundAt?: ((e: number, n: number) => number|null)|null, parcels?: {rings: number[][][], accuracy: number|null, sources: string[]}|null, regulation?: boolean, plan?: any, finished?: boolean, complement?: boolean, outside?: boolean}} [o]
     *   `parcels` the property boundaries near the building in SWEREF 99 TM, with the largest accuracy their sources give (null
     *   when one does not give it)
     *   `groundAt` the terrain's absolute height at a point in SWEREF 99 TM (the plan's 3D view read it), else null
     *   `regulation` the plan is area regulations: the building outside their areas is no finding, since they regulate only where
     *   they lie, and a use is the main feature of the use that the board weighs (unknown), never kvartersmark to pass or fail
     *   `plan` the plan's facts, whose dates say which rules its heights are measured by (regimeOf)
     *   `finished` the ground is the model's own finished ground (groundOfTerrain, rule 11), not the existing terrain
     *   `complement` the building is tried as a complementary building without a permit too (rule 17), in a detailed plan, or with
     *   `regulation` or `outside` (no plan: the rows empty, no placement told) outside one
     * @returns {{findings: any[], samples: number, ground: {from: 'terrain'|'model', height: number|null}}}
     */
    function check(building, rows, o = {}) {
      const entryOf = o.entryOf || (() => null);
      // The uses on one geometry are one use area (a combination such as BD): counted once, with all its uses.
      const together = new Map();
      for (const g of pg.groupAreas(rows.filter((r) => r.objekttyp === 'anvandning'))) together.set(g.rows[0], g.rows);
      const areas = rows.filter((r) => (r.objekttyp === 'anvandning' && together.has(r)) || r.objekttyp === 'egenskap' || r.objekttyp === 'planomrade').map(areaOf).filter(Boolean)
        .map((a) => Object.assign(a, { rows: together.get(a.row) || [a.row] }));
      const uses = areas.filter((a) => a.row.objekttyp === 'anvandning');
      const props = areas.filter((a) => a.row.objekttyp === 'egenskap');
      // The plan's boundary, when it is in the rows: what lies inside it is in the plan, also where no use is drawn (G467).
      const bounds = areas.filter((a) => a.row.objekttyp === 'planomrade');
      const pts = building.samples || samplesIn(building.ring, SAMPLES);
      const n = pts.length || 1;
      const hits = new Map();
      // Per area, the cells each storey and kind has about its samples (F170 c).
      const coverOf = building.samples && building.coverOf ? building.coverOf : null;
      const by = new Map();
      const tally = (key, i) => {
        if (!coverOf) return;
        if (!by.has(key)) by.set(key, { storeys: new Map(), kinds: new Map() });
        const b = by.get(key); const c = coverOf(i);
        for (const [s, m] of c.storeys) b.storeys.set(s, (b.storeys.get(s) || 0) + m);
        for (const [k, m] of c.kinds) b.kinds.set(k, (b.kinds.get(k) || 0) + m);
      };
      const count = (a, i) => { hits.set(a, (hits.get(a) || 0) + 1); tally(a, i); };
      let outside = 0; let nouse = 0;
      pts.forEach(([x, y], i) => {
        let any = false;
        for (const a of uses) if (inArea(a, x, y)) { count(a, i); any = true; }
        for (const a of props) if (inArea(a, x, y)) count(a, i);
        if (!any && bounds.some((a) => inArea(a, x, y))) nouse++;
        else if (!any) { outside++; tally('outside', i); }
      });
      /** The storeys and kinds in an area, with their m², largest first. */
      const byOf = (key) => {
        const b = by.get(key);
        if (!b) return null;
        const list = (m) => Array.from(m.entries()).map(([name, c]) => ({ name, m2: r2(c * building.cell * building.cell) })).sort((p, q) => q.m2 - p.m2 || p.name.localeCompare(q.name));
        return { storeys: list(b.storeys), kinds: list(b.kinds) };
      };
      const share = (a) => (hits.get(a) || 0) / n;
      const touched = (list) => list.filter((a) => share(a) >= TOUCH);
      const findings = [];
      const text = (r) => [pg.subscript(r.beteckning), str(r.formulering)].filter(Boolean).join(' ');
      // ---- placement
      if (!o.regulation && !o.outside && outside / n >= TOUCH) findings.push({ check: 'outside', status: 'fail', rows: [], share: r2(outside / n), bounded: bounds.length > 0, text: '', by: byOf('outside') });
      // `empty`: the plan has a boundary and no provisions at all (a map of plans).
      if (!o.regulation && !o.outside && nouse / n >= TOUCH) findings.push({ check: 'nouse', status: 'unknown', rows: [], share: r2(nouse / n), empty: !uses.length && !props.length, text: '', by: null });
      for (const a of touched(uses)) {
        // A combination with kvartersmark in it may be built on (the distribution is the property provisions' to say).
        const form = a.rows.some((r) => pg.formOf(r) === 'kvarter') ? 'kvarter' : pg.formOf(a.row);
        if (o.regulation) { findings.push({ check: 'use', status: 'unknown', form, regulation: true, rows: a.rows, share: r2(share(a)), text: a.rows.map(text).join(', '), by: null }); continue; }
        findings.push({ check: 'use', status: form === 'kvarter' ? 'ok' : 'fail', form, rows: a.rows, share: r2(share(a)), text: a.rows.map(text).join(', '), by: form === 'kvarter' ? null : byOf(a) });
      }
      // Prickmark: the building area on it (a balcony over 3 m is none, MÖD P 6928-17), and what lies under the ground only when
      // the provision says so.
      const under = building.under || [];
      for (const a of props) {
        if (pg.patternOf(a.row, entryOf(a.row)) !== 'prick') continue;
        const below = under.length && undergroundCounts(a.row) ? r2((under.filter(([x, y]) => inArea(a, x, y)).length / under.length) * building.excluded.under) : 0;
        if (share(a) >= TOUCH || (below > 0 && below >= TOUCH * Math.max(building.area, 1))) findings.push({ check: 'prick', status: 'fail', rows: [a.row], share: r2(share(a)), under: below, text: text(a.row), by: byOf(a) });
      }
      // ---- height: from the ground's mean level beside the building (the terrain), or from allmän plats's level when the building
      // stands within six metres of it, else from the model's own lowest point; byggnadshöjd against the suggested facade.
      const allman = uses.filter((a) => a.rows.every((r) => pg.formOf(r) === 'allman'));
      const lv = levelsOf(building, allman, o);
      const from = lv.from;
      const groundAbs = from === 'terrain' ? /** @type {any} */ (lv.level).mean : null;
      // Within six metres of allmän plats: for byggnadshöjd always, for nockhöjd and totalhöjd only in a plan older than BFS 2020:5.
      const sixMetre = lv.near !== null && lv.near < SIX;
      const refOf = (measure) => {
        const applies = sixMetre && (measure === 'byggnad' || lv.bfs2020 === false);
        const street = applies && lv.street !== null;
        return { from: from === 'model' ? 'model' : street ? 'street' : 'mean', level: from === 'model' ? null : street ? lv.street : groundAbs, mean: groundAbs, corners: lv.level ? lv.level.corners : null,
          street: lv.street, near: lv.near, sixMetre, applies, bfs2020: lv.bfs2020 };
      };
      // A height in metres over the reference: absolute when the model gives its elevation and the terrain is read.
      const over = (zModel, ref) => (ref.level !== null && building.z0 !== null && building.z0 !== undefined ? r2(building.z0 + zModel - ref.level) : r2(zModel - building.base));
      // The uncertainty a height over its limit may lie within: how much the mean level and the corners' level differ (rule 22).
      const within = lv.spread !== null && lv.spread > SLACK ? lv.spread : 0;
      const assumeOf = (measure, ref) => [
        'regime.' + (lv.regime || 'unknown'),
        from === 'terrain' ? (o.finished ? 'finished' : 'existing') : null,
        lv.spread !== null && lv.spread > LEVEL_SPREAD ? 'spread' : null,
        measure === 'byggnad' && lv.compound ? 'compound' : null,
        measure === 'byggnad' ? 'fittings' : null,
        measure === 'byggnad' && lv.facade >= 0 && lv.facades[lv.facade].rises && lv.facades[lv.facade].rises.length ? 'rises' : null,
        measure !== 'byggnad' && ref.applies && from === 'terrain' ? 'six.old' : null,
        measure !== 'byggnad' && sixMetre && lv.bfs2020 === null && from === 'terrain' ? 'six.unknown' : null,
        'own',
      ].filter(Boolean);
      // The building height without the dormers and frontispieces that raise it, and with each of them, with their measures (rule 9).
      const risesOf_ = (front, ref) => (front.rises && front.rises.length ? {
        without: over(front.base, ref), pitch: building.pitch ? building.pitch.max : null,
        rises: front.rises.map((x) => ({ width: x.width, share: x.share, setback: x.setback, ridge: x.ridge, glass: x.glass, value: over(x.z, ref) })),
      } : {});
      // Per body of a compound building (rule 10): its suggested facade and its height over its own mean level, or allmän plats's.
      const bodiesOf_ = (ref) => (lv.bodies.length ? { bodies: lv.bodies.map((b) => {
        const fa = b.facade >= 0 ? b.facades[b.facade] : null;
        const own = ref.from === 'mean' && b.level !== null ? Object.assign({}, ref, { level: b.level }) : ref;
        return { area: b.area, bearing: fa ? fa.bearing : null, length: fa ? fa.length : null, why: b.why, level: own.level, value: fa ? over(fa.z, own) : null };
      }) } : {});
      for (const a of touched(uses.concat(props))) {
        const rule = heightRuleOf(a.row);
        if (!rule) continue;
        const ref = refOf(rule.measure);
        const front = rule.measure === 'byggnad' && lv.facade >= 0 ? lv.facades[lv.facade] : null;
        const top = front ? front.z : building.top;
        const overGround = over(top, ref);
        // The storeys in the area whose top is over the limit, by how far each storey's top lies below the building's.
        const inIt = new Set(((byOf(a) || { storeys: [] }).storeys).map((s) => s.name));
        const overBy = (limit, valueOf) => (building.storeys || []).filter((s) => inIt.has(s.name)).map((s) => ({ name: s.name, value: valueOf(s) })).filter((s) => s.value !== null && s.value > limit + SLACK);
        // The ridge is the roof's top; without a roof the building's top stands for it (said).
        const ridge = rule.measure === 'nock' && building.roofTop !== null && building.roofTop !== undefined;
        const measured = ridge ? 'roof' : 'top';
        const drop = ridge ? building.top - building.roofTop : 0;
        // A height of no named kind (and byggnadshöjd without facades) is at most the highest point: over a highest limit it is
        // unknown, and under a least one it fails; it is never told as met when only the top is known. Past its limit by less than
        // the uncertainty a height is unknown too (rule 22).
        const upper = rule.measure === 'other' || (rule.measure === 'byggnad' && !front);
        const verdict = (value, limit, near) => {
          if (value === null) return 'unknown';
          const high = value > limit + SLACK; const low = value < limit - SLACK;
          const close = (high && value <= limit + SLACK + near) || (low && value >= limit - SLACK - near);
          if (rule.bound === 'max') return high ? (upper || close ? 'unknown' : 'fail') : 'ok';
          if (rule.bound === 'min') return low ? (close ? 'unknown' : 'fail') : upper ? 'unknown' : 'ok';
          return high || low ? ((upper && high) || close ? 'unknown' : 'fail') : upper ? 'unknown' : 'ok';
        };
        const base = { rows: [a.row], measure: rule.measure, bound: rule.bound, measured: rule.measure === 'nock' ? measured : rule.measure === 'byggnad' && front ? 'facade' : 'top', text: text(a.row) };
        if (rule.height !== null) {
          const value = r2(overGround - drop);
          const status = value < 0 ? 'unknown' : verdict(value, rule.height, within); // under the ground: no height to pass with (G658)
          const extra = { reference: ref, within: status === 'unknown' && !upper ? within : 0, assume: assumeOf(rule.measure, ref) };
          if (front) Object.assign(extra, { facade: lv.facade, why: lv.why, facades: lv.facades.map((f) => ({ bearing: f.bearing, length: f.length, street: f.street, value: over(f.z, ref) })) }, risesOf_(front, ref), bodiesOf_(ref));
          findings.push(Object.assign({ check: 'height', status, value, limit: rule.height, ground: from, storeys: status === 'fail' && rule.bound !== 'min' && !front ? overBy(rule.height, (s) => r2(overGround - (building.top - s.top))) : [] }, base, extra));
        }
        if (rule.absolute !== null) {
          const top = ridge ? building.roofTopAbs : building.topAbs;
          const value = top === null || top === undefined ? null : top;
          const status = verdict(value, rule.absolute, 0);
          findings.push(Object.assign({ check: 'absolute', status, value, limit: rule.absolute, storeys: status === 'fail' && rule.bound !== 'min' ? overBy(rule.absolute, (s) => s.topAbs) : [] }, base));
        }
      }
      // ---- the number of storeys (rules 18–21, 23): per body when the building is split, the storeys that count and those that count
      // when the attic can be furnished; without the terrain a basement cannot be told, so the lowest storey may not count.
      const groundModel = from === 'terrain' && groundAbs !== null && building.z0 !== null && building.z0 !== undefined ? groundAbs - building.z0 : null;
      const counted = storeysOf(building, lv.facade >= 0 ? lv.facades[lv.facade].z : null, groundModel);
      for (const a of touched(uses.concat(props))) {
        const rule = storeyRuleOf(a.row);
        if (!rule) continue;
        const groups = lv.bodies.length ? lv.bodies.map((b) => b.storeys) : [null];
        const per = groups.map((names) => {
          const list = counted.filter((x) => !names || names.includes(x.name));
          const yes = list.filter((x) => x.counts === 'yes').length;
          return { yes, most: yes + (rule.attic ? 0 : list.filter((x) => x.counts === 'habitable').length) };
        });
        const value = Math.max(0, ...per.map((x) => x.yes)); const most = Math.max(0, ...per.map((x) => x.most));
        const lo = groundModel === null && counted.length > 1 ? value - 1 : value;
        const status = rule.bound === 'max' ? (most <= rule.count ? 'ok' : lo > rule.count ? 'fail' : 'unknown')
          : rule.bound === 'min' ? (lo >= rule.count ? 'ok' : most < rule.count ? 'fail' : 'unknown')
          : lo === rule.count && most === rule.count ? 'ok' : most < rule.count || lo > rule.count ? 'fail' : 'unknown';
        const assume = [
          counted.some((x) => x.counts === 'habitable') ? (rule.attic ? 'storeys.attic.allowed' : 'storeys.attic') : null,
          counted.some((x) => x.kind === 'basement') ? 'storeys.basement' : null,
          groundModel === null ? 'storeys.ground' : null,
          counted.some((x) => !x.told) ? 'storeys.floor' : null,
          per.length > 1 ? 'storeys.body' : null,
          status === 'fail' && rule.bound !== 'min' ? 'storeys.minor' : null,
        ].filter(Boolean);
        findings.push({ check: 'storeys', status, rows: [a.row], bound: rule.bound, value, most, limit: rule.count, list: counted, bodies: per.length > 1 ? per : null, assume, text: text(a.row) });
      }
      // ---- the roof's pitch.
      for (const a of touched(uses.concat(props))) {
        const rule = pitchRuleOf(a.row);
        if (!rule) continue;
        const p = building.pitch;
        const value = p ? (rule.bound === 'max' ? p.max : p.min) : null;
        const status = value === null ? 'unknown' : rule.bound === 'max' ? (value <= rule.degrees + PITCH_SLACK ? 'ok' : 'fail') : (value >= rule.degrees - PITCH_SLACK ? 'ok' : 'fail');
        findings.push({ check: 'pitch', status, rows: [a.row], bound: rule.bound, value, limit: rule.degrees, text: text(a.row) });
      }
      // ---- the least distance to the property boundary, within the source's accuracy unknown.
      for (const a of touched(props)) {
        const rule = boundaryRuleOf(a.row);
        if (!rule) continue;
        const parcels = o.parcels && o.parcels.rings.length ? o.parcels : null;
        let value = null;
        if (parcels && building.ring.length >= 4) {
          for (const ring of parcels.rings) { const d = edgeDistance(building.ring, ring); if (d !== null && (value === null || d < value)) value = d; }
          if (value !== null) value = r2(value);
        }
        const acc = parcels && parcels.accuracy !== null && parcels.accuracy !== undefined ? parcels.accuracy : 0;
        const status = value === null ? 'unknown' : value + acc < rule.least - SLACK ? 'fail' : value - acc >= rule.least - SLACK ? 'ok' : 'unknown';
        findings.push({ check: 'boundary', status, rows: [a.row], value, limit: rule.least, accuracy: parcels ? parcels.accuracy : null, sources: parcels ? parcels.sources : [], text: text(a.row) });
      }
      // ---- BS 39 § (rule 25): in a plan in force before 1987-07-01 that sets no distance to the boundary, at least max(4.5 m, half the
      // plan's highest height) to the neighbours' boundaries, those along allmän plats left out; between buildings on the plot unknown.
      if (bs39Applies(rows, o.plan) && !touched(props).some((a) => boundaryRuleOf(a.row))) {
        const highest = touched(uses.concat(props)).map((a) => heightRuleOf(a.row)).filter((x) => x && x.bound === 'max' && x.height !== null).map((x) => /** @type {number} */ (x.height));
        if (highest.length) {
          const most = Math.max(...highest);
          const limit = r2(Math.max(BS39, most / 2));
          const parcels = o.parcels && o.parcels.rings.length ? o.parcels : null;
          const inAllman = (x, y) => allman.some((a) => inArea(a, x, y));
          let value = null;
          if (parcels && building.ring.length >= 4) {
            for (const ring of parcels.rings) for (let i = 0; i + 1 < ring.length; i++) {
              const p = ring[i]; const q = ring[i + 1]; const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
              if (!(len > 0)) continue;
              const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; const nrm = [(q[1] - p[1]) / len, -(q[0] - p[0]) / len];
              if (inAllman(m[0] + nrm[0], m[1] + nrm[1]) || inAllman(m[0] - nrm[0], m[1] - nrm[1])) continue;
              const d = edgeDistance(building.ring, [p, q]);
              if (d !== null && (value === null || d < value)) value = d;
            }
            if (value !== null) value = r2(value);
          }
          const acc = parcels && parcels.accuracy !== null && parcels.accuracy !== undefined ? parcels.accuracy : 0;
          const status = value === null ? 'unknown' : value + acc < limit - SLACK ? 'fail' : value - acc >= limit - SLACK ? 'ok' : 'unknown';
          findings.push({ check: 'bs39', status, rows: [], value, limit, height: most, accuracy: parcels ? parcels.accuracy : null, sources: parcels ? parcels.sources : [], assume: ['bs39.street', 'bs39.between'], text: '' });
        }
      }
      // ---- the gross area, its share of the building in the area.
      for (const a of touched(props)) {
        const rule = grossRuleOf(a.row);
        if (!rule) continue;
        const g = building.gross;
        const value = g ? r2(share(a) * (rule.above ? g.above : g.all)) : null;
        const limit = rule.m2 !== undefined ? rule.m2 : r2((rule.percent / 100) * a.area);
        const status = value === null ? 'unknown' : rule.bound === 'max' ? (value <= limit + 0.5 ? 'ok' : 'fail') : (value >= limit - 0.5 ? 'ok' : 'fail');
        findings.push({ check: 'gross', status, rows: [a.row], bound: rule.bound, above: rule.above, value, limit, percent: rule.percent === undefined ? null : rule.percent, text: text(a.row) });
      }
      // ---- building area in an area with Största byggnadsarea.
      for (const a of touched(props)) {
        const lim = buildingAreaLimit(a.row);
        if (!lim) continue;
        const built = r2(share(a) * building.area);
        const limit = lim.m2 !== undefined ? lim.m2 : r2((lim.percent / 100) * a.area);
        findings.push({ check: 'area', status: built <= limit + 0.5 ? 'ok' : 'fail', rows: [a.row], value: built, limit, percent: lim.percent === undefined ? null : lim.percent, text: text(a.row), by: byOf(a) });
      }
      // ---- a complementary building without a permit (rule 17, PBL 9 kap. 4–5 §§): its building area and its ridge over the ground's
      // mean level with the six-metre rule, with no tolerance; what the model cannot tell (the main building, the plot, the others on
      // it) is unknown, never met.
      if (o.complement) {
        const lim = o.regulation || o.outside ? COMPLEMENT.outside : COMPLEMENT.plan;
        const ref = refOf('byggnad');
        const roofed = building.roofTop !== null && building.roofTop !== undefined;
        const ridge = over(roofed ? building.roofTop : building.top, ref);
        const ridgeStatus = ridge < 0 ? 'unknown' : ridge > lim.ridge + 0.005 ? (within && ridge <= lim.ridge + within ? 'unknown' : 'fail') : 'ok';
        const conditions = [
          { key: 'area', status: building.area <= lim.area + 0.005 ? 'ok' : 'fail', value: building.area, limit: lim.area },
          { key: 'ridge', status: ridgeStatus, value: ridge, limit: lim.ridge },
          { key: 'main', status: 'unknown', value: null, limit: null },
          { key: 'plot', status: 'unknown', value: null, limit: null },
          { key: 'total', status: building.area > lim.total + 0.005 ? 'fail' : 'unknown', value: building.area, limit: lim.total },
        ];
        const status = conditions.some((c) => c.status === 'fail') ? 'fail' : 'unknown';
        findings.push({ check: 'complement', status, rows: [], value: ridge, limit: lim.ridge, area: building.area, inPlan: lim === COMPLEMENT.plan, measured: roofed ? 'roof' : 'top',
          conditions, reference: ref, within: ridgeStatus === 'unknown' ? within : 0, assume: assumeOf('byggnad', ref).filter((x) => x !== 'fittings' && x !== 'rises' && x !== 'compound'), text: '' });
      }
      const buried = buriedOf(building, groundAbs);
      if (buried !== null) underground(findings, buried); else if (building.sunk) underground(findings, null);
      return { findings, samples: pts.length, ground: { from, height: groundAbs }, levels: lv, storeys: buried !== null || building.sunk ? [] : counted };
    }

    /**
     * Whether a plan is area regulations (områdesbestämmelser) by its type, category or name: they bind in what they regulate where no
     * detailed plan does (PBL 4 kap. 41–42 §§), and give the main features of the use, not kvartersmark. @param {any} facts the plan's
     */
    const isRegulation = (facts) => /omr[aå]desbest/i.test(`${str(facts && facts.typ)} ${str(facts && facts.kategori)} ${str(facts && facts.namn)}`);

    return { SAMPLES, CANTILEVER, EAVE, HIGH_TOP, HIGH_REACH, LOW_PART, BODY, SIX, isRegulation, regimeOf, levelAlong, buriedOf, levelsOf, placementOf, placeOf, hull, roofIdsOf, ceilingIdsOf, risesOf, builtOf, RISING, externalSpacesOf, storeyRuleOf, storeysOf, bs39Applies, needsParcels, groundOfTerrain, COMPLEMENT, BS39, buildingOf, areaOf, samplesIn, buildingAreaLimit, undergroundCounts, heightRuleOf, pitchRuleOf, grossRuleOf, grossOf, boundaryRuleOf, edgeDistance, inArea, check };
  });
})();
