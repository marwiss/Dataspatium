// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
// What a heap snapshot of V8 holds, and by what (P-3177; tools/heap_held.py takes the snapshots). Only node's own parts are used.
//   node tools/heap_held.mjs now.heapsnapshot [before.heapsnapshot] [--least 2]
// With a snapshot from before, only what has come since is counted: an object keeps its number from one snapshot to the next. Told are the kinds
// of objects that are most, and the tree of what holds what from the roots down, each branch with what would go if it were let go of (its
// retained size) and the way to it from the one that holds it. Branches of less than --least MB are left out. --holding <names> also tells, for
// each object with a field or variable of that name, the whole nearest way to it from the roots, however little it holds.
import fs from 'node:fs';

const args = process.argv.slice(2); const at = args.indexOf('--least'); const least = at < 0 ? 2 : Number(args.splice(at, 2)[1]);
const has = args.indexOf('--holding'); const asked = has < 0 ? [] : args.splice(has, 2)[1].split(',');
const mb = (n) => (n / 1e6).toFixed(1);

/** The file read by hand: it is longer than a text can be in V8. */
function read(file) {
  const size = fs.statSync(file).size; const b = Buffer.allocUnsafe(size); const fd = fs.openSync(file, 'r');
  for (let p = 0; p < size;) p += fs.readSync(fd, b, p, Math.min(size - p, 1 << 28), p); fs.closeSync(fd);
  const from = b.indexOf('"nodes":['); const meta = JSON.parse(b.toString('utf8', 0, from).replace(/,\s*$/, '') + '}').snapshot;
  const numbers = (word, count, start) => { let p = b.indexOf(word, start) + word.length; const out = new Float64Array(count); let i = 0; let n = 0; let any = false; for (;; p++) { const c = b[p]; if (c >= 48 && c <= 57) { n = n * 10 + c - 48; any = true; } else { if (any) { out[i++] = n; n = 0; any = false; } if (c === 93) break; } } return [out.subarray(0, i), p]; };
  const NF = meta.meta.node_fields; const EF = meta.meta.edge_fields;
  const [nodes, p1] = numbers('"nodes":[', meta.node_count * NF.length, from); const [edges, p2] = numbers('"edges":[', meta.edge_count * EF.length, p1);
  const starts = []; const mark = b.lastIndexOf('"strings":['); let p = (mark < p2 ? b.indexOf('"strings":[', p2) : mark) + 11;
  for (; p < size; p++) { const c = b[p]; if (c === 93) break; if (c !== 34) continue; const s = p; for (p++; b[p] !== 34; p++) if (b[p] === 92) p++; starts.push(s, p + 1); }
  const text = (i) => { try { return JSON.parse(b.toString('utf8', starts[2 * i], starts[2 * i + 1])); } catch { return '?'; } };
  return { nodes, edges, text, words: starts.length / 2, NF, EF, types: meta.meta.node_types[0], kinds: meta.meta.edge_types[0] };
}

const s = read(args[0]); const W = s.NF.length; const E = s.EF.length; const N = s.nodes.length / W;
const F = Object.fromEntries(s.NF.map((x, i) => [x, i])); const nodeAt = (i, f) => s.nodes[i * W + F[f]];
let last = -1; if (args[1]) { const old = read(args[1]); for (let i = 0; i < old.nodes.length; i += old.NF.length) last = Math.max(last, old.nodes[i + old.NF.indexOf('id')]); }
const isNew = (i) => nodeAt(i, 'id') > last;
const name = (i) => { const type = s.types[nodeAt(i, 'type')]; const n = s.text(nodeAt(i, 'name')).replace(/\s+/g, ' '); return type === 'string' || /string/.test(type) ? `text "${n.slice(0, 60)}"` : type === 'closure' ? `function ${n.slice(0, 60) || '(no name)'}` : type === 'code' ? `code ${n.slice(0, 80)}` : (n.slice(0, 90) || type) + (type === 'object' ? '' : ` [${type}]`); };

// The edges that hold: a weak one does not.
const first = new Uint32Array(N + 1); { let e = 0; for (let i = 0; i < N; i++) { first[i] = e; e += nodeAt(i, 'edge_count'); } first[N] = e; }
const to = (e) => s.edges[e * E + 2] / W; const holds = (e, from) => { const k = s.kinds[s.edges[e * E]]; return k !== 'weak' && (k !== 'shortcut' || from === 0); };
const way = (e) => { const k = s.kinds[s.edges[e * E]]; const v = s.edges[e * E + 1]; return k === 'element' || k === 'hidden' ? `[${v}]` : (k === 'context' ? 'variable ' : k === 'internal' ? 'inner ' : '.') + s.text(v).slice(0, 60); };

// The order of leaving, the nearest way from the roots, and who alone holds each (Cooper, Harvey and Kennedy).
const seen = new Uint8Array(N); const order = new Uint32Array(N); const place = new Uint32Array(N); let count = 0;
{ const stack = new Uint32Array(N + 1); const next = new Uint32Array(N); let d = 0; stack[0] = 0; seen[0] = 1; next[0] = first[0];
  while (d >= 0) { const v = stack[d]; let e = next[v]; let go = -1; for (; e < first[v + 1]; e++) { const w = to(e); if (!seen[w] && holds(e, v)) { go = w; e++; break; } } next[v] = e; if (go < 0) { place[v] = count; order[count++] = v; d--; } else { seen[go] = 1; next[go] = first[go]; stack[++d] = go; } } }
const inFirst = new Uint32Array(N + 1); for (let v = 0; v < N; v++) if (seen[v]) for (let e = first[v]; e < first[v + 1]; e++) if (holds(e, v)) inFirst[to(e) + 1]++;
for (let i = 0; i < N; i++) inFirst[i + 1] += inFirst[i]; const from = new Uint32Array(inFirst[N]); { const fill = inFirst.slice(); for (let v = 0; v < N; v++) if (seen[v]) for (let e = first[v]; e < first[v + 1]; e++) if (holds(e, v)) from[fill[to(e)]++] = v; }
const NONE = 0xffffffff; const dom = new Uint32Array(N).fill(NONE); dom[0] = 0;
for (let changed = true; changed;) { changed = false; for (let k = count - 2; k >= 0; k--) { const v = order[k]; let d = NONE; for (let i = inFirst[v]; i < inFirst[v + 1]; i++) { let p = from[i]; if (dom[p] === NONE) continue; if (d === NONE) { d = p; continue; } let q = d; while (p !== q) { while (place[p] < place[q]) p = dom[p]; while (place[q] < place[p]) q = dom[q]; } d = p; } if (dom[v] !== d) { dom[v] = d; changed = true; } } }
const kept = new Float64Array(N); for (let k = 0; k < count; k++) { const v = order[k]; if (isNew(v)) kept[v] += nodeAt(v, 'self_size'); if (v) kept[dom[v]] += kept[v]; }

let all = 0; let fresh = 0; const kinds = new Map();
for (let i = 0; i < N; i++) { const size = nodeAt(i, 'self_size'); all += size; if (!isNew(i)) continue; fresh += size; const type = s.types[nodeAt(i, 'type')]; const key = /string|code|number|symbol|bigint|regexp|closure/.test(type) ? `(${type})` : name(i); const x = kinds.get(key) || [0, 0]; x[0] += size; x[1]++; kinds.set(key, x); }
console.log(`${args[0]}: ${mb(all)} MB in ${N} objects` + (args[1] ? `, ${mb(fresh)} MB of them new since ${args[1]}` : ''));
console.log('  most by kind:'); for (const [k, [n, c]] of Array.from(kinds).sort((a, b) => b[1][0] - a[1][0]).slice(0, 30)) console.log(`    ${mb(n).padStart(8)} MB ${String(c).padStart(9)} × ${k}`);

const kids = new Map(); for (let k = 0; k < count; k++) { const v = order[k]; if (v && kept[v] >= least * 1e6) { if (!kids.has(dom[v])) kids.set(dom[v], []); kids.get(dom[v]).push(v); } }
// The nearest way to every object from the roots. Every way to an object goes by the one that holds it, so the last part of this is the way from there.
const by = new Int32Array(N).fill(-1); const step = new Int32Array(N); by[0] = 0;
for (let ring = [0]; ring.length;) { const next = []; for (const x of ring) for (let e = first[x]; e < first[x + 1]; e++) { const w = to(e); if (by[w] >= 0 || !holds(e, x)) continue; by[w] = x; step[w] = e; next.push(w); } ring = next; }
/** The way from `top` to `v` by the names of the edges. */
function path(top, v) { const out = []; for (let y = v; y !== top && by[y] >= 0; y = by[y]) out.unshift((by[y] === top ? '' : `{${name(by[y]).slice(0, 70)}}`) + way(step[y])); return out.length > 60 ? ['…'].concat(out.slice(-60)).join(' ') : out.join(' '); }
let lines = 0;
function tree(v, depth) {
  for (const c of (kids.get(v) || []).sort((a, b) => kept[b] - kept[a]).slice(0, 14)) { if (lines++ > 260) return; const n = first[c + 1] - first[c]; console.log(`  ${'  '.repeat(depth)}${mb(kept[c])} MB ${name(c)}, ${n} edges <- ${path(v, c)}`); if (depth < 24) tree(c, depth + 1); }
}
console.log(`  who holds it (branches of at least ${least} MB):`); tree(0, 0);
for (const word of asked) {
  const same = new Set(); for (let i = 0; i < s.words; i++) if (s.text(i) === word) same.add(i);
  const found = []; for (let v = 0; v < N; v++) if (by[v] >= 0) for (let e = first[v]; e < first[v + 1]; e++) { const k = s.kinds[s.edges[e * E]]; if ((k === 'property' || k === 'context') && same.has(s.edges[e * E + 1])) { found.push(v); break; } }
  console.log(`  ${found.length} objects have ${word}:`); for (const v of found.slice(0, 12)) console.log(`    ${isNew(v) ? 'new' : 'old'}, ${mb(kept[v])} MB, ${name(v)}: ${path(0, v)}`);
}
