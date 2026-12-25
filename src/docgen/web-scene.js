// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A scene of bodies on a finished web page (P-1474): what a page needs to show something in 3D without the app, the file it came from
 * or a server. A scene is a list of bodies, each with its surfaces in some colours, in metres with Z up; what a body is, what it is
 * called and its facts are the page's own matter, so that a building (docgen/building-web) and a detailed plan's volumes can share it.
 *
 * - `encode(bodies)`: the surfaces as compact text for a script file: corners shared, whole millimetres in 16 bits, in Base64.
 * - `three()`: the app's three.js with OrbitControls as one classic script (`window.dmThree`), since a page opened from a folder may
 *   load no modules. The three modules of vendor/three are joined as they are; only their import and export lines are rewritten.
 * - `viewer`: a standalone function that a site carries in its own script: it reads the text in turns, draws when something has
 *   changed, turns and zooms with mouse, touch and keys, hides, marks, cuts and finds the body under a point. Finding works without WebGL.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/web-scene', ['platform/turns'], (turns) => {
    /** The most corners a piece may have, and the bytes of a chunk of Base64: whole corners, whole groups of three. */
    const MOST = 65535; const CHUNK = 24576;
    /** The numbers told of each piece: body, colour, corners, triangles, its least corner (mm) and the step (mm). */
    const PIECE = 8;

    /** Collects numbers of 16 bits as chunks of Base64. */
    function collector() {
      const list = []; const bytes = new Uint8Array(CHUNK); let n = 0;
      const flush = () => { if (n) list.push(btoa(String.fromCharCode.apply(null, /** @type {any} */ (bytes.subarray(0, n))))); n = 0; };
      return { list, flush, add(v) { bytes[n++] = v & 255; bytes[n++] = v >> 8; if (n === CHUNK) flush(); } };
    }
    /**
     * The surfaces of a scene. @param {Array<{pieces: Array<{colour: number[], pos: ArrayLike<number>, index: ArrayLike<number>}>}>} bodies colours as red, green, blue
     *   and how solid, 0 to 1; places in metres near the origin
     * @returns {Promise<{size: number, triangles: number, colours: number[][], pieces: number[], pos: string[], index: string[]}>}
     */
    async function encode(bodies) {
      const colours = []; const colourAt = new Map(); const pieces = []; const pos = collector(); const index = collector(); let triangles = 0; const pace = turns.pace();
      for (let b = 0; b < bodies.length; b++) for (const p of bodies[b].pieces) {
        const colour = p.colour.map((v) => Math.round(Math.min(1, Math.max(0, Number(v) || 0)) * 100) / 100); const name = colour.join(' ');
        let c = colourAt.get(name); if (c === undefined) { c = colours.length; colourAt.set(name, c); colours.push(colour); }
        const mm = new Float64Array(p.pos.length); for (let i = 0; i < mm.length; i++) mm[i] = Math.round(p.pos[i] * 1000);
        for (let from = 0; from < p.index.length;) {
          // As many triangles as fit in one piece: seldom more than one piece a colour.
          const low = [Infinity, Infinity, Infinity]; const high = [-Infinity, -Infinity, -Infinity]; const to = Math.min(p.index.length, from + MOST - (MOST % 3));
          for (let i = from; i < to; i++) for (let k = 0; k < 3; k++) { const v = mm[p.index[i] * 3 + k]; if (v < low[k]) low[k] = v; if (v > high[k]) high[k] = v; }
          const step = Math.max(1, Math.ceil(Math.max(high[0] - low[0], high[1] - low[1], high[2] - low[2]) / MOST));
          const seen = new Map(); let count = 0;
          for (let i = from; i + 2 < to; i += 3) {
            if ((i & 4095) === 0 && pace.due()) await pace.rest();
            const q = [0, 1, 2].map((j) => { const o = p.index[i + j] * 3; return [0, 1, 2].map((k) => Math.round((mm[o + k] - low[k]) / step)); }); const keys = q.map((v) => (v[0] * 65536 + v[1]) * 65536 + v[2]);
            if (keys[0] === keys[1] || keys[1] === keys[2] || keys[0] === keys[2]) continue;
            for (let j = 0; j < 3; j++) { let at = seen.get(keys[j]); if (at === undefined) { at = seen.size; seen.set(keys[j], at); q[j].forEach(pos.add); } index.add(at); }
            count++;
          }
          if (count) { pieces.push(b, c, seen.size, count, low[0], low[1], low[2], step); triangles += count; }
          from = to;
        }
      }
      pos.flush(); index.flush();
      return { size: bodies.length, triangles, colours, pieces, pos: pos.list, index: index.list };
    }

    // ---- three.js as a classic script --------------------------------------------------------------------------------------
    /** The names of an import or export list, as a pattern that takes a module's names apart. @param {string} list @param {boolean} out */
    const names = (list, out) => list.split(',').map((x) => x.trim()).filter(Boolean).map((x) => { const [a, b] = x.split(/\s+as\s+/); return out ? `${b || a}:${a}` : `${a}:${b || a}`; }).join(',');
    /** A module as the inside of a function: its imports from `given`, its exports returned. @param {string} code @param {string[]} given the variables that hold what it imports, in order */
    function inside(code, given) {
      let k = 0;
      let out = code.replace(/\bimport\s*\{([^{}]*)\}\s*from\s*["'][^"']*["'];?/g, (_m, list) => `const{${names(list, false)}}=${given[Math.min(k++, given.length - 1)]};`);
      let exported = 0; out = out.replace(/\bexport\s*\{([^{}]*)\};?/g, (_m, list) => { exported++; return `return{${names(list, true)}};`; }).replace(/^\/\/# sourceMappingURL=.*$/gm, '');
      if (exported !== 1 || (given.length ? k < 1 : k)) throw new Error('three.js is not as expected');
      return out;
    }
    /** @returns {Promise<string>} the script, with its licence line first */
    async function three() {
      const index = JSON.parse(await D.assets.loadText('three/graph/index.json')); const paths = Object.keys(index.modules);
      const read = async (end) => { const path = paths.find((p) => p.endsWith(end)); if (!path) throw new Error('three.js has no ' + end); return D.assets.loadText('three/graph/' + index.modules[path].file); };
      const [core, main, orbit] = [await read('/three.core.mjs'), await read('/es2022/three.mjs'), await read('/OrbitControls.mjs')];
      return `/*! three.js ${index.packages.three}, MIT, Copyright 2010-2026 Three.js Authors, https://threejs.org/. Its modules joined to one script by Dataspatium; nothing else is changed. */\n`
        + `window.dmThree=(function(){'use strict';\nconst core=(function(){${inside(core, [])}\n})();\nconst main=(function(){${inside(main, ['core'])}\n})();\nconst orbit=(function(){${inside(orbit, ['main'])}\n})();\nreturn Object.assign({},main,orbit)})();\n`;
    }

    // ---- the viewer ---------------------------------------------------------------------------------------------------------
    /**
     * Shows a scene in an element of a page. Standalone: a site carries it as text.
     * @param {any} T three.js, or nothing: then only `ray` works @param {any} data what `encode` gave @param {any} el the element
     * @param {{mark: string, pick: (i: number|null) => void, still: () => boolean, label: string, main?: number[], aside?: boolean, shown?: (canvas: any) => void}} o aside: always, or never, drawn beside the canvas first (without it as the machine needs); shown: told when a picture stands on the canvas; main: the bodies that the whole view is framed about, all without it; mark: the colour of what is chosen; pick: a press on a body, or beside them all
     */
    function viewer(T, data, el, o) {
      const P = data.pieces; const W = 8; const n = data.size; const colours = data.colours;
      const batches = colours.map((c) => ({ colour: c, v: 0, x: 0, pos: /** @type {any} */ (null), all: /** @type {any} */ (null), mesh: /** @type {any} */ (null) }));
      for (let p = 0; p < P.length; p += W) { batches[P[p + 1]].v += P[p + 2]; batches[P[p + 1]].x += P[p + 3] * 3; }
      for (const b of batches) { b.pos = new Float32Array(b.v * 3); b.all = new Uint32Array(b.x); b.v = 0; b.x = 0; }
      const parts = Array.from({ length: n }, () => /** @type {number[]} */ ([])); const boxes = new Float32Array(n * 6); for (let i = 0; i < n * 6; i++) boxes[i] = i % 6 < 3 ? Infinity : -Infinity;
      const hidden = new Uint8Array(n); let marked = /** @type {number[]} */ ([]); let cut = /** @type {any} */ (null); let gone = false;
      // Lines where a surface ends or turns: only when there are few enough to be drawn on a telephone.
      const EDGES = 250000; const lined = data.triangles <= EDGES; let lines = new Float32Array(lined ? 6144 : 0); let drawn = 0; const lineAt = new Uint32Array(n * 2);
      const stroke = (list) => { if (drawn + list.length > lines.length) { const more = new Float32Array(Math.max(lines.length * 2, drawn + list.length)); more.set(lines); lines = more; } lines.set(list, drawn); drawn += list.length; };
      const rest = () => new Promise((done) => { setTimeout(done, 0); });
      const reader = (list) => { let at = 0; let s = ''; let k = 0; return () => { if (k >= s.length) { s = atob(list[at++]); k = 0; } const v = s.charCodeAt(k) | (s.charCodeAt(k + 1) << 8); k += 2; return v; }; };

      /** Reads the text in turns of some milliseconds. */
      async function read() {
        const corner = reader(data.pos); const number = reader(data.index); let since = performance.now();
        const breathe = async () => { if (performance.now() - since > 12) { await rest(); since = performance.now(); } };
        let body = -1; let edges = /** @type {any} */ (null);
        const close = () => { if (body < 0) return; if (edges) { lineAt[body * 2] = drawn / 6; edges.forEach(stroke); lineAt[body * 2 + 1] = drawn / 6 - lineAt[body * 2]; } };
        for (let p = 0; p < P.length; p += W) {
          const b = batches[P[p + 1]]; const first = b.v; const count = P[p + 2]; const step = P[p + 7];
          if (P[p] !== body) { close(); body = P[p]; edges = lined ? [] : null; }
          for (let i = 0; i < count; i++) {
            for (let k = 0; k < 3; k++) { const v = (P[p + 4 + k] + corner() * step) / 1000; b.pos[(first + i) * 3 + k] = v; if (v < boxes[body * 6 + k]) boxes[body * 6 + k] = v; if (v > boxes[body * 6 + 3 + k]) boxes[body * 6 + 3 + k] = v; }
            if ((i & 1023) === 1023) await breathe();
          }
          b.v += count; const from = b.x; const own = new Map(); const at = (i, k) => b.pos[(first + i) * 3 + k];
          for (let t = 0; t < P[p + 3]; t++) {
            const c = [number(), number(), number()]; for (const i of c) b.all[b.x++] = first + i;
            if (edges) {
              const u = [0, 1, 2].map((k) => at(c[1], k) - at(c[0], k)); const w = [0, 1, 2].map((k) => at(c[2], k) - at(c[0], k)); const m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const len = Math.hypot(m[0], m[1], m[2]) || 1;
              for (let j = 0; j < 3; j++) {
                const a = Math.min(c[j], c[(j + 1) % 3]); const z = Math.max(c[j], c[(j + 1) % 3]); const key = a * 65536 + z; const e = own.get(key);
                if (!e) own.set(key, [a, z, m[0] / len, m[1] / len, m[2] / len, 1]); else { e[5] = Math.abs(e[2] * m[0] + e[3] * m[1] + e[4] * m[2]) / len < 0.9 ? 3 : e[5] === 3 ? 3 : 2; }
              }
            }
            if ((t & 511) === 511) await breathe();
          }
          if (edges) { const out = []; for (const e of own.values()) if (e[5] !== 2) out.push(at(e[0], 0), at(e[0], 1), at(e[0], 2), at(e[1], 0), at(e[1], 1), at(e[1], 2)); edges.push(out); }
          parts[body].push(P[p + 1], from, b.x - from); await breathe();
        }
        close();
      }

      // ---- finding ---------------------------------------------------------------------------------------------------------
      /** The nearest body along a line. @param {number[]} from @param {number[]} d its direction @param {boolean} [all] also what is hidden and cut away @returns {number|null} */
      function ray(from, d, all) {
        let best = Infinity; let hit = /** @type {number|null} */ (null);
        for (let i = 0; i < n; i++) {
          if (hidden[i] && !all) continue;
          let near = 0; let far = best;
          for (let k = 0; k < 3 && near <= far; k++) {
            const lo = boxes[i * 6 + k] - 0.002; const hi = boxes[i * 6 + 3 + k] + 0.002;
            if (Math.abs(d[k]) < 1e-12) { if (from[k] < lo || from[k] > hi) far = -1; continue; }
            const a = (lo - from[k]) / d[k]; const b = (hi - from[k]) / d[k]; near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b));
          }
          if (near > far) continue;
          for (let r = 0; r < parts[i].length; r += 3) {
            const { pos, all: ix } = batches[parts[i][r]];
            for (let t = parts[i][r + 1], end = t + parts[i][r + 2]; t < end; t += 3) {
              const a = ix[t] * 3; const b = ix[t + 1] * 3; const c = ix[t + 2] * 3;
              const ux = pos[b] - pos[a]; const uy = pos[b + 1] - pos[a + 1]; const uz = pos[b + 2] - pos[a + 2]; const vx = pos[c] - pos[a]; const vy = pos[c + 1] - pos[a + 1]; const vz = pos[c + 2] - pos[a + 2];
              const px = d[1] * vz - d[2] * vy; const py = d[2] * vx - d[0] * vz; const pz = d[0] * vy - d[1] * vx; const det = ux * px + uy * py + uz * pz; if (Math.abs(det) < 1e-12) continue;
              const sx = from[0] - pos[a]; const sy = from[1] - pos[a + 1]; const sz = from[2] - pos[a + 2]; const g = (sx * px + sy * py + sz * pz) / det; if (g < 0 || g > 1) continue;
              const qx = sy * uz - sz * uy; const qy = sz * ux - sx * uz; const qz = sx * uy - sy * ux; const h = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (h < 0 || g + h > 1) continue;
              const far2 = (vx * qx + vy * qy + vz * qz) / det; if (far2 <= 1e-6 || far2 >= best) continue;
              if (cut && !all && (from[cut.axis] + far2 * d[cut.axis] - cut.at) * cut.sign > 0) continue;
              best = far2; hit = i;
            }
          }
        }
        return hit;
      }
      /** The box of some bodies, of all without a list; null for none. */
      function boxOf(list) {
        const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; const take = (i) => { for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], boxes[i * 6 + k]); b[k + 3] = Math.max(b[k + 3], boxes[i * 6 + 3 + k]); } };
        if (list) list.forEach(take); else for (let i = 0; i < n; i++) take(i);
        return b[0] <= b[3] ? b : null;
      }

      // ---- drawing ----------------------------------------------------------------------------------------------------------
      let going = 0; let renderer = /** @type {any} */ (null); let scene = /** @type {any} */ (null); let camera = /** @type {any} */ (null); let controls = /** @type {any} */ (null); let frame = 0; let edge = /** @type {any} */ (null); let halo = /** @type {any} */ (null); let rim = /** @type {any} */ (null); let front = /** @type {any} */ (null); let shape = [0, 0, 0]; let whole = /** @type {number[]|null} */ (null);
      const slice = { value: 0 }; let plane = /** @type {any} */ (null);
      function paint() {
        const far = camera.position.distanceTo(controls.target); const b = whole || (whole = boxOf(null) || [0, 0, 0, 1, 1, 1]); const size = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
        camera.near = Math.max(0.05, far * 0.01); camera.far = far + size * 3 + 10; camera.updateProjectionMatrix(); renderer.render(scene, camera);
      }
      // A machine that takes long to draw the scene (a large building without a graphics card of its own) would hold the whole page: the browser reads
      // the canvas when it puts the page together, and waits for the drawing. There each picture is drawn beside the canvas, the page goes on
      // meanwhile, and the finished picture is laid on the canvas. How long a picture takes is asked for without waiting, and decides the way.
      const SLOW = 40; const QUICK = 20; let slow = o.aside !== false; let took = /** @type {number|null} */ (null); let busy = false; let again = false; let target = /** @type {any} */ (null); let sheet = /** @type {any} */ (null); let wanted = [0, 0, 0];
      /** Calls back when the graphics card has drawn what it was given, with the time it took, or with nothing when it does not say. @param {(ms: number|null) => void} then */
      function finished(then) {
        const gl = renderer.getContext(); const t0 = performance.now(); const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); const away = document.hidden;
        const ask = () => {
          if (gone) return; const ms = performance.now() - t0;
          if (sync && !gl.isContextLost() && ms < 5000 && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) { setTimeout(ask, 4); return; }
          if (sync) gl.deleteSync(sync); then(sync && !away && !document.hidden && ms < 5000 ? ms : null);
        }; setTimeout(ask, 0);
      }
      const letGo = () => { if (!target) return; target.dispose(); const all = sheet.children[0]; all.geometry.dispose(); all.material.dispose(); target = null; };
      const pace = (ms) => { took = ms; if (o.aside !== undefined || ms === null) return; slow = ms > (slow ? QUICK : SLOW); if (!slow) letGo(); };
      const fitted = () => { if (wanted.every((v, k) => v === shape[k])) return; if (shape[2] !== wanted[2]) renderer.setPixelRatio(wanted[2]); shape = wanted.slice(); renderer.setSize(shape[0], shape[1], false); };
      /** What a picture beside the canvas is drawn in, and the sheet that lays it on the canvas. */
      function madeAside() {
        if (target) return;
        // The same colours as on the canvas: three.js writes a target it holds for a headset's as it writes the canvas.
        target = new T.WebGLRenderTarget(1, 1, { samples: 4 }); target.isXRRenderTarget = true; target.texture.colorSpace = T.SRGBColorSpace; target.texture.internalFormat = 'RGBA8'; target.texture.generateMipmaps = false; target.texture.minFilter = target.texture.magFilter = T.NearestFilter;
        const lay = new T.ShaderMaterial({ uniforms: { drawn: { value: target.texture } }, vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D drawn; varying vec2 at; void main() { gl_FragColor = texture2D(drawn, at); }', blending: T.NoBlending, depthTest: false, depthWrite: false });
        sheet = new T.Scene(); const all = new T.Mesh(new T.PlaneGeometry(2, 2), lay); all.frustumCulled = false; sheet.add(all);
      }
      function aside() {
        if (busy) { again = true; return; } busy = true; again = false; const w = Math.max(1, Math.floor(wanted[0] * wanted[2])); const h = Math.max(1, Math.floor(wanted[1] * wanted[2]));
        madeAside();
        if (target.width !== w || target.height !== h) target.setSize(w, h); renderer.setRenderTarget(target); paint(); renderer.setRenderTarget(null);
        finished((ms) => { busy = false; if (paper) return; fitted(); renderer.render(sheet, camera); if (o.shown) o.shown(renderer.domElement); pace(ms);
          // The next one waits until the browser has read this one, or that reading would wait for the next.
          busy = true; requestAnimationFrame(() => { setTimeout(() => { busy = false; if (again) { again = false; render(); } }, 0); }); });
      }
      let asked = false;
      /** Draws the scene as it stands: on the canvas at once, or beside it first. */
      function render() {
        if (!renderer || gone || paper || !wanted[0]) return; if (slow) { aside(); return; }
        fitted(); paint(); if (o.shown) o.shown(renderer.domElement); if (!asked && o.aside === undefined) { asked = true; finished((ms) => { asked = false; pace(ms); }); }
      }
      const draw = () => { if (!frame && renderer) frame = requestAnimationFrame(() => { frame = 0; render(); }); };
      /** The size of its place taken; `quiet` without drawing. @param {boolean} [quiet] */
      function size(quiet) {
        if (!renderer || paper) return;
        const w = el.clientWidth; const h = el.clientHeight; const ratio = Math.min(2, window.devicePixelRatio || 1); if (!w || !h || (wanted[0] === w && wanted[1] === h && wanted[2] === ratio)) return;
        // A canvas of a new size is empty: it gets its size when there is a picture to show, so that no blank one is seen.
        wanted = [w, h, ratio]; camera.aspect = w / h; if (!quiet) render();
      }
      // On paper a picture of its own, since a canvas may be printed empty: all of it that is shown from where the visitor looks, whatever part of it the window
      // showed, with what is chosen, hidden and cut as it stands.
      let paper = /** @type {(() => void)|null} */ (null);
      function toPaper() {
        if (paper || !renderer) return; const all = o.main && o.main.length ? o.main : Array.from(hidden.keys()); const b = boxOf(all.filter((i) => !hidden[i])) || boxOf(all); if (!b) return;
        if (cut && cut.at > b[cut.axis] && cut.at < b[cut.axis + 3]) b[cut.axis + (cut.sign > 0 ? 3 : 0)] = cut.at;
        cancelAnimationFrame(going); const was = [camera.position.clone(), controls.target.clone()]; const canvas = renderer.domElement; const img = document.createElement('img'); img.alt = o.label;
        paper = () => { paper = null; img.remove(); canvas.hidden = false; camera.position.copy(was[0]); controls.target.copy(was[1]); shape = [0, 0, 0]; wanted = [0, 0, 0]; size(); controls.update(); draw(); };
        const [w, h] = [1800, 1200]; renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h;
        const mid = new T.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2); const back = was[0].clone().sub(was[1]).normalize(); camera.position.copy(mid).add(back); camera.lookAt(mid); camera.updateMatrixWorld();
        // As near as every corner of the box allows.
        const half = Math.tan((camera.fov * Math.PI) / 360); const x = new T.Vector3(); const y = new T.Vector3(); camera.matrixWorld.extractBasis(x, y, new T.Vector3()); let away = 1;
        for (let k = 0; k < 8; k++) { const c = new T.Vector3(b[k & 1 ? 3 : 0], b[k & 2 ? 4 : 1], b[k & 4 ? 5 : 2]).sub(mid); away = Math.max(away, c.dot(back) + Math.max(Math.abs(c.dot(x)) / camera.aspect, Math.abs(c.dot(y))) / half); }
        camera.position.copy(mid).addScaledVector(back, away * 1.03); controls.target.copy(mid); camera.updateMatrixWorld(); paint();
        // A browser that cannot copy the view prints it as it stands, instead of a broken picture.
        const src = canvas.toDataURL('image/png'); if (src.length < 30) { paper(); return; } img.src = src; el.append(img); canvas.hidden = true;
      }
      /** The picture put together a step at a time, with a rest after each: the shaders and the surfaces of a large scene take the graphics card some time. */
      async function start() {
        if (!T || gone) return false;
        const canvas = document.createElement('canvas'); canvas.tabIndex = 0; canvas.setAttribute('role', 'application'); canvas.setAttribute('aria-label', o.label);
        let own; try { own = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch (_e) { return false; }
        await rest(); own.localClippingEnabled = true; scene = new T.Scene(); camera = new T.PerspectiveCamera(38, 1, 0.1, 1000); camera.up.set(0, 0, 1);
        const sky = new T.HemisphereLight(0xffffff, 0x8d949e, 2.3); sky.position.set(0, 0, 1); const sun = new T.DirectionalLight(0xffffff, 1.5); sun.position.set(-0.5, 0.9, 0.4); camera.add(sun); camera.add(sun.target); sun.target.position.set(0, 0, -1); scene.add(sky, camera);
        for (const b of batches) {
          const [r, g, bl, a] = b.colour; const geometry = new T.BufferGeometry(); geometry.setAttribute('position', new T.BufferAttribute(b.pos, 3)); geometry.setIndex(new T.BufferAttribute(b.all, 1));
          const material = new T.MeshLambertMaterial({ flatShading: true, side: T.DoubleSide, transparent: a < 0.99, opacity: a, depthWrite: a >= 0.99, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); material.color.setRGB(r, g, bl, T.SRGBColorSpace);
          // Where a cut opens a solid, its inside is seen: drawn in one dark tone it looks like the cut's surface.
          if (a >= 0.99) material.onBeforeCompile = (s) => { s.uniforms.slice = slice; s.fragmentShader = 'uniform float slice;\n' + s.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (slice > 0.5 && !gl_FrontFacing) gl_FragColor = vec4(0.32, 0.35, 0.40, 1.0);'); };
          b.mesh = new T.Mesh(geometry, material); b.mesh.frustumCulled = false; b.mesh.renderOrder = a < 0.99 ? 1 : 0; scene.add(b.mesh);
        }
        if (drawn) {
          const geometry = new T.BufferGeometry(); geometry.setAttribute('position', new T.BufferAttribute(lines.subarray(0, drawn), 3));
          edge = new T.LineSegments(geometry, new T.LineBasicMaterial({ color: 0x1c2026, transparent: true, opacity: 0.45 })); edge.frustumCulled = false; scene.add(edge);
        }
        // What is chosen, in the colour of its own; its lines are seen through what stands before it, so that something inside is found.
        // Its nearest surface is found first, without a colour, so that only that one is coloured and not also what lies behind it.
        front = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide, transparent: true, forceSinglePass: true })); front.renderOrder = 2;
        halo = new T.Mesh(new T.BufferGeometry(), new T.MeshLambertMaterial({ color: o.mark, flatShading: true, side: T.DoubleSide, forceSinglePass: true, transparent: true, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); halo.renderOrder = 3;
        rim = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ color: o.mark, depthTest: false, transparent: true })); rim.renderOrder = 4;
        for (const m of [front, halo, rim]) { m.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(18), 3)); m.frustumCulled = false; scene.add(m); }
        await rest(); await own.compileAsync(scene, camera); if (slow) { madeAside(); await own.compileAsync(sheet, camera); }
        // Each surface handed over by itself, with nothing drawn of it yet.
        const all = batches.map((b) => b.mesh).concat(edge || [], front, halo, rim); for (const m of all) m.visible = false;
        for (const m of all) { m.geometry.setDrawRange(0, 0); m.visible = true; own.render(scene, camera); await rest(); }
        for (const m of all) m.geometry.setDrawRange(0, Infinity); if (gone) { own.dispose(); return false; }
        renderer = own; el.append(canvas); if (hidden.includes(1)) hide((i) => !!hidden[i]); mark(marked); if (cut) section(cut);
        controls = new T.OrbitControls(camera, canvas); controls.zoomToCursor = true; controls.addEventListener('change', draw);
        // A press without a drag chooses what is under it.
        let down = /** @type {number[]|null} */ (null); canvas.addEventListener('pointerdown', (e) => { down = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : null; });
        canvas.addEventListener('pointerup', (e) => { const was = down; down = null; if (!was || Math.hypot(e.clientX - was[0], e.clientY - was[1]) > (e.pointerType === 'mouse' ? 4 : 10)) return; o.pick(under(e.clientX, e.clientY)); });
        canvas.addEventListener('keydown', (e) => {
          const step = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key]; if (e.ctrlKey || e.metaKey || e.altKey) return;
          if (step) turn(step[0], step[1]); else if (e.key === '+' || e.key === '=') zoom(0.8); else if (e.key === '-') zoom(1.25); else if (e.key === '0' || e.key === 'Home') fit(null); else return;
          e.preventDefault();
        });
        canvas.addEventListener('webglcontextrestored', draw);
        if (window.ResizeObserver) new ResizeObserver(() => size()).observe(el); else window.addEventListener('resize', () => size());
        window.addEventListener('beforeprint', toPaper); window.addEventListener('afterprint', () => { if (paper) paper(); });
        size(true); fit(null, [-0.62, -0.72, 0.42], true); return true;
      }
      /** The body under a point of the window. */
      function under(x, y) {
        const r = renderer.domElement.getBoundingClientRect(); const v = new T.Vector3(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2, 0.5); camera.updateMatrixWorld(); v.unproject(camera).sub(camera.position).normalize();
        return ray(camera.position.toArray(), v.toArray());
      }
      /** The camera moved to a place, in a short glide unless the visitor wants things still. */
      function move(at, to, now) {
        if (!renderer) return;
        cancelAnimationFrame(going); const p = new T.Vector3(...at); const t = new T.Vector3(...to);
        if (now || o.still()) { camera.position.copy(p); controls.target.copy(t); controls.update(); draw(); return; }
        const a = camera.position.clone(); const b = controls.target.clone(); const t0 = performance.now(); const TIME = 350;
        const go = () => { const f = Math.min(1, (performance.now() - t0) / TIME); const s = f * f * (3 - 2 * f); camera.position.lerpVectors(a, p, s); controls.target.lerpVectors(b, t, s); controls.update(); render(); if (f < 1) going = requestAnimationFrame(go); }; go();
      }
      /** Shows some bodies whole, from where the camera stands or from a direction. @param {number[]|null} list @param {number[]|null} [from] @param {boolean} [now] */
      function fit(list, from, now) {
        const b = boxOf(list && list.length ? list : o.main && o.main.length ? o.main : null); if (!b || !renderer) return;
        const mid = [0, 1, 2].map((k) => (b[k] + b[k + 3]) / 2); const r = Math.max(0.6, Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2) * (list && list.length ? 1.8 : 1);
        const d = from || camera.position.clone().sub(controls.target).toArray(); const len = Math.hypot(d[0], d[1], d[2]) || 1; const half = Math.tan((camera.fov * Math.PI) / 360) * Math.min(1, camera.aspect); const away = (r / half) * 1.02;
        move(mid.map((v, k) => v + (d[k] / len) * away), mid, now);
      }
      /** Turned about what is looked at: `a` around it, `b` up or down, in radians. */
      function turn(a, b) {
        if (!renderer) return;
        const v = camera.position.clone().sub(controls.target); const r = v.length(); const round = Math.atan2(v.y, v.x) + a; const down = Math.min(Math.PI - 0.01, Math.max(0.01, Math.acos(v.z / r) + b));
        move([controls.target.x + r * Math.sin(down) * Math.cos(round), controls.target.y + r * Math.sin(down) * Math.sin(round), controls.target.z + r * Math.cos(down)], controls.target.toArray(), true);
      }
      function zoom(f) { if (!renderer) return; const v = camera.position.clone().sub(controls.target).multiplyScalar(f); if (v.length() < 0.3) return; move(v.add(controls.target).toArray(), controls.target.toArray(), true); }

      /** Draws only some of a geometry, by an index of its own that is written over each time, so that the graphics card keeps one and not one for each press. */
      function few(g, own, most, write) {
        if (!own.few) { own.few = new T.BufferAttribute(new Uint32Array(most), 1); own.few.setUsage(T.DynamicDrawUsage); }
        const at = write(own.few.array); own.few.clearUpdateRanges(); own.few.addUpdateRange(0, at); own.few.needsUpdate = true; g.setIndex(own.few); g.setDrawRange(0, at); return at;
      }
      /** Hides the bodies `off` says yes to. @param {(i: number) => boolean} off */
      function hide(off) {
        for (let i = 0; i < n; i++) hidden[i] = off(i) ? 1 : 0;
        if (!renderer) return;
        const some = hidden.includes(1);
        batches.forEach((b, k) => {
          const g = b.mesh.geometry; if (!b.whole) b.whole = g.index; if (!some) { g.setIndex(b.whole); g.setDrawRange(0, Infinity); b.mesh.visible = true; return; }
          const at = few(g, b, b.x, (ix) => { let m = 0; for (let i = 0; i < n; i++) if (!hidden[i]) for (let r = 0; r < parts[i].length; r += 3) if (parts[i][r] === k) { ix.set(b.all.subarray(parts[i][r + 1], parts[i][r + 1] + parts[i][r + 2]), m); m += parts[i][r + 2]; } return m; }); b.mesh.visible = at > 0;
        });
        if (edge) {
          const g = edge.geometry; if (!some) { g.setIndex(null); g.setDrawRange(0, Infinity); edge.visible = true; } else edge.visible = few(g, edge.userData, drawn / 3, (ix) => { let m = 0; for (let i = 0; i < n; i++) if (!hidden[i]) for (let k = lineAt[i * 2] * 2, end = k + lineAt[i * 2 + 1] * 2; k < end; k++) ix[m++] = k; return m; }) > 0;
        }
        draw();
      }
      /** Marks a body, several, or none. @param {number|number[]|null} [i] */
      function mark(i) {
        marked = i === null || i === undefined ? [] : Array.isArray(i) ? i.slice() : [i]; if (!renderer) return;
        let m = 0; let l = 0; for (const b of marked) { for (let r = 0; r < parts[b].length; r += 3) m += parts[b][r + 2]; l += lineAt[b * 2 + 1] * 6; }
        const pos = new Float32Array(m * 3); const own = new Float32Array(edge ? l : 0); m = 0; l = 0;
        for (const b of marked) {
          for (let r = 0; r < parts[b].length; r += 3) { const from = batches[parts[b][r]]; for (let t = parts[b][r + 1], end = t + parts[b][r + 2]; t < end; t++) { const c = from.all[t] * 3; pos[m++] = from.pos[c]; pos[m++] = from.pos[c + 1]; pos[m++] = from.pos[c + 2]; } }
          if (edge) { const list = lines.subarray(lineAt[b * 2] * 6, (lineAt[b * 2] + lineAt[b * 2 + 1]) * 6); own.set(list, l); l += list.length; }
        }
        for (const [mesh, list] of [[halo, pos], [rim, own]]) { mesh.visible = list.length > 0; if (!list.length) continue; mesh.geometry.dispose(); mesh.geometry = new T.BufferGeometry(); mesh.geometry.setAttribute('position', new T.BufferAttribute(list, 3)); }
        front.geometry = halo.geometry; front.visible = halo.visible; draw();
      }
      /** A cut across an axis: what lies beyond `at` the way `sign` points is taken away. @param {{axis: number, at: number, sign: number}|null} c */
      function section(c) {
        cut = c; if (!renderer) return;
        const same = !!plane === !!c; if (c) { const v = [0, 0, 0]; v[c.axis] = -c.sign; if (!plane) plane = new T.Plane(); plane.set(new T.Vector3(...v), c.sign * c.at); } else plane = null;
        slice.value = c ? 1 : 0; if (!same) { for (const m of batches.map((b) => b.mesh).concat(edge || [], front, halo, rim)) { m.material.clippingPlanes = plane ? [plane] : null; m.material.needsUpdate = true; } }
        draw();
      }
      return {
        /** Resolves with whether the scene is drawn: false in a browser without WebGL. */
        ready: read().then(start), ray, under, boxOf, fit, turn, zoom, hide, mark, section, render: draw,
        look: (from, now) => fit(null, from, now),
        /** Where the camera stands and what it looks at, six numbers; null without a picture. */
        get camera() { return renderer ? camera.position.toArray().concat(controls.target.toArray()) : null; },
        go: (six, now) => move(six.slice(0, 3), six.slice(3, 6), now),
        /** How the last picture was drawn: beside the canvas or on it, and the milliseconds it took the graphics card, when it says. */
        get pace() { return { aside: slow, ms: took }; },
        get cut() { return cut; }, /** The bodies that are marked. */ get marked() { return marked.slice(); }, hidden: (i) => !!hidden[i],
        dispose() { gone = true; if (controls) controls.dispose(); letGo(); if (renderer) renderer.dispose(); },
      };
    }
    return { PIECE, encode, three, inside, viewer };
  });
})();
