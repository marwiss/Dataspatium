// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A way through the building over a storey in plan (P-913, P-914, analysis/ways): the line with a mark where it begins and one where it ends, a
 * ring where it goes on along a stair or by a lift to another storey, the lift with its word, and the narrowest point as a line across the way with its width. A storey
 * shows the parts of the way on its own floor.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-way', ['viz/ol', 'viz/theme'], (olMod, theme) => {
    /** A part of the way belongs to the storey whose floor is this near, metres. */
    const NEAR = 0.6;
    /**
     * What of a way a storey shows, in its own plane.
     * @param {{legs: Array<{floor: number, pts: number[][], comes?: string, goes?: string}>, narrow?: {floor: number, a: number[], b: number[]}|null, label?: string, lift?: string, places?: Array<{at: number[], z: number, text: string}>}|null} way `lift`: the word at a lift; `places`: those chosen, before there is a way
     * @param {{toPlan: (p: number[]) => number[], floor: number}} storey `floor` in the model's height
     * @returns {Array<{kind: 'line'|'start'|'end'|'stair'|'lift'|'narrow'|'label', pts: number[][], text?: string}>}
     */
    function itemsOf(way, storey) {
      const out = /** @type {any[]} */ ([]); if (!way) return out;
      const here = (z) => Math.abs(z - storey.floor) <= NEAR; const at = (p, z) => storey.toPlan([p[0], p[1], z]).slice(0, 2);
      const last = way.legs.length - 1;
      way.legs.forEach((l, i) => {
        if (!here(l.floor) || !l.pts.length) return;
        const pts = l.pts.map((p) => at(p, l.floor)); out.push({ kind: 'line', pts });
        const on = (how, p) => (how === 'lift' ? { kind: 'lift', pts: [p], text: way.lift || '' } : { kind: 'stair', pts: [p] });
        out.push(i ? on(l.comes, pts[0]) : { kind: 'start', pts: [pts[0]] }, i < last ? on(l.goes, pts[pts.length - 1]) : { kind: 'end', pts: [pts[pts.length - 1]] });
      });
      const n = way.narrow;
      if (n && here(n.floor)) out.push({ kind: 'narrow', pts: [at(n.a, n.floor), at(n.b, n.floor)], text: way.label || '' });
      for (const p of way.places || []) if (here(p.z)) out.push({ kind: 'label', pts: [at(p.at, p.z)], text: p.text });
      return out;
    }
    /** The layer of a plan view (viz/ol-storey), which goes with its map. @param {any} view @returns {Promise<{set: (items: any[]) => number}>} how many are drawn */
    async function create(view) {
      const ol = await olMod.drawer(); const tk = theme.tokens();
      const stroke = (color, width) => new ol.style.Stroke({ color, width, lineCap: 'round', lineJoin: 'round' }); const fill = (color) => new ol.style.Fill({ color });
      const dot = (radius, inner, edge) => new ol.style.Style({ image: new ol.style.Circle({ radius, fill: fill(inner), stroke: stroke(edge, 2) }) });
      const word = (text, color, offsetY) => new ol.style.Text({ text, offsetY, font: `600 13px ${tk.font}`, fill: fill(color), stroke: stroke(tk.background, 4), overflow: true });
      const styles = { line: [new ol.style.Style({ stroke: stroke(tk.background, 6) }), new ol.style.Style({ stroke: stroke(tk.accent, 3) })], start: dot(5, tk.background, tk.accent), end: dot(6, tk.accent, tk.background), stair: [dot(8, tk.background, tk.accent), dot(3, tk.accent, tk.accent)] };
      const styleOf = (ft) => {
        const x = ft.get('dmWay');
        if (x.kind === 'label') return new ol.style.Style({ image: new ol.style.Circle({ radius: 5, fill: fill(tk.background), stroke: stroke(tk.accent, 2) }), text: word(x.text, tk.text, -16) });
        if (x.kind === 'lift') return styles.stair.concat(new ol.style.Style({ text: word(x.text, tk.text, -18) }));
        if (x.kind === 'narrow') return [new ol.style.Style({ stroke: stroke(tk.background, 7) }), new ol.style.Style({ stroke: stroke(tk.warn, 4), text: word(x.text, tk.warn, -16) })];
        return styles[x.kind];
      };
      const source = new ol.source.Vector(); view.map.addLayer(new ol.layer.Vector({ source, style: styleOf, zIndex: 5, declutter: false }));
      return {
        set(items) {
          source.clear(true);
          source.addFeatures(items.map((x) => { const ft = new ol.Feature(x.pts.length > 1 ? new ol.geom.LineString(x.pts) : new ol.geom.Point(x.pts[0])); ft.set('dmWay', x); return ft; }));
          return items.length;
        },
      };
    }
    return { itemsOf, create };
  });
})();
