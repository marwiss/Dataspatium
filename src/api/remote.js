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
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/remote', ['api/bridge', 'platform/tier'], (bridge, tier) => {
    /** data/commands, which loads with the group 'flows' (src/boot.js) when the switch goes on and a bridge answers. */
    const commandsOf = () => D.ensure(['flows'], () => D.require('data/commands'));
    const WAIT = 20;
    const PAUSE = 500;
    const CANCEL_POLL = 1000;
    const state = { on: false, connected: false, reason: '', error: '', running: '', count: 0, clients: /** @type {string[]} */ ([]) };
    const listeners = new Set();
    /** @type {{confirm?: () => Promise<boolean>, approve?: (cmd: any, args: any, options: any) => Promise<boolean>, picture?: (what: any) => Promise<boolean>, joined?: (name: string) => void, log?: (text: string, kind?: string) => void}|null} */
    let asker = null;
    let loop = null;
    let controller = null;
    /** Stands for the steering while the switch is on: the object a one-time yes is kept with (platform/consent, openView); a new one each time it goes on. */
    let open = {};
    const t = (k, p) => D.t(k, p);
    let stops = /** @type {any} */ (null);
    /** Who a queued command is from, for the log: what the program says of itself, which proves nothing. @param {any} next */
    const from = (next) => { const c = next && next.client; const of = (/** @type {any} */ v) => String(v || '').slice(0, 60); return { way: 'bridge', name: of(c && typeof c === 'object' ? c.name : c), version: of(c && c.version) }; };

    function notify() { for (const fn of Array.from(listeners)) { try { fn(status()); } catch (err) { console.error('[remote] listener failed', err); } } }
    /** @param {(s: any) => void} fn */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    /** The shell gives the dialogs: the confirmation when the switch goes on, the approval of a writing command, the log. */
    function setAsker(fn) { asker = fn || null; }
    function status() { return Object.assign({}, state); }
    const sleep = (ms, signal) => new Promise((resolve) => { if (signal.aborted) { resolve(); return; } const timer = setTimeout(resolve, ms); signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true }); });

    /**
     * Turns the control on (after the person's confirmation, unless they have just given it) or off. @param {boolean} on @param {{asked?: boolean, openView?: object}} [options] @returns {Promise<boolean>} the state afterwards
     */
    async function setOn(on, options = {}) {
      if (on && !state.on) {
        if (!options.asked && asker && asker.confirm && !(await asker.confirm())) return false;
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
      controller = null; loop = null;
      state.connected = false; state.running = ''; state.clients = [];
    }
    /** Who asks, as the bridge passes on what the program says of itself. `session` tells one connection from another of the same name; empty when the bridge gives none. @param {any} c @returns {{name: string, version: string, session: string}} */
    const clientOf = (c) => ({ name: String((c && c.name) || '').slice(0, 60), version: String((c && c.version) || '').slice(0, 60), session: String((c && c.session) || '').slice(0, 60) });
    /** The programs that have connected to the bridge's MCP server, as it tells them with every answer; a new one is said. @param {any} list */
    function heard(list) {
      const now = (Array.isArray(list) ? list : []).map((x) => String(x).slice(0, 60)); if (now.join('\n') === state.clients.join('\n')) return;
      const fresh = now.filter((x) => !state.clients.includes(x)); state.clients = now; notify();
      for (const name of fresh) { if (asker && asker.log) asker.log(t('remote.joined', { name }), 'warn'); if (asker && asker.joined) asker.joined(name); }
    }
    /** What a one-time yes to the internet question is kept with while the switch is on. */
    function view() { return open; }
    /** Starts polling when the switch is on and a bridge is connected; a bridge without --allow-commands is told. */
    function start() {
      if (loop || !state.on) return;
      if (!bridge.isConnected()) { state.reason = 'bridge'; state.connected = false; notify(); return; }
      const mine = controller = new AbortController();
      const signal = mine.signal;
      const mineOpen = open; const asSteering = { openView: open, wanted: () => !signal.aborted };
      const call = (/** @type {string} */ path, /** @type {any} */ body, waits = false) => bridge.call(path, body, waits ? Object.assign({ waits }, asSteering) : asSteering);
      loop = (async () => {
        try {
          const info = await bridge.info(true, asSteering);
          if (!info || !info.commands) { state.reason = 'flag'; state.connected = false; notify(); return; }
          const commands = await commandsOf();
          // Stop (data/ai-log) turns the steering off, not only the command under way.
          if (!stops) stops = D.require('data/ai-log').onStop(() => { void setOn(false); });
          await call('/commands/catalog', { commands: commands.list() });
          state.connected = true; state.reason = ''; state.error = ''; notify();
          while (!signal.aborted) {
            const next = await call('/commands/next?wait=' + WAIT, undefined, true);
            if (signal.aborted) break;
            if (next) heard(next.clients);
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
            const out = await commands.run(name, next.args, { approve: (cmd, args) => (asker && asker.approve ? asker.approve(cmd, args, { source: 'bridge', client, signal: own.signal }) : Promise.resolve(false)), signal: own.signal, ai: true, by: from(next),
              pictures: { view: open, session: client.session, to: client.name, ask: (what) => (asker && asker.picture ? asker.picture(what) : Promise.resolve(false)) } });
            running = false; signal.removeEventListener('abort', onAbort);
            // Stopped or turned off meanwhile: the one who asked is told so all the same, or a long run (read_run) would look as if it went on.
            if (signal.aborted) { await bridge.call('/commands/' + id + '/result', { ok: out.ok, result: out.ok ? out.result : null, error: out.ok ? null : `${out.error || ''} ${t('remote.stopped.person')}`.trim() }, { openView: mineOpen, last: true }).catch((err) => D.log('remote', 'the last answer', err)); break; }
            state.running = ''; notify();
            await call('/commands/' + id + '/result', { ok: out.ok, result: out.ok ? out.result : null, error: out.ok ? null : String(out.error || '') });
          }
        } catch (err) {
          if (signal.aborted) return;
          state.error = String((err && err.message) || err);
          // Refused: the steering is off, and is said to be, rather than waiting for a bridge it may not ask.
          if (err && err.name === 'ConsentError') { state.on = false; state.reason = 'denied'; if (asker && asker.log) asker.log(t('remote.state.denied'), 'warn'); } else state.reason = 'error';
        } finally {
          // Turned off, and perhaps on again: what goes on now is another loop's.
          if (controller === mine) { controller = null; loop = null; state.connected = false; state.running = ''; notify(); }
        }
      })();
    }
    // The tier changes while the bridge listens: the programs see the commands it now holds.
    tier.subscribe(() => { if (state.connected) commandsOf().then((commands) => { const mine = open; if (state.connected) return bridge.call('/commands/catalog', { commands: commands.list() }, { openView: mine, wanted: () => state.on && open === mine }); return null; }).catch((err) => D.log('remote', 'catalog', err)); });
    // The bridge connects or goes away while the switch is on: follow it.
    bridge.subscribe(() => {
      if (!state.on) return;
      if (bridge.isConnected()) { if (!loop) start(); } else { stop(); state.reason = 'bridge'; notify(); }
    });
    return { WAIT, PAUSE, CANCEL_POLL, status, subscribe, setAsker, setOn, view, start, stop };
  });
})();
