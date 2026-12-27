// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Handles in the 3D view (G7): the one element chosen whose axis the storey's plan holds (a wall; data/ifc-step `plan`) gets a
 * handle at each end of its axis, on the storey's plane, as viz/ol-storey draws them in plan. A handle is a small square over the
 * canvas (tokens `--dm-handle-*`; the area that takes the pointer is 44 px in the narrow layouts). Pressed, the end is handed to the
 * modelling tools (`grab`: Ändpunkter with that end taken, ui/bearbeta/model-tools); dragged, the pointer goes to the tool in use
 * (the view's `tool()`), so that the tools' own snapping in 3D (the storey's axes, outlines and grid as viz/plan-snap reads them,
 * and the grid's step), their mark and their temporary dimension follow it and their sketch draws the line from the end that stays;
 * let go, the tool takes the point as a click and makes the step the plan's drag makes (`edit_element` with the end's new place in
 * the storey's plane). Esc or a cancelled pointer lets go without a step. A press let go where it was leaves the end grabbed, as in
 * plan, so that the next click, typed length or snapped point places it. Enter or Space on a handle grabs it from the keyboard.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-handles', ['viz/model-draw', 'viz/ol-storey', 'ui/i18n'], (draw, olStorey, i18n) => {
    const t = i18n.t;
    /** How far (pixels) the pointer must move before a press on a handle is a drag. */
    const DRAG_PX = 3;
    /** The plans' axes by element id, per plan read. @type {WeakMap<any, Map<number, {storey: any, axis: number[][]}>>} */
    const indexes = new WeakMap();

    /**
     * The element's axis and its storey in a plan as data/ifc-step reads it, or null. @param {any} read @param {number} id
     * @returns {{storey: any, axis: number[][], fixed: boolean}|null}
     */
    function axisIn(read, id) {
      if (!read || typeof read !== 'object') return null;
      let index = indexes.get(read);
      if (!index) {
        index = new Map();
        for (const st of (read.storeys || []).concat(read.facilities || [])) {
          for (const a of st.axes || []) if (Array.isArray(a.pts) && a.pts.length >= 2 && !index.has(Number(a.id))) index.set(Number(a.id), { storey: st, axis: a.pts.map((q) => [Number(q[0]), Number(q[1])]), fixed: !!a.fixed });
        }
        indexes.set(read, index);
      }
      return index.get(Number(id)) || null;
    }
    /** The plans' elements by id, per plan read (elementIn). @type {WeakMap<any, Map<number, any>>} */
    const elements = new WeakMap();
    /**
     * An element as a plan read by data/ifc-step holds it, for the tools' own buttons in 3D (F604 a): its storey, IFC class, axis,
     * the outer ring of its largest outline (without the closing corner) and whether it is a part of a whole; null when the plan has
     * none of it. @param {any} read @param {number} id
     * @returns {{storey: any, type: string, axis: number[][]|null, fixed: boolean, outline: number[][]|null, whole: boolean}|null}
     */
    function elementIn(read, id) {
      if (!read || typeof read !== 'object') return null;
      let index = elements.get(read);
      if (!index) {
        index = new Map();
        const area = (r) => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
        const at = (st, x) => { const k = Number(x.id); if (!index.has(k)) index.set(k, { storey: st, type: String(x.type || ''), axis: null, fixed: false, outline: null, size: -1, whole: false }); return index.get(k); };
        for (const st of (read.storeys || []).concat(read.facilities || [])) {
          for (const a of st.axes || []) if (Array.isArray(a.pts) && a.pts.length >= 2) { const e = at(st, a); if (!e.axis) { e.axis = a.pts.map((q) => [Number(q[0]), Number(q[1])]); e.fixed = !!a.fixed; } if (a.whole !== undefined && a.whole !== null) e.whole = true; }
          for (const o of st.outlines || []) {
            const ring = Array.isArray(o.rings) && Array.isArray(o.rings[0]) ? o.rings[0].map((q) => [Number(q[0]), Number(q[1])]) : null;
            if (!ring) continue;
            const e = at(st, o);
            if (o.whole !== undefined && o.whole !== null) e.whole = true;
            const n = ring.length;
            if (n > 1 && ring[0][0] === ring[n - 1][0] && ring[0][1] === ring[n - 1][1]) ring.pop();
            const a = area(ring);
            if (ring.length >= 3 && a > e.size) { e.outline = ring; e.size = a; }
          }
        }
        elements.set(read, index);
      }
      const e = index.get(Number(id));
      return e ? { storey: e.storey, type: e.type, axis: e.axis, fixed: e.fixed, outline: e.outline, whole: e.whole } : null;
    }

    /**
     * Handles on a 3D view (viz/model-draw's handle).
     * @param {any} view the 3D view's handle: `renderer`, `meshes`, `onView`, `marked`, `screenOf`, `tool`
     * @param {{plan: () => any, grab: (id: number, end: string, at: {storey: any, axis: number[][]}) => void, done?: (how: string) => void}} options
     *   plan: the storeys' plans as data/ifc-step reads them (null while unread: no handles); grab: a handle pressed, its element, its
     *   end ('start' or 'end') and its storey and axis in the storey's plane, for the tools to take; done: the drag over, 'placed'
     *   (let go after a drag, the tool had the point), 'cancelled' (Esc) or 'held' (let go where it was: the end stays grabbed)
     * @returns {{refresh: () => void, shown: () => Array<{id: number, end: string, x: number, y: number}>, dragging: () => boolean, destroy: () => void}}
     */
    function create(view, options) {
      const canvas = /** @type {HTMLCanvasElement} */ (view.renderer.domElement);
      const host = /** @type {HTMLElement} */ (canvas.parentElement);
      const layer = document.createElement('div');
      layer.className = 'dm-model-handles';
      layer.setAttribute('data-model-handles', '');
      host.appendChild(layer);
      /** @type {Array<{el: HTMLButtonElement, end: string}>} */
      const marks = ['start', 'end'].map((end) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'dm-model-handle';
        el.setAttribute('data-model-handle', end);
        el.setAttribute('aria-label', t('model.handle.' + end));
        el.setAttribute('data-tip', t('model.handle.tip'));
        el.hidden = true;
        layer.appendChild(el);
        return { el, end };
      });
      /** The element whose handles are shown, its storey and its axis; null with none. @type {{id: number, storey: any, axis: number[][]}|null} */
      let shownFor = null;
      /** The drag going on. @type {{id: number, end: string, at: {storey: any, axis: number[][]}, x0: number, y0: number, moved: boolean, el: HTMLElement, pointer: number}|null} */
      let drag = null;
      let gone = false;

      /** A point of the canvas from a pointer event, in CSS pixels from its top left. @param {{clientX: number, clientY: number}} ev */
      const local = (ev) => { const box = canvas.getBoundingClientRect(); return [ev.clientX - box.left, ev.clientY - box.top]; };
      /** The event the tools take: the canvas as its target (the snap's mark is placed from it) and the keys held. @param {any} ev */
      const toolEvent = (ev) => ({ target: canvas, clientX: ev.clientX, clientY: ev.clientY, shiftKey: !!ev.shiftKey, ctrlKey: !!ev.ctrlKey, altKey: !!ev.altKey, metaKey: !!ev.metaKey });
      const toolNow = () => (view.tool ? view.tool() : null);

      /** Where a point of the storey's plane is on the canvas, or null when it is behind the camera or outside the canvas. */
      function pixelOf(storey, q) {
        const px = ahead(view, olStorey.toWorld(olStorey.frameOf(storey), q));
        const w = canvas.clientWidth; const h = canvas.clientHeight;
        return px && px[0] >= 0 && px[1] >= 0 && px[0] <= w && px[1] <= h ? px : null;
      }
      /**
       * Shows the handles of the one element chosen, where its ends are now; none while a tool takes the clicks, with more or fewer
       * than one chosen, or no axis read for it. While a handle is dragged they stay in place but unseen (the tools' sketch draws the
       * ends then), so that the handle pressed keeps the pointer.
       */
      function refresh() {
        if (gone) return;
        layer.toggleAttribute('data-dragging', !!drag);
        if (drag) return;
        const marked = view.marked ? view.marked() : [];
        const read = !toolNow() && marked.length === 1 ? axisIn(options.plan(), marked[0]) : null;
        // A wall whose body the core cannot change in place (data/ifc-step `fixed`) has no ends to drag.
        const found = read && !read.fixed ? read : null;
        shownFor = found ? { id: Number(marked[0]), storey: found.storey, axis: found.axis } : null;
        for (const m of marks) {
          const q = shownFor ? (m.end === 'start' ? shownFor.axis[0] : shownFor.axis[shownFor.axis.length - 1]) : null;
          const px = q ? pixelOf(shownFor.storey, q) : null;
          m.el.hidden = !px;
          if (px) { m.el.style.left = `${Math.round(px[0])}px`; m.el.style.top = `${Math.round(px[1])}px`; }
        }
      }
      const stopView = view.onView(() => refresh());

      /** The drag ends: the pointer and the keys go back to the view. */
      function release() {
        const d = drag;
        drag = null;
        for (const [type, fn] of LISTEN) window.removeEventListener(type, fn, true);
        if (d) { try { d.el.releasePointerCapture(d.pointer); } catch (_err) { /* a pointer of a test, or released already */ } }
        return d;
      }
      /** Hands an end to the tools. @param {{id: number, storey: any, axis: number[][]}} on @param {string} end */
      function grab(on, end) { options.grab(on.id, end, { storey: on.storey, axis: on.axis.map((q) => q.slice()) }); }
      /** @param {PointerEvent} ev */
      function onDown(ev) {
        if (ev.button > 0 || !shownFor || drag) return;
        const m = marks.find((x) => x.el === ev.currentTarget);
        if (!m) return;
        // The press is the handle's: the camera does not turn, and the view does not choose under it.
        ev.preventDefault(); ev.stopPropagation();
        const on = shownFor;
        drag = { id: on.id, end: m.end, at: { storey: on.storey, axis: on.axis }, x0: ev.clientX, y0: ev.clientY, moved: false, el: m.el, pointer: ev.pointerId };
        try { m.el.setPointerCapture(ev.pointerId); } catch (_err) { /* a pointer of a test */ }
        // The canvas keeps the keys, so that a length typed during the drag goes to the tool as after a click (G5).
        canvas.focus({ preventScroll: true });
        // The window takes the pointer and the keys until the drag ends, ahead of the view's own listeners.
        for (const [type, fn] of LISTEN) window.addEventListener(type, fn, true);
        grab(on, m.end);
        refresh();
      }
      /** @param {PointerEvent} ev */
      function onMove(ev) {
        if (!drag || ev.pointerId !== drag.pointer) return;
        ev.preventDefault(); ev.stopPropagation();
        if (!drag.moved && Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) <= DRAG_PX) return;
        drag.moved = true;
        const tool = toolNow();
        if (tool && tool.move) tool.move(...local(ev), toolEvent(ev));
      }
      /** @param {PointerEvent} ev */
      function onUp(ev) {
        if (!drag || ev.pointerId !== drag.pointer) return;
        ev.preventDefault(); ev.stopPropagation();
        const d = release();
        const tool = toolNow();
        if (d && d.moved && tool) tool.click(...local(ev), toolEvent(ev));
        if (options.done) options.done(d && d.moved ? 'placed' : 'held');
        refresh();
      }
      /** Esc or a pointer the browser took back: the drag ends without a step. @param {any} [ev] */
      function cancel(ev) {
        if (!drag || (ev && ev.type === 'pointercancel' && ev.pointerId !== drag.pointer)) return;
        release();
        if (options.done) options.done('cancelled');
        refresh();
      }
      /** A second finger put down: the person zooms or moves the view, so what was dragged is where it was, and that finger does nothing more. @param {PointerEvent} ev */
      function onSecond(ev) {
        if (!drag || ev.pointerType !== 'touch' || ev.pointerId === drag.pointer) return;
        ev.preventDefault(); ev.stopPropagation(); cancel();
      }
      /** @param {KeyboardEvent} ev */
      function onKey(ev) {
        if (ev.key !== 'Escape' || !drag) return;
        ev.preventDefault(); ev.stopImmediatePropagation();
        cancel();
      }
      /** Enter or Space on a handle (a click with no pointer): the end grabbed, the next point places it. @param {MouseEvent} ev */
      function onClick(ev) {
        if (ev.detail !== 0 || !shownFor || drag) return;
        const m = marks.find((x) => x.el === ev.currentTarget);
        if (!m) return;
        ev.preventDefault();
        grab(shownFor, m.end);
        canvas.focus({ preventScroll: true });
        refresh();
      }
      /** The listeners on the window during a drag. @type {Array<[string, (ev: any) => void]>} */
      const LISTEN = [['pointerdown', onSecond], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', cancel], ['keydown', onKey]];
      for (const m of marks) {
        m.el.addEventListener('pointerdown', onDown);
        m.el.addEventListener('click', onClick);
      }

      /** The handles shown, with their element, their end and their place on the canvas (tests). */
      const shown = () => marks.filter((m) => !m.el.hidden && shownFor).map((m) => ({ id: /** @type {any} */ (shownFor).id, end: m.end, x: parseFloat(m.el.style.left), y: parseFloat(m.el.style.top) }));
      function destroy() {
        if (gone) return;
        release();
        gone = true;
        stopView();
        layer.remove();
      }
      return { refresh, shown, dragging: () => !!drag, destroy };
    }
    /** Where a point of the model is on a view, in pixels, also outside its canvas; null behind the camera. @param {any} view @param {number[]} p @returns {number[]|null} */
    function ahead(view, p) {
      const cam = view.camera;
      if (cam && cam.matrixWorldInverse) {
        // In front of the camera: the point's depth in the camera's space is negative (the camera looks down its own -Z).
        const v = draw.fromIfc(view.meshes.coordination, p); const e = cam.matrixWorldInverse.elements;
        if (e[2] * v[0] + e[6] * v[1] + e[10] * v[2] + e[14] >= 0) return null;
      }
      const px = view.screenOf(p);
      return px && Number.isFinite(px[0]) && Number.isFinite(px[1]) ? px : null;
    }
    return { create, axisIn, elementIn, ahead };
  });
})();
