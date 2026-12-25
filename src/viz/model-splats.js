// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Gaussian splats in the 3D view (P-436; read by io/importers/splats, kept in the model's glTF, engines/gltf `splats`): every splat
 * is a soft ellipsoid, drawn as a quad the size of its shadow on the screen (the covariance taken through the camera's projection,
 * the elliptical weighted average of point rendering), blended from the farthest to the nearest. The order is worked out in a worker
 * of its own whenever the view turns, and the picture is drawn with the last order meanwhile. The splats are hidden by the model in
 * front of them and lie under the section; they are picked by their centres, as points (viz/model-draw). A device with little memory
 * draws the first of them, which cover the most.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * The order of points from the farthest to the nearest along a direction (the view's Z, which grows towards the camera), by a counting
   * sort of the depth in 65536 steps. Without outer references: it runs in the worker and on the page.
   * @param {Float32Array} p @param {number} n @param {number[]} d @param {Uint32Array} out
   */
  function splatOrder(p, n, d, out) {
    const [a, b, c] = d; const keys = new Uint16Array(n); const counts = new Uint32Array(65537);
    let lo = Infinity; let hi = -Infinity;
    for (let i = 0, j = 0; i < n; i++, j += 3) { const z = a * p[j] + b * p[j + 1] + c * p[j + 2]; if (z < lo) lo = z; if (z > hi) hi = z; }
    const k = hi > lo ? 65535 / (hi - lo) : 0;
    for (let i = 0, j = 0; i < n; i++, j += 3) { const key = (a * p[j] + b * p[j + 1] + c * p[j + 2] - lo) * k; keys[i] = key; counts[keys[i] + 1]++; }
    for (let i = 1; i < 65537; i++) counts[i] += counts[i - 1];
    for (let i = 0; i < n; i++) out[counts[keys[i]]++] = i;
    return out;
  }
  function dataspatiumSplatOrderWorker() {
    let points = null; let n = 0;
    self.onmessage = (ev) => {
      const m = ev.data || {};
      if (m.points) { points = m.points; n = m.n; return; }
      if (!m.dir) return;
      // @ts-ignore: written before this function (create)
      const order = splatOrder(points, n, m.dir, m.order || new Uint32Array(n));
      self.postMessage({ order }, [order.buffer]);
    };
  }

  D.define('viz/model-splats', ['data/mesh-model'], (mesh3) => {
    /** Texels to a row: two to a splat. */
    const ROW = 2048;
    /** How far out a splat is drawn, in standard deviations. */
    const REACH = 3;
    const VERTEX = `
precision highp usampler2D;
uniform usampler2D splats; uniform mat3 turned; uniform vec2 viewport;
attribute uint order;
varying vec2 vAt; varying vec4 vColor;
#include <clipping_planes_pars_vertex>
vec2 two(uint v) { return unpackSnorm2x16(v); }
void main() {
  int no = int(order); ivec2 at = ivec2((no % ${ROW / 2}) * 2, no / ${ROW / 2});
  uvec4 a = texelFetch(splats, at, 0); uvec4 b = texelFetch(splats, at + ivec2(1, 0), 0);
  vColor = vec4(uvec4(a.w, a.w >> 8, a.w >> 16, a.w >> 24) & 255u) / 255.0; vAt = position.xy * ${REACH}.0;
  vec4 mvPosition = modelViewMatrix * vec4(uintBitsToFloat(a.xyz), 1.0);
  #include <clipping_planes_vertex>
  vec4 clip = projectionMatrix * mvPosition;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (clip.w <= 0.0 || clip.z < -clip.w || max(abs(clip.x), abs(clip.y)) > clip.w * 1.6) return;
  vec2 p = two(b.x); vec2 q = two(b.y); vec2 r = two(b.z);
  mat3 w = mat3(modelViewMatrix) * turned;
  mat3 v = w * (mat3(p.x, p.y, q.x, p.y, q.y, r.x, q.x, r.x, r.y) * uintBitsToFloat(b.w)) * transpose(w);
  vec2 f = vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * viewport * 0.5;
  vec3 jx = vec3(f.x, 0.0, 0.0); vec3 jy = vec3(0.0, f.y, 0.0);
  if (projectionMatrix[2][3] != 0.0) { float d = -mvPosition.z; jx = vec3(f.x, 0.0, f.x * mvPosition.x / d) / d; jy = vec3(0.0, f.y, f.y * mvPosition.y / d) / d; }
  // A pixel's own width is added, so that what is thinner than a pixel does not flicker.
  float xx = dot(jx, v * jx) + 0.0833; float yy = dot(jy, v * jy) + 0.0833; float xy = dot(jx, v * jy);
  float mid = (xx + yy) * 0.5; float off = length(vec2((xx - yy) * 0.5, xy));
  float turn = off > 1e-6 ? 0.5 * atan(2.0 * xy, xx - yy) : 0.0; vec2 u = vec2(cos(turn), sin(turn));
  vec2 size = min(sqrt(vec2(mid + off, max(mid - off, 0.0833))) * ${REACH}.0, vec2(2048.0));
  vec2 px = position.x * size.x * u + position.y * size.y * vec2(-u.y, u.x);
  gl_Position = vec4(clip.xy / clip.w + px * 2.0 / viewport, clip.z / clip.w, 1.0);
}`;
    // The colours are the file's sRGB and blended as such, as the scenes are trained.
    const FRAGMENT = `
varying vec2 vAt; varying vec4 vColor;
#include <clipping_planes_pars_fragment>
void main() {
  #include <clipping_planes_fragment>
  float a = vColor.a * exp(-0.5 * dot(vAt, vAt));
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor.rgb * a, a);
}`;

    /**
     * The splats of a batch of points. @param {{THREE: any, renderer: any, batch: any, shown: () => boolean, redraw: () => void, most?: number}} o
     *   batch: with `positions` and `splats` ({shape, color}, engines/gltf) and `splatPlace`, the matrix a linked file was moved by;
     *   shown: whether a filter leaves them
     * @returns {{mesh: any, count: number, prepare: (camera: any, exact?: boolean) => void, clip: (planes: any) => void, dispose: () => void}|null}
     */
    function create(o) {
      const { THREE, batch } = o; const { shape, color } = batch.splats; const all = batch.positions.length / 3;
      const n = Math.min(all, o.most || mesh3.splatsMost(), (ROW / 2) * o.renderer.capabilities.maxTextureSize);
      if (!n) return null;
      const rows = Math.ceil(n / (ROW / 2)); const data = new Uint32Array(ROW * rows * 4);
      const place = new Uint32Array(batch.positions.buffer, batch.positions.byteOffset, all * 3); const rgba = new Uint32Array(color.buffer, color.byteOffset, all);
      for (let i = 0, at = 0; i < n; i++, at += 8) {
        data[at] = place[i * 3]; data[at + 1] = place[i * 3 + 1]; data[at + 2] = place[i * 3 + 2]; data[at + 3] = rgba[i];
        data[at + 4] = shape[i * 4]; data[at + 5] = shape[i * 4 + 1]; data[at + 6] = shape[i * 4 + 2]; data[at + 7] = shape[i * 4 + 3];
      }
      const texture = new THREE.DataTexture(data, ROW, rows, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
      texture.internalFormat = 'RGBA32UI'; texture.needsUpdate = true;
      const geometry = new THREE.InstancedBufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
      geometry.setIndex([0, 1, 2, 0, 2, 3]);
      const order = new THREE.InstancedBufferAttribute(new Uint32Array(n), 1); order.setUsage(THREE.DynamicDrawUsage); order.gpuType = THREE.IntType;
      geometry.setAttribute('order', order); geometry.instanceCount = 0;
      const P = batch.splatPlace; const turned = new THREE.Matrix3();
      if (P) turned.set(P[0], P[4], P[8], P[1], P[5], P[9], P[2], P[6], P[10]);
      const material = new THREE.ShaderMaterial({ clipping: true, transparent: true, premultipliedAlpha: true, depthWrite: false, toneMapped: false, vertexShader: VERTEX, fragmentShader: FRAGMENT,
        uniforms: { splats: { value: texture }, turned: { value: turned }, viewport: { value: new THREE.Vector2(1, 1) } } });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.userData.splats = n;
      const port = new THREE.Vector4();
      mesh.onBeforeRender = (renderer) => { renderer.getCurrentViewport(port); material.uniforms.viewport.value.set(port.z, port.w); material.uniformsNeedUpdate = true; };

      /** @type {any} */ let worker = null; let busy = false; let failed = false; /** The direction the splats are in order for, or are being put in. @type {number[]|null} */ let sorted = null;
      /** @type {number[]|null} */ let wanted = null; /** @type {Uint32Array|null} */ let spare = null;
      const same = (a, b) => !!a && !!b && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0.99995;
      function take(list) { order.array.set(list); order.needsUpdate = true; geometry.instanceCount = n; }
      function ask(dir) {
        if (!worker) {
          worker = D.workers.create({ namespace: 'splat-order', source: `const splatOrder = ${splatOrder.toString()};\n${D.workers.functionSource(dataspatiumSplatOrderWorker)}`, name: 'splat-order', net: 'none' });
          worker.onmessage = (ev) => {
            if (!ev.data || !ev.data.order) return;
            busy = false; spare = ev.data.order;
            if (wanted && !same(wanted, sorted)) { take(spare); ask(wanted); } else take(spare);
            o.redraw();
          };
          // Without its worker the order is put right here, so that the picture still follows the camera.
          worker.onerror = (ev) => { D.log('model-splats', (ev && ev.message) || 'worker'); if (worker) worker.terminate(); worker = null; failed = true; busy = false; sorted = null; o.redraw(); };
          worker.postMessage({ points: batch.positions.slice(0, n * 3), n });
        }
        busy = true; sorted = dir; const give = spare; spare = null;
        worker.postMessage({ dir, order: give }, give ? [give.buffer] : []);
      }
      return {
        mesh, count: n,
        /** Before each picture: shown or not, and in order for the camera; `exact` puts them in order at once, for a picture to keep. */
        prepare(camera, exact) {
          mesh.visible = o.shown();
          if (!mesh.visible) return;
          camera.updateMatrixWorld(); const e = camera.matrixWorldInverse.elements; const dir = [e[2], e[6], e[10]];
          wanted = dir;
          if (exact || failed) { if (busy || !same(dir, sorted)) { take(splatOrder(batch.positions, n, dir, new Uint32Array(n))); if (!busy) sorted = dir; } return; }
          if (!busy && !same(dir, sorted)) ask(dir);
        },
        clip(planes) { material.clippingPlanes = planes; },
        dispose() { if (worker) worker.terminate(); worker = null; geometry.dispose(); material.dispose(); texture.dispose(); },
      };
    }
    return { create, splatOrder };
  });
})();
