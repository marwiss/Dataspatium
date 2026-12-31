// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Redigera form i 3D (P-72): the handles of the element chosen, over the 3D view's canvas as viz/model-handles draws a wall's ends,
 * where data/shape-edit (or data/curtain-grid) puts them. A handle runs along its own line (a height, a thickness, a depth) or, a
 * corner, in its plane. Dragged, it takes the corners and edges of the other elements under the pointer and else the grid's step
 * (Alt: neither; Shift keeps a corner to one of the plane's axes), the shape is sketched over the model with its measure, and let
 * go it becomes one change; Esc lets go without one. A press without a drag, Enter, or a digit typed during a drag opens a field for
 * the exact measure (a corner's two). The arrow keys move the handle in focus by a centimetre, with Shift ten: Enter makes the
 * change, Esc or leaving the handle does not; Delete takes away a corner, or a line of a grid. Handles that would lie on each other
 * on the screen are moved apart (apart, P-846), under a finger so far that their areas do not share a place, and a press takes the nearest one.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/shape-handles', ['ui/base', 'viz/model-draw', 'data/shape-edit'], (base, draw, shapes) => {
    const { h, t, i18n } = base;
    const DRAG_PX = 3;
    /** The arrow keys' step in metres. */
    const NUDGE = 0.01;
    /** The least distance in pixels between two handles on the screen, or the handle's own area where that is smaller. */
    const APART = 24;
    /**
     * Where the handles stand on the screen so that none lies on another. A corner stands where it is, and of two on each other the
     * first is shown. A handle along a line slides across its line (along the face or the grid's line it moves), else along it, to
     * the nearest free place; a side's middle too near another is not shown. Under a finger the areas are larger than that distance:
     * then a corner whose area lies on another's moves outwards, away from the shape, as far as it needs (P-2470), and is dragged from there.
     * @param {Array<{px: number[]|null, dir?: number[]|null, corner?: boolean, mid?: boolean, keep?: boolean}>} list each handle's own
     *   place, its line's direction on the screen (a corner's: outwards from the shape), and whether it must be shown (in focus)
     * @param {number} min @param {number[]} size the canvas @param {number} [touch] the area that takes the pointer, square, which no two share while there is room @returns {Array<number[]|null>}
     */
    function apart(list, min, size, touch = min) {
      const out = list.map(() => /** @type {number[]|null} */ (null)); const taken = []; const homes = /** @type {number[][]} */ ([]); const finger = touch > min;
      const inside = (p) => p[0] >= 0 && p[1] >= 0 && p[0] <= size[0] && p[1] <= size[1];
      const free = (p) => inside(p) && taken.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= min - 0.01);
      const clear = (p) => (finger ? inside(p) && taken.every((q) => Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])) >= touch - 0.01) : free(p));
      const rank = (x) => (x.mid ? 2 : x.corner ? 0 : 1);
      for (const i of list.map((_x, k) => k).sort((a, b) => rank(list[a]) - rank(list[b]) || a - b)) {
        const x = list[i]; const px = x.px; if (!px) continue;
        const slides = !x.corner && !x.mid; const own = slides ? touch : min;
        let at = clear(px) ? px : null;
        if (!at && slides) {
          const [u, v] = x.dir || [0, 1]; const ways = [[-v, u], [v, -u], [u, v], [-u, -v]];
          for (let d = own / 2; !at && d <= own * 4; d += own / 2) { const way = ways.find((w) => clear([px[0] + w[0] * d, px[1] + w[1] * d])); if (way) at = [px[0] + way[0] * d, px[1] + way[1] * d]; }
        }
        // Two corners on each other are one to the eye: the first is shown.
        if (!at && x.corner && homes.every((q) => Math.hypot(px[0] - q[0], px[1] - q[1]) >= min - 0.01)) {
          const w = finger && x.dir; for (let d = touch / 8; w && !at && d <= touch * 1.5; d += touch / 8) { const p = [px[0] + w[0] * d, px[1] + w[1] * d]; if (clear(p)) at = p; }
          if (!at && free(px)) at = px;
        }
        if (!at && x.keep) at = px;
        if (at) { out[i] = at; taken.push(at); if (x.corner) homes.push(px); }
      }
      return out;
    }
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace('\u2212', '-').replace(',', '.'); return /^[-+]?\d*\.?\d+$/.test(x) ? Number(x) : NaN; };
    const said = (v) => i18n.formatNumber(Math.round(v * 1000) / 1000, { useGrouping: false, maximumFractionDigits: 3 });

    /**
     * @param {any} view the 3D view (viz/model-draw's handle)
     * @param {{handles: () => any[], moved: (key: string, d: any) => any, lines: (next: any) => number[][][], drawn?: () => number[][][], commit: (next: any) => void,
     *   remove?: (key: string) => any, snapping?: () => {on: boolean, step: number}, element: () => number[], label: (handle: any) => string, name: (handle: any) => string, value?: (next: any, handle: any, d: number) => number, note?: (next: any) => string}} o
     *   handles: the handles now; moved: the shape with one dragged; lines: a shape's sketch; drawn: the sketch while nothing is dragged
     *   (changes not yet in the model shown); commit: the change made; remove: the shape without a corner (null: it cannot go);
     *   note: what is said beside the measure while it is dragged, such as that the shape cannot be made;
     *   element: the ids that are the shape itself, never snapped to; label: the measure a handle changes; name: the handle's own name
     */
    function create(view, o) {
      const canvas = /** @type {HTMLCanvasElement} */ (view.renderer.domElement);
      const layer = h('div', { class: 'dm-model-handles', role: 'group', 'aria-label': t('model.edit.tool.shape'), 'data-shape-handles': '' });
      /** @type {HTMLElement} */ (canvas.parentElement).appendChild(layer);
      /** @type {Array<{el: HTMLElement, at: any, off?: number[]}>} */ let marks = [];
      /** @type {{at: any, x0: number, y0: number, moved: boolean, next: any, el: HTMLElement, pointer: number, off: number[]}|null} */ let drag = null;
      /** The arrow keys' change waiting for Enter. @type {{key: string, d: any, next: any}|null} */ let nudge = null;
      /** @type {HTMLElement|null} */ let field = null;
      let gone = false;

      const pixelOf = (p) => {
        const cam = view.camera;
        if (cam && cam.matrixWorldInverse) {
          const v = draw.fromIfc(view.meshes.coordination, p); const e = cam.matrixWorldInverse.elements;
          if (e[2] * v[0] + e[6] * v[1] + e[10] * v[2] + e[14] >= 0) return null;
        }
        const q = view.screenOf(p);
        return q && Number.isFinite(q[0]) && Number.isFinite(q[1]) && q[0] >= 0 && q[1] >= 0 && q[0] <= canvas.clientWidth && q[1] <= canvas.clientHeight ? q : null;
      };
      /** A modelling tool has the view's sketch. */
      const busy = () => !!(view.tool && view.tool());
      /** The direction on the screen of a handle's line, null when it points at the eye. @param {any} at @param {number[]} px */
      function wayOf(at, px) {
        if (!at.axis) return null;
        const q = view.screenOf(at.at.map((v, i) => v + at.axis[i] * 0.1)); const d = q ? [q[0] - px[0], q[1] - px[1]] : [0, 0]; const n = Math.hypot(d[0], d[1]);
        return n > 0.01 && Number.isFinite(n) ? [d[0] / n, d[1] / n] : null;
      }
      /** Places the marks where the view shows them now, apart from each other. */
      function place() {
        const own = marks.map((m) => pixelOf(m.at.at)); const seen = own.filter(Boolean); const mid = [0, 1].map((k) => seen.reduce((sum, p) => sum + p[k], 0) / (seen.length || 1));
        /** Away from the middle of the shape on the screen. @param {number[]} px */
        const outwards = (px) => { const d = [px[0] - mid[0], px[1] - mid[1]]; const n = Math.hypot(d[0], d[1]); return n > 1 ? [d[0] / n, d[1] / n] : null; };
        const area = marks.reduce((n, m) => Math.max(n, m.el.offsetWidth), 0) || APART;
        const at = apart(marks.map((m, i) => ({ px: own[i], dir: own[i] && (m.at.axis ? wayOf(m.at, own[i]) : outwards(own[i])), corner: !m.at.axis && !m.at.mid, mid: !!m.at.mid, keep: m.el === document.activeElement || !!(drag && drag.el === m.el) })), Math.min(APART, area), [canvas.clientWidth, canvas.clientHeight], area);
        for (const [i, m] of marks.entries()) {
          const px = at[i];
          m.off = px ? [px[0] - own[i][0], px[1] - own[i][1]] : [0, 0];
          m.el.hidden = !px && !(drag && drag.el === m.el);
          if (px) { m.el.style.left = `${Math.round(px[0])}px`; m.el.style.top = `${Math.round(px[1])}px`; }
        }
      }
      /** The handles drawn anew from the shape; the one in focus keeps it. */
      function refresh() {
        if (gone || drag) return;
        const focus = marks.find((m) => m.el === document.activeElement);
        closeField(); nudge = null;
        marks = o.handles().map((at) => {
          const el = h('button', { type: 'button', class: 'dm-model-handle', 'aria-label': o.name(at), 'data-tip': t(at.axis ? 'model.shape.handle.tip' : at.mid ? 'model.shape.mid.tip' : 'model.shape.corner.tip', { name: o.name(at) }), 'data-shape-handle': at.key, 'data-mid': at.mid ? '' : null });
          el.addEventListener('pointerdown', onDown);
          el.addEventListener('click', (ev) => { if (ev.detail === 0) openField(at); });
          el.addEventListener('keydown', onHandleKey);
          el.addEventListener('blur', () => { if (nudge && nudge.key === at.key && !drag) { nudge = null; idle(); } });
          return { el, at };
        });
        layer.replaceChildren(...marks.map((m) => m.el));
        place(); idle();
        const again = focus && marks.find((m) => m.at.key === focus.at.key);
        if (again) again.el.focus({ preventScroll: true });
      }
      /** The sketch while nothing is dragged. */
      function idle() { if (!gone && !busy()) view.setSketch({ lines: o.drawn ? o.drawn() : [] }); }
      /** Sketches the shape with a handle at d. */
      function show(at, d) {
        const next = o.moved(at.key, d);
        const p = at.axis ? at.at.map((v, i) => v + at.axis[i] * d) : at.plane.o.map((v, i) => v + at.plane.x[i] * d[0] + at.plane.y[i] * d[1]);
        const note = o.note ? o.note(next) : '';
        view.setSketch({ lines: o.lines(next), handles: [p], labels: [{ at: p, text: (at.axis ? said(valueIn(next, at, d)) + ' m' : `${said(d[0])}; ${said(d[1])}`) + (note ? ' · ' + note : '') }] });
        return next;
      }
      /** The measure in the shape made, which stops at its smallest value or at the wall's end; what was asked for a corner. */
      const valueIn = (next, at, d) => { if (o.value) return o.value(next, at, d); const v = next && (at.field in next ? next[at.field] : next.sizes && next.sizes[at.field]); return typeof v === 'number' ? v : at.value + at.gain * d; };

      /** Where a pointer event drags a handle to: snapped, or by the grid's step. @param {any} at @param {any} ev @param {number[]} off how far the handle stands from its own place */
      function dragged(at, ev, off) {
        const box = canvas.getBoundingClientRect(); const x = ev.clientX - box.left; const y = ev.clientY - box.top;
        const snap = o.snapping ? o.snapping() : { on: true, step: 0.1 };
        const hit = snap.on && !ev.altKey && view.snapIn3d ? view.snapIn3d(x, y, { snap: true }) : null;
        const taken = !!hit && (hit.kind === 'corner' || hit.kind === 'edge') && !o.element().includes(Number(hit.id));
        const ray = view.rayIfc(x - off[0], y - off[1]);
        let d = taken ? shapes.dragTo(at, hit.at) : at.axis ? shapes.onAxis(at, ray) : shapes.onPlane(at, ray);
        if (d === null) return null;
        const step = ev.altKey ? 0.001 : snap.step || 0.1; const even = (v) => Math.round(v / step) * step;
        if (at.axis) return taken || !at.gain ? d : (even(at.value + at.gain * d) - at.value) / at.gain;
        if (!taken) d = d.map(even);
        if (ev.shiftKey) d = Math.abs(d[0] - at.q[0]) >= Math.abs(d[1] - at.q[1]) ? [d[0], at.q[1]] : [at.q[0], d[1]];
        return d;
      }
      const stop = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
      /** The drag ends; the pointer and the keys go back to the view. */
      function release() {
        const d = drag;
        drag = null;
        for (const [type, fn] of LISTEN) window.removeEventListener(type, fn, true);
        if (d) { layer.removeAttribute('data-dragging'); try { d.el.releasePointerCapture(d.pointer); } catch (_err) { /* a pointer of a test, or released already */ } }
        return d;
      }
      /** @param {PointerEvent} ev */
      function onDown(ev) {
        let m = marks.find((x) => x.el === ev.currentTarget);
        if (!m || ev.button > 0 || drag) return;
        // The areas may lie over each other where the handles are close: the nearest handle is meant.
        const box = canvas.getBoundingClientRect(); const far = (x) => Math.hypot(ev.clientX - box.left - parseFloat(x.el.style.left), ev.clientY - box.top - parseFloat(x.el.style.top));
        for (const x of marks) if (!x.el.hidden && far(x) < far(m)) m = x;
        stop(ev);
        closeField(); nudge = null;
        drag = { at: m.at, x0: ev.clientX, y0: ev.clientY, moved: false, next: null, el: m.el, pointer: ev.pointerId, off: m.off || [0, 0] };
        try { m.el.setPointerCapture(ev.pointerId); } catch (_err) { /* a pointer of a test */ }
        m.el.focus({ preventScroll: true });
        for (const [type, fn] of LISTEN) window.addEventListener(type, fn, true);
      }
      /** @param {PointerEvent} ev */
      function onMove(ev) {
        if (!drag || ev.pointerId !== drag.pointer) return;
        stop(ev);
        if (!drag.moved && Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) <= DRAG_PX) return;
        if (!drag.moved) { drag.moved = true; layer.setAttribute('data-dragging', ''); }
        const d = dragged(drag.at, ev, drag.off);
        if (d !== null) drag.next = show(drag.at, d);
      }
      /** @param {PointerEvent} ev */
      function onUp(ev) {
        if (!drag || ev.pointerId !== drag.pointer) return;
        onMove(ev);
        const d = release();
        if (d && d.moved) { if (d.next) o.commit(d.next); refresh(); } else if (d) openField(d.at);
      }
      /** @param {any} [ev] */
      function cancel(ev) {
        if (!drag || (ev && ev.type === 'pointercancel' && ev.pointerId !== drag.pointer)) return;
        release(); refresh();
      }
      /** A second finger put down: the person zooms or moves the view, so what was dragged is where it was, and that finger does nothing more. @param {PointerEvent} ev */
      function onSecond(ev) {
        if (!drag || ev.pointerType !== 'touch' || ev.pointerId === drag.pointer) return;
        ev.preventDefault(); ev.stopPropagation(); cancel();
      }
      /** @param {KeyboardEvent} ev */
      function onKey(ev) {
        if (!drag) return;
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); cancel(); }
        else if (/^[\d.,-]$/.test(ev.key) && !ev.ctrlKey && !ev.metaKey) { ev.preventDefault(); ev.stopImmediatePropagation(); const d = release(); refresh(); if (d) openField(d.at, ev.key); }
      }
      /** @type {Array<[string, (ev: any) => void]>} */
      const LISTEN = [['pointerdown', onSecond], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', cancel], ['keydown', onKey]];

      /** The keys of a handle in focus. @param {KeyboardEvent} ev */
      function onHandleKey(ev) {
        const m = marks.find((x) => x.el === ev.currentTarget);
        if (!m || drag || ev.ctrlKey || ev.metaKey) return;
        const at = m.at; const by = NUDGE * (ev.shiftKey ? 10 : 1);
        const way = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] }[ev.key];
        if (way) {
          stop(ev);
          const from = nudge && nudge.key === at.key ? nudge.d : at.axis ? 0 : at.q;
          const d = at.axis ? from + (way[0] + way[1]) * by / (at.gain || 1) : [from[0] + way[0] * by, from[1] + way[1] * by];
          nudge = { key: at.key, d, next: show(at, d) };
        } else if (ev.key === 'Enter' && nudge) { stop(ev); const next = nudge.next; nudge = null; o.commit(next); refresh(); }
        else if (ev.key === 'Escape' && nudge) { stop(ev); nudge = null; idle(); }
        else if ((ev.key === 'Delete' || ev.key === 'Backspace') && o.remove && !at.mid) { stop(ev); const next = o.remove(at.key); if (next) { o.commit(next); refresh(); } }
        else if (/^[\d.,-]$/.test(ev.key)) { stop(ev); openField(at, ev.key); }
      }

      function closeField() { const f = field; field = null; if (f) f.remove(); }
      /** The exact measure of a handle, typed: Enter makes the change, Esc or a press outside closes. @param {any} at @param {string} [typed] */
      function openField(at, typed) {
        closeField();
        const px = pixelOf(at.at) || [canvas.clientWidth / 2, canvas.clientHeight / 2];
        const names = at.axis ? [o.label(at) + ' (m)'] : ['X (m)', 'Y (m)']; const was = at.axis ? [at.value] : at.q;
        const inputs = names.map((label, i) => /** @type {any} */ (h('input', { class: 'dm-field', type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': label, value: typed && i === 0 ? typed : said(was[i]), 'data-shape-field': String(i) })));
        const box = h('form', { class: 'dm-shape-field', 'data-shape-form': at.key }, ...inputs.map((input, i) => h('label', null, h('span', { text: names[i] }), input)));
        box.addEventListener('submit', (ev) => {
          ev.preventDefault();
          const v = inputs.map((x) => numberOf(x.value));
          const bad = v.findIndex((x) => !Number.isFinite(x));
          if (bad >= 0) { inputs[bad].setAttribute('aria-invalid', 'true'); inputs[bad].focus(); return; }
          const same = v.every((x, i) => Math.abs(x - was[i]) < 1e-9);
          closeField();
          if (!same) o.commit(o.moved(at.key, at.axis ? (v[0] - at.value) / (at.gain || 1) : v));
          refresh();
        });
        box.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') { ev.preventDefault(); closeField(); idle(); const m = marks.find((x) => x.at.key === at.key); if (m) m.el.focus({ preventScroll: true }); } else if (ev.key === 'Enter') { ev.preventDefault(); /** @type {any} */ (box).requestSubmit(); } });
        box.addEventListener('pointerdown', (ev) => ev.stopPropagation());
        box.addEventListener('focusout', (ev) => { if (field === box && !box.contains(/** @type {any} */ (ev.relatedTarget))) { closeField(); idle(); } });
        layer.appendChild(box);
        box.style.left = `${Math.round(Math.max(0, Math.min(px[0], canvas.clientWidth - box.offsetWidth)))}px`;
        box.style.top = `${Math.round(Math.max(0, Math.min(px[1], canvas.clientHeight - box.offsetHeight)))}px`;
        field = box;
        inputs[0].focus({ preventScroll: true });
        if (typed) inputs[0].setSelectionRange(typed.length, typed.length); else inputs[0].select();
      }

      const stopView = view.onView(() => { if (!gone) place(); });
      refresh();
      /** @param {boolean} [viewGone] the view goes with it */
      function destroy(viewGone) {
        if (gone) return;
        release(); closeField();
        if (!viewGone && !busy()) view.setSketch(null);
        gone = true;
        if (typeof stopView === 'function') stopView();
        layer.remove();
      }
      return { refresh, destroy, shown: () => marks.filter((m) => !m.el.hidden).map((m) => ({ key: m.at.key, x: parseFloat(m.el.style.left), y: parseFloat(m.el.style.top) })), dragging: () => !!drag };
    }
    return { create, apart };
  });
})();
