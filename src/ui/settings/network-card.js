// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Settings of the workspace view in Hantera, each a row (ui/settings/rows): Internetåtkomst (one consent per purpose, the hosts answered per host,
 * and the network calls of this session) and Komponenter (what has been fetched on demand, with sizes, and removal; under Fler
 * alternativ the IFC engine, web-ifc or IFClite, while both are in the app, F561 a).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/settings/network', ['ui/base', 'platform/consent', 'platform/components', 'platform/storage/idb', 'api/place-choice', 'ui/settings/rows'], (base, consent, components, idb, places, settingRows) => {
    const { h, t, i18n, replace } = base;
    const STATES = ['ask', 'granted', 'denied'];

    /** @param {any} ctx @param {() => void} rerender */
    async function networkCard(ctx, rerender) {
      const { ui, shell } = ctx;
      const states = await consent.all();
      /** What holds now, in the row: whether it asks, and how many purposes are answered for good. */
      const value = () => {
        const count = (/** @type {string} */ s) => consent.PURPOSES.filter((p) => states[p] === s && !(s === 'granted' && consent.PER_HOST.has(p))).length;
        const yes = count('granted'); const no = count('denied');
        return [yes + no < consent.PURPOSES.length ? t('consent.now.asks') : '', yes ? t('consent.now.granted', { n: yes }) : '', no ? t('consent.now.denied', { n: no }) : ''].filter(Boolean).join(' · ');
      };
      const rows = consent.PURPOSES.map((p) => {
        const sel = /** @type {any} */ (h('dm-select', { inline: '', label: t('consent.purpose.' + p), title: t('consent.purpose.' + p + '.body'), disabled: consent.override() ? true : null }));
        // A purpose asked per host (python) is never allowed for every host at once: it asks per host, or is denied.
        const perHost = consent.PER_HOST.has(p);
        sel.options = STATES.filter((s) => !perHost || s !== 'granted').map((s) => ({ value: s, label: t(perHost && s === 'ask' ? 'consent.state.perhost' : 'consent.state.' + s) }));
        sel.value = perHost && states[p] === 'granted' ? 'ask' : states[p] || 'ask';
        sel.addEventListener('change', async () => {
          try { await consent.set(p, sel.value === 'ask' ? null : sel.value); states[p] = sel.value; el.setAttribute('count', value()); shell.log(t('consent.changed', { purpose: t('consent.purpose.' + p), state: t('consent.state.' + sel.value) }), 'ok'); }
          catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        });
        return sel;
      });
      // The hosts answered per host (F102 a, F103 a), per purpose, each removable so that the next request asks again.
      const hostRows = [];
      for (const p of consent.PURPOSES) {
        for (const x of await consent.hosts(p)) {
          hostRows.push(h('div', { class: 'dm-row', 'data-consent-host': p + ' ' + x.host },
            h('span', { class: 'dm-grow dm-truncate' }, h('strong', { text: x.host }), h('span', { class: 'dm-help', text: ' · ' + t('consent.purpose.' + p) + ' · ' + t('consent.state.' + x.state) })),
            ui.button({ label: t('consent.hosts.remove', { host: x.host }), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', onClick: async () => {
              try { await consent.setHost(p, x.host, null); shell.log(t('consent.hosts.removed', { host: x.host, purpose: t('consent.purpose.' + p) }), 'ok'); rerender(); }
              catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
            } })));
        }
      }
      const logEl = h('div', { class: 'dm-stack-sm' }); const logNone = h('span', { class: 'dm-help', text: t('consent.log.empty') });
      const fillLog = () => {
        const entries = (D.net && D.net.log ? D.net.log() : []).slice(-15).reverse();
        logNone.hidden = !!entries.length; logEl.hidden = !entries.length; if (!entries.length) return;
        replace(logEl, h('table', { class: 'dm-columns-table' },
          h('thead', null, h('tr', null, h('th', { text: t('consent.log.time') }), h('th', { text: t('consent.log.request') }), h('th', { class: 'dm-num', text: t('consent.log.status') }), h('th', { class: 'dm-num', text: 'ms' }))),
          h('tbody', null, entries.map((e) => h('tr', null,
            h('td', { text: new Date(e.at).toTimeString().slice(0, 8) }),
            h('td', { class: 'dm-truncate', title: e.url, text: `${e.method} ${e.url.length > 70 ? e.url.slice(0, 67) + '…' : e.url}` }),
            h('td', { class: 'dm-num', text: e.status === null ? '…' : String(e.status) }),
            h('td', { class: 'dm-num', text: e.ms === null ? '' : i18n.formatNumber(e.ms) }))))));
      };
      fillLog();
      // The bridge as a go-between (F14.1): off until the user turns it on; the bridge decides which hosts it reaches.
      const bridge = D.require('api/bridge');
      const relay = /** @type {any} */ (h('dm-switch', { label: t('bridge.relay'), title: t('bridge.relay.hint'), 'data-bridge-relay': '' }));
      relay.checked = await bridge.relayEnabled();
      relay.addEventListener('change', async () => {
        await bridge.setRelay(!!relay.checked);
        shell.log(t(relay.checked ? 'bridge.relay.on' : 'bridge.relay.off'), 'ok');
      });
      // Photon for addresses and other countries (B-375, P-2627): off until the person turns it on; the first search asks its own question.
      const photon = /** @type {any} */ (h('dm-switch', { label: t('mapstart.photon'), title: t('mapstart.photon.tip'), 'data-place-photon': '' }));
      photon.checked = places.photonOn();
      photon.addEventListener('change', () => { places.setPhoton(!!photon.checked); photon.checked = places.photonOn(); shell.log(t(photon.checked ? 'mapstart.photon.on' : 'mapstart.photon.off'), 'ok'); });
      // Styrning utifrån (F30 a): programs on the computer run the app's commands through the bridge; off at every start.
      const remote = D.require('api/remote');
      const rs = remote.status();
      const remoteSw = /** @type {any} */ (h('dm-switch', { label: t('remote.switch'), title: t('remote.switch.hint'), 'data-remote': '' }));
      remoteSw.checked = rs.on;
      remoteSw.addEventListener('change', async () => {
        const before = remote.status().on;
        const on = await remote.setOn(!!remoteSw.checked);
        remoteSw.checked = on;
        if (on !== before) shell.log(t(on ? 'remote.on' : remote.status().way === 'relay' ? 'relay.off' : 'remote.off'), 'ok');
        rerender();
      });
      const remoteText = (s) => (s.way === 'relay' ? remote.relayText(s) || t('remote.state.off') : !s.on ? t(s.reason === 'denied' ? 'remote.state.denied' : 'remote.state.off') : s.connected ? t('remote.state.connected', { n: i18n.formatNumber(s.count) }) + (s.clients.length ? ' ' + t('chat.clients', { names: s.clients.join(', ') }) : '') : s.reason === 'bridge' ? t('remote.state.bridge') : s.reason === 'flag' ? t('remote.state.flag') : s.reason === 'error' ? t('remote.state.error', { error: s.error }) : t('remote.state.waiting'));
      const remoteState = h('p', { class: 'dm-help dm-small' });
      // The switch and its line follow the steering while the card stands: a no to the internet question turns it off (J174).
      const showRemote = (/** @type {any} */ s) => {
        remoteSw.checked = s.on; remoteState.textContent = remoteText(s); remoteState.hidden = remoteState.textContent === t('remote.state.off'); // the line of the switch says so already
        remoteState.setAttribute('data-remote-state', !s.on ? (s.reason === 'denied' ? 'denied' : 'off') : s.connected ? (s.away ? 'away' : 'connected') : s.reason || 'waiting');
      };
      showRemote(rs);
      const made = performance.now(); // a card is in the page soon after it is made; one that is not any more has been drawn anew
      const unfollow = remote.subscribe((s) => { if (!remoteState.isConnected && performance.now() - made > 5000) unfollow(); else showRemote(s); });
      /** A heading with what is said beside it. */
      const head = (/** @type {string} */ key, /** @type {any[]} */ ...beside) => h('div', { class: 'dm-row' }, h('h4', { text: t(key) }), beside);
      /** A switch with the line that must be seen under it; the rest is told in the fold (P-3273). */
      const told = (/** @type {any} */ sw, /** @type {string} */ key, /** @type {any[]} */ ...more) => h('div', { class: 'dm-stack-xs' }, sw, h('p', { class: 'dm-help dm-small', text: t(key) }), more);
      const more = (/** @type {string} */ title, /** @type {string} */ key) => h('p', { class: 'dm-help dm-small' }, h('strong', { text: t(title) + ': ' }), t(key));
      const el = settingRows.row({ name: 'network', title: t('consent.settings.title'), value: value() }, h('div', { class: 'dm-stack-sm' },
        h('p', { class: 'dm-help', text: t('consent.settings.hint') }),
        consent.override() ? h('p', { class: 'dm-warn dm-small', text: t('consent.override') }) : null,
        h('div', { class: 'dm-setting-choices' }, rows),
        hostRows.length ? h('h4', { text: t('consent.hosts.title') }) : head('consent.hosts.title', h('span', { class: 'dm-help', 'data-consent-hosts': '', text: t('consent.hosts.empty') })),
        hostRows.length ? h('div', { class: 'dm-stack-sm', 'data-consent-hosts': '' }, hostRows) : null,
        told(photon, 'mapstart.photon.short'),
        told(relay, 'bridge.relay.short'),
        told(remoteSw, 'remote.short', remoteState,
          h('div', { class: 'dm-row' }, ui.button({ label: t('chat.title'), title: t('chat.tip'), icon: 'terminal', size: 'sm', 'data-chat-open': '', onClick: () => D.ensure(['chat'], () => D.require('ui/settings/chat').open(ctx)).catch((err) => shell.partFailed(err)) }),
            ui.button({ label: t('help.open'), icon: 'circle-help', 'icon-only': true, size: 'sm', variant: 'ghost', 'data-chat-help': '', onClick: () => D.ensure(['help'], () => { const help = D.require('ui/help'); return help.open(help.parseRef('ai-chatt')); }).catch((err) => shell.partFailed(err)) }))),
        h('details', { class: 'dm-more', 'data-network-more': '' }, h('summary', { text: t('consent.more') }), h('div', { class: 'dm-stack-sm' },
          more('consent.hosts.title', 'consent.hosts.hint'), more('mapstart.photon', 'mapstart.photon.help'), more('bridge.relay', 'bridge.relay.help'), more('remote.switch', 'remote.help'))),
        head('consent.log.title', logNone, h('span', { class: 'dm-grow' }), ui.button({ title: t('tip.netlog'), label: t('consent.log.refresh'), icon: 'refresh-cw', 'icon-only': true, size: 'sm', variant: 'ghost', onClick: fillLog })),
        logEl));
      return el;
    }

    /** @param {any} ctx @param {() => void} rerender */
    async function componentsCard(ctx, rerender) {
      const { ui, shell } = ctx;
      const list = await components.list();
      const total = list.reduce((n, m) => n + (m.size || 0), 0);
      const rows = list.map((m) => h('div', { class: 'dm-row', 'data-component': m.id },
        h('span', { class: 'dm-grow dm-truncate' }, h('strong', { text: m.label || m.id }), m.version && !String(m.label || m.id).includes(m.version) ? ' ' + m.version : '', h('span', { class: 'dm-help', text: ' · ' + i18n.formatBytes(m.size || 0) + ' · ' + t('components.fetched', { when: i18n.formatDateTime(m.fetchedAt), host: consent.hostOf(m.source) }) })),
        ui.button({ label: t('components.remove'), title: t('tip.component.remove'), icon: 'trash-2', size: 'sm', variant: 'ghost', onClick: async () => {
          try { await components.remove(m.id); shell.log(t('components.removed', { label: m.label || m.id }), 'ok'); rerender(); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        } })));
      // The IFC engine (F561 a, F569 b): IFClite by default, web-ifc a choice; the engine module is in the draw group, loaded when
      // the choice is made.
      let saved = 'ifclite';
      try { saved = (await idb.getSetting('ifc.engine', null)) || 'ifclite'; } catch (_e) { /* the default */ }
      const engineSel = /** @type {any} */ (h('dm-select', { label: t('ifc.engine.label'), help: t('ifc.engine.help'), 'data-ifc-engine': '' }));
      engineSel.options = [{ value: 'ifclite', label: t('ifc.engine.ifclite') }, { value: 'web-ifc', label: 'web-ifc' }];
      engineSel.value = saved;
      engineSel.addEventListener('change', async () => {
        const want = engineSel.value;
        try {
          const ifc = await D.ensure(['draw'], () => D.require('engines/ifc'));
          await ifc.setEngine(want);
          saved = want;
          shell.log(t('ifc.engine.changed', { engine: want === 'ifclite' ? 'IFClite' : 'web-ifc' }), 'ok');
          rerender();
        } catch (err) { engineSel.value = saved; ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      });
      // IFClite's detail of curved surfaces (PLAN 14 d), shown while IFClite is the engine.
      let level = '';
      try { level = (await idb.getSetting('ifc.lite.detail', '')) || ''; } catch (_e) { /* the default */ }
      const detailSel = saved === 'ifclite' ? /** @type {any} */ (h('dm-select', { label: t('ifc.detail.label'), help: t('ifc.detail.help'), 'data-ifc-detail': '' })) : null;
      if (detailSel) {
        detailSel.options = [{ value: '', label: t('ifc.detail.normal') }, { value: 'low', label: t('ifc.detail.low') }];
        detailSel.value = level;
        detailSel.addEventListener('change', async () => {
          const want = detailSel.value;
          try {
            const ifc = await D.ensure(['draw'], () => D.require('engines/ifc'));
            await ifc.setDetail(want);
            level = want;
            shell.log(t('ifc.detail.changed', { level: t(want ? 'ifc.detail.' + want : 'ifc.detail.normal') }), 'ok');
          } catch (err) { detailSel.value = level; ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        });
      }
      return settingRows.row({ name: 'components', title: t('components.title'), value: rows.length ? t('components.now', { n: rows.length, size: i18n.formatBytes(total) }) : t('components.now.none') },
        h('p', { class: 'dm-help', text: t('components.hint') }),
        rows.length ? h('div', { class: 'dm-stack-sm' }, rows) : h('p', { class: 'dm-help', text: t('components.empty') }),
        rows.length ? h('p', { class: 'dm-help', text: t('components.total', { size: i18n.formatBytes(total) }) }) : null,
        h('details', { class: 'dm-more' }, h('summary', { text: t('common.more') }), h('div', { class: 'dm-stack-sm' }, engineSel, detailSel)));
    }

    return { networkCard, componentsCard };
  });
})();
