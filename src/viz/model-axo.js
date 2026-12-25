// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model seen from one of its corners as a drawing (P-496): a parallel view (axonometry) from above, each pixel showing the nearest
 * surface in light grey after how it is turned, with a line where one element or one face ends. Made here and not by the 3D view, so
 * that it is the same on every computer, in both themes and without WebGL, and hides what lies behind to the pixel. In slices, so
 * that the main thread is never held for long. Nothing is read from the file or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-axo', ['viz/mesh-bounds'], (bounds) => {
    const DEG = Math.PI / 180;
    /** The corners it may be seen from, as bearings from the building, and how far down the view looks (that of an isometry). */
    const FROM = { sw: 225, se: 135, ne: 45, nw: 315 };
    const DOWN = 35.264;
    /** Pixels calculated for each one shown, each way; the most calculated, and the milliseconds of work between pauses. */
    const FINER = 2; const MOST = 6e6; const SLICE_MS = 25;
    /** The empty edge round the building, as a share of the picture; how much the turn of a surface changes at a line. */
    const EDGE = 0.03; const CREASE = 14;
    /** The tone of a face where a section cuts, darker than any surface. */
    const CAP = 132;
    /** How near a kept view's eye anything is drawn, in metres. */
    const NEAR = 0.05;
    /** Where the light comes from in the view: from the left, above and the front. */
    const LIGHT = [-0.45, 0.6, 0.66];
    /** A legend's numbers and its ground, on paper in every theme. */
    const INK = '#000000'; const PAPER = '#ffffff';
    const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

    /**
     * The view's axes in the model: to the right, up on the picture and towards the eye.
     * @param {string} from a corner by the compass @param {number} rotation the degrees from grid east to the model's X (data/photo-camera northOf)
     */
    function axesOf(from, rotation = 0) {
      const a = (90 - (FROM[from] === undefined ? FROM.sw : FROM[from]) - rotation) * DEG; const c = Math.cos(DOWN * DEG); const s = Math.sin(DOWN * DEG);
      const eye = [Math.cos(a) * c, Math.sin(a) * c, s]; const right = [-Math.sin(a), Math.cos(a), 0];
      return { right, up: [-Math.cos(a) * s, -Math.sin(a) * s, c], eye };
    }

    /**
     * The axes of a kept view (P-1144) from its BCF viewpoint, with `lens`: where it is seen from, its field of view or its height in
     * metres, and what its section takes away. Null when the viewpoint has no camera that can be used.
     * @param {any} vp data/bcf-xml viewpointOfView's @param {{caps?: boolean}} [o] caps: whether what the section cuts is filled, as it is unless false (P-1343) @returns {{right: number[], up: number[], eye: number[], lens: any}|null}
     */
    function axesOfView(vp, o = {}) {
      const pc = vp && vp.perspective_camera; const oc = vp && vp.orthogonal_camera; const c = pc || oc; const of = (p) => (p ? [Number(p.x), Number(p.y), Number(p.z)] : []);
      const unit = (p) => { const l = Math.hypot(p[0], p[1], p[2]); return p.length === 3 && l > 1e-9 && Number.isFinite(l) ? p.map((v) => v / l) : null; };
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const at = of(c && c.camera_view_point); const dir = c && unit(of(c.camera_direction)); const right = dir && unit(cross(dir, unit(of(c.camera_up_vector)) || [0, 0, 1]));
      if (!dir || !right || at.length !== 3 || !at.every(Number.isFinite)) return null;
      const fov = Number(pc && pc.field_of_view); const height = pc ? 2 * Math.tan(((fov > 1 && fov < 170 ? fov : 45) * DEG) / 2) : Number(c.view_to_world_scale);
      if (!(height > 0)) return null;
      const planes = (vp.clipping_planes || []).map((x) => ({ at: of(x.location), out: unit(of(x.direction)) })).filter((x) => x.out && x.at.length === 3 && x.at.every(Number.isFinite));
      const cuts = planes.length;
      if (pc) planes.push({ at: at.map((v, i) => v + dir[i] * NEAR), out: dir.map((v) => -v) });
      return { right, up: cross(right, dir), eye: dir.map((v) => -v), lens: { at, height, perspective: !!pc, planes, cuts: o.caps === false ? 0 : cuts } };
    }
    /** What is left of a surface on the kept side of a plane. @param {number[][]} points @param {{at: number[], out: number[]}} plane @returns {number[][]} */
    function keptOf(points, plane) {
      const off = points.map((p) => plane.out[0] * (p[0] - plane.at[0]) + plane.out[1] * (p[1] - plane.at[1]) + plane.out[2] * (p[2] - plane.at[2]));
      if (off.every((v) => v <= 0)) return points;
      /** @type {number[][]} */ const out = [];
      points.forEach((p, i) => {
        const j = (i + 1) % points.length; const q = points[j]; if (off[i] <= 0) out.push(p);
        if ((off[i] <= 0) !== (off[j] <= 0)) { const s = off[i] / (off[i] - off[j]); out.push(p.map((v, m) => v + (q[m] - v) * s)); }
      });
      return out;
    }

    /** The elements' boxes in the model, kept with the meshes, so that a kept view passes what it cannot see. @type {WeakMap<any, Map<number, number[]>>} */
    const boxes = new WeakMap();
    /** @param {any} meshes @param {number[]} ids @param {(x: number, y: number, z: number) => number[]} toModel @param {() => Promise<void>} rest */
    async function boxesOf(meshes, ids, toModel, rest) {
      let known = boxes.get(meshes); if (!known) { known = new Map(); boxes.set(meshes, known); }
      let n = 0;
      for (const id of ids) {
        if (known.has(id)) continue;
        const quick = bounds.cornersOf(meshes, id, toModel); if (quick) { known.set(id, [0, 1, 2].map((v) => Math.min(...quick.map((p) => p[v])) - 0.002).concat([0, 1, 2].map((v) => Math.max(...quick.map((p) => p[v])) + 0.002))); if (++n % 500 === 0) await rest(); continue; }
        const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; const list = meshes.byElement.get(id) || [];
        for (let i = 0; i + 2 < list.length; i += 3) {
          const batch = meshes.batches[list[i]]; if (!batch || batch.points || !batch.index) continue;
          for (let k = list[i + 1]; k < list[i + 1] + list[i + 2]; k++) { const j = batch.index[k] * 3; for (let v = 0; v < 3; v++) { const p = batch.positions[j + v]; if (p < b[v]) b[v] = p; if (p > b[v + 3]) b[v + 3] = p; } }
          n += list[i + 2]; if (n > 50000) { n = 0; await rest(); }
        }
        const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        if (b[0] <= b[3]) for (let c = 0; c < 8; c++) { const p = toModel(b[c & 1 ? 3 : 0], b[c & 2 ? 4 : 1], b[c & 4 ? 5 : 2]); for (let v = 0; v < 3; v++) { if (p[v] < out[v]) out[v] = p[v]; if (p[v] > out[v + 3]) out[v + 3] = p[v]; } }
        known.set(id, out);
      }
      return known;
    }
    /** Whether a box lies wholly on the side of a plane that is taken away. @param {number[]} b @param {{at: number[], out: number[]}} plane */
    const beyond = (b, plane) => plane.out.reduce((s, v, i) => s + v * ((v > 0 ? b[i] : b[i + 3]) - plane.at[i]), 0) > 0;

    /**
     * The picture's pixels, white where there is nothing.
     * @param {{batches: any[], byElement: Map<number, number[]>}} meshes viz/model-draw's @param {number[]} ids the elements shown
     * @param {(x: number, y: number, z: number) => number[]} toModel a point of the meshes in the model
     * @param {{right: number[], up: number[], eye: number[], lens?: any}} axes axesOf's, or axesOfView's for a kept view, whose `lens.bare` are the elements never filled (P-2573) @param {number} width @param {number} height
     * @param {Map<number, number[]>} [colours] a colour per element, red, green and blue 0-255, shaded as the grey is; grey for one without
     * @returns {Promise<{data: Uint8ClampedArray, width: number, height: number, scale: number, drawn: Set<number>}|null>} null when nothing has a surface; drawn the elements that show;
     *   scale the pixels of a metre, and in a perspective those of a metre one metre away
     */
    async function raster(meshes, ids, toModel, axes, width, height, colours) {
      const { right, up, eye, lens } = axes; let start = performance.now();
      const rest = async () => { if (performance.now() - start > SLICE_MS) { await pause(); start = performance.now(); } };
      const dot = (a, p) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2];
      /** Each triangle of the elements as nine numbers on the view, with its element's number and, in a perspective, the nine before it. */
      const each = async (fn, cap = null) => {
        const cuts = cap && lens ? lens.planes.slice(0, lens.cuts) : []; /** @type {number[][]} */ const edges = cuts.map(() => []); const inView = (p) => { const q = [p[0] - lens.at[0], p[1] - lens.at[1], p[2] - lens.at[2]]; return [dot(right, q), dot(up, q), -dot(eye, q)]; };
        let n = 0; const t = new Float64Array(9); const flat = new Float64Array(9);
        /** A triangle of a kept view: what its section and its eye leave of it, a fan of triangles. */
        const seen = (points, id) => {
          cuts.forEach((plane, c) => {
            const off = points.map((p) => plane.out[0] * (p[0] - plane.at[0]) + plane.out[1] * (p[1] - plane.at[1]) + plane.out[2] * (p[2] - plane.at[2]));
            for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; if ((off[i] <= 0) !== (off[j] <= 0)) { const s = off[i] / (off[i] - off[j]); edges[c].push(...inView(points[i].map((v, m) => v + (points[j][m] - v) * s))); } }
          });
          let left = points; for (const plane of lens.planes) { left = keptOf(left, plane); if (left.length < 3) return; }
          const own = left.map((p) => { const q = [p[0] - lens.at[0], p[1] - lens.at[1], p[2] - lens.at[2]]; return [dot(right, q), dot(up, q), dot(eye, q)]; });
          for (let i = 1; i + 1 < own.length; i++) {
            [own[0], own[i], own[i + 1]].forEach((q, v) => {
              flat.set(q, v * 3); const d = -q[2];
              t.set(lens.perspective ? [q[0] / d, q[1] / d, 1 / d] : q, v * 3);
            });
            fn(t, id, flat);
          }
        };
        for (let e = 0; e < ids.length; e++) {
          if (within) { const b = within.get(ids[e]); if (!b || !(b[0] <= b[3]) || sides.some((plane) => beyond(b, plane))) continue; }
          const list = meshes.byElement.get(ids[e]) || [];
          for (let i = 0; i + 2 < list.length; i += 3) {
            const b = meshes.batches[list[i]];
            if (!b || b.points || !b.index) continue;
            for (let k = list[i + 1]; k + 2 < list[i + 1] + list[i + 2]; k += 3) {
              /** @type {number[][]} */ const points = [];
              for (let v = 0; v < 3; v++) {
                const j = b.index[k + v] * 3; const p = toModel(b.positions[j], b.positions[j + 1], b.positions[j + 2]);
                if (lens) { points.push(p); continue; }
                t[v * 3] = dot(right, p); t[v * 3 + 1] = dot(up, p); t[v * 3 + 2] = dot(eye, p);
              }
              if (lens) seen(points, e + 1); else fn(t, e + 1, t);
              if (++n % 5000 === 0) await rest();
            }
          }
          // Of the whole element: a wall in layers comes as one part a layer, open towards the next.
          for (let c = 0; c < cuts.length; c++) if (edges[c].length) { if (!(lens.bare && lens.bare.has(ids[e]))) cap(edges[c], c, e + 1); edges[c].length = 0; }
        }
      };
      const across = lens ? (lens.height * width) / height : 0; const box = lens ? [-across / 2, -lens.height / 2, across / 2, lens.height / 2] : [Infinity, Infinity, -Infinity, -Infinity];
      // What a kept view cannot see: past its sides, behind its eye or taken away by its section.
      const within = lens ? await boxesOf(meshes, ids, toModel, rest) : null; const wide = [across / 2, lens ? lens.height / 2 : 0];
      const sides = lens ? lens.planes.concat([right, up].flatMap((a, i) => [1, -1].map((s) => (lens.perspective ? { at: lens.at, out: a.map((v, m) => s * v + eye[m] * wide[i]) } : { at: lens.at.map((v, m) => v + s * a[m] * wide[i]), out: a.map((v) => s * v) })))) : [];
      if (!lens) (await bounds.boxOf(meshes, ids, (x, y, z) => { const p = toModel(x, y, z); return [dot(right, p), dot(up, p)]; }) || []).forEach((v, i) => { box[i] = v; });
      if (!box.every(Number.isFinite) || !(box[2] > box[0]) || !(box[3] > box[1])) return null;
      const finer = Math.max(1, Math.min(FINER, Math.floor(Math.sqrt(MOST / (width * height)))));
      const W = width * finer; const H = height * finer;
      const edge = lens ? 0 : EDGE; const k = Math.min((W * (1 - 2 * edge)) / (box[2] - box[0]), (H * (1 - 2 * edge)) / (box[3] - box[1]));
      const x0 = W / 2 - ((box[0] + box[2]) / 2) * k; const y0 = H / 2 + ((box[1] + box[3]) / 2) * k;
      const depth = new Float32Array(W * H).fill(-Infinity); const owner = new Uint32Array(W * H); const shade = new Uint8Array(W * H);
      let any = false;
      /**
       * Fills what a section cuts of one element: its edge on the plane, line by line of the picture, inside where it has been crossed an odd
       * number of times. @param {number[]} edge pairs of points in the view: right, up and ahead @param {number} no the plane's @param {number} id
       */
      const planesIn = lens ? lens.planes.slice(0, lens.cuts).map((p) => [dot(p.out, right), dot(p.out, up), -dot(p.out, eye), dot(p.out, lens.at.map((v, m) => v - p.at[m]))]) : [];
      const cap = (edge, no, id) => {
        const far = lens.perspective; const N = planesIn[no]; const crossings = new Map(); const lineOf = (v) => y0 - v * k;
        for (let i = 0; i + 5 < edge.length; i += 6) {
          const [a0, b0, d0, a1, b1, d1] = edge.slice(i, i + 6); let low = 0; let high = H - 1;
          if (!far || (d0 > NEAR && d1 > NEAR)) { const p = lineOf(far ? b0 / d0 : b0); const q = lineOf(far ? b1 / d1 : b1); low = Math.max(0, Math.floor(Math.min(p, q) - 0.5)); high = Math.min(H - 1, Math.ceil(Math.max(p, q))); }
          for (let y = low; y <= high; y++) {
            const v = (y0 - (y + 0.5)) / k; const f0 = b0 - (far ? v * d0 : v); const f1 = b1 - (far ? v * d1 : v); if ((f0 > 0) === (f1 > 0)) continue;
            const s = f0 / (f0 - f1); const a = a0 + (a1 - a0) * s; const d = d0 + (d1 - d0) * s; const b = far ? v * d : v; const row = far ? v : 0;
            if (!crossings.has(y)) crossings.set(y, []); crossings.get(y).push([a * (N[2] + row * N[1]) - row * N[0] * b - N[0] * d, a, d]);
          }
        }
        for (const [y, list] of crossings) {
          const v = (y0 - (y + 0.5)) / k; list.sort((p, q) => p[0] - q[0]);
          for (let i = 0; i + 1 < list.length; i += 2) {
            let [, a0, d0] = list[i]; let [, a1, d1] = list[i + 1];
            if (far) {
              if (d0 < NEAR && d1 < NEAR) continue;
              if (d0 < NEAR) { a0 += ((a1 - a0) * (NEAR - d0)) / (d1 - d0); d0 = NEAR; } else if (d1 < NEAR) { a1 += ((a0 - a1) * (NEAR - d1)) / (d0 - d1); d1 = NEAR; }
            }
            let p = x0 + (far ? a0 / d0 : a0) * k; let q = x0 + (far ? a1 / d1 : a1) * k; let z0 = far ? 1 / d0 : -d0; let z1 = far ? 1 / d1 : -d1; if (p > q) { [p, q] = [q, p]; [z0, z1] = [z1, z0]; }
            for (let x = Math.max(0, Math.ceil(p - 0.5)); x <= Math.min(W - 1, Math.floor(q - 0.5)); x++) {
              const z = z0 + ((z1 - z0) * (x + 0.5 - p)) / (q - p || 1); const at = y * W + x; if (!(z > depth[at])) continue;
              const h = (x + 0.5 - x0) / k; const d = far ? 1 / z : -z; const px = far ? h * d : h; const py = far ? v * d : v;
              if (planesIn.some((o, j) => j !== no && o[0] * px + o[1] * py + o[2] * d + o[3] > 1e-6)) continue;
              any = true; depth[at] = z; owner[at] = id; shade[at] = CAP;
            }
          }
        }
      };
      await each((t, id, own) => {
        const ax = x0 + t[0] * k; const ay = y0 - t[1] * k; const bx = x0 + t[3] * k; const by = y0 - t[4] * k; const cx = x0 + t[6] * k; const cy = y0 - t[7] * k;
        const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        if (!(Math.abs(area) > 1e-9)) return;
        // How it is turned, its side towards the eye whichever way the file wound it.
        const u = [own[3] - own[0], own[4] - own[1], own[5] - own[2]]; const w = [own[6] - own[0], own[7] - own[1], own[8] - own[2]];
        let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(n[0], n[1], n[2]) || 1;
        // In a perspective the eye is a point, so that a face seen nearly from its edge has one side whatever its rounding.
        if ((lens && lens.perspective ? -(n[0] * own[0] + n[1] * own[1] + n[2] * own[2]) : n[2]) < 0) n = n.map((v) => -v);
        const tone = Math.round(168 + 80 * Math.max(0, dot(LIGHT, n) / l));
        const from = Math.max(0, Math.floor(Math.min(ax, bx, cx))); const to = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
        const low = Math.max(0, Math.floor(Math.min(ay, by, cy))); const high = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
        // The shares of the corners change evenly along a line of the picture: where it goes in and out is reckoned, not tried pixel by pixel.
        const dp = (by - cy) / area; const dq = (cy - ay) / area; const dz = dp * (t[2] - t[8]) + dq * (t[5] - t[8]);
        for (let y = low; y <= high; y++) {
          const py = y + 0.5; const px = from + 0.5;
          const p = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area; const q = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area;
          let a = 0; let b = to - from;
          for (let i = 0; i < 3; i++) {
            const v = (i === 0 ? p : i === 1 ? q : 1 - p - q) + 1e-6; const s = i === 0 ? dp : i === 1 ? dq : -dp - dq;
            if (s > 0) { if (-v / s > a) a = -v / s; } else if (s < 0) { if (-v / s < b) b = -v / s; } else if (v < 0) b = -1;
          }
          const z0 = p * t[2] + q * t[5] + (1 - p - q) * t[8]; const row = y * W + from; const last = Math.floor(b);
          for (let x = Math.ceil(a); x <= last; x++) {
            const z = z0 + x * dz; const at = row + x;
            if (z > depth[at]) { any = true; depth[at] = z; owner[at] = id; shade[at] = tone; }
          }
        }
      }, lens && lens.cuts ? cap : null);
      if (!any) return null;
      // Lines where an element, a turn or the building ends; then the finer pixels made one.
      const line = new Uint8Array(W * H); const shows = new Uint8Array(ids.length + 1);
      for (let y = 0; y < H; y++) {
        const down = y + 1 < H; const row = y * W;
        for (let x = 0; x < W; x++) {
          const at = row + x; const own = owner[at]; const tone = shade[at]; shows[own] = 1;
          if (x + 1 < W && (own !== owner[at + 1] || Math.abs(tone - shade[at + 1]) > CREASE)) { line[at] = 1; line[at + 1] = 1; }
          if (down && (own !== owner[at + W] || Math.abs(tone - shade[at + W]) > CREASE)) { line[at] = 1; line[at + W] = 1; }
        }
        if (y % 32 === 0) await rest();
      }
      const data = new Uint8ClampedArray(width * height * 4); const tints = colours && colours.size ? ids.map((id) => colours.get(id) || null) : null; const share = finer * finer;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let r = 0; let g = 0; let b = 0;
          for (let j = 0; j < finer; j++) for (let i = 0; i < finer; i++) {
            const at = (y * finer + j) * W + x * finer + i; if (line[at]) continue;
            const id = owner[at]; const own = id && tints ? tints[id - 1] : null; const v = id ? shade[at] : 255;
            if (own) { r += (v * own[0]) / 248; g += (v * own[1]) / 248; b += (v * own[2]) / 248; } else { r += v; g += v; b += v; }
          }
          const o = (y * width + x) * 4; data[o] = r / share; data[o + 1] = g / share; data[o + 2] = b / share; data[o + 3] = 255;
        }
        if (y % 32 === 0) await rest();
      }
      return { data, width, height, scale: k / finer, drawn: new Set(ids.filter((_id, i) => shows[i + 1])) };
    }

    /** The view on a canvas, or null when nothing has a surface; the arguments as raster's, and the colours to number in its lower left corner. @param {number[][]|((drawn: Set<number>) => number[][])} [explained] red, green and blue, or what gives them by the elements that show */
    async function canvasOf(meshes, ids, toModel, axes, width, height, colours, explained) {
      const got = await raster(meshes, ids, toModel, axes, width, height, colours);
      if (!got) return null;
      const legend = typeof explained === 'function' ? explained(got.drawn) : explained || [];
      const canvas = document.createElement('canvas'); canvas.width = got.width; canvas.height = got.height;
      const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); ctx.putImageData(new ImageData(got.data, got.width, got.height), 0, 0);
      if (legend.length) {
        const s = Math.round(height / 28); const step = Math.min(s * 3.2, (width - s) / legend.length); const top = height - s * 1.6; ctx.font = `${s}px sans-serif`; ctx.textBaseline = 'middle'; ctx.lineWidth = 1; ctx.strokeStyle = INK;
        ctx.fillStyle = PAPER; ctx.fillRect(0, top - s * 0.4, step * legend.length + s * 0.6, s * 2);
        legend.forEach((rgb, i) => { const x = s * 0.6 + i * step; ctx.fillStyle = `rgb(${rgb.join(', ')})`; ctx.fillRect(x, top, s, s); ctx.strokeRect(x + 0.5, top + 0.5, s, s); ctx.fillStyle = INK; ctx.fillText(String(i + 1), x + s * 1.3, top + s / 2); });
      }
      return canvas;
    }
    /** The view as a PNG data URL, or null; the arguments as canvasOf's. */
    async function picture(...args) { const canvas = await /** @type {any} */ (canvasOf)(...args); return canvas && canvas.toDataURL('image/png'); }
    /** The view as the bytes of a PNG, packed beside the main thread, or null; the arguments as canvasOf's. @returns {Promise<ArrayBuffer|null>} */
    async function png(...args) {
      const canvas = await /** @type {any} */ (canvasOf)(...args); if (!canvas) return null;
      const blob = /** @type {Blob|null} */ (await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))); return blob && blob.arrayBuffer();
    }
    return { FROM, axesOf, axesOfView, raster, picture, png };
  });
})();
