// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dataspatium Mobil: the phone side of direct transfer (m/index.html). Roles: courier (carry a bundle from one
 * computer to another), receiver (keep what a computer sends), viewer (the tables inside a bundle) and forwarder
 * (hand a bundle on through the system share sheet, a download or another computer). Collecting in the field is in
 * mobile/field. It loads through the mobile
 * profile of src/boot.js and keeps received files in IndexedDB (a settings list plus one blob per file).
 *
 * What the phone holds is a tree (ui/tree in the simple mode, PLAN 14): each received bundle a folder, folded at first, with its
 * datasets in the folders they had on the computer (the manifest's `folder`), and a plain file a leaf. A tap opens a dataset or a
 * file and folds a bundle or a folder; a long press or the row's ⋯ gives the actions (open, forward, send to the computer,
 * remove). A bundle's page lists its datasets in the same tree, and the folds are kept between visits under FOLDS.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('mobile/app', ['ui/base', 'ui/components', 'ui/icons', 'ui/overlays', 'ui/basic', 'ui/fonts', 'ui/theme', 'ui/tree', 'ui/menu', 'platform/p2p', 'ui/qr', 'ui/share/qr-scan', 'platform/storage/idb', 'platform/storage/safari-advice', 'platform/storage/zip', 'platform/files', 'engines/sqlite', 'mobile/field', 'platform/startup-profile', 'platform/storage/handoff'],
    (base, _components, icons, overlays, basic, fonts, _theme, treeMod, _menu, p2p, qr, qrScan, idb, safariAdvice, zip, files, sqlite, fieldMod, startupProfile, handoff) => {
      const { h, t, i18n, replace } = base;
      const { dialog, toast } = overlays;
      const icon = icons.icon;
      const button = basic.button;
      const BUNDLES = 'mobile.bundles';
      /** What waits for the computer, by id, kept so that a page the phone dropped still knows it. */
      const QUEUE = 'mobile.queue';
      const INBOX = 'dataspatium-inbox';
      const PAGE = 50;
      /** The folds of the tree of what the phone holds: received bundles start folded, the folders inside them open. */
      const FOLDS = 'mobile.tree.folds';
      const startsOpen = (id) => !id.startsWith('b:');
      /** More rows than this (bundles, files, folders and datasets) give the tree a search box (F155 a). */
      const SEARCH_FROM = 8;
      const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';

      // ---- storage of received files ----
      async function listBundles() { return (await idb.getSetting(BUNDLES, [])) || []; }
      async function loadBlob(id) { const bytes = await idb.loadBlob('mbundle:' + id); return bytes ? D.require('platform/turns').blob(bytes) : null; }
      /** Changes the list as it is kept now: files that arrive together, or in two tabs, would each write a list without the others. @param {(list: any[]) => any[]} change */
      const changeBundles = (change) => idb.changeSetting(BUNDLES, [], (was) => change(Array.isArray(was) ? was : []));
      async function removeBundle(id) { await changeBundles((list) => list.filter((b) => b.id !== id)); await idb.deleteBlob('mbundle:' + id); }

      /** True when a blob starts as a ZIP does (PK, 3, 4), whatever it is called. @param {Blob} blob */
      async function zipped(blob) {
        try { const b = new Uint8Array(await blob.slice(0, 4).arrayBuffer()); return b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4; } catch (_e) { return false; }
      }
      /** What a received file is: a Dataspatium bundle (with its manifest read) or a plain file; a renamed one by its contents. */
      async function describe(blob, name) {
        const meta = { id: 'b_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name, title: '', size: blob.size, type: blob.type || '', receivedAt: new Date().toISOString(), kind: 'file', datasets: [], message: '', author: '', from: '', counts: null };
        if (/\.zip$/i.test(name) || /zip/.test(blob.type) || await zipped(blob)) {
          try {
            const entries = await zip.readZip(blob);
            if (entries['manifest.json']) {
              const manifest = JSON.parse(zip.text(entries['manifest.json']));
              if (manifest.kind === 'field-form' && manifest.form) { meta.kind = 'form'; meta.title = manifest.form.title || manifest.name || ''; meta.form = manifest.form; meta.datasets = []; return meta; }
              meta.kind = 'bundle';
              meta.title = manifest.name || '';
              meta.author = manifest.author || '';
              meta.message = manifest.message || '';
              meta.datasets = (manifest.datasets || []).filter((d) => d.file && entries[d.file]).map((d) => ({ id: d.id, icon: ICONS[d.kind], name: d.name, rowCount: d.rowCount || 0, columnCount: d.columnCount || 0, file: d.file, folder: d.folder || '' }));
              meta.counts = { charts: (manifest.charts || []).length, dashboards: (manifest.dashboards || []).length, documents: (manifest.documents || []).length, notebooks: (manifest.notebooks || []).length };
            }
          } catch (err) { D.log('mobile', 'not a bundle', name, err); }
        }
        return meta;
      }
      /** Keep a received file: the blob in IndexedDB, the description first in the list. */
      async function keep(blob, name, from) {
        const meta = await describe(blob, name);
        meta.from = from || '';
        await idb.saveBlob('mbundle:' + meta.id, await blob.arrayBuffer());
        await changeBundles((list) => [meta].concat(list));
        return meta;
      }
      /** Files shared into the page by the system share sheet (Web Share Target; sw-coi.js parks them in a cache). */
      async function drainInbox() {
        if (!('caches' in globalThis)) return [];
        const out = [];
        try {
          const cache = await caches.open(INBOX);
          for (const req of await cache.keys()) {
            const res = await cache.match(req);
            if (!res) continue;
            let name = 'fil';
            try { name = decodeURIComponent(res.headers.get('X-Name') || 'fil'); } catch (_err) { /* keep */ }
            out.push(await keep(await res.blob(), name, t('mobile.from.share')));
            await cache.delete(req);
          }
        } catch (err) { D.log('mobile', 'inbox', err); }
        return out;
      }
      /** Forms the app on this device handed over (KPL-19: *Till Mobil här* in Enheter), kept as if received. */
      async function drainLocal() {
        const out = [];
        try { await handoff.each('mobile', async (it) => { out.push(await keep(it.blob, it.name, t('mobile.from.local'))); }); } catch (err) { D.log('mobile', 'handoff', err); }
        return out;
      }

      /** A dataset file inside a bundle, opened read-only for viewing: columns, a row count and paged reads. */
      async function openDataset(blob, entryPath) {
        const entries = await zip.readZip(blob);
        const bytes = entries[entryPath];
        if (!bytes) throw new Error(t('mobile.err.missing', { file: entryPath }));
        const engine = new sqlite.SqliteEngine();
        await engine.start();
        await engine.open((await D.require('platform/turns').copy(bytes)).buffer);
        const colRes = await engine.exec('select name, type, label from _columns order by position');
        const columns = colRes[0] ? colRes[0].values.map((r) => ({ name: String(r[0]), type: String(r[1] || 'text'), label: r[2] ? String(r[2]) : '' })) : [];
        const totalRes = await engine.exec('select count(*) from data');
        const total = totalRes[0] ? Number(totalRes[0].values[0][0]) : 0;
        const where = (filter) => (filter ? { sql: ' where ' + columns.map((c) => `cast(${q(c.name)} as text) like ?`).join(' or '), params: columns.map(() => '%' + filter + '%') } : { sql: '', params: [] });
        const kindRes = await engine.exec("select value from _meta where key = 'kind'");
        const cleanups = [];
        return {
          columns, total, engine, kind: kindRes[0] && kindRes[0].values[0] ? String(kindRes[0].values[0][0]) : 'table',
          /** @param {() => void} fn runs when the view closes */
          onClose(fn) { cleanups.push(fn); },
          async rows(offset, limit, filter) {
            const w = where(filter);
            const res = await engine.exec(`select ${columns.map((c) => q(c.name)).join(', ')} from data${w.sql} limit ${Number(limit) || PAGE} offset ${Number(offset) || 0}`, w.params);
            return res[0] ? res[0].values : [];
          },
          async count(filter) {
            if (!filter) return total;
            const w = where(filter);
            const res = await engine.exec(`select count(*) from data${w.sql}`, w.params);
            return res[0] ? Number(res[0].values[0][0]) : 0;
          },
          close() { for (const fn of cleanups) fn(); engine.terminate(); },
        };
      }

      /** Each kind's symbol, as in the app. The phone page does not load the module that describes the kinds. */
      const ICONS = { document: 'file-text', images: 'images', plan: 'layers', graph: 'share-2', model: 'box', raster: 'image' };
      const PRESS = ['pointerdown', 'pointerup', 'pointercancel', 'click'];
      class Mobile {
        /** @param {HTMLElement} root @param {{hash?: string, certificate?: RTCCertificate}} options */
        constructor(root, options) {
          this.root = root;
          this.options = options || {};
          this.state = { screen: 'start', bundles: [], session: null, bundle: null, view: null, page: 0, filter: '', typed: '', identity: null, advice: null, queue: [], scanning: null, transfers: [] };
          /** What is on its way to the computer, and the key each thing in the queue is sent under. */
          this.sending = /** @type {any[]} */ ([]); this.keys = new Map();
          this.qrEl = null; this.qrFor = null; this.filterTimer = 0; this.transferBox = null; this.destroyed = false;
          /** The tree drawn last (ui/tree), dropped when the next one is drawn. */
          this.treeView = null;
          this.field = new fieldMod.Field(this, { listBundles, removeBundle });
          /** Whether the page is the app's own (m/index.html), so that its scrolling and the browser's Back are too. */
          this.own = this.options.hash === undefined || !!this.options.page;
          /** The screen shown, how deep it lies, and where each one was scrolled to. */
          this.place = { key: 'start', depth: 0 }; this.scrolls = new Map();
          /** The entry in the browser's history that Back on a phone takes instead of leaving the page. */
          this.guard = this.own && !!(history.state && history.state.dmMobile); this.dropping = false;
          this.onPop = (ev) => this.popped(ev);
          this.onRoom = () => this.keepInSight();
          /** A press on something that can be pressed: the page is not drawn anew under it, or its click would be lost (P-1819). */
          this.pressing = false; this.late = false; this.releasing = 0;
          this.onPress = (ev) => {
            // The messages stand over the topmost field: a finger on a field takes them away, so that what is written there is seen (J157).
            if (ev.type === 'pointerdown' && ev.target && ev.target.closest && this.root.contains(ev.target) && ev.target.closest('input, textarea, select')) toast.clearPassing();
            if (ev.type === 'pointerdown') { clearTimeout(this.releasing); this.pressing = !!(ev.target && ev.target.closest && this.root.contains(ev.target) && ev.target.closest('button, a[href], summary, [role="treeitem"], [role="button"]')); if (!this.pressing) this.release(); return; }
            if (!this.pressing) return;
            // The click comes a moment after the finger is lifted, or not at all.
            clearTimeout(this.releasing);
            if (ev.type === 'click') { this.pressing = false; this.releasing = window.setTimeout(() => this.release(), 0); } else this.releasing = window.setTimeout(() => this.release(), 120);
          };
          for (const type of PRESS) window.addEventListener(type, this.onPress, true);
        }
        /** The press is over: what waited to be drawn is drawn. */
        release() { this.pressing = false; if (this.late) this.render(); }
        async init() {
          document.documentElement.lang = i18n.language();
          if (this.own) {
            window.addEventListener('popstate', this.onPop);
            // The app puts each screen where it was left (settle); the browser's own way back came a moment later and moved the page under the finger.
            history.scrollRestoration = 'manual';
            window.addEventListener('resize', this.onRoom); if (window.visualViewport) window.visualViewport.addEventListener('resize', this.onRoom);
          }
          try { this.state.identity = await p2p.identity(); } catch (err) { D.log('mobile', 'identity', err); }
          this.state.bundles = await listBundles();
          this.state.advice = await safariAdvice.pending('mobile', this.options.browser);
          const inbox = await drainInbox();
          if (inbox.length) { this.state.bundles = await listBundles(); toast.show(t('mobile.inbox.received', { n: inbox.length }), { kind: 'ok' }); }
          for (const meta of inbox) await this.field.adopt(meta);
          await this.takeLocal(false);
          await this.field.refresh();
          await this.loadQueue();
          if (this.field.forms().length) this.field.getReady();
          const hash = this.options.hash !== undefined ? this.options.hash : location.hash;
          const m = /#o=([A-Za-z0-9_-]+)/.exec(hash || '');
          if (m) await this.connectTo(m[1]); else this.render();
          // The app in another tab may hand over a form while this page is open: look again when the page comes back.
          if (this.options.hash === undefined) window.addEventListener('focus', () => { this.takeLocal(true).catch((err) => D.log('mobile', 'handoff', err)); });
          if (this.options.hash === undefined) window.addEventListener('hashchange', () => { const mm = /#o=([A-Za-z0-9_-]+)/.exec(location.hash); if (mm) this.connectTo(mm[1]).catch(() => {}); });
        }
        /**
         * Keep what the app on this device handed over, and start its forms. @param {boolean} draw whether to draw the page again
         * @returns {Promise<number>} how many came
         */
        async takeLocal(draw) {
          const got = await drainLocal();
          if (!got.length) return 0;
          this.state.bundles = await listBundles();
          for (const meta of got) await this.field.adopt(meta);
          toast.show(t('mobile.local.received', { n: got.length }), { kind: 'ok' });
          if (draw) { await this.field.refresh(); this.render(); }
          return got.length;
        }
        go(screen) { this.stopScan(); this.state.screen = screen; this.render(); }
        back() {
          const s = this.state;
          if (s.scanning) { this.stopScan(); this.render(); return; }
          if (s.screen === 'field' || s.screen === 'fieldrow') { this.field.back(); return; }
          if (s.screen === 'dataset') { if (s.view) { s.view.close(); s.view = null; } this.go('bundle'); return; }
          if (s.screen === 'connect') { this.closeSession(); }
          this.stopScan();
          this.go('start');
        }
        /** The keyboard came up, or the phone was turned: the field being written in is moved to where it is seen, under the page's head. */
        keepInSight() {
          const at = /** @type {any} */ (document.activeElement);
          if (this.destroyed || !at || !this.root.contains(at) || !at.matches('input, textarea, select')) return;
          const view = window.visualViewport; const head = this.root.querySelector('.dm-m-head');
          const top = (view ? view.offsetTop : 0) + (head ? head.getBoundingClientRect().height : 0); const bottom = view ? view.offsetTop + view.height : window.innerHeight;
          const r = at.getBoundingClientRect();
          if (r.top < top || r.bottom > bottom) window.scrollBy(0, r.height > bottom - top ? r.top - top : (r.top + r.bottom) / 2 - (top + bottom) / 2);
        }
        /** The screen's name, with what it shows, and how many steps Back is from the start page. */
        placeNow() {
          const s = this.state;
          if (s.scanning) return { key: 'scan', depth: 9 };
          const element = this.field.site.element;
          if (s.screen === 'fieldrow') return { key: 'row:' + ((this.field.edit && this.field.edit.id) || ''), depth: 3 };
          if (s.screen === 'field') return element ? { key: 'element:' + element.guid, depth: 2 } : { key: 'field', depth: 1 };
          return { key: s.screen, depth: s.screen === 'start' ? 0 : s.screen === 'dataset' ? 2 : 1 };
        }
        /** After a drawing: a new screen from its top, one gone back to where it was left, and Back on the phone kept to the app. @param {number} y */
        settle(y) {
          if (!this.own) return;
          const now = this.placeNow(); const was = this.place;
          const to = now.key === was.key ? y : now.depth < was.depth ? this.scrolls.get(now.key) || 0 : 0;
          if (now.key !== was.key) this.scrolls.set(was.key, y);
          this.place = now;
          if (Math.abs(window.scrollY - to) > 1) window.scrollTo(0, to);
          if (now.key !== was.key) toast.placeAnew();
          if (this.dropping) return;
          if (now.depth && !this.guard) { history.pushState({ dmMobile: 1 }, ''); this.guard = true; }
          else if (!now.depth && this.guard) { this.dropping = true; history.back(); }
        }
        /** Back pressed on the phone (or its gesture): one step back in the app, an open dialog first; from the start page it leaves. @param {PopStateEvent} ev */
        popped(ev) {
          if (this.destroyed) return;
          if (this.dropping) { this.dropping = false; this.guard = false; this.settle(window.scrollY); return; }
          if (ev.state && ev.state.dmMobile) { this.guard = true; this.settle(window.scrollY); return; }
          if (!this.guard) return;
          this.guard = false;
          // A computer's link put in the address is taken by hashchange.
          if (/#o=/.test(location.hash)) return;
          const open = Array.from(document.querySelectorAll('dialog[open]')).pop();
          if (open) { open.dispatchEvent(new Event('cancel', { cancelable: true })); this.settle(window.scrollY); return; }
          this.back();
        }
        subtitle(b) {
          const date = i18n.formatDateTime(b.receivedAt);
          const size = i18n.formatBytes(b.size);
          const main = b.kind === 'bundle' ? t('mobile.sub.bundle', { n: i18n.formatNumber(b.datasets.length), size, date }) : t('mobile.sub.file', { size, date });
          return b.from ? main + ' · ' + t('mobile.from', { name: b.from }) : main;
        }
        item(ic, name, sub, onClick) {
          const btn = h('button', { class: 'dm-m-item', type: 'button' }, ic, h('span', { class: 'dm-m-item-text' }, h('span', { class: 'dm-m-item-name', text: name }), h('span', { class: 'dm-m-item-sub', text: sub })), icon('chevron-right', 18));
          btn.addEventListener('click', onClick);
          return btn;
        }

        // ---- the tree of what the phone holds ----
        /** A bundle's datasets as tree nodes, in the folders they had on the computer (the folders first, by name). */
        datasetNodes(b) {
          const folder = (path, name) => ({ path, name, folders: new Map(), items: [], count: 0 });
          const top = folder('', '');
          for (const d of b.datasets) {
            let at = top;
            for (const seg of String(d.folder || '').split('/').filter(Boolean)) {
              if (!at.folders.has(seg)) at.folders.set(seg, folder(at.path ? at.path + '/' + seg : seg, seg));
              at = at.folders.get(seg);
              at.count++;
            }
            at.items.push(d);
          }
          const byName = (x, y) => x.name.localeCompare(y.name, i18n.locale());
          const walk = (f) => Array.from(f.folders.values()).sort(byName)
            .map((c) => ({ id: 'f:' + b.id + ':' + c.path, label: c.name, count: c.count, children: walk(c), rowAttrs: { 'data-folder': c.path } }))
            .concat(f.items.map((d) => ({
              id: 'd:' + b.id + ':' + d.id, label: d.name, icon: d.icon || 'table', data: { bundle: b, dataset: d }, rowAttrs: { 'data-dataset': d.id },
              sub: t('mobile.dataset.sub', { rows: i18n.formatNumber(d.rowCount || 0), cols: i18n.formatNumber(d.columnCount || 0) }),
            })));
          return walk(top);
        }
        /** Each received bundle and file, with its actions behind ⋯ and what waits for the computer marked. */
        receivedNodes(kept) {
          return kept.map((b) => {
            const name = b.title || b.name;
            const more = /** @type {any} */ (h('dm-menu-button', { label: t('tree.menu', { name }), icon: 'more-horizontal', 'icon-only': true, variant: 'ghost', 'data-actions': b.id }));
            more.items = () => this.bundleItems(b);
            const queued = this.state.queue.some((x) => x.id === b.id);
            return {
              id: 'b:' + b.id, label: name, icon: b.kind === 'bundle' ? 'package' : 'file', sub: this.subtitle(b), data: { bundle: b },
              children: b.kind === 'bundle' && b.datasets.length ? this.datasetNodes(b) : undefined,
              badges: queued ? [{ text: t('mobile.tree.queued'), kind: 'accent' }] : undefined, trailing: more, rowAttrs: { 'data-bundle': b.id },
            };
          });
        }
        bundleItems(b) {
          const fail = (err) => this.fail(err);
          return [
            { id: 'open', label: t('mobile.tree.open'), icon: b.kind === 'bundle' ? 'package' : 'file', onSelect: () => { this.openBundle(b.id).catch(fail); } },
            { id: 'forward', label: t('mobile.forward'), icon: 'share-2', onSelect: () => { this.forward(b).catch(fail); } },
            p2p.supported() ? { id: 'computer', label: t('mobile.send.computer'), icon: 'monitor', onSelect: () => this.queueForComputer(b) } : null,
            { separator: true },
            { id: 'delete', label: t('mobile.delete'), icon: 'trash-2', danger: true, onSelect: () => { this.deleteBundle(b).catch(fail); } },
          ];
        }
        /** The snabbmeny of a row: a bundle's or a file's actions; a dataset opens, or shows its bundle's page. */
        treeMenu(node) {
          const x = node.data || {};
          if (x.dataset) {
            return [
              { id: 'open', label: t('mobile.tree.open'), icon: x.dataset.icon || 'table', onSelect: () => { this.activateNode(node); } },
              { id: 'bundle', label: t('mobile.tree.bundle'), icon: 'package', onSelect: () => { this.openBundle(x.bundle.id).catch((err) => this.fail(err)); } },
            ];
          }
          return x.bundle ? this.bundleItems(x.bundle) : [];
        }
        /** A tap: a dataset opens, and so does a file or a bundle without datasets; a bundle or a folder folds (false). */
        activateNode(node) {
          const x = node.data || {};
          if (x.dataset) { this.state.bundle = x.bundle; this.openDatasetView(x.bundle, x.dataset).catch((err) => this.fail(err)); return true; }
          if (x.bundle && !Array.isArray(node.children)) { this.openBundle(x.bundle.id).catch((err) => this.fail(err)); return true; }
          return false;
        }
        /**
         * A search box over the tree when the phone holds many rows (F155 a): the tree shows the rows whose names match, with the
         * bundles and folders they are in; the tree is filtered in place, so the box keeps its focus. Null when there are few rows.
         * @param {any[]} nodes the tree's nodes
         */
        treeSearch(nodes) {
          const s = this.state;
          const all = [];
          const walk = (list) => { for (const n of list || []) { all.push(n); walk(n.children); } };
          walk(nodes);
          if (all.length <= SEARCH_FROM && !s.treeFilter) return null;
          const matches = (needle) => !needle || all.some((n) => String(n.label || '').toLowerCase().includes(needle));
          const none = h('p', { class: 'dm-help', 'data-tree-nomatch': '', text: t('mobile.tree.nomatch') });
          const box = /** @type {any} */ (h('dm-input', { type: 'search', label: t('mobile.tree.search'), placeholder: t('mobile.tree.search.placeholder'), 'data-tree-search': '' }));
          box.value = s.treeFilter || '';
          none.hidden = matches(String(box.value).trim().toLowerCase());
          box.addEventListener('input', () => {
            s.treeFilter = String(box.value || '');
            none.hidden = matches(s.treeFilter.trim().toLowerCase());
            if (this.treeView) this.treeView.update({ filter: s.treeFilter });
          });
          return h('div', { class: 'dm-stack-xs' }, box, none);
        }
        /** A tree of rows of 48 px with guide lines; the one drawn before is dropped. */
        tree(label, nodes, extra) {
          if (this.treeView) this.treeView.destroy();
          const view = treeMod.create(Object.assign({ label, nodes, simple: true, guides: true, memory: FOLDS, defaultOpen: startsOpen, onActivate: (node) => this.activateNode(node) }, extra || {}));
          view.el.classList.add('dm-m-tree');
          this.treeView = view;
          return view.el;
        }

        // ---- connection ----
        closeSession() { if (this.state.session) { try { this.state.session.close(); } catch (_err) { /* ignore */ } } this.state.session = null; this.qrEl = null; this.qrFor = null; }
        async connectTo(code) {
          this.stopScan();
          this.closeSession();
          // An offer that names a STUN server (the computer's setting) is answered through it too, once the phone has said yes.
          let config;
          try {
            const st = p2p.decodePayload(code).st;
            if (st && p2p.validStun(st)) { await D.require('platform/consent').require('stun', { host: p2p.stunHost(st), url: st }); config = { iceServers: [{ urls: st }] }; }
          } catch (err) { if (!(err && err.name === 'ConsentError')) D.log('mobile', 'stun', err); }
          const session = p2p.answer(code, Object.assign({ certificate: this.options.certificate }, config ? { config } : {}));
          this.state.session = session;
          this.state.transfers = [];
          this.state.screen = 'connect';
          // The computer hears that a file came once it is kept here.
          session.keep = (item) => keep(item.blob, item.name, (session.peerInfo && session.peerInfo.name) || '');
          session.on('state', () => this.render());
          session.on('answer', () => this.render());
          session.on('hello', () => { this.render(); if (this.state.queue.length && session.state === 'connected') this.sendQueued().catch((err) => this.fail(err)); });
          session.on('error', (err) => { this.fail(err); });
          session.on('offer', (o) => this.onOffer(session, o).catch((err) => this.fail(err)));
          session.on('progress', (p) => this.onProgress(p));
          session.on('item', (item) => this.onItem(session, item).catch((err) => this.fail(err)));
          session.on('delivered', (msg) => { const row = this.state.transfers.find((x) => x.id === msg.id && x.direction === 'out'); if (row) { row.done = !!msg.ok; this.renderTransfers(); } });
          session.on('paired', () => { toast.show(t('mobile.paired'), { kind: 'ok' }); this.render(); });
          if (this.options.hash === undefined && /#o=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
          this.render();
          return session;
        }
        fail(err) { const msg = (err && err.message) || String(err); D.log('mobile', msg); toast.show(msg, { kind: 'error' }); this.render(); }
        statusText(session) {
          switch (session.state) {
            case 'new': case 'gathering': return t('mobile.status.preparing');
            case 'connecting': return t('mobile.status.connecting');
            case 'connected': return t('mobile.status.connected', { name: (session.peerInfo && session.peerInfo.name) || (session.remote && session.remote.name) || '…' });
            case 'disconnected': case 'closed': return t('mobile.status.closed');
            case 'failed': return t('mobile.status.failed', { error: session.error || '' });
            default: return session.state;
          }
        }
        async onOffer(session, offer) {
          const list = h('ul', { class: 'dm-stack-sm' }, offer.items.map((it) => h('li', { text: `${it.name} (${i18n.formatBytes(it.size)})` })));
          const body = h('div', { class: 'dm-stack' }, h('p', { text: t('mobile.incoming.hint') }), list, h('p', { class: 'dm-m-code', text: session.code || '' }));
          const ok = await dialog.open({ title: t('mobile.incoming.title', { name: (session.peerInfo && session.peerInfo.name) || '' }), careful: 'mobile.incoming', body, actions: [{ label: t('mobile.incoming.reject'), value: false }, { label: t('mobile.incoming.accept'), variant: 'primary', value: true, primary: true }] });
          if (ok === true) offer.accept(); else offer.reject();
        }
        onProgress(p) {
          let row = this.state.transfers.find((x) => x.id === p.id && x.direction === p.direction);
          if (!row) { row = { id: p.id, name: p.name, size: p.size, received: 0, direction: p.direction, done: false }; this.state.transfers.push(row); if (!this.transferBox || !this.transferBox.isConnected) this.render(); }
          row.received = p.received;
          this.renderTransfers();
        }
        async onItem(session, item) {
          const row = this.state.transfers.find((x) => x.id === item.id && x.direction === 'in');
          if (row) { row.done = true; row.received = item.size; }
          const kept = item.kept;
          this.state.bundles = await listBundles();
          await this.field.adopt(kept);
          toast.show(t('mobile.received', { name: item.name }), { kind: 'ok' });
          this.render();
        }
        async sendItems(items) {
          const session = this.state.session;
          if (!session || session.state !== 'connected') { toast.show(t('p2p.err.notconnected'), { kind: 'warn' }); return null; }
          const res = await session.send(items);
          if (res.confirmed.length) toast.show(t('mobile.send.done', { n: res.confirmed.length }), { kind: 'ok' });
          else toast.show(t('devices.rejected'), { kind: 'warn' });
          return res;
        }
        async sendFiles() {
          const picked = await files.pick({ multiple: true });
          if (!picked.length) return;
          await this.sendItems(picked.map((f) => ({ name: f.name, type: f.type, data: f, kind: /\.zip$/i.test(f.name) ? 'bundle' : 'file' })));
        }
        async sendStored() {
          const chosen = new Set();
          const switches = this.state.bundles.filter((b) => b.kind !== 'form').map((b) => { const sw = /** @type {any} */ (h('dm-switch', { label: (b.title || b.name) + ' (' + i18n.formatBytes(b.size) + ')' })); sw.addEventListener('change', () => { if (sw.checked) chosen.add(b.id); else chosen.delete(b.id); }); return sw; });
          const ok = await dialog.open({ title: t('mobile.send.choose'), careful: 'mobile.send', body: h('div', { class: 'dm-stack-sm' }, switches), actions: [{ label: t('common.cancel'), value: false }, { label: t('devices.send'), variant: 'primary', value: true, primary: true }] });
          if (ok !== true || !chosen.size) return;
          const items = [];
          for (const b of this.state.bundles) if (chosen.has(b.id)) { const blob = await loadBlob(b.id); if (blob) items.push({ name: b.name, type: b.type, data: blob, kind: b.kind }); }
          await this.sendItems(items);
        }
        async sendQueued() {
          const queue = this.state.queue.slice();
          // It is kept on the phone until the computer has it: a page closed meanwhile sends it again.
          this.sending = this.sending.concat(queue); this.state.queue = [];
          const gone = () => { this.sending = this.sending.filter((b) => !queue.includes(b)); };
          // What did not leave the phone waits for the next connection.
          const wait = () => { gone(); this.setQueue(queue.filter((b) => !this.state.queue.some((x) => x.id === b.id)).concat(this.state.queue)); };
          const items = [];
          const after = [];
          try {
            for (const b of queue) {
              // Rows from the field are packed when the computer is there, and marked as sent when it has them.
              const key = this.keys.get(b.id);
              if (b.build) { const built = await b.build(); items.push(...built.items.map((it, i) => Object.assign({ key: `${key}:${i}` }, it))); after.push(built.done); continue; }
              const blob = await loadBlob(b.id);
              if (blob) items.push({ key, name: b.name, type: b.type, data: blob, kind: b.kind });
            }
            if (items.length) {
              const res = await this.sendItems(items);
              if (!res) wait(); else for (const done of after) await done(res);
            }
            if (this.sending.includes(queue[0])) { gone(); this.setQueue(this.state.queue); }
          } catch (err) { wait(); throw err; }
          this.render();
        }
        queueForComputer(b) { return this.enqueue(b); }
        /** What waits, now and after a reload, with what is on its way; each with a key it is sent under every time, by which the computer knows it again. @param {any[]} list @returns {Promise<void>} once it is written on the phone */
        setQueue(list) {
          this.state.queue = list;
          const kept = this.sending.filter((b) => !list.some((x) => x.id === b.id)).concat(list);
          for (const id of Array.from(this.keys.keys())) if (!kept.some((x) => x.id === id)) this.keys.delete(id);
          for (const x of kept) if (!this.keys.has(x.id)) this.keys.set(x.id, p2p.newKey());
          return idb.setSetting(QUEUE, kept.map((x) => ({ id: x.id, all: !!x.all, key: this.keys.get(x.id) }))).catch((err) => D.log('mobile', 'queue', err));
        }
        /** What waited when the page was closed, as far as it is still on the phone. */
        async loadQueue() {
          const kept = (await idb.getSetting(QUEUE, [])) || [];
          for (const k of kept) if (k.key) this.keys.set(k.id, k.key);
          this.state.queue = kept.map((k) => {
            const form = this.field.forms().find((b) => 'form:' + b.form.id === k.id);
            return form ? this.field.queued(form.form, k.all) : this.state.bundles.find((b) => b.id === k.id) || null;
          }).filter(Boolean);
          // Kept before things had keys.
          if (kept.some((k) => !k.key)) await this.setQueue(this.state.queue);
        }
        /** To wait for the computer, with what waits already; the same thing twice goes once. Said to wait only when it is written, so that the page may be closed then. @param {any} item with an id */
        async enqueue(item) { await this.setQueue(this.state.queue.filter((x) => x.id !== item.id).concat([item])); toast.show(t('mobile.queue.hint'), { kind: 'info' }); this.go('start'); }

        /** @param {string} id what is gone from the phone */
        dequeue(id) { this.setQueue(this.state.queue.filter((x) => x.id !== id)); }

        // ---- scanning ----
        canScan() { return qrScan.available(); }
        /**
         * Read QR codes with the camera until one passes `test`; its text, or null when the scan stops: the code of a computer to
         * pair with, and a control point's (mobile/field). Read by the browser itself or by jsQR (ui/share/qr-scan).
         * The page shows the camera's place and Avbryt at once, whatever the screen, and never waits for the picture to start.
         * @param {(text: string) => boolean} test @param {string} [hint] what to point the camera at @returns {Promise<string|null>}
         */
        async scanText(test, hint = t('mobile.scan.hint')) {
          if (!this.canScan()) return null;
          const read = await qrScan.reader();
          // The browser's own words for a refusal are English and say nothing of what to do.
          const told = (err) => Object.assign(new Error(t(err && /^(NotAllowed|Security)Error$/.test(err.name) ? 'mobile.scan.refused' : 'mobile.scan.nocamera')), { name: (err && err.name) || 'Error', cause: err });
          const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).catch((err) => { throw told(err); });
          const video = /** @type {HTMLVideoElement} */ (h('video', { class: 'dm-m-video', autoplay: '', playsinline: '', muted: '' }));
          video.muted = true;
          const scanning = { stream, video, hint };
          this.stopScan();
          this.state.scanning = scanning;
          video.srcObject = stream;
          this.render();
          return new Promise((resolve, reject) => {
            const play = () => {
              video.play().catch((err) => {
                // Moved in the page while it started: the loop starts it again.
                if (this.state.scanning !== scanning || (err && err.name === 'AbortError')) return;
                this.stopScan(); this.render(); reject(told(err));
              });
            };
            const loop = async () => {
              if (this.state.scanning !== scanning) { resolve(null); return; }
              if (video.paused) play();
              try {
                const hit = (await read(video)).find((text) => test(text));
                if (hit && this.state.scanning === scanning) { this.stopScan(); this.render(); resolve(hit); return; }
              } catch (_err) { /* frame not ready */ }
              setTimeout(loop, 250);
            };
            loop();
          });
        }
        async scan() {
          if (!this.canScan()) { await this.pasteCode(); return; }
          try {
            const m = /#o=([A-Za-z0-9_-]+)/.exec(await this.scanText((text) => /#o=[A-Za-z0-9_-]/.test(text)) || '');
            if (m) await this.connectTo(m[1]);
          } catch (err) { this.fail(err); }
        }
        stopScan() { const s = this.state.scanning; if (s) { try { s.stream.getTracks().forEach((tr) => tr.stop()); } catch (_err) { /* ignore */ } this.state.scanning = null; } }
        async pasteCode() {
          const code = await dialog.prompt(t('mobile.paste.label'), { title: t('mobile.paste'), value: '' });
          if (code && String(code).trim()) await this.connectTo(String(code).trim());
        }

        // ---- bundles and viewing ----
        async openBundle(id) { const b = this.state.bundles.find((x) => x.id === id); if (!b) return; this.state.bundle = b; this.go('bundle'); }
        async openDatasetView(b, d) {
          const blob = await loadBlob(b.id);
          if (!blob) { toast.show(t('mobile.err.missing', { file: b.name }), { kind: 'error' }); return; }
          if (this.state.view) this.state.view.close();
          const view = await openDataset(blob, d.file);
          this.state.view = Object.assign({ name: d.name, data: [], shown: view.total }, view);
          this.state.page = 0; this.state.filter = ''; this.state.typed = '';
          this.go('dataset');
          await this.loadRows();
        }
        async loadRows() {
          const v = this.state.view;
          if (!v) return;
          const filter = this.state.filter;
          v.shown = await v.count(filter);
          const maxPage = Math.max(0, Math.ceil(v.shown / PAGE) - 1);
          if (this.state.page > maxPage) this.state.page = maxPage;
          v.data = await v.rows(this.state.page * PAGE, PAGE, filter);
          // The dataset in its own form; the rows stay one step away.
          v.own = await D.require('mobile/kind-views').render(v).catch((err) => { D.log('mobile', 'view', err); return null; });
          if (this.state.view === v) this.render();
        }
        async forward(b) {
          const blob = await loadBlob(b.id);
          if (!blob) return;
          const file = new File([blob], b.name, { type: b.type || 'application/octet-stream' });
          if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
            try { await navigator.share({ files: [file], title: b.title || b.name }); } catch (err) { if (!err || err.name !== 'AbortError') this.fail(err); }
          } else files.download(file, b.name);
        }
        async deleteBundle(b) {
          if (!(await dialog.confirm(t('mobile.delete.confirm', { name: b.title || b.name }), { danger: true }))) return;
          await removeBundle(b.id);
          this.state.bundles = await listBundles();
          this.state.bundle = null;
          this.dequeue(b.id);
          this.go('start');
        }

        // ---- rendering ----
        header() {
          const s = this.state;
          const back = s.screen !== 'start' ? button({ label: t('mobile.back'), icon: 'chevron-left', 'icon-only': true, variant: 'ghost', onClick: () => this.back() }) : h('span', { class: 'dm-m-logo' }, icon('smartphone', 22));
          const title = s.screen === 'field' || s.screen === 'fieldrow' ? this.field.title() : s.screen === 'bundle' && s.bundle ? (s.bundle.title || s.bundle.name) : s.screen === 'dataset' && s.view ? s.view.name : s.screen === 'connect' ? t('mobile.connect.title') : s.screen === 'settings' ? t('mobile.settings') : t('mobile.title');
          const settings = s.screen === 'start' ? button({ label: t('mobile.settings'), icon: 'settings', 'icon-only': true, variant: 'ghost', onClick: () => this.go('settings') }) : null;
          return h('header', { class: 'dm-m-head' }, back, h('h1', { class: 'dm-m-title', text: title }), h('span', { class: 'dm-m-version', 'data-app-version': D.version, text: D.version }), settings);
        }
        transfersEl() {
          this.transferBox = h('div', { class: 'dm-m-progress' });
          this.renderTransfers();
          return this.transferBox;
        }
        renderTransfers() {
          if (!this.transferBox) return;
          replace(this.transferBox, this.state.transfers.map((x) => {
            const pct = x.size ? Math.round(100 * x.received / x.size) : 0;
            return h('div', { class: 'dm-stack-xs' }, h('div', { class: 'dm-row' }, icon(x.direction === 'in' ? 'download' : 'upload', 16), h('span', { class: 'dm-grow dm-truncate', text: x.name }), h('span', { class: 'dm-help', text: x.done ? t(x.direction === 'in' ? 'devices.received' : 'devices.delivered') : pct + ' %' })), h('dm-progress', { value: String(pct), label: x.name }));
          }));
        }
        /** The camera while a code is looked for, instead of the screen the scan was started from. */
        scanScreen() {
          const s = this.state;
          return [h('section', { class: 'dm-m-card' }, h('p', { class: 'dm-help', text: s.scanning.hint }), s.scanning.video, h('div', { class: 'dm-m-actions' }, button({ label: t('mobile.scan.cancel'), icon: 'x', onClick: () => { this.stopScan(); this.render(); } })))];
        }
        /** In Safari, until the user has read it: why the page belongs on the home screen (P-583). */
        adviceCard() {
          const where = this.state.advice;
          if (!where) return null;
          const read = () => { this.state.advice = null; this.render(); safariAdvice.given('mobile').catch((err) => D.log('mobile', 'advice', err)); };
          return h('section', { class: 'dm-m-card', 'data-mobile-advice': where }, h('p', { class: 'dm-help', text: t('safari.advice.' + where) }),
            h('div', { class: 'dm-m-actions' }, button({ label: t('safari.advice.read'), icon: 'check', onClick: read })));
        }
        startScreen() {
          const s = this.state;
          const canScan = this.canScan();
          const connectCard = h('section', { class: 'dm-m-card' },
            h('h2', { text: t('mobile.connect.title') }),
            h('p', { class: 'dm-help', text: p2p.supported() ? t('mobile.connect.hint') : t('mobile.unsupported') }),
            s.queue.length ? h('div', { class: 'dm-m-queue' }, h('p', { text: t('mobile.queue', { name: s.queue.map((x) => x.title || x.name).join(', ') }) }),
              button({ label: t('mobile.queue.drop'), icon: 'x', variant: 'ghost', title: t('mobile.queue.drop.hint'), 'data-queue-drop': '', onClick: () => { this.setQueue([]); this.render(); } })) : null,
            p2p.supported() ? h('div', { class: 'dm-m-actions' },
              canScan ? button({ label: t('mobile.scan'), icon: 'scan-line', variant: 'primary', onClick: () => this.scan() }) : null,
              button({ label: t('mobile.paste'), icon: 'clipboard-paste', variant: canScan ? 'default' : 'primary', onClick: () => this.pasteCode() })) : null);
          const kept = s.bundles.filter((b) => b.kind !== 'form');
          const nodes = kept.length ? this.receivedNodes(kept) : [];
          const list = kept.length
            ? this.tree(t('mobile.received.title'), nodes, { menu: (node) => this.treeMenu(node), filter: s.treeFilter || '' })
            : h('p', { class: 'dm-help', text: t('mobile.received.none') });
          const receivedCard = h('section', { class: 'dm-m-card' }, h('h2', { text: t('mobile.received.title') }), this.treeSearch(nodes), list);
          // The models on the server open in the whole app, which is the phone's model view (PLAN 25 T2, F505 a).
          const modelsCard = h('section', { class: 'dm-m-card', 'data-mobile-models': '' }, h('h2', { text: t('mobile.models.title') }), h('p', { class: 'dm-help', text: t('mobile.models.hint') }),
            h('div', { class: 'dm-m-actions' }, button({ label: t('mobile.models.open'), icon: 'box', title: t('mobile.models.hint'), onClick: () => { location.href = '../#/inhamta'; } })));
          return [this.field.startCard(), this.adviceCard(), connectCard, modelsCard, receivedCard].filter(Boolean);
        }
        connectScreen() {
          const s = this.state; const session = s.session;
          if (!session) return [h('section', { class: 'dm-m-card' }, h('p', { class: 'dm-help', text: t('mobile.status.closed') }))];
          const parts = [h('p', { class: 'dm-m-status', 'data-state': session.state, text: this.statusText(session) })];
          if (session.state !== 'connected' && !session.paired && session.answerCode) {
            parts.push(h('p', { class: 'dm-help', text: t('mobile.code.hint') }), h('p', { class: 'dm-m-identity', text: session.answerCode }));
            if (this.qrFor !== session.answerPayload) { this.qrFor = session.answerPayload; this.qrEl = null; qr.element(session.answerPayload, { size: 200, label: t('mobile.code.qr') }).then((svg) => { if (this.qrFor === session.answerPayload) { this.qrEl = svg; this.render(); } }).catch(() => {}); }
            if (this.qrEl) parts.push(h('div', { class: 'dm-m-qr' }, this.qrEl));
          }
          if (session.state === 'connected') {
            parts.push(h('div', { class: 'dm-m-verify' }, h('span', { class: 'dm-help', text: t('mobile.verify') }), h('span', { class: 'dm-m-code', text: session.code || '' }), h('span', { class: 'dm-help', text: t('mobile.verify.help') })));
            parts.push(h('p', { class: 'dm-help', text: t('mobile.waiting.offer') }));
            parts.push(h('div', { class: 'dm-m-actions' },
              button({ label: t('mobile.send.files'), icon: 'upload', onClick: () => this.sendFiles().catch((err) => this.fail(err)) }),
              s.bundles.some((b) => b.kind !== 'form') ? button({ label: t('mobile.send.bundle'), icon: 'package', onClick: () => this.sendStored().catch((err) => this.fail(err)) }) : null,
              button({ label: t('mobile.disconnect'), icon: 'x', variant: 'ghost', onClick: () => { this.closeSession(); this.go('start'); } })));
          } else if (session.state === 'failed' || session.state === 'closed' || session.state === 'disconnected') {
            parts.push(h('div', { class: 'dm-m-actions' }, button({ label: t('mobile.back.start'), icon: 'chevron-left', onClick: () => this.go('start') })));
          }
          parts.push(this.transfersEl());
          return [h('section', { class: 'dm-m-card' }, parts)];
        }
        bundleScreen() {
          const b = this.state.bundle;
          if (!b) return this.startScreen();
          const info = h('section', { class: 'dm-m-card' },
            h('p', { class: 'dm-help', text: this.subtitle(b) }),
            b.author ? h('p', { class: 'dm-help', text: t('mobile.from', { name: b.author }) }) : null,
            b.message ? h('p', { text: b.message }) : null,
            h('div', { class: 'dm-m-actions' },
              button({ label: t('mobile.forward'), icon: 'share-2', variant: 'primary', onClick: () => this.forward(b).catch((err) => this.fail(err)) }),
              p2p.supported() ? button({ label: t('mobile.send.computer'), icon: 'monitor', onClick: () => this.queueForComputer(b) }) : null,
              button({ label: t('mobile.delete'), icon: 'trash-2', variant: 'danger', onClick: () => this.deleteBundle(b).catch((err) => this.fail(err)) })));
          // The same folders and folds as in the tree on the start page; the bundle's actions are the buttons above.
          const ds = b.datasets.length
            ? this.tree(t('mobile.datasets'), this.datasetNodes(b))
            : h('p', { class: 'dm-help', text: b.kind === 'bundle' ? t('mobile.datasets.none') : t('mobile.file.plain') });
          return [info, h('section', { class: 'dm-m-card' }, h('h2', { text: t('mobile.datasets') }), ds)];
        }
        datasetScreen() {
          const v = this.state.view;
          if (!v) return this.bundleScreen();
          const filter = /** @type {any} */ (h('dm-input', { label: t('mobile.filter'), placeholder: t('mobile.filter.placeholder'), 'data-mobile-filter': '' }));
          // What is being typed, not what the rows were read for: the page may be drawn between two letters.
          filter.value = this.state.typed;
          filter.addEventListener('input', () => { this.state.typed = filter.value; clearTimeout(this.filterTimer); this.filterTimer = setTimeout(() => { this.state.filter = filter.value; this.state.page = 0; this.loadRows().catch((err) => this.fail(err)); }, 300); });
          const from = v.shown ? this.state.page * PAGE + 1 : 0;
          const to = Math.min(v.shown, (this.state.page + 1) * PAGE);
          const prev = button({ label: t('mobile.prev'), icon: 'chevron-left', 'icon-only': true, onClick: () => { this.state.page--; this.loadRows().catch((err) => this.fail(err)); } });
          const next = button({ label: t('mobile.next'), icon: 'chevron-right', 'icon-only': true, onClick: () => { this.state.page++; this.loadRows().catch((err) => this.fail(err)); } });
          prev.disabled = this.state.page === 0;
          next.disabled = to >= v.shown;
          const pager = h('div', { class: 'dm-m-pager' }, prev, h('span', { class: 'dm-help', text: t('mobile.rows.range', { from: i18n.formatNumber(from), to: i18n.formatNumber(to), total: i18n.formatNumber(v.shown) }) }), next);
          const numeric = (c) => /^(number|integer|float|real)$/.test(c.type);
          const table = h('table', { class: 'dm-m-table' },
            h('thead', null, h('tr', null, v.columns.map((c) => h('th', { text: c.label || c.name, scope: 'col' })))),
            h('tbody', null, (v.data || []).map((r) => h('tr', null, r.map((cell, i) => h('td', { class: numeric(v.columns[i]) ? 'dm-num' : '', text: cell === null || cell === undefined ? '' : (typeof cell === 'number' ? i18n.formatNumber(cell) : String(cell)), 'data-long': typeof cell === 'string' && cell.length > 24 ? '' : null }))))));
          const rowsPart = h('div', { class: 'dm-m-table-wrap' }, table);
          // What has a form of its own shows it, with the rows behind a choice.
          if (v.own) {
            const more = h('details', { class: 'dm-more', open: this.state.rowsOpen ? '' : null }, h('summary', { text: t('mobile.rows') }), rowsPart);
            more.addEventListener('toggle', () => { this.state.rowsOpen = more.open; });
            return [h('section', { class: 'dm-m-card' }, filter, pager, v.own, more)];
          }
          return [h('section', { class: 'dm-m-card' }, filter, pager, rowsPart)];
        }
        settingsScreen() {
          const id = this.state.identity;
          const nameIn = /** @type {any} */ (h('dm-input', { label: t('mobile.name'), 'data-mobile-name': '' }));
          nameIn.value = this.state.typedName !== undefined ? this.state.typedName : id ? id.name : '';
          nameIn.addEventListener('input', () => { this.state.typedName = nameIn.value; });
          const save = button({ label: t('common.save'), icon: 'check', onClick: async () => { await p2p.setDeviceName(nameIn.value); this.state.identity = await p2p.identity(); this.state.typedName = undefined; toast.show(t('mobile.name.saved'), { kind: 'ok' }); this.render(); } });
          const lang = /** @type {any} */ (h('dm-select', { label: t('mobile.language') }));
          // Each language in its own name; the reload loads only the chosen language's dictionary (src/boot.js).
          lang.options = i18n.LANGUAGES.map((l) => ({ value: l.code, label: l.label }));
          lang.value = i18n.language();
          lang.addEventListener('change', () => { i18n.setLanguage(lang.value); location.reload(); });
          const appLink = h('a', { class: 'dm-m-link', href: '../' }, icon('monitor', 20), h('span', { text: t('mobile.open.app') }));
          return [h('section', { class: 'dm-m-card' }, h('div', { class: 'dm-row-end' }, nameIn, save), h('p', { class: 'dm-help', text: t('mobile.identity') }), h('p', { class: 'dm-m-identity', text: id ? id.code : '' }), lang, appLink)];
        }
        render() {
          if (this.destroyed) return;
          if (this.pressing) { this.late = true; return; }
          this.late = false;
          const s = this.state;
          const content = s.scanning ? this.scanScreen() : s.screen === 'field' ? this.field.formScreen() : s.screen === 'fieldrow' ? this.field.rowScreen() : s.screen === 'connect' ? this.connectScreen() : s.screen === 'bundle' ? this.bundleScreen() : s.screen === 'dataset' ? this.datasetScreen() : s.screen === 'settings' ? this.settingsScreen() : this.startScreen();
          const y = window.scrollY;
          const writing = this.writing();
          replace(this.root, h('div', { class: 'dm-m' }, this.header(), h('main', { class: 'dm-m-main' }, content)));
          this.settle(y);
          writing();
        }
        /** The field being written in keeps the focus and the caret when the page is drawn anew, or the keyboard goes: the call puts them back. */
        writing() {
          const at = /** @type {any} */ (document.activeElement); const host = at && this.root.contains(at) && at.matches('input, textarea') ? at.closest('dm-input') : null;
          const name = host && host.getAttributeNames().find((n) => n.startsWith('data-') && n !== 'data-invalid');
          if (!name) return () => {};
          const key = this.placeNow().key; const sel = `dm-input[${name}="${CSS.escape(host.getAttribute(name) || '')}"]`; let caret = null;
          try { caret = [at.selectionStart, at.selectionEnd]; } catch (_e) { /* a date has none */ }
          return () => {
            const el = this.placeNow().key === key ? /** @type {any} */ (this.root.querySelector(sel + ' :is(input, textarea)')) : null;
            if (!el) return;
            el.focus({ preventScroll: true });
            try { if (caret && caret[0] !== null) el.setSelectionRange(caret[0], caret[1]); } catch (_e) { /* a date has none */ }
          };
        }
        destroy() { this.destroyed = true; clearTimeout(this.releasing); for (const type of PRESS) window.removeEventListener(type, this.onPress, true); window.removeEventListener('popstate', this.onPop); window.removeEventListener('resize', this.onRoom); if (window.visualViewport) window.visualViewport.removeEventListener('resize', this.onRoom); if (this.treeView) this.treeView.destroy(); this.field.destroy(); this.stopScan(); this.closeSession(); if (this.state.view) this.state.view.close(); }
      }

      /** @param {HTMLElement} root @param {{hash?: string, certificate?: RTCCertificate, browser?: any, page?: boolean}} [options] `browser` stands in for the browser and `page` for the app's own page in tests */
      async function start(root, options = {}) {
        fonts.loadFonts();
        const app = new Mobile(root, options);
        await app.init();
        // The start profile (?profil=start, platform/startup-profile) notes the first render; nothing happens without it.
        startupProfile.rendered();
        // Then the whole dictionary (src/boot.js loadTexts); a text asked for before it had come left its place empty, so the page is drawn again.
        document.addEventListener('dataspatium:texts', () => { if (i18n.late().length && !app.destroyed) app.render(); }, { once: true });
        D.groups.prefetch([]);
        D.mobile = app;
        return app;
      }

      return { start, Mobile, describe, keep, listBundles, loadBlob, removeBundle, openDataset, drainInbox, drainLocal, INBOX, PAGE };
    });
})();
