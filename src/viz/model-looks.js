// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How a model looks in 3D (P-354), over the picture viz/model-draw makes and all on the graphics card, so that the page is free
 * whatever the model's size:
 *   contours   a line where the element, its surface's direction or its depth changes, and a line around what is chosen, also
 *              where something stands before it;
 *   shade      corners and joints darkened by how much stands near them (ambient occlusion);
 *   caps       the surfaces a section cuts filled: what is cut is counted in the stencil (each solid's back faces up, its front
 *              faces down, on the side kept) and the cutting plane drawn where the count is not zero. An element whose surface is not
 *              closed (a terrain of triangles, a sheet) has no inside and is left out; that is read once, in short turns.
 * The lines and the shade are read from one more drawing of the elements (the surface's direction and the element) with its depth.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-looks', [], () => {
    /** The surface's direction in the view (x, y), the element as a number of eight bits, and one where there is anything. */
    const GEO_VERTEX = `attribute vec3 pickColor;
varying vec3 vPick;
varying vec3 vAt;
#include <clipping_planes_pars_vertex>
void main() {
  vPick = pickColor;
  #include <begin_vertex>
  #include <project_vertex>
  vAt = mvPosition.xyz;
  #include <clipping_planes_vertex>
}`;
    const GEO_FRAGMENT = `varying vec3 vPick;
varying vec3 vAt;
uniform float persp;
#include <clipping_planes_pars_fragment>
void main() {
  #include <clipping_planes_fragment>
  vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt)));
  if (dot(n, persp > 0.5 ? -vAt : vec3(0.0, 0.0, 1.0)) < 0.0) n = -n;
  vec3 c = floor(vPick * 255.0 + 0.5);
  gl_FragColor = vec4(n.xy * 0.5 + 0.5, mod(c.b + c.g * 37.0 + c.r * 101.0, 253.0) / 255.0, 1.0);
}`;
    /** The cutting plane in the same drawing: its direction, and a number no element has. */
    const CAP_VERTEX = `#include <clipping_planes_pars_vertex>
void main() {
  #include <begin_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>
}`;
    const CAP_FRAGMENT = `uniform vec3 towards;
#include <clipping_planes_pars_fragment>
void main() {
  #include <clipping_planes_fragment>
  vec3 n = towards.z < 0.0 ? -towards : towards;
  gl_FragColor = vec4(n.xy * 0.5 + 0.5, 254.0 / 255.0, 1.0);
}`;
    const SCREEN_VERTEX = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    /** The drawing read back: the place in the view of a point of the picture, and its surface's direction. */
    const READ = `varying vec2 vUv;
uniform sampler2D geo;
uniform sampler2D deep;
uniform mat4 back;
uniform vec2 pixel;
uniform float persp;
vec3 at(vec2 uv) { vec4 p = back * vec4(vec3(uv, texture2D(deep, uv).x) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
vec3 facing(vec4 g) { vec2 n = g.xy * 2.0 - 1.0; return vec3(n, sqrt(max(0.0, 1.0 - dot(n, n)))); }
`;
    const SHADE_FRAGMENT = READ + `uniform float scale;
uniform float reach;
void main() {
  vec4 g = texture2D(geo, vUv);
  if (g.a < 0.5) { gl_FragColor = vec4(1.0); return; }
  vec3 p = at(vUv); vec3 n = facing(g);
  float r = min(reach * scale / (persp > 0.5 ? max(-p.z, 0.001) : 1.0), 80.0);
  if (r < 1.5) { gl_FragColor = vec4(1.0); return; }
  vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
  float turn = mod(cell.x * 5.0 + cell.y * 11.0, 16.0) / 16.0;
  float sum = 0.0;
  for (int i = 0; i < 12; i++) {
    float f = (float(i) + 0.5 + turn * 0.5) / 12.5; float a = 6.2832 * (turn + float(i) * 0.382);
    vec3 v = at(vUv + vec2(cos(a), sin(a)) * f * r * pixel) - p;
    float d = dot(v, v); float near = max(0.0, 1.0 - d / (reach * reach));
    sum += near * max(0.0, dot(v, n) / sqrt(d + 1e-6) - 0.08);
  }
  gl_FragColor = vec4(vec3(clamp(1.0 - sum / 12.0 * 2.2, 0.0, 1.0)), 1.0);
}`;
    const JOIN_FRAGMENT = READ + `uniform sampler2D shade;
uniform sampler2D chosen;
uniform vec2 shadePixel;
uniform float wide;
uniform vec3 line;
uniform vec3 accent;
uniform vec3 on;
float apart(vec4 g, vec3 p, vec3 n, vec2 uv) {
  vec4 o = texture2D(geo, uv);
  if (abs(o.a - g.a) > 0.5) return 1.0;
  if (g.a < 0.5) return 0.0;
  if (abs(o.b - g.b) > 0.002) return 1.0;
  if (dot(n, facing(o)) < 0.85) return 1.0;
  return abs(dot(at(uv) - p, n)) > 0.03 + 0.01 * (persp > 0.5 ? abs(p.z) : 1.0) ? 1.0 : 0.0;
}
void main() {
  vec4 g = texture2D(geo, vUv);
  vec4 c = vec4(0.0);
  if (on.y > 0.5 && g.a > 0.5) {
    float s = 0.0;
    for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) s += texture2D(shade, vUv + (vec2(float(x), float(y)) - 1.5) * shadePixel).r;
    c = vec4(0.0, 0.0, 0.0, (1.0 - s / 16.0) * 0.6);
  }
  if (on.x > 0.5) {
    vec2 w = pixel * wide; vec3 p = vec3(0.0); vec3 n = vec3(0.0, 0.0, 1.0);
    if (g.a > 0.5) { p = at(vUv); n = facing(g); }
    float e = max(apart(g, p, n, vUv + vec2(w.x, 0.0)), max(apart(g, p, n, vUv + vec2(0.0, w.y)), apart(g, p, n, vUv + w)));
    // Dark on what is drawn, in both themes, for its surfaces are light in both; the theme's own line against the ground.
    c = mix(c, vec4(g.a > 0.5 ? min(line, vec3(0.1)) : line, 1.0), e * 0.7);
  }
  if (on.z > 0.5) {
    float most = 0.0;
    for (int i = 0; i < 8; i++) { float a = 0.7854 * float(i); most = max(most, texture2D(chosen, vUv + vec2(cos(a), sin(a)) * pixel * wide * 2.0).a); }
    if (texture2D(chosen, vUv).a < 0.5 && most > 0.5) c = vec4(accent, 1.0);
  }
  if (c.a < 0.004) discard;
  gl_FragColor = c;
}`;
    /** The share of an element's surface that may be open: beyond it the surface is no solid (the sum of a closed one's faces is nought). */
    const OPEN = 1e-3;
    /** A turn of reading which elements are closed, in milliseconds. */
    const TURN = 8;

    /**
     * The elements whose surface is not closed, by the vector sum of their triangles' areas, read in turns so that the page answers.
     * @param {{batches: any[], byElement: Map<number, number[]>}} meshes @param {() => boolean} [gone] stops the reading
     * @returns {Promise<Set<number>>}
     */
    async function openElements(meshes, gone = () => false) {
      const out = new Set(); let started = performance.now();
      const pause = async () => { if (performance.now() - started > TURN) { await new Promise((r) => setTimeout(r, 0)); started = performance.now(); } };
      for (const [id, list] of meshes.byElement) {
        let x = 0; let y = 0; let z = 0; let area = 0;
        for (let i = 0; i < list.length; i += 3) {
          const { positions: p, index, points } = meshes.batches[list[i]];
          if (points) { area = 0; break; }
          for (let k = list[i + 1], n = 1, end = k + list[i + 2]; k < end; k += 3, n++) {
            const a = index[k] * 3; const b = index[k + 1] * 3; const c = index[k + 2] * 3;
            const ux = p[b] - p[a]; const uy = p[b + 1] - p[a + 1]; const uz = p[b + 2] - p[a + 2]; const vx = p[c] - p[a]; const vy = p[c + 1] - p[a + 1]; const vz = p[c + 2] - p[a + 2];
            const nx = uy * vz - uz * vy; const ny = uz * vx - ux * vz; const nz = ux * vy - uy * vx;
            x += nx; y += ny; z += nz; area += Math.sqrt(nx * nx + ny * ny + nz * nz);
            if (n % 16384 === 0) await pause();
          }
        }
        if (!(area > 0) || Math.hypot(x, y, z) > OPEN * area) out.add(id);
        await pause();
        if (gone()) return out;
      }
      return out;
    }

    /**
     * The looks of one view.
     * @param {{THREE: any, renderer: any, meshes: any, parts: any[], pickScene: any, highlight: any, camera: () => any, planes: () => any[], visible: () => number[]|null,
     *   cull: any, culled: (shader: string) => string, reach: number, colors: () => {line: string, accent: string, cap: string}, indexesFor: (ids: number[]) => Uint32Array[], redraw: () => void,
     *   bare?: () => Promise<Iterable<number>>}} view bare: the elements that are no bodies, never filled where the section cuts them (P-2573)
     */
    function create(view) {
      const { THREE, renderer } = view;
      const on = { contours: false, shade: false, caps: true };
      let gone = false;
      const persp = { value: 1 };
      /** What the lines and the shade are drawn with, made when first chosen. @type {any} */ let made = null;
      const rgb = (css) => { const c = new THREE.Color(css).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace); return new THREE.Vector3(c.r, c.g, c.b); };
      const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

      // ---- the filled section ------------------------------------------------------------------------------
      /** The elements without an inside; null until read. @type {Set<number>|null} */ let open = null; let reading = false;
      /** What the caps are drawn with, made at the first section. @type {any} */ let caps = null; let stale = true;
      const counting = (side, op) => new THREE.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op });
      const counted = { stencilWrite: true, stencilFunc: THREE.NotEqualStencilFunc, stencilRef: 0, side: THREE.DoubleSide };
      function capsMade() {
        if (caps) return caps;
        caps = { up: counting(THREE.BackSide, THREE.IncrementWrapStencilOp), down: counting(THREE.FrontSide, THREE.DecrementWrapStencilOp), scene: new THREE.Scene(), /** By plane: the solids it goes through. */ cuts: new Map(), closed: null,
          color: new THREE.MeshBasicMaterial(Object.assign({ color: new THREE.Color(view.colors().cap) }, counted)),
          geo: new THREE.ShaderMaterial(Object.assign({ clipping: true, uniforms: { towards: { value: new THREE.Vector3() } }, vertexShader: CAP_VERTEX, fragmentShader: CAP_FRAGMENT }, counted)) };
        caps.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), caps.color); caps.mesh.frustumCulled = false;
        caps.scene.add(caps.mesh);
        return caps;
      }
      /** One plane's solids let go; their positions are the batches' own buffers and stay. */
      const letGo = (cut) => { for (const g of cut.own.splice(0)) { g.deleteAttribute('position'); g.dispose(); } };
      function emptySolids() { if (!caps) return; for (const cut of caps.cuts.values()) letGo(cut); caps.cuts.clear(); caps.closed = null; }
      /**
       * The solids each plane goes through, of those that are shown and closed. Only these are counted: one that stands whole on either
       * side of the plane counts to nothing, and a plane that goes through none has no cap, so that a box round a part of a large model
       * does not draw all of it twice for each of its sides (P-1674). Kept until the planes or what is shown change.
       * @param {any[]} planes @returns {any[]}
       */
      function cutsOf(planes) {
        const c = capsMade(); const { meshes } = view; if (stale) { emptySolids(); stale = false; }
        const kept = new Map();
        for (const plane of planes) {
          const n = plane.normal; const key = [n.x, n.y, n.z, plane.constant].join(' '); let cut = c.cuts.get(key);
          if (!cut) {
            if (!c.closed) c.closed = (view.visible() || Array.from(meshes.byElement.keys())).filter((id) => !(open && open.has(id)));
            const ids = c.closed.filter((id) => {
              const b = meshes.stats.get(id); if (!b) return true;
              const at = n.x * (b.min[0] + b.max[0]) / 2 + n.y * (b.min[1] + b.max[1]) / 2 + n.z * (b.min[2] + b.max[2]) / 2 + plane.constant;
              return Math.abs(at) < (Math.abs(n.x) * (b.max[0] - b.min[0]) + Math.abs(n.y) * (b.max[1] - b.min[1]) + Math.abs(n.z) * (b.max[2] - b.min[2])) / 2 - 1e-4;
            });
            cut = { solids: new THREE.Scene(), own: /** @type {any[]} */ ([]) };
            const indexes = ids.length ? view.indexesFor(ids) : [];
            view.parts.forEach((part, no) => {
              if (part.points || !indexes[no] || !indexes[no].length) return;
              const geometry = new THREE.BufferGeometry();
              geometry.setAttribute('position', part.geometry.getAttribute('position'));
              geometry.setIndex(new THREE.BufferAttribute(indexes[no], 1));
              cut.own.push(geometry);
              for (const material of [c.up, c.down]) { const m = new THREE.Mesh(geometry, material); m.position.copy(part.mesh.position); m.frustumCulled = false; cut.solids.add(m); }
            });
          }
          cut.plane = plane; kept.set(key, cut);
        }
        for (const [key, cut] of c.cuts) if (!kept.has(key)) letGo(cut);
        c.cuts = kept;
        return Array.from(kept.values()).filter((cut) => cut.own.length);
      }
      /** The planes that may go through the model, by its whole box. */
      function cutting() {
        const b = view.meshes.box; const corner = new THREE.Vector3();
        if (!on.caps || !view.meshes.triangles || !Number.isFinite(b.min[0])) return [];
        return view.planes().filter((p) => {
          let lo = Infinity; let hi = -Infinity;
          for (let i = 0; i < 8; i++) { const d = p.distanceToPoint(corner.set(i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2])); lo = Math.min(lo, d); hi = Math.max(hi, d); }
          return lo < 0 && hi > 0;
        });
      }
      /** Draws the caps where the renderer draws now; `geo` for the drawing the lines are read from. */
      function drawCaps(cuts, geo) {
        const c = capsMade(); const camera = view.camera(); const box = view.meshes.box;
        const centre = new THREE.Vector3((box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2);
        const size = 2.5 * Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]);
        c.mesh.material = geo ? c.geo : c.color;
        for (const { plane, solids } of cuts) {
          renderer.clearStencil();
          c.up.clippingPlanes = [plane]; c.down.clippingPlanes = c.up.clippingPlanes;
          renderer.render(solids, camera);
          const rest = view.planes().filter((p) => p !== plane);
          c.mesh.material.clippingPlanes = rest.length ? rest : null;
          plane.projectPoint(centre, c.mesh.position);
          c.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), plane.normal);
          c.mesh.scale.set(size, size, 1);
          c.geo.uniforms.towards.value.copy(plane.normal).transformDirection(camera.matrixWorldInverse);
          renderer.render(c.scene, camera);
        }
        renderer.clearStencil();
      }
      let read = Promise.resolve();
      function readOpen() {
        if (reading || open) return;
        reading = true;
        const bare = view.bare ? view.bare().catch((err) => { D.log('model-looks', 'bare', err); return []; }) : [];
        read = Promise.all([openElements(view.meshes, () => gone), bare]).then(([found, unfilled]) => { if (gone) return; for (const id of unfilled) found.add(id); open = found; stale = true; view.redraw(); }).catch((err) => D.log('model-looks', err));
      }

      // ---- the lines and the shade ---------------------------------------------------------------------------
      function looksMade() {
        if (made) return made;
        const sharp = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
        const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedInt248Type); depth.format = THREE.DepthStencilFormat;
        const geo = new THREE.WebGLRenderTarget(1, 1, Object.assign({ depthTexture: depth, stencilBuffer: true }, sharp));
        const shade = new THREE.WebGLRenderTarget(1, 1, sharp); const chosen = new THREE.WebGLRenderTarget(1, 1, sharp);
        const read = { geo: { value: geo.texture }, deep: { value: depth }, back: { value: new THREE.Matrix4() }, pixel: { value: new THREE.Vector2() }, persp };
        const screen = (fragmentShader, uniforms, transparent) => new THREE.ShaderMaterial({ vertexShader: SCREEN_VERTEX, fragmentShader, uniforms: Object.assign({}, read, uniforms), depthTest: false, depthWrite: false, transparent });
        const c = view.colors();
        made = { geo, shade, chosen, depth, read,
          paint: new THREE.ShaderMaterial({ side: THREE.DoubleSide, clipping: true, uniforms: Object.assign({ persp }, view.cull || {}), vertexShader: view.cull ? view.culled(GEO_VERTEX) : GEO_VERTEX, fragmentShader: GEO_FRAGMENT }),
          shading: screen(SHADE_FRAGMENT, { scale: { value: 1 }, reach: { value: view.reach } }, false),
          joining: screen(JOIN_FRAGMENT, { shade: { value: shade.texture }, chosen: { value: chosen.texture }, shadePixel: { value: new THREE.Vector2() }, wide: { value: 1 }, line: { value: rgb(c.line) }, accent: { value: rgb(c.accent) }, on: { value: new THREE.Vector3() } }, true),
          scene: new THREE.Scene() };
        made.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), made.shading); made.quad.frustumCulled = false;
        made.scene.add(made.quad);
        return made;
      }
      function drawLooks(cuts) {
        const m = looksMade(); const camera = view.camera(); const size = renderer.getDrawingBufferSize(new THREE.Vector2());
        const w = Math.max(1, size.x); const h = Math.max(1, size.y); const hw = Math.max(1, w >> 1); const hh = Math.max(1, h >> 1);
        if (m.geo.width !== w || m.geo.height !== h) { m.geo.setSize(w, h); m.chosen.setSize(w, h); m.shade.setSize(hw, hh); }
        persp.value = camera.isOrthographicCamera ? 0 : 1;
        m.read.back.value.copy(camera.projectionMatrixInverse); m.read.pixel.value.set(1 / w, 1 / h);
        const target = renderer.getRenderTarget(); const clear = renderer.getClearColor(new THREE.Color()); const alpha = renderer.getClearAlpha();
        renderer.setClearColor(0x000000, 0);
        // What is drawn for picking, painted with the surface's direction; points have none, and stay out.
        const { pickScene } = view; const ground = pickScene.background; const points = pickScene.children.filter((c) => c.isPoints && c.visible);
        for (const c of points) c.visible = false;
        pickScene.background = null; pickScene.overrideMaterial = m.paint;
        m.paint.clippingPlanes = view.planes().length ? view.planes() : null;
        renderer.setRenderTarget(m.geo); renderer.clear();
        renderer.render(pickScene, camera);
        pickScene.background = ground; pickScene.overrideMaterial = null;
        for (const c of points) c.visible = true;
        if (cuts.length) drawCaps(cuts, true);
        const marked = on.contours && view.highlight.children.length > 0;
        if (marked) { renderer.setRenderTarget(m.chosen); renderer.clear(); renderer.render(view.highlight, camera); }
        if (on.shade) {
          m.shading.uniforms.scale.value = camera.projectionMatrix.elements[5] * hh / 2;
          m.read.pixel.value.set(1 / hw, 1 / hh);
          m.quad.material = m.shading; renderer.setRenderTarget(m.shade); renderer.render(m.scene, flat);
          m.read.pixel.value.set(1 / w, 1 / h);
        }
        const u = m.joining.uniforms;
        u.shadePixel.value.set(1 / hw, 1 / hh); u.wide.value = Math.max(1, Math.round(renderer.getPixelRatio())); u.on.value.set(on.contours ? 1 : 0, on.shade ? 1 : 0, marked ? 1 : 0);
        m.quad.material = m.joining; renderer.setRenderTarget(target); renderer.render(m.scene, flat);
        renderer.setClearColor(clear, alpha);
      }
      return {
        /** What is chosen now. */
        state: () => Object.assign({}, on),
        /** Turns the looks on and off; one left out keeps what it was. @param {{contours?: boolean, shade?: boolean, caps?: boolean}} next */
        set(next) { for (const k of ['contours', 'shade', 'caps']) if (next && typeof next[k] === 'boolean') on[k] = next[k]; view.redraw(); return Object.assign({}, on); },
        /** Drawn after the scene, over it. Returns what was drawn, for the canvas's mark. */
        draw() {
          const planes = cutting(); if (planes.length && !open) readOpen();
          const cuts = planes.length && open ? cutsOf(planes) : [];
          const looks = on.contours || on.shade;
          if (!cuts.length && !looks) return '';
          const auto = renderer.autoClear;
          renderer.autoClear = false;
          try { if (cuts.length) drawCaps(cuts, false); if (looks) drawLooks(cuts); } finally { renderer.autoClear = auto; }
          return [cuts.length ? 'caps:' + cuts.length : '', on.contours ? 'contours' : '', on.shade ? 'shade' : ''].filter(Boolean).join(' ');
        },
        /** When the section can be drawn filled, for a picture taken once. @returns {Promise<void>} */
        ready() { if (!open && cutting().length) readOpen(); return read; },
        /** The elements shown have changed: the solids are gathered again when next needed. */
        changed() { stale = true; },
        /** The theme has changed. */
        repaint() { const c = view.colors(); if (caps) caps.color.color.set(c.cap); if (made) { made.joining.uniforms.line.value = rgb(c.line); made.joining.uniforms.accent.value = rgb(c.accent); } },
        /** Lets go of everything on the graphics card. */
        dispose() {
          gone = true;
          if (caps) { emptySolids(); for (const x of [caps.up, caps.down, caps.color, caps.geo, caps.mesh.geometry]) x.dispose(); caps = null; }
          if (made) { for (const x of [made.depth, made.geo, made.shade, made.chosen, made.paint, made.shading, made.joining, made.quad.geometry]) x.dispose(); made = null; }
        },
      };
    }
    return { create, openElements };
  });
})();
