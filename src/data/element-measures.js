// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The measures a person asks for of an element (P-2398): how wide, how long, how high and how thick it is, in metres. Taken from
 * where the element says it best: a door's and a window's own OverallWidth and OverallHeight, then the shape as Form reads it
 * (data/shape-edit), then the file's quantities and properties by the names programs give them, in any of a few languages, and last
 * the height of the body drawn. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/element-measures', [], () => {
    const ORDER = ['width', 'length', 'height', 'thickness'];
    /** What programs call the measures in quantity sets and property sets. */
    const NAMES = {
      width: /^(overall)?(width|breite|bredd|bredde|largeur|breedte|leveys)$/, length: /^(length|länge|längd|lengde|længde|longueur|lengte|pituus)$/,
      height: /^(overall)?(height|höhe|höjd|høyde|højde|hauteur|hoogte|korkeus)$/, thickness: /^(thickness|dicke|stärke|tjocklek|tykkelse|épaisseur|dikte|paksuus)$/,
    };
    const UNITS = { m: 1, dm: 0.1, cm: 0.01, mm: 0.001 };
    /** The measures that say something of a class; of another, those its shape gives. @param {string} cls */
    const wanted = (cls) => (/^Ifc(Door|Window|Opening)/.test(cls) ? ['width', 'height'] : /^IfcWall/.test(cls) ? ['length', 'height', 'thickness'] : /^Ifc(Slab|Covering|Plate|Roof)/.test(cls) ? ['thickness'] : ['width', 'length', 'height', 'thickness']);
    /** A quantity's name as one of the measures: buildingSMART's width of a wall and of a slab is what a person calls the thickness; a slab's Depth is a side of its plan (G768). @param {string} cls @param {any} r */
    function keyOf(cls, r) {
      const name = String(r.name || '').trim().toLowerCase();
      const key = Object.keys(NAMES).find((k) => NAMES[/** @type {'width'} */ (k)].test(name)) || '';
      return key === 'width' && /^Ifc(Wall|Slab|Covering|Plate|Roof)/.test(cls) ? 'thickness' : key;
    }
    /**
     * @param {{cls: string, facts?: any, state?: any, values?: Array<{name: string, value: any, unit: string}>, box?: number|null}} x facts and state: the
     *   shape (data/ifc-shape, data/shape-edit); values: the quantities, then the properties; box: the height of the body drawn
     * @returns {Array<{key: string, value: number, from: string}>} in the order width, length, height, thickness; from: the name of the type whose layers give it
     */
    function of(x) {
      /** @type {Map<string, {value: number, from: string}>} */ const got = new Map(); const cls = String(x.cls || '');
      const put = (/** @type {string} */ key, /** @type {any} */ v, from = '') => { const n = Number(v); if (v !== null && v !== '' && ORDER.includes(key) && !got.has(key) && Number.isFinite(n) && n > 0) got.set(key, { value: Math.round(n * 1e6) / 1e6, from }); }; // to a thousandth of a millimetre: 2010 mm is 2.01 m, without what the conversion adds
      const f = x.facts; const s = x.state;
      if (f && f.overall) { put('width', f.overall.width); put('height', f.overall.height); }
      const type = f && f.layers && f.typeName ? String(f.typeName) : '';
      if (s && s.kind === 'wall') { put('length', Math.hypot(s.end[0] - s.start[0], s.end[1] - s.start[1])); put('height', s.height); put('thickness', s.thickness, type); }
      else if (s && s.kind === 'opening') { put('width', s.width); put('height', s.height); }
      else if (s && s.kind === 'slab') put('thickness', s.thickness, type);
      else if (s && s.kind === 'layer') put(s.label, s.thickness);
      else if (s && s.kind === 'prism') {
        put(s.label, s.depth, s.label === 'thickness' ? type : '');
        // A wall drawn as a box without its axis: the long side of its rectangle is its length, the short one its thickness.
        const z = s.sizes || {}; if (/^IfcWall/.test(cls) && s.label === 'height' && s.profile && s.profile.kind === 'rectangle' && z.x > 0 && z.y > 0) { put('length', Math.max(z.x, z.y)); put('thickness', Math.min(z.x, z.y), type); }
      }
      const say = wanted(cls);
      // A value named thickness goes first: a program's own Width of a slab may be a side of its plan.
      const named = (/** @type {any} */ r) => (NAMES.thickness.test(String(r.name || '').trim().toLowerCase()) ? 0 : 1);
      for (const r of [...(x.values || [])].sort((a, c) => named(a) - named(c))) { const key = keyOf(cls, r); const unit = UNITS[/** @type {'m'} */ (String(r.unit || '').trim())]; if (key && unit && typeof r.value === 'number') put(key, r.value * unit); }
      if (say.includes('height')) put('height', x.box);
      // The length of a column that stands straight up is its height: said once, as the height.
      const [long, high] = [got.get('length'), got.get('height')]; if (/^IfcColumn/.test(cls) && long && high && Math.abs(long.value - high.value) < 0.001) got.delete('length');
      return ORDER.filter((key) => got.has(key) && say.includes(key)).map((key) => Object.assign({ key }, /** @type {any} */ (got.get(key))));
    }
    return { of };
  });
})();
