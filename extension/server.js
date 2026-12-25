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
const CODE_MS = 120000; const PAGE_MS = 60000; const CALL_MS = 300000; const POLL_MS = 25000;
const MAX_BODY = 64 * 1024 * 1024; const MAX_QUEUE = 100;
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
  const state = { server: null, port: 0, token: '', code: '', until: 0, catalog: null, seen: 0, queue: [], items: new Map(), seq: 0, client: { name: '', version: '' }, pages: new Set(), waiters: new Set() };
  const wake = () => { for (const fn of [...state.waiters]) fn(); };
  /** Until something changes, or for `ms`. */
  const change = (ms) => new Promise((resolve) => { const done = () => { clearTimeout(timer); state.waiters.delete(done); resolve(); }; const timer = setTimeout(done, ms); state.waiters.add(done); });
  const connected = () => state.catalog !== null && Date.now() - state.seen < PAGE_MS;
  const clients = () => (state.client.name ? [state.client.name] : []);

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
        const end = Date.now() + wait; let gone = false; res.on('close', () => { if (!res.writableEnded) state.seen = 0; gone = true; wake(); }); // the page went: closed or loaded anew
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
        Object.assign(it, { state: 'done', ok: !!got.ok, result: got.result, error: got.error }); state.seen = Date.now(); wake(); send(res, 200, { id: m[1], state: 'done' }); return;
      }
      if (req.method === 'GET' && !m[2]) { if (it.state === 'running' && wait) await change(wait); send(res, 200, { id: m[1], name: it.name, state: it.state }); return; }
      send(res, 404, { error: 'Unknown path' });
    } catch (err) { if (!err.status) throw err; send(res, err.status, { error: err.message }); }
  }

  /** Opens the app with a new one-time link, and waits until the person has said yes there. @returns {Promise<{ok: boolean, text: string}>} */
  async function open(wait = 110000, signal = null) {
    if (connected()) return { ok: true, text: 'The app is already open and connected.' };
    await listen(); removePages();
    state.code = secret(); state.until = Date.now() + CODE_MS; state.token = ''; state.catalog = null;
    let link = `${app.url}#/hantera/bryggan?port=${state.port}&kod=${state.code}`;
    if (app.origin === 'null') {
      // A system that is handed a file's address drops what stands after #: a page of one line goes there, removed again soon.
      const write = (file) => fs.writeFileSync(file, `<!DOCTYPE html><meta charset="utf-8"><title>Dataspatium</title><script>location.replace(${JSON.stringify(link).replace(/</g, '\\u003c')})</script>`, { mode: 0o600, flag: 'wx' });
      let page = '';
      // Safari lets a page in a folder go only to pages of the same folder, so on a Mac it is put beside the app's own page when it may be.
      if (process.platform === 'darwin') { const beside = path.join(path.dirname(fileURLToPath(app.url)), `.dataspatium-${crypto.randomBytes(6).toString('hex')}.html`); try { write(beside); page = beside; state.pages.add(page); } catch (_err) { /* a folder nobody may write in */ } }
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

  /** Puts a command in the queue and waits for the app's answer. @param {string} name @param {any} args @param {{aborted: boolean}} [signal] */
  async function run(name, args, signal = { aborted: false }) {
    if (!connected()) return { ok: false, error: 'The app is not connected. Call open_app first; the person then says yes in the browser.' };
    if (state.queue.length >= MAX_QUEUE) return { ok: false, error: 'The queue is full' };
    const id = `c${++state.seq}-${crypto.randomBytes(4).toString('hex')}`;
    const it = { name, args, state: 'queued', ok: false, result: null, error: '' };
    state.items.set(id, it); state.queue.push(id); wake();
    const end = Date.now() + (options.callMs || CALL_MS); let why = '';
    while (it.state !== 'done') {
      why = signal.aborted ? 'Cancelled' : Date.now() >= end ? 'No answer in time: the command waited for the app or for the person\'s approval there, and was cancelled' : !connected() ? 'The app was closed or remote control was turned off' : '';
      if (why) break;
      await change(1000);
    }
    if (why) {
      // Nobody waits any more: what is still in the queue never reaches the app, and what runs is told to stop.
      const at = state.queue.indexOf(id); if (at >= 0) state.queue.splice(at, 1);
      it.state = at >= 0 ? 'cancelled' : 'cancelling'; wake();
    }
    setTimeout(() => state.items.delete(id), 60000).unref();
    return why ? { ok: false, error: why } : { ok: it.ok, result: it.result, error: it.error };
  }
  function close() { removePages(); if (state.server) { state.server.closeAllConnections(); state.server.close(); state.server = null; } }
  return { app, state, connected, open, run, wake, close };
}

const TOOLS = [
  { name: 'open_app', title: 'Open Dataspatium', description: 'Opens Dataspatium in the person\'s browser and connects this chat with it. Call it first. The person has to say yes in the browser, so tell them to look there.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  { name: 'list_commands', title: 'List the commands', description: 'The commands of the app: without names, each command with a line on what it does; with names, the arguments of those commands as a JSON schema. Read the schema before you run a command.', inputSchema: { type: 'object', properties: { names: { type: 'array', items: { type: 'string' }, description: 'the commands to describe in full' } } }, annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'run_command', title: 'Run a command', description: 'Runs one of the app\'s commands and answers what the app answered. Read with list_datasets, describe_dataset and read_rows before changing anything. A command that changes something waits until the person has approved it in the app.', inputSchema: { type: 'object', properties: { command: { type: 'string', description: 'the name, from list_commands' }, arguments: { type: 'object', description: 'its arguments, after its schema' } }, required: ['command'] }, annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false } },
];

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
    if (params.name === 'run_command') { const out = await bridge.run(String(args.command || ''), args.arguments && typeof args.arguments === 'object' ? args.arguments : {}, signal); return out.ok ? text(out.result) : text({ error: out.error }, true); }
    return null;
  }
  /** @param {any} msg */
  async function handle(msg) {
    const { id, method } = msg; const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
    const reply = (body) => write(Object.assign({ jsonrpc: '2.0', id }, body));
    if (id === undefined || id === null) { if (method === 'notifications/cancelled') { const s = running.get(JSON.stringify(params.requestId)); if (s) { s.aborted = true; bridge.wake(); } } return; }
    if (method === undefined) return;
    if (method === 'initialize') {
      const who = params.clientInfo || {}; bridge.state.client = { name: clean(who.title || who.name) || 'MCP', version: clean(who.version) };
      reply({ result: { protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0], capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'dataspatium', title: 'Dataspatium', version: VERSION }, instructions: 'Dataspatium is an app for data, maps and building models that runs in the person\'s browser. Call open_app, then list_commands, then run_command.' } });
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
