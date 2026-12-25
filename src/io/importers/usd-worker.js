// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The meshes of a USD file (io/importers/mesh-scene), put together in a worker. three.js' two parsers (three-usd) give each layer's
 * prims and attributes; here they become elements in the place their transforms give them, with colours of UsdPreviewSurface or
 * displayColor. References and payloads are followed inside the file (a USDZ holds its layers), the variant chosen is taken, and what
 * is hidden, inactive or only a guide is left out. A layer outside the file is counted, never fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/usd-worker', [], () => function dataspatiumUsdWorker() {
    'use strict';
    /** @type {any} three.js' two parsers, once the page has sent them */ let ThreeUsda; /** @type {any} */ let ThreeUsdc;
    const LIMITS = { depth: 64, prims: 500000, numbers: 60e6 };
    const PRIM = 6; const OVER = Symbol('over');
    const SHAPES = new Set(['Mesh', 'Cube', 'Sphere', 'Cylinder', 'Cone', 'Capsule']);
    const NOT_DRAWN = new Set(['Material', 'Shader', 'NodeGraph', 'GeomSubset', 'Camera', 'Skeleton', 'SkelAnimation', 'RenderSettings']);
    const RAD = Math.PI / 180;

    // ---- the layers ----
    /** The layers a value names: `@file@</prim>`, one or a list, in USDA. */
    const refsOf = (s) => Array.from(String(s).matchAll(/@+([^@]*)@+\s*(?:<([^>]*)>)?|<([^>]*)>/g), (m) => ({ asset: m[1] || '', prim: m[2] || m[3] || '' }));
    /**
     * The parser reads line by line, and passes over a prim or a parenthesis written on one line: each of them, and each statement
     * after a semicolon, on lines of their own. Strings, asset paths, prim paths, tuples and arrays stay as they are. A bracket without
     * its match, or two statements with nothing between them, is a fault in the file: `malformed` with its line.
     */
    function laidOut(text) {
      const wrong = (/** @type {number} */ i) => new Error('malformed:' + text.slice(0, i).split('\n').length);
      const MATCH = { ')': ['(', 'words'], ']': ['['], '}': ['{'] }; const from = /** @type {Array<[number, boolean]>} */ ([]); let set = false;
      const enter = (/** @type {string} */ kind, /** @type {number} */ i) => { open.push(kind); from.push([i, set]); set = false; };
      const leave = (/** @type {string} */ x, /** @type {number} */ i) => { if (!MATCH[x].includes(open[open.length - 1])) throw wrong(i); open.pop(); set = /** @type {any} */ (from.pop())[1]; };
      const token = /"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|@@@[\s\S]*?@@@|@[^@\n]*@|<[^<>\n]*>|\/\*[\s\S]*?\*\/|#[^\n]*|[()[\]{};,=\n]/g;
      const head = /^\uFEFF?\s*#usda[ \t]*[\d.]*/.exec(text); let at = head ? head[0].length : 0;
      const out = [text.slice(0, at)]; const open = []; let after = 'start'; token.lastIndex = at;
      for (let m = token.exec(text); m; m = token.exec(text)) {
        // Comments go, and a text over several lines becomes one line with the breaks written out.
        const long = /^("""|''')([\s\S]*)\1$/.exec(m[0]);
        const gap = text.slice(at, m.index); const x = long ? '"' + long[2].replace(/\\?"/g, '\\"').replace(/\r?\n/g, '\\n') + '"' : m[0][0] === '#' || m[0].startsWith('/*') ? ' ' : m[0]; const top = open[open.length - 1]; const free = top === undefined || top === '{' || top === 'words';
        out.push(gap); at = token.lastIndex;
        if (free && gap.trim()) after = /^\s*-?[\d.]+\s*:\s*$/.test(gap) ? 'value' : 'text';
        if (x === '[') {
          // An array of numbers has nothing in it to read: straight to its end.
          const end = /^\s*[(\d.+-]/.test(text.slice(at, at + 40)) ? text.indexOf(']', at) : -1;
          if (end < 0) { enter(x, m.index); out.push(x); } else { out.push(text.slice(m.index, end + 1)); at = token.lastIndex = end + 1; if (free) after = 'text'; }
        } else if (x === ']') { leave(x, m.index); out.push(x); after = 'text';
        } else if (x === '(') {
          const words = free && after !== 'value';
          // The parser opens the metadata of an attribute without a value only when its name has no colon: an empty value then.
          const bare = words && !set && gap.includes(':'); enter(words ? 'words' : x, m.index); out.push(words ? (bare ? '= (\n' : '(\n') : x); if (words) after = 'start';
        } else if (x === ')') { leave(x, m.index); out.push(top === 'words' ? '\n)\n' : x); after = 'text';
        } else if (!free) { if (x === '}') throw wrong(m.index); out.push(x);
        } else if (x === '{') { enter(x, m.index); out.push('{\n'); after = 'start';
        } else if (x === '}') { leave(x, m.index); set = false; out.push('\n}\n'); after = 'start';
        } else if (x === ';') { out.push('\n'); after = 'start'; set = false;
        } else if (x === ',') { out.push(',\n'); after = 'start'; set = false;
        } else if (x === '=') { if (set) throw wrong(m.index); set = true; out.push(x); after = 'value';
        } else if (x === '\n' || x === ' ') { out.push(x); if (x === '\n' && after !== 'value') { after = 'start'; set = false; }
        } else { out.push(x); after = 'text'; }
      }
      if (from.length) throw wrong(from[from.length - 1][0]);
      out.push(text.slice(at));
      return out.join('');
    }
    function parse(bytes) {
      if (String.fromCharCode(...bytes.subarray(0, 8)) !== 'PXR-USDC') {
        const text = new TextDecoder('utf-8').decode(bytes);
        if (!/^\uFEFF?\s*#usda\b/.test(text)) throw new Error('notusd');
        const p = new ThreeUsda.USDAParser(); const extract = p._extractPrimData;
        // What the parser leaves in a prim's own data and the app needs.
        p._extractPrimData = function (data, path, fields, specs, types) {
          // The variant chosen gives what the prim does not say itself; the parser passes over the sets.
          if (data && data.variants && typeof data.variants === 'object') for (const key of Object.keys(data)) {
            const set = /^variantSet "([^"]+)"$/.exec(key); const said = set && data.variants['string ' + set[1]]; const got = said && data[key] && data[key][`"${String(said).replace(/["']/g, '')}"`];
            if (got) for (const k of Object.keys(got)) if (data[k] === undefined) data[k] = got[k];
          }
          // The words before an attribute's type say nothing of its value, and the parser knows only `uniform`.
          if (data && typeof data === 'object') for (const key of Object.keys(data)) if (/^(custom|varying) /.test(key)) { const plain = key.replace(/^(?:(?:custom|varying) )+/, ''); if (data[plain] === undefined) data[plain] = data[key]; delete data[key]; }
          // The parser walks only what is defined here; an override of a part (`over`) is walked too, marked as one.
          if (data && typeof data === 'object') {
            if (data[OVER]) { fields.specifier = 1; delete data[OVER]; }
            for (const key of Object.keys(data)) { const def = key.replace(/^over /, 'def '); if (def !== key && data[key] && typeof data[key] === 'object' && !data[def]) { data[def] = Object.assign(data[key], { [OVER]: true }); delete data[key]; } }
          }
          extract.call(this, data, path, fields, specs, types);
          if (!data || typeof data !== 'object') return;
          delete fields.references; delete fields.payload;
          for (const key in data) {
            const list = /^(?:prepend |append |add )?(references|payload)$/.exec(key);
            if (list) fields[list[1]] = (fields[list[1]] || []).concat(refsOf(data[key]));
          }
          if (typeof data.displayName === 'string') fields.displayName = data.displayName.replace(/^"|"$/g, '').replace(/\\(["\\])/g, '$1');
          if (data.active === 'false' || data.active === '0') fields.active = false;
        };
        return p.parseData(laidOut(text)).specsByPath;
      }
      const p = new ThreeUsdc.USDCParser(); const scalar = p._readScalarValue;
      // The parser passes over the two lists that say where a prim's contents lie: the items of the first list that has any.
      p._readScalarValue = function (type) {
        if (type !== 35 && type !== 55) return scalar.call(this, type);
        const r = this.reader; const flags = r.readUint8();
        for (const bit of [2, 4, 32, 64]) {
          if (!(flags & bit)) continue;
          const n = r.readUint64(); const out = [];
          for (let i = 0; i < Math.min(n, 1000); i++) {
            out.push({ asset: this.tokens[this.strings[r.readUint32()]] || '', prim: this.paths[r.readUint32()] || '' });
            r.readFloat64(); r.readFloat64();
            // A reference may carry data of its own, of any size: the ones after it are then not read.
            if (type === 35 && r.readUint64()) break;
          }
          if (out.length) return out;
        }
        return null;
      };
      // Vectors of small whole numbers stand in the value's own place, a byte each; the parser gives the four bytes as one number.
      const inlined = p._readInlinedValue; const SHORT = { 19: 2, 23: 3, 25: 3, 27: 4, 29: 4 };
      p._readInlinedValue = function (rep) { const n = SHORT[rep.typeEnum]; const v = n ? rep.getInlinedValue() : 0; return n ? [0, 8, 16, 24].slice(0, n).map((s) => (v << (24 - s)) >> 24) : inlined.call(this, rep); };
      return p.parseData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)).specsByPath;
    }
    const layers = new Map(); let files = new Map(); const left = { layers: 0, shapes: 0 }; const outside = new Set();
    /** A layer with its prims' children and attributes by path. */
    function layer(name) {
      if (layers.has(name)) return layers.get(name);
      let specs; try { specs = parse(files.get(name)); } catch (err) { if (/^malformed:/.test(String(err && err.message))) throw new Error(err.message + ':' + name); throw err; } const kids = new Map(); const attrs = new Map();
      for (const path in specs) {
        const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('}')); const dot = path.indexOf('.', slash + 1);
        if (dot > 0) { const at = path.slice(0, dot); if (!attrs.has(at)) attrs.set(at, new Map()); attrs.get(at).set(path.slice(dot + 1), specs[path].fields); continue; }
        if (path === '/' || specs[path].specType !== PRIM) continue;
        const up = path[slash] === '}' ? path.slice(0, slash + 1) : path.slice(0, slash) || '/';
        if (!kids.has(up)) kids.set(up, []);
        kids.get(up).push(path);
      }
      // The order the file says, else the order it has.
      for (const [up, list] of kids) { const said = specs[up] && specs[up].fields.primChildren; if (Array.isArray(said)) { const at = new Map(said.map((n, i) => [n, i])); const no = (p) => { const i = at.get(p.slice(Math.max(p.lastIndexOf('/'), p.lastIndexOf('}')) + 1)); return i === undefined ? said.length : i; }; list.sort((a, b) => no(a) - no(b)); } }
      const made = { name, specs, kids, attrs };
      layers.set(name, made);
      return made;
    }
    /** The file of the package an asset path names, seen from a layer; '' when it is not in it. */
    function fileOf(from, asset) {
      if (!asset) return from;
      if (/^[a-z][a-z0-9+.-]*:/i.test(asset)) return '';
      const parts = asset.startsWith('/') ? [] : from.split('/').slice(0, -1);
      for (const x of asset.split('/')) if (x === '..') parts.pop(); else if (x && x !== '.') parts.push(x);
      const path = parts.join('/');
      return files.has(path) ? path : files.has(asset.replace(/^\.?\//, '')) ? asset.replace(/^\.?\//, '') : '';
    }

    // ---- a prim, with what its variant and its references give ----
    const valueOf = (f) => { if (!f) return undefined; if (f.default !== undefined && f.default !== null) return f.default; const s = f.timeSamples; return s && s.values && s.values.length ? s.values[0] : undefined; };
    /**
     * A child that both the prim and what it refers to speak of is one, the weaker words in its `more`: an override of a part of a
     * reference changes the part and never takes its place.
     * @param {any} L @param {string} path @param {number} [depth] @param {Array<{L: any, path: string, more?: any[]}>} [more] what is said of it elsewhere, weaker
     * @returns {{path: string, L: any, fields: any, attrs: Map<string, any>, kids: Array<{L: any, path: string, more?: any[]}>, where: Array<{L: any, path: string}>}} the stronger opinions first
     */
    function prim(L, path, depth = 0, more = []) {
      const spec = L.specs[path]; const fields = Object.assign({}, spec ? spec.fields : {});
      const attrs = new Map(Array.from(L.attrs.get(path) || [], ([k, f]) => [k, { f, L }]));
      const out = { path, L, fields, attrs, kids: (L.kids.get(path) || []).map((p) => /** @type {any} */ ({ L, path: p })), where: [{ L, path }] };
      if (depth > 16) return out;
      const weaker = (at) => {
        const w = prim(at.L, at.path, depth + 1, at.more);
        if (fields.specifier === 1) fields.specifier = w.fields.specifier;
        for (const k in w.fields) if (fields[k] === undefined || (k === 'typeName' && !fields[k])) fields[k] = w.fields[k];
        for (const [k, f] of w.attrs) if (!attrs.has(k)) attrs.set(k, f);
        const last = (p) => p.slice(Math.max(p.lastIndexOf('/'), p.lastIndexOf('}')) + 1); const named = new Map(out.kids.map((x) => [last(x.path), x]));
        for (const x of w.kids) { const mine = named.get(last(x.path)); if (mine) mine.more = (mine.more || []).concat(x); else out.kids.push(x); }
        out.where.push(...w.where);
      };
      const sets = fields.variantSelection;
      if (sets && typeof sets === 'object') for (const k of Object.keys(sets)) { const p = `${path}{${k}=${sets[k]}}`; if (L.specs[p] || L.kids.has(p)) weaker({ L, path: p }); }
      const lists = [].concat(spec && Array.isArray(spec.fields.references) ? spec.fields.references : [], spec && Array.isArray(spec.fields.payload) ? spec.fields.payload : []);
      for (const r of lists) {
        const file = fileOf(L.name, r.asset);
        if (!file) { outside.add(r.asset); continue; }
        const to = layer(file); const root = to.specs['/'] ? to.specs['/'].fields : {}; const first = (to.kids.get('/') || [])[0];
        const target = r.prim && r.prim !== '/' ? r.prim : root.defaultPrim ? '/' + String(root.defaultPrim).replace(/^\//, '') : first;
        if (target && !(to === L && (path === target || path.startsWith(target + '/')))) weaker({ L: to, path: target });
      }
      for (const x of more) weaker(x);
      return out;
    }

    // ---- transforms: column-major 4x4, applied to column vectors ----
    const ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    function times(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
    const det = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
    /** The inverse of an affine matrix. */
    function inverse(m) {
      const d = det(m); if (!d) return ONE;
      const i = [m[5] * m[10] - m[6] * m[9], m[2] * m[9] - m[1] * m[10], m[1] * m[6] - m[2] * m[5], m[6] * m[8] - m[4] * m[10], m[0] * m[10] - m[2] * m[8], m[2] * m[4] - m[0] * m[6], m[4] * m[9] - m[5] * m[8], m[1] * m[8] - m[0] * m[9], m[0] * m[5] - m[1] * m[4]].map((x) => x / d);
      const t = [0, 1, 2].map((r) => -(i[r] * m[12] + i[3 + r] * m[13] + i[6 + r] * m[14]));
      return [i[0], i[1], i[2], 0, i[3], i[4], i[5], 0, i[6], i[7], i[8], 0, t[0], t[1], t[2], 1];
    }
    const about = (axis, deg) => { const c = Math.cos(deg * RAD); const s = Math.sin(deg * RAD); return axis === 'X' ? [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1] : axis === 'Y' ? [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1] : [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
    function step(kind, v) {
      const a = typeof v === 'number' ? [v, v, v] : v && v.length !== undefined ? Array.from(v, Number) : null;
      if (!a || !a.every(Number.isFinite)) return ONE;
      if (kind === 'transform') return a.length === 16 ? a : ONE;
      if (kind === 'translate') return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, a[0], a[1], a[2], 1];
      if (kind === 'scale') return [a[0], 0, 0, 0, 0, a[1], 0, 0, 0, 0, a[2], 0, 0, 0, 0, 1];
      if (kind === 'orient' && a.length === 4) {
        const n = Math.hypot(...a) || 1; const [x, y, z, w] = a.map((q) => q / n);
        return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1];
      }
      const turn = /^rotate([XYZ]+)$/.exec(kind);
      // rotateXYZ turns about X first: the matrix of the last axis stands to the left.
      return turn ? Array.from(turn[1]).reduce((m, x) => times(about(x, turn[1].length === 1 ? a[0] : a['XYZ'.indexOf(x)]), m), ONE) : ONE;
    }
    function placed(p, outer) {
      const get = (n) => (p.attrs.has(n) ? valueOf(p.attrs.get(n).f) : undefined);
      let order = p.fields.xformOpOrder || get('xformOpOrder');
      if (typeof order === 'string') order = Array.from(order.matchAll(/"([^"]+)"/g), (m) => m[1]);
      let m = outer;
      for (const raw of Array.isArray(order) ? order : []) {
        const op = String(raw).replace(/"/g, '').trim();
        if (op === '!resetXformStack!') { m = ONE; continue; }
        const back = op.startsWith('!invert!'); const name = back ? op.slice(8) : op;
        const one = step((name.split(':')[1] || ''), get(name));
        m = times(m, back ? inverse(one) : one);
      }
      return m;
    }

    // ---- colours ----
    /** The colour of the material a prim is bound to, or null. */
    function boundColour(p) {
      const rel = p.attrs.get('material:binding'); const to = rel && rel.f.targetPaths && rel.f.targetPaths[0];
      if (!to) return null;
      // A path in a layer that is referred to is that layer's own.
      const from = rel.L; const path = String(to).replace(/[<>]/g, ''); const key = from.name + '|' + path;
      if (colours.has(key)) return colours.get(key);
      let found = null;
      const seek = (at, depth) => {
        if (found || depth > 4) return;
        const q = prim(at.L, at.path, 0, at.more); const get = (n) => (q.attrs.has(n) ? valueOf(q.attrs.get(n).f) : undefined);
        const c = get('inputs:diffuseColor') || get('inputs:base_color'); const o = get('inputs:opacity');
        if (c && c.length >= 3) found = { rgba: [Number(c[0]), Number(c[1]), Number(c[2]), typeof o === 'number' ? o : 1], name: path.split('/').pop() };
        for (const k of q.kids) seek(k, depth + 1);
      };
      if (from.specs[path]) seek({ L: from, path }, 0);
      if (!found && from.specs[path]) found = { rgba: null, name: path.split('/').pop() };
      colours.set(key, found);
      return found;
    }
    const colours = new Map();

    // ---- shapes ----
    /** A body turned about its axis, by [radius, height] along it, as polygons. */
    function turned(profile, axis) {
      const N = 24; const points = []; const counts = []; const indices = [];
      const put = (r, h, a) => { const u = r * Math.cos(a); const v = r * Math.sin(a); if (axis === 'X') points.push(h, u, v); else if (axis === 'Y') points.push(v, h, u); else points.push(u, v, h); };
      for (const [r, h] of profile) for (let i = 0; i < N; i++) put(r, h, i * 2 * Math.PI / N);
      for (let k = 0; k + 1 < profile.length; k++) for (let i = 0; i < N; i++) { const j = (i + 1) % N; counts.push(4); indices.push(k * N + i, k * N + j, (k + 1) * N + j, (k + 1) * N + i); }
      return { points, counts, indices };
    }
    function shapeOf(p) {
      const get = (n) => (p.attrs.has(n) ? valueOf(p.attrs.get(n).f) : undefined); const num = (n, d) => { const v = Number(get(n)); return get(n) !== undefined && Number.isFinite(v) ? v : d; };
      const type = p.fields.typeName; const axis = String(get('axis') || 'Z').replace(/"/g, '');
      if (type === 'Mesh') return { points: get('points') || [], counts: get('faceVertexCounts') || [], indices: get('faceVertexIndices') || [], left: String(get('orientation') || '').replace(/"/g, '') === 'leftHanded' };
      if (type === 'Cube') {
        const s = num('size', 2) / 2; const points = [];
        for (let i = 0; i < 8; i++) points.push(i & 1 ? s : -s, i & 2 ? s : -s, i & 4 ? s : -s);
        return { points, counts: [4, 4, 4, 4, 4, 4], indices: [0, 2, 3, 1, 4, 5, 7, 6, 0, 1, 5, 4, 2, 6, 7, 3, 0, 4, 6, 2, 1, 3, 7, 5] };
      }
      const r = num('radius', type === 'Capsule' ? 0.5 : 1); const h = num('height', type === 'Capsule' ? 1 : 2) / 2;
      if (type === 'Cylinder') return turned([[0, -h], [r, -h], [r, h], [0, h]], axis);
      if (type === 'Cone') return turned([[0, -h], [r, -h], [0, h]], axis);
      const arc = (from, to, mid) => { const out = []; for (let i = 0; i <= 8; i++) { const a = (from + (to - from) * i / 8) * RAD; out.push([Math.max(0, r * Math.cos(a)), mid + r * Math.sin(a)]); } return out; };
      return turned(type === 'Sphere' ? arc(-90, 90, 0) : arc(-90, 0, -h).concat(arc(0, 90, h)), axis);
    }

    const elements = []; let seen = 0; let numbers = 0;
    const lastOf = (path) => path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('}')) + 1);
    function element(p) {
      const extras = {}; let guid = ''; let cls = '';
      for (const [k, a] of p.attrs) {
        if (!k.startsWith('userProperties:')) continue;
        const v = valueOf(a.f); const name = k.slice(15);
        if (name === 'ifcGlobalId') guid = String(v); else if (name === 'ifcClass') cls = String(v);
        else if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') extras[name] = v;
      }
      const e = { name: String(p.fields.displayName || lastOf(p.path)), guid, cls, extras, materials: [], pieces: [] };
      elements.push(e);
      return e;
    }
    function draw(p, m, e, bound) {
      const s = shapeOf(p); const n = Math.floor(s.points.length / 3);
      numbers += s.points.length + s.indices.length;
      if (numbers > LIMITS.numbers) throw new Error('toobig');
      if (!n || !s.counts.length) return;
      const points = new Float64Array(n * 3);
      for (let i = 0; i < n; i++) { const x = s.points[i * 3]; const y = s.points[i * 3 + 1]; const z = s.points[i * 3 + 2]; for (let k = 0; k < 3; k++) points[i * 3 + k] = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]; }
      const shown = p.attrs.has('primvars:displayColor') ? valueOf(p.attrs.get('primvars:displayColor').f) : null;
      const opacity = p.attrs.has('primvars:displayOpacity') ? valueOf(p.attrs.get('primvars:displayOpacity').f) : null;
      const own = shown && shown.length >= 3 ? [Number(shown[0]), Number(shown[1]), Number(shown[2]), opacity && opacity.length ? Number(opacity[0]) : 1] : null;
      const mat = boundColour(p) || bound;
      /** The faces a part of the mesh gives another material. */
      const face = new Map(); const mats = [mat];
      for (const k of p.kids) {
        const q = prim(k.L, k.path, 0, k.more); if (q.fields.typeName !== 'GeomSubset') continue;
        const b = boundColour(q); const list = q.attrs.has('indices') ? valueOf(q.attrs.get('indices').f) : null;
        if (b && list) { mats.push(b); for (const f of list) face.set(f, mats.length - 1); }
      }
      const flip = (det(m) < 0) !== !!s.left; const parts = mats.map(() => ({ counts: [], indices: [] })); let at = 0;
      for (let f = 0; f < s.counts.length; f++) {
        const c = s.counts[f]; const to = parts[face.get(f) || 0]; let ok = c >= 3 && at + c <= s.indices.length;
        for (let i = 0; ok && i < c; i++) ok = s.indices[at + i] >= 0 && s.indices[at + i] < n;
        if (ok) { to.counts.push(c); for (let i = 0; i < c; i++) to.indices.push(s.indices[at + (flip ? c - 1 - i : i)]); }
        at += c;
      }
      parts.forEach((x, i) => {
        if (!x.counts.length) return;
        const b = mats[i]; if (b && b.name && !e.materials.includes(b.name)) e.materials.push(b.name);
        e.pieces.push({ color: (b && b.rgba) || own, points, counts: Uint32Array.from(x.counts), indices: Uint32Array.from(x.indices) });
      });
    }
    function visit(at, outer, bound, into, depth) {
      if (++seen > LIMITS.prims || depth > LIMITS.depth) throw new Error('toobig');
      const p = prim(at.L, at.path, 0, at.more); const type = String(p.fields.typeName || '');
      const get = (n) => (p.attrs.has(n) ? String(valueOf(p.attrs.get(n).f)).replace(/"/g, '') : '');
      if (p.fields.active === false || p.fields.specifier === 1 || p.fields.specifier === 2 || p.fields.specifier === 'class' || NOT_DRAWN.has(type) || get('visibility') === 'invisible' || /^(guide|proxy)$/.test(get('purpose'))) return;
      const m = placed(p, outer); const mine = boundColour(p) || bound;
      if (SHAPES.has(type)) draw(p, m, into || element(p), mine);
      else if (/^(BasisCurves|NurbsPatch|NurbsCurves|Points|PointInstancer|TetMesh|Plane)$/.test(type)) left.shapes++;
      // A prim whose parts are all shapes, or that says which IFC element it is, is one element; else each shape is one.
      const kids = p.kids.map((k) => { const f = prim(k.L, k.path, 0, k.more).fields; return { k, type: String(f.typeName || ''), only: f.specifier === 1 }; }).filter((x) => !x.only && !NOT_DRAWN.has(x.type));
      const whole = !SHAPES.has(type) && depth > 0 && kids.some((x) => SHAPES.has(x.type)) && (p.attrs.has('userProperties:ifcGlobalId') || p.attrs.has('userProperties:ifcClass') || kids.every((x) => SHAPES.has(x.type)));
      const e = whole ? element(p) : null;
      for (const { k, type: t } of kids) visit(k, m, mine, SHAPES.has(t) ? e : null, depth + 1);
    }

    self.onmessage = (ev) => {
      try {
        files = new Map(ev.data.files.map((f) => [f.name, f.bytes]));
        const L = layer(ev.data.files[0].name); const root = L.specs['/'] ? L.specs['/'].fields : {};
        for (const path of L.kids.get('/') || []) visit({ L, path }, ONE, null, null, 0);
        left.layers = outside.size + (Array.isArray(root.subLayers) ? root.subLayers.length : 0);
        const up = String(root.upAxis || 'Y').replace(/"/g, '').toUpperCase(); const metres = Number(root.metersPerUnit);
        const made = elements.filter((e) => e.pieces.length); const buffers = new Set();
        for (const e of made) for (const x of e.pieces) { buffers.add(x.points.buffer); buffers.add(x.counts.buffer); buffers.add(x.indices.buffer); }
        self.postMessage({ ok: true, result: { elements: made, up: up === 'Z' ? 'z' : 'y', metres: metres > 0 ? metres : 0.01, left } }, /** @type {any} */ (Array.from(buffers)));
      } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); }
    };
    /** @type {any} */ (self).__dataspatium.ready.then(() => {
      importScripts('dataspatium-asset://three-usd/usda.js', 'dataspatium-asset://three-usd/usdc.js');
      ({ ThreeUsda, ThreeUsdc } = /** @type {any} */ (self));
      self.postMessage({ ready: true });
    }).catch((err) => self.postMessage({ ok: false, error: String((err && err.message) || err) }));
  });
})();
