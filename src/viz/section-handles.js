// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Handles on the section in the 3D view (P-357): one in the middle of each side of the section box, or one on each plane that stands
 * at another angle (from a viewpoint). Dragged, a handle moves its side along the side's own direction, to the point of that line
 * nearest the ray under the pointer; the arrow keys move it a tenth of a metre, with Shift a metre. A handle whose line points
 * straight at the eye cannot be dragged and is hidden. They look and hit as the other handles over the canvas (viz/model-handles,
 * tokens `--dm-handle-*`), and follow the section whoever changes it, since they are placed after each drawing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/section-handles', ['viz/model-draw', 'ui/i18n'], (draw, i18n) => {
    const t = i18n.t;
    /** The least width of the box, in metres, and the steps of the keys. */
    const LEAST = 0.05; const STEP = 0.1; const LONG = 1;
    /** Sine squared of the angle to the eye under which a line cannot be dragged along. */
    const ALONG = 0.02;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    /**
     * How far along a line (from `at`, in the direction `along`, of length one) it lies nearest a ray, or null when they are nearly
     * parallel. @param {number[]} at @param {number[]} along @param {{origin: number[], direction: number[]}} ray
     */
    function nearest(at, along, ray) {
      const b = dot(along, ray.direction); const d = 1 - b * b;
      if (d < ALONG) return null;
      const w = at.map((v, k) => v - ray.origin[k]);
      return (b * dot(ray.direction, w) - dot(along, w)) / d;
    }

    /**
     * @param {any} view the 3D view's handle @param {{bounds: {min: number[], max: number[]}, box?: () => any, range?: (turn: number) => {min: number[], max: number[]}, done?: () => void}} options
     *   bounds: the box a side starts from where nothing is cut, in the model's own coordinates; box: the box as it is where it may stand
     *   turned (viz/model-draw boxOfPlanes), and range: the bounds along turned axes; done: a side let go, or moved by a key
     * @returns {{shown: () => Array<{side: string, x: number, y: number}>, destroy: () => void}}
     */
    function create(view, options) {
      const canvas = /** @type {HTMLCanvasElement} */ (view.renderer.domElement);
      const { bounds } = options;
      const boxNow = () => (options.box ? options.box() : draw.boxOfPlanes(view.section(), bounds));
      const rangeOf = (/** @type {any} */ box) => (box.turn && options.range ? options.range(box.turn) : bounds);
      const layer = document.createElement('div');
      layer.className = 'dm-model-handles';
      layer.setAttribute('data-model-section-handles', '');
      /** @type {HTMLElement} */ (canvas.parentElement).appendChild(layer);
      /** @type {Map<string, HTMLButtonElement>} */ const marks = new Map();
      /** @type {{side: string, from: number, at: number[], along: number[], value: number, pointer: number, el: HTMLElement}|null} */ let drag = null;
      let gone = false;

      /** The sides now: name, the point the handle stands on, the direction it moves in, and where it is along that. */
      function sides() {
        const box = boxNow();
        if (box) {
          const back = -(box.turn || 0); const limits = rangeOf(box);
          const middle = [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2);
          return [0, 1, 2].flatMap((k) => ['from', 'to'].map((end) => {
            const value = end === 'from' ? box.min[k] : box.max[k];
            return { side: end + '-' + 'xyz'[k], at: draw.turnedTo(middle.map((v, i) => (i === k ? value : v)), back), along: draw.turnedTo([0, 1, 2].map((i) => (i === k ? 1 : 0)), back), value, low: limits.min[k], high: limits.max[k] };
          }));
        }
        const centre = [0, 1, 2].map((k) => (bounds.min[k] + bounds.max[k]) / 2);
        return view.section().map((c, i) => {
          const len = Math.hypot(...c.direction) || 1; const along = c.direction.map((v) => v / len);
          const off = dot(centre.map((v, k) => v - c.location[k]), along); const reach = Math.hypot(...bounds.max.map((v, k) => v - bounds.min[k])) / 2;
          return { side: 'plane-' + i, at: centre.map((v, k) => v - along[k] * off), along, value: -off, low: -reach, high: reach };
        });
      }
      /** Moves a side to a place along its line. @param {string} side @param {number} value */
      function move(side, value) {
        const planes = view.section(); const box = boxNow(); const [end, axis] = side.split('-');
        if (end === 'plane') {
          const s = sides().find((x) => x.side === side);
          if (!s) return;
          planes[Number(axis)].location = s.at.map((v, k) => v + s.along[k] * (value - s.value));
          view.setSection(planes);
          return;
        }
        if (!box) return;
        const k = 'xyz'.indexOf(axis); const limits = rangeOf(box); const margin = Math.max(1, (limits.max[k] - limits.min[k]) * 0.05);
        if (end === 'from') box.min[k] = Math.max(limits.min[k] - margin, Math.min(value, box.max[k] - LEAST));
        else box.max[k] = Math.min(limits.max[k] + margin, Math.max(value, box.min[k] + LEAST));
        view.setSection(draw.boxPlanes(box));
      }
      const local = (ev) => { const b = canvas.getBoundingClientRect(); return [ev.clientX - b.left, ev.clientY - b.top]; };
      function markFor(side) {
        let el = marks.get(side);
        if (el) return el;
        el = document.createElement('button');
        el.type = 'button';
        el.className = 'dm-model-handle';
        el.setAttribute('role', 'slider');
        el.setAttribute('data-model-section-handle', side);
        const [end, axis] = side.split('-');
        el.setAttribute('aria-label', end === 'plane' ? t('model.section.handle.plane', { n: Number(axis) + 1 }) : t('model.section.' + end, { axis: t('model.section.axis.' + axis) }));
        el.setAttribute('data-tip', t('model.section.handle.tip'));
        el.setAttribute('data-mid', '');
        el.addEventListener('pointerdown', onDown);
        el.addEventListener('keydown', onStep);
        layer.appendChild(el);
        marks.set(side, el);
        return el;
      }
      /** Places the handles where the sides are now. */
      function refresh() {
        if (gone) return;
        const now = sides(); const w = canvas.clientWidth; const h = canvas.clientHeight; const names = new Set(now.map((s) => s.side));
        for (const [side, el] of marks) if (!names.has(side)) { el.remove(); marks.delete(side); }
        for (const s of now) {
          const el = markFor(s.side); const cam = view.camera; const e = cam.matrixWorldInverse.elements; const v = draw.fromIfc(view.meshes.coordination, s.at);
          const ahead = e[2] * v[0] + e[6] * v[1] + e[10] * v[2] + e[14] < 0;
          const [x, y] = ahead ? view.screenOf(s.at) : [-1, -1];
          const held = !!drag && drag.side === s.side;
          el.hidden = !held && !(ahead && x >= 0 && y >= 0 && x <= w && y <= h && nearest(s.at, s.along, view.rayIfc(x, y)) !== null);
          el.style.left = `${Math.round(x)}px`; el.style.top = `${Math.round(y)}px`;
          el.setAttribute('aria-valuemin', s.low.toFixed(2)); el.setAttribute('aria-valuemax', s.high.toFixed(2)); el.setAttribute('aria-valuenow', s.value.toFixed(2));
          el.setAttribute('aria-valuetext', t('model.section.handle.value', { m: i18n.formatNumber(Math.round(s.value * 100) / 100) }));
        }
      }
      const stopView = view.onView(refresh);

      /** @param {PointerEvent} ev */
      function onDown(ev) {
        if (ev.button > 0 || drag) return;
        const el = /** @type {HTMLElement} */ (ev.currentTarget); const side = el.getAttribute('data-model-section-handle') || '';
        const s = sides().find((x) => x.side === side); const from = s ? nearest(s.at, s.along, view.rayIfc(...local(ev))) : null;
        if (!s || from === null) return;
        // The press is the handle's: the camera does not turn and nothing is chosen under it.
        ev.preventDefault(); ev.stopPropagation();
        drag = { side, from, at: s.at, along: s.along, value: s.value, pointer: ev.pointerId, el };
        try { el.setPointerCapture(ev.pointerId); } catch (_err) { /* a pointer of a test */ }
        el.focus({ preventScroll: true });
        for (const [type, fn] of LISTEN) window.addEventListener(type, fn, true);
      }
      /** @param {PointerEvent} ev */
      function onMove(ev) {
        if (!drag || ev.pointerId !== drag.pointer) return;
        ev.preventDefault(); ev.stopPropagation();
        const at = nearest(drag.at, drag.along, view.rayIfc(...local(ev)));
        if (at !== null) move(drag.side, drag.value + at - drag.from);
      }
      function release() {
        const d = drag; drag = null;
        for (const [type, fn] of LISTEN) window.removeEventListener(type, fn, true);
        if (d) { try { d.el.releasePointerCapture(d.pointer); } catch (_err) { /* released already */ } }
        return d;
      }
      /** @param {PointerEvent} ev */
      function onUp(ev) {
        if (!drag || ev.pointerId !== drag.pointer) return;
        ev.preventDefault(); ev.stopPropagation();
        release();
        if (options.done) options.done();
      }
      /** A pointer the browser took back, or Esc: the side goes back where it was. @param {any} ev */
      function cancel(ev) {
        if (!drag || (ev.type === 'keydown' ? ev.key !== 'Escape' : ev.pointerId !== drag.pointer)) return;
        if (ev.type === 'keydown') { ev.preventDefault(); ev.stopImmediatePropagation(); }
        giveUp();
      }
      function giveUp() { const d = release(); if (d) move(d.side, d.value); if (options.done) options.done(); }
      /** A second finger put down: the person zooms or moves the view, so what was dragged is where it was, and that finger does nothing more. @param {PointerEvent} ev */
      function onSecond(ev) {
        if (!drag || ev.pointerType !== 'touch' || ev.pointerId === drag.pointer) return;
        ev.preventDefault(); ev.stopPropagation(); giveUp();
      }
      /** @type {Array<[string, (ev: any) => void]>} */
      const LISTEN = [['pointerdown', onSecond], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', cancel], ['keydown', cancel]];
      /** @param {KeyboardEvent} ev */
      function onStep(ev) {
        const way = /^Arrow(Up|Right)$/.test(ev.key) ? 1 : /^Arrow(Down|Left)$/.test(ev.key) ? -1 : 0;
        const side = /** @type {HTMLElement} */ (ev.currentTarget).getAttribute('data-model-section-handle'); const s = sides().find((x) => x.side === side);
        if (!way || !s || drag) return;
        ev.preventDefault(); ev.stopPropagation();
        move(s.side, s.value + way * (ev.shiftKey ? LONG : STEP));
        if (options.done) options.done();
      }

      return {
        /** The handles shown, with their place on the canvas. */
        shown: () => Array.from(marks).filter(([, el]) => !el.hidden).map(([side, el]) => ({ side, x: parseFloat(el.style.left), y: parseFloat(el.style.top) })),
        destroy() { if (gone) return; release(); gone = true; stopView(); layer.remove(); marks.clear(); },
      };
    }
    return { create, nearest };
  });
})();
