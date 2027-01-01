// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The Enheter tab in Dela, and Mobilen in Inhämta: direct transfer to and from phones and other computers over WebRTC (platform/p2p).
 * The computer shows a QR code (the mobile page's address with the offer after the hash) or a text code; a paired
 * device connects at once, a new device answers with its fingerprint code. Once connected both sides show the same
 * six-digit verification code, items can be sent (bundles, files) and received (bundles open in Ta emot, other
 * files are imported, several photos sent together as one image collection), and the device can be paired so that the next time one scan is enough.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/devices', ['ui/base', 'platform/p2p', 'ui/qr', 'ui/share/bundle', 'ui/share/review', 'ui/share/qr-scan', 'platform/consent', 'platform/storage/handoff'], (base, p2p, qr, share, review, qrScan, consent, handoff) => {
    const { h, t, i18n, replace, keepText, forgetText } = base;

    /** A photo as the image reader takes it (io/importers/images): not a TIFF, which is a raster. */
    const isPhoto = (it) => it.kind === 'file' && (/^image\/(?!tiff)/i.test(it.type || '') || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(it.name || '')) && !/\.(tiff?|gtiff)$/i.test(it.name || '');
    const formatSize = (n) => i18n.formatBytes(n);
    /** A file received that has failed so many times is not tried again of itself. */
    const TRIES = 2;
    /** So many of the datasets that go are named; the others are counted. */
    const NAMED = 3;
    async function copyText(ctx, text) {
      try { await navigator.clipboard.writeText(text); ctx.ui.toast.show(t('devices.copied'), { kind: 'ok' }); }
      catch (_err) { ctx.ui.toast.show(t('devices.copy.failed'), { kind: 'warn' }); }
    }

    /**
     * The panel. With `receive` it is Inhämta's (Mobilen, F129 a): connecting and pairing as here, what the phone sends, and of
     * the sending only a form for the phone that waits in `devicesPending`; Dela's panel sends datasets and files as well.
     * @param {any} ctx the mode context
     * @param {{onChanged?: () => void, receive?: boolean}} [options]
     */
    async function create(ctx, options = {}) {
      const { ui, services, shell, store } = ctx;
      const receive = !!options.receive;
      const el = h('div', { class: 'dm-stack' });
      const state = {
        target: 'new', session: null, qrEl: null, qrFor: null, status: '', peers: await p2p.peers(), identity: null,
        transfers: /** @type {Array<{id: string, name: string, size: number, received: number, direction: string, done?: boolean}>} */ ([]),
        /** What is to be sent and the codes typed, kept while the panel is drawn anew: it is when the connection comes up. */ what: '', pending: /** @type {any} */ (null), typed: /** @type {Record<string, string>} */ ({}),
        destroyed: false, answerShown: false, localCount: 0, left: /** @type {any[]} */ ([]), leftBusy: false,
      };
      try { state.identity = await p2p.identity(); } catch (err) { D.log('devices', 'identity', err); }
      try { state.stun = await p2p.stunServer(); } catch (err) { D.log('devices', 'stun', err); }
      /** A code's field with what was typed in it. @param {'paste'|'answer'} key @param {any} field */
      const typing = (key, field) => { field.value = state.typed[key] || ''; field.addEventListener('input', () => { state.typed[key] = field.value; }); return field; };
      const fail = (err) => {
        if (err && err.told) return; shell.log(String((err && err.message) || err), 'error'); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); };
      const refreshPeers = async () => { state.peers = await p2p.peers(); render(); if (options.onChanged) options.onChanged(); };

      function closeSession() {
        if (state.session) { try { state.session.close(); } catch (_err) { /* ignore */ } }
        state.session = null; state.qrEl = null; state.qrFor = null; state.answerShown = false;
      }
      function attach(session) {
        closeSession(); state.typed = {};
        state.session = session;
        state.transfers = [];
        // The phone hears that a file came once it lies here, and one that came before is not taken again (platform/storage/handoff).
        session.knows = handoff.knows;
        session.keep = async (item) => { const at = new Date().toISOString(); const id = await handoff.put('received', item.blob, item.name, { kind: item.kind, key: item.key, sha256: item.sha256, hold: true, at }); came.set(id, at); return id; };
        session.on('state', () => { if (!state.destroyed) render(); });
        session.on('answer', () => { if (!state.destroyed) render(); });
        session.on('hello', () => { if (!state.destroyed) render(); });
        // The photos of one sending wait for each other; one that did not arrive whole, or a lost connection, does not hold the rest.
        session.on('state', (s) => { if ((s === 'closed' || s === 'failed' || s === 'disconnected') && photos) flushPhotos().catch(fail); });
        session.on('error', (err) => { if (err && err.itemId) photoDone(err.itemId, null, '').catch(fail); if (!state.destroyed) { shell.log(t('devices.status.failed', { error: (err && err.message) || String(err) }), 'error'); render(); } });
        session.on('progress', (p) => {
          let row = state.transfers.find((x) => x.id === p.id && x.direction === p.direction);
          if (!row) { row = { id: p.id, name: p.name, size: p.size, received: 0, direction: p.direction }; state.transfers.push(row); }
          row.received = p.received;
          renderTransfers();
        });
        session.on('offer', (o) => onIncomingOffer(session, o).catch(fail));
        session.on('item', (item) => onItem(item).catch(fail));
        session.on('delivered', (msg) => { const row = state.transfers.find((x) => x.id === msg.id && x.direction === 'out'); if (row) { row.done = !!msg.ok; renderTransfers(); } });
        session.on('paired', () => { refreshPeers().catch(fail); });
      }

      async function onIncomingOffer(session, offer) {
        const ok = await askIncoming(ui, session, offer.items);
        if (ok !== true) { offer.reject(); return; }
        const together = offer.items.filter(isPhoto);
        if (photos) await flushPhotos();
        photos = together.length > 1 ? { waiting: new Set(together.map((it) => it.id)), files: [], kept: [] } : null;
        offer.accept();
      }
      /** The photos of the sending being received: the ids still to come, the files that are here and where they lie. @type {{waiting: Set<string>, files: File[], kept: string[]}|null} */
      let photos = null;
      /** A photo of the batch is here (or, with null, did not arrive); the last one makes the collection. */
      async function photoDone(id, file, kept) {
        if (!photos || !photos.waiting.delete(id)) return false;
        if (file) { photos.files.push(file); photos.kept.push(kept); }
        if (!photos.waiting.size) await flushPhotos();
        return true;
      }
      async function flushPhotos() {
        const got = photos;
        photos = null;
        if (got && got.files.length) await settled(got.kept, () => importPhotos(got.files));
      }
      const imported = (name) => { shell.log(t('devices.item.imported', { name }), 'ok'); ui.toast.show(t('devices.item.imported', { name }), { kind: 'ok' }); };
      /** Loose photos as one image collection (one alone as itself). @param {File[]} files */
      async function importPhotos(files) {
        const meta = files.length > 1 ? await services.importer.runFiles(files, { format: 'images' }) : await services.importer.run(files[0], {}, null, services.importer.baseName(files[0].name));
        imported(meta.name);
      }
      async function onItem(item) {
        const row = state.transfers.find((x) => x.id === item.id && x.direction === 'in');
        if (row) { row.done = true; row.received = item.size; renderTransfers(); }
        const file = fileOf(item.blob, { name: item.name, type: item.type || 'application/octet-stream', at: came.get(item.kept) }); came.delete(item.kept);
        if (await photoDone(item.id, file, item.kept)) return;
        await settled([item.kept], () => importOne(file, item.kind));
      }
      /** What was received goes from the browser's box when it is imported, and waits there when it could not be. @param {string[]} kept @param {() => Promise<any>} work */
      async function settled(kept, work) {
        const ids = kept.filter(Boolean);
        try { await work(); } catch (err) { await handoff.settle('received', ids, false, String((err && err.message) || err)); await lookLeft(); throw err; }
        await handoff.settle('received', ids); await lookLeft();
      }
      /** When each file being received was put in the box. @type {Map<string, string>} */
      const came = new Map();
      /** What was received as a file, with the time it came as its own: the dataset made of it says so (`source`), which tells whether a file was read in before the page was closed. */
      const fileOf = (blob, it) => new File([blob], it.name, { type: it.type, lastModified: it.at ? Date.parse(it.at) : Date.now() });
      /** The names and sizes of what has been read in since a file came, so that none is read in twice when the page was closed right after. @param {any[]} items */
      async function readAlready(items) {
        const since = (await services.datasets.list('all')).filter((d) => d.source);
        return items.filter((it) => since.some((d) => {
          const from = d.source; if (String(d.createdAt || '') < it.at) return false;
          if (Array.isArray(from.files)) return from.files.some((f) => f.name === it.name && f.size === it.size);
          if (from.lastModified) return from.lastModified === it.at && from.size === it.size;
          return from.fileName === it.name && (from.size === undefined || from.size === it.size);
        }));
      }
      /** The files that could not be read in, and wait for the person: from another device, and from Mobil here (P-2596). */
      async function lookLeft() {
        const failed = async (/** @type {string} */ box) => (await handoff.list(box)).filter((x) => x.tries).map((x) => Object.assign({ box }, x));
        state.left = (await failed('received')).concat(await failed('app')); state.localCount = await handoff.count('app');
        if (!state.destroyed) render();
      }
      /**
       * What came while the page was closed before it was imported. One that has failed twice is not tried again of itself: it lies here
       * with its reason until the person tries it, saves it or takes it away. @param {string} [only] one the person wants tried now
       */
      async function takeUp(only) {
        const got = await handoff.claim('received', (x) => (only ? x.id === only : (x.tries || 0) < TRIES)); if (!got.length) { await lookLeft(); return; }
        const there = only ? [] : await readAlready(got); await handoff.settle('received', there.map((x) => x.id));
        const left = got.filter((x) => !there.includes(x)); if (!left.length) { await lookLeft(); return; }
        if (!only) ui.toast.show(t('devices.received.left', { n: left.length }), { kind: 'info' });
        const files = [];
        for (const it of left) { const blob = await handoff.blobOf('received', it); if (blob) files.push({ it, file: fileOf(blob, it) }); else { D.log('devices', 'the bytes are gone', it.id); await handoff.drop('received', [it.id]); } }
        // The photos of one sending together; one that failed with the others is tried alone, so that it does not hold them.
        const shots = files.filter((x) => isPhoto(x.it) && !x.it.tries); const groups = shots.length > 1 ? [shots].concat(files.filter((x) => !shots.includes(x)).map((x) => [x])) : files.map((x) => [x]);
        for (const group of groups) {
          const ids = group.map((x) => x.it.id);
          try { await settled(ids, () => (group.length > 1 ? importPhotos(group.map((x) => x.file)) : importOne(group[0].file, group[0].it.kind))); } catch (err) { fail(err); }
        }
      }
      /** The files that could not be read in, each with why and what the person can do with it; none is taken away by the app. */
      function leftCard() {
        if (!state.left.length) return null;
        const act = (work) => async () => { if (state.leftBusy) return; state.leftBusy = true; render(); try { await work(); } catch (err) { fail(err); } finally { state.leftBusy = false; await lookLeft(); } };
        return h('div', { class: 'dm-card dm-stack', 'data-devices-left': String(state.left.length) }, h('h3', { text: t('devices.left.title') }), h('p', { class: 'dm-help', text: t('devices.left.hint') }),
          state.left.map((it) => h('div', { class: 'dm-stack-sm', 'data-devices-left-file': it.id }, h('p', { text: t('devices.incoming.size', { name: it.name, size: formatSize(it.size) }) }), it.why ? h('p', { class: 'dm-error dm-small', text: it.why }) : null,
            h('div', { class: 'dm-row-wrap' },
              ui.button({ label: t('devices.left.again'), icon: 'refresh-cw', size: 'sm', disabled: !!state.leftBusy, title: t('devices.left.again.hint'), 'data-devices-left-again': '', onClick: act(() => (it.box === 'app' ? fromLocalMobile(it.id) : takeUp(it.id))) }),
              ui.button({ label: t('devices.left.save'), icon: 'download', size: 'sm', disabled: !!state.leftBusy, title: t('devices.left.save.hint'), 'data-devices-left-save': '', onClick: act(async () => { const blob = await handoff.blobOf(it.box, it); if (!blob) throw new Error(t('devices.left.gone', { name: it.name })); services.files.download(blob, it.name); }) }),
              ui.button({ label: t('common.delete'), icon: 'trash-2', size: 'sm', variant: 'ghost', disabled: !!state.leftBusy, title: t('devices.left.drop.hint'), 'data-devices-left-drop': '', onClick: act(async () => { if (await ui.dialog.confirm(t('devices.left.drop.sure', { name: it.name }), { title: t('common.delete'), okLabel: t('common.delete'), danger: true })) await handoff.drop(it.box, [it.id]); }) })))));
      }
      /** @param {File} file @param {string} [kind] @param {string} [from] who it comes from, when that is not the package's device */
      async function importOne(file, kind, from) {
        if (kind === 'bundle' || /\.zip$/i.test(file.name)) { await share.receiveFile(ctx, file, { strict: true, from }); return; }
        const meta = await services.importer.run(file, {}, null, services.importer.baseName ? services.importer.baseName(file.name) : file.name.replace(/\.[^.]+$/, ''));
        imported(meta.name || file.name);
      }

      // ---- this device (KPL-19): Dataspatium Mobil open in the same browser, as on a phone that also runs the whole app (F505 a) ----
      /** The form waiting for the phone, put where Mobil on this device takes it when it starts or comes back. */
      async function toLocalMobile() {
        const p = store.get().devicesPending;
        if (!p) return;
        await handoff.put('mobile', p.blob, p.name, { kind: p.kind, label: p.label });
        store.set({ devicesPending: null });
        shell.log(t('devices.local.sent', { name: p.label }), 'ok');
        ui.toast.show(t('devices.local.sent', { name: p.label }), { kind: 'ok' });
        render();
      }
      /** What Mobil on this device handed over (the rows collected), received as from a phone. @param {string} [only] one that could not be read in before */
      async function fromLocalMobile(only) {
        try { await handoff.each('app', (it) => importOne(new File([it.blob], it.name, { type: it.blob.type }), it.kind, t('devices.local.mobile')), only ? (x) => x.id === only : undefined); } finally { await lookLeft(); }
      }
      // Relative, so that it is a link also from a folder (ui/base gives a file: address no href).
      const localUrl = () => (globalThis.DATASPATIUM_BASE || '') + 'm/index.html';

      // ---- actions ----
      /**
       * WebRTC's servers: the STUN server of the setting once the person has said yes to the purpose stun (asked on this action),
       * else none and only the local network. @param {string} [named] a server the other device's offer names
       */
      async function iceConfig(named) {
        const url = named && p2p.validStun(named) ? named : await p2p.stunServer();
        if (!url) return {};
        try { await consent.require('stun', { host: p2p.stunHost(url), url }); return { iceServers: [{ urls: url }] }; } catch (err) {
          if (err && err.name === 'ConsentError') { ui.toast.show(t('devices.stun.denied'), { kind: 'info' }); return {}; }
          throw err;
        }
      }
      /** A code read with the camera: the other device's offer, or a phone's answer. @param {(text: string) => void} use */
      async function scanInto(use) {
        try { const text = await qrScan.scan({ accept: (x) => { try { p2p.decodePayload(x); return true; } catch (_e) { return false; } } }); if (text) use(text); } catch (err) { fail(err); }
      }
      async function startOffer() {
        const peer = state.target !== 'new' && state.target !== 'code' ? state.peers.find((p) => p.id === state.target) : null;
        attach(p2p.offer({ peer, config: await iceConfig() }));
        render();
      }
      async function connectWithAnswer(code) {
        if (!state.session) return;
        try { await state.session.acceptAnswer(code.trim()); } catch (err) { fail(err); }
        render();
      }
      async function answerCode(code) {
        if (!code.trim()) return;
        let named = '';
        try { named = p2p.decodePayload(code.trim()).st || ''; } catch (_e) { /* the session says what is wrong with the code */ }
        attach(p2p.answer(code.trim(), { config: await iceConfig(named) }));
        state.answerShown = true;
        render();
      }
      async function pairNow() {
        try { await state.session.pairPeer(); ui.toast.show(t('devices.paired'), { kind: 'ok' }); await refreshPeers(); } catch (err) { fail(err); }
      }
      async function sendNow(what, btn) {
        const session = state.session;
        if (!session || session.state !== 'connected') { ui.toast.show(t('p2p.err.notconnected'), { kind: 'warn' }); return; }
        btn.loading = true;
        try {
          const items = [];
          if (what === 'pending') {
            const p = store.get().devicesPending;
            if (p) items.push({ name: p.name, type: 'application/zip', data: p.blob, kind: p.kind });
          } else if (what === 'files') {
            const picked = await services.files.pick({ multiple: true });
            for (const f of picked) items.push({ name: f.name, type: f.type, data: f, kind: 'file' });
          } else {
            const s = store.get();
            const ids = what === 'all' ? s.datasets.map((d) => d.id) : (s.selectedIds && s.selectedIds.length ? s.selectedIds.slice() : (s.selectedId ? [s.selectedId] : []));
            if (!ids.length) { ui.toast.show(t('dela.share.nodataset'), { kind: 'warn' }); btn.loading = false; return; }
            const include = { charts: true, dashboards: true, documents: true, notebooks: true, scripts: true };
            const reviewed = await review.review(ctx, ids, { include, to: { kind: 'device' }, author: await D.require('data/comments').author() });
            if (!reviewed) { btn.loading = false; return; }
            const name = t('bundle.default.name');
            const res = await services.workspace.bundle({ name, datasetIds: ids, include, author: reviewed.author, message: '', transform: reviewed.transform, extras: reviewed.extras || {} });
            const note = review.summary(reviewed.transform);
            if (note) shell.log(note, 'info');
            items.push({ name: services.files.safeName(name, 'dataspatium.zip'), type: 'application/zip', data: res.blob, kind: 'bundle', meta: { datasets: ids.length } });
          }
          if (!items.length) { btn.loading = false; return; }
          const res = await session.send(items);
          if (what === 'pending' && res.confirmed.length) store.set({ devicesPending: null });
          if (res.confirmed.length) { shell.log(t('devices.sent', { n: res.confirmed.length }), 'ok'); ui.toast.show(t('devices.sent', { n: res.confirmed.length }), { kind: 'ok' }); }
          else ui.toast.show(t('devices.rejected'), { kind: 'warn' });
        } catch (err) { fail(err); }
        btn.loading = false;
      }

      // ---- rendering ----
      const transfersEl = h('div', { class: 'dm-stack-sm' });
      function renderTransfers() {
        replace(transfersEl, state.transfers.map((x) => {
          const pct = x.size ? Math.round(100 * x.received / x.size) : 0;
          const bar = /** @type {any} */ (h('dm-progress', { value: String(pct), label: x.name }));
          return h('div', { class: 'dm-stack-xs' },
            h('div', { class: 'dm-row' }, ui.icon(x.direction === 'in' ? 'download' : 'upload', 16), h('span', { class: 'dm-grow dm-truncate', text: x.name }), h('span', { class: 'dm-muted dm-small', text: x.done ? t(x.direction === 'in' ? 'devices.received' : 'devices.delivered') : pct + ' %' })),
            bar);
        }));
      }
      function statusText(session) {
        if (!session) return '';
        switch (session.state) {
          case 'new': case 'gathering': return t('devices.status.preparing');
          case 'waiting': return t('devices.status.waiting');
          case 'connecting': return t('devices.status.connecting');
          case 'connected': return t('devices.status.connected', { name: (session.peerInfo && session.peerInfo.name) || '…' });
          case 'disconnected': case 'closed': return t('devices.status.closed');
          case 'failed': return t('devices.status.failed', { error: session.error || '' });
          default: return session.state;
        }
      }
      async function qrFor(session) {
        if (!session.offerPayload) return null;
        if (state.qrFor === session.offerPayload && state.qrEl) return state.qrEl;
        const url = await session.offerUrl();
        state.qrEl = await qr.element(url, { size: 240, label: t('devices.qr.alt') });
        state.qrFor = session.offerPayload;
        return state.qrEl;
      }

      function render() {
        if (state.destroyed) return;
        const session = state.session;
        const connected = !!session && session.state === 'connected';
        // This device
        const nameIn = /** @type {any} */ (keepText('devices.name', h('dm-input', { label: t('devices.name') }), (state.identity && state.identity.name) || ''));
        const saveName = ui.button({ title: t('tip.device.name'), label: t('common.save'), icon: 'check', size: 'sm', onClick: async () => { await p2p.setDeviceName(nameIn.value); forgetText('devices.name'); state.identity = await p2p.identity(); render(); ui.toast.show(t('devices.name.saved', { name: state.identity.name }), { kind: 'ok' }); } });
        const idCode = (state.identity && state.identity.code) || '';
        // The address of the mobile page as a QR code, for opening Dataspatium Mobil on a phone the first time.
        const mobileBox = h('div', { class: 'dm-stack-sm' });
        const mobileBtn = ui.button({ title: t('tip.device.mobile'), label: t('devices.mobile.qr'), icon: 'smartphone', size: 'sm', onClick: async () => {
          if (mobileBox.childElementCount) { replace(mobileBox); return; }
          try {
            const url = await p2p.mobileUrl();
            replace(mobileBox, h('div', { class: 'dm-devices-qr' }, await qr.element(url, { size: 200, label: t('devices.mobile.qr') })), h('p', { class: 'dm-help', text: t('devices.mobile.hint', { url }) }));
          } catch (err) { fail(err); }
        } });
        // A STUN server for transfers between networks: off unless set, and asked about (purpose stun) when a connection starts.
        const stunIn = keepText('devices.stun', h('dm-input', { label: t('devices.stun'), placeholder: 'stun:stun.example.org:3478', help: t('devices.stun.help'), 'data-devices-stun': '' }), state.stun || '');
        const saveStun = ui.button({ title: t('tip.device.stun'), label: t('common.save'), icon: 'check', size: 'sm', onClick: async () => { try { state.stun = await p2p.setStunServer(stunIn.value); forgetText('devices.stun'); ui.toast.show(t(state.stun ? 'devices.stun.saved' : 'devices.stun.off'), { kind: 'ok' }); } catch (err) { fail(err); } } });
        // What is rarely needed comes last, folded under its name; the folds are remembered in the browser (D3).
        const fold = (/** @type {string} */ id, /** @type {string} */ heading, /** @type {any[]} */ parts, /** @type {any} */ attrs = {}) => h('dm-collapsible', Object.assign({ heading, rank: '3', memory: 'dela.devices', fold: id, closed: '', 'data-devices-fold': id }, attrs), h('div', { class: 'dm-stack' }, parts));
        /** A step's heading: its number and what it is. */
        const stepHead = (/** @type {number} */ n, /** @type {string} */ key) => h('h3', { text: `${n}. ${t(key)}` });
        const thisFold = fold('this', t('devices.this.title'), [
          h('div', { class: 'dm-row-end' }, nameIn, saveName),
          h('details', { class: 'dm-more' }, h('summary', { text: t('common.more') }), h('div', { class: 'dm-row-end' }, stunIn, saveStun)),
          h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-muted dm-small', text: t('devices.identity') }), h('code', { class: 'dm-devices-identity', text: idCode }), ui.button({ title: t('tip.copy'), label: t('devices.copy'), icon: 'copy', size: 'sm', onClick: () => copyText(ctx, idCode) })),
          h('div', null, mobileBtn), mobileBox]);
        // Connect
        const target = /** @type {any} */ (h('dm-select', { label: t('devices.target') }));
        target.options = [{ value: 'new', label: t('devices.target.new') }].concat(state.peers.map((p) => ({ value: p.id, label: p.name || p.id.slice(0, 12) })), [{ value: 'code', label: t('devices.target.code') }]);
        target.value = state.target;
        target.addEventListener('change', () => { state.target = target.value; closeSession(); render(); });
        // Without a paired device there is nothing to choose among: a new device's QR code, or a code from another computer.
        const choose = state.peers.length > 0;
        const connectParts = [stepHead(1, 'devices.connect.title'), h('p', { class: 'dm-help', text: t(choose ? 'devices.connect.hint' : 'devices.connect.hint.new') }), choose ? target : null];
        const turn = (/** @type {string} */ to) => { state.target = to; closeSession(); render(); };
        if (state.target === 'code') {
          const paste = typing('paste', h('dm-input', { type: 'textarea', rows: '3', label: t('devices.paste.label'), mono: true, placeholder: 'eyJ…' }));
          const go = ui.button({ title: t('tip.device.answer'), label: t('devices.connect'), icon: 'arrow-right-left', variant: session ? 'default' : 'primary', onClick: () => answerCode(paste.value) });
          connectParts.push(h('div', { class: 'dm-row-wrap' }, paste, go, choose || (session && !['closed', 'failed', 'disconnected'].includes(session.state)) ? null : ui.button({ label: t('devices.showQr'), icon: 'qr-code', variant: 'ghost', title: t('tip.device.offer'), 'data-devices-way': 'new', onClick: () => { turn('new'); startOffer().catch(fail); } }),
            qrScan.available() ? ui.button({ label: t('devices.scan'), icon: 'scan-line', title: t('devices.scan.hint.offer'), 'data-devices-scan': 'offer', onClick: () => scanInto((text) => { paste.value = text; answerCode(text); }) }) : null));
          if (session && session.answerPayload) {
            connectParts.push(h('p', { class: 'dm-help', text: t('devices.mycode') }), h('div', { class: 'dm-row-wrap' }, h('code', { class: 'dm-devices-identity dm-truncate', text: session.answerPayload }), ui.button({ title: t('tip.copy'), label: t('devices.copy'), icon: 'copy', size: 'sm', onClick: () => copyText(ctx, session.answerPayload) })));
          }
        } else {
          if (!session || session.state === 'closed' || session.state === 'failed' || session.state === 'disconnected') {
            connectParts.push(h('div', { class: 'dm-row-wrap' }, ui.button({ title: t('tip.device.offer'), label: t('devices.showQr'), icon: 'qr-code', variant: 'primary', onClick: startOffer }),
              choose ? null : ui.button({ label: t('devices.havecode'), variant: 'ghost', title: t('devices.havecode.tip'), 'data-devices-way': 'code', onClick: () => turn('code') })));
          }
          if (session && session.offerPayload && !connected) {
            const qrBox = h('div', { class: 'dm-devices-qr' });
            qrFor(session).then((svg) => { if (svg && !state.destroyed) replace(qrBox, svg); }).catch(fail);
            connectParts.push(qrBox, h('p', { class: 'dm-help', text: t('devices.qr.help') }),
              h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-muted dm-small', text: t('devices.code.label') }), ui.button({ title: t('tip.copy'), label: t('devices.copy'), icon: 'copy', size: 'sm', onClick: () => copyText(ctx, session.offerPayload) })));
            if (state.target === 'new' && session.state === 'waiting') {
              const answerIn = typing('answer', h('dm-input', { label: t('devices.answer.label'), help: t('devices.answer.help'), placeholder: 'ABCD-EFGH-…' }));
              const go = ui.button({ title: t('tip.device.connect'), label: t('devices.connect'), icon: 'arrow-right-left', onClick: () => connectWithAnswer(answerIn.value) });
              connectParts.push(h('div', { class: 'dm-row-wrap' }, answerIn, go,
                qrScan.available() ? ui.button({ label: t('devices.scan'), icon: 'scan-line', title: t('devices.scan.hint.answer'), 'data-devices-scan': 'answer', onClick: () => scanInto((text) => connectWithAnswer(text)) }) : null));
            }
          }
        }
        if (session) {
          connectParts.push(h('p', { class: 'dm-devices-status', 'data-state': session.state, text: statusText(session) }));
          if (connected) {
            connectParts.push(h('div', { class: 'dm-stack-xs' }, h('span', { class: 'dm-muted dm-small', text: t('devices.verify') }), h('span', { class: 'dm-devices-code', text: session.code || '' }), h('span', { class: 'dm-help', text: t('devices.verify.help') })));
            const row = [ui.button({ title: t('tip.device.off'), label: t('devices.disconnect'), icon: 'x', onClick: () => { closeSession(); render(); } })];
            if (!session.paired) row.unshift(ui.button({ label: t('devices.pair'), title: t('tip.pair'), icon: 'link', variant: 'primary', onClick: pairNow }));
            connectParts.push(h('div', { class: 'dm-row-wrap' }, row));
          } else if (session.state !== 'closed' && session.state !== 'failed') {
            connectParts.push(h('div', null, ui.button({ title: t('tip.device.cancel'), label: t('common.cancel'), icon: 'x', size: 'sm', onClick: () => { closeSession(); render(); } })));
          }
        }
        const connectCard = h('div', { class: 'dm-card dm-stack' }, connectParts);
        // Send: in Inhämta (receive) only a form waiting for the phone, else datasets, files or that form.
        const s = store.get();
        let sendCard = null;
        if (!receive || s.devicesPending) {
          const what = /** @type {any} */ (h('dm-select', { label: t('devices.send.what') }));
          const nSelected = s.selectedIds && s.selectedIds.length ? s.selectedIds.length : (s.selectedId ? 1 : 0);
          what.options = receive ? [] : [{ value: 'selected', label: t('devices.send.what.selected', { n: nSelected }) }, { value: 'all', label: t('devices.send.what.all') }, { value: 'files', label: t('devices.send.what.files') }];
          what.value = 'selected';
          if (s.devicesPending) {
            what.options = [{ value: 'pending', label: t('devices.send.pending', { name: s.devicesPending.label }) }].concat(what.options);
            what.value = 'pending';
          }
          // A form handed over just now is what is to be sent, whatever was chosen before it.
          if (state.pending !== (s.devicesPending || null)) { state.pending = s.devicesPending || null; state.what = ''; }
          if (state.what && what.options.some((/** @type {any} */ o) => o.value === state.what)) what.value = state.what;
          // The names of what goes, so that nobody sends more than was meant.
          const going = h('p', { class: 'dm-small', 'data-devices-going': '' });
          const name = () => {
            const ids = what.value === 'all' ? s.datasets.map((d) => d.id) : what.value !== 'selected' ? [] : s.selectedIds && s.selectedIds.length ? s.selectedIds : s.selectedId ? [s.selectedId] : [];
            const names = ids.map((id) => s.datasets.find((d) => d.id === id)).filter(Boolean).map((d) => d.name); const more = names.length - NAMED;
            going.hidden = !names.length; going.textContent = more > 0 ? t('devices.going.more', { names: names.slice(0, NAMED).join(', '), n: more }) : names.join(', ');
          };
          what.addEventListener('change', () => { state.what = what.value; name(); }); name();
          const sendBtn = ui.button({ title: t('tip.device.send'), label: t('devices.send'), icon: 'upload', variant: connected ? 'primary' : 'default', onClick: () => sendNow(what.value, sendBtn) });
          if (!connected) { sendBtn.disabled = true; sendBtn.setAttribute('title', t('devices.send.first')); }
          sendCard = h('div', { class: 'dm-card dm-stack' }, stepHead(2, 'devices.send.title'), h('div', { class: 'dm-row-wrap' }, what, sendBtn), going, h('p', { class: 'dm-help', text: t('devices.send.hint') }), receive ? null : transfersEl);
        }
        renderTransfers();
        // Receive (Inhämta): what the phone sends arrives here, with its transfers.
        const receiveCard = receive ? h('div', { class: 'dm-card dm-stack', 'data-devices-receive': '' }, stepHead(sendCard ? 3 : 2, 'devices.receive.title'), h('p', { class: 'dm-help', text: t('devices.receive.hint') }), transfersEl) : null;
        // Paired devices
        const peerRows = state.peers.map((p) => h('div', { class: 'dm-row' }, ui.icon('smartphone', 16), h('span', { class: 'dm-grow dm-truncate', text: p.name || p.id.slice(0, 12) }), h('span', { class: 'dm-muted dm-small', text: t('devices.peers.since', { date: i18n.formatDateTime ? i18n.formatDateTime(p.pairedAt) : p.pairedAt }) }), ui.button({ label: t('devices.peers.forget'), title: t('tip.unpair'), icon: 'trash-2', size: 'sm', variant: 'ghost', onClick: async () => { await p2p.forget(p.id); if (state.target === p.id) state.target = 'new'; await refreshPeers(); } })));
        // Mobil on this device: no network and no pairing, through the browser's own storage.
        const localParts = [h('p', { class: 'dm-help', text: t('devices.local.hint') })];
        const localRow = [];
        if (s.devicesPending) localRow.push(ui.button({ label: t('devices.local.send'), icon: 'smartphone', title: t('devices.local.send.hint'), 'data-devices-local': 'send', onClick: () => toLocalMobile().catch(fail) }));
        if (state.localCount) localRow.push(ui.button({ label: t('devices.local.take', { n: i18n.formatNumber(state.localCount) }), icon: 'download', title: t('devices.local.take.hint'), 'data-devices-local': 'take', onClick: () => fromLocalMobile().catch(fail) }));
        localRow.push(h('a', { class: 'dm-small', 'data-devices-local': 'open', href: localUrl(), target: '_blank', rel: 'noopener', text: t('devices.local.open') }));
        localParts.push(h('div', { class: 'dm-row-wrap' }, localRow));
        // Open while something waits there; else as it was left.
        const waits = !!(s.devicesPending || state.localCount);
        const localFold = fold('local', t('devices.local.title'), localParts, Object.assign({ 'data-devices-local-card': '' }, waits ? { memory: null, closed: null } : {}));
        const peersFold = fold('peers', t('devices.peers.title'), [peerRows.length ? h('div', { class: 'dm-stack-sm' }, peerRows) : h('p', { class: 'dm-help', text: t('devices.peers.none') })], { count: i18n.formatNumber(peerRows.length) });
        const rest = (/** @type {any[]} */ folds) => h('div', { class: 'dm-card' }, folds);
        replace(el, p2p.supported() ? [leftCard(), connectCard, sendCard, receiveCard, rest([thisFold, localFold, peersFold])].filter(Boolean) : [h('div', { class: 'dm-card' }, h('p', { class: 'dm-help', text: t('devices.unsupported') })), leftCard(), rest([localFold])].filter(Boolean));
      }

      try { state.localCount = await handoff.count('app'); } catch (err) { D.log('devices', 'handoff', err); }
      // Mobil in another tab or window may leave rows while this panel is open: look again when the box changes, and when the page comes back.
      const onFocus = () => { handoff.count('app').then((n) => { if (n !== state.localCount) { state.localCount = n; render(); } }).catch(() => {}); };
      window.addEventListener('focus', onFocus);
      const unwatch = handoff.watch(onFocus);
      render();
      takeUp().catch(fail);
      return {
        el,
        get session() { return state.session; },
        get state() { return state; },
        startOffer, answerCode, connectWithAnswer, pairNow, render, toLocalMobile, fromLocalMobile,
        /** Look again for what Mobil on this device handed over. */
        async refreshLocal() { state.localCount = await handoff.count('app'); render(); },
        destroy() { state.destroyed = true; window.removeEventListener('focus', onFocus); unwatch(); closeSession(); },
      };
    }

    /** Whether another device's files are taken in. @param {any} ui @param {any} session @param {any[]} items @returns {Promise<any>} */
    function askIncoming(ui, session, items) {
      const list = h('ul', { class: 'dm-stack-sm' }, items.map((it) => h('li', { text: t('devices.incoming.size', { name: it.name, size: formatSize(it.size) }) })));
      const body = h('div', { class: 'dm-stack' },
        h('p', { text: t('devices.incoming.hint', { name: (session.peerInfo && session.peerInfo.name) || t('p2p.device.phone') }) }),
        list,
        h('p', { class: 'dm-help', text: t('devices.verify.help') }),
        h('p', { class: 'dm-devices-code', text: session.code || '' }));
      return ui.dialog.open({ careful: 'devices.incoming', help: 'dela#enheter', title: t('devices.incoming.title', { name: (session.peerInfo && session.peerInfo.name) || '' }), body, actions: [{ label: t('devices.incoming.reject'), value: false }, { label: t('devices.incoming.accept'), variant: 'primary', value: true, primary: true }] });
    }
    return { create, askIncoming, formatSize };
  });
})();
