// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A place pointed out in the model's view (P-679) for a panel that asks for one: in 3D on the element under the pointer, drawn to its
 * corners and edges, with the height there, or on the storey's own plane beside the elements; in plan on the storey's plane, drawn to
 * the lines of the plan. The snapping is the one the modelling tools are set to (Fästning), and Alt lets go of it. The outline of what
 * is to stand there follows the pointer. The pointer goes back to what had it when the place is given or Esc pressed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/point-out', ['ui/i18n', 'ui/bearbeta/model-tools'], (i18n, tools) => {
    const t = i18n.t;
    /** The step in metres a point that meets nothing falls on, as the tools begin with. */
    const GRID = 0.1;
    const mm = (v) => Math.round(v * 1000) / 1000 + 0;

    /**
     * The place under a point of the canvas, in the storey's plane; null when neither an element nor the plane is there.
     * @param {any} view the 3D view or the plan @param {{origin: number[], angle: number}} frame the storey's @param {number} x @param {number} y
     * @param {{on: boolean, kinds: Record<string, boolean>}} prefs
     * @returns {{at: number[], z: number|null, kind: string}|null} z: the height over the storey, null where the view shows none
     */
    function placeAt(view, frame, x, y, prefs) {
      if (view.snapIn3d) {
        const hit = view.snapIn3d(x, y, { snap: prefs.on });
        if (hit) { const q = tools.toStorey(frame, hit.at); return { at: q.map(mm), z: mm(hit.at[2] - frame.origin[2]), kind: hit.kind }; }
      }
      const hit = tools.onPlane(view.rayIfc(x, y), frame.origin[2]);
      if (!hit) return null;
      const beside = tools.onPlane(view.rayIfc(x + tools.REACH_PX, y), frame.origin[2]);
      const wide = beside ? Math.hypot(beside[0] - hit[0], beside[1] - hit[1]) : NaN;
      const reach = wide > 0 ? Math.min(5, Math.max(0.002, wide)) : tools.REACH;
      const near = prefs.on && view.snapNear ? view.snapNear(hit, reach, null, prefs.kinds) : null;
      const out = tools.snap(tools.toStorey(frame, hit), { grid: GRID, targets: near ? [{ at: tools.toStorey(frame, near.at), kind: near.kind }] : [], reach, off: !prefs.on, kinds: prefs.kinds });
      return { at: out.at.map(mm), z: view.snapIn3d ? 0 : null, kind: out.kind };
    }

    /**
     * @param {{view: () => any, frame: () => {origin: number[], angle: number}, outline: (at: number[]) => number[][], z: () => number,
     *   done: (place: {at: number[], z: number|null, kind: string}|null) => void, enter?: () => boolean}} options
     *   view: the view shown now, null without one; frame: the storey's; outline: the ring of what is to stand at a place, in the
     *   storey's plane; z: its height over the storey when the view gives none; done: the place given, or null when it was let go of;
     *   enter: what Enter does, false when it does nothing
     */
    function create(options) {
      let tool = null; let before = null; let toolIn = null;
      const prefs = (ev) => { const p = tools.snapPrefs(); return ev && ev.altKey ? Object.assign({}, p, { on: false }) : p; };
      /** Draws the outline at a place, with the name of what the point met. @param {any} view @param {{at: number[], z: number|null, kind?: string}|null} place */
      function show(view, place) {
        if (!view || !view.setSketch) return;
        if (!place) { view.setSketch(null); return; }
        const frame = options.frame(); const z = place.z === null ? options.z() : place.z; const world = (q) => tools.fromStorey(frame, q, z);
        const ring = options.outline(place.at);
        view.setSketch({ handles: [world(place.at)], lines: ring.length ? [ring.concat([ring[0]]).map(world)] : [], labels: place.kind && place.kind !== 'free' ? [{ at: world(place.at), text: t('model.edit.snap.kind.' + place.kind) }] : [] });
      }
      const picking = () => !!tool;
      /** Takes the pointer of the view shown now. @returns {boolean} false without a view */
      function start() {
        const view = options.view();
        if (!view || !view.setTool || !view.rayIfc) return false;
        if (tool && toolIn === view && view.tool() === tool) return true;
        before = view.tool ? view.tool() : null; toolIn = view;
        tool = {
          move: (x, y, ev) => show(view, placeAt(view, options.frame(), x, y, prefs(ev))),
          click: (x, y, ev) => { const place = placeAt(view, options.frame(), x, y, prefs(ev)); if (!place) return; stop(); options.done(place); },
          key: (ev) => { if (ev.key === 'Enter' && options.enter && options.enter()) { if (ev.preventDefault) ev.preventDefault(); return; } if (ev.key !== 'Escape') return; if (ev.preventDefault) ev.preventDefault(); stop(); options.done(null); },
        };
        view.setTool(tool);
        return true;
      }
      function stop() {
        if (tool && toolIn && (!toolIn.tool || toolIn.tool() === tool)) toolIn.setTool(before);
        tool = null; before = null; toolIn = null;
      }
      return { start, stop, picking, show: (place) => show(options.view(), place),
        /** Another view is shown, or the same drawn anew: the pointer is taken there when a place is being pointed out. */
        attach() { if (!tool) return; tool = null; before = null; toolIn = null; start(); } };
    }
    return { create, placeAt };
  });
})();
