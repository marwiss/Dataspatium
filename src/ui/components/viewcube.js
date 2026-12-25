// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * dm-viewcube: a small cube in a corner of the 3D view that turns with the camera and takes it to a standard view. The six faces
 * are buttons (top, bottom, front, back, left, right), and a button under the cube gives the view from above in the south-east.
 * Each sends `dm-view` with `{view}`; the keys 1–7 of the view do the same. Setting `orientation` to the camera's
 * matrixWorldInverse (column-major, as three.js keeps it) turns the cube so that its faces point where the model's do.
 * A face seen aslant is narrower than a finger. On narrow windows and for a finger the stage therefore takes the presses beside the
 * cube too, as far out as the turned cube reaches, and gives each to the nearest face that shows.
 * A face that the keyboard's focus stops at is turned to the eye while it has the focus, for half of them are on the cube's far side.
 *
 * <dm-viewcube></dm-viewcube>
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viewcube', ['ui/base', 'ui/icons'], (base, icons) => {
    const { h, t, DmElement, define } = base;
    /** Each face and where it sits on a cube whose CSS axes are x right, y down and z towards the viewer. */
    const FACES = [
      ['front', 'translateZ(var(--dm-viewcube-half))'],
      ['back', 'rotateY(180deg) translateZ(var(--dm-viewcube-half))'],
      ['right', 'rotateY(90deg) translateZ(var(--dm-viewcube-half))'],
      ['left', 'rotateY(-90deg) translateZ(var(--dm-viewcube-half))'],
      ['top', 'rotateX(90deg) translateZ(var(--dm-viewcube-half))'],
      ['bottom', 'rotateX(-90deg) translateZ(var(--dm-viewcube-half))'],
    ];

    /** Which way each face looks on the unturned cube: the axis (x, y down, z) and its sign. @type {[string, number, number][]} */
    const LOOKS = [['front', 2, 1], ['back', 2, -1], ['right', 0, 1], ['left', 0, -1], ['top', 1, -1], ['bottom', 1, 1]];
    /** The perspective's distance in cube sizes, as .dm-viewcube-stage has it. */
    const DISTANCE = 5;

    /**
     * The face that shows whose middle on the screen is nearest a point.
     * @param {ArrayLike<number>} e the camera's matrixWorldInverse @param {number} x @param {number} y from the cube's middle, y down,
     *   in cube sizes @returns {string}
     */
    function nearestFace(e, x, y) {
      let best = 'front'; let least = Infinity;
      for (const [name, axis, sign] of LOOKS) {
        const n = [0, 1, 2].map((row) => sign * (axis === 1 ? -1 : 1) * (row === 1 ? -1 : 1) * Number(e[axis * 4 + row]));
        // Turned away from the eye.
        if (!(DISTANCE * n[2] > 0.5)) continue;
        const k = DISTANCE / (DISTANCE - n[2] / 2);
        const away = Math.hypot(n[0] / 2 * k - x, n[1] / 2 * k - y);
        if (away < least) { least = away; best = name; }
      }
      return best;
    }

    /**
     * The CSS transform of a camera's rotation: the 3×3 part of the view matrix with the y axis flipped, because CSS counts y
     * downwards and three.js upwards.
     * @param {ArrayLike<number>} e column-major 4×4 @returns {string}
     */
    function cssOf(e) {
      const s = [1, -1, 1];
      const out = [];
      for (let col = 0; col < 3; col++) {
        for (let row = 0; row < 3; row++) {
          const v = s[row] * s[col] * Number(e[col * 4 + row]);
          out.push(Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : 0);
        }
        out.push(0);
      }
      out.push(0, 0, 0, 1);
      return `matrix3d(${out.join(',')})`;
    }

    class DmViewcube extends DmElement {
      connectedCallback() {
        if (this.cube) return;
        this.setAttribute('role', 'group');
        this.setAttribute('aria-label', t('model.view.cube'));
        this.cube = h('div', { class: 'dm-viewcube-cube' });
        for (const [name, transform] of FACES) {
          const face = h('button', { type: 'button', class: 'dm-viewcube-face', 'data-view': name, 'aria-label': t('model.view.' + name + '.hint'), 'data-tip': t('model.view.' + name + '.hint'), text: t('model.view.' + name) });
          face.style.transform = transform;
          face.addEventListener('click', () => this.go(name));
          face.addEventListener('focus', () => { if (face.matches(':focus-visible')) this.showFace(transform); });
          face.addEventListener('blur', () => this.showFace(''));
          this.cube.appendChild(face);
        }
        const iso = h('button', { type: 'button', class: 'dm-viewcube-iso', 'data-view': 'iso', 'aria-label': t('model.view.iso.hint'), 'data-tip': t('model.view.iso.hint') }, icons.icon('box'));
        iso.addEventListener('click', () => this.go('iso'));
        const stage = h('div', { class: 'dm-viewcube-stage' }, this.cube);
        stage.addEventListener('click', (ev) => { if (ev.target === stage) this.go(this.faceNear(ev.clientX, ev.clientY)); });
        this.appendChild(stage);
        this.appendChild(iso);
        this.draw();
      }
      /** The face a press beside the cube is for. @param {number} clientX @param {number} clientY @returns {string} */
      faceNear(clientX, clientY) {
        const r = this.cube.parentElement.getBoundingClientRect();
        return nearestFace(this.turned || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], (clientX - r.left - r.width / 2) / r.width, (clientY - r.top - r.height / 2) / r.height);
      }
      /** @param {string} view */
      go(view) { this.dispatchEvent(new CustomEvent('dm-view', { detail: { view }, bubbles: true })); }
      /** @param {ArrayLike<number>} e the camera's matrixWorldInverse elements */
      set orientation(e) {
        this.turned = Array.from(e);
        this.draw();
      }
      /** Turn a face to the eye while the keyboard stands on it. @param {string} transform the face's own, empty for the camera's turn */
      showFace(transform) {
        const [, axis, angle] = /(rotate[XY])\((-?\d+)deg\)/.exec(transform) || [];
        this.held = transform ? (axis ? `${axis}(${-Number(angle)}deg)` : 'none') : '';
        this.draw();
      }
      /** The cube as it is to stand: a held face, or the camera's turn. */
      draw() {
        if (this.cube) this.cube.style.transform = this.held || (this.turned ? cssOf(this.turned) : '');
      }
    }
    define('dm-viewcube', DmViewcube);
    return { DmViewcube, cssOf, nearestFace, FACES };
  });
})();
