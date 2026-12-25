// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Marks over the 3D view where the checks' findings sit (P-918): a small ring with how many findings it stands for, in the colour of the
 * gravest and with their names in its tip. Marks that would cover each other are one, so that there are never more than MOST, and they
 * follow the camera, the filter and the section: a finding whose elements are hidden or cut away has none. A mark shows through the
 * walls, since what it stands for is often inside.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/finding-marks', ['viz/model-draw', 'ui/i18n'], (draw, i18n) => {
    const t = i18n.t;
    /** The least distance between two marks in pixels, the most marks drawn, and the findings a tip names. */
    const APART = 36; const MOST = 150; const NAMED = 3;
    /**
     * Points on the canvas as marks, the gravest first: each joins the nearest mark within `apart`.
     * @template T @param {Array<{px: number[], of: T}>} list @param {number} apart @returns {Array<{px: number[], of: T[]}>}
     */
    function together(list, apart) {
      const cells = new Map(); const out = [];
      for (const { px, of } of list) {
        const cx = Math.floor(px[0] / apart); const cy = Math.floor(px[1] / apart); let best = null; let far = apart;
        for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) for (const m of cells.get(i + '/' + j) || []) { const d = Math.hypot(m.px[0] - px[0], m.px[1] - px[1]); if (d < far) { far = d; best = m; } }
        if (best) { best.of.push(of); continue; }
        const m = { px, of: [of] }; out.push(m);
        const key = cx + '/' + cy; const cell = cells.get(key); if (cell) cell.push(m); else cells.set(key, [m]);
      }
      return out;
    }
    /**
     * @param {any} view viz/model-draw's handle
     * @param {{list: () => Array<{at: number[], ids: number[], severity: string, name: string}>, pick: (list: any[]) => void}} options
     *   list: the findings, the gravest first, each with its place in the model's coordinates; pick: a mark pressed, with its findings
     * @returns {{refresh: () => void, shown: () => Array<{x: number, y: number, n: number}>, destroy: () => void}}
     */
    function create(view, options) {
      const canvas = /** @type {HTMLCanvasElement} */ (view.renderer.domElement);
      const layer = document.createElement('div'); layer.className = 'dm-finding-marks'; layer.setAttribute('data-finding-marks', '');
      /** @type {HTMLElement} */ (canvas.parentElement).appendChild(layer);
      /** @type {HTMLButtonElement[]} */ const pool = []; let drawn = /** @type {any[]} */ ([]); let gone = false;
      let of = /** @type {any} */ (undefined); let seen = /** @type {Set<number>|null} */ (null);
      const shownNow = () => { const ids = view.visibleIds(); if (ids !== of) { of = ids; seen = ids ? new Set(ids) : null; } return seen; };
      /** A finding's place in the view's own coordinates, reckoned once: the marks follow the camera, the findings stay. @param {any} f @type {(f: any) => number[]} */
      const drawnAt = (f) => { let v = places.get(f); if (!v) places.set(f, v = draw.fromIfc(view.meshes.coordination, f.at)); return v; };
      const places = new WeakMap();
      function button(i) {
        if (pool[i]) return pool[i];
        const el = document.createElement('button'); el.type = 'button'; el.className = 'dm-finding-mark';
        el.addEventListener('pointerdown', (ev) => ev.stopPropagation());
        el.addEventListener('click', (ev) => { ev.stopPropagation(); const m = drawn[i]; if (m) options.pick(m.of); });
        // The wheel zooms also over a mark.
        el.addEventListener('wheel', (ev) => { ev.preventDefault(); canvas.dispatchEvent(new WheelEvent('wheel', ev)); }, { passive: false });
        const ring = document.createElement('span'); el.appendChild(ring); layer.appendChild(el); pool[i] = el; return el;
      }
      function refresh() {
        if (gone) return;
        const w = canvas.clientWidth; const h = canvas.clientHeight; const only = shownNow(); const cuts = view.section(); const e = view.camera.matrixWorldInverse.elements;
        const points = []; const screen = view.screens ? view.screens() : view.screenOf;
        for (const f of options.list()) {
          if (only && f.ids.length && !f.ids.some((id) => only.has(id))) continue;
          if (cuts.some((c) => c.direction.reduce((n, v, k) => n + v * (f.at[k] - c.location[k]), 0) > 0.001)) continue;
          const v = drawnAt(f);
          if (e[2] * v[0] + e[6] * v[1] + e[10] * v[2] + e[14] >= 0) continue;
          const px = screen(f.at, v);
          if (px[0] >= 0 && px[1] >= 0 && px[0] <= w && px[1] <= h) points.push({ px, of: f });
        }
        // Under a finger a mark is as large as a finger needs: two never lie on each other.
        let apart = Math.max(APART, parseFloat(getComputedStyle(layer).getPropertyValue('--dm-handle-hit')) || 0); let marks = together(points, apart);
        while (marks.length > MOST) { apart *= 1.5; marks = together(points, apart); }
        drawn = marks;
        marks.forEach((m, i) => {
          const el = button(i); const n = m.of.length; const names = Array.from(new Set(m.of.map((f) => f.name)));
          const said = [n > 1 ? t('findingmarks.mark', { n: i18n.formatNumber(n) }) : '', names.slice(0, NAMED).join('; ') + (names.length > NAMED ? ' …' : '')].filter(Boolean).join(': ');
          el.hidden = false; el.style.left = `${Math.round(m.px[0])}px`; el.style.top = `${Math.round(m.px[1])}px`;
          if (el.getAttribute('aria-label') !== said) { el.setAttribute('aria-label', said); el.setAttribute('data-tip', said); }
          el.setAttribute('data-severity', m.of[0].severity); /** @type {any} */ (el.firstChild).textContent = n > 99 ? '99+' : String(n);
        });
        for (let i = marks.length; i < pool.length; i++) pool[i].hidden = true;
        layer.setAttribute('data-finding-marks', String(marks.length));
      }
      const stop = view.onView(refresh);
      function destroy() { if (gone) return; gone = true; stop(); layer.remove(); }
      return { refresh, shown: () => drawn.map((m) => ({ x: m.px[0], y: m.px[1], n: m.of.length })), destroy };
    }
    return { create, together, APART, MOST };
  });
})();
