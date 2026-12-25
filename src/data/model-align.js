// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Placera mot en länkad modell (P-16): one model placed against another by a point that is the same in both and a direction, given by
 * a second such point or by an angle, as other programs' align does. The model kept still has a map conversion; the moved one gets
 * the conversion that puts its first point on the other's, with the direction right (data/georef placementOf's placements: a model's
 * own metres after its IfcSite, turned and moved to the map). Its geometry and its IfcSite are never touched, so a building stays
 * square in its own system. The first point is exact; how far the second ones lie apart is what the two models measure differently.
 * Pure: numbers in, the step set_site's arguments out.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-align', ['data/georef', 'data/federation'], (georef, fed) => {
    const DEG = Math.PI / 180;
    const wrap = (a) => { const x = ((((a + 180) % 360) + 360) % 360) - 180; return x === -180 ? 180 : x; };
    const round = (v, k) => Math.round(v * k) / k;
    /** Metres two points must lie apart to give a direction. */
    const APART = 0.1;

    /**
     * A point of the 3D view (the host's own metres, Z up) in a linked model's, and back, by the matrix that places the link
     * (data/federation mapMatrix, Y up; null: origin to origin). @param {number[]|null} m @param {number[]} p @returns {number[]}
     */
    function toLink(m, p) {
      if (!m) return p.slice(0, 3);
      const s = Math.hypot(m[0], m[8]) || 1; const c = m[0] / s; const si = m[8] / s;
      const x = p[0] - m[12]; const y = p[1] + m[14];
      return [(c * x + si * y) / s, (-si * x + c * y) / s, (p[2] - m[13]) / (m[5] || 1)];
    }
    /** @param {number[]|null} m @param {number[]} p @returns {number[]} */
    function fromLink(m, p) {
      if (!m) return p.slice(0, 3);
      return [m[0] * p[0] - m[8] * p[1] + m[12], m[8] * p[0] + m[0] * p[1] - m[14], m[5] * p[2] + m[13]];
    }

    /** Why a model cannot be the one kept still: '' when it can. @param {any} place its placement (data/georef placementOf) or null */
    function refusal(place) {
      if (!place) return 'noplace';
      if (!fed.epsgOf(place.crs)) return 'nocrs';
      return Math.abs(place.scale - 1) > 1e-6 || Math.abs(place.scaleZ - 1) > 1e-6 ? 'scale' : '';
    }

    /**
     * The moved model's place on the map. @param {any} still the still model's placement
     * @param {{own: number[], other: number[], own2?: number[]|null, other2?: number[]|null, turn?: number|null, height?: boolean, was?: any, siteHeight?: number}} o the
     *   first point in the moved model's metres (`own`) and in the still one's (`other`), the second pair, or `turn`: the moved
     *   model's X axis from the still one's, in degrees counter-clockwise; height: the point's height too; was: the moved model's placement,
     *   whose height is kept without `height`; siteHeight: its IfcSite's own height, which is reckoned out when it has no placement (G343)
     * @returns {{at: number[], place: {crs: string, vertical: string, eastings: number, northings: number, height: number, rotation: number}, turn: number, apart: number|null}|{error: string}}
     *   turn: as given or found; apart: how much farther the second point lies from the first in the still model than in the moved one
     */
    function align(still, o) {
      const no = refusal(still);
      if (no) return { error: no };
      let turn = Number(o.turn) || 0; let apart = null;
      if (o.own2 && o.other2) {
        const a = [o.own2[0] - o.own[0], o.own2[1] - o.own[1]]; const b = [o.other2[0] - o.other[0], o.other2[1] - o.other[1]];
        if (Math.hypot(...a) < APART || Math.hypot(...b) < APART) return { error: 'close' };
        turn = wrap((Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0])) / DEG);
        apart = Math.hypot(...b) - Math.hypot(...a);
      }
      const rotation = round(wrap(still.rotation + turn), 1e8);
      const [e, n] = georef.toMap(still, o.other[0], o.other[1]);
      const [de, dn] = georef.toMap({ eastings: 0, northings: 0, rotation }, o.own[0], o.own[1]);
      const height = o.height === false ? (o.was ? o.was.height : still.height - (Number(o.siteHeight) || 0)) : still.height + o.other[2] - o.own[2];
      return { place: { crs: fed.epsgOf(still.crs), vertical: still.vertical || '', eastings: round(e - de, 1e4), northings: round(n - dn, 1e4), height: round(height, 1e4), rotation }, at: [e, n], turn, apart };
    }

    /**
     * The step set_site of a place, or null when the app cannot give its latitude and longitude: those of the point laid on the other
     * model (`at`), since the project's origin may be anywhere, also E 0 N 0 (G343). @param {any} place align's @param {number[]} [at] align's
     */
    function stepOf(place, at) {
      const [e, n] = at || [place.eastings, place.northings];
      const ll = georef.lonLatOf(place.crs, e, n);
      if (!ll) return null;
      const code = Number(place.crs.slice(5));
      // The codes with RH 2000 in them say their heights themselves (ai/write-tools verticalDatum).
      const vertical = code >= 5845 && code <= 5857 ? null : place.vertical || null;
      return { latitude: round(ll[1], 1e8), longitude: round(ll[0], 1e8), elevation: place.height, crs: place.crs, eastings: place.eastings, northings: place.northings, rotation: place.rotation, site_name: null, vertical_datum: vertical };
    }
    return { toLink, fromLink, refusal, align, stepOf };
  });
})();
