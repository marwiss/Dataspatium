// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Suggestions for what the parts of a mesh model (OBJ, STL, glTF) are in IFC (P-494): by the class the file gives, by words in the
 * part's name or its materials, else by its shape. A suggestion says what it rests on, and is only a suggestion: the person approves
 * the classes in ui/bearbeta/mesh-ifc before a model is written. What nothing speaks for is IfcBuildingElementProxy.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/mesh-classes', [], () => {
    const PROXY = 'IfcBuildingElementProxy';
    /** The classes offered. */
    const CLASSES = ['IfcWall', 'IfcSlab', 'IfcRoof', 'IfcColumn', 'IfcBeam', 'IfcMember', 'IfcPlate', 'IfcDoor', 'IfcWindow', 'IfcCurtainWall', 'IfcStair', 'IfcRamp', 'IfcRailing', 'IfcCovering', 'IfcFooting', 'IfcPile', 'IfcChimney',
      'IfcFurniture', 'IfcSanitaryTerminal', 'IfcLightFixture', 'IfcPipeSegment', 'IfcDuctSegment', 'IfcGeographicElement', PROXY];
    /**
     * Words (Swedish, English, German, Danish and Norwegian, Finnish) → class, the more particular first. A word of four letters or
     * more is also found at the end of a compound: "innervägg", "Außenwand".
     */
    const WORDS = /** @type {Array<[string, string, string?]>} */ ([
      ['IfcCurtainWall', 'curtainwall glasfasad glasparti'],
      ['IfcWindow', 'window windows fönster fenster vindu vindue ikkuna'],
      ['IfcDoor', 'door doors dörr dörrar port gate tür dør ovi'],
      ['IfcCovering', 'ceiling innertak undertak decke himling loft', 'CEILING'],
      ['IfcCovering', 'flooring parkett klinker', 'FLOORING'],
      ['IfcRailing', 'railing handrail räcke ledstång geländer rækværk rekkverk kaide'],
      ['IfcStair', 'stair stairs staircase trappa trappor treppe trappe trapp portaat'],
      ['IfcRamp', 'ramp rampe'],
      ['IfcFooting', 'footing foundation grund grundsula fundament perustus'],
      ['IfcPile', 'pile piles påle pålar pfahl'],
      ['IfcChimney', 'chimney skorsten schornstein skorstein'],
      ['IfcRoof', 'roof yttertak tak dach tag katto'],
      ['IfcColumn', 'column columns pillar pelare stolpe stütze søjle søyle pilari'],
      ['IfcBeam', 'beam beams balk balkar träger bjælke bjelke palkki'],
      ['IfcSlab', 'slab floor bjälklag golv platta bodenplatte dæk dekke gulv laatta lattia'],
      ['IfcWall', 'wall walls vägg väggar mur wand væg vegg seinä'],
      ['IfcGeographicElement', 'terrain ground topography terräng mark gelände terræng terreng maasto', 'TERRAIN'],
      ['IfcGeographicElement', 'tree trees bush hedge vegetation träd buske häck baum träer tre puu', 'VEGETATION'],
      ['IfcSanitaryTerminal', 'toilet wc sink washbasin bathtub shower toalett handfat tvättställ badkar dusch waschbecken'],
      ['IfcLightFixture', 'lamp luminaire armatur lampa leuchte lampe valaisin'],
      ['IfcDuctSegment', 'duct ventilationskanal'],
      ['IfcPipeSegment', 'pipe rör rohr putki'],
      ['IfcFurniture', 'furniture chair table desk sofa bed cabinet shelf möbel stol bord skrivbord soffa säng skåp hylla stuhl tisch schrank møbel seng skab skap'],
      ['IfcPlate', 'plate plåt'],
    ]);
    const INDEX = new Map(WORDS.flatMap(([cls, words, predefined]) => words.split(' ').map((w) => /** @type {[string, {cls: string, predefined: string}]} */ ([w, { cls, predefined: predefined || '' }]))));
    /** Not at the end of a compound, where they are something else: transport, aggregate, trademark. */
    const ALONE = ['port', 'gate', 'mark', 'loft', 'pile', 'tree', 'trees', 'ramp', 'beam'];
    const LONG = Array.from(INDEX.keys()).filter((w) => w.length >= 4 && !ALONE.includes(w)).sort((a, b) => b.length - a.length);

    /** The words of a name: "KitchenWall_02" → kitchen, wall. @param {string} name @returns {string[]} */
    const wordsOf = (name) => String(name || '').slice(0, 300).normalize('NFC').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').toLowerCase().split(/[^\p{L}]+/u).filter(Boolean).slice(0, 40);
    /** What a name says: the last word that is known, as the noun comes last ("wall lamp"). @param {string} name @returns {{cls: string, predefined: string, word: string}|null} */
    function byName(name) {
      const words = wordsOf(name);
      if (words.length > 1 && /^curtain$/.test(words[words.length - 2]) && words[words.length - 1] === 'wall') return { cls: 'IfcCurtainWall', predefined: '', word: 'curtain wall' };
      for (let i = words.length - 1; i >= 0; i--) {
        const hit = INDEX.has(words[i]) ? words[i] : LONG.find((w) => words[i].endsWith(w)) || (/.{3}tak$/.test(words[i]) ? 'tak' : undefined);
        if (hit) return Object.assign({ word: words[i] }, /** @type {any} */ (INDEX.get(hit)));
      }
      return null;
    }

    /**
     * The extent of points: the smallest rectangle round them in plan (by turns of 3°) and the height; metres with Z up.
     * @param {ArrayLike<number>} xyz @returns {{length: number, width: number, height: number, low: number}|null}
     */
    function extentOf(xyz) {
      const n = Math.floor(xyz.length / 3);
      if (!n) return null;
      let low = Infinity; let high = -Infinity;
      for (let i = 0; i < n; i++) { const z = xyz[i * 3 + 2]; if (z < low) low = z; if (z > high) high = z; }
      let best = null;
      const step = Math.max(1, Math.floor(n / 3000));
      for (let a = 0; a < 90; a += 3) {
        const c = Math.cos(a * Math.PI / 180); const s = Math.sin(a * Math.PI / 180);
        let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
        for (let i = 0; i < n; i += step) {
          const u = xyz[i * 3] * c + xyz[i * 3 + 1] * s; const v = xyz[i * 3 + 1] * c - xyz[i * 3] * s;
          if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v;
        }
        const w = Math.min(x1 - x0, y1 - y0); const l = Math.max(x1 - x0, y1 - y0);
        if (!best || w * l < best.width * best.length - 1e-12) best = { length: l, width: w };
      }
      return best && [low, high, best.length].every(Number.isFinite) ? { length: best.length, width: best.width, height: high - low, low } : null;
    }
    /** What a shape alone speaks for: a standing disc, a lying one, a standing bar and a lying one. @param {any} e extentOf @returns {string|null} */
    function byShape(e) {
      if (!e) return null;
      if (e.height >= 1.8 && e.height <= 12 && e.width <= 0.7 && e.length >= 1 && e.length >= 2.5 * e.width) return 'IfcWall';
      if (e.height >= 1.8 && e.length <= 1.2 && e.height >= 3 * e.length) return 'IfcColumn';
      if (e.height <= 0.7 && e.height > 0 && e.width >= 1.5 && e.width >= 4 * e.height) return 'IfcSlab';
      if (e.height <= 1.5 && e.height > 0 && e.width <= 0.7 && e.length >= 1.5 && e.length >= 4 * Math.max(e.width, e.height)) return 'IfcBeam';
      return null;
    }
    /**
     * The suggestion for a part. @param {{cls?: string, name?: string, materials?: Iterable<string>, extent?: any}} part
     * @returns {{cls: string, predefined: string, by: 'class'|'name'|'material'|'shape'|'none', word: string}}
     */
    function suggest(part) {
      const given = CLASSES.find((c) => c.toLowerCase() === String(part.cls || '').trim().toLowerCase());
      if (given) return { cls: given, predefined: '', by: 'class', word: '' };
      const named = byName(part.name || '');
      if (named) return Object.assign({ by: /** @type {'name'} */ ('name') }, named);
      // Materials that speak for different things say nothing certain, and the shape decides.
      const hits = Array.from(part.materials || [], byName).filter(Boolean);
      if (hits.length && hits.every((x) => x && hits[0] && x.cls === hits[0].cls)) return Object.assign({ by: /** @type {'material'} */ ('material') }, /** @type {any} */ (hits[0]));
      const shaped = byShape(part.extent);
      return { cls: shaped || PROXY, predefined: '', by: shaped ? 'shape' : 'none', word: '' };
    }
    /** A name without the number that tells its copies apart: "Vägg.003" → "Vägg". @param {string} name */
    const stemOf = (name) => String(name || '').replace(/[\s._:#-]*\(?\d+\)?$/, '').trim();
    /** The scale to metres a file without units most likely has, from its largest extent in its own numbers. @param {number} extent */
    const unitOf = (extent) => (extent >= 500 ? 0.001 : 1);
    return { CLASSES, PROXY, wordsOf, byName, extentOf, byShape, suggest, stemOf, unitOf };
  });
})();
