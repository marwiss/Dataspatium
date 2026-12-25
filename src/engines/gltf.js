// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Geometry from Dataregium's geometry API (decision OB-20.1, step 4): a binary glTF (GLB) is read in a worker into the same
 * meshes that engines/ifc makes of an IFC file, so that viz/model-draw draws a model from the server without its IFC file. A node
 * with a mesh is one element: named by its GlobalId, with `extras.step` as the element's id and `extras.class` and
 * `extras.storey` beside it; children with meshes belong to the same element. The server's root turns IFC's Z up into glTF's
 * Y up, which is the view's own frame, so a model near its origin needs no coordination matrix. One at map coordinates, which its nodes'
 * matrices hold in double precision, is moved near the origin with a coordination matrix that says so, and what still lies far away has
 * batches with an origin of their own, as engines/ifc gives them (P-1892, P-1903). No library: the JSON and BIN chunks are read directly,
 * and a primitive of triangles without normals gets them with a crease at 30 degrees. Primitives of points (mode 0, a point cloud: io/importers/las) go
 * to one last batch with `points: true` and a colour per point (`colors`, RGB bytes from COLOR_0), and `intensity` where the points have one
 * (`_INTENSITY`, P-1097); lines are not read.
 * Gaussian splats (data/mesh-model pointsGlb, P-436) are such points with `splats` beside them: `shape`, four words a splat, the
 * covariance's six numbers as shares of the largest (xx xy, xz yy, yz zz) and the largest as a float, and `color`, sRGB with the opacity.
 * A material with a base colour texture (P-524) has a batch of its own, with `uv` (KHR_texture_transform applied) and `texture`:
 * the picture's bytes (PNG, JPEG or WebP by their first bytes, inside the file; the same object where materials share it), the
 * wrapping and the cutoff of a mask. Other textures (normals, roughness, light) and a picture outside the file are not read.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** The worker: a standalone named function, serialised as source; nothing outside it is referenced. */
  function dataspatiumGltfWorker() {
    var TYPES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
    function readOne(dv, at, type) {
      switch (type) {
        case 5126: return dv.getFloat32(at, true);
        case 5125: return dv.getUint32(at, true);
        case 5123: return dv.getUint16(at, true);
        case 5122: return dv.getInt16(at, true);
        case 5121: return dv.getUint8(at);
        default: return dv.getInt8(at);
      }
    }
    function accessor(gltf, bin, index) {
      var acc = gltf.accessors[index];
      var n = TYPES[acc.type] || 1;
      var out = new Float64Array(acc.count * n);
      if (acc.bufferView === undefined) return { data: out, n: n, count: acc.count };
      var view = gltf.bufferViews[acc.bufferView];
      var size = acc.componentType === 5126 || acc.componentType === 5125 ? 4 : acc.componentType === 5123 || acc.componentType === 5122 ? 2 : 1;
      var offset = (view.byteOffset || 0) + (acc.byteOffset || 0);
      var stride = view.byteStride || n * size;
      var dv = new DataView(bin);
      for (var k = 0; k < acc.count; k++) for (var c = 0; c < n; c++) out[k * n + c] = readOne(dv, offset + k * stride + c * size, acc.componentType);
      return { data: out, n: n, count: acc.count };
    }
    /** Column-major 4x4 product a * b. */
    function mul(a, b) {
      var o = new Array(16);
      for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) { var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
      return o;
    }
    var IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    function local(node) {
      if (node.matrix && node.matrix.length === 16) return node.matrix.slice();
      var t = node.translation || [0, 0, 0]; var q = node.rotation || [0, 0, 0, 1]; var s = node.scale || [1, 1, 1];
      var x = q[0], y = q[1], z = q[2], w = q[3];
      var xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
      return [
        (1 - 2 * (yy + zz)) * s[0], 2 * (xy + wz) * s[0], 2 * (xz - wy) * s[0], 0,
        2 * (xy - wz) * s[1], (1 - 2 * (xx + zz)) * s[1], 2 * (yz + wx) * s[1], 0,
        2 * (xz + wy) * s[2], 2 * (yz - wx) * s[2], (1 - 2 * (xx + yy)) * s[2], 0,
        t[0], t[1], t[2], 1];
    }
    // The take-off measures of an element (PLAN AI), in the mesh's frame (metres, Y up): the plan area is the horizontal projection
    // of the closed surface, half of the projected area of all its triangles; the side area is one side of the main vertical faces,
    // a quarter of the largest eigenvalue of the horizontal normals' tensor weighted by area (a wall's two sides give four times one
    // side); the length is the extent along the main horizontal direction, perpendicular to those faces, read from the extents along
    // 16 fixed directions (at most 0.5 % short); the height is the vertical extent.
    var DIRS = 16; var DCOS = []; var DSIN = [];
    for (var di = 0; di < DIRS; di++) { DCOS.push(Math.cos(di * Math.PI / DIRS)); DSIN.push(Math.sin(di * Math.PI / DIRS)); }
    function newStats() {
      var lo = new Float64Array(DIRS); var hi = new Float64Array(DIRS); lo.fill(Infinity); hi.fill(-Infinity);
      return { area: 0, volume: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], plan: 0, sxx: 0, sxz: 0, szz: 0, lo: lo, hi: hi };
    }
    function measureVertex(st, x, z) {
      for (var i = 0; i < DIRS; i++) { var p = x * DCOS[i] + z * DSIN[i]; if (p < st.lo[i]) st.lo[i] = p; if (p > st.hi[i]) st.hi[i] = p; }
    }
    function measureTriangle(st, kx, ky, kz) {
      st.plan += Math.abs(ky) / 4;
      var h = Math.sqrt(kx * kx + kz * kz);
      if (h > 0) { st.sxx += kx * kx / h; st.sxz += kx * kz / h; st.szz += kz * kz / h; }
    }
    /** [plan area, side area, length, height] of an element. */
    function measures(st) {
      if (!(st.max[1] >= st.min[1])) return null;
      var half = (st.sxx + st.szz) / 2; var dev = Math.sqrt((st.sxx - st.szz) * (st.sxx - st.szz) / 4 + st.sxz * st.sxz);
      var side = (half + dev) / 4;
      var length;
      if (st.sxx + st.szz > 0) {
        var along = 0.5 * Math.atan2(2 * st.sxz, st.sxx - st.szz) + Math.PI / 2;
        along = ((along % Math.PI) + Math.PI) % Math.PI;
        var k = Math.round(along / (Math.PI / DIRS)) % DIRS;
        length = st.hi[k] - st.lo[k];
      } else {
        length = 0;
        for (var i = 0; i < DIRS; i++) if (st.hi[i] - st.lo[i] > length) length = st.hi[i] - st.lo[i];
      }
      return [st.plan, side, length, st.max[1] - st.min[1]];
    }
    function parse(buffer) {
      var dv = new DataView(buffer);
      if (buffer.byteLength < 20 || dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a binary glTF');
      var length = Math.min(dv.getUint32(8, true), buffer.byteLength);
      var at = 12; var json = null; var bin = null;
      while (at + 8 <= length) {
        var len = dv.getUint32(at, true); var type = dv.getUint32(at + 4, true);
        if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, at + 8, len)));
        else if (type === 0x004E4942) bin = buffer.slice(at + 8, at + 8 + len);
        at += 8 + len;
      }
      if (!json) throw new Error('glTF without a JSON chunk');
      return { json: json, bin: bin || new ArrayBuffer(0) };
    }
    /** Metres from the origin beyond which single precision is coarser than a millimetre, and the step the origins are taken in. */
    var FAR = 10000; var ORIGIN_STEP = 4000;
    function originOf(p) { return p.some(function (v) { return Math.abs(v) > FAR; }) ? p.map(function (v) { return Math.round(v / ORIGIN_STEP) * ORIGIN_STEP; }) : null; }
    function meshes(buffer, report, sequential) {
      /** What the whole model is moved by, told by the first corner met; a file from elsewhere keeps its coordinates. */
      var back = sequential ? [0, 0, 0] : null;
      /** The first corner of `pos` where the matrix puts it, and the matrix with the model's move in it. */
      function place(m, pos) {
        var x = pos.data[0], y = pos.data[1], z = pos.data[2];
        var p = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
        if (!back) back = originOf(p) || [0, 0, 0];
        var moved = m.slice(); for (var k = 0; k < 3; k++) { moved[12 + k] -= back[k]; p[k] -= back[k]; }
        return { m: moved, p: p };
      }
      var g = parse(buffer); var gltf = g.json; var bin = g.bin;
      var byColor = {}; var batches = []; var ranges = []; var stats = {}; var nodes = []; var storeys = []; var seq = 0; var pointPrims = []; var nElem = 0;
      var pictures = {}; var textures = {};
      /** The picture of an image inside the file, or null: its kind by its first bytes, never by what the file says. */
      function pictureOf(no) {
        if (pictures[no] !== undefined) return pictures[no];
        var image = (gltf.images || [])[no]; var view = image && image.bufferView !== undefined ? gltf.bufferViews[image.bufferView] : null;
        var found = null;
        if (view && view.byteLength > 12) {
          var from = view.byteOffset || 0; var b = new Uint8Array(bin.slice(from, from + view.byteLength));
          var type = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47 ? 'image/png' : b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF ? 'image/jpeg'
            : b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 ? 'image/webp' : '';
          if (type) found = { type: type, bytes: b };
        }
        pictures[no] = found;
        return found;
      }
      /** The base colour texture of a material, or null: the picture, its wrapping, its mask, and how its coordinates are read. */
      function textureOf(no) {
        if (no === undefined || !gltf.materials || !gltf.materials[no]) return null;
        if (textures[no] !== undefined) return textures[no];
        textures[no] = null;
        var m = gltf.materials[no]; var info = m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorTexture;
        var tex = info && (gltf.textures || [])[info.index];
        if (!tex) return null;
        var webp = tex.extensions && tex.extensions.EXT_texture_webp;
        var picture = pictureOf(webp && webp.source !== undefined ? webp.source : tex.source);
        if (!picture && tex.source !== undefined) picture = pictureOf(tex.source);
        if (!picture) return null;
        var sampler = (tex.sampler !== undefined && gltf.samplers && gltf.samplers[tex.sampler]) || {};
        var move = (info.extensions && info.extensions.KHR_texture_transform) || null;
        textures[no] = {
          of: { picture: picture, wrapS: sampler.wrapS || 10497, wrapT: sampler.wrapT || 10497, cutoff: m.alphaMode === 'MASK' ? (m.alphaCutoff === undefined ? 0.5 : m.alphaCutoff) : 0, blend: m.alphaMode === 'BLEND' },
          set: move && move.texCoord !== undefined ? move.texCoord : info.texCoord || 0, move: move };
        return textures[no];
      }
      function batchFor(prim, origin) {
        var m = prim.material !== undefined && gltf.materials ? gltf.materials[prim.material] : null;
        var c = (m && m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorFactor) || [0.8, 0.8, 0.8, 1];
        var color = [c[0], c[1], c[2], c[3] === undefined ? 1 : c[3]];
        var key = color.map(function (v) { return Math.round(v * 1000) / 1000; }).join(',');
        var tex = textureOf(prim.material);
        if (tex && prim.attributes['TEXCOORD_' + tex.set] === undefined) tex = null;
        if (tex) key = 'texture ' + prim.material;
        if (origin) key += '@' + origin.join(',');
        var b = byColor[key];
        if (!b) { b = { at: batches.length, color: color, origin: origin, tex: tex, uv: [], positions: [], normals: [], ids: [], elems: [], index: [], vertices: 0 }; byColor[key] = b; batches.push(b); }
        return b;
      }
      // Primitives without normals: the faces that meet in a corner share a normal while they turn less than 30 degrees from the first of
      // them, and past that the corner is made again with one of its own, so that a wall's edge is sharp and a pipe's side is round.
      var CREASE = Math.cos(Math.PI / 6); /** corner -> [corner made, x, y, z of its first face, ...] */ var creases = new Map();
      function corner(b, at, x, y, z) {
        var made = creases.get(at); var to = -1;
        if (!made) { creases.set(at, [at, x, y, z]); to = at; }
        else for (var i = 0; i < made.length && to < 0; i += 4) if (made[i + 1] * x + made[i + 2] * y + made[i + 3] * z >= CREASE) to = made[i];
        if (to < 0) {
          to = b.positions.length / 3; made.push(to, x, y, z);
          b.positions.push(b.positions[at * 3], b.positions[at * 3 + 1], b.positions[at * 3 + 2]); b.normals.push(0, 0, 0);
          b.ids.push(b.ids[at * 3], b.ids[at * 3 + 1], b.ids[at * 3 + 2]); b.elems.push(b.elems[at]);
          if (b.tex) b.uv.push(b.uv[at * 2], b.uv[at * 2 + 1]);
        }
        b.normals[to * 3] += x; b.normals[to * 3 + 1] += y; b.normals[to * 3 + 2] += z;
        return to;
      }
      function addMesh(mesh, world, id) {
        var st = stats[id];
        var prims = mesh.primitives || [];
        for (var p = 0; p < prims.length; p++) {
          var prim = prims[p];
          if (prim.mode === 0 && prim.attributes && prim.attributes.POSITION !== undefined) { pointPrims.push({ prim: prim, m: world, id: id }); continue; }
          if ((prim.mode !== undefined && prim.mode !== 4) || !prim.attributes || prim.attributes.POSITION === undefined) continue;
          var pos = accessor(gltf, bin, prim.attributes.POSITION);
          var nor = prim.attributes.NORMAL !== undefined ? accessor(gltf, bin, prim.attributes.NORMAL) : null;
          var idx = prim.indices !== undefined ? accessor(gltf, bin, prim.indices).data : null;
          if (!pos.count) continue;
          var at = place(world, pos); var m = at.m;
          // The whole element goes by its first corner: its parts share one origin, and its volume is counted from there.
          if (!st.ref) { st.ref = at.p; st.origin = originOf(at.p); }
          var b = batchFor(prim, st.origin); var ref = st.ref;
          var base = b.vertices;
          if (b.tex) {
            // The transform as the extension writes it: scaled, turned counter-clockwise as the picture is seen (V down), moved.
            var ti = prim.attributes['TEXCOORD_' + b.tex.set]; var tc = accessor(gltf, bin, ti); var kind = gltf.accessors[ti].componentType;
            var unit = kind === 5121 ? 255 : kind === 5123 ? 65535 : 1; var mv = b.tex.move || {};
            var sc = mv.scale || [1, 1]; var of = mv.offset || [0, 0]; var cos = Math.cos(mv.rotation || 0); var sin = Math.sin(mv.rotation || 0);
            for (var w = 0; w < pos.count; w++) {
              var tu = sc[0] * (tc.data[w * 2] || 0) / unit; var tv = sc[1] * (tc.data[w * 2 + 1] || 0) / unit;
              b.uv.push(cos * tu + sin * tv + of[0], cos * tv - sin * tu + of[1]);
            }
          }
          var r = (id >>> 16) & 255; var gr = (id >>> 8) & 255; var bl = id & 255;
          for (var v = 0; v < pos.count; v++) {
            var x = pos.data[v * 3], y = pos.data[v * 3 + 1], z = pos.data[v * 3 + 2];
            var wx = m[0] * x + m[4] * y + m[8] * z + m[12]; var wy = m[1] * x + m[5] * y + m[9] * z + m[13]; var wz = m[2] * x + m[6] * y + m[10] * z + m[14];
            b.positions.push(wx, wy, wz);
            if (nor) {
              var nx = nor.data[v * 3], ny = nor.data[v * 3 + 1], nz = nor.data[v * 3 + 2];
              var tx = m[0] * nx + m[4] * ny + m[8] * nz; var ty = m[1] * nx + m[5] * ny + m[9] * nz; var tz = m[2] * nx + m[6] * ny + m[10] * nz;
              var l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
              b.normals.push(tx / l, ty / l, tz / l);
            } else b.normals.push(0, 0, 0);
            b.ids.push(r, gr, bl);
            b.elems.push(st.n);
            if (wx < st.min[0]) st.min[0] = wx; if (wy < st.min[1]) st.min[1] = wy; if (wz < st.min[2]) st.min[2] = wz;
            if (wx > st.max[0]) st.max[0] = wx; if (wy > st.max[1]) st.max[1] = wy; if (wz > st.max[2]) st.max[2] = wz;
            measureVertex(st, wx, wz);
          }
          var first = b.index.length; var count = idx ? idx.length : pos.count; count -= count % 3;
          var signed = 0;
          for (var t = 0; t < count; t += 3) {
            var a = base + (idx ? idx[t] : t); var c2 = base + (idx ? idx[t + 1] : t + 1); var d = base + (idx ? idx[t + 2] : t + 2);
            b.index.push(a, c2, d);
            var P = b.positions;
            var ax = P[a * 3] - ref[0], ay = P[a * 3 + 1] - ref[1], az = P[a * 3 + 2] - ref[2]; var bx = P[c2 * 3] - ref[0], by = P[c2 * 3 + 1] - ref[1], bz = P[c2 * 3 + 2] - ref[2]; var cx = P[d * 3] - ref[0], cy = P[d * 3 + 1] - ref[1], cz = P[d * 3 + 2] - ref[2];
            var ux = bx - ax, uy = by - ay, uz = bz - az; var sx = cx - ax, sy = cy - ay, sz = cz - az;
            var kx = uy * sz - uz * sy, ky = uz * sx - ux * sz, kz = ux * sy - uy * sx;
            var area2 = Math.sqrt(kx * kx + ky * ky + kz * kz);
            st.area += area2 / 2;
            measureTriangle(st, kx, ky, kz);
            signed += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
            if (!nor && area2 > 0) {
              b.index[first + t] = corner(b, a, kx / area2, ky / area2, kz / area2); b.index[first + t + 1] = corner(b, c2, kx / area2, ky / area2, kz / area2); b.index[first + t + 2] = corner(b, d, kx / area2, ky / area2, kz / area2);
            }
          }
          if (!nor) { var Q = b.normals; for (var q = base * 3; q < Q.length; q += 3) { var ln = Math.sqrt(Q[q] * Q[q] + Q[q + 1] * Q[q + 1] + Q[q + 2] * Q[q + 2]) || 1; Q[q] /= ln; Q[q + 1] /= ln; Q[q + 2] /= ln; } creases.clear(); }
          st.volume += Math.abs(signed);
          b.vertices = b.positions.length / 3;
          ranges.push(id, b.at, first, count);
        }
      }
      function walk(index, parent, elementId) {
        var node = gltf.nodes[index];
        if (!node) return;
        var world = mul(parent, local(node));
        var extras = node.extras || {};
        var own = elementId;
        if (own === null && node.mesh !== undefined) {
          var given = Number(extras.step);
          own = sequential ? ++seq : Number.isFinite(given) && given > 0 ? Math.floor(given) : 10000000 + (++seq);
          nodes.push({ id: own, node: index, guid: String(node.name || ''), cls: String(extras.class || ''), storey: String(extras.storey || ''), name: 'name' in extras ? String(extras.name === null ? '' : extras.name) : null });
          stats[own] = newStats(); stats[own].most = extras.box; stats[own].n = nElem++;
          if (report && nodes.length % 200 === 0) report(nodes.length);
        }
        // A storey of the server's: named by its GlobalId, with its name and its elevation in metres beside it.
        if (own === null && node.name && (extras.storey === node.name || extras.class === 'IfcBuildingStorey')) storeys.push({ guid: String(node.name), name: 'name' in extras ? String(extras.name === null ? '' : extras.name) : null, elevation: typeof extras.elevation === 'number' ? extras.elevation : null });
        if (node.mesh !== undefined && own !== null && gltf.meshes[node.mesh]) addMesh(gltf.meshes[node.mesh], world, own);
        var children = node.children || [];
        for (var i = 0; i < children.length; i++) walk(children[i], world, own);
      }
      /**
       * The primitives drawn as points (mode 0), all in one batch with a colour per point from COLOR_0 (grey without), written
       * straight into typed arrays: a point cloud has millions of them.
       */
      function points(list, batchNo) {
        var total = 0;
        for (var i = 0; i < list.length; i++) total += gltf.accessors[list[i].prim.attributes.POSITION].count;
        var P = new Float32Array(total * 3); var C = new Uint8Array(total * 3); var I = new Uint8Array(total * 3); var X = new Uint32Array(total);
        var at = 0;
        var soft = list.some(function (it) { return it.prim.attributes._SPLAT_SCALE !== undefined; }); var shape = soft ? new Uint32Array(total * 4) : null; var paint = soft ? new Uint8Array(total * 4) : null;
        var light = list.some(function (it) { return it.prim.attributes._INTENSITY !== undefined; }) ? new Uint16Array(total) : null;
        for (var j = 0; j < list.length; j++) {
          var it = list[j]; var id = it.id; var st = stats[id];
          if (light && it.prim.attributes._INTENSITY !== undefined) light.set(accessor(gltf, bin, it.prim.attributes._INTENSITY).data, at);
          var pos = accessor(gltf, bin, it.prim.attributes.POSITION); var m = pos.count ? place(it.m, pos).m : it.m;
          var ci = it.prim.attributes.COLOR_0;
          var col = ci !== undefined ? accessor(gltf, bin, ci) : null;
          var ct = ci !== undefined ? gltf.accessors[ci].componentType : 0;
          var scale = ct === 5121 ? 1 : ct === 5123 ? 1 / 257 : 255;
          var r = (id >>> 16) & 255; var gr = (id >>> 8) & 255; var bl = id & 255;
          for (var v = 0; v < pos.count; v++) {
            var x = pos.data[v * 3], y = pos.data[v * 3 + 1], z = pos.data[v * 3 + 2];
            var wx = m[0] * x + m[4] * y + m[8] * z + m[12]; var wy = m[1] * x + m[5] * y + m[9] * z + m[13]; var wz = m[2] * x + m[6] * y + m[10] * z + m[14];
            var o = (at + v) * 3;
            P[o] = wx; P[o + 1] = wy; P[o + 2] = wz;
            for (var c = 0; c < 3; c++) C[o + c] = col ? Math.max(0, Math.min(255, Math.round(col.data[v * col.n + c] * scale))) : 204;
            I[o] = r; I[o + 1] = gr; I[o + 2] = bl;
            X[at + v] = at + v;
            if (wx < st.min[0]) st.min[0] = wx; if (wy < st.min[1]) st.min[1] = wy; if (wz < st.min[2]) st.min[2] = wz;
            if (wx > st.max[0]) st.max[0] = wx; if (wy > st.max[1]) st.max[1] = wy; if (wz > st.max[2]) st.max[2] = wz;
          }
          if (soft && it.prim.attributes._SPLAT_SCALE !== undefined) splatsOf(it, m, st, at, shape, paint);
          ranges.push(id, batchNo, at, pos.count);
          at += pos.count;
        }
        var made = { color: [1, 1, 1, 1], points: true, positions: P, normals: new Float32Array(0), colors: C, ids: I, index: X };
        if (light) made.intensity = light;
        if (soft) made.splats = { shape: shape, color: paint };
        return made;
      }
      /** The splats' covariances and colours; the box is the one most of them lie in, as the file's strays may be far away. */
      function splatsOf(it, m, st, at, shape, paint) {
        var a = it.prim.attributes; var S = accessor(gltf, bin, a._SPLAT_SCALE).data; var T = accessor(gltf, bin, a._SPLAT_TURN).data; var K = accessor(gltf, bin, a._SPLAT_COLOR); var F = new Float32Array(shape.buffer);
        var pair = function (p, q) { return ((Math.round(p * 32767) & 65535) | ((Math.round(q * 32767) & 65535) << 16)) >>> 0; };
        for (var v = 0; v < K.count; v++) {
          var x = T[v * 4] / 32767, y = T[v * 4 + 1] / 32767, z = T[v * 4 + 2] / 32767, w = T[v * 4 + 3] / 32767; var o = (at + v) * 4;
          var turn = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)];
          var xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
          for (var c = 0; c < 3; c++) {
            var s = S[v * 3 + c]; var p = turn[c * 3], q = turn[c * 3 + 1], r = turn[c * 3 + 2];
            var X = s * (m[0] * p + m[4] * q + m[8] * r), Y = s * (m[1] * p + m[5] * q + m[9] * r), Z = s * (m[2] * p + m[6] * q + m[10] * r);
            xx += X * X; xy += X * Y; xz += X * Z; yy += Y * Y; yz += Y * Z; zz += Z * Z;
          }
          var most = Math.max(xx, yy, zz, 1e-30);
          shape[o] = pair(xx / most, xy / most); shape[o + 1] = pair(xz / most, yy / most); shape[o + 2] = pair(yz / most, zz / most); F[o + 3] = most;
          for (var k = 0; k < 4; k++) paint[o + k] = K.data[v * 4 + k];
        }
        var b = st.most;
        if (b && b.length === 2 && list3(b[0]) && list3(b[1]) && m.every(function (e, i) { return e === IDENTITY[i]; })) { st.min = b[0].slice(); st.max = b[1].slice(); }
      }
      function list3(l) { return Array.isArray(l) && l.length === 3 && l.every(function (e) { return typeof e === 'number' && isFinite(e); }); }
      var scene = gltf.scenes ? gltf.scenes[gltf.scene || 0] : null;
      var roots = scene && scene.nodes ? scene.nodes : (gltf.nodes || []).map(function (_n, i) { return i; });
      for (var r0 = 0; r0 < roots.length; r0++) walk(roots[r0], IDENTITY, null);
      var transfer = []; var out = [];
      for (var k = 0; k < batches.length; k++) {
        var bb = batches[k];
        var one = { color: bb.color, positions: new (bb.origin ? Float64Array : Float32Array)(bb.positions), normals: new Float32Array(bb.normals), ids: new Uint8Array(bb.ids), elems: new Float32Array(bb.elems), index: new Uint32Array(bb.index) };
        transfer.push(one.positions.buffer, one.normals.buffer, one.ids.buffer, one.elems.buffer, one.index.buffer);
        if (bb.origin) one.origin = bb.origin;
        if (bb.tex) { one.uv = new Float32Array(bb.uv); one.texture = bb.tex.of; transfer.push(one.uv.buffer); }
        out.push(one);
      }
      if (pointPrims.length) {
        var pts = points(pointPrims, out.length);
        transfer.push(pts.positions.buffer, pts.normals.buffer, pts.colors.buffer, pts.ids.buffer, pts.index.buffer);
        if (pts.intensity) transfer.push(pts.intensity.buffer);
        if (pts.splats) transfer.push(pts.splats.shape.buffer, pts.splats.color.buffer);
        out.push(pts);
      }
      var statRows = [];
      Object.keys(stats).forEach(function (key) { var st = stats[key]; statRows.push([Number(key), st.area, st.volume, st.min, st.max, measures(st), st.n]); });
      var rangeArray = new Uint32Array(ranges);
      transfer.push(rangeArray.buffer);
      return { result: { batches: out, ranges: rangeArray, stats: statRows, elements: nodes.length, coordination: back && back.some(Boolean) ? IDENTITY.slice(0, 12).concat(-back[0], -back[1], -back[2], 1) : null, nodes: nodes, storeys: storeys }, transfer: transfer };
    }
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      if (msg.type !== 'meshes') return;
      try {
        var done = meshes(msg.bytes, function (n) { self.postMessage({ id: msg.id, progress: n }); }, !!msg.sequential);
        self.postMessage({ id: msg.id, ok: true, result: done.result }, done.transfer);
      } catch (err) { self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) }); }
    };
    self.postMessage({ ready: true });
  }

  D.define('engines/gltf', ['platform/turns'], (turns) => {
    let worker = null; let ready = null; let seq = 0;
    /** @type {Map<number, {resolve: Function, reject: Function, onProgress?: Function}>} */
    const pending = new Map();
    function ensureWorker() {
      if (worker) return ready;
      worker = D.workers.create({ namespace: 'gltf', source: D.workers.functionSource(dataspatiumGltfWorker), name: 'gltf' });
      ready = new Promise((resolve) => {
        worker.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.ready) { resolve(true); return; }
          const p = pending.get(msg.id);
          if (!p) return;
          if (msg.progress !== undefined) { if (p.onProgress) p.onProgress(msg.progress); return; }
          pending.delete(msg.id);
          if (msg.ok) p.resolve(msg.result); else p.reject(new Error(msg.error));
        };
        worker.onerror = (ev) => { for (const p of pending.values()) p.reject(new Error(String((ev && ev.message) || 'glTF worker'))); pending.clear(); terminate(); };
      });
      return ready;
    }
    /** Stop the worker; the next call starts a new one. */
    function terminate() { if (worker) { worker.terminate(); worker = null; ready = null; } }
    /**
     * The meshes of a binary glTF, in the form engines/ifc gives: batches by colour (and by texture) with each vertex's element id, the index
     * ranges per element, the stats per element (area, volume, box), the nodes (id, the glTF node's index, guid, cls, storey, name) and the
     * storeys (guid, name, elevation); a name is null where the file does not say it, as the server's older geometry does not.
     * `sequential` numbers the elements 1, 2, 3 in the order they are met instead of by `extras.step` (a file from elsewhere,
     * whose extras may say anything) and keeps the file's own coordinates.
     * @param {Uint8Array|ArrayBuffer} bytes @param {{onProgress?: (elements: number) => void, sequential?: boolean}} [options]
     * @returns {Promise<{batches: any[], ranges: Uint32Array, stats: any[], elements: number, coordination: number[]|null, nodes: Array<{id: number, node: number, guid: string, cls: string, storey: string, name: string|null}>, storeys: Array<{guid: string, name: string|null, elevation: number|null}>}>}
     */
    async function meshes(bytes, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      await ensureWorker();
      return new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject, onProgress: options.onProgress });
        worker.postMessage({ type: 'meshes', id, bytes: copy, sequential: !!options.sequential }, [copy]);
      });
    }
    return { meshes, terminate };
  });
})();
