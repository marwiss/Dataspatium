// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How the sun warms outer walls, doors and roofs from outside (P-1853), for the cooling need of a room (analysis/cooling). The method is that of
 * G. N. Walton, Thermal Analysis Research Program Reference Manual, NBSIR 83-2655, 1983, of the US National Bureau of Standards, free to use:
 * - what a surface takes up is its solar absorptance times the sun straight on the part of it that is lit, the light of the sky and what the ground sends back (III.E.5);
 * - one coefficient carries heat between the surface and the air, both by the wind and by radiation (III.I.1), so what is taken up warms as air would
 *   that is warmer by it divided by the coefficient. That much more comes in by the U-value, as late as the layers make it.
 * The manual reckons the coefficient from the wind and the surface: 10.79 + 4.192 · m/s for concrete, 8.23 + 3.33 · m/s - 0.036 · m²/s² for glass and
 * paint. The app chooses neither: the person types the coefficient.
 *
 * The absorptance is the model's own where it says how much the material sends back: 1 less SolarReflectanceFront or SolarReflectanceBack, the lesser of them, and less
 * SolarTransmittance, of Pset_MaterialOptical (IFC2X3: IfcOpticalMaterialProperties). Of a build-up the outermost layer counts, by the direction the element's own
 * layer set usage gives; without one, only when the layers at both ends say the same. Nothing is guessed: what neither the model nor the person says is missing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/sun-skin', ['analysis/heat-storage', 'data/ifc-step'], (storage, ifcStep) => {
    const OPTICAL = ['SolarReflectanceFront', 'SolarReflectanceBack', 'SolarTransmittance'];
    /** @param {{SolarReflectanceFront?: number|null, SolarReflectanceBack?: number|null, SolarTransmittance?: number|null}} f @returns {number|null} */
    function taken(f) {
      const back = [f.SolarReflectanceFront, f.SolarReflectanceBack].filter((x) => typeof x === 'number' && x >= 0 && x <= 1).map(Number); if (!back.length) return null;
      const past = typeof f.SolarTransmittance === 'number' && f.SolarTransmittance >= 0 && f.SolarTransmittance <= 1 ? f.SolarTransmittance : 0; return Math.max(0, 1 - Math.min(...back) - past);
    }
    /** What the outermost of some layers takes up. @param {Array<number|null>} ends its first and last layer's @param {{n: number[], sense: number}|undefined} way of the layers in the model @param {number[]} out the way out of the surface @returns {number|null} */
    function outermost(ends, way, out) {
      const [first, last] = ends; if (first === last) return first; const turn = way ? way.sense * way.n.reduce((a, v, k) => a + v * out[k], 0) : 0;
      return Math.abs(turn) < 0.5 ? null : turn > 0 ? last : first;
    }
    /**
     * The absorptances of a model's outer surfaces. @param {string} id @param {Uint8Array} bytes
     * @returns {Promise<(element: number, out: number[]) => number|null>} of an element, seen from outside
     */
    async function read(id, bytes) {
      const { all, refs, number } = await storage.statements(id); const none = () => null; const facts = new Map(); const put = (/** @type {number} */ m, /** @type {string} */ name, /** @type {any} */ v) => { const x = number(v); if (m && x !== null) facts.set(m, Object.assign(facts.get(m) || {}, { [name]: x })); };
      const props = new Map((await all(`upper(typ) = 'IFCPROPERTYSINGLEVALUE' and (${OPTICAL.map((n) => `attribut like '%''${n}''%'`).join(' or ')})`)).map((p) => [p.id, p.a]));
      if (props.size) for (const s of await all("upper(typ) in ('IFCMATERIALPROPERTIES', 'IFCEXTENDEDMATERIALPROPERTIES')")) { const four = s.typ === 'IFCMATERIALPROPERTIES'; const [m] = refs(four ? s.a[3] : s.a[0]); for (const p of refs(four ? s.a[2] : s.a[1])) { const a = props.get(p); if (a) put(m, String(a[0]), a[2]); } }
      for (const s of await storage.oldFacts(bytes)) if (s.typ === 'IFCOPTICALMATERIALPROPERTIES') { const [m] = refs(s.a[0]); put(m, 'SolarTransmittance', s.a[2]); put(m, 'SolarReflectanceFront', s.a[8]); put(m, 'SolarReflectanceBack', s.a[9]); }
      const of = new Map([...facts].map(([m, f]) => [m, taken(f)])); if (![...of.values()].some((x) => x !== null)) return none;
      const own = (/** @type {number} */ m) => { const x = of.get(m); return x === undefined ? null : x; };
      /** What a material said of an element is: its two ends. @type {Map<number, Array<number|null>>} */ const ends = new Map([...of].map(([m, x]) => [m, [x, x]]));
      const layers = new Map((await all("upper(typ) in ('IFCMATERIALLAYER', 'IFCMATERIALLAYERWITHOFFSETS')")).map((l) => [l.id, { m: refs(l.a[0])[0], thick: Number(number(l.a[1])) > 0 }]));
      for (const s of await all("upper(typ) = 'IFCMATERIALLAYERSET'")) { const list = refs(s.a[0]).map((x) => layers.get(x)).filter((l) => l && l.thick); if (list.length) ends.set(s.id, [own(list[0].m), own(list[list.length - 1].m)]); }
      for (const u of await all("upper(typ) = 'IFCMATERIALLAYERSETUSAGE'")) { const e = ends.get(refs(u.a[0])[0]); if (e) ends.set(u.id, e); }
      // One material alone in a list or a set of parts.
      const alone = await all("upper(typ) in ('IFCMATERIALLIST', 'IFCMATERIALCONSTITUENT', 'IFCMATERIALCONSTITUENTSET')");
      for (const typ of ['IFCMATERIALLIST', 'IFCMATERIALCONSTITUENT', 'IFCMATERIALCONSTITUENTSET']) for (const x of alone) if (x.typ === typ) { const list = refs(typ === 'IFCMATERIALLIST' ? x.a[0] : x.a[2]); const e = list.length === 1 && ends.get(list[0]); if (e) ends.set(x.id, e); }
      const said = new Map(); for (const r of await all("upper(typ) = 'IFCRELASSOCIATESMATERIAL'")) for (const e of refs(r.a[4])) said.set(e, refs(r.a[5])[0]);
      for (const r of await all("upper(typ) = 'IFCRELDEFINESBYTYPE'")) { const type = said.get(refs(r.a[5])[0]); if (type) for (const e of refs(r.a[4])) if (!said.has(e)) said.set(e, type); }
      const ways = [...ends.values()].some(([a, b]) => a !== b) ? (await ifcStep.drawing(bytes)).layers : {};
      return (element, out) => { const e = ends.get(said.get(element)); return e ? outermost(e, ways[element], out) : null; };
    }
    return { taken, outermost, read };
  });
})();
