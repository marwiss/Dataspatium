// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Geometry helpers shared by importers, exporters and the map charts: parse a geometry cell (GeoJSON
 * text or object, WKT such as POLYGON((...)) with optional Z/M and SRID prefix), tell projected
 * coordinates from longitude/latitude, and convert between SWEREF 99 TM (EPSG:3006, the projection
 * of Swedish geodata) and WGS 84 with Lantmäteriet's Gauss-Krüger formulas.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/geo', [], () => {
    /** Nested parentheses of a WKT body into nested arrays of [x, y]. */
    function parseNested(str) {
      let i = 0;
      const skipWs = () => { while (i < str.length && /\s/.test(str[i])) i++; };
      function list() {
        if (str[i] !== '(') throw new Error(D.t('geo.err.wkt.paren'));
        i++;
        const items = [];
        for (;;) {
          skipWs();
          if (str[i] === '(') items.push(list());
          else {
            const start = i;
            while (i < str.length && str[i] !== ',' && str[i] !== ')') i++;
            const nums = str.slice(start, i).trim().split(/\s+/).map(Number);
            if (nums.length < 2 || nums.slice(0, 2).some((n) => !Number.isFinite(n))) throw new Error(D.t('geo.err.wkt.coord'));
            items.push([nums[0], nums[1]]);
          }
          skipWs();
          if (str[i] === ',') { i++; continue; }
          if (str[i] === ')') { i++; return items; }
          throw new Error(D.t('geo.err.wkt.char'));
        }
      }
      skipWs();
      return list();
    }
    const isPoint = (v) => Array.isArray(v) && typeof v[0] === 'number';

    /** WKT text -> GeoJSON geometry, or null when the text is not WKT. */
    function wktToGeoJson(text) {
      const s = String(text || '').trim().replace(/^SRID=\d+\s*;\s*/i, '');
      const m = /^(POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON)\s*(ZM|Z|M)?\s*(EMPTY|\(.*\))\s*$/is.exec(s);
      if (!m) return null;
      const type = m[1].toUpperCase();
      if (m[3].toUpperCase() === 'EMPTY') return null;
      let items;
      try { items = parseNested(m[3]); } catch (_err) { return null; }
      switch (type) {
        case 'POINT': return isPoint(items[0]) ? { type: 'Point', coordinates: items[0] } : null;
        case 'LINESTRING': return { type: 'LineString', coordinates: items };
        case 'POLYGON': return { type: 'Polygon', coordinates: items };
        case 'MULTIPOINT': return { type: 'MultiPoint', coordinates: items.map((it) => (isPoint(it) ? it : it[0])) };
        case 'MULTILINESTRING': return { type: 'MultiLineString', coordinates: items };
        case 'MULTIPOLYGON': return { type: 'MultiPolygon', coordinates: items };
        default: return null;
      }
    }

    /** A geometry cell (object, GeoJSON text, Feature text or WKT) -> GeoJSON geometry or null. */
    function parseGeometry(value) {
      if (value === null || value === undefined) return null;
      if (typeof value === 'object') return value.type === 'Feature' ? value.geometry || null : value;
      const s = String(value).trim();
      if (!s) return null;
      if (s[0] === '{') {
        try { const g = JSON.parse(s); return g && g.type === 'Feature' ? g.geometry || null : g; } catch (_err) { return null; }
      }
      return wktToGeoJson(s);
    }

    /** Whether a position lies inside a ring (a ray to the east crosses its edges an odd number of times). @param {number[]} p @param {number[][]} ring */
    function inRing(p, ring) {
      let hit = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]; const b = ring[j];
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
      }
      return hit;
    }
    /** Whether a position lies inside rings taken together: in an odd number of them, so that a hole is outside. @param {number[]} p @param {number[][][]} rings */
    function inRings(p, rings) { let hit = false; for (const ring of rings) if (inRing(p, ring)) hit = !hit; return hit; }
    function firstCoordinate(c) { let v = c; while (Array.isArray(v) && Array.isArray(v[0])) v = v[0]; return Array.isArray(v) && typeof v[0] === 'number' ? v : null; }
    /** True when the first coordinate found cannot be longitude/latitude (projected metres such as SWEREF99 TM). */
    function isProjected(geometries) {
      for (const g of geometries || []) {
        const c = g && g.coordinates ? firstCoordinate(g.coordinates) : null;
        if (c) return Math.abs(c[0]) > 180 || Math.abs(c[1]) > 90;
      }
      return false;
    }

    /** Bounding box {minX, minY, maxX, maxY} over geometries (or anything with `coordinates`); null when empty. */
    function bounds(geometries) {
      let b = null;
      const visit = (c) => {
        if (!Array.isArray(c)) return;
        if (typeof c[0] === 'number' && typeof c[1] === 'number') {
          if (!b) b = { minX: c[0], minY: c[1], maxX: c[0], maxY: c[1] };
          else { b.minX = Math.min(b.minX, c[0]); b.minY = Math.min(b.minY, c[1]); b.maxX = Math.max(b.maxX, c[0]); b.maxY = Math.max(b.maxY, c[1]); }
        } else for (const x of c) visit(x);
      };
      for (const g of geometries || []) {
        if (!g) continue;
        if (g.type === 'GeometryCollection') (g.geometries || []).forEach((gg) => visit(gg && gg.coordinates));
        else visit(g.coordinates);
      }
      return b;
    }

    // GRS 80 and SWEREF 99 TM (EPSG:3006): Gauss-Krüger series as published by Lantmäteriet, millimetre accuracy.
    const A = 6378137;
    const F = 1 / 298.257222101;
    const FALSE_N = 0;
    const DEG = Math.PI / 180;
    /** The SWEREF 99 projections: TM and the twelve local zones (central meridian, scale, false easting), by EPSG code. */
    const SWEREF_ZONES = {
      3006: { lon0: 15, k0: 0.9996, falseE: 500000 },
      3007: { lon0: 12, k0: 1, falseE: 150000 }, 3008: { lon0: 13.5, k0: 1, falseE: 150000 }, 3009: { lon0: 15, k0: 1, falseE: 150000 },
      3010: { lon0: 16.5, k0: 1, falseE: 150000 }, 3011: { lon0: 18, k0: 1, falseE: 150000 }, 3012: { lon0: 14.25, k0: 1, falseE: 150000 },
      3013: { lon0: 15.75, k0: 1, falseE: 150000 }, 3014: { lon0: 17.25, k0: 1, falseE: 150000 }, 3015: { lon0: 18.75, k0: 1, falseE: 150000 },
      3016: { lon0: 20.25, k0: 1, falseE: 150000 }, 3017: { lon0: 21.75, k0: 1, falseE: 150000 }, 3018: { lon0: 23.25, k0: 1, falseE: 150000 },
    };
    /** EPSG code of a CRS given as a number, "EPSG:3007", "urn:ogc:def:crs:EPSG::3007" or "SWEREF99 13 30"; 3006 for anything else. */
    function swerefZone(crs) {
      if (crs === null || crs === undefined || crs === '') return 3006;
      const m = /(\d{4})\s*$/.exec(String(crs).trim());
      if (m && SWEREF_ZONES[Number(m[1])]) return Number(m[1]);
      const z = /sweref\s*99\s*(\d{2})\s*(\d{2})/i.exec(String(crs));
      if (z) { const lon0 = Number(z[1]) + Number(z[2]) / 60; const hit = Object.keys(SWEREF_ZONES).find((k) => Number(k) !== 3006 && SWEREF_ZONES[k].lon0 === lon0); if (hit) return Number(hit); }
      return 3006;
    }
    function tmConstants() {
      const e2 = F * (2 - F);
      const n = F / (2 - F);
      const aHat = (A / (1 + n)) * (1 + (n ** 2) / 4 + (n ** 4) / 64);
      return { e2, n, aHat };
    }

    /** SWEREF 99 easting/northing in metres -> [longitude, latitude] in degrees; `epsg` picks the zone (default TM). */
    function swerefToWgs84(x, y, epsg) {
      const zone = SWEREF_ZONES[epsg] || SWEREF_ZONES[3006];
      const { e2, n, aHat } = tmConstants();
      const xi = (y - (zone.falseN || FALSE_N)) / (zone.k0 * aHat);
      const eta = (x - zone.falseE) / (zone.k0 * aHat);
      const d1 = n / 2 - (2 * n ** 2) / 3 + (37 * n ** 3) / 96 - (n ** 4) / 360;
      const d2 = (n ** 2) / 48 + (n ** 3) / 15 - (437 * n ** 4) / 1440;
      const d3 = (17 * n ** 3) / 480 - (37 * n ** 4) / 840;
      const d4 = (4397 * n ** 4) / 161280;
      const xiP = xi - d1 * Math.sin(2 * xi) * Math.cosh(2 * eta) - d2 * Math.sin(4 * xi) * Math.cosh(4 * eta) - d3 * Math.sin(6 * xi) * Math.cosh(6 * eta) - d4 * Math.sin(8 * xi) * Math.cosh(8 * eta);
      const etaP = eta - d1 * Math.cos(2 * xi) * Math.sinh(2 * eta) - d2 * Math.cos(4 * xi) * Math.sinh(4 * eta) - d3 * Math.cos(6 * xi) * Math.sinh(6 * eta) - d4 * Math.cos(8 * xi) * Math.sinh(8 * eta);
      const phiStar = Math.asin(Math.sin(xiP) / Math.cosh(etaP));
      const dLon = Math.atan(Math.sinh(etaP) / Math.cos(xiP));
      const aS = e2 + e2 ** 2 + e2 ** 3 + e2 ** 4;
      const bS = -(7 * e2 ** 2 + 17 * e2 ** 3 + 30 * e2 ** 4) / 6;
      const cS = (224 * e2 ** 3 + 889 * e2 ** 4) / 120;
      const dS = -(4279 * e2 ** 4) / 1260;
      const s = Math.sin(phiStar);
      const phi = phiStar + s * Math.cos(phiStar) * (aS + bS * s ** 2 + cS * s ** 4 + dS * s ** 6);
      return [zone.lon0 + dLon / DEG, phi / DEG];
    }

    /**
     * [longitude, latitude] in degrees -> SWEREF 99 [easting, northing] in metres: TM, or the local zone `epsg` (3007–3018).
     * @param {number} lon @param {number} lat @param {number} [epsg]
     */
    function wgs84ToSweref(lon, lat, epsg) {
      return tmFromWgs84(lon, lat, (epsg && SWEREF_ZONES[epsg]) || SWEREF_ZONES[3006]);
    }
    /** [longitude, latitude] -> Transverse Mercator metres for a zone {lon0, k0, falseE, falseN} on GRS 80. */
    function tmFromWgs84(lon, lat, zone) {
      const { e2, n, aHat } = tmConstants();
      const phi = lat * DEG;
      const aC = e2;
      const bC = (5 * e2 ** 2 - e2 ** 3) / 6;
      const cC = (104 * e2 ** 3 - 45 * e2 ** 4) / 120;
      const dC = (1237 * e2 ** 4) / 1260;
      const s = Math.sin(phi);
      const phiStar = phi - s * Math.cos(phi) * (aC + bC * s ** 2 + cC * s ** 4 + dC * s ** 6);
      const dLon = (lon - zone.lon0) * DEG;
      const xiP = Math.atan(Math.tan(phiStar) / Math.cos(dLon));
      const etaP = Math.atanh(Math.cos(phiStar) * Math.sin(dLon));
      const b1 = n / 2 - (2 * n ** 2) / 3 + (5 * n ** 3) / 16 + (41 * n ** 4) / 180;
      const b2 = (13 * n ** 2) / 48 - (3 * n ** 3) / 5 + (557 * n ** 4) / 1440;
      const b3 = (61 * n ** 3) / 240 - (103 * n ** 4) / 140;
      const b4 = (49561 * n ** 4) / 161280;
      const north = zone.k0 * aHat * (xiP + b1 * Math.sin(2 * xiP) * Math.cosh(2 * etaP) + b2 * Math.sin(4 * xiP) * Math.cosh(4 * etaP) + b3 * Math.sin(6 * xiP) * Math.cosh(6 * etaP) + b4 * Math.sin(8 * xiP) * Math.cosh(8 * etaP)) + (zone.falseN || FALSE_N);
      const east = zone.k0 * aHat * (etaP + b1 * Math.cos(2 * xiP) * Math.sinh(2 * etaP) + b2 * Math.cos(4 * xiP) * Math.sinh(4 * etaP) + b3 * Math.cos(6 * xiP) * Math.sinh(6 * etaP) + b4 * Math.cos(8 * xiP) * Math.sinh(8 * etaP)) + zone.falseE;
      return [east, north];
    }

    /** New geometry with every position replaced by fn([x, y]) -> [x, y]. */
    function mapCoordinates(geometry, fn) {
      if (!geometry) return geometry;
      const walk = (c) => (Array.isArray(c) && typeof c[0] === 'number' ? fn(c) : (Array.isArray(c) ? c.map(walk) : c));
      if (geometry.type === 'GeometryCollection') return Object.assign({}, geometry, { geometries: (geometry.geometries || []).map((g) => mapCoordinates(g, fn)) });
      return Object.assign({}, geometry, { coordinates: walk(geometry.coordinates || []) });
    }

    /**
     * Other Nordic transverse Mercator projections on GRS 80 / ETRS89: UTM zones 29 (the Faroes) and 32–35 (Denmark, Norway, Finland;
     * EPSG:258xx and 326xx), the Norwegian NTM zones (5105–5130), ETRS-TM35FIN (3067) and the Finnish Gauss-Krüger zones GK19–GK31
     * (3873–3885; the city of Helsinki publishes in GK25, 3879). Same series as SWEREF (the ellipsoid is the same), other
     * parameters.
     */
    const TM_ZONES = {
      25829: { lon0: -9, k0: 0.9996, falseE: 500000 },
      // FOTM, ETRS89 / Faroe TM (EPSG register, conversion 5315: scale 0.999997, 200 000 m east and -6 000 000 m north).
      5316: { lon0: -7, k0: 0.999997, falseE: 200000, falseN: -6000000 },
      25832: { lon0: 9, k0: 0.9996, falseE: 500000 }, 25833: { lon0: 15, k0: 0.9996, falseE: 500000 }, 25834: { lon0: 21, k0: 0.9996, falseE: 500000 }, 25835: { lon0: 27, k0: 0.9996, falseE: 500000 },
      32632: { lon0: 9, k0: 0.9996, falseE: 500000 }, 32633: { lon0: 15, k0: 0.9996, falseE: 500000 }, 32634: { lon0: 21, k0: 0.9996, falseE: 500000 }, 32635: { lon0: 27, k0: 0.9996, falseE: 500000 },
      3067: { lon0: 27, k0: 0.9996, falseE: 500000 },
      // RT 90, its six zones from 7,5 gon V to 5 gon O, with Lantmäteriet's parameters for direct conversion on GRS 80 (some
      // decimetres from the real grid; tried against the seven-parameter transformation on Bessel's ellipsoid, tests/crs).
      3019: { lon0: 11 + 18.375 / 60, k0: 1.000006, falseE: 1500025.141, falseN: -667.282 }, 3020: { lon0: 13 + 33.376 / 60, k0: 1.0000058, falseE: 1500044.695, falseN: -667.13 },
      3021: { lon0: 15.806284529, k0: 1.00000561024, falseE: 1500064.274, falseN: -667.711 }, 3022: { lon0: 18 + 3.378 / 60, k0: 1.0000054, falseE: 1500083.521, falseN: -668.844 },
      3023: { lon0: 20 + 18.379 / 60, k0: 1.0000052, falseE: 1500102.765, falseN: -670.706 }, 3024: { lon0: 22 + 33.38 / 60, k0: 1.0000049, falseE: 1500121.846, falseN: -672.557 },
    };
    for (let z = 19; z <= 31; z++) TM_ZONES[3854 + z] = { lon0: z, k0: 1, falseE: z * 1000000 + 500000 };
    // The Norwegian NTM zones 5–30 (EPSG:5105–5130): a degree wide each, scale 1, northing 1 000 000 m at 58° north on the central meridian.
    const NTM_N = 1000000 - tmFromWgs84(0, 58, { lon0: 0, k0: 1, falseE: 0 })[1];
    for (let z = 5; z <= 30; z++) TM_ZONES[5100 + z] = { lon0: z + 0.5, k0: 1, falseE: 100000, falseN: NTM_N };
    /** The zones of RT 90 by code, as they are called: the meridian in gon west (V) or east (O) of Stockholm's. */
    const RT90 = { 3019: '7,5 gon V', 3020: '5 gon V', 3021: '2,5 gon V', 3022: '0 gon', 3023: '2,5 gon O', 3024: '5 gon O' };
    /** ISN93 / Lambert 1993 (EPSG:3057), the Icelandic national grid: Lambert conformal conic with two standard parallels. */
    const ISN93 = { lat0: 65, lon0: -19, lat1: 64.25, lat2: 65.75, falseE: 500000, falseN: 500000 };
    /**
     * Iceland's grids by code: the same cone with another origin's numbers for each of the national realisations, so that a coordinate
     * tells its own system. ISN2004 (EPSG register, conversion 5326; reglugerð nr. 685/2008 9. gr.) and ISN2016 (conversion 8087;
     * Landmælingar Íslands). The realisations differ by some decimetres on the ground, which a conversion to WGS 84 here does not tell.
     */
    const LCC_GRIDS = { 3057: ISN93, 5325: Object.assign({}, ISN93, { falseE: 1700000, falseN: 300000 }), 8088: Object.assign({}, ISN93, { falseE: 2700000, falseN: 300000 }) };
    const LCC_NAMES = { 3057: 'ISN93 / Lambert 1993', 5325: 'ISN2004 / Lambert 2004', 8088: 'ISN2016 / Lambert 2016' };
    /** EPSG code found in a CRS text ("EPSG:25832", "urn:ogc:def:crs:EPSG::3067", 3057), or null. */
    function epsgOf(crs) {
      if (crs === null || crs === undefined || crs === '') return null;
      if (typeof crs === 'number') return crs;
      const m = /(\d{4,5})\s*$/.exec(String(crs).trim());
      return m ? Number(m[1]) : null;
    }
    /**
     * The Nordic compound systems (a plan system with a height system, one EPSG code) and their plan system: SWEREF 99 with
     * RH 2000 (5845 TM, 5846–5857 the local zones in the order of 3007–3018), ETRS89 / UTM and NTM with NN2000 (5972–5975 and 5945–5970, Norway) and with
     * DVR90 (7416, 7417, Denmark), FOTM with FVR09 (5318, the Faroes) and Iceland's grids with ISH2004 (9951–9953). The heights need no conversion: they are already in the height system the code names.
     */
    const COMPOUND = { 5845: [3006, 5613], 5972: [25832, 5941], 5973: [25833, 5941], 5974: [25834, 5941], 5975: [25835, 5941], 7416: [25832, 5799], 7417: [25833, 5799],
      5318: [5316, 5317], 9951: [3057, 8089], 9952: [5325, 8089], 9953: [8088, 8089] };
    for (let i = 0; i < 12; i++) COMPOUND[5846 + i] = [3007 + i, 5613];
    // NTM with NN2000 (EPSG:5945–5970).
    for (let z = 5; z <= 30; z++) COMPOUND[5940 + z] = [5100 + z, 5941];
    /** The parts of OGC's compound URL (CityJSON 2.0: ".../def/crs-compound?1=<plan system>&2=<height system>"), or null. */
    function compoundParts(s) {
      if (!/crs-compound/i.test(s)) return null;
      const part = (k) => { const m = new RegExp('[?&]' + k + '=([^&]+)').exec(s); try { return m ? decodeURIComponent(m[1]) : ''; } catch (_e) { return m ? m[1] : ''; } };
      return { plan: part('1'), height: part('2') };
    }
    /** True when a CRS text names nothing: empty, or GeoPackage's undefined systems ("Undefined Cartesian SRS"). */
    const unnamed = (crs) => crs === null || crs === undefined || /^\s*(undefined\b.*)?$/i.test(String(crs));
    /**
     * EPSG code of a coordinate system given as a number, an EPSG text or URN ("EPSG:3007", "urn:ogc:def:crs:EPSG::3007",
     * "http://www.opengis.net/def/crs/EPSG/0/3007"), OGC's CRS84, or a name as GeoPackage files, .prj files and GIS programs
     * write it ("SWEREF99 TM", "SWEREF99_15_00", "RT90 2.5 gon V", "ETRS_1989_UTM_Zone_33N", "ETRS89 / TM35FIN(E,N)",
     * "ISN93 / Lambert 1993", "WGS 84"); null when it names nothing the app recognises. A compound system with heights (EPSG:5845,
     * OGC's crs-compound URL) gives its plan system's code: the coordinates are converted by it and the heights kept.
     * @param {any} crs
     * @returns {number|null}
     */
    function crsCode(crs) {
      const code = rawCode(crs);
      return code && COMPOUND[code] ? COMPOUND[code][0] : code;
    }
    /** The code as written, a compound system's own. @param {any} crs @returns {number|null} */
    function rawCode(crs) {
      if (unnamed(crs)) return null;
      if (typeof crs === 'number') return crs;
      const s = String(crs).trim();
      const parts = compoundParts(s);
      if (parts) return parts.plan ? crsCode(parts.plan) : null;
      const coded = /(?:^|epsg\D{0,4}|\/epsg\/\d+\/)(\d{4,5})\s*$/i.exec(s);
      if (coded) return Number(coded[1]);
      const n = s.toLowerCase().replace(/[_\s]+/g, ' ');
      if (/crs ?84/.test(n)) return 4326;
      if (/pseudo.?mercator|web ?mercator|900913/.test(n)) return 3857;
      if (/sweref ?99 ?tm/.test(n)) return 3006;
      const z = /sweref ?99 ?(\d{1,2}) ?(\d{2})/.exec(n);
      if (z) { const lon0 = Number(z[1]) + Number(z[2]) / 60; const hit = Object.keys(SWEREF_ZONES).find((k) => Number(k) !== 3006 && SWEREF_ZONES[k].lon0 === lon0); return hit ? Number(hit) : null; }
      const rt = /rt ?90 ?(?:\/ ?)?(\d(?:[.,]?5)?) ?gon ?([vweo]?)/.exec(n);
      if (rt) { const side = { v: 'V', w: 'V', o: 'O', e: 'O' }[rt[2]] || ''; const gon = rt[1].replace(/^([27])[.,]?5$/, '$1,5'); const hit = Object.keys(RT90).find((k) => RT90[k] === (gon === '0' ? '0 gon' : `${gon} gon ${side}`)); return hit ? Number(hit) : null; }
      if (/rt ?90/.test(n)) return null;
      const utm = /(etrs ?(?:19)?89|wgs ?(?:19)?84).*utm.*zone ?(\d{2}) ?n/.exec(n);
      if (utm) { const code = (/etrs/.test(utm[1]) ? 25800 : 32600) + Number(utm[2]); return TM_ZONES[code] ? code : null; }
      const ntm = /(?:etrs ?(?:19)?89|euref ?89|^).*\bntm ?(?:zone|sone)? ?(\d{1,2})\b/.exec(n);
      if (ntm) return TM_ZONES[5100 + Number(ntm[1])] ? 5100 + Number(ntm[1]) : null;
      if (/tm ?35 ?fin/.test(n)) return 3067;
      const gk = /gk ?(\d{2}) ?fin/.exec(n);
      if (gk) { const code = 3854 + Number(gk[1]); return TM_ZONES[code] ? code : null; }
      if (/faroe ?tm|\bfotm\b/.test(n)) return 5316;
      const isn = /\blaea\b/.test(n) ? null : /isn ?(93|2004|2016)|lambert ?(1993|2004|2016)/.exec(n);
      if (isn) return { 93: 3057, 1993: 3057, 2004: 5325, 2016: 8088 }[isn[1] || isn[2]];
      if (/^(gcs )?(wgs ?(19)?84)$/.test(n)) return 4326;
      if (/^(gcs )?etrs ?(19)?89$/.test(n)) return 4258;
      return null;
    }
    /** True when the app can convert coordinates in this system (SWEREF 99, Web Mercator, the Nordic grids it reads, degrees). */
    const supported = (code) => !!(code && (SWEREF_ZONES[code] || TM_ZONES[code] || LCC_GRIDS[code] || code === 3857 || code === 4326 || code === 4258));
    /**
     * True when a file names a coordinate system the app cannot convert: its coordinates would land in the wrong place, so they
     * are not drawn. A file that names no system is not unknown (projected coordinates are then taken as SWEREF 99 TM).
     * @param {any} crs
     */
    function crsUnknown(crs) { return !unnamed(crs) && !supported(crsCode(crs)); }
    /**
     * The height system of a compound system ("RH 2000" for EPSG:5845 or a crs-compound URL with EPSG:5613), or ''.
     * @param {any} crs
     */
    function compoundHeight(crs) {
      if (unnamed(crs)) return '';
      const parts = typeof crs === 'string' ? compoundParts(crs.trim()) : null;
      if (parts) return parts.height ? heightLabel(parts.height) : '';
      const raw = rawCode(crs);
      return raw && COMPOUND[raw] ? HEIGHT_SYSTEMS[COMPOUND[raw][1]] : '';
    }
    /** The usual name of a coordinate system the app reads ("SWEREF 99 TM", "SWEREF 99 15 00", "ETRS89 / UTM 33N"), with its heights when compound ("SWEREF 99 TM + RH 2000"), or ''. */
    function crsLabel(crs) {
      const plan = planLabel(crs);
      const height = plan ? compoundHeight(crs) : '';
      return height ? plan + ' + ' + height : plan;
    }
    /** The name of the plan system alone. @param {any} crs */
    function planLabel(crs) {
      const code = crsCode(crs);
      if (code === 3006) return 'SWEREF 99 TM';
      if (code && SWEREF_ZONES[code]) { const lon0 = SWEREF_ZONES[code].lon0; return `SWEREF 99 ${String(Math.floor(lon0)).padStart(2, '0')} ${String(Math.round((lon0 % 1) * 60)).padStart(2, '0')}`; }
      if (code && RT90[code]) return 'RT 90 ' + RT90[code];
      if (code === 5316) return 'ETRS89 / Faroe TM';
      if (code && (code === 25829 || (code >= 25832 && code <= 25835))) return `ETRS89 / UTM ${code - 25800}N`;
      if (code && code >= 32632 && code <= 32635) return `WGS 84 / UTM ${code - 32600}N`;
      if (code && code >= 5105 && code <= 5130) return `ETRS89 / NTM ${code - 5100}`;
      if (code === 3067) return 'ETRS-TM35FIN';
      if (code && code >= 3873 && code <= 3885) return `ETRS-GK${code - 3854}FIN`;
      if (code && LCC_NAMES[code]) return LCC_NAMES[code];
      if (code === 3857) return 'Web Mercator';
      if (code === 4326) return 'WGS 84';
      if (code === 4258) return 'ETRS89';
      return '';
    }
    /** A system for people: its name with the EPSG code ("SWEREF 99 15 00 (EPSG:3009)"), or the text as the file gave it; '' for nothing. */
    function crsText(crs) {
      if (unnamed(crs)) return '';
      const label = crsLabel(crs);
      const raw = rawCode(crs);
      return label ? `${label} (EPSG:${raw && COMPOUND[raw] ? raw : crsCode(crs)})` : String(crs).trim();
    }
    /**
     * The proj4 definition of a projected system the app reads, from the same parameters as its own conversion (so that a map
     * drawn in the plan's grid puts every object where the conversion does); null for degrees, Web Mercator and unknown systems.
     * RT 90 uses Lantmäteriet's direct projection on GRS 80, as the conversion does.
     * @param {any} crs
     * @returns {string|null}
     */
    function proj4Def(crs) {
      const code = crsCode(crs);
      const zone = code ? (SWEREF_ZONES[code] || TM_ZONES[code]) : null;
      const tail = '+ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs';
      if (zone) return `+proj=tmerc +lat_0=0 +lon_0=${zone.lon0} +k=${zone.k0} +x_0=${zone.falseE} +y_0=${zone.falseN || 0} ${tail}`;
      const cone = code ? LCC_GRIDS[code] : null;
      if (cone) return `+proj=lcc +lat_0=${cone.lat0} +lon_0=${cone.lon0} +lat_1=${cone.lat1} +lat_2=${cone.lat2} +x_0=${cone.falseE} +y_0=${cone.falseN} ${tail}`;
      return null;
    }
    /** The coordinate systems the app can read, in the order a Nordic user would look for them (io/file-sense, geo_from_system). */
    const SYSTEMS = [
      { value: '3006', label: 'SWEREF 99 TM', group: 'SWEREF 99' },
      ...[[3007, '12 00'], [3008, '13 30'], [3012, '14 15'], [3009, '15 00'], [3013, '15 45'], [3010, '16 30'], [3014, '17 15'], [3011, '18 00'], [3015, '18 45'], [3016, '20 15'], [3017, '21 45'], [3018, '23 15']]
        .map(([code, zone]) => ({ value: String(code), label: `SWEREF 99 ${zone}`, group: 'SWEREF 99' })),
      // The zone of the national map first, then the others from west to east.
      ...[3021, 3019, 3020, 3022, 3023, 3024].map((code) => ({ value: String(code), label: 'RT 90 ' + RT90[code], group: 'RT 90' })),
      { value: '25832', label: 'ETRS89 / UTM 32N', group: 'UTM' }, { value: '25833', label: 'ETRS89 / UTM 33N', group: 'UTM' },
      { value: '25834', label: 'ETRS89 / UTM 34N', group: 'UTM' }, { value: '25835', label: 'ETRS89 / UTM 35N', group: 'UTM' },
      { value: '3067', label: 'ETRS-TM35FIN', group: 'UTM' },
      ...Array.from({ length: 26 }, (_v, i) => ({ value: String(5105 + i), label: `ETRS89 / NTM ${5 + i}`, group: 'NTM' })),
      { value: '25829', label: 'ETRS89 / UTM 29N', group: 'UTM' }, { value: '5316', label: 'ETRS89 / Faroe TM', group: 'UTM' },
      { value: '3057', label: 'ISN93', group: 'ISN93' }, { value: '5325', label: 'ISN2004', group: 'ISN93' }, { value: '8088', label: 'ISN2016', group: 'ISN93' },
      { value: '3857', label: 'Web Mercator', group: 'Web Mercator' },
    ];
    /** Height systems by EPSG code (the Nordic national ones). */
    const HEIGHT_SYSTEMS = { 5613: 'RH 2000', 5718: 'RH 70', 5799: 'DVR90', 5941: 'NN2000', 3900: 'N2000', 8089: 'ISH2004', 5317: 'FVR09', 8267: 'GVR2016', 7837: 'DHHN2016', 5783: 'DHHN92' };
    /** The name of a height system given as "EPSG:5613", a URN or a name; the text itself when the code is not one of the Nordic systems; '' for nothing. */
    function heightLabel(system) {
      if (unnamed(system)) return '';
      const code = epsgOf(system);
      return (code && HEIGHT_SYSTEMS[code]) || String(system).trim();
    }
    /** The names of the height systems as files write them, letters and digits only. */
    const HEIGHT_NAMES = { dhhn2016: 7837, dhhn2016height: 7837, dhhn92: 5783, dhhn92height: 5783, rh2000: 5613, rh2000height: 5613, riketshjdsystem2000: 5613, rikshjdsystem2000: 5613, rh70: 5718, rh70height: 5718, rh1970: 5718, dvr90: 5799, dvr90height: 5799,
      danskvertikalreference1990: 5799, nn2000: 5941, nn2000height: 5941, normalnull2000: 5941, n2000: 3900, n2000height: 3900, ish2004: 8089, ish2004height: 8089, fvr09: 5317, fvr09height: 5317, gvr2016: 8267, gvr2016height: 8267 };
    /** The names of the plan systems, likewise; a datum alone (SWEREF 99, ETRS89, RT 90) names no projection and is not here. @type {Map<string, number>} */
    const PLAN_NAMES = new Map([['sweref99tm', 3006], ['tm35fin', 3067], ['etrstm35fin', 3067], ['etrs89tm35fin', 3067], ['etrs89tm35finen', 3067], ['etrs89etrstm35fin', 3067],
      ['isn93', 3057], ['isn93lambert1993', 3057], ['isn2004', 5325], ['isn2004lambert2004', 5325], ['isn2016', 8088], ['isn2016lambert2016', 8088],
      ['fotm', 5316], ['etrs89faroetm', 5316], ['etrs1989faroetm', 5316], ['etrs89fro2008faroetm', 5316], ['webmercator', 3857], ['pseudomercator', 3857], ['wgs84pseudomercator', 3857], ['wgs84webmercator', 3857]]);
    for (const { value, label, group } of SYSTEMS) if (group === 'SWEREF 99') PLAN_NAMES.set(lettersOf(label), Number(value));
    for (const v of ['v', 'w']) { PLAN_NAMES.set('rt9075gon' + v, 3019); PLAN_NAMES.set('rt905gon' + v, 3020); PLAN_NAMES.set('rt9025gon' + v, 3021); PLAN_NAMES.set('rt9025gon' + v + '015', 3021); }
    for (const v of ['', 'v', 'w', 'o', 'e']) PLAN_NAMES.set('rt900gon' + v, 3022);
    for (const v of ['o', 'e']) { PLAN_NAMES.set('rt9025gon' + v, 3023); PLAN_NAMES.set('rt905gon' + v, 3024); }
    for (let z = 19; z <= 31; z++) for (const name of ['gk#fin', 'etrsgk#', 'etrsgk#fin', 'etrs89gk#fin']) PLAN_NAMES.set(name.replace('#', String(z)), 3854 + z);
    for (const z of [29, 32, 33, 34, 35]) {
      for (const datum of ['etrs89', 'etrs1989', 'euref89']) for (const word of ['utm', 'utmzone', 'utmsone', 'utmzon']) for (const north of ['', 'n']) PLAN_NAMES.set(datum + word + z + north, 25800 + z);
      if (z > 29) for (const datum of ['wgs84', 'wgs1984']) for (const word of ['utm', 'utmzone']) PLAN_NAMES.set(datum + word + z + 'n', 32600 + z);
    }
    for (let z = 5; z <= 30; z++) for (const datum of ['', 'etrs89', 'etrs1989', 'euref89', 'etrs89noreuref89']) for (const word of ['ntm', 'ntmzone', 'ntmsone']) for (const n of [String(z), String(z).padStart(2, '0')]) PLAN_NAMES.set(datum + word + n, 5100 + z);
    /** A name's letters and digits, small. @param {any} s */
    function lettersOf(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, ''); }
    /** An EPSG code wherever it stands in a text, with a colon, a space, a URN's or a URL's version or nothing between. */
    const CODES = /epsg\D{0,6}(?:\d{1,2}(?:\.\d+)*[:/])?(\d{4,6})(?!\d)/gi;
    /** WKT 1's and WKT 2's words for the systems with a plan, and for those with heights. */
    const WKT = /^\s*(PROJCS|PROJCRS|PROJECTEDCRS|COMPD_CS|COMPOUNDCRS|VERT_CS|VERTCRS|VERTICALCRS)\s*[[(]\s*"((?:[^"]|"")*)"/i;
    /** What a WKT's own level holds: its name, its own EPSG code and the systems it is made of; null for a text that is not WKT. @param {string} s */
    function wktOf(s) {
      const m = WKT.exec(s);
      if (!m) return null;
      const kids = []; let depth = 1; let quoted = false; let from = m[0].length;
      for (let i = from; i < s.length && depth; i++) {
        const c = s[i];
        if (c === '"') quoted = !quoted;
        else if (quoted) continue;
        else if (c === '[' || c === '(') depth++;
        else if (c === ']' || c === ')') { if (--depth <= 1) { kids.push(s.slice(from, i + 1)); from = i + 1; } } else if (c === ',' && depth === 1) from = i + 1;
      }
      const own = kids.map((k) => /^\s*(?:AUTHORITY|ID)\s*[[(]\s*"EPSG"\s*,\s*"?(\d{4,6})/i.exec(k)).find(Boolean);
      return { name: m[2], code: own ? own[1] : '', parts: kids.filter((k) => WKT.test(k)) };
    }
    /**
     * Which system a file's CRS name stands for, for comparing two files: `code` its EPSG code (a compound one as written), `plan`
     * the plan system's and `height` the height system's (null when the name says none). Read from EPSG codes in all their forms, WKT
     * with its own code or name, and the names the app knows, with a height system after them ("SWEREF 99 TM + RH 2000"). It never
     * guesses, unlike `crsCode`, which finds a grid to draw in: a name must be known whole, and one that is not, that fits several
     * systems (SWEREF 99) or that contradicts its own code gives null. `named` is false for a name that says nothing.
     * @param {any} crs @returns {{named: boolean, code: number|null, plan: number|null, height: number|null}}
     */
    function crsIdentity(crs) {
      const none = { named: !unnamed(crs), code: null, plan: null, height: null };
      if (!none.named) return none;
      let s = String(crs).trim();
      const wkt = wktOf(s);
      if (wkt && wkt.code) return crsIdentity(Number(wkt.code));
      if (wkt && wkt.parts.length) {
        const all = wkt.parts.map(crsIdentity); const plan = all.find((x) => x.plan); const high = wkt.parts.map(heightCode).find(Boolean);
        return plan ? { named: true, code: plan.code, plan: plan.plan, height: high || plan.height } : none;
      }
      if (wkt) s = wkt.name;
      if (/%[0-9a-f]{2}/i.test(s)) { try { s = decodeURIComponent(s); } catch (_e) { /* as it is */ } }
      const codes = /^\d{4,6}$/.test(s) ? [Number(s)] : Array.from(s.matchAll(CODES), (m) => Number(m[1]));
      const plans = new Set(); const heights = new Set(); let code = null;
      for (const c of codes) {
        if (HEIGHT_SYSTEMS[c]) { heights.add(c); continue; }
        code = code || c;
        plans.add(COMPOUND[c] ? COMPOUND[c][0] : c);
        if (COMPOUND[c]) heights.add(COMPOUND[c][1]);
      }
      // The words, without the codes: a height system may follow the plan's name.
      let words = s.replace(CODES, ' '); let named = PLAN_NAMES.get(lettersOf(words));
      for (const m of named ? [] : words.matchAll(/[^a-z0-9]+(?=[a-z])/gi)) {
        const high = HEIGHT_NAMES[lettersOf(words.slice(m.index))]; const before = words.slice(0, m.index);
        if (high && (PLAN_NAMES.has(lettersOf(before)) || codes.length)) { heights.add(high); named = PLAN_NAMES.get(lettersOf(before)); words = before; break; }
      }
      if (named) { plans.add(named); code = code || named; }
      if (plans.size !== 1 || heights.size > 1) return none;
      return { named: true, code, plan: plans.values().next().value, height: heights.size ? heights.values().next().value : null };
    }
    /** The EPSG code of a height system by its code or its name (IfcProjectedCRS.VerticalDatum), as `crsIdentity`: null for one the app does not know. @param {any} system @returns {number|null} */
    function heightCode(system) {
      if (unnamed(system)) return null;
      const s = String(system).trim(); const wkt = wktOf(s);
      if (wkt) return (wkt.code ? heightCode(wkt.code) : heightCode(wkt.name)) || null;
      const codes = /^\d{4,6}$/.test(s) ? [Number(s)] : Array.from(s.matchAll(CODES), (m) => Number(m[1]));
      const all = new Set(codes.map((c) => (HEIGHT_SYSTEMS[c] ? c : COMPOUND[c] ? COMPOUND[c][1] : 0)));
      const named = HEIGHT_NAMES[lettersOf(s.replace(CODES, ' '))];
      if (named) all.add(named);
      return all.size === 1 ? all.values().next().value || null : null;
    }
    /**
     * How two places' height systems stand to each other, each a coordinate system and what its VerticalDatum says: 'same' or 'differ' when both are known, 'unnamed'
     * when one says nothing, and for a name that is not known 'alike' when both write the same one and 'unsure' when they do not, as the two may still be the same.
     * @param {{crs?: any, vertical?: any}} a @param {{crs?: any, vertical?: any}} b @returns {{state: 'same'|'differ'|'unnamed'|'alike'|'unsure', own: string, other: string}} own, other: their names
     */
    function compareHeights(a, b) {
      const of = (/** @type {any} */ p) => { const code = crsIdentity(p.crs).height || heightCode(p.vertical); return { code, text: code ? heightLabel(code) : String(p.vertical || '').trim() }; };
      const letters = (/** @type {string} */ v) => v.toLowerCase().replace(/[^a-z0-9]+/g, ''); const x = of(a); const y = of(b);
      const state = x.code && y.code ? (x.code === y.code ? 'same' : 'differ') : (!x.code && !letters(x.text)) || (!y.code && !letters(y.text)) ? 'unnamed' : letters(x.text) === letters(y.text) ? 'alike' : 'unsure';
      return { state, own: x.text, other: y.text };
    }
    /** Lambert conformal conic (two parallels) metres -> [longitude, latitude]; GRS 80. */
    function lccToWgs84(x, y, p) {
      const e = Math.sqrt(F * (2 - F));
      const m = (phi) => Math.cos(phi) / Math.sqrt(1 - e * e * Math.sin(phi) ** 2);
      const tf = (phi) => Math.tan(Math.PI / 4 - phi / 2) / ((1 - e * Math.sin(phi)) / (1 + e * Math.sin(phi))) ** (e / 2);
      const phi1 = p.lat1 * DEG; const phi2 = p.lat2 * DEG; const phi0 = p.lat0 * DEG;
      const n = Math.log(m(phi1) / m(phi2)) / Math.log(tf(phi1) / tf(phi2));
      const Fc = m(phi1) / (n * tf(phi1) ** n);
      const rho0 = A * Fc * tf(phi0) ** n;
      const dx = x - p.falseE; const dy = rho0 - (y - p.falseN);
      const rho = Math.sign(n) * Math.sqrt(dx * dx + dy * dy);
      const theta = Math.atan2(dx, dy);
      const tP = (rho / (A * Fc)) ** (1 / n);
      let phi = Math.PI / 2 - 2 * Math.atan(tP);
      for (let i = 0; i < 8; i++) phi = Math.PI / 2 - 2 * Math.atan(tP * ((1 - e * Math.sin(phi)) / (1 + e * Math.sin(phi))) ** (e / 2));
      return [p.lon0 + (theta / n) / DEG, phi / DEG];
    }
    /** [longitude, latitude] -> Lambert conformal conic metres (two parallels) on GRS 80; the inverse of lccToWgs84. */
    function lccFromWgs84(lon, lat, p) {
      const e = Math.sqrt(F * (2 - F));
      const m = (phi) => Math.cos(phi) / Math.sqrt(1 - e * e * Math.sin(phi) ** 2);
      const tf = (phi) => Math.tan(Math.PI / 4 - phi / 2) / ((1 - e * Math.sin(phi)) / (1 + e * Math.sin(phi))) ** (e / 2);
      const phi1 = p.lat1 * DEG; const phi2 = p.lat2 * DEG; const phi0 = p.lat0 * DEG;
      const n = Math.log(m(phi1) / m(phi2)) / Math.log(tf(phi1) / tf(phi2));
      const Fc = m(phi1) / (n * tf(phi1) ** n);
      const rho0 = A * Fc * tf(phi0) ** n;
      const rho = A * Fc * tf(lat * DEG) ** n;
      const theta = n * (lon - p.lon0) * DEG;
      return [p.falseE + rho * Math.sin(theta), p.falseN + rho0 - rho * Math.cos(theta)];
    }
    /**
     * [longitude, latitude] in WGS 84 -> the grid of a system the app reads: SWEREF 99 (TM and the local zones), the Nordic UTM
     * zones (ETRS89 and WGS 84), ETRS-TM35FIN, the Finnish GK zones, the zones of RT 90, ISN93 and Web Mercator; degrees stay degrees.
     * Null for a system it cannot convert to.
     * @param {number} lon @param {number} lat @param {any} crs a code or a CRS text @returns {number[]|null}
     */
    function fromWgs84(lon, lat, crs) {
      const code = typeof crs === 'number' ? crs : crsCode(crs);
      if (!code || !Number.isFinite(lon) || !Number.isFinite(lat)) return null;
      if (code === 4326 || code === 4258) return [lon, lat];
      if (code === 3857) { const la = Math.max(-85.0511, Math.min(85.0511, lat)) * DEG; return [A * lon * DEG, A * Math.log(Math.tan(Math.PI / 4 + la / 2))]; }
      const zone = SWEREF_ZONES[code] || TM_ZONES[code];
      if (zone) return tmFromWgs84(lon, lat, zone);
      if (LCC_GRIDS[code]) return lccFromWgs84(lon, lat, LCC_GRIDS[code]);
      return null;
    }
    /** Transverse Mercator metres -> [longitude, latitude] for a zone {lon0, k0, falseE} on GRS 80 (the SWEREF series). */
    function tmToWgs84(x, y, zone) {
      const saved = SWEREF_ZONES[0]; SWEREF_ZONES[0] = zone;
      try { return swerefToWgs84(x, y, 0); } finally { if (saved) SWEREF_ZONES[0] = saved; else delete SWEREF_ZONES[0]; }
    }
    /**
     * Projected geometry -> WGS 84; degrees pass through. Without `crs` the geometry is taken as SWEREF 99 TM (the
     * Swedish standard); a CRS of a local SWEREF 99 zone (EPSG:3007–3018) selects that zone. Also read: Web Mercator,
     * the zones of RT 90, the UTM zones 29 (ETRS89) and 32–35 (ETRS89 and WGS 84), Faroe TM, the Norwegian NTM zones, ETRS-TM35FIN, the Finnish GK
     * zones and ISN93, ISN2004 and ISN2016 (Iceland).
     * A system the app cannot convert gives null: no place rather than a wrong one (see `crsUnknown`).
     */
    function toWgs84(geometry, crs) {
      if (!isProjected([geometry])) return geometry;
      /** Each position's height, when it has one, as it was. */
      const moved = (fn) => mapCoordinates(geometry, (c) => { const p = fn(c); return c.length > 2 ? [p[0], p[1], c[2]] : p; });
      if (unnamed(crs)) return moved((c) => swerefToWgs84(c[0], c[1], 3006));
      const code = crsCode(crs);
      if (code === 3857) return moved((c) => mercatorToWgs84(c[0], c[1]));
      if (code && LCC_GRIDS[code]) return moved((c) => lccToWgs84(c[0], c[1], LCC_GRIDS[code]));
      if (code && TM_ZONES[code]) return moved((c) => tmToWgs84(c[0], c[1], TM_ZONES[code]));
      if (code && SWEREF_ZONES[code]) return moved((c) => swerefToWgs84(c[0], c[1], code));
      // Unknown, or degrees declared for coordinates that are not degrees.
      return null;
    }
    /** True when the app can convert a CRS to WGS 84 (SWEREF 99, Web Mercator, RT 90, Nordic UTM/TM zones, ISN93, degrees). */
    function knownCrs(crs) { return supported(crsCode(crs)); }
    /** The coordinate system kept with a dataset (the file's, as the importer read it), or ''. */
    function crsOfMeta(meta) {
      if (!meta) return '';
      const o = meta.importOptions || {};
      return String(o.crs || meta.crs || '');
    }
    /** Web Mercator (EPSG:3857) metres -> [longitude, latitude]. */
    function mercatorToWgs84(x, y) {
      const R = 6378137;
      return [(x / R) / DEG, Math.atan(Math.sinh(y / R)) / DEG];
    }

    return { SWEREF_ZONES, TM_ZONES, ISN93, LCC_GRIDS, SYSTEMS, HEIGHT_SYSTEMS, COMPOUND, swerefZone, epsgOf, crsCode, compoundHeight, crsUnknown, crsLabel, crsText, crsOfMeta, proj4Def, heightLabel, crsIdentity, heightCode, compareHeights, knownCrs, parseGeometry, wktToGeoJson, firstCoordinate, isProjected, bounds, swerefToWgs84, wgs84ToSweref, fromWgs84, tmFromWgs84, tmToWgs84, lccToWgs84, mercatorToWgs84, mapCoordinates, toWgs84, inRing, inRings };
  });
})();
