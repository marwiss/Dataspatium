// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Styrning utifrån (decision F30 a, the third layer): programs on the computer run the app's commands through the bridge. The
 * page cannot listen, so it polls the bridge for queued commands (GET /commands/next), runs each through data/commands under the
 * app's own rules and posts the answer back (POST /commands/<id>/result); each is written in the log of what an AI does (data/ai-log); first it tells the bridge which commands exist
 * (POST /commands/catalog), so that the CLI and the MCP server (tools/dataspatium.py) can list them; the catalog holds the commands the
 * tier in effect shows (platform/tier) and is sent again when the tier changes, and a command the tier hides is refused like any
 * other answer (data/commands). Off at every start: the switch
 * lives in the session, turning it on asks the person once, a yes to the internet question that is not remembered holds for the
 * steering's own calls to that bridge until the switch goes off and for no other call, and a no turns the switch off (J174); the bridge must have been started with --allow-commands, and a command
 * that changes something is approved in the app's own dialog each time, like the AI's. A program can cancel what it queued
 * (POST /commands/<id>/cancel on the bridge, decision F37 b): a queued command never reaches the page, and a running one is watched
 * (GET /commands/<id>) and stopped at its next check, as a plan between its steps. Nothing here runs code from outside: a
 * command is looked up by name and checked against its schema.
 *
 * The bridge is one way there. The other is the relay on the person's own server (api/relay, P-2963), given as `via` when the control goes on,
 * for a chat that cannot reach this device; one at a time. There each connection is asked about once before it runs anything, also
 * reading, since what it reads leaves the device by the server.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/remote', ['api/bridge', 'platform/tier', 'platform/text'], (bridge, tier, { atWord }) => {
    /** The longest name of a program that is told whole. */ const NAME = 100;
    /** data/commands, which loads with the group 'flows' (src/boot.js) when the switch goes on and a bridge answers. */
    const commandsOf = () => D.ensure(['flows'], () => D.require('data/commands'));
    /** The answer when what the command did is saved, or with word that it is being saved (P-3074). @param {any} out @param {any} commands @param {string} name @param {AbortSignal} signal */
    const kept = (out, commands, name, signal) => D.require('data/outside-save').after(out, { writes: !!(commands.get(name) || {}).writes, signal });
    const WAIT = 20;
    const PAUSE = 500;
    const CANCEL_POLL = 1000;
    /** The bridge as the way there. */
    const BRIDGE = { way: 'bridge', isConnected: () => bridge.isConnected(), info: (/** @type {any} */ o) => bridge.info(true, o), call: (/** @type {string} */ path, /** @type {any} */ body, /** @type {any} */ o) => bridge.call(path, body, o) };
    /** The way in use. @type {any} */
    let at = BRIDGE;
    /** What the person answered to each connection of a relay, while the switch is on. @type {Map<string, boolean>} */
    let answered = new Map();
    /** The end of the last relay, told before another goes on: it would otherwise look as if another tab were at it. @type {Promise<any>} */
    let ending = Promise.resolve();
    const state = { on: false, connected: false, reason: '', error: '', running: '', count: 0, clients: /** @type {string[]} */ ([]), way: 'bridge', name: '', away: false };
    const listeners = new Set();
    /** @type {{confirm?: () => Promise<boolean>, approve?: (cmd: any, args: any, options: any) => Promise<boolean>, picture?: (what: any) => Promise<boolean>, joined?: (name: string) => void, ended?: (text: string) => void, connect?: (what: {name: string, server: string, signal: AbortSignal}) => Promise<boolean>, log?: (text: string, kind?: string) => void}|null} */
    let asker = null;
    let loop = null;
    let controller = null;
    /** Stands for the steering while the switch is on: the object a one-time yes is kept with (platform/consent, openView); a new one each time it goes on. */
    let open = {};
    const t = (k, p) => D.t(k, p);
    let stops = /** @type {any} */ (null);
    /** Who a queued command is from, for the log: what the program says of itself, which proves nothing. @param {any} next */
    const from = (next) => { const c = next && next.client; const of = (/** @type {any} */ v) => atWord(v || '', NAME); return { way: at.way, name: of(c && typeof c === 'object' ? c.name : c), version: of(c && c.version) }; };

    function notify() { for (const fn of Array.from(listeners)) { try { fn(status()); } catch (err) { console.error('[remote] listener failed', err); } } }
    /** @param {(s: any) => void} fn */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    /** The shell gives the dialogs: the confirmation when the switch goes on, the approval of a writing command, the log. */
    function setAsker(fn) { asker = fn || null; }
    function status() { return Object.assign({}, state); }
    /** How the control by the person's server stands, in words; '' when it is off and nothing is to be said of it. @param {any} s what `status` gave */
    function relayText(s) {
      if (s.on) return t(!s.connected ? 'relay.state.waiting' : s.away ? 'relay.state.away' : 'relay.state.connected', { server: s.name, n: s.count });
      return ['other', 'signin', 'refused', 'closed', 'denied', 'error'].includes(s.reason) ? t('relay.state.' + s.reason, { server: s.name, error: s.error }) : '';
    }
    const sleep = (ms, signal) => new Promise((resolve) => { if (signal.aborted) { resolve(); return; } const timer = setTimeout(resolve, ms); signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true }); });

    /**
     * Turns the control on (after the person's confirmation, unless they have just given it) or off. @param {boolean} on @param {{asked?: boolean, openView?: object, via?: any}} [options] `via`: another way than the bridge (api/relay `transport`) @returns {Promise<boolean>} the state afterwards
     */
    async function setOn(on, options = {}) {
      if (on && !state.on) {
        if (!options.asked && asker && asker.confirm && !(await asker.confirm())) return false;
        if (options.via) await ending;
        at = options.via || BRIDGE; answered = new Map(); state.way = at.way; state.name = at.name || ''; state.away = false; if (at !== BRIDGE) follow(at);
        state.on = true; state.count = 0; state.error = ''; state.reason = ''; open = options.openView || {};
        notify();
        start();
      } else if (!on && state.on) {
        state.on = false;
        stop();
        notify();
      }
      return state.on;
    }
    function stop() {
      if (controller) controller.abort();
      // The relay is told that this tab is gone, after the answer to what was under way when that comes soon.
      if (at !== BRIDGE && !state.on) { const way = at; const going = state.running ? loop : null; ending = (going ? Promise.race([going, sleep(way.tuning.last, new AbortController().signal)]).then(() => way.end()) : way.end()).catch((/** @type {any} */ err) => D.log('remote', 'the end', err)); }
      controller = null; loop = null; state.away = false;
      state.connected = false; state.running = ''; state.clients = [];
    }
    /** Who asks, as the bridge passes on what the program says of itself. `session` tells one connection from another of the same name; empty when the bridge gives none. @param {any} c @returns {{name: string, version: string, session: string}} */
    const clientOf = (c) => ({ name: atWord((c && c.name) || '', NAME), version: String((c && c.version) || '').slice(0, 60), session: String((c && c.session) || '').slice(0, 60) });
    /** The programs that have connected to the bridge's MCP server, as it tells them with every answer; a new one is said. @param {any} list */
    function heard(list) {
      const now = (Array.isArray(list) ? list : []).map((x) => atWord(x, NAME)); if (now.join('\n') === state.clients.join('\n')) return;
      const fresh = now.filter((x) => !state.clients.includes(x)); state.clients = now; notify();
      for (const name of fresh) { if (asker && asker.log) asker.log(t('remote.joined', { name }), 'warn'); if (asker && asker.joined) asker.joined(name); }
    }
    /** A relay that is away for a while, or has ended: signed out of, or the page left. @param {any} way */
    function follow(way) {
      const leave = way.subscribe(() => {
        if (at !== way || !state.on) { leave(); return; }
        if (way.isConnected()) { if (state.away !== way.away()) { state.away = way.away(); notify(); } return; }
        leave(); state.on = false; state.reason = way.ended() || 'error'; stop(); notify();
      });
    }
    /** Whether the person lets this connection run commands: asked once for each while the switch is on. The server gives the id; the name is the program's own word. @param {any} way @param {any} client @param {AbortSignal} signal */
    async function admitted(way, client, signal) {
      const mine = answered; if (client.session && mine.has(client.session)) return mine.get(client.session);
      const yes = !!(asker && asker.connect) && (await asker.connect({ name: client.name, server: way.name, signal })) === true && !signal.aborted;
      // A question that went away with the command was not answered.
      if (client.session && !signal.aborted) mine.set(client.session, yes);
      if (yes && client.name && !state.clients.includes(client.name)) { state.clients = state.clients.concat(client.name); notify(); }
      return yes;
    }
    /** What a one-time yes to the internet question is kept with while the switch is on. */
    function view() { return open; }
    /** Starts polling when the switch is on and a bridge is connected; a bridge without --allow-commands is told. */
    function start() {
      if (loop || !state.on) return;
      if (!at.isConnected()) { state.reason = 'bridge'; state.connected = false; notify(); return; }
      const way = at; const mine = controller = new AbortController();
      const signal = mine.signal;
      const mineOpen = open; const asSteering = { openView: open, wanted: () => !signal.aborted, ...(way === BRIDGE ? {} : { signal }) };
      const call = (/** @type {string} */ path, /** @type {any} */ body, waits = false) => way.call(path, body, waits ? Object.assign({ waits }, asSteering) : asSteering);
      loop = (async () => {
        try {
          const info = await way.info(asSteering);
          if (!info || !info.commands) { state.reason = 'flag'; state.connected = false; notify(); return; }
          const commands = await commandsOf();
          // Stop (data/ai-log) turns the steering off, not only the command under way.
          if (!stops) stops = D.require('data/ai-log').onStop(() => { void setOn(false); });
          await call('/commands/catalog', { commands: commands.list() });
          state.connected = true; state.reason = ''; state.error = ''; notify();
          while (!signal.aborted) {
            const next = await call('/commands/next?wait=' + WAIT, undefined, true);
            if (signal.aborted) break;
            if (next && way === BRIDGE) heard(next.clients);
            if (!next || !next.id) { await sleep(PAUSE, signal); continue; }
            const name = String(next.name || '');
            const id = encodeURIComponent(String(next.id));
            state.running = name; state.count++; notify();
            // The command's own signal: the switch going off stops it, and so does a cancel from the program that queued it, which
            // the bridge shows as the state cancelling while the command runs.
            const own = new AbortController();
            const onAbort = () => own.abort();
            signal.addEventListener('abort', onAbort, { once: true });
            let running = true;
            (async () => {
              while (running && !own.signal.aborted) {
                let st = null;
                try { st = await call('/commands/' + id + '?wait=' + WAIT, undefined, true); } catch (_e) { st = null; }
                if (!running) break;
                if (st && (st.state === 'cancelling' || st.state === 'cancelled')) { own.abort(); break; }
                await sleep(CANCEL_POLL, own.signal);
              }
            })();
            // The bridge cannot tell the person's command line from an AI over MCP, so both are held to what an AI may do. A picture goes in
            // the answer after the person's yes to the program that asked (data/picture-answers): this connection, while the switch is on.
            const client = clientOf(next.client);
            const letIn = way === BRIDGE || await admitted(way, client, own.signal);
            const out = !letIn ? { ok: false, error: t('relay.err.no') } : await kept(await commands.run(name, next.args, { approve: (cmd, args) => (asker && asker.approve ? asker.approve(cmd, args, { source: way.way, client, server: way.name || '', signal: own.signal }) : Promise.resolve(false)), signal: own.signal, ai: true, who: JSON.stringify([way.way, way.name || '', client.session || client.name]), by: from(next),
              pictures: { view: open, session: client.session, to: client.name, ask: (what) => (asker && asker.picture ? asker.picture(what) : Promise.resolve(false)) } }), commands, name, own.signal);
            running = false; signal.removeEventListener('abort', onAbort);
            // Stopped or turned off meanwhile: the one who asked is told so all the same, or a long run (read_run) would look as if it went on.
            if (signal.aborted) { await way.call('/commands/' + id + '/result', { ok: out.ok, result: out.ok ? out.result : null, error: out.ok ? null : `${out.error || ''} ${t('remote.stopped.person')}`.trim() }, { openView: mineOpen, last: true }).catch((err) => D.log('remote', 'the last answer', err)); break; }
            state.running = ''; notify();
            await call('/commands/' + id + '/result', { ok: out.ok, result: out.ok ? out.result : null, error: out.ok ? null : String(out.error || '') });
          }
        } catch (err) {
          if (signal.aborted) return;
          state.error = String((err && err.message) || err);
          // Refused: the steering is off, and is said to be, rather than waiting for a bridge it may not ask.
          if (err && err.name === 'ConsentError') { state.on = false; state.reason = 'denied'; if (asker && asker.log) asker.log(t(way === BRIDGE ? 'remote.state.denied' : 'relay.state.denied', { server: way.name }), 'warn'); if (way !== BRIDGE) ending = way.end(); } else if (way !== BRIDGE) { state.on = false; state.reason = (err && err.reason) || 'error'; if (asker && asker.ended) asker.ended(t('relay.ended', { reason: state.error })); ending = way.end(); } else state.reason = 'error';
        } finally {
          // Turned off, and perhaps on again: what goes on now is another loop's.
          if (controller === mine) { controller = null; loop = null; state.connected = false; state.running = ''; notify(); }
        }
      })();
    }
    // The tier changes while the bridge listens: the programs see the commands it now holds.
    tier.subscribe(() => { if (state.connected) commandsOf().then((commands) => { const mine = open; if (state.connected) return at.call('/commands/catalog', { commands: commands.list() }, { openView: mine, wanted: () => state.on && open === mine }); return null; }).catch((err) => D.log('remote', 'catalog', err)); });
    // The bridge connects or goes away while the switch is on: follow it.
    bridge.subscribe(() => {
      if (!state.on || at !== BRIDGE) return;
      if (bridge.isConnected()) { if (!loop) start(); } else { stop(); state.reason = 'bridge'; notify(); }
    });
    return { WAIT, PAUSE, CANCEL_POLL, clientOf, status, relayText, subscribe, setAsker, setOn, view, start, stop };
  });
})();
