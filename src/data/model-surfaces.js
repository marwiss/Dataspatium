// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The page's side of data/ifc-surfaces: asks its worker for a file's pictures and face colours, finds the pictures' files among those
 * kept with the dataset, and lays them on an engine's meshes. No address in a file is ever fetched: a picture that is a file is drawn
 * from the dataset, where it came with the model's folder or ZIP or was pointed out by the person (`keep`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-surfaces', ['data/datasets', 'data/dataset-files', 'data/exif', 'platform/turns'], (datasets, files, exif, turns) => {
    /** The kind under which the dataset keeps the pictures of its surfaces (data/dataset-files). */
    const KIND = 'texture';
    const PICTURES = /\.(png|jpe?g|webp|gif|bmp)$/i;
    /** The largest picture taken in, in bytes. */
    const MOST = 64 * 1024 * 1024;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));

    /** A picture's type by its first bytes, whatever the file says; '' for what is not drawn (an SVG among them). */
    function sortOf(b) {
      const is = (...first) => first.every((v, i) => b[i] === v);
      return is(0x89, 0x50, 0x4e, 0x47) ? 'image/png' : is(0xff, 0xd8, 0xff) ? 'image/jpeg' : is(0x47, 0x49, 0x46, 0x38) ? 'image/gif' : is(0x42, 0x4d) ? 'image/bmp'
        : is(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 ? 'image/webp' : '';
    }

    /** A worker of its own for each question: the reader's shared one may be stopped by an import, and the drawing would wait for ever. */
    async function ask(bytes, more) {
      const source = await D.ensure(['step'], () => D.require('data/ifc-step-worker').source() + D.require('data/ifc-surfaces-worker').workerSource());
      const copy = (await turns.copy(bytes)).buffer;
      const worker = D.workers.create({ namespace: 'ifc-surfaces', source, name: 'ifc-surfaces' });
      try {
        return await new Promise((resolve, reject) => {
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'IFC surfaces')));
          worker.onmessage = (ev) => { const m = ev.data || {}; if (m.ready) return; if (m.error) reject(new Error(m.error)); else resolve(m.result); };
          worker.postMessage(Object.assign({ bytes: copy }, more), [copy]);
        });
      } finally { worker.terminate(); }
    }
    const OWN = /IFC(?:ANNOTATIONSURFACE|INDEXED(?:TRIANGLETEXTUREMAP|POLYGONALTEXTUREMAP|COLOURMAP)|TEXTURECOORDINATEGENERATOR)\b/;
    /**
     * Whether a file has pictures on its surfaces or faces with colours of their own: its text is looked through piece by piece, so
     * that the many files without them are not copied and read once more. @param {Uint8Array|ArrayBuffer} bytes @param {number} [piece]
     */
    async function mayHave(bytes, piece = 2 * 1024 * 1024) {
      const all = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); const decoder = new TextDecoder('latin1'); const styled = new Set(); let faces = false; let since = performance.now();
      /** The pieces reach into each other, for a line that lies across the edge. */
      const through = async (test) => {
        for (let at = 0; at < all.length; at += piece) {
          if (test(decoder.decode(all.subarray(at, at + piece + 256)))) return true;
          if (performance.now() - since > 20) { await breathe(); since = performance.now(); }
        }
        return false;
      };
      if (await through((s) => {
        if (OWN.test(s)) return true;
        for (const m of s.matchAll(/IFCSTYLEDITEM\s*\(\s*#(\d+)/g)) styled.add(m[1]);
        faces = faces || /IFCFACE(?:SURFACE)?\s*\(/.test(s); return false;
      })) return true;
      // A style is most often a whole body's; one of a face is that face's colour.
      return faces && styled.size > 0 && through((s) => {
        for (const m of s.matchAll(/IFCFACE(?:SURFACE)?\s*\(/g)) { const id = /#(\d+)\s*=\s*$/.exec(s.slice(Math.max(0, m.index - 32), m.index)); if (id && styled.has(id[1])) return true; }
        return false;
      });
    }
    /**
     * What a file has: {elements, looks, pictures, unread, whole}. With `apart` a body to which a map gives one colour, and no style another,
     * is told in `whole` ([element, colour]) and not face by face, but for the elements in the list. @param {Uint8Array|ArrayBuffer} bytes @param {number[]} [apart] @returns {Promise<any>}
     */
    const read = (bytes, apart) => ask(bytes, apart ? { apart } : {});
    /** The elements with a body in one colour that the engine has not drawn in it: IFClite follows such a map, web-ifc does not. @param {any} m @param {Array<[number, number[]]>} whole */
    function undrawn(m, whole) {
      const asked = new Map(); for (const [id, color] of whole) { const l = asked.get(id); if (l) l.push(color); else asked.set(id, [color]); }
      const r = m.ranges; const has = new Map(); for (let i = 0; i < r.length; i += 4) if (asked.has(r[i])) { const l = has.get(r[i]) || new Set(); l.add(r[i + 1]); has.set(r[i], l); }
      return Array.from(asked).filter(([id, colors]) => has.has(id) && !colors.every((c) => Array.from(has.get(id)).some((bi) => m.batches[bi].color.every((/** @type {number} */ v, /** @type {number} */ k) => Math.abs(v - c[k]) < 0.003)))).map(([id]) => id);
    }
    /** The addresses of the pictures an IFC file says lie beside it. @param {Uint8Array} bytes @returns {Promise<string[]>} */
    const names = async (bytes) => Array.from(new Set((await ask(bytes, { names: true })).map((x) => x.url)));
    /**
     * Every face of an element's Body, by its number in the core's set_face_style (`look`), in the world in metres.
     * @param {Uint8Array} bytes @param {number} id @param {number} [holder] its type, when the faces are the type's
     * @returns {Promise<{id: number, count: number, points: Float64Array, loops: Uint32Array, faces: Uint32Array, look: Uint32Array}>}
     */
    const facesOf = (bytes, id, holder) => ask(bytes, { one: { id, holder: holder || id } });

    /** An address' file name, in lower case: what a picture is known by, whatever folder or server it names. @param {string} url */
    function nameOf(url) {
      let s = String(url || '').replace(/[?#].*$/, '');
      try { s = decodeURIComponent(s); } catch (_e) { /* a name with a per cent sign of its own */ }
      return (s.split(/[\\/]/).pop() || '').trim().toLowerCase();
    }
    const isPicture = (name) => PICTURES.test(String(name || ''));
    /** The files of a choice, a folder or a ZIP that an IFC file names. @param {Uint8Array} bytes @param {Array<{name: string}>} list */
    async function named(bytes, list) {
      const pictures = (list || []).filter((x) => isPicture(x.name));
      if (!pictures.length) return [];
      const wanted = new Set((await names(bytes)).map(nameOf)); const out = new Map();
      for (const p of pictures) { const n = nameOf(p.name); if (wanted.has(n) && !out.has(n)) out.set(n, p); }
      return Array.from(out.values());
    }
    /** Files as the dataset keeps them, without what a picture says of where, when and by whom it was taken: photos are used too. @param {Array<any>} list Files, or {name, bytes} @returns {Promise<any[]>} */
    async function kept(list) {
      const out = [];
      for (const x of list) {
        // A File has a method of the same name in newer browsers.
        const bytes = x.bytes instanceof Uint8Array ? x.bytes : new Uint8Array(await x.arrayBuffer());
        const type = sortOf(bytes); if (type && bytes.byteLength <= MOST) out.push({ name: nameOf(x.name), kind: KIND, type, bytes: exif.strip(bytes) });
      }
      return out;
    }
    /** Keeps pictures with a dataset, over those of the same name. @param {string} id @param {any[]} list Files, or {name, bytes} */
    async function keep(id, list) {
      const rows = await kept(list);
      if (!rows.length) return 0;
      const handle = await datasets.ensureOpen(id);
      await files.ensureTable(handle.engine);
      for (const r of rows) await handle.engine.run(`delete from ${files.TABLE} where name = ? and kind = ?`, [r.name, KIND]);
      await files.put(handle, rows);
      await datasets.save(id);
      return rows.length;
    }

    /**
     * Where a picture lies beside the file as its address says, or null when that is no place in a ZIP (a server, a drive, a folder
     * above). @param {string} url @returns {string|null}
     */
    function placeOf(url) {
      if (/^[a-z][a-z0-9+.-]*:|^[\\/]|[?#\\]/i.test(url)) return null;
      let s = url;
      try { s = decodeURIComponent(url); } catch (_e) { /* a name with a per cent sign of its own */ }
      const parts = s.split('/').filter((x) => x !== '.');
      return parts.length && parts.every((x) => x.trim() && x !== '..' && !/[\\:*?"<>|\u0000-\u001f]/.test(x)) ? parts.join('/') : null;
    }
    const known = new Map();
    /**
     * The pictures a dataset's IFC file names, by whether they are kept with it. The file is read once per version.
     * @param {any} ds the dataset's meta @returns {Promise<{kept: string[], missing: string[]}>}
     */
    function outside(ds) {
      const key = ds.id + ':' + ds.updatedAt + datasets.waits(ds.id);
      if (!known.has(key)) {
        if (known.size > 20) known.clear();
        known.set(key, (async () => {
          const file = await D.require('data/model').original(ds.id); const wanted = file ? Array.from(new Set((await names(file.bytes)).map((u) => nameOf(u) || u))) : [];
          const have = new Set(wanted.length ? (await files.list(ds.id, KIND)).map((f) => nameOf(f.name)) : []);
          return { kept: wanted.filter((n) => have.has(n)), missing: wanted.filter((n) => !have.has(n)) };
        })());
        known.get(key).catch(() => known.delete(key));
      }
      return known.get(key);
    }
    /**
     * An IFC file in a ZIP with the pictures it names, each where its address says. An address that is no place beside the file is
     * written anew in the copy, to the folder `textures`; the dataset's own file is not changed.
     * @param {string} name the IFC file's in the ZIP @param {Uint8Array} bytes @param {Map<string, {bytes: Uint8Array}>} beside the pictures, by `nameOf`
     * @returns {Promise<Blob>}
     */
    async function packed(name, bytes, beside) {
      const list = beside.size ? (await ask(bytes, { names: true })).filter((x) => beside.has(nameOf(x.url))) : [];
      const out = /** @type {Record<string, any>} */ ({}); const used = new Set([name.toLowerCase()]); const paths = new Map(); const moved = new Map();
      const put = (path, url) => { out[path] = /** @type {any} */ (beside.get(nameOf(url))).bytes; used.add(path.toLowerCase()); paths.set(url, path); };
      for (const { url } of list) { const path = placeOf(url); if (path && path.toLowerCase() !== name.toLowerCase()) put(path, url); }
      for (const { url } of list) {
        if (paths.has(url)) continue;
        const plain = nameOf(url).replace(/[^a-z0-9._-]+/g, '_'); let path = 'textures/' + plain;
        for (let n = 2; used.has(path); n++) path = `textures/${n}-${plain}`;
        put(path, url); moved.set(url, path);
      }
      const parts = []; let from = 0;
      for (const x of list.filter((y) => moved.has(y.url)).sort((a, b) => a.from - b.from)) { parts.push(bytes.subarray(from, x.from), moved.get(x.url)); from = x.to; }
      const ifc = moved.size ? new Uint8Array(await new Blob(/** @type {any} */ (parts.concat([bytes.subarray(from)]))).arrayBuffer()) : bytes;
      return D.require('platform/storage/zip').createZip({ [name]: ifc, ...out });
    }

    function invert(m) {
      if (!(m && m.length === 16)) return null;
      const [a, b, c, , d, e, f, , g, h, i] = m;
      const det = a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e);
      if (!det) return null;
      const r = [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det, (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det];
      return (x, y, z) => { x -= m[12]; y -= m[13]; z -= m[14]; return [r[0] * x + r[3] * y + r[6] * z, r[1] * x + r[4] * y + r[7] * z, r[2] * x + r[5] * y + r[8] * z]; };
    }

    /** The faces of an element in a grid, with the face a point on the surface lies in. */
    async function finder(el) {
      const P = el.points; const n = el.look.length; const plane = new Float64Array(n * 4); const box = new Float64Array(n * 6);
      let area = 0;
      for (let i = 0; i < n; i++) {
        if (i % 5000 === 4999) await breathe();
        // Newell's normal over the outer loop, right for a polygon that turns inwards too.
        const from = el.loops[el.faces[i]]; const to = el.loops[el.faces[i] + 1]; let x = 0; let y = 0; let z = 0;
        const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        for (let p = from, q = to - 1; p < to; q = p++) {
          const X = P[p * 3] - P[from * 3]; const Y = P[p * 3 + 1] - P[from * 3 + 1]; const Z = P[p * 3 + 2] - P[from * 3 + 2];
          const U = P[q * 3] - P[from * 3]; const V = P[q * 3 + 1] - P[from * 3 + 1]; const W = P[q * 3 + 2] - P[from * 3 + 2];
          x += V * Z - W * Y; y += W * X - U * Z; z += U * Y - V * X;
          for (let k = 0; k < 3; k++) { const v = P[p * 3 + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; }
        }
        const l = Math.hypot(x, y, z); area += l / 2;
        plane.set(l > 0 ? [x / l, y / l, z / l, (x * P[from * 3] + y * P[from * 3 + 1] + z * P[from * 3 + 2]) / l] : [0, 0, 0, Infinity], i * 4);
        box.set(b, i * 6);
      }
      // Not finer than what is added around each face: fine faces would lie in hundreds of cells each (P-2457).
      const cell = Math.max(0.02, Math.sqrt(area / Math.max(1, n)) * 1.5);
      const at = (v) => Math.floor(v / cell); const grid = new Map(); const large = [];
      // An engine most often gives a triangle of the file as it is: the one with its middle there is tried first, by the millimetre.
      const middles = new Map(); const mm = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => Math.floor(x * 1000) + ' ' + Math.floor(y * 1000) + ' ' + Math.floor(z * 1000);
      for (let i = 0; i < n; i++) {
        if (i % 5000 === 4999) await breathe();
        const s = el.loops[el.faces[i]] * 3;
        if (el.faces[i + 1] - el.faces[i] === 1 && el.loops[el.faces[i] + 1] * 3 === s + 9) { const key = mm((P[s] + P[s + 3] + P[s + 6]) / 3, (P[s + 1] + P[s + 4] + P[s + 7]) / 3, (P[s + 2] + P[s + 5] + P[s + 8]) / 3); const had = middles.get(key); if (had) had.push(i); else middles.set(key, [i]); }
        const lo = [0, 1, 2].map((k) => at(box[i * 6 + k] - 0.01)); const hi = [0, 1, 2].map((k) => at(box[i * 6 + 3 + k] + 0.01));
        if ((hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1) > 512) { large.push(i); continue; }
        for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const key = x + ' ' + y + ' ' + z; const had = grid.get(key); if (had) had.push(i); else grid.set(key, [i]); }
      }
      /** Whether a point in the face's plane is inside its loops, seen along the plane's steepest axis. */
      const inside = (i, p) => {
        const a = Math.abs(plane[i * 4]); const b = Math.abs(plane[i * 4 + 1]); const c = Math.abs(plane[i * 4 + 2]);
        const u = a >= b && a >= c ? 1 : 0; const v = c >= a && c >= b ? 1 : 2; let odd = false;
        for (let l = el.faces[i]; l < el.faces[i + 1]; l++) for (let s = el.loops[l], e = el.loops[l + 1], q = e - 1; s < e; q = s++) {
          const y1 = P[s * 3 + v]; const y2 = P[q * 3 + v];
          if ((y1 > p[v]) !== (y2 > p[v]) && p[u] < (P[q * 3 + u] - P[s * 3 + u]) * (p[v] - y1) / (y2 - y1) + P[s * 3 + u]) odd = !odd;
        }
        return odd;
      };
      return {
        plane,
        /** @param {number[]} p @param {number[]} normal the triangle's, for two faces back to back @param {number} tol metres @param {number} [least] how much the face must lie as the normal says */
        faceAt(p, normal, tol, least = 0.9) {
          let best = -1; let most = -Infinity;
          for (const i of middles.get(mm(p[0], p[1], p[2])) || []) {
            const o = i * 4; const facing = plane[o] * normal[0] + plane[o + 1] * normal[1] + plane[o + 2] * normal[2];
            if (facing > 0.999 && Math.abs(plane[o] * p[0] + plane[o + 1] * p[1] + plane[o + 2] * p[2] - plane[o + 3]) <= Math.min(tol, 1e-4) && inside(i, p)) return i;
          }
          for (const list of [grid.get(at(p[0]) + ' ' + at(p[1]) + ' ' + at(p[2])) || [], large]) for (const i of list) {
            const o = i * 4; if (!(Math.abs(plane[o] * p[0] + plane[o + 1] * p[1] + plane[o + 2] * p[2] - plane[o + 3]) <= tol)) continue;
            const facing = plane[o] * normal[0] + plane[o + 1] * normal[1] + plane[o + 2] * normal[2];
            if (Math.abs(facing) < least || facing <= most || !inside(i, p)) continue;
            best = i; most = facing;
          }
          return best;
        },
      };
    }
    /** The place in the picture of points on a textured triangle: from its three corners, further out as well. */
    function mapper(el, i) {
      const s = el.loops[el.faces[i]] * 3; const P = el.points; const U = el.uv.subarray(i * 6, i * 6 + 6);
      const a = [P[s + 3] - P[s], P[s + 4] - P[s + 1], P[s + 5] - P[s + 2]]; const b = [P[s + 6] - P[s], P[s + 7] - P[s + 1], P[s + 8] - P[s + 2]];
      const aa = a[0] * a[0] + a[1] * a[1] + a[2] * a[2]; const ab = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; const bb = b[0] * b[0] + b[1] * b[1] + b[2] * b[2]; const det = aa * bb - ab * ab || 1;
      return (p) => {
        const x = p[0] - P[s]; const y = p[1] - P[s + 1]; const z = p[2] - P[s + 2]; const pa = x * a[0] + y * a[1] + z * a[2]; const pb = x * b[0] + y * b[1] + z * b[2];
        const v = (pa * bb - pb * ab) / det; const w = (pb * aa - pa * ab) / det;
        return [U[0] + v * (U[2] - U[0]) + w * (U[4] - U[0]), U[1] + v * (U[3] - U[1]) + w * (U[5] - U[1])];
      };
    }

    /**
     * Lays the pictures and colours read from a file on an engine's meshes (before viz/model-draw's index of them), in place.
     * @param {any} m {batches, ranges, coordination} @param {any} got `read`'s answer
     * @param {Map<string, {type: string, bytes: Uint8Array}>} beside the pictures kept with the dataset, by `nameOf`
     * @returns {Promise<any>} m, with `surfaces` {pictures: [{name, ids, found}], coloured: number, unread}
     */
    async function lay(m, got, beside) {
      const told = { pictures: /** @type {any[]} */ ([]), coloured: 0, unread: got ? got.unread : 0 };
      if (!got || !got.elements.length) return got && got.unread ? Object.assign(m, { surfaces: told }) : m;
      const source = got.pictures.map((p) => (p.url ? beside.get(nameOf(p.url)) || null : p.type ? p : sortOf(p.bytes) ? { type: sortOf(p.bytes), bytes: p.bytes } : null));
      const shown = got.pictures.map((p, i) => ({ name: p.url ? nameOf(p.url) || p.url : '', ids: /** @type {Set<number>} */ (new Set()), found: !!source[i] }));
      const at = new Map(); const r = m.ranges;
      for (let i = 0; i < r.length; i += 4) { const had = at.get(r[i]); if (had) had.push(i); else at.set(r[i], [i]); }
      const back = invert(m.coordination) || ((x, y, z) => [x, y, z]);
      const made = new Map(); const taken = new Map(); let done = 0;
      const batchOf = (no, origin) => {
        const look = got.looks[no]; const key = (look.color ? look.color.map((v) => Math.round(v * 255)).join() : 'p' + no) + (origin ? '@' + origin.join() : '');
        let b = made.get(key);
        if (!b) { b = { look, origin, positions: [], normals: [], ids: [], elems: [], uv: [], ranges: [] }; made.set(key, b); }
        return b;
      };
      for (const el of got.elements) {
        const ranges = at.get(el.id);
        for (const no of new Set(el.look)) { const l = got.looks[no]; if (!l.color) shown[l.picture].ids.add(el.id); }
        if (!ranges) continue;
        // What the engine has drawn in the one colour of the element's faces needs no look at each of them (P-2457).
        const looks = Array.from(new Set(el.look), (no) => got.looks[no].color); const same = (/** @type {number[]} */ c) => looks.every((l) => l && l.every((v, k) => Math.abs(v - c[k]) < 0.003));
        const left = ranges.filter((/** @type {number} */ from) => { const b = m.batches[r[from + 1]]; return b && !b.points && !b.uv && !same(b.color); });
        if (!left.length) continue;
        const faces = await finder(el); const maps = new Map(); let coloured = false;
        for (const from of left) {
          const bi = r[from + 1]; const b = m.batches[bi];
          for (let t = r[from + 2]; t < r[from + 2] + r[from + 3]; t += 3) {
            if (++done % 4000 === 0) await breathe();
            const v = [b.index[t], b.index[t + 1], b.index[t + 2]];
            const p = v.map((x) => { const w = back(b.positions[x * 3], b.positions[x * 3 + 1], b.positions[x * 3 + 2]); return [w[0], -w[2], w[1]]; });
            const c = [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3);
            const e = [0, 1, 2].map((k) => p[1][k] - p[0][k]); const g = [0, 1, 2].map((k) => p[2][k] - p[0][k]);
            const cr = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]]; const l = Math.hypot(cr[0], cr[1], cr[2]); if (!l) continue;
            // The engines give single precision: far from the view's origin the corners are less exact.
            const tol = 0.002 + 4e-7 * Math.max(Math.abs(b.positions[v[0] * 3]), Math.abs(b.positions[v[0] * 3 + 1]), Math.abs(b.positions[v[0] * 3 + 2]));
            const i = faces.faceAt(c, [cr[0] / l, cr[1] / l, cr[2] / l], tol); if (i < 0) continue;
            const look = got.looks[el.look[i]];
            if (!look.color && !source[look.picture]) continue;
            const to = batchOf(el.look[i], b.origin || null);
            if (!look.color && !maps.has(i)) maps.set(i, mapper(el, i));
            const last = to.ranges.length - 4;
            if (last >= 0 && to.ranges[last] === el.id) to.ranges[last + 3] += 3; else to.ranges.push(el.id, 0, to.positions.length / 3, 3);
            for (let k = 0; k < 3; k++) {
              const x = v[k] * 3;
              to.positions.push(b.positions[x], b.positions[x + 1], b.positions[x + 2]); to.normals.push(b.normals[x], b.normals[x + 1], b.normals[x + 2]); to.ids.push(b.ids[x], b.ids[x + 1], b.ids[x + 2]);
              if (b.elems) to.elems.push(b.elems[v[k]]);
              if (!look.color) { const w = maps.get(i)(p[k]); to.uv.push(w[0], w[1]); }
            }
            if (!to.plain) to.plain = b.color;
            if (look.color) coloured = true;
            if (!taken.has(bi)) taken.set(bi, new Uint8Array(b.index.length / 3));
            taken.get(bi)[t / 3] = 1;
          }
        }
        if (coloured) told.coloured++;
      }
      // The batches that gave triangles away get their index and ranges anew without them. The meshes change only at the end: an error on the way leaves them whole.
      const batches = m.batches.slice(); const out = []; const byBatch = new Map();
      for (let i = 0; i < r.length; i += 4) { if (!taken.has(r[i + 1])) { out.push(r[i], r[i + 1], r[i + 2], r[i + 3]); continue; } const had = byBatch.get(r[i + 1]); if (had) had.push(i); else byBatch.set(r[i + 1], [i]); }
      for (const [bi, gone] of taken) {
        const b = m.batches[bi]; const index = new b.index.constructor(b.index.length); let n = 0;
        for (const i of byBatch.get(bi)) {
          const first = n;
          for (let t = r[i + 2]; t < r[i + 2] + r[i + 3]; t += 3) if (!gone[t / 3]) { index[n++] = b.index[t]; index[n++] = b.index[t + 1]; index[n++] = b.index[t + 2]; }
          if (n > first) out.push(r[i], bi, first, n - first);
        }
        batches[bi] = Object.assign({}, b, { index: index.slice(0, n) });
      }
      for (const b of made.values()) {
        const bi = batches.length; const count = b.positions.length / 3; const index = new Uint32Array(count);
        for (let i = 0; i < count; i++) index[i] = i;
        for (let i = 0; i < b.ranges.length; i += 4) out.push(b.ranges[i], bi, b.ranges[i + 2], b.ranges[i + 3]);
        const one = /** @type {any} */ ({ color: b.look.color || b.plain, positions: new (b.origin ? Float64Array : Float32Array)(b.positions), normals: new Float32Array(b.normals), ids: new Uint8Array(b.ids), elems: b.elems.length ? new Float32Array(b.elems) : null, index });
        if (b.origin) one.origin = b.origin;
        if (!b.look.color) {
          const picture = source[b.look.picture];
          // A PNG with an alpha channel is cut where it is clear; pixels that shine through are blended. IFC's picture stands instead of the colour.
          const clear = picture.type === 'image/png' && (picture.bytes[25] === 4 || picture.bytes[25] === 6);
          one.uv = new Float32Array(b.uv);
          one.texture = { picture, wrapS: b.look.wrapS, wrapT: b.look.wrapT, cutoff: clear ? 0.5 : 0, blend: picture.type === 'rgba' && picture.bytes.some((v, i) => i % 4 === 3 && v < 255), alone: true };
        }
        batches.push(one);
      }
      told.pictures = shown.filter((p, i) => p.ids.size && (p.found || got.pictures[i].url)).map((p) => Object.assign(p, { ids: Array.from(p.ids) })); told.unread += shown.filter((p, i) => !p.found && !got.pictures[i].url).length;
      // A batch that gave all its triangles away goes, so that nothing empty is drawn.
      const place = []; let left = 0; batches.forEach((b, i) => { place[i] = b.points || b.index.length ? left++ : -1; });
      for (let i = 1; i < out.length; i += 4) out[i] = place[out[i]];
      m.batches = batches.filter((_b, i) => place[i] >= 0);
      return Object.assign(m, { ranges: new Uint32Array(out), surfaces: told });
    }

    /** The pictures kept with a dataset, by name. @param {string|null} id @returns {Promise<Map<string, any>>} */
    async function besideOf(id) {
      const out = new Map();
      if (!id) return out;
      for (const f of await files.list(id, KIND)) { const got = await files.read(id, f.name, KIND); if (got) out.set(nameOf(f.name), { type: got.type, bytes: got.bytes }); }
      return out;
    }
    /**
     * An engine's meshes of a file with its pictures and face colours. A file whose pictures cannot be read is drawn without them.
     * @param {Uint8Array|ArrayBuffer} bytes @param {string|null} id the dataset @param {(bytes: any) => Promise<any>} mesh asks the engine
     */
    async function meshed(bytes, id, mesh) {
      const asked = mayHave(bytes).then((has) => (has ? read(bytes, []) : null)).catch((err) => { D.log('model-surfaces', err); return null; });
      const m = await mesh(bytes); let got = await asked;
      if (!got) return m;
      const left = undrawn(m, got.whole || []); if (left.length) got = await read(bytes, left).catch((err) => { D.log('model-surfaces', err); return got; });
      const beside = got.pictures.some((p) => p.url) ? await besideOf(id) : new Map();
      return lay(m, got, beside).catch((err) => { D.log('model-surfaces', err); return m; });
    }
    return { KIND, read, mayHave, names, nameOf, isPicture, named, kept, keep, facesOf, finder, besideOf, placeOf, outside, packed, lay, meshed };
  });
})();
