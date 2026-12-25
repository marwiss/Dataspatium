// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The installations' flow over a storey in plan (P-79, analysis/network-flow, as viz/model-flow shows it in 3D): a line through each
 * part with an arrowhead the way it flows, two where it flows both ways, a triangle in a ring where it goes up or down (its tip up when
 * it rises), and a mark at each open end. A storey shows its own parts and what passes between its floor and the next one's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-flow', ['viz/ol', 'viz/theme'], (olMod, theme) => {
    /** A part whose ends lie nearer each other than this in plan, metres, goes up or down there. */
    const PLUMB = 0.02;
    /** A line shorter than this on the screen, pixels, has no head. */
    const LEAST = 18;

    /**
     * What of a flow a storey shows, in its own plane. @param {{arrows: any[], open: any[]}|null} flow network-flow's
     * @param {{toPlan: (p: number[]) => number[], from: number, to: number, drawn: Set<number>}} storey `from`, `to`: its floor and the
     *   next one's, in the model's height; `drawn`: the parts the plan draws, which show whatever their height
     * @returns {{arrows: Array<{a: number[], b: number[], both: boolean, rises: number}>, open: number[][]}} `rises` 1 up, -1 down, 0 along the plan
     */
    function itemsOf(flow, storey) {
      const has = (id, low, high) => storey.drawn.has(id) || (low < storey.to && high >= storey.from);
      const arrows = ((flow && flow.arrows) || []).filter((x) => has(x.id, Math.min(x.from[2], x.to[2]), Math.max(x.from[2], x.to[2]))).map((x) => {
        const a = storey.toPlan(x.from); const b = storey.toPlan(x.to);
        const plumb = Math.hypot(b[0] - a[0], b[1] - a[1]) < PLUMB;
        return { a, b, both: !!x.both, rises: plumb ? Math.sign(x.to[2] - x.from[2]) : 0 };
      });
      const open = ((flow && flow.open) || []).filter((x) => has(x.owner && x.owner.id, x.at[2], x.at[2])).map((x) => storey.toPlan(x.at));
      return { arrows, open };
    }

    /** The layer of a plan view (viz/ol-storey), which goes with its map. @param {any} view @returns {Promise<{set: (items: ReturnType<typeof itemsOf>) => number[]}>} the numbers of arrows and of open ends drawn */
    async function create(view) {
      const ol = await olMod.drawer(); const tk = theme.tokens();
      const fill = new ol.style.Fill({ color: tk.accent });
      const line = new ol.style.Style({ stroke: new ol.style.Stroke({ color: tk.accent, width: 2 }) });
      /** @param {number[]} at @param {number} turn clockwise from the plan's up */
      const head = (at, turn, radius = 7) => new ol.style.Style({ geometry: new ol.geom.Point(at), image: new ol.style.RegularShape({ points: 3, radius, rotation: turn, rotateWithView: true, fill }) });
      const ring = new ol.style.Style({ image: new ol.style.Circle({ radius: 9, stroke: new ol.style.Stroke({ color: tk.accent, width: 2 }), fill: new ol.style.Fill({ color: tk.background }) }) });
      const end = new ol.style.Style({ image: new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color: tk.warn }), stroke: new ol.style.Stroke({ color: tk.background, width: 1 }) }) });
      function styleOf(ft, resolution) {
        const x = ft.get('dmFlow');
        if (!x) return end;
        // Up and down stay so on the screen, however the plan is turned.
        const flat = (up) => new ol.style.Style({ image: new ol.style.RegularShape({ points: 3, radius: x.both ? 4 : 6, displacement: [0, x.both ? (up ? 4 : -4) : 0], rotation: up ? 0 : Math.PI, fill }) });
        if (x.rises) return [ring].concat(x.both ? [flat(true), flat(false)] : [flat(x.rises > 0)]);
        const d = [x.b[0] - x.a[0], x.b[1] - x.a[1]];
        if (Math.hypot(d[0], d[1]) / resolution < LEAST) return line;
        const at = (k) => [x.a[0] + d[0] * k, x.a[1] + d[1] * k]; const turn = Math.atan2(d[0], d[1]);
        return x.both ? [line, head(at(0.75), turn), head(at(0.25), turn + Math.PI)] : [line, head(at(0.5), turn)];
      }
      const source = new ol.source.Vector();
      view.map.addLayer(new ol.layer.Vector({ source, style: styleOf, zIndex: 4 }));
      return {
        set(items) {
          source.clear(true);
          source.addFeatures(items.arrows.map((x) => { const ft = new ol.Feature(x.rises ? new ol.geom.Point(x.a) : new ol.geom.LineString([x.a, x.b])); ft.set('dmFlow', x); return ft; })
            .concat(items.open.map((p) => new ol.Feature(new ol.geom.Point(p)))));
          return [items.arrows.length, items.open.length];
        },
      };
    }
    return { itemsOf, create };
  });
})();
