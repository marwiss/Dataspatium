// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The sun's path over a model on one day (P-970): the arc it runs along the sky, drawn round the model with a mark at every whole
 * hour and the time at every third, where it stands now, and on the ground the horizon as a circle with north. Lines only: nothing
 * of it casts or takes shadow, and nothing is written in the model.
 *
 *   linesOf(day, north, box) → what `create(…).set` draws, in the model's own axes (Z up, metres)
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sun-path', ['data/sun'], (sun) => {
    const two = (/** @type {number} */ n) => String(n).padStart(2, '0');

    /**
     * @param {{path: Array<{when: Date, azimuth: number, altitude: number, up: boolean}>}} day data/sun dayOf's
     * @param {{rotation: number, convergence: number}} north @param {{min: number[], max: number[]}} box the model's
     */
    function linesOf(day, north, box) {
      const r = Math.max(3, Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) * 0.75);
      const centre = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, box.min[2]];
      const at = (/** @type {{azimuth: number, altitude: number}} */ x) => sun.towards(x, north).map((v, k) => centre[k] + v * r);
      /** @type {number[][][]} */ const arcs = []; let open = false;
      for (const p of day.path) { if (p.up) { if (!open) arcs.push([]); arcs[arcs.length - 1].push(at({ azimuth: p.azimuth, altitude: Math.max(0, p.altitude) })); } open = p.up; }
      const hours = day.path.filter((p) => p.altitude > 0 && p.when.getMinutes() === 0 && p.when.getSeconds() === 0).map((p) => ({ at: at(p), text: p.when.getHours() % 3 ? '' : two(p.when.getHours()) }));
      const ring = Array.from({ length: 73 }, (_x, i) => at({ azimuth: i * 5, altitude: 0 }));
      return { arcs: arcs.filter((a) => a.length > 1), hours, ring, north: [centre, at({ azimuth: 0, altitude: 0 })], at };
    }

    /**
     * @param {{THREE: any, place: (p: number[]) => number[], tokens: () => any, changed: () => void}} view `place`: a point of the model in the view's coordinates
     */
    function create(view) {
      const { THREE } = view; const group = new THREE.Group(); let last = /** @type {any[]} */ ([null, null]);
      const drop = () => { while (group.children.length) { const x = group.children.pop(); if (!x.isSprite) x.geometry.dispose(); if (x.material.map) x.material.map.dispose(); x.material.dispose(); } };
      const points = (/** @type {number[][]} */ pts) => new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...view.place(p))));
      /** A few letters that face the eye, as large at any distance. */
      function label(/** @type {string} */ text, /** @type {number[]} */ at, /** @type {string} */ color) {
        const paper = document.createElement('canvas'); paper.width = 96; paper.height = 48; const c = /** @type {CanvasRenderingContext2D} */ (paper.getContext('2d'));
        c.font = '600 34px ' + (getComputedStyle(document.body).fontFamily || 'sans-serif'); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = color; c.fillText(text, 48, 25);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(paper), sizeAttenuation: false, depthTest: false, transparent: true }));
        sprite.scale.set(0.07, 0.035, 1); sprite.center.set(0.5, -0.25); sprite.position.set(...view.place(at)); return sprite;
      }
      /** Draws the path, replacing the one before; null takes it away. `now`: where the sun stands. @param {any} lines linesOf's @param {number[]|null} [now] */
      function set(lines, now = null) {
        drop(); last = [lines, now];
        if (lines) {
          const k = view.tokens(); const line = (/** @type {any} */ color, opacity = 1) => new THREE.LineBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity });
          const dots = (/** @type {number} */ size) => new THREE.PointsMaterial({ color: new THREE.Color(k.warn), size, sizeAttenuation: false, transparent: true });
          for (const a of lines.arcs) group.add(new THREE.Line(points(a), line(k.warn)));
          for (const a of [lines.ring, lines.north]) group.add(new THREE.Line(points(a), line(k.muted, 0.7)));
          if (lines.hours.length) group.add(new THREE.Points(points(lines.hours.map((/** @type {any} */ x) => x.at)), dots(5)));
          for (const x of lines.hours) if (x.text) group.add(label(x.text, x.at, k.text));
          group.add(label('N', lines.north[1], k.text));
          if (now) group.add(new THREE.Points(points([now]), dots(16)));
          for (const x of group.children) x.renderOrder = 7;
        }
        view.changed();
        return group.children.length;
      }
      return { group, set, /** Light or dark was chosen: the letters and lines in its colours. */ repaint: () => { if (last[0]) set(last[0], last[1]); }, dispose: drop };
    }
    return { linesOf, create };
  });
})();
