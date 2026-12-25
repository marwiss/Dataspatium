// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The meshes of the files that hold a scene (P-431), read for io/importers/mesh: USD (USDZ, USDA, USDC; io/importers/usd-worker),
 * COLLADA (`.dae`) and 3MF. Each gives elements with a name, a colour per surface and its place in the scene, in metres by the unit
 * the file says. Colours of COLLADA and 3MF are sRGB and are made linear, as glTF takes them. Nothing outside the file is fetched:
 * what it takes from other files, its pictures and the kinds of shapes that are not read are counted in `left` and told in the preview.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/mesh-scene', ['data/mesh-model', 'io/xml-scan', 'io/archive', 'io/importers/usd-worker'], (mesh, xml, archive, usdWorker) => {
    const SLICE_MS = 25;
    /** The most triangles and placed shapes of one file: a small file can name the same part over and over. */
    const LIMITS = { triangles: 20e6, shapes: 200000, depth: 64 };
    const RAD = Math.PI / 180;
    /** @returns {() => Promise<void>|undefined} gives the page a turn when the slice is used up */
    function pacer() { let from = performance.now(); return () => (performance.now() - from < SLICE_MS ? undefined : new Promise((resolve) => setTimeout(() => { from = performance.now(); resolve(undefined); }, 0))); }
    const linear = (v) => { const c = Math.max(0, Math.min(1, Number(v) || 0)); return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const fail = (key, detail, params) => { D.log('import', key, detail); return new Error(D.t(key, params)); };

    // ---- transforms: column-major 4x4, applied to column vectors ----
    const ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const times = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
    const mirrored = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0;

    /** A counter that refuses a file which grows past what a browser can show. */
    function counter() {
      let triangles = 0; let shapes = 0;
      return { shape() { if (++shapes > LIMITS.shapes) throw fail('mesh.err.toobig', shapes); }, add(n) { triangles += n; if (triangles > LIMITS.triangles) throw fail('mesh.err.toobig', triangles); } };
    }
    /**
     * Polygons as one piece of triangles, with only the corners they use.
     * @param {ArrayLike<number>} points @param {ArrayLike<number>|null} counts corners per polygon, null when all are triangles
     * @param {ArrayLike<number>} indices @param {number[]|null} color linear RGBA @param {number[]} place @param {number} scale metres per unit
     */
    async function piece(points, counts, indices, color, place, scale, count, pause) {
      const local = new Map(); const positions = []; const index = []; const m = place; const flip = mirrored(m); const most = points.length / 3;
      const corner = (g) => {
        let k = local.get(g);
        if (k === undefined) {
          const x = points[g * 3]; const y = points[g * 3 + 1]; const z = points[g * 3 + 2];
          k = positions.length / 3; local.set(g, k);
          for (let r = 0; r < 3; r++) positions.push((m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]) * scale);
        }
        return k;
      };
      const triangle = (a, b, c) => { if (a !== b && b !== c && a !== c) { if (flip) index.push(a, c, b); else index.push(a, b, c); } };
      const at = (k) => positions.slice(k * 3, k * 3 + 3);
      const normal = (a, b, c) => { const [p, q, r] = [at(a), at(b), at(c)]; const u = q.map((v, i) => v - p[i]); const w = r.map((v, i) => v - p[i]); return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; };
      const n = counts ? counts.length : Math.floor(indices.length / 3);
      for (let f = 0, from = 0; f < n; f++) {
        const c = counts ? counts[f] : 3; const ring = [];
        for (let i = 0; i < c && from + i < indices.length; i++) { const g = indices[from + i]; if (g >= 0 && g < most) ring.push(corner(g)); }
        from += c;
        if (ring.length !== c || c < 3) continue;
        count.add(c - 2);
        if (c === 3) triangle(ring[0], ring[1], ring[2]);
        else {
          // A quadrangle whose halves face the same way, and a polygon of very many corners, are fans; the rest are cut by their shape.
          const [a, b] = c === 4 ? [normal(ring[0], ring[1], ring[2]), normal(ring[0], ring[2], ring[3])] : [[0, 0, 0], [0, 0, 0]];
          if ((c === 4 && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0) || c > 400) for (let i = 1; i + 1 < c; i++) triangle(ring[0], ring[i], ring[i + 1]);
          else { const cut = mesh.triangulate([ring.map(at)]); for (let i = 0; i + 2 < cut.length; i += 3) triangle(ring[cut[i]], ring[cut[i + 1]], ring[cut[i + 2]]); }
        }
        if (f % 512 === 0) await pause();
      }
      return index.length ? Object.assign({ positions, index }, color ? { color } : {}) : null;
    }
    /** Elements as the parts io/importers/mesh keeps; those without a surface are left out. */
    function partsOf(list) {
      return list.filter((e) => e.pieces.length).map((e, i) => ({ id: i + 1, guid: e.guid || e.name || String(i + 1), name: e.name || '', cls: e.cls || 'Object', extras: e.extras || {}, materials: new Set(e.materials), pieces: e.pieces }));
    }

    // ---- USD ------------------------------------------------------------------------------------------------------------
    /** What the worker makes of the layers; it is ended when it has answered. @param {Array<{name: string, bytes: Uint8Array}>} files the root layer first */
    function askUsd(files) {
      D.workers.provider('three-usd', { initial: async () => ['three-usd/usda.js', 'three-usd/usdc.js'] });
      const w = D.workers.create({ namespace: 'three-usd', source: D.workers.functionSource(usdWorker), name: 'usd' });
      return new Promise((resolve, reject) => {
        w.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.ready) { w.postMessage({ files }); return; }
          const bad = /^malformed:(\d+):(.*)$/s.exec(String(msg.error || ''));
          if (msg.ok) resolve(msg.result); else if (bad) reject(fail('mesh.err.usda', msg.error, { line: bad[1], file: bad[2] })); else reject(fail(/toobig/.test(msg.error) ? 'mesh.err.toobig' : 'mesh.err.usd', msg.error));
        };
        w.onerror = (ev) => reject(fail('mesh.err.usd', ev && ev.message));
      }).finally(() => w.terminate());
    }
    /** A USD file: a package (USDZ) with its layers, or one layer. @param {File} file */
    async function readUsd(file) {
      const LAYER = /\.usd[ac]?$/i; const head = new Uint8Array(await file.slice(0, 4).arrayBuffer()); const files = []; let textures = 0; let skipped = 0;
      if (head[0] === 0x50 && head[1] === 0x4b) {
        const list = await archive.entries(file); const { take, left } = archive.choose(list, (p) => LAYER.test(p));
        for (const e of take) files.push({ name: e.path, bytes: new Uint8Array(await (await archive.entryFile(file, e)).arrayBuffer()) });
        textures = list.filter((e) => /\.(png|jpe?g|exr|avif)$/i.test(e.path)).length; skipped = left.filter((x) => LAYER.test(x.name)).length;
        if (!files.length) throw fail('mesh.err.usd', 'no layer');
      } else files.push({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
      const got = await askUsd(files); const pause = pacer(); const count = counter(); const elements = [];
      for (const e of got.elements) {
        const pieces = [];
        for (const p of e.pieces) { count.shape(); const made = await piece(p.points, p.counts, p.indices, p.color, ONE, got.metres, count, pause); if (made) pieces.push(made); }
        elements.push({ name: e.name, guid: e.guid, cls: e.cls, extras: e.extras, materials: e.materials, pieces });
      }
      return { format: 'usd', schema: 'USD', up: got.up, parts: partsOf(elements), type: files.length > 1 || head[0] === 0x50 ? 'model/vnd.usdz+zip' : 'model/vnd.usd', left: { textures, layers: got.left.layers + skipped, shapes: got.left.shapes } };
    }

    // ---- COLLADA --------------------------------------------------------------------------------------------------------
    const kid = (el, name) => (el ? el.kids.find((k) => k.local === name) || null : null);
    const kids = (el, name) => (el ? el.kids.filter((k) => k.local === name) : []);
    const few = (el) => (el ? el.text.trim().split(/\s+/).filter(Boolean).map(Number) : []);
    /** The numbers of a long text, a slice at a time. */
    async function numbers(text, pause) {
      const out = [];
      for (let at = 0; at < text.length;) {
        let to = Math.min(text.length, at + 200000); while (to < text.length && !/\s/.test(text[to])) to++;
        for (const x of text.slice(at, to).split(/\s+/)) if (x) out.push(Number(x));
        at = to; await pause();
      }
      return out;
    }
    /** @param {string} text @returns {Promise<any>} */
    async function readDae(text) {
      const root = await xml.tree(text);
      if (root.local.toLowerCase() !== 'collada') throw fail('mesh.err.dae', root.local);
      const pause = pacer(); const count = counter(); const ids = new Map(); const left = { textures: 0, layers: 0, shapes: 0 };
      for (const stack = [root]; stack.length;) { const el = /** @type {any} */ (stack.pop()); if (el.attrs.id) ids.set(el.attrs.id, el); if (el.local === 'image') left.textures++; for (const k of el.kids) stack.push(k); }
      /** What an address in the file names; one in another file is counted, never fetched. */
      const named = (url) => { const u = String(url || ''); if (u && u[0] !== '#') { left.layers++; return null; } return ids.get(u.slice(1)) || null; };
      const asset = kid(root, 'asset'); const unit = kid(asset, 'unit'); const metres = unit ? Number(unit.attrs.meter) : 1; const axis = (kid(asset, 'up_axis') || { text: 'Y_UP' }).text.trim().toUpperCase();

      const colours = new Map();
      /** A material's colour: the diffuse one, else the light it gives, with its transparency. */
      function colourOf(material) {
        if (!material) return null;
        if (colours.has(material)) return colours.get(material);
        const inst = kid(material, 'instance_effect'); const effect = inst ? named(inst.attrs.url) : null; const common = kid(effect, 'profile_COMMON'); const technique = kid(common, 'technique');
        const shade = technique ? technique.kids.find((k) => /^(phong|lambert|blinn|constant)$/.test(k.local)) : null;
        const value = (name) => few(kid(kid(shade, name), 'color')); const main = value('diffuse').length >= 3 ? value('diffuse') : value('emission');
        let alpha = main.length > 3 ? main[3] : 1; const see = kid(shade, 'transparent');
        if (see) {
          const c = value('transparent'); const f = few(kid(kid(shade, 'transparency'), 'float')); const by = f.length ? f[0] : 1;
          if (c.length >= 3) alpha = see.attrs.opaque === 'RGB_ZERO' ? 1 - (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) * by : (c.length > 3 ? c[3] : 1) * by;
        }
        // Programs differ in what 0 means here; a surface that cannot be seen at all is taken for a whole one.
        const out = { rgba: main.length >= 3 ? [linear(main[0]), linear(main[1]), linear(main[2]), alpha > 0.01 && alpha <= 1 ? alpha : 1] : null, name: material.attrs.name || material.attrs.id || '' };
        colours.set(material, out);
        return out;
      }

      const shapes = new Map();
      /** A geometry's points and its polygons by the name of their material. */
      async function shapeOf(geometry) {
        if (shapes.has(geometry)) return shapes.get(geometry);
        const out = { points: /** @type {number[]} */ ([]), groups: /** @type {Array<{material: string, counts: number[]|null, indices: number[]}>} */ ([]) }; shapes.set(geometry, out);
        const net = kid(geometry, 'mesh'); if (!net) { left.shapes++; return out; }
        const position = kids(kid(net, 'vertices'), 'input').find((k) => k.attrs.semantic === 'POSITION'); const source = position ? named(position.attrs.source) : null;
        const list = kid(source, 'float_array'); if (!list) return out;
        const raw = await numbers(list.text, pause); const accessor = kid(kid(source, 'technique_common'), 'accessor');
        const stride = Math.max(3, Number(accessor && accessor.attrs.stride) || 3); const offset = Number(accessor && accessor.attrs.offset) || 0;
        for (let i = offset; i + 2 < raw.length; i += stride) out.points.push(raw[i], raw[i + 1], raw[i + 2]);
        for (const el of net.kids) {
          if (!/^(triangles|polylist|polygons|trifans|tristrips)$/.test(el.local)) { if (/^(lines|linestrips)$/.test(el.local)) left.shapes++; continue; }
          const inputs = kids(el, 'input'); const vertex = inputs.find((k) => k.attrs.semantic === 'VERTEX'); if (!vertex) continue;
          const step = 1 + Math.max(...inputs.map((k) => Number(k.attrs.offset) || 0)); const first = Number(vertex.attrs.offset) || 0;
          const rings = []; for (const p of kids(el, 'p').concat(kids(el, 'ph').map((ph) => /** @type {any} */ (kid(ph, 'p'))).filter(Boolean))) { const all = await numbers(p.text, pause); const ring = []; for (let i = first; i < all.length; i += step) ring.push(all[i]); rings.push(ring); }
          const group = { material: el.attrs.material || '', counts: /** @type {number[]|null} */ (null), indices: /** @type {number[]} */ ([]) };
          if (el.local === 'polygons') { group.counts = rings.map((r) => r.length); for (const r of rings) for (const x of r) group.indices.push(x); }
          else if (el.local === 'trifans') { for (const r of rings) for (let i = 1; i + 1 < r.length; i++) group.indices.push(r[0], r[i], r[i + 1]); }
          else if (el.local === 'tristrips') { for (const r of rings) for (let i = 0; i + 2 < r.length; i++) { if (i % 2) group.indices.push(r[i + 1], r[i], r[i + 2]); else group.indices.push(r[i], r[i + 1], r[i + 2]); } }
          else { for (const r of rings) for (const x of r) group.indices.push(x); if (el.local === 'polylist') group.counts = await numbers((kid(el, 'vcount') || { text: '' }).text, pause); }
          out.groups.push(group);
        }
        return out;
      }

      function stepOf(el) {
        const v = few(el);
        if (el.local === 'matrix' && v.length === 16) return [0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15].map((i) => v[i]);
        if (el.local === 'translate' && v.length === 3) return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, v[0], v[1], v[2], 1];
        if (el.local === 'scale' && v.length === 3) return [v[0], 0, 0, 0, 0, v[1], 0, 0, 0, 0, v[2], 0, 0, 0, 0, 1];
        if (el.local === 'rotate' && v.length === 4) {
          const n = Math.hypot(v[0], v[1], v[2]) || 1; const [x, y, z] = v.slice(0, 3).map((a) => a / n); const c = Math.cos(v[3] * RAD); const s = Math.sin(v[3] * RAD); const d = 1 - c;
          return [x * x * d + c, x * y * d + z * s, x * z * d - y * s, 0, x * y * d - z * s, y * y * d + c, y * z * d + x * s, 0, x * z * d + y * s, y * z * d - x * s, z * z * d + c, 0, 0, 0, 0, 1];
        }
        return null;
      }
      const elements = [];
      async function visit(node, outer, name, open) {
        // A node that names itself further down is left where it comes back.
        if (open.includes(node) || open.length > LIMITS.depth) return;
        count.shape();
        let m = outer; for (const el of node.kids) { const s = stepOf(el); if (s) m = times(m, s); }
        const own = node.attrs.name || name || node.attrs.id || ''; const e = { name: own, cls: 'Node', materials: /** @type {string[]} */ ([]), pieces: /** @type {any[]} */ ([]) };
        elements.push(e);
        for (const inst of node.kids) {
          if (inst.local !== 'instance_geometry' && inst.local !== 'instance_controller') continue;
          let geometry = named(inst.attrs.url);
          if (geometry && geometry.local === 'controller') { const skin = geometry.kids.find((k) => k.local === 'skin' || k.local === 'morph'); geometry = skin ? named(skin.attrs.source) : null; }
          if (!geometry) continue;
          const bound = new Map(kids(kid(kid(inst, 'bind_material'), 'technique_common'), 'instance_material').map((k) => [k.attrs.symbol, k.attrs.target]));
          const shape = await shapeOf(geometry); if (!e.name) e.name = geometry.attrs.name || '';
          for (const g of shape.groups) {
            const c = colourOf(bound.has(g.material) ? named(bound.get(g.material)) : ids.get(g.material) || null);
            if (c && c.name && !e.materials.includes(c.name)) e.materials.push(c.name);
            const made = await piece(shape.points, g.counts, g.indices, c && c.rgba, m, metres > 0 ? metres : 1, count, pause);
            if (made) e.pieces.push(made);
          }
        }
        for (const k of node.kids) {
          if (k.local === 'node') await visit(k, m, '', open.concat(node));
          else if (k.local === 'instance_node') { const to = named(k.attrs.url); if (to) await visit(to, m, k.attrs.name || own, open.concat(node)); }
        }
        await pause();
      }
      const said = kid(kid(root, 'scene'), 'instance_visual_scene'); const scene = said ? named(said.attrs.url) : kid(kid(root, 'library_visual_scenes'), 'visual_scene');
      const top = axis === 'X_UP' ? [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] : ONE;
      for (const node of kids(scene, 'node')) await visit(node, top, '', []);
      return { format: 'dae', schema: 'COLLADA' + (/^1\.\d/.test(root.attrs.version || '') ? ' ' + root.attrs.version : ''), up: axis === 'Z_UP' ? 'z' : 'y', parts: partsOf(elements), type: 'model/vnd.collada+xml', left };
    }

    // ---- 3MF ------------------------------------------------------------------------------------------------------------
    const UNITS = { micron: 1e-6, millimeter: 0.001, centimeter: 0.01, inch: 0.0254, foot: 0.3048, meter: 1 };
    const local = (name) => name.slice(name.indexOf(':') + 1);
    const pathOf = (attrs) => { for (const k in attrs) if (k.endsWith(':path')) return attrs[k].replace(/^\//, ''); return ''; };
    const hex = (s) => { const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(s || '').trim()); if (!m) return null; const n = parseInt(m[1], 16); return [linear((n >> 16) / 255), linear(((n >> 8) & 255) / 255), linear((n & 255) / 255), m[2] ? Math.max(0.02, parseInt(m[2], 16) / 255) : 1]; };
    const placeOf = (s) => { const v = String(s || '').trim().split(/\s+/).map(Number); return v.length === 12 && v.every(Number.isFinite) ? [v[0], v[1], v[2], 0, v[3], v[4], v[5], 0, v[6], v[7], v[8], 0, v[9], v[10], v[11], 1] : ONE; };
    /** One model file of the package: its objects, colours and what is built. */
    async function modelOf(text) {
      const out = { unit: 'millimeter', objects: new Map(), colours: new Map(), items: /** @type {any[]} */ ([]), textures: 0, root: '' };
      let object = /** @type {any} */ (null); let group = /** @type {any[]|null} */ (null);
      await xml.scan(text, {
        open(name, a) {
          const n = local(name); if (!out.root) { out.root = n; if (a.unit) out.unit = a.unit; }
          if (n === 'vertex' && object) object.points.push(Number(a.x), Number(a.y), Number(a.z));
          else if (n === 'triangle' && object) {
            const key = a.p1 !== undefined ? `${a.pid !== undefined ? a.pid : object.pid}:${a.p1}` : object.pid !== undefined ? `${object.pid}:${object.pindex || 0}` : '';
            let list = object.groups.get(key); if (!list) object.groups.set(key, list = []);
            list.push(Number(a.v1), Number(a.v2), Number(a.v3));
          } else if (n === 'object') { object = { name: a.name || '', part: a.partnumber || '', type: a.type || 'model', pid: a.pid, pindex: a.pindex, points: [], groups: new Map(), parts: [] }; out.objects.set(a.id, object); }
          else if (n === 'component' && object) object.parts.push({ id: a.objectid, path: pathOf(a), place: placeOf(a.transform) });
          else if (n === 'item') out.items.push({ id: a.objectid, path: pathOf(a), place: placeOf(a.transform), part: a.partnumber || '' });
          else if (n === 'basematerials' || n === 'colorgroup') out.colours.set(a.id, group = []);
          else if (n === 'base' && group) group.push({ rgba: hex(a.displaycolor), name: /^#[0-9a-f]{6,8}$/i.test(a.name || '') ? '' : a.name || '' });
          else if (n === 'color' && group) group.push({ rgba: hex(a.color), name: '' });
          else if (n === 'texture2d') out.textures++;
        },
        close(name) { const n = local(name); if (n === 'object') object = null; else if (n === 'basematerials' || n === 'colorgroup') group = null; },
      });
      return out;
    }
    /** @param {File} file @returns {Promise<any>} */
    async function read3mf(file) {
      const list = await archive.entries(file).catch((err) => { throw fail('mesh.err.3mf', err); });
      const textOf = async (path) => { const e = list.find((x) => x.path.toLowerCase() === path.toLowerCase()); if (!e) return null; if (e.size > archive.limits.total) throw fail('mesh.err.toobig', e.size); return (await archive.entryFile(file, e)).text(); };
      const rels = await textOf('_rels/.rels'); let start = '3D/3dmodel.model';
      if (rels) await xml.scan(rels, { open(name, a) { if (local(name) === 'Relationship' && /\/3dmodel$/.test(a.Type || '')) start = String(a.Target || '').replace(/^\//, ''); } });
      const models = new Map(); const left = { textures: 0, layers: 0, shapes: 0 };
      const load = async (path) => { if (!models.has(path)) { const text = await textOf(path); const m = text ? await modelOf(text) : null; if (m) left.textures += m.textures; models.set(path, m && m.root === 'model' ? m : null); } return models.get(path); };
      const main = await load(start); if (!main) throw fail('mesh.err.3mf', start);
      const scale = UNITS[main.unit] || UNITS.millimeter; const pause = pacer(); const count = counter(); const elements = [];
      async function place(path, id, m, name, guid, depth) {
        count.shape(); if (depth > LIMITS.depth) return;
        const model = await load(path); const o = model ? model.objects.get(id) : null;
        if (!o) { left.layers++; return; }
        // What only holds the print up is no part of the thing.
        if (o.type === 'support' || o.type === 'solidsupport') return;
        const own = o.name || name; const e = { name: own, guid: o.part || guid || own, cls: 'Object', materials: /** @type {string[]} */ ([]), pieces: /** @type {any[]} */ ([]) };
        for (const [key, indices] of o.groups) {
          const [pid, p] = key.split(':'); const c = (model.colours.get(pid) || [])[Number(p)];
          if (c && c.name && !e.materials.includes(c.name)) e.materials.push(c.name);
          const made = await piece(o.points, null, indices, c ? c.rgba : null, m, scale, count, pause); if (made) e.pieces.push(made);
        }
        if (e.pieces.length) elements.push(e);
        for (const k of o.parts) await place(k.path || path, k.id, times(m, k.place), own, o.part || guid, depth + 1);
        await pause();
      }
      for (const item of main.items) await place(item.path || start, item.id, item.place, '', item.part, 0);
      return { format: '3mf', schema: '3MF', up: 'z', parts: partsOf(elements), type: 'model/3mf', left };
    }

    return { readUsd, readDae, read3mf, LIMITS };
  });
})();
