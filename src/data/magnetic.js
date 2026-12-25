// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Magnetic north: how far a compass points from true north at a place and a day, computed here without any network by the World Magnetic
 * Model WMM2025 (NOAA/NCEI and the British Geological Survey; in the public domain), and a photo's compass bearing turned to true north
 * with it. The coefficients are those of WMM2025.COF in WMM2025COF.zip from https://www.ncei.noaa.gov/products/world-magnetic-model
 * (sha256 2e76569370d081f2cd7919490218bd094ca9afde347b198eff5621e0af460d03), unchanged. They hold from 2025.0 to 2030.0: a day outside
 * is computed for the nearest end and said to be outside. When NOAA publishes the next model, MODEL and COEFFICIENTS are replaced.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/magnetic', [], () => {
    /** The model, the year its coefficients are given for and the year they stop to hold. */
    const MODEL = { name: 'WMM2025', epoch: 2025, until: 2030 };
    const DEGREE = 12;
    /** One line a degree n, and in it g, h (nT) and their change a year for each order m = 0 … n. */
    const COEFFICIENTS = [
      '-29351.8 0.0 12.0 0.0, -1410.8 4545.4 9.7 -21.5',
      '-2556.6 0.0 -11.6 0.0, 2951.1 -3133.6 -5.2 -27.7, 1649.3 -815.1 -8.0 -12.1',
      '1361.0 0.0 -1.3 0.0, -2404.1 -56.6 -4.2 4.0, 1243.8 237.5 0.4 -0.3, 453.6 -549.5 -15.6 -4.1',
      '895.0 0.0 -1.6 0.0, 799.5 278.6 -2.4 -1.1, 55.7 -133.9 -6.0 4.1, -281.1 212.0 5.6 1.6, 12.1 -375.6 -7.0 -4.4',
      '-233.2 0.0 0.6 0.0, 368.9 45.4 1.4 -0.5, 187.2 220.2 0.0 2.2, -138.7 -122.9 0.6 0.4, -142.0 43.0 2.2 1.7, 20.9 106.1 0.9 1.9',
      '64.4 0.0 -0.2 0.0, 63.8 -18.4 -0.4 0.3, 76.9 16.8 0.9 -1.6, -115.7 48.8 1.2 -0.4, -40.9 -59.8 -0.9 0.9, 14.9 10.9 0.3 0.7, -60.7 72.7 0.9 0.9',
      '79.5 0.0 -0.0 0.0, -77.0 -48.9 -0.1 0.6, -8.8 -14.4 -0.1 0.5, 59.3 -1.0 0.5 -0.8, 15.8 23.4 -0.1 0.0, 2.5 -7.4 -0.8 -1.0, -11.1 -25.1 -0.8 0.6, 14.2 -2.3 0.8 -0.2',
      '23.2 0.0 -0.1 0.0, 10.8 7.1 0.2 -0.2, -17.5 -12.6 0.0 0.5, 2.0 11.4 0.5 -0.4, -21.7 -9.7 -0.1 0.4, 16.9 12.7 0.3 -0.5, 15.0 0.7 0.2 -0.6, -16.8 -5.2 -0.0 0.3, 0.9 3.9 0.2 0.2',
      '4.6 0.0 -0.0 0.0, 7.8 -24.8 -0.1 -0.3, 3.0 12.2 0.1 0.3, -0.2 8.3 0.3 -0.3, -2.5 -3.3 -0.3 0.3, -13.1 -5.2 0.0 0.2, 2.4 7.2 0.3 -0.1, 8.6 -0.6 -0.1 -0.2, -8.7 0.8 0.1 0.4, -12.9 10.0 -0.1 0.1',
      '-1.3 0.0 0.1 0.0, -6.4 3.3 0.0 0.0, 0.2 0.0 0.1 -0.0, 2.0 2.4 0.1 -0.2, -1.0 5.3 -0.0 0.1, -0.6 -9.1 -0.3 -0.1, -0.9 0.4 0.0 0.1, 1.5 -4.2 -0.1 0.0, 0.9 -3.8 -0.1 -0.1, -2.7 0.9 -0.0 0.2, -3.9 -9.1 -0.0 -0.0',
      '2.9 0.0 0.0 0.0, -1.5 0.0 -0.0 -0.0, -2.5 2.9 0.0 0.1, 2.4 -0.6 0.0 -0.0, -0.6 0.2 0.0 0.1, -0.1 0.5 -0.1 -0.0, -0.6 -0.3 0.0 -0.0, -0.1 -1.2 -0.0 0.1, 1.1 -1.7 -0.1 -0.0, -1.0 -2.9 -0.1 0.0, -0.2 -1.8 -0.1 0.0, 2.6 -2.3 -0.1 0.0',
      '-2.0 0.0 0.0 0.0, -0.2 -1.3 0.0 -0.0, 0.3 0.7 -0.0 0.0, 1.2 1.0 -0.0 -0.1, -1.3 -1.4 -0.0 0.1, 0.6 -0.0 -0.0 -0.0, 0.6 0.6 0.1 -0.0, 0.5 -0.1 -0.0 -0.0, -0.1 0.8 0.0 0.0, -0.4 0.1 0.0 -0.0, -0.2 -1.0 -0.1 -0.0, -1.3 0.1 -0.0 0.0, -0.7 0.2 -0.1 -0.1',
    ].map((line) => line.split(', ').map((s) => s.split(' ').map(Number)));
    const RAD = Math.PI / 180;
    /** The ellipsoid WGS 84 and the model's own sphere, in kilometres. */
    const A = 6378.137; const E2 = 0.00669437999014; const SPHERE = 6371.2;

    /** A date (2026-05-03, with or without a time) as a year with decimals, or null. @param {any} date @returns {number|null} */
    function yearOf(date) {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(date || ''));
      if (!m) return null;
      const start = Date.UTC(Number(m[1]), 0, 1); const day = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      return Number(m[1]) + (day - start) / (Date.UTC(Number(m[1]) + 1, 0, 1) - start);
    }

    /**
     * The declination, degrees from true north to magnetic north, positive to the east.
     * @param {number} lat @param {number} lon @param {number} year with decimals @param {number} [altitude] kilometres above the ellipsoid
     * @returns {{declination: number, outside: boolean}} `outside`: the year is not one the model holds for
     */
    function declinationAt(lat, lon, year, altitude = 0) {
      const outside = !(year >= MODEL.epoch && year <= MODEL.until);
      const dt = Math.max(0, Math.min(MODEL.until - MODEL.epoch, year - MODEL.epoch));
      // From the ellipsoid to the sphere; at a pole east and north have no direction, so the place is kept just beside it.
      const phi = Math.max(-89.9999, Math.min(89.9999, lat)) * RAD; const lambda = lon * RAD;
      const nu = A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
      const p = (nu + altitude) * Math.cos(phi); const z = (nu * (1 - E2) + altitude) * Math.sin(phi);
      const r = Math.hypot(p, z); const s = z / r; const c = p / r;
      // Schmidt's half normalised Legendre functions of the sine of the latitude, and their derivatives by the latitude.
      const P = [[1]]; const dP = [[0]];
      let north = 0; let east = 0; let down = 0;
      for (let n = 1; n <= DEGREE; n++) {
        P.push([]); dP.push([]);
        const k = (SPHERE / r) ** (n + 2);
        for (let m = 0; m <= n; m++) {
          if (m === n) {
            const f = n === 1 ? 1 : Math.sqrt(1 - 1 / (2 * n));
            P[n][n] = f * c * P[n - 1][n - 1]; dP[n][n] = f * (c * dP[n - 1][n - 1] - s * P[n - 1][n - 1]);
          } else {
            const f = 1 / Math.sqrt(n * n - m * m); const b = Math.sqrt((n - 1) ** 2 - m * m); const two = n - 2 >= m;
            P[n][m] = f * ((2 * n - 1) * s * P[n - 1][m] - (two ? b * P[n - 2][m] : 0));
            dP[n][m] = f * ((2 * n - 1) * (s * dP[n - 1][m] + c * P[n - 1][m]) - (two ? b * dP[n - 2][m] : 0));
          }
          const [g0, h0, gt, ht] = COEFFICIENTS[n - 1][m]; const g = g0 + dt * gt; const h = h0 + dt * ht;
          const cos = Math.cos(m * lambda); const sin = Math.sin(m * lambda);
          north -= k * (g * cos + h * sin) * dP[n][m];
          east += k * m * (g * sin - h * cos) * P[n][m] / c;
          down -= k * (n + 1) * (g * cos + h * sin) * P[n][m];
        }
      }
      // From the sphere's horizon back to the ellipsoid's.
      const turn = Math.atan2(s, c) - phi;
      return { declination: Math.atan2(east, north * Math.cos(turn) - down * Math.sin(turn)) / RAD, outside };
    }

    /** Whether a photo's direction is told from magnetic north (EXIF GPSImgDirectionRef M). @param {any} ex data/exif's */
    const isMagnetic = (ex) => !!ex && typeof ex.direction === 'number' && /^m/i.test(String(ex.directionRef || ''));
    /**
     * A photo's direction from true north. A direction from magnetic north is turned by the model's declination at the photo's place and
     * day (`by: 'model'`), by the person's own (`by: 'own'`), or left as it is (`by: 'none'`, and where there is no place to compute for).
     * @param {any} ex data/exif's @param {{by?: 'model'|'own'|'none', own?: number}} [options]
     * @returns {{bearing: number|null, magnetic: {by: 'model'|'own'|'none', declination: number, outside: boolean}|null}} `magnetic` null
     * for a direction from true north
     */
    function trueBearing(ex, options = {}) {
      const bearing = ex && typeof ex.direction === 'number' && Number.isFinite(ex.direction) ? ex.direction : null;
      if (bearing === null || !isMagnetic(ex)) return { bearing, magnetic: null };
      const by = options.by || 'model';
      if (by === 'own') { const own = Number(options.own) || 0; return { bearing: bearing + own, magnetic: { by, declination: own, outside: false } }; }
      const placed = Number.isFinite(ex.lat) && Number.isFinite(ex.lon) && !(ex.lat === 0 && ex.lon === 0);
      if (by === 'none' || !placed) return { bearing, magnetic: { by: 'none', declination: 0, outside: false } };
      const year = yearOf(ex.dateTimeOriginal || ex.dateTime);
      const d = declinationAt(ex.lat, ex.lon, year === null ? /** @type {number} */ (yearOf(new Date().toISOString())) : year);
      return { bearing: bearing + d.declination, magnetic: { by, declination: d.declination, outside: d.outside } };
    }
    /** What was done with a direction from magnetic north, in words; '' for one from true north. @param {any} magnetic trueBearing's @param {(v: number) => string} num */
    function wordsOf(magnetic, num) {
      if (!magnetic) return '';
      const said = D.t('magnetic.by.' + magnetic.by, { deg: num(magnetic.declination), model: MODEL.name, from: MODEL.epoch, until: MODEL.until });
      return magnetic.outside ? `${said} ${D.t('magnetic.outside')}` : said;
    }
    return { MODEL, yearOf, declinationAt, isMagnetic, trueBearing, wordsOf };
  });
})();
