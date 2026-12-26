// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Koppla en AI-chatt (P-2834): an AI program on the computer beside the app. The bridge's start file (tools/start-bridge.*) opens the app
 * with a link whose code it gives the token for once; the person is asked here before anything is called, and a yes connects the bridge
 * and turns Styrning utifrån on for the session. The dialog then gives the text to paste into the AI program: the address of the bridge's
 * MCP server and a key that opens that server and nothing else. The key is shown as dots and leaves the app only when it is copied.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/settings/chat', ['ui/base', 'ui/basic', 'ui/overlays', 'api/bridge', 'api/remote'], (base, basic, overlays, bridge, remote) => {
    const { h, t, replace } = base;
    const PROGRAMS = ['claude', 'vscode', 'cursor', 'other'];
    /** The extension for Claude Desktop (extension/), beside the release's ZIP under a name that stays the same. */
    const EXTENSION = 'https://github.com/MarWiss/Dataspatium/releases/latest/download/dataspatium.mcpb';
    const DOTS = '••••••••';

    /** The port and the one-time code of a link from the bridge's window, or null. @param {any} link @returns {{port: number, code: string}|null} */
    function parse(link) {
      const m = /bryggan\?port=(\d{1,5})&kod=([\w-]{16,100})\s*$/.exec(String(link || ''));
      return m && Number(m[1]) > 0 && Number(m[1]) < 65536 ? { port: Number(m[1]), code: m[2] } : null;
    }
    /** What to paste into a program. @param {string} program @param {string} url @param {string} key */
    function textFor(program, url, key) {
      const auth = 'Bearer ' + key;
      const json = (/** @type {any} */ x) => JSON.stringify(x, null, 2);
      if (program === 'claude') return `claude mcp remove dataspatium\nclaude mcp add --transport http dataspatium ${url} --header "Authorization: ${auth}"`;
      if (program === 'vscode') return json({ servers: { dataspatium: { type: 'http', url, headers: { Authorization: auth } } } });
      if (program === 'cursor') return json({ mcpServers: { dataspatium: { url, headers: { Authorization: auth } } } });
      return `${url}\nAuthorization: ${auth}`;
    }
    /** The computer's system, for its start file. @returns {'win'|'mac'|'linux'} */
    function system() { const p = String(navigator.platform || '') + ' ' + navigator.userAgent; return /win/i.test(p) ? 'win' : /mac/i.test(p) ? 'mac' : 'linux'; }

    /**
     * Asks, connects the bridge with the link's code and turns the steering on. @param {any} ctx @param {any} link the link, or what `parse` gave
     * @returns {Promise<boolean>} whether it is connected; false when the person said no
     */
    async function connect(ctx, link) {
      const given = typeof link === 'string' ? parse(link) : link;
      if (!given) throw new Error(t('chat.err.link'));
      if (!(await overlays.dialog.confirm(...D.require('ui/careful').of('chat.offer', { address: '127.0.0.1:' + given.port })))) return false;
      await remote.setOn(false);
      const view = {}; // one yes to the internet question is enough, also when it is not kept
      await bridge.pair(given.port, given.code, { openView: view });
      await remote.setOn(true, { asked: true, openView: view });
      ctx.shell.log(t('remote.on'), 'ok');
      return true;
    }
    /** The app was opened with the link. @param {any} ctx @param {string} link */
    async function fromLink(ctx, link) {
      try { if (await connect(ctx, link)) await open(ctx); } catch (err) {
        ctx.shell.log(String((err && err.message) || err), 'error');
        await open(ctx, String((err && err.message) || err));
      }
    }

    /** The dialog: how to start the bridge while there is none, then the text for the AI program and who has connected. @param {any} ctx @param {string} [error] */
    async function open(ctx, error = '') {
      const state = { program: 'claude', error, chat: /** @type {any} */ (null), asked: false };
      let relay = /** @type {any} */ (null);
      const body = h('div', { class: 'dm-stack', 'data-chat': '' });
      const fail = (/** @type {any} */ err) => { state.error = String((err && err.message) || err); render(); };

      /** @param {boolean} [second] another way stands above it, with the dialog's main button */
      function starting(second = false) {
        const os = system(); const web = /^https?:$/.test(location.protocol);
        const files = os === 'win' ? ['start-bridge.cmd', 'db-bridge.ps1'] : ['start-bridge.sh', 'db_bridge.py'];
        const field = /** @type {any} */ (h('dm-input', { label: t('chat.link'), type: 'password', help: t('chat.link.help'), 'data-chat-link': '' }));
        const go = async () => { state.error = ''; try { if (await connect(ctx, field.value)) render(); } catch (err) { fail(err); } };
        field.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => { if (e.key === 'Enter') void go(); });
        return h('div', { class: 'dm-stack' },
          h('h3', { text: t('chat.program.desktop') }),
          h('p', null, t('chat.extension') + ' ', h('a', { href: EXTENSION, target: '_blank', rel: 'noopener noreferrer', text: 'dataspatium.mcpb' })),
          h('h3', { text: t('chat.others') }),
          h('p', { text: t('chat.start') }),
          web ? h('p', null, t('chat.start.download') + ' ', files.map((f, i) => [i ? ', ' : '', h('a', { href: 'tools/' + f, download: f, text: f })])) : null,
          h('p', { text: t('chat.start.' + os, { file: web ? files[0] : (os === 'win' ? 'tools\\' : 'tools/') + files[0] }) }),
          os === 'win' ? null : h('pre', { class: 'dm-help-code', text: 'sh ' + (web ? '' : 'tools/') + files[0] }),
          h('div', { class: 'dm-row-wrap' }, h('div', { class: 'dm-grow' }, field), basic.button({ label: t('bridge.connect'), title: t('chat.connect.tip'), icon: 'terminal', variant: second ? 'default' : 'primary', 'data-chat-connect': '', onClick: go })));
      }
      function ready() {
        const { url, key } = state.chat;
        const pick = /** @type {any} */ (h('dm-select', { label: t('chat.program'), 'data-chat-program': '' }));
        pick.options = PROGRAMS.map((p) => ({ value: p, label: t('chat.program.' + p) })); pick.value = state.program;
        pick.addEventListener('change', () => { state.program = pick.value; render(); });
        const s = remote.status();
        const who = h('p', { 'data-chat-clients': '', text: s.clients.length ? t('chat.clients', { names: s.clients.join(', ') }) : t('chat.clients.none') });
        // The extension is itself the way in: there is nothing to paste.
        if (!key) return h('div', { class: 'dm-stack' }, h('p', { 'data-chat-extension': '', text: t('chat.extension.on') }), who, h('p', { class: 'dm-help dm-small', text: t('chat.sent') }));
        return h('div', { class: 'dm-stack' },
          pick, h('p', { text: t('chat.paste.' + state.program) }),
          h('pre', { class: 'dm-help-code dm-wrap-anywhere', 'data-chat-text': '', text: textFor(state.program, url, DOTS) }),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('chat.copy'), title: t('chat.copy.tip'), icon: 'copy', variant: 'primary', 'data-chat-copy': '', onClick: async () => {
            try { await D.require('platform/files').copyText(textFor(state.program, url, key)); overlays.toast.show(t('chat.copied'), { kind: 'ok' }); } catch (err) { fail(err); }
          } })),
          h('p', { class: 'dm-help dm-small', text: t('chat.key') }),
          who,
          h('p', { class: 'dm-help dm-small', text: t('chat.sent') }));
      }
      // By the person's own server, for a tablet or a phone; first where the finger is the pointer.
      const byServer = () => (relay ? relay.part(ctx, render, fail, !touch) : null); const touch = matchMedia('(pointer: coarse)').matches;
      function render() {
        const s = remote.status(); const on = s.way !== 'relay' && bridge.isConnected() && s.on && s.reason !== 'flag';
        // The key is asked for once the steering stands, and forgotten with it.
        if (!on) { state.chat = null; state.asked = false; } else if (!state.asked) { state.asked = true; bridge.chat({ openView: remote.view() }).then((got) => { state.chat = got; render(); }, fail); }
        const focused = body.contains(document.activeElement); const part = byServer(); const first = touch || (s.on && s.way === 'relay');
        replace(body,
          first ? part : null,
          state.error ? h('p', { class: 'dm-error', role: 'alert', 'data-chat-error': '', text: state.error }) : null,
          s.on && s.way === 'relay' ? null : on ? (state.chat ? ready() : h('p', { class: 'dm-help', text: t('remote.state.waiting') }))
            : bridge.isConnected() && s.reason !== 'flag' ? h('div', { class: 'dm-stack-sm' }, h('p', { text: t('chat.off') }), h('div', null, basic.button({ label: t('chat.on'), title: t('remote.switch.hint'), icon: 'terminal', variant: 'primary', 'data-chat-on': '', onClick: async () => { try { await remote.setOn(true); render(); } catch (err) { fail(err); } } })))
              : first && part ? h('details', { class: 'dm-more', 'data-chat-computer': '' }, h('summary', { text: t('chat.computer') }), starting(true)) : starting(),
          first ? null : part);
        // What had the focus is drawn anew: it stays in the dialog.
        if (focused && !body.contains(document.activeElement)) { const to = /** @type {any} */ (body.querySelector('dm-button button, input, summary')); if (to) to.focus(); }
      }
      let shown = '';
      const unfollow = remote.subscribe((/** @type {any} */ s) => { const now = [s.on, s.way, s.connected, s.away, s.reason, s.clients.join()].join('|'); if (now !== shown) { shown = now; render(); } });
      render();
      // Only an app from a web address can sign in to a server, and only one with such a source has any use for it.
      if ((/^https?:$/.test(location.protocol) || remote.status().way === 'relay') && (await D.require('api/connectors').list()).some((/** @type {any} */ c) => c.family && c.family.type === 'opencde')) D.ensure(['relay'], () => { relay = D.require('ui/settings/relay'); relay.again(); render(); }).catch(fail);
      try { await overlays.dialog.open({ title: t('chat.title'), help: 'ai-chatt', body, size: 'lg', actions: [{ label: t('common.close'), value: true }] }); } finally { unfollow(); }
    }
    return { parse, textFor, system, connect, fromLink, open };
  });
})();
