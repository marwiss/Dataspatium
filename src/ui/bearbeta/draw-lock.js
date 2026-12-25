// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The direction that Shift locks while a line or an area is drawn on a map (P-418), the same when a plan is edited
 * (ui/bearbeta/plan-edit) and in *Mät* (ui/bearbeta/plan-measure): steps of 15° from the last segment, for the first segment from
 * the edge it starts on, so that it runs parallel with the edge or square to it, else from north.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/draw-lock', [], () => {
    const STEP = Math.PI / 12;
    /** The corners of a shape being drawn, without the one that follows the pointer. @param {any} g its geometry, or null @returns {number[][]} */
    function fixed(g) {
      if (!g) return [];
      if (g.getType() === 'LineString') return g.getCoordinates().slice(0, -1);
      // Draw closes the ring at the pointer's first move: before that, as after a finger's tap, it is the corner and the pointer alone.
      if (g.getType() === 'Polygon') { const ring = g.getCoordinates()[0] || []; return ring.slice(0, ring.length === 2 ? 1 : -2); }
      return [];
    }
    /**
     * The direction of the edge that a corner lies on; at a corner of two the one nearest the pointer's direction in right angles.
     * Null when it lies on none. @param {any[]} sources vector sources @param {number[]} p @param {number} towards @param {number} tol map units
     * @returns {number|null}
     */
    function edgeDirection(sources, p, towards, tol) {
      let best = null; let least = Infinity;
      const seg = (a, b) => {
        const dx = b[0] - a[0]; const dy = b[1] - a[1]; const L = dx * dx + dy * dy;
        if (!L) return;
        const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L));
        if (Math.hypot(a[0] + u * dx - p[0], a[1] + u * dy - p[1]) > tol) return;
        const d = Math.atan2(dy, dx); const q = (towards - d) / (Math.PI / 2); const off = Math.abs(q - Math.round(q));
        if (off < least) { least = off; best = d; }
      };
      const walk = (cs) => { if (Array.isArray(cs[0]) && typeof cs[0][0] === 'number') for (let i = 1; i < cs.length; i++) seg(cs[i - 1], cs[i]); else if (Array.isArray(cs[0])) cs.forEach(walk); };
      for (const s of sources) s.forEachFeatureIntersectingExtent([p[0] - tol, p[1] - tol, p[0] + tol, p[1] + tol], (f) => { const g = f.getGeometry(); if (g && g.getCoordinates) walk(g.getCoordinates()); });
      return best;
    }
    /** Where the pointer's point lands with the direction locked. @param {number[][]} corners the fixed ones @param {number[]} at @param {any[]} sources @param {number} tol @returns {number[]} */
    function locked(corners, at, sources, tol) {
      const p = corners[corners.length - 1]; const before = corners.length > 1 ? corners[corners.length - 2] : null;
      if (!p) return at;
      const dx = at[0] - p[0]; const dy = at[1] - p[1];
      if (!dx && !dy) return at;
      const towards = Math.atan2(dy, dx);
      const edge = before ? null : edgeDirection(sources, p, towards, tol);
      const base = before ? Math.atan2(p[1] - before[1], p[0] - before[0]) : edge !== null ? edge : Math.PI / 2;
      const a = base + Math.round((towards - base) / STEP) * STEP;
      const along = dx * Math.cos(a) + dy * Math.sin(a);
      return [p[0] + along * Math.cos(a), p[1] + along * Math.sin(a)];
    }
    /**
     * The interaction that moves the event's point before Draw sees it, after Snap: add it between them.
     * @param {any} ol @param {{sketch: () => any, sources: () => any[]}} api the geometry being drawn, and the sources whose edges count
     */
    function interaction(ol, api) {
      return new ol.interaction.Interaction({ handleEvent: (e) => {
        const oe = e.originalEvent;
        if (!oe || !oe.shiftKey || !e.coordinate) return true;
        const corners = fixed(api.sketch());
        if (!corners.length) return true;
        e.coordinate = locked(corners, e.coordinate, api.sources(), 1.5 * e.map.getView().getResolution());
        e.pixel = e.map.getPixelFromCoordinate(e.coordinate);
        return true;
      } });
    }
    /**
     * A corner given by its coordinates. Draw compares pixels, and a map that has drawn no frame yet (just opened, or in a tab in the
     * background) has none: it draws one first. @param {any} map @param {any} draw OpenLayers' Draw @param {number[]} c
     */
    function append(map, draw, c) {
      if (!map.getPixelFromCoordinate(c)) map.renderSync();
      draw.appendCoordinates([c]);
      // From an area's third corner on Draw leaves the loose point at the corner before (its finishCoordinate_ is read a step late), and the area is
      // drawn and measured as if it went back there. The pointer's next move over the map takes the loose point along again (G465).
      const overlay = draw.getOverlay && draw.getOverlay().getSource();
      for (const f of overlay ? overlay.getFeatures() : []) {
        const g = f.getGeometry(); if (!g || g.getType() !== 'Polygon') continue;
        const ring = g.getCoordinates()[0]; const loose = ring && ring.length > 3 ? ring[ring.length - 2] : null;
        if (loose && (loose[0] !== c[0] || loose[1] !== c[1])) { ring[ring.length - 2] = c.slice(); g.setCoordinates([ring]); }
      }
    }
    /** Coarser than this (map units per pixel) a plot is a speck: a corner given exactly is zoomed in to. */
    const COARSE = 5;
    /** The map moved to the corners of the shape being drawn when the last one, given exactly, is outside it. @param {any} handle the map's @param {number[][]} corners */
    function show(handle, corners) {
      const v = handle.map.getView(); const size = handle.map.getSize(); const last = corners[corners.length - 1];
      const coarse = v.getResolution() > COARSE;
      if (!size || !size[0] || (!coarse && handle.ol.extent.containsCoordinate(v.calculateExtent(size), last))) return;
      if (corners.length === 1) { v.setCenter(last); if (coarse) v.setResolution(1); } else if (!coarse) v.fit(handle.ol.extent.boundingExtent(corners), { size, padding: [48, 48, 48, 48], minResolution: v.getResolution(), duration: 0 });
      handle.map.renderSync();
    }
    /** Whether a shape being drawn has corners enough to end: two for a line, three for an area. @param {any} g its geometry, or null */
    const enough = (g) => !!g && (g.getType() === 'LineString' ? fixed(g).length > 1 : g.getType() === 'Polygon' ? fixed(g).length > 2 : true);
    /**
     * The interaction that ends the shape with Enter, as in a model's drawing. @param {any} ol
     * @param {{sketch: () => any, finish: () => void}} api the geometry being drawn, and what ends it
     */
    function enter(ol, api) {
      return new ol.interaction.Interaction({ handleEvent: (e) => {
        if (e.type !== 'keydown' || !e.originalEvent || e.originalEvent.key !== 'Enter' || !enough(api.sketch())) return true;
        e.originalEvent.preventDefault(); api.finish();
        return false;
      } });
    }
    return { enough, enter, append, show, STEP, fixed, edgeDirection, locked, interaction };
  });
})();
