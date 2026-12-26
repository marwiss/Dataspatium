#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The optional extension for Claude Desktop (dataspatium.mcpb, P-2834, F830 a): Dataspatium, open in the person's browser, for the AI
 * chat beside it. Claude Desktop starts this file with its own Node.js and speaks MCP over the standard streams, so that nobody starts a
 * bridge or pastes a key. The app never needs it, nor Node.js. No packages: Node's own modules only.
 *
 * Nothing listens before the tool open_app is called. Then a small service on 127.0.0.1 takes the place of the bridge's command queue, on
 * a port the system picks, and the app is opened with a link whose code it gives a token for, once, within two minutes. The code and the
 * token are made anew each time, live in memory only, and stand in no log, no file that stays and no answer to the AI. The app asks the
 * person before it connects, and approves there what changes something. A page is let in by its Origin (the app's own), a caller by the
 * Host it asks for (against DNS rebinding) and by the token.
 */
'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');

const VERSION = require('./manifest.json').version;
const WEB_APP = 'https://marwiss.github.io/Dataspatium/';
const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const CODE_MS = 120000; const PAGE_MS = 60000; const CALL_MS = 50000; const STOP_MS = 10000; const POLL_MS = 25000;
const MAX_BODY = 64 * 1024 * 1024; const MAX_QUEUE = 100;
const KEEP_MS = 1800000; const MAX_DONE = 100;
/** The most base64 characters of a picture in an answer, and how each kind of picture begins. */
const MAX_PICTURE = 1000000; const PICTURES = { 'image/png': 'iVBORw0KGgo', 'image/jpeg': '/9j/', 'image/webp': 'UklGR' };
const RUNNING = 'The command still runs, or waits for the person\'s answer in the app. Call read_run with this number for its answer, or stop_run to stop it.';
const SILENT = 'The app has not been heard from for a while: it may be closed, or busy with the command. ' + RUNNING;
const LOST = 'The app was closed, loaded anew or disconnected while the command ran, so its answer is gone. Look at the data to see whether it was done.';
const NO_RUN = 'This connection has no run with that number';
const secret = () => crypto.randomBytes(24).toString('base64url');
const same = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const clean = (x) => String(x || '').replace(/\p{C}/gu, '').trim().slice(0, 60);

/** The app's address and the Origin its page has, of what the person wrote in the settings: an address, a path to index.html, or nothing. */
function appOf(given) {
  let text = String(given || '').trim().split('#')[0];
  if (!text || text.startsWith('${')) text = WEB_APP;
  if (!/^(https?|file):/i.test(text)) text = pathToFileURL(path.resolve(text)).href;
  const url = new URL(text);
  return { url: url.href, origin: url.protocol === 'file:' ? 'null' : url.origin };
}

/** The computer's own way to open an address in the browser, without a shell. */
function openAddress(address) {
  const [file, args] = process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', address]] : process.platform === 'darwin' ? ['open', [address]] : ['xdg-open', [address]];
  return new Promise((resolve, reject) => { execFile(file, args, { windowsHide: true, timeout: 15000 }, (err) => (err ? reject(err) : resolve(true))); });
}

/** The queue between the AI chat and the app: what tools/db_bridge.py has for commands, and nothing else of the bridge. */
function createBridge(options = {}) {
  const app = appOf(options.app);
  const state = { server: null, port: 0, token: '', code: '', until: 0, catalog: null, seen: 0, queue: [], items: new Map(), seq: 0, client: { name: '', version: '', session: '' }, pages: new Set(), waiters: new Set() };
  const wake = () => { for (const fn of [...state.waiters]) fn(); };
  /** Until something changes, or for `ms`. */
  const change = (ms) => new Promise((resolve) => { const done = () => { clearTimeout(timer); state.waiters.delete(done); resolve(); }; const timer = setTimeout(done, ms); state.waiters.add(done); });
  const connected = () => state.catalog !== null && Date.now() - state.seen < PAGE_MS;
  const clients = () => (state.client.name ? [state.client.name] : []);

  /** A command got its answer, or never will: the oldest answers go when they are many. @param {any} it @param {object} out */
  function settle(it, out) {
    Object.assign(it, out); it.at = Date.now();
    const done = [...state.items].filter(([, x]) => x.state === 'done' || x.state === 'cancelled').sort((a, b) => b[1].at - a[1].at);
    done.forEach(([id, x], i) => { if (i >= MAX_DONE || Date.now() - x.at > KEEP_MS) state.items.delete(id); });
    wake();
  }
  /** The app runs one command at a time and answers before it asks for the next: one still running was lost with its page. */
  function loseRunning() { for (const it of state.items.values()) if (it.state === 'running' || it.state === 'cancelling') settle(it, { state: 'done', ok: false, error: LOST }); }

  function removePages() { for (const page of state.pages) { try { fs.rmSync(page, { recursive: true, force: true }); state.pages.delete(page); } catch (_err) { /* tried again when the program ends */ } } }

  async function listen() {
    if (state.server) return;
    const server = http.createServer((req, res) => { answer(req, res).catch(() => { try { if (!res.headersSent) send(res, 500, { error: 'The extension failed' }); else res.end(); } catch (_err) { /* the page went */ } }); });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => resolve(undefined)); });
    state.server = server; state.port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  }
  function send(res, status, body) { const data = Buffer.from(JSON.stringify(body)); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': data.length, 'Cache-Control': 'no-store' }); res.end(data); }
  async function bodyOf(req, limit) {
    const parts = []; let size = 0;
    for await (const part of req) { size += part.length; if (size > limit) throw Object.assign(new Error('Too large'), { status: 413 }); parts.push(part); }
    if (!size) return {};
    let got; try { got = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch (_err) { throw Object.assign(new Error('Not JSON'), { status: 400 }); }
    return got && typeof got === 'object' ? got : {};
  }

  async function answer(req, res) {
    const origin = req.headers.origin;
    // Only the app's own page calls here; a program has no business with this service, so a caller without an Origin is refused too.
    if (origin !== app.origin) { send(res, 403, { error: 'Not the app' }); return; }
    if (!['127.0.0.1:' + state.port, 'localhost:' + state.port].includes(String(req.headers.host))) { send(res, 403, { error: 'Only 127.0.0.1' }); return; }
    res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); res.setHeader('Access-Control-Max-Age', '600');
      if (req.headers['access-control-request-private-network'] === 'true') res.setHeader('Access-Control-Allow-Private-Network', 'true');
      res.writeHead(204); res.end(); return;
    }
    const url = new URL(String(req.url), 'http://127.0.0.1'); const route = req.method + ' ' + url.pathname;
    try {
      if (route === 'POST /pair') {
        const { code } = await bodyOf(req, 1024);
        if (!state.code || Date.now() > state.until || !same(state.code, code)) { send(res, 403, { error: 'The link has been used or has run out' }); return; }
        state.code = ''; state.token = secret(); removePages(); send(res, 200, { token: state.token }); return;
      }
      if (!state.token || !same(req.headers.authorization || '', 'Bearer ' + state.token)) { send(res, 401, { error: 'Wrong or missing token' }); return; }
      state.seen = Date.now();
      const wait = Math.max(0, Math.min(Number(url.searchParams.get('wait')) * 1000 || 0, POLL_MS));
      if (route === 'GET /') { send(res, 200, { name: 'Dataspatium for Claude Desktop', version: VERSION, platform: process.platform, allowWrite: false, kinds: [], maxRows: 0, commands: true, fetch: false, edit: false, folder: false, convert: false, extension: true }); return; }
      if (route === 'GET /chat') { send(res, 200, { url: '', key: '', clients: clients() }); return; }
      if (route === 'POST /commands/catalog') { const got = await bodyOf(req, MAX_BODY); state.catalog = (Array.isArray(got.commands) ? got.commands : []).filter((c) => c && c.name); state.seen = Date.now(); wake(); send(res, 200, { registered: state.catalog.length }); return; }
      if (route === 'GET /commands/next') {
        loseRunning(); const end = Date.now() + wait; let gone = false; res.on('close', () => { if (!res.writableEnded) state.seen = 0; gone = true; wake(); }); // the page went: closed or loaded anew
        for (;;) {
          if (gone) return;
          state.seen = Date.now();
          const id = state.queue.shift();
          if (id) { const it = state.items.get(id); it.state = 'running'; send(res, 200, { id, name: it.name, args: it.args, client: state.client, clients: clients() }); return; }
          const left = end - Date.now(); if (left <= 0) { send(res, 200, { clients: clients() }); return; }
          await change(Math.min(left, 5000));
        }
      }
      const m = /^\/commands\/([\w-]+)(\/result)?$/.exec(url.pathname); const it = m && state.items.get(m[1]);
      if (!it) { send(res, 404, { error: 'Unknown path' }); return; }
      if (req.method === 'POST' && m[2]) {
        const got = await bodyOf(req, MAX_BODY);
        state.seen = Date.now(); settle(it, { state: 'done', ok: !!got.ok, result: got.result, error: got.error }); send(res, 200, { id: m[1], state: 'done' }); return;
      }
      if (req.method === 'GET' && !m[2]) { if (it.state === 'running' && wait) await change(wait); send(res, 200, { id: m[1], name: it.name, state: it.state }); return; }
      send(res, 404, { error: 'Unknown path' });
    } catch (err) { if (!err.status) throw err; send(res, err.status, { error: err.message }); }
  }

  /** Opens the app with a new one-time link, and waits until the person has said yes there. @returns {Promise<{ok: boolean, text: string}>} */
  async function open(wait = 110000, signal = null) {
    if (connected()) return { ok: true, text: 'The app is already open and connected.' };
    await listen(); removePages();
    state.code = secret(); state.until = Date.now() + CODE_MS; state.token = ''; state.catalog = null; loseRunning();
    let link = `${app.url}#/hantera/bryggan?port=${state.port}&kod=${state.code}`;
    if (app.origin === 'null') {
      // On a Mac without symbolic links in the path (as /var is one): Safari compares the folders as they really are.
      let real = ''; if (process.platform === 'darwin') { try { real = fs.realpathSync(fileURLToPath(app.url)); link = pathToFileURL(real).href + link.slice(link.indexOf('#')); } catch (_err) { /* no such file: the browser says so */ } }
      // A system that is handed a file's address drops what stands after #: a page of one line goes there, removed again soon.
      const write = (file) => fs.writeFileSync(file, `<!DOCTYPE html><meta charset="utf-8"><title>Dataspatium</title><script>location.replace(${JSON.stringify(link).replace(/</g, '\\u003c')})</script>`, { mode: 0o600, flag: 'wx' });
      let page = '';
      // Safari lets a page in a folder go only to pages of the same folder, so on a Mac it is put beside the app's own page when it may be.
      if (real) {
        const folder = path.dirname(real); const beside = path.join(folder, `dataspatium-${crypto.randomBytes(6).toString('hex')}.html`);
        try {
          // Left by one that was ended without a chance to tidy.
          for (const name of fs.readdirSync(folder)) if (/^dataspatium-[0-9a-f]{12}\.html$/.test(name) && Date.now() - fs.statSync(path.join(folder, name)).mtimeMs > CODE_MS) fs.rmSync(path.join(folder, name), { force: true });
          write(beside); page = beside; state.pages.add(page);
        } catch (_err) { /* a folder nobody may write in */ }
      }
      if (!page) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dataspatium-')); state.pages.add(dir); page = path.join(dir, 'dataspatium.html'); write(page); }
      link = pathToFileURL(page).href;
      setTimeout(removePages, CODE_MS).unref();
    }
    try { await (options.openAddress || openAddress)(link); } catch (_err) { state.code = ''; removePages(); return { ok: false, text: `The browser could not be opened on this computer. The app's address in the extension's settings is ${app.url}` }; }
    const end = Date.now() + wait;
    while (!connected() && Date.now() < end && !(signal && signal.aborted)) await change(Math.min(1000, end - Date.now()));
    return connected() ? { ok: true, text: `The app is open and connected, with ${state.catalog.length} commands. Call list_commands to see them.` }
      : { ok: false, text: 'The app was opened in the browser, but the person has not said yes there yet. Ask them to look at the browser, then call open_app again.' };
  }

  /** What is still in the queue never reaches the app, and what runs is told to stop at its next check. @param {string} id */
  function cancel(id) {
    const it = state.items.get(id); const at = state.queue.indexOf(id);
    if (at >= 0) { state.queue.splice(at, 1); settle(it, { state: 'cancelled', ok: false, error: 'Stopped before it ran' }); } else if (it && it.state === 'running') { it.state = 'cancelling'; wake(); }
  }
  /** Waits until a command is done, or for `ms`; `stop` is true for the call that started it, which stops it when it is taken back. */
  async function settled(id, ms, signal, stop = false) {
    const it = state.items.get(id); const end = Date.now() + ms; const done = () => it.state === 'done' || it.state === 'cancelled';
    while (!done() && Date.now() < end && !signal.aborted) {
      if (it.state === 'queued' && !connected()) { cancel(id); it.error = 'The app was closed or remote control was turned off'; break; }
      await change(Math.max(1, Math.min(1000, end - Date.now())));
    }
    if (stop && signal.aborted && !done()) cancel(id);
    return done() ? { ok: it.ok, result: it.result, error: it.error, done: true } : { ok: true, done: false, result: { run: id, state: it.state === 'cancelling' ? 'stopping' : it.state, message: connected() ? RUNNING : SILENT } };
  }
  /** Puts a command in the queue and waits for the app's answer, or gives the number of the run when it takes long. @param {string} name @param {any} args @param {{aborted: boolean}} [signal] */
  async function run(name, args, signal = { aborted: false }) {
    if (!connected()) return { ok: false, error: 'The app is not connected. Call open_app first; the person then says yes in the browser.' };
    if (state.queue.length >= MAX_QUEUE) return { ok: false, error: 'The queue is full' };
    const id = `c${++state.seq}-${crypto.randomBytes(4).toString('hex')}`;
    state.items.set(id, { name, args, state: 'queued', ok: false, result: null, error: '', at: Date.now() }); state.queue.push(id); wake();
    return settled(id, options.callMs || CALL_MS, signal, true);
  }
  /** The answer of a run, by its number. @param {string} id @param {{aborted: boolean}} signal */
  async function read(id, signal) { return state.items.has(id) ? settled(id, options.callMs || CALL_MS, signal) : { ok: false, error: NO_RUN }; }
  /** @param {string} id @param {{aborted: boolean}} signal */
  async function stop(id, signal) {
    if (!state.items.has(id)) return { ok: false, error: NO_RUN };
    cancel(id); const out = await settled(id, options.callMs || STOP_MS, signal);
    const said = !out.done ? ['stopping', 'The app stops it as soon as what it is doing is whole. Call read_run to see how it ended.'] : out.ok ? ['finished', 'The command was done before it could be stopped. Call read_run for its answer.'] : ['stopped', String(out.error || '')];
    return { ok: true, result: { run: id, state: said[0], message: said[1] } };
  }
  function close() { removePages(); if (state.server) { state.server.closeAllConnections(); state.server.close(); state.server = null; } }
  return { app, state, connected, open, run, read, stop, wake, close };
}

const TOOLS = [
  { name: 'open_app', title: 'Open Dataspatium', description: 'Opens Dataspatium in the person\'s browser and connects this chat with it. Call it first. The person has to say yes in the browser, so tell them to look there.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  { name: 'list_commands', title: 'List the commands', description: 'The commands of the app: without names, each command with a line on what it does; with names, the arguments of those commands as a JSON schema. Read the schema before you run a command.', inputSchema: { type: 'object', properties: { names: { type: 'array', items: { type: 'string' }, description: 'the commands to describe in full' } } }, annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'run_command', title: 'Run a command', description: 'Runs one of the app\'s commands and answers what the app answered. Read with list_datasets, describe_dataset and read_rows before changing anything. A command that changes something waits until the person has approved it in the app.', inputSchema: { type: 'object', properties: { command: { type: 'string', description: 'the name, from list_commands' }, arguments: { type: 'object', description: 'its arguments, after its schema' } }, required: ['command'] }, annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false } },
  { name: 'read_run', title: 'Read a long run', description: 'The answer of a command that took long, by the number of its run. It waits a while for the answer, and says so when the command still runs.', inputSchema: { type: 'object', properties: { run: { type: 'string', description: 'the number of the run, as run_command gave it' } }, required: ['run'] }, annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'stop_run', title: 'Stop a run', description: 'Stops a command that still runs or waits, by the number of its run. A change is made whole or not at all; the steps of a plan or a flow that were done stay, and the answer names them.', inputSchema: { type: 'object', properties: { run: { type: 'string', description: 'the number of the run, as run_command gave it' } }, required: ['run'] }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
];

/** The answer of a command as MCP content: a picture ({image: {mime_type, base64, …}}) is a picture and the rest text. */
function contentOf(out) {
  const text = (value, isError) => ({ content: [{ type: 'text', text: JSON.stringify(value === undefined ? null : value) }], isError });
  const image = out.ok && out.result && typeof out.result === 'object' ? out.result.image : null;
  if (!image || typeof image !== 'object' || !('base64' in image)) return out.ok ? text(out.result, false) : text({ error: out.error }, true);
  const { base64, ...rest } = image; const data = String(base64 || ''); const start = Object.hasOwn(PICTURES, image.mime_type) ? PICTURES[image.mime_type] : '';
  if (data.length > MAX_PICTURE) return text({ error: `The picture is too large for an answer: ${data.length} characters in base64, and at most ${MAX_PICTURE} fit. Ask for a smaller one.` }, true);
  if (!start || !data.startsWith(start) || data.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return text({ error: 'The app\'s answer has a picture that cannot be read' }, true);
  return { content: [{ type: 'image', data, mimeType: image.mime_type }, ...text({ ...out.result, image: rest }, false).content], isError: false };
}

/** MCP over the standard streams, one JSON-RPC message a line. */
function createMcp(bridge, write) {
  const running = new Map();
  const text = (value, isError = false) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value === undefined ? null : value) }], isError });

  async function call(params, signal) {
    const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
    if (params.name === 'open_app') { const out = await bridge.open(undefined, signal); return text(out.text, !out.ok); }
    if (params.name === 'list_commands') {
      if (!bridge.connected()) return text('The app is not connected. Call open_app first.', true);
      const names = Array.isArray(args.names) ? args.names.map(String) : [];
      if (names.length) return text(bridge.state.catalog.filter((c) => names.includes(c.name)));
      return text(bridge.state.catalog.map((c) => `${c.name}${c.writes ? ' (changes something: approved by the person)' : ''}: ${String(c.description || '').split(/(?<=\.)\s/)[0]}`).join('\n'));
    }
    if (params.name === 'run_command') { const out = await bridge.run(String(args.command || ''), args.arguments && typeof args.arguments === 'object' ? args.arguments : {}, signal); return contentOf(out); }
    if (params.name === 'read_run') return contentOf(await bridge.read(String(args.run || ''), signal));
    if (params.name === 'stop_run') return contentOf(await bridge.stop(String(args.run || ''), signal));
    return null;
  }
  /** @param {any} msg */
  async function handle(msg) {
    const { id, method } = msg; const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
    const reply = (body) => write(Object.assign({ jsonrpc: '2.0', id }, body));
    if (id === undefined || id === null) { if (method === 'notifications/cancelled') { const s = running.get(JSON.stringify(params.requestId)); if (s) { s.aborted = true; bridge.wake(); } } return; }
    if (method === undefined) return;
    if (method === 'initialize') {
      const who = params.clientInfo || {}; bridge.state.client = { name: clean(who.title || who.name) || 'MCP', version: clean(who.version), session: crypto.randomBytes(8).toString('hex') };
      reply({ result: { protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0], capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'dataspatium', title: 'Dataspatium', version: VERSION }, instructions: 'Dataspatium is an app for data, maps and building models that runs in the person\'s browser. Call open_app, then list_commands, then run_command. A command that takes long answers with the number of its run: read_run gives its answer later, and stop_run stops it.' } });
    } else if (method === 'ping') reply({ result: {} });
    else if (method === 'tools/list') reply({ result: { tools: TOOLS } });
    else if (method === 'tools/call') {
      const key = JSON.stringify(id); const signal = { aborted: false }; running.set(key, signal);
      // The person may need a while to answer in the app: a sign of life now and then, when the chat asked for it.
      const token = params._meta && params._meta.progressToken; let n = 0;
      const beat = token === undefined ? null : setInterval(() => write({ jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: token, progress: ++n, message: 'Waiting for the app' } }), 10000);
      try { const out = await call(params, signal); if (!signal.aborted) reply(out ? { result: out } : { error: { code: -32602, message: 'Unknown tool: ' + params.name } }); } finally { if (beat) clearInterval(beat); running.delete(key); }
    } else reply({ error: { code: -32601, message: 'Method not found: ' + method } });
  }
  return { handle };
}

/** @param {{openAddress?: (address: string) => Promise<any>, callMs?: number}} [options] what tools/build_extension.py puts in place of the browser */
function main(options = {}) {
  let bridge;
  try { bridge = createBridge({ app: process.env.DATASPATIUM_APP, ...options }); } catch (_err) { process.stderr.write('The app\'s address in the settings is not an address or a path.\n'); process.exit(1); }
  const mcp = createMcp(bridge, (msg) => process.stdout.write(JSON.stringify(msg) + '\n'));
  const end = () => { bridge.close(); process.exit(0); };
  let rest = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (part) => {
    const lines = (rest + part).split('\n'); rest = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      let msg; try { msg = JSON.parse(line); } catch (_err) { process.stdout.write('{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}\n'); continue; }
      for (const m of Array.isArray(msg) ? msg : [msg]) if (m && typeof m === 'object') mcp.handle(m).catch(() => { if (m.id !== undefined) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, error: { code: -32603, message: 'The extension failed' } }) + '\n'); });
    }
  });
  process.stdin.on('end', end); process.on('SIGTERM', end); process.on('SIGINT', end);
}

module.exports = { main, appOf, TOOLS };
if (require.main === module) main();
