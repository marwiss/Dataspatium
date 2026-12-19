// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The ground for Modellera's Terräng (K5) from the terrain model or from a dataset of the workspace, as create_terrain's arguments
 * in the project's coordinates. The terrain model's heights come as a grid (api/heights); a dataset is read without the net:
 * - a surface: a mesh model (data/mesh-model: a LandXML TIN, OBJ, STL, glTF) read from its geometry.glb, its triangles as they are
 *   when they are within the core's limits (a closed mesh only its faces turned up), else read off on a grid of the cell;
 * - a point cloud (io/importers/las: LAS, LAZ) from the same file, only its ground (class 2) when it is classified;
 * - a table with columns x, y and z (a CSV of surveyed points);
 * - another IFC model's IfcGeographicElement TERRAIN (data/ifc-step terrains: its face sets in the model's world).
 * Points become a grid of the cell (the mean height in each cell, the lowest when a point cloud is not classified) whose filled
 * squares become two triangles each, as the core divides a grid; no other triangulation. A dataset in a coordinate system is carried
 * into the project by the model's place on the map (data/plan-check placementOf), its heights less the map conversion's; a dataset
 * without one (local coordinates, as a course's IFC file) is taken in the project's coordinates as it is. Another IFC model is
 * carried by both models' map conversions when both have one, else taken as it is.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/terrain-source', ['data/datasets', 'data/dataset-files', 'data/geo', 'data/model', 'data/mesh-model', 'data/ifc-step'], (datasets, files, geo, model, mesh, ifcStep) => {
    const SLICE_MS = 25;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** The start of an IFC file read for its map conversion, as the model view reads it. */
    const HEAD = 16 * 1024 * 1024;
    const tidy = (v) => Math.round(v * 1e6) / 1e6;
    const mm = (v) => Math.round(v * 1000) / 1000;
    /** A table's columns of east, north and height. */
    const AXES = [/^(x|e|east|easting|ost|öst|ostlig)$/i, /^(y|n|north|northing|nord|norr|nordlig)$/i, /^(z|h|height|elevation|elev|höjd|hojd|alt|altitude)$/i];
    /** An error the person can act on: its text key and values (model-tools words it). @param {string} key @param {Record<string, any>} [params] */
    const fail = (key, params = {}) => Object.assign(new Error(D.t(key, params)), { key, params });

    /**
     * The terrain model's heights (api/heights `grid`: row by row from the north-west, a cell's height at its middle, NaN where there
     * is none), or a grid made of a dataset's points the same way, as create_terrain's arguments in the project's coordinates: each
     * cell's middle carried by `fromTM` and its height less `z0` (the project's zero above the sea). When the grid's axes stay the
     * project's (no turn, no scale) it is a `grid` whose rows run from the south along +y, as the catalogue reads one; otherwise
     * `points` with two `triangles` a square, each where its three corners have heights, as the core divides a grid. Null when no
     * height came. @param {{z: ArrayLike<number>, nx: number, ny: number, x0: number, y1: number, cell: number}} g
     * @param {{z0?: number|null}|null} place @param {(e: number, n: number) => number[]} fromTM
     * @returns {{grid: {origin: number[], step: number, rows: Array<Array<number|null>>}|null, points: number[][]|null, triangles: number[][]|null, name: null}|null}
     */
    function gridArgs(g, place, fromTM) {
      const { z, nx, ny, x0, y1, cell } = g;
      const z0 = place && Number.isFinite(place.z0) ? Number(place.z0) : 0;
      const height = (i, j) => { const v = Number(z[j * nx + i]); return Number.isFinite(v) ? mm(v - z0) : null; };
      const at = (i, j) => fromTM(x0 + (i + 0.5) * cell, y1 - (j + 0.5) * cell);
      let any = false;
      for (let k = 0; k < nx * ny && !any; k++) any = Number.isFinite(Number(z[k]));
      if (!any || nx < 2 || ny < 2) return null;
      // The south-west cell, the south-east and the north-west: the grid's axes in the project, to a millimetre over its extent.
      const o = at(0, ny - 1); const e = at(nx - 1, ny - 1); const n = at(0, 0);
      const aligned = Math.abs(e[0] - o[0] - (nx - 1) * cell) < 1e-3 && Math.abs(e[1] - o[1]) < 1e-3 && Math.abs(n[0] - o[0]) < 1e-3 && Math.abs(n[1] - o[1] - (ny - 1) * cell) < 1e-3;
      if (aligned) {
        const rows = [];
        for (let r = 0; r < ny; r++) { const j = ny - 1 - r; const row = []; for (let i = 0; i < nx; i++) row.push(height(i, j)); rows.push(row); }
        return { grid: { origin: [tidy(o[0]), tidy(o[1])], step: cell, rows }, points: null, triangles: null, name: null };
      }
      const index = new Int32Array(nx * ny).fill(-1);
      const points = [];
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const h = height(i, j);
          if (h === null) continue;
          const p = at(i, j);
          index[j * nx + i] = points.length;
          points.push([tidy(p[0]), tidy(p[1]), h]);
        }
      }
      const triangles = [];
      for (let j = 0; j + 1 < ny; j++) {
        for (let i = 0; i + 1 < nx; i++) {
          // South-west, south-east, north-east and north-west: counter-clockwise seen from above, divided from the south-west.
          const a = index[(j + 1) * nx + i]; const b = index[(j + 1) * nx + i + 1]; const c = index[j * nx + i + 1]; const d = index[j * nx + i];
          if (a >= 0 && b >= 0 && c >= 0) triangles.push([a, b, c]);
          if (a >= 0 && c >= 0 && d >= 0) triangles.push([a, c, d]);
        }
      }
      return triangles.length ? { grid: null, points, triangles, name: null } : null;
    }

    /**
     * Points thinned to a grid of `cell` metres whose nodes lie on the lowest x and y of the points: each point to its nearest node,
     * a node's height the mean of its points or the lowest (`how`), NaN where none fell; in gridArgs's form. Only the points `keep`
     * takes and that lie in `box` [west, south, east, north] count. `{over, width, depth}` when the grid would have more than `most`
     * nodes; null when no point counts.
     * @param {ArrayLike<number>} pts [x, y, z, …] @param {number} cell @param {number[]|null} box @param {'mean'|'min'} how @param {number} most
     * @param {((i: number) => boolean)|null} [keep]
     */
    function gridOf(pts, cell, box, how, most, keep) {
      const n = Math.floor(pts.length / 3);
      const inside = (i) => (!keep || keep(i)) && Number.isFinite(pts[i * 3 + 2]) && (!box || (pts[i * 3] >= box[0] && pts[i * 3] <= box[2] && pts[i * 3 + 1] >= box[1] && pts[i * 3 + 1] <= box[3]));
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; let used = 0;
      for (let i = 0; i < n; i++) {
        if (!inside(i)) continue;
        const x = pts[i * 3]; const y = pts[i * 3 + 1];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        used++;
      }
      if (!used) return null;
      const nx = Math.round((x1 - x0) / cell) + 1; const ny = Math.round((y1 - y0) / cell) + 1;
      if (nx * ny > most) return { over: nx * ny, width: x1 - x0, depth: y1 - y0 };
      const z = new Float64Array(nx * ny).fill(NaN);
      const count = how === 'mean' ? new Uint32Array(nx * ny) : null;
      for (let i = 0; i < n; i++) {
        if (!inside(i)) continue;
        const c = (ny - 1 - Math.round((pts[i * 3 + 1] - y0) / cell)) * nx + Math.round((pts[i * 3] - x0) / cell);
        const v = pts[i * 3 + 2];
        if (count) { z[c] = count[c] ? z[c] + v : v; count[c]++; } else if (!(z[c] <= v)) z[c] = v;
      }
      if (count) for (let c = 0; c < z.length; c++) if (count[c]) z[c] /= count[c];
      return { g: { z, nx, ny, x0: x0 - cell / 2, y1: y0 + (ny - 0.5) * cell, cell }, used };
    }

    /**
     * A surface read off on a grid of `cell` metres (when it has more points or triangles than a terrain may have): each node's height
     * where a triangle covers it seen from above, NaN elsewhere; in gridArgs's form, over the triangles with a corner in `box`.
     * `{over, width, depth}` when the grid would have more than `most` nodes; null when no triangle counts.
     * @param {ArrayLike<number>} pts @param {ArrayLike<number>} tris @param {number} cell @param {number[]|null} box @param {number} most
     */
    function rasterOf(pts, tris, cell, box, most) {
      const inBox = (k) => !box || (pts[k * 3] >= box[0] && pts[k * 3] <= box[2] && pts[k * 3 + 1] >= box[1] && pts[k * 3 + 1] <= box[3]);
      const kept = [];
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      for (let t = 0; t + 2 < tris.length; t += 3) {
        const c = [tris[t], tris[t + 1], tris[t + 2]];
        if (box && !c.some(inBox)) continue;
        kept.push(t);
        for (const k of c) { const x = pts[k * 3]; const y = pts[k * 3 + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (!kept.length) return null;
      if (box) { x0 = Math.max(x0, box[0]); y0 = Math.max(y0, box[1]); x1 = Math.min(x1, box[2]); y1 = Math.min(y1, box[3]); }
      const nx = Math.floor((x1 - x0) / cell) + 1; const ny = Math.floor((y1 - y0) / cell) + 1;
      if (nx * ny > most) return { over: nx * ny, width: x1 - x0, depth: y1 - y0 };
      const z = new Float64Array(nx * ny).fill(NaN);
      for (const t of kept) {
        const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]].map((k) => [pts[k * 3], pts[k * 3 + 1], pts[k * 3 + 2]]);
        const det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
        if (Math.abs(det) < 1e-12) continue;
        const i0 = Math.max(0, Math.ceil((Math.min(a[0], b[0], c[0]) - x0) / cell - 1e-9)); const i1 = Math.min(nx - 1, Math.floor((Math.max(a[0], b[0], c[0]) - x0) / cell + 1e-9));
        const k0 = Math.max(0, Math.ceil((Math.min(a[1], b[1], c[1]) - y0) / cell - 1e-9)); const k1 = Math.min(ny - 1, Math.floor((Math.max(a[1], b[1], c[1]) - y0) / cell + 1e-9));
        for (let k = k0; k <= k1; k++) {
          for (let i = i0; i <= i1; i++) {
            const x = x0 + i * cell; const y = y0 + k * cell;
            const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / det;
            const l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / det;
            const l3 = 1 - l1 - l2;
            if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
            z[(ny - 1 - k) * nx + i] = l1 * a[2] + l2 * b[2] + l3 * c[2];
          }
        }
      }
      return { g: { z, nx, ny, x0: x0 - cell / 2, y1: y0 + (ny - 0.5) * cell, cell }, used: kept.length };
    }

    /**
     * A surface's own triangles as create_terrain's points and triangles in the project: those with a corner in `box`, none on edge
     * seen from above, each counter-clockwise seen from above, and only the faces turned up when the surface is closed (a solid: as
     * many faces turn down as up, each at least a quarter); the points no triangle uses are left out.
     * @param {ArrayLike<number>} pts @param {ArrayLike<number>} tris @param {number[]|null} box
     * @param {(x: number, y: number) => number[]} toProject @param {number} dz added to each height
     * @returns {{points: number[][], triangles: number[][]}}
     */
    function surfaceArgs(pts, tris, box, toProject, dz) {
      const inBox = (k) => !box || (pts[k * 3] >= box[0] && pts[k * 3] <= box[2] && pts[k * 3 + 1] >= box[1] && pts[k * 3 + 1] <= box[3]);
      const turn = (a, b, c) => (pts[b * 3] - pts[a * 3]) * (pts[c * 3 + 1] - pts[a * 3 + 1]) - (pts[b * 3 + 1] - pts[a * 3 + 1]) * (pts[c * 3] - pts[a * 3]);
      const kept = []; let up = 0; let down = 0;
      for (let t = 0; t + 2 < tris.length; t += 3) {
        const a = tris[t]; const b = tris[t + 1]; const c = tris[t + 2];
        if (box && !inBox(a) && !inBox(b) && !inBox(c)) continue;
        const s = turn(a, b, c);
        if (!(Math.abs(s) > 1e-9)) continue;
        if (s > 0) up++; else down++;
        kept.push([a, b, c, s > 0 ? 1 : -1]);
      }
      const solid = up > 0 && down > 0 && Math.min(up, down) >= 0.25 * (up + down);
      const index = new Map(); const points = []; const triangles = [];
      const pointOf = (k) => {
        if (!index.has(k)) { const p = toProject(pts[k * 3], pts[k * 3 + 1]); index.set(k, points.length); points.push([tidy(p[0]), tidy(p[1]), mm(pts[k * 3 + 2] + dz)]); }
        return index.get(k);
      };
      for (const [a, b, c, side] of kept) {
        if (solid && side < 0) continue;
        const ids = [pointOf(a), pointOf(b), pointOf(c)];
        const [p, q, r] = ids.map((i) => points[i]);
        const s = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        if (Math.abs(s) < 1e-7) continue;
        triangles.push(s > 0 ? ids : [ids[0], ids[2], ids[1]]);
      }
      // Points of triangles left out after they were carried (on edge in the project) are dropped by numbering anew.
      const used = new Int32Array(points.length).fill(-1); const outPoints = [];
      const out = triangles.map((tri) => tri.map((i) => { if (used[i] < 0) { used[i] = outPoints.length; outPoints.push(points[i]); } return used[i]; }));
      return { points: outPoints, triangles: out };
    }

    // ---- the workspace's datasets ------------------------------------------------------------------------------------------
    /** A table's columns of east, north and height by name, or null. @param {Array<{name: string}|string>} columns */
    function xyzOf(columns) {
      const names = (columns || []).map((c) => String(c && typeof c === 'object' ? c.name : c).trim());
      const [x, y, z] = AXES.map((re) => names.find((n) => re.test(n)) || null);
      return x && y && z ? { x, y, z } : null;
    }
    /** The coordinate system of a dataset's record ('' when it has none). @param {any} ds */
    function crsOf(ds) {
      const crs = String(geo.crsOfMeta(ds) || (ds && ds.model && ds.model.crs) || '').trim();
      return /^(undefined\b.*)?$/i.test(crs) ? '' : crs;
    }
    /**
     * What terrain a dataset can give: 'points' (a point cloud), 'surface' (a mesh model), 'table' (columns x, y, z), 'ifc' (an IFC
     * model with an IfcGeographicElement) or null. @param {any} ds the dataset's record
     */
    function kindOf(ds) {
      if (!ds || !ds.id || ds.trashed) return null;
      const m = ds.model;
      if (ds.kind === 'model' && m) {
        if (mesh.isMesh(ds)) return m.points || m.format === 'las' || m.format === 'laz' ? 'points' : 'surface';
        if (model.isDxf(ds)) return null;
        return (m.types || []).some((x) => /^IfcGeographicElement$/i.test(String(x && x.name))) ? 'ifc' : null;
      }
      return (!ds.kind || ds.kind === 'table') && xyzOf(ds.columns) ? 'table' : null;
    }
    /**
     * The workspace's datasets a terrain can be taken from, the model's own left out.
     * @param {any[]} list the datasets' records @param {string|null} [own] @returns {Array<{id: string, name: string, kind: string, crs: string}>}
     */
    function candidates(list, own) {
      return (list || []).filter((ds) => ds && ds.id !== own).map((ds) => ({ id: String(ds.id), name: String(ds.name || ds.id), kind: kindOf(ds), crs: ds.kind === 'model' && !mesh.isMesh(ds) ? '' : crsOf(ds) }))
        .filter((x) => x.kind);
    }

    /** A binary glTF's JSON and its BIN chunk. @param {Uint8Array} bytes */
    function glbOf(bytes) {
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (bytes.length < 28 || dv.getUint32(0, true) !== 0x46546c67) throw fail('model.edit.terrain.empty');
      const length = dv.getUint32(12, true);
      const json = JSON.parse(new TextDecoder('utf-8').decode(bytes.subarray(20, 20 + length)));
      const at = 28 + length;
      return { json, bin: bytes.subarray(at, at + dv.getUint32(20 + length, true)) };
    }
    /** An accessor's numbers, copied (data/mesh-model writes them packed, without a stride). */
    function accessorOf(g, i) {
      const acc = g.json.accessors[i];
      const view = g.json.bufferViews[acc.bufferView];
      const n = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 })[acc.type] || 1;
      const Type = acc.componentType === 5126 ? Float32Array : acc.componentType === 5125 ? Uint32Array : acc.componentType === 5123 ? Uint16Array : Uint8Array;
      const from = (view.byteOffset || 0) + (acc.byteOffset || 0);
      return new Type(g.bin.slice(from, from + acc.count * n * Type.BYTES_PER_ELEMENT).buffer, 0, acc.count * n);
    }
    /**
     * A mesh model's geometry (data/mesh-model's geometry.glb) back in its own coordinates with Z up: its triangles, or its points
     * (mode 0) with each point's class (a point cloud's node is named by its class code, io/importers/las).
     * @param {any} ds @returns {Promise<{points: Float64Array, triangles: Uint32Array, codes: Int16Array|null}>}
     */
    async function meshOf(ds) {
      const f = await files.read(ds.id, mesh.GEOMETRY_FILE, 'geometry');
      if (!f) throw fail('model.edit.terrain.empty');
      const g = glbOf(f.bytes);
      const m = ds.model || {}; const o = m.origin || [0, 0, 0]; const zUp = m.up !== 'y';
      const prims = [];
      let count = 0; let corners = 0;
      for (const node of g.json.nodes || []) {
        const me = node.mesh === undefined ? null : g.json.meshes[node.mesh];
        for (const prim of (me && me.primitives) || []) {
          if (!prim.attributes || prim.attributes.POSITION === undefined) continue;
          const points = prim.mode === 0;
          if (!points && prim.indices === undefined) continue;
          prims.push({ prim, code: points ? Number(node.name) : NaN, points });
          count += g.json.accessors[prim.attributes.POSITION].count;
          if (!points) corners += g.json.accessors[prim.indices].count;
        }
      }
      const pts = new Float64Array(count * 3); const tris = new Uint32Array(corners);
      const anyPoints = prims.some((p) => p.points);
      const codes = anyPoints ? new Int16Array(count).fill(-1) : null;
      let base = 0; let t = 0; let since = performance.now();
      for (const { prim, code, points } of prims) {
        const pos = accessorOf(g, prim.attributes.POSITION);
        for (let i = 0; i < pos.length; i += 3) {
          const k = (base + i / 3) * 3;
          // glTF's frame (Y up) turned back: Z up (x, z, -y) or Y up as it is, then laid with its height on Z.
          if (zUp) { pts[k] = pos[i] + o[0]; pts[k + 1] = -pos[i + 2] + o[1]; pts[k + 2] = pos[i + 1] + o[2]; } else { pts[k] = pos[i] + o[0]; pts[k + 1] = -(pos[i + 2] + o[2]); pts[k + 2] = pos[i + 1] + o[1]; }
        }
        if (points && codes) codes.fill(Number.isFinite(code) ? code : 0, base, base + pos.length / 3);
        if (!points) { const idx = accessorOf(g, prim.indices); for (let i = 0; i < idx.length; i++) tris[t++] = base + idx[i]; }
        base += pos.length / 3;
        if (performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
      }
      return { points: pts, triangles: tris.subarray(0, t - (t % 3)), codes };
    }
    /** A number of a table's cell (a text with a decimal comma too), NaN for none. */
    const numberOf = (v) => (typeof v === 'number' ? v : v === null || v === undefined || String(v).trim() === '' ? NaN : Number(String(v).replace(/[\s ]/g, '').replace(',', '.')));
    /** A table's points from its columns x, y and z, the rows without three numbers left out. @param {any} ds @returns {Promise<Float64Array>} */
    async function tableOf(ds) {
      const handle = await datasets.ensureOpen(ds.id);
      const c = xyzOf(handle.columns);
      if (!c) throw fail('model.edit.terrain.empty');
      const q = datasets.quoteIdent;
      const out = [];
      for (let last = 0; ;) {
        const r = await handle.engine.exec(`select rowid, ${q(c.x)}, ${q(c.y)}, ${q(c.z)} from data where rowid > ? order by rowid limit 20000`, [last]);
        const batch = r[0] ? r[0].values : [];
        if (!batch.length) break;
        for (const row of batch) {
          last = Number(row[0]);
          const x = numberOf(row[1]); const y = numberOf(row[2]); const z = numberOf(row[3]);
          if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) out.push(x, y, z);
        }
        await breathe();
      }
      return Float64Array.from(out);
    }
    /**
     * Another IFC model's terrains (data/ifc-step terrains), merged, with its place on the map (its own IfcMapConversion) or null.
     * @param {any} ds @returns {Promise<{points: number[], triangles: number[], unread: number, place: any}>}
     */
    async function ifcOf(ds) {
      const file = await model.original(ds.id);
      if (!file || !file.bytes) throw fail('model.edit.terrain.noterrain');
      const got = await ifcStep.terrains(file.bytes);
      const points = []; const triangles = [];
      for (const tr of got.terrains) {
        const base = points.length / 3;
        for (const v of tr.points) points.push(v);
        for (const i of tr.triangles) triangles.push(base + i);
      }
      if (!triangles.length) throw fail('model.edit.terrain.noterrain');
      const planCheck = D.require('data/plan-check');
      const place = planCheck.placementOf(new TextDecoder('latin1').decode(file.bytes.subarray(0, Math.min(file.bytes.length, HEAD))));
      return { points, triangles, unread: got.unread || 0, place };
    }

    /**
     * How a source's coordinates reach the project: `toProject` and `toSource` in plan, and `dz` added to a height. A dataset in a
     * coordinate system goes through SWEREF 99 TM and the model's place (`fromTM` its inverse); another IFC model through both
     * models' map conversions; anything else is local, the project's own coordinates.
     * @param {{crs?: string, place?: any}} src @param {any} place the model's placement, or null @param {any} planUnderlay
     */
    function mappingOf(src, place, planUnderlay) {
      const same = (x, y) => [x, y];
      const local = { toProject: same, toSource: same, dz: 0, local: true };
      const fromTM = place && typeof place.toTM === 'function' && (place.from === 'map' || place.from === 'site') ? planUnderlay.fromTMOf(place) : null;
      if (src.place !== undefined) {
        const own = src.place && src.place.from === 'map' ? planUnderlay.fromTMOf(src.place) : null;
        if (!own || !fromTM || place.from !== 'map') return local;
        return { toProject: (x, y) => { const tm = src.place.toTM(x, y); return fromTM(tm[0], tm[1]); }, toSource: (x, y) => { const tm = place.toTM(x, y); return own(tm[0], tm[1]); },
          dz: (Number(src.place.z0) || 0) - (Number(place.z0) || 0), local: false };
      }
      const crs = src.crs || '';
      if (!crs) return local;
      if (!geo.knownCrs(crs)) throw fail('model.edit.terrain.crsunknown', { crs: geo.crsLabel(crs) || crs });
      if (!fromTM) throw fail('model.edit.terrain.crsnoplace', { crs: geo.crsLabel(crs) || crs });
      const code = geo.crsCode(crs);
      const toTM = code === 3006 ? same : (x, y) => { const ll = geo.toWgs84({ type: 'Point', coordinates: [x, y] }, crs); return ll ? geo.wgs84ToSweref(ll.coordinates[0], ll.coordinates[1]) : [NaN, NaN]; };
      const fromTMsrc = code === 3006 ? same : (e, n) => { const ll = geo.swerefToWgs84(e, n); return geo.fromWgs84(ll[0], ll[1], crs) || [NaN, NaN]; };
      return { toProject: (x, y) => { const tm = toTM(x, y); return fromTM(tm[0], tm[1]); }, toSource: (x, y) => { const tm = place.toTM(x, y); return fromTMsrc(tm[0], tm[1]); },
        dz: -(Number(place.z0) || 0), local: false };
    }
    /** The area [west, south, east, north] of the project carried into the source's coordinates, or null for all of it. */
    function boxIn(area, map) {
      if (!area) return null;
      const c = [[area[0], area[1]], [area[2], area[1]], [area[2], area[3]], [area[0], area[3]]].map((p) => map.toSource(p[0], p[1]));
      if (!c.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))) return null;
      return [Math.min(...c.map((p) => p[0])), Math.min(...c.map((p) => p[1])), Math.max(...c.map((p) => p[0])), Math.max(...c.map((p) => p[1]))];
    }
    /** The cell that would keep a grid of width × depth metres within `most` nodes, at least half a metre above the one given. */
    const cellFor = (width, depth, most, cell) => Math.max(Math.ceil(Math.sqrt(Math.max(width * depth, 1) / (most * 0.9)) * 10) / 10, cell + 0.5);

    /**
     * create_terrain's arguments from a dataset of the workspace (see the head of the file) in the project's coordinates, and the
     * notes to show beside them ({key, params}). Throws an error with `key` and `params` the person can act on: no place for a
     * dataset in a system, a system the app cannot convert, no heights in the area, no ground, no terrain, or a grid over the limits
     * with the cell that would do.
     * @param {any} ds the dataset's record
     * @param {{place: any, cell: number, area: number[]|null, most: number, mostTriangles: number}} o the model's placement (or null),
     *   the cell in metres, the area in the project's coordinates (null: all of it) and the core's max_terrain_points and
     *   max_terrain_triangles
     * @returns {Promise<{args: any, notes: Array<{key: string, params?: Record<string, any>}>}>}
     */
    async function terrainFrom(ds, o) {
      const kind = kindOf(ds);
      if (!kind) throw fail('model.edit.terrain.empty');
      const planUnderlay = await D.ensure(['kontrollera'], () => D.require('data/plan-underlay'));
      const notes = [];
      const cell = o.cell > 0 ? o.cell : 1;
      let src; let map;
      if (kind === 'ifc') {
        src = await ifcOf(ds);
        map = mappingOf({ place: src.place }, o.place, planUnderlay);
        if (src.unread) notes.push({ key: 'model.edit.terrain.unread', params: { n: src.unread } });
      } else {
        map = mappingOf({ crs: crsOf(ds) }, o.place, planUnderlay);
        src = kind === 'table' ? { points: await tableOf(ds), triangles: null, codes: null } : await meshOf(ds);
      }
      if (map.local) notes.push({ key: 'model.edit.terrain.local' });
      else if (o.place && o.place.from === 'site') notes.push({ key: 'model.edit.terrain.approx' });
      const box = boxIn(o.area, map);
      const name = String(ds.name || '').slice(0, 200) || null;
      const gridded = (got) => {
        if (!got) throw fail('model.edit.terrain.empty');
        if (got.over) throw fail('model.edit.terrain.big', { n: got.over, most: o.most, cell: cellFor(got.width, got.depth, o.most, cell) });
        const args = gridArgs(got.g, { z0: -map.dz }, map.toProject);
        if (!args) throw fail('model.edit.terrain.empty');
        return Object.assign(args, { name });
      };
      if (src.triangles && src.triangles.length) {
        const own = surfaceArgs(src.points, src.triangles, box, map.toProject, map.dz);
        if (own.triangles.length && own.points.length <= o.most && own.triangles.length <= o.mostTriangles) return { args: { grid: null, points: own.points, triangles: own.triangles, name }, notes };
        if (!own.triangles.length) throw fail('model.edit.terrain.empty');
        notes.push({ key: 'model.edit.terrain.resampled', params: { cell } });
        return { args: gridded(rasterOf(src.points, src.triangles, cell, box, o.most)), notes };
      }
      // Points: a point cloud's ground (class 2) when it is classified, the mean in each cell; an unclassified cloud's lowest.
      const codes = src.codes;
      const classified = !!codes && codes.some((c) => c > 1);
      if (classified && !codes.some((c) => c === 2)) throw fail('model.edit.terrain.noground');
      const how = kind === 'points' && !classified ? 'min' : 'mean';
      const got = gridOf(src.points, cell, box, how, o.most, classified ? (i) => codes[i] === 2 : null);
      const args = gridded(got);
      if (classified) notes.push({ key: 'model.edit.terrain.ground' });
      notes.push({ key: how === 'min' ? 'model.edit.terrain.gridded.min' : 'model.edit.terrain.gridded.mean', params: { n: got.used, cell } });
      return { args, notes };
    }

    return { gridArgs, gridOf, rasterOf, surfaceArgs, xyzOf, crsOf, kindOf, candidates, terrainFrom };
  });
})();
