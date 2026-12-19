// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Draws IFC models with three.js, for Bearbeta, Visualisera, dashboards and exports. The meshes of one model at a time
 * are kept in memory. One draw call per surface colour, whatever the number of elements: picking renders the same
 * buffers with element ids as colours into one pixel, highlighting draws the element's index ranges again, and hiding
 * rebuilds the index buffers from the ranges of the visible elements. A point cloud's batch (`points`, engines/gltf) is drawn
 * as points of POINT_SIZE pixels in their own colours, and the same ranges pick, mark, colour and hide its classes. WebGL may be missing: render() then throws an
 * error with a message the view can show, and the tables still work.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-draw', ['data/datasets', 'data/model', 'engines/ifc', 'viz/theme', 'viz/export'], (datasets, model, ifc, theme, vizExport) => {
    const THREE_MODULE = '/three@0.187.0/es2022/three.mjs';
    /** @type {any} */ let three = null;
    /** @type {any} */ let controlsLib = null;
    /** @type {{key: string, meshes: Promise<any>}|null} */ let cache = null;
    /** The width of a drawn point in CSS pixels (a point cloud, io/importers/las). */
    const POINT_SIZE = 2;

    /** The three.js module and OrbitControls, loaded once. */
    async function ensureThree() {
      if (three) return three;
      controlsLib = await D.assets.importGraph('three');
      three = await D.assets.importGraph('three', THREE_MODULE);
      return three;
    }

    /**
     * The meshes of a model dataset, computed once per version of the dataset; a candidate file (`bytes`, the preview of a change set)
     * is meshed every time and never kept.
     * @param {string} datasetId @param {{onProgress?: (elements: number) => void, bytes?: Uint8Array|ArrayBuffer|null}} [options]
     */
    async function meshesOf(datasetId, options = {}) {
      // A glTF drawn on its own (a type's picture from the server, SA-362), meshed every time and never kept.
      if (options.gltf) return D.ensure(['families'], () => D.require('engines/gltf')).then((g) => g.meshes(options.gltf)).then(indexed);
      if (options.bytes) return ifc.meshes(options.bytes, { onProgress: options.onProgress }).then((m) => { ifc.release(); return indexed(m); });
      const meta = await datasets.get(datasetId);
      if (!meta) throw new Error(D.t('err.dataset.gone'));
      // The IFC engine (with IFClite's detail) is part of the key, so that a model is drawn again when another is chosen (F561 a).
      const key = datasetId + '|' + meta.updatedAt + '|' + geometryOf(datasetId) + '|' + (await ifc.engineKey());
      if (cache && cache.key === key) return cache.meshes;
      const file = await model.original(datasetId);
      // A large model from the server (data/model-server) has no IFC file: its glTF is read instead (engines/gltf). Both are part of
      // the group 'families' (src/boot.js), loaded for such a model only.
      const server = file ? null : await D.ensure(['families'], () => D.require('data/model-server').geometry(datasetId));
      if (!file && !server) throw new Error(D.t('model.err.nofile'));
      const thorough = file && geometryOf(datasetId) === 'ifcopenshell';
      const meshes = file
        ? (thorough ? openShellMeshes(file.bytes, options) : ifc.meshes(file.bytes, { onProgress: options.onProgress }).then((m) => { ifc.release(); return indexed(m); }))
        : D.require('engines/gltf').meshes(server.bytes, { onProgress: options.onProgress }).then(indexed);
      cache = { key, meshes };
      meshes.catch(() => { if (cache && cache.key === key) cache = null; });
      return meshes;
    }
    /**
     * Which program makes a model's triangles (IB-02): web-ifc, or IfcOpenShell in Python for what web-ifc draws wrongly (IFC4X3's
     * swept solids along an alignment). Kept for the session only, since Python starts only on the person's own action.
     */
    const geometryChoice = new Map();
    /** @param {string} datasetId @returns {'webifc'|'ifcopenshell'} */
    function geometryOf(datasetId) { return geometryChoice.get(datasetId) || 'webifc'; }
    /** @param {string} datasetId @param {'webifc'|'ifcopenshell'} which */
    function setGeometry(datasetId, which) { if (which === 'ifcopenshell') geometryChoice.set(datasetId, which); else geometryChoice.delete(datasetId); }
    /** IfcOpenShell's triangles (data/python-bridge `runIfcMeshes`) packed in the IFC worker; `failed` lists what it could not make. */
    async function openShellMeshes(bytes, options) {
      const made = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge.runIfcMeshes(bytes));
      const m = await ifc.packed(made.bin, { onProgress: options.onProgress });
      ifc.release();
      return Object.assign(indexed(m), { failed: m.failed || [] });
    }
    /** Forget the kept meshes (the dataset was removed, or memory is needed); a glTF worker runs only once its group has loaded. */
    function clearCache() { cache = null; ifc.terminate(); if (D.has('engines/gltf')) D.require('engines/gltf').terminate(); }

    /**
     * Details and culling on the graphics card (PLAN AJ): every element's bounding sphere in a float texture, read in the vertex
     * shader by the element's number (the engines' per-vertex `elems`), so that an element smaller on screen than a number of
     * pixels is moved out of view for each picture without any work on the main thread. The drawing and the picking share it.
     */
    const CULL_WIDTH = 1024;
    /** The detail levels: the smallest size in CSS pixels an element is drawn at. */
    const DETAIL = { all: 0, fewer: 2, coarse: 6 };
    /** A model with more triangles than this starts without its smallest parts. */
    const DETAIL_AUTO = 2000000;
    const CULL_DECL = 'attribute float elemIndex;\nuniform highp sampler2D cullSpheres;\nuniform float cullScale;\nuniform float cullPixels;\nuniform float cullPersp;\n';
    const CULL_CODE = '\nif (cullPixels > 0.0) {\n  int ci = int(elemIndex + 0.5);\n  vec4 sph = texelFetch(cullSpheres, ivec2(ci % ' + CULL_WIDTH + ', ci / ' + CULL_WIDTH + '), 0);\n' +
      '  vec4 cv = modelViewMatrix * vec4(sph.xyz, 1.0);\n  float depth = cullPersp > 0.5 ? max(-cv.z, 0.0001) : 1.0;\n' +
      '  if (sph.w * cullScale / depth < cullPixels) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n}\n';
    /** The spheres of the elements by their number, or null when the meshes lack the numbers (meshes of other formats). */
    function cullSpheres(m) {
      if (!m.stats.length || m.stats.some((s) => typeof s[6] !== 'number')) return null;
      if (m.batches.some((b) => !b.points && !(b.elems && b.elems.length * 3 === b.positions.length))) return null;
      let count = 0;
      for (const s of m.stats) count = Math.max(count, s[6] + 1);
      const rows = Math.max(1, Math.ceil(count / CULL_WIDTH));
      const data = new Float32Array(CULL_WIDTH * rows * 4);
      for (const s of m.stats) {
        const o = s[6] * 4; const a = s[3]; const b = s[4];
        if (!(b[0] >= a[0])) continue;
        data[o] = (a[0] + b[0]) / 2; data[o + 1] = (a[1] + b[1]) / 2; data[o + 2] = (a[2] + b[2]) / 2;
        data[o + 3] = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2;
      }
      return { data, width: CULL_WIDTH, height: rows };
    }

    function indexed(m) {
      /** @type {Map<number, number[]>} element -> flat [batch, first index, index count] */
      const byElement = new Map();
      const r = m.ranges;
      for (let i = 0; i < r.length; i += 4) {
        let list = byElement.get(r[i]);
        if (!list) { list = []; byElement.set(r[i], list); }
        list.push(r[i + 1], r[i + 2], r[i + 3]);
      }
      // s[5]: the take-off measures [plan area, side area, length, height] (engines/ifc, engines/gltf), absent in meshes kept from before.
      const statsById = new Map(m.stats.map((s) => [s[0], { area: s[1], volume: s[2], min: s[3], max: s[4], plan: s[5] ? s[5][0] : null, side: s[5] ? s[5][1] : null,
        length: s[5] ? s[5][2] : null, height: s[5] ? s[5][3] : null }]));
      let triangles = 0; let points = 0;
      for (const b of m.batches) { if (b.points) points += b.index.length; else triangles += b.index.length / 3; }
      const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (const s of statsById.values()) for (let k = 0; k < 3; k++) { if (s.min[k] < box.min[k]) box.min[k] = s.min[k]; if (s.max[k] > box.max[k]) box.max[k] = s.max[k]; }
      return { batches: m.batches, byElement, stats: statsById, elements: m.elements, triangles, points, box, focus: focusBox(statsById, box), coordination: m.coordination || null, cull: cullSpheres(m) };
    }
    /** What the camera aims at: the elements without the odd one far away (a site marker can be hundreds of metres off). */
    /** The inverse of a column-major 4×4 matrix, or null when it has none. @param {number[]} m @returns {number[]|null} */
    function invert4(m) {
      const inv = new Array(16);
      inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
      inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
      inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
      inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
      inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
      inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
      inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
      inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
      inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
      inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
      inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
      inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
      inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
      inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
      inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
      inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
      const det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
      if (!det) return null;
      return inv.map((v) => v / det);
    }
    /**
     * A point of the 3D view in the model's own coordinates. web-ifc moved the model near the origin with its coordination matrix
     * (column-major 4×4) and gives Y up, while IFC and BCF have Z up: the matrix is undone, then (x, y, z) becomes (x, -z, y).
     * @param {number[]|null} m the coordination matrix @param {number[]} p @returns {number[]}
     */
    function toIfc(m, p) {
      let w = p;
      const inv = m && m.length === 16 ? invert4(m) : null;
      if (inv) w = [inv[0] * p[0] + inv[4] * p[1] + inv[8] * p[2] + inv[12], inv[1] * p[0] + inv[5] * p[1] + inv[9] * p[2] + inv[13], inv[2] * p[0] + inv[6] * p[1] + inv[10] * p[2] + inv[14]];
      return [w[0], -w[2], w[1]];
    }
    /**
     * The inverse of toIfc: a point in the model's own coordinates (Z up) as a point of the 3D view.
     * @param {number[]|null} m the coordination matrix @param {number[]} p @returns {number[]}
     */
    function fromIfc(m, p) {
      const w = [p[0], p[2], -p[1]];
      if (!(m && m.length === 16)) return w;
      return [m[0] * w[0] + m[4] * w[1] + m[8] * w[2] + m[12], m[1] * w[0] + m[5] * w[1] + m[9] * w[2] + m[13], m[2] * w[0] + m[6] * w[1] + m[10] * w[2] + m[14]];
    }
    /** A direction in the model's own coordinates as a direction of the 3D view (the matrix without its move). */
    function fromIfcDir(m, d) {
      const w = [d[0], d[2], -d[1]];
      if (!(m && m.length === 16)) return w;
      return [m[0] * w[0] + m[4] * w[1] + m[8] * w[2], m[1] * w[0] + m[5] * w[1] + m[9] * w[2], m[2] * w[0] + m[6] * w[1] + m[10] * w[2]];
    }
    /**
     * The standard views as directions from what is shown to the camera, in the model's own axes (X east, Y north, Z up); the top
     * and bottom views lean a hair to the south so that north stays up on the screen. The keys 1–7 follow this order.
     */
    const VIEWS = { top: [0, -0.001, 1], front: [0, -1, 0], right: [1, 0, 0], back: [0, 1, 0], left: [-1, 0, 0], bottom: [0, -0.001, -1], iso: [0.6, -0.62, 0.5] };
    const VIEW_ORDER = ['top', 'front', 'right', 'back', 'left', 'bottom', 'iso'];
    /**
     * A section box in the model's own coordinates as six BCF clipping planes: a location on the plane and a direction that points
     * to the side cut away (BCF-XML: "the Direction vector points in the invisible direction").
     * @param {{min: number[], max: number[]}} box @returns {Array<{location: number[], direction: number[]}>}
     */
    function boxPlanes(box) {
      const centre = [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2);
      const out = [];
      for (let k = 0; k < 3; k++) {
        const at = (v) => centre.map((c, i) => (i === k ? v : c));
        const axis = (s) => [0, 1, 2].map((i) => (i === k ? s : 0));
        out.push({ location: at(box.min[k]), direction: axis(-1) }, { location: at(box.max[k]), direction: axis(1) });
      }
      return out;
    }
    /**
     * The box of clipping planes that all stand across an axis of the model, or null for planes at other angles; an axis without a
     * plane takes the bounds given.
     * @param {Array<{location: number[], direction: number[]}>} planes @param {{min: number[], max: number[]}} bounds
     */
    function boxOfPlanes(planes, bounds) {
      const box = { min: bounds.min.slice(), max: bounds.max.slice() };
      for (const c of planes || []) {
        const d = c.direction; const len = Math.hypot(d[0], d[1], d[2]) || 1;
        const k = [0, 1, 2].find((i) => Math.abs(Math.abs(d[i] / len) - 1) < 1e-6);
        if (k === undefined) return null;
        if (d[k] < 0) box.min[k] = c.location[k]; else box.max[k] = c.location[k];
      }
      return box;
    }
    function focusBox(stats, whole) {
      const list = Array.from(stats.values()).filter((s) => Number.isFinite(s.min[0]));
      if (list.length < 20) return whole;
      const centres = [0, 1, 2].map((k) => list.map((s) => (s.min[k] + s.max[k]) / 2).sort((a, b) => a - b));
      const bounds = centres.map((c) => {
        const lo = c[Math.floor(c.length * 0.02)]; const hi = c[Math.ceil(c.length * 0.98) - 1];
        const margin = Math.max((hi - lo) * 0.25, 1);
        return [lo - margin, hi + margin];
      });
      const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (const s of list) {
        let inside = true;
        for (let k = 0; k < 3; k++) { const c = (s.min[k] + s.max[k]) / 2; if (c < bounds[k][0] || c > bounds[k][1]) inside = false; }
        if (!inside) continue;
        for (let k = 0; k < 3; k++) { if (s.min[k] < box.min[k]) box.min[k] = s.min[k]; if (s.max[k] > box.max[k]) box.max[k] = s.max[k]; }
      }
      return Number.isFinite(box.min[0]) ? box : whole;
    }

    /** The index ranges of some elements in one batch, as a new index array. */
    function indexFor(meshes, batchNo, ids) {
      const source = meshes.batches[batchNo].index;
      let size = 0;
      const picks = [];
      for (const id of ids) {
        const list = meshes.byElement.get(id);
        if (!list) continue;
        for (let i = 0; i < list.length; i += 3) if (list[i] === batchNo) { picks.push(list[i + 1], list[i + 2]); size += list[i + 2]; }
      }
      const out = new Uint32Array(size);
      let at = 0;
      for (let i = 0; i < picks.length; i += 2) { out.set(source.subarray(picks[i], picks[i] + picks[i + 1]), at); at += picks[i + 1]; }
      return out;
    }

    /**
     * Draws a model into a container.
     * @param {HTMLElement} container
     * @param {{datasetId: string, visible?: number[]|null, selected?: number[], view?: any, colors?: Array<{color: string, ids: number[]}>|null, bytes?: Uint8Array|ArrayBuffer|null}} def
     * @param {{onSelect?: (id: number|null) => void, onProgress?: (elements: number) => void, navigation?: boolean, label?: string,
     *   onProjection?: (kind: string) => void, onSection?: (planes: any[]) => void, pixelRatio?: number}} [options] `navigation` adds the keys and the double click of an interactive view;
     *   `pixelRatio` draws at that many pixels per CSS pixel instead of the screen's (1 for pictures of a set size)
     * @returns {Promise<any>} handle: info, select(ids, {fit}), setVisible(ids), fit(ids, dir), standardView(name),
     *   setProjection(kind), projection(), pivotAt(x, y), setViewpoint(vp), onView(fn), view(), png(scale), resize(), destroy(), and
     *   `adapter`, the callbacks of dm-view-bar (pan, dolly, fit to all, turn about the vertical)
     */
    async function render(container, def, options = {}) {
      const THREE = await ensureThree();
      const meshes = def.meshes || await meshesOf(def.datasetId, { onProgress: options.onProgress, bytes: def.bytes || null, gltf: def.gltf || null });
      let renderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: !!options.preserve });
      } catch (_err) { throw new Error(D.t('model.err.webgl')); }
      const tk = theme.tokens();
      const width = () => Math.max(1, container.clientWidth || options.width || 800);
      const height = () => Math.max(1, container.clientHeight || options.height || 500);
      renderer.setPixelRatio(options.pixelRatio || Math.min(globalThis.devicePixelRatio || 1, 2));
      renderer.localClippingEnabled = true;
      renderer.setSize(width(), height());
      const canvas = renderer.domElement;
      canvas.classList.add('dm-model-canvas');
      container.appendChild(canvas);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(tk.background);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 2.2));
      const sun = new THREE.DirectionalLight(0xffffff, 1.6);
      sun.position.set(1, 2, 1.5);
      scene.add(sun);
      const persp = new THREE.PerspectiveCamera(45, width() / height(), 0.1, 1000);
      /** The orthographic camera, made the first time it is chosen. @type {any} */ let ortho = null;
      /** The camera in use: one of the two. @type {any} */ let camera = persp;
      const controls = new controlsLib.OrbitControls(camera, canvas);
      controls.enableDamping = false;
      controls.zoomToCursor = true;

      const pickScene = new THREE.Scene();
      pickScene.background = new THREE.Color(0, 0, 0);
      // Picking cuts where the drawing cuts, so that a section never gives an element that is not shown.
      const pickMaterial = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        clipping: true,
        vertexShader: 'attribute vec3 pickColor; varying vec3 vPick;\n#include <clipping_planes_pars_vertex>\nvoid main() { vPick = pickColor;\n#include <begin_vertex>\n#include <project_vertex>\n#include <clipping_planes_vertex>\n}',
        fragmentShader: 'varying vec3 vPick;\n#include <clipping_planes_pars_fragment>\nvoid main() {\n#include <clipping_planes_fragment>\ngl_FragColor = vec4(vPick, 1.0); }',
      });
      // Points (a point cloud's batch, engines/gltf) are drawn a few pixels wide whatever the distance, and picked the same way.
      const ratio = () => renderer.getPixelRatio();
      const pickPointMaterial = new THREE.ShaderMaterial({
        clipping: true,
        uniforms: { size: { value: (POINT_SIZE + 2) * ratio() } },
        vertexShader: 'uniform float size; attribute vec3 pickColor; varying vec3 vPick;\n#include <clipping_planes_pars_vertex>\nvoid main() { vPick = pickColor;\n#include <begin_vertex>\n#include <project_vertex>\ngl_PointSize = size;\n#include <clipping_planes_vertex>\n}',
        fragmentShader: pickMaterial.fragmentShader,
      });
      // Culling on the graphics card (PLAN AJ): the uniforms the drawing and the picking share.
      const cullU = meshes.cull ? {
        cullSpheres: { value: Object.assign(new THREE.DataTexture(meshes.cull.data, meshes.cull.width, meshes.cull.height, THREE.RGBAFormat, THREE.FloatType), { needsUpdate: true }) },
        cullScale: { value: 1 }, cullPixels: { value: 0 }, cullPersp: { value: 1 },
      } : null;
      const culled = (vertexShader) => CULL_DECL + vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + CULL_CODE);
      const pickCullMaterial = cullU ? new THREE.ShaderMaterial({ side: THREE.DoubleSide, clipping: true, uniforms: cullU, vertexShader: culled(pickMaterial.vertexShader), fragmentShader: pickMaterial.fragmentShader }) : null;
      let detail = !cullU ? 'all' : meshes.triangles > DETAIL_AUTO ? 'fewer' : 'all';
      if (cullU) canvas.setAttribute('data-model-detail', detail);
      /** The cull uniforms for the camera in use: pixels per metre at one metre's depth (perspective) or on the screen (orthographic). */
      function updateCull() {
        if (!cullU) return;
        const px = canvas.clientHeight || height();
        if (camera.isOrthographicCamera) { cullU.cullScale.value = px * camera.zoom / Math.max(1e-6, camera.top - camera.bottom); cullU.cullPersp.value = 0; }
        else { cullU.cullScale.value = px / (2 * Math.tan((camera.fov * Math.PI) / 360)); cullU.cullPersp.value = 1; }
        cullU.cullPixels.value = typeof detail === 'number' ? detail : DETAIL[detail] || 0;
      }
      const parts = meshes.batches.map((b) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(b.positions, 3));
        if (cullU && !b.points) geometry.setAttribute('elemIndex', new THREE.BufferAttribute(b.elems, 1));
        if (!b.points) geometry.setAttribute('normal', new THREE.BufferAttribute(b.normals, 3));
        else geometry.setAttribute('color', new THREE.BufferAttribute(b.colors, 3, true));
        geometry.setAttribute('pickColor', new THREE.BufferAttribute(b.ids, 3, true));
        geometry.setIndex(new THREE.BufferAttribute(b.index, 1));
        if (b.points) {
          const material = new THREE.PointsMaterial({ vertexColors: true, size: POINT_SIZE, sizeAttenuation: false });
          const mesh = new THREE.Points(geometry, material);
          scene.add(mesh);
          pickScene.add(new THREE.Points(geometry, pickPointMaterial));
          return { geometry, material, mesh, points: true };
        }
        const color = new THREE.Color().setRGB(b.color[0], b.color[1], b.color[2], THREE.SRGBColorSpace);
        const material = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, transparent: b.color[3] < 0.99, opacity: b.color[3], depthWrite: b.color[3] >= 0.99 });
        if (cullU) {
          material.onBeforeCompile = (shader) => { Object.assign(shader.uniforms, cullU); shader.vertexShader = culled(shader.vertexShader); };
          material.customProgramCacheKey = () => 'dataspatium-cull';
        }
        const mesh = new THREE.Mesh(geometry, material);
        scene.add(mesh);
        pickScene.add(new THREE.Mesh(geometry, pickCullMaterial || pickMaterial));
        return { geometry, material, mesh, points: false };
      });
      const highlightMaterial = new THREE.MeshLambertMaterial({ color: new THREE.Color(tk.accent), emissive: new THREE.Color(tk.accent), emissiveIntensity: 0.45, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      const highlightPoints = new THREE.PointsMaterial({ color: new THREE.Color(tk.accent), size: POINT_SIZE + 1, sizeAttenuation: false });
      /** A batch's chosen points or triangles (an index of its own over the batch's buffers), drawn in a material. */
      const drawnPart = (no, index, material, pointMaterial) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', parts[no].geometry.getAttribute('position'));
        if (!parts[no].points) geometry.setAttribute('normal', parts[no].geometry.getAttribute('normal'));
        geometry.setIndex(new THREE.BufferAttribute(index, 1));
        return parts[no].points ? new THREE.Points(geometry, pointMaterial) : new THREE.Mesh(geometry, material);
      };
      /**
       * Lets go of a part made by drawnPart. Its buffers are the batch's: three.js frees every buffer of a geometry it disposes,
       * so they are taken off first and only the part's own index is freed; the batch is otherwise drawn and picked without them.
       */
      const dropPart = (part) => {
        part.geometry.deleteAttribute('position'); part.geometry.deleteAttribute('normal');
        part.geometry.dispose();
      };
      // Colour groups: elements drawn again in a colour of their own (an issue's status, a class), under the highlight.
      const colored = new THREE.Group();
      scene.add(colored);
      /** @type {Map<string, any>} */
      const colorMaterials = new Map();
      const highlight = new THREE.Group();
      scene.add(highlight);
      /** The elements a filter leaves out, drawn see-through when it asks for it: neither picked nor counted when the view fits. */
      const ghosts = new THREE.Group();
      scene.add(ghosts);
      const ghostMaterial = new THREE.MeshLambertMaterial({ color: new THREE.Color(tk.muted), transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide });
      const ghostPoints = new THREE.PointsMaterial({ color: new THREE.Color(tk.muted), size: POINT_SIZE, sizeAttenuation: false, transparent: true, opacity: 0.2 });
      const pickTarget = new THREE.WebGLRenderTarget(1, 1);

      let destroyed = false; let scheduled = false;
      /** @type {Set<(camera: any) => void>} */ const viewListeners = new Set();
      const draw = () => { if (destroyed) return; updateCull(); renderer.render(scene, camera); for (const fn of viewListeners) fn(camera); };
      const schedule = () => { if (scheduled || destroyed) return; scheduled = true; requestAnimationFrame(() => { scheduled = false; draw(); }); };
      controls.addEventListener('change', schedule);

      /** The elements a filter or an isolation leaves, or null when all are shown. @type {number[]|null} */
      let visibleIds = null;
      const wholeSize = Math.hypot(meshes.box.max[0] - meshes.box.min[0], meshes.box.max[1] - meshes.box.min[1], meshes.box.max[2] - meshes.box.min[2]);
      const focusRadius = Math.max(0.5, Math.hypot(meshes.focus.max[0] - meshes.focus.min[0], meshes.focus.max[1] - meshes.focus.min[1], meshes.focus.max[2] - meshes.focus.min[2]) / 2);
      /** The centre and radius of some elements, of the shown ones when a filter narrows the view, or of the model without odd ones. */
      function sphereOf(ids) {
        const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
        const take = (s) => { for (let k = 0; k < 3; k++) { if (s.min[k] < min[k]) min[k] = s.min[k]; if (s.max[k] > max[k]) max[k] = s.max[k]; } };
        const list = ids && ids.length ? ids : visibleIds;
        if (list && list.length) for (const id of list) { const s = meshes.stats.get(id); if (s) take(s); }
        if (!Number.isFinite(min[0])) take(meshes.focus);
        if (!Number.isFinite(min[0])) { min[0] = min[1] = min[2] = -1; max[0] = max[1] = max[2] = 1; }
        return { centre: new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2), radius: Math.max(0.5, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2) };
      }
      /** The frustum of the orthographic camera for a height of the view in metres; the zoom is left as it is. */
      function frameOrtho(viewHeight) {
        const aspect = width() / height();
        ortho.top = viewHeight / 2; ortho.bottom = -viewHeight / 2; ortho.left = -viewHeight * aspect / 2; ortho.right = viewHeight * aspect / 2;
        ortho.updateProjectionMatrix();
      }
      /**
       * Aims the camera at some elements, or at what is shown, from a direction of the view (from what is shown towards the camera;
       * by default from above in the south-east).
       * @param {number[]|null} [ids] @param {number[]} [dir]
       */
      function fit(ids, dir) {
        const { centre, radius } = sphereOf(ids);
        const towards = new THREE.Vector3().fromArray(dir || [0.6, 0.5, 0.62]).normalize();
        const aspect = width() / height();
        const margin = aspect < 1 ? 1.1 / aspect : 1.05;
        const distance = radius / Math.sin((persp.fov * Math.PI / 180) / 2) * margin;
        if (camera === ortho) {
          ortho.zoom = 1;
          frameOrtho(2 * radius * margin);
          const back = Math.max(distance, radius * 4);
          ortho.position.copy(centre).addScaledVector(towards, back);
          ortho.near = 0.01; ortho.far = Math.max((back + radius) * 4, wholeSize * 4);
        } else {
          persp.near = Math.max(radius / 1000, 0.01);
          persp.far = Math.max((distance + radius) * 20, wholeSize * 4);
          persp.position.copy(centre).addScaledVector(towards, distance);
        }
        camera.updateProjectionMatrix();
        controls.target.copy(centre);
        controls.update();
        schedule();
      }
      /** One of the standard views of what is shown (top, front, right, back, left, bottom, iso). */
      function standardView(name) {
        const d = VIEWS[name];
        if (!d) return false;
        fit(null, fromIfcDir(meshes.coordination, d));
        return true;
      }
      const projection = () => (camera === ortho ? 'orthographic' : 'perspective');
      /**
       * Changes between the perspective and the orthographic camera from the same place: what is shown keeps its size. `height`
       * sets the height of an orthographic view in metres (a BCF viewpoint, a saved chart).
       * @param {string} kind perspective|orthographic @param {{height?: number}} [opts] @returns {string} the projection in use
       */
      function setProjection(kind, opts = {}) {
        if (kind !== 'orthographic' && kind !== 'perspective') return projection();
        if (kind === projection() && !(opts.height > 0)) return kind;
        const target = controls.target.clone();
        const offset = camera.position.clone().sub(target);
        const dist = Math.max(offset.length(), 1e-3);
        const dir = offset.normalize();
        const shown = camera === ortho ? (ortho.top - ortho.bottom) / ortho.zoom : 2 * dist * Math.tan(persp.fov * Math.PI / 360);
        if (kind === 'orthographic') {
          if (!ortho) ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
          ortho.zoom = 1;
          frameOrtho(opts.height > 0 ? opts.height : shown);
          const back = Math.max(dist, focusRadius * 2);
          ortho.position.copy(target).addScaledVector(dir, back);
          ortho.near = 0.01; ortho.far = Math.max((back + focusRadius) * 4, wholeSize * 4);
          camera = ortho;
        } else {
          const d = Math.max(shown / (2 * Math.tan(persp.fov * Math.PI / 360)), 0.05);
          persp.position.copy(target).addScaledVector(dir, d);
          persp.near = Math.max(d / 1000, 0.01); persp.far = Math.max((d + focusRadius) * 20, wholeSize * 4);
          camera = persp;
        }
        camera.updateProjectionMatrix();
        camera.lookAt(target);
        controls.object = camera;
        controls.update();
        schedule();
        if (options.onProjection) options.onProjection(projection());
        return projection();
      }
      /**
       * A BCF viewpoint's camera, perspective or orthographic, in the model's own coordinates: the view goes there and turns about
       * the point ahead of it that is nearest the model. Returns false when the viewpoint has no camera.
       * @param {any} vp
       */
      function setViewpoint(vp) {
        // The viewpoint's lines (a saved view's measurements) are drawn also when it has no camera.
        setLines(vp && Array.isArray(vp.lines) ? vp.lines : []);
        const pc = vp && vp.perspective_camera; const oc = vp && vp.orthogonal_camera;
        const c = pc || oc;
        const xyz = (p) => { const v = p ? [Number(p.x), Number(p.y), Number(p.z)] : []; return v.length === 3 && v.every(Number.isFinite) ? v : null; };
        const at = c ? xyz(c.camera_view_point) : null; const towards = c ? xyz(c.camera_direction) : null;
        if (!at || !towards || !Math.hypot(towards[0], towards[1], towards[2])) return false;
        const pos = new THREE.Vector3().fromArray(fromIfc(meshes.coordination, at));
        const dir = new THREE.Vector3().fromArray(fromIfcDir(meshes.coordination, towards)).normalize();
        const { centre, radius } = sphereOf(null);
        const ahead = Math.max(centre.clone().sub(pos).dot(dir), radius * 0.1, 0.5);
        const target = pos.clone().addScaledVector(dir, ahead);
        controls.target.copy(target);
        if (oc) {
          camera.position.copy(pos);
          const scale = Number(oc.view_to_world_scale);
          setProjection('orthographic', { height: scale > 0 ? scale : radius * 2 });
        } else {
          if (camera === ortho) setProjection('perspective');
          const fov = Number(pc.field_of_view);
          if (fov >= 10 && fov <= 120) persp.fov = fov;
          persp.position.copy(pos);
          persp.near = Math.max(ahead / 1000, 0.01); persp.far = Math.max((ahead + radius) * 20, wholeSize * 4);
          persp.updateProjectionMatrix();
        }
        setSection(Array.isArray(vp.clipping_planes) ? vp.clipping_planes.map((c) => ({ location: xyz(c.location), direction: xyz(c.direction) })) : []);
        controls.update();
        schedule();
        return true;
      }
      /** The section as three.js planes (the side kept is where the distance is positive). @type {any[]} */
      let clipPlanes = [];
      /** The section in BCF's form, in the model's own coordinates. @type {Array<{location: number[], direction: number[]}>} */
      let section = [];
      /**
       * Cuts the view with clipping planes in BCF's form in the model's own coordinates (a section box is six of them); an empty
       * list takes the section away. Returns the number of planes.
       * @param {Array<{location: number[]|null, direction: number[]|null}>|null} list
       */
      function setSection(list) {
        const ok = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
        section = (list || []).filter((c) => c && ok(c.location) && ok(c.direction) && Math.hypot(c.direction[0], c.direction[1], c.direction[2]) > 0)
          .map((c) => ({ location: c.location.slice(), direction: c.direction.slice() }));
        clipPlanes = section.map((c) => new THREE.Plane().setFromNormalAndCoplanarPoint(
          new THREE.Vector3().fromArray(fromIfcDir(meshes.coordination, c.direction)).normalize().negate(),
          new THREE.Vector3().fromArray(fromIfc(meshes.coordination, c.location))));
        const planes = clipPlanes.length ? clipPlanes : null;
        for (const part of parts) part.material.clippingPlanes = planes;
        highlightMaterial.clippingPlanes = planes; highlightPoints.clippingPlanes = planes;
        pickMaterial.clippingPlanes = planes; pickPointMaterial.clippingPlanes = planes;
        if (pickCullMaterial) pickCullMaterial.clippingPlanes = planes;
        for (const m of colorMaterials.values()) m.clippingPlanes = planes;
        ghostMaterial.clippingPlanes = planes; ghostPoints.clippingPlanes = planes;
        schedule();
        if (options.onSection) options.onSection(section.map((c) => ({ location: c.location.slice(), direction: c.direction.slice() })));
        return section.length;
      }
      /**
       * The box of some elements (or of the model without odd ones) in the model's own coordinates, for the section's sliders.
       * @param {number[]|null} [ids] @returns {{min: number[], max: number[]}}
       */
      function boundsIfc(ids) {
        const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
        const boxes = ids && ids.length ? ids.map((id) => meshes.stats.get(id)).filter(Boolean) : [meshes.focus];
        for (const b of boxes) {
          for (let i = 0; i < 8; i++) {
            const p = toIfc(meshes.coordination, [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]);
            for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; }
          }
        }
        return Number.isFinite(min[0]) ? { min, max } : { min: [-1, -1, -1], max: [1, 1, 1] };
      }
      /** @type {number[]} */
      let marked = [];
      /** Marks elements; `fit` aims the camera at them too. */
      function select(ids, opts = {}) {
        marked = (ids || []).filter((id) => meshes.byElement.has(id));
        while (highlight.children.length) dropPart(highlight.children.pop());
        const list = marked;
        if (list.length) {
          meshes.batches.forEach((b, no) => {
            const index = indexFor(meshes, no, list);
            if (index.length) highlight.add(drawnPart(no, index, highlightMaterial, highlightPoints));
          });
        }
        if (opts.fit && list.length) fit(list); else schedule();
        return list.length;
      }
      /**
       * Colours groups of elements: [{color: '#rrggbb', ids: [...]}]. An empty list takes the colours away. Returns the
       * number of meshes drawn in colour.
       * @param {Array<{color: string, ids: number[]}>} groups
       */
      function setColors(groups) {
        while (colored.children.length) dropPart(colored.children.pop());
        for (const g of groups || []) {
          const ids = (g.ids || []).filter((id) => meshes.byElement.has(id));
          if (!ids.length || !g.color) continue;
          let material = colorMaterials.get(g.color);
          if (!material) {
            material = new THREE.MeshLambertMaterial({ color: new THREE.Color(g.color), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, clippingPlanes: clipPlanes.length ? clipPlanes : null });
            colorMaterials.set(g.color, material);
          }
          let pointMaterial = colorMaterials.get(g.color + ' points');
          if (!pointMaterial) {
            pointMaterial = new THREE.PointsMaterial({ color: new THREE.Color(g.color), size: POINT_SIZE, sizeAttenuation: false, clippingPlanes: clipPlanes.length ? clipPlanes : null });
            colorMaterials.set(g.color + ' points', pointMaterial);
          }
          meshes.batches.forEach((b, no) => {
            const index = indexFor(meshes, no, ids);
            if (index.length) colored.add(drawnPart(no, index, material, pointMaterial));
          });
        }
        schedule();
        return colored.children.length;
      }
      /**
       * Shows only these elements (null = all); with {ghost: true} the others are drawn see-through instead of hidden (PLAN 25 T1).
       * @param {number[]|null} ids @param {{ghost?: boolean}} [options]
       */
      function setVisible(ids, options) {
        visibleIds = ids ? ids.slice() : null;
        meshes.batches.forEach((b, no) => {
          const index = ids ? indexFor(meshes, no, ids) : b.index;
          parts[no].geometry.setIndex(new THREE.BufferAttribute(index, 1));
        });
        while (ghosts.children.length) dropPart(ghosts.children.pop());
        let ghosted = 0;
        if (ids && options && options.ghost) {
          const kept = new Set(ids);
          const rest = Array.from(meshes.byElement.keys()).filter((id) => !kept.has(id));
          ghosted = rest.length;
          meshes.batches.forEach((_b, no) => {
            const index = indexFor(meshes, no, rest);
            if (index.length) ghosts.add(drawnPart(no, index, ghostMaterial, ghostPoints));
          });
        }
        canvas.setAttribute('data-model-ghosts', String(ghosted));
        canvas.setAttribute('data-model-shown', ids ? String(ids.length) : 'all');
        schedule();
      }
      /** The element under a point of the canvas (CSS pixels from its top left), or null. */
      function pickAt(x, y) {
        const ratio = renderer.getPixelRatio();
        const w = canvas.width; const h = canvas.height;
        const previous = camera.view ? Object.assign({}, camera.view) : null;
        camera.setViewOffset(w, h, Math.round(x * ratio), Math.round(y * ratio), 1, 1);
        const background = renderer.getRenderTarget();
        renderer.setRenderTarget(pickTarget);
        updateCull();
        renderer.render(pickScene, camera);
        const pixel = new Uint8Array(4);
        renderer.readRenderTargetPixels(pickTarget, 0, 0, 1, 1, pixel);
        renderer.setRenderTarget(background);
        camera.clearViewOffset();
        if (previous && previous.enabled) camera.setViewOffset(previous.fullWidth, previous.fullHeight, previous.offsetX, previous.offsetY, previous.width, previous.height);
        const id = (pixel[0] << 16) | (pixel[1] << 8) | pixel[2];
        return id || null;
      }
      const raycaster = new THREE.Raycaster();
      /** Where a ray through a point of the canvas meets an element, against the element's own triangles; null when it misses. */
      function pointAt(x, y, id) {
        const list = meshes.byElement.get(id);
        if (!list) return null;
        raycaster.setFromCamera(new THREE.Vector2(x / width() * 2 - 1, 1 - y / height() * 2), camera);
        const ray = raycaster.ray;
        const a = new THREE.Vector3(); const b = new THREE.Vector3(); const c = new THREE.Vector3(); const hit = new THREE.Vector3();
        let best = Infinity; let point = null;
        // A point counts when the ray passes within a few pixels of it; the nearest such point along the ray wins.
        const o = ray.origin; const dir = ray.direction;
        const perPixel = camera === ortho ? (ortho.top - ortho.bottom) / ortho.zoom / height() : 2 * Math.tan(persp.fov * Math.PI / 360) / height();
        const reach = (POINT_SIZE + 2) * perPixel;
        for (let i = 0; i < list.length; i += 3) {
          const batch = meshes.batches[list[i]]; const pos = batch.positions; const index = batch.index;
          if (batch.points) {
            for (let k = list[i + 1], end = list[i + 1] + list[i + 2]; k < end; k++) {
              const v = index[k] * 3;
              const dx = pos[v] - o.x; const dy = pos[v + 1] - o.y; const dz = pos[v + 2] - o.z;
              const along = dx * dir.x + dy * dir.y + dz * dir.z;
              if (along <= 0 || along * along >= best) continue;
              const r = camera === ortho ? reach : reach * along;
              if (dx * dx + dy * dy + dz * dz - along * along > r * r) continue;
              hit.set(pos[v], pos[v + 1], pos[v + 2]);
              if (clipPlanes.some((pl) => pl.distanceToPoint(hit) < 0)) continue;
              best = along * along; point = hit.clone();
            }
            continue;
          }
          for (let k = list[i + 1], end = list[i + 1] + list[i + 2]; k < end; k += 3) {
            a.fromArray(pos, index[k] * 3); b.fromArray(pos, index[k + 1] * 3); c.fromArray(pos, index[k + 2] * 3);
            if (!ray.intersectTriangle(a, b, c, false, hit)) continue;
            if (clipPlanes.some((pl) => pl.distanceToPoint(hit) < 0)) continue;
            const d = hit.distanceToSquared(ray.origin);
            if (d < best) { best = d; point = hit.clone(); }
          }
        }
        return point;
      }
      /** The elements drawn now: the ones shown (setVisible), not those drawn see-through. */
      const shownIds = () => (visibleIds ? visibleIds : Array.from(meshes.byElement.keys()));
      /** An element's box in the view's coordinates (from the meshes' stats), or null. @param {number} id */
      function boxOf(id) {
        const st = meshes.stats.get(id);
        return st ? new THREE.Box3(new THREE.Vector3().fromArray(st.min), new THREE.Vector3().fromArray(st.max)) : null;
      }
      /**
       * Every element shown at a point of the canvas, through the whole depth of the model as a section would show it, the one
       * nearest the eye first: [{id, point}] with the point where the ray first meets it (in the view's coordinates). What Markera
       * lists in the inspector; the section cuts here as in the picture. @param {number} x @param {number} y
       */
      function elementsAt(px, py) {
        // Through the middle of the pixel that pickAt reads, so that the element it gives is met here too.
        const ratio = renderer.getPixelRatio();
        const x = (Math.round(px * ratio) + 0.5) / ratio; const y = (Math.round(py * ratio) + 0.5) / ratio;
        // The camera as it stands now, also before the next drawing (a standard view just chosen).
        camera.updateMatrixWorld();
        raycaster.setFromCamera(new THREE.Vector2(x / width() * 2 - 1, 1 - y / height() * 2), camera);
        const ray = raycaster.ray.clone();
        const out = [];
        for (const id of shownIds()) {
          const box = boxOf(id);
          // A point cloud's or a line's box may be flat: the ray only has to come near it.
          if (!box || !ray.intersectsBox(box.expandByScalar(0.05))) continue;
          const p = pointAt(x, y, id);
          if (p) out.push({ id, point: p.toArray(), d: p.distanceTo(ray.origin) });
        }
        out.sort((a, b) => a.d - b.d);
        return out.map((o) => ({ id: o.id, point: o.point }));
      }
      /**
       * Every element shown that a rectangle of the canvas meets (CSS pixels, any two corners), through the whole depth: one of its
       * triangles, lines' or points' within the rectangle and in front of the eye, on the side a section keeps. The nearest the eye
       * first ([{id, point}], the point the nearest corner of its box). Long models are read in parts, so that the page stays
       * responsive. @param {number[]} rect [x0, y0, x1, y1] @returns {Promise<Array<{id: number, point: number[]}>>}
       */
      async function elementsIn(rect) {
        const x0 = Math.min(rect[0], rect[2]); const x1 = Math.max(rect[0], rect[2]);
        const y0 = Math.min(rect[1], rect[3]); const y1 = Math.max(rect[1], rect[3]);
        const w = width(); const hgt = height();
        camera.updateMatrixWorld();
        const view = camera.matrixWorldInverse; const proj = camera.projectionMatrix;
        const v = new THREE.Vector3();
        /** A point in canvas pixels, or null behind the eye. */
        const screen = (px, py, pz) => {
          v.set(px, py, pz).applyMatrix4(view);
          if (v.z >= 0 && camera !== ortho) return null;
          v.applyMatrix4(proj);
          return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * hgt];
        };
        const inside = (p) => p && p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
        const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
        const segsMeet = (a, b, c, d) => { const d1 = cross(c, d, a); const d2 = cross(c, d, b); const d3 = cross(a, b, c); const d4 = cross(a, b, d); return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)); };
        const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
        const inTri = (p, a, b, c) => { const s1 = cross(a, b, p); const s2 = cross(b, c, p); const s3 = cross(c, a, p); return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0); };
        /** Whether a triangle on the canvas meets the rectangle. */
        const meets = (a, b, c) => {
          if (inside(a) || inside(b) || inside(c)) return true;
          if (corners.some((q) => inTri(q, a, b, c))) return true;
          const edges = [[a, b], [b, c], [c, a]];
          for (let k = 0; k < 4; k++) { const q = corners[k]; const r = corners[(k + 1) % 4]; if (edges.some((e) => segsMeet(e[0], e[1], q, r))) return true; }
          return false;
        };
        const kept = (px, py, pz) => !clipPlanes.length || !clipPlanes.some((pl) => pl.distanceToPoint(v.set(px, py, pz)) < 0);
        const found = [];
        let started = performance.now();
        for (const id of shownIds()) {
          if (performance.now() - started > 15) { await new Promise((r) => setTimeout(r, 0)); started = performance.now(); camera.updateMatrixWorld(); }
          const box = boxOf(id);
          if (!box) continue;
          // The box's corners on the canvas first: an element whose box lies wholly outside the rectangle is not read.
          const pts = [];
          for (const cx of [box.min.x, box.max.x]) for (const cy of [box.min.y, box.max.y]) for (const cz of [box.min.z, box.max.z]) pts.push(screen(cx, cy, cz));
          const front = pts.filter(Boolean);
          if (front.length === 8 && (Math.max(...front.map((p) => p[0])) < x0 || Math.min(...front.map((p) => p[0])) > x1 || Math.max(...front.map((p) => p[1])) < y0 || Math.min(...front.map((p) => p[1])) > y1)) continue;
          if (!front.length) continue;
          const list = meshes.byElement.get(id);
          let hit = false;
          for (let i = 0; i < list.length && !hit; i += 3) {
            const batch = meshes.batches[list[i]]; const pos = batch.positions; const index = batch.index;
            const end = list[i + 1] + list[i + 2];
            if (batch.points) {
              for (let k = list[i + 1]; k < end && !hit; k++) { const q = index[k] * 3; if (kept(pos[q], pos[q + 1], pos[q + 2]) && inside(screen(pos[q], pos[q + 1], pos[q + 2]))) hit = true; }
              continue;
            }
            for (let k = list[i + 1]; k < end && !hit; k += 3) {
              const qa = index[k] * 3; const qb = index[k + 1] * 3; const qc = index[k + 2] * 3;
              if (!kept(pos[qa], pos[qa + 1], pos[qa + 2]) && !kept(pos[qb], pos[qb + 1], pos[qb + 2]) && !kept(pos[qc], pos[qc + 1], pos[qc + 2])) continue;
              const a = screen(pos[qa], pos[qa + 1], pos[qa + 2]); const b = screen(pos[qb], pos[qb + 1], pos[qb + 2]); const c = screen(pos[qc], pos[qc + 1], pos[qc + 2]);
              if (a && b && c && meets(a, b, c)) hit = true;
            }
          }
          if (hit) { const near = box.clampPoint(camera.position, new THREE.Vector3()); found.push({ id, point: near.toArray(), d: near.distanceTo(camera.position) }); }
        }
        found.sort((a, b) => a.d - b.d);
        return found.map((o) => ({ id: o.id, point: o.point }));
      }
      /**
       * Elements in the order the eye sees them now, the nearest first: by the point each was met at, else by its box. A list made
       * at one camera stays right after the camera has moved. @param {Array<{id: number, point?: number[]|null}>} items
       */
      function nearestFirst(items) {
        const eye = camera.position;
        const dist = (it) => { if (it.point) return eye.distanceTo(new THREE.Vector3().fromArray(it.point)); const b = boxOf(it.id); return b ? b.distanceToPoint(eye) : Infinity; };
        return items.map((it) => ({ it, d: dist(it) })).sort((a, b) => a.d - b.d).map((x) => x.it);
      }
      // ---- Markera med rektangel: the next drag draws a rectangle over the view instead of turning it ----------------------
      let boxMode = null; let dragBox = null;
      /**
       * Markera med rektangel on (`onBox(rect, add)` gets the rectangle in canvas pixels and whether Shift was held) or off (null):
       * while on, a drag draws the rectangle and the view does not turn. @param {((rect: number[], add: boolean) => void)|null} onBox
       */
      function setBoxMode(onBox) {
        boxMode = onBox || null;
        controls.enabled = !boxMode && nav === 'orbit';
        canvas.toggleAttribute('data-model-box-mode', !!boxMode);
        if (!boxMode && dragBox) { dragBox.el.remove(); dragBox = null; }
      }
      const onBoxDown = (ev) => {
        if (!boxMode || !ev.isPrimary || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
        const r = canvas.getBoundingClientRect();
        const el = document.createElement('div');
        el.className = 'dm-model-dragbox';
        el.setAttribute('data-model-dragbox', '');
        container.appendChild(el);
        dragBox = { x: ev.clientX - r.left, y: ev.clientY - r.top, el, ox: canvas.offsetLeft, oy: canvas.offsetTop };
        try { canvas.setPointerCapture(ev.pointerId); } catch (_e) { /* a pointer made by a test cannot be captured */ }
        placeBox(dragBox.x, dragBox.y);
      };
      const placeBox = (x, y) => {
        const b = dragBox; if (!b) return;
        Object.assign(b.el.style, { left: (b.ox + Math.min(b.x, x)) + 'px', top: (b.oy + Math.min(b.y, y)) + 'px', width: Math.abs(x - b.x) + 'px', height: Math.abs(y - b.y) + 'px' });
      };
      const onBoxMove = (ev) => { if (!dragBox) return; const r = canvas.getBoundingClientRect(); placeBox(ev.clientX - r.left, ev.clientY - r.top); };
      const onBoxUp = (ev) => {
        if (!dragBox) return;
        const r = canvas.getBoundingClientRect();
        const b = dragBox; dragBox = null; b.el.remove();
        const x = ev.clientX - r.left; const y = ev.clientY - r.top;
        // A click without a drag chooses as a click does.
        if (Math.hypot(x - b.x, y - b.y) <= 4 || !boxMode) return;
        boxDragged = true;
        boxMode([b.x, b.y, x, y], !!ev.shiftKey);
      };
      let boxDragged = false;
      canvas.addEventListener('pointerdown', onBoxDown);
      canvas.addEventListener('pointermove', onBoxMove);
      canvas.addEventListener('pointerup', onBoxUp);
      /** The point under a point of the canvas becomes the centre the view turns about (a double click). Returns the element or null. */
      function pivotAt(x, y) {
        const id = pickAt(x, y);
        const p = id ? pointAt(x, y, id) : null;
        if (!p) return null;
        controls.target.copy(p);
        controls.update();
        schedule();
        return id;
      }
      // ---- drawing with the mouse (AD): a tool takes the clicks, and a sketch is drawn over the model ----------------------
      /** The tool that takes the clicks instead of the selection: {click(x, y, ev), move?(x, y, ev), key?(ev)}, or null. */
      let tool = null;
      /** The ray through a point of the canvas in the model's own coordinates (Z up): {origin, direction}, the direction a unit vector. */
      function rayIfc(x, y) {
        raycaster.setFromCamera(new THREE.Vector2(x / width() * 2 - 1, 1 - y / height() * 2), camera);
        const o = raycaster.ray.origin; const d = raycaster.ray.direction;
        const a = toIfc(meshes.coordination, [o.x, o.y, o.z]);
        const b = toIfc(meshes.coordination, [o.x + d.x, o.y + d.y, o.z + d.z]);
        const dir = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const n = Math.hypot(dir[0], dir[1], dir[2]) || 1;
        return { origin: a, direction: [dir[0] / n, dir[1] / n, dir[2] / n] };
      }
      /** Where a point in the model's own coordinates is on the canvas, in CSS pixels from its top left (the snap's mark). @param {number[]} p */
      function screenOf(p) {
        camera.updateMatrixWorld();
        const v = new THREE.Vector3(...fromIfc(meshes.coordination, [p[0], p[1], p[2] || 0])).project(camera);
        return [(v.x + 1) / 2 * width(), (1 - v.y) / 2 * height()];
      }
      /** The corner of an element nearest a point in the model's own coordinates, within reach metres; null when none is. */
      function cornerNear(id, p, reach) {
        const list = meshes.byElement.get(id);
        if (!list) return null;
        let best = reach * reach; let out = null;
        for (let i = 0; i < list.length; i += 3) {
          const batch = meshes.batches[list[i]]; const pos = batch.positions; const index = batch.index;
          for (let k = list[i + 1], end = list[i + 1] + list[i + 2]; k < end; k++) {
            const v = index[k] * 3;
            const q = toIfc(meshes.coordination, [pos[v], pos[v + 1], pos[v + 2]]);
            const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
            if (d < best) { best = d; out = q; }
          }
        }
        return out;
      }
      const sketchLayer = new THREE.Group();
      sketchLayer.renderOrder = 10;
      scene.add(sketchLayer);
      const sketchLine = new THREE.LineBasicMaterial({ color: new THREE.Color(tk.accent), depthTest: false, transparent: true });
      const sketchPoint = new THREE.PointsMaterial({ color: new THREE.Color(tk.accent), size: 9, sizeAttenuation: false, depthTest: false, transparent: true });
      /**
       * Draws a sketch over the model, replacing the one before: lines through points and handles at points, in the model's own
       * coordinates. @param {{lines?: number[][][], handles?: number[][]}} sketch
       */
      function setSketch(sketch) {
        while (sketchLayer.children.length) sketchLayer.children.pop().geometry.dispose();
        const at = (p) => fromIfc(meshes.coordination, [p[0], p[1], p[2] || 0]);
        for (const line of (sketch && sketch.lines) || []) {
          if (!Array.isArray(line) || line.length < 2) continue;
          const g = new THREE.BufferGeometry().setFromPoints(line.map((p) => new THREE.Vector3(...at(p))));
          sketchLayer.add(new THREE.Line(g, sketchLine));
        }
        const handles = (sketch && sketch.handles) || [];
        if (handles.length) sketchLayer.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(handles.map((p) => new THREE.Vector3(...at(p)))), sketchPoint));
        schedule();
      }
      const markLayer = new THREE.Group();
      markLayer.renderOrder = 11;
      scene.add(markLayer);
      const markLine = new THREE.LineBasicMaterial({ color: new THREE.Color(tk.warn), depthTest: false, transparent: true });
      const markPoint = new THREE.PointsMaterial({ color: new THREE.Color(tk.warn), size: 7, sizeAttenuation: false, depthTest: false, transparent: true });
      /**
       * Draws a viewpoint's lines over the model (BCF lines, as the measurements of a saved view), replacing those before, in the
       * model's own coordinates. Empty clears them. Returns how many were drawn.
       * @param {Array<{start_point: {x: number, y: number, z: number}, end_point: {x: number, y: number, z: number}}>} lines
       */
      function setLines(lines) {
        while (markLayer.children.length) markLayer.children.pop().geometry.dispose();
        const at = (p) => { const v = p ? [Number(p.x), Number(p.y), Number(p.z)] : []; return v.length === 3 && v.every(Number.isFinite) ? new THREE.Vector3(...fromIfc(meshes.coordination, v)) : null; };
        const ends = [];
        for (const l of Array.isArray(lines) ? lines : []) {
          const a = at(l && l.start_point); const b = at(l && l.end_point);
          if (!a || !b) continue;
          markLayer.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), markLine));
          ends.push(a, b);
        }
        if (ends.length) markLayer.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(ends), markPoint));
        canvas.setAttribute('data-model-lines', String(ends.length / 2));
        schedule();
        return ends.length / 2;
      }
      // ---- the plan at the model's place (PLAN 25 step 8 P1 d, data/plan-site): its height volumes and the ground ----------------
      const siteLayer = new THREE.Group();
      scene.add(siteLayer);
      const clearSite = () => { while (siteLayer.children.length) { const c = siteLayer.children.pop(); c.geometry.dispose(); c.material.dispose(); } };
      /**
       * Draws the plan at the model's place over the model, replacing what was drawn before: each volume from its bottom to its top
       * in the plan's colour, translucent, and the ground as a grid of heights, all in the model's own coordinates (Z up). Neither
       * is chosen by a click nor counted when the view fits. Null clears it.
       * @param {{volumes?: Array<{rings: number[][][], bottom: number, top: number, color?: string|null}>, ground?: {x0: number, y0: number, x1: number, y1: number, n: number, z: number[]}|null}|null} site
       * @returns {{volumes: number, ground: boolean}}
       */
      function setSite(site) {
        clearSite();
        const shown = { volumes: 0, ground: false };
        const m = meshes.coordination;
        const toView = (geometry) => {
          const pos = geometry.attributes.position;
          for (let k = 0; k < pos.count; k++) { const p = fromIfc(m, [pos.getX(k), pos.getY(k), pos.getZ(k)]); pos.setXYZ(k, p[0], p[1], p[2]); }
          pos.needsUpdate = true; geometry.computeVertexNormals(); geometry.computeBoundingSphere();
          return geometry;
        };
        const pts = (r) => r.slice(0, -1).map((p) => new THREE.Vector2(p[0], p[1]));
        for (const v of (site && site.volumes) || []) {
          if (!(v.top > v.bottom) || !v.rings || !v.rings[0] || v.rings[0].length < 4) continue;
          const shape = new THREE.Shape(pts(v.rings[0]));
          for (const hole of v.rings.slice(1)) shape.holes.push(new THREE.Path(pts(hole)));
          const g = new THREE.ExtrudeGeometry(shape, { depth: v.top - v.bottom, bevelEnabled: false });
          g.translate(0, 0, v.bottom);
          toView(g);
          const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: new THREE.Color().setStyle(v.color || tk.muted, THREE.SRGBColorSpace), transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }));
          mesh.renderOrder = 6;
          const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), new THREE.LineBasicMaterial({ color: new THREE.Color(tk.text), transparent: true, opacity: 0.45 }));
          edges.renderOrder = 7;
          siteLayer.add(mesh, edges);
          shown.volumes++;
        }
        const gr = site && site.ground;
        if (gr && gr.n >= 2 && gr.z && gr.z.length === gr.n * gr.n) {
          // PlaneGeometry's vertices run row by row from the top (north), left to right, as the grid.
          const g = new THREE.PlaneGeometry(1, 1, gr.n - 1, gr.n - 1);
          const pos = g.attributes.position;
          for (let k = 0; k < pos.count; k++) { const i = k % gr.n; const j = Math.floor(k / gr.n); pos.setXYZ(k, gr.x0 + (gr.x1 - gr.x0) * i / (gr.n - 1), gr.y1 - (gr.y1 - gr.y0) * j / (gr.n - 1), gr.z[k]); }
          toView(g);
          const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: new THREE.Color(tk.grid), transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
          mesh.renderOrder = 5;
          siteLayer.add(mesh);
          shown.ground = true;
        }
        canvas.setAttribute('data-model-site', `${shown.volumes} ${shown.ground ? 'ground' : 'flat'}`);
        if (!site) canvas.removeAttribute('data-model-site');
        schedule();
        return shown;
      }
      // A click that did not drag selects what is under the pointer, or goes to the tool.
      let downAt = null;
      const onDown = (ev) => { downAt = [ev.clientX, ev.clientY]; };
      const onUp = (ev) => {
        if (boxDragged) { boxDragged = false; downAt = null; return; }
        if (!downAt || Math.hypot(ev.clientX - downAt[0], ev.clientY - downAt[1]) > 4) { downAt = null; return; }
        downAt = null;
        const box = canvas.getBoundingClientRect();
        if (tool) { tool.click(ev.clientX - box.left, ev.clientY - box.top, ev); return; }
        const x = ev.clientX - box.left; const y = ev.clientY - box.top;
        const id = pickAt(x, y);
        // The chooser decides what is marked: the element on top, and every element under the point listed (Markera's list).
        if (options.onSelect) options.onSelect(id, { stack: id ? elementsAt(x, y) : [], toggle: !!(ev.shiftKey || ev.ctrlKey || ev.metaKey) });
        else select(id ? [id] : []);
      };
      const onToolMove = (ev) => { if (!tool || !tool.move || ev.buttons) return; const box = canvas.getBoundingClientRect(); tool.move(ev.clientX - box.left, ev.clientY - box.top, ev); };
      const onToolKey = (ev) => { if (tool && tool.key) tool.key(ev); };
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointermove', onToolMove);
      canvas.addEventListener('keydown', onToolKey);
      // An interactive view: a double click sets the centre to turn about, and the keys move the camera while the view has focus.
      const onDouble = (ev) => { const box = canvas.getBoundingClientRect(); pivotAt(ev.clientX - box.left, ev.clientY - box.top); };
      // ---- walking and flying (F-V): the camera at eye height over the floor below it, or free ---------------------------
      /** Eye height over the floor in metres, and the speeds in metres a second (walking; Shift runs; flying). */
      const EYE = 1.6; const WALK = 1.4; const RUN = 4; const FLY = 6;
      let nav = 'orbit'; let yaw = 0; let pitch = 0; let loop = 0; let last = 0;
      const keys = new Set();
      const floorRay = new THREE.Raycaster();
      const DOWN = new THREE.Vector3(0, -1, 0);
      /** The floor under a point of the scene: the highest surface below its head height, or null. */
      function floorUnder(p) {
        floorRay.set(new THREE.Vector3(p.x, p.y + 0.5, p.z), DOWN);
        floorRay.far = Math.max(wholeSize, 50);
        const hit = floorRay.intersectObjects(parts.filter((x) => !x.points && x.mesh.visible).map((x) => x.mesh), false)[0];
        return hit ? hit.point.y : null;
      }
      /**
       * The middle of what is shown on the ground, for a walk that starts outside: the median of the shown elements' centres, so that
       * a few far elements (a site's marker, a lost object) do not put it in the empty space between them and the building.
       */
      function middleShown() {
        const xs = []; const zs = [];
        const list = visibleIds && visibleIds.length ? visibleIds : Array.from(meshes.stats.keys());
        for (const id of list) { const s = meshes.stats.get(id); if (s) { xs.push((s.min[0] + s.max[0]) / 2); zs.push((s.min[2] + s.max[2]) / 2); } }
        if (!xs.length) return sphereOf(null).centre;
        const median = (a) => { a.sort((p, q) => p - q); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
        return new THREE.Vector3(median(xs), 0, median(zs));
      }
      /** Put the camera at eye height over the floor below it (walking), when there is one. */
      function settle() { const y = floorUnder(camera.position); if (y !== null) camera.position.y = y + EYE; }
      const look = () => { camera.rotation.order = 'YXZ'; camera.rotation.set(pitch, yaw, 0); camera.updateMatrixWorld(); };
      /**
       * The way the view moves: 'orbit' (OrbitControls, the default), 'walk' (at eye height over the floor below, the keys and a drag
       * to look) or 'fly' (free, also up and down). Walking starts where the camera is, or on the floor at the middle of what is shown.
       * @param {'orbit'|'walk'|'fly'} mode
       */
      function setNavigation(mode) {
        const next = mode === 'walk' || mode === 'fly' ? mode : 'orbit';
        if (next === nav) return nav;
        if (next !== 'orbit' && camera !== persp) setProjection('perspective');
        if (nav === 'orbit' && next !== 'orbit') {
          const dir = new THREE.Vector3().subVectors(controls.target, camera.position).normalize();
          yaw = Math.atan2(-dir.x, -dir.z); pitch = next === 'walk' ? 0 : Math.asin(Math.max(-1, Math.min(1, dir.y)));
          if (next === 'walk') {
            // From outside the building, walking starts on the lowest floor under the middle of what is shown (middleShown: the building,
            // not the empty space between it and a far element); inside, where it is.
            const b = meshes.box; const p = camera.position;
            const inside = p.x >= b.min[0] && p.x <= b.max[0] && p.y >= b.min[1] && p.y <= b.max[1] && p.z >= b.min[2] && p.z <= b.max[2];
            if (inside) settle();
            else {
              const centre = middleShown();
              const below = floorUnder(new THREE.Vector3(centre.x, b.min[1] + EYE, centre.z));
              camera.position.set(centre.x, (below === null ? b.min[1] : below) + EYE, centre.z);
            }
            persp.near = 0.05; persp.updateProjectionMatrix();
          }
          look();
        }
        if (next === 'orbit') {
          const dir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
          controls.target.copy(camera.position).addScaledVector(dir, 5);
          controls.update();
        }
        nav = next;
        controls.enabled = nav === 'orbit' && !boxMode;
        keys.clear();
        canvas.classList.toggle('dm-model-walking', nav !== 'orbit');
        schedule();
        return nav;
      }
      /** One step of a walk or a flight: `dt` seconds of the keys held. Returns true when the camera moved. */
      function stepBy(dt) {
        if (nav === 'orbit') return false;
        const speed = nav === 'fly' ? FLY : keys.has('Shift') ? RUN : WALK;
        let fwd = 0; let side = 0; let up = 0; let turn = 0;
        if (keys.has('w') || keys.has('ArrowUp')) fwd += 1;
        if (keys.has('s') || keys.has('ArrowDown')) fwd -= 1;
        if (keys.has('d')) side += 1;
        if (keys.has('a')) side -= 1;
        if (keys.has('ArrowLeft')) turn += 1;
        if (keys.has('ArrowRight')) turn -= 1;
        if (nav === 'fly' && keys.has('e')) up += 1;
        if (nav === 'fly' && keys.has('q')) up -= 1;
        if (!fwd && !side && !up && !turn) return false;
        yaw += turn * dt * 1.5;
        const ahead = nav === 'fly' ? new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')) : new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
        const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        camera.position.addScaledVector(ahead, fwd * speed * dt).addScaledVector(right, side * speed * dt);
        camera.position.y += up * speed * dt;
        if (nav === 'walk') settle();
        look();
        schedule();
        return true;
      }
      const tick = (now) => {
        loop = 0;
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
        last = now;
        if (stepBy(dt) || keys.size) loop = requestAnimationFrame(tick); else last = 0;
      };
      const NAV_KEYS = /^(w|a|s|d|q|e|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Shift)$/;
      const keyName = (k) => (k.length === 1 ? k.toLowerCase() : k);
      const onNavDown = (ev) => {
        if (nav === 'orbit' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        const k = keyName(ev.key);
        if (!NAV_KEYS.test(k)) return;
        keys.add(k);
        ev.preventDefault(); ev.stopImmediatePropagation();
        if (!loop) loop = requestAnimationFrame(tick);
      };
      const onNavUp = (ev) => { keys.delete(keyName(ev.key)); };
      // A drag looks around while walking or flying; a click still chooses (onDown and onUp).
      let dragFrom = null;
      const onNavPointerDown = (ev) => { if (nav !== 'orbit') dragFrom = { x: ev.clientX, y: ev.clientY }; };
      const onNavPointerMove = (ev) => {
        if (nav === 'orbit' || !dragFrom || !(ev.buttons & 1)) return;
        yaw -= (ev.clientX - dragFrom.x) * 0.004; pitch = Math.max(-1.45, Math.min(1.45, pitch - (ev.clientY - dragFrom.y) * 0.004));
        dragFrom = { x: ev.clientX, y: ev.clientY };
        look(); schedule();
      };
      const onNavPointerUp = () => { dragFrom = null; };
      const onBlur = () => keys.clear();
      canvas.addEventListener('pointerdown', onNavPointerDown);
      canvas.addEventListener('pointermove', onNavPointerMove);
      canvas.addEventListener('pointerup', onNavPointerUp);
      canvas.addEventListener('blur', onBlur);

      const onKey = (ev) => {
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        const k = ev.key;
        // In the canvas the arrows are OrbitControls' small steps (listenToKeyEvents); the view bar's third of the view is its buttons.
        if (/^Arrow(Left|Right|Up|Down)$/.test(k)) { ev.stopPropagation(); return; }
        let done = true;
        if (k === '+' || k === '=') controls.dollyIn(0.8);
        else if (k === '-' || k === '_') controls.dollyOut(0.8);
        else if (k === 'f' || k === 'F') fit(marked.length ? marked : null);
        else if (k === 'Home') fit();
        else if (k === 'o' || k === 'O') setProjection(projection() === 'orthographic' ? 'perspective' : 'orthographic');
        else if (/^[1-7]$/.test(k)) standardView(VIEW_ORDER[Number(k) - 1]);
        else done = false;
        if (done) { ev.preventDefault(); ev.stopPropagation(); schedule(); }
      };
      if (options.navigation) {
        canvas.tabIndex = 0;
        if (options.label) canvas.setAttribute('aria-label', options.label);
        // Walking and flying take their keys first; OrbitControls then has none of them.
        canvas.addEventListener('keydown', onNavDown);
        canvas.addEventListener('keyup', onNavUp);
        controls.listenToKeyEvents(canvas);
        canvas.addEventListener('keydown', onKey);
        canvas.addEventListener('dblclick', onDouble);
      }
      function resize() {
        if (destroyed) return;
        persp.aspect = width() / height();
        persp.updateProjectionMatrix();
        if (ortho) frameOrtho(ortho.top - ortho.bottom);
        renderer.setSize(width(), height());
        draw();
      }
      // ---- the view bar's adapter (dm-view-bar, F146): the only place that knows OrbitControls ------------------------
      // A third of the view a step, as on the plan map; the turn is about the point the camera looks at, a twelfth of a half turn.
      const TURN = Math.PI / 12;
      const adapter = {
        panLeft: () => controls.pan(canvas.clientWidth / 3, 0), panRight: () => controls.pan(-canvas.clientWidth / 3, 0),
        panUp: () => controls.pan(0, canvas.clientHeight / 3), panDown: () => controls.pan(0, -canvas.clientHeight / 3),
        zoomIn: () => controls.dollyIn(0.8), zoomOut: () => controls.dollyOut(0.8), fit: () => fit(),
        rotate: () => controls.rotateLeft(-TURN), rotateBack: () => controls.rotateLeft(TURN),
      };
      const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
      if (observer) observer.observe(container);

      if (def.view && def.view.position) {
        camera.position.fromArray(def.view.position);
        controls.target.fromArray(def.view.target);
        camera.near = def.view.near || camera.near; camera.far = def.view.far || camera.far;
        camera.updateProjectionMatrix();
        controls.update();
        if (def.view.projection === 'orthographic') setProjection('orthographic', { height: Number(def.view.height) || 0 });
        if (Array.isArray(def.view.section) && def.view.section.length) setSection(def.view.section);
      } else fit();
      if (Array.isArray(def.visible)) setVisible(def.visible);
      if (Array.isArray(def.selected) && def.selected.length) select(def.selected);
      if (Array.isArray(def.colors) && def.colors.length) setColors(def.colors);
      draw();

      return {
        kind: 'model',
        info: { elements: meshes.elements, triangles: meshes.triangles, points: meshes.points, colors: meshes.batches.length, failed: meshes.failed ? meshes.failed.length : 0 },
        meshes, renderer, scene,
        /** The camera in use. */
        get camera() { return camera; },
        /**
         * The detail level: 'all', 'fewer' (without parts under 2 pixels), 'coarse' (under 6) or a number of pixels; elements smaller on
         * the screen are left out by the graphics card in every picture, drawn and picked alike (PLAN AJ). A model whose meshes lack the
         * elements' numbers keeps every detail.
         */
        setDetail(level) {
          if (!cullU) return false;
          detail = typeof level === 'number' && level >= 0 ? level : Object.prototype.hasOwnProperty.call(DETAIL, level) ? level : 'all';
          canvas.setAttribute('data-model-detail', String(detail));
          schedule();
          return true;
        },
        /** The detail level in use, or null when the model cannot leave out details. */
        detail: () => (cullU ? detail : null),
        fit, select, setVisible, setColors, pickAt, pointAt, pivotAt, elementsAt, elementsIn, nearestFirst, setBoxMode, resize, redraw: draw, adapter, setNavigation, stepBy,
        rayIfc, screenOf, cornerNear, setSketch, setLines, setSite,
        /** The tool that takes the clicks (ui/bearbeta/model-tools), or null for the selection. */
        setTool(next) { tool = next || null; canvas.toggleAttribute('data-drawing', !!tool); if (!tool) setSketch(null); },
        /** The tool that takes the clicks now, or null (viz/model-handles hands it a handle's drag). */
        tool: () => tool,
        /** The way the view moves now: 'orbit', 'walk' or 'fly'. */
        navigation: () => nav,
        /** The keys held while walking or flying (tests press them without a keyboard). */
        keys,
        standardView, setProjection, projection, setViewpoint, setSection, boundsIfc,
        /** The section in BCF's form (empty without one). */
        section: () => section.map((c) => ({ location: c.location.slice(), direction: c.direction.slice() })),
        /** Calls fn with the camera after each drawing (the view cube follows it); returns the function that stops it. */
        onView(fn) { viewListeners.add(fn); fn(camera); return () => viewListeners.delete(fn); },
        marked: () => marked.slice(),
        view: () => {
          const v = { position: camera.position.toArray(), target: controls.target.toArray(), near: camera.near, far: camera.far, projection: projection() };
          if (camera === ortho) v.height = (ortho.top - ortho.bottom) / ortho.zoom;
          if (section.length) v.section = section.map((c) => ({ location: c.location.slice(), direction: c.direction.slice() }));
          return v;
        },
        /** A point of the view in the model's own coordinates (Z up, not moved to the origin), as BCF and other tools use them. */
        toIfc: (p) => toIfc(meshes.coordination, p),
        /** The current picture as a PNG data URL. */
        png: () => { draw(); return canvas.toDataURL('image/png'); },
        /** The current picture as a Blob of a type (PNG by default), encoded off the main thread where the browser can. */
        blob: (type, quality) => new Promise((resolve) => { draw(); canvas.toBlob(resolve, type || 'image/png', quality); }),
        destroy() {
          if (destroyed) return;
          destroyed = true;
          for (const m of colorMaterials.values()) m.dispose();
          while (colored.children.length) dropPart(colored.children.pop());
          if (observer) observer.disconnect();
          canvas.removeEventListener('pointerdown', onBoxDown);
          canvas.removeEventListener('pointermove', onBoxMove);
          canvas.removeEventListener('pointerup', onBoxUp);
          canvas.removeEventListener('pointerdown', onDown);
          canvas.removeEventListener('pointerup', onUp);
          canvas.removeEventListener('pointermove', onToolMove);
          canvas.removeEventListener('keydown', onToolKey);
          while (sketchLayer.children.length) sketchLayer.children.pop().geometry.dispose();
          clearSite();
          sketchLine.dispose(); sketchPoint.dispose();
          canvas.removeEventListener('keydown', onKey);
          canvas.removeEventListener('keydown', onNavDown);
          canvas.removeEventListener('keyup', onNavUp);
          canvas.removeEventListener('pointerdown', onNavPointerDown);
          canvas.removeEventListener('pointermove', onNavPointerMove);
          canvas.removeEventListener('pointerup', onNavPointerUp);
          canvas.removeEventListener('blur', onBlur);
          if (loop) cancelAnimationFrame(loop);
          canvas.removeEventListener('dblclick', onDouble);
          viewListeners.clear();
          controls.dispose();
          while (highlight.children.length) dropPart(highlight.children.pop());
          while (ghosts.children.length) dropPart(ghosts.children.pop());
          for (const p of parts) { p.geometry.dispose(); p.material.dispose(); }
          highlightMaterial.dispose(); highlightPoints.dispose(); pickMaterial.dispose(); pickPointMaterial.dispose(); pickTarget.dispose();
          renderer.dispose();
          canvas.remove();
        },
      };
    }

    /**
     * A picture of a model without showing it: PNG, or SVG and PDF around the same picture.
     * @param {{datasetId: string, model?: any}} chart @param {string} format png|svg|pdf @param {{width?: number, height?: number}} [opts]
     */
    async function toBlob(chart, format, opts = {}) {
      const width = opts.width || 1200; const height = opts.height || 750;
      const def = chart.model || {};
      const id = def.datasetId || chart.datasetId;
      if (model.isDxf(await datasets.get(id))) {
        const text = await drawingSvg(id, def, width, height);
        if (format === 'png') return vizExport.svgToPng(text, { scale: opts.scale || 1 });
        if (format === 'pdf') return vizExport.svgToPdf(text, { title: chart.name });
        return new Blob([text], { type: 'image/svg+xml' });
      }
      const url = await pictureOf(chart, width, height, opts);
      if (format === 'svg') return new Blob([svgAround(url, width, height)], { type: 'image/svg+xml' });
      if (format === 'pdf') return vizExport.svgToPdf(svgAround(url, width, height), { title: chart.name });
      const bytes = Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0));
      return new Blob([bytes], { type: 'image/png' });
    }
    /**
     * Pictures of a model from BCF viewpoints, drawn off screen in one view: for each shot the camera goes to the viewpoint (or frames
     * the selected elements when it has none), the elements are coloured (or marked, without colours), and the picture is a PNG data URL of the given
     * size (1200 by 750 by default, the aspect of the cameras the app writes), within BCF's 1500 px. For the snapshots of findings.
     * @param {string} datasetId @param {Array<{viewpoint?: any, selected?: number[], colors?: Array<{color: string, ids: number[]}>}>} shots
     * @param {{width?: number, height?: number}} [opts] @returns {Promise<string[]>}
     */
    async function pictures(datasetId, shots, opts = {}) {
      const width = Math.min(opts.width || 1200, 1500); const height = Math.min(opts.height || 750, 1500);
      return offscreen(datasetId, width, height, (hd) => shots.map((shot) => { aim(hd, shot); return hd.png(); }));
    }
    /**
     * One picture of a model drawn off screen as the 3D view draws it, for the AI's picture tools (ai/view-tools): a shot as in
     * `pictures`, which may also give the elements shown (`visible`), a section in BCF's form, the projection and the direction of
     * the view in the model's own axes (from what is shown towards the camera). JPEG by default, its quality stepped down until it
     * is at most `maxBytes`; the main thread gets a break between the steps, and the encoding runs where the browser puts it.
     * @param {string} datasetId
     * @param {{visible?: number[]|null, selected?: number[], section?: Array<{location: number[], direction: number[]}>, projection?: string, direction?: number[], viewpoint?: any}} shot
     * @param {{width?: number, height?: number, type?: string, maxBytes?: number, meshes?: any}} [opts] `meshes`: meshes made already, such as
     * those of a change set's candidate (meshesOf with bytes), drawn instead of the dataset's
     * @returns {Promise<{url: string, mediaType: string, bytes: number, width: number, height: number, view: any}>}
     */
    async function picture(datasetId, shot, opts = {}) {
      const width = Math.min(opts.width || 1024, 1500); const height = Math.min(opts.height || 768, 1500);
      const type = opts.type || 'image/jpeg';
      const pause = () => new Promise((resolve) => setTimeout(resolve, 0));
      return offscreen(datasetId, width, height, async (hd) => {
        await pause();
        aim(hd, shot);
        await pause();
        let quality = 0.85; let blob = await hd.blob(type, quality);
        while (blob && opts.maxBytes && blob.size > opts.maxBytes && type === 'image/jpeg' && quality > 0.4) { quality -= 0.15; await pause(); blob = await hd.blob(type, quality); }
        if (!blob) throw new Error(D.t('model.err.webgl'));
        const url = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
        return { url, mediaType: blob.type || type, bytes: blob.size, width, height, view: hd.view() };
      }, opts.meshes || null);
    }
    /**
     * An off-screen view of a model of a set size for `fn`, taken down afterwards with its WebGL context let go at once, so that
     * pictures in a row never push out the context of the view on screen.
     */
    async function offscreen(datasetId, width, height, fn, meshes = null) {
      const host = document.createElement('div');
      host.style.cssText = `position:absolute;left:-20000px;top:0;width:${width}px;height:${height}px;`;
      document.body.appendChild(host);
      let hd = null;
      try {
        hd = await render(host, meshes ? { datasetId, meshes } : { datasetId }, { preserve: true, width, height, pixelRatio: 1 });
        return await fn(hd);
      } finally {
        if (hd) { hd.destroy(); try { hd.renderer.forceContextLoss(); } catch (_e) { /* the context is gone already */ } }
        host.remove();
      }
    }
    /** A shot in an off-screen view: what is shown, marked, coloured and cut, the projection, and the camera. */
    function aim(hd, shot) {
      const selected = shot.selected || [];
      if (Array.isArray(shot.visible)) hd.setVisible(shot.visible);
      // Coloured elements are not also marked, so that their colour shows.
      hd.select(shot.colors && shot.colors.length ? [] : selected);
      hd.setColors(shot.colors || []);
      if (Array.isArray(shot.section)) hd.setSection(shot.section);
      if (shot.projection) hd.setProjection(shot.projection);
      // `frame` (when given) chooses what the camera frames instead of the marked elements: none, the whole drawing.
      const framed = Array.isArray(shot.frame) ? shot.frame : selected;
      if (!(shot.viewpoint && hd.setViewpoint(shot.viewpoint))) hd.fit(framed.length ? framed : null, shot.direction ? fromIfcDir(hd.meshes.coordination, shot.direction) : undefined);
    }
    /** A DXF drawing as a standalone SVG: its size, a background, and only the chosen layers. */
    async function drawingSvg(id, def, width, height) {
      const text = await model.drawing(id);
      if (!text) throw new Error(D.t('model.err.nofile'));
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
      const svg = doc.documentElement;
      svg.setAttribute('width', String(width)); svg.setAttribute('height', String(height));
      const hidden = new Set(def.hiddenLayers || []);
      const only = def.filter && def.filter.lager ? def.filter.lager : '';
      for (const g of Array.from(svg.querySelectorAll('[data-layer]'))) {
        const name = g.getAttribute('data-layer');
        if (hidden.has(name) || (only && only !== name)) g.remove();
      }
      const box = String(svg.getAttribute('viewBox') || '0 0 1 1').split(/\s+/);
      const rect = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', box[0]); rect.setAttribute('y', box[1]); rect.setAttribute('width', box[2]); rect.setAttribute('height', box[3]);
      rect.setAttribute('fill', '#ffffff'); rect.setAttribute('stroke', 'none');
      svg.insertBefore(rect, svg.firstChild);
      svg.setAttribute('color', '#000000');
      return new XMLSerializer().serializeToString(svg);
    }
    /** The elements a batch group or a shared filter leaves, or null when nothing narrows them. */
    async function visibleFor(chart, def, options) {
      const filters = options.extraFilters || [];
      if (!filters.length) return def.visible || null;
      const handle = await datasets.ensureOpen(def.datasetId || chart.datasetId);
      const known = filters.filter((f) => handle.columns.some((c) => c.name === f.field) && f.op === '=');
      if (!known.length) return def.visible || null;
      const where = known.map((f) => `"${String(f.field).replace(/"/g, '""')}" = ?`).join(' and ');
      const r = await handle.engine.exec(`select id from data where ${where}`, known.map((f) => f.value));
      const ids = (r[0] ? r[0].values : []).map((row) => Number(row[0]));
      return def.visible ? ids.filter((x) => def.visible.includes(x)) : ids;
    }
    async function pictureOf(chart, width, height, options = {}) {
      const host = document.createElement('div');
      host.style.cssText = `position:absolute;left:-20000px;top:0;width:${width}px;height:${height}px;`;
      document.body.appendChild(host);
      try {
        const def = chart.model || {};
        const hd = await render(host, { datasetId: def.datasetId || chart.datasetId, visible: await visibleFor(chart, def, options), view: def.view || null, colors: def.colors || null }, { preserve: true, width, height });
        const url = hd.png();
        hd.destroy();
        return url;
      } finally { host.remove(); }
    }
    const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    function svgAround(url, width, height) {
      return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><image width="${width}" height="${height}" xlink:href="${url}"/></svg>`;
    }
    /** A text's UTF-8 bytes as base64, for a data: address. */
    function base64Of(textValue) {
      const bytes = new TextEncoder().encode(textValue);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(binary);
    }
    /**
     * The picture as an inline image for dashboards and published pages (no WebGL or data in the page). A DXF drawing is an
     * image too, from a data:image/svg+xml address, never SVG in the page: a page that others open has no content policy, and
     * nothing in an image can run or load. A legend's colours are kept only when they are colours.
     */
    async function htmlFor(_id, chart, opts = {}) {
      const width = Number(opts.width) || 1000; const height = Number(opts.height) || 625;
      const def = chart.model || {};
      if (model.isDxf(await datasets.get(def.datasetId || chart.datasetId))) {
        const svg = await drawingSvg(def.datasetId || chart.datasetId, def, width, height);
        return `<img src="data:image/svg+xml;base64,${base64Of(svg)}" alt="${escapeHtml(chart.name || '')}" width="${width}" height="${height}" style="max-width:100%;height:auto">`;
      }
      const url = await pictureOf(chart, width, height, opts);
      const legend = Array.isArray(def.legend) && def.legend.length
        ? `<p style="font-size:0.85em;margin:0.4em 0 0">${def.legend.map((l) => `<span style="display:inline-block;width:0.8em;height:0.8em;border-radius:2px;background:${escapeHtml(theme.cssColor(l && l.color) || 'transparent')};vertical-align:middle;margin-right:0.3em"></span>${escapeHtml(l.status || '')} (${Number(l.n) || 0})`).join(' &nbsp; ')}</p>`
        : '';
      return `<img src="${url}" alt="" width="${width}" height="${height}" style="max-width:100%;height:auto">${legend}`;
    }

    return { ensureThree, meshesOf, geometryOf, setGeometry, clearCache, render, toBlob, htmlFor, pictures, picture, drawingSvg, toIfc, fromIfc, fromIfcDir, VIEWS, VIEW_ORDER, boxPlanes, boxOfPlanes };
  });
})();
