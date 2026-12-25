// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's shapes as STL, USDZ and 3MF, and the unit and axis of an OBJ file (P-431). The triangles are those the app draws
 * (viz/model-draw meshesOf: metres, Y up), turned and scaled as chosen. USDZ is Pixar's open USD in text (USDA) with a prim per element
 * under its storey, building and site, its colours as UsdPreviewSurface materials, in a ZIP stored without packing and with every
 * file's data on a multiple of 64 bytes, as the USDZ specification asks. The work is done in slices, so that the page goes on.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/model-shapes', ['data/datasets'], (datasets) => {
    const METRES = { m: 1, cm: 0.01, mm: 0.001 };
    const SLICE = 24;  // ms of work before the page gets a turn
    /** @returns {() => Promise<void>|undefined} gives the page a turn when the slice is used up */
    function pacer() {
      let from = performance.now();
      return () => (performance.now() - from < SLICE ? undefined : new Promise((resolve) => setTimeout(() => { from = performance.now(); resolve(undefined); }, 0)));
    }
    /** How a point in metres with Y up is written. @param {{unit?: string, up?: string}} options */
    function frameOf(options) {
      const unit = METRES[options.unit || 'm'] ? options.unit || 'm' : 'm';
      const up = options.up === 'z' ? 'z' : 'y';
      return { unit, up, scale: 1 / METRES[unit], turn: up === 'z' ? (x, y, z) => [x, -z, y] : (x, y, z) => [x, y, z] };
    }
    const batchesOf = (meshes) => meshes.batches.map((b) => (b.points || !b.index.length ? null : b));
    /** What was taken from the coordinates of a model far from the origin, in the model's own axes; null for one near it. */
    function movedBy(meshes) {
      const c = meshes.coordination;
      return c && (c[12] || c[13] || c[14]) ? [-c[12], c[14], -c[13]] : null;
    }
    /** The words for it, empty for a model near the origin. @param {number[]|null} by metres along the model's own axes */
    const movedNote = (by) => (by ? D.t('export.mesh.moved', { x: by[0].toFixed(3), y: by[1].toFixed(3), z: by[2].toFixed(3) }) : '');

    // ---- STL ------------------------------------------------------------------------------------------------------------
    /** Binary STL: every triangle with its normal. @param {string} id @param {any} [options] unit and up @returns {Promise<{blob: Blob, note: string}>} */
    async function toStl(id, options = {}) {
      const meshes = await D.require('viz/model-draw').meshesOf(id);
      const batches = batchesOf(meshes).filter(Boolean); const f = frameOf(options); const pause = pacer();
      const count = batches.reduce((n, b) => n + Math.floor(b.index.length / 3), 0);
      if (!count) throw new Error(D.t('export.mesh.empty'));
      const head = new Uint8Array(84);
      head.set(new TextEncoder().encode(`Dataspatium binary STL, unit ${f.unit}, ${f.up.toUpperCase()} up`));
      new DataView(head.buffer).setUint32(80, count, true);
      const parts = [head]; const PER = 2000;
      for (const b of batches) {
        const p = b.positions; const total = Math.floor(b.index.length / 3);
        for (let from = 0; from < total; from += PER) {
          const n = Math.min(PER, total - from); const bytes = new Uint8Array(n * 50); const view = new DataView(bytes.buffer);
          for (let i = 0; i < n; i++) {
            const c = [0, 1, 2].map((k) => { const v = b.index[(from + i) * 3 + k] * 3; return f.turn(p[v] * f.scale, p[v + 1] * f.scale, p[v + 2] * f.scale); });
            const [u, w] = [1, 2].map((k) => c[k].map((x, a) => x - c[0][a]));
            const normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
            const length = Math.hypot(...normal) || 1;
            normal.map((x) => x / length).concat(c[0], c[1], c[2]).forEach((x, k) => view.setFloat32(i * 50 + k * 4, x, true));
          }
          parts.push(bytes);
          await pause();
        }
      }
      return { blob: new Blob(parts, { type: 'model/stl' }), note: movedNote(movedBy(meshes)) };
    }

    // ---- OBJ ------------------------------------------------------------------------------------------------------------
    /** An OBJ text in metres with Y up in the unit and axis asked for, said in a comment. @param {string} text @param {any} [options] @returns {Promise<string>} */
    async function placeObj(text, options = {}) {
      const f = frameOf(options); const pause = pacer(); const out = [];
      if (f.unit === 'm' && f.up === 'y') return text;
      const say = (list, digits) => list.map((x) => String(Number(x.toFixed(digits)))).join(' ');
      const one = (_line, kind, x, y, z) => (kind === 'v' ? 'v ' + say(f.turn(x * f.scale, y * f.scale, z * f.scale), 6) : 'vn ' + say(f.turn(Number(x), Number(y), Number(z)), 6));
      for (let at = 0; at < text.length;) {
        let to = text.indexOf('\n', at + 400000); to = to < 0 ? text.length : to + 1;
        out.push(text.slice(at, to).replace(/^(vn?)[ \t]+([^\s]+)[ \t]+([^\s]+)[ \t]+([^\s]+)/gm, one));
        at = to; await pause();
      }
      // The first line may say what was taken from the coordinates; it stays first.
      const first = /^#[^\n]*\n/.exec(out[0] || ''); const mark = `# Unit: ${f.unit}, ${f.up.toUpperCase()} up\n`;
      out[0] = first ? first[0] + mark + out[0].slice(first[0].length) : mark + (out[0] || '');
      return out.join('');
    }

    // ---- USDZ -----------------------------------------------------------------------------------------------------------
    const text = (s) => '"' + String(s === null || s === undefined ? '' : s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n|\r/g, '\\n').replace(/[\u0000-\u001f]/g, ' ') + '"';
    /** A prim's name: letters, digits and underscores, its own among its siblings. */
    function primName(wanted, used) {
      const plain = String(wanted || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
      const base = /^[A-Za-z]/.test(plain) ? plain : 'N_' + plain;
      const n = used.get(base) || 0; used.set(base, n + 1);
      if (!n) return base;
      const next = `${base}_${n + 1}`;
      return used.has(next) ? primName(next, used) : (used.set(next, 1), next);
    }
    /** Each row's id, name, class, GlobalId and storey. @param {string} id @returns {Promise<any[][]>} */
    async function namesOf(id) {
      const engine = (await datasets.ensureOpen(id)).engine;
      const has = new Set((await datasets.columns(id)).map((c) => c.name)); const pick = (c) => (has.has(c) ? c : `null as ${c}`);
      const res = await engine.exec(`select ${['id', 'namn', 'typ', 'guid', 'vaning'].map(pick).join(', ')} from data`);
      return res[0] ? res[0].values : [];
    }
    /**
     * The tree the shapes hang in: the file's own spatial structure (data/ifc-step structures), or the storeys of the table for a
     * model without an IFC file. @returns {Promise<{roots: any[], byId: Map<any, any>}>} nodes {id, name, cls, guid, kids}
     */
    async function treeOf(id, shaped) {
      const byId = new Map(); const node = (key, name, cls, guid) => { if (!byId.has(key)) byId.set(key, { id: key, name, cls, guid, kids: [], up: null }); return byId.get(key); };
      const storey = new Map();
      for (const r of await namesOf(id)) if (shaped.has(Number(r[0]))) { node(Number(r[0]), r[1], r[2], r[3]); storey.set(Number(r[0]), r[4]); }
      for (const k of shaped) node(k, '', '', '');
      const file = await (await D.ensure(['model'], () => D.require('data/model'))).original(id);
      const found = file ? await D.require('data/ifc-step').structures(file.bytes).catch((err) => { D.log('usd', err); return null; }) : null;
      const hang = (up, kid) => { for (let x = up; x; x = x.up) if (x === kid) return; if (kid.up || up === kid) return; kid.up = up; up.kids.push(kid); };
      if (found) {
        const nodes = found.nodes; const parent = new Map();
        for (const [p, c, note] of (found.structures.spatial || []).concat(found.structures.assemblies || [])) if (note !== 'referenced' && !parent.has(c)) parent.set(c, p);
        // An opening's filling (a door, a window) has its own place in the structure; what has none stays at the top.
        for (const k of shaped) {
          for (let c = k, steps = 0; parent.has(c) && steps < 60; steps++) {
            const p = parent.get(c); const n = nodes[p] || {};
            hang(node(p, n.n, n.c, n.g), byId.get(c)); c = p;
          }
        }
      } else for (const k of shaped) if (storey.get(k)) hang(node('storey:' + storey.get(k), storey.get(k), 'IfcBuildingStorey', ''), byId.get(k));
      return { roots: Array.from(byId.values()).filter((n) => !n.up), byId };
    }
    const CRC = new Uint32Array(256).map((_x, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    /** One file stored in a ZIP, its data on a multiple of 64 bytes. @param {string} name @param {Uint8Array[]} chunks @param {() => any} pause */
    async function storedZip(name, chunks, pause) {
      let crc = 0xffffffff; let size = 0;
      for (const c of chunks) {
        size += c.length;
        for (let from = 0; from < c.length; from += 262144) { const to = Math.min(c.length, from + 262144); for (let i = from; i < to; i++) crc = CRC[(crc ^ c[i]) & 255] ^ (crc >>> 8); await pause(); }
      }
      crc = (crc ^ 0xffffffff) >>> 0;
      if (size > 0xfffffff0) throw new Error(D.t('export.mesh.toolarge'));
      const label = new TextEncoder().encode(name); let pad = (64 - ((30 + label.length) % 64)) % 64; if (pad && pad < 4) pad += 64;
      const now = new Date(); const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1); const day = (Math.max(0, now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
      const common = (v, at) => { v.setUint16(at, 20, true); v.setUint16(at + 6, time, true); v.setUint16(at + 8, day, true); v.setUint32(at + 10, crc, true); v.setUint32(at + 14, size, true); v.setUint32(at + 18, size, true); v.setUint16(at + 22, label.length, true); };
      const local = new Uint8Array(30 + label.length + pad); const l = new DataView(local.buffer);
      l.setUint32(0, 0x04034b50, true); common(l, 4); l.setUint16(28, pad, true); local.set(label, 30);
      if (pad) { l.setUint16(30 + label.length, 0x1986, true); l.setUint16(32 + label.length, pad - 4, true); }
      const central = new Uint8Array(46 + label.length); const c = new DataView(central.buffer);
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); common(c, 6); central.set(label, 46);
      const end = new Uint8Array(22); const e = new DataView(end.buffer);
      e.setUint32(0, 0x06054b50, true); e.setUint16(8, 1, true); e.setUint16(10, 1, true); e.setUint32(12, central.length, true); e.setUint32(16, local.length + size, true);
      return new Blob([local, ...chunks, central, end].map((x) => /** @type {any} */ (x)), { type: 'model/vnd.usdz+zip' });
    }
    /**
     * The model as USDA text. @param {string} id @param {any} options unit and up
     * @returns {Promise<{chunks: Uint8Array[], elements: number, moved: number[]|null}>}
     */
    async function usda(id, options, pause) {
      const meta = await datasets.get(id);
      const meshes = await D.require('viz/model-draw').meshesOf(id); const batches = batchesOf(meshes); const f = frameOf(options); const moved = movedBy(meshes);
      const shaped = new Set();
      for (const [key, list] of meshes.byElement) for (let i = 0; i < list.length; i += 3) if (batches[list[i]] && list[i + 2]) shaped.add(Number(key));
      if (!shaped.size) throw new Error(D.t('export.mesh.empty'));
      const tree = await treeOf(id, shaped);
      const encoder = new TextEncoder(); const chunks = []; let lines = []; let length = 0;
      const flush = () => { if (lines.length) chunks.push(encoder.encode(lines.join('\n') + '\n')); lines = []; length = 0; };
      const put = (s) => { lines.push(s); length += s.length; if (length > 1000000) flush(); };
      const digits = f.unit === 'mm' ? 2 : f.unit === 'cm' ? 3 : 5;
      const say = (list, n) => '(' + list.map((x) => { const v = Number(x.toFixed(n)); return v === 0 ? '0' : String(v); }).join(', ') + ')';
      put(`#usda 1.0\n(\n    defaultPrim = "Model"\n    doc = "Dataspatium"\n    metersPerUnit = ${METRES[f.unit]}\n    upAxis = "${f.up.toUpperCase()}"\n)\n`);
      put(`def Xform "Model" (\n    displayName = ${text(meta ? meta.name : '')}\n)\n{`);
      if (moved) put(`    custom double3 userProperties:offsetMetres = ${say(moved, 4)}`);
      const colours = new Map();
      const colourOf = (b) => { const c = b.color || [0.8, 0.8, 0.8, 1]; const rgba = [c[0], c[1], c[2], c.length > 3 ? c[3] : 1].map((x) => Number(Number(x).toFixed(4))); const key = rgba.join(','); if (!colours.has(key)) colours.set(key, { name: 'Colour_' + (colours.size + 1), rgba }); return colours.get(key); };
      // The vertices an element uses of a batch, numbered anew: the batch's vertex -> the mesh's, by a mark per mesh.
      const scratch = batches.map((b) => (b ? { at: new Int32Array(b.positions.length / 3), mark: new Int32Array(b.positions.length / 3) } : null)); let turn = 0;
      async function mesh(name, no, ranges, pad) {
        const b = batches[no]; const origin = b.origin; const s = scratch[no]; const mark = ++turn; const points = []; const normals = []; const index = []; const p = b.positions; const q = b.normals;
        const low = [Infinity, Infinity, Infinity]; const high = [-Infinity, -Infinity, -Infinity];
        for (const [from, count] of ranges) for (let i = from; i < from + count; i++) {
          const v = b.index[i];
          if (s.mark[v] !== mark) {
            s.mark[v] = mark; s.at[v] = points.length;
            const at = f.turn((p[v * 3] - (origin ? origin[0] : 0)) * f.scale, (p[v * 3 + 1] - (origin ? origin[1] : 0)) * f.scale, (p[v * 3 + 2] - (origin ? origin[2] : 0)) * f.scale);
            for (let k = 0; k < 3; k++) { if (at[k] < low[k]) low[k] = at[k]; if (at[k] > high[k]) high[k] = at[k]; }
            points.push(say(at, digits)); normals.push(say(f.turn(q[v * 3], q[v * 3 + 1], q[v * 3 + 2]), 4));
          }
          index.push(s.at[v]);
          if (i % 3000 === 0) await pause();
        }
        const c = colourOf(b); const line = (x) => put(pad + '    ' + x);
        put(`${pad}def Mesh "${name}" (\n${pad}    prepend apiSchemas = ["MaterialBindingAPI"]\n${pad})\n${pad}{`);
        line('uniform bool doubleSided = 1');
        line(`float3[] extent = [${say(low, digits)}, ${say(high, digits)}]`);
        line(`int[] faceVertexCounts = [${new Array(index.length / 3).fill(3).join(', ')}]`);
        line(`int[] faceVertexIndices = [${index.join(', ')}]`);
        line(`rel material:binding = </Model/Materials/${c.name}>`);
        line(`normal3f[] normals = [${normals.join(', ')}] (\n${pad}        interpolation = "vertex"\n${pad}    )`);
        line(`point3f[] points = [${points.join(', ')}]`);
        line(`color3f[] primvars:displayColor = [${say(c.rgba.slice(0, 3), 4)}]`);
        if (c.rgba[3] < 1) line(`float[] primvars:displayOpacity = [${c.rgba[3]}]`);
        // The corners are read in single precision: what stands far away is counted from its own origin (P-1892).
        if (origin) { line(`double3 xformOp:translate = ${say(f.turn(origin[0] * f.scale, origin[1] * f.scale, origin[2] * f.scale), digits)}`); line('uniform token[] xformOpOrder = ["xformOp:translate"]'); }
        line('uniform token subdivisionScheme = "none"');
        put(pad + '}');
      }
      async function write(node, used, depth) {
        const pad = '    '.repeat(depth); const own = new Map();
        const label = node.name || String(node.cls || '').replace(/^Ifc/, '') || String(node.id);
        put(`${pad}def Xform "${primName(label, used)}" (\n${pad}    displayName = ${text(label)}\n${pad})\n${pad}{`);
        if (node.cls) put(`${pad}    custom string userProperties:ifcClass = ${text(node.cls)}`);
        if (node.guid) put(`${pad}    custom string userProperties:ifcGlobalId = ${text(node.guid)}`);
        if (shaped.has(node.id)) {
          const by = new Map(); const list = meshes.byElement.get(node.id) || [];
          for (let i = 0; i < list.length; i += 3) if (batches[list[i]] && list[i + 2]) { if (!by.has(list[i])) by.set(list[i], []); by.get(list[i]).push([list[i + 1], list[i + 2]]); }
          for (const [no, ranges] of by) await mesh(primName('Shape', own), no, ranges, pad + '    ');
        }
        for (const kid of node.kids) await write(kid, own, depth + 1);
        put(pad + '}');
        await pause();
      }
      const top = new Map([['Materials', 1]]);
      for (const root of tree.roots) await write(root, top, 1);
      put('    def Scope "Materials"\n    {');
      for (const { name, rgba } of colours.values()) {
        put(`        def Material "${name}"\n        {\n            token outputs:surface.connect = </Model/Materials/${name}/Surface.outputs:surface>\n            def Shader "Surface"\n            {\n                uniform token info:id = "UsdPreviewSurface"\n                color3f inputs:diffuseColor = ${say(rgba.slice(0, 3), 4)}\n                float inputs:metallic = 0\n                float inputs:opacity = ${rgba[3]}\n                float inputs:roughness = 0.9\n                token outputs:surface\n            }\n        }`);
      }
      put('    }\n}'); flush();
      return { chunks, elements: shaped.size, moved };
    }
    /** @param {string} id @param {any} [options] unit and up @returns {Promise<{blob: Blob, note: string}>} */
    async function toUsdz(id, options = {}) {
      const pause = pacer(); const made = await usda(id, options, pause);
      return { blob: await storedZip('model.usda', made.chunks, pause), note: movedNote(made.moved) };
    }
    // ---- 3MF ------------------------------------------------------------------------------------------------------------
    const attr = (s) => String(s === null || s === undefined ? '' : s).replace(/[\u0000-\u001f\ufffe\uffff]/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    /** Steps per unit that a corner is written in: a hundredth of a millimetre. */
    const GRID = { m: 1e5, cm: 1e3, mm: 100 };
    const NAMED_UNITS = { m: 'meter', cm: 'centimeter', mm: 'millimeter' };
    /** A linear colour as #RRGGBB, with its opacity when it lets light through. */
    function hexOf(c) {
      const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0').toUpperCase();
      const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
      return '#' + [0, 1, 2].map((k) => byte(srgb(Math.max(0, Math.min(1, c[k]))))).join('') + (c.length > 3 && c[3] < 1 ? byte(c[3]) : '');
    }
    /**
     * 3MF: an object per element with its name, its GlobalId as part number and its colours. The corners that lie in the same place are
     * one, since a slicer finds a body by the edges its triangles share. @param {string} id @param {any} [options] the unit, millimetres unless said
     * @returns {Promise<{blob: Blob, note: string}>}
     */
    async function to3mf(id, options = {}) {
      const pause = pacer(); const meta = await datasets.get(id); const meshes = await D.require('viz/model-draw').meshesOf(id); const batches = batchesOf(meshes);
      const f = frameOf({ unit: options.unit || 'mm', up: 'z' }); const encoder = new TextEncoder(); const chunks = []; let lines = []; let length = 0;
      const flush = () => { if (lines.length) chunks.push(encoder.encode(lines.join('\n') + '\n')); lines = []; length = 0; };
      const put = (s) => { lines.push(s); length += s.length; if (length > 1000000) flush(); };
      const colours = new Map(); const colourOf = batches.map((b) => { if (!b) return 0; const c = hexOf(b.color || [0.8, 0.8, 0.8, 1]); if (!colours.has(c)) colours.set(c, colours.size); return colours.get(c); });
      put('<?xml version="1.0" encoding="UTF-8"?>');
      put(`<model unit="${NAMED_UNITS[f.unit]}" xml:lang="${D.require('ui/i18n').language()}" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">`);
      put(` <metadata name="Title">${attr(meta ? meta.name : '')}</metadata>\n <metadata name="Application">Dataspatium</metadata>\n <resources>\n  <basematerials id="1">`);
      for (const c of colours.keys()) put(`   <base name="${c}" displaycolor="${c}"/>`);
      put('  </basematerials>');
      const names = new Map((await namesOf(id)).map((r) => [Number(r[0]), r])); const items = []; let next = 2;
      for (const [key, list] of meshes.byElement) {
        const at = new Map(); const corners = []; const triangles = []; const used = new Set();
        for (let i = 0; i < list.length; i += 3) {
          const b = batches[list[i]]; if (!b) continue;
          const c = colourOf[list[i]];
          for (let k = list[i + 1]; k + 2 < list[i + 1] + list[i + 2]; k += 3) {
            const t = [0, 1, 2].map((j) => {
              const v = b.index[k + j] * 3; const p = f.turn(b.positions[v] * f.scale, b.positions[v + 1] * f.scale, b.positions[v + 2] * f.scale).map((x) => Math.round(x * GRID[f.unit]) / GRID[f.unit] || 0);
              const place = p.join(' '); let n = at.get(place); if (n === undefined) { n = at.size; at.set(place, n); corners.push(p); }
              return n;
            });
            if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) { triangles.push(t[0], t[1], t[2], c); used.add(c); }
            if (k % 3000 === 0) await pause();
          }
        }
        if (!triangles.length) continue;
        const r = names.get(Number(key)) || []; const first = triangles[3]; const no = next++; items.push(no);
        put(`  <object id="${no}" type="model" name="${attr(r[1] || String(r[2] || '').replace(/^Ifc/, '') || key)}"${r[3] ? ` partnumber="${attr(r[3])}"` : ''} pid="1" pindex="${first}">\n   <mesh>\n    <vertices>`);
        for (let i = 0; i < corners.length; i++) { const p = corners[i]; put(`     <vertex x="${p[0]}" y="${p[1]}" z="${p[2]}"/>`); if (i % 3000 === 0) await pause(); }
        put('    </vertices>\n    <triangles>');
        for (let i = 0; i < triangles.length; i += 4) { put(`     <triangle v1="${triangles[i]}" v2="${triangles[i + 1]}" v3="${triangles[i + 2]}"${triangles[i + 3] === first ? '' : ` pid="1" p1="${triangles[i + 3]}"`}/>`); if (i % 12000 === 0) await pause(); }
        put('    </triangles>\n   </mesh>\n  </object>');
      }
      if (!items.length) throw new Error(D.t('export.mesh.empty'));
      put(' </resources>\n <build>'); for (const no of items) put(`  <item objectid="${no}"/>`);
      put(' </build>\n</model>'); flush();
      const blob = await D.require('platform/storage/zip').createZip({
        '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
        '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>',
        '3D/3dmodel.model': new Uint8Array(await new Blob(chunks).arrayBuffer()),
      }, { level: 6 });
      return { blob: new Blob([blob], { type: 'model/3mf' }), note: movedNote(movedBy(meshes)) };
    }
    return { toStl, toUsdz, to3mf, placeObj, movedBy, movedNote };
  });
})();
