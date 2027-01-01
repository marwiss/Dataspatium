// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What holds the page in tests/perf.html?part=model&trace=1 (P-440): follows Edge over the DevTools protocol and writes, for each step
 * the page names, its long tasks with the layouts in them (how many boxes, which root, who asked), what was invalidated and why, the
 * functions that took the time and where the document's elements are. Only for the workflow (.github/workflows/tests.yml), with the
 * browser started by tools/run-tests.ps1 -DebugPort: node tools/trace_layout.mjs <port>. The page waits for each answer.
 */
import { pathToFileURL } from 'node:url';

const CATEGORIES = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.stack', 'disabled-by-default-devtools.timeline.invalidationTracking', 'blink.user_timing', 'toplevel', 'v8', 'gpu', 'cc'];
/** With --memory the trace has what each process holds, four times a second, instead of the page's tasks. */
const MEMORY = ['disabled-by-default-memory-infra'];
const TASK = /^(RunTask|ThreadControllerImpl::RunTask)$/;
const ms = (us) => (us / 1000).toFixed(us < 10000 ? 1 : 0);
const at = (f) => `${f.functionName || '(anonymous)'} ${String(f.url || f.scriptName || '').split(/[?#]/)[0].split('/').slice(-1)[0]}:${(f.lineNumber || 0)}`;
const stackOf = (data) => ((data && data.stackTrace) || []).slice(0, 6).map(at).join(' < ');

/** Complete events, also of the pairs written as begin and end. @param {any[]} events */
export function complete(events) {
  const open = new Map(); const out = [];
  for (const e of events.filter((x) => x.ts).sort((a, b) => a.ts - b.ts)) {
    const key = `${e.pid}/${e.tid}`;
    if (e.ph === 'B') { if (!open.has(key)) open.set(key, []); open.get(key).push(e); }
    else if (e.ph === 'E') { const b = (open.get(key) || []).pop(); if (b) out.push({ ...b, ph: 'X', dur: e.ts - b.ts, args: { ...b.args, ...e.args } }); }
    else out.push(e);
  }
  return out.sort((a, b) => a.ts - b.ts);
}

/** The time of the functions within a window of a CPU profile: [self, with what they called], largest first. */
export function functions(profile, from, to) {
  const nodes = new Map(profile.nodes.map((n) => [n.id, n])); const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const self = new Map(); const all = new Map(); let t = profile.startTime;
  const add = (map, key, dt) => map.set(key, (map.get(key) || 0) + dt);
  profile.samples.forEach((id, i) => {
    t += profile.timeDeltas[i]; const dt = profile.timeDeltas[i + 1] || 0;
    if (t < from || t > to) return;
    add(self, at(nodes.get(id).callFrame), dt);
    const seen = new Set();
    for (let n = id; n !== undefined; n = parent.get(n)) { const key = at(nodes.get(n).callFrame); if (!seen.has(key) && !/^\((root|program|idle)\)/.test(key)) { seen.add(key); add(all, key, dt); } }
  });
  const top = (map, n) => Array.from(map).sort((a, b) => b[1] - a[1]).slice(0, n).filter((x) => x[1] > 3000).map(([k, v]) => `${ms(v)} ${k}`).join('; ');
  return [top(self, 8), top(all, 22)];
}

/** The lines of one step. @param {any[]} raw the trace @param {any} profile @param {(id: number) => Promise<string>} nameOf a node's name */
export async function report(raw, profile, nameOf) {
  const events = complete(raw); const per = new Map();
  for (const e of events) if (e.name === 'Layout' || e.name === 'UpdateLayoutTree') { const k = `${e.pid}/${e.tid}`; per.set(k, (per.get(k) || 0) + (e.dur || 0)); }
  // The page's own thread, by its name; a step without a layout still has one.
  const pages = new Set(raw.filter((e) => e.name === 'thread_name' && e.args && e.args.name === 'CrRendererMain').map((e) => `${e.pid}/${e.tid}`));
  if (!per.size) for (const e of events) { const k = `${e.pid}/${e.tid}`; if (pages.has(k)) per.set(k, (per.get(k) || 0) + 1); }
  const main = (Array.from(per).sort((a, b) => b[1] - a[1])[0] || [''])[0];
  const mine = events.filter((e) => `${e.pid}/${e.tid}` === main); const lines = [];
  const layouts = mine.filter((e) => e.name === 'Layout'); const styles = mine.filter((e) => e.name === 'UpdateLayoutTree');
  lines.push(`${events.length} events; ${layouts.length} layouts ${ms(layouts.reduce((s, e) => s + (e.dur || 0), 0))} ms, ${styles.length} style passes ${ms(styles.reduce((s, e) => s + (e.dur || 0), 0))} ms`);
  const tasks = mine.filter((e) => TASK.test(e.name) && e.dur > 50000).filter((e, i, l) => !l.some((o) => o !== e && o.ts <= e.ts && o.ts + o.dur >= e.ts + e.dur && (o.dur > e.dur || l.indexOf(o) < i)));
  for (const task of tasks.sort((a, b) => b.dur - a.dur).slice(0, 7)) {
    const inside = mine.filter((e) => e.ts >= task.ts && e.ts <= task.ts + task.dur && e !== task);
    lines.push(`TASK ${ms(task.dur)} ms at ${ms(task.ts - mine[0].ts)}`);
    const names = new Map();
    for (const e of inside) if (e.dur && !TASK.test(e.name)) { const x = names.get(e.name) || [0, 0]; x[0] += e.dur; x[1]++; names.set(e.name, x); }
    lines.push('  parts (nested): ' + Array.from(names).sort((a, b) => b[1][0] - a[1][0]).slice(0, 10).map(([k, [d, n]]) => `${k} ${ms(d)} ms x${n}`).join(', '));
    for (const e of inside.filter((x) => (x.name === 'Layout' || x.name === 'UpdateLayoutTree') && x.dur > 3000).sort((a, b) => b.dur - a.dur).slice(0, 8)) {
      const b = (e.args && e.args.beginData) || {}; const roots = (e.args && e.args.endData && e.args.endData.layoutRoots) || [];
      const root = roots.length ? ', root ' + (await Promise.all(roots.slice(0, 3).map((r) => nameOf(r.nodeId)))).join(' + ') : '';
      lines.push(e.name === 'Layout' ? `  Layout ${ms(e.dur)} ms, ${b.dirtyObjects} dirty of ${b.totalObjects} boxes${b.partialLayout ? ' (partial)' : ''}${root} <- ${stackOf(b)}`
        : `  Style ${ms(e.dur)} ms, ${e.args.elementCount} elements <- ${stackOf(b)}`);
    }
    const why = new Map();
    for (const e of inside) {
      if (!/InvalidationTracking$/.test(e.name)) continue;
      const d = e.args.data || {}; const key = `${e.name.replace('InvalidationTracking', '')} ${d.nodeName || ''} (${d.reason || d.invalidationSet || ''}${d.extraData ? ' ' + d.extraData : ''}) <- ${stackOf(d).split(' < ').slice(0, 3).join(' < ')}`;
      why.set(key, (why.get(key) || 0) + 1);
    }
    for (const [k, n] of Array.from(why).sort((a, b) => b[1] - a[1]).slice(0, 9)) lines.push(`  invalidated x${n}: ${k}`);
    const [self, all] = functions(profile, task.ts, task.ts + task.dur);
    lines.push('  self: ' + self); lines.push('  with callees: ' + all);
  }
  return lines;
}

/**
 * What the process that held most was holding at its largest moment, by allocator, and its size along the step (P-3220).
 * @param {any[]} raw the trace @returns {string[]}
 */
export function holding(raw) {
  const mb = (n) => Math.round(n / 1e6); const value = (x) => (x ? parseInt(x.value, 16) || 0 : 0); const dumps = new Map();
  for (const e of raw) {
    if (e.ph !== 'v' || !e.args || !e.args.dumps) continue; const key = `${e.pid}/${e.id}`; const d = dumps.get(key) || { pid: e.pid, ts: e.ts, size: 0, parts: {} }; dumps.set(key, d);
    const t = e.args.dumps.process_totals; if (t) d.size = parseInt(t.private_footprint_bytes || t.private_bytes || t.resident_set_bytes, 16) || d.size;
    for (const [k, v] of Object.entries(e.args.dumps.allocators || {})) d.parts[k] = { size: value(v.attrs.size), used: value(v.attrs.allocated_objects_size) };
  }
  const all = Array.from(dumps.values()).filter((d) => d.size); if (!all.length) return [`no memory dumps among ${raw.length} events`];
  const top = all.reduce((a, b) => (b.size > a.size ? b : a)); const own = all.filter((d) => d.pid === top.pid).sort((a, b) => a.ts - b.ts); const first = own[0].ts;
  // The parts with a size of their own; a name without one has the sum of those under it.
  const sizeOf = (d, name) => {
    if (d.parts[name] && d.parts[name].size) return d.parts[name].size;
    const under = Object.keys(d.parts).filter((k) => k.startsWith(name + '/') && d.parts[k].size);
    return under.filter((k) => !under.some((o) => k.startsWith(o + '/'))).reduce((n, k) => n + d.parts[k].size, 0);
  };
  const roots = (d) => Array.from(new Set(Object.keys(d.parts).map((k) => k.split('/')[0]))).map((k) => [k, sizeOf(d, k)]).filter((x) => x[1] > 3e6).sort((a, b) => b[1] - a[1]);
  const lines = own.map((d) => `  at ${((d.ts - first) / 1e6).toFixed(1)} s ${mb(d.size)} MB: ${roots(d).map(([k, n]) => `${k} ${mb(n)}`).join(', ')}; buffers ${mb(sizeOf(d, 'partition_alloc/partitions/array_buffer'))}`);
  lines.push(`MOST ${mb(top.size)} MB at ${((top.ts - first) / 1e6).toFixed(1)} s`);
  for (const k of Object.keys(top.parts).sort()) { const n = sizeOf(top, k); if (n > 8e6 && k.split('/').length < 7) lines.push(`  ${k}: ${mb(n)} MB${top.parts[k].used ? `, in use ${mb(top.parts[k].used)}` : ''}`); }
  return lines;
}

/** Runs in the page: how many elements there are, and the chain of the largest subtrees. */
function census() {
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : '');
  const count = new Map(); const boxes = new Map();
  const walk = (el) => { let n = 1; let b = el.getClientRects().length ? 1 : 0; for (const c of el.children) { const [x, y] = walk(c); n += x; b += y; } count.set(el, n); boxes.set(el, b); return [n, b]; };
  walk(document.body);
  const total = count.get(document.body); const out = [];
  const list = Array.from(count.keys()).filter((el) => count.get(el) > total / 25);
  // Where the count falls apart: subtrees none of whose children holds nearly all of it.
  for (const el of list) if (!Array.from(el.children).some((c) => count.get(c) > count.get(el) * 0.9)) out.push(`${count.get(el)} (${boxes.get(el)} shown, ${el.children.length} children) ${el.parentElement ? name(el.parentElement) + ' > ' : ''}${name(el)}`);
  return `${total} elements, ${boxes.get(document.body)} shown: ` + out.slice(0, 14).join('; ');
}

async function main(port, memory) {
  const wait = (n) => new Promise((r) => setTimeout(r, n)); let page = null;
  for (let i = 0; i < 240 && !page; i++) {
    try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page' && /perf(-app)?\.html/.test(t.url)); } catch { /* the browser is not up yet */ }
    if (!page) await wait(500);
  }
  if (!page) throw new Error('no page to follow');
  const socket = new WebSocket(page.webSocketDebuggerUrl); const asked = new Map(); let seq = 0; let trace = []; let ended = () => {}; let queue = Promise.resolve(); let beat = /** @type {any} */ (0);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('the browser refused the connection')); });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; asked.set(id, { resolve, reject, method }); socket.send(JSON.stringify({ id, method, params })); });
  const nameOf = async (id) => {
    try { const n = (await send('DOM.describeNode', { backendNodeId: id })).node; const a = n.attributes || []; const i = a.indexOf('class'); return n.nodeName.toLowerCase() + (i >= 0 ? '.' + a[i + 1].split(' ').join('.') : ''); } catch { return 'node ' + id + ' (gone)'; }
  };
  const onLine = async (text) => {
    const m = /^DATASPATIUM-TRACE: (start|stop) (.*)$/.exec(text); if (!m) return;
    try {
      if (m[1] === 'start') {
        trace = []; if (!memory) await send('Profiler.start');
        await send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordAsMuchAsPossible', includedCategories: memory ? MEMORY : CATEGORIES, excludedCategories: ['*'] } });
        // One at a time: a dump waits for every process.
        if (memory) { let busy = false; beat = setInterval(() => { if (busy) return; busy = true; send('Tracing.requestMemoryDump', { levelOfDetail: 'light' }).catch((err) => console.log('trace: ' + err.message)).finally(() => { busy = false; }); }, 250); }
      } else {
        clearInterval(beat); const profile = memory ? null : (await send('Profiler.stop')).profile; const done = new Promise((r) => { ended = r; });
        await send('Tracing.end'); await done;
        console.log(`trace: ===== ${m[2]}`);
        for (const line of memory ? holding(trace) : await report(trace, profile, nameOf)) console.log('trace: ' + line.slice(0, 1800));
        if (!memory) console.log('trace: document: ' + (await send('Runtime.evaluate', { expression: `(${census})()`, returnByValue: true })).result.value);
      }
    } catch (err) { console.log(`trace: ${m[2]}: ${err && err.stack}`); }
    await send('Runtime.evaluate', { expression: 'globalThis.dmTraced = (globalThis.dmTraced || 0) + 1' });
  };
  socket.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id) { const a = asked.get(m.id); asked.delete(m.id); if (m.error) a.reject(new Error(`${a.method}: ${m.error.message}`)); else a.resolve(m.result); return; }
    if (m.method === 'Tracing.dataCollected') for (const e of m.params.value) trace.push(e);
    if (m.method === 'Tracing.tracingComplete') ended();
    if (m.method === 'Runtime.consoleAPICalled') { const text = String((m.params.args[0] || {}).value || ''); if (text.startsWith('DATASPATIUM-TRACE:')) queue = queue.then(() => onLine(text)); }
  };
  await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 500 }); await send('DOM.enable'); await send('Runtime.enable');
  await new Promise((resolve) => { socket.onclose = resolve; });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(Number(process.argv[2]) || 9333, process.argv.includes('--memory')).then(() => process.exit(0), (err) => { console.log('trace: ' + err.message); process.exit(1); });
